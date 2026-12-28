import {
  ApiError,
  checkBonusBalance,
  checkGiftCardNominal,
  fetchAllCatalogForCache,
  fetchProductById,
  normalizePhoneInput,
} from '../../api/skladariumApi.ts';
import {
  findProductByBarcode,
  initOfflineCache,
  loadCatalogCache,
} from '../../api/offlineCache.ts';
import type {
  BarcodeMatch,
  BonusBalanceResponse,
  GiftCardNominalResponse,
} from '../../api/types.ts';
import { SCAN_HISTORY_BASE_KEY, scopedStorageKey } from '../auth/userSettings.ts';
import { recordAuditEvent } from '../admin/auditLog.ts';

export type ScanMode = 'auto' | 'certificate' | 'bonus';

export type LookupResult =
  | {
      kind: 'certificate';
      data: GiftCardNominalResponse;
      rawQuery: string;
      mismatchNotice?: string;
    }
  | {
      kind: 'bonus';
      data: BonusBalanceResponse;
      rawQuery: string;
      mismatchNotice?: string;
    }
  | {
      kind: 'product';
      match: BarcodeMatch;
      rawQuery: string;
      mismatchNotice?: string;
    }
  | {
      kind: 'not_found';
      rawQuery: string;
      mode: ScanMode;
      suggestion: string;
    }
  | {
      kind: 'error';
      rawQuery: string;
      message: string;
      isNetwork: boolean;
    };

export interface HistoryItem {
  id: string;
  rawQuery: string;
  kind: 'certificate' | 'bonus' | 'product';
  title: string;
  subtitle: string;
  mode: ScanMode;
  timestamp: string;
}

const HISTORY_STORAGE_KEY = SCAN_HISTORY_BASE_KEY;
const MAX_HISTORY_ITEMS = 8;

type InputShape = 'phone' | 'bonus_code' | 'bonus_barcode' | 'gift_barcode' | 'shoe_barcode' | 'other';

export interface InputPreview {
  kind: 'phone' | 'bonus_code' | 'bonus_barcode' | 'gift_barcode' | 'shoe_barcode';
  label: string;
}

export function detectInputPreview(raw: string): InputPreview | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const compact = trimmed.replace(/\s+/g, '');
  const digits = trimmed.replace(/\D/g, '');
  const hasLetters = /[a-zA-Zа-яА-Я]/.test(trimmed);

  if (/^KZ-?\d*$/i.test(compact) && compact.toUpperCase().startsWith('KZ')) {
    return { kind: 'bonus_code', label: 'Бонусная карта' };
  }
  if (!hasLetters && /^2000\d*/.test(digits) && digits.length >= 4) {
    return { kind: 'gift_barcode', label: 'Подарочный сертификат' };
  }
  if (!hasLetters && /^2900\d*/.test(digits) && digits.length >= 4) {
    return { kind: 'bonus_barcode', label: 'Бонусная карта' };
  }
  if (!hasLetters && /^46\d+/.test(digits) && digits.length >= 4) {
    return { kind: 'shoe_barcode', label: 'Коробка обуви' };
  }
  if (
    !hasLetters &&
    digits.length >= 2 &&
    digits.length <= 11 &&
    (trimmed.startsWith('+7') ||
      trimmed.startsWith('(') ||
      digits.startsWith('89') ||
      digits.startsWith('79') ||
      (digits.startsWith('9') && digits.length <= 10))
  ) {
    return { kind: 'phone', label: 'Телефон' };
  }
  return null;
}

