import { DEFAULT_GATEWAY_URL } from './config.ts';
import {
  checkHealth,
  fetchAllCatalogForCache,
  fetchStores,
  fetchWithTimeout,
} from './skladariumApi.ts';
import { saveCatalogCache, saveStoresCache } from './offlineCache.ts';
import type { ProductOut, StoreOut } from './types.ts';
import { SYNC_CONFIG_BASE_KEY, scopedStorageKey } from '../features/auth/userSettings.ts';

export type Sync1CProvider = 'gateway_webhook' | 'web_server' | 'yandex_disk';
export type WebServerProtocol = '1c_http' | 'odata' | 'gateway_rest';
export type WebServerAuthType = 'none' | 'bearer' | 'basic';
export type YandexDiskMode = 'public_link' | 'oauth_folder';

export interface Sync1CConfig {
  provider: Sync1CProvider;
  autoIntervalMin: 0 | 1 | 5 | 15 | 30;
  gatewaySyncEndpoint: string;
  gatewayReconcileEndpoint: string;
  webServerUrl: string;
  webServerProtocol: WebServerProtocol;
  webServerAuth: WebServerAuthType;
  webServerLogin: string;
  yandexMode: YandexDiskMode;
  yandexPublicUrl: string;
  yandexFolderPath: string;
  yandexFileName: string;
}

export interface Sync1CLogEntry {
  id: string;
  timestamp: string;
  provider: Sync1CProvider;
  status: 'ok' | 'error';
  message: string;
  durationMs: number;
}

export interface Sync1CRunResult {
  ok: boolean;
  message: string;
  durationMs: number;
  storesUpdated?: StoreOut[];
  catalogCount?: number;
  entry: Sync1CLogEntry;
}

const SYNC_CONFIG_STORAGE_KEY = SYNC_CONFIG_BASE_KEY;
const SYNC_LOG_STORAGE_KEY = 'skladarium_1c_sync_log_v1';
const RUNTIME_TOKEN_SESSION_KEY = 'skladarium_1c_runtime_token';
const MAX_LOG_ENTRIES = 5;

export const DEFAULT_SYNC_1C_CONFIG: Sync1CConfig = {
  provider: 'gateway_webhook',
  autoIntervalMin: 5,
  gatewaySyncEndpoint: '/api/v1/webhooks/1c/sync',
  gatewayReconcileEndpoint: '/api/v1/webhooks/1c/full-reconcile',
  webServerUrl: '',
  webServerProtocol: '1c_http',
  webServerAuth: 'none',
  webServerLogin: '',
  yandexMode: 'public_link',
  yandexPublicUrl: '',
  yandexFolderPath: '/Skladarium/1C_Exchange',
  yandexFileName: 'catalog.json',
};

const VALID_INTERVALS = new Set([0, 1, 5, 15, 30]);

export function getProviderLabel(provider: Sync1CProvider): string {
  switch (provider) {
    case 'gateway_webhook':
      return 'Шлюз Webhook 1С (Дельта)';
    case 'web_server':
      return 'Веб-сервер 1С';
    case 'yandex_disk':
      return 'Яндекс.Диск';
  }
}

