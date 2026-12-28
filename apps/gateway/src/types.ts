export type LanguageCode = 'en' | 'te' | 'hi';
export type TranslationStatus = 'ok' | 'mock' | 'failed';

export type TranslationsMap = Partial<Record<LanguageCode, string>> & Record<string, string | undefined>;

export interface TranscriptSegment {
  id: string;
  seq: number;
  sessionId: string;
  startTimeMs: number;
  endTimeMs: number;
  text: string;
  language: string;
  confidence: number;
  isFinal: boolean;
  createdAt: number;
  translations?: TranslationsMap;
  translationStatus?: TranslationStatus;
}

export interface SessionMetadata {
  sessionId: string;
  roomCode: string;
  title: string;
  lecturerId: string;
  primaryLanguage: string;
  createdAt: number;
  isActive: boolean;
}

export type ServerWsMessage =
  | { type: 'welcome'; serverStartId: string; reset: boolean }
  | { type: 'caption'; segment: TranscriptSegment }
  | {
      type: 'caption_update';
      segmentId: string;
      seq: number;
      translations: TranslationsMap;
      translationStatus: TranslationStatus;
    };
