/**
 * Lightweight in-memory TTL cache with in-flight request deduplication.
 * Prevents duplicate concurrent requests to TMDB/OMDb and respects rate limits.
 */
class ApiCache {
  constructor({ defaultTtlMs = 5 * 60 * 1000, maxEntries = 500 } = {}) {
    this.defaultTtlMs = defaultTtlMs;
    this.maxEntries = maxEntries;
    this.store = new Map();
    this.inflight = new Map();
    this.stats = { hits: 0, misses: 0, coalesced: 0 };
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) {
      this.stats.misses += 1;
      return null;
    }
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      this.stats.misses += 1;
      return null;
    }
    // Refresh insertion order for basic LRU eviction
    this.store.delete(key);
    this.store.set(key, entry);
    this.stats.hits += 1;
    return entry.value;
  }

  set(key, value, ttlMs = this.defaultTtlMs) {
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) this.store.delete(oldestKey);
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
    return value;
  }

  async getOrFetch(key, fetcher, ttlMs = this.defaultTtlMs) {
    const cached = this.get(key);
    if (cached !== null) return cached;

    if (this.inflight.has(key)) {
      this.stats.coalesced += 1;
      return this.inflight.get(key);
    }

    const promise = Promise.resolve()
      .then(() => fetcher())
      .then((data) => {
        if (data !== undefined && data !== null) {
          this.set(key, data, ttlMs);
        }
        return data;
      })
      .finally(() => {
        this.inflight.delete(key);
      });

    this.inflight.set(key, promise);
    return promise;
  }

  clear() {
    this.store.clear();
    this.inflight.clear();
  }

  getStats() {
    const total = this.stats.hits + this.stats.misses;
    return {
      size: this.store.size,
      maxEntries: this.maxEntries,
      hits: this.stats.hits,
      misses: this.stats.misses,
      coalesced: this.stats.coalesced,
      hitRate: total > 0 ? Math.round((this.stats.hits / total) * 1000) / 10 : 0,
    };
  }
}

module.exports = { ApiCache };
