import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  ChevronDown,
  ChevronUp,
  Gift,
  History,
  Loader2,
  Package,
  Phone,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import type { ProductOut, StoreOut } from '../../api/types.ts';
import { decodeBarcodeFromFile } from './barcodeEngine.ts';
import { CameraViewfinder } from './CameraViewfinder.tsx';
import {
  type CalculatorPrefill,
  ScanResultCard,
} from './ScanResultCard.tsx';
import {
  type HistoryItem,
  type LookupResult,
  clearScanHistory,
  detectInputPreview,
  formatRuPhoneMask,
  loadScanHistory,
  performSmartLookup,
  pickRandomBarcodeFromDb,
} from './smartLookup.ts';
import './scanner.css';

export interface ScannerScreenProps {
  stores: StoreOut[];
  myStoreId: string;
  onOpenCalculator: (prefill: CalculatorPrefill) => void;
  onOpenProduct: (productId: string, size?: string) => void;
  onAddToFitting?: (item: {
    product: ProductOut;
    size: string;
    storeName: string;
    barcode?: string | null;
  }) => void;
  isInFitting?: (productId: string, size: string) => boolean;
  onNetworkState?: (online: boolean) => void;
  initialQuery?: string | null;
  onClearInitialQuery?: () => void;
}

const EXAMPLE_CHIPS: Array<{ value: string; tag: string }> = [
  { value: '2000000005001', tag: 'сертификат' },
  { value: '+7 (913) 100-20-30', tag: 'Gold' },
  { value: '+79131002033', tag: '0 бонусов' },
  { value: 'KZ-100001', tag: 'карта' },
  { value: '4600053702001', tag: 'обувь' },
];

