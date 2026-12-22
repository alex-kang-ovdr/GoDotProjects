import assert from 'node:assert/strict';
import { generateKeyPairSync, scryptSync, sign } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app.mjs';
import {
  DEFAULT_EXPERIMENTS_DIR,
  buildPublishPlan,
  publishExperiments,
  scanExperiments,
  scaffoldExperiment,
  writeExperimentsManifest,
} from '../tools/experiments.mjs';
import { build } from '../tools/build.mjs';
import { serveStatic } from '../../deploy/cloudrun/hub/entrypoint.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HUB_WEB_USER_DIR = path.resolve(__dirname, '..', 'web', 'user');

test('repository Experiments directory scans cleanly and manifest.json is synchronized', () => {
  const result = scanExperiments({ experimentsDir: DEFAULT_EXPERIMENTS_DIR });
  assert.equal(result.ok, true, `Unexpected validation errors: ${result.errors.join('; ')}`);
  assert.ok(result.manifest.count >= 1, 'Expected at least one experiment entry');

  const manifestPath = path.join(DEFAULT_EXPERIMENTS_DIR, 'manifest.json');
  assert.ok(fs.existsSync(manifestPath), 'manifest.json must exist');
  const diskManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.deepEqual(diskManifest, result.manifest);
  for (const item of result.manifest.items) {
    const meta = JSON.parse(fs.readFileSync(path.join(DEFAULT_EXPERIMENTS_DIR,item.slug,'experiment.json'),'utf8').replace(/^\uFEFF/,''));
    assert.equal(meta.updatedAt,item.updatedAt,item.slug+' needs a stable publication date independent of checkout time');
  }

  const starter = result.manifest.items.find(item => item.slug === 'getting-started');
  assert.ok(starter, 'getting-started sample folder should exist');
  assert.equal(fs.existsSync(path.join(DEFAULT_EXPERIMENTS_DIR, 'motion-studio-universal')), false, 'motion-studio-universal must be removed');
  assert.equal(result.manifest.items.some(item => item.slug === 'motion-studio-universal'), false, 'motion-studio-universal must not appear in manifest.json');
  assert.equal(starter.url, '/Experiments/getting-started/');
  assert.equal(starter.devUrl, 'https://playhub-dev-2611.web.app/Experiments/getting-started/');
  assert.equal(starter.pages[0].path, 'index.html');
  assert.ok(starter.pages.some(p => p.path === 'checklist.html'));
});

test('experiment sizes normalize CRLF in text and preserve binary bytes', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'playhub-exp-eol-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'sample');
  fs.mkdirSync(dir);
  const html = '<title>샘플</title>\n<p>test</p>\n';
  fs.writeFileSync(path.join(dir, 'cover.png'), Buffer.from([0, 13, 10, 255]));
  for (const eol of ['\n','\r\n']) {
    fs.writeFileSync(path.join(dir, 'index.html'), html.replaceAll('\n', eol));
    assert.equal(scanExperiments({experimentsDir:root}).manifest.items[0].totalBytes, Buffer.byteLength(html)+4);
  }
});

test('scanExperiments supports zero-config HTML folders, auto-thumbnails, hidden folders, and unsupported-ext warnings', t => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'playhub-exp-scan-'));
  t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

  // Zero-config HTML folder without experiment.json
  const zeroDir = path.join(tmpRoot, 'shader-bench');
  fs.mkdirSync(zeroDir, { recursive: true });
  fs.writeFileSync(
    path.join(zeroDir, 'index.html'),
    '<!doctype html><html><head><title>Shader Bench</title><meta name="description" content="GPU shader compare"></head><body>ok</body></html>',
    'utf8'
  );
  fs.writeFileSync(path.join(zeroDir, 'cover.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  fs.writeFileSync(path.join(zeroDir, 'raw.xyz'), 'unsupported ext', 'utf8');

  // Underscore draft folder should be ignored
  const draftDir = path.join(tmpRoot, '_draft');
  fs.mkdirSync(draftDir, { recursive: true });
  fs.writeFileSync(path.join(draftDir, 'index.html'), '<html></html>', 'utf8');

  // hidden: true folder should be ignored
  const hiddenDir = path.join(tmpRoot, 'secret-wip');
  fs.mkdirSync(hiddenDir, { recursive: true });
  fs.writeFileSync(path.join(hiddenDir, 'experiment.json'), JSON.stringify({ hidden: true }), 'utf8');
  fs.writeFileSync(path.join(hiddenDir, 'index.html'), '<html></html>', 'utf8');

  const res = scanExperiments({ experimentsDir: tmpRoot });
  assert.equal(res.ok, true);
  assert.equal(res.manifest.count, 1);

  const item = res.manifest.items[0];
  assert.equal(item.slug, 'shader-bench');
  assert.equal(item.title, 'Shader Bench');
  assert.equal(item.summary, 'GPU shader compare');
  assert.equal(item.thumbnail, '/Experiments/shader-bench/cover.png');
  assert.equal(item.hasMetadata, false);
  assert.equal(item.warnings.length, 1);
  assert.match(item.warnings[0], /\.xyz/);
});

test('buildPublishPlan and publishExperiments --dry-run target single subfolder or full Experiments GCS overlay', () => {
  const single = buildPublishPlan({
    experimentsDir: DEFAULT_EXPERIMENTS_DIR,
    slug: 'AnimationTool',
  });
  assert.equal(single.targetUri, 'gs://playhub-dev-deploy-2611/experiments/AnimationTool');
  assert.equal(single.liveUrl, 'https://playhub-dev-2611.web.app/Experiments/AnimationTool/');
  assert.equal(single.commands.length, 2);
  assert.equal(single.commands[0][1], 'rsync');
  assert.equal(single.commands[1][1], 'cp');

  const full = publishExperiments({
    experimentsDir: DEFAULT_EXPERIMENTS_DIR,
    dryRun: true,
  });
  assert.equal(full.ok, true);
  assert.equal(full.dryRun, true);
  assert.equal(full.targetUri, 'gs://playhub-dev-deploy-2611/experiments');
  assert.equal(full.commands.length, 1);
});

