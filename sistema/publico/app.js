import { estado, api, h, icono, ROLES } from './comun.js';
import { productos, ficha } from './productos.js';
import { inicio } from './inicio.js';
import { pedidos } from './pedidos.js';
import { reportes, pendientes } from './reportes.js';
import { mostrador } from './mostrador.js';
import { ventas } from './ventas.js';
import { usuarios } from './usuarios.js';
import { lote } from './fotos.js';
import { ordenes, orden } from './ordenes.js';
import { apagarCamara } from './camara.js';
import { caja } from './caja.js';
import { rrhh } from './rrhh.js';
import { miEspacio } from './personal.js';

const app = document.getElementById('app');
const MENU = [['', 'Inicio'], ['vender', 'Vender'], ['productos', 'Productos'], ['agotados', 'Agotados'], ['ordenes', 'Pedidos web'], ['entradas', 'Entradas'], ['ventas', 'Ventas'], ['caja', 'Caja'], ['mi', 'Mis vacaciones']];
// Barra de abajo en el teléfono: lo que más se usa; el resto va en "Más".
const ABAJO = [['', 'Inicio', 'inicio'], ['productos', 'Productos', 'libro'], ['vender', 'Vender', 'camara'], ['agotados', 'Agotados', 'agotado']];
const MAS = [['ordenes', 'Pedidos web', 'caja'], ['entradas', 'Entradas', 'caja'], ['ventas', 'Ventas', 'recibo'], ['caja', 'Caja', 'dinero'], ['mi', 'Mis vacaciones', 'calendario'], ['rrhh', 'RR. HH.', 'personas'], ['reportes', 'Reportes', 'grafica'], ['usuarios', 'Usuarios', 'personas']];

const cabecera = (arriba, centro = '', fin = '') => `<header class="headerSticky">
  <div class="barraSuperior">${arriba}</div>
  <nav class="menuCategorias">
    <a class="logoArea" href="#/"><img src="logo.png" alt="Logo Librería El Shaddai" class="logoMenu">
      <span class="textoLogo"><span class="subtituloLogo">Panel de la librería</span><span class="tituloLogo">El Shaddai</span></span></a>
    <p class="sloganHeader">Sirviendo a la comunidad cristiana desde 1997</p>
    ${centro}${fin}
  </nav></header>`;

const pie = '<footer class="footerBottom">© 2026 Librería Cristiana El Shaddai · Coatepeque, Guatemala</footer>';

export function marco(activo, contenido) {
  const { yo } = estado;
  const sucursal = yo.opciones.sucursales.find((s) => s.id === yo.sucursal_id)?.nombre;
  const extra = yo.jefatura ? MAS : MAS.filter(([v]) => !['reportes', 'usuarios', 'rrhh'].includes(v));
  const todo = yo.jefatura ? [...MENU, ['rrhh', 'RR. HH.'], ['reportes', 'Reportes'], ['usuarios', 'Usuarios']] : MENU;
  const menu = `<div class="menuLinks" id="menuLinks">${todo.map(([v, t]) => `<a href="#/${v}" class="${activo === v ? 'activo' : ''}">${t}</a>`).join('')}</div>`;
  const nombre = `<b>${h(yo.nombre)}</b><small>${ROLES[yo.rol]}</small>`;
  const inicial = `<span class="inicial">${h(yo.nombre.trim()[0] || '?')}</span>`;
  const quien = `<div class="usuario">${yo.rol === 'telefono' ? `<span class="quien">${nombre}</span>${inicial}` : `<a href="#/cuenta" title="Mi cuenta"><span class="quien">${nombre}</span>${inicial}</a>`}
    <button type="button" id="salir" class="botonRedondo" title="Cerrar sesión" aria-label="Cerrar sesión">${icono('salir')}</button></div>`;
  const enMas = extra.some(([v]) => v === activo);
  const barraInferior = `<nav class="barraInferior" aria-label="Menú principal">
    ${ABAJO.map(([v, t, i]) => `<a href="#/${v}" class="${v === 'vender' ? 'central' : ''} ${activo === v ? 'activo' : ''}" ${activo === v ? 'aria-current="page"' : ''}><span class="pastilla">${icono(i)}</span><span>${t}</span></a>`).join('')}
    <button type="button" id="botonMas" class="${enMas ? 'activo' : ''}" aria-haspopup="dialog" aria-expanded="false"><span class="pastilla">${icono('mas3')}</span><span>Más</span></button>
  </nav>
  <div class="velo oculto" id="velo"></div>
  <div class="hoja oculto" id="hoja" role="dialog" aria-label="Más opciones">
    <div class="agarre"></div>
    <div class="hojaUsuario">${inicial}<span class="quien">${nombre}</span></div>
    <div class="hojaRejilla">${extra.map(([v, t, i]) => `<a href="#/${v}" class="${activo === v ? 'activo' : ''}">${icono(i)}<span>${t}</span></a>`).join('')}
      ${yo.rol === 'telefono' ? '' : `<a href="#/cuenta">${icono('usuario')}<span>Mi cuenta</span></a>`}</div>
    <button type="button" class="boton ancho peligro" id="salirHoja">${icono('salir')}Cerrar sesión</button>
  </div>`;
  app.innerHTML = `${cabecera(`Panel de la librería${sucursal ? ` · ${h(sucursal)}` : ''}${yo.local ? ' · Modo de prueba' : ''}`, menu, quien)}
    <main class="contenido">${contenido}</main>
    ${pie}${barraInferior}`;
  const hoja = document.getElementById('hoja');
  const velo = document.getElementById('velo');
  const botonMas = document.getElementById('botonMas');
  const cerrarHoja = () => { hoja.classList.add('oculto'); velo.classList.add('oculto'); botonMas.setAttribute('aria-expanded', 'false'); };
  botonMas.addEventListener('click', () => {
    const abrir = hoja.classList.contains('oculto');
    hoja.classList.toggle('oculto', !abrir); velo.classList.toggle('oculto', !abrir);
    botonMas.setAttribute('aria-expanded', String(abrir));
  });
  velo.addEventListener('click', cerrarHoja);
  hoja.querySelectorAll('a').forEach((a) => a.addEventListener('click', cerrarHoja));
  const salir = async () => {
    try { await api('salir', 'POST', {}); } catch (error) { alert(error.message); return; }
    // Se recarga para no dejar nada del usuario anterior en la pantalla.
    history.replaceState(null, '', '#/');
    location.reload();
  };
  document.getElementById('salir').addEventListener('click', salir);
  document.getElementById('salirHoja').addEventListener('click', salir);
}

