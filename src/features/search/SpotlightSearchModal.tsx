import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Barcode,
  Calculator,
  Check,
  ExternalLink,
  Loader2,
  Package,
  Search,
  SearchX,
  ShoppingBasket,
  X,
} from 'lucide-react';
import { resolveMediaUrl } from '../../api/config.ts';
import {
  fetchAllCatalogForCache,
  fetchCatalog,
} from '../../api/skladariumApi.ts';
import { initOfflineCache, loadCatalogCache } from '../../api/offlineCache.ts';
import type { ProductOut, StoreOut } from '../../api/types.ts';
import { formatRub, formatSeason, getSortedImages } from '../catalog/catalogLabels.ts';
import './spotlightSearch.css';

export interface SpotlightSearchModalProps {
  open: boolean;
  stores: StoreOut[];
  myStoreId: string;
  onClose: () => void;
  onOpenProduct: (productId: string, size?: string) => void;
  onOpenCalculator: (prefill: { productPrice?: number; productName?: string }) => void;
  onAddToFitting?: (item: {
    product: ProductOut;
    size: string;
    storeName: string;
    barcode?: string | null;
  }) => void;
  isInFitting?: (productId: string, size: string) => boolean;
}

interface SearchHit {
  product: ProductOut;
  matchedBarcode?: string;
  matchedSize?: string;
  matchedStoreName?: string;
  score: number;
}

const QUICK_HINTS = ['Milano', 'Taiga', 'KZ-FD-201', '4600053702001'];

function matchProductsLocally(products: ProductOut[], rawQuery: string): SearchHit[] {
  const q = rawQuery.trim().toLowerCase();
  const qCompact = q.replace(/\s+/g, '');
  const isDigitsOnly = /^\d{4,}$/.test(qCompact);
  const hits: SearchHit[] = [];

  for (const product of products) {
    let bestScore = 0;
    let matchedBarcode: string | undefined;
    let matchedSize: string | undefined;
    let matchedStoreName: string | undefined;

    // 1. Check box barcodes across all sizes & warehouses
    if (qCompact.length >= 4) {
      for (const sizeGroup of product.sizes) {
        for (const st of sizeGroup.stores) {
          const bc = st.barcode?.trim().toLowerCase() ?? '';
          if (!bc) continue;
          if (bc === qCompact) {
            bestScore = Math.max(bestScore, 100);
            matchedBarcode = st.barcode ?? undefined;
            matchedSize = sizeGroup.size;
            matchedStoreName = st.store_name;
          } else if (bc.includes(qCompact)) {
            bestScore = Math.max(bestScore, 80);
            matchedBarcode = st.barcode ?? undefined;
            matchedSize = sizeGroup.size;
            matchedStoreName = st.store_name;
          }
        }
      }
    }

    // 2. Check article, name, brand, color
    const article = product.article.toLowerCase();
    const name = product.name.toLowerCase();
    const brand = (product.brand ?? '').toLowerCase();
    const color = (product.color ?? '').toLowerCase();

    if (article === qCompact) bestScore = Math.max(bestScore, 95);
    else if (article.includes(qCompact)) bestScore = Math.max(bestScore, 75);

    if (name.includes(q)) bestScore = Math.max(bestScore, 70);
    if (brand.includes(q)) bestScore = Math.max(bestScore, 55);
    if (color.includes(q)) bestScore = Math.max(bestScore, 50);

    // 3. Multi-word match across combined text
    if (bestScore === 0 && !isDigitsOnly) {
      const tokens = q.split(/\s+/).filter(Boolean);
      const hay = `${name} ${article} ${brand} ${color} ${product.material ?? ''}`.toLowerCase();
      if (tokens.length > 1 && tokens.every((t) => hay.includes(t))) {
        bestScore = 60;
      }
    }

    if (bestScore > 0) {
      hits.push({
        product,
        matchedBarcode,
        matchedSize,
        matchedStoreName,
        score: bestScore,
      });
    }
  }

  return hits.sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name, 'ru'));
}

