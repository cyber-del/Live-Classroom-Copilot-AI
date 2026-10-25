/**
 * Gemini Live LLM Provider
 * Author: Arya Revuru (@arya)
 * 
 * Powered by official Google Gen AI SDK for JavaScript (@google/genai).
 * Enforces timeouts, exponential backoff retries on 429 and 5xx errors,
 * token accounting, and structured jsonl audit logging.
 */

const { GoogleGenAI } = require('@google/genai');
const { LLMProvider } = require('./provider');
const { logLLMCall } = require('./logger');

function isRetryableError(err) {
  if (!err) return false;
  const status = err.status || err.statusCode || (err.response && err.response.status);
  if (status === 429 || (status >= 500 && status < 600)) {
    return true;
  }
  const msg = String(err.message || '').toLowerCase();
  if (msg.includes('429') || msg.includes('resource_exhausted') || msg.includes('rate limit')) {
    return true;
  }
  if (msg.includes('500') || msg.includes('502') || msg.includes('503') || msg.includes('504') ||
      msg.includes('unavailable') || msg.includes('internal error') || msg.includes('overloaded')) {
    return true;
  }
  return false;
}

class GeminiProvider extends LLMProvider {
  /**
   * @param {Object} [options]
   * @param {string} [options.apiKey]
   * @param {string} [options.model]
   * @param {number} [options.timeoutMs]
   * @param {number} [options.maxRetries]
   * @param {number} [options.initialBackoffMs]
   */
  constructor(options = {}) {
    super('gemini');
    if (process.env.MOCK === '1') {
      throw new Error(
        'GeminiProvider cannot be constructed when MOCK=1 is set. ' +
        'Tests running under MOCK=1 must strictly use MockProvider.'
      );
    }
    this.apiKey = options.apiKey || process.env.GEMINI_API_KEY;
    if (!this.apiKey || !this.apiKey.trim()) {
      throw new Error(
        'GEMINI_API_KEY is missing and MOCK is not set. ' +
        'A valid GEMINI_API_KEY is required to initialize GeminiProvider.'
      );
    }

    // Default model is gemini-3.8-flash, overridable with GEMINI_MODEL
    this.model = process.env.GEMINI_MODEL || options.model || 'gemini-3.8-flash';
    this.timeoutMs = options.timeoutMs || parseInt(process.env.LLM_TIMEOUT_MS, 10) || 90000;
    this.maxRetries = options.maxRetries !== undefined ? options.maxRetries : 3;
    this.initialBackoffMs = options.initialBackoffMs || 1000;

    this.ai = new GoogleGenAI({ apiKey: this.apiKey });
  }

  /**
   * Executes a single API call with AbortController timeout.
   * @private
   */
  async _callWithTimeout(prompt, options = {}) {
    const timeout = options.timeoutMs || this.timeoutMs;
    const controller = new AbortController();

    const timeoutPromise = new Promise((_, reject) => {
      const timer = setTimeout(() => {
        try { controller.abort(); } catch (_) {}
        const err = new Error(`Gemini LLM call timed out after ${timeout}ms`);
        err.name = 'TimeoutError';
        err.status = 504;
        reject(err);
      }, timeout);
      if (timer.unref) timer.unref();
    });

    const callPromise = this.ai.models.generateContent({
      model: this.model,
      contents: prompt,
      config: {
        abortSignal: controller.signal,
        temperature: options.temperature !== undefined ? options.temperature : 0.2
      }
    });

    return await Promise.race([callPromise, timeoutPromise]);
  }

  /**
   * Generates grounded content with exponential backoff on 429 and 5xx errors.
   * @param {string} prompt
   * @param {Object} [options]
   */
  async generate(prompt, options = {}) {
    if (process.env.MOCK === '1') {
      throw new Error(
        'GeminiProvider cannot be called when MOCK=1 is set. ' +
        'Tests running under MOCK=1 must strictly use MockProvider.'
      );
    }
    const startTime = Date.now();
    const promptVersion = options.promptVersion || '1.0';
    let attempt = 0;
    const maxRetries = options.maxRetries !== undefined ? options.maxRetries : this.maxRetries;
    const initialBackoff = options.initialBackoffMs || this.initialBackoffMs;

    while (true) {
      attempt++;
      try {
        const response = await this._callWithTimeout(prompt, options);
        const latencyMs = Date.now() - startTime;

        const text = (response && response.text) ? response.text.trim() : '';
        const inputTokens = response?.usageMetadata?.promptTokenCount || 0;
        const outputTokens = response?.usageMetadata?.candidatesTokenCount || 0;

        logLLMCall({
          timestamp: new Date().toISOString(),
          mode: 'live',
          provider: 'gemini',
          model: this.model,
          promptVersion,
          inputTokens,
          outputTokens,
          latencyMs,
          status: 'success'
        });

        return {
          text,
          inputTokens,
          outputTokens,
          latencyMs,
          model: this.model,
          provider: 'gemini'
        };
      } catch (err) {
        const isRetryable = isRetryableError(err);
        if (attempt <= maxRetries && isRetryable) {
          const backoff = initialBackoff * Math.pow(2, attempt - 1) + Math.random() * 200;
          console.warn(
            `[GeminiProvider] Encountered retryable error (attempt ${attempt}/${maxRetries}): ${err.message}. Retrying in ${Math.round(backoff)}ms...`
          );
          await new Promise(res => setTimeout(res, backoff));
          continue;
        }

        const latencyMs = Date.now() - startTime;
        logLLMCall({
          timestamp: new Date().toISOString(),
          mode: 'live',
          provider: 'gemini',
          model: this.model,
          promptVersion,
          inputTokens: 0,
          outputTokens: 0,
          latencyMs,
          status: isRetryable ? 'error_retries_exhausted' : 'error'
        });

        throw err;
      }
    }
  }
}

module.exports = { GeminiProvider, isRetryableError };
