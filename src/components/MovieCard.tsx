import React, { useState } from 'react';
import { Bookmark, Check, Download, Play, Star } from 'lucide-react';
import type { LyrifyItem } from '../types/movie';

interface MovieCardProps {
  item: LyrifyItem;
  isSaved: boolean;
  onOpen: (item: LyrifyItem) => void;
  onToggleSave: (item: LyrifyItem) => void;
  className?: string;
}

export function MovieCard({
  item,
  isSaved,
  onOpen,
  onToggleSave,
  className = '',
}: MovieCardProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const posterSrc =
    !imgFailed && item.poster
      ? item.sourceKind === 'yts'
        ? `/api/lyrify/image?url=${encodeURIComponent(item.poster)}`
        : item.poster
      : null;

  const sourceLabel =
    item.sourceKind === 'archive'
      ? 'Archive'
      : item.sourceKind === 'yts'
      ? 'YTS'
      : item.subjectType === 2
      ? 'Series'
      : 'Film';

  return (
    <article
      className={`group glass-card-interactive rounded-xl overflow-hidden flex flex-col ${className}`}
    >
      {/* Compact 2:3 Poster Container */}
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#04111f]">
        {posterSrc ? (
          <img
            src={posterSrc}
            alt={item.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.05]"
          />
        ) : (
          <div className="relative w-full h-full flex flex-col items-center justify-center p-3 text-center">
            <img
              src="/src/assets/images/graffiti_spray_texture_1796043161758.jpg"
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover opacity-35"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-b from-cyan-950/60 via-[#04111f]/75 to-[#030812]/95"
            />
            <span className="relative z-10 font-display italic text-sm text-cyan-200 line-clamp-3">
              {item.title}
            </span>
          </div>
        )}

        {/* Scrim */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#030a16] via-[#030a16]/20 to-transparent opacity-75 group-hover:opacity-95 transition-opacity"
        />

        {/* Compact Hover Quick Actions */}
        <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-1.5 opacity-95 sm:opacity-0 sm:translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 transition-all duration-150">
          <button
            type="button"
            onClick={() => onOpen(item)}
            className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-300 hover:bg-cyan-200 text-slate-950 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            {item.sourceKind === 'yts' ? (
              <>
                <Download className="w-3 h-3" />
                <span>Get</span>
              </>
            ) : (
              <>
                <Play className="w-3 h-3 fill-current" />
                <span>Play</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave(item);
            }}
            aria-label={isSaved ? `Remove ${item.title} from saved` : `Save ${item.title}`}
            className={`w-7 h-7 inline-flex items-center justify-center rounded-lg border transition-colors shrink-0 ${
              isSaved
                ? 'bg-cyan-400/25 border-cyan-300/60 text-cyan-200'
                : 'bg-slate-950/80 border-cyan-300/25 text-slate-200 hover:border-cyan-300/60 hover:text-cyan-200'
            }`}
          >
            {isSaved ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Compact Card Body */}
      <button
        type="button"
        onClick={() => onOpen(item)}
        className="px-2.5 py-2 text-left flex-1 flex flex-col justify-between gap-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400"
      >
        <h3 className="font-display text-sm sm:text-[15px] font-semibold text-white leading-snug line-clamp-1 group-hover:text-cyan-200 transition-colors">
          {item.title}
        </h3>

        <div className="flex items-center gap-1 text-[11px] text-cyan-200/70 font-mono tabular-nums truncate">
          <span>{sourceLabel}</span>
          {item.year && (
            <>
              <span aria-hidden="true">·</span>
              <span>{item.year}</span>
            </>
          )}
          {item.rating && Number(item.rating) > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-0.5 text-cyan-300">
                <Star className="w-2.5 h-2.5 fill-cyan-300 text-cyan-300" />
                {item.rating}
              </span>
            </>
          )}
        </div>
      </button>
    </article>
  );
}
