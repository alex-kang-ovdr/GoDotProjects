'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PlatformStore } = require('../Tools/platform-store.cjs');

const repoRoot = path.resolve(__dirname, '..', '..');
const forgeRoot = path.join(repoRoot, 'forge');
const tplRoot = path.join(forgeRoot, 'Templates', 'super-smash');

test('SuperSmash template loads cleanly in PlatformStore ready and guided modes', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'playforge-super-smash-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 }));
  const store = new PlatformStore(forgeRoot, tmp);

  const tpl = store.getTemplate('super-smash');
  assert.equal(tpl.id, 'super-smash');
  assert.equal(tpl.dimension, '3d');
  assert.ok(tpl.assetPaths.includes('assets/icon.svg'));
  assert.ok(tpl.assetPaths.includes('data/weapons.json'));
  assert.ok(tpl.assetPaths.includes('data/combat_rules.json'));
  assert.ok(tpl.assetPaths.includes('data/stage.json'));

  const ready = store.createProject({ name: 'SuperSmash Ready', template: 'super-smash', mode: 'ready' });
  assert.match(ready.files['scenes/main.tscn'], /type="Node3D"/);
  assert.ok(ready.files['scripts/combat_sim.gd']);
  assert.ok(ready.files['scripts/fighter_rig.gd']);
  assert.ok(ready.files['addons/motion_studio_nm/provider.gd']);
  assert.ok(ready.files['addons/motion_studio_kawaii/provider.gd']);
  assert.ok(ready.files['addons/motion_studio_ezcloth/provider.gd']);

  const guided = store.createProject({ name: 'SuperSmash Guided', template: 'super-smash', mode: 'guided' });
  assert.equal(Object.keys(guided.files).filter((f) => f.endsWith('.gd')).length, 0, 'guided mode strips .gd files');
  for (const ap of tpl.assetPaths) {
    assert.ok(!/\.(gd|tscn|godot)$/.test(ap), `assetPath must not contain code/scene: ${ap}`);
    assert.equal(guided.files[ap], tpl.files[ap], `guided mode must keep ${ap}`);
  }
});

test('SuperSmash extracted data, MotionGraphs, and MotionStudio addons are intact', () => {
  const weapons = JSON.parse(fs.readFileSync(path.join(tplRoot, 'data', 'weapons.json'), 'utf8'));
  assert.equal(weapons.weaponCount, 13);
  assert.equal(weapons.weapons.length, 13);
  const keys = weapons.weapons.map((w) => w.key);
  for (const required of ['Fighter', 'SwordShield', 'Hammer', 'DualBlades', 'Spear', 'Rapier', 'DoubleBlades', 'Claymore', 'Staff', 'Bow', 'Pistol', 'Magic', 'Katana']) {
    assert.ok(keys.includes(required), `Missing weapon ${required}`);
  }

  const rules = JSON.parse(fs.readFileSync(path.join(tplRoot, 'data', 'combat_rules.json'), 'utf8'));
  assert.equal(rules.guard.chip_ratio, 0.08);
  assert.equal(rules.guard.max_meter, 40);
  assert.equal(rules.knockback.guard_break_slide_m, 0.925);
  assert.equal(rules.knockback.normal_slide_m, 0.36);

  const stage = JSON.parse(fs.readFileSync(path.join(tplRoot, 'data', 'stage.json'), 'utf8'));
  assert.equal(stage.platforms.length, 3);
  assert.equal(stage.islands.length, 4);

  for (const rel of [
    'data/motion_graphs/DuelImpact/graph.st.json',
    'data/motion_graphs/DuelImpact/graph.modifiers.json',
    'data/motion_graphs/KatanaEcho/graph.st.json',
    'addons/motion_studio_nm/plugin.cfg',
    'addons/motion_studio_kawaii/plugin.cfg',
    'addons/motion_studio_ezcloth/plugin.cfg',
  ]) {
    assert.ok(fs.existsSync(path.join(tplRoot, rel)), `Missing required file: ${rel}`);
  }
});
