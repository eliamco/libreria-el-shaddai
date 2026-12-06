// Tablero de entrada: lo de hoy, la semana y lo que necesita atención.
import { estado, api, h, q, numero, icono, cargarProductos, PAGOS } from './comun.js';
import { filtros } from './productos.js';
import { barras, activarBarras, sumarDias } from './reportes.js';

export async function inicio(pantalla) {
  const { yo } = estado;
  const [lista, dia, web] = await Promise.all([cargarProductos(), api('ventas'), api('pedidos?estado=nuevo')]);
  const abiertosWeb = ['nuevo', 'confirmado', 'preparando', 'enviado', 'listo'].reduce((s, e) => s + (web.conteos[e] ?? 0), 0);
  const semana = yo.jefatura ? await api(`reportes?desde=${sumarDias(dia.hoy, -6)}&hasta=${dia.hoy}`) : null;
  const activos = lista.filter((p) => p.activo);
  const fecha = new Intl.DateTimeFormat('es-GT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Guatemala' }).format(new Date());

  const cifra = (valor, texto, simbolo, destino, estadoFiltro) => `<a class="indicador" href="${destino}" ${estadoFiltro === undefined ? '' : `data-estado="${estadoFiltro}"`}>${icono(simbolo)}<span><b>${valor}</b><small>${texto}</small></span></a>`;
  const aviso = (n, texto, destino, estadoFiltro) => `<a class="linea aviso" href="${destino}" ${estadoFiltro ? `data-estado="${estadoFiltro}"` : ''}><span>${texto}</span><b class="${n ? 'conteo' : 'conteo cero2'}">${numero(n)}</b></a>`;
  const resumenVenta = (v) => `${v.items[0].titulo}${v.items.length > 1 ? ` y ${v.items.length - 1} más` : ''}`;

  const ultimas = `<section class="bloque"><div class="tituloBloque"><h2>Últimas ventas de hoy</h2><a class="enlace" href="#/ventas">Ver todas</a></div>
    ${dia.ventas.length ? dia.ventas.slice(0, 5).map((v) => `<div class="linea ${v.anulada_en ? 'tachada' : ''}"><span class="recortar"><b>${h(resumenVenta(v))}</b><small>${v.hora.slice(0, 5)} · ${h(v.vendio)} · ${h(v.sucursal)} · ${PAGOS[v.forma_pago]}${v.anulada_en ? ' · Anulada' : ''}</small></span><b class="importe">${q(v.total_centavos)}</b></div>`).join('')
      : '<p class="subInfo">Todavía no hay ventas hoy.</p>'}</section>`;

  const atencion = `<section class="bloque"><h2>Requiere atención</h2>
    ${aviso(web.conteos.nuevo ?? 0, 'Pedidos web nuevos', '#/ordenes')}
    ${abiertosWeb > (web.conteos.nuevo ?? 0) ? aviso(abiertosWeb - (web.conteos.nuevo ?? 0), 'Pedidos web en proceso', '#/ordenes') : ''}
    ${yo.jefatura ? aviso(activos.filter((p) => p.pendientes).length, 'Productos con pendientes', '#/pendientes') : ''}
    ${aviso(activos.filter((p) => !p.stock_total).length, 'Agotados en las dos sucursales', '#/agotados')}
    ${aviso(activos.filter((p) => !p.visible_web || !p.imagen).length, 'No salen en la página web', '#/productos', 'oculto')}</section>`;

  if (!pantalla('', `
    <section class="portadaInicio">
      <div><p class="lema">${h(fecha)}</p><h1>Bienvenido, ${h(yo.nombre)}</h1></div>
      <div class="accesos">
        <a class="acceso principal" href="#/vender">${icono('camara')}<span><b>Registrar venta</b></span></a>
        <a class="acceso" href="#/entradas">${icono('caja')}<span><b>Entrada de mercadería</b></span></a>
        <a class="acceso" href="#/nuevo">${icono('mas')}<span><b>Producto nuevo</b></span></a>
      </div>
    </section>
    <div class="pagina">
      <div class="indicadores">
        ${cifra(numero(dia.cantidad), 'Ventas de hoy', 'recibo', '#/ventas')}
        ${dia.total_centavos === null ? '' : cifra(q(dia.total_centavos), 'Ingresos de hoy', 'dinero', '#/ventas')}
        ${cifra(numero(activos.length), 'Productos', 'libro', '#/productos', '')}
        ${cifra(numero(activos.reduce((a, p) => a + p.stock_total, 0)), 'Unidades en existencia', 'caja', '#/productos', 'disponible')}
      </div>
      ${semana ? `<div class="tablero"><section class="bloque"><div class="tituloBloque"><h2>Ingresos de los últimos 7 días</h2><a class="enlace" href="#/reportes">Ver reportes</a></div>
          <p class="totalGrande">${q(semana.total)}<small>${numero(semana.ventas)} venta${semana.ventas === 1 ? '' : 's'}</small></p>${barras(semana)}</section>${atencion}</div>${ultimas}`
        : `<div class="tablero">${ultimas}${atencion}</div>`}
    </div>`)) return;
  activarBarras();
  document.querySelectorAll('#app [data-estado]').forEach((a) => a.addEventListener('click', () => Object.assign(filtros, { q: '', categoria: '', sucursal: '', estado: a.dataset.estado, pagina: 1 })));
}
