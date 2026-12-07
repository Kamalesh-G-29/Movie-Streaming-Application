# CINEVORA — Movie Streaming, Discovery & AI Comparison Platform

CINEVORA is a full-stack movie entertainment platform for discovering, streaming legally authorized trailers and open-license films, analyzing audience reception, and comparing movies with AI intelligence.

## Key Features

- **Intelligent Movie Discovery**: Trending, Top Rated, Now Playing, Upcoming Releases, Most Popular, Genre & Year/Rating filtering, real-time search suggestions dropdown, voice search, and personalized recommendations.
- **Authorized Movie Player**: Responsive modal player supporting official TMDB YouTube trailers/teasers and an HTML5 `<video>` player with Play/Pause, Volume & Mute, Progress seek bar, WebVTT Subtitles, Fullscreen, source availability checks, and Continue Watching resume.
- **AI Movie Intelligence**:
  - **Audience Reception Prediction (0–100)**: Combines TMDB, IMDb (OMDb), CINEVORA review sentiment, and optional Reddit social sentiment with transparent weight explanations and review summarization.
  - **AI Movie Comparison (2–5 films)**: Compares factual TMDB/OMDb metadata (ratings, genres, budget, revenue, popularity, runtime, release date) alongside Gemini (`gemini-3.5-flash-lite`) multi-pillar evaluations, category-wise winners, strengths/weaknesses, and Chart.js visualizations.
  - **Personalized Recommendations**: Analyzes watchlist and viewing history genres while excluding already-watched titles.
- **Security & Observability**: Security headers (CSP, `X-Frame-Options`, `X-Content-Type-Options`), NoSQL `$` operator input sanitization, per-IP rate limiting, centralized error handling, structured JSON logging, `/api/health`, and Prometheus `/metrics`.

## Tech Stack

- **Frontend**: HTML5, CSS3 (30 themes), Vanilla JavaScript, Chart.js, Font Awesome
- **Backend**: Node.js, Express.js, Mongoose, MongoDB
- **External APIs**: TMDB API (required), Gemini API (optional AI comparison), OMDb API (optional IMDb ratings), Reddit OAuth API (optional social sentiment)
- **DevOps & Monitoring**: Docker, Docker Compose, Prometheus, Grafana, GitHub Actions CI/CD

## Setup & Local Run

### Requirements
- Node.js 20+
- MongoDB (local or MongoDB Atlas)
- `TMDB_API_KEY` (required)

### Installation

```bash
npm install
npm install --prefix backend
```

Create `backend/.env` from `backend/.env.example`:

```env
PORT=5000
NODE_ENV=development
MONGODB_URI=mongodb://127.0.0.1:27017/cinevora
FRONTEND_ORIGINS=http://localhost:5000,http://127.0.0.1:5000,http://localhost:5500,http://127.0.0.1:5500
JWT_SECRET=replace-with-a-long-random-secret
TMDB_API_KEY=your-tmdb-api-key
OMDB_API_KEY=your-omdb-api-key
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=gemini-3.5-flash-lite
```

### Start the Server

```bash
npm start
```

Open [http://localhost:5000](http://localhost:5000). For development auto-reload, run `npm run dev`.

## Automated Testing

Run the full backend, API, AI, and frontend test suite:

```bash
npm test
```

## Docker & Monitoring Stack

Start the full production stack (App + MongoDB + Prometheus + Grafana):

```bash
docker compose up -d --build
```

- **App**: `http://localhost:5000`
- **Health**: `http://localhost:5000/api/health`
- **Prometheus Metrics**: `http://localhost:5000/metrics` and Prometheus UI at `http://localhost:9090`
- **Grafana**: `http://localhost:3001`

## API Reference

See [docs/API.md](docs/API.md) for full endpoint specifications.
