/* Precio de paquete desglosado (09-dic-2026, decisión de Christopher):
   precio = horas del paquete × tarifa de paquetes − descuento de mano de obra + precio fijo de repuestos.
   - precio_repuestos: precio al público (con IGV) de los repuestos del paquete; fijo.
   - descuento_mo: descuento en soles sobre la mano de obra (ej. Brose: 1.25 h).
   - Si precio_repuestos está vacío, el paquete funciona como antes (precio fijo o suma de trabajos).
   - tarifa_paquetes: S/ por hora para estos paquetes (con IGV). La tarifa general del taller no cambia. */
ALTER TABLE catalogo_servicios
  ADD COLUMN IF NOT EXISTS precio_repuestos NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS descuento_mo     NUMERIC(10,2);
INSERT INTO ajustes (clave, valor) SELECT 'tarifa_paquetes', '200'
 WHERE NOT EXISTS (SELECT 1 FROM ajustes WHERE clave = 'tarifa_paquetes');
