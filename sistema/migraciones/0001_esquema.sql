-- Esquema inicial. El dinero se guarda en centavos (Q 455.00 = 45500).
-- Las fechas se guardan en UTC; Guatemala es UTC-6.
-- No se edita este archivo una vez aplicado: los cambios van en 0002, 0003, ...

CREATE TABLE sucursales (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL UNIQUE,
  activa INTEGER NOT NULL DEFAULT 1 CHECK (activa IN (0,1))
);
INSERT INTO sucursales (id, nombre) VALUES (1, 'Centro Comercial'), (2, '20 OC');

CREATE TABLE categorias (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL UNIQUE COLLATE NOCASE
);

-- Opciones sugeridas para los campos de la ficha (versiones, cubiertas, etc.)
CREATE TABLE listas (
  campo TEXT NOT NULL,
  valor TEXT NOT NULL,
  PRIMARY KEY (campo, valor)
);

CREATE TABLE usuarios (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,
  rol TEXT NOT NULL CHECK (rol IN ('admin','jefe','subjefe','empleada','telefono')),
  correo TEXT UNIQUE COLLATE NOCASE,           -- para entrar con Cloudflare Access
  sucursal_id INTEGER REFERENCES sucursales(id),
  pin_hash TEXT,                               -- nunca se guarda el PIN en claro
  pin_sal TEXT,
  pin_intentos INTEGER NOT NULL DEFAULT 0,
  pin_bloqueado_hasta TEXT,
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  CHECK (rol <> 'telefono' OR (correo IS NOT NULL AND sucursal_id IS NOT NULL))
);

CREATE TABLE productos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,        -- 1 a 134 se conservan (enlaces libro.html?id=N)
  titulo TEXT NOT NULL CHECK (length(trim(titulo)) > 0),
  isbn TEXT,                                   -- opcional y puede repetirse
  autor TEXT,
  editorial TEXT,
  categoria_id INTEGER REFERENCES categorias(id),
  precio_centavos INTEGER CHECK (precio_centavos > 0),              -- vacío = "Consultar"
  precio_oferta_centavos INTEGER CHECK (precio_oferta_centavos > 0),
  oferta_hasta TEXT,                           -- AAAA-MM-DD, vacío = sin fecha de fin
  descripcion TEXT,
  sobre_autor TEXT,
  dimensiones TEXT,
  peso TEXT,
  cubierta TEXT,
  paginas TEXT,
  idioma TEXT,
  version TEXT,
  tipo_biblia TEXT,
  tamano_biblia TEXT,
  tipo_impresion TEXT,
  visible_web INTEGER NOT NULL DEFAULT 1 CHECK (visible_web IN (0,1)),
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  creado_en TEXT NOT NULL DEFAULT (datetime('now')),
  actualizado_en TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX productos_isbn ON productos(isbn);

CREATE TABLE imagenes (
  producto_id INTEGER NOT NULL REFERENCES productos(id),
  orden INTEGER NOT NULL CHECK (orden BETWEEN 1 AND 3),             -- 1 = principal
  url TEXT NOT NULL,
  PRIMARY KEY (producto_id, orden)
);

-- Solo la modifica el disparador de movimientos.
CREATE TABLE existencias (
  producto_id INTEGER NOT NULL REFERENCES productos(id),
  sucursal_id INTEGER NOT NULL REFERENCES sucursales(id),
  cantidad INTEGER NOT NULL DEFAULT 0 CHECK (cantidad >= 0),
  PRIMARY KEY (producto_id, sucursal_id)
);

CREATE TABLE ventas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clave TEXT NOT NULL UNIQUE,                  -- evita guardar dos veces la misma venta
  fecha TEXT NOT NULL DEFAULT (datetime('now')),
  sucursal_id INTEGER NOT NULL REFERENCES sucursales(id),
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  forma_pago TEXT NOT NULL CHECK (forma_pago IN ('efectivo','transferencia','contra_entrega')),
  total_centavos INTEGER NOT NULL CHECK (total_centavos >= 0),
  anulada_en TEXT,
  anulada_por INTEGER REFERENCES usuarios(id),
  motivo_anulacion TEXT,
  CHECK (anulada_en IS NULL OR (anulada_por IS NOT NULL AND length(trim(COALESCE(motivo_anulacion,''))) > 0))
);

CREATE TABLE venta_detalle (
  venta_id INTEGER NOT NULL REFERENCES ventas(id),
  producto_id INTEGER NOT NULL REFERENCES productos(id),
  cantidad INTEGER NOT NULL CHECK (cantidad > 0),
  precio_centavos INTEGER NOT NULL CHECK (precio_centavos >= 0),    -- lo cobrado por unidad
  precio_normal_centavos INTEGER,                                   -- si hubo oferta
  PRIMARY KEY (venta_id, producto_id)
);

