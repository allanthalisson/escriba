import { useEffect, useState } from 'preact/hooks';
import { COVER_TONES } from '../lib/palette.js';
import { hash } from '../lib/util.js';

/** Capa gerada (título + autor sobre "tecido") para livros sem imagem. */
export function GeneratedCover({ book }) {
  const [bg, fg] = COVER_TONES[hash(`${book.title}|${book.authors?.[0] || ''}`) % COVER_TONES.length];
  return (
    <div class="gen" style={{ '--bg': bg, '--fg': fg }}>
      <span class="gen-rule" />
      <span class="gen-title">{book.title || 'Sem título'}</span>
      <span class="gen-author">{book.authors?.[0] || ''}</span>
    </div>
  );
}

/**
 * Capa do livro: tenta cada URL de `covers`, depois a foto tirada pelo usuário,
 * e por fim cai numa capa gerada. Nunca mostra imagem quebrada.
 */
export function Cover({ book, class: cls = '' }) {
  const sources = [...(book.covers || []), book.photo].filter(Boolean);
  const key = sources.join('|');
  const [idx, setIdx] = useState(0);
  useEffect(() => setIdx(0), [key]);
  const src = sources[idx];
  return (
    <div class={`cover ${cls}`}>
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          referrerpolicy="no-referrer"
          draggable={false}
          onError={() => setIdx((i) => i + 1)}
          onLoad={(e) => e.currentTarget.naturalWidth <= 2 && setIdx((i) => i + 1)}
        />
      ) : (
        <GeneratedCover book={book} />
      )}
    </div>
  );
}
