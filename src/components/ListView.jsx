import { useMemo } from 'preact/hooks';
import { openBook } from '../ui.js';
import { bucketBooks, childrenOf, countsWithChildren, topGroups, UNASSIGNED } from '../lib/proposals.js';
import { groupColor } from '../lib/palette.js';
import { norm, plural } from '../lib/util.js';

const byTitle = (a, b) => norm(a.title).localeCompare(norm(b.title));

function BookList({ list }) {
  return (
    <ul class="blist">
      {[...list].sort(byTitle).map((b) => (
        <li key={b.id}>
          <button class="link-plain" onClick={() => openBook(b.id)}>
            <span>{b.title}</span>
            <span class="muted"> — {b.authors?.[0] || '—'}{b.year ? `, ${b.year}` : ''}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function ListView({ proposal, books }) {
  const buckets = useMemo(() => bucketBooks(proposal, books), [proposal, books]);
  const counts = useMemo(() => countsWithChildren(proposal, buckets), [proposal, buckets]);
  const loose = buckets.get(UNASSIGNED) || [];

  return (
    <div class="listview">
      {topGroups(proposal).map((g) => {
        const kids = childrenOf(proposal, g.id);
        const own = buckets.get(g.id) || [];
        return (
          <section key={g.id} class="lgroup" style={{ '--c': groupColor(g.ci) }}>
            <h3>
              <span aria-hidden="true">{g.emoji}</span> {g.name} <small>{plural(counts.get(g.id) || 0, 'livro', 'livros')}</small>
            </h3>
            {g.description && <p class="muted small">{g.description}</p>}
            {own.length > 0 && <BookList list={own} />}
            {kids.map((k) => (
              <div key={k.id} class="lsub">
                <h4>
                  ↳ {k.name} <small>{(buckets.get(k.id) || []).length}</small>
                </h4>
                <BookList list={buckets.get(k.id) || []} />
              </div>
            ))}
          </section>
        );
      })}
      {loose.length > 0 && (
        <section class="lgroup" style={{ '--c': 'oklch(60% 0.02 85)' }}>
          <h3>
            <span aria-hidden="true">📥</span> Sem grupo <small>{plural(loose.length, 'livro', 'livros')}</small>
          </h3>
          <BookList list={loose} />
        </section>
      )}
    </div>
  );
}

/** Texto simples da organização, para copiar e colar. */
export function proposalToText(proposal, books) {
  const buckets = bucketBooks(proposal, books);
  const lines = [`${proposal.name}`, proposal.approach, ''];
  const dump = (list, indent) => [...list].sort(byTitle).forEach((b) => lines.push(`${indent}- ${b.title}${b.authors?.[0] ? ` (${b.authors[0]})` : ''}`));
  for (const g of topGroups(proposal)) {
    const kids = childrenOf(proposal, g.id);
    lines.push(`${g.emoji} ${g.name}`);
    dump(buckets.get(g.id) || [], '  ');
    for (const k of kids) {
      lines.push(`  ↳ ${k.name}`);
      dump(buckets.get(k.id) || [], '    ');
    }
    lines.push('');
  }
  const loose = buckets.get(UNASSIGNED) || [];
  if (loose.length) {
    lines.push('Sem grupo');
    dump(loose, '  ');
  }
  return lines.join('\n');
}
