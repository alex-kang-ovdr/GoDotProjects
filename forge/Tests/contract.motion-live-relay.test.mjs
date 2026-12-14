import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const WebSocket = require('ws');
const { attachMotionLiveRelay } = require('../Tools/motion-live-relay.cjs');

const FORGE_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '..');

function makeMessageQueue(ws) {
  const queue = [];
  const waiters = [];
  ws.on('message', (data, isBinary) => {
    const item = isBinary ? { binary: true, buf: Buffer.from(data) } : { binary: false, json: JSON.parse(data.toString('utf-8')) };
    const next = waiters.shift();
    if (next) next(item);
    else queue.push(item);
  });
  return {
    next(predicate = () => true, timeoutMs = 2000) {
      const idx = queue.findIndex(predicate);
      if (idx >= 0) return Promise.resolve(queue.splice(idx, 1)[0]);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Timed out waiting for WS message')), timeoutMs);
        const check = (item) => {
          if (predicate(item)) {
            clearTimeout(timer);
            resolve(item);
          } else {
            queue.push(item);
            waiters.push(check);
          }
        };
        waiters.push(check);
      });
    },
  };
}

function makeFakeBin2Frame(tick = 1) {
  const buf = Buffer.alloc(48);
  buf.writeUInt16LE(0x4D53, 0);
  buf.writeUInt8(2, 2);
  buf.writeUInt8(3, 3);
  buf.writeUInt32LE(0x11223344, 4);
  buf.writeUInt32LE(tick, 8);
  return buf;
}

async function createTestRelayServer(opts = {}) {
  let simNow = 100000;
  const upgradeBus = new EventEmitter();
  const originAllowed = (req) => {
    const org = req.headers.origin || '';
    return org === '' || org === 'http://127.0.0.1' || org.startsWith('http://127.0.0.1:');
  };
  const relay = attachMotionLiveRelay(upgradeBus, {
    originAllowed,
    now: () => simNow,
    pingIntervalMs: 60000,
    idleSweepMs: 60000,
    ...opts,
  });
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/api/motion-live/session') {
      const issued = relay.issueSessionToken(u.searchParams.get('room') || 'default');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, ...issued }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  server.on('upgrade', (req, socket, head) => upgradeBus.emit('upgrade', req, socket, head));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  return {
    port,
    relay,
    advanceNow(ms) { simNow += ms; },
    async close() {
      relay.close();
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
    },
  };
}

test('rejects foreign origin and missing/invalid 128-bit session token', async () => {
  const env = await createTestRelayServer();
  try {
    const badToken = new WebSocket(`ws://127.0.0.1:${env.port}/motion-live?room=proj1&token=deadbeef`, { origin: 'http://127.0.0.1' });
    const statusErr = await new Promise((resolve) => badToken.on('unexpected-response', (_req, res) => resolve(res.statusCode)));
    assert.equal(statusErr, 401);

    const tokRes = await fetch(`http://127.0.0.1:${env.port}/api/motion-live/session?room=proj1`).then((r) => r.json());
    assert.equal(tokRes.ok, true);
    assert.equal(tokRes.token.length, 32);

    const badOrigin = new WebSocket(`ws://127.0.0.1:${env.port}/motion-live?room=proj1&token=${tokRes.token}`, { origin: 'https://evil.example' });
    const originErr = await new Promise((resolve) => badOrigin.on('unexpected-response', (_req, res) => resolve(res.statusCode)));
    assert.equal(originErr, 403);
  } finally {
    await env.close();
  }
});

