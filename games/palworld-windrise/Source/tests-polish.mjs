/**
 * Visual, Staging, Audio, and VFX Polish regression checks.
 * Run: node games/palworld-windrise/Source/tests-polish.mjs
 */
import assert from 'node:assert/strict';
import * as THREE from '../Web/vendor/three.module.js';
import { createPalAudio, SFX_CATALOG, BGM_TRACKS, BGM_INSTRUMENTS, BGM_SCENES, BGM_LAYERS, BGM_EQ_BANDS } from '../Web/audio.js';
import { createEffects } from '../Web/effects.js';
import { createWorld, computeAtmosphereState } from '../Web/world.js';
import { freshState, loadState, SAVE_KEY, zoneAt, WINDRISE_ZONES } from '../Web/game-data.js';
import { createPal, disposePal } from '../Web/models.js';
import { PAL_BY_ID } from '../Web/pal-catalog.js';
import { getPalModelProfile } from '../Web/pal-model-profiles.js';
import {
  savePalOverride,
  loadPalOverrides,
  deletePalOverride,
  applyPalMetadataOverride,
  applyPalProfileOverride,
  saveSfxOverrides,
  loadSfxOverrides,
  clearSfxOverrides,
  defaultSfxOverrides,
  saveUserSfxDefaults,
  hasUserSfxDefaults,
  clearUserSfxDefaults,
  getEffectiveSfxDefaults,
} from '../Web/studio-store.js';

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push({ name, status: 'passed' });
    console.log('PASS ' + name);
  } catch (error) {
    results.push({ name, status: 'failed', error: error.message });
    console.error('FAIL ' + name + '\n' + error.stack);
  }
}

