/**
 * Original, synthesized arcade sounds. No samples or copied music.
 * Call unlock() from a pointer/keyboard gesture, then setEnabled(true).
 */
export class ArcadeAudio {
  constructor() {
    this.enabled = false;
    this.music = false;
    this.unlocked = false;
    this.context = null;
    this.master = null;
    this.effectsBus = null;
    this.musicBus = null;
    this._noiseBuffer = null;
    this._sources = new Set();
    this._cooldowns = Object.create(null);
    this._musicTimer = null;
    this._musicStep = 0;
    this._nextStepTime = 0;
    this._paused = false;
    this._disposed = false;
    this._musicVoices = new Set();
  }

  async unlock() {
    if (this._disposed) return false;
    const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContextClass) return false;
    try {
      if (!this.context) {
        this.context = new AudioContextClass();
        this.master = this.context.createGain();
        this.effectsBus = this.context.createGain();
        this.musicBus = this.context.createGain();
        this.master.gain.value = this.enabled ? 0.48 : 0;
        this.effectsBus.gain.value = 0.75;
        this.musicBus.gain.value = 0.22;
        this.effectsBus.connect(this.master);
        this.musicBus.connect(this.master);
        this.master.connect(this.context.destination);
        const length = Math.ceil(this.context.sampleRate * 0.6);
        this._noiseBuffer = this.context.createBuffer(1, length, this.context.sampleRate);
        const samples = this._noiseBuffer.getChannelData(0);
        for (let i = 0; i < length; i += 1) samples[i] = Math.random() * 2 - 1;
      }
      if (this.context.state === 'suspended') await this.context.resume();
      this.unlocked = this.context.state === 'running';
      this._syncMusic();
      return this.unlocked;
    } catch {
      this.unlocked = false;
      return false;
    }
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (this.context && this.master && this.context.state !== 'closed') {
      const now = this.context.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(this.enabled ? 0.48 : 0, now, 0.015);
    }
    if (!this.enabled) {
      this._stopMusic();
      this._stopVoices(this._sources);
    }
    this._syncMusic();
    return this.enabled;
  }

  setMusic(enabled) {
    this.music = Boolean(enabled);
    this._syncMusic();
    return this.music;
  }

  /** The application owns game-event dispatch, so update never duplicates SFX. */
  update(state = {}) {
    const nextPaused = state.paused === true
      || state.mode === 'halftime' || state.mode === 'finished'
      || state.phase === 'final' || state.phase === 'gameover'
      || (typeof document !== 'undefined' && document.hidden);
    if (nextPaused !== this._paused) {
      this._paused = nextPaused;
      this._syncMusic();
    }
  }

  play(type) {
    if (!this._canPlay()) return false;
    const t = this.context.currentTime;
    const gap = type === 'bounce' ? 0.12 : type === 'click' ? 0.025 : 0.065;
    if (this._cooldowns[type] !== undefined && t - this._cooldowns[type] < gap) return false;
    this._cooldowns[type] = t;
    const tone = (f, duration, gain = 0.12, wave = 'triangle', delay = 0, end = f) =>
      this._tone(f, duration, gain, wave, t + delay, end, false);
    const noise = (duration, gain, cutoff, delay = 0) =>
      this._noise(duration, gain, cutoff, t + delay, false);

    switch (type) {
      case 'click':
        tone(440, 0.045, 0.065, 'sine', 0, 300);
        break;
      case 'bounce':
        tone(155, 0.13, 0.20, 'sine', 0, 58);
        noise(0.035, 0.035, 550);
        break;
      case 'pass':
        tone(290, 0.09, 0.07, 'triangle', 0, 190);
        noise(0.09, 0.045, 1150);
        break;
      case 'shot':
        tone(330, 0.15, 0.095, 'triangle', 0, 590);
        noise(0.13, 0.03, 1400);
        break;
      case 'steal':
        tone(280, 0.09, 0.12);
        tone(420, 0.12, 0.11, 'triangle', 0.07);
        break;
      case 'block':
        tone(140, 0.16, 0.19, 'triangle', 0, 65);
        noise(0.11, 0.12, 900);
        break;
      case 'score':
        [392, 494, 587, 784].forEach((f, i) => tone(f, 0.19, 0.105, 'triangle', i * 0.085));
        tone(98, 0.29, 0.13, 'sine');
        noise(0.13, 0.055, 1100, 0.015);
        break;
      case 'dunk':
        tone(110, 0.30, 0.32, 'sine', 0, 40);
        noise(0.19, 0.19, 1200);
        [294, 392, 587].forEach((f, i) => tone(f, 0.23, 0.11, 'triangle', 0.12 + i * 0.08));
        break;
      case 'super':
        tone(147, 0.42, 0.17, 'triangle', 0, 294);
        [294, 392, 494, 587, 784].forEach((f, i) => tone(f, 0.20, 0.11, 'triangle', 0.1 + i * 0.07));
        noise(0.32, 0.09, 1600);
        break;
      case 'whistle':
        tone(690, 0.12, 0.075, 'sine');
        tone(735, 0.22, 0.07, 'sine', 0.15);
        break;
      case 'start':
        [262, 330, 392, 523].forEach((f, i) => tone(f, i === 3 ? 0.34 : 0.14, 0.11, 'triangle', i * 0.1));
        tone(131, 0.40, 0.12, 'sine', 0.3);
        break;
      default:
        return false;
    }
    return true;
  }

  _canPlay() {
    return !this._disposed && this.enabled && this.unlocked && this.context?.state === 'running';
  }

  _track(source, nodes, music) {
    this._sources.add(source);
    if (music) this._musicVoices.add(source);
    source.onended = () => {
      this._sources.delete(source);
      this._musicVoices.delete(source);
      for (const node of [source, ...nodes]) {
        try { node.disconnect(); } catch { /* Node already cleaned up. */ }
      }
    };
  }

  _tone(frequency, duration, volume, waveform, when, endFrequency, music) {
    if (!this._canPlay()) return;
    const source = this.context.createOscillator();
    const envelope = this.context.createGain();
    source.type = waveform;
    source.frequency.setValueAtTime(Math.max(30, frequency), when);
    if (endFrequency !== frequency) source.frequency.exponentialRampToValueAtTime(Math.max(30, endFrequency), when + duration);
    envelope.gain.setValueAtTime(0.0001, when);
    envelope.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), when + 0.006);
    envelope.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    source.connect(envelope);
    envelope.connect(music ? this.musicBus : this.effectsBus);
    this._track(source, [envelope], music);
    source.start(when);
    source.stop(when + duration + 0.02);
  }

  _noise(duration, volume, cutoff, when, music) {
    if (!this._canPlay()) return;
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const envelope = this.context.createGain();
    source.buffer = this._noiseBuffer;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, when);
    filter.Q.value = 0.5;
    envelope.gain.setValueAtTime(Math.max(0.001, volume), when);
    envelope.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(music ? this.musicBus : this.effectsBus);
    this._track(source, [filter, envelope], music);
    source.start(when);
    source.stop(when + duration + 0.02);
  }

  _syncMusic() {
    const shouldPlay = this._canPlay() && this.music && !this._paused;
    if (!shouldPlay) { this._stopMusic(); return; }
    if (this._musicTimer !== null) return;
    this._nextStepTime = this.context.currentTime + 0.04;
    this._musicStep = 0;
    this._scheduleMusic();
    this._musicTimer = setInterval(() => this._scheduleMusic(), 80);
  }

  _scheduleMusic() {
    if (!this._canPlay() || !this.music || this._paused) { this._stopMusic(); return; }
    const now = this.context.currentTime;
    if (this._nextStepTime < now - 0.2) this._nextStepTime = now + 0.04;
    const stepDuration = 60 / 94 / 4;
    const bassPattern = [0, null, 0, null, 7, null, 10, null, 5, null, 5, 7, 3, null, 7, null];
    const melodyPattern = [null, null, 12, null, null, 15, null, 19, null, null, 17, null, 15, null, 12, null];
    while (this._nextStepTime < now + 0.20) {
      const index = this._musicStep % 16;
      const bar = Math.floor(this._musicStep / 16) % 4;
      const time = this._nextStepTime;
      const bass = bassPattern[index];
      if (bass !== null) {
        const f = 73.416 * 2 ** ((bass + (bar === 3 ? -2 : 0)) / 12);
        this._tone(f, 0.20, 0.22, 'triangle', time, f, true);
      }
      if (index % 4 === 0) this._tone(105, 0.15, 0.29, 'sine', time, 42, true);
      if (index === 4 || index === 12) this._noise(0.10, 0.10, 1000, time, true);
      if (index % 2 === 1) this._noise(0.026, 0.028, 2100, time, true);
      const melody = melodyPattern[index];
      if (melody !== null && bar % 2 === 1) {
        const f = 146.832 * 2 ** (melody / 12);
        this._tone(f, 0.16, 0.055, 'sine', time, f, true);
      }
      this._nextStepTime += stepDuration;
      this._musicStep += 1;
    }
  }

  _stopVoices(voices) {
    for (const source of [...voices]) {
      try { source.stop(); } catch { /* Voice already ended. */ }
    }
    voices.clear();
  }

  _stopMusic() {
    if (this._musicTimer !== null) clearInterval(this._musicTimer);
    this._musicTimer = null;
    this._stopVoices(this._musicVoices);
  }

  async dispose() {
    this._disposed = true;
    this.enabled = false;
    this.unlocked = false;
    this._stopMusic();
    this._stopVoices(this._sources);
    if (this.context && this.context.state !== 'closed') {
      try { await this.context.close(); } catch { /* Browser already closed audio. */ }
    }
    this.context = null;
    this.master = null;
    this.effectsBus = null;
    this.musicBus = null;
    this._noiseBuffer = null;
  }
}
