// Repuestos: catálogo propio para identificar cada pieza de cada motor y pedirla sin errores.
// Los modelos del catálogo de motores (Marcas y modelos) usan un despiece; varios modelos pueden compartirlo
// y un despiece puede ser variación de otro.
const express = require('express');
const db = require('../db');
const R = require('../repuestos');
const { requireAdmin } = require('../auth');

const router = express.Router();
const txt = (v, max = 2000) => {
  const s = String(v ?? '').trim();
  return s === '' ? null : s.slice(0, max);
};
const idDe = (v) => {
  const n = parseInt(v, 10);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const enLista = (lista, k, def) => (lista.some((x) => x.key === k) ? k : def);
const cantidadDe = (v) => {
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return n > 0 && n < 1000 ? n : 1;
};
const ordenDe = (pos) => (/^\d+$/.test(pos || '') ? parseInt(pos, 10) : 900);

function esImagen(buf) {
  return buf && buf.length > 12 && ((buf[0] === 0xff && buf[1] === 0xd8) || buf.slice(1, 4).toString() === 'PNG');
}

async function piezaOr404(req, res) {
  const r = await db.one(`SELECT r.*, (r.foto IS NOT NULL) AS tiene_foto, u.nombre AS verificado_por_nombre
                          FROM repuestos r LEFT JOIN usuarios u ON u.id = r.verificado_por WHERE r.id = $1`, [idDe(req.params.id) || 0]);
  if (!r) res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Esa pieza no existe.' });
  return r;
}

const tocar = (id) => db.query('UPDATE repuestos SET actualizado_en = now() WHERE id = $1', [id]);
const tocarDespiece = (id) => db.query('UPDATE despieces SET actualizado_en = now() WHERE id = $1', [id]);

// Lista de piezas para los selectores (nombre, genérico y primer código)
const piezasParaElegir = () => db.many(`
  SELECT r.id, r.nombre, r.generico, r.medidas,
         (SELECT c.codigo FROM repuesto_codigos c WHERE c.repuesto_id = r.id ORDER BY c.orden, c.id LIMIT 1) AS codigo
  FROM repuestos r ORDER BY r.nombre, r.generico NULLS LAST, r.id`);

/* ---------- Lista: por modelo, búsqueda o resumen ---------- */

router.get('/repuestos', async (req, res) => {
  const q = txt(req.query.q, 80);
  const modeloId = idDe(req.query.modelo);
  const ctx = await R.contexto();
  const familias = R.familias(ctx);
  let modelo = null;
  let raiz = null;
  let para = null;
  let tabla = null;
  let piezas = [];

  if (q) {
    const nq = `%${R.normalizar(q)}%`;
    piezas = await db.many(`
      SELECT r.*, r.id AS repuesto_id, (r.foto IS NOT NULL) AS tiene_foto
      FROM repuestos r
      WHERE ${R.SQL_NORMALIZAR(`concat_ws(' ', r.nombre, r.generico, r.medidas, r.kuranko_sku, r.kuranko_nombre)`)} LIKE $1
         OR EXISTS (SELECT 1 FROM repuesto_codigos c WHERE c.repuesto_id = r.id AND ${R.SQL_NORMALIZAR('c.codigo')} LIKE $1)
         OR EXISTS (SELECT 1 FROM despiece_piezas p WHERE p.repuesto_id = r.id AND ${R.SQL_NORMALIZAR('p.codigo_motor')} LIKE $1)
         OR EXISTS (SELECT 1 FROM repuesto_precios pr WHERE pr.repuesto_id = r.id AND ${R.SQL_NORMALIZAR('pr.codigo')} LIKE $1)
      ORDER BY r.nombre LIMIT 200`, [nq]);
    // También por motor: piezas de los despieces de los modelos cuyo nombre coincide
    const modelosQ = ctx.modelos.filter((m) => m.despiece_id && R.normalizar(`${m.marca} ${m.nombre}`).includes(R.normalizar(q)));
    const ya = new Set(piezas.map((p) => p.id));
    const extra = [...new Set(modelosQ.flatMap((m) => R.visibles(ctx, m.despiece_id).map((f) => f.repuesto_id)))].filter((id) => !ya.has(id));
    if (extra.length) piezas = piezas.concat(await db.many('SELECT r.*, r.id AS repuesto_id FROM repuestos r WHERE r.id = ANY($1) ORDER BY r.nombre', [extra]));
    for (const p of piezas) {
      p.donde = R.dondeVa(ctx, p.id).map((x) => {
        const mods = x.modelos.map((m) => `${m.marca} ${m.nombre}`).join(', ');
        return `${mods || x.despiece.nombre}${x.fila.posicion ? ' · pos. ' + x.fila.posicion : ''}`;
      }).join(' | ');
    }
  } else {
    let elegido = null;
    if (modeloId) {
      modelo = ctx.modelos.find((m) => m.id === modeloId);
      if (!modelo) return res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Ese modelo de motor no existe.' });
      if (modelo.despiece_id) elegido = ctx.despieces.get(modelo.despiece_id);
    } else if (idDe(req.query.despiece)) {
      elegido = ctx.despieces.get(idDe(req.query.despiece));
      if (!elegido) return res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Ese despiece no existe.' });
    }
    if (elegido) {
      raiz = R.raizDe(ctx, elegido.id);
      tabla = R.tablaFamilia(ctx, raiz.id);
      const miembros = [raiz].concat(tabla.variaciones);
      // Si se eligió una base común sin modelos, se muestra para la primera variación que sí tiene modelos
      para = miembros.find((d) => d.id === idDe(req.query.para))
        || miembros.find((d) => d.id === elegido.id && (d.modelos.length || !tabla.variaciones.length))
        || tabla.variaciones.find((v) => v.modelos.length) || raiz;
      const iPara = tabla.variaciones.findIndex((v) => v.id === para.id);
      // Para cada fila de la tabla, la fila efectiva del motor elegido (la que va al pedido)
      for (const f of tabla.filas) {
        if (iPara < 0) f.paraFila = f.soloEn ? null : f;
        else {
          const c = f.celdas[iPara];
          f.paraFila = ['igual', 'cambia', 'solo', 'tambien'].includes(c.tipo) ? c.fila : null;
        }
      }
      piezas = tabla.filas;
    }
  }

  const ids = new Set(piezas.map((p) => p.repuesto_id));
  if (tabla) tabla.filas.forEach((f) => f.celdas.forEach((c) => c.fila && ids.add(c.fila.repuesto_id)));
  const codigos = await R.codigosDe([...ids].filter(Boolean));
  const precios = req.session.user.rol === 'admin' ? await R.preciosMinDe([...ids].filter(Boolean)) : {};
  const paraFilas = tabla ? tabla.filas.map((f) => f.paraFila).filter(Boolean) : [];
  const resumen = tabla ? {
    total: paraFilas.length,
    seguras: paraFilas.filter(R.seguro).length,
    medir: paraFilas.filter((p) => !p.verificado_en && ['por_verificar', 'conflicto'].includes(p.estado)).length,
    sinMedida: paraFilas.filter((p) => !p.verificado_en && p.estado === 'sin_medida').length,
  } : null;
  // Foto del despiece y sus marcas (puntos que llevan a cada pieza)
  const fotoDe = para && para.tiene_foto ? para : (raiz && raiz.tiene_foto ? raiz : null);
  const marcas = fotoDe ? await db.many(`
    SELECT m.id, m.fila_id, m.x, m.y, m.mostrar_numero, p.posicion, r.nombre
      FROM despiece_marcas m JOIN despiece_piezas p ON p.id = m.fila_id LEFT JOIN repuestos r ON r.id = p.repuesto_id
     WHERE m.despiece_id = $1 ORDER BY m.id`, [fotoDe.id]) : [];
  const filasFoto = fotoDe ? R.visibles(ctx, fotoDe.id).map((f) => ({ id: f.origen, posicion: f.posicion, nombre: f.nombre })) : [];
  res.render('repuestos/lista', {
    fotoDe, marcas, filasFoto,
    familias, modelo, raiz, para, tabla, piezas, codigos, precios, resumen, q: q || '', R,
    despiecesTodos: modelo && !raiz ? [...ctx.despieces.values()] : [],
  });
});

/* ---------- Nueva pieza ---------- */

router.get('/repuestos/nueva', async (req, res) => {
  const ctx = await R.contexto();
  let despieceId = idDe(req.query.despiece);
  const modeloId = idDe(req.query.modelo);
  if (!despieceId && modeloId) despieceId = (ctx.modelos.find((m) => m.id === modeloId) || {}).despiece_id || null;
  res.render('repuestos/nueva', { despieces: [...ctx.despieces.values()], despieceId, R });
});

router.post('/repuestos', async (req, res) => {
  const b = req.body;
  const nombre = txt(b.nombre, 160);
  const despieceId = idDe(b.despiece_id);
  if (!nombre) {
    req.flash('error', 'Escribe qué pieza es (por ejemplo: Rodamiento izquierdo del cigüeñal).');
    return res.redirect('/repuestos/nueva' + (despieceId ? `?despiece=${despieceId}` : ''));
  }
  const id = await db.tx(async (c) => {
    const r = (await c.query(`
      INSERT INTO repuestos (nombre, tipo, generico, medidas, sellos, exclusivo, estado, nota, fuentes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [nombre, enLista(R.TIPOS, b.tipo, 'otro'), txt(b.generico, 120), txt(b.medidas, 60), txt(b.sellos, 300),
      b.exclusivo === '1', enLista(R.ESTADOS, b.estado, 'por_verificar'), txt(b.nota), txt(b.fuentes, 300)])).rows[0];
    if (despieceId) {
      const pos = txt(b.posicion, 10);
      await c.query(`INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, codigo_motor, orden) VALUES ($1,$2,$3,$4,$5,$6)`,
        [despieceId, r.id, pos, cantidadDe(b.cantidad), txt(b.codigo_motor, 80), ordenDe(pos)]);
    }
    if (txt(b.codigo, 80)) {
      await c.query('INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, orden) VALUES ($1,$2,$3,1)',
        [r.id, txt(b.fuente, 80) || 'Sin fuente', txt(b.codigo, 80)]);
    }
    return r.id;
  });
  req.flash('ok', 'Pieza creada. Agrega sus códigos, fotos y qué otras piezas sirven.');
  res.redirect(`/repuestos/${id}`);
});

/* ======================= Despieces ======================= */

router.get('/repuestos/despieces', async (req, res) => {
  const ctx = await R.contexto();
  const despieces = [...ctx.despieces.values()].map((d) => ({ ...d, n: R.visibles(ctx, d.id).length }));
  const variaciones = (id) => despieces.filter((d) => d.base_id === id);
  const raices = despieces.filter((d) => !d.base_id);
  res.render('repuestos/despieces', { raices, variaciones, despieces, sinDespiece: ctx.modelos.filter((m) => !m.despiece_id && m.activo) });
});

router.post('/repuestos/despieces', requireAdmin, async (req, res) => {
  const b = req.body;
  const nombre = txt(b.nombre, 120);
  const desdeId = idDe(b.desde_id);
  if (!nombre) {
    req.flash('error', 'Ponle un nombre al despiece.');
    return res.redirect('/repuestos/despieces');
  }
  try {
    const id = await db.tx(async (c) => {
      const modo = b.modo === 'variacion' && desdeId ? 'variacion' : (b.modo === 'clonar' && desdeId ? 'clonar' : 'vacio');
      const d = (await c.query('INSERT INTO despieces (nombre, base_id) VALUES ($1,$2) RETURNING id',
        [nombre, modo === 'variacion' ? desdeId : null])).rows[0];
      if (modo === 'clonar') {
        const ctx = await R.contexto();
        for (const f of R.visibles(ctx, desdeId)) {
          await c.query(`INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, nota, codigo_motor, orden)
                         VALUES ($1,$2,$3,$4,$5,$6,$7)`, [d.id, f.repuesto_id, f.posicion, f.cantidad, f.nota, f.codigo_motor, f.orden]);
        }
        // También sus servicios (Mantenimiento, Overhaul…)
        for (const s of await R.serviciosDe(desdeId)) {
          const n = (await c.query(`INSERT INTO despiece_servicios (despiece_id, tipo, nombre, basado_en, nota, orden)
                                    VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [d.id, s.tipo, s.nombre, s.basado_en, s.nota, s.orden])).rows[0];
          for (const [rid, cant] of s.piezas) {
            await c.query('INSERT INTO despiece_servicio_piezas (servicio_id, repuesto_id, cantidad) VALUES ($1,$2,$3)', [n.id, rid, cant]);
          }
        }
      }
      return d.id;
    });
    req.flash('ok', 'Despiece creado. Asígnale los modelos de tu catálogo que lo usan.');
    res.redirect(`/repuestos/despieces/${id}`);
  } catch (e) {
    req.flash('error', e.code === '23505' ? 'Ya existe un despiece con ese nombre.' : 'No se pudo crear el despiece.');
    res.redirect('/repuestos/despieces');
  }
});

