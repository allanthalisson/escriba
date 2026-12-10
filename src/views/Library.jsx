import { useMemo, useState } from 'preact/hooks';
import { books, activeProposal, hasDemo, go, removeBooks, assignBooks, restoreBook, assignmentsOf, toast } from '../store.js';
import { openBook } from '../ui.js';
import { useDebounced } from '../lib/hooks.js';
import { norm, plural } from '../lib/util.js';
import { childrenOf, topGroups } from '../lib/proposals.js';
import { groupColor } from '../lib/palette.js';
import { loadDemo } from '../lib/demo.js';
import { Cover } from '../components/Cover.jsx';
import { Icon } from '../components/icons.jsx';

const SORTS = {
  recent: ['Mais recentes', (a, b) => b.addedAt - a.addedAt],
  title: ['Título (A–Z)', (a, b) => norm(a.title).localeCompare(norm(b.title))],
  author: ['Autor (A–Z)', (a, b) => norm(a.authors?.[0] || '~').localeCompare(norm(b.authors?.[0] || '~'))],
  year: ['Ano', (a, b) => (b.year || 0) - (a.year || 0)],
};

function Empty() {
  return (
    <div class="empty">
      <div class="empty-main">
        <span class="eyebrow">Seu acervo está vazio</span>
        <h2 class="serif">Comece por qualquer livro da estante.</h2>
        <ol class="steps">
          <li>
            <b>Escaneie</b> o código de barras do verso — ou <b>fotografe a capa</b> e a IA identifica.
          </li>
          <li>
            <b>Repita</b> com a pilha toda. Tudo fica salvo neste navegador, então pode continuar amanhã.
          </li>
          <li>
            Peça à IA <b>várias propostas de organização</b> e compare como cada uma ficaria na estante.
          </li>
        </ol>
        <div class="row">
          <button class="btn btn-accent btn-lg" onClick={() => go('adicionar')}>
            <Icon name="barcode" size={18} /> Adicionar livros
          </button>
          <button class="btn btn-lg" onClick={loadDemo}>
            <Icon name="eye" size={18} /> Ver com acervo de exemplo
          </button>
        </div>
      </div>
      <div class="empty-art" aria-hidden="true">
        <div class="mini-shelf">
          {[78, 96, 84, 104, 90, 72, 100, 88, 80, 96].map((h, i) => (
            <i key={i} style={{ height: `${h}px`, '--i': i }} class={`sp s${i % 5}`} />
          ))}
        </div>
        <div class="mini-plank" />
      </div>
    </div>
  );
}

