import { createPalAudio, SFX_CATALOG, BGM_SCENES } from './audio.js';
import { PAL_CATALOG } from './pal-catalog.js';
import {
  defaultSfxOverrides,
  loadSfxOverrides,
  saveSfxOverrides,
  clearSfxOverrides,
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
  { name: '웅장한 유적 리버브', master: { volume: 0.78, power: 1.0, random: 0.08, reverb: 0.48, bgm: true } },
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

let config = loadSfxOverrides();
const audio = createPalAudio({
  sound: true,
  bgm: false,
  sfxVolume: config.master.volume,
  power: config.master.power,
  random: config.master.random,
  reverb: config.master.reverb,
  ignoreStoredOverrides: true,
});
audio.configure({ cues: config.cues });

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
  });
}

function renderInspector() {
  const root = $('sound-inspector');
  if (activeTab === 'cue') {
    const meta = cueMeta(selectedCue);
    const cv = getCueConfig(selectedCue);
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
        <h3 class="sec-title">개별 큐 사운드 튜닝 (게임 실시간 연동)</h3>
        <div class="field-grid">
          <div class="field"><label>게인 (Gain) <output id="oc-gain">${Math.round(cv.gain * 100)}%</output></label><input id="c-gain" type="range" min="0.2" max="2.0" step="0.05" value="${cv.gain}"></div>
          <div class="field"><label>피치 배율 <output id="oc-pitch">${cv.pitch.toFixed(2)}×</output></label><input id="c-pitch" type="range" min="0.5" max="2.0" step="0.02" value="${cv.pitch}"></div>
          <div class="field"><label>길이·감쇠 <output id="oc-decay">${cv.decay.toFixed(2)}×</output></label><input id="c-decay" type="range" min="0.4" max="2.2" step="0.05" value="${cv.decay}"></div>
          <div class="field"><label>리버브 센드 <output id="oc-rev">${Math.round(cv.reverbSend * 100)}%</output></label><input id="c-rev" type="range" min="0" max="1.5" step="0.05" value="${cv.reverbSend}"></div>
          <div class="field"><label>하이패스 (HP) <output id="oc-hp">${cv.hp}Hz</output></label><input id="c-hp" type="range" min="20" max="4000" step="20" value="${cv.hp}"></div>
          <div class="field"><label>로우패스 (LP) <output id="oc-lp">${cv.lp}Hz</output></label><input id="c-lp" type="range" min="800" max="18000" step="100" value="${cv.lp}"></div>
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
    $('btn-audition-cue').onclick = () => triggerCue(selectedCue);
    $('btn-reset-cue').onclick = () => {
      delete config.cues[selectedCue];
      audio.setCueOverride(selectedCue, null);
      renderCueGrid();
      renderInspector();
      showToast(`"${meta.name}" 기본값으로 복원`);
    };
    $('ex-surface')?.addEventListener('change', e => { stepSurface = e.target.value; triggerCue('step'); });
    $('ex-species')?.addEventListener('change', e => { chirpSpecies = e.target.value; triggerCue('palChirp'); });
    $('ex-stage')?.addEventListener('change', e => { wobbleStage = +e.target.value; triggerCue('captureWobble'); });
  } else if (activeTab === 'synth') {
    const sp = config.customSynth;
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
    const t2Cut = Number(sp.tone2.cutoff ?? 2200);
    const nBank = sp.noise.bank || 'pink';
    root.innerHTML = `
      <div>
        <h3 class="sec-title">v3.0 어쿠스틱 · 폴리 4레이어 신스</h3>
        <div class="preset-chips" style="margin-bottom:10px">
          ${SYNTH_TEMPLATES.map((t, i) => `<button class="preset-chip" data-tpl="${i}">${t.name}</button>`).join('')}
        </div>
        <button id="btn-play-synth" class="btn primary small" style="width:100%;margin-bottom:10px">▶ 어쿠스틱 커스텀 신스 즉시 재생</button>
      </div>
      <div>
        <label class="toggle-row"><span>1. 웜 서브 · 바디 레이어 (LPF)</span><input id="s-t1-on" type="checkbox" ${sp.tone1.enabled ? 'checked' : ''}></label>
        <div class="field-grid" style="margin-top:7px">
          <div class="field"><label>음색</label><select id="s-t1-type" class="studio-select">${waves.map(w => `<option value="${w.id}" ${sp.tone1.type === w.id ? 'selected' : ''}>${w.label}</option>`).join('')}</select></div>
          <div class="field"><label>LPF 컷오프 <output id="os-t1-cut">${t1Cut}Hz</output></label><input id="s-t1-cut" type="range" min="240" max="6000" step="40" value="${t1Cut}"></div>
          <div class="field"><label>시작 Hz <output id="os-t1-f1">${sp.tone1.f1}</output></label><input id="s-t1-f1" type="range" min="36" max="2000" step="10" value="${sp.tone1.f1}"></div>
          <div class="field"><label>종료 Hz <output id="os-t1-f2">${sp.tone1.f2}</output></label><input id="s-t1-f2" type="range" min="28" max="2000" step="10" value="${sp.tone1.f2}"></div>
        </div>
      </div>
      <div>
        <label class="toggle-row"><span>2. 스테레오 하모닉 패드 (LPF)</span><input id="s-t2-on" type="checkbox" ${sp.tone2.enabled ? 'checked' : ''}></label>
        <div class="field-grid" style="margin-top:7px">
          <div class="field"><label>음색</label><select id="s-t2-type" class="studio-select">${waves.map(w => `<option value="${w.id}" ${sp.tone2.type === w.id ? 'selected' : ''}>${w.label}</option>`).join('')}</select></div>
          <div class="field"><label>LPF 컷오프 <output id="os-t2-cut">${t2Cut}Hz</output></label><input id="s-t2-cut" type="range" min="320" max="7000" step="50" value="${t2Cut}"></div>
          <div class="field"><label>시작 Hz <output id="os-t2-f1">${sp.tone2.f1}</output></label><input id="s-t2-f1" type="range" min="60" max="2400" step="10" value="${sp.tone2.f1}"></div>
          <div class="field"><label>종료 Hz <output id="os-t2-f2">${sp.tone2.f2}</output></label><input id="s-t2-f2" type="range" min="60" max="2400" step="10" value="${sp.tone2.f2}"></div>
        </div>
      </div>
      <div>
        <label class="toggle-row"><span>3. 유기적 폴리 스윕 레이어</span><input id="s-n-on" type="checkbox" ${sp.noise.enabled ? 'checked' : ''}></label>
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
        <label class="toggle-row"><span>4. Karplus-Strong 어쿠스틱 하프</span><input id="s-c-on" type="checkbox" ${sp.chime.enabled ? 'checked' : ''}></label>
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
    root.querySelectorAll('[data-tpl]').forEach(b => {
      b.onclick = () => {
        config.customSynth = JSON.parse(JSON.stringify(SYNTH_TEMPLATES[+b.dataset.tpl]));
        renderInspector();
        playSynth();
      };
    });
    $('s-t1-on').onchange = e => { sp.tone1.enabled = e.target.checked; };
    $('s-t1-type').onchange = e => { sp.tone1.type = e.target.value; playSynth(); };
    $('s-t1-cut').oninput = e => { sp.tone1.cutoff = +e.target.value; $('os-t1-cut').textContent = sp.tone1.cutoff + 'Hz'; };
    $('s-t1-f1').oninput = e => { sp.tone1.f1 = +e.target.value; $('os-t1-f1').textContent = String(sp.tone1.f1); };
    $('s-t1-f2').oninput = e => { sp.tone1.f2 = +e.target.value; $('os-t1-f2').textContent = String(sp.tone1.f2); };
    $('s-t2-on').onchange = e => { sp.tone2.enabled = e.target.checked; };
    $('s-t2-type').onchange = e => { sp.tone2.type = e.target.value; playSynth(); };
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
    const activeSc = BGM_SCENES.find(s => s.id === bgmEnv.scene) || BGM_SCENES[0];
    const nowPlaying = audio.getStats().bgmNowPlaying || activeSc.name;
    root.innerHTML = `
      <div>
        <h3 class="sec-title">최신 젤다(BotW/TotK)풍 적응형 피아노 · 오케스트라 BGM</h3>
        <p style="font-size:12px;color:var(--muted);margin:0 0 10px">인상파 펠트 피아노·목관 플루트·하프·유리 공명·24dB 쳄버 현악·보스 격정 피아노를 시간대·구역·전투에 맞춰 실시간 생성합니다.</p>
        <div class="chip-group" style="margin-bottom:10px">
          <button id="btn-toggle-bgm" class="btn ${bgmLive ? 'primary' : 'cyan'} small" style="flex:1">${bgmLive ? '⏹ BGM·환경음 정지' : '▶ BGM·환경음 실시간 재생'}</button>
          <button id="btn-next-bgm-phrase" class="btn small">🎹 다음 악구 즉시 연주</button>
        </div>
        <div style="padding:8px 10px;border-radius:8px;background:#0a1824;border:1px solid #7eeeff33;margin-bottom:10px;font-size:12px">
          <div style="color:var(--muted);font-size:11px">현재 연주 악구</div>
          <strong id="bgm-now-playing" style="color:var(--gold)">${esc(nowPlaying)}</strong>
        </div>
        <div style="display:grid;gap:7px">
          ${BGM_SCENES.map(sc => `
            <button class="cue-btn ${bgmEnv.scene === sc.id ? 'selected' : ''}" data-bgm-scene="${sc.id}" style="text-align:left">
              <div class="cue-top">
                <strong>${sc.icon} ${esc(sc.name)}</strong>
                <span class="cue-dot" style="background:${sc.color};box-shadow:0 0 8px ${sc.color}"></span>
              </div>
              <span>${esc(sc.subtitle)}</span>
            </button>
          `).join('')}
        </div>
        <div class="field" style="margin-top:12px">
          <label>해안 파도·초원 바람결 <output id="ob-coast">${Math.round(bgmEnv.nearCoast * 100)}%</output></label>
          <input id="b-coast" type="range" min="0" max="1" step="0.05" value="${bgmEnv.nearCoast}">
        </div>
        <button id="btn-export-bgm-wav" class="btn small cyan" style="width:100%;margin-top:10px">⬇ 현재 장면 젤다풍 BGM WAV 저장 (44.1kHz)</button>
      </div>
    `;
    const refreshBgmStatus = () => {
      const st = audio.getStats();
      const el = $('bgm-now-playing');
      if (el) el.textContent = st.bgmNowPlaying || activeSc.name;
      $('stage-cue-title').textContent = `🎼 ${st.bgmNowPlaying || activeSc.name}`;
      $('stage-audio-status').textContent = `젤다풍 적응형 오케스트라 · 장면: ${bgmEnv.scene} · 보이스 ${st.activeVoices}`;
    };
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
    $('b-coast').oninput = e => { bgmEnv.nearCoast = +e.target.value; $('ob-coast').textContent = Math.round(bgmEnv.nearCoast * 100) + '%'; };
    $('btn-export-bgm-wav').onclick = async () => {
      showToast('젤다풍 BGM WAV 렌더링 중...');
      const blob = await audio.renderBgmToWav(bgmEnv.scene, 2);
      if (!blob) { showToast('OfflineAudioContext를 지원하지 않는 브라우저입니다.'); return; }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `palworld-zelda-bgm-${bgmEnv.scene}.wav`;
      a.click();
      URL.revokeObjectURL(a.href);
      showToast(`palworld-zelda-bgm-${bgmEnv.scene}.wav (${Math.round(blob.size / 1024)}KB) 저장 완료`);
    };
  } else if (activeTab === 'master') {
    const m = config.master;
    root.innerHTML = `
      <div>
        <h3 class="sec-title">마스터 믹스 버스 (Master Compressor + Reverb)</h3>
        <div class="preset-chips" style="margin-bottom:10px">
          ${MASTER_PRESETS.map((pr, i) => `<button class="preset-chip" data-mpreset="${i}">${pr.name}</button>`).join('')}
        </div>
        <div class="field-grid">
          <div class="field"><label>전체 음량 <output id="om-vol">${Math.round(m.volume * 100)}%</output></label><input id="m-vol" type="range" min="0" max="1" step="0.02" value="${m.volume}"></div>
          <div class="field"><label>효과 강도 <output id="om-pow">${Math.round(m.power * 100)}%</output></label><input id="m-pow" type="range" min="0.3" max="1.5" step="0.02" value="${m.power}"></div>
          <div class="field"><label>피치 랜덤 <output id="om-rnd">${Math.round(m.random * 100)}%</output></label><input id="m-rnd" type="range" min="0" max="0.25" step="0.01" value="${m.random}"></div>
          <div class="field"><label>공간 잔향 <output id="om-rev">${Math.round(m.reverb * 100)}%</output></label><input id="m-rev" type="range" min="0" max="0.60" step="0.02" value="${m.reverb}"></div>
        </div>
      </div>
      <div>
        <h3 class="sec-title">사운드 설정 JSON 내보내기 / 가져오기</h3>
        <textarea id="sfx-json" class="studio-textarea" style="min-height:130px">${esc(JSON.stringify(config, null, 2))}</textarea>
        <div class="chip-group" style="margin-top:8px">
          <button id="btn-copy-sfx" class="btn small">📋 복사</button>
          <button id="btn-dl-sfx" class="btn small">⬇ JSON 저장</button>
          <button id="btn-import-sfx" class="btn small primary">⬆ JSON 적용</button>
          <button id="btn-reset-all-sfx" class="btn small danger">↺ 전체 초기화</button>
        </div>
      </div>
    `;
    $('m-vol').oninput = e => { m.volume = +e.target.value; $('om-vol').textContent = Math.round(m.volume * 100) + '%'; syncAudioMaster(); };
    $('m-pow').oninput = e => { m.power = +e.target.value; $('om-pow').textContent = Math.round(m.power * 100) + '%'; syncAudioMaster(); };
    $('m-rnd').oninput = e => { m.random = +e.target.value; $('om-rnd').textContent = Math.round(m.random * 100) + '%'; syncAudioMaster(); };
    $('m-rev').oninput = e => { m.reverb = +e.target.value; $('om-rev').textContent = Math.round(m.reverb * 100) + '%'; syncAudioMaster(); };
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
      config = defaultSfxOverrides();
      syncAudioMaster();
      renderCueGrid();
      renderInspector();
      showToast('모든 사운드 설정을 기본값으로 초기화했습니다.');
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
renderCueGrid();
renderSequenceBar();
renderInspector();
requestAnimationFrame(drawVisualizer);

window.soundEditor = {
  triggerCue,
  playSequence,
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
      const r = await audio.analyzeBgmOffline(sc.id, 2);
      out.push(r ? { ok: r.ok, scene: r.scene, label: r.label, rmsDb: r.rmsDb, peak: r.peak, clipped: r.clipped, stereoDiff: r.stereoDiff, duration: r.duration, wavSize: r.wavSize } : { ok: false, scene: sc.id });
    }
    return out;
  },
  getStats: () => ({
    selectedCue,
    cueCount: SFX_CATALOG.length,
    customizedCues: Object.keys(config.cues).length,
    audioStats: audio.getStats(),
  }),
};
