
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

export const montar = () => {};
export const aviso = (t, tipo = 'err') => `<div class="${tipo}" role="alert">${esc(t)}</div>`;
export async function pedirJson(ruta, cuerpo) {
  let r;
  try { r = await fetch(API + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) }); }
  catch { throw new Error('No hay conexión. Intenta otra vez'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Algo salió mal. Intenta otra vez');
  return d;
}


// =====================================================================
//  Piezas que se suman al sitio existente (sin cambiar su diseño)
// =====================================================================
const CARRO = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.6 12.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.1L21 8H6"/></svg>';

export function iniciar() {
  const pag = location.pathname.split('/').pop() || 'index.html';
  const menu = document.getElementById('menuLinks');
  if (menu && !menu.querySelector('.enlaceCarrito')) {
    menu.insertAdjacentHTML('beforeend',
      `<a href="seguimiento.html">Mi pedido</a><a href="info.html">Pagos y envíos</a><a href="carrito.html" class="enlaceCarrito">${CARRO}<span>Carrito</span><b id="carritoN">0</b></a>`);
  }
  if (pag !== 'carrito.html' && !document.getElementById('carritoFlotante')) {
    document.body.insertAdjacentHTML('beforeend', `<a href="carrito.html" id="carritoFlotante" aria-label="Ver carrito">${CARRO}<b id="carritoN2">0</b></a>`);
  }
  if (menu && !document.getElementById('enlaceCatalogo')) { const ini = menu.querySelector('a'); if (ini) ini.insertAdjacentHTML('afterend', '<a href="catalogo.html" id="enlaceCatalogo">Catálogo</a>'); }
  const fb = document.querySelector('.botonFacebookHeader'), car = menu && menu.querySelector('.enlaceCarrito');
  if (fb && car && fb.parentElement !== menu && matchMedia('(min-width:861px)').matches) menu.insertBefore(fb, car);
  if (menu && pag === 'trayectoria.html') menu.querySelector('a[href="trayectoria.html"]')?.classList.add('activo');
  pintarContador();
  window.addEventListener('storage', pintarContador);
}
export function pintarContador() {
  const n = leerCarrito().reduce((s, i) => s + i.n, 0);
  for (const e of $$('#carritoN,#carritoN2')) e.textContent = n;
  const f = $('#carritoFlotante'); if (f) f.classList.toggle('visible', n > 0);
  const c = $('#carritoN'); if (c) c.style.display = n ? '' : 'none';
}
document.addEventListener('DOMContentLoaded', iniciar);
if (document.readyState !== 'loading') iniciar();
import('./navidad.js').then((m) => m.navidad()).catch(() => {});

// ---- Página del libro: carrito junto al botón de WhatsApp ----
export async function enlazarLibro(libroViejo) {
  try { const m = document.getElementById('migas'); if (m && libroViejo) m.innerHTML = `<a href="index.html">Inicio</a><i>›</i><a href="catalogo.html">Catálogo</a>${libroViejo.categoria ? `<i>›</i><a href="catalogo.html?cat=${encodeURIComponent(libroViejo.categoria)}">${esc(libroViejo.categoria)}</a>` : ''}<i>›</i><span>${esc(libroViejo.titulo)}</span>`; } catch {}
  let l; try { l = porId(await catalogo(), libroViejo.id); } catch { return; }
  if (!l || l.precio == null) return;
  if (l.normal) $$('.precioEstadoWrap .detallePrecioNuevo').forEach((p) => {
    if (p.dataset.of) return; p.dataset.of = '1';
    p.insertAdjacentHTML('beforeend', `<s class="precioTachado">${q(l.normal).replace('.00', '')}</s><span class="etOferta">Oferta</span>`);
  });
  const max = Math.min(l.stock, 99);
  const instancias = $$('.tarjetaCompra');
  const botonesAgregar = [];
  instancias.forEach((card) => {
    const wa = card.querySelector('.botonComprarNuevo'); if (!wa) return;
    const caja = document.createElement('div'); caja.className = 'tiendaCompra';
    if (l.stock <= 0) {
      caja.innerHTML = `<div class="avisoLlegada"><b>Avisarme cuando llegue</b><span>Déjanos tu teléfono y te escribimos por WhatsApp cuando vuelva a haber.</span>
        <input class="campo av-n" placeholder="Tu nombre (opcional)" autocomplete="name"><input class="campo av-t" placeholder="Tu teléfono" inputmode="tel" autocomplete="tel"><input class="av-w" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px">
        <div class="av-m"></div><button type="button" class="botonCarrito av-b">Avisarme</button></div>`;
      wa.before(caja);
      caja.querySelector('.av-b').onclick = async () => {
        const b = caja.querySelector('.av-b'), m = caja.querySelector('.av-m'); b.disabled = true; m.innerHTML = '';
        try { await pedirJson('/api/publico/avisos', { producto_id: l.id, nombre: caja.querySelector('.av-n').value.trim(), telefono: caja.querySelector('.av-t').value, web: caja.querySelector('.av-w').value });
          m.innerHTML = '<div class="ok">¡Listo! Te avisaremos apenas llegue.</div>'; b.style.display = 'none'; }
        catch (e) { m.innerHTML = aviso(e.message); b.disabled = false; }
      };
      return;
    }
    let cant = 1;
    caja.innerHTML = `<div class="filaCompra"><div class="qty"><button type="button" class="menos" aria-label="Menos">−</button><b class="cant">1</b><button type="button" class="mas" aria-label="Más">+</button></div><button type="button" class="botonCarrito add">${CARRO}<span>Agregar al carrito</span></button></div><div class="msgCarrito"></div>`;
    wa.before(caja);
    const msg = caja.querySelector('.msgCarrito');
    const ya = () => leerCarrito().find((i) => i.id === l.id)?.n || 0;
    caja.querySelector('.menos').onclick = () => { cant = Math.max(1, cant - 1); caja.querySelector('.cant').textContent = cant; };
    caja.querySelector('.mas').onclick = () => { cant = Math.min(max, cant + 1); caja.querySelector('.cant').textContent = cant; };
    const add = caja.querySelector('.add'); botonesAgregar.push(add);
    add.onclick = () => {
      if (ya() + cant > max) { msg.innerHTML = aviso(`Solo hay ${max} disponibles${ya() ? ` y ya tienes ${ya()} en tu carrito` : ''}.`); return; }
      agregar(l.id, cant, max); volarAlCarrito(card);
      msg.innerHTML = '<div class="ok">Agregado al carrito. <a href="carrito.html">Ver carrito</a></div>';
    };
    if (ya()) msg.innerHTML = `<div class="ok">Ya tienes ${ya()} en tu carrito. <a href="carrito.html">Ver carrito</a></div>`;
  });
  // Barra fija para comprar con el pulgar (solo celular)
  if (l.stock > 0 && botonesAgregar.length) {
    document.body.classList.add('conCompra');
    document.body.insertAdjacentHTML('beforeend', `<div id="barraCompra"><div class="p"><b>${q(l.precio)}</b><span>${l.normal ? `<s>${q(l.normal).replace('.00', '')}</s> Oferta` : 'Disponible'}</span></div><button type="button" id="addM" class="botonCarrito">Agregar al carrito</button></div>`);
    $('#addM').onclick = () => { const v = botonesAgregar.find((b) => b.offsetParent) || botonesAgregar[0]; v.click(); const t = $('#addM'); t.textContent = '✓ Agregado'; setTimeout(() => (t.textContent = 'Agregar al carrito'), 1600); };
  }
}

// Animación al agregar: la portada vuela hasta el carrito y el contador "late"
function volarAlCarrito(card) {
  try {
    const dest = [$('.enlaceCarrito'), $('#carritoFlotante.visible')].find((e) => e && e.getBoundingClientRect().width > 0);
    const fotos = $$('#detalleLibro img').filter((i) => i.getBoundingClientRect().width > 120);
    const ori = fotos[0] || card.querySelector('.add');
    if (!dest || !ori) return;
    const a = ori.getBoundingClientRect(), d = dest.getBoundingClientRect();
    const pulso = () => { for (const b of $$('#carritoN,#carritoN2')) b.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.5)' }, { transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' }); dest.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 380 }); };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !ori.src) { pulso(); return; }
    const vuelo = document.createElement('img'); vuelo.src = ori.src; vuelo.alt = '';
    const w = Math.min(110, a.width), h = w * (a.height / a.width);
    Object.assign(vuelo.style, { position: 'fixed', left: '0', top: '0', width: w + 'px', height: h + 'px', objectFit: 'cover', borderRadius: '10px', zIndex: 9999, pointerEvents: 'none', boxShadow: '0 12px 28px rgba(0,0,0,.35)' });
    document.body.appendChild(vuelo);
    const x0 = a.left + a.width / 2 - w / 2, y0 = a.top + a.height / 2 - h / 2, x1 = d.left + d.width / 2 - w / 2, y1 = d.top + d.height / 2 - h / 2;
    const anim = vuelo.animate([
      { transform: `translate(${x0}px,${y0}px) scale(1)`, opacity: 1 },
      { transform: `translate(${(x0 + x1) / 2}px,${Math.min(y0, y1) - 60}px) scale(.6)`, opacity: 1, offset: .55 },
      { transform: `translate(${x1}px,${y1}px) scale(.12)`, opacity: .4 }], { duration: 700, easing: 'cubic-bezier(.5,0,.75,.4)' });
    anim.onfinish = () => { vuelo.remove(); pulso(); };
  } catch {}
}

