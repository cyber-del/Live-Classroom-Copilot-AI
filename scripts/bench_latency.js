/**
 * Latency Benchmark Suite
 * Author: Arya Revuru (@arya)
 * 
 * Benchmarks Gemini LLM explanation latency.
 * NOTE: Configured per instructions for PARTIAL run:
 *   - Only gemini-3.5-flash-lite (lowest thinking: 'MINIMAL') is executed (10 calls).
 *   - gemini-3.6-flash setups are deferred until daily quota reset / billing enabled.
 *   - At most 1 retry on 429, stopping immediately if quota errors continue.
 *   - 429 errors recorded as 'quota_error' and never counted in latency statistics.
 *   - Labeled [PROVENANCE: REAL (PARTIAL)].
 */

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

// 1. Safely load .env from repo root if present without overriding existing variables
const envPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath, override: false });
}

const { GeminiProvider } = require('../apps/gateway/src/llm/gemini_provider');
const { ExplainerEngine } = require('../apps/gateway/src/explainer_engine');

// 2. Fixed 4-segment STEM lecture transcript (same as smoke:llm)
const fixedSegments = [
  { id: 'seg_00001', startTimeMs: 0, text: 'Today we examine Dijkstra counting semaphores in concurrent programming.' },
  { id: 'seg_00002', startTimeMs: 4000, text: 'A semaphore maintains an integer counter with atomic wait and signal primitives.' },
  { id: 'seg_00003', startTimeMs: 8500, text: 'When the counter is zero, calling threads block on the waiting queue.' },
  { id: 'seg_00004', startTimeMs: 13000, text: 'Once another thread signals, the semaphore unblocks one sleeping thread.' }
];

const REPORTS_RAW_DIR = path.resolve(__dirname, '../reports/raw');

function percentile(arr, p) {
  if (!arr || arr.length === 0) return null;
  const sorted = [...arr].sort((a, b) => a - b);
  if (sorted.length === 1) return sorted[0];
  const index = (p / 100) * (sorted.length - 1);
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  const weight = index - lower;
  return Math.round(sorted[lower] * (1 - weight) + sorted[upper] * weight);
}

function median(arr) {
  return percentile(arr, 50);
}

