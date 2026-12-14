'use strict';

const fs = require('fs');
const path = require('path');

const LOGS_DIR = path.resolve(__dirname, '../../../../logs');
const LLM_CALLS_LOG = path.join(LOGS_DIR, 'llm_calls.jsonl');

function parseDurationMs(headerVal) {
  if (!headerVal) return 0;
  const s = String(headerVal).trim();
  let totalMs = 0;
  const mMatch = s.match(/(\d+(?:\.\d+)?)m(?!s)/);
  const sMatch = s.match(/(\d+(?:\.\d+)?)s/);
  const msMatch = s.match(/(\d+(?:\.\d+)?)ms/);
  if (mMatch) totalMs += parseFloat(mMatch[1]) * 60000;
  if (sMatch) totalMs += parseFloat(sMatch[1]) * 1000;
  if (msMatch) totalMs += parseFloat(msMatch[1]);
  return Math.ceil(totalMs);
}

class GroqProvider {
  constructor(options = {}) {
    this.apiKey = options.apiKey || process.env.GROQ_API_KEY;
    if (!this.apiKey) {
      throw new Error('GROQ_API_KEY environment variable is required for GroqProvider');
    }
    this.model = options.model || process.env.GROQ_JUDGE_MODEL || 'openai/gpt-oss-120b';
    this.reasoningEffort = options.reasoningEffort || 'low';
    this.maxCompletionTokens = options.maxCompletionTokens || 512;
    this.endpoint = 'https://api.groq.com/openai/v1/chat/completions';
    this.lastRateLimits = null;
  }

  _logCall(record) {
    try {
      if (!fs.existsSync(LOGS_DIR)) fs.mkdirSync(LOGS_DIR, { recursive: true });
      fs.appendFileSync(LLM_CALLS_LOG, JSON.stringify(record) + '\n', 'utf8');
    } catch (_) {}
  }

  async generate(prompt, options = {}) {
    const targetModel = options.model || this.model;
    const maxRetries = options.maxRetries !== undefined ? options.maxRetries : 3;
    const startTime = Date.now();

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 60000);

      try {
        const timeoutMs = options.timeoutMs || 30000;
        const fetchPromise = fetch(this.endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.apiKey}`
          },
          body: JSON.stringify({
            model: targetModel,
            messages: [{ role: 'user', content: prompt }],
            temperature: options.temperature !== undefined ? options.temperature : 0.2,
            reasoning_effort: this.reasoningEffort,
            max_completion_tokens: this.maxCompletionTokens
          }),
          signal: controller.signal
        });
        const hardTimeoutPromise = new Promise((_, reject) => {
          const t = setTimeout(() => {
            try { controller.abort(); } catch (_) {}
            reject(new Error(`Groq request timed out after ${timeoutMs}ms`));
          }, timeoutMs);
          if (t.unref) t.unref();
        });
        const res = await Promise.race([fetchPromise, hardTimeoutPromise]);
        clearTimeout(timeout);

        const rateLimits = {
          limitRequests: res.headers.get('x-ratelimit-limit-requests'),
          remainingRequests: res.headers.get('x-ratelimit-remaining-requests'),
          resetRequests: res.headers.get('x-ratelimit-reset-requests'),
          limitTokens: res.headers.get('x-ratelimit-limit-tokens'),
          remainingTokens: res.headers.get('x-ratelimit-remaining-tokens'),
          resetTokens: res.headers.get('x-ratelimit-reset-tokens')
        };
        this.lastRateLimits = rateLimits;

        if (!res.ok) {
          const errText = await res.text();
          const isDaily = /per day|TPD|RPD|daily/i.test(errText);
          const err = new Error(`Groq API ${res.status}: ${errText}`);
          err.status = res.status;
          err.isDailyLimit = isDaily;

          if (isDaily) {
            throw err;
          }

          if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
            const retryAfter = res.headers.get('retry-after');
            const waitMs = retryAfter
              ? Math.ceil(parseFloat(retryAfter) * 1000) + 500
              : Math.min(30000, 2000 * Math.pow(2, attempt));
            console.warn(`  [Groq Retry ${attempt + 1}/${maxRetries}] HTTP ${res.status}, waiting ${waitMs}ms...`);
            await new Promise(r => setTimeout(r, waitMs));
            continue;
          }
          throw err;
        }

        const data = await res.json();
        const text = data.choices?.[0]?.message?.content || '';
        const usage = data.usage || {};
        const latencyMs = Date.now() - startTime;

        this._logCall({
          timestamp: new Date().toISOString(),
          provider: 'groq',
          model: targetModel,
          promptVersion: options.promptVersion || 'unknown',
          latencyMs,
          promptTokens: usage.prompt_tokens || 0,
          completionTokens: usage.completion_tokens || 0,
          totalTokens: usage.total_tokens || 0,
          status: 'ok'
        });

        // Auto-throttle to stay under per-minute limits
        const remReq = rateLimits.remainingRequests !== null ? parseInt(rateLimits.remainingRequests, 10) : null;
        const remTok = rateLimits.remainingTokens !== null ? parseInt(rateLimits.remainingTokens, 10) : null;
        if (remReq !== null && remReq <= 2) {
          const waitMs = Math.min(15000, Math.max(1000, parseDurationMs(rateLimits.resetRequests) + 250));
          await new Promise(r => setTimeout(r, waitMs));
        } else if (remTok !== null && remTok <= 1500) {
          const waitMs = Math.min(15000, Math.max(1000, parseDurationMs(rateLimits.resetTokens) + 250));
          await new Promise(r => setTimeout(r, waitMs));
        }

        return {
          text,
          model: targetModel,
          provider: 'groq',
          usage,
          rateLimits,
          latencyMs
        };
      } catch (err) {
        clearTimeout(timeout);
        if (err.isDailyLimit || attempt >= maxRetries) {
          this._logCall({
            timestamp: new Date().toISOString(),
            provider: 'groq',
            model: targetModel,
            promptVersion: options.promptVersion || 'unknown',
            latencyMs: Date.now() - startTime,
            status: 'error',
            error: err.message
          });
          throw err;
        }
        const waitMs = Math.min(30000, 2000 * Math.pow(2, attempt));
        console.warn(`  [Groq Retry ${attempt + 1}/${maxRetries}] ${err.message}, waiting ${waitMs}ms...`);
        await new Promise(r => setTimeout(r, waitMs));
      }
    }
  }
}

module.exports = { GroqProvider };
