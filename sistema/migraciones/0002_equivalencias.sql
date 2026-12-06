-- Formas distintas de escribir lo mismo. El panel las consulta al guardar.
CREATE TABLE equivalencias (
  campo TEXT NOT NULL,
  clave TEXT NOT NULL,     -- texto sin tildes, mayúsculas ni espacios
  valor TEXT NOT NULL,     -- como debe guardarse
  PRIMARY KEY (campo, clave)
);
