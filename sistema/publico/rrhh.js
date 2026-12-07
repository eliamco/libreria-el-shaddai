// RECURSOS HUMANOS: Empleados, Asistencia, Contratos, Nómina, Permisos y vacaciones, Desempeño.
import { estado, api, h, q, monto, icono, descargarCsv, fechaCorta, numero } from './comun.js';
import { pagosSec, calendarioSec } from './personal.js';

let aviso = '';
const bien = (t) => { aviso = `<div class="cajaBien" role="status">${h(t)}</div>`; };
const mal = (el, error) => { const c = el.querySelector('.cajaError') ?? el.appendChild(Object.assign(document.createElement('div'), { className: 'cajaError' })); c.textContent = error.message; };
const avisoHtml = () => { const a = aviso; aviso = ''; return a; };
const centavosDe = (t) => Math.round(Number(String(t).replace(',', '.')) * 100);
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const ESTADOS = [['presente', 'Presente'], ['tarde', 'Tarde'], ['ausente', 'Ausente'], ['permiso', 'Permiso'], ['vacaciones', 'Vacac.'], ['incapacidad', 'Incap.'], ['descanso', 'Descanso']];
const TIPO_CONTRATO = { indefinido: 'Indefinido', plazo_fijo: 'Plazo fijo', prueba: 'A prueba', por_servicio: 'Por servicio' };
const SECCIONES = [
  ['empleados', 'Empleados', 'Datos, puesto y sucursal', 'personas', false],
  ['asistencia', 'Asistencia', 'Quién vino y quién no', 'recibo', false],
  ['pagos', 'Pagos y adelantos', 'Lo pagado y lo adelantado', 'dinero', false],
  ['calendario', 'Calendario de vacaciones', 'Quién sale y cuándo', 'calendario', false],
  ['permisos', 'Permisos y vacaciones', 'Solicitudes por aprobar', 'inicio', false],
  ['desempeno', 'Desempeño', 'Evaluación mensual', 'grafica', false],
  ['contratos', 'Contratos', 'Solo si llegan a usarse', 'candado', true],
  ['nomina', 'Nómina', 'Solo si llega a usarse', 'candado', true],
];
const estrellas = (n) => `<span class="estrellas" title="${n} de 5">${'★'.repeat(Math.round(n))}${'☆'.repeat(5 - Math.round(n))}</span> ${n}`;

export async function rrhh(marco) {
  const { yo } = estado;
  if (!yo.jefatura) { marco('rrhh', '<div class="pagina"><p class="cajaError">Esta área es solo para jefatura.</p></div>'); return; }
  const admin = yo.rol === 'admin';
  const [, , sec, extra] = location.hash.split('/');
  const lista = SECCIONES.filter(([, , , , soloAdmin]) => admin || !soloAdmin);
  if (!sec || !lista.some(([k]) => k === sec)) {
    const r = await api('rrhh/resumen');
    const hoyAsis = Object.fromEntries(r.asistencia_hoy.map((x) => [x.estado, x.n]));
    marco('rrhh', `<div class="pagina"><div class="encabezadoPagina"><h1>Recursos humanos</h1><p>Personal, asistencia, permisos y pagos.</p></div>
      <div class="cifras chicas"><div class="cifra"><b>${r.activos}</b><span>Empleados activos</span></div>
        <div class="cifra verde"><b>${(hoyAsis.presente ?? 0) + (hoyAsis.tarde ?? 0)}</b><span>Vinieron hoy</span></div>
        <div class="cifra rojo"><b>${hoyAsis.ausente ?? 0}</b><span>Ausentes hoy</span></div>
        <a class="cifra ambar" href="#/rrhh/permisos"><b>${r.permisos_pendientes}</b><span>Solicitudes pendientes</span></a></div>
      <div class="rrhhRejilla">${lista.map(([k, t, d, i, a]) => `<a class="rrhhTarjeta" href="#/rrhh/${k}"><span class="pastilla2">${icono(i)}</span><span><b>${t}</b><small>${d}</small></span>${a ? `<span class="candadoMini" title="Solo administradores">${icono('candado')}</span>` : ''}</a>`).join('')}</div>
      ${admin ? '' : '<p class="subInfo">Solo administradores ven Nómina y Contratos.</p>'}</div>`);
    return;
  }
  const titulo = lista.find(([k]) => k === sec)[1];
  let cuerpo; let despues = () => {};
  const recargar = () => rrhh(marco);
  if (sec === 'empleados') [cuerpo, despues] = await empleados(admin);
  else if (sec === 'asistencia') [cuerpo, despues] = await asistencia(extra);
  else if (sec === 'contratos') [cuerpo, despues] = await contratos();
  else if (sec === 'nomina') [cuerpo, despues] = await nomina(extra);
  else if (sec === 'pagos') [cuerpo, despues] = await pagosSec({ bien, abrirPanel, opcionesEmpleados, activos });
  else if (sec === 'calendario') [cuerpo, despues] = await calendarioSec({ bien });
  else if (sec === 'permisos') [cuerpo, despues] = await permisos();
  else [cuerpo, despues] = await desempeno();
  if (!marco('rrhh', `<div class="pagina"><p class="migas"><a href="#/rrhh">← Recursos humanos</a></p>
    <div class="encabezadoPagina"><h1>${titulo}</h1></div>${avisoHtml()}${cuerpo}</div>`)) return;
  despues(recargar);
}

