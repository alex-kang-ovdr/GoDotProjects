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
import { loadSfxOverrides, defaultBgmMix } from './studio-store.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);

export const BGM_TRACKS = Object.freeze([
  { id: 'zelda', icon: '🎼', name: '최신 젤다풍 (BotW/TotK)', desc: 'D-Lydian 인상파 펠트 피아노 · 목관 플루트 · 하늘 유리 공명 · 가디언 보스 피아노' },
  { id: 'windrise-orchestra', icon: '🌿', name: '바람의 군도 오케스트라 (v3.0)', desc: '기존 v3.0 Cmaj7-Am7-Fmaj7-G6 따뜻한 스트링 · 하프 · 플루트 & Dm 타이코 보스전' },
  { id: 'windrise-classic', icon: '🏝', name: '바람의 군도 오리지널 (v1/v2)', desc: '초기 오리지널 Cmaj7 선율 · 낮 새소리/밤 귀뚜라미 & 클래식 A단조 보스 테마' },
]);

export const BGM_INSTRUMENTS = Object.freeze([
  // 12 Melodic / Harmonic Acoustic Voices
  { id: 'feltPiano', kind: 'melodic', icon: '🎹', name: '펠트 그랜드 피아노' },
  { id: 'celesta', kind: 'melodic', icon: '🔔', name: '오르골 · 첼레스타' },
  { id: 'harp', kind: 'melodic', icon: '🎼', name: '콘서트 하프' },
  { id: 'acousticGuitar', kind: 'melodic', icon: '🎸', name: '나일론 어쿠스틱 기타' },
  { id: 'marimba', kind: 'melodic', icon: '🪵', name: '어쿠스틱 마림바' },
  { id: 'strings', kind: 'melodic', icon: '🎻', name: '쳄버 현악 앙상블' },
  { id: 'flute', kind: 'melodic', icon: '🪈', name: '대나무 목관 플루트' },
  { id: 'ocarina', kind: 'melodic', icon: '🏺', name: '오카리나 (젤다풍)' },
  { id: 'glass', kind: 'melodic', icon: '✨', name: '유리 하모닉 (조나우)' },
  { id: 'violin', kind: 'melodic', icon: '🎻', name: '솔로 바이올린 · 해금' },
  { id: 'frenchHorn', kind: 'melodic', icon: '📯', name: '프렌치 호른 (웜 브라스)' },
  { id: 'choir', kind: 'melodic', icon: '🕊', name: '에테리얼 합창 패드' },
  // 4 Percussion Voices
  { id: 'taiko', kind: 'perc', icon: '🥁', name: '콘서트 타이코 · 림' },
  { id: 'timpani', kind: 'perc', icon: '🪘', name: '오케스트라 팀파니' },
  { id: 'handDrum', kind: 'perc', icon: '🪘', name: '우드 젬베 · 카혼' },
  { id: 'shakerChime', kind: 'perc', icon: '🎐', name: '윈드차임 · 소프트 셰이커' },
]);

export const BGM_SCENES = Object.freeze([
  { id: 'day', icon: '☀', name: '낮 초원 · 바람의 군도', subtitle: 'BotW풍 인상파 펠트 피아노 + 목관 플루트 + 하프', color: '#8be8b8' },
  { id: 'sunset', icon: '🌅', name: '황금 노을 · 석양의 현악', subtitle: '노스탤직 첼로·현악 스웰 + 서정적 피아노 & 솔로 바이올린', color: '#ffbe78' },
  { id: 'night', icon: '🌙', name: '별빛 야간 · 고요한 야상곡', subtitle: '투명한 고음 야상곡 피아노 + 글래스 하모닉 + 별빛 하프', color: '#9ab8ff' },
  { id: 'sky', icon: '☁', name: '하늘 섬 · 고대 유적', subtitle: 'TotK풍 E-Lydian 글래스 공명 + 몽환 하프 + 하늘 플루트', color: '#7eeeff' },
  { id: 'boss', icon: '⚔', name: '알파 보스전 · 격정 피아노', subtitle: '가디언/보스풍 스타카토 피아노 오스티나토 + 타이코 + 격정 현악', color: '#ff8a9e' },
]);

export const BGM_LAYERS = Object.freeze([
  { id: 'piano', kind: 'melodic', defaultInst: 'feltPiano', icon: '🎹', name: '피아노 · 주선율', desc: '메인 선율 · 보스 오스티나토', color: '#ffe08a' },
  { id: 'strings', kind: 'melodic', defaultInst: 'strings', icon: '🎻', name: '현악 · 코드 패드', desc: '24dB 첼로 · 비올라 · 화음 스웰', color: '#f7a278' },
  { id: 'flute', kind: 'melodic', defaultInst: 'flute', icon: '🪈', name: '목관 · 플루트', desc: '오픈월드 숨소리 관악 선율', color: '#8ef0c0' },
  { id: 'harp', kind: 'melodic', defaultInst: 'harp', icon: '🎼', name: '하프 · 아르페지오', desc: '물리 발현 현악 글리산도', color: '#8ee6ff' },
  { id: 'glass', kind: 'melodic', defaultInst: 'glass', icon: '✨', name: '유리 · 쉬머', desc: '하늘 섬 · 조나우 하모닉 공명', color: '#c4b8ff' },
  { id: 'violin', kind: 'melodic', defaultInst: 'violin', icon: '🎻', name: '솔로 · 카운터', desc: '노을 · 보스전 서정 솔로 라인', color: '#ff96b8' },
  { id: 'perc', kind: 'perc', defaultInst: 'taiko', icon: '🥁', name: '타악 · 리듬', desc: '콘서트 타이코 · 팀파니 · 림', color: '#ffb870' },
]);

export const BGM_EQ_BANDS = Object.freeze([
  { id: 'sub', label: '80Hz', name: '저음 · 타이코', type: 'lowshelf', freq: 80, q: 0.7 },
  { id: 'lowMid', label: '280Hz', name: '온기 · 첼로', type: 'peaking', freq: 280, q: 1.0 },
  { id: 'mid', label: '1.0kHz', name: '피아노 · 플루트', type: 'peaking', freq: 1000, q: 1.0 },
  { id: 'presence', label: '3.2kHz', name: '하프 · 명료도', type: 'peaking', freq: 3200, q: 1.1 },
  { id: 'air', label: '9.0kHz', name: '공기감 · 유리', type: 'highshelf', freq: 9000, q: 0.7 },
]);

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

/** Lush long 2.9s Stereo Concert-Hall / Open-Valley Impulse Response dedicated to BGM spatial depth. */
function createBgmHallIR(ctx, seconds = 2.9) {
  const sr = ctx.sampleRate;
  const len = Math.round(sr * seconds);
  const ir = ctx.createBuffer(2, len, sr);
  const rnd = makeSeededRand(551923);
  const earlyTaps = [0.018, 0.029, 0.043, 0.061, 0.083, 0.112, 0.145];

  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let lp1 = 0, lp2 = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const frac = i / len;
      // Silky bloom onset (zero metallic ping) + smooth exponential velvet tail
      const env = Math.pow(1 - frac, 2.35) * (1 - Math.exp(-t * 24));
      // Progressive dark air-absorption damping across tail (concert-hall warmth)
      const alpha = clamp(0.32 - frac * 0.27, 0.045, 0.34);
      const raw = rnd(-1, 1) * env * 0.22;
      lp1 += alpha * (raw - lp1);
      lp2 += (alpha * 0.85) * (lp1 - lp2);
      d[i] = lp2;
    }
    // Decorrelated L/R early room reflections create effortless 3D enveloping depth
    earlyTaps.forEach((tapSec, idx) => {
      const offsetSec = tapSec + (c ? 0.0041 * (idx + 1) : 0.0013 * idx);
      const pos = Math.round(offsetSec * sr);
      if (pos > 2 && pos < len - 3) {
        const g = (idx % 2 ? 0.11 : -0.10) * Math.pow(0.81, idx);
        d[pos - 1] += g * 0.35;
        d[pos] += g;
        d[pos + 1] += g * 0.35;
      }
    });
  }
  return ir;
}

const _pluckCacheByCtx = new WeakMap();

