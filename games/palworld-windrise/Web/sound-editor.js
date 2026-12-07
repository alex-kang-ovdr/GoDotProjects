import {
  createPalAudio,
  SFX_CATALOG,
  BGM_TRACKS,
  BGM_INSTRUMENTS,
  BGM_SCENES,
  BGM_LAYERS,
  BGM_EQ_BANDS,
} from './audio.js';
import { PAL_CATALOG } from './pal-catalog.js';
import {
  defaultSfxOverrides,
  defaultBgmMix,
  loadSfxOverrides,
  saveSfxOverrides,
  clearSfxOverrides,
  saveUserSfxDefaults,
  hasUserSfxDefaults,
  clearUserSfxDefaults,
  getEffectiveSfxDefaults,
} from './studio-store.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const SEQUENCES = {
  capture: [
    { cue: 'aimLock', ms: 0 },
    { cue: 'captureThrow', ms: 250 },
    { cue: 'capture', ms: 600 },
    { cue: 'captureWobble', ms: 1320, opts: { stage: 0 } },
    { cue: 'captureWobble', ms: 2040, opts: { stage: 1 } },
    { cue: 'captureWobble', ms: 2760, opts: { stage: 2 } },
    { cue: 'success', ms: 3480 },
  ],
  boss: [
    { cue: 'bossEncounter', ms: 0 },
    { cue: 'ice', ms: 1050 },
    { cue: 'dodge', ms: 1520 },
    { cue: 'dragon', ms: 1960 },
    { cue: 'crit', ms: 2660 },
    { cue: 'bossDefeat', ms: 3200 },
  ],
  crit: [
    { cue: 'bowDraw', ms: 0 },
    { cue: 'bowFull', ms: 560 },
    { cue: 'arrow', ms: 880 },
    { cue: 'crit', ms: 1160 },
    { cue: 'fire', ms: 1460 },
    { cue: 'electric', ms: 2040 },
  ],
  base: [
    { cue: 'wood', ms: 0 },
    { cue: 'wood', ms: 260 },
    { cue: 'treeFall', ms: 540 },
    { cue: 'stone', ms: 1220 },
    { cue: 'crystal', ms: 1680 },
    { cue: 'craft', ms: 2280 },
    { cue: 'build', ms: 2920 },
  ],
};

const MASTER_PRESETS = [
  { name: '팰월드 시네마틱', master: { volume: 0.78, power: 1.0, random: 0.06, reverb: 0.28, bgm: true } },
  { name: '내추럴 폴리 강조', master: { volume: 0.86, power: 1.18, random: 0.05, reverb: 0.16, bgm: true } },
  { name: '원작 밸런스 (v2)', master: { volume: 0.78, power: 1.0, random: 0.08, reverb: 0.24, bgm: true } },
  { name: '강렬한 타격감 (v2)', master: { volume: 0.90, power: 1.32, random: 0.06, reverb: 0.18, bgm: true } },
  { name: '몽환적 유적 리버브', master: { volume: 0.76, power: 0.95, random: 0.10, reverb: 0.48, bgm: true } },
  { name: '클린 스튜디오', master: { volume: 0.80, power: 1.0, random: 0.0, reverb: 0.06, bgm: false } },
];

const SYNTH_TEMPLATES = [
  {
    name: '팰 스피어 공명',
    tone1: { enabled: true, type: 'sine', f1: 185, f2: 56, delay: 0, dur: 0.28, vol: 0.24, cutoff: 1400 },
    tone2: { enabled: true, type: 'triangle', f1: 392, f2: 587.3, delay: 0.04, dur: 0.48, vol: 0.17, cutoff: 2200 },
    noise: { enabled: true, bank: 'pink', delay: 0.01, dur: 0.28, vol: 0.22, hp: 460, lp: 2900 },
    chime: { enabled: true, notes: [523.25, 659.25, 783.99, 1046.5], step: 0.055, dur: 0.74, vol: 0.16 },
  },
  {
    name: '플라즈마 번개 아크',
    tone1: { enabled: true, type: 'sine', f1: 142, f2: 38, delay: 0, dur: 0.30, vol: 0.28, cutoff: 950 },
    tone2: { enabled: true, type: 'sawtooth', f1: 240, f2: 96, delay: 0.02, dur: 0.26, vol: 0.14, cutoff: 1250 },
    noise: { enabled: true, bank: 'crackle', delay: 0, dur: 0.28, vol: 0.30, hp: 5200, lp: 1800 },
    chime: { enabled: false, notes: [880, 1318.5], step: 0.05, dur: 0.4, vol: 0.10 },
  },
  {
    name: '팔디움 얼음 결정',
    tone1: { enabled: true, type: 'sine', f1: 165, f2: 68, delay: 0, dur: 0.20, vol: 0.16, cutoff: 1100 },
    tone2: { enabled: true, type: 'triangle', f1: 1174.66, f2: 880, delay: 0.03, dur: 0.44, vol: 0.14, cutoff: 3400 },
    noise: { enabled: true, bank: 'crackle', delay: 0, dur: 0.22, vol: 0.20, hp: 5600, lp: 2600 },
    chime: { enabled: true, notes: [1174.66, 1567.98, 2093.0], step: 0.048, dur: 0.68, vol: 0.15 },
  },
  {
    name: '포획 성공 하프 팡파르',
    tone1: { enabled: true, type: 'sine', f1: 130.81, f2: 196.0, delay: 0.02, dur: 0.48, vol: 0.18, cutoff: 900 },
    tone2: { enabled: true, type: 'sawtooth', f1: 261.63, f2: 392.0, delay: 0.04, dur: 0.90, vol: 0.16, cutoff: 1850 },
    noise: { enabled: true, bank: 'pink', delay: 0, dur: 0.18, vol: 0.14, hp: 2800, lp: 6400 },
    chime: { enabled: true, notes: [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98], step: 0.042, dur: 0.95, vol: 0.17 },
  },
];

const BGM_LAYER_PRESETS = [
  {
    name: '풀 오케스트라',
    layers: { piano: [true, 1.0], strings: [true, 1.0], flute: [true, 1.0], harp: [true, 1.0], glass: [true, 1.0], violin: [true, 1.0], perc: [true, 1.0] },
  },
  {
    name: '솔로 피아노 (BotW)',
    layers: { piano: [true, 1.25], strings: [false, 0.8], flute: [false, 0.8], harp: [false, 0.8], glass: [false, 0.8], violin: [false, 0.8], perc: [false, 0.8] },
  },
  {
    name: '몽환 하프·유리',
    layers: { piano: [true, 0.75], strings: [false, 0.8], flute: [true, 1.15], harp: [true, 1.3], glass: [true, 1.35], violin: [false, 0.8], perc: [false, 0.8] },
  },
  {
    name: '현악·타이코 강조',
    layers: { piano: [true, 0.95], strings: [true, 1.35], flute: [true, 0.8], harp: [true, 0.85], glass: [true, 0.85], violin: [true, 1.3], perc: [true, 1.35] },
  },
];

const BGM_ENSEMBLE_PRESETS = [
  {
    name: '🎹 기본 오케스트라',
    instruments: { piano: 'feltPiano', strings: 'strings', flute: 'flute', harp: 'harp', glass: 'glass', violin: 'violin', perc: 'taiko' },
  },
  {
    name: '🏺 하이랄 오카리나·기타',
    instruments: { piano: 'acousticGuitar', strings: 'strings', flute: 'ocarina', harp: 'harp', glass: 'celesta', violin: 'flute', perc: 'handDrum' },
  },
  {
    name: '🕊 성소 합창·호른·팀파니',
    instruments: { piano: 'celesta', strings: 'choir', flute: 'frenchHorn', harp: 'harp', glass: 'glass', violin: 'frenchHorn', perc: 'timpani' },
  },
  {
    name: '🪵 목재 마림바·오르골',
    instruments: { piano: 'marimba', strings: 'strings', flute: 'ocarina', harp: 'acousticGuitar', glass: 'celesta', violin: 'violin', perc: 'shakerChime' },
  },
];

const BGM_EQ_PRESETS = [
  { name: '벨벳 편안함 (기본)', bands: { sub: 1.5, lowMid: 0.5, mid: 0.0, presence: -1.5, air: 0.5 } },
  { name: '플랫', bands: { sub: 0, lowMid: 0, mid: 0, presence: 0, air: 0 } },
  { name: '젤다 에어리', bands: { sub: 1.5, lowMid: -0.5, mid: 0.0, presence: -0.5, air: 2.5 } },
  { name: '따뜻한 펠트', bands: { sub: 2.5, lowMid: 1.8, mid: 0.0, presence: -2.5, air: -2.0 } },
  { name: '보스 시네마틱', bands: { sub: 4.0, lowMid: 1.0, mid: -0.5, presence: -0.5, air: 1.0 } },
  { name: '야간 로파이', bands: { sub: 2.0, lowMid: 1.5, mid: -1.0, presence: -4.0, air: -6.5 } },
];

const BGM_SPACE_PRESETS = [
  { name: '🍃 바람의 계곡 (기본)', space: { reverb: 0.58, preDelayMs: 34, width: 1.15, warmth: 0.65 } },
  { name: '🏛 대성당 홀 (깊은 잔향)', space: { reverb: 0.84, preDelayMs: 56, width: 1.38, warmth: 0.72 } },
  { name: '☕ 아늑한 펠트룸 (장시간)', space: { reverb: 0.36, preDelayMs: 18, width: 0.92, warmth: 0.86 } },
  { name: '🎙 클로즈 드라이', space: { reverb: 0.14, preDelayMs: 8, width: 1.0, warmth: 0.35 } },
];

let config = loadSfxOverrides();
if (!config.bgmMix) config.bgmMix = defaultBgmMix();
const audio = createPalAudio({
  sound: true,
  bgm: false,
  sfxVolume: config.master.volume,
  power: config.master.power,
  random: config.master.random,
  reverb: config.master.reverb,
  bgmMix: config.bgmMix,
  ignoreStoredOverrides: true,
});
audio.configure({ cues: config.cues, bgmMix: config.bgmMix });

let selectedCue = 'capture';
let activeCat = 'all';
let searchText = '';
let activeTab = 'cue';
let muted = false;
let scopeMode = 'both'; // 'both' | 'wave' | 'fft'
let bgmLive = false;
let bgmEnv = { scene: 'day', worldTime: 0.45, bossActive: false, nearCoast: 0.3, zone: 'meadow' };
let stepSurface = 'grass';
let chirpSpecies = 'dragon';
let wobbleStage = 1;
let customSeq = [
  { cue: 'pal', ms: 0 },
  { cue: 'arrow', ms: 420 },
  { cue: 'fire', ms: 760 },
  { cue: 'capture', ms: 1220 },
  { cue: 'success', ms: 1960 },
];
let activeSeqKey = 'capture';
let playingSeqIndex = -1;
let seqTimers = [];
let toastTimer = null;

// Spatial pad state (normalized -1..+1 pan, 0..44m distance)
let spatialPan = 0;
let spatialDist = 6;
let spatialIntensity = 0.94;
const ripples = [];

