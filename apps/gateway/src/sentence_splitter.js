/**
 * Centralized Sentence Splitter
 * Author: Arya Revuru (@arya)
 * 
 * Accurately splits natural language explanations into discrete sentences.
 * Handles:
 *   - Decimals: $2.50, 3.14, 0.05, 99.9%
 *   - Common abbreviations: e.g., i.e., vs., etc., Dr., Prof., al., fig., eq., approx., min., sec.
 *   - Numbers and initials: v1.0, A., B.
 *   - Multiple punctuation marks: ..., ?!, .", .)
 *   - Trailing bracket citations: [seg_1]. or [seg_1, seg_2].
 */

const COMMON_ABBREVIATIONS = [
  'e.g',
  'i.e',
  'vs',
  'etc',
  'dr',
  'prof',
  'mr',
  'mrs',
  'ms',
  'al',
  'fig',
  'eq',
  'approx',
  'min',
  'sec',
  'no',
  'dept',
  'univ'
];

// Regex matching common abbreviations followed by a period
const ABBREV_REGEX = new RegExp(
  `\\b(${COMMON_ABBREVIATIONS.join('|')})\\.`,
  'gi'
);

const DECIMAL_PLACEHOLDER = '__DECIMAL_DOT__';
const ABBREV_PLACEHOLDER = '__ABBREV_DOT__';

/**
 * Splits explanation text into clean, trimmed sentences.
 * @param {string} text
 * @returns {string[]}
 */
function splitSentences(text) {
  if (!text || typeof text !== 'string') return [];
  const trimmed = text.trim();
  if (!trimmed) return [];

  // 1. Protect decimal points between digits (e.g. 3.14, $2.50, 0.05)
  let protectedText = trimmed.replace(/(\d)\.(\d)/g, `$1${DECIMAL_PLACEHOLDER}$2`);

  // 2. Protect multi-dot abbreviations like e.g. and i.e.
  protectedText = protectedText
    .replace(/\be\.g\./gi, `e${ABBREV_PLACEHOLDER}g${ABBREV_PLACEHOLDER}`)
    .replace(/\bi\.e\./gi, `i${ABBREV_PLACEHOLDER}e${ABBREV_PLACEHOLDER}`);

  // 3. Protect standard abbreviations (e.g. vs., etc., Dr.)
  protectedText = protectedText.replace(ABBREV_REGEX, (match, prefix) => {
    return `${prefix}${ABBREV_PLACEHOLDER}`;
  });

  // 4. Protect single uppercase initial followed by period (e.g. "A. Smith", "Order m.")
  protectedText = protectedText.replace(/\b([A-Z])\.(?=\s+[A-Z0-9])/g, `$1${ABBREV_PLACEHOLDER}`);

  // 5. Split sentences on terminal punctuation (. ! ?)
  // Followed by whitespace or newline or end of string, taking into account quotes/brackets
  const rawSentences = protectedText
    .split(/(?<=[.!?]["')\]]?)(?:\s+|\n+)/)
    .map(s => s.trim())
    .filter(s => s.length > 0);

  // 6. Restore protected dots
  return rawSentences.map(sent => {
    return sent
      .replace(new RegExp(DECIMAL_PLACEHOLDER, 'g'), '.')
      .replace(new RegExp(ABBREV_PLACEHOLDER, 'g'), '.');
  });
}

module.exports = {
  splitSentences,
  COMMON_ABBREVIATIONS
};