test('routes Binary v2 frames across room peers, enforces Per-File Lock, Unlock Request/Yield, Force-Steal & Idle Auto-Release', async () => {
  const env = await createTestRelayServer();
  try {
    const { token } = env.relay.issueSessionToken('rally-room');
    const url = `ws://127.0.0.1:${env.port}/motion-live?room=rally-room&token=${token}`;
    const a = new WebSocket(url, { origin: 'http://127.0.0.1' });
    const b = new WebSocket(url, { origin: 'http://127.0.0.1' });
    const qa = makeMessageQueue(a);
    const qb = makeMessageQueue(b);
    await Promise.all([
      new Promise((r) => a.on('open', r)),
      new Promise((r) => b.on('open', r)),
    ]);

    a.send(JSON.stringify({ type: 'hello', studio_id: 'studio_a', studio_name: 'Studio A' }));
    b.send(JSON.stringify({ type: 'hello', studio_id: 'studio_b', studio_name: 'Studio B' }));
    await qa.next((m) => !m.binary && m.json.type === 'welcome');
    await qb.next((m) => !m.binary && m.json.type === 'welcome');

    // Binary v2 pose routing
    const binFrame = makeFakeBin2Frame(77);
    a.send(binFrame, { binary: true });
    const gotBin = await qb.next((m) => m.binary);
    assert.equal(gotBin.buf.readUInt16LE(0), 0x4D53);
    assert.equal(gotBin.buf.readUInt32LE(8), 77);

    // 1. Studio A acquires lock on RallyPlayer.json; Studio B normal acquire fails
    a.send(JSON.stringify({ type: 'lock_acquire', file: 'RallyPlayer.json', owner_id: 'studio_a', owner_name: 'Studio A', idle_auto_release: true, idle_timeout_ms: 5000 }));
    const acqA = await qa.next((m) => !m.binary && m.json.type === 'lock_acquire_result');
    assert.equal(acqA.json.ok, true);
    assert.equal(acqA.json.fencing_token, 1);

    b.send(JSON.stringify({ type: 'lock_acquire', file: 'RallyPlayer.json', owner_id: 'studio_b', owner_name: 'Studio B' }));
    const acqB = await qb.next((m) => !m.binary && m.json.type === 'lock_acquire_result');
    assert.equal(acqB.json.ok, false);
    assert.equal(acqB.json.error_code, 'LOCKED_BY_OTHER');

    // 2. Studio B sends unlock request -> Studio A receives -> accepts & yields -> B acquires token=2
    b.send(JSON.stringify({ type: 'lock_request_release', file: 'RallyPlayer.json', requester_id: 'studio_b', requester_name: 'Studio B', reason: 'Update Jump blend' }));
    const reqAtA = await qa.next((m) => !m.binary && m.json.type === 'lock_request_release');
    assert.equal(reqAtA.json.requester_id, 'studio_b');

    a.send(JSON.stringify({ type: 'lock_release_response', file: 'RallyPlayer.json', request_id: reqAtA.json.request_id, owner_id: 'studio_a', requester_id: 'studio_b', accepted: true }));
    const respAtB = await qb.next((m) => !m.binary && m.json.type === 'lock_release_response');
    assert.equal(respAtB.json.accepted, true);

    b.send(JSON.stringify({ type: 'lock_acquire', file: 'RallyPlayer.json', owner_id: 'studio_b', owner_name: 'Studio B' }));
    const acqB2 = await qb.next((m) => !m.binary && m.json.type === 'lock_acquire_result' && m.json.ok);
    assert.equal(acqB2.json.fencing_token, 2);

    // 3. Studio A force-steals lock (token=3); Studio B doc_save with token=2 is rejected 409 LEASE_STOLEN
    a.send(JSON.stringify({ type: 'lock_force_steal', file: 'RallyPlayer.json', owner_id: 'studio_a', owner_name: 'Studio A', idle_auto_release: true, idle_timeout_ms: 200 }));
    const stealRes = await qa.next((m) => !m.binary && m.json.type === 'lock_acquire_result');
    assert.equal(stealRes.json.ok, true);
    assert.equal(stealRes.json.stolen, true);
    assert.equal(stealRes.json.fencing_token, 3);
    const stolenNoticeB = await qb.next((m) => !m.binary && m.json.type === 'lock_stolen');
    assert.equal(stolenNoticeB.json.stolen_from, 'studio_b');

    b.send(JSON.stringify({ type: 'doc_save', file: 'RallyPlayer.json', owner_id: 'studio_b', fencing_token: 2, client_save_id: 's_stale' }));
    const saveStale = await qb.next((m) => !m.binary && m.json.type === 'doc_save_result');
    assert.equal(saveStale.json.ok, false);
    assert.equal(saveStale.json.status, 409);
    assert.equal(saveStale.json.error_code, 'LEASE_STOLEN');

    // 4. Heartbeat does NOT reset idle timer; advancing time triggers auto-release
    a.send(JSON.stringify({ type: 'lock_heartbeat', file: 'RallyPlayer.json', owner_id: 'studio_a' }));
    env.advanceNow(250);
    const autoRel = env.relay.sweepIdleLocks();
    assert.equal(autoRel.length, 1);
    assert.equal(autoRel[0].reason, 'idle_timeout');
    const relAtB = await qb.next((m) => !m.binary && m.json.type === 'lock_auto_released');
    assert.equal(relAtB.json.reason, 'idle_timeout');

    a.close();
    b.close();
  } finally {
    await env.close();
  }
});

test('PlayForge Web Editor HTML & Motion Studio files expose split drawer and relay hooks', () => {
  const editorHtml = fs.readFileSync(path.join(FORGE_ROOT, 'OfficialGodot', 'editor.html'), 'utf-8');
  const editorBridge = fs.readFileSync(path.join(FORGE_ROOT, 'OfficialGodot', 'editor-bridge.js'), 'utf-8');
  const motionHtml = fs.readFileSync(path.join(FORGE_ROOT, 'OfficialGodot', 'motion-studio.html'), 'utf-8');
  assert.ok(editorHtml.includes('id="motion-drawer"'));
  assert.ok(editorHtml.includes('#game-overlay.motion-split'));
  assert.ok(editorHtml.includes('data-action="motion-studio"'));
  assert.ok(editorBridge.includes('toggleMotionDrawer'));
  assert.ok(editorBridge.includes('__playforgeMotionBus'));
  assert.ok(motionHtml.includes('/api/motion-live/session'));
  assert.ok(motionHtml.includes('강제 탈취'));
});
