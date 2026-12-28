import { type ReactNode, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Database,
  LayoutGrid,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  Smartphone,
  Star,
  Store,
  Trash2,
  UserCheck,
  Users,
  X,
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
  fetchOfflineSnapshot,
  fetchStores,
  type GatewayHealthResult,
} from '../../api/skladariumApi.ts';
import {
  clearOfflineCache,
  getCacheMeta,
  getOfflineStorageStats,
  type CacheMeta,
  type OfflineStorageStats,
} from '../../api/offlineCache.ts';
import {
  DEFAULT_SYNC_1C_CONFIG,
  getProviderLabel,
  getSync1CConfig,
  saveSync1CConfig,
  type Sync1CConfig,
} from '../../api/sync1c.ts';
import type { StoreOut } from '../../api/types.ts';
import {
  ROLE_LABELS,
  isAdminSession,
  updateEmployee,
  type AuthSession,
  type EmployeeRecord,
} from '../auth/authStore.ts';
import {
  loadUserStoreId,
  resetUserPersonalSettings,
  saveUserStoreId,
} from '../auth/userSettings.ts';
import { recordAuditEvent } from '../admin/auditLog.ts';
import { AdminMetricsAndLogSection } from './AdminMetricsAndLogSection.tsx';
import { AdminUsersSection } from './AdminUsersSection.tsx';
import { Sync1CSection } from './Sync1CSection.tsx';
import {
  ACCENT_OPTIONS,
  BUTTON_SIZE_OPTIONS,
  BUTTON_STYLE_OPTIONS,
  DEFAULT_UI_CONFIG,
  NAV_ACTION_CATALOG,
  NAV_STYLE_OPTIONS,
  START_SCREEN_OPTIONS,
  getNavActionLabel,
  loadUiConfig,
  saveUiConfig,
  type NavActionId,
  type UiConfig,
} from './uiConfig.ts';
import './settings.css';

export interface SettingsScreenProps {
  stores: StoreOut[];
  myStoreId: string;
  onChangeMyStore: (storeId: string) => void;
  uiConfig: UiConfig;
  onChangeUiConfig: (next: UiConfig) => void;
  sync1CConfig: Sync1CConfig;
  onChangeSync1CConfig: (next: Sync1CConfig) => void;
  authSession?: AuthSession | null;
  employees: EmployeeRecord[];
  onEmployeesChanged: (next: EmployeeRecord[]) => void;
  onResetMySettings?: () => void;
  onLogout?: () => void;
  onStoresUpdated?: (stores: StoreOut[]) => void;
  onCacheRefreshed?: () => void;
}

