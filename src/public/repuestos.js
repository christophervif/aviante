// Repuestos: arma el texto del pedido con las piezas marcadas en la tabla
(function () {
  const caja = document.querySelector('.rp-pedido');
  if (!caja) return;
  const checks = Array.from(document.querySelectorAll('.rp-pedir'));
  const texto = caja.querySelector('.rp-pedido-texto');
  const aviso = caja.querySelector('.rp-pedido-aviso');
  const contador = caja.querySelector('.rp-pedido-n');
  const copiar = caja.querySelector('.rp-copiar');
  const limpiar = caja.querySelector('.rp-limpiar');
  const cant = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? String(n).replace('.', ',') : '1';
  };

  function armar() {
    const elegidos = checks.filter((c) => c.checked).map((c) => c.dataset);
    if (!elegidos.length) {
      texto.value = '';
      aviso.hidden = true;
      copiar.disabled = true;
      contador.textContent = 'Marca las piezas en la tabla';
      return;
    }
    const lineas = elegidos.map((d) => {
      const partes = [`${cant(d.cantidad)} × ${d.nombre}${d.pos && d.pos !== '+' ? ` (pos. ${d.pos})` : ''}`];
      if (d.generico) partes.push(d.generico);
      if (d.medidas) partes.push(`${d.medidas} mm`);
      let l = '- ' + partes.join(' · ');
      if (d.codigos) l += `\n  Ref.: ${d.codigos}`;
      if (d.sku) l += `\n  SKU Kuranko: ${d.sku}`;
      return l;
    });
    texto.value = `Pedido de repuestos · ${texto.dataset.motor}\n\n${lineas.join('\n')}`;
    const dudosos = elegidos.filter((d) => !d.seguro);
    aviso.hidden = !dudosos.length;
    aviso.textContent = dudosos.length
      ? `Ojo: ${dudosos.map((d) => `${d.nombre} (${d.estado.toLowerCase()})`).join(', ')}. Confirma la medida antes de pedir.`
      : '';
    copiar.disabled = false;
    contador.textContent = `${elegidos.length} pieza${elegidos.length === 1 ? '' : 's'}`;
  }

  checks.forEach((c) => c.addEventListener('change', armar));
  limpiar.addEventListener('click', () => { checks.forEach((c) => { c.checked = false; }); armar(); });
  copiar.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(texto.value);
    } catch (e) {
      texto.select();
      document.execCommand('copy');
    }
    const antes = copiar.textContent;
    copiar.textContent = 'Copiado ✓';
    setTimeout(() => { copiar.textContent = antes; }, 1500);
  });
  armar();
}());

// Ficha: en el formulario de precios, sugiere el precio en US$ con el último tipo de cambio usado para esa moneda
(function () {
  document.querySelectorAll('.rp-form-precio').forEach((f) => {
    let cambios = {};
    try { cambios = JSON.parse(f.dataset.cambios || '{}'); } catch (e) { cambios = {}; }
    const precio = f.querySelector('.rp-in-precio');
    const moneda = f.querySelector('.rp-in-moneda');
    const usd = f.querySelector('.rp-in-usd');
    const nota = f.querySelector('.rp-tc');
    const num = (v) => parseFloat(String(v || '').replace(/\s/g, '').replace(',', '.'));
    let tocadoAMano = usd.value !== '';
    usd.addEventListener('input', () => { tocadoAMano = usd.value !== ''; });
    function sugerir() {
      const m = moneda.value;
      const p = num(precio.value);
      if (m === 'USD') {
        usd.value = Number.isFinite(p) ? p.toFixed(2) : '';
        usd.readOnly = true;
        nota.textContent = '';
        return;
      }
      usd.readOnly = false;
      const tc = cambios[m];
      nota.textContent = tc ? `Cambio usado antes: 1 ${m} = ${tc} US$` : 'Sin cambio previo: escribe el precio en US$';
      if (!tocadoAMano && tc && Number.isFinite(p)) usd.value = (p * tc).toFixed(2);
    }
    precio.addEventListener('input', sugerir);
    moneda.addEventListener('change', () => { tocadoAMano = false; sugerir(); });
    sugerir();
  });
})();

