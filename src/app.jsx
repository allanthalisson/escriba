import { useEffect } from 'preact/hooks';
import { route, books, storageError } from './store.js';
import { openBookId, openBookSearch } from './ui.js';
import { Icon, Logo } from './components/icons.jsx';
import { Toasts } from './components/Toasts.jsx';
import { BookDrawer } from './components/BookDrawer.jsx';
import { Library } from './views/Library.jsx';
import { Add } from './views/Add.jsx';
import { Organize } from './views/Organize.jsx';
import { Settings } from './views/Settings.jsx';

const NAV = [
  { id: 'acervo', label: 'Acervo', icon: 'library' },
  { id: 'adicionar', label: 'Adicionar', icon: 'barcode' },
  { id: 'organizar', label: 'Organizar', icon: 'shelf' },
  { id: 'ajustes', label: 'Ajustes', icon: 'sliders' },
];
const VIEWS = { acervo: Library, adicionar: Add, organizar: Organize, ajustes: Settings };

export function App() {
  const name = route.value.name;
  const View = VIEWS[name];
  const n = books.value.length;

  useEffect(() => {
    window.scrollTo({ top: 0 });
    openBookId.value = null; // a ficha não deve sobreviver à troca de tela (nem ao botão "voltar")
    openBookSearch.value = false;
  }, [name]);

  return (
    <div class="shell">
      <aside class="rail">
        <a class="brand" href="#/acervo" aria-label="Escriba — início">
          <Logo size={30} />
          <span class="brand-name">Escriba</span>
        </a>
        <nav class="rail-nav" aria-label="Principal">
          {NAV.map((i) => (
            <a key={i.id} href={`#/${i.id}`} class={name === i.id ? 'on' : ''} aria-current={name === i.id ? 'page' : undefined}>
              <Icon name={i.icon} size={19} />
              <span>{i.label}</span>
              {i.id === 'acervo' && n > 0 && <em>{n}</em>}
            </a>
          ))}
        </nav>
        <p class="rail-foot">
          <Icon name="check" size={14} /> Salvo automaticamente neste navegador
        </p>
      </aside>

      <main class="main" id="main">
        {storageError.value && (
          <div class="banner" role="alert">
            <Icon name="alert" size={18} />
            <span>
              {storageError.value === 'quota'
                ? 'O navegador não tem mais espaço para salvar. Exporte um backup em Ajustes antes de continuar.'
                : 'Não consegui salvar no navegador. Seus últimos dados podem não persistir.'}
            </span>
            <a href="#/ajustes" class="btn btn-small">Abrir Ajustes</a>
          </div>
        )}
        <View />
      </main>

      <nav class="tabbar" aria-label="Principal">
        {NAV.map((i) => (
          <a key={i.id} href={`#/${i.id}`} class={`${name === i.id ? 'on' : ''} ${i.id === 'adicionar' ? 'main-action' : ''}`} aria-current={name === i.id ? 'page' : undefined}>
            <Icon name={i.icon} size={i.id === 'adicionar' ? 24 : 21} />
            <span>{i.label}</span>
          </a>
        ))}
      </nav>

      <BookDrawer />
      <Toasts />
    </div>
  );
}
