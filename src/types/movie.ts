export type SourceKind = 'moviebox' | 'archive' | 'yts';

export interface TorrentOption {
  quality: string;
  type?: string;
  size?: string;
  seeds?: number;
  peers?: number;
  torrent_url?: string;
  magnet?: string;
}

export interface StreamQuality {
  quality: string;
  format: string;
  sizeBytes?: number;
  sizeLabel: string;
  streamUrl: string;
  redirectUrl?: string;
  downloadUrl: string;
  downloadDirectUrl?: string;
  rawUrl?: string;
}

export interface SubtitleTrack {
  lang: string;
  label: string;
  url: string;
}

export interface LyrifyItem {
  id: string;
  sourceKind: SourceKind;
  subjectId?: string;
  subjectType?: number; // 1 = movie, 2 = series
  identifier?: string;
  pageUrl?: string;
  title: string;
  year?: string | number | null;
  rating?: string | number | null;
  runtime?: number | null;
  genres?: string[];
  poster?: string | null;
  backdrop?: string | null;
  description?: string | null;
  country?: string | null;
  torrents?: TorrentOption[];
  imdb?: string | null;
  downloadsCount?: number | null;
}

export interface SeasonInfo {
  se: number;
  maxEp: number;
  resolutions?: Array<{ resolution: number; epNum: number }>;
}

export interface CastMember {
  name: string;
  character?: string;
  avatar?: string | null;
}

export interface MovieDetail {
  item: LyrifyItem;
  isTvShow: boolean;
  seasons: SeasonInfo[];
  cast: CastMember[];
  trailerUrl?: string | null;
  qualities: StreamQuality[];
  subtitles: SubtitleTrack[];
  torrents?: TorrentOption[];
  archiveFiles?: Array<{
    name: string;
    format: string;
    sizeLabel: string;
    streamUrl: string;
    downloadUrl: string;
  }>;
  sflixServers?: Array<{
    name: string;
    host: string;
    embed: string;
  }>;
}

export interface HomeShelf {
  opId: string;
  title: string;
  items: LyrifyItem[];
}

export interface HomeBanner {
  subjectId: string;
  title: string;
  image: string;
}

export interface CategoryChip {
  opId: string;
  title: string;
  count: number;
}

export interface HomeResponse {
  banners: HomeBanner[];
  trending: LyrifyItem[];
  shelves: HomeShelf[];
  categories: CategoryChip[];
}

export type DownloadStatus =
  | 'connecting'
  | 'downloading'
  | 'completed'
  | 'cancelled'
  | 'failed';

export interface DownloadHistoryEntry {
  id: string;
  dlId?: string;
  title: string;
  filename?: string;
  quality: string;
  sizeLabel: string;
  poster?: string | null;
  downloadUrl: string;
  timestamp: number;
  status?: DownloadStatus;
  bytesDownloaded?: number;
  totalBytes?: number | null;
  speedBytesPerSec?: number;
  error?: string;
}

export interface BulkDownloadEpisode {
  se: number;
  ep: number;
  quality: string;
  sizeLabel: string;
  filename: string;
  downloadUrl: string;
}

