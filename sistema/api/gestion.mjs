// Herramientas de jefatura: existencias, movimientos, pendientes y reportes.
import { Fallo, exigirJefatura } from './acceso.mjs';

const todas = async (sentencia) => (await sentencia.all()).results;
const HOY = "date('now','-6 hours')"; // Guatemala es UTC-6 todo el año.
const entero = (v) => (typeof v === 'number' || /^\d+$/.test(v ?? '') ? Number(v) : NaN);

const STOCK = 'COALESCE((SELECT cantidad FROM existencias WHERE producto_id = ?1 AND sucursal_id = ?2), 0)';

// Corregir lo que dice el sistema, o pasar unidades de una sucursal a otra.
export async function existencias(env, usuario, id, datos) {
  exigirJefatura(usuario);
  const clave = String(datos.clave ?? '');
  if (!/^[\w-]{8,64}$/.test(clave)) throw new Fallo(400, 'Datos incompletos. Vuelve a abrir la pantalla');
  if (await env.DB.prepare('SELECT clave FROM operaciones WHERE clave = ?').bind(clave).first()) return { repetida: true };
  if (!(await env.DB.prepare('SELECT id FROM productos WHERE id = ?').bind(id).first())) throw new Fallo(404, 'Ese producto no existe');

  const sucursales = (await todas(env.DB.prepare('SELECT id, nombre FROM sucursales WHERE activa = 1')));
  const de = sucursales.find((s) => s.id === entero(datos.sucursal_id));
  if (!de) throw new Fallo(400, 'Elige la sucursal');
  const cantidad = entero(datos.cantidad);
  const motivo = String(datos.motivo ?? '').trim().slice(0, 200);
  if (motivo.length < 3) throw new Fallo(400, 'Escribe el motivo');

  const lote = [env.DB.prepare('INSERT INTO operaciones (clave, usuario_id) VALUES (?, ?)').bind(clave, usuario.id)];
  if (datos.accion === 'corregir') {
    const antes = entero(datos.antes);
    if (!Number.isInteger(cantidad) || cantidad > 10000) throw new Fallo(400, 'Escribe cuántas unidades hay de verdad');
    if (cantidad === antes) throw new Fallo(400, 'Esa ya es la cantidad que tiene el sistema');
    // Solo se aplica si el número sigue siendo el que se vio en pantalla.
    lote.push(env.DB.prepare(
      `INSERT INTO movimientos (producto_id, sucursal_id, tipo, cantidad, usuario_id, nota)
       SELECT ?1, ?2, 'ajuste', ?3 - ${STOCK}, ?4, ?5 WHERE ${STOCK} = ?6`,
    ).bind(id, de.id, cantidad, usuario.id, motivo, antes));
    lote.push(env.DB.prepare(
      `UPDATE pendientes SET resuelto_en = datetime('now'), resuelto_por = ?3
       WHERE tipo = 'existencia_por_corregir' AND producto_id = ?1 AND sucursal_id = ?2 AND resuelto_en IS NULL AND ${STOCK} = ?4`,
    ).bind(id, de.id, usuario.id, cantidad));
  } else if (datos.accion === 'trasladar') {
    const a = sucursales.find((s) => s.id === entero(datos.destino_id));
    if (!a || a.id === de.id) throw new Fallo(400, 'Elige otra sucursal de destino');
    if (!Number.isInteger(cantidad) || cantidad < 1) throw new Fallo(400, 'Escribe cuántas unidades se trasladan');
    // Primero la que recibe: así las dos instrucciones comprueban la misma existencia de origen.
    const mover = (sucursal, n, nota) => env.DB.prepare(
      `INSERT INTO movimientos (producto_id, sucursal_id, tipo, cantidad, usuario_id, nota)
       SELECT ?1, ?3, 'traslado', ?4, ?5, ?6 WHERE ${STOCK} >= ?7`,
    ).bind(id, de.id, sucursal, n, usuario.id, nota, cantidad);
    lote.push(mover(a.id, cantidad, `Desde ${de.nombre}: ${motivo}`), mover(de.id, -cantidad, `Hacia ${a.nombre}: ${motivo}`));
  } else throw new Fallo(400, 'Acción no válida');

  const resultado = await env.DB.batch(lote);
  if (!resultado[1].meta.changes) {
    await env.DB.prepare('DELETE FROM operaciones WHERE clave = ?').bind(clave).run();
    throw new Fallo(409, datos.accion === 'trasladar' ? `No hay suficientes unidades en ${de.nombre}` : 'La existencia cambió mientras tanto. Revisa y vuelve a intentar');
  }
  return { ok: true };
}

