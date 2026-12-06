// Catálogo público para la página: mismo formato (CSV) y mismas columnas que la hoja de Google
// que la página lee hoy, para que solo cambie la dirección. No lleva nada interno
// (ni existencias por sucursal, ni costos, ni usuarios).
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
