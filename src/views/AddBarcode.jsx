import { useCallback, useRef, useState } from 'preact/hooks';
import { removeBooks, toast } from '../store.js';
import { openBook } from '../ui.js';
import { uid } from '../lib/util.js';
import { toIsbn13 } from '../lib/isbn.js';
import { addByIsbn } from '../lib/adding.js';
import { beep, detectIsbn, secureContextOk } from '../lib/scanner.js';
import { HttpsLink } from '../components/HttpsHint.jsx';
import { fileToBitmap, toCanvas } from '../lib/image.js';
import { CameraPane } from '../components/CameraPane.jsx';
import { Cover } from '../components/Cover.jsx';
import { Icon } from '../components/icons.jsx';

const LABEL = {
  loading: 'Buscando dados…',
  added: 'Adicionado',
  duplicate: 'Já estava no acervo',
  incomplete: 'ISBN lido, mas sem dados online',
  error: 'Falhou',
};

function Item({ it, onUndo }) {
  const b = it.book;
  return (
    <li class={`scan-item st-${it.status}`}>
      {it.status === 'loading' ? <span class="scan-spin"><span class="spinner" /></span> : <Cover book={b || { title: it.isbn }} class="scan-cover" />}
      <div class="scan-main">
        <strong>{b?.title || `ISBN ${it.isbn}`}</strong>
        <span class="small muted">{b ? (b.authors || []).slice(0, 2).join(', ') : it.isbn}</span>
        <span class={`status ${it.status}`}>{it.error || LABEL[it.status]}</span>
      </div>
      <div class="scan-actions">
        {it.status === 'added' && (
          <button class="link" onClick={() => onUndo(it)}>Desfazer</button>
        )}
        {it.status === 'incomplete' && (
          <button class="btn btn-small" onClick={() => openBook(b.id, { search: true })}>Completar</button>
        )}
        {it.status === 'duplicate' && b && (
          <button class="link" onClick={() => openBook(b.id)}>Ver</button>
        )}
      </div>
    </li>
  );
}

export function AddBarcode() {
  const [items, setItems] = useState([]);
  const [isbnText, setIsbnText] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const apiRef = useRef({});
  const seen = useRef(new Map());

  const patch = (key, p) => setItems((l) => l.map((i) => (i.key === key ? { ...i, ...p } : i)));

  const handleIsbn = useCallback(async (isbn, { force = false } = {}) => {
    // a mesma etiqueta fica na frente da câmera por vários quadros: ignora repetições seguidas
    const last = seen.current.get(isbn) || 0;
    if (!force && Date.now() - last < 6000) return;
    seen.current.set(isbn, Date.now());
    apiRef.current.flash?.();
    const key = uid();
    setItems((l) => [{ key, isbn, status: 'loading' }, ...l].slice(0, 40));
    try {
      const r = await addByIsbn(isbn);
      beep(r.status !== 'incomplete');
      patch(key, { status: r.status, book: r.book });
      if (r.status === 'incomplete' && r.warnings.length) toast(r.warnings[0], { kind: 'warn' });
    } catch (e) {
      beep(false);
      patch(key, { status: 'error', error: e.message });
    }
  }, []);

  const undo = (it) => {
    removeBooks([it.book.id]);
    setItems((l) => l.filter((x) => x.key !== it.key));
  };

  async function fromPhotos(files) {
    setPhotoBusy(true);
    let notFound = 0;
    for (const file of files) {
      try {
        const bmp = await fileToBitmap(file);
        let isbn = await detectIsbn(bmp);
        if (!isbn) isbn = await detectIsbn(toCanvas(bmp, 2400)); // 2ª tentativa em outra escala
        if (isbn) await handleIsbn(isbn, { force: true });
        else notFound++;
      } catch (e) {
        toast(e.message || 'Não consegui abrir a imagem.', { kind: 'warn' });
      }
    }
    setPhotoBusy(false);
    if (notFound) toast('Não achei um código de barras legível. Chegue mais perto, com boa luz, e deixe as barras na horizontal.', { kind: 'warn', timeout: 6000 });
  }

  const onFiles = (e) => {
    const input = e.currentTarget; // currentTarget some depois do await
    const files = [...(input.files || [])];
    if (files.length) fromPhotos(files).then(() => (input.value = ''));
  };

  const submitTyped = (e) => {
    e.preventDefault();
    const isbn = toIsbn13(isbnText);
    if (!isbn) return toast('Esse ISBN não é válido. Confira os dígitos.', { kind: 'warn' });
    setIsbnText('');
    handleIsbn(isbn, { force: true });
  };

  const added = items.filter((i) => i.status === 'added' || i.status === 'incomplete').length;

  return (
    <div class="split">
      <div class="split-main">
        {!secureContextOk() && (
          <div class="note note-warn">
            <Icon name="alert" size={16} /> A câmera ao vivo só funciona em <b>HTTPS</b> (ou localhost). Enquanto isso, use <b>Tirar foto do código</b> abaixo — funciona em qualquer conexão.
            <HttpsLink />
          </div>
        )}
        <CameraPane mode="barcode" onIsbn={handleIsbn} onApi={(a) => (apiRef.current = a)}>
          <div class="camera-actions">
            <label class={`btn ${photoBusy ? 'is-disabled' : ''}`}>
              <Icon name="camera" size={18} /> {photoBusy ? 'Lendo…' : 'Tirar foto do código'}
              <input type="file" accept="image/*" capture="environment" hidden disabled={photoBusy} onChange={onFiles} />
            </label>
            <label class={`btn ${photoBusy ? 'is-disabled' : ''}`}>
              <Icon name="image" size={18} /> Da galeria
              <input type="file" accept="image/*" multiple hidden disabled={photoBusy} onChange={onFiles} />
            </label>
          </div>
        </CameraPane>

        <form class="inline-form" onSubmit={submitTyped}>
          <input class="mono" inputmode="numeric" placeholder="Ou digite o ISBN (978…)" value={isbnText} onInput={(e) => setIsbnText(e.currentTarget.value)} aria-label="ISBN" />
          <button class="btn" type="submit" disabled={!isbnText.trim()}>Adicionar</button>
        </form>
        <p class="muted small tip">
          <b>Dica:</b> o código de barras fica no verso. Segure a 15–25 cm, com luz boa e as barras na horizontal. Não precisa tocar em nada: leu, adicionou, é só passar para o próximo.
        </p>
      </div>

      <aside class="split-side">
        <div class="sec-head">
          <h2 class="eyebrow">Nesta sessão</h2>
          <span class="muted small">{added ? `${added} adicionado${added > 1 ? 's' : ''}` : ''}</span>
        </div>
        {items.length ? (
          <ul class="scan-list">
            {items.map((it) => (
              <Item key={it.key} it={it} onUndo={undo} />
            ))}
          </ul>
        ) : (
          <p class="muted">Os livros lidos aparecem aqui, com a capa, assim que forem encontrados.</p>
        )}
      </aside>
    </div>
  );
}
