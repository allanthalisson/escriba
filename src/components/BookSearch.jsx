import { useEffect, useRef, useState } from 'preact/hooks';
import { searchBooks } from '../lib/lookup.js';
import { books, settings } from '../store.js';
import { findDuplicate } from '../store.js';
import { Cover } from './Cover.jsx';
import { Icon } from './icons.jsx';

const SOURCE = { google: 'Google Books', openlibrary: 'Open Library', brasilapi: 'BrasilAPI' };

/** Linha de resultado de busca (capa, dados, ação). */
export function CandidateRow({ r, onPick, pickLabel = 'Escolher', selected, inLibrary }) {
  return (
    <li class={`cand ${selected ? 'is-selected' : ''}`}>
      <Cover book={r} class="cand-cover" />
      <div class="cand-info">
        <strong>{r.title}</strong>
        {r.subtitle && <span class="muted"> — {r.subtitle}</span>}
        <div class="muted small">
          {[(r.authors || []).slice(0, 2).join(', '), r.publisher, r.year].filter(Boolean).join(' · ')}
        </div>
        <div class="tags">
          {r.source && <span class="tag">{SOURCE[r.source] || r.source}</span>}
          {r.isbn && <span class="tag mono">{r.isbn}</span>}
          {inLibrary && <span class="tag tag-warn">já no acervo</span>}
        </div>
      </div>
      <button type="button" class={selected ? 'btn btn-ink' : 'btn'} onClick={() => onPick(r)}>
        {selected && <Icon name="check" size={16} />} {pickLabel}
      </button>
    </li>
  );
}

/** Campo de busca por título/autor/ISBN + lista de resultados. */
export function BookSearch({ initial = '', onPick, pickLabel = 'Adicionar', autoSearch = false, placeholder = 'Título, autor ou ISBN' }) {
  const [q, setQ] = useState(initial);
  const [state, setState] = useState({ status: 'idle', results: [], warnings: [] });
  const reqId = useRef(0);

  async function run(e) {
    e?.preventDefault();
    const query = q.trim();
    if (!query) return;
    const id = ++reqId.current;
    setState({ status: 'loading', results: [], warnings: [] });
    try {
      const { results, warnings } = await searchBooks({ q: query }, { googleKey: settings.value.googleKey });
      if (id === reqId.current) setState({ status: 'done', results, warnings });
    } catch (err) {
      if (id === reqId.current) setState({ status: 'error', results: [], warnings: [err.message || 'Falha na busca'] });
    }
  }

  useEffect(() => {
    if (autoSearch && initial.trim()) run();
  }, []);

  return (
    <div class="booksearch">
      <form class="searchbar" onSubmit={run}>
        <Icon name="search" size={18} />
        <input
          type="search"
          value={q}
          onInput={(e) => setQ(e.currentTarget.value)}
          placeholder={placeholder}
          enterkeyhint="search"
          autocomplete="off"
          aria-label="Buscar livro"
        />
        <button class="btn btn-ink" type="submit" disabled={state.status === 'loading' || !q.trim()}>
          {state.status === 'loading' ? 'Buscando…' : 'Buscar'}
        </button>
      </form>

      {state.warnings.length > 0 && <p class="note note-warn small">{state.warnings.join(' · ')}</p>}
      {state.status === 'done' && !state.results.length && (
        <p class="muted">Nada encontrado. Tente só o título, ou o ISBN.</p>
      )}
      {state.results.length > 0 && (
        <ul class="cands">
          {state.results.map((r, i) => (
            <CandidateRow key={`${r.source}-${r.isbn}-${r.title}-${i}`} r={r} onPick={onPick} pickLabel={pickLabel} inLibrary={Boolean(findDuplicate(r, books.value))} />
          ))}
        </ul>
      )}
    </div>
  );
}
