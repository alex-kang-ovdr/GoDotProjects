'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { NativeRuntime } = require('../Tools/native-runtime.cjs');

const forgeRoot = path.resolve(__dirname, '..');
const templateDir = path.join(forgeRoot, 'Templates', 'rally-on');
const engine = NativeRuntime.availability(forgeRoot);

test('Rally On Godot template passes headless rules, motion rig, serve flight, and highlight verification', {
  skip: engine.available ? false : engine.error || 'Godot editor unavailable',
}, (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'playforge-rally-on-godot-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 }));
  const env = {
    ...process.env,
    APPDATA: tmp,
    LOCALAPPDATA: tmp,
    HOME: tmp,
    XDG_DATA_HOME: tmp,
    XDG_CONFIG_HOME: tmp,
    XDG_CACHE_HOME: tmp,
  };

  const run = spawnSync(engine.executable, ['--headless', '--path', templateDir, '--script', 'res://tests/rally_on_verify.gd'], {
    env,
    encoding: 'utf8',
    timeout: 60000,
    windowsHide: true,
  });
  const out = (run.stdout || '') + (run.stderr || '');
  assert.ifError(run.error);
  assert.equal(run.status, 0, `rally_on_verify.gd failed:\n${out}`);
  assert.doesNotMatch(out, /SCRIPT ERROR:|Parse Error:|ERROR:/, `Unexpected Godot error:\n${out}`);

  const match = /RALLY_ON_TEST_RESULT\s+(\{.*\})/.exec(out);
  assert.ok(match, `Missing RALLY_ON_TEST_RESULT:\n${out}`);
  const summary = JSON.parse(match[1]);
  assert.equal(summary.failed, 0, out);
  assert.ok(summary.passed >= 12, out);
  assert.equal(summary.checks, 6, out);
  assert.equal(summary.backend, 'BallSimulatorComponent3D', out);
  assert.ok(summary.highlight_frames > 0, out);
});
