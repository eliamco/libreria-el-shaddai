// Lee el Excel exportado del Sheets (sin modificarlo) y genera:
//   salida/datos.sql     datos para cargar en la base
//   salida/reporte.html  todo lo que no cuadra
// Uso: node importador/importar.mjs [ruta/al/archivo.xlsx]
import ExcelJS from 'exceljs';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizar, clave, equivalencias } from '../comun/normalizar.mjs';
import { isbnValido } from '../comun/isbn.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const entrada = process.argv[2] || join(raiz, 'datos', 'inventario.xlsx');
if (!existsSync(entrada)) {
  console.error(`No encuentro el archivo: ${entrada}\nDescarga el Sheets como .xlsx y guárdalo como datos/inventario.xlsx`);
  process.exit(1);
}

// ---------- lectura ----------
const libro = new ExcelJS.Workbook();
await libro.xlsx.readFile(entrada);

function valor(celda) {
  let v = celda.value;
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    if ('result' in v) v = v.result;
    else if ('richText' in v) v = v.richText.map((t) => t.text).join('');
    else if ('text' in v) v = v.text;
    else if ('formula' in v || 'sharedFormula' in v) v = null;
    else if ('error' in v) v = null;
  }
  if (v && typeof v === 'object' && 'error' in v) v = null;
  return v ?? null;
}
const texto = (v) => {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/\r\n?/g, '\n').trim();
  return s === '' ? null : s;
};
const linea = (v) => texto(v)?.replace(/\s+/g, ' ') ?? null; // para campos de una sola línea

function hoja(nombre, esperadas) {
  const h = libro.getWorksheet(nombre);
  if (!h) throw new Error(`Falta la pestaña "${nombre}"`);
  // Las columnas se leen por posición: si cambiaron, mejor detenerse.
  for (const [col, titulo] of Object.entries(esperadas)) {
    const real = linea(valor(h.getRow(1).getCell(Number(col))));
    if (real !== titulo) throw new Error(`"${nombre}", columna ${col}: esperaba "${titulo}" y encontré "${real}"`);
  }
  const filas = [];
  for (let n = 2; n <= h.rowCount; n++) {
    const f = h.getRow(n);
    filas.push({ n, c: (i) => valor(f.getCell(i)) });
  }
  return filas;
}

const avisos = []; // { tipo, productoId, detalle }
const aviso = (tipo, productoId, detalle) => avisos.push({ tipo, productoId, detalle });

function numero(v, donde) {
  if (v === null || v === '') return null;
  if (typeof v === 'number') return v;
  const n = Number(String(v).replace(/Q|\s|,/gi, ''));
  if (Number.isFinite(n)) return n;
  throw new Error(`${donde}: "${v}" no es un número`);
}
const centavos = (v, donde) => {
  const n = numero(v, donde);
  if (n === null || n === 0) return null;
  if (n < 0) throw new Error(`${donde}: precio negativo`);
  return Math.round(n * 100);
};
const unidades = (v, donde) => {
  const n = numero(v, donde) ?? 0;
  if (!Number.isInteger(n) || n < 0) throw new Error(`${donde}: cantidad inválida "${v}"`);
  return n;
};
const isbnDe = (v) => (v === null ? null : linea(typeof v === 'number' ? v.toFixed(0) : v)?.replace(/[\s-]/g, '') ?? null);

const q = (c) => (c === null ? 'sin precio' : `Q ${(c / 100).toFixed(2)}`);

// ---------- catálogo ----------
const cat = hoja('CATALOGO', { 1: 'ID', 2: 'Título', 6: 'Precio', 13: 'ISBN', 26: 'STOCK CC', 27: 'STOCK 20 OC' });
const productos = [];
for (const f of cat) {
  const titulo = linea(f.c(2));
  if (!titulo) {
    if (linea(f.c(1))) aviso('fila_sin_titulo', null, `CATALOGO fila ${f.n}: tiene ID ${f.c(1)} pero no título; no se importó`);
    continue;
  }
  const donde = `CATALOGO fila ${f.n}`;
  const id = numero(f.c(1), donde);
  if (!Number.isInteger(id) || id <= 0) throw new Error(`${donde}: "${titulo}" no tiene un ID válido`);
  if (productos.some((p) => p.id === id)) throw new Error(`${donde}: el ID ${id} está repetido`);
  productos.push({
    id, titulo, origen: 'catalogo',
    isbn: isbnDe(f.c(13)),
    autor: linea(f.c(3)), editorial: linea(f.c(4)), categoria: linea(f.c(5)),
    precio: centavos(f.c(6), donde),
    descripcion: texto(f.c(10)), sobre_autor: texto(f.c(25)),
    dimensiones: linea(f.c(14)), peso: linea(f.c(15)), cubierta: linea(f.c(16)), paginas: linea(f.c(17)),
    idioma: linea(f.c(18)), version: linea(f.c(19)), tipo_biblia: linea(f.c(20)), tamano_biblia: linea(f.c(21)),
    tipo_impresion: linea(f.c(23)),
    imagenes: [9, 11, 12].map((i, k) => ({ orden: k + 1, url: linea(f.c(i)) })).filter((x) => x.url),
    stock: { 1: unidades(f.c(26), donde), 2: unidades(f.c(27), donde) },
    visible: 1,
  });
}

