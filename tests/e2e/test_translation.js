const assert = require('assert');
const http = require('http');
const WebSocket = require('ws');
const { server, transcriptStore } = require('../../apps/gateway/dist/server');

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
    const sessionRes = await httpRequest(port, 'POST', '/api/sessions', { topic: 'Translation Test' });
    assert.strictEqual(sessionRes.status, 201);
    const { sessionId } = sessionRes.body.session;

    const events = [];
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/captions?sessionId=${encodeURIComponent(sessionId)}&token=student-1`);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error('Timed out waiting for caption and caption_update'));
      }, 5000);

      ws.on('error', reject);
      ws.on('open', async () => {
        const ingestRes = await httpRequest(port, 'POST', `/api/sessions/${sessionId}/ingest`, {
          text: 'Operating systems manage memory.',
          language: 'en',
          confidence: 0.99
        });
        assert.strictEqual(ingestRes.status, 201);
      });

      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'welcome') return;
        events.push(msg);
        if (events.length >= 2) {
          clearTimeout(timer);
          ws.close();
          resolve();
        }
      });
    });

    assert.strictEqual(events[0].type, 'caption');
    assert.strictEqual(events[0].segment.text, 'Operating systems manage memory.');
    assert.strictEqual(events[1].type, 'caption_update');
    assert.strictEqual(events[1].segmentId, events[0].segment.id);
    assert.strictEqual(events[1].translationStatus, 'mock');
    assert.strictEqual(events[1].translations.en, 'Operating systems manage memory.');
    assert.ok(events[1].translations.te.includes('[MOCK te]'));
    assert.ok(events[1].translations.hi.includes('[MOCK hi]'));

    const stored = transcriptStore.getSegmentById(sessionId, events[0].segment.id);
    assert.strictEqual(stored.translationStatus, 'mock');
    assert.ok(stored.translations.te.includes('[MOCK te]'));

    console.log('[PASS] Original caption broadcast immediately, followed by async caption_update (mock).');
  } finally {
    server.close();
  }
}

run().catch((err) => {
  console.error('[FAIL] Translation test failed:', err);
  process.exit(1);
});
