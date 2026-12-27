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
  type ScanMode,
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
  initialMode?: ScanMode;
  initialQuery?: string | null;
  onClearInitialQuery?: () => void;
}

const MODE_OPTIONS: Array<{ value: ScanMode; label: string }> = [
  { value: 'auto', label: 'Авто' },
  { value: 'certificate', label: 'Сертификат' },
  { value: 'bonus', label: 'Бонусы' },
];

const EXAMPLE_CHIPS: Array<{ value: string; tag: string; mode?: ScanMode }> = [
  { value: '2000000005001', tag: 'сертификат', mode: 'certificate' },
  { value: '+7 (913) 100-20-30', tag: 'Gold', mode: 'bonus' },
  { value: '+79131002033', tag: '0 бонусов', mode: 'bonus' },
  { value: 'KZ-100001', tag: 'карта', mode: 'bonus' },
  { value: '4600053702001', tag: 'обувь', mode: 'auto' },
];

function placeholderForMode(mode: ScanMode): string {
  switch (mode) {
    case 'certificate':
      return 'Штрихкод сертификата (2000…)';
    case 'bonus':
      return 'Телефон, KZ-… или штрихкод карты';
    default:
      return 'Штрихкод, телефон или номер карты';
  }
}

export function ScannerScreen({
  stores,
  myStoreId,
  onOpenCalculator,
  onOpenProduct,
  onAddToFitting,
  isInFitting,
  onNetworkState,
  initialMode,
  initialQuery,
  onClearInitialQuery,
}: ScannerScreenProps) {
  const [mode, setMode] = useState<ScanMode>(initialMode ?? 'auto');
  const [inputValue, setInputValue] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoNotice, setPhotoNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [testScanning, setTestScanning] = useState(false);
  const [testHint, setTestHint] = useState<string | null>(null);
  const [result, setResult] = useState<LookupResult | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>(() => loadScanHistory());
  const [examplesOpen, setExamplesOpen] = useState(false);

  const lastQueryRef = useRef<{ query: string; mode: ScanMode } | null>(null);
  const lastTestCodeRef = useRef<string>('');
  const resultAnchorRef = useRef<HTMLDivElement | null>(null);
  const reqIdRef = useRef(0);

  const runLookup = useCallback(
    async (rawQuery: string, lookupMode: ScanMode, scrollToResult = true) => {
      const cleaned = rawQuery.trim();
      if (!cleaned) return;

      const reqId = ++reqIdRef.current;
      lastQueryRef.current = { query: cleaned, mode: lookupMode };
      setInputValue(cleaned);
      setPhotoNotice(null);
      setLoading(true);

      const nextResult = await performSmartLookup(cleaned, lookupMode);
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
      void runLookup(code, mode, true);
    },
    [mode, runLookup],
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
        await runLookup(decoded, mode, true);
      } finally {
        setPhotoBusy(false);
      }
    },
    [mode, runLookup],
  );

  const handleTestScan = useCallback(async () => {
    setCameraActive(false);
    setTestScanning(true);
    setPhotoNotice(null);
    try {
      const sample = await pickRandomBarcodeFromDb(mode, lastTestCodeRef.current);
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
      await runLookup(sample.barcode, mode, true);
    } finally {
      setTestScanning(false);
    }
  }, [mode, runLookup]);

  const handleInputChange = (rawNext: string) => {
    // Allow smooth backspace without sticking on punctuation
    if (rawNext.length < inputValue.length) {
      setInputValue(rawNext);
      return;
    }
    const masked = formatRuPhoneMask(rawNext, mode === 'bonus');
    setInputValue(masked);
  };

  const inputPreview = detectInputPreview(inputValue);

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTestHint(null);
    void runLookup(inputValue, mode, true);
  };

  const handleRetry = () => {
    const last = lastQueryRef.current;
    if (last) {
      void runLookup(last.query, last.mode, false);
    } else if (inputValue.trim()) {
      void runLookup(inputValue, mode, false);
    }
  };

  const handleClearHistory = () => {
    clearScanHistory();
    setHistory([]);
  };

  useEffect(() => {
    if (initialMode) {
      setMode(initialMode);
    }
  }, [initialMode]);

  useEffect(() => {
    if (initialQuery && initialQuery.trim()) {
      void runLookup(initialQuery, initialMode ?? 'auto', true);
      onClearInitialQuery?.();
    }
  }, [initialQuery, initialMode, onClearInitialQuery, runLookup]);

  useEffect(() => {
    return () => {
      reqIdRef.current += 1;
    };
  }, []);

  return (
    <div className="kz-scan-root">
      <div className="kz-scan-stage">
        <div className="kz-scan-modes" role="tablist" aria-label="Режим проверки">
          {MODE_OPTIONS.map((option) => {
            const isActive = mode === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`kz-scan-mode-btn${
                  isActive ? ' kz-scan-mode-btn--active' : ''
                }`}
                onClick={() => setMode(option.value)}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <CameraViewfinder
          active={cameraActive}
          onToggleActive={setCameraActive}
          onDetected={handleCameraDetected}
          onPhotoFile={handlePhotoFile}
          photoBusy={photoBusy}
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
                placeholder={placeholderForMode(mode)}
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
                    const targetMode = mode === 'auto' ? 'auto' : mode;
                    void runLookup(chip.value, targetMode, true);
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
                onClick={() => void runLookup(item.rawQuery, mode, true)}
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
      ) : null}
    </div>
  );
}
