import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app.mjs';
import { createLiveGameStorage } from '../server/live-game-storage.mjs';
import { buildAuthHeaders, buildReleaseIdempotencyKey, buildZipBuffer } from '../../tools/deploy-game.mjs';
import { importGameHistory, localRequest, recordGameJob } from '../../tools/devops/deploy/game-workbench.mjs';

test('standalone game jobs report progress, redact failures and deduplicate server history', async t => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'game-history-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const jobs=new Map(), states=[], logs=[];
  const supervisor={
    store:{getJobLogPath:id=>path.join(root,id),getJob:id=>jobs.get(id),listJobs:()=>[...jobs.values()]},
    _updateJob(job,patch){ Object.assign(job,patch); jobs.set(job.jobId,job); states.push(job.status); },
    _appendLog(id,line){ logs.push(line); }
  };
  const game={id:'sample',title:'Sample',version:'1.1.0'};
  const result={releaseId:'rel_20261217_12345678',casVersion:42,files:3,sha:'a'.repeat(64)};
  await recordGameJob(supervisor,game,'stage',async()=>result);
  await assert.rejects(recordGameJob(supervisor,game,'activate',async()=>{throw Error('HTTP 403 secret-example');}));
  assert.deepEqual(states,['running','succeeded','running','failed']);
  assert.doesNotMatch(JSON.stringify([logs,...jobs.values()]),/secret-example/);
  const event={...result,createdAt:'2026-12-17T02:10:00Z',sha256:result.sha};
  const history=[{...event,action:'publish_stage'},{...event,action:'activate',casVersion:43}];
  assert.equal(importGameHistory(supervisor,game,history),1);
  assert.equal(importGameHistory(supervisor,game,history),0);
  assert.equal(jobs.size,3);
  assert.equal([...jobs.values()].some(j=>j.pipelineRunId),false);
  assert.match(fs.readFileSync(jobs.get('game-history-sample-43').logPath,'utf8'),/rel_20261217_12345678/);
});
import { uploadDevStaging } from '../../tools/deploy-game.mjs';

test('Dev staging resumes only a matching, unexpired upload and prevents overwrites', async () => {
  const id = 'test-game';
  const upload = {gameId:id, uploadId:'upl_0123456789abcdef'};
  const bundle = {zip:Buffer.from('test'), sha256:'a'.repeat(64)};
  const args = {target:'https://playhub-hub-88778617121.us-west1.run.app', id, upload, bundle};
  const meta = {...upload, expectedSha256:bundle.sha256, expiresAtMs:Date.now()+60000, maxBytes:4};
  const writes = [];
  const request = async (url, options) => {
    if (!options.method) return Response.json(meta);
    assert.equal(url.pathname, '/upload/storage/v1/b/playhub-dev-deploy-2611/o');
    assert.equal(url.searchParams.get('ifGenerationMatch'), '0');
    assert.equal(url.searchParams.get('name'), 'live-games/staging/test-game/upl_0123456789abcdef.zip');
    writes.push(options.body);
    return Response.json({});
  };
  const run = (patch = {}) => uploadDevStaging({...args,...patch}, request, async () => 'test');
  await run();
  await assert.rejects(run({target:'https://example.org'}), /Invalid Dev/);
  for (const patch of [{maxBytes:3}, {expectedSha256:'bad'}, {expiresAtMs:0}]) {
    const saved = {...meta};
    Object.assign(meta,patch);
    await assert.rejects(run(), /session mismatch/);
    Object.assign(meta,saved);
  }
  assert.deepEqual(writes,[bundle.zip]);
});

test('game workbench accepts only same-origin loopback JSON without forwarding', () => {
  const host = '127.0.0.1:18360';
  const headers = { host, origin: 'http://' + host, 'content-type': 'application/json' };
  const allowed = (patch, remoteAddress = '127.0.0.1') =>
    localRequest({ headers: { ...headers, ...patch }, socket: { remoteAddress } }, 18360);
  assert.equal(allowed({}), true);
  for (const patch of [{origin: 'https://example.org'}, {host: 'other'}, {'cf-ray': 'abc'},
    {'x-forwarded-for': '127.0.0.1'}, {'content-type': 'text/plain'}, {origin: undefined}]) {
    assert.equal(allowed(patch), false);
  }
  assert.equal(allowed({}, '192.0.2.1'), false);
});

