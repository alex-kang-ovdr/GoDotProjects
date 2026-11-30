'use strict';

// PlayForge AudioLab — Zero-Dependency Audio Codec, Binary Validator & Demo Synthesizer
// - Validates RIFF WAV / MP3 / OGG / FLAC binary buffers & extracts duration / sampleRate / SHA-256
// - Wraps raw signed 16-bit LE PCM (e.g. ElevenLabs pcm_44100) into standard RIFF WAV containers
// - Synthesizes musical Exploration/Building/Combat BGM, Ambience, and Short Game SFX in Simulation Mode

const crypto = require('node:crypto');

const MAX_AUDIO_BYTES = 80 * 1024 * 1024;
const MIN_AUDIO_BYTES = 64;

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function hashSeed(str) {
  const digest = crypto.createHash('sha256').update(String(str || 'audio-lab')).digest();
  return digest.readUInt32LE(0) || 1337;
}

function createRng(seed) {
  let s = (Number(seed) >>> 0) || 0x9e3779b9;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Wraps raw signed 16-bit little-endian PCM bytes into a standard RIFF WAVE header.
 */
function wrapPcmAsWav(pcmBuffer, options = {}) {
  const sampleRate = Number(options.sampleRate) || 44100;
  const channels = Number(options.channels) || 1;
  const bitsPerSample = Number(options.bitsPerSample) || 16;
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const dataSize = pcmBuffer.length;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 4, 'ascii');
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8, 4, 'ascii');
  header.write('fmt ', 12, 4, 'ascii');
  header.writeUInt32LE(16, 16); // PCM fmt chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 4, 'ascii');
  header.writeUInt32LE(dataSize, 40);
  return Buffer.concat([header, pcmBuffer]);
}

function encodeStereoFloatToWav(left, right, sampleRate = 44100) {
  const frames = Math.min(left.length, right.length);
  const pcm = Buffer.allocUnsafe(frames * 4);
  // Soft peak normalize to -1.2 dBFS (~0.87) so demo audio never clips
  let peak = 0;
  for (let i = 0; i < frames; i++) {
    const al = Math.abs(left[i]);
    const ar = Math.abs(right[i]);
    if (al > peak) peak = al;
    if (ar > peak) peak = ar;
  }
  const gain = peak > 0.001 ? Math.min(1.0, 0.87 / peak) : 1.0;
  for (let i = 0; i < frames; i++) {
    const l = Math.round(clamp(left[i] * gain, -1, 1) * 32767);
    const r = Math.round(clamp(right[i] * gain, -1, 1) * 32767);
    pcm.writeInt16LE(l, i * 4);
    pcm.writeInt16LE(r, i * 4 + 2);
  }
  return wrapPcmAsWav(pcm, { sampleRate, channels: 2, bitsPerSample: 16 });
}

