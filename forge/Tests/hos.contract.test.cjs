'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const TEMPLATE_DIR = path.resolve(__dirname, '../Templates/hos');

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(TEMPLATE_DIR, rel), 'utf8'));
}

test('hos template metadata, project.godot, showcase.json, and games/forge-hos Web export satisfy PlayForge contract', () => {
  const meta = readJson('metadata.json');
  assert.equal(meta.id, 'hos');
  assert.equal(meta.dimension, '3d');
  assert.ok(fs.existsSync(path.join(TEMPLATE_DIR, 'project.godot')));
  assert.ok(fs.existsSync(path.join(TEMPLATE_DIR, 'scenes/main.tscn')));
  assert.ok(fs.existsSync(path.join(TEMPLATE_DIR, 'tests/hos_sim_smoke.gd')));
  assert.ok(fs.existsSync(path.join(TEMPLATE_DIR, 'export_presets.cfg')));
  const showcase = readJson('showcase.json');
  assert.equal(showcase.schemaVersion, 3);
  assert.ok(Array.isArray(showcase.cues) && showcase.cues.length >= 4);
  for (const rel of meta.assetPaths) {
    assert.ok(fs.existsSync(path.join(TEMPLATE_DIR, rel)), `Missing assetPath: ${rel}`);
  }
  const gameDir = path.resolve(__dirname, '../../games/forge-hos');
  const gameManifest = JSON.parse(fs.readFileSync(path.join(gameDir, 'game.manifest.json'), 'utf8'));
  assert.equal(gameManifest.id, 'forge-hos');
  assert.equal(gameManifest.slug, 'forge-hos');
  assert.equal(gameManifest.entry, 'index.html');
  assert.equal(gameManifest.save?.enabled, true);
  assert.ok(Array.isArray(gameManifest.supportedLocales) && gameManifest.supportedLocales.length === 8);
  assert.ok(fs.existsSync(path.join(gameDir, 'Web/index.html')));
  assert.ok(fs.existsSync(path.join(gameDir, 'Web/index.pck')));
  assert.ok(fs.existsSync(path.join(gameDir, 'Web/index.wasm')));
  assert.ok(fs.existsSync(path.join(gameDir, 'Web/playhub-godot-shell.js')));
  const catalog = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../games/catalog.json'), 'utf8'));
  const catEntry = (catalog.entries || []).find(e => e.id === 'forge-hos');
  assert.ok(catEntry && catEntry.enabled === true && catEntry.path === 'forge-hos', 'forge-hos must be registered in games/catalog.json');
});

test('hos match_rules.json preserves HotS 2.57.1.98785 extracted balance invariants', () => {
  const rules = readJson('data/match_rules.json');
  assert.equal(rules.sourceBuild, '2.57.1.98785');
  assert.equal(rules.timers.openGatesDelay, 35.0);
  assert.equal(rules.timers.minionWaveInterval, 30.0);
  assert.equal(rules.timers.scalingInterval, 60.0);
  assert.equal(rules.timers.maxScalingTicks, 60);
  assert.equal(rules.xp.trickleBasePerSec, 23.0);
  assert.equal(rules.xp.trickleTownHallBonus, 0.20);
  assert.equal(rules.xp.heroKillBasePerLevel, 50.0);
  assert.equal(rules.xp.heroKillLevelModifier, 5);
  assert.equal(rules.xp.xpCurveDelta.length, 30);
  assert.equal(rules.xp.xpCurveDelta[1], 2010);
  assert.equal(rules.xp.xpCurveDelta[29], 28000);
  assert.equal(rules.deathTimers.length, 30);
  assert.equal(rules.deathTimers[0], 15.0);
  assert.equal(rules.deathTimers[29], 70.0);
  assert.deepEqual(rules.talentTierLevels, [1, 4, 7, 10, 13, 16, 20]);
  assert.equal(rules.combat.heroBaseMovementSpeed, 4.8398);
  assert.equal(rules.combat.armorMinCap, -75.0);
  assert.equal(rules.combat.armorMaxCap, 75.0);
  assert.equal(rules.combat.maxVitalForFractionalDamage, 3651.0);
  assert.equal(rules.combat.fountainCooldown, 120.0);
  assert.equal(rules.camera.fovDeg, 27.8);
  assert.equal(rules.camera.distance, 34.0);
  assert.equal(rules.camera.pitchDeg, 56.0);
});

test('hos heroes.json covers all 6 ExpandedRoles and battleground_v1.json defines symmetric 2-lane map', () => {
  const heroesDoc = readJson('data/heroes.json');
  assert.equal(heroesDoc.heroes.length, 6);
  const roles = new Set(heroesDoc.heroes.map(h => h.role));
  for (const r of ['Tank', 'Bruiser', 'MeleeAssassin', 'RangedAssassin', 'Healer', 'Support']) {
    assert.ok(roles.has(r), `Missing hero role: ${r}`);
  }
  for (const h of heroesDoc.heroes) {
    for (const slot of ['Q', 'W', 'E', 'R']) {
      assert.ok(h.abilities && h.abilities[slot], `Hero ${h.id} missing ability ${slot}`);
    }
    const tiers = new Set((h.talents || []).map(t => t.tier));
    assert.equal(tiers.size, 7, `Hero ${h.id} must have talents across all 7 tiers`);
  }

  const bg = readJson('data/battleground_v1.json');
  assert.equal(bg.lanes.length, 2);
  assert.equal(bg.structures.length, 22);
  assert.equal(bg.mercCamps.length, 4);
  assert.equal(bg.structureTemplates.core.hp, 14000.0);
  assert.equal(bg.structureTemplates.core.shield, 7000.0);
  assert.equal(bg.structureTemplates.fort.hp, 17380.0);
  assert.equal(bg.structureTemplates.keep.hp, 22550.0);
  assert.equal(bg.objective.previewDelay, 30.0);
});
