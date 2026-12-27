import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeftRight,
  Award,
  Calculator,
  CheckCircle2,
  ChevronDown,
  Database,
  Gift,
  History,
  LayoutGrid,
  LogOut,
  RefreshCw,
  RotateCcw,
  ScanBarcode,
  Server,
  Settings,
  ShoppingBag,
  Smartphone,
  Store,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  DEFAULT_GATEWAY_URL,
  getApiConfig,
  getDisplayedGatewayUrl,
  resetApiConfig,
  saveApiConfig,
  type ApiConnectionMode,
} from '../../api/config.ts';
import {
  checkHealth,
  fetchAllCatalogForCache,
  fetchStores,
  type GatewayHealthResult,
} from '../../api/kuzinaApi.ts';
import {
  clearOfflineCache,
  getCacheMeta,
  getOfflineStorageStats,
  type CacheMeta,
  type OfflineStorageStats,
} from '../../api/offlineCache.ts';
import { getProviderLabel, type Sync1CConfig } from '../../api/sync1c.ts';
import type { StoreOut } from '../../api/types.ts';
import type { AuthSession } from '../auth/authStore.ts';
import {
  HOME_ITEMS,
  enableAllHomeItems,
  getHomeItemLabel,
  resetHomeLayout,
  setPrimaryHomeItem,
  toggleHomeItem,
  type HomeItemId,
  type HomeLayoutConfig,
} from '../home/homeWidgetsConfig.ts';
import { Sync1CSection } from './Sync1CSection.tsx';
import './settings.css';

export interface SettingsScreenProps {
  stores: StoreOut[];
  myStoreId: string;
  onChangeMyStore: (storeId: string) => void;
  homeLayout: HomeLayoutConfig;
  onChangeHomeLayout: (next: HomeLayoutConfig) => void;
  sync1CConfig: Sync1CConfig;
  onChangeSync1CConfig: (next: Sync1CConfig) => void;
  authSession?: AuthSession | null;
  onResetMySettings?: () => void;
  onLogout?: () => void;
  onStoresUpdated?: (stores: StoreOut[]) => void;
  onCacheRefreshed?: () => void;
}

type SettingsSectionId =
  | 'account'
  | 'home'
  | 'store'
  | 'sync1c'
  | 'server'
  | 'cache'
  | 'guide';

const HOLD_MS = 3000;

