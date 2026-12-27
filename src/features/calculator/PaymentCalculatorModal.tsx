import { useEffect, useState } from 'react';
import {
  Calculator,
  Gift,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { checkBonusBalance, checkGiftCardNominal } from '../../api/skladariumApi.ts';
import './calculator.css';

export interface CalculatorPrefill {
  productPrice?: number;
  productName?: string;
  bonusBalance?: number;
  certificateNominal?: number;
  cardNumber?: string;
  certificateBarcode?: string;
}

export interface PaymentCalculatorModalProps {
  open: boolean;
  prefill: CalculatorPrefill | null;
  onClose: () => void;
}

const rubFmt = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 0,
});

function formatRub(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return `${rubFmt.format(safe)} ₽`;
}

function parseAmount(raw: string): number {
  const cleaned = raw.replace(/\s+/g, '').replace(',', '.');
  if (!cleaned) return 0;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.floor(num);
}

export function PaymentCalculatorModal({
  open,
  prefill,
  onClose,
}: PaymentCalculatorModalProps) {
  const [priceInput, setPriceInput] = useState('');
  const [bonusInput, setBonusInput] = useState('');
  const [certInput, setCertInput] = useState('');
  const [productName, setProductName] = useState('');

  const [availableBonus, setAvailableBonus] = useState<number | null>(null);
  const [bonusQuery, setBonusQuery] = useState('');
  const [bonusLoading, setBonusLoading] = useState(false);
  const [bonusStatus, setBonusStatus] = useState<{
    kind: 'success' | 'warn' | 'error';
    text: string;
  } | null>(null);

  const [certQuery, setCertQuery] = useState('');
  const [certLoading, setCertLoading] = useState(false);
  const [certStatus, setCertStatus] = useState<{
    kind: 'success' | 'warn' | 'error';
    text: string;
  } | null>(null);

  // Lock body scroll & close on Escape
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  // Reset / prefill values whenever modal opens or prefill changes
  useEffect(() => {
    if (!open) return;

    const pPrice =
      typeof prefill?.productPrice === 'number' && prefill.productPrice > 0
        ? String(Math.round(prefill.productPrice))
        : '';
    const pCert =
      typeof prefill?.certificateNominal === 'number' &&
      prefill.certificateNominal > 0
        ? String(Math.round(prefill.certificateNominal))
        : '';
    const pBonusBalance =
      typeof prefill?.bonusBalance === 'number' && prefill.bonusBalance >= 0
        ? Math.round(prefill.bonusBalance)
        : null;

    setPriceInput(pPrice);
    setProductName(prefill?.productName ?? '');
    setCertInput(pCert);
    setCertQuery(prefill?.certificateBarcode ?? '');
    setAvailableBonus(pBonusBalance);
    setBonusQuery(prefill?.cardNumber ?? '');

    // Pre-fill bonus write-off sensibly if both price and bonus balance were passed
    if (pBonusBalance !== null) {
      const priceVal = parseAmount(pPrice);
      const certVal = parseAmount(pCert);
      const afterCert = Math.max(0, priceVal - Math.min(certVal, priceVal));
      const initialBonus =
        priceVal > 0 ? Math.min(pBonusBalance, afterCert) : pBonusBalance;
      setBonusInput(initialBonus > 0 ? String(initialBonus) : '');
      setBonusStatus({
        kind: 'success',
        text: `Доступно на карте${
          prefill?.cardNumber ? ` ${prefill.cardNumber}` : ''
        }: ${formatRub(pBonusBalance)}`,
      });
    } else {
      setBonusInput('');
      setBonusStatus(null);
    }

    if (pCert) {
      setCertStatus({
        kind: 'success',
        text: `Применён сертификат${
          prefill?.certificateBarcode
            ? ` (${prefill.certificateBarcode})`
            : ''
        }: ${formatRub(parseAmount(pCert))}`,
      });
    } else {
      setCertStatus(null);
    }
  }, [open, prefill]);

  if (!open) return null;

  const price = parseAmount(priceInput);
  const certRaw = parseAmount(certInput);
  const bonusRaw = parseAmount(bonusInput);

  const certUsed = Math.min(certRaw, price);
  const priceAfterCert = Math.max(0, price - certUsed);
  const certRemainder = Math.max(0, certRaw - price);

  const maxAllowedBonus =
    availableBonus !== null
      ? Math.min(availableBonus, priceAfterCert)
      : priceAfterCert;

  const bonusUsed = Math.min(bonusRaw, priceAfterCert);
  const bonusExceedsBalance =
    availableBonus !== null && bonusRaw > availableBonus;
  const bonusExceedsRemaining = price > 0 && bonusRaw > priceAfterCert;

  const toPay = Math.max(0, price - certUsed - bonusUsed);
  const totalSavings = certUsed + bonusUsed;

  const handleApplyMaxBonus = () => {
    setBonusInput(maxAllowedBonus > 0 ? String(maxAllowedBonus) : '0');
  };

  const handleClearAll = () => {
    setPriceInput('');
    setBonusInput('');
    setCertInput('');
    setProductName('');
    setAvailableBonus(null);
    setBonusQuery('');
    setBonusStatus(null);
    setCertQuery('');
    setCertStatus(null);
  };

  const handleBonusLookup = async () => {
    const query = bonusQuery.trim();
    if (!query) {
      setBonusStatus({
        kind: 'warn',
        text: 'Введите телефон, номер карты или штрихкод клиента.',
      });
      return;
    }

    setBonusLoading(true);
    setBonusStatus(null);
    try {
      const res = await checkBonusBalance(query);
      if (!res.found) {
        setAvailableBonus(null);
        setBonusStatus({
          kind: 'warn',
          text: 'Бонусная карта не найдена. Проверьте номер телефона или карты.',
        });
        return;
      }

      const bal = Math.max(0, Math.floor(res.balance ?? 0));
      setAvailableBonus(bal);
      const clientBits = [
        res.client_name,
        res.card_number,
        res.tier ? `уровень: ${res.tier}` : null,
      ].filter(Boolean);
      const modeNote = res.mode === 'mock' ? ' (тестовые данные)' : '';
      setBonusStatus({
        kind: 'success',
        text: `Доступно: ${formatRub(bal)}${
          clientBits.length > 0 ? ` · ${clientBits.join(', ')}` : ''
        }${modeNote}`,
      });
      const autoWriteOff = priceAfterCert > 0 ? Math.min(bal, priceAfterCert) : bal;
      setBonusInput(autoWriteOff > 0 ? String(autoWriteOff) : '0');
    } catch (err: unknown) {
      setBonusStatus({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Не удалось проверить баланс бонусов.',
      });
    } finally {
      setBonusLoading(false);
    }
  };

  const handleCertLookup = async () => {
    const barcode = certQuery.trim();
    if (!barcode) {
      setCertStatus({
        kind: 'warn',
        text: 'Введите штрихкод подарочного сертификата.',
      });
      return;
    }

    setCertLoading(true);
    setCertStatus(null);
    try {
      const res = await checkGiftCardNominal(barcode);
      if (!res.found || !res.nominal || res.nominal <= 0) {
        setCertStatus({
          kind: 'warn',
          text: 'Сертификат с таким штрихкодом не найден.',
        });
        return;
      }

      const nominal = Math.floor(res.nominal);
      setCertInput(String(nominal));
      setCertStatus({
        kind: 'success',
        text: `${res.label || 'Подарочный сертификат'}: ${formatRub(nominal)}`,
      });
    } catch (err: unknown) {
      setCertStatus({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Не удалось проверить номинал сертификата.',
      });
    } finally {
      setCertLoading(false);
    }
  };

  return (
    <div
      className="kz-calc-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Калькулятор оплаты"
      onClick={onClose}
    >
      <div
        className="kz-calc-sheet"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="kz-calc-header">
          <div className="kz-calc-title-wrap">
            <span className="kz-calc-title-icon" aria-hidden="true">
              <Calculator size={18} />
            </span>
            <h2 className="kz-calc-title">Калькулятор к оплате</h2>
          </div>
          <button
            type="button"
            className="kz-calc-close"
            onClick={onClose}
            aria-label="Закрыть калькулятор"
          >
            <X size={20} />
          </button>
        </div>

        <div className="kz-calc-body">
          {/* Price section */}
          <div className="kz-calc-section">
            <div className="kz-calc-label-row">
              <label htmlFor="kz-calc-price" className="kz-calc-label">
                Цена пары, ₽
              </label>
            </div>
            {productName && (
              <div className="kz-calc-product-tag">{productName}</div>
            )}
            <input
              id="kz-calc-price"
              type="text"
              inputMode="numeric"
              className="kz-calc-input"
              value={priceInput}
              onChange={(event) =>
                setPriceInput(event.target.value.replace(/[^\d]/g, ''))
              }
              placeholder="Например, 6990"
            />
          </div>

          {/* Gift certificate section */}
          <div className="kz-calc-section">
            <div className="kz-calc-label-row">
              <label htmlFor="kz-calc-cert" className="kz-calc-label">
                Подарочный сертификат, ₽
              </label>
              <span className="kz-calc-hint">Вычитается первым</span>
            </div>
            <input
              id="kz-calc-cert"
              type="text"
              inputMode="numeric"
              className="kz-calc-input"
              value={certInput}
              onChange={(event) =>
                setCertInput(event.target.value.replace(/[^\d]/g, ''))
              }
              placeholder="0"
            />
            <div className="kz-calc-input-row">
              <input
                type="text"
                className="kz-calc-input is-lookup"
                value={certQuery}
                onChange={(event) => setCertQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void handleCertLookup();
                }}
                placeholder="Штрихкод сертификата"
                aria-label="Штрихкод сертификата для проверки"
              />
              <button
                type="button"
                className="kz-calc-lookup-btn"
                onClick={() => void handleCertLookup()}
                disabled={certLoading}
              >
                <Gift size={15} aria-hidden="true" />
                <span>{certLoading ? 'Ищем…' : 'Проверить'}</span>
              </button>
            </div>
            {certStatus && (
              <div className={`kz-calc-msg is-${certStatus.kind}`}>
                {certStatus.text}
              </div>
            )}
          </div>

          {/* Bonus section */}
          <div className="kz-calc-section">
            <div className="kz-calc-label-row">
              <label htmlFor="kz-calc-bonus" className="kz-calc-label">
                Списать бонусы
              </label>
              {availableBonus !== null && (
                <span className="kz-calc-hint">
                  Баланс: {formatRub(availableBonus)}
                </span>
              )}
            </div>
            <div className="kz-calc-input-row">
              <input
                id="kz-calc-bonus"
                type="text"
                inputMode="numeric"
                className="kz-calc-input"
                value={bonusInput}
                onChange={(event) =>
                  setBonusInput(event.target.value.replace(/[^\d]/g, ''))
                }
                placeholder="0"
              />
              <button
                type="button"
                className="kz-calc-max-btn"
                onClick={handleApplyMaxBonus}
              >
                Макс.
              </button>
            </div>
            <div className="kz-calc-input-row">
              <input
                type="text"
                className="kz-calc-input is-lookup"
                value={bonusQuery}
                onChange={(event) => setBonusQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void handleBonusLookup();
                }}
                placeholder="Телефон или номер карты"
                aria-label="Телефон или номер карты для поиска бонусов"
              />
              <button
                type="button"
                className="kz-calc-lookup-btn"
                onClick={() => void handleBonusLookup()}
                disabled={bonusLoading}
              >
                <Search size={15} aria-hidden="true" />
                <span>{bonusLoading ? 'Ищем…' : 'Найти'}</span>
              </button>
            </div>
            {bonusStatus && (
              <div className={`kz-calc-msg is-${bonusStatus.kind}`}>
                {bonusStatus.text}
              </div>
            )}
            {bonusExceedsBalance && availableBonus !== null && (
              <div className="kz-calc-msg is-warn">
                Введено больше баланса карты. На карте доступно{' '}
                {formatRub(availableBonus)}.
              </div>
            )}
            {bonusExceedsRemaining && (
              <div className="kz-calc-msg is-warn">
                К списанию учтено {formatRub(bonusUsed)} — это остаток стоимости
                после сертификата.
              </div>
            )}
          </div>

          {/* Summary box */}
          <div className="kz-calc-summary" aria-live="polite">
            <div className="kz-calc-total-block">
              <span className="kz-calc-total-label">К доплате</span>
              <span className="kz-calc-total-value">{formatRub(toPay)}</span>
            </div>

            <div className="kz-calc-breakdown">
              <div className="kz-calc-row">
                <span>Цена пары</span>
                <span className="kz-calc-row-val">{formatRub(price)}</span>
              </div>
              <div className="kz-calc-row">
                <span>Сертификат</span>
                <span
                  className={`kz-calc-row-val${
                    certUsed > 0 ? ' is-discount' : ''
                  }`}
                >
                  {certUsed > 0 ? `−${formatRub(certUsed)}` : '0 ₽'}
                </span>
              </div>
              <div className="kz-calc-row">
                <span>Списание бонусов</span>
                <span
                  className={`kz-calc-row-val${
                    bonusUsed > 0 ? ' is-discount' : ''
                  }`}
                >
                  {bonusUsed > 0 ? `−${formatRub(bonusUsed)}` : '0 ₽'}
                </span>
              </div>
              <div className="kz-calc-row is-savings">
                <span>Итоговая выгода</span>
                <span className="kz-calc-row-val is-discount">
                  {formatRub(totalSavings)}
                </span>
              </div>
            </div>

            {certRemainder > 0 && (
              <div className="kz-calc-remainder-note">
                <Sparkles size={16} aria-hidden="true" />
                <span>Остаток на сертификате: {formatRub(certRemainder)}</span>
              </div>
            )}
          </div>

          <div className="kz-calc-actions">
            <button
              type="button"
              className="kz-calc-clear-btn"
              onClick={handleClearAll}
            >
              <RotateCcw size={16} aria-hidden="true" />
              <span>Очистить</span>
            </button>
            <button
              type="button"
              className="kz-calc-done-btn"
              onClick={onClose}
            >
              Готово
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
