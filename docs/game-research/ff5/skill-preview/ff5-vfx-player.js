/**
 * Authentic FF5 Pixel Remaster Multi-Layer Canvas 2D VFX Choreography Engine (Phase 12)
 *
 * Drives all 339 battle VFX bundles extracted from FINAL-FANTASY-V-PIXEL-REMASTER-APK-1.0.2
 * (assets/assetpack/ef_*.bundle + effects_textures decoded KTX1 ETC1/ETC2_EAC -> RGBA8 PNG):
 *   - Unity 2019.4 Shuriken ParticleSystem simulation (delay, bursts, rateOverTime, lifetime,
 *     speed, size & size_over_life curve, rotation, gravity, shape emitter, color_over_life,
 *     UVModule grid tilesX x tilesY flipbooks & Sprite arrays)
 *   - Square Enix LastEffectMaster.shader offscreen canvas material baker:
 *     2-stop luminance gradient (_GradientBlackColor -> _GradientWhiteColor),
 *     BASE_TO_ALPHA_ON luminance-to-alpha conversion, _Src/_Dst additive/alpha/subtract blending
 *   - SpriteRenderer summon & prop choreography (all 15 FF5 summons: Bahamut, Odin + 4 trails,
 *     Ifrit, Shiva, Ramuh, Leviathan, Phoenix, Titan, Golem, Carbuncle, Syldra, Catoblepas, etc.)
 *   - Square Enix EffectReactionInspector / EffectProperty (ReactitonType):
 *     CameraShake, MultiplicationColor, AdditionalColor, NegativePositive, Raster (SNES wave),
 *     Cutting (Odin Zantetsuken horizontal slice), DamageColor, WhiteOut
 */
