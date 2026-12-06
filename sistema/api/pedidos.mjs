// Pedidos de la página: los recibe cualquiera (sin sesión) y los atiende el personal desde el panel.
// El inventario NO baja hasta que el pedido se entrega: ahí se registra como una venta normal.
import { Fallo, responsable } from './acceso.mjs';

const todas = async (sentencia) => (await sentencia.all()).results;
const FLUJO = {
  domicilio: ['nuevo', 'confirmado', 'preparando', 'enviado', 'entregado'],
  recoger: ['nuevo', 'confirmado', 'preparando', 'listo', 'entregado'],
};
const PAGOS = { domicilio: ['contra_entrega', 'transferencia'], recoger: ['efectivo_tienda', 'transferencia'] };
const SUCURSAL_DESPACHO = 1; // Los envíos salen del Centro Comercial.
const LOCAL = "datetime(creado_en,'-6 hours')";

const texto = (v, min, max, nombre) => {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (t.length < min || t.length > max) throw new Fallo(400, `${nombre}: revisa lo que escribiste`);
  return t;
};
const opcional = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max) || null;

export function telefono8(valor) {
  let d = String(valor ?? '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('502')) d = d.slice(3);
  if (!/^[2-7]\d{7}$/.test(d)) throw new Fallo(400, 'Escribe un teléfono de 8 números, por ejemplo 3099 6688');
  return d;
}

async function resumirIp(peticion) {
  const ip = peticion.headers.get('CF-Connecting-IP') ?? 'local';
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`shaddai|${ip}`));
  return [...new Uint8Array(hash)].slice(0, 8).map((x) => x.toString(16).padStart(2, '0')).join('');
}

// ---------- públicos ----------
export async function crear(env, peticion, datos) {
  if (datos.web) throw new Fallo(400, 'No se pudo enviar el pedido');
  const clave = String(datos.clave ?? '');
  if (!/^[\w-]{8,64}$/.test(clave)) throw new Fallo(400, 'Datos incompletos. Vuelve a abrir el carrito');
  const previo = await env.DB.prepare('SELECT numero, subtotal_centavos FROM pedidos WHERE clave = ?').bind(clave).first();
  if (previo) return { numero: previo.numero, total_centavos: previo.subtotal_centavos, repetido: true };

  const entrega = datos.entrega;
  if (!FLUJO[entrega]) throw new Fallo(400, 'Elige cómo quieres recibir tu pedido');
  if (!PAGOS[entrega].includes(datos.forma_pago)) throw new Fallo(400, 'Elige una forma de pago válida para esa entrega');
  const nombre = texto(datos.nombre, 3, 80, 'Nombre');
  const tel = telefono8(datos.telefono);
  const nit = opcional(datos.nit, 20);
  const nota = opcional(datos.nota, 300);
  let direccion = null, municipio = null, departamento = null, sucursal = SUCURSAL_DESPACHO;
  if (entrega === 'domicilio') {
    direccion = texto(datos.direccion, 6, 200, 'Dirección');
    municipio = texto(datos.municipio, 2, 60, 'Municipio');
    departamento = texto(datos.departamento, 2, 60, 'Departamento');
  } else {
    sucursal = Number(datos.sucursal_id);
    const s = await env.DB.prepare('SELECT id FROM sucursales WHERE id = ? AND activa = 1').bind(sucursal).first();
    if (!s) throw new Fallo(400, 'Elige la sucursal donde vas a recoger');
  }

  const items = Array.isArray(datos.items) ? datos.items : [];
  if (!items.length || items.length > 40) throw new Fallo(400, 'Tu carrito está vacío');
  const cantidades = new Map();
  for (const i of items) {
    const id = Number(i?.id), n = Number(i?.cantidad);
    if (!Number.isInteger(id) || !Number.isInteger(n) || n < 1 || n > 99) throw new Fallo(400, 'Cantidad no válida');
    cantidades.set(id, (cantidades.get(id) ?? 0) + n);
  }

  // Frenos para que nadie llene la base de pedidos falsos.
  const ip = await resumirIp(peticion);
  const [porIp, porTel] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS n FROM pedidos WHERE ip_resumen = ? AND creado_en > datetime('now','-1 hour')").bind(ip).first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM pedidos WHERE telefono = ? AND creado_en > datetime('now','-1 hour')").bind(tel).first(),
  ]);
  if (porIp.n >= 6 || porTel.n >= 3) throw new Fallo(429, 'Ya enviaste varios pedidos. Escríbenos por WhatsApp y te ayudamos');

  const filas = await todas(env.DB.prepare(
    `SELECT p.id, p.titulo, p.precio_vigente_centavos AS precio, p.stock_total,
       COALESCE((SELECT cantidad FROM existencias WHERE producto_id = p.id AND sucursal_id = ?), 0) AS stock_sucursal
     FROM productos_vista p
     WHERE p.activo = 1 AND p.visible_web = 1 AND EXISTS (SELECT 1 FROM imagenes WHERE producto_id = p.id AND orden = 1)
       AND p.id IN (SELECT value FROM json_each(?))`,
  ).bind(sucursal, JSON.stringify([...cantidades.keys()])));
  const lista = [...cantidades].map(([id, cantidad]) => {
    const p = filas.find((f) => f.id === id);
    if (!p) throw new Fallo(409, 'Un libro de tu carrito ya no está disponible. Revisa tu carrito');
    if (p.precio === null) throw new Fallo(409, `"${p.titulo}" no tiene precio. Escríbenos por WhatsApp para cotizarlo`);
    const hay = entrega === 'recoger' ? p.stock_sucursal : p.stock_total;
    if (hay < cantidad) throw new Fallo(409, `De "${p.titulo}" solo quedan ${hay}. Ajusta tu carrito`);
    return { ...p, cantidad };
  });
  const subtotal = lista.reduce((s, p) => s + p.precio * p.cantidad, 0);
  if (datos.total_esperado != null && datos.total_esperado !== subtotal) throw new Fallo(409, 'Un precio cambió. Revisa el total de tu carrito');

  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO pedidos (clave, nombre, telefono, nit, entrega, direccion, municipio, departamento, sucursal_id, forma_pago, nota, subtotal_centavos, ip_resumen)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(clave, nombre, tel, nit, entrega, direccion, municipio, departamento, sucursal, datos.forma_pago, nota, subtotal, ip),
      env.DB.prepare("UPDATE pedidos SET numero = 'SH-' || printf('%06d', id) WHERE clave = ?").bind(clave),
      env.DB.prepare(`INSERT INTO pedido_items (pedido_id, producto_id, titulo, precio_centavos, cantidad)
        SELECT (SELECT id FROM pedidos WHERE clave = ?), value->>0, value->>1, value->>2, value->>3 FROM json_each(?)`)
        .bind(clave, JSON.stringify(lista.map((p) => [p.id, p.titulo, p.precio, p.cantidad]))),
      env.DB.prepare("INSERT INTO pedido_eventos (pedido_id, estado) SELECT id, 'nuevo' FROM pedidos WHERE clave = ?").bind(clave),
    ]);
  } catch (error) {
    const ya = await env.DB.prepare('SELECT numero, subtotal_centavos FROM pedidos WHERE clave = ?').bind(clave).first();
    if (ya) return { numero: ya.numero, total_centavos: ya.subtotal_centavos, repetido: true };
    throw error;
  }
  const { numero } = await env.DB.prepare('SELECT numero FROM pedidos WHERE clave = ?').bind(clave).first();
  return { numero, total_centavos: subtotal };
}

