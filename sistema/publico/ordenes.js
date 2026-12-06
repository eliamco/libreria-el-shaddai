// Pedidos que llegan de la página web: recibirlos, confirmarlos con el cliente, prepararlos y entregarlos.
import { estado, api, h, q, firma, leerFirma, icono, fechaCorta } from './comun.js';

export const ESTADOS = { nuevo: 'Nuevo', confirmado: 'Confirmado', preparando: 'Preparando', enviado: 'Enviado', listo: 'Listo para recoger', entregado: 'Entregado', cancelado: 'Cancelado' };
const PAGO = { contra_entrega: 'Contra entrega', transferencia: 'Transferencia', efectivo_tienda: 'Efectivo en tienda' };
const VISTAS = [['abiertos', 'Abiertos'], ['nuevo', 'Nuevos'], ['entregado', 'Entregados'], ['cancelado', 'Cancelados'], ['avisos', 'Avisos de llegada']];
let vista = 'abiertos';

const chip = (e) => `<span class="chip e-${e}">${ESTADOS[e] ?? h(e)}</span>`;
const fechaHora = (f) => { const [d, t] = String(f).split(' '); return `${fechaCorta(d)} ${t.slice(0, 5)}`; };
const telefonoBonito = (t) => `${t.slice(0, 4)} ${t.slice(4)}`;
const whatsapp = (tel, texto) => `https://wa.me/502${tel}?text=${encodeURIComponent(texto)}`;

export async function ordenes(marco) {
  const cuerpo = vista === 'avisos' ? await avisosLista() : await pedidosLista();
  if (!marco('ordenes', `<div class="pagina">
    <div class="encabezadoPagina"><h1>Pedidos web</h1><p>Lo que piden los clientes desde la página</p></div>
    ${estado.aviso}
    <div class="selector" role="group" aria-label="Ver">${VISTAS.map(([v, t]) => `<button type="button" data-vista="${v}" aria-pressed="${vista === v}">${t}${cuerpo.conteos?.[v] ? ` <b class="conteo">${cuerpo.conteos[v]}</b>` : ''}</button>`).join('')}</div>
    ${cuerpo.html}</div>`)) return;
  estado.aviso = '';
  document.querySelectorAll('[data-vista]').forEach((b) => b.addEventListener('click', () => { vista = b.dataset.vista; ordenes(marco); }));
  document.querySelectorAll('[data-avisado]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try { await api(`avisos/${b.dataset.avisado}/avisado`, 'POST', {}); await ordenes(marco); } catch (e) { alert(e.message); b.disabled = false; }
  }));
}

async function pedidosLista() {
  const d = await api(`pedidos?estado=${vista}`);
  const c = d.conteos;
  const abiertos = ['nuevo', 'confirmado', 'preparando', 'enviado', 'listo'].reduce((s, e) => s + (c[e] ?? 0), 0);
  return {
    conteos: { abiertos, nuevo: c.nuevo ?? 0, avisos: 0 },
    html: d.pedidos.map((p) => `<a class="bloque pedidoWeb" href="#/orden/${p.id}">
      <header><span><b>${h(p.numero)}</b> ${chip(p.estado)}<small>${h(p.nombre)} · ${fechaHora(p.creado)}</small></span><strong>${q(p.subtotal_centavos)}</strong></header>
      <p class="subInfo">${p.unidades} libro${p.unidades === 1 ? '' : 's'} · ${p.entrega === 'domicilio' ? 'Envío a domicilio' : `Recoge en ${h(p.sucursal)}`} · ${PAGO[p.forma_pago]}${p.forma_pago === 'transferencia' ? (p.pago_confirmado ? ' ✓' : ' (sin confirmar)') : ''}</p>
    </a>`).join('') || '<p class="vacio bloque">No hay pedidos aquí.</p>',
  };
}

