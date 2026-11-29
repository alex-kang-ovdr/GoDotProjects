import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createChangeRequest } from '../server/change-request/routes.mjs';

function startTestServer(cr) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const handled = await cr.publicRoute(req, res, url);
    if (!handled) {
      res.writeHead(404);
      res.end('Not Found');
    }
  });
  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

test('Dev ChangeRequest API supports GET/PUT/PATCH JSON persistence and updates note status + replies', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'playhub-cr-api-'));
  const storePath = path.join(tmpDir, 'change-requests.json');
  const cr = createChangeRequest({ enabled: true, storePath });
  const { server, port } = await startTestServer(cr);
  const base = `http://127.0.0.1:${port}/api/dev/change-requests`;

  try {
    // Initial GET returns empty notes
    const r0 = await fetch(base);
    assert.equal(r0.status, 200);
    const d0 = await r0.json();
    assert.deepEqual(d0.notes, []);

    // PUT valid session
    const sampleNote = {
      id: 'n_test_01',
      type: 'box',
      title: '설명 제거',
      body: '설명 제거',
      category: 'layout',
      priority: 'P2',
      status: 'open',
      page: 'avatar',
      viewport: 'desktop',
      build: 'playhub-dev',
      createdAt: '2026-11-23T12:00:00.000Z',
      geometry: { x: 0.04, y: 0.05, w: 0.34, h: 0.01 },
      designSize: { width: 1134, height: 5710 },
      target: { id: 'avatar-badges', label: '아바타 배지', selector: '.avatar-viewport-badges' },
      replies: []
    };
    const r1 = await fetch(base, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ schemaVersion: 1, notes: [sampleNote] })
    });
    assert.equal(r1.status, 200);
    assert.equal(fs.existsSync(storePath), true);

    // PATCH status -> resolved + reply
    const r2 = await fetch(`${base}/n_test_01`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'resolved', reply: '아바타 뷰포트 배지 제거 완료 및 브라우저 검증 완료' })
    });
    assert.equal(r2.status, 200);
    const d2 = await r2.json();
    assert.equal(d2.note.status, 'resolved');
    assert.equal(d2.note.replies.length, 1);
    assert.ok(d2.note.replies[0].body.includes('제거 완료'));

    // GET reflects updated JSON on disk
    const r3 = await fetch(base);
    const d3 = await r3.json();
    assert.equal(d3.notes[0].status, 'resolved');
    assert.equal(d3.notes[0].replies.length, 1);
  } finally {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('ChangeRequest API is strictly disabled (404) in prod/release builds', async () => {
  const cr = createChangeRequest({ enabled: false, storePath: null });
  const { server, port } = await startTestServer(cr);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/dev/change-requests`);
    assert.equal(res.status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
