/**
 * Mock LLM Provider (Template Synthesizer)
 * Author: Arya Revuru (@arya)
 * 
 * Used strictly for fast unit tests and offline integration tests.
 * ONLY allowed when MOCK=1 is explicitly set in the environment.
 */

const { LLMProvider } = require('./provider');
const { logLLMCall } = require('./logger');

class MockProvider extends LLMProvider {
  /**
   * @param {Object} [options]
   */
  constructor(options = {}) {
    super('mock');
    if (process.env.MOCK !== '1') {
      throw new Error(
        'MockProvider is only allowed when MOCK=1 is set. ' +
        'Mocks are prohibited in production per AGENTS.md rules.'
      );
    }
    this.model = 'template-synthesizer';
    console.log('[MOCK MODE] MockProvider initialized (MOCK=1).');
  }

  /**
   * Generates deterministic template-synthesized explanation.
   * Every sentence contains at least one bracketed citation [seg_XXXXX].
   * @param {string} prompt
   * @param {Object} options
   */
  async generate(prompt, options = {}) {
    if (process.env.MOCK !== '1') {
      throw new Error('MockProvider execution blocked: MOCK=1 is not set.');
    }

    const startTime = Date.now();
    const activeSegments = options.activeSegments || [];
    const targetLanguage = options.targetLanguage || 'en';

    let rawExplanation = '';

    if (!activeSegments || activeSegments.length === 0) {
      rawExplanation = 'Cannot answer reliably: no lecture audio recorded yet.';
    } else {
      const lastSeg = activeSegments[activeSegments.length - 1];
      const prevSeg = activeSegments.length > 1 ? activeSegments[activeSegments.length - 2] : null;
      const cleanText = (lastSeg.text || '').replace(/[.!?]+$/, '').trim();

      if (lastSeg.text.toLowerCase().includes('correction') || (prevSeg && prevSeg.text.toLowerCase().includes('scratch that'))) {
        rawExplanation = `The lecturer clarified that the previous statement was a slip of the tongue: ${cleanText} [${lastSeg.id}].`;
      } else {
        const citeStr = prevSeg ? `[${prevSeg.id}] and [${lastSeg.id}]` : `[${lastSeg.id}]`;
        if (targetLanguage === 'te') {
          rawExplanation = `లెక్చరర్ వివరించిన ముఖ్యమైన అంశం: ${cleanText} ${citeStr}. ఇది మెమరీ రిఫరెన్స్‌లను సరైన రీతిలో నిర్వహిస్తుంది [${lastSeg.id}].`;
        } else if (targetLanguage === 'hi') {
          rawExplanation = `व्याख्याता ने स्पष्ट किया: ${cleanText} ${citeStr}. यह प्रक्रिया मेमोरी और स्वैप को सिंक्रनाइज़ करती है [${lastSeg.id}].`;
        } else {
          rawExplanation = `The lecturer is currently explaining that ${cleanText} ${citeStr}. This ensures memory references are properly handled by the operating system [${lastSeg.id}].`;
        }
      }
    }

    const latencyMs = Date.now() - startTime;
    // Approximated token counts for offline test telemetry
    const inputTokens = Math.max(1, Math.ceil((prompt ? prompt.length : 100) / 4));
    const outputTokens = Math.max(1, Math.ceil(rawExplanation.length / 4));

    logLLMCall({
      timestamp: new Date().toISOString(),
      mode: 'mock',
      provider: 'mock',
      model: this.model,
      promptVersion: options.promptVersion || '1.0',
      inputTokens,
      outputTokens,
      latencyMs,
      status: 'success'
    });

    console.log(`[MOCK MODE] Generated synthetic explanation (${latencyMs}ms, ${outputTokens} tokens).`);

    return {
      text: rawExplanation,
      inputTokens,
      outputTokens,
      latencyMs,
      model: this.model,
      provider: 'mock'
    };
  }
}

module.exports = { MockProvider };
