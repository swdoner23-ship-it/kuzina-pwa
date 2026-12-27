import { Home, ScanBarcode, Search, Settings, ShoppingBag } from 'lucide-react';

export type AppScreen = 'home' | 'scanner' | 'bonus' | 'catalog' | 'settings';

export interface BottomNavProps {
  activeScreen: AppScreen;
  onNavigate: (screen: AppScreen) => void;
  onOpenSearch: () => void;
}

export function BottomNav({
  activeScreen,
  onNavigate,
  onOpenSearch,
}: BottomNavProps) {
  return (
    <nav className="kz-nav" aria-label="Основная навигация">
      {/* Smooth curved upward bump behind the centered Scanner button */}
      <svg
        className="kz-nav__bump"
        viewBox="0 0 120 20"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M0,19 C22,19 28,2 60,2 C92,2 98,19 120,19 L120,20 L0,20 Z"
          fill="#ffffff"
        />
        <path
          d="M0,19 C22,19 28,2 60,2 C92,2 98,19 120,19"
          fill="none"
          stroke="#e2e8f0"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      <button
        type="button"
        className={`kz-nav__item${activeScreen === 'home' ? ' kz-nav__item--active' : ''}`}
        onClick={() => onNavigate('home')}
        aria-current={activeScreen === 'home' ? 'page' : undefined}
      >
        <Home size={22} strokeWidth={2} aria-hidden="true" />
        <span className="kz-nav__label">Главная</span>
      </button>

      <button
        type="button"
        className="kz-nav__item"
        onClick={onOpenSearch}
        aria-label="Открыть поиск товаров"
      >
        <Search size={22} strokeWidth={2} aria-hidden="true" />
        <span className="kz-nav__label">Поиск</span>
      </button>

      <button
        type="button"
        className={`kz-nav__item kz-nav__item--center${activeScreen === 'scanner' ? ' kz-nav__item--active' : ''}`}
        onClick={() => onNavigate('scanner')}
        aria-current={activeScreen === 'scanner' ? 'page' : undefined}
      >
        <span className="kz-nav__center-orb" aria-hidden="true">
          <ScanBarcode size={24} strokeWidth={2.2} />
        </span>
        <span className="kz-nav__label kz-nav__label--center">Сканер</span>
      </button>

      <button
        type="button"
        className={`kz-nav__item${activeScreen === 'catalog' ? ' kz-nav__item--active' : ''}`}
        onClick={() => onNavigate('catalog')}
        aria-current={activeScreen === 'catalog' ? 'page' : undefined}
      >
        <ShoppingBag size={22} strokeWidth={2} aria-hidden="true" />
        <span className="kz-nav__label">Товары</span>
      </button>

      <button
        type="button"
        className={`kz-nav__item${activeScreen === 'settings' ? ' kz-nav__item--active' : ''}`}
        onClick={() => onNavigate('settings')}
        aria-current={activeScreen === 'settings' ? 'page' : undefined}
      >
        <Settings size={22} strokeWidth={2} aria-hidden="true" />
        <span className="kz-nav__label">Настройки</span>
      </button>
    </nav>
  );
}
