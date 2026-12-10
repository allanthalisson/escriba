// Cliente mínimo do OpenRouter (chamado direto do navegador; a API aceita CORS).
// A chave fica só no localStorage do seu navegador.

import { settings } from '../store.js';
import { sleep } from './util.js';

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
    case 429:
      return 'Muitas requisições ao OpenRouter. Aguarde um instante e tente de novo.';
    default:
      return msg || `Erro ${status} no OpenRouter.`;
  }
}

const baseUrl = () => (settings.value.baseUrl || 'https://openrouter.ai/api/v1').replace(/\/+$/, '');

/**
 * Chat completion. Retorna { text, finish, usage }.
 * `json: true` pede response_format=json_object; se o modelo não aceitar, repete sem isso.
 */
export async function chat({ model, messages, temperature = 0.3, maxTokens = 6000, json = true, signal, retries = 2 }) {
  const s = settings.value;
  if (!s.apiKey) throw new AIError('Cole sua chave do OpenRouter em Ajustes para usar a IA.', { status: 401, code: 'nokey' });
  if (!model) throw new AIError('Escolha um modelo em Ajustes.', { code: 'nomodel' });

  let useJson = json;
  for (let attempt = 0; ; attempt++) {
    const body = { model, messages, temperature, max_tokens: maxTokens };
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
        await sleep(900 * (attempt + 1));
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
      const status = res.ok ? data?.error?.code : res.status;
      const msg = data?.error?.message || raw;
      if (useJson && Number(status) === 400 && /response_format|json|structured/i.test(msg)) {
        useJson = false;
        continue;
      }
      if ((Number(status) === 429 || Number(status) >= 500) && attempt < retries) {
        await sleep(1500 * (attempt + 1));
        continue;
      }
      throw new AIError(friendly(status, msg), { status: Number(status) });
    }

    const choice = data?.choices?.[0];
    let content = choice?.message?.content;
    if (Array.isArray(content)) content = content.map((p) => p?.text || '').join('');
    if (!content || !String(content).trim()) {
      if (attempt < retries) {
        await sleep(600);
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
