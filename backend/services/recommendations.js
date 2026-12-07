const { tmdbFetch, filterAndNormalizeMovies } = require('./tmdbClient');

const GENRE_NAMES = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Science Fiction',
  10770: 'TV Movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
};

/**
 * Compute personalized movie recommendations based on watchlist & viewing history.
 * Filters out already-watched titles and explains why each movie is recommended.
 */
async function getPersonalizedRecommendations({
  watchedIds = [],
  watchlistIds = [],
  preferredGenres = [],
  seedTitles = [],
  limit = 15,
  fetchDiscover = (params) => tmdbFetch('/discover/movie', params),
  fetchTrending = () => tmdbFetch('/trending/movie/week'),
  fetchDetail = (id) => tmdbFetch(`/movie/${encodeURIComponent(id)}`),
} = {}) {
  const excludedSet = new Set([
    ...watchedIds.map((id) => String(id)),
    ...watchlistIds.map((id) => String(id)),
  ]);

  const genreFrequency = new Map();
  for (const gid of preferredGenres) {
    const num = Number(gid);
    if (Number.isInteger(num) && num > 0) {
      genreFrequency.set(num, (genreFrequency.get(num) || 0) + 2);
    }
  }

  const resolvedTitles = [...seedTitles].filter(Boolean);
  // Inspect up to 5 recent numeric TMDB IDs from history/watchlist to infer preferred genres
  const candidateSeedIds = [...new Set([...watchedIds, ...watchlistIds])]
    .map((id) => String(id))
    .filter((id) => /^\d{1,12}$/.test(id))
    .slice(0, 5);

  if (candidateSeedIds.length > 0 && genreFrequency.size < 3) {
    const details = await Promise.all(
      candidateSeedIds.map((id) => fetchDetail(id).catch(() => null))
    );
    for (const movie of details) {
      if (!movie) continue;
      if (movie.title) resolvedTitles.push(movie.title);
      for (const genre of movie.genres || []) {
        if (genre?.id) {
          genreFrequency.set(genre.id, (genreFrequency.get(genre.id) || 0) + 1);
        }
      }
    }
  }

  const topGenres = [...genreFrequency.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([id]) => id);

  let rawResults = [];
  let strategy = 'trending';

  if (topGenres.length > 0) {
    strategy = 'genre_profile';
    const data = await fetchDiscover({
      with_genres: topGenres.join('|'),
      sort_by: 'vote_average.desc',
      'vote_count.gte': 300,
      page: 1,
    });
    rawResults = data?.results || [];
  }

  if (rawResults.length === 0) {
    strategy = 'trending';
    const trending = await fetchTrending();
    rawResults = trending?.results || [];
  }

  const normalized = filterAndNormalizeMovies(rawResults)
    .filter((movie) => !excludedSet.has(String(movie.id)));

  const uniqueTitles = [...new Set(resolvedTitles)].slice(0, 2);
  const topGenreNames = topGenres.map((id) => GENRE_NAMES[id] || `Genre ${id}`);

  const recommendations = normalized.slice(0, limit).map((movie) => {
    const matchingGenres = (movie.genre_ids || [])
      .filter((gid) => topGenres.includes(gid))
      .map((gid) => GENRE_NAMES[gid])
      .filter(Boolean);

    let reason;
    if (strategy === 'genre_profile' && matchingGenres.length > 0) {
      const seedHint = uniqueTitles.length > 0 ? ` and titles like ${uniqueTitles.join(' & ')}` : '';
      reason = `Matches your interest in ${matchingGenres.slice(0, 2).join(' & ')}${seedHint}`;
    } else if (strategy === 'genre_profile' && topGenreNames.length > 0) {
      reason = `Popular pick aligned with your ${topGenreNames[0]} preferences`;
    } else {
      reason = 'Trending highly-rated discovery pick while you build your watch history';
    }

    return {
      ...movie,
      recommendationReason: reason,
      matchedGenres: matchingGenres,
    };
  });

  return {
    strategy,
    preferredGenres: topGenres.map((id) => ({ id, name: GENRE_NAMES[id] || String(id) })),
    excludedCount: excludedSet.size,
    results: recommendations,
  };
}

module.exports = { getPersonalizedRecommendations, GENRE_NAMES };
