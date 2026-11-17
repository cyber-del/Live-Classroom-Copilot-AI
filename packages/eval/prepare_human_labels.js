/**
 * Blind Human Labelling Preparation Tool
 * Author: Arya Revuru (@arya)
 * 
 * Strict AGENTS.md rules:
 *   - Offline measurement only (Zero network calls, Zero API calls).
 *   - Reads saved dev-run outputs from reports/raw/real_eval_2026-10-26T06-37-14-155Z/.
 *   - Samples 50 cases from dev split with fixed random seed (42).
 *   - Randomly blinds proposed engine vs ungrounded baseline (coin flip per case).
 *   - Saves secret mapping to logs/labelling_answer_key.json.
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
const BLIND_KEY_BACKUP_PATH = path.join(LABELLING_DIR, 'blind_key.json');
const LLM_LOG_PATH = path.join(LOGS_DIR, 'llm_calls.jsonl');

// 3. Deterministic PRNG with fixed seed (LCG)
function createLCG(seed = 42) {
  let s = seed;
  return function() {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

// 4. RFC-4180 CSV Escaping
function escapeCsvCell(cell) {
  if (cell === null || cell === undefined) return '""';
  const str = String(cell);
  return '"' + str.replace(/"/g, '""') + '"';
}

// 5. RFC-4180 CSV Parser (for integrity verification)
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
  const seed = options.seed !== undefined ? options.seed : 42;
  const numCases = options.numCases || 50;

  console.log('========================================================================================');
  console.log('KLARITY BLIND HUMAN-LABELLING PREPARATION');
  console.log('[PROVENANCE: REAL] Date: 2026-10-27');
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

  // 3. Deterministically sample 50 cases using Fisher-Yates shuffle with fixed seed
  const rand = createLCG(seed);
  const shuffled = [...devCases];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }
  const chosenCases = shuffled.slice(0, numCases);
  console.log(`[SAMPLING] Sampled ${chosenCases.length} cases from ${devCases.length} dev cases (seed=${seed})`);

  // 4. Randomly assign Proposed Engine vs Baseline (coin flip per case)
  const answerKey = {};
  const csvRows = [];

  // Required exact columns:
  // case_id, student_confusion_trigger, transcript_window, system_A_output, system_B_output,
  // preferred_system, system_A_faithful, system_B_faithful, human_notes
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

  for (const c of chosenCases) {
    const trigger = c.student_confusion_trigger || '';
    const transcriptWindowStr = c.transcript_window
      .map(s => `[${s.id}] (${s.timestamp_offset_s}s): ${s.text}`)
      .join('\n');

    const proposedText = sysOutputsByCase[c.id];
    const baselineText = baseOutputsByCase[c.id];

    if (proposedText === undefined || baselineText === undefined) {
      throw new Error(`Missing raw output for case ${c.id} in saved run files`);
    }

    // Deterministic coin flip per case
    const assignProposedToA = rand() > 0.5;

    let sysA, sysB;
    if (assignProposedToA) {
      sysA = proposedText;
      sysB = baselineText;
      answerKey[c.id] = {
        system_A: 'proposed',
        system_B: 'baseline',
        A: 'proposed',
        B: 'baseline'
      };
      countProposedAsA++;
    } else {
      sysA = baselineText;
      sysB = proposedText;
      answerKey[c.id] = {
        system_A: 'baseline',
        system_B: 'proposed',
        A: 'baseline',
        B: 'proposed'
      };
      countProposedAsB++;
    }

    const row = [
      c.id,
      trigger,
      transcriptWindowStr,
      sysA,
      sysB,
      '', // preferred_system (blank for human: A, B, or TIE)
      '', // system_A_faithful (blank for human: Y/N)
      '', // system_B_faithful (blank for human: Y/N)
      ''  // human_notes (blank)
    ];

    csvRows.push(row.map(escapeCsvCell).join(','));
  }

  // 5. Write outputs
  const csvContent = csvRows.join('\n') + '\n';
  fs.writeFileSync(TEMPLATE_CSV_PATH, csvContent, 'utf8');
  fs.writeFileSync(ANSWER_KEY_PATH, JSON.stringify(answerKey, null, 2), 'utf8');
  fs.writeFileSync(BLIND_KEY_BACKUP_PATH, JSON.stringify(answerKey, null, 2), 'utf8');

  // 6. Verify row count
  const parsedRows = countCsvRows(csvContent);
  assert.strictEqual(parsedRows, 51, `Generated CSV must have exactly 51 rows, got ${parsedRows}`);

  // 7. Verify log line count unchanged
  if (fs.existsSync(LLM_LOG_PATH)) {
    const afterLogLines = fs.readFileSync(LLM_LOG_PATH, 'utf8').trim().split('\n').filter(Boolean).length;
    assert.strictEqual(afterLogLines, beforeLogLines, `logs/llm_calls.jsonl line count modified (${beforeLogLines} -> ${afterLogLines})`);
    console.log(`[VERIFY] logs/llm_calls.jsonl line count strictly unchanged: ${afterLogLines}`);
  }

  console.log('\n[SUMMARY]');
  console.log(`- Cases Sampled: ${chosenCases.length} (Seed: ${seed})`);
  console.log(`- Blinding Distribution: Proposed as System_A: ${countProposedAsA} | Proposed as System_B: ${countProposedAsB}`);
  console.log(`- Secret Answer Key: ${ANSWER_KEY_PATH} (DO NOT OPEN DURING LABELLING)`);
  console.log(`- Human Labels CSV:  ${TEMPLATE_CSV_PATH}`);
  console.log(`- Confirmed CSV Row Count: ${parsedRows} (1 header + 50 case rows)`);
  console.log('========================================================================================\n');
}

if (require.main === module) {
  prepareHumanLabels();
}

module.exports = { prepareHumanLabels };
