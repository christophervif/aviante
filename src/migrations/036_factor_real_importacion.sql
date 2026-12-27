/* Factor de importación por proveedor (27-dic-2026).
   - eBike Motor Centre (y otros): 1.51, medido con el pedido SI-23559 por FedEx:
     mercadería £891.87 + envío £105 + aduana y courier US$ 448.04 = S/ 6,109.08 puestos en Lima
     → 1.51 × el precio de socio con la conversión del portal (£ × 1.34 × 3.38). Incluye IGV.
   - Black Bearing: 1.31 = guía de compras 1.08 (Francia → Madrid → Lima, sin impuestos)
     × ~1.028 de costo cambiario × 1.18 de IGV (entra sin IGV, pero al venderlo se paga entero,
     sin crédito de importación; así se compara con EMC).
   Además:
   - repuestos.proveedor_preferido: proveedor que manda en el precio de una pieza aunque otro sea más barato.
     Las ruedas libres Brose se compran a EMC por calidad (guía de compras) hasta confirmar la jaula de Black Bearing.
   - Repuestos fijos de los paquetes (calculados el 09-dic con 1.3 para todos): se ajustan según la parte
     de cada proveedor en el paquete (EMC × 1.51/1.3, Black Bearing × 1.31/1.3), redondeados a la decena,
     y se recalcula el precio del paquete (horas × tarifa − descuento de mano de obra + repuestos). */

ALTER TABLE repuestos ADD COLUMN IF NOT EXISTS proveedor_preferido TEXT;

UPDATE repuestos r SET proveedor_preferido = 'eBike Motor Centre'
 WHERE r.tipo = 'rueda_libre' AND r.proveedor_preferido IS NULL
   AND EXISTS (SELECT 1 FROM repuesto_precios p WHERE p.repuesto_id = r.id AND p.proveedor = 'eBike Motor Centre' AND p.precio_usd IS NOT NULL)
   AND EXISTS (SELECT 1 FROM repuesto_codigos c WHERE c.repuesto_id = r.id AND c.codigo ILIKE 'PLB201%');

-- Parte de Black Bearing (en valor de venta) de los repuestos de cada paquete, con el proveedor que se usó al calcularlo
WITH items AS (
  SELECT c.id AS paq, c.proveedor AS prov_paq, i.repuesto_id, COALESCE(i.cantidad, 1) AS cant
    FROM catalogo_servicios c
    JOIN catalogo_items i ON i.servicio_id = c.id
                          OR i.servicio_id IN (SELECT pt.trabajo_id FROM paquete_trabajos pt WHERE pt.paquete_id = c.id)
   WHERE c.precio_repuestos IS NOT NULL AND c.precio_repuestos > 0 AND i.repuesto_id IS NOT NULL
), elegido AS (
  SELECT it.paq, it.cant, rp.proveedor, rp.precio_usd,
         CASE WHEN rp.proveedor ~* 'black\s*bearing' THEN 2.6
              WHEN rp.precio_lista > 0 AND rp.precio > 0 THEN rp.precio_lista / rp.precio
              ELSE 1.83 END AS mult
    FROM items it
    CROSS JOIN LATERAL (
      SELECT p.proveedor, p.precio_usd, p.precio, p.precio_lista FROM repuesto_precios p
       WHERE p.repuesto_id = it.repuesto_id AND p.precio_usd IS NOT NULL
       ORDER BY (p.proveedor = it.prov_paq) DESC NULLS LAST, p.precio_usd, p.id LIMIT 1
    ) rp
), parte AS (
  SELECT paq,
         sum(CASE WHEN proveedor ~* 'black\s*bearing' THEN cant * precio_usd * mult ELSE 0 END)
           / NULLIF(sum(cant * precio_usd * mult), 0) AS bb
    FROM elegido GROUP BY paq
)
UPDATE catalogo_servicios c
   SET precio_repuestos = round(c.precio_repuestos
         * ((1 - x.bb) * 1.51 + x.bb * 1.31) / 1.3 / 10) * 10
  FROM (SELECT c2.id,
               COALESCE(pa.bb, CASE WHEN c2.proveedor ~* 'black\s*bearing' THEN 1 ELSE 0 END)::numeric AS bb
          FROM catalogo_servicios c2 LEFT JOIN parte pa ON pa.paq = c2.id
         WHERE c2.precio_repuestos IS NOT NULL AND c2.precio_repuestos > 0) x
 WHERE c.id = x.id;

INSERT INTO ajustes (clave, valor) VALUES ('factor_repuestos', '1.51')
ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor;
INSERT INTO ajustes (clave, valor) VALUES ('factor_black_bearing', '1.31')
ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor;

UPDATE catalogo_servicios s
   SET precio = round((h.horas * t.tarifa - COALESCE(s.descuento_mo, 0) + s.precio_repuestos)::numeric, 2)
  FROM (SELECT c.id, COALESCE((SELECT sum(COALESCE(pt.horas, tr.horas))
                                 FROM paquete_trabajos pt JOIN catalogo_servicios tr ON tr.id = pt.trabajo_id
                                WHERE pt.paquete_id = c.id), 0) AS horas
          FROM catalogo_servicios c WHERE c.precio_repuestos IS NOT NULL) h,
       (SELECT COALESCE((SELECT NULLIF(valor, '')::numeric FROM ajustes WHERE clave = 'tarifa_paquetes'), 200) AS tarifa) t
 WHERE s.id = h.id;
