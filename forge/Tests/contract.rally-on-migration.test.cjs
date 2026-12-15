'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PlatformStore } = require('../Tools/platform-store.cjs');

const repoRoot = path.resolve(__dirname, '..', '..');
const forgeRoot = path.join(repoRoot, 'forge');

function listFilesRecursive(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFilesRecursive(full));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

test('Rally On PlayForge template loads cleanly in PlatformStore ready and guided modes', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'playforge-rally-on-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 }));
  const store = new PlatformStore(forgeRoot, tmp);

  const tpl = store.getTemplate('rally-on');
  assert.equal(tpl.id, 'rally-on');
  assert.equal(tpl.dimension, '3d');
  assert.ok(tpl.assetPaths.includes('assets/icon.svg'));
  assert.ok(tpl.assetPaths.includes('Maps/History/RallyPlayer.json'));

  const ready = store.createProject({ name: 'Rally On Ready', template: 'rally-on', mode: 'ready' });
  assert.match(ready.files['scenes/main.tscn'], /type="Node3D"/);
  assert.ok(ready.files['examples/tennis/main.gd']);
  assert.ok(ready.files['examples/tennis/singles.gd']);
  assert.ok(ready.files['examples/tennis/court.gd']);
  assert.ok(ready.files['examples/tennis/web/match.gd']);
  assert.ok(ready.files['addons/ball_simulator/simulation_ball.gd']);
  assert.ok(ready.files['addons/ball_simulator/ball_sim_params.gd']);
  assert.ok(ready.files['addons/ball_simulator/ball_snapshot.gd']);
  assert.ok(ready.files['addons/ball_simulator/ball_bounce.gd']);
  assert.ok(ready.files['addons/ball_simulator/ball_sim_target_result.gd']);
  assert.equal(ready.files['addons/ball_simulator/ball_simulator.gd'], undefined);

  const guided = store.createProject({ name: 'Rally On Guided', template: 'rally-on', mode: 'guided' });
  assert.match(guided.files['scenes/main.tscn'], /Node3D/);
  assert.equal(Object.keys(guided.files).filter((f) => f.endsWith('.gd')).length, 0);
});

test('ball_simulator addon stays strictly decoupled from game-demo logic and matches OVERDARE Sandbox API', () => {
  const tplDir = path.join(forgeRoot, 'Templates', 'rally-on');
  const addonDir = path.join(tplDir, 'addons', 'ball_simulator');
  assert.ok(!fs.existsSync(path.join(addonDir, 'ball_simulator.gd')), 'legacy tainted ball_simulator.gd must not exist');

  for (const rel of [
    'ball_simulator.gdextension',
    'ball_sim_params.gd',
    'ball_snapshot.gd',
    'ball_bounce.gd',
    'ball_sim_target_result.gd',
    'simulation_ball.gd',
    'web/ball_simulator.wasm',
    'web/ball_simulator_wasm_bridge.js',
    'native/include/ball_simulator/core/particle_solver.hpp',
    'native/src/core/particle_solver.cpp',
    'native/include/ball_simulator/core/ball_simulator_core.hpp',
    'native/src/core/ball_simulator_core.cpp',
    'native/include/ball_simulator/godot/ball_simulator_component_3d.hpp',
    'native/src/godot/ball_simulator_component_3d.cpp',
    'native/src/wasm/wasm_bridge.cpp',
    'native/tests/ball_simulator_core_tests.cpp',
  ]) {
    assert.ok(fs.existsSync(path.join(addonDir, rel)), `Missing addon file: ${rel}`);
  }

  const forbidden = /\b(rallyOn|rally_on|tennis|singles|CourtGround|TennisNet)\b|0\.914|6\.325|12\.65|0\.156/i;
  const textExts = new Set(['.gd', '.hpp', '.cpp', '.js', '.gdextension', '.md', '.txt', '.cfg']);
  for (const file of listFilesRecursive(addonDir)) {
    if (!textExts.has(path.extname(file).toLowerCase())) continue;
    const text = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(text, forbidden, `Game-demo leakage found in addon file: ${path.relative(repoRoot, file)}`);
  }

  const singlesSrc = fs.readFileSync(path.join(tplDir, 'examples', 'tennis', 'singles.gd'), 'utf8');
  assert.doesNotMatch(singlesSrc, /\bclass\s+Flight\b/, 'singles.gd must not implement a custom Flight integrator');
  assert.doesNotMatch(singlesSrc, /\bfunc\s+reference_path\b/, 'singles.gd must not implement a custom reference_path integrator');
  assert.match(singlesSrc, /simulation_ball\.gd/, 'singles.gd must consume SimulationBall API');
  assert.match(singlesSrc, /ball_sim_params\.gd/, 'singles.gd must tune physics through BallSimParams');
});

