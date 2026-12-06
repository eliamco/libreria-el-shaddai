// Pantalla de Vender y de Entradas: escanear o buscar, juntar varios productos y confirmar.
import { estado, api, h, q, portada, icono, coincide, cargarProductos, nuevaClave, firma, leerFirma, sucursalElegida, selectorSucursal, PAGOS } from './comun.js';
import { encenderCamara, apagarCamara, opcionesCamara, ajustarCamara, isbn13 } from './camara.js';

// Lo que va en la lista se conserva aunque se cambie de pantalla.
const nuevaLista = () => ({ items: new Map(), clave: nuevaClave(), sucursal: null, pago: 'efectivo' });
const listas = { venta: nuevaLista(), entrada: nuevaLista() };
let dueno = null;

export async function mostrador(marco, tipo, vigente) {
  await cargarProductos();
  if (!vigente()) return;
  const { yo } = estado;
  // Si entra otro usuario, empieza con las listas vacías.
  if (dueno !== yo.id) { listas.venta = nuevaLista(); listas.entrada = nuevaLista(); dueno = yo.id; }
  const venta = tipo === 'venta';
  const lista = listas[tipo];
  lista.sucursal = sucursalElegida(lista.sucursal);
  const activos = estado.lista.filter((p) => p.activo);

  if (!marco(venta ? 'vender' : 'entradas', `<div class="pagina">
    <div class="encabezadoPagina"><h1>${venta ? 'Registrar venta' : 'Entrada de mercadería'}</h1></div>
    <div id="resultado"></div>
    <div class="mostrador">
      <div class="apilado">
        <section class="bloque">
          <div class="visor" id="visor">
            <video id="video" muted playsinline></video>
            <div class="guia"></div>
            <div class="herramientasCamara" id="herramientasCamara"></div>
            <button type="button" class="boton verde grande" id="escanear">${icono('camara')}Escanear código</button>
            <button type="button" class="cerrarCamara" id="cerrar" aria-label="Cerrar cámara"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
          </div>
          <div id="encontrado" aria-live="polite"></div>
          <label class="grupoBusqueda conBorde">${icono('buscar')}<input id="buscar" placeholder="Buscar por nombre, autor, precio o ISBN" autocomplete="off" aria-label="Buscar producto"></label>
          <div id="coincidencias"></div>
        </section>
      </div>
      <form class="tarjeta carrito" id="carrito"></form>
    </div></div>`)) return;

  const $ = (id) => document.getElementById(id);
  const stockDe = (p) => p[`stock_${lista.sucursal}`];
  const fila = (p, boton) => `<div class="opcion">${portada(p.imagen, 'miniPortada')}
    <span class="datos"><b>${h(p.titulo)}</b><small>${h(p.autor || 'No especificado')} · ID ${p.id}</small><small class="${stockDe(p) ? '' : 'cero'}">${stockDe(p)} en esta sucursal</small></span>
    <span class="lado"><b>${q(p.precio_vigente_centavos)}</b>${boton}</span></div>`;
  const botonAgregar = (p, texto) => (venta && p.precio_vigente_centavos === null
    ? '<span class="estadoLibro agotado">Sin precio</span>'
    : `<button type="button" class="boton verde" data-agregar="${p.id}">${texto}</button>`);

  function pintarCarrito(error = '') {
    const form = $('carrito');
    const guardado = { quien: form.elements.quien?.value, pin: form.elements.pin?.value, nota: form.elements.nota?.value };
    const renglones = [...lista.items].map(([id, n]) => ({ p: activos.find((x) => x.id === id), n })).filter((r) => r.p);
    const total = renglones.reduce((s, r) => s + (r.p.precio_vigente_centavos ?? 0) * r.n, 0);
    const unidades = renglones.reduce((s, r) => s + r.n, 0);
    form.innerHTML = `<h2>${venta ? 'Esta venta' : 'Lo que llegó'}</h2>
      ${selectorSucursal(lista.sucursal)}
      ${renglones.length ? renglones.map(({ p, n }) => `<div class="renglonCarrito">
          <span class="datos"><b>${h(p.titulo)}</b><small>${venta ? `${q(p.precio_vigente_centavos)} c/u` : `ID ${p.id} · hay ${stockDe(p)}`}${venta && p.precio_vigente_centavos !== p.precio_centavos ? ` · oferta (antes ${q(p.precio_centavos)})` : ''}</small>
          ${venta && n > stockDe(p) ? `<small class="cero">El sistema tiene ${stockDe(p)}. Se puede vender; quedará en Por revisar.</small>` : ''}</span>
          <span class="cantidad"><button type="button" data-menos="${p.id}" aria-label="Quitar uno">−</button><b>${n}</b><button type="button" data-mas="${p.id}" aria-label="Agregar uno">+</button></span>
          ${venta ? `<b class="importe">${q(p.precio_vigente_centavos * n)}</b>` : ''}</div>`).join('')
        : '<p class="vacio">Sin productos agregados.</p>'}
      ${venta ? `<div class="total"><span>Total</span><strong>${q(total)}</strong></div>
        <div class="pagos" role="radiogroup" aria-label="Forma de pago">${Object.entries(PAGOS).map(([v, t]) => `<label><input type="radio" name="pago" value="${v}" ${v === lista.pago ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>`
        : `<div class="total"><span>Unidades</span><strong>${unidades}</strong></div><label>Nota (opcional)<input name="nota" maxlength="200" placeholder="Proveedor, factura..." value="${h(guardado.nota)}"></label>`}
      ${firma()}
      ${error ? `<div class="cajaError" role="alert">${h(error)}</div>` : ''}
      <button class="boton verde grande ancho" id="confirmar" ${renglones.length ? '' : 'disabled'}>${venta ? 'Confirmar venta' : 'Sumar al inventario'}</button>`;
    if (guardado.quien) form.elements.quien.value = guardado.quien;
    if (guardado.pin) form.elements.pin.value = guardado.pin;
  }

  function agregar(id) {
    lista.items.set(id, (lista.items.get(id) ?? 0) + 1);
    $('encontrado').innerHTML = '';
    $('coincidencias').innerHTML = '';
    $('buscar').value = '';
    $('resultado').innerHTML = '';
    $('escanear').innerHTML = `${icono('camara')}Escanear otro`;
    pintarCarrito();
  }

  function leido(codigo) {
    $('visor').classList.remove('encendido');
    const iguales = activos.filter((p) => p.isbn && isbn13(p.isbn) === isbn13(codigo));
    $('encontrado').innerHTML = iguales.length
      ? `<div class="hallazgo"><p class="etiqueta">Código ${h(codigo)} · ${iguales.length > 1 ? 'hay varios con este número, elige el correcto' : '¿Es este?'}</p>
          ${iguales.map((p) => fila(p, botonAgregar(p, 'Sí, agregar'))).join('')}
          <button type="button" class="boton" data-noes>No es este, buscar por nombre</button></div>`
      : `<div class="hallazgo"><p class="etiqueta">Código ${h(codigo)}</p><p>No hay ningún producto con ese número. Búscalo por nombre, autor o precio.</p>
          <button type="button" class="boton" data-nuevo="${h(codigo)}">No está registrado: crearlo</button></div>`;
    if (!iguales.length) $('buscar').focus({ preventScroll: true });
  }

  $('escanear').addEventListener('click', async () => {
    $('encontrado').innerHTML = '';
    $('visor').classList.add('encendido');
    try {
      await encenderCamara($('video'), leido);
      const op = opcionesCamara();
      let valor = op.zoom ? op.zoom.valor : 1;
      const salto = op.zoom ? Math.max(op.zoom.paso, (op.zoom.max - op.zoom.min) / 8) : 0;
      $('herramientasCamara').innerHTML = (op.linterna ? '<button type="button" class="botonCamara" id="linterna" aria-pressed="false" aria-label="Linterna"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M13 2 4 14h6l-1 8 9-12h-6z"/></svg></button>' : '')
        + (op.zoom ? `<div class="zoomCamara" role="group" aria-label="Acercar"><button type="button" class="botonCamara" id="zoomMenos" aria-label="Alejar">−</button><output id="zoomValor">${valor.toFixed(1)}×</output><button type="button" class="botonCamara" id="zoomMas" aria-label="Acercar">+</button></div>` : '');
      $('linterna')?.addEventListener('click', (e) => {
        const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
        e.currentTarget.setAttribute('aria-pressed', String(on));
        ajustarCamara({ torch: on });
      });
      const mover = (paso) => {
        valor = Math.min(op.zoom.max, Math.max(op.zoom.min, valor + paso));
        $('zoomValor').textContent = `${valor.toFixed(1)}×`;
        ajustarCamara({ zoom: valor });
      };
      $('zoomMenos')?.addEventListener('click', () => mover(-salto));
      $('zoomMas')?.addEventListener('click', () => mover(salto));
    } catch (error) {
      $('visor').classList.remove('encendido');
      $('encontrado').innerHTML = `<div class="cajaAviso">${h(error.message)}</div>`;
    }
  });
  $('cerrar').addEventListener('click', () => { apagarCamara(); $('visor').classList.remove('encendido'); });

  $('buscar').addEventListener('input', (e) => {
    const texto = e.target.value.trim();
    const hallados = texto ? activos.filter((p) => coincide(p, texto)) : [];
    $('coincidencias').innerHTML = !texto ? '' : hallados.slice(0, 8).map((p) => fila(p, botonAgregar(p, 'Agregar'))).join('')
      + (hallados.length > 8 ? `<p class="subInfo">Hay ${hallados.length}. Escribe algo más para acortar la lista.</p>` : '')
      || '<p class="vacio">Sin resultados.</p>';
  });

  $('visor').closest('.mostrador').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.agregar) agregar(Number(d.agregar));
    else if (d.mas) { const id = Number(d.mas); lista.items.set(id, lista.items.get(id) + 1); pintarCarrito(); }
    else if (d.menos) {
      const id = Number(d.menos);
      if (lista.items.get(id) > 1) lista.items.set(id, lista.items.get(id) - 1); else lista.items.delete(id);
      pintarCarrito();
    } else if ('noes' in d) { $('encontrado').innerHTML = ''; $('buscar').focus(); }
    else if (d.nuevo) { estado.isbnNuevo = d.nuevo; location.hash = '#/nuevo'; }
  });

  const form = $('carrito');
  form.addEventListener('change', (e) => {
    if (e.target.name === 'sucursal') { lista.sucursal = Number(e.target.value); pintarCarrito(); }
    if (e.target.name === 'pago') lista.pago = e.target.value;
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const items = [...lista.items].map(([producto_id, cantidad]) => ({ producto_id, cantidad }));
    const total = items.reduce((s, i) => s + (activos.find((p) => p.id === i.producto_id)?.precio_vigente_centavos ?? 0) * i.cantidad, 0);
    const datos = { clave: lista.clave, sucursal_id: lista.sucursal, items, quien: leerFirma(form) };
    if (venta) Object.assign(datos, { forma_pago: lista.pago, total_esperado: total });
    else datos.nota = form.elements.nota.value;
    $('confirmar').disabled = true;
    try {
      const r = await api(venta ? 'ventas' : 'entradas', 'POST', datos);
      listas[tipo] = nuevaLista();
      listas[tipo].sucursal = lista.sucursal;
      const mensaje = venta ? (r.repetida ? `Esa venta ya estaba guardada: #${r.id} por ${q(r.total_centavos)}. Revísala en Ventas antes de cobrar de nuevo.` : `Venta #${r.id} guardada por ${q(r.total_centavos)}.`) : r.repetida ? 'Esa entrada ya estaba guardada.' : `Se sumaron ${r.unidades} unidades al inventario.`;
      await mostrador(marco, tipo, vigente);
      if (!vigente()) return;
      document.getElementById('resultado').innerHTML = `<div class="cajaBien" role="status">${mensaje}</div>${(r.avisos ?? []).map((a) => `<div class="cajaAviso">${h(a)}</div>`).join('')}`;
      window.scrollTo(0, 0);
    } catch (error) {
      if (error.estado === 409) { await cargarProductos(); activos.splice(0, activos.length, ...estado.lista.filter((p) => p.activo)); }
      if (vigente()) pintarCarrito(error.message);
    }
  });

  pintarCarrito();
}
