import { montar, esc, q, API, $, aviso } from './tienda.js';
montar();
const p = new URLSearchParams(location.search);
const ETQ = { nuevo: 'Pedido recibido', confirmado: 'Confirmado por WhatsApp', preparando: 'Preparando tu pedido', enviado: 'Enviado', listo: 'Listo para recoger', entregado: 'Entregado' };
const PAGO = { contra_entrega: 'Contra entrega', transferencia: 'Transferencia', efectivo_tienda: 'Efectivo en tienda' };
const fecha = (s) => { if (!s) return ''; const d = new Date(s.replace(' ', 'T') + 'Z'); const m = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']; const t = new Date(d.getTime()); return `${t.getUTCDate()} ${m[t.getUTCMonth()]}, ${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`; };
$('#app').innerHTML = `<section class="pad" style="background:#243444;color:#fff;padding:48px 48px 44px"><div style="font-size:13px;color:#b9c7d4;margin-bottom:12px"><a href="index.html">Inicio</a>  /  Seguimiento de pedido</div><h1 class="h2" style="margin:0 0 12px;font-family:'Cormorant Garamond',serif;font-size:54px;font-weight:600;line-height:1">Seguimiento de pedido</h1><p style="margin:0 0 24px;color:#d5dee6;font-size:17px;max-width:560px;line-height:1.6">Ingresa tu número de pedido y tu teléfono para ver en qué etapa va.</p>
<form id="f" style="display:flex;flex-wrap:wrap;gap:12px;max-width:760px"><input id="num" class="campo" style="flex:1 1 220px;min-height:52px" placeholder="Número de pedido (SH-000123)" value="${esc(p.get('numero') || '')}" autocapitalize="characters"><input id="tel" class="campo" style="flex:1 1 220px;min-height:52px" placeholder="Teléfono" inputmode="tel" value="${esc(p.get('telefono') || '')}"><button class="btn" style="background:#d97706;color:#1f2933;min-height:52px">Consultar</button></form></section>
<section id="res" class="pad car-lay" style="background:#f6f8fa;padding:40px 48px 80px;display:none;flex-wrap:wrap;gap:28px;align-items:flex-start"></section>`;
function pintar(d) {
  const ev = Object.fromEntries(d.eventos.map((e) => [e.estado, e.fecha]));
  const cancelado = d.estado === 'cancelado';
  const idx = d.flujo.indexOf(d.estado);
  const pasos = d.flujo.map((e, i) => ({ e, hecho: !cancelado && i < idx || d.estado === 'entregado' && i <= idx, actual: !cancelado && i === idx && d.estado !== 'entregado' }));
  const tl = pasos.map((s, i) => `<div style="position:relative;display:flex;gap:16px;padding-bottom:${i === pasos.length - 1 ? 0 : 26}px"><span style="position:relative;flex:none;width:24px;height:24px;border-radius:50%;background:${s.hecho ? '#2b6d46' : s.actual ? '#d97706' : '#e1e8ee'};z-index:1"></span>${i < pasos.length - 1 ? `<span style="position:absolute;left:11px;top:26px;bottom:-6px;width:2px;background:${s.hecho ? '#2b6d46' : '#e1e8ee'}"></span>` : ''}<div style="flex:1;min-width:0"><b style="display:block;font-size:16px;color:${s.hecho || s.actual ? '#13202c' : '#8a97a3'}">${ETQ[s.e]}</b><span style="font-size:13px;color:#5d6b78">${ev[s.e] ? fecha(ev[s.e]) : s.actual ? 'En curso' : 'Pendiente'}</span>${s.e === 'enviado' && d.guia ? `<div style="font-size:14px;color:#3d4a57;margin-top:6px">Guía: <b>${esc(d.guia)}</b>${d.enlace_rastreo && /^https?:\/\//.test(d.enlace_rastreo) ? ` · <a href="${esc(d.enlace_rastreo)}" target="_blank" rel="noopener" style="color:#2b6d46;font-weight:700">Rastrear envío</a>` : ''}</div>` : ''}</div></div>`).join('');
  const badge = cancelado ? ['Cancelado', '#8c1d1d', '#fdf0f0'] : d.estado === 'entregado' ? ['Entregado', '#2b6d46', '#eaf4ee'] : ['Estado: ' + ETQ[d.estado], '#8a4b00', '#fff1dc'];
  const r = $('#res'); r.style.display = 'flex';
  r.innerHTML = `<div style="flex:1 1 560px;min-width:0;background:#fff;border:1px solid #e3e9ef;border-radius:20px;padding:30px"><div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:26px"><div><span style="font-size:13px;color:#5d6b78">Pedido</span><b style="display:block;font-size:24px;color:#13202c">${esc(d.numero)}</b></div><span style="font-size:13px;font-weight:700;color:${badge[1]};background:${badge[2]};padding:8px 16px;border-radius:999px">${badge[0]}</span></div>
${cancelado ? '<div class="err" style="margin-bottom:6px">Este pedido fue cancelado. Si tienes dudas, escríbenos por WhatsApp al 3099-6688.</div>' : tl}</div>
<aside class="car-res" style="flex:0 0 380px;background:#fff;border:1px solid #e3e9ef;border-radius:20px;padding:28px;display:flex;flex-direction:column;gap:12px"><h2 style="margin:0 0 4px;font-size:20px;color:#13202c">Detalle</h2>
${d.items.map((i) => `<div style="display:flex;justify-content:space-between;gap:12px;font-size:14px;color:#3d4a57"><span>${esc(i.titulo)} × ${i.cantidad}</span><b>${q(i.precio_centavos * i.cantidad)}</b></div>`).join('')}
<div style="display:flex;justify-content:space-between;border-top:1px solid #e8edf2;padding-top:12px"><b>Subtotal</b><b>${q(d.subtotal_centavos)}</b></div>
<div style="font-size:13px;color:#5d6b78;line-height:1.7">${d.entrega === 'recoger' ? `Recoges en: <b>${esc(d.sucursal || '')}</b>` : `Envío a: <b>${esc([d.direccion, d.municipio, d.departamento].filter(Boolean).join(', '))}</b>`}<br>Pago: <b>${PAGO[d.forma_pago] || ''}</b>${d.forma_pago === 'transferencia' ? (d.pago_confirmado ? ' · confirmado' : ' · pendiente de comprobante') : ''}</div></aside>`;
}
async function consultar() {
  const num = $('#num').value.trim(), tel = $('#tel').value.trim(); const r = $('#res');
  if (!num || !tel) { r.style.display = 'flex'; r.innerHTML = `<div style="flex:1">${aviso('Escribe el número de pedido y el teléfono con que lo hiciste')}</div>`; return; }
  r.style.display = 'flex'; r.innerHTML = '<div style="flex:1;text-align:center;color:#5d6b78;padding:30px">Buscando tu pedido…</div>';
  try {
    const x = await fetch(`${API}/api/publico/pedidos/consulta?numero=${encodeURIComponent(num)}&telefono=${encodeURIComponent(tel)}`);
    const d = await x.json().catch(() => ({}));
    if (!x.ok) throw new Error(d.error || 'No pudimos consultar tu pedido');
    pintar(d);
  } catch (e) { r.innerHTML = `<div style="flex:1">${aviso(e.message === 'Failed to fetch' ? 'No hay conexión. Intenta otra vez' : e.message)}</div>`; }
}
$('#f').onsubmit = (e) => { e.preventDefault(); consultar(); };
if (p.get('numero') && p.get('telefono')) consultar();
