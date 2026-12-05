-- 018: Brose aluminio y Brose S Mag pasan a ser despieces (catálogos) independientes,
-- como en ebikemotorcentre.com. Las piezas que comparten siguen siendo la misma ficha
-- de repuesto (la ficha muestra en qué motores va). Se elimina "Brose Drive · base común".
DO $$
DECLARE
  v_base INTEGER;
  v_hija RECORD;
BEGIN
  SELECT id INTO v_base FROM despieces WHERE nombre = 'Brose Drive · base común';
  IF v_base IS NULL THEN RETURN; END IF;

  -- Si alguien armó variaciones de segundo nivel, no se toca nada
  IF EXISTS (SELECT 1 FROM despieces n JOIN despieces h ON n.base_id = h.id WHERE h.base_id = v_base) THEN
    RAISE NOTICE '018: hay variaciones de variaciones bajo la base común; no se separa';
    RETURN;
  END IF;

  FOR v_hija IN SELECT id FROM despieces WHERE base_id = v_base LOOP
    -- 1) Copiar las filas de la base que la variación hereda tal cual
    INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, nota, codigo_motor, orden)
    SELECT v_hija.id, b.repuesto_id, b.posicion, b.cantidad, b.nota, b.codigo_motor, b.orden
      FROM despiece_piezas b
     WHERE b.despiece_id = v_base AND NOT b.quitar AND b.repuesto_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM despiece_piezas o
                        WHERE o.despiece_id = v_hija.id AND o.reemplaza_id = b.id);
    -- 2) Las quitadas desaparecen; las cambiadas quedan como filas propias
    DELETE FROM despiece_piezas WHERE despiece_id = v_hija.id AND quitar;
    UPDATE despiece_piezas SET reemplaza_id = NULL WHERE despiece_id = v_hija.id;
    UPDATE despieces SET base_id = NULL, actualizado_en = now() WHERE id = v_hija.id;
  END LOOP;

  -- 3) La base común ya no sirve: se borra si no tiene modelos asignados
  IF NOT EXISTS (SELECT 1 FROM motor_modelos WHERE despiece_id = v_base) THEN
    DELETE FROM despieces WHERE id = v_base;
  ELSE
    UPDATE despieces SET nombre = 'Brose Drive (antigua base común)' WHERE id = v_base;
  END IF;
END $$;
