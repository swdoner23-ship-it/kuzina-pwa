import { getApiBaseUrl } from '../../api/config.ts';

export type AuthMode = 'api' | 'local';

export interface AuthSession {
  employeeId: string;
  employeeName: string;
  employeeCode: string;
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
  role: string;
  storeId: string;
}

export const AUTH_SESSION_KEY = 'urbera_auth_session_v1';

// Each employee is bound directly to their store
export const EMPLOYEES: EmployeeRecord[] = [
  {
    id: 'emp-101',
    name: 'Иванова Анна',
    code: 'S-101',
    role: 'Продавец-консультант',
    storeId: 'store-nsk-mega',
  },
  {
    id: 'emp-102',
    name: 'Петров Дмитрий',
    code: 'S-102',
    role: 'Старший продавец',
    storeId: 'store-nsk-aura',
  },
  {
    id: 'emp-103',
    name: 'Сидорова Елена',
    code: 'S-103',
    role: 'Администратор зала',
    storeId: 'store-nsk-gallery',
  },
  {
    id: 'emp-104',
    name: 'Козлов Максим',
    code: 'S-104',
    role: 'Продавец-консультант',
    storeId: 'store-nsk-mega',
  },
];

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
    const fallbackId =
      EMPLOYEES.find((e) => e.code === parsed.employeeCode || e.name === parsed.employeeName)?.id ??
      (typeof parsed.employeeCode === 'string' && parsed.employeeCode ? parsed.employeeCode : parsed.employeeName.trim());
    return {
      employeeId:
        typeof parsed.employeeId === 'string' && parsed.employeeId.trim()
          ? parsed.employeeId.trim()
          : fallbackId,
      employeeName: parsed.employeeName.trim(),
      employeeCode: typeof parsed.employeeCode === 'string' ? parsed.employeeCode : '',
      role: typeof parsed.role === 'string' && parsed.role ? parsed.role : 'Продавец-консультант',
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

export function getEmployeeById(id: string): EmployeeRecord | undefined {
  return EMPLOYEES.find((e) => e.id === id);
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
      return {
        ok: true,
        session: {
          employeeId: employee.id,
          employeeName: data.employee_name?.trim() || employee.name,
          employeeCode: data.employee_code?.trim() || employee.code,
          role: data.role?.trim() || employee.role,
          storeId: data.store_id || storeId,
          storeName: data.store_name || storeName,
          authMode: 'api',
          token: data.access_token ?? data.token,
          loggedInAt: new Date().toISOString(),
        },
      };
    }

    if (response.status === 401 || response.status === 403) {
      return { ok: false, error: 'Неверный PIN-код' };
    }
  } catch {
    // Offline or endpoint unavailable -> local shift fallback
  } finally {
    window.clearTimeout(timeoutId);
  }

  return {
    ok: true,
    session: {
      employeeId: employee.id,
      employeeName: employee.name,
      employeeCode: employee.code,
      role: employee.role,
      storeId,
      storeName,
      authMode: 'local',
      loggedInAt: new Date().toISOString(),
    },
  };
}
