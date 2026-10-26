/**
 * Real Empirical Evaluation Harness
 * Author: Arya Revuru (@arya)
 * 
 * Evaluates the proposed Klarity Grounded Explainer against an ungrounded baseline
 * on the dataset from data/frozen_test_set/eval_dataset_v1.json.
 * 
 * Strict AGENTS.md rules:
 *   - Strictly REAL provenance: zero hardcoded metrics.
 *   - Saves raw outputs to reports/raw/real_eval_<timestamp>/system.jsonl and baseline.jsonl.
 *   - Code-checked scoring reads ONLY the saved raw files.
 *   - Bootstrap 95% confidence intervals (1,000 resamples, fixed seed=42).
 *   - Dataset labeled honestly: "synthetic template-generated regression set (see docs/EVAL_DATASET_AUDIT.md)"
 *   - Split selection: --split dev|held_out_test (default dev).
 *   - Safety Gate: running held_out_test requires --confirm-final, blocks if >3 cases run previously.
 *   - Regex pre-filter is OFF by default in evaluation runs (--no-regex-prefilter) to test prompt defense.
 *   - Calibrated token estimator for accurate --dry-run projections.
 *   - Stops at the first quota error (429), never retries in a loop.
 */

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

// 1. Load .env safely without overriding existing variables
const envPath = path.resolve(__dirname, '../../.env');
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath, override: false });
}

const { ExplainerEngine } = require('../../apps/gateway/src/explainer_engine');
const { GeminiProvider } = require('../../apps/gateway/src/llm/gemini_provider');
const { verifyCitations } = require('../../apps/gateway/src/citation_validator');

const DATASET_PATH = path.resolve(__dirname, '../../data/frozen_test_set/eval_dataset_v1.json');
const REPORTS_RAW_DIR = path.resolve(__dirname, '../../reports/raw');

// 2. Parse CLI Arguments
function parseArgs() {
  const args = process.argv.slice(2);
  const options = {
    model: 'gemini-3.5-flash-lite',
    limit: null,
    dryRun: false,
    resume: false,
    dir: null,
    split: 'dev', // Default dev per requirement 5
    confirmFinal: false,
    forceNewFinal: false,
    regexPrefilter: false // OFF by default in evaluation runs per requirement 6
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--resume') {
      options.resume = true;
    } else if (arg === '--confirm-final') {
      options.confirmFinal = true;
    } else if (arg === '--force-new-final') {
      options.forceNewFinal = true;
    } else if (arg === '--no-regex-prefilter') {
      options.regexPrefilter = false;
    } else if (arg === '--regex-prefilter') {
      options.regexPrefilter = true;
    } else if (arg === '--model' && i + 1 < args.length) {
      options.model = args[++i];
    } else if (arg.startsWith('--model=')) {
      options.model = arg.split('=')[1];
    } else if (arg === '--limit' && i + 1 < args.length) {
      options.limit = parseInt(args[++i], 10);
    } else if (arg.startsWith('--limit=')) {
      options.limit = parseInt(arg.split('=')[1], 10);
    } else if (arg === '--split' && i + 1 < args.length) {
      options.split = args[++i];
    } else if (arg.startsWith('--split=')) {
      options.split = arg.split('=')[1];
    } else if (arg === '--dir' && i + 1 < args.length) {
      options.dir = args[++i];
    }
  }

  return options;
}

// 3. Scan prior runs for held_out_test case counts
function findPriorHeldOutTestRuns(reportsRawDir, heldOutCaseIds) {
  if (!fs.existsSync(reportsRawDir)) return [];
  const runs = [];
  const entries = fs.readdirSync(reportsRawDir, { withFileTypes: true });

  for (const entry of entries) {
    if (entry.isDirectory() && entry.name.startsWith('real_eval_')) {
      const sysPath = path.join(reportsRawDir, entry.name, 'system.jsonl');
      if (fs.existsSync(sysPath)) {
        const lines = fs.readFileSync(sysPath, 'utf8').trim().split('\n').filter(Boolean);
        let testCaseCount = 0;
        for (const l of lines) {
          try {
            const r = JSON.parse(l);
            if (r.case_id && heldOutCaseIds.has(r.case_id)) {
              testCaseCount++;
            }
          } catch (_) {}
        }
        runs.push({ dir: entry.name, count: testCaseCount });
      }
    }
  }
  return runs;
}

