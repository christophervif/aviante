// Marca de agua de Aviante en las fotos que salen del taller (enlace del cliente e informe PDF).
// Una sola línea al centro: «AVIANTE OS-0002», letras blancas semitransparentes con borde oscuro
// (se leen en fotos claras y oscuras). El número de la orden permite reconocer de dónde salió la foto.
// Las letras vienen dibujadas en assets/marca-agua-letras.png (no depende de las fuentes del servidor).
// La foto original guardada no se toca: la marca se pone al mostrarla.
const path = require('path');
const fs = require('fs');

let ATLAS = null;
let META = null;
try {
  ATLAS = fs.readFileSync(path.join(__dirname, 'assets', 'marca-agua-letras.png'));
  META = JSON.parse(fs.readFileSync(path.join(__dirname, 'assets', 'marca-agua-letras.json'), 'utf8'));
} catch { ATLAS = null; META = null; }
const hayMarca = !!(ATLAS && META);

// Copias ya marcadas en memoria (las mismas fotos se piden varias veces: galería, ampliar, informe)
const cache = new Map();
const MAX_CACHE = 20 * 1024 * 1024; // ~20 MB: suficiente para las fotos de las órdenes que se están viendo
let enCache = 0;
function guardarCache(clave, buf) {
  if (buf.length > 8 * 1024 * 1024) return;
  cache.set(clave, buf);
  enCache += buf.length;
  while (enCache > MAX_CACHE && cache.size) {
    const [k, v] = cache.entries().next().value;
    cache.delete(k);
    enCache -= v.length;
  }
}

// Letras sueltas recortadas del atlas (una vez)
let glifos = null;
async function cargarGlifos() {
  if (glifos) return glifos;
  const sharp = require('sharp');
  glifos = {};
  for (const [ch, g] of Object.entries(META.glifos)) {
    glifos[ch] = await sharp(ATLAS).extract({ left: g.x, top: 0, width: g.w, height: META.alto }).png().toBuffer();
  }
  return glifos;
}

// Texto de la marca en tamaño original (PNG transparente), guardado por texto
const textos = new Map();
async function imagenTexto(texto) {
  if (textos.has(texto)) return textos.get(texto);
  const sharp = require('sharp');
  const g = await cargarGlifos();
  const letras = [...texto.toUpperCase()].filter((ch) => META.glifos[ch]);
  const pad = META.pad;
  let x = 0;
  const capas = [];
  for (const ch of letras) {
    capas.push({ input: g[ch], left: Math.round(x), top: 0 });
    x += META.glifos[ch].adv;
  }
  const ancho = Math.ceil(x + pad * 2);
  const buf = await sharp({ create: { width: ancho, height: META.alto, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(capas).png().toBuffer();
  const r = { buf, ancho, alto: META.alto };
  if (textos.size > 200) textos.clear();
  textos.set(texto, r);
  return r;
}

const textoDe = (numero) => (numero ? `AVIANTE ${numero}` : 'AVIANTE');

/**
 * Capa de la marca para una imagen de ancho × alto, centrada, lista para sharp().composite().
 * Ocupa cerca del 62% del ancho de la foto, sin pasar del 11% de su alto.
 */
async function capa(ancho, alto, numero, proporcion = 0.62) {
  if (!hayMarca) return null;
  const sharp = require('sharp');
  const t = await imagenTexto(textoDe(numero));
  const relacion = t.alto / t.ancho;
  let w = Math.round(ancho * proporcion);
  if (w * relacion > alto * 0.11) w = Math.round((alto * 0.11) / relacion);
  w = Math.max(40, Math.min(ancho - 4, w));
  const m = await sharp(t.buf).resize({ width: w }).png().toBuffer({ resolveWithObject: true });
  return {
    input: m.data,
    left: Math.max(0, Math.round((ancho - m.info.width) / 2)),
    top: Math.max(0, Math.round((alto - m.info.height) / 2)),
  };
}

/**
 * Devuelve la foto (JPEG) con la marca de agua al centro.
 * - numero: número de la orden (ej. «OS-0002»).
 * - clave: si se pasa, se guarda el resultado en memoria.
 * Si algo falla, devuelve la foto original para no dejar al cliente sin verla.
 */
async function aplicar(datos, { numero = '', clave = null, calidad = 88 } = {}) {
  if (!hayMarca || !datos) return { datos, mime: null };
  const k = clave ? `${clave}:${numero}` : null;
  if (k && cache.has(k)) return { datos: cache.get(k), mime: 'image/jpeg' };
  try {
    const sharp = require('sharp');
    // Se corrige la orientación primero (fotos del celular) para que la marca quede derecha
    const { data, info } = await sharp(datos).rotate().raw().toBuffer({ resolveWithObject: true });
    const c = await capa(info.width, info.height, numero);
    const salida = await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
      .composite([c])
      .jpeg({ quality: calidad, chromaSubsampling: '4:4:4', mozjpeg: true })
      .toBuffer();
    if (k) guardarCache(k, salida);
    return { datos: salida, mime: 'image/jpeg' };
  } catch (e) {
    return { datos, mime: null };
  }
}

module.exports = { aplicar, capa, activa: () => hayMarca };
