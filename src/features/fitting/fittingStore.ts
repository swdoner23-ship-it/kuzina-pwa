import { FITTING_BASKET_BASE_KEY, scopedStorageKey } from '../auth/userSettings.ts';

export interface FittingItem {
  id: string;
  productId: string;
  article: string;
  name: string;
  size: string;
  price: number;
  imageUrl: string;
  storeName: string;
  barcode: string | null;
  picked: boolean;
  addedAt: string;
}

export function makeFittingId(productId: string, size: string): string {
  return `${productId}::${size}`;
}

export function loadFittingBasket(userId?: string | null): FittingItem[] {
  try {
    const raw = window.localStorage.getItem(
      scopedStorageKey(FITTING_BASKET_BASE_KEY, userId),
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is FittingItem => {
      if (!item || typeof item !== 'object') return false;
      const c = item as Partial<FittingItem>;
      return (
        typeof c.id === 'string' &&
        typeof c.productId === 'string' &&
        typeof c.name === 'string' &&
        typeof c.size === 'string'
      );
    });
  } catch {
    return [];
  }
}

export function saveFittingBasket(
  items: FittingItem[],
  userId?: string | null,
): FittingItem[] {
  try {
    window.localStorage.setItem(
      scopedStorageKey(FITTING_BASKET_BASE_KEY, userId),
      JSON.stringify(items),
    );
  } catch {
    // Ignore storage quota or private mode errors
  }
  return items;
}

export function addFittingItem(
  items: FittingItem[],
  entry: Omit<FittingItem, 'id' | 'picked' | 'addedAt'>,
  userId?: string | null,
): FittingItem[] {
  const id = makeFittingId(entry.productId, entry.size);
  if (items.some((i) => i.id === id)) {
    return saveFittingBasket(items.filter((i) => i.id !== id), userId);
  }
  const nextItem: FittingItem = {
    ...entry,
    id,
    picked: false,
    addedAt: new Date().toISOString(),
  };
  return saveFittingBasket([nextItem, ...items], userId);
}

export function toggleFittingPicked(
  items: FittingItem[],
  id: string,
  userId?: string | null,
): FittingItem[] {
  return saveFittingBasket(
    items.map((item) =>
      item.id === id ? { ...item, picked: !item.picked } : item,
    ),
    userId,
  );
}

export function removeFittingItem(
  items: FittingItem[],
  id: string,
  userId?: string | null,
): FittingItem[] {
  return saveFittingBasket(items.filter((item) => item.id !== id), userId);
}

export function clearFittingBasket(userId?: string | null): FittingItem[] {
  return saveFittingBasket([], userId);
}
