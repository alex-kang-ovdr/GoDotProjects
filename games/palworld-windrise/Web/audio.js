/**
 * Palworld Windrise — 3D Spatial Procedural Audio & Adaptive Soundscape Engine
 * Integrates & extends Google Drive `palworld-sfx-polish-20261207.zip` (PalSFX 18 cues)
 * with camera-relative stereo panning, distance rolloff, voice budgeting, cooldowns,
 * convolution reverb, species-pitched Pal chirps, island ambience, and adaptive BGM.
 *
 * Original procedural Web Audio synthesis only; contains zero copyrighted recordings.
 */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);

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

export function createPalAudio(initialOptions = {}) {
  let ac = null;
  let master = null;
  let compressor = null;
  let dry = null;
  let wet = null;
  let verb = null;
  let bgmGain = null;
  let ambGain = null;
  let noiseBuffer = null;

  let enabled = initialOptions.sound !== false;
  let bgmEnabled = initialOptions.bgm !== false;
  let volume = clamp(Number(initialOptions.sfxVolume ?? 0.75), 0, 1);
  let power = clamp(Number(initialOptions.power ?? 1.0), 0.3, 1.5);
  let pitchRandom = clamp(Number(initialOptions.random ?? 0.08), 0, 0.25);
  let reverbAmount = clamp(Number(initialOptions.reverb ?? 0.22), 0, 0.65);

  let activeVoices = 0;
  let bgmMode = 'explore'; // 'explore' | 'boss'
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

      master = ac.createGain();
      master.connect(compressor);
      compressor.connect(ac.destination);

      dry = ac.createGain();
      dry.connect(master);

      wet = ac.createGain();
      wet.connect(master);

      verb = ac.createConvolver();
      const len = Math.round(ac.sampleRate * 0.72);
      const ir = ac.createBuffer(2, len, ac.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = ir.getChannelData(c);
        for (let i = 0; i < len; i++) {
          const decay = Math.pow(1 - i / len, 2.35);
          d[i] = (Math.random() * 2 - 1) * decay * 0.32;
        }
      }
      verb.buffer = ir;
      verb.connect(wet);

      // Shared 1.5s white noise buffer for zero-alloc noise hits
      const nLen = Math.round(ac.sampleRate * 1.5);
      noiseBuffer = ac.createBuffer(1, nLen, ac.sampleRate);
      const nd = noiseBuffer.getChannelData(0);
      for (let i = 0; i < nLen; i++) nd[i] = Math.random() * 2 - 1;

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
      // Gentle filtered ocean breeze / wind bed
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

  function makeEnv(t, d, v = 1, dest = null) {
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + 0.007);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.024, d));
    if (dest) {
      g.connect(dest);
    } else {
      g.connect(dry);
      g.connect(verb);
    }
    return g;
  }

  function makePan(pan) {
    if (typeof ac.createStereoPanner === 'function') {
      const st = ac.createStereoPanner();
      st.pan.value = clamp(pan, -1, 1);
      return st;
    }
    return null;
  }

  function tone(t, d, f1, f2, vol = 0.2, kind = 'sine', pan = 0, dest = null) {
    if (!ac) return;
    const o = ac.createOscillator();
    o.type = kind;
    o.frequency.setValueAtTime(Math.max(25, f1), t);
    o.frequency.exponentialRampToValueAtTime(Math.max(25, f2), t + Math.max(0.015, d));
    const gain = makeEnv(t, d, vol * power, dest);
    const st = makePan(pan);
    if (st) {
      o.connect(st);
      st.connect(gain);
    } else {
      o.connect(gain);
    }
    activeVoices++;
    o.onended = () => { activeVoices = Math.max(0, activeVoices - 1); };
    o.start(t);
    o.stop(t + d + 0.035);
  }

  function noise(t, d, vol = 0.15, hp = 250, lp = 12000, pan = 0, dest = null) {
    if (!ac || !noiseBuffer) return;
    const src = ac.createBufferSource();
    src.buffer = noiseBuffer;
    const hi = ac.createBiquadFilter();
    const lo = ac.createBiquadFilter();
    hi.type = 'highpass';
    hi.frequency.value = hp;
    lo.type = 'lowpass';
    lo.frequency.value = lp;
    hi.connect(lo);
    const gain = makeEnv(t, d, vol * power, dest);
    const st = makePan(pan);
    if (st) {
      lo.connect(st);
      st.connect(gain);
    } else {
      lo.connect(gain);
    }
    activeVoices++;
    src.onended = () => { activeVoices = Math.max(0, activeVoices - 1); };
    src.connect(hi);
    const offset = rand(0, Math.max(0.01, noiseBuffer.duration - d - 0.02));
    src.start(t, offset, d + 0.02);
  }

  function chime(t, notes = [660, 880, 1100], step = 0.085, d = 0.32, vol = 0.095, pan = 0) {
    notes.forEach((f, i) => {
      const p = clamp(pan + (i % 2 ? 0.25 : -0.25), -1, 1);
      tone(t + i * step, d, f, f * 0.992, vol, 'sine', p);
      tone(t + i * step, d * 0.65, f * 2, f * 1.98, vol * 0.28, 'triangle', p);
    });
  }

  function play(name, opts = {}) {
    stats.lastCue = name;
    if (!enabled) return false;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const cd = COOLDOWNS_MS[name] || 0;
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
    if (!ensure()) return true; // Headless / no-AudioContext environments still track cue cleanly

    const x = clamp(Number(opts.x ?? 0), -1, 1);
    const pitchShift = Number(opts.pitchShift ?? 1);
    const t = ac.currentTime + 0.006;
    const pitch = (1 + rand(-1, 1) * pitchRandom) * pitchShift;
    const T = (delay, d, a, b, v, type = 'sine', pan) =>
      tone(t + delay, d, a * pitch, b * pitch, v * intensity, type, pan === undefined ? x : pan);
    const N = (delay, d, v, hp, lp) =>
      noise(t + delay, d, v * intensity, hp, lp, x);

    switch (name) {
      case 'step': {
        const surf = opts.surface || 'grass';
        if (surf === 'sand') {
          N(0, 0.08, 0.13, 420, 2600);
          T(0, 0.05, 92, 62, 0.035, 'triangle');
        } else if (surf === 'path') {
          N(0, 0.055, 0.14, 240, 2200);
          T(0, 0.06, 130, 78, 0.06, 'triangle');
        } else {
          N(0, 0.068, 0.14, 85, 1250);
          T(0, 0.072, 108, 68, 0.055, 'triangle');
        }
        break;
      }
      case 'jump':
        T(0, 0.16, 175, 430, 0.095, 'triangle');
        N(0, 0.13, 0.085, 700, 4800);
        break;
      case 'land':
        T(0, 0.20, 155, 42, 0.17, 'sine');
        N(0.006, 0.16, 0.18, 55, 1850);
        break;
      case 'dodge':
        N(0, 0.22, 0.19, 500, 6200);
        T(0, 0.18, 360, 140, 0.08, 'triangle');
        break;
      case 'bowDraw':
        T(0, 0.24, 180, 275, 0.045, 'triangle');
        N(0.02, 0.18, 0.035, 900, 3200);
        break;
      case 'bowFull':
        T(0, 0.14, 880, 1180, 0.07, 'sine');
        T(0.03, 0.16, 1320, 1320, 0.045, 'triangle');
        break;
      case 'arrow':
        T(0, 0.19, 660, 195, 0.105, 'sawtooth');
        N(0.02, 0.17, 0.12, 950, 10200);
        T(0.05, 0.10, 790, 480, 0.045, 'sine');
        break;
      case 'melee':
      case 'hit':
        N(0, 0.14, 0.18, 220, 6700);
        T(0.035, 0.12, 168, 60, 0.20, 'triangle');
        N(0.055, 0.065, 0.17, 550, 4800);
        break;
      case 'crit':
        T(0, 0.18, 190, 52, 0.22, 'triangle');
        N(0, 0.13, 0.20, 400, 9200);
        chime(t + 0.02, [880, 1318, 1760], 0.045, 0.22, 0.085, x);
        break;
      case 'resist':
        T(0, 0.13, 140, 88, 0.12, 'sine');
        N(0, 0.08, 0.07, 180, 1400);
        break;
      case 'hurt':
        T(0, 0.24, 145, 48, 0.22, 'sawtooth');
        N(0, 0.16, 0.17, 90, 2200);
        T(0.06, 0.14, 240, 165, 0.08, 'triangle');
        break;
      case 'fire':
        N(0, 0.37, 0.23, 80, 6800);
        T(0, 0.29, 170, 58, 0.14, 'sawtooth');
        N(0.12, 0.24, 0.11, 1100, 12500);
        break;
      case 'breath':
        N(0, 0.22, 0.16, 110, 5400);
        T(0, 0.18, 145, 95, 0.08, 'sawtooth');
        break;
      case 'water':
        N(0, 0.28, 0.22, 100, 6200);
        T(0, 0.21, 570, 120, 0.15, 'sine');
        for (let i = 0; i < 4; i++) T(0.09 + i * 0.055, 0.12, rand(420, 1280), rand(180, 410), 0.055, 'sine', clamp(x + rand(-0.4, 0.4), -1, 1));
        break;
      case 'ice':
        N(0, 0.21, 0.11, 2500, 16000);
        [950, 1425, 2150].forEach((f, i) => T(i * 0.025, 0.36, f, f * 0.72, 0.075, 'sine', clamp(x + rand(-0.35, 0.35), -1, 1)));
        break;
      case 'electric':
        for (let i = 0; i < 6; i++) {
          N(i * 0.028, 0.032, 0.15, 950, 18000);
          T(i * 0.025, 0.05, rand(340, 1900), rand(95, 620), 0.055, 'square', clamp(x + rand(-0.5, 0.5), -1, 1));
        }
        break;
      case 'wind':
      case 'air':
        N(0, 0.33, 0.20, 600, 9000);
        T(0, 0.25, 680, 180, 0.08, 'sawtooth');
        N(0.10, 0.16, 0.09, 1500, 12000);
        break;
      case 'leaf':
        N(0, 0.24, 0.17, 1200, 11000);
        T(0, 0.16, 820, 320, 0.085, 'triangle');
        T(0.06, 0.14, 1080, 520, 0.055, 'sine');
        break;
      case 'ground':
        T(0, 0.32, 130, 38, 0.23, 'triangle');
        N(0, 0.28, 0.22, 50, 2100);
        N(0.08, 0.18, 0.12, 420, 5200);
        break;
      case 'dark':
        T(0, 0.38, 220, 72, 0.15, 'sawtooth');
        T(0.04, 0.34, 311, 105, 0.10, 'triangle');
        N(0, 0.28, 0.12, 180, 3600);
        break;
      case 'dragon':
        T(0, 0.34, 185, 520, 0.14, 'sawtooth');
        T(0.06, 0.36, 440, 165, 0.13, 'triangle');
        chime(t + 0.05, [622, 932, 1244], 0.05, 0.26, 0.065, x);
        N(0, 0.28, 0.15, 320, 9200);
        break;
      case 'poison':
        N(0, 0.25, 0.11, 350, 4200);
        for (let i = 0; i < 4; i++) T(i * 0.065, 0.11, rand(220, 460), rand(520, 820), 0.06, 'sine', clamp(x + rand(-0.3, 0.3), -1, 1));
        break;
      case 'aimLock':
        T(0, 0.10, 620, 880, 0.065, 'sine');
        T(0.04, 0.11, 980, 1180, 0.045, 'triangle');
        break;
      case 'captureThrow':
        T(0, 0.20, 260, 980, 0.12, 'sine');
        N(0, 0.14, 0.13, 750, 10500);
        break;
      case 'capture':
        T(0, 0.20, 240, 990, 0.13, 'sine');
        N(0, 0.14, 0.13, 700, 10000);
        T(0.16, 0.36, 940, 260, 0.16, 'triangle');
        N(0.24, 0.22, 0.13, 300, 7200);
        break;
      case 'captureWobble': {
        const stage = Number(opts.stage || 0);
        const mult = 1 + stage * 0.26;
        T(0, 0.22, 420 * mult, 560 * mult, 0.125, 'sine');
        T(0.045, 0.16, 630 * mult, 460 * mult, 0.055, 'triangle');
        T(0.10, 0.18, 840 * mult, 960 * mult, 0.06, 'sine');
        break;
      }
      case 'bounce':
        T(0, 0.18, 720, 310, 0.16, 'triangle');
        T(0.02, 0.12, 1280, 860, 0.08, 'sine');
        N(0, 0.09, 0.14, 1100, 9000);
        break;
      case 'success':
        chime(t, [523.25, 659.25, 783.99, 1046.5, 1174.66], 0.082, 0.56, 0.11, x);
        N(0.26, 0.24, 0.075, 2400, 14500);
        break;
      case 'escape':
        T(0, 0.42, 520, 125, 0.20, 'sawtooth');
        N(0.06, 0.24, 0.19, 130, 12000);
        break;
      case 'wood':
        T(0, 0.15, 230, 70, 0.15, 'triangle');
        N(0, 0.14, 0.24, 80, 2800);
        N(0.08, 0.12, 0.09, 950, 8500);
        break;
      case 'treeFall':
        T(0, 0.45, 180, 52, 0.17, 'sawtooth');
        N(0.18, 0.36, 0.20, 90, 2600);
        T(0.42, 0.24, 98, 36, 0.21, 'sine');
        break;
      case 'stone':
        T(0, 0.12, 560, 210, 0.15, 'triangle');
        N(0, 0.18, 0.23, 800, 16000);
        for (let i = 0; i < 3; i++) T(0.07 + i * 0.05, 0.11, rand(480, 1100), rand(160, 380), 0.032, 'sine');
        break;
      case 'crystal':
        N(0, 0.14, 0.12, 2200, 16000);
        chime(t, [1046, 1397, 1760], 0.04, 0.34, 0.085, x);
        break;
      case 'berry':
        N(0, 0.12, 0.11, 1400, 8500);
        T(0.02, 0.11, 520, 760, 0.07, 'sine');
        break;
      case 'eat':
        N(0, 0.08, 0.11, 1200, 6200);
        N(0.12, 0.09, 0.10, 1100, 5800);
        chime(t + 0.18, [587, 740, 880], 0.06, 0.24, 0.065, x);
        break;
      case 'craft':
      case 'build':
        N(0, 0.10, 0.10, 650, 7000);
        T(0.05, 0.20, 510, 770, 0.11, 'triangle');
        chime(t + 0.20, [659.25, 880, 1046.5], 0.065, 0.28, 0.085, x);
        break;
      case 'pal':
        T(0, 0.36, 195, 690, 0.125, 'triangle');
        chime(t + 0.11, [784, 988, 1175], 0.055, 0.30, 0.09, x);
        N(0.04, 0.20, 0.07, 2100, 14000);
        break;
      case 'recall':
        T(0, 0.28, 720, 210, 0.11, 'triangle');
        T(0.05, 0.22, 1080, 420, 0.06, 'sine');
        break;
      case 'palChirp': {
        const h = hashString(String(opts.speciesId || 'wool'));
        const base = 240 + (h % 560);
        const rise = (h >> 8) % 2 ? 1.38 : 0.76;
        const kind = (h >> 10) % 3 === 0 ? 'triangle' : 'sine';
        T(0, 0.14, base, base * rise, 0.075, kind);
        T(0.11, 0.15, base * rise * 0.92, base * (rise > 1 ? 1.52 : 0.68), 0.06, kind);
        break;
      }
      case 'bossEncounter':
        T(0, 0.95, 92, 65, 0.24, 'sawtooth', 0);
        T(0.04, 0.90, 138, 98, 0.16, 'triangle', 0);
        chime(t + 0.18, [311.13, 369.99, 466.16, 622.25], 0.11, 0.55, 0.095, 0);
        N(0, 0.45, 0.16, 140, 2800);
        break;
      case 'bossDefeat':
        T(0, 0.60, 130.81, 65.41, 0.20, 'triangle', 0);
        chime(t + 0.08, [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98], 0.09, 0.72, 0.11, 0);
        N(0.2, 0.35, 0.08, 2000, 14000);
        break;
      case 'levelup':
        chime(t, [587.33, 739.99, 880, 1174.66, 1479.98], 0.075, 0.48, 0.105, 0);
        break;
      case 'quest':
        chime(t, [659.25, 880, 1318.5], 0.07, 0.36, 0.09, 0);
        break;
      case 'work':
        T(0, 0.09, 420, 560, 0.055, 'triangle');
        N(0, 0.07, 0.05, 600, 4200);
        break;
      case 'ui':
      default:
        T(0, 0.11, 740, 980, 0.07, 'sine');
        break;
    }
    return true;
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
    // Camera right vector from column 0 of matrixWorld
    const m = camera.matrixWorld?.elements;
    let pan = 0;
    if (m && dist > 0.01) {
      const rx = m[0], ry = m[1], rz = m[2];
      pan = clamp((dx * rx + dy * ry + dz * rz) / dist, -0.92, 0.92);
    }
    const falloff = clamp(1 - (dist / MAX_DISTANCE) ** 1.35, 0.12, 1);
    return play(name, { ...opts, x: pan, intensity: (opts.intensity ?? 1) * falloff });
  }

  // Soft adaptive Windrise Meadow exploration & Alpha Boss battle procedural music stepper
  const EXPLORE_CHORDS = [
    [261.63, 329.63, 392.0, 493.88], // Cmaj7
    [220.0, 261.63, 329.63, 392.0],  // Am7
    [174.61, 220.0, 261.63, 329.63], // Fmaj7
    [196.0, 246.94, 293.66, 392.0],  // G6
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

    // Modulate ocean wind bed by coast proximity & time of day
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
      tone(t, 0.20, bass, bass * 0.99, 0.14, 'sawtooth', 0, bgmGain);
      if (bgmStep % 2 === 0) {
        noise(t, 0.06, 0.09, 120, 1400, 0, bgmGain);
        const lead = BOSS_LEAD[(bgmStep >> 1) % BOSS_LEAD.length];
        tone(t, 0.26, lead, lead * 1.003, 0.065, 'triangle', bgmStep % 4 === 0 ? -0.35 : 0.35, bgmGain);
      }
    } else {
      const bar = Math.floor(bgmStep / 4) % EXPLORE_CHORDS.length;
      const beat = bgmStep % 4;
      const chord = EXPLORE_CHORDS[bar];
      // Airy warm pad chord on bar downbeat
      if (beat === 0) {
        chord.forEach((f, i) => tone(t, 2.6, f, f * 1.001, 0.042, 'sine', (i - 1.5) * 0.3, bgmGain));
      }
      // Gentle pentatonic harp pluck
      if (beat === 0 || beat === 2 || (beat === 3 && Math.random() < 0.45)) {
        const note = EXPLORE_MELODY[(bgmStep + bar) % EXPLORE_MELODY.length];
        const nightDrop = (timeOfDay < 0.22 || timeOfDay > 0.78) ? 0.5 : 1;
        tone(t, 0.65, note * nightDrop, note * nightDrop * 0.996, 0.048, 'triangle', rand(-0.4, 0.4), bgmGain);
      }
      // Subtle distant birdsong chirp during daytime or night cricket shimmer at night
      if (beat === 1 && Math.random() < 0.22) {
        if (timeOfDay >= 0.24 && timeOfDay <= 0.74) {
          const bf = rand(1850, 2600);
          tone(t, 0.09, bf, bf * 1.24, 0.025, 'sine', rand(-0.7, 0.7), ambGain);
          tone(t + 0.11, 0.11, bf * 1.18, bf * 0.94, 0.022, 'sine', rand(-0.7, 0.7), ambGain);
        } else {
          const cf = rand(3600, 4200);
          tone(t, 0.05, cf, cf * 1.02, 0.015, 'sine', rand(-0.8, 0.8), ambGain);
          tone(t + 0.07, 0.05, cf, cf * 1.02, 0.015, 'sine', rand(-0.8, 0.8), ambGain);
        }
      }
    }
    bgmStep++;
  }

  function configure(next = {}) {
    if (next.sound !== undefined) enabled = Boolean(next.sound);
    if (next.bgm !== undefined) bgmEnabled = Boolean(next.bgm);
    if (next.sfxVolume !== undefined) volume = clamp(Number(next.sfxVolume), 0, 1);
    if (next.reverb !== undefined) reverbAmount = clamp(Number(next.reverb), 0, 0.65);
    if (next.power !== undefined) power = clamp(Number(next.power), 0.3, 1.5);
    if (next.random !== undefined) pitchRandom = clamp(Number(next.random), 0, 0.25);
    syncMix();
  }

  const api = {
    play,
    playAt,
    update,
    configure,
    unlock: () => ensure(),
    stop: () => { enabled = false; syncMix(); },
    resume: () => { enabled = true; ensure(); syncMix(); },
    settings: () => ({ sound: enabled, bgm: bgmEnabled, volume, power, random: pitchRandom, reverb: reverbAmount }),
    getStats: () => ({ ...stats, activeVoices, bgmMode, ready: Boolean(ac) }),
  };

  if (typeof window !== 'undefined') window.PalSFX = api;
  return api;
}
