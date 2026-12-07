-- Pagos al personal (sueldos, adelantos, pagos finales) y calendario de vacaciones elegido por cada empleado.
ALTER TABLE rh_empleados ADD COLUMN usuario_id INTEGER REFERENCES usuarios(id);  -- su usuario para firmar con PIN
CREATE UNIQUE INDEX rh_empleados_usuario ON rh_empleados(usuario_id) WHERE usuario_id IS NOT NULL;

CREATE TABLE rh_pagos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  empleado_id INTEGER NOT NULL REFERENCES rh_empleados(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('sueldo','adelanto','pago_final','otro')),
  estado TEXT NOT NULL DEFAULT 'pagado' CHECK (estado IN ('solicitado','pagado','rechazado','anulado')),
  monto_centavos INTEGER NOT NULL CHECK (monto_centavos > 0),
  fecha TEXT,                         -- día en que se entregó el dinero
  concepto TEXT,
  periodo TEXT,                       -- a qué mes o quincena corresponde (texto libre corto)
  descontado INTEGER NOT NULL DEFAULT 0,   -- un adelanto ya descontado del sueldo
  motivo TEXT,                        -- por qué se rechazó o anuló
  creado_por INTEGER REFERENCES usuarios(id),
  resuelto_por INTEGER REFERENCES usuarios(id),
  resuelto_en TEXT,
  creado_en TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX rh_pagos_empleado ON rh_pagos(empleado_id);

-- Días en que nadie puede salir de vacaciones, además de los que el sistema ya sabe (festivos, diciembre, etc.).
CREATE TABLE rh_dias_bloqueados (
  fecha TEXT PRIMARY KEY,
  motivo TEXT NOT NULL
);