function showToast(msg) {
  const el = $('studio-toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2200);
}

function cueMeta(id) {
  return SFX_CATALOG.find(c => c.id === id) || SFX_CATALOG[0];
}

function getCueConfig(id) {
  const ov = config.cues[id] || {};
  return {
    gain: Number(ov.gain ?? 1),
    pitch: Number(ov.pitch ?? 1),
    decay: Number(ov.decay ?? 1),
    hp: Number(ov.hp ?? 20),
    lp: Number(ov.lp ?? 18000),
    reverbSend: Number(ov.reverbSend ?? 1),
    muted: Boolean(ov.muted),
  };
}

function triggerCue(id, extraOpts = {}) {
  selectedCue = id;
  const meta = cueMeta(id);
  audio.unlock();
  const opts = {
    x: spatialPan,
    intensity: spatialIntensity,
    bypassCooldown: true,
    surface: stepSurface,
    speciesId: chirpSpecies,
    stage: wobbleStage,
    cueOverride: config.cues[id],
    ...extraOpts,
  };
  audio.play(id, opts);
  $('stage-cue-title').textContent = `${meta.icon} ${meta.name} (${meta.id})`;
  $('stage-audio-status').textContent = `v3.0 어쿠스틱 재생 · ${new Date().toLocaleTimeString('ko-KR')} · Pan ${spatialPan.toFixed(2)} · 보이스 ${audio.getStats().activeVoices}`;

  // Pulse orb & spawn visualizer ripple
  const orb = $('spatial-orb');
  orb.classList.add('pulse');
  setTimeout(() => orb.classList.remove('pulse'), 180);
  ripples.push({ age: 0, life: 0.75, color: meta.color || '#7eeeff' });

  document.querySelectorAll('.cue-btn').forEach(btn => {
    const match = btn.dataset.cue === id;
    btn.classList.toggle('selected', match);
    if (match) {
      btn.classList.add('playing');
      setTimeout(() => btn.classList.remove('playing'), 240);
    }
  });
  if (activeTab === 'cue') renderInspector();
}

function renderCueGrid() {
  const q = searchText.trim().toLowerCase();
  const filtered = SFX_CATALOG.filter(c => {
    if (activeCat !== 'all' && c.cat !== activeCat) return false;
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q) || c.desc.toLowerCase().includes(q);
  });
  $('cue-count').textContent = `${filtered.length} / ${SFX_CATALOG.length}`;
  const grid = $('cue-grid');
  grid.innerHTML = filtered.map(c => {
    const hasCustom = Boolean(config.cues[c.id]);
    return `<button class="cue-btn ${c.id === selectedCue ? 'selected' : ''}" data-cue="${c.id}">
      <div class="cue-top">
        <strong>${c.icon} ${esc(c.name)}</strong>
        <span class="cue-dot" style="background:${c.color};box-shadow:0 0 8px ${c.color}"></span>
      </div>
      <span>${esc(c.desc)}${hasCustom ? ' · <b style="color:var(--gold)">CUSTOM</b>' : ''}</span>
    </button>`;
  }).join('');
  grid.querySelectorAll('[data-cue]').forEach(btn => {
    btn.onclick = () => triggerCue(btn.dataset.cue);
  });
}

function renderSequenceBar() {
  const steps = activeSeqKey === 'custom' ? customSeq : (SEQUENCES[activeSeqKey] || SEQUENCES.capture);
  $('seq-list').innerHTML = steps.map((st, idx) => {
    const m = cueMeta(st.cue);
    return `<span class="seq-step ${playingSeqIndex === idx ? 'active' : ''}">${m.icon} ${esc(m.name)} <small style="color:var(--muted)">+${st.ms}ms</small></span>`;
  }).join('') + (activeSeqKey === 'custom'
    ? `<button id="btn-add-seq-step" class="btn small" style="margin-left:auto">+ 현재 큐 추가</button><button id="btn-clear-seq" class="btn small danger">비우기</button>`
    : '');
  $('btn-add-seq-step')?.addEventListener('click', () => {
    const lastMs = customSeq.length ? customSeq[customSeq.length - 1].ms + 380 : 0;
    customSeq.push({ cue: selectedCue, ms: lastMs });
    renderSequenceBar();
  });
  $('btn-clear-seq')?.addEventListener('click', () => {
    customSeq = [];
    renderSequenceBar();
  });
}

function playSequence(key) {
  seqTimers.forEach(t => clearTimeout(t));
  seqTimers = [];
  activeSeqKey = key;
  const steps = key === 'custom' ? customSeq : (SEQUENCES[key] || SEQUENCES.capture);
  if (!steps.length) { showToast('타임라인에 스텝이 없습니다.'); return; }
  audio.unlock();
  steps.forEach((st, idx) => {
    seqTimers.push(setTimeout(() => {
      playingSeqIndex = idx;
      renderSequenceBar();
      triggerCue(st.cue, st.opts || {});
    }, st.ms));
  });
  const endMs = steps[steps.length - 1].ms + 500;
  seqTimers.push(setTimeout(() => {
    playingSeqIndex = -1;
    renderSequenceBar();
  }, endMs));
  renderSequenceBar();
}

function syncAudioMaster() {
  audio.configure({
    sound: !muted,
    bgm: bgmLive,
    volume: config.master.volume,
    power: config.master.power,
    random: config.master.random,
    reverb: config.master.reverb,
    cues: config.cues,
    bgmMix: config.bgmMix,
  });
}

function getDefaults() {
  return getEffectiveSfxDefaults();
}

function syncDefaultButtonUi() {
  const btn = $('btn-save-default-sfx');
  if (!btn) return;
  const saved = hasUserSfxDefaults();
  btn.classList.toggle('saved', saved);
  btn.textContent = saved ? '⭐ 기본값 갱신' : '⭐ 기본값으로 저장';
}

function saveCurrentAsDefault() {
  saveUserSfxDefaults(config);
  syncAudioMaster();
  syncDefaultButtonUi();
  renderInspector();
  showToast('⭐ 현재 전체 사운드·BGM·악기·EQ 설정을 내 기본값으로 저장했습니다! (개별 ↺ 리셋 기준 갱신)');
  triggerCue('craft');
}

function drawBgmEqCanvas() {
  const cv = $('bgm-eq-canvas');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const w = cv.width, h = cv.height;
  ctx.clearRect(0, 0, w, h);

  // Horizontal dB reference lines (+12, +6, 0, -6, -12)
  const dbMarks = [12, 6, 0, -6, -12];
  dbMarks.forEach(db => {
    const y = h / 2 - (db / 14) * (h * 0.44);
    ctx.strokeStyle = db === 0 ? 'rgba(126, 238, 255, 0.28)' : 'rgba(126, 238, 255, 0.08)';
    ctx.lineWidth = db === 0 ? 1.2 : 1;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  });

  // Logarithmic frequency axis 40Hz .. 16000Hz
  const minF = 40, maxF = 16000;
  const logMin = Math.log10(minF), logMax = Math.log10(maxF);
  const fToX = f => ((Math.log10(clamp(f, minF, maxF)) - logMin) / (logMax - logMin)) * w;

  BGM_EQ_BANDS.forEach(b => {
    const x = fToX(b.freq);
    ctx.strokeStyle = 'rgba(255, 215, 120, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
  });

  // Compute physical combined EQ curve via Web Audio getFrequencyResponse
  const N = 120;
  const freqs = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    freqs[i] = Math.pow(10, logMin + (i / (N - 1)) * (logMax - logMin));
  }
  const respDb = audio.getBgmEqCurve(freqs);
  const eqOn = Boolean(config.bgmMix?.eq?.enabled);

  // Filled gradient area under/over 0dB line
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  for (let i = 0; i < N; i++) {
    const x = (i / (N - 1)) * w;
    const y = clamp(h / 2 - (respDb[i] / 14) * (h * 0.44), 4, h - 4);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w, h / 2);
  ctx.closePath();
  const fillGrad = ctx.createLinearGradient(0, 0, 0, h);
  fillGrad.addColorStop(0, eqOn ? 'rgba(255, 215, 120, 0.34)' : 'rgba(140, 170, 185, 0.14)');
  fillGrad.addColorStop(0.5, eqOn ? 'rgba(126, 238, 255, 0.18)' : 'rgba(140, 170, 185, 0.08)');
  fillGrad.addColorStop(1, eqOn ? 'rgba(84, 184, 235, 0.30)' : 'rgba(140, 170, 185, 0.12)');
  ctx.fillStyle = fillGrad;
  ctx.fill();

  // Glowing EQ curve stroke
  ctx.beginPath();
  for (let i = 0; i < N; i++) {
    const x = (i / (N - 1)) * w;
    const y = clamp(h / 2 - (respDb[i] / 14) * (h * 0.44), 4, h - 4);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = eqOn ? '#7eeeff' : '#6c8d9e';
  ctx.lineWidth = 2.2;
  ctx.shadowColor = eqOn ? '#6ae8ff' : 'transparent';
  ctx.shadowBlur = eqOn ? 8 : 0;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Control dots + frequency labels for each of the 5 bands
  ctx.font = '600 9.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  BGM_EQ_BANDS.forEach(b => {
    const x = fToX(b.freq);
    const val = eqOn ? (config.bgmMix.eq.bands[b.id] || 0) : 0;
    const y = clamp(h / 2 - (val / 14) * (h * 0.44), 8, h - 14);
    ctx.beginPath();
    ctx.arc(x, y, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = eqOn ? '#ffd778' : '#7a98a8';
    ctx.fill();
    ctx.strokeStyle = '#091724';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#a8cad9';
    ctx.fillText(b.label, clamp(x, 22, w - 22), h - 4);
  });
}

