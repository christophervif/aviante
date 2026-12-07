// Repuestos del motor en una orden: al agregar un paquete del catálogo entran sus piezas (cada una con su producto
// de Kuranko, cuyo SKU contiene el código de eBike Motor Centre), y cada línea de Repuestos muestra si hay stock
// o cuánto falta comprar.
const db = require('./db');
const R = require('./repuestos');
const stock = require('./stock');
const config = require('./config');
const h = require('./helpers');

const FUENTE_SKU = 'eBike Motor Centre';
// En Kuranko puede haber un producto por proveedor: uno con el código EMC en el SKU y otro con el de Black Bearing
const FUENTES_SKU = ['eBike Motor Centre', 'Black Bearing'];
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

const tcPenUsd = async () => Number(await config.ajuste('tc_pen_usd', '3.38')) || 3.38;

// Productos de Kuranko de cada pieza: por el código EMC en el SKU o por el SKU enlazado a mano en su ficha
async function productosDe(repuestoIds) {
  const ids = [...new Set(repuestoIds.filter(Boolean))];
  if (!ids.length) return { porPieza: new Map(), error: null };
  const [codigos, fichas] = await Promise.all([
    R.codigosDe(ids),
    db.many('SELECT id, kuranko_sku FROM repuestos WHERE id = ANY($1)', [ids]),
  ]);
  const cods = new Map(ids.map((id) => [id, (codigos[id] || []).filter((c) => FUENTES_SKU.includes(c.fuente)).map((c) => stock.codigoNorm(c.codigo))]));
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

// Mete en Repuestos de la orden las piezas de un paquete del catálogo (items con repuesto_id), colgadas de su línea
async function agregarPiezas(orden, lineaId, items, { incluido, usuarioId, proveedor }) {
  const ids = [...new Set(items.map((x) => x.repuesto_id).filter(Boolean))];
  if (!ids.length) return 0;
  const [piezas, precios, codigos, tc] = await Promise.all([
    db.many('SELECT id, nombre FROM repuestos WHERE id = ANY($1)', [ids]),
    R.preciosMinDe(ids),
    R.codigosDe(ids),
    tcPenUsd(),
  ]);
  const { porPieza } = await productosDe(ids);
  let n = 0;
  for (const it of items) {
    const id = it.repuesto_id;
    const pz = piezas.find((x) => x.id === id);
    if (!pz) continue;
    // Si el paquete es de un proveedor (EMC o Black Bearing), primero su producto en Kuranko si alcanza el stock
    const prods = porPieza.get(id) || [];
    const delProv = proveedor ? (codigos[id] || []).filter((c) => c.fuente === proveedor).map((c) => stock.codigoNorm(c.codigo)) : [];
    const esDelProv = (p) => delProv.some((c) => stock.codigoNorm(p.sku).includes(c));
    const cant = Number(it.cantidad) || 1;
    const prod = prods.find((p) => esDelProv(p) && (p.stock || 0) >= cant) || prods.find((p) => (p.stock || 0) >= cant)
      || prods.find(esDelProv) || prods[0];
    const emc = (codigos[id] || []).find((c) => c.fuente === FUENTE_SKU);
    let precio = 0;
    if (!incluido) {
      if (prod && prod.precio) precio = Number(prod.precio);
      else if (precios[id]) precio = Math.round(Number(precios[id].precio_usd) * tc * 100) / 100;
    }
    await db.query(`INSERT INTO orden_repuestos (orden_id, orden_servicio_id, sku, nombre, cantidad, precio_unit, origen, creado_por, repuesto_id, incluido)
                    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [orden.id, lineaId, prod ? prod.sku : null, prod ? prod.nombre : pz.nombre + (emc ? ` (${emc.codigo})` : ''),
      cant, precio, prod ? 'stock' : 'manual', usuarioId, id, !!incluido]);
    n++;
  }
  return n;
}

// Estado de stock de cada línea de Repuestos y versiones posibles de cada servicio de la orden
async function estado(o) {
  const lineas = o.repuestos || [];
  const res = { errorStock: null, porLinea: new Map() };
  const conStock = lineas.filter((l) => l.sku || l.repuesto_id);
  if (!conStock.length) return res;

  // Productos de Kuranko de cada pieza (puede haber uno por proveedor: EMC y Black Bearing)
  const { porPieza, error } = await productosDe(conStock.filter((l) => l.repuesto_id).map((l) => l.repuesto_id));
  if (error) res.errorStock = error;
  // Stock de cada SKU y lo que otras órdenes abiertas ya separaron (Kuranko lo sigue contando hasta registrar la venta)
  const stockDe = new Map();
  for (const lista of porPieza.values()) for (const p of lista) stockDe.set(p.sku, Math.max(Number(p.stock) || 0, 0));
  const sueltos = [...new Set(conStock.filter((l) => !l.repuesto_id && l.sku).map((l) => l.sku))];
  if (sueltos.length && !res.errorStock) {
    try {
      for (const p of await stock.porCodigos(sueltos)) if (sueltos.includes(p.sku)) stockDe.set(p.sku, Math.max(Number(p.stock) || 0, 0));
      for (const x of sueltos.filter((y) => !stockDe.has(y))) {
        const p = await stock.porSku(x);
        if (p) stockDe.set(x, Math.max(Number(p.stock) || 0, 0));
      }
    } catch (e) { res.errorStock = e.message; }
  }
  const skus = [...stockDe.keys()];
  const reservas = skus.length ? await db.many(
    `SELECT r.sku, sum(r.cantidad)::float AS n, string_agg(DISTINCT o.id::text, ',') AS ordenes
       FROM orden_repuestos r JOIN ordenes o ON o.id = r.orden_id
      WHERE r.orden_id <> $1 AND r.sku = ANY($2) AND o.estado = ANY($3) AND o.ventas_registrado_en IS NULL
      GROUP BY r.sku`, [o.id, skus, h.ESTADOS_ACTIVOS]) : [];
  const usado = new Map();   // si el mismo SKU va en dos líneas de esta orden, la segunda cuenta lo que ya tomó la primera
  const libreDe = (sku) => {
    const rv = reservas.find((x) => x.sku === sku);
    return Math.max((stockDe.get(sku) || 0) - (rv ? rv.n : 0) - (usado.get(sku) || 0), 0);
  };
  for (const l of conStock) {
    const cant = Number(l.cantidad) || 0;
    if (res.errorStock) { res.porLinea.set(l.id, { situacion: 'sin_dato', falta: 0 }); continue; }
    // Pieza del catálogo: se usa el producto (EMC o Black Bearing) que tenga stock libre; si la línea ya tenía uno que alcanza, se queda
    if (l.repuesto_id) {
      const prods = porPieza.get(l.repuesto_id) || [];
      if (!prods.length) { res.porLinea.set(l.id, { situacion: 'no_en_kuranko', falta: cant }); continue; }
      const actual = prods.find((p) => p.sku === l.sku);
      const elegido = (actual && libreDe(actual.sku) >= cant) ? actual
        : prods.find((p) => libreDe(p.sku) >= cant) || actual || prods.slice().sort((a, b) => libreDe(b.sku) - libreDe(a.sku))[0];
      if (elegido.sku !== l.sku) {
        await db.query(`UPDATE orden_repuestos SET sku = $2, nombre = $3, origen = 'stock',
                          precio_unit = CASE WHEN incluido THEN 0 WHEN precio_unit = 0 OR $5::boolean THEN $4 ELSE precio_unit END WHERE id = $1`,
        [l.id, elegido.sku, elegido.nombre, Number(elegido.precio) || 0, !!(actual && Number(l.precio_unit) === Number(actual.precio))]);
        l.sku = elegido.sku;
        l.nombre = elegido.nombre;
      }
    }
    if (!l.sku || !stockDe.has(l.sku)) { res.porLinea.set(l.id, { situacion: l.sku ? 'sin_dato' : 'no_en_kuranko', falta: l.sku ? 0 : cant }); continue; }
    const libre = libreDe(l.sku);
    usado.set(l.sku, (usado.get(l.sku) || 0) + cant);
    const falta = Math.max(cant - libre, 0);
    const rv = reservas.find((x) => x.sku === l.sku);
    const otros = l.repuesto_id ? (porPieza.get(l.repuesto_id) || []).filter((p) => p.sku !== l.sku).map((p) => ({ sku: p.sku, libre: libreDe(p.sku) })) : [];
    res.porLinea.set(l.id, {
      situacion: falta ? 'falta' : 'en_stock', falta, disponible: stockDe.get(l.sku), otros,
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
    const bb = (codigos[l.repuesto_id] || []).find((c) => c.fuente === 'Black Bearing');
    if (bb && !l.nombre.includes(bb.codigo)) partes.push(`Black Bearing ${bb.codigo}`);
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

module.exports = { servicioDeCatalogo, agregarPiezas, estado, listaCompra, SERV };
