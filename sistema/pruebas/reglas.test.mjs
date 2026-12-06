// Prueba las reglas de la base con SQLite en memoria (no toca ningún dato real).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { normalizar } from '../comun/normalizar.mjs';

function base() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(readFileSync(new URL('../migraciones/0001_esquema.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('../migraciones/0002_equivalencias.sql', import.meta.url), 'utf8'));
  db.exec(`INSERT INTO usuarios (id,nombre,rol,sucursal_id) VALUES (1,'Prueba','empleada',1);
    INSERT INTO productos (id,titulo,precio_centavos) VALUES (1,'Libro A',34800);
    INSERT INTO movimientos (producto_id,sucursal_id,tipo,cantidad) VALUES (1,1,'inicial',2);`);
  return db;
}
const uno = (db, sql) => db.prepare(sql).get();
const stock = (db) => uno(db, 'SELECT cantidad c FROM existencias WHERE producto_id=1 AND sucursal_id=1').c;
function vender(db, id, unidades) {
  db.exec(`INSERT INTO ventas (id,clave,sucursal_id,usuario_id,forma_pago,total_centavos) VALUES (${id},'v${id}',1,1,'efectivo',${34800 * unidades});
    INSERT INTO venta_detalle (venta_id,producto_id,cantidad,precio_centavos) VALUES (${id},1,${unidades},34800);
    INSERT INTO movimientos (producto_id,sucursal_id,tipo,cantidad,usuario_id,venta_id) VALUES (1,1,'venta',${-unidades},1,${id});`);
}
const ingresos = (db) => uno(db, 'SELECT COALESCE(SUM(total_centavos),0) t FROM ingresos_por_dia').t;

test('una venta resta inventario y suma ingresos', () => {
  const db = base();
  vender(db, 1, 1);
  assert.equal(stock(db), 1);
  assert.equal(ingresos(db), 34800);
});

test('anular devuelve las unidades, resta ingresos y exige motivo', () => {
  const db = base();
  vender(db, 1, 1);
  assert.throws(() => db.exec("UPDATE ventas SET anulada_en=datetime('now'), anulada_por=1 WHERE id=1"));
  db.exec(`UPDATE ventas SET anulada_en=datetime('now'), anulada_por=1, motivo_anulacion='Error' WHERE id=1;
    INSERT INTO movimientos (producto_id,sucursal_id,tipo,cantidad,usuario_id,venta_id) VALUES (1,1,'anulacion',1,1,1);`);
  assert.equal(stock(db), 2);
  assert.equal(ingresos(db), 0);
  assert.throws(() => db.exec("UPDATE ventas SET motivo_anulacion='Otro' WHERE id=1"), /ya está anulada/);
});

test('vender más de lo que hay deja 0 y crea un aviso', () => {
  const db = base();
  vender(db, 1, 3);
  assert.equal(stock(db), 0);
  assert.equal(uno(db, "SELECT COUNT(*) n FROM pendientes WHERE tipo='existencia_por_corregir'").n, 1);
});

test('vender justo lo que hay no crea aviso', () => {
  const db = base();
  vender(db, 1, 2);
  assert.equal(uno(db, 'SELECT COUNT(*) n FROM pendientes').n, 0);
});

test('la misma venta no se guarda dos veces', () => {
  const db = base();
  vender(db, 1, 1);
  assert.throws(() => db.exec("INSERT INTO ventas (clave,sucursal_id,usuario_id,forma_pago,total_centavos) VALUES ('v1',1,1,'efectivo',1)"), /UNIQUE/);
});

test('no se borran productos, ventas ni movimientos', () => {
  const db = base();
  vender(db, 1, 1);
  for (const t of ['movimientos', 'venta_detalle', 'ventas', 'productos']) assert.throws(() => db.exec(`DELETE FROM ${t}`), undefined, t);
});

test('un movimiento hecho por una persona exige decir quién', () => {
  const db = base();
  assert.throws(() => db.exec("INSERT INTO movimientos (producto_id,sucursal_id,tipo,cantidad) VALUES (1,1,'entrada',1)"), /CHECK/);
});

test('la oferta vigente se aplica y la vencida no', () => {
  const db = base();
  const vigente = () => uno(db, 'SELECT precio_vigente_centavos p FROM productos_vista WHERE id=1').p;
  db.exec('UPDATE productos SET precio_oferta_centavos=32000');
  assert.equal(vigente(), 32000);
  db.exec("UPDATE productos SET oferta_hasta='2000-01-01'");
  assert.equal(vigente(), 34800);
});

test('el ISBN puede repetirse', () => {
  const db = base();
  db.exec("INSERT INTO productos (titulo,isbn) VALUES ('B','123'),('C','123')");
});

test('reconoce lo mismo escrito de otra forma', () => {
  assert.equal(normalizar('version', 'rvr 60'), 'RVR1960');
  assert.equal(normalizar('version', 'RVR60 / NVI'), 'RVR1960 / NVI');
  assert.equal(normalizar('editorial', 'vida'), 'Editorial Vida');
  assert.equal(normalizar('cubierta', 'IMITACION CUERO'), 'Imitación piel');
  assert.equal(normalizar('categoria', 'damas', ['Damas']), 'Damas');
  assert.equal(normalizar('version', 'N/A'), null);
});

test('no mezcla cosas distintas', () => {
  assert.equal(normalizar('version', 'RVR77'), 'RVR77');
  assert.equal(normalizar('version', 'RV2020'), 'RV2020');
  assert.equal(normalizar('editorial', 'Sociedad Bíblica'), 'Sociedad Bíblica');
});