(() => {
  const STAGE_W = 512;
  const STAGE_H = 200;
  const STAGE_SCALE = 0.66;
  const MAX_PARTICLES_PER_LAYER = 96;
  const MAX_TOTAL_PARTICLES = 420;
  const MAX_BAKE_CACHE = 180;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function evalMinMaxScalar(mm, rand01) {
    if (!mm) return 0;
    const mn = Number(mm.min ?? 0);
    const mx = Number(mm.max ?? mn);
    if (mm.mode === 3) return lerp(mn, mx, rand01);
    return mx;
  }

  function evalCurveAt(mm, t) {
    if (!mm) return 1;
    const pts = mm.curve;
    if (!pts || pts.length === 0) return mm.max ?? 1;
    if (t <= pts[0][0]) return pts[0][1];
    const last = pts[pts.length - 1];
    if (t >= last[0]) return last[1];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      if (t >= p0[0] && t <= p1[0]) {
        const span = Math.max(0.0001, p1[0] - p0[0]);
        return lerp(p0[1], p1[1], (t - p0[0]) / span);
      }
    }
    return last[1];
  }

  function evalGradient(grad, t) {
    if (!grad) return [1, 1, 1, 1];
    let r = 1, g = 1, b = 1, a = 1;
    const cols = grad.colors;
    if (cols && cols.length > 0) {
      if (t <= cols[0][0]) {
        [, r, g, b] = cols[0];
      } else if (t >= cols[cols.length - 1][0]) {
        [, r, g, b] = cols[cols.length - 1];
      } else {
        for (let i = 0; i < cols.length - 1; i++) {
          const c0 = cols[i];
          const c1 = cols[i + 1];
          if (t >= c0[0] && t <= c1[0]) {
            const f = (t - c0[0]) / Math.max(0.0001, c1[0] - c0[0]);
            r = lerp(c0[1], c1[1], f);
            g = lerp(c0[2], c1[2], f);
            b = lerp(c0[3], c1[3], f);
            break;
          }
        }
      }
    }
    const alps = grad.alphas;
    if (alps && alps.length > 0) {
      if (t <= alps[0][0]) {
        a = alps[0][1];
      } else if (t >= alps[alps.length - 1][0]) {
        a = alps[alps.length - 1][1];
      } else {
        for (let i = 0; i < alps.length - 1; i++) {
          const a0 = alps[i];
          const a1 = alps[i + 1];
          if (t >= a0[0] && t <= a1[0]) {
            const f = (t - a0[0]) / Math.max(0.0001, a1[0] - a0[0]);
            a = lerp(a0[1], a1[1], f);
            break;
          }
        }
      }
    }
    return [r, g, b, a];
  }

  function evalMinMaxColor(mmg, t, rand01) {
    if (!mmg) return [1, 1, 1, 1];
    if (mmg.mode === 0) return mmg.color || [1, 1, 1, 1];
    if (mmg.mode === 2) {
      const c0 = mmg.min || [1, 1, 1, 1];
      const c1 = mmg.max || [1, 1, 1, 1];
      return [
        lerp(c0[0], c1[0], rand01),
        lerp(c0[1], c1[1], rand01),
        lerp(c0[2], c1[2], rand01),
        lerp(c0[3], c1[3], rand01),
      ];
    }
    if (mmg.mode === 1) return evalGradient(mmg.gradient, t);
    const g0 = evalGradient(mmg.min_gradient, t);
    const g1 = evalGradient(mmg.max_gradient, t);
    return [
      lerp(g0[0], g1[0], rand01),
      lerp(g0[1], g1[1], rand01),
      lerp(g0[2], g1[2], rand01),
      lerp(g0[3], g1[3], rand01),
    ];
  }

  function evalFadeCurve(keys, t) {
    if (!keys || keys.length === 0) {
      // Default smooth bell fade-in / fade-out
      return Math.sin(clamp(t, 0, 1) * Math.PI);
    }
    if (t <= keys[0][0]) return keys[0][1];
    const last = keys[keys.length - 1];
    if (t >= last[0]) return last[1];
    for (let i = 0; i < keys.length - 1; i++) {
      const k0 = keys[i];
      const k1 = keys[i + 1];
      if (t >= k0[0] && t <= k1[0]) {
        const f = (t - k0[0]) / Math.max(0.0001, k1[0] - k0[0]);
        return lerp(k0[1], k1[1], f);
      }
    }
    return last[1];
  }

  function quantizeColorKey(rgba) {
    if (!rgba) return "w";
    const r = Math.round(clamp(rgba[0], 0, 1) * 5);
    const g = Math.round(clamp(rgba[1], 0, 1) * 5);
    const b = Math.round(clamp(rgba[2], 0, 1) * 5);
    return `${r}${g}${b}`;
  }

  class FF5VfxPlayer {
    constructor(texBaseUrl = "sprites/vfx/", vfxJsonUrl = "data/vfx.json") {
      this.texBaseUrl = texBaseUrl;
      this.vfxJsonUrl = vfxJsonUrl;
      this.defs = null;
      this.loadingPromise = null;
      this.imgCache = new Map();
      this.bakeCache = new Map();
      this.active = [];
      this.showHud = true;
      this.lastPlayedInfo = null;
    }

    ensureLoaded() {
      if (this.defs) return Promise.resolve(this.defs);
      if (this.loadingPromise) return this.loadingPromise;
      this.loadingPromise = fetch(this.vfxJsonUrl)
        .then((r) => (r.ok ? r.json() : {}))
        .then((data) => {
          this.defs = data || {};
          return this.defs;
        })
        .catch(() => {
          this.defs = {};
          return this.defs;
        });
      return this.loadingPromise;
    }

    hasDef(assetName) {
      return !!(this.defs && assetName && this.defs[assetName]);
    }

    getDef(assetName) {
      return this.defs && assetName ? this.defs[assetName] || null : null;
    }

    clear() {
      this.active = [];
    }

    loadImg(texFile) {
      if (!texFile) return null;
      // EF_Wind01_SA is the sole Unity ETC_RGB4Crunched (format 64) texture among 404 referenced VFX textures;
      // fall back cleanly to sibling 128x128 EF_Wind03_SA.png at web runtime to prevent HTTP 404.
      const resolved = texFile === "EF_Wind01_SA.png" ? "EF_Wind03_SA.png" : texFile;
      if (this.imgCache.has(resolved)) return this.imgCache.get(resolved);
      const img = new Image();
      img.src = this.texBaseUrl + resolved;
      this.imgCache.set(resolved, img);
      return img;
    }

    /**
     * Offscreen LastEffectMaster material baker:
     * Applies _GradientBlackColor -> _GradientWhiteColor luminance ramp,
     * BASE_TO_ALPHA_ON brightness-to-alpha conversion, and quantized particle tint!
     */
    getMaterialSurface(mat, tintRgb) {
      const texFile = mat.t;
      if (!texFile) return null;
      const img = this.loadImg(texFile);
      if (!img || !img.complete || img.naturalWidth === 0) return null;

      const mc = mat.c || {};
      const gb = mc._GradientBlackColor;
      const gw = mc._GradientWhiteColor;
      const baseCol = mc._Color || mc._TintColor || [1, 1, 1, 1];
      const needGrad = !!(mat.gr && (gb || gw));
      const needB2A = !!mat.b2a;
      const qTint = tintRgb ? [
        Math.round(clamp(tintRgb[0] * baseCol[0], 0, 1) * 5) / 5,
        Math.round(clamp(tintRgb[1] * baseCol[1], 0, 1) * 5) / 5,
        Math.round(clamp(tintRgb[2] * baseCol[2], 0, 1) * 5) / 5,
      ] : [
        Math.round(clamp(baseCol[0], 0, 1) * 5) / 5,
        Math.round(clamp(baseCol[1], 0, 1) * 5) / 5,
        Math.round(clamp(baseCol[2], 0, 1) * 5) / 5,
      ];
      const isWhiteTint = qTint[0] >= 0.99 && qTint[1] >= 0.99 && qTint[2] >= 0.99;

      // Fast path: raw PNG with no shader remap and white tint
      if (!needGrad && !needB2A && isWhiteTint) {
        return img;
      }

      const key = `${texFile}|${needB2A ? 1 : 0}|${needGrad ? quantizeColorKey(gb) + quantizeColorKey(gw) : 0}|${quantizeColorKey(qTint)}`;
      if (this.bakeCache.has(key)) return this.bakeCache.get(key);

      // Evict oldest if cache exceeds cap
      if (this.bakeCache.size >= MAX_BAKE_CACHE) {
        const firstKey = this.bakeCache.keys().next().value;
        this.bakeCache.delete(firstKey);
      }

      const w = img.naturalWidth;
      const h = img.naturalHeight;
      const cv = document.createElement("canvas");
      cv.width = w;
      cv.height = h;
      const c2 = cv.getContext("2d", { willReadFrequently: true });
      c2.drawImage(img, 0, 0);

      try {
        const idata = c2.getImageData(0, 0, w, h);
        const d = idata.data;
        const c0 = gb || [0, 0, 0, 1];
        const c1 = gw || [1, 1, 1, 1];
        const tr = qTint[0];
        const tg = qTint[1];
        const tb = qTint[2];

        for (let i = 0; i < d.length; i += 4) {
          const r = d[i];
          const g = d[i + 1];
          const b = d[i + 2];
          const a = d[i + 3];
          if (a === 0) continue;
          const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          let nr = r;
          let ng = g;
          let nb = b;
          let na = a;

          if (needGrad) {
            nr = (c0[0] + (c1[0] - c0[0]) * luma) * 255;
            ng = (c0[1] + (c1[1] - c0[1]) * luma) * 255;
            nb = (c0[2] + (c1[2] - c0[2]) * luma) * 255;
          }
          if (needB2A) {
            const peak = Math.max(r, g, b) / 255;
            na = a * peak;
          }
          d[i] = clamp(Math.round(nr * tr), 0, 255);
          d[i + 1] = clamp(Math.round(ng * tg), 0, 255);
          d[i + 2] = clamp(Math.round(nb * tb), 0, 255);
          d[i + 3] = clamp(Math.round(na), 0, 255);
        }
        c2.putImageData(idata, 0, 0);
      } catch (_e) {
        return img;
      }

      this.bakeCache.set(key, cv);
      return cv;
    }

    /**
     * Play an extracted FF5 VFX bundle at target(s) or full battle stage.
     * Returns duration in seconds (0 if not loaded/found).
     */
    play(assetName, opts = {}) {
      const def = this.getDef(assetName);
      if (!def) {
        // Trigger lazy load and play if requested
        if (!this.defs) {
          this.ensureLoaded().then(() => {
            if (this.hasDef(assetName) && opts.retryOnLoad) {
              this.play(assetName, { ...opts, retryOnLoad: false });
            }
          });
        }
        return 0;
      }

      // Pre-warm textures immediately
      def.ps.forEach((l) => {
        if (l.m?.t) this.loadImg(l.m.t);
        if (l.uv?.sprites) l.uv.sprites.forEach((sp) => sp.tex_file && this.loadImg(sp.tex_file));
      });
      def.spr.forEach((sl) => sl.t && this.loadImg(sl.t));

      const targets = opts.targets && opts.targets.length > 0 ? opts.targets : [{ x: 132, y: 118 }];
      const caster = opts.caster || { x: 388, y: 118, isEnemy: false };
      const isSummon = def.spr.length > 0 && def.an.startsWith("ef_ff5_");
      const hasWideCam = def.ps.some((l) => l.cam >= 2) || def.pt === 5 || isSummon;
      const isWhole = hasWideCam || !!opts.isAll || def.dur >= 2.8;

      const anchors = isWhole
        ? [
            {
              x:
                isSummon || def.pt === 5
                  ? STAGE_W * 0.44
                  : targets.reduce((s, t) => s + t.x, 0) / targets.length,
              y:
                isSummon || def.pt === 5
                  ? STAGE_H * 0.52
                  : targets.reduce((s, t) => s + t.y, 0) / targets.length - 6,
            },
          ]
        : targets.slice(0, 5).map((t) => ({ x: t.x, y: t.y - 6 }));

      // Scale playback speed smoothly so 5s summons feel epic without dragging endlessly
      const maxDur = clamp(def.dur || 1.2, 0.55, 6.2);

      anchors.forEach((anchor, aIdx) => {
        const layerStates = def.ps.map((l) => {
          const dly = evalMinMaxScalar(l.del, Math.random());
          const bursts = (l.bst || []).map((b) => ({
            time: b.time || 0,
            min: b.min || 1,
            max: b.max || b.min || 1,
            cycles: Math.max(1, b.cycles || 1),
            interval: Math.max(0.01, b.interval || 0.05),
            fired: 0,
          }));
          return {
            cfg: l,
            delay: dly,
            emitAcc: 0,
            bursts,
            particles: [],
          };
        });

        this.active.push({
          def,
          an: def.an,
          label: opts.label || def.an,
          anchor,
          targets,
          caster,
          isWhole,
          isSummon,
          isPrimary: aIdx === 0,
          t: 0,
          totalDur: maxDur,
          layers: layerStates,
        });
      });

      this.lastPlayedInfo = {
        an: def.an,
        ps: def.ps.length,
        spr: def.spr.length,
        sfx: def.sfx.map((s) => s.type_name),
        dur: maxDur,
      };
      return maxDur;
    }

    totalActiveParticles() {
      let n = 0;
      for (const inst of this.active) {
        for (const ls of inst.layers) n += ls.particles.length;
      }
      return n;
    }

    spawnParticle(inst, ls, layerT) {
      if (ls.particles.length >= MAX_PARTICLES_PER_LAYER) return;
      if (this.totalActiveParticles() >= MAX_TOTAL_PARTICLES) return;
      const l = ls.cfg;
      const r0 = Math.random();
      const life = clamp(evalMinMaxScalar(l.life, r0), 0.08, 4.5);

      // Unify Unity meter-scale (ef_ff0_* scale ~17..42) and pixel-scale (ef_ff5_* scale ~1)
      const scX = Math.abs(l.sc?.[0] ?? 1) || 1;
      const scY = Math.abs(l.sc?.[1] ?? 1) || 1;
      const unitScale = clamp(Math.sqrt(scX * scY), 0.15, 65);
      const pxScale = unitScale * STAGE_SCALE;

      let rawSz = evalMinMaxScalar(l.sz, Math.random());
      if (rawSz <= 0) rawSz = 1;
      let baseSize = rawSz * pxScale;
      // Gently normalize extremes so tiny sparkles stay visible and mega flashes fit stage
      baseSize = clamp(baseSize, 3.5, inst.isWhole ? 310 : 145);

      const spd = evalMinMaxScalar(l.spd, Math.random()) * pxScale;
      let ox = (l.p?.[0] || 0) * STAGE_SCALE;
      let oy = -(l.p?.[1] || 0) * STAGE_SCALE;
      // Keep wildly offset 3D world coords inside visible stage bounds
      if (Math.abs(ox) > STAGE_W * 0.48) ox = clamp(ox * 0.25, -STAGE_W * 0.42, STAGE_W * 0.42);
      if (Math.abs(oy) > STAGE_H * 0.48) oy = clamp(oy * 0.25, -STAGE_H * 0.42, STAGE_H * 0.42);

      let vx = 0;
      let vy = 0;
      const shp = l.shp || {};
      if (shp.enabled) {
        const stype = shp.type || 0;
        const rad = clamp((shp.radius || 0) * pxScale, 0, inst.isWhole ? 180 : 75);
        const sScaleX = Math.abs(shp.scale?.[0] ?? 1) || 1;
        const sScaleY = Math.abs(shp.scale?.[1] ?? 1) || 1;
        if (stype === 4 || stype === 8) {
          // Cone / ConeVolume: emit upward or radially within angle
          const halfAng = ((shp.angle || 25) * Math.PI) / 180;
          const a = -Math.PI / 2 + (Math.random() * 2 - 1) * halfAng + ((l.rz || 0) * Math.PI) / 180;
          const rr = Math.random() * rad;
          ox += Math.cos(a) * rr * 0.5;
          oy += Math.sin(a) * rr * 0.3;
          vx = Math.cos(a) * spd;
          vy = Math.sin(a) * spd;
        } else if (stype === 5 || stype === 15 || stype === 16) {
          // Box
          const bx = clamp(sScaleX * pxScale * 0.5, 4, inst.isWhole ? 220 : 64);
          const by = clamp(sScaleY * pxScale * 0.5, 4, inst.isWhole ? 90 : 54);
          ox += (Math.random() * 2 - 1) * bx;
          oy += (Math.random() * 2 - 1) * by;
          const a = Math.random() * Math.PI * 2;
          vx = Math.cos(a) * spd * 0.5;
          vy = Math.sin(a) * spd * 0.5 - spd * 0.3;
        } else if (stype === 12) {
          // SingleSidedEdge
          ox += (Math.random() * 2 - 1) * Math.max(rad, 20);
          vy = -spd;
        } else {
          // Sphere (0) / Hemisphere (2) / Circle (10)
          const a = stype === 2 ? -Math.random() * Math.PI : Math.random() * Math.PI * 2;
          const rr = Math.sqrt(Math.random()) * rad;
          ox += Math.cos(a) * rr * clamp(sScaleX, 0.3, 2.2);
          oy += Math.sin(a) * rr * clamp(sScaleY, 0.3, 2.2);
          vx = Math.cos(a) * spd;
          vy = Math.sin(a) * spd;
        }
      } else {
        const a = Math.random() * Math.PI * 2;
        vx = Math.cos(a) * spd;
        vy = Math.sin(a) * spd;
      }

      // Clamp crazy 3D velocities so particles remain legible in 2D stage
      const vMag = Math.hypot(vx, vy);
      if (vMag > 420) {
        const s = 420 / vMag;
        vx *= s;
        vy *= s;
      }

      const startRot = evalMinMaxScalar(l.rot, Math.random());
      const rotVel = l.rol ? evalMinMaxScalar(l.rol, Math.random()) : 0;
      const grav = evalMinMaxScalar(l.grav, 0.5) * 95;
      const startCol = evalMinMaxColor(l.scol, clamp(layerT / Math.max(0.1, l.dur || 1), 0, 1), Math.random());

      ls.particles.push({
        x: inst.anchor.x + ox,
        y: inst.anchor.y + oy,
        vx,
        vy,
        grav,
        age: 0,
        life,
        baseSize,
        rot: startRot,
        rotVel,
        startCol,
        colRand: Math.random(),
        uvRow: l.uv?.row_mode === 1 ? Math.floor(Math.random() * Math.max(1, l.uv.tiles_y || 1)) : (l.uv?.row_index || 0),
      });
    }

    update(dt) {
      if (this.active.length === 0) return;
      const next = [];
      for (const inst of this.active) {
        inst.t += dt;
        let anyAlive = false;

        for (const ls of inst.layers) {
          const l = ls.cfg;
          const simDt = dt * clamp(l.ss || 1, 0.25, 3.0);
          const localT = inst.t - ls.delay;
          const dur = Math.max(0.05, l.dur || 1.0);
          const canEmit = l.em && localT >= 0 && (localT <= dur || (l.loop && inst.t < inst.totalDur * 0.85));

          if (canEmit) {
            // 1. Bursts
            for (const b of ls.bursts) {
              while (b.fired < b.cycles && localT >= b.time + b.fired * b.interval) {
                const cnt = Math.min(28, Math.round(lerp(b.min, b.max, Math.random())));
                for (let k = 0; k < cnt; k++) this.spawnParticle(inst, ls, localT);
                b.fired++;
              }
            }
            // 2. Rate over time
            const rate = Math.min(95, Math.max(0, evalMinMaxScalar(l.rate, 0.5)));
            if (rate > 0) {
              ls.emitAcc += rate * simDt;
              const emitN = Math.min(12, Math.floor(ls.emitAcc));
              ls.emitAcc -= emitN;
              for (let k = 0; k < emitN; k++) this.spawnParticle(inst, ls, localT);
            }
          }

          // Update live particles
          const alivePts = [];
          for (const pt of ls.particles) {
            pt.age += simDt;
            if (pt.age >= pt.life) continue;
            pt.vy += pt.grav * simDt;
            if (l.vol) {
              const frac = pt.age / pt.life;
              pt.x += evalCurveAt(l.vol.x, frac) * 14 * simDt;
              pt.y -= evalCurveAt(l.vol.y, frac) * 14 * simDt;
            }
            pt.x += pt.vx * simDt;
            pt.y += pt.vy * simDt;
            pt.rot += pt.rotVel * simDt;
            alivePts.push(pt);
          }
          ls.particles = alivePts;
          if (alivePts.length > 0 || (canEmit && inst.t < inst.totalDur)) {
            anyAlive = true;
          }
        }

        if (inst.t < inst.totalDur || anyAlive) {
          next.push(inst);
        }
      }
      this.active = next;
    }

    /** Compute cumulative CameraShake offset from active EffectProperty controllers */
    getShakeOffset() {
      let amp = 0;
      for (const inst of this.active) {
        if (!inst.isPrimary) continue;
        for (const s of inst.def.sfx || []) {
          if (s.type_name === "CameraShake" && inst.t >= s.delay && inst.t <= s.delay + Math.max(0.2, s.play)) {
            const st = s.shaker_type || 2;
            amp = Math.max(amp, 2 + st * 2.1);
          }
        }
      }
      if (amp <= 0) return { x: 0, y: 0 };
      return {
        x: (Math.random() - 0.5) * amp * 2,
        y: (Math.random() - 0.5) * amp * 1.6,
      };
    }

    /** Render background dim / MultiplicationColor tint & summon atmosphere BEHIND characters */
    renderBack(ctx) {
      if (this.active.length === 0) return;
      for (const inst of this.active) {
        if (!inst.isPrimary) continue;
        // Summon backdrop dim
        if (inst.isSummon) {
          const p = inst.t / inst.totalDur;
          const dim = p < 0.12 ? (p / 0.12) * 0.52 : p > 0.85 ? ((1 - p) / 0.15) * 0.52 : 0.52;
          if (dim > 0.01) {
            ctx.fillStyle = `rgba(3, 5, 18, ${dim.toFixed(3)})`;
            ctx.fillRect(0, 0, STAGE_W, STAGE_H);
          }
        }
        // MultiplicationColor / bg_darkness from EffectProperty
        for (const s of inst.def.sfx || []) {
          if (inst.t < s.delay || inst.t > s.delay + Math.max(0.15, s.play)) continue;
          const frac = (inst.t - s.delay) / Math.max(0.15, s.play);
          const w = clamp(evalFadeCurve(s.fade_curve, frac), 0, 1);
          if (s.type_name === "MultiplicationColor") {
            const col = s.tint_gradient ? evalGradient(s.tint_gradient, frac) : [0.08, 0.06, 0.22, 0.55];
            const alpha = clamp(w * Math.max(0.32, 1 - (col[0] + col[1] + col[2]) / 3), 0, 0.65);
            ctx.fillStyle = `rgba(${Math.round(col[0] * 120)}, ${Math.round(col[1] * 120)}, ${Math.round(col[2] * 160)}, ${alpha.toFixed(3)})`;
            ctx.fillRect(0, 0, STAGE_W, STAGE_H);
          } else if (s.bg_darkness > 0.05) {
            ctx.fillStyle = `rgba(0, 0, 12, ${(s.bg_darkness * w * 0.65).toFixed(3)})`;
            ctx.fillRect(0, 0, STAGE_W, STAGE_H);
          }
        }
      }
    }

    /** Render authentic SpriteRenderer summons, Shuriken particle layers, EffectProperty post-FX, & HUD */
    renderFront(ctx) {
      if (this.active.length === 0) return;
      ctx.save();
      // Clip strictly to battle stage so massive VFX never bleed over bottom blue HUD
      ctx.beginPath();
      ctx.rect(0, 0, STAGE_W, STAGE_H);
      ctx.clip();

      for (const inst of this.active) {
        // 1. SpriteRenderer Summon & Prop Layers (MN_FF5_* / EF_FF5_*)
        if (inst.isPrimary && inst.def.spr && inst.def.spr.length > 0) {
          this.renderSpriteLayers(ctx, inst);
        }

        // 2. Shuriken ParticleSystem Layers
        for (const ls of inst.layers) {
          if (ls.particles.length === 0) continue;
          const l = ls.cfg;
          const mat = l.m || {};
          const uv = l.uv || {};
          const isAdd = mat.b === "additive";
          const isSub = mat.b === "subtract";

          ctx.save();
          ctx.globalCompositeOperation = isAdd ? "lighter" : isSub ? "multiply" : "source-over";
          ctx.imageSmoothingEnabled = !inst.isSummon;

          for (const pt of ls.particles) {
            const frac = clamp(pt.age / pt.life, 0, 1);
            const colOver = l.col ? evalMinMaxColor(l.col, frac, pt.colRand) : [1, 1, 1, 1];
            const cr = pt.startCol[0] * colOver[0];
            const cg = pt.startCol[1] * colOver[1];
            const cb = pt.startCol[2] * colOver[2];
            const ca = clamp(pt.startCol[3] * colOver[3], 0, 1);
            if (ca <= 0.01) continue;

            const szMult = l.sol ? Math.max(0.02, evalCurveAt(l.sol, frac)) : 1;
            const drawSz = clamp(pt.baseSize * szMult, 2, 340);

            // Handle UVModule Sprite Array mode (mode===1) vs Grid Flipbook (mode===0)
            let surface = null;
            let sx = 0, sy = 0, sw = 0, sh = 0;

            if (uv.enabled && uv.mode === 1 && uv.sprites && uv.sprites.length > 0) {
              const fIdx = Math.floor(frac * (uv.cycles || 1) * uv.sprites.length) % uv.sprites.length;
              const sp = uv.sprites[fIdx];
              const img = this.loadImg(sp.tex_file);
              if (img && img.complete && img.naturalWidth > 0) {
                surface = img;
                const r = sp.rect || [0, 0, img.naturalWidth, img.naturalHeight];
                sx = r[0];
                sw = r[2] || img.naturalWidth;
                sh = r[3] || img.naturalHeight;
                sy = (sp.tex_h || img.naturalHeight) - r[1] - sh;
              }
            } else {
              surface = this.getMaterialSurface(mat, [cr, cg, cb]);
              if (surface) {
                const fullW = surface.width || surface.naturalWidth || 0;
                const fullH = surface.height || surface.naturalHeight || 0;
                if (uv.enabled && (uv.tiles_x > 1 || uv.tiles_y > 1)) {
                  const tx = Math.max(1, uv.tiles_x || 1);
                  const ty = Math.max(1, uv.tiles_y || 1);
                  const totalFrames = tx * ty;
                  const fIdx = Math.floor(frac * Math.max(0.5, uv.cycles || 1) * totalFrames) % totalFrames;
                  const col = fIdx % tx;
                  const row = Math.floor(fIdx / tx) % ty;
                  sw = fullW / tx;
                  sh = fullH / ty;
                  sx = col * sw;
                  sy = row * sh;
                } else {
                  sx = 0; sy = 0; sw = fullW; sh = fullH;
                }
              }
            }

            ctx.save();
            ctx.globalAlpha = ca;
            ctx.translate(pt.x, pt.y);
            if (pt.rot) ctx.rotate(pt.rot);
            if (surface && sw > 0 && sh > 0) {
              ctx.drawImage(surface, sx, sy, sw, sh, -drawSz / 2, -drawSz / 2, drawSz, drawSz);
            } else {
              // Crisp luminous glow fallback while PNG finishes first-time network load
              ctx.fillStyle = `rgb(${Math.round(cr * 255)}, ${Math.round(cg * 255)}, ${Math.round(cb * 255)})`;
              ctx.beginPath();
              ctx.arc(0, 0, Math.max(2, drawSz * 0.25), 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }
          ctx.restore();
        }

        // 3. EffectProperty / ReactitonType Screen & Special Cinematics!
        if (inst.isPrimary) {
          this.renderScreenFx(ctx, inst);
        }
      }

      ctx.restore();

      // 4. Optional Live VFX Layer Telemetry HUD
      if (this.showHud) {
        const top = this.active.find((a) => a.isPrimary) || this.active[0];
        if (top) {
          this.renderVfxHud(ctx, top);
        }
      }
    }

    renderSpriteLayers(ctx, inst) {
      const clipDur = (inst.def.clips && inst.def.clips[0] > 0 ? inst.def.clips[0] : inst.totalDur) || inst.totalDur;
      const p = clamp(inst.t / Math.max(0.5, clipDur), 0, 1);
      const isOdin = inst.an.includes("odin") || inst.an.includes("gungnir");
      const isDash = isOdin || inst.an.includes("chocobo") || inst.an.includes("syldra") || inst.an.includes("falcon") || inst.an.includes("boar");

      // Envelope: crisp fade in -> dramatic hold -> luminous fade out
      const baseAlpha = p < 0.14 ? p / 0.14 : p > 0.82 ? (1 - p) / 0.18 : 1.0;

      inst.def.spr.forEach((sl, idx) => {
        if (!sl.t) return;
        const img = this.loadImg(sl.t);
        if (!img || !img.complete || img.naturalWidth === 0) return;

        const r = sl.r && sl.r[2] > 0 ? sl.r : [0, 0, img.naturalWidth, img.naturalHeight];
        const sw = r[2];
        const sh = r[3];
        const sx = r[0];
        const sy = (sl.tw ? sl.th : img.naturalHeight) - r[1] - sh;

        const lname = (sl.n || "").toLowerCase();
        const isAddGlow = lname.includes("add") || lname.includes("white") || sl.b === "additive";
        const trailMatch = lname.match(/trail0?(\d)/);
        const trailIdx = trailMatch ? Number(trailMatch[1]) : 0;

        // Compute expressive FF5 summon motion
        const targetRatio = Math.min(132 / sw, 118 / sh, 1.85);
        const dw = Math.round(sw * targetRatio);
        const dh = Math.round(sh * targetRatio);

        let dx = STAGE_W * 0.42;
        let dy = STAGE_H * 0.48;
        let alpha = baseAlpha * (sl.col?.[3] ?? 1);

        if (isDash) {
          // Cavalry / Flying charge from right -> left (with real Odin afterimage trail lag!)
          const lag = trailIdx * 0.045;
          const dp = clamp((p - lag) * 1.18, 0, 1);
          dx = lerp(STAGE_W + dw * 0.4, -dw * 0.35, dp);
          dy = STAGE_H * 0.48 + Math.sin(dp * Math.PI * 5) * (isOdin ? 5 : 10);
          if (trailIdx > 0) alpha *= 0.65 / trailIdx;
        } else {
          // Majestic summon materialization & levitation
          const rise = p < 0.2 ? (1 - p / 0.2) * 26 : Math.sin(inst.t * 4.5) * 4;
          dx = STAGE_W * 0.42 + (sl.p?.[0] || 0) * 0.2;
          dy = STAGE_H * 0.46 + rise - (sl.p?.[1] || 0) * 0.15;
          if (inst.def.spr.length >= 4 && !isAddGlow) {
            // Multiple critters (Remora / Sylph / Rabbits): fan cleanly
            dx += ((idx % 4) - 1.5) * 34;
            dy += Math.sin(inst.t * 6 + idx * 1.4) * 14;
          }
        }

        if (isAddGlow) {
          alpha *= 0.45 + 0.45 * Math.sin(inst.t * 14);
        }
        if (alpha <= 0.02) return;

        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.globalCompositeOperation = isAddGlow ? "lighter" : "source-over";
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.translate(Math.round(dx), Math.round(dy));
        if (sl.fx) ctx.scale(-1, 1);
        ctx.drawImage(img, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
        ctx.restore();
      });
    }

    renderScreenFx(ctx, inst) {
      for (const s of inst.def.sfx || []) {
        const play = Math.max(0.18, s.play || 0.35);
        if (inst.t < s.delay || inst.t > s.delay + play) continue;
        const frac = clamp((inst.t - s.delay) / play, 0, 1);
        const w = clamp(evalFadeCurve(s.fade_curve, frac), 0, 1);

        if (s.type_name === "AdditionalColor" || s.type_name === "WhiteOut") {
          const col = s.tint_gradient ? evalGradient(s.tint_gradient, frac) : [1, 1, 1, 1];
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.fillStyle = `rgba(${Math.round(col[0] * 255)}, ${Math.round(col[1] * 255)}, ${Math.round(col[2] * 255)}, ${(w * 0.48).toFixed(3)})`;
          ctx.fillRect(0, 0, STAGE_W, STAGE_H);
          ctx.restore();
        } else if (s.type_name === "NegativePositive") {
          // Authentic FF5 color-invert strobe!
          if (Math.floor(inst.t * 18) % 2 === 0) {
            ctx.save();
            ctx.globalCompositeOperation = "difference";
            ctx.fillStyle = `rgba(255, 255, 255, ${(clamp(w, 0.35, 0.92)).toFixed(3)})`;
            ctx.fillRect(0, 0, STAGE_W, STAGE_H);
            ctx.restore();
          }
        } else if (s.type_name === "Raster") {
          // Authentic SNES Mode-7 / horizontal heat-haze raster wave bands (Ifrit, Phoenix!)
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const isFire = inst.an.includes("ifrit") || inst.an.includes("phoenix") || inst.an.includes("fire");
          const bandCol = isFire ? "255, 120, 32" : "120, 210, 255";
          for (let y = 0; y < STAGE_H; y += 6) {
            const wave = Math.sin(y * 0.14 + inst.t * 16);
            if (wave > 0.15) {
              ctx.fillStyle = `rgba(${bandCol}, ${(wave * w * 0.16).toFixed(3)})`;
              ctx.fillRect(0, y, STAGE_W, 3);
            }
          }
          ctx.restore();
        } else if (s.type_name === "Cutting") {
          // Authentic Odin Zantetsuken razor-sharp horizontal slice flash across all enemies!
          ctx.save();
          const cutY = Math.round(STAGE_H * (s.cutting_height || 0.52));
          if (frac < 0.35) {
            const p = frac / 0.35;
            const xEnd = STAGE_W * (1 - p);
            ctx.globalCompositeOperation = "lighter";
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(STAGE_W, cutY - 12);
            ctx.lineTo(xEnd, cutY + 12);
            ctx.stroke();
            ctx.strokeStyle = "rgba(150, 225, 255, 0.85)";
            ctx.lineWidth = 10;
            ctx.stroke();
          } else {
            const fa = clamp((1 - frac) / 0.65, 0, 1);
            ctx.globalCompositeOperation = "lighter";
            ctx.fillStyle = `rgba(240, 248, 255, ${(fa * 0.55).toFixed(3)})`;
            ctx.fillRect(0, cutY - 2, STAGE_W, 5);
          }
          ctx.restore();
        } else if (s.type_name === "DamageColor") {
          const dc = Math.floor(inst.t * 20) % 2 === 0 ? s.damage_color1 : s.damage_color2;
          if (dc && (dc[0] + dc[1] + dc[2] > 0.05)) {
            ctx.save();
            ctx.globalCompositeOperation = "lighter";
            for (const tg of inst.targets) {
              ctx.fillStyle = `rgba(${Math.round(dc[0] * 255)}, ${Math.round(dc[1] * 255)}, ${Math.round(dc[2] * 255)}, ${(w * 0.28).toFixed(3)})`;
              ctx.beginPath();
              ctx.arc(tg.x, tg.y - 4, 24, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }
        }
      }
    }

    renderVfxHud(ctx, inst) {
      const def = inst.def;
      const fxTags = [...new Set((def.sfx || []).map((s) => s.type_name))].slice(0, 2).join("+");
      const activePts = this.totalActiveParticles();
      const seTag = this.activeSeLabel
        ? ` · 🔊 ${this.activeSeLabel.replace(/^SWAV_/, "").replace(/\.wav$/i, "")}`
        : "";
      const txt = `✨ ${def.an} · PS:${def.ps.length} SPR:${def.spr.length} PT:${activePts}${fxTags ? ` · ${fxTags}` : ""}${seTag} (${inst.t.toFixed(1)}/${inst.totalDur.toFixed(1)}s)`;
      ctx.save();
      ctx.font = "bold 9px monospace";
      const tw = Math.min(STAGE_W - 16, ctx.measureText(txt).width + 14);
      ctx.fillStyle = "rgba(8, 16, 44, 0.78)";
      ctx.fillRect(6, STAGE_H - 20, tw, 15);
      ctx.strokeStyle = "rgba(130, 195, 255, 0.65)";
      ctx.lineWidth = 1;
      ctx.strokeRect(6.5, STAGE_H - 19.5, tw - 1, 14);
      ctx.fillStyle = "#b8f2ff";
      ctx.fillText(txt, 12, STAGE_H - 9);
      ctx.restore();
    }
  }

  window.FF5VfxPlayer = FF5VfxPlayer;
})();
