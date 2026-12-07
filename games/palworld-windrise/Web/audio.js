/**
 * Palworld Windrise — Modern AAA Acoustic, Foley & Cinematic Sound Engine (v3.0 Remaster)
 *
 * Completely remastered to eliminate retro / 8-bit raw oscillator aesthetics:
 *  - ZERO raw square waves or unfiltered sawtooth chiptune beeps.
 *  - Pre-synthesized Pink Noise (-3dB/oct), Brown Noise (-6dB/oct), and Organic Crackle buffers.
 *  - Physical Modal Resonance modeling for Wood, Stone, Ice, Crystal, and Metallic-Glass Pal Spheres.
 *  - Karplus-Strong physical plucked harp/string synthesis + detuned warm orchestral pads & celesta bells.
 *  - Dual-formant creature vocal tract synthesizer for 300-species organic Pal vocalizations.
 *  - Dynamic filter-swept foley, Minnaert bubble acoustics, Tesla plasma-arc crackles, and warm sub-impacts.
 *  - Studio mastering chain: warm analog soft-saturation, tilt EQ, stereo damped hall reverb, compressor, AnalyserNode.
 *  - Real 44.1kHz stereo OfflineAudioContext WAV export & live Sound Studio override synchronization.
 *
 * 100% original procedural Web Audio DSP; contains zero copyrighted audio recordings.
 */
import { loadSfxOverrides } from './studio-store.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);

export const SFX_CATALOG = Object.freeze([
  // 이동 · 액션
  { id: 'step', cat: 'move', icon: '👣', name: '발걸음', desc: '잔디·흙길·모래 표면별 자연스러운 폴리 발소리', color: '#8be0b8', fx: 'dust', dur: 0.28 },
  { id: 'jump', cat: 'move', icon: '↥', name: '점프', desc: '부드러운 발도약과 옷깃·바람 스침', color: '#9ee8f5', fx: 'air', dur: 0.34 },
  { id: 'land', cat: 'move', icon: '⬇', name: '착지', desc: '묵직한 저역 서브 임팩트와 잔디·흙 착지음', color: '#cbb48a', fx: 'dust', dur: 0.38 },
  { id: 'dodge', cat: 'move', icon: '💨', name: '회피 구르기', desc: '도플러 바람 가르기와 부드러운 구르기 폴리', color: '#c4f4ff', fx: 'air', dur: 0.40 },
  // 전투 · 타격
  { id: 'bowDraw', cat: 'combat', icon: '🏹', name: '활 시위 당기기', desc: '나무 활대 삐걱임과 팽팽한 시위 장력', color: '#e6c88e', fx: 'hit', dur: 0.42 },
  { id: 'bowFull', cat: 'combat', icon: '✦', name: '활 풀차지 완료', desc: '크리스탈 하모닉 공명 완충 신호', color: '#ffe580', fx: 'hit', dur: 0.44 },
  { id: 'arrow', cat: 'combat', icon: '➶', name: '화살 발사', desc: '어쿠스틱 시위 탄성과 화살 깃 공기 절단', color: '#ffd996', fx: 'air', dur: 0.36 },
  { id: 'melee', cat: 'combat', icon: '⚔', name: '근접 스윙', desc: '중저역 공기 가르기 스윙과 무게감', color: '#ffddb0', fx: 'hit', dur: 0.34 },
  { id: 'hit', cat: 'combat', icon: '💥', name: '일반 타격', desc: '펀치감 있는 서브-바디 타격 + 유기적 파열', color: '#ffcb85', fx: 'hit', dur: 0.36 },
  { id: 'crit', cat: 'combat', icon: '★', name: '약점 크리티컬', desc: '강렬한 임팩트 펀치 + 투명한 크리스탈 하모닉', color: '#ffd368', fx: 'hit', dur: 0.56 },
  { id: 'resist', cat: 'combat', icon: '🛡', name: '상성 저항', desc: '단단한 갑주에 튕겨 막히는 둔탁한 모달 공명', color: '#98bdd4', fx: 'stone', dur: 0.30 },
  { id: 'hurt', cat: 'combat', icon: '💔', name: '피격 경고', desc: '심장 박동 저역 충격과 먹먹한 압력감', color: '#f0867a', fx: 'hit', dur: 0.44 },
  // 10속성 스킬
  { id: 'fire', cat: 'element', icon: '🔥', name: '화염탄', desc: '웅장한 불길 점화·저역 화염 포효·불티 크래클', color: '#ff9438', fx: 'fire', dur: 0.68 },
  { id: 'breath', cat: 'element', icon: '🌋', name: '화염 브레스', desc: '연속 분사되는 묵직한 화염 스트림과 불티', color: '#ff7b30', fx: 'fire', dur: 0.46 },
  { id: 'water', cat: 'element', icon: '💧', name: '물 공격', desc: '고압 수류 스플래시와 미나르트 물리 물방울', color: '#65dffb', fx: 'water', dur: 0.66 },
  { id: 'ice', cat: 'element', icon: '❄', name: '얼음 공격', desc: '서리 결정 균열과 비조화 유리·얼음 모달 울림', color: '#a7eaff', fx: 'ice', dur: 0.72 },
  { id: 'electric', cat: 'element', icon: '⚡', name: '감전 · 번개', desc: '고전압 플라즈마 아크 크래클과 천둥 저역 울림', color: '#ffe167', fx: 'electric', dur: 0.58 },
  { id: 'wind', cat: 'element', icon: '🌪', name: '바람 칼날', desc: '공명 필터 스윕 회오리와 날카로운 기류 절단', color: '#eaf4e5', fx: 'air', dur: 0.60 },
  { id: 'leaf', cat: 'element', icon: '🍃', name: '풀 잎날', desc: '산들바람 나뭇잎 스침과 어쿠스틱 잎날 참격', color: '#a5ed6b', fx: 'leaf', dur: 0.48 },
  { id: 'ground', cat: 'element', icon: '🪨', name: '대지 진동', desc: '지각 서브 럼블과 암석 파쇄·자갈 낙하 폴리', color: '#cba575', fx: 'ground', dur: 0.66 },
  { id: 'dark', cat: 'element', icon: '🌑', name: '암흑 구체', desc: '깊은 보이드 합창 패드 스웰과 중저역 파동', color: '#bf80f6', fx: 'dark', dur: 0.72 },
  { id: 'dragon', cat: 'element', icon: '🐉', name: '용의 포효탄', desc: '포르만트 용 포효 + 시네마틱 브라스·오라 잔향', color: '#f389dd', fx: 'dragon', dur: 0.78 },
  { id: 'poison', cat: 'element', icon: '☠', name: '독성 포자', desc: '점성 액체 기포와 부식성 안개 확산', color: '#b982e8', fx: 'poison', dur: 0.62 },
  // 포획 · 소환
  { id: 'aimLock', cat: 'capture', icon: '🎯', name: '스피어 조준 락온', desc: '부드러운 글래스 홀로그램 포커스 공명', color: '#7cf2ff', fx: 'capture', dur: 0.34 },
  { id: 'captureThrow', cat: 'capture', icon: '🔵', name: '스피어 투척', desc: '손목 스냅 공기 가르기 + 홀로그램 회전 잔향', color: '#62dcff', fx: 'capture', dur: 0.42 },
  { id: 'capture', cat: 'capture', icon: '◉', name: '스피어 흡수', desc: '에너지를 빨아들이는 웅장한 보텍스 + 티타늄 래치', color: '#5be9ff', fx: 'capture', dur: 0.82 },
  { id: 'captureWobble', cat: 'capture', icon: '🔔', name: '스피어 흔들림', desc: '메탈릭 구체 회전 진동 + 긴장감 있는 글래스 펄스', color: '#ffd978', fx: 'capture', dur: 0.56 },
  { id: 'bounce', cat: 'capture', icon: '↩', name: '스피어 튕김', desc: '단단한 금속-유리 구체 튕김 모달 공명', color: '#f4b970', fx: 'hit', dur: 0.40 },
  { id: 'success', cat: 'capture', icon: '✦', name: '포획 성공 팡파르', desc: '어쿠스틱 하프·첼레스타·따뜻한 스트링 화음 팡파르', color: '#91fff2', fx: 'success', dur: 1.55 },
  { id: 'escape', cat: 'capture', icon: '✕', name: '포획 탈출', desc: '스피어 압력 해제 파열 + 공기 폭발음', color: '#f59984', fx: 'hit', dur: 0.68 },
  { id: 'pal', cat: 'capture', icon: '🐾', name: '동료 팰 소환', desc: '홀로그램 빛기둥 개방 + 따뜻한 하프·쉬머 착지', color: '#7af7ff', fx: 'summon', dur: 0.86 },
  { id: 'recall', cat: 'capture', icon: '↩', name: '팰 회수', desc: '부드럽게 감겨 들어가는 에너지 리버스 스윕', color: '#8ad4e8', fx: 'air', dur: 0.54 },
  { id: 'palChirp', cat: 'capture', icon: '🎵', name: '팰 종별 울음', desc: '이중 포르만트 성도 모델링 기반 300종 유기적 울음', color: '#ffd796', fx: 'hit', dur: 0.52 },
  // 채집 · 건설
  { id: 'wood', cat: 'gather', icon: '🪓', name: '벌목', desc: '도끼 날 나무 절삭 + 통나무 공명 + 목편 비산', color: '#c4965f', fx: 'wood', dur: 0.42 },
  { id: 'treeFall', cat: 'gather', icon: '🌲', name: '나무 쓰러짐', desc: '거목 균열 크리크 → 나뭇잎 스침 → 지면 대충격', color: '#997a52', fx: 'ground', dur: 1.05 },
  { id: 'stone', cat: 'gather', icon: '⛏', name: '채광', desc: '곡괭이 금속-화강암 모달 충돌 + 자갈 흩어짐', color: '#b4c6cc', fx: 'stone', dur: 0.48 },
  { id: 'crystal', cat: 'gather', icon: '💎', name: '팰 광석 채굴', desc: '푸른 수정 파쇄 + 공명 크리스탈 하모닉 테일', color: '#6ee8ff', fx: 'ice', dur: 0.78 },
  { id: 'berry', cat: 'gather', icon: '🍓', name: '열매 채집', desc: '나뭇잎 바스락 + 상큼한 열매 톡 따는 소리', color: '#f593a2', fx: 'leaf', dur: 0.34 },
  { id: 'eat', cat: 'gather', icon: '🍎', name: '열매 먹기 · 회복', desc: '아삭한 자연 식감 폴리 + 따뜻한 치유 하프 화음', color: '#8ef0bc', fx: 'leaf', dur: 0.72 },
  { id: 'craft', cat: 'gather', icon: '🔧', name: '제작 완료', desc: '모루·목공 폴리 타격 + 맑은 첼레스타 완성 화음', color: '#f2c88b', fx: 'build', dur: 0.85 },
  { id: 'build', cat: 'gather', icon: '🏠', name: '거점 건설', desc: '목재·석재 안착 저역 쿵 + 따뜻한 거점 완성 코드', color: '#8ee8d8', fx: 'build', dur: 0.92 },
  { id: 'work', cat: 'gather', icon: '⚙', name: '거점 작업', desc: '부드러운 목재·공구 리듬 폴리', color: '#a2f0cf', fx: 'hit', dur: 0.32 },
  // UI · 보스 · 시스템
  { id: 'bossEncounter', cat: 'system', icon: '👑', name: '알파 보스 조우', desc: '시네마틱 저음 브라스 호른 + 타이코 북 + 성소 합창', color: '#c99eff', fx: 'dragon', dur: 1.75 },
  { id: 'bossDefeat', cat: 'system', icon: '🏆', name: '알파 보스 격파', desc: '오케스트라 스트링·팀파니·하프 승전 팡파르', color: '#ffe588', fx: 'success', dur: 1.85 },
  { id: 'levelup', cat: 'system', icon: '⬆', name: '레벨 업', desc: '어쿠스틱 하프 글리산도 + 따뜻한 오케스트라 화음', color: '#ffde73', fx: 'success', dur: 1.45 },
  { id: 'quest', cat: 'system', icon: '✓', name: '목표 달성', desc: '부드러운 어쿠스틱 마림바·하프 달성 멜로디', color: '#9ef2c8', fx: 'success', dur: 0.95 },
  { id: 'ui', cat: 'system', icon: '▣', name: 'UI 선택', desc: '따뜻한 우드·글래스 터치 클릭음', color: '#b4e4f2', fx: 'hit', dur: 0.24 },
]);

