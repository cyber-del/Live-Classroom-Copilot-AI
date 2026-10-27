/**
 * Gemini Live LLM Provider
 * Author: Arya Revuru (@arya)
 * 
 * Powered by official Google Gen AI SDK for JavaScript (@google/genai).
 * Features:
 *   - Streaming via ai.models.generateContentStream
 *   - Time-to-first-token (TTFT) and thinking token measurement
 *   - Configurable thinking effort via GEMINI_THINKING (defaults to lowest supported: 'MINIMAL')
 *   - Strict 20-second per-request retry cap with audit logging
 *   - Structured jsonl audit logging to logs/llm_calls.jsonl (mode: "live")
 *   - Strictly blocked under MOCK=1
 */

const { GoogleGenAI } = require('@google/genai');
const { LLMProvider } = require('./provider');
const { logLLMCall } = require('./logger');

const MAX_TOTAL_RETRY_TIME_MS = 20000; // 20s hard cap per request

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
   * @param {string} [options.thinking]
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

    // Default model is gemini-3.8-flash, overridable with GEMINI_MODEL or options.model
    this.model = options.model || process.env.GEMINI_MODEL || 'gemini-3.8-flash';
    this.timeoutMs = options.timeoutMs || parseInt(process.env.LLM_TIMEOUT_MS, 10) || 90000;
    this.maxRetries = options.maxRetries !== undefined ? options.maxRetries : 5;
    this.initialBackoffMs = options.initialBackoffMs || 1000;

    // Thinking effort: read from options.thinking or GEMINI_THINKING env var.
    // Default to lowest supported level: 'MINIMAL'
    this.thinking = options.thinking !== undefined ? options.thinking : (process.env.GEMINI_THINKING || 'MINIMAL');

    this.ai = new GoogleGenAI({ apiKey: this.apiKey });
  }

  /**
   * Builds the config object for GoogleGenAI calls.
   * @private
   */
  _buildConfig(signal, options = {}) {
    const config = {
      abortSignal: signal,
      temperature: options.temperature !== undefined ? options.temperature : 0.2
    };

    const thinkingVal = options.thinking !== undefined ? options.thinking : this.thinking;
    if (thinkingVal && typeof thinkingVal === 'string') {
      const normalized = thinkingVal.trim().toLowerCase();
      if (normalized === 'default' || normalized === 'unspecified') {
        // Leave undefined to allow model default thinking behavior
      } else if (normalized === 'none' || normalized === '0' || normalized === 'off' || normalized === 'minimal') {
        config.thinkingConfig = { thinkingLevel: 'MINIMAL' };
      } else {
        config.thinkingConfig = { thinkingLevel: thinkingVal.toUpperCase() };
      }
    } else if (thinkingVal && typeof thinkingVal === 'object') {
      config.thinkingConfig = thinkingVal;
    }

    return config;
  }

  /**
   * Executes a single streaming API call with AbortController timeout.
   * Measures time to first token (TTFT).
   * @private
   */
  async _streamWithTimeout(prompt, attemptTimeoutMs, options = {}) {
    const controller = new AbortController();
    const attemptStartTime = Date.now();

    const timeoutPromise = new Promise((_, reject) => {
      const timer = setTimeout(() => {
        try { controller.abort(); } catch (_) {}
        const err = new Error(`Gemini LLM call timed out after ${attemptTimeoutMs}ms`);
        err.name = 'TimeoutError';
        err.status = 504;
        reject(err);
      }, attemptTimeoutMs);
      if (timer.unref) timer.unref();
    });

    const streamPromise = (async () => {
      const targetModel = options.model || this.model;
      const callConfig = this._buildConfig(controller.signal, options);

      const stream = await this.ai.models.generateContentStream({
        model: targetModel,
        contents: prompt,
        config: callConfig
      });

      let timeToFirstTokenMs = null;
      let text = '';
      let lastChunk = null;

      for await (const chunk of stream) {
        if (timeToFirstTokenMs === null && chunk.text && chunk.text.length > 0) {
          timeToFirstTokenMs = Date.now() - attemptStartTime;
        }
        if (chunk.text) {
          text += chunk.text;
          if (typeof options.onChunk === 'function') {
            options.onChunk(chunk.text);
          }
        }
        lastChunk = chunk;
      }

      return {
        text,
        timeToFirstTokenMs,
        lastChunk,
        durationMs: Date.now() - attemptStartTime
      };
    })();

    return await Promise.race([streamPromise, timeoutPromise]);
  }

  /**
   * Generates grounded content with streaming, retry cap (20s), and audit logging.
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

    const requestStartTime = Date.now();
    const promptVersion = options.promptVersion || '1.0';
    const targetModel = options.model || this.model;
    const runId = options.runId || null;
    const purpose = options.purpose || 'live';
    const maxRetries = options.maxRetries !== undefined ? options.maxRetries : this.maxRetries;
    const initialBackoff = options.initialBackoffMs || this.initialBackoffMs;
    const configuredTimeout = options.timeoutMs || this.timeoutMs;

    let attempt = 0;
    let firstAttemptLatencyMs = null;

    while (true) {
      attempt++;
      const attemptStartTime = Date.now();
      const elapsedSinceStart = attemptStartTime - requestStartTime;

      // Ensure single attempt timeout does not hang past the 20s retry cap if retrying
      const remainingCapMs = Math.max(1000, MAX_TOTAL_RETRY_TIME_MS - elapsedSinceStart);
      const attemptTimeoutMs = attempt === 1
        ? configuredTimeout
        : Math.min(configuredTimeout, remainingCapMs);

      try {
        const streamResult = await this._streamWithTimeout(prompt, attemptTimeoutMs, options);
        const attemptLatencyMs = Date.now() - attemptStartTime;
        if (attempt === 1) {
          firstAttemptLatencyMs = attemptLatencyMs;
        }

        const totalMs = Date.now() - requestStartTime;
        const text = (streamResult && streamResult.text) ? streamResult.text.trim() : '';
        const lastChunk = streamResult.lastChunk;

        const inputTokens = lastChunk?.usageMetadata?.promptTokenCount || 0;
        const outputTokens = lastChunk?.usageMetadata?.candidatesTokenCount || 0;
        const thinkingTokens = lastChunk?.usageMetadata?.thoughtsTokenCount !== undefined
          ? lastChunk.usageMetadata.thoughtsTokenCount
          : null;
        const timeToFirstTokenMs = streamResult.timeToFirstTokenMs;

        logLLMCall({
          timestamp: new Date().toISOString(),
          mode: 'live',
          purpose,
          runId,
          provider: 'gemini',
          model: targetModel,
          promptVersion,
          attempts: attempt,
          timeToFirstTokenMs,
          totalMs,
          thinkingTokens,
          inputTokens,
          outputTokens,
          status: 'success'
        });

        return {
          text,
          inputTokens,
          outputTokens,
          thinkingTokens,
          latencyMs: totalMs,
          totalMs,
          firstAttemptLatencyMs: firstAttemptLatencyMs !== null ? firstAttemptLatencyMs : totalMs,
          timeToFirstTokenMs,
          attempts: attempt,
          model: targetModel,
          provider: 'gemini'
        };
      } catch (err) {
        const attemptLatencyMs = Date.now() - attemptStartTime;
        if (attempt === 1) {
          firstAttemptLatencyMs = attemptLatencyMs;
        }

        const isRetryable = isRetryableError(err);
        const totalElapsedSoFar = Date.now() - requestStartTime;

        // Check if retry is permitted
        if (attempt <= maxRetries && isRetryable) {
          const backoff = initialBackoff * Math.pow(2, attempt - 1) + Math.random() * 200;

          // Requirement 3: Cap total retry time at 20 seconds per request, and log when cap hit
          if (totalElapsedSoFar >= MAX_TOTAL_RETRY_TIME_MS || (totalElapsedSoFar + backoff) >= MAX_TOTAL_RETRY_TIME_MS) {
            console.warn(
              `[GeminiProvider] Total retry time cap (${MAX_TOTAL_RETRY_TIME_MS}ms) reached after ${totalElapsedSoFar}ms across ${attempt} attempt(s). Last error: ${err.message}`
            );

            logLLMCall({
              timestamp: new Date().toISOString(),
              mode: 'live',
              purpose,
              runId,
              provider: 'gemini',
              model: targetModel,
              promptVersion,
              attempts: attempt,
              timeToFirstTokenMs: null,
              totalMs: totalElapsedSoFar,
              thinkingTokens: null,
              inputTokens: 0,
              outputTokens: 0,
              status: 'retry_cap_hit'
            });

            const capError = new Error(
              `Total retry time cap of ${MAX_TOTAL_RETRY_TIME_MS}ms exceeded after ${totalElapsedSoFar}ms (${attempt} attempts). Last error: ${err.message}`
            );
            capError.status = err.status || 504;
            capError.code = 'RETRY_CAP_HIT';
            capError.attempts = attempt;
            capError.firstAttemptLatencyMs = firstAttemptLatencyMs;
            capError.totalElapsedMs = totalElapsedSoFar;
            throw capError;
          }

          console.warn(
            `[GeminiProvider] Encountered retryable error (attempt ${attempt}/${maxRetries}): ${err.message}. Retrying in ${Math.round(backoff)}ms (elapsed: ${totalElapsedSoFar}ms)...`
          );
          await new Promise(res => setTimeout(res, backoff));
          continue;
        }

        // Non-retryable error or retries exhausted
        const totalMs = Date.now() - requestStartTime;
        const status = isRetryable ? 'error_retries_exhausted' : 'error';

        logLLMCall({
          timestamp: new Date().toISOString(),
          mode: 'live',
          purpose,
          runId,
          provider: 'gemini',
          model: targetModel,
          promptVersion,
          attempts: attempt,
          timeToFirstTokenMs: null,
          totalMs,
          thinkingTokens: null,
          inputTokens: 0,
          outputTokens: 0,
          status
        });

        err.attempts = attempt;
        err.firstAttemptLatencyMs = firstAttemptLatencyMs;
        err.totalElapsedMs = totalMs;
        throw err;
      }
    }
  }
}

module.exports = { GeminiProvider, isRetryableError, MAX_TOTAL_RETRY_TIME_MS };
