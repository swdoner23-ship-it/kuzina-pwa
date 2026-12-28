import type { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';

export type BarcodeEngineKind = 'native' | 'zxing';

const REQUESTED_NATIVE_FORMATS = [
  'ean_13',
  'ean_8',
  'code_128',
  'code_39',
  'qr_code',
] as const;

let zxingModulePromise: Promise<{
  BrowserMultiFormatReader: typeof import('@zxing/browser').BrowserMultiFormatReader;
  BarcodeFormat: typeof import('@zxing/library').BarcodeFormat;
  DecodeHintType: typeof import('@zxing/library').DecodeHintType;
}> | null = null;

function loadZxingModules() {
  if (!zxingModulePromise) {
    zxingModulePromise = Promise.all([
      import('@zxing/browser'),
      import('@zxing/library'),
    ]).then(([browserMod, libMod]) => ({
      BrowserMultiFormatReader: browserMod.BrowserMultiFormatReader,
      BarcodeFormat: libMod.BarcodeFormat,
      DecodeHintType: libMod.DecodeHintType,
    }));
  }
  return zxingModulePromise;
}

const DUPLICATE_DEBOUNCE_MS = 1500;
const MAX_PHOTO_SIDE = 1600;

interface DetectedBarcodeLike {
  rawValue?: string;
}

interface BarcodeDetectorInstance {
  detect(source: ImageBitmapSource): Promise<DetectedBarcodeLike[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance;
  getSupportedFormats?: () => Promise<string[]>;
}

function getBarcodeDetectorCtor(): BarcodeDetectorConstructor | null {
  if (typeof window === 'undefined') return null;
  const ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor })
    .BarcodeDetector;
  return typeof ctor === 'function' ? ctor : null;
}

async function createNativeDetector(): Promise<BarcodeDetectorInstance | null> {
  const Ctor = getBarcodeDetectorCtor();
  if (!Ctor) return null;

  try {
    if (typeof Ctor.getSupportedFormats === 'function') {
      const supported = await Ctor.getSupportedFormats();
      const matched = REQUESTED_NATIVE_FORMATS.filter((fmt) =>
        supported.includes(fmt),
      );
      if (matched.length === 0) return null;
      return new Ctor({ formats: matched });
    }
    return new Ctor({ formats: [...REQUESTED_NATIVE_FORMATS] });
  } catch {
    return null;
  }
}

async function createZxingReader(tryHarder: boolean): Promise<BrowserMultiFormatReader> {
  const { BrowserMultiFormatReader, BarcodeFormat, DecodeHintType } = await loadZxingModules();
  const hints = new Map<import('@zxing/library').DecodeHintType, unknown>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.CODE_128,
    BarcodeFormat.CODE_39,
    BarcodeFormat.QR_CODE,
  ]);
  if (tryHarder) {
    hints.set(DecodeHintType.TRY_HARDER, true);
  }
  return new BrowserMultiFormatReader(hints, {
    delayBetweenScanAttempts: 180,
    delayBetweenScanSuccess: 500,
  });
}

export function getCameraErrorMessage(error: unknown): string {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return 'Камера работает только по защищённому соединению HTTPS. Нажмите «Выбрать из галереи» — фото работает и по HTTP.';
  }

  const name =
    error instanceof DOMException
      ? error.name
      : error && typeof error === 'object' && 'name' in error
        ? String((error as { name?: unknown }).name ?? '')
        : '';

  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return 'Доступ к камере запрещён. Разрешите его в настройках браузера или сделайте фото штрихкода.';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'Камера на устройстве не найдена. Вы можете выбрать фото штрихкода из галереи или ввести код вручную.';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'Камера сейчас занята другим приложением. Закройте его и попробуйте снова или загрузите фото.';
    case 'OverconstrainedError':
    case 'ConstraintNotSatisfiedError':
      return 'Не удалось подобрать режим камеры. Попробуйте сделать фото штрихкода.';
    case 'SecurityError':
      return 'Браузер заблокировал камеру из-за настроек безопасности. Используйте кнопку «Выбрать из галереи».';
    default:
      return 'Не удалось запустить камеру. Попробуйте кнопку «Выбрать из галереи» или введите код вручную.';
  }
}

export function checkCameraSupport(): { supported: boolean; reason?: string } {
  if (typeof window === 'undefined') {
    return { supported: false, reason: 'Камера недоступна в этой среде.' };
  }
  if (!window.isSecureContext) {
    return {
      supported: false,
      reason:
        'Камера работает только по HTTPS. Нажмите «Выбрать из галереи» — этот способ работает всегда.',
    };
  }
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    return {
      supported: false,
      reason:
        'Этот браузер не поддерживает прямой поток камеры. Используйте кнопку «Выбрать из галереи».',
    };
  }
  return { supported: true };
}

export interface LiveScannerHandle {
  stop: () => void;
  engine: BarcodeEngineKind;
  supportsTorch: boolean;
  setTorch: (enabled: boolean) => Promise<boolean>;
}

