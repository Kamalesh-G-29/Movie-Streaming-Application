# CINEVORA — Audit, Security, Performance & Verification Reports

## 1. Project Audit Report (Phase 1)

| Area | Initial Audit Finding | Resolution Implemented |
| :--- | :--- | :--- |
| **API Keys & Secrets** | Hardcoded fallback TMDB key in `backend/routes/movies.js` and `backend/models/movie.js` | Removed hardcoded keys; strictly enforced `process.env.TMDB_API_KEY` |
| **Movie Responses** | Fake hardcoded `FALLBACK_MOVIES` array masked TMDB errors | Removed fake responses; implemented real TTL cache (`backend/services/cache.js`) + 429 retry/backoff |
| **Gemini AI Model** | `backend/services/geminiComparison.js` used `gemini-2.5-flash` (returned HTTP 404 NOT_FOUND) | Updated to `gemini-3.5-flash-lite` (verified live) + enriched with real TMDB/review metadata |
| **Streaming Sources** | `js/app.js` used unauthorized 3rd-party embed aggregators (`2embed.cc`, `vidsrc.to`, etc.) without controls | Replaced with `/api/movies/sources/:id` serving official TMDB YouTube trailers & Creative Commons HTML5 `<video>` streams with full controls & WebVTT subtitles |
| **Database Config** | `User.js` passed `{ collection: 'users' }` to `.pre('save')`; Atlas failed in dev when IP unwhitelisted | Fixed Mongoose schema options; added automatic local MongoDB fallback in dev and reconnect recovery in `backend/config/database.js` |
| **Search Suggestions** | `#searchSuggest` hid immediately instead of showing live suggestions | Implemented real-time clickable dropdown suggestions in `setupSearch()` |
| **Discovery & Recommendations** | Missing Upcoming Releases, Year/Rating filters, and Personalized Recommendations | Added `/api/movies/upcoming`, `/api/movies/genres`, `/api/movies/recommendations/personalized`, and Home page sections |

## 2. Security & Performance Report (Phase 5)

### Security Controls Implemented
- **HTTP Security Headers** (`backend/middleware/security.js`): `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `X-XSS-Protection: 1; mode=block`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `Content-Security-Policy`, plus `app.disable('x-powered-by')`.
- **Input Sanitization & Validation**: Strips MongoDB `$` operator keys, prototype pollution keys (`__proto__`, `constructor`, `prototype`), and null bytes from `req.body`, `req.query`, and `req.params`. Added strict email, password length, IMDb ID, and TMDB ID regex validation across auth and movie routes.
- **Rate Limiting**: Sliding-window per-IP rate limiting (`180 req/min` on `/api`, `40 req/15min` on `/api/auth`) with standard `X-RateLimit-*` headers.
- **XSS Protection**: All user/API strings rendered into HTML (`js/app.js`) pass through `escapeHtml()`.
- **Authentication**: Passwords hashed via `bcryptjs` (`10` salt rounds); JWT signed with `process.env.JWT_SECRET`; protected routes enforce Bearer token verification.
- **Dependency Audit (`npm audit --prefix backend`)**: Reported 9 total vulnerabilities (`4 moderate`, `3 high`, `2 critical`), and `npm audit --prefix backend --omit=dev` reported 6 production vulnerabilities (`2 moderate`, `2 high`, `2 critical`: `body-parser`, `ip-address`, `mongoose`, `proxy-addr`, `qs`, `ws`). Upgrading major Express/Mongoose versions requires breaking-change migration and was deferred to preserve compatibility.

### Performance Optimizations Implemented
- **TTL Caching & Request Coalescing**: `ApiCache` (`backend/services/cache.js`) caches TMDB movie lists/details (5 min TTL) and genres (24h TTL) and coalesces concurrent identical requests.
- **Lazy Loading & Skeletons**: `loading="lazy"` on movie posters and `.skeleton-card` shimmer placeholders during async row fetches.
- **Parallel Home Loading**: `renderAll()` fetches personalized recommendations, trending, top-rated, now-playing, upcoming, and popular rows concurrently via `Promise.all`.
- **Database Indexing**: Compound unique indexes on `Watchlist` (`userId, movieId`), `History` (`userId, movieId`), and indexes on `Review`, `SearchHistory`, `Session`, and `MovieReception`.

## 3. Verification & Deployment Report (Phase 7)

### Automated Test Results (`npm test`)
- **22 / 22 tests passed** (`0` failed, `0` skipped) across:
  - `backend/tests/api.test.js` (7 tests: health, Prometheus metrics, auth protection, validation, sanitization, rate limiting, cache coalescing)
  - `backend/tests/audienceReception.test.js` (6 tests: sentiment classification, weight normalization, prediction range, percentage totals, score explanation, review summarization)
  - `backend/tests/frontend.test.js` (5 tests: deduplication, content filtering, XSS escaping/formatting, theme/compare categories, HTML/CSS compliance)
  - `backend/tests/movieComparison.test.js` (2 tests: comparison ranking/metadata, verdict classification)
  - `backend/tests/recommendations.test.js` (2 tests: genre-based personalized recommendations, trending fallback)

### Live Integration Verification (Real Express + MongoDB + TMDB + Gemini)
- `/api/health`: `200 OK` (`database: connected`, `tmdbConfigured: true`, `geminiConfigured: true`)
- `/metrics`: `200 OK` (Prometheus exposition format)
- `/api/movies/trending`, `/upcoming`, `/genres`, `/sources/157336`, `/recommendations/personalized`, `/reception/157336`: All `200 OK` with live TMDB data
- `/api/movies/compare` (`["Interstellar", "Inception"]`): `200 OK`, `mode: ai_enriched`, Gemini `gemini-3.5-flash-lite` + TMDB metadata
- Auth & Watchlist E2E (`/api/auth/register` -> `login` -> `me` -> `/api/watchlist` add/get/delete -> `logout`): All passed and cleaned up test user
- `docker compose config --quiet`: Validated `Dockerfile` + `docker-compose.yml` (App, MongoDB, Prometheus, Grafana)

### Blockers / Environment Notes
- **MongoDB Atlas IP Whitelist**: The Atlas URI in `backend/.env` (`cluster0.ln8ghry.mongodb.net`) could not be reached from the current host IP (`not whitelisted`). Local MongoDB (`127.0.0.1:27017`) connected cleanly via the development fallback. Before deploying to Render, whitelist Render's outbound IPs (or `0.0.0.0/0` if required by Atlas) in MongoDB Atlas Network Access.
- **OMDb & Reddit Keys**: `OMDB_API_KEY` and `REDDIT_CLIENT_ID`/`SECRET` are optional and not currently set in `backend/.env`; the app transparently reports them as unavailable instead of fabricating ratings.