type SettingsSectionId =
  | 'account'
  | 'users'
  | 'metrics'
  | 'interface'
  | 'store'
  | 'sync1c'
  | 'server'
  | 'cache'
  | 'guide';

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
  uiConfig,
  onChangeUiConfig,
  sync1CConfig,
  onChangeSync1CConfig,
  authSession,
  employees,
  onEmployeesChanged,
  onResetMySettings,
  onLogout,
  onStoresUpdated,
  onCacheRefreshed,
}: SettingsScreenProps) {
  const isAdmin = isAdminSession(authSession);
  const isManagerOrAdmin = isAdmin || authSession?.roleKey === 'manager';

  const [managingUserId, setManagingUserId] = useState<string>(
    () => authSession?.employeeId ?? '',
  );
  const effectiveManagingUserId =
    isAdmin && employees.some((e) => e.id === managingUserId)
      ? managingUserId
      : authSession?.employeeId ?? '';
  const managedEmployee =
    employees.find((e) => e.id === effectiveManagingUserId) ?? null;
  const isManagingOther = Boolean(
    isAdmin &&
      authSession &&
      effectiveManagingUserId &&
      effectiveManagingUserId !== authSession.employeeId,
  );

  // Isolated draft state when Admin edits another user's personal settings
  const [otherUiConfig, setOtherUiConfig] = useState<UiConfig>(() =>
    loadUiConfig(effectiveManagingUserId),
  );
  const [otherStoreId, setOtherStoreId] = useState<string>(() =>
    loadUserStoreId(effectiveManagingUserId) || managedEmployee?.storeId || myStoreId,
  );
  const [otherSync1C, setOtherSync1C] = useState<Sync1CConfig>(() =>
    getSync1CConfig(effectiveManagingUserId),
  );
  const [adminNotice, setAdminNotice] = useState<string | null>(null);

  const selectManageUser = (userId: string) => {
    setManagingUserId(userId);
    setAdminNotice(null);
    const targetEmp = employees.find((e) => e.id === userId);
    if (authSession && userId !== authSession.employeeId) {
      setOtherUiConfig(loadUiConfig(userId));
      setOtherStoreId(loadUserStoreId(userId) || targetEmp?.storeId || myStoreId);
      setOtherSync1C(getSync1CConfig(userId));
      if (targetEmp) {
        setAdminNotice(`Выбраны настройки пользователя «${targetEmp.name}».`);
      }
    }
  };

  const targetUiConfig = isManagingOther ? otherUiConfig : uiConfig;
  const targetStoreId = isManagingOther ? otherStoreId : myStoreId;
  const targetSync1CConfig = isManagingOther ? otherSync1C : sync1CConfig;

  const updateTargetUiConfig = (next: UiConfig) => {
    if (isManagingOther) {
      setOtherUiConfig(saveUiConfig(next, effectiveManagingUserId));
    } else {
      onChangeUiConfig(next);
    }
  };

  const updateTargetStoreId = (storeId: string) => {
    if (isManagingOther) {
      setOtherStoreId(storeId);
      saveUserStoreId(effectiveManagingUserId, storeId);
      const updated = updateEmployee(effectiveManagingUserId, { storeId });
      if (updated.ok) {
        onEmployeesChanged(updated.employees);
      }
    } else {
      onChangeMyStore(storeId);
    }
  };

  const updateTargetSync1C = (next: Sync1CConfig) => {
    if (isManagingOther) {
      setOtherSync1C(saveSync1CConfig(next, effectiveManagingUserId));
    } else {
      onChangeSync1CConfig(next);
    }
  };

  const handleResetTargetUser = () => {
    if (!isManagingOther || !managedEmployee) return;
    resetUserPersonalSettings(effectiveManagingUserId);
    const defaultStore = managedEmployee.storeId || stores[0]?.id || myStoreId;
    saveUserStoreId(effectiveManagingUserId, defaultStore);
    setOtherUiConfig({ ...DEFAULT_UI_CONFIG, navItems: [...DEFAULT_UI_CONFIG.navItems] });
    setOtherStoreId(defaultStore);
    setOtherSync1C({ ...DEFAULT_SYNC_1C_CONFIG });
    recordAuditEvent({
      category: 'admin',
      action: 'admin_edit_settings',
      severity: 'warn',
      title: 'Сброшены настройки пользователя',
      details: managedEmployee.name,
      storeId: defaultStore,
    });
    setAdminNotice(`Настройки «${managedEmployee.name}» сброшены к значениям по умолчанию.`);
  };

  const [metricsRefreshTick, setMetricsRefreshTick] = useState(0);

  // All sections start COLLAPSED by default
  const [openSections, setOpenSections] = useState<
    Record<SettingsSectionId, boolean>
  >({
    account: false,
    users: false,
    metrics: false,
    interface: false,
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
      if (id === 'metrics' && nextOpen) {
        setMetricsRefreshTick((n) => n + 1);
      }
      return { ...prev, [id]: nextOpen };
    });
  };

  const [accountNotice, setAccountNotice] = useState<string | null>(null);
  const [layoutNotice, setLayoutNotice] = useState<{
    kind: 'info' | 'success';
    text: string;
  } | null>(null);

  const moveNavItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= targetUiConfig.navItems.length) return;
    const nextItems = [...targetUiConfig.navItems];
    const [moved] = nextItems.splice(index, 1);
    nextItems.splice(target, 0, moved);
    updateTargetUiConfig({ ...targetUiConfig, navItems: nextItems });
  };

  const removeNavItem = (id: NavActionId) => {
    if (id === 'settings') return;
    if (targetUiConfig.navItems.length <= 3) {
      setLayoutNotice({ kind: 'info', text: 'В нижней панели должно быть минимум 3 кнопки.' });
      return;
    }
    const nextItems = targetUiConfig.navItems.filter((item) => item !== id);
    const nextPrimary = nextItems.includes(targetUiConfig.primaryNavItem)
      ? targetUiConfig.primaryNavItem
      : nextItems[Math.floor(nextItems.length / 2)];
    updateTargetUiConfig({
      ...targetUiConfig,
      navItems: nextItems,
      primaryNavItem: nextPrimary,
    });
    setLayoutNotice({ kind: 'info', text: `«${getNavActionLabel(id)}» убрана из панели.` });
  };

  const addNavItem = (id: NavActionId) => {
    if (targetUiConfig.navItems.includes(id)) return;
    if (targetUiConfig.navItems.length >= 5) {
      setLayoutNotice({ kind: 'info', text: 'Максимум 5 кнопок. Сначала уберите одну лишнюю.' });
      return;
    }
    updateTargetUiConfig({
      ...targetUiConfig,
      navItems: [...targetUiConfig.navItems, id],
    });
    setLayoutNotice({ kind: 'success', text: `«${getNavActionLabel(id)}» добавлена в панель.` });
  };

  const inactiveNavActions = NAV_ACTION_CATALOG.filter(
    (item) => !targetUiConfig.navItems.includes(item.id),
  );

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
    activeStores.find((s) => s.id === targetStoreId) ?? activeStores[0] ?? null;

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
      let updatedMsg: string | null = null;
      try {
        const snapRes = await fetchOfflineSnapshot();
        onStoresUpdated?.(snapRes.data.stores);
        onCacheRefreshed?.();
        updatedMsg = `Кэш обновлён: ${snapRes.data.stores.length} магаз., ${snapRes.data.products.length} моделей, ${snapRes.data.certificates.length} серт., ${snapRes.data.bonus_cards.length} карт.`;
        recordAuditEvent({
          category: 'admin',
          action: 'cache_refresh',
          severity: 'success',
          title: 'Обновлён оффлайн-кэш',
          details: `Маг: ${snapRes.data.stores.length}, тов: ${snapRes.data.products.length}, серт: ${snapRes.data.certificates.length}, карт: ${snapRes.data.bonus_cards.length}`,
        });
      } catch {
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
          updatedMsg = `Кэш обновлён: ${storesRes.data.length} магазинов и ${catalogRes.data.length} моделей.`;
          recordAuditEvent({
            category: 'admin',
            action: 'cache_refresh',
            severity: 'success',
            title: 'Обновлён оффлайн-кэш',
            details: `Магазинов: ${storesRes.data.length}, товаров: ${catalogRes.data.length}`,
          });
        }
      }
      if (updatedMsg) {
        setCacheNotice({ kind: 'success', text: updatedMsg });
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
      recordAuditEvent({
        category: 'admin',
        action: 'cache_clear',
        severity: 'warn',
        title: 'Очищен оффлайн-кэш',
      });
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
      {/* Admin target-user context bar */}
      {isAdmin && authSession && (
        <div
          className={`kz-admin-target-bar${isManagingOther ? ' is-editing-other' : ''}`}
          data-admin-target-bar
        >
          <div className="kz-admin-target-top">
            <span className="kz-admin-target-title">
              <ShieldCheck size={16} aria-hidden="true" />
              <span>
                {isManagingOther && managedEmployee
                  ? `Режим админа: настройки «${managedEmployee.name}»`
                  : 'Режим администратора (полный доступ)'}
              </span>
            </span>
            {isManagingOther && (
              <span className="kz-admin-role-badge is-admin">Чужой профиль</span>
            )}
          </div>

          <div className="kz-admin-target-row">
            <select
              className="kz-admin-target-select"
              aria-label="Чьи настройки редактировать"
              data-admin-target-select
              value={effectiveManagingUserId}
              onChange={(e) => selectManageUser(e.target.value)}
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.id === authSession.employeeId
                    ? `${emp.name} (вы)`
                    : `${emp.name} · ${ROLE_LABELS[emp.roleKey]}`}
                </option>
              ))}
            </select>
          </div>

          {isManagingOther && managedEmployee && (
            <div className="kz-admin-target-actions">
              <button
                type="button"
                className="kz-set-btn kz-admin-sm-btn"
                onClick={() => selectManageUser(authSession.employeeId)}
              >
                К своим настройкам
              </button>
              <button
                type="button"
                className="kz-set-btn is-danger kz-admin-sm-btn"
                onClick={handleResetTargetUser}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>Сбросить настройки профиля</span>
              </button>
            </div>
          )}

          {adminNotice && (
            <div className="kz-set-status is-info" role="status">
              <AlertCircle size={15} aria-hidden="true" />
              <span>{adminNotice}</span>
            </div>
          )}
        </div>
      )}

      {/* 0. Active seller account & shift logout */}
      {authSession && (
        <SettingsAccordion
          id="account"
          title="Сотрудник и смена"
          subtitle={`${authSession.employeeName} · ${ROLE_LABELS[authSession.roleKey]}`}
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

      {/* 0b. Admin-only: Users & Roles management */}
      {isAdmin && authSession && (
        <SettingsAccordion
          id="users"
          title="Пользователи и роли"
          subtitle={`Сотрудников: ${employees.length} · Создание, удаление, доступ ко всем профилям`}
          icon={<Users size={19} />}
          open={openSections.users}
          onToggle={toggleSection}
        >
          <AdminUsersSection
            employees={employees}
            stores={activeStores}
            activeAdminId={authSession.employeeId}
            managingUserId={effectiveManagingUserId}
            onSelectManageUser={(id) => {
              selectManageUser(id);
              setOpenSections((prev) => ({ ...prev, interface: true }));
            }}
            onEmployeesChanged={onEmployeesChanged}
          />
        </SettingsAccordion>
      )}

      {/* 0c. Admin-only: Metrics & Registration Log */}
      {isAdmin && authSession && (
        <SettingsAccordion
          id="metrics"
          title="Метрики и журнал регистрации"
          subtitle="Статистика работы и история событий"
          icon={<BarChart3 size={19} strokeWidth={2.1} />}
          open={openSections.metrics}
          onToggle={toggleSection}
        >
          <AdminMetricsAndLogSection
            key={metricsRefreshTick}
            employeesCount={employees.length}
            cacheMeta={cacheMeta}
          />
        </SettingsAccordion>
      )}

      {/* 1. Interface & Button Variations editor */}
      <SettingsAccordion
        id="interface"
        title="Интерфейс и кнопки"
        subtitle={`Стиль: ${BUTTON_STYLE_OPTIONS.find((s) => s.id === targetUiConfig.buttonStyle)?.label ?? 'Классический'} · Кнопок: ${targetUiConfig.navItems.length}${isManagingOther && managedEmployee ? ` (${managedEmployee.name})` : ''}`}
        icon={<LayoutGrid size={19} />}
        open={openSections.interface}
        onToggle={toggleSection}
      >
        <p className="kz-set-card-desc">
          {isManagingOther && managedEmployee ? (
            <>
              Редактируется оформление профиля <strong>{managedEmployee.name}</strong>.
              Изменения применятся при входе этого пользователя.
            </>
          ) : (
            <>
              Настройте вид кнопок, акцентный цвет и состав нижней панели —
              изменения сохраняются персонально для вашего профиля.
            </>
          )}
        </p>

        <div className="kz-ui-group">
          <div className="kz-ui-label">Вариация кнопок</div>
          <div className="kz-ui-style-grid">
            {BUTTON_STYLE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`kz-ui-style-card${targetUiConfig.buttonStyle === opt.id ? ' is-selected' : ''}`}
                data-btn-style-opt={opt.id}
                onClick={() => updateTargetUiConfig({ ...targetUiConfig, buttonStyle: opt.id })}
              >
                <span
                  className="kz-ui-style-preview"
                  style={{
                    borderRadius: opt.previewRadius,
                    boxShadow: opt.previewShadow,
                  }}
                >
                  Кнопка
                </span>
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="kz-ui-group">
          <div className="kz-ui-label">Размер кнопок</div>
          <div className="kz-ui-seg-row">
            {BUTTON_SIZE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`kz-ui-seg-btn${targetUiConfig.buttonSize === opt.id ? ' is-selected' : ''}`}
                onClick={() => updateTargetUiConfig({ ...targetUiConfig, buttonSize: opt.id })}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="kz-ui-group">
          <div className="kz-ui-label">Акцентный цвет</div>
          <div className="kz-ui-accent-row">
            {ACCENT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`kz-ui-accent-btn${targetUiConfig.accent === opt.id ? ' is-selected' : ''}`}
                data-accent-opt={opt.id}
                onClick={() => updateTargetUiConfig({ ...targetUiConfig, accent: opt.id })}
              >
                <span
                  className="kz-ui-accent-dot"
                  style={{ background: opt.primary }}
                  aria-hidden="true"
                />
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="kz-ui-group">
          <div className="kz-ui-label">Стиль нижней панели</div>
          <div className="kz-ui-seg-row">
            {NAV_STYLE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`kz-ui-seg-btn${targetUiConfig.navStyle === opt.id ? ' is-selected' : ''}`}
                data-nav-style-opt={opt.id}
                onClick={() => updateTargetUiConfig({ ...targetUiConfig, navStyle: opt.id })}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="kz-ui-group">
          <div className="kz-ui-label">
            <span>Кнопки нижней панели</span>
            <span className="kz-ui-label-hint">{targetUiConfig.navItems.length} из 5</span>
          </div>
          <div className="kz-ui-nav-list">
            {targetUiConfig.navItems.map((id, idx) => {
              const isPrimary = targetUiConfig.primaryNavItem === id;
              const isLocked = id === 'settings';
              return (
                <div
                  key={id}
                  className={`kz-ui-nav-row${isPrimary ? ' is-primary' : ''}`}
                >
                  <span className="kz-ui-nav-name">
                    <span>{getNavActionLabel(id)}</span>
                    {isPrimary && targetUiConfig.navStyle === 'bump' && (
                      <span className="kz-ui-nav-badge">Главная</span>
                    )}
                    {isLocked && (
                      <Lock size={13} color="#64748b" aria-hidden="true" />
                    )}
                  </span>
                  <div className="kz-ui-nav-controls">
                    <button
                      type="button"
                      className="kz-ui-mini-btn"
                      onClick={() => moveNavItem(idx, -1)}
                      disabled={idx === 0}
                      aria-label={`Сдвинуть «${getNavActionLabel(id)}» левее`}
                    >
                      <ArrowLeft size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="kz-ui-mini-btn"
                      onClick={() => moveNavItem(idx, 1)}
                      disabled={idx === targetUiConfig.navItems.length - 1}
                      aria-label={`Сдвинуть «${getNavActionLabel(id)}» правее`}
                    >
                      <ArrowRight size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={`kz-ui-mini-btn${isPrimary ? ' is-active' : ''}`}
                      onClick={() => {
                        updateTargetUiConfig({ ...targetUiConfig, primaryNavItem: id });
                        setLayoutNotice({
                          kind: 'success',
                          text: `«${getNavActionLabel(id)}» выделена главной кнопкой.`,
                        });
                      }}
                      aria-label={`Сделать «${getNavActionLabel(id)}» главной`}
                      title="Сделать главной кнопкой"
                    >
                      <Star size={14} aria-hidden="true" />
                    </button>
                    {!isLocked && (
                      <button
                        type="button"
                        className="kz-ui-mini-btn is-remove"
                        onClick={() => removeNavItem(id)}
                        aria-label={`Убрать «${getNavActionLabel(id)}»`}
                        title="Убрать кнопку"
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {inactiveNavActions.length > 0 && (
            <div className="kz-ui-add-chips">
              {inactiveNavActions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="kz-ui-add-chip"
                  disabled={targetUiConfig.navItems.length >= 5}
                  onClick={() => addNavItem(item.id)}
                >
                  <Plus size={13} aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="kz-ui-group">
          <div className="kz-ui-label">Стартовый экран после входа</div>
          <div className="kz-ui-seg-row">
            {START_SCREEN_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`kz-ui-seg-btn${targetUiConfig.startScreen === opt.id ? ' is-selected' : ''}`}
                onClick={() => updateTargetUiConfig({ ...targetUiConfig, startScreen: opt.id })}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          className="kz-set-btn is-full"
          onClick={() => {
            updateTargetUiConfig({
              ...DEFAULT_UI_CONFIG,
              navItems: [...DEFAULT_UI_CONFIG.navItems],
            });
            setLayoutNotice({
              kind: 'info',
              text: 'Оформление и кнопки сброшены к виду по умолчанию.',
            });
          }}
        >
          <RotateCcw size={15} aria-hidden="true" />
          <span>Сбросить оформление</span>
        </button>

        {layoutNotice ? (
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

      {/* 2. My Store (Admin & Manager) */}
      {isManagerOrAdmin && (
      <SettingsAccordion
        id="store"
        title={isManagingOther && managedEmployee ? `Магазин (${managedEmployee.name})` : 'Мой магазин'}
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
              const isSelected = store.id === targetStoreId;
              return (
                <button
                  key={store.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={`kz-set-store-option${
                    isSelected ? ' is-selected' : ''
                  }`}
                  onClick={() => updateTargetStoreId(store.id)}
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
      )}

      {/* 3. 1C Synchronization (Admin only) */}
      {isAdmin && (
      <SettingsAccordion
        id="sync1c"
        title="Синхронизация с 1С"
        subtitle={`${getProviderLabel(targetSync1CConfig.provider)}${isManagingOther && managedEmployee ? ` (${managedEmployee.name})` : ''}`}
        icon={<ArrowLeftRight size={19} />}
        open={openSections.sync1c}
        onToggle={toggleSection}
      >
        <Sync1CSection
          embedded
          config={targetSync1CConfig}
          onSaveConfig={updateTargetSync1C}
          onStoresUpdated={onStoresUpdated}
          onCacheRefreshed={() => {
            setCacheMeta(getCacheMeta());
            onCacheRefreshed?.();
          }}
        />
      </SettingsAccordion>
      )}

      {/* 4. Server & connection (Admin only) */}
      {isAdmin && (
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
      )}

      {/* 5. Offline cache (text-only IndexedDB) */}
      <SettingsAccordion
        id="cache"
        title="Оффлайн-кэш"
        subtitle={`${cacheMeta.catalogCount} моделей · ${cacheMeta.certificatesCount} серт. · ${cacheMeta.bonusCardsCount} карт`}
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
            <span className="kz-set-kv-key">Сертификатов</span>
            <span className="kz-set-kv-val">{cacheMeta.certificatesCount}</span>
          </div>
          <div className="kz-set-kv-row">
            <span className="kz-set-kv-key">Бонусных карт</span>
            <span className="kz-set-kv-val">{cacheMeta.bonusCardsCount}</span>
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

      <footer className="kz-set-about">
        <strong>Складариум</strong>
        <span>Авторы: Доненко Илья и Gemini</span>
      </footer>
    </div>
  );
}
