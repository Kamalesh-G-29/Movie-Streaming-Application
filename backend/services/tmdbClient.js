const dns = require('dns');
const { ApiCache } = require('./cache');
const { isBlocked } = require('../utils/helpers');

try {
  dns.setDefaultResultOrder('verbatim');
} catch {
  // Ignore on environments that do not support setDefaultResultOrder
}

const TMDB_BASE = 'https://api.themoviedb.org/3';
const tmdbCache = new ApiCache({ defaultTtlMs: 5 * 60 * 1000, maxEntries: 500 });

const getFetch = () => {
  if (typeof globalThis.fetch === 'function') return globalThis.fetch;
  try {
    const mod = require('node-fetch');
    return typeof mod === 'function' ? mod : mod.default;
  } catch {
    return null;
  }
};

function getTmdbApiKey() {
  const key = (process.env.TMDB_API_KEY || '').trim();
  if (!key || key === 'your-tmdb-api-key') {
    const err = new Error('TMDB_API_KEY is not configured');
    err.statusCode = 503;
    throw err;
  }
  return key;
}

function normalizeMovieSummary(movie) {
  if (!movie || typeof movie !== 'object') return null;
  return {
    id: movie.id,
    title: movie.title || movie.name || 'Untitled',
    original_title: movie.original_title || movie.title || movie.name || 'Untitled',
    overview: movie.overview || 'No overview available for this title.',
    poster_path: movie.poster_path || null,
    backdrop_path: movie.backdrop_path || null,
    release_date: movie.release_date || movie.first_air_date || '',
    vote_average: Number.isFinite(Number(movie.vote_average)) ? Number(movie.vote_average) : 0,
    vote_count: Number.isFinite(Number(movie.vote_count)) ? Number(movie.vote_count) : 0,
    popularity: Number.isFinite(Number(movie.popularity)) ? Number(movie.popularity) : 0,
    genre_ids: Array.isArray(movie.genre_ids) ? movie.genre_ids : (Array.isArray(movie.genres) ? movie.genres.map((g) => g.id) : []),
    original_language: movie.original_language || 'en',
  };
}

function filterAndNormalizeMovies(movies) {
  if (!Array.isArray(movies)) return [];
  return movies
    .map(normalizeMovieSummary)
    .filter((m) => m && m.id && !isBlocked(m.title));
}

async function fetchWithRetry(url, retries = 2) {
  const fetchFn = getFetch();
  if (!fetchFn) {
    const err = new Error('HTTP client unavailable');
    err.statusCode = 500;
    throw err;
  }

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 10000) : null;
    try {
      const response = await fetchFn(url, {
        signal: controller?.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'CINEVORA/2.0',
        },
      });

      if (response.status === 429 && attempt < retries) {
        const retryAfterSec = Math.min(5, Number(response.headers.get('retry-after')) || 1);
        await new Promise((resolve) => setTimeout(resolve, retryAfterSec * 1000));
        continue;
      }

      const data = await response.json().catch(() => null);
      if (!response.ok || (data && data.status_code)) {
        const msg = data?.status_message || `TMDB returned HTTP ${response.status}`;
        const err = new Error(msg);
        err.statusCode = response.status === 404 ? 404 : response.status === 401 ? 503 : 502;
        throw err;
      }
      if (!data || typeof data !== 'object') {
        const err = new Error('Invalid JSON response from TMDB');
        err.statusCode = 502;
        throw err;
      }
      return data;
    } catch (err) {
      if (err.statusCode) throw err;
      if (attempt < retries && err.name !== 'AbortError') {
        await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
        continue;
      }
      const code = err.code || err.type || err.name || 'NETWORK_ERROR';
      const wrapped = new Error(`TMDB request failed (${code})`);
      wrapped.statusCode = 502;
      throw wrapped;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }
  return null;
}

async function tmdbFetch(endpoint, params = {}, { ttlMs = 5 * 60 * 1000 } = {}) {
  const apiKey = getTmdbApiKey();
  const cleanParams = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .sort(([a], [b]) => a.localeCompare(b));

  const cacheKey = `tmdb:${endpoint}:${JSON.stringify(cleanParams)}`;
  return tmdbCache.getOrFetch(
    cacheKey,
    async () => {
      const url = new URL(`${TMDB_BASE}${endpoint}`);
      url.search = new URLSearchParams({
        api_key: apiKey,
        language: 'en-US',
        ...Object.fromEntries(cleanParams),
      });
      return fetchWithRetry(url.toString());
    },
    ttlMs
  );
}

function extractTrailers(detailData) {
  const videos = detailData?.videos?.results;
  if (!Array.isArray(videos)) return [];
  return videos
    .filter((v) => v && v.site === 'YouTube' && v.key && ['Trailer', 'Teaser', 'Clip', 'Featurette'].includes(v.type))
    .sort((a, b) => {
      if (a.type === 'Trailer' && b.type !== 'Trailer') return -1;
      if (b.type === 'Trailer' && a.type !== 'Trailer') return 1;
      return Number(b.official) - Number(a.official);
    })
    .slice(0, 5)
    .map((v) => ({
      id: v.id,
      name: v.name || `${v.type} Video`,
      type: v.type,
      official: Boolean(v.official),
      site: 'YouTube',
      key: v.key,
      embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(v.key)}?rel=0`,
      watchUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(v.key)}`,
    }));
}

module.exports = {
  tmdbFetch,
  tmdbCache,
  filterAndNormalizeMovies,
  normalizeMovieSummary,
  extractTrailers,
  getTmdbApiKey,
};
