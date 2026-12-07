/* Todo en el Catálogo (06-dic-2026): un paquete por servicio y por motor (o grupo de motores), con sus tareas,
   sus horas, sus repuestos y su precio. Si varios motores llevan lo mismo, usan el mismo paquete.
   - Cada servicio que tenía un despiece (Mantenimiento, Upgrade, Overhaul, Overhaul v2) pasa a ser un paquete:
     "Overhaul · Bosch Gen4 CX" con las piezas del servicio y el precio que tenían sus modelos.
   - Las tareas son las mismas del paquete genérico; las horas de cada tarea en ese paquete (paquete_trabajos.horas)
     se ajustan para que el precio quede justificado: piezas × factor (puestas en Perú) + horas × tarifa.
   - Los modelos sin despiece que tenían precio propio reciben un paquete por marca y precio, sin repuestos.
   - Marcas y modelos apunta a los paquetes nuevos; el precio por modelo deja de usarse (queda en el paquete).
   - La lista de servicios dentro del despiece deja de usarse (sus datos no se borran). */

ALTER TABLE paquete_trabajos ADD COLUMN IF NOT EXISTS horas NUMERIC(6,2);           -- horas de la tarea en este paquete (vacío = las del trabajo)
ALTER TABLE catalogo_items ADD COLUMN IF NOT EXISTS repuesto_id INTEGER REFERENCES repuestos(id) ON DELETE SET NULL;

DO $$
DECLARE
  tarifa NUMERIC := COALESCE((SELECT tarifa_hora FROM tipos_equipo WHERE key = 'ebike'),
                             (SELECT valor::numeric FROM ajustes WHERE clave = 'tarifa_hora'), 270);
  factor NUMERIC := COALESCE((SELECT valor::numeric FROM ajustes WHERE clave = 'factor_repuestos'), 1.3);
  pen    NUMERIC := COALESCE((SELECT valor::numeric FROM ajustes WHERE clave = 'tc_pen_usd'), 3.38);
  sv RECORD; g RECORD;
  generico INT; nuevo INT; precio NUMERIC; costo NUMERIC; base NUMERIC; horas NUMERIC; escala NUMERIC;
  etiqueta TEXT; col TEXT; n INT := 0;
