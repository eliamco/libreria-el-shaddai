// CAJA: ventas que no son libros (juguetes, regalos...). Inventario propio, apartado de los libros.
import { estado, api, h, q, monto, firma, leerFirma, nuevaClave, plano, icono, selectorSucursal, fechaCorta, numero } from './comun.js';

const PAGO = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia' };
let pestana = 'vender';
let sucursal = 0;
let carrito = []; // { articulo_id?, descripcion, precio, cantidad }
let claveVenta = nuevaClave();
let fecha = '';
let aviso = '';

const centavosDe = (t) => Math.round(Number(String(t).replace(',', '.')) * 100);
const tabs = (jef) => [['vender', 'Vender'], ['dia', 'Caja del día'], ['ventas', 'Ventas'], ['articulos', 'Artículos'], ...(jef ? [['cierres', 'Cierres']] : [])];
const total = () => carrito.reduce((s, l) => s + l.precio * l.cantidad, 0);
const avisoHtml = () => { const a = aviso; aviso = ''; return a; };
const bien = (t) => { aviso = `<div class="cajaBien" role="status">${h(t)}</div>`; };
const mal = (el, error) => { const c = el.querySelector('.cajaError') ?? el.appendChild(Object.assign(document.createElement('div'), { className: 'cajaError' })); c.textContent = error.message; c.classList.remove('oculto'); };

export async function caja(marco) {
  const { yo } = estado;
  sucursal = sucursal || (yo.rol === 'telefono' ? yo.sucursal_id : yo.sucursal_id || yo.opciones.sucursales[0].id);
  const [, , sub] = location.hash.split('/');
  if (sub && tabs(yo.jefatura).some(([k]) => k === sub)) pestana = sub;
  const base = `?sucursal=${sucursal}`;
  const est = await api(`caja/estado${base}`);
  let cuerpo = '';
  let despues = () => {};
  if (pestana === 'vender') [cuerpo, despues] = est.caja ? await vender(est) : abrirForm();
  else if (pestana === 'dia') [cuerpo, despues] = est.caja ? diaCaja(est) : abrirForm();
  else if (pestana === 'ventas') [cuerpo, despues] = await listaVentas();
  else if (pestana === 'articulos') [cuerpo, despues] = await articulos();
  else [cuerpo, despues] = await cierres();
  if (!marco('caja', `<div class="pagina">
    <div class="encabezadoPagina"><h1>Caja</h1><p>Ventas que no son libros: juguetes, regalos y más. Los libros se siguen vendiendo en “Vender”.</p></div>
    <nav class="pestanas" aria-label="Secciones de caja">${tabs(yo.jefatura).map(([k, t]) => `<a href="#/caja/${k}" class="${pestana === k ? 'activo' : ''}">${t}</a>`).join('')}</nav>
    ${yo.rol === 'telefono' ? selectorSucursal(sucursal) : `<form id="sucForm">${selectorSucursal(sucursal)}</form>`}
    ${est.caja ? `<p class="subInfo"><span class="etiqueta verde">Caja abierta</span> desde las ${h(est.caja.abierta_en.slice(11, 16))} · la abrió ${h(est.caja.abrio)}</p>` : '<p class="subInfo"><span class="etiqueta ambar">Caja cerrada</span></p>'}
    ${avisoHtml()}${cuerpo}</div>`)) return;
  document.querySelector('#sucForm select')?.addEventListener('change', (e) => { sucursal = Number(e.target.value); carrito = []; caja(marco); });
  despues(est, () => caja(marco));
}

function abrirForm() {
  return [`<form class="bloque apilado" id="abrir"><h2>Abrir caja</h2>
    <p class="subInfo">Cuenta el efectivo con el que empieza la caja (cambio inicial).</p>
    <label>Efectivo inicial (Q)<input name="fondo" inputmode="decimal" required placeholder="0.00"></label>
    ${firma()}<button class="boton verde grande">Abrir caja</button></form>`, (_e, recargar) => {
    const f = document.getElementById('abrir');
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      f.querySelector('button').disabled = true;
      try { await api('caja/abrir', 'POST', { sucursal_id: sucursal, fondo_centavos: centavosDe(f.elements.fondo.value), quien: leerFirma(f) }); bien('Caja abierta. Ya puedes vender.'); pestana = 'vender'; recargar(); }
      catch (error) { mal(f, error); f.querySelector('button').disabled = false; }
    });
  }];
}

