// Prompts e pipelines de IA (via OpenRouter):
//  1) identifyCovers     – foto de capa/lombada/estante → lista de livros (modelo com visão)
//  2) proposeTaxonomies  – acervo → N propostas de organização DIFERENTES (só a estrutura de grupos)
//  3) classifyBooks      – coloca cada livro em um grupo de CADA proposta (em lotes)
//  4) reviseTaxonomy     – refina uma proposta existente seguindo uma instrução

import { chat, parseJsonLoose, visionMessage, AIError } from './openrouter.js';
import { settings } from '../store.js';
import { truncate, chunk, pool, norm } from './util.js';
import { toIsbn13 } from './isbn.js';

const SYSTEM =
  'Você é um bibliotecário-consultor especialista em organização de acervos pessoais: catalogação (CDD/CDU), curadoria por tema e uso, e design de estantes. ' +
  'Responda SEMPRE em português do Brasil e SOMENTE com um objeto JSON válido (sem markdown, sem comentários, sem texto fora do JSON).';

const FATAL = new Set([401, 402, 403, 404]);

/* ------------------------------ 1) Foto da capa ------------------------------ */

export async function identifyCovers(imageDataUrl, { signal } = {}) {
  const prompt = `Esta é uma foto de um ou mais livros (capa, lombada, pilha ou estante). Identifique cada livro que você consegue ler.

Regras:
- Transcreva título e autor como estão impressos. Só complete ou corrija com seu conhecimento se tiver CERTEZA de qual livro é.
- Se houver vários livros, liste todos (da esquerda para a direita, de cima para baixo).
- Se algo estiver ilegível, NÃO invente: omita o livro ou use confiança baixa.
- "isbn" só se estiver impresso e legível na foto; caso contrário "".
- "confidence" vai de 0 a 1.

Responda neste formato:
{"books":[{"title":"","subtitle":"","authors":[""],"publisher":"","isbn":"","language":"pt","confidence":0.9}],"notes":"observação curta, ex.: foto tremida"}`;

  const { text } = await chat({
    model: settings.value.visionModel,
    messages: [{ role: 'system', content: SYSTEM }, visionMessage(prompt, [imageDataUrl])],
    temperature: 0.1,
    maxTokens: 2000,
    signal,
  });
  const data = parseJsonLoose(text);
  const list = Array.isArray(data.books) ? data.books : Array.isArray(data) ? data : [];
  const books = list
    .map((b) => ({
      title: String(b.title || '').trim(),
      subtitle: String(b.subtitle || '').trim(),
      authors: (Array.isArray(b.authors) ? b.authors : [b.author || b.authors]).filter(Boolean).map((a) => String(a).trim()),
      publisher: String(b.publisher || '').trim(),
      isbn: toIsbn13(b.isbn || '') || '',
      language: String(b.language || '').trim().toLowerCase().slice(0, 5),
      confidence: Math.max(0, Math.min(1, Number(b.confidence ?? 0.5) || 0.5)),
    }))
    .filter((b) => b.title);
  return { books, notes: String(data.notes || '') };
}

/* ------------------------- Representação compacta do acervo ------------------------- */

export function bookLine(b, i, { desc = false, hint = '' } = {}) {
  const title = b.title + (b.subtitle ? `: ${b.subtitle}` : '');
  const authors = (b.authors || []).slice(0, 2).join(' & ');
  const subj = (b.subjects || []).slice(0, 3).join('; ');
  let line = `${i} | ${truncate(title, 90)} | ${truncate(authors, 50)} | ${b.year || ''} | ${truncate(subj, 60)}`;
  if (desc && b.description) line += ` | ${truncate(b.description, 140)}`;
  if (hint) line += ` | grupo atual: ${hint}`;
  return line;
}

const GRANULARITY = {
  coarse: { min: 4, max: 8, sub: 'NÃO use subgrupos' },
  medium: { min: 6, max: 14, sub: 'use subgrupos apenas quando um grupo ficaria grande demais (mais de ~25 livros)' },
  fine: { min: 10, max: 20, sub: 'use subgrupos onde fizer sentido para refinar (até ~35 grupos no total)' },
};

export function granularityFor(n, granularity = 'medium') {
  const g = GRANULARITY[granularity] || GRANULARITY.medium;
  const max = Math.max(3, Math.min(g.max, Math.round(n / 3)));
  const min = Math.max(2, Math.min(g.min, max - 1));
  return { min, max, sub: n < 40 ? 'NÃO use subgrupos (acervo pequeno)' : g.sub };
}

/* ------------------------------ 2) Propostas (estrutura) ------------------------------ */

