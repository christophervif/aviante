/* Costo de los repuestos puestos en Perú = precio del proveedor × este factor (flete, aduana e impuestos).
   Con él, cada precio por motor se justifica como: piezas del servicio × factor + horas × tarifa por hora.
   Las horas de cada motor se calculan solas para que el precio quede justificado. Editable en Marcas y modelos. */
INSERT INTO ajustes (clave, valor) VALUES ('factor_repuestos', '1.3') ON CONFLICT (clave) DO NOTHING;
