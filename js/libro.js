import { montar, catalogo, porId, tarjeta, esc, q, foto, agregar, leerCarrito, pintarContador, pedirJson, aviso, WA, $, iconoLibro } from './sitio.js';
montar();
const app = $('#app');
const id = new URLSearchParams(location.search).get('id');
app.innerHTML = '<div style="padding:80px 48px;text-align:center;color:#5d6b78">Cargando…</div>';
let libros; try { libros = await catalogo(); } catch { app.innerHTML = '<div style="padding:80px 48px;text-align:center;color:#8c1d1d">No pudimos cargar el libro. Intenta de nuevo en un momento.</div>'; throw 0; }
const l = porId(libros, id);
if (!l) { app.innerHTML = '<div style="padding:80px 48px;text-align:center"><h1 style="font-family:\'Cormorant Garamond\',serif;font-size:42px">Ese libro ya no está disponible</h1><p><a class="btn" href="catalogo.html" style="background:#243444;color:#fff">Ver el catálogo</a></p></div>'; throw 0; }
document.title = `${l.titulo} | Librería Cristiana El Shaddai`;
{ const d = (l.descripcion || `${l.titulo}${l.autor ? ' de ' + l.autor : ''}. Disponible en Librería Cristiana El Shaddai, Coatepeque, Guatemala.`).replace(/\s+/g, ' ').slice(0, 155);
  const m = (sel, v) => document.querySelector(sel)?.setAttribute('content', v);
  m('meta[name=description]', d); m('meta[property="og:title"]', l.titulo); m('meta[property="og:description"]', d); m('meta[name="twitter:title"]', l.titulo);
  if (l.fotos?.[0]) { m('meta[property="og:image"]', foto(l.fotos[0], 800)); m('meta[name="twitter:image"]', foto(l.fotos[0], 800)); }
  document.querySelector('link[rel=canonical]')?.setAttribute('href', 'https://elshaddailibreria.com/libro.html?id=' + l.id); }
const nl = (s) => esc(s).replace(/\r\n|\r|\n/g, '<br>');
const agot = l.stock <= 0;
const enCarro = () => leerCarrito().find((i) => i.id === l.id)?.n || 0;
let cant = 1, idx = 0;
const FICHA = [['Autor', l.autor], ['Editorial', l.editorial], ['Categoría', l.categoria], ['ISBN', l.isbn], ['Versión', l.version], ['Tipo de Biblia', l.tipo_biblia], ['Tamaño', l.tamano_biblia], ['Tipo de impresión', l.tipo_impresion], ['Cubierta', l.cubierta], ['Páginas', l.paginas], ['Idioma', l.idioma], ['Dimensiones', l.dimensiones], ['Peso', l.peso]].filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '');
const estado = agot ? ['Agotado', '#8c1d1d', '#fdf0f0'] : l.stock <= 3 ? [`Últimas ${l.stock} unidades`, '#8a4b00', '#fff1dc'] : ['Disponible', '#2b6d46', '#eaf4ee'];
const wa = `https://wa.me/${WA}?text=${encodeURIComponent(`Hola, quiero información de "${l.titulo}"`)}`;
const rel = libros.filter((x) => x.id !== l.id && x.categoria === l.categoria && x.stock > 0).sort((a, b) => Math.abs((a.precio ?? 0) - (l.precio ?? 0)) - Math.abs((b.precio ?? 0) - (l.precio ?? 0))).slice(0, 4);

