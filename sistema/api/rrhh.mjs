// RECURSOS HUMANOS: solo jefatura. Contratos y Nómina: solo admin. Todo en tablas rh_*.
import { Fallo, exigirJefatura, esJefatura } from './acceso.mjs';
import * as personal from './personal.mjs';

const todas = async (s) => (await s.all()).results;
const texto = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const fechaOk = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v ?? '') && !Number.isNaN(Date.parse(v));
const fecha = (v, nombre) => { if (!fechaOk(v)) throw new Fallo(400, `${nombre} no es válida`); return v; };
const centavos = (v, nombre) => { const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 1000000000) throw new Fallo(400, `${nombre} no es válido`); return n; };
const exigirAdmin = (u) => { if (u.rol !== 'admin') throw new Fallo(403, 'Solo el administrador ve esto'); };
const hoy = async (env) => (await env.DB.prepare("SELECT date('now','-6 hours') AS d").first()).d;
const dias = async (env, a, b) => (await env.DB.prepare('SELECT CAST(julianday(?) - julianday(?) AS INTEGER) AS n').bind(b, a).first()).n;
const sumarDias = async (env, f, n) => (await env.DB.prepare('SELECT date(?, ?) AS d').bind(f, `${n} days`).first()).d;

// ---------- resumen ----------
async function resumen(env) {
  const h = await hoy(env);
  const [emp, asis, perm] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS n FROM rh_empleados WHERE estado = 'activo'").first(),
    todas(env.DB.prepare('SELECT estado, COUNT(*) AS n FROM rh_asistencia WHERE fecha = ? GROUP BY estado').bind(h)),
    env.DB.prepare("SELECT COUNT(*) AS n FROM rh_permisos WHERE estado = 'pendiente'").first(),
  ]);
  return { hoy: h, activos: emp.n, asistencia_hoy: asis, permisos_pendientes: perm.n };
}

// ---------- empleados ----------
async function empleados(env, usuario) {
  const admin = usuario.rol === 'admin';
  return todas(env.DB.prepare(
    `SELECT e.id, e.nombre, e.documento, e.telefono, e.direccion, e.contacto_emergencia, e.puesto, e.sucursal_id, s.nombre AS sucursal,
       e.fecha_ingreso, e.estado, e.fecha_baja, e.notas, e.usuario_id
       ${admin ? ", (SELECT salario_centavos FROM rh_contratos WHERE empleado_id = e.id ORDER BY inicio DESC, id DESC LIMIT 1) AS salario_centavos" : ''}
     FROM rh_empleados e LEFT JOIN sucursales s ON s.id = e.sucursal_id
     ORDER BY CASE e.estado WHEN 'activo' THEN 0 WHEN 'suspendido' THEN 1 ELSE 2 END, e.nombre COLLATE NOCASE`));
}

