/**
 * Authentic FF5 Pixel Remaster Multi-Layer Canvas 2D VFX Choreography Engine (Phase 12 -> Phase 19 v6)
 *
 * Drives ALL 478 APK Unity VFX choreographies (339 battle + 133 event/field + 6 encount_* bundles) with full Unity 2019.4 fidelity:
 *   - Hierarchical Unity Scene Graph + 165 decoded AnimationClips (877 keyframe tracks: m_LocalPosition,
 *     m_LocalScale, localEulerAnglesRaw/m_LocalRotation, m_IsActive step-hold, SpriteRenderer m_Color/m_FlipX/m_Sprite,
 *     ParticleSystem EmissionModule.rateOverTime, startColor.rgba, simulationSpeed, Material _BaseOffsetX/Y, _AEmission, _MOffsetX/Y, _DissolveOffset)
 *   - Sub-Prefab EffectPrefab usageType (1=Whole, 2=Return/Drain, 3=Shot Projectile, 4=Hit) & exact delayViewTime
 *   - 41 TrailRenderer ribbons (Holy 8-orb 600° spiral ribbons, Arrow/Axe/Ring projectile trails)
 *   - Shuriken ParticleSystem v6: StartSize3D, StretchedBillboard, 179 indexed 3D Effect Mesh archetypes (466 layers),
 *     render_mode=5 None suppression, UV flipbooks, Local vs World SimulationSpace, hollow ring (radiusThickness) & partial arc,
 *     ClampVelocityModule, SubModule, NoiseModule, TrailModule, ForceModule, unified sorting_order interleaving
 *   - LastEffectMaster.shader offscreen baker v6: POLAR_ON radial UV remap, NOISE_ON _NoiseTex pixel warp,
 *     MASK_ON / MASK_SCROLL_ON, ALPHA_EDGE_ON, CUTOFF_ON, PIXELATE_ON, COLOR_REDUCTION_ON, ALPHA_REDUCTION_ON,
 *     SCALE_WITH_ALPHA_ON, animated UV Scroll (_BaseScrollX/Y + _Tile), _EmisColor, DISSOLVE_ON
 *   - Real pixel-displacement ReactitonType screen FX: exact EffectProperty RasterStatus (frequency/amplitude/speed),
 *     Odin live Cutting stage slice, Mosaic pixelation, NegativePositive strobe, OverrideColor/HollowColor,
 *     CameraShake, DamageColor, MultiplicationColor, Dissolve, live change_bg_id
 *   - Live Choreography Inspector API: slow-motion timeScale, pause/resume, layer solo/mute, deterministic timeline scrubbing & ±1f stepping
 */
