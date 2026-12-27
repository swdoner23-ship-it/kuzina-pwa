export const DEFAULT_GATEWAY_URL = 'http://127.0.0.1:8086';

export type ApiConnectionMode = 'proxy' | 'direct';

export interface ApiConfig {
  mode: ApiConnectionMode;
  customUrl: string;
}

const STORAGE_KEY = 'skladarium_api_config_v1';

const DEFAULT_CONFIG: ApiConfig = {
  mode: 'proxy',
  customUrl: DEFAULT_GATEWAY_URL,
};

function stripTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function isValidMode(value: unknown): value is ApiConnectionMode {
  return value === 'proxy' || value === 'direct';
}

export function getApiConfig(): ApiConfig {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    const parsed = JSON.parse(raw) as Partial<ApiConfig>;
    return {
      mode: isValidMode(parsed.mode) ? parsed.mode : DEFAULT_CONFIG.mode,
      customUrl:
        typeof parsed.customUrl === 'string' && parsed.customUrl.trim().length > 0
          ? stripTrailingSlash(parsed.customUrl)
          : DEFAULT_GATEWAY_URL,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveApiConfig(cfg: ApiConfig): ApiConfig {
  const normalized: ApiConfig = {
    mode: isValidMode(cfg.mode) ? cfg.mode : 'proxy',
    customUrl:
      cfg.customUrl && cfg.customUrl.trim().length > 0
        ? stripTrailingSlash(cfg.customUrl)
        : DEFAULT_GATEWAY_URL,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota or private mode failures
  }
  return normalized;
}

export function resetApiConfig(): ApiConfig {
  const next: ApiConfig = { ...DEFAULT_CONFIG };
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage failures
  }
  return next;
}

export function getApiBaseUrl(): string {
  const cfg = getApiConfig();
  if (cfg.mode === 'proxy') return '';
  return stripTrailingSlash(cfg.customUrl || DEFAULT_GATEWAY_URL);
}

export function getDisplayedGatewayUrl(): string {
  const cfg = getApiConfig();
  const target = stripTrailingSlash(cfg.customUrl || DEFAULT_GATEWAY_URL);
  return cfg.mode === 'proxy' ? `Прокси → ${target}` : target;
}

export function resolveMediaUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return trimmed;
  }
  const base = getApiBaseUrl();
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${base}${normalizedPath}`;
}
