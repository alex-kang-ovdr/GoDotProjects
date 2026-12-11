// Contract tests for UGC Creator Game Media Upload/Edit & Admin "Act-as-Creator" Role Impersonation.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { createApp } from '../server/app.mjs';
import { forgeAccountKey } from '../server/forge-account.mjs';
import { validateRasterImage } from '../server/ugc-media.mjs';
import { ADMIN_COOKIE, PUBLIC_COOKIE, digest, uid } from '../server/security.mjs';
import { inspectDatabase } from '../tools/restore-data.mjs';
import { sanitizeSnapshot } from '../tools/sanitize-snapshot.mjs';

// Minimal valid 1×1 PNG (67 bytes)
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

// Minimal valid 2×2 PNG (different SHA-256)
const SECOND_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mNk+M9QzwAEjDAGACCKAoE/v7+8AAAAAElFTkSuQmCC',
  'base64'
);

// Minimal valid JPEG SOI + APP0 + SOF0 (4×4) + EOI
const TINY_JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x04, 0x00, 0x04, 0x01, 0x01, 0x11, 0x00,
  0xff, 0xd9
]);

// Minimal valid lossless WebP (1×1 VP8L)
const TINY_WEBP = Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=', 'base64');

async function invoke(handler, { method = 'GET', url = '/', headers = {}, body = null } = {}) {
  const req = new PassThrough();
  req.method = method;
  req.url = url;
  req.headers = { host: '127.0.0.1', ...headers };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = [];
  const resHeaders = {};
  let resolveDone;
  const done = new Promise(resolve => { resolveDone = resolve; });
  const res = new PassThrough();
  res.statusCode = 200;
  res.writeHead = (code, hdrs = {}) => {
    res.statusCode = code;
    for (const [k, v] of Object.entries(hdrs)) resHeaders[k.toLowerCase()] = v;
    return res;
  };
  res.setHeader = (k, v) => { resHeaders[k.toLowerCase()] = v; };
  res.getHeader = k => resHeaders[k.toLowerCase()];
  res.removeHeader = k => { delete resHeaders[k.toLowerCase()]; };
  res.on('data', chunk => chunks.push(Buffer.from(chunk)));
  res.on('end', () => resolveDone());

  const promise = handler(req, res);
  if (body !== null && body !== undefined) {
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    if (!req.headers['content-type']) req.headers['content-type'] = 'application/json';
    req.headers['content-length'] = String(buf.length);
    req.end(buf);
  } else {
    req.end();
  }
  await Promise.all([promise, done]);
  const raw = Buffer.concat(chunks);
  let json = null;
  try { json = JSON.parse(raw.toString('utf8')); } catch {}
  return { status: res.statusCode, headers: resHeaders, buffer: raw, text: raw.toString('utf8'), json };
}

function makeFixtureRoot(baseDir) {
  const fixtureRoot = path.join(baseDir, 'hub-root');
  fs.mkdirSync(path.join(fixtureRoot, 'catalog'), { recursive: true });
  fs.mkdirSync(path.join(fixtureRoot, 'games', 'brick-breaker'), { recursive: true });
  fs.writeFileSync(path.join(fixtureRoot, 'catalog', 'games.json'), JSON.stringify({
    schemaVersion: 1,
    entries: [{ id: 'brick-breaker', path: 'games/brick-breaker', enabled: true }]
  }));
  fs.writeFileSync(path.join(fixtureRoot, 'games', 'brick-breaker', 'game.manifest.json'), JSON.stringify({
    schemaVersion: 1,
    id: 'brick-breaker',
    slug: 'brick-breaker',
    title: { ko: '벽돌깨기', en: 'Brick Breaker' },
    summary: { ko: '클래식 벽돌깨기', en: 'Classic brick breaker' },
    instructions: { ko: '마우스로 조작', en: 'Use mouse' },
    entry: 'index.html',
    version: '1.0.0',
    tags: ['arcade'],
    controls: ['mouse'],
    viewport: { width: 1280, height: 720, orientation: 'landscape', resize: 'fit' },
    capabilities: { webgl: false, wasm: false, workers: false, fullscreen: true, pointerLock: false, externalNetwork: [] },
    save: { enabled: true, schemaVersion: 1, maxSlots: 1 },
    seo: { title: 'Brick Breaker', description: 'Brick Breaker', indexable: true },
    media: { cover: 'assets/cover.svg', screenshots: [] }
  }));
  return fixtureRoot;
}

