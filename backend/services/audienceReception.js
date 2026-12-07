const mongoose = require('mongoose');
const MovieReception = require('../models/MovieReception');
const Review = require('../models/Review');
const { classifySentiment } = require('./sentiment');
const { tmdbFetch } = require('./tmdbClient');

const OMDB_BASE = 'https://www.omdbapi.com/';
const REDDIT_TOKEN_URL = 'https://www.reddit.com/api/v1/access_token';
const REDDIT_API_BASE = 'https://oauth.reddit.com';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

const getFetch = () => {
  if (typeof globalThis.fetch === 'function') return globalThis.fetch;
  try {
    const mod = require('node-fetch');
    return typeof mod === 'function' ? mod : mod.default;
  } catch {
    return null;
  }
};

async function readJson(response, source) {
  if (!response.ok) throw new Error(`${source} returned HTTP ${response.status}`);
  return response.json();
}

async function fetchExternal(url, options = {}, source) {
  const fetchFn = getFetch();
  if (!fetchFn) throw new Error(`${source} request failed (Fetch unavailable)`);
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 10000) : null;
  try {
    const { timeout, ...restOptions } = options;
    return await fetchFn(url, {
      signal: controller?.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'CINEVORA/2.0',
        ...(restOptions.headers || {}),
      },
      ...restOptions,
    });
  } catch (err) {
    const code = err.code || err.type || err.name;
    throw new Error(`${source} request failed${code ? ` (${code})` : ''}`);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

async function getTmdbMovie(movieId) {
  const movie = await tmdbFetch(`/movie/${encodeURIComponent(movieId)}`);
  if (!movie || movie.status_code || !movie.id) {
    const err = new Error('Movie was not found on TMDB');
    err.statusCode = 404;
    throw err;
  }
  return movie;
}

async function getOmdbRating(imdbId) {
  const apiKey = (process.env.OMDB_API_KEY || '').trim();
  if (!apiKey || apiKey === 'your-omdb-api-key') {
    return { rating: null, votes: '', status: { available: false, message: 'OMDb API key is not configured' } };
  }
  if (!imdbId) {
    return { rating: null, votes: '', status: { available: false, message: 'IMDb ID is not available' } };
  }

  const url = new URL(OMDB_BASE);
  url.search = new URLSearchParams({ apikey: apiKey, i: imdbId, r: 'json' });
  const data = await readJson(await fetchExternal(url.toString(), {}, 'OMDb'), 'OMDb');
  const imdbRating = Number(data.imdbRating);
  if (data.Response !== 'True' || !Number.isFinite(imdbRating)) {
    return { rating: null, votes: '', status: { available: false, message: data.Error || 'IMDb rating is unavailable' } };
  }
  return {
    rating: imdbRating,
    votes: data.imdbVotes || '',
    status: { available: true, message: '' },
  };
}

async function getRedditSentiment(title, releaseDate) {
  const { REDDIT_CLIENT_ID, REDDIT_CLIENT_SECRET, REDDIT_USER_AGENT } = process.env;
  if (!REDDIT_CLIENT_ID || !REDDIT_CLIENT_SECRET || !REDDIT_USER_AGENT) {
    return {
      social: { total: 0, engagement: 0, positive: 0, neutral: 0, negative: 0, source: 'Reddit' },
      status: { available: false, message: 'Reddit API credentials are not configured' },
    };
  }

  const auth = Buffer.from(`${REDDIT_CLIENT_ID}:${REDDIT_CLIENT_SECRET}`).toString('base64');
  const tokenResponse = await fetchExternal(REDDIT_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': REDDIT_USER_AGENT,
    },
    body: 'grant_type=client_credentials',
  }, 'Reddit OAuth');
  const tokenData = await readJson(tokenResponse, 'Reddit OAuth');
  if (!tokenData.access_token) throw new Error('Reddit OAuth did not return an access token');

  const year = String(releaseDate || '').slice(0, 4);
  const query = [title, year].filter(Boolean).join(' ');
  const url = new URL(`${REDDIT_API_BASE}/search.json`);
  url.search = new URLSearchParams({ q: query, sort: 'relevance', limit: '50', type: 'link' });
  const searchResponse = await fetchExternal(url.toString(), {
    headers: {
      Authorization: `Bearer ${tokenData.access_token}`,
      'User-Agent': REDDIT_USER_AGENT,
    },
  }, 'Reddit Search');
  const searchData = await readJson(searchResponse, 'Reddit Search');
  const posts = (searchData.data?.children || []).map((item) => item.data).filter(Boolean);
  const counts = { total: posts.length, engagement: 0, positive: 0, neutral: 0, negative: 0, source: 'Reddit' };
  for (const post of posts) {
    const sentiment = classifySentiment(`${post.title || ''} ${post.selftext || ''}`);
    const reactions = Math.max(0, Number(post.score) || 0) + Math.max(0, Number(post.num_comments) || 0);
    counts.engagement += reactions;
    counts[sentiment] += reactions || 1;
  }
  return { social: counts, status: { available: true, message: '' } };
}

