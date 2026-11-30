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
  const SHADOW_IMG = loadImage('Chara/Battle/shadow_bt.png');
  const COND_IMGS = {
    poison: loadImage('ConditionEffect/Sprites/Common_Conditon_Effect_Poison.png'),
    blind: loadImage('ConditionEffect/Sprites/Common_Conditon_Effect_Blind.png'),
    venom: loadImage('ConditionEffect/Sprites/Common_Conditon_Effect_Venom.png'),
  };

  // Verified 1:1 IL2CPP MotionType enum -> Chara/Battle/BC_FF6_P*/<frame>.png
  const MOTION_TO_FRAME = Object.freeze({
    0: 'Default_00', 1: 'Default_01', 2: 'Damage_00', 3: 'Down_00', 4: 'Dying_00',
    5: 'LeftAttack_00', 6: 'LeftAttack_00', 7: 'Ready_00', 8: 'RightAttack_00', 9: 'RightAttack_00',
    10: 'SkillReady_01', 11: 'SkillReady_00', 12: 'Win_00', 13: 'HandsUp_00',
    14: 'LeftAttack_00', 15: 'RightAttack_00', 16: 'FingerUp_00', 17: 'FingerUp_00', 18: 'FingerUp_01',
    19: 'HandsUp_00', 20: 'HandsUpB_00', 21: 'Laugh_00', 22: 'Laugh_01', 23: 'Surprise_00',
    24: 'WalkB_00', 25: 'WalkL_00', 26: 'WalkL_01', 27: 'WalkL_02', 28: 'Idle_00', 29: 'Default_02',
    30: 'DamageR_00', 31: 'DyingR_00', 32: 'LeftAttackR_00', 33: 'ReadyR_00', 34: 'WinR_00',
    35: 'WalkB_01', 36: 'WalkB_02', 37: 'WalkR_00', 38: 'WalkR_01', 39: 'WalkR_02', 40: 'IdleR_00',
    44: 'Fall_00',
  });

  // Authentic FF6 per-hero StartAction & Dance choreography Unity prefabs (all 12 unique command heroes!)
  const HERO_START_VFX = Object.freeze({
    2:  'ef_ff6_startactionlock',
    3:  'ef_ff6_startactioncayenne',
    4:  'ef_ff6_startactionshadow',
    5:  'ef_ff6_startactionedgar',
    6:  'ef_ff6_startactionmash',
    7:  'ef_ff6_startactionceles',
    8:  'ef_ff6_startactionstragus',
    9:  'ef_ff6_startactionrelm',
    10: 'ef_ff6_startactionsetzur',
    11: 'ef_ff6_startactionmog',
    12: 'ef_ff6_startactiongau',
    13: 'ef_ff6_startactiongogo',
  });

  function getHeroStartVfxName(heroId, cmdKey) {
    if (cmdKey === 'dance') return 'ef_ff6_dance';
    return HERO_START_VFX[heroId] || '';
  }

  /**
   * Draw authentic FF6 Pixel Remaster ground shadow sprite (Chara/Battle/shadow_bt.png)!
   */
  function drawGroundShadow(ctx, x, y, scale) {
    const sc = scale || 1.0;
    if (SHADOW_IMG && SHADOW_IMG.complete && SHADOW_IMG.naturalWidth > 0) {
      const dw = Math.round(SHADOW_IMG.naturalWidth * BATTLE_SCALE * sc);
      const dh = Math.round(SHADOW_IMG.naturalHeight * BATTLE_SCALE * sc);
      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.drawImage(SHADOW_IMG, Math.round(x - dw / 2), Math.round(y - dh / 2), dw, dh);
      ctx.restore();
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.44)';
      ctx.beginPath();
      ctx.ellipse(x, y, Math.round(15 * sc), Math.round(5 * sc), 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /**
   * Draw authentic FF6 Pixel Remaster per-monster ground shadow sprite (Battle/Monster/MN_FF6_*_Shadow.png)!
   * Note: MN_FF6_*_Shadow.png shares the exact same canvas dimensions & pivot as MN_FF6_*_C00.png (drawn at centerY),
   * while the fallback ellipse sits at feetY. Shrinks smoothly when lifted airborne (e.g. Sabin's Suplex!).
   */
  function drawMonsterShadow(ctx, shadowTexRel, x, centerY, feetY, liftPx) {
    const lift = Math.max(0, liftPx || 0);
    const sc = Math.max(0.42, 1 - lift / 260);
    if (shadowTexRel) {
      const sim = loadImage(shadowTexRel);
      if (sim && sim.complete && sim.naturalWidth > 0) {
        const dw = Math.round(sim.naturalWidth * BATTLE_SCALE * sc);
        const dh = Math.round(sim.naturalHeight * BATTLE_SCALE * sc);
        ctx.save();
        ctx.globalAlpha = Math.max(0.28, 0.85 * sc);
        ctx.drawImage(sim, Math.round(x - dw / 2), Math.round(centerY - dh / 2), dw, dh);
        ctx.restore();
        return;
      }
    }
    const ey = feetY != null ? feetY : centerY + 20;
    ctx.save();
    ctx.fillStyle = `rgba(0,0,0,${(0.32 * sc).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(Math.round(x), Math.round(ey), Math.round(24 * sc), Math.round(7 * sc), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /**
   * Draw authentic FF6 Pixel Remaster battle encounter transition (encount_effect.csv: encount_screenscale / encount_boss).
   * Plays a crisp 0.55s radial zoom-swirl + flash curtain as the battle stage reveals!
   */
  function drawEncounterIntro(ctx, elapsed, isBoss) {
    if (elapsed < 0 || elapsed >= 0.55) return;
    const p = elapsed / 0.55;
    const fade = 1 - p * p;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, STAGE_W, STAGE_H);
    ctx.clip();
    // Swirling radial scanlines / speed lines collapsing outward from battle center
    const cx = STAGE_W * 0.5, cy = STAGE_H * 0.5;
    const spokes = isBoss ? 24 : 16;
    ctx.strokeStyle = isBoss ? `rgba(255,90,90,${(fade * 0.65).toFixed(3)})` : `rgba(180,225,255,${(fade * 0.55).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.5, (1 - p) * 7);
    const rotOff = p * (isBoss ? 2.4 : 1.5);
    const rIn = p * 260;
    const rOut = 420;
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2 + rotOff;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
      ctx.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
      ctx.stroke();
    }
    // Opening bright flash curtain fading out
    ctx.fillStyle = isBoss
      ? `rgba(255,210,190,${(Math.max(0, 1 - p * 1.45) * 0.85).toFixed(3)})`
      : `rgba(240,248,255,${(Math.max(0, 1 - p * 1.55) * 0.85).toFixed(3)})`;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    ctx.restore();
  }

  /**
   * Return the authentic Unity Cast Aura prefab name for a given skill category or ability type.
   * Verified from APK bundles: ef_ff6_white (5 emitters), ef_ff6_black (5 emitters), ef_ff6_summon (15 emitters).
   */
  function getCastAuraVfxName(catOrAbType, actionType) {
    if (actionType === 'esper' || catOrAbType === 'esper' || catOrAbType === 9) return 'ef_ff6_summon';
    if (catOrAbType === 'white_magic' || catOrAbType === 1) return 'ef_ff6_white';
    if (catOrAbType === 'black_magic' || catOrAbType === 'effect_magic' || catOrAbType === 'lore'
      || catOrAbType === 2 || catOrAbType === 3 || catOrAbType === 13) return 'ef_ff6_black';
    return '';
  }

  function resolveMoveEndpoint(targetType, curPos, initPos, primaryTarget, endPosT, inj, directPos) {
    let x = curPos.x;
    let y = curPos.y;
    if (targetType === 1 && primaryTarget) {
      const tp = applyPositionType(primaryTarget, endPosT || 5);
      x = tp.x;
      y = tp.y;
    } else if (targetType === 2 && directPos) {
      x = WORLD_ORIGIN.x + (directPos[0] || 0) * VFX_SCALE;
      y = WORLD_ORIGIN.y - (directPos[1] || 0) * VFX_SCALE;
    } else if (targetType === 3 || targetType === 5) {
      x = initPos.x;
      y = initPos.y;
    }
    if (inj) {
      x += (inj[0] || 0) * VFX_SCALE;
      y -= (inj[1] || 0) * VFX_SCALE;
    }
    return { x, y };
  }

  /**
   * Draw authentic FF6 translucent glowing motion afterimage trail (Sabin Phantom Rush / Blitz / Mirage Dive!).
   */
  function drawAfterimageTrail(ctx, trail, img, dw, dh) {
    if (!trail || !trail.length || !img || !img.complete || !img.naturalWidth) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < trail.length; i++) {
      const g = trail[i];
      const frac = Math.max(0, 1 - g.age / Math.max(0.05, g.life));
      if (frac <= 0.04) continue;
      ctx.globalAlpha = frac * Math.min(0.85, (g.alpha || 0.55) * 1.25);
      ctx.filter = 'brightness(1.75) sepia(0.75) saturate(3.2) hue-rotate(165deg)';
      const gsp = g.img && g.img.complete && g.img.naturalWidth ? g.img : img;
      ctx.drawImage(gsp, Math.round(g.x - dw / 2), Math.round(g.y - dh / 2), dw, dh);
    }
    ctx.filter = 'none';
    ctx.restore();
  }

  function normalizeBgPath(rel) {
    if (!rel) return '';
    return rel.replace(/bg_ff6_(\d+)/gi, (_, n) => `BG_FF6_${n}`);
  }

  /**
   * Draw BG_FF6_* (512x256, PPU=1.0) uniformly without aspect distortion, clipped to 640x272 stage.
   * Supports authentic FF6 EffectReactionInspector background choreography:
   *   - bgFx.bgOverrideTex (Mog's 8 Dances dynamic terrain switch!)
   *   - bgFx.raster ({ freq, ampX, ampY, spd, age } SNES horizontal scanline wave distortion, e.g. Ifrit Hellfire!)
   *   - bgFx.bgTint ({ r, g, b, a, mode } e.g. Meteor crimson sky, Firaga/Death/Stop backdrop darken!)
   */
  function drawBattleBackground(ctx, bgImg, bgFx) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, STAGE_W, STAGE_H);
    ctx.clip();

    let useImg = bgImg;
    if (bgFx && bgFx.bgOverrideTex) {
      const ov = loadImage(normalizeBgPath(bgFx.bgOverrideTex));
      if (ov && ov.complete && ov.naturalWidth > 0) useImg = ov;
    }

    if (useImg && useImg.complete && useImg.naturalWidth > 0) {
      const natW = useImg.naturalWidth;
      const natH = useImg.naturalHeight;
      const scale = Math.max(STAGE_W / natW, STAGE_H / natH);
      const dw = Math.round(natW * scale);
      const dh = Math.round(natH * scale);
      const dx = Math.round((STAGE_W - dw) / 2);
      const dy = Math.round(Math.min(0, (STAGE_H - dh) * 0.25));

      if (bgFx && bgFx.raster && bgFx.raster.weight > 0.02) {
        // Authentic SNES Mode-7 / Pixel Remaster horizontal scanline raster wave (e.g. Ifrit Hellfire, Bushido, Blitz!)
        const { freq, ampX, spd, age, weight } = bgFx.raster;
        const stripH = 4;
        const maxShift = Math.min(18, Math.max(1.5, Math.abs(ampX || 3.0) * 1.8)) * weight;
        for (let y = 0; y < STAGE_H; y += stripH) {
          const phase = y * Math.max(0.06, Math.min(0.6, (freq || 0.4) * 0.25)) + age * (spd || 2.0) * 3.8;
          const shiftX = Math.round(Math.sin(phase) * maxShift);
          const srcY = Math.max(0, Math.min(natH - 1, (y - dy) / scale));
          const srcH = Math.min(natH - srcY, stripH / scale);
          ctx.drawImage(useImg, 0, srcY, natW, srcH, dx + shiftX, y, dw, stripH + 0.5);
          // Seamless horizontal edge wrap if shifted
          if (shiftX > 0) {
            ctx.drawImage(useImg, natW - shiftX / scale, srcY, shiftX / scale, srcH, dx, y, shiftX + 1, stripH + 0.5);
          } else if (shiftX < 0) {
            ctx.drawImage(useImg, 0, srcY, -shiftX / scale, srcH, dx + dw + shiftX, y, -shiftX + 1, stripH + 0.5);
          }
        }
      } else {
        ctx.drawImage(useImg, dx, dy, dw, dh);
      }

      // Authentic Background MultiplicationColor / AdditionalColor tint (Meteor crimson sky, Firaga/Death/Stop darken!)
      if (bgFx && bgFx.bgTint && bgFx.bgTint.weight > 0.01) {
        const bt = bgFx.bgTint;
        const w = Math.max(0, Math.min(1, bt.weight));
        if (bt.mode === 'add') {
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = `rgba(${Math.round(bt.r * 255)},${Math.round(bt.g * 255)},${Math.round(bt.b * 255)},${(w * 0.7).toFixed(3)})`;
          ctx.fillRect(0, 0, STAGE_W, STAGE_H);
        } else {
          // Lerp from white (no multiply effect) toward (r,g,b) by weight w
          const mr = Math.round((1 + (bt.r - 1) * w) * 255);
          const mg = Math.round((1 + (bt.g - 1) * w) * 255);
          const mb = Math.round((1 + (bt.b - 1) * w) * 255);
          ctx.globalCompositeOperation = 'multiply';
          ctx.fillStyle = `rgb(${mr},${mg},${mb})`;
          ctx.fillRect(0, 0, STAGE_W, STAGE_H);
        }
        ctx.globalCompositeOperation = 'source-over';
      }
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

  function registerVfxPrefab(vfxName, data) {
    if (!vfxName || !data) return;
    vfxJsonCache.set(String(vfxName).toLowerCase(), data);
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
        if (em.mat && em.mat.maskTex) loadImage(em.mat.maskTex);
      });
      (data.sprites || []).forEach((sp) => {
        if (sp.tex) loadImage(sp.tex);
      });
      (data.trails || []).forEach((tr) => {
        if (tr.mat && tr.mat.tex) loadImage(tr.mat.tex);
      });
      (data.reactions || []).forEach((r) => {
        if (r.bgTex) loadImage(normalizeBgPath(r.bgTex));
        if (r.msTex) loadImage(r.msTex);
        if (r.diceFaces) r.diceFaces.forEach((df) => { if (df.tex) loadImage(df.tex); });
      });
      if (data.audio && window.FF6Audio) {
        window.FF6Audio.preloadSkillAudio(data.audio);
      }
      vfxJsonCache.set(key, data);
      return data;
    } catch (_) {
      vfxJsonCache.set(key, null);
      return null;
    }
  }

  // Create/fetch cached colorized + Square Enix 2-tone luminance gradient ramp + ALPHA_EDGE_ON + SUBTRACT_ON + POLAR_ON + CUTOFF_ON + DISSOLVE_ON + PIXELATE_ON + HDR Emission + Alpha/ColorReduction + _MaskTex alpha mask canvas!
  function getTintedCanvas(relPath, r, g, b, baseToAlpha, additive, gradBlack, gradWhite, maskTexRel, alphaEdge, subtract, fx) {
    const im = loadImage(relPath);
    if (!im || !im.complete || !im.naturalWidth) return null;
    const mim = maskTexRel ? loadImage(maskTexRel) : null;
    const maskReady = !!(mim && mim.complete && mim.naturalWidth > 0);
    const disNoiseRel = (fx && fx.dissolve && fx.dissolve[2]) || '';
    const uvNoiseRel = (fx && fx.noiseFx && fx.noiseFx[5]) || '';
    const noiseTexRel = uvNoiseRel || disNoiseRel;
    const nim = noiseTexRel ? loadImage(noiseTexRel) : null;
    const noiseReady = !!(nim && nim.complete && nim.naturalWidth > 0);
    const qr = Math.min(255, Math.max(0, Math.round((r * 255) / 24) * 24));
    const qg = Math.min(255, Math.max(0, Math.round((g * 255) / 24) * 24));
    const qb = Math.min(255, Math.max(0, Math.round((b * 255) / 24) * 24));
    const hasGrad = !!(gradBlack || gradWhite);
    let gKey = '';
    if (hasGrad) {
      const gb = gradBlack || [0, 0, 0];
      const gw = gradWhite || [1, 1, 1];
      gKey = `|${Math.round(gb[0]*15)},${Math.round(gb[1]*15)},${Math.round(gb[2]*15)}>${Math.round(gw[0]*15)},${Math.round(gw[1]*15)},${Math.round(gw[2]*15)}`;
    }
    let aeKey = '';
    if (alphaEdge && alphaEdge.length >= 5) {
      aeKey = `|ae:${Math.round(alphaEdge[0]*15)},${Math.round(alphaEdge[1]*15)},${Math.round(alphaEdge[2]*15)},${Math.round(alphaEdge[3]*10)},${Math.round(alphaEdge[4]*10)}`;
    }
    let fxKey = '';
    const isPolar = !!(fx && fx.polar);
    const polPhX = isPolar ? Math.floor((((fx.scrollPhaseX || 0) % 1) + 1) % 1 * 8) : 0;
    const polPhY = isPolar ? Math.floor((((fx.scrollPhaseY || 0) % 1) + 1) % 1 * 8) : 0;
    const cutThr = (fx && fx.cutoff > 0.02) ? fx.cutoff : 0;
    const hasDis = !!(fx && fx.dissolve);
    const disStep = hasDis ? Math.max(0, Math.min(5, Math.floor((fx.dissolveProg || 0) * 6))) : 0;
    const pixSc = (fx && fx.pixelate >= 4) ? fx.pixelate : 0;
    const hdrEm = (fx && fx.em) ? fx.em : null;
    const redLv = (fx && fx.reduce) ? fx.reduce : null;
    const mScrX = (fx && fx.maskScrollX) ? Math.floor((((fx.maskScrollX) % 1) + 1) % 1 * 6) : 0;
    const mScrY = (fx && fx.maskScrollY) ? Math.floor((((fx.maskScrollY) % 1) + 1) % 1 * 6) : 0;
    const hasUvNoise = !!(fx && fx.noiseFx);
    const nPhX = hasUvNoise ? Math.floor((((fx.noisePhaseX || 0) % 1) + 1) % 1 * 6) : 0;
    const nPhY = hasUvNoise ? Math.floor((((fx.noisePhaseY || 0) % 1) + 1) % 1 * 6) : 0;
    if (isPolar || cutThr || hasDis || pixSc || hdrEm || redLv || mScrX || mScrY || hasUvNoise) {
      fxKey = `|fx:${isPolar ? `p${Math.round((fx.tileX||1)*2)},${Math.round((fx.tileY||1)*2)},${polPhX},${polPhY}` : ''}` +
        `${cutThr ? `c${Math.round(cutThr*20)}` : ''}${hasDis ? `d${disStep}${noiseReady ? 'n' : ''}` : ''}` +
        `${pixSc ? `x${pixSc}` : ''}${hdrEm ? `e${Math.round(hdrEm[0]*4)},${Math.round(hdrEm[1]*4)}` : ''}` +
        `${redLv ? `r${redLv[0]},${redLv[1]}` : ''}${(mScrX || mScrY) ? `ms${mScrX},${mScrY}` : ''}` +
        `${hasUvNoise ? `nf${Math.round(Math.abs(fx.noiseFx[0])*10)},${nPhX},${nPhY}${noiseReady ? 't' : ''}` : ''}`;
    }
    const sKey = subtract ? '|s:1' : '';
    const mKey = maskReady ? `|m:${maskTexRel}` : '';
    const key = `${relPath}|${qr},${qg},${qb}|${baseToAlpha ? 1 : 0}|${additive ? 1 : 0}${gKey}${aeKey}${sKey}${mKey}${fxKey}`;
    if (tintedCache.has(key)) return tintedCache.get(key);

    if (tintedCache.size > 720) {
      const firstKey = tintedCache.keys().next().value;
      tintedCache.delete(firstKey);
    }

    const srcW = im.naturalWidth;
    const srcH = im.naturalHeight;
    const w = isPolar ? Math.min(srcW, 96) : srcW;
    const h = isPolar ? Math.min(srcH, 96) : srcH;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const cctx = c.getContext('2d');
    cctx.drawImage(im, 0, 0, w, h);

    try {
      let idata = cctx.getImageData(0, 0, w, h);
      let px = idata.data;

      // Schema v8: POLAR_ON UV warp (Cartesian -> Polar ring/starburst/vortex on Protect, Haste, Grand Delta, Southern Cross, Meteor, Prismatic Flash!)
      if (isPolar) {
        const srcCopy = new Uint8ClampedArray(px);
        const tX = Math.max(0.5, Math.min(24, (fx && fx.tileX) || 1));
        const tY = Math.max(0.5, Math.min(12, (fx && fx.tileY) || 1));
        const pOffX = polPhX / 8;
        const pOffY = polPhY / 8;
        const inv2Pi = 1 / (Math.PI * 2);
        for (let oy = 0; oy < h; oy++) {
          const ny = (oy + 0.5) / h - 0.5;
          for (let ox = 0; ox < w; ox++) {
            const nx = (ox + 0.5) / w - 0.5;
            const rad = Math.hypot(nx, ny) * 2.0;
            const di = (oy * w + ox) * 4;
            if (rad >= 1.0) {
              px[di] = 0; px[di + 1] = 0; px[di + 2] = 0; px[di + 3] = 0;
              continue;
            }
            const theta = Math.atan2(ny, nx) * inv2Pi + 0.5;
            const u = (((theta * tX + pOffX) % 1) + 1) % 1;
            const v = (((rad * tY - pOffY) % 1) + 1) % 1;
            const sx = Math.min(w - 1, Math.floor(u * w));
            const sy = Math.min(h - 1, Math.floor(v * h));
            const si = (sy * w + sx) * 4;
            const edgeFade = rad > 0.84 ? (1 - rad) / 0.16 : 1.0;
            px[di] = srcCopy[si];
            px[di + 1] = srcCopy[si + 1];
            px[di + 2] = srcCopy[si + 2];
            px[di + 3] = Math.round(srcCopy[si + 3] * edgeFade);
          }
        }
      } else if (pixSc >= 4 && pixSc < w) {
        // Schema v8: PIXELATE_ON retro SNES pixel-art block quantization (Quake, Flood, Death, EspHellfire!)
        const srcCopy = new Uint8ClampedArray(px);
        const step = Math.max(2, Math.round(w / pixSc));
        for (let oy = 0; oy < h; oy++) {
          const sy = Math.min(h - 1, Math.floor(oy / step) * step);
          for (let ox = 0; ox < w; ox++) {
            const sx = Math.min(w - 1, Math.floor(ox / step) * step);
            const si = (sy * w + sx) * 4;
            const di = (oy * w + ox) * 4;
            px[di] = srcCopy[si];
            px[di + 1] = srcCopy[si + 1];
            px[di + 2] = srcCopy[si + 2];
            px[di + 3] = srcCopy[si + 3];
          }
        }
      }

      let maskPx = null;
      if (maskReady) {
        const mc = document.createElement('canvas');
        mc.width = w;
        mc.height = h;
        const mctx = mc.getContext('2d');
        mctx.drawImage(mim, 0, 0, w, h);
        maskPx = mctx.getImageData(0, 0, w, h).data;
      }
      let noisePx = null;
      if ((hasDis || hasUvNoise) && noiseReady) {
        const nc = document.createElement('canvas');
        nc.width = w;
        nc.height = h;
        const nctx = nc.getContext('2d');
        nctx.drawImage(nim, 0, 0, w, h);
        noisePx = nctx.getImageData(0, 0, w, h).data;
      }

      // Schema v9: NOISE_ON UV heat-shimmer / plasma-turbulence displacement (Fire, Hellfire, Blizzaga, Ultima, Southern Cross, Death!)
      if (hasUvNoise) {
        const srcCopy = new Uint8ClampedArray(px);
        const nScale = Math.abs(fx.noiseFx[0] || 0.25);
        const dispPx = Math.min(w * 0.13, Math.max(1.5, nScale * w * 0.08));
        const noffX = Math.round((nPhX / 6) * w);
        const noffY = Math.round((nPhY / 6) * h);
        const ntx = Math.max(1, Math.min(4, Math.round(fx.noiseFx[3] || 1)));
        const nty = Math.max(1, Math.min(4, Math.round(fx.noiseFx[4] || 1)));
        const phaseRad = (nPhX + nPhY) * 1.0472;
        for (let oy = 0; oy < h; oy++) {
          for (let ox = 0; ox < w; ox++) {
            let dx, dy;
            if (noisePx) {
              const nx = ((ox * ntx + noffX) % w + w) % w;
              const ny = ((oy * nty + noffY) % h + h) % h;
              const ni = (ny * w + nx) * 4;
              dx = ((noisePx[ni] - 128) / 128) * dispPx;
              dy = ((noisePx[ni + 1] - 128) / 128) * dispPx;
            } else {
              dx = Math.sin(oy * 0.22 + phaseRad) * dispPx * 0.7;
              dy = Math.cos(ox * 0.22 - phaseRad) * dispPx * 0.7;
            }
            const sx = Math.max(0, Math.min(w - 1, Math.round(ox + dx)));
            const sy = Math.max(0, Math.min(h - 1, Math.round(oy + dy)));
            const si = (sy * w + sx) * 4;
            const di = (oy * w + ox) * 4;
            px[di] = srcCopy[si];
            px[di + 1] = srcCopy[si + 1];
            px[di + 2] = srcCopy[si + 2];
            px[di + 3] = srcCopy[si + 3];
          }
        }
      }

      const rf = qr / 255, gf = qg / 255, bf = qb / 255;
      const gb = gradBlack || [0, 0, 0];
      const gw = gradWhite || [1, 1, 1];
      const emGain = hdrEm && hdrEm[0] > 0.15 ? (1 + Math.min(1.1, hdrEm[0] * 0.34)) : 1.0;
      const aeGain = hdrEm && hdrEm[1] > 0.15 ? (1 + Math.min(1.2, hdrEm[1] * 0.28)) : 1.0;
      const hasAe = !!(alphaEdge && alphaEdge.length >= 5);
      const aer = hasAe ? Math.min(255, alphaEdge[0] * rf * 255 * aeGain) : 0;
      const aeg = hasAe ? Math.min(255, alphaEdge[1] * gf * 255 * aeGain) : 0;
      const aeb = hasAe ? Math.min(255, alphaEdge[2] * bf * 255 * aeGain) : 0;
      const aeMin = hasAe ? alphaEdge[3] : 0;
      const aeMax = hasAe ? alphaEdge[4] : 1;
      const aeSpan = aeMax - aeMin;
      const disThr = hasDis ? Math.min(0.86, (disStep / 5) * 0.68 * Math.max(0.35, Math.min(1.0, (fx.dissolve[0] || 0.7)))) : 0;
      const mOffPxX = mScrX ? Math.round((mScrX / 6) * w) : 0;
      const mOffPxY = mScrY ? Math.round((mScrY / 6) * h) : 0;

      for (let i = 0; i < px.length; i += 4) {
        const sr = px[i], sg = px[i + 1], sb = px[i + 2], sa = px[i + 3];
        if (sa === 0) continue;
        const lum = sr * 0.299 + sg * 0.587 + sb * 0.114;
        if (hasGrad) {
          // Square Enix Pixel Remaster 2-tone palette ramp: lerp(_GradientBlackColor, _GradientWhiteColor, lum)
          const t = Math.min(1, lum / 255);
          const gr = gb[0] + (gw[0] - gb[0]) * t;
          const gg = gb[1] + (gw[1] - gb[1]) * t;
          const gbl = gb[2] + (gw[2] - gb[2]) * t;
          px[i] = Math.min(255, Math.round(gr * rf * 255 * emGain));
          px[i + 1] = Math.min(255, Math.round(gg * gf * 255 * emGain));
          px[i + 2] = Math.min(255, Math.round(gbl * bf * 255 * emGain));
          if (baseToAlpha || additive || subtract) {
            px[i + 3] = Math.min(sa, Math.round(lum * 1.18));
          }
        } else if (baseToAlpha || additive || subtract) {
          const na = Math.min(sa, Math.round(lum * 1.15));
          px[i] = Math.min(255, Math.round(sr * rf * 1.12 * emGain));
          px[i + 1] = Math.min(255, Math.round(sg * gf * 1.12 * emGain));
          px[i + 2] = Math.min(255, Math.round(sb * bf * 1.12 * emGain));
          px[i + 3] = na;
        } else {
          px[i] = Math.min(255, Math.round(sr * rf * emGain));
          px[i + 1] = Math.min(255, Math.round(sg * gf * emGain));
          px[i + 2] = Math.min(255, Math.round(sb * bf * emGain));
        }
        if (hasAe) {
          // Square Enix Pixel Remaster ALPHA_EDGE_ON: smoothstep(_AlphaEdgeMin, _AlphaEdgeMax, aNorm)
          const aNorm = (baseToAlpha || additive || subtract) ? Math.min(1, (lum / 255) * (sa / 255)) : (sa / 255);
          let et;
          if (aeSpan <= 0.001) {
            et = aNorm >= aeMax ? 1 : 0;
          } else {
            const x = Math.max(0, Math.min(1, (aNorm - aeMin) / aeSpan));
            et = x * x * (3 - 2 * x);
          }
          px[i] = Math.min(255, Math.round(aer + (px[i] - aer) * et));
          px[i + 1] = Math.min(255, Math.round(aeg + (px[i + 1] - aeg) * et));
          px[i + 2] = Math.min(255, Math.round(aeb + (px[i + 2] - aeb) * et));
        }
        if (subtract) {
          // Unity SUBTRACT_ON: dark void/shadow subtraction instead of additive brightening
          px[i] = Math.round(px[i] * 0.14);
          px[i + 1] = Math.round(px[i + 1] * 0.12);
          px[i + 2] = Math.round(px[i + 2] * 0.18);
          px[i + 3] = Math.min(220, Math.round(px[i + 3] * 0.72));
        }
        if (maskPx) {
          let mi = i;
          if (mOffPxX || mOffPxY) {
            const pidx = i >> 2;
            const mx = ((pidx % w) + mOffPxX) % w;
            const my = (Math.floor(pidx / w) + mOffPxY) % h;
            mi = (my * w + mx) * 4;
          }
          const mlum = (maskPx[mi] * 0.299 + maskPx[mi + 1] * 0.587 + maskPx[mi + 2] * 0.114) * (maskPx[mi + 3] / 255);
          px[i + 3] = Math.round(px[i + 3] * (mlum / 255));
        }
        if (cutThr > 0.02) {
          // Schema v8: CUTOFF_ON crisp silhouette alpha threshold (Death, Meteor, Transform, Riot Blade!)
          const ca = px[i + 3] / 255;
          if (ca < cutThr) {
            px[i + 3] = 0;
          } else {
            px[i + 3] = Math.min(255, Math.round(((ca - cutThr) / Math.max(0.05, 1 - cutThr)) * 255 * 1.35));
          }
        }
        if (hasDis && disThr > 0.05 && px[i + 3] > 0) {
          // Schema v8: DISSOLVE_ON erosion with glowing burn rim!
          const nVal = noisePx ? ((noisePx[i] * 0.299 + noisePx[i + 1] * 0.587 + noisePx[i + 2] * 0.114) / 255) : (lum / 255);
          if (nVal < disThr) {
            px[i + 3] = 0;
          } else if (nVal < disThr + 0.12) {
            px[i] = Math.min(255, Math.round(px[i] * 1.35 + 24));
            px[i + 1] = Math.min(255, Math.round(px[i + 1] * 1.25 + 16));
            px[i + 2] = Math.min(255, Math.round(px[i + 2] * 1.25 + 12));
          }
        }
        if (redLv && px[i + 3] > 0) {
          // Schema v8: ALPHA_REDUCTION_ON / COLOR_REDUCTION_ON retro SNES stepped quantization!
          if (redLv[0] >= 2) {
            px[i + 3] = Math.min(255, Math.round((Math.floor((px[i + 3] / 255) * redLv[0]) / redLv[0]) * 255));
          }
          if (redLv[1] >= 2) {
            const clv = redLv[1];
            px[i] = Math.min(255, Math.round((Math.floor((px[i] / 255) * clv) / clv) * 255));
            px[i + 1] = Math.min(255, Math.round((Math.floor((px[i + 1] / 255) * clv) / clv) * 255));
            px[i + 2] = Math.min(255, Math.round((Math.floor((px[i + 2] / 255) * clv) / clv) * 255));
          }
        }
      }
      cctx.putImageData(idata, 0, 0);
    } catch (_) {
      // Fallback if canvas tainted
    }

    if ((!maskTexRel || maskReady) && (!noiseTexRel || noiseReady)) {
      tintedCache.set(key, c);
    }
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

  function sampleVec3Track(track, t, fallback) {
    if (!track || !track.length) return fallback;
    if (t <= track[0][0]) return [track[0][1], track[0][2], track[0][3]];
    const last = track[track.length - 1];
    if (t >= last[0]) return [last[1], last[2], last[3]];
    for (let i = 0; i < track.length - 1; i++) {
      const a = track[i], b = track[i + 1];
      if (t >= a[0] && t <= b[0]) {
        const span = Math.max(0.0001, b[0] - a[0]);
        const k = (t - a[0]) / span;
        return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k];
      }
    }
    return fallback;
  }

  /**
   * Evaluate live Unity Transform + active + alpha + Schema v8 RGB/Material shader curve state at time t.
   */
  function evalNodeState(node, t) {
    const an = node.anim;
    let pos = node.pos || [0, 0, 0];
    let scale = node.scale || [1, 1];
    let rot = node.rot || 0;
    let active = node.active !== false;
    let alpha = 1.0;
    let rgb = null;
    let gw = null;
    let uvOff = null;

    if (an) {
      const ct = Math.min(t, an.dur || t);
      if (an.pos) pos = sampleVec2Track(an.pos, ct, [pos[0], pos[1]]);
      if (an.scale) scale = sampleVec2Track(an.scale, ct, scale);
      if (an.rot) rot = sampleCurve(an.rot, ct, rot);
      if (an.active) active = sampleStepTrack(an.active, ct, active ? 1 : 0) >= 0.5;
      if (an.alpha) alpha = sampleCurve(an.alpha, ct, 1.0);
      if (an.rgb) rgb = sampleVec3Track(an.rgb, ct, [1, 1, 1]);
      if (an.gw) gw = sampleVec3Track(an.gw, ct, [1, 1, 1]);
      if (an.uvOff) uvOff = sampleVec2Track(an.uvOff, ct, [0, 0]);
    }
    return { x: pos[0], y: pos[1], sx: scale[0], sy: scale[1], rot, active, alpha, rgb, gw, uvOff };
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
      this.statesByEmIdx = new Map();
      this.spriteStates = [];
      this.trailStates = [];
      this.se1Fired = false;
      this.se2Fired = false;

      if (prefab && ((prefab.emitters && prefab.emitters.length) || (prefab.sprites && prefab.sprites.length) || (prefab.trails && prefab.trails.length))) {
        const emitters = (prefab.emitters || []).slice(0, 64);
        for (let emIdx = 0; emIdx < emitters.length; emIdx++) {
          const em = emitters[emIdx];
          const usage = em.usage != null ? em.usage : (prefab.usageType || 4);
          const posType = em.posType != null ? em.posType : (prefab.positionType || 5);
          const itemAnchors = resolveAnchorsForItem(usage, posType, this.anchors, this.casterAnchor);
          const idxList = [];
          for (const anc of itemAnchors) {
            const initSt = evalNodeState(em, 0);
            const stObj = {
              em,
              emIdx,
              anchor: anc,
              liveAnchor: { x: anc.x, y: anc.y },
              curState: initSt,
              wasActive: !(em.spawnDelay > 0) && initSt.active,
              playClock: 0,
              rateAcc: 0,
              burstFired: (em.bursts || []).map(() => 0),
            };
            this.emitterStates.push(stObj);
            idxList.push(stObj);
          }
          this.statesByEmIdx.set(emIdx, idxList);
        }

        for (const sp of (prefab.sprites || [])) {
          const usage = sp.usage != null ? sp.usage : (prefab.usageType || 1);
          const posType = sp.posType != null ? sp.posType : (prefab.positionType || 5);
          const itemAnchors = resolveAnchorsForItem(usage, posType, this.anchors, this.casterAnchor);
          for (const anc of itemAnchors) {
            this.spriteStates.push({ sp, anchor: anc });
          }
        }

        for (const tr of (prefab.trails || [])) {
          const usage = tr.usage != null ? tr.usage : (prefab.usageType || 4);
          const posType = tr.posType != null ? tr.posType : (prefab.positionType || 5);
          const itemAnchors = resolveAnchorsForItem(usage, posType, this.anchors, this.casterAnchor);
          for (const anc of itemAnchors) {
            this.trailStates.push({ tr, anchor: anc, pts: [] });
          }
        }
      } else if (!(prefab && prefab.reactions && prefab.reactions.length)) {
        this._spawnFallbackParticles(this.anchors);
      }
    }

    getDamageCalcTime() {
      return (this.prefab && this.prefab.dmgCalcAt != null) ? this.prefab.dmgCalcAt : null;
    }

    _evalFlightAnchor(flight, fallbackAnc) {
      const dur = Math.max(0.15, flight.dur || 0.6);
      const u = Math.max(0, Math.min(1, (this.age - (flight.dly || 0)) / dur));
      const cA = this.casterAnchor || { x: 428, y: 120, w: 53, h: 53 };
      const tA = (this.anchors && this.anchors[0]) || fallbackAnc || { x: 175, y: 168, w: 80, h: 80 };
      const startP = flight.fromC ? applyPositionType(cA, flight.st || 5) : applyPositionType(tA, flight.st || 5);
      const endP = flight.fromC ? applyPositionType(tA, flight.en || 5) : applyPositionType(cA, flight.en || 5);
      const arcY = Math.sin(u * Math.PI) * 18;
      return { x: lerp(startP.x, endP.x, u), y: lerp(startP.y, endP.y, u) - arcY };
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

    _getParticleCanvasPos(p) {
      if (p.simSpace === 0 && p.st) {
        const cur = p.st.curState;
        const anc = p.st.liveAnchor || p.st.anchor;
        const rad = (cur.rot * Math.PI) / 180;
        const c = Math.cos(rad), s = Math.sin(rad);
        const wx = cur.x + (p.lx * cur.sx * c - p.ly * cur.sy * s);
        const wy = cur.y + (p.lx * cur.sx * s + p.ly * cur.sy * c);
        return { x: anc.x + wx * VFX_SCALE, y: anc.y - wy * VFX_SCALE };
      }
      return { x: p.x, y: p.y };
    }

    _triggerSubEmitters(parentP, trigType) {
      if (!parentP || !parentP.subs || !parentP.subs.length) return;
      if (this.particles.length >= 420) return;
      const pos = this._getParticleCanvasPos(parentP);
      for (const [subIdx, stype, prob] of parentP.subs) {
        if (stype !== trigType) continue;
        if (prob < 0.999 && Math.random() > prob) continue;
        const targets = this.statesByEmIdx.get(subIdx);
        if (!targets || !targets.length) continue;
        const childSt = targets[0];
        const bursts = childSt.em.bursts || [];
        const cnt = bursts.length
          ? Math.min(4, Math.max(1, bursts[0][1]))
          : Math.min(5, Math.max(2, Math.round((childSt.em.rate || 8) * 0.25)));
        for (let k = 0; k < cnt; k++) {
          this._spawnFromEmitter(childSt, pos);
        }
      }
    }

    _spawnFromEmitter(st, overrideCanvasPos) {
      if (this.particles.length >= 420) return;
      const em = st.em;
      const cur = st.curState;
      const simSpace = overrideCanvasPos ? 1 : (em.simSpace != null ? em.simSpace : 0); // 0=Local, 1=World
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

      if (stype === 0) {
        // Sphere: filled disc radial emission
        const ang = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * rad;
        lx += Math.cos(ang) * r * (shSc[0] || 1);
        ly += Math.sin(ang) * r * (shSc[1] || 1);
        dirX = Math.cos(ang);
        dirY = Math.sin(ang);
      } else if (stype === 10 || stype === 17) {
        // Circle (10: 815 emitters!) / Donut (17): ring perimeter radial emission!
        const ang = Math.random() * Math.PI * 2;
        const r = stype === 17 ? rad * (0.72 + Math.random() * 0.28) : rad * (0.85 + Math.random() * 0.15);
        lx += Math.cos(ang) * r * (shSc[0] || 1);
        ly += Math.sin(ang) * r * (shSc[1] || 1);
        dirX = Math.cos(ang);
        dirY = Math.sin(ang);
      } else if (stype === 2) {
        // Hemisphere (115 emitters): forward/upper half-arc radial emission!
        const ang = baseAng + (Math.random() - 0.5) * Math.PI;
        const r = Math.sqrt(Math.random()) * rad;
        lx += Math.cos(ang) * r * (shSc[0] || 1);
        ly += Math.sin(ang) * r * (shSc[1] || 1);
        dirX = Math.cos(ang);
        dirY = Math.sin(ang);
      } else if (stype === 5 || stype === 15 || stype === 6 || stype === 18) {
        // Box / BoxShell / Mesh (177) / Rectangle (9)
        const sxB = (shSc[0] || 1) * (stype === 6 ? Math.max(1, rad) : 1);
        const syB = (shSc[1] || 1) * (stype === 6 ? Math.max(1, rad) : 1);
        lx += (Math.random() - 0.5) * sxB;
        ly += (Math.random() - 0.5) * syB;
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

      const sxRange = em.sizeX || em.size || [1, 1];
      const syRange = em.sizeY || sxRange;
      const baseSzX = randRange(sxRange[0], sxRange[1]);
      const baseSzY = (em.sizeY && (em.sizeY[0] !== sxRange[0] || em.sizeY[1] !== sxRange[1]))
        ? randRange(syRange[0], syRange[1])
        : baseSzX;

      const isOrbitalTrail = stype === -1 && baseSzX < 0.1 && !!em.trail;
      const spd = isOrbitalTrail ? 0 : randRange(em.speed[0], em.speed[1]) * (em.spdMod != null ? em.spdMod : 1);
      const ev = em.vel || [0, 0, 0];
      const lvx = dirX * spd + ev[0];
      const lvy = dirY * spd + ev[1];

      const life = Math.max(0.08, Math.min(4.0, randRange(em.life[0], em.life[1])));

      const mat = em.mat || {};
      const mcol = mat.color || [1, 1, 1, 1];
      // Schema v7: Full 5-mode Unity InitialModule.startColor (Color / Gradient / RandomBetweenTwoColors / TwoGradients / RandomColor)!
      let pcol = em.color || [1, 1, 1, 1];
      if (em.colorMin) {
        const tc = Math.random();
        pcol = [
          lerp(em.colorMin[0], pcol[0], tc),
          lerp(em.colorMin[1], pcol[1], tc),
          lerp(em.colorMin[2], pcol[2], tc),
          lerp(em.colorMin[3], pcol[3], tc),
        ];
      } else if (em.startColorGrad) {
        const scm = em.startColorMode || 1;
        const emU = em.dur > 0.01 ? Math.max(0, Math.min(1, ((st.playClock || 0) - (em.delay || 0)) / em.dur)) : 0;
        const sampleU = scm === 4 ? Math.random() : emU;
        const hiCol = sampleGradient(em.startColorGrad, sampleU, [1, 1, 1, 1]);
        if (scm === 3 && em.startColorGradMin) {
          const loCol = sampleGradient(em.startColorGradMin, sampleU, [1, 1, 1, 1]);
          const tc = Math.random();
          pcol = [lerp(loCol[0], hiCol[0], tc), lerp(loCol[1], hiCol[1], tc), lerp(loCol[2], hiCol[2], tc), lerp(loCol[3], hiCol[3], tc)];
        } else {
          pcol = hiCol;
        }
      }
      const combinedColor = [
        pcol[0] * mcol[0],
        pcol[1] * mcol[1],
        pcol[2] * mcol[2],
        pcol[3] * mcol[3],
      ];

      const initRotDeg = randRange(em.rotZ[0], em.rotZ[1]);
      const rotSpdDeg = em.rotSpeed ? randRange(em.rotSpeed[0], em.rotSpeed[1]) : 0;
      const p = {
        simSpace,
        st,
        age: 0,
        life,
        grav: (em.grav || 0) * -9.81, // Unity Y-up gravity (units/s^2)
        // Unity ParticleSystem.startRotation & RotationModule are clockwise when viewed from camera (+Z into screen) == Canvas +rad!
        rot: (initRotDeg * Math.PI) / 180,
        vrot: (rotSpdDeg * Math.PI) / 180,
        rotBySpd: em.rotBySpd || null,
        bounce: em.bounce || null,
        noise: em.noise || null,
        clamp: em.clamp || null,
        force: em.force || null,
        trail: em.trail || null,
        trailPts: em.trail ? [] : null,
        orb: em.orb || null,
        radVel: em.radVel || 0,
        invisible: !!em.invisible,
        subs: em.subs || null,
        orbitRad: isOrbitalTrail ? Math.max(6, rad || 10) : 0,
        orbitAng: isOrbitalTrail ? (Math.random() * Math.PI * 2) : 0,
        seed: Math.random() * 62.8,
        pivot: em.pivot || [0, 0],
        flip: em.flip || [0, 0],
        renderMode: em.renderMode || 0,
        lenScale: em.lenScale != null ? em.lenScale : 2.0,
        velScale: em.velScale || 0.0,
        color: combinedColor,
        tex: mat.tex || '',
        maskTex: mat.maskTex || '',
        additive: mat.additive !== false && !mat.subtract,
        subtract: !!mat.subtract,
        baseToAlpha: !!mat.baseToAlpha,
        gradBlack: mat.gradBlack || null,
        gradWhite: mat.gradWhite || null,
        alphaEdge: mat.alphaEdge || null,
        polar: !!mat.polar,
        cutoff: mat.cutoff || 0,
        dissolve: mat.dissolve || null,
        pixelate: mat.pixelate || 0,
        em: mat.em || null,
        reduce: mat.reduce || null,
        maskScroll: mat.maskScroll || null,
        noiseFx: mat.noiseFx || null,
        scaleAlpha: !!mat.scaleAlpha,
        matFlipX: !!mat.flipX,
        scrollX: mat.scrollX || 0,
        scrollY: mat.scrollY || 0,
        tileX: mat.tileX || 1,
        tileY: mat.tileY || 1,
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
        const inh = em.inheritVel || 0;
        const wvx = (svx * c - svy * s) + (inh ? (st.curVelX || 0) * inh : 0);
        const wvy = (svx * s + svy * c) + (inh ? (st.curVelY || 0) * inh : 0);
        const anc = overrideCanvasPos || st.liveAnchor || st.anchor;
        p.x = overrideCanvasPos ? (anc.x + lx * VFX_SCALE * 0.35) : (anc.x + wx * VFX_SCALE);
        p.y = overrideCanvasPos ? (anc.y - ly * VFX_SCALE * 0.35) : (anc.y - wy * VFX_SCALE);
        p.groundY = (st.anchor ? st.anchor.y : p.y) + 26;
        p.vx = wvx * VFX_SCALE;
        p.vy = -wvy * VFX_SCALE;
        p.w = baseSzX * msx * VFX_SCALE;
        p.h = baseSzY * msy * VFX_SCALE;
        p.rot += (-cur.rot * Math.PI) / 180;
      }

      this.particles.push(p);
      if (p.subs && !overrideCanvasPos) {
        this._triggerSubEmitters(p, 0); // SubModule Birth (type=0)!
      }
    }

    update(dt) {
      this.age += dt;

      // Trigger synchronized VFX audio cues (official sound_delay_list se1At / delaySeTime + climax se2At!)
      const au = (this.prefab && this.prefab.audio) || this.opts.audio;
      if (au && !this.opts.silent) {
        const dly1 = (au.se1At != null ? au.se1At : ((this.prefab && this.prefab.delaySeTime) || 0));
        if (!this.se1Fired && au.se1 && this.age >= dly1) {
          this.se1Fired = true;
          if (this.opts.onAudioCue) this.opts.onAudioCue(au.se1, 'se1');
          else if (window.FF6Audio) window.FF6Audio.playSe(au.se1, { vol: 0.9, label: '주 효과음' });
        }
        if (!this.se2Fired && au.se2 && this.age >= (au.se2At != null ? au.se2At : Math.min(2.0, this.duration * 0.48))) {
          this.se2Fired = true;
          if (this.opts.onAudioCue) this.opts.onAudioCue(au.se2, 'se2');
          else if (window.FF6Audio) window.FF6Audio.playSe(au.se2, { vol: 0.95, label: '적중/절정음' });
        }
      }

      const hasFollower = this.emitterStates.some((s) => s.em.follow);
      const liveRx = hasFollower ? this.getReactionState() : null;

      for (const st of this.emitterStates) {
        const em = st.em;
        const spDelay = em.spawnDelay || 0;
        if (this.age < spDelay) {
          st.wasActive = false;
          continue;
        }
        if (em.flight) {
          st.liveAnchor = this._evalFlightAnchor(em.flight, st.anchor);
        } else if (em.follow === 'caster' && liveRx && liveRx.casterMove) {
          st.liveAnchor = { x: liveRx.casterMove.x, y: liveRx.casterMove.y };
        } else if (em.follow === 'target' && liveRx && liveRx.targetMove) {
          st.liveAnchor = { x: st.anchor.x + liveRx.targetMove.dx, y: st.anchor.y + liveRx.targetMove.dy };
        } else {
          st.liveAnchor = st.anchor;
        }
        const cur = evalNodeState(em, this.age - spDelay);
        if (st.prevCurX != null && dt > 1e-4) {
          st.curVelX = (cur.x - st.prevCurX) / dt;
          st.curVelY = (cur.y - st.prevCurY) / dt;
        } else {
          st.curVelX = 0;
          st.curVelY = 0;
        }
        st.prevCurX = cur.x;
        st.prevCurY = cur.y;
        st.curState = cur;
        if (em.subOnly) continue; // Unity SubModule targets emit ONLY when triggered by parent particles!

        if (!cur.active) {
          st.wasActive = false;
          continue;
        }
        // When an AnimationClip or sub-prefab spawn activates a GO, playOnAwake starts its local ParticleSystem clock!
        if (!st.wasActive) {
          st.wasActive = true;
          st.playClock = 0;
          st.rateAcc = 0;
          st.burstFired = (em.bursts || []).map(() => 0);
        }

        const dly = em.delay || 0;
        if (em.loop && em.dur > 0.05 && st.playClock - dly >= em.dur) {
          st.playClock = dly + ((st.playClock - dly) % em.dur);
          st.burstFired = (em.bursts || []).map(() => 0);
        }
        const localT = st.playClock - dly;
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

      // v7: Advance Unity TrailRenderers (Weapon TrailSlashes, Strago Traveler, Silence!)
      for (const tst of this.trailStates) {
        const tr = tst.tr;
        const spDelay = tr.spawnDelay || 0;
        const maxLife = Math.max(0.08, tr.time || 0.15);
        while (tst.pts.length && this.age - tst.pts[0][2] > maxLife) {
          tst.pts.shift();
        }
        if (this.age < spDelay) continue;
        const localAge = this.age - spDelay;
        const animDur = (tr.anim && tr.anim.dur) || 0.35;
        if (localAge <= animDur + 0.02) {
          const cur = evalNodeState(tr, localAge);
          if (cur.active) {
            const px = tst.anchor.x + cur.x * VFX_SCALE;
            const py = tst.anchor.y - cur.y * VFX_SCALE;
            const last = tst.pts.length ? tst.pts[tst.pts.length - 1] : null;
            if (!last || Math.hypot(px - last[0], py - last[1]) >= 0.6) {
              tst.pts.push([px, py, this.age]);
              if (tst.pts.length > 48) tst.pts.shift();
            }
          }
        }
      }

      // Advance particles (with v5 Force/Clamp/Trail + v7 SubModule Death + VelocityModule Orbital/Radial!)
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.age += dt;
        if (p.age >= p.life) {
          if (p.subs) this._triggerSubEmitters(p, 2); // SubModule Death (type=2)!
          this.particles.splice(i, 1);
          continue;
        }
        if (p.vrot) p.rot += p.vrot * dt;
        if (p.rotBySpd) {
          const [rbLo, rbHi, spdMin, spdMax] = p.rotBySpd;
          const pSpd = p.simSpace === 0 ? Math.hypot(p.lvx, p.lvy) : (Math.hypot(p.vx, p.vy) / VFX_SCALE);
          const rk = Math.max(0, Math.min(1, (pSpd - spdMin) / Math.max(0.01, spdMax - spdMin)));
          p.rot += (lerp(rbLo, rbHi, rk) * Math.PI / 180) * dt;
        }
        if (p.simSpace === 0) {
          if (p.force) { p.lvx += p.force[0] * dt; p.lvy += p.force[1] * dt; }
          p.lvy += p.grav * dt;
          if (p.clamp) {
            const [cMag, cDamp] = p.clamp;
            const spd = Math.hypot(p.lvx, p.lvy);
            if (spd > cMag && spd > 0.01) {
              const nextSpd = cMag + (spd - cMag) * Math.pow(1 - Math.min(0.95, cDamp), dt * 22);
              const k = nextSpd / spd;
              p.lvx *= k; p.lvy *= k;
            }
          }
          if (p.orbitRad > 0) {
            p.orbitAng += 7.5 * dt;
            p.lx = Math.cos(p.orbitAng) * p.orbitRad;
            p.ly = Math.sin(p.orbitAng) * p.orbitRad * 0.42;
          } else {
            p.lx += p.lvx * dt;
            p.ly += p.lvy * dt;
            if (p.bounce && p.ly < -18 && p.lvy < 0) {
              p.ly = -18;
              p.lvy = -p.lvy * Math.max(0.15, Math.min(0.95, p.bounce[0]));
              p.lvx *= (1 - Math.max(0, Math.min(0.8, p.bounce[1])));
            }
            if (p.orb) {
              // Unity VelocityModule Orbital Vortex (Cyclonic, Tornado, Aero, Holy, Summon swirls!)
              const [ox, oy, oz] = p.orb;
              const om = Math.abs(oz) >= 0.05 ? oz : (Math.abs(oy) >= 0.05 ? oy : ox);
              const dAng = om * dt * 2.2;
              const ca = Math.cos(dAng), sa = Math.sin(dAng);
              const nx = p.lx * ca - p.ly * sa;
              const ny = p.lx * sa + p.ly * ca;
              p.lx = nx; p.ly = ny;
            }
            if (p.radVel) {
              // Unity VelocityModule Radial implosion (<0) / shockwave expansion (>0)
              const rr = Math.hypot(p.lx, p.ly);
              if (rr > 0.2) {
                const step = Math.max(-180, Math.min(180, p.radVel)) * 0.22 * dt;
                p.lx += (p.lx / rr) * step;
                p.ly += (p.ly / rr) * step;
              }
            }
          }
          if (p.trailPts && p.st) {
            const cur = p.st.curState;
            const anc = p.st.liveAnchor || p.st.anchor;
            const rad = (cur.rot * Math.PI) / 180;
            const c = Math.cos(rad), s = Math.sin(rad);
            const wx = cur.x + (p.lx * cur.sx * c - p.ly * cur.sy * s);
            const wy = cur.y + (p.lx * cur.sx * s + p.ly * cur.sy * c);
            p.trailPts.push([anc.x + wx * VFX_SCALE, anc.y - wy * VFX_SCALE, p.age]);
            if (p.trailPts.length > 14) p.trailPts.shift();
          }
        } else {
          if (p.force) { p.vx += p.force[0] * VFX_SCALE * dt; p.vy -= p.force[1] * VFX_SCALE * dt; }
          p.vy += (-p.grav) * VFX_SCALE * dt;
          if (p.clamp) {
            const [cMag, cDamp] = p.clamp;
            const cPx = cMag * VFX_SCALE;
            const spd = Math.hypot(p.vx, p.vy);
            if (spd > cPx && spd > 0.01) {
              const nextSpd = cPx + (spd - cPx) * Math.pow(1 - Math.min(0.95, cDamp), dt * 22);
              const k = nextSpd / spd;
              p.vx *= k; p.vy *= k;
            }
          }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.bounce && p.groundY != null && p.y > p.groundY && p.vy > 0) {
            p.y = p.groundY;
            p.vy = -p.vy * Math.max(0.15, Math.min(0.95, p.bounce[0]));
            p.vx *= (1 - Math.max(0, Math.min(0.8, p.bounce[1])));
          }
          if ((p.orb || p.radVel) && p.st) {
            const anc = p.st.liveAnchor || p.st.anchor;
            let dx = p.x - anc.x, dy = p.y - anc.y;
            if (p.orb) {
              const [ox, oy, oz] = p.orb;
              const om = Math.abs(oz) >= 0.05 ? oz : (Math.abs(oy) >= 0.05 ? oy : ox);
              const dAng = -om * dt * 2.2;
              const ca = Math.cos(dAng), sa = Math.sin(dAng);
              const nx = dx * ca - dy * sa;
              const ny = dx * sa + dy * ca;
              dx = nx; dy = ny;
            }
            if (p.radVel) {
              const rr = Math.hypot(dx, dy);
              if (rr > 0.5) {
                const step = Math.max(-180, Math.min(180, p.radVel)) * 0.22 * VFX_SCALE * dt;
                dx += (dx / rr) * step;
                dy += (dy / rr) * step;
              }
            }
            p.x = anc.x + dx;
            p.y = anc.y + dy;
          }
          if (p.trailPts) {
            p.trailPts.push([p.x, p.y, p.age]);
            if (p.trailPts.length > 14) p.trailPts.shift();
          }
        }
      }
    }

    /**
     * Evaluate active FF6 EffectReactionInspector choreography at current age!
     * Drives CameraShake, Background Tint/Raster/Swap, NegativePositive/WhiteOut,
     * Entity DamageColor/Tint/Cutting/Shake, AND v4 Character Motion Choreography:
     *   - MoveCharaV2 (24): sequential hero leaps, dashes, & Suplex sky-launch
     *   - TargetMove (28): Suplex enemy sky-toss & slam
     *   - CharaReverse (32): Suplex 180-degree upside-down enemy flip!
     *   - CharaVoltex (33): Phantom Rush high-speed circular vortex around target!
     *   - MoveCharaRandom (34): Rapid multi-angle dash strikes
     *   - Afterimage (26): Trailing translucent motion silhouettes
     *   - Sprite (16): Exact IL2CPP MotionType hero pose keyframes!
     */
    getReactionState() {
      const out = {
        shakeX: 0, shakeY: 0,
        bgTint: null, bgRaster: null, bgOverrideTex: '',
        screenInvert: 0, screenWhite: 0,
        entityFlash: null, entityTint: null, entityCut: null,
        entityDissolve: 0, entityShudder: null, morphSwap: false,
        casterMove: null, targetMove: null, targetFlipY: false,
        partyMoves: null,
        casterAfterimage: null, casterMotion: '', casterFlipX: false,
        multiSprites: [], dice: [],
        activeLabels: [],
      };
      const recs = this.prefab && this.prefab.reactions;
      if (!recs || !recs.length) return out;
      const t = this.age;
      const seenLbl = new Set();
      const addLbl = (l) => { if (!seenLbl.has(l)) { seenLbl.add(l); out.activeLabels.push(l); } };
      const shakeStopped = recs.some((r) => r.type === 1 && t >= (r.delay || 0));

      const initCaster = this.casterAnchor || { x: 468, y: 150, w: 53, h: 53 };
      const primaryTarget = this.anchors && this.anchors.length ? this.anchors[0] : { x: 175, y: 168, w: 80, h: 80 };
      let curCaster = { x: initCaster.x, y: initCaster.y };
      let hasCasterMove = false;
      let latestMotion = '';
      let latestMotionFlip = false;
      let latestMotionTime = -1;

      for (const r of recs) {
        const dly = r.delay || 0;
        const rawPlay = r.play || 0;

        // 1) Sprite pose keyframes (type=16) often have play=0 (instant state hold until next cue!)
        if (r.type === 16) {
          if (t >= dly && dly >= latestMotionTime) {
            const fr = MOTION_TO_FRAME[r.motion];
            if (fr) {
              latestMotion = fr;
              latestMotionFlip = !!r.rev;
              latestMotionTime = dly;
            }
          }
          continue;
        }

        // 1b) Morph / DirectSprite swap trigger (type=12 in ef_ff6_transform / ef_ff6_transformrevert!)
        if (r.type === 12) {
          if (t >= dly) {
            out.morphSwap = true;
            addLbl('트랜스 변신');
          }
          continue;
        }

        // 2) Sequential Caster MoveCharaV2 (type=24) must accumulate completed segments so later moves start from new pos!
        if (r.type === 24) {
          const play = Math.max(0.05, rawPlay || 0.3);
          if (t < dly) continue;
          const u = Math.min(1, (t - dly) / play);
          const startPos = resolveMoveEndpoint(r.st || 0, curCaster, initCaster, primaryTarget, 5, r.stInj, null);
          const endPos = resolveMoveEndpoint(r.en || 0, startPos, initCaster, primaryTarget, r.endPosT || 5, r.endInj, r.endDir);
          const kx = r.cx ? sampleCurve(r.cx, u, u) : u;
          const ky = r.cy ? sampleCurve(r.cy, u, u) : u;
          const paraLift = (r.para || 0) * Math.sin(u * Math.PI) * VFX_SCALE;
          curCaster = {
            x: lerp(startPos.x, endPos.x, kx),
            y: lerp(startPos.y, endPos.y, ky) - paraLift,
          };
          hasCasterMove = true;
          if (t <= dly + play) addLbl('캐릭터 도약/이동');
          continue;
        }

        // 3) CharaVoltex (type=33) — Sabin Phantom Rush high-speed circular vortex orbit!
        if (r.type === 33) {
          const play = Math.max(0.1, rawPlay || r.vDur || 2.0);
          if (t >= dly && t <= dly + play) {
            const u = (t - dly) / play;
            const spins = (Math.abs(r.spin || 1.34) * 5.2) * (r.spin < 0 ? -1 : 1);
            const ang = u * Math.PI * 2 * spins;
            const rx = 78 * (0.72 + 0.28 * Math.sin(u * Math.PI * 5));
            const ry = 38 * (0.76 + 0.24 * Math.cos(u * Math.PI * 4));
            curCaster = {
              x: primaryTarget.x + Math.cos(ang) * rx,
              y: primaryTarget.y + Math.sin(ang) * ry - 6,
            };
            hasCasterMove = true;
            addLbl('볼텍스 고속 난무');
          }
          continue;
        }

        // 4) MoveCharaRandom (type=34) — Rapid multi-angle dash strikes around target
        if (r.type === 34) {
          const play = Math.max(0.1, rawPlay || 1.0);
          if (t >= dly && t <= dly + play) {
            const step = Math.floor((t - dly) / Math.max(0.08, r.atkT || 0.16));
            const ang = step * 2.39996;
            curCaster = {
              x: primaryTarget.x + Math.cos(ang) * 46,
              y: primaryTarget.y + Math.sin(ang) * 22,
            };
            hasCasterMove = true;
            addLbl('연속 난무');
          }
          continue;
        }

        // 4b) Dice (type=37) — Setzer Dice / Fixed Dice tumbling real 6-face FF6 die sprites (play=0 means hold during effect!)
        if (r.type === 37 && r.diceFaces && r.diceFaces.length) {
          if (t >= dly) {
            out.dice.push({
              faces: r.diceFaces,
              posIdx: r.dicePos || 0,
              age: t - dly,
            });
            addLbl('다이스 연출');
          }
          continue;
        }

        // 4c) MoveCharaMulti (type=31) — Quetzalli / Palidor Sonic Dive launching ALL 4 Party Heroes (offUsePlayTime=1)!
        if (r.type === 31 && r.multiMoves && r.multiMoves.length) {
          if (t >= dly) {
            const pm = [];
            for (let mi = 0; mi < r.multiMoves.length; mi++) {
              const mv = r.multiMoves[mi];
              const mdly = dly + (mv.dly || 0);
              const mact = Math.max(0.15, mv.actT || 0.56);
              if (t >= mdly) {
                const mu = Math.min(1, (t - mdly) / mact);
                const ky = Math.max(0, Math.min(1.15, mv.cy ? sampleCurve(mv.cy, mu, mu) : mu));
                const kx = Math.max(-1.5, Math.min(1.5, mv.cx ? sampleCurve(mv.cx, mu, mu) : mu));
                const inj = mv.endInj || [0, 0];
                const arc = t <= mdly + mact ? ky : Math.max(0, 1 - (t - (mdly + mact)) / 0.55);
                pm[mi] = { dx: (inj[0] || 0) * kx * VFX_SCALE - arc * 24, dy: -arc * 140 };
              } else {
                pm[mi] = { dx: 0, dy: 0 };
              }
            }
            if (pm.some((m) => Math.abs(m.dy) > 1)) {
              out.partyMoves = pm;
              addLbl('전원 동시 도약');
            }
          }
          continue;
        }

        // Remaining reactions are strictly time-windowed [dly, dly + play]
        const play = Math.max(0.05, rawPlay || r.actT || 0.6);
        if (t < dly || t > dly + play) continue;
        const u = Math.max(0, Math.min(1, (t - dly) / play));
        const fadeW = r.fade && r.fade.length ? Math.max(0, Math.min(1, sampleCurve(r.fade, u, 1.0))) : 1.0;

        if (r.type === 0) {
          // CameraShake (shakerType 1..5, cleanly suppressed if CameraShakeStop(1) has fired!)
          if (!shakeStopped) {
            const sh = r.shaker || 1;
            const amp = (sh >= 5 ? 7.5 : sh === 4 ? 5.5 : sh === 3 ? 4.2 : 3.0) * Math.max(0.25, fadeW);
            const freq = sh >= 4 ? 42 : 34;
            out.shakeX += Math.sin(t * freq + sh) * amp;
            out.shakeY += Math.cos(t * (freq * 1.13) + sh * 2) * amp * (sh === 5 ? 1.1 : 0.75);
            addLbl('카메라 진동');
          }
        } else if (r.type === 14) {
          // MovePosition (Kefka final boss shudder / local entity tremor!)
          const sx = r.mx ? sampleCurve(r.mx, u, 0) : Math.sin(t * 62);
          const sy = r.my ? sampleCurve(r.my, u, 0) : 0;
          out.entityShudder = { dx: sx * 4.5 * fadeW, dy: -sy * 4.5 * fadeW };
          addLbl('유닛 격렬 떨림');
        } else if (r.type === 35) {
          // MoveCharaV2Target (Zone Eater Inhale pulling target into caster mouth!)
          const kx = r.cx ? sampleCurve(r.cx, u, u) : u;
          const ky = r.cy ? sampleCurve(r.cy, u, u) : u;
          const dst = applyPositionType(initCaster, r.endPosT || 11);
          out.targetMove = {
            dx: (dst.x - primaryTarget.x) * kx,
            dy: (dst.y - primaryTarget.y) * ky,
          };
          addLbl('타겟 흡입 이동');
        } else if (r.type === 36) {
          // Dissolve (Kefka final boss 23s pixel-burn dissolve / Sketch!)
          const alpha = r.dissAlpha ? sampleCurve(r.dissAlpha, u, 1 - u) : (1 - u);
          out.entityDissolve = Math.max(out.entityDissolve, Math.max(0, Math.min(1, 1 - alpha)));
          addLbl('소멸 디졸브');
        } else if (r.type === 2) {
          // DamageColor oscillating rapidly between DamageColor1 and DamageColor2
          const c1 = r.dmgC1 || [1, 0.7, 0.2, 1];
          const c2 = r.dmgC2 || [0.3, 0.05, 0, 1];
          const spd = Math.max(1, r.dmgSpd || 2) * 10;
          const k = 0.5 + 0.5 * Math.sin(t * spd);
          out.entityFlash = {
            r: lerp(c1[0], c2[0], k),
            g: lerp(c1[1], c2[1], k),
            b: lerp(c1[2], c2[2], k),
            weight: Math.min(1, fadeW * Math.min(1, (r.dmgW || 1) * 0.55)),
          };
          addLbl('피격 색조 플래시');
        } else if (r.type === 3 || r.type === 4 || r.type === 13) {
          // MultiplicationColor (3) / AdditionalColor (4) / OverrideColor (13)
          const rgba = r.tintGrad ? sampleGradient(r.tintGrad, u, [1, 1, 1, 1]) : (r.ovrCol || [0.6, 0.6, 0.6, 1]);
          const w = Math.max(0, Math.min(1, (r.tintW != null ? r.tintW : 1) * fadeW));
          const mode = r.type === 4 ? 'add' : (r.type === 13 ? 'override' : 'mul');
          if (r.tType === 1) {
            out.bgTint = { r: rgba[0], g: rgba[1], b: rgba[2], a: rgba[3], weight: w, mode };
            addLbl(rgba[0] > 0.8 && rgba[1] < 0.25 ? '배경 적화' : '배경 암전/색조');
          } else {
            out.entityTint = { r: rgba[0], g: rgba[1], b: rgba[2], a: rgba[3], weight: w, mode };
            addLbl(r.type === 4 ? '유닛 발광' : (rgba[3] < 0.5 ? '유닛 투명화' : '유닛 색조'));
          }
        } else if (r.type === 5) {
          // NegativePositive (SNES color inversion flash: Stop, Cyan Tiger Break!)
          const nw = Math.max(0, Math.min(1, (r.negaW != null ? r.negaW : 1) * fadeW));
          if (nw > out.screenInvert) out.screenInvert = nw;
          addLbl('네가포지 반전');
        } else if (r.type === 8 && r.msTex) {
          // MultiSprite (Hastega / Slowga / Regen / Star Prism scrolling tiled overlay!)
          out.multiSprites.push({
            tex: r.msTex,
            scroll: r.msScroll || [1, 0],
            color: r.msCol || [1, 1, 1, 1],
            colorType: r.msColT || 0,
            overlap: r.msOvr || 1.0,
            age: t - dly,
            fade: fadeW,
            tType: r.tType,
          });
          addLbl('스크롤 오버레이');
        } else if (r.type === 9) {
          // Raster (SNES horizontal scanline heat/shockwave distortion: Ifrit Hellfire, Blitz, Bushido!)
          const amp = r.amp || [3, 1];
          out.bgRaster = {
            freq: r.freq || 0.4,
            ampX: amp[0] || 3,
            ampY: amp[1] || 1,
            spd: r.spd || 2,
            age: t - dly,
            weight: fadeW,
          };
          addLbl('래스터 파동 왜곡');
        } else if (r.type === 10) {
          // Cutting (Odin Zantetsuken horizontal sprite slice!)
          out.entityCut = {
            progress: u,
            range: r.cutRange || 8.0,
            height: r.cutH != null ? r.cutH : 0.5,
          };
          addLbl('수평 절단');
        } else if (r.type === 15 && r.maxPos) {
          // Gravija / MoveObject vertical gravity crush/lift
          const lift = Math.sin(u * Math.PI);
          out.targetMove = out.targetMove || { dx: 0, dy: 0 };
          out.targetMove.dx += (r.maxPos[0] || 0) * lift * VFX_SCALE;
          out.targetMove.dy -= (r.maxPos[1] || 0) * lift * VFX_SCALE;
          addLbl('중력 압착');
        } else if (r.type === 42) {
          // SwitchSpriteIndex (Chadarnook / Boss phase form shift flash!)
          out.entityFlash = { r: 1, g: 1, b: 1, weight: Math.min(0.85, Math.sin(u * Math.PI) * 0.85) };
          addLbl('폼 전환');
        } else if (r.type === 43) {
          // MirageDive special flash/vanish choreo
          out.entityFlash = { r: 0.75, g: 0.95, b: 1.0, weight: Math.min(0.65, fadeW * 0.65) };
          addLbl('미라지 다이브');
        } else if (r.type === 22 && r.bgTex) {
          // ChangeBackGround (Mog's 8 Dances!)
          out.bgOverrideTex = r.bgTex;
          addLbl('지형 배경 전환');
        } else if (r.type === 26) {
          // Afterimage (Sabin Phantom Rush / Mirage Dive trailing silhouettes!)
          out.casterAfterimage = {
            size: Math.min(10, Math.max(3, r.aiSize || 5)),
            life: Math.max(0.1, r.aiLife || 0.16),
            alpha: Math.min(0.75, Math.max(0.25, r.aiAlpha || 0.5)),
          };
          addLbl('잔상 연출');
        } else if (r.type === 28) {
          // TargetMove (Suplex lifting enemy +250u into the sky and slamming back down!)
          const kx = r.cx ? sampleCurve(r.cx, u, u) : u;
          const ky = r.cy ? sampleCurve(r.cy, u, u) : u;
          const inj = r.endInj || [0, 0];
          out.targetMove = {
            dx: (inj[0] || 0) * kx * VFX_SCALE,
            dy: -(inj[1] || 0) * ky * VFX_SCALE,
          };
          addLbl('타겟 공중 투척');
        } else if (r.type === 29) {
          // WhiteOut (Dramatic full-stage white flash on Ultima/Esper/Desperation climax!)
          const ww = Math.max(0, Math.min(0.85, fadeW * 0.8));
          if (ww > out.screenWhite) out.screenWhite = ww;
          addLbl('화이트아웃');
        } else if (r.type === 32) {
          // CharaReverse (Suplex 180-degree upside-down enemy flip!)
          out.targetFlipY = true;
          addLbl('상하 반전');
        } else if (r.type === 40) {
          // ShakeEntity
          out.targetMove = out.targetMove || { dx: 0, dy: 0 };
          out.targetMove.dx += Math.sin(t * 58) * 5 * fadeW;
        }
      }

      if (hasCasterMove) out.casterMove = curCaster;
      if (latestMotion) {
        out.casterMotion = latestMotion;
        out.casterFlipX = latestMotionFlip;
      }
      return out;
    }

    isDone() {
      const hasTrailPts = this.trailStates && this.trailStates.some((t) => t.pts.length > 0);
      return this.age >= this.duration && this.particles.length === 0 && !hasTrailPts;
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
          const spDelay = sp.spawnDelay || 0;
          if (this.age < spDelay) continue;
          const localAge = this.age - spDelay;

          const cur = evalNodeState(sp, localAge);
          if (!cur.active) continue;

          const im = loadImage(sp.tex);
          if (!im || !im.complete || !im.naturalWidth) continue;

          let rect = sp.rect || [0, 0, im.naturalWidth, im.naturalHeight];
          if (sp.anim && sp.anim.sprite && sp.anim.rects) {
            const ri = sampleStepTrack(sp.anim.sprite, Math.min(localAge, sp.anim.dur || localAge), 0);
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

          const anc = sp.flight ? this._evalFlightAnchor(sp.flight, sst.anchor) : sst.anchor;
          const cx = anc.x + cur.x * VFX_SCALE;
          const cy = anc.y - cur.y * VFX_SCALE;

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
          const spMat = sp.mat;
          const spR = col[0] * (cur.rgb ? cur.rgb[0] : 1);
          const spG = col[1] * (cur.rgb ? cur.rgb[1] : 1);
          const spB = col[2] * (cur.rgb ? cur.rgb[2] : 1);
          const needTint = !!(spMat || cur.rgb || spR < 0.97 || spG < 0.97 || spB < 0.97);
          const spFx = spMat ? {
            polar: !!spMat.polar, cutoff: spMat.cutoff || 0, pixelate: spMat.pixelate || 0,
            em: spMat.em || null, reduce: spMat.reduce || null,
          } : null;
          const spCanvas = needTint
            ? getTintedCanvas(sp.tex, spR, spG, spB, !!(spMat && spMat.baseToAlpha), !!sp.additive && !(spMat && spMat.subtract), spMat && spMat.gradBlack, spMat && spMat.gradWhite, null, spMat && spMat.alphaEdge, !!(spMat && spMat.subtract), spFx)
            : im;
          if (spMat && spMat.subtract) ctx.globalCompositeOperation = 'source-over';
          if (spCanvas) {
            ctx.drawImage(spCanvas, sx, sy, sw, sh, drawX, drawY, Math.round(w), Math.round(h));
          }
          ctx.restore();
        }
      };

      // 2. Render non-foreground SpriteRenderers before particles
      drawSprites(false);

      // 2b. Render Unity TrailRenderers (Weapon TrailSlashes, Strago Traveler, Silence!)
      for (const tst of this.trailStates) {
        const tr = tst.tr;
        const isBack = tr.camType === 3;
        if (isBack !== wantBack) continue;
        if (tst.pts.length < 2) continue;
        const mat = tr.mat || {};
        const maxLife = Math.max(0.08, tr.time || 0.15);
        const baseW = Math.max(2, (tr.width || 8) * VFX_SCALE * 0.75);
        const additive = mat.additive !== false && !mat.subtract;
        // Resolve Square Enix 2-tone palette, ALPHA_EDGE_ON rim, or gradient color
        const gCol0 = sampleGradient(tr.grad, 0, [1, 1, 1, 1]);
        const colB = mat.gradBlack || (mat.alphaEdge ? mat.alphaEdge.slice(0, 3) : [gCol0[0], gCol0[1], gCol0[2]]);
        const colW = mat.gradWhite || colB;
        const mCol = mat.color || [1, 1, 1, 1];
        const rr = Math.min(255, Math.round(((colB[0] + colW[0]) * 0.5) * gCol0[0] * mCol[0] * 255));
        const gg = Math.min(255, Math.round(((colB[1] + colW[1]) * 0.5) * gCol0[1] * mCol[1] * 255));
        const bb = Math.min(255, Math.round(((colB[2] + colW[2]) * 0.5) * gCol0[2] * mCol[2] * 255));
        ctx.save();
        if (additive) ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const nPts = tst.pts.length;
        for (let i = 1; i < nPts; i++) {
          const p0 = tst.pts[i - 1], p1 = tst.pts[i];
          const uTail = 1 - i / (nPts - 1); // 0 at head, 1 at tail
          const ageFade = Math.max(0, 1 - (this.age - p1[2]) / maxLife);
          const wMult = tr.wCurve ? sampleCurve(tr.wCurve, uTail, 1 - uTail * 0.6) : (1 - uTail * 0.6);
          const lw = Math.max(1.2, baseW * wMult * ageFade);
          const aOut = Math.max(0, Math.min(0.92, ageFade * (1 - uTail * 0.45) * gCol0[3]));
          if (aOut <= 0.02) continue;
          ctx.strokeStyle = `rgba(${rr},${gg},${bb},${aOut.toFixed(3)})`;
          ctx.lineWidth = lw;
          ctx.beginPath();
          ctx.moveTo(p0[0], p0[1]);
          ctx.lineTo(p1[0], p1[1]);
          ctx.stroke();
          // Crisp bright hot core on slash arc!
          ctx.strokeStyle = `rgba(255,255,255,${(aOut * 0.55).toFixed(3)})`;
          ctx.lineWidth = Math.max(0.8, lw * 0.34);
          ctx.beginPath();
          ctx.moveTo(p0[0], p0[1]);
          ctx.lineTo(p1[0], p1[1]);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 3. Render ParticleSystem particles belonging to this camera layer
      for (const p of this.particles) {
        if (p.invisible) continue;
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
          const anc = p.st.liveAnchor || p.st.anchor;
          px = anc.x + wx * VFX_SCALE;
          py = anc.y - wy * VFX_SCALE;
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

        // Subtle organic turbulence from Unity NoiseModule (position/size modulation)
        if (p.noise) {
          const [nstr, nfrq, npos, nsz] = p.noise;
          const np = p.age * Math.max(0.5, nfrq) * 5.5 + p.seed;
          if (npos > 0.01) {
            px += Math.sin(np) * nstr * npos * VFX_SCALE * 3.0;
            py += Math.cos(np * 1.17) * nstr * npos * VFX_SCALE * 3.0;
          }
          if (nsz > 0.01) {
            const ns = 1 + Math.sin(np * 1.3) * Math.min(0.35, nstr * nsz * 0.5);
            curW *= ns; curH *= ns;
          }
        }

        // v5/v6 TrailModule: draw glowing tapering ribbon behind moving particle (even for trail-only emitters with sizeX=0 like ef_ff6_statconfuse!)
        if (p.trailPts && p.trailPts.length >= 2) {
          const fallbackCol = p.gradWhite ? [p.gradWhite[0], p.gradWhite[1], p.gradWhite[2], 1]
            : (p.gradBlack ? [p.gradBlack[0], p.gradBlack[1], p.gradBlack[2], 1] : (p.color || [1, 1, 1, 1]));
          const rgbaT = sampleGradient(p.grad, u, fallbackCol);
          const baseTr = curW >= 1 ? curW * 0.28 : 1.4;
          const trW = Math.max(1.2, Math.min(3.5, baseTr * ((p.trail && p.trail[1]) || 0.7)));
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.lineCap = 'round';
          for (let ti = 1; ti < p.trailPts.length; ti++) {
            const frac = ti / p.trailPts.length;
            ctx.strokeStyle = `rgba(${Math.round(rgbaT[0]*255)},${Math.round(rgbaT[1]*255)},${Math.round(rgbaT[2]*255)},${(frac * 0.72 * emAlpha).toFixed(3)})`;
            ctx.lineWidth = Math.max(0.9, trW * frac);
            ctx.beginPath();
            ctx.moveTo(p.trailPts[ti - 1][0], p.trailPts[ti - 1][1]);
            ctx.lineTo(p.trailPts[ti][0], p.trailPts[ti][1]);
            ctx.stroke();
          }
          ctx.restore();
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

        const stCur = p.st && p.st.curState;
        const liveGw = (stCur && stCur.gw) ? stCur.gw : p.gradWhite;
        const liveUvOff = (stCur && stCur.uvOff) ? stCur.uvOff : null;
        const hasV8Fx = p.polar || p.cutoff || p.dissolve || p.pixelate || p.em || p.reduce || p.maskScroll || p.noiseFx;
        const pFx = hasV8Fx ? {
          polar: p.polar,
          tileX: p.tileX,
          tileY: p.tileY,
          scrollPhaseX: p.polar ? (p.scrollX * p.age + (liveUvOff ? liveUvOff[0] : 0)) : 0,
          scrollPhaseY: p.polar ? (p.scrollY * p.age + (liveUvOff ? liveUvOff[1] : 0)) : 0,
          cutoff: p.cutoff,
          dissolve: p.dissolve,
          dissolveProg: p.dissolve ? u : 0,
          pixelate: p.pixelate,
          em: p.em,
          reduce: p.reduce,
          maskScrollX: p.maskScroll ? (p.maskScroll[0] * p.age) : 0,
          maskScrollY: p.maskScroll ? (p.maskScroll[1] * p.age) : 0,
          noiseFx: p.noiseFx,
          noisePhaseX: p.noiseFx ? (p.noiseFx[1] * p.age) : 0,
          noisePhaseY: p.noiseFx ? (p.noiseFx[2] * p.age) : 0,
        } : null;
        if (p.scaleAlpha) {
          const saMul = 0.55 + 0.45 * alpha;
          curW *= saMul;
          curH *= saMul;
        }
        const tc = getTintedCanvas(p.tex, rgba[0], rgba[1], rgba[2], p.baseToAlpha, p.additive, p.gradBlack, liveGw, p.maskTex, p.alphaEdge, p.subtract, pFx);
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
        if (p.additive && !p.subtract) ctx.globalCompositeOperation = 'lighter';
        ctx.translate(Math.round(px), Math.round(py));
        if (rotRad) ctx.rotate(rotRad);
        const fx = ((p.flip && p.flip[0] > 0.5) ? -1 : 1) * (p.matFlipX ? -1 : 1);
        const fy = (p.flip && p.flip[1] > 0.5) ? -1 : 1;
        if (fx < 0 || fy < 0) ctx.scale(fx, fy);

        // Unity ParticleSystemRenderer.m_Pivot: pivot.y = +0.5 shifts quad UP (Canvas -Y) by 0.5*H!
        const pvx = (p.pivot && p.pivot[0]) || 0;
        const pvy = (p.pivot && p.pivot[1]) || 0;
        const drawX = -curW * 0.5 + pvx * curW;
        const drawY = -curH * 0.5 - pvy * curH;

        if (p.uv && (p.uv[0] > 1 || p.uv[1] > 1)) {
          const tx = p.uv[0], ty = p.uv[1];
          // Support both v6 6-tuple [tx, ty, cycles, startFrame, animType, rowIdx] and legacy [tx, ty, fps]
          const isV6Uv = p.uv.length >= 6;
          const cyc = isV6Uv ? Math.max(0.1, p.uv[2] || 1) : 1;
          const sf = isV6Uv ? (p.uv[3] || 0) : 0;
          const animType = isV6Uv ? (p.uv[4] || 0) : 0;
          const rowIdx = isV6Uv ? (p.uv[5] || 0) : 0;
          let colIdx = 0, rowCur = 0;
          if (animType === 1) {
            // SingleRow animationType: cycle across tx columns on locked rowIdx!
            const phase = ((sf + u * cyc) % 1 + 1) % 1;
            colIdx = Math.min(tx - 1, Math.floor(phase * tx));
            rowCur = ((rowIdx % ty) + ty) % ty;
          } else {
            // WholeSheet animationType: multi-cycle flipbook across all tx * ty frames!
            const total = tx * ty;
            const phase = cyc > 1.001 ? (((sf + u * cyc) % 1 + 1) % 1) : Math.min(0.9999, sf + u * cyc);
            const fi = Math.min(total - 1, Math.floor(phase * total));
            colIdx = fi % tx;
            rowCur = Math.floor(fi / tx);
          }
          const cw = tc.width / tx;
          const ch = tc.height / ty;
          ctx.drawImage(tc, colIdx * cw, rowCur * ch, cw, ch, drawX, drawY, curW, curH);
        } else if (!p.polar && (Math.abs(p.scrollX) > 0.01 || Math.abs(p.scrollY) > 0.01 || p.tileX > 1.05 || p.tileY > 1.05 || (liveUvOff && (Math.abs(liveUvOff[0]) > 0.01 || Math.abs(liveUvOff[1]) > 0.01)))) {
          // Real-time Unity Shader UV Tiling & Scrolling (_BaseScrollX/Y, _TileX/Y + AnimationClip _BaseOffsetX/Y!)
          const tX = Math.max(1, Math.min(4, Math.round(p.tileX || 1)));
          const tY = Math.max(1, Math.min(4, Math.round(p.tileY || 1)));
          const cellW = curW / tX;
          const cellH = curH / tY;
          const offX = (((p.scrollX * p.age + (liveUvOff ? liveUvOff[0] : 0)) % 1) + 1) % 1;
          const offY = (((-(p.scrollY * p.age + (liveUvOff ? liveUvOff[1] : 0))) % 1) + 1) % 1;
          ctx.beginPath();
          ctx.rect(drawX, drawY, curW, curH);
          ctx.clip();
          const startX = drawX - offX * cellW;
          const startY = drawY - offY * cellH;
          for (let ix = 0; ix <= tX; ix++) {
            for (let iy = 0; iy <= tY; iy++) {
              ctx.drawImage(tc, startX + ix * cellW, startY + iy * cellH, cellW + 0.5, cellH + 0.5);
            }
          }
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

  // Authentic FF6 Status Condition -> Real Unity ef_ff0_stat* / ef_ff6_stat* VFX Prefabs!
  const STATUS_VFX_MAP = Object.freeze({
    6:  'ef_ff6_statsilence',
    7:  'ef_ff6_statsleep',
    9:  'ef_ff6_statblind',
    10: 'ef_ff6_statpoison',
    11: 'ef_ff0_statmineralization',
    12: 'ef_ff6_statconfuse',
    21: 'ef_ff0_stathaste',
    22: 'ef_ff0_statshell',
    23: 'ef_ff0_statproteus',
    24: 'ef_ff0_statreflex',
    25: 'ef_ff0_statslow',
    26: 'ef_ff0_statstop',
  });
  let statusPreloadStarted = false;
  function preloadStatusVfx() {
    if (statusPreloadStarted) return;
    statusPreloadStarted = true;
    Object.values(STATUS_VFX_MAP).forEach((name) => { loadVfxPrefab(name); });
  }

  /**
   * Draw authentic FF6 status ailment & buff visual overlays directly on units,
   * powered by the 13 real extracted Unity ef_ff6_stat* & ef_ff0_stat* VFX prefabs!
   */
  function drawStatusOverlays(ctx, unit, tSec, F, dt) {
    if (!unit || unit.hp <= 0 || !unit.conds || unit.conds.size === 0 || !F) return;
    preloadStatusVfx();
    const x = unit.x;
    const y = unit.y;
    const stepDt = Math.min(0.05, Math.max(0.008, dt || 1 / 60));
    if (!unit._statVfx) unit._statVfx = new Map();

    // Remove expired status VfxInstances
    for (const cid of unit._statVfx.keys()) {
      if (!unit.conds.has(cid)) unit._statVfx.delete(cid);
    }

    const handledByUnity = new Set();
    const boxW = (unit._box && unit._box.w) || 53;
    const boxH = (unit._box && unit._box.h) || 53;

    // 1. Play real Unity ParticleSystem / SpriteRenderer & OverrideColor status prefabs!
    let haloIdx = 0;
    const baseBox = { x, y, w: boxW, h: boxH };
    for (const cid of unit.conds) {
      const pfName = STATUS_VFX_MAP[cid];
      if (!pfName) continue;
      const pf = vfxJsonCache.get(pfName);
      if (!pf) continue;

      if ((pf.emitters && pf.emitters.length) || (pf.sprites && pf.sprites.length)) {
        handledByUnity.add(cid);
        let inst = unit._statVfx.get(cid);
        if (!inst || inst.isDone()) {
          inst = new VfxInstance(pf, [baseBox], { silent: true });
          unit._statVfx.set(cid, inst);
        }
        // Keep status VFX anchored to live unit position while preserving authentic Unity PositionType (e.g. CenterTop)!
        for (const st of inst.emitterStates) {
          const ap = applyPositionType(baseBox, st.em.posType || pf.positionType || 5);
          st.anchor.x = ap.x; st.anchor.y = ap.y;
        }
        for (const sst of inst.spriteStates) {
          const ap = applyPositionType(baseBox, sst.sp.posType || pf.positionType || 5);
          sst.anchor.x = ap.x; sst.anchor.y = ap.y;
        }
        inst.update(stepDt);
        inst.drawFront(ctx);
      } else if (pf.reactions && pf.reactions.length) {
        // Authentic Square Enix OverrideColor (type=13) / DamageColor (type=2) pulsing halo from real Unity prefab!
        const rec = pf.reactions[0];
        const dur = Math.max(0.5, rec.play || pf.duration || 1.5);
        const u = ((tSec + haloIdx * 0.35) % dur) / dur;
        const rgba = rec.tintGrad ? sampleGradient(rec.tintGrad, u, [1, 1, 1, 1]) : (rec.ovrCol || [1, 1, 1, 1]);
        const pulse = 0.42 + 0.38 * Math.sin(u * Math.PI * 2);
        const cr = Math.round(rgba[0] * 255), cg = Math.round(rgba[1] * 255), cb = Math.round(rgba[2] * 255);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(${cr},${cg},${cb},${pulse.toFixed(2)})`;
        ctx.lineWidth = cid === F.COND.STOP ? 2.5 : 1.8;
        const r = Math.max(17, boxW * 0.35) + haloIdx * 3.5 + Math.sin(tSec * 6 + cid) * 2.0;
        ctx.beginPath();
        ctx.ellipse(x, y, r, Math.max(19, boxH * 0.40) + haloIdx * 2.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        haloIdx++;
        handledByUnity.add(cid);
      }
    }

    ctx.save();

    if (unit.conds.has(F.COND.POISON) && !handledByUnity.has(F.COND.POISON)) {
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

    if (unit.conds.has(F.COND.BLIND) && !handledByUnity.has(F.COND.BLIND)) {
      const im = COND_IMGS.blind;
      if (im && im.complete && im.naturalWidth > 0) {
        ctx.globalAlpha = 0.85;
        ctx.drawImage(im, Math.round(x - 10), Math.round(y - 20), 20, 14);
        ctx.globalAlpha = 1;
      }
    }

    if (unit.conds.has(F.COND.SLEEP) && !handledByUnity.has(F.COND.SLEEP)) {
      const lift = (tSec * 14) % 14;
      ctx.font = '800 11px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3; ctx.strokeStyle = '#050814';
      ctx.fillStyle = '#93c5fd';
      ctx.strokeText('Zzz', x + 10, y - 16 - lift * 0.5);
      ctx.fillText('Zzz', x + 10, y - 16 - lift * 0.5);
    }

    if (unit.conds.has(F.COND.CONFUSE) && !handledByUnity.has(F.COND.CONFUSE)) {
      for (let i = 0; i < 3; i++) {
        const ang = tSec * 5 + (i * Math.PI * 2) / 3;
        const sx = x + Math.cos(ang) * 13;
        const sy = y - 20 + Math.sin(ang) * 4;
        ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#ffffff';
        ctx.fillRect(Math.round(sx - 2), Math.round(sy - 2), 4, 4);
      }
    }

    if ((unit.conds.has(F.COND.STOP) && !handledByUnity.has(F.COND.STOP)) || unit.conds.has(F.COND.FREEZE)) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 1.5;
      ctx.fillRect(Math.round(x - 18), Math.round(y - 24), 36, 44);
      ctx.strokeRect(Math.round(x - 18), Math.round(y - 24), 36, 44);
    }

    if ((unit.conds.has(F.COND.PROTECT) && !handledByUnity.has(F.COND.PROTECT)) || (unit.conds.has(F.COND.SHELL) && !handledByUnity.has(F.COND.SHELL))) {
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

  /**
   * Merge active EffectReactionInspector choreography states from all playing VfxInstances.
   */
  function mergeReactionStates(vfxList) {
    const agg = {
      shakeX: 0, shakeY: 0,
      bgTint: null, bgRaster: null, bgOverrideTex: '',
      screenInvert: 0, screenWhite: 0,
      entityFlash: null, entityTint: null, entityCut: null,
      entityDissolve: 0, entityShudder: null, morphSwap: false,
      casterMove: null, targetMove: null, targetFlipY: false,
      partyMoves: null,
      casterAfterimage: null, casterMotion: '', casterFlipX: false,
      multiSprites: [], dice: [],
      activeLabels: [],
    };
    const seen = new Set();
    for (const v of (vfxList || [])) {
      if (!v || typeof v.getReactionState !== 'function') continue;
      const st = v.getReactionState();
      agg.shakeX += st.shakeX;
      agg.shakeY += st.shakeY;
      if (st.bgTint) agg.bgTint = st.bgTint;
      if (st.bgRaster) agg.bgRaster = st.bgRaster;
      if (st.bgOverrideTex) agg.bgOverrideTex = st.bgOverrideTex;
      if (st.screenInvert > agg.screenInvert) agg.screenInvert = st.screenInvert;
      if (st.screenWhite > agg.screenWhite) agg.screenWhite = st.screenWhite;
      if (st.entityFlash) agg.entityFlash = st.entityFlash;
      if (st.entityTint) agg.entityTint = st.entityTint;
      if (st.entityCut) agg.entityCut = st.entityCut;
      if (st.entityDissolve > agg.entityDissolve) agg.entityDissolve = st.entityDissolve;
      if (st.entityShudder) agg.entityShudder = st.entityShudder;
      if (st.morphSwap) agg.morphSwap = true;
      if (st.casterMove) agg.casterMove = st.casterMove;
      if (st.targetMove) agg.targetMove = st.targetMove;
      if (st.partyMoves) agg.partyMoves = st.partyMoves;
      if (st.targetFlipY) agg.targetFlipY = true;
      if (st.casterAfterimage) agg.casterAfterimage = st.casterAfterimage;
      if (st.casterMotion) { agg.casterMotion = st.casterMotion; agg.casterFlipX = st.casterFlipX; }
      if (st.multiSprites && st.multiSprites.length) agg.multiSprites.push(...st.multiSprites);
      if (st.dice && st.dice.length) agg.dice.push(...st.dice);
      for (const l of st.activeLabels) {
        if (!seen.has(l)) { seen.add(l); agg.activeLabels.push(l); }
      }
    }
    return agg;
  }

  /**
   * Draw ReactitonType.MultiSprite (type=8): scrolling tinted translucent overlays (Hastega, Slowga, Regen, Star Prism!).
   */
  function drawMultiSpriteOverlay(ctx, rState) {
    if (!rState || !rState.multiSprites || !rState.multiSprites.length) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, STAGE_W, STAGE_H);
    ctx.clip();
    for (const ms of rState.multiSprites) {
      const col = ms.color || [1, 1, 1, 1];
      const tc = getTintedCanvas(ms.tex, col[0], col[1], col[2], true, true, null, null, null);
      if (!tc) continue;
      const tileW = Math.max(96, Math.round(tc.width * VFX_SCALE));
      const tileH = Math.max(96, Math.round(tc.height * VFX_SCALE));
      const sx = (ms.scroll && ms.scroll[0]) || 0;
      const sy = (ms.scroll && ms.scroll[1]) || 0;
      const offX = ((((sx * ms.age * tileW) % tileW) + tileW) % tileW);
      const offY = ((((-sy * ms.age * tileH) % tileH) + tileH) % tileH);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.max(0.08, Math.min(0.55, (ms.fade || 1) * 0.44 * (col[3] || 1)));
      for (let x = -tileW + offX; x < STAGE_W; x += tileW) {
        for (let y = -tileH + offY; y < STAGE_H; y += tileH) {
          ctx.drawImage(tc, Math.round(x), Math.round(y), tileW + 1, tileH + 1);
        }
      }
    }
    ctx.restore();
  }

  /**
   * Draw ReactitonType.Dice (type=37): Setzer's authentic tumbling 6-face FF6 Dice / Fixed Dice sprites!
   */
  function drawDiceOverlay(ctx, rState, targetAnchor) {
    if (!rState || !rState.dice || !rState.dice.length) return;
    const base = targetAnchor || { x: 175, y: 168 };
    const n = rState.dice.length;
    ctx.save();
    for (let i = 0; i < n; i++) {
      const d = rState.dice[i];
      const faces = d.faces;
      if (!faces || !faces.length) continue;
      const settling = d.age >= 0.65;
      const fIdx = settling
        ? ((d.posIdx * 2 + 5) % faces.length)
        : (Math.floor(d.age * 16 + d.posIdx * 3) % faces.length);
      const face = faces[fIdx];
      const im = loadImage(face.tex);
      if (!im || !im.complete || !im.naturalWidth) continue;
      const rect = face.rect || [0, 0, im.naturalWidth, im.naturalHeight];
      const sw = Math.max(1, rect[2]), sh = Math.max(1, rect[3]);
      const sy = Math.max(0, im.naturalHeight - (rect[1] + sh));
      const dw = Math.round(sw * BATTLE_SCALE * 1.15);
      const dh = Math.round(sh * BATTLE_SCALE * 1.15);
      const spreadX = (d.posIdx - (n - 1) / 2) * 34;
      const bounceY = settling ? 0 : Math.abs(Math.sin(d.age * 11 + d.posIdx)) * 28;
      const dx = Math.round(base.x + spreadX);
      const dy = Math.round(base.y - 44 - bounceY);
      ctx.save();
      ctx.translate(dx, dy);
      if (!settling) ctx.rotate(d.age * 9 + d.posIdx);
      ctx.drawImage(im, rect[0], sy, sw, sh, Math.round(-dw / 2), Math.round(-dh / 2), dw, dh);
      ctx.restore();
    }
    ctx.restore();
  }

  /**
   * Draw Odin Zantetsuken horizontal sprite slice (ReactitonType.Cutting = 10)!
   */
  function drawCutMonster(ctx, img, dx, dy, dw, dh, cut) {
    if (!img || !img.complete || !img.naturalWidth) return;
    const hRatio = Math.max(0.2, Math.min(0.8, cut.height || 0.5));
    const p = Math.max(0, Math.min(1, cut.progress || 0));
    const slide = p * (cut.range || 8.0) * 3.6;
    const srcSplit = Math.round(img.naturalHeight * hRatio);
    const dstSplit = Math.round(dh * hRatio);
    ctx.save();
    ctx.globalAlpha = Math.max(0.15, 1 - Math.max(0, p - 0.55) * 1.8);
    // Bottom half stays anchored
    ctx.drawImage(img, 0, srcSplit, img.naturalWidth, img.naturalHeight - srcSplit, Math.round(dx), Math.round(dy + dstSplit), Math.round(dw), Math.round(dh - dstSplit));
    // Top half slides diagonally off!
    ctx.drawImage(img, 0, 0, img.naturalWidth, srcSplit, Math.round(dx + slide), Math.round(dy - slide * 0.25), Math.round(dw), dstSplit);
    // Crisp glowing blade cut flash along the seam during first 45%
    if (p < 0.45) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255, 250, 220, ${(1 - p / 0.45).toFixed(2)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(dx - 16, dy + dstSplit + 3);
      ctx.lineTo(dx + dw + slide + 16, dy + dstSplit - 3);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Compute CSS canvas filter / alpha for active Entity DamageColor / Tint reactions.
   */
  function getEntityReactionStyle(rState) {
    if (!rState) return { filter: 'none', alpha: 1 };
    let filter = 'none';
    let alpha = 1;
    if (rState.entityTint) {
      const et = rState.entityTint;
      if (et.a < 0.95) alpha = Math.max(0.15, lerp(1, et.a, et.weight));
      if (et.mode === 'add' && et.weight > 0.1) {
        const hue = et.r > et.b ? -15 : 190;
        filter = `brightness(${(1 + et.weight * 0.55).toFixed(2)}) saturate(${(1 + et.weight * 1.6).toFixed(2)}) hue-rotate(${hue}deg)`;
      }
    }
    if (rState.entityFlash && rState.entityFlash.weight > 0.12) {
      const ef = rState.entityFlash;
      const hue = ef.b > ef.r ? 185 : (ef.g > 0.5 ? 25 : -10);
      filter = `brightness(${(1 + ef.weight * 1.4).toFixed(2)}) sepia(${(ef.weight * 0.65).toFixed(2)}) saturate(${(1 + ef.weight * 3.5).toFixed(2)}) hue-rotate(${hue}deg)`;
    }
    return { filter, alpha };
  }

  /**
   * Draw stage-wide post-processing reactions (ReactitonType.NegativePositive = 5 color inversion!).
   */
  function drawScreenPostFx(ctx, rState) {
    if (!rState) return;
    if (rState.screenInvert > 0.04) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, STAGE_W, STAGE_H);
      ctx.clip();
      ctx.globalCompositeOperation = 'difference';
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, rState.screenInvert).toFixed(3)})`;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      ctx.restore();
    }
    if (rState.screenWhite > 0.04) {
      ctx.save();
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.85, rState.screenWhite).toFixed(3)})`;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      ctx.restore();
    }
  }

  return {
    STAGE_W,
    STAGE_H,
    CANVAS_H,
    BATTLE_SCALE,
    VFX_SCALE,
    WORLD_ORIGIN,
    MOTION_TO_FRAME,
    loadImage,
    getTintedCanvas,
    loadVfxPrefab,
    registerVfxPrefab,
    getCastAuraVfxName,
    HERO_START_VFX,
    getHeroStartVfxName,
    drawGroundShadow,
    drawMonsterShadow,
    drawEncounterIntro,
    drawBattleBackground,
    drawMultiSpriteOverlay,
    drawDiceOverlay,
    drawAfterimageTrail,
    getUnitSpriteSize,
    applyPositionType,
    VfxInstance,
    mergeReactionStates,
    drawCutMonster,
    getEntityReactionStyle,
    drawScreenPostFx,
    drawDamagePopup,
    drawWeaponSwing,
    drawCursor,
    drawDissolvingMonster,
    STATUS_VFX_MAP,
    preloadStatusVfx,
    drawStatusOverlays,
    COND_IMGS,
  };
})();
