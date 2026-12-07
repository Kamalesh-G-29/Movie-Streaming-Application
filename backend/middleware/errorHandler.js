function notFoundApiHandler(req, res, next) {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({
      success: false,
      message: `API endpoint not found: ${req.method} ${req.originalUrl}`,
    });
  }
  return next();
}

function errorHandler(err, req, res, next) {
  const status = err.statusCode || err.status || 500;
  const isProd = process.env.NODE_ENV === 'production';

  console.error(JSON.stringify({
    level: 'error',
    timestamp: new Date().toISOString(),
    method: req.method,
    path: req.originalUrl,
    status,
    message: err.message,
  }));

  if (err.name === 'ValidationError') {
    return res.status(400).json({
      success: false,
      message: Object.values(err.errors).map((e) => e.message).join(', '),
    });
  }

  if (err.code === 11000) {
    return res.status(409).json({
      success: false,
      message: 'A record with these details already exists.',
    });
  }

  return res.status(status).json({
    success: false,
    message: isProd && status >= 500 ? 'Internal server error' : (err.message || 'Internal server error'),
  });
}

module.exports = { notFoundApiHandler, errorHandler };