const abrirPanel = (id, html, enviar, recargar) => {
  const p = document.getElementById(id);
  p.innerHTML = `<form class="bloque apilado" id="${id}F">${html}<div class="fila"><button class="boton verde">Guardar</button><button type="button" class="boton" data-c>Cancelar</button></div></form>`;
  const f = p.querySelector('form');
  f.querySelector('[data-c]').addEventListener('click', () => { p.innerHTML = ''; });
  f.addEventListener('submit', async (ev) => { ev.preventDefault(); f.querySelector('button').disabled = true; try { await enviar(f); recargar(); } catch (error) { mal(f, error); f.querySelector('button').disabled = false; } });
  f.scrollIntoView({ behavior: 'smooth', block: 'center' });
};
const opcionesEmpleados = (l, sel) => l.map((e) => `<option value="${e.id}" ${e.id === sel ? 'selected' : ''}>${h(e.nombre)}</option>`).join('');
const activos = async () => (await api('rrhh/empleados')).filter((e) => e.estado === 'activo');

// ---------- Empleados ----------
async function empleados(admin) {
  const [lista, usuariosEmp] = await Promise.all([api('rrhh/empleados'), api('rrhh/usuarios-empleadas')]);
  const suc = estado.yo.opciones.sucursales;
  const form = (e) => `<h2>${e ? 'Editar empleado' : 'Nuevo empleado'}</h2><div class="rejilla">
    <label class="doble">Nombre completo<input name="nombre" required maxlength="100" value="${h(e?.nombre ?? '')}"></label>
    <label>DPI / documento<input name="documento" maxlength="30" value="${h(e?.documento ?? '')}"></label>
    <label>Teléfono<input name="telefono" maxlength="30" inputmode="tel" value="${h(e?.telefono ?? '')}"></label>
    <label class="doble">Dirección<input name="direccion" maxlength="160" value="${h(e?.direccion ?? '')}"></label>
    <label class="doble">Contacto de emergencia<input name="contacto_emergencia" maxlength="120" value="${h(e?.contacto_emergencia ?? '')}" placeholder="Nombre y teléfono"></label>
    <label>Puesto<input name="puesto" maxlength="60" value="${h(e?.puesto ?? '')}"></label>
    <label>Sucursal<select name="sucursal_id"><option value="">—</option>${suc.map((s) => `<option value="${s.id}" ${s.id === e?.sucursal_id ? 'selected' : ''}>${h(s.nombre)}</option>`).join('')}</select></label>
    <label>Fecha de ingreso<input type="date" name="fecha_ingreso" value="${e?.fecha_ingreso ?? ''}"></label>
    <label>Estado<select name="estado">${[['activo', 'Activo'], ['suspendido', 'Suspendido'], ['baja', 'De baja']].map(([k, t]) => `<option value="${k}" ${(e?.estado ?? 'activo') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label class="doble">Usuario para firmar (nombre y PIN)<select name="usuario_id"><option value="">— sin ligar —</option>${usuariosEmp.map((u) => `<option value="${u.id}" ${u.id === e?.usuario_id ? 'selected' : ''}>${h(u.nombre)}${u.sucursal ? ` (${h(u.sucursal)})` : ''}</option>`).join('')}</select></label>
    <label class="doble">Notas<input name="notas" maxlength="400" value="${h(e?.notas ?? '')}"></label></div>`;
  const datos = (f) => Object.fromEntries(new FormData(f));
  const html = `<div class="fila noImprimir"><button type="button" class="boton verde" id="nuevoE">${icono('mas')}Nuevo empleado</button></div><div id="pE"></div>
    <section class="bloque"><div class="tablaScroll"><table><thead><tr><th>Nombre</th><th>Puesto</th><th>Sucursal</th><th>Teléfono</th><th>Ingreso</th><th>Estado</th>${admin ? '<th class="der">Salario</th>' : ''}<th></th></tr></thead><tbody>
    ${lista.map((e) => `<tr><td><b>${h(e.nombre)}</b>${e.documento ? `<br><small>DPI ${h(e.documento)}</small>` : ''}</td><td>${h(e.puesto ?? '')}</td><td>${h(e.sucursal ?? '')}</td><td>${h(e.telefono ?? '')}</td><td>${e.fecha_ingreso ? fechaCorta(e.fecha_ingreso) : ''}</td>
      <td><span class="etiqueta ${e.estado === 'activo' ? 'verde' : e.estado === 'suspendido' ? 'ambar' : 'rojo'}">${e.estado}</span></td>${admin ? `<td class="der">${e.salario_centavos != null ? q(e.salario_centavos) : '—'}</td>` : ''}
      <td><button type="button" class="boton" data-ed="${e.id}">Editar</button></td></tr>`).join('') || '<tr><td colspan="8" class="vacio">Aún no hay empleados.</td></tr>'}</tbody></table></div></section>`;
  return [html, (recargar) => {
    document.getElementById('nuevoE').addEventListener('click', () => abrirPanel('pE', form(null), (f) => api('rrhh/empleados', 'POST', datos(f)).then(() => bien('Empleado guardado.')), recargar));
    document.querySelectorAll('[data-ed]').forEach((b) => b.addEventListener('click', () => {
      const e = lista.find((x) => x.id === Number(b.dataset.ed));
      abrirPanel('pE', form(e), (f) => api(`rrhh/empleados/${e.id}`, 'PUT', datos(f)).then(() => bien('Cambios guardados.')), recargar);
    }));
  }];
}

// ---------- Asistencia ----------
let fechaAsis = '';
async function asistencia() {
  const d = await api(`rrhh/asistencia${fechaAsis ? `?fecha=${fechaAsis}` : ''}`);
  const res = await api('rrhh/asistencia/resumen');
  const html = `<div class="formFila noImprimir"><label>Día<input type="date" id="fa" value="${d.fecha}" max="${d.hoy}"></label><button type="button" class="boton azul" id="todos">Marcar a todos presentes</button></div>
    <section class="bloque"><div class="tablaScroll"><table id="asisT" style="min-width:0"><thead><tr><th>Empleado</th><th>Estado</th><th>Entrada</th><th>Salida</th></tr></thead><tbody>
    ${d.filas.map((f) => `<tr data-e="${f.empleado_id}"><td><b>${h(f.nombre)}</b><br><small>${h(f.puesto ?? '')} ${h(f.sucursal ?? '')}</small></td>
      <td><div class="marcas">${ESTADOS.map(([k, t]) => `<button type="button" data-k="${k}" class="${f.estado === k ? 'on' : ''}" data-e="${k}">${t}</button>`).join('')}</div></td>
      <td><input type="time" class="editable" data-t="entrada" value="${h(f.entrada ?? '')}"></td><td><input type="time" class="editable" data-t="salida" value="${h(f.salida ?? '')}"></td></tr>`).join('') || '<tr><td colspan="4" class="vacio">No hay empleados activos.</td></tr>'}</tbody></table></div></section>
    <section class="bloque"><h2>Resumen (${fechaCorta(res.desde)} al ${fechaCorta(res.hasta)})</h2><div class="tablaScroll"><table><thead><tr><th>Empleado</th><th class="der">Presente</th><th class="der">Tarde</th><th class="der">Ausente</th><th class="der">Permiso</th><th class="der">Vacac.</th><th class="der">Incap.</th></tr></thead><tbody>
    ${res.filas.map((f) => `<tr><td>${h(f.nombre)}</td><td class="der">${f.presentes}</td><td class="der">${f.tardes}</td><td class="der">${f.ausentes}</td><td class="der">${f.permisos}</td><td class="der">${f.vacaciones}</td><td class="der">${f.incapacidades}</td></tr>`).join('')}</tbody></table></div></section>`;
  return [html, (recargar) => {
    document.getElementById('fa').addEventListener('change', (e) => { fechaAsis = e.target.value; recargar(); });
    document.getElementById('todos').addEventListener('click', async () => { try { const r = await api('rrhh/asistencia/todos', 'POST', { fecha: d.fecha }); bien(`${r.marcados} marcados como presentes.`); recargar(); } catch (error) { alert(error.message); } });
    document.querySelectorAll('tr[data-e]').forEach((tr) => {
      const guardar = async (estadoNuevo) => {
        try {
          await api('rrhh/asistencia', 'POST', { empleado_id: Number(tr.dataset.e), fecha: d.fecha, estado: estadoNuevo, entrada: tr.querySelector('[data-t=entrada]').value, salida: tr.querySelector('[data-t=salida]').value });
          tr.querySelectorAll('[data-k]').forEach((b) => b.classList.toggle('on', b.dataset.k === estadoNuevo));
        } catch (error) { alert(error.message); }
      };
      tr.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => guardar(b.dataset.k)));
      tr.querySelectorAll('[data-t]').forEach((i) => i.addEventListener('change', () => { const on = tr.querySelector('[data-k].on'); if (on) guardar(on.dataset.k); }));
    });
  }];
}

// ---------- Contratos (admin) ----------
async function contratos() {
  const [lista, emps] = await Promise.all([api('rrhh/contratos'), activos()]);
  const html = `<div class="fila noImprimir"><button type="button" class="boton verde" id="nuevoC">${icono('mas')}Nuevo contrato</button></div><div id="pC"></div>
    <section class="bloque"><div class="tablaScroll"><table><thead><tr><th>Empleado</th><th>Tipo</th><th>Inicio</th><th>Fin</th><th class="der">Salario</th><th class="der">Bonificación</th><th>Jornada</th><th></th></tr></thead><tbody>
    ${lista.map((c) => `<tr><td><b>${h(c.empleado)}</b></td><td>${TIPO_CONTRATO[c.tipo]}</td><td>${fechaCorta(c.inicio)}</td><td>${c.fin ? fechaCorta(c.fin) : 'Sin fin'}</td><td class="der">${q(c.salario_centavos)}</td><td class="der">${q(c.bonificacion_centavos)}</td><td>${h(c.jornada ?? '')}</td>
      <td>${c.vigente ? '<span class="etiqueta verde">Vigente</span>' : '<span class="etiqueta">Anterior</span>'}</td></tr>`).join('') || '<tr><td colspan="8" class="vacio">Aún no hay contratos.</td></tr>'}</tbody></table></div></section>`;
  return [html, (recargar) => {
    document.getElementById('nuevoC').addEventListener('click', () => abrirPanel('pC', `<h2>Nuevo contrato</h2><p class="subInfo">Si el empleado ya tenía contrato, el anterior termina un día antes del inicio de este.</p><div class="rejilla">
      <label>Empleado<select name="empleado_id" required>${opcionesEmpleados(emps)}</select></label>
      <label>Tipo<select name="tipo">${Object.entries(TIPO_CONTRATO).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
      <label>Inicio<input type="date" name="inicio" required></label><label>Fin (si no es indefinido)<input type="date" name="fin"></label>
      <label>Salario mensual (Q)<input name="salario" inputmode="decimal" required></label><label>Bonificación (Q)<input name="bono" inputmode="decimal" value="0.00"></label>
      <label class="doble">Jornada<input name="jornada" maxlength="60" placeholder="Ej. Lunes a sábado 8:00 a 18:00"></label></div>`,
    (f) => api('rrhh/contratos', 'POST', { empleado_id: Number(f.elements.empleado_id.value), tipo: f.elements.tipo.value, inicio: f.elements.inicio.value, fin: f.elements.fin.value || null,
      salario_centavos: centavosDe(f.elements.salario.value), bonificacion_centavos: centavosDe(f.elements.bono.value || 0), jornada: f.elements.jornada.value }).then(() => bien('Contrato guardado.')), recargar));
  }];
}

// ---------- Permisos y vacaciones ----------
async function permisos() {
  const [d, emps] = await Promise.all([api('rrhh/permisos'), activos()]);
  const pend = d.permisos.filter((p) => p.estado === 'pendiente');
  const TIPOS = { permiso: 'Permiso', vacaciones: 'Vacaciones', incapacidad: 'Incapacidad' };
  const html = `<div class="fila noImprimir"><button type="button" class="boton verde" id="nuevoP">${icono('mas')}Nueva solicitud</button></div><div id="pP"></div>
    ${pend.length ? `<section class="bloque"><h2>Pendientes (${pend.length})</h2>${pend.map((p) => `<div class="linea"><span><b>${h(p.empleado)}</b> · ${TIPOS[p.tipo]}<small>${fechaCorta(p.desde)} al ${fechaCorta(p.hasta)} · ${p.dias} día${p.dias === 1 ? '' : 's'}${p.motivo ? ` · ${h(p.motivo)}` : ''}</small></span>
      <span class="fila"><button type="button" class="boton verde" data-r="aprobado" data-id="${p.id}">Aprobar</button><button type="button" class="boton peligro" data-r="rechazado" data-id="${p.id}">Rechazar</button></span></div>`).join('')}</section>` : ''}
    <section class="bloque"><h2>Vacaciones del año</h2><p class="subInfo">Cada empleado elige sus 15 días seguidos en “Mis vacaciones” (si ya cumplió un año). Aquí se aprueban.</p><div class="tablaScroll"><table><thead><tr><th>Empleado</th><th>Puede elegir desde</th><th>Elegidas</th></tr></thead><tbody>
    ${d.saldos.map((s) => `<tr><td>${h(s.nombre)}</td><td>${s.elegible_desde ? fechaCorta(s.elegible_desde) : '<small>Sin fecha de ingreso</small>'}</td><td>${s.desde ? `${fechaCorta(s.desde)} al ${fechaCorta(s.hasta)} <span class="etiqueta ${s.estado === 'aprobado' ? 'verde' : 'ambar'}">${s.estado}</span>` : '—'}</td></tr>`).join('')}</tbody></table></div></section>
    <section class="bloque"><h2>Historial</h2><div class="tablaScroll"><table><thead><tr><th>Empleado</th><th>Tipo</th><th>Del</th><th>Al</th><th class="der">Días</th><th>Estado</th></tr></thead><tbody>
    ${d.permisos.filter((p) => p.estado !== 'pendiente').map((p) => `<tr><td>${h(p.empleado)}</td><td>${TIPOS[p.tipo]}</td><td>${fechaCorta(p.desde)}</td><td>${fechaCorta(p.hasta)}</td><td class="der">${p.dias}</td><td><span class="etiqueta ${p.estado === 'aprobado' ? 'verde' : 'rojo'}">${p.estado}</span></td></tr>`).join('') || '<tr><td colspan="6" class="vacio">Sin historial.</td></tr>'}</tbody></table></div></section>`;
  return [html, (recargar) => {
    document.getElementById('nuevoP').addEventListener('click', () => abrirPanel('pP', `<h2>Nueva solicitud</h2><div class="rejilla">
      <label>Empleado<select name="empleado_id" required>${opcionesEmpleados(emps)}</select></label>
      <label>Tipo<select name="tipo">${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
      <label>Desde<input type="date" name="desde" required></label><label>Hasta<input type="date" name="hasta" required></label>
      <label class="doble">Motivo<input name="motivo" maxlength="300"></label></div>`,
    (f) => api('rrhh/permisos', 'POST', Object.fromEntries(new FormData(f))).then(() => bien('Solicitud guardada. Queda pendiente de aprobar.')), recargar));
    document.querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', async () => {
      try { await api(`rrhh/permisos/${b.dataset.id}/resolver`, 'POST', { estado: b.dataset.r }); bien(b.dataset.r === 'aprobado' ? 'Aprobado. La asistencia de esos días quedó marcada.' : 'Rechazado.'); recargar(); }
      catch (error) { alert(error.message); }
    }));
  }];
}

// ---------- Desempeño ----------
async function desempeno() {
  const [d, emps] = await Promise.all([api('rrhh/desempeno'), activos()]);
  const mes = new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 7);
  const nota = (n, t) => `<label>${t}<select name="${n}">${[5, 4, 3, 2, 1].map((v) => `<option value="${v}" ${v === 4 ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`;
  const html = `<div class="fila noImprimir"><button type="button" class="boton verde" id="nuevoD">${icono('mas')}Nueva evaluación</button></div><div id="pD"></div>
    <section class="bloque"><div class="tablaScroll"><table><thead><tr><th>Mes</th><th>Empleado</th><th>Puntual.</th><th>Atención</th><th>Ventas</th><th>Equipo</th><th>Promedio</th><th>Comentario</th></tr></thead><tbody>
    ${d.evaluaciones.map((e) => `<tr><td>${MESES[Number(e.periodo.slice(5)) - 1]} ${e.periodo.slice(0, 4)}</td><td><b>${h(e.empleado)}</b><br><small>por ${h(e.evaluador)}</small></td><td>${e.puntualidad}</td><td>${e.atencion}</td><td>${e.ventas}</td><td>${e.equipo}</td><td>${estrellas(e.promedio)}</td><td>${h(e.comentario ?? '')}</td></tr>`).join('') || '<tr><td colspan="8" class="vacio">Aún no hay evaluaciones.</td></tr>'}</tbody></table></div></section>`;
  return [html, (recargar) => {
    document.getElementById('nuevoD').addEventListener('click', () => abrirPanel('pD', `<h2>Nueva evaluación</h2><div class="rejilla"><label>Empleado<select name="empleado_id" required>${opcionesEmpleados(emps)}</select></label><label>Mes<input type="month" name="periodo" value="${mes}" required></label></div>
      <div class="notas5">${nota('puntualidad', 'Puntualidad (1-5)')}${nota('atencion', 'Atención al cliente (1-5)')}${nota('ventas', 'Ventas (1-5)')}${nota('equipo', 'Trabajo en equipo (1-5)')}</div>
      <label>Comentario<textarea name="comentario" rows="3" maxlength="400"></textarea></label>`,
    (f) => api('rrhh/desempeno', 'POST', { ...Object.fromEntries(new FormData(f)), empleado_id: Number(f.elements.empleado_id.value) }).then(() => bien('Evaluación guardada.')), recargar));
  }];
}

// ---------- Nómina (admin) ----------
async function nomina(id) {
  if (id) return detalleNomina(Number(id));
  const lista = await api('rrhh/nominas');
  const hoy = new Date(Date.now() - 6 * 3600e3);
  const y = hoy.getUTCFullYear(); const m = hoy.getUTCMonth();
  const ini = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10); const fin = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
  const html = `<div class="fila noImprimir"><button type="button" class="boton verde" id="nuevaN">${icono('mas')}Nueva nómina</button></div><div id="pN"></div>
    <section class="bloque"><div class="tablaScroll"><table><thead><tr><th>Periodo</th><th>Tipo</th><th class="der">Empleados</th><th class="der">Neto total</th><th>Estado</th><th></th></tr></thead><tbody>
    ${lista.map((n) => `<tr><td>${fechaCorta(n.desde)} al ${fechaCorta(n.hasta)}</td><td>${n.tipo}</td><td class="der">${n.empleados}</td><td class="der">${q(n.neto_centavos)}</td><td><span class="etiqueta ${n.estado === 'cerrada' ? 'verde' : 'ambar'}">${n.estado}</span></td><td><a class="boton" href="#/rrhh/nomina/${n.id}">Abrir</a></td></tr>`).join('') || '<tr><td colspan="6" class="vacio">Aún no hay nóminas.</td></tr>'}</tbody></table></div></section>`;
  return [html, (recargar) => {
    document.getElementById('nuevaN').addEventListener('click', () => abrirPanel('pN', `<h2>Nueva nómina</h2><p class="subInfo">Se calcula con el contrato vigente de cada empleado activo: sueldo y bonificación; el IGSS queda en cero (puedes ponerlo en cada línea). Las ausencias se descuentan como sueldo ÷ 30 por día. Podrás ajustar cada línea.</p><div class="rejilla">
      <label>Tipo<select name="tipo"><option value="mensual">Mensual</option><option value="quincenal">Quincenal</option></select></label>
      <label>Desde<input type="date" name="desde" value="${ini}" required></label><label>Hasta<input type="date" name="hasta" value="${fin}" required></label></div>`,
    async (f) => { const r = await api('rrhh/nominas', 'POST', Object.fromEntries(new FormData(f))); location.hash = `#/rrhh/nomina/${r.id}`; }, () => {}));
  }];
}

async function detalleNomina(id) {
  const n = await api(`rrhh/nominas/${id}`);
  const abierta = n.estado === 'borrador';
  const campos = ['sueldo', 'bonificacion', 'extras', 'igss', 'descuento_ausencias', 'otros_descuentos'];
  const tot = (k) => n.lineas.reduce((s, l) => s + l[`${k}_centavos`], 0);
  const html = `<p class="subInfo">${n.tipo} · ${fechaCorta(n.desde)} al ${fechaCorta(n.hasta)} · <span class="etiqueta ${abierta ? 'ambar' : 'verde'}">${n.estado}</span></p>
    <p><a href="#/rrhh/nomina">← Todas las nóminas</a></p>
    <section class="bloque"><div class="tablaScroll"><table style="min-width:900px"><thead><tr><th>Empleado</th><th class="der">Sueldo</th><th class="der">Bonif.</th><th class="der">Extras</th><th class="der">IGSS</th><th class="der">Ausencias</th><th class="der">Otros desc.</th><th class="der">Neto</th>${abierta ? '<th></th>' : ''}</tr></thead><tbody>
    ${n.lineas.map((l) => `<tr data-l="${l.id}"><td><b>${h(l.nombre)}</b><br><small>${h(l.puesto ?? '')}</small></td>
      ${campos.map((c) => `<td class="der">${abierta ? `<input class="editable" inputmode="decimal" data-c="${c}" value="${monto(l[`${c}_centavos`])}">` : q(l[`${c}_centavos`])}</td>`).join('')}
      <td class="der"><b>${q(l.neto_centavos)}</b></td>${abierta ? '<td><button type="button" class="boton" data-g>Guardar</button></td>' : ''}</tr>`).join('') || '<tr><td colspan="9" class="vacio">Ningún empleado activo tiene contrato vigente en este periodo.</td></tr>'}
    <tr><td><b>Totales</b></td>${campos.map((c) => `<td class="der"><b>${q(tot(c))}</b></td>`).join('')}<td class="der"><b>${q(tot('neto'))}</b></td>${abierta ? '<td></td>' : ''}</tr></tbody></table></div></section>
    <div class="fila noImprimir"><button type="button" class="boton" id="csv">Descargar para Excel</button><button type="button" class="boton" id="imp">Imprimir</button>
      ${abierta ? '<button type="button" class="boton verde" id="cerrarN">Cerrar nómina</button><button type="button" class="boton peligro" id="borrarN">Borrar borrador</button>' : ''}</div>`;
  return [html, (recargar) => {
    document.getElementById('imp').addEventListener('click', () => window.print());
    document.getElementById('csv').addEventListener('click', () => descargarCsv(`nomina-${n.desde}-${n.hasta}.csv`, [['Empleado', 'Sueldo', 'Bonificación', 'Extras', 'IGSS', 'Ausencias', 'Otros descuentos', 'Neto'],
      ...n.lineas.map((l) => [l.nombre, ...campos.map((c) => monto(l[`${c}_centavos`])), monto(l.neto_centavos)])]));
    document.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', async () => {
      const tr = b.closest('tr'); const l = n.lineas.find((x) => x.id === Number(tr.dataset.l));
      const cuerpo = { nota: l.nota };
      tr.querySelectorAll('[data-c]').forEach((i) => { cuerpo[`${i.dataset.c}_centavos`] = centavosDe(i.value || 0); });
      try { await api(`rrhh/nomina-lineas/${l.id}`, 'PUT', cuerpo); bien('Línea guardada.'); recargar(); } catch (error) { alert(error.message); }
    }));
    document.getElementById('cerrarN')?.addEventListener('click', async () => {
      if (!confirm('¿Cerrar la nómina? Ya no se podrá cambiar.')) return;
      try { await api(`rrhh/nominas/${id}/cerrar`, 'POST', {}); bien('Nómina cerrada.'); recargar(); } catch (error) { alert(error.message); }
    });
    document.getElementById('borrarN')?.addEventListener('click', async () => {
      if (!confirm('¿Borrar este borrador?')) return;
      try { await api(`rrhh/nominas/${id}`, 'DELETE', {}); location.hash = '#/rrhh/nomina'; } catch (error) { alert(error.message); }
    });
  }];
}
