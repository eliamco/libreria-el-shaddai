-- Evita que una misma entrada de inventario se guarde dos veces si se repite el envío.
CREATE TABLE operaciones (
  clave TEXT PRIMARY KEY,
  fecha TEXT NOT NULL DEFAULT (datetime('now')),
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id)
);