function renderInspector() {
  const root = $('sound-inspector');
  const effDef = getDefaults();
  const userHasDef = hasUserSfxDefaults();
  const defCueVal = (cueId, k, fallback) => {
    const ov = effDef.cues?.[cueId];
    return ov && ov[k] !== undefined ? Number(ov[k]) : fallback;
  };
  if (activeTab === 'cue') {
    const meta = cueMeta(selectedCue);
    const cv = getCueConfig(selectedCue);
    const cueDefs = {
      gain: defCueVal(selectedCue, 'gain', 1),
      pitch: defCueVal(selectedCue, 'pitch', 1),
      decay: defCueVal(selectedCue, 'decay', 1),
      reverbSend: defCueVal(selectedCue, 'reverbSend', 1),
      hp: defCueVal(selectedCue, 'hp', 20),
      lp: defCueVal(selectedCue, 'lp', 18000),
    };
    const dirtyCls = (a, b) => (Math.abs(a - b) > 0.001 ? 'dirty' : '');
    const extraControl = selectedCue === 'step'
      ? `<div class="field"><label>표면 재질</label><select id="ex-surface" class="studio-select"><option value="grass" ${stepSurface === 'grass' ? 'selected' : ''}>초원 잔디</option><option value="path" ${stepSurface === 'path' ? 'selected' : ''}>흙길</option><option value="sand" ${stepSurface === 'sand' ? 'selected' : ''}>해변 모래</option></select></div>`
      : selectedCue === 'palChirp'
      ? `<div class="field"><label>팰 종 선택 (300종 고유 보이스)</label><select id="ex-species" class="studio-select">${PAL_CATALOG.slice(0, 60).map(p => `<option value="${p.id}" ${chirpSpecies === p.id ? 'selected' : ''}>${p.dex ? '#' + p.dex + ' ' : ''}${esc(p.name)} (${esc(p.english)})</option>`).join('')}</select></div>`
      : selectedCue === 'captureWobble'
      ? `<div class="field"><label>흔들림 단계 (원작 3단계 피치 고조)</label><select id="ex-stage" class="studio-select"><option value="0" ${wobbleStage === 0 ? 'selected' : ''}>1단계 흔들림 (E5)</option><option value="1" ${wobbleStage === 1 ? 'selected' : ''}>2단계 흔들림 (F#5 고조)</option><option value="2" ${wobbleStage === 2 ? 'selected' : ''}>3단계 흔들림 (A5 임박)</option></select></div>`
      : '';

    root.innerHTML = `
      <div>
        <h3 class="sec-title">선택된 큐: ${meta.icon} ${esc(meta.name)} (${meta.id})</h3>
        <p style="font-size:12px;color:var(--muted);margin:0 0 10px">${esc(meta.desc)}</p>
        ${extraControl}
      </div>
      <div>
        <h3 class="sec-title">개별 큐 사운드 튜닝 (항목별 ↺ 개별 초기화)</h3>
        <div class="field-grid">
          <div class="field"><label>게인 (Gain) <span class="field-val-wrap"><output id="oc-gain">${Math.round(cv.gain * 100)}%</output><button class="mini-reset ${dirtyCls(cv.gain, cueDefs.gain)}" data-cue-reset="gain" title="게인만 기본값으로 리셋">↺</button></span></label><input id="c-gain" type="range" min="0.2" max="2.0" step="0.05" value="${cv.gain}"></div>
          <div class="field"><label>피치 배율 <span class="field-val-wrap"><output id="oc-pitch">${cv.pitch.toFixed(2)}×</output><button class="mini-reset ${dirtyCls(cv.pitch, cueDefs.pitch)}" data-cue-reset="pitch" title="피치만 기본값으로 리셋">↺</button></span></label><input id="c-pitch" type="range" min="0.5" max="2.0" step="0.02" value="${cv.pitch}"></div>
          <div class="field"><label>길이·감쇠 <span class="field-val-wrap"><output id="oc-decay">${cv.decay.toFixed(2)}×</output><button class="mini-reset ${dirtyCls(cv.decay, cueDefs.decay)}" data-cue-reset="decay" title="길이·감쇠만 기본값으로 리셋">↺</button></span></label><input id="c-decay" type="range" min="0.4" max="2.2" step="0.05" value="${cv.decay}"></div>
          <div class="field"><label>리버브 센드 <span class="field-val-wrap"><output id="oc-rev">${Math.round(cv.reverbSend * 100)}%</output><button class="mini-reset ${dirtyCls(cv.reverbSend, cueDefs.reverbSend)}" data-cue-reset="reverbSend" title="리버브 센드만 기본값으로 리셋">↺</button></span></label><input id="c-rev" type="range" min="0" max="1.5" step="0.05" value="${cv.reverbSend}"></div>
          <div class="field"><label>하이패스 (HP) <span class="field-val-wrap"><output id="oc-hp">${cv.hp}Hz</output><button class="mini-reset ${dirtyCls(cv.hp, cueDefs.hp)}" data-cue-reset="hp" title="HP만 기본값으로 리셋">↺</button></span></label><input id="c-hp" type="range" min="20" max="4000" step="20" value="${cv.hp}"></div>
          <div class="field"><label>로우패스 (LP) <span class="field-val-wrap"><output id="oc-lp">${cv.lp}Hz</output><button class="mini-reset ${dirtyCls(cv.lp, cueDefs.lp)}" data-cue-reset="lp" title="LP만 기본값으로 리셋">↺</button></span></label><input id="c-lp" type="range" min="800" max="18000" step="100" value="${cv.lp}"></div>
        </div>
        <label class="toggle-row" style="margin-top:9px">
          <span>이 효과음만 음소거</span>
          <input id="c-muted" type="checkbox" ${cv.muted ? 'checked' : ''}>
        </label>
        <div class="chip-group" style="margin-top:10px">
          <button id="btn-audition-cue" class="btn small primary">▶ 수정본 즉시 청취</button>
          <button id="btn-reset-cue" class="btn small danger">↺ 이 큐 초기화</button>
        </div>
      </div>
    `;

    const patchCue = (k, val) => {
      config.cues[selectedCue] = { ...(config.cues[selectedCue] || {}), [k]: val };
      audio.setCueOverride(selectedCue, config.cues[selectedCue]);
      renderCueGrid();
    };
    $('c-gain').oninput = e => { const v = +e.target.value; $('oc-gain').textContent = Math.round(v * 100) + '%'; patchCue('gain', v); };
    $('c-pitch').oninput = e => { const v = +e.target.value; $('oc-pitch').textContent = v.toFixed(2) + '×'; patchCue('pitch', v); };
    $('c-decay').oninput = e => { const v = +e.target.value; $('oc-decay').textContent = v.toFixed(2) + '×'; patchCue('decay', v); };
    $('c-rev').oninput = e => { const v = +e.target.value; $('oc-rev').textContent = Math.round(v * 100) + '%'; patchCue('reverbSend', v); };
    $('c-hp').oninput = e => { const v = +e.target.value; $('oc-hp').textContent = v + 'Hz'; patchCue('hp', v); };
    $('c-lp').oninput = e => { const v = +e.target.value; $('oc-lp').textContent = v + 'Hz'; patchCue('lp', v); };
    $('c-muted').onchange = e => patchCue('muted', e.target.checked);
    root.querySelectorAll('[data-cue-reset]').forEach(btn => {
      btn.onclick = () => {
        const k = btn.dataset.cueReset;
        const baseOv = effDef.cues?.[selectedCue];
        if (baseOv && baseOv[k] !== undefined) {
          config.cues[selectedCue] = { ...(config.cues[selectedCue] || {}), [k]: baseOv[k] };
        } else if (config.cues[selectedCue]) {
          delete config.cues[selectedCue][k];
          if (!Object.keys(config.cues[selectedCue]).length) delete config.cues[selectedCue];
        }
        audio.setCueOverride(selectedCue, config.cues[selectedCue] || null);
        renderCueGrid();
        renderInspector();
        showToast(`"${meta.name}" ${k} 항목 기본값으로 복원`);
      };
    });
    $('btn-audition-cue').onclick = () => triggerCue(selectedCue);
    $('btn-reset-cue').onclick = () => {
      const baseOv = effDef.cues?.[selectedCue];
      if (baseOv) config.cues[selectedCue] = JSON.parse(JSON.stringify(baseOv));
      else delete config.cues[selectedCue];
      audio.setCueOverride(selectedCue, config.cues[selectedCue] || null);
      renderCueGrid();
      renderInspector();
      showToast(`"${meta.name}" ${userHasDef ? '내 기본값' : '기본값'}으로 복원`);
    };
    $('ex-surface')?.addEventListener('change', e => { stepSurface = e.target.value; triggerCue('step'); });
    $('ex-species')?.addEventListener('change', e => { chirpSpecies = e.target.value; triggerCue('palChirp'); });
    $('ex-stage')?.addEventListener('change', e => { wobbleStage = +e.target.value; triggerCue('captureWobble'); });
  } else if (activeTab === 'synth') {
    const sp = config.customSynth;
    const defSp = effDef.customSynth;
    const waves = [
      { id: 'sine', label: '웜 사인 (서브/바디)' },
      { id: 'triangle', label: '소프트 트라이앵글' },
      { id: 'sawtooth', label: '필터 오케스트라 (LPF)' },
    ];
    const banks = [
      { id: 'pink', label: '핑크 노이즈 (바람·물결·공기)' },
      { id: 'brown', label: '브라운 노이즈 (화염·천둥·지진)' },
      { id: 'crackle', label: '크래클 (플라즈마·불티·얼음)' },
      { id: 'gravel', label: '그래블 (자갈·목편·식감 폴리)' },
    ];
    const t1Cut = Number(sp.tone1.cutoff ?? 1400);
    const t1Dur = Number(sp.tone1.dur ?? 0.28);
    const t2Cut = Number(sp.tone2.cutoff ?? 2200);
    const t2Delay = Number(sp.tone2.delay ?? 0.04);
    const nBank = sp.noise.bank || 'pink';
    root.innerHTML = `
      <div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:7px">
          <h3 class="sec-title" style="margin:0">v3.0 어쿠스틱 · 폴리 4레이어 신스</h3>
          <button id="btn-reset-synth-all" class="btn small" style="padding:3px 7px;font-size:11px">↺ 신스 초기화</button>
        </div>
        <div class="preset-chips" style="margin-bottom:10px">
          ${SYNTH_TEMPLATES.map((t, i) => `<button class="preset-chip" data-tpl="${i}">${t.name}</button>`).join('')}
        </div>
        <button id="btn-play-synth" class="btn primary small" style="width:100%;margin-bottom:10px">▶ 어쿠스틱 커스텀 신스 즉시 재생</button>
      </div>
      <div>
        <div class="toggle-row">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;flex:1"><input id="s-t1-on" type="checkbox" ${sp.tone1.enabled ? 'checked' : ''}><span>1. 웜 서브 · 바디 레이어 (LPF)</span></label>
          <button class="mini-reset" data-synth-reset="tone1" title="Tone 1 레이어만 기본값으로 리셋">↺</button>
        </div>
        <div class="field-grid" style="margin-top:7px">
          <div class="field"><label>음색</label><select id="s-t1-type" class="studio-select">${waves.map(w => `<option value="${w.id}" ${sp.tone1.type === w.id ? 'selected' : ''}>${w.label}</option>`).join('')}</select></div>
          <div class="field"><label>길이 <output id="os-t1-d">${t1Dur.toFixed(2)}s</output></label><input id="s-t1-d" type="range" min="0.06" max="1.2" step="0.02" value="${t1Dur}"></div>
          <div class="field"><label>LPF 컷오프 <output id="os-t1-cut">${t1Cut}Hz</output></label><input id="s-t1-cut" type="range" min="240" max="6000" step="40" value="${t1Cut}"></div>
          <div class="field"><label>시작 Hz <output id="os-t1-f1">${sp.tone1.f1}</output></label><input id="s-t1-f1" type="range" min="36" max="2000" step="10" value="${sp.tone1.f1}"></div>
          <div class="field"><label>종료 Hz <output id="os-t1-f2">${sp.tone1.f2}</output></label><input id="s-t1-f2" type="range" min="28" max="2000" step="10" value="${sp.tone1.f2}"></div>
        </div>
      </div>
      <div>
        <div class="toggle-row">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;flex:1"><input id="s-t2-on" type="checkbox" ${sp.tone2.enabled ? 'checked' : ''}><span>2. 스테레오 하모닉 패드 (LPF)</span></label>
          <button class="mini-reset" data-synth-reset="tone2" title="Tone 2 레이어만 기본값으로 리셋">↺</button>
        </div>
        <div class="field-grid" style="margin-top:7px">
          <div class="field"><label>음색</label><select id="s-t2-type" class="studio-select">${waves.map(w => `<option value="${w.id}" ${sp.tone2.type === w.id ? 'selected' : ''}>${w.label}</option>`).join('')}</select></div>
          <div class="field"><label>지연 <output id="os-t2-dl">${t2Delay.toFixed(2)}s</output></label><input id="s-t2-dl" type="range" min="0" max="0.4" step="0.01" value="${t2Delay}"></div>
          <div class="field"><label>LPF 컷오프 <output id="os-t2-cut">${t2Cut}Hz</output></label><input id="s-t2-cut" type="range" min="320" max="7000" step="50" value="${t2Cut}"></div>
          <div class="field"><label>시작 Hz <output id="os-t2-f1">${sp.tone2.f1}</output></label><input id="s-t2-f1" type="range" min="60" max="2400" step="10" value="${sp.tone2.f1}"></div>
          <div class="field"><label>종료 Hz <output id="os-t2-f2">${sp.tone2.f2}</output></label><input id="s-t2-f2" type="range" min="60" max="2400" step="10" value="${sp.tone2.f2}"></div>
        </div>
      </div>
      <div>
        <div class="toggle-row">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;flex:1"><input id="s-n-on" type="checkbox" ${sp.noise.enabled ? 'checked' : ''}><span>3. 유기적 폴리 스윕 레이어</span></label>
          <button class="mini-reset" data-synth-reset="noise" title="노이즈 레이어만 기본값으로 리셋">↺</button>
        </div>
        <div class="field" style="margin-top:7px">
          <label>폴리 질감 뱅크</label>
          <select id="s-n-bank" class="studio-select">${banks.map(b => `<option value="${b.id}" ${nBank === b.id ? 'selected' : ''}>${b.label}</option>`).join('')}</select>
        </div>
        <div class="field-grid" style="margin-top:7px">
          <div class="field"><label>스윕 시작 <output id="os-n-hp">${sp.noise.hp}Hz</output></label><input id="s-n-hp" type="range" min="120" max="8000" step="40" value="${sp.noise.hp}"></div>
          <div class="field"><label>스윕 종료 <output id="os-n-lp">${sp.noise.lp}Hz</output></label><input id="s-n-lp" type="range" min="180" max="12000" step="60" value="${sp.noise.lp}"></div>
        </div>
      </div>
      <div>
        <div class="toggle-row">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;flex:1"><input id="s-c-on" type="checkbox" ${sp.chime.enabled ? 'checked' : ''}><span>4. Karplus-Strong 어쿠스틱 하프</span></label>
          <button class="mini-reset" data-synth-reset="chime" title="하프 화음 레이어만 기본값으로 리셋">↺</button>
        </div>
        <div class="field" style="margin-top:7px">
          <label>하프 화음 Hz (쉼표 구분)</label>
          <input id="s-c-notes" class="studio-input" value="${(sp.chime.notes || []).join(', ')}">
        </div>
      </div>
    `;

    const playSynth = () => {
      audio.unlock();
      audio.playSynthSpec(config.customSynth, { x: spatialPan, intensity: spatialIntensity });
      ripples.push({ age: 0, life: 0.75, color: '#ffe07d' });
      $('stage-cue-title').textContent = `🎛 ${config.customSynth.name || '커스텀 신스'}`;
      $('stage-audio-status').textContent = `v3.0 어쿠스틱 커스텀 신스 재생 · ${new Date().toLocaleTimeString('ko-KR')}`;
    };
    $('btn-play-synth').onclick = playSynth;
    $('btn-reset-synth-all').onclick = () => {
      config.customSynth = JSON.parse(JSON.stringify(defSp));
      renderInspector();
      showToast('커스텀 신스 전체를 기본값으로 복원했습니다.');
    };
    root.querySelectorAll('[data-synth-reset]').forEach(btn => {
      btn.onclick = () => {
        const lk = btn.dataset.synthReset;
        if (defSp[lk]) {
          config.customSynth[lk] = JSON.parse(JSON.stringify(defSp[lk]));
          renderInspector();
          showToast(`신스 ${lk} 레이어 기본값 복원`);
        }
      };
    });
    root.querySelectorAll('[data-tpl]').forEach(b => {
      b.onclick = () => {
        config.customSynth = JSON.parse(JSON.stringify(SYNTH_TEMPLATES[+b.dataset.tpl]));
        renderInspector();
        playSynth();
      };
    });
    $('s-t1-on').onchange = e => { sp.tone1.enabled = e.target.checked; };
    $('s-t1-type').onchange = e => { sp.tone1.type = e.target.value; playSynth(); };
    $('s-t1-d').oninput = e => { sp.tone1.dur = +e.target.value; $('os-t1-d').textContent = sp.tone1.dur.toFixed(2) + 's'; };
    $('s-t1-cut').oninput = e => { sp.tone1.cutoff = +e.target.value; $('os-t1-cut').textContent = sp.tone1.cutoff + 'Hz'; };
    $('s-t1-f1').oninput = e => { sp.tone1.f1 = +e.target.value; $('os-t1-f1').textContent = String(sp.tone1.f1); };
    $('s-t1-f2').oninput = e => { sp.tone1.f2 = +e.target.value; $('os-t1-f2').textContent = String(sp.tone1.f2); };
    $('s-t2-on').onchange = e => { sp.tone2.enabled = e.target.checked; };
    $('s-t2-type').onchange = e => { sp.tone2.type = e.target.value; playSynth(); };
    $('s-t2-dl').oninput = e => { sp.tone2.delay = +e.target.value; $('os-t2-dl').textContent = sp.tone2.delay.toFixed(2) + 's'; };
    $('s-t2-cut').oninput = e => { sp.tone2.cutoff = +e.target.value; $('os-t2-cut').textContent = sp.tone2.cutoff + 'Hz'; };
    $('s-t2-f1').oninput = e => { sp.tone2.f1 = +e.target.value; $('os-t2-f1').textContent = String(sp.tone2.f1); };
    $('s-t2-f2').oninput = e => { sp.tone2.f2 = +e.target.value; $('os-t2-f2').textContent = String(sp.tone2.f2); };
    $('s-n-on').onchange = e => { sp.noise.enabled = e.target.checked; };
    $('s-n-bank').onchange = e => { sp.noise.bank = e.target.value; playSynth(); };
    $('s-n-hp').oninput = e => { sp.noise.hp = +e.target.value; $('os-n-hp').textContent = sp.noise.hp + 'Hz'; };
    $('s-n-lp').oninput = e => { sp.noise.lp = +e.target.value; $('os-n-lp').textContent = sp.noise.lp + 'Hz'; };
    $('s-c-on').onchange = e => { sp.chime.enabled = e.target.checked; };
    $('s-c-notes').onchange = e => {
      const nums = e.target.value.split(',').map(v => Number(v.trim())).filter(n => Number.isFinite(n) && n >= 40 && n <= 8000);
      if (nums.length) sp.chime.notes = nums;
    };
  } else if (activeTab === 'bgm') {
    if (!config.bgmMix) config.bgmMix = defaultBgmMix();
    if (!config.bgmMix.space) config.bgmMix.space = defaultBgmMix().space;
    if (!config.bgmMix.track) config.bgmMix.track = 'zelda';
    if (config.bgmMix.natureAccents === undefined) config.bgmMix.natureAccents = true;
    const bm = config.bgmMix;
    const defBm = effDef.bgmMix || defaultBgmMix();
    const spc = bm.space;
    const defSpc = defBm.space || defaultBgmMix().space;
    const anySolo = BGM_LAYERS.some(l => Boolean(bm.layers[l.id]?.solo));
    const activeSc = BGM_SCENES.find(s => s.id === bgmEnv.scene) || BGM_SCENES[0];
    const activeTrack = BGM_TRACKS.find(tr => tr.id === bm.track) || BGM_TRACKS[0];
    const nowPlaying = audio.getStats().bgmNowPlaying || activeSc.name;
    const melodicInsts = BGM_INSTRUMENTS.filter(ins => ins.kind === 'melodic');
    const percInsts = BGM_INSTRUMENTS.filter(ins => ins.kind === 'perc');
    const dirtyNum = (a, b) => (Math.abs(Number(a) - Number(b)) > 0.005 ? 'dirty' : '');

    root.innerHTML = `
      <div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:7px">
          <h3 class="sec-title" style="margin:0">🎵 BGM 곡 선택 (기존 곡 전부 보존)</h3>
          <button id="btn-reset-track" class="btn small" style="padding:3px 7px;font-size:11px">↺ 곡 기본값</button>
        </div>
        <div class="bgm-track-list">
          ${BGM_TRACKS.map(tr => `
            <button class="bgm-track-btn ${bm.track === tr.id ? 'selected' : ''}" data-bgm-track="${tr.id}">
              <strong><span>${tr.icon} ${esc(tr.name)}</span>${bm.track === tr.id ? '<span class="pill-count">선택됨</span>' : ''}</strong>
              <span>${esc(tr.desc)}</span>
            </button>
          `).join('')}
        </div>
        <div class="toggle-row" style="margin-bottom:9px">
          <label style="display:flex;align-items:center;gap:7px;cursor:pointer;flex:1">
            <input id="b-nature" type="checkbox" ${bm.natureAccents ? 'checked' : ''}>
            <span>🐦 낮 새소리 · 밤 귀뚜라미 (기존 자연음)</span>
          </label>
          <button class="mini-reset ${bm.natureAccents !== defBm.natureAccents ? 'dirty' : ''}" id="btn-reset-nature" title="자연음 토글만 기본값으로 리셋">↺</button>
        </div>

        <h3 class="sec-title">장면별 적응형 BGM (${esc(activeTrack.name)})</h3>
        <div class="chip-group" style="margin-bottom:8px">
          <button id="btn-toggle-bgm" class="btn ${bgmLive ? 'primary' : 'cyan'} small" style="flex:1">${bgmLive ? '⏹ BGM 정지' : '▶ BGM 재생'}</button>
          <button id="btn-next-bgm-phrase" class="btn small">🎹 다음 악구</button>
          <button id="btn-export-bgm-wav" class="btn small cyan" title="현재 곡·악기·공간감·EQ 적용 44.1kHz WAV 저장">⬇ WAV</button>
          <button id="btn-save-default-bgm" class="btn small gold" title="현재 설정을 내 기본값으로 저장">⭐ 기본값 저장</button>
        </div>
        <div style="padding:7px 10px;border-radius:7px;background:#0a1824;border:1px solid #7eeeff33;margin-bottom:8px;font-size:11.5px">
          <strong id="bgm-now-playing" style="color:var(--gold)">${esc(nowPlaying)}</strong>
        </div>
        <div class="bgm-scene-grid">
          ${BGM_SCENES.map((sc, idx) => `
            <button class="bgm-scene-btn ${bgmEnv.scene === sc.id ? 'selected' : ''} ${idx === 4 ? 'full' : ''}" data-bgm-scene="${sc.id}">
              <strong><span>${sc.icon} ${esc(sc.name.split(' · ')[0])}</span><span class="cue-dot" style="background:${sc.color};box-shadow:0 0 8px ${sc.color}"></span></strong>
              <span>${esc(sc.subtitle)}</span>
            </button>
          `).join('')}
        </div>
      </div>

      <div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:7px">
          <h3 class="sec-title" style="margin:0">🌌 공간감 · 잔향 &amp; 편안함 리마스터</h3>
          <button id="btn-reset-space" class="btn small" style="padding:3px 7px;font-size:11px">↺ 공간감 초기화</button>
        </div>
        <div class="preset-chips" style="margin-bottom:8px">
          ${BGM_SPACE_PRESETS.map((pr, i) => `<button class="preset-chip" data-spreset="${i}">${pr.name}</button>`).join('')}
        </div>
        <div class="field-grid">
          <div class="field"><label>잔향감 (2.9s 홀) <span class="field-val-wrap"><output id="osp-rev">${Math.round(spc.reverb * 100)}%</output><button class="mini-reset ${dirtyNum(spc.reverb, defSpc.reverb)}" data-space-reset="reverb" title="잔향감만 리셋">↺</button></span></label><input id="sp-rev" type="range" min="0" max="1" step="0.02" value="${spc.reverb}"></div>
          <div class="field"><label>공간 깊이 (프리딜레이) <span class="field-val-wrap"><output id="osp-pre">${Math.round(spc.preDelayMs)}ms</output><button class="mini-reset ${dirtyNum(spc.preDelayMs, defSpc.preDelayMs)}" data-space-reset="preDelayMs" title="공간 깊이만 리셋">↺</button></span></label><input id="sp-pre" type="range" min="0" max="80" step="2" value="${spc.preDelayMs}"></div>
          <div class="field"><label>스테레오 공간 폭 <span class="field-val-wrap"><output id="osp-wid">${Math.round(spc.width * 100)}%</output><button class="mini-reset ${dirtyNum(spc.width, defSpc.width)}" data-space-reset="width" title="스테레오 폭만 리셋">↺</button></span></label><input id="sp-wid" type="range" min="0" max="1.5" step="0.05" value="${spc.width}"></div>
          <div class="field"><label>장시간 편안함 <span class="field-val-wrap"><output id="osp-wrm">${Math.round(spc.warmth * 100)}%</output><button class="mini-reset ${dirtyNum(spc.warmth, defSpc.warmth)}" data-space-reset="warmth" title="편안함 스무딩만 리셋">↺</button></span></label><input id="sp-wrm" type="range" min="0" max="1" step="0.02" value="${spc.warmth}"></div>
        </div>
      </div>

      <div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:7px">
          <h3 class="sec-title" style="margin:0">🎚 악기별 레이어 &amp; 악기 바꾸기 (7 Stems)</h3>
          <button id="btn-reset-stems" class="btn small" style="padding:3px 7px;font-size:11px">↺ 7레이어 초기화</button>
        </div>
        <div class="preset-chips" style="margin-bottom:6px">
          ${BGM_LAYER_PRESETS.map((pr, i) => `<button class="preset-chip" data-lpreset="${i}">${pr.name}</button>`).join('')}
        </div>
        <div class="preset-chips" style="margin-bottom:8px">
          ${BGM_ENSEMBLE_PRESETS.map((pr, i) => `<button class="preset-chip" data-epreset="${i}" title="7개 스템의 악기 구성을 한 번에 교체">${pr.name}</button>`).join('')}
        </div>
        <div class="stem-list">
          ${BGM_LAYERS.map(l => {
            const st = bm.layers[l.id] || { enabled: true, solo: false, gain: 1.0, instrument: l.defaultInst };
            const defSt = defBm.layers?.[l.id] || { enabled: true, solo: false, gain: 1.0, instrument: l.defaultInst };
            const curInst = st.instrument || l.defaultInst;
            const instList = l.kind === 'perc' ? percInsts : melodicInsts;
            const effectivelyMuted = anySolo ? !st.solo : !st.enabled;
            const isDirty = st.enabled !== defSt.enabled || st.solo !== defSt.solo || Math.abs(st.gain - defSt.gain) > 0.005 || curInst !== defSt.instrument;
            return `<div class="stem-row ${effectivelyMuted ? 'muted' : ''} ${st.solo ? 'soloed' : ''}" data-stem-row="${l.id}">
              <div class="stem-row-top">
                <div class="stem-name" title="${esc(l.desc)}"><span class="cue-dot" style="background:${l.color}"></span>${l.icon} ${esc(l.name)}</div>
                <button class="stem-toggle ${st.enabled ? 'on' : 'mute-on'}" data-stem-mute="${l.id}" title="레이어 켜기/음소거">${st.enabled ? 'ON' : 'M'}</button>
                <button class="stem-toggle ${st.solo ? 'solo-on' : ''}" data-stem-solo="${l.id}" title="이 악기만 솔로 청취">S</button>
                <button class="mini-reset ${isDirty ? 'dirty' : ''}" data-stem-reset="${l.id}" title="${esc(l.name)} 레이어(악기·볼륨·ON/M)만 개별 초기화">↺</button>
              </div>
              <div class="stem-row-bottom">
                <select class="stem-inst-select" data-stem-inst="${l.id}" aria-label="${esc(l.name)} 악기 변경">
                  ${instList.map(ins => `<option value="${ins.id}" ${curInst === ins.id ? 'selected' : ''}>${ins.icon} ${esc(ins.name)}</option>`).join('')}
                </select>
                <input type="range" min="0" max="1.8" step="0.05" value="${st.gain}" data-stem-gain="${l.id}" aria-label="${esc(l.name)} 볼륨">
                <span class="stem-pct" id="osp-${l.id}">${Math.round(st.gain * 100)}%</span>
              </div>
            </div>`;
          }).join('')}
        </div>
      </div>

      <div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:7px">
          <h3 class="sec-title" style="margin:0">🎛 5밴드 BGM 이퀄라이저</h3>
          <div style="display:flex;gap:4px;align-items:center">
            <button id="btn-eq-toggle" class="btn small ${bm.eq.enabled ? 'active' : ''}" style="padding:3px 7px;font-size:11px">${bm.eq.enabled ? 'EQ ON' : 'EQ OFF'}</button>
            <button id="btn-eq-reset" class="btn small" style="padding:3px 7px;font-size:11px" title="EQ를 저장된 기본값으로 복원">↺ 기본</button>
            <button id="btn-eq-flat" class="btn small" style="padding:3px 7px;font-size:11px" title="모든 밴드 0dB 플랫">0dB</button>
          </div>
        </div>
        <div class="preset-chips" style="margin-bottom:8px">
          ${BGM_EQ_PRESETS.map((pr, i) => `<button class="preset-chip" data-eqpreset="${i}">${pr.name}</button>`).join('')}
        </div>
        <div class="eq-canvas-wrap">
          <canvas id="bgm-eq-canvas" width="360" height="108" aria-label="BGM 5밴드 이퀄라이저 주파수 응답 그래프"></canvas>
        </div>
        <div class="eq-bands-list">
          ${BGM_EQ_BANDS.map(b => {
            const db = Number(bm.eq.bands[b.id] ?? 0);
            const defDb = Number(defBm.eq?.bands?.[b.id] ?? 0);
            const sign = db > 0 ? '+' : '';
            return `<div class="eq-band-row">
              <span class="eq-band-freq">${b.label}</span>
              <span class="eq-band-name">${esc(b.name)}</span>
              <input type="range" min="-12" max="12" step="0.5" value="${db}" data-eq-band="${b.id}" aria-label="${b.label} ${esc(b.name)}">
              <span class="eq-band-val" id="oeq-${b.id}">${sign}${db.toFixed(1)}dB</span>
              <button class="mini-reset ${dirtyNum(db, defDb)}" data-eq-reset="${b.id}" title="${b.label} 밴드만 기본값(${defDb > 0 ? '+' : ''}${defDb.toFixed(1)}dB)으로 리셋">↺</button>
            </div>`;
          }).join('')}
        </div>
        <div class="field" style="margin-top:10px">
          <label>해안 파도·초원 바람결 <span class="field-val-wrap"><output id="ob-coast">${Math.round(bgmEnv.nearCoast * 100)}%</output><button class="mini-reset ${dirtyNum(bgmEnv.nearCoast, 0.3)}" id="btn-reset-coast" title="해안 바람결만 기본값(30%)으로 리셋">↺</button></span></label>
          <input id="b-coast" type="range" min="0" max="1" step="0.05" value="${bgmEnv.nearCoast}">
        </div>
      </div>
    `;
    drawBgmEqCanvas();

    const refreshBgmStatus = () => {
      const st = audio.getStats();
      const el = $('bgm-now-playing');
      if (el) el.textContent = st.bgmNowPlaying || activeSc.name;
      $('stage-cue-title').textContent = `🎼 ${st.bgmNowPlaying || activeSc.name}`;
      $('stage-audio-status').textContent = `${activeTrack.icon} ${activeTrack.name} · 잔향 ${Math.round(spc.reverb * 100)}% · 레이어 ${st.bgmActiveLayers?.length ?? 7}/7 · EQ ${bm.eq.enabled ? 'ON' : 'OFF'}`;
    };
    const ensureLiveBgm = () => {
      audio.unlock();
      if (!bgmLive) {
        bgmLive = true;
        syncAudioMaster();
        audio.triggerNextBgmPhrase(bgmEnv.scene);
      } else {
        syncAudioMaster();
      }
    };

    // Track selector & Nature accents
    root.querySelectorAll('[data-bgm-track]').forEach(btn => {
      btn.onclick = () => {
        const tid = btn.dataset.bgmTrack;
        bm.track = tid;
        audio.setBgmTrack(tid);
        bgmLive = true;
        audio.unlock();
        syncAudioMaster();
        audio.triggerNextBgmPhrase(bgmEnv.scene);
        const tr = BGM_TRACKS.find(x => x.id === tid);
        showToast(`🎵 BGM 곡 전환: ${tr?.name || tid}`);
        refreshBgmStatus();
        renderInspector();
      };
    });
    $('btn-reset-track').onclick = () => {
      bm.track = defBm.track || 'zelda';
      bm.natureAccents = defBm.natureAccents !== undefined ? defBm.natureAccents : true;
      audio.setBgmTrack(bm.track);
      audio.setBgmNatureAccents(bm.natureAccents);
      if (bgmLive) audio.triggerNextBgmPhrase(bgmEnv.scene);
      showToast('BGM 곡 및 자연음을 기본값으로 복원했습니다.');
      refreshBgmStatus();
      renderInspector();
    };
    $('b-nature').onchange = e => {
      bm.natureAccents = e.target.checked;
      audio.setBgmNatureAccents(bm.natureAccents);
      showToast(bm.natureAccents ? '🐦 낮 새소리 · 밤 귀뚜라미 켜짐' : '🐦 자연 환경음 끔');
      renderInspector();
    };
    $('btn-reset-nature').onclick = () => {
      bm.natureAccents = defBm.natureAccents !== undefined ? defBm.natureAccents : true;
      audio.setBgmNatureAccents(bm.natureAccents);
      renderInspector();
    };

    $('btn-save-default-bgm').onclick = saveCurrentAsDefault;
    $('btn-toggle-bgm').onclick = () => {
      bgmLive = !bgmLive;
      audio.unlock();
      syncAudioMaster();
      if (bgmLive) audio.triggerNextBgmPhrase(bgmEnv.scene);
      refreshBgmStatus();
      renderInspector();
    };
    $('btn-next-bgm-phrase').onclick = () => {
      bgmLive = true;
      audio.unlock();
      syncAudioMaster();
      audio.triggerNextBgmPhrase(bgmEnv.scene);
      ripples.push({ age: 0, life: 0.9, color: activeSc.color });
      refreshBgmStatus();
    };
    root.querySelectorAll('[data-bgm-scene]').forEach(btn => {
      btn.onclick = () => {
        const s = btn.dataset.bgmScene;
        bgmEnv.scene = s;
        bgmEnv.bossActive = s === 'boss';
        bgmEnv.zone = s === 'sky' ? 'ruins' : 'meadow';
        bgmEnv.worldTime = s === 'night' ? 0.92 : s === 'sunset' ? 0.72 : 0.45;
        bgmLive = true;
        audio.unlock();
        syncAudioMaster();
        audio.triggerNextBgmPhrase(s);
        ripples.push({ age: 0, life: 0.9, color: (BGM_SCENES.find(x => x.id === s)?.color) || '#7eeeff' });
        refreshBgmStatus();
        renderInspector();
      };
    });

    // Spatial Hall, Reverb, Stereo Width & Comfort Smoothing Controls + Individual Resets
    $('sp-rev').oninput = e => {
      spc.reverb = +e.target.value;
      $('osp-rev').textContent = Math.round(spc.reverb * 100) + '%';
      audio.setBgmSpace({ reverb: spc.reverb });
      refreshBgmStatus();
    };
    $('sp-pre').oninput = e => {
      spc.preDelayMs = +e.target.value;
      $('osp-pre').textContent = Math.round(spc.preDelayMs) + 'ms';
      audio.setBgmSpace({ preDelayMs: spc.preDelayMs });
    };
    $('sp-wid').oninput = e => {
      spc.width = +e.target.value;
      $('osp-wid').textContent = Math.round(spc.width * 100) + '%';
      audio.setBgmSpace({ width: spc.width });
    };
    $('sp-wrm').oninput = e => {
      spc.warmth = +e.target.value;
      $('osp-wrm').textContent = Math.round(spc.warmth * 100) + '%';
      audio.setBgmSpace({ warmth: spc.warmth });
    };
    root.querySelectorAll('[data-space-reset]').forEach(btn => {
      btn.onclick = () => {
        const k = btn.dataset.spaceReset;
        spc[k] = defSpc[k];
        audio.setBgmSpace({ [k]: spc[k] });
        refreshBgmStatus();
        renderInspector();
        showToast(`공간감 ${k} 항목 기본값 복원`);
      };
    });
    root.querySelectorAll('[data-spreset]').forEach(btn => {
      btn.onclick = () => {
        const pr = BGM_SPACE_PRESETS[+btn.dataset.spreset];
        bm.space = { ...pr.space };
        ensureLiveBgm();
        audio.setBgmSpace(bm.space);
        showToast(`공간감 · 잔향 프리셋: ${pr.name}`);
        refreshBgmStatus();
        renderInspector();
      };
    });
    $('btn-reset-space').onclick = () => {
      bm.space = { ...defSpc };
      audio.setBgmSpace(bm.space);
      refreshBgmStatus();
      renderInspector();
      showToast('공간감 · 잔향 전체를 기본값으로 복원했습니다.');
    };

    // 7-Stem Layer Controls + Per-Layer Instrument Swap + Individual Stem Reset
    root.querySelectorAll('[data-stem-mute]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.dataset.stemMute;
        bm.layers[id].enabled = !bm.layers[id].enabled;
        audio.setBgmLayer(id, bm.layers[id]);
        refreshBgmStatus();
        renderInspector();
      };
    });
    root.querySelectorAll('[data-stem-solo]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.dataset.stemSolo;
        bm.layers[id].solo = !bm.layers[id].solo;
        audio.setBgmLayer(id, bm.layers[id]);
        refreshBgmStatus();
        renderInspector();
      };
    });
    root.querySelectorAll('[data-stem-inst]').forEach(sel => {
      sel.onchange = e => {
        const id = sel.dataset.stemInst;
        const instId = e.target.value;
        bm.layers[id].instrument = instId;
        audio.setBgmLayer(id, { instrument: instId });
        const layerMeta = BGM_LAYERS.find(x => x.id === id);
        const instMeta = BGM_INSTRUMENTS.find(x => x.id === instId);
        if (bgmLive) audio.triggerNextBgmPhrase(bgmEnv.scene);
        showToast(`${layerMeta?.icon || ''} ${layerMeta?.name || id} → ${instMeta?.icon || ''} ${instMeta?.name || instId}`);
        renderInspector();
      };
    });
    root.querySelectorAll('[data-stem-gain]').forEach(inp => {
      inp.oninput = e => {
        const id = inp.dataset.stemGain;
        const val = +e.target.value;
        bm.layers[id].gain = val;
        const out = $('osp-' + id);
        if (out) out.textContent = Math.round(val * 100) + '%';
        audio.setBgmLayer(id, bm.layers[id]);
      };
    });
    root.querySelectorAll('[data-stem-reset]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.dataset.stemReset;
        const defLayer = defBm.layers?.[id] || defaultBgmMix().layers[id];
        bm.layers[id] = { ...defLayer };
        audio.setBgmLayer(id, bm.layers[id]);
        if (bgmLive) audio.triggerNextBgmPhrase(bgmEnv.scene);
        const lm = BGM_LAYERS.find(x => x.id === id);
        showToast(`${lm?.icon || ''} ${lm?.name || id} 레이어 기본값 복원`);
        refreshBgmStatus();
        renderInspector();
      };
    });
    root.querySelectorAll('[data-lpreset]').forEach(btn => {
      btn.onclick = () => {
        const pr = BGM_LAYER_PRESETS[+btn.dataset.lpreset];
        for (const l of BGM_LAYERS) {
          const [on, g] = pr.layers[l.id] || [true, 1.0];
          const prevInst = bm.layers[l.id]?.instrument || l.defaultInst;
          bm.layers[l.id] = { enabled: on, solo: false, gain: g, instrument: prevInst };
        }
        ensureLiveBgm();
        audio.setBgmMix(bm);
        showToast(`악기 레이어 밸런스: ${pr.name}`);
        refreshBgmStatus();
        renderInspector();
      };
    });
    root.querySelectorAll('[data-epreset]').forEach(btn => {
      btn.onclick = () => {
        const pr = BGM_ENSEMBLE_PRESETS[+btn.dataset.epreset];
        for (const l of BGM_LAYERS) {
          const instId = pr.instruments[l.id] || l.defaultInst;
          bm.layers[l.id] = { ...(bm.layers[l.id] || { enabled: true, solo: false, gain: 1.0 }), instrument: instId };
        }
        ensureLiveBgm();
        audio.setBgmMix(bm);
        audio.triggerNextBgmPhrase(bgmEnv.scene);
        showToast(`악기 구성 교체: ${pr.name}`);
        refreshBgmStatus();
        renderInspector();
      };
    });
    $('btn-reset-stems').onclick = () => {
      bm.layers = JSON.parse(JSON.stringify(defBm.layers || defaultBgmMix().layers));
      audio.setBgmMix(bm);
      if (bgmLive) audio.triggerNextBgmPhrase(bgmEnv.scene);
      showToast('7개 악기 레이어(악기·볼륨·ON/M)를 기본값으로 복원했습니다.');
      refreshBgmStatus();
      renderInspector();
    };

    // 5-Band Studio Equalizer Controls + Per-Band Individual Reset
    $('btn-eq-toggle').onclick = () => {
      bm.eq.enabled = !bm.eq.enabled;
      audio.setBgmEq({ enabled: bm.eq.enabled });
      refreshBgmStatus();
      renderInspector();
    };
    $('btn-eq-reset').onclick = () => {
      bm.eq = JSON.parse(JSON.stringify(defBm.eq || defaultBgmMix().eq));
      audio.setBgmEq(bm.eq);
      showToast('이퀄라이저를 저장된 기본값으로 복원했습니다.');
      renderInspector();
    };
    $('btn-eq-flat').onclick = () => {
      bm.eq.enabled = true;
      for (const b of BGM_EQ_BANDS) bm.eq.bands[b.id] = 0;
      audio.setBgmEq(bm.eq);
      renderInspector();
    };
    root.querySelectorAll('[data-eqpreset]').forEach(btn => {
      btn.onclick = () => {
        const pr = BGM_EQ_PRESETS[+btn.dataset.eqpreset];
        bm.eq.enabled = true;
        bm.eq.bands = { ...pr.bands };
        ensureLiveBgm();
        audio.setBgmEq(bm.eq);
        showToast(`BGM 이퀄라이저: ${pr.name}`);
        refreshBgmStatus();
        renderInspector();
      };
    });
    root.querySelectorAll('[data-eq-band]').forEach(inp => {
      inp.oninput = e => {
        const id = inp.dataset.eqBand;
        const db = +e.target.value;
        bm.eq.enabled = true;
        bm.eq.bands[id] = db;
        const out = $('oeq-' + id);
        if (out) out.textContent = `${db > 0 ? '+' : ''}${db.toFixed(1)}dB`;
        audio.setBgmEq(bm.eq);
        drawBgmEqCanvas();
      };
    });
    root.querySelectorAll('[data-eq-reset]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.dataset.eqReset;
        const defDb = Number(defBm.eq?.bands?.[id] ?? 0);
        bm.eq.bands[id] = defDb;
        audio.setBgmEq(bm.eq);
        const bMeta = BGM_EQ_BANDS.find(x => x.id === id);
        showToast(`EQ ${bMeta?.label || id} 밴드 기본값(${defDb > 0 ? '+' : ''}${defDb.toFixed(1)}dB) 복원`);
        renderInspector();
      };
    });

    $('b-coast').oninput = e => { bgmEnv.nearCoast = +e.target.value; $('ob-coast').textContent = Math.round(bgmEnv.nearCoast * 100) + '%'; };
    $('btn-reset-coast').onclick = () => {
      bgmEnv.nearCoast = 0.3;
      renderInspector();
    };
    $('btn-export-bgm-wav').onclick = async () => {
      showToast('현재 곡·악기·공간감·EQ 적용 BGM WAV 렌더링 중...');
      const blob = await audio.renderBgmToWav(bgmEnv.scene, 2, bm);
      if (!blob) { showToast('OfflineAudioContext를 지원하지 않는 브라우저입니다.'); return; }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `palworld-bgm-${bm.track}-${bgmEnv.scene}.wav`;
      a.click();
      URL.revokeObjectURL(a.href);
      showToast(`palworld-bgm-${bm.track}-${bgmEnv.scene}.wav (${Math.round(blob.size / 1024)}KB) 저장 완료`);
    };
  } else if (activeTab === 'master') {
    const m = config.master;
    const defM = effDef.master;
    const dirtyNum = (a, b) => (Math.abs(Number(a) - Number(b)) > 0.005 ? 'dirty' : '');
    root.innerHTML = `
      <div>
        <h3 class="sec-title">⭐ 내 기본값 저장 &amp; 섹션별 개별 초기화</h3>
        <div class="default-status-pill">
          <span>${userHasDef ? '⭐ 사용자 저장 기본값 활성 (개별 ↺ 리셋 기준)' : '🏭 공장 기본값 사용 중 (원하는 세팅을 기본값으로 저장 가능)'}</span>
        </div>
        <div class="chip-group" style="margin-bottom:8px">
          <button id="btn-save-default-master" class="btn small gold" style="flex:1">⭐ 현재 설정을 기본값으로 저장</button>
        </div>
        <div class="chip-group" style="margin-bottom:8px">
          <button id="btn-reset-sec-master" class="btn small">↺ 마스터만</button>
          <button id="btn-reset-sec-cues" class="btn small">↺ 큐만</button>
          <button id="btn-reset-sec-bgm" class="btn small">↺ BGM만</button>
          <button id="btn-reset-sec-synth" class="btn small">↺ 신스만</button>
        </div>
        <div class="chip-group">
          <button id="btn-reset-all-sfx" class="btn small">↺ ${userHasDef ? '내 기본값으로 전체 복원' : '전체 기본값 복원'}</button>
          <button id="btn-reset-factory-sfx" class="btn small danger" title="저장된 사용자 기본값까지 지우고 최초 공장 기본값으로 복원">🏭 공장 기본값 복원</button>
        </div>
      </div>
      <div>
        <h3 class="sec-title">마스터 믹스 버스 (Master Compressor + Reverb)</h3>
        <div class="preset-chips" style="margin-bottom:10px">
          ${MASTER_PRESETS.map((pr, i) => `<button class="preset-chip" data-mpreset="${i}">${pr.name}</button>`).join('')}
        </div>
        <div class="field-grid">
          <div class="field"><label>전체 음량 <span class="field-val-wrap"><output id="om-vol">${Math.round(m.volume * 100)}%</output><button class="mini-reset ${dirtyNum(m.volume, defM.volume)}" data-master-reset="volume" title="전체 음량만 리셋">↺</button></span></label><input id="m-vol" type="range" min="0" max="1" step="0.02" value="${m.volume}"></div>
          <div class="field"><label>효과 강도 <span class="field-val-wrap"><output id="om-pow">${Math.round(m.power * 100)}%</output><button class="mini-reset ${dirtyNum(m.power, defM.power)}" data-master-reset="power" title="효과 강도만 리셋">↺</button></span></label><input id="m-pow" type="range" min="0.3" max="1.5" step="0.02" value="${m.power}"></div>
          <div class="field"><label>피치 랜덤 <span class="field-val-wrap"><output id="om-rnd">${Math.round(m.random * 100)}%</output><button class="mini-reset ${dirtyNum(m.random, defM.random)}" data-master-reset="random" title="피치 랜덤만 리셋">↺</button></span></label><input id="m-rnd" type="range" min="0" max="0.25" step="0.01" value="${m.random}"></div>
          <div class="field"><label>공간 잔향 <span class="field-val-wrap"><output id="om-rev">${Math.round(m.reverb * 100)}%</output><button class="mini-reset ${dirtyNum(m.reverb, defM.reverb)}" data-master-reset="reverb" title="공간 잔향만 리셋">↺</button></span></label><input id="m-rev" type="range" min="0" max="0.60" step="0.02" value="${m.reverb}"></div>
        </div>
      </div>
      <div>
        <h3 class="sec-title">사운드 설정 JSON 내보내기 / 가져오기</h3>
        <textarea id="sfx-json" class="studio-textarea" style="min-height:130px">${esc(JSON.stringify(config, null, 2))}</textarea>
        <div class="chip-group" style="margin-top:8px">
          <button id="btn-copy-sfx" class="btn small">📋 복사</button>
          <button id="btn-dl-sfx" class="btn small">⬇ JSON 저장</button>
          <button id="btn-import-sfx" class="btn small primary">⬆ JSON 적용</button>
        </div>
      </div>
    `;
    $('btn-save-default-master').onclick = saveCurrentAsDefault;
    $('btn-reset-sec-master').onclick = () => {
      config.master = { ...defM };
      syncAudioMaster();
      renderInspector();
      showToast('마스터 버스 설정만 기본값으로 복원했습니다.');
    };
    $('btn-reset-sec-cues').onclick = () => {
      config.cues = JSON.parse(JSON.stringify(effDef.cues || {}));
      syncAudioMaster();
      renderCueGrid();
      renderInspector();
      showToast('개별 큐 오버라이드만 기본값으로 복원했습니다.');
    };
    $('btn-reset-sec-bgm').onclick = () => {
      config.bgmMix = JSON.parse(JSON.stringify(effDef.bgmMix || defaultBgmMix()));
      syncAudioMaster();
      renderInspector();
      showToast('BGM 곡·악기·공간감·EQ 설정만 기본값으로 복원했습니다.');
    };
    $('btn-reset-sec-synth').onclick = () => {
      config.customSynth = JSON.parse(JSON.stringify(effDef.customSynth));
      renderInspector();
      showToast('커스텀 신스 설정만 기본값으로 복원했습니다.');
    };
    $('m-vol').oninput = e => { m.volume = +e.target.value; $('om-vol').textContent = Math.round(m.volume * 100) + '%'; syncAudioMaster(); };
    $('m-pow').oninput = e => { m.power = +e.target.value; $('om-pow').textContent = Math.round(m.power * 100) + '%'; syncAudioMaster(); };
    $('m-rnd').oninput = e => { m.random = +e.target.value; $('om-rnd').textContent = Math.round(m.random * 100) + '%'; syncAudioMaster(); };
    $('m-rev').oninput = e => { m.reverb = +e.target.value; $('om-rev').textContent = Math.round(m.reverb * 100) + '%'; syncAudioMaster(); };
    root.querySelectorAll('[data-master-reset]').forEach(btn => {
      btn.onclick = () => {
        const k = btn.dataset.masterReset;
        m[k] = defM[k];
        syncAudioMaster();
        renderInspector();
        showToast(`마스터 ${k} 항목 기본값 복원`);
      };
    });
    root.querySelectorAll('[data-mpreset]').forEach(btn => {
      btn.onclick = () => {
        config.master = { ...MASTER_PRESETS[+btn.dataset.mpreset].master };
        syncAudioMaster();
        renderInspector();
        triggerCue(selectedCue);
      };
    });
    $('btn-copy-sfx').onclick = async () => {
      try { await navigator.clipboard.writeText($('sfx-json').value); showToast('사운드 설정 JSON 복사 완료'); }
      catch { showToast('클립보드 복사가 차단되었습니다.'); }
    };
    $('btn-dl-sfx').onclick = () => {
      const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'palworld-sfx-config.json';
      a.click();
      URL.revokeObjectURL(a.href);
    };
    $('btn-import-sfx').onclick = () => {
      try {
        const parsed = JSON.parse($('sfx-json').value);
        if (!parsed || typeof parsed !== 'object') throw new Error('유효한 JSON 객체가 아닙니다.');
        config = { ...defaultSfxOverrides(), ...parsed };
        syncAudioMaster();
        renderCueGrid();
        renderInspector();
        showToast('사운드 설정 JSON을 적용했습니다.');
      } catch (err) {
        showToast('JSON 오류: ' + err.message);
      }
    };
    $('btn-reset-all-sfx').onclick = () => {
      clearSfxOverrides();
      config = getDefaults();
      syncAudioMaster();
      renderCueGrid();
      renderInspector();
      showToast(userHasDef ? '내 저장 기본값으로 전체 복원했습니다.' : '모든 사운드 설정을 기본값으로 복원했습니다.');
    };
    $('btn-reset-factory-sfx').onclick = () => {
      clearUserSfxDefaults();
      clearSfxOverrides();
      config = defaultSfxOverrides();
      syncAudioMaster();
      syncDefaultButtonUi();
      renderCueGrid();
      renderInspector();
      showToast('🏭 저장된 사용자 기본값을 초기화하고 공장 기본값으로 복원했습니다.');
    };
  }
}

