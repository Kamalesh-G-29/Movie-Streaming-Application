const PILLAR_WEIGHTS = Object.freeze({
  social_buzz: 2.0,
  comment_sentiment: 2.5,
  verified_ratings: 2.5,
  screenplay_craft: 1.5,
  theatrical_value: 1.5,
});

const roundScore = (value) => Math.round(Math.max(1, Math.min(10, value)) * 10) / 10;
const roundComposite = (value) => Math.round(Math.max(0, Math.min(100, value)) * 10) / 10;

const verdictCategory = (score) => {
  if (score >= 85) return 'MUST WATCH';
  if (score >= 75) return 'GOOD';
  if (score >= 65) return 'ABOVE AVERAGE';
  if (score >= 50) return 'AVERAGE';
  return 'BAD / SKIP';
};

const languageIndustry = (movie) => {
  const languageNames = {
    ta: 'Tamil / Kollywood',
    te: 'Telugu / Tollywood',
    hi: 'Hindi / Bollywood',
    ml: 'Malayalam / Mollywood',
    kn: 'Kannada / Sandalwood',
    en: 'English / Hollywood',
    ko: 'Korean / K-cinema',
    ja: 'Japanese / Japanese cinema',
  };
  return languageNames[movie.original_language] || movie.original_language?.toUpperCase() || 'Unknown';
};

const scoreMovie = (movie) => {
  const voteAverage = Number(movie.vote_average) || 0;
  const voteCount = Number(movie.vote_count) || 0;
  const popularity = Number(movie.popularity) || 0;
  const runtime = Number(movie.runtime) || 0;
  const revenue = Number(movie.revenue) || 0;
  const popularityScore = Math.min(10, Math.log10(popularity + 1) * 3.1);
  const voteConfidence = Math.min(1, Math.log10(voteCount + 1) / 5);
  const scores = {
    social_buzz: roundScore(Math.max(1, popularityScore)),
    comment_sentiment: roundScore(voteAverage * 0.72 + popularityScore * 0.18 + voteConfidence),
    verified_ratings: roundScore(voteAverage || 5),
    screenplay_craft: roundScore(voteAverage * 0.55 + voteConfidence * 2.4 + (runtime >= 90 && runtime <= 180 ? 1.2 : 0.5)),
    theatrical_value: roundScore(popularityScore * 0.45 + (runtime >= 100 ? 2.0 : 1.0) + (revenue > 100000000 ? 1.5 : 0.4)),
  };
  const compositeScore = roundComposite(
    Object.entries(PILLAR_WEIGHTS).reduce((total, [pillar, weight]) => total + scores[pillar] * weight, 0)
  );
  return { scores, compositeScore };
};

const computeCategoryWinners = (evaluated) => {
  if (!evaluated.length) return {};
  const byField = (fn) => evaluated.reduce((best, cur) => (fn(cur) > fn(best) ? cur : best), evaluated[0]);
  return {
    best_rated: byField((m) => Number(m.metadata?.tmdb_rating) || 0).title,
    box_office_leader: byField((m) => Number(m.metadata?.revenue) || 0).title,
    most_popular: byField((m) => Number(m.metadata?.popularity) || 0).title,
    longest_runtime: byField((m) => Number(m.metadata?.runtime) || 0).title,
    overall_composite: byField((m) => m.composite_score).title,
  };
};

const buildMetadataSnapshot = (movie, extras = {}) => ({
  tmdb_id: movie.id,
  imdb_id: movie.imdb_id || null,
  tmdb_rating: Number.isFinite(Number(movie.vote_average)) ? Number(movie.vote_average) : null,
  tmdb_votes: Number(movie.vote_count) || 0,
  imdb_rating: extras.imdbRating ?? null,
  imdb_votes: extras.imdbVotes || '',
  genres: Array.isArray(movie.genres) ? movie.genres.map((g) => g.name) : [],
  budget: Number(movie.budget) || 0,
  revenue: Number(movie.revenue) || 0,
  popularity: Number(movie.popularity) || 0,
  runtime: Number(movie.runtime) || 0,
  release_date: movie.release_date || '',
  review_count: extras.reviewCount || 0,
  audience_sentiment: extras.sentimentLabel || 'Not analyzed',
});

