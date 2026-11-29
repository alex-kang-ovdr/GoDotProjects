// FF6 Pixel Remaster Canvas Battle Simulation Engine
window.FF6BattleSim = (() => {
  const TEX = '/media/textures/';
  const AUDIO = '/media/audio/';

  const BG_OPTIONS = [
    { id: 'BG_FF6_01', label: '나르셰 평원', path: 'Battle/Background/BG_FF6_01/BG_FF6_01.png' },
    { id: 'BG_FF6_04', label: '광산/동굴', path: 'Battle/Background/BG_FF6_04/BG_FF6_04.png' },
    { id: 'BG_FF6_08', label: '설원', path: 'Battle/Background/BG_FF6_08/BG_FF6_08.png' },
    { id: 'BG_FF6_10', label: '제국성', path: 'Battle/Background/BG_FF6_10/BG_FF6_10.png' },
    { id: 'BG_FF6_12', label: '마대륙/신전', path: 'Battle/Background/BG_FF6_12/BG_FF6_12.png' },
  ];

  const HERO_ROSTER = {
    terra:  { dir: 'BC_FF6_P001', name: '티나',   hp: 3420, mp: 420 },
    trance: { dir: 'BC_FF6_P001_TR', name: '티나(트랜스)', hp: 3420, mp: 420 },
    locke:  { dir: 'BC_FF6_P002', name: '로크',   hp: 3180, mp: 210 },
    cyan:   { dir: 'BC_FF6_P003', name: '카이엔', hp: 3850, mp: 180 },
    edgar:  { dir: 'BC_FF6_P005', name: '에드거', hp: 3640, mp: 240 },
    sabin:  { dir: 'BC_FF6_P006', name: '매슈',   hp: 4120, mp: 190 },
    celes:  { dir: 'BC_FF6_P007', name: '셀리스', hp: 3310, mp: 390 },
    strago: { dir: 'BC_FF6_P008', name: '스트라고스', hp: 2980, mp: 410 },
    setzer: { dir: 'BC_FF6_P010', name: '세쳐',   hp: 3250, mp: 260 },
    mog:    { dir: 'BC_FF6_P011', name: '모그',   hp: 3090, mp: 310 },
    gau:    { dir: 'BC_FF6_P012', name: '가우',   hp: 3510, mp: 220 },
  };

  const MONSTERS = [
    { name: '제국병',   path: 'Battle/Monster/MN_FF6_001/MN_FF6_001_C00.png', maxHp: 3200, def: 70 },
    { name: '마도아머', path: 'Battle/Monster/MN_FF6_010/MN_FF6_010_C00.png', maxHp: 5800, def: 95 },
    { name: '베히모스', path: 'Battle/Monster/MN_FF6_068/MN_FF6_068_C00.png', maxHp: 8500, def: 110 },
  ];

  const imgCache = new Map();
  function loadImg(relPath) {
    const url = TEX + encodeURI(relPath);
    if (imgCache.has(url)) return imgCache.get(url);
    const im = new Image();
    im.src = url;
    imgCache.set(url, im);
    return im;
  }

  function heroSprite(dir, frame) {
    return loadImg(`Chara/Battle/${dir}/${frame}.png`);
  }

  function pickCasterKey(sk, isTrance) {
    if (sk.cat === 'bushido') return 'cyan';
    if (sk.cat === 'blitz') return 'sabin';
    if (sk.cat === 'tools') return 'edgar';
    if (sk.cat === 'lore') return 'strago';
    if (sk.cat === 'slot') return 'setzer';
    if (sk.cat === 'dance') return 'mog';
    if (sk.cat === 'rage') return 'gau';
    if (sk.cat === 'white_magic' || sk.cat === 'effect_magic') return isTrance ? 'trance' : 'celes';
    return isTrance ? 'trance' : 'terra';
  }

  function isAllyTargetSkill(sk) {
    if (sk.cat === 'monster_skill') return false;
    return sk.sys_ko === '회복' || sk.range_ko.includes('아군') || sk.range_ko === '자신';
  }

  function isMultiTargetDefault(sk) {
    return sk.range_ko.includes('전체') || sk.cat === 'esper' || sk.cat === 'dance';
  }

  let rafId = null;
  let activeSe1 = null;
  let activeSe2 = null;

  function stopAudio() {
    [activeSe1, activeSe2].forEach((a) => {
      if (a) { try { a.pause(); a.currentTime = 0; } catch (_) {} }
    });
    activeSe1 = activeSe2 = null;
  }

  function playWav(wavRel, slot) {
    if (!wavRel) return;
    const a = new Audio(AUDIO + encodeURI(wavRel));
    a.volume = 0.85;
    a.play().catch(() => {});
    if (slot === 1) activeSe1 = a;
    else activeSe2 = a;
  }

  function open(sk) {
    const backdrop = document.getElementById('battleSimBackdrop');
    const body = document.getElementById('battleSimBody');
    if (!backdrop || !body) return;

    const multiDef = isMultiTargetDefault(sk) ? 'multi' : 'single';
    const defBg = sk.cat === 'esper' || sk.cat === 'desperation' ? 'BG_FF6_12'
      : (sk.cat === 'magitek' || sk.cat === 'tools' ? 'BG_FF6_10'
      : (sk.cat === 'monster_skill' ? 'BG_FF6_04' : 'BG_FF6_01'));

    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    body.innerHTML = `
      <div class="sim-modal-head">
        <div>
          <span class="badge-ff">⚔ BATTLE SIMULATION · ${esc(sk.subcat)}</span>
          <h2 id="battleSimTitle" class="sim-title">${esc(sk.name_ko)} <small>${esc(sk.name_en)}</small></h2>
        </div>
        <div class="sim-head-badges">
          ${sk.mp > 0 ? `<span class="pill pill-mp">MP ${sk.mp}</span>` : ''}
          <span class="pill" style="color:${sk.attr_color};border-color:${sk.attr_color}66">${esc(sk.attr_ko)}</span>
          <span class="pill">위력 ${sk.power || '-'}</span>
        </div>
      </div>

      <div class="sim-stage-wrap">
        <canvas id="ff6BattleCanvas" width="640" height="360"></canvas>
      </div>

      <div class="sim-toolbar">
        <button id="simReplayBtn" class="btn-audio-primary" type="button">▶ 다시 시뮬레이션</button>
        <label class="toggle-chip"><input type="checkbox" id="simAudioChk" checked /><span>🔊 효과음</span></label>
        <label class="toggle-chip"><input type="checkbox" id="simTranceChk" /><span>트랜스/크리(1.5x)</span></label>
        <select id="simTargetSel" aria-label="대상 수">
          <option value="single" ${multiDef === 'single' ? 'selected' : ''}>단일 대상</option>
          <option value="multi" ${multiDef === 'multi' ? 'selected' : ''}>전체 대상 (3체)</option>
        </select>
        <select id="simPresetSel" aria-label="레벨 프리셋">
          <option value="15">초반 Lv.15</option>
          <option value="40" selected>중반 Lv.40</option>
          <option value="75">후반 Lv.75</option>
          <option value="99">만렙 Lv.99</option>
        </select>
        <select id="simAttrSel" aria-label="속성 상성">
          <option value="1">상성 통상 (1x)</option>
          <option value="2">약점 (2x)</option>
          <option value="0.5">반감 (0.5x)</option>
          <option value="-1">흡수 (-1x)</option>
        </select>
        <select id="simBgSel" aria-label="전투 배경">
          ${BG_OPTIONS.map((b) => `<option value="${b.id}" ${b.id === defBg ? 'selected' : ''}>${esc(b.label)}</option>`).join('')}
        </select>
      </div>

      <div class="sim-log-box" id="simLogBox">시뮬레이션 준비 중...</div>
    `;

    backdrop.hidden = false;

    const canvas = document.getElementById('ff6BattleCanvas');
    const ctx = canvas.getContext('2d');
    const logBox = document.getElementById('simLogBox');

    function startSim() {
      if (rafId) cancelAnimationFrame(rafId);
      stopAudio();

      const useAudio = document.getElementById('simAudioChk').checked;
      const isTrance = document.getElementById('simTranceChk').checked;
      const targetMode = document.getElementById('simTargetSel').value;
      const lv = Number(document.getElementById('simPresetSel').value);
      const attrMult = Number(document.getElementById('simAttrSel').value);
      const bgId = document.getElementById('simBgSel').value;
      const bgInfo = BG_OPTIONS.find((b) => b.id === bgId) || BG_OPTIONS[0];
      const bgImg = loadImg(bgInfo.path);

      const isMonsterCast = sk.cat === 'monster_skill';
      const isAllyHeal = isAllyTargetSkill(sk);
      const isMagic = ['white_magic', 'black_magic', 'effect_magic', 'esper', 'lore', 'magitek', 'dance'].includes(sk.cat);

      // Build 4-hero party (slot 0 = signature caster)
      const casterKey = pickCasterKey(sk, isTrance);
      const otherKeys = ['locke', 'edgar', 'sabin', 'celes'].filter((k) => k !== casterKey && !(casterKey === 'trance' && k === 'terra')).slice(0, 3);
      const partyKeys = [casterKey, ...otherKeys];
      const party = partyKeys.map((k, idx) => {
        const base = HERO_ROSTER[k];
        const scale = lv / 40;
        const maxHp = Math.min(9999, Math.round(base.hp * scale));
        const curHp = isAllyHeal ? Math.round(maxHp * 0.48) : maxHp;
        return {
          key: k, dir: base.dir, name: base.name,
          x: 472 + idx * 18, y: 120 + idx * 42, baseX: 472 + idx * 18, baseY: 120 + idx * 42,
          hp: curHp, maxHp, mp: Math.min(999, Math.round(base.mp * scale)),
          atb: idx === 0 ? 430 : 180 + idx * 75,
          frame: 'Idle_00', hitFlash: 0,
        };
      });

      // Build enemies (1 or 3)
      const enemyTemplates = targetMode === 'multi'
        ? [MONSTERS[0], MONSTERS[1], MONSTERS[2]]
        : [MONSTERS[1]];
      const enemies = enemyTemplates.map((m, idx) => {
        const pos = targetMode === 'multi'
          ? [{ x: 118, y: 125 }, { x: 192, y: 175 }, { x: 112, y: 220 }][idx]
          : { x: 168, y: 172 };
        const maxHp = Math.min(9999, Math.round(m.maxHp * (lv / 40)));
        return {
          name: m.name, img: loadImg(m.path),
          x: pos.x, y: pos.y, hp: maxHp, maxHp, def: m.def,
          hitFlash: 0, shakeX: 0, deadAlpha: 1,
        };
      });

      // Preload hero frames
      party.forEach((h) => {
        ['Idle_00', 'WalkL_00', 'WalkL_01', 'SkillReady_00', 'SkillReady_01', 'HandsUp_00', 'LeftAttack_00', 'Damage_00', 'Win_00']
          .forEach((f) => heroSprite(h.dir, f));
      });

      // Compute exact IL2CPP damage/heal per target
      const stat = Math.min(128, Math.round(25 + lv * 0.78));
      const agi = Math.min(128, Math.round(28 + lv * 0.4));
      const modMult = isTrance ? 1.5 : (targetMode === 'multi' && isMagic && sk.cat !== 'esper' ? 0.5 : 1.0);
      const chantSec = sk.wait > 0 ? ((sk.wait * 20.0) / ((agi * 0.5) + 20.0)) : 0;

      function calcHitValue(targetDef) {
        if (sk.power <= 0) return { val: 0, label: sk.conditions && sk.conditions.length ? sk.conditions[0] : (sk.sys_ko === '보조' ? 'BUFF' : 'EFFECT') };
        const base = isMagic
          ? (sk.power * 4 + (lv * stat * sk.power) / 32)
          : (sk.power + ((lv * lv * (sk.power + stat * 2)) / 256) * 1.5);
        const afterDef = isAllyHeal ? base : base * ((255 - targetDef) / 256.0);
        const variance = 0.94 + Math.random() * 0.12;
        const val = Math.min(9999, Math.max(1, Math.round(afterDef * Math.abs(attrMult) * modMult * variance)));
        if (isAllyHeal || attrMult < 0) return { val, heal: true, label: `+${val}` };
        return { val, heal: false, crit: isTrance, label: String(val) };
      }

      // Timeline phases (seconds):
      // 0.00 - 0.55: ATB fills to 550, banner pops up
      // 0.55 - 1.15: Caster steps forward + casting/chanting aura
      // 1.15 - 2.35: Skill VFX fires + SE audio + impact flash + damage popups
      // 2.35 - 3.30: Caster steps back + victory/idle + final state
      const particles = [];
      const popups = [];
      let impactTriggered = false;
      let se1Played = false;
      let se2Played = false;
      let shakeAmp = 0;
      let screenFlash = 0;
      let screenFlashColor = '#ffffff';
      let tStart = performance.now();

      function spawnVfx(targets) {
        const col = sk.attr_color || '#7dd3fc';
        targets.forEach((tg) => {
          const count = sk.cat === 'esper' ? 52 : (isMagic ? 34 : 24);
          for (let i = 0; i < count; i++) {
            const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
            const spd = 40 + Math.random() * 140;
            particles.push({
              x: tg.x + (Math.random() - 0.5) * 44,
              y: tg.y + (Math.random() - 0.5) * 44,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd - (sk.attr_id === 1 ? 75 : (sk.attr_id === 2 ? -50 : 20)),
              size: 3 + Math.random() * 6,
              color: i % 3 === 0 ? '#ffffff' : col,
              life: 0.45 + Math.random() * 0.55,
              maxLife: 1.0,
              kind: sk.attr_id === 3 ? 'bolt' : (sk.attr_id === 1 ? 'flame' : (isAllyHeal ? 'sparkle' : 'orb')),
            });
          }
        });
      }

      logBox.innerHTML = `<strong>[대기]</strong> ${party[0].name} ATB 축적 중 (총량 550 · Lv.${lv} · 영창 ${chantSec.toFixed(2)}s)`;

      function drawWindowBox(x, y, w, h) {
        const g = ctx.createLinearGradient(x, y, x, y + h);
        g.addColorStop(0, 'rgba(26, 52, 128, 0.94)');
        g.addColorStop(1, 'rgba(9, 18, 52, 0.96)');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#d8e6ff';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
        ctx.strokeStyle = '#3b5eb8';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 3, y + 3, w - 6, h - 6);
      }

      function tick(now) {
        const t = (now - tStart) / 1000;
        const dt = 1 / 60;

        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, 640, 360);

        // Camera shake
        ctx.save();
        if (shakeAmp > 0.2) {
          ctx.translate((Math.random() - 0.5) * shakeAmp, (Math.random() - 0.5) * shakeAmp);
          shakeAmp *= 0.88;
        }

        // 1. Background
        if (bgImg.complete && bgImg.naturalWidth > 0) {
          ctx.drawImage(bgImg, 0, 0, 640, 272);
        } else {
          ctx.fillStyle = '#142347';
          ctx.fillRect(0, 0, 640, 272);
        }

        // Esper / Heavy Magic darken sky during VFX
        if (t >= 1.05 && t < 2.35 && (sk.cat === 'esper' || sk.cat === 'desperation' || sk.cat === 'black_magic')) {
          const alpha = sk.cat === 'esper' ? 0.58 : 0.28;
          ctx.fillStyle = `rgba(4, 8, 28, ${alpha})`;
          ctx.fillRect(0, 0, 640, 272);
        }

        // Update hero ATB & choreography
        const caster = party[0];
        if (t < 0.55) {
          party.forEach((h, i) => {
            h.atb = Math.min(550, h.atb + (i === 0 ? 4.2 : 1.4));
            h.frame = 'Idle_00';
          });
        } else if (t < 1.15) {
          const p = Math.min(1, (t - 0.55) / 0.28);
          if (!isMonsterCast) {
            caster.x = caster.baseX - p * 46;
            caster.frame = p < 1 ? (Math.floor(t * 14) % 2 === 0 ? 'WalkL_00' : 'WalkL_01')
              : (isMagic ? (Math.floor(t * 10) % 2 === 0 ? 'SkillReady_00' : 'SkillReady_01') : 'Ready_00');
          } else {
            enemies[0].shakeX = Math.sin(t * 36) * 4;
          }
          if (t >= 0.65 && !se1Played) {
            se1Played = true;
            if (!isMonsterCast && sk.mp > 0) caster.mp = Math.max(0, caster.mp - sk.mp);
            if (useAudio && sk.se_wav) playWav(sk.se_wav, 1);
            logBox.innerHTML = `<strong>[시전]</strong> ${isMonsterCast ? enemies[0].name : caster.name} → <b>${esc(sk.name_ko)}</b> 발동! ${sk.blitz_input ? `(커맨드 ${esc(sk.blitz_input)})` : ''} ${sk.mp > 0 && !isMonsterCast ? `(MP -${sk.mp})` : ''}`;
          }
        } else if (t < 2.35) {
          if (!isMonsterCast) {
            caster.x = caster.baseX - 46;
            caster.frame = isMagic || sk.cat === 'esper' || isAllyHeal ? 'HandsUp_00' : 'LeftAttack_00';
            if (sk.cat === 'blitz' || sk.cat === 'bushido') {
              const dashP = Math.sin(Math.min(1, (t - 1.15) / 0.45) * Math.PI);
              caster.x = caster.baseX - 46 - dashP * 190;
            }
          } else {
            enemies[0].shakeX = 0;
          }
          if (t >= 1.38 && !impactTriggered) {
            impactTriggered = true;
            if (useAudio && sk.se_wav2 && !se2Played) { se2Played = true; playWav(sk.se_wav2, 2); }
            const targets = isMonsterCast
              ? (targetMode === 'multi' ? party : [party[0]])
              : (isAllyHeal ? (targetMode === 'multi' ? party : [party[0]]) : enemies);

            spawnVfx(targets);
            shakeAmp = isAllyHeal ? 0 : (sk.cat === 'esper' || sk.power >= 80 ? 12 : 6);
            screenFlash = 0.65;
            screenFlashColor = isAllyHeal ? '#86efac' : (sk.attr_color || '#ffffff');

            const logParts = [];
            targets.forEach((tg, i) => {
              const res = calcHitValue(tg.def || 80);
              tg.hitFlash = 0.45;
              if (res.val > 0) {
                if (res.heal) tg.hp = Math.min(tg.maxHp, tg.hp + res.val);
                else tg.hp = Math.max(0, tg.hp - res.val);
              }
              popups.push({
                x: tg.x, y: tg.y - 26, vy: -95,
                text: res.label,
                color: res.heal ? '#4ade80' : (res.crit ? '#fde047' : '#ffffff'),
                sub: (sk.conditions && sk.conditions[0] && res.val > 0) ? sk.conditions[0] : '',
                age: 0, delay: i * 0.08,
              });
              logParts.push(`${tg.name} ${res.label}`);
            });
            logBox.innerHTML = `<strong>[적중]</strong> ${logParts.join(' / ')} · 방어감쇄 (255-Def)/256 · 배율 ${(Math.abs(attrMult) * modMult).toFixed(2)}x`;
          }
        } else {
          const p = Math.min(1, (t - 2.35) / 0.3);
          caster.x = caster.baseX - (1 - p) * 46;
          caster.atb = 0;
          const allDead = enemies.every((e) => e.hp <= 0);
          caster.frame = p < 1 ? 'WalkL_00' : (allDead ? 'Win_00' : 'Idle_00');
        }

        // 2. Draw Enemies
        enemies.forEach((en) => {
          if (en.hp <= 0) en.deadAlpha = Math.max(0, en.deadAlpha - 0.04);
          if (en.deadAlpha <= 0) return;
          ctx.save();
          ctx.globalAlpha = en.deadAlpha;
          const blink = en.hitFlash > 0 && Math.floor(en.hitFlash * 30) % 2 === 0;
          if (en.hitFlash > 0) en.hitFlash = Math.max(0, en.hitFlash - dt);
          const dx = en.x + en.shakeX + (en.hitFlash > 0 ? (Math.random() - 0.5) * 6 : 0);
          if (en.img.complete && en.img.naturalWidth > 0) {
            const scale = en.img.naturalWidth > 90 ? 1.15 : 1.85;
            const dw = en.img.naturalWidth * scale;
            const dh = en.img.naturalHeight * scale;
            if (blink) ctx.filter = 'brightness(3.5)';
            ctx.drawImage(en.img, Math.round(dx - dw / 2), Math.round(en.y - dh / 2), Math.round(dw), Math.round(dh));
            ctx.filter = 'none';
          }
          // Enemy HP mini bar
          const bw = 64, bx = Math.round(en.x - bw / 2), by = Math.round(en.y + 38);
          ctx.fillStyle = 'rgba(0,0,0,0.65)';
          ctx.fillRect(bx, by, bw, 6);
          ctx.fillStyle = en.hp / en.maxHp > 0.25 ? '#ef4444' : '#facc15';
          ctx.fillRect(bx + 1, by + 1, Math.round((bw - 2) * (en.hp / en.maxHp)), 4);
          ctx.restore();
        });

        // 3. Draw Heroes
        party.forEach((h, idx) => {
          if (h.hitFlash > 0) h.hitFlash = Math.max(0, h.hitFlash - dt);
          const fr = h.hitFlash > 0 && !isAllyHeal ? 'Damage_00' : h.frame;
          const sp = heroSprite(h.dir, fr);
          // Casting aura ring
          if (idx === 0 && !isMonsterCast && t >= 0.6 && t < 1.35 && (isMagic || sk.cat === 'esper' || sk.cat === 'bushido')) {
            ctx.save();
            ctx.strokeStyle = sk.attr_color || '#7dd3fc';
            ctx.lineWidth = 2.5;
            const r = 18 + Math.sin(t * 22) * 5;
            ctx.globalAlpha = 0.75;
            ctx.beginPath();
            ctx.ellipse(h.x, h.y + 18, r, r * 0.45, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
          // Drop shadow
          ctx.fillStyle = 'rgba(0,0,0,0.42)';
          ctx.beginPath();
          ctx.ellipse(h.x, h.y + 22, 16, 6, 0, 0, Math.PI * 2);
          ctx.fill();

          if (sp.complete && sp.naturalWidth > 0) {
            const dw = sp.naturalWidth * 1.85;
            const dh = sp.naturalHeight * 1.85;
            ctx.drawImage(sp, Math.round(h.x - dw / 2), Math.round(h.y - dh / 2), Math.round(dw), Math.round(dh));
          }
        });

        // 4. Draw Beam / Slash / Lightning / Esper VFX
        if (t >= 1.15 && t < 2.25) {
          const p = (t - 1.15) / 1.1;
          const targets = isMonsterCast ? [party[0]] : (isAllyHeal ? [party[0]] : enemies);
          ctx.save();
          if (sk.cat === 'esper') {
            // Summon golden pillar + expanding magic circle
            const cx = 175, cy = 155;
            const rad = 25 + p * 140;
            ctx.strokeStyle = '#fde047';
            ctx.lineWidth = 4 * (1 - p);
            ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.stroke();
            ctx.fillStyle = `rgba(253, 224, 71, ${(1 - p) * 0.35})`;
            ctx.fillRect(cx - 55 * (1 - p * 0.4), 0, 110 * (1 - p * 0.4), 272);
          } else if (sk.attr_id === 3) {
            // Lightning bolts
            targets.forEach((tg) => {
              ctx.strokeStyle = Math.floor(t * 30) % 2 === 0 ? '#fef08a' : '#ffffff';
              ctx.lineWidth = 3;
              ctx.beginPath();
              let lx = tg.x, ly = 0;
              ctx.moveTo(lx, ly);
              for (let s = 1; s <= 7; s++) {
                lx = tg.x + (Math.random() - 0.5) * 32;
                ly = (tg.y / 7) * s;
                ctx.lineTo(lx, ly);
              }
              ctx.stroke();
            });
          } else if (sk.cat === 'magitek' || sk.cat === 'tools' || sk.cat === 'lore') {
            // Energy beam from caster to first target
            const src = isMonsterCast ? enemies[0] : caster;
            const dst = targets[0];
            ctx.strokeStyle = sk.attr_color || '#38bdf8';
            ctx.lineWidth = 10 * (1 - p * 0.6);
            ctx.beginPath(); ctx.moveTo(src.x - 16, src.y); ctx.lineTo(dst.x, dst.y); ctx.stroke();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.moveTo(src.x - 16, src.y); ctx.lineTo(dst.x, dst.y); ctx.stroke();
          } else if (sk.cat === 'bushido' || !isMagic) {
            // Diagonal katana slash arcs
            targets.forEach((tg) => {
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 4 * (1 - p);
              ctx.beginPath();
              ctx.moveTo(tg.x - 36, tg.y - 36);
              ctx.lineTo(tg.x + 36 * Math.min(1, p * 2.5), tg.y + 36 * Math.min(1, p * 2.5));
              ctx.stroke();
            });
          } else {
            // Expanding magic ring
            targets.forEach((tg) => {
              ctx.strokeStyle = sk.attr_color || '#60a5fa';
              ctx.lineWidth = 3;
              ctx.globalAlpha = 1 - p;
              ctx.beginPath();
              ctx.arc(tg.x, tg.y, 12 + p * 68, 0, Math.PI * 2);
              ctx.stroke();
            });
          }
          ctx.restore();
        }

        // 5. Particles
        for (let i = particles.length - 1; i >= 0; i--) {
          const pt = particles[i];
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.life -= dt;
          if (pt.life <= 0) { particles.splice(i, 1); continue; }
          ctx.save();
          ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
          ctx.fillStyle = pt.color;
          ctx.fillRect(Math.round(pt.x), Math.round(pt.y), Math.round(pt.size), Math.round(pt.size));
          ctx.restore();
        }

        // Screen flash
        if (screenFlash > 0.02) {
          ctx.fillStyle = screenFlashColor;
          ctx.globalAlpha = screenFlash * 0.45;
          ctx.fillRect(0, 0, 640, 272);
          ctx.globalAlpha = 1;
          screenFlash *= 0.82;
        }

        // 6. Damage / Heal Popups
        popups.forEach((pp) => {
          pp.age += dt;
          if (pp.age < pp.delay) return;
          const a = pp.age - pp.delay;
          if (a < 0.45) {
            pp.y += pp.vy * dt;
            pp.vy += 320 * dt;
          }
          ctx.save();
          ctx.font = '900 22px "Consolas", "Malgun Gothic", sans-serif';
          ctx.textAlign = 'center';
          ctx.lineWidth = 4;
          ctx.strokeStyle = '#050814';
          ctx.strokeText(pp.text, Math.round(pp.x), Math.round(pp.y));
          ctx.fillStyle = pp.color;
          ctx.fillText(pp.text, Math.round(pp.x), Math.round(pp.y));
          if (pp.sub) {
            ctx.font = '700 11px "Malgun Gothic", sans-serif';
            ctx.strokeText(pp.sub, Math.round(pp.x), Math.round(pp.y - 20));
            ctx.fillStyle = '#fde047';
            ctx.fillText(pp.sub, Math.round(pp.x), Math.round(pp.y - 20));
          }
          ctx.restore();
        });

        ctx.restore(); // end shake

        // 7. Classic FF6 Top Skill Name Banner
        if (t >= 0.45 && t < 2.65) {
          drawWindowBox(140, 10, 360, 32);
          ctx.fillStyle = '#ffffff';
          ctx.font = '800 15px "Malgun Gothic", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(sk.name_ko, 320, 31);
        }

        // 8. Classic FF6 Bottom Battle HUD (Enemy names left + 4-Hero HP/MP/ATB right)
        drawWindowBox(4, 274, 212, 82);
        ctx.textAlign = 'left';
        ctx.font = '700 12.5px "Malgun Gothic", sans-serif';
        enemies.forEach((en, i) => {
          ctx.fillStyle = en.hp > 0 ? '#eef4ff' : '#64748b';
          ctx.fillText(`${en.name}`, 16, 296 + i * 22);
          ctx.textAlign = 'right';
          ctx.fillStyle = en.hp > 0 ? '#fca5a5' : '#64748b';
          ctx.fillText(`${en.hp}/${en.maxHp}`, 204, 296 + i * 22);
          ctx.textAlign = 'left';
        });

        drawWindowBox(220, 274, 416, 82);
        party.forEach((h, i) => {
          const ry = 292 + i * 18;
          ctx.font = '700 12px "Malgun Gothic", sans-serif';
          ctx.fillStyle = i === 0 ? '#fde047' : '#eef4ff';
          ctx.fillText(h.name, 232, ry);
          ctx.textAlign = 'right';
          ctx.fillStyle = h.hp / h.maxHp <= 0.2 ? '#fde047' : '#ffffff';
          ctx.fillText(`HP ${h.hp}`, 386, ry);
          ctx.fillStyle = '#7dd3fc';
          ctx.fillText(`MP ${h.mp}`, 464, ry);
          ctx.textAlign = 'left';
          // ATB bar
          const ax = 480, aw = 140;
          ctx.fillStyle = '#071026';
          ctx.fillRect(ax, ry - 9, aw, 8);
          ctx.strokeStyle = '#5c82d6';
          ctx.lineWidth = 1;
          ctx.strokeRect(ax, ry - 9, aw, 8);
          const ratio = Math.min(1, h.atb / 550);
          ctx.fillStyle = ratio >= 1 ? '#fde047' : '#38bdf8';
          ctx.fillRect(ax + 1, ry - 8, Math.round((aw - 2) * ratio), 6);
        });

        if (t < 3.5) {
          rafId = requestAnimationFrame(tick);
        }
      }

      rafId = requestAnimationFrame(tick);
    }

    document.getElementById('simReplayBtn').addEventListener('click', startSim);
    ['simTranceChk', 'simTargetSel', 'simPresetSel', 'simAttrSel', 'simBgSel'].forEach((id) => {
      document.getElementById(id).addEventListener('change', startSim);
    });

    startSim();
  }

  function close() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    stopAudio();
    const backdrop = document.getElementById('battleSimBackdrop');
    if (backdrop) backdrop.hidden = true;
  }

  return { open, close };
})();