// === 2D Spatial Panning & Distance Pad ===
const pad = $('spatial-pad');
let padDragging = false;
function updateSpatialFromPointer(e, fire = false) {
  const r = pad.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const maxR = Math.min(r.width, r.height) * 0.44;
  let dx = e.clientX - cx, dy = e.clientY - cy;
  const d = Math.hypot(dx, dy);
  if (d > maxR) { dx = dx / d * maxR; dy = dy / d * maxR; }
  const normDist = clamp(Math.hypot(dx, dy) / maxR, 0, 1);
  spatialPan = clamp(dx / maxR, -0.95, 0.95);
  spatialDist = Math.round(normDist * 40);
  spatialIntensity = clamp(1 - normDist ** 1.35, 0.14, 1);
  $('spatial-orb').style.left = `${50 + (dx / r.width) * 100}%`;
  $('spatial-orb').style.top = `${50 + (dy / r.height) * 100}%`;
  $('spatial-meta').textContent = `Pan ${spatialPan >= 0 ? '+' : ''}${spatialPan.toFixed(2)} · 거리 ${spatialDist}m · 강도 ${Math.round(spatialIntensity * 100)}%`;
  if (fire) triggerCue(selectedCue);
}
pad.addEventListener('pointerdown', e => { padDragging = true; pad.setPointerCapture(e.pointerId); updateSpatialFromPointer(e, true); });
pad.addEventListener('pointermove', e => { if (padDragging) updateSpatialFromPointer(e, false); });
pad.addEventListener('pointerup', e => { if (padDragging) { padDragging = false; updateSpatialFromPointer(e, true); } });
pad.addEventListener('pointercancel', () => { padDragging = false; });

