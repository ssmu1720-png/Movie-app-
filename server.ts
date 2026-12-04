import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const OMEGA_BASE = 'https://api.omegatech.app/api/movie';
const YTS_API_BASE = 'https://movies-api.accel.li/api/v2';
const TVMAZE_BASE = 'https://api.tvmaze.com';
const AONEROOM_BASE = 'https://h5.aoneroom.com/wefeed-h5-bff/web';
const PORT = Number(process.env.PORT) || 3000;

const AONEROOM_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Referer: 'https://h5.aoneroom.com/',
  Origin: 'https://h5.aoneroom.com',
  'X-Client-Info': '{"timezone":"UTC"}',
  Accept: 'application/json',
};

let omegaSuspendedUntil = 0;

function isOmegaSuspended(): boolean {
  return Date.now() < omegaSuspendedUntil;
}

// In-memory TTL cache for instant repeat responses
const cache = new Map<string, { expiresAt: number; data: any }>();
const inflight = new Map<string, Promise<any>>();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCached(key: string, data: any, ttlMs: number): void {
  if (cache.size > 400) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, { expiresAt: Date.now() + ttlMs, data });
}

async function withCache<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  const hit = getCached<T>(key);
  if (hit !== null) return hit;

  const existing = inflight.get(key);
  if (existing) return existing as Promise<T>;

  const promise = loader()
    .then((data) => {
      setCached(key, data, ttlMs);
      inflight.delete(key);
      return data;
    })
    .catch((err) => {
      inflight.delete(key);
      throw err;
    });

  inflight.set(key, promise);
  return promise;
}

function formatBytes(bytes?: string | number | null): string {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return 'MP4';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = num;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx >= 2 ? 2 : 0)} ${units[idx]}`;
}

function isAllowedUpstreamUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function fetchJson(
  url: string,
  timeoutMs = 8000,
  extraHeaders?: Record<string, string>
): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Lyrify-Cinema/1.0',
        Accept: 'application/json',
        ...extraHeaders,
      },
    });
    if (!res.ok) {
      throw new Error(`Upstream HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchOmegaJson(pathAndQuery: string, timeoutMs = 6000): Promise<any | null> {
  if (isOmegaSuspended()) return null;
  try {
    return await fetchJson(`${OMEGA_BASE}/${pathAndQuery}`, timeoutMs);
  } catch (err: any) {
    const msg = String(err?.message || '');
    if (msg.includes('503') || msg.includes('502') || msg.includes('403')) {
      omegaSuspendedUntil = Date.now() + 90 * 1000;
    }
    return null;
  }
}

function stripHtmlTags(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = String(raw).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || null;
}

function buildThreeCloudServers(
  imdbCode?: string | null,
  isTvShow = false,
  season = 1,
  episode = 1
): Array<{ name: string; host: string; embed: string }> {
  const imdb = String(imdbCode || '').trim();
  if (!/^tt\d+$/i.test(imdb)) return [];
  const pathSuffix = isTvShow ? `tv/${imdb}/${season}/${episode}` : `movie/${imdb}`;
  return [
    {
      name: 'Main · Server 3',
      host: 'player.vidcine.net',
      embed: `https://player.vidcine.net/${pathSuffix}`,
    },
    {
      name: 'Server 1',
      host: '111movies.net',
      embed: `https://111movies.net/${pathSuffix}`,
    },
    {
      name: 'Server 2',
      host: 'vidrock.net',
      embed: `https://vidrock.net/${pathSuffix}`,
    },
  ];
}

function mapYtsTorrents(rawTorrents: any[], titleForMagnet?: string): any[] {
  if (!Array.isArray(rawTorrents)) return [];
  const encodedName = encodeURIComponent(titleForMagnet || 'Lyrify');
  return rawTorrents.map((t: any) => ({
    quality: t.quality || 'HD',
    type: t.type || undefined,
    size: t.size || undefined,
    seeds: Number(t.seeds) || 0,
    peers: Number(t.peers) || 0,
    torrent_url: t.torrent_url || t.url || undefined,
    magnet:
      t.magnet ||
      (t.hash
        ? `magnet:?xt=urn:btih:${t.hash}&dn=${encodedName}&tr=udp://open.demonii.com:1337/announce&tr=udp://tracker.openbittorrent.com:80`
        : undefined),
  }));
}

function normalizeYtsMovie(m: any) {
  const poster = m.large_cover_image || m.medium_cover_image || null;
  const backdrop = m.background_image_original || m.background_image || poster;
  return {
    id: `yts_${m.id || m.imdb_code || m.slug}`,
    sourceKind: 'yts' as const,
    subjectId: m.id ? String(m.id) : undefined,
    subjectType: 1,
    pageUrl: m.url || `https://yts.mx/movies/${m.slug || m.id}`,
    imdb: m.imdb_code || null,
    title: m.title_english || m.title || 'Untitled',
    year: m.year || null,
    rating: m.rating && Number(m.rating) > 0 ? String(m.rating) : null,
    runtime: Number(m.runtime) || null,
    genres: Array.isArray(m.genres) ? m.genres : [],
    poster,
    backdrop,
    description: m.description_full || m.summary || m.synopsis || null,
    torrents: mapYtsTorrents(m.torrents, m.title_long || m.title),
  };
}

function normalizeTvMazeShow(s: any) {
  const poster = s.image?.original || s.image?.medium || null;
  return {
    id: `tvmaze_${s.id}`,
    sourceKind: 'moviebox' as const,
    subjectId: `tvmaze_${s.id}`,
    subjectType: 2,
    imdb: s.externals?.imdb || null,
    title: s.name || 'Untitled Series',
    year: s.premiered ? String(s.premiered).slice(0, 4) : null,
    rating: s.rating?.average ? String(s.rating.average) : null,
    runtime: Number(s.averageRuntime || s.runtime) || null,
    genres:
      Array.isArray(s.genres) && s.genres.length > 0 ? s.genres : ['TV Series'],
    poster,
    backdrop: poster,
    description: stripHtmlTags(s.summary),
    country: s.network?.country?.name || s.webChannel?.country?.name || null,
  };
}

function normalizeArchiveDoc(doc: any) {
  const titleVal = Array.isArray(doc.title) ? doc.title[0] : doc.title;
  const descVal = Array.isArray(doc.description)
    ? doc.description[0]
    : doc.description;
  return {
    id: `archive_${doc.identifier}`,
    sourceKind: 'archive' as const,
    identifier: String(doc.identifier),
    subjectType: 1,
    pageUrl: `https://archive.org/details/${encodeURIComponent(String(doc.identifier))}`,
    title: titleVal || String(doc.identifier),
    year: doc.year ? String(doc.year).slice(0, 4) : null,
    rating: null,
    runtime: null,
    genres: ['Direct MP4 Vault'],
    poster: `https://archive.org/services/img/${encodeURIComponent(String(doc.identifier))}`,
    backdrop: null,
    description: stripHtmlTags(descVal),
    downloadsCount: Number(doc.downloads) || null,
  };
}

async function resolveImdbId(
  title: string,
  isTvShow: boolean
): Promise<string | null> {
  const clean = String(title || '').trim();
  if (!clean) return null;
  return withCache(
    `imdb:${isTvShow ? 'tv' : 'mv'}:${clean.toLowerCase()}`,
    60 * 60 * 1000,
    async () => {
      if (isTvShow) {
        const tv = await fetchJson(
          `${TVMAZE_BASE}/singlesearch/shows?q=${encodeURIComponent(clean)}`,
          4500
        ).catch(() => null);
        if (tv?.externals?.imdb) return String(tv.externals.imdb);
      } else {
        const yts = await fetchJson(
          `${YTS_API_BASE}/list_movies.json?query_term=${encodeURIComponent(clean)}&limit=5`,
          4500
        ).catch(() => null);
        const movies = Array.isArray(yts?.data?.movies) ? yts.data.movies : [];
        const lower = clean.toLowerCase();
        const exact =
          movies.find(
            (m: any) =>
              String(m.title_english || m.title || '').toLowerCase() === lower
          ) || movies[0];
        if (exact?.imdb_code) return String(exact.imdb_code);
      }

      const slug = clean
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
      const firstChar = slug.replace(/[^a-z0-9]/g, '')[0] || 'a';
      if (slug) {
        const sg = await fetchJson(
          `https://v3.sg.media-imdb.com/suggestion/${firstChar}/${encodeURIComponent(slug)}.json`,
          4500
        ).catch(() => null);
        const list = Array.isArray(sg?.d) ? sg.d : [];
        const preferredQid = isTvShow ? ['tvSeries', 'tvMiniSeries'] : ['movie', 'feature'];
        const hit =
          list.find(
            (x: any) => /^tt\d+$/.test(String(x.id || '')) && preferredQid.includes(x.qid)
          ) || list.find((x: any) => /^tt\d+$/.test(String(x.id || '')));
        if (hit?.id) return String(hit.id);
      }
      return null;
    }
  );
}

