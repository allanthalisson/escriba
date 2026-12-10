import { route, go, books } from '../store.js';
import { Icon } from '../components/icons.jsx';
import { AddBarcode } from './AddBarcode.jsx';
import { AddCover } from './AddCover.jsx';
import { AddManual } from './AddManual.jsx';

const TABS = [
  { id: 'codigo', label: 'Código de barras', short: 'Código', icon: 'barcode' },
  { id: 'capa', label: 'Foto da capa', short: 'Capa', icon: 'camera' },
  { id: 'buscar', label: 'Buscar ou digitar', short: 'Buscar', icon: 'search' },
];

export function Add() {
  const tab = TABS.some((t) => t.id === route.value.sub) ? route.value.sub : 'codigo';
  return (
    <section class="page">
      <header class="page-head">
        <div>
          <span class="eyebrow">Adicionar</span>
          <h1 class="serif">Entrada de livros</h1>
          <p class="muted">
            {books.value.length ? `${books.value.length} no acervo. ` : ''}Cada livro adicionado já é salvo neste navegador.
          </p>
        </div>
      </header>

      <nav class="tabs" role="tablist" aria-label="Como adicionar">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} class={tab === t.id ? 'on' : ''} onClick={() => go(`adicionar/${t.id}`)}>
            <Icon name={t.icon} size={18} />
            <span class="hide-xs">{t.label}</span>
            <span class="show-xs">{t.short}</span>
          </button>
        ))}
      </nav>

      {tab === 'codigo' && <AddBarcode />}
      {tab === 'capa' && <AddCover />}
      {tab === 'buscar' && <AddManual />}
    </section>
  );
}
