import { useSecureUrl } from '../lib/secure.js';
import { Icon } from './icons.jsx';

/** Botão "Abrir em HTTPS" + o que esperar do aviso de certificado. Some se não houver endereço. */
export function HttpsLink({ explain = true, class: cls = 'btn btn-small btn-ink' }) {
  const url = useSecureUrl();
  if (!url) return null;
  return (
    <span class="https-hint">
      <a class={cls} href={url}>
        <Icon name="check" size={14} /> Abrir em HTTPS
      </a>
      {explain && (
        <span class="muted small">
          O navegador vai avisar do certificado (é do próprio servidor): escolha <b>Avançado → Continuar</b>. O acervo é separado por endereço — se já tem livros aqui, use <b>Ajustes → Exportar backup</b> e importe lá.
        </span>
      )}
    </span>
  );
}
