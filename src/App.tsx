import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Play,
  RefreshCw,
} from 'lucide-react';
import type {
  DownloadHistoryEntry,
  HomeBanner,
  HomeResponse,
  LyrifyItem,
} from './types/movie';
import { Navbar, type NavTab, type SearchProviderFilter } from './components/Navbar';
import { MovieCard } from './components/MovieCard';
import { MovieShelfRow } from './components/MovieShelfRow';
import { YouTubePlayerView } from './components/YouTubePlayerView';
import { SavedView } from './components/SavedView';
import { GraffitiTagStroke } from './components/GraffitiArt';
import { ScenicLoader } from './components/ScenicLoader';
import { OfflineIndicator } from './components/OfflineIndicator';

const SAVED_STORAGE_KEY = 'lyrify_saved_items_v1';
const DOWNLOAD_STORAGE_KEY = 'lyrify_download_history_v1';

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

type BrowseTab = 'all' | 'movies' | 'series';

export default function App() {
  const [homeData, setHomeData] = useState<HomeResponse | null>(null);
  const [homeLoading, setHomeLoading] = useState(true);
  const [homeError, setHomeError] = useState<string | null>(null);

  const [bannerIndex, setBannerIndex] = useState(0);
  const [browseTab, setBrowseTab] = useState<BrowseTab>('all');
  const [trendingOnly, setTrendingOnly] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [categoryItems, setCategoryItems] = useState<LyrifyItem[]>([]);
  const [categoryLoading, setCategoryLoading] = useState(false);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [providerFilter, setProviderFilter] =
    useState<SearchProviderFilter>('all');
  const [searchResults, setSearchResults] = useState<LyrifyItem[] | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Active YouTube Watch view
  const [watchingItem, setWatchingItem] = useState<LyrifyItem | null>(null);
  const [savedViewTab, setSavedViewTab] = useState<'saved' | 'downloads' | null>(null);

  // Saved & Download history
  const [savedItems, setSavedItems] = useState<LyrifyItem[]>(() =>
    readStorage<LyrifyItem[]>(SAVED_STORAGE_KEY, [])
  );
  const [downloadHistory, setDownloadHistory] = useState<DownloadHistoryEntry[]>(
    () => readStorage<DownloadHistoryEntry[]>(DOWNLOAD_STORAGE_KEY, [])
  );

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(savedItems));
    } catch {
      // Ignore
    }
  }, [savedItems]);

  useEffect(() => {
    try {
      localStorage.setItem(
        DOWNLOAD_STORAGE_KEY,
        JSON.stringify(downloadHistory.slice(0, 30))
      );
    } catch {
      // Ignore
    }
  }, [downloadHistory]);

  // Poll backend every 750ms while any download is connecting or actively streaming
  const activeTrackedIds = useMemo(
    () =>
      downloadHistory
        .filter(
          (d) =>
            d.dlId &&
            (d.status === 'connecting' || d.status === 'downloading')
        )
        .map((d) => d.dlId as string),
    [downloadHistory]
  );

  useEffect(() => {
    if (activeTrackedIds.length === 0) return;
    let cancelled = false;

    const poll = async () => {
      try {
        const res = await fetch(
          `/api/lyrify/downloads/status?ids=${encodeURIComponent(activeTrackedIds.join(','))}`
        );
        if (!res.ok || cancelled) return;
        const json = await res.json();
        const jobs: Array<{
          dlId: string;
          status: DownloadHistoryEntry['status'];
          bytesDownloaded: number;
          totalBytes: number | null;
          speedBytesPerSec: number;
          error?: string;
        }> = Array.isArray(json.jobs) ? json.jobs : [];

        const jobMap = new Map(jobs.map((j) => [j.dlId, j]));
        const now = Date.now();

        setDownloadHistory((prev) =>
          prev.map((entry) => {
            if (!entry.dlId) return entry;
            const job = jobMap.get(entry.dlId);
            if (job) {
              return {
                ...entry,
                status: job.status,
                bytesDownloaded: job.bytesDownloaded,
                totalBytes: job.totalBytes ?? entry.totalBytes ?? null,
                speedBytesPerSec: job.speedBytesPerSec,
                error: job.error,
              };
            }
            if (
              (entry.status === 'connecting' || entry.status === 'downloading') &&
              now - entry.timestamp > 45000
            ) {
              return {
                ...entry,
                status: 'cancelled',
                speedBytesPerSec: 0,
              };
            }
            return entry;
          })
        );
      } catch {
        // Ignore transient poll errors
      }
    };

    poll();
    const timer = window.setInterval(poll, 750);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeTrackedIds]);

  const loadHome = useCallback(async () => {
    setHomeLoading(true);
    setHomeError(null);
    try {
      const res = await fetch('/api/lyrify/home');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load catalog');
      setHomeData(json as HomeResponse);
    } catch (err: any) {
      setHomeError(err?.message || 'Unable to connect to catalog.');
    } finally {
      setHomeLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHome();
  }, [loadHome]);

  // Cycle compact spotlight banners
  useEffect(() => {
    const count = homeData?.banners?.length || 0;
    if (count <= 1) return;
    const timer = setInterval(() => {
      setBannerIndex((prev) => (prev + 1) % count);
    }, 6500);
    return () => clearInterval(timer);
  }, [homeData?.banners?.length]);

  const handleSubmitSearch = useCallback(
    async (query: string, provider: SearchProviderFilter = providerFilter) => {
      const trimmed = query.trim();
      if (!trimmed) {
        setSearchResults(null);
        setSubmittedQuery('');
        return;
      }
      setWatchingItem(null);
      setSavedViewTab(null);
      setTrendingOnly(false);
      setIsSearching(true);
      setSearchError(null);
      setSubmittedQuery(trimmed);

      try {
        const res = await fetch(
          `/api/lyrify/search?q=${encodeURIComponent(trimmed)}&provider=${encodeURIComponent(provider)}`
        );
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Search failed');
        setSearchResults(Array.isArray(json.items) ? json.items : []);
      } catch (err: any) {
        setSearchError(err?.message || 'Search failed.');
      } finally {
        setIsSearching(false);
      }
    },
    [providerFilter]
  );

  const handleClearSearch = () => {
    setSearchQuery('');
    setSubmittedQuery('');
    setSearchResults(null);
    setSearchError(null);
  };

  const handleSelectNav = (tab: NavTab) => {
    setWatchingItem(null);
    handleClearSearch();
    setSelectedCategoryId(null);
    setCategoryItems([]);

    if (tab === 'saved' || tab === 'downloads') {
      setSavedViewTab(tab);
      setTrendingOnly(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setSavedViewTab(null);
    if (tab === 'trending') {
      setTrendingOnly(true);
      setBrowseTab('all');
    } else {
      setTrendingOnly(false);
      setBrowseTab(tab);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSurpriseMe = () => {
    const pool = upNextQueue.length > 0 ? upNextQueue : homeData?.trending || [];
    if (pool.length === 0) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    handleOpenWatch(pick);
  };

  const handleSelectCategory = async (opId: string) => {
    setSavedViewTab(null);
    setWatchingItem(null);
    setTrendingOnly(false);
    if (selectedCategoryId === opId) {
      setSelectedCategoryId(null);
      setCategoryItems([]);
      return;
    }
    setSelectedCategoryId(opId);
    setCategoryLoading(true);
    try {
      const res = await fetch(
        `/api/lyrify/category?opId=${encodeURIComponent(opId)}&page=1`
      );
      const json = await res.json();
      setCategoryItems(Array.isArray(json.items) ? json.items : []);
    } catch {
      setCategoryItems([]);
    } finally {
      setCategoryLoading(false);
    }
  };

  const handleOpenWatch = (item: LyrifyItem) => {
    setSavedViewTab(null);
    setWatchingItem(item);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenBanner = (banner: HomeBanner) => {
    const matched = upNextQueue.find(
      (i) => i.subjectId === banner.subjectId || i.id === banner.subjectId
    );
    if (matched) {
      handleOpenWatch(matched);
      return;
    }
    handleOpenWatch({
      id: `mb_${banner.subjectId}`,
      sourceKind: 'moviebox',
      subjectId: banner.subjectId,
      subjectType: 1,
      title: banner.title,
      poster: banner.image,
      backdrop: banner.image,
    });
  };

  const savedIdSet = useMemo(
    () => new Set(savedItems.map((i) => i.id)),
    [savedItems]
  );

  const handleToggleSave = (item: LyrifyItem) => {
    setSavedItems((prev) => {
      const exists = prev.some((p) => p.id === item.id);
      if (exists) return prev.filter((p) => p.id !== item.id);
      return [item, ...prev];
    });
  };

  const handleRecordDownload = useCallback((entry: DownloadHistoryEntry) => {
    const dlId =
      entry.dlId ||
      `dl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const safeBase = entry.title.replace(/[^a-zA-Z0-9._-]+/g, '_') || 'Lyrify_Film';
    const isTorrent =
      entry.filename?.toLowerCase().endsWith('.torrent') ||
      entry.downloadUrl.toLowerCase().includes('.torrent');
    const finalFilename =
      entry.filename || `${safeBase}${isTorrent ? '.torrent' : '.mp4'}`;

    let baseUrl = entry.downloadUrl;
    if (!baseUrl.startsWith('/api/lyrify/download')) {
      baseUrl = `/api/lyrify/download?url=${encodeURIComponent(baseUrl)}&filename=${encodeURIComponent(finalFilename)}`;
    }

    const parsed = new URL(baseUrl, window.location.origin);
    parsed.searchParams.delete('dlId');
    parsed.searchParams.set('title', entry.title);
    const cleanStoredUrl = `${parsed.pathname}${parsed.search}`;

    parsed.searchParams.set('dlId', dlId);
    const trackedHref = `${parsed.pathname}${parsed.search}`;

    const newEntry: DownloadHistoryEntry = {
      ...entry,
      dlId,
      filename: finalFilename,
      downloadUrl: cleanStoredUrl,
      status: 'connecting',
      bytesDownloaded: 0,
      speedBytesPerSec: 0,
      error: undefined,
      timestamp: Date.now(),
    };

    setDownloadHistory((prev) => [newEntry, ...prev].slice(0, 30));

    const a = document.createElement('a');
    a.href = trackedHref;
    a.download = finalFilename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, []);

  // Organized Netflix / MovieBox shelves filtered by All / Movies / Series
  const visibleTrending = useMemo(() => {
    const list = homeData?.trending || [];
    if (browseTab === 'movies') return list.filter((i) => i.subjectType !== 2);
    if (browseTab === 'series') return list.filter((i) => i.subjectType === 2);
    return list;
  }, [homeData, browseTab]);

  const visibleShelves = useMemo(() => {
    const list = homeData?.shelves || [];
    if (browseTab === 'movies') {
      return list
        .map((s) => ({
          ...s,
          items: s.items.filter((i) => i.subjectType !== 2),
        }))
        .filter((s) => s.items.length >= 3);
    }
    if (browseTab === 'series') {
      return list
        .map((s) => ({
          ...s,
          items: s.items.filter((i) => i.subjectType === 2),
        }))
        .filter((s) => s.items.length >= 3);
    }
    return list;
  }, [homeData, browseTab]);

  const upNextQueue = useMemo(() => {
    const combined: LyrifyItem[] = [];
    const seen = new Set<string>();
    const pushUnique = (list?: LyrifyItem[] | null) => {
      if (!list) return;
      for (const item of list) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          combined.push(item);
        }
      }
    };
    pushUnique(searchResults);
    pushUnique(homeData?.trending);
    if (homeData?.shelves) {
      for (const shelf of homeData.shelves) {
        pushUnique(shelf.items);
      }
    }
    return combined;
  }, [searchResults, homeData]);

  const activeBanner =
    homeData?.banners && homeData.banners.length > 0
      ? homeData.banners[bannerIndex % homeData.banners.length]
      : null;

  const selectedCategoryTitle = useMemo(() => {
    if (!selectedCategoryId || !homeData?.categories) return null;
    return (
      homeData.categories.find((c) => c.opId === selectedCategoryId)?.title ||
      homeData.shelves.find((s) => s.opId === selectedCategoryId)?.title ||
      'Collection'
    );
  }, [selectedCategoryId, homeData]);

  const activeNav: NavTab =
    savedViewTab === 'downloads'
      ? 'downloads'
      : savedViewTab === 'saved'
      ? 'saved'
      : trendingOnly
      ? 'trending'
      : browseTab;

  const isGridMode =
    searchResults !== null || selectedCategoryId !== null || trendingOnly;
  const gridItems =
    searchResults !== null
      ? searchResults
      : selectedCategoryId !== null
      ? categoryItems
      : visibleTrending;

  return (
    <div className="min-h-screen flex flex-col bg-[#030812] text-slate-100 relative">
      {/* Subtle Ambient Cyan Graffiti Art Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[380px] overflow-hidden opacity-22 z-0"
      >
        <img
          src="/src/assets/images/hero_graffiti_cinema_1796043159870.jpg"
          alt=""
          className="w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#030812]/45 via-[#030812]/80 to-[#030812]" />
      </div>

      <div className="relative z-10 flex-1 flex flex-col">
        <Navbar
          activeNav={activeNav}
          searchQuery={searchQuery}
          providerFilter={providerFilter}
          isSearching={isSearching}
          savedCount={savedItems.length}
          downloadCount={downloadHistory.length}
          activeDownloadCount={activeTrackedIds.length}
          searchInputRef={searchInputRef}
          onSelectNav={handleSelectNav}
          onSurpriseMe={handleSurpriseMe}
          onSearchQueryChange={setSearchQuery}
          onProviderFilterChange={setProviderFilter}
          onSubmitSearch={handleSubmitSearch}
          onClearSearch={handleClearSearch}
        />

        <main className="flex-1">
          {savedViewTab !== null ? (
            <SavedView
              savedItems={savedItems}
              downloadHistory={downloadHistory}
              focusSection={savedViewTab}
              onOpenItem={handleOpenWatch}
              onToggleSave={handleToggleSave}
              onRestartDownload={(entry) => handleRecordDownload(entry)}
              onRemoveDownload={(id) =>
                setDownloadHistory((prev) => prev.filter((d) => d.id !== id))
              }
              onClearHistory={() => setDownloadHistory([])}
              onExploreCatalog={() => setSavedViewTab(null)}
            />
          ) : watchingItem ? (
            <YouTubePlayerView
              item={watchingItem}
              upNextItems={upNextQueue}
              savedIdSet={savedIdSet}
              isSaved={savedIdSet.has(watchingItem.id)}
              onBack={() => setWatchingItem(null)}
              onSelectItem={handleOpenWatch}
              onToggleSave={handleToggleSave}
              onRecordDownload={handleRecordDownload}
              onOpenDownloads={() => handleSelectNav('downloads')}
            />
          ) : (
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 space-y-6">
              {/* Compact Netflix / MovieBox Featured Strip */}
              {!isGridMode && activeBanner && (
                <section className="relative h-[200px] sm:h-[250px] rounded-2xl overflow-hidden glass-card border border-cyan-300/20">
                  <img
                    src={activeBanner.image}
                    alt={activeBanner.title}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover object-center"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-r from-[#030a16]/95 via-[#030a16]/55 to-transparent"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-[#030a16] via-transparent to-transparent"
                  />

                  <div className="relative z-10 h-full p-5 sm:p-8 flex flex-col justify-end">
                    <div className="max-w-lg space-y-3">
                      <h1 className="font-display text-2xl sm:text-4xl font-semibold text-white leading-tight line-clamp-2">
                        {activeBanner.title}
                      </h1>
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => handleOpenBanner(activeBanner)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-300 hover:bg-cyan-200 text-slate-950 text-xs sm:text-sm font-semibold transition-colors"
                        >
                          <Play className="w-4 h-4 fill-current" />
                          <span>Play Now</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {homeData && homeData.banners.length > 1 && (
                    <div className="absolute right-4 bottom-4 z-10 flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label="Previous spotlight"
                        onClick={() =>
                          setBannerIndex(
                            (prev) =>
                              (prev - 1 + homeData.banners.length) %
                              homeData.banners.length
                          )
                        }
                        className="w-8 h-8 rounded-lg bg-[#030a16]/80 border border-cyan-300/25 text-slate-200 hover:text-cyan-200 inline-flex items-center justify-center"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Next spotlight"
                        onClick={() =>
                          setBannerIndex(
                            (prev) => (prev + 1) % homeData.banners.length
                          )
                        }
                        className="w-8 h-8 rounded-lg bg-[#030a16]/80 border border-cyan-300/25 text-slate-200 hover:text-cyan-200 inline-flex items-center justify-center"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </section>
              )}

              {/* Compact Genre & Type Filter Bar */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {(['all', 'movies', 'series'] as BrowseTab[]).map((tab) => {
                  const active = !selectedCategoryId && !trendingOnly && browseTab === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => {
                        setSelectedCategoryId(null);
                        setCategoryItems([]);
                        setTrendingOnly(false);
                        setBrowseTab(tab);
                      }}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
                        active
                          ? 'bg-cyan-300 text-slate-950 border-cyan-300 font-semibold'
                          : 'bg-[#041222]/85 border-cyan-300/18 text-slate-300 hover:border-cyan-300/45 hover:text-white'
                      }`}
                    >
                      {tab === 'all'
                        ? 'All'
                        : tab === 'movies'
                        ? 'Movies'
                        : 'Series'}
                    </button>
                  );
                })}

                {homeData?.categories?.slice(0, 14).map((cat) => {
                  const active = selectedCategoryId === cat.opId;
                  return (
                    <button
                      key={cat.opId}
                      type="button"
                      onClick={() => handleSelectCategory(cat.opId)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
                        active
                          ? 'bg-cyan-300 text-slate-950 border-cyan-300 font-semibold'
                          : 'bg-[#041222]/85 border-cyan-300/18 text-slate-300 hover:border-cyan-300/45 hover:text-white'
                      }`}
                    >
                      {cat.title}
                    </button>
                  );
                })}
              </div>

              {/* Search or Category Dense Grid View */}
              {isGridMode ? (
                <section className="space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
                        {submittedQuery || selectedCategoryTitle || 'Trending Now'}
                      </h2>
                      <GraffitiTagStroke className="w-24 h-3 -mt-0.5 opacity-80" />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (searchResults !== null) handleClearSearch();
                        else {
                          setSelectedCategoryId(null);
                          setCategoryItems([]);
                          setTrendingOnly(false);
                        }
                      }}
                      className="text-xs text-cyan-300 hover:text-cyan-200"
                    >
                      Back to Rows
                    </button>
                  </div>

                  {isSearching || categoryLoading ? (
                    <ScenicLoader
                      size="stage"
                      title={
                        isSearching
                          ? `Searching "${submittedQuery}"`
                          : selectedCategoryTitle || 'Loading Collection'
                      }
                      subtitle={
                        isSearching
                          ? 'Scanning HD streams, Internet Archive, and YTS vaults...'
                          : 'Curating titles for this collection...'
                      }
                    />
                  ) : searchError ? (
                    <div className="glass-card rounded-2xl p-8 text-center space-y-3">
                      <AlertCircle className="w-7 h-7 text-cyan-300 mx-auto" />
                      <p className="text-sm text-slate-300">{searchError}</p>
                      <button
                        type="button"
                        onClick={() => handleSubmitSearch(submittedQuery)}
                        className="px-4 py-2 rounded-xl bg-cyan-300 text-slate-950 text-xs font-semibold"
                      >
                        Retry
                      </button>
                    </div>
                  ) : gridItems.length === 0 ? (
                    <div className="glass-card rounded-2xl p-8 text-center">
                      <p className="text-sm text-slate-300">No titles found.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7 xl:grid-cols-8 gap-3">
                      {gridItems.map((item) => (
                        <MovieCard
                          key={item.id}
                          item={item}
                          isSaved={savedIdSet.has(item.id)}
                          onOpen={handleOpenWatch}
                          onToggleSave={handleToggleSave}
                        />
                      ))}
                    </div>
                  )}
                </section>
              ) : homeLoading ? (
                /* Scenic Opening Cinema Loader */
                <ScenicLoader
                  size="stage"
                  title="Lyrify Cinema"
                  subtitle="Opening premieres, trending series, and curated rows..."
                  className="min-h-[380px] sm:min-h-[440px]"
                />
              ) : homeError ? (
                <div className="glass-card rounded-2xl p-8 text-center space-y-3">
                  <AlertCircle className="w-7 h-7 text-cyan-300 mx-auto" />
                  <p className="text-sm text-slate-300">{homeError}</p>
                  <button
                    type="button"
                    onClick={loadHome}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-300 text-slate-950 text-xs font-semibold"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry</span>
                  </button>
                </div>
              ) : (
                /* Organized Netflix / MovieBox Rows */
                <div className="space-y-7">
                  <MovieShelfRow
                    title="Trending Now"
                    items={visibleTrending}
                    savedIdSet={savedIdSet}
                    onOpenItem={handleOpenWatch}
                    onToggleSave={handleToggleSave}
                  />

                  {visibleShelves.map((shelf) => (
                    <MovieShelfRow
                      key={shelf.opId}
                      title={shelf.title}
                      items={shelf.items}
                      savedIdSet={savedIdSet}
                      onOpenItem={handleOpenWatch}
                      onToggleSave={handleToggleSave}
                      onSeeAll={() => handleSelectCategory(shelf.opId)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
      <OfflineIndicator />
    </div>
  );
}
