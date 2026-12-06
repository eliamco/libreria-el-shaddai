// Entra con las cuentas de prueba y hace peticiones. Con "npm run dev" encendido.
export const BASE = 'http://localhost:8787';
export async function ingresar(usuario, clave = 'prueba1234') {
  const r = await fetch(`${BASE}/api/ingreso`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario, clave }) });
  return { estado: r.status, galleta: r.headers.get('set-cookie')?.split(';')[0] ?? '', completa: r.headers.get('set-cookie') ?? '', datos: await r.json() };
}
const galletas = new Map();
export async function pedir(quien, ruta, metodo = 'GET', datos, cabeceras = {}) {
  if (quien && !galletas.has(quien)) galletas.set(quien, (await ingresar(quien)).galleta);
  const r = await fetch(`${BASE}/api/${ruta}`, { method: metodo, body: datos && JSON.stringify(datos),
    headers: { Cookie: galletas.get(quien) ?? '', ...(datos ? { 'Content-Type': 'application/json' } : {}), ...cabeceras } });
  return [r.status, await r.json()];
}
export const conGalleta = (galleta, ruta, metodo = 'GET', datos) => fetch(`${BASE}/api/${ruta}`, { method: metodo, body: datos && JSON.stringify(datos),
  headers: { Cookie: galleta, ...(datos ? { 'Content-Type': 'application/json' } : {}) } }).then(async (r) => [r.status, await r.json(), r.headers.get('set-cookie')?.split(';')[0]]);
