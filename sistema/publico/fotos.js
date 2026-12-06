// Fotos: se reducen en el aparato antes de subirlas (máximo 1100 px y unos cientos de KB).
import { estado, api, h, portada, cargarProductos } from './comun.js';

export async function reducir(archivo) {
  let imagen;
  try { imagen = await createImageBitmap(archivo, { imageOrientation: 'from-image' }); } catch { throw new Error(`No se pudo abrir "${archivo.name}". Usa una foto JPG o PNG`); }
  let lado = 1100;
  let calidad = 0.82;
  for (let intento = 0; intento < 8; intento++) {
    const escala = Math.min(1, lado / Math.max(imagen.width, imagen.height));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.round(imagen.width * escala);
    lienzo.height = Math.round(imagen.height * escala);
    const dibujo = lienzo.getContext('2d');
    dibujo.fillStyle = '#fff';
    dibujo.fillRect(0, 0, lienzo.width, lienzo.height);
    dibujo.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
    const base64 = lienzo.toDataURL('image/jpeg', calidad).split(',')[1];
    if (base64.length < 340_000) return base64;
    if (calidad > 0.65) calidad -= 0.08; else lado = Math.round(lado * 0.8);
  }
  throw new Error(`"${archivo.name}" pesa demasiado`);
}

// Cuadro grande de la ficha cuando el producto todavía no tiene foto.
export const subirAqui = () => `<label class="subirAqui" data-soltar="1">
  <b>Subir foto</b>
  <input type="file" accept="image/*" data-subir="1"></label>`;

// Los tres espacios de fotos dentro de la ficha.
export function editorFotos(imagenes) {
  return `<section class="bloque"><h2>Fotos</h2><div class="ranuras">${[1, 2, 3].map((orden) => {
    const foto = imagenes.find((i) => i.orden === orden);
    const nombre = orden === 1 ? 'Principal' : `Foto ${orden}`;
    return `<div class="ranura" data-soltar="${orden}"><span class="etiqueta">${nombre}</span>${foto ? portada(foto.url, 'miniGrande') : '<span class="miniGrande sinFoto">Vacía</span>'}
      <label class="boton archivo">${foto ? 'Cambiar' : 'Subir'}<input type="file" accept="image/*" data-subir="${orden}"></label>
      ${foto && orden > 1 ? `<button type="button" class="boton" data-principal="${orden}" data-url="${h(foto.url)}">Hacer principal</button>` : ''}
      ${foto ? `<button type="button" class="boton peligro" data-quitar="${orden}" data-url="${h(foto.url)}">Quitar</button>` : ''}</div>`;
  }).join('')}</div><div id="fotosError"></div></section>`;
}

export function activarFotos(raiz, id, alTerminar) {
  const controles = () => raiz.querySelectorAll('.ranura button, .ranura input, .subirAqui input');
  let ocupado = false;
  const hacer = async (tarea) => {
    if (ocupado) return;
    ocupado = true;
    controles().forEach((e) => { e.disabled = true; });
    document.getElementById('fotosError').innerHTML = '<p class="subInfo" role="status">Guardando foto…</p>';
    try {
      await tarea();
      await alTerminar();
    } catch (error) {
      const caja = document.getElementById('fotosError');
      caja.innerHTML = `<div class="cajaError" role="alert">${h(error.message)}</div>`;
      caja.scrollIntoView({ block: 'nearest' });
      controles().forEach((e) => { e.disabled = false; });
      ocupado = false;
    }
  };
  const subir = (orden, archivo) => archivo && hacer(async () =>
    api(`productos/${id}/fotos`, 'POST', { orden, imagen: await reducir(archivo), reemplazar: true }));
  raiz.querySelectorAll('[data-subir]').forEach((i) => i.addEventListener('change', () => subir(Number(i.dataset.subir), i.files[0])));
  // Arrastrar y soltar un archivo sobre el cuadro.
  raiz.querySelectorAll('[data-soltar]').forEach((zona) => {
    zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('encima'); });
    zona.addEventListener('dragleave', (e) => { if (!zona.contains(e.relatedTarget)) zona.classList.remove('encima'); });
    zona.addEventListener('drop', (e) => { e.preventDefault(); zona.classList.remove('encima'); subir(Number(zona.dataset.soltar), e.dataTransfer.files[0]); });
  });
  raiz.querySelectorAll('[data-principal]').forEach((b) => b.addEventListener('click', () => hacer(() =>
    api(`productos/${id}/fotos/principal`, 'POST', { orden: Number(b.dataset.principal), url: b.dataset.url }))));
  raiz.querySelectorAll('[data-quitar]').forEach((b) => b.addEventListener('click', () => {
    // Segundo toque para confirmar.
    if (b.dataset.seguro) hacer(() => api(`productos/${id}/fotos/quitar`, 'POST', { orden: Number(b.dataset.quitar), url: b.dataset.url }));
    else { b.dataset.seguro = '1'; b.textContent = '¿Seguro? Toca otra vez'; }
  }));
}

