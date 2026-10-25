/**
 * LLM Provider Module Entry Point
 * Author: Arya Revuru (@arya)
 */

const { LLMProvider } = require('./provider');
const { GeminiProvider } = require('./gemini_provider');
const { MockProvider } = require('./mock_provider');
const { logLLMCall, LOG_FILE } = require('./logger');

/**
 * Creates and initializes the requested LLM provider.
 * Follows strict project rules:
 *   - Default is 'gemini'
 *   - 'mock' is strictly prohibited unless MOCK=1
 *   - Throws clear error at startup if GEMINI_API_KEY is missing and MOCK is not set
 * @param {string} [preferredProvider]
 * @param {Object} [options]
 * @returns {LLMProvider}
 */
function createProvider(preferredProvider, options = {}) {
  const isMockMode = process.env.MOCK === '1';

  // 1. If MOCK=1, ALWAYS use MockProvider; throw if GeminiProvider is requested
  if (isMockMode) {
    if (preferredProvider === 'gemini') {
      throw new Error(
        'GeminiProvider cannot be constructed or called when MOCK=1 is set.'
      );
    }
    return new MockProvider(options);
  }

  // 2. If MOCK is not set, NEVER use MockProvider
  const providerName = preferredProvider || process.env.LLM_PROVIDER || 'gemini';

  if (providerName === 'mock') {
    throw new Error(
      'MockProvider requested but MOCK is not set. ' +
      'Per project rules (AGENTS.md), mocks are prohibited in production.'
    );
  }

  if (providerName === 'gemini') {
    const hasKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
    if (!hasKey) {
      throw new Error(
        'GEMINI_API_KEY is missing and MOCK is not set. ' +
        'To start the server, configure GEMINI_API_KEY in .env or the environment, or run with MOCK=1 for unit tests.'
      );
    }
    return new GeminiProvider(options);
  }

  throw new Error(`Unsupported LLM provider: "${providerName}". Supported values: "gemini", "mock".`);
}

module.exports = {
  LLMProvider,
  GeminiProvider,
  MockProvider,
  createProvider,
  logLLMCall,
  LOG_FILE
};
