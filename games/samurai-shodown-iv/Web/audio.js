/** Original, gesture-gated arcade sound design. No sampled game audio. */
export class ArcadeAudio {
  constructor() {
    this.enabled = true;
    this.ready = false;
    this.ctx = null;
    this.voices = new Set();
    this.nextBeat = 0;
    this.beat = 0;
    this.seed = 1741;
  }

  async unlock() {
    try {
      const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Context) return false;
      if (!this.ctx) {
        this.ctx = new Context();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.enabled ? 0.58 : 0;
        const limiter = this.ctx.createDynamicsCompressor();
        limiter.threshold.value = -12;
        limiter.knee.value = 16;
        limiter.ratio.value = 5;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.15;
        this.master.connect(limiter);
        limiter.connect(this.ctx.destination);
        this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
        const data = this.noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = this.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      this.ready = this.ctx.state === 'running';
      this.nextBeat = this.ctx.currentTime + 0.65;
      return this.ready;
    } catch { this.ready = false; return false; }
  }

  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  setEnabled(value) {
    this.enabled = Boolean(value);
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this.enabled ? 0.58 : 0, now, 0.012);
    if (!this.enabled) {
      for (const node of this.voices) {
        try { node.stop(now + 0.035); } catch {}
      }
    }
    this.nextBeat = now + 0.5;
  }

  active() { return this.enabled && this.ready && this.ctx?.state === 'running'; }

  voice(source, volume, duration, delay = 0, filter = null) {
    const now = this.ctx.currentTime + delay;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), now + 0.007);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    if (filter) { source.connect(filter); filter.connect(gain); }
    else source.connect(gain);
    gain.connect(this.master);
    this.voices.add(source);
    source.onended = () => {
      this.voices.delete(source);
      source.disconnect(); gain.disconnect(); filter?.disconnect();
    };
    source.start(now);
    source.stop(now + duration + 0.015);
    return now;
  }

  tone(freq, end, duration, volume, type = 'sine', delay = 0) {
    const source = this.ctx.createOscillator();
    source.type = type;
    const now = this.voice(source, volume, duration, delay);
    source.frequency.setValueAtTime(freq, now);
    source.frequency.exponentialRampToValueAtTime(Math.max(20, end), now + duration);
  }

  air(duration, volume, freq = 1100, delay = 0, end = 300) {
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.Q.value = 0.65;
    const now = this.voice(source, volume, duration, delay, filter);
    filter.frequency.setValueAtTime(freq, now);
    filter.frequency.exponentialRampToValueAtTime(end, now + duration);
  }

  drum(volume = 0.18, delay = 0) {
    this.tone(145, 44, 0.37, volume, 'sine', delay);
    this.tone(220, 75, 0.11, volume * 0.24, 'triangle', delay);
    this.air(0.09, volume * 0.32, 580, delay, 160);
  }

  play(name, strength = 1) {
    if (!this.active()) return;
    const v = Math.max(0.2, Math.min(1.6, Number(strength) || 1));
    switch (name) {
      case 'ui': this.tone(580, 740, 0.075, 0.07 * v, 'triangle'); break;
      case 'start': case 'round':
        this.drum(0.33 * v); this.drum(0.25 * v, 0.18);
        this.tone(293.66, 293.66, 0.8, 0.08, 'triangle', 0.2); break;
      case 'slash':
        this.air(0.17, 0.24 * v, 1450, 0, 480);
        this.tone(450, 150, 0.09, 0.025 * v, 'triangle'); break;
      case 'hit':
        this.tone(135, 45, 0.17, 0.27 * v);
        this.air(0.09, 0.21 * v, 900, 0, 220); break;
      case 'heavy':
        this.drum(0.37 * v); this.air(0.2, 0.32 * v, 1200, 0, 280);
        this.tone(430, 200, 0.23, 0.07 * v, 'triangle'); break;
      case 'block':
        for (const f of [740, 1110, 1430]) this.tone(f, f * 0.97, 0.15, 0.045 * v);
        this.air(0.045, 0.14 * v, 1800, 0, 900); break;
      case 'evade': this.air(0.19, 0.16 * v, 700, 0, 140); break;
      case 'special':
        this.air(0.34, 0.19 * v, 470, 0, 1700);
        this.tone(130, 390, 0.3, 0.08 * v, 'triangle'); break;
      case 'rage':
        this.drum(0.42 * v); this.air(0.7, 0.3 * v, 1800, 0, 160);
        for (let i = 0; i < 3; i++) this.tone(90 + i * 3, 42 + i, 0.85, 0.08 * v);
        break;
      case 'issen':
        this.air(0.2, 0.45 * v, 2200, 0, 400);
        this.tone(1250, 410, 0.32, 0.08 * v, 'triangle');
        this.drum(0.45 * v, 0.11); this.air(0.7, 0.13 * v, 900, 0.1, 180); break;
      case 'ko':
        this.drum(0.45 * v); this.drum(0.32 * v, 0.28);
        this.tone(146.83, 55, 1.15, 0.12 * v, 'triangle'); break;
      case 'win':
        [293.66, 349.23, 440, 587.33].forEach((f, i) =>
          this.tone(f, f, 0.65, 0.075 * v, 'triangle', i * 0.16));
        this.drum(0.24 * v, 0.65); break;
    }
  }

  tick(frame, stage = 'shrine') {
    if (!this.active()) return;
    const now = this.ctx.currentTime;
    if (now < this.nextBeat) return;
    if (now - this.nextBeat > 0.7) this.nextBeat = now;
    this.nextBeat += stage === 'castle' ? 0.43 : 0.54;
    const beat = this.beat++ % 32;
    if (beat % 8 === 0 || beat === 14 || beat === 27) this.drum(beat % 8 ? 0.055 : 0.085);
    if ([2, 7, 11, 18, 23, 29].includes(beat)) {
      const scale = [146.83, 174.61, 196, 220, 261.63, 293.66, 349.23];
      const f = scale[(Math.floor(this.beat / 32) + beat * 3) % scale.length];
      const pitch = stage === 'bamboo' ? f * 1.3348 : f;
      this.tone(pitch, pitch * 0.997, 0.65, 0.036, 'triangle');
      this.tone(pitch * 2, pitch * 2, 0.16, 0.012);
      this.tone(pitch, pitch, 0.55, 0.009, 'sine', 0.2);
    }
  }
}