router.get('/repuestos/despieces/:id', async (req, res) => {
  const ctx = await R.contexto();
  const d = ctx.despieces.get(idDe(req.params.id) || 0);
  if (!d) return res.status(404).render('error', { titulo: 'No encontrado', mensaje: 'Ese despiece no existe.' });
  const filas = R.efectivas(ctx, d.id);
  const codigos = await R.codigosDe([...new Set(filas.map((f) => f.repuesto_id).filter(Boolean))]);
  // Bases posibles para convertirlo en variación: raíces distintas de él
  const bases = [...ctx.despieces.values()].filter((x) => !x.base_id && x.id !== d.id);
  const hijas = [...ctx.despieces.values()].filter((x) => x.base_id === d.id);
  res.render('repuestos/despiece', {
    d, filas, codigos, bases, hijas, R,
    paquetesUso: await db.many(`SELECT c.id, c.nombre, c.precio, c.activo, count(*)::int AS n
                                  FROM catalogo_items i JOIN catalogo_servicios c ON c.id = i.servicio_id
                                 WHERE i.repuesto_id IN (SELECT repuesto_id FROM despiece_piezas WHERE despiece_id = $1 AND repuesto_id IS NOT NULL)
                                 GROUP BY c.id ORDER BY c.activo DESC, c.orden, c.nombre`, [d.id]),
    modelos: ctx.modelos.filter((m) => m.activo || m.despiece_id === d.id),
    despiecesPorId: ctx.despieces,
    piezas: await piezasParaElegir(),
  });
});