// Orden: marcar piezas del motor rápido y copiar la lista de compra
(function () {
  const form = document.querySelector('.pm-form');
  if (!form) return;
  const checks = Array.from(form.querySelectorAll('input[type=checkbox][name^="pieza_"]'));
  const pintar = () => checks.forEach((c) => c.closest('tr').classList.toggle('pm-elegida', c.checked));
  form.querySelectorAll('[data-pm-marcar]').forEach((b) => b.addEventListener('click', () => {
    const modo = b.dataset.pmMarcar;
    checks.forEach((c) => {
      if (modo === 'todo') c.checked = true;
      else if (modo === 'nada') c.checked = false;
      else if (['bolas', 'agujas', 'rueda_libre'].includes(c.dataset.tipo)) c.checked = true;
    });
    pintar();
  }));
  // Botón de un servicio: marca exactamente sus piezas, con la cantidad del servicio
  form.querySelectorAll('[data-pm-servicio]').forEach((b) => b.addEventListener('click', () => {
    const sid = b.dataset.pmServicio;
    checks.forEach((c) => {
      let sv = {};
      try { sv = JSON.parse(c.dataset.servicios || '{}'); } catch (e) { /* sin servicios */ }
      c.checked = sid in sv;
      const cant = c.closest('tr').querySelector('.pm-cant');
      if (cant) cant.value = c.checked ? sv[sid] : (c.dataset.enMotor || 1);
    });
    form.querySelectorAll('[data-pm-servicio]').forEach((x) => { x.classList.toggle('btn-accent', x === b); x.classList.toggle('btn-ghost', x !== b); });
    pintar();
  }));
  checks.forEach((c) => c.addEventListener('change', pintar));
})();

// Foto del despiece: marcas que llevan a cada pieza; el admin las agrega tocando la foto y las mueve arrastrando
(function () {
  const caja = document.querySelector('.rp-foto-marcas');
  if (!caja) return;
  const img = caja.querySelector('img');
  const boton = document.querySelector('.rp-marcar-btn');
  const panel = document.querySelector('.rp-marcar-panel');
  const form = panel && panel.querySelector('.rp-marca-form');
  const despiece = caja.dataset.despiece;
  let nueva = null;
  let editando = false;

  function modo(on) {
    editando = on;
    caja.classList.toggle('editando', on);
    if (boton) { boton.setAttribute('aria-pressed', on ? 'true' : 'false'); boton.textContent = on ? '✓ Terminar de marcar' : '📍 Marcar posiciones'; }
    if (panel) panel.hidden = !on;
    if (!on) cancelar();
  }
  function cancelar() {
    if (nueva) { nueva.remove(); nueva = null; }
    if (form) form.hidden = true;
  }
  const punto = (ev) => {
    const r = img.getBoundingClientRect();
    return { x: Math.min(Math.max((ev.clientX - r.left) / r.width, 0), 1), y: Math.min(Math.max((ev.clientY - r.top) / r.height, 0), 1) };
  };

  if (boton) boton.addEventListener('click', () => modo(!editando));
  if (form) {
    form.querySelector('.rp-marca-cancelar').addEventListener('click', cancelar);
    const sel = form.querySelector('select[name=fila_id]');
    const pos = form.querySelector('input[name=posicion]');
    sel.addEventListener('change', () => {
      const o = sel.selectedOptions[0];
      pos.value = (o && o.dataset.pos) || '';
      if (nueva) nueva.textContent = pos.value || '?';
    });
    pos.addEventListener('input', () => { if (nueva) nueva.textContent = pos.value || '?'; });
  }

  img.addEventListener('click', (ev) => {
    if (!editando || !form) return;
    const p = punto(ev);
    if (!nueva) { nueva = document.createElement('span'); nueva.className = 'rp-marca rp-marca-nueva'; caja.appendChild(nueva); }
    nueva.style.left = (p.x * 100) + '%';
    nueva.style.top = (p.y * 100) + '%';
    nueva.textContent = form.querySelector('input[name=posicion]').value || '?';
    form.x.value = p.x.toFixed(5);
    form.y.value = p.y.toFixed(5);
    form.hidden = false;
    form.querySelector('select[name=fila_id]').focus({ preventScroll: true });
  });

  // Arrastrar marcas existentes (solo en modo marcar)
  caja.querySelectorAll('.rp-marca[data-id]').forEach((m) => {
    let arrastrando = false;
    let movida = false;
    m.addEventListener('pointerdown', (ev) => {
      if (!editando) return;
      ev.preventDefault();
      arrastrando = true; movida = false;
      m.setPointerCapture(ev.pointerId);
    });
    m.addEventListener('pointermove', (ev) => {
      if (!arrastrando) return;
      const p = punto(ev);
      m.style.left = (p.x * 100) + '%';
      m.style.top = (p.y * 100) + '%';
      movida = true;
    });
    m.addEventListener('pointerup', async (ev) => {
      if (!arrastrando) return;
      arrastrando = false;
      if (!movida) return;
      const p = punto(ev);
      try {
        const r = await fetch(`/repuestos/despieces/${despiece}/marcas/${m.dataset.id}/mover`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ x: p.x, y: p.y }),
        });
        if (!r.ok) throw new Error();
      } catch (e) { alert('No se pudo guardar la nueva posición de la marca.'); }
    });
    m.addEventListener('click', (ev) => { if (editando) ev.preventDefault(); });
  });

  // Desde la tabla: tocar el número de posición lleva a su marca en la foto
  const porFila = new Map(Array.from(caja.querySelectorAll('.rp-marca[data-fila]')).map((m) => [m.dataset.fila, m]));
  document.querySelectorAll('.rp-tabla tr[id^="fila-"]').forEach((tr) => {
    const m = porFila.get(tr.id.slice(5));
    const b = tr.querySelector('.rp-pos');
    if (!m || !b) return;
    b.dataset.marca = '1';
    b.title = 'Ver en la foto';
    b.addEventListener('click', () => {
      caja.scrollIntoView({ behavior: 'smooth', block: 'center' });
      m.classList.remove('pulso'); void m.offsetWidth; m.classList.add('pulso');
    });
  });

  if (/[?&]marcar=1/.test(location.search)) modo(true);
})();

