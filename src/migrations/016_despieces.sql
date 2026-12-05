-- Despieces compartidos: varios modelos de tu catálogo (Marcas y modelos) usan la misma lista de piezas.
-- Un despiece puede ser variación de otro: hereda todo y solo guarda lo que cambia
-- (otra pieza, otra posición o cantidad, un código distinto en ese motor, piezas quitadas o agregadas).
-- Convierte lo cargado en 015 sin perder verificaciones, fotos ni SKUs.

CREATE TABLE despieces (
  id             SERIAL PRIMARY KEY,
  nombre         TEXT NOT NULL UNIQUE,
  base_id        INTEGER REFERENCES despieces(id) ON DELETE RESTRICT,  -- variación de otro despiece
  codigos_motor  TEXT,                                               -- códigos del motor completo que usan este despiece
  nota           TEXT,
  foto           BYTEA,
  foto_mime      TEXT,
  foto_ancho     INTEGER,
  foto_alto      INTEGER,
  foto_en        TIMESTAMPTZ,
  creado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Filas del despiece. En un despiece raíz: cada pieza con su posición.
-- En una variación: reemplaza_id apunta a la fila heredada que cambia (o quita, con quitar = TRUE);
-- sin reemplaza_id es una pieza agregada.
CREATE TABLE despiece_piezas (
  id           SERIAL PRIMARY KEY,
  despiece_id  INTEGER NOT NULL REFERENCES despieces(id) ON DELETE CASCADE,
  repuesto_id  INTEGER REFERENCES repuestos(id) ON DELETE CASCADE,
  posicion     TEXT,
  cantidad     NUMERIC(6,2) NOT NULL DEFAULT 1,
  nota         TEXT,
  codigo_motor TEXT,                                                  -- número de parte de la pieza en este motor
  orden        INTEGER NOT NULL DEFAULT 0,
  reemplaza_id INTEGER REFERENCES despiece_piezas(id) ON DELETE CASCADE,
  quitar       BOOLEAN NOT NULL DEFAULT FALSE,
  CHECK (quitar = FALSE OR reemplaza_id IS NOT NULL),
  CHECK (quitar = TRUE OR repuesto_id IS NOT NULL)
);
CREATE INDEX despiece_piezas_despiece ON despiece_piezas (despiece_id);
CREATE INDEX despiece_piezas_repuesto ON despiece_piezas (repuesto_id);

ALTER TABLE motor_modelos ADD COLUMN IF NOT EXISTS despiece_id INTEGER REFERENCES despieces(id) ON DELETE SET NULL;

-- Convierte un despiece raíz en variación de otro despiece raíz: deja solo las diferencias.
CREATE OR REPLACE FUNCTION despiece_hacer_variacion(p_derivado INTEGER, p_base INTEGER) RETURNS VOID AS $$
DECLARE
  d RECORD;
  b RECORD;
BEGIN
  IF p_derivado = p_base THEN RAISE EXCEPTION 'Un despiece no puede ser variación de sí mismo'; END IF;
  IF EXISTS (SELECT 1 FROM despieces WHERE id = p_base AND base_id IS NOT NULL) THEN
    RAISE EXCEPTION 'La base debe ser un despiece raíz (no una variación)';
  END IF;
  IF EXISTS (SELECT 1 FROM despiece_piezas WHERE despiece_id = p_derivado AND (reemplaza_id IS NOT NULL OR quitar)) THEN
    RAISE EXCEPTION 'El despiece ya tiene cambios de variación';
  END IF;
  CREATE TEMP TABLE IF NOT EXISTS _emparejadas (base_fila INTEGER, der_fila INTEGER) ON COMMIT DROP;
  DELETE FROM _emparejadas;

  -- 1) misma pieza: se empareja (primero la de igual posición)
  FOR d IN SELECT * FROM despiece_piezas WHERE despiece_id = p_derivado ORDER BY orden, id LOOP
    SELECT bp.* INTO b FROM despiece_piezas bp
      WHERE bp.despiece_id = p_base AND bp.repuesto_id = d.repuesto_id
        AND bp.id NOT IN (SELECT base_fila FROM _emparejadas)
      ORDER BY (COALESCE(bp.posicion, '') = COALESCE(d.posicion, '')) DESC, bp.orden, bp.id LIMIT 1;
    IF FOUND THEN
      INSERT INTO _emparejadas VALUES (b.id, d.id);
      IF COALESCE(b.posicion, '') = COALESCE(d.posicion, '') AND b.cantidad = d.cantidad
         AND COALESCE(b.nota, '') = COALESCE(d.nota, '') AND COALESCE(b.codigo_motor, '') = COALESCE(d.codigo_motor, '') THEN
        DELETE FROM despiece_piezas WHERE id = d.id;                 -- igual: se hereda
      ELSE
        UPDATE despiece_piezas SET reemplaza_id = b.id WHERE id = d.id;  -- cambia posición, cantidad o código
      END IF;
    END IF;
  END LOOP;

  -- 2) piezas distintas del mismo tipo (por ejemplo, la correa): una reemplaza a la otra
  FOR b IN SELECT bp.* FROM despiece_piezas bp JOIN repuestos r ON r.id = bp.repuesto_id
           WHERE bp.despiece_id = p_base AND bp.id NOT IN (SELECT base_fila FROM _emparejadas) ORDER BY bp.orden, bp.id LOOP
    SELECT dp.* INTO d FROM despiece_piezas dp JOIN repuestos r ON r.id = dp.repuesto_id
      WHERE dp.despiece_id = p_derivado AND dp.reemplaza_id IS NULL
        AND dp.id NOT IN (SELECT der_fila FROM _emparejadas)
        AND r.tipo = (SELECT tipo FROM repuestos WHERE id = b.repuesto_id)
      ORDER BY dp.orden, dp.id LIMIT 1;
    IF FOUND THEN
      INSERT INTO _emparejadas VALUES (b.id, d.id);
      UPDATE despiece_piezas SET reemplaza_id = b.id WHERE id = d.id;
    ELSE
      -- 3) la base la tiene y la variación no: se quita
      INSERT INTO despiece_piezas (despiece_id, reemplaza_id, quitar, orden) VALUES (p_derivado, b.id, TRUE, b.orden);
    END IF;
  END LOOP;

  UPDATE despieces SET base_id = p_base, actualizado_en = now() WHERE id = p_derivado;
