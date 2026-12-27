import { Loader2, Wifi, WifiOff } from 'lucide-react';

export type ConnectionState = 'online' | 'degraded' | 'offline';

export interface ConnectionBadgeProps {
  state: ConnectionState;
  checking?: boolean;
  userName?: string;
  onClick?: () => void;
}

const STATE_LABELS: Record<ConnectionState, string> = {
  online: 'Соединение стабильное (онлайн). Нажмите для проверки',
  degraded: 'Нестабильная связь или работа из кэша. Нажмите для проверки',
  offline: 'Нет соединения со шлюзом. Нажмите для проверки',
};

export function ConnectionBadge({
  state,
  checking = false,
  userName,
  onClick,
}: ConnectionBadgeProps) {
  const stateLabel = checking ? 'Проверяем соединение…' : STATE_LABELS[state];
  const effectiveLabel = userName ? `${userName} — ${stateLabel}` : stateLabel;

  return (
    <button
      type="button"
      className={`kz-conn-badge kz-conn-badge--${state}${
        userName ? ' kz-conn-badge--named' : ''
      }${checking ? ' kz-conn-badge--checking' : ''}`}
      onClick={onClick}
      title={effectiveLabel}
      aria-label={effectiveLabel}
      data-connection-state={state}
    >
      {checking ? (
        <Loader2 size={14} className="kz-spin kz-conn-badge__spinner" aria-hidden="true" />
      ) : (
        <span className="kz-conn-badge__dot" aria-hidden="true" />
      )}
      {userName ? (
        <span className="kz-conn-badge__name">{userName}</span>
      ) : state === 'offline' ? (
        <WifiOff size={17} strokeWidth={2.3} aria-hidden="true" />
      ) : (
        <Wifi size={17} strokeWidth={2.3} aria-hidden="true" />
      )}
    </button>
  );
}
