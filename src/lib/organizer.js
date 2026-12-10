// Orquestra os "jobs" de IA e atualiza o estado conforme o resultado chega.
// A UI só observa `job` e as propostas (que ganham grupos/atribuições aos poucos).

import { signal } from '@preact/signals';
import { books, proposals, settings, addProposals, patchProposal } from '../store.js';
import { proposeTaxonomies, classifyBooks, reviseTaxonomy } from './ai.js';
import { bucketBooks, unassignedBooks } from './proposals.js';

/** { kind: 'propose' | 'classify' | 'refine', label, done?, total?, error? } | null */
export const job = signal(null);

let controller = null;

export function cancelJob() {
  controller?.abort();
}

const findProposal = (id) => proposals.value.find((p) => p.id === id);

function begin(kind, label) {
  controller = new AbortController();
  job.value = { kind, label, done: null, total: null };
  return controller.signal;
}

function finish(error) {
  job.value = error ? { ...(job.value || {}), kind: 'error', error } : null;
  controller = null;
}

export const clearJobError = () => {
  if (job.value?.kind === 'error') job.value = null;
};

const messageOf = (e) => (e.name === 'AbortError' ? null : e.message || 'Algo deu errado.');

/** Classifica os livros que ainda não têm grupo nas propostas indicadas. */
async function classify(ids, { hints = {}, signal }) {
  const targets = ids.map(findProposal).filter(Boolean);
  const all = books.value;
  const need = all.filter((b) => targets.some((p) => unassignedBooks(findProposal(p.id), [b]).length));
  for (const p of targets) patchProposal(p.id, { status: 'assigning', error: '', progress: 1 - unassignedBooks(p, all).length / Math.max(1, all.length) });
  job.value = { kind: 'classify', label: 'Classificando os livros…', done: 0, total: need.length };

  try {
    const { assigned, errors } = await classifyBooks({
      books: need,
      proposals: targets.map((p) => findProposal(p.id)),
      hints,
      signal,
      onProgress: ({ done, total, partial }) => {
        job.value = { kind: 'classify', label: 'Classificando os livros…', done, total };
        for (const p of targets) {
          patchProposal(p.id, (cur) => {
            const assign = { ...cur.assign, ...(partial[p.id] || {}) };
            const left = unassignedBooks({ ...cur, assign }, books.value).length;
            return { assign, progress: 1 - left / Math.max(1, books.value.length) };
          });
        }
      },
    });
    for (const p of targets) patchProposal(p.id, { status: 'ready', progress: 1, error: errors.length && !assigned ? errors[0] : '' });
    if (errors.length && !assigned) throw new Error(errors[0]);
    return { assigned, errors };
  } catch (e) {
    for (const p of targets) patchProposal(p.id, { status: e.name === 'AbortError' ? 'paused' : 'error', error: e.name === 'AbortError' ? '' : e.message });
    throw e;
  }
}

/** Cria N propostas novas e já classifica todos os livros nelas. */
export async function generateProposals({ count, granularity, guidance }) {
  const signal = begin('propose', 'Desenhando propostas de organização…');
  try {
    const raw = await proposeTaxonomies({
      books: books.value,
      count,
      granularity,
      guidance,
      existing: proposals.value.filter((p) => !p.demo),
      signal,
    });
    const added = addProposals(raw.map((r) => ({ ...r, origin: 'ai', status: 'assigning', progress: 0 })));
    await classify(added.map((p) => p.id), { signal });
    finish();
    return added.map((p) => p.id);
  } catch (e) {
    finish(messageOf(e));
    return [];
  }
}

/** Classifica livros pendentes (novos, ou de uma proposta interrompida). */
export async function classifyPending(ids) {
  const targets = (ids || proposals.value.map((p) => p.id)).filter((id) => {
    const p = findProposal(id);
    return p && !p.demo && unassignedBooks(p, books.value).length;
  });
  if (!targets.length) return;
  const signal = begin('classify', 'Classificando os livros…');
  try {
    await classify(targets, { signal });
    finish();
  } catch (e) {
    finish(messageOf(e));
  }
}

/** Cria uma variação de `proposalId` seguindo uma instrução em linguagem natural. */
export async function refineProposal(proposalId, instruction) {
  const base = findProposal(proposalId);
  if (!base) return null;
  const signal = begin('refine', 'Refinando a proposta…');
  try {
    const buckets = bucketBooks(base, books.value);
    const rev = await reviseTaxonomy({ proposal: base, buckets, instruction, signal });
    const oldById = new Map(base.groups.map((g) => [g.id, g]));
    const newIds = new Set(rev.groups.map((g) => g.id));
    const changed = new Set(rev.changed);
    // grupo antigo que virou "pai" de subgrupos precisa redistribuir seus livros
    for (const g of rev.groups) if (g.parent && oldById.has(g.parent) && !oldById.get(g.parent).parent) changed.add(g.parent);
    for (const g of rev.groups) {
      const old = oldById.get(g.id);
      if (!old) changed.add(g.id);
      else if (norm2(old.name) !== norm2(g.name)) changed.add(g.id);
    }
    const assign = {};
    const hint = {};
    for (const b of books.value) {
      const gid = base.assign[b.id];
      if (gid && newIds.has(gid) && !changed.has(gid)) assign[b.id] = gid;
      else if (gid && oldById.has(gid)) hint[b.id] = oldById.get(gid).name;
    }
    const groups = rev.groups.map((g) => ({ ...g, ci: oldById.get(g.id)?.ci ?? null }));
    const [created] = addProposals(
      [{ name: rev.name || `${base.name} (refinada)`, approach: rev.approach, bestFor: rev.bestFor, groups, assign, origin: 'refined', baseOn: base.id, status: 'assigning', progress: 0 }],
      { activate: false }
    );
    await classify([created.id], { hints: { [created.id]: hint }, signal });
    finish();
    return created.id;
  } catch (e) {
    finish(messageOf(e));
    return null;
  }
}

const norm2 = (s) => String(s).trim().toLowerCase();

export const isBusy = () => job.value && job.value.kind !== 'error';
export const apiReady = () => Boolean(settings.value.apiKey);
