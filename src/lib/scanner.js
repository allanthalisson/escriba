// Câmera + leitura de código de barras (EAN-13 / ISBN).
//
// A leitura usa o ZXing-C++ compilado para WebAssembly (pacote `barcode-detector`), que funciona
// em qualquer navegador (inclusive iPhone/Safari). O .wasm é servido pelo próprio app — nada de CDN.

import { isbnFromBarcode } from './isbn.js';

let detectorPromise = null;

export function getDetector() {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const [mod, wasm] = await Promise.all([import('barcode-detector/ponyfill'), import('zxing-wasm/reader/zxing_reader.wasm?url')]);
      await mod.prepareZXingModule({
        overrides: { locateFile: (path, prefix) => (path.endsWith('.wasm') ? wasm.default : prefix + path) },
        fireImmediately: true,
      });
      return new mod.BarcodeDetector({ formats: ['ean_13'] });
    })().catch((e) => {
      detectorPromise = null; // permite tentar de novo
      throw e;
    });
  }
  return detectorPromise;
}

/** Procura um ISBN em uma imagem/bitmap/canvas/vídeo. Retorna o ISBN-13 ou null. */
export async function detectIsbn(source) {
  const detector = await getDetector();
  const found = await detector.detect(source);
  for (const code of found) {
    const isbn = isbnFromBarcode(code.rawValue);
    if (isbn) return isbn;
  }
  return null;
}

/* ----------------------------------- Câmera ----------------------------------- */

export const cameraSupported = () => Boolean(navigator.mediaDevices?.getUserMedia);
export const secureContextOk = () => window.isSecureContext;

export function cameraErrorMessage(e) {
  if (!window.isSecureContext) return 'A câmera só funciona em HTTPS (ou localhost). Use a opção "Tirar foto" abaixo, que funciona em qualquer conexão.';
  switch (e?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Permissão da câmera negada. Libere o acesso nas configurações do navegador e tente de novo.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'Nenhuma câmera encontrada neste dispositivo.';
    case 'NotReadableError':
      return 'A câmera está em uso por outro app. Feche-o e tente de novo.';
    default:
      return `Não consegui abrir a câmera${e?.message ? `: ${e.message}` : '.'}`;
  }
}

/**
 * Abre a câmera traseira (ou a escolhida) e liga no <video>.
 * Retorna { stop, track, caps, devices, setTorch, setZoom }.
 */
export async function openCamera(video, { deviceId } = {}) {
  if (!cameraSupported()) throw Object.assign(new Error('sem getUserMedia'), { name: 'NotFoundError' });
  const constraints = {
    audio: false,
    video: deviceId
      ? { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
      : { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
  };
  const stream = await navigator.mediaDevices.getUserMedia(constraints);
  video.srcObject = stream;
  video.setAttribute('playsinline', '');
  video.muted = true;
  await video.play().catch(() => {});

  const track = stream.getVideoTracks()[0];
  const caps = track.getCapabilities?.() || {};
  // foco contínuo ajuda muito na leitura de códigos de barras
  if (caps.focusMode?.includes?.('continuous')) {
    track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
  }
  let devices = [];
  try {
    devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  } catch {
    /* ignora */
  }

  return {
    track,
    caps,
    devices,
    currentId: track.getSettings?.().deviceId,
    setTorch: (on) => track.applyConstraints({ advanced: [{ torch: on }] }),
    setZoom: (z) => track.applyConstraints({ advanced: [{ zoom: z }] }),
    stop() {
      stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    },
  };
}

/** Loop de leitura contínua: chama onIsbn(isbn) a cada leitura válida. Retorna a função para parar. */
export function startScanLoop(video, onIsbn, { intervalMs = 140 } = {}) {
  let stopped = false;
  let busy = false;
  const tick = async () => {
    if (stopped) return;
    if (!busy && video.readyState >= 2 && video.videoWidth) {
      busy = true;
      try {
        const isbn = await detectIsbn(video);
        if (isbn && !stopped) onIsbn(isbn);
      } catch {
        /* quadro ruim: segue */
      }
      busy = false;
    }
    if (!stopped) setTimeout(tick, intervalMs);
  };
  tick();
  return () => {
    stopped = true;
  };
}

/** Feedback de leitura: bip curto + vibração. */
let audioCtx;
export function beep(ok = true) {
  try {
    navigator.vibrate?.(ok ? 40 : [30, 40, 30]);
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'sine';
    o.frequency.value = ok ? 880 : 300;
    g.gain.value = 0.08;
    o.connect(g).connect(audioCtx.destination);
    o.start();
    o.stop(audioCtx.currentTime + (ok ? 0.09 : 0.18));
  } catch {
    /* sem áudio: ok */
  }
}
