import { getApiBaseUrl } from './config.ts';
import {
  filterCachedCatalog,
  findBonusCardInCache,
  findCertificateInCache,
  hasBonusCardsCache,
  hasCertificatesCache,
  initOfflineCache,
  loadCatalogCache,
  loadStoresCache,
  saveBonusCardsCache,
  saveCatalogCache,
  saveCertificatesCache,
  saveStoresCache,
  upsertBonusCardCache,
  upsertCertificateCache,
} from './offlineCache.ts';
import type {
  ApiResult,
  BonusBalanceResponse,
  CatalogFilters,
  CatalogResponse,
  GiftCardNominalResponse,
  HealthResponse,
  ProductOut,
  ReadyResponse,
  StoreListResponse,
  StoreOut,
} from './types.ts';

export type ApiErrorKind = 'network' | 'timeout' | 'http';

export class ApiError extends Error {
  public readonly kind: ApiErrorKind;
  public readonly status?: number;

  constructor(kind: ApiErrorKind, message: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
  }
}

export const DEFAULT_TIMEOUT_MS = 6000;

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function shouldFallbackToCache(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.kind === 'network' ||
      error.kind === 'timeout' ||
      (error.kind === 'http' && (error.status ?? 0) >= 500))
  );
}

let catalogWarmupPromise: Promise<void> | null = null;

function ensureCatalogCacheWarmup(): Promise<void> {
  if (loadCatalogCache()) return Promise.resolve();
  if (catalogWarmupPromise) return catalogWarmupPromise;
  catalogWarmupPromise = fetchAllCatalogForCache()
    .then(() => undefined)
    .catch(() => undefined)
    .finally(() => {
      catalogWarmupPromise = null;
    });
  return catalogWarmupPromise;
}

async function readCachedStores() {
  const existing = loadStoresCache();
  if (existing) return existing;
  await initOfflineCache();
  return loadStoresCache();
}

async function readCachedCatalog() {
  const existing = loadCatalogCache();
  if (existing) return existing;
  await initOfflineCache();
  return loadCatalogCache();
}

async function readCachedProduct(productId: string, storeId?: string) {
  const cached = await readCachedCatalog();
  if (!cached) return null;
  const matched = cached.items.find((item) => item.id === productId);
  if (!matched) return null;
  const scoped = storeId
    ? filterCachedCatalog([matched], { store_id: storeId })[0]
    : matched;
  if (!scoped) return null;
  return {
    data: scoped,
    fromCache: true as const,
    updatedAt: cached.updatedAt,
  };
}

export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError('timeout', `Превышено время ожидания (${timeoutMs} мс)`);
    }
    throw new ApiError(
      'network',
      error instanceof Error ? error.message : 'Нет связи со шлюзом',
    );
  } finally {
    window.clearTimeout(timeoutId);
  }
}

function buildUrl(
  path: string,
  params?: Record<string, string | number | boolean | undefined | null>,
): string {
  const base = getApiBaseUrl();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const search = new URLSearchParams();

  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null || value === '') continue;
      search.set(key, String(value));
    }
  }

  const qs = search.toString();
  return `${base}${normalizedPath}${qs ? `?${qs}` : ''}`;
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      detail?: string | Array<{ msg?: string }>;
    };
    if (typeof body.detail === 'string') return body.detail;
    if (Array.isArray(body.detail) && body.detail[0]?.msg) {
      return body.detail[0].msg;
    }
  } catch {
    // Fallback to HTTP status text
  }
  return `Ошибка сервера: HTTP ${response.status}`;
}

async function getJson<T>(
  path: string,
  params?: Record<string, string | number | boolean | undefined | null>,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<T> {
  const url = buildUrl(path, params);
  const response = await fetchWithTimeout(
    url,
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
    },
    timeoutMs,
  );

  if (!response.ok) {
    const message = await parseErrorMessage(response);
    throw new ApiError('http', message, response.status);
  }

  return (await response.json()) as T;
}

