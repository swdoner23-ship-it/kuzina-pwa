export interface HealthResponse {
  status: string;
}

export interface ReadyResponse {
  status: string;
  database: string;
}

export interface StoreOut {
  id: string;
  code: string;
  name: string;
  address?: string | null;
  phone?: string | null;
  working_hours?: string | null;
  is_active?: boolean;
}

export interface StoreListResponse {
  items: StoreOut[];
  total: number;
}

export interface ProductImageOut {
  id: string;
  url: string;
  is_main: boolean;
  sort_order: number;
}

export interface StoreSizeStockOut {
  store_id: string;
  store_name: string;
  qty_available: number;
  qty_free: number;
  barcode?: string | null;
}

export interface ProductSizeGroupOut {
  size: string;
  total_available: number;
  total_free: number;
  stores: StoreSizeStockOut[];
}

export interface ProductOut {
  id: string;
  article: string;
  name: string;
  brand?: string | null;
  gender: string;
  season: string;
  color?: string | null;
  material?: string | null;
  price: number;
  old_price?: number | null;
  description?: string | null;
  images: ProductImageOut[];
  sizes: ProductSizeGroupOut[];
  available_sizes: string[];
}

export interface CatalogResponse {
  items: ProductOut[];
  total: number;
  limit: number;
  offset: number;
}

export interface GiftCardNominalResponse {
  found: boolean;
  barcode: string;
  nominal?: number | null;
  label?: string | null;
}

export interface BonusBalanceResponse {
  found: boolean;
  mode: 'mock' | 'live';
  query: string;
  card_number?: string | null;
  barcode?: string | null;
  phone?: string | null;
  client_name?: string | null;
  balance?: number | null;
  tier?: string | null;
}

export interface CatalogFilters {
  size?: string;
  gender?: string;
  season?: string;
  store_id?: string;
  search?: string;
  in_stock_only?: boolean;
  limit?: number;
  offset?: number;
}

export interface ApiResult<T> {
  data: T;
  fromCache: boolean;
  updatedAt?: string;
}

export interface BarcodeMatch {
  product: ProductOut;
  size: string;
  storeId: string;
  storeName: string;
  qtyAvailable: number;
  qtyFree: number;
  barcode: string;
}
