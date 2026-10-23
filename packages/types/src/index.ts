/**
 * Klarity Domain Type Definitions
 * Author: Arya Revuru (@arya)
 */

export type SupportedLanguage = 'en' | 'te' | 'hi';

export interface TranscriptSegment {
  id: string; // Monotonic identifier e.g. "seg_00104"
  sessionId: string;
  startTimeMs: number;
  endTimeMs: number;
  text: string;
  language: SupportedLanguage;
  confidence: number; // 0.0 to 1.0 from ASR provider
  isFinal: boolean;
}

export interface ExplanationRequest {
  sessionId: string;
  clientTimestampMs: number;
  targetLanguage: SupportedLanguage;
  windowMinutes: number; // typically 3.0 minutes
  studentToken: string; // ephemeral client-generated UUID
}

export type ExplanationStatus = 'grounded' | 'refused_insufficient_audio' | 'refused_out_of_scope' | 'cached';

export interface ExplanationResponse {
  id: string;
  sessionId: string;
  explanation: string;
  targetLanguage: SupportedLanguage;
  citedSegmentIds: string[];
  status: ExplanationStatus;
  latencyMs: number;
  isCached: boolean;
  citationValidity: boolean; // Must be true by deterministic verification
}

export interface ConfusionEvent {
  sessionId: string;
  timestampMs: number;
  anonymousToken: string; // ephemeral hash
}

export interface ConfusionBucket {
  timestampWindowMs: number; // bucket start timestamp e.g. 15s granularity
  confusionCount: number;
  isDisplayable: boolean; // k-anonymity gate (requires >= 5 active participants)
}

export interface SessionMetadata {
  sessionId: string;
  lecturerId: string;
  roomCode: string; // 6-character alphanumeric code
  title: string;
  startTimeMs: number;
  endTimeMs?: number;
  isActive: boolean;
  primaryLanguage: SupportedLanguage;
}

export interface CitationVerificationReport {
  isValid: boolean;
  totalCitations: number;
  validCitations: string[];
  invalidCitations: string[];
  missingCitations: string[];
  reason?: string;
}