function summarizeSentiment(reviews, social) {
  const counts = { positive: 0, neutral: 0, negative: 0 };
  for (const review of reviews) {
    counts[classifySentiment(review.text)] += 1;
  }
  for (const sentiment of ['positive', 'neutral', 'negative']) {
    counts[sentiment] += social[sentiment] || 0;
  }

  const total = counts.positive + counts.neutral + counts.negative;
  const percentages = { positive: 0, neutral: 0, negative: 0 };
  if (total) {
    const values = Object.entries(counts)
      .map(([key, value]) => {
        const exact = (value / total) * 100;
        percentages[key] = Math.floor(exact);
        return { key, remainder: exact - percentages[key] };
      })
      .sort((a, b) => b.remainder - a.remainder);
    const remaining = 100 - Object.values(percentages).reduce((sum, value) => sum + value, 0);
    for (let index = 0; index < remaining; index += 1) {
      percentages[values[index].key] += 1;
    }
  }
  return { counts, percentages, total };
}

function calculatePrediction({ tmdbRating, imdbRating, reviews, social }) {
  const candidates = [];
  if (Number.isFinite(tmdbRating) && tmdbRating > 0) {
    candidates.push({ key: 'tmdb', label: 'TMDB Rating', value: tmdbRating * 10, weight: 0.35 });
  }
  if (Number.isFinite(imdbRating) && imdbRating > 0) {
    candidates.push({ key: 'imdb', label: 'IMDb Rating', value: imdbRating * 10, weight: 0.35 });
  }
  if (reviews.length) {
    const reviewCounts = { positive: 0, neutral: 0, negative: 0 };
    for (const review of reviews) reviewCounts[classifySentiment(review.text)] += 1;
    const total = reviews.length;
    candidates.push({
      key: 'reviews',
      label: 'CINEVORA Reviews',
      value: ((reviewCounts.positive + reviewCounts.neutral * 0.5) / total) * 100,
      weight: 0.15,
    });
  }
  const socialSampleSize = social.positive + social.neutral + social.negative;
  if (socialSampleSize > 0) {
    candidates.push({
      key: 'social',
      label: 'Social Sentiment',
      value: ((social.positive + social.neutral * 0.5) / socialSampleSize) * 100,
      weight: 0.15,
    });
  }

  const weightTotal = candidates.reduce((sum, item) => sum + item.weight, 0);
  if (!weightTotal) return null;
  return Math.round(candidates.reduce((sum, item) => sum + item.value * item.weight, 0) / weightTotal);
}

function buildScoreExplanation({ tmdbRating, imdbRating, reviews, social }) {
  const components = [];
  const rawComponents = [];
  if (Number.isFinite(tmdbRating) && tmdbRating > 0) {
    rawComponents.push({ name: 'TMDB Rating', rawScore: Math.round(tmdbRating * 10), baseWeight: 35 });
  }
  if (Number.isFinite(imdbRating) && imdbRating > 0) {
    rawComponents.push({ name: 'IMDb Rating', rawScore: Math.round(imdbRating * 10), baseWeight: 35 });
  }
  if (reviews.length) {
    const counts = { positive: 0, neutral: 0, negative: 0 };
    for (const r of reviews) counts[classifySentiment(r.text)] += 1;
    rawComponents.push({
      name: 'CINEVORA Review Sentiment',
      rawScore: Math.round(((counts.positive + counts.neutral * 0.5) / reviews.length) * 100),
      baseWeight: 15,
    });
  }
  const socialSample = (social.positive || 0) + (social.neutral || 0) + (social.negative || 0);
  if (socialSample > 0) {
    rawComponents.push({
      name: 'Social Sentiment (Reddit)',
      rawScore: Math.round(((social.positive + social.neutral * 0.5) / socialSample) * 100),
      baseWeight: 15,
    });
  }

  const totalWeight = rawComponents.reduce((s, c) => s + c.baseWeight, 0);
  for (const item of rawComponents) {
    const normalizedWeight = Math.round((item.baseWeight / totalWeight) * 100);
    components.push({
      source: item.name,
      score: item.rawScore,
      normalizedWeight,
    });
  }
  return {
    formula: 'Weighted average of available rating and sentiment signals (weights normalized to 100% when sources are unavailable).',
    components,
  };
}