function cleanTaxonomy(raw) {
  const groups = (Array.isArray(raw?.groups) ? raw.groups : [])
    .map((g, i) => ({
      id: String(g.id ?? `g${i + 1}`).trim(),
      name: String(g.name ?? g.nome ?? '').trim(),
      emoji: String(g.emoji ?? '').trim(),
      description: String(g.description ?? g.descricao ?? '').trim(),
      parent: g.parent ? String(g.parent).trim() : null,
    }))
    .filter((g) => g.name);
  return {
    name: String(raw?.name ?? 'Proposta').trim(),
    approach: String(raw?.approach ?? raw?.criterio ?? '').trim(),
    bestFor: String(raw?.best_for ?? raw?.bestFor ?? '').trim(),
    groups,
  };
}

/** Linha curta (título | autor | ano | 2 assuntos) para desenhar a estrutura sem estourar o contexto. */
function compactLine(b, i) {
  const title = truncate(b.title + (b.subtitle ? `: ${b.subtitle}` : ''), 70);
  const author = truncate((b.authors || [])[0] || '', 32);
  const subj = truncate((b.subjects || []).slice(0, 2).join('; '), 40);
  return `${i} | ${title} | ${author} | ${b.year || ''} | ${subj}`;
}

/**
 * Desenha `count` propostas (só a estrutura de grupos). Acervo grande → manda uma amostra distribuída;
 * se o modelo reclamar do tamanho do pedido, a amostra encolhe sozinha e tenta de novo.
 */
export async function proposeTaxonomies(args) {
  let cap = 220;
  for (;;) {
    try {
      return await proposeOnce({ ...args, cap });
    } catch (e) {
      if (e.code === 'toolarge' && cap > 60) {
        cap = Math.floor(cap / 2);
        continue;
      }
      throw e;
    }
  }
}

async function proposeOnce({ books, count = 4, granularity = 'medium', guidance = '', existing = [], signal, cap }) {
  const n = books.length;
  // acervos grandes: usa uma amostra bem distribuída para desenhar a estrutura
  const MAX_SAMPLE = cap;
  const step = n > MAX_SAMPLE ? n / MAX_SAMPLE : 1;
  const sample = [];
  for (let i = 0; i < n; i += step) sample.push(books[Math.floor(i)]);
  const lines = sample.map((b, i) => compactLine(b, i + 1)).join('\n');
  const g = granularityFor(n, granularity);
  const many = count > 1;

  const existingTxt = existing.length
    ? `\nPropostas que o usuário JÁ TEM (não repita o critério delas, traga ideias novas):\n${existing.map((p) => `- "${p.name}": ${p.approach}`).join('\n')}\n`
    : '';
  const guidanceTxt = guidance.trim() ? `\nInstruções do dono do acervo (PRIORIDADE ALTA, siga à risca): ${guidance.trim()}\n` : '';

  const prompt = `Acervo pessoal com ${n} livros${n > MAX_SAMPLE ? ` (amostra de ${sample.length})` : ''}. Formato: nº | título | autor(es) | ano | assuntos
${lines}
${guidanceTxt}${existingTxt}
TAREFA: crie ${count} ${many ? 'PROPOSTAS' : 'PROPOSTA'} DE ORGANIZAÇÃO ${many ? 'realmente diferentes entre si para este acervo — cada uma com um critério distinto, não variações cosméticas da mesma ideia' : 'para este acervo, com um critério claramente diferente do de qualquer proposta que o usuário já tenha'}. Alguns critérios possíveis (adapte ao acervo; não precisa usar todos):
- por gênero/tema, como numa livraria;
- por área do conhecimento, no estilo de biblioteca (CDD);
- por uso/intenção do leitor (ler agora, estudar, consultar, trabalho, presentear, reler…);
- por estante física (formato, séries, autores com muitas obras);
- por época, região ou idioma;
- outro critério criativo que faça sentido para ESTE acervo.

REGRAS:
- Cada proposta com ${g.min} a ${g.max} grupos principais; ${g.sub}.
- Máximo de 2 níveis: grupo principal e (se permitido) subgrupo, usando "parent" com o id do grupo principal. Os livros são atribuídos ao grupo mais específico.
- Cada grupo: nome curto (até 4 palavras), 1 emoji (NUNCA emoji de bandeira; eles não aparecem em todos os sistemas), descrição de uma linha dizendo o que entra nele.
- Os grupos devem acomodar TODOS os livros, em proporção razoável (evite um grupo com quase tudo, e evite grupos com 1 só livro). Só crie "Outros/Diversos" se for realmente necessário.
- Baseie os grupos no conteúdo REAL do acervo; não crie categorias que ficariam vazias.
- ids únicos dentro de cada proposta: "g1", "g2", …

Responda em JSON compacto${many ? '' : ' (uma única proposta dentro de "proposals")'}:
{"proposals":[{"name":"nome curto da proposta","approach":"critério em 1-2 frases","best_for":"quando essa organização funciona melhor (1 frase)","groups":[{"id":"g1","name":"…","emoji":"📚","description":"…","parent":null}]}]}`;

  const { text } = await chat({
    model: settings.value.textModel,
    messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: prompt }],
    temperature: 0.85,
    // pouco por vez: respostas enormes estouram créditos/limite do modelo e vêm cortadas
    maxTokens: Math.min(12000, 3000 + count * 1800),
    signal,
  });
  const data = parseJsonLoose(text);
  const list = (Array.isArray(data.proposals) ? data.proposals : []).map(cleanTaxonomy).filter((p) => p.groups.length >= 2);
  if (!list.length) throw new AIError('A IA não devolveu nenhuma proposta utilizável. Tente de novo ou troque o modelo.', { code: 'empty' });
  return list;
}