// === Real-Time 60 FPS Oscilloscope + FFT Visualizer ===
const scopeCanvas = $('scope-canvas');
const sctx = scopeCanvas.getContext('2d');
let timeData = null, freqData = null, lastLoopMs = 0;

function drawVisualizer(ms) {
  requestAnimationFrame(drawVisualizer);
  const dt = lastLoopMs ? Math.min(0.05, (ms - lastLoopMs) / 1000) : 1 / 60;
  lastLoopMs = ms;
  if (bgmLive) {
    audio.update(dt, bgmEnv);
    const np = $('bgm-now-playing');
    if (np) {
      const txt = audio.getStats().bgmNowPlaying;
      if (txt && np.textContent !== txt) np.textContent = txt;
    }
  }

  const w = scopeCanvas.width, h = scopeCanvas.height;
  sctx.clearRect(0, 0, w, h);

  // Subtle studio grid
  sctx.strokeStyle = 'rgba(130, 224, 245, 0.08)';
  sctx.lineWidth = 1;
  for (let x = 0; x < w; x += 48) { sctx.beginPath(); sctx.moveTo(x, 0); sctx.lineTo(x, h); sctx.stroke(); }
  for (let y = 0; y < h; y += 36) { sctx.beginPath(); sctx.moveTo(0, y); sctx.lineTo(w, y); sctx.stroke(); }

  // Radial feedback ripples
  for (let i = ripples.length - 1; i >= 0; i--) {
    const rp = ripples[i];
    rp.age += dt;
    if (rp.age >= rp.life) { ripples.splice(i, 1); continue; }
    const p = rp.age / rp.life;
    sctx.save();
    sctx.globalAlpha = (1 - p) * 0.48;
    sctx.strokeStyle = rp.color;
    sctx.lineWidth = 2.5 * (1 - p);
    sctx.beginPath();
    sctx.arc(w / 2, h / 2, 16 + p * 115, 0, Math.PI * 2);
    sctx.stroke();
    sctx.restore();
  }

  const analyser = audio.getAnalyser();
  if (analyser) {
    if (!timeData || timeData.length !== analyser.fftSize) {
      timeData = new Uint8Array(analyser.fftSize);
      freqData = new Uint8Array(analyser.frequencyBinCount);
    }
    analyser.getByteTimeDomainData(timeData);
    analyser.getByteFrequencyData(freqData);

    // FFT Spectrum Bars
    if (scopeMode === 'both' || scopeMode === 'fft') {
      const bars = 64, step = Math.max(1, Math.floor(freqData.length / bars));
      const bw = w / bars;
      for (let i = 0; i < bars; i++) {
        const val = freqData[i * step] / 255;
        const bh = val * (h * 0.72);
        const grad = sctx.createLinearGradient(0, h, 0, h - bh);
        grad.addColorStop(0, 'rgba(72, 206, 238, 0.28)');
        grad.addColorStop(0.65, 'rgba(126, 238, 255, 0.58)');
        grad.addColorStop(1, 'rgba(255, 217, 120, 0.90)');
        sctx.fillStyle = grad;
        sctx.fillRect(i * bw + 1, h - bh, Math.max(2, bw - 3), bh);
      }
    }

    // Oscilloscope Waveform
    if (scopeMode === 'both' || scopeMode === 'wave') {
      sctx.strokeStyle = '#92f3ff';
      sctx.lineWidth = 2.2;
      sctx.shadowColor = '#6ae8ff';
      sctx.shadowBlur = 8;
      sctx.beginPath();
      for (let i = 0; i < timeData.length; i++) {
        const x = (i / (timeData.length - 1)) * w;
        const y = ((timeData[i] - 128) / 128) * (h * 0.42) + h / 2;
        if (i === 0) sctx.moveTo(x, y);
        else sctx.lineTo(x, y);
      }
      sctx.stroke();
      sctx.shadowBlur = 0;
    }
  } else {
    // Idle calm baseline sine pulse prior to audio unlock
    sctx.strokeStyle = 'rgba(126, 238, 255, 0.45)';
    sctx.lineWidth = 1.8;
    sctx.beginPath();
    for (let x = 0; x <= w; x += 6) {
      const y = h / 2 + Math.sin(x * 0.025 + ms * 0.003) * 8;
      if (x === 0) sctx.moveTo(x, y);
      else sctx.lineTo(x, y);
    }
    sctx.stroke();
  }
}

