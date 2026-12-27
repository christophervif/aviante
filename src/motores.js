// Registro de motores: identificación por número de serie, propietario e historial
const db = require('./db');
const config = require('./config');

const normalizarSerial = (s) => String(s || '').toUpperCase().replace(/\s+/g, '').trim();

async function porSerial(serial) {
  const s = normalizarSerial(serial);
  if (!s) return null;
  return db.one(`
    SELECT mt.*, ma.nombre AS marca, mo.nombre AS modelo, c.nombre AS cliente_nombre
    FROM motores mt JOIN motor_marcas ma ON ma.id = mt.marca_id
    LEFT JOIN motor_modelos mo ON mo.id = mt.modelo_id
    LEFT JOIN clientes c ON c.id = mt.cliente_id
    WHERE upper(replace(mt.serial, ' ', '')) = $1`, [s]);
}

// Cambia el propietario dejando historial. client puede ser una transacción.
async function asignarPropietario(motorId, clienteId, nota, client = db) {
  const q = (t, p) => client.query(t, p);
  const actual = (await q('SELECT cliente_id FROM motores WHERE id = $1', [motorId])).rows[0];
  if (!actual || actual.cliente_id === clienteId) return false;
  await q('UPDATE motor_propietarios SET hasta = now() WHERE motor_id = $1 AND hasta IS NULL', [motorId]);
  if (clienteId) {
    await q('INSERT INTO motor_propietarios (motor_id, cliente_id, nota) VALUES ($1,$2,$3)', [motorId, clienteId, nota || null]);
  }
  await q('UPDATE motores SET cliente_id = $2 WHERE id = $1', [motorId, clienteId]);
  return true;
}

