/**
 * Append-Only Transcript Log & Sliding Window Store
 * Author: Arya Revuru (@arya)
 * 
 * Enforces single source of truth for captions, explanations, and notes.
 */

class TranscriptStore {
  constructor() {
    // Map<sessionId, Array<TranscriptSegment>>
    this.sessions = new Map();
    // Map<sessionId, number>
    this.counterMap = new Map();
  }

  initSession(sessionId) {
    if (!this.sessions.has(sessionId)) {
      this.sessions.set(sessionId, []);
      this.counterMap.set(sessionId, 0);
    }
  }

  appendSegment(sessionId, segmentData) {
    this.initSession(sessionId);
    const counter = (this.counterMap.get(sessionId) || 0) + 1;
    this.counterMap.set(sessionId, counter);

    const segmentId = `seg_${String(counter).padStart(5, '0')}`;
    const segment = {
      id: segmentId,
      seq: counter,
      sessionId,
      startTimeMs: segmentData.startTimeMs || Date.now(),
      endTimeMs: segmentData.endTimeMs || Date.now(),
      text: segmentData.text.trim(),
      language: segmentData.language || 'en',
      confidence: typeof segmentData.confidence === 'number' ? segmentData.confidence : 1.0,
      isFinal: segmentData.isFinal !== undefined ? segmentData.isFinal : true,
      createdAt: Date.now()
    };

    this.sessions.get(sessionId).push(segment);
    return segment;
  }

  getAllSegments(sessionId) {
    return this.sessions.get(sessionId) || [];
  }

  getSegmentsAfterSeq(sessionId, lastSeq) {
    return this.getAllSegments(sessionId).filter(s => s.seq > lastSeq);
  }

  getSegmentById(sessionId, segmentId) {
    const list = this.getAllSegments(sessionId);
    return list.find(s => s.id === segmentId) || null;
  }

  updateSegmentTranslations(sessionId, segmentId, translations, translationStatus) {
    const seg = this.getSegmentById(sessionId, segmentId);
    if (!seg) return null;
    seg.translations = translations;
    seg.translationStatus = translationStatus;
    return seg;
  }

  /**
   * Retrieves a sliding window of recent segments.
   * If windowDurationMs is provided, returns segments from [now - windowDurationMs, now].
   * Fallback: returns the last N segments.
   */
  getSlidingWindow(sessionId, windowDurationMs = 180000, fallbackCount = 8) {
    const list = this.getAllSegments(sessionId);
    if (list.length === 0) return [];

    const now = Date.now();
    const cutoff = now - windowDurationMs;
    const windowed = list.filter(s => s.createdAt >= cutoff);

    // If active window has fewer than fallbackCount, take the most recent fallbackCount segments
    if (windowed.length < fallbackCount) {
      return list.slice(-fallbackCount);
    }
    return windowed;
  }

  clearSession(sessionId) {
    this.sessions.delete(sessionId);
    this.counterMap.delete(sessionId);
  }
}

module.exports = { TranscriptStore };
