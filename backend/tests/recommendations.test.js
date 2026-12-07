const test = require('node:test');
const assert = require('node:assert/strict');
const { getPersonalizedRecommendations } = require('../services/recommendations');

test('recommends movies matching watched genres and excludes already-watched titles', async () => {
  const result = await getPersonalizedRecommendations({
    watchedIds: ['157336'],
    watchlistIds: ['27205'],
    fetchDetail: async (id) => ({
      id: Number(id),
      title: id === '157336' ? 'Interstellar' : 'Inception',
      genres: [{ id: 878, name: 'Science Fiction' }, { id: 18, name: 'Drama' }],
    }),
    fetchDiscover: async (params) => {
      assert.ok(params.with_genres.includes('878'));
      return {
        results: [
          { id: 157336, title: 'Interstellar', genre_ids: [878, 18], vote_average: 8.4 },
          { id: 27205, title: 'Inception', genre_ids: [878, 28], vote_average: 8.4 },
          { id: 693134, title: 'Dune: Part Two', genre_ids: [878, 12], vote_average: 8.2 },
          { id: 999999, title: 'Adult Movie', genre_ids: [878], vote_average: 5.0 },
        ],
      };
    },
  });

  assert.equal(result.strategy, 'genre_profile');
  assert.equal(result.results.length, 1);
  assert.equal(result.results[0].title, 'Dune: Part Two');
  assert.ok(result.results[0].recommendationReason.includes('Science Fiction'));
});

test('falls back to trending strategy when user has no watch or watchlist history', async () => {
  const result = await getPersonalizedRecommendations({
    watchedIds: [],
    watchlistIds: [],
    fetchTrending: async () => ({
      results: [
        { id: 155, title: 'The Dark Knight', genre_ids: [28, 18], vote_average: 8.5 },
      ],
    }),
  });

  assert.equal(result.strategy, 'trending');
  assert.equal(result.results.length, 1);
  assert.equal(result.results[0].title, 'The Dark Knight');
  assert.ok(result.results[0].recommendationReason.includes('Trending'));
});
