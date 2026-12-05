-- Brose: el aluminio y el S Mag pasan a ser hermanos sobre una base común (piezas internas compartidas).
-- Antes, S Mag colgaba de "Brose aluminio", lo que daba a entender que era un aluminio.
-- Además se agregan los empaques, que son distintos porque las carcasas son distintas.

ALTER TABLE repuestos DROP CONSTRAINT IF EXISTS repuestos_tipo_check;
ALTER TABLE repuestos ADD CONSTRAINT repuestos_tipo_check
  CHECK (tipo IN ('bolas','agujas','rueda_libre','oring','reten','correa','engranaje','electronica','empaque','carcasa','otro'));

DO $$
DECLARE
  v_raiz INTEGER;
  v_mag INTEGER;
  v_alu INTEGER;
  v_nombre TEXT := 'Brose Drive aluminio (C, T, S)';
  v_pieza INTEGER;
  e RECORD;
BEGIN
  -- La base actual: la que tiene como variación al despiece del S Mag
  SELECT d.base_id, d.id INTO v_raiz, v_mag FROM despieces d
  WHERE d.base_id IS NOT NULL AND (d.nombre = 'Brose S Mag'
        OR EXISTS (SELECT 1 FROM motor_modelos mo JOIN motor_marcas ma ON ma.id = mo.marca_id
                   WHERE mo.despiece_id = d.id AND lower(ma.nombre) = 'brose' AND lower(mo.nombre) LIKE '%mag%'))
  ORDER BY (d.nombre = 'Brose S Mag') DESC LIMIT 1;
  IF v_raiz IS NULL THEN
    RAISE NOTICE 'No se encontró el despiece de Brose S Mag con base: no se reorganiza.';
    RETURN;
  END IF;

  -- Nueva variación para el aluminio, que hereda todo de la base
  WHILE EXISTS (SELECT 1 FROM despieces WHERE nombre = v_nombre) LOOP v_nombre := v_nombre || ' (2)'; END LOOP;
  INSERT INTO despieces (nombre, base_id, nota, foto, foto_mime, foto_ancho, foto_alto, foto_en)
  SELECT v_nombre, v_raiz, 'Carcasa de aluminio (plateada). Specialized 1.2e / 1.2 / 1.3.', foto, foto_mime, foto_ancho, foto_alto, foto_en
  FROM despieces WHERE id = v_raiz
  RETURNING id INTO v_alu;

  -- Los modelos que usaban la base pasan al aluminio
  UPDATE motor_modelos SET despiece_id = v_alu WHERE despiece_id = v_raiz;

  -- La base queda como "base común" (solo para heredar)
  UPDATE despieces SET nombre = 'Brose Drive · base común',
         nota = 'Piezas internas comunes a Brose Drive aluminio y S Mag. No se asigna a modelos: los motores usan sus variaciones.',
         actualizado_en = now()
  WHERE id = v_raiz AND NOT EXISTS (SELECT 1 FROM despieces WHERE nombre = 'Brose Drive · base común');
  UPDATE despieces SET nombre = 'Brose Drive S Mag', nota = COALESCE(nota, '') || CASE WHEN nota IS NULL THEN '' ELSE ' ' END || 'Carcasa de magnesio (negra).'
  WHERE id = v_mag AND nombre = 'Brose S Mag' AND NOT EXISTS (SELECT 1 FROM despieces WHERE nombre = 'Brose Drive S Mag');

  -- Empaques: distintos para cada carcasa
  FOR e IN SELECT * FROM (VALUES
      ('alu', 'PLB20142', 'Empaque de la tapa del motor (aluminio)', 'Corte láser. Para Brose aluminio 1.2, 1.2e, 1.3, C, S, T y TF.'),
      ('alu', 'PLB20143', 'Empaque de la tapa de la electrónica (aluminio)', 'Corte láser. Para Brose aluminio 1.2, 1.2e, 1.3, C, S, T y TF.'),
      ('mag', 'PLB20147', 'Empaque de la tapa de la correa (S Mag)', 'Va entre el motor y la tapa de la correa. Para S Mag 2.1 y 2.2. El kit de correa original E79603-103 también trae empaque de tapa.'),
      ('mag', 'PLB20148', 'Empaque de la tapa de la electrónica (S Mag)', 'Va entre el motor y la electrónica. Para S Mag 2.1 y 2.2.')
    ) AS t(cual, codigo, nombre, nota)
  LOOP
    SELECT c.repuesto_id INTO v_pieza FROM repuesto_codigos c WHERE upper(c.codigo) = e.codigo LIMIT 1;
    IF v_pieza IS NULL THEN
      INSERT INTO repuestos (nombre, tipo, estado, nota, fuentes) VALUES (e.nombre, 'empaque', 'sin_medida', e.nota, 'eBike Motor Centre')
        RETURNING id INTO v_pieza;
      INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, orden) VALUES (v_pieza, 'eBike Motor Centre', e.codigo, 1);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM despiece_piezas WHERE repuesto_id = v_pieza AND despiece_id = CASE WHEN e.cual = 'alu' THEN v_alu ELSE v_mag END) THEN
      INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, orden)
      VALUES (CASE WHEN e.cual = 'alu' THEN v_alu ELSE v_mag END, v_pieza, '+', 1, 950);
    END IF;
    v_pieza := NULL;
  END LOOP;
END $$;
