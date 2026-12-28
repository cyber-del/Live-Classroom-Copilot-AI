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
    // 1. Create a session
    const sessionRes = await httpRequest(port, 'POST', '/api/sessions', { topic: 'WebSocket Test' });
    assert.strictEqual(sessionRes.status, 201);
    const { sessionId } = sessionRes.body.session;

    // 2. Connect real WebSocket client and wait for ingested caption
    const received = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/captions?sessionId=${encodeURIComponent(sessionId)}&token=test-student`);
      ws.on('error', reject);
      ws.on('open', async () => {
        try {
          const ingestRes = await httpRequest(port, 'POST', `/api/sessions/${sessionId}/ingest`, {
            text: 'Real WebSocket caption test.',
            language: 'en',
            confidence: 0.99
          });
          assert.strictEqual(ingestRes.status, 201);
        } catch (err) {
          ws.close();
          reject(err);
        }
      });
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'caption' && msg.segment && msg.segment.text === 'Real WebSocket caption test.') {
          ws.close();
          resolve(msg.segment);
        }
      });
    });

    assert.strictEqual(received.text, 'Real WebSocket caption test.');
    console.log('[PASS] Real WebSocket client received ingested caption:', received.id);

    // 3. Unknown session must be closed with code 4004
    const closeCode = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/captions?sessionId=nonexistent_session&token=test-student`);
      ws.on('error', reject);
      ws.on('close', (code) => resolve(code));
    });

    assert.strictEqual(closeCode, 4004);
    console.log('[PASS] Unknown session closed with WebSocket code 4004.');
  } finally {
    server.close();
  }
}

run().catch((err) => {
  console.error('[FAIL] WebSocket test failed:', err);
  process.exit(1);
});
