import * as THREE from './vendor/three.module.js';
import { PAL_CATALOG, PAL_BY_ID } from './pal-catalog.js';
import { getPalModelProfile, PAL_MODEL_FAMILIES } from './pal-model-profiles.js';
import { createPal, animatePal, disposePal } from './models.js';
import { getPalSkill } from './pal-skills.js';
import { createEffects } from './effects.js';
import { createPalAudio } from './audio.js';
import {
  WORK_LABELS,
  ELEMENT_LABELS,
  loadPalOverrides,
  savePalOverride,
  deletePalOverride,
  applyPalMetadataOverride,
  applyPalProfileOverride,
  formatElementLabel,
  formatWorkSummary,
} from './studio-store.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const toHex = n => '#' + (Number(n) & 0xffffff).toString(16).padStart(6, '0');
const fromHex = s => parseInt(String(s || '#ffffff').replace('#', ''), 16) & 0xffffff;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const PART_OPTIONS = {
  face: ['cute', 'canine', 'cat', 'long', 'angry', 'dot', 'beak', 'duck', 'toucan', 'owl', 'frog', 'snout', 'shark', 'toothy', 'grin', 'tongue', 'mask', 'panda', 'trunk', 'heart', 'cyclops', 'eye', 'whiteeyes', 'flat', 'bug', 'plague'],
  ears: ['none', 'fox', 'cat', 'rabbit', 'round', 'drop', 'leaf', 'fin', 'bat', 'long', 'small', 'fan', 'antenna', 'jackal'],
  horns: ['', 'small', 'long', 'curved', 'ram', 'antler', 'iceantler', 'tusk', 'beetle', 'crescent', 'single', 'crystal', 'bolt', 'blade'],
  crest: ['', 'tuft', 'flame', 'leaf', 'fin', 'feather', 'spikes', 'bolt', 'comb', 'clover', 'fan', 'hood', 'palm', 'water'],
  wings: ['', 'feather', 'dragon', 'bat', 'butterfly', 'insect', 'flipper', 'fin', 'ray', 'leaf', 'shell'],
  tail: ['', 'fox', 'cat', 'dragon', 'plush', 'curled', 'wolf', 'short', 'thin', 'leaf', 'flame', 'lightning', 'fin', 'fan', 'spade', 'wisp', 'shark', 'scorpion', 'heart', 'stinger', 'triple', 'cloud', 'lizard', 'paddle'],
  mane: ['', 'fur', 'cloud', 'flame', 'bolt', 'leaves', 'halo'],
  prop: ['', 'crown', 'gem', 'scarf', 'bow', 'collar', 'ruff', 'halo', 'moon', 'nebula', 'armor', 'helmet', 'mask', 'witch', 'hat', 'leafcape', 'flower', 'berries', 'sword', 'spear', 'axe', 'scythe', 'shield', 'heart', 'star', 'lure', 'flame'],
  pattern: ['', 'stripes', 'bands', 'spots', 'stars', 'chevron', 'zigzag', 'lightning', 'glow', 'lava', 'mask'],
  eyes: ['normal', 'sleepy'],
};

const PALETTE_PRESETS = [
  { name: '🔥 화염', cols: [0xe95f32, 0xffe4a8, 0xffb32c, 0x5c231c] },
  { name: '💧 물', cols: [0x3b9ee0, 0xe8f9ff, 0x62e5f5, 0x1a4470] },
  { name: '❄ 얼음', cols: [0x9ee2f5, 0xf2fbff, 0x5cc4f0, 0x2f5a82] },
  { name: '⚡ 번개', cols: [0xf7d446, 0xfff6cf, 0x45404e, 0x262633] },
  { name: '🍃 풀', cols: [0x74b550, 0xedf4c4, 0xe8735b, 0x355c37] },
  { name: '🌑 어둠', cols: [0x4c3f6b, 0xb8a2d6, 0xd875f2, 0x211b33] },
  { name: '🐉 용', cols: [0x6756b8, 0xe2dcf8, 0xf282d6, 0x2b2354] },
  { name: '👑 황금 알파', cols: [0xf5c851, 0xfff5cc, 0x6ef0ff, 0x5e4219] },
];

const SKILL_STYLES = ['air', 'fire', 'water', 'leaf', 'ice', 'electric', 'ground', 'dark', 'dragon', 'poison', 'breath'];
const LIGHTING_THEMES = {
  studio: { bg: 0x132838, ambSky: 0xdff5ff, ambGnd: 0x2c414d, ambInt: 2.1, keyCol: 0xfff2dc, keyInt: 3.0, rimCol: 0x7ce6ff, rimInt: 1.5, pedCol: 0x224152 },
  dawn: { bg: 0x424d78, ambSky: 0xf4c3a4, ambGnd: 0x4a494a, ambInt: 1.7, keyCol: 0xffc694, keyInt: 2.6, rimCol: 0xffb080, rimInt: 1.4, pedCol: 0x3f4754 },
  noon: { bg: 0x5da9d6, ambSky: 0xd8f0ff, ambGnd: 0x4f7546, ambInt: 2.0, keyCol: 0xfff6e0, keyInt: 3.1, rimCol: 0xa6ecff, rimInt: 1.0, pedCol: 0x48764b },
  sunset: { bg: 0x4b3860, ambSky: 0xf59f6e, ambGnd: 0x453b42, ambInt: 1.6, keyCol: 0xff9d54, keyInt: 2.8, rimCol: 0xffc278, rimInt: 1.6, pedCol: 0x54443b },
  night: { bg: 0x0c1730, ambSky: 0x6286c4, ambGnd: 0x1a2636, ambInt: 1.35, keyCol: 0x99c4ff, keyInt: 1.6, rimCol: 0x66e6ff, rimInt: 2.0, pedCol: 0x1a2f42 },
};

