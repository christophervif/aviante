/* Catálogo para la web aviante.pe (08-dic-2026).
   La web lee los servicios desde /api/catalogo-web (solo lectura, sin costos ni horas).
   - web_publicar: el paquete (o trabajo de diagnóstico) se muestra en la web.
   - web_descripcion: lo que ve el cliente en "Qué incluye" (una línea por punto). Vacío = texto estándar de la web.
   - motor_modelos.web_publicar: el modelo aparece en la web (por defecto sí, si está activo).
   Al aplicar: se publican los paquetes que hoy usa algún modelo activo y el diagnóstico activo. */

ALTER TABLE catalogo_servicios
  ADD COLUMN IF NOT EXISTS web_publicar    BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS web_descripcion TEXT;

ALTER TABLE motor_modelos ADD COLUMN IF NOT EXISTS web_publicar BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE catalogo_servicios s SET web_publicar = TRUE
 WHERE s.activo AND EXISTS (SELECT 1 FROM motor_modelos mo
                             WHERE mo.activo AND s.id IN (mo.preventivo_id, mo.upgrade_id, mo.overhaul_id));

UPDATE catalogo_servicios SET web_publicar = TRUE
 WHERE id = (SELECT id FROM catalogo_servicios WHERE activo AND categoria = 'diagnostico' ORDER BY (tipo = 'paquete') DESC, orden, id LIMIT 1);
