import { useEffect } from 'react';
import { Check, Package, ShoppingBasket, Trash2, X } from 'lucide-react';
import { resolveMediaUrl } from '../../api/config.ts';
import type { FittingItem } from './fittingStore.ts';
import './fitting.css';

export interface FittingBasketSheetProps {
  open: boolean;
  items: FittingItem[];
  onClose: () => void;
  onTogglePicked: (id: string) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
  onOpenProduct: (productId: string, size: string) => void;
}

export function FittingBasketSheet({
  open,
  items,
  onClose,
  onTogglePicked,
  onRemove,
  onClear,
  onOpenProduct,
}: FittingBasketSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const pickedCount = items.filter((i) => i.picked).length;

  return (
    <div
      className="kz-fit-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Список на примерку"
      onClick={onClose}
    >
      <div className="kz-fit-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="kz-fit-header">
          <div className="kz-fit-title-wrap">
            <h2 className="kz-fit-title">На примерку (на склад)</h2>
            <span className="kz-fit-sub">
              {items.length === 0
                ? 'Список пуст'
                : `Выбрано: ${items.length} · Собрано: ${pickedCount}`}
            </span>
          </div>
          <button
            type="button"
            className="kz-fit-close"
            onClick={onClose}
            aria-label="Закрыть список"
          >
            <X size={20} strokeWidth={2} />
          </button>
        </div>

        <div className="kz-fit-list">
          {items.length === 0 ? (
            <div className="kz-fit-empty">
              <ShoppingBasket size={28} strokeWidth={1.8} />
              <span>
                Добавляйте пары кнопкой «На примерку» в поиске, сканере или
                карточке товара, чтобы принести их со склада за один раз.
              </span>
            </div>
          ) : (
            items.map((item) => {
              const thumb = item.imageUrl ? resolveMediaUrl(item.imageUrl) : '';
              return (
                <div
                  key={item.id}
                  className={`kz-fit-card${item.picked ? ' is-picked' : ''}`}
                >
                  <button
                    type="button"
                    className={`kz-fit-check${item.picked ? ' is-picked' : ''}`}
                    onClick={() => onTogglePicked(item.id)}
                    aria-label={
                      item.picked
                        ? `Снять отметку «взял» с ${item.name}`
                        : `Отметить «взял со склада» ${item.name}`
                    }
                    title="Взял со склада"
                  >
                    {item.picked && <Check size={18} strokeWidth={2.5} />}
                  </button>

                  {thumb ? (
                    <img src={thumb} alt={item.name} className="kz-fit-thumb" />
                  ) : (
                    <span className="kz-fit-thumb-fallback" aria-hidden="true">
                      <Package size={20} />
                    </span>
                  )}

                  <button
                    type="button"
                    className="kz-fit-body"
                    onClick={() => {
                      onClose();
                      onOpenProduct(item.productId, item.size);
                    }}
                  >
                    <span className="kz-fit-name">{item.name}</span>
                    <span className="kz-fit-meta">
                      <span className="kz-fit-size-pill">р. {item.size}</span>
                      <span>{item.article}</span>
                    </span>
                    <span className="kz-fit-meta">
                      {item.storeName ? <span>{item.storeName}</span> : null}
                      {item.barcode ? (
                        <span className="kz-fit-barcode">{item.barcode}</span>
                      ) : null}
                    </span>
                  </button>

                  <button
                    type="button"
                    className="kz-fit-remove"
                    onClick={() => onRemove(item.id)}
                    aria-label={`Удалить ${item.name} из списка`}
                  >
                    <Trash2 size={17} strokeWidth={2} />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {items.length > 0 && (
          <div className="kz-fit-footer">
            <button
              type="button"
              className="kz-fit-clear-btn"
              onClick={onClear}
            >
              <Trash2 size={16} strokeWidth={2} />
              <span>Очистить список</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
