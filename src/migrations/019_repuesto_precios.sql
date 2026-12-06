-- 019: proveedores y precios por pieza (varios por pieza, precio original + USD)
-- y carga de la lista de partners de eBike Motor Centre (nov-2025, V5). Tipo de cambio usado: 1 GBP = 1.34 USD.
ALTER TABLE repuestos DROP CONSTRAINT IF EXISTS repuestos_tipo_check;
ALTER TABLE repuestos ADD CONSTRAINT repuestos_tipo_check CHECK (tipo IN
  ('bolas','agujas','rueda_libre','oring','reten','correa','engranaje','electronica','empaque','carcasa','seguro','buje','arandela','otro'));

CREATE TABLE IF NOT EXISTS repuesto_precios (
  id           SERIAL PRIMARY KEY,
  repuesto_id  INTEGER NOT NULL REFERENCES repuestos(id) ON DELETE CASCADE,
  proveedor    TEXT NOT NULL,
  codigo       TEXT,                 -- código del proveedor
  descripcion  TEXT,                 -- cómo lo llama el proveedor
  precio       NUMERIC(12,2) NOT NULL CHECK (precio >= 0),
  moneda       TEXT NOT NULL DEFAULT 'USD',
  precio_usd   NUMERIC(12,2) CHECK (precio_usd >= 0),
  precio_lista NUMERIC(12,2) CHECK (precio_lista >= 0),  -- precio al público (PVP / RRP) del proveedor
  fecha        DATE,                 -- fecha de la lista o cotización
  nota         TEXT,
  creado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS repuesto_precios_repuesto ON repuesto_precios (repuesto_id);
CREATE INDEX IF NOT EXISTS repuesto_precios_codigo ON repuesto_precios (upper(replace(codigo, ' ', '')));

CREATE TEMP TABLE _emc (codigo_portal TEXT, codigo TEXT, descripcion TEXT, precio NUMERIC, pvp NUMERIC, nota TEXT) ON COMMIT DROP;

INSERT INTO _emc VALUES
  ('PLB00515','PLB00515','Performance Line / CX Drive gear small clutch needle roller bearing',8.20,14.45,NULL),
  ('PLB00516','PLB00516','Performance Line / CX Freewheel gear needle roller bearing',3.29,6.88,NULL),
  ('PLB00517','PLB00517','Performance Line / CX Freewheel needle roller clutch bearing',8.50,24.06,NULL),
  ('PLB00518','PLB00518','Performance Line / CX Main motor bearing',9.20,13.75,NULL),
  ('PLB00519','PLB00519','Performance Line / CX Idler gear small bearing',7.68,10.36,NULL),
  ('PLB00520','PLB00520','Performance Line / CX Right hand crankshaft bearing 21.5x37x9mm',4.95,22.00,NULL),
  ('PLB00521','PLB00521','Performance Line / CX Left-hand crankshaft bearing 21.5x42x12mm',4.82,18.33,NULL),
  ('PLB00522','PLB00522','Performance Line/CX Transfer gear small bearing',3.55,4.13,NULL),
  ('PLB00523','PLB00523','Performance Line / CX Gear cluster deep groove ball bearing',2.57,6.88,NULL),
  ('PLB00524','PLB00524','Performance Line / CX Gear cluster needle roller bearing',2.47,8.62,NULL),
  ('PLB00528','PLB00528','Performance Line / CX Drive sprocket O-ring',0.21,1.14,NULL),
  ('PLB00529','PLB00529','Performance Line / CX Crankshaft O-rings (pair)',0.42,2.24,NULL),
  ('PLB00530','PLB00530','Performance Line / CX Crankshaft seal. protection for the right-hand crankshaft bearing',5.68,7.92,NULL),
  ('PLB30520','PLB30520','Right hand crankshaft bearing',6.18,15.00,NULL),
  ('PLB30521','PLB30521','Left hand crankshaft bearing',10.20,16.67,NULL),
  ('PLB30522','PLB30522','Freewheel clutch bearing',25.33,30.95,NULL),
  ('PLB30523','PLB30523','Armature support bearing right',1.45,4.82,NULL),
  ('PLB30524','PLB30524','Armature support bearing left',4.59,8.00,NULL),
  ('PLB30525','PLB30525','Crankshaft O-ring',0.68,1.14,NULL),
  ('PLB30526','PLB30526','Sprocket carrier O-ring',0.68,1.14,NULL),
  ('PLB40520','PLB40520','Righ hand crankshaft bearing',6.18,16.00,NULL),
  ('PLB40521','PLB40521','Left hand crankshaft bearing',4.95,18.33,NULL),
  ('PLB40522','PLB40522','Motor drive gear support bearing case side',1.49,5.20,NULL),
  ('PLB40523','PLB40523','Armature support bearing left',2.99,7.33,NULL),
  ('PLB40524','PLB40524','Drive gear bearing lower housing "small" (fitted to early Gen 4 motors)',2.58,4.23,NULL),
  ('PLB40525','PLB40525','Transfer gear shaft needler bearing, lower housing',7.48,12.72,NULL),
  ('PLB40526','PLB40526','Gear shaft needle bearing, lower housing',7.46,12.72,NULL),
  ('PLB40527','PLB40527','Drive gear support bearing for right hand motor cover',1.49,5.20,NULL),
  ('PLB40528','PLB40528','Steel drive gear sprag bearing',39.27,46.18,NULL),
  ('PLB40529','PLB40529','Lower armature bearing support o-ring',0.28,1.14,NULL),
  ('PLB40530','PLB40530','Sprocket carrier o-ring internal',0.21,1.14,NULL),
  ('PLB40531','PLB40531','O-ring gear shaft small',0.68,1.14,NULL),
  ('PLB40532','PLB40532','O-ring left hand crankshaft',0.68,1.14,NULL),
  ('PLB20121','PLB20121','Left hand crankshaft bearing',5.37,20.44,NULL),
  ('PLB20122','PLB20122','Right hand crankshaft bearing',9.21,24.11,NULL),
  ('PLB20123','PLB20123','Inner crankshat bearing',4.37,8.42,NULL),
  ('PLB20124','PLB20124','Crankshaft belt drive gear bearing',9.19,32.50,NULL),
  ('PLB20125','PLB20125','Crankshaft small needle roller',3.29,14.50,NULL),
  ('PLB20126','PLB20126','Drive gear sprag bearing (steel)',15.22,30.16,NULL),
  ('PLB20126','PLB20126A','Upgraded sprag clutch bearing drive pulley',23.87,NULL,'Versión mejorada (upgraded sprag clutch). Sirve en Brose C, T, S y S Mag.'),
  ('PLB20127','PLB20127','Crankshaft sprag bearing (steel)',19.96,33.26,NULL),
  ('PLB20127','PLB20127A','Upgraded sprag clutch bering crankshaft',24.23,NULL,'Versión mejorada (upgraded sprag clutch). Sirve en Brose C, T, S y S Mag.'),
  ('PLB20140','PLB20140','Motor drive belt kit',39.72,70.83,NULL),
  ('PLB20141','PLB20141','Motor drive belt kit (S-Mag)',49.04,82.50,NULL),
  ('PLB20142','PLB20142','Genuine Brose belt cover gasket',3.92,11.55,NULL),
  ('PLB20143','PLB20143','Genuine Brose ECU cover gasket',2.65,11.55,NULL),
  ('PLB20144','PLB20144','Right hand crankshaft inner seal',2.57,5.10,NULL),
  ('PLB20145','PLB20145','Right hand crankshaft bearing seal',1.07,5.15,NULL),
  ('PLB20147','PLB20147','Brose Genuine belt cover gasket',7.89,11.55,NULL),
  ('PLB20148','PLB20148','Brose Genuine ECU cover gasket',4.73,11.55,NULL),
  ('PLI00220','PLI00220','Right hand crankshaft bearing',5.34,24.63,NULL),
  ('PLI00221','PLI00221','Left hand crankshaft bearing',6.69,12.93,NULL),
  ('PLI00222','PLI00222','Drive gear clutch bearing',3.36,7.79,NULL),
  ('PLI00223','PLI00223','Drive gear shaft support bearing',1.45,4.82,NULL),
  ('PLI00224','PLI00224','Crankshaft needle roller bearing',2.83,11.88,NULL),
  ('PLI00225','PLI00225','Electric motor shaft support bearing (motor cover side)',1.45,4.82,NULL),
  ('PLI00226','PLI00226','Electric motor shaft bearing',2.46,5.28,NULL),
  ('PLI00227','PLI00227','Electric motor cover plate bearing',3.97,6.19,NULL),
  ('PLI00228','PLI00228','Crankshaft seal',2.06,3.44,NULL),
  ('PLI00229','PLI00229','Left hand cranks bearing o-ring',1.11,1.85,NULL),
  ('PLI00230','PLI00230','Right hand cranks bearing o-ring',1.11,1.85,NULL),
  ('PLP00320','PLP00320','Right hand crankshaft bearing',5.34,24.63,NULL),
  ('PLP00321','PLP00321','Left hand crankshaft bearing',6.69,12.93,NULL),
  ('PLP00322','PLP00322','Motor gear drive shaft bearing',6.69,12.93,NULL),
  ('PLP00323','PLP00323','Motor shaft support bearing',1.45,4.82,NULL),
  ('PLP00324','PLP00324','Drive gear clutch bearing',3.26,11.90,NULL),
  ('PLP00325','PLP00325','Crankshaft seal',2.06,3.44,NULL),
  ('PLP00326','PLP00326','Left hand crank bearing o-ring',1.11,1.85,NULL),
  ('PLP00327','PLP00327','Right hand crank bearing o-ring',1.11,1.85,NULL),
  ('PLP00328','PLP00328','Crankshaft needle roller bearing',2.83,11.88,NULL),
  ('PLY00420','PLY00420','Right hand crankshaft bearing',5.34,24.63,NULL),
  ('PLY00421','PLY00421','Left hand crankshaft bearing',6.69,12.93,NULL),
  ('PLY00422','PLY00422','Drive gear shaft case bearing',5.06,8.03,NULL),
  ('PLY00424','PLY00424','Drive gear shaft clutch bearing',3.26,11.90,NULL),
  ('PLY00425','PLY00425','Crankshaft seal',2.06,3.44,NULL),
  ('PLY00426','PLY00426','Left hand crank bearing o-ring',1.11,1.85,NULL),
  ('PLY00427','PLY00427','Right hand cranks bearing o-ring',1.11,1.85,NULL),
  ('PLB20129','PLB20129','Motor drive bearing outer 608 ZZ',3.62,4.82,'Versión para Brose C, T y S (aluminio): 608 ZZ.'),
  ('PLB20129','PLB20129','Motor armature bearing outer 608 EF FvLLU',3.26,4.82,'Versión para Brose S Mag: 608 EF FvLLU.'),
  ('PLY00423','PLY00423A','Electric motor shaft support bearing',1.45,4.82,'A: eje del motor.'),
  ('PLY00423','PLY00423B','Drive gear shaft support bearing',1.45,4.82,'B: eje del engranaje.'),
  ('PLB00531','PLB00531','Performance Line / CX LHS Circlip (Thin) 1.5mm',0.47,1.46,NULL),
  ('PLB00532','PLB00532','Performance Line / CX LHS Stainless bearing protection',0.40,1.50,NULL),
  ('PLB00533','PLB00533','Performance Line / CX Crankshaft gear thrust washer (Pair)',0.75,1.75,NULL),
  ('PLB00534','PLB00534','Performance Line / CX Motor circlip set (8 pcs)',2.45,6.25,NULL),
  ('PLB00535','PLB00535','Performance Line / CX Crankshaft inner circlip',0.26,1.25,NULL),
  ('PLB00536','PLB00536','Performance Line / CX Shield kit for left hand crankshaft bearing',0.65,2.71,NULL),
  ('PLA00921','PLA00921','Performance Line / CX Outer crankshaft circlip thick 2mm Pair',1.20,4.62,'En la sección «Other» de la misma lista figura a £1.00.'),
  ('PLA00922','PLA00922','Performance Line / CX Motor damping film kit',3.27,7.48,NULL),
  ('PLB40533','PLB40533','Sprocket carrier o-ring external',0.68,1.14,NULL),
  ('PLB40534','PLB40534','Drive gear bearing lower housing "large" Now included in overhaul kit',4.74,7.58,NULL),
  ('PLB40600','PLB40600','Torque Tube Seal',8.42,15.70,NULL),
  ('PLB40601','PLB40601','Oilite Bronze Bush',15.52,24.24,NULL),
  ('PLB40602','PLB40602','Plastic Self Lubricating Bush X 2',14.40,24.00,NULL),
  ('PLB20146','PLB20146','Outer crank bearing seal left (X-ring seal) - Pair',2.50,4.00,NULL),
  ('PLB20149','PLB20149','ECU screw copper washer',0.66,0.88,NULL);

DO $$
DECLARE v_id INTEGER;
BEGIN
  IF EXISTS (SELECT 1 FROM repuesto_codigos WHERE upper(replace(codigo,' ','')) = 'PLB00531') THEN RETURN; END IF;
  INSERT INTO repuestos (nombre, tipo, estado, nota, fuentes)
  VALUES ('Circlip izquierdo delgado (1,5 mm)', 'seguro', 'sin_medida', NULL, 'Lista de partners eBike Motor Centre (nov-2025)')
  RETURNING id INTO v_id;
  INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden) VALUES (v_id, 'eBike Motor Centre', 'PLB00531', 'Performance Line / CX LHS Circlip (Thin) 1.5mm', 1);
  INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, orden)
  SELECT DISTINCT p.despiece_id, v_id, '+', 1, 960
    FROM despiece_piezas p JOIN repuesto_codigos c ON c.repuesto_id = p.repuesto_id
   WHERE upper(replace(c.codigo,' ','')) = 'PLB00517' AND NOT p.quitar;
