/**
 * Palworld Windrise — 3D Spatial Procedural Audio & Sound Studio Engine
 * Integrates & extends Google Drive `palworld-sfx-polish-20261207.zip` (PalSFX 18 cues)
 * to 34 cues with camera-relative stereo panning, distance rolloff, voice budgeting,
 * cooldowns, convolution reverb, real-time AnalyserNode, per-cue studio overrides,
 * custom multi-layer synth playback, offline WAV export, ambience, and adaptive BGM.
 *
 * Original procedural Web Audio synthesis only; contains zero copyrighted recordings.
 */
import { loadSfxOverrides } from './studio-store.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);

export const SFX_CATALOG = Object.freeze([
  // 이동 · 액션
  { id: 'step', cat: 'move', icon: '👣', name: '발걸음', desc: '잔디·흙길·모래 표면별 가벼운 발소리', color: '#8be0b8', fx: 'dust', dur: 0.28 },
  { id: 'jump', cat: 'move', icon: '↥', name: '점프', desc: '발도약과 상승 바람결', color: '#9ee8f5', fx: 'air', dur: 0.30 },
  { id: 'land', cat: 'move', icon: '⬇', name: '착지', desc: '낮은 충격음과 흙먼지', color: '#cbb48a', fx: 'dust', dur: 0.34 },
  { id: 'dodge', cat: 'move', icon: '💨', name: '회피 구르기', desc: '빠른 회피 슬립스트림과 바람 가르기', color: '#c4f4ff', fx: 'air', dur: 0.34 },
  // 전투 · 타격
  { id: 'bowDraw', cat: 'combat', icon: '🏹', name: '활 시위 당기기', desc: '활대가 휘며 팽팽해지는 장력음', color: '#e6c88e', fx: 'hit', dur: 0.35 },
  { id: 'bowFull', cat: 'combat', icon: '✦', name: '활 풀차지 완료', desc: '100% 완충 시 울리는 맑은 공명 차임', color: '#ffe580', fx: 'hit', dur: 0.32 },
  { id: 'arrow', cat: 'combat', icon: '➶', name: '화살 발사', desc: '시위 탄성과 날카로운 공기 절단', color: '#ffd996', fx: 'air', dur: 0.32 },
  { id: 'melee', cat: 'combat', icon: '⚔', name: '근접 스윙', desc: '도구·무기 휘두르기 바람음', color: '#ffddb0', fx: 'hit', dur: 0.28 },
  { id: 'hit', cat: 'combat', icon: '💥', name: '일반 타격', desc: '묵직한 명중 타격감', color: '#ffcb85', fx: 'hit', dur: 0.30 },
  { id: 'crit', cat: 'combat', icon: '★', name: '약점 크리티컬', desc: '상성 우세 명중 + 반짝이는 하모닉 차임', color: '#ffd368', fx: 'hit', dur: 0.45 },
  { id: 'resist', cat: 'combat', icon: '🛡', name: '상성 저항', desc: '둔탁하게 막히는 반감 타격음', color: '#98bdd4', fx: 'stone', dur: 0.24 },
  { id: 'hurt', cat: 'combat', icon: '💔', name: '피격 경고', desc: '플레이어 피격 저음 충격', color: '#f0867a', fx: 'hit', dur: 0.38 },
  // 10속성 스킬
  { id: 'fire', cat: 'element', icon: '🔥', name: '화염탄', desc: '점화·불꽃 폭발·화염 잔향', color: '#ff9438', fx: 'fire', dur: 0.52 },
  { id: 'breath', cat: 'element', icon: '🌋', name: '화염 브레스', desc: '연속 분사되는 불길 파열음', color: '#ff7b30', fx: 'fire', dur: 0.35 },
  { id: 'water', cat: 'element', icon: '💧', name: '물 공격', desc: '고압 분사·튀는 물방울 시퀀스', color: '#65dffb', fx: 'water', dur: 0.52 },
  { id: 'ice', cat: 'element', icon: '❄', name: '얼음 공격', desc: '차가운 크리스탈 공명과 얼음 파편', color: '#a7eaff', fx: 'ice', dur: 0.58 },
  { id: 'electric', cat: 'element', icon: '⚡', name: '감전 · 번개', desc: '단속 스파크 방전·금속성 잔향', color: '#ffe167', fx: 'electric', dur: 0.44 },
  { id: 'wind', cat: 'element', icon: '🌪', name: '바람 칼날', desc: '회전 돌풍과 공기 가르기', color: '#eaf4e5', fx: 'air', dur: 0.48 },
  { id: 'leaf', cat: 'element', icon: '🍃', name: '풀 잎날', desc: '산뜻하게 스치는 잎사귀 참격', color: '#a5ed6b', fx: 'leaf', dur: 0.38 },
  { id: 'ground', cat: 'element', icon: '🪨', name: '대지 진동', desc: '묵직한 바위 파쇄와 지반 울림', color: '#cba575', fx: 'ground', dur: 0.48 },
  { id: 'dark', cat: 'element', icon: '🌑', name: '암흑 구체', desc: '불길한 저역 하모닉과 어둠 잔향', color: '#bf80f6', fx: 'dark', dur: 0.54 },
  { id: 'dragon', cat: 'element', icon: '🐉', name: '용의 포효탄', desc: '상승 신스 포효 + 비술 화음', color: '#f389dd', fx: 'dragon', dur: 0.62 },
  { id: 'poison', cat: 'element', icon: '☠', name: '독성 포자', desc: '거품이 끓어오르는 독 안개', color: '#b982e8', fx: 'poison', dur: 0.46 },
  // 포획 · 소환
  { id: 'aimLock', cat: 'capture', icon: '🎯', name: '스피어 조준 락온', desc: '팰 대상 조준 고정 시 전자 확인음', color: '#7cf2ff', fx: 'capture', dur: 0.25 },
  { id: 'captureThrow', cat: 'capture', icon: '🔵', name: '스피어 투척', desc: '포물선으로 날아가는 팰 스피어 발사음', color: '#62dcff', fx: 'capture', dur: 0.32 },
  { id: 'capture', cat: 'capture', icon: '◉', name: '스피어 흡수', desc: '팰을 빛의 와류로 흡수하는 공명음', color: '#5be9ff', fx: 'capture', dur: 0.68 },
  { id: 'captureWobble', cat: 'capture', icon: '🔔', name: '스피어 흔들림', desc: '포획 판정 시 고조되는 펄스 리듬', color: '#ffd978', fx: 'capture', dur: 0.42 },
  { id: 'bounce', cat: 'capture', icon: '↩', name: '스피어 튕김', desc: '약화 부족으로 스피어가 튕겨나는 금속음', color: '#f4b970', fx: 'hit', dur: 0.30 },
  { id: 'success', cat: 'capture', icon: '✦', name: '포획 성공 팡파르', desc: '5음 상승형 원작풍 포획 완료 멜로디', color: '#91fff2', fx: 'success', dur: 1.05 },
  { id: 'escape', cat: 'capture', icon: '✕', name: '포획 탈출', desc: '구체 파열과 하강 실패음', color: '#f59984', fx: 'hit', dur: 0.58 },
  { id: 'pal', cat: 'capture', icon: '🐾', name: '동료 팰 소환', desc: '소환 빔과 반짝이는 합류 차임', color: '#7af7ff', fx: 'summon', dur: 0.65 },
  { id: 'recall', cat: 'capture', icon: '↩', name: '팰 회수', desc: '팰박스로 빛이 되돌아가는 하강음', color: '#8ad4e8', fx: 'air', dur: 0.42 },
  { id: 'palChirp', cat: 'capture', icon: '🎵', name: '팰 종별 울음', desc: '종 ID 해시 기반 300종 고유 보이스', color: '#ffd796', fx: 'hit', dur: 0.42 },
  // 채집 · 건설
  { id: 'wood', cat: 'gather', icon: '🪓', name: '벌목', desc: '도끼 나무 타격과 목편 비산', color: '#c4965f', fx: 'wood', dur: 0.30 },
  { id: 'treeFall', cat: 'gather', icon: '🌲', name: '나무 쓰러짐', desc: '거목이 기울어 바닥에 쓰러지는 묵직한 소리', color: '#997a52', fx: 'ground', dur: 0.78 },
  { id: 'stone', cat: 'gather', icon: '⛏', name: '채광', desc: '단단한 암석 타격과 자갈 튀는 소리', color: '#b4c6cc', fx: 'stone', dur: 0.35 },
  { id: 'crystal', cat: 'gather', icon: '💎', name: '팰 광석 채굴', desc: '청아하게 울리는 푸른 결정 화음', color: '#6ee8ff', fx: 'ice', dur: 0.56 },
  { id: 'berry', cat: 'gather', icon: '🍓', name: '열매 채집', desc: '풀숲에서 열매를 따는 산뜻한 음', color: '#f593a2', fx: 'leaf', dur: 0.24 },
  { id: 'eat', cat: 'gather', icon: '🍎', name: '열매 먹기 · 회복', desc: '바삭한 식감과 회복 상승 차임', color: '#8ef0bc', fx: 'leaf', dur: 0.52 },
  { id: 'craft', cat: 'gather', icon: '🔧', name: '제작 완료', desc: '작업대 공구음과 완료 화음', color: '#f2c88b', fx: 'build', dur: 0.64 },
  { id: 'build', cat: 'gather', icon: '🏠', name: '거점 건설', desc: '구조물 안착과 거점 완성 멜로디', color: '#8ee8d8', fx: 'build', dur: 0.64 },
  { id: 'work', cat: 'gather', icon: '⚙', name: '거점 작업', desc: '작업 팰 생산·운반 완료 틱', color: '#a2f0cf', fx: 'hit', dur: 0.24 },
  // UI · 보스 · 시스템
  { id: 'bossEncounter', cat: 'system', icon: '👑', name: '알파 보스 조우', desc: '웅장한 저음 호른과 긴장감 있는 성소 화음', color: '#c99eff', fx: 'dragon', dur: 1.25 },
  { id: 'bossDefeat', cat: 'system', icon: '🏆', name: '알파 보스 격파', desc: '승리의 6음 상승 오케스트라 차임', color: '#ffe588', fx: 'success', dur: 1.35 },
  { id: 'levelup', cat: 'system', icon: '⬆', name: '레벨 업', desc: '황금빛 상승 아르페지오 팡파르', color: '#ffde73', fx: 'success', dur: 0.96 },
  { id: 'quest', cat: 'system', icon: '✓', name: '목표 달성', desc: '퀘스트 완료 청량 화음', color: '#9ef2c8', fx: 'success', dur: 0.66 },
  { id: 'ui', cat: 'system', icon: '▣', name: 'UI 선택', desc: '짧고 부드러운 인터페이스 확인음', color: '#b4e4f2', fx: 'hit', dur: 0.22 },
]);