async function vender() {
  const lista = (await api(`caja/articulos?sucursal=${sucursal}`)).filter((a) => a.activo);
  const html = `<div class="dosCols">
    <section class="bloque apilado"><h2>Artículos</h2>
      <input id="buscar" type="search" placeholder="Buscar artículo" autocomplete="off">
      <div class="listaArt" id="listaArt"></div>
      <button type="button" class="boton" id="libre">${icono('mas')}Venta libre (sin inventario)</button>
      <form id="formLibre" class="apilado oculto"><label>¿Qué se vendió?<input name="d" maxlength="100" required></label>
        <div class="fila"><label style="flex:1">Precio (Q)<input name="p" inputmode="decimal" required></label><label style="width:90px">Cant.<input name="c" inputmode="numeric" value="1" required></label></div>
        <button class="boton azul">Agregar al cobro</button></form></section>
    <section class="bloque apilado carrito" id="cobro"></section></div>`;
  return [html, (_e, recargar) => {
    const pintarLista = () => {
      const t = plano(document.getElementById('buscar').value);
      const l = lista.filter((a) => !t || plano(`${a.nombre} ${a.codigo ?? ''} ${a.categoria ?? ''}`).includes(t));
      document.getElementById('listaArt').innerHTML = l.map((a) => `<button type="button" class="articulo" data-a="${a.id}"><span><b>${h(a.nombre)}</b><small>${a.stock} en existencia${a.categoria ? ` · ${h(a.categoria)}` : ''}</small></span><strong>${q(a.precio_centavos)}</strong></button>`).join('')
        || '<p class="vacio">No hay artículos. Agrégalos en “Artículos” o usa venta libre.</p>';
      document.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
        const a = lista.find((x) => x.id === Number(b.dataset.a));
        const ya = carrito.find((c) => c.articulo_id === a.id);
        if (ya) ya.cantidad += 1; else carrito.push({ articulo_id: a.id, descripcion: a.nombre, precio: a.precio_centavos, cantidad: 1 });
        pintarCobro();
      }));
    };
    const pintarCobro = () => {
      const c = document.getElementById('cobro');
      c.innerHTML = `<h2>Cobro</h2>${carrito.map((l, i) => `<div class="linea"><span>${h(l.descripcion)}${l.articulo_id ? '' : ' <span class="etiqueta">libre</span>'}<small>${q(l.precio)} c/u</small></span>
        <span class="cantidad"><button type="button" data-m="${i}" aria-label="Quitar uno">−</button><span>${l.cantidad}</span><button type="button" data-p="${i}" aria-label="Agregar uno">+</button></span><b>${q(l.precio * l.cantidad)}</b></div>`).join('') || '<p class="vacio">Toca un artículo para agregarlo.</p>'}
        <div class="totalGrande"><span>Total</span><b>${q(total())}</b></div>
        <div class="pagos">${Object.entries(PAGO).map(([k, t], i) => `<label><input type="radio" name="pago" value="${k}" ${i === 0 ? 'checked' : ''}>${t}</label>`).join('')}</div>
        <label id="recibidoL">Recibió en efectivo (Q) — opcional<input id="recibido" inputmode="decimal" placeholder="0.00"></label><p class="subInfo" id="cambio"></p>
        <label>Nota (opcional)<input id="nota" maxlength="200"></label>
        <form id="cobrar" class="apilado">${firma()}<button class="boton verde grande ancho barraCobrar" ${carrito.length ? '' : 'disabled'}>Cobrar ${carrito.length ? q(total()) : ''}</button></form>`;
      c.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => { const l = carrito[b.dataset.m]; l.cantidad -= 1; if (l.cantidad < 1) carrito.splice(b.dataset.m, 1); pintarCobro(); }));
      c.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => { carrito[b.dataset.p].cantidad += 1; pintarCobro(); }));
      const pago = () => c.querySelector('[name=pago]:checked').value;
      const actualizar = () => {
        document.getElementById('recibidoL').classList.toggle('oculto', pago() !== 'efectivo');
        const r = centavosDe(document.getElementById('recibido').value);
        document.getElementById('cambio').textContent = pago() === 'efectivo' && r >= total() && total() ? `Cambio: ${q(r - total())}` : '';
      };
      c.querySelectorAll('[name=pago]').forEach((r) => r.addEventListener('change', actualizar));
      document.getElementById('recibido').addEventListener('input', actualizar);
      actualizar();
      const f = document.getElementById('cobrar');
      f.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        f.querySelector('button').disabled = true;
        try {
          const r = await api('caja/ventas', 'POST', { clave: claveVenta, sucursal_id: sucursal, forma_pago: pago(), total_esperado: total(), nota: document.getElementById('nota').value,
            items: carrito.map((l) => (l.articulo_id ? { articulo_id: l.articulo_id, cantidad: l.cantidad } : { descripcion: l.descripcion, precio_centavos: l.precio, cantidad: l.cantidad })), quien: leerFirma(f) });
          carrito = []; claveVenta = nuevaClave();
          bien(`Venta #${r.id} guardada por ${q(r.total_centavos)}.${r.avisos.length ? ` Atención: ${r.avisos.join('. ')}.` : ''}`);
          recargar();
        } catch (error) { mal(f, error); f.querySelector('button').disabled = false; }
      });
    };
    document.getElementById('buscar').addEventListener('input', pintarLista);
    document.getElementById('libre').addEventListener('click', () => document.getElementById('formLibre').classList.toggle('oculto'));
    document.getElementById('formLibre').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const f = ev.target;
      const p = centavosDe(f.elements.p.value); const n = Number(f.elements.c.value);
      if (!(p > 0) || !(n >= 1)) return;
      carrito.push({ descripcion: f.elements.d.value.trim(), precio: p, cantidad: Math.floor(n) });
      f.reset(); f.elements.c.value = 1; f.classList.add('oculto'); pintarCobro();
    });
    pintarLista(); pintarCobro();
  }];
}

