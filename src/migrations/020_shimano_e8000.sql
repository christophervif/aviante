-- 020: despiece del Shimano E8000 (Steps DU-E8000).
-- Códigos y precios: eBike Motor Centre (lista de partners nov-2025). Medidas: foro EMTB «STEPS E8000 Motor Service».
-- El modelo se busca en Marcas y modelos (cualquier modelo que diga E8000); si no existe se crea Shimano → E8000.

CREATE FUNCTION pg_temp.e8_pieza(
  p_nombre TEXT, p_tipo TEXT, p_generico TEXT, p_medidas TEXT, p_sellos TEXT, p_exclusivo BOOLEAN,
  p_estado TEXT, p_nota TEXT, p_no_confundir TEXT, p_cantidad NUMERIC, p_orden INTEGER,
  p_codigo TEXT, p_cod_fuente TEXT, p_cod_nota TEXT,
  p_precio NUMERIC, p_pvp NUMERIC, p_desc_prov TEXT,
  p_equivs TEXT[]  -- tríos: nivel, descripción, nota
) RETURNS INTEGER LANGUAGE plpgsql AS $f$
DECLARE
  v_id INTEGER;
  v_desp INTEGER;
  i INTEGER;
BEGIN
  SELECT id INTO v_desp FROM despieces WHERE nombre = 'Shimano E8000';
  -- Si la pieza ya existe por su código EMC, solo se agrega al despiece
  IF p_codigo IS NOT NULL THEN
    SELECT c.repuesto_id INTO v_id FROM repuesto_codigos c WHERE upper(replace(c.codigo,' ','')) = upper(p_codigo) LIMIT 1;
  END IF;
  IF v_id IS NULL THEN
    INSERT INTO repuestos (nombre, tipo, generico, medidas, sellos, exclusivo, estado, nota, no_confundir, fuentes)
    VALUES (p_nombre, p_tipo, p_generico, p_medidas, p_sellos, p_exclusivo, p_estado, p_nota, p_no_confundir,
            'eBike Motor Centre (código y precio) · foro EMTB «STEPS E8000 Motor Service» (medidas)')
    RETURNING id INTO v_id;
    IF p_codigo IS NOT NULL THEN
      INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden) VALUES (v_id, p_cod_fuente, p_codigo, p_cod_nota, 1);
    END IF;
    IF p_equivs IS NOT NULL THEN
      FOR i IN 1 .. array_length(p_equivs, 1) / 3 LOOP
        INSERT INTO repuesto_equivalencias (repuesto_id, nivel, descripcion, nota, orden)
        VALUES (v_id, p_equivs[i*3-2], p_equivs[i*3-1], NULLIF(p_equivs[i*3], ''), i);
      END LOOP;
    END IF;
  END IF;
  IF p_precio IS NOT NULL AND NOT EXISTS (SELECT 1 FROM repuesto_precios WHERE repuesto_id = v_id AND proveedor = 'eBike Motor Centre' AND codigo = p_codigo) THEN
    INSERT INTO repuesto_precios (repuesto_id, proveedor, codigo, descripcion, precio, moneda, precio_usd, precio_lista, fecha, nota)
    VALUES (v_id, 'eBike Motor Centre', p_codigo, p_desc_prov, p_precio, 'GBP', round(p_precio * 1.34, 2), p_pvp, DATE '2025-11-01',
            'Precio partner sin IVA, lista nov-2025. Cambio: 1 GBP = 1.34 US$.');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM despiece_piezas WHERE despiece_id = v_desp AND repuesto_id = v_id) THEN
    INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, orden) VALUES (v_desp, v_id, NULL, p_cantidad, p_orden);
  END IF;
  RETURN v_id;
END $f$;

DO $$
DECLARE
  v_marca INTEGER;
  v_desp INTEGER;
BEGIN
  -- Marca y modelo en el catálogo de motores
  IF NOT EXISTS (SELECT 1 FROM motor_modelos WHERE replace(lower(nombre), ' ', '') LIKE '%e8000%') THEN
    SELECT id INTO v_marca FROM motor_marcas WHERE lower(nombre) = 'shimano';
    IF v_marca IS NULL THEN
      INSERT INTO motor_marcas (nombre, orden) VALUES ('Shimano', (SELECT COALESCE(max(orden), 0) + 1 FROM motor_marcas))
      RETURNING id INTO v_marca;
    END IF;
    INSERT INTO motor_modelos (marca_id, nombre, nota, orden)
    VALUES (v_marca, 'E8000', 'Steps DU-E8000', (SELECT COALESCE(max(orden), 0) + 1 FROM motor_modelos WHERE marca_id = v_marca));
  END IF;

  INSERT INTO despieces (nombre, codigos_motor, nota)
  VALUES ('Shimano E8000', 'DU-E8000',
          'Medidas tomadas del foro EMTB (mecánicos que abrieron el motor) y cruzadas con los códigos de eBike Motor Centre. Las posiciones están sin numerar: ponles número cuando subas tu foto del despiece.')
  ON CONFLICT (nombre) DO NOTHING;
  SELECT id INTO v_desp FROM despieces WHERE nombre = 'Shimano E8000';
  UPDATE motor_modelos SET despiece_id = v_desp
   WHERE replace(lower(nombre), ' ', '') LIKE '%e8000%' AND despiece_id IS NULL;
