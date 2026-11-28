// Informe técnico: revisión de textos (con ayuda de Claude), PDF y descarga
const express = require('express');
const db = require('../db');
const Ordenes = require('../ordenes');
const Informe = require('../informe');
const IA = require('../ia');
const nube = require('../nube');

const router = express.Router();

async function cargar(req, res) {
  const id = parseInt(req.params.id, 10);
  const o = Number.isInteger(id) ? await Ordenes.obtener(id) : null;
  if (!o) res.status(404).render('error', { titulo: 'No encontrada', mensaje: 'Esa orden no existe.' });
  return o;
}

const ultimo = (ordenId) => db.one('SELECT * FROM informes WHERE orden_id = $1 ORDER BY id DESC LIMIT 1', [ordenId]);

// Pantalla para revisar los textos antes de generar el PDF
router.get('/ordenes/:id/informe', async (req, res) => {
  const o = await cargar(req, res);
  if (!o) return;
  const original = await Informe.textosOriginales(o);
  const prev = await ultimo(o.id);
  // Si ya hubo un informe, se parte de sus textos (manteniendo las fotos actuales)
  let contenido = { resumen: '', recomendaciones: '', ...original };
  if (prev) {
    const c = prev.contenido || {};
    const fotosPrev = new Map((c.fotos || []).map((f) => [Number(f.id), f]));
    contenido = {
      ...contenido, ...c,
      fotos: original.fotos.map((f) => {
        const p = fotosPrev.get(f.id);
        return p && p.marcas && p.marcas.length === f.marcas.length ? p : f;
      }),
    };
  }
  const fotos = await db.many('SELECT id, ancho, alto, etapa, anotaciones FROM orden_fotos WHERE orden_id = $1 AND visible_cliente ORDER BY id', [o.id]);
  const base = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  res.render('ordenes/informe', {
    o, contenido, original, prev, fotos, iaDisponible: IA.disponible(),
    listo: !!req.query.listo, enlaceInforme: `${base}/t/${o.token}/informe.pdf`,
  });
});

// Mejorar textos con Claude (devuelve JSON para que el taller lo revise antes de guardar)
router.post('/ordenes/:id/informe/ia', async (req, res) => {
  const o = await cargar(req, res);
  if (!o) return;
  try {
    const b = req.body || {};
    const base = {
      problema: b.problema ?? o.problema,
      diagnostico: b.diagnostico ?? o.diagnostico,
      observaciones: b.observaciones ?? '',
      fotos: Array.isArray(b.fotos) ? b.fotos : (await Informe.textosOriginales(o)).fotos,
    };
    const mejorado = await IA.mejorarTextos(base, Informe.contextoIA(o));
    res.json({ ok: true, contenido: mejorado });
  } catch (e) {
    console.error('IA:', e.message);
    res.status(502).json({ ok: false, error: e.message });
  }
});

// Guardar textos y generar el PDF
router.post('/ordenes/:id/informe', async (req, res) => {
  const o = await cargar(req, res);
  if (!o) return;
  const b = req.body || {};
  const fotosIn = b.fotos && typeof b.fotos === 'object' ? b.fotos : {};
  const original = await Informe.textosOriginales(o);
  const contenido = {
    resumen: String(b.resumen || '').trim(),
    problema: String(b.problema || '').trim(),
    diagnostico: String(b.diagnostico || '').trim(),
    observaciones: String(b.observaciones || '').trim(),
    recomendaciones: String(b.recomendaciones || '').trim(),
    fotos: original.fotos.map((f) => {
      const x = fotosIn[f.id] || {};
      const marcas = x.marcas && typeof x.marcas === 'object' ? x.marcas : {};
      return {
        id: f.id,
        descripcion: String(x.descripcion ?? f.descripcion).trim(),
        marcas: f.marcas.map((m, i) => String(marcas[i] ?? m).trim()),
      };
    }),
  };
  const pdf = await Informe.generarPDF(o, contenido);
  const inf = await db.one(
    `INSERT INTO informes (orden_id, contenido, original, con_ia, pdf, publico, creado_por)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [o.id, JSON.stringify(contenido), JSON.stringify(original), b.con_ia === '1', pdf, b.publico === '1', req.session.user.id]);
  await Ordenes.nota(o.id, req.session.user.id, `Informe técnico generado${b.con_ia === '1' ? ' (textos mejorados con IA y revisados)' : ''}.`, { tipo: 'sistema' });
  await nube.encolar('informe', inf.id);
  req.flash('ok', 'Informe técnico generado.');
  res.redirect(`/ordenes/${o.id}/informe?listo=${inf.id}`);
});

router.get('/ordenes/:id/informe.pdf', async (req, res) => {
  const inf = await ultimo(parseInt(req.params.id, 10) || 0);
  if (!inf || !inf.pdf) return res.status(404).render('error', { titulo: 'Sin informe', mensaje: 'Esta orden aún no tiene informe técnico.' });
  const num = 'OS-' + String(inf.orden_id).padStart(4, '0');
  res.set('Content-Type', 'application/pdf');
  res.set('Content-Disposition', `${req.query.descargar ? 'attachment' : 'inline'}; filename="Informe-tecnico-${num}.pdf"`);
  res.send(inf.pdf);
});

module.exports = router;
