/**
 * Smoke Test Script for Real Gemini Provider
 * Author: Arya Revuru (@arya)
 * 
 * Verifies live connectivity with Gemini LLM:
 *   - Safely loads .env from repo root without overriding environment
 *   - Reports ONLY whether GEMINI_API_KEY was found (never prints keys)
 *   - Sends 1 fixed 4-segment STEM lecture transcript
 *   - Prints raw response text, citation check result, latency, and token counts
 */

const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');

// 1. Load environment variables from .env in repo root if present, without overriding
const envPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath, override: false });
}

// 2. Report only whether a key was found (NEVER print the key)
const keyFound = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);

console.log('================================================================');
console.log('KLARITY SMOKE TEST: REAL GEMINI LLM PROVIDER');
console.log('================================================================');
console.log(`[AUTH] GEMINI_API_KEY found: ${keyFound}`);

if (!keyFound) {
  console.error('\n[SMOKE:LLM FAILURE] GEMINI_API_KEY is not configured in .env or the environment.');
  console.error('smoke:llm targets the real Gemini provider and cannot run without a valid API key.');
  console.error('Per project rules (AGENTS.md), real provider tests must never fall back to mocks silently.\n');
  process.exit(1);
}

const fixedSegments = [
  { id: 'seg_00001', startTimeMs: 0, text: 'Today we examine Dijkstra counting semaphores in concurrent programming.' },
  { id: 'seg_00002', startTimeMs: 4000, text: 'A semaphore maintains an integer counter with atomic wait and signal primitives.' },
  { id: 'seg_00003', startTimeMs: 8500, text: 'When the counter is zero, calling threads block on the waiting queue.' },
  { id: 'seg_00004', startTimeMs: 13000, text: 'Once another thread signals, the semaphore unblocks one sleeping thread.' }
];

const { ExplainerEngine } = require('../apps/gateway/src/explainer_engine');

async function runSmokeTest() {
  const modelName = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  console.log(`[CONFIG] Provider: gemini`);
  console.log(`[CONFIG] Model: ${modelName}`);
  console.log(`[INPUT] Fixed lecture segments: ${fixedSegments.length}`);
  console.log('Sending fixed transcript to real Gemini provider...\n');

  const engine = new ExplainerEngine({ provider: 'gemini' });
  const result = await engine.generateExplanation('sess_smoke_test', fixedSegments, 'en');

  console.log('================================================================');
  console.log('RAW RESPONSE TEXT:');
  console.log('----------------------------------------------------------------');
  console.log(result.explanation);
  console.log('----------------------------------------------------------------');
  console.log('\nCITATION CHECK RESULT:');
  console.log(`- Validity: ${result.citationValidity ? 'PASS' : 'FAIL'}`);
  console.log(`- Cited Segment IDs: ${JSON.stringify(result.citedSegmentIds)}`);
  console.log(`- Status: ${result.status}`);
  if (result.uncitedSentences && result.uncitedSentences.length > 0) {
    console.log(`- Uncited Sentences: ${JSON.stringify(result.uncitedSentences)}`);
  }
  console.log('\nLATENCY & TOKEN COUNTS:');
  console.log(`- Latency: ${result.latencyMs} ms`);
  console.log(`- Input Token Count:  ${result.tokenUsage ? result.tokenUsage.inputTokens : 0}`);
  console.log(`- Output Token Count: ${result.tokenUsage ? result.tokenUsage.outputTokens : 0}`);
  console.log('================================================================');
}

runSmokeTest().catch((err) => {
  console.error('\n[SMOKE:LLM ERROR]:', err.message);
  process.exit(1);
});
