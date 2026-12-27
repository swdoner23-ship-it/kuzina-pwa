import { useEffect, useRef, useState } from 'react';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';

export interface OfflineBannerProps {
  isOffline: boolean;
  onRetry: () => void;
  retrying?: boolean;
  topOffsetForHome?: boolean;
}

export function OfflineBanner({
  isOffline,
  onRetry,
  retrying = false,
  topOffsetForHome = false,
}: OfflineBannerProps) {
  const prevOfflineRef = useRef<boolean>(isOffline);
  const [showRestoredToast, setShowRestoredToast] = useState(false);

  useEffect(() => {
    const wasOffline = prevOfflineRef.current;
    prevOfflineRef.current = isOffline;

    if (wasOffline && !isOffline) {
      setShowRestoredToast(true);
      const timerId = window.setTimeout(() => {
        setShowRestoredToast(false);
      }, 3000);
      return () => window.clearTimeout(timerId);
    }

    if (isOffline) {
      setShowRestoredToast(false);
    }
  }, [isOffline]);

  return (
    <>
      {isOffline && (
        <div
          className={`kz-offline-banner${topOffsetForHome ? ' kz-offline-banner--home' : ''}`}
          role="status"
          aria-live="polite"
        >
          <div className="kz-offline-banner__content">
            <WifiOff size={16} strokeWidth={2.2} className="kz-offline-banner__icon" aria-hidden="true" />
            <span className="kz-offline-banner__text">
              Нет связи со шлюзом — работаем из кэша
            </span>
          </div>
          <button
            type="button"
            className="kz-offline-banner__retry"
            onClick={onRetry}
            disabled={retrying}
          >
            <RefreshCw
              size={14}
              strokeWidth={2.3}
              className={retrying ? 'kz-spin' : undefined}
              aria-hidden="true"
            />
            <span>{retrying ? 'Проверяем' : 'Повторить'}</span>
          </button>
        </div>
      )}

      {showRestoredToast && (
        <div className="kz-toast" role="status" aria-live="polite">
          <Wifi size={16} strokeWidth={2.3} aria-hidden="true" />
          <span>Связь восстановлена</span>
        </div>
      )}
    </>
  );
}
