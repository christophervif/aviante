-- 021: 12 motores más de la lista de partners de eBike Motor Centre (nov-2025):
-- Bosch Gen1, Brompton, Impulse EVO, Specialized SL 1.1 y SL 1.2 (Mahle), Shimano EP8,
-- Yamaha PW-X/X2, PW-X3, PW-XM, PW-S2, PW-ST/TE y PW-CE. Cada pieza con su código y precio de EMC.
-- Los modelos se buscan en Marcas y modelos (por marca y nombre, sin espacios ni guiones); si faltan se crean.
-- Medidas: casi ningún proveedor las publica para estos motores, así que la mayoría queda «Sin medida».

CREATE FUNCTION pg_temp.modelo(p_marca TEXT, p_alias TEXT[], p_crear TEXT, p_nota TEXT, p_despiece TEXT) RETURNS VOID LANGUAGE plpgsql AS $f$
DECLARE v_marca INTEGER; v_desp INTEGER;
BEGIN
  SELECT id INTO v_desp FROM despieces WHERE nombre = p_despiece;
  SELECT id INTO v_marca FROM motor_marcas WHERE lower(nombre) = lower(p_marca);
  IF v_marca IS NULL THEN
    INSERT INTO motor_marcas (nombre, orden) VALUES (p_marca, (SELECT COALESCE(max(orden), 0) + 1 FROM motor_marcas)) RETURNING id INTO v_marca;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM motor_modelos WHERE marca_id = v_marca AND regexp_replace(lower(nombre), '[\s\-()]', '', 'g') = ANY(p_alias)) THEN
    INSERT INTO motor_modelos (marca_id, nombre, nota, orden)
    VALUES (v_marca, p_crear, p_nota, (SELECT COALESCE(max(orden), 0) + 1 FROM motor_modelos WHERE marca_id = v_marca));
  END IF;
  UPDATE motor_modelos SET despiece_id = v_desp
   WHERE marca_id = v_marca AND regexp_replace(lower(nombre), '[\s\-()]', '', 'g') = ANY(p_alias) AND despiece_id IS NULL;
END $f$;

CREATE FUNCTION pg_temp.pieza(p_despiece TEXT, p_codigo TEXT, p_nombre TEXT, p_tipo TEXT, p_generico TEXT, p_medidas TEXT, p_estado TEXT,
  p_nota TEXT, p_desc TEXT, p_precio NUMERIC, p_pvp NUMERIC, p_orden INTEGER) RETURNS VOID LANGUAGE plpgsql AS $f$
DECLARE v_id INTEGER; v_desp INTEGER;
BEGIN
  SELECT id INTO v_desp FROM despieces WHERE nombre = p_despiece;
  SELECT c.repuesto_id INTO v_id FROM repuesto_codigos c WHERE upper(replace(c.codigo,' ','')) = p_codigo LIMIT 1;
  IF v_id IS NULL THEN
    INSERT INTO repuestos (nombre, tipo, generico, medidas, estado, nota, fuentes)
    VALUES (p_nombre, p_tipo, p_generico, p_medidas, p_estado, p_nota,
            'Lista de partners eBike Motor Centre (nov-2025)' || CASE WHEN p_medidas IS NOT NULL THEN ' · Rodabike360 (medida)' ELSE '' END)
    RETURNING id INTO v_id;
    INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden) VALUES (v_id, 'eBike Motor Centre', p_codigo, p_desc, 1);
  END IF;
  IF p_precio IS NOT NULL AND p_precio > 0 AND NOT EXISTS (SELECT 1 FROM repuesto_precios WHERE repuesto_id = v_id AND proveedor = 'eBike Motor Centre' AND codigo = p_codigo) THEN
    INSERT INTO repuesto_precios (repuesto_id, proveedor, codigo, descripcion, precio, moneda, precio_usd, precio_lista, fecha, nota)
    VALUES (v_id, 'eBike Motor Centre', p_codigo, p_desc, p_precio, 'GBP', round(p_precio * 1.34, 2), p_pvp, DATE '2025-11-01',
            'Precio partner sin IVA, lista nov-2025. Cambio: 1 GBP = 1.34 US$.');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM despiece_piezas WHERE despiece_id = v_desp AND repuesto_id = v_id) THEN
    INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, orden) VALUES (v_desp, v_id, NULL, 1, p_orden);
  END IF;
END $f$;


