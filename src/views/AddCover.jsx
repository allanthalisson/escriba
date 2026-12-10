import { useRef, useState } from 'preact/hooks';
import { addBook, settings, toast } from '../store.js';
import { identifyCovers } from '../lib/ai.js';
import { lookupIsbn, searchBooks, toBookRecord } from '../lib/lookup.js';
import { fileToBitmap, toDataUrl, toThumb } from '../lib/image.js';
import { similarity, uid } from '../lib/util.js';
import { CameraPane } from '../components/CameraPane.jsx';
import { CandidateRow } from '../components/BookSearch.jsx';
import { Icon } from '../components/icons.jsx';

const sameBook = (a, b) => similarity(a.title, b.title) > 0.8 && (a.authors?.[0] || '') === (b.authors?.[0] || '');

export function AddCover() {
  const hasKey = Boolean(settings.value.apiKey);
  const [phase, setPhase] = useState('camera'); // camera | working | review
  const [photo, setPhoto] = useState(null);
  const [entries, setEntries] = useState([]);
  const [notes, setNotes] = useState('');
  const [err, setErr] = useState('');
  const apiRef = useRef({});
  const abortRef = useRef(null);

  const setEntry = (id, p) => setEntries((l) => l.map((e) => (e.id === id ? { ...e, ...p } : e)));

  function reset() {
    abortRef.current?.abort();
    setPhase('camera');
    setPhoto(null);
    setEntries([]);
    setErr('');
    setNotes('');
  }

  async function analyze(p) {
    setPhoto(p);
    setPhase('working');
    setErr('');
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const googleKey = settings.value.googleKey;
    try {
      const { books: found, notes: n } = await identifyCovers(p.dataUrl, { signal: ctrl.signal });
      setNotes(n);
      if (!found.length) {
        setErr('Não consegui ler nenhum título nessa foto. Chegue mais perto, com mais luz, e deixe a capa reta e sem reflexo.');
        setEntries([]);
        setPhase('review');
        return;
      }
      const initial = found.map((ai) => ({ id: uid(), ai, loading: true, candidates: [], choice: 'ai' }));
      setEntries(initial);
      setPhase('review');

      await Promise.all(
        initial.map(async (en) => {
          let cands = [];
          try {
            if (en.ai.isbn) {
              const { book } = await lookupIsbn(en.ai.isbn, { googleKey, signal: ctrl.signal });
              if (book) cands.push({ ...book, source: book.sources?.[0] });
            }
            const { results } = await searchBooks({ q: `${en.ai.title} ${en.ai.authors[0] || ''}`.trim() }, { googleKey, signal: ctrl.signal });
            for (const r of results) if (!cands.some((c) => sameBook(c, r))) cands.push(r);
          } catch {
            /* sem candidatos: fica a leitura da IA */
          }
          cands = cands.slice(0, 4);
          const best = cands[0];
          const sim = best ? similarity(`${best.title} ${best.subtitle || ''}`, en.ai.title) : 0;
          setEntry(en.id, { loading: false, candidates: cands, choice: best && sim >= 0.6 ? 0 : 'ai' });
        })
      );
    } catch (e) {
      if (e.name === 'AbortError') return;
      setErr(e.message || 'Algo deu errado ao ler a foto.');
      setEntries([]);
      setPhase('review');
    }
  }

  async function fromFile(file) {
    try {
      const bmp = await fileToBitmap(file);
      analyze({ dataUrl: toDataUrl(bmp, { maxSide: 1600, quality: 0.88 }), thumb: toThumb(bmp) });
    } catch (e) {
      toast(e.message || 'Não consegui abrir a imagem.', { kind: 'warn' });
    }
  }

  function shoot() {
    const p = apiRef.current.capture?.();
    if (!p) return toast('A câmera ainda não está pronta.', { kind: 'warn' });
    apiRef.current.flash?.();
    analyze(p);
  }

  function commit() {
    const single = entries.length === 1;
    let added = 0;
    let dups = 0;
    for (const en of entries) {
      if (en.choice === 'skip') continue;
      let rec;
      if (typeof en.choice === 'number') {
        const c = en.candidates[en.choice];
        rec = toBookRecord(c, { source: 'cover', photo: single && !c.covers?.length ? photo.thumb : '' });
      } else {
        const a = en.ai;
        rec = { isbn: a.isbn, title: a.title, subtitle: a.subtitle, authors: a.authors, publisher: a.publisher, language: a.language, source: 'cover-ai', photo: single ? photo.thumb : '' };
      }
      const r = addBook(rec);
      r.duplicate ? dups++ : added++;
    }
    toast(
      added
        ? `${added} ${added === 1 ? 'livro adicionado' : 'livros adicionados'}${dups ? ` (${dups} já existia${dups > 1 ? 'm' : ''})` : ''}.`
        : dups
          ? dups > 1
            ? `Esses ${dups} livros já estavam no acervo.`
            : 'Esse livro já estava no acervo.'
          : 'Nada foi adicionado.',
      { kind: added ? 'ok' : 'info' }
    );
    reset();
  }

  const chosen = entries.filter((e) => e.choice !== 'skip').length;
  const loading = entries.some((e) => e.loading);

  if (!hasKey && phase === 'camera') {
    return (
      <div class="callout">
        <Icon name="wand" size={22} />
        <div>
          <h2 class="serif">Para reconhecer capas, falta a chave do OpenRouter</h2>
          <p class="muted">
            A foto da capa é lida por um modelo de IA com visão. Cole sua chave em <a href="#/ajustes">Ajustes</a> — ela fica só neste navegador. Enquanto isso, o <a href="#/adicionar/codigo">código de barras</a> e a <a href="#/adicionar/buscar">busca</a> funcionam sem chave.
          </p>
          <a class="btn btn-ink" href="#/ajustes">Abrir Ajustes</a>
        </div>
      </div>
    );
  }

  if (phase === 'camera') {
    return (
      <div class="split">
        <div class="split-main">
          <CameraPane mode="cover" onApi={(a) => (apiRef.current = a)}>
            <div class="shutter-row">
              <label class="btn">
                <Icon name="image" size={18} /> Foto ou galeria
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  hidden
                  onChange={(e) => {
                    const input = e.currentTarget;
                    const file = input.files?.[0];
                    if (file) fromFile(file).then(() => (input.value = ''));
                  }}
                />
              </label>
              <button class="shutter" onClick={shoot} aria-label="Tirar foto da capa">
                <i />
              </button>
              <span class="shutter-hint small muted">Enquadre a capa inteira</span>
            </div>
          </CameraPane>
        </div>
        <aside class="split-side">
          <h2 class="eyebrow">Como funciona</h2>
          <ol class="steps small">
            <li>Fotografe a <b>capa</b> (ou a lombada, ou até <b>vários livros</b> de uma vez).</li>
            <li>A IA lê título e autor, e o app procura as edições reais com capa e ISBN.</li>
            <li>Você confere e confirma — nada entra no acervo sem o seu OK.</li>
          </ol>
          <p class="muted small tip">Modelo de visão em uso: <span class="mono">{settings.value.visionModel}</span>. Troque em <a href="#/ajustes">Ajustes</a>.</p>
        </aside>
      </div>
    );
  }

  return (
    <div class="review">
      <figure class="review-photo">
        <img src={photo.dataUrl} alt="Foto enviada" />
        {phase === 'working' && (
          <figcaption class="scanning">
            <span class="spinner" /> Lendo a capa…
          </figcaption>
        )}
      </figure>

      <div class="review-main">
        {phase === 'working' && (
          <>
            <p class="muted">A IA está identificando o livro. Costuma levar alguns segundos.</p>
            <button class="btn" onClick={reset}>Cancelar</button>
          </>
        )}

        {phase === 'review' && err && (
          <div class="note note-warn">
            <Icon name="alert" size={16} /> {err}
            <div class="row">
              <button class="btn btn-ink" onClick={reset}>Tirar outra foto</button>
              <a class="btn" href="#/adicionar/buscar">Buscar manualmente</a>
            </div>
          </div>
        )}

        {phase === 'review' && !err && (
          <>
            <div class="sec-head">
              <h2 class="serif">{entries.length === 1 ? 'É este livro?' : `${entries.length} livros encontrados na foto`}</h2>
            </div>
            {notes && <p class="muted small">{notes}</p>}
            <ul class="entries">
              {entries.map((en) => (
                <li key={en.id} class={`entry ${en.choice === 'skip' ? 'is-skipped' : ''}`}>
                  <header>
                    <span class="eyebrow">A IA leu</span>
                    <h3>
                      {en.ai.title}
                      {en.ai.subtitle && <span class="muted"> — {en.ai.subtitle}</span>}
                    </h3>
                    <p class="muted small">
                      {en.ai.authors.join(', ') || 'autor não identificado'} · confiança {Math.round(en.ai.confidence * 100)}%
                    </p>
                  </header>

                  {en.loading ? (
                    <p class="muted small"><span class="spinner" /> Procurando edições…</p>
                  ) : (
                    <ul class="cands">
                      {en.candidates.map((c, i) => (
                        <CandidateRow key={i} r={c} selected={en.choice === i} pickLabel={en.choice === i ? 'Escolhida' : 'Usar esta'} onPick={() => setEntry(en.id, { choice: i })} />
                      ))}
                      <li class={`cand cand-ai ${en.choice === 'ai' ? 'is-selected' : ''}`}>
                        <div class="cand-info">
                          <strong>Usar só o que a IA leu</strong>
                          <div class="muted small">{en.candidates.length ? 'Se nenhuma edição acima é a sua.' : 'Não achei edições online; o livro entra com estes dados.'}</div>
                        </div>
                        <button class={en.choice === 'ai' ? 'btn btn-ink' : 'btn'} onClick={() => setEntry(en.id, { choice: 'ai' })}>
                          {en.choice === 'ai' && <Icon name="check" size={16} />} {en.choice === 'ai' ? 'Escolhida' : 'Usar'}
                        </button>
                      </li>
                    </ul>
                  )}
                  <button class="link" onClick={() => setEntry(en.id, { choice: en.choice === 'skip' ? 'ai' : 'skip' })}>
                    {en.choice === 'skip' ? 'Incluir este livro' : 'Não adicionar este'}
                  </button>
                </li>
              ))}
            </ul>

            <div class="actionbar">
              <button class="btn" onClick={reset}>Descartar</button>
              <button class="btn btn-accent btn-lg" disabled={!chosen || loading} onClick={commit}>
                <Icon name="check" size={18} /> Adicionar {chosen} {chosen === 1 ? 'livro' : 'livros'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
