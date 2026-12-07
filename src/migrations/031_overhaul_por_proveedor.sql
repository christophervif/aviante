/* Versiones por proveedor (06-dic-2026), según lo que Christopher confirmó al comparar los kits:
   - Overhaul en dos versiones, "· EMC" y "· Black Bearing", donde los kits no traen lo mismo:
     Bosch Gen3, Bosch Gen4 CX, Brose Drive aluminio, Brose S Mag y Shimano E8000 (Black Bearing: kit cerrado).
   - Mantenimiento Bosch Gen2 en dos versiones: el de EMC trae más piezas que lo que vende Black Bearing.
   - Gen1, Gen2 (overhaul) y Yamaha PW: es lo mismo → un solo paquete (se usa el producto de Kuranko que tenga stock).
   - Motores con kit solo de Black Bearing que faltaban: Shimano E5000 y Giant SyncDrive Core (nuevos), y un
     overhaul Black Bearing para Giant SyncDrive Sport.
   El paquete guarda su proveedor: en la orden se usa primero el producto de Kuranko de ese proveedor y la
   justificación del precio toma el precio de ese proveedor. */

ALTER TABLE catalogo_servicios ADD COLUMN IF NOT EXISTS proveedor TEXT;   -- proveedor preferido de sus repuestos

-- 1) Los que ya tenían versión Black Bearing ("Overhaul v2 · X")
UPDATE catalogo_servicios e SET nombre = e.nombre || ' · EMC', proveedor = 'eBike Motor Centre'
 WHERE e.tipo = 'paquete'
   AND e.nombre IN (SELECT replace(v.nombre, 'Overhaul v2 · ', 'Overhaul · ') FROM catalogo_servicios v WHERE v.tipo = 'paquete' AND v.nombre LIKE 'Overhaul v2 · %');
UPDATE catalogo_servicios SET nombre = replace(nombre, 'Overhaul v2 · ', 'Overhaul · ') || ' · Black Bearing', proveedor = 'Black Bearing', orden = orden + 1
 WHERE tipo = 'paquete' AND nombre LIKE 'Overhaul v2 · %';

-- 2) Kits cerrados de Black Bearing (no venden sus piezas sueltas): se crean como pieza, con su código y precio
CREATE TEMP TABLE _kit (codigo TEXT, nombre TEXT, nota TEXT, precio NUMERIC, pvp NUMERIC, quita TEXT[]) ON COMMIT DROP;
INSERT INTO _kit VALUES
  ('EM-001-SHIM', 'Kit Black Bearing Shimano E8000 (8 rodamientos)', 'Kit cerrado: los 8 rodamientos del motor.', 24.05, 61.66, ARRAY['bolas', 'agujas']),
  ('EM-010-SHIM', 'Kit Black Bearing Shimano E5000 (5 rodamientos)', 'Kit cerrado: 5 rodamientos.', 15.31, 39.25, NULL),
  ('EM-001-GIANT', 'Kit Black Bearing Giant SyncDrive Core (5 rodamientos y 3 retenes)', 'Kit cerrado: 5 rodamientos y 3 juntas.', 42.22, 108.25, NULL),
  ('EM-010-GIANT', 'Kit Black Bearing Giant SyncDrive Sport', 'Kit cerrado: Black Bearing no publica su contenido (base Yamaha PW-SE).', 46.77, 119.92, NULL);

INSERT INTO repuestos (nombre, tipo, estado, nota, fuentes)
SELECT k.nombre, 'otro', 'coinciden', k.nota, 'Lista Black Bearing enero 2026'
  FROM _kit k
 WHERE NOT EXISTS (SELECT 1 FROM repuesto_codigos c WHERE upper(c.codigo) = k.codigo AND c.fuente = 'Black Bearing');
INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, orden)
SELECT r.id, 'Black Bearing', k.codigo, 1 FROM _kit k JOIN repuestos r ON r.nombre = k.nombre
 WHERE NOT EXISTS (SELECT 1 FROM repuesto_codigos c WHERE upper(c.codigo) = k.codigo AND c.fuente = 'Black Bearing');