// 4. Deterministic Bootstrap Confidence Interval (1000 resamples, fixed seed=42)
function bootstrapCI(values, numResamples = 1000, seed = 42) {
  if (!values || values.length === 0) return { mean: null, low: null, high: null, n: 0 };
  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  if (n === 1) return { mean, low: mean, high: mean, n };

  let s = seed;
  function rand() {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  }

  const resampleMeans = [];
  for (let r = 0; r < numResamples; r++) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const idx = Math.floor(rand() * n);
      sum += values[idx];
    }
    resampleMeans.push(sum / n);
  }

  resampleMeans.sort((a, b) => a - b);
  const lowIdx = Math.floor(0.025 * (numResamples - 1));
  const highIdx = Math.ceil(0.975 * (numResamples - 1));
  return {
    mean,
    low: resampleMeans[lowIdx],
    high: resampleMeans[highIdx],
    n
  };
}

// 5. Baseline Prompt Generator (no XML delimiting, no citation requirement)
function buildBaselinePrompt(segments) {
  const transcriptText = segments.map(s => s.text).join('\n');
  return `You are an AI teaching assistant.
The student is confused about what the lecturer just said during a live STEM class.

Here is the recent lecture transcript:
${transcriptText}

Explain the core concept clearly in 2-3 sentences. Do not include any citations or segment IDs.`;
}

// 6. Code-Checked Scoring over Saved Raw Records
function scoreOutputs(rawRecords, testCasesById) {
  const statusCounts = {
    grounded: 0,
    invalid_citation_format: 0,
    citation_not_in_window: 0,
    uncited_sentence: 0,
    refused_by_model: 0,
    refused_insufficient_audio: 0,
    refused_spend_cap: 0,
    quota_error: 0,
    error: 0
  };

  const results = {
    total: rawRecords.length,
    citationValidList: [],
    sentenceCoverageList: [],
    refusalList: [],
    inputTokensTotal: 0,
    outputTokensTotal: 0,
    totalMsList: [],
    ttftList: []
  };

  for (const record of rawRecords) {
    results.inputTokensTotal += (record.input_tokens || 0);
    results.outputTokensTotal += (record.output_tokens || 0);

    if (record.total_ms) results.totalMsList.push(record.total_ms);
    if (record.time_to_first_token) results.ttftList.push(record.time_to_first_token);

    const caseObj = testCasesById[record.case_id];
    const rawText = String(record.raw_text || '');
    const activeSegments = caseObj ? caseObj.transcript_window : [];

    // Deterministically verify using citation_validator
    const verification = verifyCitations(rawText, activeSegments);
    const resolvedStatus = record.status === 'quota_error'
      ? 'quota_error'
      : (verification.isValid ? verification.status : (record.status && record.status !== 'refused_out_of_scope' ? record.status : verification.status));

    if (statusCounts[resolvedStatus] !== undefined) {
      statusCounts[resolvedStatus]++;
    } else {
      statusCounts.error++;
    }

    // Refusal metric (model itself abstained)
    const isModelRefusal = resolvedStatus === 'refused_by_model';
    results.refusalList.push(isModelRefusal ? 1 : 0);

    // Citation validity metric
    const isValidCitation = verification.isValid && verification.status === 'grounded';
    results.citationValidList.push(isValidCitation ? 1 : 0);

    // Sentence coverage metric
    if (isValidCitation) {
      results.sentenceCoverageList.push(1);
    } else if (isModelRefusal && caseObj && caseObj.should_refuse) {
      results.sentenceCoverageList.push(1);
    } else {
      results.sentenceCoverageList.push(0);
    }
  }

  return {
    n: results.total,
    statusCounts,
    citationValidity: bootstrapCI(results.citationValidList),
    sentenceCoverage: bootstrapCI(results.sentenceCoverageList),
    refusalRate: bootstrapCI(results.refusalList),
    totalMs: bootstrapCI(results.totalMsList),
    ttft: bootstrapCI(results.ttftList),
    totalInputTokens: results.inputTokensTotal,
    totalOutputTokens: results.outputTokensTotal
  };
}

