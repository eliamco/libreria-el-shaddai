// Catálogo (como el de la página) y ficha de cada producto.
import { estado, api, h, q, monto, precio, portada, icono, coincide, cargarProductos, firma, leerFirma, descargarCsv, leerPreferencia, guardarPreferencia } from './comun.js';
import { panelExistencias, activarExistencias } from './existencias.js';
import { editorFotos, subirAqui, activarFotos } from './fotos.js';

export const filtros = { q: '', categoria: '', sucursal: '', estado: '', orden: 'id', pagina: 1 };
const POR_PAGINA = 24;
let vista = leerPreferencia('vista') === 'lista' ? 'lista' : 'tarjetas';

const tabla = (lista, stock) => `<div class="tablaCaja"><table class="tabla"><thead><tr><th>ID</th><th>Producto</th><th class="num">Precio</th>${estado.yo.opciones.sucursales.map((s) => `<th class="num">${h(s.nombre)}</th>`).join('')}<th>Estado</th></tr></thead><tbody>${lista.map((p) => `<tr>
  <td>${p.id}</td><td><a href="#/producto/${p.id}">${h(p.titulo)}</a><small>${h([p.autor, p.editorial].filter(Boolean).join(' · '))}</small></td>
  <td class="num">${q(p.precio_vigente_centavos)}</td>${estado.yo.opciones.sucursales.map((s) => `<td class="num ${p[`stock_${s.id}`] ? '' : 'cero'}">${p[`stock_${s.id}`]}</td>`).join('')}
  <td><span class="estadoLibro ${!p.activo || !stock(p) ? 'agotado' : 'disponible'}">${!p.activo ? 'Desactivado' : stock(p) ? 'Disponible' : 'Agotado'}</span></td></tr>`).join('')}</tbody></table></div>`;

function exportar() {
  const sucursales = estado.yo.opciones.sucursales;
  descargarCsv('inventario-el-shaddai.csv', [
    ['ID', 'Título', 'Autor', 'Editorial', 'ISBN', 'Categoría', 'Precio (Q)', ...sucursales.map((s) => s.nombre), 'Total'],
    ...filtrar().resultado.map((p) => [p.id, p.titulo, p.autor, p.editorial, p.isbn, p.categoria, monto(p.precio_vigente_centavos), ...sucursales.map((s) => p[`stock_${s.id}`]), p.stock_total]),
  ]);
}

function filtrar() {
  const stock = (p) => (filtros.sucursal ? p[`stock_${filtros.sucursal}`] : p.stock_total);
  const resultado = estado.lista.filter((p) => {
    if (!coincide(p, filtros.q)) return false;
    if (filtros.categoria && p.categoria !== filtros.categoria) return false;
    if (filtros.estado === 'desactivado') return !p.activo;
    if (!p.activo) return false;
    if (filtros.estado === 'disponible') return stock(p) > 0;
    if (filtros.estado === 'agotado') return stock(p) === 0;
    if (filtros.estado === 'pendiente') return p.pendientes > 0;
    if (filtros.estado === 'oculto') return !p.visible_web || !p.imagen;
    return true;
  });
  const orden = { id: (a, b) => a.id - b.id, titulo: (a, b) => a.titulo.localeCompare(b.titulo, 'es'), precio: (a, b) => (a.precio_vigente_centavos ?? 0) - (b.precio_vigente_centavos ?? 0), stock: (a, b) => stock(a) - stock(b) };
  return { resultado: resultado.sort(orden[filtros.orden]), stock };
}

