/* Tareas estándar (06-dic-2026). Cada tarea tiene UNA duración, igual en todos los paquetes; lo que diferencia a un
   motor de otro son las tareas que lleva su paquete (más tareas = más horas), no tareas más largas.
   - Se quitan las horas propias por paquete (paquete_trabajos.horas).
   - Se crean tareas de motor de e-bike con duración estándar y se arma cada paquete (Mantenimiento, Upgrade, Overhaul…)
     con las que corresponden a sus repuestos (correa, ruedas libres, bujes, empaques…), hasta llegar a las horas
     que justifican su precio: (precio − repuestos puestos en Perú) ÷ tarifa.
   - Si falta tiempo para llegar, se agregan tareas "Tiempo adicional · …" bien visibles, para que Christopher las
     reemplace por tareas reales o ajuste el precio. Las tareas anteriores siguen en el catálogo (las usan los paquetes ocultos). */

UPDATE paquete_trabajos SET horas = NULL WHERE horas IS NOT NULL;

CREATE TEMP TABLE _t (clave TEXT PRIMARY KEY, nombre TEXT, horas NUMERIC, categoria TEXT, id INT) ON COMMIT DROP;
INSERT INTO _t (clave, nombre, horas, categoria) VALUES
  ('desmontaje',   'Desmontaje del motor de la bicicleta', 0.50, 'preventivo'),
  ('apertura',     'Apertura del motor y limpieza interna', 0.50, 'preventivo'),
  ('cierre',       'Cierre del motor, montaje y prueba final', 0.50, 'preventivo'),
  ('rod_cig',      'Cambio de rodamientos del cigüeñal', 0.50, 'preventivo'),
  ('sellos_cig',   'Cambio de retenes y O-rings del cigüeñal', 0.25, 'preventivo'),
  ('lubricacion',  'Lubricación de engranajes y embrague', 0.25, 'preventivo'),
  ('diag',         'Lectura de errores y actualización de firmware', 0.25, 'preventivo'),
  ('revision',     'Revisión de engranajes y piezas de desgaste', 0.25, 'preventivo'),
  ('informe',      'Informe técnico de entrega', 0.25, 'preventivo'),
  ('rod_trans',    'Cambio de rodamientos de la transmisión', 0.75, 'reparacion'),
  ('agujas',       'Cambio de rodamientos de agujas', 0.25, 'reparacion'),
  ('rueda_libre',  'Cambio de ruedas libres (embragues)', 0.50, 'reparacion'),
  ('sellos',       'Cambio de retenes, O-rings y circlips', 0.25, 'reparacion'),
  ('correa',       'Cambio de correa de transmisión', 0.50, 'reparacion'),
  ('bujes',        'Cambio de bujes y retén del tubo de torque', 0.50, 'reparacion'),
  ('empaques',     'Cambio de empaques y sellado de tapas', 0.25, 'reparacion'),
  ('refuerzo',     'Instalación de piezas reforzadas y sellado (upgrade)', 0.50, 'reparacion'),
  ('electronica',  'Revisión de electrónica y conectores', 0.25, 'reparacion'),
  ('extra_100',    'Tiempo adicional · 1 h (reemplazar por tarea real)', 1.00, 'reparacion'),
  ('extra_050',    'Tiempo adicional · 0.5 h (reemplazar por tarea real)', 0.50, 'reparacion'),
  ('extra_025',    'Tiempo adicional · 0.25 h (reemplazar por tarea real)', 0.25, 'reparacion');

-- Crear las tareas que falten (si ya existe una con el mismo nombre, se usa esa con su duración)
INSERT INTO catalogo_servicios (nombre, categoria, tipo, horas, orden)
SELECT t.nombre, t.categoria, 'trabajo', t.horas, 500 + row_number() OVER ()
  FROM _t t
 WHERE NOT EXISTS (SELECT 1 FROM catalogo_servicios c WHERE c.tipo = 'trabajo' AND c.nombre = t.nombre);
UPDATE _t SET id = c.id, horas = COALESCE(c.horas, _t.horas)
  FROM catalogo_servicios c WHERE c.tipo = 'trabajo' AND c.nombre = _t.nombre;

