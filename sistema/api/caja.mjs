// CAJA: ventas que no son libros (juguetes, regalos, etc.). Todo en tablas pos_*, separado de los libros.
// Los precios de los artículos registrados SIEMPRE los pone el servidor. Una venta libre lleva descripción y precio escritos a mano.
import { Fallo, esJefatura, exigirJefatura, responsable } from './acceso.mjs';

const PAGOS = ['efectivo', 'tarjeta', 'transferencia'];
const todas = async (sentencia) => (await sentencia.all()).results;
const q = (c) => `Q ${(c / 100).toFixed(2)}`;
// Guatemala es UTC-6 todo el año.
const HOY = "date('now','-6 hours')";
const centavos = (v, nombre = 'El monto') => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 100000000) throw new Fallo(400, `${nombre} no es válido`);
  return n;
};
const texto = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);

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

const cajaAbierta = (env, sucursal) => env.DB.prepare(
  `SELECT c.*, datetime(c.abierta_en,'-6 hours') AS abierta_local, u.nombre AS abrio FROM pos_cajas c JOIN usuarios u ON u.id = c.abierta_por WHERE c.sucursal_id = ? AND c.cerrada_en IS NULL`,
).bind(sucursal).first();

// Lo que debería haber en la gaveta: fondo + efectivo cobrado - gastos - retiros.
async function resumen(env, caja) {
  const [pagos, salidas] = await Promise.all([
    todas(env.DB.prepare('SELECT forma_pago, COUNT(*) AS ventas, COALESCE(SUM(total_centavos),0) AS total FROM pos_ventas WHERE caja_id = ? AND anulada_en IS NULL GROUP BY forma_pago').bind(caja.id)),
    todas(env.DB.prepare('SELECT tipo, COALESCE(SUM(monto_centavos),0) AS total FROM pos_gastos WHERE caja_id = ? AND anulado_en IS NULL GROUP BY tipo').bind(caja.id)),
  ]);
  const por = (lista, k, v) => lista.find((x) => x[k] === v)?.total ?? 0;
  const r = {
    fondo_centavos: caja.fondo_centavos,
    efectivo_centavos: por(pagos, 'forma_pago', 'efectivo'),
    tarjeta_centavos: por(pagos, 'forma_pago', 'tarjeta'),
    transferencia_centavos: por(pagos, 'forma_pago', 'transferencia'),
    ventas: pagos.reduce((s, x) => s + x.ventas, 0),
    gastos_centavos: por(salidas, 'tipo', 'gasto'),
    retiros_centavos: por(salidas, 'tipo', 'retiro'),
  };
  r.vendido_centavos = r.efectivo_centavos + r.tarjeta_centavos + r.transferencia_centavos;
  r.esperado_centavos = r.fondo_centavos + r.efectivo_centavos - r.gastos_centavos - r.retiros_centavos;
  return r;
}

async function estado(env, usuario, url) {
  const sucursal = await sucursalDe(env, usuario, url.searchParams.get('sucursal'));
  const caja = await cajaAbierta(env, sucursal);
  const jefatura = esJefatura(usuario);
  const salida = { sucursal, caja: null, resumen: null, gastos: [] };
  if (!caja) return salida;
  const r = await resumen(env, caja);
  salida.caja = { id: caja.id, abierta_en: caja.abierta_local, abrio: caja.abrio, fondo_centavos: caja.fondo_centavos };
  // Quien no es jefatura ve solo el fondo y las ventas contadas; el "esperado" se le muestra al cerrar.
  salida.resumen = jefatura ? r : { fondo_centavos: r.fondo_centavos, ventas: r.ventas };
  salida.gastos = await todas(env.DB.prepare(
    `SELECT g.id, g.tipo, g.concepto, g.monto_centavos, time(g.fecha,'-6 hours') AS hora, u.nombre AS quien, g.anulado_en
     FROM pos_gastos g JOIN usuarios u ON u.id = g.usuario_id WHERE g.caja_id = ? ORDER BY g.id DESC`,
  ).bind(caja.id));
  return salida;
}

async function abrir(env, usuario, d) {
  const firma = await responsable(env, usuario, d.quien);
  const sucursal = await sucursalDe(env, usuario, d.sucursal_id);
  const fondo = centavos(d.fondo_centavos, 'El efectivo inicial');
  if (await cajaAbierta(env, sucursal)) throw new Fallo(409, 'La caja ya estaba abierta');
  try {
    await env.DB.prepare('INSERT INTO pos_cajas (sucursal_id, abierta_por, fondo_centavos) VALUES (?, ?, ?)').bind(sucursal, firma.id, fondo).run();
  } catch (error) {
    if (await cajaAbierta(env, sucursal)) throw new Fallo(409, 'La caja ya estaba abierta');
    throw error;
  }
  return { ok: true };
}