test('PalSFX v3.0 Acoustic Remaster supports all 47 cues, spatial culling, cooldowns, 3-stage wobble, and adaptive BGM', () => {
  const audio = createPalAudio({ sound: true, bgm: true, sfxVolume: 0.8, reverb: 0.28, ignoreStoredOverrides: true });
  assert.equal(audio.getStats().engineVersion, '3.0-acoustic-remaster');
  assert.equal(SFX_CATALOG.length, 47, 'SFX_CATALOG must expose all 47 remastered cues');
  const cues = SFX_CATALOG.map(c => c.id);
  for (const cue of cues) {
    assert.equal(audio.play(cue, { speciesId: 'dragon', stage: 2, surface: 'grass', bypassCooldown: true }), true, `cue ${cue} must play cleanly`);
  }
  // Test all 3 surfaces, 3 wobble stages, and distinct Pal vocal archetypes
  for (const surface of ['grass', 'path', 'sand']) {
    assert.equal(audio.play('step', { surface, bypassCooldown: true }), true);
  }
  for (const stage of [0, 1, 2]) {
    assert.equal(audio.play('captureWobble', { stage, bypassCooldown: true }), true);
  }
  for (const speciesId of ['wool', 'fox', 'dragon', 'frostallion']) {
    assert.equal(audio.play('palChirp', { speciesId, bypassCooldown: true }), true);
  }
  const beforeCooldown = audio.getStats().culledCooldown;
  assert.equal(audio.play('step'), false, 'Rapid duplicate step within cooldown must be culled');
  assert.ok(audio.getStats().culledCooldown > beforeCooldown);

  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 2, 10);
  camera.updateMatrixWorld(true);
  assert.equal(audio.playAt('wood', new THREE.Vector3(2, 1, 8), camera), true, 'Nearby 3D spatial cue must play');
  const beforeDist = audio.getStats().culledDistance;
  assert.equal(audio.playAt('wood', new THREE.Vector3(0, 1, -90), camera), false, 'Far sound >44m must be culled');
  assert.ok(audio.getStats().culledDistance > beforeDist);

  audio.update(0.1, { worldTime: 0.5, bossActive: true, nearCoast: 0.6, zone: 'sanctum' });
  assert.equal(audio.getStats().bgmMode, 'boss');
  assert.equal(audio.getStats().bgmScene, 'boss');
  assert.equal(audio.getStats().bgmStyle, 'modern-zelda-impressionist-orchestra');
  assert.equal(BGM_SCENES.length, 5, 'Modern Zelda BGM exposes all 5 adaptive scenes');

  audio.update(0.1, { worldTime: 0.45, bossActive: false, nearCoast: 0.2, zone: 'meadow' });
  assert.equal(audio.getStats().bgmMode, 'explore');
  assert.equal(audio.getStats().bgmScene, 'day');

  audio.update(0.1, { worldTime: 0.72, bossActive: false, nearCoast: 0.2, zone: 'meadow' });
  assert.equal(audio.getStats().bgmScene, 'sunset');

  audio.update(0.1, { worldTime: 0.45, bossActive: false, nearCoast: 0.2, zone: 'ruins' });
  assert.equal(audio.getStats().bgmScene, 'sky');

  audio.update(0.1, { worldTime: 0.9, bossActive: false, nearCoast: 0.2, zone: 'meadow' });
  assert.equal(audio.getStats().bgmMode, 'explore');
  assert.equal(audio.getStats().bgmScene, 'night');
  assert.equal(audio.triggerNextBgmPhrase('day'), true);

  // Verify 7-stem BGM instrument layers (Mute/Solo/Gain) & 5-band Equalizer API + persistence
  assert.equal(BGM_LAYERS.length, 7, 'BGM mixer must expose 7 instrument layers');
  assert.equal(BGM_EQ_BANDS.length, 5, 'BGM equalizer must expose 5 frequency bands');
  assert.equal(audio.setBgmLayer('piano', { solo: true, gain: 1.3 }), true);
  assert.deepEqual(audio.getStats().bgmActiveLayers, ['piano'], 'Soloing piano must isolate only piano layer');
  assert.equal(audio.setBgmLayer('piano', { solo: false }), true);
  assert.equal(audio.setBgmLayer('perc', { enabled: false }), true);
  assert.equal(audio.getStats().bgmActiveLayers.includes('perc'), false, 'Muted perc layer must be excluded');
  assert.equal(audio.setBgmEq({ enabled: true, bands: { sub: 6, air: -4 } }), true);
  assert.equal(audio.getBgmMix().eq.bands.sub, 6);
  const eqCurve = audio.getBgmEqCurve([80, 1000, 9000]);
  assert.ok(eqCurve[0] > 2.0 && eqCurve[2] < -1.0, 'EQ frequency response curve must reflect sub boost and air cut');
  assert.equal(audio.setBgmEq({ enabled: false }), true);
  assert.equal(audio.getBgmEqCurve([80, 1000, 9000])[0], 0, 'Bypassed EQ must output flat 0dB curve');
  assert.equal(audio.setBgmSpace({ reverb: 0.82, preDelayMs: 52, width: 1.35, warmth: 0.78 }), true);
  const spAfter = audio.getBgmMix().space;
  assert.equal(spAfter.reverb, 0.82);
  assert.equal(spAfter.preDelayMs, 52);
  assert.equal(spAfter.width, 1.35);
  assert.equal(spAfter.warmth, 0.78);

  // Verify all 3 preserved BGM tracks, nature accents toggle, and 16 swappable instruments (12 melodic + 4 perc)
  assert.equal(BGM_TRACKS.length, 3, 'All 3 BGM tracks (zelda, windrise-orchestra, windrise-classic) must be preserved');
  assert.equal(BGM_INSTRUMENTS.length, 16, '16 swappable acoustic instruments (12 melodic + 4 perc) must be exposed');
  for (const tr of ['windrise-orchestra', 'windrise-classic', 'zelda']) {
    assert.equal(audio.setBgmTrack(tr), true);
    assert.equal(audio.getStats().bgmTrack, tr);
    assert.equal(audio.triggerNextBgmPhrase('day'), true);
    assert.equal(audio.triggerNextBgmPhrase('boss'), true);
  }
  assert.equal(audio.setBgmTrack('invalid-track'), false);
  assert.equal(audio.setBgmNatureAccents(false), true);
  assert.equal(audio.getStats().bgmNatureAccents, false);
  assert.equal(audio.setBgmNatureAccents(true), true);
  assert.equal(audio.setBgmLayer('piano', { instrument: 'ocarina' }), true);
  assert.equal(audio.getBgmMix().layers.piano.instrument, 'ocarina');
  // Mismatched kind (perc instrument on melodic layer) must be ignored cleanly
  assert.equal(audio.setBgmLayer('piano', { instrument: 'timpani' }), true);
  assert.equal(audio.getBgmMix().layers.piano.instrument, 'ocarina');
  assert.equal(audio.setBgmLayer('perc', { instrument: 'timpani' }), true);
  assert.equal(audio.getBgmMix().layers.perc.instrument, 'timpani');

  audio.configure({ sound: false, bgm: false, sfxVolume: 0.5, reverb: 0.1 });
  assert.equal(audio.play('success'), false, 'Muted audio must not play');
  assert.deepEqual(audio.settings().sound, false);
  assert.deepEqual(audio.settings().bgm, false);
});

