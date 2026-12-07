import { normalizar, clave } from '../comun/normalizar.mjs';
import { limpiarIsbn, isbnValido } from '../comun/isbn.mjs';
import { Fallo, esJefatura, exigirJefatura, responsable } from './acceso.mjs';

const TEXTOS = ['titulo', 'autor', 'editorial', 'dimensiones', 'peso', 'cubierta', 'paginas', 'idioma', 'version', 'tipo_biblia', 'tamano_biblia', 'tipo_impresion'];
const LARGOS = ['descripcion', 'sobre_autor'];
const CON_LISTA = ['editorial', 'cubierta', 'idioma', 'version', 'tipo_biblia', 'tamano_biblia', 'tipo_impresion'];
const todas = async (sentencia) => (await sentencia.all()).results;
const q = (c) => (c == null ? 'sin precio' : `Q ${(c / 100).toFixed(2)}`);

export async function listar(env) {
  return todas(env.DB.prepare(
    `SELECT p.id, p.titulo, p.autor, p.editorial, p.isbn, p.categoria, p.version, p.cubierta, p.idioma, p.tipo_biblia, p.tamano_biblia,
       p.precio_centavos, p.precio_vigente_centavos, p.visible_web, p.activo, p.stock_total,
       COALESCE((SELECT cantidad FROM existencias WHERE producto_id = p.id AND sucursal_id = 1), 0) AS stock_1,
       COALESCE((SELECT cantidad FROM existencias WHERE producto_id = p.id AND sucursal_id = 2), 0) AS stock_2,
       (SELECT url FROM imagenes WHERE producto_id = p.id AND orden = 1) AS imagen,
       (SELECT COUNT(*) FROM pendientes WHERE producto_id = p.id AND resuelto_en IS NULL) AS pendientes
     FROM productos_vista p ORDER BY p.id`,
  ));
}

export async function ver(env, id) {
  const producto = await env.DB.prepare('SELECT * FROM productos_vista WHERE id = ?').bind(id).first();
  if (!producto) throw new Fallo(404, 'Ese producto no existe');
  const [imagenes, existencias, pendientes] = await Promise.all([
    todas(env.DB.prepare('SELECT orden, url FROM imagenes WHERE producto_id = ? ORDER BY orden').bind(id)),
    todas(env.DB.prepare('SELECT s.id AS sucursal_id, s.nombre, COALESCE(e.cantidad,0) AS cantidad FROM sucursales s LEFT JOIN existencias e ON e.sucursal_id = s.id AND e.producto_id = ? WHERE s.activa = 1 ORDER BY s.id').bind(id)),
    todas(env.DB.prepare('SELECT id, tipo, detalle, creado_en FROM pendientes WHERE producto_id = ? AND resuelto_en IS NULL ORDER BY id').bind(id)),
  ]);
  return { producto, imagenes, existencias, pendientes };
}

export async function opciones(env, usuario) {
  const [sucursales, categorias, listas, empleadas] = await Promise.all([
    todas(env.DB.prepare('SELECT id, nombre FROM sucursales WHERE activa = 1 ORDER BY id')),
    todas(env.DB.prepare('SELECT nombre FROM categorias ORDER BY nombre')),
    todas(env.DB.prepare('SELECT campo, valor FROM listas ORDER BY valor')),
    usuario.rol === 'telefono'
      ? todas(env.DB.prepare("SELECT id, nombre, sucursal_id FROM usuarios WHERE rol = 'empleada' AND activo = 1 AND pin_hash IS NOT NULL ORDER BY (sucursal_id = ?) DESC, nombre").bind(usuario.sucursal_id))
      : [],
  ]);
  return { sucursales, categorias: categorias.map((c) => c.nombre), listas: Object.groupBy(listas, (l) => l.campo), empleadas };
}

function dinero(valor, nombre) {
  const t = String(valor ?? '').replace(/Q|\s|,/gi, '');
  if (t === '' || Number(t) === 0) return null;
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(t)) throw new Fallo(400, `${nombre}: escribe solo el número, por ejemplo 455.00`);
  return Math.round(Number(t) * 100);
}

