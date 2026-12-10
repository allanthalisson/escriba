import { useMemo, useRef, useState } from 'preact/hooks';
import { assignBooks, addGroup, updateGroup, deleteGroup } from '../store.js';
import { openBook } from '../ui.js';
import { useWidth } from '../lib/hooks.js';
import { chunk, hash, plural } from '../lib/util.js';
import { bucketBooks, childrenOf, countsWithChildren, topGroups, UNASSIGNED } from '../lib/proposals.js';
import { GROUP_COLORS, EMOJIS, groupColor, groupFg } from '../lib/palette.js';
import { Cover } from './Cover.jsx';
import { Icon } from './icons.jsx';

const GAP = 10;

const spineWidth = (b, sc) => Math.round(Math.min(46, Math.max(22, 16 + (b.pages || 240) / 14)) * sc);
const spineHeight = (b, sc) => Math.round((124 + (hash(`${b.title}h`) % 5) * 9) * sc);

/* ----------------------------------- Livro ----------------------------------- */

function ShelfBook({ book, mode, w, sc, color, fg, idx }) {
  const tip = `${book.title}${book.authors?.[0] ? ` — ${book.authors[0]}` : ''}`;
  const common = {
    role: 'button',
    tabIndex: 0,
    draggable: true,
    title: tip,
    'aria-label': tip,
    onDragStart: (e) => {
      e.dataTransfer.setData('text/plain', book.id);
      e.dataTransfer.effectAllowed = 'move';
      e.currentTarget.classList.add('dragging');
    },
    onDragEnd: (e) => e.currentTarget.classList.remove('dragging'),
    onClick: () => openBook(book.id),
    onKeyDown: (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), openBook(book.id)),
  };
  if (mode === 'covers') {
    return (
      <div {...common} class="sb sb-cover" style={{ width: w, '--i': idx }}>
        <Cover book={book} />
      </div>
    );
  }
  const v = hash(book.title) % 4;
  return (
    <div {...common} class={`sb sb-spine v${v}`} style={{ width: spineWidth(book, sc), height: spineHeight(book, sc), '--c': color, '--fg': fg, '--i': idx }}>
      <span class="st">{book.title}</span>
    </div>
  );
}

/* ------------------------- Prateleira (linhas de livros + tábua) ------------------------- */