/* ---------- Servicios del despiece: qué piezas lleva cada uno ---------- */
router.post('/repuestos/despieces/:id/servicios', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  const nombre = txt(req.body.nombre, 60);
  const tipo = R.tipoServicioDe(req.body.tipo);
  if (!nombre || !tipo) {
    req.flash('error', 'Ponle nombre y tipo al servicio.');
    return res.redirect(`/repuestos/despieces/${id}#servicios`);
  }
  try {
    await db.tx(async (c) => {
      const s = (await c.query(`INSERT INTO despiece_servicios (despiece_id, tipo, nombre, basado_en, orden)
                                VALUES ($1,$2,$3,$4,(SELECT COALESCE(max(orden),0)+1 FROM despiece_servicios WHERE despiece_id = $1)) RETURNING id`,
      [id, tipo, nombre, txt(req.body.basado_en, 200)])).rows[0];
      const desde = idDe(req.body.copiar_de);
      if (desde) {
        const origen = (await R.serviciosDe(id)).find((x) => x.id === desde);
        if (origen) {
          for (const [rid, cant] of origen.piezas) {
            await c.query('INSERT INTO despiece_servicio_piezas (servicio_id, repuesto_id, cantidad) VALUES ($1,$2,$3)', [s.id, rid, cant]);
          }
        }
      }
    });
    await tocarDespiece(id);
    req.flash('ok', `Servicio «${nombre}» creado. Marca sus piezas en la tabla.`);
  } catch (e) {
    req.flash('error', e.code === '23505' ? 'Ya hay un servicio con ese nombre en este despiece.' : 'No se pudo crear el servicio.');
  }
  res.redirect(`/repuestos/despieces/${id}#servicios`);
});