END $$;

DO $$
DECLARE v_id INTEGER;
BEGIN
  IF EXISTS (SELECT 1 FROM repuesto_codigos WHERE upper(replace(codigo,' ','')) = 'PLB00532') THEN RETURN; END IF;
  INSERT INTO repuestos (nombre, tipo, estado, nota, fuentes)
  VALUES ('Protector inoxidable del rodamiento izquierdo', 'otro', 'sin_medida', NULL, 'Lista de partners eBike Motor Centre (nov-2025)')
  RETURNING id INTO v_id;
  INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden) VALUES (v_id, 'eBike Motor Centre', 'PLB00532', 'Performance Line / CX LHS Stainless bearing protection', 1);
  INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, orden)
  SELECT DISTINCT p.despiece_id, v_id, '+', 1, 960
    FROM despiece_piezas p JOIN repuesto_codigos c ON c.repuesto_id = p.repuesto_id
   WHERE upper(replace(c.codigo,' ','')) = 'PLB00517' AND NOT p.quitar;
END $$;

DO $$
DECLARE v_id INTEGER;
BEGIN
  IF EXISTS (SELECT 1 FROM repuesto_codigos WHERE upper(replace(codigo,' ','')) = 'PLB00533') THEN RETURN; END IF;
  INSERT INTO repuestos (nombre, tipo, estado, nota, fuentes)
  VALUES ('Arandelas de empuje del engranaje del cigüeñal (par)', 'arandela', 'sin_medida', NULL, 'Lista de partners eBike Motor Centre (nov-2025)')
  RETURNING id INTO v_id;
  INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden) VALUES (v_id, 'eBike Motor Centre', 'PLB00533', 'Performance Line / CX Crankshaft gear thrust washer (Pair)', 1);
  INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, orden)
  SELECT DISTINCT p.despiece_id, v_id, '+', 1, 960
    FROM despiece_piezas p JOIN repuesto_codigos c ON c.repuesto_id = p.repuesto_id
   WHERE upper(replace(c.codigo,' ','')) = 'PLB00517' AND NOT p.quitar;
