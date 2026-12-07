// Lo que usan todas las pantallas.
export const estado = { yo: null, lista: [], aviso: '' };

export const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const plano = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const miles = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const q = (c) => (c == null ? 'Consultar' : `Q ${miles.format(c / 100)}`);
export const numero = (n) => new Intl.NumberFormat('en-US').format(n);
export const fechaCorta = (d) => d.split('-').reverse().join('/');
// Preferencias de cada aparato; si el navegador no deja guardar, no pasa nada.
export const leerPreferencia = (n) => { try { return localStorage.getItem(n); } catch { return null; } };
export const guardarPreferencia = (n, v) => { try { localStorage.setItem(n, v); } catch { /* sin almacenamiento */ } };
// Descarga una tabla que Excel abre con tildes correctas.
export function descargarCsv(nombre, filas) {
  const celda = (v) => {
    let t = String(v ?? '');
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(t)) t = `'${t}`; // que Excel no lo tome como fórmula
    return `"${t.replace(/"/g, '""')}"`;
  };
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(new Blob([`\uFEFF${filas.map((f) => f.map(celda).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }));
  enlace.download = nombre;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 5000);
}
export const monto = (c) => (c == null ? '' : (c / 100).toFixed(2));
export const precio = (c) => (c == null ? '<span class="numeroPrecio">Consultar</span>' : `<span class="moneda">GTQ</span><span class="numeroPrecio">${miles.format(c / 100)}</span>`);
export const portada = (url, clase = 'portada') => (url?.startsWith('https://') || url?.startsWith('/fotos/')
  ? `<img class="${clase}" src="${h(url)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
  : `<span class="${clase} sinFoto">${icono('libro')}</span>`);
export const ROLES = { admin: 'Admin', jefe: 'Jefe', subjefe: 'Sub jefe', empleada: 'Empleada', telefono: 'Teléfono de sucursal' };
export const PAGOS = { efectivo: 'Efectivo', transferencia: 'Transferencia', contra_entrega: 'Contra entrega' };

const TRAZOS = {
  buscar: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  camara: '<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  libro: '<path d="M12 6c-2-1.5-5-2-8-1.5v14c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500v-14c-3-.5-6 0-8 1.500Zm0 0v14"/>',
  caja: '<path d="m12 3 8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>',
  recibo: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  alerta: '<path d="M12 4 2.500 20h19zM12 10v4M12 17h.01"/>',
  personas: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.5 2.5-6 6-6s6 2.5 6 6M16 5a3.5 3.5 0 0 1 0 6.500M17 14.500c2.500.5 4 2.500 4 5.500"/>',
  dinero: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6.5 12h.01M17.5 12h.01"/>',
  salir: '<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>',
  inicio: '<path d="M4 11 12 4l8 7v9h-5v-5H9v5H4z"/>',
  agotado: '<path d="M12 3 4 7v10l8 4 8-4V7zM4 7l8 4 8-4M9 9.500l6 3M10 14l4 2"/>',
  mas3: '<circle cx="5" cy="12" r="1.600"/><circle cx="12" cy="12" r="1.600"/><circle cx="19" cy="12" r="1.600"/>',
  grafica: '<path d="M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6"/>',
  usuario: '<circle cx="12" cy="8" r="3.800"/><path d="M4.500 20c0-4 3.300-6.500 7.500-6.500s7.500 2.500 7.500 6.500"/>',
  candado: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  ojo: '<path d="M2 12s3.500-6.500 10-6.500S22 12 22 12s-3.500 6.500-10 6.500S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  cerrar: '<path d="M6 6l12 12M18 6 6 18"/>',
  calendario: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
};
export const icono = (n) => `<svg class="icono" viewBox="0 0 24 24" aria-hidden="true">${TRAZOS[n]}</svg>`;

export async function api(ruta, metodo = 'GET', datos) {
  let r;
  try {
    r = await fetch(`/api/${ruta}`, { method: metodo, headers: datos ? { 'Content-Type': 'application/json' } : {}, body: datos ? JSON.stringify(datos) : undefined });
  } catch { throw new Error('No hay conexión. Revisa el internet e intenta otra vez'); }
  const j = await r.json().catch(() => ({ error: 'No se pudo conectar' }));
  if (!r.ok) throw Object.assign(new Error(j.error), { estado: r.status });
  return j;
}

export const nuevaClave = () => [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
export const cargarProductos = async () => { estado.lista = await api('productos'); return estado.lista; };

// Busca por título, autor, editorial, ISBN, ID o precio, sin importar tildes.
export function coincide(p, texto) {
  const palabras = plano(texto).split(/\s+/).filter(Boolean);
  if (!palabras.length) return true;
  const todo = plano(`${p.id} ${p.titulo} ${p.autor} ${p.editorial} ${p.isbn} ${p.version}`);
  if (palabras.every((w) => todo.includes(w))) return true;
  const n = texto.trim().replace(/^q\s*/i, '');
  return /^\d{1,5}(\.\d{1,2})?$/.test(n) && p.precio_vigente_centavos === Math.round(n * 100);
}

// Primero las de esta sucursal; las de otras sucursales aparecen aparte (por si una empleada viene prestada).
function opcionesFirma(yo) {
  const op = (e) => `<option value="${e.id}">${h(e.nombre)}</option>`;
  const propias = yo.opciones.empleadas.filter((e) => e.sucursal_id === yo.sucursal_id);
  const otras = yo.opciones.empleadas.filter((e) => e.sucursal_id !== yo.sucursal_id);
  return propias.map(op).join('') + (otras.length ? `<optgroup label="De otra sucursal">${otras.map(op).join('')}</optgroup>` : '');
}
// Nombre y PIN: solo en el teléfono de la sucursal.
export function firma() {
  const { yo } = estado;
  if (yo.rol !== 'telefono') return '';
  return `<div class="firma"><label>¿Quién registra?<select name="quien" required><option value="">Elige tu nombre</option>${opcionesFirma(yo)}</select></label>
    <label>PIN<input name="pin" type="password" inputmode="numeric" maxlength="4" autocomplete="off" required></label></div>`;
}
export const leerFirma = (form) => ({ id: form.elements.quien?.value, pin: form.elements.pin?.value });

export function sucursalElegida(actual) {
  const { yo } = estado;
  const todas = yo.opciones.sucursales;
  if (yo.rol === 'telefono') return yo.sucursal_id;
  return actual || yo.sucursal_id || todas[0].id;
}
export function selectorSucursal(actual) {
  const { yo } = estado;
  if (yo.rol === 'telefono') return `<p class="subInfo">Sucursal: <b>${h(yo.opciones.sucursales.find((s) => s.id === yo.sucursal_id)?.nombre)}</b></p>`;
  return `<label>Sucursal<select name="sucursal">${yo.opciones.sucursales.map((s) => `<option value="${s.id}" ${s.id === actual ? 'selected' : ''}>${h(s.nombre)}</option>`).join('')}</select></label>`;
}
