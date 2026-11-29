/**
 * Authentic FF5 Pixel Remaster Canvas 2D Battle Simulator (Original Logic Reproduction)
 * Uses window.FF5BattleEngine (recovered from libil2cpp.so ARM64):
 *   - Real ATBCalc: ((AGI - WT)/64 + 1) * EnemyCoeff * StatusMult * 30 * dt
 *   - Real ClacExecuteFF5 & CalcStatusGet* formulas with live formula breakdown
 *   - Real sc_ai_*.json MonsterAiVm (Goblin, Gilgamesh, Exdeath, Omega, Shinryu, Magic Pot)
 *   - Dual mode: Quick Preview (single showcase) <-> Full Active/Wait ATB Battle with 4-Party Command Bar
 *   - Authentic FF5 extracted effect PNGs blended additively + pixel particles + 16-bit synth SFX
 */
(() => {
  const W = 512;
  const H = 288;
  const STAGE_H = 204;

  const ATTR_COLORS = {
    none: ["#dce8ff", "#7fa8ff", "#ffffff"],
    fire: ["#ff4e1a", "#ffae2b", "#fff3a6"],
    ice: ["#2bbdff", "#8ef2ff", "#ffffff"],
    thunder: ["#ffd92e", "#fff799", "#8ec8ff"],
    earth: ["#a86832", "#e0a960", "#ffe1a8"],
    water: ["#1e7bff", "#5cd4ff", "#d4f5ff"],
    poison: ["#9638ff", "#d475ff", "#82ff96"],
    holy: ["#fff6c2", "#ffd966", "#ffffff"],
    wind: ["#36e07f", "#9bffc4", "#e3fff0"],
  };

  class RetroSfx {
    constructor() {
      this.ctx = null;
      this.enabled = true;
    }
    ensure() {
      if (!this.enabled) return null;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    tone(freq, dur, type = "square", gain = 0.075, endFreq = null, delay = 0) {
      const ctx = this.ensure();
      if (!ctx) return;
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
      g.gain.setValueAtTime(gain, t0);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }
    noise(dur, gain = 0.065, delay = 0) {
      const ctx = this.ensure();
      if (!ctx) return;
      const t0 = ctx.currentTime + delay;
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      src.connect(g);
      g.connect(ctx.destination);
      src.start(t0);
    }
    playAtbReady() {
      this.tone(880, 0.06, "square", 0.045, 1174, 0);
      this.tone(1318, 0.08, "square", 0.045, 1760, 0.055);
    }
    playCast(kind) {
      if (kind === "summon") {
        [330, 440, 554, 659, 880].forEach((f, i) => this.tone(f, 0.13, "triangle", 0.055, f * 1.15, i * 0.05));
      } else if (kind === "heal" || kind === "buff") {
        [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.11, "sine", 0.055, f * 1.05, i * 0.045));
      } else {
        [440, 587, 740].forEach((f, i) => this.tone(f, 0.08, "square", 0.04, f * 1.2, i * 0.04));
      }
    }
    playImpact(style, isHeal) {
      if (isHeal) {
        [659, 880, 1174, 1568].forEach((f, i) => this.tone(f, 0.14, "triangle", 0.06, f, i * 0.05));
        return;
      }
      if (style === "thunder") {
        this.noise(0.18, 0.08);
        this.tone(920, 0.22, "sawtooth", 0.065, 110);
      } else if (style === "ice") {
        [1400, 1760, 1180, 2093].forEach((f, i) => this.tone(f, 0.08, "triangle", 0.055, f * 0.7, i * 0.035));
      } else if (style === "fire" || style === "earth" || style === "summon") {
        this.noise(0.3, 0.08);
        this.tone(180, 0.32, "sawtooth", 0.075, 45);
      } else if (style === "holy") {
        [880, 1318, 1760, 2637].forEach((f, i) => this.tone(f, 0.2, "sine", 0.055, f * 1.1, i * 0.04));
      } else {
        this.noise(0.09, 0.075);
        this.tone(320, 0.11, "square", 0.065, 90);
      }
    }
    playReflect() {
      this.tone(1046, 0.09, "triangle", 0.065, 1975, 0);
      this.tone(1568, 0.11, "triangle", 0.055, 880, 0.065);
    }
    playVictory() {
      [523, 523, 523, 523, 415, 466, 523, 466, 523].forEach((f, i) =>
        this.tone(f, i === 8 ? 0.32 : 0.11, "square", 0.055, f, i * 0.115)
      );
    }
  }

  class FF5BattleSimulator {
    constructor(catalog, jobsById) {
      this.catalog = catalog;
      this.jobsById = jobsById;
      this.simData = catalog.battle_sim || { backgrounds: [], party: [], monsters: [], fx_sprites: {}, sword_sprite: "" };
      this.abilitiesById = new Map();
      (catalog.entries || []).forEach((e) => {
        if (e.kind === "ability" && !this.abilitiesById.has(e.id)) this.abilitiesById.set(e.id, e);
      });

      this.sfx = new RetroSfx();
      this.imgCache = new Map();
      this.rafId = 0;
      this.lastTs = 0;

      // Config
      this.skill = null;
      this.mode = "preview"; // preview | live
      this.atbMode = "wait"; // wait | active
      this.bgId = this.simData.backgrounds[0]?.id || "BG_FF5_01";
      this.monsterId = this.simData.monsters[0]?.id || 1;
      this.elemMode = "auto";
      this.reflectOn = false;
      this.speedMult = 1;

      // Live Battle State
      this.units = { party: [], enemies: [] };
      this.actionQueue = [];
      this.activeAction = null;
      this.readyPlayerQueue = [];
      this.battleResult = null; // null | victory | defeat
      this.bannerText = "";
      this.particles = [];
      this.fxOverlays = [];
      this.popups = [];
      this.shakeTime = 0;
      this.flashAlpha = 0;
      this.flashColor = "#ffffff";
      this.dimAlpha = 0;
      this.logs = [];

      this.bindDom();
    }

    bindDom() {
      this.backdrop = document.getElementById("battleSimBackdrop");
      this.canvas = document.getElementById("battleSimCanvas");
      this.ctx = this.canvas.getContext("2d");
      this.ctx.imageSmoothingEnabled = false;
      this.titleEl = document.getElementById("simSkillTitle");
      this.subEl = document.getElementById("simSkillSub");
      this.logEl = document.getElementById("simLogBox");

      this.selMonster = document.getElementById("simMonsterSelect");
      this.selBg = document.getElementById("simBgSelect");
      this.selElem = document.getElementById("simElemSelect");
      this.chkReflect = document.getElementById("simReflectCheck");
      this.btnReplay = document.getElementById("simReplayBtn");
      this.btnMode = document.getElementById("simModeBtn");
      this.btnAtbMode = document.getElementById("simAtbModeBtn");
      this.btnSpeed = document.getElementById("simSpeedBtn");
      this.btnSfx = document.getElementById("simSfxBtn");
      this.btnClose = document.getElementById("simCloseBtn");
      this.cmdBar = document.getElementById("simCommandBar");
      this.cmdActorEl = document.getElementById("simCmdActor");
      this.cmdBtnsEl = document.getElementById("simCmdButtons");

      this.selMonster.innerHTML = this.simData.monsters
        .map((m) => `<option value="${m.id}">${m.ko} (${m.en}) · Lv.${m.lv} HP ${m.hp.toLocaleString()}${m.count > 1 ? ` ×${m.count}` : ""}</option>`)
        .join("");
      this.selBg.innerHTML = this.simData.backgrounds
        .map((b) => `<option value="${b.id}">${b.label}</option>`)
        .join("");

      this.selMonster.addEventListener("change", () => {
        this.monsterId = Number(this.selMonster.value);
        const m = this.getMonsterPreset();
        if (m && m.default_bg) {
          this.bgId = m.default_bg;
          this.selBg.value = this.bgId;
        }
        this.startBattle();
      });
      this.selBg.addEventListener("change", () => {
        this.bgId = this.selBg.value;
      });
      this.selElem.addEventListener("change", () => {
        this.elemMode = this.selElem.value;
        if (this.mode === "preview") this.startBattle();
      });
      this.chkReflect.addEventListener("change", () => {
        this.reflectOn = this.chkReflect.checked;
        this.units.enemies.forEach((en) => {
          if (this.reflectOn) en.statuses.add("reflect");
          else en.statuses.delete("reflect");
        });
        if (this.mode === "preview") this.startBattle();
      });
      this.btnReplay.addEventListener("click", () => this.startBattle());
      this.btnMode.addEventListener("click", () => {
        this.mode = this.mode === "preview" ? "live" : "preview";
        this.syncModeButtons();
        this.startBattle();
      });
      this.btnAtbMode.addEventListener("click", () => {
        this.atbMode = this.atbMode === "wait" ? "active" : "wait";
        this.syncModeButtons();
      });
      this.btnSpeed.addEventListener("click", () => {
        this.speedMult = this.speedMult === 1 ? 2 : 1;
        this.btnSpeed.textContent = `배속 ${this.speedMult}x`;
      });
      this.btnSfx.addEventListener("click", () => {
        this.sfx.enabled = !this.sfx.enabled;
        this.btnSfx.textContent = this.sfx.enabled ? "🔊 SFX ON" : "🔇 SFX OFF";
      });
      this.btnClose.addEventListener("click", () => this.close());
      this.backdrop.addEventListener("click", (ev) => {
        if (ev.target === this.backdrop) this.close();
      });
      document.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape" && !this.backdrop.classList.contains("hidden")) this.close();
      });
    }

    syncModeButtons() {
      this.btnMode.textContent = this.mode === "live" ? "⚔ 실전 ATB 전투 중" : "⚔ 실전 ATB 전투 전환";
      this.btnMode.classList.toggle("live-active", this.mode === "live");
      this.btnAtbMode.textContent = `ATB: ${this.atbMode.toUpperCase()}`;
      this.btnAtbMode.classList.toggle("hidden", this.mode !== "live");
      this.cmdBar.classList.toggle("hidden", this.mode !== "live");
    }

    loadImg(src) {
      if (!src) return null;
      if (this.imgCache.has(src)) return this.imgCache.get(src);
      const img = new Image();
      img.src = src;
      this.imgCache.set(src, img);
      return img;
    }

    getMonsterPreset() {
      return this.simData.monsters.find((m) => m.id === this.monsterId) || this.simData.monsters[0];
    }

    getBgPreset() {
      return this.simData.backgrounds.find((b) => b.id === this.bgId) || this.simData.backgrounds[0];
    }

    classifyVisualProfile(skill, caster) {
      const name = `${skill.ko} ${skill.en}`.toLowerCase();
      const desc = `${skill.desc_ko || ""} ${skill.desc_en || ""}`.toLowerCase();
      const cat = skill.category;
      const prog = (skill.process_prog || "").toUpperCase();
      const isHeal =
        prog === "HEAL" ||
        prog === "CURE_DEAD" ||
        /케알|cure|cura|curaga|레이즈|raise|arise|에스나|포션|엘릭서|화이트 윈드|차크라|치유|소생/.test(name);
      const isBuff =
        !isHeal &&
        (["SET_STATUS_C", "FORCE_SET_STATUS", "CURE_STATUS"].includes(prog) ||
          /프로테스|셸|리플렉|블링크|헤이스트|리제네|레비테트|퀵|분신|노래|배리어|마이티|수비/.test(name) ||
          skill.is_passive ||
          (/아군|자신/.test(skill.range_ko) && !/피해|데미지/.test(desc)));
      const isAll = /전체|all|everyone/.test(skill.range_ko) || /전체/.test(desc) || cat === "summon" || cat === "summon_act" || cat === "song";
      const isJump = /점프|jump/.test(name);
      const isRapid = /난사|rapid fire/.test(name);
      const isCoin = /동전|zeninage/.test(name);
      const isThrow = /던지기|throw/.test(name) && !isCoin;
      const isSpellblade = cat === "spellblade";
      const isSummon = cat === "summon" || cat === "summon_act";
      const isPhysical =
        isJump || isRapid || isCoin || isThrow || isSpellblade || /공격|발차기|칼등치기|발도술|약탈|용검|고블린 펀치|검무|조준|격투|이도류/.test(name);

      let fxStyle = skill.attr?.code && skill.attr.code !== "none" ? skill.attr.code : "none";
      if (isHeal) fxStyle = "heal";
      else if (isBuff) fxStyle = "buff";
      else if (isSummon) fxStyle = "summon";
      else if (isJump) fxStyle = "jump";
      else if (isRapid) fxStyle = "rapid";
      else if (isCoin) fxStyle = "coin";
      else if (isThrow) fxStyle = "throw";
      else if (isSpellblade) fxStyle = "spellblade";
      else if (cat === "dance") fxStyle = "dance";
      else if (cat === "song") fxStyle = "song";
      else if (fxStyle === "none" && /플레어|메테오|바하무트|기가|알마게스트|파동/.test(name)) fxStyle = "fire";
      else if (fxStyle === "none" && /아쿠아|타이달|리바이어선/.test(name)) fxStyle = "water";
      else if (fxStyle === "none" && /홀리|레퀴엠/.test(name)) fxStyle = "holy";
      else if (fxStyle === "none" && /데스|데존|그라비|블랙홀|슬로우|스톱|올드|미사일/.test(name)) fxStyle = "dark";
      else if (fxStyle === "none" && isPhysical) fxStyle = "slash";

      const targetSide = caster.isEnemy
        ? isHeal || isBuff
          ? "enemies"
          : "party"
        : isHeal || isBuff
          ? "party"
          : "enemies";

      return {
        targetSide,
        isHeal,
        isBuff,
        isAll,
        isJump,
        isRapid,
        isCoin,
        isThrow,
        isSpellblade,
        isSummon,
        isPhysical,
        fxStyle,
        multiHits: isRapid ? 4 : Math.max(1, Math.min(4, skill.hits || 1)),
        canReflect: !isPhysical && !isSummon && !skill.is_passive && !isJump && !isCoin && !isThrow,
      };
    }

    open(skillEntry) {
      this.skill = skillEntry;
      this.mode = "preview";
      this.syncModeButtons();
      this.selMonster.value = String(this.monsterId);
      this.selBg.value = this.bgId;
      this.selElem.value = this.elemMode;
      this.chkReflect.checked = this.reflectOn;

      const job = this.jobsById.get(skillEntry.job_id);
      this.titleEl.textContent = `${skillEntry.ko} (${skillEntry.en})`;
      this.subEl.textContent = `#${skillEntry.id} · ${skillEntry.category_ko}${job ? ` · ${job.ko}` : ""} · prog=${skillEntry.process_prog || "None"} · MP ${skillEntry.mp} · 위력 ${skillEntry.power} · ${skillEntry.attr?.ko || "무속성"}`;

      this.backdrop.classList.remove("hidden");
      this.startBattle();
      if (!this.rafId) {
        this.lastTs = performance.now();
        const loop = (now) => {
          const dt = Math.min(0.05, (now - this.lastTs) / 1000) * this.speedMult;
          this.lastTs = now;
          this.update(dt);
          this.render();
          this.rafId = requestAnimationFrame(loop);
        };
        this.rafId = requestAnimationFrame(loop);
      }
    }

    close() {
      this.backdrop.classList.add("hidden");
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    }

    buildUnits() {
      const e = this.skill;
      const mainJob = this.jobsById.get(e.job_id) || this.jobsById.get(1);
      const casterSprites = mainJob?.sprites || this.simData.party[0]?.poses || {};
      const partySpecs = [
        { name: "바츠", jobId: mainJob?.id || 1, str: (mainJob?.str || 24) + 4, agi: (mainJob?.agi || 24) + 1, mag: (mainJob?.mag || 24) + 1, wt: 4, row: "front", hp: 2840, mp: 320, weap: 78 },
        { name: "레나", jobId: 5, str: 18, agi: 27, mag: 53, wt: 2, row: "back", hp: 2210, mp: 420, weap: 38 },
        { name: "가라프", jobId: 7, str: 50, agi: 25, mag: 10, wt: 10, row: "front", hp: 3320, mp: 140, weap: 88 },
        { name: "파리스", jobId: 6, str: 18, agi: 27, mag: 57, wt: 3, row: "back", hp: 2450, mp: 390, weap: 45 },
      ];
      const baseCoords = [
        { x: 374, y: 76 },
        { x: 390, y: 110 },
        { x: 406, y: 144 },
        { x: 422, y: 178 },
      ];

      const isHealPreview = this.mode === "preview" && /HEAL|CURE_DEAD/.test(e.process_prog || "") || /케알|포션|엘릭서|화이트 윈드|차크라/.test(e.ko);
      const party = partySpecs.map((sp, idx) => {
        const p = this.simData.party[idx] || { poses: {} };
        const rowOffset = sp.row === "back" ? 18 : 0;
        return {
          idx,
          isEnemy: false,
          isBoss: false,
          name: idx === 0 && mainJob ? `${sp.name}(${mainJob.ko})` : sp.name,
          shortName: sp.name,
          lv: 42,
          jobId: sp.jobId,
          str: sp.str,
          agi: sp.agi,
          agility: sp.agi,
          mag: sp.mag,
          weight: sp.wt,
          weaponAtk: sp.weap,
          defense: 24,
          mdef: 20,
          row: sp.row,
          x: baseCoords[idx].x + rowOffset,
          y: baseCoords[idx].y,
          baseX: baseCoords[idx].x,
          baseY: baseCoords[idx].y,
          hp: isHealPreview ? Math.floor(sp.hp * 0.45) : sp.hp,
          maxHp: sp.hp,
          mp: sp.mp,
          maxMp: sp.mp,
          atb: this.mode === "preview" ? (idx === 0 && e.category !== "enemy" ? 15 : 42 + idx * 10) : Math.random() * 50,
          poses: idx === 0 ? casterSprites : p.poses,
          pose: "Default_00",
          statuses: new Set(),
          defending: false,
          hurtTimer: 0,
          jumpY: 0,
          attrResist: {},
        };
      });

      const m = this.getMonsterPreset();
      const cnt = m.count || 1;
      const enemyCoords =
        cnt === 3
          ? [
              { x: 92, y: 90 },
              { x: 148, y: 124 },
              { x: 92, y: 160 },
            ]
          : [{ x: 124, y: 126 }];

      const enemies = enemyCoords.map((pos, idx) => {
        const st = new Set();
        if (this.reflectOn) st.add("reflect");
        return {
          idx,
          isEnemy: true,
          isBoss: !!m.is_boss,
          name: cnt > 1 ? `${m.ko} ${String.fromCharCode(65 + idx)}` : m.ko,
          baseName: m.ko,
          lv: m.lv,
          hp: m.hp,
          maxHp: m.hp,
          mp: m.mp || 999,
          exp: m.exp || 0,
          abp: m.abp || 5,
          str: m.str || 35,
          agi: m.agi || 25,
          agility: m.agi || 25,
          mag: m.mag || 30,
          weight: m.weight || 0,
          weaponAtk: Math.max(25, (m.str || 30) * 2),
          defense: m.defense || 10,
          mdef: m.mdef || 10,
          attrResist: m.attr_resist || {},
          row: "front",
          x: pos.x,
          y: pos.y,
          baseX: pos.x,
          baseY: pos.y,
          src: m.src,
          statuses: st,
          defending: false,
          hurtTimer: 0,
          castFlash: 0,
          atb: this.mode === "preview" ? (idx === 0 && e.category === "enemy" ? 15 : 25) : Math.random() * 45,
          ai: new window.FF5BattleEngine.MonsterAiVm(m.ai_script, this.abilitiesById),
        };
      });

      // Preload images
      party.forEach((u) => Object.values(u.poses || {}).forEach((s) => this.loadImg(s)));
      enemies.forEach((u) => this.loadImg(u.src));
      this.loadImg(this.getBgPreset()?.src);
      this.loadImg(this.simData.sword_sprite);
      Object.values(this.simData.fx_sprites || {}).forEach((s) => this.loadImg(s));

      this.units = { party, enemies };
    }

    startBattle() {
      if (!this.skill) return;
      this.buildUnits();
      this.actionQueue = [];
      this.activeAction = null;
      this.readyPlayerQueue = [];
      this.battleResult = null;
      this.bannerText = "";
      this.particles = [];
      this.fxOverlays = [];
      this.popups = [];
      this.shakeTime = 0;
      this.flashAlpha = 0;
      this.dimAlpha = 0;
      this.logs = [];

      const m = this.getMonsterPreset();
      const resistSummary = Object.entries(m.attr_resist || {})
        .map(([aid, tid]) => {
          const an = this.catalog.attributes.find((a) => a.id === Number(aid))?.ko || `#${aid}`;
          const tn = { 1: "약점", 2: "반감", 3: "무효", 4: "흡수" }[tid] || tid;
          return `${an}:${tn}`;
        })
        .join(", ");

      this.pushLog(
        `[개시] ${this.mode === "live" ? `원작 실전 ATB(${this.atbMode.toUpperCase()})` : "즉시 미리보기"} · 적=${m.ko}(Lv.${m.lv}, AI=${m.ai_name || "기본"})${resistSummary ? ` · 내성[${resistSummary}]` : ""}`
      );

      if (this.mode === "preview") {
        // Queue the selected skill immediately after rapid ATB charge
        const caster = this.skill.category === "enemy" ? this.units.enemies[0] : this.units.party[0];
        this.previewCaster = caster;
        this.previewQueued = false;
      } else {
        this.renderCommandBar();
      }
    }

    pushLog(msg) {
      this.logs.push(msg);
      if (this.logs.length > 7) this.logs.shift();
      this.logEl.innerHTML = this.logs.map((l) => `<div>${l}</div>`).join("");
    }

    getActiveMenuPlayer() {
      while (this.readyPlayerQueue.length > 0 && this.readyPlayerQueue[0].hp <= 0) {
        this.readyPlayerQueue.shift();
      }
      return this.readyPlayerQueue[0] || null;
    }

    renderCommandBar() {
      if (this.mode !== "live") return;
      if (this.battleResult) {
        this.cmdActorEl.textContent = this.battleResult === "victory" ? "🏆 VICTORY!" : "💀 전멸";
        this.cmdBtnsEl.innerHTML = `<button class="sim-primary-btn" id="simRematchBtn">⚔ 다시 전투</button>`;
        const rb = document.getElementById("simRematchBtn");
        if (rb) rb.addEventListener("click", () => this.startBattle());
        return;
      }
      const pc = this.getActiveMenuPlayer();
      if (!pc) {
        this.cmdActorEl.textContent = "ATB 충전 대기 중...";
        this.cmdBtnsEl.innerHTML = `<span class="sim-cmd-wait">아군 ATB가 100%에 도달하면 커맨드 창이 활성화됩니다.</span>`;
        return;
      }
      this.cmdActorEl.textContent = `▶ ${pc.name} (${pc.row === "front" ? "전열" : "후열"}) 커맨드 선택`;
      const curaga = this.abilitiesById.get(120) || { id: 120, ko: "케알가", en: "Curaga", category: "white", category_ko: "백마법", power: 185, mp: 27, accuracy: 100, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "아군 단일/전체", process_prog: "HEAL", pierce_reflect: false, boss_immune: false, conditions: [] };
      const haste = this.abilitiesById.get(148) || { id: 148, ko: "헤이스트", en: "Haste", category: "time", category_ko: "시공마법", power: 0, mp: 5, accuracy: 100, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "아군 단일", process_prog: "HASTE_SLOW", pierce_reflect: false, boss_immune: false, conditions: [{ ko: "헤이스트", en: "Haste" }] };
      const attack = { id: 1, ko: "공격", en: "Attack", category: "job_ability", category_ko: "물리", power: pc.weaponAtk, mp: 0, accuracy: 99, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "적 단일", process_prog: "None", pierce_reflect: true, boss_immune: false, conditions: [] };

      const btns = [
        { key: "featured", label: `★ ${this.skill.ko}${this.skill.mp ? ` (MP ${this.skill.mp})` : ""}`, primary: true, fn: () => this.issuePlayerCommand(pc, this.skill) },
        { key: "atk", label: "⚔ 공격", fn: () => this.issuePlayerCommand(pc, attack) },
        { key: "heal", label: `✚ 케알가(전체)`, fn: () => this.issuePlayerCommand(pc, { ...curaga, range_ko: "아군 전체" }) },
        { key: "haste", label: "⚡ 헤이스트", fn: () => this.issuePlayerCommand(pc, haste) },
        { key: "def", label: "🛡 방어", fn: () => this.issueDefend(pc) },
        { key: "row", label: `⇄ 열 변경(${pc.row === "front" ? "→후열" : "→전열"})`, fn: () => this.issueRowToggle(pc) },
      ];
      this.cmdBtnsEl.innerHTML = btns
        .map((b) => `<button type="button" class="${b.primary ? "sim-primary-btn" : "ghost-btn"}" data-cmd="${b.key}">${b.label}</button>`)
        .join("");
      btns.forEach((b) => {
        const el = this.cmdBtnsEl.querySelector(`[data-cmd="${b.key}"]`);
        if (el) el.addEventListener("click", b.fn);
      });
    }

    issueDefend(pc) {
      pc.defending = true;
      pc.atb = 0;
      this.readyPlayerQueue.shift();
      this.pushLog(`[방어] ${pc.name} 방어 태세 (피격 물리 데미지 50% 경감)`);
      this.renderCommandBar();
    }

    issueRowToggle(pc) {
      pc.row = pc.row === "front" ? "back" : "front";
      pc.x = pc.baseX + (pc.row === "back" ? 18 : 0);
      pc.atb = 0;
      this.readyPlayerQueue.shift();
      this.pushLog(`[열 변경] ${pc.name} → ${pc.row === "front" ? "전열" : "후열 (근접 공격/피격 50%)"}`);
      this.renderCommandBar();
    }

    issuePlayerCommand(pc, skill) {
      if (pc.mp < (skill.mp || 0)) {
        this.pushLog(`[MP 부족] ${pc.name} MP(${pc.mp}) < 필요 MP(${skill.mp})`);
        return;
      }
      pc.defending = false;
      pc.atb = 0;
      this.readyPlayerQueue.shift();
      this.enqueueAction(pc, skill, false);
      this.renderCommandBar();
    }

    enqueueAction(caster, skill, isCounter = false) {
      const profile = this.classifyVisualProfile(skill, caster);
      this.actionQueue.push({
        caster,
        skill,
        profile,
        isCounter,
        phase: "step",
        t: 0,
        reflected: false,
        hitDone: 0,
      });
    }

    getActionTargets(act) {
      const p = act.profile;
      const aliveParty = this.units.party.filter((u) => u.hp > 0);
      const aliveEnemies = this.units.enemies.filter((u) => u.hp > 0);
      if (act.reflected) {
        return act.caster.isEnemy ? aliveEnemies.slice(0, 1) : [act.caster.hp > 0 ? act.caster : aliveParty[0]].filter(Boolean);
      }
      const side = p.targetSide === "party" ? aliveParty : aliveEnemies;
      if (side.length === 0) return [];
      if (p.isAll) return side;
      if (act.caster.isEnemy && p.targetSide === "party") {
        // Enemy picks random alive player (ENEMY_TARGET_RATE_1..4 = 25% each)
        return [side[Math.floor(Math.random() * side.length)]];
      }
      return [side[0]];
    }

    spawnRealFx(targets, style) {
      const attrCode = this.activeAction?.skill?.attr?.code || "none";
      const pal = ATTR_COLORS[attrCode] || ATTR_COLORS.none;
      const fxSprites = this.simData.fx_sprites || {};

      // Choose authentic FF5 PNG texture overlay
      const fxKey =
        style === "fire" || style === "summon"
          ? "explosion"
          : style === "ice"
            ? "ice"
            : style === "thunder"
              ? "thunder"
              : style === "holy"
                ? "holy"
                : style === "water"
                  ? "water"
                  : style === "earth"
                    ? "crack"
                    : style === "wind"
                      ? "wind"
                      : style === "poison" || style === "dark"
                        ? "bubble"
                        : style === "heal" || style === "buff"
                          ? "star"
                          : "slash";
      const fxSrc = fxSprites[fxKey] || fxSprites.flash;

      for (const tg of targets) {
        const cx = tg.x;
        const cy = tg.y - 6;
        if (fxSrc) {
          this.fxOverlays.push({
            src: fxSrc,
            x: cx,
            y: cy,
            size: style === "summon" ? 136 : style === "holy" || style === "thunder" ? 96 : 74,
            rot: (Math.random() - 0.5) * 0.5,
            life: 0.48,
            maxLife: 0.48,
          });
        }
        if (style === "thunder") {
          for (let b = 0; b < 3; b++) {
            const pts = [];
            let px = cx + (b - 1) * 14;
            for (let y = 0; y <= cy + 20; y += 14) pts.push([px + (Math.random() - 0.5) * 18, y]);
            this.particles.push({ kind: "bolt", pts, color: b === 1 ? "#ffffff" : "#ffe65c", life: 0.32, maxLife: 0.32 });
          }
          this.flashColor = "#fff8b8";
          this.flashAlpha = 0.38;
          this.shakeTime = 0.2;
        } else if (style === "holy") {
          this.particles.push({ kind: "pillar", x: cx, y: cy + 24, w: 30, color: "#fff9d4", life: 0.5, maxLife: 0.5 });
          this.flashColor = "#fffce0";
          this.flashAlpha = 0.4;
        } else if (style === "fire" || style === "summon" || style === "earth") {
          this.particles.push({ kind: "ring", x: cx, y: cy, r: 8, maxR: style === "summon" ? 86 : 48, color: pal[1], life: 0.42, maxLife: 0.42 });
          this.flashColor = pal[1];
          this.flashAlpha = style === "summon" ? 0.5 : 0.24;
          this.shakeTime = style === "summon" || style === "earth" ? 0.4 : 0.2;
        } else if (style === "heal" || style === "buff") {
          const col = style === "heal" ? "#68ffab" : "#7ad8ff";
          this.particles.push({ kind: "ring", x: cx, y: cy, r: 8, maxR: 38, color: col, life: 0.45, maxLife: 0.45 });
        } else {
          this.particles.push({ kind: "slash", x: cx, y: cy, color: pal[1], life: 0.28, maxLife: 0.28 });
          this.shakeTime = 0.14;
        }
        // Accent pixel sparks
        for (let i = 0; i < 16; i++) {
          const ang = (Math.PI * 2 * i) / 16 + Math.random() * 0.2;
          const spd = 45 + Math.random() * 90;
          this.particles.push({
            kind: "orb",
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: style === "heal" || style === "buff" ? -45 - Math.random() * 70 : Math.sin(ang) * spd,
            size: 3 + Math.random() * 3,
            color: pal[i % pal.length],
            life: 0.45 + Math.random() * 0.2,
            maxLife: 0.65,
          });
        }
      }
    }

    executeHit(act, hitIndex) {
      const p = act.profile;
      const allTgs = this.getActionTargets(act);
      if (allTgs.length === 0) return;
      const tgs = p.isRapid ? [allTgs[hitIndex % allTgs.length]] : allTgs;

      this.sfx.playImpact(p.fxStyle, p.isHeal || p.isBuff);
      this.spawnRealFx(tgs, p.fxStyle);

      for (const tg of tgs) {
        const res = window.FF5BattleEngine.resolveAction(act.caster, tg, act.skill, {
          isAll: p.isAll,
          elemOverride: this.elemMode,
        });

        if (res.kind === "heal" || res.kind === "absorb") {
          tg.hp = Math.min(tg.maxHp, tg.hp + res.value);
        } else if (res.kind === "buff") {
          if (res.statusKey) tg.statuses.add(res.statusKey);
        } else if (res.kind === "dmg" || res.kind === "crit" || res.kind === "drain") {
          tg.hp = Math.max(0, tg.hp - res.value);
          tg.hurtTimer = 0.4;
          if (res.drainHeal && act.caster.hp > 0) {
            act.caster.hp = Math.min(act.caster.maxHp, act.caster.hp + res.drainHeal);
          }
          // Live mode: Monster AI Counter check (DamagedCounterAct / CounterAct)!
          if (this.mode === "live" && tg.isEnemy && tg.hp > 0 && !act.isCounter && hitIndex === 0 && tg.ai) {
            const counterSkill = tg.ai.maybeCounter();
            if (counterSkill) {
              this.pushLog(`[AI 반격] ${tg.name} 카운터 발동 → 『${counterSkill.ko}』!`);
              this.enqueueAction(tg, counterSkill, true);
            }
          }
        }

        const color =
          res.kind === "heal" || res.kind === "absorb"
            ? "#6bff9e"
            : res.kind === "crit"
              ? "#ffe066"
              : res.kind === "buff"
                ? "#7ee8ff"
                : res.kind === "immune"
                  ? "#b8c7e8"
                  : "#ffffff";

        this.popups.push({
          text: res.label,
          sub: res.condLabel || "",
          x: tg.x + (hitIndex % 2 === 0 ? -4 : 8),
          y: tg.y - 24 - hitIndex * 11,
          vy: -42,
          color,
          life: 1.35,
          maxLife: 1.35,
        });

        if (hitIndex === 0) {
          this.pushLog(`[공식] ${tg.name}: ${res.formula}${act.reflected ? " [리플렉 반사!]" : ""}`);
        }
      }
    }

    checkBattleEnd() {
      if (this.mode !== "live" || this.battleResult) return;
      const aliveEnemies = this.units.enemies.filter((e) => e.hp > 0);
      const aliveParty = this.units.party.filter((p) => p.hp > 0);
      if (aliveEnemies.length === 0) {
        this.battleResult = "victory";
        this.units.party.forEach((p) => {
          if (p.hp > 0) p.pose = "Win_00";
        });
        this.sfx.playVictory();
        const totExp = this.units.enemies.reduce((a, b) => a + (b.exp || 0), 0);
        const totAbp = this.units.enemies[0]?.abp || 5;
        this.pushLog(`[승리!] EXP +${totExp.toLocaleString()} · ABP +${totAbp} 획득!`);
        this.renderCommandBar();
      } else if (aliveParty.length === 0) {
        this.battleResult = "defeat";
        this.pushLog(`[전멸] 파티가 전멸했습니다.`);
        this.renderCommandBar();
      }
    }

    update(dt) {
      if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.9);

      [...this.units.party, ...this.units.enemies].forEach((u) => {
        if (u.hurtTimer > 0) u.hurtTimer = Math.max(0, u.hurtTimer - dt);
        if (u.castFlash > 0) u.castFlash = Math.max(0, u.castFlash - dt);
      });

      this.particles = this.particles.filter((pt) => {
        pt.life -= dt;
        if (pt.life <= 0) return false;
        if (pt.vx !== undefined) pt.x += pt.vx * dt;
        if (pt.vy !== undefined) pt.y += pt.vy * dt;
        return true;
      });
      this.fxOverlays = this.fxOverlays.filter((fx) => {
        fx.life -= dt;
        return fx.life > 0;
      });
      this.popups = this.popups.filter((pp) => {
        pp.life -= dt;
        if (pp.life <= 0) return false;
        if (pp.life > pp.maxLife - 0.25) {
          pp.y += pp.vy * dt;
          pp.vy += 150 * dt;
        }
        return true;
      });

      // 1. Advance ATB when no action is currently animating
      const waitPaused = this.mode === "live" && this.atbMode === "wait" && this.readyPlayerQueue.length > 0;
      if (!this.activeAction && !this.battleResult) {
        if (this.actionQueue.length > 0) {
          this.activeAction = this.actionQueue.shift();
          const c = this.activeAction.caster;
          if (!c.isEnemy) {
            c.mp = Math.max(0, c.mp - (this.activeAction.skill.mp || 0));
            c.pose = "Ready_00";
          }
          this.bannerText = `${this.activeAction.isCounter ? "[반격] " : ""}${this.activeAction.skill.ko}`;
          this.sfx.playAtbReady();
          this.pushLog(`[시전] ${c.name} → 『${this.activeAction.skill.ko}』`);
        } else if (this.mode === "preview") {
          if (!this.previewQueued && this.previewCaster) {
            this.previewCaster.atb = Math.min(100, this.previewCaster.atb + window.FF5BattleEngine.calcAtbDelta(this.previewCaster, dt, 260));
            if (this.previewCaster.atb >= 100) {
              this.previewQueued = true;
              this.enqueueAction(this.previewCaster, this.skill, false);
            }
          }
        } else if (!waitPaused) {
          // Real FF5 ATB loop for all 4 party members & all alive monsters!
          for (const pc of this.units.party) {
            if (pc.hp <= 0 || this.readyPlayerQueue.includes(pc)) continue;
            pc.atb = Math.min(100, pc.atb + window.FF5BattleEngine.calcAtbDelta(pc, dt, 100));
            if (pc.atb >= 100) {
              this.readyPlayerQueue.push(pc);
              this.sfx.playAtbReady();
              this.renderCommandBar();
            }
          }
          for (const en of this.units.enemies) {
            if (en.hp <= 0) continue;
            en.atb = Math.min(100, en.atb + window.FF5BattleEngine.calcAtbDelta(en, dt, 100));
            if (en.atb >= 100) {
              en.atb = 0;
              const aiSkill = en.ai ? en.ai.nextNormalAction() : this.skill;
              this.enqueueAction(en, aiSkill, false);
              break;
            }
          }
        }
      }

      // 2. Step Active Action Animation
      const act = this.activeAction;
      if (!act) return;
      act.t += dt;
      const c = act.caster;
      const p = act.profile;

      if (act.phase === "step") {
        const prog = Math.min(1, act.t / 0.24);
        if (!c.isEnemy) {
          const startX = c.baseX + (c.row === "back" ? 18 : 0);
          c.x = startX - prog * 34;
        } else {
          c.castFlash = 0.25;
        }
        if (prog >= 1) {
          act.phase = "cast";
          act.t = 0;
          this.sfx.playCast(p.isSummon ? "summon" : p.isHeal ? "heal" : p.isBuff ? "buff" : "magic");
        }
      } else if (act.phase === "cast") {
        const castDur = p.isSummon ? 0.78 : p.isJump ? 0.58 : 0.48;
        if (!c.isEnemy) {
          if (p.isJump) {
            c.pose = "LeftAttack_00";
            c.jumpY = -Math.min(1, act.t / 0.22) * 230;
          } else if (p.isPhysical && !p.isSpellblade) {
            c.pose = Math.floor(act.t * 10) % 2 ? "LeftAttack_00" : "LeftAttack_01";
          } else {
            c.pose = Math.floor(act.t * 9) % 2 ? "SkillReady_00" : "SkillReady_01";
          }
        }
        if (p.isSummon) this.dimAlpha = Math.min(0.65, act.t * 1.15);
        if (act.t >= castDur) {
          const tgs = this.getActionTargets(act);
          const hasReflect = tgs.some((tg) => tg.statuses.has("reflect"));
          if (hasReflect && p.canReflect && p.targetSide === "enemies" && !c.isEnemy) {
            if (!act.skill.pierce_reflect) {
              act.phase = "reflect";
              act.t = 0;
              this.sfx.playReflect();
              const tg0 = tgs[0];
              this.particles.push({ kind: "ring", x: tg0.x, y: tg0.y - 6, r: 30, maxR: 40, color: "#68d8ff", life: 0.42, maxLife: 0.42 });
              this.popups.push({ text: "REFLECT!", sub: "마법 반사", x: tg0.x, y: tg0.y - 34, vy: -30, color: "#6be4ff", life: 0.9, maxLife: 0.9 });
              this.pushLog(`[리플렉] ${tg0.name}의 리플렉이 『${act.skill.ko}』를 시전자에게 반사!`);
              return;
            } else {
              const tg0 = tgs[0];
              this.popups.push({ text: "PIERCE!", sub: "리플렉 관통", x: tg0.x, y: tg0.y - 44, vy: -24, color: "#6bff9e", life: 0.85, maxLife: 0.85 });
            }
          }
          act.phase = "impact";
          act.t = 0;
          act.hitDone = 0;
        }
      } else if (act.phase === "reflect") {
        if (act.t >= 0.38) {
          act.reflected = true;
          act.phase = "impact";
          act.t = 0;
          act.hitDone = 0;
        }
      } else if (act.phase === "impact") {
        const hitInt = p.isRapid ? 0.18 : 0.2;
        if (!c.isEnemy) {
          const tgs = this.getActionTargets(act);
          if (p.isJump && tgs[0]) {
            const dp = Math.min(1, act.t / 0.14);
            c.x = tgs[0].x + 28;
            c.jumpY = -(1 - dp) * 210;
            c.pose = "LeftAttack_01";
          } else if (p.isPhysical && tgs[0]) {
            c.x = tgs[0].x + 36;
            c.pose = Math.floor(act.t * 14) % 2 ? "LeftAttack_00" : "LeftAttack_01";
          }
        }
        const expected = Math.min(p.multiHits, Math.floor(act.t / hitInt) + 1);
        while (act.hitDone < expected) {
          this.executeHit(act, act.hitDone);
          act.hitDone++;
        }
        if (act.t >= p.multiHits * hitInt + 0.45) {
          act.phase = "settle";
          act.t = 0;
        }
      } else if (act.phase === "settle") {
        this.dimAlpha = Math.max(0, this.dimAlpha - dt * 2.0);
        if (!c.isEnemy) {
          const restX = c.baseX + (c.row === "back" ? 18 : 0);
          c.x += (restX - c.x) * Math.min(1, act.t / 0.22);
          c.jumpY = 0;
          c.pose = this.mode === "preview" && act.t > 0.18 ? "Win_00" : "Default_00";
        }
        if (act.t >= 0.48) {
          if (!c.isEnemy && !this.battleResult) c.pose = c.hp <= 0 ? "Down_00" : "Default_00";
          if (this.mode === "preview") c.atb = 0;
          this.bannerText = "";
          this.activeAction = null;
          this.checkBattleEnd();
          if (this.mode === "live") this.renderCommandBar();
        }
      }
    }

    drawFFWindow(x, y, w, h) {
      const ctx = this.ctx;
      const grad = ctx.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, "#1d3272");
      grad.addColorStop(1, "#0b1433");
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = "#d8e6ff";
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
      ctx.strokeStyle = "#4d6db8";
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 3, y + 3, w - 6, h - 6);
    }

    render() {
      const ctx = this.ctx;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      if (this.shakeTime > 0) ctx.translate((Math.random() - 0.5) * 7, (Math.random() - 0.5) * 6);

      // 1. Background
      ctx.fillStyle = "#080d1c";
      ctx.fillRect(0, 0, W, H);
      const bgImg = this.loadImg(this.getBgPreset()?.src);
      if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
        ctx.drawImage(bgImg, 0, 0, bgImg.naturalWidth, bgImg.naturalHeight, 0, 0, W, STAGE_H);
      }

      // Dim + Summon circle
      if (this.dimAlpha > 0) {
        ctx.fillStyle = `rgba(4, 6, 18, ${this.dimAlpha.toFixed(2)})`;
        ctx.fillRect(0, 0, W, STAGE_H);
        if (this.activeAction?.phase === "cast" && this.activeAction.profile?.isSummon) {
          ctx.save();
          ctx.translate(W * 0.45, STAGE_H * 0.52);
          ctx.rotate(this.activeAction.t * 2.4);
          ctx.strokeStyle = "rgba(255, 224, 110, 0.82)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 56, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeRect(-38, -38, 76, 76);
          ctx.rotate(Math.PI / 4);
          ctx.strokeRect(-38, -38, 76, 76);
          ctx.restore();
        }
      }

      // 2. Enemies
      for (const en of this.units.enemies) {
        if (en.hp <= 0) continue;
        const img = this.loadImg(en.src);
        const blink = en.hurtTimer > 0 && Math.floor(en.hurtTimer * 24) % 2 === 0;
        const knock = en.hurtTimer > 0 ? -Math.sin(en.hurtTimer * 25) * 6 : 0;
        if (!blink) {
          ctx.fillStyle = "rgba(0,0,0,0.4)";
          ctx.beginPath();
          ctx.ellipse(en.x, en.y + 24, 24, 7, 0, 0, Math.PI * 2);
          ctx.fill();
          if (img && img.complete && img.naturalWidth > 0) {
            const maxDim = en.isBoss ? 128 : 58;
            const ratio = Math.min(maxDim / img.naturalWidth, maxDim / img.naturalHeight, 2.0);
            const dw = Math.round(img.naturalWidth * ratio);
            const dh = Math.round(img.naturalHeight * ratio);
            ctx.drawImage(img, Math.round(en.x - dw / 2 + knock), Math.round(en.y - dh / 2), dw, dh);
          }
        }
        if (en.statuses.has("reflect")) {
          ctx.strokeStyle = "rgba(104, 224, 255, 0.72)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(en.x + 22, en.y, 26, -Math.PI * 0.45, Math.PI * 0.45);
          ctx.stroke();
        }
      }

      // 3. Party
      const activeMenuPc = this.mode === "live" ? this.getActiveMenuPlayer() : null;
      for (const pc of this.units.party) {
        const poseKey = pc.hp <= 0 ? "Damage_00" : pc.pose;
        const img = this.loadImg(pc.poses?.[poseKey] || pc.poses?.Default_00);
        const blink = pc.hurtTimer > 0 && Math.floor(pc.hurtTimer * 24) % 2 === 0;
        ctx.fillStyle = "rgba(0,0,0,0.4)";
        ctx.beginPath();
        ctx.ellipse(pc.x, pc.y + 18, 12, 4, 0, 0, Math.PI * 2);
        ctx.fill();

        // Active menu pointer triangle
        if (pc === activeMenuPc) {
          ctx.fillStyle = "#ffe066";
          ctx.beginPath();
          ctx.moveTo(pc.x + 22, pc.y - 4);
          ctx.lineTo(pc.x + 30, pc.y - 9);
          ctx.lineTo(pc.x + 30, pc.y + 1);
          ctx.closePath();
          ctx.fill();
        }

        if (this.activeAction?.caster === pc && this.activeAction.phase === "cast") {
          const pal = ATTR_COLORS[this.activeAction.skill.attr?.code || "none"];
          ctx.strokeStyle = pal[1];
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(pc.x, pc.y + 16, 18 + Math.sin(this.activeAction.t * 16) * 4, 6, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (!blink && img && img.complete && img.naturalWidth > 0) {
          ctx.save();
          if (pc.hp <= 0) ctx.globalAlpha = 0.45;
          ctx.drawImage(img, Math.round(pc.x - 21), Math.round(pc.y - 21 + pc.jumpY), 42, 42);
          ctx.restore();

          if (this.activeAction?.caster === pc && this.activeAction.profile.isPhysical && (this.activeAction.phase === "impact" || (this.activeAction.phase === "cast" && this.activeAction.profile.isSpellblade))) {
            const sw = this.loadImg(this.simData.sword_sprite);
            if (sw && sw.complete && sw.naturalWidth > 0) {
              ctx.save();
              ctx.translate(pc.x - 16, pc.y - 4 + pc.jumpY);
              ctx.rotate(this.activeAction.phase === "impact" ? -0.9 + Math.sin(this.activeAction.t * 28) * 0.8 : -0.3);
              ctx.drawImage(sw, -18, -10, 26, 20);
              ctx.restore();
            }
          }
        }
        // Status ring badges (Haste/Protect/Shell)
        if (pc.statuses.has("haste")) {
          ctx.strokeStyle = "rgba(255, 224, 102, 0.7)";
          ctx.lineWidth = 1;
          ctx.strokeRect(pc.x - 16, pc.y - 16, 32, 32);
        }
      }

      // 4. Authentic Extracted FF5 Effect PNG Overlays (Additive blending)
      for (const fx of this.fxOverlays) {
        const img = this.loadImg(fx.src);
        if (!img || !img.complete || img.naturalWidth === 0) continue;
        const a = Math.max(0, fx.life / fx.maxLife);
        const sc = 0.65 + (1 - a) * 0.6;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = Math.min(1, a * 1.25);
        ctx.translate(fx.x, fx.y);
        ctx.rotate(fx.rot);
        const sz = Math.round(fx.size * sc);
        ctx.drawImage(img, -sz / 2, -sz / 2, sz, sz);
        ctx.restore();
      }

      // 5. Accent Particles
      for (const pt of this.particles) {
        const a = Math.max(0, pt.life / pt.maxLife);
        ctx.save();
        ctx.globalAlpha = a;
        if (pt.kind === "orb") {
          ctx.fillStyle = pt.color;
          ctx.fillRect(Math.round(pt.x - pt.size / 2), Math.round(pt.y - pt.size / 2), Math.round(pt.size), Math.round(pt.size));
        } else if (pt.kind === "ring") {
          const r = pt.r + (pt.maxR - pt.r) * (1 - a);
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = 3 * a + 1;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, Math.max(1, r), 0, Math.PI * 2);
          ctx.stroke();
        } else if (pt.kind === "bolt") {
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          pt.pts.forEach(([bx, by], i) => (i === 0 ? ctx.moveTo(bx, by) : ctx.lineTo(bx, by)));
          ctx.stroke();
        } else if (pt.kind === "pillar") {
          ctx.fillStyle = pt.color;
          ctx.fillRect(pt.x - (pt.w * a) / 2, 0, pt.w * a, pt.y);
        } else if (pt.kind === "slash") {
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(pt.x + 24, pt.y - 24);
          ctx.lineTo(pt.x - 24, pt.y + 24);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 6. Flash
      if (this.flashAlpha > 0) {
        ctx.fillStyle = this.flashColor;
        ctx.globalAlpha = this.flashAlpha;
        ctx.fillRect(0, 0, W, STAGE_H);
        ctx.globalAlpha = 1;
      }

      // 7. Top Banner
      const banner = this.battleResult === "victory" ? "★ VICTORY! ★" : this.battleResult === "defeat" ? "GAME OVER" : this.bannerText;
      if (banner) {
        const bw = Math.min(360, Math.max(170, banner.length * 14 + 60));
        const bx = Math.round((W - bw) / 2);
        this.drawFFWindow(bx, 8, bw, 24);
        ctx.fillStyle = this.battleResult === "victory" ? "#ffe066" : "#ffffff";
        ctx.font = "bold 12px Pretendard, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(banner, W / 2, 24);
        ctx.textAlign = "left";
      }

      // 8. Popups
      for (const pp of this.popups) {
        ctx.save();
        ctx.font = "bold 16px monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = "#000000";
        ctx.fillText(pp.text, pp.x + 2, pp.y + 2);
        ctx.fillStyle = pp.color;
        ctx.fillText(pp.text, pp.x, pp.y);
        if (pp.sub) {
          ctx.font = "bold 10px Pretendard, sans-serif";
          ctx.fillStyle = "#000";
          ctx.fillText(pp.sub, pp.x + 1, pp.y + 13);
          ctx.fillStyle = "#ffe58a";
          ctx.fillText(pp.sub, pp.x, pp.y + 12);
        }
        ctx.restore();
      }

      // 9. Bottom Classic Blue HUD
      this.drawFFWindow(0, STAGE_H, 174, H - STAGE_H);
      this.drawFFWindow(174, STAGE_H, W - 174, H - STAGE_H);

      ctx.font = "bold 11px Pretendard, sans-serif";
      this.units.enemies.forEach((en, i) => {
        const ry = STAGE_H + 19 + i * 22;
        ctx.fillStyle = en.hp <= 0 ? "#667494" : "#ffffff";
        ctx.fillText(en.name, 10, ry);
        const pct = Math.max(0, en.hp / en.maxHp);
        ctx.fillStyle = "#0b1124";
        ctx.fillRect(10, ry + 4, 152, 5);
        ctx.fillStyle = pct > 0.35 ? "#ff687d" : "#ffae42";
        ctx.fillRect(10, ry + 4, Math.round(152 * pct), 5);
        ctx.font = "10px monospace";
        ctx.fillStyle = "#bfd0f5";
        ctx.textAlign = "right";
        ctx.fillText(`${en.hp}/${en.maxHp}`, 162, ry);
        ctx.textAlign = "left";
        ctx.font = "bold 11px Pretendard, sans-serif";
      });

      this.units.party.forEach((pc, i) => {
        const ry = STAGE_H + 17 + i * 19;
        ctx.fillStyle = pc === activeMenuPc ? "#ffe270" : pc.hp <= 0 ? "#6e7a99" : "#ffffff";
        ctx.font = "bold 11px Pretendard, sans-serif";
        ctx.fillText(pc.shortName, 184, ry);

        ctx.font = "10px monospace";
        ctx.fillStyle = pc.hp < pc.maxHp * 0.3 ? "#ff8282" : "#e5f0ff";
        ctx.fillText(`HP ${String(pc.hp).padStart(4, " ")}`, 236, ry);
        ctx.fillStyle = "#76e4ff";
        ctx.fillText(`MP ${String(pc.mp).padStart(3, " ")}`, 310, ry);

        // ATB bar (0..100)
        const pct = Math.max(0, Math.min(1, pc.atb / 100));
        ctx.fillStyle = "#080e22";
        ctx.fillRect(380, ry - 8, 118, 7);
        ctx.strokeStyle = pc.statuses.has("haste") ? "#ffe066" : "#6c8cd6";
        ctx.lineWidth = 1;
        ctx.strokeRect(380, ry - 8, 118, 7);
        ctx.fillStyle = pct >= 1 ? "#ffe066" : pc.statuses.has("haste") ? "#ff9f43" : "#4cc3ff";
        ctx.fillRect(381, ry - 7, Math.round(116 * pct), 5);
      });

      ctx.restore();
    }
  }

  window.FF5BattleSimulator = FF5BattleSimulator;
})();
