// FF6 Pixel Remaster — Authentic Battle Simulation Engine (Skill Preview + Full Playable ATB Battle)
// Powered by:
//   - FF6Formulas (1:1 IL2CPP CalcExecuteFF6 / BattleProgressATBFF6)
//   - FF6AiVM     (1:1 Monster AI Bytecode VM running 430 extracted sc_ai_*.json scripts)
//   - FF6VfxPlayer(1:1 Unity ef_ff6_* ParticleSystem + Esper SpriteRenderer + Pixel DamageNumber renderer)
window.FF6BattleSim = (() => {
  'use strict';

  const TEX = '/media/textures/';
  const AUDIO = '/media/audio/';
  const F = window.FF6Formulas;
  const V = window.FF6VfxPlayer;
  const AI = window.FF6AiVM;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  let dbCache = null;
  let dbPromise = null;
  async function getBattleDb() {
    if (dbCache) return dbCache;
    if (!dbPromise) {
      dbPromise = fetch('/api/battle-db.json').then((r) => {
        if (!r.ok) throw new Error('battle-db HTTP ' + r.status);
        return r.json();
      }).then((d) => { dbCache = d; return d; });
    }
    return dbPromise;
  }

  // Audio Manager bridged to Web Audio API FF6Audio engine (zero-latency polyphonic SE + BGM!)
  const AU = window.FF6Audio;
  let soundEnabled = true;
  let bgmEnabled = true;

  function stopAllAudio() {
    if (AU) AU.stopAll();
  }

  function playBgm(wavRel, loop) {
    if (!bgmEnabled || !wavRel) { if (AU) AU.stopBgm(); return; }
    if (AU) AU.playBgm(wavRel, loop);
  }

  function playSe(wavRel, volOrOpts) {
    if (!soundEnabled || !wavRel) return;
    if (AU) AU.playSe(wavRel, volOrOpts);
  }

  function playSysSe(key, vol) {
    if (!soundEnabled) return;
    if (AU) AU.playSys(key, vol);
  }

  function heroSprite(dir, frame) {
    return V.loadImage(`Chara/Battle/${dir}/${frame}.png`);
  }

  function drawWindowBox(ctx, x, y, w, h, highlight) {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, highlight ? 'rgba(34, 72, 168, 0.96)' : 'rgba(22, 46, 118, 0.94)');
    g.addColorStop(1, 'rgba(8, 16, 46, 0.97)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = highlight ? '#fde047' : '#d8e6ff';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    ctx.strokeStyle = '#3b5eb8';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 3, y + 3, w - 6, h - 6);
  }

  // Global active loop cleanup
  let activeCleanup = null;
  function stopActiveSession() {
    if (activeCleanup) {
      try { activeCleanup(); } catch (_) {}
      activeCleanup = null;
    }
    stopAllAudio();
  }

  // =========================================================================
  // MODE 1: SKILL PREVIEW POPUP (Upgraded with Real Unity ef_ff6_* VFX & Pixel Digits!)
  // =========================================================================
  const BG_OPTIONS = [
    { id: 'BG_FF6_01', label: '나르셰 평원', path: 'Battle/Background/BG_FF6_01/BG_FF6_01.png' },
    { id: 'BG_FF6_04', label: '광산/동굴', path: 'Battle/Background/BG_FF6_04/BG_FF6_04.png' },
    { id: 'BG_FF6_08', label: '설원', path: 'Battle/Background/BG_FF6_08/BG_FF6_08.png' },
    { id: 'BG_FF6_10', label: '제국성', path: 'Battle/Background/BG_FF6_10/BG_FF6_10.png' },
    { id: 'BG_FF6_12', label: '마대륙/신전', path: 'Battle/Background/BG_FF6_12/BG_FF6_12.png' },
    { id: 'BG_FF6_30', label: '케프카의 탑', path: 'Battle/Background/BG_FF6_30/BG_FF6_30.png' },
  ];

  const PREVIEW_HEROES = {
    terra:  { dir: 'BC_FF6_P001', name: '티나', hp: 3420, mp: 420, wp: 'Battle/BattleWeapon/WP_FF6_Sw01_C00/Default_00.png' },
    trance: { dir: 'BC_FF6_P001_TR', name: '티나(트랜스)', hp: 3420, mp: 420, wp: 'Battle/BattleWeapon/WP_FF6_Sw01_C00/Default_00.png' },
    locke:  { dir: 'BC_FF6_P002', name: '로크', hp: 3180, mp: 210, wp: 'Battle/BattleWeapon/WP_FF6_Kn01_C00/Default_00.png' },
    cyan:   { dir: 'BC_FF6_P003', name: '카이엔', hp: 3850, mp: 180, wp: 'Battle/BattleWeapon/WP_FF6_Kt01_C00/Default_00.png' },
    shadow: { dir: 'BC_FF6_P004', name: '섀도우', hp: 3480, mp: 200, wp: 'Battle/BattleWeapon/WP_FF6_Kn01_C00/Default_00.png' },
    edgar:  { dir: 'BC_FF6_P005', name: '에드거', hp: 3640, mp: 240, wp: 'Battle/BattleWeapon/WP_FF6_Sp01_C00/Default_00.png' },
    sabin:  { dir: 'BC_FF6_P006', name: '매슈', hp: 4120, mp: 190, wp: 'Battle/BattleWeapon/WP_FF6_Cw01_C00/Default_00.png' },
    celes:  { dir: 'BC_FF6_P007', name: '셀리스', hp: 3310, mp: 390, wp: 'Battle/BattleWeapon/WP_FF6_Sw02_C00/Default_00.png' },
    strago: { dir: 'BC_FF6_P008', name: '스트라고스', hp: 2980, mp: 410, wp: 'Battle/BattleWeapon/WP_FF6_Rd01_C00/Default_00.png' },
    relm:   { dir: 'BC_FF6_P009', name: '렐름', hp: 2780, mp: 430, wp: 'Battle/BattleWeapon/WP_FF6_Pn01_C00/Default_00.png' },
    setzer: { dir: 'BC_FF6_P010', name: '세쳐', hp: 3250, mp: 260, wp: 'Battle/BattleWeapon/WP_FF6_Dk01_C00/Default_00.png' },
    mog:    { dir: 'BC_FF6_P011', name: '모그', hp: 3090, mp: 310, wp: 'Battle/BattleWeapon/WP_FF6_Sp01_C00/Default_00.png' },
    gau:    { dir: 'BC_FF6_P012', name: '가우', hp: 3510, mp: 220, wp: '' },
  };

  const DSP_CASTER_MAP = {
    ef_ff6_dspriotblade: 'terra',
    ef_ff6_dspmiragedive: 'locke',
    ef_ff6_dsptsubamegaeshi: 'cyan',
    ef_ff6_dspshadowfang: 'shadow',
    ef_ff6_dsproyalshock: 'edgar',
    ef_ff6_dsptigerbreak: 'sabin',
    ef_ff6_dspspinningedge: 'celes',
    ef_ff6_dspsabresoul: 'strago',
    ef_ff6_dspstarprism: 'relm',
    ef_ff6_dspredcard: 'setzer',
    ef_ff6_dspmooglerush: 'mog',
    ef_ff6_dsppunishingmeteor: 'gau',
  };

  function pickCasterKey(sk, isTrance) {
    const vn = (sk.vfx_name || '').toLowerCase();
    if (DSP_CASTER_MAP[vn]) return DSP_CASTER_MAP[vn];
    if (vn === 'ef_ff6_iswildfang' || vn === 'ef_ff6_istakedown' || vn === 'ef_ff6_hitassassin') return 'shadow';
    if (vn === 'ef_ff6_runic') return 'celes';
    if (vn === 'ef_ff6_sketch') return 'relm';
    if (vn === 'ef_ff6_transform') return 'terra';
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

  function open(sk, openOpts) {
    stopActiveSession();
    const jumpToSec = (openOpts && Number(openOpts.jumpToSec)) || 0;
    const backdrop = document.getElementById('battleSimBackdrop');
    const body = document.getElementById('battleSimBody');
    const modalWin = backdrop ? backdrop.querySelector('.modal-window') : null;
    if (!backdrop || !body) return;
    if (modalWin) modalWin.classList.remove('modal-fullbattle');

    const isAllyHeal = sk.cat !== 'monster_skill' && (
      sk.sys_ko === '회복' ||
      sk.cat === 'white_magic' ||
      sk.range_ko === '아군 단일' ||
      sk.range_ko === '아군 전체' ||
      sk.range_ko === '자신' ||
      /헤이스트|헤이스가|프로테스|셸|리플렉|리제네|플로트|리레이즈|투명|분신|케알|레이즈|에스나|트랜스|마봉검|미시디아 토끼/i.test(sk.name_ko || '')
    );
    const multiDef = (sk.range_ko || '').includes('전체') || sk.cat === 'esper' || sk.cat === 'dance' ? 'multi' : 'single';
    const defBg = sk.cat === 'esper' || sk.cat === 'desperation' ? 'BG_FF6_12'
      : (sk.cat === 'magitek' || sk.cat === 'tools' ? 'BG_FF6_10'
      : (sk.cat === 'monster_skill' ? 'BG_FF6_04' : 'BG_FF6_01'));
    const vfxTag = sk.vfx_name ? `<span class="pill pill-vfx">✨ Unity VFX: ${esc(sk.vfx_name)}</span>` : '';

    body.innerHTML = `
      <div class="sim-modal-head">
        <div>
          <span class="badge-ff">⚔ BATTLE PREVIEW · ${esc(sk.subcat)}</span>
          <h2 id="battleSimTitle" class="sim-title">${esc(sk.name_ko)} <small>${esc(sk.name_en)}</small></h2>
        </div>
        <div class="sim-head-badges">
          ${sk.mp > 0 ? `<span class="pill pill-mp">MP ${sk.mp}</span>` : ''}
          <span class="pill" style="color:${sk.attr_color};border-color:${sk.attr_color}66">${esc(sk.attr_ko)}</span>
          <span class="pill">위력 ${sk.power || '-'}</span>
          ${vfxTag}
        </div>
      </div>

      <div class="sim-stage-wrap">
        <canvas id="ff6BattleCanvas" width="640" height="360"></canvas>
      </div>

      <div class="sim-toolbar">
        <button id="simReplayBtn" class="btn-audio-primary" type="button">▶ 다시 시뮬레이션</button>
        <button id="simEnterFullBtn" class="btn-battle-launch" type="button">🎮 원작 ATB 실전 전투</button>
        <label class="toggle-chip"><input type="checkbox" id="simAudioChk" checked /><span>🔊 효과음</span></label>
        <label class="toggle-chip"><input type="checkbox" id="simTranceChk" /><span>트랜스(2x)/크리</span></label>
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
          <option value="normal">상성 통상 (1x)</option>
          <option value="weak">약점 (2x)</option>
          <option value="half">반감 (0.5x)</option>
          <option value="null">무효 (0x)</option>
          <option value="absorb">흡수 (-1x)</option>
        </select>
        <select id="simBgSel" aria-label="전투 배경">
          ${BG_OPTIONS.map((b) => `<option value="${b.id}" ${b.id === defBg ? 'selected' : ''}>${esc(b.label)}</option>`).join('')}
        </select>
      </div>

      <div class="sim-log-box" id="simLogBox">Unity VFX 프리팹 로딩 중...</div>
      <div class="sim-log-box" id="simAudioCueBar" style="margin-top:6px;display:flex;flex-wrap:wrap;gap:6px;align-items:center"></div>
    `;

    backdrop.hidden = false;
    const canvas = document.getElementById('ff6BattleCanvas');
    const ctx = canvas.getContext('2d');
    const logBox = document.getElementById('simLogBox');
    const audioCueBar = document.getElementById('simAudioCueBar');

    // Render interactive Sound Cue Timeline & Audition Buttons (Cast SE -> Main SE -> Climax/Hit SE -> Crit SE)
    const cueEntries = [
      sk.cast_se_wav ? { key: 'cast', label: '시전음', wav: sk.cast_se_wav } : null,
      sk.se_wav ? { key: 'se1', label: '주 효과음', wav: sk.se_wav } : null,
      sk.se_wav2 ? { key: 'se2', label: '적중/절정음', wav: sk.se_wav2 } : null,
      sk.crit_se_wav ? { key: 'crit', label: '크리티컬음', wav: sk.crit_se_wav } : null,
    ].filter(Boolean);
    function renderAudioCueBar(activeKey) {
      if (!audioCueBar) return;
      if (!cueEntries.length) {
        audioCueBar.style.display = 'none';
        return;
      }
      audioCueBar.style.display = 'flex';
      audioCueBar.innerHTML = `<span style="color:#93c5fd;font-size:12px;font-weight:700">🔊 사운드 큐:</span>` +
        cueEntries.map((c) => {
          const stem = c.wav.split('/').pop().replace('.wav', '');
          const lit = activeKey === c.key;
          return `<button type="button" class="btn-audio-ghost sim-cue-btn" data-wav="${esc(c.wav)}" data-cue="${c.key}" style="padding:3px 9px;font-size:11.5px;${lit ? 'border-color:#fde047;color:#fde047;background:rgba(250,204,21,0.16)' : ''}">▶ ${esc(c.label)} <small style="opacity:0.75">(${esc(stem)})</small></button>`;
        }).join('');
      audioCueBar.querySelectorAll('.sim-cue-btn').forEach((b) => {
        b.addEventListener('click', () => {
          if (AU) AU.setSeEnabled(true);
          playSe(b.dataset.wav, { vol: 0.95, label: b.dataset.cue });
          renderAudioCueBar(b.dataset.cue);
        });
      });
    }
    renderAudioCueBar('');

    let rafId = null;
    let disposed = false;
    activeCleanup = () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = null;
    };

    const MONSTERS = [
      { name: '제국군 병사', path: 'Battle/Monster/MN_FF6_002/MN_FF6_002_C00.png', shadowTex: 'Battle/Monster/MN_FF6_002/MN_FF6_002_Shadow.png', maxHp: 3200, def: 80, mdef: 110, eva: 0, meva: 0, boss: false },
      { name: '마도 아머',   path: 'Battle/Monster/MN_FF6_064/MN_FF6_064_C00.png', shadowTex: '', maxHp: 5800, def: 110, mdef: 120, eva: 0, meva: 0, boss: false },
      { name: '베히모스',    path: 'Battle/Monster/MN_FF6_030/MN_FF6_030_C00.png', shadowTex: '', maxHp: 8500, def: 120, mdef: 130, eva: 5, meva: 5, boss: true },
    ];

    async function startSim() {
      if (rafId) cancelAnimationFrame(rafId);
      stopAllAudio();

      soundEnabled = document.getElementById('simAudioChk').checked;
      if (AU) {
        AU.setSeEnabled(soundEnabled);
        AU.preloadSkillAudio({ castSe: sk.cast_se_wav, se1: sk.se_wav, se2: sk.se_wav2, critSe: sk.crit_se_wav });
      }
      const isTrance = document.getElementById('simTranceChk').checked;
      const targetMode = document.getElementById('simTargetSel').value;
      const lv = Number(document.getElementById('simPresetSel').value);
      const attrMode = document.getElementById('simAttrSel').value;
      const bgId = document.getElementById('simBgSel').value;
      const bgInfo = BG_OPTIONS.find((b) => b.id === bgId) || BG_OPTIONS[0];
      const bgImg = V.loadImage(bgInfo.path);

      // Load real Unity ef_ff6_* prefab + authentic school Cast Aura prefab (ef_ff6_white / black / summon)!
      const castAuraName = sk.cat !== 'monster_skill' ? V.getCastAuraVfxName(sk.cat) : '';
      const [vfxPrefab, castAuraPrefab] = await Promise.all([
        V.loadVfxPrefab(sk.vfx_name || sk.effect_name || ''),
        castAuraName ? V.loadVfxPrefab(castAuraName) : Promise.resolve(null),
      ]);
      if (disposed) return;

      const isMonsterCast = sk.cat === 'monster_skill';
      const isMagic = ['white_magic', 'black_magic', 'effect_magic', 'esper', 'lore', 'magitek', 'dance'].includes(sk.cat);

      const casterKey = pickCasterKey(sk, isTrance);
      const otherKeys = ['locke', 'edgar', 'sabin', 'celes']
        .filter((k) => k !== casterKey && !(casterKey === 'trance' && k === 'terra')).slice(0, 3);
      const party = [casterKey, ...otherKeys].map((k, idx) => {
        const base = PREVIEW_HEROES[k];
        const scale = lv / 40;
        const maxHp = Math.min(9999, Math.round(base.hp * scale));
        return {
          key: k, dir: base.dir, name: base.name, wp: base.wp,
          lv, str: Math.min(128, Math.round(28 + lv * 0.65)),
          mag: Math.min(128, Math.round(30 + lv * 0.72)),
          agi: Math.min(128, Math.round(28 + lv * 0.4)),
          atk: Math.min(255, Math.round(45 + lv * 1.4)),
          def: 85, mdef: 80, eva: 10, meva: 10,
          x: 472 + idx * 16, y: 112 + idx * 42, baseX: 472 + idx * 16, baseY: 112 + idx * 42,
          hp: isAllyHeal ? Math.round(maxHp * 0.45) : maxHp, maxHp,
          mp: Math.min(999, Math.round(base.mp * scale)),
          atb: idx === 0 ? 450 : 190 + idx * 70,
          frame: 'Idle_00', hitFlash: 0, conds: new Set(isTrance && idx === 0 ? [F.COND.TRANCE] : []),
          isEnemy: false,
        };
      });

      const enemyTemplates = targetMode === 'multi' ? MONSTERS : [MONSTERS[1]];
      const attrId = sk.attr_id || 1;
      const enemies = enemyTemplates.map((m, idx) => {
        const pos = targetMode === 'multi'
          ? [{ x: 118, y: 120 }, { x: 200, y: 170 }, { x: 112, y: 218 }][idx]
          : { x: 175, y: 168 };
        const maxHp = Math.min(9999, Math.round(m.maxHp * (lv / 40)));
        return {
          name: m.name, img: V.loadImage(m.path), shadowTex: m.shadowTex || '', boss: m.boss,
          lv, atk: Math.round(20 + lv * 0.8), mag: Math.round(18 + lv * 0.7),
          def: m.def, mdef: m.mdef, eva: m.eva, meva: m.meva,
          weak: attrMode === 'weak' ? [attrId] : [],
          half: attrMode === 'half' ? [attrId] : [],
          null: attrMode === 'null' ? [attrId] : [],
          absorb: attrMode === 'absorb' ? [attrId] : [],
          x: pos.x, y: pos.y, hp: maxHp, maxHp,
          hitFlash: 0, shakeX: 0, dissolve: 0, isEnemy: true, conds: new Set(),
        };
      });

      party.forEach((h) => {
        ['Idle_00', 'IdleR_00', 'WalkL_00', 'WalkL_01', 'WalkL_02', 'WalkR_00', 'WalkB_00', 'Ready_00', 'ReadyR_00',
         'SkillReady_00', 'SkillReady_01', 'HandsUp_00', 'HandsUpB_00', 'FingerUp_00', 'FingerUp_01',
         'LeftAttack_00', 'LeftAttackR_00', 'RightAttack_00', 'Dying_00', 'Damage_00', 'Win_00', 'WinR_00']
          .forEach((f) => {
            heroSprite(h.dir, f);
            if (h.dir === 'BC_FF6_P001') heroSprite('BC_FF6_P001_TR', f);
          });
      });

      const activeVfxList = [];
      const popups = [];
      const afterimageTrail = [];
      let afterimageAcc = 0;
      let castAuraSpawned = false;
      let vfxSpawned = false;
      let impactTriggered = false;
      let se1Played = false;
      let se2Played = false;
      let castSePlayed = false;
      let shakeAmp = 0;
      let screenFlash = 0;
      let screenFlashColor = '#ffffff';
      let lastTime = performance.now();
      let simElapsed = 0;
      const hasNativeCasterMove = !!(vfxPrefab && vfxPrefab.reactions && vfxPrefab.reactions.some((r) => r.type === 24 || r.type === 33 || r.type === 34));

      const chantSec = F.calcChantingTime(sk.wait || 0, party[0], 3);
      const reacCount = vfxPrefab && vfxPrefab.reactions ? vfxPrefab.reactions.length : 0;
      const trCount = vfxPrefab && vfxPrefab.trails ? vfxPrefab.trails.length : 0;
      const prefabInfo = vfxPrefab
        ? `Unity VFX [${vfxPrefab.name}] (이미터 ${vfxPrefab.emitters.length}${trCount ? ` · 트레일 ${trCount}` : ''} · 스프라이트 ${vfxPrefab.sprites.length} · 연출 ${reacCount})`
        : '프로시저럴 이펙트';
      logBox.innerHTML = `<strong>[대기]</strong> ${party[0].name} ATB 축적 (550 만충 · Lv.${lv} · 영창 ${chantSec.toFixed(2)}s) · ${esc(prefabInfo)}`;

      const vfxDur = vfxPrefab ? Math.min(6.2, Math.max(1.0, vfxPrefab.duration)) : 1.1;
      const impactTime = 1.05 + (vfxPrefab && vfxPrefab.dmgCalcAt != null ? vfxPrefab.dmgCalcAt : Math.min(2.9, vfxDur * 0.52));
      const endVfxTime = 1.05 + vfxDur + 0.35;
      const totalTime = endVfxTime + 1.15;

      function stepAndRender(dt, renderNow) {
        simElapsed += dt;
        const t = simElapsed;

        const caster = party[0];
        let swingProg = -1;

        if (t < 0.5) {
          party.forEach((h, i) => {
            h.atb = Math.min(550, h.atb + F.calcATBIncrement(h, dt * 3.0, 2, false) * (i === 0 ? 1.5 : 0.7));
            h.frame = 'Idle_00';
          });
        } else if (t < 1.05) {
          const p = Math.min(1, (t - 0.5) / 0.25);
          if (!isMonsterCast) {
            caster.x = caster.baseX - p * 44;
            caster.y = caster.baseY;
            caster.frame = p < 1 ? (Math.floor(t * 14) % 2 === 0 ? 'WalkL_00' : 'WalkL_01')
              : (isMagic ? (Math.floor(t * 10) % 2 === 0 ? 'SkillReady_00' : 'SkillReady_01') : 'Ready_00');
          } else {
            enemies[0].shakeX = Math.sin(t * 36) * 4;
          }
          if (t >= 0.58 && !castSePlayed) {
            castSePlayed = true;
            if (!isMonsterCast && sk.mp > 0) caster.mp = Math.max(0, caster.mp - sk.mp);
            // Spawn authentic Unity Cast Aura prefab (ef_ff6_white / ef_ff6_black / ef_ff6_summon)!
            if (!isMonsterCast && castAuraPrefab && !castAuraSpawned) {
              castAuraSpawned = true;
              const cSz = { w: Math.round(32 * V.BATTLE_SCALE), h: Math.round(32 * V.BATTLE_SCALE) };
              activeVfxList.push(new V.VfxInstance(castAuraPrefab, [], {
                casterAnchor: { x: caster.baseX - 44, y: caster.baseY, w: cSz.w, h: cSz.h },
                silent: true,
              }));
            }
            // Play authentic FF6 school cast chime (White/Black/Effect/Blue/Esper/Prophecy)!
            if (renderNow && sk.cast_se_wav) {
              playSe(sk.cast_se_wav, { vol: 0.7, label: '시전음' });
              renderAudioCueBar('cast');
            }
            const seList = [sk.cast_se_wav ? '시전음' : '', sk.se_wav ? sk.se_wav.split('/').pop().replace('.wav', '') : '', sk.se_wav2 ? sk.se_wav2.split('/').pop().replace('.wav', '') : ''].filter(Boolean);
            logBox.innerHTML = `<strong>[시전]</strong> ${isMonsterCast ? enemies[0].name : caster.name} → <b>${esc(sk.name_ko)}</b> ${sk.blitz_input ? `(커맨드 ${esc(sk.blitz_input)})` : ''} · ${esc(prefabInfo)}${seList.length ? `<div class="sim-trace-line">🔊 사운드 큐: ${esc(seList.join(' → '))}</div>` : ''}`;
          }
        } else if (t < endVfxTime) {
          if (!isMonsterCast) {
            caster.x = caster.baseX - 44;
            caster.y = caster.baseY;
            caster.frame = isMagic || sk.cat === 'esper' || isAllyHeal ? 'HandsUp_00' : 'LeftAttack_00';
            if (!isMagic && !isAllyHeal && t < 1.45) {
              swingProg = Math.min(1, (t - 1.05) / 0.32);
            }
            if (!hasNativeCasterMove && (sk.cat === 'blitz' || sk.cat === 'bushido')) {
              const dashP = Math.sin(Math.min(1, (t - 1.05) / 0.45) * Math.PI);
              caster.x = caster.baseX - 44 - dashP * 185;
            }
          } else {
            enemies[0].shakeX = 0;
          }

          const targets = isMonsterCast
            ? (targetMode === 'multi' ? party : [party[0]])
            : (isAllyHeal ? (targetMode === 'multi' ? party : [party[0]]) : enemies);

          if (!vfxSpawned) {
            vfxSpawned = true;
            const anchors = targets.map((tg) => {
              const sz = tg.isEnemy ? V.getUnitSpriteSize(tg.img) : { w: Math.round(32 * V.BATTLE_SCALE), h: Math.round(32 * V.BATTLE_SCALE) };
              return { x: tg.x, y: tg.y, w: sz.w, h: sz.h };
            });
            const casterObj = isMonsterCast ? enemies[0] : caster;
            const cSz = casterObj.isEnemy ? V.getUnitSpriteSize(casterObj.img) : { w: Math.round(32 * V.BATTLE_SCALE), h: Math.round(32 * V.BATTLE_SCALE) };
            activeVfxList.push(new V.VfxInstance(vfxPrefab, anchors, {
              casterAnchor: { x: casterObj.x, y: casterObj.y, w: cSz.w, h: cSz.h },
              fallbackColor: sk.attr_color,
              silent: !renderNow,
              audio: { se1: sk.se_wav || '', se2: sk.se_wav2 || '', critSe: sk.crit_se_wav || '' },
              onAudioCue: (wav, kind) => {
                if (kind === 'se1') se1Played = true;
                if (kind === 'se2') se2Played = true;
                playSe(wav, { vol: kind === 'se2' ? 0.95 : 0.9, label: kind });
                renderAudioCueBar(kind);
              },
            }));
            // Fallback SE1 if prefab has no embedded audio cue
            if (renderNow && !se1Played && sk.se_wav && !(vfxPrefab && vfxPrefab.audio && vfxPrefab.audio.se1)) {
              se1Played = true;
              playSe(sk.se_wav, { vol: 0.9, label: 'se1' });
              renderAudioCueBar('se1');
            }
          }

          if (t >= impactTime && !impactTriggered) {
            impactTriggered = true;
            if (renderNow && sk.se_wav2 && !se2Played) { se2Played = true; playSe(sk.se_wav2, { vol: 0.95, label: 'se2' }); }
            if (renderNow && isTrance && sk.crit_se_wav) playSe(sk.crit_se_wav, { vol: 0.9, label: 'crit' });
            shakeAmp = isAllyHeal ? 0 : (sk.cat === 'esper' || sk.power >= 80 ? 10 : 4.5);
            screenFlash = 0.55;
            screenFlashColor = isAllyHeal ? '#86efac' : (sk.attr_color || '#ffffff');

            const attacker = isMonsterCast ? enemies[0] : caster;
            const abObj = {
              id: sk.id, ko: sk.name_ko, en: sk.name_en,
              power: sk.power || 0, acc: sk.accuracy || 100, attr: sk.attr_id || 0,
              prog: sk.process_prog || '', dataA: 0, flags: [],
            };
            let firstTrace = [];
            const summary = [];

            targets.forEach((tg, i) => {
              let res;
              const spec = F.calcSpecialSkill(attacker, tg, abObj);
              if (spec.handled) {
                res = spec;
              } else if (sk.power <= 0) {
                const validCond = (sk.conditions || []).find((c) => c && !/\(0%\)/.test(c));
                const lbl = validCond || (sk.cat === 'esper' ? sk.name_ko : (sk.sys_ko === '보조' ? 'BUFF' : sk.name_ko));
                res = { hit: true, damage: 0, heal: isAllyHeal, crit: false, label: lbl, trace: [`비데미지 효과 (${lbl})`] };
              } else if (isMagic || isAllyHeal) {
                res = F.calcMagicDamage(attacker, tg, abObj, {
                  isHeal: isAllyHeal,
                  isMulti: targets.length > 1,
                  noMultiSplit: sk.cat === 'esper' || sk.cat === 'dance' || sk.cat === 'lore',
                  forceTrance: isTrance,
                  alwaysHit: true,
                });
              } else {
                res = F.calcPhysicalDamage(attacker, tg, {
                  ability: abObj,
                  isMulti: targets.length > 1,
                  noMultiSplit: sk.cat === 'bushido' || sk.cat === 'blitz' || sk.cat === 'tools',
                  forceCrit: isTrance,
                  alwaysHit: true,
                });
              }
              if (i === 0) firstTrace = res.trace || [];
              tg.hitFlash = 0.42;
              if (res.damage > 0) {
                if (res.heal) tg.hp = Math.min(tg.maxHp, tg.hp + res.damage);
                else tg.hp = Math.max(0, tg.hp - res.damage);
              }
              const firstCond = (sk.conditions || []).find((c) => c && !/\(0%\)/.test(c)) || '';
              popups.push({
                x: tg.x, y: tg.y - 24, vy: -105, baseY: tg.y - 8, bounces: 0,
                text: res.label, heal: res.heal, crit: res.crit, resType: res.resType,
                sub: (firstCond && res.damage > 0) ? firstCond : (res.resType === 'weak' ? '약점!' : (res.resType === 'absorb' ? '흡수' : '')),
                age: 0, delay: i * 0.08,
              });
              summary.push(`${tg.name} ${res.label}`);
            });

            logBox.innerHTML = `<strong>[IL2CPP 적중]</strong> ${esc(summary.join(' / '))}<div class="sim-trace-line">${esc(firstTrace.join(' → '))}</div>`;
          }
        } else {
          const p = Math.min(1, (t - endVfxTime) / 0.28);
          caster.x = caster.baseX - (1 - p) * 44;
          caster.y = caster.baseY;
          caster.atb = 0;
          const allDead = enemies.every((e) => e.hp <= 0);
          caster.frame = p < 1 ? 'WalkL_00' : (allDead ? 'Win_00' : 'Idle_00');
        }

        // Update Unity VFX FIRST so EffectReactionInspector choreography drives background/camera/units on this frame!
        for (let i = activeVfxList.length - 1; i >= 0; i--) {
          activeVfxList[i].update(dt);
          if (activeVfxList[i].isDone()) activeVfxList.splice(i, 1);
        }

        const rState = V.mergeReactionStates(activeVfxList);

        // Apply authentic v4/v8 character motion choreography + mid-flame Trance Morph!
        if (!isMonsterCast && rState.morphSwap && caster.dir === 'BC_FF6_P001') {
          caster.dir = 'BC_FF6_P001_TR';
        }
        if (!isMonsterCast && rState.casterMove) {
          caster.x = rState.casterMove.x;
          caster.y = rState.casterMove.y;
        }
        if (!isMonsterCast && rState.casterMotion) {
          const candSp = heroSprite(caster.dir, rState.casterMotion);
          if (candSp && (!candSp.complete || candSp.naturalWidth > 0)) {
            caster.frame = rState.casterMotion;
          }
        }
        // Maintain glowing translucent afterimage ring buffer (Sabin Phantom Rush / Mirage Dive!)
        for (let i = afterimageTrail.length - 1; i >= 0; i--) {
          afterimageTrail[i].age += dt;
          if (afterimageTrail[i].age >= afterimageTrail[i].life) afterimageTrail.splice(i, 1);
        }
        if (!isMonsterCast && rState.casterAfterimage) {
          afterimageAcc += dt;
          if (afterimageAcc >= 0.025) {
            afterimageAcc = 0;
            afterimageTrail.push({
              x: caster.x, y: caster.y,
              img: heroSprite(caster.dir, caster.frame),
              age: 0,
              life: Math.max(0.32, rState.casterAfterimage.life * 2.8),
              alpha: rState.casterAfterimage.alpha || 0.62,
            });
            while (afterimageTrail.length > Math.max(8, rState.casterAfterimage.size || 10)) afterimageTrail.shift();
          }
        }

        if (!renderNow) {
          enemies.forEach((en) => {
            if (en.hp <= 0) en.dissolve = Math.min(1, en.dissolve + dt * 1.4);
            if (en.hitFlash > 0) en.hitFlash = Math.max(0, en.hitFlash - dt);
          });
          party.forEach((h) => { if (h.hitFlash > 0) h.hitFlash = Math.max(0, h.hitFlash - dt); });
          popups.forEach((pp) => {
            pp.age += dt;
            if (pp.age < pp.delay) return;
            if (pp.bounces < 2) {
              pp.y += pp.vy * dt;
              pp.vy += 420 * dt;
              if (pp.y >= pp.baseY) { pp.y = pp.baseY; pp.vy = -Math.abs(pp.vy) * 0.42; pp.bounces++; }
            }
          });
          return;
        }

        const entityRx = V.getEntityReactionStyle(rState);

        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, 640, 360);
        ctx.save();
        let camDx = rState.shakeX || 0;
        let camDy = rState.shakeY || 0;
        if (shakeAmp > 0.2) {
          camDx += (Math.random() - 0.5) * shakeAmp;
          camDy += (Math.random() - 0.5) * shakeAmp;
          shakeAmp *= 0.88;
        }
        if (Math.abs(camDx) > 0.05 || Math.abs(camDy) > 0.05) {
          ctx.translate(Math.round(camDx), Math.round(camDy));
        }

        // 1. Background (1:1 aspect-preserving + Meteor Red Tint / Hellfire Raster Wave / Mog Dance Terrain Swap + MultiSprite!)
        V.drawBattleBackground(ctx, bgImg, rState);
        V.drawMultiSpriteOverlay(ctx, rState);

        // Back-Camera VFX (camType === 3) behind units!
        for (let i = 0; i < activeVfxList.length; i++) {
          activeVfxList[i].drawBack(ctx);
        }

        // 2. Draw Enemies (1:1 CameraBattle PPU=1.0 + TargetMove sky-toss + CharaReverse Suplex 180° flip + Odin Cutting!)
        enemies.forEach((en) => {
          if (en.hp <= 0) {
            en.dissolve = Math.min(1, en.dissolve + dt * 1.4);
          }
          if (en.dissolve >= 1) return;
          if (en.hitFlash > 0) en.hitFlash = Math.max(0, en.hitFlash - dt);
          const tmvX = (!isAllyHeal && !isMonsterCast && rState.targetMove) ? rState.targetMove.dx : 0;
          const tmvY = (!isAllyHeal && !isMonsterCast && rState.targetMove) ? rState.targetMove.dy : 0;
          const flipY = !isAllyHeal && !isMonsterCast && !!rState.targetFlipY;
          const shX = (!isAllyHeal && !isMonsterCast && rState.entityShudder) ? rState.entityShudder.dx : 0;
          const shY = (!isAllyHeal && !isMonsterCast && rState.entityShudder) ? rState.entityShudder.dy : 0;
          const dx = en.x + tmvX + shX + en.shakeX + (en.hitFlash > 0 ? (Math.random() - 0.5) * 6 : 0);
          const dy = en.y + tmvY + shY;
          const effDissolve = Math.max(en.dissolve || 0, (!isAllyHeal && !isMonsterCast) ? (rState.entityDissolve || 0) : 0);
          let dh = 64;
          if (en.img && en.img.complete && en.img.naturalWidth > 0) {
            const sz = V.getUnitSpriteSize(en.img);
            const dw = sz.w;
            dh = sz.h;
            if (effDissolve < 0.5) {
              V.drawMonsterShadow(ctx, en.shadowTex, en.x + tmvX, en.y, en.y + dh / 2 - 4, -tmvY);
            }
            if (!isAllyHeal && !isMonsterCast && rState.entityCut) {
              V.drawCutMonster(ctx, en.img, dx - dw / 2, dy - dh / 2, dw, dh, rState.entityCut);
            } else if (effDissolve > 0.01) {
              V.drawDissolvingMonster(ctx, en.img, dx - dw / 2, dy - dh / 2, dw, dh, effDissolve, en.boss);
            } else {
              ctx.save();
              if (!isAllyHeal && !isMonsterCast) {
                if (entityRx.alpha < 0.99) ctx.globalAlpha = entityRx.alpha;
                if (entityRx.filter !== 'none') ctx.filter = entityRx.filter;
              }
              if (en.hitFlash > 0 && Math.floor(en.hitFlash * 28) % 2 === 0) ctx.filter = 'brightness(3.2)';
              if (flipY) {
                ctx.translate(Math.round(dx), Math.round(dy));
                ctx.scale(1, -1);
                ctx.drawImage(en.img, Math.round(-dw / 2), Math.round(-dh / 2), dw, dh);
              } else {
                ctx.drawImage(en.img, Math.round(dx - dw / 2), Math.round(dy - dh / 2), dw, dh);
              }
              ctx.restore();
            }
          }
          // HP bar (stays anchored when enemy is grounded)
          if (en.hp > 0 && Math.abs(tmvY) < 40) {
            const bw = 64, bx = Math.round(en.x - bw / 2), by = Math.round(en.y + dh / 2 + 4);
            ctx.fillStyle = 'rgba(0,0,0,0.68)';
            ctx.fillRect(bx, by, bw, 5);
            ctx.fillStyle = en.hp / en.maxHp > 0.25 ? '#ef4444' : '#facc15';
            ctx.fillRect(bx + 1, by + 1, Math.round((bw - 2) * (en.hp / en.maxHp)), 3);
          }
        });

        // 3. Draw Heroes (1:1 CameraBattle PPU=1.0 + Afterimage Trail + Real Unity Cast Aura + Motion/PartyMulti Choreography!)
        party.forEach((h, idx) => {
          if (h.hitFlash > 0) h.hitFlash = Math.max(0, h.hitFlash - dt);
          const pm = rState.partyMoves && rState.partyMoves[idx];
          const hx = h.x + (pm ? pm.dx : 0);
          const hy = h.y + (pm ? pm.dy : 0);
          const fr = h.hitFlash > 0 && !isAllyHeal ? 'Damage_00' : (pm && pm.dy < -12 ? 'HandsUp_00' : h.frame);
          let sp = heroSprite(h.dir, fr);
          if (!sp || !sp.complete || !sp.naturalWidth) sp = heroSprite(h.dir, 'Idle_00');
          const shadowY = (idx === 0 && !isMonsterCast && rState.casterMove) || pm ? Math.max(hy + 22, h.baseY + 22) : hy + 22;
          V.drawGroundShadow(ctx, hx, shadowY, 1.0);
          if (sp && sp.complete && sp.naturalWidth > 0) {
            const sz = V.getUnitSpriteSize(sp);
            if (idx === 0 && afterimageTrail.length) {
              V.drawAfterimageTrail(ctx, afterimageTrail, sp, sz.w, sz.h);
            }
            ctx.save();
            if (isAllyHeal || isMonsterCast) {
              if (entityRx.alpha < 0.99) ctx.globalAlpha = entityRx.alpha;
              if (entityRx.filter !== 'none') ctx.filter = entityRx.filter;
            }
            if (idx === 0 && rState.casterFlipX) {
              ctx.translate(Math.round(hx), Math.round(hy));
              ctx.scale(-1, 1);
              ctx.drawImage(sp, Math.round(-sz.w / 2), Math.round(-sz.h / 2), sz.w, sz.h);
            } else {
              ctx.drawImage(sp, Math.round(hx - sz.w / 2), Math.round(hy - sz.h / 2), sz.w, sz.h);
            }
            ctx.restore();
          }
          if (idx === 0 && swingProg >= 0 && h.wp) {
            V.drawWeaponSwing(ctx, hx, hy, h.wp, swingProg);
          }
        });

        // 4. Draw Front-Camera (camType !== 3) Unity ef_ff6_* VFX + Dice Overlay + NegativePositive/WhiteOut Post-FX!
        for (let i = 0; i < activeVfxList.length; i++) {
          activeVfxList[i].drawFront(ctx);
        }
        V.drawDiceOverlay(ctx, rState, enemies[0]);
        V.drawScreenPostFx(ctx, rState);

        // Screen flash
        if (screenFlash > 0.02) {
          ctx.fillStyle = screenFlashColor;
          ctx.globalAlpha = screenFlash * 0.42;
          ctx.fillRect(0, 0, 640, 272);
          ctx.globalAlpha = 1;
          screenFlash *= 0.84;
        }

        // 5. Pixel Damage Number Popups (FF6 bounce physics!)
        popups.forEach((pp) => {
          pp.age += dt;
          if (pp.age < pp.delay) return;
          if (pp.bounces < 2) {
            pp.y += pp.vy * dt;
            pp.vy += 420 * dt;
            if (pp.y >= pp.baseY) {
              pp.y = pp.baseY;
              pp.vy = -Math.abs(pp.vy) * 0.42;
              pp.bounces++;
            }
          }
          V.drawDamagePopup(ctx, pp);
        });

        ctx.restore();

        // 6. Top Skill Name Banner + Live Reaction Choreography Pill
        if (t >= 0.45 && t < endVfxTime + 0.3) {
          drawWindowBox(ctx, 140, 8, 360, 30);
          ctx.fillStyle = '#ffffff';
          ctx.font = '800 14.5px "Malgun Gothic", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(sk.name_ko, 320, 28);
        }
        if (rState.activeLabels.length) {
          const pillTxt = '✨ ' + rState.activeLabels.slice(0, 3).join(' · ');
          ctx.save();
          ctx.font = '700 10.5px "Malgun Gothic", sans-serif';
          const tw = Math.min(280, ctx.measureText(pillTxt).width + 14);
          ctx.fillStyle = 'rgba(6, 12, 34, 0.8)';
          ctx.fillRect(634 - tw, 250, tw, 18);
          ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
          ctx.lineWidth = 1;
          ctx.strokeRect(634 - tw, 250, tw, 18);
          ctx.fillStyle = '#fde047';
          ctx.textAlign = 'right';
          ctx.fillText(pillTxt, 628, 263);
          ctx.restore();
        }

        // 7. Bottom HUD
        drawWindowBox(ctx, 4, 274, 212, 82);
        ctx.textAlign = 'left';
        ctx.font = '700 12.5px "Malgun Gothic", sans-serif';
        enemies.forEach((en, i) => {
          ctx.fillStyle = en.hp > 0 ? '#eef4ff' : '#64748b';
          ctx.fillText(en.name, 14, 295 + i * 22);
          ctx.textAlign = 'right';
          ctx.fillStyle = en.hp > 0 ? '#fca5a5' : '#64748b';
          ctx.fillText(`${en.hp}/${en.maxHp}`, 206, 295 + i * 22);
          ctx.textAlign = 'left';
        });

        drawWindowBox(ctx, 220, 274, 416, 82);
        party.forEach((h, i) => {
          const ry = 292 + i * 18;
          ctx.font = '700 12px "Malgun Gothic", sans-serif';
          ctx.fillStyle = i === 0 ? '#fde047' : '#eef4ff';
          ctx.fillText(h.name, 232, ry);
          ctx.textAlign = 'right';
          ctx.fillStyle = h.hp / h.maxHp <= 0.25 ? '#fde047' : '#ffffff';
          ctx.fillText(`HP ${h.hp}`, 386, ry);
          ctx.fillStyle = '#7dd3fc';
          ctx.fillText(`MP ${h.mp}`, 464, ry);
          ctx.textAlign = 'left';
          const ax = 480, aw = 140;
          ctx.fillStyle = '#071026'; ctx.fillRect(ax, ry - 9, aw, 8);
          ctx.strokeStyle = '#5c82d6'; ctx.lineWidth = 1; ctx.strokeRect(ax, ry - 9, aw, 8);
          const ratio = Math.min(1, h.atb / 550);
          ctx.fillStyle = ratio >= 1 ? '#fde047' : '#38bdf8';
          ctx.fillRect(ax + 1, ry - 8, Math.round((aw - 2) * ratio), 6);
        });

      }

      function waitImgsAndStart() {
        if (jumpToSec > 0) {
          const imgs = [bgImg, ...enemies.map((e) => e.img)];
          [vfxPrefab, castAuraPrefab].forEach((pf) => {
            if (!pf) return;
            (pf.emitters || []).forEach((em) => {
              if (em.mat && em.mat.tex) imgs.push(V.loadImage(em.mat.tex));
              if (em.mat && em.mat.maskTex) imgs.push(V.loadImage(em.mat.maskTex));
            });
            (pf.sprites || []).forEach((sp) => { if (sp.tex) imgs.push(V.loadImage(sp.tex)); });
            (pf.reactions || []).forEach((r) => {
              if (r.bgTex) imgs.push(V.loadImage(r.bgTex.replace(/bg_ff6_(\d+)/gi, (_, n) => `BG_FF6_${n}`)));
              if (r.msTex) imgs.push(V.loadImage(r.msTex));
              if (r.diceFaces) r.diceFaces.forEach((df) => { if (df.tex) imgs.push(V.loadImage(df.tex)); });
            });
          });
          party.forEach((h) => {
            ['Idle_00', 'HandsUp_00', 'HandsUpB_00', 'LeftAttack_00', 'Dying_00', 'WinR_00', 'Ready_00', 'SkillReady_00'].forEach((f) => imgs.push(heroSprite(h.dir, f)));
          });
          const pending = imgs.filter((im) => im && !im.complete).map((im) => new Promise((res) => {
            im.addEventListener('load', res, { once: true });
            im.addEventListener('error', res, { once: true });
          }));
          Promise.race([
            Promise.all(pending),
            new Promise((res) => setTimeout(res, 1200)),
          ]).then(() => {
            if (disposed) return;
            const step = 1 / 60;
            const nSteps = Math.max(1, Math.round(jumpToSec / step));
            for (let i = 0; i < nSteps - 1; i++) stepAndRender(step, false);
            stepAndRender(step, true);
          });
          return;
        }
        rafId = requestAnimationFrame(tick);
      }

      function tick(now) {
        if (disposed) return;
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;
        stepAndRender(dt, true);
        if (simElapsed < totalTime) rafId = requestAnimationFrame(tick);
      }

      waitImgsAndStart();
    }

    document.getElementById('simReplayBtn').addEventListener('click', startSim);
    document.getElementById('simEnterFullBtn').addEventListener('click', () => {
      openFullBattle({ focusSkill: sk });
    });
    ['simTranceChk', 'simTargetSel', 'simPresetSel', 'simAttrSel', 'simBgSel'].forEach((id) => {
      document.getElementById(id).addEventListener('change', startSim);
    });
    document.getElementById('simAudioChk').addEventListener('change', (e) => {
      soundEnabled = e.target.checked;
      if (AU) AU.setSeEnabled(soundEnabled);
    });

    startSim();
  }

  // =========================================================================
  // MODE 2: FULL AUTHENTIC PLAYABLE FF6 ATB BATTLE SIMULATOR
  // =========================================================================
  const STATUS_BADGE = {
    [F.COND.HASTE]:   { t: '헤이스트', c: '#fde047' },
    [F.COND.SLOW]:    { t: '슬로우',   c: '#fb923c' },
    [F.COND.STOP]:    { t: '스톱',     c: '#f87171' },
    [F.COND.PROTECT]: { t: '프로테스', c: '#60a5fa' },
    [F.COND.SHELL]:   { t: '셸',       c: '#34d399' },
    [F.COND.REFLECT]: { t: '리플렉',   c: '#c084fc' },
    [F.COND.REGEN]:   { t: '리제네',   c: '#4ade80' },
    [F.COND.POISON]:  { t: '독',       c: '#a855f7' },
    [F.COND.SLEEP]:   { t: '수면',     c: '#93c5fd' },
    [F.COND.BLIND]:   { t: '암흑',     c: '#94a3b8' },
    [F.COND.SILENCE]: { t: '침묵',     c: '#cbd5e1' },
    [F.COND.CONFUSE]: { t: '혼란',     c: '#f472b6' },
    [F.COND.BERSERK]: { t: '버서크',   c: '#ef4444' },
    [F.COND.VANISH]:  { t: '투명',     c: '#e2e8f0' },
    [F.COND.IMAGE]:   { t: '분신',     c: '#38bdf8' },
    [F.COND.FLOAT]:   { t: '플로트',   c: '#a5f3fc' },
    [F.COND.RERAISE]: { t: '리레이즈', c: '#fcd34d' },
    [F.COND.TRANCE]:  { t: '트랜스',   c: '#f472b6' },
    [F.COND.RUNIC]:   { t: '마봉검',   c: '#67e8f9' },
    [F.COND.DEFEND]:  { t: '방어',     c: '#93c5fd' },
    [F.COND.DOOM]:    { t: '선고',     c: '#f87171' },
  };

  async function openFullBattle(opts) {
    stopActiveSession();
    const backdrop = document.getElementById('battleSimBackdrop');
    const body = document.getElementById('battleSimBody');
    const modalWin = backdrop ? backdrop.querySelector('.modal-window') : null;
    if (!backdrop || !body) return;
    if (modalWin) modalWin.classList.add('modal-fullbattle');

    backdrop.hidden = false;
    body.innerHTML = `<div style="padding:36px;text-align:center;color:#fde047">⚔ FF6 원작 전투 데이터베이스 &amp; AI VM 로딩 중...</div>`;

    let db;
    try {
      db = await getBattleDb();
    } catch (err) {
      body.innerHTML = `<div style="padding:24px;color:#fca5a5">전투 DB 로드 실패: ${esc(err.message)}</div>`;
      return;
    }

    // Default party: Terra, Locke, Sabin, Celes (classic iconic FF6 quartet!)
    const config = {
      formationId: (opts && opts.formationId) || (db.presets[0] ? db.presets[0].formationId : db.formations[0].id),
      encounterType: 'normal',
      partyLv: 25,
      battleSpeed: 3,
      atbMode: 'wait', // 'wait' | 'active'
      autoBattle: false,
      partySetup: [
        { heroId: 1, row: 'back',  weaponId: 24, shieldId: 11, helmId: 23, bodyId: 55, relic1Id: 98,  relic2Id: 119 },
        { heroId: 2, row: 'front', weaponId: 12, shieldId: 7,  helmId: 25, bodyId: 54, relic1Id: 102, relic2Id: 89  },
        { heroId: 6, row: 'front', weaponId: 89, shieldId: 0,  helmId: 21, bodyId: 50, relic1Id: 99,  relic2Id: 116 },
        { heroId: 7, row: 'front', weaponId: 29, shieldId: 12, helmId: 27, bodyId: 53, relic1Id: 105, relic2Id: 127 },
      ],
    };

    // Match recommended level of initial preset
    const initFm = db.formations.find((x) => x.id === config.formationId) || db.formations[0];
    config.partyLv = Math.max(8, Math.min(99, (initFm.lv || 15) + 4));

    // Render full battle simulator shell
    const presetOpts = db.presets.map((p) =>
      `<option value="${p.formationId}" ${p.formationId === config.formationId ? 'selected' : ''}>${p.boss ? '👑 ' : ''}${esc(p.title)} (Lv.${p.lv})</option>`
    ).join('');

    body.innerHTML = `
      <div class="fb-header">
        <div>
          <span class="badge-ff">FINAL FANTASY VI · ORIGINAL ATB BATTLE ENGINE</span>
          <h2 id="battleSimTitle" class="sim-title">원작 전투 시뮬레이터 <small id="fbFormationLabel"></small></h2>
        </div>
        <div class="fb-top-actions">
          <button id="fbPartyBtn" class="btn-audio-ghost" type="button">👥 파티·장비 편성</button>
          <button id="fbRestartBtn" class="btn-audio-primary" type="button">↻ 전투 재시작</button>
        </div>
      </div>

      <div class="fb-controls">
        <select id="fbPresetSel" aria-label="전투 프리셋" title="FF6 대표 전투 프리셋">${presetOpts}</select>
        <input id="fbFormSearch" type="search" placeholder="전체 1,062 포메이션 검색 (예: 오르트로스, 케프카)..." list="fbFormList" />
        <datalist id="fbFormList">
          ${db.formations.slice(0, 600).map((f) => `<option value="#${f.id} ${esc(f.label)} (Lv.${f.lv})"></option>`).join('')}
        </datalist>
        <select id="fbEncSel" aria-label="진형">
          <option value="normal">통상 인카운트</option>
          <option value="preemptive">선제 공격</option>
          <option value="back">백 어택</option>
          <option value="side">사이드 어택</option>
          <option value="pincer">협공</option>
        </select>
        <label class="fb-num">Lv <input id="fbLvInp" type="number" min="1" max="99" value="${config.partyLv}" /></label>
        <select id="fbSpeedSel" aria-label="전투 속도">
          <option value="1">속도 1 (최속)</option>
          <option value="2">속도 2 (빠름)</option>
          <option value="3" selected>속도 3 (표준)</option>
          <option value="4">속도 4</option>
          <option value="5">속도 5</option>
          <option value="6">속도 6 (느림)</option>
        </select>
        <select id="fbAtbModeSel" aria-label="ATB 모드">
          <option value="wait" selected>ATB: WAIT</option>
          <option value="active">ATB: ACTIVE</option>
        </select>
        <label class="toggle-chip"><input type="checkbox" id="fbBgmChk" checked /><span>♫ BGM</span></label>
        <label class="toggle-chip"><input type="checkbox" id="fbSeChk" checked /><span>🔊 SE</span></label>
        <label class="toggle-chip"><input type="checkbox" id="fbAutoChk" /><span>🤖 AUTO</span></label>
      </div>

      <!-- Collapsible Party Setup Drawer -->
      <div id="fbPartyDrawer" class="fb-party-drawer" hidden></div>

      <!-- Battle Canvas + Interactive FF6 Command Deck -->
      <div class="fb-arena-layout">
        <div class="sim-stage-wrap fb-canvas-wrap">
          <canvas id="ff6FullBattleCanvas" width="640" height="360"></canvas>
          <div id="fbResultOverlay" class="fb-result-overlay" hidden></div>
        </div>

        <div class="fb-command-deck" id="fbCommandDeck">
          <div class="fb-deck-head">
            <div id="fbReadyTabs" class="fb-ready-tabs"></div>
            <div id="fbTurnHint" class="fb-turn-hint">ATB 게이지 축적 중...</div>
          </div>
          <div class="fb-deck-body">
            <div class="fb-main-cmds" id="fbMainCmds"></div>
            <div class="fb-sub-panel" id="fbSubPanel">
              <div class="fb-sub-placeholder">ATB가 가득 찬 캐릭터의 커맨드를 선택하세요.<br/>적·아군을 캔버스에서 직접 클릭해도 대상을 지정할 수 있습니다.</div>
            </div>
          </div>
          <div class="fb-kbd-bar">
            <span><kbd>↑</kbd><kbd>↓</kbd> 선택 · <kbd>Z</kbd>/<kbd>Enter</kbd> 결정 · <kbd>X</kbd> 취소 · <kbd>Tab</kbd> 캐릭터 전환 · <kbd>Shift</kbd> 단/전체</span>
          </div>
        </div>
      </div>

      <!-- Live IL2CPP Formula & Monster AI VM Trace Console -->
      <details class="fb-trace-drawer" open>
        <summary>📜 실시간 전투 로그 · IL2CPP 수식 트레이스 · Monster AI VM 실행 추적</summary>
        <div id="fbTraceLog" class="fb-trace-log"></div>
      </details>
    `;

    const canvas = document.getElementById('ff6FullBattleCanvas');
    const ctx = canvas.getContext('2d');
    const traceEl = document.getElementById('fbTraceLog');
    const readyTabsEl = document.getElementById('fbReadyTabs');
    const turnHintEl = document.getElementById('fbTurnHint');
    const mainCmdsEl = document.getElementById('fbMainCmds');
    const subPanelEl = document.getElementById('fbSubPanel');
    const resultOverlayEl = document.getElementById('fbResultOverlay');
    const partyDrawerEl = document.getElementById('fbPartyDrawer');
    const formationLabelEl = document.getElementById('fbFormationLabel');

    // Battle runtime state
    let rafId = null;
    let disposed = false;
    let battle = null;
    let activeMiniGame = null;
    let selectedCmdIdx = 0;

    function clearMiniGame() {
      if (activeMiniGame && activeMiniGame.cleanup) {
        try { activeMiniGame.cleanup(); } catch (_) {}
      }
      activeMiniGame = null;
    }

    function pushLog(tag, text, detail) {
      const div = document.createElement('div');
      div.className = 'fb-log-entry';
      div.innerHTML = `<span class="fb-log-tag">[${esc(tag)}]</span> <span>${esc(text)}</span>${detail ? `<div class="fb-log-detail">${esc(detail)}</div>` : ''}`;
      traceEl.prepend(div);
      while (traceEl.children.length > 60) traceEl.removeChild(traceEl.lastChild);
    }

    function describeArmorTag(a) {
      if (!a) return '';
      const tags = [];
      if (a.def || a.mdef) tags.push(`방${a.def}/마${a.mdef}`);
      if (a.absorb && a.absorb.length) tags.push('흡수:' + a.absorb.map((x) => F.ATTR_NAMES[x] || x).join('/'));
      if (a.flags) {
        if (a.flags.celestriad) tags.push('MP=1');
        if (a.flags.goldHairpin) tags.push('MP½');
        if (a.flags.dualcast) tags.push('연속마법');
        if (a.flags.genji) tags.push('이도류');
        if (a.flags.offering) tags.push('4연타');
        if (a.flags.counter) tags.push('반격');
        if (a.flags.ribbon) tags.push('상태면역');
        if (a.flags.growthEgg) tags.push('EXP×2');
        if (a.flags.earrings) tags.push('마법×1.25');
        if (a.flags.atlas) tags.push('물리×1.25');
        if (a.flags.heroRing) tags.push('공마×1.25');
      }
      if (a.wearConds && a.wearConds.length) {
        const wcNames = a.wearConds.map((c) => (STATUS_BADGE[c] && STATUS_BADGE[c].t) || '').filter(Boolean);
        if (wcNames.length) tags.push('자동:' + wcNames.slice(0, 3).join('/'));
      }
      return tags.length ? ` (${tags.join('·')})` : '';
    }

    function renderPartyDrawer() {
      const heroOpts = db.heroes.map((h) => `<option value="${h.id}">${esc(h.ko)} (${esc(h.cmdKo)})</option>`).join('');
      const wpList = Object.values(db.weapons).filter((w) => w.id > 1).sort((a, b) => b.atk - a.atk);
      const wpOpts = wpList.map((w) => `<option value="${w.id}">${esc(w.ko)} (ATK ${w.atk}${w.addMagic ? ' ★마법' : ''}${w.prog && w.prog !== 'None' ? ' [' + w.prog + ']' : ''})</option>`).join('');
      const allArmors = Object.values(db.armors || {});
      const mkSlotOpts = (slot, noneLbl) => `<option value="0">${noneLbl}</option>` +
        allArmors.filter((a) => a.slot === slot).sort((a, b) => (b.def + b.mdef) - (a.def + a.mdef) || a.id - b.id)
          .map((a) => `<option value="${a.id}">${esc(a.ko)}${esc(describeArmorTag(a))}</option>`).join('');
      const shOpts = mkSlotOpts('shield', '방패 없음');
      const hmOpts = mkSlotOpts('helm', '투구 없음');
      const bdOpts = mkSlotOpts('body', '갑옷 없음');
      const rlOpts = mkSlotOpts('relic', '액세서리 없음');

      partyDrawerEl.innerHTML = `
        <div class="fb-party-grid">
          ${config.partySetup.map((ps, idx) => {
            const hObj = db.heroes.find((x) => x.id === ps.heroId) || db.heroes[0];
            const faceUrl = hObj && hObj.faceImg ? TEX + encodeURI(hObj.faceImg) : '';
            return `
            <div class="fb-party-slot">
              <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
                ${faceUrl ? `<img class="fp-face" data-idx="${idx}" src="${faceUrl}" alt="${esc(hObj.ko)}" style="width:40px;height:40px;image-rendering:pixelated;border:1px solid #60a5fa;border-radius:4px;background:#0a1638;flex-shrink:0" />` : ''}
                <div style="flex:1;min-width:0">
                  <strong>슬롯 ${idx + 1}</strong>
                  <select class="fp-hero" data-idx="${idx}" style="width:100%">${heroOpts}</select>
                </div>
              </div>
              <select class="fp-wp" data-idx="${idx}" title="무기">${wpOpts}</select>
              <select class="fp-sh" data-idx="${idx}" title="방패">${shOpts}</select>
              <select class="fp-hm" data-idx="${idx}" title="투구">${hmOpts}</select>
              <select class="fp-bd" data-idx="${idx}" title="갑옷">${bdOpts}</select>
              <select class="fp-r1" data-idx="${idx}" title="액세서리 1">${rlOpts}</select>
              <select class="fp-r2" data-idx="${idx}" title="액세서리 2">${rlOpts}</select>
              <div class="fp-flags">
                <select class="fp-row" data-idx="${idx}">
                  <option value="front" ${ps.row === 'front' ? 'selected' : ''}>전열 (물리 100%)</option>
                  <option value="back" ${ps.row === 'back' ? 'selected' : ''}>후열 (물리 50%)</option>
                </select>
              </div>
            </div>`;
          }).join('')}
        </div>
        <div style="margin-top:8px;text-align:right">
          <button id="fbApplyPartyBtn" class="btn-audio-primary" type="button">적용 후 전투 시작</button>
        </div>
      `;
      config.partySetup.forEach((ps, idx) => {
        partyDrawerEl.querySelector(`.fp-hero[data-idx="${idx}"]`).value = String(ps.heroId);
        partyDrawerEl.querySelector(`.fp-wp[data-idx="${idx}"]`).value = String(ps.weaponId || 2);
        partyDrawerEl.querySelector(`.fp-sh[data-idx="${idx}"]`).value = String(ps.shieldId || 0);
        partyDrawerEl.querySelector(`.fp-hm[data-idx="${idx}"]`).value = String(ps.helmId || 0);
        partyDrawerEl.querySelector(`.fp-bd[data-idx="${idx}"]`).value = String(ps.bodyId || 0);
        partyDrawerEl.querySelector(`.fp-r1[data-idx="${idx}"]`).value = String(ps.relic1Id || 0);
        partyDrawerEl.querySelector(`.fp-r2[data-idx="${idx}"]`).value = String(ps.relic2Id || 0);
      });
      partyDrawerEl.querySelectorAll('.fp-hero').forEach((sel) => {
        sel.addEventListener('change', () => {
          const idx = Number(sel.dataset.idx);
          const h = db.heroes.find((x) => x.id === Number(sel.value));
          if (h) {
            partyDrawerEl.querySelector(`.fp-wp[data-idx="${idx}"]`).value = String(h.weaponId);
            const faceEl = partyDrawerEl.querySelector(`.fp-face[data-idx="${idx}"]`);
            if (faceEl && h.faceImg) { faceEl.src = TEX + encodeURI(h.faceImg); faceEl.alt = h.ko; }
          }
        });
      });
      document.getElementById('fbApplyPartyBtn').addEventListener('click', () => {
        config.partySetup.forEach((ps, idx) => {
          ps.heroId = Number(partyDrawerEl.querySelector(`.fp-hero[data-idx="${idx}"]`).value);
          ps.weaponId = Number(partyDrawerEl.querySelector(`.fp-wp[data-idx="${idx}"]`).value);
          ps.shieldId = Number(partyDrawerEl.querySelector(`.fp-sh[data-idx="${idx}"]`).value);
          ps.helmId = Number(partyDrawerEl.querySelector(`.fp-hm[data-idx="${idx}"]`).value);
          ps.bodyId = Number(partyDrawerEl.querySelector(`.fp-bd[data-idx="${idx}"]`).value);
          ps.relic1Id = Number(partyDrawerEl.querySelector(`.fp-r1[data-idx="${idx}"]`).value);
          ps.relic2Id = Number(partyDrawerEl.querySelector(`.fp-r2[data-idx="${idx}"]`).value);
          ps.row = partyDrawerEl.querySelector(`.fp-row[data-idx="${idx}"]`).value;
        });
        partyDrawerEl.hidden = true;
        startBattle();
      });
    }

    // Build Battle Items inventory (generous classic FF6 stock)
    function createInventory() {
      const wanted = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 22, 23, 24, 25, 26];
      const inv = [];
      for (const it of db.items) {
        if (wanted.includes(it.id) || /포션|에테르|엘릭서|피닉스|만병통치약|수리검|화둔|수둔|뇌둔/i.test(it.ko)) {
          inv.push({ item: it, qty: 10 });
        }
      }
      return inv.slice(0, 18);
    }

    // Map formation (x, y) into 640x272 battle stage neatly
    function layoutEnemies(formMonsters) {
      const n = formMonsters.length;
      if (n === 1) return [{ x: 175, y: 162 }];
      // Compute bounding box of formation coords
      const xs = formMonsters.map((m) => m.x);
      const ys = formMonsters.map((m) => m.y);
      const minX = Math.min(...xs), maxX = Math.max(...xs);
      const minY = Math.min(...ys), maxY = Math.max(...ys);
      const spanX = Math.max(1, maxX - minX);
      const spanY = Math.max(1, maxY - minY);
      return formMonsters.map((m, idx) => {
        if (spanX <= 4 && spanY <= 4) {
          // Fallback neat formation grid if coords degenerate
          const col = idx % 2;
          const row = Math.floor(idx / 2);
          return { x: 112 + col * 92, y: 108 + row * 52 };
        }
        const nx = (m.x - minX) / spanX;
        const ny = (m.y - minY) / spanY;
        return {
          x: Math.round(98 + nx * 165),
          y: Math.round(98 + ny * 102),
        };
      });
    }

    async function startBattle() {
      if (rafId) cancelAnimationFrame(rafId);
      stopAllAudio();
      resultOverlayEl.hidden = true;
      traceEl.innerHTML = '';

      const fm = db.formations.find((f) => f.id === config.formationId) || db.formations[0];
      formationLabelEl.textContent = `#${fm.id} · ${fm.label} (Lv.${fm.lv})`;

      const bgImg = V.loadImage(fm.bg);
      const eCoords = layoutEnemies(fm.monsters);

      // Preload all 13 authentic Unity Status Effect VFX prefabs!
      V.preloadStatusVfx();

      // Instantiate Party with Full 6-Slot Equipment (Weapon + Shield + Helm + Body + Relic 1 + Relic 2)!
      const party = config.partySetup.map((ps, idx) => {
        const h = db.heroes.find((x) => x.id === ps.heroId) || db.heroes[0];
        const wp = db.weapons[ps.weaponId] || db.weapons[h.weaponId] || db.weapons[2];
        const gearObjs = [ps.shieldId, ps.helmId, ps.bodyId, ps.relic1Id, ps.relic2Id]
          .map((id) => id && db.armors && db.armors[id])
          .filter(Boolean);
        const st = F.calcHeroStatsAtLevel(h, config.partyLv, db.growthCurve, wp, ps.acc || {}, gearObjs);
        const baseX = ps.row === 'back' ? 512 + idx * 10 : 468 + idx * 10;
        const baseY = 98 + idx * 40;
        // Preload battle poses (including v4/v9 choreography frames WalkL_02, RightAttack_00, HandsUpB_00, WinR_00!)
        ['Idle_00', 'IdleR_00', 'WalkL_00', 'WalkL_01', 'WalkL_02', 'WalkR_00', 'WalkB_00', 'Ready_00', 'ReadyR_00',
         'LeftAttack_00', 'LeftAttackR_00', 'RightAttack_00', 'SkillReady_00', 'SkillReady_01',
         'HandsUp_00', 'HandsUpB_00', 'FingerUp_00', 'FingerUp_01', 'Damage_00', 'Dying_00', 'Fall_00', 'Float_00', 'Win_00', 'WinR_00'].forEach((fr) => {
          heroSprite(h.spriteDir, fr);
          if (h.tranceDir) heroSprite(h.tranceDir, fr);
        });
        return {
          uid: 'p' + idx, slot: idx, heroId: h.id, isEnemy: false,
          name: h.ko, en: h.en, spriteDir: h.spriteDir, tranceDir: h.tranceDir, faceImg: h.faceImg || '',
          cmdKo: h.cmdKo, cmdKey: h.cmdKey,
          cmdSkillIds: h.cmdSkillIds || [], magicIds: h.magicIds || [],
          desperationId: h.desperationId || 0,
          row: ps.row, weapon: wp, gear: gearObjs, accFlags: st.accFlags || {},
          lv: st.lv, hp: st.maxHp, maxHp: st.maxHp, mp: st.maxMp, maxMp: st.maxMp,
          str: st.str, vit: st.vit, agi: st.agi, mag: st.mag, atk: st.atk,
          def: st.def, mdef: st.mdef, eva: st.eva, meva: st.meva,
          weak: st.weak || [], half: st.half || [], null: st.null || [], absorb: st.absorb || [],
          condImm: st.condImm || [],
          atb: F.calcInitialATB(config.encounterType, false),
          x: baseX, y: baseY, baseX, baseY,
          frame: 'Idle_00', hitFlash: 0, swingProg: -1, flipX: false,
          afterimages: [], afterimageAcc: 0,
          conds: new Set(st.wearConds || []), condTimers: new Map(), golemHp: 0,
          tranceTimer: 0, readyQueued: false,
        };
      });

      // Instantiate Enemies + load their real Monster AI scripts!
      const enemies = fm.monsters.map((em, idx) => {
        const m = db.monsters[em.id];
        const pos = eCoords[idx] || { x: 160, y: 150 };
        const initConds = new Set(m.initCond || []);
        return {
          uid: 'e' + idx, slot: idx, monsterId: m.id, isEnemy: true,
          name: m.ko, en: m.en, boss: m.boss, species: m.species,
          img: V.loadImage(m.tex), shadowTex: m.shadowTex || '', aiName: m.ai, aiVM: null,
          lv: m.lv, hp: m.hp, maxHp: m.hp, mp: m.mp, maxMp: m.mp,
          exp: m.exp, gil: m.gil,
          atk: m.atk, def: m.def, mag: m.mag, mdef: m.mdef,
          agi: m.agi, eva: m.eva, meva: m.meva, acc: m.acc || 100,
          weak: m.weak || [], half: m.half || [], null: m.null || [], absorb: m.absorb || [],
          condImm: m.condImm || [], steal: m.steal || [], drop: m.drop || [], stolen: false,
          atkVfx: m.atkVfx || '', atkSe: m.atkSe || '',
          atb: F.calcInitialATB(config.encounterType, true),
          x: pos.x, y: pos.y, baseX: pos.x, baseY: pos.y,
          hitFlash: 0, shakeX: 0, dissolve: 0, deathSePlayed: false,
          conds: initConds, condTimers: new Map(),
        };
      });

      // Async load every enemy's real extracted sc_ai_*.json script!
      await Promise.all(enemies.map(async (en) => {
        if (en.aiName) {
          const sc = await AI.loadScript(en.aiName);
          if (sc) en.aiVM = new AI.MonsterAiInstance(en, sc);
        }
      }));
      if (disposed) return;

      battle = {
        fm, bgImg, party, enemies,
        inventory: createInventory(),
        esperUsed: false,
        elapsedSec: 0,
        introSec: 0,
        statusTickAcc: 0,
        doomTickAcc: 0,
        status: 'fighting', // 'fighting' | 'victory' | 'defeat'
        readyQueue: [],      // hero slots whose ATB == 550
        activeHeroSlot: -1,
        uiMode: 'root',      // 'root' | 'magic' | 'skill' | 'esper' | 'item' | 'throw' | 'target'
        pendingAction: null, // { type, abilityId, item, weapon, targetSide, isMulti, canToggleMulti, label }
        selectedTargetIdx: 0,
        actionQueue: [],     // queued executions
        currentExec: null,   // currently animating action
        vfxList: [],
        popups: [],
        bannerText: '',
        bannerTimer: 0,
        dialogueQueue: [],
        shakeAmp: 0,
        screenFlash: 0,
        screenFlashColor: '#ffffff',
        lastHeroAction: null, // for Gogo Mimic!
      };

      // Preload resident FF6 battle chimes, play authentic encounter transition SE & formation BGM!
      if (AU) AU.preloadCommonBattleSe();
      if (db.audioSys.seEncounter) playSe(db.audioSys.seEncounter, { vol: 0.65, label: '인카운터' });
      playBgm(fm.bgm || db.audioSys.bgmNormal, true);
      if (fm.id === 515 && db.audioSys.seKefkaLaugh) {
        // Authentic Kefka Boss Intro Laugh!
        playSe(db.audioSys.seKefkaLaugh, { vol: 0.85, delay: 0.4, label: '케프카 웃음' });
      }

      const encBanner = {
        normal: '', preemptive: '선제 공격!', back: '백 어택!', side: '사이드 어택!', pincer: '협공당했다!'
      }[config.encounterType];
      if (encBanner) showBanner(encBanner, 1.8);

      // Queue real boss battle script opening dialogues from logic/scripts/battle_script/sc_b_*.json!
      const bScript = fm.scriptId && db.battleScripts && db.battleScripts[fm.scriptId];
      if (bScript && bScript.lines && bScript.lines.length) {
        battle.dialogueQueue = bScript.lines.slice(0, 3);
        pushLog(`배틀 스크립트 (${bScript.name})`, bScript.lines.slice(0, 3).join(' / '));
        if (!encBanner) {
          const firstLine = battle.dialogueQueue.shift();
          showBanner(firstLine, 2.8);
        }
      }

      pushLog('전투 시작', `${fm.label} 출현! (배경 ${fm.bg.split('/').pop()} · AI ${enemies.filter((e) => e.aiVM).length}/${enemies.length}종 로드)`);
      if (opts && opts.focusSkill) {
        pushLog('팁', `미리보던 기술 [${opts.focusSkill.name_ko}]은 마법/고유커맨드/마석 메뉴에서 바로 시전할 수 있습니다.`);
      }

      // Check initial preemptive ready heroes
      syncReadyQueue();
      renderCommandDeck();

      let lastTs = performance.now();
      function loop(now) {
        if (disposed) return;
        const dt = Math.min(0.05, (now - lastTs) / 1000);
        lastTs = now;
        updateBattle(dt);
        drawBattle(now / 1000);
        rafId = requestAnimationFrame(loop);
      }
      rafId = requestAnimationFrame(loop);
    }

    function showBanner(text, sec) {
      if (!battle) return;
      battle.bannerText = text;
      battle.bannerTimer = sec || 1.6;
    }

    function isAtbPaused() {
      if (!battle || battle.status !== 'fighting') return true;
      if (battle.currentExec) return true; // Pause ATB during action animation (authentic FF6!)
      if (config.atbMode === 'wait' && battle.activeHeroSlot >= 0 && battle.uiMode !== 'root') {
        return true; // WAIT mode pauses ATB inside Magic/Skill/Item/Target menus!
      }
      return false;
    }

    function syncReadyQueue() {
      if (!battle) return;
      // Remove KO or non-ready heroes from queue
      battle.readyQueue = battle.readyQueue.filter((slot) => {
        const h = battle.party[slot];
        return h && h.hp > 0 && h.atb >= F.ATB_TOTAL && !h.conds.has(F.COND.STOP) && !h.conds.has(F.COND.SLEEP);
      });
      // Add newly ready heroes
      battle.party.forEach((h, idx) => {
        if (h.hp > 0 && h.atb >= F.ATB_TOTAL && !h.readyQueued) {
          h.readyQueued = true;
          // Auto-handle Confuse / Berserk / Umaro / AutoBattle
          if (h.conds.has(F.COND.BERSERK) || h.cmdKey === 'umaro') {
            enqueueHeroAction(h, { type: 'fight', abilityId: 1, targetSide: 'enemy', isMulti: false, label: '공격' }, pickRandomAlive(battle.enemies));
            return;
          }
          if (h.conds.has(F.COND.CONFUSE)) {
            const target = Math.random() < 0.5 ? pickRandomAlive(battle.party) : pickRandomAlive(battle.enemies);
            enqueueHeroAction(h, { type: 'fight', abilityId: 1, targetSide: target.isEnemy ? 'enemy' : 'ally', isMulti: false, label: '혼란 공격' }, target);
            return;
          }
          if (config.autoBattle) {
            autoChooseForHero(h);
            return;
          }
          if (!battle.readyQueue.includes(idx)) {
            battle.readyQueue.push(idx);
            // Authentic FF6 ATB Full ready chime!
            playSe(db.audioSys.seAtbFull || db.audioSys.seCursor, 0.52);
          }
        }
      });

      if (battle.activeHeroSlot < 0 || !battle.readyQueue.includes(battle.activeHeroSlot)) {
        battle.activeHeroSlot = battle.readyQueue.length > 0 ? battle.readyQueue[0] : -1;
        battle.uiMode = 'root';
        battle.pendingAction = null;
        renderCommandDeck();
      } else {
        renderReadyTabs();
      }
    }

    function pickRandomAlive(list) {
      const alive = list.filter((u) => u.hp > 0);
      if (!alive.length) return list[0];
      return alive[Math.floor(Math.random() * alive.length)];
    }

    function autoChooseForHero(h) {
      // Smart auto-battle: heal if ally < 35% HP, else Attack or signature skill
      const lowAlly = battle.party.find((p) => p.hp > 0 && p.hp / p.maxHp < 0.35);
      if (lowAlly && h.magicIds.includes(31) && h.mp >= 5) {
        enqueueHeroAction(h, { type: 'ability', abilityId: 31, targetSide: 'ally', isMulti: false, label: '케알' }, lowAlly);
        return;
      }
      enqueueHeroAction(h, { type: 'fight', abilityId: 1, targetSide: 'enemy', isMulti: false, label: '공격' }, pickRandomAlive(battle.enemies));
    }

    function enqueueHeroAction(hero, action, singleTarget) {
      hero.atb = 0;
      hero.readyQueued = false;
      hero.conds.delete(F.COND.DEFEND); // Defend expires on next turn
      hero.conds.delete(F.COND.RUNIC);  // Runic expires on next turn

      // Check FF6 Desperation Attack (25.6s + <=12.5% HP + Fight!)
      let finalAction = { ...action };
      if (action.type === 'fight' && F.checkDesperationAttack(hero, battle.elapsedSec, 1)) {
        const dab = db.abilities[hero.desperationId];
        if (dab) {
          finalAction = { type: 'ability', abilityId: dab.id, targetSide: 'enemy', isMulti: false, label: `★빈사필살기 ${dab.ko}` };
          pushLog('빈사 필살기!', `${hero.name} HP≤12.5% & ${battle.elapsedSec.toFixed(1)}s 경과 → [${dab.ko}] 발동!`);
        }
      }

      const qi = battle.readyQueue.indexOf(hero.slot);
      if (qi >= 0) battle.readyQueue.splice(qi, 1);
      if (battle.activeHeroSlot === hero.slot) {
        battle.activeHeroSlot = battle.readyQueue.length ? battle.readyQueue[0] : -1;
        battle.uiMode = 'root';
        battle.pendingAction = null;
      }

      const actEntry = { actor: hero, action: finalAction, target: singleTarget };
      battle.lastHeroAction = actEntry;
      battle.actionQueue.push(actEntry);

      // Authentic FF6 Relic multi-action procs: Genji Glove (2-hit), Master's Scroll (4-hit Offering), Soul of Thamasa (Dualcast)!
      const af = hero.accFlags || {};
      if (finalAction.type === 'fight' && !finalAction.isBonusHit) {
        const extraHits = af.offering ? 3 : (af.genji ? 1 : 0);
        if (extraHits > 0) {
          pushLog(af.offering ? '전수의 증표!' : '겐지 이도류!', `${hero.name} 연속 ${extraHits + 1}연타 발동!`);
          for (let k = 0; k < extraHits; k++) {
            battle.actionQueue.push({
              actor: hero,
              action: { ...finalAction, isBonusHit: true, label: af.offering ? `★전수 ${k + 2}타` : '★이도류 2타' },
              target: af.offering ? pickRandomAlive(battle.enemies) : singleTarget,
            });
          }
        }
      } else if (finalAction.type === 'ability' && !finalAction.isBonusCast && af.dualcast) {
        const dab = db.abilities[finalAction.abilityId];
        if (dab && (dab.type === 1 || dab.type === 2 || dab.type === 3)) {
          pushLog('연속마법!', `${hero.name} 소울 오브 사마사 발동 → [${dab.ko}] 2연속 영창!`);
          battle.actionQueue.push({
            actor: hero,
            action: { ...finalAction, isBonusCast: true, label: `★연속마법 ${dab.ko}` },
            target: singleTarget,
          });
        }
      }
      renderCommandDeck();
    }

    function updateBattle(dt) {
      if (!battle) return;

      // Update VFX & Popups always so animations finish smoothly
      for (let i = battle.vfxList.length - 1; i >= 0; i--) {
        battle.vfxList[i].update(dt);
        if (battle.vfxList[i].isDone()) battle.vfxList.splice(i, 1);
      }
      for (let i = battle.popups.length - 1; i >= 0; i--) {
        const pp = battle.popups[i];
        pp.age += dt;
        if (pp.age >= (pp.delay || 0) && pp.bounces < 2) {
          pp.y += pp.vy * dt;
          pp.vy += 420 * dt;
          if (pp.y >= pp.baseY) {
            pp.y = pp.baseY;
            pp.vy = -Math.abs(pp.vy) * 0.42;
            pp.bounces++;
          }
        }
        if (pp.age > 1.45) battle.popups.splice(i, 1);
      }
      if (battle.bannerTimer > 0) battle.bannerTimer = Math.max(0, battle.bannerTimer - dt);
      else if (battle.dialogueQueue && battle.dialogueQueue.length > 0) {
        showBanner(battle.dialogueQueue.shift(), 2.6);
      }
      if (battle.shakeAmp > 0.2) battle.shakeAmp *= 0.87; else battle.shakeAmp = 0;
      if (battle.screenFlash > 0.02) battle.screenFlash *= 0.84; else battle.screenFlash = 0;

      // Dissolve dead monsters (+ Final Boss Kefka authentic ef_ff6_lastbossend Finale!)
      battle.enemies.forEach((en) => {
        if (en.hp <= 0) {
          if (!en.deathSePlayed) {
            en.deathSePlayed = true;
            const isKefkaBoss = en.monsterId === 299 || battle.fm.id === 515;
            if (isKefkaBoss && !battle.kefkaFinaleStarted) {
              battle.kefkaFinaleStarted = true;
              battle.kefkaFinaleTimer = 4.2;
              showBanner('케프카가 붕괴하며 소멸한다...!', 4.0);
              if (db.audioSys.seKefkaLaugh) playSe(db.audioSys.seKefkaLaugh, 0.9);
              playSe(db.audioSys.seBossDead, 0.85);
              V.loadVfxPrefab('ef_ff6_lastbossend').then((kpf) => {
                if (!disposed && battle && kpf) {
                  battle.vfxList.push(new V.VfxInstance(kpf, [{ x: en.x, y: en.y, w: 120, h: 140 }], { silent: true }));
                }
              });
            } else {
              playSe(en.boss ? db.audioSys.seBossDead : db.audioSys.seDead, 0.8);
            }
          }
          const dissolveSpd = (en.monsterId === 299 || battle.fm.id === 515) ? 0.24 : (en.boss ? 0.65 : 1.35);
          en.dissolve = Math.min(1, en.dissolve + dt * dissolveSpd);
        }
        if (en.hitFlash > 0) en.hitFlash = Math.max(0, en.hitFlash - dt);
      });
      if (battle.kefkaFinaleTimer > 0) {
        battle.kefkaFinaleTimer = Math.max(0, battle.kefkaFinaleTimer - dt);
      }
      battle.party.forEach((h) => {
        if (h.hitFlash > 0) h.hitFlash = Math.max(0, h.hitFlash - dt);
        if (h.afterimages && h.afterimages.length) {
          for (let i = h.afterimages.length - 1; i >= 0; i--) {
            h.afterimages[i].age += dt;
            if (h.afterimages[i].age >= h.afterimages[i].life) h.afterimages.splice(i, 1);
          }
        }
      });

      // Keep Victory celebration pose animating smoothly!
      if (battle.status === 'victory') {
        battle.victoryTimer = (battle.victoryTimer || 0) + dt;
        const winBounce = Math.floor(battle.victoryTimer * 3.4) % 2 === 0;
        battle.party.forEach((h, i) => {
          if (h.hp > 0) {
            h.frame = winBounce ? 'Win_00' : 'Idle_00';
            h.y = h.baseY - (winBounce ? Math.abs(Math.sin(battle.victoryTimer * 9 + i)) * 5 : 0);
          }
        });
        return;
      }
      if (battle.status !== 'fighting') return;

      // Execute current action animation if active
      if (battle.currentExec) {
        updateCurrentExecution(dt);
        return;
      }

      // Pop next queued action if any
      if (battle.actionQueue.length > 0) {
        const next = battle.actionQueue.shift();
        if (next.actor.hp > 0 || next.isFinal) {
          beginExecution(next);
          return;
        }
      }

      // Check Victory / Defeat when idle (wait for Kefka LastBossEnd finale!)
      const aliveEnemies = battle.enemies.filter((e) => e.hp > 0);
      const aliveHeroes = battle.party.filter((h) => h.hp > 0);
      if (aliveEnemies.length === 0) {
        if (battle.kefkaFinaleTimer > 0) return;
        battle.status = 'victory';
        battle.victoryTimer = 0;
        battle.party.forEach((h) => { if (h.hp > 0) h.frame = 'Win_00'; });
        playBgm(db.audioSys.bgmVictory, false);
        const totalExp = battle.enemies.reduce((s, e) => s + e.exp, 0);
        const totalGil = battle.enemies.reduce((s, e) => s + e.gil, 0);
        const totalAp = battle.fm.ap || 1;
        const perHeroExp = aliveHeroes.length > 0 ? Math.floor(totalExp / aliveHeroes.length) : 0;
        const levelUps = [];
        aliveHeroes.forEach((h) => {
          const heroExp = (h.accFlags && h.accFlags.growthEgg) ? perHeroExp * 2 : perHeroExp;
          const et = db.expTable;
          const expNeeded = (et && et[h.lv + 1] > et[h.lv]) ? (et[h.lv + 1] - et[h.lv]) : Math.max(45, Math.round(h.lv * h.lv * 16));
          if (heroExp >= expNeeded && h.lv < 99) {
            const oldLv = h.lv;
            h.lv = Math.min(99, h.lv + 1);
            const gc = (db.growthCurve && db.growthCurve[h.lv - 1]) || [24, 6];
            const dhp = gc[0] || 24;
            const dmp = gc[1] || 6;
            h.maxHp = Math.min(9999, h.maxHp + dhp);
            h.maxMp = Math.min(999, h.maxMp + dmp);
            h.hp = Math.min(h.maxHp, h.hp + dhp);
            h.mp = Math.min(h.maxMp, h.mp + dmp);
            spawnPopup(h, 'LEVEL UP!', true, true, `Lv.${oldLv}→${h.lv}`);
            levelUps.push(`${h.name} Lv.${oldLv}→${h.lv} (HP+${dhp}, MP+${dmp})`);
          }
        });
        const drops = [];
        battle.enemies.forEach((e) => {
          if (e.drop && e.drop.length && Math.random() < 0.35) {
            drops.push(Math.random() < 0.12 && e.drop[1] ? e.drop[1] : e.drop[0]);
          }
        });
        const portraitStrip = aliveHeroes.filter((h) => h.faceImg).map((h) =>
          `<img src="${TEX + encodeURI(h.faceImg)}" alt="${esc(h.name)}" title="${esc(h.name)} Lv.${h.lv}" style="width:36px;height:36px;image-rendering:pixelated;border:1px solid #fde047;border-radius:4px;background:#0a1638" />`
        ).join('');
        pushLog('승리!', `전투 승리! EXP +${totalExp} (인당 +${perHeroExp}), 길 +${totalGil}, 마법습득치 +${totalAp}${drops.length ? ', 획득: ' + drops.join(', ') : ''}${levelUps.length ? ' · 🎉 ' + levelUps.join(' / ') : ''}`);
        resultOverlayEl.innerHTML = `
          <div class="fb-result-card">
            <h3>🏆 VICTORY!</h3>
            ${portraitStrip ? `<div style="display:flex;justify-content:center;gap:6px;margin-bottom:6px">${portraitStrip}</div>` : ''}
            <p>EXP <strong>+${totalExp.toLocaleString()}</strong> <small>(인당 +${perHeroExp.toLocaleString()})</small> · GIL <strong>+${totalGil.toLocaleString()}</strong> · AP <strong>+${totalAp}</strong></p>
            ${levelUps.length ? `<p style="color:#fde047;font-weight:700">🎉 LEVEL UP! ${esc(levelUps.join(' · '))}</p>` : ''}
            ${drops.length ? `<p style="color:#86efac">🎁 전리품: ${esc(drops.join(', '))}</p>` : ''}
            <button id="fbWinReplay" class="btn-audio-primary" type="button">↻ 다시 싸우기</button>
          </div>
        `;
        resultOverlayEl.hidden = false;
        document.getElementById('fbWinReplay').addEventListener('click', startBattle);
        renderCommandDeck();
        return;
      }
      if (aliveHeroes.length === 0) {
        battle.status = 'defeat';
        pushLog('전멸', '파티가 전멸했습니다...');
        resultOverlayEl.innerHTML = `
          <div class="fb-result-card fb-defeat">
            <h3>💀 GAME OVER</h3>
            <p>파티가 전멸했습니다. 레벨이나 장비를 조정해 재도전해 보세요.</p>
            <button id="fbLoseReplay" class="btn-audio-primary" type="button">↻ 재도전</button>
          </div>
        `;
        resultOverlayEl.hidden = false;
        document.getElementById('fbLoseReplay').addEventListener('click', startBattle);
        renderCommandDeck();
        return;
      }

      // Advance battle encounter intro curtain regardless of ATB pause
      if (battle.introSec < 0.6) battle.introSec += dt;

      // Advance ATB & Status Ticks if not paused
      if (!isAtbPaused()) {
        battle.elapsedSec += dt;
        battle.statusTickAcc += dt;
        battle.doomTickAcc = (battle.doomTickAcc || 0) + dt;

        // Authentic FF6 Doom (죽음의 선고) 1-second overhead countdown (10 -> 0 -> ef_ff6_death)!
        if (battle.doomTickAcc >= 1.0) {
          battle.doomTickAcc -= 1.0;
          [...battle.party, ...battle.enemies].forEach((u) => {
            if (u.hp <= 0 || !u.conds.has(F.COND.DOOM)) return;
            if (u.doomCount == null) u.doomCount = 10;
            u.doomCount = Math.max(0, u.doomCount - 1);
            if (u.doomCount <= 0) {
              u.conds.delete(F.COND.DOOM);
              u.doomCount = null;
              u.hp = 0;
              u.conds.add(F.COND.KO);
              spawnPopup(u, 'DOOM!', false, true, '선고 발동');
              pushLog('죽음의 선고', `${u.name} 카운트 0 도달 → 전투불능!`);
              V.loadVfxPrefab('ef_ff6_death').then((dpf) => {
                if (!disposed && battle && dpf) {
                  battle.vfxList.push(new V.VfxInstance(dpf, [{ x: u.x, y: u.y, w: 56, h: 56 }], { silent: false }));
                }
              });
            }
          });
        }

        // Periodic status effects every 2.2s (Poison, Regen, Sap, Trance decay, Stop/Sleep expire)
        if (battle.statusTickAcc >= 2.2) {
          battle.statusTickAcc = 0;
          [...battle.party, ...battle.enemies].forEach((u) => {
            if (u.hp <= 0) return;
            if (u.conds.has(F.COND.POISON)) {
              const pd = Math.max(1, Math.floor(u.maxHp / 16));
              u.hp = Math.max(1, u.hp - pd);
              spawnPopup(u, String(pd), false, false, '독');
            }
            if (u.conds.has(F.COND.REGEN)) {
              const rh = Math.max(1, Math.floor(u.maxHp / 12));
              u.hp = Math.min(u.maxHp, u.hp + rh);
              spawnPopup(u, `+${rh}`, true, false, '리제네');
            }
            if (u.conds.has(F.COND.SLEEP) && Math.random() < 0.22) {
              u.conds.delete(F.COND.SLEEP);
              pushLog('상태해제', `${u.name} 수면에서 깨어남`);
            }
            if (u.conds.has(F.COND.STOP) && Math.random() < 0.25) {
              u.conds.delete(F.COND.STOP);
            }
            if (u.conds.has(F.COND.TRANCE)) {
              u.tranceTimer = (u.tranceTimer || 0) + 2.2;
              if (u.tranceTimer >= 26) {
                u.conds.delete(F.COND.TRANCE);
                pushLog('트랜스 종료', `${u.name}의 트랜스가 해제되었습니다.`);
                V.loadVfxPrefab('ef_ff6_transformrevert').then((rpf) => {
                  if (!disposed && battle && rpf) {
                    battle.vfxList.push(new V.VfxInstance(rpf, [{ x: u.x, y: u.y, w: 53, h: 53 }], { casterAnchor: { x: u.x, y: u.y, w: 53, h: 53 }, silent: true }));
                  }
                });
              }
            }
          });
        }

        // Advance Hero ATB (BattleProgressATBFF6.ATBCalc)
        battle.party.forEach((h) => {
          if (h.hp <= 0) return;
          if (h.atb < F.ATB_TOTAL) {
            h.atb = Math.min(F.ATB_TOTAL, h.atb + F.calcATBIncrement(h, dt, config.battleSpeed, false));
          }
          // Authentic FF6 Dying kneel pose at <=25% HP!
          if (h.hp / h.maxHp <= 0.25) h.frame = 'Dying_00';
          else if (h.conds.has(F.COND.FLOAT)) h.frame = 'Float_00';
          else h.frame = 'Idle_00';
        });
        syncReadyQueue();

        // Advance Enemy ATB & invoke real Monster AI VM!
        battle.enemies.forEach((en) => {
          if (en.hp <= 0) return;
          if (en.aiVM) en.aiVM.elapsedSec += dt;
          en.atb = Math.min(F.ATB_TOTAL, en.atb + F.calcATBIncrement(en, dt, config.battleSpeed, true));
          if (en.atb >= F.ATB_TOTAL) {
            en.atb = 0;
            let aiRes = { abilityId: 1, msgKey: '', trace: ['기본 AI (공격)'] };
            if (en.aiVM) {
              aiRes = en.aiVM.selectNormalAction({ party: battle.party, enemies: battle.enemies });
            }
            const ab = db.abilities[aiRes.abilityId] || db.abilities[1];
            const isAll = ab && (ab.range === 2 || ab.range === 4 || ab.range === 5 || ab.range === 12);
            const isSelfOrAlly = ab && (ab.sys === 2 || ab.range === 6 || ab.range === 1 || ab.range === 2) && ab.id !== 1;
            const target = isSelfOrAlly ? en : pickRandomAlive(battle.party);
            battle.actionQueue.push({
              actor: en,
              action: {
                type: ab.id === 1 ? 'fight' : 'ability',
                abilityId: ab.id,
                targetSide: isSelfOrAlly ? 'enemy' : 'ally',
                isMulti: isAll,
                label: ab.id === 1 ? '공격' : ab.ko,
              },
              target,
              aiTrace: aiRes.trace,
              msgKey: aiRes.msgKey,
            });
          }
        });
      }
    }

    function spawnPopup(u, text, heal, crit, sub, resType) {
      battle.popups.push({
        x: u.x, y: u.y - 22, vy: -102, baseY: u.y - 6, bounces: 0,
        text, heal: !!heal, crit: !!crit, sub: sub || '', resType: resType || '',
        age: 0, delay: 0,
      });
    }

    async function beginExecution(entry) {
      const { actor, action, target, aiTrace, msgKey, isCounter, isFinal } = entry;
      const ab = action.abilityId ? (db.abilities[action.abilityId] || db.abilities[1]) : null;

      // Determine targets list
      let targets = [];
      if (action.type === 'defend' || action.type === 'row' || action.type === 'trance' || action.type === 'runic') {
        targets = [actor];
      } else if (action.isMulti) {
        const pool = (action.targetSide === 'enemy') ? battle.enemies : battle.party;
        targets = pool.filter((u) => u.hp > 0);
        if (!targets.length) targets = [pool[0]];
      } else {
        let tg = target;
        const allowDead = ab && (ab.id === 34 || ab.id === 35 || /레이즈|어레이즈|Raise|Arise/i.test(ab.ko + ab.en)) ||
          (action.item && /피닉스|Phoenix/i.test(action.item.ko + action.item.en));
        if (!tg || (!allowDead && tg.hp <= 0)) {
          const pool = (action.targetSide === 'enemy') ? battle.enemies : battle.party;
          tg = pickRandomAlive(pool);
        }
        targets = tg ? [tg] : [];
      }

      // Check Celes Runic absorption before magic resolves!
      let runicAbsorber = null;
      if (ab && !ab.noReflect && (ab.type === 1 || ab.type === 2 || ab.type === 13) && action.type === 'ability') {
        runicAbsorber = battle.party.find((p) => p.hp > 0 && p.conds.has(F.COND.RUNIC) && p !== actor);
      }

      // Reflect bounce check
      if (!runicAbsorber && ab && !ab.noReflect && action.type === 'ability' && targets.length === 1 && targets[0].conds.has(F.COND.REFLECT)) {
        const reflectedPool = targets[0].isEnemy ? battle.party : battle.enemies;
        const bounced = pickRandomAlive(reflectedPool);
        if (bounced) {
          pushLog('리플렉 반사!', `${targets[0].name}의 리플렉 → ${bounced.name}에게 반사!`);
          targets = [bounced];
        }
      }

      // Determine VFX prefab name & SE
      let vfxName = '';
      let se1 = '';
      let se2 = '';
      if (action.type === 'fight') {
        vfxName = actor.isEnemy ? (actor.atkVfx || 'ef_ff6_hitwhite') : (actor.weapon && actor.weapon.vfx ? actor.weapon.vfx : 'ef_ff6_hitwhite');
        const wp = !actor.isEnemy ? actor.weapon : null;
        if (wp && wp.throwSe) {
          se1 = wp.throwSe;
          se2 = wp.se1 || '';
        } else {
          se1 = actor.isEnemy ? actor.atkSe : (wp ? wp.se1 : '');
        }
      } else if (action.type === 'throw' && action.weapon) {
        vfxName = action.weapon.vfx || 'ef_ff6_hitwhite';
        se1 = action.weapon.throwSe || action.weapon.se1 || '';
        se2 = action.weapon.throwSe ? (action.weapon.se1 || '') : '';
      } else if (action.type === 'trance') {
        vfxName = 'ef_ff6_transform';
        se1 = 'Audio/ff6_battle_effect/SWAV_ff6_se944_transform.wav';
      } else if (action.type === 'runic') {
        vfxName = 'ef_ff6_runic';
        se1 = 'Audio/ff6_battle_effect/SWAV_ff6_se838_runic.wav';
      } else if (action.type === 'sketch') {
        vfxName = 'ef_ff6_sketch';
        se1 = 'Audio/ff6_battle_effect/SWAV_ff6_se967_sketch.wav';
      } else if (action.type === 'item' && action.item) {
        vfxName = action.item.vfx || 'ef_ff6_cure';
        se1 = action.item.se1 || '';
        se2 = action.item.se2 || '';
      } else if (ab) {
        vfxName = ab.vfx || '';
        se1 = ab.se1 || '';
        se2 = ab.se2 || '';
      }

      // Display Monster AI battle dialogue message if present
      if (msgKey && db.battleMsgs[msgKey]) {
        showBanner(db.battleMsgs[msgKey], 2.0);
        pushLog('대사', `${actor.name}: "${db.battleMsgs[msgKey]}"`);
      } else if (action.label && action.type !== 'fight') {
        showBanner(`${isCounter ? '[반격] ' : (isFinal ? '[파이널] ' : '')}${action.label}`, 1.65);
      }

      if (aiTrace && aiTrace.length) {
        pushLog(`AI VM (${actor.aiName || actor.name})`, `${actor.name} → ${action.label}`, aiTrace.join(' → '));
      }

      const castAuraName = (!actor.isEnemy && ab) ? V.getCastAuraVfxName(ab.type, action.type) : '';
      const slashColors = { 1: 'red', 2: 'blue', 3: 'yellow', 4: 'orange', 5: 'lblue', 6: 'green', 7: 'lblue', 8: 'green' };
      const trailSlashName = (action.type === 'fight' && !actor.isEnemy)
        ? `ef_ff6_trailslash01${slashColors[(actor.weapon && actor.weapon.attr) || 0] || 'gray'}`
        : '';
      const isUniqueStart = !actor.isEnemy && (action.type === 'steal' || action.type === 'throw' || (action.type === 'ability' && ab && ab.type !== 1 && ab.type !== 2 && ab.type !== 3));
      const startVfxName = isUniqueStart ? V.getHeroStartVfxName(actor.heroId, actor.cmdKey) : '';
      const exec = {
        actor, action, ab, targets, runicAbsorber,
        vfxName, castAuraName, trailSlashName, startVfxName, se1, se2,
        vfxPrefab: null, castAuraPrefab: null, trailSlashPrefab: null, startVfxPrefab: null,
        t: 0, phase: 'step_in',
        castAuraFired: false, vfxFired: false, impactDone: false,
        vfxDur: 0.95, impactAt: 0.85, endAt: 1.55,
      };
      battle.currentExec = exec;

      // Load Unity VFX prefab + authentic school Cast Aura + elemental TrailSlash + hero StartAction prefabs asynchronously!
      const [pf, caf, tsf, svf] = await Promise.all([
        vfxName ? V.loadVfxPrefab(vfxName) : Promise.resolve(null),
        castAuraName ? V.loadVfxPrefab(castAuraName) : Promise.resolve(null),
        trailSlashName ? V.loadVfxPrefab(trailSlashName) : Promise.resolve(null),
        startVfxName ? V.loadVfxPrefab(startVfxName) : Promise.resolve(null),
      ]);
      if (battle && battle.currentExec === exec) {
        exec.vfxPrefab = pf;
        exec.castAuraPrefab = caf;
        exec.trailSlashPrefab = tsf;
        exec.startVfxPrefab = svf;
        if (pf) {
          exec.vfxDur = Math.min(6.0, Math.max(0.85, pf.duration || 1.0));
          exec.impactAt = 0.45 + (pf.dmgCalcAt != null ? pf.dmgCalcAt : Math.min(2.6, exec.vfxDur * 0.52));
          exec.endAt = 0.45 + exec.vfxDur + 0.35;
        }
      }
    }

    function updateCurrentExecution(dt) {
      const ex = battle.currentExec;
      if (!ex) return;
      ex.t += dt;
      const { actor, action, ab, targets } = ex;

      // Phase 1: Step forward + Real Unity Cast Aura (0 .. 0.35s)
      if (ex.t < 0.35) {
        const p = ex.t / 0.35;
        if (!actor.isEnemy) {
          actor.x = actor.baseX - p * 40;
          actor.y = actor.baseY;
          actor.frame = p < 0.7 ? (Math.floor(ex.t * 14) % 2 === 0 ? 'WalkL_00' : 'WalkL_01') : 'SkillReady_00';
          if (ex.t >= 0.12 && !ex.castAuraFired && ex.castAuraPrefab) {
            ex.castAuraFired = true;
            const cSz = { w: Math.round(32 * V.BATTLE_SCALE), h: Math.round(32 * V.BATTLE_SCALE) };
            battle.vfxList.push(new V.VfxInstance(ex.castAuraPrefab, [], {
              casterAnchor: { x: actor.baseX - 40, y: actor.baseY, w: cSz.w, h: cSz.h },
              silent: true,
            }));
          }
        } else {
          actor.shakeX = Math.sin(ex.t * 40) * 4;
        }
        return;
      }

      // Phase 2: Cast / Attack VFX Start
      if (!ex.vfxFired) {
        ex.vfxFired = true;
        actor.shakeX = 0;

        // Deduct MP (honoring Celestriad = 1 MP and Gold Hairpin = 50% MP!)
        if (action.type === 'ability' && ab && ab.mp > 0) {
          const mpCost = F.calcEffectiveMpCost(ab.mp, actor);
          actor.mp = Math.max(0, actor.mp - mpCost);
        }
        if (action.type === 'esper') {
          battle.esperUsed = true;
          if (ab && ab.mp > 0) {
            const mpCost = F.calcEffectiveMpCost(ab.mp, actor);
            actor.mp = Math.max(0, actor.mp - mpCost);
          }
        }

        // Cast pose + authentic school cast chime + synchronized VFX SE cues
        if (!actor.isEnemy) {
          actor.x = actor.baseX - 40;
          actor.frame = (action.type === 'fight' || action.type === 'throw') ? 'LeftAttack_00' : 'HandsUp_00';
        }
        if (action.type === 'esper' && db.audioSys.seCastEsper) {
          playSe(db.audioSys.seCastEsper, { vol: 0.72, label: '소환 시전음' });
        } else if (action.isDesperation && db.audioSys.seProphecy) {
          playSe(db.audioSys.seProphecy, { vol: 0.85, label: '빈사필살기' });
        } else if (action.type === 'ability' && ab) {
          const castW = ab.type === 1 ? db.audioSys.seCastWhite
            : ab.type === 2 ? db.audioSys.seCastBlack
            : ab.type === 3 ? db.audioSys.seCastEffect
            : (ab.id >= 140 && ab.id <= 165) ? db.audioSys.seCastBlue : '';
          if (castW) playSe(castW, { vol: 0.6, label: '마법 시전음' });
        }

        const anchors = (ex.runicAbsorber ? [ex.runicAbsorber] : targets).map((tg) => ({
          x: tg.x,
          y: tg.y,
          w: tg._box ? tg._box.w : (tg.isEnemy ? V.getUnitSpriteSize(tg.img).w : Math.round(32 * V.BATTLE_SCALE)),
          h: tg._box ? tg._box.h : (tg.isEnemy ? V.getUnitSpriteSize(tg.img).h : Math.round(32 * V.BATTLE_SCALE)),
        }));
        const casterAnchor = {
          x: actor.x,
          y: actor.y,
          w: actor._box ? actor._box.w : Math.round(32 * V.BATTLE_SCALE),
          h: actor._box ? actor._box.h : Math.round(32 * V.BATTLE_SCALE),
        };
        const vInst = new V.VfxInstance(ex.vfxPrefab, anchors, {
          casterAnchor,
          fallbackColor: '#7dd3fc',
          audio: { se1: ex.se1 || '', se2: ex.se2 || '', critSe: ex.critSe || '' },
          onAudioCue: (wav, kind) => {
            if (kind === 'se2') ex.se2FiredByVfx = true;
            playSe(wav, { vol: kind === 'se2' ? 0.95 : 0.9, label: kind });
          },
        });
        battle.vfxList.push(vInst);
        if (ex.trailSlashPrefab) {
          battle.vfxList.push(new V.VfxInstance(ex.trailSlashPrefab, anchors, { casterAnchor, silent: true }));
        }
        const pfHasMove = !!(ex.vfxPrefab && ex.vfxPrefab.reactions && ex.vfxPrefab.reactions.some((r) => r.type === 24 || r.type === 33 || r.type === 34));
        if (ex.startVfxPrefab && !pfHasMove) {
          battle.vfxList.push(new V.VfxInstance(ex.startVfxPrefab, anchors, { casterAnchor, silent: !ex.startVfxPrefab.audio }));
        }
        if (ex.se1 && !(ex.vfxPrefab && ex.vfxPrefab.audio && ex.vfxPrefab.audio.se1)) {
          playSe(ex.se1, { vol: 0.9, label: 'se1' });
        }
      }

      // Apply authentic v4/v8 character motion choreography + mid-flame Trance Morph + persistent Mog Dance terrain swap!
      const liveRx = V.mergeReactionStates(battle.vfxList);
      if (action.type === 'trance' && liveRx.morphSwap && !actor.conds.has(F.COND.TRANCE)) {
        actor.conds.add(F.COND.TRANCE);
        actor.tranceTimer = 0;
      }
      if (liveRx.bgOverrideTex) {
        const normBg = liveRx.bgOverrideTex.replace(/bg_ff6_(\d+)/gi, (_, n) => `BG_FF6_${n}`);
        if (battle.activeBgPath !== normBg) {
          battle.activeBgPath = normBg;
          battle.bgImg = V.loadImage(normBg);
        }
      }
      if (!actor.isEnemy) {
        if (liveRx.casterMove) {
          actor.x = liveRx.casterMove.x;
          actor.y = liveRx.casterMove.y;
        }
        if (liveRx.casterMotion) {
          const dir = (actor.conds.has(F.COND.TRANCE) && actor.tranceDir) ? actor.tranceDir : actor.spriteDir;
          const cand = heroSprite(dir, liveRx.casterMotion);
          if (cand && (!cand.complete || cand.naturalWidth > 0)) {
            actor.frame = liveRx.casterMotion;
          }
        }
        actor.flipX = !!liveRx.casterFlipX;
        if (liveRx.casterAfterimage) {
          actor.afterimageAcc = (actor.afterimageAcc || 0) + dt;
          if (actor.afterimageAcc >= 0.025) {
            actor.afterimageAcc = 0;
            const dir = (actor.conds.has(F.COND.TRANCE) && actor.tranceDir) ? actor.tranceDir : actor.spriteDir;
            actor.afterimages.push({
              x: actor.x, y: actor.y,
              img: heroSprite(dir, actor.frame),
              age: 0,
              life: Math.max(0.32, liveRx.casterAfterimage.life * 2.8),
              alpha: liveRx.casterAfterimage.alpha || 0.62,
            });
            while (actor.afterimages.length > Math.max(8, liveRx.casterAfterimage.size || 10)) actor.afterimages.shift();
          }
        }
      }

      // Weapon swing animation during physical attack
      if (!actor.isEnemy && action.type === 'fight' && ex.t >= 0.35 && ex.t < 0.68) {
        actor.swingProg = (ex.t - 0.35) / 0.33;
      } else {
        actor.swingProg = -1;
      }

      // Phase 3: Impact resolution!
      if (ex.t >= ex.impactAt && !ex.impactDone) {
        ex.impactDone = true;
        if (ex.se2 && !ex.se2FiredByVfx) playSe(ex.se2, { vol: 0.95, label: 'se2' });
        resolveExecutionImpact(ex);
      }

      // Phase 4: Step back & finish
      if (ex.t >= ex.endAt) {
        actor.x = actor.baseX;
        actor.y = actor.baseY;
        actor.flipX = false;
        actor.swingProg = -1;
        if (!actor.isEnemy) {
          actor.frame = actor.hp <= 0 ? 'Fall_00' : (actor.hp / actor.maxHp <= 0.25 ? 'Dying_00' : 'Idle_00');
        }
        battle.currentExec = null;
        renderCommandDeck();
      }
    }

    function resolveExecutionImpact(ex) {
      const { actor, action, ab, targets, runicAbsorber } = ex;

      // Special stance commands
      if (action.type === 'defend') {
        actor.conds.add(F.COND.DEFEND);
        if (db.audioSys.seGuard) playSe(db.audioSys.seGuard, 0.7);
        spawnPopup(actor, '방어', false, false, '물리 50%↓');
        pushLog('방어', `${actor.name} 방어 태세 (물리 데미지 50% 감쇄)`);
        return;
      }
      if (action.type === 'row') {
        actor.row = actor.row === 'front' ? 'back' : 'front';
        actor.baseX = (actor.row === 'back' ? 512 : 468) + actor.slot * 10;
        actor.x = actor.baseX;
        spawnPopup(actor, actor.row === 'back' ? '후열' : '전열', false, false);
        pushLog('대열', `${actor.name} → ${actor.row === 'back' ? '후열(물리 피격/공격 50%)' : '전열(100%)'}`);
        return;
      }
      if (action.type === 'trance') {
        actor.conds.add(F.COND.TRANCE);
        actor.tranceTimer = 0;
        if (db.audioSys.seTrance) playSe(db.audioSys.seTrance, 0.85);
        battle.screenFlash = 0.65; battle.screenFlashColor = '#f472b6';
        spawnPopup(actor, 'TRANCE!', true, true, '물리·마법 2배');
        pushLog('트랜스', `${actor.name} 환수화(트랜스) 발동! 공격/마법 2배, 피격 마법 50% 감쇄`);
        return;
      }
      if (action.type === 'runic') {
        actor.conds.add(F.COND.RUNIC);
        if (db.audioSys.seGuard) playSe(db.audioSys.seGuard, 0.7);
        spawnPopup(actor, '마봉검', true, false, '마법 흡수 대기');
        pushLog('마봉검', `${actor.name} 마봉검 태세 (다음 마법을 MP로 흡수)`);
        return;
      }
      if (runicAbsorber) {
        runicAbsorber.conds.delete(F.COND.RUNIC);
        playSe('Audio/ff6_battle_effect/SWAV_ff6_se838_runic.wav', { vol: 0.9, label: '마봉검 흡수' });
        V.loadVfxPrefab('ef_ff6_runic').then((rpf) => {
          if (!disposed && battle && rpf) {
            battle.vfxList.push(new V.VfxInstance(rpf, [{ x: runicAbsorber.x, y: runicAbsorber.y, w: 53, h: 53 }], {
              casterAnchor: { x: runicAbsorber.x, y: runicAbsorber.y, w: 53, h: 53 }, silent: true,
            }));
          }
        });
        const mpGain = Math.max(5, ab ? ab.mp : 10);
        runicAbsorber.mp = Math.min(runicAbsorber.maxMp, runicAbsorber.mp + mpGain);
        spawnPopup(runicAbsorber, `+${mpGain}`, true, false, '마봉검 MP흡수');
        pushLog('마봉검 흡수!', `${runicAbsorber.name}이(가) [${ab.ko}]을(를) 마봉검으로 무효화! MP +${mpGain}`);
        return;
      }

      // Relm's Authentic Sketch (ef_ff6_sketch -> extracts & fires target enemy's real AI signature ability!)
      if (action.type === 'sketch' && targets[0]) {
        const tg = targets[0];
        let skId = 49; // fallback Firaga
        if (tg.aiVM && tg.aiVM.script && Array.isArray(tg.aiVM.script.ops)) {
          const foundIds = [];
          for (const op of tg.aiVM.script.ops) {
            if ((op.op === 'Act' || op.op === 'LoopAct' || op.op === 'CounterAct') && Array.isArray(op.args)) {
              for (const arg of op.args) {
                const n = Number(arg);
                if (n > 1 && db.abilities[n] && db.abilities[n].vfx) foundIds.push(n);
              }
            }
          }
          if (foundIds.length) skId = foundIds[Math.floor(Math.random() * foundIds.length)];
        }
        const skAb = db.abilities[skId] || db.abilities[49];
        const skMulti = skAb && (skAb.range === 2 || skAb.range === 4 || skAb.range === 5 || skAb.range === 12);
        pushLog('렐름 스케치!', `${actor.name}이(가) [${tg.name}]을(를) 그려 [${skAb.ko}] 재현 발동!`);
        battle.actionQueue.unshift({
          actor,
          action: { type: 'ability', abilityId: skAb.id, targetSide: 'enemy', isMulti: skMulti, label: `🎨 스케치 ${skAb.ko}` },
          target: skMulti ? null : tg,
        });
        return;
      }

      // Steal command (Locke)
      if (action.type === 'steal' && targets[0]) {
        const tg = targets[0];
        const res = F.calcSteal(actor, tg, !!(actor.accFlags && actor.accFlags.thiefBracer));
        if (res.success) {
          tg.stolen = true;
          spawnPopup(tg, res.item, true, res.rare, res.rare ? '레어 훔치기!' : '훔치기 성공!');
        } else {
          spawnPopup(tg, 'MISS', false, false, res.reason);
        }
        pushLog('훔치기', `${actor.name} → ${tg.name}: ${res.success ? res.item + ' 획득!' : res.reason}`, res.trace.join(' → '));
        return;
      }

      // Throw command (Shadow)
      if (action.type === 'throw' && targets[0]) {
        const tg = targets[0];
        const res = F.calcThrow(actor, tg, action.weapon);
        applyHitResult(actor, tg, res, ab, { commandType: 20, abilityId: 0, attrId: action.weapon ? action.weapon.attr : 0 });
        return;
      }

      // Item usage
      if (action.type === 'item' && action.item) {
        const invSlot = battle.inventory.find((x) => x.item.id === action.item.id);
        if (invSlot) invSlot.qty = Math.max(0, invSlot.qty - 1);
        const it = action.item;
        targets.forEach((tg) => {
          if (/피닉스|Phoenix/i.test(it.ko + it.en)) {
            if (tg.hp <= 0) {
              const rev = Math.max(1, Math.floor(tg.maxHp * 0.25));
              tg.hp = rev;
              tg.conds.clear();
              spawnPopup(tg, `+${rev}`, true, false, '부활!');
              pushLog('아이템', `${actor.name} → ${tg.name} [${it.ko}] 부활 HP +${rev}`);
            } else {
              spawnPopup(tg, '효과없음', false, false);
            }
          } else if (/엘릭서|Elixir/i.test(it.ko + it.en)) {
            tg.hp = tg.maxHp; tg.mp = tg.maxMp;
            spawnPopup(tg, `+${tg.maxHp}`, true, true, 'HP/MP 완전회복');
            pushLog('아이템', `${actor.name} → ${tg.name} [${it.ko}] HP/MP 완전 회복`);
          } else if (/에테르|Ether/i.test(it.ko + it.en)) {
            const mpAdd = it.power || 50;
            tg.mp = Math.min(tg.maxMp, tg.mp + mpAdd);
            spawnPopup(tg, `+${mpAdd}`, true, false, 'MP 회복');
            pushLog('아이템', `${actor.name} → ${tg.name} [${it.ko}] MP +${mpAdd}`);
          } else if (/만병|해독|안약|산비코|금침|성수|Remedy/i.test(it.ko + it.en)) {
            [F.COND.POISON, F.COND.BLIND, F.COND.SILENCE, F.COND.SLEEP, F.COND.CONFUSE, F.COND.PETRIFY, F.COND.IMP, F.COND.ZOMBIE].forEach((c) => tg.conds.delete(c));
            spawnPopup(tg, '상태회복', true, false);
            pushLog('아이템', `${actor.name} → ${tg.name} [${it.ko}] 상태이상 치료`);
          } else {
            const heal = it.power || 50;
            tg.hp = Math.min(tg.maxHp, tg.hp + heal);
            spawnPopup(tg, `+${heal}`, true, false);
            pushLog('아이템', `${actor.name} → ${tg.name} [${it.ko}] HP +${heal}`);
          }
        });
        return;
      }

      // Authentic Mog's 8 Dances (ability 164..171 -> terrain swap + ability_random_group.csv 4-skill weighted pool!)
      if (ab && ab.danceGroup && db.danceGroups && db.danceGroups[String(ab.danceGroup)]) {
        const pool = db.danceGroups[String(ab.danceGroup)];
        const totalW = pool.reduce((s, x) => s + (x[1] || 25), 0);
        let roll = Math.random() * totalW;
        let chosenId = pool[0][0];
        for (const [subId, wt] of pool) {
          roll -= (wt || 25);
          if (roll <= 0) { chosenId = subId; break; }
        }
        const subAb = db.abilities[chosenId];
        if (subAb) {
          const subAlly = subAb.sys === 2 || subAb.range === 1 || subAb.range === 2 || /태양욕|숲의 치유|맥|Sun Bath|Forest Healing|Tapir/i.test(subAb.ko + subAb.en);
          const subMulti = subAb.range === 2 || subAb.range === 4 || subAb.range === 5 || subAb.range === 12;
          pushLog('모그의 춤!', `${actor.name} [${ab.ko}] 지형 변화 발동 → 랜덤 춤 기술 [${subAb.ko}] 실행!`);
          battle.actionQueue.unshift({
            actor,
            action: {
              type: 'ability',
              abilityId: subAb.id,
              targetSide: subAlly ? 'ally' : 'enemy',
              isMulti: subMulti,
              label: `♪ ${subAb.ko}`,
            },
            target: subMulti ? null : pickRandomAlive(subAlly ? battle.party : battle.enemies),
          });
        }
        return;
      }

      // Authentic Gau's 252 Rages (ability 800..1051 -> monster.rage_ability_random_group_id -> ability_random_group.csv!)
      if (ab && ab.type === 625 && db.rageGroups && db.rageGroups[String(ab.id)]) {
        const pool = db.rageGroups[String(ab.id)];
        const totalW = pool.reduce((s, x) => s + (x[1] || 25), 0);
        let roll = Math.random() * totalW;
        let chosenId = pool[0][0];
        for (const [subId, wt] of pool) {
          roll -= (wt || 25);
          if (roll <= 0) { chosenId = subId; break; }
        }
        const subAb = db.abilities[chosenId] || db.abilities[1];
        const isBasic = subAb.id === 1;
        const subAlly = !isBasic && (subAb.sys === 2 || subAb.range === 1 || subAb.range === 2);
        const subMulti = !isBasic && (subAb.range === 2 || subAb.range === 4 || subAb.range === 5 || subAb.range === 12);
        pushLog('가우의 날뛰기!', `${actor.name} [${ab.ko}] 야성 발동 → [${isBasic ? '공격' : subAb.ko}] 실행!`);
        battle.actionQueue.unshift({
          actor,
          action: {
            type: isBasic ? 'fight' : 'ability',
            abilityId: subAb.id,
            targetSide: subAlly ? 'ally' : 'enemy',
            isMulti: subMulti,
            label: `🐾 ${isBasic ? ab.ko + ' 공격' : subAb.ko}`,
          },
          target: subMulti ? null : pickRandomAlive(subAlly ? battle.party : battle.enemies),
        });
        return;
      }

      // Standard Fight / Magic / Esper / Bushido / Blitz / Tools / Lore / Dance / Monster Skills
      const isHeal = ab && (ab.sys === 2 || /케알|Cure|Cura|Curaga|레이즈|Raise|Arise|리제네|Regen|홀리 브라이튼|유니콘|세라핌|락슈미|차크라|Chakra|스파이럴/i.test(ab.ko + ab.en));
      const isMagic = action.type !== 'fight' && ab && (ab.sys === 1 || ab.type === 1 || ab.type === 2 || ab.type === 9 || ab.type === 13 || ab.type === 504 || ab.type === 603 || ab.type === 604);
      const isBuffOnly = ab && ab.power === 0 && (ab.conds && ab.conds.length > 0);
      const isRevive = ab && (ab.id === 34 || ab.id === 35 || /레이즈|Raise|Arise|전생의 불꽃|Flames of Rebirth/i.test(ab.ko + ab.en));

      if (!isHeal && !isBuffOnly) {
        battle.shakeAmp = (action.type === 'esper' || (ab && ab.power >= 80)) ? 11 : 5;
      }
      battle.screenFlash = isHeal ? 0.35 : 0.45;
      battle.screenFlashColor = isHeal ? '#86efac' : '#ffffff';

      targets.forEach((tg) => {
        if (isRevive && tg.hp <= 0) {
          const revHp = /어레이즈|Arise/i.test(ab.ko + ab.en) ? tg.maxHp : Math.max(1, Math.floor(tg.maxHp * 0.35));
          tg.hp = revHp;
          tg.conds.clear();
          spawnPopup(tg, `+${revHp}`, true, false, '부활!');
          pushLog('소생', `${actor.name} [${ab.ko}] → ${tg.name} HP +${revHp}`);
          return;
        }
        if (ab && /에스나|Esuna/i.test(ab.ko + ab.en)) {
          [F.COND.POISON, F.COND.BLIND, F.COND.SILENCE, F.COND.SLEEP, F.COND.CONFUSE, F.COND.PETRIFY, F.COND.IMP, F.COND.SAP].forEach((c) => tg.conds.delete(c));
          spawnPopup(tg, '치료', true, false);
          pushLog('회복', `${actor.name} [${ab.ko}] → ${tg.name} 상태이상 해제`);
          return;
        }
        if (ab && /디스펠|Dispel/i.test(ab.ko + ab.en)) {
          [F.COND.HASTE, F.COND.PROTECT, F.COND.SHELL, F.COND.REFLECT, F.COND.REGEN, F.COND.VANISH, F.COND.IMAGE, F.COND.FLOAT, F.COND.RERAISE].forEach((c) => tg.conds.delete(c));
          spawnPopup(tg, 'DISPEL', false, false);
          pushLog('디스펠', `${actor.name} → ${tg.name} 버프 해제`);
          return;
        }
        if (ab && /라이브라|Libra|Scan/i.test(ab.ko + ab.en)) {
          const wk = (tg.weak || []).map((a) => F.ATTR_NAMES[a] || a).join(',') || '없음';
          const ab2 = (tg.absorb || []).map((a) => F.ATTR_NAMES[a] || a).join(',') || '없음';
          showBanner(`${tg.name} Lv.${tg.lv} HP ${tg.hp}/${tg.maxHp} 약점:${wk} 흡수:${ab2}`, 3.0);
          pushLog('라이브라', `${tg.name} Lv.${tg.lv} HP ${tg.hp}/${tg.maxHp} MP ${tg.mp} DEF ${tg.def} MDEF ${tg.mdef} 약점:[${wk}] 흡수:[${ab2}]`);
          return;
        }
        if (ab && /골렘|Golem|어스 월/i.test(ab.ko + ab.en)) {
          const shield = Math.min(9999, actor.maxHp);
          battle.party.forEach((p) => { if (p.hp > 0) p.golemHp = shield; });
          spawnPopup(actor, `GUARD ${shield}`, true, false, '골렘 물리방벽');
          pushLog('소환', `${actor.name} 골렘 소환! 아군 물리 방벽 ${shield}`);
          return;
        }

        // Pure buff/debuff spell (Haste, Protect, Shell, Reflect, Slow, Stop, Sleep, Vanish, Poison...)
        if (isBuffOnly) {
          let applied = [];
          ab.conds.forEach((cid) => {
            const isGood = [F.COND.HASTE, F.COND.PROTECT, F.COND.SHELL, F.COND.REFLECT, F.COND.REGEN, F.COND.FLOAT, F.COND.IMAGE, F.COND.RERAISE, F.COND.VANISH].includes(cid);
            if (isGood) {
              tg.conds.add(cid);
              applied.push((db.conditions[cid] && db.conditions[cid].ko) || `상태#${cid}`);
            } else {
              const hr = F.calcStatusHit(actor, tg, ab, cid);
              if (hr.hit) {
                if (!(tg.accFlags && tg.accFlags.ribbon)) {
                  tg.conds.add(cid);
                  applied.push((db.conditions[cid] && db.conditions[cid].ko) || `상태#${cid}`);
                } else {
                  pushLog('리본 방어', `${tg.name} 리본으로 상태이상 무효!`);
                }
              }
            }
          });
          if (applied.length) {
            spawnPopup(tg, applied[0], isHeal || tg.isEnemy === actor.isEnemy, false);
            pushLog('상태 변화', `${actor.name} [${ab.ko}] → ${tg.name}: ${applied.join(', ')}`);
          } else {
            spawnPopup(tg, 'MISS', false, false);
            pushLog('상태 실패', `${actor.name} [${ab.ko}] → ${tg.name} MISS`);
          }
          return;
        }

        // Special ProcessProgName (1000 Needles, Lv5 Death, Demi/Quartr, Heartless Angel)
        const spec = F.calcSpecialSkill(actor, tg, ab);
        let res;
        if (spec.handled) {
          res = spec;
        } else if (isMagic || isHeal) {
          res = F.calcMagicDamage(actor, tg, ab, {
            isHeal,
            isMulti: targets.length > 1,
            noMultiSplit: action.type === 'esper' || (ab && (ab.type === 504 || ab.type === 603 || ab.id === 60 || ab.id === 59)),
          });
        } else {
          res = F.calcPhysicalDamage(actor, tg, {
            weapon: actor.weapon,
            ability: ab,
            isMulti: targets.length > 1,
            noMultiSplit: ab && ab.type === 602,
            isBackAttack: config.encounterType === 'back' && actor.isEnemy && battle.elapsedSec < 4,
          });
        }

        applyHitResult(actor, tg, res, ab, {
          commandType: action.type === 'fight' ? 4 : (ab ? ab.type : 1),
          abilityId: ab ? ab.id : 1,
          attrId: (ab && ab.attr > 0) ? ab.attr : (actor.weapon ? actor.weapon.attr : 0),
        });

        // Secondary condition on damaging spells (e.g. Bio -> Poison, Bioblaster -> Poison, Flash -> Blind)
        if (res.hit && !res.heal && ab && ab.conds && ab.conds.length && tg.hp > 0) {
          ab.conds.forEach((cid) => {
            if (F.calcStatusHit(actor, tg, ab, cid).hit && !(tg.accFlags && tg.accFlags.ribbon)) {
              tg.conds.add(cid);
              const cname = (db.conditions[cid] && db.conditions[cid].ko) || '';
              if (cname) pushLog('추가 상태이상', `${tg.name} → ${cname} 부여!`);
            }
          });
        }

        // Authentic Legendary Weapon Special Procs (Blood Sword HP Drain, Zantetsuken/Assassin Instant-Kill, Thief's Knife Auto-Steal!)
        if (action.type === 'fight' && !actor.isEnemy && res.hit) {
          if (res.drainHp && res.damage > 0 && actor.hp > 0) {
            const drained = Math.min(actor.maxHp - actor.hp, res.damage);
            if (drained > 0) {
              actor.hp += drained;
              spawnPopup(actor, `+${drained}`, false, true, '블러드 흡수');
              pushLog('블러드 소드', `${actor.name} HP +${drained} 흡수!`);
            }
          }
          if (res.instantKill && tg.hp > 0 && !tg.boss) {
            tg.hp = 0;
            tg.conds.add(F.COND.KO);
            const ikLbl = res.instantKillKind === 'zantetsuken' ? '일도양단!' : '암살 즉사!';
            spawnPopup(tg, ikLbl, true, false, actor.weapon ? actor.weapon.ko : '');
            pushLog('무기 즉사', `${actor.name}의 [${actor.weapon ? actor.weapon.ko : '무기'}] → ${tg.name} ${ikLbl}`);
            V.loadVfxPrefab(res.instantKillKind === 'zantetsuken' ? 'ef_ff6_espzantetsuken' : 'ef_ff6_hitassassin').then((ikPf) => {
              if (!disposed && ikPf) battle.activeVfx.push(new V.VfxInstance(ikPf, [unitAnchor(tg)], { casterAnchor: unitAnchor(actor), silent: false }));
            });
          }
          if (res.autoSteal && tg.isEnemy && tg.steal && tg.steal.length && !tg._stolen) {
            tg._stolen = true;
            const stolenId = tg.steal[0];
            const stItem = db.items[stolenId];
            const stName = (stItem && stItem.ko) || `아이템#${stolenId}`;
            spawnPopup(tg, 'STEAL!', false, true, stName);
            pushLog('도적의 나이프', `${actor.name} 자동 훔치기 성공 → [${stName}] 획득!`);
          }
        }

        // Weapon Bonus Spell Proc from battle_extra_data.json (25% e.g. Flame Tongue -> Fire)!
        if (action.type === 'fight' && !actor.isEnemy && actor.weapon && actor.weapon.addMagic && tg.hp > 0) {
          const proc = actor.weapon.addMagic;
          if (Math.random() * 100 < proc.rate) {
            const bonusAb = db.abilities[proc.abilityId];
            if (bonusAb) {
              pushLog('무기 추가 마법!', `${actor.weapon.ko} 효과 발동 (${proc.rate}%) → [${bonusAb.ko}]!`);
              battle.actionQueue.unshift({
                actor,
                action: { type: 'ability', abilityId: bonusAb.id, targetSide: 'enemy', isMulti: false, label: `★${bonusAb.ko}` },
                target: tg,
              });
            }
          }
        }
      });
    }

    function applyHitResult(actor, tg, res, ab, hitCtx) {
      // Authentic FF6 Shadow (heroId === 4) loyal hound INTERCEPTOR 50% physical guard + Takedown/Wild Fang counter!
      if (!tg.isEnemy && actor.isEnemy && res.hit && !res.heal) {
        const icp = F.calcInterceptorProc(tg, hitCtx);
        if (icp.triggered) {
          if (db.audioSys.seGuard) playSe(db.audioSys.seGuard, 0.85);
          spawnPopup(tg, 'GUARD', true, true, '🐕 인터셉터 방어!');
          pushLog('인터셉터!', `섀도우의 충견 인터셉터가 공격을 막고 [${icp.label}] 반격 발동!`);
          battle.actionQueue.unshift({
            actor: tg,
            action: { type: 'ability', abilityId: icp.abilityId, targetSide: 'enemy', isMulti: false, label: `🐕 인터셉터 ${icp.label}` },
            target: actor,
            isCounter: true,
          });
          return;
        }
      }

      if (res.consumeImage) tg.conds.delete(F.COND.IMAGE);
      if (res.golemAbsorbed) {
        tg.golemHp = Math.max(0, (tg.golemHp || 0) - res.golemAbsorbed);
        if (db.audioSys.seGuard) playSe(db.audioSys.seGuard, 0.78);
        spawnPopup(tg, 'GUARD', true, false, `골렘 잔여 ${tg.golemHp}`);
        pushLog('골렘 방어', `${actor.name} → ${tg.name}: 골렘이 ${res.golemAbsorbed} 흡수`, (res.trace || []).join(' → '));
        return;
      }

      // Authentic FF6 combat impact SEs (Miss / Critical Sword / Critical Enemy / Guard)
      if (!res.hit) {
        if (db.audioSys.seMiss) playSe(db.audioSys.seMiss, 0.72);
      } else if (res.crit) {
        const cWav = (ab && ab.critSe) || (actor.isEnemy ? db.audioSys.seCritEnemy : db.audioSys.seCritSword);
        if (cWav) playSe(cWav, 0.9);
      } else if (res.resType === 'null') {
        if (db.audioSys.seGuard) playSe(db.audioSys.seGuard, 0.7);
      }

      tg.hitFlash = 0.4;
      const wasAlive = tg.hp > 0;
      if (res.hit && res.damage > 0) {
        if (res.heal) {
          tg.hp = Math.min(tg.maxHp, tg.hp + res.damage);
          if (res.cureStatus) {
            [F.COND.POISON, F.COND.BLIND, F.COND.SILENCE, F.COND.SLEEP, F.COND.CONFUSE, F.COND.PETRIFY, F.COND.IMP, F.COND.SAP].forEach((c) => tg.conds.delete(c));
          }
        } else {
          tg.hp = Math.max(0, tg.hp - res.damage);
          // Physical hit wakes up Sleep & Confuse!
          if (hitCtx.commandType === 4) {
            tg.conds.delete(F.COND.SLEEP);
            tg.conds.delete(F.COND.CONFUSE);
          }
        }
      }

      // Reraise check on hero KO (plays authentic Unity ef_ff6_reraise golden angel resurrection!)
      if (wasAlive && tg.hp <= 0 && tg.conds.has(F.COND.RERAISE)) {
        tg.conds.delete(F.COND.RERAISE);
        tg.hp = Math.max(1, Math.floor(tg.maxHp * 0.25));
        spawnPopup(tg, `+${tg.hp}`, true, true, '리레이즈 부활!');
        pushLog('리레이즈!', `${tg.name} 전투불능 직후 리레이즈로 부활!`);
        V.loadVfxPrefab('ef_ff6_reraise').then((rpf) => {
          if (!disposed && battle && rpf) {
            battle.vfxList.push(new V.VfxInstance(rpf, [{ x: tg.x, y: tg.y, w: 53, h: 53 }], { casterAnchor: { x: tg.x, y: tg.y, w: 53, h: 53 }, silent: false }));
          }
        });
      }

      const subTag = res.crit ? 'CRITICAL!' : (res.resType === 'weak' ? '약점!' : (res.resType === 'absorb' ? '흡수' : (res.resType === 'half' ? '반감' : '')));
      spawnPopup(tg, res.label, res.heal, res.crit, subTag, res.resType);

      const actLabel = (ab && ab.id !== 1) ? ab.ko : '공격';
      pushLog(
        res.hit ? '적중' : '회피',
        `${actor.name} [${actLabel}] → ${tg.name}: ${res.label} ${subTag}`,
        (res.trace || []).join(' → ')
      );

      // Authentic FF6 Black Belt Relic: automatic physical Counter-Attack when hit by enemy!
      if (!tg.isEnemy && actor.isEnemy && tg.hp > 0 && res.hit && !res.heal && hitCtx.commandType === 4 && tg.accFlags && tg.accFlags.counter) {
        pushLog('블랙 벨트 반격!', `${tg.name} 블랙 벨트 발동 → ${actor.name}에게 즉시 반격!`);
        battle.actionQueue.unshift({
          actor: tg,
          action: { type: 'fight', abilityId: 1, targetSide: 'enemy', isMulti: false, isBonusHit: true, label: '★블랙벨트 반격' },
          target: actor,
          isCounter: true,
        });
      }

      // Monster AI VM: FinalAttackAct on death OR CounterAct on hit!
      if (tg.isEnemy && tg.aiVM && !actor.isEnemy) {
        if (wasAlive && tg.hp <= 0) {
          const fa = tg.aiVM.selectFinalAttack({ party: battle.party, enemies: battle.enemies });
          if (fa) {
            const fab = db.abilities[fa.abilityId] || db.abilities[1];
            battle.actionQueue.unshift({
              actor: tg,
              action: { type: fab.id === 1 ? 'fight' : 'ability', abilityId: fab.id, targetSide: 'ally', isMulti: fab.range === 2 || fab.range === 4, label: fab.ko },
              target: actor,
              aiTrace: fa.trace, msgKey: fa.msgKey, isFinal: true,
            });
          }
        } else if (tg.hp > 0) {
          const ctr = tg.aiVM.selectCounterAction(
            { hit: res.hit, damage: res.heal ? 0 : res.damage, abilityId: hitCtx.abilityId, commandType: hitCtx.commandType, attrId: hitCtx.attrId },
            { party: battle.party, enemies: battle.enemies }
          );
          if (ctr) {
            const cab = db.abilities[ctr.abilityId] || db.abilities[1];
            battle.actionQueue.unshift({
              actor: tg,
              action: { type: cab.id === 1 ? 'fight' : 'ability', abilityId: cab.id, targetSide: 'ally', isMulti: cab.range === 2 || cab.range === 4, label: cab.ko },
              target: actor,
              aiTrace: ctr.trace, msgKey: ctr.msgKey, isCounter: true,
            });
          }
        }
      }
    }

    // =========================================================================
    // CANVAS RENDERER (640x360 Authentic FF6 Pixel Remaster Stage)
    // =========================================================================
    function drawBattle(tSec) {
      if (!battle) return;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, 640, 360);

      const rState = V.mergeReactionStates(battle.vfxList);
      const entityRx = V.getEntityReactionStyle(rState);
      const execTargetEnemy = !!(battle.currentExec && battle.currentExec.action && battle.currentExec.action.targetSide === 'enemy');

      ctx.save();
      let camDx = rState.shakeX || 0;
      let camDy = rState.shakeY || 0;
      if (battle.shakeAmp > 0.2) {
        camDx += (Math.random() - 0.5) * battle.shakeAmp;
        camDy += (Math.random() - 0.5) * battle.shakeAmp;
      }
      if (Math.abs(camDx) > 0.05 || Math.abs(camDy) > 0.05) {
        ctx.translate(Math.round(camDx), Math.round(camDy));
      }

      // 1. Background (1:1 aspect-preserving + Meteor Crimson / Hellfire Raster Wave / Mog Dance Terrain Swap + MultiSprite!)
      V.drawBattleBackground(ctx, battle.bgImg, rState);
      V.drawMultiSpriteOverlay(ctx, rState);
      battle.vfxList.forEach((v) => v.drawBack(ctx));

      // 2. Draw Enemies (1:1 CameraBattle PPU=1.0 + TargetMove sky-toss + CharaReverse Suplex 180° flip + Odin Cutting!)
      const activeTargets = (battle.currentExec && battle.currentExec.targets) || [];
      battle.enemies.forEach((en, idx) => {
        if (en.dissolve >= 1) return;
        const isTargeted = execTargetEnemy && (activeTargets.includes(en) || activeTargets.length === 0);
        const tmvX = (isTargeted && rState.targetMove) ? rState.targetMove.dx : 0;
        const tmvY = (isTargeted && rState.targetMove) ? rState.targetMove.dy : 0;
        const shX = (isTargeted && rState.entityShudder) ? rState.entityShudder.dx : 0;
        const shY = (isTargeted && rState.entityShudder) ? rState.entityShudder.dy : 0;
        const flipY = isTargeted && !!rState.targetFlipY;
        const dx = en.x + tmvX + shX + en.shakeX + (en.hitFlash > 0 ? (Math.random() - 0.5) * 6 : 0);
        const dy = en.y + tmvY + shY;
        const effDissolve = Math.max(en.dissolve || 0, isTargeted ? (rState.entityDissolve || 0) : 0);
        if (en.img && en.img.complete && en.img.naturalWidth > 0) {
          const sz = V.getUnitSpriteSize(en.img);
          const dw = sz.w;
          const dh = sz.h;
          if (effDissolve < 0.5) {
            V.drawMonsterShadow(ctx, en.shadowTex, en.x + tmvX, en.y, en.y + dh / 2 - 4, -tmvY);
          }
          if (isTargeted && rState.entityCut) {
            V.drawCutMonster(ctx, en.img, dx - dw / 2, dy - dh / 2, dw, dh, rState.entityCut);
          } else if (effDissolve > 0.01) {
            V.drawDissolvingMonster(ctx, en.img, dx - dw / 2, dy - dh / 2, dw, dh, effDissolve, en.boss);
          } else {
            ctx.save();
            if (en.conds.has(F.COND.VANISH)) ctx.globalAlpha = 0.35;
            if (isTargeted) {
              if (entityRx.alpha < 0.99) ctx.globalAlpha *= entityRx.alpha;
              if (entityRx.filter !== 'none') ctx.filter = entityRx.filter;
            }
            if (en.hitFlash > 0 && Math.floor(en.hitFlash * 28) % 2 === 0) ctx.filter = 'brightness(3.2)';
            if (flipY) {
              ctx.translate(Math.round(dx), Math.round(dy));
              ctx.scale(1, -1);
              ctx.drawImage(en.img, Math.round(-dw / 2), Math.round(-dh / 2), dw, dh);
            } else {
              ctx.drawImage(en.img, Math.round(dx - dw / 2), Math.round(dy - dh / 2), dw, dh);
            }
            ctx.restore();
          }
          en._box = { x: dx - dw / 2, y: dy - dh / 2, w: dw, h: dh };
        }
        // Enemy HP mini bar & authentic status overlays (hidden while suplex-airborne)
        if (en.hp > 0 && Math.abs(tmvY) < 40) {
          V.drawStatusOverlays(ctx, en, tSec, F);
          const bw = en.boss ? 88 : 56;
          const bx = Math.round(en.x - bw / 2);
          const by = Math.round((en._box ? en._box.y + en._box.h : en.y + 32) + 4);
          ctx.fillStyle = 'rgba(0,0,0,0.72)'; ctx.fillRect(bx, by, bw, 5);
          ctx.fillStyle = en.hp / en.maxHp > 0.25 ? '#ef4444' : '#facc15';
          ctx.fillRect(bx + 1, by + 1, Math.round((bw - 2) * (en.hp / en.maxHp)), 3);
        }
        // Target cursor on enemy
        if (battle.uiMode === 'target' && battle.pendingAction && battle.pendingAction.targetSide === 'enemy' && en.hp > 0) {
          if (battle.pendingAction.isMulti || idx === battle.selectedTargetIdx) {
            V.drawCursor(ctx, (en._box ? en._box.x : en.x - 28) - 24, en.y, tSec);
          }
        }
      });

      // 3. Draw 4-Hero Party (with v4 Afterimage Trail & Choreography Flips + v7 PartyMulti Sonic Dive!)
      battle.party.forEach((h, idx) => {
        const pm = rState.partyMoves && rState.partyMoves[idx];
        const hx = h.x + (pm ? pm.dx : 0);
        const hy = h.y + (pm ? pm.dy : 0);
        const dir = (h.conds.has(F.COND.TRANCE) && h.tranceDir) ? h.tranceDir : h.spriteDir;
        const fr = h.hp <= 0 ? 'Fall_00' : (h.hitFlash > 0 ? 'Damage_00' : (pm && pm.dy < -12 ? 'HandsUp_00' : h.frame));
        let sp = heroSprite(dir, fr);
        if (!sp || !sp.complete || !sp.naturalWidth) sp = heroSprite(dir, 'Idle_00');
        const floatY = h.conds.has(F.COND.FLOAT) ? Math.sin(tSec * 5 + idx) * 4 - 8 : 0;

        // Authentic FF6 Pixel Remaster ground shadow sprite (Chara/Battle/shadow_bt.png)
        V.drawGroundShadow(ctx, hx, Math.max(hy + 20, h.baseY + 20), 1.0);

        // Runic / Trance / Reflect / Protect / Shell subtle aura
        if (h.hp > 0 && (h.conds.has(F.COND.TRANCE) || h.conds.has(F.COND.RUNIC) || h.conds.has(F.COND.REFLECT))) {
          ctx.save();
          ctx.strokeStyle = h.conds.has(F.COND.TRANCE) ? '#f472b6' : (h.conds.has(F.COND.RUNIC) ? '#67e8f9' : '#c084fc');
          ctx.lineWidth = 2;
          ctx.globalAlpha = 0.65 + Math.sin(tSec * 8) * 0.2;
          ctx.beginPath(); ctx.ellipse(hx, hy + 16, 18, 8, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
        }

        if (sp && sp.complete && sp.naturalWidth > 0) {
          const sz = V.getUnitSpriteSize(sp);
          const dw = sz.w, dh = sz.h;
          if (h.afterimages && h.afterimages.length) {
            V.drawAfterimageTrail(ctx, h.afterimages, sp, dw, dh);
          }
          // Authentic FF6 Image(분신) afterimage echo!
          if (h.hp > 0 && h.conds.has(F.COND.IMAGE)) {
            ctx.save();
            ctx.globalAlpha = 0.4;
            const echoDx = Math.sin(tSec * 14) * 7;
            ctx.drawImage(sp, Math.round(hx + echoDx - dw / 2), Math.round(hy + floatY - dh / 2), dw, dh);
            ctx.restore();
          }
          ctx.save();
          if (h.conds.has(F.COND.VANISH)) ctx.globalAlpha = 0.35;
          if (h.flipX) {
            ctx.translate(Math.round(hx), Math.round(hy + floatY));
            ctx.scale(-1, 1);
            ctx.drawImage(sp, Math.round(-dw / 2), Math.round(-dh / 2), dw, dh);
          } else {
            ctx.drawImage(sp, Math.round(hx - dw / 2), Math.round(hy + floatY - dh / 2), dw, dh);
          }
          ctx.restore();
          h._box = { x: hx - dw / 2, y: hy - dh / 2, w: dw, h: dh };
        }
        V.drawStatusOverlays(ctx, h, tSec, F);
        if (h.swingProg >= 0 && h.weapon && h.weapon.sprite) {
          V.drawWeaponSwing(ctx, hx, hy, h.weapon.sprite, h.swingProg);
        }

        // Active command hero indicator arrow
        if (idx === battle.activeHeroSlot && battle.status === 'fighting') {
          ctx.save();
          ctx.fillStyle = '#fde047';
          const ay = Math.round(h.y - 28 + Math.sin(tSec * 9) * 3);
          ctx.beginPath(); ctx.moveTo(h.x - 6, ay); ctx.lineTo(h.x + 6, ay); ctx.lineTo(h.x, ay + 7); ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // Target cursor on ally
        if (battle.uiMode === 'target' && battle.pendingAction && battle.pendingAction.targetSide === 'ally') {
          if (battle.pendingAction.isMulti || idx === battle.selectedTargetIdx) {
            V.drawCursor(ctx, h.x - 36, h.y, tSec);
          }
        }
      });

      // 4. Unity VFX Front Layers (camType !== 3) + Setzer Dice Overlay + NegativePositive/WhiteOut Post-FX!
      battle.vfxList.forEach((v) => v.drawFront(ctx));
      V.drawDiceOverlay(ctx, rState, activeTargets[0] || battle.enemies[0]);
      V.drawScreenPostFx(ctx, rState);

      // 5. Screen flash + Authentic FF6 Battle Encounter Intro Curtain (encount_effect.csv!)
      if (battle.screenFlash > 0.02) {
        ctx.fillStyle = battle.screenFlashColor;
        ctx.globalAlpha = battle.screenFlash * 0.42;
        ctx.fillRect(0, 0, 640, 272);
        ctx.globalAlpha = 1;
      }
      if (battle.introSec < 0.55) {
        V.drawEncounterIntro(ctx, battle.introSec, battle.fm.boss);
      }

      // 5b. Overhead Doom Countdown digits above any doomed hero or monster!
      [...battle.party, ...battle.enemies].forEach((u) => {
        if (u.hp > 0 && u.conds.has(F.COND.DOOM)) {
          const cnt = u.doomCount != null ? u.doomCount : 10;
          ctx.save();
          ctx.font = '900 16px Consolas, monospace';
          ctx.textAlign = 'center';
          ctx.lineWidth = 3.5;
          ctx.strokeStyle = '#14040a';
          const dy = Math.round(u.y - 36 + Math.sin(tSec * 8) * 2);
          ctx.strokeText(String(cnt), Math.round(u.x), dy);
          ctx.fillStyle = cnt <= 3 ? '#ef4444' : '#fda4af';
          ctx.fillText(String(cnt), Math.round(u.x), dy);
          ctx.restore();
        }
      });

      // 6. Pixel Damage Popups
      battle.popups.forEach((pp) => V.drawDamagePopup(ctx, pp));

      ctx.restore(); // end shake

      // 7. Top Battle Banner (Skill name / Monster AI dialogue!)
      if (battle.bannerTimer > 0 && battle.bannerText) {
        drawWindowBox(ctx, 88, 8, 464, 30);
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 13.5px "Malgun Gothic", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(battle.bannerText.slice(0, 48), 320, 28);
      }

      // Top-left battle timer & ATB mode pill
      ctx.fillStyle = 'rgba(5, 10, 26, 0.7)';
      ctx.fillRect(6, 6, 118, 18);
      ctx.fillStyle = '#93c5fd';
      ctx.font = '700 10.5px Consolas, monospace';
      ctx.textAlign = 'left';
      const despReady = battle.elapsedSec >= F.DYING_MIN_SEC;
      ctx.fillText(`${config.atbMode.toUpperCase()} ${battle.elapsedSec.toFixed(1)}s${despReady ? ' ★' : ''}`, 11, 18);

      // 8. Classic FF6 Bottom Blue-Gradient HUD
      drawWindowBox(ctx, 4, 274, 214, 82);
      ctx.font = '700 11.5px "Malgun Gothic", sans-serif';
      battle.enemies.slice(0, 4).forEach((en, i) => {
        const ey = 292 + i * 18;
        ctx.textAlign = 'left';
        ctx.fillStyle = en.hp > 0 ? '#eef4ff' : '#64748b';
        ctx.fillText(en.name.slice(0, 10), 14, ey);
        ctx.textAlign = 'right';
        ctx.fillStyle = en.hp > 0 ? '#fca5a5' : '#64748b';
        ctx.fillText(`${en.hp}`, 208, ey);
      });

      drawWindowBox(ctx, 222, 274, 414, 82);
      battle.party.forEach((h, i) => {
        const ry = 292 + i * 18;
        const isAct = i === battle.activeHeroSlot;
        ctx.textAlign = 'left';
        ctx.font = '700 11.5px "Malgun Gothic", sans-serif';
        ctx.fillStyle = h.hp <= 0 ? '#ef4444' : (isAct ? '#fde047' : (h.hp / h.maxHp <= 0.25 ? '#fbbf24' : '#eef4ff'));
        ctx.fillText(`${h.row === 'back' ? '후 ' : ''}${h.name.slice(0, 5)}`, 232, ry);

        ctx.textAlign = 'right';
        ctx.fillStyle = h.hp <= 0 ? '#ef4444' : (h.hp / h.maxHp <= 0.25 ? '#fde047' : '#ffffff');
        ctx.fillText(`${h.hp}/${h.maxHp}`, 388, ry);
        ctx.fillStyle = '#7dd3fc';
        ctx.fillText(`MP ${h.mp}`, 458, ry);

        // ATB Gauge (0..550)
        const ax = 468, aw = 96;
        ctx.fillStyle = '#071026'; ctx.fillRect(ax, ry - 8, aw, 7);
        ctx.strokeStyle = isAct ? '#fde047' : '#5c82d6'; ctx.lineWidth = 1; ctx.strokeRect(ax, ry - 8, aw, 7);
        const ratio = Math.min(1, h.atb / F.ATB_TOTAL);
        ctx.fillStyle = h.conds.has(F.COND.STOP) ? '#ef4444' : (ratio >= 1 ? '#fde047' : (h.conds.has(F.COND.HASTE) ? '#f59e0b' : '#38bdf8'));
        ctx.fillRect(ax + 1, ry - 7, Math.round((aw - 2) * ratio), 5);

        // Status pill summary
        const firstCond = [...h.conds].find((c) => STATUS_BADGE[c]);
        if (firstCond) {
          ctx.textAlign = 'left';
          ctx.font = '700 10px "Malgun Gothic", sans-serif';
          ctx.fillStyle = STATUS_BADGE[firstCond].c;
          ctx.fillText(STATUS_BADGE[firstCond].t, 570, ry);
        }
      });
    }

    // =========================================================================
    // INTERACTIVE CLASSIC FF6 COMMAND DECK (Mouse/Touch + Canvas Click)
    // =========================================================================
    function renderReadyTabs() {
      if (!battle) return;
      if (!battle.readyQueue.length) {
        readyTabsEl.innerHTML = '';
        turnHintEl.textContent = battle.status === 'fighting'
          ? (battle.currentExec ? `행동 실행 중: ${battle.currentExec.actor.name}` : 'ATB 게이지 축적 중...')
          : (battle.status === 'victory' ? '🏆 전투 승리!' : '💀 파티 전멸');
        return;
      }
      readyTabsEl.innerHTML = battle.readyQueue.map((slot) => {
        const h = battle.party[slot];
        return `<button class="fb-ready-tab ${slot === battle.activeHeroSlot ? 'active' : ''}" data-slot="${slot}" type="button">★ ${esc(h.name)}</button>`;
      }).join('');
      readyTabsEl.querySelectorAll('.fb-ready-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          playSe(db.audioSys.seCursor, 0.45);
          battle.activeHeroSlot = Number(btn.dataset.slot);
          battle.uiMode = 'root';
          battle.pendingAction = null;
          renderCommandDeck();
        });
      });
      const ah = battle.party[battle.activeHeroSlot];
      if (ah) {
        const condNames = [...ah.conds].map((c) => STATUS_BADGE[c] ? STATUS_BADGE[c].t : '').filter(Boolean);
        const relicTags = [];
        if (ah.accFlags && ah.accFlags.celestriad) relicTags.push('MP=1');
        if (ah.accFlags && ah.accFlags.dualcast) relicTags.push('연속마법');
        if (ah.accFlags && ah.accFlags.offering) relicTags.push('4연타');
        else if (ah.accFlags && ah.accFlags.genji) relicTags.push('이도류');
        if (ah.accFlags && ah.accFlags.counter) relicTags.push('반격');
        const faceHtml = ah.faceImg
          ? `<img src="${TEX + encodeURI(ah.faceImg)}" alt="${esc(ah.name)}" style="width:26px;height:26px;image-rendering:pixelated;border:1px solid #fde047;border-radius:4px;vertical-align:middle;margin-right:6px;background:#0a1638" />`
          : '';
        turnHintEl.innerHTML = `${faceHtml}<span><strong>${esc(ah.name)}</strong> (${esc(ah.weapon.ko)} · ${ah.row === 'back' ? '후열' : '전열'}${relicTags.length ? ' · ★' + esc(relicTags.join('/')) : ''}${condNames.length ? ' · ' + esc(condNames.join(',')) : ''})</span>`;
      }
    }

    function renderCommandDeck() {
      renderReadyTabs();
      if (!battle || battle.status !== 'fighting' || battle.activeHeroSlot < 0) {
        mainCmdsEl.innerHTML = `<button class="fb-cmd-btn" disabled>⚔ 싸우다</button><button class="fb-cmd-btn" disabled>✦ 마법</button><button class="fb-cmd-btn" disabled>💎 마석</button><button class="fb-cmd-btn" disabled>🧪 아이템</button>`;
        subPanelEl.innerHTML = `<div class="fb-sub-placeholder">ATB 게이지가 550에 도달하면 캐릭터 커맨드가 활성화됩니다.</div>`;
        return;
      }
      const h = battle.party[battle.activeHeroSlot];
      const silenced = h.conds.has(F.COND.SILENCE);
      const despHint = (battle.elapsedSec >= F.DYING_MIN_SEC && h.hp / h.maxHp <= 0.125 && h.desperationId) ? ' ★' : '';

      mainCmdsEl.innerHTML = `
        <button class="fb-cmd-btn ${battle.uiMode === 'target' && battle.pendingAction?.type === 'fight' ? 'active' : ''}" data-cmd="fight" type="button">⚔ 싸우다${despHint}</button>
        <button class="fb-cmd-btn ${battle.uiMode === 'skill' ? 'active' : ''}" data-cmd="unique" type="button">★ ${esc(h.cmdKo)}</button>
        <button class="fb-cmd-btn ${battle.uiMode === 'magic' ? 'active' : ''}" data-cmd="magic" ${silenced || !h.magicIds.length ? 'disabled' : ''} type="button">✦ 마법${silenced ? '(침묵)' : ''}</button>
        <button class="fb-cmd-btn ${battle.uiMode === 'esper' ? 'active' : ''}" data-cmd="esper" ${battle.esperUsed || silenced ? 'disabled' : ''} type="button">💎 마석${battle.esperUsed ? '(사용됨)' : ''}</button>
        <button class="fb-cmd-btn ${battle.uiMode === 'item' ? 'active' : ''}" data-cmd="item" type="button">🧪 아이템</button>
        <button class="fb-cmd-btn" data-cmd="defend" type="button">🛡 방어</button>
        <button class="fb-cmd-btn" data-cmd="row" type="button">⇄ 대열(${h.row === 'back' ? '후→전' : '전→후'})</button>
      `;

      mainCmdsEl.querySelectorAll('.fb-cmd-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const cmd = btn.dataset.cmd;
          playSe(db.audioSys.seConfirm, 0.5);
          if (cmd === 'fight') {
            enterTargetSelect({ type: 'fight', abilityId: 1, targetSide: 'enemy', isMulti: false, canToggleMulti: false, label: '공격' });
          } else if (cmd === 'defend') {
            enqueueHeroAction(h, { type: 'defend', label: '방어' }, h);
          } else if (cmd === 'row') {
            enqueueHeroAction(h, { type: 'row', label: '대열 변경' }, h);
          } else if (cmd === 'unique') {
            handleUniqueCommand(h);
          } else if (cmd === 'magic') {
            battle.uiMode = 'magic';
            renderSubMenu(h);
          } else if (cmd === 'esper') {
            battle.uiMode = 'esper';
            renderSubMenu(h);
          } else if (cmd === 'item') {
            battle.uiMode = 'item';
            renderSubMenu(h);
          }
        });
      });

      renderSubMenu(h);
    }

    function handleUniqueCommand(h) {
      if (h.cmdKey === 'trance') {
        enqueueHeroAction(h, { type: 'trance', label: '트랜스' }, h);
      } else if (h.cmdKey === 'runic') {
        enqueueHeroAction(h, { type: 'runic', label: '마봉검' }, h);
      } else if (h.cmdKey === 'steal') {
        enterTargetSelect({ type: 'steal', targetSide: 'enemy', isMulti: false, canToggleMulti: false, label: '훔치기' });
      } else if (h.cmdKey === 'throw') {
        battle.uiMode = 'throw';
        renderSubMenu(h);
      } else if (h.cmdKey === 'sketch') {
        enterTargetSelect({ type: 'sketch', targetSide: 'enemy', isMulti: false, canToggleMulti: false, label: '스케치' });
      } else if (h.cmdKey === 'mimic') {
        if (battle.lastHeroAction) {
          enqueueHeroAction(h, { ...battle.lastHeroAction.action, label: `흉내내기(${battle.lastHeroAction.action.label})` }, battle.lastHeroAction.target);
        } else {
          playSe(db.audioSys.seBeep, 0.5);
          pushLog('흉내내기', '아직 흉내낼 직전 행동이 없습니다.');
        }
      } else {
        battle.uiMode = 'skill';
        renderSubMenu(h);
      }
    }

    function enterTargetSelect(pending) {
      battle.uiMode = 'target';
      battle.pendingAction = pending;
      const pool = pending.targetSide === 'enemy' ? battle.enemies : battle.party;
      const firstAlive = pool.findIndex((u) => u.hp > 0);
      battle.selectedTargetIdx = firstAlive >= 0 ? firstAlive : 0;
      renderCommandDeck();
    }

    function renderSubMenu(h) {
      clearMiniGame();
      if (battle.uiMode === 'root') {
        subPanelEl.innerHTML = `<div class="fb-sub-placeholder"><strong>${esc(h.name)}</strong>의 차례입니다. 왼쪽에서 커맨드를 고르세요.</div>`;
        return;
      }

      if (battle.uiMode === 'target' && battle.pendingAction) {
        const pa = battle.pendingAction;
        const pool = pa.targetSide === 'enemy' ? battle.enemies : battle.party;
        subPanelEl.innerHTML = `
          <div class="fb-target-bar">
            <div class="fb-target-title">🎯 대상 선택: <strong>${esc(pa.label)}</strong> ${pa.isMulti ? '(전체)' : '(단일)'}</div>
            <div class="fb-target-actions">
              ${pa.canToggleMulti ? `<button id="fbToggleMulti" class="btn-audio-ghost" type="button">⇄ ${pa.isMulti ? '단일로 전환' : '전체로 전환'}</button>` : ''}
              <button id="fbToggleSide" class="btn-audio-ghost" type="button">⇄ ${pa.targetSide === 'enemy' ? '아군 대상' : '적 대상'}</button>
              <button id="fbCancelTarget" class="btn-audio-ghost" type="button">✕ 취소</button>
            </div>
          </div>
          <div class="fb-target-list">
            ${pa.isMulti
              ? `<button id="fbConfirmMulti" class="fb-sub-btn fb-confirm-all" type="button">▶ ${pa.targetSide === 'enemy' ? '적 전체' : '아군 전체'}에게 즉시 시전!</button>`
              : pool.map((u, idx) => `
                  <button class="fb-sub-btn ${idx === battle.selectedTargetIdx ? 'selected' : ''}" data-tidx="${idx}" type="button">
                    <span>${esc(u.name)}</span>
                    <small>HP ${u.hp}/${u.maxHp}${u.weak && u.weak.length ? ' · 약점:' + u.weak.map((a) => F.ATTR_NAMES[a] || a).slice(0, 2).join('/') : ''}</small>
                  </button>`).join('')
            }
          </div>
        `;
        const tm = document.getElementById('fbToggleMulti');
        if (tm) tm.addEventListener('click', () => { playSe(db.audioSys.seCursor, 0.45); pa.isMulti = !pa.isMulti; renderSubMenu(h); });
        document.getElementById('fbToggleSide').addEventListener('click', () => {
          playSe(db.audioSys.seCursor, 0.45);
          pa.targetSide = pa.targetSide === 'enemy' ? 'ally' : 'enemy';
          battle.selectedTargetIdx = 0;
          renderSubMenu(h);
        });
        document.getElementById('fbCancelTarget').addEventListener('click', () => {
          playSe(db.audioSys.seCancel, 0.5);
          battle.uiMode = 'root'; battle.pendingAction = null; renderCommandDeck();
        });
        const cm = document.getElementById('fbConfirmMulti');
        if (cm) cm.addEventListener('click', () => { playSe(db.audioSys.seConfirm, 0.5); enqueueHeroAction(h, pa, null); });
        subPanelEl.querySelectorAll('[data-tidx]').forEach((btn) => {
          btn.addEventListener('mouseenter', () => { battle.selectedTargetIdx = Number(btn.dataset.tidx); });
          btn.addEventListener('click', () => {
            playSe(db.audioSys.seConfirm, 0.5);
            enqueueHeroAction(h, pa, pool[Number(btn.dataset.tidx)]);
          });
        });
        return;
      }

      if (battle.uiMode === 'magic' || battle.uiMode === 'skill') {
        const ids = battle.uiMode === 'magic' ? h.magicIds : h.cmdSkillIds;
        const list = ids.map((id) => db.abilities[id]).filter(Boolean);

        // Authentic FF6 Signature Mini-Games for Cyan (Bushido), Sabin (Blitz), Setzer (Slot)!
        if (battle.uiMode === 'skill' && window.FF6MiniGames && list.length) {
          const onPickSkill = (ab) => {
            playSe(db.audioSys.seConfirm, 0.55);
            const isAlly = ab.sys === 2 || ab.range === 1 || ab.range === 2 || ab.range === 6 || /차크라|스파이럴|미시디아/i.test(ab.ko);
            const defMulti = ab.range === 2 || ab.range === 4 || ab.range === 5 || ab.range === 12 || h.cmdKey === 'slot';
            if (defMulti || h.cmdKey === 'bushido' || h.cmdKey === 'slot') {
              enqueueHeroAction(h, { type: 'ability', abilityId: ab.id, targetSide: isAlly ? 'ally' : 'enemy', isMulti: defMulti, label: ab.ko }, defMulti ? null : pickRandomAlive(isAlly ? battle.party : battle.enemies));
            } else {
              enterTargetSelect({ type: 'ability', abilityId: ab.id, targetSide: isAlly ? 'ally' : 'enemy', isMulti: defMulti, canToggleMulti: false, label: ab.ko });
            }
          };
          if (h.cmdKey === 'bushido') {
            activeMiniGame = window.FF6MiniGames.mountBushido(subPanelEl, list, onPickSkill, () => playSe(db.audioSys.seCursor, 0.45));
            return;
          }
          if (h.cmdKey === 'blitz') {
            activeMiniGame = window.FF6MiniGames.mountBlitz(subPanelEl, list, onPickSkill, () => playSe(db.audioSys.seCursor, 0.45));
            return;
          }
          if (h.cmdKey === 'slot') {
            activeMiniGame = window.FF6MiniGames.mountSlot(subPanelEl, list, onPickSkill, () => playSe(db.audioSys.seConfirm, 0.45));
            return;
          }
        }

        subPanelEl.innerHTML = `<div class="fb-sub-grid">${list.map((ab) => {
          const effMp = F.calcEffectiveMpCost(ab.mp, h);
          const noMp = effMp > h.mp;
          const mpLbl = ab.mp > 0 ? (effMp !== ab.mp ? `MP ${effMp} (원${ab.mp})` : `MP ${ab.mp}`) : 'MP 0';
          return `<button class="fb-sub-btn" data-aid="${ab.id}" ${noMp ? 'disabled' : ''} type="button">
            <span>${esc(ab.ko)}${ab.vfx ? ' ✨' : ''}</span>
            <small>${mpLbl} · 위력 ${ab.power || '-'}</small>
          </button>`;
        }).join('')}</div>`;
        subPanelEl.querySelectorAll('[data-aid]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const ab = db.abilities[Number(btn.dataset.aid)];
            if (!ab) return;
            playSe(db.audioSys.seConfirm, 0.5);
            // Mog's 8 Dances & Gau's 252 Rages auto-trigger their authentic random pools immediately!
            if (ab.danceGroup > 0 || ab.type === 625) {
              enqueueHeroAction(h, {
                type: 'ability', abilityId: ab.id,
                targetSide: 'enemy', isMulti: true, label: `${ab.danceGroup > 0 ? '♪ ' : '🐾 '}${ab.ko}`,
              }, null);
              return;
            }
            const isAlly = ab.sys === 2 || ab.range === 1 || ab.range === 2 || ab.range === 6 ||
              /케알|레이즈|에스나|프로테스|셸|헤이스트|리플렉|리제네|플로트|리레이즈|투명|분신|차크라/i.test(ab.ko);
            const defMulti = ab.range === 2 || ab.range === 4 || ab.range === 5 || ab.range === 12 || ab.type === 603;
            const canToggle = (ab.type === 1 || ab.type === 2) && ![59, 60, 54, 55, 34, 35].includes(ab.id);
            enterTargetSelect({
              type: 'ability', abilityId: ab.id,
              targetSide: isAlly ? 'ally' : 'enemy',
              isMulti: defMulti, canToggleMulti: canToggle, label: ab.ko,
            });
          });
        });
        return;
      }

      if (battle.uiMode === 'esper') {
        subPanelEl.innerHTML = `<div class="fb-sub-grid">${db.espers.map((sp) => {
          const effMp = F.calcEffectiveMpCost(sp.mp, h);
          const noMp = effMp > h.mp;
          return `<button class="fb-sub-btn fb-esper-btn" data-aid="${sp.abilityId}" ${noMp ? 'disabled' : ''} type="button">
            <span>💎 ${esc(sp.ko)}${sp.vfx ? ' ✨' : ''}</span>
            <small>MP ${effMp}${effMp !== sp.mp ? ` (원${sp.mp})` : ''}</small>
          </button>`;
        }).join('')}</div>`;
        subPanelEl.querySelectorAll('[data-aid]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const ab = db.abilities[Number(btn.dataset.aid)];
            if (!ab) return;
            playSe(db.audioSys.seConfirm, 0.55);
            const isAlly = ab.sys === 2 || ab.range === 2 || /기린|유니콘|세라핌|카벙클|골렘|락슈미|피닉스|팬텀|펜릴/i.test(ab.ko);
            enqueueHeroAction(h, {
              type: 'esper', abilityId: ab.id,
              targetSide: isAlly ? 'ally' : 'enemy', isMulti: true, label: `소환: ${ab.ko}`,
            }, null);
          });
        });
        return;
      }

      if (battle.uiMode === 'item') {
        subPanelEl.innerHTML = `<div class="fb-sub-grid">${battle.inventory.filter((x) => x.qty > 0).map((slot) => `
          <button class="fb-sub-btn" data-iid="${slot.item.id}" type="button">
            <span>${esc(slot.item.ko)}</span>
            <small>×${slot.qty}</small>
          </button>
        `).join('')}</div>`;
        subPanelEl.querySelectorAll('[data-iid]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const inv = battle.inventory.find((x) => x.item.id === Number(btn.dataset.iid));
            if (!inv) return;
            playSe(db.audioSys.seConfirm, 0.5);
            const isAll = /메가엘릭서|Megalixir/i.test(inv.item.ko + inv.item.en);
            enterTargetSelect({
              type: 'item', item: inv.item, targetSide: 'ally',
              isMulti: isAll, canToggleMulti: false, label: inv.item.ko,
            });
          });
        });
        return;
      }

      if (battle.uiMode === 'throw') {
        const throwables = Object.values(db.weapons).filter((w) => w.throwable && w.atk > 0).sort((a, b) => b.atk - a.atk).slice(0, 16);
        subPanelEl.innerHTML = `<div class="fb-sub-grid">${throwables.map((w) => `
          <button class="fb-sub-btn" data-wid="${w.id}" type="button">
            <span>🗡 ${esc(w.ko)}</span>
            <small>ATK ${w.atk}</small>
          </button>
        `).join('')}</div>`;
        subPanelEl.querySelectorAll('[data-wid]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const w = db.weapons[Number(btn.dataset.wid)];
            if (!w) return;
            playSe(db.audioSys.seConfirm, 0.5);
            enterTargetSelect({ type: 'throw', weapon: w, targetSide: 'enemy', isMulti: false, canToggleMulti: false, label: `던지기(${w.ko})` });
          });
        });
      }
    }

    // Direct canvas click-to-target!
    canvas.addEventListener('click', (e) => {
      if (!battle || battle.uiMode !== 'target' || !battle.pendingAction || battle.activeHeroSlot < 0) return;
      const rect = canvas.getBoundingClientRect();
      const cx = ((e.clientX - rect.left) / rect.width) * 640;
      const cy = ((e.clientY - rect.top) / rect.height) * 360;
      const pa = battle.pendingAction;
      const h = battle.party[battle.activeHeroSlot];

      if (pa.isMulti) {
        playSe(db.audioSys.seConfirm, 0.5);
        enqueueHeroAction(h, pa, null);
        return;
      }
      const pool = pa.targetSide === 'enemy' ? battle.enemies : battle.party;
      let bestIdx = -1, bestDist = 90;
      pool.forEach((u, idx) => {
        if (pa.targetSide === 'enemy' && u.hp <= 0) return;
        const d = Math.hypot(u.x - cx, u.y - cy);
        if (d < bestDist) { bestDist = d; bestIdx = idx; }
      });
      if (bestIdx >= 0) {
        playSe(db.audioSys.seConfirm, 0.5);
        enqueueHeroAction(h, pa, pool[bestIdx]);
      }
    });

    // Wire toolbar controls
    document.getElementById('fbPresetSel').addEventListener('change', (e) => {
      config.formationId = Number(e.target.value);
      const fm = db.formations.find((x) => x.id === config.formationId);
      if (fm) {
        config.partyLv = Math.max(8, Math.min(99, (fm.lv || 15) + 4));
        document.getElementById('fbLvInp').value = String(config.partyLv);
      }
      startBattle();
    });

    document.getElementById('fbFormSearch').addEventListener('change', (e) => {
      const m = /^#(\d+)/.exec(e.target.value.trim());
      if (m) {
        config.formationId = Number(m[1]);
        const fm = db.formations.find((x) => x.id === config.formationId);
        if (fm) {
          config.partyLv = Math.max(8, Math.min(99, (fm.lv || 15) + 4));
          document.getElementById('fbLvInp').value = String(config.partyLv);
        }
        startBattle();
      }
    });

    document.getElementById('fbEncSel').addEventListener('change', (e) => { config.encounterType = e.target.value; startBattle(); });
    document.getElementById('fbLvInp').addEventListener('change', (e) => { config.partyLv = Math.max(1, Math.min(99, Number(e.target.value) || 25)); startBattle(); });
    document.getElementById('fbSpeedSel').addEventListener('change', (e) => { config.battleSpeed = Number(e.target.value); });
    document.getElementById('fbAtbModeSel').addEventListener('change', (e) => { config.atbMode = e.target.value; });
    document.getElementById('fbBgmChk').addEventListener('change', (e) => {
      bgmEnabled = e.target.checked;
      if (AU) AU.setBgmEnabled(bgmEnabled);
      if (bgmEnabled && battle) playBgm(battle.fm.bgm || db.audioSys.bgmNormal, true);
    });
    document.getElementById('fbSeChk').addEventListener('change', (e) => {
      soundEnabled = e.target.checked;
      if (AU) AU.setSeEnabled(soundEnabled);
    });
    document.getElementById('fbAutoChk').addEventListener('change', (e) => {
      config.autoBattle = e.target.checked;
      if (config.autoBattle && battle && battle.activeHeroSlot >= 0) {
        autoChooseForHero(battle.party[battle.activeHeroSlot]);
      }
    });
    document.getElementById('fbRestartBtn').addEventListener('click', startBattle);
    document.getElementById('fbPartyBtn').addEventListener('click', () => {
      if (partyDrawerEl.hidden) { renderPartyDrawer(); partyDrawerEl.hidden = false; }
      else partyDrawerEl.hidden = true;
    });

    // Full Authentic FF6 Keyboard Controls (Arrows, Z/Enter, X/Backspace, Tab/Q, Shift/A)
    function onBattleKeyDown(e) {
      if (!battle || battle.status !== 'fighting') return;
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      // Advance opening dialogue banner on Space/Enter
      if (battle.dialogueQueue && battle.dialogueQueue.length && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        showBanner(battle.dialogueQueue.shift(), 2.6);
        return;
      }

      if (battle.activeHeroSlot < 0) return;
      const h = battle.party[battle.activeHeroSlot];

      // Forward keys to active Bushido / Blitz / Slot mini-game first
      if (activeMiniGame) {
        if (activeMiniGame.onArrowKey && activeMiniGame.onArrowKey(e.key)) {
          e.preventDefault(); return;
        }
        if ((e.key === ' ' || e.key === 'Enter' || e.key.toLowerCase() === 'z') && activeMiniGame.onActionKey) {
          e.preventDefault(); activeMiniGame.onActionKey(); return;
        }
      }

      // Tab / Q: Cycle ready ATB hero
      if (e.key === 'Tab' || e.key.toLowerCase() === 'q') {
        if (battle.readyQueue.length > 1) {
          e.preventDefault();
          const curI = battle.readyQueue.indexOf(battle.activeHeroSlot);
          battle.activeHeroSlot = battle.readyQueue[(curI + 1) % battle.readyQueue.length];
          battle.uiMode = 'root'; battle.pendingAction = null;
          playSe(db.audioSys.seCursor, 0.45);
          renderCommandDeck();
        }
        return;
      }

      // Backspace / X: Cancel one menu level
      if (e.key === 'Backspace' || e.key.toLowerCase() === 'x') {
        if (battle.uiMode !== 'root') {
          e.preventDefault();
          playSe(db.audioSys.seCancel, 0.5);
          battle.uiMode = 'root'; battle.pendingAction = null;
          renderCommandDeck();
        }
        return;
      }

      // Target selection mode keyboard navigation
      if (battle.uiMode === 'target' && battle.pendingAction) {
        const pa = battle.pendingAction;
        const pool = pa.targetSide === 'enemy' ? battle.enemies : battle.party;
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const dir = e.key === 'ArrowDown' ? 1 : -1;
          for (let step = 0; step < pool.length; step++) {
            battle.selectedTargetIdx = (battle.selectedTargetIdx + dir + pool.length) % pool.length;
            if (pa.targetSide === 'ally' || pool[battle.selectedTargetIdx].hp > 0) break;
          }
          playSe(db.audioSys.seCursor, 0.45);
          renderSubMenu(h);
          return;
        }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          pa.targetSide = pa.targetSide === 'enemy' ? 'ally' : 'enemy';
          battle.selectedTargetIdx = 0;
          playSe(db.audioSys.seCursor, 0.45);
          renderSubMenu(h);
          return;
        }
        if ((e.key === 'Shift' || e.key.toLowerCase() === 'a') && pa.canToggleMulti) {
          e.preventDefault();
          pa.isMulti = !pa.isMulti;
          playSe(db.audioSys.seCursor, 0.45);
          renderSubMenu(h);
          return;
        }
        if (e.key === 'Enter' || e.key === ' ' || e.key.toLowerCase() === 'z') {
          e.preventDefault();
          playSe(db.audioSys.seConfirm, 0.5);
          enqueueHeroAction(h, pa, pa.isMulti ? null : pool[battle.selectedTargetIdx]);
          return;
        }
        return;
      }

      // Root main command menu navigation
      if (battle.uiMode === 'root') {
        const btns = [...mainCmdsEl.querySelectorAll('.fb-cmd-btn:not(:disabled)')];
        if (!btns.length) return;
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          selectedCmdIdx = (selectedCmdIdx + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length;
          btns.forEach((b, i) => b.classList.toggle('active', i === selectedCmdIdx));
          playSe(db.audioSys.seCursor, 0.45);
        } else if (e.key === 'Enter' || e.key === ' ' || e.key.toLowerCase() === 'z') {
          e.preventDefault();
          const targetBtn = btns[Math.min(selectedCmdIdx, btns.length - 1)];
          if (targetBtn) targetBtn.click();
        }
      }
    }
    document.addEventListener('keydown', onBattleKeyDown);

    activeCleanup = () => {
      disposed = true;
      clearMiniGame();
      document.removeEventListener('keydown', onBattleKeyDown);
      if (rafId) cancelAnimationFrame(rafId);
      rafId = null;
      battle = null;
    };

    if (opts && opts.openDrawer) {
      renderPartyDrawer();
      partyDrawerEl.hidden = false;
    }
    startBattle();
  }

  function close() {
    stopActiveSession();
    const backdrop = document.getElementById('battleSimBackdrop');
    if (backdrop) backdrop.hidden = true;
  }

  return { open, openFullBattle, close };
})();