function diaCaja(est) {
  const { yo } = estado;
  const r = est.resumen;
  const jef = yo.jefatura;
  const html = `${jef ? `<div class="cifras chicas">
      <div class="cifra"><b>${q(r.fondo_centavos)}</b><span>Efectivo inicial</span></div>
      <div class="cifra"><b>${q(r.efectivo_centavos)}</b><span>Ventas en efectivo</span></div>
      <div class="cifra"><b>${q(r.tarjeta_centavos)}</b><span>Tarjeta</span></div>
      <div class="cifra"><b>${q(r.transferencia_centavos)}</b><span>Transferencia</span></div>
      <div class="cifra rojo"><b>${q(r.gastos_centavos)}</b><span>Gastos</span></div>
      <div class="cifra rojo"><b>${q(r.retiros_centavos)}</b><span>Retiros</span></div>
      <div class="cifra verde"><b>${q(r.esperado_centavos)}</b><span>Efectivo que debe haber</span></div>
      <div class="cifra"><b>${q(r.vendido_centavos)}</b><span>Vendido hoy (${r.ventas})</span></div></div>`
      : `<div class="cajaAviso">Ventas contadas: <b>${r.ventas}</b>. El total esperado se muestra al cerrar la caja.</div>`}
    <div class="dosCols">
    <section class="bloque apilado"><h2>Gasto o retiro de efectivo</h2>
      <form id="gasto" class="apilado"><div class="pagos" style="grid-template-columns:1fr 1fr"><label><input type="radio" name="tipo" value="gasto" checked>Gasto</label><label><input type="radio" name="tipo" value="retiro">Retiro</label></div>
        <label>¿Para qué fue?<input name="concepto" required minlength="3" maxlength="120" placeholder="Ej. bolsas, almuerzo, entrega a jefatura"></label>
        <label>Monto (Q)<input name="monto" inputmode="decimal" required></label>${firma()}<button class="boton azul">Guardar</button></form>
      ${est.gastos.map((g) => `<div class="linea ${g.anulado_en ? 'tachada' : ''}"><span><b>${g.tipo === 'retiro' ? 'Retiro' : 'Gasto'}</b>: ${h(g.concepto)}<small>${h(g.hora.slice(0, 5))} · ${h(g.quien)}${g.anulado_en ? ' · anulado' : ''}</small></span>
        <span class="importe">${q(g.monto_centavos)}</span>${jef && !g.anulado_en ? `<button type="button" class="boton peligro" data-ag="${g.id}">Anular</button>` : ''}</div>`).join('')}</section>
    <section class="bloque apilado"><h2>Cerrar caja</h2>
      <form id="cerrar" class="apilado"><p class="subInfo">Cuenta el efectivo que hay en la gaveta y escríbelo.</p>
        <label>Efectivo contado (Q)<input name="contado" inputmode="decimal" required></label>
        <label>Nota (obligatoria si hay diferencia)<input name="nota" maxlength="300"></label>${firma()}<button class="boton verde grande">Cerrar caja</button></form></section></div>`;
  return [html, (_e, recargar) => {
    const g = document.getElementById('gasto');
    g.addEventListener('submit', async (ev) => {
      ev.preventDefault(); g.querySelector('button').disabled = true;
      try { await api('caja/gastos', 'POST', { sucursal_id: sucursal, tipo: g.elements.tipo.value, concepto: g.elements.concepto.value, monto_centavos: centavosDe(g.elements.monto.value), quien: leerFirma(g) }); bien('Guardado.'); recargar(); }
      catch (error) { mal(g, error); g.querySelector('button').disabled = false; }
    });
    document.querySelectorAll('[data-ag]').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('¿Anular este movimiento?')) return;
      try { await api(`caja/gastos/${b.dataset.ag}/anular`, 'POST', {}); recargar(); } catch (error) { alert(error.message); }
    }));
    const c = document.getElementById('cerrar');
    c.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (!confirm('¿Cerrar la caja? Ya no se podrán anular ventas de este turno.')) return;
      c.querySelector('button').disabled = true;
      try {
        const x = await api('caja/cerrar', 'POST', { sucursal_id: sucursal, contado_centavos: centavosDe(c.elements.contado.value), nota: c.elements.nota.value, quien: leerFirma(c) });
        const d = x.diferencia_centavos;
        aviso = `<div class="${d === 0 ? 'cajaBien' : 'cajaAviso'}" role="status"><b>Caja cerrada.</b> Vendido ${q(x.vendido_centavos)} (efectivo ${q(x.efectivo_centavos)}, tarjeta ${q(x.tarjeta_centavos)}, transferencia ${q(x.transferencia_centavos)}). Gastos ${q(x.gastos_centavos)}, retiros ${q(x.retiros_centavos)}.
          Debía haber ${q(x.esperado_centavos)}, se contó ${q(x.contado_centavos)}: ${d === 0 ? 'cuadra perfecto.' : `${d > 0 ? 'sobra' : 'falta'} ${q(Math.abs(d))}.`}</div>`;
        carrito = []; recargar();
      } catch (error) { mal(c, error); c.querySelector('button').disabled = false; }
    });
  }];
}