export function getSync1CConfig(userId?: string | null): Sync1CConfig {
  try {
    const raw = window.localStorage.getItem(
      scopedStorageKey(SYNC_CONFIG_STORAGE_KEY, userId),
    );
    if (!raw) return { ...DEFAULT_SYNC_1C_CONFIG };
    const parsed = JSON.parse(raw) as Partial<Sync1CConfig>;
    const provider: Sync1CProvider =
      parsed.provider === 'web_server' || parsed.provider === 'yandex_disk'
        ? parsed.provider
        : 'gateway_webhook';
    const intervalNum = Number(parsed.autoIntervalMin);
    const autoIntervalMin = (VALID_INTERVALS.has(intervalNum)
      ? intervalNum
      : DEFAULT_SYNC_1C_CONFIG.autoIntervalMin) as Sync1CConfig['autoIntervalMin'];
    const webServerProtocol: WebServerProtocol =
      parsed.webServerProtocol === 'odata' ||
      parsed.webServerProtocol === 'gateway_rest'
        ? parsed.webServerProtocol
        : '1c_http';
    const webServerAuth: WebServerAuthType =
      parsed.webServerAuth === 'bearer' || parsed.webServerAuth === 'basic'
        ? parsed.webServerAuth
        : 'none';
    const yandexMode: YandexDiskMode =
      parsed.yandexMode === 'oauth_folder' ? 'oauth_folder' : 'public_link';

    return {
      provider,
      autoIntervalMin,
      gatewaySyncEndpoint:
        typeof parsed.gatewaySyncEndpoint === 'string' &&
        parsed.gatewaySyncEndpoint.trim()
          ? parsed.gatewaySyncEndpoint.trim()
          : DEFAULT_SYNC_1C_CONFIG.gatewaySyncEndpoint,
      gatewayReconcileEndpoint:
        typeof parsed.gatewayReconcileEndpoint === 'string' &&
        parsed.gatewayReconcileEndpoint.trim()
          ? parsed.gatewayReconcileEndpoint.trim()
          : DEFAULT_SYNC_1C_CONFIG.gatewayReconcileEndpoint,
      webServerUrl:
        typeof parsed.webServerUrl === 'string' ? parsed.webServerUrl.trim() : '',
      webServerProtocol,
      webServerAuth,
      webServerLogin:
        typeof parsed.webServerLogin === 'string'
          ? parsed.webServerLogin.trim()
          : '',
      yandexMode,
      yandexPublicUrl:
        typeof parsed.yandexPublicUrl === 'string'
          ? parsed.yandexPublicUrl.trim()
          : '',
      yandexFolderPath:
        typeof parsed.yandexFolderPath === 'string' &&
        parsed.yandexFolderPath.trim()
          ? parsed.yandexFolderPath.trim()
          : DEFAULT_SYNC_1C_CONFIG.yandexFolderPath,
      yandexFileName:
        typeof parsed.yandexFileName === 'string' && parsed.yandexFileName.trim()
          ? parsed.yandexFileName.trim()
          : DEFAULT_SYNC_1C_CONFIG.yandexFileName,
    };
  } catch {
    return { ...DEFAULT_SYNC_1C_CONFIG };
  }
}

export function saveSync1CConfig(
  cfg: Sync1CConfig,
  userId?: string | null,
): Sync1CConfig {
  const normalized: Sync1CConfig = {
    ...DEFAULT_SYNC_1C_CONFIG,
    ...cfg,
    gatewaySyncEndpoint:
      cfg.gatewaySyncEndpoint.trim() ||
      DEFAULT_SYNC_1C_CONFIG.gatewaySyncEndpoint,
    gatewayReconcileEndpoint:
      cfg.gatewayReconcileEndpoint.trim() ||
      DEFAULT_SYNC_1C_CONFIG.gatewayReconcileEndpoint,
    webServerUrl: cfg.webServerUrl.trim(),
    webServerLogin: cfg.webServerLogin.trim(),
    yandexPublicUrl: cfg.yandexPublicUrl.trim(),
    yandexFolderPath:
      cfg.yandexFolderPath.trim() || DEFAULT_SYNC_1C_CONFIG.yandexFolderPath,
    yandexFileName:
      cfg.yandexFileName.trim() || DEFAULT_SYNC_1C_CONFIG.yandexFileName,
  };
  try {
    window.localStorage.setItem(
      scopedStorageKey(SYNC_CONFIG_STORAGE_KEY, userId),
      JSON.stringify(normalized),
    );
  } catch {
    // Ignore storage quota or private mode failures
  }
  return normalized;
}

export function resetSync1CConfig(userId?: string | null): Sync1CConfig {
  clearRuntimeSecret();
  return saveSync1CConfig({ ...DEFAULT_SYNC_1C_CONFIG }, userId);
}

