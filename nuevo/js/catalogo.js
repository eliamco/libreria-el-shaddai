import { montar, catalogo, tarjeta, esc, q, $, $$, sinAcentos } from './sitio.js';
montar();
const app = $('#app');
const POR_PAGINA = 12;
const p = new URLSearchParams(location.search);
const est = { q: p.get('q') || '', cat: p.get('categoria') || '', orden: p.get('orden') || 'recientes', max: Number(p.get('max')) || 0, ofertas: p.get('ofertas') === '1', pag: Number(p.get('pag')) || 1 };
const ORDENES = { recientes: 'Más recientes', precio_asc: 'Menor precio', precio_desc: 'Mayor precio', az: 'Título A–Z' };

app.innerHTML = '<div style="padding:80px 48px;text-align:center;color:#5d6b78">Cargando catálogo…</div>';
let libros;
try { libros = await catalogo(); } catch { app.innerHTML = '<div style="padding:80px 48px;text-align:center;color:#8c1d1d">No pudimos cargar el catálogo. Intenta de nuevo en un momento.</div>'; throw 0; }
const precios = libros.map((l) => l.precio).filter((x) => x != null);
const tope = Math.ceil(Math.max(...precios, 100) / 10000) * 100;      // quetzales, redondeado a 100
if (!est.max || est.max > tope) est.max = tope;
const cats = [...new Set(libros.map((l) => l.categoria).filter(Boolean))].sort((a, b) => libros.filter((l) => l.categoria === b).length - libros.filter((l) => l.categoria === a).length);

function filtrar() {
  const t = sinAcentos(est.q).split(/\s+/).filter(Boolean);
  let r = libros.filter((l) => (!est.cat || l.categoria === est.cat)
    && (l.precio == null || l.precio <= est.max * 100)
    && (!est.ofertas || l.normal)
    && t.every((w) => sinAcentos(`${l.titulo} ${l.autor} ${l.editorial} ${l.categoria}`).includes(w)));
  const disp = (a, b) => (b.stock > 0) - (a.stock > 0);
  if (est.orden === 'precio_asc') r.sort((a, b) => disp(a, b) || (a.precio ?? 1e12) - (b.precio ?? 1e12));
  else if (est.orden === 'precio_desc') r.sort((a, b) => disp(a, b) || (b.precio ?? -1) - (a.precio ?? -1));
  else if (est.orden === 'az') r.sort((a, b) => disp(a, b) || a.titulo.localeCompare(b.titulo, 'es'));
  else r.sort((a, b) => disp(a, b) || b.id - a.id);
  return r;
}
function url() {
  const u = new URLSearchParams();
  if (est.q) u.set('q', est.q); if (est.cat) u.set('categoria', est.cat); if (est.orden !== 'recientes') u.set('orden', est.orden);
  if (est.max < tope) u.set('max', est.max); if (est.ofertas) u.set('ofertas', '1'); if (est.pag > 1) u.set('pag', est.pag);
  history.replaceState(null, '', location.pathname + (u.size ? '?' + u : ''));
}
const fila = (activo) => `display:flex;justify-content:space-between;align-items:center;padding:9px 12px;border-radius:10px;font-size:15px;cursor:pointer;width:100%;border:0;font-family:inherit;text-align:left;${activo ? 'color:#fff;background:#31495f;font-weight:600' : 'color:#3d4a57;background:transparent;font-weight:500'}`;

app.innerHTML = `
<section class="pad" style="background:#fff;border-bottom:1px solid #e8edf2;padding:36px 48px 32px"><div style="font-size:13px;color:#5d6b78;margin-bottom:10px"><a href="index.html">Inicio</a>  /  Catálogo</div>
<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:16px"><h1 class="h2" style="margin:0;font-family:'Cormorant Garamond',serif;font-size:54px;font-weight:600;color:#13202c;line-height:1">Catálogo</h1><span style="font-size:15px;color:#5d6b78"><b id="total" style="color:#13202c"></b> libros encontrados</span></div>
<div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:22px"><input id="buscar" class="campo" style="flex:1 1 380px;min-height:52px;border-radius:14px;background:#f6f8fa" placeholder="Buscar por título, autor o editorial…" value="${esc(est.q)}">
<div class="fila2"><button id="filtrosBtn" type="button" aria-expanded="false"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M7 12h10M10 18h4"/></svg>Filtros<span id="nFiltros"></span></button><select id="orden" aria-label="Ordenar" class="campo" style="flex:0 0 auto;min-width:220px;min-height:52px;border-radius:14px;background:#f6f8fa">${Object.entries(ORDENES).map(([k, v]) => `<option value="${k}"${k === est.orden ? ' selected' : ''}>${v}</option>`).join('')}</select></div></div></section>
<div id="velo"></div>
<section class="pad cat-lay" style="display:flex;flex-wrap:wrap;gap:32px;padding:36px 48px 72px;align-items:flex-start">
<aside class="cat-side" style="flex:0 0 260px;display:flex;flex-direction:column;gap:22px"><div class="hojaCab"><b>Filtros</b><button type="button" id="cerrarF" aria-label="Cerrar">✕</button></div>
<div style="background:#fff;border:1px solid #e8edf2;border-radius:16px;padding:18px"><b style="display:block;font-size:15px;color:#13202c;margin-bottom:10px">Categoría</b><div id="cats" style="display:flex;flex-direction:column;gap:2px"></div></div>
<div style="background:#fff;border:1px solid #e8edf2;border-radius:16px;padding:18px"><b style="display:block;font-size:15px;color:#13202c;margin-bottom:14px">Precio máximo</b><input id="max" type="range" min="50" max="${tope}" step="50" value="${est.max}" style="width:100%;accent-color:#d97706"><div style="display:flex;justify-content:space-between;font-size:13px;color:#5d6b78;margin-top:8px"><span>Q 50</span><b id="maxv" style="color:#13202c"></b></div></div>
<label style="background:#fff;border:1px solid #e8edf2;border-radius:16px;padding:18px;display:flex;justify-content:space-between;align-items:center;font-size:15px;color:#13202c;cursor:pointer"><b>Solo ofertas</b><input id="ofertas" type="checkbox" style="width:20px;height:20px;accent-color:#d97706"${est.ofertas ? ' checked' : ''}></label><div class="hojaPie"><button type="button" id="verF" class="btn"></button></div></aside>
<div style="flex:1 1 640px;min-width:0"><div id="grid" class="cat-grid" style="display:grid;grid-template-columns:repeat(3,1fr);gap:22px"></div><div id="pags" style="display:flex;justify-content:center;gap:8px;margin-top:40px;flex-wrap:wrap"></div></div></section>`;