router.post('/repuestos/despieces/:id/servicios/:sid', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  const sid = idDe(req.params.sid) || 0;
  try {
    await db.query(`UPDATE despiece_servicios SET nombre = COALESCE($3, nombre), tipo = COALESCE($4, tipo), basado_en = $5, nota = $6
                    WHERE id = $2 AND despiece_id = $1`,
    [id, sid, txt(req.body.nombre, 60), R.tipoServicioDe(req.body.tipo), txt(req.body.basado_en, 200), txt(req.body.nota, 300)]);
    await tocarDespiece(id);
    req.flash('ok', 'Servicio actualizado.');
  } catch (e) {
    req.flash('error', 'Ya hay un servicio con ese nombre en este despiece.');
  }
  res.redirect(`/repuestos/despieces/${id}#servicios`);
});

router.post('/repuestos/despieces/:id/servicios/:sid/eliminar', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  await db.query('DELETE FROM despiece_servicios WHERE id = $2 AND despiece_id = $1', [id, idDe(req.params.sid) || 0]);
  await tocarDespiece(id);
  req.flash('ok', 'Servicio eliminado.');
  res.redirect(`/repuestos/despieces/${id}#servicios`);
});

// Poner o quitar una pieza de un servicio (desde la tabla del despiece)
router.post('/repuestos/despieces/:id/servicios/:sid/pieza', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  const sid = idDe(req.params.sid) || 0;
  const rid = idDe(req.body.repuesto_id);
  const sv = await db.one('SELECT id FROM despiece_servicios WHERE id = $1 AND despiece_id = $2', [sid, id]);
  if (sv && rid) {
    if (req.body.incluir === '1') {
      await db.query(`INSERT INTO despiece_servicio_piezas (servicio_id, repuesto_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [sid, rid]);
    } else {
      await db.query('DELETE FROM despiece_servicio_piezas WHERE servicio_id = $1 AND repuesto_id = $2', [sid, rid]);
    }
    await tocarDespiece(id);
  }
  if ((req.get('accept') || '').includes('application/json')) return res.json({ ok: !!sv });
  res.redirect(`/repuestos/despieces/${id}#piezas`);
});

router.post('/repuestos/despieces/:id', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  try {
    await db.query('UPDATE despieces SET nombre = COALESCE($2, nombre), codigos_motor = $3, nota = $4, actualizado_en = now() WHERE id = $1',
      [id, txt(req.body.nombre, 120), txt(req.body.codigos_motor, 500), txt(req.body.nota)]);
    req.flash('ok', 'Despiece actualizado.');
  } catch (e) {
    req.flash('error', e.code === '23505' ? 'Ya existe un despiece con ese nombre.' : 'No se pudo guardar.');
  }
  res.redirect(`/repuestos/despieces/${id}`);
});

// Modelos del catálogo de motores que usan este despiece
router.post('/repuestos/despieces/:id/modelos', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  const ids = [].concat(req.body.modelo_ids || []).map(idDe).filter(Boolean);
  await db.tx(async (c) => {
    await c.query('UPDATE motor_modelos SET despiece_id = NULL WHERE despiece_id = $1 AND NOT (id = ANY($2))', [id, ids]);
    if (ids.length) await c.query('UPDATE motor_modelos SET despiece_id = $1 WHERE id = ANY($2)', [id, ids]);
  });
  req.flash('ok', 'Modelos asignados.');
  res.redirect(`/repuestos/despieces/${id}#modelos`);
});

// Asignar desde la vista de un modelo que aún no tiene despiece
router.post('/repuestos/modelo/:modelo/despiece', requireAdmin, async (req, res) => {
  const modeloId = idDe(req.params.modelo) || 0;
  await db.query('UPDATE motor_modelos SET despiece_id = $2 WHERE id = $1', [modeloId, idDe(req.body.despiece_id)]);
  res.redirect(`/repuestos?modelo=${modeloId}`);
});

// Agregar una pieza (en una variación, queda como "solo aquí")
router.post('/repuestos/despieces/:id/filas', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  const repuestoId = idDe(req.body.repuesto_id);
  if (repuestoId) {
    const pos = txt(req.body.posicion, 10);
    await db.query(`INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, codigo_motor, nota, orden) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [id, repuestoId, pos, cantidadDe(req.body.cantidad), txt(req.body.codigo_motor, 80), txt(req.body.nota, 200), ordenDe(pos)]);
    await tocarDespiece(id);
  }
  res.redirect(`/repuestos/despieces/${id}#piezas`);
});

// Editar una fila propia (pieza, posición, cantidad, código en este motor, nota)
router.post('/repuestos/despieces/:id/filas/:fid', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  const pos = txt(req.body.posicion, 10);
  await db.query(`UPDATE despiece_piezas SET repuesto_id = COALESCE($3, repuesto_id), posicion = $4, cantidad = $5, codigo_motor = $6, nota = $7, orden = $8
                  WHERE id = $2 AND despiece_id = $1 AND NOT quitar`,
  [id, idDe(req.params.fid) || 0, idDe(req.body.repuesto_id), pos, cantidadDe(req.body.cantidad), txt(req.body.codigo_motor, 80), txt(req.body.nota, 200), ordenDe(pos)]);
  await tocarDespiece(id);
  res.redirect(`/repuestos/despieces/${id}#piezas`);
});

// Borrar una fila propia: quita la pieza, deshace un cambio (vuelve a heredar) o restaura una quitada
router.post('/repuestos/despieces/:id/filas/:fid/eliminar', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  await db.query('DELETE FROM despiece_piezas WHERE id = $2 AND despiece_id = $1', [id, idDe(req.params.fid) || 0]);
  await tocarDespiece(id);
  res.redirect(`/repuestos/despieces/${id}#piezas`);
});

