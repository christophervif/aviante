-- 022: piezas del motor que se van a cambiar en cada orden (del despiece del modelo).
-- Con el código de eBike Motor Centre se buscan en Kuranko (el SKU lo contiene) para ver qué hay en stock y qué falta comprar.
CREATE TABLE IF NOT EXISTS orden_piezas_motor (
  id          SERIAL PRIMARY KEY,
  orden_id    INTEGER NOT NULL REFERENCES ordenes(id) ON DELETE CASCADE,
  repuesto_id INTEGER NOT NULL REFERENCES repuestos(id) ON DELETE CASCADE,
  cantidad    NUMERIC(10,2) NOT NULL DEFAULT 1 CHECK (cantidad > 0),
  creado_por  INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (orden_id, repuesto_id)
);
CREATE INDEX IF NOT EXISTS orden_piezas_motor_repuesto ON orden_piezas_motor (repuesto_id);