function normalizeMovieBoxSubject(s: any) {
  const coverUrl =
    typeof s.cover === 'string' ? s.cover : s.cover?.url || s.thumbnail || null;
  const genres =
    typeof s.genre === 'string'
      ? s.genre
          .split(',')
          .map((g: string) => g.trim())
          .filter(Boolean)
      : Array.isArray(s.genres)
      ? s.genres
      : [];
  const year = s.releaseDate ? String(s.releaseDate).slice(0, 4) : s.year || null;
  const durationMinutes =
    typeof s.duration === 'number' && s.duration > 0
      ? Math.round(s.duration / 60)
      : null;

  return {
    id: `mb_${s.subjectId}`,
    sourceKind: 'moviebox' as const,
    subjectId: String(s.subjectId),
    subjectType: Number(s.subjectType) || 1,
    title: s.title || 'Untitled',
    year,
    rating: s.imdbRatingValue && s.imdbRatingValue !== '0' ? s.imdbRatingValue : null,
    runtime: durationMinutes,
    genres,
    poster: coverUrl,
    backdrop: coverUrl,
    description: s.description || null,
    country: s.countryName || null,
  };
}

function cleanTitleForEmoji(title: string): string {
  return title
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .trim();
}

function sanitizeFilename(input: string): string {
  return (
    input
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 90) || 'lyrify_film'
  );
}

async function loadFallbackHomePayload() {
  const [
    mbTrendRes,
    ytsTrendRes,
    ytsActionRes,
    ytsSciFiRes,
    ytsThrillerRes,
    ytsComedyRes,
    ytsHorrorRes,
    ytsAnimRes,
    tvRes,
    archRes,
  ] = await Promise.allSettled([
    fetchJson(`${AONEROOM_BASE}/subject/trending?page=0&perPage=18`, 6000, AONEROOM_HEADERS),
    fetchJson(`${YTS_API_BASE}/list_movies.json?sort_by=download_count&limit=18`, 6500),
    fetchJson(`${YTS_API_BASE}/list_movies.json?genre=action&sort_by=rating&limit=15`, 6500),
    fetchJson(`${YTS_API_BASE}/list_movies.json?genre=sci-fi&sort_by=rating&limit=15`, 6500),
    fetchJson(`${YTS_API_BASE}/list_movies.json?genre=thriller&sort_by=rating&limit=15`, 6500),
    fetchJson(`${YTS_API_BASE}/list_movies.json?genre=comedy&sort_by=rating&limit=15`, 6500),
    fetchJson(`${YTS_API_BASE}/list_movies.json?genre=horror&sort_by=rating&limit=15`, 6500),
    fetchJson(`${YTS_API_BASE}/list_movies.json?genre=animation&sort_by=rating&limit=15`, 6500),
    fetchJson(`${TVMAZE_BASE}/shows?page=0`, 6500),
    fetchJson(
      'https://archive.org/advancedsearch.php?q=mediatype:movies+AND+format:%22MPEG4%22+AND+collection:(feature_films+OR+classic_tv)+AND+downloads:[20000+TO+*]&fl[]=identifier,title,year,downloads,description&sort[]=downloads+desc&rows=16&page=1&output=json',
      6500
    ),
  ]);

  const mbSubjects =
    mbTrendRes.status === 'fulfilled' && Array.isArray(mbTrendRes.value?.data?.subjectList)
      ? mbTrendRes.value.data.subjectList.map(normalizeMovieBoxSubject)
      : [];

  const getYtsList = (res: PromiseSettledResult<any>) =>
    res.status === 'fulfilled' && Array.isArray(res.value?.data?.movies)
      ? res.value.data.movies.map(normalizeYtsMovie)
      : [];

  const ytsTrending = getYtsList(ytsTrendRes);
  const ytsAction = getYtsList(ytsActionRes);
  const ytsSciFi = getYtsList(ytsSciFiRes);
  const ytsThriller = getYtsList(ytsThrillerRes);
  const ytsComedy = getYtsList(ytsComedyRes);
  const ytsHorror = getYtsList(ytsHorrorRes);
  const ytsAnimation = getYtsList(ytsAnimRes);

  const tvRaw =
    tvRes.status === 'fulfilled' && Array.isArray(tvRes.value) ? tvRes.value : [];
  const tvValid = tvRaw
    .filter((s: any) => s?.externals?.imdb && s?.image?.medium)
    .sort((a: any, b: any) => (b.weight || 0) - (a.weight || 0));
  const tvTrending = tvValid.slice(0, 16).map(normalizeTvMazeShow);
  const tvDrama = tvValid
    .filter((s: any) => Array.isArray(s.genres) && (s.genres.includes('Drama') || s.genres.includes('Crime')))
    .slice(0, 16)
    .map(normalizeTvMazeShow);

  const archDocs =
    archRes.status === 'fulfilled' && Array.isArray(archRes.value?.response?.docs)
      ? archRes.value.response.docs.map(normalizeArchiveDoc)
      : [];

  // Interleave trending movies + series for a vibrant homepage feed
  const trending: any[] = [];
  const seenTrend = new Set<string>();
  const pushUniqueTrend = (item: any) => {
    if (!item || seenTrend.has(item.id)) return;
    seenTrend.add(item.id);
    trending.push(item);
  };
  for (let i = 0; i < 18; i++) {
    if (ytsTrending[i]) pushUniqueTrend(ytsTrending[i]);
    if (mbSubjects[i]) pushUniqueTrend(mbSubjects[i]);
    if (tvTrending[i] && i % 2 === 0) pushUniqueTrend(tvTrending[i]);
  }

  const bannerCandidates = [...ytsTrending, ...mbSubjects, ...tvTrending].filter(
    (item) => item.backdrop || item.poster
  );
  const banners = bannerCandidates.slice(0, 6).map((item) => ({
    subjectId: item.subjectId || item.id,
    title: item.title,
    image: item.backdrop || item.poster,
  }));

  const shelves = [
    { opId: 'tv_series', title: 'Popular TV Series', items: tvTrending },
    { opId: 'genre_action', title: 'Top Action & Adventure', items: ytsAction },
    { opId: 'genre_sci-fi', title: 'Sci-Fi & Cyberpunk', items: ytsSciFi },
    { opId: 'tv_drama', title: 'Binge-Worthy Crime & Drama', items: tvDrama },
    { opId: 'genre_thriller', title: 'Edge-of-Seat Thrillers', items: ytsThriller },
    { opId: 'genre_comedy', title: 'Comedy Spotlight', items: ytsComedy },
    { opId: 'genre_horror', title: 'Midnight Horror', items: ytsHorror },
    { opId: 'genre_animation', title: 'Animated Features', items: ytsAnimation },
    { opId: 'archive_mp4', title: 'Direct MP4 Cinema Vault', items: archDocs },
  ].filter((s) => s.items.length > 0);

  if (trending.length === 0 && shelves.length === 0) {
    throw new Error('All catalog sources are currently unreachable');
  }

  const categories = [
    { opId: 'tv_series', title: 'TV Series', count: tvValid.length },
    { opId: 'genre_action', title: 'Action', count: 500 },
    { opId: 'genre_sci-fi', title: 'Sci-Fi', count: 500 },
    { opId: 'genre_thriller', title: 'Thriller', count: 500 },
    { opId: 'genre_comedy', title: 'Comedy', count: 500 },
    { opId: 'genre_drama', title: 'Drama', count: 500 },
    { opId: 'genre_horror', title: 'Horror', count: 500 },
    { opId: 'genre_animation', title: 'Animation', count: 500 },
    { opId: 'genre_crime', title: 'Crime', count: 500 },
    { opId: 'genre_adventure', title: 'Adventure', count: 500 },
    { opId: 'archive_mp4', title: 'Direct MP4', count: archDocs.length },
  ];

  return { banners, trending, shelves, categories };
}