// ---------- entradas nuevas ----------
const SUCURSALES = { centrocomercial: 1, cc: 1, '20oc': 2 };
const ent = hoja('ENTRADAS NUEVAS', { 1: 'Sucursal', 2: 'Título', 3: 'ISBN', 4: 'Precio', 5: 'Stock' });
const grupos = new Map(); // mismo ISBN y mismo título
let filasEntrada = 0;
for (const f of ent) {
  const titulo = linea(f.c(2));
  const isbn = isbnDe(f.c(3));
  if (!titulo && !isbn) continue;
  filasEntrada++;
  const donde = `ENTRADAS NUEVAS fila ${f.n}`;
  const nombreSucursal = (linea(f.c(1)) ?? '').toLowerCase().replace(/[\s.]/g, '');
  const sucursal = SUCURSALES[nombreSucursal];
  if (!sucursal) throw new Error(`${donde}: sucursal desconocida "${f.c(1)}"`);
  const k = `${isbn ?? ''}|${(titulo ?? '').toLowerCase()}`;
  if (!grupos.has(k)) grupos.set(k, { titulo: titulo ?? `Sin título (ISBN ${isbn})`, isbn, precios: new Set(), stock: { 1: 0, 2: 0 }, filas: [] });
  const g = grupos.get(k);
  const precio = centavos(f.c(4), donde);
  if (precio !== null) g.precios.add(precio);
  g.stock[sucursal] += unidades(f.c(5), donde);
  g.filas.push(f.n);
}

let siguiente = Math.max(0, ...productos.map((p) => p.id)) + 1;
const delCatalogo = productos.slice();
let nuevos = 0;
for (const g of grupos.values()) {
  const precios = [...g.precios];
  const iguales = g.isbn ? delCatalogo.filter((p) => p.isbn === g.isbn) : [];
  const resumen = `"${g.titulo}" (ENTRADAS NUEVAS fila ${g.filas.join(', ')}): ${g.stock[1]} en Centro Comercial, ${g.stock[2]} en 20 OC, ${precios.map(q).join(' y ') || 'sin precio'}`;
  if (iguales.length) {
    // Ya existe: no se suma, porque no se sabe si esas unidades ya están contadas.
    for (const p of iguales) {
      aviso('entrada_ya_en_catalogo', p.id, `${resumen}. El catálogo tiene ${p.stock[1]} y ${p.stock[2]}. No se sumaron: contar los libros y corregir.`);
      if (precios.some((x) => x !== p.precio)) aviso('precio_distinto', p.id, `Catálogo ${q(p.precio)}, entrada ${precios.map(q).join(' y ')}. Se dejó el del catálogo: confirmar cuál es.`);
    }
    continue;
  }
  const id = siguiente++;
  nuevos++;
  productos.push({
    id, titulo: g.titulo, isbn: g.isbn, origen: 'entrada',
    precio: precios.length === 1 ? precios[0] : null,
    imagenes: [], stock: g.stock, visible: 0,
  });
  aviso('completar_ficha', id, 'Producto nuevo: revisar título, completar datos y agregar foto.');
  if (precios.length > 1) aviso('precio_distinto', id, `Las entradas traen ${precios.map(q).join(' y ')}. Quedó sin precio hasta que se corrija.`);
}

