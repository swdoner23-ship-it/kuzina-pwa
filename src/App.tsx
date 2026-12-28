import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Boxes, ShoppingBasket } from 'lucide-react';
import './styles/tokens.css';
import './styles/app.css';
import {
  checkHealth,
  fetchAllCatalogForCache,
  fetchStores,
} from './api/skladariumApi.ts';
import {
  getCacheMeta,
  initOfflineCache,
  loadStoresCache,
  type CacheMeta,
} from './api/offlineCache.ts';
import {
  DEFAULT_SYNC_1C_CONFIG,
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
  loadEmployees,
  saveAuthSession,
  type AuthSession,
  type EmployeeRecord,
} from './features/auth/authStore.ts';
import {
  loadUserStoreId,
  resetUserPersonalSettings,
  saveUserStoreId,
} from './features/auth/userSettings.ts';
import { LoginScreen } from './features/auth/LoginScreen.tsx';
import type { CalculatorPrefill } from './features/calculator/PaymentCalculatorModal.tsx';
import {
  addFittingItem,
  clearFittingBasket,
  loadFittingBasket,
  makeFittingId,
  removeFittingItem,
  toggleFittingPicked,
  type FittingItem,
} from './features/fitting/fittingStore.ts';
import { ScannerScreen } from './features/scanner/ScannerScreen.tsx';
import { recordAuditEvent } from './features/admin/auditLog.ts';

const BonusScreen = lazy(() =>
  import('./features/bonus/BonusScreen.tsx').then((m) => ({ default: m.BonusScreen })),
);
const CatalogScreen = lazy(() =>
  import('./features/catalog/CatalogScreen.tsx').then((m) => ({ default: m.CatalogScreen })),
);
const SettingsScreen = lazy(() =>
  import('./features/settings/SettingsScreen.tsx').then((m) => ({ default: m.SettingsScreen })),
);
const SpotlightSearchModal = lazy(() =>
  import('./features/search/SpotlightSearchModal.tsx').then((m) => ({
    default: m.SpotlightSearchModal,
  })),
);
const PaymentCalculatorModal = lazy(() =>
  import('./features/calculator/PaymentCalculatorModal.tsx').then((m) => ({
    default: m.PaymentCalculatorModal,
  })),
);
const FittingBasketSheet = lazy(() =>
  import('./features/fitting/FittingBasketSheet.tsx').then((m) => ({
    default: m.FittingBasketSheet,
  })),
);
import {
  DEFAULT_UI_CONFIG,
  applyUiConfigToDocument,
  loadUiConfig,
  saveUiConfig,
  type UiConfig,
} from './features/settings/uiConfig.ts';

