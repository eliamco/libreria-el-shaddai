-- Pedidos hechos desde la página, y avisos de "avísame cuando llegue".
CREATE TABLE pedidos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  numero TEXT UNIQUE,                          -- SH-000123, se arma con el id
  clave TEXT NOT NULL UNIQUE,                  -- evita duplicar un pedido si se envía dos veces
  estado TEXT NOT NULL DEFAULT 'nuevo' CHECK (estado IN ('nuevo','confirmado','preparando','enviado','listo','entregado','cancelado')),
  nombre TEXT NOT NULL,
  telefono TEXT NOT NULL,                      -- 8 dígitos
  nit TEXT,
  entrega TEXT NOT NULL CHECK (entrega IN ('domicilio','recoger')),
  direccion TEXT,
  municipio TEXT,
  departamento TEXT,
  sucursal_id INTEGER REFERENCES sucursales(id),   -- donde recoge, o desde donde se despacha
  forma_pago TEXT NOT NULL CHECK (forma_pago IN ('contra_entrega','transferencia','efectivo_tienda')),
  pago_confirmado INTEGER NOT NULL DEFAULT 0 CHECK (pago_confirmado IN (0,1)),
  nota TEXT,
  subtotal_centavos INTEGER NOT NULL CHECK (subtotal_centavos > 0),
  guia TEXT,
  enlace_rastreo TEXT,
  venta_id INTEGER REFERENCES ventas(id),      -- se llena cuando se entrega: ahí baja el inventario
  ip_resumen TEXT,
  creado_en TEXT NOT NULL DEFAULT (datetime('now')),
  actualizado_en TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX pedidos_estado ON pedidos(estado, id DESC);
CREATE INDEX pedidos_telefono ON pedidos(telefono, creado_en);
CREATE INDEX pedidos_ip ON pedidos(ip_resumen, creado_en);

CREATE TABLE pedido_items (
  pedido_id INTEGER NOT NULL REFERENCES pedidos(id),
  producto_id INTEGER NOT NULL REFERENCES productos(id),
  titulo TEXT NOT NULL,
  precio_centavos INTEGER NOT NULL,
  cantidad INTEGER NOT NULL CHECK (cantidad BETWEEN 1 AND 99),
  PRIMARY KEY (pedido_id, producto_id)
);

CREATE TABLE pedido_eventos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pedido_id INTEGER NOT NULL REFERENCES pedidos(id),
  estado TEXT NOT NULL,
  usuario_id INTEGER REFERENCES usuarios(id),
  nota TEXT,
  creado_en TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX pedido_eventos_pedido ON pedido_eventos(pedido_id, id);

CREATE TABLE avisos_stock (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  producto_id INTEGER NOT NULL REFERENCES productos(id),
  nombre TEXT,
  telefono TEXT NOT NULL,
  ip_resumen TEXT,
  creado_en TEXT NOT NULL DEFAULT (datetime('now')),
  avisado_en TEXT,
  UNIQUE (producto_id, telefono)
);
