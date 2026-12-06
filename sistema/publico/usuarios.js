// Usuarios y PIN de las empleadas.
import { estado, api, h, ROLES } from './comun.js';

let editando = null; // null = nadie, 0 = nuevo

export async function usuarios(marco) {
  const { yo } = estado;
  if (!yo.jefatura) { marco('usuarios', '<div class="pagina"><p class="cajaAviso">Solo jefatura maneja usuarios.</p></div>'); return; }
  const lista = await api('usuarios');
  const admin = yo.rol === 'admin';
  const sucursales = yo.opciones.sucursales;
  const nombreSucursal = (id) => sucursales.find((s) => s.id === id)?.nombre;

  const formulario = (u) => `<form class="bloque apilado" id="usuario">
    <h2>${u.id ? `Editar a ${h(u.nombre)}` : 'Usuario nuevo'}</h2>
    <div class="rejilla">
      ${admin && !u.id ? `<label>Tipo<select name="rol">${['empleada', 'telefono', 'subjefe', 'jefe', 'admin'].map((r) => `<option value="${r}">${ROLES[r]}</option>`).join('')}</select></label>` : ''}
      <label>Nombre<input name="nombre" value="${h(u.nombre)}" required maxlength="60" autocomplete="off"></label>
      <label data-solo="empleada telefono">Sucursal<select name="sucursal_id">${sucursales.map((s) => `<option value="${s.id}" ${s.id === u.sucursal_id ? 'selected' : ''}>${h(s.nombre)}</option>`).join('')}</select></label>
      <label data-solo="admin jefe subjefe telefono">Usuario para entrar<input name="usuario" value="${h(u.usuario)}" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="60" ${u.id === yo.id ? 'readonly' : ''}></label>
      ${u.id === yo.id ? '' : `<label data-solo="admin jefe subjefe telefono">${u.id ? 'Contraseña nueva (vacía = no cambia)' : 'Contraseña (8 caracteres o más)'}<input name="clave" type="text" maxlength="100" autocomplete="off" spellcheck="false"></label>`}
      <label data-solo="empleada">${u.id ? 'PIN nuevo (vacío = no cambia)' : 'PIN de 4 números'}<input name="pin" type="password" inputmode="numeric" maxlength="4" pattern="\\d{4}" autocomplete="new-password"></label>
    </div>
    ${u.id && u.id !== yo.id ? `<label class="marcar"><input type="checkbox" name="activo" ${u.activo ? 'checked' : ''}>Usuario activo (si lo desmarcas ya no puede entrar ni firmar)</label>` : ''}
    <div id="error"></div>
    <div class="fila"><button class="boton verde">Guardar</button><button type="button" class="boton" id="cancelar">Cancelar</button></div></form>`;

  const actual = editando === 0 ? { rol: 'empleada', nombre: '', usuario: '', activo: 1 } : lista.find((u) => u.id === editando);
  if (!marco('usuarios', `<div class="pagina">
    <div class="encabezadoPagina"><h1>Usuarios</h1></div>
    ${estado.aviso}
    ${actual ? formulario(actual) : '<button type="button" class="boton verde" id="nuevo" style="align-self:flex-start">Agregar usuario</button>'}
    <section class="bloque">${lista.map((u) => `<div class="linea ${u.activo ? '' : 'inactivo'}">
      <span class="persona"><span class="inicial">${h(u.nombre.trim()[0])}</span><span><b>${h(u.nombre)}</b>
        <small>${ROLES[u.rol]}${u.sucursal_id ? ` · ${h(nombreSucursal(u.sucursal_id))}` : ''}${u.usuario ? ` · usuario: ${h(u.usuario)}` : ''}${u.rol !== 'empleada' && !u.tiene_clave ? ' · Sin contraseña' : ''}${u.activo ? '' : ' · Desactivado'}</small></span></span>
      <button type="button" class="boton" data-editar="${u.id}">Editar</button></div>`).join('') || '<p class="vacio">Sin empleadas registradas.</p>'}</section>
  </div>`)) return;
  estado.aviso = '';

  document.getElementById('nuevo')?.addEventListener('click', () => { editando = 0; usuarios(marco); });
  document.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', async () => { editando = Number(b.dataset.editar); await usuarios(marco); window.scrollTo(0, 0); }));
  const form = document.getElementById('usuario');
  if (!form) return;
  const rol = () => form.elements.rol?.value ?? actual.rol;
  const mostrar = () => form.querySelectorAll('[data-solo]').forEach((e) => e.classList.toggle('oculto', !e.dataset.solo.split(' ').includes(rol())));
  form.elements.rol?.addEventListener('change', mostrar);
  mostrar();
  document.getElementById('cancelar').addEventListener('click', () => { editando = null; usuarios(marco); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    d.rol = rol();
    d.activo = form.elements.activo ? form.elements.activo.checked : Boolean(actual.activo);
    const boton = form.querySelector('button');
    boton.disabled = true;
    try {
      await api(actual.id ? `usuarios/${actual.id}` : 'usuarios', actual.id ? 'PUT' : 'POST', d);
      editando = null;
      estado.aviso = '<div class="cajaBien" role="status">Usuario guardado.</div>';
      estado.yo = await api('yo');
      await usuarios(marco);
      window.scrollTo(0, 0);
    } catch (error) {
      document.getElementById('error').innerHTML = `<div class="cajaError" role="alert">${h(error.message)}</div>`;
      boton.disabled = false;
    }
  });
}