async function avisosLista() {
  const lista = await api('avisos');
  const hay = lista.filter((a) => a.stock_total > 0).length;
  return {
    conteos: { avisos: hay },
    html: `<p class="subInfo">Personas que pidieron que les avisen cuando llegue un libro agotado. Los que ya tienen existencias aparecen primero.</p>
    ${lista.map((a) => `<article class="bloque venta">
      <header><span><b><a href="#/producto/${a.producto_id}">${h(a.titulo)}</a></b><small>${h(a.nombre || 'Sin nombre')} · ${telefonoBonito(a.telefono)} · ${fechaHora(a.creado)}</small></span>
        <strong class="${a.stock_total ? 'suma' : 'cero'}">${a.stock_total ? `${a.stock_total} en existencia` : 'Agotado'}</strong></header>
      <div class="fila"><a class="boton verde" target="_blank" rel="noopener" href="${whatsapp(a.telefono, `Hola${a.nombre ? ` ${a.nombre}` : ''}, te escribimos de la Librería Cristiana El Shaddai. Ya llegó "${a.titulo}" que nos pediste. ¿Te lo apartamos?`)}">Avisar por WhatsApp</a>
        <button type="button" class="boton" data-avisado="${a.id}">Ya avisé</button></div></article>`).join('') || '<p class="vacio bloque">Nadie está esperando un libro.</p>'}`,
  };
}

