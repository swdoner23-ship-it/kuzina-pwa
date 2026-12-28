import { getApiBaseUrl } from '../../api/config.ts';
import { recordAuditEvent } from '../admin/auditLog.ts';
import { resetUserPersonalSettings, saveUserStoreId } from './userSettings.ts';

export type AuthMode = 'api' | 'local';
export type UserRoleKey = 'admin' | 'manager' | 'seller';

export const ROLE_LABELS: Record<UserRoleKey, string> = {
  admin: 'Администратор',
  manager: 'Старший продавец',
  seller: 'Продавец-консультант',
};

export interface AuthSession {
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  roleKey: UserRoleKey;
  role: string;
  storeId: string;
  storeName: string;
  authMode: AuthMode;
  token?: string;
  loggedInAt: string;
}

export interface EmployeeRecord {
  id: string;
  name: string;
  code: string;
  roleKey: UserRoleKey;
  role: string;
  storeId: string;
  pin: string;
  isSystemAdmin?: boolean;
}

export const AUTH_SESSION_KEY = 'skladarium_auth_session_v1';
export const EMPLOYEES_STORAGE_KEY = 'skladarium_employees_v1';

export const DEFAULT_ADMIN_EMPLOYEE: EmployeeRecord = {
  id: 'emp-admin',
  name: 'Админ',
  code: 'ADMIN',
  roleKey: 'admin',
  role: 'Администратор',
  storeId: 'store-nsk-mega',
  pin: '0000',
  isSystemAdmin: true,
};

export const DEFAULT_EMPLOYEES: EmployeeRecord[] = [
  DEFAULT_ADMIN_EMPLOYEE,
  {
    id: 'emp-101',
    name: 'Иванова Анна',
    code: 'S-101',
    roleKey: 'seller',
    role: 'Продавец-консультант',
    storeId: 'store-nsk-mega',
    pin: '1234',
  },
  {
    id: 'emp-102',
    name: 'Петров Дмитрий',
    code: 'S-102',
    roleKey: 'manager',
    role: 'Старший продавец',
    storeId: 'store-nsk-aura',
    pin: '2345',
  },
  {
    id: 'emp-103',
    name: 'Сидорова Елена',
    code: 'S-103',
    roleKey: 'manager',
    role: 'Администратор зала',
    storeId: 'store-nsk-gallery',
    pin: '3456',
  },
  {
    id: 'emp-104',
    name: 'Козлов Максим',
    code: 'S-104',
    roleKey: 'seller',
    role: 'Продавец-консультант',
    storeId: 'store-nsk-mega',
    pin: '4567',
  },
];

// Kept for convenience where initial snapshot is needed
export const EMPLOYEES: EmployeeRecord[] = DEFAULT_EMPLOYEES;

function isValidRoleKey(value: unknown): value is UserRoleKey {
  return value === 'admin' || value === 'manager' || value === 'seller';
}

function inferRoleKey(roleText?: string): UserRoleKey {
  const lower = (roleText ?? '').toLowerCase();
  if (lower.includes('админ') && !lower.includes('зала')) return 'admin';
  if (lower.includes('старш') || lower.includes('зала')) return 'manager';
  return 'seller';
}

export function isAdminSession(session?: AuthSession | null): boolean {
  return session?.roleKey === 'admin';
}