const COOLDOWNS_MS = {
  step: 95,
  hit: 42,
  melee: 55,
  arrow: 55,
  breath: 140,
  fire: 60,
  water: 60,
  ice: 60,
  electric: 60,
  wind: 60,
  leaf: 60,
  ground: 60,
  dark: 60,
  dragon: 60,
  poison: 70,
  ui: 35,
  palChirp: 380,
  aimLock: 220,
  work: 300,
};

const MAX_VOICES = 18;
const MAX_DISTANCE = 44;

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function createNoiseBuffer(ctx, seconds = 1.5) {
  const nLen = Math.round(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, nLen, ctx.sampleRate);
  const nd = buf.getChannelData(0);
  for (let i = 0; i < nLen; i++) nd[i] = Math.random() * 2 - 1;
  return buf;
}

function createReverbIR(ctx, seconds = 0.72) {
  const len = Math.round(ctx.sampleRate * seconds);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < len; i++) {
      const decay = Math.pow(1 - i / len, 2.35);
      d[i] = (Math.random() * 2 - 1) * decay * 0.32;
    }
  }
  return ir;
}

/** Synthesizes any named cue onto an arbitrary AudioContext/OfflineAudioContext graph. */
function scheduleCueOnGraph(ctx, name, graph, opts = {}) {
  const { dry, verb, noiseBuffer, power = 1, pitchRandom = 0.08, onVoiceStart, onVoiceEnd } = graph;
  const ov = opts.cueOverride || {};
  const x = clamp(Number(opts.x ?? 0) + Number(ov.panBias ?? 0), -1, 1);
  const intensity = clamp(Number(opts.intensity ?? 1) * Number(ov.gain ?? 1), 0.05, 2.5);
  const pitchShift = Number(opts.pitchShift ?? 1) * Number(ov.pitch ?? 1);
  const decayScale = clamp(Number(ov.decay ?? 1), 0.35, 2.5);
  const hpOverride = Number(ov.hp || 0);
  const lpOverride = Number(ov.lp || 0);
  const reverbSend = ov.reverbSend !== undefined ? clamp(Number(ov.reverbSend), 0, 1.5) : 1;

  const t = Number.isFinite(opts.startTime) ? opts.startTime : (ctx.currentTime + 0.006);
  const pitch = (1 + (opts.deterministic ? 0 : rand(-1, 1) * pitchRandom)) * pitchShift;

  function makeEnv(st, d, v = 1, dest = null) {
    const dur = Math.max(0.024, d * decayScale);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, st);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), st + 0.007);
    g.gain.exponentialRampToValueAtTime(0.0001, st + dur);
    if (dest) {
      g.connect(dest);
    } else {
      g.connect(dry);
      if (verb && reverbSend > 0.01) {
        if (Math.abs(reverbSend - 1) < 0.02) {
          g.connect(verb);
        } else {
          const sGain = ctx.createGain();
          sGain.gain.value = reverbSend;
          g.connect(sGain);
          sGain.connect(verb);
        }
      }
    }
    return g;
  }

  function makePan(pan) {
    if (typeof ctx.createStereoPanner === 'function') {
      const st = ctx.createStereoPanner();
      st.pan.value = clamp(pan, -1, 1);
      return st;
    }
    return null;
  }

  function tone(st, d, f1, f2, vol = 0.2, kind = 'sine', pan = 0, dest = null) {
    const dur = Math.max(0.018, d * decayScale);
    const o = ctx.createOscillator();
    o.type = kind;
    o.frequency.setValueAtTime(clamp(f1, 25, 18000), st);
    o.frequency.exponentialRampToValueAtTime(clamp(f2, 25, 18000), st + dur);
    let node = o;
    if (lpOverride > 120 && lpOverride < 17500) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = lpOverride;
      node.connect(lp);
      node = lp;
    }
    if (hpOverride > 25) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = hpOverride;
      node.connect(hp);
      node = hp;
    }
    const gain = makeEnv(st, d, vol * power, dest);
    const stPan = makePan(pan);
    if (stPan) {
      node.connect(stPan);
      stPan.connect(gain);
    } else {
      node.connect(gain);
    }
    onVoiceStart?.();
    o.onended = () => onVoiceEnd?.();
    o.start(st);
    o.stop(st + dur + 0.035);
  }

  function noise(st, d, vol = 0.15, hp = 250, lp = 12000, pan = 0, dest = null) {
    if (!noiseBuffer) return;
    const dur = Math.max(0.02, d * decayScale);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const hi = ctx.createBiquadFilter();
    const lo = ctx.createBiquadFilter();
    hi.type = 'highpass';
    hi.frequency.value = Math.max(20, hpOverride > 25 ? hpOverride : hp);
    lo.type = 'lowpass';
    lo.frequency.value = clamp(lpOverride > 120 ? lpOverride : lp, 150, 18000);
    hi.connect(lo);
    const gain = makeEnv(st, d, vol * power, dest);
    const stPan = makePan(pan);
    if (stPan) {
      lo.connect(stPan);
      stPan.connect(gain);
    } else {
      lo.connect(gain);
    }
    onVoiceStart?.();
    src.onended = () => onVoiceEnd?.();
    src.connect(hi);
    const offset = opts.deterministic ? 0 : rand(0, Math.max(0.01, noiseBuffer.duration - dur - 0.02));
    src.start(st, offset, Math.min(noiseBuffer.duration - 0.01, dur + 0.02));
  }

  function chime(st, notes = [660, 880, 1100], step = 0.085, d = 0.32, vol = 0.095, pan = 0) {
    notes.forEach((f, i) => {
      const p = clamp(pan + (i % 2 ? 0.25 : -0.25), -1, 1);
      tone(st + i * step, d, f * pitch, f * 0.992 * pitch, vol * intensity, 'sine', p);
      tone(st + i * step, d * 0.65, f * 2 * pitch, f * 1.98 * pitch, vol * 0.28 * intensity, 'triangle', p);
    });
  }

  const T = (delay, d, a, b, v, type = 'sine', pan) =>
    tone(t + delay, d, a * pitch, b * pitch, v * intensity, type, pan === undefined ? x : pan);
  const N = (delay, d, v, hp, lp) =>
    noise(t + delay, d, v * intensity, hp, lp, x);

  switch (name) {
    case 'step': {
      const surf = opts.surface || 'grass';
      if (surf === 'sand') { N(0, 0.08, 0.13, 420, 2600); T(0, 0.05, 92, 62, 0.035, 'triangle'); }
      else if (surf === 'path') { N(0, 0.055, 0.14, 240, 2200); T(0, 0.06, 130, 78, 0.06, 'triangle'); }
      else { N(0, 0.068, 0.14, 85, 1250); T(0, 0.072, 108, 68, 0.055, 'triangle'); }
      break;
    }
    case 'jump': T(0, 0.16, 175, 430, 0.095, 'triangle'); N(0, 0.13, 0.085, 700, 4800); break;
    case 'land': T(0, 0.20, 155, 42, 0.17, 'sine'); N(0.006, 0.16, 0.18, 55, 1850); break;
    case 'dodge': N(0, 0.22, 0.19, 500, 6200); T(0, 0.18, 360, 140, 0.08, 'triangle'); break;
    case 'bowDraw': T(0, 0.24, 180, 275, 0.045, 'triangle'); N(0.02, 0.18, 0.035, 900, 3200); break;
    case 'bowFull': T(0, 0.14, 880, 1180, 0.07, 'sine'); T(0.03, 0.16, 1320, 1320, 0.045, 'triangle'); break;
    case 'arrow': T(0, 0.19, 660, 195, 0.105, 'sawtooth'); N(0.02, 0.17, 0.12, 950, 10200); T(0.05, 0.10, 790, 480, 0.045, 'sine'); break;
    case 'melee':
    case 'hit': N(0, 0.14, 0.18, 220, 6700); T(0.035, 0.12, 168, 60, 0.20, 'triangle'); N(0.055, 0.065, 0.17, 550, 4800); break;
    case 'crit': T(0, 0.18, 190, 52, 0.22, 'triangle'); N(0, 0.13, 0.20, 400, 9200); chime(t + 0.02, [880, 1318, 1760], 0.045, 0.22, 0.085, x); break;
    case 'resist': T(0, 0.13, 140, 88, 0.12, 'sine'); N(0, 0.08, 0.07, 180, 1400); break;
    case 'hurt': T(0, 0.24, 145, 48, 0.22, 'sawtooth'); N(0, 0.16, 0.17, 90, 2200); T(0.06, 0.14, 240, 165, 0.08, 'triangle'); break;
    case 'fire': N(0, 0.37, 0.23, 80, 6800); T(0, 0.29, 170, 58, 0.14, 'sawtooth'); N(0.12, 0.24, 0.11, 1100, 12500); break;
    case 'breath': N(0, 0.22, 0.16, 110, 5400); T(0, 0.18, 145, 95, 0.08, 'sawtooth'); break;
    case 'water':
      N(0, 0.28, 0.22, 100, 6200); T(0, 0.21, 570, 120, 0.15, 'sine');
      for (let i = 0; i < 4; i++) T(0.09 + i * 0.055, 0.12, 520 + i * 190, 210 + i * 45, 0.055, 'sine', clamp(x + (i % 2 ? 0.3 : -0.3), -1, 1));
      break;
    case 'ice':
      N(0, 0.21, 0.11, 2500, 16000);
      [950, 1425, 2150].forEach((f, i) => T(i * 0.025, 0.36, f, f * 0.72, 0.075, 'sine', clamp(x + (i - 1) * 0.25, -1, 1)));
      break;
    case 'electric':
      for (let i = 0; i < 6; i++) {
        N(i * 0.028, 0.032, 0.15, 950, 18000);
        T(i * 0.025, 0.05, 420 + (i * 270) % 1400, 130 + (i * 90) % 450, 0.055, 'square', clamp(x + (i % 2 ? 0.4 : -0.4), -1, 1));
      }
      break;
    case 'wind':
    case 'air': N(0, 0.33, 0.20, 600, 9000); T(0, 0.25, 680, 180, 0.08, 'sawtooth'); N(0.10, 0.16, 0.09, 1500, 12000); break;
    case 'leaf': N(0, 0.24, 0.17, 1200, 11000); T(0, 0.16, 820, 320, 0.085, 'triangle'); T(0.06, 0.14, 1080, 520, 0.055, 'sine'); break;
    case 'ground': T(0, 0.32, 130, 38, 0.23, 'triangle'); N(0, 0.28, 0.22, 50, 2100); N(0.08, 0.18, 0.12, 420, 5200); break;
    case 'dark': T(0, 0.38, 220, 72, 0.15, 'sawtooth'); T(0.04, 0.34, 311, 105, 0.10, 'triangle'); N(0, 0.28, 0.12, 180, 3600); break;
    case 'dragon': T(0, 0.34, 185, 520, 0.14, 'sawtooth'); T(0.06, 0.36, 440, 165, 0.13, 'triangle'); chime(t + 0.05, [622, 932, 1244], 0.05, 0.26, 0.065, x); N(0, 0.28, 0.15, 320, 9200); break;
    case 'poison':
      N(0, 0.25, 0.11, 350, 4200);
      for (let i = 0; i < 4; i++) T(i * 0.065, 0.11, 240 + i * 55, 560 + i * 65, 0.06, 'sine', clamp(x + (i % 2 ? 0.22 : -0.22), -1, 1));
      break;
    case 'aimLock': T(0, 0.10, 620, 880, 0.065, 'sine'); T(0.04, 0.11, 980, 1180, 0.045, 'triangle'); break;
    case 'captureThrow': T(0, 0.20, 260, 980, 0.12, 'sine'); N(0, 0.14, 0.13, 750, 10500); break;
    case 'capture': T(0, 0.20, 240, 990, 0.13, 'sine'); N(0, 0.14, 0.13, 700, 10000); T(0.16, 0.36, 940, 260, 0.16, 'triangle'); N(0.24, 0.22, 0.13, 300, 7200); break;
    case 'captureWobble': {
      const stage = Number(opts.stage || 0), mult = 1 + stage * 0.26;
      T(0, 0.22, 420 * mult, 560 * mult, 0.125, 'sine'); T(0.045, 0.16, 630 * mult, 460 * mult, 0.055, 'triangle'); T(0.10, 0.18, 840 * mult, 960 * mult, 0.06, 'sine');
      break;
    }
    case 'bounce': T(0, 0.18, 720, 310, 0.16, 'triangle'); T(0.02, 0.12, 1280, 860, 0.08, 'sine'); N(0, 0.09, 0.14, 1100, 9000); break;
    case 'success': chime(t, [523.25, 659.25, 783.99, 1046.5, 1174.66], 0.082, 0.56, 0.11, x); N(0.26, 0.24, 0.075, 2400, 14500); break;
    case 'escape': T(0, 0.42, 520, 125, 0.20, 'sawtooth'); N(0.06, 0.24, 0.19, 130, 12000); break;
    case 'wood': T(0, 0.15, 230, 70, 0.15, 'triangle'); N(0, 0.14, 0.24, 80, 2800); N(0.08, 0.12, 0.09, 950, 8500); break;
    case 'treeFall': T(0, 0.45, 180, 52, 0.17, 'sawtooth'); N(0.18, 0.36, 0.20, 90, 2600); T(0.42, 0.24, 98, 36, 0.21, 'sine'); break;
    case 'stone':
      T(0, 0.12, 560, 210, 0.15, 'triangle'); N(0, 0.18, 0.23, 800, 16000);
      for (let i = 0; i < 3; i++) T(0.07 + i * 0.05, 0.11, 560 + i * 180, 190 + i * 50, 0.032, 'sine');
      break;
    case 'crystal': N(0, 0.14, 0.12, 2200, 16000); chime(t, [1046, 1397, 1760], 0.04, 0.34, 0.085, x); break;
    case 'berry': N(0, 0.12, 0.11, 1400, 8500); T(0.02, 0.11, 520, 760, 0.07, 'sine'); break;
    case 'eat': N(0, 0.08, 0.11, 1200, 6200); N(0.12, 0.09, 0.10, 1100, 5800); chime(t + 0.18, [587, 740, 880], 0.06, 0.24, 0.065, x); break;
    case 'craft':
    case 'build': N(0, 0.10, 0.10, 650, 7000); T(0.05, 0.20, 510, 770, 0.11, 'triangle'); chime(t + 0.20, [659.25, 880, 1046.5], 0.065, 0.28, 0.085, x); break;
    case 'pal': T(0, 0.36, 195, 690, 0.125, 'triangle'); chime(t + 0.11, [784, 988, 1175], 0.055, 0.30, 0.09, x); N(0.04, 0.20, 0.07, 2100, 14000); break;
    case 'recall': T(0, 0.28, 720, 210, 0.11, 'triangle'); T(0.05, 0.22, 1080, 420, 0.06, 'sine'); break;
    case 'palChirp': {
      const h = hashString(String(opts.speciesId || 'wool'));
      const base = 240 + (h % 560), rise = (h >> 8) % 2 ? 1.38 : 0.76, kind = (h >> 10) % 3 === 0 ? 'triangle' : 'sine';
      T(0, 0.14, base, base * rise, 0.075, kind); T(0.11, 0.15, base * rise * 0.92, base * (rise > 1 ? 1.52 : 0.68), 0.06, kind);
      break;
    }
    case 'bossEncounter': T(0, 0.95, 92, 65, 0.24, 'sawtooth', 0); T(0.04, 0.90, 138, 98, 0.16, 'triangle', 0); chime(t + 0.18, [311.13, 369.99, 466.16, 622.25], 0.11, 0.55, 0.095, 0); N(0, 0.45, 0.16, 140, 2800); break;
    case 'bossDefeat': T(0, 0.60, 130.81, 65.41, 0.20, 'triangle', 0); chime(t + 0.08, [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98], 0.09, 0.72, 0.11, 0); N(0.2, 0.35, 0.08, 2000, 14000); break;
    case 'levelup': chime(t, [587.33, 739.99, 880, 1174.66, 1479.98], 0.075, 0.48, 0.105, 0); break;
    case 'quest': chime(t, [659.25, 880, 1318.5], 0.07, 0.36, 0.09, 0); break;
    case 'work': T(0, 0.09, 420, 560, 0.055, 'triangle'); N(0, 0.07, 0.05, 600, 4200); break;
    case 'ui':
    default: T(0, 0.11, 740, 980, 0.07, 'sine'); break;
  }
}

