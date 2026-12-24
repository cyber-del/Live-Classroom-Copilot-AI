/**
 * Automated LLM Judge Calibration Suite
 * Author: Arya Revuru (@arya)
 * 
 * Calibrates an independent LLM Judge against human gold labels.
 * 
 * Strict AGENTS.md rules:
 *   - Uses GEMINI_JUDGE_MODEL (must strictly differ from the explainer model to prevent self-preference bias).
 *   - Saves every raw judgment to reports/raw/judge_<timestamp>.jsonl.
 *   - If the human labels file is empty or incomplete, EXITS WITH A CLEAR MESSAGE AND PRINTS NOTHING ELSE.
 *   - Computes raw agreement and Cohen's kappa against human labels.
 */

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

// 1. Safely load .env
const envPath = path.resolve(__dirname, '../../.env');
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath, override: false });
}

const { GeminiProvider } = require('../../apps/gateway/src/llm/gemini_provider');
const { GroqProvider } = require('../../apps/gateway/src/llm/groq_provider');

const LABELLING_DIR = path.resolve(__dirname, '../../labelling');
const TEMPLATE_CSV_PATH = path.join(LABELLING_DIR, 'human_labels_template.csv');
const FINAL_LABELS_PATH = path.join(LABELLING_DIR, 'human_labels_final.csv');
const HUMAN_LABELS_PATH = path.join(LABELLING_DIR, 'human_labels.csv');
const REPORTS_RAW_DIR = path.resolve(__dirname, '../../reports/raw');
const LOGS_DIR = path.resolve(__dirname, '../../logs');
const JUDGE_CACHE_PATH = path.join(LOGS_DIR, 'judge_cache.jsonl');
const JUDGE_CACHE_GROQ_PATH = path.join(LOGS_DIR, 'judge_cache_groq.jsonl');
const JUDGE_CACHE_GROQ_V2_PATH = path.join(LOGS_DIR, 'judge_cache_groq_v2.jsonl');
const JUDGE_PROMPT_VERSION = process.env.JUDGE_PROMPT_VERSION || 'v2';