const COOLDOWNS_MS = {
  step: 95, hit: 42, melee: 55, arrow: 55, breath: 145,
  fire: 60, water: 60, ice: 60, electric: 60, wind: 60,
  leaf: 60, ground: 60, dark: 60, dragon: 60, poison: 70,
  ui: 35, palChirp: 380, aimLock: 220, work: 300,
};

const MAX_VOICES = 64;
const MAX_DISTANCE = 44;

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/** Deterministic PRNG for clean offline WAV & repeatable foley synthesis. */
function makeSeededRand(seed) {
  let s = (seed >>> 0) || 1234567;
  return (a = 0, b = 1) => {
    s = (1664525 * s + 1013904223) >>> 0;
    return a + (s / 4294967296) * (b - a);
  };
}

/** Warm analog soft-clipping curve (smooth tanh-like saturation, zero harsh digital clipping). */
function createWarmCurve(drive = 1.45) {
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.tanh(x * drive) / Math.tanh(drive);
  }
  return curve;
}

/** Pre-synthesize organic noise banks once per context: Pink, Brown (DC-blocked), Crackle, Gravel, Impulse. */
function createNoiseBanks(ctx) {
  const sr = ctx.sampleRate;
  const seconds = 2.0;
  const len = Math.round(sr * seconds);
  const rnd = makeSeededRand(842173);

  const normalizeBuffer = (data, targetPeak = 0.86) => {
    let mean = 0;
    for (let i = 0; i < data.length; i++) mean += data[i];
    mean /= data.length;
    let peak = 1e-6;
    for (let i = 0; i < data.length; i++) {
      data[i] -= mean;
      const a = Math.abs(data[i]);
      if (a > peak) peak = a;
    }
    const g = targetPeak / peak;
    for (let i = 0; i < data.length; i++) data[i] *= g;
  };

  // Pink noise (-3dB/oct) via Paul Kellet 7-pole approximation
  const pink = ctx.createBuffer(1, len, sr);
  const pd = pink.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < len; i++) {
    const w = rnd(-1, 1);
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.96900 * b2 + w * 0.1538520;
    b3 = 0.86650 * b3 + w * 0.3104856;
    b4 = 0.55000 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.0168980;
    pd[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
    b6 = w * 0.115926;
  }
  normalizeBuffer(pd, 0.84);

  // Brown noise (-6dB/oct deep flame, thunder, wind, earth rumble) with DC highpass blocker
  const brown = ctx.createBuffer(1, len, sr);
  const bd = brown.getChannelData(0);
  let last = 0, dcPrevIn = 0, dcPrevOut = 0;
  for (let i = 0; i < len; i++) {
    last = (last + 0.032 * rnd(-1, 1)) / 1.032;
    const hp = last - dcPrevIn + 0.997 * dcPrevOut;
    dcPrevIn = last;
    dcPrevOut = hp;
    bd[i] = hp;
  }
  normalizeBuffer(bd, 0.86);

  // Organic crackle / plasma spark / fire ember impulse buffer
  const crackle = ctx.createBuffer(1, len, sr);
  const cd = crackle.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const r = rnd(0, 1);
    if (r > 0.991) {
      const amp = rnd(0.45, 1.0) * (rnd(0, 1) > 0.5 ? 1 : -1);
      cd[i] = amp;
      if (i + 1 < len) cd[i + 1] = amp * 0.52;
      if (i + 2 < len) cd[i + 2] = -amp * 0.26;
      if (i + 3 < len) cd[i + 3] = amp * 0.11;
    } else {
      cd[i] = rnd(-0.02, 0.02);
    }
  }

  // Granular wood-chip / pebble scatter buffer (for mining, lumbering, footsteps)
  const gravel = ctx.createBuffer(1, len, sr);
  const gd = gravel.getChannelData(0);
  let gLp = 0;
  for (let i = 0; i < len; i++) {
    const burst = rnd(0, 1) > 0.985 ? rnd(-1, 1) : rnd(-0.04, 0.04);
    gLp += 0.34 * (burst - gLp);
    gd[i] = gLp;
  }
  normalizeBuffer(gd, 0.88);

  // Short crisp impulse exciter (for physical modal wood/stone/ice/metal strikes — always starts at offset 0!)
  const impLen = Math.round(sr * 0.045);
  const impulse = ctx.createBuffer(1, impLen, sr);
  const id = impulse.getChannelData(0);
  let iLp = 0;
  for (let i = 0; i < impLen; i++) {
    const w = rnd(-1, 1) * Math.pow(1 - i / impLen, 3.4);
    iLp += 0.55 * (w - iLp);
    id[i] = iLp;
  }
  normalizeBuffer(id, 0.90);

  return { pink, brown, crackle, gravel, impulse };
}

/** Lush stereo concert-hall / open-air impulse response with early reflections and smooth high-frequency damping. */
function createStudioReverbIR(ctx, seconds = 1.15) {
  const sr = ctx.sampleRate;
  const len = Math.round(sr * seconds);
  const ir = ctx.createBuffer(2, len, sr);
  const rnd = makeSeededRand(991231);
  const earlyTaps = [0.011, 0.019, 0.027, 0.038, 0.051, 0.068];

  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.pow(1 - i / len, 2.75) * (1 - Math.exp(-t * 55));
      // Progressive lowpass damping simulates air absorption (warm velvet tail, never metallic!)
      const alpha = clamp(0.42 - (i / len) * 0.30, 0.08, 0.45);
      const raw = rnd(-1, 1) * env * 0.24;
      lp += alpha * (raw - lp);
      d[i] = lp;
    }
    // Natural stereo early reflection taps
    earlyTaps.forEach((tapSec, idx) => {
      const pos = Math.round((tapSec + (c ? 0.0023 * (idx + 1) : 0)) * sr);
      if (pos > 0 && pos < len - 1) {
        d[pos] += (idx % 2 ? 0.16 : -0.14) * Math.pow(0.78, idx);
      }
    });
  }
  return ir;
}

/** Physical Karplus-Strong plucked acoustic string buffer (harp / lute / bow twang). */
function createPluckBuffer(ctx, freq, duration = 0.85, brightness = 0.62, seed = 42) {
  const sr = ctx.sampleRate;
  const len = Math.max(256, Math.round(sr * duration));
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  const period = Math.max(4, Math.round(sr / clamp(freq, 55, 4200)));
  const ring = new Float32Array(period);
  const rnd = makeSeededRand(seed + Math.round(freq * 13));

  // Warm filtered pluck excitation (not harsh white noise)
  let smooth = 0;
  for (let i = 0; i < period; i++) {
    const w = rnd(-1, 1);
    smooth += brightness * (w - smooth);
    ring[i] = smooth;
  }
  // Remove DC offset from excitation
  let mean = 0;
  for (let i = 0; i < period; i++) mean += ring[i];
  mean /= period;
  for (let i = 0; i < period; i++) ring[i] -= mean;

  const damp = 0.9945 - (clamp(freq, 100, 3000) / 3000) * 0.004;
  let ptr = 0;
  for (let i = 0; i < len; i++) {
    const cur = ring[ptr];
    const next = ring[(ptr + 1) % period];
    const filtered = (cur * 0.54 + next * 0.46) * damp;
    ring[ptr] = filtered;
    ptr = (ptr + 1) % period;
    // Gentle attack & end fade
    const env = Math.min(1, i / (sr * 0.004)) * Math.min(1, (len - i) / (sr * 0.06));
    out[i] = cur * env * 1.15;
  }
  return buf;
}

