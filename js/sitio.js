import { top, cabecera, pie, wa, nosotros } from './plantillas.js';
export { nosotros };

export const API = ['localhost', '127.0.0.1'].includes(location.hostname) ? `http://${location.hostname}:8787` : 'https://elshaddai-panel.shaddailib.workers.dev';
export const WA = '50230996688';

export const q = (c) => 'Q ' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const sinAcentos = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function foto(u, ancho = 600) {
  if (!u) return '';
  return u.includes('drive.google.com/thumbnail') ? u.replace(/&sz=[^&]*/, '') + `&sz=w${ancho}` : u;
}
const ICONO = '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#8da0b1" stroke-width="1.4" aria-hidden="true"><path d="M3 5.5C5 4.5 8 4.5 12 6.5c4-2 7-2 9-1V19c-2-1-5-1-9 1-4-2-7-2-9-1z"></path><path d="M12 6.5V20"></path></svg>';
export const iconoLibro = ICONO;

// ---------- catálogo ----------
let _cat;
export async function catalogo() {
  if (_cat) return _cat;
  try {
    const c = JSON.parse(sessionStorage.getItem('shaddai_cat') || 'null');
    if (c && Date.now() - c.t < 60000) return (_cat = c.libros);
  } catch {}
  const r = await fetch(`${API}/api/publico/catalogo.json`);
  if (!r.ok) throw new Error('catalogo');
  const libros = await r.json();
  try { sessionStorage.setItem('shaddai_cat', JSON.stringify({ t: Date.now(), libros })); } catch {}
  return (_cat = libros);
}
export const porId = (libros, id) => libros.find((l) => l.id === Number(id));

// ---------- carrito ----------
export const leerCarrito = () => { try { const c = JSON.parse(localStorage.getItem('shaddai_carrito') || '[]'); return Array.isArray(c) ? c.filter((x) => x && x.id && x.n > 0) : []; } catch { return []; } };
export function guardarCarrito(c) { try { localStorage.setItem('shaddai_carrito', JSON.stringify(c)); } catch {} pintarContador(); }
export function agregar(id, n = 1, tope = 99) {
  const c = leerCarrito(); const x = c.find((i) => i.id === id);
  if (x) x.n = Math.min(tope, x.n + n); else c.push({ id, n: Math.min(tope, n) });
  guardarCarrito(c);
}
export function pintarContador() {
  const n = leerCarrito().reduce((s, i) => s + i.n, 0);
  for (const e of $$('#carritoN,#carritoN2')) { e.textContent = n; e.style.display = n ? '' : 'none'; }
}

// ---------- tarjeta de libro ----------
export function tarjeta(l, alto = 230) {
  const agot = l.stock <= 0;
  return `<a href="libro.html?id=${l.id}" class="card${agot ? ' agotada' : ''}" style="background:#fff;border:1px solid #e8edf2;border-radius:16px;overflow:hidden;display:flex;flex-direction:column;position:relative">
<div class="portada" style="aspect-ratio:3/4;background:#eef2f6;display:flex;align-items:center;justify-content:center;overflow:hidden;padding:8px;box-sizing:border-box">${l.fotos?.[0] ? `<img src="${esc(foto(l.fotos[0], 400))}" alt="${esc(l.titulo)}" loading="lazy" decoding="async" style="width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 4px 8px rgba(36,52,68,.2))">` : ICONO}</div>
${l.normal && !agot ? '<span style="position:absolute;left:12px;top:12px;background:#d97706;color:#1f2933;font-size:12px;font-weight:700;padding:5px 10px;border-radius:999px">Oferta</span>' : ''}
${agot ? '<span style="position:absolute;left:12px;top:12px;background:#243444;color:#fff;font-size:12px;font-weight:700;padding:5px 10px;border-radius:999px">Agotado</span>' : ''}
<div style="padding:16px;display:flex;flex-direction:column;gap:6px;flex:1"><span style="font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#5d6b78;font-weight:600">${esc(l.categoria)}</span>
<h3 style="margin:0;font-size:16px;line-height:1.35;color:#13202c">${esc(l.titulo)}</h3>
<div style="margin-top:auto;padding-top:10px;display:flex;align-items:baseline;gap:8px">${l.precio == null ? '<span style="font-size:14px;color:#5d6b78">Consultar precio</span>' : `<span style="font-size:22px;font-weight:700;color:#13202c">${q(l.precio)}</span>`}${l.normal ? `<s style="font-size:14px;color:#7a8794">${q(l.normal)}</s>` : ''}</div></div></a>`;
}