function parseWavMetadata(buf) {
  if (buf.length < 44) return null;
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return null;
  let offset = 12;
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let audioFormat = 0;
  let dataBytes = 0;
  let dataOffset = 0;

  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString('ascii', offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;
    if (chunkId === 'fmt ' && bodyStart + 16 <= buf.length) {
      audioFormat = buf.readUInt16LE(bodyStart);
      channels = buf.readUInt16LE(bodyStart + 2);
      sampleRate = buf.readUInt32LE(bodyStart + 4);
      bitsPerSample = buf.readUInt16LE(bodyStart + 14);
    } else if (chunkId === 'data') {
      dataOffset = bodyStart;
      dataBytes = Math.min(chunkSize, buf.length - bodyStart);
      break;
    }
    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (!sampleRate || !channels || !bitsPerSample) return null;
  const bytesPerFrame = channels * (bitsPerSample / 8);
  const frames = bytesPerFrame > 0 ? Math.floor(dataBytes / bytesPerFrame) : 0;
  const durationSec = sampleRate > 0 ? Number((frames / sampleRate).toFixed(3)) : 0;

  // Quick RMS/Peak scan over 16-bit PCM (sampled stride for speed)
  let peak = 0;
  if (audioFormat === 1 && bitsPerSample === 16 && dataOffset > 0 && dataBytes >= 2) {
    const stride = Math.max(2, Math.floor(dataBytes / 4096) * 2);
    for (let p = dataOffset; p + 1 < dataOffset + dataBytes; p += stride) {
      const s = Math.abs(buf.readInt16LE(p)) / 32768;
      if (s > peak) peak = s;
    }
  }
  const peakDb = peak > 0 ? Number((20 * Math.log10(peak)).toFixed(1)) : -96;

  return {
    format: 'wav',
    mimeType: 'audio/wav',
    sampleRate,
    channels,
    bitsPerSample,
    durationSec,
    peakDb,
  };
}

function detectMp3(buf) {
  if (buf.length < 4) return null;
  let offset = 0;
  // ID3v2 header
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
    if (buf.length < 10) return null;
    const tagSize =
      ((buf[6] & 0x7f) << 21) |
      ((buf[7] & 0x7f) << 14) |
      ((buf[8] & 0x7f) << 7) |
      (buf[9] & 0x7f);
    offset = Math.min(buf.length, 10 + tagSize);
  }
  // Look for MPEG frame sync (11 set bits: 0xFF, (b1 & 0xE0) === 0xE0)
  const scanLimit = Math.min(buf.length - 4, offset + 4096);
  let framePos = -1;
  for (let i = offset; i <= scanLimit; i++) {
    if (buf[i] === 0xff && (buf[i + 1] & 0xe0) === 0xe0 && (buf[i + 1] & 0x18) !== 0x08 && (buf[i + 1] & 0x06) !== 0x00) {
      framePos = i;
      break;
    }
  }
  if (framePos < 0 && offset === 0) return null;

  const sampleRatesMpeg1 = [44100, 48000, 32000];
  const bitratesMpeg1L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
  let sampleRate = 44100;
  let bitrateKbps = 128;
  let channels = 2;

  if (framePos >= 0) {
    const b1 = buf[framePos + 1];
    const b2 = buf[framePos + 2];
    const b3 = buf[framePos + 3];
    const versionBits = (b1 >> 3) & 0x03;
    const brIdx = (b2 >> 4) & 0x0f;
    const srIdx = (b2 >> 2) & 0x03;
    const chMode = (b3 >> 6) & 0x03;
    if (versionBits === 3 && srIdx < 3) sampleRate = sampleRatesMpeg1[srIdx];
    else if (versionBits === 2 && srIdx < 3) sampleRate = sampleRatesMpeg1[srIdx] / 2;
    if (versionBits === 3 && bitratesMpeg1L3[brIdx]) bitrateKbps = bitratesMpeg1L3[brIdx];
    channels = chMode === 3 ? 1 : 2;
  }

  const audioBytes = Math.max(0, buf.length - Math.max(0, framePos));
  const durationSec = bitrateKbps > 0 ? Number(((audioBytes * 8) / (bitrateKbps * 1000)).toFixed(2)) : 0;

  return {
    format: 'mp3',
    mimeType: 'audio/mpeg',
    sampleRate,
    channels,
    bitrateKbps,
    durationSec,
  };
}

