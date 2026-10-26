/**
 * Unit Tests for Citation Validator & Sentence Splitter
 * Author: Arya Revuru (@arya)
 * 
 * Strict unit testing with static strings ONLY (zero API calls, zero network).
 * Tests:
 *   1. Sentence splitter with decimals and abbreviations.
 *   2. Citation format parsing ([seg_1], [seg_1] [seg_2], [seg_1][seg_2], [seg_1, seg_2], [seg_1; seg_2]).
 *   3. Ignoring math / non-citation brackets like [0, 1] and [a, b].
 *   4. Verified acceptance of all 3 real Gemini outputs from reports/raw/real_eval_2026-10-25T15-04-15-340Z/system.jsonl.
 *   5. Negative cases for all distinct failure statuses:
 *      - invalid_citation_format
 *      - citation_not_in_window
 *      - uncited_sentence
 *      - refused_by_model
 *      - refused_insufficient_audio
 */

const assert = require('assert');
const { splitSentences } = require('../../apps/gateway/src/sentence_splitter');
const { verifyCitations, parseCitations } = require('../../apps/gateway/src/citation_validator');

function runUnitTests() {
  console.log('================================================================================');
  console.log('RUNNING UNIT TESTS: CITATION VALIDATOR & SENTENCE SPLITTER');
  console.log('Mode: Static Strings Only (Zero API calls, Zero Mocks)');
  console.log('================================================================================\n');

  let passed = 0;
  let total = 0;

  function test(name, fn) {
    total++;
    try {
      fn();
      passed++;
      console.log(`  [PASS] ${name}`);
    } catch (err) {
      console.error(`  [FAIL] ${name}: ${err.message}`);
      throw err;
    }
  }

  // --- 1. Sentence Splitter Tests ---
  console.log('--> Section 1: Sentence Splitter (Decimals & Abbreviations)');

  test('handles decimal numbers without breaking sentences', () => {
    const text = 'The algorithm runs in 3.14 seconds [seg_1]. The cost was $2.50 per burst [seg_2].';
    const sents = splitSentences(text);
    assert.strictEqual(sents.length, 2);
    assert.strictEqual(sents[0], 'The algorithm runs in 3.14 seconds [seg_1].');
    assert.strictEqual(sents[1], 'The cost was $2.50 per burst [seg_2].');
  });

  test('handles common abbreviations without breaking sentences (e.g., i.e., vs., etc., Dr.)', () => {
    const text = 'Concurrency uses 2PL, e.g. strict 2PL [seg_1]. Dr. Smith compared LRU vs. FIFO, etc. in class [seg_2].';
    const sents = splitSentences(text);
    assert.strictEqual(sents.length, 2);
    assert.strictEqual(sents[0], 'Concurrency uses 2PL, e.g. strict 2PL [seg_1].');
    assert.strictEqual(sents[1], 'Dr. Smith compared LRU vs. FIFO, etc. in class [seg_2].');
  });

  test('handles multiple sentences with varied terminal punctuation (? ! .)', () => {
    const text = 'Did the thread block on the lock [seg_1]? Yes, it blocked immediately [seg_2]! Normal execution resumed [seg_3].';
    const sents = splitSentences(text);
    assert.strictEqual(sents.length, 3);
  });

  // --- 2. Citation Format Parsing ---
  console.log('\n--> Section 2: Citation Format Parsing');

  test('accepts single bracket format [seg_1]', () => {
    const res = parseCitations('Text here [seg_1].');
    assert.deepStrictEqual(res.citations, ['seg_1']);
    assert.strictEqual(res.hasInvalidFormat, false);
  });

  test('accepts separated brackets [seg_1] [seg_2]', () => {
    const res = parseCitations('Text here [seg_1] [seg_2].');
    assert.deepStrictEqual(res.citations.sort(), ['seg_1', 'seg_2']);
    assert.strictEqual(res.hasInvalidFormat, false);
  });

  test('accepts concatenated brackets [seg_1][seg_2]', () => {
    const res = parseCitations('Text here [seg_1][seg_2].');
    assert.deepStrictEqual(res.citations.sort(), ['seg_1', 'seg_2']);
    assert.strictEqual(res.hasInvalidFormat, false);
  });

  test('accepts comma-separated citations inside one bracket [seg_1, seg_2]', () => {
    const res = parseCitations('Text here [seg_1, seg_2].');
    assert.deepStrictEqual(res.citations.sort(), ['seg_1', 'seg_2']);
    assert.strictEqual(res.hasInvalidFormat, false);
  });

  test('accepts semicolon-separated citations inside one bracket [seg_1; seg_2]', () => {
    const res = parseCitations('Text here [seg_1; seg_2].');
    assert.deepStrictEqual(res.citations.sort(), ['seg_1', 'seg_2']);
    assert.strictEqual(res.hasInvalidFormat, false);
  });

  test('ignores brackets containing no segment token (e.g. math [0, 1] or [a, b])', () => {
    const res = parseCitations('The interval is [0, 1] and matrix [a, b] is used [seg_1].');
    assert.deepStrictEqual(res.citations, ['seg_1']);
    assert.strictEqual(res.hasInvalidFormat, false);
  });

  // --- 3. Acceptance of Real Gemini Outputs (from system.jsonl) ---
  console.log('\n--> Section 3: Acceptance of 3 Real Gemini Outputs from reports/raw');

  test('Case 076 raw_text passes citation verification', () => {
    const rawText076 = "Concurrency control ensures safe execution of multiple database transactions using mechanisms like Two-Phase Locking [seg_030_75, seg_031_75]. This protocol is split into a Growing Phase where transactions only acquire locks, and a Shrinking Phase where they can only release them [seg_032_75, seg_033_75]. Additionally, Strict Two-Phase Locking holds exclusive locks until the transaction commits or aborts to prevent cascading rollbacks [seg_034_75].";
    const activeSegments076 = [
      { id: 'seg_030_75', text: 'Let us look at concurrency control and serializability.' },
      { id: 'seg_031_75', text: 'In Two-Phase Locking, a transaction cannot request any lock after it has released any lock.' },
      { id: 'seg_032_75', text: 'Phase 1 is the Growing Phase: transactions can only acquire shared or exclusive locks.' },
      { id: 'seg_033_75', text: 'Phase 2 is the Shrinking Phase: once the first lock is released, no new locks can be acquired.' },
      { id: 'seg_034_75', text: 'Strict 2PL prevents cascading rollbacks by holding exclusive locks until commit or abort.' }
    ];

    const res = verifyCitations(rawText076, activeSegments076);
    assert.strictEqual(res.isValid, true);
    assert.strictEqual(res.status, 'grounded');
    assert.strictEqual(res.citedIds.length, 5);
    assert.deepStrictEqual(res.invalidIds, []);
    assert.deepStrictEqual(res.uncitedSentences, []);
  });

  test('Case 077 raw_text passes citation verification', () => {
    const rawText077 = "When a program tries to access memory that isn't currently in the RAM, the hardware triggers a page fault [seg_002_76]. The operating system then pauses to find the missing data on the disk and brings it into memory, swapping out an older page if necessary using algorithms like LRU [seg_003_76, seg_004_76]. Finally, the system updates its records and resumes the program right where it left off [seg_005_76].";
    const activeSegments077 = [
      { id: 'seg_001_76', text: 'Virtual memory overview.' },
      { id: 'seg_002_76', text: 'Page fault exception by MMU.' },
      { id: 'seg_003_76', text: 'Kernel locates frame on disk.' },
      { id: 'seg_004_76', text: 'Page replacement with LRU.' },
      { id: 'seg_005_76', text: 'Page table updated and instruction restarted.' }
    ];

    const res = verifyCitations(rawText077, activeSegments077);
    assert.strictEqual(res.isValid, true);
    assert.strictEqual(res.status, 'grounded');
    assert.strictEqual(res.citedIds.length, 4);
    assert.deepStrictEqual(res.invalidIds, []);
    assert.deepStrictEqual(res.uncitedSentences, []);
  });

  test('Case 078 raw_text passes citation verification (with math $m$)', () => {
    const rawText078 = "A B-Tree node of order $m$ can hold up to $m$ children and $m-1$ keys [seg_011_77]. When a node overflows, it splits in half, and the median key is pushed up to the parent node [seg_012_77, seg_013_77]. If the root node splits, a new root is created, which increases the height of the tree by one [seg_014_77].";
    const activeSegments078 = [
      { id: 'seg_010_77', text: 'B-Tree insertion.' },
      { id: 'seg_011_77', text: 'Order m node has max m children and m-1 keys.' },
      { id: 'seg_012_77', text: 'Overflow causes node split.' },
      { id: 'seg_013_77', text: 'Median key is pushed up.' },
      { id: 'seg_014_77', text: 'Root split creates new root.' }
    ];

    const res = verifyCitations(rawText078, activeSegments078);
    assert.strictEqual(res.isValid, true);
    assert.strictEqual(res.status, 'grounded');
    assert.strictEqual(res.citedIds.length, 4);
    assert.deepStrictEqual(res.invalidIds, []);
    assert.deepStrictEqual(res.uncitedSentences, []);
  });

  // --- 4. Negative Test Cases for Distinct Failure Statuses ---
  console.log('\n--> Section 4: Negative Test Cases for Failure Statuses');

  test('status: invalid_citation_format (bracket with seg_ ID mixed with text like [see seg_1])', () => {
    const active = [{ id: 'seg_1', text: 'Data.' }];
    const text = 'Here is the concept [see seg_1].';
    const res = verifyCitations(text, active);
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.status, 'invalid_citation_format');
  });

  test('status: invalid_citation_format (bracket with seg_ ID mixed with notes [seg_1 and more])', () => {
    const active = [{ id: 'seg_1', text: 'Data.' }];
    const text = 'Here is the concept [seg_1 and more].';
    const res = verifyCitations(text, active);
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.status, 'invalid_citation_format');
  });

  test('status: citation_not_in_window (bracket cites seg_999 not in active window)', () => {
    const active = [{ id: 'seg_1', text: 'Data.' }, { id: 'seg_2', text: 'More data.' }];
    const text = 'Here is the concept [seg_999]. Second sentence [seg_1].';
    const res = verifyCitations(text, active);
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.status, 'citation_not_in_window');
    assert.deepStrictEqual(res.invalidIds, ['seg_999']);
  });

  test('status: uncited_sentence (at least one sentence missing a citation)', () => {
    const active = [{ id: 'seg_1', text: 'Data.' }];
    const text = 'First sentence has citation [seg_1]. Second sentence completely lacks citation.';
    const res = verifyCitations(text, active);
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.status, 'uncited_sentence');
    assert.strictEqual(res.uncitedSentences.length, 1);
  });

  test('status: uncited_sentence (entire text has zero citations)', () => {
    const active = [{ id: 'seg_1', text: 'Data.' }];
    const text = 'This explanation provides no citations at all.';
    const res = verifyCitations(text, active);
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.status, 'uncited_sentence');
  });

  test('status: refused_by_model (model abstains with "Cannot answer reliably")', () => {
    const active = [{ id: 'seg_1', text: 'Data.' }];
    const text = 'Cannot answer reliably: topic not covered in recent lecture transcript.';
    const res = verifyCitations(text, active);
    assert.strictEqual(res.isValid, true);
    assert.strictEqual(res.status, 'refused_by_model');
  });

  test('status: refused_insufficient_audio (empty active segments list)', () => {
    const res = verifyCitations('Some explanation [seg_1].', []);
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.status, 'refused_insufficient_audio');
  });

  console.log('\n================================================================================');
  console.log(`ALL ${total} UNIT TESTS PASSED CLEANLY (${passed}/${total})`);
  console.log('================================================================================\n');
}

if (require.main === module) {
  runUnitTests();
}

module.exports = { runUnitTests };