// Para el cliente: necesita el número y el teléfono con que pidió.
export async function consultar(env, numero, tel) {
  const num = String(numero ?? '').toUpperCase().replace(/\s/g, '');
  const noHay = new Fallo(404, 'No encontramos ese pedido. Revisa el número y el teléfono con que lo hiciste');
  let tel8;
  try { tel8 = telefono8(tel); } catch { throw noHay; }
  const p = await env.DB.prepare(
    `SELECT p.id, p.numero, p.estado, p.entrega, p.forma_pago, p.pago_confirmado, p.direccion, p.municipio, p.departamento, p.guia, p.enlace_rastreo,
       p.subtotal_centavos, ${LOCAL.replace('creado_en', 'p.creado_en')} AS creado, s.nombre AS sucursal
     FROM pedidos p LEFT JOIN sucursales s ON s.id = p.sucursal_id WHERE p.numero = ? AND p.telefono = ?`,
  ).bind(num, tel8).first();
  if (!p) throw noHay;
  const [items, eventos] = await Promise.all([
    todas(env.DB.prepare('SELECT titulo, precio_centavos, cantidad FROM pedido_items WHERE pedido_id = ? ORDER BY rowid').bind(p.id)),
    todas(env.DB.prepare(`SELECT estado, datetime(creado_en,'-6 hours') AS fecha FROM pedido_eventos WHERE pedido_id = ? AND estado IN ('nuevo','confirmado','preparando','enviado','listo','entregado','cancelado') ORDER BY id`).bind(p.id)),
  ]);
  delete p.id;
  return { ...p, items, eventos, flujo: FLUJO[p.entrega] };
}