function validateAudioBuffer(buf, options = {}) {
  if (!Buffer.isBuffer(buf)) {
    throw Object.assign(new Error('Audio payload must be a Buffer'), { code: 'INVALID_AUDIO_TYPE' });
  }
  if (buf.length < MIN_AUDIO_BYTES) {
    throw Object.assign(new Error(`Audio buffer too small (${buf.length} bytes)`), { code: 'AUDIO_TOO_SMALL' });
  }
  if (buf.length > MAX_AUDIO_BYTES) {
    throw Object.assign(new Error(`Audio buffer exceeds ${MAX_AUDIO_BYTES} bytes`), { code: 'AUDIO_TOO_LARGE' });
  }

  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

  // 1. RIFF WAVE
  const wav = parseWavMetadata(buf);
  if (wav) {
    return { ok: true, ...wav, bytes: buf.length, sha256 };
  }

  // 2. OGG
  if (buf.toString('ascii', 0, 4) === 'OggS') {
    return {
      ok: true,
      format: 'ogg',
      mimeType: 'audio/ogg',
      sampleRate: 44100,
      channels: 2,
      durationSec: Number(options.durationHint) || 0,
      bytes: buf.length,
      sha256,
    };
  }

  // 3. FLAC
  if (buf.toString('ascii', 0, 4) === 'fLaC') {
    return {
      ok: true,
      format: 'flac',
      mimeType: 'audio/flac',
      sampleRate: 44100,
      channels: 2,
      durationSec: Number(options.durationHint) || 0,
      bytes: buf.length,
      sha256,
    };
  }

  // 4. MP3 (ID3v2 or MPEG frame sync)
  const mp3 = detectMp3(buf);
  if (mp3) {
    return {
      ok: true,
      ...mp3,
      durationSec: mp3.durationSec || Number(options.durationHint) || 0,
      bytes: buf.length,
      sha256,
    };
  }

  throw Object.assign(new Error('Unrecognized or corrupt audio header (expected WAV/MP3/OGG/FLAC)'), {
    code: 'UNSUPPORTED_AUDIO_HEADER',
  });
}

/**
 * Generates real playable 44.1kHz stereo WAV audio tailored to the requested game-audio category,
 * kind (BGM / Ambience / Short SFX), prompt keywords, BPM, duration, and seed.
 * Used in Simulation Mode so users can audition waveforms, seamless loops, crossfade state mixing,
 * and SFX trigger pads at zero API credit cost before entering API keys.
 */
function synthesizeDemoAudio(spec = {}) {
  const sampleRate = Number(spec.sampleRate) || 44100;
  const kind = spec.kind || (spec.provider === 'elevenlabs' ? 'sfx' : 'bgm');
  const category = spec.category || 'exploration';
  const promptLower = String(spec.prompt || '').toLowerCase();
  const seed = Number.isInteger(Number(spec.seed)) && Number(spec.seed) > 0
    ? Number(spec.seed)
    : hashSeed(`${spec.prompt || ''}|${category}|${kind}|${spec.variationIndex || 0}`);
  const rng = createRng(seed);

  // Keep simulation WAV rendering fast & snappy while honoring duration cleanly
  const requestedDuration = Number(spec.duration);
  let durationSec;
  if (kind === 'sfx') {
    durationSec = clamp(Number.isFinite(requestedDuration) && requestedDuration > 0 ? requestedDuration : 1.4, 0.25, 12);
  } else {
    // Cap simulation synthesis at 24s (aligned to full musical bars) so generation is <150ms and lightweight
    const raw = Number.isFinite(requestedDuration) && requestedDuration > 0 ? requestedDuration : 12;
    durationSec = clamp(raw, 4, 24);
  }

  if (kind === 'bgm') {
    const bpm = clamp(
      Number(spec.bpm) || (category === 'combat' ? 142 : category === 'building' ? 110 : 92),
      64,
      180
    );
    const barSec = (60 / bpm) * 4;
    const bars = Math.max(2, Math.round(durationSec / barSec));
    durationSec = bars * barSec;
    return synthesizeBgmWav({ sampleRate, durationSec, bpm, category, promptLower, rng });
  }

  if (kind === 'ambience') {
    return synthesizeAmbienceWav({ sampleRate, durationSec, category, promptLower, rng });
  }

  return synthesizeSfxWav({ sampleRate, durationSec, category, promptLower, rng, variationIndex: Number(spec.variationIndex) || 0 });
}