async function guardarEmpleado(env, id, d) {
  const nombre = texto(d.nombre, 100);
  if (nombre.length < 3) throw new Fallo(400, 'Falta el nombre completo');
  const estado = ['activo', 'suspendido', 'baja'].includes(d.estado) ? d.estado : 'activo';
  const sucursal = Number(d.sucursal_id) || null;
  const ingreso = d.fecha_ingreso ? fecha(d.fecha_ingreso, 'La fecha de ingreso') : null;
  const baja = estado === 'baja' ? fecha(d.fecha_baja || await hoy(env), 'La fecha de baja') : null;
  const v = [nombre, texto(d.documento, 30) || null, texto(d.telefono, 30) || null, texto(d.direccion, 160) || null,
    texto(d.contacto_emergencia, 120) || null, texto(d.puesto, 60) || null, sucursal, ingreso, estado, baja, texto(d.notas, 400) || null, Number(d.usuario_id) || null];
  if (id) {
    const r = await env.DB.prepare(`UPDATE rh_empleados SET nombre=?, documento=?, telefono=?, direccion=?, contacto_emergencia=?, puesto=?, sucursal_id=?, fecha_ingreso=?, estado=?, fecha_baja=?, notas=?, usuario_id=? WHERE id=?`).bind(...v, id).run()
      .catch((e) => { throw /UNIQUE/i.test(String(e)) ? new Fallo(409, 'Ese usuario ya está ligado a otro empleado') : e; });
    if (!r.meta.changes) throw new Fallo(404, 'Ese empleado no existe');
    return { id };
  }
  const r = await env.DB.prepare(`INSERT INTO rh_empleados (nombre, documento, telefono, direccion, contacto_emergencia, puesto, sucursal_id, fecha_ingreso, estado, fecha_baja, notas, usuario_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).bind(...v).run()
    .catch((e) => { throw /UNIQUE/i.test(String(e)) ? new Fallo(409, 'Ese usuario ya está ligado a otro empleado') : e; });
  return { id: r.meta.last_row_id };
}

// ---------- contratos (admin) ----------
async function contratos(env, usuario, url) {
  exigirAdmin(usuario);
  const e = Number(url.searchParams.get('empleado')) || null;
  return todas(env.DB.prepare(
    `SELECT c.id, c.empleado_id, e.nombre AS empleado, c.tipo, c.inicio, c.fin, c.salario_centavos, c.bonificacion_centavos, c.jornada, c.notas,
       CASE WHEN c.id = (SELECT id FROM rh_contratos WHERE empleado_id = c.empleado_id ORDER BY inicio DESC, id DESC LIMIT 1)
         AND (c.fin IS NULL OR c.fin >= date('now','-6 hours')) THEN 1 ELSE 0 END AS vigente
     FROM rh_contratos c JOIN rh_empleados e ON e.id = c.empleado_id WHERE (?1 IS NULL OR c.empleado_id = ?1)
     ORDER BY e.nombre COLLATE NOCASE, c.inicio DESC, c.id DESC`).bind(e));
}

async function crearContrato(env, usuario, d) {
  exigirAdmin(usuario);
  const emp = Number(d.empleado_id) || 0;
  if (!await env.DB.prepare('SELECT id FROM rh_empleados WHERE id = ?').bind(emp).first()) throw new Fallo(404, 'Ese empleado no existe');
  const tipo = ['indefinido', 'plazo_fijo', 'prueba', 'por_servicio'].includes(d.tipo) ? d.tipo : null;
  if (!tipo) throw new Fallo(400, 'Elige el tipo de contrato');
  const inicio = fecha(d.inicio, 'La fecha de inicio');
  const fin = d.fin ? fecha(d.fin, 'La fecha de fin') : null;
  if (fin && fin < inicio) throw new Fallo(400, 'El fin no puede ser antes del inicio');
  if (tipo !== 'indefinido' && !fin) throw new Fallo(400, 'Este tipo de contrato necesita fecha de fin');
  const salario = centavos(d.salario_centavos, 'El salario');
  const bono = d.bonificacion_centavos === '' || d.bonificacion_centavos == null ? 0 : centavos(d.bonificacion_centavos, 'La bonificación');
  const antes = await sumarDias(env, inicio, -1);
  await env.DB.batch([
    // El contrato nuevo cierra el anterior que siga abierto.
    env.DB.prepare('UPDATE rh_contratos SET fin = ? WHERE empleado_id = ? AND (fin IS NULL OR fin >= ?) AND inicio < ?').bind(antes, emp, inicio, inicio),
    env.DB.prepare('INSERT INTO rh_contratos (empleado_id, tipo, inicio, fin, salario_centavos, bonificacion_centavos, jornada, notas, creado_por) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(emp, tipo, inicio, fin, salario, bono, texto(d.jornada, 60) || null, texto(d.notas, 300) || null, usuario.id),
  ]);
  return { ok: true };
}

// ---------- asistencia ----------
const ESTADOS_ASIS = ['presente', 'tarde', 'ausente', 'permiso', 'vacaciones', 'incapacidad', 'descanso'];

async function asistencia(env, url) {
  const h = await hoy(env);
  const f = fechaOk(url.searchParams.get('fecha')) ? url.searchParams.get('fecha') : h;
  const filas = await todas(env.DB.prepare(
    `SELECT e.id AS empleado_id, e.nombre, e.puesto, s.nombre AS sucursal, a.estado, a.entrada, a.salida, a.nota
     FROM rh_empleados e LEFT JOIN sucursales s ON s.id = e.sucursal_id
     LEFT JOIN rh_asistencia a ON a.empleado_id = e.id AND a.fecha = ?1
     WHERE e.estado = 'activo' OR a.id IS NOT NULL ORDER BY e.nombre COLLATE NOCASE`).bind(f));
  return { fecha: f, hoy: h, filas };
}

async function marcar(env, usuario, d) {
  const f = fecha(d.fecha, 'La fecha');
  const estado = ESTADOS_ASIS.includes(d.estado) ? d.estado : null;
  if (!estado) throw new Fallo(400, 'Elige el estado');
  const emp = Number(d.empleado_id) || 0;
  if (!await env.DB.prepare('SELECT id FROM rh_empleados WHERE id = ?').bind(emp).first()) throw new Fallo(404, 'Ese empleado no existe');
  const hora = (v) => (/^\d{2}:\d{2}$/.test(v ?? '') ? v : null);
  await env.DB.prepare(`INSERT INTO rh_asistencia (empleado_id, fecha, estado, entrada, salida, nota, registrado_por) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT (empleado_id, fecha) DO UPDATE SET estado = excluded.estado, entrada = excluded.entrada, salida = excluded.salida, nota = excluded.nota, registrado_por = excluded.registrado_por`)
    .bind(emp, f, estado, hora(d.entrada), hora(d.salida), texto(d.nota, 200) || null, usuario.id).run();
  return { ok: true };
}

// "Todos presentes": solo a quienes aún no tienen marca ese día.
async function todosPresentes(env, usuario, d) {
  const f = fecha(d.fecha, 'La fecha');
  const r = await env.DB.prepare(`INSERT INTO rh_asistencia (empleado_id, fecha, estado, registrado_por)
    SELECT id, ?, 'presente', ? FROM rh_empleados WHERE estado = 'activo' AND id NOT IN (SELECT empleado_id FROM rh_asistencia WHERE fecha = ?)`).bind(f, usuario.id, f).run();
  return { marcados: r.meta.changes };
}

async function resumenAsistencia(env, url) {
  const h = await hoy(env);
  const hasta = fechaOk(url.searchParams.get('hasta')) ? url.searchParams.get('hasta') : h;
  const desde = fechaOk(url.searchParams.get('desde')) ? url.searchParams.get('desde') : await sumarDias(env, hasta, -29);
  const filas = await todas(env.DB.prepare(
    `SELECT e.id AS empleado_id, e.nombre,
       SUM(a.estado='presente') AS presentes, SUM(a.estado='tarde') AS tardes, SUM(a.estado='ausente') AS ausentes,
       SUM(a.estado='permiso') AS permisos, SUM(a.estado='vacaciones') AS vacaciones, SUM(a.estado='incapacidad') AS incapacidades
     FROM rh_empleados e LEFT JOIN rh_asistencia a ON a.empleado_id = e.id AND a.fecha BETWEEN ? AND ?
     WHERE e.estado = 'activo' GROUP BY e.id ORDER BY e.nombre COLLATE NOCASE`).bind(desde, hasta));
  return { desde, hasta, filas: filas.map((x) => ({ ...x, presentes: x.presentes ?? 0, tardes: x.tardes ?? 0, ausentes: x.ausentes ?? 0, permisos: x.permisos ?? 0, vacaciones: x.vacaciones ?? 0, incapacidades: x.incapacidades ?? 0 })) };
}

// ---------- permisos y vacaciones ----------
// Vacaciones: pueden elegirlas quienes cumplen un año; 15 días seguidos por año (las eligen ellos en el calendario).
async function saldos(env) {
  const y = (await hoy(env)).slice(0, 4);
  return todas(env.DB.prepare(
    `SELECT e.id AS empleado_id, e.nombre, e.fecha_ingreso,
       CASE WHEN e.fecha_ingreso IS NULL THEN NULL ELSE date(e.fecha_ingreso, '+1 year') END AS elegible_desde,
       (SELECT desde FROM rh_permisos WHERE empleado_id = e.id AND tipo='vacaciones' AND estado IN ('pendiente','aprobado') AND substr(desde,1,4) = ?1 ORDER BY id DESC LIMIT 1) AS desde,
       (SELECT hasta FROM rh_permisos WHERE empleado_id = e.id AND tipo='vacaciones' AND estado IN ('pendiente','aprobado') AND substr(desde,1,4) = ?1 ORDER BY id DESC LIMIT 1) AS hasta,
       (SELECT estado FROM rh_permisos WHERE empleado_id = e.id AND tipo='vacaciones' AND estado IN ('pendiente','aprobado') AND substr(desde,1,4) = ?1 ORDER BY id DESC LIMIT 1) AS estado
     FROM rh_empleados e WHERE e.estado = 'activo' ORDER BY e.nombre COLLATE NOCASE`).bind(y));
}

async function permisos(env, url) {
  const est = ['pendiente', 'aprobado', 'rechazado'].includes(url.searchParams.get('estado')) ? url.searchParams.get('estado') : null;
  const [lista, sal] = await Promise.all([
    todas(env.DB.prepare(
      `SELECT p.id, p.empleado_id, e.nombre AS empleado, p.tipo, p.desde, p.hasta, p.dias, p.motivo, p.estado, u.nombre AS resolvio, p.resuelto_en
       FROM rh_permisos p JOIN rh_empleados e ON e.id = p.empleado_id LEFT JOIN usuarios u ON u.id = p.resuelto_por
       WHERE (?1 IS NULL OR p.estado = ?1) ORDER BY CASE p.estado WHEN 'pendiente' THEN 0 ELSE 1 END, p.desde DESC, p.id DESC LIMIT 300`).bind(est)),
    saldos(env),
  ]);
  return { permisos: lista, saldos: sal };
}

async function crearPermiso(env, usuario, d) {
  const emp = Number(d.empleado_id) || 0;
  if (!await env.DB.prepare('SELECT id FROM rh_empleados WHERE id = ?').bind(emp).first()) throw new Fallo(404, 'Ese empleado no existe');
  const tipo = ['permiso', 'vacaciones', 'incapacidad'].includes(d.tipo) ? d.tipo : null;
  if (!tipo) throw new Fallo(400, 'Elige el tipo');
  const desde = fecha(d.desde, 'La fecha de inicio');
  const hasta = fecha(d.hasta || d.desde, 'La fecha final');
  if (hasta < desde) throw new Fallo(400, 'La fecha final no puede ser antes de la inicial');
  const n = (await dias(env, desde, hasta)) + 1;
  if (n > 60) throw new Fallo(400, 'Máximo 60 días por solicitud');
  const motivo = texto(d.motivo, 300);
  if (tipo !== 'vacaciones' && motivo.length < 3) throw new Fallo(400, 'Escribe el motivo');
  await env.DB.prepare('INSERT INTO rh_permisos (empleado_id, tipo, desde, hasta, dias, motivo, creado_por) VALUES (?,?,?,?,?,?,?)').bind(emp, tipo, desde, hasta, n, motivo || null, usuario.id).run();
  return { ok: true };
}

async function resolverPermiso(env, usuario, id, d) {
  const estado = d.estado === 'aprobado' || d.estado === 'rechazado' ? d.estado : null;
  if (!estado) throw new Fallo(400, 'Elige aprobar o rechazar');
  const p = await env.DB.prepare('SELECT * FROM rh_permisos WHERE id = ?').bind(id).first();
  if (!p) throw new Fallo(404, 'Esa solicitud no existe');
  if (p.estado !== 'pendiente') throw new Fallo(409, 'Esa solicitud ya estaba resuelta');
  const lote = [env.DB.prepare("UPDATE rh_permisos SET estado = ?, resuelto_por = ?, resuelto_en = datetime('now') WHERE id = ? AND estado = 'pendiente'").bind(estado, usuario.id, id)];
  if (estado === 'aprobado') {
    // Marca la asistencia de esos días (recursivo, máx. 60 días) sin tocar los que ya tienen "presente" o "tarde".
    lote.push(env.DB.prepare(`WITH RECURSIVE d(f) AS (SELECT ? UNION ALL SELECT date(f,'+1 day') FROM d WHERE f < ?)
      INSERT INTO rh_asistencia (empleado_id, fecha, estado, nota, registrado_por) SELECT ?, f, ?, ?, ? FROM d WHERE true
      ON CONFLICT (empleado_id, fecha) DO UPDATE SET estado = excluded.estado, nota = excluded.nota, registrado_por = excluded.registrado_por
      WHERE rh_asistencia.estado NOT IN ('presente','tarde')`)
      .bind(p.desde, p.hasta, p.empleado_id, p.tipo === 'incapacidad' ? 'incapacidad' : p.tipo === 'vacaciones' ? 'vacaciones' : 'permiso', 'Solicitud aprobada', usuario.id));
  }
  await env.DB.batch(lote);
  return { ok: true };
}

// ---------- desempeño ----------
async function desempeno(env, url) {
  const e = Number(url.searchParams.get('empleado')) || null;
  const lista = await todas(env.DB.prepare(
    `SELECT d.id, d.empleado_id, e.nombre AS empleado, d.periodo, d.puntualidad, d.atencion, d.ventas, d.equipo,
       ROUND((d.puntualidad + d.atencion + d.ventas + d.equipo) / 4.0, 1) AS promedio, d.comentario, u.nombre AS evaluador
     FROM rh_desempeno d JOIN rh_empleados e ON e.id = d.empleado_id JOIN usuarios u ON u.id = d.evaluador_id
     WHERE (?1 IS NULL OR d.empleado_id = ?1) ORDER BY d.periodo DESC, e.nombre COLLATE NOCASE LIMIT 300`).bind(e));
  return { evaluaciones: lista };
}

async function crearEvaluacion(env, usuario, d) {
  const emp = Number(d.empleado_id) || 0;
  if (!await env.DB.prepare('SELECT id FROM rh_empleados WHERE id = ?').bind(emp).first()) throw new Fallo(404, 'Ese empleado no existe');
  const periodo = String(d.periodo ?? '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)) throw new Fallo(400, 'El periodo debe ser mes y año');
  const nota = (k) => { const n = Number(d[k]); if (!Number.isInteger(n) || n < 1 || n > 5) throw new Fallo(400, 'Las notas van de 1 a 5'); return n; };
  const [a, b, c, e] = [nota('puntualidad'), nota('atencion'), nota('ventas'), nota('equipo')];
  try {
    await env.DB.prepare('INSERT INTO rh_desempeno (empleado_id, periodo, puntualidad, atencion, ventas, equipo, comentario, evaluador_id) VALUES (?,?,?,?,?,?,?,?)')
      .bind(emp, periodo, a, b, c, e, texto(d.comentario, 400) || null, usuario.id).run();
  } catch (error) {
    if (/UNIQUE/i.test(String(error))) throw new Fallo(409, 'Ya hay una evaluación de ese empleado en ese mes');
    throw error;
  }
  return { ok: true };
}

// ---------- nómina (admin) ----------
const IGSS = 0; // la librería no paga IGSS; queda editable por línea por si algún día se usa

async function nominas(env, usuario) {
  exigirAdmin(usuario);
  return todas(env.DB.prepare(
    `SELECT n.id, n.tipo, n.desde, n.hasta, n.estado, n.creada_en, n.cerrada_en,
       COUNT(l.id) AS empleados, COALESCE(SUM(l.neto_centavos),0) AS neto_centavos
     FROM rh_nominas n LEFT JOIN rh_nomina_lineas l ON l.nomina_id = n.id GROUP BY n.id ORDER BY n.desde DESC, n.id DESC LIMIT 60`));
}

async function nomina(env, usuario, id) {
  exigirAdmin(usuario);
  const n = await env.DB.prepare('SELECT * FROM rh_nominas WHERE id = ?').bind(id).first();
  if (!n) throw new Fallo(404, 'Esa nómina no existe');
  const lineas = await todas(env.DB.prepare(
    `SELECT l.*, e.nombre, e.puesto FROM rh_nomina_lineas l JOIN rh_empleados e ON e.id = l.empleado_id WHERE l.nomina_id = ? ORDER BY e.nombre COLLATE NOCASE`).bind(id));
  return { ...n, lineas };
}

async function crearNomina(env, usuario, d) {
  exigirAdmin(usuario);
  const tipo = d.tipo === 'quincenal' ? 'quincenal' : 'mensual';
  const desde = fecha(d.desde, 'La fecha de inicio');
  const hasta = fecha(d.hasta, 'La fecha final');
  if (hasta < desde) throw new Fallo(400, 'La fecha final no puede ser antes de la inicial');
  if ((await dias(env, desde, hasta)) > 31) throw new Fallo(400, 'Un periodo no puede pasar de 32 días');
  if (await env.DB.prepare("SELECT id FROM rh_nominas WHERE desde = ? AND hasta = ? AND tipo = ?").bind(desde, hasta, tipo).first()) throw new Fallo(409, 'Ya existe una nómina de ese periodo');
  const r = await env.DB.prepare('INSERT INTO rh_nominas (tipo, desde, hasta, creada_por) VALUES (?,?,?,?)').bind(tipo, desde, hasta, usuario.id).run();
  const id = r.meta.last_row_id;
  const div = tipo === 'quincenal' ? 2 : 1;
  // Una línea por empleado activo con contrato vigente en el periodo. Ausencias injustificadas: sueldo mensual / 30 por día.
  await env.DB.prepare(
    `INSERT INTO rh_nomina_lineas (nomina_id, empleado_id, sueldo_centavos, bonificacion_centavos, extras_centavos, igss_centavos, descuento_ausencias_centavos, otros_descuentos_centavos, neto_centavos)
     SELECT ?1, e.id, c.salario_centavos / ?2, c.bonificacion_centavos / ?2, 0,
       CAST(ROUND(c.salario_centavos / ?2 * ?3) AS INTEGER),
       CAST(ROUND(c.salario_centavos / 30.0 * (SELECT COUNT(*) FROM rh_asistencia a WHERE a.empleado_id = e.id AND a.estado = 'ausente' AND a.fecha BETWEEN ?4 AND ?5)) AS INTEGER),
       0, 0
     FROM rh_empleados e JOIN rh_contratos c ON c.id = (SELECT id FROM rh_contratos WHERE empleado_id = e.id AND inicio <= ?5 AND (fin IS NULL OR fin >= ?4) ORDER BY inicio DESC, id DESC LIMIT 1)
     WHERE e.estado = 'activo'`).bind(id, div, IGSS, desde, hasta).run();
  await env.DB.prepare('UPDATE rh_nomina_lineas SET neto_centavos = sueldo_centavos + bonificacion_centavos + extras_centavos - igss_centavos - descuento_ausencias_centavos - otros_descuentos_centavos WHERE nomina_id = ?').bind(id).run();
  return { id };
}

async function editarLinea(env, usuario, id, d) {
  exigirAdmin(usuario);
  const l = await env.DB.prepare('SELECT l.id, n.estado FROM rh_nomina_lineas l JOIN rh_nominas n ON n.id = l.nomina_id WHERE l.id = ?').bind(id).first();
  if (!l) throw new Fallo(404, 'Esa línea no existe');
  if (l.estado !== 'borrador') throw new Fallo(409, 'Esa nómina ya está cerrada');
  const v = ['sueldo_centavos', 'bonificacion_centavos', 'extras_centavos', 'igss_centavos', 'descuento_ausencias_centavos', 'otros_descuentos_centavos'].map((k) => centavos(d[k], 'Un monto'));
  await env.DB.prepare(`UPDATE rh_nomina_lineas SET sueldo_centavos=?, bonificacion_centavos=?, extras_centavos=?, igss_centavos=?, descuento_ausencias_centavos=?, otros_descuentos_centavos=?, nota=?,
    neto_centavos = ? + ? + ? - ? - ? - ? WHERE id = ?`).bind(...v, texto(d.nota, 200) || null, v[0], v[1], v[2], v[3], v[4], v[5], id).run();
  return { ok: true };
}

async function cerrarNomina(env, usuario, id) {
  exigirAdmin(usuario);
  const r = await env.DB.prepare("UPDATE rh_nominas SET estado = 'cerrada', cerrada_en = datetime('now') WHERE id = ? AND estado = 'borrador'").bind(id).run();
  if (!r.meta.changes) throw new Fallo(409, 'Esa nómina no está en borrador');
  return { ok: true };
}

async function borrarNomina(env, usuario, id) {
  exigirAdmin(usuario);
  const n = await env.DB.prepare('SELECT estado FROM rh_nominas WHERE id = ?').bind(id).first();
  if (!n) throw new Fallo(404, 'Esa nómina no existe');
  if (n.estado !== 'borrador') throw new Fallo(409, 'Una nómina cerrada no se borra');
  await env.DB.batch([env.DB.prepare('DELETE FROM rh_nomina_lineas WHERE nomina_id = ?').bind(id), env.DB.prepare('DELETE FROM rh_nominas WHERE id = ?').bind(id)]);
  return { ok: true };
}

export async function atender(env, usuario, metodo, ruta, url, leer) {
  const otro = await personal.atender(env, usuario, metodo, ruta, url, leer, esJefatura(usuario));
  if (otro !== undefined) return otro;
  exigirJefatura(usuario);
  const m = (re) => re.exec(ruta);
  if (ruta === 'resumen' && metodo === 'GET') return resumen(env);
  if (ruta === 'empleados' && metodo === 'GET') return empleados(env, usuario);
  if (ruta === 'usuarios-empleadas' && metodo === 'GET') return todas(env.DB.prepare("SELECT u.id, u.nombre, s.nombre AS sucursal FROM usuarios u LEFT JOIN sucursales s ON s.id = u.sucursal_id WHERE u.rol = 'empleada' AND u.activo = 1 ORDER BY u.nombre COLLATE NOCASE"));
  if (ruta === 'empleados' && metodo === 'POST') return guardarEmpleado(env, null, await leer());
  let r = m(/^empleados\/(\d+)$/);
  if (r && metodo === 'PUT') return guardarEmpleado(env, Number(r[1]), await leer());
  if (ruta === 'contratos' && metodo === 'GET') return contratos(env, usuario, url);
  if (ruta === 'contratos' && metodo === 'POST') return crearContrato(env, usuario, await leer());
  if (ruta === 'asistencia' && metodo === 'GET') return asistencia(env, url);
  if (ruta === 'asistencia' && metodo === 'POST') return marcar(env, usuario, await leer());
  if (ruta === 'asistencia/todos' && metodo === 'POST') return todosPresentes(env, usuario, await leer());
  if (ruta === 'asistencia/resumen' && metodo === 'GET') return resumenAsistencia(env, url);
  if (ruta === 'permisos' && metodo === 'GET') return permisos(env, url);
  if (ruta === 'permisos' && metodo === 'POST') return crearPermiso(env, usuario, await leer());
  r = m(/^permisos\/(\d+)\/resolver$/);
  if (r && metodo === 'POST') return resolverPermiso(env, usuario, Number(r[1]), await leer());
  if (ruta === 'desempeno' && metodo === 'GET') return desempeno(env, url);
  if (ruta === 'desempeno' && metodo === 'POST') return crearEvaluacion(env, usuario, await leer());
  if (ruta === 'nominas' && metodo === 'GET') return nominas(env, usuario);
  if (ruta === 'nominas' && metodo === 'POST') return crearNomina(env, usuario, await leer());
  r = m(/^nominas\/(\d+)$/);
  if (r && metodo === 'GET') return nomina(env, usuario, Number(r[1]));
  if (r && metodo === 'DELETE') { await leer(); return borrarNomina(env, usuario, Number(r[1])); }
  r = m(/^nominas\/(\d+)\/cerrar$/);
  if (r && metodo === 'POST') { await leer(); return cerrarNomina(env, usuario, Number(r[1])); }
  r = m(/^nomina-lineas\/(\d+)$/);
  if (r && metodo === 'PUT') return editarLinea(env, usuario, Number(r[1]), await leer());
  throw new Fallo(404, 'No existe');
}
