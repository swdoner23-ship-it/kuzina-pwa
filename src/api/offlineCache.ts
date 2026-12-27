import {
  getStorageEstimate,
  idbClearAll,
  idbLoadSnapshot,
  idbSaveCatalog,
  idbSaveStores,
  isIndexedDbAvailable,
  requestPersistentStorage,
} from './indexedDbCache.ts';
import type {
  BarcodeMatch,
  CatalogFilters,
  ProductOut,
  ProductSizeGroupOut,
  StoreOut,
} from './types.ts';

const LEGACY_STORES_KEY = 'kuzina_stores_v1';
const LEGACY_CATALOG_KEY = 'kuzina_catalog_v1';

interface CacheEnvelope<T> {
  items: T[];
  updatedAt: string;
  count: number;
}

export interface CacheMeta {
  updatedAt: string | null;
  count: number;
  storesUpdatedAt: string | null;
  storesCount: number;
  catalogUpdatedAt: string | null;
  catalogCount: number;
  barcodesCount: number;
  engine: 'indexeddb' | 'memory';
}

export interface OfflineStorageStats {
  usageBytes: number;
  quotaBytes: number;
  persisted: boolean;
  engine: 'indexeddb' | 'memory';
}

// Fast synchronous in-memory mirror backed by persistent text-only IndexedDB
let memStores: StoreOut[] = [];
let memStoresUpdatedAt: string | null = null;
let memProducts: ProductOut[] = [];
let memCatalogUpdatedAt: string | null = null;
let memBarcodeMap = new Map<string, BarcodeMatch>();
let initPromise: Promise<CacheMeta> | null = null;

function rebuildBarcodeIndex(products: ProductOut[]): void {
  const map = new Map<string, BarcodeMatch>();
  for (const product of products) {
    for (const sizeGroup of product.sizes || []) {
      for (const store of sizeGroup.stores || []) {
        const bc = store.barcode?.trim();
        if (!bc || map.has(bc)) continue;
        map.set(bc, {
          product,
          size: sizeGroup.size,
          storeId: store.store_id,
          storeName: store.store_name,
          qtyAvailable: store.qty_available,
          qtyFree: store.qty_free,
          barcode: bc,
        });
      }
    }
  }
  memBarcodeMap = map;
}

function readLegacyEnvelope<T>(key: string): CacheEnvelope<T> | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CacheEnvelope<T>>;
    if (!Array.isArray(parsed.items)) return null;
    return {
      items: parsed.items,
      updatedAt:
        typeof parsed.updatedAt === 'string'
          ? parsed.updatedAt
          : new Date().toISOString(),
      count:
        typeof parsed.count === 'number' ? parsed.count : parsed.items.length,
    };
  } catch {
    return null;
  }
}

function clearLegacyLocalStorage(): void {
  try {
    window.localStorage.removeItem(LEGACY_STORES_KEY);
    window.localStorage.removeItem(LEGACY_CATALOG_KEY);
  } catch {
    // Ignore storage failures
  }
}

function activeEngine(): 'indexeddb' | 'memory' {
  return isIndexedDbAvailable() ? 'indexeddb' : 'memory';
}

export function getCacheMeta(): CacheMeta {
  return {
    updatedAt: memCatalogUpdatedAt ?? memStoresUpdatedAt ?? null,
    count: memProducts.length,
    storesUpdatedAt: memStoresUpdatedAt,
    storesCount: memStores.length,
    catalogUpdatedAt: memCatalogUpdatedAt,
    catalogCount: memProducts.length,
    barcodesCount: memBarcodeMap.size,
    engine: activeEngine(),
  };
}

export async function initOfflineCache(): Promise<CacheMeta> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const snapshot = await idbLoadSnapshot();

    if (snapshot && (snapshot.stores.length > 0 || snapshot.products.length > 0)) {
      if (memStores.length === 0 && snapshot.stores.length > 0) {
        memStores = snapshot.stores;
        memStoresUpdatedAt = snapshot.storesUpdatedAt;
      }
      if (memProducts.length === 0 && snapshot.products.length > 0) {
        memProducts = snapshot.products;
        memCatalogUpdatedAt = snapshot.catalogUpdatedAt;
        rebuildBarcodeIndex(memProducts);
      }
      clearLegacyLocalStorage();
    } else {
      // One-time migration from legacy localStorage cache into IndexedDB
      const legacyStores = readLegacyEnvelope<StoreOut>(LEGACY_STORES_KEY);
      const legacyCatalog = readLegacyEnvelope<ProductOut>(LEGACY_CATALOG_KEY);

      if (legacyStores && legacyStores.items.length > 0) {
        memStores = legacyStores.items;
        memStoresUpdatedAt = legacyStores.updatedAt;
        await idbSaveStores(memStores, memStoresUpdatedAt);
      }
      if (legacyCatalog && legacyCatalog.items.length > 0) {
        memProducts = legacyCatalog.items;
        memCatalogUpdatedAt = legacyCatalog.updatedAt;
        rebuildBarcodeIndex(memProducts);
        await idbSaveCatalog(memProducts, memCatalogUpdatedAt);
      }
      if (legacyStores || legacyCatalog) {
        clearLegacyLocalStorage();
      }
    }

    void requestPersistentStorage();
    return getCacheMeta();
  })();

  return initPromise;
}