test('scaffoldExperiment creates subfolder with base tag and updates manifest.json', t => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'playhub-exp-new-'));
  t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

  const created = scaffoldExperiment({
    experimentsDir: tmpRoot,
    slug: 'physics-v3',
    title: 'Physics Benchmark v3',
    summary: 'Jolt vs Chaos comparison',
    category: 'report',
    status: 'wip',
    tags: ['physics', 'benchmark'],
    updatedAt: '2026-12-09',
  });

  assert.equal(created.url, '/Experiments/physics-v3/');
  assert.equal(created.devUrl, 'https://playhub-dev-2611.web.app/Experiments/physics-v3/');
  assert.equal(created.manifestCount, 1);

  const html = fs.readFileSync(path.join(tmpRoot, 'physics-v3', 'index.html'), 'utf8');
  assert.match(html, /<base href="\/Experiments\/physics-v3\/" \/>/);

  const manifest = JSON.parse(fs.readFileSync(path.join(tmpRoot, 'manifest.json'), 'utf8'));
  assert.equal(manifest.count, 1);
  assert.equal(manifest.items[0].slug, 'physics-v3');
  assert.equal(manifest.items[0].category, 'report');

  assert.throws(() => scaffoldExperiment({ experimentsDir: tmpRoot, slug: 'physics-v3' }), /이미 존재하는/);
});

test('scanExperiments rejects missing HTML entry, invalid folder names, and traversal entries', t => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'playhub-exp-err-'));
  t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

  fs.mkdirSync(path.join(tmpRoot, 'no-html-folder'), { recursive: true });
  fs.writeFileSync(path.join(tmpRoot, 'no-html-folder', 'data.json'), '{}', 'utf8');

  fs.mkdirSync(path.join(tmpRoot, 'bad folder'), { recursive: true });
  fs.writeFileSync(path.join(tmpRoot, 'bad folder', 'index.html'), '<html></html>', 'utf8');

  fs.mkdirSync(path.join(tmpRoot, 'escape-entry'), { recursive: true });
  fs.writeFileSync(path.join(tmpRoot, 'escape-entry', 'experiment.json'), JSON.stringify({ entry: '../index.html' }), 'utf8');
  fs.writeFileSync(path.join(tmpRoot, 'escape-entry', 'index.html'), '<html></html>', 'utf8');

  const res = scanExperiments({ experimentsDir: tmpRoot });
  assert.equal(res.ok, false);
  assert.equal(res.errors.length, 3);
  assert.throws(() => writeExperimentsManifest({ experimentsDir: tmpRoot }), /validation failed/);
});

