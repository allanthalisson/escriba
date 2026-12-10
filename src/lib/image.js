// Utilidades de imagem: carregar arquivo (respeitando rotação EXIF), reduzir e gerar data URLs pequenas.

export async function loadBitmap(blob) {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    // Safari antigo / formatos que o createImageBitmap não aceita
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      await img.decode();
      return img;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
  }
}

const sizeOf = (src) => ({
  w: src.videoWidth || src.naturalWidth || src.width,
  h: src.videoHeight || src.naturalHeight || src.height,
});

export function toCanvas(src, maxSide = 1280) {
  const { w, h } = sizeOf(src);
  const k = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * k));
  canvas.height = Math.max(1, Math.round(h * k));
  canvas.getContext('2d').drawImage(src, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export const toDataUrl = (src, { maxSide = 1280, quality = 0.85 } = {}) => toCanvas(src, maxSide).toDataURL('image/jpeg', quality);

/** Miniatura leve (~8–15 KB) para guardar no localStorage quando não há capa online. */
export const toThumb = (src) => toDataUrl(src, { maxSide: 240, quality: 0.72 });

export async function fileToBitmap(file) {
  if (!file?.type?.startsWith('image/')) throw new Error('Selecione um arquivo de imagem.');
  return loadBitmap(file);
}
