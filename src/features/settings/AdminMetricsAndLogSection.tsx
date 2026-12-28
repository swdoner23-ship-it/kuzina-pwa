import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  ClipboardList,
  Download,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { CacheMeta } from '../../api/offlineCache.ts';
import {
  AUDIT_CATEGORY_LABELS,
  AUDIT_UPDATED_EVENT,
  clearAuditLog,
  computeAdminMetrics,
  exportAuditLogCsv,
  loadAuditLog,
  type AuditEvent,
  type AuditEventCategory,
} from '../admin/auditLog.ts';

export interface AdminMetricsAndLogSectionProps {
  employeesCount: number;
  cacheMeta: CacheMeta;
  refreshToken: number;
}

type AdminTabId = 'metrics' | 'journal';
type FilterCategory = 'all' | AuditEventCategory;

const FILTER_OPTIONS: { id: FilterCategory; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'auth', label: 'Входы' },
  { id: 'scan', label: 'Сканы' },
  { id: 'catalog', label: 'Каталог' },
  { id: 'admin', label: 'Админ' },
];

function formatShortDateTime(iso: string | null): string {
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

function formatEventTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

export function AdminMetricsAndLogSection({
  employeesCount,
  cacheMeta,
  refreshToken,
}: AdminMetricsAndLogSectionProps) {
  const [activeTab, setActiveTab] = useState<AdminTabId>('metrics');
  const [events, setEvents] = useState<AuditEvent[]>(() => loadAuditLog());
  const [categoryFilter, setCategoryFilter] = useState<FilterCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const reloadEvents = useCallback(() => {
    setEvents(loadAuditLog());
  }, []);

  useEffect(() => {
    reloadEvents();
  }, [refreshToken, reloadEvents]);

  useEffect(() => {
    const onUpdated = () => reloadEvents();
    window.addEventListener(AUDIT_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(AUDIT_UPDATED_EVENT, onUpdated);
  }, [reloadEvents]);

  const metrics = useMemo(
    () =>
      computeAdminMetrics(events, employeesCount, {
        productCount: cacheMeta.catalogCount,
        updatedAt: cacheMeta.catalogUpdatedAt ?? cacheMeta.updatedAt,
      }),
    [events, employeesCount, cacheMeta.catalogCount, cacheMeta.catalogUpdatedAt, cacheMeta.updatedAt],
  );

  const maxActorTotal = useMemo(
    () => metrics.byActor.reduce((max, row) => Math.max(max, row.total), 1),
    [metrics.byActor],
  );

  const filteredEvents = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    return events.filter((evt) => {
      if (categoryFilter !== 'all' && evt.category !== categoryFilter) {
        return false;
      }
      if (!needle) return true;
      const haystack = `${evt.title} ${evt.details ?? ''} ${evt.actorName} ${evt.actorRole}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [events, categoryFilter, searchQuery]);

  const handleExportCsv = () => {
    const csv = exportAuditLogCsv(filteredEvents);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 10);
    const link = document.createElement('a');
    link.href = url;
    link.download = `skladarium-journal-${stamp}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleConfirmClear = () => {
    clearAuditLog();
    setConfirmClear(false);
    reloadEvents();
  };

  return (
    <div className="kz-audit-wrap" data-admin-metrics-section>
      <div className="kz-audit-tabs" role="tablist" aria-label="Метрики и журнал">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'metrics'}
          data-admin-tab="metrics"
          className={`kz-audit-tab${activeTab === 'metrics' ? ' is-active' : ''}`}
          onClick={() => setActiveTab('metrics')}
        >
          <BarChart3 size={15} aria-hidden="true" />
          <span>Метрики</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'journal'}
          data-admin-tab="journal"
          className={`kz-audit-tab${activeTab === 'journal' ? ' is-active' : ''}`}
          onClick={() => setActiveTab('journal')}
        >
          <ClipboardList size={15} aria-hidden="true" />
          <span>Журнал регистрации</span>
          <span className="kz-audit-tab-badge kz-tabular">{events.length}</span>
        </button>
      </div>

      {activeTab === 'metrics' ? (
        <div className="kz-admin-metrics-panel" data-admin-metrics-panel>
          <div className="kz-admin-metrics-grid">
            <div className="kz-admin-metric-card" data-metric-card="events">
              <span className="kz-admin-metric-label">События в журнале</span>
              <strong className="kz-admin-metric-val kz-tabular">{metrics.totalEvents}</strong>
              <span className="kz-admin-metric-sub kz-tabular">
                Сегодня: {metrics.todayEvents}
              </span>
            </div>

            <div className="kz-admin-metric-card" data-metric-card="auth">
              <span className="kz-admin-metric-label">Авторизации</span>
              <strong className="kz-admin-metric-val kz-tabular">{metrics.loginsOk}</strong>
              <span
                className={`kz-admin-metric-sub kz-tabular${metrics.loginsFail > 0 ? ' is-warn' : ''}`}
              >
                Ошибок PIN: {metrics.loginsFail}
              </span>
            </div>

            <div className="kz-admin-metric-card" data-metric-card="scans">
              <span className="kz-admin-metric-label">Сканирования</span>
              <strong className="kz-admin-metric-val kz-tabular">{metrics.scansTotal}</strong>
              <span className="kz-admin-metric-sub kz-tabular">
                Тов: {metrics.scansProduct} · Бон: {metrics.scansBonus} · Серт: {metrics.scansCert} · Не найд: {metrics.scansMiss}
              </span>
            </div>

            <div className="kz-admin-metric-card" data-metric-card="catalog">
              <span className="kz-admin-metric-label">Каталог и продажи</span>
              <strong className="kz-admin-metric-val kz-tabular">
                {metrics.productOpens + metrics.fittingAdds + metrics.calcOpens}
              </strong>
              <span className="kz-admin-metric-sub kz-tabular">
                Карт: {metrics.productOpens} · Примерка: {metrics.fittingAdds} · Кальк: {metrics.calcOpens}
              </span>
            </div>

            <div className="kz-admin-metric-card" data-metric-card="users">
              <span className="kz-admin-metric-label">Сотрудники и админ</span>
              <strong className="kz-admin-metric-val kz-tabular">{metrics.employeesCount}</strong>
              <span className="kz-admin-metric-sub kz-tabular">
                Активны: {metrics.activeUsersCount} · Админ-действ: {metrics.adminActions}
              </span>
            </div>

            <div className="kz-admin-metric-card" data-metric-card="cache">
              <span className="kz-admin-metric-label">Оффлайн-кэш</span>
              <strong className="kz-admin-metric-val kz-tabular">{metrics.cacheProductsCount}</strong>
              <span className="kz-admin-metric-sub">
                {formatShortDateTime(metrics.cacheUpdatedAt)}
              </span>
            </div>
          </div>

          <div className="kz-admin-actors-card">
            <div className="kz-admin-actors-title">Активность сотрудников</div>
            {metrics.byActor.length === 0 ? (
              <div className="kz-audit-empty">
                Пока нет зафиксированных действий. Выполните вход или сканирование.
              </div>
            ) : (
              <div className="kz-admin-actors-list">
                {metrics.byActor.map((actor) => {
                  const pct = Math.max(6, Math.round((actor.total / maxActorTotal) * 100));
                  return (
                    <div key={actor.actorId} className="kz-admin-actor-row">
                      <div className="kz-admin-actor-meta">
                        <span className="kz-admin-actor-name">{actor.actorName}</span>
                        {actor.actorRole && (
                          <span className="kz-admin-actor-role">{actor.actorRole}</span>
                        )}
                      </div>
                      <div className="kz-admin-actor-bar-wrap" aria-hidden="true">
                        <span
                          className="kz-admin-actor-bar-fill"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="kz-admin-actor-stats kz-tabular">
                        <strong>{actor.total}</strong>
                        <span>
                          входов: {actor.logins} · сканов: {actor.scans}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="kz-audit-journal-panel" data-admin-journal-panel>
          <div className="kz-audit-filters" role="group" aria-label="Фильтр категорий">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-audit-filter={opt.id}
                className={`kz-audit-filter-chip${categoryFilter === opt.id ? ' is-active' : ''}`}
                onClick={() => setCategoryFilter(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="kz-audit-search-wrap">
            <Search size={15} className="kz-audit-search-icon" aria-hidden="true" />
            <input
              type="search"
              className="kz-audit-search-input"
              placeholder="Поиск по действию, сотруднику, штрихкоду..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="kz-audit-search-clear"
                onClick={() => setSearchQuery('')}
                aria-label="Очистить поиск"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="kz-audit-toolbar">
            <button
              type="button"
              className="kz-set-btn kz-admin-sm-btn"
              onClick={reloadEvents}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>Обновить</span>
            </button>
            <button
              type="button"
              className="kz-set-btn kz-admin-sm-btn"
              onClick={handleExportCsv}
              disabled={filteredEvents.length === 0}
            >
              <Download size={14} aria-hidden="true" />
              <span>Экспорт CSV</span>
            </button>
            <button
              type="button"
              className="kz-set-btn is-danger kz-admin-sm-btn"
              onClick={() => setConfirmClear((v) => !v)}
              disabled={events.length === 0}
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Очистить</span>
            </button>
          </div>

          {confirmClear && (
            <div className="kz-admin-del-confirm" role="alertdialog" aria-label="Подтверждение очистки журнала">
              <span>Удалить все записи из журнала регистрации ({events.length})?</span>
              <div className="kz-admin-del-actions">
                <button
                  type="button"
                  className="kz-set-btn is-danger kz-admin-sm-btn"
                  onClick={handleConfirmClear}
                >
                  Подтвердить очистку
                </button>
                <button
                  type="button"
                  className="kz-set-btn kz-admin-sm-btn"
                  onClick={() => setConfirmClear(false)}
                >
                  Отмена
                </button>
              </div>
            </div>
          )}

          {filteredEvents.length === 0 ? (
            <div className="kz-audit-empty">
              {events.length === 0
                ? 'Журнал пуст — действия пользователей будут отображаться здесь.'
                : 'По выбранному фильтру записей не найдено.'}
            </div>
          ) : (
            <div className="kz-audit-list" data-audit-list>
              {filteredEvents.map((evt) => (
                <article
                  key={evt.id}
                  className="kz-audit-row"
                  data-audit-category={evt.category}
                  data-audit-action={evt.action}
                >
                  <span
                    className={`kz-audit-dot is-${evt.severity}`}
                    aria-hidden="true"
                  />
                  <div className="kz-audit-row-body">
                    <div className="kz-audit-row-top">
                      <span className="kz-audit-row-title">{evt.title}</span>
                      <span className="kz-audit-time kz-tabular">
                        {formatEventTime(evt.ts)}
                      </span>
                    </div>
                    <div className="kz-audit-row-meta">
                      <span className={`kz-audit-cat-pill is-${evt.category}`}>
                        {AUDIT_CATEGORY_LABELS[evt.category]}
                      </span>
                      <span className="kz-audit-actor">
                        {evt.actorName}
                        {evt.actorRole ? ` · ${evt.actorRole}` : ''}
                      </span>
                    </div>
                    {evt.details && (
                      <div className="kz-audit-details">{evt.details}</div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
