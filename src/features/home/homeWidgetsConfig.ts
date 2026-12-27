import { getActiveUserKey } from '../auth/authStore.ts';
import { HOME_LAYOUT_BASE_KEY, scopedStorageKey } from '../auth/userSettings.ts';

export type HomeItemId =
  | 'scanner'
  | 'catalog'
  | 'settings'
  | 'certificate'
  | 'bonus'
  | 'calculator'
  | 'storeCard'
  | 'recentHistory'
  | 'cacheStatus';

export interface HomeLayoutConfig {
  enabledItems: HomeItemId[];
  primaryItem: HomeItemId;
}

export interface HomeItemMeta {
  id: HomeItemId;
  label: string;
  shortDesc: string;
  kind: 'core' | 'quick' | 'widget';
  locked?: boolean;
}

export const HOME_ITEMS: HomeItemMeta[] = [
  { id: 'scanner', label: 'Сканер', shortDesc: 'Камера, фото, ручной ввод', kind: 'core' },
  { id: 'bonus', label: 'Бонусы', shortDesc: 'Карта или телефон', kind: 'core' },
  { id: 'catalog', label: 'Товары', shortDesc: 'Подбор обуви и остатки', kind: 'core' },
  { id: 'settings', label: 'Настройки', shortDesc: 'Магазин, 1С, сервер', kind: 'core', locked: true },
  { id: 'certificate', label: 'Сертификат', shortDesc: 'Проверить номинал', kind: 'quick' },
  { id: 'calculator', label: 'Калькулятор', shortDesc: 'Сумма к доплате', kind: 'quick' },
  { id: 'storeCard', label: 'Магазин', shortDesc: 'Текущий филиал', kind: 'widget' },
  { id: 'recentHistory', label: 'История', shortDesc: 'Последние проверки', kind: 'widget' },
  { id: 'cacheStatus', label: 'Связь и кэш', shortDesc: 'Статус шлюза и кэш', kind: 'widget' },
];

const VALID_IDS = new Set<HomeItemId>(HOME_ITEMS.map((i) => i.id));
const HOME_LAYOUT_STORAGE_KEY = HOME_LAYOUT_BASE_KEY;
const LEGACY_LAYOUT_V2_KEY = 'skladarium_home_layout_v2';
const LEGACY_WIDGETS_KEY = 'skladarium_home_widgets_v1';

export const DEFAULT_HOME_LAYOUT: HomeLayoutConfig = {
  enabledItems: ['scanner', 'bonus', 'catalog', 'settings'],
  primaryItem: 'scanner',
};

function normalizeLayout(raw: Partial<HomeLayoutConfig>): HomeLayoutConfig {
  const seen = new Set<HomeItemId>();
  const enabled: HomeItemId[] = [];

  if (Array.isArray(raw.enabledItems)) {
    for (const id of raw.enabledItems) {
      if (VALID_IDS.has(id) && !seen.has(id)) {
        seen.add(id);
        enabled.push(id);
      }
    }
  }

  // Always keep Settings accessible
  if (!seen.has('settings')) {
    enabled.push('settings');
    seen.add('settings');
  }

  const primaryItem: HomeItemId =
    raw.primaryItem && seen.has(raw.primaryItem)
      ? raw.primaryItem
      : seen.has('scanner')
        ? 'scanner'
        : enabled[0];

  return {
    enabledItems: enabled,
    primaryItem,
  };
}

