import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Film,
  Layers,
  ListVideo,
  Maximize2,
  Monitor,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  Server,
  SkipForward,
  Star,
  Subtitles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  BulkDownloadEpisode,
  DownloadHistoryEntry,
  LyrifyItem,
  MovieDetail,
  StreamQuality,
  SubtitleTrack,
} from '../types/movie';
import { GraffitiTagStroke } from './GraffitiArt';
import { MovieCard } from './MovieCard';
import { ScenicLoader } from './ScenicLoader';

interface YouTubePlayerViewProps {
  item: LyrifyItem;
  upNextItems: LyrifyItem[];
  savedIdSet: Set<string>;
  isSaved: boolean;
  onBack: () => void;
  onSelectItem: (item: LyrifyItem) => void;
  onToggleSave: (item: LyrifyItem) => void;
  onRecordDownload: (entry: DownloadHistoryEntry) => void;
  onOpenDownloads?: () => void;
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = Math.floor(sec % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function YouTubePlayerView({
  item,
  upNextItems,
  savedIdSet,
  isSaved,
  onBack,
  onSelectItem,
  onToggleSave,
  onRecordDownload,
  onOpenDownloads,
}: YouTubePlayerViewProps) {
  const [detail, setDetail] = useState<MovieDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedSeason, setSelectedSeason] = useState(1);
  const [selectedEpisode, setSelectedEpisode] = useState(1);
  const [episodeLoading, setEpisodeLoading] = useState(false);

  const [qualities, setQualities] = useState<StreamQuality[]>([]);
  const [subtitles, setSubtitles] = useState<SubtitleTrack[]>([]);
  const [activeQualityIdx, setActiveQualityIdx] = useState(0);
  const [activeSubLang, setActiveSubLang] = useState<string>('off');
  const [useProxyFallback, setUseProxyFallback] = useState(false);

  // Server 3 default cloud player + server switcher
  const [cloudServers, setCloudServers] = useState<
    Array<{ name: string; host: string; embed: string }>
  >([]);
  const [playerMode, setPlayerMode] = useState<'cloud' | 'mp4'>('cloud');
  const [activeServerIdx, setActiveServerIdx] = useState(0);

  // YouTube MP4 Player State
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [theaterMode, setTheaterMode] = useState(false);
  const [showDownloadDrawer, setShowDownloadDrawer] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [copiedMagnet, setCopiedMagnet] = useState<string | null>(null);
  const [savingQuality, setSavingQuality] = useState<string | null>(null);

  // Bulk series download state
  const episodesSectionRef = useRef<HTMLDivElement | null>(null);
  const downloadSectionRef = useRef<HTMLDivElement | null>(null);
  const bulkTimersRef = useRef<number[]>([]);
  const [selectedBulkEps, setSelectedBulkEps] = useState<number[]>([]);
  const [bulkQuality, setBulkQuality] = useState<'1080p' | '720p' | '480p' | '360p'>('720p');
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<string | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkItems, setBulkItems] = useState<BulkDownloadEpisode[]>([]);

