// Lógica de datos de las órdenes de servicio (compartida por rutas internas y públicas)
const db = require('./db');
const h = require('./helpers');
const config = require('./config');
const stock = require('./stock');

const SELECT_ORDEN = `
  SELECT o.*,
         c.nombre AS cliente_nombre, c.telefono AS cliente_telefono, c.email AS cliente_email,
         c.documento AS cliente_documento,
         e.tipo AS equipo_tipo, e.marca AS equipo_marca, e.modelo AS equipo_modelo,
         e.serial AS equipo_serial, e.color AS equipo_color, e.detalles AS equipo_detalles,
         e.placa AS equipo_placa, e.anio AS equipo_anio,
         m.nombre AS mecanico_nombre,
         vr.nombre AS ventas_registrado_por_nombre
  FROM ordenes o
  JOIN clientes c ON c.id = o.cliente_id
  JOIN equipos e ON e.id = o.equipo_id
  LEFT JOIN usuarios m ON m.id = o.mecanico_id
  LEFT JOIN usuarios vr ON vr.id = o.ventas_registrado_por`;

function calcularTotales(o, servicios, repuestos) {
  const subServicios = servicios.reduce((s, x) => s + x.cantidad * x.precio_unit, 0);
  const subRepuestos = repuestos.reduce((s, x) => s + x.cantidad * x.precio_unit, 0);
  const total = Math.max(0, subServicios + subRepuestos - (o.descuento || 0));
  return {
    servicios: subServicios,
    repuestos: subRepuestos,
    descuento: o.descuento || 0,
    total,
    anticipo: o.anticipo || 0,
    saldo: total - (o.anticipo || 0),
  };
}

async function cargarDetalle(o) {
  const [servicios, repuestos, notas, fotos] = await Promise.all([
    db.many(`SELECT * FROM orden_servicios WHERE orden_id = $1
             ORDER BY array_position(ARRAY['diagnostico','preventivo','reparacion','adicional'], categoria), id`, [o.id]),
    db.many('SELECT * FROM orden_repuestos WHERE orden_id = $1 ORDER BY id', [o.id]),
    db.many(`SELECT n.*, u.nombre AS usuario_nombre FROM orden_notas n
             LEFT JOIN usuarios u ON u.id = n.usuario_id
             WHERE n.orden_id = $1 ORDER BY n.creado_en DESC, n.id DESC`, [o.id]),
    db.many(`SELECT id, ancho, alto, etapa, descripcion, anotaciones, visible_cliente, creado_en
             FROM orden_fotos WHERE orden_id = $1
             ORDER BY array_position(ARRAY['ingreso','diagnostico','proceso','entrega'], etapa), id`, [o.id]),
  ]);
  o.fotos = fotos;
  o.servicios = servicios;
  o.repuestos = repuestos;
  o.notas = notas;
  o.totales = calcularTotales(o, servicios, repuestos);
  o.numero = h.numeroOrden(o.id);
  o.equipo = { tipo: o.equipo_tipo, marca: o.equipo_marca, modelo: o.equipo_modelo, placa: o.equipo_placa, anio: o.equipo_anio };
  o.horasTotal = servicios.reduce((t, x) => t + (x.horas || 0), 0);
  return o;
}

async function obtener(id) {
  const o = await db.one(`${SELECT_ORDEN} WHERE o.id = $1`, [id]);
  return o ? cargarDetalle(o) : null;
}

async function obtenerPorToken(token) {
  const o = await db.one(`${SELECT_ORDEN} WHERE o.token = $1`, [token]);
  return o ? cargarDetalle(o) : null;
}

async function nota(ordenId, usuarioId, texto, { tipo = 'nota', visible = false, client = db } = {}) {
  await client.query(
    'INSERT INTO orden_notas (orden_id, usuario_id, tipo, texto, visible_cliente) VALUES ($1,$2,$3,$4,$5)',
    [ordenId, usuarioId, tipo, texto, visible]
  );
}

async function tocar(ordenId, client = db) {
  await client.query('UPDATE ordenes SET actualizado_en = now() WHERE id = $1', [ordenId]);
}

// Si cambian los repuestos o la mano de obra después de registrar en ventas,
// el resumen ya no coincide: se desmarca y queda constancia.
async function invalidarRegistroVentas(ordenId, usuarioId) {
  const r = await db.query(
    `UPDATE ordenes SET ventas_registrado_en = NULL, ventas_registrado_por = NULL
     WHERE id = $1 AND ventas_registrado_en IS NOT NULL`, [ordenId]);
  if (r.rowCount) {
    await nota(ordenId, usuarioId,
      'Se modificaron repuestos o mano de obra después de registrar en ventas. Hay que revisar el resumen de nuevo.',
      { tipo: 'sistema' });
  }
}

// Agrega un servicio del catálogo a la orden: su mano de obra (horas × tarifa) y sus repuestos
async function agregarServicioCatalogo(orden, catalogoId, usuarioId) {
  const cat = await db.one('SELECT * FROM catalogo_servicios WHERE id = $1', [catalogoId]);
  if (!cat) return { avisos: ['Ese servicio no existe en el catálogo.'] };
  const tarifa = await config.tarifaPara(orden.equipo_tipo);
  const conHoras = cat.horas !== null;
  const precio = conHoras ? cat.horas * tarifa : (cat.precio || 0);
  const linea = await db.one(
    `INSERT INTO orden_servicios (orden_id, catalogo_id, descripcion, categoria, horas, tarifa_hora, cantidad, precio_unit)
     VALUES ($1,$2,$3,$4,$5,$6,1,$7) RETURNING id`,
    [orden.id, cat.id, cat.nombre, cat.categoria, cat.horas, conHoras ? tarifa : null, precio]);

  const avisos = [];
  const kit = await db.many('SELECT * FROM catalogo_items WHERE servicio_id = $1 ORDER BY id', [cat.id]);
  for (const it of kit) {
    let nombre = it.nombre;
    let precioU = it.precio_ref || 0;
    let origen = 'manual';
    if (it.sku) {
      try {
        const p = await stock.porSku(it.sku);
        if (p) {
          nombre = p.nombre;
          if (p.precio !== null) precioU = p.precio;
          origen = 'stock';
          if (p.stock !== null && p.stock < it.cantidad) avisos.push(`${p.sku}: solo hay ${h.cantidad(p.stock)} en stock.`);
        } else {
          avisos.push(`${it.sku} no se encontró en el stock; se agregó con el precio de referencia.`);
        }
      } catch (e) {
        avisos.push('No se pudo consultar el stock; los repuestos se agregaron con el precio de referencia.');
      }
    }
    await db.query(
      `INSERT INTO orden_repuestos (orden_id, orden_servicio_id, sku, nombre, cantidad, precio_unit, origen, creado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [orden.id, linea.id, it.sku, nombre, it.cantidad, precioU, origen, usuarioId]);
  }
  return { avisos: [...new Set(avisos)], items: kit.length };
}

module.exports = {
  agregarServicioCatalogo, obtener, obtenerPorToken, nota, tocar, invalidarRegistroVentas, calcularTotales, SELECT_ORDEN };
