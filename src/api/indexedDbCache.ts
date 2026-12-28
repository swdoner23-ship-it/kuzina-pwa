import type {
  BonusBalanceResponse,
  GiftCardNominalResponse,
  ProductOut,
  StoreOut,
} from './types.ts';

const DB_NAME = 'skladarium_offline_db';
const DB_VERSION = 2;

const STORES_STORE = 'stores';
const PRODUCTS_STORE = 'products';
const BARCODES_STORE = 'barcodes';
const CERTIFICATES_STORE = 'certificates';
const BONUS_CARDS_STORE = 'bonus_cards';
const META_STORE = 'meta';

export interface BarcodeIndexEntry {
  barcode: string;
  productId: string;
  size: string;
  storeId: string;
  storeName: string;
  qtyAvailable: number;
  qtyFree: number;
}

interface MetaRecord {
  key: 'stores' | 'catalog' | 'certificates' | 'bonus_cards';
  updatedAt: string;
  count: number;
  barcodesCount?: number;
}

interface StoredBonusCard extends BonusBalanceResponse {
  cacheKey: string;
}

export interface IdbSnapshot {
  stores: StoreOut[];
  storesUpdatedAt: string | null;
  products: ProductOut[];
  catalogUpdatedAt: string | null;
  barcodesCount: number;
  certificates: GiftCardNominalResponse[];
  certificatesUpdatedAt: string | null;
  bonusCards: BonusBalanceResponse[];
  bonusCardsUpdatedAt: string | null;
}

export interface StorageEstimateInfo {
  usageBytes: number;
  quotaBytes: number;
  persisted: boolean;
}

let dbPromise: Promise<IDBDatabase> | null = null;

export function isIndexedDbAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDatabase(): Promise<IDBDatabase> {
  if (!isIndexedDbAvailable()) {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES_STORE)) {
        db.createObjectStore(STORES_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(PRODUCTS_STORE)) {
        db.createObjectStore(PRODUCTS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(BARCODES_STORE)) {
        db.createObjectStore(BARCODES_STORE, { keyPath: 'barcode' });
      }
      if (!db.objectStoreNames.contains(CERTIFICATES_STORE)) {
        db.createObjectStore(CERTIFICATES_STORE, { keyPath: 'barcode' });
      }
      if (!db.objectStoreNames.contains(BONUS_CARDS_STORE)) {
        db.createObjectStore(BONUS_CARDS_STORE, { keyPath: 'cacheKey' });
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Failed to open IndexedDB'));
    };
  });

  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export async function idbLoadSnapshot(): Promise<IdbSnapshot | null> {
  if (!isIndexedDbAvailable()) return null;
  try {
    const db = await openDatabase();
    const tx = db.transaction(
      [STORES_STORE, PRODUCTS_STORE, CERTIFICATES_STORE, BONUS_CARDS_STORE, META_STORE],
      'readonly',
    );
    const metaOs = tx.objectStore(META_STORE);
    const [
      stores,
      products,
      certificates,
      storedBonusCards,
      storesMeta,
      catalogMeta,
      certificatesMeta,
      bonusCardsMeta,
    ] = await Promise.all([
      reqToPromise<StoreOut[]>(tx.objectStore(STORES_STORE).getAll()),
      reqToPromise<ProductOut[]>(tx.objectStore(PRODUCTS_STORE).getAll()),
      reqToPromise<GiftCardNominalResponse[]>(tx.objectStore(CERTIFICATES_STORE).getAll()),
      reqToPromise<StoredBonusCard[]>(tx.objectStore(BONUS_CARDS_STORE).getAll()),
      reqToPromise<MetaRecord | undefined>(metaOs.get('stores')),
      reqToPromise<MetaRecord | undefined>(metaOs.get('catalog')),
      reqToPromise<MetaRecord | undefined>(metaOs.get('certificates')),
      reqToPromise<MetaRecord | undefined>(metaOs.get('bonus_cards')),
    ]);
    await txDone(tx);
    const bonusCards: BonusBalanceResponse[] = Array.isArray(storedBonusCards)
      ? storedBonusCards.map(({ cacheKey: _cacheKey, ...rest }) => {
          void _cacheKey;
          return rest;
        })
      : [];
    return {
      stores: Array.isArray(stores) ? stores : [],
      storesUpdatedAt: storesMeta?.updatedAt ?? null,
      products: Array.isArray(products) ? products : [],
      catalogUpdatedAt: catalogMeta?.updatedAt ?? null,
      barcodesCount: catalogMeta?.barcodesCount ?? 0,
      certificates: Array.isArray(certificates) ? certificates : [],
      certificatesUpdatedAt: certificatesMeta?.updatedAt ?? null,
      bonusCards,
      bonusCardsUpdatedAt: bonusCardsMeta?.updatedAt ?? null,
    };
  } catch {
    return null;
  }
}

