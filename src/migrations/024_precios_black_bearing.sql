-- 024: precios de Black Bearing (lista pública de enero 2026, en EUR).
-- Precio = columna B2B (lo que paga Aviante), PVP = RRP sin IVA. Cambio: 1 EUR = 1.09 US$.
-- Medidas de Black Bearing: fahrrad-kugellager.at. Los kits y las piezas que no se pudieron asignar sin dudas no se cargan.
CREATE TEMP TABLE _bb (codigo TEXT, emc TEXT, medida TEXT, nota TEXT, descripcion TEXT, precio NUMERIC, pvp NUMERIC) ON COMMIT DROP;
INSERT INTO _bb VALUES
  ('EM-002-BROSE', NULL, NULL, NULL, 'BLACKBEARING - bearing brose rep. 2', 14.5938, 37.42),
  ('EM-003-BROSE', NULL, NULL, NULL, 'BLACKBEARING - bearing brose rep. 3', 16.2162, 41.58),
  ('EM-004-BROSE', NULL, NULL, NULL, 'BLACKBEARING - bearing brose rep. 4', 9.7188, 24.92),
  ('EM-005-BROSE', NULL, NULL, NULL, 'BLACKBEARING - bearing brose rep. 5', 5.4912, 14.08),
  ('EM-007-BROSE', NULL, NULL, NULL, 'BLACKBEARING - free wheel brose rep. 7', 14.5938, 37.42),
  ('EM-008-BROSE', NULL, NULL, NULL, 'BLACKBEARING - free wheel brose - rep. 8', 12.9675, 33.25),
  ('EM-009-BROSE', NULL, NULL, NULL, 'BLACKBEARING - needle bearing brose - rep. 9', 6.4662, 16.58),
  ('EM-005-BOSCH', NULL, NULL, NULL, 'BLACKBEARING - bearing bosch rep. 5 - gen 2', 7.4412, 19.08),
  ('EM-011-BOSCH', NULL, NULL, NULL, 'BLACKBEARING - free wheel bosch rep. 11 - gen 2', 6.4662, 16.58),
  ('EM-012-BOSCH', NULL, NULL, NULL, 'BLACKBEARING - needle bearing bosch rep. 12 - gen 2', 4.1925, 10.75),
  ('EM-019-BOSCH', NULL, NULL, NULL, 'BLACKBEARING - bearing bosch rep. 1 - gen 3', 7.7688, 19.92),
  ('EM-020-BOSCH', NULL, NULL, NULL, 'BLACKBEARING - bearing bosch rep. 2 - gen 3', 8.0925, 20.75),
  ('EM-027-BOSCH', NULL, NULL, NULL, 'BLACKBEARING - needle bearing bosch rep. 1 - gen 4', 6.4662, 16.58),
  ('EM-028-BOSCH', NULL, NULL, NULL, 'BLACKBEARING - needle bearing bosch rep. 2 - gen 4', 6.4662, 16.58),
  ('EM-031-BOSCH', NULL, NULL, NULL, 'BLACKBEARING - bearing bosch rep. 5 - gen 4', 9.7188, 24.92),
  ('EM-033-BOSCH', NULL, NULL, NULL, 'BLACKBEARING - bearing bosch rep. 7 - gen 4', 3.5412, 9.08),
  ('EM-034-BOSCH', NULL, NULL, NULL, 'BLACKBEARING - bearing bosch rep. 8 - gen 4', 3.2175, 8.25),
  ('EM-006-BOSCH', 'PLB00518', '45×58×12', 'Black Bearing lo publica con 12 mm de ancho (el 6809 original mide 7).', 'BLACKBEARING - bearing bosch rep. 6 - gen 2', 10.6938, 27.42),
  ('EM-010-BOSCH', 'PLB00517', '35×42×16', 'Black Bearing lo publica con 16 mm de ancho.', 'BLACKBEARING - free wheel bosch rep. 10 - gen 2', 11.3412, 29.08),
  ('EM-003-BOSCH', 'PLB00523', '12×32×16', 'Black Bearing lo publica con 16 mm de ancho.', 'BLACKBEARING - bearing bosch rep. 3 - gen 2', 2.8938, 7.42),
  ('EM-008-BOSCH', 'PLB00520', '21,2×37×5', 'Black Bearing lo publica con 5 mm de ancho.', 'BLACKBEARING - bearing bosch rep. 8 - gen 2', 7.7688, 19.92),
  ('EM-007-BOSCH', 'PLB00521', '21,2×42×9', 'Black Bearing lo publica con 9 mm de ancho.', 'BLACKBEARING - bearing bosch rep. 7 - gen 2', 7.4412, 19.08),
  ('EM-009-BOSCH', 'PLB00522', '5×16', 'Black Bearing publica 5×16×30: el ancho de 30 parece un error.', 'BLACKBEARING - bearing bosch rep. 9 - gen 2', 2.8938, 7.42),
  ('EM-004-BOSCH', 'PLB00524', '14×20×7', 'Black Bearing lo publica con 7 mm de ancho.', 'BLACKBEARING - needle bearing bosch rep. 4 - gen 2', 3.0888, 7.92),
  ('EM-021-BOSCH', 'PLB30522', '25×32×7', 'Black Bearing lo publica con 7 mm de ancho.', 'BLACKBEARING - free wheel bosch rep. 3 - gen 3', 9.3912, 24.08),
  ('EM-029-BOSCH', 'PLB40521', '21,2×37×11', 'Black Bearing lo publica con 11 mm de ancho.', 'BLACKBEARING - bearing bosch rep. 3 - gen 4', 10.6938, 27.42),
  ('EM-030-BOSCH', 'PLB40528', '32×40×9', 'Black Bearing lo publica con 9 mm de ancho.', 'BLACKBEARING - free wheel bosch rep. 4 - gen 4', 24.3438, 62.42),
  ('EM-041-BOSCH', 'PLB10521', NULL, NULL, 'BLACKBEARING - bearing L axle crankset bosch gen 1', 9.7188, 24.92),
  ('EM-042-BOSCH', 'PLB10522', NULL, NULL, 'BLACKBEARING - bearing R axle crankset bosch gen 1', 9.7188, 24.92),
  ('EM-043-BOSCH', 'PLB10523', NULL, NULL, 'BLACKBEARING - main bearing bosch gen 1', 12.9675, 33.25),
  ('EM-044-BOSCH', 'PLB10524', NULL, NULL, 'BLACKBEARING - free wheel bosch gen 1', 6.4662, 16.58),
  ('EM-006-BROSE', 'PLB20147', NULL, 'Asignado por la descripción («cover gasket» del Mag): confirmar si es la de la tapa de la correa o la de la electrónica.', 'BLACKBEARING - cover gasket brose d/s/c mag.', 8.4162, 21.58),
  ('EM-012-BROSE', 'PLB20142', NULL, 'Asignado por la descripción («seal de carter» del aluminio): confirmar si es la de la tapa del motor o la de la electrónica.', 'BLACKBEARING - seal de carter brose c/s/t/tf (alu)', 8.4162, 21.58);