async function loadHomePayload() {
  const [homeData, trendingData] = await Promise.all([
    fetchOmegaJson('MovieBox-pro-4?action=home', 6000),
    fetchOmegaJson('MovieBox-pro-4?action=trending', 6000),
  ]);

  const homePayload = homeData?.data || {};
  const trendingPayload = trendingData?.data || {};

  const banners = Array.isArray(homePayload.banners)
    ? homePayload.banners
        .filter((b: any) => b.subjectId && b.image)
        .map((b: any) => ({
          subjectId: String(b.subjectId),
          title: b.title || 'Featured Film',
          image: b.image,
        }))
    : [];

  const trending = Array.isArray(trendingPayload.items)
    ? trendingPayload.items.map(normalizeMovieBoxSubject)
    : [];

  const shelves = Array.isArray(homePayload.rows)
    ? homePayload.rows
        .filter(
          (r: any) =>
            Array.isArray(r.subjects) &&
            r.subjects.length > 0 &&
            !String(r.title || '').includes('Short Drama')
        )
        .slice(0, 20)
        .map((r: any) => ({
          opId: String(r.opId),
          title: cleanTitleForEmoji(String(r.title || 'Collection')),
          items: r.subjects.map(normalizeMovieBoxSubject),
        }))
    : [];

  const categories = Array.isArray(homePayload.categories)
    ? homePayload.categories
        .filter(
          (c: any) =>
            c.type === 'SUBJECTS_MOVIE' &&
            Number(c.count) > 0 &&
            !String(c.title || '').includes('Short')
        )
        .map((c: any) => ({
          opId: String(c.opId),
          title: cleanTitleForEmoji(String(c.title)),
          count: Number(c.count) || 0,
        }))
    : [];

  if (trending.length === 0 && shelves.length === 0) {
    return await loadFallbackHomePayload();
  }

  return { banners, trending, shelves, categories };
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // Warm the home cache immediately in background
  withCache('home', 10 * 60 * 1000, loadHomePayload).catch(() => {});

  // 1. Home Discovery Feed (Cached 10 min)
  app.get('/api/lyrify/home', async (_req, res) => {
    try {
      const payload = await withCache('home', 10 * 60 * 1000, loadHomePayload);
      res.json(payload);
    } catch (err: any) {
      res.status(502).json({
        error: 'Unable to load cinema catalog right now.',
        details: err?.message || 'Upstream error',
      });
    }
  });

  // 2. Category Shelf Fetch (Cached 10 min, with resilient fallback)
  app.get('/api/lyrify/category', async (req, res) => {
    const opId = String(req.query.opId || '').trim();
    const page = Number(req.query.page) || 1;
    if (!opId) {
      res.status(400).json({ error: 'Missing opId' });
      return;
    }
    try {
      const result = await withCache(
        `cat:v2:${opId}:${page}`,
        10 * 60 * 1000,
        async () => {
          if (opId === 'tv_series' || opId === 'tv_drama') {
            const tvRaw = await fetchJson(
              `${TVMAZE_BASE}/shows?page=${Math.max(0, page - 1)}`,
              6500
            );
            const list = (Array.isArray(tvRaw) ? tvRaw : [])
              .filter((s: any) => s?.externals?.imdb && s?.image?.medium)
              .filter((s: any) =>
                opId === 'tv_drama'
                  ? Array.isArray(s.genres) &&
                    (s.genres.includes('Drama') || s.genres.includes('Crime'))
                  : true
              )
              .sort((a: any, b: any) => (b.weight || 0) - (a.weight || 0))
              .slice(0, 32)
              .map(normalizeTvMazeShow);
            return { items: list };
          }

          if (opId === 'archive_mp4') {
            const arch = await fetchJson(
              `https://archive.org/advancedsearch.php?q=mediatype:movies+AND+format:%22MPEG4%22+AND+collection:(feature_films+OR+classic_tv)+AND+downloads:[15000+TO+*]&fl[]=identifier,title,year,downloads,description&sort[]=downloads+desc&rows=32&page=${page}&output=json`,
              6500
            );
            const docs = Array.isArray(arch?.response?.docs) ? arch.response.docs : [];
            return { items: docs.map(normalizeArchiveDoc) };
          }

          if (opId.startsWith('genre_')) {
            const genre = opId.replace('genre_', '');
            const yts = await fetchJson(
              `${YTS_API_BASE}/list_movies.json?genre=${encodeURIComponent(genre)}&sort_by=rating&limit=32&page=${page}`,
              6500
            );
            const movies = Array.isArray(yts?.data?.movies) ? yts.data.movies : [];
            return { items: movies.map(normalizeYtsMovie) };
          }

          const data = await fetchOmegaJson(
            `MovieBox-pro-4?action=category&opId=${encodeURIComponent(opId)}&page=${page}`,
            6500
          );
          const rawItems =
            data?.data?.items || data?.data?.subjects || data?.items || [];
          const items = Array.isArray(rawItems)
            ? rawItems.map(normalizeMovieBoxSubject)
            : [];
          if (items.length > 0) return { items };

          const ytsFallback = await fetchJson(
            `${YTS_API_BASE}/list_movies.json?sort_by=download_count&limit=24&page=${page}`,
            6500
          ).catch(() => null);
          const movies = Array.isArray(ytsFallback?.data?.movies)
            ? ytsFallback.data.movies
            : [];
          return { items: movies.map(normalizeYtsMovie) };
        }
      );
      res.json(result);
    } catch (err: any) {
      res.status(502).json({ error: err?.message || 'Category load failed' });
    }
  });

  // 3. Unified Multi-Provider Search (Cached 5 min, with direct fallback sources)
  app.get('/api/lyrify/search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    const provider = String(req.query.provider || 'all').toLowerCase();
    if (!q) {
      res.json({ items: [] });
      return;
    }

    try {
      const result = await withCache(
        `search:v2:${provider}:${q.toLowerCase()}`,
        5 * 60 * 1000,
        async () => {
          const wantMovieBox = provider === 'all' || provider === 'moviebox';
          const wantYts = provider === 'all' || provider === 'yts';
          const wantArchive = provider === 'all' || provider === 'archive';
          const wantMoviesFull =
            provider === 'all' ||
            provider === 'archive' ||
            provider === 'yts' ||
            provider === 'cinesubz';

          const mfProvider =
            provider === 'archive' || provider === 'yts' || provider === 'cinesubz'
              ? provider
              : 'all';

          const [mbData, mfData, ytsDirect, tvDirect, archDirect] = await Promise.all([
            wantMovieBox
              ? (async () => {
                  const mb4 = await fetchOmegaJson(
                    `MovieBox-pro-4?action=search&query=${encodeURIComponent(q)}`,
                    6500
                  );
                  if (Array.isArray(mb4?.data?.items) && mb4.data.items.length > 0) {
                    return mb4;
                  }
                  return fetchOmegaJson(
                    `MovieBox-pro-3?action=search&query=${encodeURIComponent(q)}`,
                    6500
                  );
                })()
              : Promise.resolve(null),
            wantMoviesFull
              ? fetchOmegaJson(
                  `MoviesFull?action=search&q=${encodeURIComponent(q)}&provider=${encodeURIComponent(mfProvider)}`,
                  7500
                )
              : Promise.resolve(null),
            wantYts || provider === 'moviebox'
              ? fetchJson(
                  `${YTS_API_BASE}/list_movies.json?query_term=${encodeURIComponent(q)}&limit=18`,
                  5500
                ).catch(() => null)
              : Promise.resolve(null),
            wantMovieBox
              ? fetchJson(
                  `${TVMAZE_BASE}/search/shows?q=${encodeURIComponent(q)}`,
                  5500
                ).catch(() => null)
              : Promise.resolve(null),
            wantArchive
              ? fetchJson(
                  `https://archive.org/advancedsearch.php?q=mediatype:movies+AND+format:%22MPEG4%22+AND+title:(${encodeURIComponent(q)})&fl[]=identifier,title,year,downloads,description&sort[]=downloads+desc&rows=14&page=1&output=json`,
                  5500
                ).catch(() => null)
              : Promise.resolve(null),
          ]);

          const results: any[] = [];
          const seenIds = new Set<string>();
          const pushItem = (item: any) => {
            if (!item || !item.id || seenIds.has(item.id)) return;
            seenIds.add(item.id);
            results.push(item);
          };

          const mbItems = mbData?.data?.items || [];
          if (Array.isArray(mbItems)) {
            for (const s of mbItems) pushItem(normalizeMovieBoxSubject(s));
          }

          const ytsMovies = Array.isArray(ytsDirect?.data?.movies)
            ? ytsDirect.data.movies
            : [];
          for (const m of ytsMovies) pushItem(normalizeYtsMovie(m));

          const tvShows = Array.isArray(tvDirect) ? tvDirect : [];
          for (const entry of tvShows.slice(0, 12)) {
            if (entry?.show?.externals?.imdb && entry?.show?.image?.medium) {
              pushItem(normalizeTvMazeShow(entry.show));
            }
          }

          const archDocs = Array.isArray(archDirect?.response?.docs)
            ? archDirect.response.docs
            : [];
          for (const doc of archDocs) pushItem(normalizeArchiveDoc(doc));

          const mfItems = mfData?.results || [];
          if (Array.isArray(mfItems)) {
            for (const r of mfItems) {
              if (r.provider === 'yts') {
                pushItem({
                  id: `yts_${r.imdb || r.title}_${r.year || ''}`,
                  sourceKind: 'yts',
                  pageUrl: r.url,
                  imdb: r.imdb || null,
                  title: r.title || 'Untitled',
                  year: r.year || null,
                  rating: r.rating || null,
                  runtime: r.runtime || null,
                  genres: Array.isArray(r.genres) ? r.genres : [],
                  poster: r.poster || null,
                  backdrop: r.poster || null,
                  torrents: Array.isArray(r.torrents) ? r.torrents : [],
                });
              } else if (r.provider === 'archive') {
                pushItem({
                  id: `archive_${r.identifier}`,
                  sourceKind: 'archive',
                  identifier: r.identifier,
                  pageUrl: r.url,
                  title: r.title || r.identifier,
                  year: r.year || null,
                  rating: null,
                  runtime: null,
                  genres: ['Direct MP4 Vault'],
                  poster: `https://archive.org/services/img/${encodeURIComponent(r.identifier)}`,
                  backdrop: null,
                  downloadsCount: r.downloads_count || null,
                });
              } else {
                pushItem({
                  id: `mf_${r.url || r.title}`,
                  sourceKind: 'archive',
                  pageUrl: r.url,
                  title: r.title || 'Untitled',
                  year: r.year || null,
                  poster: r.poster || null,
                  genres: [r.provider || 'Vault'],
                });
              }
            }
          }
          return { items: results };
        }
      );

      res.json(result);
    } catch (err: any) {
      res.status(502).json({ error: err?.message || 'Search failed' });
    }
  });

