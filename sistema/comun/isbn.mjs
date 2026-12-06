export const limpiarIsbn = (s) => String(s ?? '').replace(/[\s-]/g, '');
export function isbnValido(s) {
  if (/^\d{13}$/.test(s)) return [...s].reduce((a, d, i) => a + Number(d) * (i % 2 ? 3 : 1), 0) % 10 === 0;
  if (/^\d{9}[\dXx]$/.test(s)) return [...s].reduce((a, d, i) => a + (d.toUpperCase() === 'X' ? 10 : Number(d)) * (10 - i), 0) % 11 === 0;
  return false;
}