test('effects.js polish staging FX + dynamic impact light obey pool limits and fully expire', () => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const fx = createEffects(scene, { limit: 180, quality: 'high' });
  const group = scene.children.find(n => n.name === 'Combat and capture FX');
  const impactLight = scene.children.find(n => n.name === 'FX dynamic impact light');
  assert.ok(group && impactLight && impactLight.isPointLight, 'Impact light must live on scene outside FX group');
  assert.equal(group.children.filter(n => n.isPoints).length, 2, 'FX group keeps exact 2 Points buffers');

  const a = new THREE.Vector3(1, 1, 2), b = new THREE.Vector3(3, 2, -2), dir = new THREE.Vector3(0, 0, -1);
  const orig = [a.toArray(), b.toArray(), dir.toArray()];

  const calls = [
    () => fx.captureVortex(a, b, 0.4),
    () => fx.capturePulse(b, 0),
    () => fx.capturePulse(b, 1),
    () => fx.captureSuccess(b, 1.1),
    () => fx.summonBeam(a, b, 0x70f7ff),
    () => fx.levelUp(a),
    () => fx.bossAura(b, 2.8),
    () => fx.dodgeStreak(a, dir),
    () => fx.workSpark(a, 'watering'),
    () => fx.workSpark(a, 'mining'),
    () => fx.critSpark(b, 0xffd066),
  ];

  for (const fn of calls) {
    fx.clear();
    fn();
    assert.ok(fx.count > 0 && fx.count <= 180, 'Polish FX emits bounded items');
    assert.deepEqual([a.toArray(), b.toArray(), dir.toArray()], orig, 'Caller vectors must never be mutated');
    assert.ok(group.children.length <= 74, 'FX group children remain <= 74');
    for (let i = 0; i < 150; i++) fx.update(1 / 60, camera);
    assert.equal(fx.count, 0, 'Polish FX must fully expire within 150 frames');
    assert.equal(fx.lightIntensity, 0, 'Dynamic impact light must decay to 0');
  }

  fx.critSpark(b, 0xffd066);
  assert.ok(fx.lightIntensity > 0, 'Impact light must flash on critical hit');
  fx.clear();
  assert.equal(fx.lightIntensity, 0, 'clear() must reset dynamic impact light');
});