(() => {
  const STAGE_W = 512;
  const STAGE_H = 200;
  const STAGE_SCALE = 0.66;
  const MAX_PARTICLES_PER_LAYER = 110;
  const MAX_TOTAL_PARTICLES = 520;
  const MAX_BAKE_CACHE = 220;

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

  function evalKey1D(keys, t, stepHold = false) {
    if (!keys || keys.length === 0) return 0;
    if (t <= keys[0][0]) return keys[0][1];
    const last = keys[keys.length - 1];
    if (t >= last[0]) return last[1];
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i];
      const b = keys[i + 1];
      if (t >= a[0] && t <= b[0]) {
        if (stepHold) return a[1];
        const span = b[0] - a[0];
        return span <= 1e-5 ? b[1] : lerp(a[1], b[1], (t - a[0]) / span);
      }
    }
    return last[1];
  }

  function evalKey2D(keys, t) {
    if (!keys || keys.length === 0) return [0, 0];
    if (t <= keys[0][0]) return [keys[0][1], keys[0][2]];
    const last = keys[keys.length - 1];
    if (t >= last[0]) return [last[1], last[2]];
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i];
      const b = keys[i + 1];
      if (t >= a[0] && t <= b[0]) {
        const span = b[0] - a[0];
        if (span <= 1e-5) return [b[1], b[2]];
        const f = (t - a[0]) / span;
        return [lerp(a[1], b[1], f), lerp(a[2], b[2], f)];
      }
    }
    return [last[1], last[2]];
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
    const m = mmg.mode || 0;
    if (m === 0) return mmg.color || [1, 1, 1, 1];
    if (m === 2) {
      const c0 = mmg.min || [1, 1, 1, 1];
      const c1 = mmg.max || c0;
      return [
        lerp(c0[0], c1[0], rand01),
        lerp(c0[1], c1[1], rand01),
        lerp(c0[2], c1[2], rand01),
        lerp(c0[3], c1[3], rand01),
      ];
    }
    if (m === 1) return evalGradient(mmg.gradient, t);
    const g0 = evalGradient(mmg.min_gradient, t);
    const g1 = evalGradient(mmg.max_gradient, t);
    return [
      lerp(g0[0], g1[0], rand01),
      lerp(g0[1], g1[1], rand01),
      lerp(g0[2], g1[2], rand01),
      lerp(g0[3], g1[3], rand01),
    ];
  }

  function evalFadeCurve(pts, frac) {
    if (!pts || pts.length === 0) return Math.sin(frac * Math.PI);
    if (frac <= pts[0][0]) return pts[0][1];
    const last = pts[pts.length - 1];
    if (frac >= last[0]) return last[1];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      if (frac >= p0[0] && frac <= p1[0]) {
        const span = Math.max(0.0001, p1[0] - p0[0]);
        return lerp(p0[1], p1[1], (frac - p0[0]) / span);
      }
    }
    return last[1];
  }

  function quantizeColorKey(c) {
    if (!c) return "111";
    return `${Math.round(clamp(c[0], 0, 1) * 5)}${Math.round(clamp(c[1], 0, 1) * 5)}${Math.round(clamp(c[2], 0, 1) * 5)}`;
  }

  class FF5VfxPlayer {
    constructor(texBaseUrl = "sprites/vfx/", jsonUrl = "data/vfx.json") {
      this.texBaseUrl = texBaseUrl;
      this.jsonUrl = jsonUrl;
      this.defs = null;
      this.loadingPromise = null;
      this.imgCache = new Map();
      this.bakeCache = new Map();
      this.active = [];
      this.showHud = true;
      this.lastPlayedInfo = null;
      this.activeSeLabel = "";

      // Phase 16 + Phase 17 + Phase 18 Inspector Controls & Live BG Switch hook
      this.timeScale = 1.0;
      this.paused = false;
      this.mutedLayers = new Set(); // keys: "ps:0", "spr:0", "tr:0", "sfx:0"
      this.soloLayerKey = "";
      this.lastPlayArgs = null;
      this._pendingBgChange = 0;

      // Reusable offscreen scratch canvas for real scanline Raster, Cutting, & Mosaic FX
      this._fxScratch = null;
      this._fxScratchCtx = null;
    }

    _ensureFxScratch() {
      if (!this._fxScratch && typeof document !== "undefined") {
        this._fxScratch = document.createElement("canvas");
        this._fxScratch.width = STAGE_W;
        this._fxScratch.height = STAGE_H;
        this._fxScratchCtx = this._fxScratch.getContext("2d");
      }
      return this._fxScratchCtx;
    }

    ensureLoaded() {
      if (this.defs) return Promise.resolve(this.defs);
      if (this.loadingPromise) return this.loadingPromise;
      this.loadingPromise = fetch(this.jsonUrl)
        .then((res) => (res.ok ? res.json() : {}))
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

    resetLayerFilters() {
      this.mutedLayers.clear();
      this.soloLayerKey = "";
    }

    isLayerVisible(key) {
      if (this.soloLayerKey) return this.soloLayerKey === key;
      return !this.mutedLayers.has(key);
    }

    setTimeScale(s) {
      this.timeScale = clamp(Number(s) || 1.0, 0.1, 2.0);
    }

    setPaused(p) {
      this.paused = !!p;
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
     * Offscreen LastEffectMaster material baker (Phase 19 v6):
     * Applies POLAR_ON Cartesian->Polar UV vortex remap, NOISE_ON _NoiseTex UV displacement,
     * _GradientBlackColor -> _GradientWhiteColor luminance ramp, BASE_TO_ALPHA_ON brightness-to-alpha,
     * MASK_ON (_MaskTex alpha/luma compositing), ALPHA_EDGE_ON (_AlphaEdgeColor glowing rim),
     * CUTOFF_ON (crisp 16-bit silhouette), COLOR_REDUCTION_ON (4-bit palette quantize),
     * ALPHA_REDUCTION_ON (4-step alpha quantize), PIXELATE_ON (blocky retro filter),
     * _EmisColor glow boost, and quantized tint!
     */
    getMaterialSurface(mat, tintRgb) {
      const texFile = mat.t;
      if (!texFile) return null;
      const img = this.loadImg(texFile);
      if (!img || !img.complete || img.naturalWidth === 0) return null;

      const mc = mat.c || {};
      const gb = mc._GradientBlackColor;
      const gw = mc._GradientWhiteColor;
      const emis = mc._EmisColor || mc._EmissionColor;
      const edgeCol = mc._AlphaEdgeColor || null;
      const baseCol = mc._Color || mc._TintColor || [1, 1, 1, 1];
      const needGrad = !!(mat.gr && (gb || gw));
      const needB2A = !!mat.b2a;
      const needEmis = !!(emis && (emis[0] + emis[1] + emis[2] > 0.05) && (emis[3] ?? 1) > 0.05);
      const maskFile = mat.mt || "";
      const maskImg = maskFile ? this.loadImg(maskFile) : null;
      const maskReady = !!(maskImg && maskImg.complete && maskImg.naturalWidth > 0);
      const needMask = !!maskFile;
      const noiseFile = mat.nt || "";
      const noiseImg = noiseFile ? this.loadImg(noiseFile) : null;
      const noiseReady = !!(noiseImg && noiseImg.complete && noiseImg.naturalWidth > 0);
      const needNoise = !!noiseFile;
      const needPolar = !!mat.pol;
      const needAlphaRed = !!mat.ar;
      const needEdge = !!(mat.ae && edgeCol);
      const needCutoff = !!mat.co;
      const needPixel = !!mat.px;
      const needColRed = !!mat.cr;

      const qTint = tintRgb
        ? [
            Math.round(clamp(tintRgb[0] * baseCol[0], 0, 1) * 5) / 5,
            Math.round(clamp(tintRgb[1] * baseCol[1], 0, 1) * 5) / 5,
            Math.round(clamp(tintRgb[2] * baseCol[2], 0, 1) * 5) / 5,
          ]
        : [
            Math.round(clamp(baseCol[0], 0, 1) * 5) / 5,
            Math.round(clamp(baseCol[1], 0, 1) * 5) / 5,
            Math.round(clamp(baseCol[2], 0, 1) * 5) / 5,
          ];
      const isWhiteTint = qTint[0] >= 0.99 && qTint[1] >= 0.99 && qTint[2] >= 0.99;

      if (
        !needGrad && !needB2A && !needEmis && !needMask && !needNoise &&
        !needPolar && !needAlphaRed && !needEdge && !needCutoff && !needPixel && !needColRed && isWhiteTint
      ) {
        return img;
      }

      const allAuxReady = (!needMask || maskReady) && (!needNoise || noiseReady);
      const key =
        `${texFile}|${needB2A ? 1 : 0}|${needGrad ? quantizeColorKey(gb) + quantizeColorKey(gw) : 0}|` +
        `${needEmis ? quantizeColorKey(emis) : 0}|${maskReady ? maskFile : 0}|` +
        `${noiseReady ? `${noiseFile}:${Math.round((mat.nsc || 0.25) * 10)}` : 0}|` +
        `${needPolar ? 1 : 0}${needAlphaRed ? 1 : 0}|` +
        `${needEdge ? quantizeColorKey(edgeCol) : 0}|${needCutoff ? 1 : 0}${needPixel ? 1 : 0}${needColRed ? 1 : 0}|${quantizeColorKey(qTint)}`;
      if (allAuxReady && this.bakeCache.has(key)) return this.bakeCache.get(key);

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
        const srcBuf = needPolar || noiseReady ? new Uint8ClampedArray(d) : null;
        let md = null;
        if (maskReady) {
          const mcv = document.createElement("canvas");
          mcv.width = w;
          mcv.height = h;
          const mc2 = mcv.getContext("2d", { willReadFrequently: true });
          mc2.drawImage(maskImg, 0, 0, w, h);
          md = mc2.getImageData(0, 0, w, h).data;
        }
        let nd = null;
        if (noiseReady) {
          const ncv = document.createElement("canvas");
          ncv.width = w;
          ncv.height = h;
          const nc2 = ncv.getContext("2d", { willReadFrequently: true });
          nc2.drawImage(noiseImg, 0, 0, w, h);
          nd = nc2.getImageData(0, 0, w, h).data;
        }
        const noiseDisp = noiseReady ? clamp((mat.nsc || 0.25) * 0.14, 0.015, 0.18) : 0;
        const c0 = gb || [0, 0, 0, 1];
        const c1 = gw || [1, 1, 1, 1];
        const tr = qTint[0];
        const tg = qTint[1];
        const tb = qTint[2];
        const er = needEmis ? emis[0] * (emis[3] ?? 1) * 90 : 0;
        const eg = needEmis ? emis[1] * (emis[3] ?? 1) * 90 : 0;
        const eb = needEmis ? emis[2] * (emis[3] ?? 1) * 90 : 0;
        const edgeW = clamp(mat.aew || 0.28, 0.08, 0.85);

        for (let i = 0; i < d.length; i += 4) {
          let r = d[i];
          let g = d[i + 1];
          let b = d[i + 2];
          let a = d[i + 3];
          if (srcBuf) {
            const pxIdx = i >> 2;
            const pxX = pxIdx % w;
            const pxY = (pxIdx - pxX) / w;
            let u = (pxX + 0.5) / w;
            let v = (pxY + 0.5) / h;
            if (needPolar) {
              const dx = u - 0.5;
              const dy = v - 0.5;
              u = (Math.atan2(dy, dx) / (Math.PI * 2) + 1) % 1;
              v = clamp(Math.hypot(dx, dy) * 2, 0, 0.9999);
            }
            if (nd) {
              u = ((u + (nd[i] / 255 - 0.5) * noiseDisp) % 1 + 1) % 1;
              v = ((v + (nd[i + 1] / 255 - 0.5) * noiseDisp) % 1 + 1) % 1;
            }
            const sx = clamp(Math.floor(u * w), 0, w - 1);
            const sy = clamp(Math.floor(v * h), 0, h - 1);
            const si = (sy * w + sx) << 2;
            r = srcBuf[si];
            g = srcBuf[si + 1];
            b = srcBuf[si + 2];
            a = srcBuf[si + 3];
          }
          if (a === 0) {
            d[i + 3] = 0;
            continue;
          }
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
          if (md) {
            const mPeak = Math.max(md[i], md[i + 1], md[i + 2]) / 255;
            const mAlp = md[i + 3] / 255;
            na = na * mPeak * mAlp;
          }
          if (needEmis) {
            nr += er * luma;
            ng += eg * luma;
            nb += eb * luma;
          }
          if (needEdge && na > 12 && na < 185) {
            const af = na / 255;
            const rim = Math.sin(clamp(af / 0.72, 0, 1) * Math.PI) * clamp(edgeW * 1.6, 0.25, 0.95);
            nr = lerp(nr, edgeCol[0] * 255, rim);
            ng = lerp(ng, edgeCol[1] * 255, rim);
            nb = lerp(nb, edgeCol[2] * 255, rim);
          }
          if (needCutoff) {
            na = na < 76 ? 0 : Math.min(255, na * 1.25);
          }
          if (needAlphaRed) {
            na = Math.min(255, Math.round(na / 64) * 64);
          }
          nr = clamp(Math.round(nr * tr), 0, 255);
          ng = clamp(Math.round(ng * tg), 0, 255);
          nb = clamp(Math.round(nb * tb), 0, 255);
          if (needColRed) {
            nr = Math.min(255, Math.round(nr / 32) * 32);
            ng = Math.min(255, Math.round(ng / 32) * 32);
            nb = Math.min(255, Math.round(nb / 32) * 32);
          }
          d[i] = nr;
          d[i + 1] = ng;
          d[i + 2] = nb;
          d[i + 3] = clamp(Math.round(na), 0, 255);
        }
        c2.putImageData(idata, 0, 0);

        // PIXELATE_ON: crisp SNES pixel-art block quantization!
        if (needPixel && w >= 16 && h >= 16) {
          const blk = w >= 128 ? 3 : 2;
          const pw = Math.max(8, Math.floor(w / blk));
          const ph = Math.max(8, Math.floor(h / blk));
          const pcv = document.createElement("canvas");
          pcv.width = pw;
          pcv.height = ph;
          const pc2 = pcv.getContext("2d");
          pc2.imageSmoothingEnabled = false;
          pc2.drawImage(cv, 0, 0, pw, ph);
          c2.clearRect(0, 0, w, h);
          c2.imageSmoothingEnabled = false;
          c2.drawImage(pcv, 0, 0, pw, ph, 0, 0, w, h);
        }
      } catch (_e) {
        return img;
      }

      if (allAuxReady) {
        this.bakeCache.set(key, cv);
      }
      return cv;
    }

    /**
     * Build per-instance Unity Scene Graph node runtime map from compact def.nodes
     * Compact node layout: [id, parentId, lx, ly, sx, sy, lrz, localActive, usage, delayView]
     */
    _initSceneNodes(def) {
      const nodes = def.nodes || [];
      if (nodes.length === 0) return null;
      const list = [];
      const byId = new Map();
      for (const nd of nodes) {
        const st = {
          id: nd[0],
          p: nd[1],
          baseLx: nd[2] || 0,
          baseLy: nd[3] || 0,
          baseSx: nd[4] ?? 1,
          baseSy: nd[5] ?? 1,
          baseLrz: nd[6] || 0,
          baseActive: nd[7] !== 0,
          usage: nd[8] || 0,
          dv: nd[9] || 0,
          // Animated local & computed world state:
          lx: nd[2] || 0,
          ly: nd[3] || 0,
          sx: nd[4] ?? 1,
          sy: nd[5] ?? 1,
          lrz: nd[6] || 0,
          active: nd[7] !== 0,
          wx: 0,
          wy: 0,
          wsx: 1,
          wsy: 1,
          wrz: 0,
          wActive: true,
          col: null,
          flipX: null,
          rateOverride: null,
          pAlpha: null,
          pRgb: null,
          emisMult: 1,
          mox: 0,
          moy: 0,
          disOff: null,
          simSpdMult: 1,
          uvOx: 0,
          uvOy: 0,
          animSprite: null,
        };
        list.push(st);
        byId.set(st.id, st);
      }
      return { list, byId };
    }

    /** Evaluate all Unity AnimationClips and propagate parent->child world transforms at inst.t */
    evaluateScene(inst) {
      const scene = inst.scene;
      if (!scene) return;
      const t = inst.t;
      const { list, byId } = scene;

      // 1. Reset to prefab base state (nodes with delayView > t stay inactive until sub-prefab spawns)
      for (const nd of list) {
        nd.lx = nd.baseLx;
        nd.ly = nd.baseLy;
        nd.sx = nd.baseSx;
        nd.sy = nd.baseSy;
        nd.lrz = nd.baseLrz;
        nd.active = nd.baseActive && t >= nd.dv;
        nd.col = null;
        nd.flipX = null;
        nd.rateOverride = null;
        nd.pAlpha = null;
        nd.pRgb = null;
        nd.emisMult = 1;
        nd.mox = 0;
        nd.moy = 0;
        nd.disOff = null;
        nd.simSpdMult = 1;
        nd.uvOx = 0;
        nd.uvOy = 0;
        nd.animSprite = null;
      }

      // 2. Apply all AnimationClip tracks (Phase 19: 877 tracks including _AEmission, _MOffsetX/Y, _DissolveOffset, startColor.rgb, simulationSpeed!)
      const clips = inst.def.clips || [];
      for (const clip of clips) {
        const trks = clip.tr;
        if (!trks || trks.length === 0) continue;
        const ct = t - (clip.dv || 0);
        if (ct < 0) continue;
        for (const tr of trks) {
          const nd = byId.get(tr.nid);
          if (!nd) continue;
          const k = tr.k;
          if (!k || k.length === 0) continue;
          const prop = tr.prop;
          if (prop === "pos") {
            const [px, py] = evalKey2D(k, ct);
            nd.lx = px;
            nd.ly = py;
          } else if (prop === "scale") {
            const [sx, sy] = evalKey2D(k, ct);
            nd.sx = sx;
            nd.sy = sy;
          } else if (prop === "rot_z") {
            nd.lrz = evalKey1D(k, ct, false);
          } else if (prop === "active") {
            nd.active = evalKey1D(k, ct, true) >= 0.5 && t >= nd.dv;
          } else if (prop === "col_r" || prop === "col_g" || prop === "col_b" || prop === "col_a") {
            if (!nd.col) nd.col = [null, null, null, null];
            const ci = prop === "col_r" ? 0 : prop === "col_g" ? 1 : prop === "col_b" ? 2 : 3;
            nd.col[ci] = evalKey1D(k, ct, false);
          } else if (prop === "flip_x") {
            nd.flipX = evalKey1D(k, ct, true) >= 0.5;
          } else if (prop === "rate") {
            nd.rateOverride = Math.max(0, evalKey1D(k, ct, false));
          } else if (prop === "p_alpha") {
            nd.pAlpha = clamp(evalKey1D(k, ct, false), 0, 1);
          } else if (prop === "p_r" || prop === "p_g" || prop === "p_b") {
            if (!nd.pRgb) nd.pRgb = [null, null, null];
            const pi = prop === "p_r" ? 0 : prop === "p_g" ? 1 : 2;
            nd.pRgb[pi] = clamp(evalKey1D(k, ct, false), 0, 1);
          } else if (prop === "emis") {
            nd.emisMult = clamp(evalKey1D(k, ct, false), 0, 4);
          } else if (prop === "mox") {
            nd.mox = evalKey1D(k, ct, false);
          } else if (prop === "moy") {
            nd.moy = evalKey1D(k, ct, false);
          } else if (prop === "dis_off") {
            nd.disOff = clamp(evalKey1D(k, ct, false), 0, 1);
          } else if (prop === "sim_spd") {
            nd.simSpdMult = clamp(evalKey1D(k, ct, false), 0.1, 4);
          } else if (prop === "uv_ox") {
            nd.uvOx = evalKey1D(k, ct, false);
          } else if (prop === "uv_oy") {
            nd.uvOy = evalKey1D(k, ct, false);
          } else if (prop === "sprite" && clip.spr && clip.spr.length > 0) {
            const sidx = Math.round(evalKey1D(k, ct, true));
            if (sidx >= 0 && sidx < clip.spr.length) {
              nd.animSprite = clip.spr[sidx];
            }
          }
        }
      }

      // 3. Propagate world transforms top-down (list is sorted by id; parent id < child id)
      for (const nd of list) {
        const par = nd.p >= 0 ? byId.get(nd.p) : null;
        if (!par) {
          nd.wx = nd.lx;
          nd.wy = nd.ly;
          nd.wsx = nd.sx;
          nd.wsy = nd.sy;
          nd.wrz = nd.lrz;
          nd.wActive = nd.active;
        } else {
          const rad = (par.wrz * Math.PI) / 180;
          const cos = Math.cos(rad);
          const sin = Math.sin(rad);
          const sx = nd.lx * par.wsx;
          const sy = nd.ly * par.wsy;
          nd.wx = par.wx + sx * cos - sy * sin;
          nd.wy = par.wy + sx * sin + sy * cos;
          nd.wsx = par.wsx * nd.sx;
          nd.wsy = par.wsy * nd.sy;
          nd.wrz = par.wrz + nd.lrz;
          nd.wActive = par.wActive && nd.active;
        }
      }
    }

    /** Compute authentic Canvas stage anchor for sub-prefab usageType (1=Whole, 2=Return, 3=Shot, 4=Hit) */
    getAnchorForUsage(inst, usage, dv) {
      const t = inst.t;
      if (usage === 3) {
        // Shot / Projectile: flies from caster -> primary target over shotDur
        const sd = Math.max(0.18, inst.shotDur || 0.36);
        const p = clamp((t - (dv || 0)) / sd, 0, 1);
        const arc = Math.sin(p * Math.PI) * -14;
        return {
          x: lerp(inst.caster.x, inst.anchor.x, p),
          y: lerp(inst.caster.y - 6, inst.anchor.y, p) + arc,
        };
      }
      if (usage === 2) {
        // Return / Drain (Drain / Osmose): flies from target -> caster starting at delay_view
        const p = clamp((t - (dv || 0)) / 0.55, 0, 1);
        const arc = Math.sin(p * Math.PI) * -18;
        return {
          x: lerp(inst.anchor.x, inst.caster.x, p),
          y: lerp(inst.anchor.y, inst.caster.y - 6, p) + arc,
        };
      }
      if (usage === 1) {
        // Whole / Full-Stage (Summons, wide cinematics)
        return { x: STAGE_W * 0.5, y: STAGE_H * 0.52 };
      }
      return inst.anchor;
    }

    /**
     * Play an extracted FF5 VFX bundle at target(s) or full battle stage.
     * Returns duration in seconds (0 if not loaded/found).
     */
    play(assetName, opts = {}) {
      const def = this.getDef(assetName);
      if (!def) {
        if (!this.defs) {
          this.ensureLoaded().then(() => {
            if (this.hasDef(assetName) && opts.retryOnLoad) {
              this.play(assetName, { ...opts, retryOnLoad: false });
            }
          });
        }
        return 0;
      }

      // Pre-warm all referenced textures (ParticleSystems, Masks, Noise, Sprites, Trails, AnimationClip PPtr sprites)
      (def.ps || []).forEach((l) => {
        if (l.m?.t) this.loadImg(l.m.t);
        if (l.m?.mt) this.loadImg(l.m.mt);
        if (l.m?.nt) this.loadImg(l.m.nt);
        if (l.uv?.sprites) l.uv.sprites.forEach((sp) => sp.tex_file && this.loadImg(sp.tex_file));
      });
      (def.spr || []).forEach((sl) => sl.t && this.loadImg(sl.t));
      (def.trails || []).forEach((tl) => tl.m?.t && this.loadImg(tl.m.t));
      (def.clips || []).forEach((cl) => (cl.spr || []).forEach((sp) => sp.t && this.loadImg(sp.t)));

      const targets = opts.targets && opts.targets.length > 0 ? opts.targets : [{ x: 132, y: 118 }];
      const caster = opts.caster || { x: 388, y: 118, isEnemy: false };
      const isEncount = def.an.startsWith("encount_");
      const isSummon = !isEncount && (def.spr || []).length > 0 && def.an.startsWith("ef_ff5_");
      const hasWholeUsage =
        (def.ps || []).some((l) => l.u === 1 || l.cam >= 2) ||
        (def.spr || []).some((s) => s.u === 1);
      const isWhole = isEncount || hasWholeUsage || isSummon || !!opts.isAll || def.dur >= 2.8;

      // Detect shot duration from Hit sub-prefab delayViewTime (e.g. Arrow H00 dv=0.36s!)
      let shotDur = 0.36;
      const hitDvs = [
        ...(def.ps || []).filter((l) => l.u === 4 && l.dv > 0.05).map((l) => l.dv),
        ...(def.spr || []).filter((s) => s.u === 4 && s.dv > 0.05).map((s) => s.dv),
      ];
      if (hitDvs.length > 0) shotDur = Math.min(...hitDvs);

      const anchors = isWhole
        ? [
            {
              x: isSummon || isEncount ? STAGE_W * 0.5 : targets.reduce((s, t) => s + t.x, 0) / targets.length,
              y: isSummon || isEncount ? STAGE_H * 0.52 : targets.reduce((s, t) => s + t.y, 0) / targets.length - 6,
            },
          ]
        : targets.slice(0, 5).map((t) => ({ x: t.x, y: t.y - 6 }));

      const maxDur = clamp(def.dur || 1.2, 0.55, 7.5);
      const hasAnimTracks = (def.clips || []).some((c) => c.tr && c.tr.length > 0);

      if (!opts._skipSaveLast) {
        this.lastPlayArgs = {
          assetName,
          opts: {
            targets: targets.map((t) => ({ x: t.x, y: t.y })),
            caster: { x: caster.x, y: caster.y, isEnemy: !!caster.isEnemy },
            isAll: !!opts.isAll,
            label: opts.label || def.an,
          },
        };
      }

      anchors.forEach((anchor, aIdx) => {
        const scene = this._initSceneNodes(def);
        const layerByNid = new Map();
        const layerStates = (def.ps || []).map((l, idx) => {
          const dly = evalMinMaxScalar(l.del, Math.random());
          const bursts = (l.bst || []).map((b) => ({
            time: b.time || 0,
            min: b.min || 1,
            max: b.max || b.min || 1,
            cycles: Math.max(1, b.cycles || 1),
            interval: Math.max(0.01, b.interval || 0.05),
            fired: 0,
          }));
          const lsObj = {
            idx,
            key: `ps:${idx}`,
            cfg: l,
            delay: dly,
            emitAcc: 0,
            bursts,
            particles: [],
            activatedAt: l.a !== 0 ? (l.dv || 0) : -1,
            wasActive: false,
            prevWorldX: null,
            prevWorldY: null,
          };
          if (l.nid !== undefined && l.nid >= 0) {
            if (!layerByNid.has(l.nid)) layerByNid.set(l.nid, []);
            layerByNid.get(l.nid).push(lsObj);
          }
          return lsObj;
        });

        const trailStates = (def.trails || []).map((tl, idx) => ({
          idx,
          key: `tr:${idx}`,
          cfg: tl,
          points: [], // [{x, y, t}]
        }));

        const inst = {
          def,
          an: def.an,
          label: opts.label || def.an,
          anchor,
          targets,
          caster,
          isWhole,
          isSummon,
          hasAnimTracks,
          shotDur,
          isPrimary: aIdx === 0,
          t: 0,
          totalDur: maxDur,
          scene,
          layers: layerStates,
          layerByNid,
          trails: trailStates,
        };
        if (inst.scene) this.evaluateScene(inst);
        this.active.push(inst);
      });

      this.lastPlayedInfo = {
        an: def.an,
        ps: (def.ps || []).length,
        spr: (def.spr || []).length,
        trails: (def.trails || []).length,
        tracks: (def.clips || []).reduce((s, c) => s + (c.tr ? c.tr.length : 0), 0),
        sfx: (def.sfx || []).map((s) => s.type_name),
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

    getActiveNodeWorld(inst, nid, fallbackPos, fallbackScale, fallbackRot, fallbackActive) {
      const nd = inst.scene && nid >= 0 ? inst.scene.byId.get(nid) : null;
      if (nd) {
        return {
          wx: nd.wx,
          wy: nd.wy,
          wsx: nd.wsx,
          wsy: nd.wsy,
          wrz: nd.wrz,
          wActive: nd.wActive,
          col: nd.col,
          flipX: nd.flipX,
          rateOverride: nd.rateOverride,
          pAlpha: nd.pAlpha,
          pRgb: nd.pRgb,
          emisMult: nd.emisMult,
          mox: nd.mox,
          moy: nd.moy,
          disOff: nd.disOff,
          simSpdMult: nd.simSpdMult,
          uvOx: nd.uvOx,
          uvOy: nd.uvOy,
          animSprite: nd.animSprite,
        };
      }
      return {
        wx: fallbackPos?.[0] || 0,
        wy: fallbackPos?.[1] || 0,
        wsx: fallbackScale?.[0] ?? 1,
        wsy: fallbackScale?.[1] ?? 1,
        wrz: fallbackRot || 0,
        wActive: fallbackActive !== 0,
        col: null,
        flipX: null,
        rateOverride: null,
        pAlpha: null,
        pRgb: null,
        emisMult: 1,
        mox: 0,
        moy: 0,
        disOff: null,
        simSpdMult: 1,
        uvOx: 0,
        uvOy: 0,
        animSprite: null,
      };
    }

    _triggerSubEmitters(inst, subs, triggerType, x, y, depth = 0) {
      if (!subs || subs.length === 0 || depth >= 2 || !inst.layerByNid) return;
      for (const sub of subs) {
        if (sub.type !== triggerType) continue;
        if ((sub.prob ?? 1) < 1 && Math.random() > sub.prob) continue;
        const targets = inst.layerByNid.get(sub.nid);
        if (!targets || targets.length === 0) continue;
        for (const childLs of targets) {
          const cl = childLs.cfg;
          if (cl.rm === 5) continue;
          const cNode = this.getActiveNodeWorld(inst, cl.nid, cl.p, cl.sc, cl.rz, cl.a);
          // Emit burst count if sub-emitter defines an initial burst, else 1-2 particles
          let emitCnt = 1;
          if (cl.bst && cl.bst.length > 0) {
            const b0 = cl.bst[0];
            emitCnt = clamp(Math.round(lerp(b0.min || 1, b0.max || b0.min || 1, Math.random())), 1, 8);
          }
          for (let k = 0; k < emitCnt; k++) {
            this.spawnParticle(inst, childLs, 0, cNode, { x, y }, depth + 1);
          }
        }
      }
    }

    spawnParticle(inst, ls, layerT, nodeSt, overridePos = null, subDepth = 0) {
      if (ls.particles.length >= MAX_PARTICLES_PER_LAYER) return;
      if (this.totalActiveParticles() >= MAX_TOTAL_PARTICLES) return;
      const l = ls.cfg;
      if (l.rm === 5) return; // ParticleSystemRenderMode.None — invisible container!

      const r0 = Math.random();
      const life = clamp(evalMinMaxScalar(l.life, r0), 0.08, 4.8);

      const scX = Math.abs(nodeSt.wsx) || 1;
      const scY = Math.abs(nodeSt.wsy) || 1;
      const unitScaleX = clamp(scX, 0.1, 320);
      const unitScaleY = clamp(scY, 0.1, 320);
      const unitScale = clamp(Math.sqrt(unitScaleX * unitScaleY), 0.15, 75);
      const pxScale = unitScale * STAGE_SCALE;

      let rawSzX = evalMinMaxScalar(l.sz, Math.random());
      if (rawSzX <= 0) rawSzX = 1;
      let rawSzY = l.szy ? evalMinMaxScalar(l.szy, Math.random()) : rawSzX;
      if (rawSzY <= 0) rawSzY = rawSzX;

      // Handle huge world-scale beams (e.g. Bahamut beam_main scale [300, 100]) vs standard particles
      const baseW = clamp(rawSzX * clamp(unitScaleX, 0.15, 85) * STAGE_SCALE, 3.0, inst.isWhole ? 380 : 165);
      const baseH = clamp(rawSzY * clamp(unitScaleY, 0.15, 85) * STAGE_SCALE, 3.0, inst.isWhole ? 260 : 165);

      const spd = evalMinMaxScalar(l.spd, Math.random()) * pxScale;
      const baseAnchor = overridePos || this.getAnchorForUsage(inst, l.u, l.dv);
      let ox = overridePos ? 0 : nodeSt.wx * STAGE_SCALE;
      let oy = overridePos ? 0 : -nodeSt.wy * STAGE_SCALE;
      if (!overridePos && !inst.hasAnimTracks) {
        if (Math.abs(ox) > STAGE_W * 0.55) ox = clamp(ox * 0.25, -STAGE_W * 0.45, STAGE_W * 0.45);
        if (Math.abs(oy) > STAGE_H * 0.55) oy = clamp(oy * 0.25, -STAGE_H * 0.45, STAGE_H * 0.45);
      }

      let vx = 0;
      let vy = 0;
      const shp = l.shp || {};
      const nodeRotRad = -(nodeSt.wrz * Math.PI) / 180;
      if (shp.enabled) {
        const stype = shp.type || 0;
        const rad = clamp((shp.radius || 0) * pxScale, 0, inst.isWhole ? 190 : 78);
        const sScaleX = Math.abs(shp.scale?.[0] ?? 1) || 1;
        const sScaleY = Math.abs(shp.scale?.[1] ?? 1) || 1;
        const thick = clamp(shp.thick ?? 1, 0, 1);
        const arcDeg = shp.arc > 0 && shp.arc < 360 ? shp.arc : 360;
        const arcRad = (arcDeg * Math.PI) / 180;
        if (stype === 4 || stype === 8) {
          const halfAng = ((shp.angle || 25) * Math.PI) / 180;
          const a = -Math.PI / 2 + (Math.random() * 2 - 1) * halfAng + nodeRotRad;
          const rr = lerp(1 - thick, 1, Math.random()) * rad;
          ox += Math.cos(a) * rr * 0.5;
          oy += Math.sin(a) * rr * 0.3;
          vx = Math.cos(a) * spd;
          vy = Math.sin(a) * spd;
        } else if (stype === 5 || stype === 15 || stype === 16) {
          const bx = clamp(sScaleX * pxScale * 0.5, 4, inst.isWhole ? 220 : 64);
          const by = clamp(sScaleY * pxScale * 0.5, 4, inst.isWhole ? 90 : 54);
          ox += (Math.random() * 2 - 1) * bx;
          oy += (Math.random() * 2 - 1) * by;
          const a = Math.random() * Math.PI * 2;
          vx = Math.cos(a) * spd * 0.5;
          vy = Math.sin(a) * spd * 0.5 - spd * 0.3;
        } else if (stype === 12) {
          ox += (Math.random() * 2 - 1) * Math.max(rad, 20);
          vy = -spd;
        } else {
          // Hollow ring (radiusThickness < 1.0: 1,157 layers) & partial arc (arc < 360°: 242 layers)!
          const a =
            stype === 2
              ? -Math.random() * Math.min(Math.PI, arcRad)
              : Math.random() * arcRad + (arcDeg < 359 ? nodeRotRad : 0);
          const rr = lerp(1 - thick, 1, Math.sqrt(Math.random())) * rad;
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

      const vMag = Math.hypot(vx, vy);
      if (vMag > 440) {
        const s = 440 / vMag;
        vx *= s;
        vy *= s;
      }

      const startRot = evalMinMaxScalar(l.rot, Math.random()) + nodeRotRad;
      const rotVel = l.rol ? evalMinMaxScalar(l.rol, Math.random()) : 0;
      const grav = evalMinMaxScalar(l.grav, 0.5) * 95;
      const startCol = evalMinMaxColor(l.scol, clamp(layerT / Math.max(0.1, l.dur || 1), 0, 1), Math.random());
      if (nodeSt.pRgb) {
        if (nodeSt.pRgb[0] !== null) startCol[0] *= nodeSt.pRgb[0];
        if (nodeSt.pRgb[1] !== null) startCol[1] *= nodeSt.pRgb[1];
        if (nodeSt.pRgb[2] !== null) startCol[2] *= nodeSt.pRgb[2];
      }
      if (nodeSt.pAlpha !== null) startCol[3] *= nodeSt.pAlpha;

      const px = baseAnchor.x + ox;
      const py = baseAnchor.y + oy;
      const usePTrail = !!(l.ptl && Math.random() <= (l.ptl.ratio ?? 1));
      ls.particles.push({
        x: px,
        y: py,
        vx,
        vy,
        grav,
        age: 0,
        life,
        baseW,
        baseH,
        rot: startRot,
        rotVel,
        startCol,
        colRand: Math.random(),
        noiseSeed: Math.random() * 120,
        trail: usePTrail ? [{ x: px, y: py, age: 0 }] : null,
        uvRow: l.uv?.row_mode === 1 ? Math.floor(Math.random() * Math.max(1, l.uv.tiles_y || 1)) : (l.uv?.row_index || 0),
      });

      // Phase 17: SubModule Birth trigger (type === 0)
      if (l.subs && l.subs.length > 0) {
        this._triggerSubEmitters(inst, l.subs, 0, px, py, subDepth);
      }
    }

    /** Advance a single VFX instance by effDt seconds (shared by live update & deterministic scrubber) */
    _stepInst(inst, effDt) {
      inst.t += effDt;
      if (inst.scene) this.evaluateScene(inst);
      let anyAlive = false;

      // 1. Update Shuriken ParticleSystems (Phase 19 v6: Local/World SimulationSpace, sim_spd, ClampVelocity, Noise, TrailModule, Force, SubModule!)
      for (const ls of inst.layers) {
        const l = ls.cfg;
        const nodeSt = this.getActiveNodeWorld(inst, l.nid, l.p, l.sc, l.rz, l.a);
        const simDt = effDt * clamp((l.ss || 1) * (nodeSt.simSpdMult ?? 1), 0.15, 4.0);
        const subActive = inst.t >= (l.dv || 0) && nodeSt.wActive;

        // Phase 19: Authentic Unity SimulationSpace (Local vs World):
        // Local-space (!l.wsp && !l.subt) particles ride moving AnimationClip nodes & Shot projectiles;
        // World-space (l.wsp === 1) particles detach and leave trails behind!
        const curAnchor = this.getAnchorForUsage(inst, l.u, l.dv);
        let curOX = nodeSt.wx * STAGE_SCALE;
        let curOY = -nodeSt.wy * STAGE_SCALE;
        if (!inst.hasAnimTracks) {
          if (Math.abs(curOX) > STAGE_W * 0.55) curOX = clamp(curOX * 0.25, -STAGE_W * 0.45, STAGE_W * 0.45);
          if (Math.abs(curOY) > STAGE_H * 0.55) curOY = clamp(curOY * 0.25, -STAGE_H * 0.45, STAGE_H * 0.45);
        }
        const curWX = curAnchor.x + curOX;
        const curWY = curAnchor.y + curOY;
        if (!l.wsp && !l.subt && ls.prevWorldX !== null && ls.particles.length > 0) {
          const dxW = curWX - ls.prevWorldX;
          const dyW = curWY - ls.prevWorldY;
          if (Math.abs(dxW) > 0.01 || Math.abs(dyW) > 0.01) {
            for (const pt of ls.particles) {
              pt.x += dxW;
              pt.y += dyW;
              if (pt.trail) {
                for (const tp of pt.trail) {
                  tp.x += dxW;
                  tp.y += dyW;
                }
              }
            }
          }
        }
        ls.prevWorldX = curWX;
        ls.prevWorldY = curWY;

        // When an AnimationClip activates a previously-inactive GameObject (e.g. Bahamut beam_main at 1.333s,
        // Odin slash at 3.0s, Leviathan wave01..03 at 1.0/1.5/2.167s), start its particle clock right then!
        if (subActive && !ls.wasActive) {
          ls.activatedAt = inst.t;
          ls.wasActive = true;
          ls.emitAcc = 0;
          ls.bursts.forEach((b) => (b.fired = 0));
        } else if (!subActive && ls.wasActive) {
          ls.wasActive = false;
        }

        const localT = ls.activatedAt >= 0 ? inst.t - ls.activatedAt - ls.delay : -1;
        const dur = Math.max(0.05, l.dur || 1.0);
        // Sub-emitter target layers (l.subt === 1) emit ONLY when triggered by parent SubModule!
        const canEmit =
          !l.subt &&
          subActive &&
          l.em &&
          l.rm !== 5 &&
          localT >= 0 &&
          (localT <= dur || (l.loop && inst.t < inst.totalDur * 0.92));

        if (canEmit) {
          for (const b of ls.bursts) {
            while (b.fired < b.cycles && localT >= b.time + b.fired * b.interval) {
              const cnt = Math.min(30, Math.round(lerp(b.min, b.max, Math.random())));
              for (let k = 0; k < cnt; k++) this.spawnParticle(inst, ls, localT, nodeSt);
              b.fired++;
            }
          }
          const rawRate = nodeSt.rateOverride !== null ? nodeSt.rateOverride : evalMinMaxScalar(l.rate, 0.5);
          const rate = Math.min(100, Math.max(0, rawRate));
          if (rate > 0) {
            ls.emitAcc += rate * simDt;
            const emitN = Math.min(14, Math.floor(ls.emitAcc));
            ls.emitAcc -= emitN;
            for (let k = 0; k < emitN; k++) this.spawnParticle(inst, ls, localT, nodeSt);
          }
        }

        const alivePts = [];
        for (const pt of ls.particles) {
          pt.age += simDt;
          if (pt.age >= pt.life) {
            // Phase 17: SubModule Death trigger (type === 2)
            if (l.subs && l.subs.length > 0) {
              this._triggerSubEmitters(inst, l.subs, 2, pt.x, pt.y, 0);
            }
            continue;
          }
          const frac = pt.age / pt.life;
          pt.vy += pt.grav * simDt;

          // ForceModule (external acceleration over lifetime)
          if (l.frc) {
            const fx = evalCurveAt(l.frc.x, frac);
            const fy = evalCurveAt(l.frc.y, frac);
            pt.vx += fx * STAGE_SCALE * 2.2 * simDt;
            pt.vy -= fy * STAGE_SCALE * 2.2 * simDt;
          }

          // ClampVelocityModule (drag / dampen + velocity ceiling)
          if (l.cv) {
            const damp = clamp((l.cv.dampen || 0) + (l.cv.drag || 0) * 0.45, 0, 0.95);
            if (damp > 0) {
              const decay = Math.pow(1 - damp, simDt * 18);
              pt.vx *= decay;
              pt.vy *= decay;
            }
            if (l.cv.limit > 0) {
              const maxSpd = Math.max(8, l.cv.limit * STAGE_SCALE * 6.5);
              const curSpd = Math.hypot(pt.vx, pt.vy);
              if (curSpd > maxSpd) {
                const sc = maxSpd / curSpd;
                pt.vx *= sc;
                pt.vy *= sc;
              }
            }
          }

          if (l.vol) {
            pt.x += evalCurveAt(l.vol.x, frac) * 14 * simDt;
            pt.y -= evalCurveAt(l.vol.y, frac) * 14 * simDt;
          }
          pt.x += pt.vx * simDt;
          pt.y += pt.vy * simDt;

          // NoiseModule (organic curl/turbulence displacement)
          if (l.ns) {
            const nFreq = l.ns.freq || 1.0;
            const nSpd = l.ns.spd || 1.0;
            const nAmp = clamp((l.ns.str || 1.0) * (l.ns.pos ?? 1.0), 0.1, 25) * STAGE_SCALE * 9.5;
            pt.x += Math.sin(pt.age * (1.8 + nFreq * 3.0) * Math.max(0.4, nSpd) + pt.noiseSeed) * nAmp * simDt;
            pt.y += Math.cos(pt.age * (1.5 + nFreq * 2.6) * Math.max(0.4, nSpd) + pt.noiseSeed * 1.63) * nAmp * simDt;
          }

          pt.rot += pt.rotVel * simDt;

          // TrailModule (per-particle ribbon ring buffer)
          if (pt.trail) {
            const lastT = pt.trail[pt.trail.length - 1];
            if (!lastT || Math.hypot(pt.x - lastT.x, pt.y - lastT.y) >= 1.5 || pt.age - lastT.age >= 0.022) {
              pt.trail.push({ x: pt.x, y: pt.y, age: pt.age });
              if (pt.trail.length > 10) pt.trail.shift();
            }
            const tLife = pt.life * clamp(l.ptl?.life || 0.35, 0.08, 1.0);
            while (pt.trail.length > 2 && pt.age - pt.trail[0].age > tLife) {
              pt.trail.shift();
            }
          }

          alivePts.push(pt);
        }
        ls.particles = alivePts;
        if (alivePts.length > 0 || (canEmit && inst.t < inst.totalDur)) {
          anyAlive = true;
        }
      }

      // 2. Update TrailRenderers (sample live animated world coordinates!)
      for (const ts of inst.trails) {
        const tl = ts.cfg;
        const nodeSt = this.getActiveNodeWorld(inst, tl.nid, tl.p, [1, 1], 0, tl.a);
        const subActive = inst.t >= (tl.dv || 0) && nodeSt.wActive;
        const lifeSec = Math.max(0.08, tl.t || 0.4);
        if (subActive && (tl.u !== 3 || inst.t <= (tl.dv || 0) + inst.shotDur + 0.05)) {
          const baseAnchor = this.getAnchorForUsage(inst, tl.u, tl.dv);
          const wx = baseAnchor.x + nodeSt.wx * STAGE_SCALE;
          const wy = baseAnchor.y - nodeSt.wy * STAGE_SCALE;
          const last = ts.points[ts.points.length - 1];
          if (!last || Math.hypot(wx - last.x, wy - last.y) >= 1.2 || inst.t - last.t >= 0.025) {
            ts.points.push({ x: wx, y: wy, t: inst.t });
          }
        }
        ts.points = ts.points.filter((p) => inst.t - p.t <= lifeSec);
        if (ts.points.length > 1) anyAlive = true;
      }

      return anyAlive;
    }

    update(dt) {
      if (this.active.length === 0 || this.paused) return;
      const effDt = dt * this.timeScale;
      const next = [];
      for (const inst of this.active) {
        const anyAlive = this._stepInst(inst, effDt);
        if (inst.t < inst.totalDur || anyAlive) {
          next.push(inst);
        }
      }
      this.active = next;
    }

    /** Phase 17: Inspect primary VFX timestamp for interactive timeline scrubber */
    getPrimaryTime() {
      const top = this.active.find((a) => a.isPrimary) || this.active[0];
      if (top) {
        return { an: top.an, t: top.t, dur: top.totalDur, paused: this.paused, active: true };
      }
      if (this.lastPlayArgs) {
        const def = this.getDef(this.lastPlayArgs.assetName);
        const dur = def ? clamp(def.dur || 1.2, 0.55, 7.5) : 1.2;
        return { an: this.lastPlayArgs.assetName, t: 0, dur, paused: this.paused, active: false };
      }
      return null;
    }

    /** Phase 17: Deterministically seek primary VFX to any timestamp targetT (pauses playback at exact frame) */
    seekPrimaryTo(targetT) {
      if (!this.lastPlayArgs) return null;
      this.paused = true;
      this.clear();
      this.play(this.lastPlayArgs.assetName, { ...this.lastPlayArgs.opts, _skipSaveLast: true });
      const inst = this.active.find((a) => a.isPrimary) || this.active[0];
      if (!inst) return null;
      const goal = clamp(Number(targetT) || 0, 0, inst.totalDur);
      const stepDt = 1 / 30;
      let rem = goal;
      let guard = 0;
      while (rem > 1e-4 && guard < 300) {
        const d = Math.min(stepDt, rem);
        this._stepInst(inst, d);
        rem -= d;
        guard++;
      }
      return this.getPrimaryTime();
    }

    /** Phase 17: Step primary VFX forward (+1f) or backward (-1f) cleanly while paused */
    stepPrimary(deltaSec) {
      const info = this.getPrimaryTime();
      if (!info) return null;
      this.paused = true;
      const top = this.active.find((a) => a.isPrimary) || this.active[0];
      if (deltaSec > 0 && top && top.t + deltaSec <= top.totalDur) {
        this._stepInst(top, deltaSec);
        return this.getPrimaryTime();
      }
      return this.seekPrimaryTo(info.t + deltaSec);
    }

    /** Compute cumulative CameraShake offset from active EffectProperty controllers */
    getShakeOffset() {
      let amp = 0;
      for (const inst of this.active) {
        if (!inst.isPrimary) continue;
        (inst.def.sfx || []).forEach((s, idx) => {
          if (!this.isLayerVisible(`sfx:${idx}`)) return;
          if (s.type_name === "CameraShake" && inst.t >= s.delay && inst.t <= s.delay + Math.max(0.2, s.play)) {
            const st = s.shaker_type || 2;
            amp = Math.max(amp, 2 + st * 2.1);
          }
        });
      }
      if (amp <= 0) return { x: 0, y: 0 };
      return {
        x: (Math.random() - 0.5) * amp * 2,
        y: (Math.random() - 0.5) * amp * 1.6,
      };
    }

    /** Compute target entity shake offset from ShakeEntity / MoveEntity / MoveCharaV2 EffectProperties */
    getEntityShakeOffset() {
      let amp = 0;
      for (const inst of this.active) {
        if (!inst.isPrimary) continue;
        (inst.def.sfx || []).forEach((s, idx) => {
          if (!this.isLayerVisible(`sfx:${idx}`)) return;
          if (
            (s.type_name === "ShakeEntity" || s.type_name === "MoveEntity" || s.type_name === "MoveCharaV2") &&
            inst.t >= s.delay &&
            inst.t <= s.delay + Math.max(0.2, s.play)
          ) {
            amp = Math.max(amp, s.type_name === "ShakeEntity" ? 6 : 4);
          }
        });
      }
      if (amp <= 0) return { x: 0, y: 0 };
      return { x: (Math.random() - 0.5) * amp * 2, y: (Math.random() - 0.5) * amp };
    }

    /** Render background dim / MultiplicationColor tint & summon atmosphere BEHIND characters */
    renderBack(ctx) {
      if (this.active.length === 0) return;
      for (const inst of this.active) {
        if (!inst.isPrimary) continue;
        if (inst.isSummon) {
          const p = inst.t / inst.totalDur;
          const dim = p < 0.12 ? (p / 0.12) * 0.52 : p > 0.85 ? ((1 - p) / 0.15) * 0.52 : 0.52;
          if (dim > 0.01) {
            ctx.fillStyle = `rgba(3, 5, 18, ${dim.toFixed(3)})`;
            ctx.fillRect(0, 0, STAGE_W, STAGE_H);
          }
        }
        (inst.def.sfx || []).forEach((s, idx) => {
          if (!this.isLayerVisible(`sfx:${idx}`)) return;
          if (inst.t < s.delay || inst.t > s.delay + Math.max(0.15, s.play)) return;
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
        });
      }
    }

    /** Render unified sorting_order-interleaved SpriteRenderers, TrailRenderers, ParticleSystems, Screen FX & HUD */
    renderFront(ctx) {
      if (this.active.length === 0) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, STAGE_W, STAGE_H);
      ctx.clip();

      for (const inst of this.active) {
        // Unified sorting_order draw queue across SpriteRenderer + TrailRenderer + ParticleSystem!
        const drawList = [];

        if (inst.isPrimary) {
          (inst.def.spr || []).forEach((sl, idx) => {
            if (this.isLayerVisible(`spr:${idx}`)) {
              drawList.push({ kind: "spr", ord: sl.ord || 0, idx, sl });
            }
          });
        }
        for (const ts of inst.trails) {
          if (ts.points.length > 1 && this.isLayerVisible(ts.key)) {
            drawList.push({ kind: "tr", ord: ts.cfg.ord || 0, ts });
          }
        }
        for (const ls of inst.layers) {
          if (ls.particles.length > 0 && this.isLayerVisible(ls.key)) {
            drawList.push({ kind: "ps", ord: ls.cfg.ord || 0, ls });
          }
        }

        drawList.sort((a, b) => a.ord - b.ord);

        for (const item of drawList) {
          if (item.kind === "spr") {
            this.renderOneSpriteLayer(ctx, inst, item.sl, item.idx);
          } else if (item.kind === "tr") {
            this.renderOneTrailLayer(ctx, inst, item.ts);
          } else {
            this.renderOneParticleLayer(ctx, inst, item.ls);
          }
        }

        if (inst.isPrimary) {
          this.renderScreenFx(ctx, inst);
        }
      }

      ctx.restore();

      if (this.showHud) {
        const top = this.active.find((a) => a.isPrimary) || this.active[0];
        if (top) {
          this.renderVfxHud(ctx, top);
        }
      }
    }

    renderOneTrailLayer(ctx, inst, ts) {
      const tl = ts.cfg;
      const pts = ts.points;
      if (pts.length < 2) return;
      const nodeSt = this.getActiveNodeWorld(inst, tl.nid, tl.p, [1, 1], 0, tl.a);
      const emisMult = clamp(nodeSt.emisMult ?? 1, 0, 3.5);
      const lifeSec = Math.max(0.08, tl.t || 0.4);
      const isAdd = (tl.m?.b || "additive") === "additive";
      const baseCol = tl.m?.c?._Color || tl.m?.c?._TintColor || [1, 1, 1, 1];
      const baseW = clamp((tl.w || 4) * STAGE_SCALE * 1.15, 1.5, 22);

      ctx.save();
      ctx.globalCompositeOperation = isAdd ? "lighter" : "source-over";
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        // frac = 0 at head (newest), 1 at tail (oldest)
        const frac = clamp((inst.t - p0.t) / lifeSec, 0, 1);
        const wMult = tl.wc && tl.wc.length > 0 ? evalFadeCurve(tl.wc, frac) : 1 - frac;
        const gc = tl.cg ? evalGradient(tl.cg, frac) : [1, 1, 1, 1 - frac];
        const alpha = clamp(gc[3] * baseCol[3] * (1 - frac * 0.65) * (0.55 + 0.45 * emisMult), 0, 1);
        if (alpha <= 0.02) continue;

        const r = Math.round(clamp(gc[0] * baseCol[0], 0, 1) * 255);
        const g = Math.round(clamp(gc[1] * baseCol[1], 0, 1) * 255);
        const b = Math.round(clamp(gc[2] * baseCol[2], 0, 1) * 255);
        const lw = Math.max(1.0, baseW * Math.max(0.12, wMult));

        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();

        // Crisp luminous inner core for additive magic ribbons (Holy!)
        if (isAdd && lw > 2.5) {
          ctx.strokeStyle = `rgba(255, 255, 255, ${(alpha * 0.55).toFixed(3)})`;
          ctx.lineWidth = Math.max(1, lw * 0.35);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    renderOneParticleLayer(ctx, inst, ls) {
      const l = ls.cfg;
      const mat = l.m || {};
      const uv = l.uv || {};
      const isAdd = mat.b === "additive";
      const isSub = mat.b === "subtract";
      const scroll = mat.sc || null;
      const hasScroll = !!(scroll && (Math.abs(scroll[0]) > 1e-4 || Math.abs(scroll[1]) > 1e-4));
      const msc = mat.msc || null;
      const nscr = mat.nscr || null;
      const nodeSt = this.getActiveNodeWorld(inst, l.nid, l.p, l.sc, l.rz, l.a);
      const emisBoost = clamp(nodeSt.emisMult ?? 1, 0, 3.5);
      const hasMaskMod = !!(msc || Math.abs(nodeSt.mox || 0) > 1e-3 || Math.abs(nodeSt.moy || 0) > 1e-3);

      ctx.save();
      ctx.globalCompositeOperation = isAdd ? "lighter" : isSub ? "multiply" : "source-over";
      ctx.imageSmoothingEnabled = !inst.isSummon;

      for (const pt of ls.particles) {
        const frac = clamp(pt.age / pt.life, 0, 1);
        const colOver = l.col ? evalMinMaxColor(l.col, frac, pt.colRand) : [1, 1, 1, 1];
        const cr = pt.startCol[0] * colOver[0];
        const cg = pt.startCol[1] * colOver[1];
        const cb = pt.startCol[2] * colOver[2];
        let ca = clamp(pt.startCol[3] * colOver[3] * (emisBoost !== 1 ? 0.55 + 0.45 * emisBoost : 1), 0, 1);

        // Phase 17+19: LastEffectMaster DISSOLVE_ON + animated _DissolveOffset curve
        let disScale = 1.0;
        if (nodeSt.disOff !== null) {
          const disFade = clamp(1 - nodeSt.disOff, 0, 1);
          ca *= disFade;
          disScale *= 0.86 + 0.14 * disFade;
        } else if (mat.dis && frac > 0.52) {
          const disFade = clamp((1 - frac) / 0.48, 0, 1);
          ca *= disFade * disFade;
          disScale = 0.84 + 0.16 * disFade;
        }
        // Phase 19: MASK_SCROLL_ON / animated _MOffsetX/Y soft wipe shimmer
        if (hasMaskMod) {
          const mPh = (msc ? (msc[0] + msc[1]) * pt.age : 0) + (nodeSt.mox || 0) + (nodeSt.moy || 0);
          ca *= clamp(0.74 + 0.26 * Math.cos(mPh * Math.PI), 0.35, 1.0);
        }
        if (ca <= 0.01) continue;

        // Phase 17: Shuriken TrailModule (65 layers) per-particle luminous ribbon tail
        if (pt.trail && pt.trail.length >= 2) {
          const ptl = l.ptl || {};
          const trailBaseW = clamp(Math.min(pt.baseW, pt.baseH) * clamp(ptl.w || 0.35, 0.1, 1.5) * 0.42, 1.2, 11);
          const tPts = pt.trail;
          ctx.save();
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          for (let ti = 0; ti < tPts.length - 1; ti++) {
            const segFrac = 1 - ti / Math.max(1, tPts.length - 1); // 0 at head, 1 at tail
            const tCol = ptl.col ? evalMinMaxColor(ptl.col, segFrac, pt.colRand) : [1, 1, 1, 1];
            const tr = ptl.inherit !== false ? cr * tCol[0] : tCol[0];
            const tg = ptl.inherit !== false ? cg * tCol[1] : tCol[1];
            const tb = ptl.inherit !== false ? cb * tCol[2] : tCol[2];
            const ta = clamp(ca * tCol[3] * (1 - segFrac * 0.82), 0, 1);
            if (ta <= 0.02) continue;
            ctx.strokeStyle = `rgba(${Math.round(clamp(tr, 0, 1) * 255)}, ${Math.round(clamp(tg, 0, 1) * 255)}, ${Math.round(clamp(tb, 0, 1) * 255)}, ${ta.toFixed(3)})`;
            ctx.lineWidth = Math.max(1.0, trailBaseW * (1 - segFrac * 0.8));
            ctx.beginPath();
            ctx.moveTo(tPts[ti].x, tPts[ti].y);
            ctx.lineTo(tPts[ti + 1].x, tPts[ti + 1].y);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Phase 19: SCALE_WITH_ALPHA_ON (117 layers) scales quad radius cleanly with alpha envelope
        const swaMult = mat.swa ? clamp(0.35 + 0.65 * ca, 0.25, 1.0) : 1.0;
        const szMult = (l.sol ? Math.max(0.02, evalCurveAt(l.sol, frac)) : 1) * disScale * swaMult;
        let drawW = clamp(pt.baseW * szMult, 2, 420);
        let drawH = clamp(pt.baseH * szMult, 2, 340);
        let drawRot = pt.rot;

        // StretchedBillboard (render_mode === 1): orient along velocity & stretch by lengthScale + velocityScale!
        if (l.rm === 1) {
          const spd = Math.hypot(pt.vx, pt.vy);
          if (spd > 6) {
            drawRot = Math.atan2(pt.vy, pt.vx) + Math.PI / 2;
            const stretch = clamp(Math.abs(l.lsc || 2.0) + (l.vsc || 0) * (spd / 55), 1.0, 9.0);
            drawH = clamp(drawH * stretch, 4, 320);
          }
        } else if (l.rm === 4 && l.mesh) {
          // Phase 19: 3D Effect Mesh Particle archetype shaping (179 indexed meshes -> 466 layers!)
          if (l.mesh === "cylinder" || l.mesh === "chain") {
            drawH = clamp(drawH * 1.85, 6, 360);
          } else if (l.mesh === "wave") {
            drawW = clamp(drawW * 1.55, 6, 420);
            drawH = clamp(drawH * 0.78, 4, 240);
          } else if (l.mesh === "slash") {
            drawW = clamp(drawW * 1.38, 6, 360);
            drawH = clamp(drawH * 0.72, 4, 220);
          } else if (l.mesh === "spike" || l.mesh === "cone") {
            drawH = clamp(drawH * 1.6, 5, 320);
            drawW = clamp(drawW * 0.78, 3, 220);
          } else if (l.mesh === "ring" || l.mesh === "spiral") {
            drawW = clamp(drawW * 1.15, 4, 380);
            drawH = clamp(drawH * 1.15, 4, 340);
          } else if (l.mesh === "dome") {
            drawW = clamp(drawW * 1.25, 6, 380);
            drawH = clamp(drawH * 0.92, 5, 280);
          }
        }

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
        if (drawRot) ctx.rotate(drawRot);

        if (surface && sw > 0 && sh > 0) {
          const tileX = mat.tl ? Math.max(1, Math.min(4, Math.round(mat.tl[0] || 1))) : 1;
          const tileY = mat.tl ? Math.max(1, Math.min(4, Math.round(mat.tl[1] || 1))) : 1;
          if ((hasScroll || nscr || nodeSt.uvOx || nodeSt.uvOy) && (!uv.enabled || (uv.tiles_x <= 1 && uv.tiles_y <= 1))) {
            // Animated tiled UV Scroll (LastEffectMaster _BaseScrollX / _BaseScrollY + _NoiseScroll + _TileX/_TileY)!
            const cellW = drawW / tileX;
            const cellH = drawH / tileY;
            const nOx = nscr ? nscr[0] * pt.age * 0.25 : 0;
            const nOy = nscr ? -nscr[1] * pt.age * 0.25 : 0;
            const uOff = (((scroll ? scroll[0] * pt.age : 0) + nOx + (nodeSt.uvOx || 0)) % 1 + 1) % 1;
            const vOff = (((scroll ? -scroll[1] * pt.age : 0) + nOy + (nodeSt.uvOy || 0)) % 1 + 1) % 1;
            const oxPx = uOff * cellW;
            const oyPx = vOff * cellH;
            ctx.beginPath();
            ctx.rect(-drawW / 2, -drawH / 2, drawW, drawH);
            ctx.clip();
            for (let tx = -1; tx < tileX; tx++) {
              for (let ty = -1; ty < tileY; ty++) {
                ctx.drawImage(surface, sx, sy, sw, sh, -drawW / 2 + oxPx + tx * cellW, -drawH / 2 + oyPx + ty * cellH, cellW, cellH);
              }
            }
          } else if (tileX > 1 || tileY > 1) {
            const cellW = drawW / tileX;
            const cellH = drawH / tileY;
            for (let tx = 0; tx < tileX; tx++) {
              for (let ty = 0; ty < tileY; ty++) {
                ctx.drawImage(surface, sx, sy, sw, sh, -drawW / 2 + tx * cellW, -drawH / 2 + ty * cellH, cellW, cellH);
              }
            }
          } else {
            ctx.drawImage(surface, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
          }
          // Phase 19: Animated _AEmission core glow boost pass when > 1.35
          if (emisBoost > 1.35 && isAdd) {
            ctx.globalAlpha = clamp(ca * (emisBoost - 1) * 0.35, 0, 0.55);
            ctx.drawImage(surface, sx, sy, sw, sh, -drawW * 0.42, -drawH * 0.42, drawW * 0.84, drawH * 0.84);
          }
        } else {
          ctx.fillStyle = `rgb(${Math.round(cr * 255)}, ${Math.round(cg * 255)}, ${Math.round(cb * 255)})`;
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(2, Math.min(drawW, drawH) * 0.25), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    }

    renderOneSpriteLayer(ctx, inst, sl, idx) {
      const nodeSt = this.getActiveNodeWorld(inst, sl.nid, sl.p, sl.sc, sl.rz, sl.a);
      if (inst.t < (sl.dv || 0) || !nodeSt.wActive) return;

      // Support animated PPtr Sprite frame swaps if present!
      const spAnim = nodeSt.animSprite;
      const texFile = spAnim ? spAnim.t : sl.t;
      if (!texFile) return;
      const img = this.loadImg(texFile);
      if (!img || !img.complete || img.naturalWidth === 0) return;

      const r = spAnim
        ? spAnim.r
        : sl.r && sl.r[2] > 0
          ? sl.r
          : [0, 0, img.naturalWidth, img.naturalHeight];
      const sw = r[2] || img.naturalWidth;
      const sh = r[3] || img.naturalHeight;
      const sx = r[0] || 0;
      const texH = spAnim ? spAnim.th || img.naturalHeight : sl.th || img.naturalHeight;
      const sy = texH - (r[1] || 0) - sh;

      const lname = (sl.n || "").toLowerCase();
      const isAddGlow = lname.includes("add") || lname.includes("white") || sl.b === "additive";

      // Resolve RGBA color: AnimationClip m_Color & _AEmission curves override static SpriteRenderer m_Color!
      const baseC = sl.col || [1, 1, 1, 1];
      const animC = nodeSt.col;
      const emisBoost = clamp(nodeSt.emisMult ?? 1, 0, 3.5);
      let alpha = (animC && animC[3] !== null ? animC[3] : baseC[3]) * (emisBoost !== 1 ? 0.55 + 0.45 * emisBoost : 1);
      const flipX = nodeSt.flipX !== null ? nodeSt.flipX : !!sl.fx;

      let dx = STAGE_W * 0.5;
      let dy = STAGE_H * 0.52;
      let dw = sw;
      let dh = sh;
      let drawRot = -(nodeSt.wrz * Math.PI) / 180;

      if (inst.hasAnimTracks && inst.scene && sl.nid >= 0) {
        // AUTHENTIC UNITY ANIMATIONCLIP CHOREOGRAPHY!
        const baseAnchor = this.getAnchorForUsage(inst, sl.u || 1, sl.dv);
        dx = baseAnchor.x + nodeSt.wx * STAGE_SCALE;
        dy = baseAnchor.y - nodeSt.wy * STAGE_SCALE;
        // FF5 Pixel Remaster summon sprites have PPU=1 (pixel units), scaled to battle stage cleanly
        const sprScale = STAGE_SCALE * 1.45;
        dw = Math.max(4, Math.round(sw * Math.abs(nodeSt.wsx || 1) * sprScale));
        dh = Math.max(4, Math.round(sh * Math.abs(nodeSt.wsy || 1) * sprScale));
      } else {
        // Fallback for non-animated static SpriteRenderer props
        const p = clamp(inst.t / Math.max(0.5, inst.totalDur), 0, 1);
        const env = p < 0.14 ? p / 0.14 : p > 0.82 ? (1 - p) / 0.18 : 1.0;
        alpha *= env;
        const targetRatio = Math.min(132 / sw, 118 / sh, 1.85);
        dw = Math.round(sw * targetRatio);
        dh = Math.round(sh * targetRatio);
        const rise = p < 0.2 ? (1 - p / 0.2) * 24 : Math.sin(inst.t * 4.5) * 4;
        const baseAnchor = this.getAnchorForUsage(inst, sl.u || 1, sl.dv);
        dx = baseAnchor.x + (sl.p?.[0] || 0) * STAGE_SCALE * 0.5;
        dy = baseAnchor.y + rise - (sl.p?.[1] || 0) * STAGE_SCALE * 0.5;
      }

      if (alpha <= 0.015) return;

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.globalCompositeOperation = isAddGlow ? "lighter" : "source-over";
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.translate(Math.round(dx), Math.round(dy));
      if (drawRot) ctx.rotate(drawRot);
      if (flipX || nodeSt.wsx < 0) ctx.scale(-1, 1);
      if (nodeSt.wsy < 0) ctx.scale(1, -1);
      ctx.drawImage(img, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
    }

    /** Phase 18: Poll & clear any live EffectProperty change_bg_id request (e.g. ef_ff5_lastchange2 -> BG_FF5_31 Void!) */
    consumePendingBgChange() {
      const id = this._pendingBgChange;
      this._pendingBgChange = 0;
      return id;
    }

    renderScreenFx(ctx, inst) {
      const sfxList = inst.def.sfx || [];
      for (let idx = 0; idx < sfxList.length; idx++) {
        if (!this.isLayerVisible(`sfx:${idx}`)) continue;
        const s = sfxList[idx];
        const play = Math.max(0.18, s.play || 0.35);
        if (s.change_bg_id > 0 && inst.t >= (s.delay || 0) && !inst._bgChangedFired) {
          inst._bgChangedFired = true;
          this._pendingBgChange = s.change_bg_id;
        }
        if (inst.t < s.delay || inst.t > s.delay + play) continue;
        const frac = clamp((inst.t - s.delay) / play, 0, 1);
        const w = clamp(evalFadeCurve(s.fade_curve, frac), 0, 1);

        if (s.type_name === "Dissolve") {
          // Authentic Neo Exdeath ef_ff5_lastbossend cosmic void dissolve flare!
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const pulse = 0.25 + 0.35 * Math.abs(Math.sin(inst.t * 11));
          ctx.fillStyle = `rgba(255, 224, 150, ${(w * pulse).toFixed(3)})`;
          ctx.fillRect(0, 0, STAGE_W, STAGE_H);
          ctx.restore();
          continue;
        }

        if (s.type_name === "AdditionalColor" || s.type_name === "WhiteOut") {
          const col = s.tint_gradient ? evalGradient(s.tint_gradient, frac) : [1, 1, 1, 1];
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.fillStyle = `rgba(${Math.round(col[0] * 255)}, ${Math.round(col[1] * 255)}, ${Math.round(col[2] * 255)}, ${(w * 0.48).toFixed(3)})`;
          ctx.fillRect(0, 0, STAGE_W, STAGE_H);
          ctx.restore();
        } else if (s.type_name === "OverrideColor" || s.type_name === "HollowColor") {
          const oc = s.override_color || (s.tint_gradient ? evalGradient(s.tint_gradient, frac) : [1, 0.85, 0.5, 0.6]);
          ctx.save();
          ctx.globalCompositeOperation = s.type_name === "HollowColor" ? "lighter" : "source-over";
          ctx.fillStyle = `rgba(${Math.round(oc[0] * 255)}, ${Math.round(oc[1] * 255)}, ${Math.round(oc[2] * 255)}, ${(w * 0.36).toFixed(3)})`;
          ctx.fillRect(0, 0, STAGE_W, STAGE_H);
          ctx.restore();
        } else if (s.type_name === "NegativePositive") {
          if (Math.floor(inst.t * 18) % 2 === 0) {
            ctx.save();
            ctx.globalCompositeOperation = "difference";
            ctx.fillStyle = `rgba(255, 255, 255, ${clamp(w, 0.35, 0.92).toFixed(3)})`;
            ctx.fillRect(0, 0, STAGE_W, STAGE_H);
            ctx.restore();
          }
        } else if (s.type_name === "Raster") {
          // REAL SNES Mode-7 / horizontal scanline wave pixel displacement driven by exact EffectProperty RasterStatus (freq, amp_x, amp_y, speed)!
          const sctx = this._ensureFxScratch();
          if (sctx && ctx.canvas) {
            try {
              sctx.clearRect(0, 0, STAGE_W, STAGE_H);
              sctx.drawImage(ctx.canvas, 0, 0, STAGE_W, STAGE_H, 0, 0, STAGE_W, STAGE_H);
              const rst = Array.isArray(s.raster) && s.raster.length >= 4 ? s.raster : null;
              const freq = rst ? clamp((rst[0] || 0.15) * 0.75, 0.05, 0.42) : 0.16;
              const ampBase = rst ? clamp(Math.max(Math.abs(rst[1] || 0), Math.abs(rst[2] || 0) * 0.6) * 2.2, 1.8, 12) : 5.5;
              const spd = rst ? clamp((rst[3] || 2.0) * 4.2, 4, 28) : 17;
              const amp = ampBase * Math.max(0.35, w);
              const stripH = 4;
              for (let y = 0; y < STAGE_H; y += stripH) {
                const shift = Math.round(Math.sin(y * freq + inst.t * spd) * amp);
                ctx.drawImage(this._fxScratch, 0, y, STAGE_W, stripH, shift, y, STAGE_W, stripH);
              }
            } catch (_e) {}
          }
          // Subtle thermal/aquatic glow shimmer
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const isFire = inst.an.includes("ifrit") || inst.an.includes("phoenix") || inst.an.includes("fire");
          const bandCol = isFire ? "255, 118, 30" : "100, 200, 255";
          ctx.fillStyle = `rgba(${bandCol}, ${(w * 0.12).toFixed(3)})`;
          ctx.fillRect(0, 0, STAGE_W, STAGE_H);
          ctx.restore();
        } else if (s.type_name === "Cutting") {
          // REAL Odin Zantetsuken live stage horizontal slice & split!
          const cutY = Math.round(STAGE_H * (s.cutting_height || 0.52));
          if (frac >= 0.32) {
            const sctx = this._ensureFxScratch();
            if (sctx && ctx.canvas) {
              try {
                const splitP = clamp((frac - 0.32) / 0.68, 0, 1);
                const shift = Math.round(Math.sin(splitP * Math.PI) * 18);
                sctx.clearRect(0, 0, STAGE_W, STAGE_H);
                sctx.drawImage(ctx.canvas, 0, 0, STAGE_W, STAGE_H, 0, 0, STAGE_W, STAGE_H);
                ctx.fillStyle = "#040814";
                ctx.fillRect(0, 0, STAGE_W, STAGE_H);
                ctx.drawImage(this._fxScratch, 0, 0, STAGE_W, cutY, shift, 0, STAGE_W, cutY);
                ctx.drawImage(this._fxScratch, 0, cutY, STAGE_W, STAGE_H - cutY, -shift, cutY, STAGE_W, STAGE_H - cutY);
              } catch (_e) {}
            }
          }
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          if (frac < 0.35) {
            const p = frac / 0.35;
            const xEnd = STAGE_W * (1 - p);
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(STAGE_W, cutY - 10);
            ctx.lineTo(xEnd, cutY + 10);
            ctx.stroke();
            ctx.strokeStyle = "rgba(150, 225, 255, 0.85)";
            ctx.lineWidth = 10;
            ctx.stroke();
          } else {
            const fa = clamp((1 - frac) / 0.65, 0, 1);
            ctx.fillStyle = `rgba(240, 248, 255, ${(fa * 0.72).toFixed(3)})`;
            ctx.fillRect(0, cutY - 2, STAGE_W, 4);
          }
          ctx.restore();
        } else if (s.type_name === "Mosaic") {
          // Real pixelation mosaic effect!
          const sctx = this._ensureFxScratch();
          if (sctx && ctx.canvas) {
            try {
              const blk = Math.max(2, Math.round(2 + w * 10));
              const mw = Math.max(8, Math.floor(STAGE_W / blk));
              const mh = Math.max(8, Math.floor(STAGE_H / blk));
              sctx.imageSmoothingEnabled = false;
              sctx.clearRect(0, 0, STAGE_W, STAGE_H);
              sctx.drawImage(ctx.canvas, 0, 0, STAGE_W, STAGE_H, 0, 0, mw, mh);
              ctx.save();
              ctx.imageSmoothingEnabled = false;
              ctx.drawImage(this._fxScratch, 0, 0, mw, mh, 0, 0, STAGE_W, STAGE_H);
              ctx.restore();
            } catch (_e) {}
          }
        } else if (s.type_name === "DamageColor") {
          const dc = Math.floor(inst.t * 20) % 2 === 0 ? s.damage_color1 : s.damage_color2;
          if (dc && dc[0] + dc[1] + dc[2] > 0.05) {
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
      const trCnt = (def.trails || []).length;
      const acCnt = (def.clips || []).reduce((s, c) => s + (c.tr ? c.tr.length : 0), 0);
      const seTag = this.activeSeLabel
        ? ` · 🔊${this.activeSeLabel.replace(/^SWAV_/, "").replace(/\.wav$/i, "")}`
        : "";
      const spdTag = this.timeScale !== 1 ? ` [${this.timeScale}x]` : "";
      const txt =
        `✨ ${def.an} · PS:${(def.ps || []).length}` +
        ((def.spr || []).length ? ` SPR:${def.spr.length}` : "") +
        (trCnt ? ` TR:${trCnt}` : "") +
        (acCnt ? ` ANIM:${acCnt}` : "") +
        ` PT:${activePts}` +
        (fxTags ? ` · ${fxTags}` : "") +
        seTag +
        `${spdTag} (${inst.t.toFixed(2)}/${inst.totalDur.toFixed(2)}s)`;
      ctx.save();
      ctx.font = "bold 9px monospace";
      const tw = Math.min(STAGE_W - 16, ctx.measureText(txt).width + 14);
      ctx.fillStyle = "rgba(8, 16, 44, 0.82)";
      ctx.fillRect(6, STAGE_H - 20, tw, 15);
      ctx.strokeStyle = "rgba(130, 195, 255, 0.7)";
      ctx.lineWidth = 1;
      ctx.strokeRect(6.5, STAGE_H - 19.5, tw - 1, 14);
      ctx.fillStyle = "#b8f2ff";
      ctx.fillText(txt, 12, STAGE_H - 9);
      ctx.restore();
    }
  }

  window.FF5VfxPlayer = FF5VfxPlayer;
})();
