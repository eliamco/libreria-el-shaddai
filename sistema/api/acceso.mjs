// Ingreso con usuario y contraseña, sesiones y permisos.
export class Fallo extends Error {
  constructor(estado, mensaje) { super(mensaje); this.estado = estado; }
}

const JEFATURA = ['admin', 'jefe', 'subjefe'];
export const esJefatura = (u) => JEFATURA.includes(u.rol);
export const exigirJefatura = (u) => { if (!esJefatura(u)) throw new Fallo(403, 'Tu usuario no tiene permiso para esto'); };

// Solo en la computadora: "npm run dev" define MODO_LOCAL y además la dirección debe ser local.
export const esLocal = (peticion, env) =>
  env.MODO_LOCAL === '1' && ['localhost', '127.0.0.1'].includes(new URL(peticion.url).hostname);

// ---------- cifrado ----------
// El plan gratis da muy poco procesador por petición, así que se usan pocas vueltas. Lo compensan:
// el bloqueo por intentos y, en las contraseñas, un secreto que vive en Cloudflare y no en la base.
// La sal guarda cuántas vueltas se usaron ("10000:..."); las antiguas, sin número, usaron 100000.
export const VUELTAS = 10000;
const hex = (datos) => [...new Uint8Array(datos)].map((x) => x.toString(16).padStart(2, '0')).join('');
const bytes = (texto) => new TextEncoder().encode(texto);

export async function resumirPin(pin, sal) {
  const vueltas = Number(/^(\d+):/.exec(sal)?.[1]) || 100000;
  const base = await crypto.subtle.importKey('raw', bytes(pin), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(sal), iterations: vueltas }, base, 256));
}

function secreto(peticion, env) {
  if (env.SECRETO_CLAVES?.length >= 32) return env.SECRETO_CLAVES;
  if (esLocal(peticion, env)) return 'secreto-solo-para-la-computadora-de-prueba';
  throw new Fallo(503, 'Falta configurar el secreto de las contraseñas en Cloudflare');
}

