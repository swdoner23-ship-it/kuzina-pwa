import {
  Award,
  Calculator,
  ScanBarcode,
  Search,
  Settings,
  ShoppingBag,
  ShoppingBasket,
} from 'lucide-react';
import {
  getNavActionLabel,
  type NavActionId,
  type NavStyleVariant,
} from '../features/settings/uiConfig.ts';

export type AppScreen = 'scanner' | 'bonus' | 'catalog' | 'settings';

export interface BottomNavProps {
  activeScreen: AppScreen;
  navItems: NavActionId[];
  primaryItem: NavActionId;
  navStyle: NavStyleVariant;
  fittingCount?: number;
  onNavigate: (screen: AppScreen) => void;
  onOpenSearch: () => void;
  onOpenCalculator: () => void;
  onOpenFitting: () => void;
}

function renderNavIcon(id: NavActionId, size: number, strokeWidth: number) {
  switch (id) {
    case 'scanner':
      return <ScanBarcode size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'catalog':
      return <ShoppingBag size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'search':
      return <Search size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'bonus':
      return <Award size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'calculator':
      return <Calculator size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'fitting':
      return <ShoppingBasket size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
    case 'settings':
      return <Settings size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
  }
}

export function BottomNav({
  activeScreen,
  navItems,
  primaryItem,
  navStyle,
  fittingCount = 0,
  onNavigate,
  onOpenSearch,
  onOpenCalculator,
  onOpenFitting,
}: BottomNavProps) {
  const items = navItems.length > 0 ? navItems : (['bonus', 'search', 'scanner', 'catalog', 'settings'] as NavActionId[]);
  const rawPrimaryIndex = items.indexOf(primaryItem);
  const primaryIndex =
    rawPrimaryIndex >= 0 ? rawPrimaryIndex : Math.floor(items.length / 2);
  const showBump = navStyle === 'bump';

  const handleAction = (id: NavActionId) => {
    switch (id) {
      case 'search':
        onOpenSearch();
        break;
      case 'calculator':
        onOpenCalculator();
        break;
      case 'fitting':
        onOpenFitting();
        break;
      case 'scanner':
      case 'catalog':
      case 'bonus':
      case 'settings':
        onNavigate(id);
        break;
    }
  };

  return (
    <nav
      className={`kz-nav kz-nav--${navStyle}`}
      aria-label="Основная навигация"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {showBump && (
        <svg
          className="kz-nav__bump"
          viewBox="0 0 120 20"
          preserveAspectRatio="none"
          aria-hidden="true"
          style={{
            left: `calc((${primaryIndex} + 0.5) / ${items.length} * 100%)`,
          }}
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
      )}

      {items.map((id, idx) => {
        const isPrimaryOrb = showBump && idx === primaryIndex;
        const isRouteScreen =
          id === 'scanner' || id === 'catalog' || id === 'bonus' || id === 'settings';
        const isActive = isRouteScreen && activeScreen === id;
        const label = getNavActionLabel(id);
        const showCount = id === 'fitting' && fittingCount > 0;

        return (
          <button
            key={id}
            type="button"
            className={`kz-nav__item${isActive ? ' kz-nav__item--active' : ''}${
              isPrimaryOrb ? ' kz-nav__item--center' : ''
            }`}
            onClick={() => handleAction(id)}
            aria-current={isActive ? 'page' : undefined}
            aria-label={id === 'search' ? 'Открыть поиск товаров' : showCount ? `${label} (${fittingCount})` : undefined}
          >
            {isPrimaryOrb ? (
              <span className="kz-nav__center-orb" aria-hidden="true">
                {renderNavIcon(id, 24, 2.2)}
                {showCount && <span className="kz-nav__orb-badge">{fittingCount}</span>}
              </span>
            ) : (
              <span className="kz-nav__icon-wrap" aria-hidden="true">
                {renderNavIcon(id, 22, 2)}
                {showCount && <span className="kz-nav__count-badge">{fittingCount}</span>}
              </span>
            )}
            <span
              className={`kz-nav__label${isPrimaryOrb ? ' kz-nav__label--center' : ''}`}
            >
              {label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