const MY_STORE_STORAGE_KEY = 'skladarium_my_store_id_v1';
const HIGH_LATENCY_MS = 1500;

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
  const [employees, setEmployees] = useState<EmployeeRecord[]>(() =>
    loadEmployees(),
  );
  const initialUserId = authSession?.employeeId ?? null;
  const [uiConfig, setUiConfig] = useState<UiConfig>(() => loadUiConfig(initialUserId));
  const [screen, setScreen] = useState<AppScreen>(() => loadUiConfig(initialUserId).startScreen);
  const [stores, setStores] = useState<StoreOut[]>([]);
  const [myStoreId, setMyStoreId] = useState<string>(() => {
    if (initialUserId) {
      return loadUserStoreId(initialUserId) || authSession?.storeId || readStoredStoreId();
    }
    return readStoredStoreId();
  });

  const [sync1CConfig, setSync1CConfig] = useState<Sync1CConfig>(() =>
    getSync1CConfig(initialUserId),
  );
  const [cacheMeta, setCacheMeta] = useState<CacheMeta>(() => getCacheMeta());

  useEffect(() => {
    applyUiConfigToDocument(uiConfig);
  }, [uiConfig]);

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

  const navigate = useCallback((next: AppScreen) => {
    setCacheMeta(getCacheMeta());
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

      const nextUi = loadUiConfig(uid);
      setEmployees(loadEmployees());
      setAuthSession(resolvedSession);
      setUiConfig(nextUi);
      setSync1CConfig(getSync1CConfig(uid));
      setFittingItems(loadFittingBasket(uid));
      setScreen(nextUi.startScreen);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [stores],
  );

  const handleEmployeesChanged = useCallback(
    (nextEmployees: EmployeeRecord[]) => {
      setEmployees(nextEmployees);
      setAuthSession((prev) => {
        if (!prev) return prev;
        const matched = nextEmployees.find((e) => e.id === prev.employeeId);
        if (!matched) return prev;
        const matchedStore = stores.find((s) => s.id === matched.storeId);
        const updated: AuthSession = {
          ...prev,
          employeeName: matched.name,
          employeeCode: matched.code,
          roleKey: matched.roleKey,
          role: matched.role,
          storeId: matched.storeId,
          storeName: matchedStore?.name ?? prev.storeName,
        };
        if (matched.storeId && matched.storeId !== myStoreId) {
          saveStoredStoreId(matched.storeId);
          setMyStoreId(matched.storeId);
        }
        saveAuthSession(updated);
        return updated;
      });
    },
    [stores, myStoreId],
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
    setUiConfig({ ...DEFAULT_UI_CONFIG, navItems: [...DEFAULT_UI_CONFIG.navItems] });
    setSync1CConfig({ ...DEFAULT_SYNC_1C_CONFIG });
    setFittingItems([]);
    recordAuditEvent({
      category: 'admin',
      action: 'settings_reset',
      severity: 'info',
      title: 'Сброшены личные настройки',
      details: authSession.employeeName,
    });
  }, [authSession, stores]);

  const handleLogout = useCallback(() => {
    if (authSession) {
      recordAuditEvent({
        category: 'auth',
        action: 'logout',
        severity: 'info',
        actorId: authSession.employeeId,
        actorName: authSession.employeeName,
        actorRole: authSession.role,
        title: 'Выход из системы',
        details: authSession.employeeName,
        storeId: authSession.storeId,
      });
    }
    clearAuthSession();
    setAuthSession(null);
    setFittingItems([]);
    setSearchOpen(false);
    setFittingOpen(false);
    setCalcOpen(false);
    setScreen('scanner');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [authSession]);

  const handleChangeUiConfig = useCallback(
    (next: UiConfig) => {
      setUiConfig(saveUiConfig(next, authSession?.employeeId));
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
  }, []);

  const handleCatalogNetwork = useCallback((online: boolean, cached: boolean) => {
    setApiOnline(online);
    setFromCache(cached);
    setCacheMeta(getCacheMeta());
  }, []);

  const handleOpenCalculator = useCallback((prefill: CalculatorPrefill = {}) => {
    recordAuditEvent({
      category: 'catalog',
      action: 'calc_open',
      severity: 'info',
      title: 'Открыт калькулятор оплаты',
    });
    setCalcPrefill(prefill);
    setCalcOpen(true);
  }, []);

  const handleOpenProduct = useCallback((productId: string, size?: string) => {
    recordAuditEvent({
      category: 'catalog',
      action: 'product_open',
      severity: 'info',
      title: 'Открыта карточка товара',
      details: size ? `ID: ${productId}, р. ${size}` : `ID: ${productId}`,
    });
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
      recordAuditEvent({
        category: 'catalog',
        action: 'fitting_add',
        severity: 'info',
        title: 'Добавлено на примерку',
        details: `${payload.product.name}, р. ${payload.size}`,
      });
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
          employees={employees}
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
      <header className="kz-inner-header">
        <button
          type="button"
          className="kz-header-logo-btn"
          onClick={() => navigate(uiConfig.startScreen)}
          aria-label="Складариум — на стартовый экран"
        >
          <span className="kz-brand-mark kz-brand-mark--header">
            <span className="kz-brand-mark__icon" aria-hidden="true">
              <Boxes size={17} strokeWidth={2.2} />
            </span>
            <span className="kz-brand-mark__text">Складариум</span>
          </span>
        </button>

        <div className="kz-inner-header__status">
          <ConnectionBadge
            state={connectionState}
            checking={checkingConnection}
            userName={authSession.employeeName}
            onClick={() => {
              void probeHealth();
            }}
          />
        </div>
      </header>

      <OfflineBanner
        isOffline={isOffline}
        onRetry={() => {
          void handleRetry();
        }}
        retrying={retrying}
        topOffsetForHome={false}
        cacheUpdatedAt={cacheMeta.updatedAt}
      />

      <div className="kz-shell-body kz-shell-body--with-nav">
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

        <Suspense fallback={<div className="kz-route-fallback" aria-hidden="true" />}>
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
              uiConfig={uiConfig}
              onChangeUiConfig={handleChangeUiConfig}
              sync1CConfig={sync1CConfig}
              onChangeSync1CConfig={handleChangeSync1CConfig}
              authSession={authSession}
              employees={employees}
              onEmployeesChanged={handleEmployeesChanged}
              onResetMySettings={handleResetMySettings}
              onLogout={handleLogout}
              onStoresUpdated={handleStoresUpdated}
              onCacheRefreshed={handleCacheRefreshed}
            />
          )}
        </Suspense>
      </div>

      <BottomNav
        activeScreen={screen}
        navItems={uiConfig.navItems}
        primaryItem={uiConfig.primaryNavItem}
        navStyle={uiConfig.navStyle}
        fittingCount={fittingItems.length}
        onNavigate={navigate}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenCalculator={() => handleOpenCalculator({})}
        onOpenFitting={() => setFittingOpen(true)}
      />

      {fittingItems.length > 0 && !fittingOpen && !searchOpen && (
        <button
          type="button"
          className="kz-fit-fab"
          onClick={() => setFittingOpen(true)}
          aria-label={`Открыть список на примерку (${fittingItems.length})`}
        >
          <ShoppingBasket size={17} strokeWidth={2} aria-hidden="true" />
          <span>На примерку · {fittingItems.length}</span>
        </button>
      )}

      {searchOpen && (
        <Suspense fallback={null}>
          <SpotlightSearchModal
            open
            stores={stores}
            myStoreId={myStoreId}
            onClose={() => setSearchOpen(false)}
            onOpenProduct={handleOpenProduct}
            onOpenCalculator={handleOpenCalculator}
            onAddToFitting={handleAddToFitting}
            isInFitting={isInFitting}
          />
        </Suspense>
      )}

      {fittingOpen && (
        <Suspense fallback={null}>
          <FittingBasketSheet
            open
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
        </Suspense>
      )}

      {calcOpen && (
        <Suspense fallback={null}>
          <PaymentCalculatorModal
            open
            prefill={calcPrefill}
            onClose={() => setCalcOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
