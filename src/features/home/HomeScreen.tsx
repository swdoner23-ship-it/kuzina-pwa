import {
  Award,
  Calculator,
  ChevronRight,
  Database,
  Gift,
  History,
  Package,
  RefreshCw,
  ScanBarcode,
  Search,
  Settings,
  ShoppingBag,
  Store,
} from 'lucide-react';
import type { CacheMeta } from '../../api/offlineCache.ts';
import type { StoreOut } from '../../api/types.ts';
import {
  ConnectionBadge,
  type ConnectionState,
} from '../../components/ConnectionBadge.tsx';
import type { HistoryItem, ScanMode } from '../scanner/smartLookup.ts';
import {
  HOME_ITEMS,
  type HomeItemId,
  type HomeLayoutConfig,
} from './homeWidgetsConfig.ts';

export interface HomeScreenProps {
  connectionState: ConnectionState;
  checkingConnection: boolean;
  onCheckConnection: () => void;
  hasBanner?: boolean;
  homeLayout: HomeLayoutConfig;
  currentStore?: StoreOut;
  cacheMeta: CacheMeta;
  syncProviderLabel?: string;
  recentHistory: HistoryItem[];
  onOpenScanner: () => void;
  onOpenScannerWithMode: (mode: ScanMode, query?: string) => void;
  onOpenCatalog: () => void;
  onOpenSearch: () => void;
  onOpenCalculator: () => void;
  onOpenSettings: () => void;
  onRefreshCache: () => void;
  refreshingCache: boolean;
}

const CONNECTION_TEXT: Record<ConnectionState, string> = {
  online: 'Онлайн — шлюз доступен',
  degraded: 'Нестабильно — часть данных из кэша',
  offline: 'Нет связи со шлюзом',
};

