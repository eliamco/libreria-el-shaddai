import { montar, catalogo, porId, esc, q, foto, leerCarrito, guardarCarrito, pedirJson, aviso, iconoLibro, $, $$ } from './sitio.js';
montar();
const app = $('#app');
app.innerHTML = '<div style="padding:80px 48px;text-align:center;color:#5d6b78">Cargando tu carrito…</div>';
let libros; try { libros = await catalogo(); } catch { app.innerHTML = '<div style="padding:80px 48px;text-align:center;color:#8c1d1d">No pudimos cargar tu carrito. Intenta de nuevo en un momento.</div>'; throw 0; }

const SUCS = [{ id: 1, nombre: 'Centro Comercial', dir: 'Centro Comercial Internacional (antiguo Paiz), Local 49, Coatepeque', k: 's1' }, { id: 2, nombre: '20 OC', dir: 'Avenida 20 de Octubre y 5a. Calle, Coatepeque', k: 's2' }];
const PAGOS = { domicilio: [['contra_entrega', 'Contra entrega', 'Pagás en efectivo al recibir.'], ['transferencia', 'Transferencia', 'Se confirma al enviar el comprobante.']], recoger: [['efectivo_tienda', 'Efectivo en tienda', 'Al recoger tu pedido.'], ['transferencia', 'Transferencia', 'Se confirma al enviar el comprobante.']] };
let f = { entrega: 'domicilio', sucursal: 0, pago: 'contra_entrega' };
const datos = (() => { try { return JSON.parse(localStorage.getItem('shaddai_datos') || '{}'); } catch { return {}; } })();
let clave = sessionStorage.getItem('shaddai_clave') || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
sessionStorage.setItem('shaddai_clave', clave);
let quitados = [];

function lineas() {
  // ajusta el carrito a lo que realmente hay
  const out = []; let carro = leerCarrito(), cambio = false;
  for (const i of carro) {
    const l = porId(libros, i.id);
    if (!l || l.stock <= 0 || l.precio == null) { quitados.push(l?.titulo || 'Un libro'); cambio = true; continue; }
    const n = Math.min(i.n, l.stock, 99); if (n !== i.n) cambio = true;
    out.push({ l, n });
  }
  if (cambio) guardarCarrito(out.map(({ l, n }) => ({ id: l.id, n })));
  return out;
}
const sub = (ls) => ls.reduce((s, { l, n }) => s + l.precio * n, 0);
const radio = (act, dis) => `border:${act ? '2px solid #31495f' : '1px solid #d6dee5'};background:${act ? '#f1f6fa' : '#fff'};border-radius:14px;padding:${act ? '15px' : '16px'};display:flex;gap:12px;align-items:flex-start;cursor:${dis ? 'not-allowed' : 'pointer'};${dis ? 'opacity:.55;' : ''}flex:1 1 220px;min-width:0`;
const punto = (act) => `<span style="flex:none;width:18px;height:18px;border-radius:50%;border:2px solid ${act ? '#31495f' : '#b8c4cf'};margin-top:2px;display:flex;align-items:center;justify-content:center"><span style="width:8px;height:8px;border-radius:50%;background:${act ? '#31495f' : 'transparent'}"></span></span>`;
const paso = (n, t) => `<div style="display:flex;align-items:center;gap:12px;margin:0 0 18px"><span style="width:32px;height:32px;border-radius:10px;background:#243444;color:#fff;font-weight:700;font-size:14px;display:flex;align-items:center;justify-content:center">${n}</span><h2 style="margin:0;font-size:20px;color:#13202c">${t}</h2></div>`;
const lbl = (t) => `<label style="display:block;font-size:13px;font-weight:600;color:#3d4a57;margin-bottom:6px">${t}</label>`;

