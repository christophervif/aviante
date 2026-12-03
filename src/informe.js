// Informe técnico en PDF: datos de la orden, trabajos realizados, fotos con sus marcas y comentarios
const PDFDocument = require('pdfkit');
const db = require('./db');
const h = require('./helpers');
const config = require('./config');
const M = require('./motores');

const C = {
  navy: '#0F3D5C', navy2: '#0A2740', verde: '#00A878', verdeOsc: '#037A58', menta: '#7FE3C0',
  tinta: '#111820', texto2: '#3C4653', gris: '#6B7683', linea: '#E6EAEE', niebla: '#F6F8FA', rojo: '#FF1F1F',
};
const MARGEN = 42;

// Textos originales del taller para una orden (lo que la IA puede mejorar)
async function textosOriginales(o) {
  const fotos = await db.many('SELECT id, descripcion, anotaciones FROM orden_fotos WHERE orden_id = $1 AND visible_cliente ORDER BY id', [o.id]);
  return {
    problema: o.problema || '',
    diagnostico: o.diagnostico || '',
    observaciones: o.notas.filter((n) => n.visible_cliente && n.tipo === 'nota').reverse().map((n) => n.texto).join('\n'),
    fotos: fotos.map((f) => ({ id: f.id, descripcion: f.descripcion || '', marcas: (f.anotaciones || []).map((m) => m.texto || '') })),
  };
}

function contextoIA(o) {
  return {
    equipo: h.equipoNombre(o.equipo),
    motor: o.motor ? `${o.motor.marca} ${o.motor.modelo || ''}`.trim() : null,
    servicios: o.servicios.filter((s) => !s.es_credito).map((s) => s.descripcion),
    trabajos_realizados: o.servicios.flatMap((s) => s.pasos || []).filter((p) => p.hecho_en).map((p) => p.descripcion),
    repuestos: o.repuestos.map((r) => `${r.nombre} x${h.cantidad(r.cantidad)}`),
  };
}

function logo(doc, x, y, tam, oscuro = false) {
  const s = tam / 160;
  doc.save().translate(x, y).scale(s);
  doc.path('M12 30 L68 44 L74 54 L80 130 L42 62 Z').fill(oscuro ? C.navy : '#FFFFFF');
  doc.path('M148 30 L92 44 L86 54 L80 130 L118 62 Z').fill(C.verde);
  doc.restore();
}

// Divide un texto en partes normales y *en negrita*
function partesRicas(t) {
  // *negrita* y _cursiva_ (como en WhatsApp)
  const out = [];
  const re = /\*([^*\n]+)\*|_([^_\n]+)_/g;
  let i = 0;
  let m;
  const s = String(t);
  while ((m = re.exec(s))) {
    if (m.index > i) out.push({ t: s.slice(i, m.index), b: false });
    out.push(m[1] !== undefined ? { t: m[1], b: true } : { t: m[2], b: false, i: true });
    i = m.index + m[0].length;
  }
  if (i < s.length) out.push({ t: s.slice(i), b: false });
  return out.length ? out : [{ t: s, b: false }];
}

// Huella de lo que lista el PDF (servicios, repuestos y trabajos hechos): si cambia, se avisa que hay que regenerarlo
function firma(o) {
  const datos = {
    s: o.servicios.filter((x) => !x.es_credito).map((x) => x.descripcion),
    r: o.repuestos.map((x) => [x.nombre, x.sku, x.cantidad]),
    p: o.servicios.flatMap((x) => x.pasos || []).filter((p) => p.hecho_en).map((p) => p.descripcion),
  };
  return require('crypto').createHash('sha1').update(JSON.stringify(datos)).digest('hex');
}

