import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Award,
  Calculator,
  CheckCircle2,
  ExternalLink,
  Gift,
  History,
  Loader2,
  Package,
  Phone,
  RefreshCw,
  ScanBarcode,
  SearchX,
  Shuffle,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { decodeBarcodeFromFile } from '../scanner/barcodeEngine.ts';
import { CameraViewfinder } from '../scanner/CameraViewfinder.tsx';
import type { CalculatorPrefill } from '../scanner/ScanResultCard.tsx';
import {
  type HistoryItem,
  type LookupResult,
  clearScanHistory,
  detectInputPreview,
  formatRuPhoneMask,
  loadScanHistory,
  performSmartLookup,
  pickRandomBarcodeFromDb,
} from '../scanner/smartLookup.ts';
import './bonus.css';

export interface BonusScreenProps {
  onOpenCalculator: (prefill: CalculatorPrefill) => void;
  onOpenInScanner: (query: string) => void;
  onNetworkState?: (online: boolean) => void;
}

const QUICK_BONUS_CHIPS: Array<{ value: string; tag: string }> = [
  { value: '+7 (913) 100-20-30', tag: 'Gold' },
  { value: 'KZ-100001', tag: 'карта' },
  { value: '+79131002033', tag: '0 бонусов' },
];

function formatBonusWord(count: number): string {
  const abs = Math.abs(Math.round(count)) % 100;
  const last = abs % 10;
  if (abs >= 11 && abs <= 19) return 'бонусов';
  if (last === 1) return 'бонус';
  if (last >= 2 && last <= 4) return 'бонуса';
  return 'бонусов';
}

function formatPhonePretty(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 11 && (digits.startsWith('7') || digits.startsWith('8'))) {
    const d = digits.slice(1);
    return `+7 (${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6, 8)}-${d.slice(8, 10)}`;
  }
  return raw;
}

function tierVariant(tier?: string | null): 'gold' | 'blue' | 'slate' {
  const normalized = tier?.trim().toLowerCase() ?? '';
  if (normalized === 'gold' || normalized === 'золото') return 'gold';
  if (normalized === 'platinum' || normalized === 'vip') return 'blue';
  return 'slate';
}

function loadBonusHistory(): HistoryItem[] {
  return loadScanHistory().filter((item) => item.kind === 'bonus');
}

