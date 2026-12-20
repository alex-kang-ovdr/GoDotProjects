import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_EXPERIMENTS_DIR, scanExperiments } from '../tools/experiments.mjs';
import { serveStatic } from '../../deploy/cloudrun/hub/entrypoint.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HUB_WEB_USER_DIR = path.resolve(__dirname, '..', 'web', 'user');
const SW_DIR = path.join(DEFAULT_EXPERIMENTS_DIR, 'soulworker-characters');

test('soulworker-characters experiment validates cleanly with zero warnings and is in manifest.json', () => {
  assert.ok(fs.existsSync(SW_DIR), 'soulworker-characters experiment directory must exist');
  const scan = scanExperiments({ experimentsDir: DEFAULT_EXPERIMENTS_DIR });
  assert.equal(scan.ok, true, `Experiments validation errors: ${scan.errors.join('; ')}`);

  const entry = scan.manifest.items.find(item => item.slug === 'soulworker-characters');
  assert.ok(entry, 'soulworker-characters must appear in scanned manifest');
  assert.equal(entry.url, '/Experiments/soulworker-characters/');
  assert.equal(entry.devUrl, 'https://playhub-dev-2611.web.app/Experiments/soulworker-characters/');
  assert.equal(entry.category, 'tool');
  assert.equal(entry.status, 'active');
  assert.equal(entry.updatedAt, '2026-12-20');
  assert.equal(entry.thumbnail, '/Experiments/soulworker-characters/thumbnail.png');
  assert.deepEqual(entry.warnings, [], `Unexpected soulworker-characters warnings: ${entry.warnings.join('; ')}`);

  const indexHtml = fs.readFileSync(path.join(SW_DIR, 'index.html'), 'utf8');
  assert.match(indexHtml, /<base href="\/Experiments\/soulworker-characters\/"\s*\/?>/);
});

test('SoulWorker catalog-summary.json, assets-index.json, and PNG previews maintain integrity', () => {
  const summaryPath = path.join(SW_DIR, 'data', 'catalog-summary.json');
  const indexPath = path.join(SW_DIR, 'data', 'assets-index.json');
  assert.ok(fs.existsSync(summaryPath), 'catalog-summary.json must exist');
  assert.ok(fs.existsSync(indexPath), 'assets-index.json must exist');

  const catalog = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
  const assetsIndex = JSON.parse(fs.readFileSync(indexPath, 'utf8'));

  assert.equal(catalog.characters.length, 6, 'Expected 6 playable character entries (PC_A..PC_F)');
  for (const code of ['PC_A', 'PC_B', 'PC_C', 'PC_D', 'PC_E', 'PC_F']) {
    const c = catalog.characters.find(x => x.id === code);
    assert.ok(c, `Missing character ${code}`);
    assert.ok(c.stats.totalFiles > 0, `${code} must have positive indexed file count`);
    assert.ok(c.portrait, `${code} should reference extracted portrait PNG`);
    const pBuf = fs.readFileSync(path.join(SW_DIR, c.portrait));
    assert.deepEqual([...pBuf.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], `${c.portrait} must be valid PNG`);
  }

  assert.equal(catalog.nprShaders.shaderSets.length, 27, 'Expected 27 ShaderSets.xml material presets');
  assert.ok(catalog.nprShaders.cellShadingEffects.length >= 20, 'Expected >= 20 SWCellShading effects');
  assert.ok(catalog.summary.onDiskAssetCount > 0, 'Expected on-disk assets tracked');
  assert.ok(catalog.summary.assetlibOnlyCount > 0, 'Expected assetlib-only entries tracked honestly');
  assert.equal(assetsIndex.rows.length, catalog.summary.totalCatalogedFiles);

  for (const prev of catalog.guiPreviews) {
    const abs = path.join(SW_DIR, prev.previewPath);
    assert.ok(fs.existsSync(abs), `Preview missing: ${prev.previewPath}`);
    const header = fs.readFileSync(abs).subarray(0, 4);
    assert.deepEqual([...header], [0x89, 0x50, 0x4e, 0x47], `Preview must be valid PNG: ${prev.previewPath}`);
  }

  for (const grp of catalog.groups) {
    if (!grp.preview) continue;
    const abs = path.join(SW_DIR, grp.preview);
    assert.ok(fs.existsSync(abs), `Group preview missing: ${grp.preview}`);
    const header = fs.readFileSync(abs).subarray(0, 4);
    const isPng = header[0] === 0x89 && header[1] === 0x50 && header[2] === 0x4e && header[3] === 0x47;
    const isJpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
    assert.ok(isPng || isJpeg, `Group preview must be valid PNG or JPEG: ${grp.preview}`);
  }
  assert.ok(Number.isInteger(catalog.summary.vforgeThumbnailDiskCount) && catalog.summary.vforgeThumbnailDiskCount >= 0);

  const groupCount = catalog.groups.length;
  for (const row of assetsIndex.rows) {
    assert.ok(Number.isInteger(row[0]) && row[0] >= 0 && row[0] < groupCount, `Invalid groupIdx: ${row[0]}`);
  }

  const thumbHeader = fs.readFileSync(path.join(SW_DIR, 'thumbnail.png')).subarray(0, 4);
  assert.deepEqual([...thumbHeader], [0x89, 0x50, 0x4e, 0x47], 'thumbnail.png must be valid PNG');
});