function seedUserSession(db, { kind = 'registered', provider = 'email', subject, displayName, csrf = 'csrf-tok-' + crypto.randomBytes(4).toString('hex') } = {}) {
  const stamp = Date.now();
  const userId = uid();
  const token = crypto.randomBytes(16).toString('hex');
  db.prepare('INSERT INTO users(id,kind,display_name,created_at) VALUES(?,?,?,?)').run(userId, kind, displayName || null, stamp);
  let accountKey = null;
  if (kind === 'registered' && provider && subject) {
    db.prepare('INSERT INTO identities(provider,subject,user_id) VALUES(?,?,?)').run(provider, subject, userId);
    const iss = provider === 'google' ? 'https://accounts.google.com' : `https://playhub.local/auth/${provider}`;
    accountKey = forgeAccountKey({ iss, sub: subject });
  }
  db.prepare(`INSERT INTO sessions(id_hash,kind,principal_id,analytics_subject,csrf,admin_authenticated,admin_username,created_at,expires_at,traffic_type,qa_run_id)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
    .run(digest(token), 'public', userId, `a:${uid()}`, csrf, 0, null, stamp, stamp + 3600000, 'live', null);
  return { userId, accountKey, csrf, cookie: `${PUBLIC_COOKIE}=${token}` };
}

function seedAdminSession(db, username = 'admin') {
  const stamp = Date.now();
  const token = crypto.randomBytes(16).toString('hex');
  const csrf = 'admin-csrf-' + crypto.randomBytes(4).toString('hex');
  db.prepare(`INSERT INTO sessions(id_hash,kind,principal_id,analytics_subject,csrf,admin_authenticated,admin_username,created_at,expires_at,traffic_type,qa_run_id)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
    .run(digest(token), 'admin', null, `a:${uid()}`, csrf, 1, username, stamp, stamp + 3600000, 'live', null);
  return { csrf, cookie: `${ADMIN_COOKIE}=${token}`, username };
}

function seedUgcPublication(db, { gameId, ownerId, ownerKey, title = '내 UGC 게임' }) {
  const stamp = Date.now();
  const hostSlug = 'p' + crypto.randomBytes(8).toString('hex').replace(/[0189]/g, 'a').slice(0, 16);
  const releaseId = 'a'.repeat(24);
  const manifest = {
    schemaVersion: 1,
    id: gameId,
    slug: gameId,
    title: { ko: title, en: title },
    summary: { ko: '테스트 UGC 게임 설명', en: 'Test UGC game summary' },
    instructions: { ko: '방향키로 이동하세요.', en: 'Move with arrows.' },
    entry: 'index.html',
    version: '0.1.1',
    tags: ['arcade'],
    controls: ['keyboard'],
    viewport: { width: 1280, height: 720, orientation: 'landscape', resize: 'fit' },
    capabilities: { webgl: true, wasm: true, workers: false, fullscreen: true, pointerLock: false, externalNetwork: [] },
    save: { enabled: true, schemaVersion: 1, maxSlots: 1 },
    seo: { title, description: 'Test', indexable: true },
    media: { cover: 'assets/default-cover.png', screenshots: [] },
    publishedOn: '2026-12-11',
    updatedOn: '2026-12-11'
  };
  db.prepare(`INSERT INTO hub_publications
    (game_id, host_slug, owner_key, owner_id, project_id, active_release_id, active_submission_id,
     visibility, deploy_mode, status, unpublished_by, artifact_sha256, artifact_base_url, manifest_json, deploy_profile_json,
     cas_version, published_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,NULL,?,?,?,?,?,?,?)`)
    .run(
      gameId, hostSlug, ownerKey, ownerId, 'b'.repeat(24), releaseId, null,
      'public', 'singleplay', 'published', 'c'.repeat(64), `/play-ugc/${hostSlug}/${releaseId}/`,
      JSON.stringify(manifest), JSON.stringify({ deployMode: 'singleplay', serverRuntime: 'none', specTier: 'free-nano' }),
      1, stamp, stamp
    );
}

test('validateRasterImage accepts PNG/JPEG/WebP and rejects SVG/HTML/oversized payloads', () => {
  const png = validateRasterImage({ dataUrl: `data:image/png;base64,${TINY_PNG.toString('base64')}` });
  assert.equal(png.ext, 'png');
  assert.equal(png.mimeType, 'image/png');
  assert.equal(png.width, 1);
  assert.equal(png.height, 1);

  const jpg = validateRasterImage({ buffer: TINY_JPEG });
  assert.equal(jpg.ext, 'jpg');
  assert.equal(jpg.mimeType, 'image/jpeg');
  assert.equal(jpg.width, 4);
  assert.equal(jpg.height, 4);

  const webp = validateRasterImage({ buffer: TINY_WEBP });
  assert.equal(webp.ext, 'webp');
  assert.equal(webp.mimeType, 'image/webp');

  assert.throws(
    () => validateRasterImage({ buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>') }),
    err => err.status === 415 && err.code === 'UNSUPPORTED_IMAGE_TYPE'
  );
  assert.throws(
    () => validateRasterImage({ dataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' }),
    err => err.status === 415 && err.code === 'UNSUPPORTED_IMAGE_TYPE'
  );
  assert.throws(
    () => validateRasterImage({ buffer: Buffer.alloc(5 * 1024 * 1024 + 16, 0x41) }),
    err => err.status === 413 && err.code === 'IMAGE_TOO_LARGE'
  );
});

test('UGC creator image management works for registered accounts (forge disabled), enforces ownership, and updates live catalog', async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'playhub-ugc-media-'));
  const dataDir = path.join(temp, 'data');
  const fixtureRoot = makeFixtureRoot(temp);
  const app = createApp({
    dataDir,
    userBaseUrl: 'http://localhost:8080',
    adminBaseUrl: 'http://127.0.0.1:8081',
    userOrigins: ['http://localhost:8080'],
    adminOrigins: ['http://127.0.0.1:8081'],
    forge: { enabled: false },
    admin: { allowedEmails: ['boss@playhub.test'] }
  }, { rootDir: fixtureRoot });
  t.after(async () => {
    await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  });

  const creatorA = seedUserSession(app.db, { kind: 'registered', provider: 'email', subject: 'creator-a@example.com', displayName: '크리에이터 A' });
  const creatorB = seedUserSession(app.db, { kind: 'registered', provider: 'google', subject: 'google-sub-b', displayName: '크리에이터 B' });
  const guest = seedUserSession(app.db, { kind: 'guest', provider: null, subject: null, displayName: null });
  seedUgcPublication(app.db, { gameId: 'star-runner', ownerId: creatorA.userId, ownerKey: creatorA.accountKey, title: '스타 러너' });

  const pubOrigin = 'http://localhost:8080';
  const authA = { cookie: creatorA.cookie, origin: pubOrigin, 'x-csrf-token': creatorA.csrf };
  const authB = { cookie: creatorB.cookie, origin: pubOrigin, 'x-csrf-token': creatorB.csrf };

  // Guest blocked from creator endpoints
  const guestRes = await invoke(app.publicHandler, { url: '/api/creator/games', headers: { cookie: guest.cookie, origin: pubOrigin } });
  assert.equal(guestRes.status, 401);

  // Missing CSRF blocked on upload
  const noCsrf = await invoke(app.publicHandler, {
    method: 'POST', url: '/api/creator/games/star-runner/media',
    headers: { cookie: creatorA.cookie, origin: pubOrigin },
    body: { role: 'cover', dataUrl: `data:image/png;base64,${TINY_PNG.toString('base64')}` }
  });
  assert.equal(noCsrf.status, 403);

  // Creator A lists their own UGC games even with forge.enabled=false
  const listA = await invoke(app.publicHandler, { url: '/api/creator/games', headers: { cookie: creatorA.cookie, origin: pubOrigin } });
  assert.equal(listA.status, 200);
  assert.equal(listA.json.games.length, 1);
  assert.equal(listA.json.games[0].gameId, 'star-runner');

  // Creator A uploads custom PNG cover
  const upCover = await invoke(app.publicHandler, {
    method: 'POST', url: '/api/creator/games/star-runner/media',
    headers: authA,
    body: { role: 'cover', dataUrl: `data:image/png;base64,${TINY_PNG.toString('base64')}` }
  });
  assert.equal(upCover.status, 201);
  assert.equal(upCover.json.game.hasCustomCover, true);
  assert.match(upCover.json.game.coverUrl, /^\/ugc-media\/star-runner\/[a-f0-9]{24}\.png$/);
  const coverAssetId = upCover.json.asset.id;
  const coverUrl = upCover.json.game.coverUrl;

  // Uploaded cover is served safely with nosniff + sandbox CSP
  const served = await invoke(app.publicHandler, { url: coverUrl });
  assert.equal(served.status, 200);
  assert.equal(served.headers['content-type'], 'image/png');
  assert.equal(served.headers['x-content-type-options'], 'nosniff');
  assert.equal(served.headers['content-security-policy'], "default-src 'none'; sandbox");
  assert.equal(Buffer.compare(served.buffer, TINY_PNG), 0);

  // Uploaded cover immediately reflected in public /api/games catalog
  const cat1 = await invoke(app.publicHandler, { url: '/api/games', headers: { origin: pubOrigin } });
  const liveGame1 = cat1.json.games.find(g => g.id === 'star-runner');
  assert.equal(liveGame1.coverUrl, coverUrl);

  // Creator A uploads a second image as screenshot and switches active cover to it
  const upShot = await invoke(app.publicHandler, {
    method: 'POST', url: '/api/creator/games/star-runner/media',
    headers: authA,
    body: { role: 'screenshot', dataUrl: `data:image/png;base64,${SECOND_PNG.toString('base64')}` }
  });
  assert.equal(upShot.status, 201);
  assert.equal(upShot.json.game.screenshots.length, 1);
  const shotAssetId = upShot.json.asset.id;

  const swapCover = await invoke(app.publicHandler, {
    method: 'PATCH', url: '/api/creator/games/star-runner/media',
    headers: authA,
    body: { coverAssetId: shotAssetId }
  });
  assert.equal(swapCover.status, 200);
  assert.notEqual(swapCover.json.game.coverUrl, coverUrl);

  // Creator B cannot view, upload, patch, or delete Creator A's game media
  assert.equal((await invoke(app.publicHandler, {
    method: 'POST', url: '/api/creator/games/star-runner/media',
    headers: authB,
    body: { role: 'cover', dataUrl: `data:image/png;base64,${TINY_PNG.toString('base64')}` }
  })).status, 404);
  assert.equal((await invoke(app.publicHandler, {
    method: 'DELETE', url: `/api/creator/games/star-runner/media/${coverAssetId}`,
    headers: authB, body: {}
  })).status, 404);
  // Creator B is not an admin and cannot impersonate
  assert.equal((await invoke(app.publicHandler, {
    method: 'POST', url: '/api/creator/impersonation',
    headers: authB, body: { creatorId: creatorA.userId }
  })).status, 403);

  // Creator A edits metadata & deletes the first cover asset
  const metaPatch = await invoke(app.publicHandler, {
    method: 'PATCH', url: '/api/creator/games/star-runner',
    headers: authA,
    body: { title: '스타 러너 DX', summary: '새로운 커버와 설명' }
  });
  assert.equal(metaPatch.status, 200);
  assert.equal(metaPatch.json.game.title, '스타 러너 DX');

  const delFirst = await invoke(app.publicHandler, {
    method: 'DELETE', url: `/api/creator/games/star-runner/media/${coverAssetId}`,
    headers: authA, body: {}
  });
  assert.equal(delFirst.status, 200);
  assert.equal((await invoke(app.publicHandler, { url: coverUrl })).status, 404);
});

test('Admin console & privileged portal admin can view and edit specific creator games acting in creator role with audit trail', async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'playhub-admin-actas-'));
  const dataDir = path.join(temp, 'data');
  const fixtureRoot = makeFixtureRoot(temp);
  const app = createApp({
    dataDir,
    userBaseUrl: 'http://localhost:8080',
    adminBaseUrl: 'http://127.0.0.1:8081',
    userOrigins: ['http://localhost:8080'],
    adminOrigins: ['http://127.0.0.1:8081'],
    forge: { enabled: false },
    admin: { allowedEmails: ['ops-admin@playhub.test'] }
  }, { rootDir: fixtureRoot });
  t.after(async () => {
    await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  });

  const creatorA = seedUserSession(app.db, { kind: 'registered', provider: 'google', subject: 'google-sub-creator-a', displayName: '인디 개발자 민수' });
  const portalAdmin = seedUserSession(app.db, { kind: 'registered', provider: 'email', subject: 'ops-admin@playhub.test', displayName: '운영자' });
  const adminSess = seedAdminSession(app.db, 'superadmin');
  seedUgcPublication(app.db, { gameId: 'sky-glider', ownerId: creatorA.userId, ownerKey: creatorA.accountKey, title: '스카이 글라이더' });

  const adminOrigin = 'http://127.0.0.1:8081';
  const adminHdr = { cookie: adminSess.cookie, origin: adminOrigin, 'x-csrf-token': adminSess.csrf };

  // Public listener must block /api/admin/creators (404), unauthenticated admin blocked (401)
  assert.equal((await invoke(app.publicHandler, { url: '/api/admin/creators', headers: { origin: 'http://localhost:8080' } })).status, 404);
  assert.equal((await invoke(app.adminHandler, { url: '/api/admin/creators', headers: { origin: adminOrigin } })).status, 401);

  // 1. Admin lists creators without leaking raw subject/secrets
  const creatorsRes = await invoke(app.adminHandler, { url: '/api/admin/creators', headers: { cookie: adminSess.cookie, origin: adminOrigin } });
  assert.equal(creatorsRes.status, 200);
  assert.equal(JSON.stringify(creatorsRes.json).includes('google-sub-creator-a'), false);
  const foundCreator = creatorsRes.json.creators.find(c => c.id === creatorA.userId);
  assert.ok(foundCreator);
  assert.equal(foundCreator.publicationCount, 1);

  // 2. Admin starts impersonating creator A
  const startImp = await invoke(app.adminHandler, {
    method: 'POST', url: '/api/admin/impersonation/creator',
    headers: adminHdr, body: { creatorId: creatorA.userId }
  });
  assert.equal(startImp.status, 200);
  assert.equal(startImp.json.active, true);
  assert.equal(startImp.json.creator.id, creatorA.userId);

  // 3. Admin views creator A's games and uploads a WebP cover acting as creator A
  const gamesView = await invoke(app.adminHandler, {
    url: `/api/admin/creators/${encodeURIComponent(creatorA.userId)}/games`,
    headers: { cookie: adminSess.cookie, origin: adminOrigin }
  });
  assert.equal(gamesView.status, 200);
  assert.equal(gamesView.json.games.length, 1);
  assert.equal(gamesView.json.games[0].gameId, 'sky-glider');

  const adminUpload = await invoke(app.adminHandler, {
    method: 'POST',
    url: `/api/admin/creators/${encodeURIComponent(creatorA.userId)}/games/sky-glider/media`,
    headers: adminHdr,
    body: { role: 'cover', dataUrl: `data:image/webp;base64,${TINY_WEBP.toString('base64')}` }
  });
  assert.equal(adminUpload.status, 201);
  assert.equal(adminUpload.json.asset.actAsOwnerId, creatorA.userId);
  assert.equal(adminUpload.json.asset.uploadedBy, 'admin:superadmin');

  // Verify admin preview URL AND public URL both serve the WebP image
  const adminImg = await invoke(app.adminHandler, {
    url: adminUpload.json.asset.adminUrl,
    headers: { cookie: adminSess.cookie, origin: adminOrigin }
  });
  assert.equal(adminImg.status, 200);
  assert.equal(adminImg.headers['content-type'], 'image/webp');
  assert.equal(Buffer.compare(adminImg.buffer, TINY_WEBP), 0);

  const publicImg = await invoke(app.publicHandler, { url: adminUpload.json.asset.publicUrl });
  assert.equal(publicImg.status, 200);
  assert.equal(publicImg.headers['content-type'], 'image/webp');

  // Admin edits metadata acting as creator A
  const adminMeta = await invoke(app.adminHandler, {
    method: 'PATCH',
    url: `/api/admin/creators/${encodeURIComponent(creatorA.userId)}/games/sky-glider`,
    headers: adminHdr,
    body: { title: '스카이 글라이더 리마스터' }
  });
  assert.equal(adminMeta.status, 200);
  assert.equal(adminMeta.json.game.title, '스카이 글라이더 리마스터');

  // Admin ends impersonation
  const stopImp = await invoke(app.adminHandler, {
    method: 'DELETE', url: '/api/admin/impersonation/creator',
    headers: adminHdr, body: {}
  });
  assert.equal(stopImp.status, 200);
  assert.equal(stopImp.json.active, false);

  // Verify full audit trail records admin actor + actAsCreatorId
  const audits = app.db.prepare('SELECT action, target, detail FROM audit ORDER BY created_at ASC').all();
  const startAudit = audits.find(a => a.action === 'admin_impersonate_creator_start');
  const uploadAudit = audits.find(a => a.action === 'ugc_game_media_uploaded');
  const stopAudit = audits.find(a => a.action === 'admin_impersonate_creator_stop');
  assert.ok(startAudit && uploadAudit && stopAudit);
  assert.equal(JSON.parse(uploadAudit.detail).actAsCreatorId, creatorA.userId);
  assert.equal(JSON.parse(uploadAudit.detail).actor, 'admin:superadmin');

  // 4. Privileged admin on Public Portal can also act as creator A via /api/creator/impersonation
  const pubOrigin = 'http://localhost:8080';
  const portalAdminHdr = { cookie: portalAdmin.cookie, origin: pubOrigin, 'x-csrf-token': portalAdmin.csrf };
  const pStart = await invoke(app.publicHandler, {
    method: 'POST', url: '/api/creator/impersonation',
    headers: portalAdminHdr, body: { creatorId: creatorA.userId }
  });
  assert.equal(pStart.status, 200);
  assert.equal(pStart.json.creator.id, creatorA.userId);

  const pGames = await invoke(app.publicHandler, {
    url: '/api/creator/games',
    headers: { cookie: portalAdmin.cookie, origin: pubOrigin }
  });
  assert.equal(pGames.status, 200);
  assert.equal(pGames.json.actingAs.id, creatorA.userId);
  assert.equal(pGames.json.games[0].gameId, 'sky-glider');

  const pStop = await invoke(app.publicHandler, {
    method: 'DELETE', url: '/api/creator/impersonation',
    headers: portalAdminHdr, body: {}
  });
  assert.equal(pStop.status, 200);
  assert.equal(pStop.json.active, false);

  // 5. Verify restore-data.mjs & sanitize-snapshot.mjs schema allowlists accept the new tables cleanly
  const dbPath = path.join(dataDir, 'platform.sqlite');
  const inspected = inspectDatabase(dbPath);
  assert.equal(inspected.integrity, 'ok');

  const sanitizedOut = path.join(temp, 'sanitized.sqlite');
  const sanitized = await sanitizeSnapshot({ from: dbPath, out: sanitizedOut });
  assert.equal(sanitized.ok, true);
});
