import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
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

