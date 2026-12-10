import { useEffect, useMemo, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import {
  books,
  proposals,
  activeProposalId,
  settings,
  go,
  patchProposal,
  deleteProposal,
  duplicateProposal,
  updateSettings,
  toast,
} from '../store.js';
import { job, cancelJob, clearJobError, generateProposals, classifyPending, refineProposal } from '../lib/organizer.js';
import { aiNote } from '../lib/openrouter.js';
import { bucketBooks, countsWithChildren, proposalToCsv, topGroups, unassignedBooks, UNASSIGNED } from '../lib/proposals.js';
import { groupColor } from '../lib/palette.js';
import { download, plural } from '../lib/util.js';
import { loadDemo } from '../lib/demo.js';
import { granularityFor } from '../lib/ai.js';
import { Icon } from '../components/icons.jsx';
import { ShelfView } from '../components/ShelfView.jsx';
import { TreemapView } from '../components/TreemapView.jsx';
import { ListView, proposalToText } from '../components/ListView.jsx';

const selectedId = signal(null);
const viewMode = signal('shelf'); // shelf | map | list
const shelfStyle = signal('covers'); // covers | spines

const LETTERS = 'ABCDEFGHIJKLMNOP';
const GRANULARITIES = [
  ['coarse', 'Enxuta', '4–8 grupos'],
  ['medium', 'Equilibrada', '6–14 grupos'],
  ['fine', 'Detalhada', 'com subgrupos'],
];
const REFINE_IDEAS = [
  'Separe a ficção por país de origem',
  'Junte os grupos pequenos em grupos maiores',
  'Quero mais detalhe: crie subgrupos nos grupos grandes',
  'Tenha no máximo 6 grupos',
  'Crie um grupo para livros que quero ler em breve',
];

/* ------------------------------ Formulário de geração ------------------------------ */

function GenerateForm({ compact = false }) {
  const s = settings.value;
  const n = books.value.length;
  const [guidance, setGuidance] = useState('');
  const busy = Boolean(job.value && job.value.kind !== 'error');
  const g = granularityFor(n, s.granularity);

  const run = async () => {
    const ids = await generateProposals({ count: s.proposalCount, granularity: s.granularity, guidance });
    if (ids.length) {
      selectedId.value = ids[0];
      viewMode.value = 'shelf';
      setGuidance('');
    }
  };

  return (
    <div class={`genform ${compact ? 'is-compact' : ''}`}>
      <div class="genform-row">
        <div class="field">
          <span>Quantas propostas?</span>
          <div class="seg" role="group" aria-label="Quantidade de propostas">
            {[3, 4, 5, 6].map((c) => (
              <button key={c} class={s.proposalCount === c ? 'on' : ''} onClick={() => updateSettings({ proposalCount: c })}>{c}</button>
            ))}
          </div>
        </div>
        <div class="field">
          <span>Nível de detalhe</span>
          <div class="seg" role="group" aria-label="Nível de detalhe">
            {GRANULARITIES.map(([id, label]) => (
              <button key={id} class={s.granularity === id ? 'on' : ''} onClick={() => updateSettings({ granularity: id })}>{label}</button>
            ))}
          </div>
        </div>
      </div>
      <label class="field">
        <span>Algo que a IA deva considerar? <em class="muted">(opcional)</em></span>
        <textarea
          rows="2"
          value={guidance}
          onInput={(e) => setGuidance(e.currentTarget.value)}
          placeholder="Ex.: tenho estantes de 5 prateleiras · separar livros técnicos dos de lazer · agrupar por autor quando houver 3 ou mais"
        />
      </label>
      <div class="genform-foot">
        <button class="btn btn-accent btn-lg" disabled={busy || !s.apiKey || n < 4} onClick={run}>
          <Icon name="wand" size={18} /> {compact ? 'Gerar mais propostas' : `Gerar ${s.proposalCount} propostas`}
        </button>
        <p class="muted small">
          {!s.apiKey ? (
            <>Falta a chave do OpenRouter — <a href="#/ajustes">abrir Ajustes</a>.</>
          ) : n < 4 ? (
            'Adicione pelo menos 4 livros.'
          ) : (
            <>
              {n > 220
                ? <>Envia título, autor, ano e assuntos de uma amostra de ~220 dos seus {n} livros ao modelo </>
                : <>Envia título, autor, ano e assuntos dos {n} livros ao modelo </>}
              <span class="mono">{s.textModel}</span>. Uma proposta por vez, e depois todos os livros são classificados em lotes pequenos (pode levar alguns minutos com acervos grandes). Cada proposta terá ~{g.min}–{g.max} grupos.
            </>
          )}
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------- Job ------------------------------------- */

function JobBar() {
  const j = job.value;
  if (!j) return null;
  if (j.kind === 'error') {
    return (
      <div class="jobbar is-error" role="alert">
        <Icon name="alert" size={18} />
        <span>{j.error}</span>
        <button class="btn btn-small" onClick={clearJobError}>Fechar</button>
      </div>
    );
  }
  const pct = j.total ? Math.round((j.done / j.total) * 100) : null;
  return (
    <div class="jobbar" role="status">
      <span class="spinner" />
      <span class="jobbar-label">
        {j.label} {pct !== null && <b>{j.done}/{j.total}</b>}
        {aiNote.value && <small class="jobbar-note">{aiNote.value}</small>}
      </span>
      <span class={`progress ${pct === null ? 'indeterminate' : ''}`}>
        <i style={pct !== null ? { width: `${pct}%` } : undefined} />
      </span>
      <button class="btn btn-small" onClick={cancelJob}>Cancelar</button>
    </div>
  );
}

/* ------------------------------- Cartões de proposta ------------------------------- */

function ProposalCard({ p, index, selected, onSelect }) {
  const all = books.value;
  const buckets = useMemo(() => bucketBooks(p, all), [p, all]);
  const counts = useMemo(() => countsWithChildren(p, buckets), [p, buckets]);
  const tops = topGroups(p);
  const total = tops.reduce((n, g) => n + (counts.get(g.id) || 0), 0) + (counts.get(UNASSIGNED) || 0);
  const inUse = activeProposalId.value === p.id;

  return (
    <button class={`pcard ${selected ? 'is-selected' : ''}`} aria-pressed={selected} onClick={onSelect}>
      <span class="pcard-top">
        <span class="pcard-letter">{LETTERS[index] || index + 1}</span>
        {inUse && <span class="stamp">em uso</span>}
        {p.demo && <span class="stamp stamp-muted">exemplo</span>}
      </span>
      <span class="pcard-name">{p.name}</span>
      <span class="pcard-meta">
        {tops.length} grupos{p.groups.length > tops.length ? ` · ${p.groups.length - tops.length} subgrupos` : ''}
      </span>
      <span class="pcard-bar" aria-hidden="true">
        {tops.map((g) => (
          <i key={g.id} style={{ flexGrow: Math.max(counts.get(g.id) || 0, 0.4), background: groupColor(g.ci) }} />
        ))}
        {(counts.get(UNASSIGNED) || 0) > 0 && <i class="none" style={{ flexGrow: counts.get(UNASSIGNED) }} />}
      </span>
      {p.status === 'assigning' && (
        <span class="pcard-status">
          <span class="spinner" /> classificando {Math.round((p.progress || 0) * 100)}%
        </span>
      )}
      {p.status === 'error' && <span class="pcard-status is-bad">falhou — abra para continuar</span>}
      {p.status === 'paused' && <span class="pcard-status is-bad">interrompida</span>}
      {p.status === 'ready' && total > 0 && counts.get(UNASSIGNED) > 0 && <span class="pcard-status is-warn">{counts.get(UNASSIGNED)} sem grupo</span>}
    </button>
  );
}

/* ----------------------------------- Detalhe ----------------------------------- */

function Detail({ p }) {
  const all = books.value;
  const [refining, setRefining] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const inUse = activeProposalId.value === p.id;
  const busy = Boolean(job.value && job.value.kind !== 'error');
  const loose = unassignedBooks(p, all).length;
  const canAI = Boolean(settings.value.apiKey) && !p.demo;
  const mode = viewMode.value;

  useEffect(() => {
    setRefining(false);
    setConfirmDel(false);
  }, [p.id]);

  const focusGroup = (gid) => {
    viewMode.value = 'shelf';
    setTimeout(() => document.getElementById(gid === UNASSIGNED ? '' : `g-${p.id}-${gid}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };

  const refine = async () => {
    if (!instruction.trim()) return;
    const id = await refineProposal(p.id, instruction);
    if (id) {
      selectedId.value = id;
      setRefining(false);
      setInstruction('');
    }
  };

  return (
    <article class="detail">
      <header class="detail-head">
        <div class="detail-title">
          <span class="eyebrow">{p.origin === 'refined' ? 'Proposta refinada' : p.demo ? 'Proposta de exemplo' : 'Proposta da IA'}</span>
          <input class="title-input serif" value={p.name} aria-label="Nome da proposta" onChange={(e) => patchProposal(p.id, { name: e.currentTarget.value.trim() || p.name })} />
          {p.approach && <p class="approach">{p.approach}</p>}
          {p.bestFor && (
            <p class="muted small">
              <b>Funciona melhor quando:</b> {p.bestFor}
            </p>
          )}
        </div>
        <div class="detail-actions">
          <button class={`btn ${inUse ? 'btn-ink' : 'btn-accent'} btn-lg`} onClick={() => { activeProposalId.value = inUse ? null : p.id; toast(inUse ? 'Organização desativada.' : `“${p.name}” agora é a organização em uso — veja no Acervo.`, { kind: 'ok' }); }}>
            <Icon name={inUse ? 'check' : 'stamp'} size={18} /> {inUse ? 'Em uso' : 'Usar esta organização'}
          </button>
        </div>
      </header>

      <div class="detail-bar">
        <div class="seg" role="group" aria-label="Visualização">
          <button class={mode === 'shelf' ? 'on' : ''} onClick={() => (viewMode.value = 'shelf')}>Estante</button>
          <button class={mode === 'map' ? 'on' : ''} onClick={() => (viewMode.value = 'map')}>Mapa</button>
          <button class={mode === 'list' ? 'on' : ''} onClick={() => (viewMode.value = 'list')}>Lista</button>
        </div>
        {mode === 'shelf' && (
          <div class="seg" role="group" aria-label="Estilo dos livros">
            <button class={shelfStyle.value === 'covers' ? 'on' : ''} onClick={() => (shelfStyle.value = 'covers')}>Capas</button>
            <button class={shelfStyle.value === 'spines' ? 'on' : ''} onClick={() => (shelfStyle.value = 'spines')}>Lombadas</button>
          </div>
        )}
        <span class="spacer" />
        <button class="btn" disabled={!canAI || busy} onClick={() => setRefining((v) => !v)} title={p.demo ? 'Disponível nas propostas geradas pela IA' : undefined}>
          <Icon name="wand" size={16} /> Refinar com IA
        </button>
        <button class="btn" onClick={() => download(`${p.name}.csv`, proposalToCsv(p, all), 'text/csv')}>
          <Icon name="download" size={16} /> CSV
        </button>
        <button class="btn" onClick={() => navigator.clipboard?.writeText(proposalToText(p, all)).then(() => toast('Organização copiada como texto.', { kind: 'ok' }))}>
          <Icon name="copy" size={16} /> Copiar
        </button>
        <button class="btn" onClick={() => { const c = duplicateProposal(p.id); if (c) { selectedId.value = c.id; toast('Cópia criada — edite à vontade.', { kind: 'ok' }); } }}>Duplicar</button>
        {confirmDel ? (
          <>
            <button class="btn btn-danger" onClick={() => { deleteProposal(p.id); selectedId.value = null; }}>Excluir mesmo</button>
            <button class="btn" onClick={() => setConfirmDel(false)}>Não</button>
          </>
        ) : (
          <button class="btn btn-ghost-danger" aria-label="Excluir proposta" onClick={() => setConfirmDel(true)}>
            <Icon name="trash" size={16} />
          </button>
        )}
      </div>

      {refining && (
        <div class="refine">
          <label class="field">
            <span>O que a IA deve mudar nesta proposta? A original continua guardada.</span>
            <textarea rows="2" autofocus value={instruction} onInput={(e) => setInstruction(e.currentTarget.value)} placeholder="Ex.: separe a ficção por país de origem" />
          </label>
          <div class="chips">
            {REFINE_IDEAS.map((t) => (
              <button key={t} class="chip" onClick={() => setInstruction(t)}>{t}</button>
            ))}
          </div>
          <div class="row">
            <button class="btn btn-ink" disabled={!instruction.trim() || busy} onClick={refine}>Criar variação</button>
            <button class="btn" onClick={() => setRefining(false)}>Cancelar</button>
          </div>
        </div>
      )}

      {(p.status === 'error' || p.status === 'paused') && (
        <div class="note note-warn">
          <Icon name="alert" size={16} /> {p.status === 'error' ? `A classificação falhou: ${p.error}` : 'A classificação foi interrompida.'}
          <button class="btn btn-small" disabled={busy || !canAI} onClick={() => classifyPending([p.id])}>Continuar de onde parou</button>
        </div>
      )}
      {p.status === 'ready' && loose > 0 && (
        <div class="note note-info">
          <Icon name="info" size={16} /> {plural(loose, 'livro ainda sem grupo', 'livros ainda sem grupo')} nesta proposta (aparecem em “Sem grupo”).
          {canAI && (
            <button class="btn btn-small" disabled={busy} onClick={() => classifyPending([p.id])}>Classificar com IA</button>
          )}
        </div>
      )}

      {mode === 'shelf' && <ShelfView proposal={p} books={all} mode={shelfStyle.value} />}
      {mode === 'map' && <TreemapView proposal={p} books={all} onFocus={focusGroup} />}
      {mode === 'list' && <ListView proposal={p} books={all} />}
    </article>
  );
}

/* ------------------------------------- Tela ------------------------------------- */

export function Organize() {
  const list = proposals.value;
  const all = books.value;
  const sel = list.find((p) => p.id === selectedId.value) || list.find((p) => p.id === activeProposalId.value) || list[0];
  const [showMore, setShowMore] = useState(false);
  const pendingNew = useMemo(() => list.filter((p) => !p.demo && p.status === 'ready' && unassignedBooks(p, all).length), [list, all]);

  if (!all.length) {
    return (
      <section class="page">
        <div class="empty empty-slim">
          <div class="empty-main">
            <span class="eyebrow">Organizar</span>
            <h2 class="serif">Primeiro, junte os livros.</h2>
            <p class="muted">Depois de adicionar o acervo, a IA propõe várias formas de organizá-lo e você compara como cada uma ficaria na estante.</p>
            <div class="row">
              <button class="btn btn-accent btn-lg" onClick={() => go('adicionar')}>
                <Icon name="barcode" size={18} /> Adicionar livros
              </button>
              <button class="btn btn-lg" onClick={loadDemo}>
                <Icon name="eye" size={18} /> Ver com acervo de exemplo
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section class="page page-wide">
      <header class="page-head">
        <div>
          <span class="eyebrow">Organizar</span>
          <h1 class="serif">
            {list.length ? (
              <>
                <em class="count">{list.length}</em> {list.length === 1 ? 'proposta' : 'propostas'}
              </>
            ) : (
              'Como você quer sua estante?'
            )}
          </h1>
          <p class="muted">
            {list.length
              ? 'Compare as propostas lado a lado, ajuste o que quiser e escolha a organização em uso.'
              : `A IA lê os ${all.length} livros e propõe várias formas diferentes de organizá-los — não só uma.`}
          </p>
        </div>
        {list.length > 0 && (
          <button class="btn" onClick={() => setShowMore((v) => !v)} aria-expanded={showMore}>
            <Icon name="wand" size={16} /> Mais propostas
          </button>
        )}
      </header>

      <JobBar />

      {pendingNew.length > 0 && !job.value && (
        <div class="note note-info">
          <Icon name="info" size={16} />
          {plural(unassignedBooks(pendingNew[0], all).length, 'livro novo', 'livros novos')} sem grupo nas propostas. A IA encaixa nas estruturas que você já tem.
          <button class="btn btn-small" disabled={!settings.value.apiKey} onClick={() => classifyPending(pendingNew.map((p) => p.id))}>
            Classificar agora
          </button>
        </div>
      )}

      {(list.length === 0 || showMore) && (
        <div class="panel">
          <GenerateForm compact={list.length > 0} />
          {list.length === 0 && (
            <p class="muted small demo-hint">
              Quer só ver como fica antes de usar a IA?{' '}
              <button class="link" onClick={loadDemo}>Carregar acervo de exemplo</button>
            </p>
          )}
        </div>
      )}

      {list.length > 0 && (
        <>
          <div class="pstrip" role="list">
            {list.map((p, i) => (
              <ProposalCard key={p.id} p={p} index={i} selected={sel?.id === p.id} onSelect={() => (selectedId.value = p.id)} />
            ))}
          </div>
          {sel && <Detail key={sel.id} p={sel} />}
        </>
      )}
    </section>
  );
}
