import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { LyrifyItem } from '../types/movie';
import { MovieCard } from './MovieCard';
import { GraffitiTagStroke } from './GraffitiArt';

interface MovieShelfRowProps {
  title: string;
  items: LyrifyItem[];
  savedIdSet: Set<string>;
  onOpenItem: (item: LyrifyItem) => void;
  onToggleSave: (item: LyrifyItem) => void;
  onSeeAll?: () => void;
}

export function MovieShelfRow({
  title,
  items,
  savedIdSet,
  onOpenItem,
  onToggleSave,
  onSeeAll,
}: MovieShelfRowProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  if (items.length === 0) return null;

  const scrollByAmount = (dir: 'left' | 'right') => {
    const el = scrollRef.current;
    if (!el) return;
    const offset = Math.max(320, el.clientWidth * 0.78);
    el.scrollBy({
      left: dir === 'left' ? -offset : offset,
      behavior: 'smooth',
    });
  };

  return (
    <section className="space-y-2.5">
      {/* Row Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-white truncate">
              {title}
            </h2>
            <GraffitiTagStroke className="w-20 h-2.5 -mt-0.5 opacity-75" />
          </div>
          {onSeeAll && (
            <button
              type="button"
              onClick={onSeeAll}
              className="text-xs font-medium text-cyan-300 hover:text-cyan-200 whitespace-nowrap shrink-0 transition-colors"
            >
              See all
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => scrollByAmount('left')}
            aria-label={`Scroll ${title} left`}
            className="w-8 h-8 rounded-lg bg-[#041222]/85 border border-cyan-300/20 text-slate-300 hover:text-cyan-200 hover:border-cyan-300/50 inline-flex items-center justify-center transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollByAmount('right')}
            aria-label={`Scroll ${title} right`}
            className="w-8 h-8 rounded-lg bg-[#041222]/85 border border-cyan-300/20 text-slate-300 hover:text-cyan-200 hover:border-cyan-300/50 inline-flex items-center justify-center transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Horizontal Carousel of Compact Glass Cards */}
      <div
        ref={scrollRef}
        className="flex items-stretch gap-3 overflow-x-auto pb-2 scroll-smooth"
      >
        {items.map((item) => (
          <MovieCard
            key={item.id}
            item={item}
            isSaved={savedIdSet.has(item.id)}
            onOpen={onOpenItem}
            onToggleSave={onToggleSave}
            className="w-[134px] sm:w-[148px] md:w-[158px] shrink-0"
          />
        ))}
      </div>
    </section>
  );
}
