// FF6 Pixel Remaster - Authentic Unity ef_ff6_* VFX & Pixel DamageNumber Renderer
// Drives real extracted ParticleSystem emitters, TextureSheetAnimation UV tiles,
// Material additive/tint shaders, Esper SpriteRenderers, and Battle_Common_DamageNumber_0..9.png!
window.FF6VfxPlayer = (() => {
  'use strict';

  const TEX_BASE = '/media/textures/';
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

  // Preload FF6 authentic UI & Damage Number sprites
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

  async function loadVfxPrefab(vfxName) {
    if (!vfxName) return null;
    const key = vfxName.toLowerCase();
    if (vfxJsonCache.has(key)) return vfxJsonCache.get(key);
    try {
      const resp = await fetch(`/api/vfx/${encodeURIComponent(key)}.json`);
      if (!resp.ok) { vfxJsonCache.set(key, null); return null; }
      const data = await resp.json();
      // Kick off texture preloads immediately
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
    // Quantize RGB to 4-bit buckets to keep cache compact & blazingly fast
    const qr = Math.min(255, Math.max(0, Math.round(r * 255 / 24) * 24));
    const qg = Math.min(255, Math.max(0, Math.round(g * 255 / 24) * 24));
    const qb = Math.min(255, Math.max(0, Math.round(b * 255 / 24) * 24));
    const key = `${relPath}|${qr},${qg},${qb}|${baseToAlpha ? 1 : 0}|${additive ? 1 : 0}`;
    if (tintedCache.has(key)) return tintedCache.get(key);

    if (tintedCache.size > 320) {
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
        const lum = (sr * 0.299 + sg * 0.587 + sb * 0.114);
        if (baseToAlpha || additive) {
          // Luminance drives opacity smoothly so black backgrounds vanish cleanly
          const na = Math.min(sa, Math.round(lum * 1.15));
          px[i] = Math.min(255, Math.round(sr * rf * 1.15));
          px[i + 1] = Math.min(255, Math.round(sg * gf * 1.15));
          px[i + 2] = Math.min(255, Math.round(sb * bf * 1.15));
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
        const k = (u - a[0]) / span;
        return a[1] + (b[1] - a[1]) * k;
      }
    }
    return fallback;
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
   * Active VFX Playback Instance driven directly by a parsed Unity ef_ff6_* prefab.
   */
  class VfxInstance {
    constructor(prefab, anchors, opts) {
      this.prefab = prefab;
      this.anchors = anchors; // [{x, y}]
      this.opts = opts || {};
      this.age = 0;
      this.particles = [];
      this.duration = prefab ? Math.min(3.8, Math.max(0.65, prefab.duration || 1.2)) : 0.9;
      this.tintFallback = this.opts.fallbackColor || '#7dd3fc';
      this.isScreenWide = prefab && (
        prefab.positionType === 6 ||
        prefab.usageType === 1 ||
        (prefab.name && (prefab.name.includes('_esp') || prefab.name.includes('ultima') || prefab.name.includes('meteor')))
      );
      this.emitterStates = [];

      if (prefab && prefab.emitters && prefab.emitters.length) {
        // Limit emitter fan-out per target so even 44-emitter Bahamut runs smoothly at 60 FPS!
        const activeAnchors = this.isScreenWide
          ? [this._computeCenter(anchors)]
          : anchors.slice(0, 6);
        const usableEmitters = prefab.emitters.filter((em) => em.active !== false).slice(0, 32);

        for (const anchor of activeAnchors) {
          for (const em of usableEmitters) {
            this.emitterStates.push({
              em,
              anchor,
              rateAcc: 0,
              burstFired: (em.bursts || []).map(() => 0),
            });
          }
        }
      } else {
        // Procedural fallback burst if prefab missing
        this._spawnFallbackParticles(anchors);
      }
    }

    _computeCenter(anchors) {
      if (!anchors.length) return { x: 240, y: 150 };
      let sx = 0, sy = 0;
      anchors.forEach((a) => { sx += a.x; sy += a.y; });
      return { x: sx / anchors.length, y: sy / anchors.length };
    }

    _spawnFallbackParticles(anchors) {
      const col = this.tintFallback;
      anchors.forEach((a) => {
        for (let i = 0; i < 24; i++) {
          const ang = (Math.PI * 2 * i) / 24 + Math.random() * 0.3;
          const spd = 45 + Math.random() * 110;
          this.particles.push({
            x: a.x + (Math.random() - 0.5) * 20,
            y: a.y + (Math.random() - 0.5) * 20,
            vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 30,
            grav: 0, age: 0, life: 0.45 + Math.random() * 0.35,
            size: 6 + Math.random() * 10, rot: 0, vrot: 0,
            color: i % 3 === 0 ? [1, 1, 1, 1] : null,
            hex: i % 3 === 0 ? '#ffffff' : col,
            tex: '', additive: true, baseToAlpha: false, uv: null, grad: null, sizeCurve: null,
          });
        }
      });
    }

    _spawnFromEmitter(em, anchor) {
      if (this.particles.length >= 260) return;
      const pxPerUnit = this.isScreenWide ? 14 : 20;
      const ox = (em.pos ? em.pos[0] : 0) * pxPerUnit;
      const oy = -(em.pos ? em.pos[1] : 0) * pxPerUnit; // Unity Y-up -> Canvas Y-down
      const sx = em.shape ? (em.shape.sc ? em.shape.sc[0] : 1) : 1;
      const sy = em.shape ? (em.shape.sc ? em.shape.sc[1] : 1) : 1;
      const rad = Math.min(75, (em.shape ? em.shape.rad : 0.5) * pxPerUnit);

      let dx = 0, dy = 0, dirX = 0, dirY = -1;
      const stype = em.shape ? em.shape.type : -1;
      if (stype === 0 || stype === 10 || stype === 2) {
        // Sphere / Circle / Hemisphere
        const ang = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * rad;
        dx = Math.cos(ang) * r * Math.min(3, sx);
        dy = Math.sin(ang) * r * Math.min(3, sy);
        dirX = Math.cos(ang);
        dirY = Math.sin(ang);
      } else if (stype === 5 || stype === 15) {
        // Box
        dx = (Math.random() - 0.5) * Math.min(180, sx * pxPerUnit);
        dy = (Math.random() - 0.5) * Math.min(120, sy * pxPerUnit);
        dirX = (Math.random() - 0.5) * 0.6;
        dirY = -1;
      } else if (stype === 4 || stype === 8) {
        // Cone
        const coneRad = ((em.shape.ang || 25) * Math.PI) / 180;
        const ang = (Math.random() - 0.5) * 2 * coneRad;
        dx = (Math.random() - 0.5) * rad;
        dy = (Math.random() - 0.5) * rad * 0.5;
        dirX = Math.sin(ang);
        dirY = -Math.cos(ang);
      } else {
        const ang = Math.random() * Math.PI * 2;
        dx = (Math.random() - 0.5) * 14;
        dy = (Math.random() - 0.5) * 14;
        dirX = Math.cos(ang);
        dirY = Math.sin(ang);
      }

      const spd = randRange(em.speed[0], em.speed[1]) * pxPerUnit * 0.55;
      const ev = em.vel || [0, 0, 0];
      const vx = dirX * spd + ev[0] * pxPerUnit * 0.55;
      const vy = dirY * spd - ev[1] * pxPerUnit * 0.55;
      const life = Math.max(0.12, Math.min(2.4, randRange(em.life[0], em.life[1])));
      const rawSize = randRange(em.size[0], em.size[1]) * Math.max(Math.abs(em.scale ? em.scale[0] : 1), 0.3);
      // Map Unity particle size (0.5 .. 70) into crisp Canvas pixel size (12 .. 220)
      const pxSize = Math.max(10, Math.min(this.isScreenWide ? 240 : 145, rawSize * (this.isScreenWide ? 7.5 : 16)));
      const mat = em.mat || {};
      const mcol = mat.color || [1, 1, 1, 1];
      const pcol = em.color || [1, 1, 1, 1];
      const combinedColor = [
        pcol[0] * mcol[0],
        pcol[1] * mcol[1],
        pcol[2] * mcol[2],
        pcol[3] * mcol[3],
      ];

      this.particles.push({
        x: anchor.x + Math.max(-220, Math.min(220, ox)) + dx,
        y: anchor.y + Math.max(-130, Math.min(130, oy)) + dy,
        vx, vy,
        grav: (em.grav || 0) * 180,
        age: 0, life,
        size: pxSize,
        rot: randRange(em.rotZ[0], em.rotZ[1]) * Math.PI / 180 + ((em.rot || 0) * Math.PI / 180),
        vrot: (Math.random() - 0.5) * 0.8,
        color: combinedColor,
        tex: mat.tex || '',
        additive: mat.additive !== false,
        baseToAlpha: !!mat.baseToAlpha,
        uv: em.uv,
        grad: em.grad,
        sizeCurve: em.sizeCurve,
        order: em.order || 0,
      });
    }

    update(dt) {
      this.age += dt;
      // Spawn particles from Unity ParticleSystem emitters
      for (const st of this.emitterStates) {
        const em = st.em;
        const localT = this.age - (em.delay || 0);
        if (localT < 0) continue;

        // Bursts
        if (em.bursts && em.bursts.length) {
          em.bursts.forEach((b, bi) => {
            const [bt, cnt, cycles, interval] = b;
            const maxCyc = Math.max(1, Math.min(cycles || 1, 4));
            while (st.burstFired[bi] < maxCyc) {
              const triggerT = bt + st.burstFired[bi] * Math.max(0.02, interval || 0.05);
              if (localT >= triggerT) {
                st.burstFired[bi]++;
                const spawnCnt = Math.min(18, Math.max(1, cnt));
                for (let k = 0; k < spawnCnt; k++) this._spawnFromEmitter(em, st.anchor);
              } else {
                break;
              }
            }
          });
        }

        // Rate over time
        if (em.rate > 0 && (em.loop || localT <= Math.min(2.2, em.dur || 1.0))) {
          const cappedRate = Math.min(32, em.rate);
          st.rateAcc += cappedRate * dt;
          while (st.rateAcc >= 1.0) {
            st.rateAcc -= 1.0;
            this._spawnFromEmitter(em, st.anchor);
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
        p.vy += p.grav * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
      }
    }

    isDone() {
      return this.age >= this.duration && this.particles.length === 0;
    }

    draw(ctx) {
      // 1. Reaction screen darkening/fade for big spells & Espers
      if (this.isScreenWide && this.age < this.duration) {
        const env = Math.sin(Math.min(1, this.age / this.duration) * Math.PI);
        ctx.save();
        ctx.fillStyle = `rgba(4, 8, 28, ${(0.52 * env).toFixed(3)})`;
        ctx.fillRect(0, 0, 640, 272);
        ctx.restore();
      }

      // 2. Render Esper / Skill SpriteRenderers (e.g., Ifrit, Shiva, Bahamut, Odin!)
      if (this.prefab && this.prefab.sprites && this.prefab.sprites.length && this.age < this.duration) {
        const env = Math.sin(Math.min(1, this.age / Math.min(2.2, this.duration)) * Math.PI);
        const center = this._computeCenter(this.anchors);
        for (const sp of this.prefab.sprites) {
          if (!sp.tex) continue;
          const im = loadImage(sp.tex);
          if (!im || !im.complete || !im.naturalWidth) continue;
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, env * 1.15));
          const sx = Math.min(2.4, Math.max(0.8, Math.abs(sp.scale ? sp.scale[0] : 1)));
          const sy = Math.min(2.4, Math.max(0.8, Math.abs(sp.scale ? sp.scale[1] : 1)));
          const w = Math.min(260, im.naturalWidth * 0.9 * sx);
          const h = Math.min(220, im.naturalHeight * 0.9 * sy);
          const cx = this.isScreenWide ? 240 : center.x;
          const cy = this.isScreenWide ? 132 : center.y - 16;
          ctx.translate(Math.round(cx), Math.round(cy));
          if (sp.rot) ctx.rotate((sp.rot * Math.PI) / 180);
          ctx.drawImage(im, Math.round(-w / 2), Math.round(-h / 2), Math.round(w), Math.round(h));
          ctx.restore();
        }
      }

      // 3. Render ParticleSystem particles
      for (const p of this.particles) {
        const u = Math.min(1, p.age / p.life);
        const szMult = sampleCurve(p.sizeCurve, u, 1.0);
        const curSize = Math.max(2, p.size * Math.max(0.05, szMult));

        if (!p.tex) {
          // Procedural fallback orb
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = Math.max(0, (1 - u) * 0.85);
          ctx.fillStyle = p.hex || this.tintFallback;
          ctx.beginPath();
          ctx.arc(p.x, p.y, curSize * 0.35, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          continue;
        }

        const rgba = sampleGradient(p.grad, u, p.color || [1, 1, 1, 1]);
        // Smooth fade-out tail if gradient has no explicit alpha fade
        const autoFade = p.grad && p.grad.a && p.grad.a.length ? 1.0 : Math.sin(u * Math.PI);
        const alpha = Math.max(0, Math.min(1, rgba[3] * autoFade));
        if (alpha <= 0.01) continue;

        const tc = getTintedCanvas(p.tex, rgba[0], rgba[1], rgba[2], p.baseToAlpha, p.additive);
        if (!tc) continue;

        ctx.save();
        ctx.globalAlpha = alpha;
        if (p.additive) ctx.globalCompositeOperation = 'lighter';
        ctx.translate(Math.round(p.x), Math.round(p.y));
        if (p.rot) ctx.rotate(p.rot);

        // UV flipbook tile slicing (TextureSheetAnimation)
        if (p.uv && (p.uv[0] > 1 || p.uv[1] > 1)) {
          const [tx, ty] = p.uv;
          const total = tx * ty;
          const fi = Math.min(total - 1, Math.floor(u * total));
          const col = fi % tx;
          const row = Math.floor(fi / tx);
          const cw = tc.width / tx;
          const ch = tc.height / ty;
          ctx.drawImage(tc, col * cw, row * ch, cw, ch, -curSize / 2, -curSize / 2, curSize, curSize);
        } else {
          ctx.drawImage(tc, -curSize / 2, -curSize / 2, curSize, curSize);
        }
        ctx.restore();
      }
    }
  }

  /**
   * Draw authentic FF6 Pixel Remaster Damage Number (using Battle_Common_DamageNumber_0..9.png & Miss_1.png!)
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
      const w = MISS_IMG.naturalWidth * 0.62;
      const h = MISS_IMG.naturalHeight * 0.62;
      ctx.drawImage(MISS_IMG, Math.round(x - w / 2), Math.round(y - h / 2), Math.round(w), Math.round(h));
      ctx.restore();
      return;
    }

    const digitsOnly = text.replace(/^\+/, '');
    const allDigits = /^\d+$/.test(digitsOnly) && DIGIT_IMGS[0] && DIGIT_IMGS[0].complete && DIGIT_IMGS[0].naturalWidth > 0;

    if (allDigits) {
      const scale = popup.crit ? 0.62 : 0.52;
      const digitW = Math.round(DIGIT_IMGS[0].naturalWidth * scale);
      const digitH = Math.round(DIGIT_IMGS[0].naturalHeight * scale);
      const spacing = Math.round(digitW * 0.78);
      const totalW = spacing * (digitsOnly.length - 1) + digitW;
      let startX = Math.round(x - totalW / 2);

      // Tint via CSS filter for green Heal / gold Crit / white Normal
      if (popup.heal) {
        ctx.filter = 'sepia(1) saturate(5) hue-rotate(85deg) brightness(1.2)';
      } else if (popup.crit) {
        ctx.filter = 'sepia(1) saturate(6) hue-rotate(8deg) brightness(1.35)';
      } else if (popup.resType === 'weak') {
        ctx.filter = 'sepia(1) saturate(4) hue-rotate(340deg) brightness(1.25)';
      }

      for (let i = 0; i < digitsOnly.length; i++) {
        const d = digitsOnly.charCodeAt(i) - 48;
        const im = DIGIT_IMGS[d];
        if (im && im.complete) {
          // Subtle per-digit FF6 wave stagger
          const waveY = a < 0.32 ? Math.sin(Math.min(1, Math.max(0, (a - i * 0.035) / 0.24)) * Math.PI) * -9 : 0;
          ctx.drawImage(im, startX + i * spacing, Math.round(y - digitH / 2 + waveY), digitW, digitH);
        }
      }
      ctx.filter = 'none';
    } else {
      // Status / Special label (e.g., BUFF, 무효, GUARD, 독, 슬리플)
      ctx.font = '900 16px "Malgun Gothic", "Consolas", sans-serif';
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
      ctx.strokeText(popup.sub, x, y - 18);
      ctx.fillStyle = popup.heal ? '#86efac' : '#fde047';
      ctx.fillText(popup.sub, x, y - 18);
    }

    ctx.restore();
  }

  // Draw authentic FF6 Weapon Swing arc using Battle/BattleWeapon/WP_FF6_xx/Default_00.png!
  function drawWeaponSwing(ctx, x, y, weaponSpriteRel, progress) {
    if (!weaponSpriteRel || progress < 0 || progress > 1) return;
    const im = loadImage(weaponSpriteRel);
    if (!im || !im.complete || !im.naturalWidth) return;
    ctx.save();
    ctx.translate(Math.round(x - 18), Math.round(y - 2));
    // Swing arc from +55deg to -95deg
    const ang = lerp(0.95, -1.65, progress);
    ctx.rotate(ang);
    const w = im.naturalWidth * 1.5;
    const h = im.naturalHeight * 1.5;
    ctx.drawImage(im, -w * 0.85, -h * 0.5, w, h);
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
      // Pseudo-random per-strip dissolve threshold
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

    // Poison: rising purple bubbles using real extracted Common_Conditon_Effect_Poison.png!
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

    // Blind: authentic extracted Common_Conditon_Effect_Blind.png mist near head
    if (unit.conds.has(F.COND.BLIND)) {
      const im = COND_IMGS.blind;
      if (im && im.complete && im.naturalWidth > 0) {
        ctx.globalAlpha = 0.85;
        ctx.drawImage(im, Math.round(x - 10), Math.round(y - 20), 20, 14);
        ctx.globalAlpha = 1;
      }
    }

    // Sleep: floating animated Zzz
    if (unit.conds.has(F.COND.SLEEP)) {
      const lift = (tSec * 14) % 14;
      ctx.font = '800 11px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3; ctx.strokeStyle = '#050814';
      ctx.fillStyle = '#93c5fd';
      ctx.strokeText('Zzz', x + 10, y - 16 - lift * 0.5);
      ctx.fillText('Zzz', x + 10, y - 16 - lift * 0.5);
    }

    // Confuse: orbiting golden stars
    if (unit.conds.has(F.COND.CONFUSE)) {
      for (let i = 0; i < 3; i++) {
        const ang = tSec * 5 + (i * Math.PI * 2) / 3;
        const sx = x + Math.cos(ang) * 13;
        const sy = y - 20 + Math.sin(ang) * 4;
        ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#ffffff';
        ctx.fillRect(Math.round(sx - 2), Math.round(sy - 2), 4, 4);
      }
    }

    // Stop / Freeze: translucent cyan ice prism box
    if (unit.conds.has(F.COND.STOP) || unit.conds.has(F.COND.FREEZE)) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 1.5;
      ctx.fillRect(Math.round(x - 18), Math.round(y - 24), 36, 44);
      ctx.strokeRect(Math.round(x - 18), Math.round(y - 24), 36, 44);
    }

    // Protect / Shell / Haste / Regen subtle vertical sparkle/outline shimmer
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

    // Doom countdown above unit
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
    loadImage,
    loadVfxPrefab,
    VfxInstance,
    drawDamagePopup,
    drawWeaponSwing,
    drawCursor,
    drawDissolvingMonster,
    drawStatusOverlays,
    COND_IMGS,
  };
})();