async function ingreso(aviso = '') {
  let info = {};
  try { info = await api('ingreso'); } catch { /* sin conexión: se muestra el formulario igual */ }
  app.innerHTML = `<main class="ingreso">
    <section class="ingresoMarca">
      <div class="marcaContenido">
        <img src="logo.png" alt="Logo Librería El Shaddai" class="marcaLogo">
        <p class="marcaLema">Sirviendo a la comunidad cristiana desde 1997</p>
        <h2>Librería Cristiana<br>El Shaddai</h2>
        <ul class="marcaLista"><li>${icono('libro')}Inventario siempre al día</li><li>${icono('camara')}Ventas con el lector de códigos</li><li>${icono('caja')}Dos sucursales, un solo control</li></ul>
      </div>
      <p class="marcaPie">Coatepeque, Guatemala</p>
    </section>
    <section class="ingresoForma"><div class="tarjetaIngreso">
      <img src="logo.png" alt="" class="logoMovil">
      <p class="saludo">Bienvenido</p>
      <h1>Ingresa a tu panel</h1>
      <form id="entrar">
        <label>Usuario<span class="campo">${icono('usuario')}<input name="usuario" required autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="Tu usuario"></span></label>
        <label>Contraseña<span class="campo">${icono('candado')}<input name="clave" type="password" required autocomplete="current-password" placeholder="Tu contraseña"><button type="button" id="ver" class="ojo" aria-label="Mostrar contraseña" aria-pressed="false">${icono('ojo')}</button></span></label>
        <div id="errorIngreso" role="alert">${aviso ? `<div class="cajaAviso">${h(aviso)}</div>` : ''}</div>
        <button class="boton verde grande ancho">Entrar</button>
      </form>
      <p class="ayuda">¿Olvidaste tu contraseña? Pídesela al administrador.</p>
      ${info.prueba ? `<p class="cajaAviso prueba"><b>Modo de prueba.</b> Usuarios: ${h(info.prueba.usuarios)}. Contraseña de todos: <b>${h(info.prueba.clave)}</b></p>` : ''}
    </div></section></main>`;
  const form = document.getElementById('entrar');
  document.getElementById('ver').addEventListener('click', (e) => { const ver = form.elements.clave.type === 'password'; form.elements.clave.type = ver ? 'text' : 'password'; e.currentTarget.setAttribute('aria-pressed', String(ver)); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const boton = form.querySelector('button');
    boton.disabled = true;
    try {
      await api('ingreso', 'POST', { usuario: form.elements.usuario.value, clave: form.elements.clave.value });
      history.replaceState(null, '', '#/');
      await iniciar();
    } catch (error) {
      document.getElementById('errorIngreso').innerHTML = `<div class="cajaError">${h(error.message)}</div>`;
      form.elements.clave.value = '';
      boton.disabled = false;
    }
  });
}

