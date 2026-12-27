import type {
  BarcodeMatch,
  CatalogFilters,
  ProductOut,
  ProductSizeGroupOut,
  StoreOut,
} from './types.ts';

const STORES_CACHE_KEY = 'kuzina_stores_v1';
const CATALOG_CACHE_KEY = 'kuzina_catalog_v1';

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
}

function readEnvelope<T>(key: string): CacheEnvelope<T> | null {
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

function writeEnvelope<T>(key: string, items: T[]): string {
  const updatedAt = new Date().toISOString();
  const payload: CacheEnvelope<T> = {
    items,
    updatedAt,
    count: items.length,
  };
  try {
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private browsing errors
  }
  return updatedAt;
}

export function saveStoresCache(stores: StoreOut[]): string {
  return writeEnvelope(STORES_CACHE_KEY, stores);
}

export function loadStoresCache(): { items: StoreOut[]; updatedAt: string } | null {
  const env = readEnvelope<StoreOut>(STORES_CACHE_KEY);
  if (!env) return null;
  return { items: env.items, updatedAt: env.updatedAt };
}

export function saveCatalogCache(products: ProductOut[]): string {
  return writeEnvelope(CATALOG_CACHE_KEY, products);
}

export function loadCatalogCache(): { items: ProductOut[]; updatedAt: string } | null {
  const env = readEnvelope<ProductOut>(CATALOG_CACHE_KEY);
  if (!env) return null;
  return { items: env.items, updatedAt: env.updatedAt };
}

export function getCacheMeta(): CacheMeta {
  const stores = readEnvelope<StoreOut>(STORES_CACHE_KEY);
  const catalog = readEnvelope<ProductOut>(CATALOG_CACHE_KEY);
  return {
    updatedAt: catalog?.updatedAt ?? stores?.updatedAt ?? null,
    count: catalog?.count ?? 0,
    storesUpdatedAt: stores?.updatedAt ?? null,
    storesCount: stores?.count ?? 0,
    catalogUpdatedAt: catalog?.updatedAt ?? null,
    catalogCount: catalog?.count ?? 0,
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
