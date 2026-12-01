// Página pública que ve el cliente con el enlace de su orden (sin login)
const express = require('express');
const Ordenes = require('../ordenes');
const db = require('../db');
const config = require('../config');

const router = express.Router();

router.get('/t/:token', async (req, res) => {
  const token = String(req.params.token || '');
  const o = /^[A-Za-z0-9_-]{10,40}$/.test(token) ? await Ordenes.obtenerPorToken(token) : null;
  if (!o) return res.status(404).render('error', { titulo: 'Orden no encontrada', mensaje: 'Revisa el enlace que te enviamos.', publico: true });
  o.notas = o.notas.filter((n) => n.visible_cliente);
  o.fotos = o.fotos.filter((f) => f.visible_cliente);
  const inf = await db.one('SELECT id, publico, creado_en FROM informes WHERE orden_id = $1 ORDER BY id DESC LIMIT 1', [o.id]);
  o.informePublico = !!(inf && inf.publico);
  o.informeId = inf ? new Date(inf.creado_en).getTime() : null; // cambia cada vez que se genera
  res.set('X-Robots-Tag', 'noindex');
  const base = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  const garantia = await config.ajuste('texto_garantia', '');
  res.render('publico', { o, base, garantia, mostrarPrecios: process.env.PUBLICO_MOSTRAR_PRECIOS !== 'false' });
});

// El cliente aprueba o no el presupuesto desde su enlace
router.post('/t/:token/aprobacion', express.urlencoded({ extended: false }), async (req, res) => {
  const token = String(req.params.token || '');
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(token)) return res.status(404).end();
  const o = await db.one('SELECT id, estado, aprobado_en, rechazado_en FROM ordenes WHERE token = $1', [token]);
  if (!o) return res.status(404).end();
  // Solo mientras el taller espera la respuesta y aún no hay una
  if (o.estado === 'esperando_aprobacion' && !o.aprobado_en && !o.rechazado_en) {
    if (req.body.accion === 'aprobar') await Ordenes.aprobar(o.id, 'cliente', null);
    else if (req.body.accion === 'rechazar') await Ordenes.rechazar(o.id, 'cliente', null);
  }
  res.redirect(`/t/${token}#presupuesto`);
});

// Informe técnico (el último, si el taller lo dejó disponible)
router.get('/t/:token/informe.pdf', async (req, res) => {
  const token = String(req.params.token || '');
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(token)) return res.status(404).end();
  let inf = await db.one(`SELECT i.* FROM informes i JOIN ordenes o ON o.id = i.orden_id
                            WHERE o.token = $1 ORDER BY i.id DESC LIMIT 1`, [token]);
  if (inf && inf.publico && !inf.pdf && inf.archivado_en) inf.pdf = await require('../informe').pdfArchivado(inf).catch(() => null);
  if (!inf || !inf.publico || !inf.pdf) return res.status(404).render('error', { titulo: 'Informe no disponible', mensaje: 'Este informe aún no está disponible.', publico: true });
  res.set('Content-Type', 'application/pdf');
  res.set('Cache-Control', 'no-store'); // siempre la versión más nueva
  res.set('Content-Disposition', `inline; filename="Informe-tecnico-OS-${String(inf.orden_id).padStart(4, '0')}.pdf"`);
  res.send(inf.pdf);
});

// Fotos visibles para el cliente
router.get('/t/:token/fotos/:fid', async (req, res) => {
  const token = String(req.params.token || '');
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(token)) return res.status(404).end();
  const f = await db.one(
    `SELECT f.datos, f.mime FROM orden_fotos f JOIN ordenes o ON o.id = f.orden_id
     WHERE o.token = $1 AND f.id = $2 AND f.visible_cliente`, [token, parseInt(req.params.fid, 10) || 0]);
  if (!f) return res.status(404).end();
  res.set('Content-Type', f.mime);
  res.set('Cache-Control', 'private, max-age=86400');
  res.send(f.datos);
});

module.exports = router;
