-- Redacción más formal de avisos ya importados.
UPDATE pendientes SET detalle = 'Producto nuevo: revisar título, completar datos y agregar foto.'
WHERE tipo = 'completar_ficha' AND detalle LIKE 'Viene de ENTRADAS NUEVAS%';
UPDATE pendientes SET detalle = replace(detalle, ': confirmar en la tienda (un cambio pudo aplicarse a otro producto)', '. Confirmar en tienda.')
WHERE tipo = 'verificar_cruce';
