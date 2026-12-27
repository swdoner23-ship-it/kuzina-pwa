import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  Check,
  ChevronLeft,
  ChevronRight,
  ImageOff,
  Phone,
  ShoppingBasket,
  WifiOff,
  X,
} from 'lucide-react';
import { resolveMediaUrl } from '../../api/config.ts';
import type { ProductOut, StoreOut, StoreSizeStockOut } from '../../api/types.ts';
import {
  formatGender,
  formatPhoneHref,
  formatRub,
  formatSeason,
  getDiscountPercent,
  getSortedImages,
} from './catalogLabels.ts';

export interface ProductDetailSheetProps {
  open: boolean;
  product: ProductOut | null;
  stores: StoreOut[];
  myStoreId: string;
  initialSize?: string | null;
  fromCache?: boolean;
  loading?: boolean;
  error?: string | null;
  onClose: () => void;
  onOpenCalculator: (prefill: {
    productPrice?: number;
    productName?: string;
  }) => void;
  onAddToFitting?: (item: {
    product: ProductOut;
    size: string;
    storeName: string;
    barcode?: string | null;
  }) => void;
  isInFitting?: (productId: string, size: string) => boolean;
}

interface EnrichedStoreStock extends StoreSizeStockOut {
  address?: string | null;
  working_hours?: string | null;
  phone?: string | null;
  isMine: boolean;
}