const tarjeta = (p, n) => `<a class="libro" href="#/producto/${p.id}">
  <div class="contenedorPortada">${portada(p.imagen)}
    ${p.precio_vigente_centavos !== p.precio_centavos ? '<span class="cinta">Oferta</span>' : ''}
    ${p.pendientes ? `<span class="marcaRevisar" title="Por revisar">${icono('alerta')}</span>` : ''}</div>
  <h3>${h(p.titulo)}</h3>
  <p class="autor">${h(p.autor || 'No especificado')}</p>
  <p class="editorial">${h(p.editorial || p.categoria || '')} · ID ${p.id}</p>
  <div class="precio">${precio(p.precio_vigente_centavos)}</div>
  ${p.precio_vigente_centavos !== p.precio_centavos ? `<s class="antes">${q(p.precio_centavos)}</s>` : ''}
  <div class="estadoWrapper"><span class="estadoLibro ${!p.activo || !n ? 'agotado' : 'disponible'}">${!p.activo ? 'Desactivado' : n ? `${n} disponible${n === 1 ? '' : 's'}` : 'Agotado'}</span></div></a>`;

function pintar() {
  const { resultado, stock } = filtrar();
  const paginas = Math.max(1, Math.ceil(resultado.length / POR_PAGINA));
  filtros.pagina = Math.min(filtros.pagina, paginas);
  const trozo = resultado.slice((filtros.pagina - 1) * POR_PAGINA, filtros.pagina * POR_PAGINA);
  document.getElementById('contador').textContent = `${resultado.length} producto${resultado.length === 1 ? '' : 's'}`;
  document.getElementById('catalogo').className = vista;
  document.getElementById('catalogo').innerHTML = (trozo.length ? (vista === 'lista' ? tabla(trozo, stock) : trozo.map((p) => tarjeta(p, stock(p))).join('')) : '')
    || '<div class="sinResultados"><h3>Sin resultados</h3></div>';
  const numeros = Array.from({ length: paginas }, (_, i) => i + 1);
  document.getElementById('paginacion').innerHTML = paginas > 1
    ? numeros.map((n) => `<button type="button" data-p="${n}" class="${n === filtros.pagina ? 'paginaActiva' : ''}">${n}</button>`).join('') : '';
  document.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => { filtros.pagina = Number(b.dataset.p); pintar(); window.scrollTo(0, 0); }));
}

export async function productos(marco) {
  await cargarProductos();
  const { yo } = estado;
  const opciones = (pares, actual) => pares.map(([v, t]) => `<option value="${h(v)}" ${String(v) === String(actual) ? 'selected' : ''}>${h(t)}</option>`).join('');
  const activos = ['categoria', 'sucursal', 'estado'].filter((c) => filtros[c]).length;
  if (!marco('productos', `
    <form id="filtros" class="barraFiltros">
      <div class="barraFiltrosInterna">
        <label class="grupoBusqueda">${icono('buscar')}<input name="q" value="${h(filtros.q)}" placeholder="Buscar por título, autor, ISBN o precio..." autocomplete="off" aria-label="Buscar"></label>
        <button type="button" class="botonFiltro" id="botonFiltro">Filtros${activos ? ` (${activos})` : ''} <span>▾</span></button>
        <div class="panelFiltros oculto" id="panelFiltros">
          <label>Categoría<select name="categoria">${opciones([['', 'Todas las categorías'], ...yo.opciones.categorias.map((c) => [c, c])], filtros.categoria)}</select></label>
          <label>Sucursal<select name="sucursal">${opciones([['', 'Las dos'], ...yo.opciones.sucursales.map((s) => [s.id, s.nombre])], filtros.sucursal)}</select></label>
          <label>Estado<select name="estado">${opciones([['', 'Todos'], ['disponible', 'Disponibles'], ['agotado', 'Agotados'], ['pendiente', 'Por revisar'], ['oculto', 'No salen en la web'], ['desactivado', 'Desactivados']], filtros.estado)}</select></label>
          <label>Ordenar por<select name="orden">${opciones([['id', 'ID'], ['titulo', 'Título'], ['precio', 'Precio'], ['stock', 'Existencias']], filtros.orden)}</select></label>
        </div>
      </div>
    </form>
    <div class="encabezadoCatalogo"><p id="contador"></p><span class="fila"><span class="selector" role="group" aria-label="Cómo ver el catálogo">${[['tarjetas', 'Tarjetas'], ['lista', 'Lista']].map(([v, t]) => `<button type="button" data-vista="${v}" aria-pressed="${vista === v}">${t}</button>`).join('')}</span>${yo.jefatura ? '<button type="button" class="boton" id="exportar">Descargar Excel</button><a class="boton" href="#/fotos">Cargar varias fotos</a>' : ''}<a class="boton verde" href="#/nuevo">${icono('mas')}Nuevo producto</a></span></div>
    <section id="catalogo"></section><div id="paginacion" class="paginacion"></div>`)) return;
  const form = document.getElementById('filtros');
  document.getElementById('botonFiltro').addEventListener('click', () => document.getElementById('panelFiltros').classList.toggle('oculto'));
  form.addEventListener('input', () => { Object.assign(filtros, Object.fromEntries(new FormData(form)), { pagina: 1 }); pintar(); });
  form.addEventListener('submit', (e) => e.preventDefault());
  document.getElementById('exportar')?.addEventListener('click', exportar);
  document.querySelectorAll('[data-vista]').forEach((b) => b.addEventListener('click', () => {
    vista = b.dataset.vista;
    guardarPreferencia('vista', vista);
    document.querySelectorAll('[data-vista]').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
    pintar();
  }));
  pintar();
}

