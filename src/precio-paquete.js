// Precio desglosado de los paquetes: horas × tarifa de paquetes − descuento de mano de obra + repuestos (fijo)
const db = require('./db');
const config = require('./config');

async function tarifaPaquetes() {
  return Number(await config.ajuste('tarifa_paquetes', '200')) || 200;
}

async function desglose(id) {
  const s = await db.one('SELECT id, precio_repuestos, descuento_mo FROM catalogo_servicios WHERE id = $1', [id]);
  if (!s || s.precio_repuestos === null) return null;
  const h = await db.one(`SELECT COALESCE(sum(COALESCE(pt.horas, t.horas)), 0)::float AS horas
                            FROM paquete_trabajos pt JOIN catalogo_servicios t ON t.id = pt.trabajo_id WHERE pt.paquete_id = $1`, [id]);
  const tarifa = await tarifaPaquetes();
  const manoObra = Math.round(h.horas * tarifa * 100) / 100;
  const descuento = Number(s.descuento_mo) || 0;
  const repuestos = Number(s.precio_repuestos) || 0;
  return { horas: h.horas, tarifa, manoObra, descuento, repuestos, total: Math.round((manoObra - descuento + repuestos) * 100) / 100 };
}

// Recalcula y guarda el precio de uno o de todos los paquetes con precio desglosado
async function recalcular(id = null) {
  const ids = id ? [id] : (await db.many('SELECT id FROM catalogo_servicios WHERE precio_repuestos IS NOT NULL')).map((x) => x.id);
  for (const i of ids) {
    const d = await desglose(i);
    if (d) await db.query('UPDATE catalogo_servicios SET precio = $2 WHERE id = $1', [i, d.total]);
  }
}

module.exports = { desglose, recalcular, tarifaPaquetes };
