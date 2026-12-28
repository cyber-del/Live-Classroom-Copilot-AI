interface ClientTranscriptSegment {
  id: string;
  seq?: number;
  text: string;
  language?: string;
  translations?: Record<string, string | undefined>;
  translationStatus?: 'ok' | 'mock' | 'failed';
}

type ClientWsMessage =
  | { type: 'welcome'; serverStartId: string; reset: boolean }
  | { type: 'caption'; segment: ClientTranscriptSegment }
  | {
      type: 'caption_update';
      segmentId: string;
      seq?: number;
      translations: Record<string, string | undefined>;
      translationStatus: 'ok' | 'mock' | 'failed';
    };

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  readonly length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

interface WindowWithSpeech extends Window {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
  switchRole?: (role: 'student' | 'lecturer') => void;
  startLecturerSession?: () => Promise<void>;
  startMicRecognition?: () => void;
  stopMicRecognition?: () => void;
  onSpeechLangChange?: () => void;
  sendMockLectureChunk?: () => Promise<void>;
  launchDemoMode?: () => Promise<void>;
  joinRoom?: () => Promise<void>;
  rerenderAllCaptions?: () => void;
  triggerLostButton?: () => Promise<void>;
}

const win = window as WindowWithSpeech;
const studentToken = 'stu_' + Math.random().toString(36).substring(2, 10);
let currentSessionId: string | null = null;
let activeSessionId: string | null = null;
let activeRoomCode: string | null = null;
let captionWs: WebSocket | null = null;
let captionReconnectTimer: ReturnType<typeof setTimeout> | null = null;
let lastSeq = 0;
let lastServerStartId = '';
let activeCaptionSessionId = '';
const captionSegments = new Map<string, ClientTranscriptSegment>();
const seenSeqs = new Set<number>();

const SpeechRecognitionCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
let recognition: SpeechRecognitionLike | null = null;
let isRecording = false;
let fatalSpeechError = false;

const lectureScript = [
  'Now let us examine how virtual memory maps virtual addresses to physical page frames.',
  'The Memory Management Unit uses a hardware Translation Lookaside Buffer to cache recent translations.',
  'If a page is not present in physical RAM, the CPU triggers a page fault interrupt to the kernel.',
  'The operating system then selects a victim frame using an eviction policy like Least Recently Used.'
];
let scriptIdx = 0;

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

function switchRole(role: 'student' | 'lecturer'): void {
  getEl('student-view').style.display = role === 'student' ? 'block' : 'none';
  getEl('lecturer-view').style.display = role === 'lecturer' ? 'block' : 'none';
  getEl('tab-student').classList.toggle('active', role === 'student');
  getEl('tab-lecturer').classList.toggle('active', role === 'lecturer');
}

async function startLecturerSession(): Promise<void> {
  const res = await fetch('/api/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Live STEM Lecture', primaryLanguage: 'en' })
  });
  const data = (await res.json()) as {
    success?: boolean;
    session?: { sessionId: string; roomCode: string };
  };
  if (data.success && data.session) {
    activeSessionId = data.session.sessionId;
    activeRoomCode = data.session.roomCode;
    getEl('lecturer-room-code').textContent = 'Room: ' + activeRoomCode;
    getEl('mock-speech-btn').style.display = 'inline-block';
    getEl('start-mic-btn').style.display = 'inline-block';
    getEl('start-lecture-btn').textContent = 'Lecture Active (' + activeRoomCode + ')';
    getEl<HTMLInputElement>('room-code-input').value = activeRoomCode;
    initSpeechSupportCheck();
    connectTelemetryStream(activeSessionId);
  }
}

function initSpeechSupportCheck(): void {
  const startBtn = getEl<HTMLButtonElement>('start-mic-btn');
  const statusEl = getEl('mic-status');
  if (!SpeechRecognitionCtor) {
    startBtn.disabled = true;
    startBtn.style.opacity = '0.5';
    startBtn.style.cursor = 'not-allowed';
    statusEl.textContent =
      'Web Speech API is not supported in this browser. Please use Chrome or Edge for live microphone recognition.';
    statusEl.style.color = '#f85149';
  } else {
    statusEl.textContent = 'Microphone ready. Select spoken language and click Start Mic.';
    statusEl.style.color = '#8b949e';
  }
}

