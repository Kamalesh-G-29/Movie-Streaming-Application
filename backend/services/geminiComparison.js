const { GoogleGenAI } = require('@google/genai');

const PILLARS = ['verified_ratings', 'critical_craft', 'audience_satisfaction', 'theatrical_cultural_impact'];
const WEIGHTS = { verified_ratings: 3.5, critical_craft: 3.5, audience_satisfaction: 2, theatrical_cultural_impact: 1 };
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

const SYSTEM_PROMPT = `You are CINEVORA AI, an authoritative, objective cinematic intelligence and evaluation engine.
Evaluate and rank 2 to 5 movies using the provided verified metadata (TMDB rating, IMDb rating, budget, revenue, popularity, runtime, release date, genres, and user reviews).
Do not invent or fabricate box office figures, ratings, or review counts.
Use exactly four AI evaluation pillars, each scored from 1.0 to 10.0: verified_ratings (35%), critical_craft (35%), audience_satisfaction (20%), theatrical_cultural_impact (10%).
Calculate composite_score exactly as (verified_ratings * 3.5) + (critical_craft * 3.5) + (audience_satisfaction * 2.0) + (theatrical_cultural_impact * 1.0).
Categories: 85.0-100.0 MUST WATCH; 75.0-84.9 GOOD; 65.0-74.9 ABOVE AVERAGE; 50.0-64.9 AVERAGE; below 50.0 BAD / SKIP.
Return ONLY valid raw JSON with keys:
- comparison_summary: { winner, winner_reason (two concise sentences citing factual strengths), total_compared }
- category_winners: { best_rated, box_office_leader, most_popular, critical_craft }
- movies: array of objects each with { rank, title, year, scores: { verified_ratings, critical_craft, audience_satisfaction, theatrical_cultural_impact }, composite_score, verdict_category, recommendation ("THEATRE"|"OTT"|"SKIP"), strengths (array of 2-3 strings), weaknesses (array of 1-2 strings), key_highlights (array of 2-3 strings), verdict_summary }.
Do not wrap JSON in markdown fences.`;

const roundScore = (value) => Math.round(Math.max(1, Math.min(10, Number(value) || 1)) * 10) / 10;
const roundComposite = (value) => Math.round(Math.max(0, Math.min(100, value)) * 10) / 10;

const getVerdictCategory = (score) => {
  if (score >= 85) return 'MUST WATCH';
  if (score >= 75) return 'GOOD';
  if (score >= 65) return 'ABOVE AVERAGE';
  if (score >= 50) return 'AVERAGE';
  return 'BAD / SKIP';
};

const twoSentenceReason = (reason, winner) => {
  const sentences = String(reason || '').match(/[^.!?]+[.!?]+/g) || [];
  if (sentences.length >= 2) return sentences.slice(0, 2).join(' ').trim();
  return `${winner} achieved the highest weighted composite score in this comparison. Its storytelling, audience reception, and craft place it at the top of the ranking.`;
};

const parseModelJson = (text) => {
  const cleaned = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new Error('Gemini returned invalid JSON');
  }
};

const normalizeComparison = (comparison, titles, metadataMap = new Map()) => {
  if (!comparison || !comparison.comparison_summary || !Array.isArray(comparison.movies) || comparison.movies.length !== titles.length) {
    throw new Error('Gemini returned an invalid comparison shape');
  }
  const movies = comparison.movies.map((movie, index) => {
    if (!movie || typeof movie.title !== 'string' || !movie.scores || !PILLARS.every((pillar) => pillar in movie.scores)) {
      throw new Error('Gemini returned incomplete movie scores');
    }
    const scores = Object.fromEntries(PILLARS.map((pillar) => [pillar, roundScore(movie.scores[pillar])]));
    const compositeScore = roundComposite(PILLARS.reduce((total, pillar) => total + scores[pillar] * WEIGHTS[pillar], 0));
    const meta = metadataMap.get(movie.title.toLowerCase()) || {};
    const strengths = Array.isArray(movie.strengths) ? movie.strengths.map(String).slice(0, 4) : (Array.isArray(movie.key_highlights) ? movie.key_highlights.map(String).slice(0, 3) : []);
    const weaknesses = Array.isArray(movie.weaknesses) ? movie.weaknesses.map(String).slice(0, 3) : [];
    return {
      rank: index + 1,
      title: meta.title || movie.title,
      year: meta.year || (Number.isInteger(Number(movie.year)) ? Number(movie.year) : 0),
      metadata: meta.metadata || null,
      scores,
      composite_score: compositeScore,
      verdict_category: getVerdictCategory(compositeScore),
      recommendation: ['THEATRE', 'OTT', 'SKIP'].includes(movie.recommendation) ? movie.recommendation : 'OTT',
      strengths,
      weaknesses,
      key_highlights: Array.isArray(movie.key_highlights) ? movie.key_highlights.map(String).slice(0, 5) : strengths,
      verdict_summary: String(movie.verdict_summary || 'A balanced evaluation across verified ratings, craft, audience satisfaction, and cultural impact.'),
      isAiEstimate: true,
    };
  });

  const winner = movies.reduce((best, movie) => (movie.composite_score > best.composite_score ? movie : best));
  movies.sort((left, right) => right.composite_score - left.composite_score).forEach((movie, index) => { movie.rank = index + 1; });

  return {
    mode: 'ai',
    model: GEMINI_MODEL,
    comparison_summary: {
      winner: winner.title,
      winner_reason: twoSentenceReason(comparison.comparison_summary.winner_reason, winner.title),
      total_compared: movies.length,
    },
    category_winners: comparison.category_winners || {},
    movies,
  };
};

async function getCinevoraComparison(movieList, enrichedMovies = []) {
  if (!Array.isArray(movieList) || movieList.length < 2 || movieList.length > 5 || movieList.some((title) => typeof title !== 'string' || !title.trim())) {
    throw new Error('movieList must contain 2 to 5 non-empty movie titles');
  }
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) throw new Error('GEMINI_API_KEY is not configured');

  const titles = movieList.map((title) => title.trim());
  const metadataMap = new Map();
  for (const item of enrichedMovies) {
    if (item?.title) {
      metadataMap.set(item.title.toLowerCase(), item);
    }
  }

  const contextPrompt = enrichedMovies.length
    ? `Compare and evaluate these films using the following verified TMDB/OMDb/review metadata:\n${JSON.stringify(enrichedMovies, null, 2)}`
    : `Compare and evaluate the following films: ${titles.join(', ')}`;

  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: contextPrompt,
    config: { systemInstruction: SYSTEM_PROMPT, responseMimeType: 'application/json' },
  });
  return normalizeComparison(parseModelJson(response.text), titles, metadataMap);
}

module.exports = { getCinevoraComparison, normalizeComparison, getVerdictCategory, SYSTEM_PROMPT };
