// Fluxos de "adicionar livro" compartilhados pelas telas.

import { books, settings, addBook, updateBook } from '../store.js';
import { lookupIsbn, toBookRecord } from './lookup.js';

/**
 * Adiciona um livro a partir do ISBN: consulta as fontes e cria o registro.
 * Se nada for encontrado, guarda o ISBN como livro "incompleto" para completar depois
 * (assim nenhuma leitura se perde).
 * @returns {{status: 'added'|'duplicate'|'incomplete', book: object, warnings: string[]}}
 */
export async function addByIsbn(isbn, { signal } = {}) {
  const existing = books.value.find((b) => b.isbn === isbn);
  if (existing) return { status: 'duplicate', book: existing, warnings: [] };

  const { book: meta, warnings } = await lookupIsbn(isbn, { googleKey: settings.value.googleKey, signal });
  if (meta) {
    const r = addBook(toBookRecord(meta, { isbn, source: 'isbn' }));
    return { status: r.duplicate ? 'duplicate' : 'added', book: r.book, warnings };
  }
  const r = addBook({ isbn, title: `ISBN ${isbn}`, incomplete: true, source: 'isbn' });
  return { status: 'incomplete', book: r.book, warnings };
}

/** Tenta de novo buscar os dados de um livro "incompleto". Retorna true se completou. */
export async function retryLookup(bookId) {
  const book = books.value.find((b) => b.id === bookId);
  if (!book?.isbn) return false;
  const { book: meta } = await lookupIsbn(book.isbn, { googleKey: settings.value.googleKey });
  if (!meta) return false;
  const rec = toBookRecord(meta, { isbn: book.isbn });
  updateBook(bookId, { ...rec, incomplete: false });
  return true;
}

/** Aplica um resultado de busca a um livro existente (mantém ISBN já conhecido). */
export function applyCandidate(bookId, r) {
  const cur = books.value.find((b) => b.id === bookId);
  if (!cur) return;
  const rec = toBookRecord(r, { isbn: cur.isbn || r.isbn || '' });
  updateBook(bookId, { ...rec, photo: rec.covers.length ? '' : cur.photo, incomplete: false });
}

/** Extrai ISBNs válidos de um texto colado (um por linha, separados por vírgula/espaço…). */
export function parseIsbnList(text, toIsbn13) {
  const found = [];
  const seen = new Set();
  let invalid = 0;
  for (const token of text.split(/[\s,;]+/).filter(Boolean)) {
    const isbn = toIsbn13(token);
    if (!isbn) {
      // só conta como "ISBN inválido" o que parece um número; ignora palavras soltas
      if (/^[\dxX-]{8,}$/.test(token)) invalid++;
    } else if (!seen.has(isbn)) {
      seen.add(isbn);
      found.push(isbn);
    }
  }
  return { isbns: found, invalid };
}
