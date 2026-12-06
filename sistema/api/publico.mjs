// Catálogo público para la página: mismo formato (CSV) y mismas columnas que la hoja de Google
// que la página lee hoy, para que solo cambie la dirección. No lleva nada interno
// (ni existencias por sucursal, ni costos, ni usuarios).
import { Fallo } from './acceso.mjs';
import * as pedidos from './pedidos.mjs';

const COLUMNAS = 25;

const campo = (valor) => {
  // La página parte el archivo por líneas y quita las comillas: los saltos de línea
  // viajan como retorno de carro y las comillas se cambian por comillas tipográficas.
  const t = String(valor ?? '').replace(/\r?\n/g, '\r').replace(/"/g, '”').trim();
  return /[,\r]/.test(t) ? `"${t}"` : t;
};
const dinero = (c) => (c == null ? '' : (c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2)));

export async function catalogoCsv(env, origen) {
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.titulo, p.autor, p.editorial, p.categoria, p.precio_vigente_centavos AS precio, p.stock_total AS stock,
       p.descripcion, p.isbn, p.dimensiones, p.peso, p.cubierta, p.paginas, p.idioma, p.version, p.tipo_biblia, p.tamano_biblia,
       p.tipo_impresion, p.sobre_autor,
       (SELECT url FROM imagenes WHERE producto_id = p.id AND orden = 1) AS i1,
       (SELECT url FROM imagenes WHERE producto_id = p.id AND orden = 2) AS i2,
       (SELECT url FROM imagenes WHERE producto_id = p.id AND orden = 3) AS i3
     FROM productos_vista p WHERE p.activo = 1 AND p.visible_web = 1 ORDER BY p.id`,
  ).all();
  const foto = (u) => (u?.startsWith('/fotos/') ? `${origen}${u}` : u ?? '');
  const filas = results.filter((p) => p.i1).map((p) => {
    const c = Array(COLUMNAS).fill('');
    Object.assign(c, {
      0: p.id, 1: p.titulo, 2: p.autor, 3: p.editorial, 4: p.categoria, 5: dinero(p.precio), 6: p.stock,
      8: foto(p.i1), 9: p.descripcion, 10: foto(p.i2), 11: foto(p.i3), 12: p.isbn, 13: p.dimensiones, 14: p.peso,
      15: p.cubierta, 16: p.paginas, 17: p.idioma, 18: p.version, 19: p.tipo_biblia, 20: p.tamano_biblia,
      22: p.tipo_impresion, 24: p.sobre_autor,
    });
    return c.map(campo).join(',');
  });
  const encabezado = 'ID,Título,Autor,Editorial,Categoría,Precio,Stock,,Imagen,Descripción,Imagen 2,Imagen 3,ISBN,Dimensiones,Peso,Cubierta,Páginas,Idioma,Versión,Tipo de Biblia,Tamaño,Características,Tipo de impresión,Descripción detallada,Sobre el autor';
  return new Response([encabezado, ...filas].join('\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=60',
    },
  });
}

// ---------- catálogo en JSON para la página nueva ----------
export async function catalogoJson(env, origen) {
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.titulo, p.autor, p.editorial, p.categoria, p.precio_vigente_centavos AS precio, p.precio_centavos AS normal, p.stock_total AS stock,
       COALESCE((SELECT cantidad FROM existencias WHERE producto_id = p.id AND sucursal_id = 1), 0) AS s1,
       COALESCE((SELECT cantidad FROM existencias WHERE producto_id = p.id AND sucursal_id = 2), 0) AS s2,
       p.descripcion, p.sobre_autor, p.isbn, p.dimensiones, p.peso, p.cubierta, p.paginas, p.idioma, p.version, p.tipo_biblia, p.tamano_biblia, p.tipo_impresion,
       (SELECT group_concat(url, char(10)) FROM (SELECT url FROM imagenes WHERE producto_id = p.id ORDER BY orden)) AS fotos
     FROM productos_vista p WHERE p.activo = 1 AND p.visible_web = 1 ORDER BY p.id`,
  ).all();
  const foto = (u) => (u.startsWith('/fotos/') ? `${origen}${u}` : u);
  const libros = results.filter((p) => p.fotos).map((p) => ({
    ...p,
    fotos: p.fotos.split('\n').map(foto),
    normal: p.normal !== null && p.precio !== null && p.precio < p.normal ? p.normal : null,
    s1: Math.min(p.s1, 99), s2: Math.min(p.s2, 99),
  }));
  return new Response(JSON.stringify(libros), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=60' } });
}

// ---------- entrada de todo lo público ----------
const ORIGEN_PERMITIDO = /^(https:\/\/(www\.)?elshaddailibreria\.com|https:\/\/eliamco\.github\.io|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;
const cabeceras = (origen) => ({ 'Access-Control-Allow-Origin': origen, 'Vary': 'Origin', 'Cache-Control': 'no-store' });

export async function publico(peticion, env) {
  const url = new URL(peticion.url);
  const ruta = url.pathname;
  const origen = peticion.headers.get('Origin');
  const permitido = origen && ORIGEN_PERMITIDO.test(origen) ? origen : null;
  const respuesta = (datos, estado = 200) => Response.json(datos, { status: estado, headers: permitido ? cabeceras(permitido) : { 'Cache-Control': 'no-store' } });
  if (peticion.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: permitido ? { ...cabeceras(permitido), 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' } : {} });
  }
  try {
    if (ruta === '/api/publico/catalogo.csv' && peticion.method === 'GET') return await catalogoCsv(env, url.origin);
    if (ruta === '/api/publico/catalogo.json' && peticion.method === 'GET') return await catalogoJson(env, url.origin);
    if (ruta === '/api/publico/pedidos/consulta' && peticion.method === 'GET') {
      return respuesta(await pedidos.consultar(env, url.searchParams.get('numero'), url.searchParams.get('telefono')));
    }
    if (peticion.method === 'POST' && (ruta === '/api/publico/pedidos' || ruta === '/api/publico/avisos')) {
      if (!permitido) throw new Fallo(403, 'Origen no permitido');
      let datos;
      try { datos = await peticion.json(); } catch { throw new Fallo(400, 'Datos incompletos'); }
      return respuesta(ruta.endsWith('/pedidos') ? await pedidos.crear(env, peticion, datos) : await pedidos.avisarLlegada(env, peticion, datos), 201);
    }
    throw new Fallo(404, 'No existe');
  } catch (e) {
    if (e instanceof Fallo) return respuesta({ error: e.message }, e.estado);
    console.error(e);
    return respuesta({ error: 'Algo salió mal. Intenta otra vez' }, 500);
  }
}
