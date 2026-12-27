import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  ImageOff,
  RotateCcw,
  Search,
  WifiOff,
  X,
} from 'lucide-react';
import { resolveMediaUrl } from '../../api/config.ts';
import {
  DEFAULT_TIMEOUT_MS,
  fetchCatalog,
  fetchProductById,
} from '../../api/skladariumApi.ts';
import { initOfflineCache, loadCatalogCache } from '../../api/offlineCache.ts';
import type { ProductOut, StoreOut } from '../../api/types.ts';
import {
  GENDER_OPTIONS,
  SEASON_OPTIONS,
  SIZE_OPTIONS,
  formatRub,
  getDiscountPercent,
  getSortedImages,
  pluralModels,
} from './catalogLabels.ts';
import { FilterChipStrip } from './FilterChipStrip.tsx';
import { ProductDetailSheet } from './ProductDetailSheet.tsx';
import './catalog.css';

export interface CatalogScreenProps {
  stores: StoreOut[];
  myStoreId: string;
  initialProductId?: string | null;
  initialProductSize?: string | null;
  onClearInitialProduct?: () => void;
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
  onNetworkState?: (online: boolean, fromCache: boolean) => void;
  reloadToken?: number;
}

const PAGE_SIZE = 20;

export function CatalogScreen({
  stores,
  myStoreId,
  initialProductId,
  initialProductSize,
  onClearInitialProduct,
  onOpenCalculator,
  onAddToFitting,
  isInFitting,
  onNetworkState,
  reloadToken = 0,
}: CatalogScreenProps) {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sizeFilter, setSizeFilter] = useState('');
  const [genderFilter, setGenderFilter] = useState('');
  const [seasonFilter, setSeasonFilter] = useState('');
  const [storeFilter, setStoreFilter] = useState(() => myStoreId);
  const [userChoseAll, setUserChoseAll] = useState(false);
  const [inStockOnly, setInStockOnly] = useState(false);
  const prevMyStoreIdRef = useRef<string>(myStoreId);

  // Sync default storeFilter when myStoreId arrives asynchronously or changes in Settings
  useEffect(() => {
    if (prevMyStoreIdRef.current !== myStoreId) {
      prevMyStoreIdRef.current = myStoreId;
      setStoreFilter(myStoreId);
      setUserChoseAll(false);
    }
  }, [myStoreId]);

  const effectiveStoreFilter = userChoseAll ? '' : storeFilter || myStoreId;

  const [items, setItems] = useState<ProductOut[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [retryCount, setRetryCount] = useState(0);

  // Product detail sheet state
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetProduct, setSheetProduct] = useState<ProductOut | null>(null);
  const [sheetInitialSize, setSheetInitialSize] = useState<string | null>(null);
  const [sheetLoading, setSheetLoading] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [sheetFromCache, setSheetFromCache] = useState(false);

  const requestSeqRef = useRef(0);
  const detailSeqRef = useRef(0);
  const itemsRef = useRef<ProductOut[]>(items);
  itemsRef.current = items;

  // Keep latest callback refs without triggering unnecessary re-fetches
  const onNetworkStateRef = useRef(onNetworkState);
  onNetworkStateRef.current = onNetworkState;

  // Debounce search input by 250ms
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      sizeFilter ||
      genderFilter ||
      seasonFilter ||
      userChoseAll ||
      (storeFilter && storeFilter !== myStoreId) ||
      inStockOnly,
  );

  const resetFilters = useCallback(() => {
    setSearchInput('');
    setDebouncedSearch('');
    setSizeFilter('');
    setGenderFilter('');
    setSeasonFilter('');
    setUserChoseAll(false);
    setStoreFilter(myStoreId);
    setInStockOnly(false);
  }, [myStoreId]);

  // Load first page whenever filters or reloadToken change
  useEffect(() => {
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError(null);

    void fetchCatalog({
      size: sizeFilter || undefined,
      gender: genderFilter || undefined,
      season: seasonFilter || undefined,
      store_id: effectiveStoreFilter || undefined,
      search: debouncedSearch || undefined,
      in_stock_only: inStockOnly || undefined,
      limit: PAGE_SIZE,
      offset: 0,
    })
      .then((result) => {
        if (seq !== requestSeqRef.current) return;
        setItems(result.data.items);
        setTotal(result.data.total);
        setFromCache(result.fromCache);
        onNetworkStateRef.current?.(!result.fromCache, result.fromCache);
      })
      .catch((err: unknown) => {
        if (seq !== requestSeqRef.current) return;
        const message =
          err instanceof Error
            ? err.message
            : 'Не удалось загрузить каталог';
        setError(message);
        setItems([]);
        setTotal(0);
        setFromCache(false);
        onNetworkStateRef.current?.(false, false);
      })
      .finally(() => {
        if (seq !== requestSeqRef.current) return;
        setLoading(false);
      });
  }, [
    sizeFilter,
    genderFilter,
    seasonFilter,
    effectiveStoreFilter,
    debouncedSearch,
    inStockOnly,
    reloadToken,
    retryCount,
  ]);

  const handleLoadMore = async () => {
    if (loadingMore || items.length >= total) return;
    const seq = ++requestSeqRef.current;
    setLoadingMore(true);

    try {
      const result = await fetchCatalog({
        size: sizeFilter || undefined,
        gender: genderFilter || undefined,
        season: seasonFilter || undefined,
        store_id: effectiveStoreFilter || undefined,
        search: debouncedSearch || undefined,
        in_stock_only: inStockOnly || undefined,
        limit: PAGE_SIZE,
        offset: items.length,
      });
      if (seq !== requestSeqRef.current) return;
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const next = [...prev];
        for (const prod of result.data.items) {
          if (!seen.has(prod.id)) next.push(prod);
        }
        return next;
      });
      setTotal(result.data.total);
      setFromCache(result.fromCache);
      onNetworkStateRef.current?.(!result.fromCache, result.fromCache);
    } catch (err: unknown) {
      if (seq !== requestSeqRef.current) return;
      setError(
        err instanceof Error ? err.message : 'Не удалось догрузить модели',
      );
    } finally {
      if (seq === requestSeqRef.current) {
        setLoadingMore(false);
      }
    }
  };

  // Always fetch full product without store_id filter so detail sheet shows whole network stock
  const openProductById = useCallback(
    (productId: string, preferredSize: string | null, preview?: ProductOut) => {
      const seq = ++detailSeqRef.current;
      const cachedFull =
        loadCatalogCache()?.items.find((item) => item.id === productId) ?? null;
      const immediateProduct = cachedFull ?? preview ?? null;

      setSheetOpen(true);
      setSheetInitialSize(preferredSize);
      setSheetError(null);

      if (immediateProduct) {
        setSheetProduct(immediateProduct);
        setSheetLoading(false);
        setSheetFromCache(Boolean(cachedFull && !preview));
      } else {
        setSheetProduct(null);
        setSheetLoading(true);
        setSheetFromCache(false);
      }

      void (async () => {
        let hasInitial = Boolean(immediateProduct);

        if (!immediateProduct) {
          await initOfflineCache();
          if (seq !== detailSeqRef.current) return;
          const hydrated =
            loadCatalogCache()?.items.find((item) => item.id === productId) ??
            null;
          if (hydrated) {
            hasInitial = true;
            setSheetProduct(hydrated);
            setSheetFromCache(true);
            setSheetLoading(false);
          }
        }

        try {
          const result = await fetchProductById(
            productId,
            undefined,
            hasInitial ? 3500 : DEFAULT_TIMEOUT_MS,
          );
          if (seq !== detailSeqRef.current) return;
          setSheetProduct(result.data);
          setSheetFromCache(result.fromCache);
          setSheetError(null);
          onNetworkStateRef.current?.(!result.fromCache, result.fromCache);
        } catch (err: unknown) {
          if (seq !== detailSeqRef.current) return;
          if (hasInitial) {
            setSheetFromCache(true);
            setSheetError(null);
            onNetworkStateRef.current?.(false, true);
          } else {
            setSheetError(
              err instanceof Error
                ? err.message
                : 'Не удалось загрузить модель',
            );
          }
        } finally {
          if (seq === detailSeqRef.current) {
            setSheetLoading(false);
          }
        }
      })();
    },
    [],
  );

  // Support deep-open from ScannerScreen (box barcode match)
  useEffect(() => {
    if (!initialProductId) return;
    const matchInList = itemsRef.current.find(
      (item) => item.id === initialProductId,
    );
    openProductById(
      initialProductId,
      initialProductSize ?? null,
      matchInList,
    );
    onClearInitialProduct?.();
  }, [initialProductId, initialProductSize, onClearInitialProduct, openProductById]);

  const closeDetailSheet = useCallback(() => {
    detailSeqRef.current += 1;
    setSheetOpen(false);
    setSheetLoading(false);
    setSheetError(null);
  }, []);

  const orderedStores = useMemo(() => {
    return [...stores]
      .filter((s) => s.is_active !== false)
      .sort((a, b) => {
        const aMine = a.id === myStoreId ? 1 : 0;
        const bMine = b.id === myStoreId ? 1 : 0;
        if (aMine !== bMine) return bMine - aMine;
        return a.name.localeCompare(b.name, 'ru');
      });
  }, [stores, myStoreId]);

  const getMyStoreSizes = (product: ProductOut): Set<string> => {
    const result = new Set<string>();
    if (!myStoreId) return result;
    for (const sizeGroup of product.sizes) {
      const storeRow = sizeGroup.stores.find(
        (s) => s.store_id === myStoreId && s.qty_free > 0,
      );
      if (storeRow) result.add(sizeGroup.size);
    }
    return result;
  };

  const activeStockLabel = useMemo(() => {
    if (!effectiveStoreFilter) return 'вся сеть';
    const found = stores.find((s) => s.id === effectiveStoreFilter);
    return found?.name ?? 'текущий магазин';
  }, [effectiveStoreFilter, stores]);

  return (
    <div className="kz-cat-screen">
      {/* Top search & calculator shortcut */}
      <div className="kz-cat-topbar">
        <div className="kz-cat-search-wrap">
          <span className="kz-cat-search-icon" aria-hidden="true">
            <Search size={18} />
          </span>
          <input
            type="search"
            className="kz-cat-search-input"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Поиск: название, артикул, бренд, цвет"
            aria-label="Поиск по каталогу"
          />
          {searchInput && (
            <button
              type="button"
              className="kz-cat-search-clear"
              onClick={() => setSearchInput('')}
              aria-label="Очистить поиск"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <button
          type="button"
          className="kz-cat-calc-btn"
          onClick={() => onOpenCalculator({})}
          aria-label="Открыть калькулятор оплаты"
        >
          <Calculator size={18} aria-hidden="true" />
          <span className="kz-cat-calc-label">Калькулятор</span>
        </button>
      </div>

      {/* Horizontal scrollable filter chip rows */}
      <div className="kz-cat-filters" aria-label="Фильтры каталога">
        <div className="kz-cat-filter-row">
          <span className="kz-cat-filter-label">Размер</span>
          <FilterChipStrip itemCount={SIZE_OPTIONS.length + 1}>
            <button
              type="button"
              className={`kz-cat-chip${sizeFilter === '' ? ' is-active' : ''}`}
              onClick={() => setSizeFilter('')}
            >
              Все
            </button>
            {SIZE_OPTIONS.map((sz) => (
              <button
                key={sz}
                type="button"
                className={`kz-cat-chip kz-cat-chip-size${
                  sizeFilter === sz ? ' is-active' : ''
                }`}
                onClick={() => setSizeFilter(sizeFilter === sz ? '' : sz)}
              >
                {sz}
              </button>
            ))}
          </FilterChipStrip>
        </div>

        <div className="kz-cat-filter-row">
          <span className="kz-cat-filter-label">Пол</span>
          <FilterChipStrip itemCount={GENDER_OPTIONS.length}>
            {GENDER_OPTIONS.map((opt) => (
              <button
                key={opt.value || 'all'}
                type="button"
                className={`kz-cat-chip${
                  genderFilter === opt.value ? ' is-active' : ''
                }`}
                onClick={() => setGenderFilter(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </FilterChipStrip>
        </div>

        <div className="kz-cat-filter-row">
          <span className="kz-cat-filter-label">Сезон</span>
          <FilterChipStrip itemCount={SEASON_OPTIONS.length}>
            {SEASON_OPTIONS.map((opt) => (
              <button
                key={opt.value || 'all'}
                type="button"
                className={`kz-cat-chip${
                  seasonFilter === opt.value ? ' is-active' : ''
                }`}
                onClick={() => setSeasonFilter(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </FilterChipStrip>
        </div>

        <div className="kz-cat-filter-row">
          <span className="kz-cat-filter-label">Магазин</span>
          <FilterChipStrip itemCount={orderedStores.length + 1}>
            {orderedStores.map((store) => {
              const isMine = Boolean(myStoreId && store.id === myStoreId);
              const isActive = effectiveStoreFilter === store.id;
              return (
                <button
                  key={store.id}
                  type="button"
                  className={`kz-cat-chip${isActive ? ' is-active' : ''}`}
                  onClick={() => {
                    setUserChoseAll(false);
                    setStoreFilter(store.id);
                  }}
                >
                  <span>{store.name}</span>
                  {isMine && <span className="kz-cat-chip-badge">Мой</span>}
                </button>
              );
            })}
            <button
              type="button"
              className={`kz-cat-chip${effectiveStoreFilter === '' ? ' is-active' : ''}`}
              onClick={() => {
                setUserChoseAll(true);
                setStoreFilter('');
              }}
            >
              Все магазины
            </button>
          </FilterChipStrip>
        </div>

        <div className="kz-cat-toggle-row">
          <button
            type="button"
            role="switch"
            aria-checked={inStockOnly}
            className={`kz-cat-stock-toggle${inStockOnly ? ' is-active' : ''}`}
            onClick={() => setInStockOnly((prev) => !prev)}
          >
            <span className="kz-cat-stock-dot" aria-hidden="true" />
            <span>Только в наличии</span>
          </button>
        </div>
      </div>

      {/* Offline cache pill */}
      {fromCache && (
        <div className="kz-cat-cache-pill">
          <WifiOff size={16} aria-hidden="true" />
          <span>Данные из кэша — показаны сохранённые модели</span>
        </div>
      )}

      {/* Results counter + Reset */}
      <div className="kz-cat-meta-bar">
        <span className="kz-cat-count">
          {loading ? (
            'Загружаем каталог…'
          ) : (
            <>
              Найдено: <strong>{pluralModels(total)}</strong>
              <span className="kz-cat-stock-scope"> · Остатки: {activeStockLabel}</span>
            </>
          )}
        </span>
        {hasActiveFilters && (
          <button
            type="button"
            className="kz-cat-reset-btn"
            onClick={resetFilters}
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>Сбросить</span>
          </button>
        )}
      </div>

      {/* Error banner */}
      {error && (
        <div className="kz-cat-error-banner" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="kz-cat-retry-btn"
            onClick={() => setRetryCount((n) => n + 1)}
          >
            Повторить
          </button>
        </div>
      )}

      {/* Loading skeletons */}
      {loading && (
        <div className="kz-cat-grid" aria-hidden="true">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="kz-cat-skeleton-card">
              <div className="kz-cat-skeleton-img" />
              <div className="kz-cat-skeleton-lines">
                <div className="kz-cat-skeleton-line" />
                <div className="kz-cat-skeleton-line is-short" />
                <div className="kz-cat-skeleton-line is-price" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Product grid */}
      {!loading && !error && items.length > 0 && (
        <>
          <div className="kz-cat-grid">
            {items.map((product) => {
              const sortedImgs = getSortedImages(product.images);
              const mainImg = sortedImgs[0];
              const imgUrl = mainImg ? resolveMediaUrl(mainImg.url) : '';
              const imgBroken = !imgUrl || Boolean(failedImages[product.id]);
              const discount = getDiscountPercent(
                product.price,
                product.old_price,
              );
              const myStoreSizes = getMyStoreSizes(product);
              const hasInMyStore = sizeFilter
                ? myStoreSizes.has(sizeFilter)
                : myStoreSizes.size > 0;
              const subParts = [product.brand, product.color].filter(Boolean);

              return (
                <button
                  key={product.id}
                  type="button"
                  className="kz-cat-card"
                  onClick={() =>
                    openProductById(product.id, sizeFilter || null, product)
                  }
                >
                  <div className="kz-cat-card-media">
                    {imgBroken ? (
                      <div className="kz-cat-img-placeholder">
                        <ImageOff size={26} aria-hidden="true" />
                        <span>Нет фото</span>
                      </div>
                    ) : (
                      <img
                        src={imgUrl}
                        alt={product.name}
                        className="kz-cat-card-img"
                        loading="lazy"
                        onError={() =>
                          setFailedImages((prev) => ({
                            ...prev,
                            [product.id]: true,
                          }))
                        }
                      />
                    )}
                    {discount !== null && (
                      <span className="kz-cat-discount-badge">-{discount}%</span>
                    )}
                    {myStoreId && hasInMyStore && (
                      <span className="kz-cat-mystore-badge">У нас</span>
                    )}
                  </div>

                  <div className="kz-cat-card-body">
                    <h3 className="kz-cat-card-name">{product.name}</h3>
                    <div className="kz-cat-card-sub">
                      {subParts.length > 0
                        ? subParts.join(' · ')
                        : product.article}
                    </div>
                    <div className="kz-cat-card-price-row">
                      <span className="kz-cat-card-price">
                        {formatRub(product.price)}
                      </span>
                      {product.old_price &&
                        product.old_price > product.price && (
                          <span className="kz-cat-card-old-price">
                            {formatRub(product.old_price)}
                          </span>
                        )}
                    </div>
                    <div className="kz-cat-size-strip">
                      {product.available_sizes.length > 0 ? (
                        product.available_sizes.slice(0, 6).map((sz) => {
                          const isSelected = Boolean(
                            sizeFilter && sz === sizeFilter,
                          );
                          const isMine = myStoreSizes.has(sz);
                          return (
                            <span
                              key={sz}
                              className={`kz-cat-size-tag${
                                isSelected
                                  ? ' is-selected'
                                  : isMine
                                    ? ' is-my-store'
                                    : ''
                              }`}
                            >
                              {sz}
                            </span>
                          );
                        })
                      ) : (
                        <span className="kz-cat-size-tag-empty">
                          Нет свободных размеров
                        </span>
                      )}
                      {product.available_sizes.length > 6 && (
                        <span className="kz-cat-size-tag">
                          +{product.available_sizes.length - 6}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {items.length < total && (
            <button
              type="button"
              className="kz-cat-load-more"
              onClick={handleLoadMore}
              disabled={loadingMore}
            >
              {loadingMore
                ? 'Загружаем ещё…'
                : `Показать ещё (${total - items.length})`}
            </button>
          )}
        </>
      )}

      {/* Empty state */}
      {!loading && !error && items.length === 0 && (
        <div className="kz-cat-empty">
          <div className="kz-cat-empty-icon" aria-hidden="true">
            <Search size={24} />
          </div>
          <h3 className="kz-cat-empty-title">Модели не найдены</h3>
          <p className="kz-cat-empty-text">
            {hasActiveFilters
              ? 'По выбранным фильтрам ничего нет. Попробуйте убрать размер, магазин или изменить поисковый запрос.'
              : 'Каталог пока пуст. Проверьте связь со шлюзом или обновите кэш в настройках.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              className="kz-cat-empty-btn"
              onClick={resetFilters}
            >
              Сбросить фильтры
            </button>
          )}
        </div>
      )}

      <ProductDetailSheet
        open={sheetOpen}
        product={sheetProduct}
        stores={stores}
        myStoreId={myStoreId}
        initialSize={sheetInitialSize}
        fromCache={sheetFromCache}
        loading={sheetLoading}
        error={sheetError}
        onClose={closeDetailSheet}
        onOpenCalculator={onOpenCalculator}
        onAddToFitting={onAddToFitting}
        isInFitting={isInFitting}
      />
    </div>
  );
}
