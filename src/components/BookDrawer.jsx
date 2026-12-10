import { useEffect, useState } from 'preact/hooks';
import { books, proposals, updateBook, removeBooks, assignBooks, assignmentsOf, restoreBook, toast } from '../store.js';
import { openBookId, openBookSearch } from '../ui.js';
import { useEscape } from '../lib/hooks.js';
import { applyCandidate, retryLookup } from '../lib/adding.js';
import { childrenOf, topGroups } from '../lib/proposals.js';
import { groupColor } from '../lib/palette.js';
import { Cover } from './Cover.jsx';
import { BookSearch } from './BookSearch.jsx';
import { Icon } from './icons.jsx';

const splitList = (s) => s.split(/[;,]/).map((x) => x.trim()).filter(Boolean);

function Field({ label, children, wide }) {
  return (
    <label class={`field ${wide ? 'field-wide' : ''}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

function GroupSelect({ proposal, bookId }) {
  const current = proposal.assign[bookId] || '';
  const valid = proposal.groups.some((g) => g.id === current);
  return (
    <label class="where">
      <span class="where-name">
        {proposal.name}
        {proposal.demo && <em> (exemplo)</em>}
      </span>
      <select value={valid ? current : ''} onChange={(e) => assignBooks(proposal.id, [bookId], e.currentTarget.value || null)}>
        <option value="">— sem grupo —</option>
        {topGroups(proposal).map((g) => {
          const kids = childrenOf(proposal, g.id);
          return kids.length ? (
            <optgroup key={g.id} label={`${g.emoji} ${g.name}`}>
              <option value={g.id}>{g.emoji} {g.name} (geral)</option>
              {kids.map((c) => (
                <option key={c.id} value={c.id}>↳ {c.name}</option>
              ))}
            </optgroup>
          ) : (
            <option key={g.id} value={g.id}>{g.emoji} {g.name}</option>
          );
        })}
      </select>
    </label>
  );
}

export function BookDrawer() {
  const id = openBookId.value;
  const book = id ? books.value.find((b) => b.id === id) : null;
  const [confirmDel, setConfirmDel] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const close = () => {
    openBookId.value = null;
    openBookSearch.value = false;
  };
  useEscape(close, Boolean(book));
  useEffect(() => setConfirmDel(false), [id]);

  // trava a rolagem do fundo enquanto a ficha está aberta
  useEffect(() => {
    document.body.classList.toggle('drawer-open', Boolean(book));
    return () => document.body.classList.remove('drawer-open');
  }, [Boolean(book)]);

  if (!book) return null;
  const set = (patch) => updateBook(book.id, patch);
  const ready = proposals.value.filter((p) => p.status !== 'assigning' || Object.keys(p.assign).length);

  const remove = () => {
    const snapshot = { ...book };
    const assigns = assignmentsOf(book.id);
    removeBooks([book.id]);
    close();
    toast(`“${snapshot.title}” removido.`, { action: { label: 'Desfazer', run: () => restoreBook(snapshot, assigns) } });
  };

  return (
    <div class="drawer-wrap">
      <div class="scrim" onClick={close} />
      <aside class="drawer" role="dialog" aria-modal="true" aria-label="Ficha do livro" key={book.id}>
        <header class="drawer-head">
          <span class="eyebrow">Ficha do livro</span>
          <button class="icon-btn" onClick={close} aria-label="Fechar">
            <Icon name="x" />
          </button>
        </header>

        <div class="drawer-body">
          <div class="drawer-hero">
            <Cover book={book} class="drawer-cover" />
            <div>
              <h2 class="serif">{book.title}</h2>
              {book.subtitle && <p class="muted">{book.subtitle}</p>}
              <p class="by">{(book.authors || []).join(', ') || 'Autor desconhecido'}</p>
              {book.incomplete && (
                <div class="note note-warn small">
                  <Icon name="alert" size={16} /> Não achei os dados deste ISBN.
                  <div class="row">
                    <button
                      class="btn btn-small"
                      disabled={retrying}
                      onClick={async () => {
                        setRetrying(true);
                        const ok = await retryLookup(book.id).catch(() => false);
                        setRetrying(false);
                        toast(ok ? 'Dados encontrados!' : 'Ainda não encontrei. Tente a busca abaixo.', { kind: ok ? 'ok' : 'warn' });
                      }}
                    >
                      {retrying ? 'Buscando…' : 'Tentar de novo'}
                    </button>
                    <button class="btn btn-small" onClick={() => (openBookSearch.value = true)}>Buscar por título</button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {ready.length > 0 && (
            <section class="drawer-sec">
              <h3 class="eyebrow">Onde fica</h3>
              {ready.map((p) => (
                <GroupSelect key={p.id} proposal={p} bookId={book.id} />
              ))}
            </section>
          )}

          <section class="drawer-sec">
            <div class="sec-head">
              <h3 class="eyebrow">Dados</h3>
              <button class="link" onClick={() => (openBookSearch.value = !openBookSearch.value)}>
                <Icon name="search" size={15} /> {openBookSearch.value ? 'Fechar busca' : 'Buscar dados online'}
              </button>
            </div>

            {openBookSearch.value && (
              <div class="drawer-search">
                <BookSearch
                  initial={book.incomplete ? '' : `${book.title} ${book.authors?.[0] || ''}`.trim()}
                  autoSearch={!book.incomplete}
                  pickLabel="Usar estes dados"
                  onPick={(r) => {
                    applyCandidate(book.id, r);
                    openBookSearch.value = false;
                    toast('Dados atualizados.', { kind: 'ok' });
                  }}
                />
              </div>
            )}

            <div class="fields">
              <Field label="Título" wide>
                <input value={book.title} onChange={(e) => set({ title: e.currentTarget.value.trim(), incomplete: false })} />
              </Field>
              <Field label="Subtítulo" wide>
                <input value={book.subtitle || ''} onChange={(e) => set({ subtitle: e.currentTarget.value.trim() })} />
              </Field>
              <Field label="Autores (separe por vírgula)" wide>
                <input value={(book.authors || []).join(', ')} onChange={(e) => set({ authors: splitList(e.currentTarget.value) })} />
              </Field>
              <Field label="Editora">
                <input value={book.publisher || ''} onChange={(e) => set({ publisher: e.currentTarget.value.trim() })} />
              </Field>
              <Field label="Ano">
                <input inputmode="numeric" value={book.year || ''} onChange={(e) => set({ year: Number(e.currentTarget.value) || null })} />
              </Field>
              <Field label="Páginas">
                <input inputmode="numeric" value={book.pages || ''} onChange={(e) => set({ pages: Number(e.currentTarget.value) || null })} />
              </Field>
              <Field label="ISBN">
                <input class="mono" value={book.isbn || ''} onChange={(e) => set({ isbn: e.currentTarget.value.replace(/[^0-9X]/gi, '') })} />
              </Field>
              <Field label="Assuntos (separe por vírgula)" wide>
                <input value={(book.subjects || []).join(', ')} onChange={(e) => set({ subjects: splitList(e.currentTarget.value) })} />
              </Field>
              <Field label="Descrição" wide>
                <textarea rows="5" value={book.description || ''} onChange={(e) => set({ description: e.currentTarget.value })} />
              </Field>
            </div>
          </section>
        </div>

        <footer class="drawer-foot">
          {confirmDel ? (
            <>
              <span class="small">Remover este livro?</span>
              <button class="btn btn-danger" onClick={remove}>Sim, remover</button>
              <button class="btn" onClick={() => setConfirmDel(false)}>Cancelar</button>
            </>
          ) : (
            <>
              <button class="btn btn-ghost-danger" onClick={() => setConfirmDel(true)}>
                <Icon name="trash" size={16} /> Remover
              </button>
              <button class="btn btn-ink" onClick={close}>Pronto</button>
            </>
          )}
        </footer>
      </aside>
    </div>
  );
}