END $$;

DO $$
DECLARE v_id INTEGER;
BEGIN
  IF EXISTS (SELECT 1 FROM repuesto_codigos WHERE upper(replace(codigo,' ','')) = 'PLB00534') THEN RETURN; END IF;
  INSERT INTO repuestos (nombre, tipo, estado, nota, fuentes)
  VALUES ('Juego de circlips del motor (8 piezas)', 'seguro', 'sin_medida', NULL, 'Lista de partners eBike Motor Centre (nov-2025)')
  RETURNING id INTO v_id;
  INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden) VALUES (v_id, 'eBike Motor Centre', 'PLB00534', 'Performance Line / CX Motor circlip set (8 pcs)', 1);
  INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, orden)
  SELECT DISTINCT p.despiece_id, v_id, '+', 1, 960
    FROM despiece_piezas p JOIN repuesto_codigos c ON c.repuesto_id = p.repuesto_id
   WHERE upper(replace(c.codigo,' ','')) = 'PLB00517' AND NOT p.quitar;
END $$;

DO $$
DECLARE v_id INTEGER;
BEGIN
  IF EXISTS (SELECT 1 FROM repuesto_codigos WHERE upper(replace(codigo,' ','')) = 'PLB00535') THEN RETURN; END IF;
  INSERT INTO repuestos (nombre, tipo, estado, nota, fuentes)
  VALUES ('Circlip interior del cigüeñal', 'seguro', 'sin_medida', NULL, 'Lista de partners eBike Motor Centre (nov-2025)')
  RETURNING id INTO v_id;
  INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden) VALUES (v_id, 'eBike Motor Centre', 'PLB00535', 'Performance Line / CX Crankshaft inner circlip', 1);
  INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, orden)
  SELECT DISTINCT p.despiece_id, v_id, '+', 1, 960
    FROM despiece_piezas p JOIN repuesto_codigos c ON c.repuesto_id = p.repuesto_id
   WHERE upper(replace(c.codigo,' ','')) = 'PLB00517' AND NOT p.quitar;
