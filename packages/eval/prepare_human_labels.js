/**
 * Blind Human Labelling Preparation Tool
 * Author: Arya Revuru (@arya)
 * 
 * Strict AGENTS.md rules:
 *   - Offline measurement only (Zero network calls, Zero API calls).
 *   - Reads saved dev-run outputs from reports/raw/real_eval_2026-10-26T06-37-14-155Z/.
 *   - Samples 50 cases from dev split with fixed random seed (42).
 *   - Randomly blinds proposed engine vs ungrounded baseline using NEW coin flip seed (1337).
 *   - Strips bracketed citation markers from template CSV outputs to prevent blinding leaks.
 *   - Saves secret mapping and original unstripped outputs ONLY to logs/labelling_answer_key.json (git-ignored).
 *   - Never writes mapping to any tracked file.
 *   - Generates labelling/human_labels_template.csv with exact required columns:
 *       case_id, student_confusion_trigger, transcript_window,
 *       system_A_output, system_B_output, preferred_system,
 *       system_A_faithful, system_B_faithful, human_notes
 *   - Ensures exactly 51 rows (1 header + 50 case rows).
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');

// 1. Strict Zero-Network Enforcement Gate
const http = require('http');
const https = require('https');
const noNet = (name) => () => {
  throw new Error(`[NETWORK VIOLATION] Zero network calls allowed during prepare_human_labels (${name} invoked).`);
};
http.request = noNet('http.request');
http.get = noNet('http.get');
https.request = noNet('https.request');
https.get = noNet('https.get');
if (typeof global.fetch === 'function') {
  global.fetch = noNet('fetch');
}

// 2. Paths
const DATASET_PATH = path.resolve(__dirname, '../../data/frozen_test_set/eval_dataset_v1.json');
const RUN_DIR = path.resolve(__dirname, '../../reports/raw/real_eval_2026-10-26T06-37-14-155Z');
const SYS_LOG_PATH = path.join(RUN_DIR, 'system.jsonl');
const BASE_LOG_PATH = path.join(RUN_DIR, 'baseline.jsonl');
const LABELLING_DIR = path.resolve(__dirname, '../../labelling');
const LOGS_DIR = path.resolve(__dirname, '../../logs');
const TEMPLATE_CSV_PATH = path.join(LABELLING_DIR, 'human_labels_template.csv');
const ANSWER_KEY_PATH = path.join(LOGS_DIR, 'labelling_answer_key.json');
const LLM_LOG_PATH = path.join(LOGS_DIR, 'llm_calls.jsonl');

// 3. Deterministic PRNG with fixed seed (LCG)
function createLCG(seed = 42) {
  let s = seed;
  return function() {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

// 4. Citation Marker & Backtick Stripper (strips bracketed segment citations and code backticks for blind rating)
function stripCitationMarkers(text) {
  if (!text || typeof text !== 'string') return '';
  return text
    .replace(/\s*\[[^\]]*(?:seg|inj|oos|corr|te)_[^\]]*\]/gi, '')
    .replace(/[ ]{2,}/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .trim();
}

function stripBackticks(text) {
  if (!text || typeof text !== 'string') return '';
  return text.replace(/`/g, '');
}

function sanitizeBlindedOutput(text) {
  return stripBackticks(stripCitationMarkers(text));
}

// 5. RFC-4180 CSV Escaping
function escapeCsvCell(cell) {
  if (cell === null || cell === undefined) return '""';
  const str = String(cell);
  return '"' + str.replace(/"/g, '""') + '"';
}

// 6. RFC-4180 CSV Parser (for integrity verification)
function countCsvRows(csvContent) {
  let rows = 0;
  let inQuotes = false;
  let hasCharsInLine = false;

  for (let i = 0; i < csvContent.length; i++) {
    const char = csvContent[i];
    const next = csvContent[i + 1];

    if (char === '"') {
      if (inQuotes && next === '"') {
        i++; // skip escaped quote
      } else {
        inQuotes = !inQuotes;
      }
      hasCharsInLine = true;
    } else if ((char === '\n' || char === '\r') && !inQuotes) {
      if (char === '\r' && next === '\n') {
        i++;
      }
      if (hasCharsInLine) {
        rows++;
        hasCharsInLine = false;
      }
    } else {
      hasCharsInLine = true;
    }
  }
  if (hasCharsInLine) {
    rows++;
  }
  return rows;
}

function prepareHumanLabels(options = {}) {
  const sampleSeed = options.sampleSeed !== undefined ? options.sampleSeed : 42;
  const coinSeed = options.coinSeed !== undefined ? options.coinSeed : 1337;
  const numCases = options.numCases || 50;

  console.log('========================================================================================');
  console.log('KLARITY BLIND HUMAN-LABELLING PREPARATION');
  console.log('[PROVENANCE: REAL] Date: 2026-11-17');
  console.log('Mode: Offline Zero-API Blinding & Sampling');
  console.log('========================================================================================\n');

  // Baseline line count check
  let beforeLogLines = 0;
  if (fs.existsSync(LLM_LOG_PATH)) {
    beforeLogLines = fs.readFileSync(LLM_LOG_PATH, 'utf8').trim().split('\n').filter(Boolean).length;
    console.log(`[CHECK] Baseline logs/llm_calls.jsonl line count: ${beforeLogLines}`);
  }

  // Ensure directories exist
  if (!fs.existsSync(LABELLING_DIR)) {
    fs.mkdirSync(LABELLING_DIR, { recursive: true });
  }
  if (!fs.existsSync(LOGS_DIR)) {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
  }

  // 1. Read saved dev-run outputs
  if (!fs.existsSync(SYS_LOG_PATH)) {
    throw new Error(`System raw outputs not found at ${SYS_LOG_PATH}`);
  }
  if (!fs.existsSync(BASE_LOG_PATH)) {
    throw new Error(`Baseline raw outputs not found at ${BASE_LOG_PATH}`);
  }

  const sysRecords = fs.readFileSync(SYS_LOG_PATH, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
  const baseRecords = fs.readFileSync(BASE_LOG_PATH, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);

  const sysOutputsByCase = {};
  sysRecords.forEach(r => {
    if (r.case_id) sysOutputsByCase[r.case_id] = r.raw_text || '';
  });

  const baseOutputsByCase = {};
  baseRecords.forEach(r => {
    if (r.case_id) baseOutputsByCase[r.case_id] = r.raw_text || '';
  });

  console.log(`[INPUT] Loaded ${sysRecords.length} proposed engine outputs from system.jsonl`);
  console.log(`[INPUT] Loaded ${baseRecords.length} ungrounded baseline outputs from baseline.jsonl`);

  // 2. Read frozen dataset (dev split only)
  if (!fs.existsSync(DATASET_PATH)) {
    throw new Error(`Dataset not found at ${DATASET_PATH}`);
  }
  const datasetJson = JSON.parse(fs.readFileSync(DATASET_PATH, 'utf8'));
  const devCases = datasetJson.cases.filter(c => c.split === 'dev');
  assert.strictEqual(devCases.length, 96, 'Dev split must contain exactly 96 cases');

  // Stable sort by case id before shuffling to ensure absolute cross-platform determinism
  devCases.sort((a, b) => a.id.localeCompare(b.id));

  // 3. Deterministically sample 50 cases using Fisher-Yates shuffle with fixed sampleSeed (42)
  const sampleRand = createLCG(sampleSeed);
  const shuffled = [...devCases];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(sampleRand() * (i + 1));
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }
  const chosenCases = shuffled.slice(0, numCases);
  console.log(`[SAMPLING] Sampled ${chosenCases.length} cases from ${devCases.length} dev cases (sampleSeed=${sampleSeed})`);

  // 4. Randomly assign Proposed Engine vs Baseline with NEW coinSeed (1337)
  const coinRandOld = createLCG(42);
  const coinRand = createLCG(coinSeed);
  const answerKey = {};
  const csvRows = [];

  const headers = [
    'case_id',
    'student_confusion_trigger',
    'transcript_window',
    'system_A_output',
    'system_B_output',
    'preferred_system',
    'system_A_faithful',
    'system_B_faithful',
    'human_notes'
  ];
  csvRows.push(headers.map(escapeCsvCell).join(','));

  let countProposedAsA = 0;
  let countProposedAsB = 0;
  let flippedCount = 0;

  for (const c of chosenCases) {
    const trigger = c.student_confusion_trigger || '';
    const transcriptWindowStr = c.transcript_window
      .map(s => `${s.id} (${s.timestamp_offset_s}s): ${s.text}`)
      .join('\n');

    const proposedText = sysOutputsByCase[c.id];
    const baselineText = baseOutputsByCase[c.id];

    if (proposedText === undefined || baselineText === undefined) {
      throw new Error(`Missing raw output for case ${c.id} in saved run files`);
    }

    // Compare with old seed=42 assignment
    const oldAssignProposedToA = coinRandOld() > 0.5;

    // New coin flip with seed 1337
    const assignProposedToA = coinRand() > 0.5;

    if (assignProposedToA !== oldAssignProposedToA) {
      flippedCount++;
    }

    let sysAOriginal, sysBOriginal;
    let sysAStripped, sysBStripped;

    if (assignProposedToA) {
      sysAOriginal = proposedText;
      sysBOriginal = baselineText;
      sysAStripped = sanitizeBlindedOutput(proposedText);
      sysBStripped = sanitizeBlindedOutput(baselineText);
      countProposedAsA++;
    } else {
      sysAOriginal = baselineText;
      sysBOriginal = proposedText;
      sysAStripped = sanitizeBlindedOutput(baselineText);
      sysBStripped = sanitizeBlindedOutput(proposedText);
      countProposedAsB++;
    }

    // Save full original and stripped texts to secret key
    answerKey[c.id] = {
      system_A: assignProposedToA ? 'proposed' : 'baseline',
      system_B: assignProposedToA ? 'baseline' : 'proposed',
      A: assignProposedToA ? 'proposed' : 'baseline',
      B: assignProposedToA ? 'baseline' : 'proposed',
      system_A_original: sysAOriginal,
      system_B_original: sysBOriginal,
      proposed_original: proposedText,
      baseline_original: baselineText
    };

    const row = [
      c.id,
      trigger,
      transcriptWindowStr,
      sysAStripped,
      sysBStripped,
      '', // preferred_system (blank for human: A, B, or TIE)
      '', // system_A_faithful (blank for human: Y/N)
      '', // system_B_faithful (blank for human: Y/N)
      ''  // human_notes (blank)
    ];

    csvRows.push(row.map(escapeCsvCell).join(','));
  }

  // 5. Verify assignment unchanged if key already exists
  if (fs.existsSync(ANSWER_KEY_PATH)) {
    try {
      const existingKey = JSON.parse(fs.readFileSync(ANSWER_KEY_PATH, 'utf8'));
      let changedCount = 0;
      for (const c of chosenCases) {
        if (existingKey[c.id]) {
          const oldA = existingKey[c.id].system_A || existingKey[c.id].A;
          const newA = answerKey[c.id].system_A;
          if (oldA !== newA) changedCount++;
        }
      }
      assert.strictEqual(changedCount, 0, `Assignments changed! ${changedCount} cases differed from existing answer key.`);
      console.log(`[VERIFY] A/B coin-flip assignments (coinSeed=${coinSeed}) strictly identical to existing key: 0 of ${chosenCases.length} changed.`);
    } catch (e) {
      if (e.name === 'AssertionError') throw e;
    }
  }

  // 6. Write outputs: ONLY to logs/labelling_answer_key.json (git-ignored) and labelling/human_labels_template.csv
  const csvContent = csvRows.join('\n') + '\n';
  fs.writeFileSync(TEMPLATE_CSV_PATH, csvContent, 'utf8');
  fs.writeFileSync(ANSWER_KEY_PATH, JSON.stringify(answerKey, null, 2), 'utf8');

  // 7. Verify row count and backtick absence
  const parsedRows = countCsvRows(csvContent);
  assert.strictEqual(parsedRows, 51, `Generated CSV must have exactly 51 rows, got ${parsedRows}`);
  const backtickCount = (csvContent.match(/`/g) || []).length;
  assert.strictEqual(backtickCount, 0, `Generated CSV must have 0 backticks, found ${backtickCount}`);
  console.log(`[VERIFY] Backtick characters in ${path.basename(TEMPLATE_CSV_PATH)}: ${backtickCount} (strictly 0).`);

  // 8. Verify log line count unchanged
  if (fs.existsSync(LLM_LOG_PATH)) {
    const afterLogLines = fs.readFileSync(LLM_LOG_PATH, 'utf8').trim().split('\n').filter(Boolean).length;
    assert.strictEqual(afterLogLines, beforeLogLines, `logs/llm_calls.jsonl line count modified (${beforeLogLines} -> ${afterLogLines})`);
    console.log(`[VERIFY] logs/llm_calls.jsonl line count strictly unchanged: ${afterLogLines}`);
  }

  console.log('\n[SUMMARY]');
  console.log(`- Cases Sampled: ${chosenCases.length} (sampleSeed: ${sampleSeed})`);
  console.log(`- Blinding Distribution: Proposed as System_A: ${countProposedAsA} | Proposed as System_B: ${countProposedAsB} (coinSeed: ${coinSeed})`);
  const flipRate = ((flippedCount / chosenCases.length) * 100).toFixed(1);
  console.log(`- Assignment Re-randomization: ${flippedCount} of ${chosenCases.length} cases flipped (${flipRate}%) compared to previous mapping.`);
  console.log(`- Secret Answer Key: ${ANSWER_KEY_PATH} (DO NOT OPEN DURING LABELLING - GIT-IGNORED)`);
  console.log(`- Human Labels CSV:  ${TEMPLATE_CSV_PATH} (citations stripped for blind evaluation)`);
  console.log(`- Confirmed CSV Row Count: ${parsedRows} (1 header + 50 case rows)`);
  console.log('========================================================================================\n');
}

if (require.main === module) {
  prepareHumanLabels();
}

module.exports = { prepareHumanLabels };