// ---------- revisiones ----------
const porIsbn = Map.groupBy(productos.filter((p) => p.isbn), (p) => p.isbn);
for (const [isbn, lista] of porIsbn) {
  if (lista.length > 1) {
    const ids = lista.map((p) => p.id).join(', ');
    for (const p of lista) aviso('isbn_compartido', p.id, `El ISBN ${isbn} lo tienen los ID ${ids}`);
  }
}
for (const p of productos) {
  if (!p.isbn) aviso('sin_isbn', p.id, 'No tiene ISBN: no se podrá escanear');
  else if (!isbnValido(p.isbn)) aviso('isbn_dudoso', p.id, `El ISBN ${p.isbn} no pasa el dígito de control: comparar con el libro`);
  if (p.origen === 'catalogo' && !p.imagenes.some((i) => i.orden === 1)) aviso('sin_foto', p.id, 'Sin foto principal: no sale en la web');
  if (p.precio === null && p.origen === 'catalogo') aviso('sin_precio', p.id, 'Sin precio: la web mostrará "Consultar"');
}
// El script del Sheets buscaba por ISBN y cambiaba solo la primera coincidencia.
for (const p of productos.filter((x) => [78, 79, 80, 81, 82, 92, 93].includes(x.id))) {
  aviso('verificar_cruce', p.id, `Precio ${q(p.precio)}, existencias ${p.stock[1]} y ${p.stock[2]}. Confirmar en tienda.`);
}

// Unifica las distintas formas de escribir lo mismo (comun/equivalencias.json).
const notas = [];
const cambiosTexto = new Map();
const cambiar = (p, campo, nuevo) => {
  if (nuevo === (p[campo] ?? null)) return;
  const k = `${campo}: "${p[campo]}" → ${nuevo === null ? 'vacío' : `"${nuevo}"`}`;
  cambiosTexto.set(k, (cambiosTexto.get(k) ?? 0) + 1);
  p[campo] = nuevo;
};
for (const campo of ['categoria', 'editorial', 'cubierta', 'idioma', 'version', 'tipo_biblia', 'tamano_biblia', 'tipo_impresion', 'autor', 'dimensiones', 'peso']) {
  for (const p of productos) if (p[campo]) cambiar(p, campo, normalizar(campo, p[campo]));
  if (campo === 'dimensiones' || campo === 'peso') continue;
  // Las que solo difieren en mayúsculas o tildes: gana la más usada.
  for (const lista of Map.groupBy(productos.filter((p) => p[campo]), (p) => clave(p[campo])).values()) {
    const cuenta = new Map();
    for (const p of lista) cuenta.set(p[campo], (cuenta.get(p[campo]) ?? 0) + 1);
    const [elegido] = [...cuenta].sort((x, y) => y[1] - x[1])[0];
    for (const p of lista) cambiar(p, campo, elegido);
  }
}
for (const [k, n] of [...cambiosTexto].sort()) notas.push(`${k} (${n})`);
for (const p of productos) {
  if (p.version === 'RVR') aviso('revisar_texto', p.id, 'La versión dice solo "RVR": ver en el libro si es RVR1960 u otra');
}

// ---------- SQL ----------
const s = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const ins = (tabla, o) => `INSERT INTO ${tabla} (${Object.keys(o).join(', ')}) VALUES (${Object.values(o).map(s).join(', ')});`;
const sql = [];
const categorias = [...new Set(productos.map((p) => p.categoria).filter(Boolean))].sort();
categorias.forEach((nombre, i) => sql.push(ins('categorias', { id: i + 1, nombre })));
for (const campo of ['editorial', 'cubierta', 'idioma', 'version', 'tipo_biblia', 'tamano_biblia', 'tipo_impresion']) {
  for (const valorLista of [...new Set(productos.map((p) => p[campo]).filter(Boolean))].sort()) sql.push(ins('listas', { campo, valor: valorLista }));
}
for (const p of productos) {
  sql.push(ins('productos', {
    id: p.id, titulo: p.titulo, isbn: p.isbn, autor: p.autor, editorial: p.editorial,
    categoria_id: p.categoria ? categorias.indexOf(p.categoria) + 1 : null,
    precio_centavos: p.precio, descripcion: p.descripcion, sobre_autor: p.sobre_autor,
    dimensiones: p.dimensiones, peso: p.peso, cubierta: p.cubierta, paginas: p.paginas,
    idioma: p.idioma, version: p.version, tipo_biblia: p.tipo_biblia, tamano_biblia: p.tamano_biblia,
    tipo_impresion: p.tipo_impresion, visible_web: p.visible,
  }));
  for (const i of p.imagenes) sql.push(ins('imagenes', { producto_id: p.id, orden: i.orden, url: i.url }));
  for (const suc of [1, 2]) {
    if (p.stock[suc] > 0) sql.push(ins('movimientos', { producto_id: p.id, sucursal_id: suc, tipo: 'inicial', cantidad: p.stock[suc], nota: `Importado de ${p.origen === 'catalogo' ? 'CATALOGO' : 'ENTRADAS NUEVAS'}` }));
    else sql.push(ins('existencias', { producto_id: p.id, sucursal_id: suc, cantidad: 0 }));
  }
}
for (const [campo, grupo] of Object.entries(equivalencias)) {
  const filas = new Map(Object.entries(grupo).flatMap(([bueno, otros]) => [bueno, ...otros].map((x) => [clave(x), bueno])));
  for (const [k, bueno] of filas) sql.push(ins('equivalencias', { campo, clave: k, valor: bueno }));
}
for (const a of avisos) sql.push(ins('pendientes', { tipo: a.tipo, producto_id: a.productoId, detalle: a.detalle }));

