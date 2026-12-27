import type { ProductImageOut } from '../../api/types.ts';

export interface FilterOption {
  value: string;
  label: string;
}

export const SIZE_OPTIONS: string[] = [
  '36',
  '37',
  '38',
  '39',
  '40',
  '41',
  '42',
  '43',
  '44',
  '45',
];

export const GENDER_OPTIONS: FilterOption[] = [
  { value: '', label: 'Все' },
  { value: 'female', label: 'Женская' },
  { value: 'male', label: 'Мужская' },
  { value: 'unisex', label: 'Унисекс' },
];

export const SEASON_OPTIONS: FilterOption[] = [
  { value: '', label: 'Все' },
  { value: 'winter', label: 'Зима' },
  { value: 'demi-season', label: 'Демисезон' },
  { value: 'summer', label: 'Лето' },
];

const rubFormatter = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 0,
});

export function formatRub(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${rubFormatter.format(safe)} ₽`;
}

export function formatGender(value?: string | null): string {
  const normalized = (value ?? '').trim().toLowerCase();
  if (normalized === 'female') return 'Женская';
  if (normalized === 'male') return 'Мужская';
  if (normalized === 'unisex') return 'Унисекс';
  return value ?? '';
}

export function formatSeason(value?: string | null): string {
  const normalized = (value ?? '').trim().toLowerCase();
  if (normalized === 'winter') return 'Зима';
  if (normalized === 'demi-season' || normalized === 'demiseason') {
    return 'Демисезон';
  }
  if (normalized === 'summer') return 'Лето';
  return value ?? '';
}

export function getDiscountPercent(
  price: number,
  oldPrice?: number | null,
): number | null {
  if (!oldPrice || oldPrice <= price || oldPrice <= 0) return null;
  const pct = Math.round(((oldPrice - price) / oldPrice) * 100);
  return pct > 0 ? pct : null;
}

export function getSortedImages(images: ProductImageOut[]): ProductImageOut[] {
  if (!Array.isArray(images) || images.length === 0) return [];
  return [...images].sort((a, b) => {
    if (a.is_main !== b.is_main) return a.is_main ? -1 : 1;
    return a.sort_order - b.sort_order;
  });
}

export function pluralModels(count: number): string {
  const abs = Math.abs(count) % 100;
  const last = abs % 10;
  if (abs >= 11 && abs <= 19) return `${count} моделей`;
  if (last === 1) return `${count} модель`;
  if (last >= 2 && last <= 4) return `${count} модели`;
  return `${count} моделей`;
}

export function formatPhoneHref(phone: string): string {
  const trimmed = phone.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  return `tel:${hasPlus ? '+' : ''}${digits}`;
}
