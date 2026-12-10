import { useMemo, useRef } from 'preact/hooks';
import { useWidth } from '../lib/hooks.js';
import { squarify } from '../lib/treemap.js';
import { bucketBooks, childrenOf, UNASSIGNED } from '../lib/proposals.js';
import { groupColor, groupFg } from '../lib/palette.js';
import { plural } from '../lib/util.js';

/** Mapa de blocos: a área de cada grupo é proporcional à quantidade de livros. */
export function TreemapView({ proposal, books, onFocus }) {
  const ref = useRef(null);
  const width = useWidth(ref);
  const buckets = useMemo(() => bucketBooks(proposal, books), [proposal, books]);

  const W = 100;
  const H = width && width < 640 ? 120 : 58;

  const rects = useMemo(() => {
    const items = [];
    for (const g of proposal.groups) {
      const kids = childrenOf(proposal, g.id);
      const own = buckets.get(g.id) || [];
      if (!own.length) continue;
      const parent = g.parent && proposal.groups.find((x) => x.id === g.parent);
      const sibIdx = parent ? childrenOf(proposal, parent.id).findIndex((k) => k.id === g.id) : 0;
      items.push({
        id: g.id,
        value: own.length,
        name: kids.length ? `${g.name} (geral)` : g.name,
        emoji: g.emoji,
        ci: g.ci,
        sib: sibIdx,
        parentName: parent?.name,
        titles: own.slice(0, 4).map((b) => b.title),
      });
    }
    const loose = buckets.get(UNASSIGNED) || [];
    if (loose.length) items.push({ id: UNASSIGNED, value: loose.length, name: 'Sem grupo', emoji: '📥', ci: -1, sib: 0, titles: loose.slice(0, 3).map((b) => b.title) });
    return squarify(items, W, H);
  }, [proposal, buckets, H]);

  return (
    <div class="treemap" ref={ref} style={{ aspectRatio: `${W} / ${H}` }}>
      {rects.map((r, i) => {
        const big = r.w > 18 && r.h > 18;
        const medium = r.w > 11 && r.h > 10;
        const shade = r.ci < 0 ? 'oklch(62% 0.02 85)' : r.sib ? `color-mix(in oklch, ${groupColor(r.ci)} ${100 - r.sib * 14}%, white)` : groupColor(r.ci);
        return (
          <button
            key={r.id}
            class="tm-block"
            style={{
              left: `${(r.x / W) * 100}%`,
              top: `${(r.y / H) * 100}%`,
              width: `${(r.w / W) * 100}%`,
              height: `${(r.h / H) * 100}%`,
              '--bg': shade,
              '--fg': r.ci < 0 ? 'white' : groupFg(r.ci),
              '--i': Math.min(i, 20),
            }}
            onClick={() => onFocus(r.id)}
            title={`${r.name} — ${plural(r.value, 'livro', 'livros')}`}
          >
            {medium && (
              <>
                <span class="tm-name">
                  <span aria-hidden="true">{r.emoji}</span> {r.name}
                </span>
                <span class="tm-count">{r.value}</span>
                {big && (
                  <ul class="tm-titles">
                    {r.titles.map((t, k) => (
                      <li key={k}>{t}</li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