app.innerHTML = `<section class="pad" style="background:#fff;padding:28px 48px 56px"><div style="font-size:13px;color:#5d6b78;margin-bottom:24px"><a href="index.html">Inicio</a>  /  <a href="catalogo.html">Catálogo</a>  /  <a href="catalogo.html?categoria=${encodeURIComponent(l.categoria)}">${esc(l.categoria)}</a>  /  <span style="color:#13202c">${esc(l.titulo)}</span></div>
<div style="display:flex;flex-wrap:wrap;gap:48px;align-items:flex-start">
<div style="flex:1 1 420px;min-width:0;max-width:600px"><div style="aspect-ratio:4/4.4;border-radius:20px;background:#e6ecf1;display:flex;align-items:center;justify-content:center;overflow:hidden"><img id="grande" alt="${esc(l.titulo)}" style="width:100%;height:100%;object-fit:contain"></div>
<div id="mini" style="display:flex;gap:12px;margin-top:14px"></div></div>
<div style="flex:1 1 420px;min-width:0;display:flex;flex-direction:column;gap:18px">
<span style="font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#d97706;font-weight:700">${esc(l.categoria)}</span>
<h1 class="h2" style="margin:0;font-family:'Cormorant Garamond',serif;font-size:50px;font-weight:600;line-height:1.05;color:#13202c">${esc(l.titulo)}</h1>
${l.autor ? `<div style="color:#5d6b78;font-size:16px">${esc(l.autor)}${l.editorial ? ' · ' + esc(l.editorial) : ''}</div>` : ''}
<div style="display:flex;align-items:baseline;gap:12px">${l.precio == null ? '<span style="font-size:22px;color:#5d6b78">Consultar precio</span>' : `<span style="font-size:38px;font-weight:700;color:#13202c">${q(l.precio)}</span>`}${l.normal ? `<s style="font-size:20px;color:#7a8794">${q(l.normal)}</s>` : ''}</div>
<span style="align-self:flex-start;font-size:13px;font-weight:600;color:${estado[1]};background:${estado[2]};padding:6px 14px;border-radius:999px">${estado[0]}</span>
${l.descripcion ? `<p style="margin:0;line-height:1.7;color:#3d4a57;font-size:16px">${nl(l.descripcion)}</p>` : ''}
<div id="acciones"></div>
<a class="btn" href="${wa}" style="background:#fff;color:#13202c;border:1.5px solid #c3cfd9;min-height:52px">Consultar por WhatsApp</a>
</div></div></section>
${l.sobre_autor ? `<section class="pad" style="background:#f6f8fa;padding:48px 48px 8px"><h2 style="margin:0 0 12px;font-size:22px;color:#13202c">Sobre el autor</h2><p style="margin:0;max-width:820px;line-height:1.7;color:#3d4a57">${nl(l.sobre_autor)}</p></section>` : ''}
${FICHA.length ? `<section class="pad" style="background:#f6f8fa;padding:40px 48px 56px"><h2 style="margin:0 0 16px;font-size:22px;color:#13202c">Ficha técnica</h2><div style="background:#fff;border:1px solid #e3e9ef;border-radius:16px;max-width:820px">${FICHA.map(([k, v], i) => `<div style="display:flex;gap:16px;padding:13px 20px;${i ? 'border-top:1px solid #e8edf2' : ''}"><span style="flex:0 0 160px;color:#5d6b78;font-size:14px">${k}</span><b style="flex:1;font-size:14px;color:#13202c;font-weight:600">${esc(v)}</b></div>`).join('')}</div></section>` : ''}
${rel.length ? `<section class="pad" style="background:#f6f8fa;padding:8px 48px 72px"><h2 style="margin:0 0 18px;font-size:22px;color:#13202c">También te puede interesar</h2><div class="grid" style="display:grid;grid-template-columns:repeat(4,1fr);gap:20px">${rel.map((x) => tarjeta(x, 200)).join('')}</div></section>` : ''}`;

function galeria() {
  const f = l.fotos?.length ? l.fotos : [];
  $('#grande').src = f[idx] ? foto(f[idx], 1200) : '';
  if (!f[idx]) $('#grande').replaceWith(Object.assign(document.createElement('div'), { innerHTML: iconoLibro }));
  $('#mini').innerHTML = f.length > 1 ? f.map((u, i) => `<button data-i="${i}" style="flex:1;aspect-ratio:1;border-radius:12px;background:#e6ecf1;border:2px solid ${i === idx ? '#d97706' : 'transparent'};padding:0;overflow:hidden;cursor:pointer"><img src="${esc(foto(u, 300))}" alt="" style="width:100%;height:100%;object-fit:contain"></button>`).join('') : '';
}
$('#mini').onclick = (e) => { const b = e.target.closest('button'); if (b) { idx = Number(b.dataset.i); galeria(); } };
galeria();

