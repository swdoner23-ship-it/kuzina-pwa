import { type ChangeEvent, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Globe,
  Layers,
  RefreshCw,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import { DEFAULT_GATEWAY_URL } from '../../api/config.ts';
import {
  buildWebhookSnippet,
  clearSync1CLog,
  getProviderLabel,
  getRuntimeSecret,
  getSync1CLog,
  import1CJsonFile,
  run1CSync,
  saveRuntimeSecret,
  type Sync1CConfig,
  type Sync1CLogEntry,
  type Sync1CProvider,
  type WebServerAuthType,
  type WebServerProtocol,
} from '../../api/sync1c.ts';
import type { StoreOut } from '../../api/types.ts';

export interface Sync1CSectionProps {
  config: Sync1CConfig;
  onSaveConfig: (next: Sync1CConfig) => void;
  onStoresUpdated?: (stores: StoreOut[]) => void;
  onCacheRefreshed?: () => void;
  embedded?: boolean;
}

const PROVIDER_OPTIONS: Array<{
  id: Sync1CProvider;
  title: string;
  desc: string;
  badge?: string;
}> = [
  {
    id: 'gateway_webhook',
    title: 'Шлюз Webhook 1С (Дельта)',
    badge: 'Лучший выбор',
    desc: '1С УТ 11.5 пушит только изменения на шлюз (POST /webhooks/1c/sync), приложение быстро читает готовый кэш без нагрузки на 1С.',
  },
  {
    id: 'web_server',
    title: 'Веб-сервер 1С',
    desc: 'Прямое подключение к HTTP-сервису, OData или REST-серверу 1С.',
  },
  {
    id: 'yandex_disk',
    title: 'Яндекс.Диск',
    desc: 'Обмен через JSON-файлы выгрузки из 1С по публичной ссылке или OAuth-папке.',
  },
];

const INTERVAL_OPTIONS: Array<{
  value: Sync1CConfig['autoIntervalMin'];
  label: string;
}> = [
  { value: 0, label: 'Вручную' },
  { value: 1, label: '1 мин' },
  { value: 5, label: '5 мин' },
  { value: 15, label: '15 мин' },
  { value: 30, label: '30 мин' },
];

function formatLogTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(d);
}