export function formatRuPhoneMask(raw: string, allowAutoOnNine = false): string {
  const trimmed = raw.trimStart();
  if (!trimmed) return '';
  if (/[a-zA-Zа-яА-Я]/.test(trimmed)) return raw;

  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return raw;

  // Never interfere with barcodes (13-digit 2000/2900/46...) or longer strings
  if (
    digits.length > 11 ||
    digits.startsWith('2000') ||
    digits.startsWith('2900') ||
    digits.startsWith('46')
  ) {
    return raw;
  }

  const startsPhone =
    trimmed.startsWith('+7') ||
    trimmed.startsWith('89') ||
    trimmed.startsWith('79') ||
    (allowAutoOnNine && digits.startsWith('9')) ||
    (digits.startsWith('8') && digits.length >= 2 && digits[1] === '9');

  if (!startsPhone) return raw;

  let local = digits;
  if (trimmed.startsWith('+7') || digits.startsWith('7') || digits.startsWith('8')) {
    local = digits.slice(1);
  }
  local = local.slice(0, 10);

  let formatted = '+7';
  if (local.length > 0) formatted += ` (${local.slice(0, 3)}`;
  if (local.length >= 3) formatted += ')';
  if (local.length > 3) formatted += ` ${local.slice(3, 6)}`;
  if (local.length > 6) formatted += `-${local.slice(6, 8)}`;
  if (local.length > 8) formatted += `-${local.slice(8, 10)}`;
  return formatted;
}

function detectInputShape(raw: string): {
  shape: InputShape;
  compact: string;
  digits: string;
  normalizedBonus: string;
} {
  const trimmed = raw.trim();
  const compact = trimmed.replace(/\s+/g, '');
  const digits = trimmed.replace(/\D/g, '');
  const hasLetters = /[a-zA-Zа-яА-Я]/.test(trimmed);

  if (/^KZ-\d+$/i.test(compact)) {
    return {
      shape: 'bonus_code',
      compact: compact.toUpperCase(),
      digits,
      normalizedBonus: compact.toUpperCase(),
    };
  }

  if (
    !hasLetters &&
    ((trimmed.startsWith('+7') && digits.length === 11) ||
      (digits.length === 11 && (digits.startsWith('8') || digits.startsWith('7'))) ||
      (digits.length === 10 && digits.startsWith('9')))
  ) {
    return {
      shape: 'phone',
      compact,
      digits,
      normalizedBonus: normalizePhoneInput(trimmed),
    };
  }

  if (!hasLetters && /^2900\d+$/.test(digits)) {
    return {
      shape: 'bonus_barcode',
      compact: digits,
      digits,
      normalizedBonus: digits,
    };
  }

  if (!hasLetters && /^2000\d+$/.test(digits)) {
    return {
      shape: 'gift_barcode',
      compact: digits,
      digits,
      normalizedBonus: digits,
    };
  }

  if (!hasLetters && /^46\d+$/.test(digits)) {
    return {
      shape: 'shoe_barcode',
      compact: digits,
      digits,
      normalizedBonus: digits,
    };
  }

  return {
    shape: 'other',
    compact,
    digits,
    normalizedBonus: normalizePhoneInput(trimmed),
  };
}

function formatPriceRub(amount: number): string {
  return `${Math.round(amount).toLocaleString('ru-RU')} ₽`;
}

function formatBonusCount(balance: number): string {
  const rounded = Math.round(balance);
  const abs = Math.abs(rounded) % 100;
  const last = abs % 10;
  let word = 'бонусов';
  if (abs < 11 || abs > 19) {
    if (last === 1) word = 'бонус';
    else if (last >= 2 && last <= 4) word = 'бонуса';
  }
  return `${rounded.toLocaleString('ru-RU')} ${word}`;
}