export async function idbSaveStores(stores: StoreOut[], updatedAt: string): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  try {
    const db = await openDatabase();
    const tx = db.transaction([STORES_STORE, META_STORE], 'readwrite');
    const storeOs = tx.objectStore(STORES_STORE);
    storeOs.clear();
    for (const st of stores) {
      storeOs.put(st);
    }
    const metaRecord: MetaRecord = {
      key: 'stores',
      updatedAt,
      count: stores.length,
    };
    tx.objectStore(META_STORE).put(metaRecord);
    await txDone(tx);
  } catch {
    // Ignore quota / private browsing errors
  }
}

export async function idbSaveCatalog(
  products: ProductOut[],
  updatedAt: string,
): Promise<number> {
  if (!isIndexedDbAvailable()) return 0;
  try {
    const db = await openDatabase();
    const tx = db.transaction([PRODUCTS_STORE, BARCODES_STORE, META_STORE], 'readwrite');
    const prodOs = tx.objectStore(PRODUCTS_STORE);
    const barcodeOs = tx.objectStore(BARCODES_STORE);

    prodOs.clear();
    barcodeOs.clear();

    const seenBarcodes = new Set<string>();
    for (const product of products) {
      prodOs.put(product);
      for (const sg of product.sizes || []) {
        for (const st of sg.stores || []) {
          const bc = st.barcode?.trim();
          if (!bc || seenBarcodes.has(bc)) continue;
          seenBarcodes.add(bc);
          const entry: BarcodeIndexEntry = {
            barcode: bc,
            productId: product.id,
            size: sg.size,
            storeId: st.store_id,
            storeName: st.store_name,
            qtyAvailable: st.qty_available,
            qtyFree: st.qty_free,
          };
          barcodeOs.put(entry);
        }
      }
    }

    const metaRecord: MetaRecord = {
      key: 'catalog',
      updatedAt,
      count: products.length,
      barcodesCount: seenBarcodes.size,
    };
    tx.objectStore(META_STORE).put(metaRecord);
    await txDone(tx);
    return seenBarcodes.size;
  } catch {
    return 0;
  }
}

export async function idbSaveCertificates(
  certificates: GiftCardNominalResponse[],
  updatedAt: string,
): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  try {
    const db = await openDatabase();
    const tx = db.transaction([CERTIFICATES_STORE, META_STORE], 'readwrite');
    const certOs = tx.objectStore(CERTIFICATES_STORE);
    certOs.clear();
    for (const cert of certificates) {
      if (!cert.barcode) continue;
      certOs.put(cert);
    }
    const metaRecord: MetaRecord = {
      key: 'certificates',
      updatedAt,
      count: certificates.length,
    };
    tx.objectStore(META_STORE).put(metaRecord);
    await txDone(tx);
  } catch {
    // Ignore quota / private browsing errors
  }
}

export async function idbSaveBonusCards(
  cards: BonusBalanceResponse[],
  updatedAt: string,
): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  try {
    const db = await openDatabase();
    const tx = db.transaction([BONUS_CARDS_STORE, META_STORE], 'readwrite');
    const cardOs = tx.objectStore(BONUS_CARDS_STORE);
    cardOs.clear();
    cards.forEach((card, idx) => {
      const cacheKey =
        card.card_number?.trim() ||
        card.barcode?.trim() ||
        card.phone?.trim() ||
        `card-${idx}`;
      const record: StoredBonusCard = { ...card, cacheKey };
      cardOs.put(record);
    });
    const metaRecord: MetaRecord = {
      key: 'bonus_cards',
      updatedAt,
      count: cards.length,
    };
    tx.objectStore(META_STORE).put(metaRecord);
    await txDone(tx);
  } catch {
    // Ignore quota / private browsing errors
  }
}

export async function idbClearAll(): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  try {
    const db = await openDatabase();
    const tx = db.transaction(
      [
        STORES_STORE,
        PRODUCTS_STORE,
        BARCODES_STORE,
        CERTIFICATES_STORE,
        BONUS_CARDS_STORE,
        META_STORE,
      ],
      'readwrite',
    );
    tx.objectStore(STORES_STORE).clear();
    tx.objectStore(PRODUCTS_STORE).clear();
    tx.objectStore(BARCODES_STORE).clear();
    tx.objectStore(CERTIFICATES_STORE).clear();
    tx.objectStore(BONUS_CARDS_STORE).clear();
    tx.objectStore(META_STORE).clear();
    await txDone(tx);
  } catch {
    // Ignore errors
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
      return false;
    }
    const already = await navigator.storage.persisted?.();
    if (already) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function getStorageEstimate(): Promise<StorageEstimateInfo> {
  let usageBytes = 0;
  let quotaBytes = 0;
  let persisted = false;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage) {
      if (navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        usageBytes = est.usage ?? 0;
        quotaBytes = est.quota ?? 0;
      }
      if (navigator.storage.persisted) {
        persisted = await navigator.storage.persisted();
      }
    }
  } catch {
    // Ignore errors in restricted contexts
  }
  return { usageBytes, quotaBytes, persisted };
}
