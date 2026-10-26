/**
 * Grounded Citation Validator & Parser
 * Author: Arya Revuru (@arya)
 * 
 * Strict citation verification rules per AGENTS.md and requirements:
 *   1. Accepts all valid bracket formats:
 *      - [seg_1]
 *      - [seg_1] [seg_2]
 *      - [seg_1][seg_2]
 *      - [seg_1, seg_2]
 *      - [seg_1; seg_2]
 *   2. Rejects brackets that contain seg_ ids mixed with other text:
 *      - [see seg_1], [seg_1 and more], [seg_1: important] -> invalid_citation_format
 *   3. Ignores brackets with no seg_ token (e.g. math notation [0, 1], [m-1])
 *   4. Checks each segment id exists in the active window -> citation_not_in_window
 *   5. Requires at least one valid citation in every sentence -> uncited_sentence
 *   6. Dedicated failure statuses:
 *      - invalid_citation_format
 *      - citation_not_in_window
 *      - uncited_sentence
 *      - refused_by_model
 *      - refused_insufficient_audio
 */

const { splitSentences } = require('./sentence_splitter');

const BRACKET_REGEX = /\[([^\]]+)\]/g;

/**
 * Checks if a token looks like a segment identifier.
 * @param {string} token
 * @param {Set<string>} [validIds]
 * @returns {boolean}
 */
function isSegmentToken(token, validIds) {
  if (!token || typeof token !== 'string') return false;
  const clean = token.trim().toLowerCase();
  if (clean.startsWith('seg_')) return true;
  if (/^(corr|inj|oos|te)_\d+/i.test(clean)) return true;
  if (validIds && validIds.has(clean)) return true;
  return false;
}

/**
 * Parses and extracts citations from a text snippet or sentence.
 * Returns { citations: string[], hasInvalidFormat: boolean, invalidDetails: string[] }
 * @param {string} text
 * @param {Set<string>} [validIds]
 */