// Limpia lo que llega del formulario y reconoce lo mismo escrito de otra forma.
async function limpiar(env, datos) {
  const filas = await todas(env.DB.prepare('SELECT campo, clave, valor FROM equivalencias'));
  const tabla = {};
  for (const f of filas) ((tabla[f.campo] ??= {})[f.valor] ??= []).push(f.clave);
  const listas = await todas(env.DB.prepare('SELECT campo, valor FROM listas'));
  const conocidos = (campo) => listas.filter((l) => l.campo === campo).map((l) => l.valor);

  const p = {};
  for (const c of TEXTOS) {
    const crudo = String(datos[c] ?? '').trim().slice(0, 300);
    p[c] = c === 'titulo' ? crudo.replace(/\s+/g, ' ') || null : normalizar(c, crudo, conocidos(c), tabla);
  }
  for (const c of LARGOS) p[c] = String(datos[c] ?? '').replace(/\r\n?/g, '\n').trim().slice(0, 5000) || null;
  if (!p.titulo) throw new Fallo(400, 'Falta el título');
  p.isbn = limpiarIsbn(datos.isbn).slice(0, 20) || null;
  p.precio_centavos = dinero(datos.precio, 'Precio');
  const categorias = (await todas(env.DB.prepare('SELECT nombre FROM categorias'))).map((c) => c.nombre);
  const categoria = normalizar('categoria', String(datos.categoria ?? '').slice(0, 80), categorias, tabla);
  return { p, categoria, categoriaNueva: categoria !== null && !categorias.some((c) => clave(c) === clave(categoria)) };
}

function oferta(datos, precio) {
  const valor = dinero(datos.precio_oferta, 'Precio de oferta');
  const hasta = String(datos.oferta_hasta ?? '').trim() || null;
  if (valor !== null && precio === null) throw new Fallo(400, 'Para poner una oferta primero hace falta el precio normal');
  if (valor !== null && valor >= precio) throw new Fallo(400, 'La oferta debe ser menor que el precio normal');
  if (hasta !== null && !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) throw new Fallo(400, 'Fecha de oferta no válida');
  return { precio_oferta_centavos: valor, oferta_hasta: valor === null ? null : hasta };
}

const guardarListas = (env, p) => {
  const pares = [...CON_LISTA, 'version'].filter((c, i, todos) => p[c] && todos.indexOf(c) === i).map((c) => [c, p[c]]);
  return pares.length ? [env.DB.prepare('INSERT OR IGNORE INTO listas (campo, valor) SELECT value->>0, value->>1 FROM json_each(?)').bind(JSON.stringify(pares))] : [];
};

// Mismo ISBN con otro precio: no se decide solo, se avisa.
async function avisosDeIsbn(env, id, p) {
  if (!p.isbn) return [];
  const otros = await todas(env.DB.prepare('SELECT id, titulo, precio_centavos FROM productos WHERE isbn = ? AND id <> ? AND activo = 1').bind(p.isbn, id));
  const avisos = [];
  if (otros.length) avisos.push(`El ISBN también lo tiene el ID ${otros.map((o) => o.id).join(', ')}`);
  const distintos = otros.filter((o) => o.precio_centavos !== p.precio_centavos);
  if (distintos.length) avisos.push(`Precio distinto con el mismo ISBN: ${distintos.map((o) => `ID ${o.id} ${q(o.precio_centavos)}`).join(', ')}; este ${q(p.precio_centavos)}`);
  if (!isbnValido(p.isbn)) avisos.push('El ISBN no pasa el dígito de control: compararlo con el libro');
  return avisos;
}

const pendiente = (env, tipo, id, detalle) => env.DB.prepare(
  `INSERT INTO pendientes (tipo, producto_id, detalle) SELECT ?1, ${id === null ? "(SELECT seq FROM sqlite_sequence WHERE name='productos')" : '?2'}, ?3
   ${id === null ? '' : 'WHERE NOT EXISTS (SELECT 1 FROM pendientes WHERE tipo = ?1 AND producto_id = ?2 AND detalle = ?3 AND resuelto_en IS NULL)'}`,
).bind(tipo, id ?? 0, detalle);

const tipoDeAviso = (texto) => (texto.startsWith('Precio') ? 'precio_distinto' : texto.startsWith('El ISBN también') ? 'isbn_compartido' : 'isbn_dudoso');

