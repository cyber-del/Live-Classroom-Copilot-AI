import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';

import { TranscriptStore, AppendSegmentInput } from './transcript_store';
import { SessionMetadata, ServerWsMessage, TranscriptSegment, TranslationsMap, TranslationStatus } from './types';

interface HeatmapData {
  sessionId: string;
  participantCount: number;
  kThreshold: number;
  isDisplayable: boolean;
  buckets: Array<{ bucketStartMs: number; count: number; uniqueStudents: number }>;
}

interface ConfusionAggregatorLike {
  registerParticipant(sessionId: string, token: string): void;
  removeParticipant(sessionId: string, token: string): void;
  recordTap(sessionId: string, token: string): { isDisplayable: boolean };
  getHeatmap(sessionId: string): HeatmapData;
}

interface BurstCacheLike {
  getOrCompute(
    sessionId: string,
    segmentId: string,
    lang: string,
    computeFn: () => Promise<Record<string, unknown>>
  ): Promise<Record<string, unknown> & { isCached?: boolean }>;
  getStats?(): { hitRatio?: number };
}

interface ExplainerEngineLike {
  providerType: string;
  generateExplanation(
    sessionId: string,
    activeSegments: TranscriptSegment[],
    targetLanguage: string
  ): Promise<Record<string, unknown>>;
  translateSegment(
    sessionId: string,
    segment: TranscriptSegment
  ): Promise<{ translations: TranslationsMap; translationStatus: TranslationStatus }>;
  getSessionSpend?(sessionId: string): number;
}

interface MetricsCollectorLike {
  recordRequest?(latencyMs: number): void;
  recordCacheHit?(): void;
  recordCacheMiss?(): void;
  getSnapshot(extra: Record<string, unknown>): Record<string, unknown>;
  toPrometheusFormat(extra: Record<string, unknown>): string;
}

interface RateLimiterLike {
  isAllowed(key: string): { allowed: boolean; retryAfterSec: number };
}

const { ConfusionAggregator } = require('../src/confusion_aggregator') as {
  ConfusionAggregator: new (bucketMs: number, k: number) => ConfusionAggregatorLike;
};
const { BurstCache } = require('../src/burst_cache') as {
  BurstCache: new (ttlMs: number) => BurstCacheLike;
};
const { ExplainerEngine } = require('../src/explainer_engine') as {
  ExplainerEngine: new () => ExplainerEngineLike;
};
const { MetricsCollector } = require('../src/metrics') as {
  MetricsCollector: new () => MetricsCollectorLike;
};
const { RateLimiter } = require('../src/rate_limiter') as {
  RateLimiter: new (maxTokens: number, windowSec: number) => RateLimiterLike;
};

const PORT = process.env.PORT || process.argv[2] || 4000;
const PUBLIC_DIR = path.resolve(__dirname, '../../web/public');
const serverStartId = crypto.randomUUID();

export const transcriptStore = new TranscriptStore();
export const confusionAggregator = new ConfusionAggregator(15000, 5);
export const burstCache = new BurstCache(15000);
export const explainerEngine = new ExplainerEngine();
const metricsCollector = new MetricsCollector();
const rateLimiter = new RateLimiter(4, 60);

const captionWsClients = new Map<string, Set<WebSocket>>();
const telemetryClients = new Map<string, Set<http.ServerResponse>>();
const activeSessions = new Map<string, SessionMetadata>();
const roomCodes = new Map<string, string>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

function broadcastSSE(
  clientsMap: Map<string, Set<http.ServerResponse>>,
  sessionId: string,
  eventName: string,
  data: unknown
): void {
  const clients = clientsMap.get(sessionId);
  if (!clients || clients.size === 0) return;

  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) {
    try {
      res.write(payload);
    } catch {
      clients.delete(res);
    }
  }
}

function broadcastCaptionWS(sessionId: string, message: ServerWsMessage): void {
  const clients = captionWsClients.get(sessionId);
  if (!clients || clients.size === 0) return;

  const payload = JSON.stringify(message);
  for (const ws of clients) {
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(payload);
      } catch {
        clients.delete(ws);
      }
    } else {
      clients.delete(ws);
    }
  }
}

function sendJson(res: http.ServerResponse, statusCode: number, data: unknown): void {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(JSON.stringify(data));
}