export function saveStoresCache(stores: StoreOut[]): string {
  const updatedAt = new Date().toISOString();
  memStores = stores;
  memStoresUpdatedAt = updatedAt;
  void idbSaveStores(stores, updatedAt);
  try {
    window.localStorage.removeItem(LEGACY_STORES_KEY);
  } catch {
    // Ignore
  }
  return updatedAt;
}

export function loadStoresCache(): { items: StoreOut[]; updatedAt: string } | null {
  if (memStores.length === 0) return null;
  return {
    items: memStores,
    updatedAt: memStoresUpdatedAt ?? new Date().toISOString(),
  };
}

export function saveCatalogCache(products: ProductOut[]): string {
  const updatedAt = new Date().toISOString();
  memProducts = products;
  memCatalogUpdatedAt = updatedAt;
  rebuildBarcodeIndex(products);
  void idbSaveCatalog(products, updatedAt);
  try {
    window.localStorage.removeItem(LEGACY_CATALOG_KEY);
  } catch {
    // Ignore
  }
  return updatedAt;
}

export function loadCatalogCache(): { items: ProductOut[]; updatedAt: string } | null {
  if (memProducts.length === 0) return null;
  return {
    items: memProducts,
    updatedAt: memCatalogUpdatedAt ?? new Date().toISOString(),
  };
}

export async function clearOfflineCache(): Promise<void> {
  memStores = [];
  memStoresUpdatedAt = null;
  memProducts = [];
  memCatalogUpdatedAt = null;
  memBarcodeMap = new Map();
  clearLegacyLocalStorage();
  await idbClearAll();
}

export async function getOfflineStorageStats(): Promise<OfflineStorageStats> {
  const est = await getStorageEstimate();
  return {
    ...est,
    engine: activeEngine(),
  };
}

function scopeProductToStore(product: ProductOut, storeId: string): ProductOut {
  const sizes: ProductSizeGroupOut[] = [];
  const availableSizes: string[] = [];

  for (const sizeGroup of product.sizes) {
    const stores = sizeGroup.stores.filter((s) => s.store_id === storeId);
    if (stores.length === 0) continue;

    const totalAvailable = stores.reduce((sum, s) => sum + s.qty_available, 0);
    const totalFree = stores.reduce((sum, s) => sum + s.qty_free, 0);
    sizes.push({
      size: sizeGroup.size,
      total_available: totalAvailable,
      total_free: totalFree,
      stores,
    });
    if (totalFree > 0) {
      availableSizes.push(sizeGroup.size);
    }
  }

  return {
    ...product,
    sizes,
    available_sizes: availableSizes,
  };
}

export function filterCachedCatalog(
  products: ProductOut[],
  filters: CatalogFilters = {},
): ProductOut[] {
  const searchTerm = filters.search?.trim().toLowerCase() ?? '';
  const sizeFilter = filters.size?.trim() ?? '';
  const genderFilter = filters.gender?.trim().toLowerCase() ?? '';
  const seasonFilter = filters.season?.trim().toLowerCase() ?? '';
  const storeId = filters.store_id?.trim() ?? '';
  const inStockOnly = Boolean(filters.in_stock_only);

  const results: ProductOut[] = [];

  for (const rawProduct of products) {
    if (genderFilter && rawProduct.gender.toLowerCase() !== genderFilter) {
      continue;
    }
    if (seasonFilter && rawProduct.season.toLowerCase() !== seasonFilter) {
      continue;
    }
    if (searchTerm) {
      const haystack = [
        rawProduct.name,
        rawProduct.article,
        rawProduct.brand ?? '',
        rawProduct.color ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(searchTerm)) {
        continue;
      }
    }

    const product = storeId
      ? scopeProductToStore(rawProduct, storeId)
      : rawProduct;

    if (storeId && product.sizes.length === 0) {
      continue;
    }

    if (sizeFilter) {
      const matchedSize = product.sizes.find((s) => s.size === sizeFilter);
      if (!matchedSize) {
        continue;
      }
      if (inStockOnly && matchedSize.total_free <= 0) {
        continue;
      }
    } else if (inStockOnly) {
      const hasFreeStock = product.sizes.some((s) => s.total_free > 0);
      if (!hasFreeStock) {
        continue;
      }
    }

    results.push(product);
  }

  return results;
}

export function findProductByBarcode(
  products: ProductOut[],
  barcode: string,
): BarcodeMatch | null {
  const needle = barcode.trim();
  if (!needle) return null;

  // O(1) lookup via indexed map when searching the cached catalog
  if (products === memProducts) {
    const indexed = memBarcodeMap.get(needle);
    if (indexed) return indexed;
  }

  for (const product of products) {
    for (const sizeGroup of product.sizes) {
      for (const store of sizeGroup.stores) {
        if (store.barcode && store.barcode.trim() === needle) {
          return {
            product,
            size: sizeGroup.size,
            storeId: store.store_id,
            storeName: store.store_name,
            qtyAvailable: store.qty_available,
            qtyFree: store.qty_free,
            barcode: store.barcode,
          };
        }
      }
    }
  }

  return null;
}