export function BonusScreen({
  onOpenCalculator,
  onOpenInScanner,
  onNetworkState,
}: BonusScreenProps) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<LookupResult | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoNotice, setPhotoNotice] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>(() => loadBonusHistory());

  const lastTestRef = useRef<string>('');
  const lastQueryRef = useRef<string>('');
  const reqIdRef = useRef(0);

  const runBonusLookup = useCallback(
    async (rawQuery: string) => {
      const cleaned = rawQuery.trim();
      if (!cleaned) return;
      const reqId = ++reqIdRef.current;
      lastQueryRef.current = cleaned;
      setQuery(cleaned);
      setPhotoNotice(null);
      setLoading(true);

      const nextResult = await performSmartLookup(cleaned, 'bonus');
      if (reqId !== reqIdRef.current) return;

      setLoading(false);
      setResult(nextResult);
      setHistory(loadBonusHistory());

      if (onNetworkState) {
        if (nextResult.kind === 'error' && nextResult.isNetwork) {
          onNetworkState(false);
        } else if (nextResult.kind !== 'error') {
          onNetworkState(true);
        }
      }
    },
    [onNetworkState],
  );

  const handleInputChange = (rawNext: string) => {
    if (rawNext.length < query.length) {
      setQuery(rawNext);
      return;
    }
    setQuery(formatRuPhoneMask(rawNext, true));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCameraActive(false);
    setCameraOpen(false);
    void runBonusLookup(query);
  };

  const handleToggleCameraPanel = () => {
    if (cameraOpen) {
      setCameraActive(false);
      setCameraOpen(false);
      return;
    }
    setPhotoNotice(null);
    setCameraOpen(true);
    setCameraActive(false);
  };

  const handleCameraDetected = useCallback(
    (code: string) => {
      setCameraActive(false);
      setCameraOpen(false);
      void runBonusLookup(code);
    },
    [runBonusLookup],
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
            'Не удалось распознать штрихкод карты на фото. Попробуйте снять ближе или введите номер вручную.',
          );
          return;
        }
        setCameraOpen(false);
        await runBonusLookup(decoded);
      } finally {
        setPhotoBusy(false);
      }
    },
    [runBonusLookup],
  );

  const handleTestCard = useCallback(async () => {
    setCameraActive(false);
    setCameraOpen(false);
    setTesting(true);
    setPhotoNotice(null);
    try {
      const sample = await pickRandomBarcodeFromDb('bonus', lastTestRef.current);
      lastTestRef.current = sample.barcode;
      await runBonusLookup(sample.barcode);
    } finally {
      setTesting(false);
    }
  }, [runBonusLookup]);

  const handleClearHistory = () => {
    clearScanHistory();
    setHistory([]);
  };

  useEffect(() => {
    return () => {
      reqIdRef.current += 1;
    };
  }, []);

  const inputPreview = detectInputPreview(query);
  const isNonBonusPreview =
    inputPreview?.kind === 'gift_barcode' || inputPreview?.kind === 'shoe_barcode';

  return (
    <div className="kz-bonus-root">
      <section className="kz-bonus-search-card" aria-label="Поиск бонусного баланса">
        <div className="kz-bonus-lead">
          <span className="kz-bonus-lead-icon" aria-hidden="true">
            <Award size={20} strokeWidth={2} />
          </span>
          <div className="kz-bonus-lead-copy">
            <h2 className="kz-bonus-lead-title">Бонусный баланс покупателя</h2>
            <p className="kz-bonus-lead-sub">
              По номеру телефона, карте KZ-… или скану штрихкода
            </p>
          </div>
        </div>

        <form className="kz-bonus-form" onSubmit={handleSubmit}>
          <div className="kz-bonus-input-wrap">
            <input
              type="text"
              inputMode="text"
              autoComplete="off"
              spellCheck={false}
              className="kz-bonus-input"
              value={query}
              onChange={(e) => handleInputChange(e.target.value)}
              placeholder="+7 (913) 100-20-30 или KZ-…"
              aria-label="Телефон, номер или штрихкод бонусной карты"
            />
            {query ? (
              <button
                type="button"
                className="kz-bonus-clear-btn"
                onClick={() => setQuery('')}
                aria-label="Очистить поле"
              >
                <X size={17} />
              </button>
            ) : null}
          </div>

          <button
            type="submit"
            className="kz-bonus-btn kz-bonus-btn--primary kz-bonus-submit"
            disabled={loading || !query.trim()}
          >
            Найти
          </button>
        </form>

        {inputPreview ? (
          <div
            className={`kz-bonus-detected is-${inputPreview.kind}${
              isNonBonusPreview ? ' is-warn' : ''
            }`}
          >
            {inputPreview.kind === 'phone' ? (
              <Phone size={13} aria-hidden="true" />
            ) : inputPreview.kind === 'gift_barcode' ? (
              <Gift size={13} aria-hidden="true" />
            ) : inputPreview.kind === 'shoe_barcode' ? (
              <Package size={13} aria-hidden="true" />
            ) : (
              <Award size={13} aria-hidden="true" />
            )}
            <span>
              {isNonBonusPreview
                ? `Похоже на: ${inputPreview.label}`
                : `Распознано: ${inputPreview.label}`}
            </span>
          </div>
        ) : null}

        <div className="kz-bonus-tools">
          <button
            type="button"
            className="kz-bonus-btn kz-bonus-btn--secondary"
            onClick={handleToggleCameraPanel}
          >
            <ScanBarcode size={18} aria-hidden="true" />
            <span>{cameraOpen ? 'Скрыть камеру' : 'Сканировать карту'}</span>
          </button>

          <button
            type="button"
            className="kz-bonus-btn kz-bonus-btn--test"
            onClick={() => void handleTestCard()}
            disabled={testing || loading}
          >
            {testing ? (
              <Loader2 size={18} className="kz-spin" aria-hidden="true" />
            ) : (
              <Shuffle size={18} aria-hidden="true" />
            )}
            <span>Тестовая карта</span>
          </button>
        </div>

        <div className="kz-bonus-chips" aria-label="Быстрые примеры">
          {QUICK_BONUS_CHIPS.map((chip) => (
            <button
              key={chip.value}
              type="button"
              className="kz-bonus-chip"
              onClick={() => void runBonusLookup(chip.value)}
            >
              <span>{chip.value}</span>
              <span className="kz-bonus-chip-tag">{chip.tag}</span>
            </button>
          ))}
        </div>
      </section>

      {cameraOpen ? (
        <CameraViewfinder
          active={cameraActive}
          onToggleActive={setCameraActive}
          onDetected={handleCameraDetected}
          onPhotoFile={handlePhotoFile}
          photoBusy={photoBusy}
        />
      ) : null}

      {photoNotice ? (
        <div className="kz-bonus-notice" role="alert">
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{photoNotice}</span>
        </div>
      ) : null}

      {loading ? (
        <div className="kz-bonus-loading" role="status">
          <Loader2 size={20} className="kz-spin" aria-hidden="true" />
          <span>Проверяем бонусный баланс…</span>
        </div>
      ) : result ? (
        result.kind === 'bonus' ? (() => {
          const balance =
            typeof result.data.balance === 'number' ? Math.round(result.data.balance) : 0;
          const variant = tierVariant(result.data.tier);
          return (
            <article
              className={`kz-bonus-card kz-bonus-card--${variant}`}
              aria-label="Результат проверки бонусов"
            >
              <div className="kz-bonus-card-head">
                <span className="kz-bonus-type-label">
                  <Award size={16} aria-hidden="true" />
                  <span>Бонусная карта</span>
                </span>
                {result.data.tier ? (
                  <span className={`kz-bonus-tier-badge kz-bonus-tier-badge--${variant}`}>
                    {result.data.tier}
                  </span>
                ) : null}
              </div>

              {result.data.client_name ? (
                <h3 className="kz-bonus-client-name">{result.data.client_name}</h3>
              ) : null}

              <div className="kz-bonus-balance">
                {balance.toLocaleString('ru-RU')}
                <span className="kz-bonus-balance-unit">{formatBonusWord(balance)}</span>
              </div>

              {balance === 0 ? (
                <span className="kz-bonus-zero-hint">
                  <CheckCircle2 size={15} aria-hidden="true" />
                  <span>Карта активна, бонусов пока нет</span>
                </span>
              ) : null}

              <div className="kz-bonus-kv-list">
                {result.data.card_number ? (
                  <div className="kz-bonus-kv-row">
                    <span className="kz-bonus-kv-key">Номер карты</span>
                    <span className="kz-bonus-kv-val kz-bonus-mono">
                      {result.data.card_number}
                    </span>
                  </div>
                ) : null}
                {result.data.phone ? (
                  <div className="kz-bonus-kv-row">
                    <span className="kz-bonus-kv-key">Телефон</span>
                    <span className="kz-bonus-kv-val">
                      {formatPhonePretty(result.data.phone)}
                    </span>
                  </div>
                ) : null}
                {result.data.barcode ? (
                  <div className="kz-bonus-kv-row">
                    <span className="kz-bonus-kv-key">Штрихкод</span>
                    <span className="kz-bonus-kv-val kz-bonus-mono">
                      {result.data.barcode}
                    </span>
                  </div>
                ) : null}
              </div>

              <button
                type="button"
                className="kz-bonus-btn kz-bonus-btn--primary kz-bonus-btn--full"
                onClick={() =>
                  onOpenCalculator({
                    bonusBalance: balance,
                    cardNumber: result.data.card_number ?? undefined,
                  })
                }
              >
                <Calculator size={18} aria-hidden="true" />
                <span>Посчитать к оплате</span>
              </button>
            </article>
          );
        })() : result.kind === 'certificate' || result.kind === 'product' ? (
          <article className="kz-bonus-card kz-bonus-card--warn" role="status">
            <div className="kz-bonus-card-head">
              <span className="kz-bonus-type-label" style={{ color: '#b45309' }}>
                <AlertTriangle size={16} aria-hidden="true" />
                <span>
                  {result.kind === 'certificate'
                    ? 'Это подарочный сертификат'
                    : 'Это штрихкод коробки с обувью'}
                </span>
              </span>
            </div>
            <p className="kz-bonus-card-desc">
              {result.kind === 'certificate'
                ? `Код ${result.rawQuery} относится к подарочному сертификату, а не к бонусной карте.`
                : `Код ${result.rawQuery} найден в каталоге обуви.`}
            </p>
            <button
              type="button"
              className="kz-bonus-btn kz-bonus-btn--primary kz-bonus-btn--full"
              onClick={() => onOpenInScanner(result.rawQuery)}
            >
              <ExternalLink size={18} aria-hidden="true" />
              <span>Открыть в Сканере</span>
            </button>
          </article>
        ) : result.kind === 'error' ? (
          <article className="kz-bonus-card kz-bonus-card--error" role="alert">
            <div className="kz-bonus-card-head">
              <span className="kz-bonus-type-label" style={{ color: '#dc2626' }}>
                {result.isNetwork ? <WifiOff size={16} /> : <AlertTriangle size={16} />}
                <span>{result.isNetwork ? 'Нет связи со шлюзом' : 'Ошибка проверки'}</span>
              </span>
            </div>
            <p className="kz-bonus-card-desc">{result.message}</p>
            <button
              type="button"
              className="kz-bonus-btn kz-bonus-btn--primary kz-bonus-btn--full"
              onClick={() => void runBonusLookup(lastQueryRef.current)}
            >
              <RefreshCw size={18} aria-hidden="true" />
              <span>Повторить</span>
            </button>
          </article>
        ) : (
          <article className="kz-bonus-card kz-bonus-card--slate" role="status">
            <div className="kz-bonus-card-head">
              <span className="kz-bonus-type-label">
                <SearchX size={16} aria-hidden="true" />
                <span>Бонусная карта не найдена</span>
              </span>
            </div>
            <p className="kz-bonus-card-desc">
              По запросу «{result.rawQuery}» клиент не найден. Проверьте телефон, номер карты (KZ-…) или штрихкод.
            </p>
          </article>
        )
      ) : null}

      {history.length > 0 ? (
        <section className="kz-bonus-history" aria-label="Недавние проверки бонусов">
          <div className="kz-bonus-history-head">
            <h3 className="kz-bonus-history-title">
              <History size={15} aria-hidden="true" />
              <span>Недавние проверки</span>
            </h3>
            <button
              type="button"
              className="kz-bonus-history-clear"
              onClick={handleClearHistory}
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Очистить</span>
            </button>
          </div>
          <div className="kz-bonus-history-list">
            {history.map((item) => (
              <button
                key={item.id}
                type="button"
                className="kz-bonus-history-item"
                onClick={() => void runBonusLookup(item.rawQuery)}
              >
                <span className="kz-bonus-history-icon" aria-hidden="true">
                  <Award size={16} />
                </span>
                <span className="kz-bonus-history-text">
                  <span className="kz-bonus-history-main">{item.title}</span>
                  <span className="kz-bonus-history-sub">{item.subtitle}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
