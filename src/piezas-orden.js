// Repuestos del motor en una orden: al agregar Mantenimiento, Upgrade u Overhaul entran las piezas de ese servicio
// según el despiece del motor (cada una con su producto de Kuranko, cuyo SKU contiene el código de eBike Motor Centre),
// y cada línea de Repuestos muestra si hay stock o cuánto falta comprar.
const db = require('./db');
const R = require('./repuestos');
const stock = require('./stock');
const config = require('./config');
const h = require('./helpers');

const FUENTE_SKU = 'eBike Motor Centre';
const SERV = { mantenimiento: 'Mantenimiento', upgrade: 'Upgrade', overhaul: 'Overhaul' };

// Qué servicio es un paquete del catálogo para este motor: por los paquetes asignados a su modelo o, si no, por el nombre
function servicioDeCatalogo(cat, motor) {
  if (!cat) return null;
  const m = motor || {};
  if (m.overhaul_id && cat.id === m.overhaul_id) return 'overhaul';
  if (m.upgrade_id && cat.id === m.upgrade_id) return 'upgrade';
  if (m.preventivo_id && cat.id === m.preventivo_id) return 'mantenimiento';
  const n = String(cat.nombre || cat.descripcion || '').toLowerCase();
  if (cat.tipo && cat.tipo !== 'paquete') return null;
  if (/overhaul/.test(n)) return 'overhaul';
  if (/upgrade/.test(n)) return 'upgrade';
  if (cat.categoria === 'preventivo' && /manten|preventiv/.test(n)) return 'mantenimiento';
  return null;
}

// Servicios (versiones) del despiece del motor de la orden
async function serviciosDelMotor(motor) {
  if (!motor || !motor.modelo_id) return { despiece: null, servicios: [] };
  const mo = await db.one('SELECT despiece_id FROM motor_modelos WHERE id = $1', [motor.modelo_id]);
  if (!mo || !mo.despiece_id) return { despiece: null, servicios: [] };
  return { despieceId: mo.despiece_id, servicios: await R.serviciosDe(mo.despiece_id) };
}

const tcPenUsd = async () => Number(await config.ajuste('tc_pen_usd', '3.38')) || 3.38;

// Productos de Kuranko de cada pieza: por el código EMC en el SKU o por el SKU enlazado a mano en su ficha
async function productosDe(repuestoIds) {
  const ids = [...new Set(repuestoIds.filter(Boolean))];
  if (!ids.length) return { porPieza: new Map(), error: null };
  const [codigos, fichas] = await Promise.all([
    R.codigosDe(ids),
    db.many('SELECT id, kuranko_sku FROM repuestos WHERE id = ANY($1)', [ids]),
  ]);
  const cods = new Map(ids.map((id) => [id, (codigos[id] || []).filter((c) => c.fuente === FUENTE_SKU).map((c) => stock.codigoNorm(c.codigo))]));
  const porPieza = new Map();
  try {
    const prods = await stock.porCodigos([...cods.values()].flat());
    for (const id of ids) {
      const f = fichas.find((x) => x.id === id);
      let lista = prods.filter((p) => (cods.get(id) || []).some((c) => stock.codigoNorm(p.sku).includes(c)));
      if (f && f.kuranko_sku && !lista.some((p) => p.sku === f.kuranko_sku)) {
        const p = await stock.porSku(f.kuranko_sku);
        if (p) lista = [p, ...lista];
      }
      porPieza.set(id, lista.sort((a, b) => (b.stock || 0) - (a.stock || 0)));
    }
    return { porPieza, error: null };
  } catch (e) {
    return { porPieza, error: e.message };
  }
}

