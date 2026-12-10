// Funções puras sobre "propostas de organização".
//
// Proposta = {
//   id, name, approach, bestFor, createdAt, origin: 'ai' | 'refined' | 'demo' | 'manual',
//   status: 'ready' | 'assigning' | 'paused' | 'error', progress: 0..1, error?: string,
//   groups: [{ id, name, emoji, description, parent: null | groupId, ci }],   // no máximo 2 níveis
//   assign: { [bookId]: groupId },
//   order?: { [groupId | UNASSIGNED]: [bookId, ...] }   // ordem manual dos livros na prateleira
// }

import { uid, norm } from './util.js';
import { EMOJIS } from './palette.js';

export const UNASSIGNED = '__none__';
const FLAG = /[\u{1F1E6}-\u{1F1FF}]/u;

/** Garante que a estrutura vinda da IA/arquivo está sã (ids únicos, no máx. 2 níveis, cores). */
export function normalizeGroups(rawGroups = []) {
  const seen = new Set();
  const groups = [];
  for (const g of rawGroups) {
    const name = String(g?.name ?? '').trim();
    if (!name) continue;
    let id = String(g?.id ?? '').trim() || `g${groups.length + 1}`;
    while (seen.has(id)) id += '_';
    seen.add(id);
    // bandeiras (🇧🇷) viram letras ("BR") no Windows: troca por outro emoji
    const rawEmoji = String(g?.emoji ?? '').trim();
    const emoji = rawEmoji && !FLAG.test(rawEmoji) ? rawEmoji.slice(0, 8) : EMOJIS[groups.length % EMOJIS.length];
    groups.push({
      id,
      name: name.slice(0, 60),
      emoji,
      description: String(g?.description ?? '').trim().slice(0, 200),
      parent: g?.parent ? String(g.parent) : null,
      ci: Number.isInteger(g?.ci) ? g.ci : null,
    });
  }
  const byId = new Map(groups.map((g) => [g.id, g]));
  for (const g of groups) {
    const p = g.parent && byId.get(g.parent);
    if (!p || p.id === g.id || p.parent) g.parent = null; // pai inexistente ou 3º nível → vira principal
  }
  // cor: cada grupo principal ganha uma; subgrupos herdam do pai
  let next = 0;
  for (const g of groups) {
    if (!g.parent) g.ci = g.ci ?? next;
    if (!g.parent) next = Math.max(next, g.ci + 1);
  }
  for (const g of groups) if (g.parent) g.ci = byId.get(g.parent).ci;
  return groups;
}

/** Ordem manual: { grupo: [ids] } só com strings. */
function cleanOrder(raw) {
  const out = {};
  if (raw && typeof raw === 'object') {
    for (const [gid, list] of Object.entries(raw)) {
      if (Array.isArray(list)) out[gid] = list.filter((x) => typeof x === 'string');
    }
  }
  return out;
}

export function normalizeProposal(raw, extra = {}) {
  const groups = normalizeGroups(raw.groups);
  return {
    id: raw.id || uid(),
    name: String(raw.name || 'Proposta').trim().slice(0, 80),
    approach: String(raw.approach || '').trim(),
    bestFor: String(raw.bestFor ?? raw.best_for ?? '').trim(),
    createdAt: raw.createdAt || Date.now(),
    origin: raw.origin || 'ai',
    status: raw.status || 'ready',
    progress: raw.progress ?? 0,
    error: raw.error || '',
    groups,
    assign: raw.assign && typeof raw.assign === 'object' ? { ...raw.assign } : {},
    order: cleanOrder(raw.order),
    demo: !!raw.demo,
    baseOn: raw.baseOn || null,
    ...extra,
  };
}

export function childrenOf(proposal, groupId) {
  return proposal.groups.filter((g) => g.parent === groupId);
}

export const topGroups = (proposal) => proposal.groups.filter((g) => !g.parent);

/**
 * Agrupa os livros por grupo. Livros sem grupo válido caem em UNASSIGNED.
 * Dentro de cada grupo vale a ordem manual (proposal.order); livros fora dela vêm depois,
 * na ordem do acervo.
 */
export function bucketBooks(proposal, books) {
  const valid = new Set(proposal.groups.map((g) => g.id));
  const map = new Map([[UNASSIGNED, []]]);
  for (const g of proposal.groups) map.set(g.id, []);
  for (const b of books) {
    const gid = proposal.assign[b.id];
    map.get(valid.has(gid) ? gid : UNASSIGNED).push(b);
  }
  const order = proposal.order;
  if (order) {
    for (const [gid, list] of map) {
      const ord = order[gid];
      if (!ord?.length || list.length < 2) continue;
      const pos = new Map(ord.map((id, i) => [id, i]));
      const known = list.filter((b) => pos.has(b.id)).sort((a, b) => pos.get(a.id) - pos.get(b.id));
      const rest = list.filter((b) => !pos.has(b.id));
      map.set(gid, [...known, ...rest]);
    }
  }
  return map;
}

/** Contagem por grupo, somando os subgrupos nos grupos principais. */
export function countsWithChildren(proposal, buckets) {
  const out = new Map();
  for (const g of proposal.groups) {
    let n = buckets.get(g.id)?.length || 0;
    if (!g.parent) for (const c of childrenOf(proposal, g.id)) n += buckets.get(c.id)?.length || 0;
    out.set(g.id, n);
  }
  out.set(UNASSIGNED, buckets.get(UNASSIGNED)?.length || 0);
  return out;
}

export function groupPath(proposal, groupId) {
  const g = proposal.groups.find((x) => x.id === groupId);
  if (!g) return { top: '', sub: '' };
  if (g.parent) {
    const p = proposal.groups.find((x) => x.id === g.parent);
    return { top: p?.name || '', sub: g.name };
  }
  return { top: g.name, sub: '' };
}

export function unassignedBooks(proposal, books) {
  const valid = new Set(proposal.groups.map((g) => g.id));
  return books.filter((b) => !valid.has(proposal.assign[b.id]));
}

export function nextColorIndex(proposal) {
  return proposal.groups.reduce((m, g) => Math.max(m, g.ci ?? 0), -1) + 1;
}

export function uniqueGroupId(proposal) {
  let n = proposal.groups.length + 1;
  const ids = new Set(proposal.groups.map((g) => g.id));
  while (ids.has(`g${n}`)) n++;
  return `g${n}`;
}

const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function proposalToCsv(proposal, books) {
  const header = ['Grupo', 'Subgrupo', 'Título', 'Subtítulo', 'Autores', 'Editora', 'Ano', 'ISBN'];
  const rows = [header];
  const order = new Map();
  proposal.groups.forEach((g, i) => order.set(g.id, i));
  const sorted = [...books].sort((a, b) => {
    const oa = order.get(proposal.assign[a.id]) ?? 999;
    const ob = order.get(proposal.assign[b.id]) ?? 999;
    return oa - ob || norm(a.title).localeCompare(norm(b.title));
  });
  for (const b of sorted) {
    const { top, sub } = groupPath(proposal, proposal.assign[b.id]);
    rows.push([top || 'Sem grupo', sub, b.title, b.subtitle, (b.authors || []).join(' / '), b.publisher, b.year || '', b.isbn]);
  }
  return '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n');
}
