import React from 'react';
import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  Download,
  Film,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { DownloadHistoryEntry, LyrifyItem } from '../types/movie';
import { MovieCard } from './MovieCard';
import { GraffitiTagStroke } from './GraffitiArt';

interface SavedViewProps {
  savedItems: LyrifyItem[];
  downloadHistory: DownloadHistoryEntry[];
  focusSection?: 'saved' | 'downloads';
  onOpenItem: (item: LyrifyItem) => void;
  onToggleSave: (item: LyrifyItem) => void;
  onRestartDownload: (entry: DownloadHistoryEntry) => void;
  onRemoveDownload: (id: string) => void;
  onClearHistory: () => void;
  onExploreCatalog: () => void;
}

function formatByteSize(bytes?: number | null): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx >= 2 ? 1 : 0)} ${units[idx]}`;
}

function formatSpeed(bps?: number): string {
  if (!bps || bps <= 0) return '';
  if (bps >= 1024 * 1024) return `${(bps / (1024 * 1024)).toFixed(1)} MB/s`;
  return `${Math.round(bps / 1024)} KB/s`;
}

function formatEta(
  downloaded?: number,
  total?: number | null,
  bps?: number
): string {
  if (!total || !bps || bps <= 0 || !downloaded || downloaded >= total) return '';
  const remainingSec = Math.max(1, Math.round((total - downloaded) / bps));
  if (remainingSec < 60) return `~${remainingSec}s left`;
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return `~${mins}m ${secs}s left`;
}

export function SavedView({
  savedItems,
  downloadHistory,
  focusSection = 'saved',
  onOpenItem,
  onToggleSave,
  onRestartDownload,
  onRemoveDownload,
  onClearHistory,
  onExploreCatalog,
}: SavedViewProps) {
  const activeCount = downloadHistory.filter(
    (d) => d.status === 'connecting' || d.status === 'downloading'
  ).length;
  const completedCount = downloadHistory.filter(
    (d) => d.status === 'completed' || (!d.status && !d.dlId)
  ).length;

  return (
    <section className="max-w-[1360px] mx-auto px-4 sm:px-8 py-10 flex flex-col gap-12">
      {/* Watchlist Section */}
      <div
        className={
          focusSection === 'downloads'
            ? 'order-2 pt-8 border-t border-cyan-300/12'
            : 'order-1'
        }
      >
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-white">
              Saved Watchlist
            </h2>
            <GraffitiTagStroke className="w-36 h-4 mt-1 opacity-80" />
          </div>
          <span className="text-xs font-mono tabular-nums text-cyan-200/75">
            {savedItems.length} {savedItems.length === 1 ? 'title' : 'titles'}
          </span>
        </div>

        {savedItems.length > 0 ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7 gap-3">
            {savedItems.map((item) => (
              <MovieCard
                key={item.id}
                item={item}
                isSaved={true}
                onOpen={onOpenItem}
                onToggleSave={onToggleSave}
              />
            ))}
          </div>
        ) : (
          <div className="glass-card rounded-3xl p-10 text-center space-y-4">
            <Bookmark className="w-8 h-8 text-cyan-300 mx-auto" />
            <h3 className="font-display text-2xl font-semibold text-white">
              Your watchlist is empty
            </h3>
            <p className="text-sm text-slate-300 max-w-md mx-auto">
              Bookmark films or series while browsing to keep them ready for instant
              streaming and offline MP4 downloads.
            </p>
            <button
              type="button"
              onClick={onExploreCatalog}
              className="px-5 py-2.5 rounded-xl bg-cyan-300 hover:bg-cyan-200 text-slate-950 text-sm font-semibold transition-colors"
            >
              Browse Cinema Catalog
            </button>
          </div>
        )}
      </div>

      {/* Real-Time Download Tracker Section */}
      <div
        className={
          focusSection === 'downloads'
            ? 'order-1'
            : 'order-2 pt-8 border-t border-cyan-300/12'
        }
      >
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-white">
              Downloads Tracker
            </h2>
            <GraffitiTagStroke className="w-36 h-4 mt-1 opacity-80" />
            <p className="text-xs font-mono tabular-nums text-cyan-200/75 mt-1">
              {activeCount > 0
                ? `${activeCount} downloading live · ${completedCount} completed`
                : `${downloadHistory.length} recorded ${downloadHistory.length === 1 ? 'transfer' : 'transfers'}`}
            </p>
          </div>

          {downloadHistory.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-cyan-300/20 text-xs text-slate-300 hover:text-white hover:border-cyan-300/45 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear History</span>
            </button>
          )}
        </div>

        {downloadHistory.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {downloadHistory.map((entry) => {
              const status = entry.status || 'completed';
              const isConnecting = status === 'connecting';
              const isDownloading = status === 'downloading';
              const isCompleted = status === 'completed';
              const isFailed = status === 'failed' || status === 'cancelled';

              const bytes = entry.bytesDownloaded || 0;
              const total = entry.totalBytes || null;
              const pct =
                isCompleted
                  ? 100
                  : total && total > 0
                  ? Math.min(99.5, (bytes / total) * 100)
                  : 0;
              const speedStr = formatSpeed(entry.speedBytesPerSec);
              const etaStr = formatEta(bytes, total, entry.speedBytesPerSec);

              return (
                <div
                  key={entry.id}
                  className={`glass-card rounded-2xl p-4 space-y-3 border transition-colors ${
                    isDownloading || isConnecting
                      ? 'border-cyan-300/50'
                      : isFailed
                      ? 'border-amber-400/35'
                      : 'border-cyan-300/18'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-16 rounded-lg overflow-hidden bg-[#04111f] border border-cyan-300/15 shrink-0 flex items-center justify-center">
                        {entry.poster ? (
                          <img
                            src={entry.poster}
                            alt={entry.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Film className="w-5 h-5 text-cyan-300/70" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <p className="font-display text-lg font-semibold text-white truncate">
                          {entry.title}
                        </p>
                        <p className="text-xs font-mono tabular-nums text-cyan-200/75 mt-0.5 truncate">
                          {entry.quality} ·{' '}
                          {total ? formatByteSize(total) : entry.sizeLabel} ·{' '}
                          {new Date(entry.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                        {entry.filename && (
                          <p className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                            {entry.filename}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onRestartDownload(entry)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-300 hover:bg-cyan-200 text-slate-950 text-xs font-semibold whitespace-nowrap transition-colors"
                      >
                        {isFailed ? (
                          <RotateCcw className="w-3.5 h-3.5" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        <span>{isFailed ? 'Retry' : 'Save Again'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveDownload(entry.id)}
                        aria-label={`Remove ${entry.title}`}
                        className="p-1.5 rounded-xl bg-[#04111f] border border-cyan-300/15 text-slate-400 hover:text-white transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Real-Time Progress Bar & Byte Telemetry */}
                  <div className="space-y-1.5">
                    <div className="h-2 w-full rounded-full bg-[#04111f] border border-cyan-300/15 overflow-hidden relative">
                      {isConnecting ? (
                        <div className="h-full w-2/5 rounded-full bg-gradient-to-r from-transparent via-cyan-300 to-transparent animate-lyrify-wave" />
                      ) : (
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isFailed
                              ? 'bg-amber-400/75'
                              : isCompleted
                              ? 'bg-cyan-300'
                              : 'bg-gradient-to-r from-cyan-400 to-cyan-200'
                          }`}
                          style={{ width: `${Math.max(pct, isDownloading ? 3 : 0)}%` }}
                        />
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                      {isConnecting ? (
                        <span className="text-cyan-300">
                          Connecting to MP4 stream...
                        </span>
                      ) : isDownloading ? (
                        <>
                          <span className="text-cyan-200">
                            {formatByteSize(bytes)}
                            {total ? ` / ${formatByteSize(total)}` : ''} (
                            {pct.toFixed(1)}%)
                          </span>
                          <span className="text-cyan-300">
                            {[speedStr, etaStr].filter(Boolean).join(' · ') ||
                              'Streaming...'}
                          </span>
                        </>
                      ) : isCompleted ? (
                        <>
                          <span className="inline-flex items-center gap-1 text-cyan-300">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Saved to Device Storage</span>
                          </span>
                          <span className="text-slate-300">
                            {total
                              ? formatByteSize(total)
                              : bytes > 0
                              ? formatByteSize(bytes)
                              : entry.sizeLabel}
                          </span>
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-300">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>
                            {entry.error ||
                              (status === 'cancelled'
                                ? 'Download interrupted — click Retry'
                                : 'Download failed — click Retry')}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="glass-card rounded-2xl p-8 text-center space-y-3">
            <Download className="w-7 h-7 text-cyan-300 mx-auto" />
            <p className="text-sm text-slate-300">
              No downloads yet. Open any movie or series and choose an MP4 quality to
              save and track live progress here.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