/* ------------------------------ 3) Classificação em lotes ------------------------------ */

const LETTERS = 'ABCDEFGH';

function schemeText(p, letter) {
  const lines = [`[${letter}] ${p.name} — ${p.approach}`];
  const tops = p.groups.filter((g) => !g.parent);
  for (const t of tops) {
    lines.push(`  ${t.id} ${t.emoji} ${t.name}: ${truncate(t.description, 90)}`);
    for (const c of p.groups.filter((g) => g.parent === t.id)) lines.push(`    ${c.id} ↳ ${c.name}: ${truncate(c.description, 80)}`);
  }
  return lines.join('\n');
}

/** Interpreta o que o modelo escreveu como grupo ("g3", "g3 Ficção", nome do grupo…). */
function resolveGroup(p, value, byName) {
  if (value == null) return null;
  const v = String(value).trim();
  if (p.groups.some((g) => g.id === v)) return v;
  const first = v.split(/[\s:|—-]/)[0];
  if (p.groups.some((g) => g.id === first)) return first;
  return byName.get(norm(v)) || null;
}

/**
 * Classifica `books` em cada proposta de `proposals`.
 * Chama onProgress({ done, total, partial }) a cada lote, onde partial = { [proposalId]: { [bookId]: groupId } }.
 * hints: { [proposalId]: { [bookId]: "nome do grupo anterior" } } (usado ao refinar).
 */
