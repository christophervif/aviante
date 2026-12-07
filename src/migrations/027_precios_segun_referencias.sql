/* Precios por motor según las referencias (06-dic-2026), redondeados hacia abajo a la decena (nunca por encima de la referencia).
   - Mantenimiento = Racebike Chile.
   - Overhaul = eBike Motor Centre; si EMC no tiene precio para ese motor, Racebike.
   - Upgrade = eBike Motor Centre.
   Se convierte a soles con los tipos de cambio de Ajustes (S/ por US$, CLP por US$, US$ por £, US$ por €).
   Solo cambia los modelos que tienen ese paquete asignado y una referencia; los demás quedan como estaban.
   Todo se puede corregir a mano en Marcas y modelos. */

-- Faltaba la referencia de upgrade en los Specialized con motor Brose
INSERT INTO motor_modelo_referencias (modelo_id, servicio, fuente, precio, moneda, nota, fecha)
SELECT mo.id, 'upgrade', 'eBike Motor Centre', x.precio, 'GBP', x.nota, DATE '2026-12-06'
  FROM motor_modelos mo JOIN motor_marcas ma ON ma.id = mo.marca_id AND lower(ma.nombre) = 'specialized'
  JOIN (VALUES ('^(1\.2|1\.3)', 191.55, 'Brose aluminio: correa, embragues reforzados y sellos'),
               ('^(2\.1|2\.2)', 215.77, 'Brose S Mag: £122.98 si ya tiene la correa nueva')) AS x(patron, precio, nota)
    ON lower(mo.nombre) ~ x.patron
 WHERE NOT EXISTS (SELECT 1 FROM motor_modelo_referencias r WHERE r.modelo_id = mo.id AND r.servicio = 'upgrade' AND r.fuente = 'eBike Motor Centre');

CREATE TEMP TABLE _tc ON COMMIT DROP AS
SELECT COALESCE((SELECT valor::numeric FROM ajustes WHERE clave = 'tc_pen_usd'), 3.38) AS pen,
       COALESCE((SELECT valor::numeric FROM ajustes WHERE clave = 'tc_clp_usd'), 900)  AS clp,
       COALESCE((SELECT valor::numeric FROM ajustes WHERE clave = 'tc_usd_gbp'), 1.34) AS gbp,
       COALESCE((SELECT valor::numeric FROM ajustes WHERE clave = 'tc_usd_eur'), 1.09) AS eur;

CREATE TEMP TABLE _ref_pen ON COMMIT DROP AS
SELECT r.modelo_id, r.servicio, r.fuente,
       floor(CASE r.moneda
               WHEN 'PEN' THEN r.precio
               WHEN 'USD' THEN r.precio * t.pen
               WHEN 'CLP' THEN r.precio / t.clp * t.pen
               WHEN 'GBP' THEN r.precio * t.gbp * t.pen
               WHEN 'EUR' THEN r.precio * t.eur * t.pen
             END / 10) * 10 AS soles
  FROM motor_modelo_referencias r, _tc t;

-- Mantenimiento: Racebike
UPDATE motor_modelos mo SET precio_mantenimiento = x.soles
  FROM (SELECT modelo_id, min(soles) AS soles FROM _ref_pen WHERE servicio = 'mantenimiento' AND fuente = 'Racebike Chile' GROUP BY 1) x
 WHERE x.modelo_id = mo.id AND mo.preventivo_id IS NOT NULL;

-- Overhaul: eBike Motor Centre y, si no hay, Racebike
UPDATE motor_modelos mo SET precio_overhaul = COALESCE(e.soles, rb.soles)
  FROM motor_modelos m2
  LEFT JOIN (SELECT modelo_id, min(soles) AS soles FROM _ref_pen WHERE servicio = 'overhaul' AND fuente = 'eBike Motor Centre' GROUP BY 1) e ON e.modelo_id = m2.id
  LEFT JOIN (SELECT modelo_id, min(soles) AS soles FROM _ref_pen WHERE servicio = 'overhaul' AND fuente = 'Racebike Chile' GROUP BY 1) rb ON rb.modelo_id = m2.id
 WHERE m2.id = mo.id AND mo.overhaul_id IS NOT NULL AND COALESCE(e.soles, rb.soles) IS NOT NULL;

-- Upgrade: eBike Motor Centre
UPDATE motor_modelos mo SET precio_upgrade = x.soles
  FROM (SELECT modelo_id, min(soles) AS soles FROM _ref_pen WHERE servicio = 'upgrade' AND fuente = 'eBike Motor Centre' GROUP BY 1) x
 WHERE x.modelo_id = mo.id AND mo.upgrade_id IS NOT NULL;
