// Lee el código de barras desde el video en vivo. No se toma ni se guarda ninguna foto.
let flujo = null;
let ronda = 0;
let lector = null;
let opciones = { zoom: null, linterna: false };
const lienzo = document.createElement('canvas');

export function opcionesCamara() { return opciones; }
export async function ajustarCamara(ajuste) {
  const pista = flujo?.getVideoTracks()[0];
  if (pista) { try { await pista.applyConstraints({ advanced: [ajuste] }); } catch { /* el teléfono no lo permite */ } }
}

// Prepara el cuadro (o su parte central) en grises y lo mejora de tres formas para leer códigos borrosos,
// con brillo del plástico o con poca luz: contraste, nitidez y binarizado local.
function realzado(video, centro, modo) {
  const w0 = video.videoWidth, h0 = video.videoHeight;
  if (!w0) return null;
  const sx = centro ? w0 * 0.12 : 0, sy = centro ? h0 * 0.22 : 0;
  const sw = centro ? w0 * 0.76 : w0, sh = centro ? h0 * 0.56 : h0;
  const escala = Math.min(1, 1280 / sw) * (centro ? 1.4 : 1);
  const w = Math.round(sw * escala), h = Math.round(sh * escala);
  lienzo.width = w; lienzo.height = h;
  const c = lienzo.getContext('2d', { willReadFrequently: true });
  c.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
  const img = c.getImageData(0, 0, w, h);
  const d = img.data, n = w * h, g = new Uint8Array(n), hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) { const y = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8; g[i] = y; hist[y]++; }
  let salida = g;
  if (modo === 'contraste') {
    let acum = 0, bajo = 0, alto = 255;
    for (let v = 0; v < 256; v++) { acum += hist[v]; if (acum >= n * 0.02) { bajo = v; break; } }
    acum = 0;
    for (let v = 255; v >= 0; v--) { acum += hist[v]; if (acum >= n * 0.02) { alto = v; break; } }
    const rango = Math.max(20, alto - bajo);
    salida = g.map((y) => Math.max(0, Math.min(255, ((y - bajo) * 255) / rango)));
  } else if (modo === 'nitidez') {
    salida = new Uint8Array(n);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      salida[i] = Math.max(0, Math.min(255, 5 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]));
    }
  } else if (modo === 'umbral') {
    // Umbral local con imagen integral: cada punto se compara con el promedio de su vecindad.
    const ancho = w + 1, integral = new Uint32Array(ancho * (h + 1));
    for (let y = 0; y < h; y++) { let fila = 0; for (let x = 0; x < w; x++) { fila += g[y * w + x]; integral[(y + 1) * ancho + x + 1] = integral[y * ancho + x + 1] + fila; } }
    const r = 15;
    salida = new Uint8Array(n);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const suma = integral[y1 * ancho + x1] - integral[y0 * ancho + x1] - integral[y1 * ancho + x0] + integral[y0 * ancho + x0];
        salida[y * w + x] = g[y * w + x] * (x1 - x0) * (y1 - y0) < suma * 0.92 ? 0 : 255;
      }
    }
  }
  for (let i = 0; i < n; i++) { const v = salida[i]; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  c.putImageData(img, 0, 0);
  return lienzo;
}

async function crearLector() {
  const { BarcodeDetector, prepareZXingModule } = await import('./vendor/lector.js');
  // El lector va dentro del panel; no se descarga de otra página.
  prepareZXingModule({ overrides: { locateFile: (ruta, prefijo) => (ruta.endsWith('.wasm') ? '/vendor/zxing_reader.wasm' : prefijo + ruta) } });
  return new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a'] });
}

export function apagarCamara() {
  ronda++;
  flujo?.getTracks().forEach((t) => t.stop());
  flujo = null;
}

export async function encenderCamara(video, alLeer) {
  apagarCamara();
  const mia = ronda;
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador no permite usar la cámara aquí. Busca el producto por nombre');
  let nuevo;
  try {
    nuevo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
  } catch (e) {
    throw new Error(e.name === 'NotAllowedError' ? 'No diste permiso para usar la cámara' : 'No se encontró una cámara disponible');
  }
  if (mia !== ronda) return nuevo.getTracks().forEach((t) => t.stop());
  flujo = nuevo;
  video.srcObject = flujo;
  await video.play();
  const pista = flujo.getVideoTracks()[0];
  const cap = pista.getCapabilities?.() ?? {};
  // Enfoque continuo cuando el teléfono lo permite.
  if (cap.focusMode?.includes('continuous')) { try { await pista.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch { /* sin enfoque continuo */ } }
  opciones = { zoom: cap.zoom ? { min: cap.zoom.min, max: cap.zoom.max, paso: cap.zoom.step || 0.1, valor: pista.getSettings().zoom ?? cap.zoom.min } : null, linterna: Boolean(cap.torch) };
  try {
    if (!lector) { try { lector = await crearLector(); } catch { lector = await crearLector(); } }
  } catch (e) {
    apagarCamara();
    throw new Error(`No se pudo cargar el lector de códigos (${String(e?.message ?? e).slice(0, 120)})`);
  }
  // Se alternan cinco formas de mirar el cuadro. Se acepta un código visto dos veces entre las últimas seis lecturas.
  const recientes = [];
  let intento = 0;
  const mirar = async () => {
    if (mia !== ronda || !video.isConnected) return;
    let codigo = '';
    try {
      const fase = intento++ % 5;
      const fuente = fase === 0 ? video
        : fase === 1 ? realzado(video, false, 'contraste')
        : fase === 2 ? realzado(video, true, 'contraste')
        : fase === 3 ? realzado(video, true, 'nitidez')
        : realzado(video, true, 'umbral');
      if (fuente) codigo = (await lector.detect(fuente))[0]?.rawValue ?? '';
    } catch { /* cuadro sin imagen todavía */ }
    if (mia !== ronda) return;
    if (codigo) {
      recientes.push(codigo);
      if (recientes.length > 6) recientes.shift();
      if (recientes.filter((c) => c === codigo).length >= 2) {
        apagarCamara();
        navigator.vibrate?.(80);
        alLeer(codigo);
        return;
      }
    }
    setTimeout(mirar, 120);
  };
  mirar();
}

document.addEventListener('visibilitychange', () => { if (document.hidden) apagarCamara(); });

// Un ISBN de 10 dígitos y su código de barras de 13 son el mismo libro.
export function isbn13(texto) {
  const s = String(texto ?? '').toUpperCase().replace(/[^0-9X]/g, '');
  if (s.length !== 10) return s;
  const base = `978${s.slice(0, 9)}`;
  const suma = [...base].reduce((a, d, i) => a + Number(d) * (i % 2 ? 3 : 1), 0);
  return base + ((10 - (suma % 10)) % 10);
}
