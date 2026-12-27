// Catálogo de identificación de repuestos: etiquetas y consultas compartidas
const db = require('./db');
const config = require('./config');

const ESTADOS = [
  { key: 'coinciden', label: 'Fuentes coinciden', pill: 'pill-azul', desc: 'Dos o más proveedores dan la misma medida.' },
  { key: 'por_verificar', label: 'Por verificar', pill: 'pill-ambar', desc: 'Una sola fuente, o posición deducida.' },
  { key: 'conflicto', label: 'Conflicto: medir', pill: 'pill-rojo', desc: 'Las fuentes no coinciden. Medir antes de pedir.' },
  { key: 'sin_medida', label: 'Sin medida', pill: 'pill-gris', desc: 'Solo se conoce la posición.' },
];
const VERIFICADO = { key: 'verificado', label: 'Verificado en taller', pill: 'pill-verde', desc: 'Medido con la pieza en mano. Se puede pedir con seguridad.' };

const TIPOS = [
  { key: 'bolas', label: 'Rodamiento de bolas' },
  { key: 'agujas', label: 'Casquillo de agujas' },
  { key: 'rueda_libre', label: 'Rueda libre / embrague' },
  { key: 'oring', label: 'O-ring' },
  { key: 'reten', label: 'Retén' },
  { key: 'correa', label: 'Correa' },
  { key: 'engranaje', label: 'Engranaje' },
  { key: 'empaque', label: 'Empaque / junta' },
  { key: 'carcasa', label: 'Carcasa / tapa' },
  { key: 'seguro', label: 'Seguro / circlip' },
  { key: 'buje', label: 'Buje / casquillo liso' },
  { key: 'arandela', label: 'Arandela' },
  { key: 'electronica', label: 'Electrónica' },
  { key: 'otro', label: 'Otro' },
];

const NIVELES = [
  { key: 'original', label: 'Original', pill: 'pill-oscuro' },
  { key: 'directo', label: 'Equivalente directo', pill: 'pill-verde' },
  { key: 'observacion', label: 'Sirve con observación', pill: 'pill-ambar' },
  { key: 'no_sirve', label: 'No sirve', pill: 'pill-rojo' },
];

const FUENTES = ['Brose (original)', 'Bosch (original)', 'Yamaha (original)', 'eBike Motor Centre', 'Black Bearing', 'SGM', 'ISB Sport', 'WAG', 'BiciFix', 'Axevo', 'Rodabike360', 'Proveedor local'];

