/* Web: paquetes adicionales por modelo (09-dic-2026).
   Cada modelo tiene su Mantenimiento / Upgrade / Overhaul principal (Marcas y modelos). Además, desde el paquete
   se puede "subir" a la web para otros modelos (por ejemplo "Mantenimiento Básico" de Brose junto al Plus).
   - web_nombre: título que ve el cliente (vacío = Mantenimiento / Upgrade / Overhaul / Diagnóstico).
   - paquete_modelos_web: modelos en cuya ficha web aparece el paquete como opción adicional. */

ALTER TABLE catalogo_servicios ADD COLUMN IF NOT EXISTS web_nombre TEXT;

CREATE TABLE IF NOT EXISTS paquete_modelos_web (
  paquete_id INTEGER NOT NULL REFERENCES catalogo_servicios(id) ON DELETE CASCADE,
  modelo_id  INTEGER NOT NULL REFERENCES motor_modelos(id) ON DELETE CASCADE,
  PRIMARY KEY (paquete_id, modelo_id)
);

-- Los paquetes "Mantenimiento Plus · Brose…" se muestran con ese nombre; los "Mantenimiento Básico · Brose…" se suben
-- a los mismos modelos que su Plus.
UPDATE catalogo_servicios SET web_nombre = 'Mantenimiento Plus' WHERE tipo = 'paquete' AND nombre LIKE 'Mantenimiento Plus ·%' AND web_nombre IS NULL;
UPDATE catalogo_servicios SET web_nombre = 'Mantenimiento Básico', web_publicar = TRUE
 WHERE tipo = 'paquete' AND nombre LIKE 'Mantenimiento Básico ·%' AND web_nombre IS NULL;
INSERT INTO paquete_modelos_web (paquete_id, modelo_id)
SELECT b.id, mo.id
  FROM catalogo_servicios b
  JOIN catalogo_servicios p ON p.tipo = 'paquete' AND p.nombre = replace(b.nombre, 'Mantenimiento Básico ·', 'Mantenimiento Plus ·')
  JOIN motor_modelos mo ON mo.preventivo_id = p.id
 WHERE b.tipo = 'paquete' AND b.nombre LIKE 'Mantenimiento Básico ·%'
ON CONFLICT DO NOTHING;