test('world.js sky dome, 4-phase atmosphere keyframes, motes, wind ribbons, and sanctum update cleanly', () => {
  const scene = new THREE.Scene();
  const sunlight = new THREE.DirectionalLight(0xfff1dc, 2.5);
  const ambient = new THREE.HemisphereLight(0xcee7ff, 0x526f44, 1.7);
  const rimLight = new THREE.DirectionalLight(0xa6ecff, 0.65);
  scene.add(sunlight, ambient, rimLight);

  const world = createWorld(scene);
  assert.equal(world.resources.length, 49, 'Resource placement count must stay exact 49');
  const dome = scene.children.find(n => n.name === 'Atmospheric sky dome');
  const motes = scene.children.find(n => n.name === 'Windrise atmospheric motes');
  const ribbons = scene.children.find(n => n.name === 'Meadow wind ribbons');
  assert.ok(dome && motes && ribbons, 'Sky dome, atmospheric motes, and wind ribbons must exist in scene');

  for (const [t, expected] of [[0.26, 'dawn'], [0.46, 'day'], [0.74, 'sunset'], [0.95, 'night']]) {
    const st = computeAtmosphereState(t);
    assert.equal(st.phase, expected, `worldTime ${t} must resolve to ${expected}`);
    assert.ok(Number.isFinite(st.sunIntensity) && st.sunDir.length() > 0.99);
    world.update(10 + t * 5, 1 / 60, { worldTime: t, sunlight, ambient, rimLight, playerPos: new THREE.Vector3(2, 1, 10), atmosphereEnabled: true });
    assert.equal(world.getAtmosphere().phase, expected);
  }
  world.update(15, 1 / 60, { worldTime: 0.45, sunlight, ambient, rimLight, playerPos: new THREE.Vector3(0, 1, 12), atmosphereEnabled: false });
  assert.equal(motes.visible, false);
  assert.equal(ribbons.visible, false);
});

test('game-data.js preserves v1 save migration and resolves all 5 Windrise island zones', () => {
  const fresh = freshState();
  assert.equal(fresh.options.bgm, true);
  assert.equal(fresh.options.atmosphere, true);
  assert.ok(fresh.options.sfxVolume > 0 && fresh.options.reverb > 0);

  // Older v1 save lacking new audio/atmosphere keys must cleanly inherit defaults
  const legacySave = JSON.stringify({ version: 1, options: { sound: false, quality: 'high' } });
  const loaded = loadState({ getItem: key => key === SAVE_KEY ? legacySave : null });
  assert.equal(loaded.options.sound, false);
  assert.equal(loaded.options.quality, 'high');
  assert.equal(loaded.options.bgm, true);
  assert.equal(loaded.options.atmosphere, true);

  assert.equal(WINDRISE_ZONES.length, 5);
  assert.equal(zoneAt(28, -33).id, 'sanctum');
  assert.equal(zoneAt(-3, -25).id, 'ruins');
  assert.equal(zoneAt(-31, -29).id, 'spire');
  assert.equal(zoneAt(52, 0).id, 'coast');
  assert.equal(zoneAt(0, 12).id, 'meadow');
});

