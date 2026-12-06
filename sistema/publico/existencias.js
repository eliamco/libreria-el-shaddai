// En la ficha: corregir existencias, trasladar y ver los movimientos (jefatura).
import { api, h, nuevaClave, fechaCorta } from './comun.js';

const TIPOS = { inicial: 'Inventario inicial', entrada: 'Entrada', venta: 'Venta', anulacion: 'Anulación', ajuste: 'Corrección', traslado: 'Traslado', baja: 'Baja' };

export const panelExistencias = (existencias) => `<section class="bloque" id="existencias">
  <div class="tituloBloque"><h2>Existencias</h2><span class="fila">
    <button type="button" class="boton" data-accion="corregir">Corregir cantidad</button>
    ${existencias.length > 1 ? '<button type="button" class="boton" data-accion="trasladar">Trasladar</button>' : ''}
    <button type="button" class="boton" data-accion="historial">Ver movimientos</button></span></div>
  <div id="zonaExistencias"></div></section>`;

export function activarExistencias(id, existencias, alTerminar) {
  const zona = document.getElementById('zonaExistencias');
  if (!zona) return;
  const sucursales = (elegida) => existencias.map((e) => `<option value="${e.sucursal_id}" ${e.sucursal_id === elegida ? 'selected' : ''}>${h(e.nombre)} (hay ${e.cantidad})</option>`).join('');

  const formulario = (accion) => {
    const traslado = accion === 'trasladar';
    const clave = nuevaClave();
    zona.innerHTML = `<form class="apilado formularioStock">
      <div class="rejilla">
        <label>${traslado ? 'Sale de' : 'Sucursal'}<select name="sucursal_id">${sucursales()}</select></label>
        ${traslado ? `<label>Llega a<select name="destino_id">${sucursales(existencias[1].sucursal_id)}</select></label>` : ''}
        <label>${traslado ? 'Unidades' : 'Cantidad real'}<input name="cantidad" type="number" inputmode="numeric" min="${traslado ? 1 : 0}" max="10000" required></label>
        <label>Motivo<input name="motivo" required minlength="3" maxlength="200"></label>
      </div><div class="cajaError oculto" role="alert"></div>
      <div class="fila"><button class="boton verde">${traslado ? 'Trasladar' : 'Guardar corrección'}</button><button type="button" class="boton" data-cerrar>Cancelar</button></div></form>`;
    const form = zona.querySelector('form');
    form.querySelector('[data-cerrar]').addEventListener('click', () => { zona.innerHTML = ''; });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const boton = form.querySelector('button');
      boton.disabled = true;
      const d = Object.fromEntries(new FormData(form));
      d.antes = existencias.find((x) => x.sucursal_id === Number(d.sucursal_id)).cantidad;
      // Los campos de la ficha no viajan aquí.
      try {
        await api(`productos/${id}/existencias`, 'POST', { ...d, accion, clave });
        await alTerminar();
        const nueva = document.getElementById('zonaExistencias');
        if (nueva) nueva.innerHTML = `<div class="cajaBien" role="status">${traslado ? 'Traslado guardado.' : 'Existencia corregida.'}</div>`;
      } catch (error) {
        const caja = form.querySelector('.cajaError');
        caja.textContent = error.message;
        caja.classList.remove('oculto');
        boton.disabled = false;
      }
    });
  };

  const historial = async () => {
    zona.innerHTML = '<p class="subInfo">Cargando…</p>';
    try {
      const lista = await api(`productos/${id}/movimientos`);
      zona.innerHTML = lista.length ? `<div class="tablaCaja"><table class="tabla"><thead><tr><th>Fecha</th><th>Movimiento</th><th>Sucursal</th><th class="num">Unidades</th><th>Quién y nota</th></tr></thead><tbody>${lista.map((m) => `<tr>
        <td>${fechaCorta(m.fecha.slice(0, 10))} ${m.fecha.slice(11, 16)}</td><td>${TIPOS[m.tipo]}${m.venta_id ? ` #${m.venta_id}` : ''}</td><td>${h(m.sucursal)}</td>
        <td class="num ${m.cantidad < 0 ? 'resta' : 'suma'}">${m.cantidad > 0 ? '+' : ''}${m.cantidad}</td><td>${h(m.quien || '—')}<small>${h(m.nota || '')}</small></td></tr>`).join('')}</tbody></table></div>`
        : '<p class="subInfo">Todavía no hay movimientos.</p>';
    } catch (error) { zona.innerHTML = `<div class="cajaError">${h(error.message)}</div>`; }
  };

  document.querySelectorAll('#existencias [data-accion]').forEach((b) => b.addEventListener('click', () => (b.dataset.accion === 'historial' ? historial() : formulario(b.dataset.accion))));
}