export async function avisarLlegada(env, peticion, datos) {
  const id = Number(datos.producto_id);
  const tel = telefono8(datos.telefono);
  const nombre = opcional(datos.nombre, 80);
  const p = await env.DB.prepare('SELECT id FROM productos WHERE id = ? AND activo = 1 AND visible_web = 1').bind(id).first();
  if (!p) throw new Fallo(404, 'Ese libro no existe');
  const ip = await resumirIp(peticion);
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM avisos_stock WHERE ip_resumen = ? AND creado_en > datetime('now','-1 hour')").bind(ip).first();
  if (n.n >= 10) throw new Fallo(429, 'Ya pediste varios avisos. Escríbenos por WhatsApp');
  await env.DB.prepare('INSERT OR IGNORE INTO avisos_stock (producto_id, nombre, telefono, ip_resumen) VALUES (?, ?, ?, ?)').bind(id, nombre, tel, ip).run();
  return { ok: true };
}

// ---------- del panel ----------
export async function listar(env, estado) {
  const abiertos = ['nuevo', 'confirmado', 'preparando', 'enviado', 'listo'];
  const filtro = estado === 'abiertos' || !estado ? abiertos : [estado];
  const [pedidos, conteos] = await Promise.all([
    todas(env.DB.prepare(
      `SELECT p.id, p.numero, p.estado, p.nombre, p.telefono, p.entrega, p.forma_pago, p.pago_confirmado, p.subtotal_centavos,
         datetime(p.creado_en,'-6 hours') AS creado, s.nombre AS sucursal,
         (SELECT COALESCE(SUM(cantidad),0) FROM pedido_items WHERE pedido_id = p.id) AS unidades
       FROM pedidos p LEFT JOIN sucursales s ON s.id = p.sucursal_id
       WHERE p.estado IN (SELECT value FROM json_each(?)) ORDER BY p.id DESC LIMIT 200`,
    ).bind(JSON.stringify(filtro))),
    todas(env.DB.prepare('SELECT estado, COUNT(*) AS n FROM pedidos GROUP BY estado')),
  ]);
  return { pedidos, conteos: Object.fromEntries(conteos.map((c) => [c.estado, c.n])) };
}

export async function ver(env, id) {
  const p = await env.DB.prepare(
    `SELECT p.*, datetime(p.creado_en,'-6 hours') AS creado, s.nombre AS sucursal FROM pedidos p LEFT JOIN sucursales s ON s.id = p.sucursal_id WHERE p.id = ?`,
  ).bind(id).first();
  if (!p) throw new Fallo(404, 'Ese pedido no existe');
  delete p.ip_resumen;
  const [items, eventos] = await Promise.all([
    todas(env.DB.prepare(
      `SELECT i.producto_id, i.titulo, i.precio_centavos, i.cantidad,
         COALESCE((SELECT cantidad FROM existencias WHERE producto_id = i.producto_id AND sucursal_id = 1), 0) AS stock_1,
         COALESCE((SELECT cantidad FROM existencias WHERE producto_id = i.producto_id AND sucursal_id = 2), 0) AS stock_2
       FROM pedido_items i WHERE i.pedido_id = ? ORDER BY i.rowid`,
    ).bind(id)),
    todas(env.DB.prepare(
      `SELECT e.estado, e.nota, datetime(e.creado_en,'-6 hours') AS fecha, u.nombre AS quien
       FROM pedido_eventos e LEFT JOIN usuarios u ON u.id = e.usuario_id WHERE e.pedido_id = ? ORDER BY e.id`,
    ).bind(id)),
  ]);
  return { pedido: p, items, eventos, flujo: FLUJO[p.entrega] };
}

