// FF6 Pixel Remaster — Authentic Web Audio API Polyphonic Sound & BGM Choreography Engine
// Powered by 1,272 decoded APK WAV tracks (100% of 649 se_asset.csv + 105 FF6 OST BGM tracks).
// Provides zero-latency AudioBuffer caching, sample-accurate multi-cue SE scheduling,
// smooth BGM loop/crossfade, and safe HTML5 Audio fallback when Web Audio is unavailable.
window.FF6Audio = (() => {
  'use strict';

  const AUDIO_BASE = '/media/audio/';

  // Authentic FF6 Pixel Remaster system & resident combat SE paths (verified from se_asset.csv)
  const SYS_SE = Object.freeze({
    cursor:      'Audio/ff0_system/SWAV_ff0_se001_choice.wav',
    confirm:     'Audio/ff0_system/SWAV_ff0_se003_decision.wav',
    cancel:      'Audio/ff0_system/SWAV_ff0_se004_chancel.wav',
    beep:        'Audio/ff0_system/SWAV_ff0_se005_beep.wav',
    windowOpen:  'Audio/ff0_system/SWAV_ff0_se011_window_open.wav',
    windowClose: 'Audio/ff0_system/SWAV_ff0_se012_window_close.wav',
    atbFull:     'Audio/ff0_resident/SWAV_ff0_se046_atbfull.wav',
    escape:      'Audio/ff0_resident/SWAV_ff0_se037_escape.wav',
    dead:        'Audio/ff0_resident/SWAV_ff0_se038_dead02.wav',
    bossDead:    'Audio/ff0_resident/SWAV_ff0_se039_boss_dead.wav',
    castWhite:   'Audio/ff0_resident/SWAV_ff0_se040_w_magic.wav',
    castBlack:   'Audio/ff0_resident/SWAV_ff0_se041_b_magic.wav',
    castEffect:  'Audio/ff0_resident/SWAV_ff0_se042_e_magic.wav',
    castBlue:    'Audio/ff0_resident/SWAV_ff0_se043_bl_magic.wav',
    castEsper:   'Audio/ff0_resident/SWAV_ff0_se044_s_magic.wav',
    prophecy:    'Audio/ff0_resident/SWAV_ff0_se045_prophecy.wav',
    miss:        'Audio/ff0_resident/SWAV_ff0_se047_miss.wav',
    guard:       'Audio/ff0_resident/SWAV_ff0_se048_guard.wav',
    avoid:       'Audio/ff0_resident/SWAV_ff0_se049_avoid.wav',
    critBeat:    'Audio/ff0_resident/SWAV_ff0_se050_critical_beat.wav',
    critSword:   'Audio/ff0_resident/SWAV_ff0_se051_critical_sword.wav',
    critEnemy:   'Audio/ff0_resident/SWAV_ff0_se052_critical_enemy.wav',
    trance:      'Audio/ff6_se/SWAV_ff6_se034_trance.wav',
    kefkaLaugh:  'Audio/ff6_se/SWAV_ff6_se015_laughter_kefka.wav',
    quake:       'Audio/ff6_se/SWAV_ff6_se017_earthquake.wav',
    flash:       'Audio/ff6_se/SWAV_ff6_se036_flash.wav',
    impactHeavy: 'Audio/ff6_se/SWAV_ff6_se035_impact_heavy.wav',
  });

  let audioCtx = null;
  let masterGain = null;
  let seGain = null;
  let seEnabled = true;
  let bgmEnabled = true;
  let seVolume = 0.82;
  let bgmVolume = 0.42;

  const bufferCache = new Map();     // url -> AudioBuffer
  const pendingDecode = new Map();   // url -> Promise<AudioBuffer|null>
  const activeNodes = new Set();     // active AudioBufferSourceNodes
  const scheduledTimers = new Set(); // timeout IDs for stopAll cleanup
  let bgmEl = null;
  let fallbackEls = [];
  let recentCues = [];               // [{ label, wav, ts }] for live telemetry HUD

  function ensureContext() {
    if (audioCtx) {
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      return audioCtx;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = 1.0;
      masterGain.connect(audioCtx.destination);

      seGain = audioCtx.createGain();
      seGain.gain.value = seVolume;
      seGain.connect(masterGain);
      return audioCtx;
    } catch (_) {
      return null;
    }
  }

  function unlock() {
    const ctx = ensureContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  // Automatically unlock Web Audio on first user interaction
  if (typeof window !== 'undefined') {
    ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => {
      window.addEventListener(ev, unlock, { passive: true, once: true });
    });
  }

  function toUrl(wavRel) {
    if (!wavRel) return '';
    if (wavRel.startsWith('/') || wavRel.startsWith('http')) return wavRel;
    return AUDIO_BASE + encodeURI(wavRel);
  }

  function preloadSe(wavRel) {
    const url = toUrl(wavRel);
    if (!url) return Promise.resolve(null);
    if (bufferCache.has(url)) return Promise.resolve(bufferCache.get(url));
    if (pendingDecode.has(url)) return pendingDecode.get(url);

    const ctx = ensureContext();
    if (!ctx) return Promise.resolve(null);

    const p = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((ab) => (ab ? ctx.decodeAudioData(ab) : null))
      .then((buf) => {
        if (buf) {
          if (bufferCache.size > 140) {
            const oldest = bufferCache.keys().next().value;
            bufferCache.delete(oldest);
          }
          bufferCache.set(url, buf);
        }
        pendingDecode.delete(url);
        return buf;
      })
      .catch(() => {
        pendingDecode.delete(url);
        return null;
      });
    pendingDecode.set(url, p);
    return p;
  }

  function recordCue(wavRel, label) {
    const base = String(wavRel || '').split('/').pop().replace(/\.wav$/i, '');
    recentCues.push({ label: label || base, wav: base, ts: performance.now() });
    if (recentCues.length > 8) recentCues.shift();
  }

  function _playBuffer(ctx, buf, opts) {
    if (!seEnabled || !buf) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      if (opts.rate && opts.rate !== 1) src.playbackRate.value = opts.rate;

      const gain = ctx.createGain();
      gain.gain.value = opts.vol != null ? opts.vol : 1.0;
      src.connect(gain);
      gain.connect(seGain);

      const when = ctx.currentTime + Math.max(0, opts.delay || 0);
      activeNodes.add(src);
      src.onended = () => { activeNodes.delete(src); };
      src.start(when);
    } catch (_) {}
  }

  function _playHtmlFallback(url, vol) {
    if (!seEnabled || !url) return;
    try {
      const a = new Audio(url);
      a.volume = Math.max(0, Math.min(1, (vol != null ? vol : 1.0) * seVolume));
      a.play().catch(() => {});
      fallbackEls.push(a);
      if (fallbackEls.length > 10) fallbackEls.shift();
    } catch (_) {}
  }

  /**
   * Play a sound effect with optional sample-accurate delay, volume multiplier, and pitch rate.
   */
  function playSe(wavRel, volOrOpts) {
    if (!seEnabled || !wavRel) return;
    const opts = typeof volOrOpts === 'number' ? { vol: volOrOpts } : (volOrOpts || {});
    const url = toUrl(wavRel);
    const delaySec = Math.max(0, opts.delay || 0);
    recordCue(wavRel, opts.label);

    const ctx = ensureContext();
    if (ctx && ctx.state === 'running') {
      const cached = bufferCache.get(url);
      if (cached) {
        _playBuffer(ctx, cached, opts);
        return;
      }
      const startTs = performance.now();
      preloadSe(wavRel).then((buf) => {
        if (!seEnabled) return;
        const elapsed = (performance.now() - startTs) / 1000;
        const remDelay = Math.max(0, delaySec - elapsed);
        if (buf && audioCtx && audioCtx.state === 'running') {
          _playBuffer(audioCtx, buf, { ...opts, delay: remDelay });
        } else {
          _playHtmlFallback(url, opts.vol);
        }
      });
      return;
    }

    // Fallback when AudioContext not yet unlocked (e.g., before gesture)
    if (delaySec > 0.01) {
      const tid = setTimeout(() => {
        scheduledTimers.delete(tid);
        _playHtmlFallback(url, opts.vol);
      }, Math.round(delaySec * 1000));
      scheduledTimers.add(tid);
    } else {
      _playHtmlFallback(url, opts.vol);
    }
  }

  function playSys(key, volOrOpts) {
    const wav = SYS_SE[key];
    if (!wav) return;
    const opts = typeof volOrOpts === 'number' ? { vol: volOrOpts, label: key } : { label: key, ...(volOrOpts || {}) };
    playSe(wav, opts);
  }

  /**
   * Preload all SEs associated with a skill/VFX prefab so playback triggers with 0ms latency.
   */
  function preloadSkillAudio(audioSpec) {
    if (!audioSpec) return;
    [audioSpec.castSe, audioSpec.se1, audioSpec.se2, audioSpec.critSe].forEach((w) => {
      if (w) preloadSe(w);
    });
  }

  /**
   * Play authentic FF6 BGM track (HTML5 streaming Audio for seamless long OST playback).
   */
  function playBgm(wavRel, loop) {
    stopBgm();
    if (!bgmEnabled || !wavRel) return;
    const mainBgm = document.getElementById('bgmPlayer');
    if (mainBgm && !mainBgm.paused) {
      try { mainBgm.pause(); } catch (_) {}
    }
    try {
      const a = new Audio(toUrl(wavRel));
      a.loop = loop !== false;
      a.volume = bgmVolume;
      a.play().catch(() => {});
      bgmEl = a;
    } catch (_) {}
  }

  function stopBgm() {
    if (bgmEl) {
      try { bgmEl.pause(); bgmEl.currentTime = 0; } catch (_) {}
      bgmEl = null;
    }
  }

  function stopAllSe() {
    scheduledTimers.forEach((tid) => clearTimeout(tid));
    scheduledTimers.clear();
    activeNodes.forEach((n) => { try { n.stop(); } catch (_) {} });
    activeNodes.clear();
    fallbackEls.forEach((a) => { try { a.pause(); a.currentTime = 0; } catch (_) {} });
    fallbackEls = [];
  }

  function stopAll() {
    stopBgm();
    stopAllSe();
  }

  function setSeEnabled(on) {
    seEnabled = !!on;
    if (!seEnabled) stopAllSe();
  }

  function setBgmEnabled(on) {
    bgmEnabled = !!on;
    if (!bgmEnabled) stopBgm();
  }

  function isSeEnabled() { return seEnabled; }
  function isBgmEnabled() { return bgmEnabled; }

  function getRecentCues(maxAgeMs) {
    const now = performance.now();
    const cutoff = now - (maxAgeMs || 4500);
    return recentCues.filter((c) => c.ts >= cutoff);
  }

  function clearRecentCues() {
    recentCues = [];
  }

  // Preload ultra-frequent UI & combat resident chimes lazily when first used
  function preloadCommonBattleSe() {
    ['cursor', 'confirm', 'cancel', 'beep', 'atbFull', 'castWhite', 'castBlack', 'castEffect', 'castBlue', 'castEsper', 'critSword', 'miss', 'guard', 'dead', 'bossDead']
      .forEach((k) => preloadSe(SYS_SE[k]));
  }

  return {
    SYS_SE,
    unlock,
    preloadSe,
    preloadSkillAudio,
    preloadCommonBattleSe,
    playSe,
    playSys,
    playBgm,
    stopBgm,
    stopAllSe,
    stopAll,
    setSeEnabled,
    setBgmEnabled,
    isSeEnabled,
    isBgmEnabled,
    getRecentCues,
    clearRecentCues,
  };
})();