function parseJsonBody<T>(req: http.IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk: Buffer) => {
      body += chunk.toString();
      if (body.length > 1e6) {
        req.destroy();
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve((body ? JSON.parse(body) : {}) as T);
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

export const server = http.createServer(async (req, res) => {
  const method = req.method || 'GET';
  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  try {
    if (method === 'GET' && pathname === '/api/health') {
      sendJson(res, 200, {
        status: 'ok',
        service: 'klarity-gateway',
        provider: explainerEngine.providerType,
        activeSessions: activeSessions.size,
        uptimeSec: Math.floor(process.uptime()),
        timestamp: Date.now()
      });
      return;
    }

    if (method === 'GET' && pathname === '/api/metrics') {
      const accept = req.headers.accept || '';
      const totalSegments = Array.from(activeSessions.keys()).reduce(
        (sum, id) => sum + transcriptStore.getAllSegments(id).length,
        0
      );
      const extra = { totalSessions: activeSessions.size, totalSegments };
      if (accept.includes('text/plain') || parsedUrl.searchParams.get('format') === 'prometheus') {
        res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4', 'Access-Control-Allow-Origin': '*' });
        res.end(metricsCollector.toPrometheusFormat(extra));
        return;
      }
      sendJson(res, 200, metricsCollector.getSnapshot(extra));
      return;
    }

    if (method === 'POST' && pathname === '/api/demo/seed') {
      const sessionId = 'sess_demo_os101';
      const roomCode = 'DEMO01';
      const sessionMeta: SessionMetadata = {
        sessionId,
        roomCode,
        title: 'Operating Systems: Semaphores & Deadlocks (Demo)',
        lecturerId: 'prof_demo',
        primaryLanguage: 'en',
        createdAt: Date.now(),
        isActive: true
      };

      activeSessions.set(sessionId, sessionMeta);
      roomCodes.set(roomCode, sessionId);
      transcriptStore.clearSession(sessionId);
      transcriptStore.initSession(sessionId);

      const demoLines = [
        'Today we are going to examine counting semaphores and how they prevent race conditions.',
        'When a thread calls wait on a semaphore, the integer value is decremented atomically.',
        'If the value drops below zero, the thread is placed into a blocked waiting queue by the kernel.',
        'Once another thread finishes its critical section, it calls signal to increment the semaphore.',
        'This wakes up one sleeping thread from the waiting queue without busy waiting.',
        'Remember that incorrect ordering of wait and signal across two resources can cause a circular deadlock.'
      ];

      for (const line of demoLines) {
        transcriptStore.appendSegment(sessionId, { text: line, language: 'en', confidence: 0.98 });
      }

      sendJson(res, 201, { success: true, session: sessionMeta, segmentCount: demoLines.length });
      return;
    }

    if (method === 'POST' && pathname === '/api/sessions') {
      const body = await parseJsonBody<{ title?: string; lecturerId?: string; primaryLanguage?: string }>(req);
      const sessionId = 'sess_' + crypto.randomBytes(6).toString('hex');
      let roomCode = generateRoomCode();
      while (roomCodes.has(roomCode)) {
        roomCode = generateRoomCode();
      }

      const sessionMeta: SessionMetadata = {
        sessionId,
        roomCode,
        title: body.title || 'STEM Lecture',
        lecturerId: body.lecturerId || 'prof_default',
        primaryLanguage: body.primaryLanguage || 'en',
        createdAt: Date.now(),
        isActive: true
      };

      activeSessions.set(sessionId, sessionMeta);
      roomCodes.set(roomCode, sessionId);
      transcriptStore.initSession(sessionId);

      sendJson(res, 201, { success: true, session: sessionMeta });
      return;
    }

    if (method === 'GET' && pathname.match(/^\/api\/rooms\/([A-Za-z0-9]+)$/)) {
      const roomCode = pathname.split('/').pop()!.toUpperCase();
      const sessionId = roomCodes.get(roomCode);
      if (!sessionId || !activeSessions.has(sessionId)) {
        sendJson(res, 404, { error: 'Room not found or inactive' });
        return;
      }
      sendJson(res, 200, { success: true, session: activeSessions.get(sessionId) });
      return;
    }

    const ingestMatch = pathname.match(/^\/api\/sessions\/([^\/]+)\/ingest$/);
    if (method === 'POST' && ingestMatch) {
      const sessionId = ingestMatch[1];
      if (!activeSessions.has(sessionId)) {
        sendJson(res, 404, { error: 'Session not found' });
        return;
      }

      const body = await parseJsonBody<AppendSegmentInput>(req);
      if (!body.text || body.text.trim().length === 0) {
        sendJson(res, 400, { error: 'Text cannot be empty' });
        return;
      }

      const segment = transcriptStore.appendSegment(sessionId, body);
      broadcastCaptionWS(sessionId, { type: 'caption', segment });

      explainerEngine
        .translateSegment(sessionId, segment)
        .then(({ translations, translationStatus }) => {
          transcriptStore.updateSegmentTranslations(sessionId, segment.id, translations, translationStatus);
          broadcastCaptionWS(sessionId, {
            type: 'caption_update',
            segmentId: segment.id,
            seq: segment.seq,
            translations,
            translationStatus
          });
        })
        .catch(() => {
          // Non-fatal
        });

      sendJson(res, 201, { success: true, segment });
      return;
    }

    const lostMatch = pathname.match(/^\/api\/sessions\/([^\/]+)\/(?:lost|tap|explain)$/);
    if (method === 'POST' && lostMatch) {
      const sessionId = lostMatch[1];
      if (!activeSessions.has(sessionId)) {
        sendJson(res, 404, { error: 'Session not found' });
        return;
      }

      const body = await parseJsonBody<{ studentToken?: string; targetLanguage?: string }>(req);
      const studentToken = body.studentToken || crypto.randomUUID();
      const targetLanguage = body.targetLanguage || 'en';

      const rateCheck = rateLimiter.isAllowed(`${sessionId}:${studentToken}`);
      if (!rateCheck.allowed) {
        res.writeHead(429, {
          'Content-Type': 'application/json',
          'Retry-After': String(rateCheck.retryAfterSec),
          'Access-Control-Allow-Origin': '*'
        });
        res.end(
          JSON.stringify({
            error: 'Rate limit exceeded. Please wait before asking again.',
            retryAfterSec: rateCheck.retryAfterSec
          })
        );
        return;
      }

      confusionAggregator.registerParticipant(sessionId, studentToken);
      confusionAggregator.recordTap(sessionId, studentToken);

      const heatmap = confusionAggregator.getHeatmap(sessionId);
      broadcastSSE(telemetryClients, sessionId, 'heatmap_update', heatmap);

      const activeWindow = transcriptStore.getSlidingWindow(sessionId, 180000, 6);
      const latestSegment = activeWindow.length > 0 ? activeWindow[activeWindow.length - 1] : null;
      const cacheSegmentId = latestSegment ? latestSegment.id : 'empty_session';

      const startMs = Date.now();
      const explanation = await burstCache.getOrCompute(sessionId, cacheSegmentId, targetLanguage, async () => {
        return explainerEngine.generateExplanation(sessionId, activeWindow, targetLanguage);
      });
      const latencyMs = Date.now() - startMs;

      if (metricsCollector.recordRequest) {
        metricsCollector.recordRequest(latencyMs);
      }
      if (explanation.isCached && metricsCollector.recordCacheHit) {
        metricsCollector.recordCacheHit();
      } else if (!explanation.isCached && metricsCollector.recordCacheMiss) {
        metricsCollector.recordCacheMiss();
      }

      sendJson(res, 200, {
        success: true,
        explanation,
        telemetry: {
          bucketCounted: true,
          kAnonymitySatisfied: heatmap.isDisplayable
        }
      });
      return;
    }

    const heatmapMatch = pathname.match(/^\/api\/sessions\/([^\/]+)\/heatmap$/);
    if (method === 'GET' && heatmapMatch) {
      const sessionId = heatmapMatch[1];
      if (!activeSessions.has(sessionId)) {
        sendJson(res, 404, { error: 'Session not found' });
        return;
      }
      sendJson(res, 200, { success: true, heatmap: confusionAggregator.getHeatmap(sessionId) });
      return;
    }

    const transcriptMatch = pathname.match(/^\/api\/sessions\/([^\/]+)\/transcript$/);
    if (method === 'GET' && transcriptMatch) {
      const sessionId = transcriptMatch[1];
      if (!activeSessions.has(sessionId)) {
        sendJson(res, 404, { error: 'Session not found' });
        return;
      }
      const segments = transcriptStore.getAllSegments(sessionId);
      sendJson(res, 200, { success: true, totalSegments: segments.length, segments });
      return;
    }

    const telemetryMatch = pathname.match(/^\/api\/sessions\/([^\/]+)\/telemetry$/);
    if (method === 'GET' && telemetryMatch) {
      const sessionId = telemetryMatch[1];
      if (!activeSessions.has(sessionId)) {
        sendJson(res, 404, { error: 'Session not found' });
        return;
      }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': '*'
      });
      res.write(': connected\n\n');

      if (!telemetryClients.has(sessionId)) {
        telemetryClients.set(sessionId, new Set());
      }
      telemetryClients.get(sessionId)!.add(res);

      const initialHeatmap = confusionAggregator.getHeatmap(sessionId);
      res.write(`event: heatmap_update\ndata: ${JSON.stringify(initialHeatmap)}\n\n`);

      req.on('close', () => {
        telemetryClients.get(sessionId)?.delete(res);
      });
      return;
    }

    let reqPath = pathname === '/' ? '/index.html' : pathname;
    const filePath = path.join(PUBLIC_DIR, reqPath);
    if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      sendJson(res, 404, { error: 'Not Found' });
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const mimeTypes: Record<string, string> = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json',
      '.svg': 'image/svg+xml'
    };

    const contentType = mimeTypes[ext] || 'text/plain';
    const content = fs.readFileSync(filePath);
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(content);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('Server error:', err);
    sendJson(res, 500, { error: 'Internal Server Error', message });
  }
});