export function normalizePhoneInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Keep card numbers like KZ-100001 untouched (uppercase trimmed)
  if (/[a-zA-Zа-яА-Я]/.test(trimmed)) {
    return trimmed.replace(/\s+/g, '');
  }

  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return trimmed;

  // Looks like Russian mobile/landline phone number
  if (digits.length === 10 && digits.startsWith('9')) {
    return `+7${digits}`;
  }
  if (digits.length === 11 && (digits.startsWith('8') || digits.startsWith('7'))) {
    return `+7${digits.slice(1)}`;
  }

  // Otherwise likely a barcode — strip formatting spaces if phone symbols absent
  if (/[()+-\s]/.test(trimmed) && digits.length >= 10 && digits.length <= 11) {
    return digits.startsWith('8') ? `+7${digits.slice(1)}` : `+${digits}`;
  }

  return digits;
}

export interface GatewayHealthResult {
  status: string;
  database?: string;
  ready: boolean;
  latencyMs: number;
}

export async function checkHealth(): Promise<GatewayHealthResult> {
  const startedAt = performance.now();
  try {
    const ready = await getJson<ReadyResponse>('/readyz', undefined, 4000);
    return {
      status: ready.status,
      database: ready.database,
      ready: ready.status === 'ok' || ready.status === 'ready',
      latencyMs: Math.round(performance.now() - startedAt),
    };
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'http' && err.status === 503) {
      return {
        status: 'degraded',
        database: 'unavailable',
        ready: false,
        latencyMs: Math.round(performance.now() - startedAt),
      };
    }
    const health = await getJson<HealthResponse>('/healthz', undefined, 4000);
    return {
      status: health.status,
      ready: health.status === 'ok',
      latencyMs: Math.round(performance.now() - startedAt),
    };
  }
}

export async function fetchStores(): Promise<ApiResult<StoreOut[]>> {
  if (isBrowserOffline()) {
    const cached = await readCachedStores();
    if (cached) {
      return {
        data: cached.items,
        fromCache: true,
        updatedAt: cached.updatedAt,
      };
    }
  }

  try {
    const response = await getJson<StoreListResponse>('/api/v1/stores');
    const updatedAt = saveStoresCache(response.items);
    return { data: response.items, fromCache: false, updatedAt };
  } catch (error) {
    if (shouldFallbackToCache(error)) {
      const cached = await readCachedStores();
      if (cached) {
        return {
          data: cached.items,
          fromCache: true,
          updatedAt: cached.updatedAt,
        };
      }
    }
    throw error;
  }
}

export async function fetchCatalog(
  filters: CatalogFilters = {},
): Promise<ApiResult<CatalogResponse>> {
  const limit = filters.limit ?? 20;
  const offset = filters.offset ?? 0;

  if (isBrowserOffline()) {
    const cached = await readCachedCatalog();
    if (cached) {
      const filtered = filterCachedCatalog(cached.items, filters);
      const sliced = filtered.slice(offset, offset + limit);
      return {
        data: {
          items: sliced,
          total: filtered.length,
          limit,
          offset,
        },
        fromCache: true,
        updatedAt: cached.updatedAt,
      };
    }
  }

  try {
    const data = await getJson<CatalogResponse>('/api/v1/catalog', {
      size: filters.size,
      gender: filters.gender,
      season: filters.season,
      store_id: filters.store_id,
      search: filters.search,
      in_stock_only: filters.in_stock_only ? true : undefined,
      limit,
      offset,
    });
    if (!loadCatalogCache()) {
      void ensureCatalogCacheWarmup();
    }
    return { data, fromCache: false };
  } catch (error) {
    if (shouldFallbackToCache(error)) {
      const cached = await readCachedCatalog();
      if (cached) {
        const filtered = filterCachedCatalog(cached.items, filters);
        const sliced = filtered.slice(offset, offset + limit);
        return {
          data: {
            items: sliced,
            total: filtered.length,
            limit,
            offset,
          },
          fromCache: true,
          updatedAt: cached.updatedAt,
        };
      }
    }
    throw error;
  }
}