// Mete en Repuestos de la orden las piezas de un servicio del despiece, colgadas de la línea del paquete
async function agregarPiezas(orden, lineaId, servicio, { incluido, usuarioId }) {
  if (!servicio || !servicio.piezas.size) return 0;
  const ids = [...servicio.piezas.keys()];
  const [piezas, filas, precios, codigos, tc] = await Promise.all([
    db.many('SELECT id, nombre FROM repuestos WHERE id = ANY($1)', [ids]),
    db.many('SELECT repuesto_id, cantidad FROM despiece_piezas WHERE despiece_id = $1 AND repuesto_id = ANY($2) AND NOT quitar', [servicio.despiece_id, ids]),
    R.preciosMinDe(ids),
    R.codigosDe(ids),
    tcPenUsd(),
  ]);
  const { porPieza } = await productosDe(ids);
  let n = 0;
  for (const id of ids) {
    const pz = piezas.find((x) => x.id === id);
    if (!pz) continue;
    const fila = filas.find((x) => x.repuesto_id === id);
    const cant = servicio.piezas.get(id) || (fila ? Number(fila.cantidad) : 1) || 1;
    const prod = (porPieza.get(id) || [])[0];
    const emc = (codigos[id] || []).find((c) => c.fuente === FUENTE_SKU);
    let precio = 0;
    if (!incluido) {
      if (prod && prod.precio) precio = Number(prod.precio);
      else if (precios[id]) precio = Math.round(Number(precios[id].precio_usd) * tc * 100) / 100;
    }
    await db.query(`INSERT INTO orden_repuestos (orden_id, orden_servicio_id, sku, nombre, cantidad, precio_unit, origen, creado_por,
                                                 repuesto_id, despiece_servicio_id, incluido)
                    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [orden.id, lineaId, prod ? prod.sku : null, prod ? prod.nombre : pz.nombre + (emc ? ` (${emc.codigo})` : ''),
      cant, precio, prod ? 'stock' : 'manual', usuarioId, id, servicio.id, !!incluido]);
    n++;
  }
  await db.query('UPDATE orden_servicios SET despiece_servicio_id = $2 WHERE id = $1', [lineaId, servicio.id]);
  return n;
}

// Cambia la versión del servicio (p. ej. Overhaul → Overhaul v2): reemplaza las piezas que entraron con la línea
async function cambiarVersion(orden, linea, servicioId, usuarioId) {
  const { servicios } = await serviciosDelMotor(orden.motor);
  const sv = servicios.find((s) => s.id === servicioId);
  if (!sv) return null;
  const incluido = (await db.one('SELECT incluye_repuestos FROM catalogo_servicios WHERE id = $1', [linea.catalogo_id]) || {}).incluye_repuestos;
  await db.query('DELETE FROM orden_repuestos WHERE orden_servicio_id = $1 AND despiece_servicio_id IS NOT NULL', [linea.id]);
  const n = await agregarPiezas(orden, linea.id, sv, { incluido, usuarioId });
  return { servicio: sv, n };
}

// Estado de stock de cada línea de Repuestos y versiones posibles de cada servicio de la orden
async function estado(o) {
  const lineas = o.repuestos || [];
  const res = { errorStock: null, porLinea: new Map(), versiones: new Map(), sinDespiece: false };
  // Versiones: por cada línea de Mantenimiento / Upgrade / Overhaul, los servicios del despiece del mismo tipo
  const conServicio = (o.servicios || []).filter((s) => s.catalogo_id && !s.es_credito);
  if (o.motor && conServicio.length) {
    const cats = await db.many('SELECT id, nombre, tipo, categoria FROM catalogo_servicios WHERE id = ANY($1)', [conServicio.map((s) => s.catalogo_id)]);
    const { servicios, despieceId } = await serviciosDelMotor(o.motor);
    for (const s of conServicio) {
      const tipo = servicioDeCatalogo(cats.find((c) => c.id === s.catalogo_id), o.motor);
      if (!tipo) continue;
      if (!despieceId) { res.sinDespiece = true; continue; }
      const opciones = servicios.filter((x) => x.tipo === tipo).map((x) => ({ id: x.id, nombre: x.nombre, n: x.piezas.size, basado_en: x.basado_en }));
      res.versiones.set(s.id, { tipo, opciones, actual: s.despiece_servicio_id });
    }
  }
  const conStock = lineas.filter((l) => l.sku || l.repuesto_id);
  if (!conStock.length) return res;

  // Líneas de pieza que aún no tenían producto en Kuranko: se buscan de nuevo (por si ya se creó)
  const { porPieza, error } = await productosDe(conStock.filter((l) => !l.sku).map((l) => l.repuesto_id));
  if (error) res.errorStock = error;
  for (const l of conStock.filter((x) => !x.sku)) {
    const prod = (porPieza.get(l.repuesto_id) || [])[0];
    if (prod) {
      l.sku = prod.sku;
      await db.query(`UPDATE orden_repuestos SET sku = $2, origen = 'stock',
                        precio_unit = CASE WHEN NOT incluido AND precio_unit = 0 THEN $3 ELSE precio_unit END WHERE id = $1`,
      [l.id, prod.sku, Number(prod.precio) || 0]);
    }
  }
  // Stock de cada SKU y lo que otras órdenes abiertas ya separaron (Kuranko lo sigue contando hasta registrar la venta)
  const skus = [...new Set(conStock.map((l) => l.sku).filter(Boolean))];
  const stockDe = new Map();
  if (skus.length && !res.errorStock) {
    try {
      for (const p of await stock.porCodigos(skus)) {
        if (skus.includes(p.sku)) stockDe.set(p.sku, Math.max(Number(p.stock) || 0, 0));
      }
      for (const s of skus.filter((x) => !stockDe.has(x))) {
        const p = await stock.porSku(s);
        if (p) stockDe.set(s, Math.max(Number(p.stock) || 0, 0));
      }
    } catch (e) { res.errorStock = e.message; }
  }
  const reservas = skus.length ? await db.many(
    `SELECT r.sku, sum(r.cantidad)::float AS n, string_agg(DISTINCT o.id::text, ',') AS ordenes
       FROM orden_repuestos r JOIN ordenes o ON o.id = r.orden_id
      WHERE r.orden_id <> $1 AND r.sku = ANY($2) AND o.estado = ANY($3) AND o.ventas_registrado_en IS NULL
      GROUP BY r.sku`, [o.id, skus, h.ESTADOS_ACTIVOS]) : [];
  // Si el mismo SKU va en dos líneas de esta orden, la segunda cuenta lo que ya tomó la primera
  const usado = new Map();
  for (const l of conStock) {
    const cant = Number(l.cantidad) || 0;
    if (!l.sku) { res.porLinea.set(l.id, { situacion: res.errorStock ? 'sin_dato' : 'no_en_kuranko', falta: cant }); continue; }
    if (res.errorStock || !stockDe.has(l.sku)) { res.porLinea.set(l.id, { situacion: 'sin_dato', falta: 0 }); continue; }
    const rv = reservas.find((x) => x.sku === l.sku);
    const libre = Math.max(stockDe.get(l.sku) - (rv ? rv.n : 0) - (usado.get(l.sku) || 0), 0);
    usado.set(l.sku, (usado.get(l.sku) || 0) + cant);
    const falta = Math.max(cant - libre, 0);
    res.porLinea.set(l.id, {
      situacion: falta ? 'falta' : 'en_stock', falta, disponible: stockDe.get(l.sku),
      reservado: rv ? rv.n : 0, reservadoOrdenes: rv ? rv.ordenes.split(',') : [],
    });
  }
  return res;
}

// Texto de lo que falta comprar, para copiar y mandar al proveedor
async function listaCompra(o, est, conPrecios) {
  const faltan = (o.repuestos || []).filter((l) => { const e = est.porLinea.get(l.id); return e && e.falta > 0; });
  if (!faltan.length) return '';
  const ids = faltan.map((l) => l.repuesto_id).filter(Boolean);
  const [codigos, precios, fichas] = await Promise.all([
    R.codigosDe(ids), R.preciosMinDe(ids),
    ids.length ? db.many('SELECT id, generico, medidas, estado, verificado_en FROM repuestos WHERE id = ANY($1)', [ids]) : [],
  ]);
  const lineas = faltan.map((l) => {
    const e = est.porLinea.get(l.id);
    const f = fichas.find((x) => x.id === l.repuesto_id);
    const emc = (codigos[l.repuesto_id] || []).find((c) => c.fuente === FUENTE_SKU);
    const partes = [`${h.cantidad(e.falta)} × ${l.nombre}`];
    if (emc && !l.nombre.includes(emc.codigo)) partes.push(emc.codigo);
    if (l.sku) partes.push(`SKU ${l.sku}`);
    if (f && f.generico) partes.push(f.generico);
    if (f && f.medidas) partes.push(`${f.medidas} mm`);
    let t = '- ' + partes.join(' · ');
    const p = precios[l.repuesto_id];
    if (p) t += `\n  Proveedor: ${p.proveedor}${conPrecios ? ` (US$ ${Number(p.precio_usd).toFixed(2)} c/u)` : ''}`;
    if (f && !R.seguro(f)) t += '\n  OJO: medida sin confirmar, verificar antes de pedir';
    return t;
  });
  return `Repuestos por comprar · orden ${o.numero}${o.motor ? ` · ${o.motor.marca} ${o.motor.modelo || ''}` : ''}:\n${lineas.join('\n')}`;
}

module.exports = { servicioDeCatalogo, serviciosDelMotor, agregarPiezas, cambiarVersion, estado, listaCompra, SERV };
