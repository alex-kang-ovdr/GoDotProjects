'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { NativeRuntime } = require('../Tools/native-runtime.cjs');

const forgeRoot = path.resolve(__dirname, '..');
const templateDir = path.join(forgeRoot, 'Templates/hos');

function resolveGodot() {
  const avail = NativeRuntime.availability(forgeRoot);
  if (avail.available && avail.executable) return avail.executable;
  const fallback = 'D:\\Github\\GoDot-Engine\\Godot_v4.7.2-stable_win64_console.exe';
  if (fs.existsSync(fallback)) return fallback;
  return null;
}

const godotBin = resolveGodot();

test('hos 3D MOBA template passes Godot 4.7 headless simulation, combat, XP, objective, and win-condition smoke test', {
  skip: godotBin ? false : 'Godot 4.7 binary unavailable',
}, t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'playforge-hos-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));

  const env = {
    ...process.env,
    APPDATA: temp,
    LOCALAPPDATA: temp,
    HOME: temp,
    XDG_DATA_HOME: temp,
    XDG_CONFIG_HOME: temp,
    XDG_CACHE_HOME: temp,
  };

  function run(args, label) {
    const res = spawnSync(godotBin, ['--headless', '--path', templateDir, ...args], {
      env,
      encoding: 'utf8',
      timeout: 90000,
      windowsHide: true,
    });
    const log = (res.stdout || '') + (res.stderr || '');
    assert.ifError(res.error);
    assert.equal(res.status, 0, `${label} exited ${res.status}:\n${log}`);
    assert.doesNotMatch(log, /SCRIPT ERROR:|Parse Error:|ASSERTION FAILED:/, log);
    return log;
  }

  run(['--editor', '--import'], 'import');
  const out = run(['--script', 'res://tests/hos_sim_smoke.gd'], 'sim-smoke');
  assert.match(out, /HOS_SIM_SMOKE_OK/);
});
