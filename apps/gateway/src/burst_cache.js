/**
 * Shared Burst Cache & Request Coalescer
 * Author: Arya Revuru (@arya)
 * 
 * Coalesces simultaneous student taps into a single shared LLM computation,
 * eliminating cost spikes and preventing 429 rate limits.
 */

const crypto = require('crypto');

class BurstCache {
  constructor(ttlMs = 15000) {
    this.ttlMs = ttlMs;
    // Map<cacheKey, { explanation, expiresAt }>
    this.cache = new Map();
    // Map<cacheKey, Promise<ExplanationResponse>>
    this.inFlight = new Map();
  }

  generateKey(sessionId, latestSegmentId, targetLanguage) {
    const raw = `${sessionId}:${latestSegmentId || 'none'}:${targetLanguage}`;
    return crypto.createHash('sha256').update(raw).digest('hex').substring(0, 16);
  }

  async getOrCompute(sessionId, latestSegmentId, targetLanguage, computeFn) {
    const key = this.generateKey(sessionId, latestSegmentId, targetLanguage);
    const now = Date.now();

    // 1. Check existing cached result
    if (this.cache.has(key)) {
      const entry = this.cache.get(key);
      if (entry.expiresAt > now) {
        return {
          ...entry.data,
          isCached: true
        };
      }
      this.cache.delete(key);
    }

    // 2. Check in-flight promise (coalesce simultaneous requests)
    if (this.inFlight.has(key)) {
      const inFlightResult = await this.inFlight.get(key);
      return {
        ...inFlightResult,
        isCached: true
      };
    }

    // 3. Execute fresh computation and share promise
    const computationPromise = (async () => {
      try {
        const result = await computeFn();
        this.cache.set(key, {
          data: result,
          expiresAt: Date.now() + this.ttlMs
        });
        return result;
      } finally {
        this.inFlight.delete(key);
      }
    })();

    this.inFlight.set(key, computationPromise);
    const finalResult = await computationPromise;
    return {
      ...finalResult,
      isCached: false
    };
  }

  clear() {
    this.cache.clear();
    this.inFlight.clear();
  }
}

module.exports = { BurstCache };