// === Global Controls ===
$('cue-search').oninput = e => { searchText = e.target.value; renderCueGrid(); };
document.querySelectorAll('[data-cat]').forEach(btn => {
  btn.onclick = () => {
    activeCat = btn.dataset.cat;
    document.querySelectorAll('[data-cat]').forEach(b => b.classList.toggle('active', b === btn));
    renderCueGrid();
  };
});
document.querySelectorAll('[data-stab]').forEach(btn => {
  btn.onclick = () => {
    activeTab = btn.dataset.stab;
    document.querySelectorAll('[data-stab]').forEach(b => {
      b.classList.toggle('active', b === btn);
      b.setAttribute('aria-selected', String(b === btn));
    });
    renderInspector();
  };
});
document.querySelectorAll('[data-seq]').forEach(btn => {
  btn.onclick = () => playSequence(btn.dataset.seq);
});
$('btn-play-custom-seq').onclick = () => playSequence('custom');
$('btn-replay-cue').onclick = () => triggerCue(selectedCue);
$('btn-mute').onclick = e => {
  muted = !muted;
  syncAudioMaster();
  e.currentTarget.textContent = muted ? '🔇 음소거 ON' : '🔊 음소거 OFF';
  e.currentTarget.setAttribute('aria-pressed', String(muted));
};
$('btn-scope-mode').onclick = e => {
  scopeMode = scopeMode === 'both' ? 'wave' : scopeMode === 'wave' ? 'fft' : 'both';
  e.currentTarget.textContent = scopeMode === 'both' ? '파형+스펙트럼' : scopeMode === 'wave' ? '파형만' : '스펙트럼만';
};
$('btn-save-default-sfx').onclick = saveCurrentAsDefault;
$('btn-save-sfx').onclick = () => {
  saveSfxOverrides(config);
  syncAudioMaster();
  showToast('사운드 믹스 및 개별 큐 설정을 게임에 적용했습니다! (저장됨)');
  triggerCue('craft');
};
$('btn-export-wav').onclick = async () => {
  const blob = await audio.renderCueToWav(selectedCue, {
    x: spatialPan,
    surface: stepSurface,
    speciesId: chirpSpecies,
    stage: wobbleStage,
    cueOverride: config.cues[selectedCue],
  });
  if (!blob) { showToast('이 브라우저는 OfflineAudioContext WAV 출력을 지원하지 않습니다.'); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `palworld-sfx-${selectedCue}.wav`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast(`palworld-sfx-${selectedCue}.wav (${Math.round(blob.size / 1024)}KB) 내보내기 완료`);
};

window.addEventListener('keydown', e => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (e.code === 'Space') { e.preventDefault(); triggerCue(selectedCue); }
  if (/^Digit[1-9]$/.test(e.code)) {
    const idx = Number(e.code.slice(-1)) - 1;
    const cards = [...document.querySelectorAll('.cue-btn')];
    if (cards[idx]) triggerCue(cards[idx].dataset.cue);
  }
});