export function Library() {
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 150);
  const [sort, setSort] = useState('recent');
  const [filter, setFilter] = useState('all');
  const [layout, setLayout] = useState('grid');
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState(new Set());
  const all = books.value;
  const proposal = activeProposal.value;

  const groupOf = (b) => {
    if (!proposal) return null;
    const g = proposal.groups.find((x) => x.id === proposal.assign[b.id]);
    if (!g) return null;
    const parent = g.parent && proposal.groups.find((x) => x.id === g.parent);
    return { ...g, path: parent ? `${parent.name} › ${g.name}` : g.name };
  };

  const visible = useMemo(() => {
    const nq = norm(dq);
    let list = all.filter((b) => {
      if (nq && !norm(`${b.title} ${b.subtitle} ${(b.authors || []).join(' ')} ${b.isbn} ${(b.subjects || []).join(' ')}`).includes(nq)) return false;
      if (filter === 'all') return true;
      if (filter === 'incomplete') return b.incomplete;
      if (!proposal) return true;
      const gid = proposal.assign[b.id];
      if (filter === 'none') return !proposal.groups.some((g) => g.id === gid);
      const kids = childrenOf(proposal, filter).map((k) => k.id);
      return gid === filter || kids.includes(gid);
    });
    return list.sort(SORTS[sort][1]);
  }, [all, dq, sort, filter, proposal]);

  if (!all.length) return <Empty />;

  const incompleteCount = all.filter((b) => b.incomplete).length;
  const toggle = (id) =>
    setPicked((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  const stopSelecting = () => {
    setSelecting(false);
    setPicked(new Set());
  };
  const bulkRemove = () => {
    const ids = [...picked];
    const snaps = all.filter((b) => picked.has(b.id)).map((b) => ({ b: { ...b }, a: assignmentsOf(b.id) }));
    removeBooks(ids);
    stopSelecting();
    toast(`${plural(ids.length, 'livro removido', 'livros removidos')}.`, {
      action: { label: 'Desfazer', run: () => snaps.forEach((s) => restoreBook(s.b, s.a)) },
    });
  };

  return (
    <section class="page">
      <header class="page-head">
        <div>
          <span class="eyebrow">Acervo</span>
          <h1 class="serif">
            <em class="count">{all.length}</em> {all.length === 1 ? 'livro' : 'livros'}
          </h1>
          <p class="muted">
            {proposal ? (
              <>
                Agrupados em <b>{proposal.name}</b>.
              </>
            ) : (
              'Ainda sem categorias — organize com a IA quando terminar de adicionar.'
            )}
            {incompleteCount > 0 && (
              <>
                {' '}
                <button class="link" onClick={() => setFilter(filter === 'incomplete' ? 'all' : 'incomplete')}>
                  {incompleteCount} com dados incompletos
                </button>
              </>
            )}
          </p>
        </div>
        <div class="row">
          <button class="btn btn-ink" onClick={() => go('adicionar')}>
            <Icon name="plus" size={18} /> Adicionar
          </button>
          <button class="btn" onClick={() => go('organizar')}>
            <Icon name="shelf" size={18} /> Organizar
          </button>
        </div>
      </header>

      {hasDemo.value && (
        <div class="note note-info">
          <Icon name="info" size={16} /> Você está vendo um <b>acervo de exemplo</b>. Seus livros reais se somam a ele; remova o exemplo em <a href="#/ajustes">Ajustes</a> quando quiser.
        </div>
      )}

      <div class="toolbar">
        <div class="searchbar">
          <Icon name="search" size={18} />
          <input type="search" placeholder="Filtrar por título, autor, ISBN…" value={q} onInput={(e) => setQ(e.currentTarget.value)} aria-label="Filtrar acervo" />
        </div>
        <select value={sort} onChange={(e) => setSort(e.currentTarget.value)} aria-label="Ordenar">
          {Object.entries(SORTS).map(([k, [label]]) => (
            <option key={k} value={k}>{label}</option>
          ))}
        </select>
        {proposal && (
          <select value={filter} onChange={(e) => setFilter(e.currentTarget.value)} aria-label="Filtrar por grupo">
            <option value="all">Todos os grupos</option>
            {topGroups(proposal).map((g) => (
              <option key={g.id} value={g.id}>{g.emoji} {g.name}</option>
            ))}
            <option value="none">Sem grupo</option>
            {incompleteCount > 0 && <option value="incomplete">Dados incompletos</option>}
          </select>
        )}
        <div class="seg" role="group" aria-label="Visualização">
          <button class={layout === 'grid' ? 'on' : ''} onClick={() => setLayout('grid')}>Capas</button>
          <button class={layout === 'list' ? 'on' : ''} onClick={() => setLayout('list')}>Lista</button>
        </div>
        <button class={`btn ${selecting ? 'btn-ink' : ''}`} onClick={() => (selecting ? stopSelecting() : setSelecting(true))}>
          {selecting ? 'Cancelar' : 'Selecionar'}
        </button>
      </div>

      {selecting && (
        <div class="bulkbar">
          <span>{plural(picked.size, 'selecionado', 'selecionados')}</span>
          {proposal && picked.size > 0 && (
            <select
              value=""
              onChange={(e) => {
                const v = e.currentTarget.value;
                if (!v) return;
                assignBooks(proposal.id, [...picked], v === '__none__' ? null : v);
                toast(`${plural(picked.size, 'livro movido', 'livros movidos')}.`, { kind: 'ok' });
                stopSelecting();
              }}
              aria-label="Mover selecionados"
            >
              <option value="">Mover para…</option>
              {proposal.groups.map((g) => (
                <option key={g.id} value={g.id}>{g.parent ? '   ↳ ' : `${g.emoji} `}{g.name}</option>
              ))}
              <option value="__none__">— sem grupo —</option>
            </select>
          )}
          <button class="btn btn-danger" disabled={!picked.size} onClick={bulkRemove}>
            <Icon name="trash" size={16} /> Remover
          </button>
        </div>
      )}

      {!visible.length ? (
        <p class="muted pad">Nenhum livro corresponde ao filtro.</p>
      ) : layout === 'grid' ? (
        <ul class="grid">
          {visible.map((b, i) => {
            const g = groupOf(b);
            return (
              <li key={b.id} style={{ '--i': Math.min(i, 24) }}>
                <button class={`bk ${picked.has(b.id) ? 'picked' : ''}`} onClick={() => (selecting ? toggle(b.id) : openBook(b.id))}>
                  <span class="bk-cover">
                    <Cover book={b} />
                    {selecting && <span class="check">{picked.has(b.id) && <Icon name="check" size={16} />}</span>}
                    {b.incomplete && <span class="badge-warn">incompleto</span>}
                  </span>
                  <span class="bk-title">{b.title}</span>
                  <span class="bk-author">{b.authors?.[0] || '—'}</span>
                  {g && (
                    <span class="bk-group">
                      <i style={{ background: groupColor(g.ci) }} />
                      {g.path}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <ul class="rows">
          {visible.map((b) => {
            const g = groupOf(b);
            return (
              <li key={b.id}>
                <button class={`row-item ${picked.has(b.id) ? 'picked' : ''}`} onClick={() => (selecting ? toggle(b.id) : openBook(b.id))}>
                  <Cover book={b} class="row-cover" />
                  <span class="row-main">
                    <strong>{b.title}</strong>
                    <span class="muted small">{(b.authors || []).slice(0, 2).join(', ') || '—'}</span>
                  </span>
                  <span class="muted small hide-sm">{[b.publisher, b.year].filter(Boolean).join(' · ')}</span>
                  {g ? (
                    <span class="bk-group">
                      <i style={{ background: groupColor(g.ci) }} />
                      {g.path}
                    </span>
                  ) : (
                    <span />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
