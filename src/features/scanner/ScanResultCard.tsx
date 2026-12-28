import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Calculator,
  Check,
  CheckCircle2,
  ExternalLink,
  Gift,
  Package,
  Phone,
  RefreshCw,
  SearchX,
  ShoppingBasket,
  WifiOff,
} from 'lucide-react';
import { resolveMediaUrl } from '../../api/config.ts';
import type { ProductOut, StoreOut } from '../../api/types.ts';
import type { LookupResult } from './smartLookup.ts';

export interface CalculatorPrefill {
  productPrice?: number;
  productName?: string;
  bonusBalance?: number;
  certificateNominal?: number;
  cardNumber?: string;
  certificateBarcode?: string;
}

export interface ScanResultCardProps {
  result: LookupResult;
  stores: StoreOut[];
  myStoreId: string;
  onRetry: () => void;
  onOpenCalculator: (prefill: CalculatorPrefill) => void;
  onOpenProduct: (productId: string, size?: string) => void;
  onAddToFitting?: (item: {
    product: ProductOut;
    size: string;
    storeName: string;
    barcode?: string | null;
  }) => void;
  isInFitting?: (productId: string, size: string) => boolean;
}

function formatRub(amount: number): string {
  return `${Math.round(amount).toLocaleString('ru-RU')} ₽`;
}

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

function formatTelHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : '';
}

function tierBadgeClass(tier?: string | null): string {
  const normalized = tier?.trim().toLowerCase() ?? '';
  if (normalized === 'gold' || normalized === 'золото') {
    return 'kz-scan-badge kz-scan-badge--gold';
  }
  if (normalized === 'platinum' || normalized === 'vip') {
    return 'kz-scan-badge kz-scan-badge--blue';
  }
  return 'kz-scan-badge kz-scan-badge--slate';
}

interface WarehouseRow {
  storeId: string;
  storeName: string;
  address?: string | null;
  workingHours?: string | null;
  phone?: string | null;
  isMine: boolean;
  hasScannedFree: boolean;
  scannedFree: number;
  scannedReserved: number;
  sizes: Array<{
    size: string;
    qtyFree: number;
    qtyAvailable: number;
    reserved: number;
    isScanned: boolean;
  }>;
}