END $$;

-- Rodamientos principales del cigüeñal
SELECT pg_temp.e8_pieza('Rodamiento izquierdo del cigüeñal', 'bolas', '6805 ZZ', '25×37×7',
  'ZZ: tapa metálica en las dos caras (el original es NSK 6805ZZ).', false, 'por_verificar',
  'Uno de los dos rodamientos principales del cigüeñal y de los que más fallan. Medida deducida: el foro da 6805 y 6808 como los rodamientos del cigüeñal; por la descripción y el precio de EMC este es el 6805.',
  NULL, 1, 10, 'PLS00620', 'eBike Motor Centre', 'Left hand crankshaft bearing', 4.27, 11.64, 'Left hand crankshaft bearing',
  ARRAY['original', 'NSK 6805ZZ', 'Es el que trae el motor.',
        'directo', '6805-2RS / 6805 DD (sellado de goma)', 'Mismas medidas. Protege mejor del agua y el polvo, con algo más de fricción.']);

SELECT pg_temp.e8_pieza('Rodamiento del engranaje del cigüeñal (lado derecho)', 'bolas', '6808 DD', '40×52×7',
  'DD: sello de goma en las dos caras (el original es NSK 6808DD). EMC lo vende con sello de laberinto.', false, 'por_verificar',
  'El otro rodamiento principal del cigüeñal, en el engranaje que mueve el plato. Medida deducida: por la descripción y el precio de EMC este es el 6808.',
  NULL, 1, 20, 'PLS00627', 'eBike Motor Centre', 'Crankshaft drive gear ball bearing', 8.02, 19.08, 'Crankshaft drive gear ball bearing',
  ARRAY['original', 'NSK 6808DD', 'Es el que trae el motor.',
        'directo', '6808-2RS (sellado de goma)', 'Mismas medidas y mismo tipo de sello.']);

-- Jaulas de agujas del cigüeñal
SELECT pg_temp.e8_pieza('Casquillo de agujas del cigüeñal · PLS00625', 'agujas', 'K25×29×10 o K25×29×17', '25×29×10 o 25×29×17',
  'Jaula de agujas abierta, sin sellos.', false, 'conflicto',
  'El motor lleva dos jaulas de agujas de 25×29: una angosta (9,75 mm de ancho original) y una ancha (16,6 mm original). EMC no es consistente: su lista de precios llama «interior» al PLS00625 y su web llama «interior» al PLS00626. Mide el ancho antes de pedir.',
  'No confundir con la otra jaula del cigüeñal: tienen el mismo diámetro y solo cambia el ancho.',
  1, 30, 'PLS00625', 'eBike Motor Centre', 'Lista de precios: «Crankshaft needle roller bearing inner». Web: «outer».', 2.66, 10.23, 'Crankshaft needler roller bearing inner',
  ARRAY['directo', 'K25×29×10 (jaula de agujas)', 'Si es la angosta: el original mide 9,75 mm y el de 10 mm entra con ~1 mm de holgura.',
        'directo', 'K25×29×17 (jaula de agujas)', 'Si es la ancha: el original mide 16,6 mm y el de 17 mm entra.']);

SELECT pg_temp.e8_pieza('Casquillo de agujas del cigüeñal · PLS00626', 'agujas', 'K25×29×10 o K25×29×17', '25×29×10 o 25×29×17',
  'Jaula de agujas abierta, sin sellos.', false, 'conflicto',
  'El motor lleva dos jaulas de agujas de 25×29: una angosta (9,75 mm de ancho original) y una ancha (16,6 mm original). EMC no es consistente: su web llama «interior» al PLS00626 y su lista de precios llama «interior» al PLS00625. Mide el ancho antes de pedir.',
  'No confundir con la otra jaula del cigüeñal: tienen el mismo diámetro y solo cambia el ancho.',
  1, 31, 'PLS00626', 'eBike Motor Centre', 'Web: «Crankshaft needle roller bearing, inner». Lista de precios: sin indicar lado.', 5.67, 7.50, 'Crankshaft needler roller bearing',
  ARRAY['directo', 'K25×29×10 (jaula de agujas)', 'Si es la angosta: el original mide 9,75 mm y el de 10 mm entra con ~1 mm de holgura.',
        'directo', 'K25×29×17 (jaula de agujas)', 'Si es la ancha: el original mide 16,6 mm y el de 17 mm entra.']);

