-- CAJA (ventas que NO son libros: juguetes, regalos, etc.) y RECURSOS HUMANOS.
-- Todo vive en tablas aparte (pos_* y rh_*): no toca productos, existencias, ventas ni movimientos de los libros.

-- ---------- Caja ----------
CREATE TABLE pos_articulos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL CHECK (length(trim(nombre)) > 0),
  categoria TEXT,
  codigo TEXT,                                   -- código de barras o interno (opcional)
  precio_centavos INTEGER NOT NULL CHECK (precio_centavos >= 0),
  costo_centavos INTEGER CHECK (costo_centavos IS NULL OR costo_centavos >= 0),
  activo INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  creado_por INTEGER REFERENCES usuarios(id),
  creado_en TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX pos_articulos_codigo ON pos_articulos(codigo) WHERE codigo IS NOT NULL;

CREATE TABLE pos_existencias (
  articulo_id INTEGER NOT NULL REFERENCES pos_articulos(id),
  sucursal_id INTEGER NOT NULL REFERENCES sucursales(id),
  cantidad INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (articulo_id, sucursal_id)
);

CREATE TABLE pos_cajas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sucursal_id INTEGER NOT NULL REFERENCES sucursales(id),
  abierta_en TEXT NOT NULL DEFAULT (datetime('now')),
  abierta_por INTEGER NOT NULL REFERENCES usuarios(id),
  fondo_centavos INTEGER NOT NULL CHECK (fondo_centavos >= 0),
  cerrada_en TEXT,
  cerrada_por INTEGER REFERENCES usuarios(id),
  esperado_centavos INTEGER,                     -- efectivo que debía haber al cerrar
  contado_centavos INTEGER,                      -- efectivo que se contó
  diferencia_centavos INTEGER,                   -- contado - esperado
  nota_cierre TEXT
);
-- Solo puede haber una caja abierta por sucursal.
CREATE UNIQUE INDEX pos_cajas_una_abierta ON pos_cajas(sucursal_id) WHERE cerrada_en IS NULL;

CREATE TABLE pos_ventas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clave TEXT NOT NULL UNIQUE,                    -- evita cobrar dos veces si se repite el envío
  caja_id INTEGER NOT NULL REFERENCES pos_cajas(id),
  sucursal_id INTEGER NOT NULL REFERENCES sucursales(id),
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  forma_pago TEXT NOT NULL CHECK (forma_pago IN ('efectivo','tarjeta','transferencia')),
  total_centavos INTEGER NOT NULL CHECK (total_centavos >= 0),
  nota TEXT,
  fecha TEXT NOT NULL DEFAULT (datetime('now')),
  anulada_en TEXT,
  anulada_por INTEGER REFERENCES usuarios(id),
  motivo_anulacion TEXT
);
CREATE INDEX pos_ventas_caja ON pos_ventas(caja_id);
CREATE INDEX pos_ventas_fecha ON pos_ventas(fecha);

CREATE TABLE pos_venta_detalle (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  venta_id INTEGER NOT NULL REFERENCES pos_ventas(id),
  articulo_id INTEGER REFERENCES pos_articulos(id),   -- vacío en una venta libre
  descripcion TEXT NOT NULL,
  cantidad INTEGER NOT NULL CHECK (cantidad > 0),
  precio_centavos INTEGER NOT NULL CHECK (precio_centavos >= 0)
);
CREATE INDEX pos_detalle_venta ON pos_venta_detalle(venta_id);

CREATE TABLE pos_movimientos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  articulo_id INTEGER NOT NULL REFERENCES pos_articulos(id),
  sucursal_id INTEGER NOT NULL REFERENCES sucursales(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('entrada','venta','anulacion','ajuste')),
  cantidad INTEGER NOT NULL,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  venta_id INTEGER REFERENCES pos_ventas(id),
  nota TEXT,
  fecha TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX pos_mov_articulo ON pos_movimientos(articulo_id);

CREATE TABLE pos_gastos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  caja_id INTEGER NOT NULL REFERENCES pos_cajas(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('gasto','retiro')),
  concepto TEXT NOT NULL CHECK (length(trim(concepto)) > 0),
  monto_centavos INTEGER NOT NULL CHECK (monto_centavos > 0),
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
  fecha TEXT NOT NULL DEFAULT (datetime('now')),
  anulado_en TEXT,
  anulado_por INTEGER REFERENCES usuarios(id)
);
CREATE INDEX pos_gastos_caja ON pos_gastos(caja_id);