export async function fetchAllCatalogForCache(): Promise<ApiResult<ProductOut[]>> {
  const response = await getJson<CatalogResponse>(
    '/api/v1/catalog',
    { limit: 100, offset: 0 },
    10000,
  );
  const items = [...response.items];
  let offset = items.length;

  while (offset < response.total && response.items.length > 0) {
    const page = await getJson<CatalogResponse>(
      '/api/v1/catalog',
      { limit: 100, offset },
      10000,
    );
    if (page.items.length === 0) break;
    items.push(...page.items);
    offset += page.items.length;
  }

  const updatedAt = saveCatalogCache(items);
  return {
    data: items,
    fromCache: false,
    updatedAt,
  };
}

export async function fetchProductById(
  productId: string,
  storeId?: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<ApiResult<ProductOut>> {
  if (isBrowserOffline()) {
    const cached = await readCachedProduct(productId, storeId);
    if (cached) {
      return cached;
    }
  }

  try {
    const data = await getJson<ProductOut>(
      `/api/v1/catalog/${encodeURIComponent(productId)}`,
      { store_id: storeId },
      timeoutMs,
    );
    return { data, fromCache: false };
  } catch (error) {
    if (shouldFallbackToCache(error)) {
      const cached = await readCachedProduct(productId, storeId);
      if (cached) {
        return cached;
      }
    }
    throw error;
  }
}

export interface OfflineSnapshotResponse {
  stores: StoreOut[];
  products: ProductOut[];
  certificates: GiftCardNominalResponse[];
  bonus_cards: BonusBalanceResponse[];
  generated_at?: string;
}

export async function fetchOfflineSnapshot(): Promise<ApiResult<OfflineSnapshotResponse>> {
  const data = await getJson<OfflineSnapshotResponse>(
    '/api/v1/offline-snapshot',
    undefined,
    10000,
  );
  const updatedAt = saveStoresCache(data.stores ?? []);
  saveCatalogCache(data.products ?? []);
  saveCertificatesCache(data.certificates ?? []);
  saveBonusCardsCache(data.bonus_cards ?? []);
  return {
    data,
    fromCache: false,
    updatedAt,
  };
}

export async function checkGiftCardNominal(
  barcode: string,
): Promise<GiftCardNominalResponse> {
  const cleanBarcode = barcode.trim();
  const offlineNotFound: GiftCardNominalResponse = {
    found: false,
    barcode: cleanBarcode,
    nominal: null,
    label: null,
  };

  if (isBrowserOffline()) {
    await initOfflineCache();
    if (hasCertificatesCache()) {
      return findCertificateInCache(cleanBarcode) ?? offlineNotFound;
    }
  }

  try {
    const res = await getJson<GiftCardNominalResponse>('/api/v1/cards/nominal', {
      barcode: cleanBarcode,
    });
    if (res.found) {
      upsertCertificateCache(res);
    }
    return res;
  } catch (error) {
    if (shouldFallbackToCache(error)) {
      await initOfflineCache();
      if (hasCertificatesCache()) {
        return findCertificateInCache(cleanBarcode) ?? offlineNotFound;
      }
    }
    throw error;
  }
}

export async function checkBonusBalance(
  query: string,
): Promise<BonusBalanceResponse> {
  const normalized = normalizePhoneInput(query);
  const offlineNotFound: BonusBalanceResponse = {
    found: false,
    mode: 'mock',
    query: normalized,
    client_name: null,
    phone: null,
    card_number: null,
    barcode: null,
    balance: null,
    tier: null,
  };

  if (isBrowserOffline()) {
    await initOfflineCache();
    if (hasBonusCardsCache()) {
      return findBonusCardInCache(normalized) ?? offlineNotFound;
    }
  }

  try {
    const res = await getJson<BonusBalanceResponse>('/api/v1/bonus/balance', {
      query: normalized,
    });
    if (res.found) {
      upsertBonusCardCache(res);
    }
    return res;
  } catch (error) {
    if (shouldFallbackToCache(error)) {
      await initOfflineCache();
      if (hasBonusCardsCache()) {
        return findBonusCardInCache(normalized) ?? offlineNotFound;
      }
    }
    throw error;
  }
}