-- Rodamientos de los engranajes
SELECT pg_temp.e8_pieza('Rodamiento inferior del engranaje plástico', 'bolas', '6900 ZZ', '10×22×6',
  'ZZ: tapa metálica en las dos caras. Va dentro del motor, sin riesgo de agua.', false, 'por_verificar',
  'Va en la punta del eje del engranaje plástico y solo se ve al sacar el engranaje de la carcasa. Medida deducida: el motor lleva 3 × 6900 ZZ y EMC vende 621, 622 y 623 al mismo precio.',
  'El 6900 (10×22×6) y el 6000 (10×26×8) tienen el mismo agujero de 10 mm: mide el diámetro exterior.',
  1, 40, 'PLS00621', 'eBike Motor Centre', 'Plastic drive gear lower bearing', 3.15, 4.50, 'Plastic drive gear lower bearing',
  ARRAY['directo', '6900 ZZ o 6900-2RS', 'Mismas medidas.']);

SELECT pg_temp.e8_pieza('Rodamiento superior del engranaje plástico', 'bolas', '6900 ZZ', '10×22×6',
  'ZZ: tapa metálica en las dos caras. Va dentro del motor, sin riesgo de agua.', false, 'por_verificar',
  'Medida deducida: el motor lleva 3 × 6900 ZZ y EMC vende 621, 622 y 623 al mismo precio.',
  'El 6900 (10×22×6) y el 6000 (10×26×8) tienen el mismo agujero de 10 mm: mide el diámetro exterior.',
  1, 41, 'PLS00622', 'eBike Motor Centre', 'Plastic drive gear upper bearing', 3.15, 4.50, 'Plastic drive gear upper bearing',
  ARRAY['directo', '6900 ZZ o 6900-2RS', 'Mismas medidas.']);

SELECT pg_temp.e8_pieza('Rodamiento pequeño del engranaje metálico', 'bolas', '6900 ZZ', '10×22×6',
  'ZZ: tapa metálica en las dos caras. Va dentro del motor, sin riesgo de agua.', false, 'por_verificar',
  'Medida deducida: el motor lleva 3 × 6900 ZZ y EMC vende 621, 622 y 623 al mismo precio.',
  'El 6900 (10×22×6) y el 6000 (10×26×8) tienen el mismo agujero de 10 mm: mide el diámetro exterior.',
  1, 42, 'PLS00623', 'eBike Motor Centre', 'Metal drive gear small bearing', 3.15, 4.50, 'Metal drive gear small bearing',
  ARRAY['directo', '6900 ZZ o 6900-2RS', 'Mismas medidas.']);

SELECT pg_temp.e8_pieza('Rodamiento grande del engranaje metálico pequeño', 'bolas', '6000 ZZ', '10×26×8',
  'ZZ: tapa metálica en las dos caras. Va dentro del motor, sin riesgo de agua.', false, 'por_verificar',
  'Medida deducida: el motor lleva un solo 6000 ZZ y EMC llama «grande» a este.',
  'El 6000 (10×26×8) y el 6900 (10×22×6) tienen el mismo agujero de 10 mm: mide el diámetro exterior.',
  1, 43, 'PLS00624', 'eBike Motor Centre', 'Large bearing for small drive gear', 1.49, 5.20, 'Large bearing for small drive gear',
  ARRAY['directo', '6000 ZZ o 6000-2RS', 'Mismas medidas.']);

-- Retenes y embrague (EMC no los vende)
SELECT pg_temp.e8_pieza('Retén exterior del eje del plato', 'reten', 'Retén de doble labio 35×44×4 (sin resorte)', '35×44×4',
  'Doble labio, sin resorte.', false, 'por_verificar',
  'Original NOK XC2008E, poco común. EMC no lo vende.',
  NULL, 1, 60, 'XC2008E', 'NOK (fabricante)', 'Según el foro EMTB', NULL, NULL, NULL,
  ARRAY['original', 'NOK XC2008E', '',
        'directo', 'Yamaha PLN242048', 'El foro EMTB lo da como idéntico y es más fácil de conseguir.']);

SELECT pg_temp.e8_pieza('Retén interior (limpiador) del eje del plato', 'reten', 'Retén tipo VC 25×29×2 (sin resorte)', '25×29×2',
  'Labio limpiador, sin resorte.', true, 'por_verificar',
  'Fabricante NOK, código desconocido; muy difícil de conseguir. Va pegado a la jaula de agujas ancha. EMC no lo vende.',
  NULL, 1, 61, NULL, NULL, NULL, NULL, NULL, NULL, NULL);

SELECT pg_temp.e8_pieza('Embrague unidireccional (rueda libre)', 'rueda_libre', NULL, NULL,
  NULL, true, 'sin_medida',
  'Lo fabrica Tsubaki solo para Shimano y no se vende suelto. El kit de EMC no lo incluye.',
  NULL, 1, 70, NULL, NULL, NULL, NULL, NULL, NULL, NULL);