test('export.js builds valid JSON manifest, BOM RFC-4180 CSV, and PowerShell 5.1 copy script', async () => {
  const { buildSelectionManifest, buildSelectionCsv, buildPowerShellCopyScript } = await import(
    '../web/user/Experiments/soulworker-characters/export.js'
  );

  const groups = [
    { id: 'shader:ToonLUTs', domain: 'shader', character: 'COMMON', tier: 'Toon LUT', name: 'Toon LUT', availability: 'disk_only', totalCount: 1, onDiskCount: 1, assetlibOnlyCount: 0, diskBytes: 43832 },
    { id: 'player:PC_A', domain: 'player', character: 'PC_A', tier: 'Base', name: 'Haru "Base", A', availability: 'assetlib_only', totalCount: 1, onDiskCount: 0, assetlibOnlyCount: 1, diskBytes: 0 },
  ];
  const files = [
    { groupId: 'shader:ToonLUTs', domain: 'shader', character: 'COMMON', tier: 'Toon LUT', groupName: 'Toon LUT', path: 'Textures/ToonTexture.dds', assetType: 'Texture', availability: 'disk_only', diskBytes: 43832, shaders: '' },
    { groupId: 'player:PC_A', domain: 'player', character: 'PC_A', tier: 'Base', groupName: 'Haru "Base", A', path: 'Character/Player/PC_A/PC_A.model', assetType: 'Model', availability: 'assetlib_only', diskBytes: 0, shaders: 'SWCellShading.ShaderLib' },
  ];

  const manifest = buildSelectionManifest(groups, files, { sourceRoot: 'h:\\내 드라이브\\SoulWorker', categories: ['Texture', 'Model'] });
  assert.equal(manifest.summary.selectedGroupCount, 2);
  assert.equal(manifest.summary.fileCount, 2);
  assert.equal(manifest.summary.onDiskCount, 1);
  assert.equal(manifest.summary.assetlibOnlyCount, 1);
  assert.equal(manifest.summary.totalDiskBytes, 43832);

  const csv = buildSelectionCsv(files);
  assert.ok(csv.startsWith('\uFEFF'), 'CSV must start with UTF-8 BOM');
  assert.ok(csv.includes('"Haru ""Base"", A"'), 'CSV must double-escape quotes per RFC-4180');
  assert.ok(csv.includes('Textures/ToonTexture.dds'));

  const ps1 = buildPowerShellCopyScript(files, 'h:\\내 드라이브\\SoulWorker');
  assert.match(ps1, /param\(/);
  assert.match(ps1, /Textures\/ToonTexture\.dds/);
  assert.match(ps1, /Character\/Player\/PC_A\/PC_A\.model/);
  assert.match(ps1, /MISSING \/ assetlib_only/);
});

test('Cloud Run serveStatic serves /Experiments/soulworker-characters/ assets with HTTP 200', async t => {
  const staticRoot = fs.realpathSync(HUB_WEB_USER_DIR);
  const server = http.createServer((req, res) => {
    serveStatic(req, res, staticRoot, {
      publicOrigin: 'https://playhub-dev-2611.web.app',
      searchIndexingEnabled: false,
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));

  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  for (const route of [
    '/Experiments/soulworker-characters/',
    '/Experiments/soulworker-characters/style.css',
    '/Experiments/soulworker-characters/app.js',
    '/Experiments/soulworker-characters/export.js',
    '/Experiments/soulworker-characters/data/catalog-summary.json',
    '/Experiments/soulworker-characters/data/assets-index.json',
    '/Experiments/soulworker-characters/thumbnail.png',
    '/Experiments/soulworker-characters/previews/toon-texture.png',
    '/Experiments/soulworker-characters/previews/portrait-pc-a.png',
    '/Experiments/soulworker-characters/data/porting-report.json',
    '/Experiments/soulworker-characters/data/parity-report.json',
    '/Experiments/soulworker-characters/previews/viewer/viewer-character-npr.png',
    '/Experiments/soulworker-characters/previews/viewer/viewer-particles.png',
    '/Experiments/soulworker-characters/previews/viewer/viewer-cutscene.png',
    '/Experiments/soulworker-characters/previews/viewer/viewer-material-tuning.png',
    '/Experiments/soulworker-characters/previews/viewer/compare-vision-char.png',
    '/Experiments/soulworker-characters/previews/viewer/compare-godot-char.png',
    '/Experiments/soulworker-characters/previews/viewer/compare-godot-npr.png',
    '/Experiments/soulworker-characters/previews/viewer/compare-vision-magicball.png',
    '/Experiments/soulworker-characters/previews/viewer/compare-godot-magicball.png',
  ]) {
    const res = await fetch(`${base}${route}`);
    assert.equal(res.status, 200, `Expected HTTP 200 for ${route}, got ${res.status}`);
  }
});

test('vision-port.mjs math preserves det=+1 basis, continuity, and porting-report.json integrity', async () => {
  const {
    visionPosToGodot,
    godotPosToVision,
    visionNormalToGodot,
    visionQuatToGodot,
    enforceQuatContinuity,
    normalizeSkinWeights,
    buildGlbFromVisionModel,
    parseSoulWorkerFxTimelineXml,
  } = await import('../../forge/Projects/SoulWorker-ToonStudio/tools/vision-port.mjs');

  const p = [120, -45, 300];
  const g = visionPosToGodot(p);
  assert.deepEqual(g, [1.2, 3.0, 0.45]);
  const rt = godotPosToVision(g);
  assert.ok(Math.abs(rt[0] - p[0]) < 1e-6 && Math.abs(rt[1] - p[1]) < 1e-6 && Math.abs(rt[2] - p[2]) < 1e-6);

  const n = visionNormalToGodot([0, 0, 2]);
  assert.deepEqual(n, [0, 1, 0]);
  const q = visionQuatToGodot([0, 0, 0, 1]);
  assert.deepEqual(q, [0, 0, 0, 1]);
  const cont = enforceQuatContinuity([[0, 0, 0, 1], [0, 0, 0, -1]]);
  assert.ok(cont[1][3] > 0, 'Hemisphere continuity must flip antipodal quaternion');

  const sw = normalizeSkinWeights([0, 1, 99, 2], [2, 2, 0, 0], 5);
  assert.deepEqual(sw.indices, [0, 1, 4, 2]);
  const wSum = sw.weights.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(wSum - 1.0) < 1e-6);

  // Synthetic 2-bone skinned, 2-submesh glTF 2.0 export check
  const glb = buildGlbFromVisionModel({
    vertexCount: 4,
    indexCount: 6,
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
    uvs: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
    indices: new Uint32Array([0, 1, 2, 2, 1, 3]),
    materials: [{ name: 'Mat_Hair' }, { name: 'Mat_Body' }],
    submeshes: [
      { startIndex: 0, indexCount: 3, materialIndex: 0 },
      { startIndex: 3, indexCount: 3, materialIndex: 1 },
    ],
    bones: [
      { name: 'Root', parent: -1, localPos: [0, 0, 0], localQuat: [0, 0, 0, 1], invBindPos: [0, 0, 0], invBindQuat: [0, 0, 0, 1] },
      { name: 'Spine', parent: 0, localPos: [0, 0, 50], localQuat: [0, 0, 0, 1], invBindPos: [0, 0, -50], invBindQuat: [0, 0, 0, 1] },
    ],
    skinJoints: new Uint16Array([0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]),
    skinWeights: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]),
    boundsGodotM: { min: [0, 0, 0], max: [1, 1, 0] },
  }, { name: 'SkinnedMultiSubmesh' });
  const jsonLen = glb.readUInt32LE(12);
  const gltf = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8'));
  assert.equal(gltf.meshes[0].primitives.length, 2, 'Expected 2 submesh primitives');
  assert.ok(gltf.meshes[0].primitives[0].attributes.JOINTS_0 != null, 'Expected JOINTS_0');
  assert.ok(gltf.meshes[0].primitives[0].attributes.WEIGHTS_0 != null, 'Expected WEIGHTS_0');
  assert.equal(gltf.skins.length, 1, 'Expected 1 skin');
  assert.ok(gltf.skins[0].inverseBindMatrices != null, 'Expected inverseBindMatrices');
  assert.equal(gltf.skins[0].joints.length, 2, 'Expected 2 skin joints');

  // FX timeline XML parser check
  const tl = parseSoulWorkerFxTimelineXml(
    '<ClassName ClassName="PC_TEST"><Animation AnimationName="B_Skill_01"><Effect type="Particle" eventname="FX_Hit" filename="FXs/hit.xml" starttime="0.5" attachbone="Bip01 R Hand" offsetx="100" offsety="-50" offsetz="200"/></Animation></ClassName>',
    'FXs/PC_TEST.xml'
  );
  assert.equal(tl.className, 'PC_TEST');
  assert.equal(tl.animationCount, 1);
  assert.equal(tl.animations[0].events[0].attachBone, 'Bip01 R Hand');
  assert.equal(tl.animations[0].events[0].startTime, 0.5);
  assert.deepEqual(tl.animations[0].events[0].offsetGodotM, [1, 2, 0.5]);

  const report = JSON.parse(fs.readFileSync(path.join(SW_DIR, 'data', 'porting-report.json'), 'utf8'));
  assert.equal(report.checklist.length, 10);
  assert.ok(report.summary.portedModelsOk >= 6);
  assert.ok(report.summary.skinnedModelsOk >= 1);
  assert.ok(report.summary.visionSdkModelsOk >= 3);
  assert.ok(report.summary.materialPresetsCount === 27);
  assert.ok(report.summary.fxPresetsCount >= 6);
  assert.ok(report.summary.fxLayersCount >= 1);
  assert.ok(report.summary.fxTimelinesCount >= 5);
  assert.equal(report.visionSdkSpecVerified, true);

  const parity = JSON.parse(fs.readFileSync(path.join(SW_DIR, 'data', 'parity-report.json'), 'utf8'));
  assert.ok(parity.metrics?.characterParity, 'Expected characterParity metrics');
  assert.ok(parity.metrics?.magicBallParity, 'Expected magicBallParity metrics');
  assert.ok(parity.metrics.characterParity.bgDeltaRgb <= 1.0, 'Background RGB delta must be calibrated <= 1.0');
  assert.ok(parity.metrics.characterParity.visionFgLuma >= 40.0, 'Vision character capture must be lit full-color (visionFgLuma >= 40)');
  assert.ok(parity.metrics.characterParity.silhouetteIoU >= 0.75, 'Character 3/4 silhouette IoU must be >= 0.75');
  assert.ok(Math.abs(parity.metrics.characterParity.lumaDelta) <= 12.0, 'Character luma delta must be <= 12.0');
  assert.ok(parity.metrics.characterParity.rgbDelta <= 22.0, 'Character mean RGB delta must be <= 22.0');
  assert.ok(Math.abs(parity.metrics.magicBallParity.lumaDelta) <= 10.0, 'MagicBall luma delta must be calibrated <= 10');
  for (const fn of ['compare-vision-char.png', 'compare-godot-char.png', 'compare-godot-npr.png', 'compare-vision-magicball.png', 'compare-godot-magicball.png']) {
    const hdr = fs.readFileSync(path.join(SW_DIR, 'previews', 'viewer', fn)).subarray(0, 4);
    assert.deepEqual([...hdr], [0x89, 0x50, 0x4e, 0x47], `${fn} must be valid PNG`);
  }
});