END $$;

DO $$
DECLARE v_id INTEGER;
BEGIN
  IF EXISTS (SELECT 1 FROM repuesto_codigos WHERE upper(replace(codigo,' ','')) = 'PLB00536') THEN RETURN; END IF;
  INSERT INTO repuestos (nombre, tipo, estado, nota, fuentes)
  VALUES ('Kit de protección del rodamiento izquierdo del cigüeñal', 'otro', 'sin_medida', NULL, 'Lista de partners eBike Motor Centre (nov-2025)')
  RETURNING id INTO v_id;
  INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden) VALUES (v_id, 'eBike Motor Centre', 'PLB00536', 'Performance Line / CX Shield kit for left hand crankshaft bearing', 1);
  INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, orden)
  SELECT DISTINCT p.despiece_id, v_id, '+', 1, 960
    FROM despiece_piezas p JOIN repuesto_codigos c ON c.repuesto_id = p.repuesto_id
   WHERE upper(replace(c.codigo,' ','')) = 'PLB00517' AND NOT p.quitar;
END $$;

DO $$
DECLARE v_id INTEGER;
BEGIN
  IF EXISTS (SELECT 1 FROM repuesto_codigos WHERE upper(replace(codigo,' ','')) = 'PLA00921') THEN RETURN; END IF;
  INSERT INTO repuestos (nombre, tipo, estado, nota, fuentes)
  VALUES ('Circlips exteriores del cigüeñal, gruesos 2 mm (par)', 'seguro', 'sin_medida', NULL, 'Lista de partners eBike Motor Centre (nov-2025)')
  RETURNING id INTO v_id;
  INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden) VALUES (v_id, 'eBike Motor Centre', 'PLA00921', 'Performance Line / CX Outer crankshaft circlip thick 2mm Pair', 1);
  INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, orden)
  SELECT DISTINCT p.despiece_id, v_id, '+', 1, 960
    FROM despiece_piezas p JOIN repuesto_codigos c ON c.repuesto_id = p.repuesto_id
   WHERE upper(replace(c.codigo,' ','')) = 'PLB00517' AND NOT p.quitar;
