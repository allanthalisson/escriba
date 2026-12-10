// Validação e conversão de ISBN-10 / ISBN-13.

export const cleanIsbn = (s = '') => String(s).replace(/[^0-9Xx]/g, '').toUpperCase();

export function isValidIsbn13(s) {
  const d = cleanIsbn(s);
  if (!/^\d{13}$/.test(d)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(d[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10 === Number(d[12]);
}

export function isValidIsbn10(s) {
  const d = cleanIsbn(s);
  if (!/^\d{9}[\dX]$/.test(d)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) sum += (d[i] === 'X' ? 10 : Number(d[i])) * (10 - i);
  return sum % 11 === 0;
}

export function isbn10to13(s) {
  const d = cleanIsbn(s);
  if (!isValidIsbn10(d)) return null;
  const core = '978' + d.slice(0, 9);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(core[i]) * (i % 2 === 0 ? 1 : 3);
  return core + ((10 - (sum % 10)) % 10);
}

/** Aceita ISBN-10 ou 13 (com hífens/espaços) e devolve sempre ISBN-13, ou null. */
export function toIsbn13(s) {
  const d = cleanIsbn(s);
  if (d.length === 13 && isValidIsbn13(d)) return d;
  if (d.length === 10) return isbn10to13(d);
  return null;
}

/** Livros têm prefixo "Bookland" 978/979 em EAN-13. */
export const isBookland = (d) => /^97[89]/.test(d);

/** Dado o texto lido de um código de barras, devolve o ISBN-13 ou null. */
export function isbnFromBarcode(raw = '') {
  const m = String(raw).replace(/\s+/g, '').match(/^\d{13}/); // ignora add-on de preço (EAN-5)
  if (!m) return null;
  const d = m[0];
  return isBookland(d) && isValidIsbn13(d) ? d : null;
}

export function formatIsbn13(d = '') {
  const c = cleanIsbn(d);
  if (c.length !== 13) return c;
  return `${c.slice(0, 3)}-${c.slice(3, 4)}-${c.slice(4, 9)}-${c.slice(9, 12)}-${c.slice(12)}`;
}
