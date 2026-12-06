// Ventas del día y anulaciones. Jefatura puede ver otros días.
import { estado, api, h, q, firma, leerFirma, PAGOS, fechaCorta } from './comun.js';

let fecha = '';

export async function ventas(marco) {
  const { yo } = estado;
  const d = await api(`ventas${fecha ? `?fecha=${fecha}` : ''}`);
  if (!marco('ventas', `<div class="pagina">
    <div class="encabezadoPagina"><h1>Ventas</h1><p>${d.dia === d.hoy ? 'Las de hoy' : `Las del ${fechaCorta(d.dia)}`}</p></div>
    ${estado.aviso}
    ${yo.jefatura ? `<label class="fecha">Ver otro día<input type="date" id="fecha" value="${d.dia}" max="${d.hoy}"></label>` : ''}
    <div class="cifras"><div class="cifra"><b>${d.cantidad}</b><span>Ventas</span></div>
      ${d.total_centavos === null ? '' : `<div class="cifra"><b>${q(d.total_centavos)}</b><span>Ingresos</span></div>`}</div>
    ${d.ventas.map((v) => `<article class="bloque venta ${v.anulada_en ? 'anulada' : ''}">
      <header><span><b>Venta #${v.id}</b><small>${v.hora.slice(0, 5)} · ${h(v.vendio)} · ${h(v.sucursal)} · ${PAGOS[v.forma_pago]}</small></span><strong>${q(v.total_centavos)}</strong></header>
      ${v.items.map((i) => `<div class="linea"><span>${i.cantidad} × <a href="#/producto/${i.producto_id}">${h(i.titulo)}</a></span><span>${q(i.precio_centavos * i.cantidad)}</span></div>`).join('')}
      ${v.anulada_en ? `<p class="cajaError">Anulada por ${h(v.anulo)}: ${h(v.motivo_anulacion)}</p>` : `<button type="button" class="boton peligro" data-anular="${v.id}">Anular venta</button>`}
    </article>`).join('') || '<p class="vacio bloque">No hay ventas registradas.</p>'}
  </div>`)) return;
  estado.aviso = '';
  document.getElementById('fecha')?.addEventListener('change', (e) => { fecha = e.target.value; ventas(marco); });

  document.querySelectorAll('[data-anular]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.anular;
    const actual = document.createElement('form');
    actual.className = 'anular';
    actual.innerHTML = `<label>¿Por qué se anula?<input name="motivo" required minlength="3" maxlength="300"></label>
      ${firma()}<div class="cajaError oculto"></div>
      <div class="fila"><button class="boton peligro">Sí, anular venta #${id}</button><button type="button" class="boton" data-cancelar>No anular</button></div>`;
    b.replaceWith(actual);
    actual.querySelector('[data-cancelar]').addEventListener('click', () => ventas(marco));
    actual.addEventListener('submit', async (e) => {
      e.preventDefault();
      const boton = actual.querySelector('button');
      boton.disabled = true;
      try {
        await api(`ventas/${id}/anular`, 'POST', { motivo: actual.elements.motivo.value, quien: leerFirma(actual) });
        estado.aviso = `<div class="cajaBien" role="status">Venta #${id} anulada. Las unidades volvieron al inventario.</div>`;
        await ventas(marco);
        window.scrollTo(0, 0);
      } catch (error) {
        const caja = actual.querySelector('.cajaError');
        caja.textContent = error.message;
        caja.classList.remove('oculto');
        boton.disabled = false;
      }
    });
  }));
}
