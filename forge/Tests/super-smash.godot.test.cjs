'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..', '..');
const tplRoot = path.join(repoRoot, 'forge', 'Templates', 'super-smash');

function resolveGodotBinary() {
  const candidates = [
    process.env.GODOT_BIN,
    'D:\\Github\\GoDot-Engine\\Godot_v4.7.2-stable_win64_console.exe',
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

const godotBin = resolveGodotBinary();

test('SuperSmash headless verification suite passes all combat, guard, determinism, and MotionStudio assertions', {
  skip: godotBin ? false : 'Godot 4.7.2 console binary not found',
}, () => {
  const res = spawnSync(godotBin, [
    '--headless',
    '--fixed-fps', '60',
    '--path', tplRoot,
    '--script', 'res://tests/verify_supersmash.gd',
  ], { encoding: 'utf8', timeout: 60000 });
  const out = `${res.stdout || ''}\n${res.stderr || ''}`;
  assert.equal(res.status, 0, `verify_supersmash.gd failed:\n${out}`);
  assert.match(out, /SUPERSMASH_VERIFY_OK/, `Missing SUPERSMASH_VERIFY_OK:\n${out}`);
  assert.doesNotMatch(out, /SCRIPT ERROR:|Parse Error:|Assertion failed/, `Script error found:\n${out}`);
});

test('SuperSmash main.tscn boots cleanly in Godot headless', {
  skip: godotBin ? false : 'Godot 4.7.2 console binary not found',
}, () => {
  const res = spawnSync(godotBin, [
    '--headless',
    '--path', tplRoot,
    '--quit-after', '30',
  ], { encoding: 'utf8', timeout: 60000 });
  const out = `${res.stdout || ''}\n${res.stderr || ''}`;
  assert.equal(res.status, 0, `main.tscn boot failed:\n${out}`);
  assert.doesNotMatch(out, /SCRIPT ERROR:|Parse Error:|Assertion failed/, `Boot error found:\n${out}`);
});
