import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';

if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      try {
        navigator.serviceWorker.register('/sw.js').catch(() => {
          // Ignore self-signed certificate SW registration failures
        });
      } catch {
        // Ignore environments where SW registration is blocked
      }
    });
  } else {
    // In dev mode remove any stale Service Workers and caches so browser never shows a blank screen
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => {
        for (const registration of registrations) {
          registration.unregister().catch(() => undefined);
        }
      })
      .catch(() => undefined);

    if ('caches' in window) {
      caches
        .keys()
        .then((keys) => {
          for (const key of keys) {
            caches.delete(key).catch(() => undefined);
          }
        })
        .catch(() => undefined);
    }
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