function encodeWavStereo(audioBuffer) {
  const numCh = Math.min(2, audioBuffer.numberOfChannels);
  const length = audioBuffer.length;
  const sampleRate = audioBuffer.sampleRate;
  const dataBytes = length * numCh * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numCh * 2, true);
  view.setUint16(32, numCh * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);
  const chs = Array.from({ length: numCh }, (_, c) => audioBuffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < numCh; c++) {
      const sample = clamp(chs[c][i], -1, 1);
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

export function createPalAudio(initialOptions = {}) {
  const stored = initialOptions.ignoreStoredOverrides ? null : loadSfxOverrides();
  let ac = null;
  let master = null;
  let compressor = null;
  let analyser = null;
  let dry = null;
  let wet = null;
  let verb = null;
  let bgmGain = null;
  let ambGain = null;
  let noiseBuffer = null;

  let enabled = initialOptions.sound !== false;
  let bgmEnabled = initialOptions.bgm !== undefined ? Boolean(initialOptions.bgm) : (stored?.master?.bgm !== false);
  let volume = clamp(Number(initialOptions.sfxVolume ?? stored?.master?.volume ?? 0.75), 0, 1);
  let power = clamp(Number(initialOptions.power ?? stored?.master?.power ?? 1.0), 0.3, 1.5);
  let pitchRandom = clamp(Number(initialOptions.random ?? stored?.master?.random ?? 0.08), 0, 0.3);
  let reverbAmount = clamp(Number(initialOptions.reverb ?? stored?.master?.reverb ?? 0.22), 0, 0.65);
  let cueOverrides = stored?.cues ? { ...stored.cues } : {};

  let activeVoices = 0;
  let bgmMode = 'explore';
  let bgmStep = 0;
  let bgmClock = 0;
  let ambStarted = false;
  let ambNodes = null;
  let timeOfDay = 0.36;
  let nearCoastFactor = 0.2;

  const lastPlayed = new Map();
  const stats = { played: 0, culledCooldown: 0, culledDistance: 0, culledVoiceCap: 0, lastCue: '' };

  function supportsAudio() {
    return typeof window !== 'undefined' && Boolean(window.AudioContext || window.webkitAudioContext);
  }

  function ensure() {
    if (!supportsAudio()) return false;
    if (ac) {
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      return true;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      ac = new Ctx();
      compressor = ac.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 4.5;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.16;

      analyser = ac.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.78;

      master = ac.createGain();
      master.connect(compressor);
      compressor.connect(analyser);
      analyser.connect(ac.destination);

      dry = ac.createGain();
      dry.connect(master);

      wet = ac.createGain();
      wet.connect(master);

      verb = ac.createConvolver();
      verb.buffer = createReverbIR(ac, 0.72);
      verb.connect(wet);

      noiseBuffer = createNoiseBuffer(ac, 1.5);

      bgmGain = ac.createGain();
      bgmGain.gain.value = 0.0001;
      bgmGain.connect(master);

      ambGain = ac.createGain();
      ambGain.gain.value = 0.0001;
      ambGain.connect(master);

      syncMix();
      startAmbienceBed();
      return true;
    } catch {
      ac = null;
      return false;
    }
  }

  function syncMix() {
    if (!ac || !master) return;
    const t = ac.currentTime;
    master.gain.setTargetAtTime(enabled ? volume : 0, t, 0.025);
    dry.gain.setTargetAtTime(1, t, 0.02);
    wet.gain.setTargetAtTime(reverbAmount, t, 0.02);
    if (bgmGain) bgmGain.gain.setTargetAtTime(enabled && bgmEnabled ? 0.24 : 0.0001, t, 0.18);
    if (ambGain) ambGain.gain.setTargetAtTime(enabled && bgmEnabled ? 0.16 : 0.0001, t, 0.25);
  }

  function startAmbienceBed() {
    if (!ac || ambStarted || !noiseBuffer) return;
    ambStarted = true;
    try {
      const src = ac.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;

      const bp = ac.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 340;
      bp.Q.value = 1.6;

      const lfo = ac.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.11;
      const lfoGain = ac.createGain();
      lfoGain.gain.value = 135;
      lfo.connect(lfoGain);
      lfoGain.connect(bp.frequency);

      const bedGain = ac.createGain();
      bedGain.gain.value = 0.14;
      src.connect(bp);
      bp.connect(bedGain);
      bedGain.connect(ambGain);

      src.start();
      lfo.start();
      ambNodes = { src, lfo, bp, bedGain };
    } catch {}
  }

  function makeEnvDirect(t, d, v = 1, dest = null) {
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + 0.007);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.024, d));
    if (dest) g.connect(dest);
    else { g.connect(dry); g.connect(verb); }
    return g;
  }

  function toneDirect(t, d, f1, f2, vol = 0.2, kind = 'sine', pan = 0, dest = null) {
    if (!ac) return;
    const o = ac.createOscillator();
    o.type = kind;
    o.frequency.setValueAtTime(Math.max(25, f1), t);
    o.frequency.exponentialRampToValueAtTime(Math.max(25, f2), t + Math.max(0.015, d));
    const gain = makeEnvDirect(t, d, vol * power, dest);
    if (typeof ac.createStereoPanner === 'function') {
      const st = ac.createStereoPanner();
      st.pan.value = clamp(pan, -1, 1);
      o.connect(st);
      st.connect(gain);
    } else o.connect(gain);
    activeVoices++;
    o.onended = () => { activeVoices = Math.max(0, activeVoices - 1); };
    o.start(t);
    o.stop(t + d + 0.035);
  }

  function noiseDirect(t, d, vol = 0.15, hp = 250, lp = 12000, pan = 0, dest = null) {
    if (!ac || !noiseBuffer) return;
    const src = ac.createBufferSource();
    src.buffer = noiseBuffer;
    const hi = ac.createBiquadFilter(), lo = ac.createBiquadFilter();
    hi.type = 'highpass'; hi.frequency.value = hp;
    lo.type = 'lowpass'; lo.frequency.value = lp;
    hi.connect(lo);
    const gain = makeEnvDirect(t, d, vol * power, dest);
    if (typeof ac.createStereoPanner === 'function') {
      const st = ac.createStereoPanner();
      st.pan.value = clamp(pan, -1, 1);
      lo.connect(st);
      st.connect(gain);
    } else lo.connect(gain);
    activeVoices++;
    src.onended = () => { activeVoices = Math.max(0, activeVoices - 1); };
    src.connect(hi);
    const offset = rand(0, Math.max(0.01, noiseBuffer.duration - d - 0.02));
    src.start(t, offset, d + 0.02);
  }

  function play(name, opts = {}) {
    stats.lastCue = name;
    if (!enabled) return false;
    const cueOverride = opts.cueOverride ?? cueOverrides[name];
    if (cueOverride?.muted) return false;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const cd = opts.bypassCooldown ? 0 : (COOLDOWNS_MS[name] || 0);
    if (cd > 0 && nowMs - (lastPlayed.get(name) || -1e9) < cd) {
      stats.culledCooldown++;
      return false;
    }
    const intensity = clamp(Number(opts.intensity ?? 1), 0.05, 1.5);
    if (intensity < 0.08) {
      stats.culledDistance++;
      return false;
    }
    const priority = ['success', 'bossEncounter', 'bossDefeat', 'levelup', 'capture', 'escape', 'captureWobble'].includes(name);
    if (activeVoices >= MAX_VOICES && !priority) {
      stats.culledVoiceCap++;
      return false;
    }
    lastPlayed.set(name, nowMs);
    stats.played++;
    if (!ensure()) return true;

    scheduleCueOnGraph(ac, name, {
      dry,
      verb,
      noiseBuffer,
      power,
      pitchRandom,
      onVoiceStart: () => { activeVoices++; },
      onVoiceEnd: () => { activeVoices = Math.max(0, activeVoices - 1); },
    }, { ...opts, cueOverride });
    return true;
  }

  /** Play a user-built multi-layer custom synth recipe from the Sound Editor. */
  function playSynthSpec(spec, opts = {}) {
    if (!enabled || !spec) return false;
    stats.lastCue = spec.name || 'customSynth';
    stats.played++;
    if (!ensure()) return true;
    const t = ac.currentTime + 0.006;
    const pan = clamp(Number(opts.x ?? 0), -1, 1);
    const inten = clamp(Number(opts.intensity ?? 1), 0.08, 1.5);
    for (const key of ['tone1', 'tone2']) {
      const l = spec[key];
      if (l?.enabled) {
        toneDirect(t + Number(l.delay || 0), Math.max(0.03, Number(l.dur || 0.2)), Number(l.f1 || 440), Number(l.f2 || 220), Number(l.vol || 0.15) * inten, l.type || 'sine', pan);
      }
    }
    if (spec.noise?.enabled) {
      const n = spec.noise;
      noiseDirect(t + Number(n.delay || 0), Math.max(0.03, Number(n.dur || 0.15)), Number(n.vol || 0.12) * inten, Number(n.hp || 300), Number(n.lp || 8000), pan);
    }
    if (spec.chime?.enabled && Array.isArray(spec.chime.notes)) {
      const c = spec.chime;
      c.notes.forEach((f, i) => {
        const p = clamp(pan + (i % 2 ? 0.25 : -0.25), -1, 1);
        toneDirect(t + i * Number(c.step || 0.075), Number(c.dur || 0.3), Number(f), Number(f) * 0.992, Number(c.vol || 0.08) * inten, 'sine', p);
      });
    }
    return true;
  }

  /** Offline render any cue (with current master & per-cue overrides) to a downloadable 44.1kHz stereo WAV Blob. */
  async function renderCueToWav(name, opts = {}) {
    const Offline = typeof window !== 'undefined' && (window.OfflineAudioContext || window.webkitOfflineAudioContext);
    if (!Offline) return null;
    const meta = SFX_CATALOG.find(c => c.id === name);
    const cueOverride = opts.cueOverride ?? cueOverrides[name] ?? {};
    const decayScale = clamp(Number(cueOverride.decay ?? 1), 0.35, 2.5);
    const duration = clamp((meta?.dur || 0.8) * decayScale + 0.75, 0.6, 4.0);
    const sampleRate = 44100;
    const offline = new Offline(2, Math.ceil(sampleRate * duration), sampleRate);

    const comp = offline.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 4.5;
    const m = offline.createGain(); m.gain.value = volume;
    const d = offline.createGain(); d.gain.value = 1;
    const w = offline.createGain(); w.gain.value = reverbAmount;
    const v = offline.createConvolver(); v.buffer = createReverbIR(offline, 0.68);
    d.connect(m); v.connect(w); w.connect(m); m.connect(comp); comp.connect(offline.destination);

    scheduleCueOnGraph(offline, name, {
      dry: d,
      verb: v,
      noiseBuffer: createNoiseBuffer(offline, 1.5),
      power,
      pitchRandom: 0,
    }, { ...opts, cueOverride, startTime: 0.02, deterministic: true });

    const rendered = await offline.startRendering();
    return encodeWavStereo(rendered);
  }

  /** Project 3D world position relative to camera for spatial stereo pan & distance rolloff. */
  function playAt(name, worldPos, camera, opts = {}) {
    if (!worldPos || !camera) return play(name, opts);
    const dx = worldPos.x - camera.position.x;
    const dy = (worldPos.y || 0) - camera.position.y;
    const dz = worldPos.z - camera.position.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > MAX_DISTANCE) {
      stats.culledDistance++;
      return false;
    }
    const m = camera.matrixWorld?.elements;
    let pan = 0;
    if (m && dist > 0.01) {
      const rx = m[0], ry = m[1], rz = m[2];
      pan = clamp((dx * rx + dy * ry + dz * rz) / dist, -0.92, 0.92);
    }
    const falloff = clamp(1 - (dist / MAX_DISTANCE) ** 1.35, 0.12, 1);
    return play(name, { ...opts, x: pan, intensity: (opts.intensity ?? 1) * falloff });
  }

  const EXPLORE_CHORDS = [
    [261.63, 329.63, 392.0, 493.88],
    [220.0, 261.63, 329.63, 392.0],
    [174.61, 220.0, 261.63, 329.63],
    [196.0, 246.94, 293.66, 392.0],
  ];
  const EXPLORE_MELODY = [523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 440.0];
  const BOSS_BASS = [110.0, 110.0, 130.81, 123.47, 98.0, 98.0, 116.54, 110.0];
  const BOSS_LEAD = [440.0, 523.25, 587.33, 622.25, 587.33, 523.25, 493.88, 440.0];

  function update(dt, env = {}) {
    if (Number.isFinite(env.worldTime)) timeOfDay = env.worldTime;
    if (Number.isFinite(env.nearCoast)) nearCoastFactor = clamp(env.nearCoast, 0, 1);
    if (env.bossActive !== undefined) {
      const nextMode = env.bossActive ? 'boss' : 'explore';
      if (nextMode !== bgmMode) {
        bgmMode = nextMode;
        bgmStep = 0;
        bgmClock = 0;
      }
    }
    if (!ac || ac.state !== 'running' || !enabled || !bgmEnabled) return;

    if (ambNodes) {
      const night = Math.max(0, 1 - Math.max(0, Math.sin((timeOfDay - 0.22) * Math.PI * 2) * 0.5 + 0.5) * 1.4);
      ambNodes.bedGain.gain.setTargetAtTime(0.09 + nearCoastFactor * 0.14 + night * 0.05, ac.currentTime, 0.35);
      ambNodes.bp.frequency.setTargetAtTime(280 + nearCoastFactor * 220 - night * 80, ac.currentTime, 0.35);
    }

    const stepDur = bgmMode === 'boss' ? 0.24 : 0.72;
    bgmClock += dt;
    if (bgmClock < stepDur) return;
    bgmClock -= stepDur;

    const t = ac.currentTime + 0.01;
    if (bgmMode === 'boss') {
      const bass = BOSS_BASS[bgmStep % BOSS_BASS.length];
      toneDirect(t, 0.20, bass, bass * 0.99, 0.14, 'sawtooth', 0, bgmGain);
      if (bgmStep % 2 === 0) {
        noiseDirect(t, 0.06, 0.09, 120, 1400, 0, bgmGain);
        const lead = BOSS_LEAD[(bgmStep >> 1) % BOSS_LEAD.length];
        toneDirect(t, 0.26, lead, lead * 1.003, 0.065, 'triangle', bgmStep % 4 === 0 ? -0.35 : 0.35, bgmGain);
      }
    } else {
      const bar = Math.floor(bgmStep / 4) % EXPLORE_CHORDS.length;
      const beat = bgmStep % 4;
      const chord = EXPLORE_CHORDS[bar];
      if (beat === 0) {
        chord.forEach((f, i) => toneDirect(t, 2.6, f, f * 1.001, 0.042, 'sine', (i - 1.5) * 0.3, bgmGain));
      }
      if (beat === 0 || beat === 2 || (beat === 3 && Math.random() < 0.45)) {
        const note = EXPLORE_MELODY[(bgmStep + bar) % EXPLORE_MELODY.length];
        const nightDrop = (timeOfDay < 0.22 || timeOfDay > 0.78) ? 0.5 : 1;
        toneDirect(t, 0.65, note * nightDrop, note * nightDrop * 0.996, 0.048, 'triangle', rand(-0.4, 0.4), bgmGain);
      }
      if (beat === 1 && Math.random() < 0.22) {
        if (timeOfDay >= 0.24 && timeOfDay <= 0.74) {
          const bf = rand(1850, 2600);
          toneDirect(t, 0.09, bf, bf * 1.24, 0.025, 'sine', rand(-0.7, 0.7), ambGain);
          toneDirect(t + 0.11, 0.11, bf * 1.18, bf * 0.94, 0.022, 'sine', rand(-0.7, 0.7), ambGain);
        } else {
          const cf = rand(3600, 4200);
          toneDirect(t, 0.05, cf, cf * 1.02, 0.015, 'sine', rand(-0.8, 0.8), ambGain);
          toneDirect(t + 0.07, 0.05, cf, cf * 1.02, 0.015, 'sine', rand(-0.8, 0.8), ambGain);
        }
      }
    }
    bgmStep++;
  }

  function configure(next = {}) {
    if (next.sound !== undefined) enabled = Boolean(next.sound);
    if (next.bgm !== undefined) bgmEnabled = Boolean(next.bgm);
    if (next.sfxVolume !== undefined) volume = clamp(Number(next.sfxVolume), 0, 1);
    if (next.volume !== undefined) volume = clamp(Number(next.volume), 0, 1);
    if (next.reverb !== undefined) reverbAmount = clamp(Number(next.reverb), 0, 0.65);
    if (next.power !== undefined) power = clamp(Number(next.power), 0.3, 1.5);
    if (next.random !== undefined) pitchRandom = clamp(Number(next.random), 0, 0.3);
    if (next.cues && typeof next.cues === 'object') cueOverrides = { ...next.cues };
    syncMix();
  }

  function setCueOverride(cueName, patch) {
    if (!cueName) return;
    if (!patch) delete cueOverrides[cueName];
    else cueOverrides[cueName] = { ...(cueOverrides[cueName] || {}), ...patch };
  }

  const api = {
    play,
    playAt,
    playSynthSpec,
    renderCueToWav,
    update,
    configure,
    setCueOverride,
    getCueOverrides: () => ({ ...cueOverrides }),
    getAnalyser: () => analyser,
    unlock: () => ensure(),
    stop: () => { enabled = false; syncMix(); },
    resume: () => { enabled = true; ensure(); syncMix(); },
    settings: () => ({ sound: enabled, bgm: bgmEnabled, volume, power, random: pitchRandom, reverb: reverbAmount }),
    getStats: () => ({ ...stats, activeVoices, bgmMode, ready: Boolean(ac), cueCount: SFX_CATALOG.length }),
    catalog: SFX_CATALOG,
  };

  if (typeof window !== 'undefined') window.PalSFX = api;
  return api;
}