// En una variación: cambiar una fila heredada (otra pieza, posición, cantidad o código)
router.post('/repuestos/despieces/:id/cambiar', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  const origen = idDe(req.body.origen);
  const ctx = await R.contexto();
  const heredada = R.efectivas(ctx, id).find((f) => f.origen === origen && f.var === 'heredada');
  if (heredada) {
    const pos = txt(req.body.posicion, 10);
    await db.query(`INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, codigo_motor, nota, orden, reemplaza_id)
                    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [id, idDe(req.body.repuesto_id) || heredada.repuesto_id, pos, cantidadDe(req.body.cantidad), txt(req.body.codigo_motor, 80),
      txt(req.body.nota, 200), ordenDe(pos), origen]);
    await tocarDespiece(id);
  }
  res.redirect(`/repuestos/despieces/${id}#piezas`);
});

// En una variación: quitar una fila heredada
router.post('/repuestos/despieces/:id/quitar', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  const origen = idDe(req.body.origen);
  const ctx = await R.contexto();
  const f = R.efectivas(ctx, id).find((x) => x.origen === origen && x.var === 'heredada');
  if (f) {
    await db.query('INSERT INTO despiece_piezas (despiece_id, reemplaza_id, quitar, orden) VALUES ($1,$2,TRUE,$3)', [id, origen, f.orden]);
    await tocarDespiece(id);
  }
  res.redirect(`/repuestos/despieces/${id}#piezas`);
});

// Convertir un despiece en variación de otro (deja solo las diferencias)
router.post('/repuestos/despieces/:id/variacion', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  try {
    await db.tx((c) => c.query('SELECT despiece_hacer_variacion($1, $2)', [id, idDe(req.body.base_id)]));
    req.flash('ok', 'Ahora es una variación: solo guarda lo que cambia.');
  } catch (e) {
    req.flash('error', 'No se pudo convertir: ' + e.message);
  }
  res.redirect(`/repuestos/despieces/${id}`);
});

// Volver independiente: copia las piezas efectivas y corta la herencia
router.post('/repuestos/despieces/:id/independizar', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  const ctx = await R.contexto();
  const d = ctx.despieces.get(id);
  if (d && d.base_id) {
    if ([...ctx.despieces.values()].some((x) => x.base_id === id)) {
      req.flash('error', 'Otros despieces son variaciones de este: no se puede independizar todavía.');
      return res.redirect(`/repuestos/despieces/${id}`);
    }
    const filas = R.visibles(ctx, id);
    await db.tx(async (c) => {
      await c.query('DELETE FROM despiece_piezas WHERE despiece_id = $1', [id]);
      for (const f of filas) {
        await c.query(`INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, nota, codigo_motor, orden)
                       VALUES ($1,$2,$3,$4,$5,$6,$7)`, [id, f.repuesto_id, f.posicion, f.cantidad, f.nota, f.codigo_motor, f.orden]);
      }
      await c.query('UPDATE despieces SET base_id = NULL, actualizado_en = now() WHERE id = $1', [id]);
    });
    req.flash('ok', 'Ahora es un despiece independiente: los cambios de la base ya no le llegan.');
  }
  res.redirect(`/repuestos/despieces/${id}`);
});

router.post('/repuestos/despieces/:id/eliminar', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  const hijas = await db.one('SELECT count(*)::int AS n FROM despieces WHERE base_id = $1', [id]);
  if (hijas.n) {
    req.flash('error', 'Otros despieces son variaciones de este. Elimina o independiza esas variaciones primero.');
    return res.redirect(`/repuestos/despieces/${id}`);
  }
  await db.query('DELETE FROM despieces WHERE id = $1', [id]);
  req.flash('ok', 'Despiece eliminado. Las piezas siguen en el catálogo.');
  res.redirect('/repuestos/despieces');
});

/* ---------- Marcas sobre la foto del despiece ---------- */

const fraccion = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), 1) : null;
};
const volverA = (v, id) => (/^\/repuestos\?[\w=&%-]*$/.test(v || '') ? v : `/repuestos?despiece=${id}`);

router.post('/repuestos/despieces/:id/marcas', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  const b = req.body;
  const filaId = idDe(b.fila_id);
  const x = fraccion(b.x);
  const y = fraccion(b.y);
  const volver = volverA(b.volver, id);
  if (!filaId || x === null || y === null) {
    req.flash('error', 'Elige la pieza y toca el punto de la foto.');
    return res.redirect(`${volver}#foto`);
  }
  await db.tx(async (c) => {
    await c.query('INSERT INTO despiece_marcas (despiece_id, fila_id, x, y, mostrar_numero) VALUES ($1,$2,$3,$4,$5)',
      [id, filaId, x, y, b.mostrar === '1']);
    const pos = txt(b.posicion, 10);
    if (pos) await c.query('UPDATE despiece_piezas SET posicion = $2, orden = $3 WHERE id = $1', [filaId, pos, ordenDe(pos)]);
  });
  await tocarDespiece(id);
  req.flash('ok', 'Marca agregada. Toca la foto para marcar otra.');
  res.redirect(`${volver}${volver.includes('marcar=1') ? '' : (volver.includes('?') ? '&' : '?') + 'marcar=1'}#foto`);
});