async function cerrar(env, usuario, d) {
  const firma = await responsable(env, usuario, d.quien);
  const sucursal = await sucursalDe(env, usuario, d.sucursal_id);
  const caja = await cajaAbierta(env, sucursal);
  if (!caja) throw new Fallo(409, 'La caja ya estaba cerrada');
  const contado = centavos(d.contado_centavos, 'El efectivo contado');
  const r = await resumen(env, caja);
  const diferencia = contado - r.esperado_centavos;
  const nota = texto(d.nota, 300) || null;
  if (diferencia !== 0 && !nota) throw new Fallo(400, 'Hay diferencia: escribe una nota para explicarla');
  const res = await env.DB.prepare(
    `UPDATE pos_cajas SET cerrada_en = datetime('now'), cerrada_por = ?, esperado_centavos = ?, contado_centavos = ?, diferencia_centavos = ?, nota_cierre = ?
     WHERE id = ? AND cerrada_en IS NULL`,
  ).bind(firma.id, r.esperado_centavos, contado, diferencia, nota, caja.id).run();
  if (!res.meta.changes) throw new Fallo(409, 'La caja ya estaba cerrada');
  return { id: caja.id, ...r, contado_centavos: contado, diferencia_centavos: diferencia };
}

async function gasto(env, usuario, d) {
  const firma = await responsable(env, usuario, d.quien);
  const sucursal = await sucursalDe(env, usuario, d.sucursal_id);
  const caja = await cajaAbierta(env, sucursal);
  if (!caja) throw new Fallo(409, 'Abre la caja primero');
  if (!['gasto', 'retiro'].includes(d.tipo)) throw new Fallo(400, 'Elige si es gasto o retiro');
  const concepto = texto(d.concepto, 120);
  if (concepto.length < 3) throw new Fallo(400, 'Escribe para qué fue');
  const monto = centavos(d.monto_centavos);
  if (monto < 1) throw new Fallo(400, 'El monto debe ser mayor que cero');
  await env.DB.prepare('INSERT INTO pos_gastos (caja_id, tipo, concepto, monto_centavos, usuario_id) VALUES (?, ?, ?, ?, ?)').bind(caja.id, d.tipo, concepto, monto, firma.id).run();
  return { ok: true };
}

async function anularGasto(env, usuario, id) {
  exigirJefatura(usuario);
  const g = await env.DB.prepare('SELECT g.id, c.cerrada_en FROM pos_gastos g JOIN pos_cajas c ON c.id = g.caja_id WHERE g.id = ?').bind(id).first();
  if (!g) throw new Fallo(404, 'Ese movimiento no existe');
  if (g.cerrada_en) throw new Fallo(409, 'Esa caja ya está cerrada');
  await env.DB.prepare("UPDATE pos_gastos SET anulado_en = datetime('now'), anulado_por = ? WHERE id = ? AND anulado_en IS NULL").bind(usuario.id, id).run();
  return { ok: true };
}

// ---------- artículos ----------
async function articulos(env, usuario, url) {
  const sucursal = await sucursalDe(env, usuario, url.searchParams.get('sucursal'));
  const jefatura = esJefatura(usuario);
  return todas(env.DB.prepare(
    `SELECT a.id, a.nombre, a.categoria, a.codigo, a.precio_centavos, ${jefatura ? 'a.costo_centavos' : 'NULL AS costo_centavos'}, a.activo,
       COALESCE((SELECT cantidad FROM pos_existencias WHERE articulo_id = a.id AND sucursal_id = ?), 0) AS stock
     FROM pos_articulos a ORDER BY a.activo DESC, a.nombre COLLATE NOCASE`,
  ).bind(sucursal));
}