export function loadScanHistory(userId?: string | null): HistoryItem[] {
  try {
    const raw = window.localStorage.getItem(
      scopedStorageKey(HISTORY_STORAGE_KEY, userId),
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is HistoryItem => {
        if (!item || typeof item !== 'object') return false;
        const candidate = item as Partial<HistoryItem>;
        return (
          typeof candidate.id === 'string' &&
          typeof candidate.rawQuery === 'string' &&
          typeof candidate.title === 'string' &&
          typeof candidate.subtitle === 'string' &&
          (candidate.kind === 'certificate' ||
            candidate.kind === 'bonus' ||
            candidate.kind === 'product')
        );
      })
      .slice(0, MAX_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

export function clearScanHistory(userId?: string | null): void {
  try {
    window.localStorage.removeItem(scopedStorageKey(HISTORY_STORAGE_KEY, userId));
  } catch {
    // Ignore storage failures
  }
}

function saveHistoryEntry(result: LookupResult, mode: ScanMode): void {
  if (result.kind !== 'certificate' && result.kind !== 'bonus' && result.kind !== 'product') {
    return;
  }

  let key = result.rawQuery.trim().toLowerCase();
  let title = result.rawQuery.trim();
  let subtitle = '';

  if (result.kind === 'certificate') {
    key = `cert:${result.data.barcode}`;
    title =
      typeof result.data.nominal === 'number'
        ? `Сертификат ${formatPriceRub(result.data.nominal)}`
        : 'Подарочный сертификат';
    subtitle = result.data.barcode;
  } else if (result.kind === 'bonus') {
    key = `bonus:${result.data.card_number ?? result.data.phone ?? result.data.query}`;
    title = result.data.client_name || 'Бонусная карта';
    const balance = typeof result.data.balance === 'number' ? result.data.balance : 0;
    const cardLabel = result.data.card_number ?? result.data.phone ?? result.rawQuery;
    subtitle = `${formatBonusCount(balance)} · ${cardLabel}`;
  } else {
    key = `prod:${result.match.barcode}`;
    title = result.match.product.name;
    subtitle = `Размер ${result.match.size} · ${result.match.barcode}`;
  }

  const entry: HistoryItem = {
    id: key,
    rawQuery: result.rawQuery.trim(),
    kind: result.kind,
    title,
    subtitle,
    mode,
    timestamp: new Date().toISOString(),
  };

  const existing = loadScanHistory().filter((item) => item.id !== key);
  const next = [entry, ...existing].slice(0, MAX_HISTORY_ITEMS);

  try {
    window.localStorage.setItem(
      scopedStorageKey(HISTORY_STORAGE_KEY),
      JSON.stringify(next),
    );
  } catch {
    // Ignore quota / private browsing errors
  }
}

function isNetworkOrTimeoutError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.kind === 'network' ||
      error.kind === 'timeout' ||
      (error.kind === 'http' && (error.status ?? 0) >= 500))
  );
}

function describeLookupError(error: unknown): { message: string; isNetwork: boolean } {
  if (error instanceof ApiError) {
    if (error.kind === 'timeout') {
      return {
        message: 'Сервер отвечает слишком долго. Проверьте Wi‑Fi в магазине и повторите попытку.',
        isNetwork: true,
      };
    }
    if (error.kind === 'network' || (error.kind === 'http' && (error.status ?? 0) >= 500)) {
      return {
        message: 'Нет связи с сервером. Проверьте Wi‑Fi в магазине и повторите попытку.',
        isNetwork: true,
      };
    }
    return {
      message: error.message || 'Не удалось выполнить проверку. Попробуйте ещё раз.',
      isNetwork: false,
    };
  }
  return {
    message: 'Произошла ошибка при проверке. Попробуйте ещё раз.',
    isNetwork: false,
  };
}

async function lookupProductInCacheOrFetch(barcode: string): Promise<BarcodeMatch | null> {
  const clean = barcode.trim();
  if (!clean) return null;

  let cached = loadCatalogCache();
  if (!cached || cached.items.length === 0) {
    await initOfflineCache();
    cached = loadCatalogCache();
  }
  if (cached && cached.items.length > 0) {
    return findProductByBarcode(cached.items, clean);
  }

  // Cache is empty — fetch catalog once so shoe-box scanning works out of the box
  const fetched = await fetchAllCatalogForCache();
  return findProductByBarcode(fetched.data, clean);
}

async function tryCheckGiftCard(barcode: string): Promise<GiftCardNominalResponse | null> {
  const clean = barcode.trim();
  if (!clean) return null;
  const res = await checkGiftCardNominal(clean);
  return res.found ? res : null;
}

async function tryCheckBonus(query: string): Promise<BonusBalanceResponse | null> {
  const clean = query.trim();
  if (!clean) return null;
  const res = await checkBonusBalance(clean);
  return res.found ? res : null;
}

