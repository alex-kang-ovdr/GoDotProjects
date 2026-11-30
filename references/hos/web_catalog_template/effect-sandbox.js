/* Isolated Effect & Visual Choreography Preview Sandbox (v3: Real Blizzard Flipbook/Splat + Zero-Bleed Reset)
 * Guarantees 100% deterministic cleanup between effect previews:
 *   - Cancels active requestAnimationFrame & clears all tracked setTimeout handles
 *   - Stops, pauses, zeroes, and detaches every active HTMLAudioElement
 *   - Purges particles, flashes, screen-shake, trigger flags, and session sprite image cache
 *   - Resets Canvas 2D transform, alpha, compositeOperation, shadow, lineDash, and filter
 *   - Disposes paired WebGL2 3D VFX viewer resources via disposeModel() (VAOs/VBOs/IBOs/Textures/3D particles)
 *   - Drives real extracted Blizzard M3 PAR_ v24 flipbook spritesheets & PROJ ground splat PNGs
 */
(function (global) {
  'use strict';

  function hexToRgb(hex) {
    if (!hex || hex.length < 7) return [56, 189, 248];
    return [
      parseInt(hex.slice(1, 3), 16) || 0,
      parseInt(hex.slice(3, 5), 16) || 0,
      parseInt(hex.slice(5, 7), 16) || 0,
    ];
  }

  function lerpRgbCss(cA, cB, t, alpha) {
    const u = Math.max(0, Math.min(1, t));
    const r = Math.round(cA[0] + (cB[0] - cA[0]) * u);
    const g = Math.round(cA[1] + (cB[1] - cA[1]) * u);
    const b = Math.round(cA[2] + (cB[2] - cA[2]) * u);
    return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
  }

  class EffectPreviewSandbox {
    constructor(canvas, options = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.onPhase = options.onPhase || (() => {});
      this.onReset = options.onReset || (() => {});
      this.vfx3dViewer = options.vfx3dViewer || null;

      this.sessionId = 0;
      this.soundEnabled = true;
      this._rafId = null;
      this._timers = new Set();
      this._activeAudios = new Set();
      this._sessionImages = new Map(); // url -> HTMLImageElement (strictly purged on reset)

      // Per-session ephemeral simulation state (always zeroed in reset())
      this._particles = [];
      this._flashes = [];
      this._triggered = new Set();
      this._shake = { x: 0, y: 0, mag: 0 };
      this._currentSpec = null;
      this._lastResetReport = null;

      this._drawIdleBackdrop();
    }

    stopAllAudio() {
      for (const aud of this._activeAudios) {
        try {
          aud.onended = null;
          aud.onerror = null;
          aud.pause();
          aud.currentTime = 0;
          aud.removeAttribute('src');
          aud.load();
        } catch (_) {}
      }
      this._activeAudios.clear();
    }

    /**
     * Hard synchronous reset: completely tears down any running effect preview
     * so the next preview starts from a mathematically clean slate with ZERO bleed.
     */
    reset(reason = 'switch') {
      const prevParticles = this._particles.length;
      const prevFlashes = this._flashes.length;
      const prevAudios = this._activeAudios.size;
      const prevTimers = this._timers.size;
      const prevImages = this._sessionImages.size;
      const hadRaf = this._rafId !== null;

      // 1. Invalidate active session token
      this.sessionId++;

      // 2. Cancel animation loop
      if (this._rafId !== null) {
        cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }

      // 3. Clear every scheduled timer
      for (const tid of this._timers) clearTimeout(tid);
      this._timers.clear();

      // 4. Stop, rewind, and detach EVERY active audio instance
      this.stopAllAudio();

      // 5. Detach & clear session sprite images so stale loads cannot bleed
      for (const img of this._sessionImages.values()) {
        img.onload = null;
        img.onerror = null;
      }
      this._sessionImages.clear();

      // 6. Purge all simulation entities & trigger flags
      this._particles.length = 0;
      this._flashes.length = 0;
      this._triggered.clear();
      this._shake.x = 0;
      this._shake.y = 0;
      this._shake.mag = 0;
      this._currentSpec = null;

      // 7. Hard reset Canvas 2D pipeline state
      const ctx = this.ctx;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1.0;
      ctx.globalCompositeOperation = 'source-over';
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.lineDashOffset = 0;
      ctx.setLineDash([]);
      ctx.filter = 'none';
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this._drawIdleBackdrop();

      // 8. Dispose paired 3D VFX WebGL2 viewport (VAOs/VBOs/IBOs/Textures/3D particles)
      let gpuFreed = 0;
      if (this.vfx3dViewer) {
        const gRes = this.vfx3dViewer.disposeModel();
        gpuFreed = gRes ? gRes.freed : 0;
      }

      const report = {
        sessionId: this.sessionId,
        reason,
        cleared: { particles: prevParticles, flashes: prevFlashes, audios: prevAudios, timers: prevTimers, images: prevImages, raf: hadRaf, gpuFreed },
        postState: this.inspectCleanState(),
      };
      this._lastResetReport = report;
      this.onReset(report);
      this.onPhase(`초기화 완료 (Session #${this.sessionId}) — 잔여 파티클 0 · 오디오 0 · 타이머 0 · GPU 0`);
      return report;
    }

    inspectCleanState() {
      const ctx = this.ctx;
      const m = ctx.getTransform();
      const identityTransform = m.a === 1 && m.b === 0 && m.c === 0 && m.d === 1 && m.e === 0 && m.f === 0;
      return {
        particles: this._particles.length,
        flashes: this._flashes.length,
        activeAudios: this._activeAudios.size,
        activeTimers: this._timers.size,
        cachedImages: this._sessionImages.size,
        rafActive: this._rafId !== null,
        globalAlpha: ctx.globalAlpha,
        compositeOp: ctx.globalCompositeOperation,
        identityTransform,
        gpuDiag: this.vfx3dViewer ? this.vfx3dViewer.getDiagnostics() : null,
      };
    }

    _schedule(session, delayMs, fn) {
      const tid = setTimeout(() => {
        this._timers.delete(tid);
        if (session !== this.sessionId) return;
        fn();
      }, delayMs);
      this._timers.add(tid);
      return tid;
    }

    _playSfx(session, url, volume = 0.78) {
      if (!this.soundEnabled || !url || session !== this.sessionId) return;
      const aud = new Audio(url);
      aud.volume = volume;
      this._activeAudios.add(aud);
      const cleanup = () => { this._activeAudios.delete(aud); };
      aud.onended = cleanup;
      aud.onerror = cleanup;
      aud.play().catch(cleanup);
    }

    _preloadSessionImage(session, url) {
      if (!url || this._sessionImages.has(url)) return;
      const img = new Image();
      img._ready = false;
      this._sessionImages.set(url, img);
      img.onload = () => {
        if (session !== this.sessionId) return;
        img._ready = true;
      };
      img.onerror = () => {
        if (session === this.sessionId) this._sessionImages.delete(url);
      };
      img.src = url;
    }

    _drawIdleBackdrop() {
      const ctx = this.ctx;
      const W = this.canvas.width, H = this.canvas.height;
      ctx.fillStyle = '#070b14';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(56,189,248,0.11)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < W; gx += 45) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
      for (let gy = 0; gy < H; gy += 45) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }
    }

    /**
     * Resets any previous effect cleanly, then immediately plays the new effect choreography
     * driven by extracted Blizzard PAR_ v24 flipbooks + PROJ splats + CEffect* timing + synced SFX.
     */
    play(spec, { withSound = true } = {}) {
      this.reset('select:' + (spec?.id || 'unknown'));
      if (!spec) return null;

      const mySession = this.sessionId;
      this._currentSpec = spec;
      const W = this.canvas.width, H = this.canvas.height;
      const caster = { x: 145, y: H * 0.56 };
      const target = { x: W - 165, y: H * 0.56 };

      const [c1, c2, cBg] = spec.palette || ['#38bdf8', '#a5f3fc', '#0c253a'];
      const emitters = (spec.par_emitters && spec.par_emitters.length)
        ? spec.par_emitters
        : [{ color_start: c1, color_mid: c2, color_end: cBg, alpha_mid: 0.9, speed: [3, 6], lifespan: [0.5, 0.9], rate: 30, size: [0.18, 0.35], flipbook: [1, 1], texture: '' }];
      const projDecals = spec.proj_decals || [];

      // Preload real Blizzard PAR_ flipbook & PROJ ground splat PNGs strictly bound to mySession
      for (const em of emitters) if (em.texture) this._preloadSessionImage(mySession, em.texture);
      for (const pr of projDecals) if (pr.texture) this._preloadSessionImage(mySession, pr.texture);

      const spawnFromEmitter = (x, y, count, emitterIdx = 0, speedScale = 24, angleCenter = null, angleSpread = Math.PI * 2) => {
        const em = emitters[emitterIdx % emitters.length];
        const rgbS = hexToRgb(em.color_start !== '#000000' ? em.color_start : c1);
        const rgbM = hexToRgb(em.color_mid !== '#000000' ? em.color_mid : c2);
        const rgbE = hexToRgb(em.color_end !== '#000000' ? em.color_end : cBg);
        const minSpd = Math.max(1.5, em.speed[0] || 2.0);
        const maxSpd = Math.max(minSpd + 1.5, em.speed[1] || minSpd * 1.6);
        const minLife = Math.max(0.35, Math.min(1.6, em.lifespan[0] || 0.55));
        const maxLife = Math.max(minLife, Math.min(2.0, em.lifespan[1] || 0.95));
        const baseR = Math.max(5, Math.min(22, (em.size[0] || 0.25) * 38));
        for (let i = 0; i < count; i++) {
          const ang = angleCenter !== null
            ? angleCenter + (Math.random() - 0.5) * angleSpread
            : Math.random() * Math.PI * 2;
          const spd = (minSpd + Math.random() * (maxSpd - minSpd)) * speedScale;
          const life = minLife + Math.random() * (maxLife - minLife);
          this._particles.push({
            x, y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            age: 0,
            maxLife: life,
            r: baseR * (0.7 + Math.random() * 0.75),
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 3.0,
            rgbS, rgbM, rgbE,
            alphaMax: Math.max(0.6, em.alpha_mid || 0.9),
            texUrl: em.texture || '',
            flipbook: em.flipbook || [1, 1],
            blend: em.blend || 'Add',
          });
        }
      };

      const drawProjDecal = (ctx, x, y, radius, alpha, rot = 0) => {
        if (!projDecals.length) return;
        const pr = projDecals[0];
        const img = pr.texture ? this._sessionImages.get(pr.texture) : null;
        if (!img || !img._ready) return;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        ctx.globalCompositeOperation = (pr.blend === 'Add' || pr.blend === 'AlphaAdd') ? 'lighter' : 'source-over';
        ctx.drawImage(img, -radius, -radius, radius * 2, radius * 2);
        ctx.restore();
      };

      // Schedule synced launch & impact SFX strictly bound to mySession
      if (withSound && spec.sfx_launch) {
        this._playSfx(mySession, spec.sfx_launch, 0.72);
      }
      if (withSound && spec.sfx_impact) {
        const impDelay = spec.visual_archetype === 'rune_detonation' ? 1050
          : (spec.visual_archetype === 'triple_blast' ? 500 : 700);
        this._schedule(mySession, impDelay, () => this._playSfx(mySession, spec.sfx_impact, 0.78));
      }

      const startTs = performance.now();
      const dur = 3.0;
      let lastT = 0;

      const once = (key, fn) => {
        if (this._triggered.has(key)) return;
        this._triggered.add(key);
        fn();
      };

      const step = (now) => {
        if (mySession !== this.sessionId) return; // Stale session guard
        const t = (now - startTs) / 1000;
        const dt = Math.min(0.05, Math.max(0, t - lastT));
        lastT = t;

        const ctx = this.ctx;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        this._drawIdleBackdrop();

        if (this._shake.mag > 0.1) {
          this._shake.x = (Math.random() - 0.5) * this._shake.mag;
          this._shake.y = (Math.random() - 0.5) * this._shake.mag;
          this._shake.mag *= Math.pow(0.04, dt);
        } else {
          this._shake.x = 0; this._shake.y = 0; this._shake.mag = 0;
        }

        ctx.save();
        ctx.translate(this._shake.x, this._shake.y);

        // Multi-phase CActor timeline readout
        let phase = '';
        if (t < 0.35) phase = `[Phase 1 · CastStart/Splat] Abil.${spec.id}.SourceCastStart`;
        else if (t < 1.05) phase = `[Phase 2 · Active PAR_×${emitters.length} / PROJ×${projDecals.length}] 실제 추출 플립북·스플랫 실행`;
        else if (t < 2.0) phase = `[Phase 3 · Impact/CC/CSound] CEffectDamage · CameraShake · ImpactFX`;
        else phase = `[Phase 4 · Decay/Destroy] Behavior 종료 · Actor Destroy`;
        this.onPhase(`Session #${mySession} · ${phase} (t=${Math.min(t, dur).toFixed(2)}s · P=${this._particles.length})`);

        let cx = caster.x, cy = caster.y;
        if (spec.visual_archetype === 'leap_slam' && t > 0.15 && t < 0.85) {
          const u = (t - 0.15) / 0.7;
          cx = caster.x + (target.x - caster.x - 45) * u;
          cy = caster.y - Math.sin(u * Math.PI) * 110;
        } else if (spec.visual_archetype === 'leap_slam' && t >= 0.85) {
          cx = target.x - 45;
        }

        const drawUnit = (ux, uy, color, lbl) => {
          ctx.beginPath(); ctx.arc(ux, uy, 22, 0, Math.PI * 2);
          ctx.fillStyle = color; ctx.fill();
          ctx.lineWidth = 2.5; ctx.strokeStyle = '#e2e8f0'; ctx.stroke();
          ctx.fillStyle = '#cbd5e1'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
          ctx.fillText(lbl, ux, uy + 38);
        };
        drawUnit(cx, cy, '#1d4ed8', (spec.hero_ko || '시전자') + ' (시전)');
        drawUnit(target.x, target.y, '#991b1b', '적 영웅 (대상)');

        ctx.globalCompositeOperation = 'lighter';
        const arch = spec.visual_archetype || 'aoe_fear_ring';

        if (arch === 'cone_wave') {
          const prog = Math.min(1, Math.max(0, (t - 0.12) / 0.7));
          const r = 36 + prog * 470;
          if (t < 1.55) {
            ctx.beginPath(); ctx.moveTo(caster.x, caster.y);
            ctx.arc(caster.x, caster.y, r, -0.36, 0.36); ctx.closePath();
            const grad = ctx.createRadialGradient(caster.x, caster.y, 16, caster.x, caster.y, r);
            grad.addColorStop(0, cBg); grad.addColorStop(0.65, c1 + '99'); grad.addColorStop(1, c2 + 'dd');
            ctx.fillStyle = grad; ctx.fill();
            if (Math.random() < 0.75) spawnFromEmitter(caster.x + r * 0.75, caster.y + (Math.random() - 0.5) * r * 0.45, 3, Math.floor(Math.random() * emitters.length), 16, 0, 0.65);
          }
          if (prog > 0.75) once('imp', () => { this._shake.mag = 10; spawnFromEmitter(target.x, target.y, 38, 1, 24); });
        } else if (arch === 'channel_beam') {
          if (t > 0.16 && t < 2.35) {
            for (let k = 0; k < 5; k++) {
              ctx.beginPath(); ctx.moveTo(caster.x, caster.y);
              for (let s = 1; s <= 20; s++) {
                const u = s / 20;
                const bx = caster.x + (target.x - caster.x) * u;
                const by = caster.y + Math.sin(u * 13 - t * 15 + k * 1.3) * (8 + k * 5) * Math.sin(u * Math.PI);
                ctx.lineTo(bx, by);
              }
              ctx.strokeStyle = k % 2 === 0 ? c1 : c2;
              ctx.lineWidth = Math.max(1.5, 6 - k); ctx.stroke();
            }
            if (Math.random() < 0.65) spawnFromEmitter(target.x, target.y, 3, Math.floor(Math.random() * emitters.length), 13);
          }
        } else if (arch === 'triple_blast') {
          for (let b = 0; b < 3; b++) {
            const bx = caster.x + 175 + b * 155;
            const bt = t - (0.25 + b * 0.38);
            if (bt > -0.28 && bt < 0.95) {
              drawProjDecal(ctx, bx, caster.y, 68, 0.75, t * 0.4);
              ctx.beginPath(); ctx.arc(bx, caster.y, 64, 0, Math.PI * 2);
              ctx.strokeStyle = c1; ctx.lineWidth = 2.5; ctx.stroke();
              if (bt > 0) {
                const rad = Math.min(68, bt * 260);
                ctx.beginPath(); ctx.arc(bx, caster.y, rad, 0, Math.PI * 2);
                ctx.fillStyle = c1 + '66'; ctx.fill();
                once('blast' + b, () => { this._shake.mag = 9; spawnFromEmitter(bx, caster.y, 28, b, 20); });
              }
            }
          }
        } else if (arch === 'triple_meteor_rain') {
          drawProjDecal(ctx, target.x, target.y, 118, t < 2.5 ? 0.82 : Math.max(0, 1 - (t - 2.5) * 2), t * 0.2);
          for (let w = 0; w < 3; w++) {
            const wt = t - (0.2 + w * 0.65);
            if (wt > -0.3 && wt < 0.9) {
              ctx.beginPath(); ctx.arc(target.x, target.y, 108, 0, Math.PI * 2);
              ctx.strokeStyle = c1 + 'bb'; ctx.lineWidth = 2; ctx.stroke();
              if (wt < 0.25 && wt >= -0.25) {
                const drop = (wt + 0.25) / 0.5;
                const sx = target.x + (w - 1) * 35;
                const sy = target.y - (1 - drop) * 240;
                ctx.beginPath(); ctx.moveTo(sx, sy - 50); ctx.lineTo(sx, sy);
                ctx.strokeStyle = c2; ctx.lineWidth = 8; ctx.stroke();
              } else if (wt >= 0.25) {
                once('wave' + w, () => { this._shake.mag = 10; spawnFromEmitter(target.x + (w - 1) * 26, target.y, 30, w, 22); });
                const ep = (wt - 0.25) / 0.65;
                ctx.beginPath(); ctx.arc(target.x, target.y, 30 + ep * 95, 0, Math.PI * 2);
                ctx.strokeStyle = c2; ctx.lineWidth = Math.max(1, (1 - ep) * 10); ctx.stroke();
              }
            }
          }
        } else if (arch === 'expanding_roots') {
          const p = Math.min(1, Math.max(0, (t - 0.15) / 1.4));
          const rad = 32 + p * 98;
          if (t < 2.45) {
            drawProjDecal(ctx, target.x, target.y, rad * 1.05, 0.85, t * 0.25);
            ctx.beginPath(); ctx.arc(target.x, target.y, rad, 0, Math.PI * 2);
            ctx.strokeStyle = c1; ctx.lineWidth = 3.2; ctx.stroke();
            if (Math.random() < 0.5) spawnFromEmitter(target.x + (Math.random() - 0.5) * rad, target.y + (Math.random() - 0.5) * rad, 2, Math.floor(Math.random() * emitters.length), 10);
          }
        } else if (arch === 'leap_slam') {
          if (t >= 0.85 && t < 2.0) {
            drawProjDecal(ctx, target.x - 45, target.y, 115, Math.max(0, 1 - (t - 0.85) / 1.15), 0);
            once('slam', () => { this._shake.mag = 14; spawnFromEmitter(target.x - 45, target.y, 44, 0, 26); });
            const ep = (t - 0.85) / 1.15;
            ctx.beginPath(); ctx.arc(target.x - 45, target.y, 24 + ep * 120, 0, Math.PI * 2);
            ctx.strokeStyle = c1; ctx.lineWidth = Math.max(1, (1 - ep) * 12); ctx.stroke();
          }
        } else if (arch === 'rune_detonation') {
          const detT = 1.05;
          const pts = [{ x: target.x, y: target.y }, { x: target.x - 130, y: target.y - 52 }, { x: target.x - 110, y: target.y + 58 }];
          for (let i = 0; i < pts.length; i++) {
            const pt = pts[i];
            drawProjDecal(ctx, pt.x, pt.y, 74, t < 2.2 ? 0.88 : 0, t * 0.35);
            if (t < detT) {
              const p = t / detT;
              ctx.beginPath(); ctx.arc(pt.x, pt.y, 68, 0, Math.PI * 2);
              ctx.strokeStyle = c1; ctx.lineWidth = 3; ctx.stroke();
              ctx.beginPath(); ctx.arc(pt.x, pt.y, 68 * p, 0, Math.PI * 2);
              ctx.fillStyle = c1 + '44'; ctx.fill();
            } else if (t < 2.2) {
              once('apoc' + i, () => { this._shake.mag = 16; spawnFromEmitter(pt.x, pt.y, 34, i, 24); });
              const ep = (t - detT) / 1.15;
              ctx.fillStyle = c2 + '88';
              ctx.fillRect(pt.x - 24 * (1 - ep), 0, 48 * (1 - ep), pt.y);
              ctx.beginPath(); ctx.arc(pt.x, pt.y, 30 + ep * 85, 0, Math.PI * 2);
              ctx.strokeStyle = c1; ctx.lineWidth = Math.max(1, (1 - ep) * 10); ctx.stroke();
            }
          }
        } else if (arch === 'orbital_strike') {
          const detT = 0.78;
          drawProjDecal(ctx, target.x, target.y, 115, t < 2.2 ? 0.85 : 0, t * 0.25);
          if (t < detT) {
            const p = t / detT;
            ctx.beginPath(); ctx.arc(target.x, target.y, 102, 0, Math.PI * 2);
            ctx.strokeStyle = c1; ctx.lineWidth = 3; ctx.stroke();
            ctx.beginPath(); ctx.arc(target.x, target.y, 102 * (1 - p), 0, Math.PI * 2);
            ctx.strokeStyle = c2; ctx.lineWidth = 2; ctx.stroke();
          } else if (t < 2.0) {
            once('orb', () => { this._shake.mag = 15; spawnFromEmitter(target.x, target.y, 48, 0, 28); });
            const ep = (t - detT) / 1.22;
            const bw = Math.max(4, (1 - ep) * 76);
            ctx.fillStyle = c2 + 'cc'; ctx.fillRect(target.x - bw * 0.5, 0, bw, target.y);
            ctx.beginPath(); ctx.arc(target.x, target.y, 32 + ep * 125, 0, Math.PI * 2);
            ctx.strokeStyle = c1; ctx.lineWidth = Math.max(1, (1 - ep) * 12); ctx.stroke();
          }
        } else if (arch === 'aoe_fear_ring' || arch === 'frost_root_splat') {
          const detT = 0.72;
          drawProjDecal(ctx, target.x, target.y, 118, t < 2.2 ? 0.86 : 0, t * 0.22);
          if (t < detT) {
            const p = t / detT;
            ctx.beginPath(); ctx.arc(target.x, target.y, 110, 0, Math.PI * 2);
            ctx.strokeStyle = c1; ctx.lineWidth = 3; ctx.stroke();
            ctx.beginPath(); ctx.arc(target.x, target.y, 110 * p, 0, Math.PI * 2);
            ctx.fillStyle = c1 + '44'; ctx.fill();
          } else if (t < 2.05) {
            once('det', () => { this._shake.mag = 13; spawnFromEmitter(target.x, target.y, 44, 0, 24); spawnFromEmitter(target.x, target.y, 24, 1, 16); });
            const ep = (t - detT) / 1.33;
            ctx.beginPath(); ctx.arc(target.x, target.y, 36 + ep * 130, 0, Math.PI * 2);
            ctx.strokeStyle = c2; ctx.lineWidth = Math.max(1, (1 - ep) * 14); ctx.stroke();
          }
        } else {
          const fly = Math.min(1, Math.max(0, (t - 0.14) / 0.58));
          if (t >= 0.14 && fly < 1) {
            const mx = caster.x + (target.x - caster.x) * fly;
            const my = caster.y - Math.sin(fly * Math.PI) * (arch === 'homing_missile' ? 54 : 0);
            ctx.beginPath(); ctx.arc(mx, my, 17, 0, Math.PI * 2); ctx.fillStyle = c1; ctx.fill();
            ctx.beginPath(); ctx.arc(mx, my, 8, 0, Math.PI * 2); ctx.fillStyle = c2; ctx.fill();
            spawnFromEmitter(mx, my, 2, 0, 12);
          } else if (fly >= 1) {
            drawProjDecal(ctx, target.x, target.y, 92, Math.max(0, 1 - (t - 0.72) / 1.4), t * 0.3);
            once('mimp', () => { this._shake.mag = 10; spawnFromEmitter(target.x, target.y, 40, 0, 22); });
          }
        }

        // Render REAL Blizzard PAR_ v24 flipbook spritesheets (with graceful colored glow fallback)
        for (let i = this._particles.length - 1; i >= 0; i--) {
          const p = this._particles[i];
          p.age += dt;
          if (p.age >= p.maxLife) { this._particles.splice(i, 1); continue; }
          p.x += p.vx * dt; p.y += p.vy * dt;
          p.vx *= 0.95; p.vy *= 0.95;
          p.rot += p.vrot * dt;
          const u = Math.min(0.999, p.age / p.maxLife);
          const alpha = u < 0.35
            ? p.alphaMax * (0.35 + (u / 0.35) * 0.65)
            : p.alphaMax * (1.0 - (u - 0.35) / 0.65);
          const rad = Math.max(3, p.r * (0.85 + Math.sin(u * Math.PI) * 0.55));

          const img = p.texUrl ? this._sessionImages.get(p.texUrl) : null;
          if (img && img._ready && img.naturalWidth > 0) {
            const cols = Math.max(1, p.flipbook[0] || 1);
            const rows = Math.max(1, p.flipbook[1] || 1);
            const frame = Math.min(cols * rows - 1, Math.floor(u * cols * rows));
            const fw = img.naturalWidth / cols;
            const fh = img.naturalHeight / rows;
            const sx = (frame % cols) * fw;
            const sy = Math.floor(frame / cols) * fh;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
            ctx.globalCompositeOperation = (p.blend === 'Add' || p.blend === 'AlphaAdd') ? 'lighter' : 'source-over';
            ctx.drawImage(img, sx, sy, fw, fh, -rad, -rad, rad * 2, rad * 2);
            ctx.restore();
          } else {
            const colCss = u < 0.5
              ? lerpRgbCss(p.rgbS, p.rgbM, u * 2.0, alpha)
              : lerpRgbCss(p.rgbM, p.rgbE, (u - 0.5) * 2.0, alpha);
            ctx.globalCompositeOperation = 'lighter';
            ctx.beginPath();
            ctx.arc(p.x, p.y, rad * 0.55, 0, Math.PI * 2);
            ctx.fillStyle = colCss;
            ctx.fill();
          }
        }

        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.restore();

        if (t < dur) {
          this._rafId = requestAnimationFrame(step);
        } else {
          this._rafId = null;
          this.onPhase(`Session #${mySession} · 재생 완료 (잔여 파티클 ${this._particles.length} · 오디오 ${this._activeAudios.size})`);
        }
      };

      this._rafId = requestAnimationFrame(step);
      return mySession;
    }

    /**
     * Automated isolation self-test: rapidly switches across 6 diverse specs (including 3D + PAR_ + PROJ)
     * and asserts ZERO state bleed across every reset() boundary (2D + Audio + Timers + Canvas2D + WebGL2 GPU).
     */
    async runIsolationSelfTest(specs) {
      const sample = specs.slice(0, 6);
      const results = [];
      for (const sp of sample) {
        this.play(sp, { withSound: false });
        await new Promise(r => setTimeout(r, 95));
        const rep = this.reset('selftest:' + sp.id);
        const st = rep.postState;
        const ok = (
          st.particles === 0 &&
          st.flashes === 0 &&
          st.activeAudios === 0 &&
          st.activeTimers === 0 &&
          st.cachedImages === 0 &&
          st.rafActive === false &&
          st.globalAlpha === 1 &&
          st.compositeOp === 'source-over' &&
          st.identityTransform === true &&
          (!st.gpuDiag || (st.gpuDiag.activeVaos === 0 && st.gpuDiag.activeBuffers === 0 && st.gpuDiag.activeTextures === 0 && st.gpuDiag.activeParticles3d === 0))
        );
        results.push({ id: sp.id, ok, cleared: rep.cleared });
      }
      const passed = results.filter(r => r.ok).length;
      return { passed, total: results.length, allPassed: passed === results.length, results };
    }
  }

  global.EffectPreviewSandbox = EffectPreviewSandbox;
})(window);
