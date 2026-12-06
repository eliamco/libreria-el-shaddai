// Ventas, anulaciones y entradas de mercadería. Los precios SIEMPRE los pone el servidor.
import { Fallo, esJefatura, responsable } from './acceso.mjs';

const PAGOS = ['efectivo', 'transferencia', 'contra_entrega'];
const todas = async (sentencia) => (await sentencia.all()).results;
const q = (c) => `Q ${(c / 100).toFixed(2)}`;
// Guatemala es UTC-6 todo el año.
const HOY = "date('now','-6 hours')";

function claveValida(clave) {
  if (typeof clave !== 'string' || !/^[\w-]{8,64}$/.test(clave)) throw new Fallo(400, 'Datos incompletos. Vuelve a abrir la pantalla');
  return clave;
}

async function sucursalDe(env, usuario, pedida) {
  if (usuario.rol === 'telefono') return usuario.sucursal_id;
  const id = Number(pedida) || usuario.sucursal_id;
  const s = await env.DB.prepare('SELECT id FROM sucursales WHERE id = ? AND activa = 1').bind(id ?? 0).first();
  if (!s) throw new Fallo(400, 'Elige la sucursal');
  return s.id;
}

// Junta renglones repetidos y trae cada producto con su existencia en la sucursal.
async function renglones(env, items, sucursal) {
  if (!Array.isArray(items) || !items.length) throw new Fallo(400, 'Agrega al menos un producto');
  if (items.length > 40) throw new Fallo(400, 'Máximo 40 productos distintos por vez');
  const cantidades = new Map();
  for (const i of items) {
    const id = Number(i?.producto_id);
    const n = Number(i?.cantidad);
    if (!Number.isInteger(id) || !Number.isInteger(n) || n < 1 || n > 999) throw new Fallo(400, 'Cantidad no válida');
    cantidades.set(id, (cantidades.get(id) ?? 0) + n);
  }
  const filas = await todas(env.DB.prepare(
    `SELECT p.id, p.titulo, p.activo, p.precio_centavos, p.precio_vigente_centavos,
       COALESCE((SELECT cantidad FROM existencias WHERE producto_id = p.id AND sucursal_id = ?), 0) AS stock
     FROM productos_vista p WHERE p.id IN (SELECT value FROM json_each(?))`,
  ).bind(sucursal, JSON.stringify([...cantidades.keys()])));
  return [...cantidades].map(([id, cantidad]) => {
    const p = filas.find((f) => f.id === id);
    if (!p || !p.activo) throw new Fallo(400, `El producto ID ${id} no está activo`);
    return { ...p, cantidad };
  });
}

export async function vender(env, usuario, datos) {
  const clave = claveValida(datos.clave);
  const repetida = () => env.DB.prepare('SELECT id, total_centavos FROM ventas WHERE clave = ?').bind(clave).first();
  const ya = await repetida();
  if (ya) return { ...ya, avisos: [], repetida: true };

  const firma = await responsable(env, usuario, datos.quien);
  const sucursal = await sucursalDe(env, usuario, datos.sucursal_id);
  if (!PAGOS.includes(datos.forma_pago)) throw new Fallo(400, 'Elige la forma de pago');
  const lista = await renglones(env, datos.items, sucursal);

  const sinPrecio = lista.filter((p) => p.precio_vigente_centavos === null);
  if (sinPrecio.length) throw new Fallo(400, `Sin precio: ${sinPrecio.map((p) => p.titulo).join(', ')}. Pide a jefatura que se lo ponga`);
  const total = lista.reduce((suma, p) => suma + p.precio_vigente_centavos * p.cantidad, 0);
  if (datos.total_esperado !== total) throw new Fallo(409, `Un precio cambió: ahora el total es ${q(total)}. Revisa y confirma otra vez`);

  const venta = '(SELECT id FROM ventas WHERE clave = ?)';
  const lote = [env.DB.prepare('INSERT INTO ventas (clave, sucursal_id, usuario_id, forma_pago, total_centavos) VALUES (?, ?, ?, ?, ?)')
    .bind(clave, sucursal, firma.id, datos.forma_pago, total)];
  // Una sola instrucción por tabla: los renglones viajan juntos.
  const renglonesJson = JSON.stringify(lista.map((p) => [p.id, p.cantidad, p.precio_vigente_centavos, p.precio_centavos]));
  lote.push(env.DB.prepare(`INSERT INTO venta_detalle (venta_id, producto_id, cantidad, precio_centavos, precio_normal_centavos)
    SELECT ${venta}, value->>0, value->>1, value->>2, value->>3 FROM json_each(?)`).bind(clave, renglonesJson));
  lote.push(env.DB.prepare(`INSERT INTO movimientos (producto_id, sucursal_id, tipo, cantidad, usuario_id, venta_id)
    SELECT value->>0, ?, 'venta', -(value->>1), ?, ${venta} FROM json_each(?)`).bind(sucursal, firma.id, clave, renglonesJson));
  try {
    await env.DB.batch(lote);
  } catch (error) {
    const guardada = await repetida();
    if (guardada) return { ...guardada, avisos: [], repetida: true };
    throw error;
  }
  const avisos = lista.filter((p) => p.cantidad > p.stock)
    .map((p) => `"${p.titulo}": el sistema tenía ${p.stock} y salieron ${p.cantidad}. Quedó en Por revisar`);
  return { ...(await repetida()), avisos };
}

