const test = require('node:test');
const assert = require('node:assert/strict');
const { compareMovies, verdictCategory } = require('../services/movieComparison');
const { normalizeComparison, getVerdictCategory } = require('../services/geminiComparison');

test('compareMovies ranks movies, computes category winners, and exposes factual metadata', async () => {
  const mockDetails = {
    1: {
      id: 1,
      title: 'Interstellar',
      imdb_id: 'tt0816692',
      vote_average: 8.4,
      vote_count: 35000,
      popularity: 180,
      runtime: 169,
      budget: 165000000,
      revenue: 701729206,
      release_date: '2014-11-05',
      original_language: 'en',
      genres: [{ id: 878, name: 'Science Fiction' }],
    },
    2: {
      id: 2,
      title: 'Minor Film',
      imdb_id: 'tt0000002',
      vote_average: 5.8,
      vote_count: 150,
      popularity: 12,
      runtime: 95,
      budget: 5000000,
      revenue: 12000000,
      release_date: '2020-03-10',
      original_language: 'en',
      genres: [{ id: 18, name: 'Drama' }],
    },
  };

  const result = await compareMovies({
    titles: ['Interstellar', 'Minor Film'],
    searchMovie: async (title) => ({
      results: [title === 'Interstellar' ? mockDetails[1] : mockDetails[2]],
    }),
    getDetails: async (id) => mockDetails[id],
    getExtras: async () => ({ imdbRating: 8.7, reviewCount: 4, sentimentLabel: 'Positive (100%)' }),
  });

  assert.equal(result.comparison_summary.winner, 'Interstellar');
  assert.equal(result.category_winners.box_office_leader, 'Interstellar');
  assert.equal(result.category_winners.best_rated, 'Interstellar');
  assert.equal(result.movies[0].metadata.budget, 165000000);
  assert.equal(result.movies[0].metadata.imdb_rating, 8.7);
  assert.ok(result.movies[0].strengths.length > 0);
  assert.equal(result.movies[0].isAiEstimate, false);
});

test('verdictCategory and normalizeComparison classify scores accurately', () => {
  assert.equal(verdictCategory(88), 'MUST WATCH');
  assert.equal(verdictCategory(78), 'GOOD');
  assert.equal(getVerdictCategory(42), 'BAD / SKIP');

  const normalized = normalizeComparison(
    {
      comparison_summary: { winner: 'Inception', winner_reason: 'Brilliant pacing. Strong visuals.' },
      category_winners: { best_rated: 'Inception' },
      movies: [
        {
          title: 'Inception',
          year: 2010,
          scores: { verified_ratings: 9, critical_craft: 9, audience_satisfaction: 9, theatrical_cultural_impact: 9 },
          recommendation: 'THEATRE',
          strengths: ['Iconic concept'],
          weaknesses: ['Dense exposition'],
        },
        {
          title: 'Tenet',
          year: 2020,
          scores: { verified_ratings: 7, critical_craft: 8, audience_satisfaction: 6.5, theatrical_cultural_impact: 7 },
          recommendation: 'OTT',
          strengths: ['Practical stunts'],
          weaknesses: ['Sound mix'],
        },
      ],
    },
    ['Inception', 'Tenet']
  );

  assert.equal(normalized.comparison_summary.winner, 'Inception');
  assert.equal(normalized.movies[0].rank, 1);
  assert.equal(normalized.movies[0].composite_score, 90);
  assert.equal(normalized.movies[0].verdict_category, 'MUST WATCH');
});