export async function movimientos(env, usuario, id) {
  exigirJefatura(usuario);
  return todas(env.DB.prepare(
    `SELECT m.id, datetime(m.fecha,'-6 hours') AS fecha, m.tipo, m.cantidad, m.nota, m.venta_id, s.nombre AS sucursal, u.nombre AS quien
     FROM movimientos m JOIN sucursales s ON s.id = m.sucursal_id LEFT JOIN usuarios u ON u.id = m.usuario_id
     WHERE m.producto_id = ? ORDER BY m.id DESC LIMIT 30`,
  ).bind(id));
}

export async function pendientes(env, usuario) {
  exigirJefatura(usuario);
  return todas(env.DB.prepare(
    `SELECT x.id, x.tipo, x.detalle, x.producto_id, p.titulo, s.nombre AS sucursal
     FROM pendientes x LEFT JOIN productos p ON p.id = x.producto_id LEFT JOIN sucursales s ON s.id = x.sucursal_id
     WHERE x.resuelto_en IS NULL ORDER BY x.tipo, x.producto_id, x.id`,
  ));
}

const esFecha = (t) => /^\d{4}-\d{2}-\d{2}$/.test(t ?? '') && !Number.isNaN(Date.parse(`${t}T00:00:00Z`));

export async function reportes(env, usuario, desde, hasta) {
  exigirJefatura(usuario);
  const hoy = (await env.DB.prepare(`SELECT ${HOY} AS d`).first()).d;
  const b = esFecha(hasta) ? hasta : hoy;
  const a = esFecha(desde) && desde <= b ? desde : b;
  const rango = "date(v.fecha,'-6 hours') BETWEEN ?1 AND ?2";
  const consulta = (sql) => todas(env.DB.prepare(sql).bind(a, b));
  const [dias, sucursales, pagos, vendedores, masVendidos, anuladas, inventario] = await Promise.all([
    consulta(`SELECT date(v.fecha,'-6 hours') AS dia, COUNT(*) AS ventas, SUM(v.total_centavos) AS total FROM ventas v WHERE v.anulada_en IS NULL AND ${rango} GROUP BY dia ORDER BY dia`),
    consulta(`SELECT s.nombre, COUNT(*) AS ventas, SUM(v.total_centavos) AS total FROM ventas v JOIN sucursales s ON s.id = v.sucursal_id WHERE v.anulada_en IS NULL AND ${rango} GROUP BY s.id ORDER BY total DESC`),
    consulta(`SELECT v.forma_pago, COUNT(*) AS ventas, SUM(v.total_centavos) AS total FROM ventas v WHERE v.anulada_en IS NULL AND ${rango} GROUP BY v.forma_pago ORDER BY total DESC`),
    consulta(`SELECT u.nombre, COUNT(*) AS ventas, SUM(v.total_centavos) AS total FROM ventas v JOIN usuarios u ON u.id = v.usuario_id WHERE v.anulada_en IS NULL AND ${rango} GROUP BY u.id ORDER BY total DESC`),
    consulta(`SELECT p.id, p.titulo, SUM(d.cantidad) AS unidades, SUM(d.cantidad * d.precio_centavos) AS total FROM venta_detalle d JOIN ventas v ON v.id = d.venta_id JOIN productos p ON p.id = d.producto_id WHERE v.anulada_en IS NULL AND ${rango} GROUP BY p.id ORDER BY unidades DESC, total DESC LIMIT 10`),
    consulta(`SELECT COUNT(*) AS ventas, COALESCE(SUM(v.total_centavos), 0) AS total FROM ventas v WHERE v.anulada_en IS NOT NULL AND ${rango}`),
    todas(env.DB.prepare('SELECT s.nombre, COALESCE(SUM(e.cantidad),0) AS unidades, COALESCE(SUM(e.cantidad * p.precio_centavos),0) AS valor FROM sucursales s LEFT JOIN existencias e ON e.sucursal_id = s.id LEFT JOIN productos p ON p.id = e.producto_id AND p.activo = 1 WHERE s.activa = 1 GROUP BY s.id ORDER BY s.id')),
  ]);
  return {
    desde: a, hasta: b, hoy, dias, sucursales, pagos, vendedores, masVendidos, anuladas: anuladas[0], inventario,
    ventas: dias.reduce((s, d) => s + d.ventas, 0), total: dias.reduce((s, d) => s + d.total, 0),
  };
}