function pintar() {
  const r = filtrar(); const pags = Math.max(1, Math.ceil(r.length / POR_PAGINA));
  est.pag = Math.min(est.pag, pags);
  $('#total').textContent = r.length;
  $('#verF').textContent = `Ver ${r.length} ${r.length === 1 ? 'libro' : 'libros'}`;
  $('#maxv').textContent = 'Q ' + est.max.toLocaleString('en-US');
  const base = libros.filter((l) => (!est.ofertas || l.normal));
  $('#cats').innerHTML = [['', 'Todas', base.length], ...cats.map((c) => [c, c, base.filter((l) => l.categoria === c).length])]
    .map(([v, n, c]) => `<button data-c="${esc(v)}" style="${fila(est.cat === v)}"><span>${esc(n)}</span><span style="font-size:13px;opacity:.75">${c}</span></button>`).join('');
  $('#grid').innerHTML = r.length ? r.slice((est.pag - 1) * POR_PAGINA, est.pag * POR_PAGINA).map((l) => tarjeta(l)).join('')
    : '<div style="grid-column:1/-1;text-align:center;padding:60px 0;color:#5d6b78">No encontramos libros con esos filtros. Prueba con otra búsqueda o escríbenos por WhatsApp.</div>';
  const b = (n, t, act) => `<button data-p="${n}" style="min-width:42px;height:42px;border-radius:10px;font-weight:600;font-size:14px;cursor:pointer;font-family:inherit;border:1px solid #d6dee5;${act ? 'background:#31495f;color:#fff' : 'background:#fff;color:#3d4a57'}">${t}</button>`;
  $('#pags').innerHTML = pags > 1 ? [est.pag > 1 ? b(est.pag - 1, '‹') : '', ...Array.from({ length: pags }, (_, i) => b(i + 1, i + 1, i + 1 === est.pag)), est.pag < pags ? b(est.pag + 1, '›') : ''].join('') : '';
  url();
  const nf = (est.cat ? 1 : 0) + (est.max < tope ? 1 : 0) + (est.ofertas ? 1 : 0);
  $('#nFiltros').textContent = nf ? ` (${nf})` : '';
}
let t;
$('#buscar').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { est.q = e.target.value; est.pag = 1; pintar(); }, 200); };
$('#orden').onchange = (e) => { est.orden = e.target.value; est.pag = 1; pintar(); };
$('#max').oninput = (e) => { est.max = Number(e.target.value); est.pag = 1; pintar(); };
$('#ofertas').onchange = (e) => { est.ofertas = e.target.checked; est.pag = 1; pintar(); };
$('#cats').onclick = (e) => { const b = e.target.closest('button'); if (b) { est.cat = b.dataset.c; est.pag = 1; pintar(); } };
$('#pags').onclick = (e) => { const b = e.target.closest('button'); if (b) { est.pag = Number(b.dataset.p); pintar(); scrollTo({ top: 0, behavior: 'smooth' }); } };
pintar();
const hoja = (a) => { $('.cat-side').classList.toggle('abierto', a); $('#velo').classList.toggle('abierto', a); document.body.classList.toggle('sinScroll', a); $('#filtrosBtn').setAttribute('aria-expanded', a); };
$('#filtrosBtn').onclick = () => hoja(true);
$('#cerrarF').onclick = $('#verF').onclick = $('#velo').onclick = () => hoja(false);
if (p.get('buscar')) $('#buscar').focus();
