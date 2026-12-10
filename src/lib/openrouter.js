// Cliente mínimo do OpenRouter (chamado direto do navegador; a API aceita CORS).
// A chave fica só no localStorage do seu navegador.

import { signal } from '@preact/signals';
import { settings } from '../store.js';

/** Aviso passageiro para a UI (ex.: "limite de requisições — aguardando 12 s…"). Vazio = nada a mostrar. */
export const aiNote = signal('');

/** sleep que acorda (com AbortError) se o job for cancelado. */
function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    const onAbort = () => {
      clearTimeout(t);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

// Pausa global: depois de um 429 TODAS as requisições (inclusive as paralelas) esperam juntas.
let coolUntil = 0;

// Limite de tokens de resposta que a conta/modelo aguentou (402 "can only afford…", 400 "max_tokens…"):
// as próximas requisições já começam nele, em vez de errar de novo uma por uma.
const tokenCeiling = new Map(); // modelo -> { room, at }
const CEILING_TTL = 15 * 60 * 1000;
const ceilingFor = (model) => {
  const c = tokenCeiling.get(model);
  return c && Date.now() - c.at < CEILING_TTL ? c.room : Infinity;
};

async function coolDown(signal) {
  for (;;) {
    const left = coolUntil - Date.now();
    if (left <= 0) return;
    aiNote.value = `O provedor limitou as requisições. Aguardando ${Math.ceil(left / 1000)} s para continuar…`;
    await wait(Math.min(left, 1000), signal);
  }
}

/** Retry-After (segundos ou data HTTP) em ms, ou null. */
function retryAfterMs(res) {
  const h = res?.headers?.get?.('retry-after');
  if (!h) return null;
  const n = Number(h);
  if (Number.isFinite(n)) return Math.max(1000, Math.min(90000, n * 1000));
  const d = Date.parse(h);
  return Number.isFinite(d) ? Math.max(1000, Math.min(90000, d - Date.now())) : null;
}

export class AIError extends Error {
  constructor(message, { status = 0, code = '' } = {}) {
    super(message);
    this.name = 'AIError';
    this.status = status;
    this.code = code;
  }
}

function friendly(status, raw = '') {
  const msg = String(raw).slice(0, 240);
  switch (Number(status)) {
    case 401:
      return 'Chave do OpenRouter inválida. Confira em Ajustes.';
    case 402:
      return 'Sem créditos no OpenRouter (ou limite da chave atingido).';
    case 403:
      return `Acesso negado pelo modelo/moderação${msg ? `: ${msg}` : '.'}`;
    case 404:
      return 'Modelo indisponível no OpenRouter. Escolha outro em Ajustes.';
    case 408:
      return 'O OpenRouter demorou demais para responder.';
    case 413:
      return 'O pedido ficou grande demais para este modelo.';
    case 429:
      return 'O provedor do modelo continua limitando as requisições (rate limit). Espere alguns minutos e use “Classificar com IA” para continuar de onde parou, ou troque o modelo em Ajustes.';
    default:
      return msg || `Erro ${status} no OpenRouter.`;
  }
}

const baseUrl = () => (settings.value.baseUrl || 'https://openrouter.ai/api/v1').replace(/\/+$/, '');

/**
 * Chat completion. Retorna { text, finish, usage }.
 * `json: true` pede response_format=json_object; se o modelo não aceitar, repete sem isso.
 */
export async function chat({ model, messages, temperature = 0.3, maxTokens = 6000, json = true, signal, retries = 5 }) {
  const s = settings.value;
  if (!s.apiKey) throw new AIError('Cole sua chave do OpenRouter em Ajustes para usar a IA.', { status: 401, code: 'nokey' });
  if (!model) throw new AIError('Escolha um modelo em Ajustes.', { code: 'nomodel' });

  let useJson = json;
  let tokens = Math.max(700, Math.min(maxTokens, ceilingFor(model))); // pode ser reduzido sozinho (créditos baixos / limite do modelo)
  try {
    for (let attempt = 0; ; attempt++) {
      await coolDown(signal); // se outra requisição levou 429, espera junto
      const body = { model, messages, temperature, max_tokens: tokens };
      if (useJson) body.response_format = { type: 'json_object' };

      let res;
      try {
        res = await fetch(`${baseUrl()}/chat/completions`, {
          method: 'POST',
          signal,
          headers: {
            Authorization: `Bearer ${s.apiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': location.origin,
            'X-Title': 'Escriba',
          },
          body: JSON.stringify(body),
        });
      } catch (e) {
        if (e.name === 'AbortError') throw e;
        if (attempt < retries) {
          await wait(900 * (attempt + 1), signal);
          continue;
        }
        throw new AIError('Sem conexão com o OpenRouter. Verifique a internet.', { code: 'network' });
      }

      const raw = await res.text();
      let data = null;
      try {
        data = JSON.parse(raw);
      } catch {
        /* corpo não-JSON */
      }

      if (!res.ok || data?.error) {
        const status = Number(res.ok ? data?.error?.code : res.status);
        const msg = String(data?.error?.message || raw || '');

        // o modelo não aceita response_format
        if (useJson && status === 400 && /response_format|json|structured/i.test(msg)) {
          useJson = false;
          continue;
        }
        // créditos baixos: "…You requested up to 16000 tokens, but can only afford 3948"
        const afford = status === 402 ? /can only afford (\d+)/i.exec(msg) : null;
        if (afford) {
          const room = Math.floor(Number(afford[1]) * 0.9);
          if (room >= 700 && room < tokens) {
            tokens = room;
            tokenCeiling.set(model, { room, at: Date.now() });
            aiNote.value = `Créditos baixos no OpenRouter: limitei cada resposta a ${room} tokens.`;
            continue;
          }
          throw new AIError(`Seus créditos no OpenRouter só cobrem respostas de ~${afford[1]} tokens, pouco para esta tarefa. Adicione créditos em openrouter.ai/credits.`, { status: 402, code: 'credits' });
        }
        // max_tokens acima do que o modelo aceita
        if (status === 400 && /max[_ ]?(completion[_ ])?tokens|output tokens|completion tokens/i.test(msg) && !/context/i.test(msg) && tokens > 1200) {
          tokens = Math.max(1000, Math.floor(tokens / 2));
          tokenCeiling.set(model, { room: tokens, at: Date.now() });
          continue;
        }
        // pedido maior que a janela de contexto do modelo
        if (status === 413 || (status === 400 && /context (length|window)|maximum context|too (long|large)|too many tokens|reduce the length/i.test(msg))) {
          throw new AIError('O pedido ficou grande demais para este modelo.', { status: 413, code: 'toolarge' });
        }
        // limite de taxa / instabilidade do provedor: espera (com backoff) e tenta de novo
        if ((status === 429 || status >= 500) && attempt < retries) {
          const backoff = Math.min(30000, 2500 * 2 ** attempt) + Math.random() * 1000;
          if (status === 429) {
            // todas as requisições em andamento esperam juntas
            coolUntil = Math.max(coolUntil, Date.now() + (retryAfterMs(res) ?? backoff));
          } else {
            await wait(Math.min(8000, 1500 * (attempt + 1)), signal); // erro do provedor: só esta requisição espera
          }
          continue;
        }
        throw new AIError(friendly(status, msg), { status });
      }
      aiNote.value = '';

      const choice = data?.choices?.[0];
      let content = choice?.message?.content;
      if (Array.isArray(content)) content = content.map((p) => p?.text || '').join('');
      if (!content || !String(content).trim()) {
        if (attempt < Math.min(retries, 2)) {
          await wait(600, signal);
          continue;
        }
        throw new AIError(
          choice?.finish_reason === 'length'
            ? 'A resposta da IA foi cortada (limite de tokens). Tente um modelo sem "raciocínio" ou menos livros por vez.'
            : 'O modelo devolveu uma resposta vazia. Tente outro modelo.',
          { code: 'empty' }
        );
      }
      return { text: String(content), finish: choice.finish_reason, usage: data.usage };
    }
  } finally {
    if (Date.now() >= coolUntil) aiNote.value = '';
  }
}

/** Extrai JSON de uma resposta, tolerando ```cercas``` e texto em volta. */
export function parseJsonLoose(text) {
  let t = String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  try {
    return JSON.parse(t);
  } catch {
    /* tenta recortar */
  }
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a >= 0 && b > a) {
    try {
      return JSON.parse(t.slice(a, b + 1));
    } catch {
      /* cai no erro abaixo */
    }
  }
  throw new AIError('Não consegui interpretar a resposta da IA (JSON inválido). Tente de novo ou troque o modelo.', { code: 'parse' });
}

/** Monta uma mensagem de usuário com texto + imagem(ns). */
export const visionMessage = (text, imageUrls) => ({
  role: 'user',
  content: [{ type: 'text', text }, ...imageUrls.map((url) => ({ type: 'image_url', image_url: { url } }))],
});

/* --------------------------------- Modelos --------------------------------- */

let modelsCache = null;

export async function fetchModels({ force = false } = {}) {
  if (modelsCache && !force) return modelsCache;
  const res = await fetch(`${baseUrl()}/models`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new AIError(`Não consegui listar os modelos (HTTP ${res.status}).`, { status: res.status });
  const { data } = await res.json();
  const price = (v) => {
    const n = Number(v) * 1e6;
    return Number.isFinite(n) && n >= 0 ? n : null;
  };
  modelsCache = (data || [])
    .filter((m) => !String(m.id).endsWith(':batch'))
    .map((m) => ({
      id: m.id,
      name: m.name || m.id,
      ctx: m.context_length || 0,
      inPrice: price(m.pricing?.prompt),
      outPrice: price(m.pricing?.completion),
      vision: (m.architecture?.input_modalities || []).includes('image'),
      json: (m.supported_parameters || []).includes('response_format'),
    }));
  return modelsCache;
}

/** Valida a chave. Retorna { label, usage, limit, isFree } ou lança AIError. */
export async function testKey(apiKey = settings.value.apiKey) {
  if (!apiKey) throw new AIError('Cole a chave primeiro.', { status: 401, code: 'nokey' });
  const headers = { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' };
  let res = await fetch(`${baseUrl()}/key`, { headers }).catch(() => null);
  if (res && res.status === 404) res = await fetch(`${baseUrl()}/auth/key`, { headers }).catch(() => null);
  if (!res) throw new AIError('Sem conexão com o OpenRouter.', { code: 'network' });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new AIError(friendly(res.status, data?.error?.message), { status: res.status });
  const d = data?.data || {};
  return { label: d.label || '', usage: d.usage ?? null, limit: d.limit ?? null, remaining: d.limit_remaining ?? null };
}