export function loadEmployees(): EmployeeRecord[] {
  try {
    const raw = window.localStorage.getItem(EMPLOYEES_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_EMPLOYEES.map((e) => ({ ...e }));
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return DEFAULT_EMPLOYEES.map((e) => ({ ...e }));
    }

    const cleaned: EmployeeRecord[] = [];
    const seenIds = new Set<string>();
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const cand = item as Partial<EmployeeRecord>;
      const id = typeof cand.id === 'string' ? cand.id.trim() : '';
      const name = typeof cand.name === 'string' ? cand.name.trim() : '';
      if (!id || !name || seenIds.has(id)) continue;
      seenIds.add(id);

      const isSysAdmin = id === DEFAULT_ADMIN_EMPLOYEE.id || Boolean(cand.isSystemAdmin);
      const roleKey: UserRoleKey = isSysAdmin
        ? 'admin'
        : isValidRoleKey(cand.roleKey)
          ? cand.roleKey
          : inferRoleKey(cand.role);
      const pin =
        typeof cand.pin === 'string' && /^\d{4}$/.test(cand.pin)
          ? cand.pin
          : isSysAdmin
            ? '0000'
            : '1234';

      cleaned.push({
        id,
        name,
        code: typeof cand.code === 'string' && cand.code.trim() ? cand.code.trim() : id.toUpperCase(),
        roleKey,
        role: typeof cand.role === 'string' && cand.role.trim() ? cand.role.trim() : ROLE_LABELS[roleKey],
        storeId: typeof cand.storeId === 'string' ? cand.storeId : DEFAULT_ADMIN_EMPLOYEE.storeId,
        pin,
        ...(isSysAdmin ? { isSystemAdmin: true } : {}),
      });
    }

    // Guarantee system admin (PIN 0000 by default) is always present
    if (!cleaned.some((e) => e.id === DEFAULT_ADMIN_EMPLOYEE.id)) {
      cleaned.unshift({ ...DEFAULT_ADMIN_EMPLOYEE });
    }
    return cleaned;
  } catch {
    return DEFAULT_EMPLOYEES.map((e) => ({ ...e }));
  }
}

export function saveEmployees(list: EmployeeRecord[]): EmployeeRecord[] {
  const withAdmin = list.some((e) => e.id === DEFAULT_ADMIN_EMPLOYEE.id)
    ? list
    : [{ ...DEFAULT_ADMIN_EMPLOYEE }, ...list];
  try {
    window.localStorage.setItem(EMPLOYEES_STORAGE_KEY, JSON.stringify(withAdmin));
  } catch {
    // Ignore storage quota or private mode errors
  }
  return withAdmin;
}

export function getEmployeeById(id: string): EmployeeRecord | undefined {
  return loadEmployees().find((e) => e.id === id);
}

export function createEmployee(input: {
  name: string;
  code?: string;
  roleKey: UserRoleKey;
  role?: string;
  storeId: string;
  pin: string;
}):
  | { ok: true; employee: EmployeeRecord; employees: EmployeeRecord[] }
  | { ok: false; error: string } {
  const name = input.name.trim();
  const pin = input.pin.trim();
  if (!name) {
    return { ok: false, error: 'Укажите имя сотрудника' };
  }
  if (!/^\d{4}$/.test(pin)) {
    return { ok: false, error: 'PIN-код должен состоять ровно из 4 цифр' };
  }

  const current = loadEmployees();
  const numericSuffix = Math.floor(100 + Math.random() * 899);
  const id = `emp-${Date.now().toString(36)}-${numericSuffix}`;
  const code = input.code?.trim() || `U-${numericSuffix}`;
  const role = input.role?.trim() || ROLE_LABELS[input.roleKey];

  const employee: EmployeeRecord = {
    id,
    name,
    code,
    roleKey: input.roleKey,
    role,
    storeId: input.storeId || DEFAULT_ADMIN_EMPLOYEE.storeId,
    pin,
  };

  const next = saveEmployees([...current, employee]);
  saveUserStoreId(employee.id, employee.storeId);
  recordAuditEvent({
    category: 'admin',
    action: 'user_create',
    severity: 'success',
    title: 'Создан пользователь',
    details: `${employee.name} (${employee.role})`,
    storeId: employee.storeId,
  });
  return { ok: true, employee, employees: next };
}

