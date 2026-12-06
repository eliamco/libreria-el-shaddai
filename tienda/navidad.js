// DECORACIÓN DE NAVIDAD
// Para quitarla antes de tiempo: cambiá  activo: true  por  activo: false  y subí el cambio.
// Se apaga sola después de la fecha "hasta" (formato AAAA-MM-DD). Borrar este archivo y navidad.css también la quita.
const NAVIDAD = { activo: true, hasta: '2027-01-06' };

const vigente = () => NAVIDAD.activo && new Date() <= new Date(NAVIDAD.hasta + 'T23:59:59');

function franja() {
  const b = document.querySelector('.barraSuperior');
  if (!b || b.dataset.nav) return;
  b.dataset.nav = '1';
  b.innerHTML = matchMedia('(max-width:700px)').matches ? '🎄 Felices fiestas &nbsp;|&nbsp; 📦 Envíos nacionales' : '🎄 Felices fiestas &nbsp;|&nbsp; 📦 Envíos nacionales &nbsp;|&nbsp; WhatsApp: 3099-6688';
  b.classList.add('navFranja');
}

function nieve() {
  const cont = document.querySelector('.sliderContenedor');
  if (!cont || cont.querySelector('.navNieve') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = document.createElement('canvas');
  cv.className = 'navNieve'; cv.setAttribute('aria-hidden', 'true');
  cont.appendChild(cv);
  const cx = cv.getContext('2d');
  const movil = matchMedia('(max-width:700px)').matches;
  let w = 0, h = 0, copos = [], visible = true, raf = 0;
  const medir = () => {
    const d = Math.min(devicePixelRatio || 1, 2);
    w = cont.clientWidth; h = cont.clientHeight;
    cv.width = w * d; cv.height = h * d; cx.setTransform(d, 0, 0, d, 0, 0);
  };
  const nuevo = (arriba) => ({ x: Math.random() * w, y: arriba ? -10 : Math.random() * h, r: 1 + Math.random() * 2.4, v: 0.25 + Math.random() * 0.6, o: 0.4 + Math.random() * 0.5, f: Math.random() * 6.28 });
  medir();
  copos = Array.from({ length: movil ? 22 : 45 }, () => nuevo(false));
  const pinta = () => {
    raf = 0;
    if (!visible || document.hidden) return;
    cx.clearRect(0, 0, w, h);
    for (const c of copos) {
      c.y += c.v; c.f += 0.01; c.x += Math.sin(c.f) * 0.3;
      if (c.y > h + 5) Object.assign(c, nuevo(true));
      cx.globalAlpha = c.o; cx.beginPath(); cx.arc(c.x, c.y, c.r, 0, 6.283); cx.fillStyle = '#fff'; cx.fill();
    }
    raf = requestAnimationFrame(pinta);
  };
  const arranca = () => { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(pinta); };
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; arranca(); }, { threshold: 0.05 }).observe(cont);
  document.addEventListener('visibilitychange', arranca);
  addEventListener('resize', medir);
  arranca();
}

function diapositiva() {
  const c = document.querySelectorAll('.slideBanner .contenidoSlide')[3];
  if (!c || c.dataset.nav || !c.querySelector('.heroH')) return;
  c.dataset.nav = '1';
  c.querySelector('.heroEt').textContent = 'Navidad en El Shaddai';
  c.querySelector('.heroH').textContent = 'Esta Navidad regalá la Palabra';
  c.querySelector('.heroP').textContent = 'Biblias, devocionales y libros para sorprender a toda la familia.';
  c.querySelector('.heroBtn').textContent = 'Ver regalos';
}

function etiquetas() {
  document.querySelectorAll('.pCard:not([data-nav]), .kCard:not([data-nav])').forEach((a) => {
    a.dataset.nav = '1';
    const cat = a.querySelector('small, .kCat')?.textContent || '';
    if (!/regalo|devocional|infantil|damas/i.test(cat)) return;
    const im = a.querySelector('.pImg, .kImg');
    if (im) im.insertAdjacentHTML('beforeend', '<span class="navRegalo">🎁 Regalo ideal</span>');
  });
}

function aplicar() { franja(); nieve(); diapositiva(); etiquetas(); }

export function navidad() {
  if (!vigente()) return;
  if (!document.getElementById('navidadCss')) {
    const l = document.createElement('link');
    l.id = 'navidadCss'; l.rel = 'stylesheet'; l.href = new URL('./navidad.css', import.meta.url).href;
    document.head.appendChild(l);
  }
  aplicar();
  let t = 0;
  new MutationObserver(() => { if (!t) t = requestAnimationFrame(() => { t = 0; aplicar(); }); })
    .observe(document.body, { childList: true, subtree: true });
}
