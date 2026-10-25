/**
 * Base LLM Provider Interface
 * Author: Arya Revuru (@arya)
 */

class LLMProvider {
  /**
   * @param {string} name
   */
  constructor(name) {
    if (new.target === LLMProvider) {
      throw new TypeError('Cannot construct LLMProvider instances directly');
    }
    this.name = name;
  }

  /**
   * Generates a grounded explanation from a prompt.
   * @param {string} prompt Formatted prompt string.
   * @param {Object} options Execution options (activeSegments, targetLanguage, timeoutMs, etc.).
   * @returns {Promise<{
   *   text: string,
   *   inputTokens: number,
   *   outputTokens: number,
   *   latencyMs: number,
   *   model: string,
   *   provider: string
   * }>}
   */
  async generate(prompt, options = {}) {
    throw new Error('Method generate() must be implemented by subclass');
  }
}

module.exports = { LLMProvider };
