// Original, procedural arcade soundtrack. No samples or third-party music.
// AudioContext is deliberately created only by unlock(), from a user gesture.

const melody = [
  [74, 0, 77, 79, 81, 0, 79, 77, 76, 0, 74, 72, 74, 0, 69, 0],
  [70, 0, 74, 77, 79, 77, 74, 0, 77, 0, 74, 72, 70, 0, 69, 0],
  [72, 0, 77, 81, 84, 0, 81, 79, 77, 0, 79, 81, 79, 77, 76, 0],
  [76, 0, 79, 81, 79, 0, 76, 72, 74, 76, 79, 0, 76, 0, 72, 0],
  [74, 77, 81, 0, 86, 0, 84, 81, 79, 0, 77, 79, 81, 0, 77, 0],
  [79, 0, 82, 81, 79, 0, 77, 74, 77, 0, 79, 82, 81, 79, 77, 0],
  [77, 0, 79, 82, 81, 0, 79, 77, 74, 0, 77, 79, 77, 74, 70, 0],
  [73, 0, 76, 81, 79, 0, 76, 73, 69, 0, 73, 76, 81, 79, 76, 73],
];

const bossMelody = [
  [74, 0, 74, 77, 81, 80, 81, 0, 86, 0, 84, 81, 80, 81, 77, 0],
  [72, 0, 79, 0, 84, 83, 84, 0, 79, 0, 76, 79, 81, 79, 76, 0],
  [70, 0, 77, 0, 82, 81, 82, 0, 77, 0, 74, 77, 79, 77, 74, 0],
  [73, 76, 81, 0, 85, 0, 84, 81, 79, 76, 73, 0, 69, 73, 76, 81],
];

const chords = [
  [50, 53, 57], [46, 50, 53], [53, 57, 60], [48, 52, 55],
  [50, 53, 57], [43, 46, 50], [46, 50, 53], [45, 49, 52],
];
const bossChords = [[50, 53, 57], [48, 52, 55], [46, 50, 53], [45, 49, 52]];
const midi = note => 440 * 2 ** ((note - 69) / 12);

