-- Fotos subidas desde el panel. Se guardan ya reducidas (el panel las achica antes de enviarlas).
-- En imagenes.url quedan como /fotos/<id>; las que vienen de Drive siguen con su enlace.
CREATE TABLE fotos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  producto_id INTEGER NOT NULL REFERENCES productos(id),
  datos BLOB NOT NULL CHECK (length(datos) <= 700000),
  creado_en TEXT NOT NULL DEFAULT (datetime('now')),
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id)
);
