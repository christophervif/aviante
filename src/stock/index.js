/*
 * Conector de SOLO LECTURA al inventario del sistema de ventas.
 *
 * Modos (se elige solo según las variables de entorno):
 *   - "db":   STOCK_DATABASE_URL  -> consulta directa a la BD del sistema de ventas
 *             (postgres://... o mysql://...). Siempre dentro de una transacción READ ONLY.
 *   - "api":  STOCK_API_URL (+ STOCK_API_KEY) -> llama a un endpoint HTTP que devuelve productos.
 *   - "demo": sin configuración -> productos de ejemplo para probar.
 *
 * Todos los modos devuelven productos con la forma { sku, nombre, stock, precio }.
 * Este sistema NUNCA escribe en el inventario: los repuestos usados se muestran en el
 * "Resumen para ventas" para que el vendedor los registre en el sistema de ventas.
 */

const demo = require('./demo');

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/;
const LIMITE = 25;

function env(k, def) {
  const v = process.env[k];
  return v === undefined || v === '' ? def : v;
}

function config() {
  const c = {
    modo: env('STOCK_MODO', null),
    url: env('STOCK_DATABASE_URL', null),
    apiUrl: env('STOCK_API_URL', null),
    apiKey: env('STOCK_API_KEY', null),
    apiHeader: env('STOCK_API_HEADER', 'Authorization'),
    apiParam: env('STOCK_API_PARAM_BUSQUEDA', 'q'),
    tabla: env('STOCK_TABLA', 'products'),
    colSku: env('STOCK_COL_SKU', 'sku'),
    colNombre: env('STOCK_COL_NOMBRE', 'name'),
    colStock: env('STOCK_COL_STOCK', 'stock'),
    colPrecio: env('STOCK_COL_PRECIO', 'price'),
    filtro: env('STOCK_FILTRO_SQL', null), // ej: active = true
    ssl: env('STOCK_DATABASE_SSL', 'false') === 'true',
  };
  if (!c.modo) c.modo = c.url ? 'db' : c.apiUrl ? 'api' : 'demo';
  return c;
}

function validarIdent(nombre, valor) {
  if (!IDENT.test(valor)) throw new Error(`${nombre} no es un nombre de tabla/columna válido: "${valor}"`);
}

function normalizar(p) {
  const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
  return {
    sku: p.sku === null || p.sku === undefined ? '' : String(p.sku),
    nombre: String(p.nombre ?? ''),
    stock: num(p.stock),
    precio: num(p.precio),
  };
}

/* ---------- Modo base de datos ---------- */

let pgPool = null;
let myPool = null;

function esMysql(url) {
  return /^mysql:\/\//i.test(url);
}

function quote(ident, mysql) {
  const q = mysql ? '`' : '"';
  return ident.split('.').map((p) => q + p + q).join('.');
}

function construirSql(c, mysql, porSku) {
  for (const [k, v] of [['STOCK_TABLA', c.tabla], ['STOCK_COL_SKU', c.colSku], ['STOCK_COL_NOMBRE', c.colNombre], ['STOCK_COL_STOCK', c.colStock]]) {
    validarIdent(k, v);
  }
  if (c.colPrecio && c.colPrecio !== '-') validarIdent('STOCK_COL_PRECIO', c.colPrecio);

  const sku = quote(c.colSku, mysql);
  const nom = quote(c.colNombre, mysql);
  const stk = quote(c.colStock, mysql);
  const pre = c.colPrecio && c.colPrecio !== '-' ? quote(c.colPrecio, mysql) : 'NULL';
  const tabla = quote(c.tabla, mysql);
  const p1 = mysql ? '?' : '$1';
  const texto = (col) => (mysql ? `CAST(${col} AS CHAR)` : `${col}::text`);
  const like = mysql ? 'LIKE' : 'ILIKE';

  let where = porSku
    ? `${texto(sku)} = ${p1}`
    : `(${texto(nom)} ${like} ${p1} OR ${texto(sku)} ${like} ${p1})`;
  if (c.filtro) where += ` AND (${c.filtro})`;

  // En MySQL el mismo ? se repite, así que se pasa el parámetro dos veces
  return {
    sql: `SELECT ${sku} AS sku, ${nom} AS nombre, ${stk} AS stock, ${pre} AS precio
          FROM ${tabla} WHERE ${where} ORDER BY ${nom} LIMIT ${porSku ? 1 : LIMITE}`,
    repetir: mysql && !porSku ? 2 : 1,
  };
}

