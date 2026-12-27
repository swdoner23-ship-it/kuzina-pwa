import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface FilterChipStripProps {
  children: ReactNode;
  itemCount?: number;
}

export function FilterChipStrip({ children, itemCount }: FilterChipStripProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const updateEdges = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateEdges();
    const el = scrollRef.current;
    if (!el) return;

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => updateEdges())
        : null;
    ro?.observe(el);
    window.addEventListener('resize', updateEdges);

    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateEdges);
    };
  }, [updateEdges, itemCount]);

  const scrollByDir = (dir: -1 | 1) => {
    scrollRef.current?.scrollBy({ left: dir * 160, behavior: 'smooth' });
  };

  return (
    <div className="kz-cat-scroll-shell">
      {canLeft && (
        <div className="kz-cat-scroll-edge kz-cat-scroll-edge--left">
          <button
            type="button"
            className="kz-cat-scroll-btn"
            onClick={() => scrollByDir(-1)}
            aria-label="Прокрутить влево"
          >
            <ChevronLeft size={15} strokeWidth={2.4} aria-hidden="true" />
          </button>
        </div>
      )}

      <div
        ref={scrollRef}
        className="kz-cat-chip-scroll"
        onScroll={updateEdges}
      >
        {children}
      </div>

      {canRight && (
        <div className="kz-cat-scroll-edge kz-cat-scroll-edge--right">
          <button
            type="button"
            className="kz-cat-scroll-btn"
            onClick={() => scrollByDir(1)}
            aria-label="Прокрутить вправо"
          >
            <ChevronRight size={15} strokeWidth={2.4} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