export async function crear(env, usuario, datos) {
  const firma = await responsable(env, usuario, datos.quien);
  const { p, categoria, categoriaNueva } = await limpiar(env, datos);
  if (categoriaNueva && !esJefatura(usuario)) throw new Fallo(403, 'Elige una categoría de la lista');

  const cantidades = [];
  for (const [sucursal, valor] of Object.entries(datos.unidades ?? {})) {
    const n = Number(valor || 0);
    if (!Number.isInteger(n) || n < 0 || n > 10000) throw new Fallo(400, 'Unidades no válidas');
    if (usuario.rol === 'telefono' && n > 0 && Number(sucursal) !== usuario.sucursal_id) throw new Fallo(403, 'Este teléfono solo registra su sucursal');
    if (n > 0) cantidades.push([Number(sucursal), n]);
  }

  const nuevoId = "(SELECT seq FROM sqlite_sequence WHERE name='productos')";
  const campos = [...Object.keys(p), 'visible_web'];
  const lote = [];
  if (categoriaNueva) lote.push(env.DB.prepare('INSERT INTO categorias (nombre) VALUES (?)').bind(categoria));
  // Sin foto no aparece en la web, igual que hoy.
  lote.push(env.DB.prepare(
    `INSERT INTO productos (${campos.join(', ')}, categoria_id) VALUES (${campos.map(() => '?').join(', ')}, (SELECT id FROM categorias WHERE nombre = ?))`,
  ).bind(...Object.values(p), 1, categoria));
  const posicion = lote.length - 1;
  for (const [sucursal, n] of cantidades) {
    lote.push(env.DB.prepare(`INSERT INTO movimientos (producto_id, sucursal_id, tipo, cantidad, usuario_id, nota) VALUES (${nuevoId}, ?, 'entrada', ?, ?, 'Producto nuevo')`).bind(sucursal, n, firma.id));
  }
  lote.push(env.DB.prepare(`INSERT INTO cambios (usuario_id, entidad, entidad_id, campo, antes, despues) VALUES (?, 'producto', ${nuevoId}, 'creado', NULL, ?)`).bind(firma.id, `${p.titulo} · ${q(p.precio_centavos)}`));
  const avisos = await avisosDeIsbn(env, 0, p);
  for (const a of avisos) lote.push(pendiente(env, tipoDeAviso(a), null, a));
  lote.push(...guardarListas(env, p));

  const resultados = await env.DB.batch(lote);
  return { id: resultados[posicion].meta.last_row_id, avisos };
}

export async function editar(env, usuario, id, datos) {
  exigirJefatura(usuario);
  const antes = await env.DB.prepare('SELECT * FROM productos_vista WHERE id = ?').bind(id).first();
  if (!antes) throw new Fallo(404, 'Ese producto no existe');
  if (datos.actualizado_en !== antes.actualizado_en) throw new Fallo(409, 'Otra persona cambió este producto. Vuelve a abrirlo');

  const { p, categoria, categoriaNueva } = await limpiar(env, datos);
  Object.assign(p, oferta(datos, p.precio_centavos), { visible_web: datos.visible_web ? 1 : 0, activo: datos.activo ? 1 : 0 });

  const cambios = Object.keys(p).filter((c) => (p[c] ?? null) !== (antes[c] ?? null)).map((c) => [c, antes[c], p[c]]);
  if ((categoria ?? null) !== (antes.categoria ?? null)) cambios.push(['categoria', antes.categoria, categoria]);
  if (!cambios.length) return { id, avisos: [], sinCambios: true };

  const lote = [];
  if (categoriaNueva) lote.push(env.DB.prepare('INSERT INTO categorias (nombre) VALUES (?)').bind(categoria));
  lote.push(env.DB.prepare(
    `UPDATE productos SET ${Object.keys(p).map((c) => `${c} = ?`).join(', ')}, categoria_id = (SELECT id FROM categorias WHERE nombre = ?),
     actualizado_en = strftime('%Y-%m-%d %H:%M:%f','now') WHERE id = ?`,
  ).bind(...Object.values(p), categoria, id));
  const texto = (v) => (v == null ? null : String(v));
  lote.push(env.DB.prepare("INSERT INTO cambios (usuario_id, entidad, entidad_id, campo, antes, despues) SELECT ?, 'producto', ?, value->>0, value->>1, value->>2 FROM json_each(?)")
    .bind(usuario.id, id, JSON.stringify(cambios.map(([campo, a, d]) => [campo, texto(a), texto(d)]))));
  const revisar = cambios.some(([c]) => c === 'isbn' || c === 'precio_centavos');
  const avisos = revisar ? await avisosDeIsbn(env, id, p) : [];
  for (const a of avisos) lote.push(pendiente(env, tipoDeAviso(a), id, a));
  lote.push(...guardarListas(env, p));
  await env.DB.batch(lote);
  return { id, avisos };
}