// Reduce una foto al tamaño en que se ve en el PDF (~170 ppp) y la comprime: el PDF pesa mucho menos
// Foto para el PDF: la mejor calidad posible (hasta ~600 ppp, nunca más grande que la original)
// sin pasarse del peso que le toca (el PDF completo apunta a unos 4 MB, repartidos entre las fotos).
const PESO_PDF_FOTOS = 3.8 * 1024 * 1024;
async function fotoLiviana(datos, anchoPt, altoPt, maxBytes = Infinity) {
  try {
    const sharp = require('sharp');
    const jpeg = { quality: 88, chromaSubsampling: '4:4:4', optimiseCoding: true };
    // 1) Se reduce una sola vez al tamaño máximo útil (~600 ppp)
    const { data, info } = await sharp(datos).rotate()
      .resize(Math.round(anchoPt * 600 / 72), Math.round(altoPt * 600 / 72), { fit: 'inside', withoutEnlargement: true })
      .raw().toBuffer({ resolveWithObject: true });
    const crudo = () => sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } });
    let salida = await crudo().jpeg(jpeg).toBuffer();
    // 2) Si se pasa de su parte del peso, se achica lo justo (sin bajar de ~150 ppp)
    let w = info.width;
    const minimo = Math.round(anchoPt * 150 / 72);
    for (let intento = 0; intento < 2 && salida.length > maxBytes && w > minimo; intento++) {
      w = Math.max(minimo, Math.round(w * Math.sqrt(maxBytes / salida.length) * 0.97));
      salida = await crudo().resize(w).jpeg(jpeg).toBuffer();
    }
    return salida;
  } catch (e) {
    return datos;
  }
}

