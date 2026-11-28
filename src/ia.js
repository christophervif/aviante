// Mejora de textos del informe técnico con la API de Claude (Anthropic).
// Necesita la variable ANTHROPIC_API_KEY. Solo reescribe lo que el taller escribió: no agrega hechos.

const API_URL = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com') + '/v1/messages';

function disponible() {
  return !!process.env.ANTHROPIC_API_KEY;
}

const INSTRUCCIONES = `Eres el redactor técnico de Aviante e-Motor Center, un taller en Lima (Perú) especializado en motores y baterías de e-bikes.
Recibes, en JSON, los textos que escribió el mecánico para una orden de servicio. Tu trabajo es mejorar su redacción para un informe técnico que leerá el cliente.

Reglas:
- Escribe en español de Perú, tono profesional, claro y cercano; frases cortas.
- NO inventes datos: no agregues fallas, piezas, mediciones, causas ni trabajos que no estén en el texto original. Si algo no está claro, déjalo como está.
- Conserva números, códigos de error, SKU, nombres de piezas y marcas exactamente.
- Corrige ortografía, puntuación y términos técnicos (por ejemplo "rodamiento", "retén", "firmware", "BMS").
- Si un texto original está vacío, devuélvelo vacío ("").
- "resumen": 2 a 4 frases que expliquen al cliente qué se encontró y qué se hizo, solo con la información dada.
- "recomendaciones": 1 a 4 recomendaciones prácticas que se desprendan directamente de la información (cuidado, uso, siguiente servicio). Si no hay base suficiente, devuelve "".
- Devuelve SOLO un objeto JSON válido, con exactamente las mismas claves que recibes más "resumen" y "recomendaciones", sin texto adicional ni bloques de código.`;

function extraerJSON(texto) {
  const t = String(texto || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const i = t.indexOf('{');
  const j = t.lastIndexOf('}');
  if (i < 0 || j < i) throw new Error('La respuesta de la IA no trae JSON');
  return JSON.parse(t.slice(i, j + 1));
}

// original: { problema, diagnostico, observaciones, fotos: [{ id, descripcion, marcas: [texto] }] }
async function mejorarTextos(original, contexto) {
  if (!disponible()) throw new Error('Falta configurar ANTHROPIC_API_KEY en Railway.');
  const entrada = {
    contexto,
    textos: {
      problema: original.problema || '',
      diagnostico: original.diagnostico || '',
      observaciones: original.observaciones || '',
      fotos: (original.fotos || []).map((f) => ({ id: f.id, descripcion: f.descripcion || '', marcas: f.marcas || [] })),
    },
  };
  const r = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': process.env.ANTHROPIC_VERSION || '2023-06-01',
    },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
      max_tokens: 4000,
      system: INSTRUCCIONES,
      messages: [{
        role: 'user',
        content: `Mejora estos textos. El "contexto" es solo referencia, no lo devuelvas.\n\n${JSON.stringify(entrada, null, 2)}\n\nDevuelve el JSON con las claves: problema, diagnostico, observaciones, fotos (mismos id y misma cantidad de marcas), resumen, recomendaciones.`,
      }],
    }),
    signal: AbortSignal.timeout(90000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = data && data.error && data.error.message ? data.error.message : `Error ${r.status}`;
    throw new Error(`La API de Claude respondió: ${msg}`);
  }
  const texto = (data.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
  const out = extraerJSON(texto);

  // Se acepta solo la estructura esperada; lo que falte se completa con el original
  const s = (v, def) => (typeof v === 'string' ? v.trim() : def);
  const fotosIA = Array.isArray(out.fotos) ? out.fotos : [];
  return {
    resumen: s(out.resumen, ''),
    recomendaciones: s(out.recomendaciones, ''),
    problema: s(out.problema, original.problema || ''),
    diagnostico: s(out.diagnostico, original.diagnostico || ''),
    observaciones: s(out.observaciones, original.observaciones || ''),
    fotos: (original.fotos || []).map((f) => {
      const m = fotosIA.find((x) => Number(x.id) === Number(f.id)) || {};
      const marcas = Array.isArray(m.marcas) ? m.marcas : [];
      return {
        id: f.id,
        descripcion: s(m.descripcion, f.descripcion || ''),
        marcas: (f.marcas || []).map((orig, i) => s(marcas[i], orig)),
      };
    }),
  };
}

module.exports = { disponible, mejorarTextos };