function makeNotFoundSuggestion(mode: ScanMode, shape: InputShape): string {
  if (mode === 'certificate') {
    return 'Проверьте 13 цифр под штрихкодом сертификата (обычно начинаются с 2000).';
  }
  if (mode === 'bonus') {
    return 'Введите телефон клиента (+7…), номер карты KZ-… или отсканируйте штрихкод карты.';
  }
  if (shape === 'phone') {
    return 'Проверьте цифры номера телефона — клиент с таким номером пока не найден.';
  }
  if (shape === 'shoe_barcode') {
    return 'Штрихкод не найден в каталоге. Попробуйте найти модель по названию в разделе «Поиск».';
  }
  return 'Проверьте код или переключитесь между «Сертификат» и «Бонусы». Можно также ввести телефон клиента.';
}

export async function hydrateProductMatch(match: BarcodeMatch): Promise<BarcodeMatch> {
  try {
    const fresh = await fetchProductById(match.product.id, undefined, 2500);
    if (!fresh.data) return match;
    const sizeGroup = fresh.data.sizes.find((s) => s.size === match.size);
    const storeRow = sizeGroup?.stores.find((st) => st.store_id === match.storeId);
    return {
      ...match,
      product: fresh.data,
      storeName: storeRow?.store_name ?? match.storeName,
      qtyAvailable: storeRow?.qty_available ?? match.qtyAvailable,
      qtyFree: storeRow?.qty_free ?? match.qtyFree,
    };
  } catch {
    return match;
  }
}

export interface RandomBarcodeSample {
  barcode: string;
  kind: 'product' | 'certificate' | 'bonus';
  label: string;
}

const KNOWN_TEST_CERTIFICATES: Array<{ barcode: string; label: string }> = [
  { barcode: '2000000003001', label: 'Сертификат 3 000 ₽' },
  { barcode: '2000000005001', label: 'Сертификат 5 000 ₽' },
  { barcode: '2000000005002', label: 'Сертификат 5 000 ₽' },
  { barcode: '2000000010001', label: 'Сертификат 10 000 ₽' },
];

const KNOWN_TEST_BONUS_CARDS: Array<{ barcode: string; label: string }> = [
  { barcode: '2900000100001', label: 'Бонусная карта KZ-100001 (Gold)' },
  { barcode: '2900000100002', label: 'Бонусная карта KZ-100002 (Gold)' },
  { barcode: '2900000100003', label: 'Бонусная карта KZ-100003 (Silver)' },
  { barcode: '2900000100004', label: 'Бонусная карта KZ-100004 (0 бонусов)' },
  { barcode: '2900000100005', label: 'Бонусная карта KZ-100005 (Silver)' },
  { barcode: '2900000100006', label: 'Бонусная карта KZ-100006 (Platinum)' },
];

function pickDifferent<T>(items: T[], getKey: (item: T) => string, lastKey?: string): T {
  if (items.length === 1) return items[0];
  const filtered = lastKey ? items.filter((item) => getKey(item) !== lastKey) : items;
  const pool = filtered.length > 0 ? filtered : items;
  return pool[Math.floor(Math.random() * pool.length)];
}

