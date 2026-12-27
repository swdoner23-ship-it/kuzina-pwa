import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type { StoreOut } from '../../api/types.ts';
import {
  ROLE_LABELS,
  createEmployee,
  deleteEmployee,
  updateEmployee,
  type EmployeeRecord,
  type UserRoleKey,
} from '../auth/authStore.ts';

export interface AdminUsersSectionProps {
  employees: EmployeeRecord[];
  stores: StoreOut[];
  activeAdminId: string;
  managingUserId: string;
  onSelectManageUser: (userId: string) => void;
  onEmployeesChanged: (next: EmployeeRecord[]) => void;
}

const ROLE_OPTIONS: Array<{ id: UserRoleKey; label: string }> = [
  { id: 'seller', label: ROLE_LABELS.seller },
  { id: 'manager', label: ROLE_LABELS.manager },
  { id: 'admin', label: ROLE_LABELS.admin },
];

export function AdminUsersSection({
  employees,
  stores,
  activeAdminId,
  managingUserId,
  onSelectManageUser,
  onEmployeesChanged,
}: AdminUsersSectionProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<UserRoleKey>('seller');
  const [newStoreId, setNewStoreId] = useState<string>(
    stores[0]?.id ?? 'store-nsk-mega',
  );
  const [newPin, setNewPin] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<UserRoleKey>('seller');
  const [editStoreId, setEditStoreId] = useState('');
  const [editPin, setEditPin] = useState('');

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [revealedPins, setRevealedPins] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const getStoreName = (storeId: string) =>
    stores.find((s) => s.id === storeId)?.name ?? storeId;

  const handleCreate = () => {
    const res = createEmployee({
      name: newName,
      roleKey: newRole,
      storeId: newStoreId || stores[0]?.id || 'store-nsk-mega',
      pin: newPin,
    });
    if (!res.ok) {
      setNotice({ kind: 'error', text: res.error });
      return;
    }
    onEmployeesChanged(res.employees);
    setNewName('');
    setNewRole('seller');
    setNewPin('');
    setShowCreate(false);
    setNotice({
      kind: 'success',
      text: `Пользователь «${res.employee.name}» создан (PIN: ${res.employee.pin}).`,
    });
  };

  const startEdit = (emp: EmployeeRecord) => {
    setConfirmDeleteId(null);
    setEditingId(emp.id);
    setEditName(emp.name);
    setEditRole(emp.roleKey);
    setEditStoreId(emp.storeId);
    setEditPin(emp.pin);
    setNotice(null);
  };

  const handleSaveEdit = (id: string) => {
    const res = updateEmployee(id, {
      name: editName,
      roleKey: editRole,
      storeId: editStoreId,
      pin: editPin,
    });
    if (!res.ok) {
      setNotice({ kind: 'error', text: res.error });
      return;
    }
    onEmployeesChanged(res.employees);
    setEditingId(null);
    setNotice({
      kind: 'success',
      text: `Данные «${res.employee.name}» сохранены.`,
    });
  };

  const handleConfirmDelete = (emp: EmployeeRecord) => {
    const res = deleteEmployee(emp.id, activeAdminId);
    if (!res.ok) {
      setNotice({ kind: 'error', text: res.error });
      return;
    }
    setConfirmDeleteId(null);
    if (managingUserId === emp.id) {
      onSelectManageUser(activeAdminId);
    }
    onEmployeesChanged(res.employees);
    setNotice({
      kind: 'success',
      text: `Пользователь «${emp.name}» удалён.`,
    });
  };

  return (
    <div className="kz-admin-wrap">
      <p className="kz-set-card-desc">
        Создавайте и удаляйте сотрудников, меняйте роли, магазины и PIN-коды.
        Нажмите «Настройки» у любого пользователя, чтобы редактировать его
        интерфейс и параметры.
      </p>

      <div className="kz-admin-users-list">
        {employees.map((emp) => {
          const isEditing = editingId === emp.id;
          const isConfirmingDelete = confirmDeleteId === emp.id;
          const isManaged = managingUserId === emp.id;
          const pinVisible = Boolean(revealedPins[emp.id]);
          const canDelete = !emp.isSystemAdmin && emp.id !== activeAdminId;

          return (
            <div
              key={emp.id}
              className={`kz-admin-user-card${isManaged ? ' is-managed' : ''}`}
              data-user-card-id={emp.id}
            >
              {isEditing ? (
                <div className="kz-admin-form">
                  <div className="kz-admin-form-title">
                    <span>Редактирование: {emp.name}</span>
                    <button
                      type="button"
                      className="kz-ui-mini-btn"
                      onClick={() => setEditingId(null)}
                      aria-label="Отменить редактирование"
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </div>

                  <label className="kz-admin-field">
                    <span>Имя сотрудника</span>
                    <input
                      type="text"
                      className="kz-set-input"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="Фамилия Имя"
                    />
                  </label>

                  <label className="kz-admin-field">
                    <span>Роль</span>
                    <select
                      className="kz-set-input"
                      value={editRole}
                      disabled={emp.isSystemAdmin}
                      onChange={(e) => setEditRole(e.target.value as UserRoleKey)}
                    >
                      {ROLE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="kz-admin-field">
                    <span>Магазин</span>
                    <select
                      className="kz-set-input"
                      value={editStoreId}
                      onChange={(e) => setEditStoreId(e.target.value)}
                    >
                      {stores.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="kz-admin-field">
                    <span>PIN-код (4 цифры)</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      className="kz-set-input"
                      value={editPin}
                      onChange={(e) =>
                        setEditPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                      }
                      placeholder="0000"
                    />
                  </label>

                  <div className="kz-set-btn-row">
                    <button
                      type="button"
                      className="kz-set-btn is-primary"
                      onClick={() => handleSaveEdit(emp.id)}
                    >
                      Сохранить
                    </button>
                    <button
                      type="button"
                      className="kz-set-btn"
                      onClick={() => setEditingId(null)}
                    >
                      Отмена
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="kz-admin-user-top">
                    <div className="kz-admin-user-copy">
                      <div className="kz-admin-user-name-row">
                        <span className="kz-admin-user-name">{emp.name}</span>
                        <span className={`kz-admin-role-badge is-${emp.roleKey}`}>
                          {ROLE_LABELS[emp.roleKey]}
                        </span>
                        {emp.isSystemAdmin && (
                          <Lock size={13} color="#64748b" aria-hidden="true" />
                        )}
                      </div>
                      <div className="kz-admin-user-meta">
                        {getStoreName(emp.storeId)} · {emp.code} · PIN:{' '}
                        <strong>{pinVisible ? emp.pin : '••••'}</strong>
                        <button
                          type="button"
                          className="kz-admin-pin-eye"
                          onClick={() =>
                            setRevealedPins((prev) => ({
                              ...prev,
                              [emp.id]: !prev[emp.id],
                            }))
                          }
                          aria-label={pinVisible ? 'Скрыть PIN' : 'Показать PIN'}
                        >
                          {pinVisible ? (
                            <EyeOff size={13} aria-hidden="true" />
                          ) : (
                            <Eye size={13} aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  {isConfirmingDelete ? (
                    <div className="kz-admin-del-confirm">
                      <span>Удалить «{emp.name}» и его настройки?</span>
                      <div className="kz-admin-del-actions">
                        <button
                          type="button"
                          className="kz-set-btn is-danger kz-admin-sm-btn"
                          data-confirm-delete-id={emp.id}
                          onClick={() => handleConfirmDelete(emp)}
                        >
                          Да, удалить
                        </button>
                        <button
                          type="button"
                          className="kz-set-btn kz-admin-sm-btn"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Отмена
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="kz-admin-user-actions">
                      <button
                        type="button"
                        className={`kz-set-btn kz-admin-sm-btn${
                          isManaged ? ' is-primary' : ''
                        }`}
                        data-manage-user-id={emp.id}
                        onClick={() => onSelectManageUser(emp.id)}
                      >
                        <SlidersHorizontal size={14} aria-hidden="true" />
                        <span>{isManaged ? 'Выбран' : 'Настройки'}</span>
                      </button>

                      <button
                        type="button"
                        className="kz-set-btn kz-admin-sm-btn"
                        data-edit-user-id={emp.id}
                        onClick={() => startEdit(emp)}
                      >
                        <Pencil size={14} aria-hidden="true" />
                        <span>Изменить</span>
                      </button>

                      {canDelete && (
                        <button
                          type="button"
                          className="kz-set-btn is-danger kz-admin-sm-btn"
                          data-delete-user-id={emp.id}
                          onClick={() => {
                            setEditingId(null);
                            setConfirmDeleteId(emp.id);
                          }}
                          aria-label={`Удалить ${emp.name}`}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>

      {showCreate ? (
        <div className="kz-admin-create-box">
          <div className="kz-admin-form-title">
            <span>
              <UserPlus size={15} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              Новый пользователь
            </span>
            <button
              type="button"
              className="kz-ui-mini-btn"
              onClick={() => setShowCreate(false)}
              aria-label="Закрыть форму"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>

          <label className="kz-admin-field">
            <span>Имя сотрудника</span>
            <input
              type="text"
              className="kz-set-input"
              data-new-user-name
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Например, Смирнов Олег"
            />
          </label>

          <label className="kz-admin-field">
            <span>Роль</span>
            <select
              className="kz-set-input"
              data-new-user-role
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as UserRoleKey)}
            >
              {ROLE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="kz-admin-field">
            <span>Магазин</span>
            <select
              className="kz-set-input"
              data-new-user-store
              value={newStoreId}
              onChange={(e) => setNewStoreId(e.target.value)}
            >
              {stores.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name}
                </option>
              ))}
            </select>
          </label>

          <label className="kz-admin-field">
            <span>PIN-код (4 цифры)</span>
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              className="kz-set-input"
              data-new-user-pin
              value={newPin}
              onChange={(e) =>
                setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))
              }
              placeholder="Например, 7777"
            />
          </label>

          <div className="kz-set-btn-row">
            <button
              type="button"
              className="kz-set-btn is-primary"
              data-create-user-submit
              onClick={handleCreate}
            >
              Создать
            </button>
            <button
              type="button"
              className="kz-set-btn"
              onClick={() => setShowCreate(false)}
            >
              Отмена
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="kz-set-btn is-primary is-full"
          data-open-create-user
          onClick={() => {
            setEditingId(null);
            setConfirmDeleteId(null);
            setNotice(null);
            setNewStoreId(stores[0]?.id ?? 'store-nsk-mega');
            setShowCreate(true);
          }}
        >
          <Plus size={16} aria-hidden="true" />
          <span>Создать пользователя</span>
        </button>
      )}

      {notice ? (
        <div
          className={`kz-set-status is-${notice.kind === 'error' ? 'warn' : 'success'}`}
          role="status"
        >
          {notice.kind === 'success' ? (
            <CheckCircle2 size={16} aria-hidden="true" />
          ) : (
            <AlertCircle size={16} aria-hidden="true" />
          )}
          <span>{notice.text}</span>
        </div>
      ) : null}
    </div>
  );
}
