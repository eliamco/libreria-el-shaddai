import { Fallo, usuarioActual, esLocal, esJefatura, exigirJefatura, entrar, salir, cambiarClave } from './acceso.mjs';
import * as productos from './productos.mjs';
import * as ventas from './ventas.mjs';
import * as fotos from './fotos.mjs';
import * as usuarios from './usuarios.mjs';
import * as gestion from './gestion.mjs';
import { publico } from './publico.mjs';
import * as pedidos from './pedidos.mjs';
import * as caja from './caja.mjs';
import * as rrhh from './rrhh.mjs';

const responder = (datos, estado = 200, cabeceras = {}) =>
  Response.json(datos, { status: estado, headers: { 'Cache-Control': 'no-store', ...cabeceras } });

async function cuerpo(peticion) {
  // Solo se aceptan cambios enviados por el propio panel.
  const origen = peticion.headers.get('Origin');
  if (origen && new URL(origen).host !== new URL(peticion.url).host) throw new Fallo(403, 'Origen no permitido');
  if (!peticion.headers.get('Content-Type')?.includes('application/json')) throw new Fallo(415, 'Formato no válido');
  try { return await peticion.json(); } catch { throw new Fallo(400, 'Datos incompletos'); }
}

async function atender(peticion, env) {
  const url = new URL(peticion.url);
  const ruta = url.pathname;
  const metodo = peticion.method;

  if (ruta === '/api/ingreso' && metodo === 'GET') {
    // La ayuda con el usuario de prueba solo existe en la computadora.
    return responder(esLocal(peticion, env) ? { prueba: { usuarios: 'admin, jefe, subjefe, telefono.cc, telefono.20oc', clave: 'prueba1234' } } : {});
  }
  if (ruta === '/api/ingreso' && metodo === 'POST') return responder({ ok: true }, 200, { 'Set-Cookie': await entrar(peticion, env, await cuerpo(peticion)) });
  if (ruta === '/api/salir' && metodo === 'POST') {
    await cuerpo(peticion);
    return responder({ ok: true }, 200, { 'Set-Cookie': await salir(peticion, env) });
  }

  const usuario = await usuarioActual(peticion, env);
  if (ruta === '/api/yo' && metodo === 'GET') {
    const clave = await env.DB.prepare('SELECT clave_hash IS NOT NULL AS tiene FROM usuarios WHERE id = ?').bind(usuario.id).first();
    return responder({ ...usuario, tiene_clave: Boolean(clave.tiene), jefatura: esJefatura(usuario), local: esLocal(peticion, env), opciones: await productos.opciones(env, usuario) });
  }
  if (ruta === '/api/clave' && metodo === 'POST') {
    return responder({ ok: true }, 200, { 'Set-Cookie': await cambiarClave(peticion, env, usuario, await cuerpo(peticion)) });
  }
  if (ruta === '/api/productos' && metodo === 'GET') return responder(await productos.listar(env));
  if (ruta === '/api/productos' && metodo === 'POST') return responder(await productos.crear(env, usuario, await cuerpo(peticion)), 201);

  const uno = /^\/api\/productos\/(\d+)$/.exec(ruta);
  if (uno && metodo === 'GET') return responder(await productos.ver(env, Number(uno[1])));
  if (uno && metodo === 'PUT') return responder(await productos.editar(env, usuario, Number(uno[1]), await cuerpo(peticion)));

  if (ruta === '/api/ventas' && metodo === 'GET') return responder(await ventas.listar(env, usuario, url.searchParams.get('fecha')));
  if (ruta === '/api/ventas' && metodo === 'POST') return responder(await ventas.vender(env, usuario, await cuerpo(peticion)), 201);
  if (ruta === '/api/entradas' && metodo === 'POST') return responder(await ventas.entrar(env, usuario, await cuerpo(peticion)), 201);
  const anulacion = /^\/api\/ventas\/(\d+)\/anular$/.exec(ruta);
  if (anulacion && metodo === 'POST') return responder(await ventas.anular(env, usuario, Number(anulacion[1]), await cuerpo(peticion)));

  const foto = /^\/api\/productos\/(\d+)\/fotos(\/quitar|\/principal)?$/.exec(ruta);
  if (foto && metodo === 'POST') {
    const accion = { '/quitar': fotos.quitar, '/principal': fotos.principal }[foto[2]] ?? fotos.subir;
    return responder(await accion(env, usuario, Number(foto[1]), await cuerpo(peticion)));
  }

  if (ruta === '/api/usuarios' && metodo === 'GET') return responder(await usuarios.listar(env, usuario));
  if (ruta === '/api/usuarios' && metodo === 'POST') return responder(await usuarios.guardar(peticion, env, usuario, null, await cuerpo(peticion)), 201);
  const persona = /^\/api\/usuarios\/(\d+)$/.exec(ruta);
  if (persona && metodo === 'PUT') return responder(await usuarios.guardar(peticion, env, usuario, Number(persona[1]), await cuerpo(peticion)));

  if (ruta === '/api/pendientes' && metodo === 'GET') return responder(await gestion.pendientes(env, usuario));
  if (ruta === '/api/reportes' && metodo === 'GET') return responder(await gestion.reportes(env, usuario, url.searchParams.get('desde'), url.searchParams.get('hasta')));
  const stock = /^\/api\/productos\/(\d+)\/(existencias|movimientos)$/.exec(ruta);
  if (stock?.[2] === 'existencias' && metodo === 'POST') return responder(await gestion.existencias(env, usuario, Number(stock[1]), await cuerpo(peticion)));
  if (stock?.[2] === 'movimientos' && metodo === 'GET') return responder(await gestion.movimientos(env, usuario, Number(stock[1])));

  if (ruta === '/api/pedidos' && metodo === 'GET') return responder(await pedidos.listar(env, url.searchParams.get('estado')));
  const pedido = /^\/api\/pedidos\/(\d+)(\/estado|\/pago)?$/.exec(ruta);
  if (pedido && !pedido[2] && metodo === 'GET') return responder(await pedidos.ver(env, Number(pedido[1])));
  if (pedido?.[2] === '/estado' && metodo === 'POST') return responder(await pedidos.cambiarEstado(env, usuario, Number(pedido[1]), await cuerpo(peticion)));
  if (pedido?.[2] === '/pago' && metodo === 'POST') return responder(await pedidos.confirmarPago(env, usuario, Number(pedido[1]), await cuerpo(peticion)));
  if (ruta === '/api/avisos' && metodo === 'GET') return responder(await pedidos.avisos(env));
  const aviso = /^\/api\/avisos\/(\d+)\/avisado$/.exec(ruta);
  if (aviso && metodo === 'POST') { await cuerpo(peticion); return responder(await pedidos.marcarAvisado(env, Number(aviso[1]))); }

  const resolver = /^\/api\/pendientes\/(\d+)\/resolver$/.exec(ruta);
  if (resolver && metodo === 'POST') {
    await cuerpo(peticion);
    exigirJefatura(usuario);
    await env.DB.prepare("UPDATE pendientes SET resuelto_en = datetime('now'), resuelto_por = ? WHERE id = ? AND resuelto_en IS NULL").bind(usuario.id, Number(resolver[1])).run();
    return responder({ ok: true });
  }
  if (ruta.startsWith('/api/caja/')) return responder(await caja.atender(env, usuario, metodo, ruta.slice(10), url, () => cuerpo(peticion)));
  if (ruta.startsWith('/api/rrhh/')) return responder(await rrhh.atender(env, usuario, metodo, ruta.slice(10), url, () => cuerpo(peticion)));
  throw new Fallo(404, 'No existe');
}

export default {
  async fetch(peticion, env) {
    const ruta = new URL(peticion.url).pathname;
    // Las fotos de productos son las mismas que se muestran en la página.
    const foto = /^\/fotos\/(\d+)$/.exec(ruta);
    if (foto && peticion.method === 'GET') return fotos.entregar(env, Number(foto[1]));
    // Lo único público: el catálogo que lee la página (sin sesión, solo lectura).
    if (ruta.startsWith('/api/publico/')) return publico(peticion, env);
    if (!ruta.startsWith('/api/')) return env.ASSETS.fetch(peticion);
    try {
      return await atender(peticion, env);
    } catch (e) {
      if (e instanceof Fallo) return responder({ error: e.message }, e.estado);
      console.error(e);
      return responder({ error: 'Algo salió mal. Intenta otra vez' }, 500);
    }
  },
};