const palAudio = createPalAudio({ sound: true, bgm: false });
let overrides = loadPalOverrides();
let selectedId = 'wool';
let activeTab = 'anatomy';
let onlyCustom = false;
let searchQuery = '';
let elemFilter = '';
let motion = 'idle';
let autoRotate = true;
let bossScale = false;
let wireframe = false;
let lightPreset = 'studio';
let draft = null;

// === Three.js 3D Stage ===
const viewport = $('stage-viewport');
const scene = new THREE.Scene();
scene.background = new THREE.Color(LIGHTING_THEMES.studio.bg);
const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 140);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
viewport.appendChild(renderer.domElement);

const ambient = new THREE.HemisphereLight(0xdff5ff, 0x2c414d, 2.1);
const keyLight = new THREE.DirectionalLight(0xfff2dc, 3.0);
keyLight.position.set(-4, 7, 5);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
Object.assign(keyLight.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.5, far: 24 });
const rimLight = new THREE.DirectionalLight(0x7ce6ff, 1.5);
rimLight.position.set(4, 3.5, -4);
scene.add(ambient, keyLight, rimLight);

// Stylized circular studio pedestal + glowing holographic perimeter ring
const pedMat = new THREE.MeshStandardMaterial({ color: 0x224152, roughness: 0.88, metalness: 0.12 });
const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.32, 0.14, 64), pedMat);
pedestal.position.y = -0.07;
pedestal.receiveShadow = true;
const pedRing = new THREE.Mesh(
  new THREE.TorusGeometry(2.16, 0.025, 8, 72),
  new THREE.MeshBasicMaterial({ color: 0x7eeeff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending })
);
pedRing.rotation.x = Math.PI / 2;
pedRing.position.y = 0.01;
const gridHelper = new THREE.GridHelper(10, 14, 0x5ab8d0, 0x244659);
gridHelper.position.y = -0.14;
gridHelper.material.transparent = true;
gridHelper.material.opacity = 0.25;
scene.add(pedestal, pedRing, gridHelper);

const fx = createEffects(scene, { limit: 160, quality: 'high' });

let currentModel = null;
let orbitYaw = 0.52;
let orbitPitch = 0.24;
let orbitDist = 3.8;
let targetCenterY = 0.75;
let modelRadius = 1.0;
let simTime = 0;
let lastAttackCycle = -1;
let toastTimer = null;