test('Rally On PlayHub web bundle and references migration artifacts are complete and valid', () => {
  const gameDir = path.join(repoRoot, 'games', 'forge-rally-on');
  const manifest = JSON.parse(fs.readFileSync(path.join(gameDir, 'game.manifest.json'), 'utf8'));
  assert.equal(manifest.id, 'forge-rally-on');
  assert.equal(manifest.entry, 'index.html');
  assert.equal(manifest.capabilities.webgl, true);
  assert.equal(manifest.capabilities.wasm, true);

  const requiredWebFiles = [
    'index.html',
    'page.js',
    'style.css',
    'godot.js',
    'godot.wasm',
    'godot.pck',
    'ball_simulator.wasm',
    'ball_simulator_wasm_bridge.js',
    'compare.html',
    'compare.css',
    'compare.js',
    'godot.audio.worklet.js',
    'godot.audio.position.worklet.js',
    'playhub-godot-shell.js',
    'assets/cover.png',
  ];
  for (const rel of requiredWebFiles) {
    const full = path.join(gameDir, 'Web', rel);
    assert.ok(fs.existsSync(full), `Missing Web bundle file: ${rel}`);
    assert.ok(fs.statSync(full).size > 0, `Empty Web bundle file: ${rel}`);
  }

  const indexHtml = fs.readFileSync(path.join(gameDir, 'Web', 'index.html'), 'utf8');
  assert.match(indexHtml, /playhub-godot-shell\.js/);
  assert.match(indexHtml, /ball_simulator_wasm_bridge\.js/);

  const pageJs = fs.readFileSync(path.join(gameDir, 'Web', 'page.js'), 'utf8');
  assert.match(pageJs, /BallSimulatorWasm\.init\('ball_simulator\.wasm'\)/);
  assert.doesNotMatch(pageJs, /ball_path|ballReady/, 'page.js must not host game-specific ball_path Wasm bridge');

  const compareHtml = fs.readFileSync(path.join(gameDir, 'Web', 'compare.html'), 'utf8');
  assert.match(compareHtml, /ball_simulator_wasm_bridge\.js/);
  assert.match(compareHtml, /compare\.js/);
  const compareJs = fs.readFileSync(path.join(gameDir, 'Web', 'compare.js'), 'utf8');
  assert.match(compareJs, /BallSimulatorWasm\.init\('ball_simulator\.wasm'\)/);
  assert.match(compareJs, /runBallSimCompat/);
  assert.match(compareJs, /runLegacyCompat/);
  assert.match(compareJs, /TC-01/);
  assert.match(compareJs, /TC-50/);
  const tcMatches = compareJs.match(/tc:\s*'TC-\d{2}'/g) || [];
  assert.equal(tcMatches.length, 50, `Expected 50 compatibility TCs in compare.js, got ${tcMatches.length}`);
  assert.match(compareJs, /네트 상단\/렛/, 'compare.js must include dedicated net-cord trickle & LET category');
  assert.match(compareJs, /runOriginalStats1000/, 'compare.js must include 1,000-shot original gameplay statistical parity benchmark');
  assert.match(compareJs, /runNetCordBandSweep/, 'compare.js must include net-cord height band sweep');
  const courtSrc = fs.readFileSync(path.join(forgeRoot, 'Templates', 'rally-on', 'examples', 'tennis', 'court.gd'), 'utf8');
  assert.match(courtSrc, /_add_beveled_tape_shape/, 'court.gd must build beveled 3D TennisNetTape collider');

  const catalog = JSON.parse(fs.readFileSync(path.join(repoRoot, 'games', 'catalog.json'), 'utf8'));
  const entry = catalog.entries.find((e) => e.id === 'forge-rally-on');
  assert.ok(entry, 'forge-rally-on must be registered in games/catalog.json');
  assert.equal(entry.path, 'forge-rally-on');

  const refDir = path.join(repoRoot, 'references', 'rally-on');
  for (const rel of [
    'ARCHITECTURE.md',
    'README.md',
    'logs/rally-pkg-ab.log',
    'logs/rally-pkg-match.log',
    'logs/rally-pkg-tests.log',
    'screenshots/rally-rally.png',
    'screenshots/rally-serve.png',
    'screenshots/rally-toss.png',
  ]) {
    assert.ok(fs.existsSync(path.join(refDir, rel)), `Missing reference artifact: ${rel}`);
  }
});
