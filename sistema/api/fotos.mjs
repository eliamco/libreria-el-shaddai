// Fotos de productos: hasta 3 por producto (1 = principal). Solo jefatura las cambia.
import { Fallo, exigirJefatura } from './acceso.mjs';

const MAXIMO = 600_000;

function leerJpeg(texto) {
  if (typeof texto !== 'string' || !texto || texto.length > MAXIMO * 1.4) throw new Fallo(400, 'La foto pesa demasiado');
  let bytes;
  try { bytes = Uint8Array.from(atob(texto), (c) => c.charCodeAt(0)); } catch { throw new Fallo(400, 'No se pudo leer la foto'); }
  if (bytes.length > MAXIMO) throw new Fallo(400, 'La foto pesa demasiado');
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new Fallo(400, 'El archivo no es una foto válida');
  return bytes;
}

const imagenesDe = async (env, id) => (await env.DB.prepare('SELECT orden, url FROM imagenes WHERE producto_id = ? ORDER BY orden').bind(id).all()).results;
const registrar = (env, usuario, id, texto) => env.DB.prepare("INSERT INTO cambios (usuario_id, entidad, entidad_id, campo, antes, despues) VALUES (?, 'producto', ?, 'foto', NULL, ?)").bind(usuario.id, id, texto);
const borrarArchivo = (env, url) => env.DB.prepare("DELETE FROM fotos WHERE '/fotos/' || id = ?").bind(url);

async function revisar(env, usuario, id, orden) {
  exigirJefatura(usuario);
  if (![1, 2, 3].includes(orden)) throw new Fallo(400, 'Posición de foto no válida');
  if (!(await env.DB.prepare('SELECT id FROM productos WHERE id = ?').bind(id).first())) throw new Fallo(404, 'Ese producto no existe');
  return imagenesDe(env, id);
}

export async function subir(env, usuario, id, datos) {
  const orden = Number(datos.orden);
  const actuales = await revisar(env, usuario, id, orden);
  const anterior = actuales.find((i) => i.orden === orden);
  if (anterior && !datos.reemplazar) return { omitida: true, imagenes: actuales };
  const bytes = leerJpeg(datos.imagen);
  const lote = [
    env.DB.prepare('INSERT INTO fotos (producto_id, datos, usuario_id) VALUES (?, ?, ?)').bind(id, bytes.buffer, usuario.id),
    env.DB.prepare("INSERT OR REPLACE INTO imagenes (producto_id, orden, url) VALUES (?, ?, '/fotos/' || (SELECT seq FROM sqlite_sequence WHERE name = 'fotos'))").bind(id, orden),
    registrar(env, usuario, id, `Foto ${orden} ${anterior ? 'reemplazada' : 'agregada'}`),
  ];
  if (anterior) lote.push(borrarArchivo(env, anterior.url));
  await env.DB.batch(lote);
  return { imagenes: await imagenesDe(env, id) };
}

// Reescribe las posiciones en el orden indicado.
async function acomodar(env, id, imagenes, extra) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM imagenes WHERE producto_id = ?').bind(id),
    ...imagenes.map((i, k) => env.DB.prepare('INSERT INTO imagenes (producto_id, orden, url) VALUES (?, ?, ?)').bind(id, k + 1, i.url)),
    ...extra,
  ]);
  return { imagenes: await imagenesDe(env, id) };
}

export async function quitar(env, usuario, id, datos) {
  const orden = Number(datos.orden);
  const actuales = await revisar(env, usuario, id, orden);
  const foto = actuales.find((i) => i.orden === orden);
  if (!foto || foto.url !== datos.url) throw new Fallo(409, 'Las fotos cambiaron. Vuelve a abrir el producto');
  return acomodar(env, id, actuales.filter((i) => i !== foto), [borrarArchivo(env, foto.url), registrar(env, usuario, id, `Foto ${orden} quitada`)]);
}

export async function principal(env, usuario, id, datos) {
  const orden = Number(datos.orden);
  const actuales = await revisar(env, usuario, id, orden);
  const foto = actuales.find((i) => i.orden === orden);
  if (!foto || foto.url !== datos.url) throw new Fallo(409, 'Las fotos cambiaron. Vuelve a abrir el producto');
  return acomodar(env, id, [foto, ...actuales.filter((i) => i !== foto)], [registrar(env, usuario, id, `Foto ${orden} puesta como principal`)]);
}

export async function entregar(env, id) {
  const fila = await env.DB.prepare('SELECT datos FROM fotos WHERE id = ?').bind(id).first();
  if (!fila) return new Response('No existe', { status: 404 });
  return new Response(new Uint8Array(fila.datos), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' },
  });
}