export async function pickRandomBarcodeFromDb(
  mode: ScanMode,
  lastCode?: string,
): Promise<RandomBarcodeSample> {
  if (mode === 'certificate') {
    const picked = pickDifferent(KNOWN_TEST_CERTIFICATES, (x) => x.barcode, lastCode);
    return { barcode: picked.barcode, kind: 'certificate', label: picked.label };
  }

  if (mode === 'bonus') {
    const picked = pickDifferent(KNOWN_TEST_BONUS_CARDS, (x) => x.barcode, lastCode);
    return { barcode: picked.barcode, kind: 'bonus', label: picked.label };
  }

  // Auto mode: 75% real shoe-box barcode from catalog DB, 25% cert/bonus card
  const tryShoeBarcode = Math.random() < 0.75;
  if (tryShoeBarcode) {
    let products = loadCatalogCache()?.items ?? [];
    if (products.length === 0) {
      try {
        const fetched = await fetchAllCatalogForCache();
        products = fetched.data;
      } catch {
        products = [];
      }
    }

    const withStock: RandomBarcodeSample[] = [];
    const anyBox: RandomBarcodeSample[] = [];

    for (const product of products) {
      for (const sizeGroup of product.sizes) {
        for (const store of sizeGroup.stores) {
          const code = store.barcode?.trim();
          if (!code) continue;
          const sample: RandomBarcodeSample = {
            barcode: code,
            kind: 'product',
            label: `${product.name} (р. ${sizeGroup.size})`,
          };
          anyBox.push(sample);
          if (store.qty_free > 0 || store.qty_available > 0) {
            withStock.push(sample);
          }
        }
      }
    }

    const pool = withStock.length > 0 ? withStock : anyBox;
    if (pool.length > 0) {
      return pickDifferent(pool, (x) => x.barcode, lastCode);
    }
  }

  const combined: RandomBarcodeSample[] = [
    ...KNOWN_TEST_CERTIFICATES.map((x) => ({
      barcode: x.barcode,
      kind: 'certificate' as const,
      label: x.label,
    })),
    ...KNOWN_TEST_BONUS_CARDS.map((x) => ({
      barcode: x.barcode,
      kind: 'bonus' as const,
      label: x.label,
    })),
  ];
  return pickDifferent(combined, (x) => x.barcode, lastCode);
}

