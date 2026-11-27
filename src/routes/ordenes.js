const crypto = require('crypto');
const express = require('express');
const db = require('../db');
const h = require('../helpers');
const Ordenes = require('../ordenes');
const stock = require('../stock');
const config = require('../config');

const router = express.Router();

const num = (v, def = 0) => {
  if (v === undefined || v === null || v === '') return def;
  const n = Number(String(v).replace(/[^\d.,-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : def;
};
const txt = (v) => {
  const s = String(v ?? '').trim();
  return s === '' ? null : s;
};

function limpiarChecklist(tipo, valores, obs) {
  const items = h.checklistDe(tipo);
  const validos = new Set(h.CHECK_VALORES.map((c) => c.key));
  const out = {};
  for (const [k] of items) {
    if (valores && validos.has(valores[k])) out[k] = valores[k];
  }
  if (txt(obs)) out._obs = txt(obs);
  return out;
}

async function mecanicos() {
  return db.many(`SELECT id, nombre FROM usuarios WHERE activo AND rol IN ('admin','mecanico') ORDER BY nombre`);
}

async function cargar(req, res) {
  const id = parseInt(req.params.id, 10);
  const o = Number.isInteger(id) ? await Ordenes.obtener(id) : null;
  if (!o) res.status(404).render('error', { titulo: 'No encontrada', mensaje: 'Esa orden no existe.' });
  return o;
}

/* ---------- Listado ---------- */

router.get('/ordenes', async (req, res) => {
  const estado = txt(req.query.estado);
  const q = txt(req.query.q);
  const where = [];
  const params = [];
  if (estado === 'activas') where.push(`o.estado = ANY($${params.push(h.ESTADOS_ACTIVOS)})`);
  else if (estado && h.ESTADO[estado]) where.push(`o.estado = $${params.push(estado)}`);
  if (q) {
    const idBuscado = parseInt(q.replace(/\D/g, ''), 10);
    const p = params.push(`%${q}%`);
    let cond = `c.nombre ILIKE $${p} OR c.telefono ILIKE $${p} OR e.marca ILIKE $${p} OR e.modelo ILIKE $${p} OR e.serial ILIKE $${p}
                OR replace(e.placa, ' ', '') ILIKE replace($${p}, ' ', '')`;
    if (Number.isInteger(idBuscado)) cond += ` OR o.id = $${params.push(idBuscado)}`;
    where.push(`(${cond})`);
  }
  const ordenes = await db.many(`
    SELECT o.id, o.estado, o.fecha_ingreso, o.fecha_estimada, o.problema,
           c.nombre AS cliente_nombre, e.tipo AS equipo_tipo, e.marca AS equipo_marca, e.modelo AS equipo_modelo,
           e.placa AS equipo_placa, m.nombre AS mecanico_nombre
    FROM ordenes o JOIN clientes c ON c.id = o.cliente_id JOIN equipos e ON e.id = o.equipo_id
    LEFT JOIN usuarios m ON m.id = o.mecanico_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY o.id DESC LIMIT 200`, params);
  res.render('ordenes/lista', { ordenes, estado: estado || '', q: q || '' });
});

/* ---------- Nueva orden ---------- */

router.get('/ordenes/nueva', async (req, res) => {
  let cliente = null;
  let equipos = [];
  const cid = parseInt(req.query.cliente_id, 10);
  if (Number.isInteger(cid)) {
    cliente = await db.one('SELECT * FROM clientes WHERE id = $1', [cid]);
    if (cliente) equipos = await db.many('SELECT * FROM equipos WHERE cliente_id = $1 ORDER BY id DESC', [cid]);
  }
  const diagnosticos = await db.many(
    `SELECT * FROM catalogo_servicios WHERE activo AND categoria = 'diagnostico' ORDER BY tipo_equipo NULLS LAST, nombre`);
  const tarifas = {};
  for (const t of h.tipos()) tarifas[t.key] = await config.tarifaPara(t.key);
  res.render('ordenes/nueva', {
    cliente, equipos, equipoId: parseInt(req.query.equipo_id, 10) || null,
    mecanicos: await mecanicos(), diagnosticos, tarifas, error: null,
  });
});

router.post('/ordenes', async (req, res) => {
  const b = req.body;
  const userId = req.session.user.id;
  const problema = txt(b.problema);
  const clienteExistente = Number.isInteger(parseInt(b.cliente_id, 10));
  const errorForm = !problema ? 'Describe el problema o el servicio solicitado.'
    : !clienteExistente && !txt(b.cliente_nombre) ? 'Elige un cliente o escribe el nombre del cliente nuevo.'
    : null;
  if (errorForm) {
    req.flash('error', errorForm);
    return res.redirect(clienteExistente ? `/ordenes/nueva?cliente_id=${parseInt(b.cliente_id, 10)}` : '/ordenes/nueva');
  }

  const id = await db.tx(async (cx) => {
    // Cliente: existente o nuevo
    let clienteId = parseInt(b.cliente_id, 10);
    if (!Number.isInteger(clienteId)) {
      const nombre = txt(b.cliente_nombre);
      if (!nombre) throw new Error('Falta el nombre del cliente');
      clienteId = (await cx.query(
        `INSERT INTO clientes (nombre, telefono, email, documento) VALUES ($1,$2,$3,$4) RETURNING id`,
        [nombre, txt(b.cliente_telefono), txt(b.cliente_email), txt(b.cliente_documento)]
      )).rows[0].id;
    }

    // Equipo: existente (del mismo cliente) o nuevo
    let equipoId = parseInt(b.equipo_id, 10);
    let tipo;
    if (Number.isInteger(equipoId)) {
      const e = (await cx.query('SELECT tipo FROM equipos WHERE id = $1 AND cliente_id = $2', [equipoId, clienteId])).rows[0];
      if (!e) throw new Error('El equipo no pertenece a ese cliente');
      tipo = e.tipo;
    } else {
      tipo = h.tipo(b.equipo_tipo) ? b.equipo_tipo : 'otro';
      const anio = parseInt(b.equipo_anio, 10);
      equipoId = (await cx.query(
        `INSERT INTO equipos (cliente_id, tipo, marca, modelo, serial, color, detalles, placa, anio)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [clienteId, tipo, txt(b.equipo_marca), txt(b.equipo_modelo), txt(b.equipo_serial), txt(b.equipo_color),
          txt(b.equipo_detalles), txt(b.equipo_placa) && txt(b.equipo_placa).toUpperCase().replace(/\s+/g, ''),
          anio >= 1900 && anio <= 2100 ? anio : null]
      )).rows[0].id;
    }

    const checklist = limpiarChecklist(tipo, b.chk && b.chk[tipo], b.chk_obs);
    const token = crypto.randomBytes(12).toString('base64url');
    const ordenId = (await cx.query(
      `INSERT INTO ordenes (token, cliente_id, equipo_id, mecanico_id, problema, checklist_entrada,
                            fecha_estimada, anticipo, kilometraje, creado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [token, clienteId, equipoId, parseInt(b.mecanico_id, 10) || null, problema, checklist,
        txt(b.fecha_estimada), num(b.anticipo), parseInt(String(b.kilometraje || '').replace(/\D/g, ''), 10) || null, userId]
    )).rows[0].id;
    await Ordenes.nota(ordenId, userId, 'Orden creada · Recibido', { tipo: 'estado', visible: true, client: cx });
    return ordenId;
  });

  // Diagnóstico inicial cobrado por horas
  const diagId = parseInt(b.diagnostico_id, 10);
  if (Number.isInteger(diagId)) {
    const o = await Ordenes.obtener(id);
    const r = await Ordenes.agregarServicioCatalogo(o, diagId, userId);
    if (r.avisos && r.avisos.length) req.flash('aviso', r.avisos.join(' '));
  }

  if (!req.session.flash) req.flash('ok', `Orden ${h.numeroOrden(id)} creada.`);
  res.redirect(`/ordenes/${id}`);
});

/* ---------- Detalle ---------- */

router.get('/ordenes/:id', async (req, res) => {
  const o = await cargar(req, res);
  if (!o) return;
  const [catalogo, mecs, tarifa] = await Promise.all([
    db.many(`SELECT s.*, (SELECT count(*)::int FROM catalogo_items i WHERE i.servicio_id = s.id) AS n_items
             FROM catalogo_servicios s WHERE s.activo AND (s.tipo_equipo IS NULL OR s.tipo_equipo = $1)
             ORDER BY s.nombre`, [o.equipo_tipo]),
    mecanicos(),
    config.tarifaPara(o.equipo_tipo),
  ]);
  const base = `${req.protocol}://${req.get('host')}`;
  const enlace = `${process.env.APP_URL || base}/t/${o.token}`;
  res.render('ordenes/detalle', { o, catalogo, mecanicos: mecs, enlace, tarifa, stockModo: stock.config().modo });
});

router.post('/ordenes/:id/estado', async (req, res) => {
  const o = await cargar(req, res);
  if (!o) return;
  const nuevo = req.body.estado;
  if (!h.ESTADO[nuevo] || nuevo === o.estado) return res.redirect(`/ordenes/${o.id}`);
  await db.query(
    `UPDATE ordenes SET estado = $2, actualizado_en = now(),
       fecha_entrega = CASE WHEN $2 = 'entregado' THEN now() ELSE NULL END
     WHERE id = $1`, [o.id, nuevo]);
  const comentario = txt(req.body.comentario);
  await Ordenes.nota(o.id, req.session.user.id,
    `${h.estadoLabel(o.estado)} → ${h.estadoLabel(nuevo)}${comentario ? ' · ' + comentario : ''}`,
    { tipo: 'estado', visible: true });
  res.redirect(`/ordenes/${o.id}`);
});

router.post('/ordenes/:id/datos', async (req, res) => {
  const o = await cargar(req, res);
  if (!o) return;
  const b = req.body;
  await db.query(
    `UPDATE ordenes SET problema = COALESCE($2, problema), diagnostico = $3, mecanico_id = $4,
       fecha_estimada = $5, anticipo = $6, descuento = $7, kilometraje = $8, actualizado_en = now() WHERE id = $1`,
    [o.id, txt(b.problema), txt(b.diagnostico), parseInt(b.mecanico_id, 10) || null,
      txt(b.fecha_estimada), num(b.anticipo), num(b.descuento),
      parseInt(String(b.kilometraje || '').replace(/\D/g, ''), 10) || null]);
  if (num(b.descuento) !== o.descuento) await Ordenes.invalidarRegistroVentas(o.id, req.session.user.id);
  req.flash('ok', 'Datos guardados.');
  res.redirect(`/ordenes/${o.id}#datos`);
});

router.post('/ordenes/:id/checklist/:cual', async (req, res) => {
  const o = await cargar(req, res);
  if (!o) return;
  const col = req.params.cual === 'salida' ? 'checklist_salida' : 'checklist_entrada';
  const data = limpiarChecklist(o.equipo_tipo, req.body.chk, req.body.chk_obs);
  await db.query(`UPDATE ordenes SET ${col} = $2, actualizado_en = now() WHERE id = $1`, [o.id, data]);
  req.flash('ok', `Checklist de ${req.params.cual === 'salida' ? 'salida' : 'entrada'} guardado.`);
  res.redirect(`/ordenes/${o.id}#checklist`);
});

/* ---------- Mano de obra ---------- */

router.post('/ordenes/:id/servicios', async (req, res) => {
  const o = await cargar(req, res);
  if (!o) return;
  const b = req.body;
  const catId = parseInt(b.catalogo_id, 10);
  if (Number.isInteger(catId)) {
    const r = await Ordenes.agregarServicioCatalogo(o, catId, req.session.user.id);
    if (r.avisos && r.avisos.length) req.flash('aviso', r.avisos.join(' '));
  } else {
    // Servicio manual: por horas (horas × tarifa) o con valor fijo
    const descripcion = txt(b.descripcion);
    if (!descripcion) {
      req.flash('error', 'Escribe la descripción del trabajo.');
      return res.redirect(`/ordenes/${o.id}#servicios`);
    }
    const hrs = num(b.horas, null);
    const fijo = num(b.precio_unit, null);
    const categoria = h.CATEGORIAS.some((c) => c.key === b.categoria) ? b.categoria : 'adicional';
    let tarifa = null;
    let precio = fijo || 0;
    if (hrs && fijo === null) {
      tarifa = await config.tarifaPara(o.equipo_tipo);
      precio = hrs * tarifa;
    }
    await db.query(
      `INSERT INTO orden_servicios (orden_id, descripcion, categoria, horas, tarifa_hora, cantidad, precio_unit)
       VALUES ($1,$2,$3,$4,$5,1,$6)`,
      [o.id, descripcion, categoria, hrs || null, tarifa, precio]);
  }
  await Ordenes.tocar(o.id);
  await Ordenes.invalidarRegistroVentas(o.id, req.session.user.id);
  res.redirect(`/ordenes/${o.id}#servicios`);
});

// Ajustar horas, tarifa o valor de una línea de mano de obra
router.post('/ordenes/:id/servicios/:sid', async (req, res) => {
  const o = await cargar(req, res);
  if (!o) return;
  const sid = parseInt(req.params.sid, 10) || 0;
  const linea = o.servicios.find((x) => x.id === sid);
  if (!linea) return res.redirect(`/ordenes/${o.id}#servicios`);
  const b = req.body;
  const hrs = num(b.horas, null);
  let tarifa = num(b.tarifa_hora, null);
  let precio;
  if (hrs) {
    if (tarifa === null) tarifa = linea.tarifa_hora ?? await config.tarifaPara(o.equipo_tipo);
    precio = hrs * tarifa;
  } else {
    tarifa = null;
    precio = num(b.precio_unit, linea.precio_unit);
  }
  await db.query('UPDATE orden_servicios SET horas = $3, tarifa_hora = $4, precio_unit = $5, cantidad = 1 WHERE id = $1 AND orden_id = $2',
    [sid, o.id, hrs || null, tarifa, precio]);
  await Ordenes.tocar(o.id);
  await Ordenes.invalidarRegistroVentas(o.id, req.session.user.id);
  res.redirect(`/ordenes/${o.id}#servicios`);
});

router.post('/ordenes/:id/servicios/:sid/eliminar', async (req, res) => {
  const o = await cargar(req, res);
  if (!o) return;
  await db.query('DELETE FROM orden_servicios WHERE id = $1 AND orden_id = $2', [req.params.sid, o.id]);
  await Ordenes.tocar(o.id);
  await Ordenes.invalidarRegistroVentas(o.id, req.session.user.id);
  res.redirect(`/ordenes/${o.id}#servicios`);
});

/* ---------- Repuestos (desde el stock del sistema de ventas) ---------- */

router.post('/ordenes/:id/repuestos', async (req, res) => {
  const o = await cargar(req, res);
  if (!o) return;
  const b = req.body;
  const cantidad = Math.max(num(b.cantidad, 1), 0.01);
  let sku = txt(b.sku);
  let nombre = txt(b.nombre);
  let precio = num(b.precio_unit, null);
  let origen = 'manual';

  if (sku && b.origen === 'stock') {
    // Se toma el dato fresco del inventario para que el SKU y el nombre sean exactos
    try {
      const p = await stock.porSku(sku);
      if (p) {
        sku = p.sku;
        nombre = p.nombre;
        if (precio === null) precio = p.precio;
        origen = 'stock';
        if (p.stock !== null && cantidad > p.stock) {
          req.flash('aviso', `Ojo: en el sistema de ventas solo hay ${h.cantidad(p.stock)} de ${p.sku}.`);
        }
      }
    } catch (e) {
      console.error('Stock no disponible:', e.message);
      origen = 'stock'; // se guarda con los datos que vinieron del buscador
    }
  }
  if (!nombre) {
    req.flash('error', 'Falta el nombre del repuesto.');
    return res.redirect(`/ordenes/${o.id}#repuestos`);
  }

  // Si ya está el mismo SKU, se suma la cantidad
  const existente = sku
    ? await db.one('SELECT id FROM orden_repuestos WHERE orden_id = $1 AND sku = $2 AND orden_servicio_id IS NULL', [o.id, sku])
    : null;
  if (existente) {
    await db.query('UPDATE orden_repuestos SET cantidad = cantidad + $2 WHERE id = $1', [existente.id, cantidad]);
  } else {
    await db.query(
      `INSERT INTO orden_repuestos (orden_id, sku, nombre, cantidad, precio_unit, origen, creado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [o.id, sku, nombre, cantidad, precio || 0, origen, req.session.user.id]);
  }
  await Ordenes.tocar(o.id);
  await Ordenes.invalidarRegistroVentas(o.id, req.session.user.id);
  res.redirect(`/ordenes/${o.id}#repuestos`);
});

router.post('/ordenes/:id/repuestos/:rid', async (req, res) => {
  const o = await cargar(req, res);
  if (!o) return;
  await db.query(
    'UPDATE orden_repuestos SET cantidad = $3, precio_unit = $4 WHERE id = $1 AND orden_id = $2',
    [req.params.rid, o.id, Math.max(num(req.body.cantidad, 1), 0.01), num(req.body.precio_unit)]);
  await Ordenes.tocar(o.id);
  await Ordenes.invalidarRegistroVentas(o.id, req.session.user.id);
  res.redirect(`/ordenes/${o.id}#repuestos`);
});

router.post('/ordenes/:id/repuestos/:rid/eliminar', async (req, res) => {
  const o = await cargar(req, res);
  if (!o) return;
  await db.query('DELETE FROM orden_repuestos WHERE id = $1 AND orden_id = $2', [req.params.rid, o.id]);
  await Ordenes.tocar(o.id);
  await Ordenes.invalidarRegistroVentas(o.id, req.session.user.id);
  res.redirect(`/ordenes/${o.id}#repuestos`);
});

/* ---------- Notas ---------- */

router.post('/ordenes/:id/notas', async (req, res) => {
  const o = await cargar(req, res);
  if (!o) return;
  const texto = txt(req.body.texto);
  if (texto) {
    await Ordenes.nota(o.id, req.session.user.id, texto, { visible: req.body.visible_cliente === '1' });
    await Ordenes.tocar(o.id);
  }
  res.redirect(`/ordenes/${o.id}#notas`);
});

/* ---------- Ticket y resumen para ventas ---------- */

router.get('/ordenes/:id/ticket', async (req, res) => {
  const o = await cargar(req, res);
  if (!o) return;
  const base = `${req.protocol}://${req.get('host')}`;
  res.render('ordenes/ticket', { o, enlace: `${process.env.APP_URL || base}/t/${o.token}` });
});

router.get('/ordenes/:id/resumen', async (req, res) => {
  const o = await cargar(req, res);
  if (!o) return;
  res.render('ordenes/resumen', { o, skuManoObra: process.env.SKU_MANO_OBRA || '' });
});

router.post('/ordenes/:id/ventas', async (req, res) => {
  const o = await cargar(req, res);
  if (!o) return;
  if (req.body.accion === 'desmarcar') {
    await db.query('UPDATE ordenes SET ventas_registrado_en = NULL, ventas_registrado_por = NULL WHERE id = $1', [o.id]);
    await Ordenes.nota(o.id, req.session.user.id, 'Se desmarcó el registro en el sistema de ventas.', { tipo: 'sistema' });
  } else {
    await db.query('UPDATE ordenes SET ventas_registrado_en = now(), ventas_registrado_por = $2 WHERE id = $1', [o.id, req.session.user.id]);
    await Ordenes.nota(o.id, req.session.user.id, 'Repuestos y mano de obra registrados en el sistema de ventas.', { tipo: 'sistema' });
    req.flash('ok', `${o.numero} marcada como registrada en ventas.`);
  }
  const volver = req.body.volver;
  res.redirect(volver && volver.startsWith('/') && !volver.startsWith('//') ? volver : `/ordenes/${o.id}/resumen`);
});

module.exports = router;