// ---- Portada: "Libros destacados" (2 por día) ----
const dia = () => Math.floor((Date.now() - 6 * 3600e3) / 864e5);
function mezclar(arr, semilla) { const a = [...arr]; let s = (semilla * 2654435761) % 4294967296 || 1; const r = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function htmlDest(libros) {
  const hay = libros.filter((l) => l.stock > 0 && l.imagen);
  const dos = mezclar(hay, dia()).slice(0, 2); if (!dos.length) return '';
  return `<section id="destacadosHoy" class="destacadosHoy"><p class="destEtiqueta">Libros destacados</p><div class="destGrid">${dos.map((l) => `<a class="destTarjeta" href="libro.html?id=${esc(l.id)}"><div class="destTexto"><span class="destCat">${esc(l.categoria)}</span><h3>${esc(l.titulo)}</h3><span class="destBoton">Ver libro</span></div><div class="destPortada"><img src="${esc(l.imagen)}" alt="${esc(l.titulo)}" loading="lazy" decoding="async" onerror="this.style.display='none'"></div></a>`).join('')}</div></section>`;
}
export function destacados() {}
const SECC = [['Biblias de Estudio', 'Biblias de Estudio'], ['Biblias', 'Biblias'], ['Damas', 'Biblias para Damas'], ['Teología', 'Teología']];
function cartaP(l) {
  const agot = !(l.stock > 0);
  const precio = l.precioNumero > 0 ? `<span class="pP">Q ${l.precioNumero}</span>` : '<span class="pC">Consultar</span>';
  return `<a class="pCard${agot ? ' pAgot' : ''}" href="libro.html?id=${esc(l.id)}"><div class="pImg">${l.imagen ? `<img src="${esc(l.imagen)}" alt="${esc(l.titulo)}" loading="lazy" decoding="async" onerror="this.style.display='none'">` : ''}${agot ? '<em>Agotado</em>' : ''}</div><div class="pTx"><small>${esc(l.categoria)}</small><h3>${esc(l.titulo)}</h3>${precio}</div></a>`;
}
function fila(libros, cat, titulo) {
  const l = libros.filter((x) => x.categoria === cat); if (!l.length) return '';
  return `<section class="pFila"><div class="pCab"><h2>${esc(titulo)}</h2><a href="#" data-cat="${esc(cat)}">Ver los ${l.length} →</a></div><div class="pCarril"><button class="pFl pPrev" aria-label="Anterior">‹</button><div class="pPista">${l.map(cartaP).join('')}</div><button class="pFl pNext" aria-label="Siguiente">›</button></div></section>`;
}
function semana(libros) {
  const d = dia(), lun = d - ((d + 3) % 7);
  const t = mezclar(libros.filter((l) => l.categoria === 'Biblias de Estudio' && l.stock > 0 && l.imagen), lun).slice(0, 3); if (!t.length) return '';
  return `<section class="pSemana"><div><small>Selección de la semana</small><h2>Biblias de estudio para profundizar</h2><p>Notas, concordancias y comentarios para entender cada pasaje.</p><a href="#" data-cat="Biblias de Estudio">Ver Biblias de estudio</a></div><div class="pTres">${t.map((l) => `<a href="libro.html?id=${esc(l.id)}"><img src="${esc(l.imagen)}" alt="${esc(l.titulo)}" loading="lazy"><b>${esc(l.titulo)}</b></a>`).join('')}</div></section>`;
}
const HERO = [
  ['Coatepeque · desde 1997', 'Biblias, libros y recursos para tu vida de fe', 'Una selección amplia de Biblias de estudio, devocionales y literatura cristiana.', 'Ver catálogo'],
  ['Nuevas colecciones', 'Un catálogo pensado para bendecir', 'Comentarios, estudios y lecturas para crecer en la Palabra.', 'Explorar'],
  ['Visítanos', 'Tu librería en el Centro Comercial Internacional', 'Atención personalizada y envíos a todo el país.', 'Ver productos'],
  ['Para toda la familia', 'Libros para cada etapa de la vida', 'Infantil, juvenil, damas, caballeros y regalos para compartir.', 'Ver libros'],
  ['Compra fácil', 'Pedí en línea y recibilo en tu casa', 'Armá tu pedido, pagá contra entrega o por transferencia y seguí tu envío.', 'Hacer mi pedido']];
// Fondo de la primera diapositiva: mosaico inclinado de Biblias; cada cuadro cambia solo con un desvanecido
function mosaicoBiblias(libros) {
  const slide = document.querySelector('.slideBanner');
  if (!slide || slide.querySelector('.mosaico')) return;
  const pool = libros.filter((l) => l.imagen && l.stock > 0 && /biblia/i.test(l.categoria || ''));
  const cols = window.matchMedia('(max-width:700px)').matches ? 5 : 7;
  const n = cols * (cols === 5 ? 4 : 3);
  if (pool.length < n) return;
  const cola = mezclar(pool, dia());
  let k = 0;
  const siguiente = () => cola[k++ % cola.length];
  const caja = document.createElement('div');
  caja.className = 'mosaico';
  caja.setAttribute('aria-hidden', 'true');
  const grid = document.createElement('div');
  grid.className = 'mosaicoGrid';
  grid.style.setProperty('--cols', cols);
  const crear = (src) => { const im = new Image(); im.alt = ''; im.decoding = 'async'; im.src = src; return im; };
  const tiles = [];
  for (let i = 0; i < n; i++) {
    const t = document.createElement('div'); t.className = 'mTile';
    const im = crear(siguiente().imagen); im.className = 'on';
    im.onerror = () => { im.src = siguiente().imagen; };
    t.appendChild(im); grid.appendChild(t); tiles.push(t);
  }
  caja.appendChild(grid);
  slide.insertBefore(caja, slide.firstChild);
  const cambiar = (t) => {
    if (document.hidden) return;
    const vis = new Set(tiles.map((x) => x.lastChild.src));
    let l, tries = 0;
    do { l = siguiente(); tries++; } while (tries < 30 && vis.has(new URL(l.imagen, location.href).href));
    const nueva = crear(l.imagen);
    nueva.onload = () => {
      t.appendChild(nueva);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        nueva.classList.add('on');
        const vieja = t.firstChild; vieja.classList.remove('on');
        setTimeout(() => vieja.remove(), 1300);
      }));
    };
  };
  tiles.forEach((t, i) => {
    const ciclo = () => { cambiar(t); setTimeout(ciclo, 5000 + Math.random() * 5000); };
    setTimeout(ciclo, 1500 + i * 450 + Math.random() * 1500);
  });
}
function arriba(libros) {
  mosaicoBiblias(libros);
  document.querySelectorAll('.slideBanner .contenidoSlide').forEach((c, i) => {
    const [e, h, p, b] = HERO[i % HERO.length];
    c.innerHTML = `<span class="heroEt">${esc(e)}</span><h2 class="heroH">${esc(h)}</h2><p class="heroP">${esc(p)}</p><button type="button" class="heroBtn">${esc(b)}</button>`;
    c.querySelector('.heroBtn').onclick = () => window.mostrarTodoElCatalogo && window.mostrarTodoElCatalogo();
  });
  const barra = document.getElementById('barraFiltros'), ref = document.getElementById('portada');
  if (barra && ref && !document.getElementById('cabCatalogo')) {
    const s = document.createElement('section'); s.id = 'cabCatalogo'; s.className = 'cabCatalogo';
    s.innerHTML = `<div class="cabFila"><h2>Catálogo</h2><span><b>${libros.length}</b> libros disponibles</span></div>`;
    s.appendChild(barra); ref.before(s);
  }
}
// Los carriles avanzan solos, cada uno a su ritmo (no a la vez). Se detienen al tocarlos, con el mouse encima, fuera de pantalla o en otra pestaña.
function autoCarriles(raiz) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ritmo = [6500, 8200, 9800, 7400];
  raiz.querySelectorAll('.pCarril').forEach((carril, i) => {
    const pista = carril.querySelector('.pPista'); if (!pista) return;
    let pausa = 0, visible = false, t;
    const quieto = (ms) => { pausa = Date.now() + ms; };
    carril.addEventListener('mouseenter', () => { pausa = Infinity; });
    carril.addEventListener('mouseleave', () => quieto(1500));
    carril.addEventListener('touchstart', () => quieto(12000), { passive: true });
    carril.addEventListener('focusin', () => { pausa = Infinity; });
    carril.addEventListener('focusout', () => quieto(1500));
    carril.addEventListener('click', (e) => { if (e.target.closest('.pFl')) quieto(10000); });
    new IntersectionObserver((es) => { visible = es[0].isIntersecting; }, { threshold: 0.4 }).observe(carril);
    const paso = () => {
      if (visible && !document.hidden && Date.now() > pausa && pista.scrollWidth > pista.clientWidth + 8) {
        const movil = matchMedia('(max-width:700px)').matches, c0 = pista.firstElementChild;
        const salto = movil && c0 ? c0.getBoundingClientRect().width + 12 : pista.clientWidth;
        if (pista.scrollLeft + pista.clientWidth >= pista.scrollWidth - 6) pista.scrollTo({ left: 0, behavior: 'smooth' });
        else pista.scrollBy({ left: salto, behavior: 'smooth' });
      }
      t = setTimeout(paso, ritmo[i % ritmo.length]);
    };
    t = setTimeout(paso, 2500 + i * 1900);
  });
}
// El CSV viejo no trae el precio normal; lo tomamos del JSON para marcar las ofertas
async function marcarOfertas(raiz) {
  try {
    (await catalogo()).forEach((l) => {
      if (!l.normal || !(l.stock > 0)) return;
      raiz.querySelectorAll(`a.pCard[href="libro.html?id=${l.id}"]`).forEach((a) => {
        if (a.dataset.of) return; a.dataset.of = '1';
        a.querySelector('.pImg')?.insertAdjacentHTML('beforeend', '<em class="pOfTag">Oferta</em>');
        a.querySelector('.pP')?.insertAdjacentHTML('afterend', `<s class="pTach">${q(l.normal).replace('.00', '')}</s>`);
      });
    });
  } catch {}
}
export function portada(libros) {
  arriba(libros);
  const c = document.getElementById('portada'); if (!c || c.dataset.lista) return;
  const [a, b, d, e] = SECC.map(([k, t]) => fila(libros, k, t));
  c.innerHTML = a + b + htmlDest(libros) + d + e + `<div class="pTodo"><button type="button" id="verTodo">Ver todo el catálogo (${libros.length})</button></div>` + semana(libros);
  c.dataset.lista = '1';
  c.addEventListener('click', (ev) => {
    const pr = ev.target.closest('.pFl');
    if (pr) { const p = pr.parentElement.querySelector('.pPista'); p.scrollBy({ left: (pr.classList.contains('pNext') ? 1 : -1) * p.clientWidth, behavior: 'smooth' }); return; }
    const v = ev.target.closest('[data-cat]');
    if (v) { ev.preventDefault(); window.verCategoria && window.verCategoria(v.dataset.cat); return; }
    if (ev.target.id === 'verTodo') window.mostrarTodoElCatalogo && window.mostrarTodoElCatalogo();
  });
  autoCarriles(c);
  marcarOfertas(c);
  const volver = document.createElement('div'); volver.id = 'volverPortada'; volver.style.display = 'none';
  volver.innerHTML = '<button type="button">← Volver al inicio</button>'; volver.onclick = () => window.volverALaPortada && window.volverALaPortada();
  const cont = document.getElementById('contadorResultados'); cont && cont.before(volver);
}