function parseCitations(text, validIds) {
  if (!text || typeof text !== 'string') {
    return { citations: [], hasInvalidFormat: false, invalidDetails: [] };
  }

  const citations = [];
  const invalidDetails = [];
  let hasInvalidFormat = false;

  const matches = [...text.matchAll(BRACKET_REGEX)];

  for (const match of matches) {
    const rawContent = match[1].trim();

    // Check if bracket contains any segment token
    const hasAnySegToken = /\bseg_[a-zA-Z0-9_-]+/i.test(rawContent) ||
      /\b(corr|inj|oos|te)_\d+/i.test(rawContent) ||
      (validIds && [...validIds].some(id => rawContent.toLowerCase().includes(id)));

    // Rule: Ignore brackets with no seg_ token (such as math like [0, 1])
    if (!hasAnySegToken) {
      continue;
    }

    // Bracket is an intended citation bracket. Check formatting:
    // Disallowed characters in citation brackets (colons, quotes, parens, letters mixed in)
    if (/[()":?!\/\\]/.test(rawContent)) {
      hasInvalidFormat = true;
      invalidDetails.push(`Bracket [${rawContent}] contains illegal formatting or punctuation`);
      continue;
    }

    // Split on allowed delimiters: commas, semicolons, whitespace
    const tokens = rawContent.split(/[,;\s]+/).map(t => t.trim()).filter(Boolean);

    if (tokens.length === 0) {
      hasInvalidFormat = true;
      invalidDetails.push(`Bracket [${rawContent}] has empty citation contents`);
      continue;
    }

    let bracketValid = true;
    const bracketCitations = [];

    for (const token of tokens) {
      // Each token must be a clean segment ID
      if (!/^[a-zA-Z0-9_-]+$/.test(token) || !isSegmentToken(token, validIds)) {
        // Mixed text like "see", "and", "note"
        bracketValid = false;
        hasInvalidFormat = true;
        invalidDetails.push(`Bracket [${rawContent}] contains segment ID mixed with invalid text '${token}'`);
        break;
      }
      bracketCitations.push(token.toLowerCase());
    }

    if (bracketValid) {
      citations.push(...bracketCitations);
    }
  }

  return {
    citations: [...new Set(citations)],
    hasInvalidFormat,
    invalidDetails
  };
}

/**
 * Deterministically verifies citations for an explanation against the active window.
 * @param {string} text
 * @param {Array<{id: string, text?: string}>} activeSegments
 * @returns {Object}
 */
function verifyCitations(text, activeSegments) {
  // 1. Refused insufficient audio
  if (!activeSegments || !Array.isArray(activeSegments) || activeSegments.length === 0) {
    return {
      isValid: false,
      status: 'refused_insufficient_audio',
      citedIds: [],
      invalidIds: [],
      uncitedSentences: [],
      reason: 'No active lecture audio segments available in window'
    };
  }

  // 2. Empty text
  if (!text || typeof text !== 'string' || !text.trim()) {
    return {
      isValid: false,
      status: 'uncited_sentence',
      citedIds: [],
      invalidIds: [],
      uncitedSentences: ['<empty>'],
      reason: 'Explanation text is empty'
    };
  }

  // 3. Model refusal
  if (text.includes('Cannot answer reliably')) {
    return {
      isValid: true,
      status: 'refused_by_model',
      citedIds: [],
      invalidIds: [],
      uncitedSentences: [],
      reason: 'Model abstained reliably'
    };
  }

  const validIds = new Set(activeSegments.map(s => String(s.id).toLowerCase()));

  // 4. Parse all citations across explanation
  const parseResult = parseCitations(text, validIds);

  // If any citation bracket had mixed text or invalid format, fail with invalid_citation_format
  if (parseResult.hasInvalidFormat) {
    return {
      isValid: false,
      status: 'invalid_citation_format',
      citedIds: parseResult.citations,
      invalidIds: [],
      uncitedSentences: [],
      reason: parseResult.invalidDetails.join('; ')
    };
  }

  const citedIds = parseResult.citations;

  // 5. If no citations found anywhere in the text
  if (citedIds.length === 0) {
    return {
      isValid: false,
      status: 'uncited_sentence',
      citedIds: [],
      invalidIds: [],
      uncitedSentences: [text.trim()],
      reason: 'No segment citations found in explanation'
    };
  }

  // 6. Check that all cited IDs exist in the active window
  const invalidIds = citedIds.filter(id => !validIds.has(id));
  if (invalidIds.length > 0) {
    return {
      isValid: false,
      status: 'citation_not_in_window',
      citedIds,
      invalidIds,
      uncitedSentences: [],
      reason: `Citations not present in active transcript window: [${invalidIds.join(', ')}]`
    };
  }

  // 7. Check sentence-level coverage: every sentence must have at least one valid citation
  const sentences = splitSentences(text);
  if (sentences.length === 0) {
    return {
      isValid: false,
      status: 'uncited_sentence',
      citedIds,
      invalidIds: [],
      uncitedSentences: [text.trim()],
      reason: 'No sentences identified in explanation'
    };
  }

  const uncitedSentences = [];
  for (const sentence of sentences) {
    const sentParse = parseCitations(sentence, validIds);
    const sentValidCitations = sentParse.citations.filter(id => validIds.has(id));

    if (sentValidCitations.length === 0) {
      uncitedSentences.push(sentence);
    }
  }

  if (uncitedSentences.length > 0) {
    return {
      isValid: false,
      status: 'uncited_sentence',
      citedIds,
      invalidIds: [],
      uncitedSentences,
      reason: `${uncitedSentences.length} sentence(s) lack a valid segment citation`
    };
  }

  // 8. Grounded success
  return {
    isValid: true,
    status: 'grounded',
    citedIds,
    invalidIds: [],
    uncitedSentences: [],
    reason: 'All citations verified and present in every sentence'
  };
}

module.exports = {
  verifyCitations,
  parseCitations,
  splitSentences,
  isSegmentToken
};
