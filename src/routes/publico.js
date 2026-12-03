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

// Nota de voz de WhatsApp (el enlace sale en el informe técnico)
router.get('/t/:token/audios/:aid', async (req, res) => {
  const a = await db.one(`SELECT a.datos, a.mime FROM orden_audios a JOIN ordenes o ON o.id = a.orden_id
                          WHERE o.token = $1 AND a.id = $2`, [req.params.token, parseInt(req.params.aid, 10) || 0]);
  if (!a) return res.status(404).end();
  require('./audios').enviarAudio(req, res, a);
});

// El informe técnico en PDF es interno: el taller se lo envía al cliente por WhatsApp (no se descarga desde el enlace)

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
