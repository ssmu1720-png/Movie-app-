import React from 'react';
import { Bookmark, Film, Search, Shuffle, X } from 'lucide-react';
import { GraffitiTagStroke } from './GraffitiArt';
import { PWAInstallButton } from './PWAInstallButton';

export type SearchProviderFilter = 'all' | 'moviebox' | 'archive' | 'yts';
export type NavTab = 'all' | 'movies' | 'series' | 'trending' | 'downloads' | 'saved';

interface NavbarProps {
  activeNav: NavTab;
  searchQuery: string;
  providerFilter: SearchProviderFilter;
  isSearching: boolean;
  savedCount: number;
  downloadCount: number;
  activeDownloadCount?: number;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onSelectNav: (tab: NavTab) => void;
  onSurpriseMe: () => void;
  onSearchQueryChange: (val: string) => void;
  onProviderFilterChange: (val: SearchProviderFilter) => void;
  onSubmitSearch: (query: string, provider?: SearchProviderFilter) => void;
  onClearSearch: () => void;
}

export function Navbar({
  activeNav,
  searchQuery,
  providerFilter,
  isSearching,
  savedCount,
  downloadCount,
  activeDownloadCount = 0,
  searchInputRef,
  onSelectNav,
  onSurpriseMe,
  onSearchQueryChange,
  onProviderFilterChange,
  onSubmitSearch,
  onClearSearch,
}: NavbarProps) {
  const navLinks: Array<{ id: NavTab; label: string }> = [
    { id: 'all', label: 'Home' },
    { id: 'movies', label: 'Movies' },
    { id: 'series', label: 'Series' },
    { id: 'trending', label: 'Trending' },
    {
      id: 'downloads',
      label:
        activeDownloadCount > 0
          ? `Downloads (${activeDownloadCount} live)`
          : downloadCount > 0
          ? `Downloads (${downloadCount})`
          : 'Downloads',
    },
  ];

  return (
    <header className="sticky top-0 z-40 glass-nav">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 lg:gap-6">
        {/* Zone 1: Lyrify Wordmark */}
        <button
          type="button"
          onClick={() => onSelectNav('all')}
          className="relative text-left group whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-md px-1"
        >
          <span className="font-display italic font-bold text-3xl tracking-tight text-white group-hover:text-cyan-200 transition-colors">
            Lyrify
          </span>
          <GraffitiTagStroke className="w-16 h-2.5 -mt-1 opacity-90" />
        </button>

        {/* Zone 2: Desktop Single-Line Navigation Links */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-5 shrink-0"
        >
          {navLinks.map((link) => {
            const active = activeNav === link.id;
            return (
              <button
                key={link.id}
                type="button"
                onClick={() => onSelectNav(link.id)}
                className={`relative py-2 text-xs xl:text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'text-cyan-300'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {link.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-0.5 h-[2px] bg-cyan-300 rounded-full"
                  />
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={onSurpriseMe}
            className="inline-flex items-center gap-1.5 py-2 text-xs xl:text-sm font-medium text-cyan-200/90 hover:text-cyan-300 whitespace-nowrap shrink-0 transition-colors"
          >
            <Shuffle className="w-3.5 h-3.5" />
            <span>Surprise Me</span>
          </button>
        </nav>

        {/* Search Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmitSearch(searchQuery, providerFilter);
          }}
          className="flex-1 max-w-md flex items-center rounded-2xl bg-[#04111f]/90 border border-cyan-300/20 focus-within:border-cyan-300/65 overflow-hidden transition-colors"
        >
          <div className="relative flex-1 flex items-center min-w-0">
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Search movies, series..."
              aria-label="Search movies and series"
              className="w-full h-9 pl-3.5 pr-7 bg-transparent text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={onClearSearch}
                aria-label="Clear search"
                className="absolute right-1 p-1 text-slate-400 hover:text-white rounded-md"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            aria-label="Source filter"
            value={providerFilter}
            onChange={(e) => {
              const next = e.target.value as SearchProviderFilter;
              onProviderFilterChange(next);
              if (searchQuery.trim()) {
                onSubmitSearch(searchQuery, next);
              }
            }}
            className="hidden sm:block h-9 px-2 bg-[#030b17] border-l border-cyan-300/15 text-xs text-cyan-200/85 focus:outline-none cursor-pointer"
          >
            <option value="all">All</option>
            <option value="moviebox">HD</option>
            <option value="archive">Archive</option>
            <option value="yts">YTS</option>
          </select>

          <button
            type="submit"
            disabled={isSearching}
            aria-label="Search"
            className="h-9 px-3.5 bg-cyan-300/15 hover:bg-cyan-300/25 border-l border-cyan-300/20 text-cyan-200 inline-flex items-center justify-center transition-colors shrink-0"
          >
            {isSearching ? (
              <Film className="w-4 h-4 animate-lyrify-reel-fast text-cyan-300" />
            ) : (
              <Search className="w-4 h-4" />
            )}
          </button>
        </form>

        {/* Zone 3: Install PWA & Saved Watchlist Action */}
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => onSelectNav('saved')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium border whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
              activeNav === 'saved'
                ? 'bg-cyan-300 text-slate-950 border-cyan-300 font-semibold'
                : 'bg-[#04111f]/80 border-cyan-300/25 text-cyan-100 hover:border-cyan-300/55'
            }`}
          >
            <Bookmark className="w-4 h-4" />
            <span className="hidden sm:inline">
              {savedCount > 0 ? `Saved (${savedCount})` : 'Saved'}
            </span>
          </button>
        </div>
      </div>

      {/* Compact Mobile Sub-Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="flex lg:hidden items-center gap-3 px-4 pb-2 pt-1.5 overflow-x-auto border-t border-cyan-300/10"
      >
        {navLinks.map((link) => {
          const active = activeNav === link.id;
          return (
            <button
              key={link.id}
              type="button"
              onClick={() => onSelectNav(link.id)}
              className={`text-xs font-medium whitespace-nowrap shrink-0 px-2.5 py-1 rounded-lg transition-colors ${
                active
                  ? 'bg-cyan-300/20 text-cyan-200'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {link.label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={onSurpriseMe}
          className="inline-flex items-center gap-1 text-xs font-medium text-cyan-200 whitespace-nowrap shrink-0 px-2.5 py-1 rounded-lg"
        >
          <Shuffle className="w-3 h-3" />
          <span>Surprise Me</span>
        </button>
      </nav>

      {isSearching && (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-[2px] bg-cyan-950/70 overflow-hidden"
        >
          <div className="h-full w-1/3 bg-gradient-to-r from-transparent via-cyan-300 to-transparent animate-lyrify-wave" />
        </div>
      )}
    </header>
  );
}