const hubRoot = fileURLToPath(new URL('..', import.meta.url));
const platformRoot = path.resolve(hubRoot, '..');
const SECRET = 'a'.repeat(48);

function makeSampleManifest(id, overrides = {}) {
  return {
    schemaVersion: 1,
    id,
    slug: id,
    deployMode: 'singleplay',
    title: { ko: `라이브 테스트 ${id}`, en: `Live Test ${id}` },
    summary: { ko: '단독 배포 테스트 게임', en: 'Game-only live deploy test' },
    instructions: { ko: '방향키로 플레이하세요.', en: 'Play with arrow keys.' },
    entry: 'index.html',
    version: '1.0.0',
    publishedOn: '2026-12-07',
    updatedOn: '2026-12-07',
    tags: ['arcade', 'singleplayer'],
    controls: ['keyboard', 'touch'],
    viewport: { width: 1280, height: 720, orientation: 'landscape', resize: 'responsive' },
    capabilities: { webgl: false, wasm: false, workers: false, fullscreen: true, pointerLock: false, externalNetwork: [] },
    save: { enabled: true, schemaVersion: 1, maxSlots: 1 },
    media: { cover: 'assets/cover.png', screenshots: [] },
    ...overrides
  };
}

function makeGameZip(id, { html = '<!doctype html><html><head><script src="/shared/sdk.js"></script></head><body>OK</body></html>', manifestOverrides = {} } = {}) {
  const manifest = makeSampleManifest(id, manifestOverrides);
  const pngStub = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  const zip = buildZipBuffer([
    { name: 'game.manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2)) },
    { name: 'index.html', data: Buffer.from(html) },
    { name: 'assets/cover.png', data: pngStub }
  ]);
  const sha256 = crypto.createHash('sha256').update(zip).digest('hex');
  return { zip, sha256, manifest };
}

function setupHubFixture({ enabled = true, allowedEmails = [], verifyDeployOidcToken = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'playhub-game-deploy-test-'));
  const rootDir = path.join(dir, 'root');
  const staticGameDir = path.join(rootDir, 'games', 'baked-arcade');
  fs.mkdirSync(path.join(staticGameDir, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(rootDir, 'catalog'), { recursive: true });
  fs.writeFileSync(path.join(rootDir, 'catalog', 'games.json'), JSON.stringify({
    schemaVersion: 1,
    entries: [{ id: 'baked-arcade', path: 'games/baked-arcade', enabled: true }]
  }));
  fs.writeFileSync(path.join(staticGameDir, 'game.manifest.json'), JSON.stringify(makeSampleManifest('baked-arcade', {
    title: { ko: '내장 아케이드 v1', en: 'Baked Arcade v1' },
    media: { cover: 'assets/cover.png', screenshots: [] }
  })));
  fs.writeFileSync(path.join(staticGameDir, 'index.html'), '<!doctype html><html><body>BAKED</body></html>');
  fs.writeFileSync(path.join(staticGameDir, 'assets', 'cover.png'), Buffer.from('89504e47', 'hex'));

  const salt = '0123456789abcdef0123456789abcdef';
  const passwordHash = crypto.scryptSync('admin-pass-1234', salt, 64).toString('hex');
  const dataDir = path.join(dir, 'data');
  fs.mkdirSync(dataDir, { recursive: true });

  const app = createApp({
    dataDir,
    publicHost: '127.0.0.1',
    publicPort: 0,
    adminHost: '127.0.0.1',
    adminPort: 0,
    userBaseUrl: 'http://127.0.0.1:8080',
    userOrigins: ['http://127.0.0.1:8080'],
    adminOrigins: ['http://127.0.0.1:8081'],
    secureCookies: false,
    admin: { username: 'admin', salt, passwordHash, localAutoLogin: false },
    gameDeploy: {
      enabled,
      storageMode: 'local-fs',
      deploySecret: SECRET,
      allowedEmails,
      oidcAudience: 'http://127.0.0.1:8080'
    }
  }, { rootDir, platformRoot, verifyDeployOidcToken });

  return { dir, app };
}

async function listenApp(app) {
  await app.listen();
  const pubPort = app.publicServer.address().port;
  const admPort = app.adminServer.address().port;
  return { pub: `http://127.0.0.1:${pubPort}`, adm: `http://127.0.0.1:${admPort}` };
}

async function deployRequest(base, method, pathname, body, { secret = SECRET, oidcToken = '', idempotencyKey = '' } = {}) {
  const bodyBuf = body === undefined ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body), 'utf8');
  const headers = {
    ...(secret || oidcToken ? buildAuthHeaders({ method, pathname, bodyBuf, secret, oidcToken }) : {}),
    ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {})
  };
  const res = await fetch(`${base}${pathname}`, { method, headers, body: body === undefined ? undefined : bodyBuf });
  return { status: res.status, headers: res.headers, data: await res.json().catch(() => null) };
}