export function Sync1CSection({
  config,
  onSaveConfig,
  onStoresUpdated,
  onCacheRefreshed,
  embedded = false,
}: Sync1CSectionProps) {
  const [draft, setDraft] = useState<Sync1CConfig>(config);
  const [runtimeSecret, setRuntimeSecret] = useState<string>(() =>
    getRuntimeSecret(),
  );
  const [syncing, setSyncing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [schemaOpen, setSchemaOpen] = useState(false);
  const [notice, setNotice] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [logs, setLogs] = useState<Sync1CLogEntry[]>(() => getSync1CLog());

  const updateDraft = (patch: Partial<Sync1CConfig>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  const handleSave = () => {
    saveRuntimeSecret(runtimeSecret);
    onSaveConfig(draft);
    setNotice({
      kind: 'success',
      text: `Настройки сохранены. Активный канал: ${getProviderLabel(draft.provider)}.`,
    });
  };

  const handleCopySnippet = async () => {
    const snippet = buildWebhookSnippet(DEFAULT_GATEWAY_URL, draft);
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      setNotice({
        kind: 'info',
        text: 'JSON-настройки для регламентного задания 1С скопированы.',
      });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setNotice({
        kind: 'info',
        text: `Эндпоинты: ${DEFAULT_GATEWAY_URL}${draft.gatewaySyncEndpoint}`,
      });
    }
  };

  const handleRunSync = async () => {
    setSyncing(true);
    setNotice(null);
    saveRuntimeSecret(runtimeSecret);
    onSaveConfig(draft);
    try {
      const result = await run1CSync(draft, runtimeSecret);
      setLogs(getSync1CLog());
      if (result.storesUpdated) {
        onStoresUpdated?.(result.storesUpdated);
      }
      if (result.ok) {
        onCacheRefreshed?.();
      }
      setNotice({
        kind: result.ok ? 'success' : 'error',
        text: result.message,
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleImportJson = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setSyncing(true);
    setNotice(null);
    try {
      const result = await import1CJsonFile(file);
      setLogs(getSync1CLog());
      if (result.storesUpdated) {
        onStoresUpdated?.(result.storesUpdated);
      }
      if (result.ok) {
        onCacheRefreshed?.();
      }
      setNotice({
        kind: result.ok ? 'success' : 'error',
        text: result.message,
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleClearLog = () => {
    clearSync1CLog();
    setLogs([]);
  };

  const content = (
    <>
      <p className="kz-set-card-desc">
        Выберите канал обмена остатками, ценами и каталогом с 1С. Пароли и
        токены никогда не сохраняются в коде или постоянном хранилище.
      </p>

      {/* Provider cards */}
      <div
        className="kz-set-sync-providers"
        role="radiogroup"
        aria-label="Способ синхронизации с 1С"
      >
        {PROVIDER_OPTIONS.map((opt) => {
          const isSelected = draft.provider === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              className={`kz-set-sync-option${isSelected ? ' is-selected' : ''}`}
              onClick={() => {
                updateDraft({ provider: opt.id });
                setNotice(null);
              }}
            >
              <span className="kz-set-sync-opt-icon" aria-hidden="true">
                {opt.id === 'gateway_webhook' ? (
                  <Zap size={17} />
                ) : opt.id === 'web_server' ? (
                  <Globe size={17} />
                ) : (
                  <Cloud size={17} />
                )}
              </span>
              <span className="kz-set-sync-opt-body">
                <span className="kz-set-sync-opt-head">
                  <span className="kz-set-sync-opt-title">{opt.title}</span>
                  {opt.badge && (
                    <span className="kz-set-best-badge">{opt.badge}</span>
                  )}
                </span>
                <span className="kz-set-store-meta">{opt.desc}</span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Provider-specific panel */}
      {draft.provider === 'gateway_webhook' && (
        <div className="kz-set-sync-panel">
          <div className="kz-set-info-box">
            <strong>Почему это лучший вариант:</strong>
            <span>
              Мгновенные остатки · Дельта-батчи без нагрузки на 1С · Ночная
              полная сверка · Работает оффлайн-кэш
            </span>
            <span>
              Инкрементальный:{' '}
              <span className="kz-set-mono">POST {draft.gatewaySyncEndpoint}</span>
            </span>
            <span>
              Полная сверка:{' '}
              <span className="kz-set-mono">
                POST {draft.gatewayReconcileEndpoint}
              </span>
            </span>
          </div>
          <button
            type="button"
            className="kz-set-btn is-full"
            onClick={() => void handleCopySnippet()}
          >
            {copied ? (
              <Check size={16} aria-hidden="true" />
            ) : (
              <Copy size={16} aria-hidden="true" />
            )}
            <span>
              {copied ? 'Скопировано!' : 'Скопировать настройки для 1С'}
            </span>
          </button>
        </div>
      )}

      {draft.provider === 'web_server' && (
        <div className="kz-set-sync-panel">
          <div className="kz-set-field">
            <label htmlFor="kz-sync-ws-url" className="kz-set-label">
              URL веб-сервера / HTTP-сервиса 1С
            </label>
            <input
              id="kz-sync-ws-url"
              type="url"
              className="kz-set-input"
              value={draft.webServerUrl}
              onChange={(e) => updateDraft({ webServerUrl: e.target.value })}
              placeholder="https://1c.company.local/ut11/hs/skladarium"
            />
          </div>

          <div className="kz-set-field">
            <span className="kz-set-label">Протокол</span>
            <div className="kz-set-chip-row">
              {(
                [
                  ['1c_http', 'HTTP-сервис 1С'],
                  ['odata', 'OData'],
                  ['gateway_rest', 'REST API'],
                ] as Array<[WebServerProtocol, string]>
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`kz-set-mini-chip${
                    draft.webServerProtocol === value ? ' is-active' : ''
                  }`}
                  onClick={() => updateDraft({ webServerProtocol: value })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="kz-set-field">
            <span className="kz-set-label">Авторизация</span>
            <div className="kz-set-chip-row">
              {(
                [
                  ['none', 'Без авторизации'],
                  ['bearer', 'Bearer-токен'],
                  ['basic', 'Basic'],
                ] as Array<[WebServerAuthType, string]>
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`kz-set-mini-chip${
                    draft.webServerAuth === value ? ' is-active' : ''
                  }`}
                  onClick={() => updateDraft({ webServerAuth: value })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {draft.webServerAuth === 'basic' && (
            <div className="kz-set-field">
              <label htmlFor="kz-sync-ws-login" className="kz-set-label">
                Логин
              </label>
              <input
                id="kz-sync-ws-login"
                type="text"
                className="kz-set-input"
                value={draft.webServerLogin}
                onChange={(e) =>
                  updateDraft({ webServerLogin: e.target.value })
                }
                placeholder="exchange_user"
                autoComplete="off"
              />
            </div>
          )}

          {draft.webServerAuth !== 'none' && (
            <div className="kz-set-field">
              <label htmlFor="kz-sync-ws-secret" className="kz-set-label">
                {draft.webServerAuth === 'bearer' ? 'Bearer-токен' : 'Пароль'}
              </label>
              <input
                id="kz-sync-ws-secret"
                type="password"
                className="kz-set-input"
                value={runtimeSecret}
                onChange={(e) => setRuntimeSecret(e.target.value)}
                placeholder="Временный ключ для текущей сессии"
                autoComplete="off"
              />
              <span className="kz-set-store-meta">
                Хранится только до закрытия вкладки, не попадает в код.
              </span>
            </div>
          )}
        </div>
      )}

      {draft.provider === 'yandex_disk' && (
        <div className="kz-set-sync-panel">
          <div className="kz-set-mode-toggle" role="group" aria-label="Режим Яндекс.Диска">
            <button
              type="button"
              className={`kz-set-mode-btn${
                draft.yandexMode === 'public_link' ? ' is-active' : ''
              }`}
              onClick={() => updateDraft({ yandexMode: 'public_link' })}
            >
              Публичная ссылка
            </button>
            <button
              type="button"
              className={`kz-set-mode-btn${
                draft.yandexMode === 'oauth_folder' ? ' is-active' : ''
              }`}
              onClick={() => updateDraft({ yandexMode: 'oauth_folder' })}
            >
              Папка (OAuth)
            </button>
          </div>

          {draft.yandexMode === 'public_link' ? (
            <div className="kz-set-field">
              <label htmlFor="kz-sync-yd-url" className="kz-set-label">
                Публичная ссылка на файл выгрузки
              </label>
              <input
                id="kz-sync-yd-url"
                type="url"
                className="kz-set-input"
                value={draft.yandexPublicUrl}
                onChange={(e) =>
                  updateDraft({ yandexPublicUrl: e.target.value })
                }
                placeholder="https://disk.yandex.ru/d/..."
              />
            </div>
          ) : (
            <>
              <div className="kz-set-field">
                <label htmlFor="kz-sync-yd-folder" className="kz-set-label">
                  Папка обмена на Яндекс.Диске
                </label>
                <input
                  id="kz-sync-yd-folder"
                  type="text"
                  className="kz-set-input"
                  value={draft.yandexFolderPath}
                  onChange={(e) =>
                    updateDraft({ yandexFolderPath: e.target.value })
                  }
                  placeholder="/Skladarium/1C_Exchange"
                />
              </div>
              <div className="kz-set-field">
                <label htmlFor="kz-sync-yd-file" className="kz-set-label">
                  Имя файла выгрузки
                </label>
                <input
                  id="kz-sync-yd-file"
                  type="text"
                  className="kz-set-input"
                  value={draft.yandexFileName}
                  onChange={(e) =>
                    updateDraft({ yandexFileName: e.target.value })
                  }
                  placeholder="catalog.json"
                />
              </div>
              <div className="kz-set-field">
                <label htmlFor="kz-sync-yd-token" className="kz-set-label">
                  Временный OAuth-токен Яндекс.Диска
                </label>
                <input
                  id="kz-sync-yd-token"
                  type="password"
                  className="kz-set-input"
                  value={runtimeSecret}
                  onChange={(e) => setRuntimeSecret(e.target.value)}
                  placeholder="y0_..."
                  autoComplete="off"
                />
                <span className="kz-set-store-meta">
                  Хранится только до закрытия вкладки, не попадает в код.
                </span>
              </div>
            </>
          )}

          <label className="kz-set-btn is-full kz-set-file-btn">
            <Upload size={16} aria-hidden="true" />
            <span>Загрузить JSON-выгрузку вручную</span>
            <input
              type="file"
              accept=".json,application/json"
              className="kz-set-file-input"
              onChange={(e) => void handleImportJson(e)}
              disabled={syncing}
            />
          </label>
        </div>
      )}

      {/* Sync data model & process overview */}
      <div className="kz-set-schema-box">
        <button
          type="button"
          className="kz-set-schema-toggle"
          onClick={() => setSchemaOpen((prev) => !prev)}
          aria-expanded={schemaOpen}
        >
          <span className="kz-set-schema-title">
            <Layers size={15} strokeWidth={2} aria-hidden="true" />
            <span>Состав данных и схема обмена с 1С</span>
          </span>
          {schemaOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {schemaOpen && (
          <div className="kz-set-schema-body">
            <div className="kz-set-schema-flow">
              1С УТ 11.5 → Webhook дельта (batch_id) → Шлюз PostgreSQL → Складариум PWA
            </div>
            <ul className="kz-set-schema-list">
              <li><strong>Магазины</strong> (<code>stores</code>): код, название, адрес, телефон, график</li>
              <li><strong>Товары</strong> (<code>products</code>): артикул, бренд, пол, сезон, цвет, материал</li>
              <li><strong>Остатки</strong> (<code>stock</code>): склад, размер, ШК коробки, свободно и резерв</li>
              <li><strong>Цены</strong> (<code>prices</code>): актуальная и старая цена со скидкой</li>
              <li><strong>Фото</strong> (<code>images</code>): Base64 с дедупликацией по <code>SHA-256</code></li>
            </ul>
            <p className="kz-set-store-meta" style={{ margin: 0 }}>
              Бонусы и подарочные сертификаты <strong>не кэшируются</strong> —
              проверяются строго онлайн для защиты от двойного списания.
            </p>
          </div>
        )}
      </div>

      {/* Auto-sync interval */}
      <div className="kz-set-field">
        <span className="kz-set-label">Автосинхронизация</span>
        <div className="kz-set-chip-row">
          {INTERVAL_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`kz-set-mini-chip${
                draft.autoIntervalMin === opt.value ? ' is-active' : ''
              }`}
              onClick={() => updateDraft({ autoIntervalMin: opt.value })}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Actions */}
      <div className="kz-set-btn-row">
        <button
          type="button"
          className="kz-set-btn"
          onClick={handleSave}
          disabled={syncing}
        >
          Сохранить параметры
        </button>
        <button
          type="button"
          className="kz-set-btn is-primary"
          onClick={() => void handleRunSync()}
          disabled={syncing}
        >
          <RefreshCw
            size={16}
            className={syncing ? 'kz-set-spin' : undefined}
            aria-hidden="true"
          />
          <span>{syncing ? 'Обмен с 1С…' : 'Синхронизировать с 1С'}</span>
        </button>
      </div>

      {notice && (
        <div className={`kz-set-status is-${notice.kind}`} role="status">
          {notice.kind === 'success' ? (
            <CheckCircle2 size={16} aria-hidden="true" />
          ) : (
            <AlertCircle size={16} aria-hidden="true" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Sync log */}
      {logs.length > 0 && (
        <div className="kz-set-sync-log">
          <div className="kz-set-sync-log-head">
            <span className="kz-set-label">Журнал обменов</span>
            <button
              type="button"
              className="kz-set-link-btn"
              onClick={handleClearLog}
            >
              <Trash2 size={13} aria-hidden="true" />
              <span>Очистить</span>
            </button>
          </div>
          {logs.slice(0, 3).map((entry) => (
            <div
              key={entry.id}
              className={`kz-set-log-item is-${entry.status}`}
            >
              <div className="kz-set-log-top">
                <span className="kz-set-log-provider">
                  {getProviderLabel(entry.provider)}
                </span>
                <span className="kz-set-log-meta">
                  {formatLogTime(entry.timestamp)} · {entry.durationMs} мс
                </span>
              </div>
              <div className="kz-set-log-msg">{entry.message}</div>
            </div>
          ))}
        </div>
      )}
    </>
  );

  if (embedded) {
    return <div className="kz-set-embedded-body">{content}</div>;
  }

  return (
    <section className="kz-set-card" aria-labelledby="kz-set-sync-heading">
      <div className="kz-set-card-head">
        <span className="kz-set-card-icon" aria-hidden="true">
          <ArrowLeftRight size={19} />
        </span>
        <div>
          <h2 id="kz-set-sync-heading" className="kz-set-card-title">
            Синхронизация с 1С
          </h2>
        </div>
      </div>
      {content}
    </section>
  );
}
