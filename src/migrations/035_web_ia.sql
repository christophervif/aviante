/* "Qué incluye" con IA (12-dic-2026): el paquete marca si cambió (tareas o repuestos) desde que se escribió su texto
   para la web. En el editor se activa el botón "Regenerar con IA". */
ALTER TABLE catalogo_servicios ADD COLUMN IF NOT EXISTS web_desc_cambios BOOLEAN NOT NULL DEFAULT FALSE;