function formatShortTime(iso: string | null): string {
  if (!iso) return 'не обновлялся';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'не обновлялся';
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function renderItemIcon(id: HomeItemId, size: number) {
  switch (id) {
    case 'scanner':
      return <ScanBarcode size={size} strokeWidth={2} />;
    case 'catalog':
      return <ShoppingBag size={size} strokeWidth={2} />;
    case 'settings':
      return <Settings size={size} strokeWidth={2} />;
    case 'certificate':
      return <Gift size={size} strokeWidth={2} />;
    case 'bonus':
      return <Award size={size} strokeWidth={2} />;
    case 'calculator':
      return <Calculator size={size} strokeWidth={2} />;
    case 'storeCard':
      return <Store size={size} strokeWidth={2} />;
    case 'recentHistory':
      return <History size={size} strokeWidth={2} />;
    case 'cacheStatus':
      return <Database size={size} strokeWidth={2} />;
  }
}

export function HomeScreen({
  connectionState,
  checkingConnection,
  onCheckConnection,
  hasBanner = false,
  homeLayout,
  currentStore,
  cacheMeta,
  syncProviderLabel,
  recentHistory,
  onOpenScanner,
  onOpenScannerWithMode,
  onOpenCatalog,
  onOpenSearch,
  onOpenCalculator,
  onOpenSettings,
  onRefreshCache,
  refreshingCache,
}: HomeScreenProps) {
  const enabledSet = new Set<HomeItemId>(homeLayout.enabledItems);
  const primaryId = homeLayout.primaryItem;

  const isButtonItem = (id: HomeItemId) =>
    id === 'scanner' ||
    id === 'catalog' ||
    id === 'settings' ||
    id === 'certificate' ||
    id === 'bonus' ||
    id === 'calculator';

  const getActionForItem = (id: HomeItemId): (() => void) => {
    switch (id) {
      case 'scanner':
        return onOpenScanner;
      case 'catalog':
        return onOpenCatalog;
      case 'settings':
        return onOpenSettings;
      case 'certificate':
        return () => onOpenScannerWithMode('certificate');
      case 'bonus':
        return () => onOpenScannerWithMode('bonus');
      case 'calculator':
        return onOpenCalculator;
      case 'storeCard':
        return onOpenSettings;
      case 'recentHistory':
        return onOpenScanner;
      case 'cacheStatus':
        return onOpenSettings;
    }
  };

  const getLabel = (id: HomeItemId) =>
    HOME_ITEMS.find((item) => item.id === id)?.label ?? id;

  const getSub = (id: HomeItemId) =>
    HOME_ITEMS.find((item) => item.id === id)?.shortDesc ?? '';

  const remainingCoreButtons = (
    ['scanner', 'bonus', 'catalog', 'settings'] as HomeItemId[]
  ).filter((id) => enabledSet.has(id) && id !== primaryId);
  const remainingQuickTiles = (
    ['certificate', 'calculator'] as HomeItemId[]
  ).filter((id) => enabledSet.has(id) && id !== primaryId);
  const remainingWidgets = (
    ['storeCard', 'recentHistory', 'cacheStatus'] as HomeItemId[]
  ).filter((id) => enabledSet.has(id) && id !== primaryId);

  const hasExtras = remainingQuickTiles.length > 0 || remainingWidgets.length > 0;

  const renderWidgetCard = (id: HomeItemId, isPrimary: boolean) => {
    const primaryCls = isPrimary ? ' kz-home-card--primary' : '';

    if (id === 'storeCard') {
      return (
        <button
          key={id}
          type="button"
          className={`kz-home-card kz-home-card--action${primaryCls}`}
          onClick={onOpenSettings}
        >
          <span className="kz-home-card__icon" aria-hidden="true">
            <Store size={20} />
          </span>
          <span className="kz-home-card__body">
            <span className="kz-home-card__title">
              {currentStore?.name ?? 'Мой магазин не выбран'}
            </span>
            {currentStore?.address && (
              <span className="kz-home-card__meta">{currentStore.address}</span>
            )}
            {currentStore?.working_hours && (
              <span className="kz-home-card__meta">
                Часы работы: {currentStore.working_hours}
              </span>
            )}
          </span>
          <ChevronRight
            size={18}
            className="kz-home-card__chevron"
            aria-hidden="true"
          />
        </button>
      );
    }

    if (id === 'recentHistory') {
      return (
        <div key={id} className={`kz-home-card${primaryCls}`}>
          <div className="kz-home-card__head">
            <History size={18} className="kz-home-card__head-icon" aria-hidden="true" />
            <h2 className="kz-home-card__heading">Последние проверки</h2>
          </div>
          {recentHistory.length === 0 ? (
            <p className="kz-home-card__empty">Пока нет проверок</p>
          ) : (
            <div className="kz-home-history-list">
              {recentHistory.slice(0, 4).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="kz-home-history-item"
                  onClick={() =>
                    onOpenScannerWithMode(
                      item.kind === 'certificate'
                        ? 'certificate'
                        : item.kind === 'bonus'
                          ? 'bonus'
                          : 'auto',
                      item.rawQuery,
                    )
                  }
                >
                  <span
                    className={`kz-home-history-icon kz-home-history-icon--${item.kind}`}
                    aria-hidden="true"
                  >
                    {item.kind === 'certificate' ? (
                      <Gift size={16} />
                    ) : item.kind === 'bonus' ? (
                      <Award size={16} />
                    ) : (
                      <Package size={16} />
                    )}
                  </span>
                  <span className="kz-home-history-text">
                    <span className="kz-home-history-title">{item.title}</span>
                    <span className="kz-home-history-sub">{item.subtitle}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      );
    }

    return (
      <div key={id} className={`kz-home-card${primaryCls}`}>
        <div className="kz-home-card__head">
          <Database size={18} className="kz-home-card__head-icon" aria-hidden="true" />
          <h2 className="kz-home-card__heading">Связь и оффлайн-кэш</h2>
        </div>
        <div className="kz-home-cache-row">
          <span
            className={`kz-conn-text-pill kz-conn-text-pill--${connectionState}`}
          >
            <span className="kz-conn-text-pill__dot" aria-hidden="true" />
            {CONNECTION_TEXT[connectionState]}
          </span>
        </div>
        {syncProviderLabel && (
          <div className="kz-home-card__meta">
            Канал 1С: <strong>{syncProviderLabel}</strong>
          </div>
        )}
        <div className="kz-home-cache-stats">
          <div className="kz-home-cache-stat">
            <span className="kz-home-cache-stat__val kz-tabular">
              {cacheMeta.catalogCount}
            </span>
            <span className="kz-home-cache-stat__label">Моделей</span>
          </div>
          <div className="kz-home-cache-stat">
            <span className="kz-home-cache-stat__val kz-tabular">
              {cacheMeta.storesCount}
            </span>
            <span className="kz-home-cache-stat__label">Магазинов</span>
          </div>
        </div>
        <div className="kz-home-cache-footer">
          <span className="kz-home-card__meta">
            Обновлён: {formatShortTime(cacheMeta.updatedAt)}
          </span>
          <button
            type="button"
            className="kz-home-refresh-btn"
            onClick={onRefreshCache}
            disabled={refreshingCache}
          >
            <RefreshCw
              size={14}
              className={refreshingCache ? 'kz-spin' : undefined}
              aria-hidden="true"
            />
            <span>{refreshingCache ? 'Обновляем…' : 'Обновить'}</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      className={`kz-home${hasBanner ? ' kz-home--with-banner' : ''}${
        hasExtras ? ' kz-home--extended' : ''
      }`}
    >
      <header className="kz-home-header">
        <div
          className="kz-home-brand"
          role="heading"
          aria-level={1}
          aria-label="Urbera"
        >
          <img
            src="/urbera-logo.png"
            alt="Urbera"
            className="kz-brand-logo kz-brand-logo--home"
          />
        </div>
        <div className="kz-home-actions-right">
          <button
            type="button"
            className="kz-header-search-btn"
            onClick={onOpenSearch}
            aria-label="Открыть поиск товаров"
            title="Поиск товаров (Ctrl+K)"
          >
            <Search size={19} strokeWidth={2.1} aria-hidden="true" />
          </button>
          <ConnectionBadge
            state={connectionState}
            checking={checkingConnection}
            onClick={onCheckConnection}
          />
        </div>
      </header>

      <main className="kz-home-main" aria-label="Главное меню">
        <div className="kz-home-buttons">
          {/* Primary item is ALWAYS rendered first at the very top */}
          {isButtonItem(primaryId) ? (
            <button
              type="button"
              className="kz-big-btn kz-big-btn--primary"
              data-home-item={primaryId}
              data-primary="true"
              onClick={getActionForItem(primaryId)}
            >
              <span className="kz-big-btn__icon" aria-hidden="true">
                {renderItemIcon(primaryId, 26)}
              </span>
              <span className="kz-big-btn__label">{getLabel(primaryId)}</span>
            </button>
          ) : (
            renderWidgetCard(primaryId, true)
          )}

          {/* Remaining active core buttons */}
          {remainingCoreButtons.map((id) => (
            <button
              key={id}
              type="button"
              className="kz-big-btn kz-big-btn--surface"
              data-home-item={id}
              onClick={getActionForItem(id)}
            >
              <span className="kz-big-btn__icon" aria-hidden="true">
                {renderItemIcon(id, 26)}
              </span>
              <span className="kz-big-btn__label">{getLabel(id)}</span>
            </button>
          ))}
        </div>

        {hasExtras && (
          <section className="kz-home-extras" aria-label="Дополнительный функционал">
            {remainingQuickTiles.length > 0 && (
              <div className="kz-home-quick-grid">
                {remainingQuickTiles.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className="kz-home-tile"
                    data-home-item={id}
                    onClick={getActionForItem(id)}
                  >
                    <span className="kz-home-tile__icon" aria-hidden="true">
                      {renderItemIcon(id, 22)}
                    </span>
                    <span className="kz-home-tile__title">{getLabel(id)}</span>
                    <span className="kz-home-tile__sub">{getSub(id)}</span>
                  </button>
                ))}
              </div>
            )}

            {remainingWidgets.map((id) => renderWidgetCard(id, false))}
          </section>
        )}
      </main>
    </div>
  );
}
