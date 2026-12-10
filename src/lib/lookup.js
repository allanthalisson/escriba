// Busca de metadados de livros: Google Books (chave opcional), BrasilAPI e Open Library.
// Tudo roda direto no navegador (as três APIs aceitam CORS). Uma fonte falhar não derruba as outras.

import { norm, stripHtml } from './util.js';
import { toIsbn13 } from './isbn.js';

const LANG3 = { por: 'pt', eng: 'en', spa: 'es', fre: 'fr', fra: 'fr', ger: 'de', deu: 'de', ita: 'it', jpn: 'ja' };

export class FetchError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function getJson(url, { timeout = 9000, signal } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new FetchError(`HTTP ${res.status}`, res.status);
    return await res.json();
  } catch (e) {
    if (e.name === 'AbortError') throw new FetchError('tempo esgotado', 0);
    throw e;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

const https = (u) => (u ? String(u).replace(/^http:\/\//i, 'https://').replace(/&edge=curl/g, '') : '');
const yearOf = (s) => {
  const m = String(s ?? '').match(/\d{4}/);
  return m ? Number(m[0]) : null;
};
const uniq = (arr) => [...new Set(arr.filter(Boolean))];

/* ------------------------------ Google Books ------------------------------ */

function mapGoogle(item) {
  const v = item.volumeInfo || {};
  const ids = v.industryIdentifiers || [];
  const isbn13 = ids.find((i) => i.type === 'ISBN_13')?.identifier;
  const isbn10 = ids.find((i) => i.type === 'ISBN_10')?.identifier;
  const il = v.imageLinks || {};
  return {
    source: 'google',
    isbn: toIsbn13(isbn13 || isbn10 || '') || '',
    title: v.title || '',
    subtitle: v.subtitle || '',
    authors: v.authors || [],
    publisher: v.publisher || '',
    year: yearOf(v.publishedDate),
    pages: v.pageCount || null,
    language: v.language || '',
    description: stripHtml(v.description || ''),
    subjects: (v.categories || []).flatMap((c) => c.split('/').map((s) => s.trim())),
    covers: uniq([il.thumbnail, il.smallThumbnail].map(https)),
  };
}

async function googleByIsbn(isbn, key, opts) {
  const url = `https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}&maxResults=3${key ? `&key=${encodeURIComponent(key)}` : ''}`;
  const data = await getJson(url, opts);
  const items = (data.items || []).map(mapGoogle).filter((b) => b.title);
  return items[0] || null;
}

async function googleSearch(q, key, opts) {
  const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=8&printType=books${key ? `&key=${encodeURIComponent(key)}` : ''}`;
  const data = await getJson(url, opts);
  return (data.items || []).map(mapGoogle).filter((b) => b.title);
}

/* -------------------------------- BrasilAPI -------------------------------- */

async function brasilByIsbn(isbn, opts) {
  const d = await getJson(`https://brasilapi.com.br/api/isbn/v1/${isbn}`, opts);
  if (!d?.title) return null;
  return {
    source: 'brasilapi',
    isbn,
    title: d.title || '',
    subtitle: d.subtitle || '',
    authors: d.authors || [],
    publisher: d.publisher || '',
    year: yearOf(d.year),
    pages: d.page_count || null,
    language: /^97[89]8[56]/.test(isbn) ? 'pt' : '',
    description: stripHtml(d.synopsis || ''),
    subjects: uniq(d.subjects || []),
    covers: uniq([https(d.cover_url)]),
  };
}

/* ------------------------------- Open Library ------------------------------- */

const OL_FIELDS = 'key,title,author_name,first_publish_year,cover_i,subject,language,number_of_pages_median,publisher';

function mapOpenLibrary(doc, isbn = '') {
  const lang = (doc.language || []).map((l) => LANG3[l]).find(Boolean) || '';
  return {
    source: 'openlibrary',
    isbn,
    title: doc.title || '',
    subtitle: '',
    authors: doc.author_name || [],
    publisher: doc.publisher?.[0] || '',
    year: doc.first_publish_year || null,
    yearIsFirstPublication: true,
    pages: doc.number_of_pages_median || null,
    language: lang,
    description: '',
    subjects: (doc.subject || []).slice(0, 6),
    covers: uniq([
      isbn ? `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false` : '',
      doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg?default=false` : '',
    ]),
  };
}

async function openLibraryByIsbn(isbn, opts) {
  const d = await getJson(`https://openlibrary.org/search.json?q=isbn:${isbn}&fields=${OL_FIELDS}&limit=1`, opts);
  const doc = d.docs?.[0];
  return doc?.title ? mapOpenLibrary(doc, isbn) : null;
}

async function openLibrarySearch({ title, author, q }, opts) {
  const params = new URLSearchParams({ fields: OL_FIELDS, limit: '8' });
  if (title) params.set('title', title);
  if (author) params.set('author', author);
  if (!title && !author && q) params.set('q', q);
  const d = await getJson(`https://openlibrary.org/search.json?${params}`, opts);
  return (d.docs || []).map((doc) => mapOpenLibrary(doc)).filter((b) => b.title);
}

/* --------------------------------- Mesclagem -------------------------------- */

const pick = (key, list) => {
  for (const b of list) {
    const v = b?.[key];
    if (Array.isArray(v) ? v.length : v) return v;
  }
  return Array.isArray(list[0]?.[key]) ? [] : '';
};

/** Junta resultados de fontes diferentes; a ordem da lista é a prioridade. */
function merge(list, isbn) {
  const found = list.filter(Boolean);
  if (!found.length) return null;
  // Ano/páginas do Open Library são do "livro" e não da edição: só usa se mais nada existir.
  const year = pick('year', found.filter((b) => !b.yearIsFirstPublication)) || pick('year', found) || null;
  return {
    isbn: isbn || pick('isbn', found),
    title: pick('title', found),
    subtitle: pick('subtitle', found),
    authors: pick('authors', found),
    publisher: pick('publisher', found),
    year,
    pages: pick('pages', found) || null,
    language: pick('language', found),
    description: pick('description', found),
    subjects: uniq(found.flatMap((b) => b.subjects || [])).slice(0, 8),
    covers: uniq(found.flatMap((b) => b.covers || [])),
    sources: uniq(found.map((b) => b.source)),
  };
}

/* ----------------------------------- API ------------------------------------ */

/**
 * Busca um livro pelo ISBN consultando as fontes em paralelo.
 * @returns {Promise<{book: object|null, warnings: string[]}>}
 */
export async function lookupIsbn(isbnInput, { googleKey = '', signal } = {}) {
  const isbn = toIsbn13(isbnInput);
  if (!isbn) return { book: null, warnings: ['ISBN inválido'] };
  const opts = { signal };
  const tasks = [
    ['Google Books', googleByIsbn(isbn, googleKey, opts)],
    ['BrasilAPI', brasilByIsbn(isbn, opts)],
    ['Open Library', openLibraryByIsbn(isbn, opts)],
  ];
  const settled = await Promise.allSettled(tasks.map((t) => t[1]));
  const warnings = [];
  const results = settled.map((s, i) => {
    if (s.status === 'fulfilled') return s.value;
    const st = s.reason?.status;
    // 404/400 = "não encontrado", não é falha de rede
    if (st !== 404 && st !== 400) warnings.push(`${tasks[i][0]}: ${st === 429 ? 'limite de uso atingido' : s.reason?.message || 'falhou'}`);
    return null;
  });
  return { book: merge(results, isbn), warnings };
}

/**
 * Procura candidatos por título/autor (ou texto livre).
 * @returns {Promise<{results: object[], warnings: string[]}>}
 */
export async function searchBooks({ title = '', author = '', q = '' }, { googleKey = '', signal } = {}) {
  const opts = { signal };
  const t = title.trim();
  const a = author.trim();
  const free = q.trim();
  const isIsbnQuery = toIsbn13(free);
  if (isIsbnQuery) {
    const { book, warnings } = await lookupIsbn(isIsbnQuery, { googleKey, signal });
    return { results: book ? [{ ...book, source: book.sources?.[0] }] : [], warnings };
  }
  const gq = t || a ? [t && `intitle:${t}`, a && `inauthor:${a}`].filter(Boolean).join('+') : free;
  if (!gq) return { results: [], warnings: [] };

  const [g, o] = await Promise.allSettled([googleSearch(gq, googleKey, opts), openLibrarySearch({ title: t, author: a, q: free }, opts)]);
  const warnings = [];
  if (g.status === 'rejected') warnings.push(g.reason?.status === 429 ? 'Google Books: limite de uso atingido (use uma chave própria nas Configurações)' : `Google Books: ${g.reason?.message || 'falhou'}`);
  if (o.status === 'rejected') warnings.push(`Open Library: ${o.reason?.message || 'falhou'}`);

  const all = [...(g.value || []), ...(o.value || [])];
  const seen = new Set();
  const results = [];
  for (const b of all) {
    const k = norm(b.title) + '|' + norm(b.authors?.[0] || '');
    if (seen.has(k)) continue;
    seen.add(k);
    results.push(b);
  }
  return { results: results.slice(0, 10), warnings };
}

/** Converte um resultado de busca em um livro do acervo. */
export function toBookRecord(r, extra = {}) {
  return {
    isbn: r.isbn || '',
    title: r.title || '',
    subtitle: r.subtitle || '',
    authors: r.authors || [],
    publisher: r.publisher || '',
    year: r.year || null,
    pages: r.pages || null,
    language: r.language || '',
    description: r.description || '',
    subjects: r.subjects || [],
    covers: r.covers || [],
    ...extra,
  };
}
