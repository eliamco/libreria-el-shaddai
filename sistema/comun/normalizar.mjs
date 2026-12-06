// Reconoce el mismo dato escrito de distintas formas. Lo usa el importador y lo usará el panel.
import equivalencias from './equivalencias.json' with { type: 'json' };

export { equivalencias };

// "Imitacion  Cuero" y "imitación cuero" dan la misma clave.
export const clave = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9/()&]/g, '');

const VACIOS = new Set(['', 'n/a', 'na', 'noaplica', '/']);

function buscar(campo, valor, conocidos, tabla) {
  const k = clave(valor);
  for (const [bueno, otros] of Object.entries(tabla[campo] ?? {})) {
    if ([bueno, ...otros].some((x) => clave(x) === k)) return bueno;
  }
  return conocidos.find((x) => clave(x) === k) ?? valor;
}

// conocidos: valores que ya existen en ese campo, para no crear una variante nueva.
export function normalizar(campo, valor, conocidos = [], tabla = equivalencias) {
  const v = valor?.replace(/\s+/g, ' ').trim();
  if (!v || VACIOS.has(clave(v))) return null;
  if (campo === 'dimensiones') return v.replace(/×/g, 'x').replace(/(\d)\.0(?!\d)/g, '$1');
  if (campo === 'peso') return v.replace(/(\d),(\d)/g, '$1.$2');
  if (campo === 'version') return v.split('/').map((p) => buscar(campo, p.trim(), conocidos, tabla)).join(' / ');
  return buscar(campo, v, conocidos, tabla);
}
