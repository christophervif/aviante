// Piezas del motor en una orden: del despiece del modelo del motor, cuáles se cambian,
// cuántas hay en Kuranko (el SKU contiene el código de eBike Motor Centre) y qué falta comprar.
const db = require('./db');
const R = require('./repuestos');
const stock = require('./stock');
const h = require('./helpers');

const FUENTE_SKU = 'eBike Motor Centre';

async function analizar(o) {
  if (!o.motor) return { estado: 'sin_motor' };
  const mod = o.motor.modelo_id
    ? await db.one('SELECT despiece_id FROM motor_modelos WHERE id = $1', [o.motor.modelo_id]) : null;
  if (!mod || !mod.despiece_id) return { estado: 'sin_despiece' };

  const ctx = await R.contexto();
  const despiece = ctx.despieces.get(mod.despiece_id);
  const filas = R.visibles(ctx, mod.despiece_id);
  const ids = [...new Set(filas.map((f) => f.repuesto_id))];
  const [elegidas, codigos, precios, reservas] = await Promise.all([
    db.many('SELECT repuesto_id, cantidad FROM orden_piezas_motor WHERE orden_id = $1', [o.id]),
    R.codigosDe(ids),
    R.preciosMinDe(ids),
    // Lo que otras órdenes abiertas ya separaron y todavía no se registró en ventas (Kuranko aún lo cuenta)
    db.many(`SELECT opm.repuesto_id, sum(opm.cantidad)::float AS n, string_agg(DISTINCT o.id::text, ',') AS ordenes
               FROM orden_piezas_motor opm JOIN ordenes o ON o.id = opm.orden_id
              WHERE opm.orden_id <> $1 AND o.estado = ANY($2) AND o.ventas_registrado_en IS NULL
                AND opm.repuesto_id = ANY($3)
              GROUP BY opm.repuesto_id`, [o.id, h.ESTADOS_ACTIVOS, ids]),
  ]);
  const eleg = new Map(elegidas.map((e) => [e.repuesto_id, Number(e.cantidad)]));
  const res = new Map(reservas.map((x) => [x.repuesto_id, x]));

  // Códigos que se buscan en Kuranko: los de eBike Motor Centre y el SKU enlazado a mano
  const codsDe = new Map(ids.map((id) => {
    const f = filas.find((x) => x.repuesto_id === id);
    const cs = (codigos[id] || []).filter((c) => c.fuente === FUENTE_SKU).map((c) => c.codigo);
    if (f && f.codigo_motor && /^[A-Z]{2,5}\d{4,}/i.test(f.codigo_motor)) cs.push(f.codigo_motor);
    return [id, cs.map(stock.codigoNorm)];
  }));
  let productos = [];
  let errorStock = null;
  try {
    const todos = [...codsDe.values()].flat();
    productos = await stock.porCodigos(todos);
    // SKU enlazados a mano en la ficha de la pieza
    for (const f of filas) {
      if (f.kuranko_sku && !productos.some((p) => p.sku === f.kuranko_sku)) {
        const p = await stock.porSku(f.kuranko_sku);
        if (p) productos.push(p);
      }
    }
  } catch (e) {
    errorStock = e.message;
  }

  const lineas = o.repuestos || [];
  const piezas = filas.map((f) => {
    const cods = codsDe.get(f.repuesto_id) || [];
    const prods = productos.filter((p) => p.sku === f.kuranko_sku || cods.some((c) => stock.codigoNorm(p.sku).includes(c)))
      .sort((a, b) => (b.stock || 0) - (a.stock || 0));
    const disponible = prods.reduce((s, p) => s + Math.max(Number(p.stock) || 0, 0), 0);
    const r = res.get(f.repuesto_id);
    const reservado = r ? r.n : 0;
    const libre = Math.max(disponible - reservado, 0);
    const cantidad = eleg.get(f.repuesto_id) || null;
    const cargada = lineas.filter((l) => l.sku && prods.some((p) => p.sku === l.sku)).reduce((s, l) => s + Number(l.cantidad), 0);
    let situacion = null;
    let falta = 0;
    if (cantidad) {
      if (errorStock) situacion = 'sin_dato';
      else if (!prods.length) { situacion = 'no_en_kuranko'; falta = cantidad; }
      else if (libre >= cantidad) situacion = 'en_stock';
      else { situacion = 'falta'; falta = cantidad - libre; }
    }
    return {
      ...f, enMotor: Number(f.cantidad) || 1, codigos: codigos[f.repuesto_id] || [], codigoEmc: (codigos[f.repuesto_id] || []).find((c) => c.fuente === FUENTE_SKU),
      productos: prods, disponible, reservado, reservadoOrdenes: r ? r.ordenes.split(',') : [], libre,
      cantidad, cargada, situacion, falta, precio: precios[f.repuesto_id] || null,
    };
  });
  const elegidasL = piezas.filter((p) => p.cantidad);
  // Servicios del despiece (Mantenimiento, Upgrade, Overhaul, Overhaul v2…) y en cuáles va cada pieza
  const servicios = await R.serviciosDe(mod.despiece_id);
  for (const p of piezas) {
    p.servicios = servicios.filter((s) => s.piezas.has(p.repuesto_id))
      .map((s) => ({ id: s.id, nombre: s.nombre, tipo: s.tipo, cantidad: s.piezas.get(p.repuesto_id) || p.enMotor }));
  }
  const tipo = servicioDeOrden(o);
  const servicio = tipo ? servicios.find((s) => s.tipo === tipo) || null : null;
  return {
    estado: 'ok', despiece, piezas, errorStock,
    servicios: servicios.map((s) => ({ id: s.id, nombre: s.nombre, tipo: s.tipo, n: s.piezas.size, basado_en: s.basado_en })),
    tipo, servicio: servicio ? { id: servicio.id, nombre: servicio.nombre } : null,
    // Sin piezas guardadas todavía: se proponen las del servicio de la orden (hay que guardar para confirmarlas)
    propuestas: !elegidasL.length && servicio
      ? piezas.filter((p) => servicio.piezas.has(p.repuesto_id)).map((p) => ({ id: p.repuesto_id, cantidad: servicio.piezas.get(p.repuesto_id) || p.enMotor }))
      : [],
    resumen: {
      elegidas: elegidasL.length,
      enStock: elegidasL.filter((p) => p.situacion === 'en_stock').length,
      faltan: elegidasL.filter((p) => ['falta', 'no_en_kuranko'].includes(p.situacion)).length,
      porCargar: elegidasL.filter((p) => p.situacion === 'en_stock' && p.cargada < p.cantidad).length,
    },
  };
}