async function guardarArticulo(env, usuario, id, d) {
  exigirJefatura(usuario);
  const nombre = texto(d.nombre, 100);
  if (!nombre) throw new Fallo(400, 'Falta el nombre');
  const precio = centavos(d.precio_centavos, 'El precio');
  const costo = d.costo_centavos === '' || d.costo_centavos == null ? null : centavos(d.costo_centavos, 'El costo');
  const codigo = texto(d.codigo, 40) || null;
  const categoria = texto(d.categoria, 40) || null;
  if (codigo && await env.DB.prepare('SELECT id FROM pos_articulos WHERE codigo = ? AND id <> ?').bind(codigo, id ?? 0).first()) throw new Fallo(409, 'Ese código ya lo tiene otro artículo');
  if (id) {
    const r = await env.DB.prepare('UPDATE pos_articulos SET nombre = ?, categoria = ?, codigo = ?, precio_centavos = ?, costo_centavos = ?, activo = ? WHERE id = ?')
      .bind(nombre, categoria, codigo, precio, costo, d.activo === false ? 0 : 1, id).run();
    if (!r.meta.changes) throw new Fallo(404, 'Ese artículo no existe');
    return { id };
  }
  const r = await env.DB.prepare('INSERT INTO pos_articulos (nombre, categoria, codigo, precio_centavos, costo_centavos, creado_por) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(nombre, categoria, codigo, precio, costo, usuario.id).run();
  const nuevo = r.meta.last_row_id;
  // Si trae unidades iniciales, se anotan como una entrada en la sucursal elegida.
  const inicial = Number(d.stock_inicial) || 0;
  if (inicial > 0) await entrada(env, usuario, { articulo_id: nuevo, cantidad: inicial, sucursal_id: d.sucursal_id, nota: 'Existencia inicial', quien: d.quien, clave: d.clave });
  return { id: nuevo };
}

async function entrada(env, usuario, d) {
  const clave = claveValida(d.clave);
  const ya = await env.DB.prepare('SELECT clave FROM operaciones WHERE clave = ?').bind(clave).first();
  if (ya) return { repetida: true };
  const firma = await responsable(env, usuario, d.quien);
  const sucursal = await sucursalDe(env, usuario, d.sucursal_id);
  const n = Number(d.cantidad);
  if (!Number.isInteger(n) || n < 1 || n > 9999) throw new Fallo(400, 'Cantidad no válida');
  const a = await env.DB.prepare('SELECT id FROM pos_articulos WHERE id = ? AND activo = 1').bind(Number(d.articulo_id) || 0).first();
  if (!a) throw new Fallo(404, 'Ese artículo no está activo');
  const nota = texto(d.nota, 200) || null;
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO operaciones (clave, usuario_id) VALUES (?, ?)').bind(clave, firma.id),
      env.DB.prepare('INSERT INTO pos_movimientos (articulo_id, sucursal_id, tipo, cantidad, usuario_id, nota) VALUES (?, ?, ?, ?, ?, ?)').bind(a.id, sucursal, 'entrada', n, firma.id, nota),
      env.DB.prepare(`INSERT INTO pos_existencias (articulo_id, sucursal_id, cantidad) VALUES (?, ?, ?)
        ON CONFLICT (articulo_id, sucursal_id) DO UPDATE SET cantidad = cantidad + excluded.cantidad`).bind(a.id, sucursal, n),
    ]);
  } catch (error) {
    if (await env.DB.prepare('SELECT clave FROM operaciones WHERE clave = ?').bind(clave).first()) return { repetida: true };
    throw error;
  }
  return { unidades: n };
}

async function corregirExistencia(env, usuario, id, d) {
  exigirJefatura(usuario);
  const sucursal = await sucursalDe(env, usuario, d.sucursal_id);
  const nueva = Number(d.cantidad);
  if (!Number.isInteger(nueva) || nueva < 0 || nueva > 99999) throw new Fallo(400, 'Cantidad no válida');
  const nota = texto(d.nota, 200);
  if (nota.length < 3) throw new Fallo(400, 'Escribe por qué se corrige');
  const hay = (await env.DB.prepare('SELECT COALESCE((SELECT cantidad FROM pos_existencias WHERE articulo_id = ? AND sucursal_id = ?), 0) AS n').bind(id, sucursal).first()).n;
  await env.DB.batch([
    env.DB.prepare('INSERT INTO pos_movimientos (articulo_id, sucursal_id, tipo, cantidad, usuario_id, nota) VALUES (?, ?, ?, ?, ?, ?)').bind(id, sucursal, 'ajuste', nueva - hay, usuario.id, nota),
    env.DB.prepare(`INSERT INTO pos_existencias (articulo_id, sucursal_id, cantidad) VALUES (?, ?, ?)
      ON CONFLICT (articulo_id, sucursal_id) DO UPDATE SET cantidad = excluded.cantidad`).bind(id, sucursal, nueva),
  ]);
  return { ok: true };
}