export function ProductDetailSheet({
  open,
  product,
  stores,
  myStoreId,
  initialSize,
  fromCache = false,
  loading = false,
  error = null,
  onClose,
  onOpenCalculator,
  onAddToFitting,
  isInFitting,
}: ProductDetailSheetProps) {
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [stockView, setStockView] = useState<'size' | 'matrix'>('size');
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const trackRef = useRef<HTMLDivElement | null>(null);
  const initializedForRef = useRef<string | null>(null);

  const sortedImages = useMemo(
    () => (product ? getSortedImages(product.images) : []),
    [product],
  );

  // Lock body scroll and listen for Escape while open
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  // Reset gallery & pick initial size when a new product is opened
  useEffect(() => {
    if (!open) {
      initializedForRef.current = null;
      return;
    }
    if (!product) return;

    const initKey = `${product.id}::${initialSize ?? ''}`;
    if (initializedForRef.current === initKey) return;
    initializedForRef.current = initKey;

    setActiveImageIndex(0);
    setFailedImages({});
    if (trackRef.current) {
      trackRef.current.scrollTo({ left: 0, behavior: 'auto' });
    }

    const sizes = product.sizes;
    if (initialSize && sizes.some((s) => s.size === initialSize)) {
      setSelectedSize(initialSize);
    } else if (sizes.length > 0) {
      const firstFree = sizes.find((s) => s.total_free > 0);
      setSelectedSize((firstFree ?? sizes[0]).size);
    } else {
      setSelectedSize('');
    }
  }, [open, product, initialSize]);

  // Keep selectedSize valid if product refreshes with a different size list
  useEffect(() => {
    if (!product || product.sizes.length === 0) return;
    if (selectedSize && product.sizes.some((s) => s.size === selectedSize)) {
      return;
    }
    if (initialSize && product.sizes.some((s) => s.size === initialSize)) {
      setSelectedSize(initialSize);
      return;
    }
    const firstFree = product.sizes.find((s) => s.total_free > 0);
    setSelectedSize((firstFree ?? product.sizes[0]).size);
  }, [product, selectedSize, initialSize]);

  const activeSizeGroup = useMemo(() => {
    if (!product) return null;
    return product.sizes.find((s) => s.size === selectedSize) ?? null;
  }, [product, selectedSize]);

  const storeMap = useMemo(() => {
    const map = new Map<string, StoreOut>();
    for (const store of stores) {
      map.set(store.id, store);
    }
    return map;
  }, [stores]);

  const enrichedStocks = useMemo<EnrichedStoreStock[]>(() => {
    const stockByStore = new Map<string, StoreSizeStockOut>();
    if (activeSizeGroup) {
      for (const st of activeSizeGroup.stores) {
        stockByStore.set(st.store_id, st);
      }
    }

    const combined: EnrichedStoreStock[] = [];
    const seen = new Set<string>();

    // First include all stores known from the size group
    for (const [storeId, stock] of stockByStore.entries()) {
      const info = storeMap.get(storeId);
      combined.push({
        ...stock,
        store_name: info?.name || stock.store_name,
        address: info?.address ?? null,
        working_hours: info?.working_hours ?? null,
        phone: info?.phone ?? null,
        isMine: Boolean(myStoreId && storeId === myStoreId),
      });
      seen.add(storeId);
    }

    // Include remaining known active stores as out-of-stock so seller sees full network picture
    for (const store of stores) {
      if (seen.has(store.id)) continue;
      if (store.is_active === false) continue;
      combined.push({
        store_id: store.id,
        store_name: store.name,
        qty_available: 0,
        qty_free: 0,
        barcode: null,
        address: store.address ?? null,
        working_hours: store.working_hours ?? null,
        phone: store.phone ?? null,
        isMine: Boolean(myStoreId && store.id === myStoreId),
      });
    }

    return combined.sort((a, b) => {
      if (a.isMine !== b.isMine) return a.isMine ? -1 : 1;
      const aFree = a.qty_free > 0 ? 1 : 0;
      const bFree = b.qty_free > 0 ? 1 : 0;
      if (aFree !== bFree) return bFree - aFree;
      const aAvail = a.qty_available > 0 ? 1 : 0;
      const bAvail = b.qty_available > 0 ? 1 : 0;
      if (aAvail !== bAvail) return bAvail - aAvail;
      return a.store_name.localeCompare(b.store_name, 'ru');
    });
  }, [activeSizeGroup, storeMap, stores, myStoreId]);

  const warehouseMatrix = useMemo(() => {
    if (!product) return [];
    const storeIds = new Set<string>();
    for (const st of stores) {
      if (st.is_active !== false) storeIds.add(st.id);
    }
    for (const sizeGroup of product.sizes) {
      for (const st of sizeGroup.stores) {
        storeIds.add(st.store_id);
      }
    }

    const rows = Array.from(storeIds).map((storeId) => {
      const info = storeMap.get(storeId);
      let storeName = info?.name ?? storeId;
      const sizes = product.sizes.map((sizeGroup) => {
        const entry = sizeGroup.stores.find((st) => st.store_id === storeId);
        if (entry?.store_name && !info?.name) {
          storeName = entry.store_name;
        }
        const qtyFree = entry?.qty_free ?? 0;
        const qtyAvailable = entry?.qty_available ?? 0;
        const reserved = Math.max(0, qtyAvailable - qtyFree);
        return {
          size: sizeGroup.size,
          qtyFree,
          qtyAvailable,
          reserved,
        };
      });
      sizes.sort((a, b) => Number(a.size) - Number(b.size) || a.size.localeCompare(b.size));
      return {
        storeId,
        storeName,
        address: info?.address ?? null,
        workingHours: info?.working_hours ?? null,
        phone: info?.phone ?? null,
        isMine: Boolean(myStoreId && storeId === myStoreId),
        sizes,
      };
    });

    return rows.sort((a, b) => {
      if (a.isMine !== b.isMine) return a.isMine ? -1 : 1;
      const aFree = a.sizes.some((s) => s.qtyFree > 0) ? 1 : 0;
      const bFree = b.sizes.some((s) => s.qtyFree > 0) ? 1 : 0;
      if (aFree !== bFree) return bFree - aFree;
      return a.storeName.localeCompare(b.storeName, 'ru');
    });
  }, [product, stores, storeMap, myStoreId]);

  if (!open) return null;

  const discount = product
    ? getDiscountPercent(product.price, product.old_price)
    : null;

  const scrollToImage = (index: number) => {
    const track = trackRef.current;
    if (!track) return;
    const clamped = Math.max(0, Math.min(index, sortedImages.length - 1));
    setActiveImageIndex(clamped);
    track.scrollTo({
      left: clamped * track.clientWidth,
      behavior: 'smooth',
    });
  };

  const handleGalleryScroll = () => {
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    const nextIdx = Math.round(track.scrollLeft / track.clientWidth);
    if (nextIdx !== activeImageIndex) {
      setActiveImageIndex(
        Math.max(0, Math.min(nextIdx, sortedImages.length - 1)),
      );
    }
  };

  const handleImageError = (id: string) => {
    setFailedImages((prev) => ({ ...prev, [id]: true }));
  };

  return (
    <div
      className="kz-cat-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={product?.name ?? 'Карточка модели'}
      onClick={onClose}
    >
      <div
        className="kz-cat-sheet"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="kz-cat-sheet-header">
          <h2 className="kz-cat-sheet-title">
            {product ? product.article : 'Загрузка модели'}
          </h2>
          <button
            type="button"
            className="kz-cat-sheet-close"
            onClick={onClose}
            aria-label="Закрыть карточку"
          >
            <X size={20} />
          </button>
        </div>

        <div className="kz-cat-sheet-scroll">
          {fromCache && (
            <div style={{ padding: '10px 12px 0' }}>
              <div className="kz-cat-cache-pill">
                <WifiOff size={16} aria-hidden="true" />
                <span>Данные из кэша — остатки могли обновиться</span>
              </div>
            </div>
          )}

          {error && !product && (
            <div className="kz-cat-sheet-error">{error}</div>
          )}

          {loading && !product && (
            <div className="kz-cat-sheet-loading">
              Загружаем информацию о модели…
            </div>
          )}

          {product && (
            <>
              {/* Swipeable photo gallery */}
              <div className="kz-cat-gallery">
                <div
                  ref={trackRef}
                  className="kz-cat-gallery-track"
                  onScroll={handleGalleryScroll}
                >
                  {sortedImages.length > 0 ? (
                    sortedImages.map((img) => {
                      const resolvedUrl = resolveMediaUrl(img.url);
                      const isBroken =
                        !resolvedUrl || Boolean(failedImages[img.id]);
                      return (
                        <div key={img.id} className="kz-cat-gallery-slide">
                          {isBroken ? (
                            <div className="kz-cat-img-placeholder">
                              <ImageOff size={32} aria-hidden="true" />
                              <span>Фото недоступно</span>
                            </div>
                          ) : (
                            <img
                              src={resolvedUrl}
                              alt={product.name}
                              className="kz-cat-gallery-img"
                              onError={() => handleImageError(img.id)}
                            />
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <div className="kz-cat-gallery-slide">
                      <div className="kz-cat-img-placeholder">
                        <ImageOff size={32} aria-hidden="true" />
                        <span>Нет фото</span>
                      </div>
                    </div>
                  )}
                </div>

                {sortedImages.length > 1 && (
                  <>
                    <button
                      type="button"
                      className="kz-cat-gallery-nav is-prev"
                      onClick={() => scrollToImage(activeImageIndex - 1)}
                      disabled={activeImageIndex <= 0}
                      aria-label="Предыдущее фото"
                    >
                      <ChevronLeft size={20} />
                    </button>
                    <button
                      type="button"
                      className="kz-cat-gallery-nav is-next"
                      onClick={() => scrollToImage(activeImageIndex + 1)}
                      disabled={activeImageIndex >= sortedImages.length - 1}
                      aria-label="Следующее фото"
                    >
                      <ChevronRight size={20} />
                    </button>
                    <div className="kz-cat-gallery-dots" role="tablist">
                      {sortedImages.map((img, idx) => (
                        <button
                          key={img.id}
                          type="button"
                          role="tab"
                          aria-selected={idx === activeImageIndex}
                          aria-label={`Фото ${idx + 1}`}
                          className={`kz-cat-gallery-dot${
                            idx === activeImageIndex ? ' is-active' : ''
                          }`}
                          onClick={() => scrollToImage(idx)}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Price & core attributes */}
              <div className="kz-cat-detail-card">
                <div className="kz-cat-detail-price-row">
                  <span className="kz-cat-detail-price">
                    {formatRub(product.price)}
                  </span>
                  {product.old_price && product.old_price > product.price && (
                    <span className="kz-cat-detail-old-price">
                      {formatRub(product.old_price)}
                    </span>
                  )}
                  {discount !== null && (
                    <span className="kz-cat-detail-discount">-{discount}%</span>
                  )}
                </div>

                <h3 className="kz-cat-detail-name">{product.name}</h3>

                <div className="kz-cat-detail-attrs">
                  <div className="kz-cat-attr">
                    <span className="kz-cat-attr-label">Бренд</span>
                    <span className="kz-cat-attr-value">
                      {product.brand || '—'}
                    </span>
                  </div>
                  <div className="kz-cat-attr">
                    <span className="kz-cat-attr-label">Артикул</span>
                    <span className="kz-cat-attr-value">{product.article}</span>
                  </div>
                  <div className="kz-cat-attr">
                    <span className="kz-cat-attr-label">Пол</span>
                    <span className="kz-cat-attr-value">
                      {formatGender(product.gender) || '—'}
                    </span>
                  </div>
                  <div className="kz-cat-attr">
                    <span className="kz-cat-attr-label">Сезон</span>
                    <span className="kz-cat-attr-value">
                      {formatSeason(product.season) || '—'}
                    </span>
                  </div>
                  <div className="kz-cat-attr">
                    <span className="kz-cat-attr-label">Цвет</span>
                    <span className="kz-cat-attr-value">
                      {product.color || '—'}
                    </span>
                  </div>
                  <div className="kz-cat-attr">
                    <span className="kz-cat-attr-label">Материал</span>
                    <span className="kz-cat-attr-value">
                      {product.material || '—'}
                    </span>
                  </div>
                </div>

                {product.description && (
                  <p className="kz-cat-detail-desc">{product.description}</p>
                )}
              </div>

              {/* Size picker */}
              <div className="kz-cat-detail-card">
                <h4 className="kz-cat-section-title">Размер</h4>
                {product.sizes.length === 0 ? (
                  <span className="kz-cat-size-tag-empty">
                    Размеры для этой модели не найдены
                  </span>
                ) : (
                  <div className="kz-cat-detail-sizes">
                    {product.sizes.map((sizeGroup) => {
                      const isActive = sizeGroup.size === selectedSize;
                      const isEmpty = sizeGroup.total_free <= 0;
                      const myRow = myStoreId
                        ? sizeGroup.stores.find((st) => st.store_id === myStoreId)
                        : undefined;
                      const myFree = myRow?.qty_free ?? 0;
                      return (
                        <button
                          key={sizeGroup.size}
                          type="button"
                          className={`kz-cat-detail-size-pill${
                            isActive ? ' is-active' : ''
                          }${isEmpty ? ' is-empty' : ''}`}
                          onClick={() => setSelectedSize(sizeGroup.size)}
                        >
                          <span className="kz-cat-detail-size-num">
                            {sizeGroup.size}
                          </span>
                          <span
                            className={`kz-cat-detail-size-qty${
                              isEmpty
                                ? ' is-zero'
                                : myFree > 0
                                  ? ' is-mine-ok'
                                  : ''
                            }`}
                          >
                            {myFree > 0
                              ? `у нас: ${myFree}`
                              : sizeGroup.total_free > 0
                                ? `сеть: ${sizeGroup.total_free}`
                                : 'нет'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Network stock */}
              <div className="kz-cat-detail-card">
                <div className="kz-cat-stock-header">
                  <h4 className="kz-cat-section-title">
                    Наличие по магазинам сети
                  </h4>
                  <div className="kz-cat-stock-tabs" role="tablist" aria-label="Режим просмотра остатков">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={stockView === 'size'}
                      className={`kz-cat-stock-tab${stockView === 'size' ? ' is-active' : ''}`}
                      onClick={() => setStockView('size')}
                    >
                      {selectedSize ? `Размер ${selectedSize}` : 'По размеру'}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={stockView === 'matrix'}
                      className={`kz-cat-stock-tab${stockView === 'matrix' ? ' is-active' : ''}`}
                      onClick={() => setStockView('matrix')}
                    >
                      Все склады × размеры
                    </button>
                  </div>
                </div>
                {error && <div className="kz-cat-sheet-error">{error}</div>}
                {loading && (
                  <div className="kz-cat-store-meta">
                    Обновляем остатки по всей сети…
                  </div>
                )}

                {stockView === 'matrix' ? (
                  <>
                    <div className="kz-cat-store-list">
                      {warehouseMatrix.map((wh) => {
                        const phoneHref = wh.phone ? formatPhoneHref(wh.phone) : '';
                        const hasAny = wh.sizes.some((s) => s.qtyFree > 0 || s.qtyAvailable > 0);
                        const canCall = !wh.isMine && Boolean(phoneHref) && hasAny;
                        return (
                          <div
                            key={wh.storeId}
                            className={`kz-cat-store-row${wh.isMine ? ' is-mine' : ''}`}
                          >
                            <div className="kz-cat-store-head">
                              <span className="kz-cat-store-name">{wh.storeName}</span>
                              {wh.isMine ? (
                                <span className="kz-cat-my-badge">Мой магазин</span>
                              ) : canCall ? (
                                <a href={phoneHref} className="kz-cat-call-btn kz-cat-call-btn-sm">
                                  <Phone size={13} aria-hidden="true" />
                                  <span>Позвонить</span>
                                </a>
                              ) : null}
                            </div>
                            {(wh.address || wh.workingHours) && (
                              <div className="kz-cat-store-meta">
                                {[wh.address, wh.workingHours].filter(Boolean).join(' · ')}
                              </div>
                            )}
                            <div className="kz-cat-matrix-sizes">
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
                                    className={`kz-cat-matrix-cell ${stateCls}${
                                      sz.size === selectedSize ? ' is-selected' : ''
                                    }`}
                                    onClick={() => setSelectedSize(sz.size)}
                                  >
                                    <span className="kz-cat-matrix-num">{sz.size}</span>
                                    <span className="kz-cat-matrix-qty">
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
                    <div className="kz-cat-store-meta">
                      Зелёный — свободно · Жёлтый — резерв · Рамка — выбранный размер
                    </div>
                  </>
                ) : enrichedStocks.length === 0 ? (
                  <div className="kz-cat-store-meta">
                    Нет данных по магазинам для выбранного размера.
                  </div>
                ) : (
                  <div className="kz-cat-store-list">
                    {enrichedStocks.map((row) => {
                      const reserved = Math.max(
                        0,
                        row.qty_available - row.qty_free,
                      );
                      const phoneHref = row.phone
                        ? formatPhoneHref(row.phone)
                        : '';
                      const canCall =
                        !row.isMine &&
                        Boolean(phoneHref) &&
                        (row.qty_free > 0 || row.qty_available > 0);

                      return (
                        <div
                          key={row.store_id}
                          className={`kz-cat-store-row${
                            row.isMine ? ' is-mine' : ''
                          }`}
                        >
                          <div className="kz-cat-store-head">
                            <span className="kz-cat-store-name">
                              {row.store_name}
                            </span>
                            {row.isMine && (
                              <span className="kz-cat-my-badge">
                                Мой магазин
                              </span>
                            )}
                          </div>

                          {(row.address || row.working_hours) && (
                            <div className="kz-cat-store-meta">
                              {[row.address, row.working_hours]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          )}

                          <div className="kz-cat-stock-badges">
                            {row.qty_free > 0 && (
                              <span className="kz-cat-badge-free">
                                Свободно: {row.qty_free} шт
                              </span>
                            )}
                            {reserved > 0 && (
                              <span className="kz-cat-badge-reserve">
                                В резерве: {reserved} шт
                              </span>
                            )}
                            {row.qty_available === 0 && (
                              <span className="kz-cat-badge-none">
                                Нет в наличии
                              </span>
                            )}
                          </div>

                          {(row.barcode || canCall) && (
                            <div className="kz-cat-store-footer">
                              <span className="kz-cat-barcode-note">
                                {row.barcode
                                  ? `ШК коробки: ${row.barcode}`
                                  : ''}
                              </span>
                              {canCall && (
                                <a
                                  href={phoneHref}
                                  className="kz-cat-call-btn"
                                >
                                  <Phone size={15} aria-hidden="true" />
                                  <span>Позвонить</span>
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {product && (
          <div className="kz-cat-sheet-footer">
            {onAddToFitting && selectedSize && (() => {
              const myEntry = enrichedStocks.find((s) => s.isMine) ?? enrichedStocks[0];
              const added = Boolean(isInFitting?.(product.id, selectedSize));
              return (
                <button
                  type="button"
                  className={`kz-cat-fit-btn${added ? ' is-added' : ''}`}
                  onClick={() =>
                    onAddToFitting({
                      product,
                      size: selectedSize,
                      storeName: myEntry?.store_name ?? '',
                      barcode: myEntry?.barcode ?? null,
                    })
                  }
                >
                  {added ? (
                    <Check size={18} aria-hidden="true" />
                  ) : (
                    <ShoppingBasket size={18} aria-hidden="true" />
                  )}
                  <span>{added ? 'В примерке' : 'На примерку'}</span>
                </button>
              );
            })()}
            <button
              type="button"
              className="kz-cat-cta-btn"
              onClick={() =>
                onOpenCalculator({
                  productPrice: product.price,
                  productName: product.name,
                })
              }
            >
              <Calculator size={18} aria-hidden="true" />
              <span>К оплате</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
