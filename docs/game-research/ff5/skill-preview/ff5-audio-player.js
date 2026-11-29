/**
 * Authentic FF5 Pixel Remaster Web Audio SE & Seamless-Loop BGM Player (Phase 13)
 *
 * Plays real decoded FF5 Pixel Remaster CRI HCA v2.0 -> PCM16 WAV sound effects
 * (all battle VFX SEs + 22 resident/system battle SEs) and the 6 iconic Battle BGMs
 * (`Battle 1`, `Battle 2`, `Battle at the Big Bridge`, `The Decisive Battle`,
 * `The Final Battle`, `Victory Fanfare`) with sample-exact CRI HCA loop points
 * (`AudioBufferSourceNode.loopStart` / `loopEnd`).
 *
 * Features:
 *   - Lazy on-demand HTTP fetch + Web Audio `decodeAudioData` with LRU cache
 *   - Millisecond-accurate multi-stage VFX SE scheduling (`se_asset_id`, `se_asset_id_2`,
 *     `critical_se_asset_id`, Unity `EffectPrefab` `delayViewTime` + `delaySeTime`)
 *   - Instant toggle between Authentic Original Audio (`authentic`) and 16-bit Chiptune (`chiptune`)
 *   - Automatic preload of core resident battle UI SEs upon first user audio gesture
 */
(() => {
  const MAX_SE_CACHE = 96;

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
      this.seVolume = 0.88;
      this.bgmVolume = 0.58;

      this.ctx = null;
      this.masterGain = null;
      this.seGain = null;
      this.bgmGain = null;

      this.seCache = new Map(); // filename -> AudioBuffer
      this.seInflight = new Map(); // filename -> Promise<AudioBuffer|null>
      this.bgmCache = new Map(); // theme -> AudioBuffer
      this.bgmInflight = new Map(); // theme -> Promise<AudioBuffer|null>

      this.activeBgmSrc = null;
      this.activeBgmTheme = "";
      this.bgmRequestId = 0;
      this.bgmState = "idle"; // idle | loading | playing | error
      this.preloadedUi = false;

      // Live telemetry for HUD / UI badge
      this.lastSeName = "";
      this.lastSeTs = 0;
      this.onBgmStateChange = null;
    }

    ensureContext() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!this.ctx) {
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 1.0;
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

    preloadCoreUiSe() {
      const coreKeys = [
        "cursor",
        "confirm",
        "atb_ready",
        "cast_black",
        "cast_white",
        "cast_summon",
        "summon_chime",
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
      if (this.fallback) this.fallback.enabled = this.enabled;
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

    _scheduleBuffer(buf, delaySec = 0, vol = 1.0, label = "") {
      if (!this.enabled || !buf) return;
      const ctx = this.ensureContext();
      if (!ctx || !this.seGain) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      g.gain.value = vol;
      src.connect(g);
      g.connect(this.seGain);
      const t0 = ctx.currentTime + Math.max(0, delaySec);
      src.start(t0);
      if (label) {
        this.lastSeName = label;
        this.lastSeTs = performance.now();
      }
    }

    playSeFile(fname, delaySec = 0, vol = 1.0) {
      if (!this.enabled || !fname) return false;
      const ctx = this.ensureContext();
      if (!ctx) return false;
      const cached = this.seCache.get(fname);
      if (cached) {
        this._scheduleBuffer(cached, delaySec, vol, fname);
        return true;
      }
      const reqStart = performance.now();
      this.loadSeBuffer(fname).then((buf) => {
        if (!buf || !this.enabled) return;
        const waitedSec = (performance.now() - reqStart) / 1000;
        // Play immediately if remaining delay still makes sense (within 1.5s window)
        if (waitedSec <= delaySec + 1.5) {
          this._scheduleBuffer(buf, Math.max(0, delaySec - waitedSec), vol, fname);
        }
      });
      return true;
    }

    /**
     * Play authentic FF5 VFX cue schedule:
     *   cues: [{ t: delaySec, id: seId, f: "SWAV_....wav" }, ...]
     *   crit: optional { id, f } played instead when isCrit === true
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
        this.playSeFile(vfxDef.cse.f, 0, 1.05);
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

    playUiSe(key, vol = 0.85) {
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
      if (!this.playUiSe("atb_ready", 0.72) && this.fallback) {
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
          spellblade: "cast_summon",
          magic: "cast_black",
        };
        const uiKey = map[kind] || "cast_black";
        if (this.playUiSe(uiKey, 0.78)) return;
      }
      if (this.fallback) this.fallback.playCast(kind);
    }

    playImpact(style, isHeal) {
      if (!this.enabled) return;
      if (this.mode === "authentic") {
        const key = isHeal ? "cast_white" : style === "physical" ? "hit_slash" : "hit_punch";
        if (this.playUiSe(key, 0.82)) return;
      }
      if (this.fallback) this.fallback.playImpact(style, isHeal);
    }

    playReflect() {
      if (!this.playUiSe("reflect", 0.92) && this.fallback) {
        this.fallback.playReflect();
      }
    }

    playMiss() {
      if (!this.playUiSe("miss", 0.85) && this.fallback) {
        this.fallback.tone(240, 0.08, "triangle", 0.04, 150);
      }
    }

    playGuard() {
      if (!this.playUiSe("guard", 0.9) && this.fallback) {
        this.fallback.tone(620, 0.09, "square", 0.05, 420);
      }
    }

    playAvoid() {
      if (!this.playUiSe("avoid", 0.85) && this.fallback) {
        this.fallback.tone(920, 0.07, "triangle", 0.04, 1380);
      }
    }

    playCursor() {
      if (!this.playUiSe("cursor", 0.65) && this.fallback) {
        this.fallback.tone(1100, 0.04, "square", 0.035);
      }
    }

    playConfirm() {
      if (!this.playUiSe("confirm", 0.72) && this.fallback) {
        this.fallback.tone(1320, 0.04, "triangle", 0.035);
      }
    }

    playEnemyDefeated(isBoss = false) {
      const k = isBoss ? "boss_dead" : "enemy_dead";
      if (!this.playUiSe(k, 0.95) && this.fallback) {
        this.fallback.noise(0.22, 0.06);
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

    // ---------------------------------------------------------------------
    // Authentic FF5 Pixel Remaster Seamless-Loop BGM (HCA loopStart/loopEnd)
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
        if (meta.ls != null && meta.le != null && meta.le > meta.ls && meta.le <= buf.duration + 0.05) {
          src.loop = true;
          src.loopStart = meta.ls;
          src.loopEnd = Math.min(meta.le, buf.duration);
        } else {
          src.loop = true;
        }
        src.connect(this.bgmGain);
        src.start(ctx.currentTime + 0.02);
        this.activeBgmSrc = src;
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
    }

    startBgm(theme = "normal") {
      this.bgmTheme = this.bgms[theme] ? theme : "normal";
      if (!this.bgmEnabled) return;
      this.stopBgm();
      if (this.mode === "authentic" && this.bgms[this.bgmTheme]) {
        this._playAuthenticBgm(this.bgmTheme);
      } else if (this.fallback) {
        this.fallback.bgmEnabled = true;
        this.fallback.startBgm(this.bgmTheme === "exdeath" ? "final" : this.bgmTheme);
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

    // Legacy tone fallback passthrough (used by rare UI actions)
    tone(freq, dur, type, gain, endFreq, delay) {
      if (this.fallback && this.enabled) {
        this.fallback.tone(freq, dur, type, gain, endFreq, delay);
      }
    }
  }

  window.FF5AudioPlayer = FF5AudioPlayer;
})();