test('Game-Only Live Deploy API is fail-closed when disabled and rejects unauthenticated calls', async () => {
  const f1 = setupHubFixture({ enabled: false });
  try {
    const { pub } = await listenApp(f1.app);
    const res = await deployRequest(pub, 'GET', '/api/deploy/games', undefined, { secret: SECRET });
    assert.equal(res.status, 404);
  } finally {
    await f1.app.close();
    fs.rmSync(f1.dir, { recursive: true, force: true });
  }

  const f2 = setupHubFixture({ enabled: true });
  try {
    const { pub } = await listenApp(f2.app);
    const unauth = await deployRequest(pub, 'GET', '/api/deploy/games', undefined, { secret: '' });
    assert.equal(unauth.status, 401);
    const badSig = await deployRequest(pub, 'GET', '/api/deploy/games', undefined, { secret: 'b'.repeat(48) });
    assert.equal(badSig.status, 401);
  } finally {
    await f2.app.close();
    fs.rmSync(f2.dir, { recursive: true, force: true });
  }
});

test('deploy-game release idempotency keys distinguish uploads of the same bundle', async () => {
  const fx = setupHubFixture({ enabled: true });
  try {
    const { pub } = await listenApp(fx.app);
    const { zip, sha256 } = makeGameZip('same-bundle-retry');

    async function uploadBundle() {
      const upload = await deployRequest(pub, 'POST', '/api/deploy/games/same-bundle-retry/uploads', {
        contentLength: zip.length,
        sha256
      });
      assert.equal(upload.status, 201);
      const putUrl = `${pub}${new URL(upload.data.uploadUrl).pathname}${new URL(upload.data.uploadUrl).search}`;
      const putRes = await fetch(putUrl, { method: 'PUT', headers: { 'Content-Type': 'application/zip' }, body: zip });
      assert.equal(putRes.status, 200);
      return upload.data.uploadId;
    }

    const firstUploadId = await uploadBundle();
    const firstKey = buildReleaseIdempotencyKey('same-bundle-retry', sha256, firstUploadId);
    const releaseBody = { uploadId: firstUploadId, expectedSha256: sha256, channel: 'live' };
    const firstRelease = await deployRequest(pub, 'POST', '/api/deploy/games/same-bundle-retry/releases', releaseBody, {
      idempotencyKey: firstKey
    });
    assert.equal(firstRelease.status, 201);

    // A retry of the same release request remains idempotent after staging has been removed.
    const retriedRelease = await deployRequest(pub, 'POST', '/api/deploy/games/same-bundle-retry/releases', releaseBody, {
      idempotencyKey: firstKey
    });
    assert.equal(retriedRelease.status, 201);
    assert.equal(retriedRelease.data.releaseId, firstRelease.data.releaseId);

    // A fresh upload of identical bytes receives its own key, so it is not mistaken for
    // a conflicting replay of the first upload's request.
    const secondUploadId = await uploadBundle();
    const secondKey = buildReleaseIdempotencyKey('same-bundle-retry', sha256, secondUploadId);
    assert.notEqual(secondUploadId, firstUploadId);
    assert.notEqual(secondKey, firstKey);
    const secondRelease = await deployRequest(pub, 'POST', '/api/deploy/games/same-bundle-retry/releases', {
      uploadId: secondUploadId,
      expectedSha256: sha256,
      channel: 'live'
    }, { idempotencyKey: secondKey });
    assert.equal(secondRelease.status, 201);
    assert.notEqual(secondRelease.data.releaseId, firstRelease.data.releaseId);
  } finally {
    await fx.app.close();
    fs.rmSync(fx.dir, { recursive: true, force: true });
  }
});