export function loadHomeLayout(userId?: string | null): HomeLayoutConfig {
  const uid = userId !== undefined ? userId : getActiveUserKey();
  try {
    const rawV3 = window.localStorage.getItem(scopedStorageKey(HOME_LAYOUT_STORAGE_KEY, uid));
    if (rawV3) {
      return normalizeLayout(JSON.parse(rawV3) as Partial<HomeLayoutConfig>);
    }

    // For authenticated users with no saved profile yet, always start with clean defaults
    if (uid) {
      return {
        enabledItems: [...DEFAULT_HOME_LAYOUT.enabledItems],
        primaryItem: DEFAULT_HOME_LAYOUT.primaryItem,
      };
    }

    // Soft migration from v2 — ensure default "bonus" button is included if user had the old 3-button default
    const rawV2 = window.localStorage.getItem(LEGACY_LAYOUT_V2_KEY);
    if (rawV2) {
      const v2 = normalizeLayout(JSON.parse(rawV2) as Partial<HomeLayoutConfig>);
      const items: HomeItemId[] = v2.enabledItems.includes('bonus')
        ? v2.enabledItems
        : ['scanner', 'bonus', 'catalog', 'settings', ...v2.enabledItems];
      return normalizeLayout({ enabledItems: items, primaryItem: v2.primaryItem });
    }

    // Soft migration from legacy v1 boolean map
    const rawV1 = window.localStorage.getItem(LEGACY_WIDGETS_KEY);
    if (rawV1) {
      const legacy = JSON.parse(rawV1) as Record<string, boolean>;
      const migrated: HomeItemId[] = ['scanner', 'bonus', 'catalog', 'settings'];
      const extras: HomeItemId[] = [
        'certificate',
        'calculator',
        'storeCard',
        'recentHistory',
        'cacheStatus',
      ];
      for (const key of extras) {
        if (legacy[key]) migrated.push(key);
      }
      return normalizeLayout({ enabledItems: migrated, primaryItem: 'scanner' });
    }
  } catch {
    // Ignore storage parse or quota issues
  }
  return {
    enabledItems: [...DEFAULT_HOME_LAYOUT.enabledItems],
    primaryItem: DEFAULT_HOME_LAYOUT.primaryItem,
  };
}

export function saveHomeLayout(
  cfg: HomeLayoutConfig,
  userId?: string | null,
): HomeLayoutConfig {
  const normalized = normalizeLayout(cfg);
  try {
    window.localStorage.setItem(
      scopedStorageKey(HOME_LAYOUT_STORAGE_KEY, userId),
      JSON.stringify(normalized),
    );
  } catch {
    // Ignore storage quota or private browsing errors
  }
  return normalized;
}

export function toggleHomeItem(
  cfg: HomeLayoutConfig,
  id: HomeItemId,
): { config: HomeLayoutConfig; blocked?: boolean } {
  const isEnabled = cfg.enabledItems.includes(id);
  if (isEnabled && id === 'settings') {
    return { config: cfg, blocked: true };
  }

  if (isEnabled) {
    const nextEnabled = cfg.enabledItems.filter((item) => item !== id);
    const nextPrimary =
      cfg.primaryItem === id
        ? nextEnabled.includes('scanner')
          ? 'scanner'
          : nextEnabled[0]
        : cfg.primaryItem;
    return {
      config: normalizeLayout({ enabledItems: nextEnabled, primaryItem: nextPrimary }),
    };
  }

  return {
    config: normalizeLayout({
      enabledItems: [...cfg.enabledItems, id],
      primaryItem: cfg.primaryItem,
    }),
  };
}

export function setPrimaryHomeItem(
  cfg: HomeLayoutConfig,
  id: HomeItemId,
): HomeLayoutConfig {
  const enabled = cfg.enabledItems.includes(id)
    ? cfg.enabledItems
    : [...cfg.enabledItems, id];
  return normalizeLayout({ enabledItems: enabled, primaryItem: id });
}

export function enableAllHomeItems(cfg: HomeLayoutConfig): HomeLayoutConfig {
  return normalizeLayout({
    enabledItems: HOME_ITEMS.map((item) => item.id),
    primaryItem: cfg.primaryItem,
  });
}

export function resetHomeLayout(): HomeLayoutConfig {
  return {
    enabledItems: [...DEFAULT_HOME_LAYOUT.enabledItems],
    primaryItem: DEFAULT_HOME_LAYOUT.primaryItem,
  };
}

export function getHomeItemLabel(id: HomeItemId): string {
  return HOME_ITEMS.find((item) => item.id === id)?.label ?? id;
}
