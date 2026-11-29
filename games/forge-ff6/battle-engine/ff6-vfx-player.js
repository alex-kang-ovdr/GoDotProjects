// FF6 Pixel Remaster — Authentic 1:1 Unity Coordinate System & VFX Renderer
// Verified from APK scene_title_scenes_all + sprites_metadata.json + 781 ef_* TypeTrees:
//   - All battle assets use PPU = 1.0 (1 Unity World Unit = 1 Original Pixel)
//   - CameraBattle:           orthographicSize = 108.0 (384 x 216 u @ 16:9) -> BATTLE_SCALE = 360 / 216 = 5/3
//   - CameraEffect1..4 & BG:  orthographicSize = 128.0 (512 x 256 u stage)  -> VFX_SCALE    = 360 / 256 = 1.40625
//   - Supports full Shuriken scalingMode (Hierarchy/Local/Shape), simSpace (Local/World),
//     size3D (sizeX/sizeY), separateAxes SizeModule, ParticleSystemRenderer pivot/flip/StretchedBillboard,
//     per-emitter EffectPositionInfo (World/Aura/Splash/Hit + CenterBottom/Center/CenterTop + CameraType 0..4),
//     AnimationClip m_StreamedClip (pos/scale/rot/active/alpha/PPtr sprite flipbooks),
//     and crisp 8x10 px Battle_Common_DamageNumber_0..9.png digits.
window.FF6VfxPlayer = (() => {
  'use strict';

  const TEX_BASE = '/media/textures/';

  // Exact FF6 Pixel Remaster Unity-to-Canvas coordinate constants (640x360 16:9 canvas, 640x272 stage)
  const STAGE_W = 640;
  const STAGE_H = 272;
  const CANVAS_H = 360;
  const BATTLE_SCALE = CANVAS_H / 216; // 1.66667 px per Unity unit (CameraBattle orthoSize = 108)
  const VFX_SCALE = CANVAS_H / 256;    // 1.40625 px per Unity unit (CameraEffect1..4 orthoSize = 128)
  const WORLD_ORIGIN = Object.freeze({ x: STAGE_W / 2, y: STAGE_H / 2 }); // (320, 136)

  const vfxJsonCache = new Map();
  const imgCache = new Map();
  const tintedCache = new Map();

  function loadImage(relPath) {
    if (!relPath) return null;
    const url = TEX_BASE + encodeURI(relPath);
    if (imgCache.has(url)) return imgCache.get(url);
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.src = url;
    imgCache.set(url, im);
    return im;
  }

  // Preload FF6 authentic UI & Damage Number sprites (PPU = 1.0: digits 8x10, miss 18x10)
  const DIGIT_IMGS = Array.from({ length: 10 }, (_, d) =>
    loadImage(`Battle/ViewDamage/Battle_Common_DamageNumber_${d}.png`)
  );
  const MISS_IMG = loadImage('Battle/MissSprite/Battle_Common_DamageNumber_Miss_1.png');
  const CURSOR_IMG = loadImage('Common/Sprites/UI_Common_Cursor01.png');
  const COND_IMGS = {
    poison: loadImage('ConditionEffect/Sprites/Common_Conditon_Effect_Poison.png'),
    blind: loadImage('ConditionEffect/Sprites/Common_Conditon_Effect_Blind.png'),
    venom: loadImage('ConditionEffect/Sprites/Common_Conditon_Effect_Venom.png'),
  };

  /**
   * Draw BG_FF6_* (512x256, PPU=1.0) uniformly without aspect distortion, clipped to 640x272 stage.
   */
  function drawBattleBackground(ctx, bgImg) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, STAGE_W, STAGE_H);
    ctx.clip();
    if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
      const natW = bgImg.naturalWidth;
      const natH = bgImg.naturalHeight;
      // Uniform aspect-preserving scale covering the entire 640x272 stage (for 512x256 -> 1.25x = 640x320)
      const scale = Math.max(STAGE_W / natW, STAGE_H / natH);
      const dw = Math.round(natW * scale);
      const dh = Math.round(natH * scale);
      const dx = Math.round((STAGE_W - dw) / 2);
      // Show top horizon + battle floor; bottom portion naturally sits behind the FF6 bottom HUD window
      const dy = Math.round(Math.min(0, (STAGE_H - dh) * 0.25));
      ctx.drawImage(bgImg, dx, dy, dw, dh);
    } else {
      ctx.fillStyle = '#122044';
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    }
    ctx.restore();
  }

  /**
   * Compute authentic 1:1 CameraBattle pixel dimensions for a Hero or Monster sprite (PPU = 1.0).
   * Uses exact BATTLE_SCALE (5/3 = 1.667x), only gently clamping mega-tall final bosses so they fit above HUD.
   */
  function getUnitSpriteSize(img, opts) {
    const o = opts || {};
    const nw = (img && img.naturalWidth) || o.fallbackW || 32;
    const nh = (img && img.naturalHeight) || o.fallbackH || 32;
    const maxW = o.maxW || 248;
    const maxH = o.maxH || 204;
    let scale = BATTLE_SCALE;
    if (nw * scale > maxW) scale = Math.min(scale, maxW / nw);
    if (nh * scale > maxH) scale = Math.min(scale, maxH / nh);
    return {
      w: Math.round(nw * scale),
      h: Math.round(nh * scale),
      scale,
    };
  }

  async function loadVfxPrefab(vfxName) {
    if (!vfxName) return null;
    const key = vfxName.toLowerCase();
    if (vfxJsonCache.has(key)) return vfxJsonCache.get(key);
    try {
      const resp = await fetch(`/api/vfx/${encodeURIComponent(key)}.json`);
      if (!resp.ok) { vfxJsonCache.set(key, null); return null; }
      const data = await resp.json();
      (data.emitters || []).forEach((em) => {
        if (em.mat && em.mat.tex) loadImage(em.mat.tex);
      });
      (data.sprites || []).forEach((sp) => {
        if (sp.tex) loadImage(sp.tex);
      });
      vfxJsonCache.set(key, data);
      return data;
    } catch (_) {
      vfxJsonCache.set(key, null);
      return null;
    }
  }

  // Create/fetch cached colorized + luminance-alpha processed offscreen canvas for a texture
  function getTintedCanvas(relPath, r, g, b, baseToAlpha, additive) {
    const im = loadImage(relPath);
    if (!im || !im.complete || !im.naturalWidth) return null;
    const qr = Math.min(255, Math.max(0, Math.round((r * 255) / 24) * 24));
    const qg = Math.min(255, Math.max(0, Math.round((g * 255) / 24) * 24));
    const qb = Math.min(255, Math.max(0, Math.round((b * 255) / 24) * 24));
    const key = `${relPath}|${qr},${qg},${qb}|${baseToAlpha ? 1 : 0}|${additive ? 1 : 0}`;
    if (tintedCache.has(key)) return tintedCache.get(key);

    if (tintedCache.size > 360) {
      const firstKey = tintedCache.keys().next().value;
      tintedCache.delete(firstKey);
    }

    const w = im.naturalWidth;
    const h = im.naturalHeight;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const cctx = c.getContext('2d');
    cctx.drawImage(im, 0, 0);

    try {
      const idata = cctx.getImageData(0, 0, w, h);
      const px = idata.data;
      const rf = qr / 255, gf = qg / 255, bf = qb / 255;
      for (let i = 0; i < px.length; i += 4) {
        const sr = px[i], sg = px[i + 1], sb = px[i + 2], sa = px[i + 3];
        if (baseToAlpha || additive) {
          const lum = sr * 0.299 + sg * 0.587 + sb * 0.114;
          const na = Math.min(sa, Math.round(lum * 1.15));
          px[i] = Math.min(255, Math.round(sr * rf * 1.12));
          px[i + 1] = Math.min(255, Math.round(sg * gf * 1.12));
          px[i + 2] = Math.min(255, Math.round(sb * bf * 1.12));
          px[i + 3] = na;
        } else {
          px[i] = Math.round(sr * rf);
          px[i + 1] = Math.round(sg * gf);
          px[i + 2] = Math.round(sb * bf);
        }
      }
      cctx.putImageData(idata, 0, 0);
    } catch (_) {
      // Fallback if canvas tainted
    }

    tintedCache.set(key, c);
    return c;
  }

  function sampleCurve(curve, u, fallback) {
    if (!curve || !curve.length) return fallback;
    if (u <= curve[0][0]) return curve[0][1];
    const last = curve[curve.length - 1];
    if (u >= last[0]) return last[1];
    for (let i = 0; i < curve.length - 1; i++) {
      const a = curve[i], b = curve[i + 1];
      if (u >= a[0] && u <= b[0]) {
        const span = Math.max(0.0001, b[0] - a[0]);
        return a[1] + (b[1] - a[1]) * ((u - a[0]) / span);
      }
    }
    return fallback;
  }

  function sampleVec2Track(track, t, fallback) {
    if (!track || !track.length) return fallback;
    if (t <= track[0][0]) return [track[0][1], track[0][2]];
    const last = track[track.length - 1];
    if (t >= last[0]) return [last[1], last[2]];
    for (let i = 0; i < track.length - 1; i++) {
      const a = track[i], b = track[i + 1];
      if (t >= a[0] && t <= b[0]) {
        const span = Math.max(0.0001, b[0] - a[0]);
        const k = (t - a[0]) / span;
        return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
      }
    }
    return fallback;
  }

  function sampleStepTrack(track, t, fallback) {
    if (!track || !track.length) return fallback;
    let val = track[0][1];
    for (let i = 0; i < track.length; i++) {
      if (t >= track[i][0]) val = track[i][1];
      else break;
    }
    return val;
  }

  function sampleGradient(grad, u, baseRgba) {
    let r = baseRgba[0], g = baseRgba[1], b = baseRgba[2], a = baseRgba[3];
    if (!grad) return [r, g, b, a];
    if (grad.c && grad.c.length) {
      const ck = grad.c;
      if (u <= ck[0][0]) { r *= ck[0][1]; g *= ck[0][2]; b *= ck[0][3]; }
      else if (u >= ck[ck.length - 1][0]) {
        const l = ck[ck.length - 1]; r *= l[1]; g *= l[2]; b *= l[3];
      } else {
        for (let i = 0; i < ck.length - 1; i++) {
          if (u >= ck[i][0] && u <= ck[i + 1][0]) {
            const k = (u - ck[i][0]) / Math.max(0.0001, ck[i + 1][0] - ck[i][0]);
            r *= ck[i][1] + (ck[i + 1][1] - ck[i][1]) * k;
            g *= ck[i][2] + (ck[i + 1][2] - ck[i][2]) * k;
            b *= ck[i][3] + (ck[i + 1][3] - ck[i][3]) * k;
            break;
          }
        }
      }
    }
    if (grad.a && grad.a.length) {
      const ak = grad.a;
      if (u <= ak[0][0]) a *= ak[0][1];
      else if (u >= ak[ak.length - 1][0]) a *= ak[ak.length - 1][1];
      else {
        for (let i = 0; i < ak.length - 1; i++) {
          if (u >= ak[i][0] && u <= ak[i + 1][0]) {
            const k = (u - ak[i][0]) / Math.max(0.0001, ak[i + 1][0] - ak[i][0]);
            a *= ak[i][1] + (ak[i + 1][1] - ak[i][1]) * k;
            break;
          }
        }
      }
    }
    return [r, g, b, a];
  }

  function lerp(a, b, t) { return a + (b - a) * t; }
  function randRange(lo, hi) { return lo === hi ? lo : lo + Math.random() * (hi - lo); }

  /**
   * Apply FF6 EffectPositionInfo.PositionType offset to a target anchor box {x, y, w, h}.
   * Enum verified from IL2CPP:
   *   1=RightTop, 2=RightCenter, 3=RightBottom,
   *   4=CenterTop, 5=Center, 6=CenterBottom (target feet!),
   *   7=LeftTop, 8=LeftCenter, 9=LeftBottom, 10=Face, 11=Mouth
   */
  function applyPositionType(a, posType) {
    const w = a.w || 56;
    const h = a.h || 56;
    let x = a.x;
    let y = a.y;
    switch (posType) {
      case 1: x += w * 0.42; y -= h * 0.45; break;
      case 2: x += w * 0.42; break;
      case 3: x += w * 0.42; y += h * 0.45; break;
      case 4: y -= h * 0.45; break;
      case 6: y += h * 0.45; break; // CenterBottom -> feet!
      case 7: x -= w * 0.42; y -= h * 0.45; break;
      case 8: x -= w * 0.42; break;
      case 9: x -= w * 0.42; y += h * 0.45; break;
      case 10: case 11: y -= h * 0.2; break;
      default: break; // 5 = Center
    }
    return { x, y };
  }

  /**
   * Resolve EffectPositionInfo.UsageType (1=World, 2=Aura, 3=Splash, 4=Hit) into anchor list.
   */
  function resolveAnchorsForItem(usage, posType, targets, casterAnchor) {
    if (usage === 1) {
      // World-space stage effect (Ultima, Ifrit, Bahamut, Meteor, etc.)
      return [{ x: WORLD_ORIGIN.x, y: WORLD_ORIGIN.y }];
    }
    if (usage === 2) {
      const c = casterAnchor || targets[0] || { x: WORLD_ORIGIN.x, y: WORLD_ORIGIN.y, w: 53, h: 53 };
      return [applyPositionType(c, posType)];
    }
    if (usage === 3) {
      if (!targets.length) return [{ x: WORLD_ORIGIN.x, y: WORLD_ORIGIN.y }];
      let sx = 0, sy = 0, sw = 0, sh = 0;
      targets.forEach((a) => { sx += a.x; sy += a.y; sw += (a.w || 56); sh += (a.h || 56); });
      const n = targets.length;
      return [applyPositionType({ x: sx / n, y: sy / n, w: sw / n, h: sh / n }, posType)];
    }
    // 4 = Hit (per target)
    const list = targets.length ? targets.slice(0, 6) : [{ x: WORLD_ORIGIN.x, y: WORLD_ORIGIN.y, w: 56, h: 56 }];
    return list.map((a) => applyPositionType(a, posType));
  }

  /**
   * Evaluate live Unity Transform + active + alpha state of an emitter or sprite at time t.
   */
  function evalNodeState(node, t) {
    const an = node.anim;
    let pos = node.pos || [0, 0, 0];
    let scale = node.scale || [1, 1];
    let rot = node.rot || 0;
    let active = node.active !== false;
    let alpha = 1.0;

    if (an) {
      const ct = Math.min(t, an.dur || t);
      if (an.pos) pos = sampleVec2Track(an.pos, ct, [pos[0], pos[1]]);
      if (an.scale) scale = sampleVec2Track(an.scale, ct, scale);
      if (an.rot) rot = sampleCurve(an.rot, ct, rot);
      if (an.active) active = sampleStepTrack(an.active, ct, active ? 1 : 0) >= 0.5;
      if (an.alpha) alpha = sampleCurve(an.alpha, ct, 1.0);
    }
    return { x: pos[0], y: pos[1], sx: scale[0], sy: scale[1], rot, active, alpha };
  }

  /**
   * Compute Unity ParticleSystem size scaling factor based on scalingMode:
   *   0 = Hierarchy (worldScale), 1 = Local (localScale), 2 = Shape (1.0 for particle size!)
   */
  function getParticleSizeScale(em, curState) {
    const sm = em.scalingMode != null ? em.scalingMode : 0;
    if (sm === 1) {
      const ls = em.lscale || [1, 1];
      return [Math.abs(ls[0]), Math.abs(ls[1])];
    }
    if (sm === 2) {
      return [1, 1];
    }
    return [Math.abs(curState.sx), Math.abs(curState.sy)];
  }

  /**
   * Active VFX Playback Instance driven directly by a parsed Unity ef_ff6_* v2 prefab.
   * Uses 1:1 Unity units (VFX_SCALE = 360 / 256 = 1.40625 canvas px per Unity pixel-unit).
   */
  class VfxInstance {
    constructor(prefab, anchors, opts) {
      this.prefab = prefab;
      this.anchors = (anchors || []).map((a) => ({
        x: a.x, y: a.y, w: a.w || 56, h: a.h || 56,
      }));
      this.opts = opts || {};
      this.casterAnchor = this.opts.casterAnchor || null;
      this.age = 0;
      this.particles = [];
      // Allow up to 6.5s for full Esper animations (Ifrit Hellfire = 5.7s, Bahamut = 4.5s, Ultima = 3.67s)
      const rawDur = prefab ? (prefab.duration || 1.2) : 0.9;
      this.duration = Math.min(6.6, Math.max(0.65, rawDur));
      this.tintFallback = this.opts.fallbackColor || '#7dd3fc';
      this.isWorldEffect = !!(prefab && (
        prefab.usageType === 1 ||
        (prefab.name && (prefab.name.includes('_esp') || prefab.name.includes('ultima') || prefab.name.includes('meteor')))
      ));
      this.emitterStates = [];
      this.spriteStates = [];

      if (prefab && ((prefab.emitters && prefab.emitters.length) || (prefab.sprites && prefab.sprites.length))) {
        const emitters = (prefab.emitters || []).slice(0, 42);
        for (const em of emitters) {
          const usage = em.usage != null ? em.usage : (prefab.usageType || 4);
          const posType = em.posType != null ? em.posType : (prefab.positionType || 5);
          const itemAnchors = resolveAnchorsForItem(usage, posType, this.anchors, this.casterAnchor);
          for (const anc of itemAnchors) {
            const initSt = evalNodeState(em, 0);
            this.emitterStates.push({
              em,
              anchor: anc,
              curState: initSt,
              wasActive: initSt.active,
              playClock: 0,
              rateAcc: 0,
              burstFired: (em.bursts || []).map(() => 0),
            });
          }
        }

        for (const sp of (prefab.sprites || [])) {
          const usage = sp.usage != null ? sp.usage : (prefab.usageType || 1);
          const posType = sp.posType != null ? sp.posType : (prefab.positionType || 5);
          const itemAnchors = resolveAnchorsForItem(usage, posType, this.anchors, this.casterAnchor);
          for (const anc of itemAnchors) {
            this.spriteStates.push({ sp, anchor: anc });
          }
        }
      } else {
        this._spawnFallbackParticles(this.anchors);
      }
    }

    _spawnFallbackParticles(anchors) {
      const col = this.tintFallback;
      (anchors.length ? anchors : [{ x: WORLD_ORIGIN.x, y: WORLD_ORIGIN.y }]).forEach((a) => {
        for (let i = 0; i < 20; i++) {
          const ang = (Math.PI * 2 * i) / 20 + Math.random() * 0.3;
          const spd = 30 + Math.random() * 75;
          this.particles.push({
            simSpace: 1, st: null,
            x: a.x + (Math.random() - 0.5) * 14,
            y: a.y + (Math.random() - 0.5) * 14,
            vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 20,
            grav: 0, age: 0, life: 0.4 + Math.random() * 0.3,
            w: 6 + Math.random() * 8, h: 6 + Math.random() * 8,
            rot: 0, vrot: 0, pivot: [0, 0], flip: [0, 0],
            renderMode: 0, lenScale: 2, velScale: 0,
            color: i % 3 === 0 ? [1, 1, 1, 1] : null,
            hex: i % 3 === 0 ? '#ffffff' : col,
            tex: '', additive: true, baseToAlpha: false,
            uv: null, grad: null, sizeCurve: null, sizeCurveY: null,
            camType: 0, order: 0,
          });
        }
      });
    }

    _spawnFromEmitter(st) {
      if (this.particles.length >= 340) return;
      const em = st.em;
      const cur = st.curState;
      const simSpace = em.simSpace != null ? em.simSpace : 0; // 0=Local, 1=World
      const shp = em.shape || {};
      const stype = shp.type != null ? shp.type : -1;
      const shPos = shp.pos || [0, 0];
      const shSc = shp.sc || [1, 1];
      const rad = shp.rad != null ? shp.rad : 0.5;

      const ea = em.emitAxis || [0, 1];
      const baseAng = Math.atan2(ea[1], ea[0]); // Default +Y -> +pi/2

      // Local-space offset & direction (Unity Y-up!)
      let lx = shPos[0] || 0;
      let ly = shPos[1] || 0;
      let dirX = ea[0], dirY = ea[1];

      if (stype === 0 || stype === 2 || stype === 10) {
        // Sphere / Hemisphere / Circle
        const ang = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * rad;
        lx += Math.cos(ang) * r * (shSc[0] || 1);
        ly += Math.sin(ang) * r * (shSc[1] || 1);
        dirX = Math.cos(ang);
        dirY = Math.sin(ang);
      } else if (stype === 5 || stype === 15) {
        // Box / BoxShell
        lx += (Math.random() - 0.5) * (shSc[0] || 1);
        ly += (Math.random() - 0.5) * (shSc[1] || 1);
        dirX = ea[0] + (Math.random() - 0.5) * 0.3;
        dirY = ea[1];
      } else if (stype === 4 || stype === 8) {
        // Cone / ConeVolume along emitter's 3D-projected emitAxis!
        const coneRad = ((shp.ang != null ? shp.ang : 25) * Math.PI) / 180;
        const spread = (Math.random() - 0.5) * 2 * coneRad;
        const ang = baseAng + spread;
        const r = (Math.random() * 2 - 1) * rad;
        // Spread start radius perpendicular to emitAxis
        lx += -ea[1] * r * (shSc[0] || 1);
        ly += ea[0] * r * (shSc[1] || 1);
        dirX = Math.cos(ang);
        dirY = Math.sin(ang);
      } else if (stype === 12) {
        // Edge
        lx += (Math.random() * 2 - 1) * rad * (shSc[0] || 1);
        dirX = ea[0]; dirY = ea[1];
      } else {
        // Shape disabled (-1): spawn directly at emitter origin!
        dirX = ea[0]; dirY = ea[1];
      }

      const spd = randRange(em.speed[0], em.speed[1]);
      const ev = em.vel || [0, 0, 0];
      const lvx = dirX * spd + ev[0];
      const lvy = dirY * spd + ev[1];

      const life = Math.max(0.08, Math.min(4.0, randRange(em.life[0], em.life[1])));
      const sxRange = em.sizeX || em.size || [1, 1];
      const syRange = em.sizeY || sxRange;
      const baseSzX = randRange(sxRange[0], sxRange[1]);
      const baseSzY = (em.sizeY && (em.sizeY[0] !== sxRange[0] || em.sizeY[1] !== sxRange[1]))
        ? randRange(syRange[0], syRange[1])
        : baseSzX;

      const mat = em.mat || {};
      const mcol = mat.color || [1, 1, 1, 1];
      const pcol = em.color || [1, 1, 1, 1];
      const combinedColor = [
        pcol[0] * mcol[0],
        pcol[1] * mcol[1],
        pcol[2] * mcol[2],
        pcol[3] * mcol[3],
      ];

      const initRotDeg = randRange(em.rotZ[0], em.rotZ[1]);
      const p = {
        simSpace,
        st,
        age: 0,
        life,
        grav: (em.grav || 0) * -9.81, // Unity Y-up gravity (units/s^2)
        // Unity ParticleSystem.startRotation is clockwise when viewed from camera (+Z into screen) == Canvas +rad!
        rot: (initRotDeg * Math.PI) / 180,
        pivot: em.pivot || [0, 0],
        flip: em.flip || [0, 0],
        renderMode: em.renderMode || 0,
        lenScale: em.lenScale != null ? em.lenScale : 2.0,
        velScale: em.velScale || 0.0,
        color: combinedColor,
        tex: mat.tex || '',
        additive: mat.additive !== false,
        baseToAlpha: !!mat.baseToAlpha,
        uv: em.uv || null,
        grad: em.grad || null,
        sizeCurve: em.sizeCurve || null,
        sizeCurveY: em.sizeCurveY || null,
        camType: em.camType != null ? em.camType : 0,
        order: em.order || 0,
      };

      if (simSpace === 0) {
        // LOCAL simulation space: store in local Unity units; live-transformed by st.curState at draw!
        p.lx = lx;
        p.ly = ly;
        p.lvx = lvx;
        p.lvy = lvy;
        p.lw = baseSzX;
        p.lh = baseSzY;
      } else {
        // WORLD simulation space: bake emitter's current world Transform at spawn moment!
        const radRot = (cur.rot * Math.PI) / 180;
        const c = Math.cos(radRot), s = Math.sin(radRot);
        const sx = cur.sx, sy = cur.sy;
        const slx = lx * sx, sly = ly * sy;
        const wx = cur.x + (slx * c - sly * s);
        const wy = cur.y + (slx * s + sly * c);
        const [msx, msy] = getParticleSizeScale(em, cur);
        const svx = lvx * msx, svy = lvy * msy;
        const wvx = svx * c - svy * s;
        const wvy = svx * s + svy * c;
        p.x = st.anchor.x + wx * VFX_SCALE;
        p.y = st.anchor.y - wy * VFX_SCALE;
        p.vx = wvx * VFX_SCALE;
        p.vy = -wvy * VFX_SCALE;
        p.w = baseSzX * msx * VFX_SCALE;
        p.h = baseSzY * msy * VFX_SCALE;
        p.rot += (-cur.rot * Math.PI) / 180;
      }

      this.particles.push(p);
    }

    update(dt) {
      this.age += dt;

      for (const st of this.emitterStates) {
        const em = st.em;
        const cur = evalNodeState(em, this.age);
        st.curState = cur;

        if (!cur.active) {
          st.wasActive = false;
          continue;
        }
        // When an AnimationClip activates a previously inactive GO (e.g., Ultima Scale_Root / Screen,
        // Ifrit screen_fire), playOnAwake restarts its local ParticleSystem clock!
        if (!st.wasActive) {
          st.wasActive = true;
          st.playClock = 0;
          st.rateAcc = 0;
          st.burstFired = (em.bursts || []).map(() => 0);
        }

        const localT = st.playClock - (em.delay || 0);
        st.playClock += dt;
        if (localT < 0) continue;

        // Bursts
        if (em.bursts && em.bursts.length) {
          em.bursts.forEach((b, bi) => {
            const [bt, cnt, cycles, interval] = b;
            const maxCyc = Math.max(1, Math.min(cycles || 1, 6));
            while (st.burstFired[bi] < maxCyc) {
              const triggerT = bt + st.burstFired[bi] * Math.max(0.01, interval || 0.05);
              if (localT >= triggerT) {
                st.burstFired[bi]++;
                const spawnCnt = Math.min(24, Math.max(1, cnt));
                for (let k = 0; k < spawnCnt; k++) this._spawnFromEmitter(st);
              } else {
                break;
              }
            }
          });
        }

        // Rate over time
        if (em.rate > 0 && (em.loop || localT <= Math.min(4.5, em.dur || 1.0))) {
          const cappedRate = Math.min(45, em.rate);
          st.rateAcc += cappedRate * dt;
          while (st.rateAcc >= 1.0) {
            st.rateAcc -= 1.0;
            this._spawnFromEmitter(st);
          }
        }
      }

      // Advance particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.age += dt;
        if (p.age >= p.life) {
          this.particles.splice(i, 1);
          continue;
        }
        if (p.simSpace === 0) {
          p.lvy += p.grav * dt;
          p.lx += p.lvx * dt;
          p.ly += p.lvy * dt;
        } else {
          p.vy += (-p.grav) * VFX_SCALE * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        }
      }
    }

    isDone() {
      return this.age >= this.duration && this.particles.length === 0;
    }

    _drawLayer(ctx, wantBack) {
      ctx.save();
      // Clip cleanly to the 640x272 Battle Stage so full-screen 600x400 flashes never spill onto bottom HUD!
      ctx.beginPath();
      ctx.rect(0, 0, STAGE_W, STAGE_H);
      ctx.clip();

      // 1. Subtle screen atmosphere dim on back layer for World-space Espers/Ultima
      if (wantBack && this.isWorldEffect && this.age < this.duration) {
        const env = Math.sin(Math.min(1, this.age / this.duration) * Math.PI);
        ctx.fillStyle = `rgba(4, 8, 28, ${(0.38 * env).toFixed(3)})`;
        ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      }

      const drawSprites = (filterCam4) => {
        for (const sst of this.spriteStates) {
          const sp = sst.sp;
          const isBack = sp.camType === 3;
          if (isBack !== wantBack) continue;
          if (!wantBack && ((sp.camType === 4) !== filterCam4)) continue;
          if (!sp.tex) continue;

          const cur = evalNodeState(sp, this.age);
          if (!cur.active) continue;

          const im = loadImage(sp.tex);
          if (!im || !im.complete || !im.naturalWidth) continue;

          let rect = sp.rect || [0, 0, im.naturalWidth, im.naturalHeight];
          if (sp.anim && sp.anim.sprite && sp.anim.rects) {
            const ri = sampleStepTrack(sp.anim.sprite, Math.min(this.age, sp.anim.dur || this.age), 0);
            if (sp.anim.rects[ri]) rect = sp.anim.rects[ri];
          }

          const ppu = sp.ppu || 1.0;
          const piv = sp.pivot || [0.5, 0.5];
          const col = sp.color || [1, 1, 1, 1];
          const alpha = Math.max(0, Math.min(1, col[3] * cur.alpha));
          if (alpha <= 0.01) continue;

          const w = (rect[2] / ppu) * Math.abs(cur.sx) * VFX_SCALE;
          const h = (rect[3] / ppu) * Math.abs(cur.sy) * VFX_SCALE;
          if (w < 0.5 || h < 0.5) continue;

          const cx = sst.anchor.x + cur.x * VFX_SCALE;
          const cy = sst.anchor.y - cur.y * VFX_SCALE;

          // Unity Sprite.m_Rect.y is measured from the BOTTOM of the texture!
          const sx = Math.max(0, Math.min(im.naturalWidth - 1, rect[0]));
          const sw = Math.max(1, Math.min(im.naturalWidth - sx, rect[2]));
          const sh = Math.max(1, Math.min(im.naturalHeight, rect[3]));
          const sy = Math.max(0, im.naturalHeight - (rect[1] + sh));

          ctx.save();
          ctx.globalAlpha = alpha;
          if (sp.additive) ctx.globalCompositeOperation = 'lighter';
          ctx.translate(Math.round(cx), Math.round(cy));
          if (cur.rot) ctx.rotate((-cur.rot * Math.PI) / 180);
          if (cur.sx < 0 || cur.sy < 0) ctx.scale(cur.sx < 0 ? -1 : 1, cur.sy < 0 ? -1 : 1);

          const drawX = Math.round(-w * piv[0]);
          const drawY = Math.round(-h * (1 - piv[1]));
          ctx.drawImage(im, sx, sy, sw, sh, drawX, drawY, Math.round(w), Math.round(h));
          ctx.restore();
        }
      };

      // 2. Render non-foreground SpriteRenderers before particles
      drawSprites(false);

      // 3. Render ParticleSystem particles belonging to this camera layer
      for (const p of this.particles) {
        const isBack = p.camType === 3;
        if (isBack !== wantBack) continue;

        const u = Math.min(1, p.age / p.life);
        const szMultX = Math.max(0.01, sampleCurve(p.sizeCurve, u, 1.0));
        const szMultY = Math.max(0.01, sampleCurve(p.sizeCurveY || p.sizeCurve, u, szMultX));

        let px, py, curW, curH, rotRad, emAlpha = 1.0, vdx = 0, vdy = 0;

        if (p.simSpace === 0 && p.st) {
          const cur = p.st.curState;
          if (!cur.active) continue;
          emAlpha = cur.alpha;
          const [msx, msy] = getParticleSizeScale(p.st.em, cur);
          const rad = (cur.rot * Math.PI) / 180;
          const c = Math.cos(rad), s = Math.sin(rad);
          const slx = p.lx * cur.sx;
          const sly = p.ly * cur.sy;
          const wx = cur.x + (slx * c - sly * s);
          const wy = cur.y + (slx * s + sly * c);
          px = p.st.anchor.x + wx * VFX_SCALE;
          py = p.st.anchor.y - wy * VFX_SCALE;
          curW = p.lw * msx * VFX_SCALE * szMultX;
          curH = p.lh * msy * VFX_SCALE * szMultY;
          // Camera-facing Billboards (renderMode === 0) stay upright and only apply startRotation!
          rotRad = p.renderMode === 0 ? p.rot : (p.rot + (-cur.rot * Math.PI) / 180);
          const svx = p.lvx * msx, svy = p.lvy * msy;
          vdx = (svx * c - svy * s) * VFX_SCALE;
          vdy = -(svx * s + svy * c) * VFX_SCALE;
        } else {
          px = p.x;
          py = p.y;
          curW = p.w * szMultX;
          curH = p.h * szMultY;
          rotRad = p.rot;
          vdx = p.vx;
          vdy = p.vy;
        }

        if (curW < 0.8 || curH < 0.8) continue;

        if (!p.tex) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = Math.max(0, (1 - u) * 0.85 * emAlpha);
          ctx.fillStyle = p.hex || this.tintFallback;
          ctx.beginPath();
          ctx.arc(px, py, Math.max(1.5, curW * 0.35), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          continue;
        }

        const rgba = sampleGradient(p.grad, u, p.color || [1, 1, 1, 1]);
        const autoFade = (p.grad && p.grad.a && p.grad.a.length) ? 1.0 : Math.sin(u * Math.PI);
        const alpha = Math.max(0, Math.min(1, rgba[3] * autoFade * emAlpha));
        if (alpha <= 0.01) continue;

        const tc = getTintedCanvas(p.tex, rgba[0], rgba[1], rgba[2], p.baseToAlpha, p.additive);
        if (!tc) continue;

        // StretchedBillboard (renderMode === 1): align to velocity vector & stretch along motion axis
        if (p.renderMode === 1) {
          const spdPx = Math.hypot(vdx, vdy);
          if (spdPx > 1) {
            rotRad = Math.atan2(vdy, vdx);
            const stretch = Math.max(1.0, (p.lenScale || 2.0) + spdPx * (p.velScale || 0) * 0.015);
            curW = curW * stretch;
          }
        }

        ctx.save();
        ctx.globalAlpha = alpha;
        if (p.additive) ctx.globalCompositeOperation = 'lighter';
        ctx.translate(Math.round(px), Math.round(py));
        if (rotRad) ctx.rotate(rotRad);
        const fx = (p.flip && p.flip[0] > 0.5) ? -1 : 1;
        const fy = (p.flip && p.flip[1] > 0.5) ? -1 : 1;
        if (fx < 0 || fy < 0) ctx.scale(fx, fy);

        // Unity ParticleSystemRenderer.m_Pivot: pivot.y = +0.5 shifts quad UP (Canvas -Y) by 0.5*H!
        const pvx = (p.pivot && p.pivot[0]) || 0;
        const pvy = (p.pivot && p.pivot[1]) || 0;
        const drawX = -curW * 0.5 + pvx * curW;
        const drawY = -curH * 0.5 - pvy * curH;

        if (p.uv && (p.uv[0] > 1 || p.uv[1] > 1)) {
          const [tx, ty] = p.uv;
          const total = tx * ty;
          const fi = Math.min(total - 1, Math.floor(u * total));
          const colIdx = fi % tx;
          const rowIdx = Math.floor(fi / tx);
          const cw = tc.width / tx;
          const ch = tc.height / ty;
          ctx.drawImage(tc, colIdx * cw, rowIdx * ch, cw, ch, drawX, drawY, curW, curH);
        } else {
          ctx.drawImage(tc, drawX, drawY, curW, curH);
        }
        ctx.restore();
      }

      // 4. Render foreground CameraEffect4 Esper sprites (Ifrit, Bahamut, Shiva, Odin) crisp ON TOP of aura/beams!
      if (!wantBack) drawSprites(true);

      ctx.restore();
    }

    /** Draw back-camera (camType === 3) effects behind units (ground circles, Ultima dome, back spheres). */
    drawBack(ctx) {
      this._drawLayer(ctx, true);
    }

    /** Draw front-camera (camType !== 3) effects in front of units (Fire, Cure, Thunder, Esper sprites). */
    drawFront(ctx) {
      this._drawLayer(ctx, false);
    }

    /** Convenience: draw both layers together if caller does not split back/front. */
    draw(ctx) {
      this._drawLayer(ctx, true);
      this._drawLayer(ctx, false);
    }
  }

  /**
   * Draw authentic FF6 Pixel Remaster Damage Number (8x10 px digits & 18x10 MISS at exact BATTLE_SCALE!).
   */
  function drawDamagePopup(ctx, popup) {
    const a = popup.age - (popup.delay || 0);
    if (a < 0) return;

    ctx.save();
    const x = Math.round(popup.x);
    const y = Math.round(popup.y);
    const alpha = a > 1.05 ? Math.max(0, 1 - (a - 1.05) / 0.35) : 1;
    ctx.globalAlpha = alpha;

    const text = String(popup.text || '');
    if (text === 'MISS' && MISS_IMG && MISS_IMG.complete && MISS_IMG.naturalWidth > 0) {
      const w = Math.round(MISS_IMG.naturalWidth * BATTLE_SCALE);
      const h = Math.round(MISS_IMG.naturalHeight * BATTLE_SCALE);
      ctx.drawImage(MISS_IMG, Math.round(x - w / 2), Math.round(y - h / 2), w, h);
      ctx.restore();
      return;
    }

    const digitsOnly = text.replace(/^\+/, '');
    const allDigits = /^\d+$/.test(digitsOnly) && DIGIT_IMGS[0] && DIGIT_IMGS[0].complete && DIGIT_IMGS[0].naturalWidth > 0;

    if (allDigits) {
      // Authentic 8x10 pixel art scaled by BATTLE_SCALE (1.667x -> 13x17px normal, 2.0x -> 16x20px crit!)
      const scale = popup.crit ? BATTLE_SCALE * 1.2 : BATTLE_SCALE;
      const digitW = Math.round(DIGIT_IMGS[0].naturalWidth * scale);
      const digitH = Math.round(DIGIT_IMGS[0].naturalHeight * scale);
      const spacing = Math.round(digitW * 0.92);
      const totalW = spacing * (digitsOnly.length - 1) + digitW;
      const startX = Math.round(x - totalW / 2);

      if (popup.heal) {
        ctx.filter = 'sepia(1) saturate(5) hue-rotate(85deg) brightness(1.25)';
      } else if (popup.crit) {
        ctx.filter = 'sepia(1) saturate(6) hue-rotate(8deg) brightness(1.35)';
      } else if (popup.resType === 'weak') {
        ctx.filter = 'sepia(1) saturate(4) hue-rotate(340deg) brightness(1.25)';
      }

      for (let i = 0; i < digitsOnly.length; i++) {
        const d = digitsOnly.charCodeAt(i) - 48;
        const im = DIGIT_IMGS[d];
        if (im && im.complete) {
          const waveY = a < 0.32 ? Math.sin(Math.min(1, Math.max(0, (a - i * 0.035) / 0.24)) * Math.PI) * -9 : 0;
          ctx.drawImage(im, startX + i * spacing, Math.round(y - digitH / 2 + waveY), digitW, digitH);
        }
      }
      ctx.filter = 'none';
    } else {
      ctx.font = '900 15px "Malgun Gothic", "Consolas", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#040814';
      ctx.strokeText(text, x, y);
      ctx.fillStyle = popup.color || '#fde047';
      ctx.fillText(text, x, y);
    }

    if (popup.sub) {
      ctx.font = '800 11px "Malgun Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#040814';
      ctx.strokeText(popup.sub, x, y - 16);
      ctx.fillStyle = popup.heal ? '#86efac' : '#fde047';
      ctx.fillText(popup.sub, x, y - 16);
    }

    ctx.restore();
  }

  // Draw authentic FF6 Weapon Swing arc (32x32 px sprite at exact BATTLE_SCALE!)
  function drawWeaponSwing(ctx, x, y, weaponSpriteRel, progress) {
    if (!weaponSpriteRel || progress < 0 || progress > 1) return;
    const im = loadImage(weaponSpriteRel);
    if (!im || !im.complete || !im.naturalWidth) return;
    ctx.save();
    ctx.translate(Math.round(x - 16), Math.round(y - 2));
    const ang = lerp(0.95, -1.65, progress);
    ctx.rotate(ang);
    const w = Math.round(im.naturalWidth * BATTLE_SCALE);
    const h = Math.round(im.naturalHeight * BATTLE_SCALE);
    ctx.drawImage(im, Math.round(-w * 0.85), Math.round(-h * 0.5), w, h);
    ctx.restore();
  }

  /**
   * Draw authentic FF6 Pixel Remaster white gloved cursor hand (UI_Common_Cursor01.png)
   */
  function drawCursor(ctx, x, y, bobT) {
    const bx = Math.round(x + Math.sin(bobT * 10) * 2.5);
    const by = Math.round(y);
    if (CURSOR_IMG && CURSOR_IMG.complete && CURSOR_IMG.naturalWidth > 0) {
      ctx.drawImage(CURSOR_IMG, bx, by - 10, 22, 18);
    } else {
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx, by - 6); ctx.lineTo(bx + 14, by); ctx.lineTo(bx, by + 6);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  /**
   * Draw FF6 authentic red-scanline pixel dissolve for dying enemies/bosses
   */
  function drawDissolvingMonster(ctx, img, dx, dy, dw, dh, progress, isBoss) {
    if (!img || !img.complete || !img.naturalWidth) return;
    ctx.save();
    const strips = isBoss ? 28 : 16;
    const sh = img.naturalHeight / strips;
    const dhStrip = dh / strips;
    ctx.filter = `sepia(1) saturate(8) hue-rotate(-35deg) brightness(${1.3 + progress * 0.8})`;
    for (let i = 0; i < strips; i++) {
      const thr = ((i * 7 + (i % 3) * 5) % strips) / strips;
      const localA = Math.max(0, 1 - Math.max(0, progress * 1.4 - thr * 0.55));
      if (localA <= 0.02) continue;
      ctx.globalAlpha = localA;
      const jitterX = (i % 2 === 0 ? 1 : -1) * progress * (isBoss ? 14 : 7);
      ctx.drawImage(
        img,
        0, i * sh, img.naturalWidth, sh,
        Math.round(dx + jitterX), Math.round(dy + i * dhStrip),
        Math.round(dw), Math.ceil(dhStrip)
      );
    }
    ctx.filter = 'none';
    ctx.restore();
  }

  /**
   * Draw authentic FF6 status ailment & buff visual overlays directly on units
   */
  function drawStatusOverlays(ctx, unit, tSec, F) {
    if (!unit || unit.hp <= 0 || !unit.conds || unit.conds.size === 0 || !F) return;
    const x = unit.x;
    const y = unit.y;
    ctx.save();

    if (unit.conds.has(F.COND.POISON)) {
      const im = COND_IMGS.poison;
      for (let i = 0; i < 3; i++) {
        const phase = (tSec * 1.4 + i * 0.33) % 1;
        const bx = x + Math.sin(tSec * 4 + i * 2) * 10;
        const by = y + 4 - phase * 28;
        ctx.globalAlpha = Math.sin(phase * Math.PI);
        if (im && im.complete && im.naturalWidth > 0) {
          ctx.drawImage(im, Math.round(bx - 7), Math.round(by - 7), 14, 14);
        } else {
          ctx.fillStyle = '#c084fc';
          ctx.beginPath(); ctx.arc(bx, by, 3.5, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    if (unit.conds.has(F.COND.BLIND)) {
      const im = COND_IMGS.blind;
      if (im && im.complete && im.naturalWidth > 0) {
        ctx.globalAlpha = 0.85;
        ctx.drawImage(im, Math.round(x - 10), Math.round(y - 20), 20, 14);
        ctx.globalAlpha = 1;
      }
    }

    if (unit.conds.has(F.COND.SLEEP)) {
      const lift = (tSec * 14) % 14;
      ctx.font = '800 11px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3; ctx.strokeStyle = '#050814';
      ctx.fillStyle = '#93c5fd';
      ctx.strokeText('Zzz', x + 10, y - 16 - lift * 0.5);
      ctx.fillText('Zzz', x + 10, y - 16 - lift * 0.5);
    }

    if (unit.conds.has(F.COND.CONFUSE)) {
      for (let i = 0; i < 3; i++) {
        const ang = tSec * 5 + (i * Math.PI * 2) / 3;
        const sx = x + Math.cos(ang) * 13;
        const sy = y - 20 + Math.sin(ang) * 4;
        ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#ffffff';
        ctx.fillRect(Math.round(sx - 2), Math.round(sy - 2), 4, 4);
      }
    }

    if (unit.conds.has(F.COND.STOP) || unit.conds.has(F.COND.FREEZE)) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 1.5;
      ctx.fillRect(Math.round(x - 18), Math.round(y - 24), 36, 44);
      ctx.strokeRect(Math.round(x - 18), Math.round(y - 24), 36, 44);
    }

    if (unit.conds.has(F.COND.PROTECT) || unit.conds.has(F.COND.SHELL)) {
      ctx.strokeStyle = unit.conds.has(F.COND.PROTECT) ? 'rgba(96, 165, 250, 0.7)' : 'rgba(52, 211, 153, 0.7)';
      ctx.lineWidth = 1.5;
      const r = 20 + Math.sin(tSec * 6) * 2;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 1.1, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (unit.conds.has(F.COND.REGEN)) {
      const p = (tSec * 1.6) % 1;
      ctx.fillStyle = '#4ade80';
      ctx.globalAlpha = Math.sin(p * Math.PI);
      ctx.fillRect(Math.round(x + Math.sin(tSec * 7) * 12), Math.round(y + 12 - p * 32), 3, 3);
      ctx.globalAlpha = 1;
    }

    if (unit.conds.has(F.COND.DOOM)) {
      const rem = Math.max(0, Math.ceil(unit.doomSec != null ? unit.doomSec : 30));
      ctx.font = '900 13px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3; ctx.strokeStyle = '#050814';
      ctx.fillStyle = '#f87171';
      ctx.strokeText(String(rem), x, y - 26);
      ctx.fillText(String(rem), x, y - 26);
    }

    ctx.restore();
  }

  return {
    STAGE_W,
    STAGE_H,
    CANVAS_H,
    BATTLE_SCALE,
    VFX_SCALE,
    WORLD_ORIGIN,
    loadImage,
    loadVfxPrefab,
    drawBattleBackground,
    getUnitSpriteSize,
    applyPositionType,
    VfxInstance,
    drawDamagePopup,
    drawWeaponSwing,
    drawCursor,
    drawDissolvingMonster,
    drawStatusOverlays,
    COND_IMGS,
  };
})();