INSERT INTO repuesto_precios (repuesto_id, proveedor, codigo, descripcion, precio, moneda, precio_usd, precio_lista, fecha, nota)
SELECT c.repuesto_id, 'Black Bearing', k.codigo, k.nombre, k.precio, 'EUR',
       round(k.precio * COALESCE((SELECT valor::numeric FROM ajustes WHERE clave = 'tc_usd_eur'), 1.09), 2), k.pvp, DATE '2026-01-01', 'B2B (costo) · PVP = RRP sin IVA'
  FROM _kit k JOIN repuesto_codigos c ON upper(c.codigo) = k.codigo AND c.fuente = 'Black Bearing'
 WHERE NOT EXISTS (SELECT 1 FROM repuesto_precios p WHERE p.repuesto_id = c.repuesto_id AND p.proveedor = 'Black Bearing');

DO $$
DECLARE
  o RECORD; nuevo INT; kit_id INT; base_ov INT; base_mant INT; marca INT; modelo INT; m RECORD;
BEGIN
  -- 3) Shimano E8000: copia Black Bearing con el kit cerrado en lugar de los rodamientos
  SELECT * INTO o FROM catalogo_servicios WHERE tipo = 'paquete' AND nombre = 'Overhaul · Shimano E8000' ORDER BY id LIMIT 1;
  IF o.id IS NOT NULL THEN
    INSERT INTO catalogo_servicios (nombre, categoria, tipo, tipo_equipo, precio, descripcion, orden, activo, incluye_repuestos, proveedor)
    VALUES (o.nombre || ' · Black Bearing', o.categoria, 'paquete', o.tipo_equipo, o.precio, 'Repuestos de Black Bearing (kit EM-001-SHIM) y los retenes de EMC.',
            o.orden + 1, o.activo, o.incluye_repuestos, 'Black Bearing') RETURNING id INTO nuevo;
    INSERT INTO paquete_trabajos (paquete_id, trabajo_id, orden, horas) SELECT nuevo, trabajo_id, orden, horas FROM paquete_trabajos WHERE paquete_id = o.id;
    INSERT INTO catalogo_items (servicio_id, sku, nombre, cantidad, precio_ref, repuesto_id)
    SELECT nuevo, i.sku, i.nombre, i.cantidad, i.precio_ref, i.repuesto_id FROM catalogo_items i LEFT JOIN repuestos r ON r.id = i.repuesto_id
     WHERE i.servicio_id = o.id AND COALESCE(r.tipo, '') NOT IN ('bolas', 'agujas') ORDER BY i.id;
    SELECT repuesto_id INTO kit_id FROM repuesto_codigos WHERE upper(codigo) = 'EM-001-SHIM' AND fuente = 'Black Bearing' LIMIT 1;
    INSERT INTO catalogo_items (servicio_id, nombre, cantidad, repuesto_id) SELECT nuevo, r.nombre || ' (EM-001-SHIM)', 1, r.id FROM repuestos r WHERE r.id = kit_id;
    UPDATE catalogo_servicios SET nombre = o.nombre || ' · EMC', proveedor = 'eBike Motor Centre' WHERE id = o.id;
  END IF;

  -- 4) Mantenimiento Bosch Gen2: versión Black Bearing solo con las piezas que vende Black Bearing
  SELECT * INTO o FROM catalogo_servicios WHERE tipo = 'paquete' AND nombre = 'Mantenimiento · Bosch Gen2' ORDER BY id LIMIT 1;
  IF o.id IS NOT NULL THEN
    INSERT INTO catalogo_servicios (nombre, categoria, tipo, tipo_equipo, precio, descripcion, orden, activo, incluye_repuestos, proveedor)
    VALUES (o.nombre || ' · Black Bearing', o.categoria, 'paquete', o.tipo_equipo, o.precio,
            'Repuestos de Black Bearing: trae menos piezas que el kit PLB00700 de EMC (sin O-rings ni circlips).', o.orden + 1, o.activo, o.incluye_repuestos, 'Black Bearing')
    RETURNING id INTO nuevo;
    INSERT INTO paquete_trabajos (paquete_id, trabajo_id, orden, horas) SELECT nuevo, trabajo_id, orden, horas FROM paquete_trabajos WHERE paquete_id = o.id;
    INSERT INTO catalogo_items (servicio_id, sku, nombre, cantidad, precio_ref, repuesto_id)
    SELECT nuevo, i.sku, i.nombre, i.cantidad, i.precio_ref, i.repuesto_id FROM catalogo_items i
     WHERE i.servicio_id = o.id AND EXISTS (SELECT 1 FROM repuesto_codigos c WHERE c.repuesto_id = i.repuesto_id AND c.fuente = 'Black Bearing') ORDER BY i.id;
    UPDATE catalogo_servicios SET nombre = o.nombre || ' · EMC', proveedor = 'eBike Motor Centre' WHERE id = o.id;
  END IF;

  -- 5) Motores con kit solo de Black Bearing
  SELECT id INTO base_ov FROM catalogo_servicios WHERE tipo = 'paquete' AND nombre = 'Overhaul' ORDER BY id LIMIT 1;
  SELECT id INTO base_mant FROM catalogo_servicios WHERE tipo = 'paquete' AND nombre = 'Mantenimiento' ORDER BY id LIMIT 1;
  FOR m IN SELECT * FROM (VALUES
      ('Shimano', 'E5000', 'EM-010-SHIM', TRUE),
      ('Giant', 'SyncDrive Core', 'EM-001-GIANT', TRUE),
      ('Giant', 'SyncDrive Sport', 'EM-010-GIANT', FALSE)) AS x(marca, modelo, kit, asignar)
  LOOP
    SELECT id INTO marca FROM motor_marcas WHERE lower(nombre) = lower(m.marca);
    IF marca IS NULL THEN
      INSERT INTO motor_marcas (nombre, orden) VALUES (m.marca, (SELECT COALESCE(max(orden), 0) + 1 FROM motor_marcas)) RETURNING id INTO marca;
    END IF;
    SELECT id INTO modelo FROM motor_modelos WHERE marca_id = marca AND lower(nombre) = lower(m.modelo);
    IF modelo IS NULL THEN
      INSERT INTO motor_modelos (marca_id, nombre, orden, preventivo_id)
      VALUES (marca, m.modelo, (SELECT COALESCE(max(orden), 0) + 1 FROM motor_modelos WHERE marca_id = marca),
              COALESCE((SELECT id FROM catalogo_servicios WHERE tipo = 'paquete' AND activo AND nombre LIKE 'Mantenimiento · Shimano EP6%' AND m.marca = 'Shimano' LIMIT 1), base_mant))
      RETURNING id INTO modelo;
    END IF;
    CONTINUE WHEN EXISTS (SELECT 1 FROM catalogo_servicios WHERE tipo = 'paquete' AND nombre = 'Overhaul · ' || m.marca || ' ' || m.modelo || ' · Black Bearing');
    INSERT INTO catalogo_servicios (nombre, categoria, tipo, tipo_equipo, precio, descripcion, orden, incluye_repuestos, proveedor)
    VALUES ('Overhaul · ' || m.marca || ' ' || m.modelo || ' · Black Bearing', 'reparacion', 'paquete', 'ebike',
            (SELECT precio FROM catalogo_servicios WHERE id = base_ov), 'Repuestos de Black Bearing (kit ' || m.kit || '). Precio estándar: ajústalo.', 340, TRUE, 'Black Bearing')
    RETURNING id INTO nuevo;
    INSERT INTO paquete_trabajos (paquete_id, trabajo_id, orden) SELECT nuevo, trabajo_id, orden FROM paquete_trabajos WHERE paquete_id = base_ov;
    SELECT repuesto_id INTO kit_id FROM repuesto_codigos WHERE upper(codigo) = m.kit AND fuente = 'Black Bearing' LIMIT 1;
    INSERT INTO catalogo_items (servicio_id, nombre, cantidad, repuesto_id) SELECT nuevo, r.nombre || ' (' || m.kit || ')', 1, r.id FROM repuestos r WHERE r.id = kit_id;
    IF m.asignar THEN UPDATE motor_modelos SET overhaul_id = nuevo WHERE id = modelo; END IF;
  END LOOP;
END $$;
