import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Boxes, Delete, Loader2 } from 'lucide-react';
import type { StoreOut } from '../../api/types.ts';
import {
  ConnectionBadge,
  type ConnectionState,
} from '../../components/ConnectionBadge.tsx';
import {
  authenticateSeller,
  loadEmployees,
  type AuthSession,
  type EmployeeRecord,
} from './authStore.ts';
import './auth.css';

export interface LoginScreenProps {
  employees?: EmployeeRecord[];
  stores: StoreOut[];
  connectionState: ConnectionState;
  checkingConnection: boolean;
  onCheckConnection: () => void;
  onLogin: (session: AuthSession) => void;
}

const KEYPAD_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const PIN_LENGTH = 4;

export function LoginScreen({
  employees: employeesProp,
  stores,
  connectionState,
  checkingConnection,
  onCheckConnection,
  onLogin,
}: LoginScreenProps) {
  const employees =
    employeesProp && employeesProp.length > 0 ? employeesProp : loadEmployees();
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(
    () => employees[0].id,
  );
  const [pin, setPin] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const selectedEmployee =
    employees.find((emp) => emp.id === selectedEmployeeId) ?? employees[0];

  useEffect(() => {
    if (!employees.some((emp) => emp.id === selectedEmployeeId)) {
      setSelectedEmployeeId(employees[0].id);
      setPin('');
      setError(null);
    }
  }, [employees, selectedEmployeeId]);

  const canSubmit = pin.length === PIN_LENGTH && !submitting;

  const handleSubmit = useCallback(async () => {
    if (pin.length !== PIN_LENGTH || submitting) return;
    const boundStore =
      stores.find((s) => s.id === selectedEmployee.storeId) ?? stores[0];
    const resolvedStoreId = stores.some((s) => s.id === selectedEmployee.storeId)
      ? selectedEmployee.storeId
      : boundStore?.id ?? selectedEmployee.storeId;

    setError(null);
    setSubmitting(true);
    try {
      const result = await authenticateSeller({
        employee: selectedEmployee,
        pin,
        storeId: resolvedStoreId,
        storeName: boundStore?.name ?? '',
      });
      if (!result.ok) {
        setError(result.error);
        setPin('');
        return;
      }
      onLogin(result.session);
    } finally {
      setSubmitting(false);
    }
  }, [pin, submitting, stores, selectedEmployee, onLogin]);

  const appendDigit = useCallback((digit: string) => {
    setError(null);
    setPin((prev) => (prev.length >= PIN_LENGTH ? prev : prev + digit));
  }, []);

  const backspacePin = useCallback(() => {
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  }, []);

  const clearPin = useCallback(() => {
    setError(null);
    setPin('');
  }, []);

  // Physical keyboard support for desktop testing (ignored when select is focused)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'select') return;
      if (/^[0-9]$/.test(event.key)) {
        event.preventDefault();
        appendDigit(event.key);
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        backspacePin();
      } else if (event.key === 'Enter' && canSubmit) {
        event.preventDefault();
        void handleSubmit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appendDigit, backspacePin, canSubmit, handleSubmit]);

  return (
    <div className="kz-auth-screen">
      <header className="kz-auth-header">
        <span className="kz-brand-mark kz-brand-mark--auth">
          <span className="kz-brand-mark__icon" aria-hidden="true">
            <Boxes size={19} strokeWidth={2.2} />
          </span>
          <span className="kz-brand-mark__text">Складариум</span>
        </span>
        <ConnectionBadge
          state={connectionState}
          checking={checkingConnection}
          onClick={onCheckConnection}
        />
      </header>

      <main className="kz-auth-main">
        <section className="kz-auth-card" aria-labelledby="kz-auth-title">
          <h1 id="kz-auth-title" className="kz-auth-title">
            Вход
          </h1>

          <select
            id="kz-auth-employee"
            className="kz-auth-select"
            aria-label="Сотрудник"
            value={selectedEmployee.id}
            onChange={(e) => {
              setSelectedEmployeeId(e.target.value);
              setPin('');
              setError(null);
              e.currentTarget.blur();
            }}
          >
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name}
              </option>
            ))}
          </select>

          {/* Pure non-interactive display so tapping never opens phone keyboard */}
          <div
            className="kz-auth-pin-row"
            tabIndex={-1}
            aria-hidden="true"
          >
            {[0, 1, 2, 3].map((idx) => {
              const isFilled = idx < pin.length;
              const isActive = idx === pin.length;
              return (
                <div
                  key={idx}
                  className={`kz-auth-pin-slot${isFilled ? ' is-filled' : ''}${
                    isActive ? ' is-active' : ''
                  }`}
                >
                  {isFilled ? <span className="kz-auth-pin-dot" /> : null}
                </div>
              );
            })}
          </div>

          <div className="kz-auth-keypad" role="group" aria-label="Ввод PIN-кода">
            {KEYPAD_DIGITS.map((d) => (
              <button
                key={d}
                type="button"
                className="kz-auth-key"
                data-pin-key={d}
                onClick={() => appendDigit(d)}
                disabled={submitting}
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              className="kz-auth-key kz-auth-key--muted"
              onClick={clearPin}
              disabled={submitting || pin.length === 0}
            >
              Сброс
            </button>
            <button
              type="button"
              className="kz-auth-key"
              data-pin-key="0"
              onClick={() => appendDigit('0')}
              disabled={submitting}
            >
              0
            </button>
            <button
              type="button"
              className="kz-auth-key kz-auth-key--muted"
              onClick={backspacePin}
              aria-label="Удалить последнюю цифру"
              disabled={submitting || pin.length === 0}
            >
              <Delete size={20} strokeWidth={2} />
            </button>
          </div>

          {error && (
            <div className="kz-auth-error" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            className="kz-auth-submit"
            disabled={!canSubmit}
            onClick={() => void handleSubmit()}
          >
            {submitting ? (
              <Loader2 size={20} className="kz-spin" aria-hidden="true" />
            ) : (
              <span>Войти</span>
            )}
          </button>
        </section>
      </main>
    </div>
  );
}
