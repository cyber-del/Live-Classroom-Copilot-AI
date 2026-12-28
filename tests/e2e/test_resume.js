const assert = require('assert');
const http = require('http');
const WebSocket = require('ws');
const { server } = require('../../apps/gateway/dist/server');

function httpRequest(port, method, path, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path, method, headers: { 'Content-Type': 'application/json' } }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(data || '{}') }));
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function run() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const sessionRes = await httpRequest(port, 'POST', '/api/sessions', { topic: 'Lossless Resume Test' });
    assert.strictEqual(sessionRes.status, 201);
    const { sessionId } = sessionRes.body.session;

    // 1. Connect, receive welcome + segment 1, then disconnect
    let serverStartId = '';
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/captions?sessionId=${encodeURIComponent(sessionId)}&token=resume-student`);
      ws.on('error', reject);
      ws.on('open', async () => {
        await httpRequest(port, 'POST', `/api/sessions/${sessionId}/ingest`, {
          text: 'Segment one.',
          language: 'en',
          confidence: 0.99
        });
      });
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'welcome') {
          serverStartId = msg.serverStartId;
        } else if (msg.type === 'caption' && msg.segment.seq === 1) {
          ws.close();
          resolve();
        }
      });
    });

    assert.ok(serverStartId, 'Expected serverStartId in welcome message');

    // 2. While disconnected, ingest segments 2 and 3 and let async translations finish
    await httpRequest(port, 'POST', `/api/sessions/${sessionId}/ingest`, {
      text: 'Segment two.',
      language: 'en',
      confidence: 0.99
    });
    await httpRequest(port, 'POST', `/api/sessions/${sessionId}/ingest`, {
      text: 'Segment three.',
      language: 'en',
      confidence: 0.99
    });
    await new Promise((r) => setTimeout(r, 150));

    // 3. Reconnect with lastSeq=1 and same serverStartId
    const replayed = [];
    let resumeReset = null;
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/captions?sessionId=${encodeURIComponent(sessionId)}&token=resume-student&lastSeq=1&serverStartId=${encodeURIComponent(serverStartId)}`);
      const timer = setTimeout(() => {
        ws.close();
        resolve();
      }, 300);
      ws.on('error', reject);
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'welcome') {
          resumeReset = msg.reset;
        } else if (msg.type === 'caption') {
          replayed.push(msg.segment);
          if (replayed.length === 2) {
            clearTimeout(timer);
            ws.close();
            resolve();
          }
        }
      });
    });

    assert.strictEqual(resumeReset, false);
    assert.deepStrictEqual(replayed.map((s) => s.seq), [2, 3]);
    assert.strictEqual(replayed[0].translationStatus, 'mock');
    assert.ok(replayed[0].translations.te.includes('[MOCK te]'));
    assert.strictEqual(replayed[1].translationStatus, 'mock');
    assert.ok(replayed[1].translations.hi.includes('[MOCK hi]'));
    console.log('[PASS] Lossless resume replayed seq 2 and 3 with translations (0 missing, 0 duplicates).');

    // 4. Reconnect with mismatched serverStartId -> reset: true and full replay (1, 2, 3)
    const fullReplay = [];
    let mismatchReset = null;
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/captions?sessionId=${encodeURIComponent(sessionId)}&token=resume-student&lastSeq=1&serverStartId=stale-boot-id`);
      const timer = setTimeout(() => {
        ws.close();
        resolve();
      }, 300);
      ws.on('error', reject);
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'welcome') {
          mismatchReset = msg.reset;
        } else if (msg.type === 'caption') {
          fullReplay.push(msg.segment);
          if (fullReplay.length === 3) {
            clearTimeout(timer);
            ws.close();
            resolve();
          }
        }
      });
    });

    assert.strictEqual(mismatchReset, true);
    assert.deepStrictEqual(fullReplay.map((s) => s.seq), [1, 2, 3]);
    console.log('[PASS] Mismatched serverStartId triggered reset=true and full replay (seq 1, 2, 3).');
  } finally {
    server.close();
  }
}

run().catch((err) => {
  console.error('[FAIL] Resume test failed:', err);
  process.exit(1);
});