function getUpstreamHeaders(targetUrl: string): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  };
  try {
    const host = new URL(targetUrl).hostname.toLowerCase();
    if (
      host.includes('hakunaymatata') ||
      host.includes('aoneroom') ||
      host.includes('moviebox')
    ) {
      headers.Referer = 'https://movieboxhd.net/';
      headers.Origin = 'https://movieboxhd.net';
    }
  } catch {
    // Ignore invalid URL parsing here; validated separately
  }
  return headers;
}

const PREFERRED_CLOUD_SERVERS: Array<{ host: string; label: string }> = [
  { host: 'player.vidcine.net', label: 'Main · Server 3' },
  { host: '111movies.net', label: 'Server 1' },
  { host: 'vidrock.net', label: 'Server 2' },
];

const BACKUP_CLOUD_HOSTS = ['vidsrc.sh', 'vidfast.vc', 'vidapi.ru', 'mapplee.com'];

function pickThreeWorkingServers(
  rawServers: any[]
): Array<{ name: string; host: string; embed: string }> {
  const live = (Array.isArray(rawServers) ? rawServers : []).filter(
    (sv: any) => sv && sv.embed && sv.status === 'live'
  );
  const picked: Array<{ name: string; host: string; embed: string }> = [];
  const usedHosts = new Set<string>();

  for (const pref of PREFERRED_CLOUD_SERVERS) {
    const found = live.find(
      (sv: any) =>
        String(sv.host || '').toLowerCase() === pref.host ||
        String(sv.embed || '').toLowerCase().includes(pref.host)
    );
    if (found && !usedHosts.has(pref.host)) {
      usedHosts.add(pref.host);
      picked.push({
        name: pref.label,
        host: found.host || pref.host,
        embed: found.embed,
      });
    }
  }

  for (const host of BACKUP_CLOUD_HOSTS) {
    if (picked.length >= 3) break;
    const found = live.find(
      (sv: any) => String(sv.host || '').toLowerCase() === host && !usedHosts.has(host)
    );
    if (found) {
      usedHosts.add(host);
      picked.push({
        name: picked.length === 0 ? 'Main Server' : `Server ${picked.length}`,
        host: found.host || host,
        embed: found.embed,
      });
    }
  }

  return picked.slice(0, 3);
}

interface DownloadJob {
  dlId: string;
  title: string;
  quality: string;
  filename: string;
  status: 'connecting' | 'downloading' | 'completed' | 'cancelled' | 'failed';
  bytesDownloaded: number;
  totalBytes: number | null;
  speedBytesPerSec: number;
  startedAt: number;
  updatedAt: number;
  error?: string;
}

const downloadJobs = new Map<string, DownloadJob>();

function setDownloadJob(job: DownloadJob) {
  if (downloadJobs.size > 200) {
    const cutoff = Date.now() - 45 * 60 * 1000;
    for (const [k, v] of downloadJobs.entries()) {
      if (v.updatedAt < cutoff) downloadJobs.delete(k);
    }
    if (downloadJobs.size > 200) {
      const oldest = downloadJobs.keys().next().value;
      if (oldest) downloadJobs.delete(oldest);
    }
  }
  downloadJobs.set(job.dlId, job);
}

async function fetchMovieBoxSources(
  subjectId: string,
  se: number,
  ep: number,
  timeoutMs = 7500
): Promise<{ qualities: any[]; subtitles: any[]; title?: string }> {
  if (!subjectId || subjectId.startsWith('tvmaze_')) {
    return { qualities: [], subtitles: [] };
  }

  return new Promise((resolve) => {
    let settled = false;
    let remaining = 2;
    let fallbackResult: { qualities: any[]; subtitles: any[]; title?: string } = {
      qualities: [],
      subtitles: [],
    };

    const handleCandidate = (
      rawQuals: any[],
      rawSubs: any[],
      title?: string
    ) => {
      remaining -= 1;
      if (settled) return;
      if (rawQuals.length > 0) {
        settled = true;
        resolve({ qualities: rawQuals, subtitles: rawSubs, title });
        return;
      }
      if (!fallbackResult.title && title) {
        fallbackResult.title = title;
      }
      if (rawSubs.length > 0 && fallbackResult.subtitles.length === 0) {
        fallbackResult.subtitles = rawSubs;
      }
      if (remaining <= 0) {
        settled = true;
        resolve(fallbackResult);
      }
    };

    fetchOmegaJson(
      `MovieBox-pro-4?action=sources&subjectId=${encodeURIComponent(subjectId)}&se=${se}&ep=${ep}`,
      timeoutMs
    ).then((mb4) => {
      handleCandidate(
        Array.isArray(mb4?.data?.qualities) ? mb4.data.qualities : [],
        Array.isArray(mb4?.data?.subtitles) ? mb4.data.subtitles : [],
        mb4?.data?.title
      );
    });

    fetchOmegaJson(
      `MovieBox-pro-3?action=sources&subjectId=${encodeURIComponent(subjectId)}&se=${se}&ep=${ep}`,
      timeoutMs
    ).then((mb3) => {
      handleCandidate(
        Array.isArray(mb3?.qualities) ? mb3.qualities : [],
        Array.isArray(mb3?.subtitles) ? mb3.subtitles : [],
        mb3?.title
      );
    });
  });
}

function mapMovieBoxQualities(
  rawQualities: any[],
  title: string,
  subjectId: string,
  isTvShow: boolean,
  season: number,
  episode: number
) {
  return rawQualities
    .filter((q: any) => q && (q.directUrl || q.streamUrl || q.proxyDownload || q.proxyStream))
    .map((q: any) => {
      const upstreamStream = q.directUrl || q.streamUrl || q.proxyStream || q.proxyDownload;
      const upstreamDl = q.directUrl || q.streamUrl || q.proxyDownload || q.proxyStream;
      const baseName = sanitizeFilename(
        `${title}_${isTvShow ? `S${season}E${episode}_` : ''}${q.quality || 'HD'}`
      );
      return {
        quality: q.quality || 'HD',
        format: q.format || 'mp4',
        sizeBytes: Number(q.size) || undefined,
        sizeLabel: formatBytes(q.size),
        streamUrl: `/api/lyrify/stream?url=${encodeURIComponent(upstreamStream)}`,
        redirectUrl: q.redirectStream || undefined,
        downloadUrl: `/api/lyrify/download?url=${encodeURIComponent(upstreamDl)}&filename=${encodeURIComponent(baseName)}.mp4&subjectId=${encodeURIComponent(subjectId)}&se=${season}&ep=${episode}&quality=${encodeURIComponent(q.quality || 'HD')}`,
        rawUrl: q.directUrl || q.streamUrl,
      };
    });
}

async function resolveMovieBoxCandidatesByTitle(
  title: string,
  isTvShow: boolean,
  season = 1,
  episode = 1
): Promise<{ subjectId: string | null; qualities: any[]; subtitles: any[] }> {
  const clean = String(title || '').trim();
  if (!clean || isOmegaSuspended()) {
    return { subjectId: null, qualities: [], subtitles: [] };
  }
  let searchRes = await fetchOmegaJson(
    `MovieBox-pro-4?action=search&query=${encodeURIComponent(clean)}`,
    5500
  );
  if (!Array.isArray(searchRes?.data?.items) || searchRes.data.items.length === 0) {
    searchRes = await fetchOmegaJson(
      `MovieBox-pro-3?action=search&query=${encodeURIComponent(clean)}`,
      5500
    );
  }
  const items = Array.isArray(searchRes?.data?.items) ? searchRes.data.items : [];
  if (items.length === 0) {
    return { subjectId: null, qualities: [], subtitles: [] };
  }
  const lower = clean.toLowerCase();
  const desiredType = isTvShow ? 2 : 1;
  const best =
    items.find(
      (x: any) =>
        Number(x.subjectType) === desiredType &&
        String(x.title || '').toLowerCase() === lower
    ) ||
    items.find((x: any) => Number(x.subjectType) === desiredType) ||
    items[0];
  if (!best?.subjectId) {
    return { subjectId: null, qualities: [], subtitles: [] };
  }
  const subId = String(best.subjectId);
  const src = await fetchMovieBoxSources(subId, season, episode, 7000);
  return { subjectId: subId, qualities: src.qualities, subtitles: src.subtitles };
}

