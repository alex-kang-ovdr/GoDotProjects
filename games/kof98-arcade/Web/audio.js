/** Original, browser-local arcade synthesis. No recordings or external assets. */
export class AudioSystem {
  constructor() {
    this.context = null;
    this.scene = 'select';
    this._muted = false;
    this.unlocked = false;
    this.available = true;
    this._clock = null;
    this._step = 0;
    this._nextNote = 0;
    this._voices = new Set();
    this._musicVoices = new Set();
    this._lastCue = Object.create(null);
    this._onVisibility = () => this._syncMusic();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisibility);
    }
  }

  get muted() { return this._muted; }

  async unlock() {
    try {
      const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Audio) { this.available = false; return false; }
      if (!this.context || this.context.state === 'closed') this._createContext(Audio);
      if (this.context.state === 'suspended') await this.context.resume();
      this.unlocked = this.context.state === 'running';
      this._syncMusic();
      return this.unlocked;
    } catch (_) {
      this.available = false;
      return false;
    }
  }

  _createContext(Audio) {
    const ctx = this.context = new Audio({ latencyHint: 'interactive' });
    this.master = ctx.createGain();
    this.master.gain.value = this._muted ? 0 : 0.68;
    this.fx = ctx.createGain();
    this.fx.gain.value = 0.5;
    this.music = ctx.createGain();
    this.music.gain.value = 0;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.knee.value = 15;
    limiter.ratio.value = 7;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.12;
    this.fx.connect(this.master);
    this.music.connect(this.master);
    this.master.connect(limiter);
    limiter.connect(ctx.destination);
    this.noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.6), ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    let seed = 58131;
    for (let i = 0; i < data.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = (seed / 2147483648 - 1) * 0.8;
    }
    ctx.onstatechange = () => {
      this.unlocked = ctx.state === 'running';
      this._syncMusic();
    };
  }

  setMuted(muted) {
    this._muted = Boolean(muted);
    if (this.context && this.master) {
      this.master.gain.setTargetAtTime(this._muted ? 0 : 0.68, this.context.currentTime, 0.015);
    }
    this._syncMusic();
    return this._muted;
  }

  setScene(scene) {
    const next = ['select', 'fight', 'pause'].includes(scene) ? scene : 'pause';
    if (next !== this.scene) {
      this.scene = next;
      this._stopMusic();
      this._step = 0;
    }
    this._syncMusic();
  }

  _canPlay() {
    return this.context && this.context.state === 'running' && this.unlocked && !this._muted;
  }

  _syncMusic() {
    const visible = typeof document === 'undefined' || !document.hidden;
    if (!this._canPlay() || !visible || this.scene === 'pause') {
      this._stopMusic();
      return;
    }
    if (this._clock !== null) return;
    this._nextNote = this.context.currentTime + 0.035;
    this.music.gain.setTargetAtTime(0.13, this.context.currentTime, 0.06);
    this._schedule();
    this._clock = globalThis.setInterval(() => this._schedule(), 50);
  }

  _stopMusic() {
    if (this._clock !== null) {
      globalThis.clearInterval(this._clock);
      this._clock = null;
    }
    if (this.context && this.music) {
      this.music.gain.setTargetAtTime(0, this.context.currentTime, 0.025);
    }
    for (const voice of [...this._musicVoices]) {
      try { voice.stop(); } catch (_) { /* The voice may already have ended. */ }
    }
    this._musicVoices.clear();
  }

  _track(source, nodes, music = false) {
    this._voices.add(source);
    if (music) this._musicVoices.add(source);
    source.onended = () => {
      this._voices.delete(source);
      this._musicVoices.delete(source);
      for (const node of nodes) {
        try { node.disconnect(); } catch (_) { /* Already disconnected. */ }
      }
    };
  }

  _tone(freq, endFreq, duration, gain, type, time, bus, isMusic = false) {
    if (!this.context || this._voices.size > 72) return;
    const ctx = this.context;
    const source = ctx.createOscillator();
    const envelope = ctx.createGain();
    source.type = type;
    source.frequency.setValueAtTime(Math.max(20, freq), time);
    if (endFreq !== freq) source.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), time + duration);
    envelope.gain.setValueAtTime(0.0001, time);
    envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), time + Math.min(0.006, duration * 0.2));
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    source.connect(envelope);
    envelope.connect(bus);
    this._track(source, [source, envelope], isMusic);
    source.start(time);
    source.stop(time + duration + 0.015);
  }

  _noise(duration, gain, cutoff, time, bus, isMusic = false, highpass = false) {
    if (!this.context || this._voices.size > 72) return;
    const ctx = this.context;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = highpass ? 'highpass' : 'lowpass';
    filter.frequency.setValueAtTime(cutoff, time);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(Math.max(0.0002, gain), time);
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(bus);
    this._track(source, [source, filter, envelope], isMusic);
    source.start(time);
    source.stop(time + duration + 0.01);
  }

  play(name, options = {}) {
    if (!this._canPlay() || (typeof document !== 'undefined' && document.hidden)) return;
    const aliases = { hit: 'heavy', punch: 'light', kick: 'heavy', click: 'select', guard: 'block', confirm: 'start', round: 'start' };
    name = aliases[name] || name;
    const ctx = this.context;
    const now = ctx.currentTime;
    if (now - (this._lastCue[name] ?? -100) < 0.025) return;
    this._lastCue[name] = now;
    const pitch = Math.max(0.5, Math.min(2, Number(options.pitch) || 1));
    const volume = Math.max(0, Math.min(1.5, Number(options.volume ?? 1)));
    const tone = (f, end, duration, gain = 0.3, type = 'square', offset = 0) => this._tone(f * pitch, end * pitch, duration, gain * volume, type, now + offset, this.fx);
    const noise = (duration, gain, cutoff, offset = 0, highpass = false) => this._noise(duration, gain * volume, cutoff, now + offset, this.fx, false, highpass);
    switch (name) {
      case 'select':
        tone(660, 880, 0.055, 0.16);
        break;
      case 'start':
        [440, 554.37, 659.25, 880].forEach((f, i) => tone(f, f, 0.13, 0.22, 'square', i * 0.075));
        noise(0.12, 0.12, 4500, 0.22);
        break;
      case 'light':
        tone(180, 55, 0.095, 0.46, 'triangle');
        noise(0.07, 0.35, 3200);
        break;
      case 'heavy':
        tone(140, 37, 0.18, 0.7, 'triangle');
        tone(70, 35, 0.15, 0.2, 'sine');
        noise(0.14, 0.48, 2200);
        break;
      case 'block':
        tone(360, 130, 0.08, 0.23, 'square');
        tone(1100, 650, 0.065, 0.08, 'triangle');
        noise(0.05, 0.17, 6200);
        break;
      case 'jump':
        tone(140, 390, 0.13, 0.1, 'triangle');
        noise(0.055, 0.09, 1800);
        break;
      case 'fire':
        tone(210, 65, 0.28, 0.25, 'sawtooth');
        noise(0.3, 0.36, 2800);
        break;
      case 'super':
        tone(90, 740, 0.24, 0.25, 'sawtooth');
        tone(180, 1480, 0.23, 0.1, 'square');
        tone(75, 30, 0.4, 0.65, 'sine', 0.22);
        noise(0.42, 0.55, 4200, 0.22);
        [659.25, 783.99, 987.77].forEach((f, i) => tone(f, f * 0.5, 0.2, 0.11, 'square', 0.19 + i * 0.035));
        break;
      case 'ko':
        tone(190, 25, 0.65, 0.6, 'sawtooth');
        tone(65, 25, 0.6, 0.65, 'sine');
        noise(0.48, 0.55, 1900);
        break;
      case 'win':
        [369.99, 493.88, 554.37, 739.99, 987.77].forEach((f, i) => tone(f, f, i === 4 ? 0.6 : 0.19, 0.21, 'square', i * 0.12));
        [246.94, 369.99].forEach(f => tone(f, f, 0.55, 0.13, 'triangle', 0.48));
        break;
      default:
        break;
    }
  }

  _schedule() {
    if (!this._canPlay() || this.scene === 'pause') { this._stopMusic(); return; }
    const ctx = this.context;
    // Do not replay an accumulated queue after a backgrounded or stalled tab.
    if (this._nextNote < ctx.currentTime - 0.1) this._nextNote = ctx.currentTime + 0.025;
    const sixteenth = 60 / (this.scene === 'fight' ? 132 : 108) / 4;
    while (this._nextNote < ctx.currentTime + 0.16) {
      this._musicStep(this._step, this._nextNote);
      this._step = (this._step + 1) % 128;
      this._nextNote += sixteenth;
    }
  }

  _musicStep(step, time) {
    const midi = n => 440 * Math.pow(2, (n - 69) / 12);
    const roots = [42, 42, 38, 40, 42, 45, 38, 40];
    const bar = Math.floor(step / 16);
    const beat = step % 16;
    const root = roots[bar];
    const fight = this.scene === 'fight';
    const tone = (note, duration, gain, type = 'square', offset = 0) => this._tone(midi(note), midi(note), duration, gain, type, time + offset, this.music, true);
    // Original syncopated bass ostinato, a low drum layer, and a sparse lead.
    if ([0, 3, 6, 8, 11, 14].includes(beat)) {
      const offset = beat === 6 || beat === 14 ? 12 : 0;
      tone(root + offset, fight ? 0.13 : 0.18, 0.38, 'triangle');
      if (fight) tone(root + offset, 0.08, 0.09, 'sawtooth');
    }
    if (beat === 0 || beat === 8 || (fight && beat === 11)) {
      this._tone(135, 38, 0.16, 0.7, 'sine', time, this.music, true);
    }
    if (beat === 4 || beat === 12) {
      this._noise(0.12, 0.32, 4900, time, this.music, true);
      this._tone(160, 90, 0.07, 0.2, 'triangle', time, this.music, true);
    }
    if (beat % (fight ? 2 : 4) === 0) {
      this._noise(beat === 14 ? 0.08 : 0.025, beat % 4 === 0 ? 0.12 : 0.07, 7200, time, this.music, true, true);
    }
    const patterns = [
      [12, null, null, 19, null, 15, null, null, 17, null, 15, null, 12, null, null, 10],
      [12, null, 15, null, 19, null, null, 22, null, null, 19, null, 17, null, 15, null],
      [19, null, null, 17, null, 15, null, null, 12, null, null, 15, null, 17, null, null],
      [14, null, null, 17, null, 19, null, 17, null, null, 14, null, 12, null, null, null],
    ];
    const note = patterns[bar % 4][beat];
    if (note !== null && (fight || beat % 3 === 0)) {
      tone(root + note + 12, 0.14, fight ? 0.095 : 0.065, 'square');
      tone(root + note + 12, 0.12, 0.024, 'triangle', 0.11);
    }
    if (beat === 0) {
      const minor = bar !== 3 && bar !== 7;
      [0, minor ? 3 : 4, 7].forEach(n => tone(root + n + 12, 0.55, 0.034, 'triangle'));
    }
  }

  destroy() {
    this._stopMusic();
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this._onVisibility);
    for (const voice of this._voices) {
      try { voice.stop(); } catch (_) { /* Already stopped. */ }
    }
    this._voices.clear();
    if (this.context) {
      this.context.onstatechange = null;
      this.context.close().catch(() => {});
    }
    this.context = null;
    this.unlocked = false;
  }
}