BEGIN
  IF tarifa IS NULL OR tarifa <= 0 THEN tarifa := 270; END IF;

  FOR sv IN
    SELECT s.*, d.nombre AS despiece,
           row_number() OVER (PARTITION BY s.despiece_id, s.tipo ORDER BY s.orden, s.id) AS version
      FROM despiece_servicios s JOIN despieces d ON d.id = s.despiece_id
     WHERE EXISTS (SELECT 1 FROM despiece_servicio_piezas p WHERE p.servicio_id = s.id)
     ORDER BY d.nombre, s.orden, s.id
  LOOP
    etiqueta := CASE sv.tipo WHEN 'mantenimiento' THEN 'Mantenimiento' WHEN 'upgrade' THEN 'Upgrade' ELSE 'Overhaul' END;
    col := CASE sv.tipo WHEN 'mantenimiento' THEN 'preventivo_id' WHEN 'upgrade' THEN 'upgrade_id' ELSE 'overhaul_id' END;
    SELECT id INTO generico FROM catalogo_servicios WHERE tipo = 'paquete' AND nombre = etiqueta ORDER BY id LIMIT 1;

    -- Precio: el que más se repite entre los modelos de ese despiece (propio o el estándar del paquete genérico)
    EXECUTE format($q$
      SELECT COALESCE(mo.precio_%s, c.precio) FROM motor_modelos mo JOIN catalogo_servicios c ON c.id = mo.%I
       WHERE mo.despiece_id = $1 GROUP BY 1 ORDER BY count(*) DESC, 1 DESC LIMIT 1$q$, sv.tipo, col)
      INTO precio USING sv.despiece_id;
    IF precio IS NULL THEN precio := (SELECT c.precio FROM catalogo_servicios c WHERE c.id = generico); END IF;

    -- Costo de las piezas puestas en Perú
    SELECT COALESCE(sum(COALESCE(p.cantidad,
                                 (SELECT max(dp.cantidad) FROM despiece_piezas dp WHERE dp.despiece_id = sv.despiece_id AND dp.repuesto_id = p.repuesto_id), 1)
                        * COALESCE((SELECT min(rp.precio_usd) FROM repuesto_precios rp WHERE rp.repuesto_id = p.repuesto_id), 0)), 0) * pen * factor
      INTO costo FROM despiece_servicio_piezas p WHERE p.servicio_id = sv.id;

    INSERT INTO catalogo_servicios (nombre, categoria, tipo, tipo_equipo, precio, descripcion, orden, incluye_repuestos)
    VALUES ((CASE WHEN sv.version = 1 THEN etiqueta ELSE sv.nombre END) || ' · ' || sv.despiece,
            CASE sv.tipo WHEN 'mantenimiento' THEN 'preventivo' ELSE 'reparacion' END, 'paquete', 'ebike', precio,
            COALESCE('Basado en: ' || sv.basado_en || '.', '') || COALESCE(' ' || sv.nota, ''),
            CASE sv.tipo WHEN 'mantenimiento' THEN 100 WHEN 'upgrade' THEN 200 ELSE 300 END + sv.version, TRUE)
    RETURNING id INTO nuevo;
    n := n + 1;

    -- Tareas del genérico, con las horas que justifican el precio
    SELECT COALESCE(sum(COALESCE(pt.horas, t.horas)), 0) INTO base
      FROM paquete_trabajos pt JOIN catalogo_servicios t ON t.id = pt.trabajo_id WHERE pt.paquete_id = generico;
    horas := CASE WHEN precio IS NULL THEN NULL ELSE GREATEST(round(((precio - costo) / tarifa) * 4) / 4, 0) END;
    escala := CASE WHEN horas IS NULL OR base = 0 THEN NULL ELSE horas / base END;
    INSERT INTO paquete_trabajos (paquete_id, trabajo_id, orden, horas)
    SELECT nuevo, pt.trabajo_id, pt.orden,
           CASE WHEN escala IS NULL THEN NULL ELSE round(COALESCE(pt.horas, t.horas) * escala * 20) / 20 END
      FROM paquete_trabajos pt JOIN catalogo_servicios t ON t.id = pt.trabajo_id WHERE pt.paquete_id = generico;

    -- Repuestos del servicio (con su código EMC en el nombre)
    INSERT INTO catalogo_items (servicio_id, sku, nombre, cantidad, precio_ref, repuesto_id)
    SELECT nuevo, NULL,
           r.nombre || COALESCE(' (' || (SELECT c.codigo FROM repuesto_codigos c WHERE c.repuesto_id = r.id AND c.fuente = 'eBike Motor Centre' ORDER BY c.orden, c.id LIMIT 1) || ')', ''),
           COALESCE(p.cantidad, (SELECT max(dp.cantidad) FROM despiece_piezas dp WHERE dp.despiece_id = sv.despiece_id AND dp.repuesto_id = p.repuesto_id), 1),
           NULL, r.id
      FROM despiece_servicio_piezas p JOIN repuestos r ON r.id = p.repuesto_id WHERE p.servicio_id = sv.id
     ORDER BY (SELECT min(dp.orden) FROM despiece_piezas dp WHERE dp.despiece_id = sv.despiece_id AND dp.repuesto_id = p.repuesto_id), r.nombre;

    -- Los modelos de ese despiece pasan al paquete nuevo (la versión alterna queda para agregarla a mano)
    IF sv.version = 1 THEN
      EXECUTE format('UPDATE motor_modelos SET %I = $1, precio_%s = NULL WHERE despiece_id = $2 AND %I IS NOT NULL', col, sv.tipo, col)
        USING nuevo, sv.despiece_id;
    END IF;
  END LOOP;

  -- Modelos sin despiece con precio propio: un paquete por marca, servicio y precio (sin repuestos)
  FOR g IN
    SELECT ma.nombre AS marca, x.tipo, x.precio, x.generico, array_agg(mo.id ORDER BY mo.orden) AS ids, string_agg(mo.nombre, ', ' ORDER BY mo.orden) AS nombres
      FROM motor_modelos mo JOIN motor_marcas ma ON ma.id = mo.marca_id
      CROSS JOIN LATERAL (VALUES ('mantenimiento', mo.precio_mantenimiento, mo.preventivo_id),
                                 ('upgrade', mo.precio_upgrade, mo.upgrade_id),
                                 ('overhaul', mo.precio_overhaul, mo.overhaul_id)) AS x(tipo, precio, generico)
     WHERE x.precio IS NOT NULL AND x.generico IS NOT NULL
     GROUP BY ma.nombre, x.tipo, x.precio, x.generico
  LOOP
    etiqueta := CASE g.tipo WHEN 'mantenimiento' THEN 'Mantenimiento' WHEN 'upgrade' THEN 'Upgrade' ELSE 'Overhaul' END;
    col := CASE g.tipo WHEN 'mantenimiento' THEN 'preventivo_id' WHEN 'upgrade' THEN 'upgrade_id' ELSE 'overhaul_id' END;
    INSERT INTO catalogo_servicios (nombre, categoria, tipo, tipo_equipo, precio, descripcion, orden, incluye_repuestos)
    VALUES (etiqueta || ' · ' || g.marca || ' ' || g.nombres, CASE g.tipo WHEN 'mantenimiento' THEN 'preventivo' ELSE 'reparacion' END,
            'paquete', 'ebike', g.precio, 'Aún sin lista de repuestos (el motor no tiene despiece).',
            CASE g.tipo WHEN 'mantenimiento' THEN 150 WHEN 'upgrade' THEN 250 ELSE 350 END, TRUE)
    RETURNING id INTO nuevo;
    INSERT INTO paquete_trabajos (paquete_id, trabajo_id, orden)
    SELECT nuevo, pt.trabajo_id, pt.orden FROM paquete_trabajos pt WHERE pt.paquete_id = g.generico;
    EXECUTE format('UPDATE motor_modelos SET %I = $1, precio_%s = NULL WHERE id = ANY($2)', col, g.tipo) USING nuevo, g.ids;
    n := n + 1;
  END LOOP;

  RAISE NOTICE 'Paquetes por motor creados: %', n;
END $$;

-- Los paquetes genéricos quedan para motores que aún no tienen el suyo
UPDATE catalogo_servicios SET descripcion = 'Genérico: para motores que aún no tienen su paquete propio. ' || COALESCE(descripcion, ''), orden = orden + 900
 WHERE tipo = 'paquete' AND nombre IN ('Mantenimiento', 'Upgrade', 'Overhaul') AND COALESCE(descripcion, '') NOT LIKE 'Genérico:%';