function createAndStartRecognition(): void {
  if (!SpeechRecognitionCtor || !activeSessionId) return;
  const lang = getEl<HTMLSelectElement>('lecturer-speech-lang').value;
  const statusEl = getEl('mic-status');
  const interimEl = getEl('interim-preview');

  const rec = new SpeechRecognitionCtor();
  recognition = rec;
  rec.lang = lang;
  rec.continuous = true;
  rec.interimResults = true;

  rec.onstart = () => {
    statusEl.textContent = `Listening (${lang})...`;
    statusEl.style.color = '#3fb950';
    interimEl.style.display = 'block';
  };

  rec.onresult = (event: SpeechRecognitionEventLike) => {
    let interimText = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      const transcript = result[0].transcript.trim();
      if (result.isFinal) {
        if (transcript && activeSessionId) {
          interimEl.textContent = '';
          void fetch(`/api/sessions/${activeSessionId}/ingest`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: transcript,
              language: lang.split('-')[0],
              confidence: typeof result[0].confidence === 'number' ? result[0].confidence : 0.9
            })
          });
        }
      } else {
        interimText += (interimText ? ' ' : '') + transcript;
      }
    }
    if (interimText) {
      interimEl.textContent = interimText;
    }
  };

  rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
    const fatalErrors = ['not-allowed', 'service-unavailable', 'service-not-allowed', 'audio-capture'];
    if (fatalErrors.includes(event.error)) {
      fatalSpeechError = true;
      isRecording = false;
      getEl('start-mic-btn').style.display = 'inline-block';
      getEl('stop-mic-btn').style.display = 'none';
      interimEl.textContent = '';
      interimEl.style.display = 'none';
      statusEl.textContent = `Microphone stopped (${event.error}). Check browser permissions or use Chrome/Edge.`;
      statusEl.style.color = '#f85149';
    }
  };

  rec.onend = () => {
    if (isRecording && !fatalSpeechError && recognition) {
      try {
        recognition.start();
      } catch {
        // Ignore InvalidStateError if already starting
      }
    }
  };

  rec.start();
}

function startMicRecognition(): void {
  if (!SpeechRecognitionCtor || !activeSessionId) return;
  fatalSpeechError = false;
  isRecording = true;
  getEl('start-mic-btn').style.display = 'none';
  getEl('stop-mic-btn').style.display = 'inline-block';
  createAndStartRecognition();
}

function stopMicRecognition(): void {
  isRecording = false;
  getEl('start-mic-btn').style.display = 'inline-block';
  getEl('stop-mic-btn').style.display = 'none';
  const interimEl = getEl('interim-preview');
  interimEl.textContent = '';
  interimEl.style.display = 'none';
  const statusEl = getEl('mic-status');
  statusEl.textContent = 'Microphone stopped.';
  statusEl.style.color = '#8b949e';
  if (recognition) {
    recognition.onend = null;
    recognition.stop();
    recognition = null;
  }
}

function onSpeechLangChange(): void {
  if (isRecording && recognition) {
    recognition.onend = null;
    recognition.stop();
    recognition = null;
    createAndStartRecognition();
  }
}

