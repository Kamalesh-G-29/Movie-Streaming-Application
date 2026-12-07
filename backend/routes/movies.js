const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { isBlocked } = require('../utils/helpers');
const { tmdbFetch, filterAndNormalizeMovies, extractTrailers } = require('../services/tmdbClient');
const { compareMovies } = require('../services/movieComparison');
const { getCinevoraComparison } = require('../services/geminiComparison');
const { getAudienceReception } = require('../services/audienceReception');
const { getPersonalizedRecommendations } = require('../services/recommendations');
const History = require('../models/History');
const Watchlist = require('../models/Watchlist');
const Review = require('../models/Review');

const router = express.Router();

// Authorized Creative Commons open-source demo streams (HTML5 MP4 + WebVTT caption metadata)
const AUTHORIZED_OPEN_STREAMS = [
  {
    id: 'open-sintel',
    name: 'Authorized Open Stream (Blender CC-BY)',
    type: 'html5',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4',
    license: 'Creative Commons Attribution 3.0 (Blender Foundation)',
    subtitles: [
      {
        label: 'English (Captions)',
        srclang: 'en',
        default: true,
      },
    ],
  },
  {
    id: 'open-tears',
    name: 'Authorized Open Stream 2 (Tears of Steel CC-BY)',
    type: 'html5',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
    license: 'Creative Commons Attribution 3.0 (Blender Foundation)',
    subtitles: [
      {
        label: 'English (Captions)',
        srclang: 'en',
        default: false,
      },
    ],
  },
];

function extractOptionalUserId(req) {
  try {
    const token = req.header('Authorization')?.replace('Bearer ', '').trim();
    if (!token || !process.env.JWT_SECRET) return null;
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    return decoded?.id || null;
  } catch {
    return null;
  }
}

// Trending
router.get('/trending', async (req, res, next) => {
  try {
    const page = Math.max(1, Math.min(10, Number(req.query.page) || 1));
    const data = await tmdbFetch('/trending/movie/day', { page });
    const results = filterAndNormalizeMovies(data.results || []);
    res.json({ success: true, page: data.page || page, total_pages: data.total_pages || 1, results });
  } catch (err) {
    next(err);
  }
});

// Top rated
router.get('/top-rated', async (req, res, next) => {
  try {
    const page = Math.max(1, Math.min(10, Number(req.query.page) || 1));
    const data = await tmdbFetch('/movie/top_rated', { page });
    res.json({ success: true, page: data.page || page, results: filterAndNormalizeMovies(data.results) });
  } catch (err) {
    next(err);
  }
});

// Now playing
router.get('/now-playing', async (req, res, next) => {
  try {
    const page = Math.max(1, Math.min(10, Number(req.query.page) || 1));
    const data = await tmdbFetch('/movie/now_playing', { page });
    res.json({ success: true, page: data.page || page, results: filterAndNormalizeMovies(data.results) });
  } catch (err) {
    next(err);
  }
});

// Upcoming releases
router.get('/upcoming', async (req, res, next) => {
  try {
    const page = Math.max(1, Math.min(10, Number(req.query.page) || 1));
    const data = await tmdbFetch('/movie/upcoming', { page });
    res.json({ success: true, page: data.page || page, results: filterAndNormalizeMovies(data.results) });
  } catch (err) {
    next(err);
  }
});

// Popular
router.get('/popular', async (req, res, next) => {
  try {
    const page = Math.max(1, Math.min(10, Number(req.query.page) || 1));
    const data = await tmdbFetch('/movie/popular', { page });
    res.json({ success: true, page: data.page || page, results: filterAndNormalizeMovies(data.results) });
  } catch (err) {
    next(err);
  }
});

// Movie Genres
router.get('/genres', async (req, res, next) => {
  try {
    const data = await tmdbFetch('/genre/movie/list', {}, { ttlMs: 24 * 60 * 60 * 1000 });
    res.json({ success: true, genres: Array.isArray(data.genres) ? data.genres : [] });
  } catch (err) {
    next(err);
  }
});

// Discover with filters
router.get('/discover', async (req, res, next) => {
  try {
    const { genre, language, sort, year, min_rating } = req.query;
    const page = Math.max(1, Math.min(20, Number(req.query.page) || 1));
    const params = {
      sort_by: sort || req.query.sort_by || 'popularity.desc',
      'vote_count.gte': Number(req.query['vote_count.gte']) || 100,
      page,
    };
    const selectedGenre = genre || req.query.with_genres;
    const selectedLanguage = language || req.query.with_original_language;
    if (selectedGenre && selectedGenre !== 'all') params.with_genres = selectedGenre;
    if (selectedLanguage && selectedLanguage !== 'all') params.with_original_language = selectedLanguage;
    if (year && /^\d{4}$/.test(String(year))) params.primary_release_year = year;
    if (min_rating && Number.isFinite(Number(min_rating))) {
      params['vote_average.gte'] = Math.max(0, Math.min(10, Number(min_rating)));
    }
    const data = await tmdbFetch('/discover/movie', params);
    res.json({
      success: true,
      page: data.page || page,
      total_pages: data.total_pages || 1,
      results: filterAndNormalizeMovies(data.results),
    });
  } catch (err) {
    next(err);
  }
});

