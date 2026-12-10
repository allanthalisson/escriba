import { useEffect, useRef, useState } from 'preact/hooks';
import { openCamera, cameraSupported, secureContextOk, cameraErrorMessage, startScanLoop, getDetector } from '../lib/scanner.js';
import { toDataUrl, toThumb } from '../lib/image.js';
import { Icon } from './icons.jsx';
import { HttpsLink } from './HttpsHint.jsx';

/**
 * Câmera ao vivo.
 *  - mode="barcode": lê ISBN continuamente e chama onIsbn(isbn)
 *  - mode="cover":   só mostra o vídeo; o pai chama api.capture() para tirar a foto
 * onApi({ capture, flash }) entrega os métodos imperativos ao pai.
 */
export function CameraPane({ mode, onIsbn, onApi, paused = false, children }) {
  const videoRef = useRef(null);
  const camRef = useRef(null);
  const stopLoopRef = useRef(null);
  const onIsbnRef = useRef(onIsbn);
  const pausedRef = useRef(paused);
  onIsbnRef.current = onIsbn;
  pausedRef.current = paused;

  const [status, setStatus] = useState('starting'); // starting | live | error
  const [error, setError] = useState('');
  const [caps, setCaps] = useState({ torch: false, zoom: null });
  const [torch, setTorch] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [devices, setDevices] = useState([]);
  const [flashKey, setFlashKey] = useState(0);
  const [engine, setEngine] = useState(mode !== 'barcode');

  function stop() {
    stopLoopRef.current?.();
    stopLoopRef.current = null;
    camRef.current?.stop();
    camRef.current = null;
  }

  async function start(deviceId) {
    stop();
    if (!secureContextOk() || !cameraSupported()) {
      setStatus('error');
      setError(cameraErrorMessage(!secureContextOk() ? null : { name: 'NotFoundError' }));
      return;
    }
    setStatus('starting');
    setError('');
    try {
      const cam = await openCamera(videoRef.current, { deviceId });
      camRef.current = cam;
      const z = cam.caps.zoom;
      setCaps({ torch: Boolean(cam.caps.torch), zoom: z ? { min: z.min, max: Math.min(z.max, 8), step: z.step || 0.1 } : null });
      setZoom(z?.min ?? 1);
      setTorch(false);
      setDevices(cam.devices);
      setStatus('live');
      if (mode === 'barcode') {
        getDetector()
          .then(() => setEngine(true))
          .catch(() => setError('Não consegui carregar o leitor de código de barras.'));
        stopLoopRef.current = startScanLoop(videoRef.current, (isbn) => {
          if (!pausedRef.current) onIsbnRef.current?.(isbn);
        });
      }
    } catch (e) {
      setStatus('error');
      setError(cameraErrorMessage(e));
    }
  }

  useEffect(() => {
    start();
    onApi?.({
      capture: () => {
        const v = videoRef.current;
        if (!v?.videoWidth) return null;
        return { dataUrl: toDataUrl(v, { maxSide: 1600, quality: 0.88 }), thumb: toThumb(v) };
      },
      flash: () => setFlashKey((n) => n + 1),
    });
    // iOS/Android encerram a câmera quando a aba vai pro fundo: religa ao voltar
    const onVis = () => {
      if (document.visibilityState === 'visible' && camRef.current?.track?.readyState === 'ended') start(camRef.current.currentId);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      stop();
    };
  }, [mode]);

  const cam = camRef.current;
  const switchCamera = () => {
    if (devices.length < 2) return;
    const i = devices.findIndex((d) => d.deviceId === cam?.currentId);
    start(devices[(i + 1) % devices.length].deviceId);
  };

  return (
    <div class={`camera camera-${mode}`}>
      <div class="camera-stage">
        <video ref={videoRef} playsInline muted autoplay />
        {status === 'live' && <div class={`vf vf-${mode}`} aria-hidden="true">{mode === 'barcode' && <i class="laser" />}</div>}
        {flashKey > 0 && <div class="flash" key={flashKey} />}

        {status === 'starting' && <div class="camera-msg"><span class="spinner" /> Abrindo a câmera…</div>}
        {status === 'error' && (
          <div class="camera-msg camera-error">
            <Icon name="camera" size={28} />
            <p>{error}</p>
            {secureContextOk() ? <button class="btn btn-paper" onClick={() => start()}>Tentar de novo</button> : <HttpsLink explain={false} class="btn btn-paper" />}
          </div>
        )}
        {status === 'live' && mode === 'barcode' && (
          <div class="pill">{engine ? 'Aproxime o código de barras do verso' : 'Carregando leitor…'}</div>
        )}

        {status === 'live' && (
          <div class="camera-tools">
            {caps.torch && (
              <button
                type="button"
                class={`tool ${torch ? 'on' : ''}`}
                aria-label="Lanterna"
                aria-pressed={torch}
                onClick={() => cam?.setTorch(!torch).then(() => setTorch(!torch)).catch(() => {})}
              >
                <Icon name="bolt" />
              </button>
            )}
            {devices.length > 1 && (
              <button type="button" class="tool" aria-label="Trocar de câmera" onClick={switchCamera}>
                <Icon name="flip" />
              </button>
            )}
          </div>
        )}
        {status === 'live' && caps.zoom && (
          <label class="zoom">
            <span class="sr-only">Zoom</span>
            <input
              type="range"
              min={caps.zoom.min}
              max={caps.zoom.max}
              step={caps.zoom.step}
              value={zoom}
              onInput={(e) => {
                const z = Number(e.currentTarget.value);
                setZoom(z);
                cam?.setZoom(z).catch(() => {});
              }}
            />
          </label>
        )}
      </div>
      {children}
    </div>
  );
}