async function sendMockLectureChunk(): Promise<void> {
  if (!activeSessionId) return;
  const text = lectureScript[scriptIdx % lectureScript.length];
  scriptIdx++;

  await fetch(`/api/sessions/${activeSessionId}/ingest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, language: 'en', confidence: 0.98 })
  });
}

async function launchDemoMode(): Promise<void> {
  const res = await fetch('/api/demo/seed', { method: 'POST' });
  const data = (await res.json()) as {
    success?: boolean;
    session?: { sessionId: string; roomCode: string };
  };
  if (data.success && data.session) {
    getEl<HTMLInputElement>('room-code-input').value = data.session.roomCode;
    await joinRoom();
    connectTelemetryStream(data.session.sessionId);
  }
}

async function joinRoom(): Promise<void> {
  const code = getEl<HTMLInputElement>('room-code-input').value.trim().toUpperCase();
  if (!code) {
    alert('Please enter room code');
    return;
  }

  const res = await fetch('/api/rooms/' + code);
  const data = (await res.json()) as {
    success?: boolean;
    session?: { sessionId: string; roomCode: string };
  };
  if (data.success && data.session) {
    currentSessionId = data.session.sessionId;
    getEl('student-room-badge').textContent = 'Connected: ' + data.session.roomCode;
    getEl('student-room-badge').style.color = '#3fb950';
    getEl('student-classroom').style.display = 'block';
    connectCaptionStream(currentSessionId);
  } else {
    alert('Room not found');
  }
}

function getCaptionDisplayText(seg: ClientTranscriptSegment): string {
  const lang = getEl<HTMLSelectElement>('student-lang').value;
  if (lang === 'original') {
    return seg.text;
  }
  const srcLang = (seg.language || 'en').split('-')[0].toLowerCase();
  if (lang === srcLang) {
    return seg.text;
  }
  const translated = seg.translations?.[lang];
  if (typeof translated === 'string') {
    if (seg.translationStatus === 'mock') {
      return `${translated} [mock]`;
    }
    return translated;
  }
  if (seg.translationStatus === 'failed') {
    return `${seg.text} [translation failed - original]`;
  }
  return seg.text;
}

function renderOrUpdateCaption(seg: ClientTranscriptSegment): void {
  if (typeof seg.seq === 'number' && seg.seq > lastSeq) {
    lastSeq = seg.seq;
  }
  captionSegments.set(seg.id, seg);
  const streamDiv = getEl('caption-stream');
  let item = document.getElementById('dom-' + seg.id);
  if (!item) {
    if (typeof seg.seq === 'number') {
      if (seenSeqs.has(seg.seq)) return;
      seenSeqs.add(seg.seq);
    }
    item = document.createElement('div');
    item.className = 'caption-item';
    item.id = 'dom-' + seg.id;

    const idSpan = document.createElement('span');
    idSpan.className = 'caption-id';
    idSpan.textContent = `[${seg.id}]`;

    const textSpan = document.createElement('span');
    textSpan.className = 'caption-text';

    item.appendChild(idSpan);
    item.appendChild(textSpan);
    streamDiv.appendChild(item);
    streamDiv.scrollTop = streamDiv.scrollHeight;
  }
  const textSpan = item.querySelector('.caption-text');
  if (textSpan) {
    textSpan.textContent = getCaptionDisplayText(seg);
  }
}

function rerenderAllCaptions(): void {
  for (const seg of captionSegments.values()) {
    renderOrUpdateCaption(seg);
  }
}

function resetCaptionState(): void {
  lastSeq = 0;
  captionSegments.clear();
  seenSeqs.clear();
  getEl('caption-stream').innerHTML = '';
}

function connectCaptionStream(sessionId: string): void {
  if (captionReconnectTimer) {
    clearTimeout(captionReconnectTimer);
    captionReconnectTimer = null;
  }
  if (captionWs) {
    captionWs.onclose = null;
    captionWs.close();
  }
  if (activeCaptionSessionId !== sessionId) {
    activeCaptionSessionId = sessionId;
    lastServerStartId = '';
    resetCaptionState();
  }

  const wsProto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${wsProto}//${location.host}/ws/captions?sessionId=${encodeURIComponent(
    sessionId
  )}&token=${encodeURIComponent(studentToken)}&lastSeq=${lastSeq}&serverStartId=${encodeURIComponent(
    lastServerStartId
  )}`;
  captionWs = new WebSocket(wsUrl);

  captionWs.onmessage = (e: MessageEvent<string>) => {
    const msg = JSON.parse(e.data) as ClientWsMessage;
    if (msg.type === 'welcome') {
      if (msg.reset) {
        resetCaptionState();
      }
      lastServerStartId = msg.serverStartId || '';
    } else if (msg.type === 'caption') {
      renderOrUpdateCaption(msg.segment);
    } else if (msg.type === 'caption_update') {
      const existing = captionSegments.get(msg.segmentId);
      if (existing) {
        existing.translations = msg.translations;
        existing.translationStatus = msg.translationStatus;
        renderOrUpdateCaption(existing);
      }
    }
  };

  captionWs.onclose = (e: CloseEvent) => {
    if (e.code === 4004) return;
    if (currentSessionId === sessionId) {
      captionReconnectTimer = setTimeout(() => connectCaptionStream(sessionId), 2000);
    }
  };
}

function connectTelemetryStream(sessionId: string): void {
  const telemetrySource = new EventSource(`/api/sessions/${sessionId}/telemetry`);
  telemetrySource.addEventListener('heatmap_update', (e: MessageEvent<string>) => {
    const heatmap = JSON.parse(e.data) as {
      isDisplayable: boolean;
      participantCount: number;
      kThreshold: number;
      buckets: Array<{ count: number }>;
    };
    renderHeatmap(heatmap);
  });
}

function renderHeatmap(heatmap: {
  isDisplayable: boolean;
  participantCount: number;
  kThreshold: number;
  buckets: Array<{ count: number }>;
}): void {
  const container = getEl('heatmap-container');
  container.innerHTML = '';
  const indicator = getEl('anonymity-indicator');

  if (!heatmap.isDisplayable) {
    indicator.textContent = `Masked: ${heatmap.participantCount} / ${heatmap.kThreshold} Students Connected (k-anonymity gate)`;
    indicator.style.color = '#8b949e';
  } else {
    indicator.textContent = `Active: ${heatmap.participantCount} Students Connected (Telemetry Live)`;
    indicator.style.color = '#3fb950';
  }

  for (const bucket of heatmap.buckets) {
    const bar = document.createElement('div');
    bar.className = 'heatmap-bar';
    const height = Math.min(100, Math.max(8, bucket.count * 20));
    bar.style.height = height + '%';
    bar.title = `Confusion Taps: ${bucket.count}`;
    container.appendChild(bar);
  }
}

async function triggerLostButton(): Promise<void> {
  if (!currentSessionId) return;
  const btn = getEl<HTMLButtonElement>('lost-btn');
  const lang = getEl<HTMLSelectElement>('student-lang').value;
  btn.disabled = true;
  btn.textContent = 'Synthesizing Grounded Explanation...';

  try {
    const res = await fetch(`/api/sessions/${currentSessionId}/lost`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetLanguage: lang === 'original' ? 'en' : lang, studentToken })
    });
    const data = (await res.json()) as {
      explanation?: {
        explanation?: string;
        citedSegmentIds?: string[];
        status?: string;
        latencyMs?: number;
        isCached?: boolean;
      };
    };

    const card = getEl('explanation-card');
    const textDiv = getEl('explanation-text');
    const citeDiv = getEl('citation-tags');
    const metaSpan = getEl('explanation-meta');

    card.style.display = 'block';
    citeDiv.innerHTML = '';

    if (data.explanation) {
      textDiv.textContent = data.explanation.explanation || '';
      const cacheBadge = data.explanation.isCached ? '⚡ Burst Cached (0ms)' : `${data.explanation.latencyMs ?? 0}ms`;
      metaSpan.textContent = `Status: ${data.explanation.status ?? 'ok'} | ${cacheBadge}`;

      if (data.explanation.citedSegmentIds) {
        for (const id of data.explanation.citedSegmentIds) {
          const pill = document.createElement('span');
          pill.className = 'citation-pill';
          pill.textContent = `[${id}]`;
          pill.onclick = () => {
            const target = document.getElementById('dom-' + id);
            if (target) {
              target.scrollIntoView({ behavior: 'smooth', block: 'center' });
              target.style.background = '#1f6feb44';
              setTimeout(() => {
                target.style.background = 'transparent';
              }, 1500);
            }
          };
          citeDiv.appendChild(pill);
        }
      }
    }
  } finally {
    btn.disabled = false;
    btn.textContent = "🙋 I'm Lost — Explain This Simply";
  }
}

win.switchRole = switchRole;
win.startLecturerSession = startLecturerSession;
win.startMicRecognition = startMicRecognition;
win.stopMicRecognition = stopMicRecognition;
win.onSpeechLangChange = onSpeechLangChange;
win.sendMockLectureChunk = sendMockLectureChunk;
win.launchDemoMode = launchDemoMode;
win.joinRoom = joinRoom;
win.rerenderAllCaptions = rerenderAllCaptions;
win.triggerLostButton = triggerLostButton;