// Init
syncDefaultButtonUi();
renderCueGrid();
renderSequenceBar();
renderInspector();
requestAnimationFrame(drawVisualizer);

window.soundEditor = {
  triggerCue,
  playSequence,
  saveCurrentAsDefault,
  setTab: tab => document.querySelector(`[data-stab="${tab}"]`)?.click(),
  exportWavCheck: async (cue = selectedCue) => {
    const b = await audio.renderCueToWav(cue);
    return { ok: Boolean(b && b.size > 44), size: b?.size || 0, type: b?.type || '' };
  },
  auditCueAudio: async (cue = selectedCue, opts = {}) => {
    const r = await audio.analyzeCueOffline(cue, opts);
    if (!r) return { ok: false, cue };
    return { ok: r.ok, cue: r.cue, rmsDb: r.rmsDb, peak: r.peak, clipped: r.clipped, stereoDiff: r.stereoDiff, duration: r.duration, wavSize: r.wavSize };
  },
  auditAllCues: async () => {
    const out = [];
    for (const c of SFX_CATALOG) {
      const r = await audio.analyzeCueOffline(c.id, { speciesId: 'dragon', stage: 2, surface: 'grass' });
      out.push(r ? { ok: r.ok, cue: r.cue, rmsDb: r.rmsDb, peak: r.peak, clipped: r.clipped, stereoDiff: r.stereoDiff, wavSize: r.wavSize } : { ok: false, cue: c.id });
    }
    return out;
  },
  auditAllBgmScenes: async () => {
    const out = [];
    for (const sc of BGM_SCENES) {
      const r = await audio.analyzeBgmOffline(sc.id, 2, defaultBgmMix());
      out.push(r ? { ok: r.ok, track: r.track, scene: r.scene, label: r.label, rmsDb: r.rmsDb, peak: r.peak, clipped: r.clipped, stereoDiff: r.stereoDiff, duration: r.duration, wavSize: r.wavSize } : { ok: false, scene: sc.id });
    }
    return out;
  },
  auditBgmMixEffects: async () => {
    // 1. All 7 stems muted must yield silence (<= -90 dBFS)
    const mutedMix = defaultBgmMix();
    for (const l of BGM_LAYERS) mutedMix.layers[l.id].enabled = false;
    const mutedRes = await audio.analyzeBgmOffline('day', 1, mutedMix);

    // 2. Piano solo only must render clean non-silent felt piano without clipping
    const soloMix = defaultBgmMix();
    soloMix.layers.piano.solo = true;
    const soloRes = await audio.analyzeBgmOffline('day', 1, soloMix);

    // 3. +8dB EQ boost vs -9dB EQ cut must measurably shift rendered RMS
    const boostMix = defaultBgmMix();
    boostMix.eq = { enabled: true, bands: { sub: 8, lowMid: 8, mid: 8, presence: 8, air: 8 } };
    const cutMix = defaultBgmMix();
    cutMix.eq = { enabled: true, bands: { sub: -9, lowMid: -9, mid: -9, presence: -9, air: -9 } };
    const boostRes = await audio.analyzeBgmOffline('sunset', 1, boostMix);
    const cutRes = await audio.analyzeBgmOffline('sunset', 1, cutMix);
    const eqDeltaDb = Number((boostRes.rmsDb - cutRes.rmsDb).toFixed(2));

    // 4. Adjustable Spatial Hall Reverb tail verification (85% cathedral hall vs 0% dry)
    const hallMix = defaultBgmMix();
    hallMix.space = { reverb: 0.85, preDelayMs: 48, width: 1.35, warmth: 0.65 };
    const dryMix = defaultBgmMix();
    dryMix.space = { reverb: 0.0, preDelayMs: 0, width: 1.0, warmth: 0.65 };
    const hallRes = await audio.analyzeBgmOffline('day', 1, hallMix);
    const dryRes = await audio.analyzeBgmOffline('day', 1, dryMix);
    const reverbTailDeltaDb = Number((hallRes.tailRmsDb - dryRes.tailRmsDb).toFixed(2));

    // 5. All 3 preserved BGM tracks render cleanly with zero clipping
    const trackAudits = [];
    for (const tr of BGM_TRACKS) {
      const m = defaultBgmMix();
      m.track = tr.id;
      const r = await audio.analyzeBgmOffline('day', 1, m);
      trackAudits.push({ track: tr.id, ok: Boolean(r?.ok && !r?.clipped), rmsDb: r?.rmsDb, peak: r?.peak, label: r?.label });
    }

    // 6. Instrument voice swap verification (all stems swapped to alternate acoustic voices)
    const swapMix = defaultBgmMix();
    swapMix.layers.piano.instrument = 'ocarina';
    swapMix.layers.strings.instrument = 'choir';
    swapMix.layers.flute.instrument = 'frenchHorn';
    swapMix.layers.harp.instrument = 'acousticGuitar';
    swapMix.layers.glass.instrument = 'celesta';
    swapMix.layers.violin.instrument = 'marimba';
    swapMix.layers.perc.instrument = 'timpani';
    const swapDay = await audio.analyzeBgmOffline('day', 1, swapMix);
    const swapBoss = await audio.analyzeBgmOffline('boss', 1, swapMix);

    return {
      ok: Boolean(
        mutedRes && mutedRes.rmsDb <= -90 &&
        soloRes && soloRes.ok && !soloRes.clipped &&
        boostRes && cutRes && !boostRes.clipped && eqDeltaDb > 5.0 &&
        hallRes && dryRes && !hallRes.clipped && reverbTailDeltaDb > 6.0 && hallRes.stereoDiff > dryRes.stereoDiff &&
        trackAudits.every(t => t.ok) &&
        swapDay && swapDay.ok && !swapDay.clipped &&
        swapBoss && swapBoss.ok && !swapBoss.clipped
      ),
      mutedRmsDb: mutedRes?.rmsDb,
      soloPiano: { rmsDb: soloRes?.rmsDb, peak: soloRes?.peak, clipped: soloRes?.clipped },
      eqBoostRmsDb: boostRes?.rmsDb,
      eqCutRmsDb: cutRes?.rmsDb,
      eqDeltaDb,
      reverbHallTailDb: hallRes?.tailRmsDb,
      reverbDryTailDb: dryRes?.tailRmsDb,
      reverbTailDeltaDb,
      hallStereoDiff: hallRes?.stereoDiff,
      dryStereoDiff: dryRes?.stereoDiff,
      trackAudits,
      swappedEnsemble: {
        day: { ok: swapDay?.ok, rmsDb: swapDay?.rmsDb, peak: swapDay?.peak, clipped: swapDay?.clipped },
        boss: { ok: swapBoss?.ok, rmsDb: swapBoss?.rmsDb, peak: swapBoss?.peak, clipped: swapBoss?.clipped },
      },
    };
  },
  getStats: () => ({
    selectedCue,
    cueCount: SFX_CATALOG.length,
    bgmTrackCount: BGM_TRACKS.length,
    bgmInstrumentCount: BGM_INSTRUMENTS.length,
    hasUserDefaults: hasUserSfxDefaults(),
    customizedCues: Object.keys(config.cues).length,
    audioStats: audio.getStats(),
  }),
};