END $$;

DO $$
DECLARE v_id INTEGER;
BEGIN
  IF EXISTS (SELECT 1 FROM repuesto_codigos WHERE upper(replace(codigo,' ','')) = 'PLA00922') THEN RETURN; END IF;
  INSERT INTO repuestos (nombre, tipo, estado, nota, fuentes)
  VALUES ('Film amortiguador del motor', 'otro', 'sin_medida', NULL, 'Lista de partners eBike Motor Centre (nov-2025)')
  RETURNING id INTO v_id;
  INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden) VALUES (v_id, 'eBike Motor Centre', 'PLA00922', 'Performance Line / CX Motor damping film kit', 1);
  INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, orden)
  SELECT DISTINCT p.despiece_id, v_id, '+', 1, 960
    FROM despiece_piezas p JOIN repuesto_codigos c ON c.repuesto_id = p.repuesto_id
   WHERE upper(replace(c.codigo,' ','')) = 'PLB00517' AND NOT p.quitar;
END $$;

DO $$
DECLARE v_id INTEGER;
BEGIN
  IF EXISTS (SELECT 1 FROM repuesto_codigos WHERE upper(replace(codigo,' ','')) = 'PLB40533') THEN RETURN; END IF;
  INSERT INTO repuestos (nombre, tipo, estado, nota, fuentes)
  VALUES ('O-ring exterior del portaplato', 'oring', 'sin_medida', NULL, 'Lista de partners eBike Motor Centre (nov-2025)')
  RETURNING id INTO v_id;
  INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden) VALUES (v_id, 'eBike Motor Centre', 'PLB40533', 'Sprocket carrier o-ring external', 1);
  INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, orden)
  SELECT DISTINCT p.despiece_id, v_id, '+', 1, 960
    FROM despiece_piezas p JOIN repuesto_codigos c ON c.repuesto_id = p.repuesto_id
   WHERE upper(replace(c.codigo,' ','')) = 'PLB40528' AND NOT p.quitar;
