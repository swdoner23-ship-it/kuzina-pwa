import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ShoppingBasket } from 'lucide-react';
import './styles/tokens.css';
import './styles/app.css';
import {
  checkHealth,
  fetchAllCatalogForCache,
  fetchStores,
} from './api/kuzinaApi.ts';
import {
  getCacheMeta,
  initOfflineCache,
  loadStoresCache,
  type CacheMeta,
} from './api/offlineCache.ts';
import {
  DEFAULT_SYNC_1C_CONFIG,
  getProviderLabel,
  getSync1CConfig,
  saveSync1CConfig,
  type Sync1CConfig,
} from './api/sync1c.ts';
import type { ProductOut, StoreOut } from './api/types.ts';
import { BottomNav, type AppScreen } from './components/BottomNav.tsx';
import {
  ConnectionBadge,
  type ConnectionState,
} from './components/ConnectionBadge.tsx';
import { OfflineBanner } from './components/OfflineBanner.tsx';
import {
  clearAuthSession,
  getEmployeeById,
  loadAuthSession,
  saveAuthSession,
  type AuthSession,
} from './features/auth/authStore.ts';
import {
  loadUserStoreId,
  resetUserPersonalSettings,
  saveUserStoreId,
} from './features/auth/userSettings.ts';
import { LoginScreen } from './features/auth/LoginScreen.tsx';
import { BonusScreen } from './features/bonus/BonusScreen.tsx';
import {
  PaymentCalculatorModal,
  type CalculatorPrefill,
} from './features/calculator/PaymentCalculatorModal.tsx';
import { CatalogScreen } from './features/catalog/CatalogScreen.tsx';
import { FittingBasketSheet } from './features/fitting/FittingBasketSheet.tsx';
import {
  addFittingItem,
  clearFittingBasket,
  loadFittingBasket,
  makeFittingId,
  removeFittingItem,
  toggleFittingPicked,
  type FittingItem,
} from './features/fitting/fittingStore.ts';
import { HomeScreen } from './features/home/HomeScreen.tsx';
import {
  DEFAULT_HOME_LAYOUT,
  loadHomeLayout,
  saveHomeLayout,
  type HomeLayoutConfig,
} from './features/home/homeWidgetsConfig.ts';
import { ScannerScreen } from './features/scanner/ScannerScreen.tsx';
import {
  loadScanHistory,
  type HistoryItem,
} from './features/scanner/smartLookup.ts';
import { SpotlightSearchModal } from './features/search/SpotlightSearchModal.tsx';
import { SettingsScreen } from './features/settings/SettingsScreen.tsx';

const MY_STORE_STORAGE_KEY = 'kuzina_my_store_id_v1';
const HIGH_LATENCY_MS = 1500;

const SCREEN_TITLES: Record<Exclude<AppScreen, 'home'>, string> = {
  scanner: 'Сканер',
  bonus: 'Бонусы',
  catalog: 'Товары',
  settings: 'Настройки',
};