// Qué servicio trae la orden: por los paquetes asignados al modelo del motor o, si no, por el nombre del paquete
function servicioDeOrden(o) {
  const m = o.motor || {};
  const niveles = (o.servicios || []).filter((s) => !s.es_credito).map((s) => {
    if (s.catalogo_id && s.catalogo_id === m.overhaul_id) return 'overhaul';
    if (s.catalogo_id && s.catalogo_id === m.upgrade_id) return 'upgrade';
    if (s.catalogo_id && s.catalogo_id === m.preventivo_id) return 'mantenimiento';
    const n = String(s.descripcion || '').toLowerCase();
    if (/overhaul/.test(n)) return 'overhaul';
    if (/upgrade/.test(n) && s.categoria !== 'adicional') return 'upgrade';
    if (s.categoria === 'preventivo' && /mantenimiento|preventivo/.test(n)) return 'mantenimiento';
    return null;
  });
  return ['overhaul', 'upgrade', 'mantenimiento'].find((k) => niveles.includes(k)) || null;
}

// Texto de la lista de compra (lo que falta), para copiar y mandar al proveedor
function listaCompra(a, conPrecios) {
  const faltan = a.piezas.filter((p) => p.cantidad && p.falta > 0);
  if (!faltan.length) return '';
  const lineas = faltan.map((p) => {
    const partes = [`${h.cantidad(p.falta)} × ${p.nombre}`];
    if (p.codigoEmc) partes.push(p.codigoEmc.codigo);
    if (p.generico) partes.push(p.generico);
    if (p.medidas) partes.push(`${p.medidas} mm`);
    let l = '- ' + partes.join(' · ');
    if (p.precio) l += `\n  Proveedor: ${p.precio.proveedor}${conPrecios ? ` (US$ ${Number(p.precio.precio_usd).toFixed(2)} c/u)` : ''}`;
    if (!R.seguro(p)) l += '\n  OJO: medida sin confirmar, verificar antes de pedir';
    return l;
  });
  return `Repuestos para ${a.despiece.nombre}:\n${lineas.join('\n')}`;
}

module.exports = { analizar, listaCompra, servicioDeOrden };
