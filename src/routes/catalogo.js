// Catálogo de servicios: horas estimadas + repuestos/insumos que lleva cada uno
const express = require('express');
const db = require('../db');
const h = require('../helpers');
const config = require('../config');
const stock = require('../stock');

const router = express.Router();
const txt = (v) => {
  const s = String(v ?? '').trim();
  return s === '' ? null : s;
};
const numONull = (v) => {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const categoriaValida = (c) => (h.CATEGORIAS.some((x) => x.key === c) ? c : 'reparacion');
const tipoONull = (t) => (h.tipo(t) ? t : null);

router.get('/catalogo', async (req, res) => {
  const filtroTipo = tipoONull(req.query.tipo);
  const params = [];
  let where = '';
  if (filtroTipo) where = `WHERE (s.tipo_equipo IS NULL OR s.tipo_equipo = $${params.push(filtroTipo)})`;
  const items = await db.many(`
    SELECT s.*, (SELECT count(*)::int FROM catalogo_items i WHERE i.servicio_id = s.id) AS n_items
    FROM catalogo_servicios s ${where}
    ORDER BY s.activo DESC, s.nombre`, params);
  const general = await config.tarifaGeneral();
  for (const s of items) {
    const tarifa = s.tipo_equipo ? await config.tarifaPara(s.tipo_equipo) : general;
    s.estimado = s.horas !== null ? s.horas * tarifa : s.precio;
  }
  res.render('catalogo/lista', { items, filtroTipo, tarifa: general });
});

router.post('/catalogo', async (req, res) => {
  const b = req.body;
  if (!txt(b.nombre)) return res.redirect('/catalogo');
  const s = await db.one(
    `INSERT INTO catalogo_servicios (nombre, categoria, tipo_equipo, horas, precio)
     VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [txt(b.nombre), categoriaValida(b.categoria), tipoONull(b.tipo_equipo), numONull(b.horas), numONull(b.precio)]);
  req.flash('ok', 'Servicio creado. Agrega los repuestos que lleva.');
  res.redirect(`/catalogo/${s.id}`);
});

async function cargar(req, res) {
  const s = await db.one('SELECT * FROM catalogo_servicios WHERE id = $1', [parseInt(req.params.id, 10) || 0]);
  if (!s) res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Ese servicio no existe.' });
  return s;
}

router.get('/catalogo/:id', async (req, res) => {
  const s = await cargar(req, res);
  if (!s) return;
  const items = await db.many('SELECT * FROM catalogo_items WHERE servicio_id = $1 ORDER BY id', [s.id]);
  const tarifa = await config.tarifaPara(s.tipo_equipo);
  res.render('catalogo/editar', { s, items, tarifa, stockModo: stock.config().modo });
});

router.post('/catalogo/:id', async (req, res) => {
  const s = await cargar(req, res);
  if (!s) return;
  const b = req.body;
  await db.query(
    `UPDATE catalogo_servicios SET nombre = COALESCE($2, nombre), categoria = $3, tipo_equipo = $4,
       horas = $5, precio = $6, descripcion = $7, activo = $8 WHERE id = $1`,
    [s.id, txt(b.nombre), categoriaValida(b.categoria), tipoONull(b.tipo_equipo), numONull(b.horas),
      numONull(b.precio), txt(b.descripcion), b.activo === '1']);
  req.flash('ok', 'Servicio guardado.');
  res.redirect(`/catalogo/${s.id}`);
});

router.post('/catalogo/:id/items', async (req, res) => {
  const s = await cargar(req, res);
  if (!s) return;
  const b = req.body;
  let sku = txt(b.sku);
  let nombre = txt(b.nombre);
  let precio = numONull(b.precio_unit);
  if (sku && b.origen === 'stock') {
    try {
      const p = await stock.porSku(sku);
      if (p) { sku = p.sku; nombre = p.nombre; if (precio === null) precio = p.precio; }
    } catch (e) { console.error('Stock no disponible:', e.message); }
  }
  if (!nombre) {
    req.flash('error', 'Falta el nombre del repuesto.');
    return res.redirect(`/catalogo/${s.id}#kit`);
  }
  const cantidad = Math.max(numONull(b.cantidad) || 1, 0.01);
  const existente = sku ? await db.one('SELECT id FROM catalogo_items WHERE servicio_id = $1 AND sku = $2', [s.id, sku]) : null;
  if (existente) await db.query('UPDATE catalogo_items SET cantidad = cantidad + $2 WHERE id = $1', [existente.id, cantidad]);
  else {
    await db.query('INSERT INTO catalogo_items (servicio_id, sku, nombre, cantidad, precio_ref) VALUES ($1,$2,$3,$4,$5)',
      [s.id, sku, nombre, cantidad, precio]);
  }
  res.redirect(`/catalogo/${s.id}#kit`);
});

router.post('/catalogo/:id/items/:iid', async (req, res) => {
  const s = await cargar(req, res);
  if (!s) return;
  await db.query('UPDATE catalogo_items SET cantidad = $3 WHERE id = $1 AND servicio_id = $2',
    [parseInt(req.params.iid, 10) || 0, s.id, Math.max(numONull(req.body.cantidad) || 1, 0.01)]);
  res.redirect(`/catalogo/${s.id}#kit`);
});

router.post('/catalogo/:id/items/:iid/eliminar', async (req, res) => {
  const s = await cargar(req, res);
  if (!s) return;
  await db.query('DELETE FROM catalogo_items WHERE id = $1 AND servicio_id = $2', [parseInt(req.params.iid, 10) || 0, s.id]);
  res.redirect(`/catalogo/${s.id}#kit`);
});

module.exports = router;