/** Build the reusable studio mastering bus for both live AudioContext and OfflineAudioContext. */
function buildMasterChain(ctx, initialMix) {
  const master = ctx.createGain();
  master.gain.value = initialMix.enabled ? initialMix.volume : 0;

  // Warm analog saturation + gentle input drive (gives lush commercial AAA fullness, zero digital harshness)
  const drive = ctx.createGain();
  drive.gain.value = 1.55;

  const shaper = ctx.createWaveShaper();
  shaper.curve = createWarmCurve(1.42);
  shaper.oversample = '2x';

  // Studio mastering tilt EQ (warm low-end body + silky high-end rolloff)
  const lowShelf = ctx.createBiquadFilter();
  lowShelf.type = 'lowshelf';
  lowShelf.frequency.value = 105;
  lowShelf.gain.value = 2.4;

  const highShelf = ctx.createBiquadFilter();
  highShelf.type = 'highshelf';
  highShelf.frequency.value = 9200;
  highShelf.gain.value = -1.6;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -14;
  compressor.knee.value = 18;
  compressor.ratio.value = 3.5;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.16;

  // Transparent output makeup + soft ceiling limiter (keeps peaks punchy 0.35-0.88 and mathematically prevents >= 0.99 clipping)
  const makeup = ctx.createGain();
  makeup.gain.value = 1.48;

  const limiter = ctx.createWaveShaper();
  limiter.curve = createWarmCurve(1.18);
  limiter.oversample = '2x';

  const ceiling = ctx.createGain();
  ceiling.gain.value = 0.92;

  const dry = ctx.createGain();
  dry.gain.value = 1;
  const wet = ctx.createGain();
  wet.gain.value = initialMix.reverbAmount;

  const verb = ctx.createConvolver();
  verb.buffer = createStudioReverbIR(ctx, 1.15);

  dry.connect(master);
  verb.connect(wet);
  wet.connect(master);
  master.connect(drive);
  drive.connect(shaper);
  shaper.connect(lowShelf);
  lowShelf.connect(highShelf);
  highShelf.connect(compressor);
  compressor.connect(makeup);
  makeup.connect(limiter);
  limiter.connect(ceiling);

  return { master, dry, wet, verb, compressor: ceiling };
}

/**
 * Core Modern AAA Acoustic DSP Cue Renderer.
 * Runs identically on live AudioContext and OfflineAudioContext (for 44.1kHz stereo WAV export).
 */