// ---------- reporte ----------
const TITULOS = {
  precio_distinto: 'Precios que no coinciden',
  entrada_ya_en_catalogo: 'Entradas de libros que ya están en el catálogo',
  verificar_cruce: 'Confirmar precio y existencias en la tienda',
  isbn_compartido: 'ISBN compartidos',
  isbn_dudoso: 'ISBN para comparar con el libro',
  sin_isbn: 'Sin ISBN',
  sin_foto: 'Sin foto principal',
  sin_precio: 'Sin precio',
  fila_sin_titulo: 'Filas sin título',
  revisar_texto: 'Datos por confirmar',
  completar_ficha: 'Productos nuevos por completar',
};
const h = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nombreDe = new Map(productos.map((p) => [p.id, p.titulo]));
const total = (suc) => productos.reduce((a, p) => a + p.stock[suc], 0);
const delCat = (suc) => delCatalogo.reduce((a, p) => a + p.stock[suc], 0);
const secciones = Object.entries(TITULOS).map(([tipo, titulo]) => {
  const lista = avisos.filter((a) => a.tipo === tipo);
  if (!lista.length) return '';
  return `<details${['precio_distinto', 'entrada_ya_en_catalogo', 'verificar_cruce'].includes(tipo) ? ' open' : ''}><summary>${h(titulo)} <b>${lista.length}</b></summary><table><tr><th>ID</th><th>Producto</th><th>Qué revisar</th></tr>${lista.map((a) => `<tr><td>${a.productoId ?? ''}</td><td>${h(nombreDe.get(a.productoId) ?? '')}</td><td>${h(a.detalle)}</td></tr>`).join('')}</table></details>`;
}).join('\n');

const reporte = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Reporte de importación - El Shaddai</title>
<style>body{font:14px/1.5 system-ui,sans-serif;color:#1f2933;max-width:1000px;margin:24px auto;padding:0 16px}h1,h2{color:#243444}summary{cursor:pointer;font-weight:600;padding:10px 0;border-top:1px solid #e6ebf0}table{border-collapse:collapse;width:100%;margin-bottom:14px}th,td{border:1px solid #e6ebf0;padding:6px 8px;text-align:left;vertical-align:top}th{background:#f7f8fa}</style>
<h1>Reporte de importación</h1>
<p>El Excel no se modificó. Todo lo de abajo queda también como aviso en Pendientes.</p>
<table><tr><th></th><th>Cantidad</th></tr>
<tr><td>Productos del catálogo</td><td>${delCatalogo.length}</td></tr>
<tr><td>Unidades del catálogo (Centro Comercial / 20 OC)</td><td>${delCat(1)} / ${delCat(2)}</td></tr>
<tr><td>Filas leídas de ENTRADAS NUEVAS</td><td>${filasEntrada}</td></tr>
<tr><td>Productos nuevos creados desde entradas (ocultos en la web)</td><td>${nuevos}</td></tr>
<tr><td>Productos en total</td><td>${productos.length}</td></tr>
<tr><td>Unidades en total (Centro Comercial / 20 OC)</td><td>${total(1)} / ${total(2)}</td></tr></table>
<h2>Por revisar</h2>
${secciones}
<h2>Textos unificados</h2><ul>${notas.map((n) => `<li>${h(n)}</li>`).join('') || '<li>Ninguno</li>'}</ul></html>`;

mkdirSync(join(raiz, 'salida'), { recursive: true });
writeFileSync(join(raiz, 'salida', 'datos.sql'), sql.join('\n') + '\n');
writeFileSync(join(raiz, 'salida', 'reporte.html'), reporte);
const resumen = {
  productosCatalogo: delCatalogo.length, filasEntrada, productosNuevos: nuevos, productos: productos.length,
  unidadesCatalogo: delCat(1) + delCat(2), unidades: total(1) + total(2),
  avisos: Object.fromEntries(Object.keys(TITULOS).map((t) => [t, avisos.filter((a) => a.tipo === t).length]).filter(([, n]) => n)),
};
console.log(JSON.stringify(resumen, null, 2));
console.log(notas.join('\n'));