export async function classifyBooks({ books, proposals, hints = {}, onProgress, signal, batchSize = 40, concurrency = 2 }) {
  if (!books.length || !proposals.length) return { assigned: 0, errors: [] };
  const schemes = proposals.slice(0, LETTERS.length).map((p, i) => ({
    p,
    letter: LETTERS[i],
    byName: new Map(p.groups.map((g) => [norm(g.name), g.id])),
  }));
  const header =
    'Propostas de organização (cada uma com seus grupos):\n' + schemes.map((s) => schemeText(s.p, s.letter)).join('\n\n');
  const letters = schemes.map((s) => s.letter);

  const result = Object.fromEntries(schemes.map((s) => [s.p.id, {}]));
  const errors = [];
  let done = 0;

  async function runBatch(batch) {
    const lines = batch
      .map(({ b, i }) => {
        const hint = schemes
          .map((s) => hints[s.p.id]?.[b.id])
          .filter(Boolean)[0];
        return bookLine(b, i, { desc: true, hint });
      })
      .join('\n');
    const hasHints = batch.some(({ b }) => schemes.some((s) => hints[s.p.id]?.[b.id]));
    const prompt = `${header}

Livros (nº | título | autor | ano | assuntos | descrição${hasHints ? ' | grupo atual' : ''}):
${lines}

TAREFA: para CADA livro, escolha em CADA proposta (${letters.join(', ')}) o id do grupo mais adequado — sempre o mais específico possível. Todo livro recebe exatamente um grupo por proposta; se nenhum servir perfeitamente, escolha o mais próximo. Use seu conhecimento sobre cada obra (gênero, tema, público, série), não apenas as palavras do título.${
      hasHints ? '\nQuando houver "grupo atual", mantenha o livro no grupo equivalente da nova estrutura, a menos que a nova estrutura exija mudar.' : ''
    }

Responda em JSON compacto, com UM item por livro e usando exatamente os números acima:
{"items":[{"i":1,${letters.map((l) => `"${l}":"g1"`).join(',')}}]}`;

    const { text } = await chat({
      model: settings.value.textModel,
      messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: prompt }],
      temperature: 0.15,
      maxTokens: Math.min(8000, 600 + batch.length * (10 + letters.length * 9)),
      signal,
    });
    const data = parseJsonLoose(text);
    const items = Array.isArray(data.items) ? data.items : Array.isArray(data) ? data : [];
    const partial = Object.fromEntries(schemes.map((s) => [s.p.id, {}]));
    const byIndex = new Map(batch.map((x) => [x.i, x.b]));
    for (const it of items) {
      const idx = Number(it.i ?? it.n ?? it.id ?? it.book);
      const book = byIndex.get(idx);
      if (!book) continue;
      for (const s of schemes) {
        const raw = it[s.letter] ?? it[s.letter.toLowerCase()] ?? it.s?.[s.letter] ?? it.groups?.[s.letter];
        const gid = resolveGroup(s.p, raw, s.byName);
        if (gid) {
          partial[s.p.id][book.id] = gid;
          result[s.p.id][book.id] = gid;
        }
      }
    }
    return partial;
  }

  /**
   * Roda um lote. Se a resposta vier cortada/inválida ou o pedido for grande demais, divide o lote
   * ao meio e tenta cada metade (até lotes de 5 livros) — assim um lote ruim não derruba o resto.
   */
  async function runSafe(batch) {
    try {
      return await runBatch(batch);
    } catch (e) {
      if (e.name === 'AbortError' || FATAL.has(e.status) || e.code === 'nokey' || e.code === 'credits') throw e;
      const structural = ['toolarge', 'parse', 'empty'].includes(e.code);
      if (!structural || batch.length <= 5) throw e;
      const mid = Math.ceil(batch.length / 2);
      const first = await runSafe(batch.slice(0, mid));
      const second = await runSafe(batch.slice(mid));
      const merged = {};
      for (const s of schemes) merged[s.p.id] = { ...first[s.p.id], ...second[s.p.id] };
      return merged;
    }
  }

  async function pass(list, size, label, conc = concurrency) {
    const numbered = list.map((b, k) => ({ b, i: k + 1 }));
    const batches = chunk(numbered, size);
    await pool(batches, conc, async (batch) => {
      try {
        const partial = await runSafe(batch);
        done += batch.length;
        onProgress?.({ done: Math.min(done, books.length), total: books.length, partial });
      } catch (e) {
        if (e.name === 'AbortError') throw e;
        if (FATAL.has(e.status) || e.code === 'nokey' || e.code === 'credits') throw e;
        errors.push(`${label}: ${e.message}`);
      }
    });
  }

  await pass(books, batchSize, 'lote');

  // novas tentativas, mais devagar e em lotes menores, só para o que ficou sem grupo
  // (erro de rate limit, resposta que esqueceu livros…)
  for (const [size, label] of [[20, 'nova tentativa'], [10, 'última tentativa']]) {
    const missing = books.filter((b) => schemes.some((s) => !result[s.p.id][b.id]));
    if (!missing.length || missing.length >= books.length) break;
    done = books.length - missing.length;
    await pass(missing, size, label, 1);
  }
  const assigned = books.filter((b) => schemes.every((s) => result[s.p.id][b.id])).length;
  return { assigned, errors };
}

/* ------------------------------ 4) Refinar proposta ------------------------------ */

export async function reviseTaxonomy({ proposal, buckets, instruction, signal }) {
  const rows = proposal.groups.map((g) => {
    const list = buckets.get(g.id) || [];
    const ex = list.slice(0, 5).map((b) => truncate(b.title, 40)).join('; ');
    return `${g.id} | ${g.emoji} ${g.name}${g.parent ? ` (dentro de ${g.parent})` : ''} | ${list.length} livros | ${ex}`;
  });
  const prompt = `Proposta atual de organização: "${proposal.name}" — ${proposal.approach}

Grupos atuais (id | nome | quantidade | exemplos):
${rows.join('\n')}

INSTRUÇÃO DO DONO DO ACERVO: ${instruction.trim()}

TAREFA: reescreva a proposta aplicando a instrução.
- Mantenha o MESMO id nos grupos que continuam existindo (mesmo se o nome mudar um pouco), para preservar os livros já classificados. Use ids novos (g_n1, g_n2…) só para grupos novos.
- Em "changed", liste os ids de grupos cujo conteúdo precisa ser reavaliado: os que foram divididos, fundidos, mudaram de critério ou são novos.
- Máximo de 2 níveis (grupo principal e subgrupo via "parent"). Nome curto, 1 emoji e descrição de uma linha por grupo.

Responda em JSON compacto:
{"name":"…","approach":"…","best_for":"…","groups":[{"id":"g1","name":"…","emoji":"📚","description":"…","parent":null}],"changed":["g2"]}`;

  const { text } = await chat({
    model: settings.value.textModel,
    messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: prompt }],
    temperature: 0.5,
    maxTokens: 6000,
    signal,
  });
  const data = parseJsonLoose(text);
  const tax = cleanTaxonomy(data);
  if (tax.groups.length < 2) throw new AIError('A IA não conseguiu aplicar essa instrução. Reformule e tente de novo.', { code: 'empty' });
  const changed = (Array.isArray(data.changed) ? data.changed : []).map(String);
  return { ...tax, changed };
}