-- Orden en que se prueban las tareas de cada servicio (obligatoria = siempre va)
CREATE TEMP TABLE _plan (tipo TEXT, pos INT, clave TEXT, obligatoria BOOLEAN, cond TEXT) ON COMMIT DROP;
INSERT INTO _plan VALUES
  ('mantenimiento', 1, 'desmontaje', TRUE, NULL), ('mantenimiento', 2, 'apertura', TRUE, NULL),
  ('mantenimiento', 3, 'rod_cig', TRUE, NULL), ('mantenimiento', 4, 'cierre', TRUE, NULL),
  ('mantenimiento', 5, 'sellos_cig', FALSE, 'sellos'), ('mantenimiento', 6, 'lubricacion', FALSE, NULL),
  ('mantenimiento', 7, 'informe', FALSE, NULL), ('mantenimiento', 8, 'diag', FALSE, NULL),
  ('mantenimiento', 9, 'revision', FALSE, NULL),
  ('upgrade', 1, 'desmontaje', TRUE, NULL), ('upgrade', 2, 'apertura', TRUE, NULL),
  ('upgrade', 3, 'refuerzo', TRUE, NULL), ('upgrade', 4, 'cierre', TRUE, NULL),
  ('upgrade', 5, 'correa', FALSE, 'correa'), ('upgrade', 6, 'rueda_libre', FALSE, 'rueda'),
  ('upgrade', 7, 'bujes', FALSE, 'buje'), ('upgrade', 8, 'rod_cig', FALSE, 'cig'),
  ('upgrade', 9, 'sellos_cig', FALSE, 'sellos'), ('upgrade', 10, 'informe', FALSE, NULL),
  ('overhaul', 1, 'desmontaje', TRUE, NULL), ('overhaul', 2, 'apertura', TRUE, NULL),
  ('overhaul', 3, 'rod_cig', TRUE, NULL), ('overhaul', 4, 'cierre', TRUE, NULL),
  ('overhaul', 5, 'rod_trans', FALSE, 'trans'), ('overhaul', 6, 'rueda_libre', FALSE, 'rueda'),
  ('overhaul', 7, 'correa', FALSE, 'correa'), ('overhaul', 8, 'bujes', FALSE, 'buje'),
  ('overhaul', 9, 'agujas', FALSE, 'agujas'), ('overhaul', 10, 'sellos', FALSE, 'sellos'),
  ('overhaul', 11, 'empaques', FALSE, 'empaque'), ('overhaul', 12, 'lubricacion', FALSE, NULL),
  ('overhaul', 13, 'informe', FALSE, NULL), ('overhaul', 14, 'diag', FALSE, NULL),
  ('overhaul', 15, 'electronica', FALSE, NULL), ('overhaul', 16, 'revision', FALSE, NULL);

DO $$
DECLARE
  tarifa NUMERIC := COALESCE((SELECT tarifa_hora FROM tipos_equipo WHERE key = 'ebike'),
                             (SELECT valor::numeric FROM ajustes WHERE clave = 'tarifa_hora'), 270);
  factor NUMERIC := COALESCE((SELECT valor::numeric FROM ajustes WHERE clave = 'factor_repuestos'), 1.3);
  pen    NUMERIC := COALESCE((SELECT valor::numeric FROM ajustes WHERE clave = 'tc_pen_usd'), 3.38);
  p RECORD; pl RECORD;
  v_tipo TEXT; costo NUMERIC; objetivo NUMERIC; suma NUMERIC; pos INT; falta NUMERIC;
  f_cig BOOLEAN; f_trans BOOLEAN; f_rueda BOOLEAN; f_agujas BOOLEAN; f_sellos BOOLEAN; f_correa BOOLEAN; f_buje BOOLEAN; f_empaque BOOLEAN;
  aplica BOOLEAN; t_id INT; t_h NUMERIC; hay_items BOOLEAN;
