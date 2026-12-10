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
    const left = Math.max(0, need.length - assigned);
    for (const p of targets) {
      const todo = unassignedBooks(findProposal(p.id), books.value).length;
      patchProposal(p.id, { status: 'ready', progress: 1 - todo / Math.max(1, books.value.length), error: errors.length && !assigned ? errors[0] : '' });
    }
    if (errors.length && !assigned) throw new Error(errors[0]);
    return { assigned, errors, left };
  } catch (e) {
    for (const p of targets) patchProposal(p.id, { status: e.name === 'AbortError' ? 'paused' : 'error', error: e.name === 'AbortError' ? '' : e.message });
    throw e;
  }
}

/** Aviso quando a classificação terminou mas sobraram livros sem grupo (o que já foi feito fica salvo). */
const leftoverNote = ({ left, errors }) =>
  left > 0
    ? `${left} ${left === 1 ? 'livro ficou' : 'livros ficaram'} sem grupo${errors[0] ? ` (${errors[0]})` : ''}. O resto já está salvo. Feche este aviso e use “Classificar agora” para continuar de onde parou.`
    : undefined;

const FATAL = new Set([401, 402, 403, 404]);
const isFatal = (e) => e.name === 'AbortError' || FATAL.has(e.status) || e.code === 'nokey' || e.code === 'nomodel' || e.code === 'credits';

/**
 * Cria N propostas novas e já classifica todos os livros nelas.
 * Uma proposta por requisição (respostas pequenas): em acervos grandes, pedir tudo de uma vez
 * estoura limite de tokens/créditos. Cada proposta é guardada assim que chega; se uma falhar,
 * as anteriores continuam valendo.
 */
export async function generateProposals({ count, granularity, guidance }) {
  const signal = begin('propose', 'Desenhando propostas de organização…');
  const created = [];
  let designError = '';
  try {
    for (let i = 0; i < count; i++) {
      job.value = { kind: 'propose', label: `Desenhando a proposta ${i + 1} de ${count}…`, done: i, total: count };
      let raw = null;
      for (let attempt = 0; attempt < 2 && !raw; attempt++) {
        try {
          // `existing` inclui as que acabaram de ser criadas, para a próxima trazer um critério novo
          [raw] = await proposeTaxonomies({ books: books.value, count: 1, granularity, guidance, existing: proposals.value.filter((p) => !p.demo), signal });
        } catch (e) {
          if (isFatal(e)) throw e;
          if (attempt === 1 || !['parse', 'empty'].includes(e.code)) {
            designError = e.message;
            break;
          }
        }
      }
      if (!raw) break;
      const [p] = addProposals([{ ...raw, origin: 'ai', status: 'assigning', progress: 0 }]);
      created.push(p);
    }
    if (!created.length) throw new Error(designError || 'A IA não devolveu nenhuma proposta. Tente de novo.');
    const res = await classify(created.map((p) => p.id), { signal });
    finish(
      [designError ? `Criei ${created.length} de ${count} propostas. O que faltou: ${designError}` : '', leftoverNote(res) || '']
        .filter(Boolean)
        .join(' ') || undefined
    );
    return created.map((p) => p.id);
  } catch (e) {
    finish(messageOf(e));
    return created.map((p) => p.id);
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
    finish(leftoverNote(await classify(targets, { signal })));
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
    finish(leftoverNote(await classify([created.id], { hints: { [created.id]: hint }, signal })));
    return created.id;
  } catch (e) {
    finish(messageOf(e));
    return null;
  }
}

const norm2 = (s) => String(s).trim().toLowerCase();

export const isBusy = () => job.value && job.value.kind !== 'error';
export const apiReady = () => Boolean(settings.value.apiKey);