// Mover una marca arrastrándola (responde JSON)
router.post('/repuestos/despieces/:id/marcas/:mid/mover', requireAdmin, express.json(), async (req, res) => {
  const x = fraccion(req.body.x);
  const y = fraccion(req.body.y);
  if (x === null || y === null) return res.status(400).json({ error: 'Posición inválida' });
  const r = await db.query('UPDATE despiece_marcas SET x = $3, y = $4 WHERE id = $2 AND despiece_id = $1',
    [idDe(req.params.id) || 0, idDe(req.params.mid) || 0, x, y]);
  res.json({ ok: r.rowCount === 1 });
});

router.post('/repuestos/despieces/:id/marcas/:mid/eliminar', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  await db.query('DELETE FROM despiece_marcas WHERE id = $2 AND despiece_id = $1', [id, idDe(req.params.mid) || 0]);
  const volver = volverA(req.body.volver, id);
  req.flash('ok', 'Marca quitada.');
  res.redirect(`${volver}${volver.includes('marcar=1') ? '' : (volver.includes('?') ? '&' : '?') + 'marcar=1'}#foto`);
});

/* ---------- Foto del despiece ---------- */

router.post('/repuestos/despieces/:id/foto', express.raw({ type: 'image/*', limit: '12mb' }), async (req, res) => {
  if (!esImagen(req.body)) return res.status(400).json({ error: 'El archivo no es una imagen válida' });
  const r = await db.query(`UPDATE despieces SET foto = $2, foto_mime = $3, foto_ancho = $4, foto_alto = $5, foto_en = now(), actualizado_en = now()
                            WHERE id = $1`,
  [idDe(req.params.id) || 0, req.body, req.body[0] === 0xff ? 'image/jpeg' : 'image/png', idDe(req.query.ancho), idDe(req.query.alto)]);
  if (!r.rowCount) return res.status(404).json({ error: 'El despiece no existe' });
  res.json({ ok: true });
});

router.get('/repuestos/despieces/:id/foto', async (req, res) => {
  const f = await db.one('SELECT foto, foto_mime FROM despieces WHERE id = $1 AND foto IS NOT NULL', [idDe(req.params.id) || 0]);
  if (!f) return res.status(404).end();
  res.set('Content-Type', f.foto_mime);
  res.set('Cache-Control', 'private, max-age=300');
  res.send(f.foto);
});

/* ======================= Ficha de una pieza ======================= */

router.get('/repuestos/:id', async (req, res) => {
  const r = await piezaOr404(req, res);
  if (!r) return;
  const ctx = await R.contexto();
  const [codigos, equivalencias] = await Promise.all([
    db.many('SELECT * FROM repuesto_codigos WHERE repuesto_id = $1 ORDER BY orden, id', [r.id]),
    db.many(`SELECT * FROM repuesto_equivalencias WHERE repuesto_id = $1
             ORDER BY array_position(ARRAY['original','directo','observacion','no_sirve'], nivel), orden, id`, [r.id]),
  ]);
  const esAdmin = req.session.user.rol === 'admin';
  const [precios, proveedores, cambios] = esAdmin ? await Promise.all([
    db.many('SELECT * FROM repuesto_precios WHERE repuesto_id = $1 ORDER BY precio_usd NULLS LAST, proveedor, id', [r.id]),
    db.many('SELECT proveedor, count(*)::int AS n FROM repuesto_precios GROUP BY proveedor ORDER BY n DESC, proveedor'),
    // Último tipo de cambio usado por moneda: sirve para sugerir el precio en USD
    // (promedio ponderado de los 30 precios más recientes de cada moneda, para no arrastrar redondeos)
    db.many(`SELECT moneda, round(sum(precio_usd) / NULLIF(sum(precio), 0), 4) AS tc FROM (
               SELECT moneda, precio, precio_usd, row_number() OVER (PARTITION BY moneda ORDER BY actualizado_en DESC, id DESC) AS n
                 FROM repuesto_precios WHERE precio_usd IS NOT NULL AND precio > 0 AND moneda <> 'USD') x
             WHERE n <= 30 GROUP BY moneda`),
  ]) : [[], [], []];
  // Precio de venta al público de cada proveedor (regla de precios) y producto de Kuranko con su precio
  const parPrecio = esAdmin ? await R.parametrosPrecio() : null;
  // Primero el proveedor preferido de la pieza (si tiene precio), luego el más barato puesto en Lima
  if (esAdmin) R.ordenarPrecios(precios, parPrecio, r.proveedor_preferido);
  let kuranko = [];
  try { kuranko = (await require('../piezas-orden').productosDe([r.id])).porPieza.get(r.id) || []; } catch (e) { kuranko = []; }
  const donde = R.dondeVa(ctx, r.id);
  // Otras piezas con la misma medida: ayuda a no confundirlas
  const mismas = r.medidas ? await db.many(`
    SELECT r2.id, r2.nombre, r2.generico FROM repuestos r2
    WHERE r2.id <> $1 AND ${R.SQL_NORMALIZAR('r2.medidas')} = $2 ORDER BY r2.nombre LIMIT 10`, [r.id, R.normalizar(r.medidas)]) : [];
  for (const m of mismas) {
    m.motores = [...new Set(R.dondeVa(ctx, m.id).flatMap((x) => x.modelos.map((mo) => mo.marca)))].join(', ');
  }
  const modeloVolver = idDe(req.query.modelo);
  const primerModelo = donde.flatMap((x) => x.modelos)[0];
  res.render('repuestos/ficha', {
    r, codigos, equivalencias, donde, mismas, R, precios, proveedores, parPrecio, kuranko,
    cambios: Object.fromEntries(cambios.map((c) => [c.moneda, Number(c.tc)])),
    volver: modeloVolver || (primerModelo && primerModelo.id) || null,
    despieces: [...ctx.despieces.values()],
    stockModo: require('../stock').config().modo,
  });
});