END;
$$ LANGUAGE plpgsql;

/* ---------- Convertir lo cargado: modelos con la misma lista de piezas comparten un despiece ---------- */
DO $$
DECLARE
  g RECORD;
  nuevo INTEGER;
  nombre_d TEXT;
  primero INTEGER;
BEGIN
  FOR g IN
    WITH firmas AS (
      SELECT u.modelo_id,
             string_agg(u.repuesto_id || ':' || COALESCE(u.posicion, '') || ':' || u.cantidad || ':' || COALESCE(u.nota, ''), ','
                        ORDER BY u.repuesto_id, u.posicion, u.cantidad) AS firma
      FROM repuesto_ubicaciones u GROUP BY u.modelo_id)
    SELECT f.firma,
           array_agg(mo.id ORDER BY ma.orden, mo.orden, mo.id) AS modelos,
           array_agg(ma.nombre || ' ' || mo.nombre ORDER BY ma.orden, mo.orden, mo.id) AS nombres,
           bool_or(lower(ma.nombre) = 'brose' AND lower(mo.nombre) = 'drive s mag') AS es_mag,
           bool_or(lower(ma.nombre) = 'brose' AND lower(mo.nombre) IN ('drive s', 'drive c', 'drive t')) AS es_alu,
           bool_or(lower(ma.nombre) = 'yamaha' AND lower(mo.nombre) IN ('pw', 'pw-se')) AS es_pw
    FROM firmas f JOIN motor_modelos mo ON mo.id = f.modelo_id JOIN motor_marcas ma ON ma.id = mo.marca_id
    GROUP BY f.firma
  LOOP
    nombre_d := CASE
      WHEN g.es_mag THEN 'Brose S Mag'
      WHEN g.es_alu THEN 'Brose aluminio (C, T, S)'
      WHEN g.es_pw THEN 'Yamaha PW / PW-SE'
      ELSE g.nombres[1] END;
    WHILE EXISTS (SELECT 1 FROM despieces WHERE nombre = nombre_d) LOOP nombre_d := nombre_d || ' (2)'; END LOOP;
    INSERT INTO despieces (nombre, nota) VALUES (nombre_d,
      CASE WHEN array_length(g.modelos, 1) > 1 THEN 'Compartido por: ' || array_to_string(g.nombres, ', ') || '.' END)
      RETURNING id INTO nuevo;
    primero := g.modelos[1];
    INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, nota, orden)
      SELECT nuevo, u.repuesto_id, u.posicion, u.cantidad, u.nota, u.orden
      FROM repuesto_ubicaciones u WHERE u.modelo_id = primero ORDER BY u.orden, u.id;
    UPDATE motor_modelos SET despiece_id = nuevo WHERE id = ANY (g.modelos);
    -- La foto del despiece pasa al despiece compartido (la más reciente de sus modelos)
    UPDATE despieces d SET foto = x.foto, foto_mime = x.foto_mime, foto_ancho = x.foto_ancho, foto_alto = x.foto_alto, foto_en = x.actualizado_en
      FROM (SELECT * FROM repuesto_despieces WHERE modelo_id = ANY (g.modelos) ORDER BY actualizado_en DESC LIMIT 1) x
      WHERE d.id = nuevo;
  END LOOP;

  -- Brose S Mag: variación de Brose aluminio (cambian correa y posiciones)
  IF EXISTS (SELECT 1 FROM despieces WHERE nombre = 'Brose S Mag') AND EXISTS (SELECT 1 FROM despieces WHERE nombre = 'Brose aluminio (C, T, S)') THEN
    PERFORM despiece_hacer_variacion((SELECT id FROM despieces WHERE nombre = 'Brose S Mag'),
                                     (SELECT id FROM despieces WHERE nombre = 'Brose aluminio (C, T, S)'));
  END IF;
END $$;

-- Códigos del motor completo (para reconocer qué motor está en la mesa)
UPDATE despieces SET codigos_motor = 'E01680 (vertical) · E06855 (horizontal) · Remanufacturados de fábrica: G74104-100 (vertical), G74105 (horizontal)'
WHERE nombre = 'Brose S Mag' AND codigos_motor IS NULL;

-- Las tablas anteriores quedan como respaldo de la conversión
ALTER TABLE repuesto_ubicaciones RENAME TO respaldo_015_repuesto_ubicaciones;
ALTER TABLE repuesto_despieces RENAME TO respaldo_015_repuesto_despieces;