async function resumirClave(peticion, env, clave, sal) {
  const llave = await crypto.subtle.importKey('raw', bytes(secreto(peticion, env)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', llave, bytes(await resumirPin(clave, sal))));
}

const FACILES = ['12345678', '123456789', '1234567890', 'password', 'contraseña', 'contrasena', 'qwertyui', 'elshaddai', 'shaddai123', 'libreria', 'jesucristo'];

// Devuelve las columnas listas para guardar una contraseña nueva.
export async function prepararClave(peticion, env, clave, usuario) {
  if (typeof clave !== 'string' || clave.length < 8) throw new Fallo(400, 'La contraseña debe tener al menos 8 caracteres');
  if (clave.length > 100) throw new Fallo(400, 'La contraseña es demasiado larga');
  const baja = clave.toLowerCase();
  if (FACILES.includes(baja) || baja === String(usuario).toLowerCase() || /^(.)\1+$/.test(clave)) throw new Fallo(400, 'Esa contraseña es muy fácil de adivinar. Usa otra');
  const sal = `${VUELTAS}:${crypto.randomUUID()}`;
  return { clave_sal: sal, clave_hash: await resumirClave(peticion, env, clave, sal), clave_intentos: 0, clave_bloqueada_hasta: null };
}

// Cuenta el intento ANTES de comprobar, para que muchos envíos a la vez no salten el límite.
// Al quinto intento fallido se bloquea 15 minutos; acertar pone la cuenta en cero.
async function gastarIntento(env, id, columnas) {
  const [cuenta, bloqueo] = columnas;
  const fila = await env.DB.prepare(
    `UPDATE usuarios SET ${cuenta} = CASE WHEN ${bloqueo} IS NOT NULL AND ${bloqueo} <= datetime('now') THEN 1 ELSE ${cuenta} + 1 END,
       ${bloqueo} = CASE WHEN ${bloqueo} > datetime('now') THEN ${bloqueo} ELSE NULL END
     WHERE id = ? RETURNING ${cuenta} AS intentos, ${bloqueo} AS hasta`,
  ).bind(id).first();
  if (fila.hasta || fila.intentos > 5) {
    if (!fila.hasta) await env.DB.prepare(`UPDATE usuarios SET ${bloqueo} = datetime('now','+15 minutes') WHERE id = ?`).bind(id).run();
    throw new Fallo(429, 'Demasiados intentos. Espera 15 minutos');
  }
}
const acierto = (env, id, [cuenta, bloqueo]) => env.DB.prepare(`UPDATE usuarios SET ${cuenta} = 0, ${bloqueo} = NULL WHERE id = ?`).bind(id).run();
const DE_CLAVE = ['clave_intentos', 'clave_bloqueada_hasta'];
const DE_PIN = ['pin_intentos', 'pin_bloqueado_hasta'];

export async function comprobarClave(peticion, env, fila, clave) {
  await gastarIntento(env, fila.id, DE_CLAVE);
  const bien = (await resumirClave(peticion, env, String(clave ?? '').slice(0, 100), fila.clave_sal)) === fila.clave_hash;
  if (bien) await acierto(env, fila.id, DE_CLAVE);
  return bien;
}

// ---------- sesiones ----------
const huella = async (texto) => hex(await crypto.subtle.digest('SHA-256', bytes(texto)));
// El teléfono de la tienda se queda con la sesión abierta; las empleadas firman cada cosa con su PIN.
const DIAS = { telefono: 90, admin: 7, jefe: 7, subjefe: 7 };

const nombreGalleta = (peticion, env) => (esLocal(peticion, env) ? 'sesion' : '__Host-sesion');
function galleta(peticion, env, valor, segundos) {
  const segura = esLocal(peticion, env) ? '' : '; Secure';
  return `${nombreGalleta(peticion, env)}=${valor}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${segundos}${segura}`;
}
function leerGalleta(peticion, env) {
  const nombre = nombreGalleta(peticion, env);
  return (peticion.headers.get('Cookie') ?? '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${nombre}=`))?.slice(nombre.length + 1);
}

// Si olvidan la contraseña del admin (o al publicar por primera vez): se crea en Cloudflare el secreto
// CLAVE_RECUPERACION (16 caracteres o más), se entra como "admin" con él, se cambia la contraseña y se borra.
async function recuperar(peticion, env, nombre, clave) {
  if (nombre !== 'admin' || !(env.CLAVE_RECUPERACION?.length >= 16) || clave !== env.CLAVE_RECUPERACION) return null;
  await env.DB.prepare("INSERT OR IGNORE INTO usuarios (nombre, rol, usuario) VALUES ('Administrador', 'admin', 'admin')").run();
  // La contraseña olvidada se borra (para poder poner otra) y se cierran las sesiones que hubiera.
  await env.DB.batch([
    env.DB.prepare("UPDATE usuarios SET rol = 'admin', sucursal_id = NULL, activo = 1, clave_hash = NULL, clave_sal = NULL, clave_intentos = 0, clave_bloqueada_hasta = NULL WHERE usuario = 'admin'"),
    env.DB.prepare("DELETE FROM sesiones WHERE usuario_id = (SELECT id FROM usuarios WHERE usuario = 'admin')"),
  ]);
  return env.DB.prepare("SELECT id, rol FROM usuarios WHERE usuario = 'admin'").first();
}

export async function entrar(peticion, env, datos) {
  secreto(peticion, env); // falla pronto si falta configurar
  const nombre = String(datos.usuario ?? '').trim().toLowerCase().slice(0, 60);
  const clave = String(datos.clave ?? '');
  const mal = new Fallo(401, 'Usuario o contraseña incorrectos');
  let fila = await recuperar(peticion, env, nombre, clave);
  if (!fila) {
    fila = await env.DB.prepare('SELECT id, rol, clave_hash, clave_sal FROM usuarios WHERE usuario = ? AND activo = 1').bind(nombre).first();
    if (!fila?.clave_hash) {
      await resumirPin(clave.slice(0, 100), `${VUELTAS}:relleno`); // que tarde parecido exista o no el usuario
      throw mal;
    }
    if (!(await comprobarClave(peticion, env, fila, clave))) throw mal;
  }
  return abrirSesion(peticion, env, fila);
}

export async function abrirSesion(peticion, env, { id, rol }) {
  const dias = DIAS[rol];
  if (!dias) throw new Fallo(403, 'Ese usuario no puede entrar al panel');
  const valor = hex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sesiones WHERE expira_en <= datetime('now')"),
    env.DB.prepare("INSERT INTO sesiones (huella, usuario_id, expira_en) VALUES (?, ?, datetime('now', ?))").bind(await huella(valor), id, `+${dias} days`),
  ]);
  return galleta(peticion, env, valor, dias * 86400);
}

export async function salir(peticion, env) {
  const valor = leerGalleta(peticion, env);
  if (valor) await env.DB.prepare('DELETE FROM sesiones WHERE huella = ?').bind(await huella(valor)).run();
  return galleta(peticion, env, '', 0);
}

export async function usuarioActual(peticion, env) {
  const valor = leerGalleta(peticion, env);
  const u = valor && await env.DB.prepare(
    `SELECT u.id, u.nombre, u.rol, u.sucursal_id, u.usuario FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
     WHERE s.huella = ? AND s.expira_en > datetime('now') AND u.activo = 1`,
  ).bind(await huella(valor)).first();
  if (!u) throw new Fallo(401, 'Inicia sesión');
  return u;
}

// Cambiar la propia contraseña. El teléfono de sucursal no: la maneja el admin.
export async function cambiarClave(peticion, env, usuario, datos) {
  if (usuario.rol === 'telefono') throw new Fallo(403, 'La contraseña del teléfono la cambia el admin');
  const fila = await env.DB.prepare('SELECT id, clave_hash, clave_sal FROM usuarios WHERE id = ?').bind(usuario.id).first();
  // Quien entró con la clave de recuperación todavía no tiene contraseña propia.
  if (fila.clave_hash && !(await comprobarClave(peticion, env, fila, datos.actual))) throw new Fallo(400, 'La contraseña actual no es correcta');
  const nuevas = await prepararClave(peticion, env, datos.nueva, usuario.usuario);
  const campos = Object.keys(nuevas);
  await env.DB.batch([
    env.DB.prepare(`UPDATE usuarios SET ${campos.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).bind(...Object.values(nuevas), usuario.id),
    env.DB.prepare('DELETE FROM sesiones WHERE usuario_id = ?').bind(usuario.id),
    env.DB.prepare("INSERT INTO cambios (usuario_id, entidad, entidad_id, campo, antes, despues) VALUES (?, 'usuario', ?, 'usuario', NULL, 'Cambió su contraseña')").bind(usuario.id, usuario.id),
  ]);
  return abrirSesion(peticion, env, usuario);
}

// Quién firma un cambio. En el teléfono de sucursal se pide nombre y PIN.
export async function responsable(env, usuario, quien) {
  if (usuario.rol !== 'telefono') return usuario;
  // Puede firmar en el teléfono de cualquier sucursal: la venta queda en la sucursal del teléfono y con su nombre.
  const e = await env.DB.prepare("SELECT * FROM usuarios WHERE id = ? AND rol = 'empleada' AND activo = 1")
    .bind(Number(quien?.id) || 0).first();
  if (!e || !e.pin_hash) throw new Fallo(400, 'Elige tu nombre');
  await gastarIntento(env, e.id, DE_PIN);
  if ((await resumirPin(String(quien.pin ?? '').slice(0, 10), e.pin_sal)) !== e.pin_hash) throw new Fallo(400, 'PIN incorrecto');
  await acierto(env, e.id, DE_PIN);
  return e;
}