function acciones() {
  const cont = $('#acciones');
  if (l.precio == null) { cont.innerHTML = '<div class="ok" style="background:#f1f6fa;color:#3d4a57;border-color:#d6dee5">Este libro no tiene precio en línea. Escríbenos por WhatsApp para cotizarlo.</div>'; return; }
  if (agot) {
    cont.innerHTML = `<div style="background:#f6f8fa;border:1px solid #e3e9ef;border-radius:16px;padding:20px;display:flex;flex-direction:column;gap:12px"><b style="color:#13202c">Avisarme cuando llegue</b><span style="font-size:14px;color:#5d6b78;line-height:1.5">Déjanos tu teléfono y te escribimos por WhatsApp cuando vuelva a haber.</span>
<input id="avN" class="campo" placeholder="Tu nombre (opcional)" autocomplete="name"><input id="avT" class="campo" placeholder="Tu teléfono" inputmode="tel" autocomplete="tel"><input id="avW" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">
<div id="avM"></div><button id="avB" class="btn" style="background:#243444;color:#fff;min-height:52px">Avisarme</button></div>`;
    $('#avB').onclick = async () => {
      const b = $('#avB'), m = $('#avM'); b.disabled = true; m.innerHTML = '';
      try { await pedirJson('/api/publico/avisos', { producto_id: l.id, nombre: $('#avN').value.trim(), telefono: $('#avT').value, web: $('#avW').value });
        m.innerHTML = '<div class="ok">¡Listo! Te avisaremos apenas llegue.</div>'; b.style.display = 'none'; }
      catch (e) { m.innerHTML = aviso(e.message); b.disabled = false; }
    };
    return;
  }
  const max = Math.min(l.stock, 99);
  const ya = enCarro();
  cont.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-top:6px"><div class="qty" style="display:flex;align-items:center;border:1px solid #d6dee5;border-radius:12px;min-height:52px"><button id="menos" aria-label="Menos" style="width:44px;height:50px;font-size:20px">−</button><b id="cant" style="width:36px;text-align:center">${cant}</b><button id="mas" aria-label="Más" style="width:44px;height:50px;font-size:20px">+</button></div>
<button id="add" class="btn" style="flex:1 1 220px;background:#2b6d46;color:#fff;min-height:52px">Agregar al carrito</button></div><div id="msg" style="margin-top:12px"></div>`;
  $('#menos').onclick = () => { cant = Math.max(1, cant - 1); $('#cant').textContent = cant; };
  $('#mas').onclick = () => { cant = Math.min(max, cant + 1); $('#cant').textContent = cant; };
  $('#add').onclick = () => {
    const sumado = enCarro() + cant;
    if (sumado > max) { $('#msg').innerHTML = aviso(`Solo hay ${max} disponibles${enCarro() ? ` y ya tienes ${enCarro()} en tu carrito` : ''}.`); return; }
    agregar(l.id, cant, max);
    $('#msg').innerHTML = '<div class="ok">Agregado al carrito. <a href="carrito.html" style="font-weight:700;text-decoration:underline">Ver carrito</a></div>';
  };
  if (ya) $('#msg').innerHTML = `<div class="ok">Ya tienes ${ya} en tu carrito. <a href="carrito.html" style="font-weight:700;text-decoration:underline">Ver carrito</a></div>`;
}
acciones();
if (!agot && l.precio != null) {
  document.body.classList.add('conCompra');
  const b = document.createElement('div'); b.id = 'barraCompra';
  b.innerHTML = `<div class="p"><b>${q(l.precio)}</b><span>${estado[0]}</span></div><button class="btn" id="addM" style="background:#2b6d46;color:#fff">Agregar al carrito</button>`;
  document.body.appendChild(b);
  $('#addM').onclick = () => { $('#add').click(); const t = $('#addM'); t.textContent = '✓ Agregado'; setTimeout(() => (t.textContent = 'Agregar al carrito'), 1600); };
}