export function updateEmployee(
  id: string,
  patch: Partial<Pick<EmployeeRecord, 'name' | 'code' | 'roleKey' | 'role' | 'storeId' | 'pin'>>,
):
  | { ok: true; employee: EmployeeRecord; employees: EmployeeRecord[] }
  | { ok: false; error: string } {
  const current = loadEmployees();
  const idx = current.findIndex((e) => e.id === id);
  if (idx < 0) {
    return { ok: false, error: 'Пользователь не найден' };
  }

  const existing = current[idx];
  const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;
  if (!nextName) {
    return { ok: false, error: 'Имя не может быть пустым' };
  }
  const nextPin = patch.pin !== undefined ? patch.pin.trim() : existing.pin;
  if (!/^\d{4}$/.test(nextPin)) {
    return { ok: false, error: 'PIN-код должен состоять ровно из 4 цифр' };
  }

  const nextRoleKey: UserRoleKey = existing.isSystemAdmin
    ? 'admin'
    : patch.roleKey && isValidRoleKey(patch.roleKey)
      ? patch.roleKey
      : existing.roleKey;

  const nextRole =
    patch.role !== undefined && patch.role.trim()
      ? patch.role.trim()
      : patch.roleKey && patch.roleKey !== existing.roleKey
        ? ROLE_LABELS[nextRoleKey]
        : existing.role;

  const nextStoreId = patch.storeId !== undefined ? patch.storeId : existing.storeId;

  const updated: EmployeeRecord = {
    ...existing,
    name: nextName,
    code: patch.code !== undefined && patch.code.trim() ? patch.code.trim() : existing.code,
    roleKey: nextRoleKey,
    role: nextRole,
    storeId: nextStoreId,
    pin: nextPin,
  };

  const next = [...current];
  next[idx] = updated;
  const saved = saveEmployees(next);
  if (patch.storeId !== undefined) {
    saveUserStoreId(id, nextStoreId);
  }
  recordAuditEvent({
    category: 'admin',
    action: 'user_update',
    severity: 'info',
    title: 'Обновлён пользователь',
    details: `${updated.name} (${updated.role})`,
    storeId: updated.storeId,
  });
  return { ok: true, employee: updated, employees: saved };
}

export function deleteEmployee(
  id: string,
  activeEmployeeId?: string | null,
): { ok: true; employees: EmployeeRecord[] } | { ok: false; error: string } {
  const current = loadEmployees();
  const target = current.find((e) => e.id === id);
  if (!target) {
    return { ok: false, error: 'Пользователь не найден' };
  }
  if (target.isSystemAdmin) {
    return { ok: false, error: 'Системного администратора нельзя удалить' };
  }
  if (activeEmployeeId && id === activeEmployeeId) {
    return { ok: false, error: 'Нельзя удалить текущего авторизованного пользователя' };
  }

  const next = saveEmployees(current.filter((e) => e.id !== id));
  resetUserPersonalSettings(id);
  recordAuditEvent({
    category: 'admin',
    action: 'user_delete',
    severity: 'warn',
    title: 'Удалён пользователь',
    details: `${target.name} (${target.role})`,
    storeId: target.storeId,
  });
  return { ok: true, employees: next };
}

export function loadAuthSession(): AuthSession | null {
  try {
    const raw = window.sessionStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (
      typeof parsed.employeeName !== 'string' ||
      !parsed.employeeName.trim() ||
      typeof parsed.storeId !== 'string' ||
      (parsed.authMode !== 'api' && parsed.authMode !== 'local') ||
      typeof parsed.loggedInAt !== 'string'
    ) {
      return null;
    }
    const dir = loadEmployees();
    const matched = dir.find(
      (e) =>
        e.id === parsed.employeeId ||
        e.code === parsed.employeeCode ||
        e.name === parsed.employeeName,
    );
    const resolvedId =
      typeof parsed.employeeId === 'string' && parsed.employeeId.trim()
        ? parsed.employeeId.trim()
        : matched?.id ?? parsed.employeeCode ?? parsed.employeeName.trim();
    const resolvedRoleKey: UserRoleKey = isValidRoleKey(parsed.roleKey)
      ? parsed.roleKey
      : matched?.roleKey ?? inferRoleKey(parsed.role);

    return {
      employeeId: resolvedId,
      employeeName: parsed.employeeName.trim(),
      employeeCode: typeof parsed.employeeCode === 'string' ? parsed.employeeCode : '',
      roleKey: resolvedRoleKey,
      role:
        typeof parsed.role === 'string' && parsed.role
          ? parsed.role
          : matched?.role ?? ROLE_LABELS[resolvedRoleKey],
      storeId: parsed.storeId,
      storeName: typeof parsed.storeName === 'string' ? parsed.storeName : '',
      authMode: parsed.authMode,
      token: typeof parsed.token === 'string' ? parsed.token : undefined,
      loggedInAt: parsed.loggedInAt,
    };
  } catch {
    return null;
  }
}