async function generarPDF(o, contenido) {
  const doc = new PDFDocument({ size: 'A4', margins: { top: MARGEN, bottom: 56, left: MARGEN, right: MARGEN }, bufferPages: true,
    info: { Title: `Informe técnico ${o.numero} · ${h.nombreTaller()}`, Author: h.nombreTaller() } });
  const partes = [];
  doc.on('data', (b) => partes.push(b));
  const fin = new Promise((ok) => doc.on('end', () => ok(Buffer.concat(partes))));

  const W = doc.page.width - MARGEN * 2;
  const abajo = () => doc.page.height - doc.page.margins.bottom;
  const asegurar = (alto) => { if (doc.y + alto > abajo()) doc.addPage(); };

  /* ---------- Cabecera ---------- */
  doc.rect(0, 0, doc.page.width, 92).fill(C.navy);
  doc.rect(doc.page.width * 0.62, 0, doc.page.width * 0.38, 92).fill(C.navy2);
  logo(doc, MARGEN, 24, 40);
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(17).text(h.nombreTaller().toUpperCase(), MARGEN + 50, 30, { characterSpacing: 2.5 });
  doc.fillColor(C.menta).font('Helvetica-Bold').fontSize(7.5).text('E-MOTOR CENTER', MARGEN + 51, 51, { characterSpacing: 2 });
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(13).text('INFORME TÉCNICO', MARGEN, 28, { width: W, align: 'right', characterSpacing: 1.5 });
  doc.fillColor(C.menta).font('Helvetica').fontSize(9).text(`${o.numero} · ${h.fecha(new Date())}`, MARGEN, 48, { width: W, align: 'right' });
  doc.y = 112;

  // extra: alto de lo que debe ir junto al título en la misma hoja (p. ej. la primera fila de fotos)
  const titulo = (t, extra = 0) => {
    asegurar(40 + extra);
    doc.moveDown(0.6);
    doc.fillColor(C.verde).font('Helvetica-Bold').fontSize(8).text(t.toUpperCase(), MARGEN, doc.y, { characterSpacing: 1.6 });
    doc.moveTo(MARGEN, doc.y + 3).lineTo(MARGEN + W, doc.y + 3).lineWidth(0.7).strokeColor(C.linea).stroke();
    doc.moveDown(0.6);
  };
  // Párrafo con *negritas* (como en WhatsApp) y saltos de línea
  const parrafo = (t, opts = {}) => {
    if (!t) return;
    const partes = partesRicas(t);
    doc.fillColor(opts.color || C.tinta).fontSize(opts.size || 10);
    doc.text('', MARGEN, doc.y, { width: W, lineGap: 2, continued: partes.length > 0 });
    partes.forEach((p, i) => {
      doc.font(p.b || opts.bold ? 'Helvetica-Bold' : p.i ? 'Helvetica-Oblique' : 'Helvetica').text(p.t, { width: W, lineGap: 2, continued: i < partes.length - 1 });
    });
    doc.moveDown(0.3);
  };

  const parrafoEn = (t, x, w) => {
    const partes = partesRicas(t);
    doc.fillColor(C.texto2).fontSize(8.8);
    doc.text('', x, doc.y + 2, { width: w, lineGap: 1.5, continued: true });
    partes.forEach((p, i) => doc.font(p.b ? 'Helvetica-Bold' : p.i ? 'Helvetica-Oblique' : 'Helvetica').text(p.t, { width: w, lineGap: 1.5, continued: i < partes.length - 1 }));
  };

  /* ---------- Datos ---------- */
  const caja = (x, y, w, titulo2, lineas, reservado = 0) => {
    doc.roundedRect(x, y, w, 86, 6).fill(C.niebla);
    doc.fillColor(C.gris).font('Helvetica-Bold').fontSize(7).text(titulo2.toUpperCase(), x + 10, y + 9, { characterSpacing: 1.2 });
    let yy = y + 22;
    lineas.filter(Boolean).slice(0, 5).forEach(([t, bold]) => {
      doc.fillColor(bold ? C.tinta : C.texto2).font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 10 : 8.5)
        .text(t, x + 10, yy, { width: w - 20 - reservado, height: 14, ellipsis: true });
      yy += bold ? 14 : 12;
    });
  };
  const y0 = doc.y;
  const anchoCaja = (W - 16) / 3;
  caja(MARGEN, y0, anchoCaja, 'Cliente', [
    [o.cliente_nombre, true],
    o.cliente_documento && [`Doc. ${o.cliente_documento}`],
    o.cliente_telefono && [o.cliente_telefono],
    [`Ingreso: ${h.fecha(o.fecha_ingreso)}`],
    o.fecha_entrega && [`Entrega: ${h.fecha(o.fecha_entrega)}`],
  ]);
  caja(MARGEN + anchoCaja + 8, y0, anchoCaja, 'Equipo', o.equipo_id ? [
    [h.equipoNombre(o.equipo), true],
    o.equipo_serial && [`Serie: ${o.equipo_serial}`],
    o.equipo_color && [`Color: ${o.equipo_color}`],
    o.kilometraje && [`${h.miles(o.kilometraje)} km`],
  ] : [['Solo motor', true], ['Ingresó sin bicicleta']]);
  const conFoto = !!(o.motor && o.motor.tiene_foto);
  caja(MARGEN + (anchoCaja + 8) * 2, y0, anchoCaja, 'Motor', o.motor ? [
    [`${o.motor.marca} ${o.motor.modelo || ''}`.trim(), true],
    ['N.º de serie:'],
    [o.motor.serial],
  ] : [['Sin motor registrado', true]], conFoto ? 62 : 0);
  if (conFoto) {
    const f = await db.one('SELECT foto FROM motores WHERE id = $1', [o.motor.id]);
    if (f && f.foto) {
      try { doc.image(await fotoLiviana(f.foto, 58, 66), MARGEN + (anchoCaja + 8) * 2 + anchoCaja - 66, y0 + 10, { fit: [58, 66], align: 'center', valign: 'center' }); } catch (e) { /* imagen no soportada */ }
    }
  }
  doc.y = y0 + 96;

  /* ---------- Fotos: galería en columnas con el texto debajo ---------- */
  const fotosTxt = new Map((contenido.fotos || []).map((f) => [Number(f.id), f]));
  const todas = await db.many(`SELECT id, datos, ancho, alto, etapa, descripcion, anotaciones FROM orden_fotos
                               WHERE orden_id = $1 AND visible_cliente
                               ORDER BY array_position(ARRAY['whatsapp','ingreso','diagnostico','proceso','entrega'], etapa), id`, [o.id]);
  const fotosDe = (etapa) => todas.filter((f) => f.etapa === etapa);
  const pesoFoto = PESO_PDF_FOTOS / Math.max(1, todas.length);
  let enlaceFotosPuesto = false;
  const enlaceFotos = () => {
    if (enlaceFotosPuesto || !o.token) return;
    enlaceFotosPuesto = true;
    const url = `${(process.env.APP_URL || 'https://portal.aviante.pe').replace(/\/$/, '')}/t/${o.token}`;
    doc.fillColor(C.texto2).font('Helvetica').fontSize(8)
      .text('Fotos en alta calidad para ampliarlas: ', MARGEN, doc.y, { continued: true })
      .fillColor(C.verdeOsc).text(url, { link: url, underline: true });
    doc.moveDown(0.5);
  };
  const textoDe = (f) => fotosTxt.get(f.id) || { descripcion: f.descripcion, marcas: (f.anotaciones || []).map((m) => m.texto) };
  // Alto del texto que va debajo de una foto
  const altoPie = (txt, w) => {
    let alto = 0;
    if (txt.descripcion) alto += doc.font('Helvetica-Bold').fontSize(8.8).heightOfString(txt.descripcion, { width: w }) + 3;
    (txt.marcas || []).forEach((t) => { if (t) alto += doc.font('Helvetica').fontSize(8.2).heightOfString(t, { width: w - 15 }) + 3; });
    return alto;
  };
  const medidas = (cols) => {
    const gap = 14;
    const cw = (W - gap * (cols - 1)) / cols;
    return { gap, cw, altoMax: cols >= 3 ? Math.min(cw * 2.1, 330) : cw * 0.82 };
  };
  const armarFila = (grupo, cols) => {
    const { cw, altoMax } = medidas(cols);
    const fila = grupo.map((f) => {
      const escala = Math.min(cw / f.ancho, altoMax / f.alto);
      return { f, txt: textoDe(f), escala, iw: f.ancho * escala, ih: f.alto * escala };
    });
    const altoImg = Math.max(...fila.map((c) => c.ih));
    return { fila, altoImg, altoFila: altoImg + 6 + Math.max(...fila.map((c) => altoPie(c.txt, cw))) };
  };
  // Alto de la primera fila de una galería (para no dejar un título solo al final de una hoja)
  const primeraFila = (lista, cols = 2) => (lista.length ? armarFila(lista.slice(0, cols), cols).altoFila + 30 : 0);
  const galeria = async (lista, cols = 2) => {
    if (!lista.length) return;
    enlaceFotos();
    const { gap, cw } = medidas(cols);
    for (let k = 0; k < lista.length; k += cols) {
      const { fila, altoImg, altoFila } = armarFila(lista.slice(k, k + cols), cols);
      asegurar(altoFila + 8);
      const y = doc.y;
      for (let c = 0; c < fila.length; c++) {
        const { f, txt, escala, iw, ih } = fila[c];
        const x0 = MARGEN + c * (cw + gap);
        const x = x0 + (cw - iw) / 2; // centrada en su columna
        try {
          doc.image(await fotoLiviana(f.datos, iw, ih, pesoFoto), x, y, { width: iw, height: ih });
        } catch (e) {
          doc.rect(x, y, iw, ih).fill(C.niebla);
        }
        (f.anotaciones || []).forEach((m, i) => {
          doc.save().lineWidth(1.8).strokeColor(C.rojo).rect(x + (m.cx - m.rx) * escala, y + (m.cy - m.ry) * escala, m.rx * 2 * escala, m.ry * 2 * escala).stroke().restore();
          const bx = Math.min(x + (m.cx + m.rx) * escala, x + iw - 6);
          const by = Math.max(y + (m.cy - m.ry) * escala, y + 6);
          doc.circle(bx, by, 6).fillAndStroke('#FFFFFF', C.rojo);
          doc.fillColor(C.rojo).font('Helvetica-Bold').fontSize(7).text(String(i + 1), bx - 6, by - 3.1, { width: 12, align: 'center' });
        });
        // Texto debajo de la foto
        let ty = y + altoImg + 6;
        if (txt.descripcion) {
          doc.fillColor(C.tinta).font('Helvetica-Bold').fontSize(8.8).text(txt.descripcion, x0, ty, { width: cw });
          ty = doc.y + 3;
        }
        (txt.marcas || []).forEach((t, i) => {
          if (!t) return;
          doc.circle(x0 + 5, ty + 5, 5).lineWidth(1.2).stroke(C.rojo);
          doc.fillColor(C.rojo).font('Helvetica-Bold').fontSize(6.8).text(String(i + 1), x0, ty + 2.1, { width: 10, align: 'center' });
          doc.fillColor(C.texto2).font('Helvetica').fontSize(8.2).text(t, x0 + 15, ty, { width: cw - 15 });
          ty = doc.y + 3;
        });
      }
      doc.y = y + altoFila + 12;
    }
  };

  /* ---------- Textos y fotos, en el orden del proceso ---------- */
  if (contenido.resumen) { titulo('Resumen'); parrafo(contenido.resumen, { size: 10.5 }); }
  titulo('Problema / servicio solicitado'); parrafo(contenido.problema || '—');

  // Mensajes del cliente: capturas y notas de voz de WhatsApp
  const audios = await db.many('SELECT id, duracion, descripcion FROM orden_audios WHERE orden_id = $1 ORDER BY id', [o.id]);
  if (fotosDe('whatsapp').length || audios.length) {
    titulo('Mensajes del cliente (WhatsApp)', primeraFila(fotosDe('whatsapp'), 3));
    await galeria(fotosDe('whatsapp'), 3);
    const base = (process.env.APP_URL || 'https://portal.aviante.pe').replace(/\/$/, '');
    audios.forEach((a, i) => {
      asegurar(30);
      const y = doc.y;
      doc.circle(MARGEN + 7, y + 6, 7).fill(C.verde);
      doc.save().fillColor('#FFFFFF').polygon([MARGEN + 5, y + 2.5], [MARGEN + 5, y + 9.5], [MARGEN + 10.5, y + 6]).fill().restore();
      const dur = a.duracion ? ` · ${Math.floor(a.duracion / 60)}:${String(a.duracion % 60).padStart(2, '0')}` : '';
      const url = `${base}/t/${o.token}/audios/${a.id}`;
      doc.fillColor(C.tinta).font('Helvetica-Bold').fontSize(9.2).text(`Nota de voz ${i + 1}${dur}  `, MARGEN + 20, y, { continued: true })
        .fillColor(C.verdeOsc).font('Helvetica').fontSize(8.5).text('Escuchar', { link: url, underline: true });
      if (a.descripcion) parrafoEn(a.descripcion, MARGEN + 20, W - 20);
      doc.y = Math.max(doc.y, y + 16) + 4;
    });
  }

  // Ingreso del equipo
  const ent = o.checklist_entrada || {};
  const obsIngreso = h.checklistDe(o.equipo_tipo).filter(([k]) => ['obs', 'mal'].includes(ent[k]));
  if (fotosDe('ingreso').length || obsIngreso.length || ent._obs) {
    titulo('Ingreso del equipo', primeraFila(fotosDe('ingreso')) + (obsIngreso.length + (ent._obs ? 1 : 0)) * 14);
    obsIngreso.forEach(([k, l]) => parrafo(`*${h.checkLabel(ent[k])}:* ${l}`, { size: 9 }));
    if (ent._obs) parrafo(ent._obs, { size: 9 });
    await galeria(fotosDe('ingreso'), 2);
  }

  // Diagnóstico (servicio de diagnóstico): texto y sus fotos
  if (contenido.diagnostico || fotosDe('diagnostico').length) {
    titulo('Diagnóstico', Math.min(primeraFila(fotosDe('diagnostico')), 260) + 30);
    if (contenido.diagnostico) { parrafo(contenido.diagnostico); doc.moveDown(0.3); }
    await galeria(fotosDe('diagnostico'), 2);
  }

  // Trabajos realizados: pasos y fotos del proceso
  const pasos = o.servicios.flatMap((s) => (s.pasos || []).map((p) => ({ ...p, servicio: s.descripcion }))).filter((p) => p.hecho_en);
  if (pasos.length || fotosDe('proceso').length) {
    titulo('Trabajos realizados', pasos.length ? 60 : primeraFila(fotosDe('proceso')));
    let grupo = null;
    for (const p of pasos) {
      asegurar(18);
      if (p.servicio !== grupo) {
        grupo = p.servicio;
        doc.fillColor(C.navy).font('Helvetica-Bold').fontSize(9.5).text(grupo, MARGEN, doc.y);
        doc.moveDown(0.15);
      }
      const y = doc.y;
      doc.circle(MARGEN + 5, y + 5, 4).fill(C.verde);
      doc.save().lineWidth(1.2).strokeColor('#FFFFFF').moveTo(MARGEN + 3, y + 5).lineTo(MARGEN + 4.6, y + 6.7).lineTo(MARGEN + 7.2, y + 3.4).stroke().restore();
      doc.fillColor(C.tinta).font('Helvetica').fontSize(9.5).text(p.descripcion, MARGEN + 15, y, { width: W - 130, continued: false });
      doc.fillColor(C.gris).fontSize(8).text(`${h.fecha(p.hecho_en)}${p.hecho_por_nombre ? ' · ' + p.hecho_por_nombre : ''}`, MARGEN + W - 115, y + 1, { width: 115, align: 'right' });
      doc.y = Math.max(doc.y, y + 14);
    }
    if (pasos.length) doc.moveDown(0.5);
    await galeria(fotosDe('proceso'), 2);
  }
  if (contenido.observaciones) { titulo('Observaciones'); parrafo(contenido.observaciones); }
  if (fotosDe('entrega').length) { titulo('Entrega', primeraFila(fotosDe('entrega'))); await galeria(fotosDe('entrega'), 2); }

  /* ---------- Servicios y repuestos (sin precios: es un informe técnico) ---------- */
  const servicios = o.servicios.filter((x) => !x.es_credito);
  if (servicios.length || o.repuestos.length) {
    titulo('Servicios y repuestos');
    const fila = (d, c) => {
      asegurar(16);
      const y = doc.y;
      doc.fillColor(C.tinta).font('Helvetica').fontSize(9).text(d, MARGEN, y, { width: W - 90 });
      if (c) doc.fillColor(C.gris).text(c, MARGEN + W - 80, y, { width: 80, align: 'right' });
      doc.y = Math.max(doc.y, y + 13);
    };
    servicios.forEach((x) => fila(x.descripcion, ''));
    o.repuestos.forEach((r) => fila(r.nombre + (r.sku ? `  (${r.sku})` : ''), `x${h.cantidad(r.cantidad)}`));
    doc.moveDown(0.4);
  }

  /* ---------- Recomendaciones, próximo servicio, garantía ---------- */
  if (contenido.recomendaciones) { titulo('Recomendaciones'); parrafo(contenido.recomendaciones); }
  if (o.motor) {
    const perfil = (await db.one('SELECT perfil FROM clientes WHERE id = $1', [o.cliente_id]) || {}).perfil || 'normal';
    const meses = await M.mesesRecordatorio(perfil);
    titulo('Próximo mantenimiento');
    if (o.fecha_entrega) {
      const d = new Date(o.fecha_entrega); d.setMonth(d.getMonth() + meses);
      parrafo(`Recomendamos el próximo mantenimiento preventivo alrededor del ${h.fecha(d)} (cada ${meses} meses según su uso).`);
    } else {
      parrafo(`Recomendamos un mantenimiento preventivo cada ${meses} meses según su uso.`);
    }
  }
  const garantia = await config.ajuste('texto_garantia', '');
  if (garantia) { titulo('Garantía'); parrafo(garantia, { size: 8.5, color: C.texto2 }); }

  /* ---------- Pie en todas las páginas ---------- */
  const datos = process.env.TALLER_DATOS || '';
  const rango = doc.bufferedPageRange();
  for (let i = rango.start; i < rango.start + rango.count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0; // escribir en el pie sin que se cree otra página
    const yPie = doc.page.height - 40;
    doc.moveTo(MARGEN, yPie - 6).lineTo(MARGEN + W, yPie - 6).lineWidth(0.5).strokeColor(C.linea).stroke();
    logo(doc, MARGEN, yPie - 2, 12, true);
    doc.fillColor(C.gris).font('Helvetica').fontSize(7)
      .text(datos || `${h.nombreTaller()} e-Motor Center`, MARGEN + 16, yPie, { width: W - 90, lineBreak: false, ellipsis: true });
    doc.text(`${o.numero} · Página ${i - rango.start + 1} de ${rango.count}`, MARGEN + W - 120, yPie, { width: 120, align: 'right', lineBreak: false });
  }
  doc.end();
  return fin;
}