function pintar() {
  const ls = lineas();
  if (!ls.length) {
    document.body.classList.remove('conCompra'); $('#barraCompra')?.remove();
    app.innerHTML = `<section class="pad" style="padding:80px 48px;text-align:center;background:#f6f8fa"><h1 style="font-family:'Cormorant Garamond',serif;font-size:46px;margin:0 0 10px;color:#13202c">Tu carrito está vacío</h1>${quitados.length ? `<p style="color:#8a4b00">Quitamos de tu carrito lo que ya no está disponible: ${quitados.map(esc).join(', ')}.</p>` : '<p style="color:#5d6b78">Agrega libros desde el catálogo para armar tu pedido.</p>'}<a class="btn" href="catalogo.html" style="background:#243444;color:#fff">Ver el catálogo</a></section>`;
    return;
  }
  const sucOk = (s) => ls.every(({ l, n }) => l[s.k] >= n);
  const algunaSuc = SUCS.some(sucOk);
  if (f.entrega === 'recoger' && (!algunaSuc)) f.entrega = 'domicilio';
  if (f.entrega === 'recoger' && !sucOk(SUCS.find((s) => s.id === f.sucursal) || { k: 's1', id: 0 })) f.sucursal = (SUCS.find(sucOk) || {}).id || 0;
  if (!PAGOS[f.entrega].some(([v]) => v === f.pago)) f.pago = PAGOS[f.entrega][0][0];
  const total = sub(ls), cuenta = ls.reduce((s, { n }) => s + n, 0);
  const val = (id) => esc($('#' + id)?.value ?? datos[id] ?? '');
  const guardado = Object.fromEntries(['nombre', 'telefono', 'nit', 'dir', 'muni', 'depto', 'nota'].map((k) => [k, val(k) || '']));
  if (!guardado.depto) guardado.depto = 'Quetzaltenango';
  if (!guardado.muni && f.entrega === 'domicilio') guardado.muni = 'Coatepeque';
  app.innerHTML = `<section class="pad" style="background:#fff;border-bottom:1px solid #e8edf2;padding:36px 48px 28px"><div style="font-size:13px;color:#5d6b78;margin-bottom:10px"><a href="index.html">Inicio</a>  /  Carrito</div><h1 class="h2" style="margin:0;font-family:'Cormorant Garamond',serif;font-size:54px;font-weight:600;color:#13202c;line-height:1">Tu carrito</h1></section>
<section class="pad car-lay" style="background:#f6f8fa;padding:36px 48px 80px;display:flex;flex-wrap:wrap;gap:32px;align-items:flex-start">
<div style="flex:1 1 560px;min-width:0;display:flex;flex-direction:column;gap:22px">
${quitados.length ? aviso('Quitamos de tu carrito lo que ya no está disponible: ' + quitados.join(', ') + '.', 'err') : ''}
<div style="background:#fff;border:1px solid #e3e9ef;border-radius:20px;padding:8px 28px">${ls.map(({ l, n }) => `<div class="it" style="display:flex;gap:18px;padding:20px 0;border-bottom:1px solid #e8edf2;align-items:center"><a href="libro.html?id=${l.id}" style="flex:none;width:88px;height:110px;border-radius:10px;background:#e6ecf1;display:flex;align-items:center;justify-content:center;overflow:hidden">${l.fotos?.[0] ? `<img src="${esc(foto(l.fotos[0], 300))}" alt="" style="width:100%;height:100%;object-fit:contain">` : iconoLibro}</a>
<div class="info"><span style="font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#5d6b78;font-weight:600">${esc(l.categoria)}</span><b class="t" style="font-size:16px;line-height:1.35;color:#13202c">${esc(l.titulo)}</b>
<div class="fila"><div class="qty" style="display:flex;align-items:center;border:1px solid #d6dee5;border-radius:10px;min-height:38px"><button data-m="${l.id}" aria-label="Menos">−</button><b style="width:28px;text-align:center;font-size:14px">${n}</b><button data-p="${l.id}" aria-label="Más"${n >= Math.min(l.stock, 99) ? ' disabled style="opacity:.35"' : ''}>+</button></div><button data-x="${l.id}" style="background:none;border:0;font-size:13px;color:#7a8794;text-decoration:underline;cursor:pointer;font-family:inherit">Quitar</button><span class="precio">${q(l.precio * n)}</span></div>${n >= l.stock ? `<span style="font-size:12px;color:#8a4b00">Máximo disponible: ${l.stock}</span>` : ''}</div></div>`).join('')}<div style="padding:16px 0;font-size:14px"><a href="catalogo.html" style="color:#2b6d46;font-weight:700">← Seguir comprando</a></div></div>
<div style="background:#fff;border:1px solid #e3e9ef;border-radius:20px;padding:28px">${paso(1, 'Tus datos')}<div style="display:flex;flex-wrap:wrap;gap:16px">
<div style="flex:1 1 240px;min-width:0">${lbl('Nombre completo')}<input id="nombre" class="campo" placeholder="Nombre y apellido" autocomplete="name" value="${guardado.nombre || esc(datos.nombre || '')}"></div>
<div style="flex:1 1 240px;min-width:0">${lbl('Teléfono (WhatsApp)')}<input id="telefono" class="campo" placeholder="Número de contacto" inputmode="tel" autocomplete="tel" value="${guardado.telefono || esc(datos.telefono || '')}"></div>
<div style="flex:1 1 240px;min-width:0">${lbl('NIT para factura (opcional)')}<input id="nit" class="campo" placeholder="C/F o tu NIT" value="${guardado.nit || esc(datos.nit || '')}"></div></div></div>
<div style="background:#fff;border:1px solid #e3e9ef;border-radius:20px;padding:28px">${paso(2, 'Entrega')}<div style="display:flex;flex-wrap:wrap;gap:14px;margin-bottom:22px">
<div data-e="domicilio" style="${radio(f.entrega === 'domicilio')}">${punto(f.entrega === 'domicilio')}<div><b style="display:block;font-size:15px;color:#13202c">Envío a domicilio</b><span style="font-size:13px;color:#5d6b78;line-height:1.5">Costo y tiempo se confirman por WhatsApp.</span></div></div>
<div data-e="recoger" style="${radio(f.entrega === 'recoger', !algunaSuc)}">${punto(f.entrega === 'recoger')}<div><b style="display:block;font-size:15px;color:#13202c">Recoger en tienda</b><span style="font-size:13px;color:#5d6b78;line-height:1.5">${algunaSuc ? 'Sin costo de envío.' : 'Ninguna sucursal tiene todos tus libros.'}</span></div></div></div>
${f.entrega === 'domicilio' ? `<div style="display:flex;flex-wrap:wrap;gap:16px"><div style="flex:1 1 100%">${lbl('Dirección completa')}<input id="dir" class="campo" placeholder="Colonia, calle, número de casa, referencias" autocomplete="street-address" value="${guardado.dir}"></div><div style="flex:1 1 240px">${lbl('Municipio')}<input id="muni" class="campo" value="${guardado.muni}"></div><div style="flex:1 1 240px">${lbl('Departamento')}<input id="depto" class="campo" value="${guardado.depto}"></div></div>`
  : `<b style="display:block;font-size:13px;font-weight:600;color:#3d4a57;margin-bottom:10px">Sucursal de recogida</b><div style="display:flex;flex-wrap:wrap;gap:14px">${SUCS.map((s) => { const ok = sucOk(s), act = f.sucursal === s.id; return `<div ${ok ? `data-s="${s.id}"` : ''} style="${radio(act, !ok)};flex-basis:260px">${punto(act)}<div style="flex:1;min-width:0"><b style="display:block;font-size:15px;color:#13202c">${s.nombre}</b><span style="display:block;font-size:13px;color:#5d6b78;line-height:1.5;margin-bottom:8px">${s.dir}</span><span style="font-size:12px;font-weight:600;color:${ok ? '#2b6d46' : '#8a4b00'};background:${ok ? '#eaf4ee' : '#fff1dc'};padding:4px 10px;border-radius:999px">${ok ? 'Todos los libros disponibles' : 'No tiene todos tus libros'}</span></div></div>`; }).join('')}</div>`}</div>
<div style="background:#fff;border:1px solid #e3e9ef;border-radius:20px;padding:28px">${paso(3, 'Forma de pago')}<div style="display:flex;flex-wrap:wrap;gap:14px">${PAGOS[f.entrega].map(([v, t, d]) => `<div data-pg="${v}" style="${radio(f.pago === v)}">${punto(f.pago === v)}<div><b style="display:block;font-size:15px;color:#13202c">${t}</b><span style="font-size:13px;color:#5d6b78;line-height:1.5">${d}</span></div></div>`).join('')}</div></div>
<div style="background:#fff;border:1px solid #e3e9ef;border-radius:20px;padding:28px">${paso(4, 'Notas')}${lbl('Comentarios sobre tu pedido (opcional)')}<textarea id="nota" class="campo" maxlength="300" placeholder="Escribí aquí…">${guardado.nota}</textarea></div></div>
<aside class="car-res" style="flex:0 0 380px;position:sticky;top:96px;background:#fff;border:1px solid #e3e9ef;border-radius:20px;padding:28px;display:flex;flex-direction:column;gap:14px"><h2 style="margin:0 0 4px;font-size:20px;color:#13202c">Resumen del pedido</h2>
<div style="display:flex;justify-content:space-between;font-size:15px;color:#3d4a57"><span>Subtotal (${cuenta} ${cuenta === 1 ? 'libro' : 'libros'})</span><b>${q(total)}</b></div>
<div style="display:flex;justify-content:space-between;font-size:15px;color:#3d4a57"><span>Envío</span><span style="color:#5d6b78">${f.entrega === 'recoger' ? 'Sin costo' : 'Se confirma por WhatsApp'}</span></div>
<div style="display:flex;justify-content:space-between;align-items:baseline;border-top:1px solid #e8edf2;padding-top:16px;margin-top:4px"><b style="font-size:16px;color:#13202c">Total</b><b style="font-size:28px;color:#13202c">${q(total)}</b></div>
<input id="web" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px">
<div id="err"></div><button id="enviar" class="btn" style="background:#2b6d46;color:#fff;min-height:54px;margin-top:6px">Confirmar pedido</button>
<p style="margin:0;font-size:13px;line-height:1.6;color:#5d6b78">No se cobra nada en línea. Revisamos disponibilidad y te confirmamos por WhatsApp antes de despachar.</p>
<div style="border-top:1px solid #e8edf2;padding-top:14px;font-size:13px;color:#5d6b78;line-height:1.6">Cambios en 8 días con comprobante. <a href="info.html#cambios" style="color:#2b6d46;font-weight:700">Ver política</a></div></aside></section>`;
  document.body.classList.add('conCompra');
  $('#barraCompra')?.remove();
  const bc = document.createElement('div'); bc.id = 'barraCompra';
  bc.innerHTML = `<div class="p"><b>${q(total)}</b><span>${cuenta} ${cuenta === 1 ? 'libro' : 'libros'}</span></div><button class="btn" id="enviarM" style="background:#2b6d46;color:#fff">Confirmar pedido</button>`;
  document.body.appendChild(bc);
  $('#enviarM').onclick = () => $('#enviar').click();
  conectar(ls, total);
}
function conectar(ls, total) {
  const cambiar = (id, d) => { const c = leerCarrito(); const x = c.find((i) => i.id === id); if (!x) return; x.n += d; guardarCarrito(c.filter((i) => i.n > 0)); pintar(); };
  app.onclick = (e) => {
    const t = e.target.closest('[data-m],[data-p],[data-x],[data-e],[data-s],[data-pg]'); if (!t || t.disabled) return;
    const d = t.dataset;
    if (d.m) return cambiar(+d.m, -1); if (d.p) return cambiar(+d.p, 1);
    if (d.x) { guardarCarrito(leerCarrito().filter((i) => i.id !== +d.x)); return pintar(); }
    if (d.e) { if (d.e === 'recoger' && !SUCS.some((s) => ls.every(({ l, n }) => l[s.k] >= n))) return; f.entrega = d.e; return pintar(); }
    if (d.s) { f.sucursal = +d.s; return pintar(); }
    if (d.pg) { f.pago = d.pg; return pintar(); }
  };
  new MutationObserver(() => $('#err').firstChild && $('#err').scrollIntoView({ block: 'center', behavior: 'smooth' })).observe($('#err'), { childList: true });
  $('#enviar').onclick = async () => {
    const v = (id) => ($('#' + id)?.value ?? '').trim(); const err = $('#err'); err.innerHTML = '';
    if (v('nombre').length < 3) return (err.innerHTML = aviso('Escribe tu nombre completo'));
    if (!/^(\+?502)?[\s-]?\d{4}[\s-]?\d{4}$/.test(v('telefono'))) return (err.innerHTML = aviso('Revisa tu teléfono: son 8 números'));
    if (f.entrega === 'domicilio' && (v('dir').length < 6 || v('muni').length < 2 || v('depto').length < 2)) return (err.innerHTML = aviso('Completa la dirección, el municipio y el departamento'));
    if (f.entrega === 'recoger' && !f.sucursal) return (err.innerHTML = aviso('Elige la sucursal donde vas a recoger'));
    const b = $('#enviar'); b.disabled = true; b.textContent = 'Enviando…';
    const cuerpo = { clave, entrega: f.entrega, forma_pago: f.pago, nombre: v('nombre'), telefono: v('telefono'), nit: v('nit'), nota: v('nota'), web: v('web'), total_esperado: total, items: ls.map(({ l, n }) => ({ id: l.id, cantidad: n })),
      ...(f.entrega === 'domicilio' ? { direccion: v('dir'), municipio: v('muni'), departamento: v('depto') } : { sucursal_id: f.sucursal }) };
    try {
      const r = await pedirJson('/api/publico/pedidos', cuerpo);
      try {
        localStorage.setItem('shaddai_datos', JSON.stringify({ nombre: v('nombre'), telefono: v('telefono'), nit: v('nit') }));
        sessionStorage.setItem('shaddai_ultimo', JSON.stringify({ numero: r.numero, total: r.total_centavos, entrega: f.entrega, pago: f.pago, telefono: v('telefono'), sucursal: f.entrega === 'recoger' ? SUCS.find((s) => s.id === f.sucursal)?.nombre : null, direccion: f.entrega === 'domicilio' ? `${v('dir')}, ${v('muni')}, ${v('depto')}` : null, items: ls.map(({ l, n }) => ({ titulo: l.titulo, n, precio: l.precio })) }));
        sessionStorage.removeItem('shaddai_clave');
      } catch {}
      guardarCarrito([]);
      location.href = `pedido.html?numero=${encodeURIComponent(r.numero)}`;
    } catch (e2) { err.innerHTML = aviso(e2.message); b.disabled = false; b.textContent = 'Confirmar pedido'; }
  };
}
pintar();