const compareMovies = async ({ titles, searchMovie, getDetails, getExtras = async () => ({}) }) => {
  const movies = await Promise.all(
    titles.map(async (title, index) => {
      const result = await searchMovie(title);
      const match =
        result?.results?.find((movie) => movie.title?.toLowerCase() === title.toLowerCase()) ||
        result?.results?.[0];
      if (!match) throw new Error(`Movie not found: ${title}`);
      const details = (await getDetails(match.id)) || {};
      const merged = { ...match, ...details, comparisonId: `movie-${index + 1}` };
      const extras = await getExtras(merged).catch(() => ({}));
      return { movie: merged, extras };
    })
  );

  const evaluated = movies.map(({ movie, extras }) => {
    const { scores, compositeScore } = scoreMovie(movie);
    const category = verdictCategory(compositeScore);
    const metadata = buildMetadataSnapshot(movie, extras);
    const strengths = [];
    const weaknesses = [];
    if (metadata.tmdb_rating >= 7.5) strengths.push(`High TMDB rating (${metadata.tmdb_rating.toFixed(1)}/10)`);
    if (metadata.revenue > metadata.budget && metadata.revenue > 0) strengths.push('Strong commercial box office return');
    if (scores.screenplay_craft >= 7) strengths.push('Strong narrative craft & vote confidence');
    if (strengths.length === 0) strengths.push('Accessible genre appeal');

    if (metadata.tmdb_rating > 0 && metadata.tmdb_rating < 6.5) weaknesses.push('Moderate audience rating');
    if (metadata.runtime > 180) weaknesses.push(`Extended runtime (${metadata.runtime} min)`);
    if (!metadata.budget && !metadata.revenue) weaknesses.push('Box office financials unavailable on TMDB');
    if (weaknesses.length === 0) weaknesses.push('Pillar weights reflect metadata-derived estimates');

    return {
      id: movie.comparisonId,
      title: movie.title,
      year: movie.release_date ? Number(movie.release_date.slice(0, 4)) : 0,
      language_industry: languageIndustry(movie),
      metadata,
      scores,
      composite_score: compositeScore,
      verdict_category: category,
      theatrical_recommendation:
        category === 'MUST WATCH' || (category === 'GOOD' && scores.theatrical_value >= 7)
          ? 'THEATRE'
          : category === 'BAD / SKIP' || scores.theatrical_value < 4
            ? 'SKIP'
            : 'OTT',
      strengths,
      weaknesses,
      pros: strengths,
      cons: weaknesses,
      audience_fit: scores.theatrical_value >= 7 ? 'Mass & Family Audiences' : 'OTT & Genre Audiences',
      isAiEstimate: false,
    };
  });

  const sorted = [...evaluated].sort((a, b) => b.composite_score - a.composite_score);
  sorted.forEach((item, idx) => { item.rank = idx + 1; });

  const winner = sorted[0];
  const strongestPillar = Object.entries(winner.scores).sort((a, b) => b[1] - a[1])[0][0].replace(/_/g, ' ');
  return {
    mode: 'metadata',
    comparison_summary: {
      winner: winner.title,
      winner_reason: `${winner.title} leads with a composite score of ${winner.composite_score.toFixed(1)}/100 derived from TMDB metadata and audience ratings. Its strongest category is ${strongestPillar}.`,
      total_movies_compared: sorted.length,
    },
    category_winners: computeCategoryWinners(sorted),
    movies: sorted,
  };
};

module.exports = {
  compareMovies,
  verdictCategory,
  PILLAR_WEIGHTS,
  computeCategoryWinners,
  buildMetadataSnapshot,
};