test('Game-Only Live Deploy immediately activates live, serves immutable assets, and supports Admin single-game hide & baked rollback', async () => {
  const fx = setupHubFixture({ enabled: true });
  try {
    const { pub, adm } = await listenApp(fx.app);

    // 1. Deploy brand-new game (default channel = live immediate activation)
    const { zip, sha256 } = makeGameZip('fresh-arcade');
    const up = await deployRequest(pub, 'POST', '/api/deploy/games/fresh-arcade/uploads', { contentLength: zip.length, sha256 });
    assert.equal(up.status, 201);
    const putUrl = `${pub}${new URL(up.data.uploadUrl).pathname}${new URL(up.data.uploadUrl).search}`;
    const putRes = await fetch(putUrl, { method: 'PUT', headers: { 'Content-Type': 'application/zip' }, body: zip });
    assert.equal(putRes.status, 200);

    const rel = await deployRequest(pub, 'POST', '/api/deploy/games/fresh-arcade/releases', {
      uploadId: up.data.uploadId,
      expectedSha256: sha256,
      priority: 170
    }, { idempotencyKey: 'idem-fresh-1' });
    assert.equal(rel.status, 201);
    assert.equal(rel.data.channel, 'live');
    assert.equal(rel.data.validation.hasSdkBridge, true);

    // 2. Verify immediately visible in /api/games & playable via /live-games/
    const cat1 = await fetch(`${pub}/api/games`).then(r => r.json());
    const fresh = cat1.games.find(g => g.id === 'fresh-arcade');
    assert.ok(fresh, 'fresh-arcade should be immediately live in /api/games');
    assert.equal(fresh.deployMode, 'singleplay');
    assert.equal(fresh.source, 'live-release');
    assert.match(fresh.entryUrl, /^\/live-games\/fresh-arcade\/rel_/);

    const htmlRes = await fetch(`${pub}${fresh.entryUrl}`);
    assert.equal(htmlRes.status, 200);
    assert.equal(htmlRes.headers.get('access-control-allow-origin'), '*');
    assert.match(htmlRes.headers.get('content-security-policy') || '', /sandbox allow-scripts/);
    const htmlText = await htmlRes.text();
    assert.match(htmlText, /vendor\/sdk\.js/, '/shared/sdk.js must be rewritten to vendor/sdk.js');

    const coverRes = await fetch(`${pub}${fresh.coverUrl}`);
    assert.equal(coverRes.status, 200);
    assert.match(coverRes.headers.get('cache-control') || '', /immutable/);

    // 3. Admin console hides ONLY fresh-arcade via PATCH /api/admin/games/fresh-arcade
    const sessRes = await fetch(`${adm}/api/admin/session`, { headers: { Origin: 'http://127.0.0.1:8081' } });
    assert.equal(sessRes.status, 200);
    const sessCookie = sessRes.headers.getSetCookie()[0].split(';')[0];
    const sessBody = await sessRes.json();

    const loginRes = await fetch(`${adm}/api/admin/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://127.0.0.1:8081',
        Cookie: sessCookie,
        'X-CSRF-Token': sessBody.csrfToken
      },
      body: JSON.stringify({ username: 'admin', password: 'admin-pass-1234' })
    });
    assert.equal(loginRes.status, 200);
    const adminCookie = (loginRes.headers.getSetCookie()[0] || sessCookie).split(';')[0];
    const adminLoginBody = await loginRes.json();

    const hideRes = await fetch(`${adm}/api/admin/games/fresh-arcade`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://127.0.0.1:8081',
        Cookie: adminCookie,
        'X-CSRF-Token': adminLoginBody.csrfToken
      },
      body: JSON.stringify({ enabled: false })
    });
    assert.equal(hideRes.status, 200);

    const catAfterHide = await fetch(`${pub}/api/games`).then(r => r.json());
    assert.equal(catAfterHide.games.some(g => g.id === 'fresh-arcade'), false, 'Admin hide must remove only fresh-arcade from public /api/games');
    assert.equal(catAfterHide.games.some(g => g.id === 'baked-arcade'), true, 'Other games remain visible');

    // 4. Live override of existing baked-arcade, then rollback to baked
    const patch = makeGameZip('baked-arcade', {
      html: '<!doctype html><html><body>HOTFIX_V2</body></html>',
      manifestOverrides: { title: { ko: '내장 아케이드 핫픽스 v2', en: 'Baked Arcade Hotfix v2' }, version: '1.1.0' }
    });
    const up2 = await deployRequest(pub, 'POST', '/api/deploy/games/baked-arcade/uploads', { contentLength: patch.zip.length, sha256: patch.sha256 });
    const put2Url = `${pub}${new URL(up2.data.uploadUrl).pathname}${new URL(up2.data.uploadUrl).search}`;
    await fetch(put2Url, { method: 'PUT', headers: { 'Content-Type': 'application/zip' }, body: patch.zip });
    const rel2 = await deployRequest(pub, 'POST', '/api/deploy/games/baked-arcade/releases', {
      uploadId: up2.data.uploadId,
      expectedSha256: patch.sha256
    });
    assert.equal(rel2.status, 201);

    const catPatched = await fetch(`${pub}/api/games`).then(r => r.json());
    assert.equal(catPatched.games.find(g => g.id === 'baked-arcade').title, '내장 아케이드 핫픽스 v2');

    // Stale CAS fails with 409
    const staleRb = await deployRequest(pub, 'POST', '/api/deploy/games/baked-arcade/rollback', {
      targetReleaseId: 'baked',
      expectedCasVersion: 1
    });
    assert.equal(staleRb.status, 409);

    // Valid rollback to baked restores container-baked title
    const rb = await deployRequest(pub, 'POST', '/api/deploy/games/baked-arcade/rollback', {
      targetReleaseId: 'baked',
      expectedCasVersion: rel2.data.casVersion
    });
    assert.equal(rb.status, 200);
    const catRestored = await fetch(`${pub}/api/games`).then(r => r.json());
    assert.equal(catRestored.games.find(g => g.id === 'baked-arcade').title, '내장 아케이드 v1');
  } finally {
    await fx.app.close();
    fs.rmSync(fx.dir, { recursive: true, force: true });
  }
});

test('Game-Only Live Deploy blocks external CDN URLs and verifies OIDC allowlist', async () => {
  const fx = setupHubFixture({
    enabled: true,
    allowedEmails: ['deployer@playhub-dev-2611.iam.gserviceaccount.com'],
    verifyDeployOidcToken: async token => {
      if (token === 'good-jwt') return { email: 'deployer@playhub-dev-2611.iam.gserviceaccount.com', email_verified: true, aud: 'http://127.0.0.1:8080' };
      return { email: 'intruder@example.com', email_verified: true, aud: 'http://127.0.0.1:8080' };
    }
  });
  try {
    const { pub } = await listenApp(fx.app);
    const forbidden = await deployRequest(pub, 'GET', '/api/deploy/games', undefined, { secret: '', oidcToken: 'bad-jwt' });
    assert.equal(forbidden.status, 403);
    const allowed = await deployRequest(pub, 'GET', '/api/deploy/games', undefined, { secret: '', oidcToken: 'good-jwt' });
    assert.equal(allowed.status, 200);

    // External CDN script in index.html must be rejected with 422
    const bad = makeGameZip('bad-cdn-game', {
      html: '<!doctype html><html><head><script src="https://cdn.evil.example/app.js"></script></head><body>BAD</body></html>'
    });
    const up = await deployRequest(pub, 'POST', '/api/deploy/games/bad-cdn-game/uploads', { contentLength: bad.zip.length, sha256: bad.sha256 }, { secret: '', oidcToken: 'good-jwt' });
    const putUrl = `${pub}${new URL(up.data.uploadUrl).pathname}${new URL(up.data.uploadUrl).search}`;
    await fetch(putUrl, { method: 'PUT', headers: { 'Content-Type': 'application/zip' }, body: bad.zip });
    const rel = await deployRequest(pub, 'POST', '/api/deploy/games/bad-cdn-game/releases', { uploadId: up.data.uploadId, expectedSha256: bad.sha256 }, { secret: '', oidcToken: 'good-jwt' });
    assert.equal(rel.status, 422);
    assert.equal(rel.data.error.code, 'SANDBOX_EXTERNAL_NETWORK_VIOLATION');
  } finally {
    await fx.app.close();
    fs.rmSync(fx.dir, { recursive: true, force: true });
  }
});

test('GCS LiveGameStorage enforces ifGenerationMatch CAS and translates HTTP 412 to CAS_CONFLICT', async () => {
  const objects = new Map();
  let genSeq = 1;
  const mockFetch = async (url, options = {}) => {
    const u = new URL(url);
    if (u.pathname.startsWith('/upload/storage/v1/b/')) {
      const name = u.searchParams.get('name');
      const ifGen = u.searchParams.get('ifGenerationMatch');
      const cur = objects.get(name);
      const curGen = cur ? cur.generation : '0';
      if (ifGen !== null && ifGen !== curGen) {
        return new Response('Precondition Failed', { status: 412 });
      }
      const nextGen = String(++genSeq);
      const buf = Buffer.isBuffer(options.body) ? options.body : Buffer.from(options.body || '');
      objects.set(name, { body: buf, generation: nextGen });
      return new Response(JSON.stringify({ name, generation: nextGen }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    const m = u.pathname.match(/\/storage\/v1\/b\/[^/]+\/o\/(.+)$/);
    if (m) {
      const name = decodeURIComponent(m[1]);
      const cur = objects.get(name);
      if (!cur) return new Response('Not Found', { status: 404 });
      if (u.searchParams.get('alt') === 'media') {
        return new Response(cur.body, { status: 200 });
      }
      return new Response(JSON.stringify({ name, generation: cur.generation }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('Not Found', { status: 404 });
  };

  const gcs = createLiveGameStorage({
    storageMode: 'gcs',
    bucket: 'playhub-test-bucket',
    keyPrefix: 'live',
    fetchImpl: mockFetch,
    getAccessToken: async () => 'mock-access-token'
  });

  const init = await gcs.readOverlay();
  assert.equal(init.generation, '0');
  const first = await gcs.writeOverlay({ schemaVersion: 1, casVersion: 1, updatedAt: '2026-12-07T00:00:00Z', games: {} }, '0');
  assert.notEqual(first.generation, '0');
  await assert.rejects(
    () => gcs.writeOverlay({ schemaVersion: 1, casVersion: 2, updatedAt: '2026-12-07T00:00:01Z', games: {} }, '0'),
    err => err.code === 'CAS_CONFLICT' && err.status === 409
  );
});

test('Firebase Hosting __session cookie preserves public session for new live-deployed games and isolates admin', async t => {
  const fx = setupHubFixture({ enabled: true });
  const { pub: base, adm: adminBase } = await listenApp(fx.app);
  t.after(async () => { await fx.app.close(); fs.rmSync(fx.dir, { recursive: true, force: true }); });

  // 1. Deploy a brand-new live-only game not present in baked catalog/games.json
  const { zip, sha256 } = makeGameZip('live-only-tengai');
  const up = await deployRequest(base, 'POST', '/api/deploy/games/live-only-tengai/uploads', { contentLength: zip.length, sha256 });
  assert.equal(up.status, 201);
  const putUrl = `${base}${new URL(up.data.uploadUrl).pathname}${new URL(up.data.uploadUrl).search}`;
  const putRes = await fetch(putUrl, { method: 'PUT', headers: { 'Content-Type': 'application/zip' }, body: zip });
  assert.equal(putRes.status, 200);
  const rel = await deployRequest(base, 'POST', '/api/deploy/games/live-only-tengai/releases', { uploadId: up.data.uploadId, expectedSha256: sha256, channel: 'live' });
  assert.equal(rel.status, 201);

  // 2. Public /api/session emits both poc_public_session and Firebase __session (Path=/)
  const s1Res = await fetch(`${base}/api/session`, { headers: { Origin: 'http://127.0.0.1:8080' } });
  assert.equal(s1Res.status, 200);
  const setCookies = s1Res.headers.getSetCookie ? s1Res.headers.getSetCookie() : [s1Res.headers.get('set-cookie') || ''];
  const fbCookie = setCookies.find(c => c.startsWith('__session='));
  assert.ok(fbCookie && /Path=\/;/.test(fbCookie), `expected __session with Path=/, got: ${JSON.stringify(setCookies)}`);
  const sessionToken = fbCookie.split(';')[0];
  const s1 = await s1Res.json();

  // 3. Simulate Firebase Hosting stripping all cookies except __session
  const s2Res = await fetch(`${base}/api/session`, { headers: { Origin: 'http://127.0.0.1:8080', Cookie: sessionToken } });
  assert.equal(s2Res.status, 200);
  const s2 = await s2Res.json();
  assert.equal(s2.sessionId, s1.sessionId);

  // 4. Launch brand-new live-only game using ONLY __session cookie
  const playRes = await fetch(`${base}/api/play-sessions`, {
    method: 'POST',
    headers: {
      Origin: 'http://127.0.0.1:8080',
      Cookie: sessionToken,
      'Content-Type': 'application/json',
      'X-CSRF-Token': s2.csrfToken
    },
    body: JSON.stringify({ gameId: 'live-only-tengai' })
  });
  assert.equal(playRes.status, 201);
  const play = await playRes.json();
  assert.equal(play.gameId, 'live-only-tengai');
  assert.match(play.entryUrl, /^\/live-games\/live-only-tengai\/rel_[a-z0-9_-]+\/index\.html$/);

  // 5. Logout clears __session cookie too
  const outRes = await fetch(`${base}/api/auth/logout`, {
    method: 'POST',
    headers: {
      Origin: 'http://127.0.0.1:8080',
      Cookie: sessionToken,
      'Content-Type': 'application/json',
      'X-CSRF-Token': s2.csrfToken
    },
    body: '{}'
  });
  assert.equal(outRes.status, 200);
  const outCookies = outRes.headers.getSetCookie ? outRes.headers.getSetCookie() : [outRes.headers.get('set-cookie') || ''];
  assert.ok(outCookies.some(c => c.startsWith('__session=;') && /Max-Age=0/.test(c)), 'logout must clear __session');

  // 6. Admin session must NEVER mirror admin cookie into __session
  const admRes = await fetch(`${adminBase}/api/admin/session`, { headers: { Origin: 'http://127.0.0.1:8081' } });
  assert.equal(admRes.status, 200);
  const admCookies = admRes.headers.getSetCookie ? admRes.headers.getSetCookie() : [admRes.headers.get('set-cookie') || ''];
  assert.equal(admCookies.some(c => c.startsWith('__session=')), false);
});

test('Hub user app.js resolves live-games manifest and trusts live-deployed games in fallback mode', () => {
  const appJs = fs.readFileSync(path.join(hubRoot, 'web', 'user', 'app.js'), 'utf8');
  assert.match(appJs, /LIVE_GAME_ENTRY_RE/);
  assert.match(appJs, /function liveManifestUrl\(/);
  assert.match(appJs, /function trustLiveGames\(/);
  assert.match(appJs, /\/live-games\/\$\{match\[1\]\}\/\$\{match\[2\]\}\/game\.manifest\.json/);
});

test('Live-games asset server streams gzip for .wasm/.pck and handles HEAD/OPTIONS cleanly', async () => {
  const fx = setupHubFixture({ enabled: true });
  try {
    const { pub } = await listenApp(fx.app);
    const manifest = makeSampleManifest('live-godot-wasm', { capabilities: { webgl: true, wasm: true, workers: false, fullscreen: true, pointerLock: false, externalNetwork: [] } });
    const fakeWasm = Buffer.concat([Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]), Buffer.alloc(65536, 0x42)]);
    const zip = buildZipBuffer([
      { name: 'game.manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2)) },
      { name: 'index.html', data: Buffer.from('<!doctype html><html><body>GODOT</body></html>') },
      { name: 'index.wasm', data: fakeWasm },
      { name: 'assets/cover.png', data: Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex') }
    ]);
    const sha256 = crypto.createHash('sha256').update(zip).digest('hex');

    const up = await deployRequest(pub, 'POST', '/api/deploy/games/live-godot-wasm/uploads', { contentLength: zip.length, sha256 });
    assert.equal(up.status, 201);
    const putUrl = `${pub}${new URL(up.data.uploadUrl).pathname}${new URL(up.data.uploadUrl).search}`;
    const putRes = await fetch(putUrl, { method: 'PUT', headers: { 'Content-Type': 'application/zip' }, body: zip });
    assert.equal(putRes.status, 200);

    const rel = await deployRequest(pub, 'POST', '/api/deploy/games/live-godot-wasm/releases', {
      uploadId: up.data.uploadId,
      expectedSha256: sha256,
      channel: 'live'
    });
    assert.equal(rel.status, 201);
    const wasmPath = `${rel.data.artifactBaseUrl}index.wasm`;

    // Raw Node HTTP GET with Accept-Encoding: gzip (inspect wire encoding directly)
    const port = Number(new URL(pub).port);
    const wireRes = await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: wasmPath, method: 'GET', headers: { 'Accept-Encoding': 'gzip, deflate' } }, res => {
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      });
      req.on('error', reject);
      req.end();
    });
    assert.equal(wireRes.status, 200);
    assert.equal(wireRes.headers['content-encoding'], 'gzip');
    assert.equal(wireRes.headers['access-control-allow-origin'], '*');
    assert.equal(wireRes.headers['content-type'], 'application/wasm');
    assert.ok(wireRes.body.length < fakeWasm.length / 4, `expected gzipped wasm << raw, got ${wireRes.body.length} vs ${fakeWasm.length}`);
    assert.deepEqual(zlib.gunzipSync(wireRes.body), fakeWasm);

    // HEAD request returns exact raw size without Content-Encoding
    const headRes = await fetch(`${pub}${wasmPath}`, { method: 'HEAD' });
    assert.equal(headRes.status, 200);
    assert.equal(Number(headRes.headers.get('content-length')), fakeWasm.length);
    assert.equal(headRes.headers.get('content-encoding'), null);

    // OPTIONS preflight returns 204 + CORS
    const optRes = await fetch(`${pub}${wasmPath}`, { method: 'OPTIONS' });
    assert.equal(optRes.status, 204);
    assert.equal(optRes.headers.get('access-control-allow-origin'), '*');
  } finally {
    await fx.app.close();
    fs.rmSync(fx.dir, { recursive: true, force: true });
  }
});
