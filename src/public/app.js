(function () {
  'use strict';

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const moneda = document.documentElement.dataset.moneda || 'PEN';
  const fmt = new Intl.NumberFormat(document.documentElement.dataset.locale || 'es-PE',
    { style: 'currency', currency: moneda, maximumFractionDigits: moneda === 'COP' ? 0 : 2 });
  const dinero = (n) => (n === null || n === undefined ? '' : fmt.format(n));

  function debounce(fn, ms) {
    let t;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  }

  async function getJSON(url) {
    const r = await fetch(url, { headers: { Accept: 'application/json' } });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Error ' + r.status);
    return data;
  }

  /* ---------- Copiar al portapapeles ---------- */
  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-copiar]');
    if (!b) return;
    const texto = b.getAttribute('data-copiar');
    try {
      await navigator.clipboard.writeText(texto);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = texto; document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); ta.remove();
    }
    const orig = b.textContent;
    b.textContent = '¡Copiado!';
    setTimeout(() => { b.textContent = orig; }, 1500);
  });

  /* ---------- Confirmaciones ---------- */
  document.addEventListener('submit', (ev) => {
    const f = ev.target.closest('form[data-confirmar]');
    if (f && !window.confirm(f.getAttribute('data-confirmar'))) ev.preventDefault();
  });

  /* ---------- Servicio desde catálogo ---------- */
  const cat = $('#catalogo_id');
  if (cat) {
    cat.addEventListener('change', () => {
      const op = cat.selectedOptions[0];
      const desc = $('#serv-desc');
      const precio = $('#serv-precio');
      if (op && op.value) {
        desc.value = op.dataset.nombre;
        precio.value = op.dataset.precio;
      } else {
        desc.value = '';
        precio.value = '';
        desc.focus();
      }
    });
  }

  /* ---------- Buscador de stock (órdenes y catálogo) ---------- */
  $$('.stock-buscar').forEach((caja) => {
    const accion = caja.dataset.accion;
    const input = $('.buscar-stock', caja);
    const res = $('.resultados-stock', caja);

    const pintar = (productos, q) => {
      if (!productos.length) {
        res.innerHTML = `<div class="res-vacio">No hay productos que coincidan con “${esc(q)}”. Puedes agregarlo como manual abajo.</div>`;
        return;
      }
      res.innerHTML = productos.map((p) => {
        const sinStock = p.stock !== null && p.stock <= 0;
        return `
        <form method="post" action="${esc(accion)}" class="res-item res-stock">
          <input type="hidden" name="origen" value="stock">
          <input type="hidden" name="sku" value="${esc(p.sku)}">
          <input type="hidden" name="nombre" value="${esc(p.nombre)}">
          <div class="res-info">
            <div class="res-nombre">${esc(p.nombre)}</div>
            <div class="res-meta">
              <span class="mono">${esc(p.sku)}</span>
              ${p.stock === null ? '' : `<span class="pill ${sinStock ? 'pill-rojo' : 'pill-verde'}">${sinStock ? 'Sin stock' : 'Stock: ' + esc(p.stock)}</span>`}
              ${p.precio === null ? '' : `<span>${esc(dinero(p.precio))}</span>`}
            </div>
          </div>
          <div class="res-accion">
            <input type="number" name="cantidad" value="1" min="0.01" step="any" aria-label="Cantidad">
            <input type="number" name="precio_unit" value="${p.precio === null ? '' : esc(p.precio)}" min="0" step="any" aria-label="Precio" placeholder="Precio">
            <button class="btn btn-sm btn-accent" type="submit">Agregar</button>
          </div>
        </form>`;
      }).join('');
    };

    const buscar = debounce(async () => {
      const q = input.value.trim();
      if (q.length < 2) { res.innerHTML = ''; return; }
      res.innerHTML = '<div class="res-vacio">Buscando…</div>';
      try {
        const { productos } = await getJSON('/api/stock?q=' + encodeURIComponent(q));
        if (input.value.trim() === q) pintar(productos, q);
      } catch (e) {
        res.innerHTML = `<div class="res-vacio txt-rojo">${esc(e.message)}</div>`;
      }
    }, 250);
    input.addEventListener('input', buscar);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
  });

  /* ---------- Subir fotos (se comprimen en el teléfono antes de enviarlas) ---------- */
  const MAX_LADO = 1800;

  async function cargarImagen(file) {
    if (window.createImageBitmap) {
      try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* sigue abajo */ }
    }
    return new Promise((ok, mal) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = () => mal(new Error('No se pudo leer la imagen'));
      img.src = URL.createObjectURL(file);
    });
  }

  async function comprimir(file) {
    const img = await cargarImagen(file);
    const w0 = img.width || img.naturalWidth;
    const h0 = img.height || img.naturalHeight;
    const k = Math.min(1, MAX_LADO / Math.max(w0, h0));
    const w = Math.round(w0 * k);
    const h = Math.round(h0 * k);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
    if (!blob) throw new Error('No se pudo procesar la imagen');
    return { blob, w, h };
  }

  $$('.subir-fotos').forEach((box) => {
    const orden = box.dataset.orden;
    const input = $('.input-fotos', box);
    const etapa = $('.etapa-foto', box);
    const info = $('.estado-subida', box);
    input.addEventListener('change', async () => {
      const files = Array.from(input.files || []);
      if (!files.length) return;
      input.disabled = true;
      const ids = [];
      try {
        for (let i = 0; i < files.length; i++) {
          info.textContent = `Subiendo foto ${i + 1} de ${files.length}…`;
          const { blob, w, h } = await comprimir(files[i]);
          const r = await fetch(`/ordenes/${orden}/fotos?ancho=${w}&alto=${h}&etapa=${encodeURIComponent(etapa.value)}`, {
            method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob,
          });
          const data = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(data.error || 'Error ' + r.status);
          ids.push(data.id);
        }
        // Con una sola foto se abre directo para marcarla
        if (ids.length === 1) window.location.href = `/ordenes/${orden}/fotos/${ids[0]}`;
        else { window.location.hash = 'fotos'; window.location.reload(); }
      } catch (e) {
        info.textContent = e.message + (ids.length ? ` (se subieron ${ids.length})` : '');
        info.classList.add('txt-rojo');
        input.disabled = false;
        if (ids.length) setTimeout(() => window.location.reload(), 1500);
      }
    });
  });

  /* ---------- Formulario de nueva orden ---------- */
  const form = $('#form-nueva');
  if (form) {
    const clienteId = $('#cliente_id');
    const elegido = $('#cliente-elegido');
    const buscarBox = $('#cliente-buscar');
    const buscarInput = $('#buscar-cliente');
    const resultados = $('#resultados-cliente');
    const nuevoCliente = $('#nuevo-cliente');
    const equipoExistente = $('#equipo-existente');
    const equipoSel = $('#equipo_id');
    const nuevoEquipo = $('#nuevo-equipo');

    const tipoActual = () => {
      if (!equipoExistente.hidden && equipoSel.value) {
        return equipoSel.selectedOptions[0].dataset.tipo || 'bicicleta';
      }
      const r = $('input[name="equipo_tipo"]:checked', form);
      return r ? r.value : 'bicicleta';
    };
    const diagSel = $('#diagnostico_id');
    const diagValor = $('#diag-valor');
    let diagTocado = false;
    diagSel.addEventListener('change', () => { diagTocado = true; mostrarDiag(); });
    const mostrarDiag = () => {
      const op = diagSel.selectedOptions[0];
      if (!op || !op.value) { diagValor.textContent = ''; return; }
      const tarifa = (window.__TARIFAS__ || {})[tipoActual()] || 0;
      const hrs = parseFloat(op.dataset.horas);
      diagValor.textContent = hrs
        ? `${hrs} h × ${dinero(tarifa)} = ${dinero(hrs * tarifa)}`
        : (op.dataset.precio ? `Valor fijo ${dinero(Number(op.dataset.precio))}` : '');
    };
    const actualizarChecklist = () => {
      const t = tipoActual();
      $$('.checklist-tipo', form).forEach((d) => { d.hidden = d.dataset.tipo !== t; });
      // Diagnóstico sugerido: el específico del tipo, si no el general
      Array.from(diagSel.options).forEach((op) => { op.hidden = !!op.dataset.tipo && op.dataset.tipo !== t; });
      if (!diagTocado || (diagSel.selectedOptions[0] && diagSel.selectedOptions[0].hidden)) {
        const especifico = Array.from(diagSel.options).find((op) => op.dataset.tipo === t);
        const general = Array.from(diagSel.options).find((op) => op.value && !op.dataset.tipo);
        diagSel.value = (especifico || general || { value: '' }).value;
      }
      mostrarDiag();
    };
    const actualizarEquipo = () => {
      const usarExistente = !equipoExistente.hidden && equipoSel.value;
      nuevoEquipo.hidden = !!usarExistente;
      equipoSel.disabled = equipoExistente.hidden;
      actualizarChecklist();
    };

    const ponerEquipos = (equipos) => {
      equipoSel.innerHTML = equipos.map((e) => `<option value="${esc(e.id)}" data-tipo="${esc(e.tipo)}">${esc(e.etiqueta)}</option>`).join('')
        + '<option value="">+ Registrar otro equipo</option>';
      equipoExistente.hidden = equipos.length === 0;
      actualizarEquipo();
    };

    const elegirCliente = async (c) => {
      clienteId.value = c.id;
      $('#cliente-elegido-nombre').textContent = c.nombre;
      $('#cliente-elegido-tel').textContent = c.telefono || '';
      elegido.hidden = false;
      buscarBox.hidden = true;
      nuevoCliente.hidden = true;
      $('#cliente_nombre').required = false;
      try {
        const { equipos } = await getJSON(`/api/clientes/${c.id}/equipos`);
        ponerEquipos(equipos);
      } catch { ponerEquipos([]); }
    };

    $('#cambiar-cliente').addEventListener('click', () => {
      clienteId.value = '';
      elegido.hidden = true;
      buscarBox.hidden = false;
      ponerEquipos([]);
      buscarInput.value = '';
      resultados.innerHTML = '';
      buscarInput.focus();
    });

    $('#nuevo-cliente-btn').addEventListener('click', () => {
      nuevoCliente.hidden = false;
      clienteId.value = '';
      resultados.innerHTML = '';
      const n = $('#cliente_nombre');
      n.required = true;
      if (buscarInput.value && !/^\+?\d[\d\s-]*$/.test(buscarInput.value)) n.value = buscarInput.value;
      n.focus();
      ponerEquipos([]);
    });

    let ultimos = [];
    const buscarClientes = debounce(async () => {
      const q = buscarInput.value.trim();
      if (q.length < 2) { resultados.innerHTML = ''; return; }
      try {
        const { clientes } = await getJSON('/api/clientes?q=' + encodeURIComponent(q));
        ultimos = clientes;
        resultados.innerHTML = clientes.length
          ? clientes.map((c, i) => `<button type="button" class="res-item res-cliente" data-i="${i}">
              <span><b>${esc(c.nombre)}</b><br><span class="muted small">${esc([c.telefono, c.documento].filter(Boolean).join(' · '))}</span></span>
              <span class="muted small">${c.n_equipos} equipo${c.n_equipos === 1 ? '' : 's'}</span></button>`).join('')
          : '<div class="res-vacio">No existe. Usa “+ Cliente nuevo”.</div>';
      } catch (e) {
        resultados.innerHTML = `<div class="res-vacio txt-rojo">${esc(e.message)}</div>`;
      }
    }, 250);
    buscarInput.addEventListener('input', buscarClientes);
    buscarInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
    resultados.addEventListener('click', (ev) => {
      const b = ev.target.closest('.res-cliente');
      if (b) elegirCliente(ultimos[Number(b.dataset.i)]);
    });

    equipoSel.addEventListener('change', actualizarEquipo);
    $$('input[name="equipo_tipo"]', form).forEach((r) => r.addEventListener('change', actualizarChecklist));

    form.addEventListener('submit', (ev) => {
      if (!clienteId.value && nuevoCliente.hidden) {
        ev.preventDefault();
        buscarInput.focus();
        resultados.innerHTML = '<div class="res-vacio txt-rojo">Elige un cliente o crea uno nuevo.</div>';
      }
    });

    actualizarEquipo();
  }
})();