-- Enlazar los códigos nuevos a su pieza (por el código de eBike Motor Centre)
INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden)
SELECT DISTINCT c.repuesto_id, 'Black Bearing', b.codigo,
       concat_ws(' ', CASE WHEN b.medida IS NOT NULL THEN 'Medida Black Bearing: ' || b.medida || ' mm.' END, b.nota), 20
  FROM _bb b JOIN repuesto_codigos c ON upper(replace(c.codigo, ' ', '')) = b.emc
 WHERE b.emc IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM repuesto_codigos x WHERE upper(x.codigo) = b.codigo);

-- Precios (una fila por pieza y código)
INSERT INTO repuesto_precios (repuesto_id, proveedor, codigo, descripcion, precio, moneda, precio_usd, precio_lista, fecha, nota)
SELECT DISTINCT ON (c.repuesto_id, b.codigo)
       c.repuesto_id, 'Black Bearing', b.codigo, b.descripcion, round(b.precio, 2), 'EUR', round(b.precio * 1.09, 2), b.pvp, DATE '2026-01-01',
       concat_ws(' ', 'Precio B2B sin IVA, lista enero 2026. Cambio: 1 EUR = 1.09 US$.', b.nota)
  FROM _bb b JOIN repuesto_codigos c ON upper(replace(c.codigo, ' ', '')) = b.codigo
 WHERE NOT EXISTS (SELECT 1 FROM repuesto_precios p WHERE p.repuesto_id = c.repuesto_id AND p.proveedor = 'Black Bearing' AND p.codigo = b.codigo)
 ORDER BY c.repuesto_id, b.codigo;