// Monedas para los precios de proveedores
const MONEDAS = [
  { key: 'USD', label: 'US$ (dólar)' },
  { key: 'GBP', label: '£ (libra)' },
  { key: 'EUR', label: '€ (euro)' },
  { key: 'PEN', label: 'S/ (sol)' },
  { key: 'CNY', label: '¥ (yuan)' },
  { key: 'CLP', label: 'CLP (peso chileno)' },
];
const fmtPrecio = (n, moneda = 'USD') => {
  if (n === null || n === undefined || n === '') return '—';
  if (moneda === 'USD') return `US$ ${Number(n).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  try {
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency: moneda, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n));
  } catch (e) {
    return `${moneda} ${Number(n).toFixed(2)}`;
  }
};
// Precio más bajo en USD por pieza (para mostrarlo junto a la pieza)
/* ---------- Precio de venta al público (regla de precios de Aviante) ----------
   costo puesto en Lima (con IGV) = precio en US$ × S/ por US$ × factor de importación DEL PROVEEDOR
     · eBike Motor Centre y demás: factor_repuestos (1.51 medido con el pedido SI-23559 por FedEx)
     · Black Bearing: factor_black_bearing (consolidado en Madrid, entra sin impuestos: 1.31 = guía 1.08 × costo cambiario ~1.028
       × IGV 1.18, porque al venderlo se paga el IGV completo sin crédito de importación; así se compara con EMC)
   venta al público (con IGV)     = costo × multiplicador del proveedor:
     · PVP del proveedor ÷ su precio de socio, si hay PVP (EMC)
     · ×2.6 para Black Bearing
     · ×1.83 si no hay dato (mediana de EMC)
   El proveedor que manda es el preferido de la pieza (si tiene precio) o el más barato PUESTO EN LIMA. */
const MULT_DEFECTO = 1.83;
const MULT_BLACK_BEARING = 2.6;
const esBlackBearing = (prov) => /black\s*bearing/i.test(prov || '');

async function parametrosPrecio() {
  const [tc, factor, factorBB] = await Promise.all([
    config.ajuste('tc_pen_usd', '3.38'), config.ajuste('factor_repuestos', '1.51'), config.ajuste('factor_black_bearing', '1.31'),
  ]);
  return { tc: Number(tc) || 3.38, factor: Number(factor) || 1.51, factorBB: Number(factorBB) || 1.31 };
}

const factorDe = (prov, par) => (esBlackBearing(prov) ? par.factorBB : par.factor);

function multiplicadorDe(f) {
  if (esBlackBearing(f.proveedor)) return { mult: MULT_BLACK_BEARING, regla: 'Black Bearing ×2.6' };
  if (Number(f.precio_lista) > 0 && Number(f.precio) > 0) {
    const m = Number(f.precio_lista) / Number(f.precio);
    return { mult: m, regla: `PVP ÷ precio de socio = ×${m.toFixed(2)}` };
  }
  return { mult: MULT_DEFECTO, regla: 'sin PVP: ×1.83' };
}

// { costo, venta, mult, regla, factor } en soles, o null si el precio no tiene su equivalente en US$
function precioPublico(f, par) {
  if (!f || f.precio_usd === null || f.precio_usd === undefined || Number.isNaN(Number(f.precio_usd))) return null;
  const factor = factorDe(f.proveedor, par);
  const costo = Number(f.precio_usd) * par.tc * factor;
  const { mult, regla } = multiplicadorDe(f);
  return { costo, venta: Math.max(1, Math.round(costo * mult)), mult, regla, factor };
}

// Ordena los precios de una pieza: el preferido primero (si hay), luego por costo puesto en Lima
function ordenarPrecios(filas, par, preferido) {
  for (const f of filas) f.publico = precioPublico(f, par);
  const costo = (f) => (f.publico ? f.publico.costo : Infinity);
  const pref = preferido ? String(preferido).toLowerCase() : null;
  return filas.sort((a, b) => {
    if (pref) {
      const pa = (a.proveedor || '').toLowerCase() === pref && a.publico ? 0 : 1;
      const pb = (b.proveedor || '').toLowerCase() === pref && b.publico ? 0 : 1;
      if (pa !== pb) return pa - pb;
    }
    return costo(a) - costo(b) || (a.id || 0) - (b.id || 0);
  });
}

// Proveedor que manda de cada pieza (preferido o más barato puesto en Lima), con su precio de venta al público.
// opciones.proveedor: proveedor del paquete (EMC o Black Bearing), si se quiere ese primero.
async function preciosMinDe(ids, opciones = {}) {
  if (!ids.length) return {};
  const [filas, prefs, par] = await Promise.all([
    db.many(`SELECT id, repuesto_id, proveedor, precio, precio_usd, precio_lista
               FROM repuesto_precios WHERE repuesto_id = ANY($1) AND precio_usd IS NOT NULL`, [ids]),
    db.many('SELECT id, proveedor_preferido FROM repuestos WHERE id = ANY($1)', [ids]),
    parametrosPrecio(),
  ]);
  const prefDe = new Map(prefs.map((x) => [x.id, x.proveedor_preferido]));
  const res = {};
  for (const id of ids) {
    const propias = filas.filter((f) => f.repuesto_id === id);
    if (!propias.length) continue;
    const orden = ordenarPrecios(propias, par, opciones.proveedor || prefDe.get(id));
    res[id] = { ...orden[0], n: propias.length, preferido: prefDe.get(id) || null };
  }
  return res;
}

const buscar = (lista, k) => lista.find((x) => x.key === k) || null;

// Estado que se muestra: la verificación del taller manda sobre lo que dicen las fuentes
function estadoDe(r) {
  if (r.verificado_en) return VERIFICADO;
  return buscar(ESTADOS, r.estado) || ESTADOS[1];
}
const tipoLabel = (k) => (buscar(TIPOS, k) || { label: k }).label;
const nivel = (k) => buscar(NIVELES, k) || { label: k, pill: 'pill-gris' };
const seguro = (r) => !!r.verificado_en || r.estado === 'coinciden';

// Texto para comparar búsquedas: minúsculas, "×" y "*" como "x", coma decimal como punto, sin espacios
const normalizar = (s) => String(s || '').toLowerCase().replace(/[×*]/g, 'x').replace(/,/g, '.').replace(/\s+/g, '');
const SQL_NORMALIZAR = (expr) => `regexp_replace(replace(regexp_replace(lower(${expr}), '[×*]', 'x', 'g'), ',', '.'), '\\s+', '', 'g')`;

/* ---------- Despieces: lista de piezas compartida por varios modelos, con variaciones ---------- */

const SELECT_FILAS = `
  SELECT p.id, p.despiece_id, p.repuesto_id, p.posicion, p.cantidad, p.nota, p.codigo_motor, p.orden, p.reemplaza_id, p.quitar,
         r.nombre, r.tipo, r.generico, r.medidas, r.estado, r.verificado_en, r.kuranko_sku, r.exclusivo
  FROM despiece_piezas p LEFT JOIN repuestos r ON r.id = p.repuesto_id`;

// Carga todos los despieces y sus filas (son pocos) para resolver herencias en memoria
async function contexto() {
  const [despieces, filas, modelos] = await Promise.all([
    db.many(`SELECT id, nombre, base_id, codigos_motor, nota, (foto IS NOT NULL) AS tiene_foto, foto_en, actualizado_en
             FROM despieces ORDER BY nombre`),
    db.many(SELECT_FILAS),
    db.many(`SELECT mo.id, mo.nombre, mo.despiece_id, mo.activo, ma.nombre AS marca, ma.id AS marca_id, ma.orden AS marca_orden, mo.orden
             FROM motor_modelos mo JOIN motor_marcas ma ON ma.id = mo.marca_id
             ORDER BY ma.orden, ma.nombre, mo.orden, mo.nombre`),
  ]);
  const ctx = { despieces: new Map(despieces.map((d) => [d.id, d])), filas, modelos, cache: new Map() };
  for (const d of despieces) {
    d.modelos = modelos.filter((m) => m.despiece_id === d.id);
    d.base = d.base_id ? ctx.despieces.get(d.base_id) || null : null;
  }
  return ctx;
}

const ordenPos = (f) => [f.orden ?? 0, /^\d+$/.test(f.posicion || '') ? parseInt(f.posicion, 10) : 9999];
function ordenar(lista) {
  return lista.sort((a, b) => {
    const x = ordenPos(a);
    const y = ordenPos(b);
    return x[0] - y[0] || x[1] - y[1] || String(a.nombre || '').localeCompare(String(b.nombre || ''));
  });
}

// Filas efectivas de un despiece. Cada fila: var = propia | heredada | cambiada | agregada; quitada = true si la variación la quita.
// origen = id de la fila original (a la que apuntan los cambios de las variaciones).
function efectivas(ctx, id, prof = 0) {
  if (ctx.cache.has(id)) return ctx.cache.get(id);
  const d = ctx.despieces.get(id);
  if (!d) return [];
  const propias = ctx.filas.filter((f) => f.despiece_id === id);
  const fila = (f, extra) => ({ ...f, fila_id: f.id, origen: f.id, ...extra });
  let res;
  if (!d.base_id || prof > 6) {
    res = propias.filter((f) => !f.quitar && f.repuesto_id).map((f) => fila(f, { var: 'propia', quitada: false }));
  } else {
    res = efectivas(ctx, d.base_id, prof + 1).filter((f) => !f.quitada)
      .map((f) => ({ ...f, var: 'heredada', heredada_de: f.heredada_de || d.base_id }));
    for (const o of propias.filter((f) => f.reemplaza_id)) {
      const i = res.findIndex((f) => f.origen === o.reemplaza_id || f.fila_id === o.reemplaza_id);
      if (i < 0) continue;
      res[i] = o.quitar
        ? { ...res[i], quitada: true, override_id: o.id }
        : fila(o, { origen: res[i].origen, var: 'cambiada', quitada: false, override_id: o.id, antes: res[i] });
    }
    for (const o of propias.filter((f) => !f.reemplaza_id && !f.quitar)) res.push(fila(o, { var: 'agregada', quitada: false }));
  }
  ordenar(res);
  ctx.cache.set(id, res);
  return res;
}
const visibles = (ctx, id) => efectivas(ctx, id).filter((f) => !f.quitada);

// Modelos que tienen despiece, agrupados por marca, con conteos
function modelosConDespiece(ctx) {
  const marcas = [];
  for (const m of ctx.modelos.filter((x) => x.despiece_id && x.activo)) {
    const filas = visibles(ctx, m.despiece_id);
    let ma = marcas.find((x) => x.id === m.marca_id);
    if (!ma) marcas.push(ma = { id: m.marca_id, nombre: m.marca, modelos: [] });
    ma.modelos.push({ ...m, piezas: filas.length, seguras: filas.filter(seguro).length });
  }
  return marcas;
}

// Despiece raíz de una familia (sube por las bases)
function raizDe(ctx, id) {
  let d = ctx.despieces.get(id);
  for (let i = 0; d && d.base_id && i < 8; i++) d = ctx.despieces.get(d.base_id) || d;
  return d || null;
}

// Variaciones de un despiece (hijas, nietas…), en orden
function descendientes(ctx, id) {
  const out = [];
  const visitar = (pid, nivel) => {
    for (const d of [...ctx.despieces.values()].filter((x) => x.base_id === pid).sort((a, b) => a.nombre.localeCompare(b.nombre))) {
      out.push({ ...d, nivel });
      if (nivel < 6) visitar(d.id, nivel + 1);
    }
  };
  visitar(id, 1);
  return out;
}

// Familias para el menú: un despiece raíz con sus variaciones y los modelos de cada uno
function familias(ctx) {
  const out = [];
  for (const r of [...ctx.despieces.values()].filter((d) => !d.base_id)) {
    const miembros = [{ ...r, nivel: 0 }].concat(descendientes(ctx, r.id))
      .map((d) => ({ ...d, modelos: d.modelos.filter((m) => m.activo) }));
    if (!miembros.some((d) => d.modelos.length)) continue;
    const filas = visibles(ctx, r.id);
    const primero = miembros.flatMap((d) => d.modelos)[0];
    out.push({
      raiz: r, miembros, piezas: filas.length, seguras: filas.filter(seguro).length,
      orden: primero ? [primero.marca_orden, primero.marca, primero.orden] : [999, '', 0],
    });
  }
  return out.sort((a, b) => a.orden[0] - b.orden[0] || String(a.orden[1]).localeCompare(String(b.orden[1])) || a.orden[2] - b.orden[2]);
}

// Tabla comparada de una familia: filas de la raíz + piezas "solo en" alguna variación,
// y para cada variación qué cambia en cada fila
function tablaFamilia(ctx, raizId) {
  const variaciones = descendientes(ctx, raizId);
  const base = visibles(ctx, raizId);
  const efs = new Map(variaciones.map((v) => [v.id, efectivas(ctx, v.id)]));
  const filas = base.map((f) => ({
    ...f, soloEn: null,
    celdas: variaciones.map((v) => {
      const e = efs.get(v.id).find((x) => x.origen === f.origen);
      if (!e || e.quitada) return { tipo: 'no' };
      const cambios = [];
      if (e.repuesto_id !== f.repuesto_id) cambios.push('pieza');
      if ((e.posicion || '') !== (f.posicion || '')) cambios.push('pos');
      if (Number(e.cantidad) !== Number(f.cantidad)) cambios.push('cant');
      if ((e.codigo_motor || '') !== (f.codigo_motor || '')) cambios.push('codigo');
      return { tipo: cambios.length ? 'cambia' : 'igual', fila: e, cambios };
    }),
  }));
  // Piezas que solo tiene alguna variación
  for (const v of variaciones) {
    for (const e of efs.get(v.id).filter((x) => x.var === 'agregada' && !x.quitada)) {
      filas.push({
        ...e, soloEn: v,
        celdas: variaciones.map((w) => {
          const x = efs.get(w.id).find((y) => y.origen === e.origen && !y.quitada);
          return x ? { tipo: w.id === v.id ? 'solo' : 'tambien', fila: x } : { tipo: 'vacio' };
        }),
      });
    }
  }
  return { variaciones, filas };
}

// Dónde aparece una pieza: despieces (efectivos) y los modelos que los usan
function dondeVa(ctx, repuestoId) {
  const out = [];
  for (const d of ctx.despieces.values()) {
    for (const f of visibles(ctx, d.id).filter((x) => x.repuesto_id === repuestoId)) {
      out.push({ despiece: d, fila: f, modelos: d.modelos });
    }
  }
  return out;
}

// Todos los modelos activos (para asignar despieces)
async function todosLosModelos() {
  return db.many(`
    SELECT mo.id, mo.nombre, mo.despiece_id, ma.nombre AS marca FROM motor_modelos mo JOIN motor_marcas ma ON ma.id = mo.marca_id
    WHERE mo.activo AND ma.activo ORDER BY ma.orden, ma.nombre, mo.orden, mo.nombre`);
}

// Códigos de varias piezas, en un mapa repuesto_id -> [códigos]
async function codigosDe(ids) {
  if (!ids.length) return {};
  const filas = await db.many('SELECT * FROM repuesto_codigos WHERE repuesto_id = ANY($1) ORDER BY orden, id', [ids]);
  const mapa = {};
  for (const c of filas) (mapa[c.repuesto_id] = mapa[c.repuesto_id] || []).push(c);
  return mapa;
}

/* ---------- Servicios de piezas por despiece (Mantenimiento, Upgrade, Overhaul, Overhaul v2…) ---------- */
const TIPOS_SERVICIO = [
  { key: 'mantenimiento', label: 'Mantenimiento', pill: 'pill-verde' },
  { key: 'upgrade', label: 'Upgrade', pill: 'pill-azul' },
  { key: 'overhaul', label: 'Overhaul', pill: 'pill-ambar' },
];
const tipoServicioDe = (v) => (TIPOS_SERVICIO.some((x) => x.key === v) ? v : null);

// Servicios del despiece, cada uno con piezas: Map(repuesto_id → cantidad o null = la del motor).
// Una variación sin servicios propios usa los de su base.
async function serviciosDe(despieceId, prof = 0) {
  const d = await db.one('SELECT id, base_id, nombre FROM despieces WHERE id = $1', [despieceId]);
  if (!d) return [];
  const svs = await db.many('SELECT * FROM despiece_servicios WHERE despiece_id = $1 ORDER BY orden, id', [despieceId]);
  if (!svs.length && d.base_id && prof < 6) {
    const base = await serviciosDe(d.base_id, prof + 1);
    return base.map((s) => ({ ...s, heredado_de: s.heredado_de || d.base_id }));
  }
  const items = svs.length
    ? await db.many('SELECT servicio_id, repuesto_id, cantidad FROM despiece_servicio_piezas WHERE servicio_id = ANY($1)', [svs.map((s) => s.id)])
    : [];
  for (const s of svs) {
    s.piezas = new Map(items.filter((i) => i.servicio_id === s.id).map((i) => [i.repuesto_id, i.cantidad === null ? null : Number(i.cantidad)]));
  }
  return svs;
}

const VARIACION = {
  propia: null,
  heredada: { label: 'Heredada', pill: 'pill-gris' },
  cambiada: { label: 'Cambiada aquí', pill: 'pill-ambar' },
  agregada: { label: 'Solo aquí', pill: 'pill-azul' },
};

module.exports = {
  ESTADOS, VERIFICADO, TIPOS, NIVELES, FUENTES, MONEDAS, fmtPrecio, preciosMinDe, precioPublico, parametrosPrecio, ordenarPrecios, factorDe, esBlackBearing,
  estadoDe, tipoLabel, nivel, seguro, normalizar, SQL_NORMALIZAR, VARIACION,
  TIPOS_SERVICIO, tipoServicioDe, serviciosDe,
  contexto, efectivas, visibles, modelosConDespiece, dondeVa, todosLosModelos, codigosDe,
  raizDe, descendientes, familias, tablaFamilia,
};