function readStoredStoreId(): string {
  try {
    return window.localStorage.getItem(MY_STORE_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveStoredStoreId(storeId: string): void {
  try {
    window.localStorage.setItem(MY_STORE_STORAGE_KEY, storeId);
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export default function App() {
  const [authSession, setAuthSession] = useState<AuthSession | null>(() =>
    loadAuthSession(),
  );
  const initialUserId = authSession?.employeeId ?? null;
  const [screen, setScreen] = useState<AppScreen>('home');
  const [stores, setStores] = useState<StoreOut[]>([]);
  const [myStoreId, setMyStoreId] = useState<string>(() => {
    if (initialUserId) {
      return loadUserStoreId(initialUserId) || authSession?.storeId || readStoredStoreId();
    }
    return readStoredStoreId();
  });

  const [homeLayout, setHomeLayout] = useState<HomeLayoutConfig>(() =>
    loadHomeLayout(initialUserId),
  );
  const [sync1CConfig, setSync1CConfig] = useState<Sync1CConfig>(() =>
    getSync1CConfig(initialUserId),
  );
  const [cacheMeta, setCacheMeta] = useState<CacheMeta>(() => getCacheMeta());
  const [recentHistory, setRecentHistory] = useState<HistoryItem[]>(() =>
    loadScanHistory(initialUserId),
  );
  const [refreshingCache, setRefreshingCache] = useState<boolean>(false);

  const [browserOnline, setBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [apiOnline, setApiOnline] = useState<boolean>(true);
  const [fromCache, setFromCache] = useState<boolean>(false);
  const [gatewayReady, setGatewayReady] = useState<boolean>(true);
  const [highLatency, setHighLatency] = useState<boolean>(false);
  const [checkingConnection, setCheckingConnection] = useState<boolean>(false);
  const [retrying, setRetrying] = useState<boolean>(false);
  const [reloadToken, setReloadToken] = useState<number>(0);

  const [scannerQuery, setScannerQuery] = useState<string | null>(null);

  const [initialProduct, setInitialProduct] = useState<{
    id: string;
    size?: string;
  } | null>(null);

  const [calcOpen, setCalcOpen] = useState<boolean>(false);
  const [calcPrefill, setCalcPrefill] = useState<CalculatorPrefill | null>(null);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [fittingItems, setFittingItems] = useState<FittingItem[]>(() =>
    loadFittingBasket(initialUserId),
  );
  const [fittingOpen, setFittingOpen] = useState<boolean>(false);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const probeHealth = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setBrowserOnline(false);
      setApiOnline(false);
      setGatewayReady(false);
      return false;
    }

    setCheckingConnection(true);
    try {
      const health = await checkHealth();
      if (!mountedRef.current) return health.ready;
      setBrowserOnline(true);
      setApiOnline(true);
      setGatewayReady(health.ready);
      setHighLatency(health.latencyMs > HIGH_LATENCY_MS);
      if (health.ready) {
        setFromCache(false);
      }
      return health.ready;
    } catch {
      if (!mountedRef.current) return false;
      setApiOnline(false);
      setGatewayReady(false);
      setHighLatency(false);
      return false;
    } finally {
      if (mountedRef.current) {
        setCheckingConnection(false);
      }
    }
  }, []);

  const syncStores = useCallback(async (options?: { warmCatalog?: boolean }) => {
    try {
      const result = await fetchStores();
      if (!mountedRef.current) return false;
      setStores(result.data);
      setFromCache(result.fromCache);
      setApiOnline(!result.fromCache);
      setCacheMeta(getCacheMeta());

      if (result.data.length > 0) {
        setMyStoreId((current) => {
          const exists = result.data.some((s) => s.id === current);
          if (current && exists) return current;
          const fallbackId = result.data[0].id;
          saveStoredStoreId(fallbackId);
          return fallbackId;
        });
      }

      if (!result.fromCache && options?.warmCatalog) {
        fetchAllCatalogForCache()
          .then(() => {
            if (mountedRef.current) {
              setCacheMeta(getCacheMeta());
            }
          })
          .catch(() => {
            // Silent background warmup — ignore failures
          });
      }
      return !result.fromCache;
    } catch {
      if (!mountedRef.current) return false;
      setApiOnline(false);
      return false;
    }
  }, []);

  // Hydrate text-only IndexedDB cache first, then load live stores & warmup catalog
  useEffect(() => {
    void initOfflineCache().then((meta) => {
      if (!mountedRef.current) return;
      setCacheMeta(meta);
      const cachedStores = loadStoresCache();
      if (cachedStores && cachedStores.items.length > 0) {
        setStores((prev) => (prev.length === 0 ? cachedStores.items : prev));
      }
    });
    void syncStores({ warmCatalog: true });
    void probeHealth();
  }, [syncStores, probeHealth]);

  const handleRetry = useCallback(async () => {
    setRetrying(true);
    setBrowserOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    try {
      const [storesOk] = await Promise.all([
        syncStores({ warmCatalog: true }),
        probeHealth(),
      ]);
      if (mountedRef.current && storesOk) {
        setReloadToken((n) => n + 1);
      }
    } finally {
      if (mountedRef.current) {
        setRetrying(false);
      }
    }
  }, [syncStores, probeHealth]);

  const handleRefreshCache = useCallback(async () => {
    setRefreshingCache(true);
    try {
      const [storesRes] = await Promise.all([
        fetchStores(),
        fetchAllCatalogForCache(),
        probeHealth(),
      ]);
      if (!mountedRef.current) return;
      setStores(storesRes.data);
      setFromCache(storesRes.fromCache);
      setApiOnline(!storesRes.fromCache);
      setCacheMeta(getCacheMeta());
      if (!storesRes.fromCache) {
        setReloadToken((n) => n + 1);
      }
    } catch {
      if (mountedRef.current) {
        setApiOnline(false);
      }
    } finally {
      if (mountedRef.current) {
        setRefreshingCache(false);
      }
    }
  }, [probeHealth]);

  // Silent background auto-sync when gateway webhook provider & interval are enabled
  useEffect(() => {
    if (sync1CConfig.provider !== 'gateway_webhook' || sync1CConfig.autoIntervalMin <= 0) {
      return;
    }
    const intervalMs = sync1CConfig.autoIntervalMin * 60_000;
    const timer = window.setInterval(() => {
      if (
        (typeof navigator !== 'undefined' && !navigator.onLine) ||
        document.visibilityState !== 'visible'
      ) {
        return;
      }
      void syncStores({ warmCatalog: true });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [sync1CConfig.provider, sync1CConfig.autoIntervalMin, syncStores]);

  // Listen for browser online / offline events
  useEffect(() => {
    const onOffline = () => {
      setBrowserOnline(false);
      setApiOnline(false);
    };
    const onOnline = () => {
      setBrowserOnline(true);
      void handleRetry();
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [handleRetry]);

  const connectionState: ConnectionState = useMemo(() => {
    if (!browserOnline || !apiOnline) return 'offline';
    if (fromCache || !gatewayReady || highLatency) return 'degraded';
    return 'online';
  }, [browserOnline, apiOnline, fromCache, gatewayReady, highLatency]);

  const isOffline = connectionState === 'offline';

  const currentStore = useMemo(
    () => stores.find((s) => s.id === myStoreId) ?? stores[0],
    [stores, myStoreId],
  );

  const navigate = useCallback((next: AppScreen) => {
    if (next === 'home') {
      setRecentHistory(loadScanHistory());
      setCacheMeta(getCacheMeta());
    }
    setScreen(next);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenScannerWithQuery = useCallback((query?: string) => {
    setScannerQuery(query ?? null);
    setScreen('scanner');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleClearScannerQuery = useCallback(() => {
    setScannerQuery(null);
  }, []);

  const handleChangeMyStore = useCallback(
    (storeId: string) => {
      setMyStoreId(storeId);
      saveStoredStoreId(storeId);
      setAuthSession((prev) => {
        if (!prev) return prev;
        saveUserStoreId(prev.employeeId, storeId);
        const matched = stores.find((s) => s.id === storeId);
        const updated: AuthSession = {
          ...prev,
          storeId,
          storeName: matched?.name ?? prev.storeName,
        };
        saveAuthSession(updated);
        return updated;
      });
    },
    [stores],
  );

  const handleLoginSuccess = useCallback(
    (session: AuthSession) => {
      const uid = session.employeeId;
      const savedStore = loadUserStoreId(uid);
      const effectiveStoreId = savedStore || session.storeId;
      const effectiveStoreName =
        stores.find((s) => s.id === effectiveStoreId)?.name ?? session.storeName;
      const resolvedSession: AuthSession = {
        ...session,
        storeId: effectiveStoreId,
        storeName: effectiveStoreName,
      };

      saveAuthSession(resolvedSession);
      if (effectiveStoreId) {
        saveUserStoreId(uid, effectiveStoreId);
        saveStoredStoreId(effectiveStoreId);
        setMyStoreId(effectiveStoreId);
      }

      setAuthSession(resolvedSession);
      setHomeLayout(loadHomeLayout(uid));
      setSync1CConfig(getSync1CConfig(uid));
      setFittingItems(loadFittingBasket(uid));
      setRecentHistory(loadScanHistory(uid));
      setScreen('home');
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [stores],
  );

  const handleResetMySettings = useCallback(() => {
    if (!authSession) return;
    const uid = authSession.employeeId;
    resetUserPersonalSettings(uid);

    const defaultStoreId = getEmployeeById(uid)?.storeId ?? stores[0]?.id ?? '';
    const defaultStoreName =
      stores.find((s) => s.id === defaultStoreId)?.name ?? authSession.storeName;

    if (defaultStoreId) {
      saveUserStoreId(uid, defaultStoreId);
      saveStoredStoreId(defaultStoreId);
      setMyStoreId(defaultStoreId);
    }

    const updatedSession: AuthSession = {
      ...authSession,
      storeId: defaultStoreId,
      storeName: defaultStoreName,
    };
    saveAuthSession(updatedSession);
    setAuthSession(updatedSession);
    setHomeLayout({
      enabledItems: [...DEFAULT_HOME_LAYOUT.enabledItems],
      primaryItem: DEFAULT_HOME_LAYOUT.primaryItem,
    });
    setSync1CConfig({ ...DEFAULT_SYNC_1C_CONFIG });
    setFittingItems([]);
    setRecentHistory([]);
  }, [authSession, stores]);

  const handleLogout = useCallback(() => {
    clearAuthSession();
    setAuthSession(null);
    setFittingItems([]);
    setRecentHistory([]);
    setSearchOpen(false);
    setFittingOpen(false);
    setCalcOpen(false);
    setScreen('home');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleChangeHomeLayout = useCallback(
    (next: HomeLayoutConfig) => {
      setHomeLayout(saveHomeLayout(next, authSession?.employeeId));
    },
    [authSession?.employeeId],
  );

  const handleChangeSync1CConfig = useCallback(
    (next: Sync1CConfig) => {
      setSync1CConfig(saveSync1CConfig(next, authSession?.employeeId));
    },
    [authSession?.employeeId],
  );

  const handleStoresUpdated = useCallback((nextStores: StoreOut[]) => {
    setStores(nextStores);
    setApiOnline(true);
    setFromCache(false);
    setGatewayReady(true);
    setCacheMeta(getCacheMeta());
    if (nextStores.length > 0) {
      setMyStoreId((current) => {
        if (current && nextStores.some((s) => s.id === current)) return current;
        const fallbackId = nextStores[0].id;
        saveStoredStoreId(fallbackId);
        return fallbackId;
      });
    }
  }, []);

  const handleCacheRefreshed = useCallback(() => {
    setApiOnline(true);
    setFromCache(false);
    setGatewayReady(true);
    setCacheMeta(getCacheMeta());
    setReloadToken((n) => n + 1);
  }, []);

  const handleScannerNetwork = useCallback((online: boolean) => {
    setApiOnline(online);
    if (online) {
      setFromCache(false);
    }
    setRecentHistory(loadScanHistory());
  }, []);

  const handleCatalogNetwork = useCallback((online: boolean, cached: boolean) => {
    setApiOnline(online);
    setFromCache(cached);
    setCacheMeta(getCacheMeta());
  }, []);

  const handleOpenCalculator = useCallback((prefill: CalculatorPrefill = {}) => {
    setCalcPrefill(prefill);
    setCalcOpen(true);
  }, []);

  const handleOpenProduct = useCallback((productId: string, size?: string) => {
    setInitialProduct({ id: productId, size });
    setScreen('catalog');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  // Global Ctrl+K / Cmd+K shortcut for Spotlight Search
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!authSession) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authSession]);

  const handleAddToFitting = useCallback(
    (payload: {
      product: ProductOut;
      size: string;
      storeName: string;
      barcode?: string | null;
    }) => {
      const mainImg =
        payload.product.images.find((i) => i.is_main) ?? payload.product.images[0];
      setFittingItems((prev) =>
        addFittingItem(prev, {
          productId: payload.product.id,
          article: payload.product.article,
          name: payload.product.name,
          size: payload.size,
          price: payload.product.price,
          imageUrl: mainImg?.url ?? '',
          storeName: payload.storeName,
          barcode: payload.barcode ?? null,
        }),
      );
    },
    [],
  );

  const isInFitting = useCallback(
    (productId: string, size: string) => {
      const targetId = makeFittingId(productId, size);
      return fittingItems.some((item) => item.id === targetId);
    },
    [fittingItems],
  );

  const handleClearInitialProduct = useCallback(() => {
    setInitialProduct(null);
  }, []);

  if (!authSession) {
    return (
      <div className="kz-shell">
        <LoginScreen
          stores={stores}
          connectionState={connectionState}
          checkingConnection={checkingConnection}
          onCheckConnection={() => {
            void handleRetry();
          }}
          onLogin={handleLoginSuccess}
        />
      </div>
    );
  }

  return (
    <div className="kz-shell">
      {screen !== 'home' && (
        <header className="kz-inner-header">
          <button
            type="button"
            className="kz-back-btn"
            onClick={() => navigate('home')}
            aria-label="Назад на главную"
          >
            <ChevronLeft size={22} strokeWidth={2.3} aria-hidden="true" />
            <span>Назад</span>
          </button>

          <h1 className="kz-inner-header__title">{SCREEN_TITLES[screen]}</h1>

          <div className="kz-inner-header__status">
            <ConnectionBadge
              state={connectionState}
              checking={checkingConnection}
              onClick={() => {
                void probeHealth();
              }}
            />
          </div>
        </header>
      )}

      <OfflineBanner
        isOffline={isOffline}
        onRetry={() => {
          void handleRetry();
        }}
        retrying={retrying}
        topOffsetForHome={screen === 'home'}
        cacheUpdatedAt={cacheMeta.updatedAt}
      />

      <div
        className={`kz-shell-body${screen !== 'home' ? ' kz-shell-body--with-nav' : ''}`}
      >
        {screen === 'home' && (
          <HomeScreen
            connectionState={connectionState}
            checkingConnection={checkingConnection}
            onCheckConnection={() => {
              void handleRetry();
            }}
            hasBanner={isOffline}
            homeLayout={homeLayout}
            currentStore={currentStore}
            cacheMeta={cacheMeta}
            syncProviderLabel={getProviderLabel(sync1CConfig.provider)}
            recentHistory={recentHistory}
            onOpenScanner={() => handleOpenScannerWithQuery()}
            onOpenScannerWithQuery={handleOpenScannerWithQuery}
            onOpenBonus={() => navigate('bonus')}
            onOpenCatalog={() => navigate('catalog')}
            onOpenSearch={() => setSearchOpen(true)}
            onOpenCalculator={() => handleOpenCalculator({})}
            onOpenSettings={() => navigate('settings')}
            onRefreshCache={() => {
              void handleRefreshCache();
            }}
            refreshingCache={refreshingCache}
          />
        )}

        {screen === 'scanner' && (
          <ScannerScreen
            key={authSession.employeeId}
            stores={stores}
            myStoreId={myStoreId}
            onOpenCalculator={handleOpenCalculator}
            onOpenProduct={handleOpenProduct}
            onAddToFitting={handleAddToFitting}
            isInFitting={isInFitting}
            onNetworkState={handleScannerNetwork}
            initialQuery={scannerQuery}
            onClearInitialQuery={handleClearScannerQuery}
          />
        )}

        {screen === 'bonus' && (
          <BonusScreen
            key={authSession.employeeId}
            onOpenCalculator={handleOpenCalculator}
            onOpenInScanner={handleOpenScannerWithQuery}
            onNetworkState={handleScannerNetwork}
          />
        )}

        {screen === 'catalog' && (
          <CatalogScreen
            stores={stores}
            myStoreId={myStoreId}
            initialProductId={initialProduct?.id ?? null}
            initialProductSize={initialProduct?.size ?? null}
            onClearInitialProduct={handleClearInitialProduct}
            onOpenCalculator={handleOpenCalculator}
            onAddToFitting={handleAddToFitting}
            isInFitting={isInFitting}
            onNetworkState={handleCatalogNetwork}
            reloadToken={reloadToken}
          />
        )}

        {screen === 'settings' && (
          <SettingsScreen
            stores={stores}
            myStoreId={myStoreId}
            onChangeMyStore={handleChangeMyStore}
            homeLayout={homeLayout}
            onChangeHomeLayout={handleChangeHomeLayout}
            sync1CConfig={sync1CConfig}
            onChangeSync1CConfig={handleChangeSync1CConfig}
            authSession={authSession}
            onResetMySettings={handleResetMySettings}
            onLogout={handleLogout}
            onStoresUpdated={handleStoresUpdated}
            onCacheRefreshed={handleCacheRefreshed}
          />
        )}
      </div>

      {screen !== 'home' && (
        <BottomNav
          activeScreen={screen}
          onNavigate={navigate}
          onOpenSearch={() => setSearchOpen(true)}
        />
      )}

      {fittingItems.length > 0 && !fittingOpen && !searchOpen && (
        <button
          type="button"
          className={`kz-fit-fab${screen === 'home' ? ' kz-fit-fab--home' : ''}`}
          onClick={() => setFittingOpen(true)}
          aria-label={`Открыть список на примерку (${fittingItems.length})`}
        >
          <ShoppingBasket size={17} strokeWidth={2} aria-hidden="true" />
          <span>На примерку · {fittingItems.length}</span>
        </button>
      )}

      <SpotlightSearchModal
        open={searchOpen}
        stores={stores}
        myStoreId={myStoreId}
        onClose={() => setSearchOpen(false)}
        onOpenProduct={handleOpenProduct}
        onOpenCalculator={handleOpenCalculator}
        onAddToFitting={handleAddToFitting}
        isInFitting={isInFitting}
      />

      <FittingBasketSheet
        open={fittingOpen}
        items={fittingItems}
        onClose={() => setFittingOpen(false)}
        onTogglePicked={(id) =>
          setFittingItems((prev) => toggleFittingPicked(prev, id))
        }
        onRemove={(id) =>
          setFittingItems((prev) => removeFittingItem(prev, id))
        }
        onClear={() => setFittingItems(clearFittingBasket())}
        onOpenProduct={handleOpenProduct}
      />

      <PaymentCalculatorModal
        open={calcOpen}
        prefill={calcPrefill}
        onClose={() => setCalcOpen(false)}
      />
    </div>
  );
}
