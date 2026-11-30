/**
 * Authentic FF5 Pixel Remaster Web Audio SE & Seamless-Loop BGM Player (Phase 13 -> Phase 15)
 *
 * Plays real decoded FF5 Pixel Remaster CRI HCA v2.0 -> zero-clip SEAD-mastered PCM16 WAVs:
 *   - All 527 audible SEs (from 11 UnityFS SE bundles, mixed with exact SEAD sabf snd+0x6C gain)
 *   - All 7 authentic chanting SEs (White/Black/Time/Blue/Summon/Spellblade/Song)
 *   - All 12 iconic FF5 BGMs with exact SEAD mabf mtrl+0x58 volume and sample-exact HCA loop points
 *
 * Phase 15 Enhancements:
 *   - Automatic one-time global pointerdown/keydown AudioContext unlock (eliminates autoplay mute)
 *   - 4.0s LTE-safe async SE fetch window + active source tracking (stopAllSe)
 *   - Live Master / SE / BGM gain controls + per-BGM mabf_vol balance
 *   - Real-time BGM playhead telemetry (getBgmProgress) for the VFX & Sound Studio Jukebox
 */
(() => {
  const MAX_SE_CACHE = 128;

  class FF5AudioPlayer {
    constructor(audioMeta = {}, retroFallback = null) {
      this.meta = audioMeta || {};
      this.seBaseUrl = this.meta.se_base || "audio/se/";
      this.bgmBaseUrl = this.meta.bgm_base || "audio/bgm/";
      this.uiSe = this.meta.ui_se || {};
      this.bgms = this.meta.bgms || {};
      this.fallback = retroFallback;

      this.mode = "authentic"; // "authentic" | "chiptune"
      this.enabled = true;
      this.bgmEnabled = false;
      this.bgmTheme = "normal";
      this.masterVolume = 1.0;
      this.seVolume = 0.90;
      this.bgmVolume = 0.85; // multiplied by each track's exact SEAD mabf_vol (0.50..0.70)

      this.ctx = null;
      this.masterGain = null;
      this.seGain = null;
      this.bgmGain = null;

      this.seCache = new Map(); // filename -> AudioBuffer
      this.seInflight = new Map(); // filename -> Promise<AudioBuffer|null>
      this.bgmCache = new Map(); // theme -> AudioBuffer
      this.bgmInflight = new Map(); // theme -> Promise<AudioBuffer|null>

      this.activeSeSources = new Set();
      this.activeBgmSrc = null;
      this.activeBgmTrackGain = null;
      this.activeBgmTheme = "";
      this.bgmRequestId = 0;
      this.bgmState = "idle"; // idle | loading | playing | error
      this.bgmStartCtxTime = 0;
      this.bgmBufferDur = 0;
      this.bgmLoopStart = 0;
      this.bgmLoopEnd = 0;
      this.preloadedUi = false;

      // Live telemetry for HUD / Studio UI
      this.lastSeName = "";
      this.lastSeTs = 0;
      this.onBgmStateChange = null;
      this.onSePlayed = null;

      this._bindGlobalUnlock();
    }

    _bindGlobalUnlock() {
      if (typeof window === "undefined") return;
      const unlock = () => {
        if (this.ctx && this.ctx.state === "running") {
          window.removeEventListener("pointerdown", unlock, true);
          window.removeEventListener("keydown", unlock, true);
          return;
        }
        this.ensureContext();
        if (this.ctx && this.ctx.state === "running") {
          window.removeEventListener("pointerdown", unlock, true);
          window.removeEventListener("keydown", unlock, true);
        }
      };
      window.addEventListener("pointerdown", unlock, { capture: true, passive: true });
      window.addEventListener("keydown", unlock, { capture: true, passive: true });
    }

    ensureContext() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!this.ctx) {
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.masterVolume;
        this.masterGain.connect(this.ctx.destination);

        this.seGain = this.ctx.createGain();
        this.seGain.gain.value = this.seVolume;
        this.seGain.connect(this.masterGain);

        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.value = this.bgmVolume;
        this.bgmGain.connect(this.masterGain);
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      if (!this.preloadedUi && this.mode === "authentic") {
        this.preloadedUi = true;
        this.preloadCoreUiSe();
      }
      return this.ctx;
    }

    setMasterVolume(val) {
      this.masterVolume = Math.max(0, Math.min(1.5, Number(val) || 0));
      if (this.masterGain) this.masterGain.gain.value = this.masterVolume;
    }

    setSeVolume(val) {
      this.seVolume = Math.max(0, Math.min(1.5, Number(val) || 0));
      if (this.seGain) this.seGain.gain.value = this.seVolume;
    }

    setBgmVolume(val) {
      this.bgmVolume = Math.max(0, Math.min(1.5, Number(val) || 0));
      if (this.bgmGain) this.bgmGain.gain.value = this.bgmVolume;
    }

    preloadCoreUiSe() {
      const coreKeys = [
        "cursor",
        "confirm",
        "atb_ready",
        "cast_black",
        "cast_white",
        "cast_time",
        "cast_blue",
        "cast_summon",
        "cast_spellblade",
        "cast_song",
        "hit_slash",
        "crit_sword",
        "miss",
        "reflect",
        "enemy_dead",
      ];
      coreKeys.forEach((k) => {
        const entry = this.uiSe[k];
        if (entry?.f) this.loadSeBuffer(entry.f);
      });
    }

    setMode(newMode) {
      const m = newMode === "chiptune" ? "chiptune" : "authentic";
      if (this.mode === m) return;
      this.mode = m;
      if (this.bgmEnabled) {
        this.stopBgm();
        this.startBgm(this.bgmTheme);
      }
    }

    setEnabled(on) {
      this.enabled = !!on;
      if (!this.enabled) this.stopAllSe();
      if (this.fallback) this.fallback.enabled = this.enabled;
    }

    stopAllSe() {
      for (const src of Array.from(this.activeSeSources)) {
        try {
          src.stop();
          src.disconnect();
        } catch (_e) {}
      }
      this.activeSeSources.clear();
    }

    getLastSeLabel(maxAgeMs = 4500) {
      if (!this.lastSeName) return "";
      if (performance.now() - this.lastSeTs > maxAgeMs) return "";
      return this.lastSeName;
    }

    getCurrentBgmTitle() {
      const m = this.bgms[this.activeBgmTheme || this.bgmTheme];
      return m ? m.title : this.bgmTheme;
    }

    getBgmProgress() {
      if (!this.activeBgmSrc || !this.ctx || !this.bgmBufferDur || this.bgmState !== "playing") {
        return { playing: false, theme: this.activeBgmTheme || this.bgmTheme, elapsed: 0, dur: 0, loopStart: 0, loopEnd: 0, pct: 0 };
      }
      const raw = Math.max(0, this.ctx.currentTime - this.bgmStartCtxTime);
      let pos = raw;
      if (this.bgmLoopEnd > this.bgmLoopStart && raw > this.bgmLoopEnd) {
        const loopSpan = Math.max(0.1, this.bgmLoopEnd - this.bgmLoopStart);
        pos = this.bgmLoopStart + ((raw - this.bgmLoopStart) % loopSpan);
      } else if (this.bgmBufferDur > 0) {
        pos = raw % this.bgmBufferDur;
      }
      return {
        playing: true,
        theme: this.activeBgmTheme,
        elapsed: pos,
        dur: this.bgmBufferDur,
        loopStart: this.bgmLoopStart,
        loopEnd: this.bgmLoopEnd,
        pct: Math.min(1, pos / Math.max(0.01, this.bgmBufferDur)),
      };
    }

    _touchSeLru(fname, buf) {
      if (this.seCache.has(fname)) this.seCache.delete(fname);
      this.seCache.set(fname, buf);
      while (this.seCache.size > MAX_SE_CACHE) {
        const oldest = this.seCache.keys().next().value;
        this.seCache.delete(oldest);
      }
    }

    async loadSeBuffer(fname) {
      if (!fname) return null;
      if (this.seCache.has(fname)) {
        const b = this.seCache.get(fname);
        this._touchSeLru(fname, b);
        return b;
      }
      if (this.seInflight.has(fname)) return this.seInflight.get(fname);
      const ctx = this.ensureContext();
      if (!ctx) return null;

      const url = `${this.seBaseUrl}${encodeURIComponent(fname)}`;
      const prom = fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((ab) => (ab ? ctx.decodeAudioData(ab) : null))
        .then((buf) => {
          if (buf) this._touchSeLru(fname, buf);
          this.seInflight.delete(fname);
          return buf;
        })
        .catch(() => {
          this.seInflight.delete(fname);
          return null;
        });
      this.seInflight.set(fname, prom);
      return prom;
    }

    _scheduleBuffer(buf, delaySec = 0, vol = 1.0, label = "", loop = false) {
      if (!this.enabled || !buf) return null;
      const ctx = this.ensureContext();
      if (!ctx || !this.seGain) return null;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = !!loop;
      const g = ctx.createGain();
      g.gain.value = vol;
      src.connect(g);
      g.connect(this.seGain);
      const t0 = ctx.currentTime + Math.max(0, delaySec);
      this.activeSeSources.add(src);
      src.onended = () => {
        this.activeSeSources.delete(src);
        try {
          g.disconnect();
        } catch (_e) {}
      };
      src.start(t0);
      if (label) {
        this.lastSeName = label;
        this.lastSeTs = performance.now();
        if (typeof this.onSePlayed === "function") {
          this.onSePlayed(label, { delaySec, duration: buf.duration });
        }
      }
      return src;
    }

    playSeFile(fname, delaySec = 0, vol = 1.0, opts = {}) {
      if (!this.enabled || !fname) return false;
      const ctx = this.ensureContext();
      if (!ctx) return false;
      const loop = !!opts.loop;
      const cached = this.seCache.get(fname);
      if (cached) {
        this._scheduleBuffer(cached, delaySec, vol, fname, loop);
        return true;
      }
      const reqStart = performance.now();
      this.loadSeBuffer(fname).then((buf) => {
        if (!buf || !this.enabled) return;
        const waitedSec = (performance.now() - reqStart) / 1000;
        // Generous 4.0s window so mobile LTE first-time fetches never drop SE audio
        if (waitedSec <= delaySec + 4.0) {
          this._scheduleBuffer(buf, Math.max(0, delaySec - waitedSec), vol, fname, loop);
        }
      });
      return true;
    }

    /**
     * Play authentic FF5 VFX cue schedule:
     *   cues: [{ t: delaySec, id: seId, f: "SWAV_....wav", d, vol, wf }, ...]
     *   cse: optional { id, f, d, vol, wf } played instead when isCrit === true
     */
    playVfxAudio(vfxDef, opts = {}) {
      if (!this.enabled) return [];
      const isCrit = !!opts.isCrit;
      const isHeal = !!opts.isHeal;
      const style = opts.fallbackStyle || "magic";

      if (this.mode !== "authentic" || !vfxDef) {
        if (this.fallback) this.fallback.playImpact(style, isHeal);
        return [];
      }

      if (isCrit && vfxDef.cse?.f) {
        this.playSeFile(vfxDef.cse.f, 0, 1.04);
        return [vfxDef.cse.f];
      }

      const cues = Array.isArray(vfxDef.cues) ? vfxDef.cues : [];
      if (cues.length === 0) {
        if (this.fallback) this.fallback.playImpact(style, isHeal);
        return [];
      }

      const scheduled = [];
      cues.forEach((cue, idx) => {
        if (!cue || !cue.f) return;
        const delay = Number(cue.t || 0);
        this.playSeFile(cue.f, delay, idx === 0 ? 1.0 : 0.96);
        scheduled.push(cue.f);
      });
      return scheduled;
    }

    playUiSe(key, vol = 0.88) {
      if (!this.enabled) return false;
      if (this.mode === "authentic") {
        const entry = this.uiSe[key];
        if (entry?.f) {
          this.playSeFile(entry.f, 0, vol);
          return true;
        }
      }
      return false;
    }

    // Convenience wrappers mirroring RetroSfx API so battle-sim.js delegates cleanly
    playAtbReady() {
      if (!this.playUiSe("atb_ready", 0.78) && this.fallback) {
        this.fallback.playAtbReady();
      }
    }

    playCast(kind) {
      if (!this.enabled) return;
      if (this.mode === "authentic") {
        const map = {
          summon: "summon_chime",
          white: "cast_white",
          heal: "cast_white",
          buff: "cast_white",
          black: "cast_black",
          time: "cast_time",
          blue: "cast_blue",
          spellblade: "cast_spellblade",
          song: "cast_song",
          dance: "cast_dance",
          magic: "cast_black",
        };
        const uiKey = map[kind] || "cast_black";
        if (this.playUiSe(uiKey, 0.84)) return;
      }
      if (this.fallback) this.fallback.playCast(kind);
    }

    playImpact(style, isHeal) {
      if (!this.enabled) return;
      if (this.mode === "authentic") {
        const key = isHeal ? "cast_white" : style === "physical" ? "hit_slash" : "hit_punch";
        if (this.playUiSe(key, 0.86)) return;
      }
      if (this.fallback) this.fallback.playImpact(style, isHeal);
    }

    playReflect() {
      if (!this.playUiSe("reflect", 0.92) && this.fallback) {
        this.fallback.playReflect();
      }
    }

    playMiss() {
      if (!this.playUiSe("miss", 0.86) && this.fallback) {
        this.fallback.tone(240, 0.08, "triangle", 0.04, 150);
      }
    }

    playGuard() {
      if (!this.playUiSe("guard", 0.9) && this.fallback) {
        this.fallback.tone(620, 0.09, "square", 0.05, 420);
      }
    }

    playAvoid() {
      if (!this.playUiSe("avoid", 0.86) && this.fallback) {
        this.fallback.tone(920, 0.07, "triangle", 0.04, 1380);
      }
    }

    playCursor() {
      if (!this.playUiSe("cursor", 0.68) && this.fallback) {
        this.fallback.tone(1100, 0.04, "square", 0.035);
      }
    }

    playConfirm() {
      if (!this.playUiSe("confirm", 0.74) && this.fallback) {
        this.fallback.tone(1320, 0.04, "triangle", 0.035);
      }
    }

    playEnemyDefeated(isBoss = false) {
      const k = isBoss ? "boss_dead" : "enemy_dead";
      if (!this.playUiSe(k, 0.95) && this.fallback) {
        this.fallback.noise(0.22, 0.06);
      }
    }

    /** Phase 18: Authentic encount_effect.csv battle encounter transition SE (#13 SWAV_ff0_se022_encount.wav) */
    playEncounter() {
      if (!this.playUiSe("encount", 0.92) && this.fallback) {
        this.fallback.tone(620, 0.14, "sawtooth", 0.05, 180, 0);
        this.fallback.tone(420, 0.18, "sawtooth", 0.05, 90, 0.1);
      }
    }

    playVictory() {
      if (!this.enabled) return;
      if (this.mode === "authentic" && this.bgms.victory) {
        this.stopBgm();
        this._playAuthenticBgm("victory", { forcePlay: true });
        return;
      }
      if (this.fallback) this.fallback.playVictory();
    }

    /** Phase 18: Authentic FF5 Requiem (SWAV_BGM_FF5_09.wav) on party defeat */
    playGameOver() {
      if (!this.enabled) return;
      if (this.mode === "authentic" && this.bgms.gameover) {
        this.stopBgm();
        this._playAuthenticBgm("gameover", { forcePlay: true });
        return;
      }
      if (this.fallback) {
        [330, 311, 294, 247].forEach((f, i) => this.fallback.tone(f, 0.25, "triangle", 0.05, f * 0.96, i * 0.22));
      }
    }

    // ---------------------------------------------------------------------
    // Authentic FF5 Pixel Remaster Seamless-Loop BGM (HCA loopStart/loopEnd + mabf_vol)
    // ---------------------------------------------------------------------
    async loadBgmBuffer(theme) {
      const meta = this.bgms[theme] || this.bgms.normal;
      if (!meta?.f) return null;
      if (this.bgmCache.has(theme)) return this.bgmCache.get(theme);
      if (this.bgmInflight.has(theme)) return this.bgmInflight.get(theme);
      const ctx = this.ensureContext();
      if (!ctx) return null;

      const url = `${this.bgmBaseUrl}${encodeURIComponent(meta.f)}`;
      const prom = fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((ab) => (ab ? ctx.decodeAudioData(ab) : null))
        .then((buf) => {
          if (buf) this.bgmCache.set(theme, buf);
          this.bgmInflight.delete(theme);
          return buf;
        })
        .catch(() => {
          this.bgmInflight.delete(theme);
          return null;
        });
      this.bgmInflight.set(theme, prom);
      return prom;
    }

    _notifyBgm(state, theme) {
      this.bgmState = state;
      if (typeof this.onBgmStateChange === "function") {
        this.onBgmStateChange(state, theme, this.bgms[theme] || null);
      }
    }

    _playAuthenticBgm(theme, opts = {}) {
      const forcePlay = !!opts.forcePlay;
      const meta = this.bgms[theme] || this.bgms.normal;
      if (!meta) return;
      const reqId = ++this.bgmRequestId;
      this.activeBgmTheme = theme;
      this._notifyBgm("loading", theme);

      this.loadBgmBuffer(theme).then((buf) => {
        if (reqId !== this.bgmRequestId) return;
        if (!forcePlay && !this.bgmEnabled) return;
        if (!buf) {
          this._notifyBgm("error", theme);
          return;
        }
        const ctx = this.ensureContext();
        if (!ctx || !this.bgmGain) return;
        this._stopAuthenticSourceOnly();

        const src = ctx.createBufferSource();
        src.buffer = buf;
        let ls = 0;
        let le = buf.duration;
        if (meta.ls != null && meta.le != null && meta.le > meta.ls && meta.le <= buf.duration + 0.05) {
          src.loop = true;
          ls = meta.ls;
          le = Math.min(meta.le, buf.duration);
          src.loopStart = ls;
          src.loopEnd = le;
        } else {
          src.loop = !(theme === "gameover" || theme === "opening");
        }
        // Apply exact SEAD mabf mtrl+0x58 mixing volume (typically 0.50..0.70)
        const trackGain = ctx.createGain();
        trackGain.gain.value = typeof meta.vol === "number" ? meta.vol : 0.6;
        src.connect(trackGain);
        trackGain.connect(this.bgmGain);
        const startAt = ctx.currentTime + 0.02;
        src.start(startAt);
        this.activeBgmSrc = src;
        this.activeBgmTrackGain = trackGain;
        this.bgmStartCtxTime = startAt;
        this.bgmBufferDur = buf.duration;
        this.bgmLoopStart = ls;
        this.bgmLoopEnd = le;
        this._notifyBgm("playing", theme);
      });
    }

    _stopAuthenticSourceOnly() {
      if (this.activeBgmSrc) {
        try {
          this.activeBgmSrc.stop();
          this.activeBgmSrc.disconnect();
        } catch (_e) {}
        this.activeBgmSrc = null;
      }
      if (this.activeBgmTrackGain) {
        try {
          this.activeBgmTrackGain.disconnect();
        } catch (_e) {}
        this.activeBgmTrackGain = null;
      }
      this.bgmBufferDur = 0;
    }

    playBgmDirect(theme) {
      if (!this.bgms[theme]) return;
      this.bgmEnabled = true;
      this.bgmTheme = theme;
      this.stopBgm();
      this.bgmEnabled = true;
      if (this.mode === "authentic") {
        this._playAuthenticBgm(theme);
      } else {
        this.startBgm(theme);
      }
    }

    startBgm(theme = "normal") {
      this.bgmTheme = this.bgms[theme] ? theme : "normal";
      if (!this.bgmEnabled) return;
      this.stopBgm();
      this.bgmEnabled = true;
      if (this.mode === "authentic" && this.bgms[this.bgmTheme]) {
        this._playAuthenticBgm(this.bgmTheme);
      } else if (this.fallback) {
        this.fallback.bgmEnabled = true;
        const fbTheme = ["normal", "boss", "bridge", "final"].includes(this.bgmTheme)
          ? this.bgmTheme
          : this.bgmTheme === "exdeath" || this.bgmTheme === "exdeath_castle"
            ? "final"
            : "normal";
        this.fallback.startBgm(fbTheme);
        this._notifyBgm("playing", this.bgmTheme);
      }
    }

    stopBgm() {
      this.bgmRequestId++;
      this._stopAuthenticSourceOnly();
      if (this.fallback) {
        this.fallback.stopBgm();
      }
      this._notifyBgm("idle", this.bgmTheme);
    }

    // Legacy tone fallback passthrough
    tone(freq, dur, type, gain, endFreq, delay) {
      if (this.fallback && this.enabled) {
        this.fallback.tone(freq, dur, type, gain, endFreq, delay);
      }
    }
  }

  window.FF5AudioPlayer = FF5AudioPlayer;
})();