-- Libro de movimientos: todo cambio de existencias pasa por aquí.
CREATE TABLE movimientos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fecha TEXT NOT NULL DEFAULT (datetime('now')),
  producto_id INTEGER NOT NULL REFERENCES productos(id),
  sucursal_id INTEGER NOT NULL REFERENCES sucursales(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('inicial','entrada','venta','anulacion','ajuste','traslado','baja')),
  cantidad INTEGER NOT NULL CHECK (cantidad <> 0),                  -- positiva suma, negativa resta
  usuario_id INTEGER REFERENCES usuarios(id),
  venta_id INTEGER REFERENCES ventas(id),
  nota TEXT,
  CHECK (tipo NOT IN ('venta','anulacion') OR venta_id IS NOT NULL),
  CHECK (tipo NOT IN ('inicial','entrada','anulacion') OR cantidad > 0),
  CHECK (tipo NOT IN ('venta','baja') OR cantidad < 0),
  CHECK (tipo = 'inicial' OR usuario_id IS NOT NULL)
);
CREATE INDEX movimientos_producto ON movimientos(producto_id, fecha);

-- Avisos que alguien debe revisar.
CREATE TABLE pendientes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  creado_en TEXT NOT NULL DEFAULT (datetime('now')),
  tipo TEXT NOT NULL,
  producto_id INTEGER REFERENCES productos(id),
  sucursal_id INTEGER REFERENCES sucursales(id),
  detalle TEXT NOT NULL,
  resuelto_en TEXT,
  resuelto_por INTEGER REFERENCES usuarios(id)
);

-- Historial de precios y ediciones.
CREATE TABLE cambios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fecha TEXT NOT NULL DEFAULT (datetime('now')),
  usuario_id INTEGER REFERENCES usuarios(id),
  entidad TEXT NOT NULL,
  entidad_id INTEGER NOT NULL,
  campo TEXT NOT NULL,
  antes TEXT,
  despues TEXT
);

-- Si se vende más de lo que hay, la existencia queda en 0 y se avisa.
CREATE TRIGGER movimientos_aplicar AFTER INSERT ON movimientos
BEGIN
  INSERT INTO pendientes (tipo, producto_id, sucursal_id, detalle)
  SELECT 'existencia_por_corregir', NEW.producto_id, NEW.sucursal_id,
         'Salieron ' || (-NEW.cantidad) || ' y el sistema tenía ' ||
         COALESCE((SELECT cantidad FROM existencias WHERE producto_id = NEW.producto_id AND sucursal_id = NEW.sucursal_id), 0)
  WHERE COALESCE((SELECT cantidad FROM existencias WHERE producto_id = NEW.producto_id AND sucursal_id = NEW.sucursal_id), 0) + NEW.cantidad < 0;

  INSERT OR IGNORE INTO existencias (producto_id, sucursal_id, cantidad)
  VALUES (NEW.producto_id, NEW.sucursal_id, 0);

  UPDATE existencias SET cantidad = MAX(cantidad + NEW.cantidad, 0)
  WHERE producto_id = NEW.producto_id AND sucursal_id = NEW.sucursal_id;
END;

-- El historial no se borra ni se reescribe.
CREATE TRIGGER movimientos_sin_cambios BEFORE UPDATE ON movimientos
BEGIN SELECT RAISE(ABORT, 'Los movimientos no se modifican'); END;
CREATE TRIGGER movimientos_sin_borrar BEFORE DELETE ON movimientos
BEGIN SELECT RAISE(ABORT, 'Los movimientos no se borran'); END;
CREATE TRIGGER ventas_sin_borrar BEFORE DELETE ON ventas
BEGIN SELECT RAISE(ABORT, 'Las ventas se anulan, no se borran'); END;
CREATE TRIGGER ventas_anulada_fija BEFORE UPDATE ON ventas WHEN OLD.anulada_en IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'La venta ya está anulada'); END;
CREATE TRIGGER venta_detalle_sin_cambios BEFORE UPDATE ON venta_detalle
BEGIN SELECT RAISE(ABORT, 'El detalle de una venta no se modifica'); END;
CREATE TRIGGER venta_detalle_sin_borrar BEFORE DELETE ON venta_detalle
BEGIN SELECT RAISE(ABORT, 'El detalle de una venta no se borra'); END;
CREATE TRIGGER cambios_sin_cambios BEFORE UPDATE ON cambios
BEGIN SELECT RAISE(ABORT, 'El historial no se modifica'); END;
CREATE TRIGGER cambios_sin_borrar BEFORE DELETE ON cambios
BEGIN SELECT RAISE(ABORT, 'El historial no se borra'); END;
CREATE TRIGGER productos_sin_borrar BEFORE DELETE ON productos
BEGIN SELECT RAISE(ABORT, 'Los productos se desactivan, no se borran'); END;

-- Un solo precio por producto; la oferta vigente lo sustituye sin borrarlo.
CREATE VIEW productos_vista AS
SELECT p.*,
  c.nombre AS categoria,
  CASE WHEN p.precio_oferta_centavos IS NOT NULL
        AND (p.oferta_hasta IS NULL OR p.oferta_hasta >= date('now','-6 hours'))
       THEN p.precio_oferta_centavos ELSE p.precio_centavos END AS precio_vigente_centavos,
  COALESCE((SELECT SUM(e.cantidad) FROM existencias e WHERE e.producto_id = p.id), 0) AS stock_total
FROM productos p LEFT JOIN categorias c ON c.id = p.categoria_id;

CREATE VIEW ingresos_por_dia AS
SELECT date(fecha,'-6 hours') AS dia, sucursal_id, COUNT(*) AS ventas, SUM(total_centavos) AS total_centavos
FROM ventas WHERE anulada_en IS NULL
GROUP BY dia, sucursal_id;
