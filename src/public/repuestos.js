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
