/**
 * Structured LLM Call Logger
 * Author: Arya Revuru (@arya)
 * 
 * Enforces empirical honesty: records raw metadata for every LLM invocation.
 * Strict Log Separation Rule:
 *   - Real Gemini calls write to: logs/llm_calls.jsonl (mode: "live")
 *   - Mock calls write to:        logs/mock_calls.jsonl (mode: "mock")
 *   - MockProvider must NEVER write to logs/llm_calls.jsonl.
 *   - Every reading script must filter to mode === "live" and provider === "gemini".
 * NEVER logs API keys, secret credentials, or raw bearer tokens.
 */

const fs = require('fs');
const path = require('path');

const LOGS_DIR = path.resolve(__dirname, '../../../../logs');
const REAL_LOG_FILE = path.join(LOGS_DIR, 'llm_calls.jsonl');
const MOCK_LOG_FILE = path.join(LOGS_DIR, 'mock_calls.jsonl');

// Backward compatibility alias
const LOG_FILE = REAL_LOG_FILE;

/**
 * Appends an LLM call record to the appropriate jsonl log.
 * @param {Object} params
 * @param {string} [params.timestamp]
 * @param {'live'|'mock'} [params.mode]
 * @param {string} params.provider
 * @param {string} params.model
 * @param {string} [params.promptVersion]
 * @param {number} [params.inputTokens]
 * @param {number} [params.outputTokens]
 * @param {number} [params.latencyMs]
 * @param {string} params.status
 */
function logLLMCall({
  timestamp = new Date().toISOString(),
  mode,
  provider,
  model,
  promptVersion = '1.0',
  inputTokens = 0,
  outputTokens = 0,
  latencyMs = 0,
  status = 'success'
}) {
  try {
    if (!fs.existsSync(LOGS_DIR)) {
      fs.mkdirSync(LOGS_DIR, { recursive: true });
    }

    const providerStr = String(provider || 'unknown').toLowerCase();
    const resolvedMode = mode ? String(mode).toLowerCase() : (providerStr === 'gemini' ? 'live' : 'mock');

    const record = {
      timestamp,
      mode: resolvedMode, // strictly 'live' or 'mock'
      provider: String(provider || 'unknown'),
      model: String(model || 'unknown'),
      prompt_version: String(promptVersion),
      input_token_count: Number(inputTokens) || 0,
      output_token_count: Number(outputTokens) || 0,
      latency_ms: Math.round(Number(latencyMs) || 0),
      status: String(status)
    };

    // Strict file separation: mock records NEVER touch llm_calls.jsonl
    const targetFile = (resolvedMode === 'live' && providerStr === 'gemini') ? REAL_LOG_FILE : MOCK_LOG_FILE;

    fs.appendFileSync(targetFile, JSON.stringify(record) + '\n', 'utf8');
  } catch (err) {
    console.error('[LLMLogger] Failed to append call log:', err.message);
  }
}

/**
 * Returns raw line count of logs/llm_calls.jsonl
 * @returns {number}
 */
function getRealLogLineCount() {
  if (!fs.existsSync(REAL_LOG_FILE)) return 0;
  const content = fs.readFileSync(REAL_LOG_FILE, 'utf8').trim();
  if (!content) return 0;
  return content.split('\n').filter(Boolean).length;
}

/**
 * Reads only verified real Gemini calls from logs.
 * Per Requirement 2: Reads ONLY records with mode "live" and provider "gemini".
 * @param {string} [filePath]
 * @returns {Array<Object>}
 */
function readRealCallLogs(filePath = REAL_LOG_FILE) {
  if (!fs.existsSync(filePath)) return [];
  const content = fs.readFileSync(filePath, 'utf8');
  return content
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(record => record !== null && record.mode === 'live' && record.provider === 'gemini');
}

module.exports = {
  logLLMCall,
  readRealCallLogs,
  getRealLogLineCount,
  LOGS_DIR,
  LOG_FILE,
  REAL_LOG_FILE,
  MOCK_LOG_FILE
};