function scheduleCueOnGraph(ctx, name, graph, opts = {}) {
  const { dry, verb, banks, power = 1, pitchRandom = 0.06, onVoiceStart, onVoiceEnd } = graph;
  const ov = opts.cueOverride || {};
  const x = clamp(Number(opts.x ?? 0) + Number(ov.panBias ?? 0), -1, 1);
  const intensity = clamp(Number(opts.intensity ?? 1) * Number(ov.gain ?? 1), 0.05, 2.4);
  const pitchShift = Number(opts.pitchShift ?? 1) * Number(ov.pitch ?? 1);
  const decayScale = clamp(Number(ov.decay ?? 1), 0.35, 2.5);
  const hpOverride = Number(ov.hp || 0);
  const lpOverride = Number(ov.lp || 0);
  const reverbSend = ov.reverbSend !== undefined ? clamp(Number(ov.reverbSend), 0, 1.5) : 1;

  const rnd = opts.deterministic ? makeSeededRand(hashString(name) + 77) : rand;
  const t = Number.isFinite(opts.startTime) ? opts.startTime : (ctx.currentTime + 0.006);
  const pitch = (1 + (opts.deterministic ? 0 : rnd(-1, 1) * pitchRandom)) * pitchShift;
  const pwr = power * intensity;

  function routeOut(node, st, d, vol, pan = x, sendMult = 1.0, dest = null, attack = 0.008) {
    const dur = Math.max(0.028, d * decayScale);
    const atk = Math.min(dur * 0.4, Math.max(0.003, attack));
    let tail = node;
    if (hpOverride > 25) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.value = hpOverride;
      tail.connect(hp); tail = hp;
    }
    if (lpOverride > 120 && lpOverride < 17500) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = lpOverride;
      tail.connect(lp); tail = lp;
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, st);
    env.gain.linearRampToValueAtTime(Math.max(0.0003, vol * pwr), st + atk);
    env.gain.exponentialRampToValueAtTime(0.0001, st + dur);

    if (typeof ctx.createStereoPanner === 'function') {
      const stPan = ctx.createStereoPanner();
      stPan.pan.value = clamp(pan, -1, 1);
      tail.connect(stPan);
      stPan.connect(env);
    } else {
      tail.connect(env);
    }

    if (dest) {
      env.connect(dest);
    } else {
      env.connect(dry);
      const totalSend = reverbSend * sendMult;
      if (verb && totalSend > 0.01) {
        if (Math.abs(totalSend - 1) < 0.05) env.connect(verb);
        else {
          const sg = ctx.createGain(); sg.gain.value = totalSend;
          env.connect(sg); sg.connect(verb);
        }
      }
    }
    return dur;
  }

  /** 1. Clean Sub/Body Punch (warm low-passed sine pitch drop, zero digital buzz). */
  function subPunch(delay, dur, f1, f2, vol, pan = x, send = 0.25) {
    const st = t + delay;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(clamp(f1 * pitch, 26, 2400), st);
    o.frequency.exponentialRampToValueAtTime(clamp(f2 * pitch, 24, 1800), st + Math.max(0.02, dur * decayScale));
    const d = routeOut(o, st, dur, vol, pan, send, null, 0.004);
    onVoiceStart?.(); o.onended = () => onVoiceEnd?.();
    o.start(st); o.stop(st + d + 0.04);
  }

  /** 2. Dynamic Filter-Swept Organic Foley (pink/brown/crackle/gravel/impulse with moving resonant filter). */
  function foleySweep(delay, dur, bankName, f1, f2, q, vol, pan = x, filterType = 'bandpass', send = 0.65, attack = 0.012) {
    const buf = banks[bankName] || banks.pink;
    const st = t + delay;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const flt = ctx.createBiquadFilter();
    flt.type = filterType;
    flt.Q.value = q;
    const sd = Math.max(0.025, dur * decayScale);
    flt.frequency.setValueAtTime(clamp(f1 * pitch, 35, 16000), st);
    flt.frequency.exponentialRampToValueAtTime(clamp(f2 * pitch, 35, 16000), st + sd);
    src.connect(flt);
    // Compensate natural energy loss of narrow resonant bandpass filters so foley stays vivid & tactile
    const qComp = filterType === 'bandpass' ? clamp(0.95 + Math.sqrt(Math.max(0.5, q)) * 0.55, 1.0, 2.35) : 1.0;
    const d = routeOut(flt, st, dur, vol * qComp, pan, send, null, attack);
    onVoiceStart?.(); src.onended = () => onVoiceEnd?.();
    const isTransient = bankName === 'impulse';
    const off = (opts.deterministic || isTransient) ? 0 : rnd(0, Math.max(0.01, buf.duration - d - 0.05));
    src.start(st, off, Math.min(buf.duration - 0.002, d + 0.04));
  }

  /** 3. Physical Modal Resonance Strike (wood, stone, ice, crystal, metallic Pal Sphere). */
  function modalStrike(delay, baseFreq, ratios, decays, vol, pan = x, exciterFreq = 1800, send = 0.9) {
    const st = t + delay;
    // Short filtered physical impact transient
    foleySweep(delay, 0.032, 'impulse', exciterFreq, exciterFreq * 0.45, 1.4, vol * 0.72, pan, 'bandpass', send * 0.5, 0.002);
    // Inharmonic decaying resonant modes
    ratios.forEach((ratio, idx) => {
      const f = clamp(baseFreq * ratio * pitch, 40, 14000);
      const md = decays[idx] ?? (0.28 / (idx + 1));
      const amp = vol * (0.48 / Math.pow(idx + 1, 0.75));
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f * (1 + (idx % 2 ? 0.004 : -0.004)), st);
      o.frequency.exponentialRampToValueAtTime(f * 0.996, st + md * decayScale);
      const d = routeOut(o, st, md, amp, clamp(pan + (idx % 2 ? 0.12 : -0.12), -1, 1), send, null, 0.003);
      onVoiceStart?.(); o.onended = () => onVoiceEnd?.();
      o.start(st); o.stop(st + d + 0.03);
    });
  }

  /** 4. Karplus-Strong Physical Plucked Acoustic Harp / String Note. */
  function acousticPluck(delay, freq, dur = 0.85, vol = 0.22, pan = x, brightness = 0.58, send = 1.05) {
    const st = t + delay;
    const pBuf = createPluckBuffer(ctx, freq * pitch, Math.max(0.25, dur * decayScale), brightness, hashString(name));
    const src = ctx.createBufferSource();
    src.buffer = pBuf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(clamp(freq * 6.5, 1200, 9500), st);
    lp.frequency.exponentialRampToValueAtTime(clamp(freq * 2.2, 500, 4200), st + Math.max(0.15, dur * decayScale));
    src.connect(lp);
    const d = routeOut(lp, st, dur, vol, pan, send, null, 0.004);
    onVoiceStart?.(); src.onended = () => onVoiceEnd?.();
    src.start(st);
  }

  /** 5. Warm Acoustic Celesta / Glass Bell (soft sine + gentle 2nd/3rd overtone shimmer, zero harshness). */
  function celestaBell(delay, freq, dur = 0.65, vol = 0.14, pan = x, send = 1.2) {
    const st = t + delay;
    const f = clamp(freq * pitch, 80, 9000);
    [[1, 1.0, 1.0], [2.002, 0.28, 0.62], [3.005, 0.09, 0.38]].forEach(([mult, gainMul, decMul]) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f * mult, st);
      const d = routeOut(o, st, dur * decMul, vol * gainMul, pan, send, null, 0.008);
      onVoiceStart?.(); o.onended = () => onVoiceEnd?.();
      o.start(st); o.stop(st + d + 0.03);
    });
  }

  /** 6. Warm 24dB/oct Filtered Unison Orchestral Pad / Cinematic Brass Swell (velvet stereo ensemble, zero synth buzz). */
  function warmPad(delay, dur, freqs, cutoffStart, cutoffEnd, vol, pan = x, waveform = 'sawtooth', attack = 0.09, send = 1.15) {
    const st = t + delay;
    const sd = Math.max(0.08, dur * decayScale);
    const lp1 = ctx.createBiquadFilter();
    lp1.type = 'lowpass';
    lp1.Q.value = 0.85;
    lp1.frequency.setValueAtTime(clamp(cutoffStart, 140, 8000), st);
    lp1.frequency.exponentialRampToValueAtTime(clamp(cutoffEnd, 140, 8000), st + sd);
    const lp2 = ctx.createBiquadFilter();
    lp2.type = 'lowpass';
    lp2.Q.value = 0.7;
    lp2.frequency.setValueAtTime(clamp(cutoffStart * 1.18, 180, 9000), st);
    lp2.frequency.exponentialRampToValueAtTime(clamp(cutoffEnd * 1.12, 160, 8000), st + sd);
    lp1.connect(lp2);
    const d = routeOut(lp2, st, dur, vol, pan, send, null, attack);

    freqs.forEach((rawF, i) => {
      const f = clamp(rawF * pitch, 36, 4500);
      [-6.5, 6.5].forEach((cents, side) => {
        const o = ctx.createOscillator();
        o.type = waveform;
        o.frequency.setValueAtTime(f, st);
        o.detune.value = cents + (i % 2 ? 2.2 : -2.2);
        const g = ctx.createGain();
        g.gain.value = 0.48 / freqs.length;
        if (typeof ctx.createStereoPanner === 'function') {
          const sp = ctx.createStereoPanner();
          sp.pan.value = clamp(pan + (side ? 0.36 : -0.36), -1, 1);
          o.connect(g); g.connect(sp); sp.connect(lp1);
        } else {
          o.connect(g); g.connect(lp1);
        }
        onVoiceStart?.(); o.onended = () => onVoiceEnd?.();
        o.start(st); o.stop(st + d + 0.05);
      });
    });
  }

  /** 7. Dual-Formant Organic Creature Vocal Tract + Natural Breath Aspiration (authentic Pal vocalization). */
  function palVocal(delay, dur, f0Start, f0End, form1, form2, vol, pan = x, breathAmt = 0.22) {
    const st = t + delay;
    const sd = Math.max(0.08, dur * decayScale);
    const src = ctx.createOscillator();
    src.type = 'sawtooth';
    src.frequency.setValueAtTime(clamp(f0Start * pitch, 85, 1150), st);
    src.frequency.exponentialRampToValueAtTime(clamp(f0End * pitch, 85, 1450), st + sd);

    // Subtle organic pitch vibrato
    const lfo = ctx.createOscillator();
    lfo.frequency.value = f0Start > 340 ? 7.4 : 5.4;
    const lfoG = ctx.createGain();
    lfoG.gain.value = f0Start * 0.026;
    lfo.connect(lfoG); lfoG.connect(src.frequency);

    // Softened glottal slope (-24dB/oct rolloff like real mammalian/avian vocal folds)
    const glottal1 = ctx.createBiquadFilter();
    glottal1.type = 'lowpass';
    glottal1.frequency.value = Math.max(form2 * 1.15, 1650);
    const glottal2 = ctx.createBiquadFilter();
    glottal2.type = 'lowpass';
    glottal2.frequency.value = Math.max(form2 * 1.35, 2200);
    src.connect(glottal1); glottal1.connect(glottal2);

    const mix = ctx.createGain();
    [[form1, 4.2, 2.35], [form2, 5.6, 1.45]].forEach(([ff, q, gVal]) => {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(clamp(ff, 220, 4200), st);
      bp.frequency.exponentialRampToValueAtTime(clamp(ff * 1.14, 220, 4600), st + sd);
      bp.Q.value = q;
      const g = ctx.createGain(); g.gain.value = gVal;
      glottal2.connect(bp); bp.connect(g); g.connect(mix);
    });

    // Organic breath aspiration layer (pink noise shaped through upper formant)
    if (breathAmt > 0.02) {
      foleySweep(delay, dur * 0.88, 'pink', form2 * 0.85, form2 * 1.18, 2.6, vol * breathAmt, pan, 'bandpass', 0.65, 0.02);
    }

    const d = routeOut(mix, st, dur, vol, pan, 0.85, null, 0.022);
    onVoiceStart?.(); src.onended = () => onVoiceEnd?.();
    lfo.start(st); lfo.stop(st + d + 0.04);
    src.start(st); src.stop(st + d + 0.04);
  }

  /** 8. Minnaert Physical Water Bubble (fast upward pitch-chirping cavity resonance). */
  function waterBubble(delay, baseFreq, vol, pan = x) {
    const st = t + delay;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(clamp(baseFreq * pitch, 240, 2200), st);
    o.frequency.exponentialRampToValueAtTime(clamp(baseFreq * 1.95 * pitch, 420, 4200), st + 0.065);
    const d = routeOut(o, st, 0.08, vol, pan, 1.1, null, 0.005);
    onVoiceStart?.(); o.onended = () => onVoiceEnd?.();
    o.start(st); o.stop(st + d + 0.02);
  }

  // =========================================================================
  // ALL 47 REMASTERED MODERN AAA SOUND CUES
  // =========================================================================
  switch (name) {
    case 'step': {
      const surf = opts.surface || 'grass';
      if (surf === 'sand') {
        foleySweep(0, 0.12, 'pink', 1650, 900, 1.3, 0.28, x, 'bandpass', 0.35, 0.008);
        foleySweep(0.015, 0.09, 'gravel', 2800, 1400, 1.0, 0.18, x, 'bandpass', 0.3, 0.005);
        subPunch(0, 0.075, 88, 48, 0.12, x, 0.18);
      } else if (surf === 'path') {
        foleySweep(0, 0.085, 'pink', 980, 420, 1.6, 0.30, x, 'bandpass', 0.3, 0.004);
        foleySweep(0.01, 0.07, 'gravel', 2200, 1100, 1.2, 0.18, x, 'bandpass', 0.25, 0.003);
        subPunch(0, 0.08, 120, 56, 0.16, x, 0.18);
      } else {
        // Lush meadow grass rustle + tactile heel thump
        foleySweep(0, 0.11, 'pink', 2400, 1150, 1.2, 0.26, x, 'bandpass', 0.38, 0.008);
        foleySweep(0.01, 0.095, 'brown', 320, 140, 0.9, 0.24, x, 'lowpass', 0.22, 0.005);
        subPunch(0, 0.08, 96, 52, 0.15, x, 0.18);
      }
      break;
    }
    case 'jump':
      subPunch(0, 0.15, 98, 168, 0.16, x, 0.38);
      foleySweep(0, 0.24, 'pink', 480, 1680, 1.5, 0.26, x, 'bandpass', 0.68, 0.016);
      foleySweep(0.02, 0.19, 'brown', 260, 520, 1.0, 0.18, x, 'bandpass', 0.45, 0.012);
      break;
    case 'land':
      subPunch(0, 0.24, 132, 36, 0.30, x, 0.40);
      foleySweep(0, 0.20, 'brown', 420, 110, 0.9, 0.28, x, 'lowpass', 0.45, 0.004);
      foleySweep(0.015, 0.16, 'pink', 1800, 680, 1.2, 0.16, x, 'bandpass', 0.45, 0.006);
      break;
    case 'dodge':
      foleySweep(0, 0.28, 'pink', 380, 2100, 1.8, 0.26, clamp(x - 0.15, -1, 1), 'bandpass', 0.75, 0.025);
      foleySweep(0.07, 0.24, 'brown', 650, 190, 1.2, 0.20, clamp(x + 0.15, -1, 1), 'bandpass', 0.55, 0.02);
      subPunch(0.02, 0.16, 130, 62, 0.11, x, 0.3);
      break;
    case 'bowDraw':
      // Organic wooden creak + taut bowstring stretch
      foleySweep(0, 0.30, 'pink', 620, 1480, 3.0, 0.22, x, 'bandpass', 0.5, 0.032);
      foleySweep(0.05, 0.24, 'gravel', 920, 1850, 2.2, 0.16, x, 'bandpass', 0.4, 0.02);
      subPunch(0.02, 0.26, 138, 212, 0.11, x, 0.3);
      break;
    case 'bowFull':
      celestaBell(0, 880, 0.40, 0.14, x, 1.15);
      celestaBell(0.035, 1318.5, 0.44, 0.12, clamp(x + 0.18, -1, 1), 1.25);
      break;
    case 'arrow':
      // Karplus-Strong taut bowstring release + arrow fletching air slice
      acousticPluck(0, 185, 0.30, 0.30, x, 0.48, 0.6);
      foleySweep(0.008, 0.24, 'pink', 3600, 920, 1.7, 0.32, x, 'bandpass', 0.7, 0.004);
      foleySweep(0.025, 0.19, 'brown', 920, 240, 1.1, 0.18, x, 'bandpass', 0.45, 0.006);
      break;
    case 'melee':
      foleySweep(0, 0.22, 'pink', 1100, 320, 1.6, 0.28, x, 'bandpass', 0.6, 0.014);
      foleySweep(0.02, 0.18, 'brown', 420, 140, 1.0, 0.22, x, 'lowpass', 0.4, 0.01);
      subPunch(0.03, 0.14, 145, 58, 0.14, x, 0.3);
      break;
    case 'hit':
      subPunch(0, 0.19, 172, 46, 0.32, x, 0.45);
      foleySweep(0, 0.14, 'pink', 1650, 340, 1.3, 0.26, x, 'bandpass', 0.55, 0.003);
      modalStrike(0.006, 210, [1, 2.1, 3.3], [0.11, 0.07, 0.04], 0.16, x, 1400, 0.45);
      break;
    case 'crit':
      subPunch(0, 0.24, 210, 44, 0.36, x, 0.55);
      foleySweep(0, 0.18, 'pink', 2800, 520, 1.4, 0.28, x, 'bandpass', 0.75, 0.003);
      modalStrike(0.01, 660, [1, 2.0, 3.01, 4.5], [0.36, 0.26, 0.18, 0.12], 0.18, x, 3400, 1.25);
      celestaBell(0.03, 1318.5, 0.44, 0.11, clamp(x + 0.22, -1, 1), 1.3);
      break;
    case 'resist':
      modalStrike(0, 195, [1, 1.62, 2.45], [0.18, 0.12, 0.08], 0.22, x, 900, 0.65);
      subPunch(0, 0.14, 128, 72, 0.18, x, 0.35);
      break;
    case 'hurt':
      subPunch(0, 0.28, 124, 38, 0.34, x, 0.45);
      subPunch(0.09, 0.22, 92, 42, 0.20, x, 0.4);
      foleySweep(0, 0.24, 'brown', 580, 120, 1.2, 0.28, x, 'lowpass', 0.55, 0.006);
      break;
    case 'fire':
      // Rich roaring flame burst + low boom + organic crackle embers
      subPunch(0, 0.34, 138, 42, 0.28, x, 0.6);
      foleySweep(0, 0.52, 'brown', 220, 780, 1.2, 0.34, x, 'bandpass', 0.85, 0.016);
      foleySweep(0.04, 0.46, 'pink', 1400, 420, 1.4, 0.24, x, 'bandpass', 0.9, 0.025);
      foleySweep(0.08, 0.48, 'crackle', 3400, 1600, 1.0, 0.18, clamp(x + 0.2, -1, 1), 'bandpass', 0.8, 0.02);
      break;
    case 'breath':
      foleySweep(0, 0.34, 'brown', 260, 620, 1.1, 0.28, x, 'bandpass', 0.75, 0.025);
      foleySweep(0.02, 0.32, 'pink', 1100, 560, 1.3, 0.20, x, 'bandpass', 0.8, 0.03);
      foleySweep(0.04, 0.28, 'crackle', 2800, 1500, 1.0, 0.13, x, 'bandpass', 0.65, 0.015);
      break;
    case 'water':
      // Pressurized hydro jet + foamy splash + Minnaert rising bubbles
      subPunch(0, 0.22, 165, 62, 0.20, x, 0.5);
      foleySweep(0, 0.42, 'pink', 480, 2400, 1.4, 0.30, x, 'bandpass', 0.95, 0.014);
      foleySweep(0.08, 0.38, 'pink', 2600, 780, 1.1, 0.22, clamp(x - 0.15, -1, 1), 'bandpass', 1.0, 0.02);
      [0.06, 0.13, 0.20, 0.28, 0.36].forEach((dl, i) => {
        waterBubble(dl, 420 + i * 165 + rnd(-45, 45), 0.11, clamp(x + (i % 2 ? 0.32 : -0.32), -1, 1));
      });
      break;
    case 'ice':
      // Crystalline ice fracture + shimmering inharmonic frozen partials
      foleySweep(0, 0.24, 'crackle', 5200, 2200, 1.2, 0.22, x, 'highpass', 0.95, 0.004);
      modalStrike(0, 920, [1, 2.756, 4.07, 5.42, 6.85], [0.52, 0.42, 0.32, 0.24, 0.18], 0.24, x, 4600, 1.35);
      modalStrike(0.07, 1380, [1, 2.52, 3.88], [0.46, 0.34, 0.22], 0.16, clamp(x + 0.25, -1, 1), 5400, 1.35);
      subPunch(0, 0.18, 150, 58, 0.15, x, 0.45);
      break;
    case 'electric':
      // Modern high-voltage plasma arc & thunder crack (ZERO 8-bit square wave!)
      subPunch(0, 0.28, 135, 38, 0.24, x, 0.65);
      foleySweep(0, 0.14, 'crackle', 4200, 1600, 1.6, 0.34, clamp(x - 0.25, -1, 1), 'bandpass', 0.85, 0.002);
      foleySweep(0.05, 0.24, 'crackle', 6800, 2200, 1.8, 0.30, clamp(x + 0.25, -1, 1), 'bandpass', 0.95, 0.003);
      foleySweep(0.02, 0.38, 'brown', 320, 88, 0.9, 0.26, x, 'lowpass', 0.8, 0.008);
      modalStrike(0.01, 740, [1, 1.91, 3.42, 5.18], [0.16, 0.11, 0.08, 0.05], 0.14, x, 5800, 0.9);
      break;
    case 'wind':
    case 'air':
      foleySweep(0, 0.44, 'pink', 380, 2800, 3.2, 0.28, clamp(x - 0.2, -1, 1), 'bandpass', 1.05, 0.028);
      foleySweep(0.09, 0.42, 'pink', 2400, 520, 2.6, 0.24, clamp(x + 0.2, -1, 1), 'bandpass', 1.05, 0.024);
      foleySweep(0, 0.34, 'brown', 340, 160, 1.0, 0.18, x, 'lowpass', 0.6, 0.02);
      break;
    case 'leaf':
      foleySweep(0, 0.28, 'pink', 2600, 1200, 2.2, 0.24, x, 'bandpass', 0.75, 0.012);
      foleySweep(0.04, 0.24, 'crackle', 3800, 1800, 1.5, 0.15, clamp(x + 0.2, -1, 1), 'bandpass', 0.65, 0.008);
      acousticPluck(0.01, 587.3, 0.32, 0.14, x, 0.45, 0.85);
      break;
    case 'ground':
      subPunch(0, 0.44, 118, 30, 0.38, x, 0.65);
      foleySweep(0, 0.48, 'brown', 360, 75, 0.9, 0.36, x, 'lowpass', 0.75, 0.006);
      modalStrike(0.015, 290, [1, 1.78, 2.86, 4.15], [0.22, 0.15, 0.10, 0.06], 0.22, x, 1900, 0.65);
      foleySweep(0.09, 0.38, 'gravel', 2200, 620, 1.1, 0.26, clamp(x + 0.18, -1, 1), 'bandpass', 0.65, 0.008);
      break;
    case 'dark':
      subPunch(0, 0.46, 98, 34, 0.30, x, 0.85);
      warmPad(0, 0.62, [110, 130.81, 164.81], 740, 210, 0.26, x, 'sawtooth', 0.06, 1.3);
      foleySweep(0.04, 0.48, 'brown', 520, 150, 2.4, 0.24, x, 'bandpass', 1.1, 0.04);
      break;
    case 'dragon':
      subPunch(0, 0.48, 128, 36, 0.34, x, 0.8);
      palVocal(0, 0.56, 152, 108, 440, 1160, 0.30, x, 0.26);
      warmPad(0.04, 0.66, [146.83, 220, 293.66], 1500, 420, 0.24, x, 'sawtooth', 0.045, 1.25);
      foleySweep(0, 0.46, 'pink', 900, 320, 1.6, 0.24, x, 'bandpass', 0.95, 0.02);
      break;
    case 'poison':
      foleySweep(0, 0.44, 'pink', 1100, 480, 1.8, 0.20, x, 'bandpass', 0.9, 0.03);
      [0.02, 0.11, 0.21, 0.31, 0.41].forEach((dl, i) => {
        waterBubble(dl, 280 + i * 75, 0.12, clamp(x + (i % 2 ? 0.25 : -0.25), -1, 1));
      });
      warmPad(0, 0.48, [138.59, 196.0], 540, 260, 0.12, x, 'triangle', 0.06, 1.0);
      break;
    case 'aimLock':
      // Crisp Palworld Pal-Sphere glass-optic target focus chime
      modalStrike(0, 740, [1, 2.0, 3.01], [0.20, 0.13, 0.08], 0.14, x, 2800, 1.0);
      celestaBell(0.025, 1174.66, 0.26, 0.09, x, 1.15);
      foleySweep(0, 0.10, 'pink', 2400, 4200, 2.2, 0.06, x, 'bandpass', 0.7, 0.006);
      break;
    case 'captureThrow':
      // Athletic wrist throw whoosh + sleek Paldium-glass priming resonance
      foleySweep(0, 0.28, 'pink', 440, 2350, 1.8, 0.26, x, 'bandpass', 0.85, 0.012);
      modalStrike(0.018, 520, [1, 2.12, 3.24], [0.24, 0.15, 0.09], 0.15, x, 2600, 1.0);
      celestaBell(0.03, 987.77, 0.24, 0.075, clamp(x + 0.12, -1, 1), 1.1);
      subPunch(0, 0.15, 148, 78, 0.12, x, 0.38);
      break;
    case 'capture':
      // Iconic Palworld 3-stage absorb: Paldium glass flash -> holographic suction vortex -> titanium latch snap
      modalStrike(0, 780, [1, 2.02, 3.45], [0.28, 0.18, 0.11], 0.22, x, 3800, 1.2);
      foleySweep(0.02, 0.34, 'pink', 340, 2900, 2.6, 0.28, x, 'bandpass', 1.1, 0.018);
      warmPad(0.03, 0.50, [261.63, 392.0, 523.25], 2100, 620, 0.19, x, 'triangle', 0.04, 1.25);
      subPunch(0.28, 0.30, 192, 54, 0.28, x, 0.58);
      modalStrike(0.30, 540, [1, 2.38, 3.92], [0.32, 0.20, 0.12], 0.20, x, 3200, 1.1);
      break;
    case 'captureWobble': {
      // Escalating 3-stage Palworld capture tension pulse (E5 -> F#5 -> A5 crystalline ring + gyro whirr)
      const stage = clamp(Number(opts.stage || 0), 0, 2);
      const baseF = [523.25, 587.33, 698.46][stage];
      modalStrike(0, baseF, [1, 2.03, 3.52], [0.36, 0.22, 0.12], 0.21, x, 2600 + stage * 400, 1.15);
      foleySweep(0.015, 0.22, 'pink', 580 + stage * 180, 1380 + stage * 340, 2.5, 0.15, x, 'bandpass', 0.85, 0.014);
      celestaBell(0.055, baseF * 1.5, 0.38, 0.11, clamp(x + 0.18, -1, 1), 1.3);
      subPunch(0, 0.14, 145 + stage * 22, 68, 0.11, x, 0.35);
      break;
    }
    case 'bounce':
      modalStrike(0, 620, [1, 2.32, 3.84, 5.2], [0.28, 0.18, 0.11, 0.07], 0.26, x, 3600, 0.85);
      subPunch(0, 0.16, 175, 68, 0.18, x, 0.4);
      break;
    case 'success':
      // Palworld celebratory capture fanfare: crisp unlock sparkle -> rapid acoustic harp roll -> lush string bloom -> luminous 2-note bell peak
      foleySweep(0, 0.14, 'pink', 2600, 6800, 1.5, 0.14, x, 'bandpass', 1.1, 0.005);
      modalStrike(0, 1046.5, [1, 2.0, 3.01], [0.34, 0.22, 0.14], 0.15, x, 4600, 1.35);
      warmPad(0.04, 1.38, [261.63, 329.63, 392.0, 493.88, 587.33], 2200, 980, 0.23, x, 'sawtooth', 0.12, 1.35);
      [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => {
        const pan = clamp(x + (i - 2.5) * 0.14, -0.82, 0.82);
        acousticPluck(0.02 + i * 0.038, f, 1.12, 0.18, pan, 0.64, 1.3);
      });
      celestaBell(0.24, 783.99, 0.85, 0.12, clamp(x - 0.18, -1, 1), 1.4);
      celestaBell(0.38, 1046.5, 1.05, 0.14, clamp(x + 0.18, -1, 1), 1.45);
      break;
    case 'escape':
      subPunch(0, 0.34, 195, 42, 0.34, x, 0.65);
      foleySweep(0, 0.38, 'pink', 2600, 340, 1.3, 0.32, x, 'bandpass', 0.9, 0.004);
      modalStrike(0.01, 410, [1, 1.88, 3.12], [0.32, 0.20, 0.11], 0.22, x, 2900, 0.95);
      break;
    case 'wood':
      // Authentic Palworld axe-into-timber thwack: damped hollow log cavity + crisp wet wood bite + splinter scatter
      subPunch(0, 0.15, 162, 58, 0.24, x, 0.42);
      modalStrike(0, 178, [1, 1.96, 3.24, 4.6], [0.11, 0.075, 0.045, 0.03], 0.30, x, 1300, 0.55);
      foleySweep(0.012, 0.13, 'gravel', 2000, 680, 1.4, 0.24, x, 'bandpass', 0.5, 0.003);
      break;
    case 'treeFall':
      // Giant tree fiber crackle groans -> rushing foliage canopy -> seismic timber ground impact
      foleySweep(0, 0.40, 'crackle', 1250, 390, 2.3, 0.24, x, 'bandpass', 0.65, 0.02);
      foleySweep(0.18, 0.56, 'pink', 2300, 520, 1.1, 0.27, x, 'bandpass', 0.8, 0.06);
      subPunch(0.46, 0.48, 106, 27, 0.40, x, 0.8);
      foleySweep(0.46, 0.44, 'brown', 320, 68, 0.9, 0.34, x, 'lowpass', 0.75, 0.006);
      foleySweep(0.49, 0.34, 'gravel', 1800, 540, 1.2, 0.22, clamp(x + 0.16, -1, 1), 'bandpass', 0.65, 0.008);
      break;
    case 'stone':
      // Authentic Palworld iron pickaxe-on-granite strike: crisp metallic ring + solid stone body + tumbling pebbles
      subPunch(0, 0.13, 148, 52, 0.22, x, 0.38);
      modalStrike(0, 680, [1, 2.48, 3.92, 5.65], [0.19, 0.13, 0.08, 0.05], 0.28, x, 3800, 0.72);
      foleySweep(0.035, 0.24, 'gravel', 3800, 1100, 1.1, 0.24, clamp(x + 0.18, -1, 1), 'bandpass', 0.65, 0.005);
      break;
    case 'crystal':
      // Iconic Palworld Paldium Fragment mining: crisp crystal shatter + shimmering blue glass resonance tail
      modalStrike(0, 1174.66, [1, 1.99, 2.97, 4.18, 5.58], [0.62, 0.46, 0.34, 0.24, 0.16], 0.25, x, 5400, 1.38);
      celestaBell(0.035, 1760.0, 0.62, 0.12, clamp(x + 0.24, -1, 1), 1.45);
      foleySweep(0, 0.18, 'crackle', 5800, 2900, 1.3, 0.16, x, 'highpass', 0.95, 0.004);
      foleySweep(0.03, 0.20, 'gravel', 4400, 1800, 1.2, 0.14, clamp(x - 0.18, -1, 1), 'bandpass', 0.85, 0.005);
      break;
    case 'berry':
      foleySweep(0, 0.14, 'pink', 3200, 1400, 1.6, 0.18, x, 'bandpass', 0.55, 0.008);
      waterBubble(0.02, 520, 0.14, x);
      break;
    case 'eat':
      foleySweep(0, 0.09, 'gravel', 2400, 1050, 1.4, 0.22, x, 'bandpass', 0.4, 0.004);
      foleySweep(0.13, 0.10, 'gravel', 2100, 920, 1.4, 0.20, x, 'bandpass', 0.4, 0.004);
      [587.33, 739.99, 880].forEach((f, i) => acousticPluck(0.20 + i * 0.06, f, 0.52, 0.14, clamp(x + (i - 1) * 0.2, -1, 1), 0.55, 1.1));
      break;
    case 'craft':
      // Workbench double-hammer craft foley + clear gratifying completion chime
      modalStrike(0, 440, [1, 2.34, 3.85], [0.16, 0.10, 0.06], 0.22, x, 2600, 0.7);
      modalStrike(0.11, 520, [1, 2.28, 3.70], [0.18, 0.11, 0.07], 0.20, clamp(x + 0.1, -1, 1), 2800, 0.75);
      warmPad(0.18, 0.64, [329.63, 440.0, 523.25], 1750, 820, 0.14, x, 'triangle', 0.05, 1.2);
      [659.25, 880, 1046.5].forEach((f, i) => {
        acousticPluck(0.18 + i * 0.055, f, 0.66, 0.16, clamp(x + (i - 1) * 0.22, -1, 1), 0.6, 1.2);
      });
      break;
    case 'build':
      // Heavy timber/stone base structure lock-in thud + uplifting architecture chord
      subPunch(0, 0.24, 132, 44, 0.30, x, 0.55);
      modalStrike(0.015, 240, [1, 1.98, 3.25], [0.20, 0.12, 0.07], 0.25, x, 1600, 0.7);
      foleySweep(0.02, 0.18, 'gravel', 1900, 620, 1.2, 0.18, x, 'bandpass', 0.55, 0.005);
      warmPad(0.14, 0.74, [261.63, 392.0, 523.25], 1850, 860, 0.16, x, 'triangle', 0.06, 1.25);
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        acousticPluck(0.14 + i * 0.05, f, 0.72, 0.16, clamp(x + (i - 1.5) * 0.18, -1, 1), 0.58, 1.2);
      });
      break;
    case 'pal':
      // Palworld Pal deploy: holographic pillar beam open + airy harp sparkle landing
      foleySweep(0, 0.34, 'pink', 420, 2800, 2.4, 0.24, x, 'bandpass', 1.05, 0.02);
      warmPad(0.04, 0.68, [392.0, 493.88, 587.33], 2100, 920, 0.17, x, 'triangle', 0.05, 1.25);
      [783.99, 987.77, 1174.66].forEach((f, i) => {
        acousticPluck(0.08 + i * 0.048, f, 0.65, 0.14, clamp(x + (i - 1) * 0.22, -1, 1), 0.6, 1.25);
        celestaBell(0.10 + i * 0.055, f, 0.58, 0.11, clamp(x - (i - 1) * 0.18, -1, 1), 1.35);
      });
      break;
    case 'recall':
      foleySweep(0, 0.34, 'pink', 2400, 420, 2.4, 0.22, x, 'bandpass', 1.0, 0.015);
      [987.77, 739.99, 523.25].forEach((f, i) => celestaBell(i * 0.05, f, 0.36, 0.095, x, 1.2));
      break;
    case 'palChirp': {
      // Archetype-aware organic dual-formant creature vocalizations across all 300 Pal species
      const sp = String(opts.speciesId || 'wool').toLowerCase();
      const h = hashString(sp);
      const isHeavy = /dragon|mammoth|anubis|shadow|rex|boss|king|golem|frost|jormun|grizz|jet/.test(sp);
      const isCute = /wool|chick|cat|lamb|peng|fox|spark|fluff|tanze|lifmunk|depresso/.test(sp);
      const f0 = isHeavy ? (115 + (h % 95)) : isCute ? (340 + (h % 210)) : (210 + (h % 240));
      const rise = isHeavy ? 0.78 : ((h >> 7) % 2 ? 1.26 : 0.84);
      const fm1 = isHeavy ? (380 + ((h >> 11) % 240)) : (540 + ((h >> 11) % 480));
      const fm2 = isHeavy ? (1050 + ((h >> 15) % 520)) : (1520 + ((h >> 15) % 1150));
      const d1 = isHeavy ? 0.28 : 0.17;
      const d2 = isHeavy ? 0.32 : 0.19;
      palVocal(0, d1, f0, f0 * rise, fm1, fm2, 0.25, x, isHeavy ? 0.28 : 0.18);
      palVocal(d1 * 0.82, d2, f0 * rise * 0.94, f0 * (rise > 1 ? 1.34 : 0.74), fm1 * 1.08, fm2 * 0.96, 0.20, x, isHeavy ? 0.25 : 0.16);
      break;
    }
    case 'bossEncounter':
      // Epic Palworld Alpha Boss reveal: deep Taiko/Timpani boom + cinematic low brass fifth + dark sanctum choir
      subPunch(0, 0.78, 96, 31, 0.42, 0, 0.95);
      foleySweep(0, 0.68, 'brown', 280, 72, 1.0, 0.32, 0, 'lowpass', 0.95, 0.012);
      warmPad(0.02, 1.48, [73.42, 110.0, 146.83, 174.61], 1120, 400, 0.32, 0, 'sawtooth', 0.14, 1.35);
      [293.66, 349.23, 440.0, 587.33].forEach((f, i) => {
        celestaBell(0.24 + i * 0.12, f, 0.88, 0.10, (i - 1.5) * 0.28, 1.45);
      });
      break;
    case 'bossDefeat':
      subPunch(0, 0.58, 110, 36, 0.34, 0, 0.9);
      warmPad(0.05, 1.65, [261.63, 329.63, 392.0, 523.25], 2300, 1080, 0.28, 0, 'sawtooth', 0.16, 1.4);
      [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) => {
        const pan = (i - 2.5) * 0.18;
        acousticPluck(0.06 + i * 0.068, f, 1.25, 0.20, pan, 0.65, 1.35);
        celestaBell(0.10 + i * 0.085, f, 1.0, 0.11, -pan * 0.5, 1.45);
      });
      break;
    case 'levelup':
      // Majestic Palworld level-up: harp glissando + shimmering brass/string bloom + luminous celesta crest
      warmPad(0.03, 1.28, [293.66, 369.99, 440.0, 587.33], 2150, 960, 0.23, 0, 'sawtooth', 0.12, 1.35);
      [587.33, 739.99, 880.0, 1174.66, 1479.98].forEach((f, i) => {
        const pan = (i - 2) * 0.18;
        acousticPluck(i * 0.048, f, 1.05, 0.19, pan, 0.62, 1.3);
        celestaBell(0.04 + i * 0.062, f, 0.88, 0.11, -pan * 0.5, 1.4);
      });
      break;
    case 'quest':
      warmPad(0, 0.72, [329.63, 440.0, 523.25], 1700, 820, 0.15, 0, 'triangle', 0.08, 1.2);
      [659.25, 880, 1318.5].forEach((f, i) => acousticPluck(i * 0.062, f, 0.78, 0.18, (i - 1) * 0.24, 0.6, 1.25));
      break;
    case 'work':
      modalStrike(0, 380, [1, 2.02, 3.2], [0.16, 0.10, 0.06], 0.24, x, 1800, 0.65);
      foleySweep(0, 0.09, 'gravel', 1650, 720, 1.5, 0.18, x, 'bandpass', 0.45, 0.005);
      break;
    case 'ui':
    default:
      // Warm tactile Palworld menu wood-glass click (zero retro digital beep)
      modalStrike(0, 580, [1, 2.05], [0.12, 0.065], 0.20, x, 2400, 0.65);
      celestaBell(0.008, 1046.5, 0.18, 0.085, x, 0.85);
      break;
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
  let bus = null;
  let analyser = null;
  let bgmGain = null;
  let ambGain = null;
  let banks = null;

  let enabled = initialOptions.sound !== false;
  let bgmEnabled = initialOptions.bgm !== undefined ? Boolean(initialOptions.bgm) : (stored?.master?.bgm !== false);
  let volume = clamp(Number(initialOptions.sfxVolume ?? stored?.master?.volume ?? 0.78), 0, 1);
  let power = clamp(Number(initialOptions.power ?? stored?.master?.power ?? 1.0), 0.3, 1.5);
  let pitchRandom = clamp(Number(initialOptions.random ?? stored?.master?.random ?? 0.06), 0, 0.25);
  let reverbAmount = clamp(Number(initialOptions.reverb ?? stored?.master?.reverb ?? 0.28), 0, 0.70);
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
      banks = createNoiseBanks(ac);
      bus = buildMasterChain(ac, { enabled, volume, reverbAmount });

      analyser = ac.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.80;

      bus.compressor.connect(analyser);
      analyser.connect(ac.destination);

      bgmGain = ac.createGain();
      bgmGain.gain.value = 0.0001;
      bgmGain.connect(bus.dry);
      const bgmVerbSend = ac.createGain();
      bgmVerbSend.gain.value = 0.85;
      bgmGain.connect(bgmVerbSend);
      bgmVerbSend.connect(bus.verb);

      ambGain = ac.createGain();
      ambGain.gain.value = 0.0001;
      ambGain.connect(bus.dry);

      syncMix();
      startAmbienceBed();
      return true;
    } catch {
      ac = null;
      return false;
    }
  }

  function syncMix() {
    if (!ac || !bus) return;
    const t = ac.currentTime;
    bus.master.gain.setTargetAtTime(enabled ? volume : 0, t, 0.025);
    bus.dry.gain.setTargetAtTime(1, t, 0.02);
    bus.wet.gain.setTargetAtTime(reverbAmount, t, 0.02);
    if (bgmGain) bgmGain.gain.setTargetAtTime(enabled && bgmEnabled ? 0.30 : 0.0001, t, 0.22);
    if (ambGain) ambGain.gain.setTargetAtTime(enabled && bgmEnabled ? 0.20 : 0.0001, t, 0.28);
  }

  function startAmbienceBed() {
    if (!ac || ambStarted || !banks) return;
    ambStarted = true;
    try {
      // Smooth warm ocean surf + meadow breeze using pink & brown noise (zero hiss!)
      const surf = ac.createBufferSource();
      surf.buffer = banks.pink; surf.loop = true;
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 0.7;

      const lfo = ac.createOscillator();
      lfo.type = 'sine'; lfo.frequency.value = 0.12;
      const lfoG = ac.createGain(); lfoG.gain.value = 180;
      lfo.connect(lfoG); lfoG.connect(lp.frequency);

      const bedGain = ac.createGain(); bedGain.gain.value = 0.16;
      surf.connect(lp); lp.connect(bedGain); bedGain.connect(ambGain);
      surf.start(); lfo.start();
      ambNodes = { surf, lfo, lp, bedGain };
    } catch {}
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
      dry: bus.dry,
      verb: bus.verb,
      banks,
      power,
      pitchRandom,
      onVoiceStart: () => { activeVoices++; },
      onVoiceEnd: () => { activeVoices = Math.max(0, activeVoices - 1); },
    }, { ...opts, cueOverride });
    return true;
  }

  /** Play modern acoustic 4-layer custom synth recipe (Warm Sub + Filtered Pad + Organic Foley + Acoustic Harp/Celesta). */
  function playSynthSpec(spec, opts = {}) {
    if (!enabled || !spec) return false;
    stats.lastCue = spec.name || 'customSynth';
    stats.played++;
    if (!ensure()) return true;

    const t = ac.currentTime + 0.006;
    const pan = clamp(Number(opts.x ?? 0), -1, 1);
    const inten = clamp(Number(opts.intensity ?? 1), 0.08, 1.5) * power;

    const attachOut = (node, st, dur, vol, p = pan, atk = 0.012, send = 0.9) => {
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(Math.max(0.0003, vol * inten), st + Math.min(dur * 0.4, atk));
      g.gain.exponentialRampToValueAtTime(0.0001, st + Math.max(0.04, dur));
      if (typeof ac.createStereoPanner === 'function') {
        const sp = ac.createStereoPanner(); sp.pan.value = clamp(p, -1, 1);
        node.connect(sp); sp.connect(g);
      } else node.connect(g);
      g.connect(bus.dry);
      const sg = ac.createGain(); sg.gain.value = send;
      g.connect(sg); sg.connect(bus.verb);
    };

    // Layer 1: Warm Sub / Filtered Body Tone (always low-pass tamed, never 8-bit!)
    if (spec.tone1?.enabled) {
      const l = spec.tone1, st = t + Number(l.delay || 0), dur = Math.max(0.06, Number(l.dur || 0.28));
      const o = ac.createOscillator();
      o.type = l.type === 'square' ? 'triangle' : (l.type || 'sine');
      o.frequency.setValueAtTime(clamp(Number(l.f1 || 160), 28, 3000), st);
      o.frequency.exponentialRampToValueAtTime(clamp(Number(l.f2 || 62), 26, 3000), st + dur);
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.value = clamp(Number(l.cutoff || 1600), 180, 9000);
      o.connect(lp);
      attachOut(lp, st, dur, Number(l.vol || 0.22), pan, 0.008, 0.65);
      activeVoices++; o.onended = () => { activeVoices = Math.max(0, activeVoices - 1); };
      o.start(st); o.stop(st + dur + 0.04);
    }

    // Layer 2: Lush Filtered Harmonic Shimmer / Pad
    if (spec.tone2?.enabled) {
      const l = spec.tone2, st = t + Number(l.delay || 0.05), dur = Math.max(0.1, Number(l.dur || 0.45));
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.setValueAtTime(clamp(Number(l.cutoff || 2400), 250, 9500), st);
      lp.frequency.exponentialRampToValueAtTime(clamp(Number(l.cutoff || 2400) * 0.45, 220, 4800), st + dur);
      attachOut(lp, st, dur, Number(l.vol || 0.16), pan, 0.035, 1.15);
      [-6, 6].forEach(cents => {
        const o = ac.createOscillator();
        o.type = l.type === 'square' ? 'triangle' : (l.type || 'sawtooth');
        o.frequency.setValueAtTime(clamp(Number(l.f1 || 392), 40, 3600), st);
        o.frequency.exponentialRampToValueAtTime(clamp(Number(l.f2 || 523), 40, 3600), st + dur);
        o.detune.value = cents;
        o.connect(lp);
        activeVoices++; o.onended = () => { activeVoices = Math.max(0, activeVoices - 1); };
        o.start(st); o.stop(st + dur + 0.05);
      });
    }

    // Layer 3: Organic Pink/Brown/Crackle Foley Sweep
    if (spec.noise?.enabled) {
      const n = spec.noise, st = t + Number(n.delay || 0), dur = Math.max(0.05, Number(n.dur || 0.24));
      const buf = banks[n.bank || 'pink'] || banks.pink;
      const src = ac.createBufferSource(); src.buffer = buf;
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(clamp(Number(n.hp || 600), 60, 12000), st);
      bp.frequency.exponentialRampToValueAtTime(clamp(Number(n.lp || 2600), 120, 14000), st + dur);
      src.connect(bp);
      attachOut(bp, st, dur, Number(n.vol || 0.20), pan, 0.012, 0.85);
      activeVoices++; src.onended = () => { activeVoices = Math.max(0, activeVoices - 1); };
      src.start(st, rand(0, Math.max(0.01, buf.duration - dur - 0.04)), dur + 0.03);
    }

    // Layer 4: Karplus-Strong Acoustic Harp / Celesta Arpeggio
    if (spec.chime?.enabled && Array.isArray(spec.chime.notes)) {
      const c = spec.chime;
      c.notes.forEach((f, i) => {
        const st = t + i * Number(c.step || 0.085);
        const dur = Math.max(0.25, Number(c.dur || 0.65));
        const p = clamp(pan + (i % 2 ? 0.22 : -0.22), -1, 1);
        const pBuf = createPluckBuffer(ac, Number(f), dur, 0.58, 100 + i * 17);
        const src = ac.createBufferSource(); src.buffer = pBuf;
        attachOut(src, st, dur, Number(c.vol || 0.16), p, 0.005, 1.25);
        activeVoices++; src.onended = () => { activeVoices = Math.max(0, activeVoices - 1); };
        src.start(st);
      });
    }
    return true;
  }

  /** Offline render & acoustic PCM quality meter (RMS dBFS, peak headroom, stereo width, 44.1kHz WAV Blob). */
  async function analyzeCueOffline(name, opts = {}) {
    const Offline = typeof window !== 'undefined' && (window.OfflineAudioContext || window.webkitOfflineAudioContext);
    if (!Offline) return null;
    const meta = SFX_CATALOG.find(c => c.id === name);
    const cueOverride = opts.cueOverride ?? cueOverrides[name] ?? {};
    const decayScale = clamp(Number(cueOverride.decay ?? 1), 0.35, 2.5);
    const duration = clamp((meta?.dur || 0.9) * decayScale + 1.05, 0.8, 4.5);
    const sampleRate = 44100;
    const offline = new Offline(2, Math.ceil(sampleRate * duration), sampleRate);

    const offBanks = createNoiseBanks(offline);
    const offBus = buildMasterChain(offline, { enabled: true, volume, reverbAmount });
    offBus.compressor.connect(offline.destination);

    scheduleCueOnGraph(offline, name, {
      dry: offBus.dry,
      verb: offBus.verb,
      banks: offBanks,
      power,
      pitchRandom: 0,
    }, { ...opts, cueOverride, startTime: 0.02, deterministic: true });

    const rendered = await offline.startRendering();
    const L = rendered.getChannelData(0);
    const R = rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : L;
    let sumSq = 0, peak = 0, diffSq = 0;
    const n = L.length;
    for (let i = 0; i < n; i++) {
      const a = L[i], b = R[i];
      sumSq += (a * a + b * b) * 0.5;
      const d = a - b;
      diffSq += d * d;
      const m = Math.max(Math.abs(a), Math.abs(b));
      if (m > peak) peak = m;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, n));
    const rmsDb = rms > 1e-6 ? 20 * Math.log10(rms) : -120;
    const stereoDiff = Math.sqrt(diffSq / Math.max(1, n));
    const wavBlob = encodeWavStereo(rendered);
    return {
      ok: rms > 0.002 && peak <= 0.999 && wavBlob.size > 44,
      cue: name,
      rmsDb: Number(rmsDb.toFixed(2)),
      peak: Number(peak.toFixed(4)),
      clipped: peak >= 0.998,
      stereoDiff: Number(stereoDiff.toFixed(5)),
      duration: Number(duration.toFixed(2)),
      wavSize: wavBlob.size,
      wavBlob,
    };
  }

  /** Offline render any cue through the v3.0 Acoustic Remaster mastering chain to a 44.1kHz stereo WAV Blob. */
  async function renderCueToWav(name, opts = {}) {
    const res = await analyzeCueOffline(name, opts);
    return res ? res.wavBlob : null;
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

  // Modern Orchestral / Acoustic Exploration & Cinematic Boss BGM
  const EXPLORE_CHORDS = [
    [130.81, 196.0, 246.94, 329.63], // Cmaj7 warm low voicing
    [110.0, 164.81, 196.0, 261.63],  // Am7
    [87.31, 130.81, 164.81, 220.0],  // Fmaj7
    [98.0, 146.83, 196.0, 246.94],   // G6
  ];
  const EXPLORE_HARP = [523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 493.88, 392.0];
  const BOSS_STRINGS = [
    [73.42, 110.0, 146.83, 174.61],  // Dm
    [65.41, 98.0, 130.81, 155.56],   // Cm
    [58.27, 87.31, 116.54, 146.83],  // Bb
    [55.0, 82.41, 110.0, 138.59],    // A7
  ];

  function bgmWarmString(t, dur, freqs, cutoff, vol) {
    const lp1 = ac.createBiquadFilter(); lp1.type = 'lowpass'; lp1.frequency.value = cutoff; lp1.Q.value = 0.7;
    const lp2 = ac.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = cutoff * 1.15; lp2.Q.value = 0.7;
    lp1.connect(lp2);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.55, dur * 0.32));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    lp2.connect(g); g.connect(bgmGain);
    freqs.forEach((f, i) => {
      [-6.5, 6.5].forEach((cents, side) => {
        const o = ac.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(f, t);
        o.detune.value = cents + (i % 2 ? 2 : -2);
        const og = ac.createGain(); og.gain.value = 0.22 / freqs.length;
        if (typeof ac.createStereoPanner === 'function') {
          const sp = ac.createStereoPanner();
          sp.pan.value = side ? 0.42 : -0.42;
          o.connect(og); og.connect(sp); sp.connect(lp1);
        } else {
          o.connect(og); og.connect(lp1);
        }
        activeVoices++; o.onended = () => { activeVoices = Math.max(0, activeVoices - 1); };
        o.start(t); o.stop(t + dur + 0.06);
      });
    });
  }

  function bgmFlute(t, freq, dur, vol, pan) {
    const o = ac.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(freq * 0.992, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.08);
    const lfo = ac.createOscillator(); lfo.frequency.value = 5.2;
    const lg = ac.createGain(); lg.gain.value = freq * 0.011;
    lfo.connect(lg); lg.connect(o.frequency);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.14);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (typeof ac.createStereoPanner === 'function') {
      const sp = ac.createStereoPanner(); sp.pan.value = clamp(pan, -0.7, 0.7);
      o.connect(sp); sp.connect(g);
    } else o.connect(g);
    g.connect(bgmGain);
    activeVoices++; o.onended = () => { activeVoices = Math.max(0, activeVoices - 1); };
    lfo.start(t); lfo.stop(t + dur + 0.04);
    o.start(t); o.stop(t + dur + 0.04);
    // Soft breathy woodwind air
    if (banks?.pink) {
      const air = ac.createBufferSource(); air.buffer = banks.pink;
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq * 2.1; bp.Q.value = 4.5;
      const ag = ac.createGain();
      ag.gain.setValueAtTime(0.0001, t);
      ag.gain.linearRampToValueAtTime(vol * 0.24, t + 0.12);
      ag.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.85);
      air.connect(bp); bp.connect(ag); ag.connect(bgmGain);
      air.start(t, rand(0, 1.0), dur);
    }
  }

  function bgmHarp(t, freq, dur, vol, pan) {
    const pBuf = createPluckBuffer(ac, freq, dur, 0.52, Math.round(freq));
    const src = ac.createBufferSource(); src.buffer = pBuf;
    const g = ac.createGain(); g.gain.value = vol;
    if (typeof ac.createStereoPanner === 'function') {
      const sp = ac.createStereoPanner(); sp.pan.value = clamp(pan, -0.7, 0.7);
      src.connect(sp); sp.connect(g);
    } else src.connect(g);
    g.connect(bgmGain);
    activeVoices++; src.onended = () => { activeVoices = Math.max(0, activeVoices - 1); };
    src.start(t);
  }

  function bgmTaiko(t, vol) {
    const o = ac.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(102, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.24);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    o.connect(g); g.connect(bgmGain);
    activeVoices++; o.onended = () => { activeVoices = Math.max(0, activeVoices - 1); };
    o.start(t); o.stop(t + 0.30);
  }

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
      ambNodes.bedGain.gain.setTargetAtTime(0.11 + nearCoastFactor * 0.16 + night * 0.04, ac.currentTime, 0.35);
      ambNodes.lp.frequency.setTargetAtTime(300 + nearCoastFactor * 260 - night * 80, ac.currentTime, 0.35);
    }

    const stepDur = bgmMode === 'boss' ? 0.36 : 0.88;
    bgmClock += dt;
    if (bgmClock < stepDur) return;
    bgmClock -= stepDur;

    const t = ac.currentTime + 0.01;
    if (bgmMode === 'boss') {
      const bar = Math.floor(bgmStep / 4) % BOSS_STRINGS.length;
      const beat = bgmStep % 4;
      if (beat === 0) bgmWarmString(t, 1.55, BOSS_STRINGS[bar], 680, 0.24);
      if (beat === 0 || beat === 2 || beat === 3) bgmTaiko(t, beat === 0 ? 0.26 : 0.16);
      if (beat === 0 || beat === 2) {
        const f = BOSS_STRINGS[bar][beat === 0 ? 2 : 3] * 2;
        bgmHarp(t, f, 0.55, 0.11, beat === 0 ? -0.35 : 0.35);
      }
    } else {
      const bar = Math.floor(bgmStep / 4) % EXPLORE_CHORDS.length;
      const beat = bgmStep % 4;
      const night = (timeOfDay < 0.22 || timeOfDay > 0.78);
      if (beat === 0) {
        bgmWarmString(t, 3.6, EXPLORE_CHORDS[bar], night ? 520 : 880, 0.18);
      }
      if (beat === 0 || beat === 2 || (beat === 3 && Math.random() < 0.45)) {
        const note = EXPLORE_HARP[(bgmStep + bar) % EXPLORE_HARP.length] * (night ? 0.5 : 1);
        bgmHarp(t, note, 1.25, 0.14, rand(-0.45, 0.45));
      }
      // Subtle open-world flute motif & organic nature accent
      if (beat === 1 && Math.random() < 0.38) {
        if (!night) {
          const flNote = EXPLORE_HARP[(bar * 2 + 1) % EXPLORE_HARP.length];
          bgmFlute(t, flNote, 1.35, 0.075, rand(-0.35, 0.35));
        } else {
          bgmHarp(t, rand(1100, 1480), 0.8, 0.04, rand(-0.65, 0.65));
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
    if (next.reverb !== undefined) reverbAmount = clamp(Number(next.reverb), 0, 0.70);
    if (next.power !== undefined) power = clamp(Number(next.power), 0.3, 1.5);
    if (next.random !== undefined) pitchRandom = clamp(Number(next.random), 0, 0.25);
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
    analyzeCueOffline,
    update,
    configure,
    setCueOverride,
    getCueOverrides: () => ({ ...cueOverrides }),
    getAnalyser: () => analyser,
    unlock: () => ensure(),
    stop: () => { enabled = false; syncMix(); },
    resume: () => { enabled = true; ensure(); syncMix(); },
    settings: () => ({ sound: enabled, bgm: bgmEnabled, volume, power, random: pitchRandom, reverb: reverbAmount }),
    getStats: () => ({ ...stats, activeVoices, bgmMode, ready: Boolean(ac), cueCount: SFX_CATALOG.length, engineVersion: '3.0-acoustic-remaster' }),
    catalog: SFX_CATALOG,
  };

  if (typeof window !== 'undefined') window.PalSFX = api;
  return api;
}