function synthesizeBgmWav({ sampleRate, durationSec, bpm, category, promptLower, rng }) {
  const frames = Math.floor(sampleRate * durationSec);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);

  const beatSec = 60 / bpm;
  const stepSec = beatSec / 4; // 16th-note grid

  // Distinct musical chord progressions & scales for Exploration / Building / Combat
  const progressions = {
    exploration: [
      [50, 57, 62, 65, 69], // Dm9 (D Dorian)
      [55, 62, 67, 71, 74], // Gmaj
      [48, 55, 60, 64, 67], // Cmaj
      [50, 57, 62, 67, 69], // Dsus4
    ],
    building: [
      [48, 55, 60, 64, 67], // Cmaj
      [55, 59, 62, 67, 71], // Gmaj
      [57, 60, 64, 69, 72], // Am7
      [53, 57, 60, 65, 69], // Fmaj7
    ],
    combat: [
      [50, 57, 62, 65, 69], // Dm
      [46, 53, 58, 62, 65], // Bb
      [48, 55, 60, 63, 67], // Cm
      [45, 52, 57, 61, 64], // A7
    ],
  };

  const chords = progressions[category] || progressions.exploration;
  const transpose = Math.floor((rng() - 0.5) * 4); // subtle key variation per seed
  const arpPattern = category === 'combat'
    ? [0, 2, 1, 3, 2, 4, 3, 2, 0, 2, 4, 3, 2, 1, 2, 3]
    : category === 'building'
      ? [0, 2, 4, 2, 1, 3, 4, 2, 0, 2, 3, 4, 2, 1, 2, 0]
      : [0, -1, 2, -1, 4, -1, 3, 2, 1, -1, 3, -1, 4, -1, 2, -1];

  const totalSteps = Math.floor(durationSec / stepSec);
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.04), Math.floor(frames / 8));

  // Layer 1: Warm stereo pad + bass per bar
  const barSamples = Math.floor(beatSec * 4 * sampleRate);
  for (let i = 0; i < frames; i++) {
    const t = i / sampleRate;
    const barIdx = Math.floor(i / barSamples);
    const barFrac = (i % barSamples) / barSamples;
    const chord = chords[barIdx % chords.length];
    const padEnv = Math.sin(Math.min(1, barFrac * 6) * (Math.PI / 2)) *
                   Math.sin(Math.min(1, (1 - barFrac) * 6) * (Math.PI / 2));

    let padL = 0;
    let padR = 0;
    for (let n = 0; n < chord.length; n++) {
      const hz = midiToHz(chord[n] + transpose);
      const detune = (n - 2) * 0.35;
      const wL = Math.sin(2 * Math.PI * (hz + detune) * t);
      const wR = Math.sin(2 * Math.PI * (hz - detune) * t);
      const harm = category === 'combat'
        ? 0.25 * Math.sin(2 * Math.PI * hz * 2 * t) + 0.14 * Math.sin(2 * Math.PI * hz * 3 * t)
        : 0.16 * Math.sin(2 * Math.PI * hz * 2 * t);
      const amp = (n === 0 ? 0.14 : 0.075);
      padL += (wL + harm) * amp;
      padR += (wR + harm) * amp;
    }

    // Sub bass note on root
    const bassHz = midiToHz(chord[0] - 12 + transpose);
    const bassPulse = category === 'combat'
      ? Math.pow(0.5 + 0.5 * Math.sin(2 * Math.PI * (bpm / 60) * 2 * t), 2)
      : 0.7 + 0.3 * Math.sin(2 * Math.PI * (bpm / 120) * t);
    const bass = Math.sin(2 * Math.PI * bassHz * t) * 0.22 * bassPulse;

    const padLevel = category === 'combat' ? 0.55 : category === 'building' ? 0.42 : 0.72;
    left[i] += padL * padEnv * padLevel + bass;
    right[i] += padR * padEnv * padLevel + bass;
  }

  // Layer 2: Plucked lead / marimba / ostinato + percussion per 16th step
  for (let step = 0; step < totalSteps; step++) {
    const startIdx = Math.floor(step * stepSec * sampleRate);
    const barIdx = Math.floor(step / 16);
    const stepInBar = step % 16;
    const chord = chords[barIdx % chords.length];
    const patIdx = arpPattern[stepInBar];

    if (patIdx >= 0) {
      const midi = chord[patIdx % chord.length] + 12 + transpose;
      const hz = midiToHz(midi);
      const noteDur = category === 'building' ? stepSec * 1.6 : category === 'combat' ? stepSec * 0.95 : stepSec * 2.8;
      const noteLen = Math.min(frames - startIdx, Math.floor(noteDur * sampleRate));
      const pan = 0.5 + 0.32 * Math.sin(step * 0.9);
      const gL = Math.cos(pan * Math.PI * 0.5);
      const gR = Math.sin(pan * Math.PI * 0.5);

      for (let k = 0; k < noteLen; k++) {
        const lt = k / sampleRate;
        const env = Math.min(1, lt / 0.008) * Math.exp(-lt / (noteDur * 0.42));
        let sig;
        if (category === 'building') {
          // Warm marimba / wood pluck
          sig = Math.sin(2 * Math.PI * hz * lt) + 0.28 * Math.sin(2 * Math.PI * hz * 4 * lt) * Math.exp(-lt * 24);
        } else if (category === 'combat') {
          // Crisp hybrid string / saw stab
          sig = 0.65 * Math.sin(2 * Math.PI * hz * lt) +
                0.35 * Math.sin(2 * Math.PI * hz * 2 * lt) +
                0.22 * Math.sin(2 * Math.PI * hz * 3 * lt);
        } else {
          // Delicate harp / flute shimmer
          sig = Math.sin(2 * Math.PI * hz * lt) + 0.22 * Math.sin(2 * Math.PI * hz * 2 * lt) * Math.exp(-lt * 6);
        }
        const level = category === 'combat' ? 0.24 : 0.21;
        left[startIdx + k] += sig * env * level * gL;
        right[startIdx + k] += sig * env * level * gR;
      }
    }

    // Percussion layer
    const isKick = category === 'combat'
      ? (stepInBar === 0 || stepInBar === 3 || stepInBar === 6 || stepInBar === 8 || stepInBar === 10 || stepInBar === 14)
      : category === 'building'
        ? (stepInBar === 0 || stepInBar === 8)
        : (stepInBar === 0 && (barIdx % 2 === 0));

    if (isKick) {
      const kLen = Math.min(frames - startIdx, Math.floor(0.22 * sampleRate));
      const kAmp = category === 'combat' ? 0.44 : category === 'building' ? 0.22 : 0.14;
      for (let k = 0; k < kLen; k++) {
        const lt = k / sampleRate;
        const freq = 48 + 95 * Math.exp(-lt * 34);
        const env = Math.exp(-lt * 16);
        const s = Math.sin(2 * Math.PI * freq * lt) * env * kAmp;
        left[startIdx + k] += s;
        right[startIdx + k] += s;
      }
    }

    const isSnareOrHat = category === 'combat'
      ? (stepInBar === 4 || stepInBar === 12 || stepInBar % 2 === 1)
      : category === 'building'
        ? (stepInBar === 4 || stepInBar === 12 || stepInBar % 4 === 2)
        : false;

    if (isSnareOrHat) {
      const isSnare = stepInBar === 4 || stepInBar === 12;
      const pLen = Math.min(frames - startIdx, Math.floor((isSnare ? 0.13 : 0.045) * sampleRate));
      const pAmp = isSnare ? (category === 'combat' ? 0.26 : 0.11) : 0.07;
      for (let k = 0; k < pLen; k++) {
        const lt = k / sampleRate;
        const env = Math.exp(-lt * (isSnare ? 24 : 65));
        const noise = (rng() * 2 - 1) * env * pAmp;
        const tone = isSnare ? Math.sin(2 * Math.PI * 195 * lt) * Math.exp(-lt * 32) * (pAmp * 0.6) : 0;
        left[startIdx + k] += noise + tone;
        right[startIdx + k] += noise * 0.92 + tone;
      }
    }
  }

  // Gentle loop-boundary micro-fade (40ms) to avoid clicks when looping
  for (let i = 0; i < fadeSamples; i++) {
    const f = i / fadeSamples;
    left[i] *= f;
    right[i] *= f;
    left[frames - 1 - i] *= f;
    right[frames - 1 - i] *= f;
  }

  return encodeStereoFloatToWav(left, right, sampleRate);
}

