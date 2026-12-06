import { catalogo, esc, q, foto, iconoLibro, sinAcentos, $, $$ } from './tienda.js';

const POR_PAGINA = 12;
const app = $('#app');
const url = new URLSearchParams(location.search);
const st = { q: url.get('q') || '', cat: url.get('cat') || 'todas', max: null, ofertas: false, orden: 'recientes', pag: 1 };
let libros = [];

const precio = (l) => (l.precio == null ? 0 : l.precio / 100);
function filtrados() {
  const t = sinAcentos(st.q.trim());
  const r = libros.filter((l) =>
    (!t || sinAcentos(`${l.titulo} ${l.autor} ${l.editorial}`).includes(t)) &&
    (st.cat === 'todas' || l.categoria === st.cat) &&
    precio(l) <= st.max && (!st.ofertas || (l.normal && l.normal > l.precio)));
  const o = { recientes: (a, b) => b.id - a.id, menor: (a, b) => precio(a) - precio(b), mayor: (a, b) => precio(b) - precio(a), az: (a, b) => a.titulo.localeCompare(b.titulo, 'es') }[st.orden];
  return r.sort(o);
}
function tarjeta(l) {
  const agot = !(l.stock > 0), oferta = l.normal && l.normal > l.precio && !agot;
  const img = l.fotos && l.fotos[0] ? `<img src="${esc(foto(l.fotos[0], 400))}" alt="${esc(l.titulo)}" loading="lazy" decoding="async">` : iconoLibro;
  return `<a class="kCard${agot ? ' kAgot' : ''}" href="libro.html?id=${l.id}"><div class="kImg">${img}${oferta ? '<span class="kTag kOf">Oferta</span>' : ''}${agot ? '<span class="kTag kAg">Agotado</span>' : ''}</div><div class="kTx"><small>${esc(l.categoria)}</small><h3>${esc(l.titulo)}</h3><div class="kPrecio">${l.precio == null ? '<span class="kCons">Consultar precio</span>' : `<b>${q(l.precio)}</b>`}${oferta ? `<s>${q(l.normal)}</s>` : ''}</div></div></a>`;
}
function pinta() {
  const lista = filtrados(), total = lista.length, pags = Math.max(1, Math.ceil(total / POR_PAGINA));
  st.pag = Math.min(st.pag, pags);
  const pagina = lista.slice((st.pag - 1) * POR_PAGINA, st.pag * POR_PAGINA);
  $('#kCuenta').innerHTML = `<b>${total}</b> libros encontrados`;
  $('#kGrid').innerHTML = pagina.length ? pagina.map(tarjeta).join('') : '<p class="kVacio">No encontramos libros con esos filtros. Probá quitando alguno.</p>';
  const cats = ['todas', ...[...new Set(libros.map((l) => l.categoria).filter(Boolean))].sort()];
  $('#kCats').innerHTML = cats.map((c) => { const n = c === 'todas' ? libros.length : libros.filter((l) => l.categoria === c).length; return `<button type="button" data-c="${esc(c)}" class="${st.cat === c ? 'on' : ''}"><span>${c === 'todas' ? 'Todas' : esc(c)}</span><i>${n}</i></button>`; }).join('');
  $('#kMaxTxt').textContent = 'Q ' + st.max.toLocaleString('en-US');
  let h = '';
  if (pags > 1) {
    const num = []; for (let i = 1; i <= pags; i++) if (i === 1 || i === pags || Math.abs(i - st.pag) <= 1) num.push(i); else if (num[num.length - 1] !== '…') num.push('…');
    h = `<button data-p="${st.pag - 1}" ${st.pag === 1 ? 'disabled' : ''} aria-label="Anterior">‹</button>${num.map((n) => n === '…' ? '<span>…</span>' : `<button data-p="${n}" class="${n === st.pag ? 'on' : ''}">${n}</button>`).join('')}<button data-p="${st.pag + 1}" ${st.pag === pags ? 'disabled' : ''} aria-label="Siguiente">›</button>`;
  }
  $('#kPag').innerHTML = h;
}
function base() {
  const maxP = Math.max(100, Math.ceil(Math.max(...libros.map(precio)) / 100) * 100);
  st.max = st.max ?? maxP;
  app.innerHTML = `<div class="kPagina"><nav class="migas"><a href="index.html">Inicio</a><i>›</i><span>Catálogo</span></nav>
<div class="kCab"><h1>Catálogo</h1><span id="kCuenta"></span></div>
<div class="kBarra"><div class="kBus"><input id="kQ" type="search" placeholder="Buscar por título, autor o editorial…" value="${esc(st.q)}" autocomplete="off"></div><select id="kOrden" aria-label="Ordenar"><option value="recientes">Ordenar: Más recientes</option><option value="menor">Precio: menor a mayor</option><option value="mayor">Precio: mayor a menor</option><option value="az">Título: A–Z</option></select></div>
<div class="kCuerpo"><aside class="kLado">
<div class="kBloque"><h2>Categoría</h2><div id="kCats"></div></div>
<div class="kBloque"><h2>Precio máximo</h2><input id="kMax" type="range" min="0" max="${maxP}" step="10" value="${st.max}"><div class="kRango"><span>Q 0</span><b id="kMaxTxt"></b></div></div>
<label class="kBloque kSwitch"><span>Solo ofertas</span><input id="kOf" type="checkbox"><i></i></label></aside>
<section><div id="kGrid" class="kGrid"></div><div id="kPag" class="kPag"></div></section></div></div>`;
  $('#kOrden').value = st.orden;
  $('#kQ').oninput = (e) => { st.q = e.target.value; st.pag = 1; pinta(); };
  $('#kOrden').onchange = (e) => { st.orden = e.target.value; st.pag = 1; pinta(); };
  $('#kMax').oninput = (e) => { st.max = +e.target.value; st.pag = 1; pinta(); };
  $('#kOf').onchange = (e) => { st.ofertas = e.target.checked; st.pag = 1; pinta(); };
  $('#kCats').onclick = (e) => { const b = e.target.closest('button'); if (b) { st.cat = b.dataset.c; st.pag = 1; pinta(); } };
  $('#kPag').onclick = (e) => { const b = e.target.closest('button'); if (b && !b.disabled) { st.pag = +b.dataset.p; pinta(); $('.kBarra').scrollIntoView({ behavior: 'smooth' }); } };
  pinta();
}
app.innerHTML = '<div class="kPagina"><p class="kVacio">Cargando catálogo…</p></div>';
catalogo().then((l) => { libros = l; base(); }).catch(() => { app.innerHTML = '<div class="kPagina"><p class="kVacio">No pudimos cargar el catálogo. Intentá de nuevo en un momento o escribinos por WhatsApp.</p></div>'; });
