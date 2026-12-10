import { signal } from '@preact/signals';

/** Livro aberto na ficha lateral (null = fechada). */
export const openBookId = signal(null);
/** Abre a ficha já com a busca online visível. */
export const openBookSearch = signal(false);

export function openBook(id, { search = false } = {}) {
  openBookSearch.value = search;
  openBookId.value = id;
}