function showToast(msg) {
  const el = $('studio-toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
}

function buildDraft(palId) {
  const base = PAL_BY_ID.get(palId) || PAL_CATALOG[0];
  const ov = overrides[palId] || null;
  const mergedMeta = ov ? applyPalMetadataOverride(base, ov) : base;
  const baseProf = getPalModelProfile(base);
  const mergedProf = ov ? applyPalProfileOverride(baseProf, ov) : { ...baseProf };
  const baseSkill = getPalSkill(base.id);
  const customSkill = ov?.customSkill ? { ...baseSkill, ...ov.customSkill } : { ...baseSkill };
  return {
    id: base.id,
    dex: base.dex || '—',
    name: mergedMeta.name,
    english: mergedMeta.english,
    elements: [...(mergedMeta.elements || [])],
    hp: mergedMeta.hp,
    speed: mergedMeta.speed,
    size: mergedMeta.size || 1,
    partnerSkill: mergedMeta.partnerSkill || '',
    description: mergedMeta.description || '',
    workLevels: { ...(mergedMeta.workLevels || {}) },
    profile: {
      family: mergedProf.family || 'biped',
      legacy: mergedProf.legacy || null,
      palette: [...(mergedProf.palette || [base.color, 0xf8f4e8, 0x7eeeff, 0x263240])].slice(0, 4),
      face: mergedProf.face || 'cute',
      ears: mergedProf.ears || 'none',
      horns: mergedProf.horns || '',
      crest: mergedProf.crest || '',
      wings: mergedProf.wings || '',
      tail: mergedProf.tail || '',
      mane: mergedProf.mane || '',
      prop: mergedProf.prop || '',
      pattern: mergedProf.pattern || '',
      eyes: mergedProf.eyes || 'normal',
      float: Boolean(mergedProf.float),
      bulk: Number(mergedProf.bulk ?? 1),
      head: Number(mergedProf.head ?? 1),
      neck: Number(mergedProf.neck ?? 1),
      leg: Number(mergedProf.leg ?? 0.7),
      length: Number(mergedProf.length ?? 1),
    },
    customSkill: {
      name: customSkill.name,
      english: customSkill.english,
      element: customSkill.element,
      style: customSkill.style,
      color: customSkill.color,
      power: customSkill.power,
      cooldown: customSkill.cooldown,
    },
  };
}

function rebuildModel() {
  if (currentModel) {
    disposePal(currentModel);
    currentModel = null;
  }
  const prof = { ...draft.profile };
  if (prof.family !== 'legacy') delete prof.legacy;
  try {
    currentModel = createPal(draft.id, {
      boss: bossScale,
      profileOverride: prof,
      sizeOverride: draft.size,
      ignoreStoredOverride: true,
    });
  } catch (err) {
    console.error('Model build error:', err);
    currentModel = createPal(draft.id, { boss: bossScale, ignoreStoredOverride: true });
  }
  currentModel.traverse(o => {
    if (o.isMesh && o.material) {
      if (Array.isArray(o.material)) o.material.forEach(m => { m.wireframe = wireframe; });
      else o.material.wireframe = wireframe;
    }
  });
  scene.add(currentModel);
  animatePal(currentModel, 0, 0, false, {});
  currentModel.updateMatrixWorld(true);

  const bounds = new THREE.Box3().setFromObject(currentModel);
  const sz = bounds.getSize(new THREE.Vector3());
  currentModel.position.y += Math.max(0, -bounds.min.y);
  modelRadius = Math.max(sz.x, sz.y, sz.z, 0.65) * 0.58;
  targetCenterY = Math.max(0.45, sz.y * 0.5);
  orbitDist = clamp(modelRadius * 3.85, 2.2, 10.5);
  pedestal.scale.setScalar(clamp(modelRadius * 0.85, 0.75, 1.9));
  pedRing.scale.setScalar(pedestal.scale.x);

  // Compute exact mesh telemetry
  let draws = 0, tris = 0;
  currentModel.traverse(n => {
    if (!n.isMesh) return;
    draws++;
    const g = n.geometry;
    tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
  });
  $('telemetry-pill').textContent = `${draft.profile.family.toUpperCase()} · ${Math.round(tris).toLocaleString()} tris · ${draws} draws · ${sz.x.toFixed(1)}×${sz.y.toFixed(1)}×${sz.z.toFixed(1)}m`;
  $('hero-dex').textContent = `#${draft.dex} · ${draft.profile.family.toUpperCase()}${overrides[draft.id] ? ' · CUSTOM' : ''}`;
  $('hero-name').textContent = draft.name;
  $('hero-sub').textContent = `${draft.english} · ${formatElementLabel(draft.elements)} · HP ${draft.hp}`;
  $('btn-launch-test').href = `./index.html?spawn=${encodeURIComponent(draft.id)}`;
}

function triggerSkillShowcase() {
  palAudio.unlock();
  if (!currentModel) return;
  const sk = draft.customSkill;
  const aimH = currentModel.userData.aimHeight || targetCenterY;
  const from = new THREE.Vector3(Math.sin(orbitYaw) * 0.15, aimH, Math.cos(orbitYaw) * 0.15);
  const forward = new THREE.Vector3(Math.sin(currentModel.rotation.y), 0, Math.cos(currentModel.rotation.y));
  const target = from.clone().addScaledVector(forward, 1.8);
  if (sk.style === 'breath') {
    fx.breath(from, target, sk.color, 0.85);
    palAudio.play('breath', { bypassCooldown: true });
  } else {
    fx.burst(sk.style, target, sk.color, 1.05);
    fx.projectile(sk.style, from, forward, sk.color, 0.95);
    palAudio.play(sk.style === 'air' ? 'wind' : sk.style, { bypassCooldown: true });
  }
}

function applyLighting(name) {
  lightPreset = name;
  const th = LIGHTING_THEMES[name] || LIGHTING_THEMES.studio;
  scene.background.setHex(th.bg);
  ambient.color.setHex(th.ambSky);
  ambient.groundColor.setHex(th.ambGnd);
  ambient.intensity = th.ambInt;
  keyLight.color.setHex(th.keyCol);
  keyLight.intensity = th.keyInt;
  rimLight.color.setHex(th.rimCol);
  rimLight.intensity = th.rimInt;
  pedMat.color.setHex(th.pedCol);
  document.querySelectorAll('[data-light]').forEach(b => b.classList.toggle('active', b.dataset.light === name));
}

function renderRoster() {
  const q = searchQuery.trim().toLowerCase();
  const list = PAL_CATALOG.filter(p => {
    const merged = overrides[p.id] ? applyPalMetadataOverride(p, overrides[p.id]) : p;
    if (onlyCustom && !overrides[p.id]) return false;
    if (elemFilter && !(merged.elements || []).includes(elemFilter)) return false;
    if (!q) return true;
    return (
      merged.name.toLowerCase().includes(q) ||
      merged.english.toLowerCase().includes(q) ||
      String(merged.dex || '').toLowerCase().includes(q) ||
      p.id.toLowerCase().includes(q)
    );
  });
  $('roster-count').textContent = `${list.length} / ${PAL_CATALOG.length}`;
  const container = $('pal-list');
  container.innerHTML = list.map(p => {
    const merged = overrides[p.id] ? applyPalMetadataOverride(p, overrides[p.id]) : p;
    const isSel = p.id === selectedId;
    const isCustom = Boolean(overrides[p.id]);
    return `<button class="pal-list-item ${isSel ? 'selected' : ''}" data-pal="${p.id}" role="option" aria-selected="${isSel}">
      <div class="pal-thumb"><img src="${esc(p.portrait)}" alt="${esc(merged.english)}" loading="lazy"></div>
      <div class="pal-list-meta"><strong>${p.dex ? '#' + esc(p.dex) + ' ' : ''}${esc(merged.name)}</strong><small>${esc(merged.english)} · ${esc(merged.element)}</small></div>
      ${isCustom ? '<span class="custom-tag">CUSTOM</span>' : ''}
    </button>`;
  }).join('');
  container.querySelectorAll('[data-pal]').forEach(btn => {
    btn.onclick = () => selectPal(btn.dataset.pal);
  });
}

function selectPal(id) {
  selectedId = id;
  draft = buildDraft(id);
  renderRoster();
  rebuildModel();
  renderInspector();
  fx.summonBeam(null, new THREE.Vector3(0, 0.05, 0), draft.profile.palette[2] || 0x7eeeff);
}

function selectOptions(options, current) {
  return options.map(v => `<option value="${esc(v)}" ${v === current ? 'selected' : ''}>${v || '없음'}</option>`).join('');
}

function renderInspector() {
  const body = $('inspector-body');
  const p = draft.profile;
  if (activeTab === 'anatomy') {
    const families = ['legacy', ...PAL_MODEL_FAMILIES.filter(f => f !== 'legacy')];
    body.innerHTML = `
      <div>
        <h3 class="sec-title">체형 패밀리 &amp; 컬러 팔레트 (4채널)</h3>
        <div class="field" style="margin-bottom:10px">
          <label>체형 패밀리 (Body Family)</label>
          <select id="ed-family" class="studio-select">${families.map(f => `<option value="${f}" ${p.family === f ? 'selected' : ''}>${f === 'legacy' ? 'legacy (원작 시그니처)' : f}</option>`).join('')}</select>
        </div>
        <div class="palette-row">
          ${['주색', '보조·배', '포인트', '윤곽'].map((lbl, i) => `
            <label class="swatch-box">
              <input type="color" data-pal-col="${i}" value="${toHex(p.palette[i])}">
              <span>${lbl}</span>
            </label>`).join('')}
        </div>
        <div class="preset-chips">
          ${PALETTE_PRESETS.map((pr, idx) => `<button class="preset-chip" data-preset="${idx}">${pr.name}</button>`).join('')}
        </div>
      </div>

      <div>
        <h3 class="sec-title">해부학 파츠 (Procedural Parts)</h3>
        ${p.family === 'legacy' ? '<p style="font-size:11px;color:#ffd98e;margin:0 0 8px">※ legacy 체형은 색상·크기 편집이 적용됩니다. 파츠(날개·뿔·꼬리 등)를 자유롭게 조합하려면 체형 패밀리를 biped/dragon/canine 등으로 전환하세요!</p>' : ''}
        <div class="field-grid">
          <div class="field"><label>얼굴</label><select class="studio-select" data-part="face">${selectOptions(PART_OPTIONS.face, p.face)}</select></div>
          <div class="field"><label>귀</label><select class="studio-select" data-part="ears">${selectOptions(PART_OPTIONS.ears, p.ears)}</select></div>
          <div class="field"><label>뿔</label><select class="studio-select" data-part="horns">${selectOptions(PART_OPTIONS.horns, p.horns)}</select></div>
          <div class="field"><label>벼슬</label><select class="studio-select" data-part="crest">${selectOptions(PART_OPTIONS.crest, p.crest)}</select></div>
          <div class="field"><label>날개</label><select class="studio-select" data-part="wings">${selectOptions(PART_OPTIONS.wings, p.wings)}</select></div>
          <div class="field"><label>꼬리</label><select class="studio-select" data-part="tail">${selectOptions(PART_OPTIONS.tail, p.tail)}</select></div>
          <div class="field"><label>갈기</label><select class="studio-select" data-part="mane">${selectOptions(PART_OPTIONS.mane, p.mane)}</select></div>
          <div class="field"><label>장식 소품</label><select class="studio-select" data-part="prop">${selectOptions(PART_OPTIONS.prop, p.prop)}</select></div>
          <div class="field"><label>무늬</label><select class="studio-select" data-part="pattern">${selectOptions(PART_OPTIONS.pattern, p.pattern)}</select></div>
          <div class="field"><label>눈매</label><select class="studio-select" data-part="eyes">${selectOptions(PART_OPTIONS.eyes, p.eyes)}</select></div>
        </div>
        <label class="toggle-row" style="margin-top:8px">
          <span>공중 부유 자세 (Float)</span>
          <input id="ed-float" type="checkbox" ${p.float ? 'checked' : ''}>
        </label>
      </div>

      <div>
        <h3 class="sec-title">체형 비율 슬라이더</h3>
        <div class="field-grid">
          <div class="field"><label>전체 크기 <output id="out-size">${draft.size.toFixed(2)}×</output></label><input id="ed-size" type="range" min="0.5" max="2.2" step="0.05" value="${draft.size}"></div>
          <div class="field"><label>체격 (Bulk) <output id="out-bulk">${p.bulk.toFixed(2)}</output></label><input data-num="bulk" type="range" min="0.6" max="1.8" step="0.04" value="${p.bulk}"></div>
          <div class="field"><label>머리 크기 <output id="out-head">${p.head.toFixed(2)}</output></label><input data-num="head" type="range" min="0.6" max="1.6" step="0.04" value="${p.head}"></div>
          <div class="field"><label>목 길이 <output id="out-neck">${p.neck.toFixed(2)}</output></label><input data-num="neck" type="range" min="0.5" max="1.8" step="0.05" value="${p.neck}"></div>
          <div class="field"><label>다리 길이 <output id="out-leg">${p.leg.toFixed(2)}</output></label><input data-num="leg" type="range" min="0.3" max="1.4" step="0.04" value="${p.leg}"></div>
          <div class="field"><label>몸통 길이 <output id="out-length">${p.length.toFixed(2)}</output></label><input data-num="length" type="range" min="0.7" max="1.6" step="0.04" value="${p.length}"></div>
        </div>
      </div>
    `;

    $('ed-family').onchange = e => {
      draft.profile.family = e.target.value;
      if (draft.profile.family !== 'legacy') draft.profile.legacy = null;
      else draft.profile.legacy = getPalModelProfile(PAL_BY_ID.get(draft.id)).legacy || null;
      rebuildModel();
      renderInspector();
    };
    body.querySelectorAll('[data-pal-col]').forEach(inp => {
      inp.oninput = () => {
        draft.profile.palette[+inp.dataset.palCol] = fromHex(inp.value);
        rebuildModel();
      };
    });
    body.querySelectorAll('[data-preset]').forEach(btn => {
      btn.onclick = () => {
        draft.profile.palette = [...PALETTE_PRESETS[+btn.dataset.preset].cols];
        rebuildModel();
        renderInspector();
        palAudio.play('ui');
      };
    });
    body.querySelectorAll('[data-part]').forEach(sel => {
      sel.onchange = () => {
        if (draft.profile.family === 'legacy') draft.profile.family = 'biped';
        draft.profile[sel.dataset.part] = sel.value;
        rebuildModel();
      };
    });
    $('ed-float').onchange = e => {
      draft.profile.float = e.target.checked;
      rebuildModel();
    };
    $('ed-size').oninput = e => {
      draft.size = Number(e.target.value);
      $('out-size').textContent = draft.size.toFixed(2) + '×';
      rebuildModel();
    };
    body.querySelectorAll('[data-num]').forEach(rng => {
      rng.oninput = () => {
        if (draft.profile.family === 'legacy') draft.profile.family = 'biped';
        draft.profile[rng.dataset.num] = Number(rng.value);
        $('out-' + rng.dataset.num).textContent = Number(rng.value).toFixed(2);
        rebuildModel();
      };
    });
  } else if (activeTab === 'stats') {
    body.innerHTML = `
      <div>
        <h3 class="sec-title">기본 정보</h3>
        <div class="field-grid">
          <div class="field"><label>팰 이름 (한국어)</label><input id="ed-name" class="studio-input" value="${esc(draft.name)}"></div>
          <div class="field"><label>영문명</label><input id="ed-english" class="studio-input" value="${esc(draft.english)}"></div>
        </div>
        <div class="field" style="margin-top:9px">
          <label>파트너 스킬</label>
          <input id="ed-partner" class="studio-input" value="${esc(draft.partnerSkill)}">
        </div>
        <div class="field" style="margin-top:9px">
          <label>도감 설명</label>
          <textarea id="ed-desc" class="studio-textarea">${esc(draft.description)}</textarea>
        </div>
      </div>

      <div>
        <h3 class="sec-title">속성 (최대 2개 선택)</h3>
        <div class="element-grid">
          ${Object.entries(ELEMENT_LABELS).map(([k, lbl]) => `
            <button class="elem-toggle ${draft.elements.includes(k) ? 'active' : ''}" data-el="${k}">${lbl}</button>
          `).join('')}
        </div>
      </div>

      <div>
        <h3 class="sec-title">전투 및 이동 스탯</h3>
        <div class="field-grid">
          <div class="field"><label>체력 (HP) <output id="out-hp">${draft.hp}</output></label><input id="ed-hp" type="range" min="30" max="1200" step="5" value="${draft.hp}"></div>
          <div class="field"><label>이동 속도 <output id="out-speed">${draft.speed.toFixed(2)}</output></label><input id="ed-speed" type="range" min="0.8" max="6.0" step="0.1" value="${draft.speed}"></div>
        </div>
      </div>
    `;
    $('ed-name').oninput = e => { draft.name = e.target.value; $('hero-name').textContent = draft.name; };
    $('ed-english').oninput = e => { draft.english = e.target.value; $('hero-sub').textContent = `${draft.english} · ${formatElementLabel(draft.elements)} · HP ${draft.hp}`; };
    $('ed-partner').oninput = e => { draft.partnerSkill = e.target.value; };
    $('ed-desc').oninput = e => { draft.description = e.target.value; };
    body.querySelectorAll('[data-el]').forEach(btn => {
      btn.onclick = () => {
        const k = btn.dataset.el;
        if (draft.elements.includes(k)) {
          if (draft.elements.length > 1) draft.elements = draft.elements.filter(x => x !== k);
        } else {
          if (draft.elements.length >= 2) draft.elements.shift();
          draft.elements.push(k);
        }
        $('hero-sub').textContent = `${draft.english} · ${formatElementLabel(draft.elements)} · HP ${draft.hp}`;
        renderInspector();
      };
    });
    $('ed-hp').oninput = e => {
      draft.hp = Number(e.target.value);
      $('out-hp').textContent = String(draft.hp);
      $('hero-sub').textContent = `${draft.english} · ${formatElementLabel(draft.elements)} · HP ${draft.hp}`;
    };
    $('ed-speed').oninput = e => { draft.speed = Number(e.target.value); $('out-speed').textContent = draft.speed.toFixed(2); };
  } else if (activeTab === 'work') {
    body.innerHTML = `
      <div>
        <h3 class="sec-title">거점 작업 적성 (Lv. 0 ~ 4)</h3>
        <p style="font-size:12px;color:var(--muted);margin:0 0 10px">현재 요약: <strong style="color:var(--mint)">${esc(formatWorkSummary(draft.workLevels))}</strong></p>
        <div class="work-list">
          ${Object.entries(WORK_LABELS).map(([k, lbl]) => {
            const lv = Number(draft.workLevels[k] || 0);
            return `<div class="work-row">
              <span>${lbl}</span>
              <div class="lv-pills">
                ${[0, 1, 2, 3, 4].map(n => `<button data-work="${k}" data-lv="${n}" class="${lv === n ? 'active' : ''}">${n}</button>`).join('')}
              </div>
            </div>`;
          }).join('')}
        </div>
      </div>
    `;
    body.querySelectorAll('[data-work]').forEach(btn => {
      btn.onclick = () => {
        const k = btn.dataset.work, n = Number(btn.dataset.lv);
        if (n <= 0) delete draft.workLevels[k];
        else draft.workLevels[k] = n;
        renderInspector();
      };
    });
  } else if (activeTab === 'skill') {
    const sk = draft.customSkill;
    const jsonPreview = JSON.stringify(draft, null, 2);
    body.innerHTML = `
      <div>
        <h3 class="sec-title">액티브 스킬 &amp; VFX 튜닝</h3>
        <div class="field-grid">
          <div class="field"><label>스킬 이름</label><input id="ed-sk-name" class="studio-input" value="${esc(sk.name)}"></div>
          <div class="field"><label>FX 스타일</label><select id="ed-sk-style" class="studio-select">${SKILL_STYLES.map(s => `<option value="${s}" ${sk.style === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
          <div class="field"><label>스킬 속성</label><select id="ed-sk-elem" class="studio-select">${Object.entries(ELEMENT_LABELS).map(([k, lbl]) => `<option value="${k}" ${sk.element === k ? 'selected' : ''}>${lbl}</option>`).join('')}</select></div>
          <div class="field"><label>이펙트 색상</label><input id="ed-sk-color" type="color" value="${toHex(sk.color)}" style="width:100%;height:34px;background:none;border:0;cursor:pointer"></div>
          <div class="field"><label>위력 <output id="out-sk-pow">${sk.power}</output></label><input id="ed-sk-pow" type="range" min="4" max="60" step="1" value="${sk.power}"></div>
          <div class="field"><label>쿨타임 <output id="out-sk-cd">${Number(sk.cooldown).toFixed(1)}s</output></label><input id="ed-sk-cd" type="range" min="1.0" max="10.0" step="0.2" value="${sk.cooldown}"></div>
        </div>
        <button id="btn-test-skill" class="btn cyan small" style="margin-top:10px;width:100%">✦ 현재 스킬 FX + SFX 즉시 테스트</button>
      </div>

      <div>
        <h3 class="sec-title">JSON 데이터 내보내기 / 가져오기</h3>
        <textarea id="ed-json" class="studio-textarea" style="min-height:145px">${esc(jsonPreview)}</textarea>
        <div class="chip-group" style="margin-top:8px">
          <button id="btn-copy-json" class="btn small">📋 복사</button>
          <button id="btn-dl-json" class="btn small">⬇ JSON 다운로드</button>
          <button id="btn-apply-json" class="btn small primary">⬆ JSON 적용</button>
        </div>
      </div>
    `;
    $('ed-sk-name').oninput = e => { sk.name = e.target.value; };
    $('ed-sk-style').onchange = e => { sk.style = e.target.value; triggerSkillShowcase(); };
    $('ed-sk-elem').onchange = e => { sk.element = e.target.value; };
    $('ed-sk-color').oninput = e => { sk.color = fromHex(e.target.value); };
    $('ed-sk-pow').oninput = e => { sk.power = Number(e.target.value); $('out-sk-pow').textContent = String(sk.power); };
    $('ed-sk-cd').oninput = e => { sk.cooldown = Number(e.target.value); $('out-sk-cd').textContent = sk.cooldown.toFixed(1) + 's'; };
    $('btn-test-skill').onclick = triggerSkillShowcase;
    $('btn-copy-json').onclick = async () => {
      try { await navigator.clipboard.writeText($('ed-json').value); showToast('팰 JSON 데이터를 클립보드에 복사했습니다.'); }
      catch { showToast('클립보드 복사가 차단되었습니다. 직접 선택해 복사하세요.'); }
    };
    $('btn-dl-json').onclick = () => {
      const blob = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `pal-${draft.id}-custom.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      showToast(`pal-${draft.id}-custom.json 다운로드 완료`);
    };
    $('btn-apply-json').onclick = () => {
      try {
        const parsed = JSON.parse($('ed-json').value);
        if (!parsed || typeof parsed !== 'object' || !parsed.profile) throw new Error('유효한 profile 필드가 필요합니다.');
        draft = { ...draft, ...parsed, id: draft.id };
        rebuildModel();
        renderInspector();
        showToast('JSON 데이터를 현재 팰에 반영했습니다.');
      } catch (err) {
        showToast('JSON 파싱 오류: ' + err.message);
      }
    };
  }
}

function saveCurrentToGame() {
  savePalOverride(draft.id, {
    name: draft.name,
    english: draft.english,
    elements: draft.elements,
    hp: draft.hp,
    speed: draft.speed,
    size: draft.size,
    partnerSkill: draft.partnerSkill,
    description: draft.description,
    workLevels: draft.workLevels,
    profile: draft.profile,
    customSkill: draft.customSkill,
  });
  overrides = loadPalOverrides();
  renderRoster();
  rebuildModel();
  palAudio.unlock();
  palAudio.play('craft', { bypassCooldown: true });
  showToast(`"${draft.name}" 커스텀 설정을 게임에 적용했습니다! (저장됨)`);
}

function randomizeDraft() {
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const nonLegacy = PAL_MODEL_FAMILIES.filter(f => f !== 'legacy');
  const preset = pick(PALETTE_PRESETS);
  draft.profile.family = pick(nonLegacy);
  draft.profile.legacy = null;
  draft.profile.palette = [...preset.cols];
  draft.profile.face = pick(PART_OPTIONS.face);
  draft.profile.ears = pick(PART_OPTIONS.ears);
  draft.profile.horns = pick(PART_OPTIONS.horns);
  draft.profile.crest = pick(PART_OPTIONS.crest);
  draft.profile.wings = Math.random() < 0.45 ? pick(PART_OPTIONS.wings.filter(Boolean)) : '';
  draft.profile.tail = pick(PART_OPTIONS.tail);
  draft.profile.prop = Math.random() < 0.55 ? pick(PART_OPTIONS.prop.filter(Boolean)) : '';
  draft.profile.pattern = Math.random() < 0.5 ? pick(PART_OPTIONS.pattern.filter(Boolean)) : '';
  draft.profile.bulk = Number((0.8 + Math.random() * 0.65).toFixed(2));
  draft.profile.head = Number((0.82 + Math.random() * 0.45).toFixed(2));
  rebuildModel();
  renderInspector();
  fx.burst('summon', new THREE.Vector3(0, targetCenterY, 0), draft.profile.palette[2], 0.9);
  palAudio.unlock();
  palAudio.play('pal', { bypassCooldown: true });
  showToast(`랜덤 변종 생성 (${draft.profile.family} · ${preset.name})`);
}

// === Event Wiring ===
$('pal-search').oninput = e => { searchQuery = e.target.value; renderRoster(); };
$('pal-elem-filter').onchange = e => { elemFilter = e.target.value; renderRoster(); };
$('btn-only-custom').onclick = e => {
  onlyCustom = !onlyCustom;
  e.currentTarget.classList.toggle('active', onlyCustom);
  e.currentTarget.setAttribute('aria-pressed', String(onlyCustom));
  renderRoster();
};
document.querySelectorAll('[data-tab]').forEach(btn => {
  btn.onclick = () => {
    activeTab = btn.dataset.tab;
    document.querySelectorAll('[data-tab]').forEach(b => {
      b.classList.toggle('active', b === btn);
      b.setAttribute('aria-selected', String(b === btn));
    });
    renderInspector();
  };
});
document.querySelectorAll('[data-light]').forEach(btn => {
  btn.onclick = () => applyLighting(btn.dataset.light);
});
document.querySelectorAll('[data-motion]').forEach(btn => {
  btn.onclick = () => {
    motion = btn.dataset.motion;
    lastAttackCycle = -1;
    document.querySelectorAll('[data-motion]').forEach(b => b.classList.toggle('active', b === btn));
    if (motion === 'attack') triggerSkillShowcase();
    else if (motion === 'capture') {
      fx.capturePulse(new THREE.Vector3(0, targetCenterY, 0), 1);
      palAudio.unlock();
      palAudio.play('capture', { bypassCooldown: true });
    }
  };
});
$('btn-auto-rotate').onclick = e => {
  autoRotate = !autoRotate;
  e.currentTarget.classList.toggle('active', autoRotate);
  e.currentTarget.setAttribute('aria-pressed', String(autoRotate));
};
$('btn-boss-scale').onclick = e => {
  bossScale = !bossScale;
  e.currentTarget.classList.toggle('active', bossScale);
  e.currentTarget.setAttribute('aria-pressed', String(bossScale));
  rebuildModel();
};
$('btn-wireframe').onclick = e => {
  wireframe = !wireframe;
  e.currentTarget.classList.toggle('active', wireframe);
  e.currentTarget.setAttribute('aria-pressed', String(wireframe));
  rebuildModel();
};
$('btn-cast-fx').onclick = triggerSkillShowcase;
$('btn-chirp').onclick = () => {
  palAudio.unlock();
  palAudio.play('palChirp', { speciesId: draft.id, bypassCooldown: true });
  fx.ring(new THREE.Vector3(0, targetCenterY, 0), draft.profile.palette[2] || 0x7eeeff, 1.1, 0.45, false);
};
$('btn-randomize').onclick = randomizeDraft;
$('btn-apply-game').onclick = saveCurrentToGame;
$('btn-reset-pal').onclick = () => {
  deletePalOverride(draft.id);
  overrides = loadPalOverrides();
  draft = buildDraft(draft.id);
  renderRoster();
  rebuildModel();
  renderInspector();
  showToast(`"${draft.name}" 원작 기본 설정으로 복원했습니다.`);
};

// Orbit pointer & wheel controls
let drag = null;
viewport.addEventListener('pointerdown', e => {
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  viewport.setPointerCapture(e.pointerId);
});
viewport.addEventListener('pointermove', e => {
  if (!drag || drag.id !== e.pointerId) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  orbitYaw -= dx * 0.01;
  orbitPitch = clamp(orbitPitch + dy * 0.008, -0.15, 1.15);
  drag.x = e.clientX; drag.y = e.clientY;
  autoRotate = false;
  $('btn-auto-rotate').classList.remove('active');
});
const endDrag = e => { if (drag?.id === e.pointerId) drag = null; };
viewport.addEventListener('pointerup', endDrag);
viewport.addEventListener('pointercancel', endDrag);
viewport.addEventListener('wheel', e => {
  e.preventDefault();
  orbitDist = clamp(orbitDist + e.deltaY * 0.004, 1.6, 12.5);
}, { passive: false });

function resize() {
  const w = viewport.clientWidth || 640, h = viewport.clientHeight || 420;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(viewport);

let lastMs = 0;
function loop(ms) {
  requestAnimationFrame(loop);
  const dt = lastMs ? Math.min(0.05, Math.max(0.001, (ms - lastMs) / 1000)) : 1 / 60;
  lastMs = ms;
  simTime += dt;
  if (autoRotate) orbitYaw += dt * 0.42;
  if (currentModel) {
    currentModel.rotation.y = 0;
    const cycle = Math.floor(simTime / 1.65), phase = (simTime / 1.65) % 1;
    animatePal(currentModel, simTime, motion === 'walk' ? 2.4 : 0, motion === 'attack', {
      attackPhase: motion === 'attack' ? phase : undefined,
      hit: motion === 'hit' ? Math.max(0, 1 - (simTime % 1.1) / 0.24) : 0,
      carry: motion === 'carry',
      work: motion === 'work',
      capture: motion === 'capture' ? (0.45 + Math.sin(simTime * 3.2) * 0.35) : 0,
    });
    if (motion === 'attack' && phase >= 0.38 && cycle !== lastAttackCycle) {
      lastAttackCycle = cycle;
      triggerSkillShowcase();
    }
  }
  pedRing.rotation.z = simTime * 0.35;
  camera.position.set(
    Math.sin(orbitYaw) * Math.cos(orbitPitch) * orbitDist,
    targetCenterY + Math.sin(orbitPitch) * orbitDist,
    Math.cos(orbitYaw) * Math.cos(orbitPitch) * orbitDist
  );
  camera.lookAt(0, targetCenterY, 0);
  fx.update(dt, camera);
  renderer.render(scene, camera);
}

// Init
const initialParam = new URLSearchParams(location.search).get('pal');
if (initialParam && PAL_BY_ID.has(initialParam)) selectedId = initialParam;
selectPal(selectedId);
applyLighting('studio');
resize();
requestAnimationFrame(loop);

window.palEditor = {
  selectPal,
  getDraft: () => JSON.parse(JSON.stringify(draft)),
  randomize: randomizeDraft,
  save: saveCurrentToGame,
  triggerSkill: triggerSkillShowcase,
  setLighting: applyLighting,
  setTab: tab => {
    const btn = document.querySelector(`[data-tab="${tab}"]`);
    if (btn) btn.click();
  },
  getStats: () => ({
    selectedId,
    family: draft.profile.family,
    customizedCount: Object.keys(overrides).length,
    fxCount: fx.count,
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
  }),
};
