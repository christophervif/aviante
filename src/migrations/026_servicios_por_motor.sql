/* Servicios de e-bike por motor (06-dic-2026).
   - Catálogo e-bike con 3 paquetes: Mantenimiento, Upgrade y Overhaul. Su precio es el estándar e incluye los repuestos del servicio.
   - Cada modelo puede tener su propio precio para cada paquete (vacío = el estándar del paquete).
   - Precios de referencia por modelo (Racebike Chile, eBike Motor Centre…) en su moneda, con tipos de cambio editables.
   - Los paquetes antiguos (N1/N2/N3, Overhaul estándar, Overhaul + upgrade) se ocultan; cada modelo conserva el precio que tenía.
   - En la orden, las piezas del servicio entran a Repuestos (incluidas a S/ 0 si el paquete incluye repuestos). */

ALTER TABLE catalogo_servicios ADD COLUMN IF NOT EXISTS incluye_repuestos BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE motor_modelos
  ADD COLUMN IF NOT EXISTS precio_mantenimiento NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS precio_upgrade       NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS precio_overhaul      NUMERIC(10,2);

-- En la orden: de qué versión del servicio salieron las piezas, y cada repuesto enlazado a su pieza del catálogo
ALTER TABLE orden_servicios ADD COLUMN IF NOT EXISTS despiece_servicio_id INTEGER REFERENCES despiece_servicios(id) ON DELETE SET NULL;
ALTER TABLE orden_repuestos
  ADD COLUMN IF NOT EXISTS repuesto_id          INTEGER REFERENCES repuestos(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS despiece_servicio_id INTEGER REFERENCES despiece_servicios(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS incluido             BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS motor_modelo_referencias (
  id         SERIAL PRIMARY KEY,
  modelo_id  INTEGER NOT NULL REFERENCES motor_modelos(id) ON DELETE CASCADE,
  servicio   TEXT NOT NULL CHECK (servicio IN ('mantenimiento', 'upgrade', 'overhaul')),
  fuente     TEXT NOT NULL,
  precio     NUMERIC(12,2) NOT NULL,
  moneda     TEXT NOT NULL DEFAULT 'PEN',
  nota       TEXT,
  fecha      DATE NOT NULL DEFAULT CURRENT_DATE
);
CREATE INDEX IF NOT EXISTS motor_modelo_referencias_modelo ON motor_modelo_referencias (modelo_id);

-- Tipos de cambio para mostrar las referencias en soles (editables en Marcas y modelos)
INSERT INTO ajustes (clave, valor) VALUES
  ('tc_pen_usd', '3.38'), ('tc_clp_usd', '900'), ('tc_usd_gbp', '1.34'), ('tc_usd_eur', '1.09')
ON CONFLICT (clave) DO NOTHING;

/* ---------- Paquetes nuevos ---------- */
CREATE TEMP TABLE _viejo ON COMMIT DROP AS
SELECT mo.id AS modelo_id, mo.preventivo_id, pv.precio AS precio_prev, mo.overhaul_id, ov.precio AS precio_ov
  FROM motor_modelos mo
  LEFT JOIN catalogo_servicios pv ON pv.id = mo.preventivo_id
  LEFT JOIN catalogo_servicios ov ON ov.id = mo.overhaul_id;

-- El paquete más usado de cada tipo da el precio estándar y los trabajos del paquete nuevo
CREATE TEMP TABLE _base ON COMMIT DROP AS
SELECT 'mantenimiento'::text AS tipo, (SELECT preventivo_id FROM _viejo WHERE preventivo_id IS NOT NULL GROUP BY 1 ORDER BY count(*) DESC, 1 LIMIT 1) AS id
UNION ALL
SELECT 'overhaul', (SELECT overhaul_id FROM _viejo v JOIN catalogo_servicios c ON c.id = v.overhaul_id
                     WHERE c.nombre NOT ILIKE '%upgrade%' GROUP BY 1 ORDER BY count(*) DESC, 1 LIMIT 1);

INSERT INTO catalogo_servicios (nombre, categoria, tipo, tipo_equipo, precio, descripcion, orden, incluye_repuestos)
SELECT 'Mantenimiento', 'preventivo', 'paquete', 'ebike', (SELECT precio FROM catalogo_servicios WHERE id = (SELECT id FROM _base WHERE tipo = 'mantenimiento')),
       'Piezas del cigüeñal según el motor. El precio de cada motor se ajusta en Marcas y modelos. 2–3 días hábiles.', 2, TRUE
 WHERE NOT EXISTS (SELECT 1 FROM catalogo_servicios WHERE tipo = 'paquete' AND nombre = 'Mantenimiento');

INSERT INTO catalogo_servicios (nombre, categoria, tipo, tipo_equipo, precio, descripcion, orden, incluye_repuestos)
SELECT 'Overhaul', 'reparacion', 'paquete', 'ebike', (SELECT precio FROM catalogo_servicios WHERE id = (SELECT id FROM _base WHERE tipo = 'overhaul')),
       'Todos los rodamientos, retenes, O-rings y circlips según el motor (en Brose y Bosch Gen4 incluye el upgrade). El precio de cada motor se ajusta en Marcas y modelos. 5–7 días hábiles.', 6, TRUE
 WHERE NOT EXISTS (SELECT 1 FROM catalogo_servicios WHERE tipo = 'paquete' AND nombre = 'Overhaul');

UPDATE catalogo_servicios SET tipo_equipo = 'ebike', incluye_repuestos = TRUE, orden = 4
 WHERE tipo = 'paquete' AND nombre = 'Upgrade';

-- Trabajos: los mismos que tenían los paquetes más usados
INSERT INTO paquete_trabajos (paquete_id, trabajo_id, orden)
SELECT n.id, pt.trabajo_id, pt.orden
  FROM _base b JOIN paquete_trabajos pt ON pt.paquete_id = b.id
  JOIN catalogo_servicios n ON n.tipo = 'paquete' AND n.nombre = CASE b.tipo WHEN 'mantenimiento' THEN 'Mantenimiento' ELSE 'Overhaul' END
 WHERE NOT EXISTS (SELECT 1 FROM paquete_trabajos x WHERE x.paquete_id = n.id AND x.trabajo_id = pt.trabajo_id);

/* ---------- Cada modelo pasa a los paquetes nuevos, con su precio de siempre ---------- */
UPDATE motor_modelos mo SET
  preventivo_id = (SELECT id FROM catalogo_servicios WHERE tipo = 'paquete' AND nombre = 'Mantenimiento' LIMIT 1),
  precio_mantenimiento = CASE WHEN v.precio_prev IS DISTINCT FROM (SELECT precio FROM catalogo_servicios WHERE tipo = 'paquete' AND nombre = 'Mantenimiento' LIMIT 1)
                              THEN v.precio_prev END
  FROM _viejo v
 WHERE v.modelo_id = mo.id AND v.preventivo_id IS NOT NULL;

UPDATE motor_modelos mo SET
  overhaul_id = (SELECT id FROM catalogo_servicios WHERE tipo = 'paquete' AND nombre = 'Overhaul' LIMIT 1),
  precio_overhaul = CASE WHEN v.precio_ov IS DISTINCT FROM (SELECT precio FROM catalogo_servicios WHERE tipo = 'paquete' AND nombre = 'Overhaul' LIMIT 1)
                         THEN v.precio_ov END
  FROM _viejo v
 WHERE v.modelo_id = mo.id AND v.overhaul_id IS NOT NULL;

-- Modelos con despiece que aún no tenían paquete: reciben los servicios que su despiece tiene (precio estándar)
UPDATE motor_modelos mo SET preventivo_id = (SELECT id FROM catalogo_servicios WHERE tipo = 'paquete' AND nombre = 'Mantenimiento' LIMIT 1)
 WHERE mo.preventivo_id IS NULL AND mo.despiece_id IS NOT NULL
   AND EXISTS (SELECT 1 FROM despiece_servicios s WHERE s.despiece_id = mo.despiece_id AND s.tipo = 'mantenimiento');
UPDATE motor_modelos mo SET overhaul_id = (SELECT id FROM catalogo_servicios WHERE tipo = 'paquete' AND nombre = 'Overhaul' LIMIT 1)
 WHERE mo.overhaul_id IS NULL AND mo.despiece_id IS NOT NULL
   AND EXISTS (SELECT 1 FROM despiece_servicios s WHERE s.despiece_id = mo.despiece_id AND s.tipo = 'overhaul');

-- Esos modelos nuevos toman el precio (y el upgrade) de otro modelo con el mismo despiece, por ejemplo Specialized 1.2 de Brose Drive C
UPDATE motor_modelos mo SET precio_mantenimiento = s.precio_mantenimiento
  FROM (SELECT DISTINCT ON (m.despiece_id) m.despiece_id, m.precio_mantenimiento
          FROM motor_modelos m JOIN _viejo v ON v.modelo_id = m.id
         WHERE v.preventivo_id IS NOT NULL AND m.despiece_id IS NOT NULL ORDER BY m.despiece_id, m.id) s
 WHERE s.despiece_id = mo.despiece_id AND mo.preventivo_id IS NOT NULL AND mo.precio_mantenimiento IS NULL
   AND mo.id IN (SELECT modelo_id FROM _viejo WHERE preventivo_id IS NULL);
UPDATE motor_modelos mo SET precio_overhaul = COALESCE(mo.precio_overhaul, s.precio_overhaul),
                            upgrade_id = COALESCE(mo.upgrade_id, s.upgrade_id), precio_upgrade = COALESCE(mo.precio_upgrade, s.precio_upgrade)
  FROM (SELECT DISTINCT ON (m.despiece_id) m.despiece_id, m.precio_overhaul, m.upgrade_id, m.precio_upgrade
          FROM motor_modelos m JOIN _viejo v ON v.modelo_id = m.id
         WHERE v.overhaul_id IS NOT NULL AND m.despiece_id IS NOT NULL ORDER BY m.despiece_id, m.id) s
 WHERE s.despiece_id = mo.despiece_id AND mo.overhaul_id IS NOT NULL
   AND mo.id IN (SELECT modelo_id FROM _viejo WHERE overhaul_id IS NULL);

-- Los paquetes antiguos quedan ocultos (no se borran: las órdenes anteriores los siguen nombrando)
UPDATE catalogo_servicios SET activo = FALSE
 WHERE tipo = 'paquete' AND nombre NOT IN ('Mantenimiento', 'Overhaul', 'Upgrade')
   AND (id IN (SELECT preventivo_id FROM _viejo) OR id IN (SELECT overhaul_id FROM _viejo));

/* ---------- Referencias de precio por modelo ---------- */
CREATE TEMP TABLE _ref (marca TEXT, patron TEXT, servicio TEXT, fuente TEXT, precio NUMERIC, moneda TEXT, nota TEXT) ON COMMIT DROP;
INSERT INTO _ref VALUES
  -- Racebike Chile (CLP, precio cerrado con repuestos)
  ('Bosch', '^gen ?2', 'mantenimiento', 'Racebike Chile', 289990, 'CLP', 'Cambia rodamientos del eje de pedales y de apoyo'),
  ('Bosch', '^gen ?3', 'mantenimiento', 'Racebike Chile', 289990, 'CLP', 'Cambia rodamientos del eje de pedales y de apoyo'),
  ('Bosch', '^gen ?4', 'mantenimiento', 'Racebike Chile', 289990, 'CLP', 'Cambia rodamientos del eje de pedales y de apoyo'),
  ('Bosch', '^gen ?5', 'mantenimiento', 'Racebike Chile', 289990, 'CLP', NULL),
  ('Bosch', '^sx', 'mantenimiento', 'Racebike Chile', 289990, 'CLP', NULL),
  ('Shimano', '.', 'mantenimiento', 'Racebike Chile', 289990, 'CLP', 'Cambia rodamientos del eje de pedales y de apoyo'),
  ('Shimano', 'e8000', 'overhaul', 'Racebike Chile', 289990, 'CLP', '«Re Build»: rodamientos del eje de pedales (2) e inducido (2)'),
  ('Brose', '^drive (c|t|s)', 'mantenimiento', 'Racebike Chile', 189990, 'CLP', '3 rodamientos, sin embragues ni correa'),
  ('Brose', '^drive (c|t|s)', 'overhaul', 'Racebike Chile', 429990, 'CLP', '4 rodamientos, 2 embragues metálicos, kit de correa y sellos'),
  ('Specialized', '^(1\.2|1\.3|2\.1|2\.2)', 'mantenimiento', 'Racebike Chile', 189990, 'CLP', 'Brose: 3 rodamientos, sin embragues ni correa'),
  ('Specialized', '^(1\.2|1\.3|2\.1|2\.2)', 'overhaul', 'Racebike Chile', 429990, 'CLP', 'Brose: 4 rodamientos, 2 embragues, correa y sellos'),
  ('Specialized', '^3\.1', 'mantenimiento', 'Racebike Chile', 289990, 'CLP', 'Brose Gen4: rodamientos y embrague metálico (upgrade)'),
  ('Specialized', 'sl ?1\.1', 'mantenimiento', 'Racebike Chile', 298990, 'CLP', '2 rodamientos y embrague principal'),
  ('Mahle', '.', 'mantenimiento', 'Racebike Chile', 298990, 'CLP', 'Mahle 1.1: 2 rodamientos y embrague principal'),
  ('Yamaha', '.', 'mantenimiento', 'Racebike Chile', 269990, 'CLP', '2 rodamientos del eje principal'),
  ('Giant', '.', 'mantenimiento', 'Racebike Chile', 269990, 'CLP', 'Serie Yamaha PW / SyncDrive'),
  ('Bafang', '.', 'mantenimiento', 'Racebike Chile', 249990, 'CLP', NULL),
  ('Polini', '.', 'mantenimiento', 'Racebike Chile', 298990, 'CLP', NULL),
  ('Sachs', '.', 'mantenimiento', 'Racebike Chile', 319990, 'CLP', 'Incluye rodamiento exterior lado corona'),
  ('DJI', '.', 'mantenimiento', 'Racebike Chile', 349990, 'CLP', 'Incluye rodamiento exterior lado corona'),
  -- eBike Motor Centre (GBP con IVA británico, overhaul completo con repuestos)
  ('Bosch', '^gen ?2', 'overhaul', 'eBike Motor Centre', 315.00, 'GBP', 'Con IVA del Reino Unido'),
  ('Bosch', '^gen ?3', 'overhaul', 'eBike Motor Centre', 267.00, 'GBP', 'Con IVA del Reino Unido'),
  ('Bosch', '^gen ?4', 'overhaul', 'eBike Motor Centre', 405.00, 'GBP', 'Incluye el upgrade. Con IVA del Reino Unido'),
  ('Bosch', '^gen ?4', 'upgrade', 'eBike Motor Centre', 198.87, 'GBP', 'Motor en buen estado; lo demás se cotiza aparte'),
  ('Brose', '^drive (c|t|s)( alu)?$', 'overhaul', 'eBike Motor Centre', 409.55, 'GBP', 'Incluye el upgrade. Con IVA del Reino Unido'),
  ('Brose', '^drive (c|t|s)( alu)?$', 'upgrade', 'eBike Motor Centre', 191.55, 'GBP', 'Correa, embragues reforzados y sellos'),
  ('Brose', 's ?mag', 'overhaul', 'eBike Motor Centre', 409.55, 'GBP', 'Incluye el upgrade. Con IVA del Reino Unido'),
  ('Brose', 's ?mag', 'upgrade', 'eBike Motor Centre', 215.77, 'GBP', '£122.98 si ya tiene la correa nueva'),
  ('Specialized', '^(1\.2|1\.3)', 'overhaul', 'eBike Motor Centre', 409.55, 'GBP', 'Brose: incluye el upgrade'),
  ('Specialized', '^(2\.1|2\.2)', 'overhaul', 'eBike Motor Centre', 409.55, 'GBP', 'Brose S Mag: incluye el upgrade'),
  ('Specialized', 'sl ?1\.1', 'overhaul', 'eBike Motor Centre', 325.00, 'GBP', 'Mahle 1.1. Con IVA del Reino Unido'),
  ('Yamaha', '^pw(-se|-st|-te|-ce|-x|-x2)?$', 'overhaul', 'eBike Motor Centre', 285.95, 'GBP', 'Con IVA del Reino Unido'),
  ('Yamaha', '^pw-x3', 'overhaul', 'eBike Motor Centre', 324.95, 'GBP', 'Con IVA del Reino Unido'),
  ('Giant', '.', 'overhaul', 'eBike Motor Centre', 285.95, 'GBP', 'Serie Yamaha PW'),
  ('Impulse', '^2', 'overhaul', 'eBike Motor Centre', 275.97, 'GBP', 'Con IVA del Reino Unido'),
  ('Impulse', 'evo', 'overhaul', 'eBike Motor Centre', 295.62, 'GBP', 'Con IVA del Reino Unido');

INSERT INTO motor_modelo_referencias (modelo_id, servicio, fuente, precio, moneda, nota, fecha)
SELECT mo.id, r.servicio, r.fuente, r.precio, r.moneda, r.nota, DATE '2026-12-06'
  FROM _ref r
  JOIN motor_marcas ma ON lower(ma.nombre) = lower(r.marca)
  JOIN motor_modelos mo ON mo.marca_id = ma.id AND lower(mo.nombre) ~ r.patron
 WHERE NOT EXISTS (SELECT 1 FROM motor_modelo_referencias x WHERE x.modelo_id = mo.id AND x.servicio = r.servicio AND x.fuente = r.fuente);

/* ---------- Piezas que se habían marcado en "Piezas del motor" (sección que desaparece) ---------- */
-- En órdenes abiertas pasan a Repuestos si aún no estaban cargadas; el precio se toma de Kuranko al abrir la orden
INSERT INTO orden_repuestos (orden_id, nombre, cantidad, precio_unit, origen, repuesto_id)
SELECT opm.orden_id, r.nombre, opm.cantidad,
       COALESCE(round((SELECT min(rp.precio_usd) FROM repuesto_precios rp WHERE rp.repuesto_id = r.id) * 3.38, 2), 0), 'manual', r.id
  FROM orden_piezas_motor opm
  JOIN ordenes o ON o.id = opm.orden_id
  JOIN repuestos r ON r.id = opm.repuesto_id
 WHERE o.estado IN ('recibido', 'diagnostico', 'esperando_aprobacion', 'esperando_repuestos', 'en_reparacion', 'listo')
   AND NOT EXISTS (
     SELECT 1 FROM orden_repuestos x JOIN repuesto_codigos c ON c.repuesto_id = r.id
      WHERE x.orden_id = o.id AND x.sku IS NOT NULL
        AND upper(regexp_replace(x.sku, '[^A-Za-z0-9]', '', 'g')) LIKE '%' || upper(regexp_replace(c.codigo, '[^A-Za-z0-9]', '', 'g')) || '%');
