-- SOLO PARA PROBAR EN TU COMPUTADORA. Nunca cargar en la base publicada.
-- Cuentas: admin, jefe, subjefe, telefono.cc, telefono.20oc. Contraseña de prueba: prueba1234
-- El PIN de las empleadas de prueba es 1234.
INSERT OR IGNORE INTO usuarios (id, nombre, rol, usuario, sucursal_id) VALUES
 (1, 'Admin de prueba', 'admin', 'admin', NULL),
 (2, 'Jefe de prueba', 'jefe', 'jefe', NULL),
 (3, 'Sub jefe de prueba', 'subjefe', 'subjefe', NULL),
 (4, 'Teléfono Centro Comercial', 'telefono', 'telefono.cc', 1),
 (5, 'Teléfono 20 OC', 'telefono', 'telefono.20oc', 2);
INSERT OR IGNORE INTO usuarios (id, nombre, rol, sucursal_id, pin_hash, pin_sal) VALUES
 (6, 'Empleada de prueba 1', 'empleada', 1, 'fc890d458cecd433f71803a443e721ee418e72dc9e2f33c405bc83751d21231c', 'sal-de-prueba'),
 (7, 'Empleada de prueba 2', 'empleada', 2, 'fc890d458cecd433f71803a443e721ee418e72dc9e2f33c405bc83751d21231c', 'sal-de-prueba');

-- Pone la contraseña de prueba a las cuentas que todavía no tienen (también en bases creadas antes).
UPDATE usuarios SET usuario = 'admin', clave_sal = '10000:ff82d585-3f81-4f8d-a05d-d3e1a5ebdff8', clave_hash = '7cb39b6beb6d07262139eecd672a2e5d47490e7d02f9cc651f2facd5cdd00326' WHERE id = 1 AND clave_hash IS NULL AND usuario IN ('admin@prueba.test', 'admin');
UPDATE usuarios SET usuario = 'jefe', clave_sal = '10000:9d3d6d22-c0d5-4f50-ac94-761573c56f92', clave_hash = '5b6ffb5eb722e059cb75bbd52343a529b684876b472646ae00e4954bf395ea65' WHERE id = 2 AND clave_hash IS NULL AND usuario IN ('jefe@prueba.test', 'jefe');
UPDATE usuarios SET usuario = 'subjefe', clave_sal = '10000:8b560678-e9fa-4451-8943-61b27cba1c52', clave_hash = 'b89611b316460b012c8ee6371213075690b8d43951fd51f39496f590ea32c2d1' WHERE id = 3 AND clave_hash IS NULL AND usuario IN ('subjefe@prueba.test', 'subjefe');
UPDATE usuarios SET usuario = 'telefono.cc', clave_sal = '10000:04b02fc3-813a-4468-888f-04d868c7b14a', clave_hash = '192c62b1f9ff42c9b2cedca1e08f9550b90f8d5904be9191a75c6b6207f29add' WHERE id = 4 AND clave_hash IS NULL AND usuario IN ('telefono.cc@prueba.test', 'telefono.cc');
UPDATE usuarios SET usuario = 'telefono.20oc', clave_sal = '10000:cc9929f5-0d01-425f-8e71-c959b49b138d', clave_hash = '6b65fb88823ce85059ca3ffca682a212f25c7acf42e08f5ba868ca5ad3a9ec2c' WHERE id = 5 AND clave_hash IS NULL AND usuario IN ('telefono.20oc@prueba.test', 'telefono.20oc');