// ---------- estructura común ----------
export function montar() {
  $('#top').innerHTML = top; $('#cabecera').innerHTML = cabecera; $('#pie').innerHTML = pie; $('#wa').innerHTML = `<a class="wa" href="https://wa.me/${WA}" aria-label="Escribir por WhatsApp" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3.2a8.8 8.8 0 0 0-7.6 13.2L3.2 20.8l4.5-1.2A8.8 8.8 0 1 0 12 3.2z" stroke="#fff" stroke-width="1.7" stroke-linejoin="round"/><path d="M9.1 7.9c.3-.3.7-.2.9.1l.7 1.6c.1.2 0 .5-.1.7l-.5.6c.8 1.500 2 2.600 3.500 3.300l.6-.7c.2-.2.4-.3.7-.2l1.600.8c.3.100.4.500.2.800-.5 1-1.400 1.500-2.400 1.300-3-.6-5.400-3-6.100-5.800-.2-.9.1-1.800.9-2.500z" fill="#fff"/></svg></a>`;
  const act = 'padding:10px 16px;color:#fff;border-bottom:2px solid #d97706';
  const pag = location.pathname.split('/').pop() || 'index.html';
  $$('#cabecera nav a').forEach((a) => { const h = a.getAttribute('href'); a.style.cssText = h === pag || (pag === 'libro.html' && h === 'catalogo.html') ? act : 'padding:10px 16px'; });
  if (!$('#barra')) barraMovil();
  pintarContador();
}

const IC = {
  inicio: '<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"/>',
  cat: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  carro: '<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.6 12.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.1L21 8H6"/>',
  pedido: '<path d="M3 7l9-4 9 4-9 4-9-4zM3 7v10l9 4 9-4V7M12 11v10"/>',
  lupa: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
};
const svg = (k, c = 'currentColor') => `<svg viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`;
function barraMovil() {
  const pag = location.pathname.split('/').pop() || 'index.html';
  const on = (...p) => (p.includes(pag) ? ' class="on"' : '');
  const nav = document.createElement('nav'); nav.id = 'barra'; nav.setAttribute('aria-label', 'Menú');
  nav.innerHTML = `<a href="index.html"${on('index.html', '')}>${svg('inicio')}Inicio</a><a href="catalogo.html"${on('catalogo.html', 'libro.html')}>${svg('cat')}Catálogo</a><a href="carrito.html"${on('carrito.html')}>${svg('carro')}Carrito<span class="n" id="carritoN2">0</span></a><a href="seguimiento.html"${on('seguimiento.html', 'pedido.html')}>${svg('pedido')}Mi pedido</a>`;
  document.body.appendChild(nav);
  const h = $('#cabecera header');
  if (h && !$('#buscaM')) { const a = document.createElement('a'); a.id = 'buscaM'; a.href = 'catalogo.html?buscar=1'; a.setAttribute('aria-label', 'Buscar'); a.innerHTML = svg('lupa', '#fff').replace('<svg', '<svg width="22" height="22"'); h.appendChild(a); }
}
export const aviso = (t, tipo = 'err') => `<div class="${tipo}" role="alert">${esc(t)}</div>`;
export async function pedirJson(ruta, cuerpo) {
  let r;
  try { r = await fetch(API + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) }); }
  catch { throw new Error('No hay conexión. Intenta otra vez'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Algo salió mal. Intenta otra vez');
  return d;
}