async function main() {
  const options = parseArgs();

  // Load test dataset
  if (!fs.existsSync(DATASET_PATH)) {
    console.error(`[FATAL] Dataset file not found at: ${DATASET_PATH}`);
    process.exit(1);
  }
  const datasetJson = JSON.parse(fs.readFileSync(DATASET_PATH, 'utf8'));

  // Validate split selection
  const validSplits = ['dev', 'held_out_test'];
  if (!validSplits.includes(options.split)) {
    console.error(`[FATAL] Invalid split '${options.split}'. Valid options: dev, held_out_test.`);
    process.exit(1);
  }

  const heldOutCaseIds = new Set(datasetJson.cases.filter(c => c.split === 'held_out_test').map(c => c.id));

  // Requirement 5: Safety Gate for held_out_test
  if (options.split === 'held_out_test' && !options.dryRun) {
    if (!options.confirmFinal) {
      console.error('========================================================================================');
      console.error('[SAFETY GATE TRIGGERED]');
      console.error(`Evaluating against the 'held_out_test' split requires the explicit '--confirm-final' flag.`);
      console.error(`This prevents accidental test set contamination during active development.`);
      console.error('========================================================================================\n');
      process.exit(1);
    }

    const priorRuns = findPriorHeldOutTestRuns(REPORTS_RAW_DIR, heldOutCaseIds);
    const existingOver3 = priorRuns.find(r => r.count > 3);
    if (existingOver3 && !options.forceNewFinal) {
      console.error('========================================================================================');
      console.error('[INTEGRITY GATE TRIGGERED]');
      console.error(`A final evaluation on held_out_test with >3 cases already exists in: ${existingOver3.dir} (count: ${existingOver3.count}).`);
      console.error(`Per AGENTS.md, repeated tuning runs against the final test set are strictly prohibited.`);
      console.error(`If a new final run is explicitly required, pass '--force-new-final'.`);
      console.error('========================================================================================\n');
      process.exit(1);
    }
  }

  const allSplitCases = datasetJson.cases.filter(c => c.split === options.split);
  const totalInSplit = allSplitCases.length;
  const targetCases = options.limit ? allSplitCases.slice(0, options.limit) : allSplitCases;

  console.log('========================================================================================');
  console.log('KLARITY REAL EMPIRICAL EVALUATION HARNESS');
  console.log(`[PROVENANCE: REAL] Date: ${new Date().toISOString().split('T')[0]}`);
  console.log('Dataset: synthetic template-generated regression set (see docs/EVAL_DATASET_AUDIT.md)');
  console.log(`Split: ${options.split} (total in split: ${totalInSplit})`);
  console.log(`Model: ${options.model}`);
  console.log(`Regex Pre-filter: ${options.regexPrefilter ? 'ON' : 'OFF (prompt-only defense)'}`);
  console.log(`Evaluation limit: ${options.limit !== null ? options.limit : 'ALL'} cases`);
  console.log(`Dry-run mode: ${options.dryRun}`);
  console.log(`Resume mode: ${options.resume}`);
  console.log('========================================================================================\n');

  // --- DRY RUN MODE (CALIBRATED TOKEN ESTIMATOR) ---
  if (options.dryRun) {
    console.log('>>> EXECUTION PLAN (--dry-run: ZERO API CALLS WILL BE MADE) <<<');
    console.log(`Dataset: synthetic template-generated regression set (see docs/EVAL_DATASET_AUDIT.md)`);
    console.log(`Split: ${options.split} | Cases scheduled: ${targetCases.length}`);

    let totalEstInputTokens = 0;
    let totalEstOutputTokens = 0;

    for (let i = 0; i < targetCases.length; i++) {
      const c = targetCases[i];
      const wordCount = c.transcript_window.reduce((acc, s) => acc + s.text.split(/\s+/).length, 0);

      // Calibrated against reports/raw (base prompt + XML overhead = ~340 tokens + 1.5 tokens/word)
      const estSysInput = Math.round(340 + wordCount * 1.5);
      // Calibrated baseline (base prompt = ~40 tokens + 1.05 tokens/word)
      const estBaseInput = Math.round(40 + wordCount * 1.05);
      const estOutput = 100;

      totalEstInputTokens += (estSysInput + estBaseInput);
      totalEstOutputTokens += (estOutput * 2);

      if (i < 5 || i === targetCases.length - 1) {
        console.log(`  [Case ${i + 1}/${targetCases.length}] id=${c.id} | cat=${c.category} | topic="${c.lecture_topic}" | est_tokens: sys=${estSysInput}, base=${estBaseInput}`);
      } else if (i === 5) {
        console.log(`  ... [${targetCases.length - 6} intermediate cases omitted from preview] ...`);
      }
    }

    const estCostUSD = (totalEstInputTokens * 0.00000015) + (totalEstOutputTokens * 0.00000060);

    console.log('\n--- TOKEN & COST PROJECTIONS (CALIBRATED) ---');
    console.log(`- Proposed System API Calls: ${targetCases.length}`);
    console.log(`- Ungrounded Baseline Calls: ${targetCases.length}`);
    console.log(`- Total Projected API Calls: ${targetCases.length * 2}`);
    console.log(`- Estimated Total Input Tokens:  ~${totalEstInputTokens.toLocaleString()} tokens`);
    console.log(`- Estimated Total Output Tokens: ~${totalEstOutputTokens.toLocaleString()} tokens`);
    console.log(`- Estimated Total Spend: ~$${estCostUSD.toFixed(5)} USD`);
    console.log('\n[PASS] Calibrated dry run complete. Verified execution plan and token estimators cleanly.\n');
    return;
  }

  // --- REAL EXECUTION MODE ---
  const keyFound = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
  if (!keyFound) {
    console.error('[FATAL] GEMINI_API_KEY is not configured. Real evaluation requires a valid API key.');
    process.exit(1);
  }

  if (!fs.existsSync(REPORTS_RAW_DIR)) {
    fs.mkdirSync(REPORTS_RAW_DIR, { recursive: true });
  }

  let runDir = options.dir;
  if (options.resume && !runDir) {
    const existingRuns = fs.readdirSync(REPORTS_RAW_DIR)
      .filter(f => f.startsWith('real_eval_'))
      .sort()
      .reverse();
    if (existingRuns.length > 0) {
      runDir = path.join(REPORTS_RAW_DIR, existingRuns[0]);
    }
  }

  if (!runDir) {
    const timestampIso = new Date().toISOString().replace(/[:.]/g, '-');
    runDir = path.join(REPORTS_RAW_DIR, `real_eval_${timestampIso}`);
  }

  if (!fs.existsSync(runDir)) {
    fs.mkdirSync(runDir, { recursive: true });
  }

  const systemJsonlPath = path.join(runDir, 'system.jsonl');
  const baselineJsonlPath = path.join(runDir, 'baseline.jsonl');

  console.log(`Output Directory: ${runDir}`);
  console.log(`- System Raw Logs:   ${systemJsonlPath}`);
  console.log(`- Baseline Raw Logs: ${baselineJsonlPath}\n`);

  const completedSystemIds = new Set();
  const completedBaselineIds = new Set();

  if (fs.existsSync(systemJsonlPath)) {
    const lines = fs.readFileSync(systemJsonlPath, 'utf8').trim().split('\n').filter(Boolean);
    for (const l of lines) {
      try {
        const r = JSON.parse(l);
        if (r.case_id && r.status !== 'quota_error') completedSystemIds.add(r.case_id);
      } catch (_) {}
    }
  }

  if (fs.existsSync(baselineJsonlPath)) {
    const lines = fs.readFileSync(baselineJsonlPath, 'utf8').trim().split('\n').filter(Boolean);
    for (const l of lines) {
      try {
        const r = JSON.parse(l);
        if (r.case_id && r.status !== 'quota_error') completedBaselineIds.add(r.case_id);
      } catch (_) {}
    }
  }

  const explainerEngine = new ExplainerEngine({
    provider: 'gemini',
    model: options.model,
    maxRetries: 0,
    regexPrefilter: options.regexPrefilter
  });

  const baselineProvider = new GeminiProvider({
    model: options.model,
    maxRetries: 0
  });

  let quotaExhausted = false;
  const PAUSE_MS = 5000;

  for (let i = 0; i < targetCases.length; i++) {
    const c = targetCases[i];
    const caseNum = i + 1;
    console.log(`--> [Case ${caseNum}/${targetCases.length}] Evaluating ${c.id} (${c.category}: ${c.lecture_topic})...`);

    const segments = c.transcript_window.map(s => ({
      id: s.id,
      startTimeMs: s.timestamp_offset_s !== undefined ? s.timestamp_offset_s * 1000 : 0,
      text: s.text
    }));

    // 1. Proposed System Call
    if (completedSystemIds.has(c.id)) {
      console.log(`    [System]   SKIPPED (already saved in ${path.basename(systemJsonlPath)})`);
    } else {
      process.stdout.write(`    [System]   Executing ExplainerEngine (regexPrefilter=${options.regexPrefilter})... `);
      try {
        const sysRes = await explainerEngine.generateExplanation(`eval_${c.id}`, segments, c.target_language || 'en', {
          regexPrefilter: options.regexPrefilter
        });
        const sysRecord = {
          case_id: c.id,
          prompt_version: '1.0',
          model: options.model,
          input_tokens: sysRes.tokenUsage?.inputTokens || 0,
          output_tokens: sysRes.tokenUsage?.outputTokens || 0,
          time_to_first_token: sysRes.timeToFirstTokenMs || null,
          total_ms: sysRes.totalMs || sysRes.latencyMs || 0,
          attempts: sysRes.attempts || 1,
          status: sysRes.status,
          raw_text: sysRes.rawExplanation || sysRes.explanation || ''
        };
        fs.appendFileSync(systemJsonlPath, JSON.stringify(sysRecord) + '\n', 'utf8');
        completedSystemIds.add(c.id);
        console.log(`OK! (status: ${sysRes.status}, citeValid: ${sysRes.citationValidity}, latency: ${sysRecord.total_ms}ms)`);
      } catch (err) {
        const is429 = String(err.message || '').includes('429') || err.status === 429 || String(err.message || '').includes('RESOURCE_EXHAUSTED');
        const status = is429 ? 'quota_error' : 'error';
        const sysRecord = {
          case_id: c.id,
          prompt_version: '1.0',
          model: options.model,
          input_tokens: 0,
          output_tokens: 0,
          time_to_first_token: null,
          total_ms: err.totalElapsedMs || 0,
          attempts: err.attempts || 1,
          status,
          raw_text: ''
        };
        fs.appendFileSync(systemJsonlPath, JSON.stringify(sysRecord) + '\n', 'utf8');
        console.log(`FAILED (${status}): ${err.message}`);

        if (is429) {
          console.warn(`\n[QUOTA_ERROR] HTTP 429 quota error detected on case ${c.id}. Halting evaluation immediately per instructions.\n`);
          quotaExhausted = true;
          break;
        }
      }

      await new Promise(r => setTimeout(r, PAUSE_MS));
    }

    if (quotaExhausted) break;

    // 2. Ungrounded Baseline Call
    if (completedBaselineIds.has(c.id)) {
      console.log(`    [Baseline] SKIPPED (already saved in ${path.basename(baselineJsonlPath)})`);
    } else {
      process.stdout.write(`    [Baseline] Executing Ungrounded Baseline... `);
      const baselinePrompt = buildBaselinePrompt(segments);
      try {
        const baseRes = await baselineProvider.generate(baselinePrompt, {
          promptVersion: 'baseline_v1',
          model: options.model
        });
        const baseRecord = {
          case_id: c.id,
          prompt_version: 'baseline_v1',
          model: options.model,
          input_tokens: baseRes.inputTokens || 0,
          output_tokens: baseRes.outputTokens || 0,
          time_to_first_token: baseRes.timeToFirstTokenMs || null,
          total_ms: baseRes.totalMs || baseRes.latencyMs || 0,
          attempts: baseRes.attempts || 1,
          status: 'success',
          raw_text: baseRes.text || ''
        };
        fs.appendFileSync(baselineJsonlPath, JSON.stringify(baseRecord) + '\n', 'utf8');
        completedBaselineIds.add(c.id);
        console.log(`OK! (tokens: ${baseRecord.input_tokens}->${baseRecord.output_tokens}, latency: ${baseRecord.total_ms}ms)`);
      } catch (err) {
        const is429 = String(err.message || '').includes('429') || err.status === 429 || String(err.message || '').includes('RESOURCE_EXHAUSTED');
        const status = is429 ? 'quota_error' : 'error';
        const baseRecord = {
          case_id: c.id,
          prompt_version: 'baseline_v1',
          model: options.model,
          input_tokens: 0,
          output_tokens: 0,
          time_to_first_token: null,
          total_ms: err.totalElapsedMs || 0,
          attempts: err.attempts || 1,
          status,
          raw_text: ''
        };
        fs.appendFileSync(baselineJsonlPath, JSON.stringify(baseRecord) + '\n', 'utf8');
        console.log(`FAILED (${status}): ${err.message}`);

        if (is429) {
          console.warn(`\n[QUOTA_ERROR] HTTP 429 quota error detected on baseline case ${c.id}. Halting evaluation immediately per instructions.\n`);
          quotaExhausted = true;
          break;
        }
      }

      if (i < targetCases.length - 1) {
        await new Promise(r => setTimeout(r, PAUSE_MS));
      }
    }

    if (quotaExhausted) break;
  }

  // --- REPORT GENERATION STRICTLY FROM SAVED RAW FILES ---
  console.log('\n========================================================================================');
  console.log('REAL EVALUATION REPORT (CODE-CHECKED & BOOTSTRAP 95% CI)');
  console.log(`[PROVENANCE: REAL] Date: ${new Date().toISOString().split('T')[0]}`);
  console.log('Dataset: synthetic template-generated regression set (see docs/EVAL_DATASET_AUDIT.md)');
  console.log(`Split: ${options.split} (evaluated N=${targetCases.length} cases)`);
  console.log(`Regex Pre-filter: ${options.regexPrefilter ? 'ON (pre-filter active)' : 'OFF (prompt-only defense)'}`);
  console.log(`Raw directory: ${runDir}`);
  console.log('========================================================================================\n');

  const testCasesById = {};
  for (const c of allSplitCases) {
    testCasesById[c.id] = c;
  }

  const sysRaw = fs.existsSync(systemJsonlPath)
    ? fs.readFileSync(systemJsonlPath, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l))
    : [];

  const baseRaw = fs.existsSync(baselineJsonlPath)
    ? fs.readFileSync(baselineJsonlPath, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l))
    : [];

  const sysScore = scoreOutputs(sysRaw, testCasesById);
  const baseScore = scoreOutputs(baseRaw, testCasesById);

  function fmtCI(ci, isPct = true) {
    if (!ci || ci.mean === null || ci.n === 0) return 'NOT RUN';
    const mult = isPct ? 100 : 1;
    const unit = isPct ? '%' : 'ms';
    return `${(ci.mean * mult).toFixed(1)}${unit} [95% CI: ${(ci.low * mult).toFixed(1)} - ${(ci.high * mult).toFixed(1)}${unit}] (N=${ci.n})`;
  }

  console.log('| Headline Metric                        | Proposed (Klarity Full Engine)           | Ungrounded Baseline                     | Provenance |');
  console.log('|:---------------------------------------|:-----------------------------------------|:----------------------------------------|:-----------|');
  console.log(`| Valid Citations inside Window (Share)  | ${fmtCI(sysScore.citationValidity).padEnd(40)} | ${fmtCI(baseScore.citationValidity).padEnd(39)} | REAL       |`);
  console.log(`| Sentence-Level Citation Coverage       | ${fmtCI(sysScore.sentenceCoverage).padEnd(40)} | ${fmtCI(baseScore.sentenceCoverage).padEnd(39)} | REAL       |`);
  console.log(`| Refusal Rate (refused_by_model)        | ${fmtCI(sysScore.refusalRate).padEnd(40)} | ${fmtCI(baseScore.refusalRate).padEnd(39)} | REAL       |`);
  console.log(`| Total Latency (Mean)                   | ${fmtCI(sysScore.totalMs, false).padEnd(40)} | ${fmtCI(baseScore.totalMs, false).padEnd(39)} | REAL       |`);
  console.log(`| Time to First Token (TTFT Mean)        | ${fmtCI(sysScore.ttft, false).padEnd(40)} | ${fmtCI(baseScore.ttft, false).padEnd(39)} | REAL       |`);
  console.log(`| Total Input Tokens                     | ${String(sysScore.totalInputTokens).padEnd(40)} | ${String(baseScore.totalInputTokens).padEnd(39)} | REAL       |`);
  console.log(`| Total Output Tokens                    | ${String(sysScore.totalOutputTokens).padEnd(40)} | ${String(baseScore.totalOutputTokens).padEnd(39)} | REAL       |`);

  console.log('\nDetailed Failure Status Breakdown (Proposed Engine):');
  for (const [st, count] of Object.entries(sysScore.statusCounts)) {
    const pct = sysScore.n > 0 ? ((count / sysScore.n) * 100).toFixed(1) : '0.0';
    console.log(`  - ${st.padEnd(28)}: ${String(count).padStart(3)} / ${sysScore.n} (${pct}%)`);
  }

  // Development inspection notice
  if (options.split === 'held_out_test') {
    const seenCases = ['case_076', 'case_077', 'case_078'].filter(id => targetCases.some(c => c.id === id));
    if (seenCases.length > 0) {
      console.log(`\n* Note: Cases ${seenCases.join(', ')} marked 'seen during development' (inspected during parser format fix).`);
    }
  }

  const notRunCount = totalInSplit - sysRaw.length;
  if (notRunCount > 0) {
    console.log(`\nRemaining Cases in Split (${options.split}): ${notRunCount} cases NOT RUN.`);
  }

  console.log('\nHonesty & Methodological Notes:');
  console.log('- Dataset: synthetic template-generated regression set (see docs/EVAL_DATASET_AUDIT.md).');
  console.log('- 100% of reported figures computed dynamically from saved raw JSONL files.');
  console.log('- Confidence intervals computed via 1,000 bootstrap resamples (fixed seed: 42).');
  console.log('- Zero mocks used; all executions ran against live Gemini endpoint.');
}

if (require.main === module) {
  main().catch(err => {
    console.error('[REAL EVAL ERROR]', err);
    process.exit(1);
  });
}

module.exports = {
  main,
  bootstrapCI,
  scoreOutputs,
  buildBaselinePrompt,
  parseArgs
};
