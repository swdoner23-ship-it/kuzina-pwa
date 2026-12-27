import { Loader2, Wifi, WifiOff } from 'lucide-react';

export type ConnectionState = 'online' | 'degraded' | 'offline';

export interface ConnectionBadgeProps {
  state: ConnectionState;
  checking?: boolean;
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
  onClick,
}: ConnectionBadgeProps) {
  const effectiveLabel = checking ? 'Проверяем соединение…' : STATE_LABELS[state];

  return (
    <button
      type="button"
      className={`kz-conn-badge kz-conn-badge--${state}${
        checking ? ' kz-conn-badge--checking' : ''
      }`}
      onClick={onClick}
      title={effectiveLabel}
      aria-label={effectiveLabel}
      data-connection-state={state}
    >
      <span className="kz-conn-badge__dot" aria-hidden="true" />
      {checking ? (
        <Loader2 size={17} className="kz-spin" aria-hidden="true" />
      ) : state === 'offline' ? (
        <WifiOff size={17} strokeWidth={2.3} aria-hidden="true" />
      ) : (
        <Wifi size={17} strokeWidth={2.3} aria-hidden="true" />
      )}
    </button>
  );
}