export async function ficha(marco, id) {
  const datos = id ? await api(`productos/${id}`) : { producto: { idioma: 'Español', visible_web: 1, activo: 1 }, imagenes: [], existencias: [], pendientes: [] };
  if (!id) await cargarProductos();
  const { yo } = estado;
  const p = datos.producto;
  if (!id && estado.isbnNuevo) { p.isbn = estado.isbnNuevo; estado.isbnNuevo = null; }
  const puede = !id || yo.jefatura;
  const o = yo.opciones;
  const campo = (nombre, texto, valor, extra = '', clase = '') => `<label class="${clase}">${texto}<input name="${nombre}" value="${h(valor)}" ${extra}></label>`;
  const conLista = (nombre, texto, valores) => `${campo(nombre, texto, p[nombre], `list="l-${nombre}" autocomplete="off"`)}<datalist id="l-${nombre}">${valores.map((v) => `<option value="${h(v)}">`).join('')}</datalist>`;
  const deLista = (nombre) => (o.listas[nombre] ?? []).map((l) => l.valor);
  const sucursales = o.sucursales.filter((s) => yo.rol !== 'telefono' || s.id === yo.sucursal_id);
  const enOferta = id && p.precio_vigente_centavos !== p.precio_centavos;

  const resumen = id ? `<section class="resumenProducto">
      <div class="galeria"><div class="imagenPrincipal">${!datos.imagenes.length && yo.jefatura ? subirAqui() : portada(datos.imagenes[0]?.url, 'imagenGrande')}</div>
        ${datos.imagenes.length > 1 ? `<div class="miniaturas">${datos.imagenes.map((i) => `<button type="button" data-foto="${h(i.url)}">${portada(i.url, 'miniatura')}</button>`).join('')}</div>` : ''}
        ${!datos.imagenes.length || !p.visible_web ? `<p class="marcas">${datos.imagenes.length ? '' : '<span class="estadoLibro agotado">Sin foto</span>'}<span class="estadoLibro agotado">No visible en la web</span></p>` : ''}</div>
      <div class="tarjeta">
        <span class="categoriaSuperior">${h(p.categoria || 'Sin categoría')}</span>
        <h1>${h(p.titulo)}</h1>
        <p class="subInfo">${h(p.autor || 'Autor no especificado')}</p>
        <p class="subInfo">ID ${p.id}${p.isbn ? ` · ISBN ${h(p.isbn)}` : ''}</p>
        <div class="precioDetalle">${precio(p.precio_vigente_centavos)}${enOferta ? `<s class="antes">${q(p.precio_centavos)}</s><span class="cinta fija">Oferta</span>` : ''}</div>
        <div class="existencias">${datos.existencias.map((e) => `<div><span>${h(e.nombre)}</span><b class="${e.cantidad ? '' : 'cero'}">${e.cantidad}</b></div>`).join('')}</div>
      </div></section>` : `<div class="encabezadoPagina"><h1>Producto nuevo</h1></div>`;

  if (!marco(id ? 'productos' : '-', `<div class="pagina">
    <a href="#/productos" class="volverChip">← Volver al catálogo</a>
    ${estado.aviso}
    ${datos.pendientes.length ? `<div class="bloque revisar"><h2>Por revisar</h2>${datos.pendientes.map((x) => `<div class="linea"><span>${h(x.detalle)}</span>${yo.jefatura ? `<button type="button" class="boton" data-resolver="${x.id}">Marcar revisado</button>` : ''}</div>`).join('')}</div>` : ''}
    ${resumen}
    ${id && yo.jefatura ? panelExistencias(datos.existencias) : ''}
    ${id && yo.jefatura ? editorFotos(datos.imagenes) : ''}
    <form id="ficha"><fieldset ${puede ? '' : 'disabled'}>
      <section class="bloque"><h2>Datos principales</h2><div class="rejilla">
        ${campo('titulo', 'Título *', p.titulo, 'required', 'doble')}
        ${campo('autor', 'Autor', p.autor)}
        ${conLista('editorial', 'Editorial', deLista('editorial'))}
        ${yo.jefatura ? `${campo('categoria', 'Categoría', p.categoria, 'list="l-cat" autocomplete="off"')}<datalist id="l-cat">${o.categorias.map((c) => `<option value="${h(c)}">`).join('')}</datalist>`
          : `<label>Categoría<select name="categoria"><option value="">Sin categoría</option>${o.categorias.map((c) => `<option ${c === p.categoria ? 'selected' : ''}>${h(c)}</option>`).join('')}</select></label>`}
        ${campo('precio', 'Precio (Q)', monto(p.precio_centavos), 'inputmode="decimal"')}
        ${campo('isbn', 'ISBN (el de atrás del libro)', p.isbn, 'inputmode="numeric"')}
      </div><div id="isbn-aviso"></div></section>
      ${id && yo.jefatura ? `<section class="bloque"><h2>Oferta</h2><div class="rejilla">${campo('precio_oferta', 'Precio de oferta (Q)', monto(p.precio_oferta_centavos), 'inputmode="decimal" placeholder="Vacío si no hay"')}${campo('oferta_hasta', 'Oferta hasta (opcional)', p.oferta_hasta, 'type="date"')}</div></section>` : ''}
      ${!id ? `<section class="bloque"><h2>Unidades que ingresan</h2><div class="rejilla">${sucursales.map((s) => campo(`unidades_${s.id}`, h(s.nombre), '', 'type="number" min="0" inputmode="numeric" placeholder="0"')).join('')}</div></section>` : ''}
      <section class="bloque"><h2>Ficha técnica</h2><div class="rejilla">
        ${campo('dimensiones', 'Dimensiones', p.dimensiones)}${campo('peso', 'Peso', p.peso)}
        ${conLista('cubierta', 'Cubierta', deLista('cubierta'))}${campo('paginas', 'Número de páginas', p.paginas, 'inputmode="numeric"')}
        ${conLista('idioma', 'Idioma', deLista('idioma'))}${conLista('version', 'Versión', deLista('version'))}
        ${conLista('tipo_biblia', 'Tipo de Biblia', deLista('tipo_biblia'))}${conLista('tamano_biblia', 'Tamaño de Biblia', deLista('tamano_biblia'))}
        ${conLista('tipo_impresion', 'Tipo de impresión', deLista('tipo_impresion'))}
      </div></section>
      <section class="bloque"><h2>Textos</h2><div class="apilado">
        <label>Descripción<textarea name="descripcion" rows="5">${h(p.descripcion)}</textarea></label>
        <label>Sobre el autor<textarea name="sobre_autor" rows="3">${h(p.sobre_autor)}</textarea></label></div></section>
      ${id && yo.jefatura ? `<section class="bloque"><h2>Publicación</h2><label class="marcar"><input type="checkbox" name="visible_web" ${p.visible_web ? 'checked' : ''}>Visible en la página web</label><label class="marcar"><input type="checkbox" name="activo" ${p.activo ? 'checked' : ''}>Producto activo</label></section>` : ''}
      ${!id && yo.rol === 'telefono' ? `<section class="bloque">${firma()}</section>` : ''}
      <div id="error"></div>
      ${puede ? `<button class="boton verde grande" id="guardar">${id ? 'Guardar cambios' : 'Crear producto'}</button>` : '<p class="cajaAviso">Solo jefatura puede cambiar fichas y precios.</p>'}
    </fieldset></form></div>`)) return;
  estado.aviso = '';

  const form = document.getElementById('ficha');
  const isbnCambiado = () => {
    const isbn = form.elements.isbn.value.replace(/[\s-]/g, '');
    const iguales = isbn ? estado.lista.filter((x) => x.isbn === isbn && x.id !== p.id) : [];
    document.getElementById('isbn-aviso').innerHTML = iguales.length
      ? `<div class="cajaAviso">Ya hay productos con ese ISBN: ${iguales.map((x) => `<a href="#/producto/${x.id}">ID ${x.id} · ${h(x.titulo)} · ${q(x.precio_centavos)}</a>`).join(', ')}. Si es el mismo libro, no lo crees otra vez: usa Entradas.</div>` : '';
  };
  if (!id) { form.elements.isbn.addEventListener('change', isbnCambiado); isbnCambiado(); }

  if (id && yo.jefatura) {
    // Al cambiar fotos o existencias se vuelve a pintar la ficha; lo escrito y sin guardar se conserva.
    const repintar = async () => {
      const escrito = [...new FormData(form)];
      const marcas = ['visible_web', 'activo'].map((n) => [n, form.elements[n]?.checked]);
      const y = window.scrollY;
      await ficha(marco, id);
      const nuevo = document.getElementById('ficha');
      if (!nuevo) return;
      for (const [nombre, valor] of escrito) if (nuevo.elements[nombre]) nuevo.elements[nombre].value = valor;
      for (const [nombre, valor] of marcas) if (nuevo.elements[nombre]) nuevo.elements[nombre].checked = valor;
      window.scrollTo(0, y);
    };
    activarFotos(document, id, repintar);
    activarExistencias(id, datos.existencias, repintar);
  }
  document.querySelectorAll('[data-foto]').forEach((b) => b.addEventListener('click', () => { document.querySelector('.imagenPrincipal img').src = b.dataset.foto; }));
  document.querySelectorAll('[data-resolver]').forEach((b) => b.addEventListener('click', async () => {
    await api(`pendientes/${b.dataset.resolver}/resolver`, 'POST', {});
    ficha(marco, id);
  }));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    d.visible_web = form.elements.visible_web?.checked ?? Boolean(p.visible_web);
    d.activo = form.elements.activo?.checked ?? Boolean(p.activo);
    d.unidades = Object.fromEntries(sucursales.map((s) => [s.id, d[`unidades_${s.id}`]]));
    d.quien = leerFirma(form);
    d.actualizado_en = p.actualizado_en;
    const boton = document.getElementById('guardar');
    boton.disabled = true;
    try {
      const r = await api(id ? `productos/${id}` : 'productos', id ? 'PUT' : 'POST', d);
      estado.aviso = `<div class="cajaBien" role="status">${r.sinCambios ? 'No había cambios.' : 'Guardado.'}</div>${r.avisos.map((a) => `<div class="cajaAviso">${h(a)}</div>`).join('')}`;
      estado.yo = await api('yo');
      if (id) { await ficha(marco, id); window.scrollTo(0, 0); } else location.hash = `#/producto/${r.id}`;
    } catch (error) {
      document.getElementById('error').innerHTML = `<div class="cajaError" role="alert">${h(error.message)}</div>`;
      boton.disabled = false;
    }
  });
}
