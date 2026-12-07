const { tmdbFetch, filterAndNormalizeMovies } = require('../services/tmdbClient');
const { isBlocked } = require('../utils/helpers');

exports.getTrending = async (req, res, next) => {
  try {
    const data = await tmdbFetch('/trending/movie/day');
    res.json({ success: true, results: filterAndNormalizeMovies(data.results || []) });
  } catch (err) {
    next(err);
  }
};

exports.getTopRated = async (req, res, next) => {
  try {
    const data = await tmdbFetch('/movie/top_rated');
    res.json({ success: true, results: filterAndNormalizeMovies(data.results) });
  } catch (err) {
    next(err);
  }
};

exports.getNowPlaying = async (req, res, next) => {
  try {
    const data = await tmdbFetch('/movie/now_playing');
    res.json({ success: true, results: filterAndNormalizeMovies(data.results) });
  } catch (err) {
    next(err);
  }
};

exports.getPopular = async (req, res, next) => {
  try {
    const data = await tmdbFetch('/movie/popular');
    res.json({ success: true, results: filterAndNormalizeMovies(data.results) });
  } catch (err) {
    next(err);
  }
};

exports.discover = async (req, res, next) => {
  try {
    const { genre, language, sort } = req.query;
    const params = {
      sort_by: sort || 'popularity.desc',
      'vote_count.gte': 100,
    };
    if (genre && genre !== 'all') params.with_genres = genre;
    if (language && language !== 'all') params.with_original_language = language;
    const data = await tmdbFetch('/discover/movie', params);
    res.json({ success: true, results: filterAndNormalizeMovies(data.results) });
  } catch (err) {
    next(err);
  }
};

exports.search = async (req, res, next) => {
  try {
    const { query } = req.params;
    const data = await tmdbFetch('/search/movie', { query });
    res.json({ success: true, results: filterAndNormalizeMovies(data.results) });
  } catch (err) {
    next(err);
  }
};

exports.getDetail = async (req, res, next) => {
  try {
    const { id } = req.params;
    const data = await tmdbFetch(`/movie/${encodeURIComponent(id)}`, { append_to_response: 'videos,credits,recommendations' });
    if (!data || data.status_code) {
      return res.status(404).json({ success: false, message: 'Movie not found' });
    }
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

exports.findByImdb = async (req, res, next) => {
  try {
    const { imdbId } = req.params;
    const data = await tmdbFetch(`/find/${encodeURIComponent(imdbId)}`, { external_source: 'imdb_id' });
    const results = data?.movie_results || [];
    if (results.length === 0) {
      return res.status(404).json({ success: false, message: 'Not found' });
    }
    const movie = results[0];
    if (isBlocked(movie.title)) {
      return res.status(403).json({ success: false, message: 'Blocked content' });
    }
    res.json({ success: true, data: movie });
  } catch (err) {
    next(err);
  }
};