export function getRuntimeSecret(): string {
  try {
    return window.sessionStorage.getItem(RUNTIME_TOKEN_SESSION_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveRuntimeSecret(secret: string): void {
  try {
    if (secret) {
      window.sessionStorage.setItem(RUNTIME_TOKEN_SESSION_KEY, secret);
    } else {
      window.sessionStorage.removeItem(RUNTIME_TOKEN_SESSION_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearRuntimeSecret(): void {
  try {
    window.sessionStorage.removeItem(RUNTIME_TOKEN_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getSync1CLog(): Sync1CLogEntry[] {
  try {
    const raw = window.localStorage.getItem(SYNC_LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Sync1CLogEntry => {
        if (!item || typeof item !== 'object') return false;
        const c = item as Partial<Sync1CLogEntry>;
        return (
          typeof c.id === 'string' &&
          typeof c.timestamp === 'string' &&
          (c.provider === 'gateway_webhook' ||
            c.provider === 'web_server' ||
            c.provider === 'yandex_disk') &&
          (c.status === 'ok' || c.status === 'error') &&
          typeof c.message === 'string' &&
          typeof c.durationMs === 'number'
        );
      })
      .slice(0, MAX_LOG_ENTRIES);
  } catch {
    return [];
  }
}

export function clearSync1CLog(): void {
  try {
    window.localStorage.removeItem(SYNC_LOG_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function appendLog(entry: Sync1CLogEntry): Sync1CLogEntry {
  const next = [entry, ...getSync1CLog()].slice(0, MAX_LOG_ENTRIES);
  try {
    window.localStorage.setItem(SYNC_LOG_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return entry;
}

function makeLogEntry(
  provider: Sync1CProvider,
  status: 'ok' | 'error',
  message: string,
  durationMs: number,
): Sync1CLogEntry {
  return appendLog({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    provider,
    status,
    message,
    durationMs: Math.max(0, Math.round(durationMs)),
  });
}

export function buildWebhookSnippet(
  gatewayUrl: string,
  cfg: Sync1CConfig,
): string {
  const base = (gatewayUrl || DEFAULT_GATEWAY_URL).trim().replace(/\/+$/, '');
  const payload = {
    source: '1C UT 11.5',
    mode: 'incremental_delta_webhook',
    incremental_url: `${base}${cfg.gatewaySyncEndpoint}`,
    full_reconcile_url: `${base}${cfg.gatewayReconcileEndpoint}`,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Webhook-Secret': '<WEBHOOK_SECRET>',
    },
    recommended_interval_min: cfg.autoIntervalMin || 5,
    note: 'Укажите настоящий секрет в регламентном задании 1С, не храните его в коде приложения.',
  };
  return JSON.stringify(payload, null, 2);
}

function isProductLike(item: unknown): item is ProductOut {
  if (!item || typeof item !== 'object') return false;
  const obj = item as Partial<ProductOut>;
  return (
    typeof obj.id === 'string' &&
    typeof obj.name === 'string' &&
    Array.isArray(obj.sizes)
  );
}

function isStoreLike(item: unknown): item is StoreOut {
  if (!item || typeof item !== 'object') return false;
  const obj = item as Partial<StoreOut>;
  return typeof obj.id === 'string' && typeof obj.name === 'string';
}

function applyImportedPayload(payload: unknown): {
  stores?: StoreOut[];
  catalogCount?: number;
} {
  let stores: StoreOut[] | undefined;
  let catalogCount: number | undefined;

  if (Array.isArray(payload)) {
    const validProducts = payload.filter(isProductLike);
    if (validProducts.length > 0) {
      saveCatalogCache(validProducts);
      catalogCount = validProducts.length;
    }
    return { stores, catalogCount };
  }

  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.stores)) {
      const validStores = obj.stores.filter(isStoreLike);
      if (validStores.length > 0) {
        saveStoresCache(validStores);
        stores = validStores;
      }
    }
    const rawProducts = Array.isArray(obj.products)
      ? obj.products
      : Array.isArray(obj.items)
        ? obj.items
        : null;
    if (rawProducts) {
      const validProducts = rawProducts.filter(isProductLike);
      if (validProducts.length > 0) {
        saveCatalogCache(validProducts);
        catalogCount = validProducts.length;
      }
    }
  }

  return { stores, catalogCount };
}

function buildAuthHeader(
  auth: WebServerAuthType,
  login: string,
  secret?: string,
): string | null {
  const token = (secret ?? '').trim();
  if (auth === 'none' || !token) return null;
  if (auth === 'bearer') return `Bearer ${token}`;
  const encoded = btoa(`${login}:${token}`);
  return `Basic ${encoded}`;
}

export async function run1CSync(
  cfg: Sync1CConfig,
  runtimeSecret?: string,
): Promise<Sync1CRunResult> {
  const startedAt = performance.now();

  if (cfg.provider === 'gateway_webhook') {
    try {
      const [health, storesRes, catalogRes] = await Promise.all([
        checkHealth(),
        fetchStores(),
        fetchAllCatalogForCache(),
      ]);
      const durationMs = performance.now() - startedAt;

      if (storesRes.fromCache) {
        const msg =
          'Шлюз недоступен — показаны ранее сохранённые данные из кэша.';
        const entry = makeLogEntry(cfg.provider, 'error', msg, durationMs);
        return { ok: false, message: msg, durationMs: entry.durationMs, entry };
      }

      const dbLabel = health.database ?? (health.ready ? 'ok' : 'не готова');
      const msg = `Синхронизировано через шлюз 1С: ${storesRes.data.length} магазинов, ${catalogRes.data.length} моделей (БД: ${dbLabel}, ${Math.round(durationMs)} мс)`;
      const entry = makeLogEntry(cfg.provider, 'ok', msg, durationMs);
      return {
        ok: true,
        message: msg,
        durationMs: entry.durationMs,
        storesUpdated: storesRes.data,
        catalogCount: catalogRes.data.length,
        entry,
      };
    } catch (err: unknown) {
      const durationMs = performance.now() - startedAt;
      const reason =
        err instanceof Error ? err.message : 'Нет ответа от шлюза.';
      const msg = `Ошибка синхронизации через шлюз 1С: ${reason}`;
      const entry = makeLogEntry(cfg.provider, 'error', msg, durationMs);
      return { ok: false, message: msg, durationMs: entry.durationMs, entry };
    }
  }

  if (cfg.provider === 'web_server') {
    const rawUrl = cfg.webServerUrl.trim();
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) {
      const msg =
        'Укажите корректный адрес веб-сервера 1С (начинается с http:// или https://).';
      const entry = makeLogEntry(
        cfg.provider,
        'error',
        msg,
        performance.now() - startedAt,
      );
      return { ok: false, message: msg, durationMs: entry.durationMs, entry };
    }

    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      const authHeader = buildAuthHeader(
        cfg.webServerAuth,
        cfg.webServerLogin,
        runtimeSecret,
      );
      if (authHeader) {
        headers.Authorization = authHeader;
      }

      const response = await fetchWithTimeout(
        rawUrl,
        { method: 'GET', headers },
        6000,
      );
      const durationMs = performance.now() - startedAt;

      if (response.status === 401 || response.status === 403) {
        const msg = `Веб-сервер 1С вернул HTTP ${response.status}. Проверьте логин и токен/пароль.`;
        const entry = makeLogEntry(cfg.provider, 'error', msg, durationMs);
        return { ok: false, message: msg, durationMs: entry.durationMs, entry };
      }

      if (!response.ok) {
        const msg = `Веб-сервер 1С вернул ошибку HTTP ${response.status}.`;
        const entry = makeLogEntry(cfg.provider, 'error', msg, durationMs);
        return { ok: false, message: msg, durationMs: entry.durationMs, entry };
      }

      const contentType = response.headers.get('content-type') ?? '';
      if (contentType.includes('json')) {
        const payload = (await response.json()) as unknown;
        const imported = applyImportedPayload(payload);
        if (imported.stores || typeof imported.catalogCount === 'number') {
          const parts: string[] = [];
          if (imported.stores) parts.push(`${imported.stores.length} магазинов`);
          if (typeof imported.catalogCount === 'number') {
            parts.push(`${imported.catalogCount} моделей`);
          }
          const msg = `Получено с веб-сервера 1С: ${parts.join(', ')} (${Math.round(durationMs)} мс)`;
          const entry = makeLogEntry(cfg.provider, 'ok', msg, durationMs);
          return {
            ok: true,
            message: msg,
            durationMs: entry.durationMs,
            storesUpdated: imported.stores,
            catalogCount: imported.catalogCount,
            entry,
          };
        }
      }

      const msg = `Веб-сервер 1С доступен (HTTP ${response.status}, ${Math.round(durationMs)} мс).`;
      const entry = makeLogEntry(cfg.provider, 'ok', msg, durationMs);
      return { ok: true, message: msg, durationMs: entry.durationMs, entry };
    } catch {
      const durationMs = performance.now() - startedAt;
      const msg =
        'Не удалось подключиться к веб-серверу 1С. Проверьте URL, доступность в сети и заголовки CORS (или настройте Vite-прокси).';
      const entry = makeLogEntry(cfg.provider, 'error', msg, durationMs);
      return { ok: false, message: msg, durationMs: entry.durationMs, entry };
    }
  }

  // Yandex.Disk provider
  if (cfg.yandexMode === 'public_link') {
    const publicUrl = cfg.yandexPublicUrl.trim();
    if (
      !publicUrl ||
      (!publicUrl.includes('disk.yandex.') && !publicUrl.includes('yadi.sk'))
    ) {
      const msg =
        'Вставьте публичную ссылку Яндекс.Диска (disk.yandex.ru или yadi.sk) либо загрузите JSON-файл вручную.';
      const entry = makeLogEntry(
        cfg.provider,
        'error',
        msg,
        performance.now() - startedAt,
      );
      return { ok: false, message: msg, durationMs: entry.durationMs, entry };
    }

    try {
      const metaUrl = `https://cloud-api.yandex.net/v1/disk/public/resources?public_key=${encodeURIComponent(publicUrl)}`;
      const metaRes = await fetchWithTimeout(metaUrl, { method: 'GET' }, 6000);
      const durationMs = performance.now() - startedAt;

      if (!metaRes.ok) {
        const msg = `Яндекс.Диск вернул HTTP ${metaRes.status}. Проверьте публичный доступ к файлу выгрузки.`;
        const entry = makeLogEntry(cfg.provider, 'error', msg, durationMs);
        return { ok: false, message: msg, durationMs: entry.durationMs, entry };
      }

      const meta = (await metaRes.json()) as {
        name?: string;
        file?: string;
        type?: string;
      };

      if (meta.file) {
        try {
          const dataRes = await fetchWithTimeout(meta.file, { method: 'GET' }, 6000);
          if (dataRes.ok) {
            const payload = (await dataRes.json()) as unknown;
            const imported = applyImportedPayload(payload);
            const totalDuration = performance.now() - startedAt;
            if (imported.stores || typeof imported.catalogCount === 'number') {
              const parts: string[] = [];
              if (imported.stores) parts.push(`${imported.stores.length} магазинов`);
              if (typeof imported.catalogCount === 'number') {
                parts.push(`${imported.catalogCount} моделей`);
              }
              const msg = `Загружено с Яндекс.Диска (${meta.name ?? 'файл'}): ${parts.join(', ')}`;
              const entry = makeLogEntry(cfg.provider, 'ok', msg, totalDuration);
              return {
                ok: true,
                message: msg,
                durationMs: entry.durationMs,
                storesUpdated: imported.stores,
                catalogCount: imported.catalogCount,
                entry,
              };
            }
          }
        } catch {
          // Download URL may block browser CORS — fall through with helpful message
        }
      }

      const msg = `Файл найден на Яндекс.Диске (${meta.name ?? cfg.yandexFileName}). Если браузер блокирует CORS при скачивании, используйте ручной импорт JSON ниже.`;
      const entry = makeLogEntry(cfg.provider, 'ok', msg, durationMs);
      return { ok: true, message: msg, durationMs: entry.durationMs, entry };
    } catch {
      const durationMs = performance.now() - startedAt;
      const msg =
        'Не удалось связаться с API Яндекс.Диска. Проверьте интернет или загрузите JSON-выгрузку вручную.';
      const entry = makeLogEntry(cfg.provider, 'error', msg, durationMs);
      return { ok: false, message: msg, durationMs: entry.durationMs, entry };
    }
  }

  // Yandex.Disk OAuth folder mode
  const token = (runtimeSecret ?? '').trim();
  if (!token) {
    const msg =
      'Введите временный OAuth-токен Яндекс.Диска (хранится только до закрытия вкладки) или выберите режим «Публичная ссылка».';
    const entry = makeLogEntry(
      cfg.provider,
      'error',
      msg,
      performance.now() - startedAt,
    );
    return { ok: false, message: msg, durationMs: entry.durationMs, entry };
  }

  try {
    const cleanFolder = cfg.yandexFolderPath.trim() || '/Skladarium/1C_Exchange';
    const listUrl = `https://cloud-api.yandex.net/v1/disk/resources?path=${encodeURIComponent(cleanFolder)}`;
    const res = await fetchWithTimeout(
      listUrl,
      { method: 'GET', headers: { Authorization: `OAuth ${token}` } },
      6000,
    );
    const durationMs = performance.now() - startedAt;

    if (!res.ok) {
      const msg = `Яндекс.Диск (OAuth) вернул HTTP ${res.status}. Проверьте токен и путь «${cleanFolder}».`;
      const entry = makeLogEntry(cfg.provider, 'error', msg, durationMs);
      return { ok: false, message: msg, durationMs: entry.durationMs, entry };
    }

    const msg = `Папка «${cleanFolder}» на Яндекс.Диске доступна (${Math.round(durationMs)} мс).`;
    const entry = makeLogEntry(cfg.provider, 'ok', msg, durationMs);
    return { ok: true, message: msg, durationMs: entry.durationMs, entry };
  } catch {
    const durationMs = performance.now() - startedAt;
    const msg =
      'Ошибка доступа к Яндекс.Диску по OAuth. Проверьте сеть, CORS или загрузите JSON-выгрузку вручную.';
    const entry = makeLogEntry(cfg.provider, 'error', msg, durationMs);
    return { ok: false, message: msg, durationMs: entry.durationMs, entry };
  }
}

export async function import1CJsonFile(file: File): Promise<Sync1CRunResult> {
  const startedAt = performance.now();
  try {
    const text = await file.text();
    const payload = JSON.parse(text) as unknown;
    const imported = applyImportedPayload(payload);
    const durationMs = performance.now() - startedAt;

    if (!imported.stores && typeof imported.catalogCount !== 'number') {
      const msg = `Файл «${file.name}» не содержит массивов stores / products / items в формате 1С.`;
      const entry = makeLogEntry('yandex_disk', 'error', msg, durationMs);
      return { ok: false, message: msg, durationMs: entry.durationMs, entry };
    }

    const parts: string[] = [];
    if (imported.stores) parts.push(`${imported.stores.length} магазинов`);
    if (typeof imported.catalogCount === 'number') {
      parts.push(`${imported.catalogCount} моделей`);
    }
    const msg = `Импортирован файл «${file.name}»: ${parts.join(', ')}.`;
    const entry = makeLogEntry('yandex_disk', 'ok', msg, durationMs);
    return {
      ok: true,
      message: msg,
      durationMs: entry.durationMs,
      storesUpdated: imported.stores,
      catalogCount: imported.catalogCount,
      entry,
    };
  } catch {
    const durationMs = performance.now() - startedAt;
    const msg = `Не удалось прочитать JSON-файл «${file.name}». Проверьте формат файла.`;
    const entry = makeLogEntry('yandex_disk', 'error', msg, durationMs);
    return { ok: false, message: msg, durationMs: entry.durationMs, entry };
  }
}