export async function anular(env, usuario, id, datos) {
  const firma = await responsable(env, usuario, datos.quien);
  const motivo = String(datos.motivo ?? '').trim().slice(0, 300);
  if (motivo.length < 3) throw new Fallo(400, 'Escribe por qué se anula');
  const v = await env.DB.prepare('SELECT id, sucursal_id, anulada_en FROM ventas WHERE id = ?').bind(id).first();
  if (!v || (usuario.rol === 'telefono' && v.sucursal_id !== usuario.sucursal_id)) throw new Fallo(404, 'Esa venta no existe');
  if (v.anulada_en) throw new Fallo(409, 'Esa venta ya estaba anulada');
  // Primero se devuelven las unidades (solo si sigue sin anular) y después se marca.
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO movimientos (producto_id, sucursal_id, tipo, cantidad, usuario_id, venta_id, nota)
       SELECT d.producto_id, v.sucursal_id, 'anulacion', d.cantidad, ?, v.id, ?
       FROM venta_detalle d JOIN ventas v ON v.id = d.venta_id WHERE v.id = ? AND v.anulada_en IS NULL`,
    ).bind(firma.id, motivo, id),
    env.DB.prepare("UPDATE ventas SET anulada_en = datetime('now'), anulada_por = ?, motivo_anulacion = ? WHERE id = ? AND anulada_en IS NULL")
      .bind(firma.id, motivo, id),
  ]);
  return { id };
}

// Jefatura ve cualquier día y las dos sucursales; los demás solo el día de hoy.
export async function listar(env, usuario, fecha) {
  const jefatura = esJefatura(usuario);
  const hoy = (await env.DB.prepare(`SELECT ${HOY} AS d`).first()).d;
  const dia = jefatura && /^\d{4}-\d{2}-\d{2}$/.test(fecha ?? '') ? fecha : hoy;
  const sucursal = usuario.rol === 'telefono' ? usuario.sucursal_id : null;
  const filtro = `date(v.fecha,'-6 hours') = ?1 AND (?2 IS NULL OR v.sucursal_id = ?2)`;
  const [ventas, detalle] = await Promise.all([
    todas(env.DB.prepare(
      `SELECT v.id, time(v.fecha,'-6 hours') AS hora, s.nombre AS sucursal, u.nombre AS vendio, v.forma_pago, v.total_centavos,
         v.anulada_en, a.nombre AS anulo, v.motivo_anulacion
       FROM ventas v JOIN sucursales s ON s.id = v.sucursal_id JOIN usuarios u ON u.id = v.usuario_id
       LEFT JOIN usuarios a ON a.id = v.anulada_por WHERE ${filtro} ORDER BY v.id DESC`,
    ).bind(dia, sucursal)),
    todas(env.DB.prepare(
      `SELECT d.venta_id, d.cantidad, d.precio_centavos, d.precio_normal_centavos, p.id AS producto_id, p.titulo
       FROM venta_detalle d JOIN ventas v ON v.id = d.venta_id JOIN productos p ON p.id = d.producto_id WHERE ${filtro}`,
    ).bind(dia, sucursal)),
  ]);
  for (const v of ventas) v.items = detalle.filter((d) => d.venta_id === v.id);
  const validas = ventas.filter((v) => !v.anulada_en);
  return { dia, hoy, ventas, cantidad: validas.length, total_centavos: jefatura ? validas.reduce((s, v) => s + v.total_centavos, 0) : null };
}

export async function entrar(env, usuario, datos) {
  const clave = claveValida(datos.clave);
  const repetida = () => env.DB.prepare('SELECT clave FROM operaciones WHERE clave = ?').bind(clave).first();
  if (await repetida()) return { unidades: 0, repetida: true };

  const firma = await responsable(env, usuario, datos.quien);
  const sucursal = await sucursalDe(env, usuario, datos.sucursal_id);
  const lista = await renglones(env, datos.items, sucursal);
  const nota = String(datos.nota ?? '').trim().slice(0, 200) || null;
  const lote = [env.DB.prepare('INSERT INTO operaciones (clave, usuario_id) VALUES (?, ?)').bind(clave, firma.id)];
  lote.push(env.DB.prepare(`INSERT INTO movimientos (producto_id, sucursal_id, tipo, cantidad, usuario_id, nota)
    SELECT value->>0, ?, 'entrada', value->>1, ?, ? FROM json_each(?)`).bind(sucursal, firma.id, nota, JSON.stringify(lista.map((p) => [p.id, p.cantidad]))));
  try {
    await env.DB.batch(lote);
  } catch (error) {
    if (await repetida()) return { unidades: 0, repetida: true };
    throw error;
  }
  return { unidades: lista.reduce((s, p) => s + p.cantidad, 0) };
}