// Search
router.get('/search/:query', async (req, res, next) => {
  try {
    const query = String(req.params.query || '').trim();
    if (!query || query.length > 200) {
      return res.status(400).json({ success: false, message: 'A search query (1-200 chars) is required' });
    }
    const page = Math.max(1, Math.min(20, Number(req.query.page) || 1));
    const params = { query, page };
    if (req.query.with_original_language && req.query.with_original_language !== 'all') {
      params.with_original_language = req.query.with_original_language;
    }
    if (req.query.year && /^\d{4}$/.test(String(req.query.year))) {
      params.primary_release_year = req.query.year;
    }
    const data = await tmdbFetch('/search/movie', params);
    res.json({
      success: true,
      page: data.page || page,
      total_pages: data.total_pages || 1,
      results: filterAndNormalizeMovies(data.results),
    });
  } catch (err) {
    next(err);
  }
});

// Personalized Recommendations
router.all('/recommendations/personalized', async (req, res, next) => {
  try {
    const source = req.method === 'POST' ? (req.body || {}) : (req.query || {});
    const parseList = (val) => {
      if (Array.isArray(val)) return val.map((x) => String(x).trim()).filter(Boolean);
      if (typeof val === 'string') return val.split(',').map((x) => x.trim()).filter(Boolean);
      return [];
    };

    let watchedIds = parseList(source.watchedIds);
    let watchlistIds = parseList(source.watchlistIds);
    const preferredGenres = parseList(source.genres);
    const seedTitles = parseList(source.seedTitles);

    const userId = extractOptionalUserId(req);
    if (userId && mongoose.connection.readyState === 1) {
      const [dbHistory, dbWatchlist] = await Promise.all([
        History.find({ userId }).sort({ viewedAt: -1 }).limit(10).lean(),
        Watchlist.find({ userId }).sort({ addedAt: -1 }).limit(10).lean(),
      ]);
      watchedIds = [...new Set([...watchedIds, ...dbHistory.map((h) => String(h.movieId))])];
      watchlistIds = [...new Set([...watchlistIds, ...dbWatchlist.map((w) => String(w.movieId))])];
      for (const item of [...dbHistory, ...dbWatchlist]) {
        if (item.title) seedTitles.push(item.title);
      }
    }

    const data = await getPersonalizedRecommendations({
      watchedIds,
      watchlistIds,
      preferredGenres,
      seedTitles,
      limit: Math.max(4, Math.min(20, Number(source.limit) || 15)),
    });

    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
});

// Legally authorized playback sources & availability check
router.get('/sources/:id', async (req, res, next) => {
  const { id } = req.params;
  if (!/^\d{1,12}$/.test(id)) {
    return res.status(400).json({ success: false, message: 'A valid TMDB movie ID is required' });
  }
  try {
    const detail = await tmdbFetch(`/movie/${encodeURIComponent(id)}`, { append_to_response: 'videos' });
    const trailers = extractTrailers(detail);
    const sources = [
      ...trailers.map((t, index) => ({
        id: `trailer-${t.key}`,
        name: `${t.name} (${t.type})`,
        type: 'youtube',
        url: t.embedUrl,
        watchUrl: t.watchUrl,
        available: true,
        isOfficialTrailer: true,
        priority: index,
      })),
      ...AUTHORIZED_OPEN_STREAMS.map((stream, index) => ({
        ...stream,
        available: true,
        isOfficialTrailer: false,
        priority: trailers.length + index,
      })),
    ];

    res.json({
      success: true,
      movieId: id,
      title: detail?.title || 'Movie',
      sources,
    });
  } catch (err) {
    next(err);
  }
});

// Movie comparison (combines verified TMDB/OMDb/review metadata with AI comparison when configured)
router.post('/compare', async (req, res) => {
  try {
    const titles = req.body?.movies || req.body?.titles;
    if (!Array.isArray(titles) || titles.length < 2 || titles.length > 5) {
      return res.status(400).json({ success: false, message: 'Provide an array of 2 to 5 movie titles' });
    }
    const normalizedTitles = titles.map((title) => (typeof title === 'string' ? title.trim() : ''));
    if (normalizedTitles.some((title) => !title || title.length > 200)) {
      return res.status(400).json({ success: false, message: 'Each movie title must be a non-empty string under 200 characters' });
    }
    if (new Set(normalizedTitles.map((title) => title.toLowerCase())).size !== normalizedTitles.length) {
      return res.status(400).json({ success: false, message: 'Movie titles must be unique' });
    }

    const baseComparison = await compareMovies({
      titles: normalizedTitles,
      searchMovie: (title) => tmdbFetch('/search/movie', { query: title }),
      getDetails: (id) => tmdbFetch(`/movie/${id}`, { append_to_response: 'videos,credits' }),
      getExtras: async (movie) => {
        const dbReady = mongoose.connection.readyState === 1;
        let reviewCount = 0;
        let sentimentLabel = 'Not analyzed';
        if (dbReady) {
          const reviews = await Review.find({ movieId: String(movie.id) }).select('sentiment').lean();
          reviewCount = reviews.length;
          if (reviews.length > 0) {
            const pos = reviews.filter((r) => r.sentiment === 'positive').length;
            const neg = reviews.filter((r) => r.sentiment === 'negative').length;
            sentimentLabel = pos >= neg ? `Positive (${Math.round((pos / reviews.length) * 100)}%)` : `Mixed/Negative`;
          }
        }
        return { reviewCount, sentimentLabel };
      },
    });

    // Enhance with Gemini AI comparison if API key is configured
    if ((process.env.GEMINI_API_KEY || '').trim()) {
      try {
        const aiPayload = baseComparison.movies.map((m) => ({
          title: m.title,
          year: m.year,
          metadata: m.metadata,
        }));
        const aiResult = await getCinevoraComparison(normalizedTitles, aiPayload);
        // Merge factual metadata onto AI-ranked movies
        const metaLookup = new Map(baseComparison.movies.map((m) => [m.title.toLowerCase(), m]));
        const mergedMovies = aiResult.movies.map((aiMovie) => {
          const base = metaLookup.get(aiMovie.title.toLowerCase());
          return {
            ...base,
            ...aiMovie,
            metadata: base?.metadata || aiMovie.metadata,
            ai_scores: aiMovie.scores,
            scores: base?.scores || aiMovie.scores,
          };
        });
        return res.json({
          ...baseComparison,
          mode: 'ai_enriched',
          model: aiResult.model,
          ai_summary: aiResult.comparison_summary,
          category_winners: {
            ...baseComparison.category_winners,
            ...(aiResult.category_winners || {}),
          },
          comparison_summary: {
            ...aiResult.comparison_summary,
            total_movies_compared: mergedMovies.length,
          },
          movies: mergedMovies,
        });
      } catch (aiErr) {
        console.warn('Gemini AI comparison fallback to metadata comparison:', aiErr.message);
      }
    }

    return res.json(baseComparison);
  } catch (err) {
    const status = err.message?.startsWith('Movie not found') ? 404 : (err.statusCode || 502);
    return res.status(status).json({ success: false, message: err.message });
  }
});

router.post('/compare-ai', async (req, res) => {
  try {
    const titles = req.body?.movies || req.body?.titles;
    if (!Array.isArray(titles) || titles.length < 2 || titles.length > 5) {
      return res.status(400).json({ message: 'Provide an array of 2 to 5 movie titles' });
    }
    return res.json(await getCinevoraComparison(titles));
  } catch (err) {
    const status = err.message === 'GEMINI_API_KEY is not configured' ? 503 : 502;
    return res.status(status).json({ message: err.message });
  }
});

router.get('/reception/:movieId', async (req, res) => {
  const { movieId } = req.params;
  if (!/^\d{1,12}$/.test(movieId)) {
    return res.status(400).json({ success: false, message: 'A valid TMDB movie ID is required' });
  }
  try {
    const data = await getAudienceReception(movieId);
    return res.json({ success: true, data });
  } catch (err) {
    const status = err.message === 'Movie was not found on TMDB'
      ? 404
      : err.message === 'TMDB_API_KEY is not configured' ? 503 : (err.statusCode || 502);
    return res.status(status).json({ success: false, message: err.message });
  }
});

// Movie detail
router.get('/detail/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!/^\d{1,12}$/.test(id)) {
      return res.status(400).json({ success: false, message: 'A valid TMDB movie ID is required' });
    }
    const data = await tmdbFetch(`/movie/${encodeURIComponent(id)}`, {
      append_to_response: 'videos,credits,recommendations',
    });
    if (!data || data.status_code) {
      return res.status(404).json({ success: false, message: 'Movie not found' });
    }
    if (isBlocked(data.title || data.name)) {
      return res.status(403).json({ success: false, message: 'Blocked content' });
    }
    return res.json({ success: true, data });
  } catch (err) {
    return next(err);
  }
});

// Find by IMDb ID
router.get('/find/:imdbId', async (req, res, next) => {
  try {
    const { imdbId } = req.params;
    if (!/^tt\d{5,12}$/.test(imdbId)) {
      return res.status(400).json({ success: false, message: 'A valid IMDb ID (e.g. tt0816692) is required' });
    }
    const data = await tmdbFetch(`/find/${encodeURIComponent(imdbId)}`, { external_source: 'imdb_id' });
    const results = data?.movie_results || [];
    if (results.length === 0) {
      return res.status(404).json({ success: false, message: 'Not found' });
    }
    const movie = results[0];
    if (isBlocked(movie.title)) {
      return res.status(403).json({ success: false, message: 'Blocked content' });
    }
    return res.json({ success: true, data: movie });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