/* ---------- Bosch Gen1 (Classic) ---------- */
INSERT INTO despieces (nombre, nota) VALUES ('Bosch Gen1 (Classic)', 'Códigos y precios de la lista de partners de eBike Motor Centre (nov-2025). Posiciones sin numerar: ponles número cuando subas tu foto del despiece.') ON CONFLICT (nombre) DO NOTHING;
SELECT pg_temp.modelo('Bosch', ARRAY['gen1classic','gen1','gen1','classic','classic+','classicline'], 'Gen1 (Classic)', 'Bosch Classic Line / Classic+', 'Bosch Gen1 (Classic)');
SELECT pg_temp.pieza('Bosch Gen1 (Classic)', 'PLB10521', 'Rodamiento izquierdo del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Left hand crankshaft bearing', 4.82, 18.33, 10);
SELECT pg_temp.pieza('Bosch Gen1 (Classic)', 'PLB10522', 'Rodamiento derecho del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Righ hand crankshaft bearing', 4.82, 18.33, 20);
SELECT pg_temp.pieza('Bosch Gen1 (Classic)', 'PLB10523', 'Rodamiento principal del motor', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Main motor bearing', 24.90, 32.50, 30);
SELECT pg_temp.pieza('Bosch Gen1 (Classic)', 'PLB10524', 'Embrague del engranaje del motor', 'rueda_libre', NULL, NULL, 'sin_medida', NULL, 'Motor drive gear clutch bearing', 6.21, 15.21, 40);

/* ---------- Brompton (buje delantero) ---------- */
INSERT INTO despieces (nombre, nota) VALUES ('Brompton (buje delantero)', 'Motor de buje, no de pedalier. Códigos y precios de la lista de partners de eBike Motor Centre (nov-2025). Posiciones sin numerar: ponles número cuando subas tu foto del despiece.') ON CONFLICT (nombre) DO NOTHING;
SELECT pg_temp.modelo('Brompton', ARRAY['bujedelantero','electric','bromptonelectric'], 'Buje delantero', 'Motor de buje delantero (Brompton Electric)', 'Brompton (buje delantero)');
SELECT pg_temp.pieza('Brompton (buje delantero)', 'BROM10121', 'Rodamiento izquierdo del eje', 'bolas', NULL, NULL, 'sin_medida', 'EMC lo llama «Left hand crankshaft bearing», aunque es un motor de buje.', 'Left hand crankshaft bearing', 8.02, 19.08, 10);
SELECT pg_temp.pieza('Brompton (buje delantero)', 'BROM10122', 'Rodamiento derecho del eje', 'bolas', NULL, NULL, 'sin_medida', 'EMC lo llama «Right hand crankshaft bearing», aunque es un motor de buje.', 'Right hand crankshaft bearing', 6.20, 9.40, 20);
SELECT pg_temp.pieza('Brompton (buje delantero)', 'BROM10123', 'Rodamiento superior del inducido', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Armature support bearing upper', 3.15, 4.50, 30);
SELECT pg_temp.pieza('Brompton (buje delantero)', 'BROM10124', 'Rodamiento inferior del inducido', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Armature support bearing lower', 3.15, 4.50, 40);
SELECT pg_temp.pieza('Brompton (buje delantero)', 'BROM10125', 'Embrague del engranaje planetario', 'rueda_libre', NULL, NULL, 'sin_medida', NULL, 'Planetary gear clutch bearing', 22.71, 29.50, 50);
SELECT pg_temp.pieza('Brompton (buje delantero)', 'BROM10126', 'Rodamiento de engranaje planetario 1', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Planetary gear bearing', 3.10, 4.36, 60);
SELECT pg_temp.pieza('Brompton (buje delantero)', 'BROM10127', 'Rodamiento de engranaje planetario 2', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Planetary gear bearing', 3.10, 4.36, 70);
SELECT pg_temp.pieza('Brompton (buje delantero)', 'BROM10128', 'Rodamiento de engranaje planetario 3', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Planetary gear bearing', 3.10, 4.36, 80);
SELECT pg_temp.pieza('Brompton (buje delantero)', 'BROM10129', 'Rodamiento de engranaje planetario 4', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Planetary gear bearing', 3.10, 4.36, 90);
SELECT pg_temp.pieza('Brompton (buje delantero)', 'BROM10130', 'Rodamiento de engranaje planetario 5', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Planetary gear bearing', 3.10, 4.36, 100);
SELECT pg_temp.pieza('Brompton (buje delantero)', 'BROM10131', 'Rodamiento de engranaje planetario 6', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Planetary gear bearing', 3.10, 4.36, 110);

/* ---------- Impulse EVO / EVO RS ---------- */
INSERT INTO despieces (nombre, nota) VALUES ('Impulse EVO / EVO RS', 'Códigos y precios de la lista de partners de eBike Motor Centre (nov-2025). Posiciones sin numerar: ponles número cuando subas tu foto del despiece.') ON CONFLICT (nombre) DO NOTHING;
SELECT pg_temp.modelo('Impulse', ARRAY['evo/evors','evo','evors','rsevo','evors'], 'EVO / EVO RS', 'Impulse EVO y EVO RS', 'Impulse EVO / EVO RS');
SELECT pg_temp.pieza('Impulse EVO / EVO RS', 'PLI20221', 'Rodamiento izquierdo del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Left hand crankshaft bearing', 6.69, 12.93, 10);
SELECT pg_temp.pieza('Impulse EVO / EVO RS', 'PLI20220', 'Rodamiento derecho del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Right hand crankshaft bearing', 5.34, 24.63, 20);
SELECT pg_temp.pieza('Impulse EVO / EVO RS', 'PLI20222', 'Embrague del engranaje del motor', 'rueda_libre', NULL, NULL, 'sin_medida', NULL, 'Motor drive gear clutch bearing', 6.21, 15.21, 30);
SELECT pg_temp.pieza('Impulse EVO / EVO RS', 'PLI20223', 'Rodamiento de soporte del eje de salida', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Drive shaft support bearing', 1.45, 4.82, 40);
SELECT pg_temp.pieza('Impulse EVO / EVO RS', 'PLI20224', 'Agujas del cigüeñal', 'agujas', NULL, NULL, 'sin_medida', NULL, 'Crankshaft needle roller bearing', 2.38, 11.88, 50);
SELECT pg_temp.pieza('Impulse EVO / EVO RS', 'PLI20225', 'Rodamiento de soporte del inducido (tapa del motor)', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Armature shaft support bearing (motor cover side', 1.45, 4.82, 60);
SELECT pg_temp.pieza('Impulse EVO / EVO RS', 'PLI20226', 'Rodamiento interior del inducido', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Armature bearing inner', 2.46, 5.28, 70);
SELECT pg_temp.pieza('Impulse EVO / EVO RS', 'PLI20227', 'Rodamiento de la placa de la tapa de engranajes', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Motor gear cover plate bearing', 3.49, 7.08, 80);
SELECT pg_temp.pieza('Impulse EVO / EVO RS', 'PLI20228', 'Retén del cigüeñal', 'reten', NULL, NULL, 'sin_medida', NULL, 'Crankshaft seal', 2.06, 3.44, 90);
SELECT pg_temp.pieza('Impulse EVO / EVO RS', 'PLI20229', 'O-ring del rodamiento izquierdo', 'oring', NULL, NULL, 'sin_medida', NULL, 'Left hand crank bearing o-ring', 1.11, 1.85, 100);
SELECT pg_temp.pieza('Impulse EVO / EVO RS', 'PLI20230', 'O-ring del rodamiento derecho', 'oring', NULL, NULL, 'sin_medida', NULL, 'Right hand crank bearing o-ring', 1.11, 1.85, 110);

/* ---------- Specialized SL 1.1 (Mahle) ---------- */
INSERT INTO despieces (nombre, nota) VALUES ('Specialized SL 1.1 (Mahle)', 'eBike Motor Centre lo llama «Mahle 1.1». Códigos y precios de la lista de partners de eBike Motor Centre (nov-2025). Posiciones sin numerar: ponles número cuando subas tu foto del despiece.') ON CONFLICT (nombre) DO NOTHING;
SELECT pg_temp.modelo('Specialized', ARRAY['sl1.1','sl1.1','sl1.1mahle','mahle1.1','mahlesl1.1'], 'SL 1.1', 'Motor Mahle de la Levo SL / Creo SL (EMC lo llama Mahle 1.1)', 'Specialized SL 1.1 (Mahle)');
SELECT pg_temp.pieza('Specialized SL 1.1 (Mahle)', 'PLM00721', 'Rodamiento izquierdo del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Left hand crankshaft bearing', 4.43, 11.64, 10);
SELECT pg_temp.pieza('Specialized SL 1.1 (Mahle)', 'PLM00722', 'Rodamiento derecho del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Right hand crankshaft bearing', 25.46, 32.46, 20);
SELECT pg_temp.pieza('Specialized SL 1.1 (Mahle)', 'PLM00723', 'Rodamiento de soporte del eje del engranaje solar', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Sun ger spindle support bearing', 1.31, 4.30, 30);
SELECT pg_temp.pieza('Specialized SL 1.1 (Mahle)', 'PLM00724', 'Rodamiento de soporte del engranaje solar', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Sun gear support bearing', 3.97, 8.63, 40);
SELECT pg_temp.pieza('Specialized SL 1.1 (Mahle)', 'PLM00725', 'Agujas del engranaje plástico superior', 'agujas', 'HK 15×19×13', '15×19×13', 'por_verificar', 'Medida de Rodabike360.', 'Upper plastic transfer gear neele roller bearing', 2.83, 8.88, 50);
SELECT pg_temp.pieza('Specialized SL 1.1 (Mahle)', 'PLM00726', 'Rodamiento inferior del engranaje de aluminio', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Lower aluminium transfer gear bearing', 7.08, 9.03, 60);
SELECT pg_temp.pieza('Specialized SL 1.1 (Mahle)', 'PLM00727', 'Rodamiento inferior del engranaje plástico blanco (A)', 'bolas', NULL, NULL, 'sin_medida', 'EMC vende dos con el mismo nombre (PLM00727 y PLM00728); en eBay llama al de este tipo «Wide plastic transfer gear lower bearing».', 'White plastic transfer gear lower bearing', 1.17, 4.25, 70);
SELECT pg_temp.pieza('Specialized SL 1.1 (Mahle)', 'PLM00728', 'Rodamiento inferior del engranaje plástico blanco (B)', 'bolas', NULL, NULL, 'sin_medida', 'EMC vende dos con el mismo nombre (PLM00727 y PLM00728).', 'White plastic transfer gear lower bearing', 1.17, 4.25, 80);
SELECT pg_temp.pieza('Specialized SL 1.1 (Mahle)', 'PLM00729', 'Embrague del piñón (portaplato)', 'rueda_libre', NULL, NULL, 'sin_medida', NULL, 'Sprocket drive gear clutch bearing', 8.50, 24.06, 90);
SELECT pg_temp.pieza('Specialized SL 1.1 (Mahle)', 'PLM00730', 'Rueda libre (sprag)', 'rueda_libre', NULL, NULL, 'sin_medida', 'En el foro EMTB es la pieza que más falla en este motor si le falta grasa (se oxida y hace ruido).', 'Sprag clutch bearing', 14.42, 24.20, 100);
SELECT pg_temp.pieza('Specialized SL 1.1 (Mahle)', 'PLM00731', 'Rodamiento superior del inducido', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Motor armature bearing top', 1.23, 4.31, 110);
SELECT pg_temp.pieza('Specialized SL 1.1 (Mahle)', 'PLM00732', 'Rodamiento inferior del inducido', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Motor armature bearing bottom', 1.23, 4.31, 120);
SELECT pg_temp.pieza('Specialized SL 1.1 (Mahle)', 'PLM00733', 'O-ring de la rueda libre', 'oring', NULL, '35×1', 'por_verificar', 'Medida de Rodabike360.', 'Sprag bearing o-ring seal', 1.13, 1.89, 130);
SELECT pg_temp.pieza('Specialized SL 1.1 (Mahle)', 'PLM00734', 'Retén derecho de 52 mm', 'reten', NULL, NULL, 'sin_medida', 'Solo se conoce el diámetro exterior: 52 mm.', 'Right hand seal 52mm', 3.42, 5.70, 140);
SELECT pg_temp.pieza('Specialized SL 1.1 (Mahle)', 'PLM00735', 'Retén derecho de 45 mm', 'reten', NULL, '35×45×4', 'por_verificar', 'Medida de Rodabike360.', 'Right hand seal 45mm', 3.21, 5.35, 150);
SELECT pg_temp.pieza('Specialized SL 1.1 (Mahle)', 'PLM00736', 'Retén izquierdo de 45 mm', 'reten', NULL, NULL, 'sin_medida', 'Solo se conoce el diámetro exterior: 45 mm.', 'Left hand seal 45mm', 3.21, 5.35, 160);

/* ---------- Specialized SL 1.2 (Mahle) ---------- */
INSERT INTO despieces (nombre, nota) VALUES ('Specialized SL 1.2 (Mahle)', 'eBike Motor Centre lo llama «Mahle 1.2». Códigos y precios de la lista de partners de eBike Motor Centre (nov-2025). Posiciones sin numerar: ponles número cuando subas tu foto del despiece.') ON CONFLICT (nombre) DO NOTHING;
SELECT pg_temp.modelo('Specialized', ARRAY['sl1.2','sl1.2','sl1.2mahle','mahle1.2','mahlesl1.2'], 'SL 1.2', 'Motor Mahle de la Levo SL / Creo SL 2023 en adelante (EMC lo llama Mahle 1.2)', 'Specialized SL 1.2 (Mahle)');
SELECT pg_temp.pieza('Specialized SL 1.2 (Mahle)', 'PLM20721', 'Rodamiento izquierdo del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Left hand crankshaft bearing', 7.30, 17.00, 10);
SELECT pg_temp.pieza('Specialized SL 1.2 (Mahle)', 'PLM20722', 'Rodamiento derecho del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Right hand crankshaft bearing', 9.20, 13.75, 20);
SELECT pg_temp.pieza('Specialized SL 1.2 (Mahle)', 'PLM20723', 'Rodamiento inferior del eje del engranaje solar', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Sun gear spindle support lower', 1.31, 4.30, 30);
SELECT pg_temp.pieza('Specialized SL 1.2 (Mahle)', 'PLM20724', 'Rodamiento de soporte del eje del engranaje solar', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Sun gear spindle support bearing', 3.92, 7.92, 40);
SELECT pg_temp.pieza('Specialized SL 1.2 (Mahle)', 'PLM20725', 'Rodamiento de soporte del engranaje solar', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Sun gear support bearing', 3.97, 8.63, 50);
SELECT pg_temp.pieza('Specialized SL 1.2 (Mahle)', 'PLM20726', 'Rodamiento de engranaje planetario 1 de 4', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Planetary gear bearing 1 of 4', 3.18, 5.82, 60);
SELECT pg_temp.pieza('Specialized SL 1.2 (Mahle)', 'PLM20727', 'Rodamiento de engranaje planetario 2 de 4', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Planetary gear bearing 2 of 4', 3.18, 5.82, 70);
SELECT pg_temp.pieza('Specialized SL 1.2 (Mahle)', 'PLM20728', 'Rodamiento de engranaje planetario 3 de 4', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Planetary gear bearing 3 of 4', 3.18, 5.82, 80);
SELECT pg_temp.pieza('Specialized SL 1.2 (Mahle)', 'PLM20729', 'Rodamiento de engranaje planetario 4 de 4', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Planetary gear bearing 4 of 4', 3.18, 5.82, 90);
SELECT pg_temp.pieza('Specialized SL 1.2 (Mahle)', 'PLM20730', 'Agujas del engranaje plástico superior', 'agujas', NULL, NULL, 'sin_medida', 'Mismo nombre y precio que el PLM00725 del SL 1.1 (15×19×13): probablemente igual. Medir.', 'Upper plastic transfer gear needle roller bearing', 2.83, 8.88, 100);
SELECT pg_temp.pieza('Specialized SL 1.2 (Mahle)', 'PLM20731', 'Rodamiento inferior del engranaje de aluminio', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Lower aluminium transfer gear bearing', 3.15, 4.50, 110);
SELECT pg_temp.pieza('Specialized SL 1.2 (Mahle)', 'PLM20732', 'Rodamiento superior del engranaje plástico blanco', 'bolas', NULL, NULL, 'sin_medida', NULL, 'White plastic transfer gear upper bearing', 3.15, 4.50, 120);
SELECT pg_temp.pieza('Specialized SL 1.2 (Mahle)', 'PLM20733', 'Rodamiento inferior del engranaje plástico blanco', 'bolas', NULL, NULL, 'sin_medida', NULL, 'White plastic transfer gear lower bearing', 3.15, 4.50, 130);
SELECT pg_temp.pieza('Specialized SL 1.2 (Mahle)', 'PLM20734', 'Embrague de rodillos', 'rueda_libre', NULL, NULL, 'sin_medida', NULL, 'Roller clutch bearing', 8.50, 22.06, 140);
SELECT pg_temp.pieza('Specialized SL 1.2 (Mahle)', 'PLM20735', 'Rueda libre (sprag)', 'rueda_libre', NULL, NULL, 'sin_medida', NULL, 'Sprag clutch bearing', 14.42, 24.20, 150);
SELECT pg_temp.pieza('Specialized SL 1.2 (Mahle)', 'PLM20736', 'Rodamiento inferior del inducido', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Motor armature bearing bottom', 1.23, 4.31, 160);
SELECT pg_temp.pieza('Specialized SL 1.2 (Mahle)', 'PLM20737', 'Retén del rodamiento izquierdo del cigüeñal', 'reten', NULL, NULL, 'sin_medida', NULL, 'Left hand crankshaft bearing seal', 4.21, 6.35, 170);
SELECT pg_temp.pieza('Specialized SL 1.2 (Mahle)', 'PLM20738', 'Retén derecho del portaplato', 'reten', NULL, NULL, 'sin_medida', NULL, 'Right hand sprocket carrier seal', 2.76, 5.89, 180);

/* ---------- Shimano EP8 ---------- */
INSERT INTO despieces (nombre, nota) VALUES ('Shimano EP8', 'Códigos y precios de la lista de partners de eBike Motor Centre (nov-2025). Posiciones sin numerar: ponles número cuando subas tu foto del despiece.') ON CONFLICT (nombre) DO NOTHING;
SELECT pg_temp.modelo('Shimano', ARRAY['ep8','ep800','ep801'], 'EP8', NULL, 'Shimano EP8');
SELECT pg_temp.pieza('Shimano EP8', 'PLS20620', 'Rodamiento izquierdo del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Left hand crankshaft bearing', 4.27, 11.64, 10);
SELECT pg_temp.pieza('Shimano EP8', 'PLS20621', 'Rodamiento inferior del engranaje plástico', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Plastic drive gear lower bearing', 1.45, 4.82, 20);
SELECT pg_temp.pieza('Shimano EP8', 'PLS20622', 'Rodamiento superior del engranaje plástico', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Plastic drive gear upper bearing', 1.45, 4.82, 30);
SELECT pg_temp.pieza('Shimano EP8', 'PLS20623', 'Rodamiento inferior del engranaje metálico', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Metal drive gear lower', 1.45, 4.82, 40);
SELECT pg_temp.pieza('Shimano EP8', 'PLS20624', 'Rodamiento superior del engranaje metálico', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Metal drive geat upper bearing', 1.45, 4.82, 50);
SELECT pg_temp.pieza('Shimano EP8', 'PLS20625', 'Agujas del cigüeñal', 'agujas', NULL, NULL, 'sin_medida', NULL, 'Crankshaft neelder roller bearing', 5.68, 7.50, 60);
SELECT pg_temp.pieza('Shimano EP8', 'PLS20626', 'Rodamiento del engranaje del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Crankshaft drive ger ball bearing', 8.02, 19.08, 70);

/* ---------- Yamaha PW-X / PW-X2 ---------- */
INSERT INTO despieces (nombre, nota) VALUES ('Yamaha PW-X / PW-X2', 'Códigos y precios de la lista de partners de eBike Motor Centre (nov-2025). Posiciones sin numerar: ponles número cuando subas tu foto del despiece.') ON CONFLICT (nombre) DO NOTHING;
SELECT pg_temp.modelo('Yamaha', ARRAY['pwx','pwx'], 'PW-X', NULL, 'Yamaha PW-X / PW-X2');
SELECT pg_temp.pieza('Yamaha PW-X / PW-X2', 'PLX00421', 'Rodamiento izquierdo del cigüeñal', 'bolas', '6805', '25×37×7', 'por_verificar', 'Medida de Rodabike360.', 'Left hand crankshaft bearing', 4.27, 11.64, 10);
SELECT pg_temp.pieza('Yamaha PW-X / PW-X2', 'PLX00420', 'Rodamiento derecho del cigüeñal', 'bolas', '6807', '35×47×7', 'por_verificar', 'Medida de Rodabike360.', 'Right hand crakshaft bearing', 7.30, 17.00, 20);
SELECT pg_temp.pieza('Yamaha PW-X / PW-X2', 'PLX00422', 'Rodamiento de la carcasa (eje del engranaje)', 'bolas', '6900', '10×22×6', 'por_verificar', 'Medida de Rodabike360.', 'Drive gear shaft case bearing', 3.95, 5.48, 30);
SELECT pg_temp.pieza('Yamaha PW-X / PW-X2', 'PLX00423', 'Rodamiento de soporte del eje del engranaje', 'bolas', '6803', '17×26×5', 'por_verificar', 'Medida de Rodabike360.', 'Drive gear shaft support bearing', 3.36, 9.40, 40);
SELECT pg_temp.pieza('Yamaha PW-X / PW-X2', 'PLX00425', 'O-ring del engranaje', 'oring', NULL, '33×1,25', 'por_verificar', 'Medida de Rodabike360.', 'Drive gear o-ring', 1.11, 1.85, 50);
SELECT pg_temp.pieza('Yamaha PW-X / PW-X2', 'PLX00426', 'O-ring del cigüeñal', 'oring', NULL, NULL, 'sin_medida', NULL, 'Crankshaft O-ring', 1.39, 2.31, 60);
SELECT pg_temp.pieza('Yamaha PW-X / PW-X2', 'PLX00427', 'Rodamiento interior del inducido', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Armature support bearing inner', 2.46, 5.28, 70);
SELECT pg_temp.pieza('Yamaha PW-X / PW-X2', 'PLX00429', 'Circlip del cigüeñal (A)', 'seguro', NULL, NULL, 'sin_medida', 'EMC llama «derecho» a los dos circlips (PLX00429 y PLX00430). En el PW-X3 uno es izquierdo y otro derecho.', 'Crankshaft right hand circlip', 1.37, 2.29, 80);
SELECT pg_temp.pieza('Yamaha PW-X / PW-X2', 'PLX00430', 'Circlip del cigüeñal (B)', 'seguro', NULL, NULL, 'sin_medida', 'EMC llama «derecho» a los dos circlips (PLX00429 y PLX00430). En el PW-X3 uno es izquierdo y otro derecho.', 'Crankshaft right hand circlip', 1.55, 2.58, 90);
SELECT pg_temp.pieza('Yamaha PW-X / PW-X2', 'PLX00431', 'Retén derecho del cigüeñal', 'reten', NULL, NULL, 'sin_medida', NULL, 'Right hand crankshaft seal', 3.11, 5.18, 100);

/* ---------- Yamaha PW-X3 ---------- */
INSERT INTO despieces (nombre, nota) VALUES ('Yamaha PW-X3', 'Códigos y precios de la lista de partners de eBike Motor Centre (nov-2025). Posiciones sin numerar: ponles número cuando subas tu foto del despiece.') ON CONFLICT (nombre) DO NOTHING;
SELECT pg_temp.modelo('Yamaha', ARRAY['pwx3','pwx3'], 'PW-X3', NULL, 'Yamaha PW-X3');
SELECT pg_temp.pieza('Yamaha PW-X3', 'PLX30420', 'Rodamiento izquierdo del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', 'Lado según la web de EMC («PW-X3 Left-Hand Crankshaft Bearing»). Su lista de precios lo describe como «Right-hand crankshaft bearing outer».', 'Right-hand crankshaft bearing outer', 4.27, 11.64, 10);
SELECT pg_temp.pieza('Yamaha PW-X3', 'PLX30421B', 'Rodamiento derecho interior del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Right-hand crankshaft bearing inner', 7.30, 11.98, 20);
SELECT pg_temp.pieza('Yamaha PW-X3', 'PLX30422', 'Rodamiento derecho de la carcasa del engranaje plástico blanco', 'bolas', NULL, NULL, 'sin_medida', 'Solo se cambia desoldando la placa electrónica.', 'White plastic gear right hand case bearing (This bearing is only replaceable by de-soldering the PCB)', 3.95, 5.48, 30);
SELECT pg_temp.pieza('Yamaha PW-X3', 'PLX30423', 'Rodamiento izquierdo de la carcasa del engranaje plástico blanco', 'bolas', NULL, NULL, 'sin_medida', NULL, 'White plastic gear left hand case bearing', 4.43, 6.38, 40);
SELECT pg_temp.pieza('Yamaha PW-X3', 'PLX30424', 'Embrague del engranaje plástico blanco', 'rueda_libre', NULL, NULL, 'sin_medida', NULL, 'White plastic gear clutch bearing', 9.87, 12.56, 50);
SELECT pg_temp.pieza('Yamaha PW-X3', 'PLX30425', 'Rodamiento inferior del engranaje loco', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Idler gear lower bearing', 3.95, 5.48, 60);
SELECT pg_temp.pieza('Yamaha PW-X3', 'PLX30426', 'Rodamiento superior del engranaje loco', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Idler gear upper bearing', 1.49, 5.20, 70);
SELECT pg_temp.pieza('Yamaha PW-X3', 'PLX30427', 'Rodamiento interior del inducido', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Armature bearing inner', 6.07, 8.50, 80);
SELECT pg_temp.pieza('Yamaha PW-X3', 'PLX30428', 'Rodamiento exterior del inducido', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Armature bearing outer', 6.07, 8.50, 90);
SELECT pg_temp.pieza('Yamaha PW-X3', 'PLX30429', 'O-ring del engranaje de salida', 'oring', NULL, NULL, 'sin_medida', NULL, 'Drive gear O-ring', 1.11, 1.85, 100);
SELECT pg_temp.pieza('Yamaha PW-X3', 'PLX30430', 'O-ring del cigüeñal', 'oring', NULL, NULL, 'sin_medida', NULL, 'Crankshaft O-ring', 1.39, 2.31, 110);
SELECT pg_temp.pieza('Yamaha PW-X3', 'PLX30431', 'Circlip izquierdo del cigüeñal', 'seguro', NULL, NULL, 'sin_medida', NULL, 'Crankshaft left hand circlip', 1.37, 2.29, 120);
SELECT pg_temp.pieza('Yamaha PW-X3', 'PLX30432', 'Circlip derecho del cigüeñal', 'seguro', NULL, NULL, 'sin_medida', NULL, 'Crankshaft right hand Circlip', 1.55, 2.58, 130);
SELECT pg_temp.pieza('Yamaha PW-X3', 'PLX30433', 'Retén derecho del cigüeñal', 'reten', NULL, NULL, 'sin_medida', NULL, 'Right hand crankshaft seal', 3.11, 5.18, 140);

/* ---------- Yamaha PW-XM ---------- */
INSERT INTO despieces (nombre, nota) VALUES ('Yamaha PW-XM', 'eBike Motor Centre la llama «PW-X3M». Códigos y precios de la lista de partners de eBike Motor Centre (nov-2025). Posiciones sin numerar: ponles número cuando subas tu foto del despiece.') ON CONFLICT (nombre) DO NOTHING;
SELECT pg_temp.modelo('Yamaha', ARRAY['pwxm','pwxm','pwx3m'], 'PW-XM', 'Versión de magnesio del PW-X3 (EMC la llama PW-X3M)', 'Yamaha PW-XM');
SELECT pg_temp.pieza('Yamaha PW-XM', 'PLXM30420', 'Rodamiento izquierdo del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', 'Lado según la web de EMC («PW-X3 Left-Hand Crankshaft Bearing»). Su lista de precios lo describe como «Left-hand crankshaft bearing outer».', 'Left-hand crankshaft bearing outer', 4.27, 11.64, 10);
SELECT pg_temp.pieza('Yamaha PW-XM', 'PLXM30421B', 'Rodamiento derecho interior del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Right-hand crankshaft bearing inner', 7.30, 11.98, 20);
SELECT pg_temp.pieza('Yamaha PW-XM', 'PLXM30422', 'Rodamiento derecho de la carcasa del engranaje plástico blanco', 'bolas', NULL, NULL, 'sin_medida', 'Solo se cambia desoldando la placa electrónica.', 'White plastic gear right hand case bearing', 3.95, 5.48, 30);
SELECT pg_temp.pieza('Yamaha PW-XM', 'PLXM30423', 'Rodamiento izquierdo de la carcasa del engranaje plástico blanco', 'bolas', NULL, NULL, 'sin_medida', NULL, 'White plastic gear left hand case bearing', 4.43, 6.38, 40);
SELECT pg_temp.pieza('Yamaha PW-XM', 'PLXM30424', 'Embrague del engranaje plástico blanco', 'rueda_libre', NULL, NULL, 'sin_medida', NULL, 'White plastic gear clutch bearing', 4.85, 11.98, 50);
SELECT pg_temp.pieza('Yamaha PW-XM', 'PLXM30425', 'Rodamiento inferior del engranaje loco', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Idler gear lower bearing', 1.45, 4.82, 60);
SELECT pg_temp.pieza('Yamaha PW-XM', 'PLXM30426', 'Rodamiento superior del engranaje loco', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Idler gear upper bearing', 1.49, 5.20, 70);
SELECT pg_temp.pieza('Yamaha PW-XM', 'PLXM30427', 'Rodamiento interior del inducido', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Armature bearing inner', 6.07, 8.50, 80);
SELECT pg_temp.pieza('Yamaha PW-XM', 'PLXM30428', 'Rodamiento exterior del inducido', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Armature bearing outer', 1.45, 4.82, 90);
SELECT pg_temp.pieza('Yamaha PW-XM', 'PLXM30429', 'O-ring del engranaje de salida', 'oring', NULL, NULL, 'sin_medida', NULL, 'Drive gear O-ring', 1.11, 1.85, 100);
SELECT pg_temp.pieza('Yamaha PW-XM', 'PLXM30430', 'O-ring del cigüeñal', 'oring', NULL, NULL, 'sin_medida', NULL, 'Crankshaft O-ring', 1.39, 2.31, 110);
SELECT pg_temp.pieza('Yamaha PW-XM', 'PLXM30431', 'Circlip izquierdo del cigüeñal', 'seguro', NULL, NULL, 'sin_medida', NULL, 'Crankshaft left hand circlip', 1.37, 2.29, 120);
SELECT pg_temp.pieza('Yamaha PW-XM', 'PLXM30432', 'Circlip derecho del cigüeñal', 'seguro', NULL, NULL, 'sin_medida', NULL, 'Crankshaft right hand Circlip', 1.55, 2.58, 130);
SELECT pg_temp.pieza('Yamaha PW-XM', 'PLXM30433', 'Retén derecho del cigüeñal', 'reten', NULL, NULL, 'sin_medida', NULL, 'Right hand crankshaft seal', 3.11, 5.18, 140);

/* ---------- Yamaha PW-S2 ---------- */
INSERT INTO despieces (nombre, nota) VALUES ('Yamaha PW-S2', 'Códigos y precios de la lista de partners de eBike Motor Centre (nov-2025). Posiciones sin numerar: ponles número cuando subas tu foto del despiece.') ON CONFLICT (nombre) DO NOTHING;
SELECT pg_temp.modelo('Yamaha', ARRAY['pws2','pws2','pwseriess2','s2'], 'PW-S2', NULL, 'Yamaha PW-S2');
SELECT pg_temp.pieza('Yamaha PW-S2', 'PLYS20420', 'Rodamiento izquierdo del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', 'Lado según la web de EMC («PW-X3 Left-Hand Crankshaft Bearing»). Su lista de precios lo describe como «Right-hand crankshaft bearing outer».', 'Right-hand crankshaft bearing outer', 4.27, 11.64, 10);
SELECT pg_temp.pieza('Yamaha PW-S2', 'PLYS20421A', 'Rodamiento derecho exterior del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Right-hand crankshaft bearing outer', 7.30, 11.98, 20);
SELECT pg_temp.pieza('Yamaha PW-S2', 'PLYS20421B', 'Rodamiento derecho interior del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Right-hand crankshaft bearing inner', 7.30, 11.98, 30);
SELECT pg_temp.pieza('Yamaha PW-S2', 'PLYS20422', 'Rodamiento derecho de la carcasa del engranaje plástico blanco', 'bolas', NULL, NULL, 'sin_medida', 'Solo se cambia desoldando la placa electrónica.', 'White plastic gear right hand case bearing (This bearing is only replaceable by de-soldering the PCB)', 3.95, 5.48, 40);
SELECT pg_temp.pieza('Yamaha PW-S2', 'PLYS20423', 'Rodamiento izquierdo de la carcasa del engranaje plástico blanco', 'bolas', NULL, NULL, 'sin_medida', NULL, 'White plastic gear left hand case bearing', 4.43, 6.38, 50);
SELECT pg_temp.pieza('Yamaha PW-S2', 'PLYS20424', 'Embrague del engranaje plástico blanco', 'rueda_libre', NULL, NULL, 'sin_medida', NULL, 'White plastic gear clutch bearing', 9.87, 12.56, 60);
SELECT pg_temp.pieza('Yamaha PW-S2', 'PLYS20425', 'Rodamiento inferior del engranaje loco', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Idler gear lower bearing', 1.45, 4.82, 70);
SELECT pg_temp.pieza('Yamaha PW-S2', 'PLYS20426', 'Rodamiento superior del engranaje loco', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Idler gear upper bearing', 1.49, 5.20, 80);
SELECT pg_temp.pieza('Yamaha PW-S2', 'PLYS20427', 'Rodamiento interior del inducido', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Armature bearing inner', 6.07, 8.50, 90);
SELECT pg_temp.pieza('Yamaha PW-S2', 'PLYS20428', 'Rodamiento exterior del inducido', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Armature bearing outer', 1.45, 4.82, 100);
SELECT pg_temp.pieza('Yamaha PW-S2', 'PLYS20429', 'O-ring del engranaje de salida', 'oring', NULL, NULL, 'sin_medida', NULL, 'Drive gear O-ring', 1.11, 1.85, 110);
SELECT pg_temp.pieza('Yamaha PW-S2', 'PLYS20430', 'O-ring del cigüeñal', 'oring', NULL, NULL, 'sin_medida', NULL, 'Crankshaft O-ring', 1.39, 2.31, 120);
SELECT pg_temp.pieza('Yamaha PW-S2', 'PLYS20431', 'Circlip izquierdo del cigüeñal', 'seguro', NULL, NULL, 'sin_medida', NULL, 'Crankshaft left hand circlip', 1.37, 2.29, 130);
SELECT pg_temp.pieza('Yamaha PW-S2', 'PLYS20432', 'Circlip derecho del cigüeñal', 'seguro', NULL, NULL, 'sin_medida', NULL, 'Crankshaft right hand Circlip', 1.55, 2.58, 140);
SELECT pg_temp.pieza('Yamaha PW-S2', 'PLYS20433', 'Retén derecho del cigüeñal', 'reten', NULL, NULL, 'sin_medida', NULL, 'Right hand crankshaft seal', 3.11, 5.18, 150);

/* ---------- Yamaha PW-ST / PW-TE ---------- */
INSERT INTO despieces (nombre, nota) VALUES ('Yamaha PW-ST / PW-TE', 'Códigos y precios de la lista de partners de eBike Motor Centre (nov-2025). Posiciones sin numerar: ponles número cuando subas tu foto del despiece.') ON CONFLICT (nombre) DO NOTHING;
SELECT pg_temp.modelo('Yamaha', ARRAY['pwst','pwst','pwseriesst'], 'PW-ST', NULL, 'Yamaha PW-ST / PW-TE');
SELECT pg_temp.pieza('Yamaha PW-ST / PW-TE', 'PLYST420', 'Rodamiento derecho del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Right hand crankshaft bearing', 5.34, 24.63, 10);
SELECT pg_temp.pieza('Yamaha PW-ST / PW-TE', 'PLYST421', 'Rodamiento izquierdo del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Left hand crankshaft bearing', 6.69, 12.93, 20);
SELECT pg_temp.pieza('Yamaha PW-ST / PW-TE', 'PLYST422', 'Rodamiento de la carcasa (eje del engranaje)', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Drive gear shaft case bearing', 5.06, 8.03, 30);
SELECT pg_temp.pieza('Yamaha PW-ST / PW-TE', 'PLYST423', 'Rodamiento de soporte del eje del engranaje', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Drive gear shaft support bearing', 1.45, 4.82, 40);
SELECT pg_temp.pieza('Yamaha PW-ST / PW-TE', 'PLYST424', 'Embrague del eje del engranaje', 'rueda_libre', NULL, NULL, 'sin_medida', NULL, 'Drive gear shaft clutch bearing', 3.26, 11.90, 50);
SELECT pg_temp.pieza('Yamaha PW-ST / PW-TE', 'PLYST425', 'Retén del cigüeñal', 'reten', NULL, NULL, 'sin_medida', NULL, 'Crankshaft seal', 2.06, 3.44, 60);
SELECT pg_temp.pieza('Yamaha PW-ST / PW-TE', 'PLYST426', 'O-ring del rodamiento izquierdo', 'oring', NULL, NULL, 'sin_medida', NULL, 'Left hand crank bearing o-ring', 1.11, 1.85, 70);
SELECT pg_temp.pieza('Yamaha PW-ST / PW-TE', 'PLYST427', 'O-ring del rodamiento derecho', 'oring', NULL, NULL, 'sin_medida', NULL, 'Right hand crank bearing o-ring', 1.11, 1.85, 80);
SELECT pg_temp.pieza('Yamaha PW-ST / PW-TE', 'PLYST428', 'Rodamiento interior del inducido', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Electric motor armature shaft support bearing inner', 1.45, 4.82, 90);
SELECT pg_temp.pieza('Yamaha PW-ST / PW-TE', 'PLYST429', 'Rodamiento exterior del inducido', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Electric motor armature shaft support bearing outer', 2.46, 5.28, 100);

/* ---------- Yamaha PW-CE ---------- */
INSERT INTO despieces (nombre, nota) VALUES ('Yamaha PW-CE', 'Códigos y precios de la lista de partners de eBike Motor Centre (nov-2025). Posiciones sin numerar: ponles número cuando subas tu foto del despiece.') ON CONFLICT (nombre) DO NOTHING;
SELECT pg_temp.modelo('Yamaha', ARRAY['pwce','pwce','pwseriesce'], 'PW-CE', NULL, 'Yamaha PW-CE');
SELECT pg_temp.pieza('Yamaha PW-CE', 'PLYCE420', 'Rodamiento derecho del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Right hand crankshaft bearing', 5.34, 24.63, 10);
SELECT pg_temp.pieza('Yamaha PW-CE', 'PLYCE421', 'Rodamiento izquierdo del cigüeñal', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Left-hand crankshaft bearing', 6.69, 12.93, 20);
SELECT pg_temp.pieza('Yamaha PW-CE', 'PLYCE422', 'Rodamiento del engranaje blanco (lado de la tapa)', 'bolas', NULL, NULL, 'sin_medida', NULL, 'White gear cover side bearing', 5.20, 9.33, 30);
SELECT pg_temp.pieza('Yamaha PW-CE', 'PLYCE423', 'Rodamiento inferior del engranaje blanco', 'bolas', NULL, NULL, 'sin_medida', NULL, 'White gear lower bearing', 2.99, 7.33, 40);
SELECT pg_temp.pieza('Yamaha PW-CE', 'PLYCE424', 'Rodamiento interior del inducido', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Inner armature bearing', 5.20, 9.33, 50);
SELECT pg_temp.pieza('Yamaha PW-CE', 'PLYCE425', 'Rodamiento exterior del inducido', 'bolas', NULL, NULL, 'sin_medida', NULL, 'Outer armature bearing', 1.45, 4.82, 60);
SELECT pg_temp.pieza('Yamaha PW-CE', 'PLYCE426', 'Embrague del engranaje blanco', 'rueda_libre', NULL, NULL, 'sin_medida', NULL, 'White gear clutch bearing', 4.85, 11.98, 70);
SELECT pg_temp.pieza('Yamaha PW-CE', 'PLYCE427', 'Retén del cigüeñal', 'reten', NULL, NULL, 'sin_medida', NULL, 'Crankshaft seal', 2.06, 3.44, 80);
SELECT pg_temp.pieza('Yamaha PW-CE', 'PLYCE428', 'O-ring del rodamiento izquierdo', 'oring', NULL, NULL, 'sin_medida', NULL, 'Left-hand crank bearing O-ring', 1.11, 1.85, 90);
SELECT pg_temp.pieza('Yamaha PW-CE', 'PLYCE429', 'O-ring del engranaje de salida', 'oring', NULL, NULL, 'sin_medida', NULL, 'Steel drive gear O-ring', 1.35, 2.36, 100);
SELECT pg_temp.modelo('Yamaha', ARRAY['pwx2','pwx2'], 'PW-X2', NULL, 'Yamaha PW-X / PW-X2');
SELECT pg_temp.modelo('Yamaha', ARRAY['pwte','pwte','pwserieste'], 'PW-TE', NULL, 'Yamaha PW-ST / PW-TE');

/* ---------- Shimano E8000: Rodabike360 confirma dos medidas y da los códigos de los retenes ---------- */
UPDATE repuestos r SET estado = 'coinciden', fuentes = r.fuentes || ' · Rodabike360', actualizado_en = now()
  FROM repuesto_codigos c
 WHERE c.repuesto_id = r.id AND upper(c.codigo) IN ('PLS00623', 'PLS00627') AND r.estado = 'por_verificar' AND r.verificado_en IS NULL;
UPDATE repuestos r SET nota = concat_ws(' ', r.nota, 'Rodabike360 lo llama rodamiento «derecho» del eje de bielas; EMC, «izquierdo».'), actualizado_en = now()
  FROM repuesto_codigos c
 WHERE c.repuesto_id = r.id AND upper(c.codigo) = 'PLS00620' AND r.verificado_en IS NULL;
INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden)
SELECT c.repuesto_id, 'Rodabike360', 'PLS00629', 'Retén 35×44×4 que recomienda con el kit del E8000', 2
  FROM repuesto_codigos c WHERE upper(c.codigo) = 'XC2008E'
   AND NOT EXISTS (SELECT 1 FROM repuesto_codigos x WHERE upper(x.codigo) = 'PLS00629');
UPDATE repuestos r SET estado = 'conflicto', medidas = '25×32×4 o 25×29×2', actualizado_en = now(),
       nota = concat_ws(' ', r.nota, 'Rodabike360 vende para este motor un retén PLS00628 de 25×32×4; el foro EMTB midió 25×29×2. Medir antes de pedir.')
 WHERE r.nombre = 'Retén interior (limpiador) del eje del plato' AND r.verificado_en IS NULL AND r.medidas = '25×29×2';
INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden)
SELECT r.id, 'Rodabike360', 'PLS00628', 'Retén 25×32×4 que recomienda con el kit del E8000', 1
  FROM repuestos r WHERE r.nombre = 'Retén interior (limpiador) del eje del plato' AND r.fuentes LIKE '%STEPS E8000%'
   AND NOT EXISTS (SELECT 1 FROM repuesto_codigos x WHERE upper(x.codigo) = 'PLS00628');
