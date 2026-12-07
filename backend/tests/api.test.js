const test = require('node:test');
const assert = require('node:assert/strict');
const { app } = require('../server');
const { ApiCache } = require('../services/cache');
const { sanitizeValue, createRateLimiter, clearRateLimits } = require('../middleware/security');

let server;
let baseUrl;

test.before(async () => {
  process.env.NODE_ENV = 'test';
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('GET /api/health returns service status, metrics, and security headers', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  const data = await res.json();
  assert.ok([200, 503].includes(res.status));
  assert.ok(typeof data.uptimeSeconds === 'number');
  assert.ok(data.cache && typeof data.cache.hits === 'number');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.ok(res.headers.get('content-security-policy').includes("default-src 'self'"));
});

test('GET /metrics exposes Prometheus exposition format', async () => {
  const res = await fetch(`${baseUrl}/metrics`);
  const text = await res.text();
  assert.equal(res.status, 200);
  assert.ok(text.includes('cinevora_uptime_seconds'));
  assert.ok(text.includes('cinevora_http_requests_total'));
  assert.ok(text.includes('cinevora_api_cache_entries'));
});

test('protected routes reject missing JWT tokens with 401', async () => {
  const res = await fetch(`${baseUrl}/api/auth/me`);
  assert.equal(res.status, 401);
  const data = await res.json();
  assert.equal(data.success, false);
});

test('API validation rejects malformed movie IDs and invalid comparison payloads', async () => {
  const invalidDetail = await fetch(`${baseUrl}/api/movies/detail/not-a-number`);
  assert.equal(invalidDetail.status, 400);

  const invalidSources = await fetch(`${baseUrl}/api/movies/sources/abc`);
  assert.equal(invalidSources.status, 400);

  const invalidImdb = await fetch(`${baseUrl}/api/movies/find/invalid`);
  assert.equal(invalidImdb.status, 400);

  const dupCompare = await fetch(`${baseUrl}/api/movies/compare`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ movies: ['Inception', 'inception'] }),
  });
  assert.equal(dupCompare.status, 400);

  const unknownApi = await fetch(`${baseUrl}/api/non-existent-endpoint`);
  assert.equal(unknownApi.status, 404);
});

test('sanitizeValue strips MongoDB $ operators and null bytes', () => {
  const dirty = { email: ' user@test.com\0 ', $gt: '', nested: { $ne: 1, ok: 'hello' } };
  const clean = sanitizeValue(dirty);
  assert.equal(clean.email, 'user@test.com');
  assert.equal('$gt' in clean, false);
  assert.equal('$ne' in clean.nested, false);
  assert.equal(clean.nested.ok, 'hello');
});

test('createRateLimiter blocks requests exceeding threshold', () => {
  clearRateLimits();
  const limiter = createRateLimiter({ windowMs: 60000, max: 2, keyPrefix: 'test' });
  const req = { ip: '10.0.0.1' };
  const res = { headers: {}, statusCode: 200, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  let nextCount = 0;
  limiter(req, res, () => { nextCount += 1; });
  limiter(req, res, () => { nextCount += 1; });
  limiter(req, res, () => { nextCount += 1; });
  assert.equal(nextCount, 2);
  assert.equal(res.statusCode, 429);
});

test('ApiCache caches values and coalesces concurrent identical fetches', async () => {
  const cache = new ApiCache({ defaultTtlMs: 5000 });
  let calls = 0;
  const fetcher = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 20));
    return { ok: true };
  };
  const [a, b] = await Promise.all([
    cache.getOrFetch('key1', fetcher),
    cache.getOrFetch('key1', fetcher),
  ]);
  assert.deepEqual(a, { ok: true });
  assert.deepEqual(b, { ok: true });
  assert.equal(calls, 1);

  const c = await cache.getOrFetch('key1', fetcher);
  assert.deepEqual(c, { ok: true });
  assert.equal(calls, 1);
  assert.equal(cache.getStats().hits, 1);
});