-- ---------- Recursos humanos ----------
CREATE TABLE rh_empleados (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL CHECK (length(trim(nombre)) > 0),
  documento TEXT,                                -- DPI
  telefono TEXT,
  direccion TEXT,
  contacto_emergencia TEXT,
  puesto TEXT,
  sucursal_id INTEGER REFERENCES sucursales(id),
  fecha_ingreso TEXT,
  estado TEXT NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo','suspendido','baja')),
  fecha_baja TEXT,
  notas TEXT,
  creado_en TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Solo el admin ve y cambia contratos y sueldos.
CREATE TABLE rh_contratos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  empleado_id INTEGER NOT NULL REFERENCES rh_empleados(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('indefinido','plazo_fijo','prueba','por_servicio')),
  inicio TEXT NOT NULL,
  fin TEXT,
  salario_centavos INTEGER NOT NULL CHECK (salario_centavos >= 0),   -- sueldo mensual
  bonificacion_centavos INTEGER NOT NULL DEFAULT 25000 CHECK (bonificacion_centavos >= 0), -- bonificación incentivo mensual
  jornada TEXT,
  notas TEXT,
  creado_por INTEGER REFERENCES usuarios(id),
  creado_en TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX rh_contratos_empleado ON rh_contratos(empleado_id);

CREATE TABLE rh_asistencia (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  empleado_id INTEGER NOT NULL REFERENCES rh_empleados(id),
  fecha TEXT NOT NULL,
  estado TEXT NOT NULL CHECK (estado IN ('presente','tarde','ausente','permiso','vacaciones','incapacidad','descanso')),
  entrada TEXT,
  salida TEXT,
  nota TEXT,
  registrado_por INTEGER REFERENCES usuarios(id),
  UNIQUE (empleado_id, fecha)
);
CREATE INDEX rh_asistencia_fecha ON rh_asistencia(fecha);

CREATE TABLE rh_permisos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  empleado_id INTEGER NOT NULL REFERENCES rh_empleados(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('permiso','vacaciones','incapacidad')),
  desde TEXT NOT NULL,
  hasta TEXT NOT NULL,
  dias INTEGER NOT NULL CHECK (dias > 0),
  motivo TEXT,
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','aprobado','rechazado')),
  creado_por INTEGER REFERENCES usuarios(id),
  creado_en TEXT NOT NULL DEFAULT (datetime('now')),
  resuelto_por INTEGER REFERENCES usuarios(id),
  resuelto_en TEXT
);
CREATE INDEX rh_permisos_empleado ON rh_permisos(empleado_id);

CREATE TABLE rh_desempeno (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  empleado_id INTEGER NOT NULL REFERENCES rh_empleados(id),
  periodo TEXT NOT NULL,                         -- AAAA-MM
  puntualidad INTEGER NOT NULL CHECK (puntualidad BETWEEN 1 AND 5),
  atencion INTEGER NOT NULL CHECK (atencion BETWEEN 1 AND 5),
  ventas INTEGER NOT NULL CHECK (ventas BETWEEN 1 AND 5),
  equipo INTEGER NOT NULL CHECK (equipo BETWEEN 1 AND 5),
  comentario TEXT,
  evaluador_id INTEGER REFERENCES usuarios(id),
  creado_en TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX rh_desempeno_empleado ON rh_desempeno(empleado_id);

CREATE TABLE rh_nominas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo TEXT NOT NULL CHECK (tipo IN ('mensual','quincenal')),
  desde TEXT NOT NULL,
  hasta TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','cerrada')),
  creada_por INTEGER REFERENCES usuarios(id),
  creada_en TEXT NOT NULL DEFAULT (datetime('now')),
  cerrada_en TEXT
);

CREATE TABLE rh_nomina_lineas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nomina_id INTEGER NOT NULL REFERENCES rh_nominas(id),
  empleado_id INTEGER NOT NULL REFERENCES rh_empleados(id),
  sueldo_centavos INTEGER NOT NULL DEFAULT 0,
  bonificacion_centavos INTEGER NOT NULL DEFAULT 0,
  extras_centavos INTEGER NOT NULL DEFAULT 0,
  igss_centavos INTEGER NOT NULL DEFAULT 0,
  descuento_ausencias_centavos INTEGER NOT NULL DEFAULT 0,
  otros_descuentos_centavos INTEGER NOT NULL DEFAULT 0,
  neto_centavos INTEGER NOT NULL DEFAULT 0,
  nota TEXT,
  UNIQUE (nomina_id, empleado_id)
);

CREATE UNIQUE INDEX rh_desempeno_mes ON rh_desempeno(empleado_id, periodo);
