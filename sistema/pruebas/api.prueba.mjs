// Prueba la API con "npm run dev" encendido y los usuarios de prueba cargados.
// Crea productos de prueba: usarla solo sobre una base que se pueda borrar.
import assert from 'node:assert/strict';
import { pedir } from './sesion.mjs';
let paso = 0;
const bien = (c, texto) => { assert.ok(c, texto); console.log(`ok ${++paso} - ${texto}`); };

let [e, j] = await pedir(null, 'productos'); bien(e === 401, 'sin sesión no se ve nada');
[e, j] = await pedir('nadie', 'productos'); bien(e === 401, 'una cuenta que no existe no entra');
[e, j] = await pedir('admin', 'productos'); bien(e === 200 && j.length >= 171, 'lista de productos');
[e, j] = await pedir('admin', 'yo'); bien(j.jefatura && j.opciones.sucursales.length === 2, 'datos del usuario y opciones');

const nuevo = { titulo: '  Biblia   de prueba ', editorial: 'vida', version: 'rvr 60', cubierta: 'imitacion cuero', categoria: 'biblias', precio: 'Q 100', isbn: '978-1-55829-086-4', unidades: { 1: '3' } };
[e, j] = await pedir('telefono.cc', 'productos', 'POST', nuevo); bien(e === 400, 'el teléfono exige nombre');
[e, j] = await pedir('telefono.cc', 'productos', 'POST', { ...nuevo, quien: { id: 6, pin: '0000' } }); bien(e === 400 && /PIN/.test(j.error), 'PIN incorrecto rechazado');
[e, j] = await pedir('telefono.cc', 'productos', 'POST', { ...nuevo, quien: { id: 7, pin: '1234' } }); bien(e === 400, 'no firma una empleada de otra sucursal');
[e, j] = await pedir('telefono.cc', 'productos', 'POST', { ...nuevo, unidades: { 2: '1' }, quien: { id: 6, pin: '1234' } }); bien(e === 403, 'el teléfono no mete unidades en otra sucursal');
[e, j] = await pedir('telefono.cc', 'productos', 'POST', { ...nuevo, categoria: 'Inventada', quien: { id: 6, pin: '1234' } }); bien(e === 403, 'la empleada no crea categorías');
[e, j] = await pedir('telefono.cc', 'productos', 'POST', { ...nuevo, quien: { id: 6, pin: '1234' } });
bien(e === 201 && j.id > 171, `empleada crea producto (ID ${j.id})`);
const id = j.id;
bien(j.avisos.some((a) => a.startsWith('Precio distinto')), 'avisa precio distinto con el mismo ISBN');
[e, j] = await pedir('admin', `productos/${id}`);
const p = j.producto;
bien(p.titulo === 'Biblia de prueba' && p.editorial === 'Editorial Vida' && p.version === 'RVR1960' && p.cubierta === 'Imitación piel' && p.categoria === 'Biblias' && p.precio_centavos === 10000, 'reconoce lo escrito de otra forma');
bien(p.stock_total === 3 && j.pendientes.length >= 2, 'existencias y pendientes del producto nuevo');

const cambio = { ...p, precio: '120', precio_oferta: '', visible_web: true, activo: true, actualizado_en: p.actualizado_en };
[e, j] = await pedir('telefono.cc', `productos/${id}`, 'PUT', cambio); bien(e === 403, 'la empleada no cambia precios');
[e, j] = await pedir('jefe', `productos/${id}`, 'PUT', { ...cambio, precio_oferta: '130' }); bien(e === 400, 'oferta mayor que el precio rechazada');
[e, j] = await pedir('jefe', `productos/${id}`, 'PUT', { ...cambio, precio_oferta: '90' }); bien(e === 200, 'jefe cambia precio y pone oferta');
[e, j] = await pedir('subjefe', `productos/${id}`, 'PUT', cambio); bien(e === 409, 'no pisa un cambio hecho por otra persona');
[e, j] = await pedir('admin', `productos/${id}`); bien(j.producto.precio_vigente_centavos === 9000 && j.producto.precio_centavos === 12000, 'la oferta no borra el precio normal');
const pend = j.pendientes[0].id;
[e] = await pedir('telefono.cc', `pendientes/${pend}/resolver`, 'POST', {}); bien(e === 403, 'la empleada no cierra pendientes');
[e] = await pedir('jefe', `pendientes/${pend}/resolver`, 'POST', {}); bien(e === 200, 'jefe cierra un pendiente');
[e] = await pedir('admin', 'productos', 'POST', { titulo: 'x' }, { Origin: 'https://otro.example' }); bien(e === 403, 'rechaza cambios desde otra página');
[e] = await pedir('admin', 'productos', 'POST', { titulo: '' }); bien(e === 400, 'el título es obligatorio');
[e] = await pedir('admin', 'productos/99999'); bien(e === 404, 'producto inexistente');
for (let i = 0; i < 5; i++) await pedir('telefono.20oc', 'productos', 'POST', { titulo: 'x', quien: { id: 7, pin: '9999' } });
[e] = await pedir('telefono.20oc', 'productos', 'POST', { titulo: 'x', quien: { id: 7, pin: '1234' } }); bien(e === 429, 'bloquea el PIN tras 5 intentos');