// ---------- carga en lote: archivos llamados ID, ID-1, ID-2 (como en la carpeta LIBROS) ----------
export const leerNombre = (nombre) => {
  const m = /^(\d{1,6})(?:\s*[-_]\s*([12]))?\.(jpe?g|png|webp)$/i.exec(nombre.trim());
  return m ? { id: Number(m[1]), orden: m[2] ? Number(m[2]) + 1 : 1 } : null;
};

export async function lote(marco) {
  await cargarProductos();
  const volver = '<a href="#/productos" class="volverChip">← Volver al catálogo</a>';
  if (!estado.yo.jefatura) { marco('productos', `<div class="pagina">${volver}<p class="cajaAviso">Solo jefatura puede cambiar fotos.</p></div>`); return; }
  if (!marco('productos', `<div class="pagina">${volver}
    <div class="encabezadoPagina"><h1>Cargar varias fotos</h1><p>Nombre de archivo: <b>25.jpg</b> (principal), <b>25-1.jpg</b> (segunda), <b>25-2.jpg</b> (tercera).</p></div>
    <section class="bloque apilado">
      <label class="boton azul grande archivo">Elegir fotos<input type="file" id="archivos" accept="image/jpeg,image/png,image/webp" multiple></label>
      <label class="marcar"><input type="checkbox" id="reemplazar">Reemplazar las fotos que ya existen</label>
      <div id="plan"></div>
    </section></div>`)) return;

  let elegidas = [];
  const plan = document.getElementById('plan');
  document.getElementById('archivos').addEventListener('change', (e) => {
    const vistas = new Set();
    const filas = [...e.target.files].map((archivo) => {
      const destino = leerNombre(archivo.name);
      const producto = destino && estado.lista.find((p) => p.id === destino.id);
      const repetida = destino && vistas.has(`${destino.id}-${destino.orden}`);
      if (destino) vistas.add(`${destino.id}-${destino.orden}`);
      const problema = !destino ? 'El nombre no es un ID' : !producto ? 'No existe ese ID' : repetida ? 'Hay otro archivo para el mismo lugar' : '';
      return { archivo, destino, producto, problema };
    }).sort((a, b) => (a.destino?.id ?? 0) - (b.destino?.id ?? 0) || (a.destino?.orden ?? 0) - (b.destino?.orden ?? 0));
    elegidas = filas.filter((f) => !f.problema);
    plan.innerHTML = `${filas.map((f, i) => `<div class="linea"><span><b>${h(f.archivo.name)}</b><small>${f.producto ? `${h(f.producto.titulo)} · foto ${f.destino.orden}` : ''}</small></span><span class="estadoLibro ${f.problema ? 'agotado' : 'disponible'}" data-fila="${f.problema ? `x${i}` : elegidas.indexOf(f)}">${f.problema || 'Lista'}</span></div>`).join('')}
      ${elegidas.length ? `<button type="button" class="boton verde grande ancho" id="subirTodo">Subir ${elegidas.length} foto${elegidas.length === 1 ? '' : 's'}</button>` : ''}<div id="final"></div>`;
    document.getElementById('subirTodo')?.addEventListener('click', async (evento) => {
      const reemplazar = document.getElementById('reemplazar').checked;
      evento.target.disabled = true;
      let subidas = 0; let omitidas = 0; let fallas = 0;
      for (const [i, f] of elegidas.entries()) {
        if (!plan.isConnected) return; // se cambió de pantalla
        const marca = plan.querySelector(`[data-fila="${i}"]`);
        marca.textContent = 'Subiendo…';
        try {
          const r = await api(`productos/${f.destino.id}/fotos`, 'POST', { orden: f.destino.orden, imagen: await reducir(f.archivo), reemplazar });
          if (r.omitida) { omitidas++; marca.textContent = 'Ya tenía foto'; marca.className = 'estadoLibro agotado'; } else { subidas++; marca.textContent = 'Subida ✓'; }
        } catch (error) { fallas++; marca.textContent = error.message; marca.className = 'estadoLibro agotado'; }
      }
      evento.target.remove();
      document.getElementById('final').innerHTML = `<div class="${fallas ? 'cajaAviso' : 'cajaBien'}" role="status">Subidas: ${subidas}. Ya tenían foto: ${omitidas}. Con error: ${fallas}.</div>`;
    });
  });
}