BEGIN
  IF tarifa IS NULL OR tarifa <= 0 THEN tarifa := 270; END IF;
  FOR p IN
    SELECT c.* FROM catalogo_servicios c
     WHERE c.tipo = 'paquete' AND c.activo AND c.incluye_repuestos AND c.precio IS NOT NULL
       AND (c.nombre ILIKE 'Mantenimiento%' OR c.nombre ILIKE 'Upgrade%' OR c.nombre ILIKE 'Overhaul%')
  LOOP
    v_tipo := CASE WHEN p.nombre ILIKE 'Mantenimiento%' THEN 'mantenimiento' WHEN p.nombre ILIKE 'Upgrade%' THEN 'upgrade' ELSE 'overhaul' END;

    SELECT COALESCE(sum(i.cantidad * COALESCE((SELECT min(rp.precio_usd) FROM repuesto_precios rp WHERE rp.repuesto_id = i.repuesto_id), 0)), 0) * pen * factor,
           count(*) > 0,
           COALESCE(bool_or(r.nombre ~* 'cigüe[ñn]al' AND r.tipo IN ('bolas', 'agujas')), FALSE),
           COALESCE(bool_or(r.tipo = 'bolas' AND r.nombre !~* 'cigüe[ñn]al'), FALSE),
           COALESCE(bool_or(r.tipo = 'rueda_libre'), FALSE),
           COALESCE(bool_or(r.tipo = 'agujas'), FALSE),
           COALESCE(bool_or(r.tipo IN ('reten', 'oring', 'seguro')), FALSE),
           COALESCE(bool_or(r.tipo = 'correa'), FALSE),
           COALESCE(bool_or(r.tipo = 'buje'), FALSE),
           COALESCE(bool_or(r.tipo IN ('empaque', 'arandela')), FALSE)
      INTO costo, hay_items, f_cig, f_trans, f_rueda, f_agujas, f_sellos, f_correa, f_buje, f_empaque
      FROM catalogo_items i LEFT JOIN repuestos r ON r.id = i.repuesto_id
     WHERE i.servicio_id = p.id AND i.repuesto_id IS NOT NULL;
    IF NOT hay_items THEN   -- motor sin lista de repuestos: se supone lo típico
      f_cig := TRUE; f_sellos := TRUE; f_trans := (v_tipo = 'overhaul'); f_rueda := (v_tipo = 'overhaul');
    END IF;

    objetivo := GREATEST(round(((p.precio - costo) / tarifa) * 4) / 4, 0);
    DELETE FROM paquete_trabajos WHERE paquete_id = p.id;
    suma := 0; pos := 0;
    FOR pl IN SELECT x.*, t.id AS tid, t.horas AS th FROM _plan x JOIN _t t ON t.clave = x.clave WHERE x.tipo = v_tipo ORDER BY x.pos LOOP
      aplica := CASE pl.cond WHEN NULL THEN TRUE WHEN 'cig' THEN f_cig WHEN 'trans' THEN f_trans WHEN 'rueda' THEN f_rueda
                             WHEN 'agujas' THEN f_agujas WHEN 'sellos' THEN f_sellos WHEN 'correa' THEN f_correa
                             WHEN 'buje' THEN f_buje WHEN 'empaque' THEN f_empaque ELSE TRUE END;
      IF pl.cond IS NULL THEN aplica := TRUE; END IF;
      IF pl.obligatoria OR (aplica AND suma + pl.th <= objetivo + 0.1) THEN
        pos := pos + 1;
        INSERT INTO paquete_trabajos (paquete_id, trabajo_id, orden) VALUES (p.id, pl.tid, pos) ON CONFLICT DO NOTHING;
        suma := suma + pl.th;
      END IF;
    END LOOP;
    -- Lo que falta para llegar a las horas del precio: tareas de "Tiempo adicional"
    falta := objetivo - suma;
    FOR t_id, t_h IN SELECT id, horas FROM _t WHERE clave LIKE 'extra_%' ORDER BY horas DESC LOOP
      IF falta >= t_h - 0.1 THEN
        pos := pos + 1;
        INSERT INTO paquete_trabajos (paquete_id, trabajo_id, orden) VALUES (p.id, t_id, pos) ON CONFLICT DO NOTHING;
        falta := falta - t_h;
      END IF;
    END LOOP;
    -- El cierre y el informe van al final
    UPDATE paquete_trabajos SET orden = orden + 100
     WHERE paquete_id = p.id AND trabajo_id IN (SELECT id FROM _t WHERE clave IN ('cierre', 'informe'));
    UPDATE paquete_trabajos SET orden = orden + 100 WHERE paquete_id = p.id AND trabajo_id = (SELECT id FROM _t WHERE clave = 'informe');
  END LOOP;
END $$;