// ---------- ventas ----------
async function vender(env, usuario, d) {
  const clave = claveValida(d.clave);
  const repetida = () => env.DB.prepare('SELECT id, total_centavos FROM pos_ventas WHERE clave = ?').bind(clave).first();
  const ya = await repetida();
  if (ya) return { ...ya, avisos: [], repetida: true };

  const firma = await responsable(env, usuario, d.quien);
  const sucursal = await sucursalDe(env, usuario, d.sucursal_id);
  const caja = await cajaAbierta(env, sucursal);
  if (!caja) throw new Fallo(409, 'Abre la caja antes de vender');
  if (!PAGOS.includes(d.forma_pago)) throw new Fallo(400, 'Elige la forma de pago');
  if (!Array.isArray(d.items) || !d.items.length) throw new Fallo(400, 'Agrega al menos un artículo');
  if (d.items.length > 40) throw new Fallo(400, 'Máximo 40 renglones por venta');

  // Registrados: precio del servidor. Libres: descripción y precio escritos en el momento.
  const ids = [...new Set(d.items.filter((i) => i.articulo_id).map((i) => Number(i.articulo_id)))];
  const filas = ids.length ? await todas(env.DB.prepare(
    `SELECT a.id, a.nombre, a.activo, a.precio_centavos,
       COALESCE((SELECT cantidad FROM pos_existencias WHERE articulo_id = a.id AND sucursal_id = ?), 0) AS stock
     FROM pos_articulos a WHERE a.id IN (SELECT value FROM json_each(?))`,
  ).bind(sucursal, JSON.stringify(ids))) : [];
  const lineas = [];
  const pedidos = new Map();
  for (const i of d.items) {
    const n = Number(i.cantidad);
    if (!Number.isInteger(n) || n < 1 || n > 999) throw new Fallo(400, 'Cantidad no válida');
    if (i.articulo_id) {
      const a = filas.find((f) => f.id === Number(i.articulo_id));
      if (!a || !a.activo) throw new Fallo(400, 'Uno de los artículos ya no está activo');
      pedidos.set(a.id, (pedidos.get(a.id) ?? 0) + n);
      lineas.push({ articulo_id: a.id, descripcion: a.nombre, cantidad: n, precio: a.precio_centavos });
    } else {
      const descripcion = texto(i.descripcion, 100);
      if (descripcion.length < 2) throw new Fallo(400, 'Escribe qué se vendió en la venta libre');
      const precio = centavos(i.precio_centavos, 'El precio');
      if (precio < 1) throw new Fallo(400, 'El precio de la venta libre debe ser mayor que cero');
      lineas.push({ articulo_id: null, descripcion, cantidad: n, precio });
    }
  }
  const total = lineas.reduce((s, l) => s + l.precio * l.cantidad, 0);
  if (d.total_esperado !== total) throw new Fallo(409, `Un precio cambió: ahora el total es ${q(total)}. Revisa y confirma otra vez`);

  const venta = '(SELECT id FROM pos_ventas WHERE clave = ?)';
  const lote = [env.DB.prepare('INSERT INTO pos_ventas (clave, caja_id, sucursal_id, usuario_id, forma_pago, total_centavos, nota) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(clave, caja.id, sucursal, firma.id, d.forma_pago, total, texto(d.nota, 200) || null)];
  lote.push(env.DB.prepare(`INSERT INTO pos_venta_detalle (venta_id, articulo_id, descripcion, cantidad, precio_centavos)
    SELECT ${venta}, value->>0, value->>1, value->>2, value->>3 FROM json_each(?)`)
    .bind(clave, JSON.stringify(lineas.map((l) => [l.articulo_id, l.descripcion, l.cantidad, l.precio]))));
  if (pedidos.size) {
    const sal = JSON.stringify([...pedidos]);
    lote.push(env.DB.prepare(`INSERT INTO pos_movimientos (articulo_id, sucursal_id, tipo, cantidad, usuario_id, venta_id)
      SELECT value->>0, ?, 'venta', -(value->>1), ?, ${venta} FROM json_each(?)`).bind(sucursal, firma.id, clave, sal));
    lote.push(env.DB.prepare(`INSERT INTO pos_existencias (articulo_id, sucursal_id, cantidad)
      SELECT value->>0, ?, -(value->>1) FROM json_each(?) WHERE true
      ON CONFLICT (articulo_id, sucursal_id) DO UPDATE SET cantidad = cantidad + excluded.cantidad`).bind(sucursal, sal));
  }
  try {
    await env.DB.batch(lote);
  } catch (error) {
    const guardada = await repetida();
    if (guardada) return { ...guardada, avisos: [], repetida: true };
    throw error;
  }
  const avisos = filas.filter((f) => (pedidos.get(f.id) ?? 0) > f.stock)
    .map((f) => `"${f.nombre}": el sistema tenía ${f.stock} y salieron ${pedidos.get(f.id)}. Revisa la existencia`);
  return { ...(await repetida()), avisos };
}

async function anular(env, usuario, id, d) {
  const firma = await responsable(env, usuario, d.quien);
  const motivo = texto(d.motivo, 300);
  if (motivo.length < 3) throw new Fallo(400, 'Escribe por qué se anula');
  const v = await env.DB.prepare('SELECT v.id, v.sucursal_id, v.anulada_en, c.cerrada_en FROM pos_ventas v JOIN pos_cajas c ON c.id = v.caja_id WHERE v.id = ?').bind(id).first();
  if (!v || (usuario.rol === 'telefono' && v.sucursal_id !== usuario.sucursal_id)) throw new Fallo(404, 'Esa venta no existe');
  if (v.anulada_en) throw new Fallo(409, 'Esa venta ya estaba anulada');
  if (v.cerrada_en) throw new Fallo(409, 'Esa caja ya se cerró. Habla con jefatura');
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO pos_movimientos (articulo_id, sucursal_id, tipo, cantidad, usuario_id, venta_id, nota)
      SELECT d.articulo_id, v.sucursal_id, 'anulacion', d.cantidad, ?, v.id, ? FROM pos_venta_detalle d JOIN pos_ventas v ON v.id = d.venta_id
      WHERE v.id = ? AND v.anulada_en IS NULL AND d.articulo_id IS NOT NULL`).bind(firma.id, motivo, id),
    env.DB.prepare(`INSERT INTO pos_existencias (articulo_id, sucursal_id, cantidad)
      SELECT d.articulo_id, v.sucursal_id, d.cantidad FROM pos_venta_detalle d JOIN pos_ventas v ON v.id = d.venta_id
      WHERE v.id = ? AND v.anulada_en IS NULL AND d.articulo_id IS NOT NULL
      ON CONFLICT (articulo_id, sucursal_id) DO UPDATE SET cantidad = cantidad + excluded.cantidad`).bind(id),
    env.DB.prepare("UPDATE pos_ventas SET anulada_en = datetime('now'), anulada_por = ?, motivo_anulacion = ? WHERE id = ? AND anulada_en IS NULL").bind(firma.id, motivo, id),
  ]);
  return { id };
}

async function ventas(env, usuario, url) {
  const jefatura = esJefatura(usuario);
  const hoy = (await env.DB.prepare(`SELECT ${HOY} AS d`).first()).d;
  const fecha = url.searchParams.get('fecha');
  const dia = jefatura && /^\d{4}-\d{2}-\d{2}$/.test(fecha ?? '') ? fecha : hoy;
  const sucursal = usuario.rol === 'telefono' ? usuario.sucursal_id : (Number(url.searchParams.get('sucursal')) || null);
  const filtro = `date(v.fecha,'-6 hours') = ?1 AND (?2 IS NULL OR v.sucursal_id = ?2)`;
  const [lista, detalle] = await Promise.all([
    todas(env.DB.prepare(
      `SELECT v.id, time(v.fecha,'-6 hours') AS hora, s.nombre AS sucursal, u.nombre AS vendio, v.forma_pago, v.total_centavos, v.nota,
         v.anulada_en, a.nombre AS anulo, v.motivo_anulacion, c.cerrada_en
       FROM pos_ventas v JOIN sucursales s ON s.id = v.sucursal_id JOIN usuarios u ON u.id = v.usuario_id JOIN pos_cajas c ON c.id = v.caja_id
       LEFT JOIN usuarios a ON a.id = v.anulada_por WHERE ${filtro} ORDER BY v.id DESC`).bind(dia, sucursal)),
    todas(env.DB.prepare(
      `SELECT d.venta_id, d.descripcion, d.cantidad, d.precio_centavos, d.articulo_id
       FROM pos_venta_detalle d JOIN pos_ventas v ON v.id = d.venta_id WHERE ${filtro}`).bind(dia, sucursal)),
  ]);
  for (const v of lista) v.items = detalle.filter((x) => x.venta_id === v.id);
  const validas = lista.filter((v) => !v.anulada_en);
  const por = (f) => validas.filter((v) => v.forma_pago === f).reduce((s, v) => s + v.total_centavos, 0);
  return {
    dia, hoy, ventas: lista, cantidad: validas.length,
    totales: jefatura ? { total: validas.reduce((s, v) => s + v.total_centavos, 0), efectivo: por('efectivo'), tarjeta: por('tarjeta'), transferencia: por('transferencia') } : null,
  };
}

async function cierres(env, usuario, url) {
  exigirJefatura(usuario);
  const f = (n) => (/^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get(n) ?? '') ? url.searchParams.get(n) : null);
  const hoy = (await env.DB.prepare(`SELECT ${HOY} AS d`).first()).d;
  const hasta = f('hasta') ?? hoy;
  const desde = f('desde') ?? (await env.DB.prepare(`SELECT date(?, '-30 days') AS d`).bind(hasta).first()).d;
  const cajas = await todas(env.DB.prepare(
    `SELECT c.id, s.nombre AS sucursal, datetime(c.abierta_en,'-6 hours') AS abierta, datetime(c.cerrada_en,'-6 hours') AS cerrada, ua.nombre AS abrio, uc.nombre AS cerro,
       c.fondo_centavos, c.esperado_centavos, c.contado_centavos, c.diferencia_centavos, c.nota_cierre,
       COALESCE((SELECT SUM(total_centavos) FROM pos_ventas WHERE caja_id = c.id AND anulada_en IS NULL),0) AS vendido_centavos,
       COALESCE((SELECT SUM(total_centavos) FROM pos_ventas WHERE caja_id = c.id AND anulada_en IS NULL AND forma_pago='tarjeta'),0) AS tarjeta_centavos,
       COALESCE((SELECT SUM(total_centavos) FROM pos_ventas WHERE caja_id = c.id AND anulada_en IS NULL AND forma_pago='transferencia'),0) AS transferencia_centavos,
       COALESCE((SELECT SUM(monto_centavos) FROM pos_gastos WHERE caja_id = c.id AND anulado_en IS NULL AND tipo='gasto'),0) AS gastos_centavos,
       COALESCE((SELECT SUM(monto_centavos) FROM pos_gastos WHERE caja_id = c.id AND anulado_en IS NULL AND tipo='retiro'),0) AS retiros_centavos
     FROM pos_cajas c JOIN sucursales s ON s.id = c.sucursal_id JOIN usuarios ua ON ua.id = c.abierta_por LEFT JOIN usuarios uc ON uc.id = c.cerrada_por
     WHERE date(c.abierta_en,'-6 hours') BETWEEN ? AND ? ORDER BY c.id DESC LIMIT 200`).bind(desde, hasta));
  return { desde, hasta, cajas };
}

export async function atender(env, usuario, metodo, ruta, url, leer) {
  if (ruta === 'estado' && metodo === 'GET') return estado(env, usuario, url);
  if (ruta === 'abrir' && metodo === 'POST') return abrir(env, usuario, await leer());
  if (ruta === 'cerrar' && metodo === 'POST') return cerrar(env, usuario, await leer());
  if (ruta === 'gastos' && metodo === 'POST') return gasto(env, usuario, await leer());
  const g = /^gastos\/(\d+)\/anular$/.exec(ruta);
  if (g && metodo === 'POST') { await leer(); return anularGasto(env, usuario, Number(g[1])); }
  if (ruta === 'articulos' && metodo === 'GET') return articulos(env, usuario, url);
  if (ruta === 'articulos' && metodo === 'POST') return guardarArticulo(env, usuario, null, await leer());
  const a = /^articulos\/(\d+)(\/existencia)?$/.exec(ruta);
  if (a && !a[2] && metodo === 'PUT') return guardarArticulo(env, usuario, Number(a[1]), await leer());
  if (a?.[2] && metodo === 'POST') return corregirExistencia(env, usuario, Number(a[1]), await leer());
  if (ruta === 'entradas' && metodo === 'POST') return entrada(env, usuario, await leer());
  if (ruta === 'ventas' && metodo === 'GET') return ventas(env, usuario, url);
  if (ruta === 'ventas' && metodo === 'POST') return vender(env, usuario, await leer());
  const an = /^ventas\/(\d+)\/anular$/.exec(ruta);
  if (an && metodo === 'POST') return anular(env, usuario, Number(an[1]), await leer());
  if (ruta === 'cierres' && metodo === 'GET') return cierres(env, usuario, url);
  throw new Fallo(404, 'No existe');
}
