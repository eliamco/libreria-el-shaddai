-- Ingreso con usuario y contraseña del propio panel (ya no se usa correo).
ALTER TABLE usuarios RENAME COLUMN correo TO usuario;
ALTER TABLE usuarios ADD COLUMN clave_hash TEXT;              -- nunca se guarda la contraseña en claro
ALTER TABLE usuarios ADD COLUMN clave_sal TEXT;
ALTER TABLE usuarios ADD COLUMN clave_intentos INTEGER NOT NULL DEFAULT 0;
ALTER TABLE usuarios ADD COLUMN clave_bloqueada_hasta TEXT;

CREATE TABLE sesiones (
  huella TEXT PRIMARY KEY,                                     -- SHA-256 de la galleta, no la galleta
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  creada_en TEXT NOT NULL DEFAULT (datetime('now')),
  expira_en TEXT NOT NULL
);
CREATE INDEX sesiones_usuario ON sesiones(usuario_id);
