import { Award, Home, ScanBarcode, Search, Settings, ShoppingBag } from 'lucide-react';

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
      <button
        type="button"
        className={`kz-nav__item${activeScreen === 'home' ? ' kz-nav__item--active' : ''}`}
        onClick={() => onNavigate('home')}
        aria-current={activeScreen === 'home' ? 'page' : undefined}
      >
        <Home size={21} strokeWidth={2} aria-hidden="true" />
        <span className="kz-nav__label">Главная</span>
      </button>

      <button
        type="button"
        className={`kz-nav__item${activeScreen === 'scanner' ? ' kz-nav__item--active' : ''}`}
        onClick={() => onNavigate('scanner')}
        aria-current={activeScreen === 'scanner' ? 'page' : undefined}
      >
        <ScanBarcode size={21} strokeWidth={2} aria-hidden="true" />
        <span className="kz-nav__label">Сканер</span>
      </button>

      <button
        type="button"
        className={`kz-nav__item${activeScreen === 'bonus' ? ' kz-nav__item--active' : ''}`}
        onClick={() => onNavigate('bonus')}
        aria-current={activeScreen === 'bonus' ? 'page' : undefined}
      >
        <Award size={21} strokeWidth={2} aria-hidden="true" />
        <span className="kz-nav__label">Бонусы</span>
      </button>

      <button
        type="button"
        className="kz-nav__item kz-nav__item--search"
        onClick={onOpenSearch}
        aria-label="Открыть поиск товаров"
      >
        <Search size={21} strokeWidth={2} aria-hidden="true" />
        <span className="kz-nav__label">Поиск</span>
      </button>

      <button
        type="button"
        className={`kz-nav__item${activeScreen === 'catalog' ? ' kz-nav__item--active' : ''}`}
        onClick={() => onNavigate('catalog')}
        aria-current={activeScreen === 'catalog' ? 'page' : undefined}
      >
        <ShoppingBag size={21} strokeWidth={2} aria-hidden="true" />
        <span className="kz-nav__label">Товары</span>
      </button>

      <button
        type="button"
        className={`kz-nav__item${activeScreen === 'settings' ? ' kz-nav__item--active' : ''}`}
        onClick={() => onNavigate('settings')}
        aria-current={activeScreen === 'settings' ? 'page' : undefined}
      >
        <Settings size={21} strokeWidth={2} aria-hidden="true" />
        <span className="kz-nav__label">Настройки</span>
      </button>
    </nav>
  );
}