export async function performSmartLookup(
  rawInput: string,
  preferredMode: ScanMode = 'auto',
): Promise<LookupResult> {
  const rawQuery = rawInput.trim();
  if (!rawQuery) {
    return {
      kind: 'not_found',
      rawQuery: '',
      mode: preferredMode,
      suggestion: 'Отсканируйте штрихкод или введите номер сертификата, карты либо телефон.',
    };
  }

  const info = detectInputShape(rawQuery);
  const canCheckProduct = info.digits.length >= 6 && info.shape !== 'phone';
  let firstError: unknown = null;
  let hadSuccessfulResponse = false;

  const attemptGiftCard = async (
    mismatchNotice?: string,
  ): Promise<LookupResult | null> => {
    const barcode = info.digits.length >= 4 && info.shape !== 'bonus_code' ? info.digits : info.compact;
    if (!barcode || info.shape === 'phone' || info.shape === 'bonus_code') return null;
    try {
      const data = await tryCheckGiftCard(barcode);
      hadSuccessfulResponse = true;
      if (data) {
        return { kind: 'certificate', data, rawQuery, mismatchNotice };
      }
      return null;
    } catch (err) {
      if (!firstError) firstError = err;
      return null;
    }
  };

  const attemptBonus = async (
    mismatchNotice?: string,
  ): Promise<LookupResult | null> => {
    try {
      const data = await tryCheckBonus(info.normalizedBonus);
      hadSuccessfulResponse = true;
      if (data) {
        return { kind: 'bonus', data, rawQuery, mismatchNotice };
      }
      return null;
    } catch (err) {
      if (!firstError) firstError = err;
      return null;
    }
  };

  const attemptProduct = async (
    mismatchNotice?: string,
    allowNetworkFetch = true,
  ): Promise<LookupResult | null> => {
    if (!canCheckProduct) return null;

    // Always try local cache synchronously first (works offline)
    const cached = loadCatalogCache();
    if (cached && cached.items.length > 0) {
      const match = findProductByBarcode(cached.items, info.digits);
      if (match) {
        const freshMatch = allowNetworkFetch ? await hydrateProductMatch(match) : match;
        return { kind: 'product', match: freshMatch, rawQuery, mismatchNotice };
      }
      // Cache already exists and doesn't contain this barcode
      return null;
    }

    if (!allowNetworkFetch) return null;

    try {
      const match = await lookupProductInCacheOrFetch(info.digits);
      hadSuccessfulResponse = true;
      if (match) {
        const freshMatch = await hydrateProductMatch(match);
        return { kind: 'product', match: freshMatch, rawQuery, mismatchNotice };
      }
      return null;
    } catch (err) {
      if (!firstError) firstError = err;
      return null;
    }
  };

  let resolved: LookupResult | null = null;

  if (preferredMode === 'certificate') {
    if (info.shape === 'phone' || info.shape === 'bonus_code' || info.shape === 'bonus_barcode') {
      resolved = await attemptBonus('Это бонусная карта, а не подарочный сертификат');
      if (!resolved && info.shape === 'bonus_barcode') {
        resolved = await attemptGiftCard();
      }
    } else {
      resolved = await attemptGiftCard();
      if (!resolved) {
        resolved = await attemptBonus('Это бонусная карта, а не подарочный сертификат');
      }
    }
    if (!resolved) {
      resolved = await attemptProduct('Это штрихкод коробки с обувью');
    }
  } else if (preferredMode === 'bonus') {
    if (info.shape === 'gift_barcode') {
      resolved = await attemptGiftCard('Это подарочный сертификат, а не бонусная карта');
      if (!resolved) {
        resolved = await attemptBonus();
      }
    } else {
      resolved = await attemptBonus();
      if (!resolved) {
        resolved = await attemptGiftCard('Это подарочный сертификат, а не бонусная карта');
      }
    }
    if (!resolved) {
      resolved = await attemptProduct('Это штрихкод коробки с обувью');
    }
  } else {
    // Auto mode
    if (info.shape === 'phone' || info.shape === 'bonus_code' || info.shape === 'bonus_barcode') {
      resolved = await attemptBonus();
      if (!resolved && info.shape === 'bonus_barcode') {
        resolved = await attemptGiftCard();
      }
      if (!resolved) {
        resolved = await attemptProduct();
      }
    } else if (info.shape === 'gift_barcode') {
      resolved = await attemptGiftCard();
      if (!resolved) {
        resolved = await attemptBonus();
      }
      if (!resolved) {
        resolved = await attemptProduct();
      }
    } else if (info.shape === 'shoe_barcode') {
      resolved = await attemptProduct(undefined, true);
      if (!resolved) {
        resolved = await attemptGiftCard();
      }
      if (!resolved) {
        resolved = await attemptBonus();
      }
    } else {
      // Unknown format — try cached catalog immediately, then certificate, then bonus, then catalog fetch
      resolved = await attemptProduct(undefined, false);
      if (!resolved) {
        resolved = await attemptGiftCard();
      }
      if (!resolved) {
        resolved = await attemptBonus();
      }
      if (!resolved) {
        resolved = await attemptProduct(undefined, true);
      }
    }
  }

  if (resolved) {
    saveHistoryEntry(resolved, preferredMode);
    if (resolved.kind === 'product') {
      recordAuditEvent({
        category: 'scan',
        action: 'scan_product',
        severity: 'success',
        title: 'Сканирование товара',
        details: `${rawQuery} — ${resolved.match.product.name}`,
      });
    } else if (resolved.kind === 'certificate') {
      recordAuditEvent({
        category: 'scan',
        action: 'scan_cert',
        severity: 'success',
        title: 'Проверка сертификата',
        details: rawQuery,
      });
    } else if (resolved.kind === 'bonus') {
      recordAuditEvent({
        category: 'scan',
        action: 'scan_bonus',
        severity: 'success',
        title: 'Проверка бонусов',
        details: rawQuery,
      });
    }
    return resolved;
  }

  if (firstError && (!hadSuccessfulResponse || isNetworkOrTimeoutError(firstError))) {
    const described = describeLookupError(firstError);
    recordAuditEvent({
      category: 'scan',
      action: 'scan_error',
      severity: 'error',
      title: 'Ошибка сканирования',
      details: `${rawQuery}: ${described.message}`,
    });
    return {
      kind: 'error',
      rawQuery,
      message: described.message,
      isNetwork: described.isNetwork,
    };
  }

  recordAuditEvent({
    category: 'scan',
    action: 'scan_not_found',
    severity: 'warn',
    title: 'Штрихкод не найден',
    details: rawQuery,
  });
  return {
    kind: 'not_found',
    rawQuery,
    mode: preferredMode,
    suggestion: makeNotFoundSuggestion(preferredMode, info.shape),
  };
}
