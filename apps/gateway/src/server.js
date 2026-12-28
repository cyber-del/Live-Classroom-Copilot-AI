/**
 * Klarity Ingest & Fan-Out Gateway Server (Zero-Dependency Node.js)
 * Author: Arya Revuru (@arya)
 * 
 * Provides HTTP REST API, Server-Sent Events (SSE) caption fan-out,
 * and RFC 6455 WebSocket streaming.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const { TranscriptStore } = require('./transcript_store');
const { ConfusionAggregator } = require('./confusion_aggregator');
const { BurstCache } = require('./burst_cache');
const { ExplainerEngine } = require('./explainer_engine');
const { MetricsCollector } = require('./metrics');
const { RateLimiter } = require('./rate_limiter');

const PORT = process.env.PORT || process.argv[2] || 4000;
const PUBLIC_DIR = path.resolve(__dirname, '../../web/public');
const serverStartId = crypto.randomUUID();

// Core Singletons
const transcriptStore = new TranscriptStore();
const confusionAggregator = new ConfusionAggregator(15000, 5); // 15s bucket, k=5 anonymity
const burstCache = new BurstCache(15000); // 15s burst cache TTL
const explainerEngine = new ExplainerEngine();
const metricsCollector = new MetricsCollector();
const rateLimiter = new RateLimiter(4, 60); // max 4 taps per student per 60s window

// Active WebSocket Caption Connections: Map<sessionId, Set<WebSocket>>
const captionWsClients = new Map();
// Active SSE Telemetry Connections: Map<sessionId, Set<http.ServerResponse>>
const telemetryClients = new Map();

// Active Sessions: Map<sessionId, SessionMetadata>
const activeSessions = new Map();
// Room Code Lookup: Map<roomCode, sessionId>
const roomCodes = new Map();

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Avoid confusing chars like O/0, 1/I
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

function broadcastSSE(clientsMap, sessionId, eventName, data) {
  const clients = clientsMap.get(sessionId);
  if (!clients || clients.size === 0) return;

  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) {
    try {
      res.write(payload);
    } catch (e) {
      clients.delete(res);
    }
  }
}

function broadcastCaptionWS(sessionId, message) {
  const clients = captionWsClients.get(sessionId);
  if (!clients || clients.size === 0) return;

  const payload = JSON.stringify(message);
  for (const ws of clients) {
    if (ws.readyState === 1) { // WebSocket.OPEN
      try {
        ws.send(payload);
      } catch (e) {
        clients.delete(ws);
      }
    } else {
      clients.delete(ws);
    }
  }
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  });
  res.end(JSON.stringify(data));
}

function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 1e6) { // 1MB payload limit
        req.destroy();
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, 'http://localhost');
  const pathname = parsedUrl.pathname;
  const method = req.method;

  // CORS Preflight
  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    });
    return res.end();
  }

  const reqStartTime = Date.now();

  try {
    // ------------------------------------------------------------------------
    // REST API ENDPOINTS
    // ------------------------------------------------------------------------

    // 0. Health & Metrics
    if (method === 'GET' && pathname === '/api/health') {
      metricsCollector.recordRequest(Date.now() - reqStartTime);
      return sendJson(res, 200, { status: 'ok', uptime: process.uptime() });
    }

    if (method === 'GET' && pathname === '/api/metrics') {
      metricsCollector.recordRequest(Date.now() - reqStartTime);
      const accept = req.headers['accept'] || '';
      if (accept.includes('text/plain')) {
        res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4', 'Access-Control-Allow-Origin': '*' });
        return res.end(metricsCollector.toPrometheusFormat());
      }
      return sendJson(res, 200, metricsCollector.getSnapshot());
    }

    // Interactive Demo Seeder
    if (method === 'POST' && pathname === '/api/demo/seed') {
      metricsCollector.recordRequest(Date.now() - reqStartTime);
      const sessionId = 'sess_demo_live';
      const roomCode = 'DEMO01';

      const session = {
        sessionId,
        roomCode,
        title: 'Demo Lecture: Operating Systems & Virtual Memory',
        lecturerId: 'prof_demo',
        primaryLanguage: 'en',
        createdAt: Date.now(),
        isActive: true
      };

      activeSessions.set(sessionId, session);
      roomCodes.set(roomCode, sessionId);
      transcriptStore.initSession(sessionId);

      // Register 5 simulated students for k-anonymity
      for (let i = 1; i <= 5; i++) {
        confusionAggregator.recordTap(sessionId, `demo_student_${i}`);
      }

      // Pre-seed realistic lecture segments
      const demoLines = [
        "Welcome class. Today we will examine how virtual memory handles page faults.",
        "When a program requests a memory address not in physical RAM, the MMU raises a page fault exception.",
        "The operating system catches this hardware trap and looks for the frame in swap disk space.",
        "If RAM is completely full, the OS runs page replacement algorithms like LRU or FIFO.",
        "Once the victim page is evicted and the new page swapped in, the CPU instruction restarts.",
        "Wait, apologies! Scratch that: page fault trap is handled in kernel mode, not user mode."
      ];

      for (const line of demoLines) {
        transcriptStore.appendSegment(sessionId, { text: line, language: 'en', confidence: 0.98 });
      }

      metricsCollector.recordSession();
      return sendJson(res, 201, { success: true, session, totalSegments: demoLines.length });
    }

    // 1. Create Session (Lecturer)
    if (method === 'POST' && pathname === '/api/sessions') {
      const body = await parseJsonBody(req);
      const sessionId = `sess_${crypto.randomBytes(6).toString('hex')}`;
      const roomCode = generateRoomCode();

      const session = {
        sessionId,
        roomCode,
        title: body.title || 'STEM Lecture',
        lecturerId: body.lecturerId || 'prof_default',
        primaryLanguage: body.primaryLanguage || 'en',
        createdAt: Date.now(),
        isActive: true
      };

      activeSessions.set(sessionId, session);
      roomCodes.set(roomCode, sessionId);
      transcriptStore.initSession(sessionId);
      metricsCollector.recordSession();

      return sendJson(res, 201, { success: true, session });
    }

    // 2. Validate Room Code (Student)
    if (method === 'GET' && pathname.startsWith('/api/rooms/')) {
      const code = pathname.split('/')[3].toUpperCase();
      const sessionId = roomCodes.get(code);

      if (!sessionId || !activeSessions.has(sessionId)) {
        return sendJson(res, 404, { error: 'Invalid or expired room code' });
      }

      return sendJson(res, 200, { success: true, session: activeSessions.get(sessionId) });
    }

    // 3. Ingest Segment (Lecturer Audio/ASR Ingest)
    if (method === 'POST' && pathname.match(/^\/api\/sessions\/([^\/]+)\/ingest$/)) {
      const sessionId = pathname.split('/')[3];
      if (!activeSessions.has(sessionId)) {
        return sendJson(res, 404, { error: 'Session not found' });
      }

      const body = await parseJsonBody(req);
      if (!body.text || !body.text.trim()) {
        return sendJson(res, 400, { error: 'Segment text is required' });
      }

      const segment = transcriptStore.appendSegment(sessionId, body);

      // Broadcast new segment to all connected student caption WebSockets immediately
      broadcastCaptionWS(sessionId, { type: 'caption', segment });

      // Translate asynchronously in the background without blocking the original caption
      explainerEngine.translateSegment(sessionId, segment).then(({ translations, translationStatus }) => {
        transcriptStore.updateSegmentTranslations(sessionId, segment.id, translations, translationStatus);
        broadcastCaptionWS(sessionId, {
          type: 'caption_update',
          segmentId: segment.id,
          seq: segment.seq,
          translations,
          translationStatus
        });
      }).catch(() => {
        // Translation failure is non-fatal; original caption was already delivered
      });

      return sendJson(res, 201, { success: true, segment });
    }

    // 4. "I'm Lost" Explainer Endpoint (Student with Burst Caching & Rate Limiting)
    if (method === 'POST' && pathname.match(/^\/api\/sessions\/([^\/]+)\/explain$/)) {
      const sessionId = pathname.split('/')[3];
      if (!activeSessions.has(sessionId)) {
        return sendJson(res, 404, { error: 'Session not found' });
      }

      const body = await parseJsonBody(req);
      const targetLanguage = body.targetLanguage || 'en';
      const studentToken = body.studentToken || crypto.randomUUID();

      // Enforce per-student rate limiting (max 4 taps/min)
      const rateCheck = rateLimiter.isAllowed(studentToken);
      if (!rateCheck.allowed) {
        metricsCollector.recordRateLimit();
        res.writeHead(429, { 'Retry-After': String(rateCheck.retryAfter), 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
        return res.end(JSON.stringify({
          error: 'Rate limit exceeded: maximum 4 clarification taps per minute.',
          retryAfterSeconds: rateCheck.retryAfter
        }));
      }

      // Automatically register tap in confusion aggregator
      confusionAggregator.recordTap(sessionId, studentToken);
      metricsCollector.recordTap();
      const heatmap = confusionAggregator.getHeatmap(sessionId);
      broadcastSSE(telemetryClients, sessionId, 'heatmap_update', heatmap);

      // Get latest segment id to form burst cache key
      const activeWindow = transcriptStore.getSlidingWindow(sessionId, 180000, 6);
      const latestSegmentId = activeWindow.length > 0 ? activeWindow[activeWindow.length - 1].id : null;

      // Burst cache coalesces requests arriving within a 15-second window
      const response = await burstCache.getOrCompute(
        sessionId,
        latestSegmentId,
        targetLanguage,
        async () => {
          return await explainerEngine.generateExplanation(sessionId, activeWindow, targetLanguage);
        }
      );

      const latencyMs = Date.now() - reqStartTime;
      metricsCollector.recordExplain(response.isCached, latencyMs);

      return sendJson(res, 200, { success: true, explanation: response });
    }

    // 5. Anonymous Confusion Tap
    if (method === 'POST' && pathname.match(/^\/api\/sessions\/([^\/]+)\/tap$/)) {
      const sessionId = pathname.split('/')[3];
      if (!activeSessions.has(sessionId)) {
        return sendJson(res, 404, { error: 'Session not found' });
      }

      const body = await parseJsonBody(req);
      const studentToken = body.studentToken || crypto.randomUUID();

      const rateCheck = rateLimiter.isAllowed(studentToken);
      if (!rateCheck.allowed) {
        metricsCollector.recordRateLimit();
        res.writeHead(429, { 'Retry-After': String(rateCheck.retryAfter), 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
        return res.end(JSON.stringify({
          error: 'Rate limit exceeded: maximum 4 taps per minute.',
          retryAfterSeconds: rateCheck.retryAfter
        }));
      }

      const tapResult = confusionAggregator.recordTap(sessionId, studentToken);
      metricsCollector.recordTap();
      const heatmap = confusionAggregator.getHeatmap(sessionId);
      broadcastSSE(telemetryClients, sessionId, 'heatmap_update', heatmap);

      return sendJson(res, 200, { success: true, ...tapResult });
    }

    // 6. Get Confusion Heatmap (Lecturer)
    if (method === 'GET' && pathname.match(/^\/api\/sessions\/([^\/]+)\/heatmap$/)) {
      const sessionId = pathname.split('/')[3];
      if (!activeSessions.has(sessionId)) {
        return sendJson(res, 404, { error: 'Session not found' });
      }

      const heatmap = confusionAggregator.getHeatmap(sessionId);
      return sendJson(res, 200, { success: true, heatmap });
    }

    // 7. Get Full Transcript
    if (method === 'GET' && pathname.match(/^\/api\/sessions\/([^\/]+)\/transcript$/)) {
      const sessionId = pathname.split('/')[3];
      if (!activeSessions.has(sessionId)) {
        return sendJson(res, 404, { error: 'Session not found' });
      }

      const segments = transcriptStore.getAllSegments(sessionId);
      return sendJson(res, 200, { success: true, totalSegments: segments.length, segments });
    }

    // ------------------------------------------------------------------------
    // REAL-TIME SSE TELEMETRY ENDPOINT
    // ------------------------------------------------------------------------

    // Live Telemetry Stream for Lecturer
    if (method === 'GET' && pathname.match(/^\/api\/sessions\/([^\/]+)\/telemetry$/)) {
      const sessionId = pathname.split('/')[3];
      if (!activeSessions.has(sessionId)) {
        return sendJson(res, 404, { error: 'Session not found' });
      }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*'
      });
      res.write(': connected\n\n');

      if (!telemetryClients.has(sessionId)) {
        telemetryClients.set(sessionId, new Set());
      }
      telemetryClients.get(sessionId).add(res);

      // Send initial heatmap
      const heatmap = confusionAggregator.getHeatmap(sessionId);
      res.write(`event: heatmap_update\ndata: ${JSON.stringify(heatmap)}\n\n`);

      req.on('close', () => {
        if (telemetryClients.has(sessionId)) {
          telemetryClients.get(sessionId).delete(res);
        }
      });
      return;
    }

    // ------------------------------------------------------------------------
    // STATIC FILE SERVER (Frontend Web UI)
    // ------------------------------------------------------------------------
    let filePath = path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname);
    if (!fs.existsSync(filePath)) {
      filePath = path.join(PUBLIC_DIR, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const mimeTypes = {
      '.html': 'text/html',
      '.js': 'text/javascript',
      '.css': 'text/css',
      '.json': 'application/json',
      '.png': 'image/png',
      '.svg': 'image/svg+xml'
    };

    const contentType = mimeTypes[ext] || 'text/plain';
    const content = fs.readFileSync(filePath);
    res.writeHead(200, { 'Content-Type': contentType });
    return res.end(content);

  } catch (err) {
    console.error('Server error:', err);
    return sendJson(res, 500, { error: 'Internal Server Error', message: err.message });
  }
});

// Real WebSocket Server for Live Captions
const wss = new WebSocketServer({ noServer: true });

wss.on('connection', (ws, req) => {
  const parsedUrl = new URL(req.url, 'http://localhost');
  const sessionId = parsedUrl.searchParams.get('sessionId');
  const studentToken = parsedUrl.searchParams.get('token') || crypto.randomUUID();

  if (!sessionId || !activeSessions.has(sessionId)) {
    ws.close(4004, 'Session not found');
    return;
  }

  if (!captionWsClients.has(sessionId)) {
    captionWsClients.set(sessionId, new Set());
  }
  captionWsClients.get(sessionId).add(ws);
  confusionAggregator.registerParticipant(sessionId, studentToken);

  const lastSeq = parseInt(parsedUrl.searchParams.get('lastSeq') || '0', 10) || 0;
  const clientServerStartId = parsedUrl.searchParams.get('serverStartId') || '';
  const serverRestarted = Boolean(clientServerStartId && clientServerStartId !== serverStartId);

  if (ws.readyState === 1) {
    ws.send(JSON.stringify({ type: 'welcome', serverStartId, reset: serverRestarted }));
  }

  // Replay missed segments on resume, or recent/all segments on fresh/restarted connect
  let backlog;
  if (!serverRestarted && clientServerStartId === serverStartId && lastSeq > 0) {
    backlog = transcriptStore.getSegmentsAfterSeq(sessionId, lastSeq);
  } else if (serverRestarted) {
    backlog = transcriptStore.getAllSegments(sessionId);
  } else {
    backlog = transcriptStore.getSlidingWindow(sessionId, 180000, 10);
  }

  for (const seg of backlog) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify({ type: 'caption', segment: seg }));
    }
  }

  ws.on('close', () => {
    if (captionWsClients.has(sessionId)) {
      captionWsClients.get(sessionId).delete(ws);
    }
    confusionAggregator.removeParticipant(sessionId, studentToken);
  });
});

server.on('upgrade', (req, socket, head) => {
  const parsedUrl = new URL(req.url, 'http://localhost');
  if (parsedUrl.pathname === '/ws/captions') {
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  } else {
    socket.destroy();
  }
});

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`================================================================`);
    console.log(`KLARITY GATEWAY SERVER STARTED`);
    console.log(`Listening on http://localhost:${PORT}`);
    console.log(`Public client: file://${PUBLIC_DIR}`);
    console.log(`================================================================`);
  });
}

module.exports = { server, transcriptStore, confusionAggregator, burstCache, explainerEngine };
