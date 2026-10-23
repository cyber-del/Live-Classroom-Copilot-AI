/**
 * Observability, Metrics & Telemetry Collector for Klarity
 * Author: Arya Revuru (@arya)
 * 
 * Tracks system uptime, request counts, p50/p95 latency, cache efficiency,
 * and token spend against the $2.50 hard session limit.
 */

class MetricsCollector {
  constructor() {
    this.startTime = Date.now();
    this.totalRequests = 0;
    this.totalSessions = 0;
    this.totalSegments = 0;
    this.totalExplains = 0;
    this.cachedExplains = 0;
    this.totalTaps = 0;
    this.rateLimitBlocks = 0;
    this.latencies = [];
    this.totalSpendUSD = 0.0;
    this.costCeilingUSD = 2.50;
  }

  recordRequest(latencyMs) {
    this.totalRequests++;
    this.latencies.push(latencyMs);
    if (this.latencies.length > 1000) {
      this.latencies.shift(); // Keep rolling window of 1000 requests
    }
  }

  recordSession() { this.totalSessions++; }
  recordSegment() { this.totalSegments++; }
  
  recordExplain(isCached, latencyMs, estimatedCostUSD = 0.002475) {
    this.totalExplains++;
    if (isCached) {
      this.cachedExplains++;
    } else {
      this.totalSpendUSD += estimatedCostUSD;
    }
    this.recordRequest(latencyMs);
  }

  recordTap() { this.totalTaps++; }
  recordRateLimit() { this.rateLimitBlocks++; }

  getPercentiles() {
    if (this.latencies.length === 0) return { p50: 0, p95: 0 };
    const sorted = [...this.latencies].sort((a, b) => a - b);
    return {
      p50: sorted[Math.floor(0.50 * sorted.length)],
      p95: sorted[Math.floor(0.95 * sorted.length)]
    };
  }

  isCostCeilingReached() {
    return this.totalSpendUSD >= this.costCeilingUSD;
  }

  getSnapshot() {
    const uptimeSec = Math.floor((Date.now() - this.startTime) / 1000);
    const { p50, p95 } = this.getPercentiles();
    const cacheHitRatio = this.totalExplains > 0 ? (this.cachedExplains / this.totalExplains) : 0;

    return {
      status: "healthy",
      uptimeSeconds: uptimeSec,
      telemetry: {
        totalRequests: this.totalRequests,
        totalSessions: this.totalSessions,
        totalSegmentsProcessed: this.totalSegments,
        totalExplainsRequested: this.totalExplains,
        cachedExplains: this.cachedExplains,
        cacheHitRatio: Math.round(cacheHitRatio * 1000) / 10, // e.g. 96.0%
        totalConfusionTaps: this.totalTaps,
        rateLimitBlocks: this.rateLimitBlocks
      },
      performance: {
        p50LatencyMs: Math.round(p50 * 10) / 10,
        p95LatencyMs: Math.round(p95 * 10) / 10
      },
      economics: {
        totalSpendUSD: Math.round(this.totalSpendUSD * 10000) / 10000,
        costCeilingUSD: this.costCeilingUSD,
        circuitBreakerActive: this.isCostCeilingReached()
      }
    };
  }

  toPrometheusFormat() {
    const snap = this.getSnapshot();
    return `# HELP klarity_uptime_seconds Process uptime in seconds
# TYPE klarity_uptime_seconds gauge
klarity_uptime_seconds ${snap.uptimeSeconds}

# HELP klarity_requests_total Total HTTP requests handled
# TYPE klarity_requests_total counter
klarity_requests_total ${snap.telemetry.totalRequests}

# HELP klarity_segments_total Total speech segments processed
# TYPE klarity_segments_total counter
klarity_segments_total ${snap.telemetry.totalSegmentsProcessed}

# HELP klarity_explains_total Total explanation requests handled
# TYPE klarity_explains_total counter
klarity_explains_total ${snap.telemetry.totalExplainsRequested}

# HELP klarity_burst_cache_hit_ratio Proportion of explanations served from cache
# TYPE klarity_burst_cache_hit_ratio gauge
klarity_burst_cache_hit_ratio ${snap.telemetry.cacheHitRatio / 100}

# HELP klarity_latency_p95_ms 95th percentile request latency
# TYPE klarity_latency_p95_ms gauge
klarity_latency_p95_ms ${snap.performance.p95LatencyMs}

# HELP klarity_session_spend_usd Total estimated LLM token expenditure
# TYPE klarity_session_spend_usd gauge
klarity_session_spend_usd ${snap.economics.totalSpendUSD}
`;
  }
}

module.exports = { MetricsCollector };
