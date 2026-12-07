const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const dns = require('dns');
try {
  dns.setDefaultResultOrder('verbatim');
} catch {
  // Ignore when unsupported
}

const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const connectDB = require('./config/database');
const { securityHeaders, sanitizeInput, createRateLimiter } = require('./middleware/security');
const { requestLogger } = require('./middleware/logger');
const { notFoundApiHandler, errorHandler } = require('./middleware/errorHandler');
const { getMetricsSummary, formatPrometheusMetrics } = require('./services/metrics');
const { tmdbCache } = require('./services/tmdbClient');

const app = express();
app.disable('x-powered-by');

// Core security, logging, and parsing middleware
app.use(securityHeaders);
app.use(requestLogger);

const allowedOrigins = new Set(
  (process.env.FRONTEND_ORIGINS || 'http://localhost:5000,http://127.0.0.1:5000,http://localhost:5500,http://127.0.0.1:5500')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
);
app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || allowedOrigins.has(origin));
  },
}));
app.use(express.json({ limit: '200kb' }));
app.use(sanitizeInput);

// Rate limiting on API routes (skip inside automated unit tests unless explicitly enabled)
const apiLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 180, keyPrefix: 'api' });
const authLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 40, keyPrefix: 'auth' });
if (process.env.NODE_ENV !== 'test') {
  app.use('/api', apiLimiter);
  app.use('/api/auth', authLimiter);
}

// Health & Monitoring endpoints
app.get('/api/health', (req, res) => {
  const connected = mongoose.connection.readyState === 1;
  const metrics = getMetricsSummary(tmdbCache.getStats());
  res.status(connected ? 200 : 503).json({
    status: connected ? 'ok' : 'degraded',
    database: connected ? 'connected' : 'disconnected',
    tmdbConfigured: Boolean((process.env.TMDB_API_KEY || '').trim()),
    geminiConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
    ...metrics,
  });
});

app.get('/metrics', (req, res) => {
  res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
  res.send(formatPrometheusMetrics(tmdbCache.getStats()));
});

// Routes
const authRoutes = require('./routes/auth');
const movieRoutes = require('./routes/movies');
const watchlistRoutes = require('./routes/watchlist');
const historyRoutes = require('./routes/history');
const reviewRoutes = require('./routes/reviews');
const userRoutes = require('./routes/user');
const compareRoutes = require('./routes/compare');
const sessionRoutes = require('./routes/sessions');
const searchHistoryRoutes = require('./routes/searchHistory');

app.use('/api/auth', authRoutes);
app.use('/api/movies', movieRoutes);
app.use('/api/watchlist', watchlistRoutes);
app.use('/api/history', historyRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/user', userRoutes);
app.use('/api/compare', compareRoutes);
app.use('/api/sessions', sessionRoutes);
app.use('/api/search-history', searchHistoryRoutes);

// 404 handler for unknown /api routes
app.use(notFoundApiHandler);

// Serve static frontend files from workspace root
const frontendPath = path.join(__dirname, '..');
app.use(express.static(frontendPath, {
  maxAge: process.env.NODE_ENV === 'production' ? '1d' : 0,
}));

// Fallback route for SPA
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  return res.sendFile(path.join(frontendPath, 'index.html'));
});

// Centralized error handler
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    await connectDB();
    if (connectDB.setupDatabaseRecovery) connectDB.setupDatabaseRecovery();
    const server = app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.error(`Port ${PORT} is already in use. Stop the existing server or set a different PORT in backend/.env.`);
        process.exit(1);
      }
      console.error('Server error:', err.message);
    });
    const shutdown = () => {
      server.close(() => process.exit(0));
    };
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
    return server;
  } catch (err) {
    console.error('Server startup failed:', err.message);
    process.exitCode = 1;
    return null;
  }
}

if (require.main === module) {
  process.on('uncaughtException', (err) => {
    console.error('Uncaught Exception:', err.message);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('Unhandled Rejection:', reason);
  });
  startServer();
}

module.exports = { app, startServer };
