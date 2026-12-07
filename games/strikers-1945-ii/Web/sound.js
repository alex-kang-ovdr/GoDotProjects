// Original synthesised arcade soundtrack and effects. No sampled game audio.
export class ArcadeAudio {
  constructor() {
    this.enabled = false;
    this.paused = false;
    this.stage = 0;
    this.boss = false;
    this.context = null;
    this.master = null;
    this.music = null;
    this.effects = null;
    this.noiseBuffer = null;
    this.timer = null;
    this.nextStep = 0;
    this.step = 0;
    this.voices = new Set();
    this.lastPlayed = Object.create(null);
    this.disposed = false;
    this.available = true;
  }

  async unlock() {
    if (this.disposed || !this.available) return false;
    try {
      if (!this.context) {
        const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!AudioContextClass) { this.available = false; return false; }
        const context = new AudioContextClass({ latencyHint: 'interactive' });
        this.context = context;
        this.master = context.createGain();
        this.music = context.createGain();
        this.effects = context.createGain();
        this.master.gain.value = this.enabled && !this.paused ? 0.18 : 0;
        this.music.gain.value = 0.29;
        this.effects.gain.value = 0.80;
        this.music.connect(this.master);
        this.effects.connect(this.master);
        this.master.connect(context.destination);
        const frames = Math.floor(context.sampleRate * 1.6);
        this.noiseBuffer = context.createBuffer(1, frames, context.sampleRate);
        const noise = this.noiseBuffer.getChannelData(0);
        let previous = 0;
        for (let i = 0; i < frames; i++) {
          previous = (previous + (Math.random() * 2 - 1) * 0.035) / 1.035;
          noise[i] = previous * 4.2;
        }
      }
      if (this.context.state === 'suspended') await this.context.resume();
      if (this.enabled && !this.paused) this._startClock();
      return this.context.state === 'running';
    } catch {
      // Browsers without audio support must still be able to play the game.
      return false;
    }
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    this._updateGate();
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    this._updateGate();
  }

  setIntensity(stageIndex, boss = false) {
    this.stage = Math.max(0, Math.floor(Number(stageIndex) || 0));
    this.boss = Boolean(boss);
  }

  _updateGate() {
    if (!this.context || this.disposed) return;
    const now = this.context.currentTime;
    const audible = this.enabled && !this.paused;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(audible ? 0.18 : 0, now, 0.012);
    if (audible && this.context.state === 'running') this._startClock();
    else this._stopClock();
  }

  _startClock() {
    if (this.timer || !this.context || this.disposed) return;
    this.nextStep = this.context.currentTime + 0.035;
    this.timer = setInterval(() => this._scheduleMusic(), 75);
    this._scheduleMusic();
  }

  _stopClock() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    // Remove future scheduled notes, so resume never plays an old burst.
    for (const voice of this.voices) {
      try { voice.stop(); } catch { /* Already stopped. */ }
    }
    this.voices.clear();
  }

  _voice(source, gain, additional = []) {
    this.voices.add(source);
    source.onended = () => {
      this.voices.delete(source);
      try { source.disconnect(); gain.disconnect(); } catch { /* Closed context. */ }
      for (const node of additional) { try { node.disconnect(); } catch { /* Closed. */ } }
    };
  }

  _tone(frequency, duration, level, type = 'square', when, endFrequency, output) {
    if (!this.context || this.voices.size > 70) return;
    const at = when ?? this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(Math.max(20, frequency), at);
    if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), at + duration);
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(level, at + Math.min(0.006, duration * 0.15));
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    oscillator.connect(envelope);
    envelope.connect(output || this.effects);
    this._voice(oscillator, envelope);
    oscillator.start(at);
    oscillator.stop(at + duration + 0.015);
  }

  _noise(duration, level, cutoff = 1600, when, output) {
    if (!this.context || !this.noiseBuffer || this.voices.size > 70) return;
    const at = when ?? this.context.currentTime;
    const source = this.context.createBufferSource();
    const envelope = this.context.createGain();
    const filter = this.context.createBiquadFilter();
    source.buffer = this.noiseBuffer;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, at);
    filter.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff * 0.24), at + duration);
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(level, at + 0.008);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(output || this.effects);
    this._voice(source, envelope, [filter]);
    source.start(at, Math.random() * 0.1);
    source.stop(at + duration + 0.015);
  }

  _scheduleMusic() {
    if (!this.context || !this.enabled || this.paused || this.context.state !== 'running') return;
    const now = this.context.currentTime;
    if (this.nextStep < now - 0.1) this.nextStep = now + 0.02;
    const stepDuration = 60 / (this.boss ? 136 : 118) / 4;
    const root = [45, 43, 47, 40, 42, 45, 43, 40][this.stage % 8];
    const melody = this.boss
      ? [12, 7, 10, 7, 12, 14, 15, 10, 14, 10, 7, 3, 10, 7, 3, 2]
      : [12, null, 7, 10, 12, null, 15, 14, 10, null, 7, 3, 7, 10, 7, null];
    const chord = [0, 0, -5, -2][Math.floor(this.step / 32) % 4];
    let budget = 6;
    while (this.nextStep < now + 0.17 && budget-- > 0) {
      const at = this.nextStep;
      const beat = this.step % 16;
      const midiHz = midi => 440 * 2 ** ((midi - 69) / 12);
      if (beat % 4 === 0) {
        this._tone(115, 0.15, 0.27, 'sine', at, 38, this.music);
        this._tone(midiHz(root + chord - 12), 0.23, 0.18, 'triangle', at, null, this.music);
      } else if (beat % 2 === 0) {
        this._tone(midiHz(root + chord - 5), 0.15, 0.10, 'triangle', at, null, this.music);
      }
      if (beat === 4 || beat === 12) {
        this._noise(0.11, 0.16, 2800, at, this.music);
        this._tone(180, 0.07, 0.08, 'triangle', at, 95, this.music);
      }
      if (beat % 2 === 1) this._noise(0.035, 0.07, 6000, at, this.music);
      const note = melody[beat];
      if (note !== null) this._tone(midiHz(root + chord + note), stepDuration * 1.3, 0.055, 'triangle', at, null, this.music);
      if (this.boss && beat % 4 === 2) this._tone(midiHz(root + chord + 19), 0.11, 0.024, 'square', at, null, this.music);
      this.step++;
      this.nextStep += stepDuration;
    }
  }

  play(name, variant = 0) {
    if (!this.enabled || this.paused || !this.context || this.context.state !== 'running' || this.disposed) return;
    const now = this.context.currentTime;
    const limits = { shoot: 0.08, sub: 0.12, hit: 0.065, explode: 0.06, bigExplode: 0.14, coin: 0.065, warning: 0.35, ui: 0.08 };
    if (now - (this.lastPlayed[name] ?? -100) < (limits[name] ?? 0.05)) return;
    this.lastPlayed[name] = now;
    const shift = Math.max(0.7, Math.min(1.4, 1 + (Number(variant) || 0) * 0.025));
    const tone = (hz, seconds, level, type = 'square', delay = 0, end) => this._tone(hz * shift, seconds, level, type, now + delay, end);
    switch (name) {
      case 'shoot':
        // Independent synthetic timbres keep rapid fire light while separating
        // the six weapon families; these are not sampled arcade sounds.
        {
          const family=Math.max(0,Math.min(5,Math.round(Number(variant)||0)));
          const pitch=[810,1140,640,920,1020,700][family];
          tone(pitch,.034,.043,family===1||family===4?'triangle':'square',0,pitch*.42);
          if(family===2||family===5)this._noise(.022,.035,2400);
        }
        break;
      case 'sub':
        tone(250, 0.12, 0.065, 'sawtooth', 0, 80);
        this._noise(0.065, 0.075, 1700);
        break;
      case 'hit':
        tone(155,.026,.055,'square',0,75);this._noise(.025,.045,3900);
        break;
      case 'explode':
        this._noise(0.28, 0.40, 1500);
        tone(105, 0.18, 0.12, 'triangle', 0, 35);
        break;
      case 'bigExplode':
        this._noise(0.8, 0.65, 2100);
        tone(94, 0.55, 0.25, 'sine', 0, 25);
        this._noise(0.42, 0.18, 900, now + 0.13);
        break;
      case 'power':
        [392, 494, 587, 784].forEach((hz, i) => tone(hz, 0.16, 0.12, 'square', i * 0.055));
        break;
      case 'coin':
        tone(1175, 0.07, 0.10, 'triangle');
        tone(1568, 0.16, 0.07, 'triangle', 0.045);
        break;
      case 'bomb':
        this._noise(1.2, 0.55, 3000);
        tone(150, 0.7, 0.22, 'sawtooth', 0, 35);
        tone(65, 1.15, 0.23, 'sine', 0.08, 24);
        break;
      case 'super':
        tone(170, 0.35, 0.14, 'sawtooth', 0, 1600);
        tone(680, 0.65, 0.12, 'triangle', 0.1, 190);
        this._noise(0.45, 0.22, 3200, now + 0.1);
        break;
      case 'charge':
        tone(880, 0.07, 0.10, 'square');
        tone(1320, 0.12, 0.08, 'triangle', 0.055);
        break;
      case 'warning':
        tone(330, 0.18, 0.14, 'square');
        tone(440, 0.18, 0.14, 'square', 0.22);
        break;
      case 'start':
        [220, 330, 440, 660].forEach((hz, i) => tone(hz, 0.24, 0.11, 'triangle', i * 0.09));
        break;
      case 'death':
        tone(440, 0.5, 0.14, 'sawtooth', 0, 45);
        this._noise(0.65, 0.5, 1900);
        break;
      case 'clear':
        [392, 494, 587, 784, 988, 1175, 1568].forEach((hz, i) => tone(hz, 0.35, 0.10, 'triangle', i * 0.075));
        [196, 247, 294].forEach(hz => tone(hz, 0.8, 0.075, 'triangle', 0.42));
        break;
      case 'ui':
        tone(620, 0.055, 0.055, 'triangle', 0, 830);
        break;
      default:
        break;
    }
  }

  destroy() {
    this.disposed = true;
    this._stopClock();
    if (this.context) {
      const closing = this.context.close();
      if (closing && closing.catch) closing.catch(() => {});
    }
    this.context = null;
    this.master = null;
    this.music = null;
    this.effects = null;
    this.noiseBuffer = null;
  }
}