router.post('/repuestos/:id', async (req, res) => {
  const id = idDe(req.params.id) || 0;
  const b = req.body;
  const nombre = txt(b.nombre, 160);
  if (!nombre) {
    req.flash('error', 'La pieza necesita un nombre.');
    return res.redirect(`/repuestos/${id}#editar`);
  }
  await db.query(`
    UPDATE repuestos SET nombre = $2, tipo = $3, generico = $4, medidas = $5, sellos = $6, exclusivo = $7,
      estado = $8, nota = $9, no_confundir = $10, fuentes = $11, actualizado_en = now()
    WHERE id = $1`,
  [id, nombre, enLista(R.TIPOS, b.tipo, 'otro'), txt(b.generico, 120), txt(b.medidas, 60), txt(b.sellos, 300),
    b.exclusivo === '1', enLista(R.ESTADOS, b.estado, 'por_verificar'), txt(b.nota), txt(b.no_confundir), txt(b.fuentes, 300)]);
  req.flash('ok', 'Pieza actualizada.');
  res.redirect(`/repuestos/${id}`);
});

router.post('/repuestos/:id/verificar', async (req, res) => {
  const id = idDe(req.params.id) || 0;
  if (req.body.accion === 'quitar') {
    await db.query('UPDATE repuestos SET verificado_por = NULL, verificado_en = NULL, verificado_nota = NULL, actualizado_en = now() WHERE id = $1', [id]);
    req.flash('aviso', 'Se quitó la verificación.');
  } else {
    const medidas = txt(req.body.medidas, 60);
    await db.query(`UPDATE repuestos SET verificado_por = $2, verificado_en = now(), verificado_nota = $3,
                      medidas = COALESCE($4, medidas), actualizado_en = now() WHERE id = $1`,
    [id, req.session.user.id, txt(req.body.nota, 500), medidas]);
    req.flash('ok', 'Pieza verificada en el taller.');
  }
  res.redirect(`/repuestos/${id}`);
});

/* ---------- Agregar la pieza a un despiece desde su ficha ---------- */

router.post('/repuestos/:id/en-despiece', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  const despieceId = idDe(req.body.despiece_id);
  if (despieceId) {
    const pos = txt(req.body.posicion, 10);
    await db.query(`INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, codigo_motor, orden) VALUES ($1,$2,$3,$4,$5,$6)`,
      [despieceId, id, pos, cantidadDe(req.body.cantidad), txt(req.body.codigo_motor, 80), ordenDe(pos)]);
    await tocarDespiece(despieceId);
    req.flash('ok', 'Pieza agregada al despiece.');
  }
  res.redirect(`/repuestos/${id}#donde`);
});

/* ---------- Proveedores y precios (solo admin) ---------- */

// Proveedor preferido de la pieza (ej. ruedas libres Brose de EMC por calidad): manda en el precio aunque otro sea más barato
router.post('/repuestos/:id/proveedor-preferido', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  const prov = String(req.body.proveedor || '').trim() || null;
  await db.query('UPDATE repuestos SET proveedor_preferido = $2 WHERE id = $1', [id, prov]);
  req.flash('ok', prov ? `Ahora el precio de esta pieza sale de ${prov}.` : 'Sin proveedor preferido: manda el más barato puesto en Lima.');
  res.redirect(`/repuestos/${id}#precios`);
});


const precioDe = (v) => {
  const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n < 10000000 ? Math.round(n * 100) / 100 : null;
};
function datosPrecio(b) {
  const moneda = R.MONEDAS.some((m) => m.key === b.moneda) ? b.moneda : 'USD';
  const precio = precioDe(b.precio);
  let usd = moneda === 'USD' ? precio : precioDe(b.precio_usd);
  return {
    proveedor: txt(b.proveedor, 120), codigo: txt(b.codigo, 80), descripcion: txt(b.descripcion, 300),
    precio, moneda, usd, lista: precioDe(b.precio_lista),
    fecha: /^\d{4}-\d{2}-\d{2}$/.test(b.fecha || '') ? b.fecha : null, nota: txt(b.nota, 500),
  };
}

router.post('/repuestos/:id/precios', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  const d = datosPrecio(req.body);
  if (!d.proveedor || d.precio === null) {
    req.flash('error', 'Pon el proveedor y el precio.');
    return res.redirect(`/repuestos/${id}#precios`);
  }
  await db.query(`INSERT INTO repuesto_precios (repuesto_id, proveedor, codigo, descripcion, precio, moneda, precio_usd, precio_lista, fecha, nota)
                  VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
  [id, d.proveedor, d.codigo, d.descripcion, d.precio, d.moneda, d.usd, d.lista, d.fecha, d.nota]);
  await tocar(id);
  req.flash('ok', `Precio de ${d.proveedor} agregado.`);
  res.redirect(`/repuestos/${id}#precios`);
});

router.post('/repuestos/:id/precios/:pid', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  const d = datosPrecio(req.body);
  if (!d.proveedor || d.precio === null) {
    req.flash('error', 'Pon el proveedor y el precio.');
    return res.redirect(`/repuestos/${id}#precios`);
  }
  await db.query(`UPDATE repuesto_precios SET proveedor = $3, codigo = $4, descripcion = $5, precio = $6, moneda = $7, precio_usd = $8,
                    precio_lista = $9, fecha = $10, nota = $11, actualizado_en = now()
                  WHERE id = $2 AND repuesto_id = $1`,
  [id, idDe(req.params.pid) || 0, d.proveedor, d.codigo, d.descripcion, d.precio, d.moneda, d.usd, d.lista, d.fecha, d.nota]);
  await tocar(id);
  req.flash('ok', 'Precio actualizado.');
  res.redirect(`/repuestos/${id}#precios`);
});

