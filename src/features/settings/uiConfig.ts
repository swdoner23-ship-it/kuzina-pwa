import { UI_CONFIG_BASE_KEY, scopedStorageKey } from '../auth/userSettings.ts';

export type ButtonStyleVariant = 'soft' | 'pill' | 'sharp' | 'elevated';
export type ButtonSizeVariant = 'compact' | 'standard' | 'large';
export type AccentVariant = 'blue' | 'emerald' | 'violet' | 'slate' | 'orange';
export type NavStyleVariant = 'bump' | 'flat' | 'floating';
export type NavActionId =
  | 'scanner'
  | 'catalog'
  | 'search'
  | 'bonus'
  | 'calculator'
  | 'fitting'
  | 'settings';
export type StartScreenId = 'scanner' | 'catalog' | 'bonus';

export interface UiConfig {
  buttonStyle: ButtonStyleVariant;
  buttonSize: ButtonSizeVariant;
  accent: AccentVariant;
  navStyle: NavStyleVariant;
  navItems: NavActionId[];
  primaryNavItem: NavActionId;
  startScreen: StartScreenId;
}

export const DEFAULT_UI_CONFIG: UiConfig = {
  buttonStyle: 'soft',
  buttonSize: 'standard',
  accent: 'blue',
  navStyle: 'bump',
  navItems: ['bonus', 'search', 'scanner', 'catalog', 'settings'],
  primaryNavItem: 'scanner',
  startScreen: 'scanner',
};

export interface ButtonStyleOption {
  id: ButtonStyleVariant;
  label: string;
  previewRadius: string;
  previewShadow?: string;
}

export const BUTTON_STYLE_OPTIONS: ButtonStyleOption[] = [
  { id: 'soft', label: 'Классический', previewRadius: '12px' },
  { id: 'pill', label: 'Капсула', previewRadius: '999px' },
  { id: 'sharp', label: 'Строгий', previewRadius: '6px' },
  {
    id: 'elevated',
    label: 'Объёмный',
    previewRadius: '14px',
    previewShadow: '0 6px 14px rgba(15, 23, 42, 0.2)',
  },
];

export interface ButtonSizeOption {
  id: ButtonSizeVariant;
  label: string;
  heightPx: number;
  fontSizePx: number;
}

export const BUTTON_SIZE_OPTIONS: ButtonSizeOption[] = [
  { id: 'compact', label: 'Компактные', heightPx: 40, fontSizePx: 13 },
  { id: 'standard', label: 'Стандарт', heightPx: 46, fontSizePx: 14 },
  { id: 'large', label: 'Крупные', heightPx: 54, fontSizePx: 15 },
];

export interface AccentOption {
  id: AccentVariant;
  label: string;
  primary: string;
  active: string;
  soft: string;
  shadow: string;
}

export const ACCENT_OPTIONS: AccentOption[] = [
  {
    id: 'blue',
    label: 'Синий',
    primary: '#1e6bf1',
    active: '#1557cc',
    soft: '#ebf2fe',
    shadow: '0 10px 26px rgba(30, 107, 241, 0.28)',
  },
  {
    id: 'emerald',
    label: 'Изумруд',
    primary: '#059669',
    active: '#047857',
    soft: '#d1fae5',
    shadow: '0 10px 26px rgba(5, 150, 105, 0.28)',
  },
  {
    id: 'violet',
    label: 'Индиго',
    primary: '#6366f1',
    active: '#4f46e5',
    soft: '#e0e7ff',
    shadow: '0 10px 26px rgba(99, 102, 241, 0.28)',
  },
  {
    id: 'slate',
    label: 'Графит',
    primary: '#334155',
    active: '#1e293b',
    soft: '#e2e8f0',
    shadow: '0 10px 26px rgba(51, 65, 85, 0.28)',
  },
  {
    id: 'orange',
    label: 'Терракота',
    primary: '#ea580c',
    active: '#c2410c',
    soft: '#ffedd5',
    shadow: '0 10px 26px rgba(234, 88, 12, 0.28)',
  },
];

export const NAV_STYLE_OPTIONS: Array<{ id: NavStyleVariant; label: string }> = [
  { id: 'bump', label: 'С выпуклой' },
  { id: 'flat', label: 'Ровная' },
  { id: 'floating', label: 'Парящая' },
];

export interface NavActionMeta {
  id: NavActionId;
  label: string;
  locked?: boolean;
}

export const NAV_ACTION_CATALOG: NavActionMeta[] = [
  { id: 'scanner', label: 'Сканер' },
  { id: 'catalog', label: 'Товары' },
  { id: 'search', label: 'Поиск' },
  { id: 'bonus', label: 'Бонусы' },
  { id: 'calculator', label: 'Расчёт' },
  { id: 'fitting', label: 'Примерка' },
  { id: 'settings', label: 'Настройки', locked: true },
];

export const START_SCREEN_OPTIONS: Array<{ id: StartScreenId; label: string }> = [
  { id: 'scanner', label: 'Сканер' },
  { id: 'catalog', label: 'Товары' },
  { id: 'bonus', label: 'Бонусы' },
];

const VALID_BTN_STYLES = new Set<ButtonStyleVariant>(['soft', 'pill', 'sharp', 'elevated']);
const VALID_BTN_SIZES = new Set<ButtonSizeVariant>(['compact', 'standard', 'large']);
const VALID_ACCENTS = new Set<AccentVariant>(['blue', 'emerald', 'violet', 'slate', 'orange']);
const VALID_NAV_STYLES = new Set<NavStyleVariant>(['bump', 'flat', 'floating']);
const VALID_NAV_ITEMS = new Set<NavActionId>(NAV_ACTION_CATALOG.map((x) => x.id));
const VALID_START_SCREENS = new Set<StartScreenId>(['scanner', 'catalog', 'bonus']);