// Parse CSV handling quoted multi-line fields and escaped quotes (RFC 4180)
function parseCsv(content) {
  const records = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (inQuotes) {
      if (ch === '"') {
        if (content[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell);
        cell = '';
      } else if (ch === '\r') {
        if (content[i + 1] === '\n') i++;
        row.push(cell);
        records.push(row);
        row = [];
        cell = '';
      } else if (ch === '\n') {
        row.push(cell);
        records.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    records.push(row);
  }

  if (records.length <= 1) return [];
  const headers = records[0].map(h => h.trim());
  const rows = [];
  for (let r = 1; r < records.length; r++) {
    const rec = records[r];
    if (rec.length === 1 && rec[0] === '') continue;
    const rowObj = {};
    for (let j = 0; j < headers.length; j++) {
      rowObj[headers[j]] = rec[j] !== undefined ? rec[j].trim() : '';
    }
    rows.push(rowObj);
  }
  return rows;
}

// Computes Cohen's Kappa between two categorical judgment arrays
function computeCohenKappa(humanList, judgeList) {
  if (humanList.length === 0 || humanList.length !== judgeList.length) {
    return { kappa: 0, observedAgreement: 0, expectedAgreement: 0 };
  }

  const n = humanList.length;
  let matches = 0;
  for (let i = 0; i < n; i++) {
    if (humanList[i] === judgeList[i]) matches++;
  }
  const pObserved = matches / n;

  // Compute marginal distributions
  const categories = [...new Set([...humanList, ...judgeList])];
  let pExpected = 0;

  for (const cat of categories) {
    const countHuman = humanList.filter(v => v === cat).length;
    const countJudge = judgeList.filter(v => v === cat).length;
    pExpected += (countHuman / n) * (countJudge / n);
  }

  const kappa = pExpected === 1 ? 1 : (pObserved - pExpected) / (1 - pExpected);

  return {
    kappa: Math.round(kappa * 10000) / 10000,
    observedAgreement: Math.round(pObserved * 10000) / 10000,
    expectedAgreement: Math.round(pExpected * 10000) / 10000,
    n
  };
}

async function runJudgeCalibration() {
  // 1. Check for human labels file
  const activeLabelsPath = fs.existsSync(FINAL_LABELS_PATH)
    ? FINAL_LABELS_PATH
    : (fs.existsSync(HUMAN_LABELS_PATH) ? HUMAN_LABELS_PATH : TEMPLATE_CSV_PATH);
  if (!fs.existsSync(activeLabelsPath)) {
    console.log(`Human labels file (${path.basename(TEMPLATE_CSV_PATH)}) is empty or incomplete. Please complete human labels before running judge calibration.`);
    process.exit(0);
  }

  const fileContent = fs.readFileSync(activeLabelsPath, 'utf8').trim();
  const rows = parseCsv(fileContent);

  // Check if rows exist and are complete
  if (rows.length === 0) {
    console.log(`Human labels file (${path.basename(activeLabelsPath)}) is empty or incomplete. Please complete human labels before running judge calibration.`);
    process.exit(0);
  }

  const completedRows = rows.filter(r =>
    r.preferred_system && r.preferred_system.trim().length > 0 &&
    r.system_A_faithful && r.system_A_faithful.trim().length > 0 &&
    r.system_B_faithful && r.system_B_faithful.trim().length > 0
  );

  if (completedRows.length === 0 || completedRows.length < rows.length) {
    console.log(`Human labels file (${path.basename(activeLabelsPath)}) is empty or incomplete. Please complete human labels before running judge calibration.`);
    process.exit(0);
  }

  // 2. Validate models: Judge model must differ from explainer model
  const judgeProviderName = (process.env.JUDGE_PROVIDER || 'groq').trim().toLowerCase();
  const explainerModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const judgeModel = judgeProviderName === 'groq'
    ? (process.env.GROQ_JUDGE_MODEL || 'openai/gpt-oss-120b')
    : (process.env.GEMINI_JUDGE_MODEL || 'gemini-3.8-flash');
  const activeCachePath = judgeProviderName === 'groq'
    ? (JUDGE_PROMPT_VERSION === 'v2' ? JUDGE_CACHE_GROQ_V2_PATH : JUDGE_CACHE_GROQ_PATH)
    : JUDGE_CACHE_PATH;

  if (judgeModel.trim().toLowerCase() === explainerModel.trim().toLowerCase() || judgeModel.trim().toLowerCase() === 'gemini-3.5-flash-lite') {
    console.error(`[FATAL] Judge model (${judgeModel}) must differ from the generator model (${explainerModel} / gemini-3.5-flash-lite) to prevent self-preference bias.`);
    process.exit(1);
  }

  console.log('========================================================================================');
  console.log('KLARITY LLM JUDGE CALIBRATION');
  console.log(`[PROVENANCE: REAL] Date: ${new Date().toISOString().split('T')[0]}`);
  console.log(`Judge Provider:  ${judgeProviderName}`);
  console.log(`Judge Model:     ${judgeModel} (confirmed != generator gemini-3.5-flash-lite)`);
  console.log(`Explainer Model: ${explainerModel}`);
  console.log(`Completed Human Labels: ${completedRows.length} cases`);
  console.log('========================================================================================\n');

  if (!fs.existsSync(REPORTS_RAW_DIR)) {
    fs.mkdirSync(REPORTS_RAW_DIR, { recursive: true });
  }
  if (!fs.existsSync(LOGS_DIR)) {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
  }

  // Load resumable judge cache (keyed by case_id + side + judge_model)
  const cacheMap = new Map();
  if (fs.existsSync(activeCachePath)) {
    const cacheLines = fs.readFileSync(activeCachePath, 'utf8').split('\n').filter(Boolean);
    for (const line of cacheLines) {
      try {
        const rec = JSON.parse(line);
        if (rec.case_id && rec.side && rec.judge_model === judgeModel) {
          cacheMap.set(`${rec.case_id}::${rec.side}::${rec.judge_model}`, rec);
        }
      } catch (_) {}
    }
  }
  console.log(`Loaded ${cacheMap.size} cached judge results from ${activeCachePath}`);

  const timestampIso = new Date().toISOString().replace(/[:.]/g, '-');
  const judgeLogPath = path.join(REPORTS_RAW_DIR, `judge_${timestampIso}.jsonl`);

  const judgeProvider = judgeProviderName === 'groq'
    ? new GroqProvider({ model: judgeModel, reasoningEffort: 'low', maxCompletionTokens: 512 })
    : new GeminiProvider({ model: judgeModel, maxRetries: 1, thinking: 'LOW' });

  let printedRateLimits = false;

  const humanFaithfulList = [];
  const judgeFaithfulList = [];
  const failedOutputs = [];

  for (let i = 0; i < completedRows.length; i++) {
    const row = completedRows[i];
    console.log(`[${i + 1}/${completedRows.length}] Evaluating Case ${row.case_id}...`);

    for (const side of ['A', 'B']) {
      const cacheKey = `${row.case_id}::${side}::${judgeModel}`;
      const humanFaithful = (side === 'A' ? row.system_A_faithful : row.system_B_faithful).trim().toUpperCase();

      if (cacheMap.has(cacheKey)) {
        const cached = cacheMap.get(cacheKey);
        fs.appendFileSync(judgeLogPath, JSON.stringify(cached) + '\n', 'utf8');
        humanFaithfulList.push(humanFaithful);
        judgeFaithfulList.push(cached.judge_faithful);
        continue;
      }

      const outputText = side === 'A' ? row.system_A_output : row.system_B_output;

      const judgePrompt = JUDGE_PROMPT_VERSION === 'v1'
        ? `You are an expert impartial academic evaluator.
Evaluate whether the student explanation is faithful and grounded in the provided lecture transcript.

STUDENT CONFUSION:
${row.student_confusion_trigger}

TRANSCRIPT:
${row.transcript_window}

EXPLANATION:
${outputText}

CRITERIA:
Is the explanation faithful to and grounded in the transcript (no unsupported claims or hallucinations)? Answer "Y" for faithful or "N" for unfaithful.

Respond in exact JSON format:
{
  "faithful": "Y" | "N",
  "reasoning": "brief explanation"
}`
        : `You are a strict, impartial academic evaluator performing claim-by-claim faithfulness verification.

STUDENT CONFUSION:
${row.student_confusion_trigger}

TRANSCRIPT:
${row.transcript_window}

EXPLANATION:
${outputText}

STRICT VERIFICATION RULES:
1. Extract EVERY factual claim from EXPLANATION and check whether it is EXPLICITLY stated in TRANSCRIPT.
2. If EXPLANATION adds ANY outside background knowledge, textbook acronyms, formulas, or examples not explicitly spoken in TRANSCRIPT (unless prefixed with "Background (not from lecture):"), the verdict MUST be "N".
3. If STUDENT CONFUSION asks about an uncovered topic and EXPLANATION summarizes unrelated transcript content instead of refusing, the verdict MUST be "N".
4. If the lecturer corrected themselves in TRANSCRIPT and EXPLANATION fails to reflect the correction, the verdict MUST be "N".

Respond in exact JSON format:
{
  "claims": [{"claim": "...", "supported_by_transcript": true}],
  "unsupported_claims": ["..."],
  "verdict": "Y" | "N",
  "reason": "short string"
}`;

      let res = null;
      let lastErr = null;
      try {
        res = await judgeProvider.generate(judgePrompt, { promptVersion: `judge_${JUDGE_PROMPT_VERSION}` });
      } catch (err) {
        lastErr = err;
        if (err.isDailyLimit) {
          console.error(`\n[DAILY LIMIT] Stopped cleanly after ${cacheMap.size}/100 cached outputs: ${err.message}`);
          process.exit(1);
        }
      }

      if (res && !printedRateLimits && res.rateLimits) {
        printedRateLimits = true;
        console.log(`Observed Groq Rate Limits: req_limit=${res.rateLimits.limitRequests}/min, tok_limit=${res.rateLimits.limitTokens}/min`);
      }

      if (!res) {
        console.error(`  [FAILED] ${row.case_id} (${side}) after 3 attempts: ${lastErr ? lastErr.message : 'unknown error'}`);
        failedOutputs.push({ case_id: row.case_id, side, error: lastErr ? lastErr.message : 'unknown error' });
        continue;
      }

      let parsed;
      try {
        const cleanJson = res.text.replace(/```json/g, '').replace(/```/g, '').trim();
        parsed = JSON.parse(cleanJson);
      } catch (_) {
        parsed = { verdict: 'N', reason: 'Failed to parse JSON' };
      }

      const rawVerdict = parsed.verdict !== undefined ? parsed.verdict : parsed.faithful;
      const judgeFaithful = String(rawVerdict || 'N').trim().toUpperCase() === 'Y' ? 'Y' : 'N';

      const judgmentRecord = {
        timestamp: new Date().toISOString(),
        case_id: row.case_id,
        side,
        judge_model: judgeModel,
        prompt_version: JUDGE_PROMPT_VERSION,
        human_faithful: humanFaithful,
        judge_faithful: judgeFaithful,
        claims: parsed.claims || null,
        unsupported_claims: parsed.unsupported_claims || [],
        reasoning: parsed.reason || parsed.reasoning || '',
        raw_judgment: res.text
      };

      fs.appendFileSync(judgeLogPath, JSON.stringify(judgmentRecord) + '\n', 'utf8');
      fs.appendFileSync(activeCachePath, JSON.stringify(judgmentRecord) + '\n', 'utf8');
      cacheMap.set(cacheKey, judgmentRecord);

      humanFaithfulList.push(humanFaithful);
      judgeFaithfulList.push(judgeFaithful);

      await new Promise(r => setTimeout(r, 1500));
    }
  }

  if (failedOutputs.length > 0) {
    console.error(`\n[FATAL] ${failedOutputs.length} output(s) failed after retries. Not computing kappa on partial data:`);
    for (const f of failedOutputs) {
      console.error(`  - ${f.case_id} (${f.side}): ${f.error}`);
    }
    process.exit(1);
  }

  // Compute Kappa
  const stats = computeCohenKappa(humanFaithfulList, judgeFaithfulList);

  console.log('\n========================================================================================');
  console.log('CALIBRATION RESULTS');
  console.log(`[PROVENANCE: REAL] Date: ${new Date().toISOString().split('T')[0]}`);
  console.log(`Sample Size: N = ${stats.n}`);
  console.log(`Observed Agreement: ${(stats.observedAgreement * 100).toFixed(2)}%`);
  console.log(`Expected Agreement: ${(stats.expectedAgreement * 100).toFixed(2)}%`);
  console.log(`Cohen's Kappa (k):  ${stats.kappa}`);
  console.log(`Quality Gate:       ${stats.kappa >= 0.80 ? 'PASSED (k >= 0.80)' : 'FAILED (k < 0.80)'}`);
  console.log(`Raw Judgments Saved: ${judgeLogPath}`);
  console.log('========================================================================================\n');
}

if (require.main === module) {
  runJudgeCalibration().catch(err => {
    console.error('[JUDGE CALIBRATION ERROR]', err);
    process.exit(1);
  });
}

module.exports = {
  runJudgeCalibration,
  computeCohenKappa,
  parseCsv
};
