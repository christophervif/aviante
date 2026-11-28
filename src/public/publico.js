// Página del cliente: confirmaciones y visor de fotos en grande (con sus marcas y comentarios)
(function () {
  'use strict';

  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-confirmar-click]');
    if (b && !window.confirm(b.getAttribute('data-confirmar-click'))) ev.preventDefault();
  });

  const visor = document.getElementById('visor');
  if (!visor) return;
  const NS = 'http://www.w3.org/2000/svg';
  const fotos = Array.from(document.querySelectorAll('[data-foto-grande]'));
  const img = visor.querySelector('.visor-foto img');
  const svg = visor.querySelector('.visor-foto svg');
  const marco = visor.querySelector('.visor-foto');
  let actual = -1;
  let ultimoFoco = null;

  function mostrar(i) {
    if (!fotos.length) return;
    actual = (i + fotos.length) % fotos.length;
    const d = fotos[actual].dataset;
    const W = Number(d.ancho);
    const H = Number(d.alto);
    let marcas = [];
    try { marcas = JSON.parse(d.marcas || '[]'); } catch { marcas = []; }

    img.src = d.src;
    marco.style.aspectRatio = `${W} / ${H}`;
    marco.style.setProperty('--ratio', W / H);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = '';
    const t = Math.max(W, H) * 0.035;
    marcas.forEach((m, k) => {
      const e = document.createElementNS(NS, 'ellipse');
      e.setAttribute('cx', m.cx); e.setAttribute('cy', m.cy); e.setAttribute('rx', m.rx); e.setAttribute('ry', m.ry);
      e.setAttribute('class', 'marca-elipse');
      svg.appendChild(e);
      const n = document.createElementNS(NS, 'text');
      n.setAttribute('x', m.cx + m.rx * 0.72); n.setAttribute('y', m.cy - m.ry * 0.72);
      n.setAttribute('font-size', t); n.setAttribute('class', 'marca-num');
      n.textContent = k + 1;
      svg.appendChild(n);
    });

    visor.querySelector('.visor-etapa').textContent = d.etapa || '';
    visor.querySelector('.visor-desc').textContent = d.desc || '';
    const lista = visor.querySelector('.visor-marcas');
    lista.innerHTML = '';
    marcas.forEach((m, k) => {
      if (!m.texto) return;
      const li = document.createElement('li');
      const num = document.createElement('span');
      num.className = 'marca-n marca-n-sm';
      num.textContent = k + 1;
      const tx = document.createElement('span');
      tx.textContent = m.texto;
      li.append(num, tx);
      lista.appendChild(li);
    });
    visor.querySelector('.visor-pos').textContent = fotos.length > 1 ? `Foto ${actual + 1} de ${fotos.length}` : '';
    visor.querySelectorAll('.visor-nav').forEach((b) => { b.hidden = fotos.length < 2; });
  }

  function abrir(i) {
    ultimoFoco = document.activeElement;
    mostrar(i);
    visor.hidden = false;
    document.body.classList.add('sin-scroll');
    visor.querySelector('.visor-cerrar').focus();
  }
  function cerrar() {
    visor.hidden = true;
    document.body.classList.remove('sin-scroll');
    img.removeAttribute('src');
    if (ultimoFoco) ultimoFoco.focus();
  }

  fotos.forEach((b, i) => b.addEventListener('click', () => abrir(i)));
  visor.querySelector('[data-visor-cerrar]').addEventListener('click', cerrar);
  visor.querySelector('[data-visor-ant]').addEventListener('click', () => mostrar(actual - 1));
  visor.querySelector('[data-visor-sig]').addEventListener('click', () => mostrar(actual + 1));
  visor.addEventListener('click', (ev) => { if (ev.target === visor) cerrar(); });
  document.addEventListener('keydown', (ev) => {
    if (visor.hidden) return;
    if (ev.key === 'Escape') cerrar();
    if (ev.key === 'ArrowLeft') mostrar(actual - 1);
    if (ev.key === 'ArrowRight') mostrar(actual + 1);
  });

  // Deslizar con el dedo para cambiar de foto
  let x0 = null;
  visor.addEventListener('touchstart', (ev) => { x0 = ev.touches[0].clientX; }, { passive: true });
  visor.addEventListener('touchend', (ev) => {
    if (x0 === null || fotos.length < 2) return;
    const dx = ev.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 50) mostrar(actual + (dx < 0 ? 1 : -1));
    x0 = null;
  });
})();

// Pasos del estado: si la etapa tiene sección (fotos, diagnóstico...), el paso lleva a ella
document.querySelectorAll('[data-ir-seccion]').forEach((a) => {
  const destino = document.querySelector(a.getAttribute('href'));
  if (!destino) { a.replaceWith(document.createTextNode(a.textContent)); return; }
  a.classList.add('paso-link');
  a.addEventListener('click', (ev) => {
    ev.preventDefault();
    destino.scrollIntoView({ behavior: 'smooth', block: 'start' });
    destino.classList.remove('resaltar'); void destino.offsetWidth; destino.classList.add('resaltar');
  });
});