async function runBenchmark() {
  const keyFound = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
  if (!keyFound) {
    console.error('[FATAL] GEMINI_API_KEY is not configured. bench:latency requires a valid Gemini API key.');
    process.exit(1);
  }

  if (!fs.existsSync(REPORTS_RAW_DIR)) {
    fs.mkdirSync(REPORTS_RAW_DIR, { recursive: true });
  }

  const timestampIso = new Date().toISOString().replace(/[:.]/g, '-');
  const reportFilePath = path.join(REPORTS_RAW_DIR, `latency_${timestampIso}.jsonl`);

  // Build fixed prompt via ExplainerEngine XML schema
  const dummyEngine = new ExplainerEngine({ provider: 'gemini' });
  const prompt = dummyEngine.buildPrompt(fixedSegments, 'en');

  // Deferred setups
  const deferredConfigs = [
    {
      model: 'gemini-3.6-flash',
      thinking: 'default',
      reason: 'Free Tier daily quota (20 requests/day) exhausted on current key; HTTP 429'
    },
    {
      model: 'gemini-3.6-flash',
      thinking: 'MINIMAL',
      reason: 'Free Tier daily quota (20 requests/day) exhausted on current key; HTTP 429'
    }
  ];

  // Active configurations for this partial run
  const activeConfigs = [
    {
      id: '3.5-flash-lite-minimal',
      model: 'gemini-3.5-flash-lite',
      thinking: 'MINIMAL',
      label: 'MINIMAL (lowest)',
      maxRuns: 10
    }
  ];

  const PAUSE_MS = 5000;

  console.log('========================================================================================');
  console.log('KLARITY LATENCY BENCHMARK SUITE');
  console.log(`[PROVENANCE: REAL (PARTIAL)] Date: ${new Date().toISOString().split('T')[0]}`);
  console.log(`Target Model (Active): gemini-3.5-flash-lite (thinking: MINIMAL)`);
  console.log(`Iterations: 10 calls (with ${PAUSE_MS / 1000}s pause between calls)`);
  console.log(`Max retries on 429: 1 attempt; halts immediately on consecutive quota errors.`);
  console.log(`Raw outputs file: ${reportFilePath}`);
  console.log('----------------------------------------------------------------------------------------');
  console.log('Deferred Setups (to be run after daily quota reset or billing enabled):');
  for (const def of deferredConfigs) {
    console.log(`  - Model: ${def.model} (thinking: ${def.thinking}) -> Deferred: ${def.reason}`);
  }
  console.log('========================================================================================\n');

  for (const cfg of activeConfigs) {
    console.log(`--> Running Suite: Model=${cfg.model}, Thinking=${cfg.label} (${cfg.maxRuns} iterations)...`);
    const provider = new GeminiProvider({
      model: cfg.model,
      thinking: cfg.thinking,
      maxRetries: 1 // at most one retry on 429
    });

    let consecutiveQuotaErrors = 0;

    for (let i = 1; i <= cfg.maxRuns; i++) {
      process.stdout.write(`    [${i}/${cfg.maxRuns}] Executing call... `);
      try {
        const res = await provider.generate(prompt, { promptVersion: '1.0' });
        consecutiveQuotaErrors = 0; // reset error counter on success

        const record = {
          timestamp: new Date().toISOString(),
          model: cfg.model,
          thinking_setting: cfg.thinking,
          iteration: i,
          status: 'success',
          attempts: res.attempts,
          time_to_first_token_ms: res.timeToFirstTokenMs,
          first_attempt_latency_ms: res.firstAttemptLatencyMs,
          total_ms: res.totalMs,
          input_tokens: res.inputTokens,
          output_tokens: res.outputTokens,
          thinking_tokens: res.thinkingTokens,
          error: null
        };
        fs.appendFileSync(reportFilePath, JSON.stringify(record) + '\n', 'utf8');
        console.log(`OK! TTFT=${res.timeToFirstTokenMs}ms | 1stAttempt=${res.firstAttemptLatencyMs}ms | Total=${res.totalMs}ms | OutTokens=${res.outputTokens} | Attempts=${res.attempts}`);
      } catch (err) {
        const is429 = String(err.message || '').includes('429') || err.status === 429 || String(err.message || '').includes('RESOURCE_EXHAUSTED');
        const status = is429 ? 'quota_error' : 'error';
        if (is429) consecutiveQuotaErrors++;

        const record = {
          timestamp: new Date().toISOString(),
          model: cfg.model,
          thinking_setting: cfg.thinking,
          iteration: i,
          status,
          attempts: err.attempts || 1,
          time_to_first_token_ms: null,
          first_attempt_latency_ms: err.firstAttemptLatencyMs || null,
          total_ms: err.totalElapsedMs || null,
          input_tokens: 0,
          output_tokens: 0,
          thinking_tokens: null,
          error: err.message
        };
        fs.appendFileSync(reportFilePath, JSON.stringify(record) + '\n', 'utf8');
        console.log(`FAILED (${status}): ${err.message}`);

        if (consecutiveQuotaErrors >= 2) {
          console.warn(`\n[ABORT] Consecutive quota errors detected (${consecutiveQuotaErrors}). Stopping benchmark immediately per instructions.\n`);
          break;
        }
      }

      // 5-second pause between calls
      if (i < cfg.maxRuns) {
        await new Promise(r => setTimeout(r, PAUSE_MS));
      }
    }
    console.log('');
  }

  // 3. Read back saved raw file and compute stats strictly from saved records
  const rawContent = fs.readFileSync(reportFilePath, 'utf8').trim();
  const allRecords = rawContent.split('\n').filter(Boolean).map(line => JSON.parse(line));

  console.log('\n========================================================================================');
  console.log('LATENCY BENCHMARK RESULTS');
  console.log(`[PROVENANCE: REAL (PARTIAL)] Date: ${new Date().toISOString().split('T')[0]}`);
  console.log(`Raw records analyzed: ${allRecords.length} lines from ${path.basename(reportFilePath)}`);
  console.log('========================================================================================\n');

  const summaryRows = [];

  for (const cfg of activeConfigs) {
    const records = allRecords.filter(r => r.model === cfg.model && r.thinking_setting === cfg.thinking);
    const successRecords = records.filter(r => r.status === 'success');
    const quotaErrorCount = records.filter(r => r.status === 'quota_error').length;
    const errorCount = records.filter(r => r.status === 'error').length;

    // Never count 429 errors in latency statistics
    const attemptsList = successRecords.map(r => r.attempts);
    const ttftList = successRecords.map(r => r.time_to_first_token_ms).filter(v => v !== null && v !== undefined);
    const firstAttemptList = successRecords.map(r => r.first_attempt_latency_ms).filter(v => v !== null && v !== undefined);
    const totalList = successRecords.map(r => r.total_ms).filter(v => v !== null && v !== undefined);
    const outputTokensList = successRecords.map(r => r.output_tokens);

    summaryRows.push({
      model: cfg.model,
      thinking: cfg.label,
      totalRuns: records.length,
      successRuns: successRecords.length,
      quotaErrors: quotaErrorCount,
      otherErrors: errorCount,
      attemptsMed: median(attemptsList),
      ttftP50: percentile(ttftList, 50),
      ttftP95: percentile(ttftList, 95),
      firstAttemptP50: percentile(firstAttemptList, 50),
      firstAttemptP95: percentile(firstAttemptList, 95),
      totalP50: percentile(totalList, 50),
      totalP95: percentile(totalList, 95),
      outputTokensMed: median(outputTokensList)
    });
  }

  // Print formatted markdown / ASCII table
  const colModel = 'Model';
  const colThinking = 'Thinking Setting';
  const colAttempts = 'Attempts';
  const colTTFT50 = 'TTFT p50';
  const colTTFT95 = 'TTFT p95';
  const colFirst50 = '1st-Att p50';
  const colFirst95 = '1st-Att p95';
  const colTot50 = 'Total p50';
  const colTot95 = 'Total p95';
  const colTokens = 'Out Tokens';

  console.log('| ' + [
    colModel.padEnd(22),
    colThinking.padEnd(18),
    colAttempts.padStart(8),
    colTTFT50.padStart(10),
    colTTFT95.padStart(10),
    colFirst50.padStart(11),
    colFirst95.padStart(11),
    colTot50.padStart(10),
    colTot95.padStart(10),
    colTokens.padStart(10)
  ].join(' | ') + ' |');

  console.log('|-' + [
    '-'.repeat(22),
    '-'.repeat(18),
    '-'.repeat(8),
    '-'.repeat(10),
    '-'.repeat(10),
    '-'.repeat(11),
    '-'.repeat(11),
    '-'.repeat(10),
    '-'.repeat(10),
    '-'.repeat(10)
  ].join('-|-') + '-|');

  for (const row of summaryRows) {
    const fmt = v => (v === null || v === undefined) ? 'N/A' : `${v} ms`;
    const fmtNum = v => (v === null || v === undefined) ? 'N/A' : String(v);

    console.log('| ' + [
      row.model.padEnd(22),
      row.thinking.padEnd(18),
      fmtNum(row.attemptsMed).padStart(8),
      fmt(row.ttftP50).padStart(10),
      fmt(row.ttftP95).padStart(10),
      fmt(row.firstAttemptP50).padStart(11),
      fmt(row.firstAttemptP95).padStart(11),
      fmt(row.totalP50).padStart(10),
      fmt(row.totalP95).padStart(10),
      fmtNum(row.outputTokensMed).padStart(10)
    ].join(' | ') + ' |');
  }

  console.log('\nDeferred Setups (Not Executed):');
  for (const def of deferredConfigs) {
    console.log(`| ${def.model.padEnd(22)} | ${def.thinking.padEnd(18)} | DEFERRED: ${def.reason} |`);
  }

  console.log('\nExecution Summary & Honesty Disclosure:');
  console.log(`- Provenance: [REAL (PARTIAL)]. Run date: ${new Date().toISOString().split('T')[0]}.`);
  console.log(`- Total calls attempted: ${allRecords.length}. Successful: ${allRecords.filter(r => r.status === 'success').length}. Quota errors (429): ${allRecords.filter(r => r.status === 'quota_error').length}.`);
  console.log('- 429 quota errors are strictly excluded from all latency metrics.');
  console.log('- All latency percentiles and medians computed strictly from saved raw records in:');
  console.log(`  ${reportFilePath}`);
}

runBenchmark().catch(err => {
  console.error('[BENCH:LATENCY ERROR]', err);
  process.exit(1);
});
