import { useState } from 'preact/hooks';
import { addBook, toast } from '../store.js';
import { openBook } from '../ui.js';
import { toIsbn13 } from '../lib/isbn.js';
import { toBookRecord } from '../lib/lookup.js';
import { addByIsbn, parseIsbnList } from '../lib/adding.js';
import { pool } from '../lib/util.js';
import { BookSearch } from '../components/BookSearch.jsx';
import { Icon } from '../components/icons.jsx';

export function AddManual() {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [bulk, setBulk] = useState('');
  const [progress, setProgress] = useState(null);

  const pick = (r) => {
    const { duplicate, book } = addBook(toBookRecord(r, { source: 'search' }));
    toast(duplicate ? `“${book.title}” já estava no acervo.` : `“${book.title}” adicionado.`, { kind: duplicate ? 'info' : 'ok' });
  };

  const addManual = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    const { book, duplicate } = addBook({ title: title.trim(), authors: author.trim() ? [author.trim()] : [], source: 'manual' });
    setTitle('');
    setAuthor('');
    if (duplicate) toast('Esse livro já estava no acervo.', { kind: 'info' });
    else openBook(book.id, { search: true });
  };

  async function runBulk() {
    const { isbns: list, invalid } = parseIsbnList(bulk, toIsbn13);
    if (!list.length) return toast('Não encontrei nenhum ISBN válido no texto.', { kind: 'warn' });
    const tally = { added: 0, duplicate: 0, incomplete: 0, error: 0 };
    setProgress({ done: 0, total: list.length });
    let done = 0;
    await pool(list, 3, async (isbn) => {
      try {
        const r = await addByIsbn(isbn);
        tally[r.status]++;
      } catch {
        tally.error++;
      }
      setProgress({ done: ++done, total: list.length });
    });
    setProgress(null);
    setBulk('');
    toast(
      `${tally.added} adicionados` + (tally.duplicate ? `, ${tally.duplicate} repetidos` : '') + (tally.incomplete ? `, ${tally.incomplete} sem dados (marcados como incompletos)` : '') + (tally.error ? `, ${tally.error} com erro` : '') + (invalid ? `, ${invalid} ISBN${invalid > 1 ? 's' : ''} inválido${invalid > 1 ? 's' : ''} ignorado${invalid > 1 ? 's' : ''}` : '') + '.',
      { kind: tally.added ? 'ok' : 'warn', timeout: 7000 }
    );
  }

  return (
    <div class="split">
      <div class="split-main">
        <h2 class="eyebrow">Buscar na internet</h2>
        <BookSearch onPick={pick} pickLabel="Adicionar" placeholder="Título, autor ou ISBN" />
      </div>

      <aside class="split-side">
        <h2 class="eyebrow">Digitar à mão</h2>
        <form class="stack" onSubmit={addManual}>
          <input placeholder="Título" value={title} onInput={(e) => setTitle(e.currentTarget.value)} aria-label="Título" />
          <input placeholder="Autor (opcional)" value={author} onInput={(e) => setAuthor(e.currentTarget.value)} aria-label="Autor" />
          <button class="btn btn-ink" type="submit" disabled={!title.trim()}>
            <Icon name="plus" size={16} /> Adicionar e abrir a ficha
          </button>
        </form>

        <h2 class="eyebrow gap-top">Lista de ISBNs</h2>
        <p class="muted small">Cole vários ISBNs (um por linha, ou separados por vírgula) e o app busca todos de uma vez.</p>
        <textarea class="mono" rows="5" placeholder={'9788535914849\n9788525432186\n…'} value={bulk} onInput={(e) => setBulk(e.currentTarget.value)} aria-label="Lista de ISBNs" />
        {progress ? (
          <div class="progress" role="progressbar" aria-valuenow={progress.done} aria-valuemax={progress.total}>
            <i style={{ width: `${(progress.done / progress.total) * 100}%` }} />
            <span class="small">{progress.done} / {progress.total}</span>
          </div>
        ) : (
          <button class="btn" disabled={!bulk.trim()} onClick={runBulk}>
            <Icon name="upload" size={16} /> Buscar todos
          </button>
        )}
      </aside>
    </div>
  );
}