router.post('/repuestos/:id/precios/:pid/eliminar', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  await db.query('DELETE FROM repuesto_precios WHERE id = $2 AND repuesto_id = $1', [id, idDe(req.params.pid) || 0]);
  await tocar(id);
  req.flash('ok', 'Precio quitado.');
  res.redirect(`/repuestos/${id}#precios`);
});

/* ---------- Códigos ---------- */

router.post('/repuestos/:id/codigos', async (req, res) => {
  const id = idDe(req.params.id) || 0;
  const codigo = txt(req.body.codigo, 80);
  if (codigo) {
    await db.query(`INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden)
                    VALUES ($1,$2,$3,$4,(SELECT COALESCE(max(orden),0)+1 FROM repuesto_codigos WHERE repuesto_id = $1))`,
    [id, txt(req.body.fuente, 80) || 'Sin fuente', codigo, txt(req.body.nota, 200)]);
    await tocar(id);
  }
  res.redirect(`/repuestos/${id}#codigos`);
});

router.post('/repuestos/:id/codigos/:cid/eliminar', async (req, res) => {
  const id = idDe(req.params.id) || 0;
  await db.query('DELETE FROM repuesto_codigos WHERE id = $1 AND repuesto_id = $2', [idDe(req.params.cid) || 0, id]);
  res.redirect(`/repuestos/${id}#codigos`);
});

/* ---------- Qué sirve (equivalencias) ---------- */

router.post('/repuestos/:id/equivalencias', async (req, res) => {
  const id = idDe(req.params.id) || 0;
  const desc = txt(req.body.descripcion, 200);
  if (desc) {
    await db.query(`INSERT INTO repuesto_equivalencias (repuesto_id, nivel, descripcion, nota, orden)
                    VALUES ($1,$2,$3,$4,(SELECT COALESCE(max(orden),0)+1 FROM repuesto_equivalencias WHERE repuesto_id = $1))`,
    [id, enLista(R.NIVELES, req.body.nivel, 'directo'), desc, txt(req.body.nota, 500)]);
    await tocar(id);
  }
  res.redirect(`/repuestos/${id}#sirve`);
});

router.post('/repuestos/:id/equivalencias/:eid/eliminar', async (req, res) => {
  const id = idDe(req.params.id) || 0;
  await db.query('DELETE FROM repuesto_equivalencias WHERE id = $1 AND repuesto_id = $2', [idDe(req.params.eid) || 0, id]);
  res.redirect(`/repuestos/${id}#sirve`);
});

/* ---------- SKU de Kuranko ---------- */

router.post('/repuestos/:id/kuranko', async (req, res) => {
  const id = idDe(req.params.id) || 0;
  const sku = txt(req.body.sku, 80);
  await db.query('UPDATE repuestos SET kuranko_sku = $2, kuranko_nombre = $3, actualizado_en = now() WHERE id = $1',
    [id, sku, sku ? txt(req.body.nombre, 200) : null]);
  req.flash('ok', sku ? `Enlazada con el SKU ${sku} de Kuranko.` : 'Se quitó el SKU de Kuranko.');
  res.redirect(`/repuestos/${id}#kuranko`);
});

/* ---------- Foto de la pieza ---------- */

router.post('/repuestos/:id/foto', express.raw({ type: 'image/*', limit: '12mb' }), async (req, res) => {
  const id = idDe(req.params.id) || 0;
  if (!esImagen(req.body)) return res.status(400).json({ error: 'El archivo no es una imagen válida' });
  const r = await db.query(`UPDATE repuestos SET foto = $2, foto_mime = $3, foto_ancho = $4, foto_alto = $5, actualizado_en = now() WHERE id = $1`,
    [id, req.body, req.body[0] === 0xff ? 'image/jpeg' : 'image/png', idDe(req.query.ancho), idDe(req.query.alto)]);
  if (!r.rowCount) return res.status(404).json({ error: 'La pieza no existe' });
  res.json({ ok: true });
});

router.get('/repuestos/:id/foto', async (req, res) => {
  const f = await db.one('SELECT foto, foto_mime FROM repuestos WHERE id = $1 AND foto IS NOT NULL', [idDe(req.params.id) || 0]);
  if (!f) return res.status(404).end();
  res.set('Content-Type', f.foto_mime);
  res.set('Cache-Control', 'private, max-age=300');
  res.send(f.foto);
});

/* ---------- Eliminar (admin) ---------- */

router.post('/repuestos/:id/eliminar', requireAdmin, async (req, res) => {
  const id = idDe(req.params.id) || 0;
  const usada = await db.one('SELECT count(*)::int AS n FROM despiece_piezas WHERE repuesto_id = $1', [id]);
  if (usada.n && req.body.confirmar !== '1') {
    req.flash('error', 'La pieza está en algún despiece. Confirma para eliminarla de todos.');
    return res.redirect(`/repuestos/${id}`);
  }
  await db.query('DELETE FROM repuestos WHERE id = $1', [id]);
  req.flash('ok', 'Pieza eliminada del catálogo.');
  res.redirect('/repuestos');
});

module.exports = router;
