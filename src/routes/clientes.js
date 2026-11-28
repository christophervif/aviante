const express = require('express');
const db = require('../db');

const router = express.Router();
const txt = (v) => {
  const s = String(v ?? '').trim();
  return s === '' ? null : s;
};
const h = require('../helpers');
const tipoValido = (t) => (h.tipo(t) ? t : 'otro');
const placa = (v) => { const s = txt(v); return s ? s.toUpperCase().replace(/\s+/g, '') : null; };
const perfil = (v) => (h.PERFILES.some((p) => p.key === v) ? v : 'normal');
const anio = (v) => { const n = parseInt(v, 10); return n >= 1900 && n <= 2100 ? n : null; };

/* ---------- Clientes ---------- */

router.get('/clientes', async (req, res) => {
  const q = txt(req.query.q);
  const clientes = await db.many(`
    SELECT c.*,
      (SELECT count(*)::int FROM equipos e WHERE e.cliente_id = c.id) AS n_equipos,
      (SELECT count(*)::int FROM ordenes o WHERE o.cliente_id = c.id) AS n_ordenes,
      (SELECT max(o.fecha_ingreso) FROM ordenes o WHERE o.cliente_id = c.id) AS ultima
    FROM clientes c
    ${q ? `WHERE c.nombre ILIKE $1 OR c.telefono ILIKE $1 OR c.documento ILIKE $1 OR c.email ILIKE $1
           OR EXISTS (SELECT 1 FROM equipos e WHERE e.cliente_id = c.id AND (e.placa ILIKE $1 OR e.serial ILIKE $1))` : ''}
    ORDER BY c.nombre LIMIT 300`, q ? [`%${q}%`] : []);
  res.render('clientes/lista', { clientes, q: q || '' });
});

router.get('/clientes/nuevo', (req, res) => {
  res.render('clientes/form', { c: {}, nuevo: true });
});

router.post('/clientes', async (req, res) => {
  const b = req.body;
  if (!txt(b.nombre)) {
    req.flash('error', 'El nombre es obligatorio.');
    return res.redirect('/clientes/nuevo');
  }
  const c = await db.one(
    `INSERT INTO clientes (nombre, telefono, email, documento, direccion, notas, perfil)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [txt(b.nombre), txt(b.telefono), txt(b.email), txt(b.documento), txt(b.direccion), txt(b.notas), perfil(b.perfil)]);
  req.flash('ok', 'Cliente creado.');
  res.redirect(`/clientes/${c.id}`);
});

router.get('/clientes/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const c = Number.isInteger(id) ? await db.one('SELECT * FROM clientes WHERE id = $1', [id]) : null;
  if (!c) return res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Ese cliente no existe.' });
  const [equipos, ordenes, motores] = await Promise.all([
    db.many(`SELECT e.*, (SELECT count(*)::int FROM ordenes o WHERE o.equipo_id = e.id) AS n_ordenes
             FROM equipos e WHERE e.cliente_id = $1 ORDER BY e.id DESC`, [id]),
    db.many(`SELECT o.id, o.estado, o.fecha_ingreso, o.problema, COALESCE(e.tipo, 'motor') AS equipo_tipo, COALESCE(e.marca, smb.nombre) AS equipo_marca, COALESCE(e.modelo, smm.nombre) AS equipo_modelo, e.placa AS equipo_placa
             FROM ordenes o LEFT JOIN equipos e ON e.id = o.equipo_id LEFT JOIN motores sm ON sm.id = o.motor_id LEFT JOIN motor_marcas smb ON smb.id = sm.marca_id LEFT JOIN motor_modelos smm ON smm.id = sm.modelo_id WHERE o.cliente_id = $1 ORDER BY o.id DESC`, [id]),
    db.many(`SELECT mt.id, mt.serial, ma.nombre AS marca, mo.nombre AS modelo,
               (SELECT max(o.fecha_entrega) FROM ordenes o WHERE o.motor_id = mt.id AND o.estado = 'entregado') AS ultimo
             FROM motores mt JOIN motor_marcas ma ON ma.id = mt.marca_id LEFT JOIN motor_modelos mo ON mo.id = mt.modelo_id
             WHERE mt.cliente_id = $1 ORDER BY mt.id DESC`, [id]),
  ]);
  res.render('clientes/detalle', { c, equipos, ordenes, motores });
});

router.get('/clientes/:id/editar', async (req, res) => {
  const c = await db.one('SELECT * FROM clientes WHERE id = $1', [parseInt(req.params.id, 10) || 0]);
  if (!c) return res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Ese cliente no existe.' });
  res.render('clientes/form', { c, nuevo: false });
});

router.post('/clientes/:id', async (req, res) => {
  const b = req.body;
  const id = parseInt(req.params.id, 10) || 0;
  if (!txt(b.nombre)) {
    req.flash('error', 'El nombre es obligatorio.');
    return res.redirect(`/clientes/${id}/editar`);
  }
  await db.query(
    `UPDATE clientes SET nombre=$2, telefono=$3, email=$4, documento=$5, direccion=$6, notas=$7, perfil=$8 WHERE id=$1`,
    [id, txt(b.nombre), txt(b.telefono), txt(b.email), txt(b.documento), txt(b.direccion), txt(b.notas), perfil(b.perfil)]);
  req.flash('ok', 'Cliente actualizado.');
  res.redirect(`/clientes/${id}`);
});

/* ---------- Equipos (bicicletas / motores) ---------- */

router.get('/clientes/:id/equipos/nuevo', async (req, res) => {
  const c = await db.one('SELECT * FROM clientes WHERE id = $1', [parseInt(req.params.id, 10) || 0]);
  if (!c) return res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Ese cliente no existe.' });
  res.render('equipos/form', { c, e: { tipo: h.tipo(req.query.tipo) ? req.query.tipo : (h.tipos()[0] || {}).key }, nuevo: true });
});

router.post('/clientes/:id/equipos', async (req, res) => {
  const b = req.body;
  const cid = parseInt(req.params.id, 10) || 0;
  const e = await db.one(
    `INSERT INTO equipos (cliente_id, tipo, marca, modelo, serial, color, detalles, notas, placa, anio)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
    [cid, tipoValido(b.tipo), txt(b.marca), txt(b.modelo), txt(b.serial), txt(b.color), txt(b.detalles), txt(b.notas), placa(b.placa), anio(b.anio)]);
  req.flash('ok', 'Equipo agregado.');
  res.redirect(`/equipos/${e.id}`);
});

