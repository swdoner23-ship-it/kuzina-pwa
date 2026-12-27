import { getActiveUserKey } from './authStore.ts';

export const MY_STORE_BASE_KEY = 'skladarium_my_store_id_v1';
export const HOME_LAYOUT_BASE_KEY = 'skladarium_home_layout_v3';
export const UI_CONFIG_BASE_KEY = 'skladarium_ui_config_v1';
export const SYNC_CONFIG_BASE_KEY = 'skladarium_1c_sync_config_v1';
export const FITTING_BASKET_BASE_KEY = 'skladarium_fitting_basket_v1';
export const SCAN_HISTORY_BASE_KEY = 'skladarium_scan_history_v1';

export function scopedStorageKey(baseKey: string, userId?: string | null): string {
  const uid = userId !== undefined ? userId : getActiveUserKey();
  return uid ? `${baseKey}::${uid}` : baseKey;
}

export function loadUserStoreId(userId: string): string {
  try {
    return window.localStorage.getItem(scopedStorageKey(MY_STORE_BASE_KEY, userId)) ?? '';
  } catch {
    return '';
  }
}

export function saveUserStoreId(userId: string, storeId: string): void {
  try {
    window.localStorage.setItem(scopedStorageKey(MY_STORE_BASE_KEY, userId), storeId);
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function resetUserPersonalSettings(userId: string): void {
  const bases = [
    HOME_LAYOUT_BASE_KEY,
    UI_CONFIG_BASE_KEY,
    MY_STORE_BASE_KEY,
    SYNC_CONFIG_BASE_KEY,
    FITTING_BASKET_BASE_KEY,
    SCAN_HISTORY_BASE_KEY,
  ];
  try {
    for (const base of bases) {
      window.localStorage.removeItem(scopedStorageKey(base, userId));
    }
  } catch {
    // Ignore storage failures
  }
}
