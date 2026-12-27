import { type ChangeEvent, type KeyboardEvent, type MouseEvent, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Flashlight,
  ImagePlus,
  Loader2,
  ScanBarcode,
} from 'lucide-react';
import {
  type BarcodeEngineKind,
  type LiveScannerHandle,
  checkCameraSupport,
  startBarcodeScanner,
} from './barcodeEngine.ts';

export interface CameraViewfinderProps {
  onDetected: (code: string) => void;
  onPhotoFile: (file: File) => void;
  photoBusy: boolean;
  active: boolean;
  onToggleActive: (active: boolean) => void;
  hasResult?: boolean;
}

export function CameraViewfinder({
  onDetected,
  onPhotoFile,
  photoBusy,
  active,
  onToggleActive,
  hasResult = false,
}: CameraViewfinderProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const handleRef = useRef<LiveScannerHandle | null>(null);
  const onDetectedRef = useRef(onDetected);
  const onToggleActiveRef = useRef(onToggleActive);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [torchHint, setTorchHint] = useState<string | null>(null);
  const torchHintTimerRef = useRef<number | null>(null);
  const [engineInfo, setEngineInfo] = useState<{
    session: number;
    engine: BarcodeEngineKind;
  } | null>(null);
  const [sessionId, setSessionId] = useState(0);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    onToggleActiveRef.current = onToggleActive;
  }, [onToggleActive]);

  useEffect(() => {
    if (!active) {
      handleRef.current?.stop();
      handleRef.current = null;
      return;
    }

    const videoEl = videoRef.current;
    if (!videoEl) return;

    let cancelled = false;
    const currentSession = sessionId;
    const abortController = new AbortController();

    void startBarcodeScanner({
      video: videoEl,
      signal: abortController.signal,
      onDetected: (code) => {
        onDetectedRef.current(code);
      },
      onEngineReady: (readyEngine) => {
        if (!cancelled) {
          setEngineInfo({ session: currentSession, engine: readyEngine });
        }
      },
      onError: (msg) => {
        if (!cancelled) {
          setCameraError(msg);
          onToggleActiveRef.current(false);
        }
      },
    }).then((handle) => {
      if (cancelled) {
        handle.stop();
        return;
      }
      handleRef.current = handle;
    });

    return () => {
      cancelled = true;
      abortController.abort();
      handleRef.current?.stop();
      handleRef.current = null;
      if (torchHintTimerRef.current !== null) {
        window.clearTimeout(torchHintTimerRef.current);
        torchHintTimerRef.current = null;
      }
    };
  }, [active, sessionId]);

  const showTorchHint = (msg: string) => {
    setTorchHint(msg);
    if (torchHintTimerRef.current !== null) {
      window.clearTimeout(torchHintTimerRef.current);
    }
    torchHintTimerRef.current = window.setTimeout(() => {
      setTorchHint(null);
      torchHintTimerRef.current = null;
    }, 2400);
  };

  const handleToggleTorch = async (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    const handle = handleRef.current;
    if (!handle || !handle.supportsTorch) {
      showTorchHint('Фонарик не поддерживается этой камерой');
      return;
    }
    const next = !torchOn;
    const ok = await handle.setTorch(next);
    if (ok) {
      setTorchOn(next);
    } else {
      showTorchHint('Не удалось переключить фонарик');
    }
  };

  const activeEngine =
    active && engineInfo?.session === sessionId ? engineInfo.engine : null;
  const starting = active && activeEngine === null && !cameraError;

  const handleStartCamera = () => {
    if (active) return;
    const support = checkCameraSupport();
    if (!support.supported) {
      setCameraError(support.reason ?? 'Камера недоступна.');
      return;
    }
    setCameraError(null);
    setTorchOn(false);
    setTorchHint(null);
    setSessionId((n) => n + 1);
    onToggleActive(true);
  };

  const handleViewportKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (active) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleStartCamera();
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset value so the user can re-take the same shot if needed
    event.target.value = '';
    if (file) {
      onPhotoFile(file);
    }
  };

  return (
    <section className="kz-scan-camera-card" aria-label="Сканер камеры">
      <div
        className={`kz-scan-viewport${active ? '' : ' kz-scan-viewport--idle'}`}
        role={!active ? 'button' : undefined}
        tabIndex={!active ? 0 : undefined}
        aria-label={!active ? 'Включить камеру для сканирования' : undefined}
        onClick={!active ? handleStartCamera : undefined}
        onKeyDown={!active ? handleViewportKeyDown : undefined}
      >
        <video
          ref={videoRef}
          className={`kz-scan-video${active ? '' : ' kz-scan-video--hidden'}`}
          playsInline
          muted
          autoPlay
        />

        {active ? (
          <>
            <button
              type="button"
              className={`kz-scan-torch-btn${torchOn ? ' is-on' : ''}`}
              aria-pressed={torchOn}
              aria-label={torchOn ? 'Выключить фонарик' : 'Включить фонарик'}
              onClick={(e) => void handleToggleTorch(e)}
            >
              <Flashlight size={15} aria-hidden="true" />
              <span>{torchOn ? 'Фонарик вкл' : 'Фонарик'}</span>
            </button>

            {torchHint ? (
              <div className="kz-scan-torch-hint" role="status">
                {torchHint}
              </div>
            ) : null}

            <div className="kz-scan-overlay" aria-hidden="true">
              <div className="kz-scan-frame">
                <span className="kz-scan-corner kz-scan-corner--tl" />
                <span className="kz-scan-corner kz-scan-corner--tr" />
                <span className="kz-scan-corner kz-scan-corner--bl" />
                <span className="kz-scan-corner kz-scan-corner--br" />
                <span className="kz-scan-laser" />
              </div>
              <div className="kz-scan-status-pill">
                {starting
                  ? 'Запускаем камеру...'
                  : activeEngine === 'native'
                    ? 'Наведите на штрихкод'
                    : 'Наведите на штрихкод (авто)'}
              </div>
            </div>
          </>
        ) : (
          <div className="kz-scan-idle-content">
            <div className="kz-scan-idle-icon">
              <ScanBarcode size={26} />
            </div>
            <p className="kz-scan-idle-title">
              {hasResult ? 'Камера выключена' : 'Нажмите, чтобы включить камеру'}
            </p>
            <p className="kz-scan-idle-sub">
              {hasResult
                ? 'Нажмите на эту область, чтобы снова включить камеру'
                : 'Сертификат, бонусная карта или коробка с обувью'}
            </p>
          </div>
        )}
      </div>

      {cameraError ? (
        <div className="kz-scan-camera-error" role="alert">
          <AlertTriangle size={18} />
          <span>{cameraError}</span>
        </div>
      ) : null}

      <div className="kz-scan-camera-actions">
        <label
          className={`kz-scan-btn kz-scan-btn--primary kz-scan-btn--full kz-scan-file-label${
            photoBusy ? ' kz-scan-btn--disabled' : ''
          }`}
        >
          {photoBusy ? (
            <>
              <Loader2 size={18} className="kz-scan-spin" />
              <span>Читаем фото...</span>
            </>
          ) : (
            <>
              <ImagePlus size={18} />
              <span>Выбрать из галереи</span>
            </>
          )}
          <input
            type="file"
            accept="image/*"
            className="kz-scan-file-input"
            disabled={photoBusy}
            onChange={handleFileChange}
            aria-label="Выбрать фото штрихкода из галереи"
          />
        </label>
      </div>
    </section>
  );
}