export function SpotlightSearchModal({
  open,
  stores,
  myStoreId,
  onClose,
  onOpenProduct,
  onOpenCalculator,
  onAddToFitting,
  isInFitting,
}: SpotlightSearchModalProps) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchedOnce, setSearchedOnce] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const inputRef = useRef<HTMLInputElement | null>(null);
  const seqRef = useRef(0);

  const myStoreName = useMemo(
    () => stores.find((s) => s.id === myStoreId)?.name ?? '',
    [stores, myStoreId],
  );

  // Focus input & Escape handler when opened
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  // Reset state on close
  useEffect(() => {
    if (!open) {
      seqRef.current += 1;
      setQuery('');
      setHits([]);
      setLoading(false);
      setSearchedOnce(false);
    }
  }, [open]);

  // Debounced live search across local cache (including barcodes) + live API
  useEffect(() => {
    if (!open) return;
    const cleaned = query.trim();
    if (!cleaned) {
      seqRef.current += 1;
      setHits([]);
      setLoading(false);
      setSearchedOnce(false);
      return;
    }

    const seq = ++seqRef.current;
    setLoading(true);

    const timer = window.setTimeout(async () => {
      try {
        let localProducts = loadCatalogCache()?.items ?? [];
        if (localProducts.length === 0) {
          await initOfflineCache();
          if (seq !== seqRef.current) return;
          localProducts = loadCatalogCache()?.items ?? [];
        }

        // Immediate local match (covers barcode & offline instant UX)
        const immediateHits = matchProductsLocally(localProducts, cleaned);
        if (seq !== seqRef.current) return;
        if (immediateHits.length > 0) {
          setHits(immediateHits.slice(0, 12));
          setSearchedOnce(true);
        }

        // If cache is empty and looks like barcode/article digits, warm full catalog once
        if (
          localProducts.length === 0 &&
          /^\d{4,}$/.test(cleaned.replace(/\s+/g, '')) &&
          (typeof navigator === 'undefined' || navigator.onLine !== false)
        ) {
          try {
            const full = await fetchAllCatalogForCache();
            localProducts = full.data;
          } catch {
            // Keep empty
          }
        }

        const mergedMap = new Map<string, SearchHit>();
        for (const h of matchProductsLocally(localProducts, cleaned)) {
          mergedMap.set(h.product.id, h);
        }

        // Live API text search for freshest prices & names
        const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
        if (!isOfflineNow && !/^\d{6,}$/.test(cleaned.replace(/\s+/g, ''))) {
          try {
            const apiRes = await fetchCatalog({ search: cleaned, limit: 20 });
            if (seq !== seqRef.current) return;
            for (const prod of apiRes.data.items) {
              const existing = mergedMap.get(prod.id);
              if (existing) {
                mergedMap.set(prod.id, { ...existing, product: prod });
              } else {
                mergedMap.set(prod.id, { product: prod, score: 65 });
              }
            }
          } catch {
            // Offline or timeout — rely on local cache results
          }
        }

        if (seq !== seqRef.current) return;
        const finalHits = Array.from(mergedMap.values())
          .sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name, 'ru'))
          .slice(0, 12);
        setHits(finalHits);
        setSearchedOnce(true);
      } finally {
        if (seq === seqRef.current) {
          setLoading(false);
        }
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
    };
  }, [open, query]);

  if (!open) return null;

  const hasQuery = query.trim().length > 0;

  return (
    <div
      className="kz-spot-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Поиск товаров"
      onClick={onClose}
    >
      <div className="kz-spot-shell" onClick={(e) => e.stopPropagation()}>
        <div className="kz-spot-input-bar">
          <span className="kz-spot-search-icon" aria-hidden="true">
            {loading ? (
              <Loader2 size={20} strokeWidth={2.2} className="kz-spin" />
            ) : (
              <Search size={20} strokeWidth={2.2} />
            )}
          </span>
          <input
            ref={inputRef}
            type="search"
            className="kz-spot-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Название, артикул или штрихкод…"
            aria-label="Поиск по названию, артикулу или штрихкоду"
            autoComplete="off"
            spellCheck={false}
          />
          {hasQuery && (
            <button
              type="button"
              className="kz-spot-clear-btn"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Очистить поиск"
            >
              Очистить
            </button>
          )}
          <button
            type="button"
            className="kz-spot-close-btn"
            onClick={onClose}
            aria-label="Закрыть поиск"
          >
            <X size={18} strokeWidth={2} />
          </button>
        </div>

        {!hasQuery && (
          <div className="kz-spot-hints">
            <div className="kz-spot-hint-chips">
              {QUICK_HINTS.map((hint) => (
                <button
                  key={hint}
                  type="button"
                  className="kz-spot-hint-chip"
                  onClick={() => {
                    setQuery(hint);
                    inputRef.current?.focus();
                  }}
                >
                  {hint}
                </button>
              ))}
            </div>
            <span className="kz-spot-esc-hint">Esc — закрыть</span>
          </div>
        )}

        {/* Expanding downward results panel */}
        <div
          className={`kz-spot-results-wrap${hasQuery ? ' is-open' : ''}`}
          aria-live="polite"
        >
          <div className="kz-spot-results-inner">
            <div className="kz-spot-results-scroll">
              {loading && hits.length === 0 && (
                <div className="kz-spot-loading" role="status">
                  <div className="kz-spot-loading-head">
                    <Loader2 size={15} className="kz-spin" />
                    <span>Ищем товары…</span>
                  </div>
                  <div className="kz-spot-skeleton" />
                  <div className="kz-spot-skeleton" />
                </div>
              )}

              {!loading && searchedOnce && hits.length === 0 && (
                <div className="kz-spot-empty" role="status">
                  <SearchX size={28} strokeWidth={1.8} />
                  <h3 className="kz-spot-empty-title">
                    По запросу «{query.trim()}» ничего не найдено
                  </h3>
                  <p className="kz-spot-empty-sub">
                    Проверьте название, артикул (например, KZ-FD-201) или штрихкод коробки.
                  </p>
                  <button
                    type="button"
                    className="kz-spot-empty-btn"
                    onClick={() => {
                      setQuery('');
                      inputRef.current?.focus();
                    }}
                  >
                    Очистить
                  </button>
                </div>
              )}

              {hits.length > 0 && (
                <>
                  <div className="kz-spot-meta">
                    <span>Найдено: {hits.length}</span>
                    {loading && <span>Обновляем…</span>}
                  </div>
                  {hits.map((hit) => {
                    const { product } = hit;
                    const sortedImgs = getSortedImages(product.images);
                    const mainImg = sortedImgs[0];
                    const thumbUrl = mainImg ? resolveMediaUrl(mainImg.url) : '';
                    const broken = !thumbUrl || Boolean(failedImages[product.id]);

                    const myStoreSizes = new Set<string>();
                    for (const sg of product.sizes) {
                      if (sg.stores.some((st) => st.store_id === myStoreId && st.qty_free > 0)) {
                        myStoreSizes.add(sg.size);
                      }
                    }
                    const hasInMine = myStoreSizes.size > 0;
                    const defaultSize =
                      hit.matchedSize ??
                      product.sizes.find((sg) => myStoreSizes.has(sg.size))?.size ??
                      product.available_sizes[0] ??
                      product.sizes[0]?.size ??
                      '';
                    const addedToFit = Boolean(
                      defaultSize && isInFitting?.(product.id, defaultSize),
                    );
                    const myBarcode =
                      hit.matchedBarcode ??
                      product.sizes
                        .find((sg) => sg.size === defaultSize)
                        ?.stores.find((st) => st.store_id === myStoreId)?.barcode ??
                      null;

                    return (
                      <article
                        key={product.id}
                        className="kz-spot-item"
                      >
                        <button
                          type="button"
                          className="kz-spot-item-main"
                          onClick={() => {
                            onClose();
                            onOpenProduct(product.id, hit.matchedSize ?? (defaultSize || undefined));
                          }}
                        >
                          {broken ? (
                            <span className="kz-spot-item-thumb-fallback" aria-hidden="true">
                              <Package size={22} />
                            </span>
                          ) : (
                            <img
                              src={thumbUrl}
                              alt={product.name}
                              className="kz-spot-item-thumb"
                              onError={() =>
                                setFailedImages((prev) => ({
                                  ...prev,
                                  [product.id]: true,
                                }))
                              }
                            />
                          )}

                          <div className="kz-spot-item-info">
                            <h3 className="kz-spot-item-title">{product.name}</h3>
                            <div className="kz-spot-item-sub">
                              {[product.article, product.brand, product.color]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                            <div className="kz-spot-item-price-row">
                              <span className="kz-spot-item-price">
                                {formatRub(product.price)}
                              </span>
                              {product.old_price && product.old_price > product.price && (
                                <span className="kz-spot-item-old-price">
                                  {formatRub(product.old_price)}
                                </span>
                              )}
                              <span
                                className={`kz-spot-stock-badge ${
                                  hasInMine ? 'is-mine' : 'is-other'
                                }`}
                              >
                                {hasInMine ? 'У нас' : 'Другие филиалы'}
                              </span>
                            </div>
                          </div>
                        </button>

                        {/* Additional info block revealed under each result */}
                        <div className="kz-spot-item-extra">
                          <div className="kz-spot-extra-line">
                            {product.material && <span>{product.material}</span>}
                            {product.season && <span>· {formatSeason(product.season)}</span>}
                            {hit.matchedBarcode && (
                              <span className="kz-spot-barcode-match">
                                <Barcode size={12} aria-hidden="true" />
                                {hit.matchedBarcode}
                                {hit.matchedSize ? ` · р. ${hit.matchedSize}` : ''}
                              </span>
                            )}
                          </div>

                          {product.available_sizes.length > 0 && (
                            <div className="kz-spot-sizes">
                              {product.available_sizes.map((sz) => (
                                <button
                                  key={sz}
                                  type="button"
                                  className={`kz-spot-size-chip${
                                    myStoreSizes.has(sz) ? ' is-mine' : ''
                                  }${hit.matchedSize === sz ? ' is-matched' : ''}`}
                                  onClick={() => {
                                    onClose();
                                    onOpenProduct(product.id, sz);
                                  }}
                                >
                                  {sz}
                                </button>
                              ))}
                            </div>
                          )}

                          <div className="kz-spot-item-actions">
                            <button
                              type="button"
                              className="kz-spot-act-btn is-primary"
                              onClick={() => {
                                onClose();
                                onOpenProduct(product.id, hit.matchedSize ?? (defaultSize || undefined));
                              }}
                            >
                              <ExternalLink size={14} strokeWidth={2} />
                              <span>Карточка</span>
                            </button>

                            {onAddToFitting && defaultSize ? (
                              <button
                                type="button"
                                className={`kz-spot-act-btn${addedToFit ? ' is-added' : ''}`}
                                onClick={() =>
                                  onAddToFitting({
                                    product,
                                    size: defaultSize,
                                    storeName: hit.matchedStoreName ?? myStoreName,
                                    barcode: myBarcode,
                                  })
                                }
                              >
                                {addedToFit ? (
                                  <Check size={14} strokeWidth={2.4} />
                                ) : (
                                  <ShoppingBasket size={14} strokeWidth={2} />
                                )}
                                <span>{addedToFit ? 'В списке' : 'Примерка'}</span>
                              </button>
                            ) : null}

                            <button
                              type="button"
                              className="kz-spot-act-btn"
                              onClick={() => {
                                onClose();
                                onOpenCalculator({
                                  productPrice: product.price,
                                  productName: product.name,
                                });
                              }}
                            >
                              <Calculator size={14} strokeWidth={2} />
                              <span>Расчёт</span>
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
