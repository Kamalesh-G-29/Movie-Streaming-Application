const mongoose = require('mongoose');

const startedAt = Date.now();
const httpRequestsTotal = new Map();
const httpDurationBuckets = [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];
const durationCounts = new Map();
let totalDurationSum = 0;
let totalRequestCount = 0;
let totalErrors = 0;

function normalizeRoute(req) {
  if (req.route?.path) {
    return `${req.baseUrl || ''}${req.route.path}`;
  }
  const clean = (req.path || '/').split('?')[0];
  return clean.replace(/\/\d+/g, '/:id').replace(/\/tt\d+/g, '/:imdbId');
}

function recordRequest(req, statusCode, durationMs) {
  const method = req.method || 'GET';
  const route = normalizeRoute(req);
  const statusGroup = `${Math.floor(statusCode / 100)}xx`;
  const key = `${method}|${route}|${statusCode}`;
  httpRequestsTotal.set(key, (httpRequestsTotal.get(key) || 0) + 1);

  if (statusCode >= 500) totalErrors += 1;
  totalRequestCount += 1;
  const durationSec = Math.max(0, durationMs / 1000);
  totalDurationSum += durationSec;

  const bucketMap = durationCounts.get(statusGroup) || {
    buckets: new Array(httpDurationBuckets.length).fill(0),
    count: 0,
    sum: 0,
  };
  for (let i = 0; i < httpDurationBuckets.length; i += 1) {
    if (durationSec <= httpDurationBuckets[i]) bucketMap.buckets[i] += 1;
  }
  bucketMap.count += 1;
  bucketMap.sum += durationSec;
  durationCounts.set(statusGroup, bucketMap);
}

function getMetricsSummary(cacheStats = null) {
  return {
    uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    requestsTotal: totalRequestCount,
    errorsTotal: totalErrors,
    avgLatencyMs: totalRequestCount > 0 ? Math.round((totalDurationSum / totalRequestCount) * 10000) / 10 : 0,
    databaseConnected: mongoose.connection.readyState === 1,
    memoryRssMb: Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10,
    cache: cacheStats,
  };
}

function formatPrometheusMetrics(cacheStats = null) {
  const lines = [
    '# HELP cinevora_uptime_seconds Application uptime in seconds.',
    '# TYPE cinevora_uptime_seconds gauge',
    `cinevora_uptime_seconds ${Math.floor((Date.now() - startedAt) / 1000)}`,
    '# HELP cinevora_database_connected MongoDB connection state (1=connected, 0=disconnected).',
    '# TYPE cinevora_database_connected gauge',
    `cinevora_database_connected ${mongoose.connection.readyState === 1 ? 1 : 0}`,
    '# HELP cinevora_process_resident_memory_bytes Resident memory size in bytes.',
    '# TYPE cinevora_process_resident_memory_bytes gauge',
    `cinevora_process_resident_memory_bytes ${process.memoryUsage().rss}`,
    '# HELP cinevora_http_requests_total Total HTTP requests handled.',
    '# TYPE cinevora_http_requests_total counter',
  ];

  for (const [key, count] of httpRequestsTotal.entries()) {
    const [method, route, status] = key.split('|');
    const safeRoute = route.replace(/"/g, '\\"');
    lines.push(`cinevora_http_requests_total{method="${method}",route="${safeRoute}",status="${status}"} ${count}`);
  }

  lines.push(
    '# HELP cinevora_http_request_duration_seconds HTTP request duration histogram.',
    '# TYPE cinevora_http_request_duration_seconds histogram'
  );
  for (const [statusGroup, data] of durationCounts.entries()) {
    httpDurationBuckets.forEach((le, idx) => {
      lines.push(`cinevora_http_request_duration_seconds_bucket{status_group="${statusGroup}",le="${le}"} ${data.buckets[idx]}`);
    });
    lines.push(`cinevora_http_request_duration_seconds_bucket{status_group="${statusGroup}",le="+Inf"} ${data.count}`);
    lines.push(`cinevora_http_request_duration_seconds_sum{status_group="${statusGroup}"} ${data.sum.toFixed(6)}`);
    lines.push(`cinevora_http_request_duration_seconds_count{status_group="${statusGroup}"} ${data.count}`);
  }

  if (cacheStats) {
    lines.push(
      '# HELP cinevora_api_cache_entries Number of cached API entries.',
      '# TYPE cinevora_api_cache_entries gauge',
      `cinevora_api_cache_entries ${cacheStats.size}`,
      '# HELP cinevora_api_cache_hits_total Total API cache hits.',
      '# TYPE cinevora_api_cache_hits_total counter',
      `cinevora_api_cache_hits_total ${cacheStats.hits}`,
      '# HELP cinevora_api_cache_misses_total Total API cache misses.',
      '# TYPE cinevora_api_cache_misses_total counter',
      `cinevora_api_cache_misses_total ${cacheStats.misses}`
    );
  }

  return `${lines.join('\n')}\n`;
}

module.exports = { recordRequest, getMetricsSummary, formatPrometheusMetrics };
