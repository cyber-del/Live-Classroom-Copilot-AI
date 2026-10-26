/**
 * Human Labelling Preparation Tool
 * Author: Arya Revuru (@arya)
 * 
 * Generates labelling/human_labels_template.csv and labelling/blind_key.json:
 *   - Samples up to 50 cases using a fixed random seed (42).
 *   - Randomly blinds and assigns proposed system vs baseline outputs to answer_A and answer_B.
 *   - Stores blinding assignments ONLY in labelling/blind_key.json (so evaluator remains blind).
 *   - Columns: case_id, transcript_window, answer_A, answer_B, supported_by_cited_segments, contains_unsupported_claim, clear.
 */

const fs = require('fs');
const path = require('path');

const DATASET_PATH = path.resolve(__dirname, '../../data/frozen_test_set/eval_dataset_v1.json');
const REPORTS_RAW_DIR = path.resolve(__dirname, '../../reports/raw');
const LABELLING_DIR = path.resolve(__dirname, '../../labelling');
const TEMPLATE_CSV_PATH = path.join(LABELLING_DIR, 'human_labels_template.csv');
const BLIND_KEY_PATH = path.join(LABELLING_DIR, 'blind_key.json');

// Deterministic PRNG with fixed seed
function createLCG(seed = 42) {
  let s = seed;
  return function() {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function escapeCsvCell(cell) {
  if (cell === null || cell === undefined) return '""';
  const str = String(cell);
  return '"' + str.replace(/"/g, '""') + '"';
}

function prepareHumanLabels(options = {}) {
  const maxCases = options.maxCases || 50;
  const seed = options.seed || 42;
  const rand = createLCG(seed);

  if (!fs.existsSync(LABELLING_DIR)) {
    fs.mkdirSync(LABELLING_DIR, { recursive: true });
  }

  // Load dataset
  const datasetJson = JSON.parse(fs.readFileSync(DATASET_PATH, 'utf8'));
  const testCases = datasetJson.cases.filter(c => c.split === 'held_out_test');

  // Look for latest real evaluation outputs in reports/raw/real_eval_*
  let latestRunDir = null;
  if (fs.existsSync(REPORTS_RAW_DIR)) {
    const runs = fs.readdirSync(REPORTS_RAW_DIR)
      .filter(f => f.startsWith('real_eval_'))
      .sort()
      .reverse();
    if (runs.length > 0) {
      latestRunDir = path.join(REPORTS_RAW_DIR, runs[0]);
    }
  }

  const systemOutputsByCase = {};
  const baselineOutputsByCase = {};

  if (latestRunDir) {
    const sysPath = path.join(latestRunDir, 'system.jsonl');
    const basePath = path.join(latestRunDir, 'baseline.jsonl');

    if (fs.existsSync(sysPath)) {
      const lines = fs.readFileSync(sysPath, 'utf8').trim().split('\n').filter(Boolean);
      for (const l of lines) {
        try {
          const r = JSON.parse(l);
          if (r.case_id) systemOutputsByCase[r.case_id] = r.raw_text || '';
        } catch (_) {}
      }
    }

    if (fs.existsSync(basePath)) {
      const lines = fs.readFileSync(basePath, 'utf8').trim().split('\n').filter(Boolean);
      for (const l of lines) {
        try {
          const r = JSON.parse(l);
          if (r.case_id) baselineOutputsByCase[r.case_id] = r.raw_text || '';
        } catch (_) {}
      }
    }
  }

  // Deterministically sample up to maxCases (using Fisher-Yates shuffle with fixed seed)
  const shuffled = [...testCases];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }

  const chosenCases = shuffled.slice(0, Math.min(maxCases, shuffled.length));

  const blindKey = {};
  const csvRows = [];

  // CSV Header
  const headers = [
    'case_id',
    'transcript_window',
    'answer_A',
    'answer_B',
    'supported_by_cited_segments',
    'contains_unsupported_claim',
    'clear'
  ];
  csvRows.push(headers.map(escapeCsvCell).join(','));

  for (const c of chosenCases) {
    const transcriptWindowStr = c.transcript_window
      .map(s => `[${s.id}] (${s.timestamp_offset_s}s): ${s.text}`)
      .join('\n');

    const sysText = systemOutputsByCase[c.id] || '[NOT RUN - run npm run eval:real to generate]';
    const baseText = baselineOutputsByCase[c.id] || '[NOT RUN - run npm run eval:real to generate]';

    // Seeded coin flip for A/B assignment
    const assignSystemToA = rand() > 0.5;

    let answerA, answerB;
    if (assignSystemToA) {
      answerA = sysText;
      answerB = baseText;
      blindKey[c.id] = { A: 'system', B: 'baseline' };
    } else {
      answerA = baseText;
      answerB = sysText;
      blindKey[c.id] = { A: 'baseline', B: 'system' };
    }

    const row = [
      c.id,
      transcriptWindowStr,
      answerA,
      answerB,
      '', // supported_by_cited_segments (yes/partly/no)
      '', // contains_unsupported_claim (yes/no)
      ''  // clear (1-5)
    ];

    csvRows.push(row.map(escapeCsvCell).join(','));
  }

  fs.writeFileSync(TEMPLATE_CSV_PATH, csvRows.join('\n'), 'utf8');
  fs.writeFileSync(BLIND_KEY_PATH, JSON.stringify(blindKey, null, 2), 'utf8');

  console.log('========================================================================================');
  console.log('HUMAN LABELLING TEMPLATE PREPARED');
  console.log(`[PROVENANCE: REAL] Seed: ${seed}`);
  console.log(`Selected cases: ${chosenCases.length} (out of ${testCases.length} held-out cases)`);
  console.log(`CSV Template: ${TEMPLATE_CSV_PATH}`);
  console.log(`Blind Key (DO NOT OPEN DURING LABELLING): ${BLIND_KEY_PATH}`);
  if (latestRunDir) {
    console.log(`Populated from run outputs: ${path.basename(latestRunDir)}`);
  } else {
    console.log(`Note: No completed evaluation run found in reports/raw/ yet. Answers marked [NOT RUN].`);
  }
  console.log('========================================================================================');
}

if (require.main === module) {
  prepareHumanLabels();
}

module.exports = { prepareHumanLabels };
