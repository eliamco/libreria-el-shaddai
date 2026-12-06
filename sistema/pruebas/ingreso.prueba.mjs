// Con "npm run dev" encendido y una base que se pueda borrar.
import assert from 'node:assert/strict';
import { BASE, ingresar, pedir, conGalleta } from './sesion.mjs';
let n = 0; const bien = (c, t) => { assert.ok(c, t); console.log(`ok ${++n} - ${t}`); };
const sello = Date.now() % 1000000;
const cuenta = `prueba${sello}`;

let r = await ingresar('admin');
bien(r.estado === 200 && /HttpOnly/.test(r.completa) && /SameSite=Strict/.test(r.completa), 'el admin entra; la galleta no la lee la página');
r = await ingresar('ADMIN '); bien(r.estado === 200, 'el usuario no distingue mayúsculas');
const malo = await ingresar('admin', 'otra-cosa-1'); const nadie = await ingresar('no-existe', 'otra-cosa-1');
bien(malo.estado === 401 && nadie.estado === 401 && malo.datos.error === nadie.datos.error && !malo.galleta, 'mismo mensaje si el usuario existe o no');
await ingresar('admin');
let [e] = await conGalleta('sesion=inventada', 'productos'); bien(e === 401, 'una galleta inventada no sirve');
[e] = await conGalleta('prueba=admin', 'productos'); bien(e === 401, 'la antigua galleta de prueba no sirve');
const otro = await fetch(`${BASE}/api/ingreso`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://otra.example' }, body: '{}' });
bien(otro.status === 403, 'no se puede entrar desde otra página');

const nuevo = { rol: 'subjefe', nombre: 'Hermano', usuario: cuenta };
[e] = await pedir('admin', 'usuarios', 'POST', { ...nuevo, clave: 'corta' }); bien(e === 400, 'contraseña corta rechazada');
[e] = await pedir('admin', 'usuarios', 'POST', { ...nuevo, clave: '12345678' }); bien(e === 400, 'contraseña muy fácil rechazada');
[e] = await pedir('admin', 'usuarios', 'POST', nuevo); bien(e === 400, 'exige contraseña');
let [, j] = await pedir('admin', 'usuarios', 'POST', { ...nuevo, clave: 'primera-clave-9' }); const id = j.id; bien(id > 0, 'el admin crea la cuenta');
[, j] = await pedir('admin', 'usuarios'); const fila = j.find((u) => u.id === id);
bien(fila.tiene_clave && !('clave_hash' in fila) && !('clave_sal' in fila), 'la contraseña nunca sale del servidor');

const a = await ingresar(cuenta, 'primera-clave-9'); const b = await ingresar(cuenta, 'primera-clave-9');
bien(a.estado === 200 && a.galleta !== b.galleta, 'cada aparato tiene su sesión');
[e] = await conGalleta(a.galleta, 'clave', 'POST', { actual: 'mala', nueva: 'segunda-clave-9' }); bien(e === 400, 'cambiar pide la contraseña actual');
let galleta; [e, , galleta] = await conGalleta(a.galleta, 'clave', 'POST', { actual: 'primera-clave-9', nueva: 'segunda-clave-9' }); bien(e === 200, 'cambia su contraseña');
bien((await conGalleta(galleta, 'yo'))[0] === 200 && (await conGalleta(b.galleta, 'yo'))[0] === 401 && (await conGalleta(a.galleta, 'yo'))[0] === 401, 'sigue donde la cambió y se cierran las demás');
bien((await ingresar(cuenta, 'primera-clave-9')).estado === 401 && (await ingresar(cuenta, 'segunda-clave-9')).estado === 200, 'la vieja ya no sirve');

[e] = await pedir('admin', `usuarios/${id}`, 'PUT', { ...nuevo, clave: 'tercera-clave-9' }); bien(e === 200 && (await conGalleta(galleta, 'yo'))[0] === 401, 'si el admin la cambia, se cierra su sesión');
const c = await ingresar(cuenta, 'tercera-clave-9');
[e] = await conGalleta(c.galleta, 'salir', 'POST', {}); bien((await conGalleta(c.galleta, 'yo'))[0] === 401, 'al salir, la galleta deja de servir');
const d = await ingresar(cuenta, 'tercera-clave-9');
[e] = await pedir('admin', `usuarios/${id}`, 'PUT', { ...nuevo, activo: false }); bien((await conGalleta(d.galleta, 'yo'))[0] === 401 && (await ingresar(cuenta, 'tercera-clave-9')).estado === 401, 'desactivado: fuera y no vuelve a entrar');
await pedir('admin', `usuarios/${id}`, 'PUT', { ...nuevo, activo: true });

const tanda = await Promise.all(Array.from({ length: 12 }, () => ingresar(cuenta, 'adivinando-1')));
bien(tanda.filter((x) => x.estado === 401).length <= 5 && tanda.some((x) => x.estado === 429), 'muchos intentos a la vez no saltan el límite');
bien((await ingresar(cuenta, 'tercera-clave-9')).estado === 429, 'bloqueado aunque ahora sea la correcta');
[e] = await pedir('admin', `usuarios/${id}`, 'PUT', { ...nuevo, clave: 'cuarta-clave-99' }); bien((await ingresar(cuenta, 'cuarta-clave-99')).estado === 200, 'el admin desbloquea poniendo una nueva');

[e] = await pedir('telefono.cc', 'clave', 'POST', { actual: 'prueba1234', nueva: 'otra-clave-123' }); bien(e === 403, 'el teléfono no cambia su contraseña');
[e] = await pedir('jefe', 'usuarios', 'POST', { rol: 'jefe', nombre: 'X', usuario: `x${sello}`, clave: 'una-clave-larga' }); bien(e === 403, 'el jefe no crea cuentas de ingreso');
bien((await ingresar('admin', 'recuperacion-sin-configurar')).estado === 401, 'sin secreto de recuperación no hay puerta extra');