async function listaVentas() {
  const { yo } = estado;
  const d = await api(`caja/ventas?sucursal=${sucursal}${fecha && yo.jefatura ? `&fecha=${fecha}` : ''}`);
  const html = `${yo.jefatura ? `<label class="fecha">Ver otro día<input type="date" id="fecha" value="${d.dia}" max="${d.hoy}"></label>` : ''}
    <div class="cifras chicas"><div class="cifra"><b>${d.cantidad}</b><span>Ventas</span></div>
    ${d.totales ? `<div class="cifra"><b>${q(d.totales.total)}</b><span>Total</span></div><div class="cifra"><b>${q(d.totales.efectivo)}</b><span>Efectivo</span></div><div class="cifra"><b>${q(d.totales.tarjeta)}</b><span>Tarjeta</span></div><div class="cifra"><b>${q(d.totales.transferencia)}</b><span>Transferencia</span></div>` : ''}</div>
    ${d.ventas.map((v) => `<article class="bloque venta ${v.anulada_en ? 'anulada' : ''}"><header><span><b>Venta #${v.id}</b><small>${h(v.hora.slice(0, 5))} · ${h(v.vendio)} · ${PAGO[v.forma_pago]}</small></span><strong>${q(v.total_centavos)}</strong></header>
      ${v.items.map((i) => `<div class="linea"><span>${i.cantidad} × ${h(i.descripcion)}</span><span>${q(i.precio_centavos * i.cantidad)}</span></div>`).join('')}
      ${v.nota ? `<p class="subInfo">${h(v.nota)}</p>` : ''}
      ${v.anulada_en ? `<p class="cajaError">Anulada por ${h(v.anulo)}: ${h(v.motivo_anulacion)}</p>` : v.cerrada_en ? '' : `<button type="button" class="boton peligro" data-anular="${v.id}">Anular venta</button>`}</article>`).join('') || '<p class="vacio bloque">No hay ventas en este día.</p>'}`;
  return [html, (_e, recargar) => {
    document.getElementById('fecha')?.addEventListener('change', (e) => { fecha = e.target.value; recargar(); });
    document.querySelectorAll('[data-anular]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.anular;
      const f = document.createElement('form');
      f.className = 'anular apilado';
      f.innerHTML = `<label>¿Por qué se anula?<input name="motivo" required minlength="3" maxlength="300"></label>${firma()}<div class="fila"><button class="boton peligro">Sí, anular #${id}</button><button type="button" class="boton" data-c>No</button></div>`;
      b.replaceWith(f);
      f.querySelector('[data-c]').addEventListener('click', recargar);
      f.addEventListener('submit', async (ev) => {
        ev.preventDefault(); f.querySelector('button').disabled = true;
        try { await api(`caja/ventas/${id}/anular`, 'POST', { motivo: f.elements.motivo.value, quien: leerFirma(f) }); bien(`Venta #${id} anulada. Las unidades volvieron al inventario.`); recargar(); }
        catch (error) { mal(f, error); f.querySelector('button').disabled = false; }
      });
    }));
  }];
}