test('Cloud Run serveStatic serves /Experiments, /Experiments/, manifest.json, and subfolder routes', async t => {
  const staticRoot = fs.realpathSync(HUB_WEB_USER_DIR);
  const server = http.createServer((req, res) => {
    serveStatic(req, res, staticRoot, {
      publicOrigin: 'https://playhub-dev-2611.web.app',
      searchIndexingEnabled: false,
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  t.after(() => new Promise(resolve => server.close(resolve)));

  const base = `http://127.0.0.1:${port}`;
  for (const route of [
    '/Experiments',
    '/Experiments/',
    '/Experiments/experiments.css',
    '/Experiments/experiments.js',
    '/Experiments/manifest.json',
    '/Experiments/getting-started',
    '/Experiments/getting-started/',
    '/Experiments/getting-started/checklist.html',
  ]) {
    const res = await fetch(`${base}${route}`);
    assert.equal(res.status, 200, `Expected 200 for ${route}, got ${res.status}`);
  }

  const indexHtml = await (await fetch(`${base}/Experiments`)).text();
  assert.match(indexHtml, /<base href="\/Experiments\/" \/>/);

  const manifestJson = await (await fetch(`${base}/Experiments/manifest.json`)).json();
  assert.equal(manifestJson.basePath, '/Experiments');
  assert.ok(manifestJson.items.some(i => i.slug === 'getting-started'));
  assert.ok(manifestJson.items.some(i => i.slug === 'AnimationTool'));

  for (const route of [
    '/Experiments/AnimationTool',
    '/Experiments/AnimationTool/',
    '/Experiments/AnimationTool/design.css',
    '/Experiments/AnimationTool/doc-live.js',
    '/Experiments/AnimationTool/motion-engine.js',
    '/Experiments/AnimationTool/studio.html',
    '/Experiments/AnimationTool/studio.css',
    '/Experiments/AnimationTool/studio.js',
    '/Experiments/AnimationTool/receiver.html',
  ]) {
    const res = await fetch(`${base}${route}`);
    assert.equal(res.status, 200, `Expected 200 for ${route}, got ${res.status}`);
  }
});

test('AnimationTool is engine-agnostic with zero Godot references and working JS animation kernel', async () => {
  const animDir = path.join(DEFAULT_EXPERIMENTS_DIR, 'AnimationTool');
  assert.ok(fs.existsSync(animDir), 'AnimationTool directory must exist');

  const forbiddenRe = /godot|gdscript|editordock|skeleton3d|\.tscn\b|\.gd\b|4\.7\.2/i;
  for (const entry of fs.readdirSync(animDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const text = fs.readFileSync(path.join(animDir, entry.name), 'utf8');
    assert.equal(forbiddenRe.test(text), false, `Forbidden engine-specific reference found in AnimationTool/${entry.name}`);
  }

  const kernel = await import('../web/user/Experiments/AnimationTool/motion-engine.js');
  const st = kernel.createDefaultState();
  const pose = kernel.evaluatePose(st, 20);
  assert.ok(pose.world.Hips && pose.world.UpperLeg_L && pose.world.Foot_L);
  const w = kernel.computeLocomotionWeights(2.2);
  assert.ok(Math.abs(w.idle + w.walk + w.run - 1) < 1e-6);
  const unrealPos = kernel.ENGINE_PROFILES.unreal.transformPosition([0.1, 1.0, 0.2]);
  assert.deepEqual(unrealPos, [20, 10, 100]);
});

test('hub build() copies Experiments subfolders, regenerates manifest.json, and disallows /Experiments/ in robots.txt', t => {
  const tmpHub = fs.mkdtempSync(path.join(os.tmpdir(), 'playhub-exp-build-root-'));
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'playhub-exp-build-out-'));
  t.after(() => {
    fs.rmSync(tmpHub, { recursive: true, force: true });
    fs.rmSync(tmpOut, { recursive: true, force: true });
  });

  fs.mkdirSync(path.join(tmpHub, 'web/user/Experiments/demo-alpha'), { recursive: true });
  fs.mkdirSync(path.join(tmpHub, 'web/admin'), { recursive: true });
  fs.mkdirSync(path.join(tmpHub, 'catalog'), { recursive: true });
  fs.mkdirSync(path.join(tmpHub, 'games/mini'), { recursive: true });

  fs.writeFileSync(path.join(tmpHub, 'web/user/index.html'), '<!doctype html><html><head><title>Hub</title></head><body><!-- SEO_CONTENT --></body></html>');
  fs.writeFileSync(path.join(tmpHub, 'web/admin/index.html'), '<!doctype html><html><body>Admin</body></html>');
  fs.writeFileSync(path.join(tmpHub, 'web/user/Experiments/index.html'), '<!doctype html><html><body>Exp</body></html>');
  fs.writeFileSync(path.join(tmpHub, 'web/user/Experiments/demo-alpha/index.html'), '<!doctype html><html><head><title>Demo Alpha</title></head><body>Alpha</body></html>');

  fs.writeFileSync(path.join(tmpHub, 'catalog/games.json'), JSON.stringify({
    schemaVersion: 1,
    entries: [{ id: 'mini', path: 'games/mini', enabled: true }],
  }));
  fs.writeFileSync(path.join(tmpHub, 'games/mini/index.html'), '<!doctype html><html><body>mini</body></html>');
  fs.writeFileSync(path.join(tmpHub, 'games/mini/cover.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  fs.writeFileSync(path.join(tmpHub, 'games/mini/game.manifest.json'), JSON.stringify({
    schemaVersion: 1,
    id: 'mini',
    slug: 'mini',
    entry: 'index.html',
    title: { ko: '미니', en: 'Mini' },
    summary: { ko: '요약', en: 'Summary' },
    instructions: { ko: '설명', en: 'Instructions' },
    capabilities: { workers: false, externalNetwork: [] },
    media: { cover: 'cover.png', screenshots: [] },
    seo: {
      indexable: true,
      title: { ko: '미니', en: 'Mini' },
      description: { ko: '요약', en: 'Summary' },
    },
  }));

  const report = build({
    root: tmpHub,
    outputDir: tmpOut,
    config: { searchIndexingEnabled: true },
  });
  assert.equal(report.ok, true);

  const builtManifest = JSON.parse(fs.readFileSync(path.join(tmpOut, 'user/Experiments/manifest.json'), 'utf8'));
  assert.equal(builtManifest.count, 1);
  assert.equal(builtManifest.items[0].slug, 'demo-alpha');
  assert.equal(builtManifest.items[0].title, 'Demo Alpha');
  assert.equal(builtManifest.items[0].url, '/Experiments/demo-alpha/');

  const robots = fs.readFileSync(path.join(tmpOut, 'user/robots.txt'), 'utf8');
  assert.match(robots, /Disallow:\s*\/Experiments\//);
});

test('Experiments portal HTML and JS gate delete button on admin session', async () => {
  const indexHtml = fs.readFileSync(path.join(DEFAULT_EXPERIMENTS_DIR, 'index.html'), 'utf8');
  assert.match(indexHtml, /<script src="\/config\.js"><\/script>/);
  assert.match(indexHtml, /id="admin-badge"/);
  assert.match(indexHtml, /id="google-login-btn"/);
  assert.match(indexHtml, /id="logout-btn"/);
  assert.match(indexHtml, /id="delete-confirm-dialog"/);
  assert.match(indexHtml, /id="exp-toast"/);

  const portalJs = fs.readFileSync(path.join(DEFAULT_EXPERIMENTS_DIR, 'experiments.js'), 'utf8');
  assert.match(portalJs, /\/api\/experiments\//);
  assert.match(portalJs, /method:\s*'DELETE'/);

  const mod = await import('../web/user/Experiments/experiments.js');
  assert.equal(mod.shouldShowDeleteButton(false), false);
  assert.equal(mod.shouldShowDeleteButton(null), false);
  assert.equal(mod.shouldShowDeleteButton({ isAdmin: false }), false);
  assert.equal(mod.shouldShowDeleteButton(true), true);
  assert.equal(mod.shouldShowDeleteButton({ isAdmin: true }), true);

  const makeMockNode = tag => ({
    tagName: tag.toUpperCase(),
    className: '',
    textContent: '',
    attrs: {},
    children: [],
    listeners: {},
    setAttribute(k, v) { this.attrs[k] = String(v); },
    addEventListener(name, fn) { this.listeners[name] = fn; },
    appendChild(child) { this.children.push(child); },
  });
  const findButtons = node => {
    const out = [];
    if (node?.attrs?.['data-action'] === 'delete-experiment') out.push(node);
    for (const c of node?.children || []) out.push(...findButtons(c));
    return out;
  };
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: makeMockNode,
    createTextNode: text => ({ nodeType: 3, textContent: String(text) }),
  };
  try {
    const sampleItem = {
      slug: 'sample-card',
      title: 'Sample Card',
      summary: 'Summary',
      category: 'report',
      status: 'active',
      url: '/Experiments/sample-card/',
      devUrl: 'https://playhub-dev-2611.web.app/Experiments/sample-card/',
      pages: [{ path: 'index.html', title: 'Sample Card', url: '/Experiments/sample-card/' }],
      fileCount: 1,
      totalBytes: 120,
    };

    mod.state.isAdmin = false;
    mod.state.deletingSlugs.clear();
    const userCard = mod.renderCard(sampleItem);
    assert.equal(findButtons(userCard).length, 0, 'non-admin card must not render delete button');

    mod.state.isAdmin = true;
    const adminCard = mod.renderCard(sampleItem);
    const deleteBtns = findButtons(adminCard);
    assert.equal(deleteBtns.length, 1, 'admin card must render delete button');
    assert.equal(deleteBtns[0].attrs['data-slug'], 'sample-card');
    assert.equal(deleteBtns[0].textContent, '삭제');
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
    mod.state.isAdmin = false;
    mod.state.deletingSlugs.clear();
  }
});

function extractCookieHeader(res) {
  const raw = res.headers.getSetCookie?.() || [];
  return raw.map(c => c.split(';', 1)[0]).join('; ');
}

function mergeCookies(...headers) {
  const map = new Map();
  for (const h of headers) {
    for (const part of String(h || '').split(';')) {
      const idx = part.indexOf('=');
      if (idx > 0) map.set(part.slice(0, idx).trim(), part.slice(idx + 1).trim());
    }
  }
  return [...map.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

test('DELETE /api/experiments/:slug enforces admin auth, CSRF, origin, slug validation, and removes local folder + manifest', async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'playhub-exp-del-local-'));
  const rootDir = path.join(tmp, 'web-user');
  const expDir = path.join(rootDir, 'Experiments');
  fs.mkdirSync(path.join(expDir, 'alpha-exp'), { recursive: true });
  fs.mkdirSync(path.join(expDir, 'beta-exp'), { recursive: true });
  fs.writeFileSync(path.join(expDir, 'alpha-exp', 'index.html'), '<title>Alpha</title>', 'utf8');
  fs.writeFileSync(path.join(expDir, 'beta-exp', 'index.html'), '<title>Beta</title>', 'utf8');
  writeExperimentsManifest({ experimentsDir: expDir });

  const salt = 'c'.repeat(32);
  const password = 'admin-exp-test-password';
  const userOrigin = 'http://127.0.0.1:8080';
  const adminOrigin = 'http://127.0.0.1:8081';
  const app = createApp({
    publicHost: '127.0.0.1',
    publicPort: 0,
    adminHost: '127.0.0.1',
    adminPort: 0,
    userOrigins: [userOrigin],
    adminOrigins: [adminOrigin],
    userBaseUrl: userOrigin,
    publicBaseUrl: userOrigin,
    adminBaseUrl: adminOrigin,
    secureCookies: false,
    dataDir: path.join(tmp, 'data'),
    admin: {
      username: 'exp-admin',
      salt,
      passwordHash: scryptSync(password, salt, 64).toString('hex'),
      allowedEmails: ['boss@example.com'],
    },
  }, { rootDir });

  const ports = await app.listen();
  t.after(async () => {
    await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const pubBase = `http://127.0.0.1:${ports.public.port}`;
  const admBase = `http://127.0.0.1:${ports.admin.port}`;

  // Unauthenticated request -> 401
  const noCookieRes = await fetch(`${pubBase}/api/experiments/alpha-exp`, {
    method: 'DELETE',
    headers: { Origin: userOrigin },
  });
  assert.equal(noCookieRes.status, 401);

  // Guest session -> 403 ADMIN_REQUIRED
  const guestSessRes = await fetch(`${pubBase}/api/session`, { headers: { Origin: userOrigin } });
  const guestCookie = extractCookieHeader(guestSessRes);
  const guestSess = await guestSessRes.json();
  const guestDel = await fetch(`${pubBase}/api/experiments/alpha-exp`, {
    method: 'DELETE',
    headers: { Origin: userOrigin, Cookie: guestCookie, 'X-CSRF-Token': guestSess.csrfToken },
  });
  assert.equal(guestDel.status, 403);
  assert.equal((await guestDel.json()).error.code, 'ADMIN_REQUIRED');

  // Non-admin registered user -> 403 ADMIN_REQUIRED
  const userReg = await fetch(`${pubBase}/api/auth/email/register`, {
    method: 'POST',
    headers: { Origin: userOrigin, Cookie: guestCookie, 'Content-Type': 'application/json', 'X-CSRF-Token': guestSess.csrfToken },
    body: JSON.stringify({ email: 'member@example.com', password: 'UserPass!1234', displayName: 'Member' }),
  });
  assert.equal(userReg.status, 201);
  const userCookie = mergeCookies(guestCookie, extractCookieHeader(userReg));
  const userSess = await (await fetch(`${pubBase}/api/session`, { headers: { Origin: userOrigin, Cookie: userCookie } })).json();
  assert.equal(userSess.isAdmin, false);
  const userDel = await fetch(`${pubBase}/api/experiments/alpha-exp`, {
    method: 'DELETE',
    headers: { Origin: userOrigin, Cookie: userCookie, 'X-CSRF-Token': userSess.csrfToken },
  });
  assert.equal(userDel.status, 403);
  assert.equal((await userDel.json()).error.code, 'ADMIN_REQUIRED');

  // QA session -> 403 ADMIN_REQUIRED
  const qaAnonRes = await fetch(`${pubBase}/api/session`, { headers: { Origin: userOrigin } });
  const qaAnonCookie = extractCookieHeader(qaAnonRes);
  const qaAnon = await qaAnonRes.json();
  const qaStart = await fetch(`${pubBase}/api/qa/session`, {
    method: 'POST',
    headers: { Origin: userOrigin, Cookie: qaAnonCookie, 'Content-Type': 'application/json', 'X-CSRF-Token': qaAnon.csrfToken },
    body: JSON.stringify({}),
  });
  assert.equal(qaStart.status, 201);
  const qaCookie = mergeCookies(qaAnonCookie, extractCookieHeader(qaStart));
  const qaSess = await qaStart.json();
  const qaDel = await fetch(`${pubBase}/api/experiments/alpha-exp`, {
    method: 'DELETE',
    headers: { Origin: userOrigin, Cookie: qaCookie, 'X-CSRF-Token': qaSess.csrfToken },
  });
  assert.equal(qaDel.status, 403);
  assert.equal((await qaDel.json()).error.code, 'ADMIN_REQUIRED');

  // Register admin email user
  const admAnonRes = await fetch(`${pubBase}/api/session`, { headers: { Origin: userOrigin } });
  const admAnonCookie = extractCookieHeader(admAnonRes);
  const admAnon = await admAnonRes.json();
  const bossReg = await fetch(`${pubBase}/api/auth/email/register`, {
    method: 'POST',
    headers: { Origin: userOrigin, Cookie: admAnonCookie, 'Content-Type': 'application/json', 'X-CSRF-Token': admAnon.csrfToken },
    body: JSON.stringify({ email: 'boss@example.com', password: 'AdminPass!1234', displayName: 'Boss' }),
  });
  assert.equal(bossReg.status, 201);
  const bossCookie = mergeCookies(admAnonCookie, extractCookieHeader(bossReg));
  const bossSess = await (await fetch(`${pubBase}/api/session`, { headers: { Origin: userOrigin, Cookie: bossCookie } })).json();
  assert.equal(bossSess.isAdmin, true);

  // Missing CSRF -> 403 CSRF_INVALID
  const noCsrf = await fetch(`${pubBase}/api/experiments/alpha-exp`, {
    method: 'DELETE',
    headers: { Origin: userOrigin, Cookie: bossCookie },
  });
  assert.equal(noCsrf.status, 403);
  assert.equal((await noCsrf.json()).error.code, 'CSRF_INVALID');

  // Missing Origin -> 403 ORIGIN_REQUIRED
  const noOrigin = await fetch(`${pubBase}/api/experiments/alpha-exp`, {
    method: 'DELETE',
    headers: { Cookie: bossCookie, 'X-CSRF-Token': bossSess.csrfToken },
  });
  assert.equal(noOrigin.status, 403);
  assert.equal((await noOrigin.json()).error.code, 'ORIGIN_REQUIRED');

  // Foreign Origin -> 403 ORIGIN_DENIED
  const badOrigin = await fetch(`${pubBase}/api/experiments/alpha-exp`, {
    method: 'DELETE',
    headers: { Origin: 'https://evil.example', Cookie: bossCookie, 'X-CSRF-Token': bossSess.csrfToken },
  });
  assert.equal(badOrigin.status, 403);
  assert.equal((await badOrigin.json()).error.code, 'ORIGIN_DENIED');

  // Invalid slugs -> 400 INVALID_EXPERIMENT_SLUG
  for (const badSlug of ['bad%20slug', '_hidden']) {
    const badRes = await fetch(`${pubBase}/api/experiments/${badSlug}`, {
      method: 'DELETE',
      headers: { Origin: userOrigin, Cookie: bossCookie, 'X-CSRF-Token': bossSess.csrfToken },
    });
    assert.equal(badRes.status, 400, `Expected 400 for ${badSlug}`);
    assert.equal((await badRes.json()).error.code, 'INVALID_EXPERIMENT_SLUG');
  }

  // Missing slug -> 404 EXPERIMENT_NOT_FOUND
  const missingRes = await fetch(`${pubBase}/api/experiments/does-not-exist`, {
    method: 'DELETE',
    headers: { Origin: userOrigin, Cookie: bossCookie, 'X-CSRF-Token': bossSess.csrfToken },
  });
  assert.equal(missingRes.status, 404);
  assert.equal((await missingRes.json()).error.code, 'EXPERIMENT_NOT_FOUND');

  // Email-admin deletes alpha-exp -> 200
  const delAlpha = await fetch(`${pubBase}/api/experiments/alpha-exp`, {
    method: 'DELETE',
    headers: { Origin: userOrigin, Cookie: bossCookie, 'X-CSRF-Token': bossSess.csrfToken },
  });
  assert.equal(delAlpha.status, 200);
  const alphaBody = await delAlpha.json();
  assert.equal(alphaBody.ok, true);
  assert.equal(alphaBody.deletedSlug, 'alpha-exp');
  assert.equal(alphaBody.mode, 'local-fs');
  assert.equal(fs.existsSync(path.join(expDir, 'alpha-exp')), false);
  const diskManifest1 = JSON.parse(fs.readFileSync(path.join(expDir, 'manifest.json'), 'utf8'));
  assert.equal(diskManifest1.count, 1);
  assert.deepEqual(diskManifest1.items.map(i => i.slug), ['beta-exp']);

  const auditRow = app.db.prepare("SELECT action, target FROM audit WHERE action='experiment_deleted' AND target='alpha-exp'").get();
  assert.ok(auditRow, 'audit row must be written for experiment deletion');

  // ADMIN_COOKIE authenticated session + public session CSRF deletes beta-exp -> 200
  const admSessRes = await fetch(`${admBase}/api/admin/session`, { headers: { Origin: adminOrigin } });
  const admCookieInit = extractCookieHeader(admSessRes);
  const admCsrf = (await admSessRes.json()).csrfToken;
  const admLogin = await fetch(`${admBase}/api/admin/login`, {
    method: 'POST',
    headers: { Origin: adminOrigin, Cookie: admCookieInit, 'Content-Type': 'application/json', 'X-CSRF-Token': admCsrf },
    body: JSON.stringify({ username: 'exp-admin', password }),
  });
  assert.equal(admLogin.status, 200);
  const admCookie = mergeCookies(admCookieInit, extractCookieHeader(admLogin));

  const delBeta = await fetch(`${pubBase}/api/experiments/beta-exp`, {
    method: 'DELETE',
    headers: {
      Origin: userOrigin,
      Cookie: mergeCookies(userCookie, admCookie),
      'X-CSRF-Token': userSess.csrfToken,
    },
  });
  assert.equal(delBeta.status, 200);
  assert.equal(fs.existsSync(path.join(expDir, 'beta-exp')), false);
  const diskManifest2 = JSON.parse(fs.readFileSync(path.join(expDir, 'manifest.json'), 'utf8'));
  assert.equal(diskManifest2.count, 0);
});

test('DELETE /api/experiments/:slug deletes paginated GCS objects, writes tombstone, updates manifest, and notifies overlay', async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'playhub-exp-del-gcs-'));
  const rootDir = path.join(tmp, 'web-user');
  fs.mkdirSync(path.join(rootDir, 'Experiments'), { recursive: true });

  const bucket = new Map([
    ['experiments/manifest.json', JSON.stringify({
      schemaVersion: 1,
      basePath: '/Experiments',
      devBaseUrl: 'https://playhub-dev-2611.web.app/Experiments',
      branch: 'Hub-Experiments',
      count: 2,
      items: [
        { slug: 'target-exp', title: 'Target Exp' },
        { slug: 'gcs-only-exp', title: 'GCS Only Exp' },
      ],
    })],
    ['experiments/target-exp/index.html', '<html>Target</html>'],
    ['experiments/target-exp/app.js', 'console.log(1)'],
    ['experiments/target-exp/sub/data.json', '{}'],
    ['experiments/gcs-only-exp/index.html', '<html>Keep Me</html>'],
  ]);
  const deletedNotifications = [];

  const mockGcsFetch = async (rawUrl, opts = {}) => {
    assert.equal(opts.headers?.Authorization, 'Bearer gcs-test-token');
    const u = new URL(rawUrl);
    const method = (opts.method || 'GET').toUpperCase();

    if (u.pathname.startsWith('/upload/storage/v1/b/') && method === 'POST') {
      const name = u.searchParams.get('name');
      bucket.set(name, Buffer.from(opts.body).toString('utf8'));
      return new Response(JSON.stringify({ name }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    const objMatch = u.pathname.match(/^\/storage\/v1\/b\/[^/]+\/o\/([^/]+)$/);
    if (objMatch) {
      const name = decodeURIComponent(objMatch[1]);
      if (method === 'GET' && u.searchParams.get('alt') === 'media') {
        if (!bucket.has(name)) return new Response('not found', { status: 404 });
        return new Response(bucket.get(name), { status: 200 });
      }
      if (method === 'DELETE') {
        bucket.delete(name);
        return new Response(null, { status: 204 });
      }
    }

    if (u.pathname.match(/^\/storage\/v1\/b\/[^/]+\/o$/) && method === 'GET') {
      const prefix = u.searchParams.get('prefix') || '';
      const matched = [...bucket.keys()].filter(k => k.startsWith(prefix)).sort();
      const pageToken = u.searchParams.get('pageToken') || '';
      if (!pageToken && matched.length > 2) {
        return new Response(JSON.stringify({
          items: matched.slice(0, 2).map(name => ({ name })),
          nextPageToken: 'page-2',
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      const start = pageToken === 'page-2' ? 2 : 0;
      return new Response(JSON.stringify({
        items: matched.slice(start).map(name => ({ name })),
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    return new Response(`unexpected ${method} ${rawUrl}`, { status: 500 });
  };

  const userOrigin = 'http://127.0.0.1:8080';
  const app = createApp({
    publicHost: '127.0.0.1',
    publicPort: 0,
    adminHost: '127.0.0.1',
    adminPort: 0,
    userOrigins: [userOrigin],
    adminOrigins: ['http://127.0.0.1:8081'],
    userBaseUrl: userOrigin,
    publicBaseUrl: userOrigin,
    adminBaseUrl: 'http://127.0.0.1:8081',
    secureCookies: false,
    dataDir: path.join(tmp, 'data'),
    admin: { allowedEmails: ['boss@example.com'] },
    experiments: { gcsBucket: 'playhub-dev-deploy-2611', gcsPrefix: 'experiments' },
  }, {
    rootDir,
    experimentsFetch: mockGcsFetch,
    getExperimentsGcsToken: async () => 'gcs-test-token',
    onExperimentDeleted: slug => deletedNotifications.push(slug),
  });

  const ports = await app.listen();
  t.after(async () => {
    await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const pubBase = `http://127.0.0.1:${ports.public.port}`;
  const anonRes = await fetch(`${pubBase}/api/session`, { headers: { Origin: userOrigin } });
  const anonCookie = extractCookieHeader(anonRes);
  const anon = await anonRes.json();
  const regRes = await fetch(`${pubBase}/api/auth/email/register`, {
    method: 'POST',
    headers: { Origin: userOrigin, Cookie: anonCookie, 'Content-Type': 'application/json', 'X-CSRF-Token': anon.csrfToken },
    body: JSON.stringify({ email: 'boss@example.com', password: 'AdminPass!1234', displayName: 'Boss' }),
  });
  assert.equal(regRes.status, 201);
  const bossCookie = mergeCookies(anonCookie, extractCookieHeader(regRes));
  const bossSess = await (await fetch(`${pubBase}/api/session`, { headers: { Origin: userOrigin, Cookie: bossCookie } })).json();

  const delRes = await fetch(`${pubBase}/api/experiments/target-exp`, {
    method: 'DELETE',
    headers: { Origin: userOrigin, Cookie: bossCookie, 'X-CSRF-Token': bossSess.csrfToken },
  });
  assert.equal(delRes.status, 200);
  const body = await delRes.json();
  assert.equal(body.ok, true);
  assert.equal(body.mode, 'gcs');
  assert.equal(body.deletedObjects, 3);
  assert.deepEqual(deletedNotifications, ['target-exp']);
  assert.equal(bucket.has('experiments/target-exp/index.html'), false);
  assert.equal(bucket.has('experiments/target-exp/app.js'), false);
  assert.equal(bucket.has('experiments/target-exp/sub/data.json'), false);
  assert.equal(bucket.has('experiments/gcs-only-exp/index.html'), true);

  const nextManifest = JSON.parse(bucket.get('experiments/manifest.json'));
  assert.equal(nextManifest.count, 1);
  assert.deepEqual(nextManifest.items.map(i => i.slug), ['gcs-only-exp']);

  const tombstone = JSON.parse(bucket.get('experiments/_deleted.json'));
  assert.ok(tombstone.deleted['target-exp']?.deletedAt);

  // Deleting an already-deleted slug -> 404
  const delAgain = await fetch(`${pubBase}/api/experiments/target-exp`, {
    method: 'DELETE',
    headers: { Origin: userOrigin, Cookie: bossCookie, 'X-CSRF-Token': bossSess.csrfToken },
  });
  assert.equal(delAgain.status, 404);
  assert.equal((await delAgain.json()).error.code, 'EXPERIMENT_NOT_FOUND');
});

test('verified Google OAuth grants admin access on /api/session and /api/experiments, while unverified and builtin_google are denied', async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'playhub-exp-google-admin-'));
  const rootDir = path.join(tmp, 'web-user');
  const expDir = path.join(rootDir, 'Experiments');
  fs.mkdirSync(path.join(expDir, 'google-exp'), { recursive: true });
  fs.writeFileSync(path.join(expDir, 'google-exp', 'index.html'), '<title>Google Exp</title>', 'utf8');
  writeExperimentsManifest({ experimentsDir: expDir });

  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'exp-test-key', use: 'sig', alg: 'RS256' };
  const tokenPayloads = new Map();
  const mockGoogleFetch = async url => {
    const s = String(url);
    if (s.includes('/oauth2/v3/certs')) {
      return Response.json({ keys: [jwk] });
    }
    if (s.includes('oauth2.googleapis.com/token')) {
      return asyncTokenResponse;
    }
    throw new Error(`Unexpected fetch: ${s}`);
  };
  let asyncTokenResponse = null;
  const makeIdToken = claims => {
    const nowSec = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'exp-test-key' })).toString('base64url');
    const body = Buffer.from(JSON.stringify({
      iss: 'https://accounts.google.com',
      aud: 'test-google-client-id',
      iat: nowSec,
      exp: nowSec + 3600,
      ...claims,
    })).toString('base64url');
    const sig = sign('RSA-SHA256', Buffer.from(`${header}.${body}`), privateKey).toString('base64url');
    return `${header}.${body}.${sig}`;
  };

  const userOrigin = 'http://localhost:8080';
  const app = createApp({
    publicHost: '127.0.0.1',
    publicPort: 0,
    adminHost: '127.0.0.1',
    adminPort: 0,
    userOrigins: [userOrigin],
    adminOrigins: ['http://127.0.0.1:8081'],
    userBaseUrl: userOrigin,
    publicBaseUrl: userOrigin,
    adminBaseUrl: 'http://127.0.0.1:8081',
    secureCookies: false,
    dataDir: path.join(tmp, 'data'),
    google: {
      clientId: 'test-google-client-id',
      clientSecret: 'test-google-client-secret',
      redirectUri: 'http://localhost:8090/api/auth/google/callback',
    },
    admin: { allowedEmails: ['boss@example.com'] },
  }, { rootDir, fetch: mockGoogleFetch });

  const ports = await app.listen();
  const pubBase = `http://localhost:${ports.public.port}`;

  const runGoogleLogin = async (claims, extraCookies = '') => {
    const sRes = await fetch(`${pubBase}/api/session`, { headers: { Origin: userOrigin, ...(extraCookies ? { Cookie: extraCookies } : {}) } });
    const sCookie = mergeCookies(extraCookies, extractCookieHeader(sRes));
    const startRes = await fetch(`${pubBase}/api/auth/google/start?returnTo=${encodeURIComponent(`${userOrigin}/Experiments/`)}`, {
      headers: { Host: 'localhost:8090', Cookie: sCookie },
      redirect: 'manual',
    });
    assert.equal(startRes.status, 302);
    const authUrl = new URL(startRes.headers.get('location'));
    assert.equal(authUrl.searchParams.get('scope'), 'openid email profile');
    const state = authUrl.searchParams.get('state');
    const nonce = authUrl.searchParams.get('nonce');
    asyncTokenResponse = Response.json({ id_token: makeIdToken({ nonce, ...claims }) });
    const cbRes = await fetch(`${pubBase}/api/auth/google/callback?state=${encodeURIComponent(state)}&code=mock-code`, {
      headers: { Cookie: sCookie },
      redirect: 'manual',
    });
    assert.equal(cbRes.status, 302);
    assert.match(cbRes.headers.get('location'), /auth=success/);
    const nextCookie = extractCookieHeader(cbRes);
    const sess = await (await fetch(`${pubBase}/api/session`, { headers: { Origin: userOrigin, Cookie: nextCookie } })).json();
    return { cookie: nextCookie, sess };
  };

  try {
    // 1. Pre-seed returning Google user WITHOUT google_email row -> verified login backfills google_email and grants isAdmin
    app.db.prepare('INSERT INTO users(id,kind,display_name,created_at) VALUES(?,?,?,?)').run('u-returning-boss', 'registered', 'Returning Boss', Date.now());
    app.db.prepare('INSERT INTO identities(provider,subject,user_id) VALUES(?,?,?)').run('google', 'sub-boss-123', 'u-returning-boss');
    const bossLogin = await runGoogleLogin({ sub: 'sub-boss-123', email: 'Boss@Example.com', email_verified: true, name: 'Returning Boss' });
    assert.equal(bossLogin.sess.kind, 'registered');
    assert.equal(bossLogin.sess.authProvider, 'google');
    assert.equal(bossLogin.sess.isAdmin, true);
    const storedEmail = app.db.prepare("SELECT subject FROM identities WHERE provider='google_email' AND user_id=?").get('u-returning-boss');
    assert.equal(storedEmail?.subject, 'boss@example.com');

    // 2. Unverified Google email must NOT grant admin
    const unverifiedLogin = await runGoogleLogin({ sub: 'sub-unverified', email: 'boss@example.com', email_verified: false, name: 'Fake Boss' });
    assert.equal(unverifiedLogin.sess.authProvider, 'google');
    assert.equal(unverifiedLogin.sess.isAdmin, false);
    const denyUnverified = await fetch(`${pubBase}/api/experiments/google-exp`, {
      method: 'DELETE',
      headers: { Origin: userOrigin, Cookie: unverifiedLogin.cookie, 'X-CSRF-Token': unverifiedLogin.sess.csrfToken },
    });
    assert.equal(denyUnverified.status, 403);
    assert.equal((await denyUnverified.json()).error.code, 'ADMIN_REQUIRED');

    // 3. Verified Google admin can delete experiment
    const delOk = await fetch(`${pubBase}/api/experiments/google-exp`, {
      method: 'DELETE',
      headers: { Origin: userOrigin, Cookie: bossLogin.cookie, 'X-CSRF-Token': bossLogin.sess.csrfToken },
    });
    assert.equal(delOk.status, 200);
    assert.equal(fs.existsSync(path.join(expDir, 'google-exp')), false);
  } finally {
    await app.close();
  }

  // 4. builtin_google fallback with admin email must NOT grant admin
  const builtinApp = createApp({
    publicHost: '127.0.0.1',
    publicPort: 0,
    adminHost: '127.0.0.1',
    adminPort: 0,
    userOrigins: [userOrigin],
    adminOrigins: ['http://127.0.0.1:8081'],
    userBaseUrl: userOrigin,
    publicBaseUrl: userOrigin,
    adminBaseUrl: 'http://127.0.0.1:8081',
    secureCookies: false,
    dataDir: path.join(tmp, 'data-builtin'),
    auth: { emailEnabled: true, builtinOAuthFallback: true },
    admin: { allowedEmails: ['boss@example.com'] },
  }, { rootDir });
  const builtinPorts = await builtinApp.listen();
  try {
    const bBase = `http://localhost:${builtinPorts.public.port}`;
    const bStart = await fetch(`${bBase}/api/auth/google/start?returnTo=${encodeURIComponent(`${userOrigin}/`)}`);
    const bCookie = extractCookieHeader(bStart);
    const bHtml = await bStart.text();
    const state = bHtml.match(/name="state"\s+value="([^"]+)"/)?.[1];
    assert.ok(state);
    const bCb = await fetch(`${bBase}/api/auth/google/callback?state=${encodeURIComponent(state)}&code=builtin_google&email=boss@example.com&name=Spoof`, {
      headers: { Cookie: bCookie },
      redirect: 'manual',
    });
    assert.equal(bCb.status, 302);
    const nextCookie = extractCookieHeader(bCb);
    const bSess = await (await fetch(`${bBase}/api/session`, { headers: { Origin: userOrigin, Cookie: nextCookie } })).json();
    assert.equal(bSess.kind, 'registered');
    assert.equal(bSess.isAdmin, false, 'builtin_google fallback must never grant admin privilege');
  } finally {
    await builtinApp.close();
  }

  // 5. Cloud Run behind Firebase Hosting trusts allowlisted x-forwarded-host and rejects spoofed host
  const prevKService = process.env.K_SERVICE;
  process.env.K_SERVICE = 'playhub-hub';
  const crApp = createApp({
    publicHost: '127.0.0.1',
    publicPort: 0,
    adminHost: '127.0.0.1',
    adminPort: 0,
    userOrigins: ['https://playhub-hub-mkomaqro6q-uw.a.run.app', 'https://playhub-dev-2611.web.app'],
    adminOrigins: ['http://127.0.0.1:8081'],
    userBaseUrl: 'https://playhub-hub-mkomaqro6q-uw.a.run.app',
    publicBaseUrl: 'https://playhub-hub-mkomaqro6q-uw.a.run.app',
    adminBaseUrl: 'http://127.0.0.1:8081',
    secureCookies: true,
    dataDir: path.join(tmp, 'data-cr'),
    google: {
      clientId: 'test-google-client-id',
      clientSecret: 'test-google-client-secret',
      redirectUri: 'https://playhub-dev-2611.web.app/api/auth/google/callback',
    },
    admin: { allowedEmails: ['boss@example.com'] },
  }, { rootDir, fetch: mockGoogleFetch });
  const crPorts = await crApp.listen();
  try {
    const rawGet = (reqPath, headers) => new Promise((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port: crPorts.public.port, path: reqPath, method: 'GET', headers }, res => {
        res.resume();
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers }));
      });
      req.on('error', reject);
      req.end();
    });
    const ok = await rawGet(`/api/auth/google/start?returnTo=${encodeURIComponent('https://playhub-dev-2611.web.app/Experiments/')}`, {
      Host: 'playhub-hub-mkomaqro6q-uw.a.run.app',
      'X-Forwarded-Host': 'playhub-dev-2611.web.app',
    });
    assert.equal(ok.status, 302);
    const loc = new URL(ok.headers.location);
    assert.equal(loc.searchParams.get('scope'), 'openid email profile');
    assert.equal(loc.searchParams.get('redirect_uri'), 'https://playhub-dev-2611.web.app/api/auth/google/callback');

    const spoofed = await rawGet(`/api/auth/google/start?returnTo=${encodeURIComponent('https://playhub-dev-2611.web.app/Experiments/')}`, {
      Host: 'playhub-hub-mkomaqro6q-uw.a.run.app',
      'X-Forwarded-Host': 'evil.example',
    });
    assert.equal(spoofed.status, 400);
  } finally {
    if (prevKService === undefined) delete process.env.K_SERVICE;
    else process.env.K_SERVICE = prevKService;
    await crApp.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

