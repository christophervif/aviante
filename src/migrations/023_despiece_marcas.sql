-- 023: marcas sobre la foto del despiece. Cada marca es un punto (x, y en fracción del ancho y alto de la foto)
-- que apunta a una fila del despiece. Si la foto ya trae el número impreso, la marca es solo una zona para hacer clic.
CREATE TABLE IF NOT EXISTS despiece_marcas (
  id          SERIAL PRIMARY KEY,
  despiece_id INTEGER NOT NULL REFERENCES despieces(id) ON DELETE CASCADE,
  fila_id     INTEGER NOT NULL REFERENCES despiece_piezas(id) ON DELETE CASCADE,
  x           REAL NOT NULL CHECK (x >= 0 AND x <= 1),
  y           REAL NOT NULL CHECK (y >= 0 AND y <= 1),
  mostrar_numero BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS despiece_marcas_despiece ON despiece_marcas (despiece_id);