const wss = new WebSocketServer({ noServer: true });

wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
  const parsedUrl = new URL(req.url || '/', 'http://localhost');
  const sessionId = parsedUrl.searchParams.get('sessionId');
  const studentToken = parsedUrl.searchParams.get('token') || crypto.randomUUID();

  if (!sessionId || !activeSessions.has(sessionId)) {
    ws.close(4004, 'Session not found');
    return;
  }

  if (!captionWsClients.has(sessionId)) {
    captionWsClients.set(sessionId, new Set());
  }
  captionWsClients.get(sessionId)!.add(ws);
  confusionAggregator.registerParticipant(sessionId, studentToken);

  const lastSeq = parseInt(parsedUrl.searchParams.get('lastSeq') || '0', 10) || 0;
  const clientServerStartId = parsedUrl.searchParams.get('serverStartId') || '';
  const serverRestarted = Boolean(clientServerStartId && clientServerStartId !== serverStartId);

  if (ws.readyState === WebSocket.OPEN) {
    const welcomeMsg: ServerWsMessage = { type: 'welcome', serverStartId, reset: serverRestarted };
    ws.send(JSON.stringify(welcomeMsg));
  }

  let backlog: TranscriptSegment[];
  if (!serverRestarted && clientServerStartId === serverStartId && lastSeq > 0) {
    backlog = transcriptStore.getSegmentsAfterSeq(sessionId, lastSeq);
  } else if (serverRestarted) {
    backlog = transcriptStore.getAllSegments(sessionId);
  } else {
    backlog = transcriptStore.getSlidingWindow(sessionId, 180000, 10);
  }

  for (const seg of backlog) {
    if (ws.readyState === WebSocket.OPEN) {
      const msg: ServerWsMessage = { type: 'caption', segment: seg };
      ws.send(JSON.stringify(msg));
    }
  }

  ws.on('close', () => {
    captionWsClients.get(sessionId)?.delete(ws);
    confusionAggregator.removeParticipant(sessionId, studentToken);
  });
});

server.on('upgrade', (req, socket, head) => {
  const parsedUrl = new URL(req.url || '/', 'http://localhost');
  if (parsedUrl.pathname === '/ws/captions') {
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  } else {
    socket.destroy();
  }
});

if (require.main === module) {
  server.listen(Number(PORT), '0.0.0.0', () => {
    console.log('================================================================');
    console.log('KLARITY GATEWAY SERVER STARTED');
    console.log(`Listening on http://localhost:${PORT}`);
    console.log(`Public client: file://${PUBLIC_DIR}`);
    console.log('================================================================');
  });
}
