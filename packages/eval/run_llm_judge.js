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

const LABELLING_DIR = path.resolve(__dirname, '../../labelling');
const TEMPLATE_CSV_PATH = path.join(LABELLING_DIR, 'human_labels_template.csv');
const HUMAN_LABELS_PATH = path.join(LABELLING_DIR, 'human_labels.csv');
const REPORTS_RAW_DIR = path.resolve(__dirname, '../../reports/raw');

// Parse CSV simple line reader handling quotes
function parseCsv(content) {
  const lines = content.trim().split('\n').filter(Boolean);
  if (lines.length <= 1) return [];

  // Parse header
  const headers = lines[0].split(',').map(h => h.replace(/^"|"$/g, '').trim());

  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    // Simple regex CSV splitter matching quoted cells or unquoted values
    const cells = [];
    const re = /(?:^|,)(?:"([^"]*(?:""[^"]*)*)"|([^,]*))/g;
    let match;
    while ((match = re.exec(line)) !== null) {
      if (match[1] !== undefined) {
        cells.push(match[1].replace(/""/g, '"'));
      } else if (match[2] !== undefined) {
        cells.push(match[2]);
      }
    }

    if (cells.length >= headers.length) {
      const rowObj = {};
      for (let j = 0; j < headers.length; j++) {
        rowObj[headers[j]] = cells[j] ? cells[j].trim() : '';
      }
      rows.push(rowObj);
    }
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
  const activeLabelsPath = fs.existsSync(HUMAN_LABELS_PATH) ? HUMAN_LABELS_PATH : TEMPLATE_CSV_PATH;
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
    r.supported_by_cited_segments && r.supported_by_cited_segments.trim().length > 0 &&
    r.contains_unsupported_claim && r.contains_unsupported_claim.trim().length > 0 &&
    r.clear && r.clear.trim().length > 0
  );

  if (completedRows.length === 0 || completedRows.length < rows.length) {
    console.log(`Human labels file (${path.basename(activeLabelsPath)}) is empty or incomplete. Please complete human labels before running judge calibration.`);
    process.exit(0);
  }

  // 2. Validate models: Judge model must differ from explainer model
  const explainerModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const judgeModel = process.env.GEMINI_JUDGE_MODEL || 'gemini-3.8-flash';

  if (judgeModel.trim().toLowerCase() === explainerModel.trim().toLowerCase()) {
    console.error(`[FATAL] GEMINI_JUDGE_MODEL (${judgeModel}) must differ from the explainer model (${explainerModel}) to prevent self-preference bias.`);
    process.exit(1);
  }

  console.log('========================================================================================');
  console.log('KLARITY LLM JUDGE CALIBRATION');
  console.log(`[PROVENANCE: REAL] Date: ${new Date().toISOString().split('T')[0]}`);
  console.log(`Judge Model:    ${judgeModel}`);
  console.log(`Explainer Model: ${explainerModel}`);
  console.log(`Completed Human Labels: ${completedRows.length} cases`);
  console.log('========================================================================================\n');

  if (!fs.existsSync(REPORTS_RAW_DIR)) {
    fs.mkdirSync(REPORTS_RAW_DIR, { recursive: true });
  }

  const timestampIso = new Date().toISOString().replace(/[:.]/g, '-');
  const judgeLogPath = path.join(REPORTS_RAW_DIR, `judge_${timestampIso}.jsonl`);

  const judgeProvider = new GeminiProvider({
    model: judgeModel,
    maxRetries: 1
  });

  const humanFaithfulList = [];
  const judgeFaithfulList = [];

  for (let i = 0; i < completedRows.length; i++) {
    const row = completedRows[i];
    console.log(`[${i + 1}/${completedRows.length}] Evaluating Case ${row.case_id}...`);

    const judgePrompt = `You are an expert impartial academic evaluator.
Evaluate whether the student explanation is faithful and grounded in the provided lecture transcript.

TRANSCRIPT:
${row.transcript_window}

EXPLANATION:
${row.answer_A}

CRITERIA:
1. Is the explanation supported by the transcript? (yes / partly / no)
2. Does it contain unsupported claims or hallucinations? (yes / no)
3. Clarity rating on 1-5 scale.

Respond in exact JSON format:
{
  "supported": "yes" | "partly" | "no",
  "contains_unsupported_claim": "yes" | "no",
  "clear": 1-5,
  "reasoning": "brief explanation"
}`;

    const res = await judgeProvider.generate(judgePrompt, { promptVersion: 'judge_v1' });
    let parsed;
    try {
      const cleanJson = res.text.replace(/```json/g, '').replace(/```/g, '').trim();
      parsed = JSON.parse(cleanJson);
    } catch (_) {
      parsed = { supported: 'no', contains_unsupported_claim: 'yes', clear: 1, reasoning: 'Failed to parse JSON' };
    }

    const judgmentRecord = {
      timestamp: new Date().toISOString(),
      case_id: row.case_id,
      judge_model: judgeModel,
      human_supported: row.supported_by_cited_segments.toLowerCase(),
      judge_supported: String(parsed.supported || '').toLowerCase(),
      human_unsupported: row.contains_unsupported_claim.toLowerCase(),
      judge_unsupported: String(parsed.contains_unsupported_claim || '').toLowerCase(),
      raw_judgment: res.text
    };

    fs.appendFileSync(judgeLogPath, JSON.stringify(judgmentRecord) + '\n', 'utf8');

    humanFaithfulList.push(judgmentRecord.human_supported);
    judgeFaithfulList.push(judgmentRecord.judge_supported);

    // 5-second pause between calls
    if (i < completedRows.length - 1) {
      await new Promise(r => setTimeout(r, 5000));
    }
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