END $$;

DO $$
DECLARE v_id INTEGER;
BEGIN
  IF EXISTS (SELECT 1 FROM repuesto_codigos WHERE upper(replace(codigo,' ','')) = 'PLB40534') THEN RETURN; END IF;
  INSERT INTO repuestos (nombre, tipo, estado, nota, fuentes)
  VALUES ('Rodamiento grande del engranaje (carcasa inferior)', 'bolas', 'sin_medida', 'EMC: versión «grande» del rodamiento del engranaje en la carcasa inferior. El pequeño (PLB40524) va en los Gen4 de los primeros años. Medir antes de pedir.', 'Lista de partners eBike Motor Centre (nov-2025)')
  RETURNING id INTO v_id;
  INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden) VALUES (v_id, 'eBike Motor Centre', 'PLB40534', 'Drive gear bearing lower housing "large" Now included in overhaul kit', 1);
  INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, orden)
  SELECT DISTINCT p.despiece_id, v_id, '+', 1, 960
    FROM despiece_piezas p JOIN repuesto_codigos c ON c.repuesto_id = p.repuesto_id
   WHERE upper(replace(c.codigo,' ','')) = 'PLB40528' AND NOT p.quitar;
END $$;

DO $$
DECLARE v_id INTEGER;
BEGIN
  IF EXISTS (SELECT 1 FROM repuesto_codigos WHERE upper(replace(codigo,' ','')) = 'PLB40600') THEN RETURN; END IF;
  INSERT INTO repuestos (nombre, tipo, estado, nota, fuentes)
  VALUES ('Retén del tubo de torque', 'reten', 'sin_medida', NULL, 'Lista de partners eBike Motor Centre (nov-2025)')
  RETURNING id INTO v_id;
  INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden) VALUES (v_id, 'eBike Motor Centre', 'PLB40600', 'Torque Tube Seal', 1);
  INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, orden)
  SELECT DISTINCT p.despiece_id, v_id, '+', 1, 960
    FROM despiece_piezas p JOIN repuesto_codigos c ON c.repuesto_id = p.repuesto_id
   WHERE upper(replace(c.codigo,' ','')) = 'PLB40528' AND NOT p.quitar;
