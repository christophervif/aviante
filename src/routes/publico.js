// Página pública que ve el cliente con el enlace de su orden (sin login)
const express = require('express');
const Ordenes = require('../ordenes');
const db = require('../db');

const router = express.Router();

router.get('/t/:token', async (req, res) => {
  const token = String(req.params.token || '');
  const o = /^[A-Za-z0-9_-]{10,40}$/.test(token) ? await Ordenes.obtenerPorToken(token) : null;
  if (!o) return res.status(404).render('error', { titulo: 'Orden no encontrada', mensaje: 'Revisa el enlace que te enviamos.', publico: true });
  o.notas = o.notas.filter((n) => n.visible_cliente);
  o.fotos = o.fotos.filter((f) => f.visible_cliente);
  res.set('X-Robots-Tag', 'noindex');
  res.render('publico', { o, mostrarPrecios: process.env.PUBLICO_MOSTRAR_PRECIOS !== 'false' });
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
