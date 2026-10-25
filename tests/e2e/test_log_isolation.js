/**
 * Test Log Isolation & Non-Leakage
 * Author: Arya Revuru (@arya)
 * 
 * Verifies that mock operations and test suites under MOCK=1 NEVER write to logs/llm_calls.jsonl.
 */

const { getRealLogLineCount, REAL_LOG_FILE, MOCK_LOG_FILE } = require('../../apps/gateway/src/llm/logger');
const { ExplainerEngine } = require('../../apps/gateway/src/explainer_engine');

async function testLogIsolation() {
  console.log('\n================================================================================');
  console.log('KLARITY TEST: LLM LOG ISOLATION GATE');
  console.log('================================================================================\n');

  const beforeLines = getRealLogLineCount();
  console.log(`[CHECK] Baseline logs/llm_calls.jsonl line count: ${beforeLines}`);

  // Execute mock clarification under MOCK=1
  process.env.MOCK = '1';
  const engine = new ExplainerEngine();
  const segments = [
    { id: 'seg_00001', startTimeMs: 0, text: 'Lecture line 1' },
    { id: 'seg_00002', startTimeMs: 1000, text: 'Lecture line 2' }
  ];

  await engine.generateExplanation('sess_leak_test_en', segments, 'en');
  await engine.generateExplanation('sess_leak_test_te', segments, 'te');

  const afterLines = getRealLogLineCount();
  console.log(`[CHECK] Post-execution logs/llm_calls.jsonl line count: ${afterLines}`);

  if (afterLines !== beforeLines) {
    throw new Error(
      `LOG LEAK FAILURE: Mock calls leaked into logs/llm_calls.jsonl! ` +
      `Line count changed from ${beforeLines} to ${afterLines}.`
    );
  }

  console.log('[PASS] Zero lines added to logs/llm_calls.jsonl during mock execution.');
  console.log('================================================================================\n');
}

if (require.main === module) {
  testLogIsolation().catch(err => {
    console.error('[FAIL]', err.message);
    process.exit(1);
  });
}

module.exports = { testLogIsolation };
