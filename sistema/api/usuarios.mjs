// Usuarios, contraseñas y PIN. Jefatura maneja a las empleadas; las cuentas que entran al panel, solo el admin.
import { Fallo, exigirJefatura, resumirPin, prepararClave, VUELTAS } from './acceso.mjs';

const ROLES = ['admin', 'jefe', 'subjefe', 'empleada', 'telefono'];

export async function listar(env, usuario) {
  exigirJefatura(usuario);
  return (await env.DB.prepare(
    `SELECT id, nombre, rol, usuario, sucursal_id, activo, pin_hash IS NOT NULL AS tiene_pin, clave_hash IS NOT NULL AS tiene_clave
     FROM usuarios WHERE ?1 = 'admin' OR rol = 'empleada' ORDER BY activo DESC, rol = 'empleada', nombre`,
  ).bind(usuario.rol).all()).results;
}

export async function guardar(peticion, env, usuario, id, datos) {
  exigirJefatura(usuario);
  const antes = id ? await env.DB.prepare('SELECT * FROM usuarios WHERE id = ?').bind(id).first() : null;
  if (id && !antes) throw new Fallo(404, 'Ese usuario no existe');
  const rol = antes ? antes.rol : String(datos.rol ?? '');
  if (!ROLES.includes(rol)) throw new Fallo(400, 'Elige el tipo de usuario');
  if (usuario.rol !== 'admin' && rol !== 'empleada') throw new Fallo(403, 'Solo el admin maneja ese tipo de usuario');

  const nombre = String(datos.nombre ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!nombre) throw new Fallo(400, 'Falta el nombre');
  const activo = datos.activo === false ? 0 : 1;
  if (id === usuario.id && !activo) throw new Fallo(400, 'No puedes desactivar tu propio usuario');

  let sucursal = null;
  if (rol === 'empleada' || rol === 'telefono') {
    sucursal = Number(datos.sucursal_id);
    if (!(await env.DB.prepare('SELECT id FROM sucursales WHERE id = ? AND activa = 1').bind(sucursal || 0).first())) throw new Fallo(400, 'Elige la sucursal');
  }
  let cuenta = null;
  if (rol !== 'empleada') {
    cuenta = String(datos.usuario ?? '').trim().toLowerCase();
    if (!/^[a-z0-9._@-]{3,60}$/.test(cuenta)) throw new Fallo(400, 'Usuario: de 3 letras o más, sin espacios ni tildes (ejemplo: carlos.lopez)');
    if (id === usuario.id && cuenta !== antes.usuario?.toLowerCase()) throw new Fallo(400, 'Tu propio usuario no se cambia desde aquí');
    if (await env.DB.prepare('SELECT id FROM usuarios WHERE usuario = ? AND id <> ?').bind(cuenta, id ?? 0).first()) throw new Fallo(409, 'Ese nombre de usuario ya existe');
  }
  const clave = rol === 'empleada' ? '' : String(datos.clave ?? '');
  if (rol !== 'empleada' && !antes && !clave) throw new Fallo(400, 'Ponle una contraseña');
  if (clave && id === usuario.id) throw new Fallo(400, 'Tu contraseña se cambia en "Mi cuenta"');

  const pin = rol === 'empleada' ? String(datos.pin ?? '').trim() : '';
  if (rol === 'empleada' && !antes && !pin) throw new Fallo(400, 'Ponle un PIN de 4 números');
  if (pin && !/^\d{4}$/.test(pin)) throw new Fallo(400, 'El PIN son 4 números');

  const valores = { nombre, rol, usuario: cuenta, sucursal_id: sucursal, activo };
  if (clave) Object.assign(valores, await prepararClave(peticion, env, clave, cuenta));
  if (pin) {
    const sal = `${VUELTAS}:${crypto.randomUUID()}`;
    Object.assign(valores, { pin_sal: sal, pin_hash: await resumirPin(pin, sal), pin_intentos: 0, pin_bloqueado_hasta: null });
  }
  const campos = Object.keys(valores);
  const sentencia = antes
    ? env.DB.prepare(`UPDATE usuarios SET ${campos.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).bind(...Object.values(valores), id)
    : env.DB.prepare(`INSERT INTO usuarios (${campos.join(', ')}) VALUES (${campos.map(() => '?').join(', ')})`).bind(...Object.values(valores));

  // Queda registrado quién cambió qué. El PIN nunca se anota.
  const cambios = ['nombre', 'usuario', 'sucursal_id', 'activo'].filter((c) => antes && (antes[c] ?? null) !== (valores[c] ?? null)).map((c) => `${c}: ${antes[c]} → ${valores[c]}`);
  if (!antes) cambios.push(`creado: ${nombre} (${rol})`);
  if (pin && antes) cambios.push('PIN cambiado');
  if (clave && antes) cambios.push('contraseña cambiada');
  const nuevo = "(SELECT id FROM usuarios WHERE rowid = last_insert_rowid())";
  // Con contraseña nueva o usuario desactivado se cierran sus sesiones abiertas.
  const cerrar = antes && (clave || !activo) ? [env.DB.prepare('DELETE FROM sesiones WHERE usuario_id = ?').bind(id)] : [];
  const resultados = await env.DB.batch([sentencia, env.DB.prepare(
    `INSERT INTO cambios (usuario_id, entidad, entidad_id, campo, antes, despues) VALUES (?, 'usuario', ${antes ? '?' : nuevo}, 'usuario', NULL, ?)`,
  ).bind(...(antes ? [usuario.id, id, cambios.join('; ') || 'sin cambios'] : [usuario.id, cambios.join('; ')])), ...cerrar]);
  return { id: id ?? resultados[0].meta.last_row_id };
}