export function ScanResultCard({
  result,
  stores,
  myStoreId,
  onRetry,
  onOpenCalculator,
  onOpenProduct,
  onAddToFitting,
  isInFitting,
}: ScanResultCardProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const warehouseMatrix = useMemo<WarehouseRow[]>(() => {
    if (result.kind !== 'product') return [];
    const { match } = result;
    const storeInfoMap = new Map<string, StoreOut>();
    for (const s of stores) {
      storeInfoMap.set(s.id, s);
    }

    const storeIds = new Set<string>();
    for (const s of stores) {
      if (s.is_active !== false) storeIds.add(s.id);
    }
    for (const sizeGroup of match.product.sizes) {
      for (const st of sizeGroup.stores) {
        storeIds.add(st.store_id);
      }
    }

    const rows: WarehouseRow[] = [];
    for (const storeId of storeIds) {
      const info = storeInfoMap.get(storeId);
      let storeName = info?.name ?? storeId;
      const sizes: WarehouseRow['sizes'] = [];
      let scannedFree = 0;
      let scannedReserved = 0;

      for (const sizeGroup of match.product.sizes) {
        const entry = sizeGroup.stores.find((st) => st.store_id === storeId);
        if (entry?.store_name && !info?.name) {
          storeName = entry.store_name;
        }
        const qtyFree = entry?.qty_free ?? 0;
        const qtyAvailable = entry?.qty_available ?? 0;
        const reserved = Math.max(0, qtyAvailable - qtyFree);
        const isScanned = sizeGroup.size === match.size;
        if (isScanned) {
          scannedFree = qtyFree;
          scannedReserved = reserved;
        }
        sizes.push({
          size: sizeGroup.size,
          qtyFree,
          qtyAvailable,
          reserved,
          isScanned,
        });
      }

      sizes.sort((a, b) => Number(a.size) - Number(b.size) || a.size.localeCompare(b.size));

      rows.push({
        storeId,
        storeName,
        address: info?.address ?? null,
        workingHours: info?.working_hours ?? null,
        phone: info?.phone ?? null,
        isMine: Boolean(myStoreId && storeId === myStoreId),
        hasScannedFree: scannedFree > 0,
        scannedFree,
        scannedReserved,
        sizes,
      });
    }

    return rows.sort((a, b) => {
      if (a.isMine !== b.isMine) return a.isMine ? -1 : 1;
      if (a.hasScannedFree !== b.hasScannedFree) return b.hasScannedFree ? 1 : -1;
      const aAnyFree = a.sizes.some((s) => s.qtyFree > 0) ? 1 : 0;
      const bAnyFree = b.sizes.some((s) => s.qtyFree > 0) ? 1 : 0;
      if (aAnyFree !== bAnyFree) return bAnyFree - aAnyFree;
      return a.storeName.localeCompare(b.storeName, 'ru');
    });
  }, [result, stores, myStoreId]);

  const mismatchBanner =
    'mismatchNotice' in result && result.mismatchNotice ? (
      <div className="kz-scan-mismatch" role="status">
        <AlertTriangle size={18} />
        <span>{result.mismatchNotice}</span>
      </div>
    ) : null;

  if (result.kind === 'certificate') {
    const nominal = typeof result.data.nominal === 'number' ? result.data.nominal : 0;

    return (
      <div className="kz-scan-result-wrap">
        {mismatchBanner}
        <article className="kz-scan-result-card kz-scan-result-card--cert">
          <div className="kz-scan-result-header">
            <span className="kz-scan-type-label">
              <Gift size={16} />
              Подарочный сертификат
            </span>
            <span className="kz-scan-badge kz-scan-badge--success">
              <CheckCircle2 size={14} />
              Активен
            </span>
          </div>

          <div className="kz-scan-big-value kz-scan-big-value--green">
            {formatRub(nominal)}
          </div>

          <div className="kz-scan-meta-list">
            {result.data.label ? (
              <div className="kz-scan-meta-row">
                <span className="kz-scan-meta-key">Номинал</span>
                <span className="kz-scan-meta-val">{result.data.label}</span>
              </div>
            ) : null}
            <div className="kz-scan-meta-row">
              <span className="kz-scan-meta-key">Штрихкод</span>
              <span className="kz-scan-meta-val kz-scan-mono">
                {result.data.barcode}
              </span>
            </div>
          </div>

          <button
            type="button"
            className="kz-scan-btn kz-scan-btn--primary kz-scan-btn--full"
            onClick={() =>
              onOpenCalculator({
                certificateNominal: nominal,
                certificateBarcode: result.data.barcode,
              })
            }
          >
            <Calculator size={18} />
            <span>Посчитать к оплате</span>
          </button>
        </article>
      </div>
    );
  }

  if (result.kind === 'bonus') {
    const balance = typeof result.data.balance === 'number' ? Math.round(result.data.balance) : 0;
    const isZero = balance === 0;

    return (
      <div className="kz-scan-result-wrap">
        {mismatchBanner}
        <article className="kz-scan-result-card kz-scan-result-card--bonus">
          <div className="kz-scan-result-header">
            <span className="kz-scan-type-label">
              <Award size={16} />
              Бонусная карта
            </span>
            {result.data.tier ? (
              <span className={tierBadgeClass(result.data.tier)}>
                {result.data.tier}
              </span>
            ) : null}
          </div>

          {result.data.client_name ? (
            <h3 className="kz-scan-client-name">{result.data.client_name}</h3>
          ) : null}

          <div className="kz-scan-big-value">
            {balance.toLocaleString('ru-RU')}
            <span className="kz-scan-big-unit">{formatBonusWord(balance)}</span>
          </div>

          {isZero ? (
            <span className="kz-scan-zero-hint">
              <CheckCircle2 size={15} />
              Карта активна, бонусов пока нет
            </span>
          ) : null}

          <div className="kz-scan-meta-list">
            {result.data.card_number ? (
              <div className="kz-scan-meta-row">
                <span className="kz-scan-meta-key">Номер карты</span>
                <span className="kz-scan-meta-val kz-scan-mono">
                  {result.data.card_number}
                </span>
              </div>
            ) : null}
            {result.data.phone ? (
              <div className="kz-scan-meta-row">
                <span className="kz-scan-meta-key">Телефон</span>
                <span className="kz-scan-meta-val">
                  {formatPhonePretty(result.data.phone)}
                </span>
              </div>
            ) : null}
            {result.data.barcode ? (
              <div className="kz-scan-meta-row">
                <span className="kz-scan-meta-key">Штрихкод</span>
                <span className="kz-scan-meta-val kz-scan-mono">
                  {result.data.barcode}
                </span>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            className="kz-scan-btn kz-scan-btn--primary kz-scan-btn--full"
            onClick={() =>
              onOpenCalculator({
                bonusBalance: balance,
                cardNumber: result.data.card_number ?? undefined,
              })
            }
          >
            <Calculator size={18} />
            <span>Посчитать к оплате</span>
          </button>
        </article>
      </div>
    );
  }

  if (result.kind === 'product') {
    const { match } = result;
    const mainImage =
      match.product.images.find((img) => img.is_main) ?? match.product.images[0];
    const thumbUrl = mainImage?.url ? resolveMediaUrl(mainImage.url) : '';
    const imgFailed = Boolean(thumbUrl && failedUrl === thumbUrl);
    const brandAndArticle = [
      match.product.brand,
      match.product.article ? `арт. ${match.product.article}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const hasOldPrice =
      typeof match.product.old_price === 'number' &&
      match.product.old_price > match.product.price;
    const myWarehouse = warehouseMatrix.find((r) => r.isMine) ?? warehouseMatrix[0];
    const myStoreFree = myWarehouse?.scannedFree ?? 0;

    return (
      <div className="kz-scan-result-wrap">
        {mismatchBanner}
        <article className="kz-scan-result-card">
          <div className="kz-scan-product-hero">
            {thumbUrl && !imgFailed ? (
              <img
                src={thumbUrl}
                alt={match.product.name}
                className="kz-scan-product-hero-img"
                onError={() => setFailedUrl(thumbUrl)}
              />
            ) : (
              <div className="kz-scan-product-hero-fallback" aria-hidden="true">
                <Package size={40} strokeWidth={1.8} />
              </div>
            )}
          </div>

          <div className="kz-scan-result-header">
            <span className="kz-scan-type-label">
              <Package size={16} />
              Пара обуви · р. {match.size}
            </span>
            <span
              className={`kz-scan-badge ${
                myStoreFree > 0 ? 'kz-scan-badge--success' : 'kz-scan-badge--warn'
              }`}
            >
              {myStoreFree > 0 ? `У нас: ${myStoreFree} шт.` : 'У нас: нет'}
            </span>
          </div>

          <div className="kz-scan-meta-list">
            <div className="kz-scan-meta-row">
              <span className="kz-scan-meta-key">Модель</span>
              <span className="kz-scan-meta-val kz-scan-meta-val--strong">
                {match.product.name}
              </span>
            </div>
            {brandAndArticle ? (
              <div className="kz-scan-meta-row">
                <span className="kz-scan-meta-key">
                  {match.product.brand ? 'Бренд / артикул' : 'Артикул'}
                </span>
                <span className="kz-scan-meta-val">{brandAndArticle}</span>
              </div>
            ) : null}
            <div className="kz-scan-meta-row">
              <span className="kz-scan-meta-key">Цена</span>
              <span className="kz-scan-meta-val kz-scan-meta-val--price">
                <span>{formatRub(match.product.price)}</span>
                {hasOldPrice ? (
                  <span className="kz-scan-meta-old-price">
                    {formatRub(match.product.old_price!)}
                  </span>
                ) : null}
              </span>
            </div>
            <div className="kz-scan-meta-row">
              <span className="kz-scan-meta-key">Размер на коробке</span>
              <span className="kz-scan-meta-val">{match.size}</span>
            </div>
            <div className="kz-scan-meta-row">
              <span className="kz-scan-meta-key">Штрихкод</span>
              <span className="kz-scan-meta-val kz-scan-mono">{match.barcode}</span>
            </div>
          </div>

          {/* Matrix: all warehouses x all sizes */}
          <div className="kz-scan-matrix">
            <h4 className="kz-scan-matrix-title">Наличие по складам и размерам</h4>
            <div className="kz-scan-matrix-list">
              {warehouseMatrix.map((wh) => {
                const phoneHref = wh.phone ? formatTelHref(wh.phone) : '';
                const hasAnyStock = wh.sizes.some((s) => s.qtyFree > 0 || s.qtyAvailable > 0);
                const canCall = !wh.isMine && Boolean(phoneHref) && hasAnyStock;

                return (
                  <div
                    key={wh.storeId}
                    className={`kz-scan-wh-card${wh.isMine ? ' is-mine' : ''}`}
                  >
                    <div className="kz-scan-wh-head">
                      <span className="kz-scan-wh-name">{wh.storeName}</span>
                      {wh.isMine ? (
                        <span className="kz-scan-wh-badge">Мой магазин</span>
                      ) : canCall ? (
                        <a href={phoneHref} className="kz-scan-wh-call">
                          <Phone size={12} aria-hidden="true" />
                          <span>Позвонить</span>
                        </a>
                      ) : null}
                    </div>
                    {(wh.address || wh.workingHours) && (
                      <div className="kz-scan-wh-meta">
                        {[wh.address, wh.workingHours].filter(Boolean).join(' · ')}
                      </div>
                    )}
                    <div className="kz-scan-size-matrix">
                      {wh.sizes.map((sz) => {
                        const stateCls =
                          sz.qtyFree > 0
                            ? 'is-free'
                            : sz.reserved > 0
                              ? 'is-reserve'
                              : 'is-none';
                        return (
                          <button
                            key={sz.size}
                            type="button"
                            className={`kz-scan-size-cell ${stateCls}${
                              sz.isScanned ? ' is-scanned' : ''
                            }`}
                            onClick={() => onOpenProduct(match.product.id, sz.size)}
                            title={`${wh.storeName}, размер ${sz.size}: свободно ${sz.qtyFree}, резерв ${sz.reserved}`}
                          >
                            <span className="kz-scan-size-num">{sz.size}</span>
                            <span className="kz-scan-size-qty">
                              {sz.qtyFree > 0
                                ? sz.qtyFree
                                : sz.reserved > 0
                                  ? 'рез'
                                  : '—'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="kz-scan-matrix-legend">
              Зелёный — свободно · Жёлтый — резерв · Рамка — ваш размер
            </p>
          </div>

          <div className="kz-scan-action-stack">
            <button
              type="button"
              className="kz-scan-btn kz-scan-btn--primary kz-scan-btn--full"
              onClick={() => onOpenProduct(match.product.id, match.size)}
            >
              <ExternalLink size={18} />
              <span>Открыть карточку модели</span>
            </button>
            {onAddToFitting && (
              <button
                type="button"
                className={`kz-scan-btn kz-scan-btn--full ${
                  isInFitting?.(match.product.id, match.size)
                    ? 'kz-scan-btn--fitting-added'
                    : 'kz-scan-btn--secondary'
                }`}
                onClick={() =>
                  onAddToFitting({
                    product: match.product,
                    size: match.size,
                    storeName: match.storeName,
                    barcode: match.barcode,
                  })
                }
              >
                {isInFitting?.(match.product.id, match.size) ? (
                  <>
                    <Check size={18} />
                    <span>В списке на примерку</span>
                  </>
                ) : (
                  <>
                    <ShoppingBasket size={18} />
                    <span>На примерку (р. {match.size})</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              className="kz-scan-btn kz-scan-btn--secondary kz-scan-btn--full"
              onClick={() =>
                onOpenCalculator({
                  productPrice: match.product.price,
                  productName: match.product.name,
                })
              }
            >
              <Calculator size={18} />
              <span>Посчитать к оплате</span>
            </button>
          </div>
        </article>
      </div>
    );
  }

  if (result.kind === 'error') {
    return (
      <article className="kz-scan-result-card kz-scan-result-card--error" role="alert">
        <div className="kz-scan-result-header">
          <span className="kz-scan-type-label" style={{ color: '#dc2626' }}>
            {result.isNetwork ? <WifiOff size={16} /> : <AlertTriangle size={16} />}
            {result.isNetwork ? 'Ошибка связи' : 'Не удалось проверить'}
          </span>
        </div>
        <h3 className="kz-scan-result-title">
          {result.isNetwork ? 'Нет ответа от сервера' : 'Ошибка проверки'}
        </h3>
        <p className="kz-scan-result-desc">{result.message}</p>
        <button
          type="button"
          className="kz-scan-btn kz-scan-btn--primary kz-scan-btn--full"
          onClick={onRetry}
        >
          <RefreshCw size={18} />
          <span>Повторить</span>
        </button>
      </article>
    );
  }

  return (
    <article className="kz-scan-result-card" role="status">
      <div className="kz-scan-result-header">
        <span className="kz-scan-type-label">
          <SearchX size={16} />
          Ничего не найдено
        </span>
      </div>
      <h3 className="kz-scan-result-title">
        Код «{result.rawQuery || '—'}» не найден
      </h3>
      <p className="kz-scan-result-desc">{result.suggestion}</p>
    </article>
  );
}