// Crea el motor o devuelve el existente con ese serial (y lo pasa al cliente si cambió)
async function registrarOEncontrar({ marcaId, modeloId, serial, clienteId, equipoId }, client = db) {
  const s = normalizarSerial(serial);
  const q = (t, p) => client.query(t, p);
  const existente = (await q(`SELECT id, cliente_id FROM motores WHERE upper(replace(serial, ' ', '')) = $1`, [s])).rows[0];
  if (existente) {
    const transferido = clienteId && existente.cliente_id !== clienteId
      ? await asignarPropietario(existente.id, clienteId, 'Traído al taller por este cliente', client) : false;
    if (equipoId) await q('UPDATE motores SET equipo_id = $2 WHERE id = $1', [existente.id, equipoId]);
    return { id: existente.id, nuevo: false, transferido, anterior: existente.cliente_id };
  }
  const id = (await q(
    `INSERT INTO motores (marca_id, modelo_id, serial, cliente_id, equipo_id) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [marcaId, modeloId || null, s, clienteId || null, equipoId || null])).rows[0].id;
  if (clienteId) await q('INSERT INTO motor_propietarios (motor_id, cliente_id, nota) VALUES ($1,$2,$3)', [id, clienteId, 'Registro inicial']);
  return { id, nuevo: true, transferido: false };
}

async function marcasConModelos(soloActivos = true) {
  const marcas = await db.many(`SELECT * FROM motor_marcas ${soloActivos ? 'WHERE activo' : ''} ORDER BY orden, nombre`);
  const modelos = await db.many(`
    SELECT mo.*, pv.nombre AS preventivo_nombre, pv.precio AS preventivo_precio,
           ov.nombre AS overhaul_nombre, ov.precio AS overhaul_precio,
           up.nombre AS upgrade_nombre, up.precio AS upgrade_precio
    FROM motor_modelos mo
    LEFT JOIN catalogo_servicios pv ON pv.id = mo.preventivo_id
    LEFT JOIN catalogo_servicios ov ON ov.id = mo.overhaul_id
    LEFT JOIN catalogo_servicios up ON up.id = mo.upgrade_id
    ${soloActivos ? 'WHERE mo.activo' : ''} ORDER BY mo.orden, mo.nombre`);
  for (const m of marcas) m.modelos = modelos.filter((x) => x.marca_id === m.id);
  return marcas;
}

// Cada cuánto toca el preventivo según el tipo de cliente
async function mesesRecordatorio(perfil) {
  const def = { normal: 6, competidor: 3, profesor: 3 };
  const v = Number(await config.ajuste(`recordatorio_meses_${perfil}`, def[perfil] || 6));
  return v > 0 ? v : (def[perfil] || 6);
}

const { PERFILES } = require('./helpers');

// Crea una marca (o devuelve la que ya existe con ese nombre, reactivándola si estaba oculta)
async function crearMarca(nombre) {
  const n = String(nombre || '').trim().replace(/\s+/g, ' ');
  if (!n) return null;
  const ya = await db.one('SELECT id, nombre FROM motor_marcas WHERE lower(nombre) = lower($1)', [n]);
  if (ya) {
    await db.query('UPDATE motor_marcas SET activo = TRUE WHERE id = $1', [ya.id]);
    return { id: ya.id, nombre: ya.nombre, nueva: false };
  }
  const r = await db.one(`INSERT INTO motor_marcas (nombre, orden)
    VALUES ($1, (SELECT COALESCE(max(orden),0)+1 FROM motor_marcas)) RETURNING id, nombre`, [n]);
  return { id: r.id, nombre: r.nombre, nueva: true };
}

// Crea un modelo (o generación) dentro de una marca; si ya existe lo devuelve
async function crearModelo(marcaId, nombre) {
  const n = String(nombre || '').trim().replace(/\s+/g, ' ');
  if (!n || !marcaId) return null;
  const marca = await db.one('SELECT id FROM motor_marcas WHERE id = $1', [marcaId]);
  if (!marca) return null;
  const ya = await db.one('SELECT id, nombre FROM motor_modelos WHERE marca_id = $1 AND lower(nombre) = lower($2)', [marcaId, n]);
  if (ya) {
    await db.query('UPDATE motor_modelos SET activo = TRUE WHERE id = $1', [ya.id]);
    return { id: ya.id, nombre: ya.nombre, nueva: false };
  }
  const r = await db.one(`INSERT INTO motor_modelos (marca_id, nombre, orden)
    VALUES ($1, $2, (SELECT COALESCE(max(orden),0)+1 FROM motor_modelos WHERE marca_id = $1)) RETURNING id, nombre`, [marcaId, n]);
  return { id: r.id, nombre: r.nombre, nueva: true };
}

// Tipos de cambio (Ajustes) y conversión a soles para las referencias de precio
async function tiposCambio() {
  const filas = await db.many(`SELECT clave, valor FROM ajustes WHERE clave IN ('tc_pen_usd', 'tc_clp_usd', 'tc_usd_gbp', 'tc_usd_eur')`);
  const v = Object.fromEntries(filas.map((f) => [f.clave, Number(f.valor)]));
  return { tc_pen_usd: v.tc_pen_usd || 3.38, tc_clp_usd: v.tc_clp_usd || 900, tc_usd_gbp: v.tc_usd_gbp || 1.34, tc_usd_eur: v.tc_usd_eur || 1.09 };
}
// Costo de las piezas de cada servicio de cada despiece, puesto en Perú (proveedor más barato × S/ por US$ × factor).
// Clave "despiece:tipo" → la primera versión de ese tipo (Overhaul antes que Overhaul v2).
async function costosServicios() {
  const [tc, par] = await Promise.all([tiposCambio(), require('./repuestos').parametrosPrecio()]);
  const factor = par.factor;
  // Costo en US$ ya puesto en Lima: el proveedor más barato después de su factor (EMC o Black Bearing)
  const filas = await db.many(`
    SELECT s.despiece_id, s.tipo, s.nombre, s.orden, s.id,
           sum(COALESCE(sp.cantidad, (SELECT max(p.cantidad) FROM despiece_piezas p WHERE p.despiece_id = s.despiece_id AND p.repuesto_id = sp.repuesto_id), 1)
               * COALESCE((SELECT min(rp.precio_usd * CASE WHEN rp.proveedor ~* 'black\\s*bearing' THEN $2::float ELSE $1::float END)
                             FROM repuesto_precios rp WHERE rp.repuesto_id = sp.repuesto_id), 0))::float AS usd,
           count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM repuesto_precios rp WHERE rp.repuesto_id = sp.repuesto_id))::int AS sin_precio,
           count(*)::int AS n
      FROM despiece_servicios s JOIN despiece_servicio_piezas sp ON sp.servicio_id = s.id
     GROUP BY s.despiece_id, s.tipo, s.nombre, s.orden, s.id
     ORDER BY s.despiece_id, s.orden, s.id`, [par.factor, par.factorBB]);
  const mapa = new Map();
  for (const f of filas) {
    const k = `${f.despiece_id}:${f.tipo}`;
    if (!mapa.has(k)) mapa.set(k, { servicio: f.nombre, n: f.n, sinPrecio: f.sin_precio, piezas: Math.round(f.usd * tc.tc_pen_usd) });
  }
  return { mapa, factor, factorBB: par.factorBB, tc };
}

// Horas que justifican un precio: (precio − piezas puestas en Perú) ÷ tarifa, a cuartos de hora
function horasQueJustifican(precio, costoPiezas, tarifa) {
  if (precio === null || precio === undefined || !tarifa) return null;
  return Math.max(0, Math.round(((Number(precio) - (costoPiezas || 0)) / tarifa) * 4) / 4);
}

function enSoles(precio, moneda, tc) {
  const p = Number(precio) || 0;
  const usd = { PEN: null, USD: p, CLP: p / tc.tc_clp_usd, GBP: p * tc.tc_usd_gbp, EUR: p * tc.tc_usd_eur }[moneda];
  return moneda === 'PEN' ? p : Math.round((usd || 0) * tc.tc_pen_usd);
}

module.exports = { tiposCambio, enSoles, costosServicios, horasQueJustifican, crearMarca, crearModelo, normalizarSerial, porSerial, asignarPropietario, registrarOEncontrar, marcasConModelos, mesesRecordatorio, PERFILES };