export function ScannerScreen({
  stores,
  myStoreId,
  onOpenCalculator,
  onOpenProduct,
  onAddToFitting,
  isInFitting,
  onNetworkState,
  initialQuery,
  onClearInitialQuery,
}: ScannerScreenProps) {
  const [inputValue, setInputValue] = useState('');
  const [cameraActive, setCameraActive] = useState(() => !initialQuery?.trim());
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoNotice, setPhotoNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [testScanning, setTestScanning] = useState(false);
  const [testHint, setTestHint] = useState<string | null>(null);
  const [result, setResult] = useState<LookupResult | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>(() => loadScanHistory());
  const [examplesOpen, setExamplesOpen] = useState(false);

  const lastQueryRef = useRef<string | null>(null);
  const lastTestCodeRef = useRef<string>('');
  const resultAnchorRef = useRef<HTMLDivElement | null>(null);
  const reqIdRef = useRef(0);

  const runLookup = useCallback(
    async (rawQuery: string, scrollToResult = true) => {
      const cleaned = rawQuery.trim();
      if (!cleaned) return;

      const reqId = ++reqIdRef.current;
      lastQueryRef.current = cleaned;
      setInputValue(cleaned);
      setPhotoNotice(null);
      setLoading(true);

      const nextResult = await performSmartLookup(cleaned, 'auto');
      if (reqId !== reqIdRef.current) return;

      setLoading(false);
      setResult(nextResult);
      setHistory(loadScanHistory());

      if (onNetworkState) {
        if (nextResult.kind === 'error' && nextResult.isNetwork) {
          onNetworkState(false);
        } else if (nextResult.kind !== 'error') {
          onNetworkState(true);
        }
      }

      if (scrollToResult) {
        window.setTimeout(() => {
          resultAnchorRef.current?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
        }, 60);
      }
    },
    [onNetworkState],
  );

  // Stop live camera when switching away or unmounting is handled in CameraViewfinder,
  // but also pause camera after a successful live scan so salesperson can inspect card clearly.
  const handleCameraDetected = useCallback(
    (code: string) => {
      setCameraActive(false);
      void runLookup(code, true);
    },
    [runLookup],
  );

  const handlePhotoFile = useCallback(
    async (file: File) => {
      setCameraActive(false);
      setPhotoBusy(true);
      setPhotoNotice(null);

      try {
        const decoded = await decodeBarcodeFromFile(file);
        if (!decoded) {
          setPhotoNotice(
            'Не удалось найти штрихкод на фото. Попробуйте снять ближе, ровнее и без бликов, либо введите цифры вручную.',
          );
          return;
        }
        await runLookup(decoded, true);
      } finally {
        setPhotoBusy(false);
      }
    },
    [runLookup],
  );

  const handleTestScan = useCallback(async () => {
    setCameraActive(false);
    setTestScanning(true);
    setPhotoNotice(null);
    try {
      const sample = await pickRandomBarcodeFromDb('auto', lastTestCodeRef.current);
      lastTestCodeRef.current = sample.barcode;
      setInputValue(sample.barcode);
      setTestHint(`Подставлен: ${sample.label} (${sample.barcode})`);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(70);
        } catch {
          // Ignore vibrate restrictions
        }
      }
      await runLookup(sample.barcode, true);
    } finally {
      setTestScanning(false);
    }
  }, [runLookup]);

  const handleInputChange = (rawNext: string) => {
    // Allow smooth backspace without sticking on punctuation
    if (rawNext.length < inputValue.length) {
      setInputValue(rawNext);
      return;
    }
    const masked = formatRuPhoneMask(rawNext, false);
    setInputValue(masked);
  };

  const inputPreview = detectInputPreview(inputValue);

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCameraActive(false);
    setTestHint(null);
    void runLookup(inputValue, true);
  };

  const handleRetry = () => {
    const last = lastQueryRef.current;
    if (last) {
      void runLookup(last, false);
    } else if (inputValue.trim()) {
      void runLookup(inputValue, false);
    }
  };

  const handleClearHistory = () => {
    clearScanHistory();
    setHistory([]);
  };

  useEffect(() => {
    if (initialQuery && initialQuery.trim()) {
      void runLookup(initialQuery, true);
      onClearInitialQuery?.();
    }
  }, [initialQuery, onClearInitialQuery, runLookup]);

  useEffect(() => {
    return () => {
      reqIdRef.current += 1;
    };
  }, []);

  return (
    <div className="kz-scan-root">
      <div className="kz-scan-stage">
        <CameraViewfinder
          active={cameraActive}
          onToggleActive={setCameraActive}
          onDetected={handleCameraDetected}
          onPhotoFile={handlePhotoFile}
          photoBusy={photoBusy}
          hasResult={Boolean(result)}
        />

        {photoNotice ? (
          <div className="kz-scan-notice kz-scan-notice--warn" role="alert">
            <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{photoNotice}</span>
          </div>
        ) : null}

        <section className="kz-scan-input-card" aria-label="Ручной ввод кода">
          <button
            type="button"
            className="kz-scan-btn kz-scan-btn--test kz-scan-btn--full"
            onClick={() => void handleTestScan()}
            disabled={testScanning || loading}
          >
            {testScanning ? (
              <Loader2 size={18} className="kz-scan-spin" aria-hidden="true" />
            ) : (
              <Shuffle size={18} aria-hidden="true" />
            )}
            <span>{testScanning ? 'Подбираем штрихкод…' : 'Тестовый скан'}</span>
          </button>

          {testHint ? (
            <div className="kz-scan-test-hint" role="status">
              {testHint}
            </div>
          ) : null}

          <form onSubmit={handleFormSubmit} className="kz-scan-input-row">
            <div className="kz-scan-input-wrap">
              <input
                type="text"
                inputMode="text"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="kz-scan-input"
                placeholder="Штрихкод, телефон или номер карты"
                value={inputValue}
                onChange={(e) => handleInputChange(e.target.value)}
                aria-label="Код, штрихкод или телефон"
              />
              {inputValue ? (
                <button
                  type="button"
                  className="kz-scan-clear-btn"
                  onClick={() => setInputValue('')}
                  aria-label="Очистить поле"
                >
                  <X size={18} />
                </button>
              ) : null}
            </div>

            <button
              type="submit"
              className="kz-scan-btn kz-scan-btn--primary kz-scan-submit-btn"
              disabled={loading || !inputValue.trim()}
            >
              Проверить
            </button>
          </form>

          {inputPreview ? (
            <div className={`kz-scan-detected-pill is-${inputPreview.kind}`}>
              {inputPreview.kind === 'phone' ? (
                <Phone size={13} aria-hidden="true" />
              ) : inputPreview.kind === 'gift_barcode' ? (
                <Gift size={13} aria-hidden="true" />
              ) : inputPreview.kind === 'shoe_barcode' ? (
                <Package size={13} aria-hidden="true" />
              ) : (
                <Award size={13} aria-hidden="true" />
              )}
              <span>Распознано: {inputPreview.label}</span>
            </div>
          ) : null}

          <button
            type="button"
            className="kz-scan-examples-toggle"
            onClick={() => setExamplesOpen((prev) => !prev)}
            aria-expanded={examplesOpen}
          >
            <span>Примеры для проверки</span>
            {examplesOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {examplesOpen ? (
            <div className="kz-scan-chips">
              {EXAMPLE_CHIPS.map((chip) => (
                <button
                  key={chip.value}
                  type="button"
                  className="kz-scan-chip"
                  onClick={() => {
                    setCameraActive(false);
                    void runLookup(chip.value, true);
                  }}
                >
                  <span>{chip.value}</span>
                  <span className="kz-scan-chip-tag">{chip.tag}</span>
                </button>
              ))}
            </div>
          ) : null}
        </section>
      </div>

      <div className="kz-scan-side">
        {loading || result ? (
          <div ref={resultAnchorRef}>
            {loading ? (
              <div className="kz-scan-loading-card" role="status">
                <Loader2 size={20} className="kz-scan-spin" />
                <span>Проверяем...</span>
              </div>
            ) : result ? (
              <ScanResultCard
                key={`${result.kind}:${result.rawQuery}`}
                result={result}
                stores={stores}
                myStoreId={myStoreId}
                onRetry={handleRetry}
                onOpenCalculator={onOpenCalculator}
                onOpenProduct={onOpenProduct}
                onAddToFitting={onAddToFitting}
                isInFitting={isInFitting}
              />
            ) : null}
          </div>
        ) : null}

        {history.length > 0 ? (
          <section className="kz-scan-history-card" aria-label="Недавние проверки">
            <div className="kz-scan-history-head">
              <h2 className="kz-scan-history-title">
                <History size={16} />
                <span>Недавние проверки</span>
              </h2>
              <button
                type="button"
                className="kz-scan-history-clear"
                onClick={handleClearHistory}
              >
                <Trash2 size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Очистить
              </button>
            </div>

            <div className="kz-scan-history-list">
              {history.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="kz-scan-history-item"
                  onClick={() => {
                    setCameraActive(false);
                    void runLookup(item.rawQuery, true);
                  }}
                >
                  <span
                    className={`kz-scan-history-icon kz-scan-history-icon--${item.kind}`}
                    aria-hidden="true"
                  >
                    {item.kind === 'certificate' ? (
                      <Gift size={16} />
                    ) : item.kind === 'bonus' ? (
                      <Award size={16} />
                    ) : (
                      <Package size={16} />
                    )}
                  </span>
                  <span className="kz-scan-history-text">
                    <span className="kz-scan-history-main">{item.title}</span>
                    <span className="kz-scan-history-sub">{item.subtitle}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : (
          <div className="kz-scan-side-empty" aria-hidden="true">
            <div className="kz-scan-side-empty-icon">
              <Package size={24} />
            </div>
            <p className="kz-scan-side-empty-title">Результаты сканирования</p>
            <p className="kz-scan-side-empty-sub">
              Наведите камеру на штрихкод коробки, сертификата или бонусной карты —
              карточка появится здесь.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
