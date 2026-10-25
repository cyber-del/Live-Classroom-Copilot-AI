/**
 * Real LLM Call Cost & Latency Summary
 * Author: Arya Revuru (@arya)
 * 
 * Enforces Requirement 2: Reads ONLY records with mode "live" and provider "gemini".
 */

const { readRealCallLogs, REAL_LOG_FILE } = require('../apps/gateway/src/llm/logger');

function summarizeRealCalls() {
  const records = readRealCallLogs();
  console.log('================================================================');
  console.log('REAL GEMINI CALL LOG SUMMARY');
  console.log(`Source File: ${REAL_LOG_FILE}`);
  console.log(`Total Valid Real Records (mode: live, provider: gemini): ${records.length}`);
  console.log('================================================================\n');

  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalLatency = 0;

  for (const r of records) {
    totalInputTokens += r.input_token_count || 0;
    totalOutputTokens += r.output_token_count || 0;
    totalLatency += r.latency_ms || 0;
  }

  const avgLatency = records.length > 0 ? (totalLatency / records.length).toFixed(1) : 0;
  console.log(`Total Input Tokens:  ${totalInputTokens}`);
  console.log(`Total Output Tokens: ${totalOutputTokens}`);
  console.log(`Average Latency:     ${avgLatency} ms`);
}

if (require.main === module) {
  summarizeRealCalls();
}

module.exports = { summarizeRealCalls };
