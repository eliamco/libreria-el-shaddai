// Pagos al personal (sueldos, adelantos, pagos finales) y vacaciones que cada empleado elige en el calendario.
import { Fallo, responsable } from './acceso.mjs';

const todas = async (s) => (await s.all()).results;
const texto = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const fechaOk = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v ?? '') && !Number.isNaN(Date.parse(v));
const hoy = async (env) => (await env.DB.prepare("SELECT date('now','-6 hours') AS d").first()).d;
const pad = (n) => String(n).padStart(2, '0');
const sumar = (f, n) => { const d = new Date(`${f}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const DIAS_VACACIONES = 15;

// ---------- días en que no se puede salir ----------
function pascua(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${y}-${pad(mes)}-${pad(dia)}`;
}
async function bloqueados(env, y) {
  const m = new Map();
  const poner = (f, t) => { if (!m.has(f)) m.set(f, t); };
  for (let d = 1; d <= 15; d += 1) poner(`${y}-01-${pad(d)}`, 'Inicio de año');
  for (let d = 1; d <= 31; d += 1) poner(`${y}-12-${pad(d)}`, 'Diciembre');
  poner(`${y}-02-14`, 'Día del amor y la amistad');
  poner(`${y}-05-10`, 'Día de la Madre');
  poner(`${y}-06-17`, 'Día del Padre');
  poner(`${y}-05-01`, 'Día del Trabajo');
  poner(`${y}-06-30`, 'Día del Ejército');
  poner(`${y}-09-15`, 'Independencia');
  poner(`${y}-10-20`, 'Revolución');
  poner(`${y}-11-01`, 'Todos los Santos');
  const p = pascua(y);
  poner(sumar(p, -3), 'Jueves Santo'); poner(sumar(p, -2), 'Viernes Santo'); poner(sumar(p, -1), 'Sábado Santo');
  for (const x of await todas(env.DB.prepare('SELECT fecha, motivo FROM rh_dias_bloqueados WHERE fecha LIKE ?').bind(`${y}-%`))) m.set(x.fecha, x.motivo);
  return [...m].sort().map(([fecha, motivo]) => ({ fecha, motivo }));
}

// ---------- vacaciones ----------
const elegibleDesde = (ingreso) => (ingreso ? `${Number(ingreso.slice(0, 4)) + 1}${ingreso.slice(4)}` : null);

async function empleadoDe(env, id) {
  const e = await env.DB.prepare("SELECT id, nombre, sucursal_id, fecha_ingreso, estado, usuario_id FROM rh_empleados WHERE usuario_id = ?").bind(id).first();
  if (!e) throw new Fallo(404, 'Tu usuario todavía no está ligado a un empleado. Pídele a jefatura que lo ligue en Empleados');
  if (e.estado !== 'activo') throw new Fallo(403, 'Tu ficha de empleado no está activa');
  return e;
}

async function ocupados(env, emp, y) {
  return todas(env.DB.prepare(
    `SELECT p.desde, p.hasta FROM rh_permisos p JOIN rh_empleados e ON e.id = p.empleado_id
     WHERE p.tipo = 'vacaciones' AND p.estado IN ('pendiente','aprobado') AND e.id <> ? AND e.sucursal_id IS ? AND substr(p.desde,1,4) = ?`).bind(emp.id, emp.sucursal_id, String(y)));
}

async function elegir(env, emp, desde) {
  if (!fechaOk(desde)) throw new Fallo(400, 'Elige el día en que empiezas');
  const h = await hoy(env);
  if (desde <= h) throw new Fallo(400, 'Elige una fecha futura');
  const ok = elegibleDesde(emp.fecha_ingreso);
  if (!ok) throw new Fallo(403, 'Falta tu fecha de ingreso. Pídele a jefatura que la anote');
  if (desde < ok) throw new Fallo(403, `Podrás tomar vacaciones a partir del ${ok.split('-').reverse().join('/')} (al cumplir un año)`);
  const y = Number(desde.slice(0, 4));
  const hasta = sumar(desde, DIAS_VACACIONES - 1);
  if (Number(hasta.slice(0, 4)) !== y) throw new Fallo(400, 'Las vacaciones deben terminar dentro del mismo año');
  const ya = await env.DB.prepare("SELECT desde, hasta FROM rh_permisos WHERE empleado_id = ? AND tipo = 'vacaciones' AND estado IN ('pendiente','aprobado') AND substr(desde,1,4) = ?").bind(emp.id, String(y)).first();
  if (ya) throw new Fallo(409, `Ya tienes vacaciones elegidas en ${y} (del ${ya.desde.split('-').reverse().join('/')} al ${ya.hasta.split('-').reverse().join('/')})`);
  const bl = await bloqueados(env, y);
  const choque = bl.find((b) => b.fecha >= desde && b.fecha <= hasta);
  if (choque) throw new Fallo(409, `Ese periodo incluye ${choque.fecha.split('-').reverse().join('/')} (${choque.motivo}), día en que se necesita a todos. Elige otras fechas`);
  const otro = await env.DB.prepare(
    `SELECT e.nombre FROM rh_permisos p JOIN rh_empleados e ON e.id = p.empleado_id
     WHERE p.tipo = 'vacaciones' AND p.estado IN ('pendiente','aprobado') AND e.id <> ? AND e.sucursal_id IS ? AND p.desde <= ? AND p.hasta >= ? LIMIT 1`).bind(emp.id, emp.sucursal_id, hasta, desde).first();
  if (otro) throw new Fallo(409, 'Alguien de tu sucursal ya tiene vacaciones en esas fechas. Elige otras');
  await env.DB.prepare("INSERT INTO rh_permisos (empleado_id, tipo, desde, hasta, dias, motivo, creado_por) VALUES (?, 'vacaciones', ?, ?, ?, 'Elegidas por el empleado en el calendario', ?)")
    .bind(emp.id, desde, hasta, DIAS_VACACIONES, emp.usuario_id).run();
  return { desde, hasta };
}

// ---------- lo que hace el propio empleado (nombre y PIN) ----------
async function mis(env, usuario, ruta, d) {
  const firma = await responsable(env, usuario, d.quien);
  const emp = await empleadoDe(env, firma.id);
  if (ruta === 'calendario') {
    const h = await hoy(env);
    const y = Number(d.year) || Number(h.slice(0, 4));
    if (y < Number(h.slice(0, 4)) || y > Number(h.slice(0, 4)) + 1) throw new Fallo(400, 'Año no válido');
    const [bl, oc, mias, adelantos] = await Promise.all([
      bloqueados(env, y), ocupados(env, emp, y),
      todas(env.DB.prepare("SELECT id, desde, hasta, dias, estado FROM rh_permisos WHERE empleado_id = ? AND tipo = 'vacaciones' AND substr(desde,1,4) = ? ORDER BY desde").bind(emp.id, String(y))),
      todas(env.DB.prepare("SELECT id, monto_centavos, estado, fecha, concepto, motivo, descontado, date(creado_en,'-6 hours') AS pedido FROM rh_pagos WHERE empleado_id = ? AND tipo = 'adelanto' ORDER BY id DESC LIMIT 15").bind(emp.id)),
    ]);
    return { empleado: { nombre: emp.nombre, fecha_ingreso: emp.fecha_ingreso }, elegible_desde: elegibleDesde(emp.fecha_ingreso), hoy: h, year: y, dias: DIAS_VACACIONES, bloqueados: bl, ocupados: oc, mias, adelantos };
  }
  if (ruta === 'vacaciones') return elegir(env, emp, d.desde);
  if (ruta === 'vacaciones/cancelar') {
    const r = await env.DB.prepare("DELETE FROM rh_permisos WHERE id = ? AND empleado_id = ? AND tipo = 'vacaciones' AND estado = 'pendiente'").bind(Number(d.id) || 0, emp.id).run();
    if (!r.meta.changes) throw new Fallo(409, 'Solo se puede cancelar una solicitud que aún está pendiente');
    return { ok: true };
  }
  if (ruta === 'adelanto') {
    const monto = Number(d.monto_centavos);
    if (!Number.isInteger(monto) || monto < 100 || monto > 1000000) throw new Fallo(400, 'El monto no es válido');
    const pend = await env.DB.prepare("SELECT COUNT(*) AS n FROM rh_pagos WHERE empleado_id = ? AND tipo = 'adelanto' AND estado = 'solicitado'").bind(emp.id).first();
    if (pend.n >= 2) throw new Fallo(409, 'Ya tienes solicitudes de adelanto esperando respuesta');
    await env.DB.prepare("INSERT INTO rh_pagos (empleado_id, tipo, estado, monto_centavos, concepto, creado_por) VALUES (?, 'adelanto', 'solicitado', ?, ?, ?)").bind(emp.id, monto, texto(d.concepto, 200) || null, firma.id).run();
    return { ok: true };
  }
  throw new Fallo(404, 'No existe');
}

// ---------- jefatura ----------
async function pagos(env, url) {
  const e = Number(url.searchParams.get('empleado')) || null;
  const [lista, resumen] = await Promise.all([
    todas(env.DB.prepare(
      `SELECT p.id, p.empleado_id, e.nombre AS empleado, p.tipo, p.estado, p.monto_centavos, p.fecha, p.concepto, p.periodo, p.descontado, p.motivo, u.nombre AS resolvio, date(p.creado_en,'-6 hours') AS pedido
       FROM rh_pagos p JOIN rh_empleados e ON e.id = p.empleado_id LEFT JOIN usuarios u ON u.id = p.resuelto_por
       WHERE (?1 IS NULL OR p.empleado_id = ?1) ORDER BY CASE p.estado WHEN 'solicitado' THEN 0 ELSE 1 END, p.id DESC LIMIT 300`).bind(e)),
    todas(env.DB.prepare(
      `SELECT e.id AS empleado_id, e.nombre,
         COALESCE(SUM(CASE WHEN p.tipo='adelanto' AND p.estado='pagado' AND p.descontado=0 THEN p.monto_centavos END),0) AS adelantos_por_descontar,
         COALESCE(SUM(CASE WHEN p.estado='pagado' AND substr(p.fecha,1,7)=substr(date('now','-6 hours'),1,7) THEN p.monto_centavos END),0) AS pagado_mes
       FROM rh_empleados e LEFT JOIN rh_pagos p ON p.empleado_id = e.id WHERE e.estado = 'activo' GROUP BY e.id ORDER BY e.nombre COLLATE NOCASE`)),
  ]);
  return { pagos: lista, resumen };
}

async function registrarPago(env, usuario, d) {
  const emp = Number(d.empleado_id) || 0;
  if (!await env.DB.prepare('SELECT id FROM rh_empleados WHERE id = ?').bind(emp).first()) throw new Fallo(404, 'Ese empleado no existe');
  const tipo = ['sueldo', 'adelanto', 'pago_final', 'otro'].includes(d.tipo) ? d.tipo : null;
  if (!tipo) throw new Fallo(400, 'Elige el tipo de pago');
  const monto = Number(d.monto_centavos);
  if (!Number.isInteger(monto) || monto < 1 || monto > 1000000000) throw new Fallo(400, 'El monto no es válido');
  const fecha = fechaOk(d.fecha) ? d.fecha : await hoy(env);
  await env.DB.prepare("INSERT INTO rh_pagos (empleado_id, tipo, estado, monto_centavos, fecha, concepto, periodo, creado_por, resuelto_por, resuelto_en) VALUES (?, ?, 'pagado', ?, ?, ?, ?, ?, ?, datetime('now'))")
    .bind(emp, tipo, monto, fecha, texto(d.concepto, 200) || null, texto(d.periodo, 40) || null, usuario.id, usuario.id).run();
  return { ok: true };
}

async function resolverPago(env, usuario, id, d) {
  const estado = d.estado === 'pagado' || d.estado === 'rechazado' ? d.estado : null;
  if (!estado) throw new Fallo(400, 'Elige pagar o rechazar');
  const motivo = texto(d.motivo, 200) || null;
  const fecha = fechaOk(d.fecha) ? d.fecha : await hoy(env);
  const r = await env.DB.prepare("UPDATE rh_pagos SET estado = ?, fecha = ?, motivo = ?, resuelto_por = ?, resuelto_en = datetime('now') WHERE id = ? AND estado = 'solicitado'")
    .bind(estado, estado === 'pagado' ? fecha : null, motivo, usuario.id, id).run();
  if (!r.meta.changes) throw new Fallo(409, 'Esa solicitud ya estaba resuelta');
  return { ok: true };
}

async function anularPago(env, usuario, id, d) {
  const motivo = texto(d.motivo, 200);
  if (motivo.length < 3) throw new Fallo(400, 'Escribe por qué se anula');
  const r = await env.DB.prepare("UPDATE rh_pagos SET estado = 'anulado', motivo = ?, resuelto_por = ?, resuelto_en = datetime('now') WHERE id = ? AND estado = 'pagado'").bind(motivo, usuario.id, id).run();
  if (!r.meta.changes) throw new Fallo(409, 'Solo se puede anular un pago ya entregado');
  return { ok: true };
}

async function descontar(env, id, d) {
  const r = await env.DB.prepare("UPDATE rh_pagos SET descontado = ? WHERE id = ? AND tipo = 'adelanto' AND estado = 'pagado'").bind(d.descontado ? 1 : 0, id).run();
  if (!r.meta.changes) throw new Fallo(404, 'Ese adelanto no existe');
  return { ok: true };
}

async function calendario(env, url) {
  const h = await hoy(env);
  const y = Number(url.searchParams.get('year')) || Number(h.slice(0, 4));
  if (y < 2020 || y > 2100) throw new Fallo(400, 'Año no válido');
  const [bl, vac, elegibles] = await Promise.all([
    bloqueados(env, y),
    todas(env.DB.prepare(
      `SELECT p.id, e.nombre AS empleado, s.nombre AS sucursal, p.desde, p.hasta, p.dias, p.estado FROM rh_permisos p JOIN rh_empleados e ON e.id = p.empleado_id LEFT JOIN sucursales s ON s.id = e.sucursal_id
       WHERE p.tipo = 'vacaciones' AND p.estado IN ('pendiente','aprobado') AND substr(p.desde,1,4) = ? ORDER BY p.desde`).bind(String(y))),
    todas(env.DB.prepare("SELECT e.id, e.nombre, e.fecha_ingreso, e.usuario_id FROM rh_empleados e WHERE e.estado = 'activo' ORDER BY e.nombre COLLATE NOCASE")),
  ]);
  const sin = elegibles.filter((e) => !vac.some((v) => v.empleado === e.nombre)).map((e) => ({ id: e.id, nombre: e.nombre, elegible_desde: elegibleDesde(e.fecha_ingreso), ligado: !!e.usuario_id }));
  return { year: y, hoy: h, bloqueados: bl, vacaciones: vac, sin_elegir: sin };
}

async function bloquearDia(env, d) {
  if (!fechaOk(d.fecha)) throw new Fallo(400, 'La fecha no es válida');
  const motivo = texto(d.motivo, 80);
  if (motivo.length < 3) throw new Fallo(400, 'Escribe el motivo');
  await env.DB.prepare('INSERT INTO rh_dias_bloqueados (fecha, motivo) VALUES (?, ?) ON CONFLICT (fecha) DO UPDATE SET motivo = excluded.motivo').bind(d.fecha, motivo).run();
  return { ok: true };
}

// Devuelve undefined si la ruta no es de este módulo.
export async function atender(env, usuario, metodo, ruta, url, leer, esJefatura) {
  if (ruta.startsWith('mis/') && metodo === 'POST') return mis(env, usuario, ruta.slice(4), await leer());
  if (!esJefatura) return undefined;
  let r;
  if (ruta === 'pagos' && metodo === 'GET') return pagos(env, url);
  if (ruta === 'pagos' && metodo === 'POST') return registrarPago(env, usuario, await leer());
  if ((r = /^pagos\/(\d+)\/(resolver|anular|descontar)$/.exec(ruta)) && metodo === 'POST') {
    const d = await leer(); const id = Number(r[1]);
    return r[2] === 'resolver' ? resolverPago(env, usuario, id, d) : r[2] === 'anular' ? anularPago(env, usuario, id, d) : descontar(env, id, d);
  }
  if (ruta === 'calendario' && metodo === 'GET') return calendario(env, url);
  if (ruta === 'bloqueados' && metodo === 'POST') return bloquearDia(env, await leer());
  if ((r = /^bloqueados\/(\d{4}-\d{2}-\d{2})$/.exec(ruta)) && metodo === 'DELETE') {
    await leer();
    await env.DB.prepare('DELETE FROM rh_dias_bloqueados WHERE fecha = ?').bind(r[1]).run();
    return { ok: true };
  }
  return undefined;
}
