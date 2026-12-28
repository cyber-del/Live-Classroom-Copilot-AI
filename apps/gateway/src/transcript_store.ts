import { TranscriptSegment, TranslationsMap, TranslationStatus } from './types';

export interface AppendSegmentInput {
  startTimeMs?: number;
  endTimeMs?: number;
  text: string;
  language?: string;
  confidence?: number;
  isFinal?: boolean;
}

export class TranscriptStore {
  private sessions: Map<string, TranscriptSegment[]> = new Map();
  private counterMap: Map<string, number> = new Map();

  initSession(sessionId: string): void {
    if (!this.sessions.has(sessionId)) {
      this.sessions.set(sessionId, []);
      this.counterMap.set(sessionId, 0);
    }
  }

  appendSegment(sessionId: string, segmentData: AppendSegmentInput): TranscriptSegment {
    this.initSession(sessionId);
    const counter = (this.counterMap.get(sessionId) || 0) + 1;
    this.counterMap.set(sessionId, counter);

    const segmentId = `seg_${String(counter).padStart(5, '0')}`;
    const segment: TranscriptSegment = {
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

    const list = this.sessions.get(sessionId);
    if (list) {
      list.push(segment);
    }
    return segment;
  }

  getAllSegments(sessionId: string): TranscriptSegment[] {
    return this.sessions.get(sessionId) || [];
  }

  getSegmentsAfterSeq(sessionId: string, lastSeq: number): TranscriptSegment[] {
    return this.getAllSegments(sessionId).filter((s) => s.seq > lastSeq);
  }

  getSegmentById(sessionId: string, segmentId: string): TranscriptSegment | null {
    const list = this.getAllSegments(sessionId);
    return list.find((s) => s.id === segmentId) || null;
  }

  updateSegmentTranslations(
    sessionId: string,
    segmentId: string,
    translations: TranslationsMap,
    translationStatus: TranslationStatus
  ): TranscriptSegment | null {
    const seg = this.getSegmentById(sessionId, segmentId);
    if (!seg) return null;
    seg.translations = translations;
    seg.translationStatus = translationStatus;
    return seg;
  }

  getSlidingWindow(sessionId: string, windowDurationMs = 180000, fallbackCount = 8): TranscriptSegment[] {
    const list = this.getAllSegments(sessionId);
    if (list.length === 0) return [];

    const now = Date.now();
    const cutoff = now - windowDurationMs;
    const windowed = list.filter((s) => s.createdAt >= cutoff);

    if (windowed.length < fallbackCount) {
      return list.slice(-fallbackCount);
    }
    return windowed;
  }

  clearSession(sessionId: string): void {
    this.sessions.delete(sessionId);
    this.counterMap.delete(sessionId);
  }
}
