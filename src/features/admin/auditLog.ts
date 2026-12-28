export type AuditEventCategory = 'auth' | 'scan' | 'catalog' | 'admin';
export type AuditSeverity = 'info' | 'success' | 'warn' | 'error';

export type AuditEventAction =
  | 'login_ok'
  | 'login_fail'
  | 'logout'
  | 'scan_product'
  | 'scan_cert'
  | 'scan_bonus'
  | 'scan_not_found'
  | 'scan_error'
  | 'product_open'
  | 'fitting_add'
  | 'calc_open'
  | 'user_create'
  | 'user_update'
  | 'user_delete'
  | 'admin_edit_settings'
  | 'settings_reset'
  | 'cache_refresh'
  | 'cache_clear';

export interface AuditEvent {
  id: string;
  ts: string;
  category: AuditEventCategory;
  action: AuditEventAction;
  severity: AuditSeverity;
  actorId: string;
  actorName: string;
  actorRole: string;
  title: string;
  details?: string;
  storeId?: string;
}

export interface ActorActivityRow {
  actorId: string;
  actorName: string;
  actorRole: string;
  total: number;
  scans: number;
  logins: number;
  lastSeenTs: string;
}

export interface AdminMetricsSummary {
  totalEvents: number;
  todayEvents: number;
  loginsOk: number;
  loginsFail: number;
  logouts: number;
  scansTotal: number;
  scansProduct: number;
  scansCert: number;
  scansBonus: number;
  scansMiss: number;
  productOpens: number;
  fittingAdds: number;
  calcOpens: number;
  adminActions: number;
  activeUsersCount: number;
  employeesCount: number;
  cacheProductsCount: number;
  cacheUpdatedAt: string | null;
  byActor: ActorActivityRow[];
}

export const AUDIT_LOG_STORAGE_KEY = 'skladarium_audit_log_v1';
export const AUDIT_UPDATED_EVENT = 'skladarium:audit-updated';
const AUTH_SESSION_STORAGE_KEY = 'skladarium_auth_session_v1';
const MAX_AUDIT_ENTRIES = 250;

export const AUDIT_CATEGORY_LABELS: Record<AuditEventCategory, string> = {
  auth: 'Входы',
  scan: 'Сканы',
  catalog: 'Каталог',
  admin: 'Админ',
};

const SEVERITY_LABELS: Record<AuditSeverity, string> = {
  info: 'Инфо',
  success: 'Успешно',
  warn: 'Внимание',
  error: 'Ошибка',
};

function readCurrentActor(): { actorId: string; actorName: string; actorRole: string; storeId?: string } {
  if (typeof window === 'undefined') {
    return { actorId: 'system', actorName: 'Система', actorRole: '' };
  }
  try {
    const raw = window.sessionStorage.getItem(AUTH_SESSION_STORAGE_KEY);
    if (!raw) {
      return { actorId: 'system', actorName: 'Система', actorRole: '' };
    }
    const parsed = JSON.parse(raw) as {
      employeeId?: unknown;
      employeeName?: unknown;
      role?: unknown;
      storeId?: unknown;
    };
    const actorName = typeof parsed.employeeName === 'string' && parsed.employeeName.trim()
      ? parsed.employeeName.trim()
      : 'Система';
    const actorId = typeof parsed.employeeId === 'string' && parsed.employeeId.trim()
      ? parsed.employeeId.trim()
      : actorName;
    const actorRole = typeof parsed.role === 'string' ? parsed.role.trim() : '';
    const storeId = typeof parsed.storeId === 'string' && parsed.storeId.trim()
      ? parsed.storeId.trim()
      : undefined;
    return { actorId, actorName, actorRole, storeId };
  } catch {
    return { actorId: 'system', actorName: 'Система', actorRole: '' };
  }
}

