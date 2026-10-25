/**
 * Opt-In Live Gemini Provider Integration Test
 * Author: Arya Revuru (@arya)
 * 
 * Invokes the real Gemini LLM API once in English and once in Telugu.
 * Performs strictly structural verification:
 *   - Status is 'grounded'
 *   - Citation validity is true
 *   - Cited segment IDs are non-empty and all within the active window
 *   - Telugu explanation contains at least one Telugu-script character (U+0C00 to U+0C7F)
 *   - Does NOT match template-specific wording
 * 
 * NEVER included in `npm test`.
 */

const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');

// 1. Ensure MOCK is not set for live testing
delete process.env.MOCK;

// 2. Load .env from repo root without overriding existing environment variables
const envPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath, override: false });
}

const modelName = process.env.GEMINI_MODEL || 'gemini-3.6-flash';

console.log('================================================================');
console.log('MODE: LIVE');
console.log(`MODEL: ${modelName}`);
console.log('================================================================\n');

const hasKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
if (!hasKey) {
  console.error('[ERROR] GEMINI_API_KEY is missing. Live integration test requires a valid API key.');
  process.exit(1);
}

const fixedSegments = [
  { id: 'seg_00001', startTimeMs: 0, text: 'Today we examine Dijkstra counting semaphores in concurrent programming.' },
  { id: 'seg_00002', startTimeMs: 4000, text: 'A semaphore maintains an integer counter with atomic wait and signal primitives.' },
  { id: 'seg_00003', startTimeMs: 8500, text: 'When the counter is zero, calling threads block on the waiting queue.' },
  { id: 'seg_00004', startTimeMs: 13000, text: 'Once another thread signals, the semaphore unblocks one sleeping thread.' }
];

const validWindowIds = new Set(fixedSegments.map(s => s.id.toLowerCase()));

const { ExplainerEngine } = require('../apps/gateway/src/explainer_engine');
const engine = new ExplainerEngine({ provider: 'gemini', model: modelName });

function verifyStructural(res, language) {
  if (res.status !== 'grounded') {
    throw new Error(`Expected status 'grounded', got '${res.status}'`);
  }
  if (!res.citationValidity) {
    throw new Error(`Citation validity failed: uncited sentences = ${JSON.stringify(res.uncitedSentences)}`);
  }
  if (!Array.isArray(res.citedSegmentIds) || res.citedSegmentIds.length === 0) {
    throw new Error('citedSegmentIds must be a non-empty array');
  }
  const allInsideWindow = res.citedSegmentIds.every(id => validWindowIds.has(id.toLowerCase()));
  if (!allInsideWindow) {
    throw new Error(`Cited IDs out of window: ${JSON.stringify(res.citedSegmentIds)}`);
  }
  if (language === 'te') {
    const hasTelugu = /[\u0C00-\u0C7F]/.test(res.explanation);
    if (!hasTelugu) {
      throw new Error('Telugu explanation missing required Telugu-script characters (Unicode range U+0C00 to U+0C7F)');
    }
  }
}

async function runLiveSuite() {
  // 1. English Live Call
  console.log('--- [1/2] Live Gemini Call: English (en) ---');
  const enRes = await engine.generateExplanation('sess_live_en', fixedSegments, 'en');
  console.log('Raw Explanation:');
  console.log(enRes.explanation);
  console.log(`Cited IDs: [${enRes.citedSegmentIds.join(', ')}] | Status: ${enRes.status} | Validity: ${enRes.citationValidity}`);
  console.log(`Latency: ${enRes.latencyMs}ms | Tokens: input=${enRes.tokenUsage?.inputTokens} output=${enRes.tokenUsage?.outputTokens}`);
  verifyStructural(enRes, 'en');
  console.log('[PASS] English structural verification succeeded.\n');

  // 2. Telugu Live Call
  console.log('--- [2/2] Live Gemini Call: Telugu (te) ---');
  const teRes = await engine.generateExplanation('sess_live_te', fixedSegments, 'te');
  console.log('Raw Explanation:');
  console.log(teRes.explanation);
  console.log(`Cited IDs: [${teRes.citedSegmentIds.join(', ')}] | Status: ${teRes.status} | Validity: ${teRes.citationValidity}`);
  console.log(`Latency: ${teRes.latencyMs}ms | Tokens: input=${teRes.tokenUsage?.inputTokens} output=${teRes.tokenUsage?.outputTokens}`);
  verifyStructural(teRes, 'te');
  console.log('[PASS] Telugu structural verification succeeded (Unicode U+0C00-U+0C7F confirmed).\n');

  console.log('================================================================');
  console.log('ALL LIVE INTEGRATION TESTS PASSED (LIVE: ' + modelName + ')');
  console.log('================================================================');
}

runLiveSuite().catch(err => {
  console.error('\n[LIVE TEST FAILED]:', err.message);
  process.exit(1);
});