export function getNavActionLabel(id: NavActionId): string {
  return NAV_ACTION_CATALOG.find((item) => item.id === id)?.label ?? id;
}

export function sanitizeUiConfig(raw: unknown): UiConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_UI_CONFIG,
      navItems: [...DEFAULT_UI_CONFIG.navItems],
    };
  }
  const src = raw as Partial<UiConfig>;

  const buttonStyle = VALID_BTN_STYLES.has(src.buttonStyle as ButtonStyleVariant)
    ? (src.buttonStyle as ButtonStyleVariant)
    : DEFAULT_UI_CONFIG.buttonStyle;

  const buttonSize = VALID_BTN_SIZES.has(src.buttonSize as ButtonSizeVariant)
    ? (src.buttonSize as ButtonSizeVariant)
    : DEFAULT_UI_CONFIG.buttonSize;

  const accent = VALID_ACCENTS.has(src.accent as AccentVariant)
    ? (src.accent as AccentVariant)
    : DEFAULT_UI_CONFIG.accent;

  const navStyle = VALID_NAV_STYLES.has(src.navStyle as NavStyleVariant)
    ? (src.navStyle as NavStyleVariant)
    : DEFAULT_UI_CONFIG.navStyle;

  const startScreen = VALID_START_SCREENS.has(src.startScreen as StartScreenId)
    ? (src.startScreen as StartScreenId)
    : DEFAULT_UI_CONFIG.startScreen;

  const seen = new Set<NavActionId>();
  const navItems: NavActionId[] = [];
  if (Array.isArray(src.navItems)) {
    for (const item of src.navItems) {
      if (VALID_NAV_ITEMS.has(item as NavActionId) && !seen.has(item as NavActionId)) {
        seen.add(item as NavActionId);
        navItems.push(item as NavActionId);
      }
    }
  }
  if (!seen.has('settings')) {
    navItems.push('settings');
    seen.add('settings');
  }
  if (navItems.length < 3) {
    for (const fallback of DEFAULT_UI_CONFIG.navItems) {
      if (navItems.length >= 3) break;
      if (!seen.has(fallback)) {
        seen.add(fallback);
        navItems.unshift(fallback);
      }
    }
  }
  const clampedItems = navItems.slice(0, 5);
  if (!clampedItems.includes('settings')) {
    clampedItems[clampedItems.length - 1] = 'settings';
  }

  const primaryNavItem =
    VALID_NAV_ITEMS.has(src.primaryNavItem as NavActionId) &&
    clampedItems.includes(src.primaryNavItem as NavActionId)
      ? (src.primaryNavItem as NavActionId)
      : clampedItems.includes('scanner')
        ? 'scanner'
        : clampedItems[Math.floor(clampedItems.length / 2)];

  return {
    buttonStyle,
    buttonSize,
    accent,
    navStyle,
    navItems: clampedItems,
    primaryNavItem,
    startScreen,
  };
}

export function loadUiConfig(userId?: string | null): UiConfig {
  try {
    const raw = window.localStorage.getItem(scopedStorageKey(UI_CONFIG_BASE_KEY, userId));
    if (!raw) {
      return { ...DEFAULT_UI_CONFIG, navItems: [...DEFAULT_UI_CONFIG.navItems] };
    }
    return sanitizeUiConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_UI_CONFIG, navItems: [...DEFAULT_UI_CONFIG.navItems] };
  }
}

export function saveUiConfig(config: UiConfig, userId?: string | null): UiConfig {
  const clean = sanitizeUiConfig(config);
  try {
    window.localStorage.setItem(
      scopedStorageKey(UI_CONFIG_BASE_KEY, userId),
      JSON.stringify(clean),
    );
  } catch {
    // Ignore storage failures
  }
  return clean;
}

export function resetUiConfig(userId?: string | null): UiConfig {
  return saveUiConfig(
    { ...DEFAULT_UI_CONFIG, navItems: [...DEFAULT_UI_CONFIG.navItems] },
    userId,
  );
}

export function applyUiConfigToDocument(config: UiConfig): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.btnStyle = config.buttonStyle;
  root.dataset.btnSize = config.buttonSize;
  root.dataset.navStyle = config.navStyle;

  const accent = ACCENT_OPTIONS.find((a) => a.id === config.accent) ?? ACCENT_OPTIONS[0];
  root.style.setProperty('--kz-primary', accent.primary);
  root.style.setProperty('--kz-primary-active', accent.active);
  root.style.setProperty('--kz-primary-soft', accent.soft);
  root.style.setProperty('--kz-shadow-primary', accent.shadow);

  const btnStyle =
    BUTTON_STYLE_OPTIONS.find((s) => s.id === config.buttonStyle) ?? BUTTON_STYLE_OPTIONS[0];
  root.style.setProperty('--kz-btn-radius', btnStyle.previewRadius);

  const btnSize =
    BUTTON_SIZE_OPTIONS.find((s) => s.id === config.buttonSize) ?? BUTTON_SIZE_OPTIONS[1];
  root.style.setProperty('--kz-btn-height', `${btnSize.heightPx}px`);
  root.style.setProperty('--kz-btn-font-size', `${btnSize.fontSizePx}px`);
}