export async function orden(marco, id) {
  const { yo } = estado;
  const { pedido: p, items, eventos, flujo } = await api(`pedidos/${id}`);
  const cerrado = ['entregado', 'cancelado'].includes(p.estado);
  const siguiente = cerrado ? null : flujo[flujo.indexOf(p.estado) + 1];
  const sucursalStock = p.entrega === 'recoger' ? p.sucursal_id : null;
  const faltan = items.filter((i) => (sucursalStock ? i[`stock_${sucursalStock}`] : i.stock_1 + i.stock_2) < i.cantidad);
  const dondeRecoge = p.entrega === 'domicilio' ? `${h(p.direccion)}, ${h(p.municipio)}, ${h(p.departamento)}` : `Recoge en ${h(p.sucursal)}`;
  const mensaje = `Hola ${p.nombre}, te escribimos de la Librería Cristiana El Shaddai por tu pedido ${p.numero} (${q(p.subtotal_centavos)}).`;
  if (!marco('ordenes', `<div class="pagina estrecha">
    <a class="volverChip" href="#/ordenes">← Pedidos web</a>
    <div class="encabezadoPagina"><h1>${h(p.numero)}</h1><p>${chip(p.estado)} Pedido el ${fechaHora(p.creado)}</p></div>
    ${estado.aviso}
    <section class="bloque apilado"><h2>Cliente</h2>
      <div class="linea"><span><b>${h(p.nombre)}</b><small>Tel. ${telefonoBonito(p.telefono)}${p.nit ? ` · NIT ${h(p.nit)}` : ''}</small></span></div>
      <div class="fila"><a class="boton verde" target="_blank" rel="noopener" href="${whatsapp(p.telefono, mensaje)}">${icono('recibo')}WhatsApp</a><a class="boton" href="tel:+502${p.telefono}">Llamar</a></div>
      <div class="linea"><span><b>${p.entrega === 'domicilio' ? 'Envío a domicilio' : 'Recoger en tienda'}</b><small>${dondeRecoge}</small></span></div>
      ${p.nota ? `<p class="cajaAviso"><b>Nota del cliente:</b> ${h(p.nota)}</p>` : ''}
      ${p.guia ? `<div class="linea"><span><b>Guía ${h(p.guia)}</b>${p.enlace_rastreo ? `<small><a href="${h(p.enlace_rastreo)}" target="_blank" rel="noopener">Ver rastreo</a></small>` : ''}</span></div>` : ''}</section>
    <section class="bloque apilado"><h2>Libros</h2>
      ${items.map((i) => `<div class="linea"><span>${i.cantidad} × <a href="#/producto/${i.producto_id}">${h(i.titulo)}</a><small class="${(sucursalStock ? i[`stock_${sucursalStock}`] : i.stock_1 + i.stock_2) < i.cantidad ? 'cero' : ''}">Hay ${i.stock_1} en Centro Comercial · ${i.stock_2} en 20 OC</small></span><span class="importe">${q(i.precio_centavos * i.cantidad)}</span></div>`).join('')}
      <div class="total"><span>Total</span><strong>${q(p.subtotal_centavos)}</strong></div>
      ${faltan.length && !cerrado ? `<p class="cajaError">Falta inventario de: ${faltan.map((i) => h(i.titulo)).join(', ')}. Revisa antes de confirmar.</p>` : ''}</section>
    <section class="bloque apilado"><h2>Pago</h2>
      <div class="linea"><span><b>${PAGO[p.forma_pago]}</b><small>${p.forma_pago === 'transferencia' ? (p.pago_confirmado ? 'Transferencia confirmada' : 'Falta confirmar que llegó la transferencia') : p.forma_pago === 'contra_entrega' ? 'Se cobra al entregar' : 'Se cobra al recoger'}</small></span></div>
      ${p.forma_pago === 'transferencia' && !cerrado ? `<button type="button" class="boton ${p.pago_confirmado ? '' : 'azul'}" id="pagoBoton">${p.pago_confirmado ? 'Quitar confirmación' : 'Ya llegó la transferencia'}</button>` : ''}</section>
    ${cerrado ? '' : `<form class="bloque apilado" id="avanzar"><h2>Siguiente paso</h2>
      ${siguiente === 'enviado' ? '<label>Número de guía (opcional)<input name="guia" maxlength="60"></label><label>Enlace para rastrear (opcional)<input name="enlace" type="url" placeholder="https://" maxlength="300"></label>' : ''}
      ${siguiente === 'entregado' ? `<p class="subInfo">Al entregar se registra la venta y bajan las existencias${p.entrega === 'domicilio' ? ' del Centro Comercial' : ` de ${h(p.sucursal)}`}.</p>${firma()}` : ''}
      <label>Nota (opcional)<input name="nota" maxlength="300"></label>
      <div class="cajaError oculto" id="errorAvanzar"></div>
      <button class="boton verde grande ancho">${{ confirmado: 'Confirmar pedido', preparando: 'Empezar a preparar', enviado: 'Marcar como enviado', listo: 'Listo para recoger', entregado: 'Marcar como entregado' }[siguiente]}</button>
      <button type="button" class="boton peligro" id="cancelarPedido">Cancelar pedido</button></form>`}
    <section class="bloque"><h2>Historial</h2>${eventos.map((e) => `<div class="linea"><span><b>${ESTADOS[e.estado] ?? h(e.estado)}</b><small>${fechaHora(e.fecha)}${e.quien ? ` · ${h(e.quien)}` : ''}${e.nota ? ` · ${h(e.nota)}` : ''}</small></span></div>`).join('')}</section>
  </div>`)) return;
  estado.aviso = '';
  const recargar = async (aviso) => { if (aviso) estado.aviso = `<div class="cajaBien" role="status">${aviso}</div>`; await orden(marco, id); window.scrollTo(0, 0); };
  document.getElementById('pagoBoton')?.addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try { await api(`pedidos/${id}/pago`, 'POST', { confirmado: !p.pago_confirmado }); await recargar(); } catch (error) { alert(error.message); e.currentTarget.disabled = false; }
  });
  const form = document.getElementById('avanzar');
  if (!form) return;
  const error = (m) => { const c = document.getElementById('errorAvanzar'); c.textContent = m; c.classList.remove('oculto'); };
  const enviar = async (datos, boton, aviso) => {
    boton.disabled = true;
    try { await api(`pedidos/${id}/estado`, 'POST', datos); await recargar(aviso); } catch (e) { error(e.message); boton.disabled = false; }
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    enviar({ estado: siguiente, nota: form.elements.nota.value, guia: form.elements.guia?.value, enlace: form.elements.enlace?.value, quien: leerFirma(form) },
      form.querySelector('button.verde'), siguiente === 'entregado' ? 'Pedido entregado. La venta quedó registrada.' : `Pedido: ${ESTADOS[siguiente].toLowerCase()}.`);
  });
  document.getElementById('cancelarPedido').addEventListener('click', (e) => {
    const nota = prompt('¿Por qué se cancela el pedido?');
    if (nota === null) return;
    if (nota.trim().length < 3) { error('Escribe por qué se cancela'); return; }
    enviar({ estado: 'cancelado', nota }, e.currentTarget, 'Pedido cancelado.');
  });
}