function synthesizeAmbienceWav({ sampleRate, durationSec, category, promptLower, rng }) {
  const frames = Math.floor(sampleRate * durationSec);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);

  // Two-pole smoothed pink/brown noise bed for wind / room tone / furnace / battlefield
  let lpL1 = 0, lpL2 = 0, lpR1 = 0, lpR2 = 0;
  const isCave = /cave|cavern|dungeon|동굴|던전/.test(promptLower);
  const isFire = /fire|camp|hearth|forge|불|화로|모닥불|대장간/.test(promptLower);
  const isMech = /gear|steam|machine|factory|기계|톱니|증기/.test(promptLower);
  const alphaBase = isCave ? 0.018 : category === 'combat' ? 0.055 : 0.032;

  for (let i = 0; i < frames; i++) {
    const t = i / sampleRate;
    // Slow stereo wind swell (seamless harmonic cycle over durationSec)
    const cycle = (2 * Math.PI * t) / durationSec;
    const swellL = 0.55 + 0.35 * Math.sin(cycle * 2) + 0.1 * Math.cos(cycle * 5);
    const swellR = 0.55 + 0.35 * Math.sin(cycle * 2 + 1.1) + 0.1 * Math.cos(cycle * 5 - 0.7);

    const nL = rng() * 2 - 1;
    const nR = rng() * 2 - 1;
    lpL1 += alphaBase * (nL - lpL1);
    lpL2 += (alphaBase * 0.6) * (lpL1 - lpL2);
    lpR1 += alphaBase * (nR - lpR1);
    lpR2 += (alphaBase * 0.6) * (lpR1 - lpR2);

    let sigL = lpL2 * 2.1 * swellL;
    let sigR = lpR2 * 2.1 * swellR;

    if (isCave || category === 'combat') {
      // Deep atmospheric sub resonance
      const droneHz = category === 'combat' ? 52 : 64;
      const drone = Math.sin(2 * Math.PI * droneHz * t) * (0.14 + 0.06 * Math.sin(cycle * 3));
      sigL += drone;
      sigR += drone * 0.96;
    }

    if (isMech) {
      // Rhythmic soft gear pulse
      const pulse = Math.sin(2 * Math.PI * 110 * t) * Math.pow(0.5 + 0.5 * Math.sin(2 * Math.PI * 3.0 * t), 6) * 0.16;
      sigL += pulse;
      sigR += pulse * 0.88;
    }

    left[i] = sigL;
    right[i] = sigR;
  }

  // Sparse environmental detail grains (birds / cave drips / embers / distant anvil / distant thunder)
  const eventCount = Math.max(6, Math.floor(durationSec * 1.4));
  for (let e = 0; e < eventCount; e++) {
    const startIdx = Math.floor((0.05 + rng() * 0.88) * frames);
    const pan = 0.15 + rng() * 0.7;
    const gL = Math.cos(pan * Math.PI * 0.5);
    const gR = Math.sin(pan * Math.PI * 0.5);

    if (isFire || category === 'building') {
      // Ember crackle or soft distant hammer ping
      const isPing = !isFire || rng() < 0.35;
      const len = Math.min(frames - startIdx, Math.floor((isPing ? 0.38 : 0.03) * sampleRate));
      const baseHz = isPing ? 620 + rng() * 520 : 1800;
      for (let k = 0; k < len; k++) {
        const lt = k / sampleRate;
        const s = isPing
          ? (Math.sin(2 * Math.PI * baseHz * lt) + 0.4 * Math.sin(2 * Math.PI * baseHz * 2.41 * lt)) * Math.exp(-lt * 11) * 0.16
          : (rng() * 2 - 1) * Math.exp(-lt * 140) * 0.38;
        left[startIdx + k] += s * gL;
        right[startIdx + k] += s * gR;
      }
    } else if (category === 'combat') {
      // Distant muffled rumble
      const len = Math.min(frames - startIdx, Math.floor(1.1 * sampleRate));
      const f = 44 + rng() * 24;
      for (let k = 0; k < len; k++) {
        const lt = k / sampleRate;
        const env = Math.min(1, lt / 0.08) * Math.exp(-lt * 2.8);
        const s = (Math.sin(2 * Math.PI * f * lt) * 0.65 + (rng() * 2 - 1) * 0.12) * env * 0.24;
        left[startIdx + k] += s * gL;
        right[startIdx + k] += s * gR;
      }
    } else if (isCave) {
      // Echoing water droplet
      const len = Math.min(frames - startIdx, Math.floor(0.28 * sampleRate));
      const startF = 760 + rng() * 540;
      for (let k = 0; k < len; k++) {
        const lt = k / sampleRate;
        const f = startF + lt * 1400;
        const s = Math.sin(2 * Math.PI * f * lt) * Math.exp(-lt * 22) * 0.22;
        left[startIdx + k] += s * gL;
        right[startIdx + k] += s * gR;
      }
    } else {
      // Gentle woodland bird chirp
      const len = Math.min(frames - startIdx, Math.floor(0.22 * sampleRate));
      const f0 = 2100 + rng() * 1400;
      for (let k = 0; k < len; k++) {
        const lt = k / sampleRate;
        const f = f0 + 480 * Math.sin(lt * 46);
        const env = Math.sin((k / len) * Math.PI) * Math.exp(-lt * 6);
        const s = Math.sin(2 * Math.PI * f * lt) * env * 0.12;
        left[startIdx + k] += s * gL;
        right[startIdx + k] += s * gR;
      }
    }
  }

  const fade = Math.min(Math.floor(sampleRate * 0.08), Math.floor(frames / 6));
  for (let i = 0; i < fade; i++) {
    const f = i / fade;
    left[i] *= f; right[i] *= f;
    left[frames - 1 - i] *= f; right[frames - 1 - i] *= f;
  }
  return encodeStereoFloatToWav(left, right, sampleRate);
}