export class ArcadeAudio {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.master = null;
    this.music = null;
    this.sfx = null;
    this._voices = new Set();
    this._cooldowns = Object.create(null);
    this._step = 0;
    this._nextTime = 0;
    this._musicRunning = false;
    this._boss = false;
    this._stage = 1;
    this._lastState = null;
    this._document = null;
    this._hidden = false;
    this._destroyed = false;
    this._visibilityHandler = null;
  }

  async unlock() {
    if (this._destroyed) return false;
    if (!this.ctx) {
      // This module can be imported by a non-browser test without needing stubs.
      if (typeof window === 'undefined') return false;
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return false;
      try {
        this.ctx = new Context({ latencyHint: 'interactive' });
        this.master = this.ctx.createGain();
        this.music = this.ctx.createGain();
        this.sfx = this.ctx.createGain();
        const limiter = this.ctx.createDynamicsCompressor();
        limiter.threshold.value = -14;
        limiter.knee.value = 18;
        limiter.ratio.value = 3;
        limiter.attack.value = 0.005;
        limiter.release.value = 0.15;
        this.master.gain.value = this.enabled ? 0.48 : 0;
        this.music.gain.value = 0.54;
        this.sfx.gain.value = 0.68;
        this.music.connect(this.master);
        this.sfx.connect(this.master);
        this.master.connect(limiter);
        limiter.connect(this.ctx.destination);
        this._limiter = limiter;

        const real = new Float32Array(16);
        const imaginary = new Float32Array(16);
        for (let i = 1; i < 16; i += 2) imaginary[i] = 1 / (i * 1.3);
        this._softPulse = this.ctx.createPeriodicWave(real, imaginary);
        this._noiseBuffer = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
        const noise = this._noiseBuffer.getChannelData(0);
        let seed = 0x724ca;
        for (let i = 0; i < noise.length; i++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
          noise[i] = (seed >>> 0) / 0x80000000 - 1;
        }

        this._document = window.document;
        this._hidden = this._document?.visibilityState === 'hidden';
        this._visibilityHandler = () => {
          this._hidden = this._document?.visibilityState === 'hidden';
          this._nextTime = 0;
          if (this._hidden) this._stopMusic();
          else if (this.enabled && this.ctx?.state === 'suspended') {
            this.ctx.resume().catch(() => {});
          }
        };
        this._document?.addEventListener('visibilitychange', this._visibilityHandler);
      } catch {
        // A browser without usable audio should still run the whole game.
        this.destroy();
        return false;
      }
    }
    try {
      if (this.ctx.state !== 'running') await this.ctx.resume();
      return this.ctx.state === 'running';
    } catch {
      return false;
    }
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (this.ctx && this.master) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(this.enabled ? 0.48 : 0, now, 0.018);
      if (!this.enabled) {
        this._stopMusic();
        this._stopVoices('sfx');
      } else {
        this._nextTime = 0;
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      }
    }
    return this.enabled;
  }

  toggle() {
    return this.setEnabled(!this.enabled);
  }

  _ready() {
    return this.enabled && !this._hidden && this.ctx?.state === 'running';
  }

  _track(source, gain, filter, kind, stopAt) {
    const voice = { source, gain, filter, kind };
    this._voices.add(voice);
    source.onended = () => {
      this._voices.delete(voice);
      try { source.disconnect(); gain.disconnect(); filter?.disconnect(); } catch {}
    };
    source.stop(stopAt);
  }

  _tone(frequency, at, duration, volume = 0.06, wave = 'triangle', kind = 'sfx', endFrequency = 0) {
    if (!this.ctx || !Number.isFinite(frequency) || frequency <= 0) return;
    const start = Math.max(at, this.ctx.currentTime);
    const oscillator = this.ctx.createOscillator();
    const envelope = this.ctx.createGain();
    if (wave === 'pulse') oscillator.setPeriodicWave(this._softPulse);
    else oscillator.type = wave;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (endFrequency > 0) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(volume, start + Math.min(0.006, duration * 0.1));
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(envelope);
    envelope.connect(kind === 'music' ? this.music : this.sfx);
    oscillator.start(start);
    this._track(oscillator, envelope, null, kind, start + duration + 0.02);
  }

  _noise(at, duration, volume, cutoff, kind = 'sfx', filterType = 'lowpass') {
    if (!this.ctx || !this._noiseBuffer) return;
    const start = Math.max(at, this.ctx.currentTime);
    const source = this.ctx.createBufferSource();
    const envelope = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    source.buffer = this._noiseBuffer;
    filter.type = filterType;
    filter.frequency.value = cutoff;
    filter.Q.value = 0.65;
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(volume, start + 0.003);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(kind === 'music' ? this.music : this.sfx);
    source.start(start, 0);
    this._track(source, envelope, filter, kind, start + duration + 0.02);
  }

  _stopVoices(kind) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const voice of this._voices) {
      if (kind && voice.kind !== kind) continue;
      try {
        voice.gain.gain.cancelScheduledValues(now);
        voice.gain.gain.setTargetAtTime(0, now, 0.008);
        voice.source.stop(now + 0.025);
      } catch {}
    }
  }

  _stopMusic() {
    if (this._musicRunning) this._stopVoices('music');
    this._musicRunning = false;
    this._nextTime = 0;
  }

  _allow(name, interval) {
    const now = this.ctx.currentTime;
    if ((this._cooldowns[name] ?? -1) > now) return false;
    this._cooldowns[name] = now + interval;
    return true;
  }

  handleEvent(event) {
    if (!this._ready()) return;
    const raw = typeof event === 'string' ? event : event?.type;
    const type = String(raw || '').toLowerCase().replace(/[-_\s]/g, '');
    const now = this.ctx.currentTime + 0.006;
    const note = (n, offset, duration, volume = 0.08, wave = 'triangle') =>
      this._tone(midi(n), now + offset, duration, volume, wave);
    switch (type) {
      case 'shot':
      case 'shoot':
      case 'fire':
        if (this._allow('shot', 0.11)) this._tone(1040, now, 0.055, 0.025, 'triangle', 'sfx', 540);
        break;
      case 'chargestart':
        if (this._allow('chargeStart', 0.4)) {
          [62, 69, 74].forEach((n, i) => note(n, i * 0.055, 0.13, 0.05));
        }
        break;
      case 'chargeready':
        if (this._allow('chargeReady', 0.5)) {
          [81, 86].forEach((n, i) => note(n, i * 0.065, 0.17, 0.055));
        }
        break;
      case 'charge':
      case 'chargeshot':
      case 'chargedshot':
      case 'chargefire':
      case 'special':
        if (this._allow('charge', 0.22)) {
          this._tone(180, now, 0.28, 0.14, 'pulse', 'sfx', 720);
          this._tone(540, now + 0.025, 0.34, 0.07, 'triangle', 'sfx', 120);
          this._noise(now, 0.18, 0.09, 1400);
        }
        break;
      case 'bomb':
        if (this._allow('bomb', 0.3)) {
          this._tone(150, now, 0.8, 0.23, 'triangle', 'sfx', 32);
          this._noise(now, 0.8, 0.3, 1150);
          this._noise(now + 0.18, 0.6, 0.17, 650);
          [74, 81, 86].forEach((n, i) => note(n, i * 0.045, 0.32, 0.04));
        }
        break;
      case 'hit':
      case 'playerhit':
      case 'death':
        if (this._allow('hit', 0.18)) {
          this._tone(260, now, 0.3, 0.17, 'pulse', 'sfx', 65);
          this._noise(now, 0.2, 0.19, 1500);
        }
        break;
      case 'kill':
      case 'explosion':
      case 'enemykill':
        if (this._allow('kill', 0.055)) {
          this._noise(now, 0.12, 0.105, 1100);
          this._tone(140, now, 0.1, 0.085, 'triangle', 'sfx', 45);
        }
        break;
      case 'pickup':
      case 'powerup':
      case 'coin':
      case 'item':
        if (this._allow('pickup', 0.055)) {
          note(76, 0, 0.09, 0.085);
          note(83, 0.065, 0.17, 0.07);
          if (event?.kind === 'power' || event?.item === 'power') note(88, 0.13, 0.19, 0.055);
        }
        break;
      case 'boss':
      case 'bosswarning':
      case 'warning':
        if (this._allow('boss', 1)) {
          [50, 57, 50, 57].forEach((n, i) => note(n, i * 0.15, 0.23, 0.09, 'pulse'));
        }
        break;
      case 'clear':
      case 'stageclear':
      case 'bossdefeat':
        if (this._allow('clear', 1)) {
          this._stopMusic();
          [74, 77, 81, 86].forEach((n, i) => note(n, i * 0.085, 0.24, 0.08, 'pulse'));
          [74, 77, 81].forEach(n => note(n, 0.4, 0.6, 0.065));
          this._noise(now, 0.35, 0.12, 1000);
        }
        break;
      case 'victory':
      case 'win':
      case 'complete':
        if (this._allow('victory', 2)) {
          this._stopMusic();
          [74, 77, 81, 86, 84, 86].forEach((n, i) => note(n, i * 0.14, i === 5 ? 0.8 : 0.24, 0.09, 'pulse'));
          [50, 57, 62].forEach(n => note(n, 0.7, 1, 0.08));
        }
        break;
      case 'gameover':
        if (this._allow('gameOver', 2)) {
          this._stopMusic();
          [65, 64, 62, 57].forEach((n, i) => note(n, i * 0.2, i === 3 ? 0.65 : 0.22, 0.07, 'pulse'));
        }
        break;
      case 'start':
      case 'continue':
        this._step = 0;
        this._nextTime = 0;
        if (this._allow('start', 0.3)) [62, 69, 74].forEach((n, i) => note(n, i * 0.065, 0.17, 0.07));
        break;
      case 'pause':
        this._stopMusic();
        note(69, 0, 0.1, 0.04);
        break;
      case 'select':
      case 'menu':
        if (this._allow('menu', 0.045)) note(81, 0, 0.075, 0.055);
        break;
      default:
        break;
    }
  }

  _scheduleStep(step, at, seconds) {
    const beat = step % 16;
    const bar = Math.floor(step / 16);
    const progression = this._boss ? bossChords : chords;
    const chord = progression[bar % progression.length];
    const line = (this._boss ? bossMelody : melody)[bar % (this._boss ? bossMelody.length : melody.length)];
    const pitch = line[beat];
    if (pitch) this._tone(midi(pitch), at, seconds * (beat % 4 === 0 ? 1.7 : 1.25), 0.065, 'pulse', 'music');

    // Light three-note accompaniment: less prominent than the lead and effects.
    if (beat % 2 === 1) {
      const arp = chord[(beat + bar) % 3] + (this._stage === 2 ? 24 : 12);
      this._tone(midi(arp), at, seconds * 0.9, 0.035, 'triangle', 'music');
    }
    if (beat % 4 === 0 || (this._boss && beat % 4 === 2)) {
      const bass = chord[0] - 12 + (beat === 8 ? 7 : 0);
      this._tone(midi(bass), at, seconds * 2.4, 0.15, 'triangle', 'music');
    }
    if (beat === 0 || beat === 8 || (this._boss && beat === 10)) {
      this._tone(115, at, 0.12, 0.19, 'sine', 'music', 42);
    }
    if (beat === 4 || beat === 12) {
      this._noise(at, 0.075, 0.09, 1700, 'music', 'bandpass');
      this._tone(150, at, 0.055, 0.055, 'triangle', 'music', 90);
    }
    if (beat % 2 === 0) this._noise(at, 0.028, 0.026, 3800, 'music', 'highpass');
  }

  tick(state) {
    this._lastState = state;
    if (!this._ready()) {
      this._stopMusic();
      return;
    }
    const mode = String(state?.mode ?? state?.phase ?? 'playing').toLowerCase();
    const stopped = !state || state.paused || state.running === false ||
      ['paused', 'pause', 'title', 'menu', 'select', 'selection', 'gameover', 'game-over', 'victory', 'complete', 'clear', 'stageclear', 'stage-clear'].includes(mode);
    if (stopped) {
      this._stopMusic();
      return;
    }
    const boss = Boolean(state.boss && state.boss.hp !== 0);
    if (boss !== this._boss) {
      this._stopMusic();
      this._boss = boss;
      this._step = 0;
    }
    this._stage = (Number(state.stage) || 0) + 1;
    const now = this.ctx.currentTime;
    const seconds = 60 / (this._boss ? 152 : 132) / 4;
    if (!this._musicRunning || this._nextTime < now - 0.2) {
      this._nextTime = now + 0.025;
      this._musicRunning = true;
    }
    // Short lookahead gives frame-jitter tolerance and stops promptly on pause.
    let count = 0;
    while (this._nextTime < now + 0.12 && count++ < 8) {
      this._scheduleStep(this._step, this._nextTime, seconds);
      this._step = (this._step + 1) % (this._boss ? 64 : 128);
      this._nextTime += seconds;
    }
  }

  destroy() {
    this._destroyed = true;
    this._document?.removeEventListener('visibilitychange', this._visibilityHandler);
    this._stopVoices();
    if (this.ctx && this.ctx.state !== 'closed') this.ctx.close().catch(() => {});
    this._voices.clear();
    this.ctx = null;
    this.master = this.music = this.sfx = null;
    this._noiseBuffer = this._softPulse = this._limiter = null;
    this._document = this._visibilityHandler = null;
  }
}