function makeEventId(): string {
  return `evt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function loadAuditLog(): AuditEvent[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(AUDIT_LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const cleaned: AuditEvent[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const cand = item as Partial<AuditEvent>;
      if (
        typeof cand.id !== 'string' ||
        typeof cand.ts !== 'string' ||
        typeof cand.category !== 'string' ||
        typeof cand.action !== 'string' ||
        typeof cand.severity !== 'string' ||
        typeof cand.title !== 'string'
      ) {
        continue;
      }
      cleaned.push({
        id: cand.id,
        ts: cand.ts,
        category: cand.category as AuditEventCategory,
        action: cand.action as AuditEventAction,
        severity: cand.severity as AuditSeverity,
        actorId: typeof cand.actorId === 'string' ? cand.actorId : 'system',
        actorName: typeof cand.actorName === 'string' ? cand.actorName : 'Система',
        actorRole: typeof cand.actorRole === 'string' ? cand.actorRole : '',
        title: cand.title,
        ...(typeof cand.details === 'string' && cand.details ? { details: cand.details } : {}),
        ...(typeof cand.storeId === 'string' && cand.storeId ? { storeId: cand.storeId } : {}),
      });
    }
    return cleaned.slice(0, MAX_AUDIT_ENTRIES);
  } catch {
    return [];
  }
}

function persistAuditLog(entries: AuditEvent[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUDIT_LOG_STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_AUDIT_ENTRIES)));
  } catch {
    // Ignore storage quota or private mode errors
  }
  try {
    window.dispatchEvent(new CustomEvent(AUDIT_UPDATED_EVENT));
  } catch {
    // Ignore event dispatch failures
  }
}

export function recordAuditEvent(
  input: Omit<AuditEvent, 'id' | 'ts' | 'actorId' | 'actorName' | 'actorRole'> &
    Partial<Pick<AuditEvent, 'actorId' | 'actorName' | 'actorRole'>>,
): AuditEvent {
  const actor = readCurrentActor();
  const event: AuditEvent = {
    id: makeEventId(),
    ts: new Date().toISOString(),
    category: input.category,
    action: input.action,
    severity: input.severity,
    actorId: input.actorId?.trim() || actor.actorId,
    actorName: input.actorName?.trim() || actor.actorName,
    actorRole: input.actorRole !== undefined ? input.actorRole.trim() : actor.actorRole,
    title: input.title,
    ...(input.details ? { details: input.details } : {}),
    ...(input.storeId || actor.storeId ? { storeId: input.storeId || actor.storeId } : {}),
  };

  const current = loadAuditLog();
  persistAuditLog([event, ...current].slice(0, MAX_AUDIT_ENTRIES));
  return event;
}

export function clearAuditLog(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(AUDIT_LOG_STORAGE_KEY);
  } catch {
    // Ignore storage failures
  }
  try {
    window.dispatchEvent(new CustomEvent(AUDIT_UPDATED_EVENT));
  } catch {
    // Ignore event dispatch failures
  }
}

function isSameLocalDay(iso: string, ref: Date): boolean {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === ref.getFullYear() &&
    d.getMonth() === ref.getMonth() &&
    d.getDate() === ref.getDate()
  );
}

export function computeAdminMetrics(
  events: AuditEvent[],
  employeesCount: number,
  cacheMeta: { productCount: number; updatedAt: string | null },
): AdminMetricsSummary {
  const now = new Date();
  let todayEvents = 0;
  let loginsOk = 0;
  let loginsFail = 0;
  let logouts = 0;
  let scansProduct = 0;
  let scansCert = 0;
  let scansBonus = 0;
  let scansMiss = 0;
  let productOpens = 0;
  let fittingAdds = 0;
  let calcOpens = 0;
  let adminActions = 0;

  const actorMap = new Map<string, ActorActivityRow>();

  for (const evt of events) {
    if (isSameLocalDay(evt.ts, now)) {
      todayEvents += 1;
    }

    switch (evt.action) {
      case 'login_ok':
        loginsOk += 1;
        break;
      case 'login_fail':
        loginsFail += 1;
        break;
      case 'logout':
        logouts += 1;
        break;
      case 'scan_product':
        scansProduct += 1;
        break;
      case 'scan_cert':
        scansCert += 1;
        break;
      case 'scan_bonus':
        scansBonus += 1;
        break;
      case 'scan_not_found':
      case 'scan_error':
        scansMiss += 1;
        break;
      case 'product_open':
        productOpens += 1;
        break;
      case 'fitting_add':
        fittingAdds += 1;
        break;
      case 'calc_open':
        calcOpens += 1;
        break;
      case 'user_create':
      case 'user_update':
      case 'user_delete':
      case 'admin_edit_settings':
      case 'settings_reset':
      case 'cache_refresh':
      case 'cache_clear':
        adminActions += 1;
        break;
    }

    const key = evt.actorId || evt.actorName || 'system';
    const existing = actorMap.get(key);
    const isScan = evt.category === 'scan';
    const isLogin = evt.action === 'login_ok';
    if (!existing) {
      actorMap.set(key, {
        actorId: key,
        actorName: evt.actorName || 'Система',
        actorRole: evt.actorRole || '',
        total: 1,
        scans: isScan ? 1 : 0,
        logins: isLogin ? 1 : 0,
        lastSeenTs: evt.ts,
      });
    } else {
      existing.total += 1;
      if (isScan) existing.scans += 1;
      if (isLogin) existing.logins += 1;
      if (evt.ts > existing.lastSeenTs) {
        existing.lastSeenTs = evt.ts;
        if (evt.actorName) existing.actorName = evt.actorName;
        if (evt.actorRole) existing.actorRole = evt.actorRole;
      }
    }
  }

  const byActor = Array.from(actorMap.values()).sort(
    (a, b) => b.total - a.total || b.lastSeenTs.localeCompare(a.lastSeenTs),
  );

  return {
    totalEvents: events.length,
    todayEvents,
    loginsOk,
    logouts,
    loginsFail,
    scansTotal: scansProduct + scansCert + scansBonus + scansMiss,
    scansProduct,
    scansCert,
    scansBonus,
    scansMiss,
    productOpens,
    fittingAdds,
    calcOpens,
    adminActions,
    activeUsersCount: byActor.length,
    employeesCount,
    cacheProductsCount: cacheMeta.productCount,
    cacheUpdatedAt: cacheMeta.updatedAt,
    byActor,
  };
}

function escapeCsvCell(value: string): string {
  const safe = value.replace(/\r?\n/g, ' ');
  if (/[;"\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function formatCsvDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

export function exportAuditLogCsv(events: AuditEvent[]): string {
  const header = 'Дата и время;Категория;Событие;Статус;Сотрудник;Роль;Описание;Детали';
  const rows = events.map((evt) =>
    [
      formatCsvDate(evt.ts),
      AUDIT_CATEGORY_LABELS[evt.category] ?? evt.category,
      evt.action,
      SEVERITY_LABELS[evt.severity] ?? evt.severity,
      evt.actorName,
      evt.actorRole,
      evt.title,
      evt.details ?? '',
    ]
      .map(escapeCsvCell)
      .join(';'),
  );
  return `\uFEFF${[header, ...rows].join('\r\n')}`;
}