async function consultarDb(c, valor, porSku) {
  const mysql = esMysql(c.url);
  const { sql, repetir } = construirSql(c, mysql, porSku);
  const param = porSku ? valor : `%${valor}%`;

  if (mysql) {
    if (!myPool) {
      const mysql2 = require('mysql2/promise');
      myPool = mysql2.createPool({ uri: c.url, connectionLimit: 3, ...(c.ssl ? { ssl: { rejectUnauthorized: false } } : {}) });
    }
    const conn = await myPool.getConnection();
    try {
      await conn.query('START TRANSACTION READ ONLY');
      const [rows] = await conn.query(sql, Array(repetir).fill(param));
      await conn.query('COMMIT');
      return rows;
    } catch (e) {
      await conn.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      conn.release();
    }
  }

  if (!pgPool) {
    const { Pool } = require('pg');
    pgPool = new Pool({ connectionString: c.url, max: 3, ssl: c.ssl ? { rejectUnauthorized: false } : false });
  }
  const client = await pgPool.connect();
  try {
    await client.query('BEGIN READ ONLY');
    const r = await client.query(sql, [param]);
    await client.query('COMMIT');
    return r.rows;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/* ---------- Modo API ---------- */

function leerCampo(obj, ruta) {
  return ruta.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

async function consultarApi(c, valor) {
  const u = new URL(c.apiUrl);
  u.searchParams.set(c.apiParam, valor);
  const headers = { Accept: 'application/json' };
  if (c.apiKey) {
    headers[c.apiHeader] = c.apiHeader.toLowerCase() === 'authorization' && !/\s/.test(c.apiKey)
      ? `Bearer ${c.apiKey}` : c.apiKey;
  }
  const r = await fetch(u, { headers, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`La API de stock respondió ${r.status}`);
  const data = await r.json();
  const lista = Array.isArray(data) ? data
    : data.data || data.items || data.products || data.productos || data.results || [];
  const q = valor.toLowerCase();
  return lista
    .map((p) => ({
      sku: leerCampo(p, c.colSku) ?? p.sku ?? p.codigo,
      nombre: leerCampo(p, c.colNombre) ?? p.nombre ?? p.name,
      stock: leerCampo(p, c.colStock) ?? p.cantidad ?? p.stock,
      precio: c.colPrecio === '-' ? null : leerCampo(p, c.colPrecio) ?? p.precio ?? p.price,
    }))
    // por si la API no filtra por sí sola
    .filter((p) => `${p.sku ?? ''} ${p.nombre ?? ''}`.toLowerCase().includes(q))
    .slice(0, LIMITE);
}

/* ---------- API pública del módulo ---------- */

async function buscar(texto) {
  const q = String(texto || '').trim();
  if (q.length < 2) return [];
  return buscarCon(config(), q);
}

async function buscarCon(c, q) {
  let rows;
  if (c.modo === 'db') rows = await consultarDb(c, q, false);
  else if (c.modo === 'api') rows = await consultarApi(c, q);
  else rows = demo.buscar(q);
  return rows.map(normalizar);
}

async function porSku(sku) {
  const s = String(sku || '').trim();
  if (!s) return null;
  const c = config();
  let rows;
  if (c.modo === 'db') rows = await consultarDb(c, s, true);
  else if (c.modo === 'api') rows = (await consultarApi(c, s)).filter((p) => String(p.sku) === s);
  else rows = demo.buscar(s).filter((p) => p.sku === s);
  return rows[0] ? normalizar(rows[0]) : null;
}

// Para la pantalla de configuración: dice qué modo está activo y si responde
async function diagnostico() {
  const c = config();
  const info = {
    modo: c.modo,
    detalle: c.modo === 'db'
      ? `${esMysql(c.url) ? 'MySQL' : 'PostgreSQL'} · tabla ${c.tabla} (sku: ${c.colSku}, nombre: ${c.colNombre}, stock: ${c.colStock}, precio: ${c.colPrecio})`
      : c.modo === 'api' ? `API ${new URL(c.apiUrl).origin}` : 'Productos de ejemplo (no conectado a tu sistema de ventas)',
    ok: false,
    mensaje: '',
    muestra: [],
  };
  try {
    const t0 = Date.now();
    const prueba = process.env.STOCK_TEXTO_PRUEBA || (c.modo === 'db' ? '' : c.modo === 'api' ? 'a' : 'cadena');
    info.muestra = (await buscarCon(c, prueba)).slice(0, 5);
    info.ok = true;
    info.mensaje = `Responde en ${Date.now() - t0} ms`;
  } catch (e) {
    info.mensaje = e.message;
  }
  return info;
}

module.exports = { buscar, porSku, diagnostico, config, _construirSql: construirSql };