END $$;

DO $$
DECLARE v_id INTEGER;
BEGIN
  IF EXISTS (SELECT 1 FROM repuesto_codigos WHERE upper(replace(codigo,' ','')) = 'PLB40601') THEN RETURN; END IF;
  INSERT INTO repuestos (nombre, tipo, estado, nota, fuentes)
  VALUES ('Buje de bronce autolubricado (Oilite)', 'buje', 'sin_medida', NULL, 'Lista de partners eBike Motor Centre (nov-2025)')
  RETURNING id INTO v_id;
  INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden) VALUES (v_id, 'eBike Motor Centre', 'PLB40601', 'Oilite Bronze Bush', 1);
  INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, orden)
  SELECT DISTINCT p.despiece_id, v_id, '+', 1, 960
    FROM despiece_piezas p JOIN repuesto_codigos c ON c.repuesto_id = p.repuesto_id
   WHERE upper(replace(c.codigo,' ','')) = 'PLB40528' AND NOT p.quitar;
END $$;

DO $$
DECLARE v_id INTEGER;
BEGIN
  IF EXISTS (SELECT 1 FROM repuesto_codigos WHERE upper(replace(codigo,' ','')) = 'PLB40602') THEN RETURN; END IF;
  INSERT INTO repuestos (nombre, tipo, estado, nota, fuentes)
  VALUES ('Bujes plásticos autolubricados (x2)', 'buje', 'sin_medida', NULL, 'Lista de partners eBike Motor Centre (nov-2025)')
  RETURNING id INTO v_id;
  INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden) VALUES (v_id, 'eBike Motor Centre', 'PLB40602', 'Plastic Self Lubricating Bush X 2', 1);
  INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, orden)
  SELECT DISTINCT p.despiece_id, v_id, '+', 1, 960
    FROM despiece_piezas p JOIN repuesto_codigos c ON c.repuesto_id = p.repuesto_id
   WHERE upper(replace(c.codigo,' ','')) = 'PLB40528' AND NOT p.quitar;
END $$;

DO $$
DECLARE v_id INTEGER;
BEGIN
  IF EXISTS (SELECT 1 FROM repuesto_codigos WHERE upper(replace(codigo,' ','')) = 'PLB20146') THEN RETURN; END IF;
  INSERT INTO repuestos (nombre, tipo, estado, nota, fuentes)
  VALUES ('Retén exterior del rodamiento izquierdo (X-ring, par)', 'reten', 'sin_medida', NULL, 'Lista de partners eBike Motor Centre (nov-2025)')
  RETURNING id INTO v_id;
  INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden) VALUES (v_id, 'eBike Motor Centre', 'PLB20146', 'Outer crank bearing seal left (X-ring seal) - Pair', 1);
  INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, orden)
  SELECT DISTINCT p.despiece_id, v_id, '+', 1, 960
    FROM despiece_piezas p JOIN repuesto_codigos c ON c.repuesto_id = p.repuesto_id
   WHERE upper(replace(c.codigo,' ','')) = 'PLB20121' AND NOT p.quitar;
END $$;