test('studio-store.js + models.js custom Pal overrides & Sound Studio per-cue/synth APIs work cleanly', () => {
  const mem = new Map();
  const mockStorage = {
    getItem: k => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: k => mem.delete(k),
  };

  // Pal override save, apply, custom 3D model build (both procedural & legacy->procedural swap)
  assert.equal(savePalOverride('wool', {
    name: '황금 도로롱',
    elements: ['fire', 'dragon'],
    hp: 320,
    speed: 3.2,
    size: 1.35,
    workLevels: { kindling: 3, transport: 2 },
    profile: { family: 'dragon', palette: [0xf5c851, 0xfff5cc, 0x6ef0ff, 0x5e4219], wings: 'dragon', horns: 'curved' },
  }, mockStorage), true);
  const loadedPals = loadPalOverrides(mockStorage);
  assert.equal(loadedPals.wool.name, '황금 도로롱');
  const mergedMeta = applyPalMetadataOverride(PAL_BY_ID.get('wool'), loadedPals.wool);
  assert.equal(mergedMeta.hp, 320);
  assert.equal(mergedMeta.element, '화염 · 용');
  assert.deepEqual(mergedMeta.workTypes, ['kindling', 'transport']);

  const mergedProf = applyPalProfileOverride(getPalModelProfile('wool'), loadedPals.wool);
  assert.equal(mergedProf.family, 'dragon');
  assert.equal(mergedProf.legacy, undefined);
  const customMesh = createPal('wool', { profileOverride: mergedProf, sizeOverride: 1.35, ignoreStoredOverride: true });
  assert.equal(customMesh.userData.family, 'dragon');
  disposePal(customMesh);

  // Legacy palette tint stays intact when family remains legacy
  const legacyTinted = createPal('fox', { profileOverride: { palette: [0x3b9ee0, 0xe8f9ff, 0x62e5f5, 0x1a4470] }, ignoreStoredOverride: true });
  assert.equal(legacyTinted.userData.family, 'firefox');
  disposePal(legacyTinted);

  deletePalOverride('wool', mockStorage);
  assert.equal(loadPalOverrides(mockStorage).wool, undefined);

  // Sound Studio catalog, per-cue overrides, mute & custom synth playback
  assert.ok(SFX_CATALOG.length >= 40, 'Expanded PalSFX Studio catalog exposes all game cues');
  const sfxCfg = defaultSfxOverrides();
  sfxCfg.master.reverb = 0.42;
  sfxCfg.cues.fire = { gain: 1.4, pitch: 1.15, decay: 1.2, muted: false };
  sfxCfg.cues.ui = { muted: true };
  assert.equal(saveSfxOverrides(sfxCfg, mockStorage), true);
  const restoredSfx = loadSfxOverrides(mockStorage);
  assert.equal(restoredSfx.master.reverb, 0.42);
  assert.equal(restoredSfx.cues.fire.pitch, 1.15);

  // Legacy v1 square-wave customSynth must automatically sanitize to non-8-bit triangle
  mockStorage.setItem('palworld-windrise-custom-sfx-v1', JSON.stringify({
    version: 1,
    customSynth: { tone1: { enabled: true, type: 'square', f1: 440, f2: 220 } },
  }));
  const migratedSfx = loadSfxOverrides(mockStorage);
  assert.equal(migratedSfx.customSynth.tone1.type, 'triangle', 'Legacy square wave must migrate to triangle');
  assert.equal(migratedSfx.customSynth.noise.bank, 'pink', 'Legacy customSynth must inherit organic noise bank');

  const audio = createPalAudio({ sound: true, bgm: false, ignoreStoredOverrides: true });
  audio.configure({ cues: restoredSfx.cues });
  assert.equal(audio.play('fire'), true);
  assert.equal(audio.play('ui'), false, 'Per-cue muted sound must not play');
  assert.equal(audio.playSynthSpec(restoredSfx.customSynth), true, 'Custom 4-layer acoustic synth spec plays cleanly');

  // User "Save as Default" baseline persistence & factory reset round-trip
  assert.equal(hasUserSfxDefaults(mockStorage), false);
  const myDefault = defaultSfxOverrides();
  myDefault.bgmMix.track = 'windrise-classic';
  myDefault.bgmMix.layers.piano.instrument = 'acousticGuitar';
  myDefault.bgmMix.space.reverb = 0.74;
  myDefault.bgmMix.eq.bands.sub = 4.5;
  assert.equal(saveUserSfxDefaults(myDefault, mockStorage), true);
  assert.equal(hasUserSfxDefaults(mockStorage), true);
  clearSfxOverrides(mockStorage);
  const fromUserDefault = loadSfxOverrides(mockStorage);
  assert.equal(fromUserDefault.bgmMix.track, 'windrise-classic');
  assert.equal(fromUserDefault.bgmMix.layers.piano.instrument, 'acousticGuitar');
  assert.equal(fromUserDefault.bgmMix.space.reverb, 0.74);
  assert.equal(fromUserDefault.bgmMix.eq.bands.sub, 4.5);
  assert.equal(getEffectiveSfxDefaults(mockStorage).bgmMix.track, 'windrise-classic');
  assert.equal(clearUserSfxDefaults(mockStorage), true);
  assert.equal(hasUserSfxDefaults(mockStorage), false);
  assert.equal(getEffectiveSfxDefaults(mockStorage).bgmMix.track, 'zelda');
});

console.log(JSON.stringify({
  scope: 'Palworld Windrise v1.2 polish unit validation',
  passed: results.filter(r => r.status === 'passed').length,
  failed: results.filter(r => r.status === 'failed').length,
  results,
}, null, 2));
if (results.some(r => r.status === 'failed')) process.exitCode = 1;