interface ExtendedMediaTrackCapabilities extends MediaTrackCapabilities {
  torch?: boolean;
  focusMode?: string[];
}

const NOOP_SET_TORCH = async (): Promise<boolean> => false;

export interface StartLiveScannerOptions {
  video: HTMLVideoElement;
  onDetected: (code: string) => void;
  onError: (message: string) => void;
  onEngineReady?: (engine: BarcodeEngineKind) => void;
  signal?: AbortSignal;
}

function stopStreamTracks(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Ignore cleanup errors
    }
  }
}

function vibrateOnCapture(): void {
  try {
    navigator.vibrate?.(120);
  } catch {
    // Ignore unsupported vibration
  }
}

function createReadDeduper(onDetected: (code: string) => void): (raw: string) => void {
  let lastCode = '';
  let lastTime = 0;

  return (raw: string) => {
    const cleaned = raw.trim();
    if (!cleaned) return;
    const now = Date.now();
    if (cleaned === lastCode && now - lastTime < DUPLICATE_DEBOUNCE_MS) {
      return;
    }
    lastCode = cleaned;
    lastTime = now;
    vibrateOnCapture();
    onDetected(cleaned);
  };
}

export async function startBarcodeScanner(
  options: StartLiveScannerOptions,
): Promise<LiveScannerHandle> {
  const support = checkCameraSupport();
  if (!support.supported) {
    const msg = support.reason ?? 'Камера недоступна.';
    options.onError(msg);
    return { stop: () => {}, engine: 'zxing', supportsTorch: false, setTorch: NOOP_SET_TORCH };
  }

  if (options.signal?.aborted) {
    return { stop: () => {}, engine: 'zxing', supportsTorch: false, setTorch: NOOP_SET_TORCH };
  }

  let disposed = false;
  let stream: MediaStream | null = null;
  let videoTrack: MediaStreamTrack | null = null;
  let supportsTorch = false;
  let torchEnabled = false;
  let rafId: number | null = null;
  let timerId: number | null = null;
  let zxingControls: IScannerControls | null = null;

  const emitCode = createReadDeduper(options.onDetected);

  const setTorch = async (enabled: boolean): Promise<boolean> => {
    if (disposed || !videoTrack || !supportsTorch) return false;
    try {
      await videoTrack.applyConstraints({
        advanced: [{ torch: enabled } as MediaTrackConstraintSet],
      });
      torchEnabled = enabled;
      return true;
    } catch {
      return false;
    }
  };

  const stop = (): void => {
    if (disposed) return;
    disposed = true;
    options.signal?.removeEventListener('abort', stop);

    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    if (zxingControls) {
      try {
        zxingControls.stop();
      } catch {
        // Ignore stop errors
      }
      zxingControls = null;
    }
    if (torchEnabled && videoTrack) {
      torchEnabled = false;
      void videoTrack
        .applyConstraints({
          advanced: [{ torch: false } as MediaTrackConstraintSet],
        })
        .catch(() => undefined);
    }
    videoTrack = null;
    const ownStream = stream;
    stopStreamTracks(ownStream);
    stream = null;

    try {
      if (ownStream && options.video.srcObject === ownStream) {
        options.video.pause();
        options.video.srcObject = null;
      }
    } catch {
      // Ignore cleanup errors
    }
  };

  options.signal?.addEventListener('abort', stop, { once: true });

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    });
  } catch (err) {
    if (!disposed) {
      options.onError(getCameraErrorMessage(err));
    }
    stop();
    return { stop, engine: 'zxing', supportsTorch: false, setTorch: NOOP_SET_TORCH };
  }

  if (disposed) {
    stopStreamTracks(stream);
    return { stop, engine: 'zxing', supportsTorch: false, setTorch: NOOP_SET_TORCH };
  }

  // Inspect track capabilities for continuous autofocus & hardware torch
  videoTrack = stream.getVideoTracks()[0] ?? null;
  if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
    try {
      const caps = videoTrack.getCapabilities() as ExtendedMediaTrackCapabilities;
      supportsTorch = Boolean(caps.torch);
      if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
        void videoTrack
          .applyConstraints({
            advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
          })
          .catch(() => undefined);
      }
    } catch {
      supportsTorch = false;
    }
  }

  try {
    options.video.srcObject = stream;
    options.video.setAttribute('playsinline', 'true');
    options.video.muted = true;
    await options.video.play();
  } catch (err) {
    if (!disposed) {
      options.onError(getCameraErrorMessage(err));
    }
    stop();
    return { stop, engine: 'zxing', supportsTorch: false, setTorch: NOOP_SET_TORCH };
  }

  const nativeDetector = await createNativeDetector();
  if (disposed) {
    stop();
    return {
      stop,
      engine: nativeDetector ? 'native' : 'zxing',
      supportsTorch: false,
      setTorch: NOOP_SET_TORCH,
    };
  }

  if (nativeDetector) {
    options.onEngineReady?.('native');

    let busy = false;
    const scanLoop = async (): Promise<void> => {
      if (disposed) return;
      if (
        !busy &&
        options.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
        options.video.videoWidth > 0
      ) {
        busy = true;
        try {
          const hits = await nativeDetector.detect(options.video);
          if (!disposed && hits.length > 0 && hits[0].rawValue) {
            emitCode(hits[0].rawValue);
          }
        } catch {
          // Ignore single frame detection failures
        } finally {
          busy = false;
        }
      }

      if (!disposed) {
        timerId = window.setTimeout(() => {
          if (!disposed) {
            rafId = window.requestAnimationFrame(() => {
              void scanLoop();
            });
          }
        }, 120);
      }
    };

    void scanLoop();
    return { stop, engine: 'native', supportsTorch, setTorch };
  }

  // Fallback to lazily-loaded @zxing/browser
  options.onEngineReady?.('zxing');
  try {
    const reader = await createZxingReader(false);
    if (disposed) {
      stop();
      return { stop, engine: 'zxing', supportsTorch: false, setTorch: NOOP_SET_TORCH };
    }
    zxingControls = await reader.decodeFromStream(stream, options.video, (result) => {
      if (disposed || !result) return;
      const text = result.getText();
      if (text) {
        emitCode(text);
      }
    });
  } catch (err) {
    if (!disposed) {
      options.onError(getCameraErrorMessage(err));
    }
    stop();
  }

  return { stop, engine: 'zxing', supportsTorch, setTorch };
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Не удалось загрузить изображение'));
    img.src = src;
  });
}

function createScaledCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  const largest = Math.max(naturalW, naturalH, 1);
  const scale = largest > MAX_PHOTO_SIDE ? MAX_PHOTO_SIDE / largest : 1;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(naturalW * scale));
  canvas.height = Math.max(1, Math.round(naturalH * scale));

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

function createHighContrastCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.drawImage(source, 0, 0);
  try {
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;
    const contrastFactor = 1.65;

    for (let i = 0; i < data.length; i += 4) {
      const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const enhanced = Math.min(255, Math.max(0, (gray - 128) * contrastFactor + 128));
      data[i] = enhanced;
      data[i + 1] = enhanced;
      data[i + 2] = enhanced;
    }

    ctx.putImageData(imageData, 0, 0);
  } catch {
    // Return drawn canvas if pixel manipulation is unavailable
  }

  return canvas;
}

function createRotatedCanvas90(source: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = source.height;
  canvas.height = source.width;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return canvas;
}

async function tryDecodeCanvas(
  canvas: HTMLCanvasElement,
  nativeDetector: BarcodeDetectorInstance | null,
  zxingReader: BrowserMultiFormatReader | null,
): Promise<string | null> {
  if (nativeDetector) {
    try {
      const hits = await nativeDetector.detect(canvas);
      const value = hits[0]?.rawValue?.trim();
      if (value) return value;
    } catch {
      // Fallback to ZXing
    }
  }

  if (zxingReader) {
    try {
      const result = zxingReader.decodeFromCanvas(canvas);
      const text = result.getText().trim();
      if (text) return text;
    } catch {
      // Not found in this pass
    }
  }

  return null;
}

export async function decodeBarcodeFromFile(file: File): Promise<string | null> {
  const objectUrl = URL.createObjectURL(file);

  try {
    const [img, nativeDetector] = await Promise.all([
      loadImageElement(objectUrl),
      createNativeDetector(),
    ]);

    const baseCanvas = createScaledCanvas(img);

    // Fast path: try native BarcodeDetector before loading ZXing bundle
    if (nativeDetector) {
      const nativePass1 = await tryDecodeCanvas(baseCanvas, nativeDetector, null);
      if (nativePass1) {
        vibrateOnCapture();
        return nativePass1;
      }
    }

    const zxingReader = await createZxingReader(true);

    // Pass 1: original scaled image via ZXing
    const pass1 = await tryDecodeCanvas(baseCanvas, null, zxingReader);
    if (pass1) {
      vibrateOnCapture();
      return pass1;
    }

    // Pass 1b: direct image URL fallback via ZXing
    try {
      const urlResult = await zxingReader.decodeFromImageUrl(objectUrl);
      const urlText = urlResult.getText().trim();
      if (urlText) {
        vibrateOnCapture();
        return urlText;
      }
    } catch {
      // Continue to enhanced passes
    }

    // Pass 2: increased contrast (helps with glare / worn shoe-box labels)
    const contrastCanvas = createHighContrastCanvas(baseCanvas);
    const pass2 = await tryDecodeCanvas(contrastCanvas, nativeDetector, zxingReader);
    if (pass2) {
      vibrateOnCapture();
      return pass2;
    }

    // Pass 3: rotated 90 degrees (helps with vertical card/box photos from iPhone)
    const rotatedCanvas = createRotatedCanvas90(baseCanvas);
    const pass3 = await tryDecodeCanvas(rotatedCanvas, nativeDetector, zxingReader);
    if (pass3) {
      vibrateOnCapture();
      return pass3;
    }

    return null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