/** Physical Karplus-Strong plucked acoustic string buffer (harp / lute / bow twang) with per-context LRU cache. */
function createPluckBuffer(ctx, freq, duration = 0.85, brightness = 0.62, seed = 42) {
  let cache = _pluckCacheByCtx.get(ctx);
  if (!cache) {
    cache = new Map();
    _pluckCacheByCtx.set(ctx, cache);
  }
  const key = `${Math.round(clamp(freq, 55, 4200) * 2)}:${Math.round(duration * 10)}:${Math.round(brightness * 20)}`;
  const cached = cache.get(key);
  if (cached) return cached;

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
  if (cache.size >= 72) {
    const firstKey = cache.keys().next().value;
    if (firstKey !== undefined) cache.delete(firstKey);
  }
  cache.set(key, buf);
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

  // Shared clean summing output node (SFX passes through punchy master chain; BGM enters clean without SFX saturation)
  const finalOut = ctx.createGain();
  finalOut.gain.value = 1.0;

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
  ceiling.connect(finalOut);

  return { master, dry, wet, verb, compressor: finalOut, sfxCeiling: ceiling, finalOut };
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
  let bgmBus = null;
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

  function normalizeBgmMix(raw) {
    const def = defaultBgmMix();
    const layers = {};
    const validInstByKind = {
      melodic: new Set(BGM_INSTRUMENTS.filter(i => i.kind === 'melodic').map(i => i.id)),
      perc: new Set(BGM_INSTRUMENTS.filter(i => i.kind === 'perc').map(i => i.id)),
    };
    for (const l of BGM_LAYERS) {
      const ov = raw?.layers?.[l.id];
      const allowed = validInstByKind[l.kind];
      const inst = typeof ov?.instrument === 'string' && allowed.has(ov.instrument) ? ov.instrument : l.defaultInst;
      layers[l.id] = {
        enabled: ov?.enabled !== undefined ? Boolean(ov.enabled) : def.layers[l.id].enabled,
        solo: ov?.solo !== undefined ? Boolean(ov.solo) : false,
        gain: Number.isFinite(Number(ov?.gain)) ? clamp(Number(ov.gain), 0, 1.8) : def.layers[l.id].gain,
        instrument: inst,
      };
    }
    const bands = {};
    for (const b of BGM_EQ_BANDS) {
      const v = Number(raw?.eq?.bands?.[b.id]);
      bands[b.id] = Number.isFinite(v) ? clamp(v, -12, 12) : def.eq.bands[b.id];
    }
    const sp = raw?.space || {};
    const validTracks = new Set(BGM_TRACKS.map(t => t.id));
    return {
      track: validTracks.has(raw?.track) ? raw.track : def.track,
      natureAccents: raw?.natureAccents !== undefined ? Boolean(raw.natureAccents) : def.natureAccents,
      layers,
      eq: {
        enabled: raw?.eq?.enabled !== undefined ? Boolean(raw.eq.enabled) : def.eq.enabled,
        bands,
      },
      space: {
        reverb: Number.isFinite(Number(sp.reverb)) ? clamp(Number(sp.reverb), 0, 1.0) : def.space.reverb,
        preDelayMs: Number.isFinite(Number(sp.preDelayMs)) ? clamp(Number(sp.preDelayMs), 0, 80) : def.space.preDelayMs,
        width: Number.isFinite(Number(sp.width)) ? clamp(Number(sp.width), 0, 1.5) : def.space.width,
        warmth: Number.isFinite(Number(sp.warmth)) ? clamp(Number(sp.warmth), 0, 1.0) : def.space.warmth,
      },
    };
  }

  let bgmMix = normalizeBgmMix(initialOptions.bgmMix || stored?.bgmMix);

  function computeStemGain(mix, layerId) {
    const anySolo = BGM_LAYERS.some(l => Boolean(mix.layers[l.id]?.solo));
    const st = mix.layers[layerId];
    if (!st) return 1;
    if (anySolo) return st.solo ? st.gain : 0;
    return st.enabled ? st.gain : 0;
  }

  /**
   * Pro Sound Director Clean Orchestral BGM Bus (COMPLETELY bypasses SFX waveshaper distortion!):
   *   7 Stems (Near/Mid/Far hall sends) -> Orchestral Glue Compressor
   *   -> [Dry + Pre-Delay + 2.9s Stereo Concert Hall + Diffuse Horizon Echo]
   *   -> 5-Band Studio EQ -> Anti-Fatigue Velvet Stage -> True Mid/Side Width -> Ceiling Limiter
   */
  function buildBgmBus(ctx, mix, cleanDest, initialGain = 0.0001) {
    const sp = mix.space;

    const outGain = ctx.createGain();
    outGain.gain.value = initialGain;
    outGain.connect(cleanDest);

    // Transparent safety ceiling limiter (prevents any clip while preserving lush acoustic clarity)
    const bgmCeiling = ctx.createDynamicsCompressor();
    bgmCeiling.threshold.value = -5;
    bgmCeiling.knee.value = 12;
    bgmCeiling.ratio.value = 8;
    bgmCeiling.attack.value = 0.004;
    bgmCeiling.release.value = 0.14;
    bgmCeiling.connect(outGain);

    // True Mid/Side Stereo Width Matrix (OutL = L*(0.5+0.5w) + R*(0.5-0.5w))
    const widthIn = ctx.createGain();
    const widthNodes = {};
    if (typeof ctx.createChannelSplitter === 'function' && typeof ctx.createChannelMerger === 'function') {
      const split = ctx.createChannelSplitter(2);
      const merge = ctx.createChannelMerger(2);
      const sameCoeff = 0.5 + 0.5 * sp.width;
      const crossCoeff = 0.5 - 0.5 * sp.width;
      const gLL = ctx.createGain(); gLL.gain.value = sameCoeff;
      const gRR = ctx.createGain(); gRR.gain.value = sameCoeff;
      const gLR = ctx.createGain(); gLR.gain.value = crossCoeff;
      const gRL = ctx.createGain(); gRL.gain.value = crossCoeff;
      widthIn.connect(split);
      split.connect(gLL, 0); gLL.connect(merge, 0, 0);
      split.connect(gRL, 1); gRL.connect(merge, 0, 0);
      split.connect(gRR, 1); gRR.connect(merge, 0, 1);
      split.connect(gLR, 0); gLR.connect(merge, 0, 1);
      merge.connect(bgmCeiling);
      Object.assign(widthNodes, { gLL, gRR, gLR, gRL });
    } else {
      widthIn.connect(bgmCeiling);
    }

    // Ear-Comfort Anti-Fatigue De-Harshing Stage (tames 3.1kHz ear-fatigue zone & silk-rolls highs)
    const silkLpf = ctx.createBiquadFilter();
    silkLpf.type = 'lowpass';
    silkLpf.frequency.value = clamp(14800 - sp.warmth * 9600, 4200, 15500);
    silkLpf.Q.value = 0.65;
    silkLpf.connect(widthIn);

    const antiFatigue = ctx.createBiquadFilter();
    antiFatigue.type = 'peaking';
    antiFatigue.frequency.value = 3100;
    antiFatigue.Q.value = 0.85;
    antiFatigue.gain.value = -(sp.warmth * 3.8);
    antiFatigue.connect(silkLpf);

    // 5-Band Studio BGM Equalizer chain (shapes BOTH dry instruments & 2.9s hall tail cleanly!)
    const eqFilters = {};
    let eqHead = antiFatigue;
    for (let i = BGM_EQ_BANDS.length - 1; i >= 0; i--) {
      const b = BGM_EQ_BANDS[i];
      const f = ctx.createBiquadFilter();
      f.type = b.type;
      f.frequency.value = b.freq;
      f.Q.value = b.q;
      f.gain.value = mix.eq.enabled ? (mix.eq.bands[b.id] || 0) : 0;
      f.connect(eqHead);
      eqHead = f;
      eqFilters[b.id] = f;
    }

    // Dedicated 2.9s Stereo Concert Hall + Pre-Delay + Diffuse Horizon Stereo Echo
    const dryGain = ctx.createGain();
    dryGain.gain.value = 1.0 - sp.reverb * 0.28;
    dryGain.connect(eqHead);

    const preDelay = ctx.createDelay(0.15);
    preDelay.delayTime.value = clamp(sp.preDelayMs / 1000, 0, 0.08);

    const hallVerb = ctx.createConvolver();
    hallVerb.buffer = createBgmHallIR(ctx, 2.9);

    const wetHpf = ctx.createBiquadFilter();
    wetHpf.type = 'highpass';
    wetHpf.frequency.value = 155;
    wetHpf.Q.value = 0.7;

    const wetLpf = ctx.createBiquadFilter();
    wetLpf.type = 'lowpass';
    wetLpf.frequency.value = clamp(5600 - sp.warmth * 2200, 2600, 6200);
    wetLpf.Q.value = 0.7;

    const wetGain = ctx.createGain();
    wetGain.gain.value = sp.reverb * 1.65;

    preDelay.connect(hallVerb);
    hallVerb.connect(wetHpf);
    wetHpf.connect(wetLpf);
    wetLpf.connect(wetGain);
    wetGain.connect(eqHead);

    // Subtle Diffuse Horizon Stereo Echo (L 210ms / R 305ms dark-filtered bloom into concert hall)
    const echoSend = ctx.createGain();
    echoSend.gain.value = sp.reverb * 0.19;
    const echoLpf = ctx.createBiquadFilter();
    echoLpf.type = 'lowpass';
    echoLpf.frequency.value = 1500;
    const echoL = ctx.createDelay(0.5); echoL.delayTime.value = 0.21;
    const echoR = ctx.createDelay(0.5); echoR.delayTime.value = 0.305;
    preDelay.connect(echoSend);
    echoSend.connect(echoLpf);
    echoLpf.connect(echoL);
    echoLpf.connect(echoR);
    if (typeof ctx.createStereoPanner === 'function') {
      const pL = ctx.createStereoPanner(); pL.pan.value = -0.62;
      const pR = ctx.createStereoPanner(); pR.pan.value = 0.62;
      echoL.connect(pL); pL.connect(hallVerb);
      echoR.connect(pR); pR.connect(hallVerb);
    } else {
      echoL.connect(hallVerb);
      echoR.connect(hallVerb);
    }

    // Pro Orchestral Velvet Glue Compressor (gently levels peaks so NO note ever jumps out!)
    const glueComp = ctx.createDynamicsCompressor();
    glueComp.threshold.value = -22;
    glueComp.knee.value = 26;
    glueComp.ratio.value = 2.4;
    glueComp.attack.value = 0.022;
    glueComp.release.value = 0.34;
    glueComp.connect(dryGain);
    glueComp.connect(preDelay);

    // 7 Independent Instrument Stem Gain Buses + subtle Near/Mid/Far hall depth staging
    const farDepthBoost = { piano: 0, strings: 0.14, flute: 0.28, harp: 0.22, glass: 0.36, violin: 0.18, perc: 0.08 };
    const stems = {};
    for (const l of BGM_LAYERS) {
      const g = ctx.createGain();
      g.gain.value = computeStemGain(mix, l.id);
      g.connect(glueComp);
      const extraDepth = farDepthBoost[l.id] || 0;
      if (extraDepth > 0) {
        const ds = ctx.createGain();
        ds.gain.value = extraDepth;
        g.connect(ds);
        ds.connect(preDelay);
      }
      stems[l.id] = g;
    }

    return {
      outGain,
      stems,
      eqFilters,
      eqInput: eqHead,
      preEq: glueComp,
      spaceNodes: { dryGain, wetGain, preDelay, echoSend, wetLpf, antiFatigue, silkLpf, widthNodes },
    };
  }

  function syncBgmBus() {
    if (!ac || !bgmBus) return;
    const t = ac.currentTime;
    for (const l of BGM_LAYERS) {
      const g = bgmBus.stems[l.id];
      if (g) g.gain.setTargetAtTime(computeStemGain(bgmMix, l.id), t, 0.03);
    }
    for (const b of BGM_EQ_BANDS) {
      const f = bgmBus.eqFilters[b.id];
      if (f) f.gain.setTargetAtTime(bgmMix.eq.enabled ? (bgmMix.eq.bands[b.id] || 0) : 0, t, 0.03);
    }
    const sn = bgmBus.spaceNodes;
    const sp = bgmMix.space;
    if (sn && sp) {
      sn.dryGain.gain.setTargetAtTime(1.0 - sp.reverb * 0.28, t, 0.04);
      sn.wetGain.gain.setTargetAtTime(sp.reverb * 1.65, t, 0.04);
      sn.echoSend.gain.setTargetAtTime(sp.reverb * 0.19, t, 0.04);
      sn.preDelay.delayTime.setTargetAtTime(clamp(sp.preDelayMs / 1000, 0, 0.08), t, 0.04);
      sn.wetLpf.frequency.setTargetAtTime(clamp(5600 - sp.warmth * 2200, 2600, 6200), t, 0.04);
      sn.antiFatigue.gain.setTargetAtTime(-(sp.warmth * 3.8), t, 0.04);
      sn.silkLpf.frequency.setTargetAtTime(clamp(14800 - sp.warmth * 9600, 4200, 15500), t, 0.04);
      const wn = sn.widthNodes;
      if (wn?.gLL) {
        const same = 0.5 + 0.5 * sp.width;
        const cross = 0.5 - 0.5 * sp.width;
        wn.gLL.gain.setTargetAtTime(same, t, 0.04);
        wn.gRR.gain.setTargetAtTime(same, t, 0.04);
        wn.gLR.gain.setTargetAtTime(cross, t, 0.04);
        wn.gRL.gain.setTargetAtTime(cross, t, 0.04);
      }
    }
  }

  let activeVoices = 0;
  let bgmMode = 'explore';
  let bgmScene = 'day';
  let bgmNowPlaying = '낮 초원 · 바람의 군도 — 대기 중';
  let bgmStep = 0;
  let bgmClock = 0;
  let bgmNextInterval = 0.06;
  let ambStarted = false;
  let ambNodes = null;
  let timeOfDay = 0.36;
  let nearCoastFactor = 0.2;
  let currentZone = 'meadow';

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

      bgmBus = buildBgmBus(ac, bgmMix, bus.finalOut, 0.0001);
      bgmGain = bgmBus.outGain;

      ambGain = ac.createGain();
      ambGain.gain.value = 0.0001;
      ambGain.connect(bus.finalOut);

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
    // Clean BGM bus honors master volume smoothly without SFX waveshaper distortion
    if (bgmGain) bgmGain.gain.setTargetAtTime(enabled && bgmEnabled ? volume * 0.72 : 0.0001, t, 0.25);
    if (ambGain) ambGain.gain.setTargetAtTime(enabled && bgmEnabled ? volume * 0.14 : 0.0001, t, 0.30);
    syncBgmBus();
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

  // =========================================================================
  // MULTI-TRACK ADAPTIVE ACOUSTIC ORCHESTRA ENGINE (3 Tracks × 16 Swappable Instruments)
  //   Tracks: 'zelda' (BotW/TotK) | 'windrise-orchestra' (v3.0) | 'windrise-classic' (v1/v2)
  //   Every layer dynamically dispatches its selected instrument voice into its own stem!
  // =========================================================================
  function createZeldaOrchestra(ctx, targetBgmBus, ctxBanks, activeMix, onStart, onEnd) {
    const stems = targetBgmBus.stems;
    const layerInst = id => activeMix?.layers?.[id]?.instrument || BGM_LAYERS.find(l => l.id === id)?.defaultInst || 'feltPiano';
    const panConnect = (node, pan, target) => {
      if (typeof ctx.createStereoPanner === 'function') {
        const sp = ctx.createStereoPanner();
        sp.pan.value = clamp(pan, -0.85, 0.85);
        node.connect(sp);
        sp.connect(target);
      } else {
        node.connect(target);
      }
    };

    // --- 12 Melodic Acoustic Voice Synthesizers (all target a caller-provided stem bus) ---
    function voiceFeltPiano(dest, t, midi, dur = 2.8, vel = 0.24, panOverride = null) {
      const freq = midiHz(midi);
      const pan = panOverride !== null ? panOverride : clamp((midi - 66) / 36, -0.44, 0.44);
      const highMellow = midi > 76 ? clamp(1 - (midi - 76) * 0.032, 0.62, 1.0) : 1.0;
      const effVel = vel * highMellow;
      const bright = clamp(0.38 + effVel * 1.15, 0.34, 1.0);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.Q.value = 0.62;
      lp.frequency.setValueAtTime(clamp(freq * (2.5 + effVel * 3.1), 420, 3600), t);
      lp.frequency.exponentialRampToValueAtTime(clamp(freq * 1.45, 220, 1750), t + Math.max(0.32, dur * 0.65));
      panConnect(lp, pan, dest);

      if (ctxBanks?.impulse) {
        const hSrc = ctx.createBufferSource(); hSrc.buffer = ctxBanks.impulse;
        const hLp = ctx.createBiquadFilter(); hLp.type = 'lowpass';
        hLp.frequency.value = clamp(240 + effVel * 620, 220, 720);
        const hg = ctx.createGain();
        hg.gain.setValueAtTime(0.0001, t);
        hg.gain.linearRampToValueAtTime(Math.max(0.0004, effVel * 0.075), t + 0.007);
        hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.038);
        hSrc.connect(hLp); hLp.connect(hg); hg.connect(lp);
        hSrc.start(t, 0, 0.042);
      }

      const B = 0.00018;
      const atkSec = dur < 0.55 ? 0.014 : 0.021;
      [[1, 1.0, 1.05, -0.7], [1, 0.54, 0.98, 0.8], [2, 0.30 * bright, 0.54, 0.4], [3, 0.11 * bright, 0.34, -0.5], [4, 0.036 * bright, 0.20, 0.6]].forEach(([k, amp, decMul, cents]) => {
        const f = freq * k * Math.sqrt(1 + B * k * k);
        if (f > 7800) return;
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(f, t); o.detune.value = cents;
        const g = ctx.createGain();
        const pd = Math.max(0.18, dur * decMul);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(Math.max(0.0002, effVel * amp * 0.48), t + atkSec);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0001, effVel * amp * 0.16), t + pd * 0.38);
        g.gain.exponentialRampToValueAtTime(0.0001, t + pd);
        o.connect(g); g.connect(lp);
        onStart?.(); o.onended = () => onEnd?.();
        o.start(t); o.stop(t + pd + 0.05);
      });
    }

    function voiceCelesta(dest, t, midi, dur = 2.2, vel = 0.20, pan = 0) {
      const f = midiHz(midi);
      [[1, 1.0, 1.0], [2.002, 0.34, 0.55], [3.99, 0.10, 0.26]].forEach(([mul, amp, dMul]) => {
        if (f * mul > 8800) return;
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(f * mul, t);
        const g = ctx.createGain();
        const pd = Math.max(0.22, dur * dMul);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(Math.max(0.0002, vel * amp * 0.68), t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + pd);
        o.connect(g); panConnect(g, pan, dest);
        onStart?.(); o.onended = () => onEnd?.();
        o.start(t); o.stop(t + pd + 0.04);
      });
    }

    function voiceHarp(dest, t, midi, dur = 1.9, vel = 0.19, pan = 0) {
      const f = midiHz(midi);
      const pBuf = createPluckBuffer(ctx, f, dur, 0.46, midi * 31);
      const src = ctx.createBufferSource(); src.buffer = pBuf;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.setValueAtTime(clamp(f * 3.4, 920, 4200), t);
      lp.frequency.exponentialRampToValueAtTime(clamp(f * 1.4, 480, 2100), t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vel, t + 0.016);
      g.gain.setValueAtTime(vel, t + Math.max(0.04, dur - 0.18));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(lp); lp.connect(g);
      panConnect(g, pan, dest);
      onStart?.(); src.onended = () => onEnd?.();
      src.start(t);
    }

    function voiceAcousticGuitar(dest, t, midi, dur = 1.9, vel = 0.21, pan = 0) {
      const f = midiHz(midi);
      const pBuf = createPluckBuffer(ctx, f, dur, 0.36, midi * 47 + 9);
      const src = ctx.createBufferSource(); src.buffer = pBuf;
      // Warm wooden classical guitar soundbox body resonance
      const body = ctx.createBiquadFilter(); body.type = 'peaking';
      body.frequency.value = 210; body.Q.value = 1.4; body.gain.value = 4.2;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.setValueAtTime(clamp(f * 2.8, 720, 3100), t);
      lp.frequency.exponentialRampToValueAtTime(clamp(f * 1.25, 360, 1450), t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vel * 1.05, t + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(body); body.connect(lp); lp.connect(g);
      panConnect(g, pan, dest);
      onStart?.(); src.onended = () => onEnd?.();
      src.start(t);
    }

    function voiceMarimba(dest, t, midi, dur = 1.2, vel = 0.23, pan = 0) {
      const f = midiHz(midi);
      // Warm rosewood marimba bar (fundamental + 4th harmonic overtone + soft yarn mallet)
      [[1, 1.0, 0.72], [3.98, 0.16, 0.18]].forEach(([mul, amp, dMul]) => {
        if (f * mul > 7600) return;
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(f * mul, t);
        const g = ctx.createGain();
        const pd = Math.max(0.14, Math.min(1.3, dur) * dMul);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(Math.max(0.0002, vel * amp * 0.78), t + 0.010);
        g.gain.exponentialRampToValueAtTime(0.0001, t + pd);
        o.connect(g); panConnect(g, pan, dest);
        onStart?.(); o.onended = () => onEnd?.();
        o.start(t); o.stop(t + pd + 0.03);
      });
    }

    function voiceStringsChord(dest, t, dur, midis, cutStart = 1120, cutEnd = 520, vol = 0.22, attack = 0.95) {
      const lp1 = ctx.createBiquadFilter(); lp1.type = 'lowpass'; lp1.Q.value = 0.7;
      lp1.frequency.setValueAtTime(clamp(cutStart, 220, 4000), t);
      lp1.frequency.exponentialRampToValueAtTime(clamp(cutEnd, 200, 3400), t + dur);
      const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.Q.value = 0.7;
      lp2.frequency.setValueAtTime(clamp(cutStart * 1.18, 260, 4400), t);
      lp2.frequency.exponentialRampToValueAtTime(clamp(cutEnd * 1.15, 220, 3800), t + dur);
      lp1.connect(lp2);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vol, t + Math.min(attack, dur * 0.45));
      env.gain.setValueAtTime(vol * 0.92, t + Math.max(attack + 0.05, dur * 0.65));
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      lp2.connect(env); env.connect(dest);

      midis.forEach((m, i) => {
        const f = midiHz(m);
        [-7.5, 7.5].forEach((cents, side) => {
          const o = ctx.createOscillator(); o.type = 'sawtooth';
          o.frequency.setValueAtTime(f, t);
          o.detune.value = cents + (i % 2 ? 2.1 : -2.1);
          const og = ctx.createGain(); og.gain.value = 0.30 / midis.length;
          panConnect(og, side ? 0.46 : -0.46, lp1);
          o.connect(og);
          onStart?.(); o.onended = () => onEnd?.();
          o.start(t); o.stop(t + dur + 0.08);
        });
      });
    }

    function voiceFlute(dest, t, midi, dur, vol = 0.14, pan = 0.12, scoopSemitones = -0.35) {
      const f = midiHz(midi);
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(f * Math.pow(2, scoopSemitones / 12), t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.09);
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.setValueAtTime(f * 2, t);
      const o2g = ctx.createGain(); o2g.gain.value = 0.09; o2.connect(o2g);
      const vib = ctx.createOscillator(); vib.frequency.value = 5.1;
      const vg = ctx.createGain();
      vg.gain.setValueAtTime(0.0001, t);
      vg.gain.linearRampToValueAtTime(f * 0.011, t + Math.min(0.45, dur * 0.45));
      vib.connect(vg); vg.connect(o.frequency);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + Math.min(0.24, dur * 0.28));
      g.gain.setValueAtTime(vol * 0.88, t + dur * 0.68);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); o2g.connect(g); panConnect(g, pan, dest);
      onStart?.(); o.onended = () => onEnd?.();
      vib.start(t); vib.stop(t + dur + 0.05);
      o.start(t); o.stop(t + dur + 0.05);
      o2.start(t); o2.stop(t + dur + 0.05);
      if (ctxBanks?.pink) {
        const air = ctx.createBufferSource(); air.buffer = ctxBanks.pink;
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
        bp.frequency.value = clamp(f * 2.1, 600, 5800); bp.Q.value = 5.2;
        const ag = ctx.createGain();
        ag.gain.setValueAtTime(0.0001, t);
        ag.gain.linearRampToValueAtTime(vol * 0.24, t + 0.14);
        ag.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.85);
        air.connect(bp); bp.connect(ag); panConnect(ag, pan, dest);
        air.start(t, 0.15, Math.min(1.9, dur));
      }
    }

    function voiceOcarina(dest, t, midi, dur = 1.6, vol = 0.16, pan = 0.1) {
      // Classic Zelda warm hollow ceramic clay ocarina (pure spherical Helmholtz chamber + gentle breath vibrato)
      const f = midiHz(midi);
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(f * 0.985, t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.055);
      const vib = ctx.createOscillator(); vib.frequency.value = 5.5;
      const vg = ctx.createGain();
      vg.gain.setValueAtTime(0.0001, t);
      vg.gain.linearRampToValueAtTime(f * 0.015, t + Math.min(0.32, dur * 0.4));
      vib.connect(vg); vg.connect(o.frequency);
      const o3 = ctx.createOscillator(); o3.type = 'sine'; o3.frequency.setValueAtTime(f * 3, t);
      const o3g = ctx.createGain(); o3g.gain.value = 0.03; o3.connect(o3g);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol * 0.95, t + Math.min(0.12, dur * 0.22));
      g.gain.setValueAtTime(vol * 0.85, t + dur * 0.72);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); o3g.connect(g); panConnect(g, pan, dest);
      onStart?.(); o.onended = () => onEnd?.();
      vib.start(t); vib.stop(t + dur + 0.04);
      o.start(t); o.stop(t + dur + 0.04);
      o3.start(t); o3.stop(t + dur + 0.04);
    }

    function voiceGlass(dest, t, midi, dur = 3.4, vol = 0.10, pan = 0) {
      const f = midiHz(midi);
      [[1, 1.0, 1.0], [2.001, 0.20, 0.72], [3.003, 0.055, 0.45]].forEach(([mul, amp, dMul]) => {
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(f * mul, t);
        const g = ctx.createGain();
        const pd = dur * dMul;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(vol * amp * 1.25, t + Math.min(0.75, pd * 0.35));
        g.gain.exponentialRampToValueAtTime(0.0001, t + pd);
        o.connect(g); panConnect(g, pan, dest);
        onStart?.(); o.onended = () => onEnd?.();
        o.start(t); o.stop(t + pd + 0.05);
      });
    }

    function voiceViolin(dest, t, midiFrom, midiTo, dur, vol = 0.14, pan = -0.18) {
      const f1 = midiHz(midiFrom), f2 = midiHz(midiTo);
      const lp1 = ctx.createBiquadFilter(); lp1.type = 'lowpass';
      lp1.frequency.value = clamp(f2 * 2.1, 950, 2600); lp1.Q.value = 0.75;
      const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass';
      lp2.frequency.value = clamp(f2 * 2.6, 1200, 3200); lp2.Q.value = 0.7;
      lp1.connect(lp2);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol * 1.05, t + Math.min(0.28, dur * 0.32));
      g.gain.setValueAtTime(vol * 0.92, t + dur * 0.68);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      lp2.connect(g); panConnect(g, pan, dest);
      [-5.5, 5.5].forEach(cents => {
        const o = ctx.createOscillator(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(f1, t);
        o.frequency.exponentialRampToValueAtTime(f2, t + Math.min(0.14, dur * 0.22));
        o.detune.value = cents;
        const vib = ctx.createOscillator(); vib.frequency.value = 5.4;
        const vg = ctx.createGain();
        vg.gain.setValueAtTime(0.0001, t);
        vg.gain.linearRampToValueAtTime(f2 * 0.011, t + Math.min(0.38, dur * 0.42));
        vib.connect(vg); vg.connect(o.frequency);
        const og = ctx.createGain(); og.gain.value = 0.46;
        o.connect(og); og.connect(lp1);
        onStart?.(); o.onended = () => onEnd?.();
        vib.start(t); vib.stop(t + dur + 0.05);
        o.start(t); o.stop(t + dur + 0.05);
      });
    }

    function voiceFrenchHorn(dest, t, midi, dur = 2.6, vol = 0.17, pan = 0) {
      // Noble warm cinematic orchestral French horn (24dB brass bloom LPF)
      const f = midiHz(midi > 74 ? midi - 12 : midi);
      const lp1 = ctx.createBiquadFilter(); lp1.type = 'lowpass'; lp1.Q.value = 0.9;
      lp1.frequency.setValueAtTime(340, t);
      lp1.frequency.exponentialRampToValueAtTime(clamp(f * 3.2, 820, 1850), t + Math.min(0.45, dur * 0.35));
      lp1.frequency.exponentialRampToValueAtTime(520, t + dur);
      const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 1900;
      lp1.connect(lp2);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol * 1.1, t + Math.min(0.32, dur * 0.3));
      g.gain.setValueAtTime(vol * 0.92, t + dur * 0.72);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      lp2.connect(g); panConnect(g, pan, dest);
      [-4, 4].forEach(cents => {
        const o = ctx.createOscillator(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(f, t); o.detune.value = cents;
        const og = ctx.createGain(); og.gain.value = 0.45;
        o.connect(og); og.connect(lp1);
        onStart?.(); o.onended = () => onEnd?.();
        o.start(t); o.stop(t + dur + 0.06);
      });
    }

    function voiceChoir(dest, t, dur, midis, vol = 0.20, attack = 0.85) {
      // Ethereal angelic vocal choir ("Ooh/Aah" dual-formant swell)
      const mix = ctx.createGain();
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vol * 1.55, t + Math.min(attack, dur * 0.42));
      env.gain.setValueAtTime(vol * 1.35, t + dur * 0.68);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 430; f1.Q.value = 3.2;
      const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 960; f2.Q.value = 4.0;
      const g1 = ctx.createGain(); g1.gain.value = 0.9;
      const g2 = ctx.createGain(); g2.gain.value = 0.48;
      mix.connect(f1); f1.connect(g1); g1.connect(env);
      mix.connect(f2); f2.connect(g2); g2.connect(env);
      env.connect(dest);
      midis.forEach((m, i) => {
        const f = midiHz(m);
        [-6, 6].forEach((cents, side) => {
          const o = ctx.createOscillator(); o.type = 'sawtooth';
          o.frequency.setValueAtTime(f, t); o.detune.value = cents + (i % 2 ? 1.8 : -1.8);
          const og = ctx.createGain(); og.gain.value = 0.36 / midis.length;
          panConnect(og, side ? 0.44 : -0.44, mix);
          o.connect(og);
          onStart?.(); o.onended = () => onEnd?.();
          o.start(t); o.stop(t + dur + 0.08);
        });
      });
    }

    // Unified single-note & chord melodic dispatcher honoring per-layer Instrument Swap!
    function playMelodic(voiceId, dest, t, midi, dur, vel, pan = 0, extra = {}) {
      switch (voiceId) {
        case 'celesta': return voiceCelesta(dest, t, midi, dur, vel, pan);
        case 'harp': return voiceHarp(dest, t, midi, dur, vel * 0.9, pan);
        case 'acousticGuitar': return voiceAcousticGuitar(dest, t, midi, dur, vel * 0.95, pan);
        case 'marimba': return voiceMarimba(dest, t, midi, dur, vel, pan);
        case 'strings': return voiceStringsChord(dest, t, Math.max(0.45, dur), [midi], 1250, 560, vel * 0.85, Math.min(0.45, dur * 0.35));
        case 'flute': return voiceFlute(dest, t, midi, Math.max(0.35, dur), vel * 0.72, pan, extra.scoop ?? -0.25);
        case 'ocarina': return voiceOcarina(dest, t, midi, Math.max(0.35, dur), vel * 0.78, pan);
        case 'glass': return voiceGlass(dest, t, midi, Math.max(0.8, dur), vel * 0.58, pan);
        case 'violin': return voiceViolin(dest, t, extra.midiFrom ?? (midi - 1), midi, Math.max(0.4, dur), vel * 0.75, pan);
        case 'frenchHorn': return voiceFrenchHorn(dest, t, midi, Math.max(0.6, dur), vel * 0.82, pan);
        case 'choir': return voiceChoir(dest, t, Math.max(0.7, dur), [midi], vel * 0.85, Math.min(0.5, dur * 0.35));
        case 'feltPiano':
        default: return voiceFeltPiano(dest, t, midi, dur, vel, pan);
      }
    }

    function playChord(voiceId, dest, t, dur, midis, cutStart, cutEnd, vol, attack) {
      if (voiceId === 'strings') return voiceStringsChord(dest, t, dur, midis, cutStart, cutEnd, vol, attack);
      if (voiceId === 'choir') return voiceChoir(dest, t, dur, midis, vol, attack);
      // Roll chord naturally across swapped instrument (harp, piano, guitar, horn, glass, celesta, etc.)
      const stepRoll = (voiceId === 'harp' || voiceId === 'acousticGuitar' || voiceId === 'feltPiano') ? 0.085 : 0.03;
      midis.forEach((m, i) => {
        const p = midis.length > 1 ? ((i / (midis.length - 1)) * 0.7 - 0.35) : 0;
        playMelodic(voiceId, dest, t + i * stepRoll, m, Math.max(0.9, dur * 0.82), (vol * 1.15) / Math.sqrt(midis.length), p);
      });
    }

    // --- 4 Swappable Percussion Voices ---
    function playPercVoice(voiceId, dest, t, kind = 'boom', vol = 0.26, pan = 0) {
      if (voiceId === 'shakerChime') {
        if (kind === 'rim') {
          voiceCelesta(dest, t, 88 + (Math.round(t * 7) % 5) * 2, 0.9, vol * 0.38, pan);
        } else if (ctxBanks?.pink) {
          const s = ctx.createBufferSource(); s.buffer = ctxBanks.pink;
          const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3800; bp.Q.value = 1.6;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(vol * 0.28, t + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
          s.connect(bp); bp.connect(g); panConnect(g, pan, dest);
          s.start(t, 0.1, 0.16);
        }
        return;
      }
      if (voiceId === 'timpani') {
        const baseF = kind === 'rim' ? 110.0 : 73.42; // A2 / D2 pitched orchestral kettle drum
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(baseF * 1.24, t);
        o.frequency.exponentialRampToValueAtTime(baseF, t + 0.18);
        const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.setValueAtTime(baseF * 1.5, t);
        const o2g = ctx.createGain(); o2g.gain.value = 0.24; o2.connect(o2g);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(vol * (kind === 'rim' ? 0.55 : 0.92), t + 0.014);
        g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'rim' ? 0.34 : 0.62));
        o.connect(g); o2g.connect(g); panConnect(g, pan, dest);
        onStart?.(); o.onended = () => onEnd?.();
        o.start(t); o.stop(t + 0.65); o2.start(t); o2.stop(t + 0.65);
        return;
      }
      if (voiceId === 'handDrum') {
        const f1 = kind === 'rim' ? 320 : 148;
        const f2 = kind === 'rim' ? 190 : 76;
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + 0.12);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(vol * (kind === 'rim' ? 0.62 : 0.85), t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        o.connect(g); panConnect(g, pan, dest);
        onStart?.(); o.onended = () => onEnd?.();
        o.start(t); o.stop(t + 0.20);
        return;
      }
      // Default: 'taiko'
      if (kind === 'rim') {
        if (ctxBanks?.impulse) {
          const s = ctx.createBufferSource(); s.buffer = ctxBanks.impulse;
          const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1180; bp.Q.value = 1.8;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(vol * 0.55, t + 0.006);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
          s.connect(bp); bp.connect(g); panConnect(g, pan, dest);
          s.start(t, 0, 0.045);
        }
        return;
      }
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(104, t);
      o.frequency.exponentialRampToValueAtTime(38, t + 0.28);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol * 0.92, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      o.connect(g); panConnect(g, pan, dest);
      onStart?.(); o.onended = () => onEnd?.();
      o.start(t); o.stop(t + 0.36);
      if (ctxBanks?.brown) {
        const skin = ctx.createBufferSource(); skin.buffer = ctxBanks.brown;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 210;
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.0001, t);
        sg.gain.linearRampToValueAtTime(vol * 0.45, t + 0.012);
        sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
        skin.connect(lp); lp.connect(sg); panConnect(sg, pan, dest);
        skin.start(t, 0.05, 0.26);
      }
    }

    /** Preserved v1/v2 gentle daytime songbird & nighttime cricket organic accents. */
    function natureAccent(t, isNight, targetDest, rndFn = rand) {
      if (!targetDest) return;
      if (!isNight) {
        const bf = rndFn(1680, 2250);
        [[0, bf, bf * 1.22, 0.09], [0.12, bf * 1.16, bf * 0.94, 0.11]].forEach(([dl, f1, f2, d]) => {
          const o = ctx.createOscillator(); o.type = 'sine';
          o.frequency.setValueAtTime(f1, t + dl); o.frequency.exponentialRampToValueAtTime(f2, t + dl + d);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t + dl);
          g.gain.linearRampToValueAtTime(0.032, t + dl + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t + dl + d);
          o.connect(g); panConnect(g, rndFn(-0.65, 0.65), targetDest);
          o.start(t + dl); o.stop(t + dl + d + 0.03);
        });
      } else {
        const cf = rndFn(3300, 3850);
        [0, 0.075, 0.15].forEach(dl => {
          const o = ctx.createOscillator(); o.type = 'sine';
          o.frequency.setValueAtTime(cf, t + dl);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t + dl);
          g.gain.linearRampToValueAtTime(0.016, t + dl + 0.012);
          g.gain.exponentialRampToValueAtTime(0.0001, t + dl + 0.05);
          o.connect(g); panConnect(g, rndFn(-0.75, 0.75), targetDest);
          o.start(t + dl); o.stop(t + dl + 0.06);
        });
      }
    }

    // Layer-bound orchestra API (each method automatically uses that layer's currently selected instrument!)
    return {
      pianoNote: (t, midi, dur = 2.8, vel = 0.24, panOverride = null) => {
        const pan = panOverride !== null ? panOverride : clamp((midi - 66) / 36, -0.44, 0.44);
        playMelodic(layerInst('piano'), stems.piano, t, midi, dur, vel, pan);
      },
      strings: (t, dur, midis, cutStart, cutEnd, vol, attack = 0.95) => {
        playChord(layerInst('strings'), stems.strings, t, dur, midis, cutStart, cutEnd, vol, attack);
      },
      flute: (t, midi, dur, vol = 0.14, pan = 0.12, scoop = -0.35) => {
        playMelodic(layerInst('flute'), stems.flute, t, midi, dur, vol / 0.72, pan, { scoop });
      },
      harp: (t, midi, dur = 1.8, vol = 0.17, pan = 0) => {
        playMelodic(layerInst('harp'), stems.harp, t, midi, dur, vol / 0.9, pan);
      },
      glassHarmonic: (t, midi, dur = 3.4, vol = 0.10, pan = 0) => {
        playMelodic(layerInst('glass'), stems.glass, t, midi, dur, vol / 0.58, pan);
      },
      soloViolin: (t, midiFrom, midiTo, dur, vol = 0.14, pan = -0.18) => {
        playMelodic(layerInst('violin'), stems.violin, t, midiTo, dur, vol / 0.75, pan, { midiFrom });
      },
      taiko: (t, kind = 'boom', vol = 0.26, pan = 0) => {
        playPercVoice(layerInst('perc'), stems.perc, t, kind, vol, pan);
      },
      natureAccent,
    };
  }

  /**
   * Schedule one sample-accurate musical phrase for the selected Modern Zelda (BotW/TotK) scene.
   * Returns `{ intervalSec, label }` describing when the next phrase enters (including natural BotW breathing space).
   */
  function scheduleZeldaScenePhrase(orch, scene, phraseIdx, t, rndFn = rand) {
    const rub = () => rndFn(-0.018, 0.018);

    if (scene === 'boss') {
      // Modern Zelda Boss (Guardian / Colgera / Phantom Ganon): frantic staccato piano + Taiko + soaring strings & violin!
      const bar = phraseIdx % 4;
      const step = 0.19; // tight 158 BPM eighth-note drive (1.52s per 8-step bar)
      const chords = [
        { name: 'Dm · 격정 피아노 오스티나토', bass: 38, pad: [50, 57, 62, 65], ost: [74, 77, 76, 81, 82, 81, 79, 77], solo: [81, 86] },
        { name: 'Bbmaj7 · 타이코 맹공', bass: 34, pad: [46, 53, 57, 62], ost: [74, 77, 81, 86, 84, 81, 79, 77], solo: [82, 81] },
        { name: 'Gm7 · 현악 격류', bass: 43, pad: [43, 50, 55, 58], ost: [70, 74, 77, 79, 82, 79, 77, 74], solo: [79, 82] },
        { name: 'A7b9 · 프리지안 클라이맥스', bass: 45, pad: [45, 52, 55, 61], ost: [73, 76, 79, 82, 81, 79, 76, 73], solo: [81, 85] },
      ][bar];

      // Driving low strings & cello surge (warm cinematic lowpass)
      orch.strings(t, step * 8.4, chords.pad, 1080, 560, 0.22, 0.22);
      // Deep resonant left-hand piano octave anchor
      orch.pianoNote(t, chords.bass, 1.05, 0.27, -0.34);
      orch.pianoNote(t, chords.bass + 12, 1.05, 0.22, -0.24);
      orch.pianoNote(t + step * 4, chords.bass, 0.80, 0.22, -0.34);
      orch.pianoNote(t + step * 6, chords.bass + 12, 0.54, 0.19, -0.24);

      // Urgent yet velvet-controlled right-hand battle piano ostinato
      chords.ost.forEach((m, i) => {
        const accent = (i === 0 || i === 3 || i === 4) ? 0.23 : 0.17;
        orch.pianoNote(t + i * step, m, 0.42, accent, 0.10 + (i % 4) * 0.07);
      });

      // Syncopated Taiko war drums + rounded wooden rim accents
      [0, 2, 3.5, 4, 6.5].forEach((b, i) => {
        orch.taiko(t + b * step, 'boom', i === 0 || i === 3 ? 0.27 : 0.18, i % 2 ? 0.15 : -0.15);
      });
      [1, 3, 5, 7].forEach((b, i) => {
        orch.taiko(t + b * step, 'rim', 0.18, i % 2 ? -0.32 : 0.32);
      });

      // Soaring heroic legato solo violin
      orch.soloViolin(t + step * 0.5, chords.solo[0] - 2, chords.solo[0], step * 3.8, 0.14, -0.20);
      orch.soloViolin(t + step * 4.5, chords.solo[0], chords.solo[1], step * 3.4, 0.15, 0.20);
      return { intervalSec: step * 8, label: `⚔ 알파 보스전 — ${chords.name}` };
    }

    if (scene === 'sunset') {
      // Golden Hour Twilight: nostalgic chamber strings + rolling felt piano + tender solo violin
      const p = phraseIdx % 4;
      const prog = [
        { name: 'Bm9 · 석양의 첼로와 피아노', str: [47, 54, 57, 62], arp: [59, 66, 69, 73, 74, 78], mel: [[78, 81, 0.6, 2.2], [81, 78, 2.8, 1.8]] },
        { name: 'Gmaj9 · 황금빛 회상', str: [43, 50, 54, 59], arp: [55, 62, 66, 69, 71, 74], mel: [[76, 74, 0.5, 2.0], [74, 71, 2.6, 2.0]] },
        { name: 'Dmaj9 · 지평선의 온기', str: [50, 57, 61, 66], arp: [50, 57, 62, 64, 66, 73], mel: [[74, 78, 0.7, 2.3], [78, 81, 3.0, 1.8]] },
        { name: 'A6/9 · 저무는 바람', str: [45, 52, 57, 61], arp: [57, 64, 66, 69, 71, 76], mel: [[76, 73, 0.6, 2.1], [73, 74, 2.7, 2.1]] },
      ][p];

      orch.strings(t, 4.9, prog.str, 1180, 520, 0.24, 1.25);
      prog.arp.forEach((m, i) => {
        orch.pianoNote(t + 0.12 + i * 0.44 + rub(), m, 2.8, 0.22 - i * 0.01);
      });
      prog.mel.forEach(([m1, m2, dl, dur], i) => {
        orch.soloViolin(t + dl, m1, m2, dur, 0.13, i ? 0.22 : -0.22);
      });
      orch.harp(t + 2.1, prog.arp[5] + 12, 2.2, 0.12, 0.35);
      return { intervalSec: 5.0, label: `🌅 황금 노을 — ${prog.name}` };
    }

    if (scene === 'night') {
      // BotW Starry Night Nocturne: sparse luminous high piano raindrops + soft pedal 5ths + glass shimmer
      const p = phraseIdx % 4;
      const phrases = [
        { name: 'F#m11 · 별빛 피아노 물방울', bass: [42, 49], drops: [[0.15, 85, 0.21], [0.85, 83, 0.19], [1.65, 81, 0.23], [2.75, 78, 0.18]], glass: 73, harp: [78, 81, 85] },
        { name: 'Dmaj9 · 고요한 밤하늘', bass: [38, 45], drops: [[0.10, 81, 0.20], [0.95, 78, 0.22], [1.90, 76, 0.18], [2.95, 74, 0.21]], glass: 78, harp: [74, 78, 81] },
        { name: 'E6/9 · 반딧불 야상곡', bass: [40, 47], drops: [[0.20, 80, 0.19], [1.10, 83, 0.22], [2.15, 81, 0.18], [3.10, 76, 0.17]], glass: 76, harp: [76, 80, 83] },
        { name: 'Aadd9 · 자정의 여백 (間)', bass: [45, 52], drops: [[0.15, 85, 0.20], [1.25, 81, 0.18], [2.50, 76, 0.16]], glass: 81, harp: [73, 76, 81] },
      ][p];

      orch.pianoNote(t, phrases.bass[0], 4.2, 0.18, -0.38);
      orch.pianoNote(t + 0.18, phrases.bass[1], 3.9, 0.16, -0.25);
      phrases.drops.forEach(([dl, m, v]) => {
        orch.pianoNote(t + dl + rub(), m, 3.2, v);
      });
      orch.glassHarmonic(t + 0.4, phrases.glass, 3.8, 0.095, -0.28);
      phrases.harp.forEach((m, i) => {
        orch.harp(t + 2.2 + i * 0.28, m, 2.0, 0.11, -0.3 + i * 0.3);
      });
      return { intervalSec: 4.8, label: `🌙 별빛 야간 — ${phrases.name}` };
    }

    if (scene === 'sky') {
      // Tears of the Kingdom Sky Island / Ancient Ruins: E-Lydian floating glass harmonics + harp + open-sky flute
      const p = phraseIdx % 4;
      const phrases = [
        { name: 'E Lydian · 하늘 섬 유리 공명', glass: [64, 71, 78], harp: [64, 68, 71, 75, 78, 83], piano: [[0.2, 76], [1.4, 82], [2.3, 83]], flute: [[1.0, 83, 1.9], [3.0, 80, 1.5]] },
        { name: 'F#/E · 구름 위 부유감', glass: [66, 70, 73], harp: [66, 70, 73, 78, 82, 85], piano: [[0.1, 78], [1.2, 85], [2.4, 83]], flute: [[0.8, 85, 1.7], [2.7, 83, 1.6]] },
        { name: 'G#m9 · 고대 조나우 성소', glass: [68, 75, 78], harp: [68, 71, 75, 78, 80, 83], piano: [[0.15, 75], [1.35, 80], [2.5, 78]], flute: [[1.1, 80, 2.0]] },
        { name: 'Badd9/E · 창공의 하프', glass: [64, 71, 75], harp: [64, 71, 76, 78, 83, 87], piano: [[0.2, 87], [1.6, 83], [2.8, 76]], flute: [[0.9, 87, 1.8], [2.9, 83, 1.7]] },
      ][p];

      phrases.glass.forEach((m, i) => orch.glassHarmonic(t + i * 0.18, m, 4.4, 0.10, (i - 1) * 0.38));
      phrases.harp.forEach((m, i) => orch.harp(t + 0.08 + i * 0.14, m, 2.3, 0.16, -0.45 + i * 0.18));
      phrases.piano.forEach(([dl, m]) => orch.pianoNote(t + dl + rub(), m, 3.1, 0.21));
      phrases.flute.forEach(([dl, m, dur], i) => orch.flute(t + dl, m, dur, 0.13, i ? 0.28 : -0.28));
      return { intervalSec: 4.9, label: `☁ 하늘 섬 · 유적 — ${phrases.name}` };
    }

    // Default 'day': Breath of the Wild Open-Air Meadow — Impressionist Felt Piano + Airy Flute + Harp + Ma (Space)
    const p = phraseIdx % 4;
    if (p === 0) {
      // Phrase A: Iconic BotW descending crystalline piano motif -> open Dmaj9 bloom -> high bell sparkle
      orch.pianoNote(t + 0.04, 81, 2.4, 0.25); // A5
      orch.pianoNote(t + 0.42 + rub(), 78, 2.3, 0.23); // F#5
      orch.pianoNote(t + 0.78 + rub(), 76, 2.4, 0.21); // E5
      orch.pianoNote(t + 1.24 + rub(), 74, 3.2, 0.26); // D5
      // Warm left-hand Dmaj9 open resonance
      orch.pianoNote(t + 1.22, 50, 3.6, 0.21, -0.36); // D3
      orch.pianoNote(t + 1.32, 57, 3.4, 0.18, -0.22); // A3
      orch.pianoNote(t + 1.44, 64, 3.2, 0.17, -0.08); // E4
      orch.pianoNote(t + 2.55, 86, 2.9, 0.16, 0.38);  // D6 distant sparkle
      orch.harp(t + 2.1, 78, 1.9, 0.12, 0.25);
      return { intervalSec: 4.4, label: '☀ 낮 초원 — Dmaj9 인상파 피아노 빗방울' };
    }
    if (p === 1) {
      // Phrase B: Hopeful ascending quartal piano + breathy open-air bamboo flute response
      [55, 62, 69, 71, 78].forEach((m, i) => {
        orch.pianoNote(t + i * 0.24 + rub(), m, 2.9, 0.21 + (i === 4 ? 0.04 : 0));
      });
      orch.flute(t + 1.35, 81, 1.55, 0.13, 0.22, -0.3);
      orch.flute(t + 2.75, 78, 1.35, 0.11, 0.28, 0.25);
      orch.pianoNote(t + 3.10, 76, 2.6, 0.17);
      return { intervalSec: 4.5, label: '☀ 낮 초원 — Gmaj7#11 목관 플루트와 피아노' };
    }
    if (p === 2) {
      // Phrase C: Soft chamber string breath + Karplus-Strong harp cascade + gentle piano echo
      orch.strings(t + 0.1, 4.4, [47, 54, 57, 62], 960, 480, 0.17, 1.35);
      [62, 66, 69, 73, 76, 81].forEach((m, i) => {
        orch.harp(t + 0.35 + i * 0.15, m, 2.1, 0.15, -0.35 + i * 0.14);
      });
      orch.pianoNote(t + 1.95 + rub(), 78, 2.5, 0.20);
      orch.pianoNote(t + 2.55 + rub(), 76, 2.4, 0.18);
      orch.pianoNote(t + 3.15 + rub(), 74, 2.9, 0.21);
      return { intervalSec: 4.6, label: '☀ 낮 초원 — Bm11 하프 글리산도와 현악 숨결' };
    }
    // Phrase D: Signature BotW breathing stillness — delicate high cadence resolving to luminous Dmaj9
    orch.pianoNote(t + 0.08, 45, 3.6, 0.18, -0.36); // A2
    orch.pianoNote(t + 0.26, 52, 3.4, 0.16, -0.22); // E3
    orch.pianoNote(t + 0.95 + rub(), 83, 2.8, 0.22); // B5
    orch.pianoNote(t + 1.55 + rub(), 81, 2.7, 0.20); // A5
    orch.pianoNote(t + 2.25 + rub(), 78, 3.2, 0.22); // F#5
    orch.glassHarmonic(t + 2.1, 74, 3.2, 0.085, 0.30);
    orch.pianoNote(t + 2.95, 50, 3.5, 0.19, -0.34); // D3 resolve
    orch.pianoNote(t + 3.12, 66, 3.2, 0.17, 0.10);  // F#4
    return { intervalSec: 4.8, label: '☀ 낮 초원 — A6/9 → Dmaj9 바람의 여백(間)' };
  }

  /**
   * Preserved v3.0 Windrise Orchestra BGM (`590c2c4f`) & v1/v2 Windrise Classic Original BGM (`d4dcbe6f`),
   * unified through the 7-stem Swappable-Instrument Orchestra + Pro Spatial Hall Reverb Bus.
   */
  function scheduleWindriseOrchestraPhrase(orch, scene, phraseIdx, t, rndFn = rand) {
    const rub = () => rndFn(-0.014, 0.014);
    if (scene === 'boss') {
      const p = phraseIdx % 4;
      const chords = [
        { name: 'Dm · 군도 수호자 오케스트라', pad: [38, 45, 50, 53], arp: [62, 65, 69, 74, 72, 69, 65, 62], solo: [74, 77] },
        { name: 'Cm · 폭풍의 현악', pad: [36, 43, 48, 51], arp: [60, 63, 67, 72, 70, 67, 63, 60], solo: [75, 72] },
        { name: 'Bb · 대지의 타이코', pad: [34, 41, 46, 50], arp: [58, 62, 65, 70, 69, 65, 62, 58], solo: [74, 70] },
        { name: 'A7 · 결전의 클라이맥스', pad: [33, 40, 45, 49], arp: [57, 61, 64, 69, 67, 64, 61, 57], solo: [73, 76] },
      ][p];
      const step = 0.21;
      orch.strings(t, step * 8.4, chords.pad, 1080, 520, 0.25, 0.26);
      orch.pianoNote(t, chords.pad[0], 1.15, 0.24, -0.32);
      orch.pianoNote(t + step * 4, chords.pad[1], 0.95, 0.20, -0.20);
      chords.arp.forEach((m, i) => {
        orch.harp(t + i * step, m, 0.65, i % 2 === 0 ? 0.16 : 0.12, -0.28 + (i / 7) * 0.56);
      });
      [0, 2, 4, 5.5, 6.5].forEach((b, i) => {
        orch.taiko(t + b * step, 'boom', i === 0 || i === 2 ? 0.26 : 0.18, i % 2 ? 0.18 : -0.18);
      });
      [1, 3, 5, 7].forEach((b, i) => orch.taiko(t + b * step, 'rim', 0.17, i % 2 ? -0.3 : 0.3));
      orch.soloViolin(t + step * 0.6, chords.solo[0] - 2, chords.solo[0], step * 3.6, 0.14, -0.18);
      orch.soloViolin(t + step * 4.4, chords.solo[0], chords.solo[1], step * 3.4, 0.15, 0.18);
      return { intervalSec: step * 8, label: `🌿 바람의 군도 오케스트라 (보스) — ${chords.name}` };
    }
    const p = phraseIdx % 4;
    const isNight = scene === 'night';
    const isSky = scene === 'sky';
    const isSunset = scene === 'sunset';
    const oct = isNight ? -12 : 0;
    const prog = [
      { name: 'Cmaj7 · 평온한 바람의 군도', pad: [48, 55, 59, 64], harp: [72, 74, 76, 79], flute: [79, 76], glass: 76 },
      { name: 'Am7 · 푸른 목초지', pad: [45, 52, 55, 60], harp: [76, 74, 71, 67], flute: [76, 72], glass: 72 },
      { name: 'Fmaj7 · 따뜻한 햇살', pad: [41, 48, 52, 57], harp: [69, 72, 74, 76], flute: [74, 72], glass: 74 },
      { name: 'G6 · 지평선의 산들바람', pad: [43, 50, 55, 59], harp: [74, 71, 69, 67], flute: [71, 74], glass: 79 },
    ][p];
    orch.strings(t, 4.3, prog.pad, isNight ? 880 : 1220, 480, isNight ? 0.17 : 0.23, 1.15);
    orch.pianoNote(t + 0.06, prog.pad[0], 3.4, 0.19, -0.32);
    orch.pianoNote(t + 0.36 + rub(), prog.pad[2] + 12 + oct, 2.8, 0.18, 0.12);
    prog.harp.forEach((m, i) => {
      orch.harp(t + 0.14 + i * 0.42 + rub(), m + oct, 2.1, 0.16, -0.36 + i * 0.24);
    });
    orch.flute(t + 1.45, prog.flute[0] + oct, 1.35, isNight ? 0.09 : 0.13, 0.20, -0.25);
    orch.flute(t + 2.75, prog.flute[1] + oct, 1.15, isNight ? 0.08 : 0.11, 0.28, 0.2);
    if (isSky || isNight) orch.glassHarmonic(t + 0.85, prog.glass, 3.3, 0.095, -0.26);
    if (isSunset) orch.soloViolin(t + 0.9, prog.flute[0] - 2, prog.flute[0], 2.4, 0.13, -0.22);
    return { intervalSec: 4.1, label: `🌿 바람의 군도 오케스트라 (v3.0) — ${prog.name}` };
  }

  function scheduleWindriseClassicPhrase(orch, scene, phraseIdx, t, rndFn = rand) {
    const rub = () => rndFn(-0.012, 0.012);
    if (scene === 'boss') {
      // Preserved original v1/v2 A-minor Boss Theme (acoustically remastered, zero 8-bit)
      const half = phraseIdx % 2;
      const bassSeq = half === 0 ? [45, 45, 48, 47] : [43, 43, 46, 45];
      const leadSeq = half === 0 ? [69, 72, 74, 75] : [74, 72, 71, 69];
      const step = 0.36;
      const pad = half === 0 ? [45, 52, 57, 60] : [43, 50, 55, 58];
      orch.strings(t, step * 4.5, pad, 1020, 500, 0.22, 0.22);
      bassSeq.forEach((m, i) => {
        orch.pianoNote(t + i * step, m, 0.42, 0.25, -0.28);
        orch.taiko(t + i * step, i % 2 === 0 ? 'boom' : 'rim', i === 0 ? 0.26 : 0.19, i % 2 ? 0.22 : -0.22);
      });
      leadSeq.forEach((m, i) => {
        orch.pianoNote(t + i * step + 0.03, m, 0.48, 0.22, 0.20);
        if (i % 2 === 0) orch.soloViolin(t + i * step, m - 1, m, step * 1.9, 0.13, i === 0 ? -0.20 : 0.22);
      });
      orch.harp(t + step * 2, leadSeq[2] + 12, 0.9, 0.13, 0.30);
      return { intervalSec: step * 4, label: `🏝 바람의 군도 오리지널 보스 — ${half === 0 ? 'Am · 클래식 전투 테마 A' : 'Gm → Am · 클래식 전투 테마 B'}` };
    }
    // Preserved original v1/v2 Explore Theme: Cmaj7 -> Am7 -> Fmaj7 -> G + classic 8-note melody (1 octave down at night)
    const p = phraseIdx % 4;
    const isNight = scene === 'night';
    const oct = isNight ? -12 : 0;
    const prog = [
      { name: 'Cmaj7 · 오리지널 초원 선율', pad: [60, 64, 67, 71], mel: [72, 74], bass: 48 },
      { name: 'Am7 · 오리지널 바람길', pad: [57, 60, 64, 67], mel: [76, 79], bass: 45 },
      { name: 'Fmaj7 · 오리지널 숲속 쉼터', pad: [53, 57, 60, 64], mel: [76, 74], bass: 41 },
      { name: 'G · 오리지널 해변 회귀', pad: [55, 59, 62, 67], mel: [72, 69], bass: 43 },
    ][p];
    orch.strings(t, 3.9, prog.pad, isNight ? 840 : 1160, 480, isNight ? 0.17 : 0.22, 0.95);
    orch.pianoNote(t, prog.bass, 3.3, 0.20, -0.32);
    orch.pianoNote(t + 0.15 + rub(), prog.mel[0] + oct, 2.3, 0.22, 0.08);
    orch.pianoNote(t + 1.95 + rub(), prog.mel[1] + oct, 2.4, 0.20, 0.22);
    orch.harp(t + 0.95, prog.pad[2], 1.9, 0.14, -0.25);
    orch.harp(t + 2.65, prog.pad[3], 1.9, 0.13, 0.28);
    orch.flute(t + 1.15, prog.mel[0] + oct, 1.45, isNight ? 0.09 : 0.12, -0.18, -0.2);
    if (scene === 'sky' || isNight) orch.glassHarmonic(t + 0.6, prog.mel[1], 3.1, 0.09, 0.28);
    if (scene === 'sunset') orch.soloViolin(t + 0.8, prog.mel[0] - 2, prog.mel[0], 2.2, 0.13, -0.2);
    return { intervalSec: 3.8, label: `🏝 바람의 군도 오리지널 (v1/v2) — ${prog.name}` };
  }

  function scheduleBgmPhrase(orch, track, scene, phraseIdx, t, rndFn = rand, natureAccents = true, natureDest = null) {
    let res;
    if (track === 'windrise-orchestra') {
      res = scheduleWindriseOrchestraPhrase(orch, scene, phraseIdx, t, rndFn);
    } else if (track === 'windrise-classic') {
      res = scheduleWindriseClassicPhrase(orch, scene, phraseIdx, t, rndFn);
    } else {
      res = scheduleZeldaScenePhrase(orch, scene, phraseIdx, t, rndFn);
    }
    if (natureAccents && natureDest && scene !== 'boss') {
      const fireAccent = track === 'windrise-classic' ? true : (phraseIdx % 2 === 0);
      if (fireAccent) {
        orch.natureAccent(t + 1.15, scene === 'night', natureDest, rndFn);
      }
    }
    return res;
  }

  function resolveBgmScene(env = {}) {
    if (env.scene && BGM_SCENES.some(s => s.id === env.scene)) return env.scene;
    if (env.bossActive || bgmMode === 'boss') return 'boss';
    const z = String(env.zone || currentZone || '');
    if (z === 'ruins' || z === 'spire') return 'sky';
    const tod = Number.isFinite(env.worldTime) ? env.worldTime : timeOfDay;
    if (tod < 0.20 || tod > 0.79) return 'night';
    if ((tod >= 0.20 && tod <= 0.31) || (tod >= 0.65 && tod <= 0.79)) return 'sunset';
    return 'day';
  }

  /** Immediately schedule the next BGM phrase (supports all 3 tracks & 16 swappable instruments!). */
  function triggerNextBgmPhrase(sceneOverride = null) {
    if (!enabled) return false;
    if (sceneOverride && BGM_SCENES.some(s => s.id === sceneOverride)) {
      bgmScene = sceneOverride;
      bgmMode = sceneOverride === 'boss' ? 'boss' : 'explore';
    }
    if (!ensure()) return true;
    const anyStemActive = BGM_LAYERS.some(l => computeStemGain(bgmMix, l.id) > 0.001);
    const anySoloActive = BGM_LAYERS.some(l => Boolean(bgmMix.layers[l.id]?.solo));
    const orch = createZeldaOrchestra(
      ac,
      bgmBus,
      banks,
      bgmMix,
      () => { activeVoices++; },
      () => { activeVoices = Math.max(0, activeVoices - 1); }
    );
    const res = scheduleBgmPhrase(
      orch,
      bgmMix.track,
      bgmScene,
      bgmStep++,
      ac.currentTime + 0.02,
      rand,
      bgmMix.natureAccents,
      anyStemActive && !anySoloActive ? bgmBus?.preEq : null
    );
    bgmNextInterval = res.intervalSec;
    bgmClock = 0;
    bgmNowPlaying = res.label;
    return true;
  }

  /** Offline render & Pro Sound Director PCM audit (RMS, Peak, Tail Reverb Energy, Stereo Width, WAV). */
  async function analyzeBgmOffline(scene = 'day', phrases = 2, mixOverride = null) {
    const Offline = typeof window !== 'undefined' && (window.OfflineAudioContext || window.webkitOfflineAudioContext);
    if (!Offline) return null;
    const targetScene = BGM_SCENES.some(s => s.id === scene) ? scene : 'day';
    const count = clamp(Math.round(phrases), 1, 4);
    const activeMix = mixOverride ? normalizeBgmMix(mixOverride) : bgmMix;
    const estDur = targetScene === 'boss' ? (count * 1.7 + 2.6) : (count * 4.6 + 2.8);
    const sampleRate = 44100;
    const offline = new Offline(2, Math.ceil(sampleRate * estDur), sampleRate);

    const offBanks = createNoiseBanks(offline);
    const offBgmBus = buildBgmBus(offline, activeMix, offline.destination, volume * 0.72);
    const anyStemActive = BGM_LAYERS.some(l => computeStemGain(activeMix, l.id) > 0.001);
    const anySoloActive = BGM_LAYERS.some(l => Boolean(activeMix.layers[l.id]?.solo));

    const orch = createZeldaOrchestra(offline, offBgmBus, offBanks, activeMix);
    const seeded = makeSeededRand(hashString(`pal-bgm-${activeMix.track}-${targetScene}`));
    let cursor = 0.04;
    let lastLabel = '';
    for (let i = 0; i < count; i++) {
      const res = scheduleBgmPhrase(
        orch,
        activeMix.track,
        targetScene,
        i,
        cursor,
        seeded,
        activeMix.natureAccents,
        anyStemActive && !anySoloActive ? offBgmBus.preEq : null
      );
      lastLabel = res.label;
      cursor += res.intervalSec;
    }

    const rendered = await offline.startRendering();
    const L = rendered.getChannelData(0);
    const R = rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : L;
    let sumSq = 0, peak = 0, diffSq = 0;
    const tailStart = Math.max(0, Math.floor(L.length - sampleRate * 1.1));
    let tailSq = 0;
    for (let i = 0; i < L.length; i++) {
      const a = L[i], b = R[i];
      const e = (a * a + b * b) * 0.5;
      sumSq += e;
      if (i >= tailStart) tailSq += e;
      const d = a - b;
      diffSq += d * d;
      const m = Math.max(Math.abs(a), Math.abs(b));
      if (m > peak) peak = m;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, L.length));
    const rmsDb = rms > 1e-6 ? 20 * Math.log10(rms) : -120;
    const tailRms = Math.sqrt(tailSq / Math.max(1, L.length - tailStart));
    const tailRmsDb = tailRms > 1e-6 ? 20 * Math.log10(tailRms) : -120;
    const stereoDiff = Math.sqrt(diffSq / Math.max(1, L.length));
    const wavBlob = encodeWavStereo(rendered);
    return {
      ok: rms > 0.004 && peak <= 0.95 && wavBlob.size > 44,
      track: activeMix.track,
      scene: targetScene,
      label: lastLabel,
      rmsDb: Number(rmsDb.toFixed(2)),
      tailRmsDb: Number(tailRmsDb.toFixed(2)),
      peak: Number(peak.toFixed(4)),
      clipped: peak >= 0.995,
      stereoDiff: Number(stereoDiff.toFixed(5)),
      duration: Number(estDur.toFixed(2)),
      wavSize: wavBlob.size,
      wavBlob,
    };
  }

  async function renderBgmToWav(scene = 'day', phrases = 2, mixOverride = null) {
    const res = await analyzeBgmOffline(scene, phrases, mixOverride);
    return res ? res.wavBlob : null;
  }

  /** Compute combined dB frequency response across the 5 BGM EQ filters (uses real Web Audio getFrequencyResponse when live). */
  function getBgmEqCurve(freqs) {
    const fArr = freqs instanceof Float32Array ? freqs : new Float32Array(freqs);
    const dbOut = new Float32Array(fArr.length);
    if (!bgmMix.eq.enabled) return dbOut;
    if (ac && bgmBus?.eqFilters) {
      const mag = new Float32Array(fArr.length);
      const ph = new Float32Array(fArr.length);
      for (const b of BGM_EQ_BANDS) {
        const node = bgmBus.eqFilters[b.id];
        if (node && typeof node.getFrequencyResponse === 'function') {
          node.getFrequencyResponse(fArr, mag, ph);
          for (let i = 0; i < fArr.length; i++) {
            dbOut[i] += 20 * Math.log10(Math.max(1e-5, mag[i]));
          }
        }
      }
      return dbOut;
    }
    // Smooth analytical RBJ-like log-frequency bell/shelf approximation prior to AudioContext unlock
    for (let i = 0; i < fArr.length; i++) {
      const f = Math.max(20, fArr[i]);
      let sum = 0;
      for (const b of BGM_EQ_BANDS) {
        const g = bgmMix.eq.bands[b.id] || 0;
        if (!g) continue;
        const oct = Math.log2(f / b.freq);
        if (b.type === 'lowshelf') sum += g / (1 + Math.exp(oct * 2.4));
        else if (b.type === 'highshelf') sum += g / (1 + Math.exp(-oct * 2.4));
        else sum += g * Math.exp(-0.5 * Math.pow(oct * b.q * 1.65, 2));
      }
      dbOut[i] = sum;
    }
    return dbOut;
  }

  function update(dt, env = {}) {
    if (Number.isFinite(env.worldTime)) timeOfDay = env.worldTime;
    if (Number.isFinite(env.nearCoast)) nearCoastFactor = clamp(env.nearCoast, 0, 1);
    if (typeof env.zone === 'string' && env.zone) currentZone = env.zone;
    if (env.bossActive !== undefined) {
      const nextMode = env.bossActive ? 'boss' : 'explore';
      if (nextMode !== bgmMode) {
        bgmMode = nextMode;
        bgmStep = 0;
        bgmClock = 0;
        bgmNextInterval = 0.05;
      }
    }
    const nextScene = resolveBgmScene(env);
    if (nextScene !== bgmScene) {
      bgmScene = nextScene;
      bgmMode = nextScene === 'boss' ? 'boss' : 'explore';
      bgmStep = 0;
      bgmClock = 0;
      bgmNextInterval = 0.08;
    }
    if (!ac || ac.state !== 'running' || !enabled || !bgmEnabled) return;

    if (ambNodes) {
      const night = Math.max(0, 1 - Math.max(0, Math.sin((timeOfDay - 0.22) * Math.PI * 2) * 0.5 + 0.5) * 1.4);
      const skyAir = bgmScene === 'sky' ? 0.08 : 0;
      ambNodes.bedGain.gain.setTargetAtTime(0.09 + nearCoastFactor * 0.14 + night * 0.03 + skyAir, ac.currentTime, 0.35);
      ambNodes.lp.frequency.setTargetAtTime(280 + nearCoastFactor * 260 + skyAir * 1400 - night * 70, ac.currentTime, 0.35);
    }

    bgmClock += dt;
    if (bgmClock < bgmNextInterval) return;
    bgmClock -= bgmNextInterval;

    const anyStemActive = BGM_LAYERS.some(l => computeStemGain(bgmMix, l.id) > 0.001);
    const anySoloActive = BGM_LAYERS.some(l => Boolean(bgmMix.layers[l.id]?.solo));
    const orch = createZeldaOrchestra(
      ac,
      bgmBus,
      banks,
      bgmMix,
      () => { activeVoices++; },
      () => { activeVoices = Math.max(0, activeVoices - 1); }
    );
    const res = scheduleBgmPhrase(
      orch,
      bgmMix.track,
      bgmScene,
      bgmStep++,
      ac.currentTime + 0.015,
      rand,
      bgmMix.natureAccents,
      anyStemActive && !anySoloActive ? bgmBus?.preEq : null
    );
    bgmNextInterval = res.intervalSec;
    bgmNowPlaying = res.label;
  }

  function setBgmTrack(trackId) {
    if (!BGM_TRACKS.some(tr => tr.id === trackId)) return false;
    bgmMix.track = trackId;
    bgmStep = 0;
    bgmClock = 0;
    bgmNextInterval = 0.05;
    return true;
  }

  function setBgmNatureAccents(flag) {
    bgmMix.natureAccents = Boolean(flag);
    return true;
  }

  function setBgmLayer(layerId, patch = {}) {
    if (!bgmMix.layers[layerId]) return false;
    const meta = BGM_LAYERS.find(l => l.id === layerId);
    const cur = bgmMix.layers[layerId];
    let nextInst = cur.instrument || meta?.defaultInst || 'feltPiano';
    if (typeof patch.instrument === 'string' && patch.instrument) {
      const valid = BGM_INSTRUMENTS.find(ins => ins.id === patch.instrument && (!meta || ins.kind === meta.kind));
      if (valid) nextInst = valid.id;
    }
    bgmMix.layers[layerId] = {
      enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : cur.enabled,
      solo: patch.solo !== undefined ? Boolean(patch.solo) : cur.solo,
      gain: patch.gain !== undefined ? clamp(Number(patch.gain), 0, 1.8) : cur.gain,
      instrument: nextInst,
    };
    syncBgmBus();
    return true;
  }

  function setBgmEq(patch = {}) {
    if (patch.enabled !== undefined) bgmMix.eq.enabled = Boolean(patch.enabled);
    if (patch.bands && typeof patch.bands === 'object') {
      for (const b of BGM_EQ_BANDS) {
        if (patch.bands[b.id] !== undefined) {
          bgmMix.eq.bands[b.id] = clamp(Number(patch.bands[b.id]), -12, 12);
        }
      }
    }
    syncBgmBus();
    return true;
  }

  function setBgmSpace(patch = {}) {
    if (!patch || typeof patch !== 'object') return false;
    if (patch.reverb !== undefined) bgmMix.space.reverb = clamp(Number(patch.reverb), 0, 1.0);
    if (patch.preDelayMs !== undefined) bgmMix.space.preDelayMs = clamp(Number(patch.preDelayMs), 0, 80);
    if (patch.width !== undefined) bgmMix.space.width = clamp(Number(patch.width), 0, 1.5);
    if (patch.warmth !== undefined) bgmMix.space.warmth = clamp(Number(patch.warmth), 0, 1.0);
    syncBgmBus();
    return true;
  }

  function setBgmMix(nextMix) {
    bgmMix = normalizeBgmMix(nextMix);
    syncBgmBus();
    return true;
  }

  function getBgmMix() {
    return JSON.parse(JSON.stringify(bgmMix));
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
    if (next.bgmMix && typeof next.bgmMix === 'object') bgmMix = normalizeBgmMix(next.bgmMix);
    syncMix();
  }

  function setCueOverride(cueName, patch) {
    if (!cueName) return;
    if (!patch) delete cueOverrides[cueName];
    else cueOverrides[cueName] = { ...(cueOverrides[cueName] || {}), ...patch };
  }

  function reloadStoredSettings() {
    const latest = loadSfxOverrides();
    if (!latest) return false;
    if (latest.cues && typeof latest.cues === 'object') cueOverrides = { ...latest.cues };
    if (latest.bgmMix && typeof latest.bgmMix === 'object') bgmMix = normalizeBgmMix(latest.bgmMix);
    if (latest.master) {
      if (latest.master.power !== undefined) power = clamp(Number(latest.master.power), 0.3, 1.5);
      if (latest.master.random !== undefined) pitchRandom = clamp(Number(latest.master.random), 0, 0.25);
    }
    syncMix();
    return true;
  }

  const api = {
    play,
    playAt,
    playSynthSpec,
    renderCueToWav,
    analyzeCueOffline,
    triggerNextBgmPhrase,
    analyzeBgmOffline,
    renderBgmToWav,
    getBgmEqCurve,
    setBgmTrack,
    setBgmNatureAccents,
    setBgmLayer,
    setBgmEq,
    setBgmSpace,
    setBgmMix,
    getBgmMix,
    reloadStoredSettings,
    update,
    configure,
    setCueOverride,
    getCueOverrides: () => ({ ...cueOverrides }),
    getAnalyser: () => analyser,
    unlock: () => ensure(),
    stop: () => { enabled = false; syncMix(); },
    resume: () => { enabled = true; ensure(); syncMix(); },
    settings: () => ({ sound: enabled, bgm: bgmEnabled, volume, power, random: pitchRandom, reverb: reverbAmount }),
    getStats: () => ({
      ...stats,
      activeVoices,
      bgmMode,
      bgmScene,
      bgmTrack: bgmMix.track,
      bgmNatureAccents: Boolean(bgmMix.natureAccents),
      bgmNowPlaying,
      bgmStyle: 'modern-zelda-impressionist-orchestra',
      bgmActiveLayers: BGM_LAYERS.filter(l => computeStemGain(bgmMix, l.id) > 0.001).map(l => l.id),
      bgmEqEnabled: bgmMix.eq.enabled,
      ready: Boolean(ac),
      cueCount: SFX_CATALOG.length,
      engineVersion: '3.0-acoustic-remaster',
    }),
    catalog: SFX_CATALOG,
    bgmTracks: BGM_TRACKS,
    bgmInstruments: BGM_INSTRUMENTS,
    bgmScenes: BGM_SCENES,
    bgmLayers: BGM_LAYERS,
    bgmEqBands: BGM_EQ_BANDS,
  };

  if (typeof window !== 'undefined') window.PalSFX = api;
  return api;
}
