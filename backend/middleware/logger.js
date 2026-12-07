const { recordRequest } = require('../services/metrics');

function requestLogger(req, res, next) {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    recordRequest(req, res.statusCode, durationMs);
    if (req.path.startsWith('/api') || res.statusCode >= 400) {
      const entry = {
        level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
        timestamp: new Date().toISOString(),
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs: Math.round(durationMs * 10) / 10,
      };
      if (process.env.NODE_ENV !== 'test') {
        console.log(JSON.stringify(entry));
      }
    }
  });
  next();
}

module.exports = { requestLogger };