function formatDateTimeRu(iso: string | null): string {
  if (!iso) return 'ещё не обновлялся';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'ещё не обновлялся';
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatBytesRu(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 КБ';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} МБ`;
}

function renderPickerIcon(id: HomeItemId) {
  switch (id) {
    case 'scanner':
      return <ScanBarcode size={24} strokeWidth={2} />;
    case 'catalog':
      return <ShoppingBag size={24} strokeWidth={2} />;
    case 'settings':
      return <Settings size={24} strokeWidth={2} />;
    case 'certificate':
      return <Gift size={24} strokeWidth={2} />;
    case 'bonus':
      return <Award size={24} strokeWidth={2} />;
    case 'calculator':
      return <Calculator size={24} strokeWidth={2} />;
    case 'storeCard':
      return <Store size={24} strokeWidth={2} />;
    case 'recentHistory':
      return <History size={24} strokeWidth={2} />;
    case 'cacheStatus':
      return <Database size={24} strokeWidth={2} />;
  }
}

interface AccordionProps {
  id: SettingsSectionId;
  title: string;
  subtitle: string;
  icon: ReactNode;
  open: boolean;
  onToggle: (id: SettingsSectionId) => void;
  children: ReactNode;
}

function SettingsAccordion({
  id,
  title,
  subtitle,
  icon,
  open,
  onToggle,
  children,
}: AccordionProps) {
  return (
    <section
      className={`kz-set-card kz-set-accordion${open ? ' is-open' : ''}`}
      aria-labelledby={`kz-set-head-${id}`}
    >
      <button
        type="button"
        className="kz-set-accordion-head"
        aria-expanded={open}
        aria-controls={`kz-set-body-${id}`}
        data-section-id={id}
        onClick={() => onToggle(id)}
      >
        <span className="kz-set-card-icon" aria-hidden="true">
          {icon}
        </span>
        <span className="kz-set-accordion-copy">
          <span id={`kz-set-head-${id}`} className="kz-set-card-title">
            {title}
          </span>
          <span className="kz-set-accordion-sub">{subtitle}</span>
        </span>
        <ChevronDown
          size={20}
          className={`kz-set-accordion-chevron${open ? ' is-open' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div id={`kz-set-body-${id}`} className="kz-set-accordion-body">
          {children}
        </div>
      )}
    </section>
  );
}

export function SettingsScreen({
  stores,
  myStoreId,
  onChangeMyStore,
  homeLayout,
  onChangeHomeLayout,
  sync1CConfig,
  onChangeSync1CConfig,
  authSession,
  onResetMySettings,
  onLogout,
  onStoresUpdated,
  onCacheRefreshed,
}: SettingsScreenProps) {
  // All sections start COLLAPSED by default
  const [openSections, setOpenSections] = useState<
    Record<SettingsSectionId, boolean>
  >({
    account: false,
    home: false,
    store: false,
    sync1c: false,
    server: false,
    cache: false,
    guide: false,
  });

  const toggleSection = (id: SettingsSectionId) => {
    setOpenSections((prev) => {
      const nextOpen = !prev[id];
      if (id === 'cache' && nextOpen) {
        setCacheMeta(getCacheMeta());
        void getOfflineStorageStats().then(setStorageStats);
      }
      return { ...prev, [id]: nextOpen };
    });
  };

  // 3-second hold state for setting the primary home icon
  const [accountNotice, setAccountNotice] = useState<string | null>(null);
  const [holdingId, setHoldingId] = useState<HomeItemId | null>(null);
  const [layoutNotice, setLayoutNotice] = useState<{
    kind: 'info' | 'success';
    text: string;
  } | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickIdRef = useRef<HomeItemId | null>(null);

  const cancelHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    holdStartPosRef.current = null;
    setHoldingId(null);
  };

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
      }
    };
  }, []);

  const handleTilePointerDown = (
    itemId: HomeItemId,
    label: string,
    event: PointerEvent<HTMLButtonElement>,
  ) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    cancelHold();
    suppressClickIdRef.current = null;
    holdStartPosRef.current = { x: event.clientX, y: event.clientY };
    setHoldingId(itemId);

    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      holdStartPosRef.current = null;
      suppressClickIdRef.current = itemId;
      setHoldingId(null);
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.vibrate === 'function'
      ) {
        try {
          navigator.vibrate([40, 40, 80]);
        } catch {
          // Ignore vibrate errors
        }
      }
      const next = setPrimaryHomeItem(homeLayout, itemId);
      onChangeHomeLayout(next);
      setLayoutNotice({
        kind: 'success',
        text: `«${label}» назначен главным значком — теперь он всегда вверху.`,
      });
    }, HOLD_MS);
  };

  const handleTilePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const start = holdStartPosRef.current;
    if (!start) return;
    if (
      Math.abs(event.clientX - start.x) > 10 ||
      Math.abs(event.clientY - start.y) > 10
    ) {
      cancelHold();
    }
  };

  const handleTileClick = (itemId: HomeItemId, label: string) => {
    if (suppressClickIdRef.current === itemId) {
      suppressClickIdRef.current = null;
      return;
    }
    const { config: next, blocked } = toggleHomeItem(homeLayout, itemId);
    if (blocked) {
      setLayoutNotice({
        kind: 'info',
        text: `«${label}» нельзя скрыть — нужен доступ к настройкам.`,
      });
      return;
    }
    onChangeHomeLayout(next);
    const isNowActive = next.enabledItems.includes(itemId);
    setLayoutNotice({
      kind: 'info',
      text: isNowActive
        ? `«${label}» добавлен на главный экран.`
        : `«${label}» скрыт с главного экрана.`,
    });
  };

  const initialCfg = getApiConfig();
  const [mode, setMode] = useState<ApiConnectionMode>(initialCfg.mode);
  const [customUrl, setCustomUrl] = useState<string>(initialCfg.customUrl);
  const [activeDisplay, setActiveDisplay] = useState<string>(
    getDisplayedGatewayUrl(),
  );
  const [configNotice, setConfigNotice] = useState<{
    kind: 'success' | 'info';
    text: string;
  } | null>(null);

  const [checking, setChecking] = useState(false);
  const [healthResult, setHealthResult] = useState<GatewayHealthResult | null>(
    null,
  );
  const [healthError, setHealthError] = useState<string | null>(null);

  const [cacheMeta, setCacheMeta] = useState<CacheMeta>(() => getCacheMeta());
  const [storageStats, setStorageStats] = useState<OfflineStorageStats | null>(null);
  const [refreshingCache, setRefreshingCache] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [cacheNotice, setCacheNotice] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const activeStores = stores.filter((s) => s.is_active !== false);
  const currentStore =
    activeStores.find((s) => s.id === myStoreId) ?? activeStores[0] ?? null;

  const handleApplyConfig = () => {
    const trimmed = customUrl.trim();
    const saved = saveApiConfig({
      mode,
      customUrl: trimmed || DEFAULT_GATEWAY_URL,
    });
    setMode(saved.mode);
    setCustomUrl(saved.customUrl);
    setActiveDisplay(getDisplayedGatewayUrl());
    setHealthResult(null);
    setHealthError(null);
    setConfigNotice({
      kind: 'success',
      text:
        saved.mode === 'proxy'
          ? 'Режим обновлён: запросы идут через HTTPS-прокси.'
          : `Режим обновлён: прямой адрес ${saved.customUrl}.`,
    });
  };

  const handleResetConfig = () => {
    const next = resetApiConfig();
    setMode(next.mode);
    setCustomUrl(next.customUrl);
    setActiveDisplay(getDisplayedGatewayUrl());
    setHealthResult(null);
    setHealthError(null);
    setConfigNotice({
      kind: 'info',
      text: 'Настройки подключения сброшены по умолчанию.',
    });
  };

  const handleCheckHealth = async () => {
    setChecking(true);
    setHealthResult(null);
    setHealthError(null);
    try {
      const result = await checkHealth();
      setHealthResult(result);
    } catch (err: unknown) {
      setHealthError(
        err instanceof Error
          ? err.message
          : 'Не удалось связаться со шлюзом.',
      );
    } finally {
      setChecking(false);
    }
  };

  const handleRefreshCache = async () => {
    setRefreshingCache(true);
    setCacheNotice(null);
    try {
      const [storesRes, catalogRes] = await Promise.all([
        fetchStores(),
        fetchAllCatalogForCache(),
      ]);
      if (storesRes.fromCache) {
        setCacheNotice({
          kind: 'error',
          text: 'Нет связи со шлюзом — показаны ранее сохранённые данные.',
        });
      } else {
        onStoresUpdated?.(storesRes.data);
        onCacheRefreshed?.();
        setCacheNotice({
          kind: 'success',
          text: `Кэш обновлён: ${storesRes.data.length} магазинов и ${catalogRes.data.length} моделей.`,
        });
      }
      setCacheMeta(getCacheMeta());
      void getOfflineStorageStats().then(setStorageStats);
    } catch (err: unknown) {
      setCacheNotice({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Не удалось обновить оффлайн-кэш.',
      });
    } finally {
      setRefreshingCache(false);
    }
  };

  const handleClearCache = async () => {
    setClearingCache(true);
    setCacheNotice(null);
    try {
      await clearOfflineCache();
      setCacheMeta(getCacheMeta());
      setStorageStats(await getOfflineStorageStats());
      onCacheRefreshed?.();
      setCacheNotice({
        kind: 'success',
        text: 'Текстовый оффлайн-кэш очищен.',
      });
    } finally {
      setClearingCache(false);
    }
  };

  return (
    <div className="kz-set-screen">
      {/* 0. Active seller account & shift logout */}
      {authSession && (
        <SettingsAccordion
          id="account"
          title="Сотрудник и смена"
          subtitle={`${authSession.employeeName} · ${authSession.authMode === 'api' ? 'Сервер' : 'Локальная смена'}`}
          icon={<UserCheck size={19} />}
          open={openSections.account}
          onToggle={toggleSection}
        >
          <div className="kz-set-kv-list">
            <div className="kz-set-kv-row">
              <span className="kz-set-kv-key">Сотрудник</span>
              <span className="kz-set-kv-val">
                {authSession.employeeName}
                {authSession.employeeCode ? ` (${authSession.employeeCode})` : ''}
              </span>
            </div>
            <div className="kz-set-kv-row">
              <span className="kz-set-kv-key">Роль</span>
              <span className="kz-set-kv-val">{authSession.role}</span>
            </div>
            <div className="kz-set-kv-row">
              <span className="kz-set-kv-key">Магазин</span>
              <span className="kz-set-kv-val">{authSession.storeName || authSession.storeId}</span>
            </div>
            <div className="kz-set-kv-row">
              <span className="kz-set-kv-key">Начало смены</span>
              <span className="kz-set-kv-val">{formatDateTimeRu(authSession.loggedInAt)}</span>
            </div>
            <div className="kz-set-kv-row">
              <span className="kz-set-kv-key">Профиль настроек</span>
              <span className="kz-set-kv-val">
                Личный ({authSession.employeeCode || authSession.employeeId})
              </span>
            </div>
            <div className="kz-set-kv-row">
              <span className="kz-set-kv-key">Режим входа</span>
              <span className="kz-set-kv-val">
                {authSession.authMode === 'api' ? 'Авторизация сервера' : 'Локальная смена'}
              </span>
            </div>
          </div>

          <p className="kz-set-card-desc">
            Главный экран, выбранный магазин, канал 1С, список на примерку и
            история проверок привязаны к этому сотруднику. Адрес шлюза и
            оффлайн-кэш общие для устройства.
          </p>

          {accountNotice && (
            <div className="kz-set-status is-success" role="status">
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>{accountNotice}</span>
            </div>
          )}

          {onResetMySettings && (
            <button
              type="button"
              className="kz-set-btn is-full"
              onClick={() => {
                onResetMySettings();
                setAccountNotice('Личные настройки сброшены к значениям по умолчанию.');
              }}
            >
              <RotateCcw size={16} aria-hidden="true" />
              <span>Сбросить мои настройки</span>
            </button>
          )}

          {onLogout && (
            <button
              type="button"
              className="kz-set-btn is-danger is-full"
              onClick={onLogout}
            >
              <LogOut size={16} aria-hidden="true" />
              <span>Выйти из смены</span>
            </button>
          )}
        </SettingsAccordion>
      )}

      {/* 1. Home Screen icon picker */}
      <SettingsAccordion
        id="home"
        title="Главный экран"
        subtitle={`Значков: ${homeLayout.enabledItems.length} · Главный: ${getHomeItemLabel(homeLayout.primaryItem)}`}
        icon={<LayoutGrid size={19} />}
        open={openSections.home}
        onToggle={toggleSection}
      >
        <p className="kz-set-card-desc">
          Короткое нажатие — показать или скрыть значок (одинарная синяя
          обводка). Удерживайте значок <strong>3 секунды</strong>, чтобы сделать
          его главным (двойная синяя обводка — всегда вверху).
        </p>

        <div className="kz-set-icon-grid" role="group" aria-label="Выбор значков главного экрана">
          {HOME_ITEMS.map((item) => {
            const isActive = homeLayout.enabledItems.includes(item.id);
            const isPrimary = homeLayout.primaryItem === item.id;
            const isHolding = holdingId === item.id;

            return (
              <button
                key={item.id}
                type="button"
                className={`kz-set-icon-tile${isActive ? ' is-active' : ''}${
                  isPrimary ? ' is-primary' : ''
                }${isHolding ? ' is-holding' : ''}`}
                data-icon-id={item.id}
                data-active={isActive ? 'true' : 'false'}
                data-primary={isPrimary ? 'true' : 'false'}
                aria-pressed={isActive}
                onPointerDown={(e) => handleTilePointerDown(item.id, item.label, e)}
                onPointerMove={handleTilePointerMove}
                onPointerUp={cancelHold}
                onPointerCancel={cancelHold}
                onPointerLeave={cancelHold}
                onContextMenu={(e) => e.preventDefault()}
                onClick={() => handleTileClick(item.id, item.label)}
              >
                <span className="kz-set-icon-tile-glyph" aria-hidden="true">
                  {renderPickerIcon(item.id)}
                </span>
                <span className="kz-set-icon-tile-label">{item.label}</span>
                {isPrimary && (
                  <span className="kz-set-icon-primary-badge">Главный</span>
                )}
                {isHolding && (
                  <span className="kz-set-icon-hold-track" aria-hidden="true">
                    <span className="kz-set-icon-hold-bar" />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="kz-set-btn-row">
          <button
            type="button"
            className="kz-set-btn"
            onClick={() => {
              onChangeHomeLayout(enableAllHomeItems(homeLayout));
              setLayoutNotice({
                kind: 'success',
                text: 'Все значки показаны на главном экране.',
              });
            }}
          >
            Выбрать все
          </button>
          <button
            type="button"
            className="kz-set-btn"
            onClick={() => {
              onChangeHomeLayout(resetHomeLayout());
              setLayoutNotice({
                kind: 'info',
                text: 'Возвращён базовый набор: Сканер (главный), Бонусы, Товары, Настройки.',
              });
            }}
          >
            <RotateCcw size={15} aria-hidden="true" />
            <span>По умолчанию</span>
          </button>
        </div>

        {holdingId ? (
          <div className="kz-set-status is-info" role="status">
            <AlertCircle size={16} aria-hidden="true" />
            <span>
              Удерживайте «{getHomeItemLabel(holdingId)}» 3 секунды, чтобы
              сделать главным…
            </span>
          </div>
        ) : layoutNotice ? (
          <div className={`kz-set-status is-${layoutNotice.kind}`} role="status">
            {layoutNotice.kind === 'success' ? (
              <CheckCircle2 size={16} aria-hidden="true" />
            ) : (
              <AlertCircle size={16} aria-hidden="true" />
            )}
            <span>{layoutNotice.text}</span>
          </div>
        ) : null}
      </SettingsAccordion>

      {/* 2. My Store */}
      <SettingsAccordion
        id="store"
        title="Мой магазин"
        subtitle={currentStore?.name ?? 'Магазин не выбран'}
        icon={<Store size={19} />}
        open={openSections.store}
        onToggle={toggleSection}
      >
        <p className="kz-set-card-desc">
          Остатки в каталоге и сканере по умолчанию показываются по этому
          магазину. Наличие в других магазинах сети всегда можно проверить в
          карточке или при сканировании.
        </p>

        {currentStore && (
          <div className="kz-set-current-store" role="status" aria-live="polite">
            <div className="kz-set-current-store-head">
              <span className="kz-set-current-label">Текущий магазин</span>
              <span className="kz-set-active-badge">Активен</span>
            </div>
            <div className="kz-set-current-name">
              {currentStore.name}
              {currentStore.code ? (
                <span className="kz-set-current-code"> · {currentStore.code}</span>
              ) : null}
            </div>
            {currentStore.address && (
              <div className="kz-set-current-meta">{currentStore.address}</div>
            )}
            {(currentStore.working_hours || currentStore.phone) && (
              <div className="kz-set-current-meta">
                {[
                  currentStore.working_hours
                    ? `Часы: ${currentStore.working_hours}`
                    : '',
                  currentStore.phone ?? '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            )}
          </div>
        )}

        {activeStores.length === 0 ? (
          <div className="kz-set-status is-info">
            <AlertCircle size={16} aria-hidden="true" />
            <span>
              Список магазинов пока пуст. Откройте «Оффлайн-кэш» и нажмите
              «Обновить кэш сейчас».
            </span>
          </div>
        ) : (
          <div className="kz-set-store-list" role="radiogroup">
            {activeStores.map((store) => {
              const isSelected = store.id === myStoreId;
              return (
                <button
                  key={store.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={`kz-set-store-option${
                    isSelected ? ' is-selected' : ''
                  }`}
                  onClick={() => onChangeMyStore(store.id)}
                >
                  <span className="kz-set-radio" aria-hidden="true">
                    {isSelected && <span className="kz-set-radio-dot" />}
                  </span>
                  <span className="kz-set-store-info">
                    <span className="kz-set-store-name">{store.name}</span>
                    {store.address && (
                      <span className="kz-set-store-meta">{store.address}</span>
                    )}
                    {store.working_hours && (
                      <span className="kz-set-store-meta">
                        Часы работы: {store.working_hours}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </SettingsAccordion>

      {/* 3. 1C Synchronization */}
      <SettingsAccordion
        id="sync1c"
        title="Синхронизация с 1С"
        subtitle={getProviderLabel(sync1CConfig.provider)}
        icon={<ArrowLeftRight size={19} />}
        open={openSections.sync1c}
        onToggle={toggleSection}
      >
        <Sync1CSection
          embedded
          config={sync1CConfig}
          onSaveConfig={onChangeSync1CConfig}
          onStoresUpdated={onStoresUpdated}
          onCacheRefreshed={() => {
            setCacheMeta(getCacheMeta());
            onCacheRefreshed?.();
          }}
        />
      </SettingsAccordion>

      {/* 4. Server & connection */}
      <SettingsAccordion
        id="server"
        title="Сервер и подключение"
        subtitle={activeDisplay}
        icon={<Server size={19} />}
        open={openSections.server}
        onToggle={toggleSection}
      >
        <div className="kz-set-info-box">
          <span>
            Шлюз по умолчанию:{' '}
            <span className="kz-set-mono">{DEFAULT_GATEWAY_URL}</span>
          </span>
          <span>
            Активный маршрут:{' '}
            <span className="kz-set-mono">{activeDisplay}</span>
          </span>
        </div>

        <div className="kz-set-mode-toggle" role="group" aria-label="Режим подключения">
          <button
            type="button"
            className={`kz-set-mode-btn${mode === 'proxy' ? ' is-active' : ''}`}
            onClick={() => setMode('proxy')}
          >
            Через прокси (HTTPS / телефон)
          </button>
          <button
            type="button"
            className={`kz-set-mode-btn${mode === 'direct' ? ' is-active' : ''}`}
            onClick={() => setMode('direct')}
          >
            Прямой URL
          </button>
        </div>

        <div className="kz-set-field">
          <label htmlFor="kz-set-url" className="kz-set-label">
            Адрес шлюза (для прямого режима)
          </label>
          <input
            id="kz-set-url"
            type="url"
            className="kz-set-input"
            value={customUrl}
            onChange={(event) => setCustomUrl(event.target.value)}
            disabled={mode === 'proxy'}
            placeholder={DEFAULT_GATEWAY_URL}
          />
        </div>

        <div className="kz-set-btn-row">
          <button
            type="button"
            className="kz-set-btn is-primary"
            onClick={handleApplyConfig}
          >
            Применить
          </button>
          <button
            type="button"
            className="kz-set-btn"
            onClick={handleResetConfig}
          >
            <RotateCcw size={15} aria-hidden="true" />
            <span>Сбросить</span>
          </button>
          <button
            type="button"
            className="kz-set-btn is-full"
            onClick={() => void handleCheckHealth()}
            disabled={checking}
          >
            <Activity size={16} aria-hidden="true" />
            <span>{checking ? 'Проверяем связь…' : 'Проверить связь'}</span>
          </button>
        </div>

        {configNotice && (
          <div className={`kz-set-status is-${configNotice.kind}`}>
            <CheckCircle2 size={16} aria-hidden="true" />
            <span>{configNotice.text}</span>
          </div>
        )}

        {healthResult && (
          <div
            className={`kz-set-status ${
              healthResult.ready ? 'is-success' : 'is-warn'
            }`}
          >
            {healthResult.ready ? (
              <CheckCircle2 size={16} aria-hidden="true" />
            ) : (
              <AlertCircle size={16} aria-hidden="true" />
            )}
            <span>
              {healthResult.ready ? 'Онлайн' : 'Ограниченная работа'} · статус:{' '}
              {healthResult.status}
              {healthResult.database ? ` · БД: ${healthResult.database}` : ''} ·{' '}
              {healthResult.latencyMs} мс
            </span>
          </div>
        )}

        {healthError && (
          <div className="kz-set-status is-error">
            <AlertCircle size={16} aria-hidden="true" />
            <span>Офлайн: {healthError}</span>
          </div>
        )}
      </SettingsAccordion>

      {/* 5. Offline cache (text-only IndexedDB) */}
      <SettingsAccordion
        id="cache"
        title="Оффлайн-кэш"
        subtitle={`${cacheMeta.catalogCount} моделей · ${cacheMeta.barcodesCount} ШК · только текст`}
        icon={<Database size={19} />}
        open={openSections.cache}
        onToggle={toggleSection}
      >
        <div className="kz-set-stats">
          <div className="kz-set-stat">
            <span className="kz-set-stat-value">{cacheMeta.catalogCount}</span>
            <span className="kz-set-stat-label">Моделей в кэше</span>
          </div>
          <div className="kz-set-stat">
            <span className="kz-set-stat-value">{cacheMeta.barcodesCount}</span>
            <span className="kz-set-stat-label">Штрихкодов (индекс)</span>
          </div>
        </div>

        <div className="kz-set-kv-list">
          <div className="kz-set-kv-row">
            <span className="kz-set-kv-key">Хранилище</span>
            <span className="kz-set-kv-val">
              {cacheMeta.engine === 'indexeddb' ? 'IndexedDB (только текст)' : 'Память сессии'}
            </span>
          </div>
          <div className="kz-set-kv-row">
            <span className="kz-set-kv-key">Магазинов</span>
            <span className="kz-set-kv-val">{cacheMeta.storesCount}</span>
          </div>
          <div className="kz-set-kv-row">
            <span className="kz-set-kv-key">Занято кэшем</span>
            <span className="kz-set-kv-val">
              {storageStats ? formatBytesRu(storageStats.usageBytes) : 'расчёт…'}
            </span>
          </div>
          <div className="kz-set-kv-row">
            <span className="kz-set-kv-key">Защита ОС</span>
            <span className="kz-set-kv-val">
              {storageStats
                ? storageStats.persisted
                  ? 'Включена'
                  : 'Стандартная'
                : '—'}
            </span>
          </div>
        </div>

        <p className="kz-set-card-desc">
          Фотографии <strong>не сохраняются на диск</strong> для экономии места —
          при отключении Wi-Fi доступны текстовые данные, остатки, штрихкоды и
          картинки, уже открытые в текущей сессии.
        </p>

        <div className="kz-set-updated">
          Последнее обновление: {formatDateTimeRu(cacheMeta.updatedAt)}
        </div>

        <div className="kz-set-btn-row">
          <button
            type="button"
            className="kz-set-btn is-primary"
            onClick={() => void handleRefreshCache()}
            disabled={refreshingCache || clearingCache}
          >
            <RefreshCw
              size={16}
              className={refreshingCache ? 'kz-set-spin' : undefined}
              aria-hidden="true"
            />
            <span>
              {refreshingCache ? 'Обновляем…' : 'Обновить кэш'}
            </span>
          </button>

          <button
            type="button"
            className="kz-set-btn is-danger"
            onClick={() => void handleClearCache()}
            disabled={clearingCache || refreshingCache}
          >
            <Trash2 size={16} aria-hidden="true" />
            <span>{clearingCache ? 'Очищаем…' : 'Очистить кэш'}</span>
          </button>
        </div>

        {cacheNotice && (
          <div className={`kz-set-status is-${cacheNotice.kind}`}>
            {cacheNotice.kind === 'success' ? (
              <CheckCircle2 size={16} aria-hidden="true" />
            ) : (
              <AlertCircle size={16} aria-hidden="true" />
            )}
            <span>{cacheNotice.text}</span>
          </div>
        )}
      </SettingsAccordion>

      {/* 6. Phone guide */}
      <SettingsAccordion
        id="guide"
        title="Памятка для телефона (Android / iPhone)"
        subtitle="Установка PWA, камера, фото-сканер"
        icon={<Smartphone size={19} />}
        open={openSections.guide}
        onToggle={toggleSection}
      >
        <div className="kz-set-tips">
          <div className="kz-set-tip">
            <h3 className="kz-set-tip-title">Установка на главный экран</h3>
            <p className="kz-set-tip-text">
              На Android (Chrome): меню ⋮ → «Добавить на главный экран». На
              iPhone (Safari): кнопка «Поделиться» → «На экран „Домой“».
            </p>
          </div>
          <div className="kz-set-tip">
            <h3 className="kz-set-tip-title">
              Локальный HTTPS для живой камеры
            </h3>
            <p className="kz-set-tip-text">
              Для сканирования камерой откройте адрес с https:// и один раз
              подтвердите предупреждение о локальном сертификате («Дополнительно»
              → «Перейти на сайт»).
            </p>
          </div>
          <div className="kz-set-tip">
            <h3 className="kz-set-tip-title">Фото-сканер как запасной способ</h3>
            <p className="kz-set-tip-text">
              Если браузер блокирует живую камеру или открыт http://, нажмите
              кнопку сканирования по фото — снимок штрихкода распознается прямо
              на телефоне.
            </p>
          </div>
        </div>
      </SettingsAccordion>
    </div>
  );
}
