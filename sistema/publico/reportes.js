// Reportes y pendientes (jefatura), y las piezas que también usa el Inicio.
import { estado, api, h, q, numero, fechaCorta, descargarCsv, PAGOS } from './comun.js';

const TIPOS = {
  existencia_por_corregir: 'Existencias por corregir', precio_distinto: 'Precios que no coinciden', entrada_ya_en_catalogo: 'Entradas de libros ya catalogados',
  verificar_cruce: 'Confirmar precio y existencias', completar_ficha: 'Productos nuevos por completar', revisar_texto: 'Datos por confirmar',
  isbn_compartido: 'ISBN compartidos', isbn_dudoso: 'ISBN por comparar con el libro', sin_isbn: 'Sin ISBN', sin_foto: 'Sin foto principal', sin_precio: 'Sin precio', fila_sin_titulo: 'Filas sin título',
};

export const sumarDias = (dia, n) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

// Una sola serie: barras de ingresos por día, con el detalle al pasar o tocar.
export function barras(d) {
  const largo = Math.round((Date.parse(d.hasta) - Date.parse(d.desde)) / 864e5) + 1;
  const porMes = largo > 62;
  const grupos = new Map();
  for (let dia = d.desde; dia <= d.hasta; dia = sumarDias(dia, 1)) grupos.set(porMes ? dia.slice(0, 7) : dia, { ventas: 0, total: 0 });
  for (const x of d.dias) { const g = grupos.get(porMes ? x.dia.slice(0, 7) : x.dia); g.ventas += x.ventas; g.total += x.total; }
  const maximo = Math.max(...[...grupos.values()].map((g) => g.total), 1);
  const nombre = (k) => (porMes ? `${k.slice(5)}/${k.slice(0, 4)}` : fechaCorta(k).slice(0, 5));
  const cada = Math.ceil(grupos.size / 10);
  return `<figure class="grafica"><p class="tope">Máximo: ${q(Math.max(...[...grupos.values()].map((g) => g.total), 0))}</p>
    <div class="barras">${[...grupos].map(([k, g], i) => {
      const texto = `${nombre(k)}: ${q(g.total)} en ${g.ventas} venta${g.ventas === 1 ? '' : 's'}`;
      return `<div class="columna" tabindex="0" aria-label="${texto}" data-texto="${texto}"><i style="height:${g.total ? Math.max(2, (g.total / maximo) * 100) : 0}%"></i><span>${i % cada === 0 ? nombre(k) : ''}</span></div>`;
    }).join('')}</div><figcaption class="lectura" aria-live="polite"></figcaption></figure>`;
}
export function activarBarras(raiz = document) {
  raiz.querySelectorAll('.grafica').forEach((g) => {
    const lectura = g.querySelector('.lectura');
    g.querySelectorAll('.columna').forEach((c) => ['pointerenter', 'focus', 'click'].forEach((e) => c.addEventListener(e, () => { lectura.textContent = c.dataset.texto; })));
  });
}

const lista = (filas, nombre) => (filas.length ? filas.map((f) => `<div class="linea"><span><b>${h(nombre(f))}</b><small>${f.ventas} venta${f.ventas === 1 ? '' : 's'}</small></span><b class="importe">${q(f.total)}</b></div>`).join('') : '<p class="subInfo">Sin ventas en estas fechas.</p>');

let elegido = { rango: '7', desde: '', hasta: '' };

