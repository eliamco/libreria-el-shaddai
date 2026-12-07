// Pagos al personal, calendario de vacaciones y "Mi espacio" (lo que hace cada empleado con su PIN).
import { estado, api, h, q, firma, leerFirma, icono, fechaCorta } from './comun.js';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const centavosDe = (t) => Math.round(Number(String(t).replace(',', '.')) * 100);
const pad = (n) => String(n).padStart(2, '0');
const sumar = (f, n) => { const d = new Date(`${f}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const TIPO_PAGO = { sueldo: 'Sueldo', adelanto: 'Adelanto', pago_final: 'Pago final', otro: 'Otro' };
const ETIQUETA = { solicitado: 'ambar', pagado: 'verde', rechazado: 'rojo', anulado: 'rojo', pendiente: 'ambar', aprobado: 'verde' };

// Año completo: 12 meses con sus días. Cada día lleva su clase y, si hace falta, un título.
function calendarioHtml(y, marca) {
  const meses = [];
  for (let m = 0; m < 12; m += 1) {
    const primero = new Date(Date.UTC(y, m, 1));
    const vacios = (primero.getUTCDay() + 6) % 7;
    const dias = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    let celdas = '<i></i>'.repeat(vacios);
    for (let d = 1; d <= dias; d += 1) {
      const f = `${y}-${pad(m + 1)}-${pad(d)}`;
      const [clase, titulo] = marca(f);
      celdas += `<button type="button" class="dia ${clase}" data-f="${f}" ${titulo ? `title="${h(titulo)}"` : ''}>${d}</button>`;
    }
    meses.push(`<div class="mes"><b>${MESES[m]}</b><div class="semana"><span>L</span><span>M</span><span>M</span><span>J</span><span>V</span><span>S</span><span>D</span></div><div class="dias">${celdas}</div></div>`);
  }
  return `<div class="anio">${meses.join('')}</div>
    <p class="leyenda"><span class="dia bl">1</span> No se puede (se necesita a todos) <span class="dia oc">1</span> Ocupado <span class="dia mia">1</span> Mis vacaciones <span class="dia sel">1</span> Tu elección</p>`;
}

const rangoTexto = (d, hasta) => `del ${fechaCorta(d)} al ${fechaCorta(hasta)}`;

// ---------- Mi espacio: el empleado elige vacaciones y pide adelantos ----------
let quien = null;
let anio = 0;
let mensaje = '';

export async function miEspacio(marco) {
  const { yo } = estado;
  const necesitaFirma = yo.rol === 'telefono';
  if (necesitaFirma && !quien) {
    if (!marco('mi', `<div class="pagina estrecha"><div class="encabezadoPagina"><h1>Mis vacaciones y adelantos</h1><p>Elige tu nombre y escribe tu PIN para entrar.</p></div>
      <form class="bloque apilado" id="entrarMi">${firma()}<div class="cajaError oculto"></div><button class="boton verde grande">Entrar</button></form></div>`)) return;
    const f = document.getElementById('entrarMi');
    f.addEventListener('submit', (e) => { e.preventDefault(); quien = leerFirma(f); miEspacio(marco); });
    return;
  }
  const quienEnvio = necesitaFirma ? quien : {};
  let d;
  try {
    d = await api('rrhh/mis/calendario', 'POST', { quien: quienEnvio, year: anio || undefined });
  } catch (error) {
    quien = null;
    marco('mi', `<div class="pagina estrecha"><div class="encabezadoPagina"><h1>Mis vacaciones y adelantos</h1></div><p class="cajaError">${h(error.message)}</p>${necesitaFirma ? '<button class="boton" id="otra">Intentar otra vez</button>' : ''}</div>`);
    document.getElementById('otra')?.addEventListener('click', () => miEspacio(marco));
    return;
  }
  anio = d.year;
  const bl = new Map(d.bloqueados.map((b) => [b.fecha, b.motivo]));
  const enRango = (f, r) => f >= r.desde && f <= r.hasta;
  const elegible = d.elegible_desde && d.elegible_desde <= d.hoy;
  const marca = (f) => {
    if (d.mias.some((r) => enRango(f, r))) return ['mia', 'Tus vacaciones'];
    if (bl.has(f)) return ['bl', bl.get(f)];
    if (d.ocupados.some((r) => enRango(f, r))) return ['oc', 'Ya hay alguien de tu sucursal de vacaciones'];
    if (f <= d.hoy) return ['pas', ''];
    return ['', ''];
  };
  const mias = d.mias.map((r) => `<div class="linea"><span><b>${rangoTexto(r.desde, r.hasta)}</b><small>${r.dias} días</small></span><span class="etiqueta ${ETIQUETA[r.estado]}">${r.estado}</span>
    ${r.estado === 'pendiente' ? `<button type="button" class="boton peligro" data-cancelar="${r.id}">Cancelar</button>` : ''}</div>`).join('');
  const adelantos = d.adelantos.map((a) => `<div class="linea"><span><b>${q(a.monto_centavos)}</b><small>${fechaCorta(a.pedido)}${a.concepto ? ` · ${h(a.concepto)}` : ''}${a.motivo ? ` · ${h(a.motivo)}` : ''}</small></span><span class="etiqueta ${ETIQUETA[a.estado]}">${a.estado === 'solicitado' ? 'esperando respuesta' : a.estado}</span></div>`).join('');
  const html = `<div class="pagina"><div class="encabezadoPagina"><h1>Mis vacaciones y adelantos</h1><p>${h(d.empleado.nombre)}</p></div>
    ${mensaje}
    <section class="bloque apilado"><h2>Mis vacaciones ${d.year}</h2>
      ${!d.elegible_desde ? '<p class="cajaAviso">Falta tu fecha de ingreso. Pídele a jefatura que la anote.</p>'
        : !elegible ? `<p class="cajaAviso">Podrás elegir tus vacaciones a partir del <b>${fechaCorta(d.elegible_desde)}</b>, cuando cumplas un año trabajando.</p>`
        : `<p class="subInfo">Toca el día en que quieres empezar: se marcan <b>${d.dias} días seguidos</b>. Los días en rojo no se pueden porque se necesita a todo el equipo.</p>`}
      <div class="fila anioNav"><button type="button" class="boton" id="anioMenos" ${d.year <= Number(d.hoy.slice(0, 4)) ? 'disabled' : ''}>← ${d.year - 1}</button><b style="align-self:center">${d.year}</b><button type="button" class="boton" id="anioMas" ${d.year > Number(d.hoy.slice(0, 4)) ? 'disabled' : ''}>${d.year + 1} →</button></div>
      <div id="eleccion" class="barraEleccion oculto"></div>
      ${calendarioHtml(d.year, marca)}
      ${mias ? `<div>${mias}</div>` : ''}</section>
    <section class="bloque apilado"><h2>Pedir un adelanto</h2>
      <form id="adelanto" class="apilado"><div class="formFila"><label>Monto (Q)<input name="monto" inputmode="decimal" required placeholder="0.00"></label><label style="flex:2 1 220px">¿Para qué? (opcional)<input name="concepto" maxlength="200"></label></div>
        <div class="cajaError oculto"></div><button class="boton azul">Enviar solicitud</button></form>
      ${adelantos ? `<div>${adelantos}</div>` : ''}</section>
    ${necesitaFirma ? '<button type="button" class="boton" id="salirMi">Salir (otra persona)</button>' : ''}</div>`;
  if (!marco('mi', html)) return;
  mensaje = '';
  const recargar = () => miEspacio(marco);
  const error = (el, e) => { const c = el.querySelector('.cajaError'); c.textContent = e.message; c.classList.remove('oculto'); };
  document.getElementById('salirMi')?.addEventListener('click', () => { quien = null; anio = 0; recargar(); });
  document.getElementById('anioMenos').addEventListener('click', () => { anio = d.year - 1; recargar(); });
  document.getElementById('anioMas').addEventListener('click', () => { anio = d.year + 1; recargar(); });
  document.querySelectorAll('[data-cancelar]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('¿Cancelar esta solicitud de vacaciones?')) return;
    try { await api('rrhh/mis/vacaciones/cancelar', 'POST', { quien: quienEnvio, id: Number(b.dataset.cancelar) }); recargar(); } catch (e) { alert(e.message); }
  }));
  const barra = document.getElementById('eleccion');
  const mostrarBarra = (html2, mala) => { barra.className = `barraEleccion ${mala ? 'mala' : ''}`; barra.innerHTML = html2; };
  document.querySelectorAll('.anio .dia').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.anio .dia.sel').forEach((x) => x.classList.remove('sel'));
    const f = b.dataset.f;
    if (!elegible) { mostrarBarra('Todavía no cumples el año para elegir vacaciones.', true); return; }
    if (d.mias.length) { mostrarBarra('Ya tienes vacaciones elegidas este año. Cancela la solicitud si quieres cambiarlas.', true); return; }
    if (f <= d.hoy) { mostrarBarra('Elige una fecha futura.', true); return; }
    const fin = sumar(f, d.dias - 1);
    if (fin.slice(0, 4) !== String(d.year)) { mostrarBarra('Las vacaciones deben terminar dentro del mismo año.', true); return; }
    if (f < d.elegible_desde) { mostrarBarra(`Podrás tomar vacaciones desde el ${fechaCorta(d.elegible_desde)}.`, true); return; }
    for (let i = 0; i < d.dias; i += 1) {
      const x = sumar(f, i);
      if (bl.has(x)) { mostrarBarra(`Ese periodo incluye el ${fechaCorta(x)} (${h(bl.get(x))}). Elige otras fechas.`, true); return; }
      if (d.ocupados.some((r) => enRango(x, r))) { mostrarBarra(`Ya hay alguien de tu sucursal de vacaciones el ${fechaCorta(x)}. Elige otras fechas.`, true); return; }
    }
    for (let i = 0; i < d.dias; i += 1) document.querySelector(`.anio .dia[data-f="${sumar(f, i)}"]`)?.classList.add('sel');
    mostrarBarra(`<span><b>${rangoTexto(f, fin)}</b> · ${d.dias} días</span><button type="button" class="boton verde" id="confirmarVac">Pedir estas vacaciones</button><div class="cajaError oculto"></div>`);
    document.getElementById('confirmarVac').addEventListener('click', async (ev) => {
      ev.target.disabled = true;
      try {
        await api('rrhh/mis/vacaciones', 'POST', { quien: quienEnvio, desde: f });
        mensaje = '<div class="cajaBien" role="status">Solicitud enviada. Jefatura la va a aprobar.</div>';
        recargar();
      } catch (e) { error(barra, e); ev.target.disabled = false; }
    });
  }));
  const fa = document.getElementById('adelanto');
  fa.addEventListener('submit', async (e) => {
    e.preventDefault();
    fa.querySelector('button').disabled = true;
    try {
      await api('rrhh/mis/adelanto', 'POST', { quien: quienEnvio, monto_centavos: centavosDe(fa.elements.monto.value), concepto: fa.elements.concepto.value });
      mensaje = '<div class="cajaBien" role="status">Solicitud de adelanto enviada. Jefatura te va a responder.</div>';
      recargar();
    } catch (er) { error(fa, er); fa.querySelector('button').disabled = false; }
  });
}

// ---------- Pagos y adelantos (jefatura) ----------
export async function pagosSec(u) {
  const [d, emps] = await Promise.all([api('rrhh/pagos'), u.activos()]);
  const pend = d.pagos.filter((p) => p.estado === 'solicitado');
  const fila = (p) => `<tr><td>${fechaCorta(p.fecha ?? p.pedido)}</td><td><b>${h(p.empleado)}</b></td><td>${TIPO_PAGO[p.tipo]}</td><td class="der">${q(p.monto_centavos)}</td>
    <td><span class="etiqueta ${ETIQUETA[p.estado]}">${p.estado}</span>${p.tipo === 'adelanto' && p.estado === 'pagado' ? (p.descontado ? ' <span class="etiqueta verde">descontado</span>' : ` <button type="button" class="boton" data-d="${p.id}">Marcar descontado</button>`) : ''}</td>
    <td>${h([p.concepto, p.periodo, p.motivo].filter(Boolean).join(' · '))}</td><td>${p.estado === 'pagado' ? `<button type="button" class="boton peligro" data-an="${p.id}">Anular</button>` : ''}</td></tr>`;
  const html = `<div class="fila noImprimir"><button type="button" class="boton verde" id="nuevoPago">${icono('mas')}Registrar pago</button></div><div id="pPago"></div>
    ${pend.length ? `<section class="bloque"><h2>Adelantos solicitados (${pend.length})</h2>${pend.map((p) => `<div class="linea"><span><b>${h(p.empleado)}</b> pide <b>${q(p.monto_centavos)}</b><small>${fechaCorta(p.pedido)}${p.concepto ? ` · ${h(p.concepto)}` : ''}</small></span>
      <span class="fila"><button type="button" class="boton verde" data-pagar="${p.id}">Ya se lo di</button><button type="button" class="boton peligro" data-rech="${p.id}">Rechazar</button></span></div>`).join('')}</section>` : ''}
    <section class="bloque"><h2>Por empleado</h2><div class="tablaScroll"><table style="min-width:460px"><thead><tr><th>Empleado</th><th class="der">Pagado este mes</th><th class="der">Adelantos por descontar</th></tr></thead><tbody>
    ${d.resumen.map((r) => `<tr><td>${h(r.nombre)}</td><td class="der">${q(r.pagado_mes)}</td><td class="der"><b>${q(r.adelantos_por_descontar)}</b></td></tr>`).join('')}</tbody></table></div></section>
    <section class="bloque"><h2>Historial de pagos</h2><div class="tablaScroll"><table><thead><tr><th>Fecha</th><th>Empleado</th><th>Tipo</th><th class="der">Monto</th><th>Estado</th><th>Detalle</th><th></th></tr></thead><tbody>
    ${d.pagos.filter((p) => p.estado !== 'solicitado').map(fila).join('') || '<tr><td colspan="7" class="vacio">Aún no hay pagos registrados.</td></tr>'}</tbody></table></div></section>`;
  return [html, (recargar) => {
    document.getElementById('nuevoPago').addEventListener('click', () => u.abrirPanel('pPago', `<h2>Registrar pago</h2><div class="rejilla">
      <label>Empleado<select name="empleado_id" required>${u.opcionesEmpleados(emps)}</select></label>
      <label>Tipo<select name="tipo">${Object.entries(TIPO_PAGO).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
      <label>Monto (Q)<input name="monto" inputmode="decimal" required></label><label>Fecha<input type="date" name="fecha" value="${new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10)}"></label>
      <label>Periodo (opcional)<input name="periodo" maxlength="40" placeholder="Ej. noviembre, 1ra quincena"></label><label>Detalle (opcional)<input name="concepto" maxlength="200"></label></div>`,
    (f) => api('rrhh/pagos', 'POST', { empleado_id: Number(f.elements.empleado_id.value), tipo: f.elements.tipo.value, monto_centavos: centavosDe(f.elements.monto.value), fecha: f.elements.fecha.value, periodo: f.elements.periodo.value, concepto: f.elements.concepto.value }).then(() => u.bien('Pago registrado.')), recargar));
    const accion = async (ruta, cuerpo, ok) => { try { await api(ruta, 'POST', cuerpo); u.bien(ok); recargar(); } catch (e) { alert(e.message); } };
    document.querySelectorAll('[data-pagar]').forEach((b) => b.addEventListener('click', () => accion(`rrhh/pagos/${b.dataset.pagar}/resolver`, { estado: 'pagado' }, 'Adelanto marcado como entregado.')));
    document.querySelectorAll('[data-rech]').forEach((b) => b.addEventListener('click', () => { const m = prompt('¿Por qué se rechaza? (opcional)') ; if (m !== null) accion(`rrhh/pagos/${b.dataset.rech}/resolver`, { estado: 'rechazado', motivo: m }, 'Solicitud rechazada.'); }));
    document.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => accion(`rrhh/pagos/${b.dataset.d}/descontar`, { descontado: true }, 'Marcado como descontado.')));
    document.querySelectorAll('[data-an]').forEach((b) => b.addEventListener('click', () => { const m = prompt('¿Por qué se anula este pago?'); if (m) accion(`rrhh/pagos/${b.dataset.an}/anular`, { motivo: m }, 'Pago anulado.'); }));
  }];
}

// ---------- Calendario de vacaciones (jefatura) ----------
let anioJefe = 0;
export async function calendarioSec(u) {
  const d = await api(`rrhh/calendario${anioJefe ? `?year=${anioJefe}` : ''}`);
  anioJefe = d.year;
  const bl = new Map(d.bloqueados.map((b) => [b.fecha, b.motivo]));
  const marca = (f) => {
    const v = d.vacaciones.filter((x) => f >= x.desde && f <= x.hasta);
    if (v.length) return ['oc', `Vacaciones: ${v.map((x) => x.empleado).join(', ')}`];
    if (bl.has(f)) return ['bl', bl.get(f)];
    return ['', ''];
  };
  const html = `<div class="fila anioNav"><button type="button" class="boton" id="aMenos">← ${d.year - 1}</button><b style="align-self:center">${d.year}</b><button type="button" class="boton" id="aMas">${d.year + 1} →</button></div>
    ${calendarioHtml(d.year, marca).replace('Ocupado', 'Vacaciones').replace('<span class="dia mia">1</span> Mis vacaciones <span class="dia sel">1</span> Tu elección', '')}
    <section class="bloque"><h2>Vacaciones elegidas</h2>${d.vacaciones.map((v) => `<div class="linea"><span><b>${h(v.empleado)}</b><small>${h(v.sucursal ?? '')} · ${rangoTexto(v.desde, v.hasta)}</small></span><span class="etiqueta ${ETIQUETA[v.estado]}">${v.estado}</span></div>`).join('') || '<p class="vacio">Nadie ha elegido todavía.</p>'}
      <p class="subInfo">Las solicitudes pendientes se aprueban en “Permisos y vacaciones”.</p></section>
    ${d.sin_elegir.length ? `<section class="bloque"><h2>Aún sin elegir</h2>${d.sin_elegir.map((e) => `<div class="linea"><span>${h(e.nombre)}<small>${e.elegible_desde ? (e.elegible_desde <= d.hoy ? 'Ya puede elegir' : `Podrá desde el ${fechaCorta(e.elegible_desde)}`) : 'Sin fecha de ingreso'}${e.ligado ? '' : ' · sin usuario ligado (no podrá entrar a elegir)'}</small></span></div>`).join('')}</section>` : ''}
    <section class="bloque apilado"><h2>Días en que nadie puede salir</h2>
      <p class="subInfo">Ya incluidos: primeros 15 días de enero, todo diciembre, 14 de febrero, 10 de mayo, 17 de junio, feriados y Semana Santa. Puedes agregar otros días.</p>
      <form id="bloq" class="formFila"><label>Fecha<input type="date" name="fecha" required></label><label style="flex:2 1 200px">Motivo<input name="motivo" required maxlength="80"></label><button class="boton azul">Agregar</button></form>
      <div class="cajaError oculto" id="errBloq"></div>
      <div class="tablaScroll"><table style="min-width:420px"><tbody>${d.bloqueados.map((b) => `<tr><td>${fechaCorta(b.fecha)}</td><td>${h(b.motivo)}</td><td><button type="button" class="boton" data-x="${b.fecha}" title="Solo quita los que agregaste tú">Quitar</button></td></tr>`).join('')}</tbody></table></div></section>`;
  return [html, (recargar) => {
    document.getElementById('aMenos').addEventListener('click', () => { anioJefe = d.year - 1; recargar(); });
    document.getElementById('aMas').addEventListener('click', () => { anioJefe = d.year + 1; recargar(); });
    const f = document.getElementById('bloq');
    f.addEventListener('submit', async (e) => { e.preventDefault(); try { await api('rrhh/bloqueados', 'POST', { fecha: f.elements.fecha.value, motivo: f.elements.motivo.value }); u.bien('Día agregado.'); recargar(); } catch (er) { const c = document.getElementById('errBloq'); c.textContent = er.message; c.classList.remove('oculto'); } });
    document.querySelectorAll('[data-x]').forEach((b) => b.addEventListener('click', async () => { try { await api(`rrhh/bloqueados/${b.dataset.x}`, 'DELETE', {}); recargar(); } catch (er) { alert(er.message); } }));
  }];
}