// Despiece: poner o quitar una pieza de un servicio (se guarda al marcar)
(function () {
  document.querySelectorAll('.sv-check').forEach((c) => c.addEventListener('change', async () => {
    c.disabled = true;
    try {
      const r = await fetch(c.dataset.url, {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({ repuesto_id: c.dataset.repuesto, incluir: c.checked ? '1' : '0' }),
      });
      if (!r.ok) throw new Error(r.status);
      c.closest('td').classList.add('sv-guardado');
      setTimeout(() => c.closest('td').classList.remove('sv-guardado'), 900);
    } catch (e) {
      c.checked = !c.checked;
      alert('No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.');
    }
    c.disabled = false;
  }));
})();

// Orden: copiar la lista de lo que falta comprar
(function () {
  const copiar = document.querySelector('.pm-copiar');
  const texto = document.querySelector('.pm-compra-texto');
  if (!copiar || !texto) return;
  copiar.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(texto.value); } catch (e) { texto.select(); document.execCommand('copy'); }
    copiar.textContent = 'Copiado ✓';
    setTimeout(() => { copiar.textContent = 'Copiar'; }, 1800);
  });
})();

// Catálogo: elegir una pieza del catálogo de repuestos escribiendo su código o nombre
(function () {
  document.querySelectorAll('.pieza-txt').forEach((inp) => {
    const form = inp.closest('form');
    const oculto = form.querySelector('.pieza-id');
    const lista = document.getElementById(inp.getAttribute('list'));
    const buscar = () => {
      const op = Array.from(lista.options).find((o) => o.value === inp.value);
      oculto.value = op ? op.dataset.id : '';
      inp.setCustomValidity('');
    };
    inp.addEventListener('input', buscar);
    form.addEventListener('submit', (e) => {
      buscar();
      if (!oculto.value) { e.preventDefault(); inp.setCustomValidity('Elige una pieza de la lista'); inp.reportValidity(); }
    });
  });
})();