export async function reportes(pantalla) {
  if (!estado.yo.jefatura) { pantalla('reportes', '<div class="pagina"><p class="cajaAviso">Solo jefatura ve los reportes.</p></div>'); return; }
  const hoy = (await api('ventas')).hoy;
  const mes = `${hoy.slice(0, 8)}01`;
  const finAnterior = sumarDias(mes, -1);
  const RANGOS = {
    1: ['Hoy', hoy, hoy], 7: ['7 días', sumarDias(hoy, -6), hoy], mes: ['Este mes', mes, hoy],
    anterior: ['Mes pasado', `${finAnterior.slice(0, 8)}01`, finAnterior], anio: ['Este año', `${hoy.slice(0, 4)}-01-01`, hoy],
  };
  const [, desde, hasta] = RANGOS[elegido.rango] ?? ['', elegido.desde, elegido.hasta];
  const d = await api(`reportes?desde=${desde}&hasta=${hasta}`);
  const valor = d.inventario.reduce((s, x) => s + x.valor, 0);
  if (!pantalla('reportes', `<div class="pagina">
    <div class="encabezadoPagina conAcciones"><div><h1>Reportes</h1><p>Del ${fechaCorta(d.desde)} al ${fechaCorta(d.hasta)}</p></div>
      <span class="fila"><a class="boton" href="#/pendientes">Pendientes</a><button type="button" class="boton" id="descargar">Descargar Excel</button></span></div>
    <div class="filtroFechas"><span class="selector" role="group" aria-label="Periodo">${Object.entries(RANGOS).sort(([a], [b]) => ['1', '7', 'mes', 'anterior', 'anio'].indexOf(a) - ['1', '7', 'mes', 'anterior', 'anio'].indexOf(b)).map(([k, [t]]) => `<button type="button" data-rango="${k}" aria-pressed="${elegido.rango === k}">${t}</button>`).join('')}</span>
      <form id="fechas" class="fila"><label>Desde<input type="date" name="desde" value="${d.desde}" max="${hoy}" required></label><label>Hasta<input type="date" name="hasta" value="${d.hasta}" max="${hoy}" required></label><button class="boton">Ver</button></form></div>
    <div class="cifras">
      <div class="cifra"><b>${q(d.total)}</b><span>Ingresos</span></div>
      <div class="cifra"><b>${numero(d.ventas)}</b><span>Ventas</span></div>
      <div class="cifra"><b>${q(d.ventas ? Math.round(d.total / d.ventas) : 0)}</b><span>Promedio por venta</span></div>
      <div class="cifra"><b>${d.anuladas.ventas}</b><span>Anuladas (${q(d.anuladas.total)})</span></div>
    </div>
    <section class="bloque"><h2>Ingresos</h2>${barras(d)}</section>
    <div class="dos">
      <section class="bloque"><h2>Por sucursal</h2>${lista(d.sucursales, (f) => f.nombre)}</section>
      <section class="bloque"><h2>Forma de pago</h2>${lista(d.pagos, (f) => PAGOS[f.forma_pago])}</section>
      <section class="bloque"><h2>Quién vendió</h2>${lista(d.vendedores, (f) => f.nombre)}</section>
      <section class="bloque"><h2>Inventario de hoy</h2>${d.inventario.map((x) => `<div class="linea"><span><b>${h(x.nombre)}</b><small>${numero(x.unidades)} unidades</small></span><b class="importe">${q(x.valor)}</b></div>`).join('')}<div class="linea"><span><b>Total a precio de venta</b></span><b class="importe">${q(valor)}</b></div></section>
    </div>
    <section class="bloque"><h2>Más vendidos</h2>${d.masVendidos.length ? `<div class="tablaCaja"><table class="tabla"><thead><tr><th>Producto</th><th class="num">Unidades</th><th class="num">Ingresos</th></tr></thead><tbody>${d.masVendidos.map((p) => `<tr><td><a href="#/producto/${p.id}">${h(p.titulo)}</a></td><td class="num">${p.unidades}</td><td class="num">${q(p.total)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="subInfo">Sin ventas en estas fechas.</p>'}</section>
  </div>`)) return;
  activarBarras();
  document.querySelectorAll('[data-rango]').forEach((b) => b.addEventListener('click', () => { elegido = { rango: b.dataset.rango }; reportes(pantalla); }));
  document.getElementById('fechas').addEventListener('submit', (e) => { e.preventDefault(); elegido = { rango: '', ...Object.fromEntries(new FormData(e.target)) }; reportes(pantalla); });
  document.getElementById('descargar').addEventListener('click', () => descargarCsv(`ventas-${d.desde}-a-${d.hasta}.csv`, [
    ['Día', 'Ventas', 'Ingresos (Q)'], ...d.dias.map((x) => [fechaCorta(x.dia), x.ventas, (x.total / 100).toFixed(2)]), ['Total', d.ventas, (d.total / 100).toFixed(2)],
    [], ['Producto', 'Unidades', 'Ingresos (Q)'], ...d.masVendidos.map((p) => [p.titulo, p.unidades, (p.total / 100).toFixed(2)]),
  ]));
}

let tipo = '';

export async function pendientes(pantalla) {
  if (!estado.yo.jefatura) { pantalla('-', '<div class="pagina"><p class="cajaAviso">Solo jefatura revisa los pendientes.</p></div>'); return; }
  const todos = await api('pendientes');
  const cuenta = new Map();
  for (const x of todos) cuenta.set(x.tipo, (cuenta.get(x.tipo) ?? 0) + 1);
  if (!cuenta.has(tipo)) tipo = '';
  const visibles = tipo ? todos.filter((x) => x.tipo === tipo) : todos;
  const orden = Object.keys(TIPOS);
  if (!pantalla('-', `<div class="pagina">
    <div class="encabezadoPagina"><h1>Pendientes</h1><p>${todos.length ? `${todos.length} registros por revisar` : 'Sin pendientes'}</p></div>
    ${todos.length ? `<div class="etiquetas" role="group" aria-label="Tipo de pendiente"><button type="button" data-tipo="" aria-pressed="${!tipo}">Todos <b>${todos.length}</b></button>${[...cuenta].sort((a, b) => orden.indexOf(a[0]) - orden.indexOf(b[0])).map(([t, n]) => `<button type="button" data-tipo="${h(t)}" aria-pressed="${tipo === t}">${h(TIPOS[t] ?? t)} <b>${n}</b></button>`).join('')}</div>` : ''}
    ${visibles.length ? `<section class="bloque">${visibles.map((x) => `<div class="linea pendiente"><span><b>${x.producto_id ? `<a href="#/producto/${x.producto_id}">ID ${x.producto_id} · ${h(x.titulo)}</a>` : h(TIPOS[x.tipo] ?? x.tipo)}</b><small>${x.sucursal ? `${h(x.sucursal)} · ` : ''}${h(x.detalle)}</small></span><button type="button" class="boton" data-resolver="${x.id}">Revisado</button></div>`).join('')}</section>` : ''}
  </div>`)) return;
  document.querySelectorAll('[data-tipo]').forEach((b) => b.addEventListener('click', () => { tipo = b.dataset.tipo; pendientes(pantalla); }));
  document.querySelectorAll('[data-resolver]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    const y = window.scrollY;
    try { await api(`pendientes/${b.dataset.resolver}/resolver`, 'POST', {}); await pendientes(pantalla); window.scrollTo(0, y); } catch (error) { b.disabled = false; alert(error.message); }
  }));
}