export function getActiveUserKey(): string | null {
  return loadAuthSession()?.employeeId ?? null;
}

export function saveAuthSession(session: AuthSession): void {
  try {
    window.sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export function clearAuthSession(): void {
  try {
    window.sessionStorage.removeItem(AUTH_SESSION_KEY);
  } catch {
    // Ignore storage failures
  }
}

interface ApiLoginResponse {
  access_token?: string;
  token?: string;
  employee_name?: string;
  employee_code?: string;
  role?: string;
  store_id?: string;
  store_name?: string;
}

export async function authenticateSeller(params: {
  employee: EmployeeRecord;
  pin: string;
  storeId: string;
  storeName: string;
}): Promise<{ ok: true; session: AuthSession } | { ok: false; error: string }> {
  const { employee, pin, storeId, storeName } = params;
  if (!/^\d{4}$/.test(pin)) {
    return { ok: false, error: 'Введите 4-значный PIN' };
  }

  // Try real backend auth endpoint first (API-ready for future /api/v1/auth/login)
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 3500);
  try {
    const response = await fetch(`${getApiBaseUrl()}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        store_id: storeId,
        employee: employee.code,
        pin,
      }),
      signal: controller.signal,
    });

    if (response.ok) {
      const data = (await response.json().catch(() => ({}))) as ApiLoginResponse;
      const session: AuthSession = {
        employeeId: employee.id,
        employeeName: data.employee_name?.trim() || employee.name,
        employeeCode: data.employee_code?.trim() || employee.code,
        roleKey: employee.roleKey,
        role: data.role?.trim() || employee.role,
        storeId: data.store_id || storeId,
        storeName: data.store_name || storeName,
        authMode: 'api',
        token: data.access_token ?? data.token,
        loggedInAt: new Date().toISOString(),
      };
      recordAuditEvent({
        category: 'auth',
        action: 'login_ok',
        severity: 'success',
        actorId: session.employeeId,
        actorName: session.employeeName,
        actorRole: session.role,
        title: 'Вход в систему',
        details: `Сотрудник ${session.employeeName} (${session.role}) · сервер`,
        storeId: session.storeId,
      });
      return { ok: true, session };
    }

    if (response.status === 401 || response.status === 403) {
      recordAuditEvent({
        category: 'auth',
        action: 'login_fail',
        severity: 'warn',
        actorId: employee.id,
        actorName: employee.name,
        actorRole: employee.role,
        title: 'Неверный PIN-код',
        details: `Неудачная попытка входа (${employee.name})`,
        storeId,
      });
      return { ok: false, error: 'Неверный PIN-код' };
    }
  } catch {
    // Offline or endpoint unavailable -> local shift PIN check
  } finally {
    window.clearTimeout(timeoutId);
  }

  // Local verification strictly enforces user's PIN code
  if (pin !== employee.pin) {
    recordAuditEvent({
      category: 'auth',
      action: 'login_fail',
      severity: 'warn',
      actorId: employee.id,
      actorName: employee.name,
      actorRole: employee.role,
      title: 'Неверный PIN-код',
      details: `Неудачная попытка входа (${employee.name})`,
      storeId,
    });
    return { ok: false, error: 'Неверный PIN-код' };
  }

  const session: AuthSession = {
    employeeId: employee.id,
    employeeName: employee.name,
    employeeCode: employee.code,
    roleKey: employee.roleKey,
    role: employee.role,
    storeId,
    storeName,
    authMode: 'local',
    loggedInAt: new Date().toISOString(),
  };
  recordAuditEvent({
    category: 'auth',
    action: 'login_ok',
    severity: 'success',
    actorId: session.employeeId,
    actorName: session.employeeName,
    actorRole: session.role,
    title: 'Вход в систему',
    details: `Сотрудник ${session.employeeName} (${session.role}) · локально`,
    storeId: session.storeId,
  });
  return { ok: true, session };
}
