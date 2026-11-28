// Pantalla del informe técnico: mejora de textos con Claude y deshacer
(function () {
  'use strict';
  const form = document.getElementById('form-informe');
  const btn = document.getElementById('btn-ia');
  if (!form || !btn) return;
  const estado = document.getElementById('ia-estado');
  const deshacer = document.getElementById('btn-deshacer-ia');
  const conIA = document.getElementById('con_ia');
  const ordenId = form.dataset.orden;
  let antes = null;

  const campos = () => Array.from(form.querySelectorAll('textarea'));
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
    estado.className = 'small muted';
  });
})();