export async function cambiarEstado(env, usuario, id, datos) {
  const p = await env.DB.prepare('SELECT * FROM pedidos WHERE id = ?').bind(id).first();
  if (!p) throw new Fallo(404, 'Ese pedido no existe');
  const destino = String(datos.estado ?? '');
  const flujo = FLUJO[p.entrega];
  if (['entregado', 'cancelado'].includes(p.estado)) throw new Fallo(409, 'Ese pedido ya está cerrado');
  const nota = opcional(datos.nota, 300);
  if (destino === 'cancelado') {
    if (!nota) throw new Fallo(400, 'Escribe por qué se cancela');
    await env.DB.batch([
      env.DB.prepare("UPDATE pedidos SET estado = 'cancelado', actualizado_en = datetime('now') WHERE id = ? AND estado NOT IN ('entregado','cancelado')").bind(id),
      env.DB.prepare("INSERT INTO pedido_eventos (pedido_id, estado, usuario_id, nota) VALUES (?, 'cancelado', ?, ?)").bind(id, usuario.id, nota),
    ]);
    return { id };
  }
  if (!flujo.includes(destino) || flujo.indexOf(destino) <= flujo.indexOf(p.estado)) throw new Fallo(400, 'Ese cambio de estado no es válido');
  let guia = p.guia, enlace = p.enlace_rastreo;
  if (destino === 'enviado') {
    guia = opcional(datos.guia, 60) ?? guia;
    const url = opcional(datos.enlace, 300);
    if (url && !/^https:\/\//i.test(url)) throw new Fallo(400, 'El enlace de rastreo debe empezar con https://');
    enlace = url ?? enlace;
  }
  if (destino !== 'entregado') {
    await env.DB.batch([
      env.DB.prepare("UPDATE pedidos SET estado = ?, guia = ?, enlace_rastreo = ?, actualizado_en = datetime('now') WHERE id = ?").bind(destino, guia, enlace, id),
      env.DB.prepare('INSERT INTO pedido_eventos (pedido_id, estado, usuario_id, nota) VALUES (?, ?, ?, ?)').bind(id, destino, usuario.id, nota),
    ]);
    return { id };
  }

  // Entregado: se registra la venta (con los precios acordados) y baja el inventario.
  if (p.forma_pago === 'transferencia' && !p.pago_confirmado) throw new Fallo(409, 'Confirma primero que llegó la transferencia');
  const firma = await responsable(env, usuario, datos.quien);
  const clave = `pedido-${id}`;
  const lista = JSON.stringify((await todas(env.DB.prepare(
    `SELECT i.producto_id, i.cantidad, i.precio_centavos, COALESCE(p.precio_centavos, i.precio_centavos) AS normal
     FROM pedido_items i JOIN productos p ON p.id = i.producto_id WHERE i.pedido_id = ?`,
  ).bind(id))).map((i) => [i.producto_id, i.cantidad, i.precio_centavos, i.normal]));
  const forma = p.forma_pago === 'efectivo_tienda' ? 'efectivo' : p.forma_pago;
  const venta = '(SELECT id FROM ventas WHERE clave = ?)';
  await env.DB.batch([
    env.DB.prepare('INSERT INTO ventas (clave, sucursal_id, usuario_id, forma_pago, total_centavos) VALUES (?, ?, ?, ?, ?)').bind(clave, p.sucursal_id, firma.id, forma, p.subtotal_centavos),
    env.DB.prepare(`INSERT INTO venta_detalle (venta_id, producto_id, cantidad, precio_centavos, precio_normal_centavos)
      SELECT ${venta}, value->>0, value->>1, value->>2, value->>3 FROM json_each(?)`).bind(clave, lista),
    env.DB.prepare(`INSERT INTO movimientos (producto_id, sucursal_id, tipo, cantidad, usuario_id, venta_id, nota)
      SELECT value->>0, ?, 'venta', -(value->>1), ?, ${venta}, ? FROM json_each(?)`).bind(p.sucursal_id, firma.id, clave, `Pedido ${p.numero}`, lista),
    env.DB.prepare("UPDATE pedidos SET estado = 'entregado', venta_id = (SELECT id FROM ventas WHERE clave = ?), pago_confirmado = 1, actualizado_en = datetime('now') WHERE id = ?").bind(clave, id),
    env.DB.prepare('INSERT INTO pedido_eventos (pedido_id, estado, usuario_id, nota) VALUES (?, ?, ?, ?)').bind(id, 'entregado', firma.id, nota),
  ]);
  return { id };
}

export async function confirmarPago(env, usuario, id, datos) {
  const r = await env.DB.prepare("UPDATE pedidos SET pago_confirmado = ?, actualizado_en = datetime('now') WHERE id = ? AND estado NOT IN ('entregado','cancelado')")
    .bind(datos.confirmado ? 1 : 0, id).run();
  if (!r.meta.changes) throw new Fallo(409, 'Ese pedido ya está cerrado');
  await env.DB.prepare('INSERT INTO pedido_eventos (pedido_id, estado, usuario_id, nota) SELECT id, estado, ?, ? FROM pedidos WHERE id = ?')
    .bind(usuario.id, datos.confirmado ? 'Pago confirmado' : 'Pago sin confirmar', id).run();
  return { id };
}

export async function avisos(env) {
  return todas(env.DB.prepare(
    `SELECT a.id, a.producto_id, p.titulo, p.stock_total, a.nombre, a.telefono, datetime(a.creado_en,'-6 hours') AS creado, a.avisado_en
     FROM avisos_stock a JOIN productos_vista p ON p.id = a.producto_id
     WHERE a.avisado_en IS NULL ORDER BY (p.stock_total > 0) DESC, a.id DESC LIMIT 300`,
  ));
}

export async function marcarAvisado(env, id) {
  await env.DB.prepare("UPDATE avisos_stock SET avisado_en = datetime('now') WHERE id = ?").bind(id).run();
  return { id };
}
