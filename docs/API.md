# CINEVORA REST API Documentation

Base URL: `http://localhost:5000` (local) or your deployed HTTPS Render service URL.

All error responses follow a consistent JSON envelope:

```json
{
  "success": false,
  "message": "Human-readable error description"
}
```

## Health & Monitoring

- `GET /api/health` — Returns service health (`200` when MongoDB is connected, `503` when degraded), uptime, memory usage, cache statistics, and TMDB/Gemini configuration flags.
- `GET /metrics` — Exposes Prometheus exposition format (`text/plain; version=0.0.4`) including `cinevora_uptime_seconds`, `cinevora_database_connected`, `cinevora_http_requests_total`, `cinevora_http_request_duration_seconds`, and cache counters.

## Authentication (`/api/auth`)

- `POST /api/auth/register` — Register user (`{ email, password, name }`). Validates email format and password length (5–128 chars).
- `POST /api/auth/login` — Authenticate and receive JWT token (`7d` expiry) + session tracking.
- `POST /api/auth/logout` *(Bearer JWT)* — Close active user session and record session duration.
- `GET /api/auth/me` *(Bearer JWT)* — Return authenticated user profile.

## Movie Discovery & Streaming (`/api/movies`)

- `GET /api/movies/trending?page=1` — Trending daily movies (cached 5 min).
- `GET /api/movies/top-rated?page=1` — Top-rated movies.
- `GET /api/movies/now-playing?page=1` — Currently playing in theaters.
- `GET /api/movies/upcoming?page=1` — Upcoming theatrical releases.
- `GET /api/movies/popular?page=1` — Popular movies.
- `GET /api/movies/genres` — Official TMDB genre list (cached 24h).
- `GET /api/movies/discover?genre=28&language=en&year=2024&min_rating=7&sort=popularity.desc&page=1` — Filtered movie discovery.
- `GET /api/movies/search/:query?with_original_language=en&year=2024&page=1` — Movie title search.
- `GET /api/movies/detail/:id` — Detailed movie metadata with credits, videos, and recommendations.
- `GET /api/movies/find/:imdbId` — Lookup TMDB movie by IMDb ID (`tt...`).
- `GET /api/movies/sources/:id` — Returns legally authorized playback sources (TMDB official YouTube trailers/clips and authorized Creative Commons HTML5 streams).

## AI Intelligence (`/api/movies` & `/api/compare`)

- `GET|POST /api/movies/recommendations/personalized` — Analyzes watchlist & viewing history (from MongoDB when JWT supplied, or `{ watchedIds, watchlistIds, genres }`) to recommend matching movies while excluding already-watched titles.
- `GET /api/movies/reception/:movieId` — Audience reception prediction (0–100), weight breakdown explanation, sentiment distribution, source ratings (TMDB, OMDb/IMDb, CINEVORA reviews, Reddit), and review summary.
- `POST /api/movies/compare` — Compare 2–5 movies (`{ movies: ["Interstellar", "Inception"] }`). Combines factual TMDB/review metadata with Gemini AI (`gemini-3.5-flash-lite`) evaluations, category winners, strengths, weaknesses, and verdict scores.
- `POST /api/movies/compare-ai` & `POST /api/compare` — Direct AI comparison endpoint.

## User Data (`/api/watchlist`, `/api/history`, `/api/reviews`, `/api/user`, `/api/search-history`, `/api/sessions`)

- `GET|POST|DELETE /api/watchlist` *(Bearer JWT)* — Manage user watchlist.
- `GET|POST|DELETE /api/history` *(Bearer JWT)* — Manage viewing history.
- `POST /api/history/watch/start` & `PATCH /api/history/watch/update` *(Bearer JWT)* — Track playback start, watch duration, and continue-watching progress percentage.
- `GET /api/reviews/:movieId` — Fetch movie reviews with classified sentiment.
- `GET|POST|DELETE /api/reviews` *(Bearer JWT)* — Create/delete authenticated user reviews.
- `PUT /api/user/profile` *(Bearer JWT)* — Update user name and email.
- `GET|POST|DELETE /api/search-history` *(Bearer JWT)* — Manage search history.
- `GET|POST /api/sessions` *(Bearer JWT)* — View active/past sessions.