function ShelfRows({ list, mode, color, fg }) {
  const ref = useRef(null);
  const width = useWidth(ref);
  const bw = width < 480 ? 58 : width < 820 ? 72 : 86;
  const sc = width < 480 ? 0.82 : 1;

  const rows = useMemo(() => {
    if (!list.length) return [];
    if (!width) return [list];
    if (mode === 'covers') return chunk(list, Math.max(1, Math.floor((width + GAP) / (bw + GAP))));
    const out = [];
    let row = [];
    let used = 0;
    for (const b of list) {
      const w = spineWidth(b, sc) + 3;
      if (row.length && used + w > width) {
        out.push(row);
        row = [];
        used = 0;
      }
      row.push(b);
      used += w;
    }
    if (row.length) out.push(row);
    return out;
  }, [list, width, mode, bw, sc]);

  let n = 0;
  return (
    <div ref={ref} class={`shelf shelf-${mode}`}>
      {rows.length === 0 && (
        <div class="shelf-row is-empty">
          <div class="books"><span class="drop-hint">Vazio — arraste livros para cá</span></div>
          <div class="plank" />
        </div>
      )}
      {rows.map((r, ri) => (
        <div class="shelf-row" key={ri}>
          <div class="books">
            {r.map((b) => (
              <ShelfBook key={b.id} book={b} mode={mode} w={bw} sc={sc} color={color} fg={fg} idx={Math.min(n++, 30)} />
            ))}
          </div>
          <div class="plank" />
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------- Edição de grupo --------------------------------- */

function GroupEditor({ proposal, group, onClose }) {
  const [moveTo, setMoveTo] = useState('');
  const [confirm, setConfirm] = useState(false);
  const others = proposal.groups.filter((g) => g.id !== group.id && g.parent !== group.id);
  const set = (patch) => updateGroup(proposal.id, group.id, patch);
  return (
    <div class="geditor">
      <div class="geditor-grid">
        <label class="field">
          <span>Nome</span>
          <input value={group.name} onChange={(e) => set({ name: e.currentTarget.value.trim() || group.name })} />
        </label>
        <label class="field">
          <span>Descrição</span>
          <input value={group.description} onChange={(e) => set({ description: e.currentTarget.value.trim() })} />
        </label>
      </div>
      <div class="field">
        <span>Ícone</span>
        <div class="emoji-row">
          <input class="emoji-input" value={group.emoji} maxLength={8} onChange={(e) => set({ emoji: e.currentTarget.value.trim() || group.emoji })} aria-label="Emoji do grupo" />
          {EMOJIS.map((em) => (
            <button key={em} type="button" class={em === group.emoji ? 'on' : ''} onClick={() => set({ emoji: em })}>{em}</button>
          ))}
        </div>
      </div>
      {!group.parent && (
        <div class="field">
          <span>Cor</span>
          <div class="swatches">
            {GROUP_COLORS.map((c, i) => (
              <button key={i} type="button" style={{ background: c }} class={i === group.ci % GROUP_COLORS.length ? 'on' : ''} aria-label={`Cor ${i + 1}`} onClick={() => set({ ci: i })} />
            ))}
          </div>
        </div>
      )}
      <div class="geditor-actions">
        {!group.parent && (
          <button class="btn btn-small" onClick={() => addGroup(proposal.id, { name: 'Novo subgrupo', parent: group.id })}>
            <Icon name="plus" size={14} /> Subgrupo
          </button>
        )}
        <span class="spacer" />
        {confirm ? (
          <>
            <select value={moveTo} onChange={(e) => setMoveTo(e.currentTarget.value)} aria-label="Mover livros para">
              <option value="">Livros ficam sem grupo</option>
              {others.map((g) => (
                <option key={g.id} value={g.id}>{g.parent ? '↳ ' : `${g.emoji} `}{g.name}</option>
              ))}
            </select>
            <button class="btn btn-small btn-danger" onClick={() => deleteGroup(proposal.id, group.id, moveTo || null)}>Excluir mesmo</button>
            <button class="btn btn-small" onClick={() => setConfirm(false)}>Cancelar</button>
          </>
        ) : (
          <button class="btn btn-small btn-ghost-danger" onClick={() => setConfirm(true)}>
            <Icon name="trash" size={14} /> Excluir grupo
          </button>
        )}
        <button class="btn btn-small btn-ink" onClick={onClose}>Pronto</button>
      </div>
    </div>
  );
}

/* ----------------------------------- Seção de grupo ----------------------------------- */

function GroupSection({ proposal, group, buckets, counts, mode, editingId, setEditingId, level = 1 }) {
  const [over, setOver] = useState(false);
  const color = groupColor(group.ci);
  const fg = groupFg(group.ci);
  const direct = buckets.get(group.id) || [];
  const kids = childrenOf(proposal, group.id);
  const total = counts.get(group.id) || 0;
  const editing = editingId === group.id;

  const drop = {
    onDragOver: (e) => {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      if (!over) setOver(true);
    },
    onDragLeave: (e) => !e.currentTarget.contains(e.relatedTarget) && setOver(false),
    onDrop: (e) => {
      e.preventDefault();
      e.stopPropagation();
      setOver(false);
      const id = e.dataTransfer.getData('text/plain');
      if (id) assignBooks(proposal.id, [id], group.id);
    },
  };

  return (
    <section id={`g-${proposal.id}-${group.id}`} class={`gsec level-${level} ${over ? 'is-over' : ''}`} style={{ '--c': color, '--fg': fg }} {...drop}>
      <header class="ghead">
        <span class="gemoji" aria-hidden="true">{group.emoji}</span>
        <h3>{group.name}</h3>
        <span class="gcount">{plural(total, 'livro', 'livros')}</span>
        <button class="icon-btn" aria-label={`Editar grupo ${group.name}`} aria-expanded={editing} onClick={() => setEditingId(editing ? null : group.id)}>
          <Icon name="pencil" size={16} />
        </button>
        {group.description && <p class="gdesc">{group.description}</p>}
      </header>
      {editing && <GroupEditor proposal={proposal} group={group} onClose={() => setEditingId(null)} />}

      {(direct.length > 0 || kids.length === 0) && <ShelfRows list={direct} mode={mode} color={color} fg={fg} />}
      {kids.map((k) => (
        <GroupSection key={k.id} proposal={proposal} group={k} buckets={buckets} counts={counts} mode={mode} editingId={editingId} setEditingId={setEditingId} level={2} />
      ))}
    </section>
  );
}

/* ----------------------------------------- Estante ---------------------------------------- */

export function ShelfView({ proposal, books, mode }) {
  const [editingId, setEditingId] = useState(null);
  const [overNone, setOverNone] = useState(false);
  const buckets = useMemo(() => bucketBooks(proposal, books), [proposal, books]);
  const counts = useMemo(() => countsWithChildren(proposal, buckets), [proposal, buckets]);
  const loose = buckets.get(UNASSIGNED) || [];

  return (
    <div class="shelves">
      {topGroups(proposal).map((g) => (
        <GroupSection key={g.id} proposal={proposal} group={g} buckets={buckets} counts={counts} mode={mode} editingId={editingId} setEditingId={setEditingId} />
      ))}

      {loose.length > 0 && (
        <section
          class={`gsec gsec-none ${overNone ? 'is-over' : ''}`}
          style={{ '--c': 'oklch(55% 0.02 85)', '--fg': 'white' }}
          onDragOver={(e) => (e.preventDefault(), setOverNone(true))}
          onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && setOverNone(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOverNone(false);
            const id = e.dataTransfer.getData('text/plain');
            if (id) assignBooks(proposal.id, [id], null);
          }}
        >
          <header class="ghead">
            <span class="gemoji" aria-hidden="true">📥</span>
            <h3>Sem grupo</h3>
            <span class="gcount">{plural(loose.length, 'livro', 'livros')}</span>
            <p class="gdesc">Ainda não classificados nesta proposta — arraste para um grupo.</p>
          </header>
          <ShelfRows list={loose} mode={mode} color="oklch(55% 0.02 85)" fg="white" />
        </section>
      )}

      <button
        class="btn add-group"
        onClick={() => {
          const g = addGroup(proposal.id, { name: 'Novo grupo' });
          if (g) setEditingId(g.id);
        }}
      >
        <Icon name="plus" size={16} /> Novo grupo
      </button>
    </div>
  );
}