async function articulos() {
  const { yo } = estado;
  const lista = await api(`caja/articulos?sucursal=${sucursal}`);
  const jef = yo.jefatura;
  const formArt = (a) => `<form class="apilado bloque" data-art="${a?.id ?? ''}"><h2>${a ? 'Editar artículo' : 'Nuevo artículo'}</h2>
    <div class="rejilla"><label class="doble">Nombre<input name="nombre" required maxlength="100" value="${h(a?.nombre ?? '')}"></label>
      <label>Precio de venta (Q)<input name="precio" inputmode="decimal" required value="${a ? monto(a.precio_centavos) : ''}"></label>
      <label>Costo (Q, opcional)<input name="costo" inputmode="decimal" value="${a?.costo_centavos != null ? monto(a.costo_centavos) : ''}"></label>
      <label>Categoría<input name="categoria" maxlength="40" value="${h(a?.categoria ?? '')}" placeholder="Juguetes, regalos…"></label>
      <label>Código (opcional)<input name="codigo" maxlength="40" value="${h(a?.codigo ?? '')}"></label>
      ${a ? `<label class="marcar"><input type="checkbox" name="activo" ${a.activo ? 'checked' : ''}>Activo</label>` : '<label>Unidades que hay ahora<input name="stock" inputmode="numeric" value="0"></label>'}</div>
    ${!a ? firma() : ''}<div class="fila"><button class="boton verde">Guardar</button>${a ? '<button type="button" class="boton" data-c>Cancelar</button>' : ''}</div></form>`;
  const html = `${jef ? formArt(null) : '<p class="cajaAviso">Los artículos nuevos los crea jefatura. Tú puedes registrar la llegada de mercadería abajo.</p>'}
    <section class="bloque"><h2>Inventario de Caja (${lista.length})</h2><div class="tablaScroll"><table><thead><tr><th>Artículo</th><th class="der">Precio</th><th class="der">Hay</th><th>Llegó mercadería</th>${jef ? '<th></th>' : ''}</tr></thead><tbody>
    ${lista.map((a) => `<tr class="${a.activo ? '' : 'anulada'}"><td><b>${h(a.nombre)}</b><br><small>${h(a.categoria ?? '')}${a.codigo ? ` · ${h(a.codigo)}` : ''}${a.activo ? '' : ' · inactivo'}</small></td>
      <td class="der">${q(a.precio_centavos)}</td><td class="der">${numero(a.stock)}</td>
      <td>${a.activo ? `<button type="button" class="boton" data-e="${a.id}">+ Entrada</button>` : ''}</td>${jef ? `<td><button type="button" class="boton" data-ed="${a.id}">Editar</button> <button type="button" class="boton" data-aj="${a.id}">Corregir</button></td>` : ''}</tr>`).join('') || '<tr><td colspan="5" class="vacio">Aún no hay artículos.</td></tr>'}
    </tbody></table></div><div id="panelAcc"></div></section>`;
  return [html, (_e, recargar) => {
    const panel = document.getElementById('panelAcc');
    const abrir = (inner, enviar) => {
      panel.innerHTML = `<form class="apilado bloque" id="acc">${inner}<div class="fila"><button class="boton verde">Guardar</button><button type="button" class="boton" data-c>Cancelar</button></div></form>`;
      const f = document.getElementById('acc');
      f.querySelector('[data-c]').addEventListener('click', () => { panel.innerHTML = ''; });
      f.addEventListener('submit', async (ev) => { ev.preventDefault(); f.querySelector('button').disabled = true; try { await enviar(f); recargar(); } catch (error) { mal(f, error); f.querySelector('button').disabled = false; } });
      f.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
    document.querySelectorAll('[data-e]').forEach((b) => b.addEventListener('click', () => abrir(`<h2>Entrada de mercadería</h2><label>Unidades que llegaron<input name="n" inputmode="numeric" required></label><label>Nota (opcional)<input name="nota" maxlength="200" placeholder="Proveedor, factura…"></label>${firma()}`,
      (f) => api('caja/entradas', 'POST', { clave: nuevaClave(), articulo_id: Number(b.dataset.e), cantidad: Number(f.elements.n.value), sucursal_id: sucursal, nota: f.elements.nota.value, quien: leerFirma(f) }).then(() => bien('Entrada guardada.')))));
    document.querySelectorAll('[data-aj]').forEach((b) => b.addEventListener('click', () => abrir(`<h2>Corregir existencia</h2><label>Cantidad real que hay<input name="n" inputmode="numeric" required></label><label>¿Por qué se corrige?<input name="nota" required minlength="3" maxlength="200"></label>`,
      (f) => api(`caja/articulos/${b.dataset.aj}/existencia`, 'POST', { cantidad: Number(f.elements.n.value), nota: f.elements.nota.value, sucursal_id: sucursal }).then(() => bien('Existencia corregida.')))));
    const datos = (f) => ({ nombre: f.elements.nombre.value, precio_centavos: centavosDe(f.elements.precio.value), costo_centavos: f.elements.costo.value === '' ? null : centavosDe(f.elements.costo.value), categoria: f.elements.categoria.value, codigo: f.elements.codigo.value });
    const nuevo = document.querySelector('form[data-art=""]');
    nuevo?.addEventListener('submit', async (ev) => {
      ev.preventDefault(); nuevo.querySelector('button').disabled = true;
      try { await api('caja/articulos', 'POST', { ...datos(nuevo), stock_inicial: Number(nuevo.elements.stock.value) || 0, sucursal_id: sucursal, clave: nuevaClave(), quien: leerFirma(nuevo) }); bien('Artículo guardado.'); recargar(); }
      catch (error) { mal(nuevo, error); nuevo.querySelector('button').disabled = false; }
    });
    document.querySelectorAll('[data-ed]').forEach((b) => b.addEventListener('click', () => {
      const a = lista.find((x) => x.id === Number(b.dataset.ed));
      panel.innerHTML = formArt(a);
      const f = panel.querySelector('form');
      f.querySelector('[data-c]').addEventListener('click', () => { panel.innerHTML = ''; });
      f.addEventListener('submit', async (ev) => { ev.preventDefault(); try { await api(`caja/articulos/${a.id}`, 'PUT', { ...datos(f), activo: f.elements.activo.checked }); bien('Artículo actualizado.'); recargar(); } catch (error) { mal(f, error); } });
      f.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }));
  }];
}

async function cierres() {
  const d = await api('caja/cierres');
  const html = `<section class="bloque"><h2>Cierres de caja (${fechaCorta(d.desde)} al ${fechaCorta(d.hasta)})</h2><div class="tablaScroll"><table><thead><tr><th>Fecha</th><th>Sucursal</th><th class="der">Vendido</th><th class="der">Tarjeta/Transf.</th><th class="der">Gastos+retiros</th><th class="der">Esperado</th><th class="der">Contado</th><th class="der">Diferencia</th></tr></thead><tbody>
    ${d.cajas.map((c) => `<tr><td>${h(c.abierta.slice(0, 10).split('-').reverse().join('/'))}<br><small>${h(c.abrio)}${c.cerro ? ` → ${h(c.cerro)}` : ''}</small></td><td>${h(c.sucursal)}</td><td class="der">${q(c.vendido_centavos)}</td>
      <td class="der">${q(c.tarjeta_centavos + c.transferencia_centavos)}</td><td class="der">${q(c.gastos_centavos + c.retiros_centavos)}</td>
      ${c.cerrada ? `<td class="der">${q(c.esperado_centavos)}</td><td class="der">${q(c.contado_centavos)}</td><td class="der"><span class="etiqueta ${c.diferencia_centavos === 0 ? 'verde' : 'rojo'}">${q(c.diferencia_centavos)}</span>${c.nota_cierre ? `<br><small>${h(c.nota_cierre)}</small>` : ''}</td>` : '<td colspan="3" class="der"><span class="etiqueta ambar">Abierta</span></td>'}</tr>`).join('') || '<tr><td colspan="8" class="vacio">Sin cierres en este periodo.</td></tr>'}
    </tbody></table></div></section>`;
  return [html, () => {}];
}