function synthesizeSfxWav({ sampleRate, durationSec, category, promptLower, rng, variationIndex }) {
  const frames = Math.floor(sampleRate * durationSec);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  const pitchShift = 1 + (variationIndex * 0.055) + (rng() - 0.5) * 0.06;

  const isSword = /sword|slash|whoosh|blade|검|베기|휘두/.test(promptLower);
  const isParry = /parry|clang|metal|shield|패링|방패|충돌|금속/.test(promptLower);
  const isFireball = /fire|boom|explos|blast|화염|폭발|마법/.test(promptLower);
  const isChime = /chest|chime|level|fanfare|sparkle|reward|상자|레벨|보상|차임|완성|팡파르/.test(promptLower);
  const isBuild = /place|block|hammer|wood|stone|build|pickaxe|건설|배치|채집|망치|블록/.test(promptLower);
  const isUi = category === 'ui' || /click|button|ui|menu|클릭|버튼/.test(promptLower);

  let lp = 0;
  for (let i = 0; i < frames; i++) {
    const t = i / sampleRate;
    const norm = i / frames;
    let sL = 0;
    let sR = 0;

    if (isSword) {
      // Filtered aerodynamic whoosh + subtle metallic ring
      const env = Math.sin(Math.pow(norm, 0.7) * Math.PI) * Math.exp(-t * 4.5);
      const n = rng() * 2 - 1;
      const alpha = 0.04 + 0.22 * Math.sin(norm * Math.PI);
      lp += alpha * (n - lp);
      const metallic = Math.sin(2 * Math.PI * 1650 * pitchShift * t) * Math.exp(-t * 14) * 0.16;
      const body = (n - lp) * env * 0.82 + metallic;
      sL = body * (1.1 - norm * 0.35);
      sR = body * (0.75 + norm * 0.35);
    } else if (isParry) {
      // Bright FM metallic ring + punchy low impact
      const ratios = [1.0, 1.47, 2.31, 3.14, 4.72];
      const base = 740 * pitchShift;
      let ring = 0;
      for (let r = 0; r < ratios.length; r++) {
        ring += Math.sin(2 * Math.PI * base * ratios[r] * t) * Math.exp(-t * (4.5 + r * 2.4)) * (0.28 / (r + 1));
      }
      const punch = Math.sin(2 * Math.PI * (120 * Math.exp(-t * 25)) * t) * Math.exp(-t * 22) * 0.55;
      const spark = (rng() * 2 - 1) * Math.exp(-t * 55) * 0.35;
      sL = ring + punch + spark;
      sR = ring * 0.94 + punch + spark * 0.9;
    } else if (isFireball) {
      // Short ignition whoosh -> heavy boom explosion
      const split = Math.min(0.28, durationSec * 0.25);
      const n = rng() * 2 - 1;
      if (t < split) {
        const wEnv = (t / split) * 0.6;
        lp += 0.12 * (n - lp);
        sL = sR = (n - lp) * wEnv + Math.sin(2 * Math.PI * (220 + t * 900) * t) * wEnv * 0.25;
      } else {
        const et = t - split;
        lp += 0.045 * (n - lp);
        const sub = Math.sin(2 * Math.PI * (78 * Math.exp(-et * 4) + 32) * et) * Math.exp(-et * 3.8) * 0.72;
        const roar = lp * 2.4 * Math.exp(-et * 2.6);
        const crackle = (rng() > 0.96 ? (rng() * 2 - 1) * 0.3 : 0) * Math.exp(-et * 2.0);
        sL = sub + roar + crackle;
        sR = sub + roar * 0.95 - crackle * 0.8;
      }
    } else if (isChime) {
      // Ascending warm major 9th chime arpeggio
      const notes = [60, 64, 67, 72, 74, 79];
      let sumL = 0, sumR = 0;
      for (let idx = 0; idx < notes.length; idx++) {
        const onset = idx * Math.min(0.11, durationSec / 10);
        if (t >= onset) {
          const nt = t - onset;
          const hz = midiToHz(notes[idx]) * pitchShift;
          const env = Math.min(1, nt / 0.008) * Math.exp(-nt * 2.4);
          const v = (Math.sin(2 * Math.PI * hz * nt) + 0.3 * Math.sin(2 * Math.PI * hz * 2 * nt) * Math.exp(-nt * 6)) * env * 0.22;
          const pan = idx / (notes.length - 1);
          sumL += v * (1 - pan * 0.35);
          sumR += v * (0.65 + pan * 0.35);
        }
      }
      sL = sumL;
      sR = sumR;
    } else if (isBuild) {
      // Solid tactile wood/stone placement thud + crisp snap
      const thud = Math.sin(2 * Math.PI * (130 * pitchShift * Math.exp(-t * 18) + 52) * t) * Math.exp(-t * 15) * 0.65;
      const wood = Math.sin(2 * Math.PI * 390 * pitchShift * t) * Math.exp(-t * 32) * 0.32;
      const snap = (rng() * 2 - 1) * Math.exp(-t * 85) * 0.38;
      sL = thud + wood + snap;
      sR = thud + wood * 0.92 + snap * 0.95;
    } else if (isUi) {
      // Crisp warm UI confirm pop
      const hz = 880 * pitchShift;
      const env = Math.min(1, t / 0.003) * Math.exp(-t * 28);
      const click = (Math.sin(2 * Math.PI * hz * t) + 0.35 * Math.sin(2 * Math.PI * hz * 1.5 * t)) * env * 0.6;
      sL = sR = click;
    } else {
      // Grounded footstep / foley thud
      const n = rng() * 2 - 1;
      lp += 0.14 * (n - lp);
      const crunch = lp * 1.8 * Math.exp(-t * 14);
      const thump = Math.sin(2 * Math.PI * (95 * pitchShift * Math.exp(-t * 22) + 40) * t) * Math.exp(-t * 18) * 0.45;
      sL = crunch + thump;
      sR = crunch * 0.92 + thump;
    }

    left[i] = sL;
    right[i] = sR;
  }

  // Anti-click tail fade
  const fadeOut = Math.min(Math.floor(sampleRate * 0.015), Math.floor(frames / 5));
  for (let i = 0; i < fadeOut; i++) {
    const f = i / fadeOut;
    left[frames - 1 - i] *= f;
    right[frames - 1 - i] *= f;
  }
  return encodeStereoFloatToWav(left, right, sampleRate);
}

module.exports = {
  MAX_AUDIO_BYTES,
  MIN_AUDIO_BYTES,
  wrapPcmAsWav,
  encodeStereoFloatToWav,
  validateAudioBuffer,
  synthesizeDemoAudio,
};
