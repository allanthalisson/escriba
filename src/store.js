// Estado global (signals) + persistência em localStorage.
// Tudo que o usuário constrói (livros, propostas, escolha ativa) é salvo a cada mudança,
// então dá para fechar a aba e continuar no dia seguinte.

import { signal, computed, effect, batch } from '@preact/signals';
import { uid, debounce, norm } from './lib/util.js';
import { normalizeProposal, uniqueGroupId, nextColorIndex, bucketBooks, UNASSIGNED } from './lib/proposals.js';

const DATA_KEY = 'escriba:data:v1';
const SETTINGS_KEY = 'escriba:settings:v1';
export const STORAGE_LIMIT_CHARS = 5 * 1024 * 1024; // ~5 MB: limite típico de localStorage

export const DEFAULT_SETTINGS = {
  apiKey: '',
  baseUrl: 'https://openrouter.ai/api/v1',
  textModel: 'anthropic/claude-haiku-5.5',
  visionModel: 'anthropic/claude-haiku-5.5',
  googleKey: '',
  proposalCount: 4,
  granularity: 'medium', // coarse | medium | fine
};

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

/** Propostas que estavam sendo classificadas quando a aba foi fechada ficam "pausadas". */
const reviveProposals = (list) =>
  (Array.isArray(list) ? list : []).map((p) => {
    const n = normalizeProposal(p);
    if (n.status === 'assigning') n.status = 'paused';
    return n;
  });

const initial = readJson(DATA_KEY, {});

export const books = signal(Array.isArray(initial.books) ? initial.books : []);
export const proposals = signal(reviveProposals(initial.proposals));
export const activeProposalId = signal(initial.activeProposalId || null);
export const settings = signal({ ...DEFAULT_SETTINGS, ...readJson(SETTINGS_KEY, {}) });
export const storageError = signal(null); // 'quota' | 'error' | null
export const toasts = signal([]);

export const booksById = computed(() => new Map(books.value.map((b) => [b.id, b])));
export const activeProposal = computed(() => proposals.value.find((p) => p.id === activeProposalId.value) || null);
export const hasDemo = computed(() => books.value.some((b) => b.demo));

/* --------------------------------- Persistência --------------------------------- */

let applyingExternal = false;

function saveData() {
  try {
    localStorage.setItem(
      DATA_KEY,
      JSON.stringify({
        v: 1,
        books: books.value,
        proposals: proposals.value,
        activeProposalId: activeProposalId.value,
        savedAt: Date.now(),
      })
    );
    if (storageError.value) storageError.value = null;
  } catch (e) {
    storageError.value = e?.name === 'QuotaExceededError' || e?.code === 22 ? 'quota' : 'error';
  }
}
const saveDataSoon = debounce(saveData, 350);

effect(() => {
  // lê os signals para assinar mudanças
  books.value;
  proposals.value;
  activeProposalId.value;
  if (!applyingExternal) saveDataSoon();
});

effect(() => {
  const s = settings.value;
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* ignora */
  }
});

// Salva imediatamente ao sair/esconder a aba (não perde a última edição).
const flush = () => saveDataSoon.flush();
window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());

// Outra aba alterou os dados → recarrega sem regravar (evita ping-pong).
window.addEventListener('storage', (e) => {
  if (e.key === DATA_KEY && e.newValue) {
    try {
      const d = JSON.parse(e.newValue);
      applyingExternal = true;
      batch(() => {
        books.value = Array.isArray(d.books) ? d.books : [];
        proposals.value = reviveProposals(d.proposals);
        activeProposalId.value = d.activeProposalId || null;
      });
    } finally {
      applyingExternal = false;
    }
  } else if (e.key === SETTINGS_KEY && e.newValue) {
    settings.value = { ...DEFAULT_SETTINGS, ...JSON.parse(e.newValue) };
  }
});

export function storageUsage() {
  let chars = 0;
  for (const k of [DATA_KEY, SETTINGS_KEY]) chars += (localStorage.getItem(k) || '').length;
  return { chars, bytes: chars * 2, pct: Math.min(100, (chars / STORAGE_LIMIT_CHARS) * 100) };
}

export function updateSettings(patch) {
  settings.value = { ...settings.value, ...patch };
}

/* ------------------------------------ Toasts ------------------------------------ */

export function dismissToast(id) {
  toasts.value = toasts.value.filter((t) => t.id !== id);
}

export function toast(message, { kind = 'info', timeout = 4200, action } = {}) {
  const id = uid();
  toasts.value = [...toasts.value.slice(-3), { id, message, kind, action }];
  if (timeout) setTimeout(() => dismissToast(id), timeout);
  return id;
}

/* ------------------------------------- Rotas ------------------------------------ */

