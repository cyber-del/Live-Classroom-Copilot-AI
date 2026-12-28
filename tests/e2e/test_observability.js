/**
 * Phase 4 Observability & Production Hardening Test
 * Author: Arya Revuru (@arya)
 * 
 * Verifies:
 *   1. JSON & Prometheus telemetry scraping (/api/metrics)
 *   2. Instant interactive demo mode seeding (/api/demo/seed)
 *   3. Rate limiting enforcement (HTTP 429 on >4 taps/minute)
 */

const { EventEmitter } = require('events');
const { server } = require('../../apps/gateway/dist/server');
const { getRealLogLineCount } = require('../../apps/gateway/src/llm/logger');

class MockIncomingMessage extends EventEmitter {
  constructor(method, url, body = null, headers = {}) {
    super();
    this.method = method;
    this.url = url;
    this.headers = { 'content-type': 'application/json', ...headers };
    this.bodyPayload = body ? JSON.stringify(body) : null;
  }
  send() {
    process.nextTick(() => {
      if (this.bodyPayload) this.emit('data', Buffer.from(this.bodyPayload));
      this.emit('end');
    });
  }
}

class MockServerResponse extends EventEmitter {
  constructor() {
    super();
    this.statusCode = 200;
    this.headers = {};
    this.chunks = [];
  }
  writeHead(code, headers = {}) {
    this.statusCode = code;
    Object.assign(this.headers, headers);
  }
  write(chunk) { if (chunk) this.chunks.push(Buffer.from(chunk)); }
  end(chunk) {
    if (chunk) this.chunks.push(Buffer.from(chunk));
    this.emit('finish');
  }
  getBody() {
    const raw = Buffer.concat(this.chunks).toString('utf-8');
    try { return JSON.parse(raw); } catch { return raw; }
  }
}

function dispatch(method, path, body = null, headers = {}) {
  return new Promise((resolve) => {
    const req = new MockIncomingMessage(method, path, body, headers);
    const res = new MockServerResponse();
    res.on('finish', () => resolve({ statusCode: res.statusCode, headers: res.headers, body: res.getBody() }));
    server.emit('request', req, res);
    req.send();
  });
}

async function runObservabilityTest() {
  const initialLogLines = getRealLogLineCount();

  console.log('\n================================================================================');
  console.log('KLARITY PHASE 4: OBSERVABILITY & SECURITY HARDENING TEST');
  if (process.env.MOCK === '1') {
    console.log('MODE: MOCK (process.env.MOCK=1 active - using deterministic MockProvider)');
  }
  console.log('================================================================================\n');

  // 1. Interactive Demo Mode Seeding
  const seedRes = await dispatch('POST', '/api/demo/seed');
  if (seedRes.statusCode !== 201 || !seedRes.body.success) {
    throw new Error('Demo seeding failed: ' + JSON.stringify(seedRes));
  }
  const demoSession = seedRes.body.session;
  console.log(`[PASS] Instant demo mode seeded: Room ${demoSession.roomCode} (${seedRes.body.totalSegments} segments preloaded).`);

  // 2. Metrics JSON Snapshot
  const metricsJson = await dispatch('GET', '/api/metrics');
  if (metricsJson.statusCode !== 200 || metricsJson.body.status !== 'healthy') {
    throw new Error('Metrics endpoint failed: ' + JSON.stringify(metricsJson));
  }
  console.log('[PASS] JSON telemetry snapshot operational:');
  console.log(`       Uptime: ${metricsJson.body.uptimeSeconds}s | Total Sessions: ${metricsJson.body.telemetry.totalSessions}`);
  console.log(`       Total Segments: ${metricsJson.body.telemetry.totalSegmentsProcessed} | Cache Hit Ratio: ${metricsJson.body.telemetry.cacheHitRatio}%`);

  // 3. Prometheus Plain-Text Scraping
  const metricsProm = await dispatch('GET', '/api/metrics', null, { 'accept': 'text/plain' });
  if (metricsProm.statusCode !== 200 || !metricsProm.body.includes('klarity_uptime_seconds')) {
    throw new Error('Prometheus metrics failed');
  }
  console.log('[PASS] Prometheus metric exporter operational (valid Prometheus text/plain output).');

  // 4. Rate Limiter Anti-Abuse Test (Max 4 taps per min)
  console.log('\n--- Testing Anti-Abuse Rate Limiting (Max 4 taps/min) ---');
  const spammerToken = 'malicious_spammer_bot';
  
  for (let i = 1; i <= 4; i++) {
    const tap = await dispatch('POST', `/api/sessions/${demoSession.sessionId}/explain`, {
      targetLanguage: 'en',
      studentToken: spammerToken
    });
    if (tap.statusCode !== 200) {
      throw new Error(`Legitimate tap ${i} was unexpectedly blocked: ${tap.statusCode}`);
    }
  }
  console.log('[PASS] 4 legitimate taps allowed within rate limit.');

  // 5th tap must be blocked with HTTP 429
  const blockedTap = await dispatch('POST', `/api/sessions/${demoSession.sessionId}/explain`, {
    targetLanguage: 'en',
    studentToken: spammerToken
  });
  if (blockedTap.statusCode !== 429) {
    throw new Error(`Rate limit failed: expected HTTP 429, got ${blockedTap.statusCode}`);
  }
  console.log(`[PASS] 5th spam tap successfully blocked: HTTP 429 (Retry-After: ${blockedTap.headers['Retry-After']}s).`);

  // Verify logs/llm_calls.jsonl line count did not change during observability tests
  const finalLogLines = getRealLogLineCount();
  if (finalLogLines !== initialLogLines) {
    throw new Error(
      `LOG LEAK INTEGRITY VIOLATION: test_observability altered logs/llm_calls.jsonl! ` +
      `Line count changed from ${initialLogLines} to ${finalLogLines}.`
    );
  }
  console.log(`[PASS] Log isolation verified: logs/llm_calls.jsonl count unchanged (${initialLogLines}).`);

  console.log('\n================================================================================');
  console.log('ALL PHASE 4 OBSERVABILITY & SECURITY TESTS PASSED (Zero Faults)');
  console.log('================================================================================\n');
}

if (require.main === module) {
  runObservabilityTest().catch(err => {
    console.error('Test failed:', err);
    process.exit(1);
  });
}

module.exports = { runObservabilityTest };
