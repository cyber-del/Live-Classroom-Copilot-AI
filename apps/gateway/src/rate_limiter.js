/**
 * In-Memory Token Bucket Rate Limiter
 * Author: Arya Revuru (@arya)
 * 
 * Enforces per-client tap rate limits (max 4 taps per student per minute)
 * to prevent DoS attacks and runaway LLM spend.
 */

class RateLimiter {
  constructor(maxPerWindow = 4, windowSeconds = 60) {
    this.maxPerWindow = maxPerWindow;
    this.windowMs = windowSeconds * 1000;
    // Map<token, Array<timestamp>>
    this.clients = new Map();
  }

  isAllowed(clientToken) {
    if (!clientToken) return { allowed: true, remaining: this.maxPerWindow };

    const now = Date.now();
    const cutoff = now - this.windowMs;

    let timestamps = this.clients.get(clientToken) || [];
    // Evict expired entries
    timestamps = timestamps.filter(t => t > cutoff);

    if (timestamps.length >= this.maxPerWindow) {
      const oldest = timestamps[0];
      const retryAfter = Math.ceil((oldest + this.windowMs - now) / 1000);
      return {
        allowed: false,
        remaining: 0,
        retryAfter: Math.max(1, retryAfter)
      };
    }

    timestamps.push(now);
    this.clients.set(clientToken, timestamps);

    return {
      allowed: true,
      remaining: this.maxPerWindow - timestamps.length,
      retryAfter: 0
    };
  }

  reset() {
    this.clients.clear();
  }
}

module.exports = { RateLimiter };