async function resolveFreshMovieBoxUrls(
  subjectId: string,
  se: number,
  ep: number,
  preferredQuality: string
): Promise<string[]> {
  if (!subjectId || subjectId.startsWith('tvmaze_')) return [];
  const { qualities: list } = await fetchMovieBoxSources(subjectId, se, ep, 8000);
  if (list.length === 0) return [];
  const target = preferredQuality.toLowerCase();
  const match =
    list.find((q) => String(q.quality || '').toLowerCase() === target) || list[0];
  const candidates: string[] = [];
  if (match?.directUrl) candidates.push(match.directUrl);
  if (match?.streamUrl && match.streamUrl !== match.directUrl) {
    candidates.push(match.streamUrl);
  }
  if (match?.proxyDownload) candidates.push(match.proxyDownload);
  if (match?.redirectStream) {
    try {
      const mirrorParam = new URL(match.redirectStream).searchParams.get('mirrors');
      if (mirrorParam) candidates.push(mirrorParam);
    } catch {
      // Ignore malformed redirectStream
    }
  }
  return candidates.filter((u) => isAllowedUpstreamUrl(u));
}

async function resolveCloudServersForTitle(
  title: string,
  isTvShow: boolean,
  season: number,
  episode: number,
  knownImdb?: string | null
): Promise<{
  servers: Array<{ name: string; host: string; embed: string }>;
  tmdbSeasons: Array<{ se: number; maxEp: number }>;
}> {
  let mappedServers: Array<{ name: string; host: string; embed: string }> = [];
  let tmdbSeasons: Array<{ se: number; maxEp: number }> = [];

  if (title && !isOmegaSuspended()) {
    const tmdbRes = await fetchOmegaJson(
      `TMDB?action=search&query=${encodeURIComponent(title)}`,
      3500
    );
    const candidates = Array.isArray(tmdbRes?.data?.results)
      ? tmdbRes.data.results
      : [];
    const preferredType = isTvShow ? 'tv' : 'movie';
    const match =
      candidates.find((c: any) => c.type === preferredType) || candidates[0];
    if (match?.id) {
      const isMatchedTv = match.type === 'tv' || isTvShow;
      const sfUrl = isMatchedTv
        ? `SFlix?action=sources&id=${match.id}&type=tv&season=${season}&episode=${episode}`
        : `SFlix?action=sources&id=${match.id}&type=movie`;

      const [sfRes, tmdbDetail] = await Promise.all([
        fetchOmegaJson(sfUrl, 3500),
        isMatchedTv
          ? fetchOmegaJson(`TMDB?action=detail&type=tv&id=${match.id}`, 3500)
          : Promise.resolve(null),
      ]);

      const rawServers = Array.isArray(sfRes?.servers) ? sfRes.servers : [];
      mappedServers = pickThreeWorkingServers(rawServers);

      const tmdbSeasonsRaw = tmdbDetail?.data?.details?.seasons;
      if (Array.isArray(tmdbSeasonsRaw)) {
        tmdbSeasons = tmdbSeasonsRaw
          .filter(
            (s: any) => Number(s.season_number) > 0 && Number(s.episode_count) > 0
          )
          .map((s: any) => ({
            se: Number(s.season_number),
            maxEp: Number(s.episode_count),
          }));
      }
    }
  }

  if (mappedServers.length === 0) {
    const imdbCode = knownImdb || (await resolveImdbId(title, isTvShow));
    if (imdbCode) {
      mappedServers = buildThreeCloudServers(imdbCode, isTvShow, season, episode);
    }
  }

  if (isTvShow && tmdbSeasons.length === 0 && title) {
    const tvShow = await fetchJson(
      `${TVMAZE_BASE}/singlesearch/shows?q=${encodeURIComponent(title)}&embed=seasons`,
      5000
    ).catch(() => null);
    const rawSeasons = tvShow?._embedded?.seasons;
    if (Array.isArray(rawSeasons)) {
      tmdbSeasons = rawSeasons
        .filter((s: any) => Number(s.number) > 0 && Number(s.episodeOrder) > 0)
        .map((s: any) => ({
          se: Number(s.number),
          maxEp: Number(s.episodeOrder),
        }));
    }
  }

  return { servers: mappedServers, tmdbSeasons };
}