function summarizeReviewsText(reviews) {
  if (!Array.isArray(reviews) || reviews.length === 0) {
    return {
      available: false,
      summary: 'No user reviews submitted yet on CINEVORA. Add a review below to contribute to sentiment analysis.',
      highlights: [],
    };
  }
  const counts = { positive: 0, neutral: 0, negative: 0 };
  let starSum = 0;
  for (const r of reviews) {
    counts[classifySentiment(r.text)] += 1;
    starSum += Number(r.stars) || 0;
  }
  const avgStars = (starSum / reviews.length).toFixed(1);
  const dominant = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
  const snippets = reviews.slice(0, 3).map((r) => String(r.text || '').trim()).filter(Boolean);
  return {
    available: true,
    summary: `Based on ${reviews.length} verified CINEVORA user review${reviews.length > 1 ? 's' : ''} (avg ${avgStars}/5★), audience tone is predominantly ${dominant} (${counts.positive} positive, ${counts.neutral} neutral, ${counts.negative} negative).`,
    highlights: snippets.map((text) => (text.length > 120 ? `${text.slice(0, 117)}...` : text)),
  };
}

async function refreshExternalSources(movie, cached) {
  if (cached && Date.now() - cached.checkedAt.getTime() < CACHE_TTL_MS) return cached;

  const [imdbResult, socialResult] = await Promise.all([
    getOmdbRating(movie.imdb_id).catch((error) => ({
      rating: null,
      votes: '',
      status: { available: false, message: error.message },
    })),
    getRedditSentiment(movie.title, movie.release_date).catch((error) => ({
      social: { total: 0, engagement: 0, positive: 0, neutral: 0, negative: 0, source: 'Reddit' },
      status: { available: false, message: error.message },
    })),
  ]);

  const payload = {
    movieId: String(movie.id),
    tmdbRating: movie.vote_average != null && Number.isFinite(Number(movie.vote_average))
      ? Number(movie.vote_average)
      : null,
    tmdbVotes: Number(movie.vote_count) || 0,
    imdbRating: imdbResult.rating,
    imdbVotes: imdbResult.votes,
    social: socialResult.social,
    sourceStatus: { imdb: imdbResult.status, social: socialResult.status },
    checkedAt: new Date(),
  };

  if (mongoose.connection.readyState === 1) {
    return MovieReception.findOneAndUpdate(
      { movieId: String(movie.id) },
      payload,
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }
  return payload;
}

async function getAudienceReception(movieId) {
  const movie = await getTmdbMovie(movieId);
  const dbReady = mongoose.connection.readyState === 1;
  const cached = dbReady ? await MovieReception.findOne({ movieId: String(movie.id) }) : null;
  const snapshot = await refreshExternalSources(movie, cached);
  const reviews = dbReady ? await Review.find({ movieId: String(movie.id) }).select('text stars') : [];
  const social = snapshot.social || { total: 0, engagement: 0, positive: 0, neutral: 0, negative: 0, source: 'Reddit' };
  const sentiment = summarizeSentiment(reviews, social);
  const score = calculatePrediction({
    tmdbRating: snapshot.tmdbRating,
    imdbRating: snapshot.imdbRating,
    reviews,
    social,
  });
  const explanation = buildScoreExplanation({
    tmdbRating: snapshot.tmdbRating,
    imdbRating: snapshot.imdbRating,
    reviews,
    social,
  });
  const reviewSummary = summarizeReviewsText(reviews);

  const imdbStatus = snapshot.sourceStatus?.imdb?.toObject ? snapshot.sourceStatus.imdb.toObject() : (snapshot.sourceStatus?.imdb || {});
  const socialObj = social.toObject ? social.toObject() : social;
  const socialStatus = snapshot.sourceStatus?.social?.toObject ? snapshot.sourceStatus.social.toObject() : (snapshot.sourceStatus?.social || {});

  return {
    movie: { id: String(movie.id), title: movie.title },
    score,
    prediction: score === null ? 'Not enough data' : score >= 70 ? 'Likely positive' : score >= 45 ? 'Mixed reception' : 'At risk of negative reception',
    confidence: Math.min(100, Math.round(
      (Math.min(snapshot.tmdbVotes || 0, 1000) / 1000) * 35
      + (snapshot.imdbRating ? 25 : 0)
      + (Math.min(reviews.length, 50) / 50) * 20
      + (Math.min(social.total || 0, 50) / 50) * 20
    )),
    explanation,
    reviewSummary,
    sentiment: { ...sentiment, reviews: reviews.length, social: social.total || 0 },
    sources: {
      tmdb: { rating: snapshot.tmdbRating, scale: 10, votes: snapshot.tmdbVotes || 0, available: snapshot.tmdbRating !== null },
      imdb: {
        rating: snapshot.imdbRating,
        scale: 10,
        votes: snapshot.imdbVotes || '',
        ...imdbStatus,
      },
      reviews: {
        count: reviews.length,
        averageStars: reviews.length
          ? Math.round((reviews.reduce((sum, review) => sum + review.stars, 0) / reviews.length) * 10) / 10
          : null,
      },
      social: { ...socialObj, ...socialStatus },
    },
    updatedAt: snapshot.checkedAt,
  };
}

module.exports = {
  getAudienceReception,
  calculatePrediction,
  summarizeSentiment,
  buildScoreExplanation,
  summarizeReviewsText,
};
