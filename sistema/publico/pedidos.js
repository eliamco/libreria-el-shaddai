// Agotados y por agotarse: lista para pedir a bodega.
import { reportePedido } from './reporte-pedido.js';
import { estado, api, h, q, plano, descargarCsv, cargarProductos, fechaCorta, leerPreferencia, guardarPreferencia } from './comun.js';

const cantidades = new Map(); // `${sucursal}-${id}` -> unidades que se van a pedir
let sucursal = null;
let limite = Number(leerPreferencia('limitePedido')) || 0;
let texto = '';

export async function pedidos(pantalla) {
  const [lista, dia] = await Promise.all([cargarProductos(), api('ventas')]);
  const { yo } = estado;
  const sucursales = yo.opciones.sucursales;
  sucursal ??= yo.sucursal_id || sucursales[0].id;
  const nombre = () => sucursales.find((s) => s.id === sucursal).nombre;
  const llave = (p) => `${sucursal}-${p.id}`;

  if (!pantalla('agotados', `<div class="pagina">
    <div class="encabezadoPagina conAcciones"><div><h1>Agotados</h1><p id="resumen"></p></div>
      <span class="fila"><button type="button" class="boton" id="copiar">Copiar pedido</button><button type="button" class="boton" id="descargar">Descargar Excel</button><button type="button" class="boton verde" id="reporte">Generar reporte PDF</button></span></div>
    <div class="filtroPedido">
      <span class="selector" role="group" aria-label="Sucursal">${sucursales.map((s) => `<button type="button" data-sucursal="${s.id}" aria-pressed="${s.id === sucursal}">${h(s.nombre)}</button>`).join('')}</span>
      <span class="selector" role="group" aria-label="Existencia">${[[0, 'Agotados'], [1, '1 o menos'], [2, '2 o menos']].map(([n, t]) => `<button type="button" data-limite="${n}" aria-pressed="${n === limite}">${t}</button>`).join('')}</span>
      <input id="buscarPedido" type="search" placeholder="Buscar" aria-label="Buscar" value="${h(texto)}">
    </div>
    <div id="mensaje" role="status"></div>
    <section class="bloque" id="listaPedido"></section></div>`)) return;

  const zona = document.getElementById('listaPedido');
  const visibles = () => lista.filter((p) => p.activo && p[`stock_${sucursal}`] <= limite
    && plano(`${p.id} ${p.titulo} ${p.autor} ${p.editorial} ${p.isbn}`).includes(plano(texto.trim())))
    .sort((a, b) => a.titulo.localeCompare(b.titulo, 'es'));
  // El pedido son las filas con cantidad, aunque la búsqueda las esté ocultando.
  const pedido = () => lista.filter((p) => cantidades.get(llave(p))).sort((a, b) => a.titulo.localeCompare(b.titulo, 'es'));
  const resumen = () => {
    const marcados = pedido();
    document.getElementById('resumen').textContent = `${visibles().length} productos · Pedido: ${marcados.length} productos, ${marcados.reduce((s, p) => s + cantidades.get(llave(p)), 0)} unidades`;
  };

  const pintar = () => {
    const filas = visibles();
    const otras = sucursales.filter((s) => s.id !== sucursal);
    zona.innerHTML = filas.length ? `<div class="tablaCaja"><table class="tabla pedido"><thead><tr><th class="num">Pedir</th><th>Producto</th><th class="num">Hay</th>${otras.map((s) => `<th class="num">${h(s.nombre)}</th>`).join('')}<th class="num precioPedido">Precio</th></tr></thead><tbody>${filas.map((p) => `<tr>
      <td class="num"><input type="number" min="0" max="999" inputmode="numeric" data-id="${p.id}" value="${cantidades.get(llave(p)) ?? ''}" aria-label="Unidades a pedir de ${h(p.titulo)}"></td>
      <td><a href="#/producto/${p.id}">${h(p.titulo)}</a><small>${h([`ID ${p.id}`, p.autor, p.editorial, p.isbn && `ISBN ${p.isbn}`].filter(Boolean).join(' · '))}</small></td>
      <td class="num ${p[`stock_${sucursal}`] ? '' : 'cero'}">${p[`stock_${sucursal}`]}</td>${otras.map((s) => `<td class="num">${p[`stock_${s.id}`]}</td>`).join('')}
      <td class="num precioPedido">${q(p.precio_vigente_centavos)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vacio">Sin productos en esta lista.</p>';
    zona.querySelectorAll('input[data-id]').forEach((i) => i.addEventListener('input', () => {
      const n = Math.min(999, Math.max(0, Math.floor(Number(i.value) || 0)));
      if (n) cantidades.set(`${sucursal}-${i.dataset.id}`, n); else cantidades.delete(`${sucursal}-${i.dataset.id}`);
      resumen();
    }));
    resumen();
  };

  const presionar = (grupo, boton) => document.querySelectorAll(`[${grupo}]`).forEach((o) => o.setAttribute('aria-pressed', String(o === boton)));
  document.querySelectorAll('[data-sucursal]').forEach((b) => b.addEventListener('click', () => { sucursal = Number(b.dataset.sucursal); presionar('data-sucursal', b); pintar(); }));
  document.querySelectorAll('[data-limite]').forEach((b) => b.addEventListener('click', () => { limite = Number(b.dataset.limite); guardarPreferencia('limitePedido', limite); presionar('data-limite', b); pintar(); }));
  document.getElementById('buscarPedido').addEventListener('input', (e) => { texto = e.target.value; pintar(); });

  // Con cantidades escritas sale solo el pedido; si no, toda la lista visible.
  const paraEnviar = () => (pedido().length ? pedido() : visibles());
  const mensaje = (clase, t) => { document.getElementById('mensaje').innerHTML = `<div class="${clase}">${h(t)}</div>`; };
  document.getElementById('descargar').addEventListener('click', () => descargarCsv(`pedido-${plano(nombre()).replace(/\s+/g, '-')}-${dia.hoy}.csv`, [
    ['ID', 'Título', 'Autor', 'Editorial', 'ISBN', `Existencia ${nombre()}`, 'Cantidad a pedir'],
    ...paraEnviar().map((p) => [p.id, p.titulo, p.autor, p.editorial, p.isbn, p[`stock_${sucursal}`], cantidades.get(llave(p)) ?? '']),
  ]));
  document.getElementById('copiar').addEventListener('click', async () => {
    if (!pedido().length) { mensaje('cajaAviso', 'Escriba las cantidades a pedir.'); return; }
    const salida = `Pedido a bodega · ${nombre()} · ${fechaCorta(dia.hoy)}\n${pedido().map((p) => `${cantidades.get(llave(p))} × ${p.titulo} (ID ${p.id}${p.isbn ? `, ISBN ${p.isbn}` : ''})`).join('\n')}`;
    try { await navigator.clipboard.writeText(salida); mensaje('cajaBien', 'Pedido copiado.'); } catch { mensaje('cajaError', 'No se pudo copiar.'); }
  });
  document.getElementById('reporte').addEventListener('click', async (e) => {
    const productos = paraEnviar();
    if (!productos.length) { mensaje('cajaAviso', 'Sin productos para el reporte.'); return; }
    const boton = e.currentTarget;
    boton.disabled = true;
    try {
      await reportePedido({ productos, cantidades, sucursalId: sucursal, sucursal: nombre(), fecha: dia.hoy, genero: yo.nombre });
      mensaje('cajaBien', 'Reporte generado.');
    } catch { mensaje('cajaError', 'No se pudo generar el reporte. Intente otra vez.'); }
    boton.disabled = false;
  });
  pintar();
}