  useEffect(() => {
    let cancelled = false;
    bulkTimersRef.current.forEach((id) => window.clearTimeout(id));
    bulkTimersRef.current = [];
    setLoading(true);
    setError(null);
    setVideoError(null);
    setSelectedSeason(1);
    setSelectedEpisode(1);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setCloudServers([]);
    setActiveServerIdx(0);
    setUseProxyFallback(false);
    setShowDownloadDrawer(item.sourceKind === 'yts');
    setSelectedBulkEps([]);
    setBulkItems([]);
    setBulkProgress(null);
    setBulkError(null);

    const params = new URLSearchParams({
      sourceKind: item.sourceKind,
      subjectId: item.subjectId || '',
      identifier: item.identifier || '',
      pageUrl: item.pageUrl || '',
      title: item.title,
      subjectType: String(item.subjectType || 1),
      imdb: item.imdb || '',
      se: '1',
      ep: '1',
    });

    fetch(`/api/lyrify/detail?${params.toString()}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || 'Unable to load film');
        return json as MovieDetail;
      })
      .then((data) => {
        if (cancelled) return;
        setDetail(data);
        setQualities(data.qualities || []);
        setSubtitles(data.subtitles || []);
        const servers = data.sflixServers || [];
        setCloudServers(servers);
        setActiveServerIdx(0);

        // Default to Server 3 (Cloud) whenever available; Archive/MP4-only uses Direct MP4
        if (item.sourceKind !== 'archive' && servers.length > 0) {
          setPlayerMode('cloud');
        } else {
          setPlayerMode('mp4');
        }

        const idx720 = (data.qualities || []).findIndex((q) =>
          q.quality.includes('720')
        );
        setActiveQualityIdx(idx720 >= 0 ? idx720 : 0);
        setActiveSubLang(
          data.subtitles && data.subtitles.length > 0 ? data.subtitles[0].lang : 'off'
        );
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Could not load film.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      bulkTimersRef.current.forEach((id) => window.clearTimeout(id));
      bulkTimersRef.current = [];
    };
  }, [item]);

  const handleEpisodeChange = async (se: number, ep: number) => {
    const subId = detail?.item.subjectId || item.subjectId || '';
    const imdbCode = detail?.item.imdb || item.imdb || '';
    const seriesTitle = detail?.item.title || item.title;
    if (!subId && !imdbCode && !seriesTitle) return;
    if (se !== selectedSeason) {
      setSelectedBulkEps([]);
      setBulkItems([]);
      setBulkProgress(null);
      setBulkError(null);
    }
    setSelectedSeason(se);
    setSelectedEpisode(ep);
    setEpisodeLoading(true);
    setVideoError(null);
    setIsPlaying(false);
    setUseProxyFallback(false);

    try {
      const params = new URLSearchParams({
        subjectId: subId,
        title: seriesTitle,
        imdb: imdbCode,
        se: String(se),
        ep: String(ep),
      });
      const res = await fetch(`/api/lyrify/sources?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load episode');
      setQualities(json.qualities || []);
      setSubtitles(json.subtitles || []);
      if (Array.isArray(json.sflixServers) && json.sflixServers.length > 0) {
        setCloudServers(json.sflixServers);
        setActiveServerIdx(0);
      }
      const idx720 = (json.qualities || []).findIndex((q: StreamQuality) =>
        q.quality.includes('720')
      );
      setActiveQualityIdx(idx720 >= 0 ? idx720 : 0);
    } catch (err: any) {
      setVideoError(err?.message || 'Episode stream unavailable.');
    } finally {
      setEpisodeLoading(false);
    }
  };

  const displayItem = detail?.item || item;
  const activeQuality = qualities[activeQualityIdx] || null;
  const activeStreamUrl = activeQuality
    ? useProxyFallback
      ? activeQuality.streamUrl
      : activeQuality.redirectUrl || activeQuality.streamUrl
    : null;
  const activeCloudServer = cloudServers[activeServerIdx] || null;

  const isSeries = Boolean(
    detail?.isTvShow ||
      item.subjectType === 2 ||
      (detail?.seasons && detail.seasons.length > 0)
  );
  const seasons = detail?.seasons || [];
  const activeSeasonObj =
    seasons.find((s) => s.se === selectedSeason) || seasons[0];
  const episodeCount = activeSeasonObj?.maxEp || 0;
  const torrents = detail?.torrents || item.torrents || [];

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setIsMuted(v.muted);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    setVolume(next);
    if (videoRef.current) {
      videoRef.current.volume = next;
      videoRef.current.muted = next === 0;
      setIsMuted(next === 0);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = videoRef.current;
    if (!v) return;
    const next = Number(e.target.value);
    v.currentTime = next;
    setCurrentTime(next);
  };

  const cyclePlaybackRate = () => {
    const rates = [1, 1.25, 1.5, 2, 0.75];
    const next = rates[(rates.indexOf(playbackRate) + 1) % rates.length];
    setPlaybackRate(next);
    if (videoRef.current) videoRef.current.playbackRate = next;
  };

  const handleFullscreen = () => {
    const el = playerContainerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  };

  const handlePip = () => {
    const v = videoRef.current;
    if (!v) return;
    if (document.pictureInPictureElement) {
      document.exitPictureInPicture().catch(() => {});
    } else if (v.requestPictureInPicture) {
      v.requestPictureInPicture().catch(() => {});
    }
  };

  const handleQualitySwitch = (idx: number) => {
    const savedTime = videoRef.current?.currentTime || 0;
    const wasPlaying = videoRef.current ? !videoRef.current.paused : false;
    setActiveQualityIdx(idx);
    setVideoError(null);
    setUseProxyFallback(false);
    setTimeout(() => {
      const v = videoRef.current;
      if (!v) return;
      v.currentTime = savedTime;
      if (wasPlaying) v.play().catch(() => {});
    }, 120);
  };

  const triggerDownload = (q: StreamQuality) => {
    const targetHref = q.downloadUrl;
    const fileLabel = isSeries
      ? `${displayItem.title}_S${selectedSeason}E${selectedEpisode}_${q.quality}.mp4`
      : `${displayItem.title}_${q.quality}.mp4`;
    const cleanDownloadName = fileLabel.replace(/[^a-zA-Z0-9._-]+/g, '_');

    onRecordDownload({
      id: `${item.id}_${q.quality}_${Date.now()}`,
      title: isSeries
        ? `${displayItem.title} · S${selectedSeason} E${selectedEpisode}`
        : displayItem.title,
      filename: cleanDownloadName,
      quality: q.quality,
      sizeLabel: q.sizeLabel,
      totalBytes: q.sizeBytes || null,
      poster: displayItem.poster,
      downloadUrl: targetHref,
      timestamp: Date.now(),
    });

    setSavingQuality(q.quality);
    setTimeout(() => setSavingQuality((cur) => (cur === q.quality ? null : cur)), 3500);
  };

  const toggleBulkEpisode = (epNum: number) => {
    setSelectedBulkEps((prev) =>
      prev.includes(epNum)
        ? prev.filter((n) => n !== epNum)
        : [...prev, epNum].sort((a, b) => a - b)
    );
  };

  const handleBulkDownload = async () => {
    const subId = detail?.item.subjectId || item.subjectId;
    if (!subId || selectedBulkEps.length === 0) return;

    bulkTimersRef.current.forEach((id) => window.clearTimeout(id));
    bulkTimersRef.current = [];
    setBulkLoading(true);
    setBulkError(null);
    setBulkProgress(`Resolving ${selectedBulkEps.length} episodes (${bulkQuality})...`);

    try {
      const sorted = [...selectedBulkEps].sort((a, b) => a - b).slice(0, 25);
      const params = new URLSearchParams({
        subjectId: subId,
        title: displayItem.title,
        se: String(selectedSeason),
        episodes: sorted.join(','),
        quality: bulkQuality,
      });
      const res = await fetch(`/api/lyrify/series-bulk?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Bulk download lookup failed');

      const resolved: BulkDownloadEpisode[] = Array.isArray(json.items) ? json.items : [];
      setBulkItems(resolved);

      if (resolved.length === 0) {
        setBulkProgress(null);
        setBulkError(
          'Direct MP4 batch files are temporarily unavailable for this series while streaming servers remain active.'
        );
        return;
      }

      resolved.forEach((epItem, idx) => {
        const timerId = window.setTimeout(() => {
          setBulkProgress(
            `Saving S${epItem.se}E${String(epItem.ep).padStart(2, '0')} (${idx + 1}/${resolved.length})...`
          );
          onRecordDownload({
            id: `${item.id}_S${epItem.se}E${epItem.ep}_${epItem.quality}_${Date.now()}_${idx}`,
            title: `${displayItem.title} · S${epItem.se} E${epItem.ep}`,
            filename: epItem.filename,
            quality: epItem.quality,
            sizeLabel: epItem.sizeLabel,
            poster: displayItem.poster,
            downloadUrl: epItem.downloadUrl,
            timestamp: Date.now(),
          });
          if (idx === resolved.length - 1) {
            const doneTimer = window.setTimeout(() => {
              setBulkProgress(
                `Downloading ${resolved.length} episode${resolved.length > 1 ? 's' : ''} — track live in Downloads.`
              );
            }, 900);
            bulkTimersRef.current.push(doneTimer);
          }
        }, idx * 1100);
        bulkTimersRef.current.push(timerId);
      });
    } catch (err: any) {
      setBulkProgress(null);
      setBulkError(err?.message || 'Unable to start bulk download.');
    } finally {
      setBulkLoading(false);
    }
  };

  const handleStepEpisode = (delta: -1 | 1) => {
    if (!isSeries || episodeCount <= 0) return;
    const nextEp = selectedEpisode + delta;
    if (nextEp >= 1 && nextEp <= episodeCount) {
      handleEpisodeChange(selectedSeason, nextEp);
      return;
    }
    if (delta === 1) {
      const nextSeason = seasons.find((s) => s.se > selectedSeason);
      if (nextSeason) handleEpisodeChange(nextSeason.se, 1);
    } else if (delta === -1) {
      const prevSeasons = seasons.filter((s) => s.se < selectedSeason);
      const prevSeason = prevSeasons[prevSeasons.length - 1];
      if (prevSeason) handleEpisodeChange(prevSeason.se, prevSeason.maxEp || 1);
    }
  };

  const hasPrevEpisode =
    isSeries &&
    episodeCount > 0 &&
    (selectedEpisode > 1 || seasons.some((s) => s.se < selectedSeason));
  const hasNextEpisode =
    isSeries &&
    episodeCount > 0 &&
    (selectedEpisode < episodeCount || seasons.some((s) => s.se > selectedSeason));

  const copyMagnet = async (magnet: string) => {
    try {
      await navigator.clipboard.writeText(magnet);
      setCopiedMagnet(magnet);
      setTimeout(() => setCopiedMagnet(null), 2000);
    } catch {
      // Ignore
    }
  };

  const progressPct =
    duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const filteredSuggestions = upNextItems.filter((u) => u.id !== item.id);
  const nextItem = filteredSuggestions[0] || null;
  const sidebarSuggestions = filteredSuggestions.slice(0, 8);
  const bottomSuggestedMovies = filteredSuggestions
    .filter((u) => u.subjectType !== 2)
    .slice(0, 14);

  const playerFrameHeightClass = theaterMode
    ? 'w-full h-[270px] sm:h-[470px] md:h-[560px] lg:h-[660px] xl:h-[740px]'
    : 'w-full h-[250px] sm:h-[420px] md:h-[500px] lg:h-[560px] xl:h-[620px]';

  return (
    <div className="max-w-[1640px] mx-auto px-3 sm:px-6 py-4 space-y-8">
      {/* Easy Watch Navigation Bar */}
      <div className="glass-card rounded-2xl px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#04111f] border border-cyan-300/20 hover:border-cyan-300/50 text-xs font-medium text-cyan-200 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Browse</span>
          </button>

          {isSeries && episodeCount > 0 && (
            <div className="inline-flex items-center rounded-xl bg-[#04111f] border border-cyan-300/20 overflow-hidden">
              <button
                type="button"
                disabled={!hasPrevEpisode}
                onClick={() => handleStepEpisode(-1)}
                className="px-2.5 py-1.5 text-xs font-mono text-slate-200 hover:text-cyan-200 disabled:opacity-35 disabled:pointer-events-none inline-flex items-center gap-1 transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Prev Ep</span>
              </button>
              <span className="px-2.5 py-1.5 text-xs font-mono font-semibold text-cyan-300 border-x border-cyan-300/15 tabular-nums">
                S{selectedSeason} E{String(selectedEpisode).padStart(2, '0')}
              </span>
              <button
                type="button"
                disabled={!hasNextEpisode}
                onClick={() => handleStepEpisode(1)}
                className="px-2.5 py-1.5 text-xs font-mono text-slate-200 hover:text-cyan-200 disabled:opacity-35 disabled:pointer-events-none inline-flex items-center gap-1 transition-colors"
              >
                <span className="hidden sm:inline">Next Ep</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSeries && (
            <button
              type="button"
              onClick={() =>
                episodesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#04111f] border border-cyan-300/20 hover:border-cyan-300/50 text-xs font-medium text-slate-200 hover:text-cyan-200 transition-colors"
            >
              <ListVideo className="w-3.5 h-3.5 text-cyan-300" />
              <span>Episodes</span>
            </button>
          )}

          {(qualities.length > 0 || torrents.length > 0 || (isSeries && episodeCount > 0)) && (
            <button
              type="button"
              onClick={() => {
                setShowDownloadDrawer(true);
                window.setTimeout(() => {
                  downloadSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }, 80);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#04111f] border border-cyan-300/20 hover:border-cyan-300/50 text-xs font-medium text-slate-200 hover:text-cyan-200 transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-cyan-300" />
              <span>{isSeries ? 'Bulk / Download' : 'Download'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setTheaterMode((t) => !t)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
              theaterMode
                ? 'bg-cyan-300 text-slate-950 border-cyan-300 font-semibold'
                : 'bg-[#04111f] border-cyan-300/20 hover:border-cyan-300/50 text-slate-200 hover:text-cyan-200'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>{theaterMode ? 'Standard View' : 'Expand Player'}</span>
          </button>

          {nextItem && (
            <button
              type="button"
              onClick={() => onSelectItem(nextItem)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-300/15 hover:bg-cyan-300/25 border border-cyan-300/35 text-xs font-medium text-cyan-200 transition-colors"
            >
              <SkipForward className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Next Title</span>
            </button>
          )}
        </div>
      </div>

      {/* Expanded 2-Column Watch Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Primary Player Column */}
        <div
          className={
            theaterMode ? 'lg:col-span-12 space-y-4' : 'lg:col-span-9 space-y-4'
          }
        >
          {/* Enlarged Player Frame */}
          <div
            ref={playerContainerRef}
            className="relative rounded-2xl overflow-hidden bg-black border border-cyan-300/25 shadow-2xl"
          >
            {loading ? (
              <ScenicLoader
                size="stage"
                title={displayItem.title}
                subtitle="Connecting Main Server & loading stream..."
                className={`${playerFrameHeightClass} rounded-none border-0`}
              />
            ) : error ? (
              <div className={`${playerFrameHeightClass} bg-[#030a14] flex flex-col items-center justify-center gap-3 p-6 text-center`}>
                <AlertCircle className="w-8 h-8 text-cyan-300" />
                <p className="text-sm text-slate-200">{error}</p>
              </div>
            ) : playerMode === 'cloud' && activeCloudServer ? (
              <div className={`relative ${playerFrameHeightClass} bg-black`}>
                <iframe
                  key={`${activeCloudServer.embed}_${selectedSeason}_${selectedEpisode}`}
                  src={activeCloudServer.embed}
                  title={displayItem.title}
                  allowFullScreen
                  allow="autoplay; fullscreen; picture-in-picture"
                  referrerPolicy="no-referrer"
                  className="w-full h-full border-0"
                />
                {episodeLoading && (
                  <ScenicLoader
                    size="overlay"
                    title={`Season ${selectedSeason} · Episode ${String(selectedEpisode).padStart(2, '0')}`}
                    subtitle="Loading episode stream..."
                  />
                )}
              </div>
            ) : activeStreamUrl ? (
              <div className={`relative ${playerFrameHeightClass} bg-black group`}>
                <video
                  ref={videoRef}
                  key={activeStreamUrl}
                  src={activeStreamUrl}
                  poster={displayItem.backdrop || displayItem.poster || undefined}
                  playsInline
                  onClick={togglePlay}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  onLoadedMetadata={(e) => {
                    setDuration(e.currentTarget.duration || 0);
                    e.currentTarget.playbackRate = playbackRate;
                  }}
                  onError={() => {
                    if (
                      !useProxyFallback &&
                      activeQuality?.streamUrl &&
                      activeQuality.redirectUrl
                    ) {
                      setUseProxyFallback(true);
                      return;
                    }
                    setVideoError('Stream unavailable on this MP4 mirror.');
                  }}
                  className="w-full h-full object-contain cursor-pointer"
                >
                  {subtitles.map((sub) => (
                    <track
                      key={sub.lang}
                      kind="subtitles"
                      src={sub.url}
                      srcLang={sub.lang}
                      label={sub.label}
                      default={sub.lang === activeSubLang}
                    />
                  ))}
                </video>

                {!isPlaying && !videoError && (
                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label="Play video"
                    className="absolute inset-0 flex items-center justify-center bg-black/25 hover:bg-black/15 transition-colors"
                  >
                    <span className="w-16 h-16 rounded-full bg-cyan-300/95 hover:bg-cyan-200 text-slate-950 flex items-center justify-center shadow-lg transition-transform hover:scale-105">
                      <Play className="w-7 h-7 fill-current ml-0.5" />
                    </span>
                  </button>
                )}

                {episodeLoading && (
                  <ScenicLoader
                    size="overlay"
                    title={`Season ${selectedSeason} · Episode ${String(selectedEpisode).padStart(2, '0')}`}
                    subtitle="Loading episode stream..."
                  />
                )}

                {videoError && (
                  <div className="absolute inset-0 bg-black/85 flex flex-col items-center justify-center p-6 text-center gap-3">
                    <AlertCircle className="w-7 h-7 text-cyan-300" />
                    <p className="text-sm text-slate-200">{videoError}</p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setVideoError(null);
                          videoRef.current?.load();
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-300 text-slate-950 text-xs font-semibold"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Retry</span>
                      </button>
                      {cloudServers.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setPlayerMode('cloud')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#06182c] border border-cyan-300/35 text-cyan-200 text-xs font-semibold"
                        >
                          <Server className="w-3.5 h-3.5" />
                          <span>Switch to Main Server</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* YouTube-Style Bottom Controls Gradient Bar */}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/70 to-transparent pt-8 pb-2.5 px-3 sm:px-4">
                  <div className="relative flex items-center group/seek mb-2">
                    <div className="w-full h-1 group-hover/seek:h-1.5 bg-white/20 rounded-full overflow-hidden transition-all">
                      <div
                        className="h-full bg-cyan-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={duration || 100}
                      value={currentTime}
                      onChange={handleSeek}
                      aria-label="Seek video"
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 sm:gap-2.5">
                      <button
                        type="button"
                        onClick={togglePlay}
                        aria-label={isPlaying ? 'Pause' : 'Play'}
                        className="p-1.5 text-white hover:text-cyan-300 transition-colors"
                      >
                        {isPlaying ? (
                          <Pause className="w-5 h-5 fill-current" />
                        ) : (
                          <Play className="w-5 h-5 fill-current" />
                        )}
                      </button>

                      {nextItem && (
                        <button
                          type="button"
                          onClick={() => onSelectItem(nextItem)}
                          title={`Next: ${nextItem.title}`}
                          aria-label="Play next"
                          className="p-1.5 text-white hover:text-cyan-300 transition-colors"
                        >
                          <SkipForward className="w-4 h-4 fill-current" />
                        </button>
                      )}

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={toggleMute}
                          aria-label={isMuted ? 'Unmute' : 'Mute'}
                          className="p-1.5 text-white hover:text-cyan-300 transition-colors"
                        >
                          {isMuted || volume === 0 ? (
                            <VolumeX className="w-4 h-4" />
                          ) : (
                            <Volume2 className="w-4 h-4" />
                          )}
                        </button>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={isMuted ? 0 : volume}
                          onChange={handleVolumeChange}
                          aria-label="Volume"
                          className="hidden sm:block w-16 accent-cyan-300 h-1 cursor-pointer"
                        />
                      </div>

                      <span className="text-xs font-mono tabular-nums text-slate-200 ml-1">
                        {formatClock(currentTime)} / {formatClock(duration)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 sm:gap-2">
                      <select
                        aria-label="Video quality"
                        value={activeQualityIdx}
                        onChange={(e) => handleQualitySwitch(Number(e.target.value))}
                        className="bg-black/70 border border-cyan-300/25 rounded-md px-2 py-1 text-xs font-mono text-cyan-200 focus:outline-none cursor-pointer"
                      >
                        {qualities.map((q, idx) => (
                          <option
                            key={`${q.quality}-${idx}`}
                            value={idx}
                            className="bg-[#04111f]"
                          >
                            {q.quality}
                          </option>
                        ))}
                      </select>

                      {subtitles.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const next =
                              activeSubLang === 'off' ? subtitles[0].lang : 'off';
                            setActiveSubLang(next);
                            const v = videoRef.current;
                            if (v) {
                              for (let i = 0; i < v.textTracks.length; i++) {
                                v.textTracks[i].mode =
                                  v.textTracks[i].language === next
                                    ? 'showing'
                                    : 'hidden';
                              }
                            }
                          }}
                          aria-label="Toggle captions"
                          className={`p-1.5 rounded-md transition-colors ${
                            activeSubLang !== 'off'
                              ? 'text-cyan-300'
                              : 'text-white/80 hover:text-white'
                          }`}
                        >
                          <Subtitles className="w-4 h-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={cyclePlaybackRate}
                        className="px-1.5 py-1 text-xs font-mono tabular-nums text-white/90 hover:text-cyan-300 transition-colors"
                      >
                        {playbackRate}x
                      </button>

                      <button
                        type="button"
                        onClick={() => setTheaterMode((t) => !t)}
                        aria-label="Theater mode"
                        className={`hidden lg:inline-flex p-1.5 transition-colors ${
                          theaterMode ? 'text-cyan-300' : 'text-white/85 hover:text-white'
                        }`}
                      >
                        <Monitor className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={handlePip}
                        aria-label="Picture in Picture"
                        className="p-1.5 text-white/85 hover:text-white transition-colors"
                      >
                        <PictureInPicture2 className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={handleFullscreen}
                        aria-label="Fullscreen"
                        className="p-1.5 text-white/85 hover:text-white transition-colors"
                      >
                        <Maximize2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className={`${playerFrameHeightClass} bg-[#04111f] flex flex-col items-center justify-center p-6 text-center gap-3`}>
                <Film className="w-8 h-8 text-cyan-300" />
                <p className="font-display text-2xl text-white">
                  {displayItem.title}
                </p>
                {torrents.length > 0 && (
                  <p className="text-xs text-cyan-200/80">
                    Torrent / magnet release — download options below.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* YouTube Title & Action Row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
            <div className="min-w-0">
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white leading-tight">
                {displayItem.title}
              </h1>
              <GraffitiTagStroke className="w-28 h-3 -mt-0.5 opacity-80" />
              <div className="flex flex-wrap items-center gap-2 text-xs text-cyan-200/75 font-mono tabular-nums mt-1">
                {displayItem.year && <span>{displayItem.year}</span>}
                {displayItem.rating && Number(displayItem.rating) > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-cyan-300">
                      <Star className="w-3 h-3 fill-cyan-300 text-cyan-300" />
                      {displayItem.rating}
                    </span>
                  </>
                )}
                {displayItem.runtime && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{displayItem.runtime} min</span>
                  </>
                )}
                {isSeries && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-cyan-300">
                      S{selectedSeason} E{selectedEpisode}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onToggleSave(displayItem)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border transition-colors ${
                  isSaved
                    ? 'bg-cyan-400/20 border-cyan-300/60 text-cyan-200'
                    : 'glass-card text-slate-200 hover:border-cyan-300/45'
                }`}
              >
                {isSaved ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Bookmark className="w-4 h-4" />
                )}
                <span>{isSaved ? 'Saved' : 'Save'}</span>
              </button>

              {(qualities.length > 0 || torrents.length > 0 || (isSeries && episodeCount > 0)) && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !showDownloadDrawer;
                    setShowDownloadDrawer(next);
                    if (next) {
                      window.setTimeout(() => {
                        downloadSectionRef.current?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'center',
                        });
                      }, 80);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-300 hover:bg-cyan-200 text-slate-950 text-xs font-semibold transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>{isSeries ? 'Download & Bulk' : 'Download'}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* 3 Working Streaming Servers (Server 3 as Main) */}
          {playerMode === 'cloud' && cloudServers.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 glass-card rounded-2xl p-3">
              <div className="flex flex-wrap items-center gap-2">
                {cloudServers.slice(0, 3).map((sv, idx) => (
                  <button
                    key={`${sv.name}-${idx}`}
                    type="button"
                    onClick={() => setActiveServerIdx(idx)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-mono transition-colors ${
                      activeServerIdx === idx
                        ? 'bg-cyan-300 text-slate-950 font-semibold'
                        : 'bg-[#04111f] border border-cyan-300/15 text-slate-300 hover:border-cyan-300/45'
                    }`}
                  >
                    {sv.name}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setTheaterMode((t) => !t)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#04111f] border border-cyan-300/15 hover:border-cyan-300/45 text-xs font-mono text-cyan-200 transition-colors"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>{theaterMode ? 'Shrink' : 'Widescreen'}</span>
              </button>
            </div>
          )}

          {/* TV Series Seasons & Episodes (Prominently shown whenever watching a series) */}
          {isSeries && (
            <div ref={episodesSectionRef} className="glass-card rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <h2 className="font-display text-xl font-semibold text-white">
                    Episodes
                  </h2>
                  {episodeCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowDownloadDrawer(true);
                        setSelectedBulkEps(
                          Array.from({ length: Math.min(episodeCount, 25) }, (_, i) => i + 1)
                        );
                        window.setTimeout(() => {
                          downloadSectionRef.current?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'center',
                          });
                        }, 80);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-cyan-300/15 hover:bg-cyan-300/25 border border-cyan-300/35 text-xs font-mono text-cyan-200 transition-colors"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Bulk Download Season</span>
                    </button>
                  )}
                </div>
                {seasons.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {seasons.map((s) => (
                      <button
                        key={s.se}
                        type="button"
                        onClick={() => handleEpisodeChange(s.se, 1)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-mono transition-colors ${
                          selectedSeason === s.se
                            ? 'bg-cyan-300 text-slate-950 font-semibold'
                            : 'bg-[#04111f] border border-cyan-300/15 text-slate-300 hover:border-cyan-300/45'
                        }`}
                      >
                        Season {s.se}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {loading ? (
                <div className="grid grid-cols-5 sm:grid-cols-8 gap-2">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-9 rounded-lg bg-cyan-950/45 animate-pulse"
                    />
                  ))}
                </div>
              ) : episodeCount > 0 ? (
                <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 gap-2">
                  {Array.from(
                    { length: Math.min(episodeCount, 50) },
                    (_, i) => i + 1
                  ).map((epNum) => (
                    <button
                      key={epNum}
                      type="button"
                      onClick={() => handleEpisodeChange(selectedSeason, epNum)}
                      className={`py-2 rounded-xl text-xs font-mono tabular-nums transition-colors ${
                        selectedEpisode === epNum
                          ? 'bg-cyan-300 text-slate-950 font-semibold'
                          : 'bg-[#04111f] border border-cyan-300/15 text-slate-300 hover:border-cyan-300/45 hover:text-white'
                      }`}
                    >
                      Ep {String(epNum).padStart(2, '0')}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  Episode list unavailable for this series source.
                </p>
              )}
            </div>
          )}

          {/* Download Drawer + Series Bulk Downloader */}
          {showDownloadDrawer && (qualities.length > 0 || torrents.length > 0 || (isSeries && episodeCount > 0)) && (
            <div ref={downloadSectionRef} className="glass-card rounded-2xl p-4 space-y-5">
              {qualities.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-xs font-mono text-cyan-200/80">
                    {isSeries
                      ? `Current Episode (S${selectedSeason} E${String(selectedEpisode).padStart(2, '0')})`
                      : 'Direct Storage MP4 Download'}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {qualities.map((q, idx) => {
                      const isSaving = savingQuality === q.quality;
                      return (
                        <button
                          key={`dl-${q.quality}-${idx}`}
                          type="button"
                          onClick={() => triggerDownload(q)}
                          className={`flex items-center justify-between gap-2 p-3 rounded-xl border transition-colors text-left ${
                            isSaving
                              ? 'bg-cyan-400/20 border-cyan-300 text-white'
                              : 'bg-[#041222]/90 hover:bg-cyan-950/60 border-cyan-300/20 hover:border-cyan-300/55'
                          }`}
                        >
                          <div>
                            <p className="font-mono text-xs font-semibold text-white">
                              {q.quality} MP4
                            </p>
                            <p className="font-mono text-[11px] text-cyan-200/70 tabular-nums">
                              {isSaving ? 'Saving to storage...' : q.sizeLabel}
                            </p>
                          </div>
                          {isSaving ? (
                            <Check className="w-4 h-4 text-cyan-300 shrink-0" />
                          ) : (
                            <Download className="w-4 h-4 text-cyan-300 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Bulk Series Episode Downloader */}
              {isSeries && episodeCount > 0 && (
                <div className="pt-4 border-t border-cyan-300/15 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-lg font-semibold text-white flex items-center gap-2">
                        <Layers className="w-4 h-4 text-cyan-300" />
                        <span>Bulk Download Series · Season {selectedSeason}</span>
                      </h3>
                      <p className="text-xs text-slate-400">
                        Select multiple episodes to save directly to your storage.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {(['1080p', '720p', '480p', '360p'] as const).map((qOpt) => (
                        <button
                          key={qOpt}
                          type="button"
                          onClick={() => setBulkQuality(qOpt)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-colors ${
                            bulkQuality === qOpt
                              ? 'bg-cyan-300 text-slate-950 font-semibold'
                              : 'bg-[#04111f] border border-cyan-300/20 text-slate-300 hover:border-cyan-300/45'
                          }`}
                        >
                          {qOpt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedBulkEps(
                          Array.from({ length: Math.min(episodeCount, 25) }, (_, i) => i + 1)
                        )
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#04111f] border border-cyan-300/25 hover:border-cyan-300/55 text-xs font-mono text-cyan-200 transition-colors"
                    >
                      Select All ({Math.min(episodeCount, 25)})
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedBulkEps(
                          Array.from({ length: Math.min(episodeCount, 5) }, (_, i) => i + 1)
                        )
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#04111f] border border-cyan-300/20 hover:border-cyan-300/45 text-xs font-mono text-slate-200 transition-colors"
                    >
                      Ep 1–5
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const start = selectedEpisode;
                        const count = Math.min(5, Math.max(1, episodeCount - start + 1));
                        setSelectedBulkEps(
                          Array.from({ length: count }, (_, i) => start + i)
                        );
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#04111f] border border-cyan-300/20 hover:border-cyan-300/45 text-xs font-mono text-slate-200 transition-colors"
                    >
                      From Ep {selectedEpisode} (+5)
                    </button>
                    {selectedBulkEps.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedBulkEps([]);
                          setBulkItems([]);
                          setBulkProgress(null);
                          setBulkError(null);
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-mono text-slate-400 hover:text-white transition-colors"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 gap-2">
                    {Array.from(
                      { length: Math.min(episodeCount, 50) },
                      (_, i) => i + 1
                    ).map((epNum) => {
                      const picked = selectedBulkEps.includes(epNum);
                      return (
                        <button
                          key={`bulk-ep-${epNum}`}
                          type="button"
                          onClick={() => toggleBulkEpisode(epNum)}
                          className={`py-1.5 px-2 rounded-xl text-xs font-mono tabular-nums inline-flex items-center justify-center gap-1 transition-colors border ${
                            picked
                              ? 'bg-cyan-300/20 border-cyan-300 text-cyan-100 font-semibold'
                              : 'bg-[#04111f] border-cyan-300/15 text-slate-300 hover:border-cyan-300/45'
                          }`}
                        >
                          {picked && <Check className="w-3 h-3 text-cyan-300 shrink-0" />}
                          <span>E{String(epNum).padStart(2, '0')}</span>
                        </button>
                      );
                    })}
                  </div>

                  {bulkLoading && (
                    <ScenicLoader
                      size="inline"
                      title={`Preparing ${selectedBulkEps.length} episodes`}
                      subtitle={bulkProgress || 'Resolving direct storage files...'}
                    />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="text-xs font-mono">
                      {bulkError ? (
                        <span className="text-amber-300">{bulkError}</span>
                      ) : bulkProgress && !bulkLoading ? (
                        <span className="text-cyan-300">{bulkProgress}</span>
                      ) : !bulkLoading ? (
                        <span className="text-slate-400">
                          {selectedBulkEps.length} selected (max 25 per batch)
                        </span>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      disabled={bulkLoading || selectedBulkEps.length === 0}
                      onClick={handleBulkDownload}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-300 hover:bg-cyan-200 disabled:opacity-45 disabled:pointer-events-none text-slate-950 text-xs font-semibold transition-colors"
                    >
                      <Download className="w-4 h-4" />
                      <span>
                        {bulkLoading
                          ? 'Preparing Batch...'
                          : `Bulk Download (${selectedBulkEps.length})`}
                      </span>
                    </button>
                  </div>

                  {bulkItems.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2">
                      {bulkItems.map((b) => (
                        <button
                          key={`bulk-dl-${b.se}-${b.ep}`}
                          type="button"
                          onClick={() =>
                            onRecordDownload({
                              id: `${item.id}_S${b.se}E${b.ep}_${b.quality}_${Date.now()}`,
                              title: `${displayItem.title} · S${b.se} E${b.ep}`,
                              filename: b.filename,
                              quality: b.quality,
                              sizeLabel: b.sizeLabel,
                              poster: displayItem.poster,
                              downloadUrl: b.downloadUrl,
                              timestamp: Date.now(),
                            })
                          }
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#04111f] border border-cyan-300/20 hover:border-cyan-300/55 text-xs font-mono text-left transition-colors"
                        >
                          <span className="text-white truncate">
                            S{b.se}E{String(b.ep).padStart(2, '0')} · {b.quality} · {b.sizeLabel}
                          </span>
                          <Download className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {onOpenDownloads && (savingQuality || bulkProgress) && (
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-cyan-300/10">
                  <span className="text-xs font-mono text-slate-300">
                    {savingQuality
                      ? `Download started (${savingQuality} MP4)`
                      : 'Batch started'}
                  </span>
                  <button
                    type="button"
                    onClick={onOpenDownloads}
                    className="text-xs font-mono text-cyan-300 hover:text-cyan-200 underline underline-offset-4"
                  >
                    Track Real-Time Progress in Downloads →
                  </button>
                </div>
              )}

              {torrents.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-mono text-amber-200/80">
                    Torrent Metadata Files (.torrent · requires torrent client)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {torrents.map((t, idx) => (
                      <div
                        key={`tor-${t.quality}-${idx}`}
                        className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#041222]/90 border border-cyan-300/20"
                      >
                        <div className="font-mono text-xs">
                          <p className="text-white font-semibold">
                            {t.quality} {t.type ? `· ${t.type.toUpperCase()}` : ''}
                          </p>
                          <p className="text-cyan-200/70 tabular-nums">
                            {t.size || 'Release'} · Seeds: {t.seeds ?? 0}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {t.magnet && (
                            <button
                              type="button"
                              onClick={() => copyMagnet(t.magnet!)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#06182c] border border-cyan-300/25 text-xs text-cyan-200 inline-flex items-center gap-1"
                            >
                              {copiedMagnet === t.magnet ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {copiedMagnet === t.magnet ? 'Copied' : 'Magnet'}
                              </span>
                            </button>
                          )}
                          {t.torrent_url && (
                            <button
                              type="button"
                              onClick={() => {
                                const fn = `${displayItem.title.replace(/[^a-zA-Z0-9._-]+/g, '_')}_${t.quality || 'HD'}.torrent`;
                                onRecordDownload({
                                  id: `${item.id}_tor_${t.quality}_${Date.now()}`,
                                  title: `${displayItem.title} (.torrent)`,
                                  filename: fn,
                                  quality: `${t.quality} .torrent`,
                                  sizeLabel: t.size || '.torrent file',
                                  poster: displayItem.poster,
                                  downloadUrl: `/api/lyrify/download?url=${encodeURIComponent(t.torrent_url!)}&filename=${encodeURIComponent(fn)}`,
                                  timestamp: Date.now(),
                                });
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-cyan-300 text-slate-950 text-xs font-semibold"
                            >
                              .torrent
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Sidebar: YouTube-Style "Up Next" Queue */}
        <aside
          className={
            theaterMode ? 'lg:col-span-12 space-y-3' : 'lg:col-span-3 space-y-3'
          }
        >
          <h2 className="font-display text-2xl font-semibold text-white px-1">
            Up Next
          </h2>
          <div
            className={
              theaterMode
                ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3'
                : 'space-y-2.5'
            }
          >
            {sidebarSuggestions.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => onSelectItem(u)}
                className="w-full glass-card-interactive rounded-xl p-2 flex items-center gap-3 text-left"
              >
                <div className="w-24 aspect-video rounded-lg overflow-hidden bg-[#04111f] shrink-0">
                  {u.poster ? (
                    <img
                      src={u.poster}
                      alt={u.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-cyan-950/60" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-base font-semibold text-white line-clamp-2 leading-snug">
                    {u.title}
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-cyan-200/70 mt-1">
                    {u.subjectType === 2 ? 'Series' : 'Film'}
                    {u.year ? ` · ${u.year}` : ''}
                    {u.rating && Number(u.rating) > 0 ? ` · ★ ${u.rating}` : ''}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </aside>
      </div>

      {/* Bottom Suggested Movies Grid on Player Page */}
      {bottomSuggestedMovies.length > 0 && (
        <section className="pt-6 border-t border-cyan-300/12 space-y-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
              Suggested Movies
            </h2>
            <GraffitiTagStroke className="w-32 h-3.5 -mt-0.5 opacity-80" />
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7 gap-3">
            {bottomSuggestedMovies.map((movie) => (
              <MovieCard
                key={movie.id}
                item={movie}
                isSaved={savedIdSet.has(movie.id)}
                onOpen={onSelectItem}
                onToggleSave={onToggleSave}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