router.get('/equipos/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10) || 0;
  const e = await db.one(`SELECT e.*, c.nombre AS cliente_nombre FROM equipos e JOIN clientes c ON c.id = e.cliente_id WHERE e.id = $1`, [id]);
  if (!e) return res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Ese equipo no existe.' });
  const [ordenes, repuestos] = await Promise.all([
    db.many(`SELECT o.*, m.nombre AS mecanico_nombre,
               (SELECT string_agg(descripcion, ', ' ORDER BY id) FROM orden_servicios s WHERE s.orden_id = o.id) AS servicios
             FROM ordenes o LEFT JOIN usuarios m ON m.id = o.mecanico_id
             WHERE o.equipo_id = $1 ORDER BY o.id DESC`, [id]),
    db.many(`SELECT r.sku, r.nombre, sum(r.cantidad) AS cantidad, max(o.fecha_ingreso) AS ultima
             FROM orden_repuestos r JOIN ordenes o ON o.id = r.orden_id
             WHERE o.equipo_id = $1 GROUP BY r.sku, r.nombre ORDER BY ultima DESC`, [id]),
  ]);
  res.render('equipos/detalle', { e, ordenes, repuestos });
});

router.get('/equipos/:id/editar', async (req, res) => {
  const e = await db.one('SELECT * FROM equipos WHERE id = $1', [parseInt(req.params.id, 10) || 0]);
  if (!e) return res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Ese equipo no existe.' });
  const c = await db.one('SELECT * FROM clientes WHERE id = $1', [e.cliente_id]);
  res.render('equipos/form', { c, e, nuevo: false });
});

router.post('/equipos/:id', async (req, res) => {
  const b = req.body;
  const id = parseInt(req.params.id, 10) || 0;
  await db.query(
    `UPDATE equipos SET tipo=$2, marca=$3, modelo=$4, serial=$5, color=$6, detalles=$7, notas=$8, placa=$9, anio=$10 WHERE id=$1`,
    [id, tipoValido(b.tipo), txt(b.marca), txt(b.modelo), txt(b.serial), txt(b.color), txt(b.detalles), txt(b.notas), placa(b.placa), anio(b.anio)]);
  req.flash('ok', 'Equipo actualizado.');
  res.redirect(`/equipos/${id}`);
});

module.exports = router;