function cuenta(pantalla) {
  const { yo } = estado;
  if (yo.rol === 'telefono') { pantalla('-', '<div class="pagina"><p class="cajaAviso">La contraseña del teléfono la cambia el admin.</p></div>'); return; }
  const campo = (nombre, texto, tipo) => `<label>${texto}<input name="${nombre}" type="password" required ${nombre === 'actual' ? '' : 'minlength="8"'} maxlength="100" autocomplete="${tipo}"></label>`;
  if (!pantalla('-', `<div class="pagina estrecha">
    <div class="encabezadoPagina"><h1>Mi cuenta</h1><p>${h(yo.nombre)} · usuario <b>${h(yo.usuario)}</b></p></div>
    <form class="bloque apilado" id="cambiar"><h2>Cambiar contraseña</h2>
      ${yo.tiene_clave ? campo('actual', 'Contraseña actual', 'current-password') : '<p class="cajaAviso">Todavía no tienes contraseña. Crea una ahora.</p>'}
      ${campo('nueva', 'Contraseña nueva (8 caracteres o más)', 'new-password')}
      ${campo('repetida', 'Repite la contraseña nueva', 'new-password')}
      <div id="resultadoClave" role="status"></div>
      <button class="boton verde">Guardar contraseña</button></form></div>`)) return;
  const form = document.getElementById('cambiar');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { actual, nueva, repetida } = Object.fromEntries(new FormData(form));
    const salida = document.getElementById('resultadoClave');
    if (nueva !== repetida) { salida.innerHTML = '<div class="cajaError">Las dos contraseñas nuevas no son iguales.</div>'; return; }
    const boton = form.querySelector('button');
    boton.disabled = true;
    try {
      await api('clave', 'POST', { actual, nueva });
      estado.yo = await api('yo');
      form.reset();
      salida.innerHTML = '<div class="cajaBien">Contraseña cambiada. Las sesiones en otros aparatos se cerraron.</div>';
    } catch (error) { salida.innerHTML = `<div class="cajaError">${h(error.message)}</div>`; }
    boton.disabled = false;
  });
}

let turno = 0;
async function mostrar() {
  if (!estado.yo) return;
  apagarCamara();
  const mio = ++turno;
  const vigente = () => mio === turno;
  // Una respuesta que llega tarde no debe pintar encima de la pantalla que ya se abrió.
  const pantalla = (...datos) => { if (vigente()) marco(...datos); return vigente(); };
  const [, vista = '', id] = location.hash.split('/');
  try {
    // En el teléfono de sucursal la lista de empleadas puede haber cambiado desde otro aparato.
    if (estado.yo.rol === 'telefono') estado.yo = await api('yo');
    if (!vigente()) return;
    if (vista === 'productos') await productos(pantalla);
    else if (vista === 'nuevo') await ficha(pantalla, null);
    else if (vista === 'producto') await ficha(pantalla, Number(id));
    else if (vista === 'vender') await mostrador(pantalla, 'venta', vigente);
    else if (vista === 'entradas') await mostrador(pantalla, 'entrada', vigente);
    else if (vista === 'ventas') await ventas(pantalla);
    else if (vista === 'caja') await caja(pantalla);
    else if (vista === 'rrhh') await rrhh(pantalla);
    else if (vista === 'mi') await miEspacio(pantalla);
    else if (vista === 'usuarios') await usuarios(pantalla);
    else if (vista === 'agotados') await pedidos(pantalla);
    else if (vista === 'ordenes') await ordenes(pantalla);
    else if (vista === 'orden') await orden(pantalla, Number(id));
    else if (vista === 'reportes') await reportes(pantalla);
    else if (vista === 'pendientes') await pendientes(pantalla);
    else if (vista === 'fotos') await lote(pantalla);
    else if (vista === 'cuenta') cuenta(pantalla);
    else await inicio(pantalla);
    window.scrollTo(0, 0);
  } catch (error) {
    if (!vigente()) return;
    if (error.estado === 401) { estado.yo = null; ingreso('Tu sesión terminó. Entra otra vez.'); } else marco('-', `<div class="pagina"><p class="cajaError">${h(error.message)}</p></div>`);
  }
}

async function iniciar() {
  try { estado.yo = await api('yo'); } catch (error) { return ingreso(error.estado === 401 ? '' : error.message); }
  mostrar();
}
window.addEventListener('hashchange', mostrar);
iniciar();
