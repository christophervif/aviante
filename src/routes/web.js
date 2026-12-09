// Catálogo público para la web aviante.pe (sin login, solo lectura).
// Solo entrega lo que ve el cliente: marcas, modelos, servicio, precio y "qué incluye". Nunca costos, horas ni proveedores.
const express = require('express');
const db = require('../db');
const config = require('../config');

const router = express.Router();
let cache = null; // { t, json }
const TTL = 60 * 1000;

// Tipo de servicio para la web: por el nombre del paquete o, si no, por su categoría
const servicioDe = (s) => {
  const n = String(s.nombre || '').toLowerCase();
  if (n.startsWith('upgrade')) return 'upgrade';
  if (n.startsWith('overhaul')) return 'overhaul';
  if (n.startsWith('mantenimiento')) return 'mantenimiento';
  return ({ diagnostico: 'diagnostico', preventivo: 'mantenimiento', reparacion: 'overhaul' })[s.categoria] || 'mantenimiento';
};
const lineas = (t) => String(t || '').split(/\r?\n/).map((x) => x.replace(/^[-•*·]\s*/, '').trim()).filter(Boolean);

async function armar() {
  const tarifa = await config.tarifaPara('ebike');
  // Precio de cada paquete/trabajo: el fijo, o la suma de horas × tarifa
  const servicios = await db.many(`
    SELECT s.id, s.nombre, s.categoria, s.precio, s.incluye_repuestos, s.web_descripcion, s.web_nombre, s.tipo, s.horas,
           (SELECT sum(COALESCE(pt.horas, t.horas)) FROM paquete_trabajos pt JOIN catalogo_servicios t ON t.id = pt.trabajo_id
             WHERE pt.paquete_id = s.id) AS horas_paquete
      FROM catalogo_servicios s WHERE s.activo AND s.web_publicar`);
  const porId = new Map();
  for (const s of servicios) {
    const horas = s.tipo === 'paquete' ? Number(s.horas_paquete) || 0 : Number(s.horas) || 0;
    const precio = s.precio !== null ? Number(s.precio) : (horas && tarifa ? Math.round(horas * tarifa) : null);
    porId.set(s.id, { id: s.id, categoria: s.categoria, servicio: servicioDe(s), nombre: s.web_nombre || null, precio, incluye_repuestos: !!s.incluye_repuestos, incluye: lineas(s.web_descripcion) });
  }
  const marcas = await db.many('SELECT id, nombre FROM motor_marcas WHERE activo ORDER BY orden, nombre');
  const modelos = await db.many(`SELECT id, marca_id, nombre, nota, preventivo_id, upgrade_id, overhaul_id
                                   FROM motor_modelos WHERE activo AND web_publicar ORDER BY orden, nombre`);
  const pick = (id) => (id && porId.has(id) ? porId.get(id) : null);
  const extrasDe = new Map();
  for (const x of await db.many('SELECT paquete_id, modelo_id FROM paquete_modelos_web ORDER BY paquete_id')) {
    if (!porId.has(x.paquete_id)) continue;
    if (!extrasDe.has(x.modelo_id)) extrasDe.set(x.modelo_id, []);
    extrasDe.get(x.modelo_id).push(porId.get(x.paquete_id));
  }
  const out = [];
  for (const m of marcas) {
    const mods = modelos.filter((x) => x.marca_id === m.id).map((x) => ({
      id: x.id,
      nombre: x.nombre,
      nota: x.nota || null,
      servicios: { mantenimiento: pick(x.preventivo_id), upgrade: pick(x.upgrade_id), overhaul: pick(x.overhaul_id) },
      extras: (extrasDe.get(x.id) || []).filter((e) => ![x.preventivo_id, x.upgrade_id, x.overhaul_id].includes(e.id)),
    }));
    if (mods.length) out.push({ id: m.id, nombre: m.nombre, modelos: mods });
  }
  const diag = servicios.filter((s) => s.categoria === 'diagnostico').map((s) => porId.get(s.id))[0] || null;
  return { actualizado: new Date().toISOString(), moneda: 'PEN', diagnostico: diag, marcas: out };
}

router.get('/api/catalogo-web', async (req, res, next) => {
  try {
    if (!cache || Date.now() - cache.t > TTL) cache = { t: Date.now(), json: await armar() };
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Cache-Control', 'public, max-age=60');
    res.set('X-Robots-Tag', 'noindex');
    res.json(cache.json);
  } catch (e) { next(e); }
});

router.limpiarCache = () => { cache = null; };
module.exports = router;