// El PDF de un informe: de Railway si quedó ahí (OneDrive desconectado), si no de OneDrive.
// Si OneDrive falla, se arma en el momento con los textos guardados para que nunca quede sin informe.
async function obtenerPdf(inf) {
  if (inf.pdf) return inf.pdf;
  if (inf.ruta_nube) {
    try { return await require('./nube').descargar(inf.ruta_nube); } catch (e) { console.error('Informe desde OneDrive:', e.message); }
  }
  return pdfArchivado(inf);
}

// Lleva a OneDrive un PDF que todavía está guardado en Railway (y lo borra de Railway)
async function moverANube(inf) {
  const nube = require('./nube');
  if (!inf.pdf || !(await nube.activa())) return false;
  const ruta = await nube.rutaInforme(inf.orden_id);
  if (!ruta) return false;
  await nube.subir(ruta, inf.pdf, 'application/pdf');
  await db.query('UPDATE informes SET pdf = NULL, ruta_nube = $2 WHERE id = $1', [inf.id, ruta]);
  return true;
}

// PDF de un informe archivado: se arma en el momento con los textos guardados (no se vuelve a guardar)
async function pdfArchivado(inf) {
  const o = await require('./ordenes').obtener(inf.orden_id);
  return o ? generarPDF(o, inf.contenido || {}) : null;
}

module.exports = {
  obtenerPdf, moverANube, pdfArchivado, firma, partesRicas, textosOriginales, contextoIA, generarPDF };
