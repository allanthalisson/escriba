// Endereço HTTPS do próprio app, para liberar a câmera quando a página foi aberta por HTTP.
//
// No contêiner Docker o Nginx também atende em HTTPS (certificado autoassinado) e grava em
// /runtime.json a porta pública dessa entrada. Fora do Docker (ou sem esse arquivo) não há
// sugestão de endereço e o app só explica o requisito.

import { useEffect, useState } from 'preact/hooks';

let cached; // undefined = ainda não buscou; null = indisponível; string = URL

export function secureUrlFromPort(port) {
  const { hostname, pathname, search } = location;
  return `https://${hostname}:${port}${pathname}${search}#/adicionar/codigo`;
}

export async function loadSecureUrl() {
  if (window.isSecureContext) return null;
  if (cached !== undefined) return cached;
  try {
    const res = await fetch('runtime.json', { cache: 'no-store' });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('json')) throw new Error('sem runtime.json');
    const { httpsPort } = await res.json();
    cached = Number.isInteger(httpsPort) && httpsPort > 0 ? secureUrlFromPort(httpsPort) : null;
  } catch {
    cached = null;
  }
  return cached;
}

/** URL https para abrir o app com câmera, ou null (já seguro, ou desconhecida). */
export function useSecureUrl() {
  const [url, setUrl] = useState(cached ?? null);
  useEffect(() => {
    let alive = true;
    loadSecureUrl().then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, []);
  return url;
}