const ROUTES = ['acervo', 'adicionar', 'organizar', 'ajustes'];
function parseRoute() {
  const [name, sub = ''] = location.hash.replace(/^#\/?/, '').split('/');
  return { name: ROUTES.includes(name) ? name : 'acervo', sub };
}
export const route = signal(parseRoute());
window.addEventListener('hashchange', () => (route.value = parseRoute()));
export const go = (path) => {
  location.hash = `/${path}`;
};

/* ------------------------------------- Livros ----------------------------------- */

export function findDuplicate(data, list = books.value) {
  if (data.isbn) {
    const hit = list.find((b) => b.isbn && b.isbn === data.isbn);
    if (hit) return hit;
  }
  const t = norm(data.title);
  if (!t) return null;
  const a = norm(data.authors?.[0] || '');
  return list.find((b) => norm(b.title) === t && norm(b.authors?.[0] || '') === a) || null;
}

/** Adiciona um livro (sem duplicar). Retorna { book, duplicate }. */
export function addBook(data, { allowDuplicate = false } = {}) {
  if (!allowDuplicate) {
    const dup = findDuplicate(data);
    if (dup) return { book: dup, duplicate: true };
  }
  const book = {
    id: uid(),
    isbn: '',
    title: '',
    subtitle: '',
    authors: [],
    publisher: '',
    year: null,
    pages: null,
    language: '',
    description: '',
    subjects: [],
    covers: [],
    photo: '',
    source: 'manual',
    incomplete: false,
    addedAt: Date.now(),
    ...data,
  };
  books.value = [book, ...books.value];
  return { book, duplicate: false };
}

export function updateBook(id, patch) {
  books.value = books.value.map((b) => (b.id === id ? { ...b, ...patch } : b));
}

export function removeBooks(ids) {
  const drop = new Set(ids);
  batch(() => {
    books.value = books.value.filter((b) => !drop.has(b.id));
    proposals.value = proposals.value.map((p) => {
      const assign = { ...p.assign };
      let changed = false;
      for (const id of drop) if (id in assign) (delete assign[id], (changed = true));
      return changed ? { ...p, assign } : p;
    });
  });
}

/** Devolve um livro removido (usado no "desfazer"). */
export function restoreBook(book, assignments = {}) {
  batch(() => {
    books.value = [book, ...books.value.filter((b) => b.id !== book.id)];
    proposals.value = proposals.value.map((p) => (assignments[p.id] ? { ...p, assign: { ...p.assign, [book.id]: assignments[p.id] } } : p));
  });
}

export function assignmentsOf(bookId) {
  const out = {};
  for (const p of proposals.value) if (p.assign[bookId]) out[p.id] = p.assign[bookId];
  return out;
}

/* ----------------------------------- Propostas ---------------------------------- */

export function addProposals(list, { activate = false } = {}) {
  const normalized = list.map((p) => normalizeProposal(p));
  batch(() => {
    proposals.value = [...proposals.value, ...normalized];
    if (activate && normalized[0]) activeProposalId.value = normalized[0].id;
  });
  return normalized;
}

export function patchProposal(id, patch) {
  proposals.value = proposals.value.map((p) => (p.id === id ? { ...p, ...(typeof patch === 'function' ? patch(p) : patch) } : p));
}

export function deleteProposal(id) {
  batch(() => {
    proposals.value = proposals.value.filter((p) => p.id !== id);
    if (activeProposalId.value === id) activeProposalId.value = null;
  });
}

export function duplicateProposal(id) {
  const p = proposals.value.find((x) => x.id === id);
  if (!p) return null;
  const copy = normalizeProposal({ ...JSON.parse(JSON.stringify(p)), id: uid(), name: `${p.name} (cópia)`, origin: 'manual', createdAt: Date.now(), status: 'ready', progress: 0 });
  proposals.value = [...proposals.value, copy];
  return copy;
}

/** Move livros (um ou vários) para um grupo (ou null = sem grupo) numa proposta. */
export function assignBooks(proposalId, bookIds, groupId) {
  patchProposal(proposalId, (p) => {
    const assign = { ...p.assign };
    for (const id of bookIds) {
      if (groupId) assign[id] = groupId;
      else delete assign[id];
    }
    return { assign };
  });
}

/**
 * Move um livro para `groupId` (null = sem grupo) e o posiciona ao lado de `targetId`
 * (antes ou depois). Sem `targetId`, vai para o fim da prateleira. Serve também para reordenar
 * dentro do mesmo grupo.
 */
export function moveBook(proposalId, bookId, groupId, targetId = null, side = 'before') {
  patchProposal(proposalId, (p) => {
    const valid = groupId && p.groups.some((g) => g.id === groupId) ? groupId : null;
    const assign = { ...p.assign };
    if (valid) assign[bookId] = valid;
    else delete assign[bookId];
    const key = valid || UNASSIGNED;
    const bucket = bucketBooks({ ...p, assign }, books.value).get(key) || [];
    const ids = bucket.map((b) => b.id).filter((id) => id !== bookId);
    const at = targetId ? ids.indexOf(targetId) : -1;
    if (at < 0) ids.push(bookId);
    else ids.splice(side === 'after' ? at + 1 : at, 0, bookId);
    return { assign, order: { ...(p.order || {}), [key]: ids } };
  });
}

export function addGroup(proposalId, { name = 'Novo grupo', emoji = '📚', parent = null } = {}) {
  let created = null;
  patchProposal(proposalId, (p) => {
    const id = uniqueGroupId(p);
    const par = parent ? p.groups.find((g) => g.id === parent) : null;
    created = { id, name, emoji, description: '', parent: par && !par.parent ? par.id : null, ci: par && !par.parent ? par.ci : nextColorIndex(p) };
    return { groups: [...p.groups, created] };
  });
  return created;
}

export function updateGroup(proposalId, groupId, patch) {
  patchProposal(proposalId, (p) => ({
    groups: p.groups.map((g) => {
      if (g.id !== groupId) return g;
      const ng = { ...g, ...patch };
      return ng;
    }).map((g, _, all) => {
      // subgrupos acompanham a cor do pai
      if (g.parent) return { ...g, ci: all.find((x) => x.id === g.parent)?.ci ?? g.ci };
      return g;
    }),
  }));
}

/** Remove o grupo; livros (e subgrupos) vão para `moveTo` (ou ficam sem grupo). */
export function deleteGroup(proposalId, groupId, moveTo = null) {
  patchProposal(proposalId, (p) => {
    const removed = new Set([groupId]);
    const target = moveTo && moveTo !== groupId ? moveTo : null;
    // subgrupos sobem para o nível principal
    const groups = p.groups
      .filter((g) => g.id !== groupId)
      .map((g) => (g.parent === groupId ? { ...g, parent: null } : g));
    const assign = {};
    for (const [bid, gid] of Object.entries(p.assign)) {
      if (removed.has(gid)) {
        if (target) assign[bid] = target;
      } else assign[bid] = gid;
    }
    return { groups, assign };
  });
}

/* --------------------------------- Backup / Restore ------------------------------ */

export function exportData() {
  return JSON.stringify(
    { app: 'escriba', v: 1, exportedAt: new Date().toISOString(), books: books.value, proposals: proposals.value, activeProposalId: activeProposalId.value },
    null,
    1
  );
}

/** Importa um backup. mode: 'merge' (soma, sem duplicar) ou 'replace'. */
export function importData(text, mode = 'merge') {
  const data = JSON.parse(text);
  if (data?.app !== 'escriba' || !Array.isArray(data.books)) throw new Error('Arquivo não é um backup do Escriba.');
  const incomingProposals = reviveProposals(data.proposals);
  if (mode === 'replace') {
    batch(() => {
      books.value = data.books;
      proposals.value = incomingProposals;
      activeProposalId.value = data.activeProposalId || incomingProposals[0]?.id || null;
    });
    return { books: data.books.length, proposals: incomingProposals.length };
  }
  const current = [...books.value];
  const idMap = new Map();
  const added = [];
  const usedIds = new Set(current.map((b) => b.id));
  for (const b of data.books) {
    const dup = findDuplicate(b, [...current, ...added]);
    if (dup) idMap.set(b.id, dup.id);
    else {
      const id = usedIds.has(b.id) ? uid() : b.id;
      usedIds.add(id);
      idMap.set(b.id, id);
      added.push({ ...b, id });
    }
  }
  // não duplica propostas que já existem (mesmo nome e mesma estrutura de grupos) — ex.: importar o próprio backup
  const sig = (p) => `${p.name}|${p.groups.map((g) => `${g.id}:${g.name}:${g.parent || ''}`).join(',')}`;
  const existingSigs = new Set(proposals.value.map(sig));
  const usedPids = new Set(proposals.value.map((p) => p.id));
  const newProposals = incomingProposals.filter((p) => !existingSigs.has(sig(p))).map((p) => {
    const assign = {};
    for (const [bid, gid] of Object.entries(p.assign)) if (idMap.has(bid)) assign[idMap.get(bid)] = gid;
    const order = {};
    for (const [gid, list] of Object.entries(p.order || {})) order[gid] = list.filter((id) => idMap.has(id)).map((id) => idMap.get(id));
    return { ...p, id: usedPids.has(p.id) ? uid() : p.id, assign, order };
  });
  batch(() => {
    books.value = [...added, ...books.value];
    proposals.value = [...proposals.value, ...newProposals];
    if (!activeProposalId.value) activeProposalId.value = newProposals[0]?.id || null;
  });
  return { books: added.length, proposals: newProposals.length };
}

export function clearAll() {
  batch(() => {
    books.value = [];
    proposals.value = [];
    activeProposalId.value = null;
  });
}

export function removeDemo() {
  const demoIds = books.value.filter((b) => b.demo).map((b) => b.id);
  batch(() => {
    removeBooks(demoIds);
    const remaining = proposals.value.filter((p) => !p.demo);
    proposals.value = remaining;
    if (!remaining.some((p) => p.id === activeProposalId.value)) activeProposalId.value = remaining[0]?.id || null;
  });
}
