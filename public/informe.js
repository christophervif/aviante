// Pantalla del informe técnico: mejora de textos con Claude y deshacer
(function () {
  'use strict';
  const form = document.getElementById('form-informe');
  if (!form) return;
  const btn = document.getElementById('btn-ia');
  const estado = document.getElementById('ia-estado');
  const deshacer = document.getElementById('btn-deshacer-ia');
  const conIA = document.getElementById('con_ia');
  const ordenId = form.dataset.orden;
  let antes = null;

  const campos = () => Array.from(form.querySelectorAll('textarea'));

  /* ---------- Borrador automático: los textos se guardan mientras escribes (y al mejorar con IA) ---------- */
  const avisoGuardado = document.createElement('div');
  avisoGuardado.className = 'guardado-borrador small muted';
  (form.querySelector('.acciones-informe') || form).prepend(avisoGuardado);
  let tBorrador = null;
  let enviando = false;
  async function guardarBorrador() {
    clearTimeout(tBorrador);
    const v = (sel) => (form.querySelector(sel) || {}).value || '';
    const fotos = {};
    form.querySelectorAll('[data-foto]').forEach((el) => {
      const id = el.dataset.foto;
      fotos['f' + id] = {
        descripcion: v(`[data-foto-desc="${id}"]`),
        marcas: Array.from(el.querySelectorAll('[data-foto-marca]')).map((t) => t.value),
      };
    });
    const datos = { con_ia: (document.getElementById('con_ia') || {}).value || '0', fotos };
    ['resumen', 'problema', 'diagnostico', 'observaciones', 'recomendaciones'].forEach((k) => { datos[k] = v(`[data-campo="${k}"]`); });
    try {
      const r = await fetch(`/ordenes/${form.dataset.orden}/informe/borrador`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(datos),
      });
      if (!r.ok) throw new Error();
      const hora = new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
      avisoGuardado.textContent = `Borrador guardado (${hora}). Para que el cliente lo vea, genera el PDF.`;
    } catch {
      avisoGuardado.textContent = 'No se pudo guardar el borrador (revisa tu conexión).';
    }
  }
  form.addEventListener('input', () => {
    if (enviando) return;
    clearTimeout(tBorrador);
    avisoGuardado.textContent = 'Guardando…';
    tBorrador = setTimeout(guardarBorrador, 1500);
  });
  form.addEventListener('submit', () => { enviando = true; clearTimeout(tBorrador); });
  if (!btn) return;
  const leer = () => {
    const v = (sel) => (form.querySelector(sel) || {}).value || '';
    const fotos = Array.from(form.querySelectorAll('[data-foto]')).map((el) => {
      const id = Number(el.dataset.foto);
      return {
        id,
        descripcion: v(`[data-foto-desc="${id}"]`),
        marcas: Array.from(el.querySelectorAll('[data-foto-marca]')).map((t) => t.value),
      };
    });
    return {
      problema: v('[data-campo="problema"]'),
      diagnostico: v('[data-campo="diagnostico"]'),
      observaciones: v('[data-campo="observaciones"]'),
      fotos,
    };
  };
  const poner = (sel, valor) => {
    const el = form.querySelector(sel);
    if (el && typeof valor === 'string') {
      el.value = valor;
      el.classList.add('mejorado');
    }
  };

  btn.addEventListener('click', async () => {
    antes = campos().map((t) => t.value);
    btn.disabled = true;
    estado.className = 'small muted';
    estado.textContent = 'Claude está revisando los textos… (puede tardar unos segundos)';
    try {
      const r = await fetch(`/ordenes/${ordenId}/informe/ia`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(leer()),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) throw new Error(d.error || 'No se pudo mejorar el texto');
      const c = d.contenido;
      ['resumen', 'problema', 'diagnostico', 'observaciones', 'recomendaciones'].forEach((k) => poner(`[data-campo="${k}"]`, c[k]));
      (c.fotos || []).forEach((f) => {
        poner(`[data-foto-desc="${f.id}"]`, f.descripcion);
        (f.marcas || []).forEach((m, i) => poner(`[data-foto-marca="${f.id}-${i}"]`, m));
      });
      conIA.value = '1';
      deshacer.hidden = false;
      guardarBorrador(); // que no se pierdan los textos mejorados
      estado.className = 'small txt-verde';
      estado.textContent = 'Listo. Los campos en verde fueron mejorados: revísalos y corrige lo que haga falta antes de generar el PDF.';
    } catch (e) {
      estado.className = 'small txt-rojo';
      estado.textContent = e.message;
    } finally {
      btn.disabled = false;
    }
  });

  deshacer.addEventListener('click', () => {
    if (!antes) return;
    campos().forEach((t, i) => { t.value = antes[i]; t.classList.remove('mejorado'); });
    conIA.value = '0';
    deshacer.hidden = true;
    estado.textContent = 'Se restauraron los textos originales.';
    guardarBorrador();
    estado.className = 'small muted';
  });
})();