// 4. Fast Detail + Direct Streams (with resilient fallbacks across Archive, YTS, TVMaze, MovieBox BFF)
  app.get('/api/lyrify/detail', async (req, res) => {
    const sourceKind = String(req.query.sourceKind || 'moviebox');
    const subjectId = String(req.query.subjectId || '');
    const identifier = String(req.query.identifier || '');
    const pageUrl = String(req.query.pageUrl || '');
    const fallbackTitle = String(req.query.title || '').trim();
    const fallbackType = Number(req.query.subjectType) || 1;
    const knownImdb = String(req.query.imdb || '').trim() || null;
    const season = Number(req.query.se) || 1;
    const episode = Number(req.query.ep) || 1;

    const cacheKey = `detail:v4:${sourceKind}:${subjectId}:${identifier}:${pageUrl}:${fallbackType}:${knownImdb || ''}:${season}:${episode}`;

    try {
      const payload = await withCache(cacheKey, 5 * 60 * 1000, async () => {
        if (sourceKind === 'archive') {
          const dlPath = identifier
            ? `MoviesFull?action=download&provider=archive&identifier=${encodeURIComponent(identifier)}`
            : `MoviesFull?action=download&url=${encodeURIComponent(pageUrl)}`;
          const mf = await fetchOmegaJson(dlPath, 6000);
          let d = mf?.data || null;

          // Fallback directly to archive.org/metadata/<identifier>
          let archiveId = identifier;
          if (!archiveId && pageUrl.includes('/details/')) {
            archiveId = pageUrl.split('/details/')[1]?.split(/[/?#]/)[0] || '';
          }

          if (!d?.downloads && archiveId) {
            const meta = await fetchJson(
              `https://archive.org/metadata/${encodeURIComponent(archiveId)}`,
              7000
            ).catch(() => null);
            const files = Array.isArray(meta?.files) ? meta.files : [];
            const titleMeta = Array.isArray(meta?.metadata?.title)
              ? meta.metadata.title[0]
              : meta?.metadata?.title;
            d = {
              identifier: archiveId,
              title: titleMeta || fallbackTitle || archiveId,
              url: `https://archive.org/details/${encodeURIComponent(archiveId)}`,
              downloads: files.map((f: any) => ({
                name: f.name,
                format: f.format,
                size: f.size,
                download_url: `https://archive.org/download/${encodeURIComponent(archiveId)}/${encodeURIComponent(String(f.name || '')).replace(/%2F/g, '/')}`,
              })),
            };
          }

          d = d || {};
          const downloads = Array.isArray(d.downloads) ? d.downloads : [];
          const videoDownloads = downloads.filter((f: any) => {
            if (!f.proxyStream && !f.download_url) return false;
            const fmt = String(f.format || '').toLowerCase();
            const nm = String(f.name || '').toLowerCase();
            return (
              fmt.includes('mp4') ||
              fmt.includes('mpeg4') ||
              fmt.includes('h.264') ||
              /\.(mp4|m4v|mkv|webm)$/i.test(nm)
            );
          });
          const chosenDownloads =
            videoDownloads.length > 0
              ? videoDownloads
              : downloads.filter((f: any) => f.download_url);

          const qualities = chosenDownloads
            .filter((f: any) => f.proxyStream || f.download_url)
            .map((f: any, idx: number) => {
              const upstreamStream = f.download_url || f.proxyStream;
              const upstreamDl = f.download_url || f.proxyDownload;
              const label = f.format || f.name || `File ${idx + 1}`;
              const cleanBase = sanitizeFilename(
                String(f.name || d.title || 'archive_film').replace(/\.(ia\.)?mp4$/i, '')
              );
              return {
                quality: label.length > 18 ? label.slice(0, 18) : label,
                format: 'mp4',
                sizeBytes: Number(f.size) || undefined,
                sizeLabel: formatBytes(f.size),
                streamUrl: `/api/lyrify/stream?url=${encodeURIComponent(upstreamStream)}`,
                downloadUrl: `/api/lyrify/download?url=${encodeURIComponent(upstreamDl)}&filename=${encodeURIComponent(cleanBase)}.mp4`,
                rawUrl: f.download_url,
              };
            });

          return {
            item: {
              id: `archive_${archiveId || d.identifier || d.title}`,
              sourceKind: 'archive',
              identifier: archiveId || d.identifier,
              pageUrl: d.url || pageUrl,
              title: d.title || archiveId || fallbackTitle || 'Archive Film',
              poster: archiveId
                ? `https://archive.org/services/img/${encodeURIComponent(archiveId)}`
                : null,
              genres: ['Direct MP4 Vault'],
            },
            isTvShow: false,
            seasons: [],
            cast: [],
            qualities,
            subtitles: [],
            archiveFiles: qualities,
          };
        }

        if (sourceKind === 'yts') {
          const mf = await fetchOmegaJson(
            `MoviesFull?action=download&provider=yts&url=${encodeURIComponent(pageUrl)}`,
            5500
          );
          let d = mf?.data || null;
          let ytsMovie: any = null;

          if (!d) {
            if (subjectId && /^\d+$/.test(subjectId)) {
              const ytsRes = await fetchJson(
                `${YTS_API_BASE}/movie_details.json?movie_id=${encodeURIComponent(subjectId)}&with_cast=true`,
                6000
              ).catch(() => null);
              ytsMovie = ytsRes?.data?.movie || null;
            }
            if (!ytsMovie && (knownImdb || fallbackTitle)) {
              const term = knownImdb || fallbackTitle;
              const ytsSearch = await fetchJson(
                `${YTS_API_BASE}/list_movies.json?query_term=${encodeURIComponent(term)}&limit=3`,
                6000
              ).catch(() => null);
              ytsMovie = ytsSearch?.data?.movies?.[0] || null;
            }
          }

          const titleFinal =
            d?.title || ytsMovie?.title_english || ytsMovie?.title || fallbackTitle || 'YTS Release';
          const imdbCode = knownImdb || ytsMovie?.imdb_code || (await resolveImdbId(titleFinal, false));
          const torrents = Array.isArray(d?.torrents)
            ? mapYtsTorrents(d.torrents, titleFinal)
            : Array.isArray(ytsMovie?.torrents)
            ? mapYtsTorrents(ytsMovie.torrents, ytsMovie.title_long || titleFinal)
            : [];
          const cast = Array.isArray(ytsMovie?.cast)
            ? ytsMovie.cast.slice(0, 8).map((c: any) => ({
                name: c.name || 'Cast Member',
                character: c.character_name || '',
                avatar: c.url_small_image || null,
              }))
            : [];
          const [cloudServers, mbFallback] = await Promise.all([
            Promise.resolve(buildThreeCloudServers(imdbCode, false, 1, 1)),
            resolveMovieBoxCandidatesByTitle(titleFinal, false, 1, 1),
          ]);
          const mp4Qualities = mapMovieBoxQualities(
            mbFallback.qualities,
            titleFinal,
            mbFallback.subjectId || '',
            false,
            1,
            1
          );
          const subtitles = (mbFallback.subtitles || [])
            .filter((sub: any) => sub.url)
            .map((sub: any) => ({
              lang: sub.lan || sub.lang || 'en',
              label: sub.lanName || sub.label || sub.lan || 'English',
              url: `/api/lyrify/subtitle?url=${encodeURIComponent(sub.url)}`,
            }));

          return {
            item: ytsMovie
              ? normalizeYtsMovie(ytsMovie)
              : {
                  id: `yts_${titleFinal || pageUrl}`,
                  sourceKind: 'yts',
                  pageUrl: d?.url || pageUrl,
                  imdb: imdbCode,
                  title: titleFinal,
                  poster: d?.poster || null,
                  genres: ['YTS Cinema'],
                },
            isTvShow: false,
            seasons: [],
            cast,
            qualities: mp4Qualities,
            subtitles,
            torrents,
            sflixServers: cloudServers,
          };
        }

        // TVMaze Series Detail (fast & full Season/Episode/Cast + 3 Streaming Servers + MovieBox MP4 fallback)
        if (subjectId.startsWith('tvmaze_')) {
          const tvId = subjectId.replace('tvmaze_', '');
          const show = await fetchJson(
            `${TVMAZE_BASE}/shows/${encodeURIComponent(tvId)}?embed[]=seasons&embed[]=cast`,
            6500
          ).catch(() => null);

          if (show?.id) {
            const rawSeasons = Array.isArray(show._embedded?.seasons)
              ? show._embedded.seasons
              : [];
            let seasons = rawSeasons
              .filter((s: any) => Number(s.number) > 0)
              .map((s: any) => ({
                se: Number(s.number),
                maxEp: Number(s.episodeOrder) || 10,
              }));

            if (seasons.length === 0) {
              const eps = await fetchJson(
                `${TVMAZE_BASE}/shows/${encodeURIComponent(tvId)}/episodes`,
                5500
              ).catch(() => []);
              const bySe = new Map<number, number>();
              if (Array.isArray(eps)) {
                for (const ep of eps) {
                  const seNum = Number(ep.season) || 1;
                  bySe.set(seNum, Math.max(bySe.get(seNum) || 0, Number(ep.number) || 1));
                }
              }
              seasons = Array.from(bySe.entries()).map(([se, maxEp]) => ({ se, maxEp }));
            }

            const item = normalizeTvMazeShow(show);
            const [imdbCode, mbFallback] = await Promise.all([
              item.imdb || knownImdb ? Promise.resolve(item.imdb || knownImdb) : resolveImdbId(item.title, true),
              resolveMovieBoxCandidatesByTitle(item.title, true, season, episode),
            ]);
            const cast = Array.isArray(show._embedded?.cast)
              ? show._embedded.cast.slice(0, 8).map((c: any) => ({
                  name: c.person?.name || 'Cast Member',
                  character: c.character?.name || '',
                  avatar: c.person?.image?.medium || null,
                }))
              : [];
            const cloudServers = buildThreeCloudServers(imdbCode, true, season, episode);
            const mp4Qualities = mapMovieBoxQualities(
              mbFallback.qualities,
              item.title,
              mbFallback.subjectId || subjectId,
              true,
              season,
              episode
            );
            const subtitles = (mbFallback.subtitles || [])
              .filter((sub: any) => sub.url)
              .map((sub: any) => ({
                lang: sub.lan || sub.lang || 'en',
                label: sub.lanName || sub.label || sub.lan || 'English',
                url: `/api/lyrify/subtitle?url=${encodeURIComponent(sub.url)}`,
              }));

            return {
              item: {
                ...item,
                subjectId: mbFallback.subjectId || item.subjectId,
                imdb: imdbCode,
              },
              isTvShow: true,
              seasons,
              cast,
              qualities: mp4Qualities,
              subtitles,
              sflixServers: cloudServers,
            };
          }
        }

        // MovieBox detail + parallel MB4/MB3 sources + cloud servers
        const [omegaDetail, directMbDetail, sourcesRes, cloudResolved] = await Promise.all([
          subjectId
            ? fetchOmegaJson(
                `MovieBox-pro-3?action=detail&subjectId=${encodeURIComponent(subjectId)}`,
                6000
              )
            : Promise.resolve(null),
          subjectId
            ? fetchJson(
                `${AONEROOM_BASE}/subject/detail?subjectId=${encodeURIComponent(subjectId)}`,
                5000,
                AONEROOM_HEADERS
              ).catch(() => null)
            : Promise.resolve(null),
          subjectId
            ? fetchMovieBoxSources(subjectId, season, episode, 8500)
            : Promise.resolve({ qualities: [], subtitles: [], title: undefined as string | undefined }),
          resolveCloudServersForTitle(
            fallbackTitle,
            fallbackType === 2,
            season,
            episode,
            knownImdb
          ),
        ]);

        const detailData = omegaDetail?.data || directMbDetail?.data || {};
        const subject = detailData.subject || {};
        const item = subject.subjectId
          ? normalizeMovieBoxSubject(subject)
          : {
              id: `mb_${subjectId}`,
              sourceKind: 'moviebox' as const,
              subjectId,
              subjectType: fallbackType,
              imdb: knownImdb,
              title: sourcesRes?.title || fallbackTitle || 'Film',
            };

        let seasons: Array<{ se: number; maxEp: number; resolutions?: any[] }> = [];
        if (
          Array.isArray(detailData.resource?.seasons) &&
          detailData.resource.seasons.length > 0
        ) {
          seasons = detailData.resource.seasons.map((s: any) => ({
            se: Number(s.se) || 1,
            maxEp: Number(s.maxEp) || 1,
            resolutions: s.resolutions || [],
          }));
        } else if (Array.isArray(detailData.seasons) && detailData.seasons.length > 0) {
          seasons = detailData.seasons.map((s: any) => ({
            se: Number(s.season ?? s.se) || 1,
            maxEp: Number(s.episodeCount ?? s.maxEp) || 1,
          }));
        }

        const isTvShow =
          item.subjectType === 2 ||
          fallbackType === 2 ||
          Boolean(detailData.isTvShow) ||
          seasons.length > 1 ||
          (seasons[0]?.maxEp || 0) > 1;

        let cloudData = cloudResolved;
        if (
          (cloudData.servers.length === 0 || (isTvShow && seasons.length === 0 && cloudData.tmdbSeasons.length === 0)) &&
          item.title &&
          item.title !== 'Film'
        ) {
          cloudData = await resolveCloudServersForTitle(
            item.title,
            isTvShow,
            season,
            episode,
            knownImdb
          );
        }

        if (seasons.length === 0 && cloudData.tmdbSeasons.length > 0) {
          seasons = cloudData.tmdbSeasons;
        }

        const cast = Array.isArray(detailData.stars)
          ? detailData.stars.slice(0, 8).map((st: any) => ({
              name: st.name || 'Cast Member',
              character: st.character || '',
              avatar: st.avatarUrl || null,
            }))
          : [];

        const rawQualities = Array.isArray(sourcesRes?.qualities)
          ? sourcesRes.qualities
          : [];

        const qualities = mapMovieBoxQualities(
          rawQualities,
          item.title,
          subjectId,
          isTvShow,
          season,
          episode
        );

        const rawSubs = Array.isArray(sourcesRes?.subtitles) ? sourcesRes.subtitles : [];
        const subtitles = rawSubs
          .filter((sub: any) => sub.url)
          .map((sub: any) => ({
            lang: sub.lan || sub.lang || 'en',
            label: sub.lanName || sub.label || sub.lan || 'English',
            url: `/api/lyrify/subtitle?url=${encodeURIComponent(sub.url)}`,
          }));

        return {
          item,
          isTvShow,
          seasons,
          cast,
          qualities,
          subtitles,
          sflixServers: cloudData.servers,
        };
      });

      if (
        sourceKind === 'moviebox' &&
        Array.isArray(payload.qualities) &&
        payload.qualities.length === 0 &&
        (!Array.isArray(payload.sflixServers) || payload.sflixServers.length === 0)
      ) {
        cache.delete(cacheKey);
      }

      res.json(payload);
    } catch (err: any) {
      res.status(502).json({ error: err?.message || 'Failed to load film details' });
    }
  });

  // 5. Fast Episode Sources Switcher (Parallel MP4 + 3 Working Servers, Cached 5 min)
  app.get('/api/lyrify/sources', async (req, res) => {
    const subjectId = String(req.query.subjectId || '');
    const title = String(req.query.title || 'Series');
    const knownImdb = String(req.query.imdb || '').trim() || null;
    const season = Number(req.query.se) || 1;
    const episode = Number(req.query.ep) || 1;
    if (!subjectId && !knownImdb && !title) {
      res.status(400).json({ error: 'Missing subjectId' });
      return;
    }

    const cacheKey = `src:v6:${subjectId}:${knownImdb || title}:${season}:${episode}`;
    try {
      const payload = await withCache(
        cacheKey,
        5 * 60 * 1000,
        async () => {
          const isTvMaze = subjectId.startsWith('tvmaze_');
          const [mbRes, cloudRes] = await Promise.all([
            !isTvMaze && subjectId
              ? fetchMovieBoxSources(subjectId, season, episode, 8500)
              : resolveMovieBoxCandidatesByTitle(title, true, season, episode),
            resolveCloudServersForTitle(title, true, season, episode, knownImdb),
          ]);

          const effectiveSubId = (mbRes as any)?.subjectId || subjectId;
          const rawQualities = Array.isArray(mbRes?.qualities)
            ? mbRes.qualities
            : [];
          const qualities = mapMovieBoxQualities(
            rawQualities,
            title,
            effectiveSubId,
            true,
            season,
            episode
          );

          const rawSubs = Array.isArray(mbRes?.subtitles) ? mbRes.subtitles : [];
          const subtitles = rawSubs
            .filter((sub: any) => sub.url)
            .map((sub: any) => ({
              lang: sub.lan || sub.lang || 'en',
              label: sub.lanName || sub.label || sub.lan || 'English',
              url: `/api/lyrify/subtitle?url=${encodeURIComponent(sub.url)}`,
            }));

          return { qualities, subtitles, sflixServers: cloudRes.servers };
        }
      );

      if (
        Array.isArray(payload.qualities) &&
        payload.qualities.length === 0 &&
        (!Array.isArray(payload.sflixServers) || payload.sflixServers.length === 0)
      ) {
        cache.delete(cacheKey);
      }

      res.json(payload);
    } catch (err: any) {
      res.status(502).json({ error: err?.message || 'Failed to load episode sources' });
    }
  });

  // 5b. Bulk Series Episode Download Resolver (resolves multiple episodes at once)
  app.get('/api/lyrify/series-bulk', async (req, res) => {
    const subjectId = String(req.query.subjectId || '').trim();
    const title = String(req.query.title || 'Series').trim();
    const season = Number(req.query.se) || 1;
    const preferredQuality = String(req.query.quality || '720p').toLowerCase();
    const rawEpisodes = String(req.query.episodes || '1')
      .split(',')
      .map((n) => Number(n.trim()))
      .filter((n) => Number.isInteger(n) && n > 0 && n <= 100);
    const episodes = Array.from(new Set(rawEpisodes)).slice(0, 25);

    if (!subjectId || episodes.length === 0) {
      res.status(400).json({ error: 'Missing subjectId or episodes' });
      return;
    }

    if (isOmegaSuspended()) {
      res.json({ season, items: [], unavailable: episodes });
      return;
    }

    let resolvedSubjectId = subjectId;
    if (subjectId.startsWith('tvmaze_') && title) {
      const matched = await resolveMovieBoxCandidatesByTitle(title, true, season, episodes[0]);
      if (matched.subjectId) resolvedSubjectId = matched.subjectId;
      else {
        res.json({ season, items: [], unavailable: episodes });
        return;
      }
    }

    const fetchEpisodeQualities = async (subId: string, se: number, ep: number) => {
      const resSrc = await fetchMovieBoxSources(subId, se, ep, 8000);
      return resSrc.qualities;
    };

    const pickPreferredQuality = (list: any[]) => {
      if (!Array.isArray(list) || list.length === 0) return null;
      const exact = list.find(
        (q) => String(q.quality || '').toLowerCase() === preferredQuality
      );
      if (exact) return exact;
      const fallbackOrder = ['720p', '1080p', '480p', '360p'];
      for (const label of fallbackOrder) {
        const hit = list.find(
          (q) => String(q.quality || '').toLowerCase() === label
        );
        if (hit) return hit;
      }
      return list[0];
    };

    try {
      const items: Array<{
        se: number;
        ep: number;
        quality: string;
        sizeLabel: string;
        filename: string;
        downloadUrl: string;
      }> = [];
      const unavailable: number[] = [];

      // Process in chunks of 4 to stay fast without flooding upstream
      for (let i = 0; i < episodes.length; i += 4) {
        const chunk = episodes.slice(i, i + 4);
        const settled = await Promise.all(
          chunk.map(async (ep) => {
            const rawQualities = await withCache(
              `bulkq:v2:${resolvedSubjectId}:${season}:${ep}`,
              5 * 60 * 1000,
              () => fetchEpisodeQualities(resolvedSubjectId, season, ep)
            );
            const chosen = pickPreferredQuality(rawQualities);
            if (!chosen) return { ep, result: null };
            const upstreamDl = chosen.directUrl || chosen.streamUrl || chosen.proxyDownload || chosen.proxyStream;
            if (!upstreamDl) return { ep, result: null };
            const qualLabel = String(chosen.quality || 'HD');
            const filename = `${sanitizeFilename(`${title}_S${season}E${String(ep).padStart(2, '0')}_${qualLabel}`)}.mp4`;
            return {
              ep,
              result: {
                se: season,
                ep,
                quality: qualLabel,
                sizeLabel: formatBytes(chosen.size),
                filename,
                downloadUrl: `/api/lyrify/download?url=${encodeURIComponent(upstreamDl)}&filename=${encodeURIComponent(filename)}&subjectId=${encodeURIComponent(resolvedSubjectId)}&se=${season}&ep=${ep}&quality=${encodeURIComponent(qualLabel)}`,
              },
            };
          })
        );
        for (const entry of settled) {
          if (entry.result) items.push(entry.result);
          else unavailable.push(entry.ep);
        }
      }

      items.sort((a, b) => a.ep - b.ep);
      res.json({ season, items, unavailable });
    } catch (err: any) {
      res.status(502).json({ error: err?.message || 'Bulk series lookup failed' });
    }
  });

  // 6. Lazy Cloud Servers Resolver (non-blocking for main player)
  app.get('/api/lyrify/cloud-servers', async (req, res) => {
    const title = String(req.query.title || '').trim();
    const isTvShow = req.query.isTvShow === 'true';
    const knownImdb = String(req.query.imdb || '').trim() || null;
    const season = Number(req.query.se) || 1;
    const episode = Number(req.query.ep) || 1;

    if (!title && !knownImdb) {
      res.json({ servers: [] });
      return;
    }

    try {
      const result = await withCache(
        `cloud:v2:${title.toLowerCase()}:${knownImdb || ''}:${isTvShow}:${season}:${episode}`,
        10 * 60 * 1000,
        async () => {
          const resolved = await resolveCloudServersForTitle(
            title,
            isTvShow,
            season,
            episode,
            knownImdb
          );
          return { servers: resolved.servers };
        }
      );
      res.json(result);
    } catch {
      res.json({ servers: [] });
    }
  });

  // 7. Range-supporting Video Stream Proxy
  app.get('/api/lyrify/stream', async (req, res) => {
    const targetUrl = String(req.query.url || '');
    if (!isAllowedUpstreamUrl(targetUrl)) {
      res.status(400).json({ error: 'Invalid stream URL' });
      return;
    }

    try {
      const upstreamHeaders = getUpstreamHeaders(targetUrl);
      if (req.headers.range) {
        upstreamHeaders.Range = String(req.headers.range);
      }

      const upstreamRes = await fetch(targetUrl, {
        headers: upstreamHeaders,
        redirect: 'follow',
      });

      if (!upstreamRes.ok && upstreamRes.status !== 206) {
        res.status(upstreamRes.status).end();
        return;
      }

      res.status(upstreamRes.status);
      const forwardHeaders = [
        'content-type',
        'content-length',
        'content-range',
        'accept-ranges',
        'cache-control',
      ];
      for (const h of forwardHeaders) {
        const val = upstreamRes.headers.get(h);
        if (val) res.setHeader(h, val);
      }
      if (!upstreamRes.headers.get('accept-ranges')) {
        res.setHeader('Accept-Ranges', 'bytes');
      }
      if (!upstreamRes.headers.get('content-type')) {
        res.setHeader('Content-Type', 'video/mp4');
      }

      if (!upstreamRes.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstreamRes.body as any);
      res.on('close', () => {
        if (!res.writableFinished) {
          nodeStream.destroy();
        }
      });
      nodeStream.pipe(res);
    } catch (err: any) {
      if (!res.headersSent) {
        res.status(502).json({ error: err?.message || 'Stream error' });
      }
    }
  });

  // 8. Real-Time Tracked Movie File Download Proxy (validates real MP4 & tracks live progress)
  app.get('/api/lyrify/download', async (req, res) => {
    const targetUrl = String(req.query.url || '');
    const rawName = String(req.query.filename || 'lyrify_film.mp4');
    const dlId = String(req.query.dlId || '').trim();
    const dlTitle = String(req.query.title || rawName.replace(/\.(mp4|torrent)$/i, '')).trim();
    const subjectId = String(req.query.subjectId || '').trim();
    const season = Number(req.query.se) || 1;
    const episode = Number(req.query.ep) || 1;
    const quality = String(req.query.quality || 'HD').trim();

    const ext = rawName.toLowerCase().endsWith('.torrent') ? '.torrent' : '.mp4';
    const stem = sanitizeFilename(rawName.replace(/\.(mp4|torrent)$/i, ''));
    const finalName = `${stem}${ext}`;

    if (!isAllowedUpstreamUrl(targetUrl)) {
      res.status(400).json({ error: 'Invalid download URL' });
      return;
    }

    const job: DownloadJob | null = dlId
      ? {
          dlId,
          title: dlTitle,
          quality,
          filename: finalName,
          status: 'connecting',
          bytesDownloaded: 0,
          totalBytes: null,
          speedBytesPerSec: 0,
          startedAt: Date.now(),
          updatedAt: Date.now(),
        }
      : null;

    if (job) setDownloadJob(job);

    const openUpstream = async (urlToFetch: string) => {
      const headers = getUpstreamHeaders(urlToFetch);
      if (req.headers.range) {
        headers.Range = String(req.headers.range);
      }
      const controller = new AbortController();
      const connectTimer = setTimeout(() => controller.abort(), 15000);
      try {
        const upstream = await fetch(urlToFetch, {
          headers,
          redirect: 'follow',
          signal: controller.signal,
        });
        clearTimeout(connectTimer);
        return upstream;
      } catch (err) {
        clearTimeout(connectTimer);
        throw err;
      }
    };

    const isValidMovieResponse = (upstream: Response | null) => {
      if (!upstream) return false;
      if (!upstream.ok && upstream.status !== 206) return false;
      if (ext === '.mp4') {
        const ct = (upstream.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('text/html') || ct.includes('application/json') || ct.includes('text/plain')) {
          return false;
        }
      }
      return true;
    };

    try {
      let upstreamRes: Response | null = await openUpstream(targetUrl).catch(() => null);

      // If cached/signed link expired or blocked/timed out, refresh fresh URLs + worker mirror
      if (!isValidMovieResponse(upstreamRes) && subjectId && ext === '.mp4') {
        upstreamRes?.body?.cancel().catch(() => {});
        upstreamRes = null;
        const freshCandidates = await resolveFreshMovieBoxUrls(
          subjectId,
          season,
          episode,
          quality
        );
        for (const candidateUrl of freshCandidates) {
          if (candidateUrl === targetUrl) continue;
          const attempt = await openUpstream(candidateUrl).catch(() => null);
          if (isValidMovieResponse(attempt)) {
            upstreamRes = attempt;
            break;
          }
          attempt?.body?.cancel().catch(() => {});
        }
      }

      if (!isValidMovieResponse(upstreamRes) || !upstreamRes) {
        upstreamRes?.body?.cancel().catch(() => {});
        if (job) {
          job.status = 'failed';
          job.error = upstreamRes
            ? `Source returned HTTP ${upstreamRes.status} (not a valid video stream)`
            : 'Upstream download server timed out';
          job.updatedAt = Date.now();
          setDownloadJob(job);
        }
        res.status(502).json({ error: 'Valid movie stream unavailable right now. Please try another quality.' });
        return;
      }

      const clHeader = upstreamRes.headers.get('content-length');
      const totalBytes = clHeader && Number(clHeader) > 0 ? Number(clHeader) : null;
      const contentType =
        ext === '.torrent' ? 'application/x-bittorrent' : 'video/mp4';

      res.status(upstreamRes.status === 206 ? 206 : 200);
      res.setHeader('Content-Type', contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Accept-Ranges', 'bytes');
      const crHeader = upstreamRes.headers.get('content-range');
      if (crHeader) res.setHeader('Content-Range', crHeader);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${finalName}"; filename*=UTF-8''${encodeURIComponent(finalName)}`
      );
      if (totalBytes) {
        res.setHeader('Content-Length', String(totalBytes));
      }

      if (!upstreamRes.body) {
        if (job) {
          job.status = 'failed';
          job.error = 'Empty stream body';
          job.updatedAt = Date.now();
        }
        res.end();
        return;
      }

      if (job) {
        job.status = 'downloading';
        job.totalBytes = totalBytes;
        job.updatedAt = Date.now();
      }

      const nodeStream = Readable.fromWeb(upstreamRes.body as any);
      let windowBytes = 0;
      let windowStart = Date.now();
      let closedByClient = false;

      res.on('close', () => {
        if (!res.writableFinished) {
          closedByClient = true;
          if (job && job.status === 'downloading') {
            job.status = 'cancelled';
            job.speedBytesPerSec = 0;
            job.updatedAt = Date.now();
          }
          nodeStream.destroy();
        }
      });

      nodeStream.on('data', (chunk: Buffer) => {
        if (!job) return;
        job.bytesDownloaded += chunk.length;
        windowBytes += chunk.length;
        const now = Date.now();
        const elapsed = now - windowStart;
        if (elapsed >= 500) {
          job.speedBytesPerSec = Math.round((windowBytes / elapsed) * 1000);
          windowBytes = 0;
          windowStart = now;
        }
        job.updatedAt = now;
      });

      nodeStream.on('end', () => {
        if (job && !closedByClient) {
          job.status = 'completed';
          job.speedBytesPerSec = 0;
          if (!job.totalBytes && job.bytesDownloaded > 0) {
            job.totalBytes = job.bytesDownloaded;
          }
          job.updatedAt = Date.now();
        }
      });

      nodeStream.on('error', (err) => {
        if (job && !closedByClient) {
          job.status = 'failed';
          job.speedBytesPerSec = 0;
          job.error = err?.message || 'Stream interrupted';
          job.updatedAt = Date.now();
        }
      });

      nodeStream.pipe(res);
    } catch (err: any) {
      if (job) {
        job.status = 'failed';
        job.speedBytesPerSec = 0;
        job.error = err?.message || 'Download failed';
        job.updatedAt = Date.now();
      }
      if (!res.headersSent) {
        res.status(502).json({ error: err?.message || 'Download failed' });
      }
    }
  });

  // 8b. Real-Time Download Progress Status API
  app.get('/api/lyrify/downloads/status', (req, res) => {
    const rawIds = String(req.query.ids || '').trim();
    const ids = rawIds
      ? rawIds
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    const jobs =
      ids.length > 0
        ? ids.map((id) => downloadJobs.get(id)).filter(Boolean)
        : Array.from(downloadJobs.values())
            .sort((a, b) => b.startedAt - a.startedAt)
            .slice(0, 30);

    res.json({ jobs });
  });

  // 9. Subtitle Proxy
  app.get('/api/lyrify/subtitle', async (req, res) => {
    const targetUrl = String(req.query.url || '');
    if (!isAllowedUpstreamUrl(targetUrl)) {
      res.status(400).send('');
      return;
    }

    try {
      const upstreamRes = await fetch(targetUrl);
      if (!upstreamRes.ok) {
        res.status(404).send('');
        return;
      }
      let text = await upstreamRes.text();
      if (!text.trimStart().startsWith('WEBVTT')) {
        text =
          'WEBVTT\n\n' +
          text
            .replace(/\r+/g, '')
            .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
      }
      res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
      res.send(text);
    } catch {
      res.status(404).send('');
    }
  });

  // 10. Image Proxy
  app.get('/api/lyrify/image', async (req, res) => {
    const targetUrl = String(req.query.url || '');
    if (!isAllowedUpstreamUrl(targetUrl)) {
      res.status(400).end();
      return;
    }
    try {
      const upstreamRes = await fetch(targetUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        redirect: 'follow',
      });
      if (!upstreamRes.ok || !upstreamRes.body) {
        res.status(404).end();
        return;
      }
      const ct = upstreamRes.headers.get('content-type') || 'image/jpeg';
      res.setHeader('Content-Type', ct);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      Readable.fromWeb(upstreamRes.body as any).pipe(res);
    } catch {
      res.status(404).end();
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lyrify server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Lyrify server:', err);
  process.exit(1);
});