DO $$
DECLARE v_id INTEGER;
BEGIN
  IF EXISTS (SELECT 1 FROM repuesto_codigos WHERE upper(replace(codigo,' ','')) = 'PLB20149') THEN RETURN; END IF;
  INSERT INTO repuestos (nombre, tipo, estado, nota, fuentes)
  VALUES ('Arandela de cobre de los tornillos de la ECU', 'arandela', 'sin_medida', 'Según EMC va en Brose C, T y S. La lista de S Mag no la incluye.', 'Lista de partners eBike Motor Centre (nov-2025)')
  RETURNING id INTO v_id;
  INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden) VALUES (v_id, 'eBike Motor Centre', 'PLB20149', 'ECU screw copper washer', 1);
  INSERT INTO despiece_piezas (despiece_id, repuesto_id, posicion, cantidad, orden)
  SELECT DISTINCT p.despiece_id, v_id, '+', 1, 960
    FROM despiece_piezas p JOIN repuesto_codigos c ON c.repuesto_id = p.repuesto_id
   WHERE upper(replace(c.codigo,' ','')) = 'PLB20140' AND NOT p.quitar;
END $$;

-- Precios de EMC para cada pieza que tiene su código (una fila por precio)
INSERT INTO repuesto_precios (repuesto_id, proveedor, codigo, descripcion, precio, moneda, precio_usd, precio_lista, fecha, nota)
SELECT DISTINCT ON (r.id, e.codigo, coalesce(e.nota,''))
       r.id, 'eBike Motor Centre', e.codigo, e.descripcion, e.precio, 'GBP', round(e.precio * 1.34, 2), e.pvp, DATE '2025-11-01',
       concat_ws(' ', e.nota, 'Precio partner sin IVA, lista nov-2025. Cambio: 1 GBP = 1.34 US$.')
  FROM _emc e
  JOIN repuesto_codigos c ON upper(replace(c.codigo,' ','')) = e.codigo_portal
  JOIN repuestos r ON r.id = c.repuesto_id
 WHERE e.precio IS NOT NULL
 ORDER BY r.id, e.codigo, coalesce(e.nota,''), e.precio;

-- Los códigos de proveedor nuevos (PLB20126A, PLY00423A…) también se buscan desde el buscador
INSERT INTO repuesto_codigos (repuesto_id, fuente, codigo, nota, orden)
SELECT DISTINCT p.repuesto_id, 'eBike Motor Centre', p.codigo, p.nota, 50
  FROM repuesto_precios p
 WHERE NOT EXISTS (SELECT 1 FROM repuesto_codigos c WHERE c.repuesto_id = p.repuesto_id
                   AND upper(replace(c.codigo,' ','')) = upper(replace(p.codigo,' ','')));

-- PLB40534 ya existía (Rodabike360): la lista de EMC dice qué es
UPDATE repuestos r SET actualizado_en = now(),
       nota = concat_ws(' ', r.nota, 'La lista de precios de EMC (nov-2025) lo llama «Drive gear bearing lower housing "large"»: versión grande del rodamiento del engranaje en la carcasa inferior. El pequeño (PLB40524) va en los Gen4 de los primeros años.')
  FROM repuesto_codigos c
 WHERE c.repuesto_id = r.id AND upper(replace(c.codigo,' ','')) = 'PLB40534' AND r.verificado_en IS NULL
   AND r.fuentes IS DISTINCT FROM 'Lista de partners eBike Motor Centre (nov-2025)';

-- PLB20129: la lista de EMC lo describe como rodamiento exterior del motor (608), no como el del tensor (688)
UPDATE repuestos r SET estado = 'conflicto', actualizado_en = now(),
       nota = concat_ws(' ', r.nota, 'OJO: la lista de precios de EMC (nov-2025) lo llama «Motor drive / armature bearing outer», 608 ZZ (aluminio) o 608 EF FvLLU (S Mag), o sea 8×22×7 y no 688. Medir antes de pedir.')
  FROM repuesto_codigos c
 WHERE c.repuesto_id = r.id AND upper(replace(c.codigo,' ','')) = 'PLB20129'
   AND r.verificado_en IS NULL AND r.estado = 'por_verificar';
