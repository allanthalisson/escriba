import { useEffect, useRef, useState } from 'preact/hooks';
import { books, proposals, settings, hasDemo, updateSettings, storageUsage, exportData, importData, clearAll, removeDemo, toast, storageError } from '../store.js';
import { fetchModels, testKey } from '../lib/openrouter.js';
import { cameraSupported, secureContextOk } from '../lib/scanner.js';
import { download, fmtBytes, norm, plural } from '../lib/util.js';
import { loadDemo } from '../lib/demo.js';
import { Icon } from '../components/icons.jsx';
import { HttpsLink } from '../components/HttpsHint.jsx';

const RECOMMENDED = {
  'anthropic/claude-haiku-5.5': 'barato e rápido',
  'anthropic/claude-sonnet-5.5': 'melhor qualidade',
  'openai/gpt-4o-mini': 'barato',
  'google/gemini-3.1-flash-lite': 'barato',
  'google/gemini-2.5-flash-lite': 'muito barato',
  'openai/gpt-5.4-mini': 'equilibrado',
};

const price = (n) => (n == null ? '—' : n < 0.01 ? '<0,01' : n.toFixed(2).replace('.', ','));

function ModelPicker({ value, onChange, vision = false }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState({ status: 'idle', list: [], error: '' });
  const [q, setQ] = useState('');
  const box = useRef(null);

  async function load(force = false) {
    setState((s) => ({ ...s, status: 'loading' }));
    try {
      const list = await fetchModels({ force });
      setState({ status: 'ready', list, error: '' });
    } catch (e) {
      setState({ status: 'error', list: [], error: e.message });
    }
  }

  useEffect(() => {
    if (open && state.status === 'idle') load();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => !box.current?.contains(e.target) && setOpen(false);
    document.addEventListener('pointerdown', onDoc);
    return () => document.removeEventListener('pointerdown', onDoc);
  }, [open]);

  const pool = state.list.filter((m) => (vision ? m.vision : true));
  const nq = norm(q);
  let shown = nq ? pool.filter((m) => norm(`${m.id} ${m.name}`).includes(nq)) : pool;
  if (!nq) {
    const rec = Object.keys(RECOMMENDED);
    shown = [...rec.map((id) => pool.find((m) => m.id === id)).filter(Boolean), ...pool.filter((m) => !rec.includes(m.id)).sort((a, b) => a.name.localeCompare(b.name))];
  }
  const known = state.status === 'ready' ? state.list.find((m) => m.id === value) : null;
  const missing = state.status === 'ready' && value && !known;
  const pick = (id) => {
    onChange(id);
    setOpen(false);
    setQ('');
  };

  return (
    <div class="modelpick" ref={box}>
      <button class="modelpick-btn" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span class="mono">{value || 'Escolher modelo…'}</span>
        <Icon name="chevron" size={16} />
      </button>
      {missing && <p class="note note-warn small">Este modelo não está mais na lista do OpenRouter. Escolha outro.</p>}
      {known && vision && !known.vision && <p class="note note-warn small">Este modelo não lê imagens — escolha um com “visão”.</p>}
      {open && (
        <div class="modelpick-pop">
          <input autofocus type="search" placeholder="Buscar modelo (ex.: claude, gemini, gpt…)" value={q} onInput={(e) => setQ(e.currentTarget.value)} onKeyDown={(e) => e.key === 'Enter' && q.trim() && !shown.length && pick(q.trim())} />
          {state.status === 'loading' && <p class="muted small pad-s"><span class="spinner" /> Carregando lista do OpenRouter…</p>}
          {state.status === 'error' && (
            <p class="note note-warn small">
              {state.error} <button class="link" onClick={() => load(true)}>Tentar de novo</button> — ou digite o ID e tecle Enter.
            </p>
          )}
          <ul>
            {shown.slice(0, 80).map((m) => (
              <li key={m.id}>
                <button type="button" class={m.id === value ? 'on' : ''} onClick={() => pick(m.id)}>
                  <span class="mp-name">
                    <strong>{m.name}</strong>
                    {RECOMMENDED[m.id] && <span class="tag tag-ok">{RECOMMENDED[m.id]}</span>}
                    {m.vision && <span class="tag">visão</span>}
                  </span>
                  <span class="mp-meta mono">
                    {m.id} · US$ {price(m.inPrice)} / {price(m.outPrice)} por 1M tokens · {m.ctx ? `${Math.round(m.ctx / 1000)}k ctx` : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {state.status === 'ready' && !shown.length && (
            <p class="muted small pad-s">
              Nada encontrado. <button class="link" onClick={() => pick(q.trim())}>Usar “{q.trim()}” mesmo assim</button>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function KeyField() {
  const s = settings.value;
  const [show, setShow] = useState(false);
  const [test, setTest] = useState(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setTest(null);
    try {
      const info = await testKey(s.apiKey);
      setTest({ ok: true, info });
    } catch (e) {
      setTest({ ok: false, msg: e.message });
    }
    setBusy(false);
  }

  return (
    <div class="field">
      <span>Chave da API do OpenRouter</span>
      <div class="keyrow">
        <input
          type={show ? 'text' : 'password'}
          class="mono"
          placeholder="sk-or-v1-…"
          autocomplete="off"
          spellcheck={false}
          value={s.apiKey}
          onInput={(e) => {
            updateSettings({ apiKey: e.currentTarget.value.trim() });
            setTest(null);
          }}
        />
        <button class="btn" type="button" onClick={() => setShow(!show)} aria-label={show ? 'Ocultar chave' : 'Mostrar chave'}>
          <Icon name="eye" size={16} />
        </button>
        <button class="btn btn-ink" type="button" disabled={!s.apiKey || busy} onClick={run}>
          {busy ? 'Testando…' : 'Testar'}
        </button>
      </div>
      {test?.ok && (
        <p class="note note-ok small">
          <Icon name="check" size={15} /> Chave válida{test.info.label ? ` (${test.info.label})` : ''}.
          {test.info.usage != null && <> Gasto até agora: US$ {Number(test.info.usage).toFixed(2)}.</>}
          {test.info.remaining != null && <> Restam US$ {Number(test.info.remaining).toFixed(2)}.</>}
        </p>
      )}
      {test && !test.ok && (
        <p class="note note-warn small">
          <Icon name="alert" size={15} /> {test.msg}
        </p>
      )}
      <p class="muted small">
        Crie em <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer noopener">openrouter.ai/keys</a>. A chave fica apenas no armazenamento deste navegador e só é enviada ao OpenRouter. Dica: crie uma chave só para este app e defina um limite de gasto.
      </p>
    </div>
  );
}

export function Settings() {
  const s = settings.value;
  const [usage, setUsage] = useState(storageUsage());
  const [confirmClear, setConfirmClear] = useState(false);
  const [pendingImport, setPendingImport] = useState(null);
  const fileRef = useRef(null);

  useEffect(() => {
    const t = setTimeout(() => setUsage(storageUsage()), 450);
    return () => clearTimeout(t);
  }, [books.value, proposals.value]);

  const doExport = () => {
    const now = new Date(); // data local (toISOString usaria UTC e viraria o dia à noite)
    const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    download(`escriba-backup-${day}.json`, exportData());
    toast('Backup baixado. Guarde-o em lugar seguro.', { kind: 'ok' });
  };

  const readImport = async (file) => {
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (data?.app !== 'escriba') throw new Error('Esse arquivo não é um backup do Escriba.');
      setPendingImport({ text, books: data.books?.length || 0, proposals: data.proposals?.length || 0 });
    } catch (e) {
      toast(e.message || 'Não consegui ler o arquivo.', { kind: 'warn' });
    }
  };

  const doImport = (mode) => {
    try {
      const r = importData(pendingImport.text, mode);
      if (!r.books && !r.proposals) toast('Nada de novo: tudo o que está no arquivo já estava no acervo.', { kind: 'info' });
      else toast(`Importado: ${plural(r.books, 'livro', 'livros')} e ${plural(r.proposals, 'proposta', 'propostas')}.`, { kind: 'ok' });
    } catch (e) {
      toast(e.message, { kind: 'warn' });
    }
    setPendingImport(null);
  };

  const cam = cameraSupported() && secureContextOk();

  return (
    <section class="page page-narrow">
      <header class="page-head">
        <div>
          <span class="eyebrow">Ajustes</span>
          <h1 class="serif">Configurações</h1>
        </div>
      </header>

      <div class="settings">
        <section class="sset">
          <h2 class="serif">Inteligência artificial</h2>
          <KeyField />
          <div class="field">
            <span>Modelo para organizar o acervo (texto)</span>
            <ModelPicker value={s.textModel} onChange={(textModel) => updateSettings({ textModel })} />
          </div>
          <div class="field">
            <span>Modelo para ler fotos de capa (precisa ter visão)</span>
            <ModelPicker vision value={s.visionModel} onChange={(visionModel) => updateSettings({ visionModel })} />
          </div>
          <details class="adv">
            <summary>Avançado</summary>
            <label class="field">
              <span>URL base da API (compatível com OpenAI)</span>
              <input class="mono" value={s.baseUrl} onChange={(e) => updateSettings({ baseUrl: e.currentTarget.value.trim() || 'https://openrouter.ai/api/v1' })} />
            </label>
          </details>
        </section>

        <section class="sset">
          <h2 class="serif">Fontes de livros</h2>
          <p class="muted">O app consulta Google Books, BrasilAPI e Open Library ao mesmo tempo. O Google limita pedidos sem chave — se a busca falhar com “limite de uso”, crie uma chave gratuita.</p>
          <label class="field">
            <span>Chave do Google Books <em class="muted">(opcional)</em></span>
            <input class="mono" type="password" autocomplete="off" placeholder="AIza…" value={s.googleKey} onInput={(e) => updateSettings({ googleKey: e.currentTarget.value.trim() })} />
          </label>
          <p class="muted small">
            Gere em <a href="https://console.cloud.google.com/apis/library/books.googleapis.com" target="_blank" rel="noreferrer noopener">Google Cloud → Books API</a> → Credenciais. Plano gratuito: 1.000 consultas por dia.
          </p>
        </section>

        <section class="sset">
          <h2 class="serif">Seus dados</h2>
          <p class="muted">
            Tudo fica no <b>localStorage deste navegador</b>: {plural(books.value.length, 'livro', 'livros')}, {plural(proposals.value.length, 'proposta', 'propostas')}. Limpar os dados do site apaga tudo — por isso, faça backup de vez em quando. Para levar o acervo a outro aparelho, exporte aqui e importe lá.
          </p>
          <div class="meter" role="img" aria-label={`Armazenamento usado: ${usage.pct.toFixed(0)}%`}>
            <i style={{ width: `${Math.max(usage.pct, 1)}%` }} class={usage.pct > 80 ? 'hot' : ''} />
          </div>
          <p class="muted small">Usando ~{fmtBytes(usage.bytes)} de ~10 MB ({usage.pct.toFixed(1)}%).</p>
          {storageError.value === 'quota' && (
            <p class="note note-warn"><Icon name="alert" size={16} /> O navegador recusou gravar: o espaço acabou. Exporte um backup e remova capas/livros.</p>
          )}
          <div class="row">
            <button class="btn btn-ink" onClick={doExport} disabled={!books.value.length}>
              <Icon name="download" size={16} /> Exportar backup
            </button>
            <button class="btn" onClick={() => fileRef.current?.click()}>
              <Icon name="upload" size={16} /> Importar backup
            </button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) readImport(f); }} />
          </div>
          {pendingImport && (
            <div class="note note-info">
              <div>
                <b>{plural(pendingImport.books, 'livro', 'livros')}</b> e <b>{plural(pendingImport.proposals, 'proposta', 'propostas')}</b> no arquivo. Como importar?
                <div class="row">
                  <button class="btn btn-ink btn-small" onClick={() => doImport('merge')}>Somar ao acervo atual</button>
                  <button class="btn btn-small btn-danger" onClick={() => doImport('replace')}>Substituir tudo</button>
                  <button class="btn btn-small" onClick={() => setPendingImport(null)}>Cancelar</button>
                </div>
              </div>
            </div>
          )}
          <div class="row">
            {hasDemo.value ? (
              <button class="btn" onClick={() => { removeDemo(); toast('Exemplo removido.', { kind: 'ok' }); }}>Remover acervo de exemplo</button>
            ) : (
              <button class="btn" onClick={loadDemo}>Carregar acervo de exemplo</button>
            )}
            {confirmClear ? (
              <>
                <span class="small">Apagar TUDO (livros e propostas)?</span>
                <button class="btn btn-danger" onClick={() => { clearAll(); setConfirmClear(false); toast('Acervo apagado.', { kind: 'ok' }); }}>Sim, apagar</button>
                <button class="btn" onClick={() => setConfirmClear(false)}>Cancelar</button>
              </>
            ) : (
              <button class="btn btn-ghost-danger" disabled={!books.value.length && !proposals.value.length} onClick={() => setConfirmClear(true)}>
                <Icon name="trash" size={16} /> Apagar tudo
              </button>
            )}
          </div>
        </section>

        <section class="sset">
          <h2 class="serif">Câmera</h2>
          <p class={`note ${cam ? 'note-ok' : 'note-warn'}`}>
            <Icon name={cam ? 'check' : 'alert'} size={16} />{' '}
            {cam
              ? 'Câmera disponível neste endereço.'
              : !secureContextOk()
                ? 'Este endereço não é seguro (HTTP). Navegadores só liberam a câmera ao vivo em HTTPS ou localhost. As opções “Tirar foto” continuam funcionando.'
                : 'Este navegador não expõe a câmera.'}
            {!secureContextOk() && <HttpsLink explain={false} />}
          </p>
          <p class="muted small">Endereço atual: <span class="mono">{location.origin}</span></p>
        </section>
      </div>
    </section>
  );
}
