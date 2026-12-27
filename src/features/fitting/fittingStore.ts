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

const FITTING_STORAGE_KEY = 'urbera_fitting_basket_v1';

export function makeFittingId(productId: string, size: string): string {
  return `${productId}::${size}`;
}

export function loadFittingBasket(): FittingItem[] {
  try {
    const raw = window.localStorage.getItem(FITTING_STORAGE_KEY);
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

export function saveFittingBasket(items: FittingItem[]): FittingItem[] {
  try {
    window.localStorage.setItem(FITTING_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota or private mode errors
  }
  return items;
}

export function addFittingItem(
  items: FittingItem[],
  entry: Omit<FittingItem, 'id' | 'picked' | 'addedAt'>,
): FittingItem[] {
  const id = makeFittingId(entry.productId, entry.size);
  if (items.some((i) => i.id === id)) {
    return items.filter((i) => i.id !== id);
  }
  const nextItem: FittingItem = {
    ...entry,
    id,
    picked: false,
    addedAt: new Date().toISOString(),
  };
  return saveFittingBasket([nextItem, ...items]);
}

export function toggleFittingPicked(
  items: FittingItem[],
  id: string,
): FittingItem[] {
  return saveFittingBasket(
    items.map((item) =>
      item.id === id ? { ...item, picked: !item.picked } : item,
    ),
  );
}

export function removeFittingItem(
  items: FittingItem[],
  id: string,
): FittingItem[] {
  return saveFittingBasket(items.filter((item) => item.id !== id));
}

export function clearFittingBasket(): FittingItem[] {
  return saveFittingBasket([]);
}
