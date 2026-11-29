/**
 * Authentic FF5 Pixel Remaster Canvas 2D Battle Simulator (Phase 10 Full Reproduction)
 * Uses window.FF5BattleEngine (recovered from libil2cpp.so ARM64 & battle_extra_data.json):
 *   - Real ATBCalc: ((AGI - WT)/64 + 1) * EnemyCoeff * StatusMult * 30 * dt
 *   - Real ClacExecuteFF5, WeaponProg, Attribute Enhancement (+50%), AddCalc* (Golem, GrandCross,
 *     Breath 1/16, Dying 1..9HP, Margin, Elixir, Level, HpRatio, Requiem, Undead, Goblin Punch 8x)
 *   - Authentic FF5 Combos: Dual-Wield + Rapid Fire = 8 Hits, Spellblade Enchant + Physical/Rapid Fire,
 *     Dualcast 2x Spell, Airborne Jump Invincibility + 2x Lance Dive, Golem Shield
 *   - 15 Iconic FF5 Encounters (Neo Exdeath 4-Part, Necrophobe + 4 Barriers, Castle Bal Statues x5,
 *     Liquid Flame 3-Form, Gilgamesh Big Bridge & Excalipoor, Omega, Shinryu, Magic Pot, etc.)
 *   - Full sc_ai_*.json MonsterAiVm with authentic Korean boss dialogue banners (*_ko.txt)
 *   - 4-Party 22-Job / 13-Weapon / 9-Sub-Ability live customizer + Canvas click targeting
 */
(() => {
  const W = 512;
  const H = 288;
  const STAGE_H = 200;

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

  const SUB_ABILITIES = [
    { key: "rapid_fire", label: "난사 (4타 / 이도류 8타!)" },
    { key: "dual_wield", label: "이도류 (양손 2타 / 난사 8타)" },
    { key: "dualcast", label: "연속마법 (마법 2연속 시전)" },
    { key: "spellblade", label: "마법검 (선더가·플레어·브레이크)" },
    { key: "blue", label: "청마법 (마이티가드·고블린펀치)" },
    { key: "jump", label: "점프 (체공 무적 + 2배 낙하)" },
    { key: "zeninage", label: "동전 던지기 (전체 고정배율)" },
    { key: "summon_golem", label: "소환: 골렘 (물리 방벽)" },
    { key: "mix_elixir", label: "조합: 엘릭서 (전회복/포트)" },
  ];

  const STATUS_TAGS = {
    haste: { txt: "H", bg: "#d98218" },
    slow: { txt: "Sl", bg: "#5b6c94" },
    stop: { txt: "St", bg: "#7d4cc4" },
    protect: { txt: "P", bg: "#d4b02a" },
    shell: { txt: "Sh", bg: "#2b94c8" },
    reflect: { txt: "R", bg: "#3ec5e8" },
    blink: { txt: "분", bg: "#34b898" },
    regen: { txt: "Re", bg: "#29b859" },
    poison: { txt: "독", bg: "#8e33d4" },
    sleep: { txt: "수", bg: "#4e619e" },
    silence: { txt: "침", bg: "#7b5e8c" },
    confuse: { txt: "혼", bg: "#d44d8a" },
    berserk: { txt: "광", bg: "#d93434" },
    paralyze: { txt: "마", bg: "#c49422" },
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
    tone(freq, dur, type = "square", gain = 0.07, endFreq = null, delay = 0) {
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
    noise(dur, gain = 0.06, delay = 0) {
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
      this.tone(880, 0.055, "square", 0.04, 1174, 0);
      this.tone(1318, 0.075, "square", 0.04, 1760, 0.05);
    }
    playCast(kind) {
      if (kind === "summon") {
        [330, 440, 554, 659, 880].forEach((f, i) => this.tone(f, 0.12, "triangle", 0.05, f * 1.15, i * 0.045));
      } else if (kind === "heal" || kind === "buff") {
        [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.1, "sine", 0.05, f * 1.05, i * 0.04));
      } else {
        [440, 587, 740].forEach((f, i) => this.tone(f, 0.075, "square", 0.038, f * 1.2, i * 0.038));
      }
    }
    playImpact(style, isHeal) {
      if (isHeal) {
        [659, 880, 1174, 1568].forEach((f, i) => this.tone(f, 0.12, "triangle", 0.055, f, i * 0.045));
        return;
      }
      if (style === "thunder") {
        this.noise(0.16, 0.075);
        this.tone(920, 0.2, "sawtooth", 0.06, 110);
      } else if (style === "ice") {
        [1400, 1760, 1180, 2093].forEach((f, i) => this.tone(f, 0.075, "triangle", 0.05, f * 0.7, i * 0.03));
      } else if (style === "fire" || style === "earth" || style === "summon") {
        this.noise(0.28, 0.075);
        this.tone(180, 0.28, "sawtooth", 0.07, 45);
      } else if (style === "holy") {
        [880, 1318, 1760, 2637].forEach((f, i) => this.tone(f, 0.18, "sine", 0.05, f * 1.1, i * 0.038));
      } else {
        this.noise(0.08, 0.07);
        this.tone(320, 0.1, "square", 0.06, 90);
      }
    }
    playReflect() {
      this.tone(1046, 0.08, "triangle", 0.06, 1975, 0);
      this.tone(1568, 0.1, "triangle", 0.05, 880, 0.06);
    }
    playVictory() {
      [523, 523, 523, 523, 415, 466, 523, 466, 523].forEach((f, i) =>
        this.tone(f, i === 8 ? 0.3 : 0.1, "square", 0.05, f, i * 0.11)
      );
    }
  }

  class FF5BattleSimulator {
    constructor(catalog, jobsById) {
      this.catalog = catalog;
      this.jobsById = jobsById;
      this.simData = catalog.battle_sim || {
        backgrounds: [],
        party: [],
        party_job_sprites: {},
        weapons: [],
        encounters: [],
        monsters: [],
        ai_abilities: {},
        boss_messages: {},
        fx_sprites: {},
        sword_sprite: "",
      };
      this.encounters = this.simData.encounters || this.simData.monsters || [];
      this.weaponsByKey = new Map((this.simData.weapons || []).map((w) => [w.key, w]));
      this.bossMessages = this.simData.boss_messages || {};

      // Merge catalog abilities + all AI-referenced enemy abilities into abilitiesById
      this.abilitiesById = new Map();
      Object.values(this.simData.ai_abilities || {}).forEach((a) => {
        if (a && a.id) this.abilitiesById.set(a.id, a);
      });
      (catalog.entries || []).forEach((e) => {
        if (e.kind === "ability") this.abilitiesById.set(e.id, e);
      });

      // Persistent 4-Party Custom Configuration (Job / Weapon / Sub-Ability)
      this.partyConfig = (this.simData.party || []).slice(0, 4).map((p, idx) => ({
        pid: p.id,
        name: p.name,
        jobId: p.default_job || [1, 5, 7, 20][idx] || 1,
        weaponKey: p.default_weapon || ["excalibur", "sages_staff", "ragnarok", "chicken_knife"][idx] || "excalibur",
        subKey: p.default_sub || ["rapid_fire", "dualcast", "dual_wield", "spellblade"][idx] || "rapid_fire",
        row: p.default_row || (idx === 1 ? "back" : "front"),
        bonus: p.bonus || { str: 2, vit: 2, agi: 2, mag: 2 },
      }));

      this.sfx = new RetroSfx();
      this.imgCache = new Map();
      this.rafId = 0;
      this.lastTs = 0;

      // Config
      this.skill = null;
      this.mode = "preview"; // preview | live
      this.atbMode = "wait"; // wait | active
      this.encounterKey = this.encounters[0]?.key || "goblin3";
      this.bgId = this.simData.backgrounds[0]?.id || "BG_FF5_01";
      this.elemMode = "auto";
      this.reflectOn = false;
      this.speedMult = 1;
      this.scopeOverride = "default"; // default | single | all

      // Targeting & Live State
      this.selectedEnemyIdx = 0;
      this.selectedAllyIdx = 0;
      this.units = { party: [], enemies: [] };
      this.fieldState = { golemHp: 0, golemMaxHp: 0 };
      this.actionQueue = [];
      this.activeAction = null;
      this.readyPlayerQueue = [];
      this.battleResult = null;
      this.bannerText = "";
      this.dialogueText = "";
      this.dialogueTimer = 0;
      this.particles = [];
      this.fxOverlays = [];
      this.popups = [];
      this.shakeTime = 0;
      this.flashAlpha = 0;
      this.flashColor = "#ffffff";
      this.dimAlpha = 0;
      this.logs = [];

      this.bindDom();
      this.renderPartyBuilder();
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
      this.btnPartyToggle = document.getElementById("simPartyToggleBtn");
      this.partyPanel = document.getElementById("simPartyPanel");
      this.partyGrid = document.getElementById("simPartyGrid");
      this.btnSpeed = document.getElementById("simSpeedBtn");
      this.btnSfx = document.getElementById("simSfxBtn");
      this.btnClose = document.getElementById("simCloseBtn");
      this.cmdBar = document.getElementById("simCommandBar");
      this.cmdActorEl = document.getElementById("simCmdActor");
      this.targetHintEl = document.getElementById("simTargetHint");
      this.btnScopeToggle = document.getElementById("simScopeToggleBtn");
      this.cmdBtnsEl = document.getElementById("simCmdButtons");

      this.selMonster.innerHTML = this.encounters
        .map((enc) => `<option value="${enc.key}">${enc.ko} — ${enc.subtitle || enc.en}</option>`)
        .join("");
      this.selBg.innerHTML = this.simData.backgrounds
        .map((b) => `<option value="${b.id}">${b.label}</option>`)
        .join("");

      this.selMonster.addEventListener("change", () => {
        this.encounterKey = this.selMonster.value;
        const enc = this.getEncounterPreset();
        if (enc?.default_bg) {
          this.bgId = enc.default_bg;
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
      this.btnPartyToggle.addEventListener("click", () => {
        this.partyPanel.classList.toggle("hidden");
        this.btnPartyToggle.classList.toggle("live-active", !this.partyPanel.classList.contains("hidden"));
      });
      this.btnScopeToggle.addEventListener("click", () => {
        this.scopeOverride = this.scopeOverride === "default" ? "all" : this.scopeOverride === "all" ? "single" : "default";
        this.syncScopeButton();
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

      // Interactive Canvas Click Targeting (click any enemy/part or ally!)
      this.canvas.addEventListener("click", (ev) => this.handleCanvasClick(ev));
    }

    handleCanvasClick(ev) {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const cx = ((ev.clientX - rect.left) / rect.width) * W;
      const cy = ((ev.clientY - rect.top) / rect.height) * H;
      if (cy > STAGE_H) return;

      let bestEnemy = -1;
      let bestEnemyDist = 52;
      this.units.enemies.forEach((en, idx) => {
        if (en.hp <= 0) return;
        const d = Math.hypot(cx - en.x, cy - en.y);
        if (d < bestEnemyDist) {
          bestEnemyDist = d;
          bestEnemy = idx;
        }
      });
      if (bestEnemy >= 0) {
        this.selectedEnemyIdx = bestEnemy;
        this.sfx.tone(1100, 0.04, "square", 0.035);
        this.updateTargetHint();
        return;
      }

      let bestAlly = -1;
      let bestAllyDist = 34;
      this.units.party.forEach((pc, idx) => {
        const d = Math.hypot(cx - pc.x, cy - pc.y);
        if (d < bestAllyDist) {
          bestAllyDist = d;
          bestAlly = idx;
        }
      });
      if (bestAlly >= 0) {
        this.selectedAllyIdx = bestAlly;
        this.sfx.tone(1320, 0.04, "triangle", 0.035);
        this.updateTargetHint();
      }
    }

    updateTargetHint() {
      if (!this.targetHintEl) return;
      const en = this.getSelectedEnemy();
      const al = this.units.party[this.selectedAllyIdx] || this.units.party[0];
      this.targetHintEl.textContent = `🎯 적: ${en ? en.name : "-"} · 아군: ${al ? al.shortName : "-"} (캔버스 클릭)`;
    }

    syncScopeButton() {
      if (!this.btnScopeToggle) return;
      const labels = { default: "범위: 기본", all: "범위: 전체 강제", single: "범위: 단일 강제" };
      this.btnScopeToggle.textContent = labels[this.scopeOverride] || "범위: 기본";
      this.btnScopeToggle.classList.toggle("live-active", this.scopeOverride !== "default");
    }

    syncModeButtons() {
      this.btnMode.textContent = this.mode === "live" ? "⚔ 실전 ATB 전투 중" : "⚔ 실전 ATB 전투 전환";
      this.btnMode.classList.toggle("live-active", this.mode === "live");
      this.btnAtbMode.textContent = `ATB: ${this.atbMode.toUpperCase()}`;
      this.btnAtbMode.classList.toggle("hidden", this.mode !== "live");
      this.cmdBar.classList.toggle("hidden", this.mode !== "live");
      this.syncScopeButton();
    }

    renderPartyBuilder() {
      if (!this.partyGrid) return;
      const jobOpts = (selId) =>
        (this.catalog.jobs || [])
          .map((j) => `<option value="${j.id}"${j.id === selId ? " selected" : ""}>${j.ko} (힘${j.str}/민${j.agi}/마${j.mag})</option>`)
          .join("");
      const weapOpts = (selKey) =>
        (this.simData.weapons || [])
          .map((w) => `<option value="${w.key}"${w.key === selKey ? " selected" : ""}>${w.ko} (공${w.attack})</option>`)
          .join("");
      const subOpts = (selKey) =>
        SUB_ABILITIES.map((s) => `<option value="${s.key}"${s.key === selKey ? " selected" : ""}>${s.label}</option>`).join("");

      this.partyGrid.innerHTML = this.partyConfig
        .map((cfg, idx) => {
          const j = this.jobsById.get(cfg.jobId) || this.jobsById.get(1);
          const spr = this.simData.party_job_sprites?.[cfg.pid]?.[String(cfg.jobId)]?.Default_00 || j?.sprites?.Default_00 || "";
          return `<div class="sim-party-card" data-pidx="${idx}">
            <div class="sim-party-card-head">
              <img class="sim-party-mini-spr" src="${spr}" alt="${cfg.name}" />
              <div>
                <div class="sim-party-card-name">${cfg.name}</div>
                <div class="sim-party-card-stats">STR ${(j?.str || 24) + cfg.bonus.str} · AGI ${(j?.agi || 24) + cfg.bonus.agi} · MAG ${(j?.mag || 24) + cfg.bonus.mag}</div>
              </div>
            </div>
            <select class="pc-job-sel" data-pidx="${idx}" aria-label="${cfg.name} 직업">${jobOpts(cfg.jobId)}</select>
            <select class="pc-weap-sel" data-pidx="${idx}" aria-label="${cfg.name} 무기">${weapOpts(cfg.weaponKey)}</select>
            <select class="pc-sub-sel" data-pidx="${idx}" aria-label="${cfg.name} 서브 어빌리티">${subOpts(cfg.subKey)}</select>
          </div>`;
        })
        .join("");

      this.partyGrid.querySelectorAll(".pc-job-sel").forEach((sel) => {
        sel.addEventListener("change", () => {
          const i = Number(sel.dataset.pidx);
          this.partyConfig[i].jobId = Number(sel.value);
          this.applyPartyConfigLive(i);
          this.renderPartyBuilder();
        });
      });
      this.partyGrid.querySelectorAll(".pc-weap-sel").forEach((sel) => {
        sel.addEventListener("change", () => {
          const i = Number(sel.dataset.pidx);
          this.partyConfig[i].weaponKey = sel.value;
          this.applyPartyConfigLive(i);
        });
      });
      this.partyGrid.querySelectorAll(".pc-sub-sel").forEach((sel) => {
        sel.addEventListener("change", () => {
          const i = Number(sel.dataset.pidx);
          this.partyConfig[i].subKey = sel.value;
          this.applyPartyConfigLive(i);
        });
      });
    }

    applyPartyConfigLive(idx) {
      const pc = this.units.party[idx];
      const cfg = this.partyConfig[idx];
      if (!pc || !cfg) return;
      const job = this.jobsById.get(cfg.jobId) || this.jobsById.get(1);
      const weap = this.weaponsByKey.get(cfg.weaponKey) || this.simData.weapons?.[0] || null;
      const poses = this.simData.party_job_sprites?.[cfg.pid]?.[String(cfg.jobId)] || job?.sprites || pc.poses;
      pc.jobId = cfg.jobId;
      pc.name = `${cfg.name}(${job?.ko || ""})`;
      pc.str = (job?.str || 24) + cfg.bonus.str;
      pc.vit = (job?.vit || 24) + cfg.bonus.vit;
      pc.agi = (job?.agi || 24) + cfg.bonus.agi;
      pc.agility = pc.agi;
      pc.mag = (job?.mag || 24) + cfg.bonus.mag;
      pc.weapon = weap;
      pc.weaponAtk = weap?.attack || 75;
      pc.weight = weap?.weight || 2;
      pc.subKey = cfg.subKey;
      pc.poses = poses;
      Object.values(poses || {}).forEach((s) => this.loadImg(s));
      if (weap?.sprite) this.loadImg(weap.sprite);
      this.pushLog(`[편성] ${cfg.name} → ${job?.ko} · 무기=${weap?.ko || "-"} · 서브=${SUB_ABILITIES.find((s) => s.key === cfg.subKey)?.label || cfg.subKey}`);
      if (this.mode === "live") this.renderCommandBar();
    }

    loadImg(src) {
      if (!src) return null;
      if (this.imgCache.has(src)) return this.imgCache.get(src);
      const img = new Image();
      img.src = src;
      this.imgCache.set(src, img);
      return img;
    }

    getEncounterPreset() {
      return this.encounters.find((e) => e.key === this.encounterKey) || this.encounters[0];
    }

    getBgPreset() {
      return this.simData.backgrounds.find((b) => b.id === this.bgId) || this.simData.backgrounds[0];
    }

    getSelectedEnemy() {
      const cur = this.units.enemies[this.selectedEnemyIdx];
      if (cur && cur.hp > 0) return cur;
      const firstAlive = this.units.enemies.findIndex((e) => e.hp > 0);
      if (firstAlive >= 0) {
        this.selectedEnemyIdx = firstAlive;
        return this.units.enemies[firstAlive];
      }
      return null;
    }

    showDialogue(text) {
      if (!text) return;
      this.dialogueText = text;
      this.dialogueTimer = 3.2;
      this.pushLog(`[대사] 「${text}」`);
    }

    classifyVisualProfile(skill, caster) {
      const name = `${skill.ko || ""} ${skill.en || ""}`.toLowerCase();
      const desc = `${skill.desc_ko || ""} ${skill.desc_en || ""}`.toLowerCase();
      const cat = skill.category;
      const prog = (skill.process_prog || "").toUpperCase();
      const isHeal =
        prog === "HEAL" ||
        prog === "CURE_DEAD" ||
        prog === "ELIXIR" ||
        /케알|cure|cura|curaga|레이즈|raise|arise|에스나|포션|엘릭서|화이트 윈드|차크라|치유|소생/.test(name);
      const isGolem = prog === "GOLEM" || /골렘|golem/.test(name);
      const isBuff =
        !isHeal &&
        (isGolem ||
          ["SET_STATUS_C", "FORCE_SET_STATUS", "CURE_STATUS"].includes(prog) ||
          /프로테스|셸|리플렉|블링크|헤이스트|리제네|레비테트|퀵|분신|노래|배리어|마이티|수비|기다림/.test(name) ||
          skill.is_passive ||
          (/아군|자신/.test(skill.range_ko || "") && !/피해|데미지/.test(desc)));
      const isJump = /점프|jump/.test(name);
      const isRapid = /난사|rapid fire/.test(name) || skill.type_id === 303;
      const isCoin = /동전|zeninage/.test(name);
      const isThrow = /던지기|throw/.test(name) && !isCoin;
      const isSpellblade = cat === "spellblade";
      const isSummon = cat === "summon" || cat === "summon_act" || isGolem;
      const isPhysical =
        isJump || isRapid || isCoin || isThrow || isSpellblade || /공격|발차기|칼등치기|발도술|약탈|용검|고블린 펀치|검무|조준|격투|이도류|진공파/.test(name);

      let isAll =
        /전체|all|everyone/.test(skill.range_ko || "") ||
        /전체/.test(desc) ||
        cat === "summon" ||
        cat === "summon_act" ||
        cat === "song" ||
        isCoin ||
        /타이드|알마게스트|그랜드\s*크로스|메테오|파동|기가플레어/.test(name);

      // Apply user Single/All scope toggle on player casts when reasonable
      if (!caster.isEnemy && !isRapid && !isJump && !isGolem) {
        if (this.scopeOverride === "all" && !/자신/.test(skill.range_ko || "")) isAll = true;
        else if (this.scopeOverride === "single") isAll = false;
      }

      // Compute multiHits with authentic Dual-Wield (IsTwinAttackAct: Attack=2, RapidFire=8!)
      const hasDualWield = !caster.isEnemy && (caster.subKey === "dual_wield" || caster.jobId === 8);
      let multiHits = Math.max(1, Math.min(4, skill.hits || 1));
      if (isRapid) {
        multiHits = hasDualWield ? 8 : 4;
      } else if (isPhysical && !isJump && !isCoin && !isThrow && !isSpellblade && !/고블린|발차기|발도술/.test(name) && hasDualWield) {
        multiHits = 2;
      }

      let fxStyle = skill.attr?.code && skill.attr.code !== "none" ? skill.attr.code : "none";
      if (!caster.isEnemy && isPhysical && caster.spellblade?.attrCode && caster.spellblade.attrCode !== "none") {
        fxStyle = caster.spellblade.attrCode;
      }
      if (isHeal) fxStyle = "heal";
      else if (isGolem) fxStyle = "earth";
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
      else if (fxStyle === "none" && /아쿠아|타이달|타이드|리바이어선/.test(name)) fxStyle = "water";
      else if (fxStyle === "none" && /홀리|레퀴엠/.test(name)) fxStyle = "holy";
      else if (fxStyle === "none" && /데스|데존|그라비|블랙홀|슬로우|스톱|올드|미사일|그랜드/.test(name)) fxStyle = "dark";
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
        isGolem,
        isAll,
        isJump,
        isRapid,
        isCoin,
        isThrow,
        isSpellblade,
        isSummon,
        isPhysical,
        fxStyle,
        multiHits,
        hasDualWield,
        canReflect: !isPhysical && !isSummon && !skill.is_passive && !isJump && !isCoin && !isThrow,
      };
    }

    open(skillEntry) {
      this.skill = skillEntry;
      this.mode = "preview";
      this.syncModeButtons();
      this.selMonster.value = this.encounterKey;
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
      const baseCoords = [
        { x: 374, y: 74 },
        { x: 390, y: 108 },
        { x: 406, y: 142 },
        { x: 422, y: 176 },
      ];
      const isHealPreview =
        this.mode === "preview" &&
        (/HEAL|CURE_DEAD|ELIXIR/.test(e.process_prog || "") || /케알|포션|엘릭서|화이트 윈드|차크라/.test(e.ko));

      const party = this.partyConfig.map((cfg, idx) => {
        // In Quick Preview mode, Bartz temporarily showcases the inspected skill's native job sprite!
        const effectiveJobId = this.mode === "preview" && idx === 0 && e.job_id ? e.job_id : cfg.jobId;
        const job = this.jobsById.get(effectiveJobId) || this.jobsById.get(1);
        const weap = this.weaponsByKey.get(cfg.weaponKey) || this.simData.weapons?.[0] || null;
        const poses = this.simData.party_job_sprites?.[cfg.pid]?.[String(effectiveJobId)] || job?.sprites || {};
        const maxHp = 2200 + (job?.vit || 24) * 35;
        const maxMp = 180 + (job?.mag || 24) * 8;
        const rowOffset = cfg.row === "back" ? 18 : 0;
        return {
          idx,
          pid: cfg.pid,
          isEnemy: false,
          isBoss: false,
          isUndead: false,
          name: `${cfg.name}(${job?.ko || ""})`,
          shortName: cfg.name,
          lv: 45, // Matches Castle Bal Statues Lv.45 for authentic Goblin Punch 8x demo!
          jobId: effectiveJobId,
          str: (job?.str || 24) + cfg.bonus.str,
          vit: (job?.vit || 24) + cfg.bonus.vit,
          agi: (job?.agi || 24) + cfg.bonus.agi,
          agility: (job?.agi || 24) + cfg.bonus.agi,
          mag: (job?.mag || 24) + cfg.bonus.mag,
          weight: weap?.weight || 2,
          weapon: weap,
          weaponAtk: weap?.attack || 80,
          subKey: cfg.subKey,
          defense: 28,
          mdef: 24,
          evasion: 18,
          row: cfg.row,
          x: baseCoords[idx].x + rowOffset,
          y: baseCoords[idx].y,
          baseX: baseCoords[idx].x,
          baseY: baseCoords[idx].y,
          hp: isHealPreview ? Math.floor(maxHp * 0.45) : maxHp,
          maxHp,
          mp: maxMp,
          maxMp,
          atb: this.mode === "preview" ? (idx === 0 && e.category !== "enemy" ? 15 : 42 + idx * 10) : Math.random() * 55,
          poses,
          pose: "Default_00",
          statuses: new Set(),
          statusTimers: {},
          blinkStacks: 0,
          spellblade: null,
          airborne: false,
          airborneTargetIdx: 0,
          defending: false,
          hurtTimer: 0,
          jumpY: 0,
          attrResist: {},
        };
      });

      const enc = this.getEncounterPreset();
      const enemies = (enc.units || []).map((m, idx) => {
        const st = new Set();
        if (this.reflectOn) st.add("reflect");
        return {
          idx,
          id: m.id,
          slot: m.slot || idx + 1,
          isEnemy: true,
          isBoss: !!m.is_boss,
          isUndead: !!m.is_undead,
          invincibleBarrier: enc.gimmick === "necrophobe" && m.id === 369,
          name: m.ko,
          baseName: m.ko,
          lv: m.lv,
          hp: m.hp,
          maxHp: m.hp,
          mp: m.mp || 999,
          exp: m.exp || 0,
          abp: m.abp || 5,
          str: m.str || 35,
          vit: 25,
          agi: m.agi || 25,
          agility: m.agi || 25,
          mag: m.mag || 30,
          weight: m.weight || 0,
          weaponAtk: Math.max(28, m.attack || (m.str || 30) * 2),
          defense: m.defense || 10,
          mdef: m.mdef || 10,
          evasion: m.evasion || 0,
          attrResist: m.attr_resist || {},
          row: "front",
          x: m.x,
          y: m.y,
          baseX: m.x,
          baseY: m.y,
          src: m.src,
          altSprites: m.alt_sprites || {},
          statuses: st,
          statusTimers: {},
          blinkStacks: 0,
          defending: false,
          hurtTimer: 0,
          castFlash: 0,
          atb: this.mode === "preview" ? (idx === 0 && e.category === "enemy" ? 15 : 25) : Math.random() * 45,
          ai: new window.FF5BattleEngine.MonsterAiVm(m.ai_script, this.abilitiesById, this.bossMessages),
        };
      });

      // Preload sprites
      party.forEach((u) => {
        Object.values(u.poses || {}).forEach((s) => this.loadImg(s));
        if (u.weapon?.sprite) this.loadImg(u.weapon.sprite);
      });
      enemies.forEach((u) => {
        if (u.src) this.loadImg(u.src);
        Object.values(u.altSprites || {}).forEach((s) => this.loadImg(s));
      });
      if (enc.backdrop_sprite) this.loadImg(enc.backdrop_sprite);
      this.loadImg(this.getBgPreset()?.src);
      this.loadImg(this.simData.sword_sprite);
      Object.values(this.simData.fx_sprites || {}).forEach((s) => this.loadImg(s));

      this.units = { party, enemies };
      this.selectedEnemyIdx = enc.gimmick === "necrophobe" && enemies.length > 1 ? 1 : 0;
      this.selectedAllyIdx = 0;
    }

    startBattle() {
      if (!this.skill) return;
      this.buildUnits();
      this.fieldState = { golemHp: 0, golemMaxHp: 0 };
      this.actionQueue = [];
      this.activeAction = null;
      this.readyPlayerQueue = [];
      this.battleResult = null;
      this.bannerText = "";
      this.dialogueText = "";
      this.dialogueTimer = 0;
      this.particles = [];
      this.fxOverlays = [];
      this.popups = [];
      this.shakeTime = 0;
      this.flashAlpha = 0;
      this.dimAlpha = 0;
      this.logs = [];

      const enc = this.getEncounterPreset();
      const lead = enc.units?.[0];
      const resistSummary = Object.entries(lead?.attr_resist || {})
        .map(([aid, tid]) => {
          const an = this.catalog.attributes.find((a) => a.id === Number(aid))?.ko || `#${aid}`;
          const tn = { 1: "약점", 2: "반감", 3: "무효", 4: "흡수" }[tid] || tid;
          return `${an}:${tn}`;
        })
        .join(", ");

      this.pushLog(
        `[개시] ${this.mode === "live" ? `원작 실전 ATB(${this.atbMode.toUpperCase()})` : "즉시 미리보기"} · ${enc.ko} (${enc.units.length}체)${resistSummary ? ` · 내성[${resistSummary}]` : ""}`
      );
      if (enc.intro_msg && this.bossMessages[enc.intro_msg]) {
        this.showDialogue(this.bossMessages[enc.intro_msg]);
      }

      this.updateTargetHint();
      if (this.mode === "preview") {
        const caster = this.skill.category === "enemy" ? this.units.enemies[0] : this.units.party[0];
        this.previewCaster = caster;
        this.previewQueued = false;
      } else {
        this.renderCommandBar();
      }
    }

    pushLog(msg) {
      this.logs.push(msg);
      if (this.logs.length > 9) this.logs.shift();
      this.logEl.innerHTML = this.logs.map((l) => `<div>${l}</div>`).join("");
      this.logEl.scrollTop = this.logEl.scrollHeight;
    }

    getActiveMenuPlayer() {
      while (this.readyPlayerQueue.length > 0 && (this.readyPlayerQueue[0].hp <= 0 || this.readyPlayerQueue[0].airborne)) {
        this.readyPlayerQueue.shift();
      }
      return this.readyPlayerQueue[0] || null;
    }

    getSubCommandButtons(pc) {
      const sub = pc.subKey;
      const out = [];
      if (sub === "rapid_fire") {
        const rapid = { id: 1089, ko: pc.jobId === 8 ? "이도류 난사 (8타!)" : "난사", en: "Rapid Fire", category: "job_ability", category_ko: "사냥꾼", power: pc.weaponAtk, mp: 0, accuracy: 100, hits: 4, type_id: 303, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "랜덤", process_prog: "None", pierce_reflect: true, boss_immune: false, conditions: [] };
        out.push({ key: "sub1", label: `🎯 ${rapid.ko}`, fn: () => this.issuePlayerCommand(pc, rapid) });
      } else if (sub === "dual_wield") {
        const dwRapid = { id: 1089, ko: "이도류 난사 (8연타!)", en: "Dual Rapid Fire", category: "job_ability", category_ko: "콤보", power: pc.weaponAtk, mp: 0, accuracy: 100, hits: 4, type_id: 303, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "랜덤", process_prog: "None", pierce_reflect: true, boss_immune: false, conditions: [] };
        out.push({ key: "sub1", label: `⚔⚔ 이도류 난사 8연타!`, fn: () => this.issuePlayerCommand(pc, dwRapid) });
      } else if (sub === "dualcast") {
        const flare = this.abilitiesById.get(143) || { id: 143, ko: "플레어", en: "Flare", category: "black", category_ko: "흑마법", power: 254, mp: 39, accuracy: 100, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "적 단일", process_prog: "FLARE", pierce_reflect: false, boss_immune: false, conditions: [] };
        const castSkill = this.skill.category === "black" || this.skill.category === "white" || this.skill.category === "time" ? this.skill : flare;
        out.push({
          key: "sub1",
          label: `✨ 연속마법: ${castSkill.ko}×2`,
          fn: () => this.issueDualcastCommand(pc, castSkill),
        });
      } else if (sub === "spellblade") {
        const thundaga = this.abilitiesById.get(103) || { id: 103, ko: "선더가검", en: "Thundaga Blade", category: "spellblade", category_ko: "마법검", power: 185, mp: 15, accuracy: 100, hits: 1, attr: { id: 3, ko: "번개", code: "thunder" }, range_ko: "자신", process_prog: "None", pierce_reflect: true, boss_immune: false, conditions: [] };
        const breakSw = this.abilitiesById.get(100) || { id: 100, ko: "브레이크검", en: "Break Blade", category: "spellblade", category_ko: "마법검", power: 0, mp: 15, accuracy: 100, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "자신", process_prog: "None", pierce_reflect: true, boss_immune: false, conditions: [{ ko: "석화" }] };
        out.push({ key: "sub1", label: `⚡ 마법검: 선더가 부여`, fn: () => this.issuePlayerCommand(pc, thundaga, { enchantSelf: true }) });
        out.push({ key: "sub2", label: `🪨 마법검: 브레이크 부여`, fn: () => this.issuePlayerCommand(pc, breakSw, { enchantSelf: true }) });
      } else if (sub === "blue") {
        const mighty = this.abilitiesById.get(405) || { id: 405, ko: "마이티 가드", en: "Mighty Guard", category: "blue", category_ko: "청마법", power: 0, mp: 72, accuracy: 100, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "아군 전체", process_prog: "SET_STATUS_C", pierce_reflect: true, boss_immune: false, conditions: [{ ko: "프로테스·셸" }] };
        const gPunch = this.abilitiesById.get(383) || { id: 383, ko: "고블린 펀치", en: "Goblin Punch", category: "blue", category_ko: "청마법", power: pc.weaponAtk, mp: 0, accuracy: 100, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "적 단일", process_prog: "None", pierce_reflect: true, boss_immune: false, conditions: [] };
        out.push({ key: "sub1", label: `🛡 마이티 가드`, fn: () => this.issuePlayerCommand(pc, { ...mighty, range_ko: "아군 전체" }) });
        out.push({ key: "sub2", label: `👊 고블린 펀치(동Lv 8×)`, fn: () => this.issuePlayerCommand(pc, gPunch) });
      } else if (sub === "jump") {
        out.push({ key: "sub1", label: `🦘 점프 (체공 무적→2×)`, fn: () => this.issueJumpLaunch(pc) });
      } else if (sub === "zeninage") {
        const coin = { id: 21, ko: "동전 던지기", en: "Zeninage", category: "job_ability", category_ko: "사무라이", power: 150, mp: 0, accuracy: 100, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "적 전체", process_prog: "None", pierce_reflect: true, boss_immune: false, conditions: [] };
        out.push({ key: "sub1", label: `💰 동전 던지기`, fn: () => this.issuePlayerCommand(pc, coin) });
      } else if (sub === "summon_golem") {
        const golem = this.abilitiesById.get(171) || { id: 171, ko: "골렘", en: "Golem", category: "summon", category_ko: "소환마법", power: 0, mp: 18, accuracy: 100, hits: 1, attr: { id: 4, ko: "대지", code: "earth" }, range_ko: "아군 전체", process_prog: "GOLEM", pierce_reflect: true, boss_immune: false, conditions: [] };
        out.push({ key: "sub1", label: `🗿 소환: 골렘 방벽`, fn: () => this.issuePlayerCommand(pc, { ...golem, process_prog: "GOLEM" }) });
      } else if (sub === "mix_elixir") {
        const elixir = { id: 217, ko: "엘릭서", en: "Elixir", category: "mix", category_ko: "조합", power: 0, mp: 0, accuracy: 100, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "단일", process_prog: "ELIXIR", pierce_reflect: true, boss_immune: false, conditions: [] };
        const enc = this.getEncounterPreset();
        if (enc.gimmick === "magic_pot") {
          out.push({ key: "sub1", label: `🧪 매직포트에게 엘릭서 주기!`, fn: () => this.issueMagicPotElixir(pc) });
        } else {
          out.push({ key: "sub1", label: `🧪 조합: 엘릭서 (아군 전회복)`, fn: () => this.issuePlayerCommand(pc, { ...elixir, range_ko: "아군 단일" }) });
        }
      }
      return out;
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
      const sbBadge = pc.spellblade ? ` · ✨${pc.spellblade.name} 부여됨` : "";
      this.cmdActorEl.textContent = `▶ ${pc.name} (${pc.row === "front" ? "전열" : "후열"}${sbBadge})`;
      const curaga = this.abilitiesById.get(120) || { id: 120, ko: "케알가", en: "Curaga", category: "white", category_ko: "백마법", power: 185, mp: 27, accuracy: 100, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "아군 전체", process_prog: "HEAL", pierce_reflect: false, boss_immune: false, conditions: [] };
      const haste = this.abilitiesById.get(148) || { id: 148, ko: "헤이스트", en: "Haste", category: "time", category_ko: "시공마법", power: 0, mp: 5, accuracy: 100, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "아군 단일", process_prog: "HASTE_SLOW", pierce_reflect: false, boss_immune: false, conditions: [{ ko: "헤이스트", en: "Haste" }] };
      const blink = { id: 114, ko: "분신", en: "Blink", category: "white", category_ko: "백마법", power: 0, mp: 6, accuracy: 100, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "자신", process_prog: "SET_STATUS_C", pierce_reflect: true, boss_immune: false, conditions: [{ ko: "분신" }] };
      const attack = { id: 1, ko: pc.spellblade ? `마법검 공격(${pc.spellblade.attrKo})` : "공격", en: "Attack", category: "job_ability", category_ko: "물리", power: pc.weaponAtk, mp: 0, accuracy: 99, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "적 단일", process_prog: "None", pierce_reflect: true, boss_immune: false, conditions: [] };

      const btns = [
        { key: "featured", label: `★ ${this.skill.ko}${this.skill.mp ? ` (MP ${this.skill.mp})` : ""}`, primary: true, fn: () => this.issuePlayerCommand(pc, this.skill) },
        { key: "atk", label: pc.subKey === "dual_wield" || pc.jobId === 8 ? "⚔⚔ 공격(이도류)" : "⚔ 공격", fn: () => this.issuePlayerCommand(pc, attack) },
        ...this.getSubCommandButtons(pc),
        { key: "heal", label: "✚ 케알가(전체)", fn: () => this.issuePlayerCommand(pc, { ...curaga, range_ko: "아군 전체" }) },
        { key: "haste", label: "⚡ 헤이스트", fn: () => this.issuePlayerCommand(pc, haste) },
        { key: "blink", label: "👥 분신", fn: () => this.issuePlayerCommand(pc, blink) },
        { key: "def", label: "🛡 방어", fn: () => this.issueDefend(pc) },
        { key: "row", label: `⇄ ${pc.row === "front" ? "후열" : "전열"}`, fn: () => this.issueRowToggle(pc) },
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

    issueJumpLaunch(pc) {
      pc.defending = false;
      pc.airborne = true;
      pc.airborneTargetIdx = this.selectedEnemyIdx;
      pc.jumpY = -240;
      pc.atb = 0;
      this.readyPlayerQueue.shift();
      this.sfx.tone(330, 0.16, "triangle", 0.06, 980);
      this.pushLog(`[점프] ${pc.name} 공중 도약! (체공 중 모든 공격 완전 회피 → 다음 ATB에서 2배 낙하)`);
      this.renderCommandBar();
    }

    issueMagicPotElixir(pc) {
      pc.atb = 0;
      this.readyPlayerQueue.shift();
      const pot = this.units.enemies[0];
      if (pot) {
        this.showDialogue(this.bossMessages["M244_02"] || "와! 신난다!");
        this.pushLog(`[매직 포트] ${pc.name}가 엘릭서를 건넸다! 매직 포트가 기뻐하며 도망갔다! (ABP +100)`);
        pot.hp = 0;
        this.checkBattleEnd();
      }
      this.renderCommandBar();
    }

    issueDualcastCommand(pc, spell) {
      if (pc.statuses.has("silence")) {
        this.pushLog(`[침묵] ${pc.name} 침묵 상태라 마법을 시전할 수 없습니다!`);
        return;
      }
      const totalMp = (spell.mp || 0) * 2;
      if (pc.mp < totalMp) {
        this.pushLog(`[MP 부족] 연속마법 필요 MP(${totalMp}) > 현재 MP(${pc.mp})`);
        return;
      }
      pc.defending = false;
      pc.atb = 0;
      this.readyPlayerQueue.shift();
      this.pushLog(`[연속마법] ${pc.name} → 『${spell.ko}』 2연속 영창!`);
      this.enqueueAction(pc, spell, false, { dualcastLabel: "연속마법 1타" });
      this.enqueueAction(pc, spell, false, { dualcastLabel: "연속마법 2타" });
      this.renderCommandBar();
    }

    issuePlayerCommand(pc, skill, extraOpts = {}) {
      const isMagic = ["white", "black", "time", "summon", "blue", "spellblade"].includes(skill.category);
      if (isMagic && pc.statuses.has("silence")) {
        this.pushLog(`[침묵] ${pc.name} 침묵 상태라 마법 『${skill.ko}』 시전 불가!`);
        return;
      }
      if (pc.mp < (skill.mp || 0)) {
        this.pushLog(`[MP 부족] ${pc.name} MP(${pc.mp}) < 필요 MP(${skill.mp})`);
        return;
      }
      pc.defending = false;
      pc.atb = 0;
      this.readyPlayerQueue.shift();
      this.enqueueAction(pc, skill, false, extraOpts);
      this.renderCommandBar();
    }

    enqueueAction(caster, skill, isCounter = false, extraOpts = {}) {
      const profile = this.classifyVisualProfile(skill, caster);
      this.actionQueue.push({
        caster,
        skill,
        profile,
        isCounter,
        extraOpts,
        phase: extraOpts.jumpDive ? "impact" : "step",
        t: 0,
        reflected: false,
        hitDone: 0,
      });
    }

    getActionTargets(act) {
      const p = act.profile;
      const aliveParty = this.units.party.filter((u) => u.hp > 0);
      const aliveEnemies = this.units.enemies.filter((u) => u.hp > 0);

      if (act.extraOpts?.enchantSelf || /자신/.test(act.skill.range_ko || "")) {
        return [act.caster];
      }
      if (act.reflected) {
        return act.caster.isEnemy
          ? aliveEnemies.slice(0, 1)
          : [act.caster.hp > 0 ? act.caster : aliveParty[0]].filter(Boolean);
      }
      const side = p.targetSide === "party" ? aliveParty : aliveEnemies;
      if (side.length === 0) return [];
      if (p.isAll) return side;
      if (act.caster.isEnemy && p.targetSide === "party") {
        return [side[Math.floor(Math.random() * side.length)]];
      }
      if (!act.caster.isEnemy && p.targetSide === "enemies") {
        const picked = this.getSelectedEnemy();
        return picked ? [picked] : [side[0]];
      }
      if (!act.caster.isEnemy && p.targetSide === "party") {
        const picked = this.units.party[this.selectedAllyIdx];
        return picked && picked.hp > 0 ? [picked] : [side[0]];
      }
      return [side[0]];
    }

    spawnRealFx(targets, style) {
      const attrCode = this.activeAction?.skill?.attr?.code || "none";
      const pal = ATTR_COLORS[attrCode] || ATTR_COLORS.none;
      const fxSprites = this.simData.fx_sprites || {};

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
            life: 0.45,
            maxLife: 0.45,
          });
        }
        if (style === "thunder") {
          for (let b = 0; b < 3; b++) {
            const pts = [];
            let px = cx + (b - 1) * 14;
            for (let y = 0; y <= cy + 20; y += 14) pts.push([px + (Math.random() - 0.5) * 18, y]);
            this.particles.push({ kind: "bolt", pts, color: b === 1 ? "#ffffff" : "#ffe65c", life: 0.3, maxLife: 0.3 });
          }
          this.flashColor = "#fff8b8";
          this.flashAlpha = 0.35;
          this.shakeTime = 0.18;
        } else if (style === "holy") {
          this.particles.push({ kind: "pillar", x: cx, y: cy + 24, w: 30, color: "#fff9d4", life: 0.48, maxLife: 0.48 });
          this.flashColor = "#fffce0";
          this.flashAlpha = 0.36;
        } else if (style === "fire" || style === "summon" || style === "earth") {
          this.particles.push({ kind: "ring", x: cx, y: cy, r: 8, maxR: style === "summon" ? 86 : 48, color: pal[1], life: 0.4, maxLife: 0.4 });
          this.flashColor = pal[1];
          this.flashAlpha = style === "summon" ? 0.48 : 0.22;
          this.shakeTime = style === "summon" || style === "earth" ? 0.36 : 0.18;
        } else if (style === "heal" || style === "buff") {
          const col = style === "heal" ? "#68ffab" : "#7ad8ff";
          this.particles.push({ kind: "ring", x: cx, y: cy, r: 8, maxR: 38, color: col, life: 0.42, maxLife: 0.42 });
        } else {
          this.particles.push({ kind: "slash", x: cx, y: cy, color: pal[1], life: 0.24, maxLife: 0.24 });
          this.shakeTime = 0.12;
        }
        for (let i = 0; i < 14; i++) {
          const ang = (Math.PI * 2 * i) / 14 + Math.random() * 0.2;
          const spd = 45 + Math.random() * 85;
          this.particles.push({
            kind: "orb",
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: style === "heal" || style === "buff" ? -45 - Math.random() * 65 : Math.sin(ang) * spd,
            size: 3 + Math.random() * 2.5,
            color: pal[i % pal.length],
            life: 0.42 + Math.random() * 0.18,
            maxLife: 0.6,
          });
        }
      }
    }

    executeHit(act, hitIndex) {
      const p = act.profile;
      const aliveEnemies = this.units.enemies.filter((u) => u.hp > 0);
      const allTgs = p.isRapid && !act.caster.isEnemy ? aliveEnemies : this.getActionTargets(act);
      if (allTgs.length === 0) return;
      const tgs = p.isRapid ? [allTgs[Math.floor(Math.random() * allTgs.length)]] : allTgs;

      this.sfx.playImpact(p.fxStyle, p.isHeal || p.isBuff);
      this.spawnRealFx(tgs, p.fxStyle);

      for (const tg of tgs) {
        const res = window.FF5BattleEngine.resolveAction(act.caster, tg, act.skill, {
          isAll: p.isAll,
          elemOverride: this.elemMode,
          fieldState: this.fieldState,
          enchantSelf: !!act.extraOpts?.enchantSelf,
        });

        if (res.extraMpCost && !act.caster.isEnemy) {
          act.caster.mp = Math.max(0, act.caster.mp - res.extraMpCost);
        }

        if (res.kind === "enchant" && res.spellblade) {
          act.caster.spellblade = res.spellblade;
        } else if (res.kind === "golem") {
          this.fieldState.golemHp = res.value;
          this.fieldState.golemMaxHp = res.value;
        } else if (res.kind === "heal" || res.kind === "absorb") {
          tg.hp = Math.min(tg.maxHp, tg.hp + res.value);
          if (res.mpHeal) tg.mp = Math.min(tg.maxMp || 999, (tg.mp || 0) + res.mpHeal);
        } else if (res.kind === "buff" || res.kind === "debuff") {
          if (res.multiStatuses) {
            res.multiStatuses.forEach((s) => tg.statuses.add(s));
          } else if (res.statusKey) {
            tg.statuses.add(res.statusKey);
            if (res.statusKey === "blink") tg.blinkStacks = 2;
            if (res.statusKey === "haste") tg.statuses.delete("slow");
            if (res.statusKey === "slow") tg.statuses.delete("haste");
          }
        } else if (res.kind === "dmg" || res.kind === "crit" || res.kind === "drain") {
          const prevHp = tg.hp;
          tg.hp = Math.max(0, tg.hp - res.value);
          tg.hurtTimer = 0.36;
          // Physical damage wakes sleeping target!
          if (p.isPhysical && tg.statuses.has("sleep")) {
            tg.statuses.delete("sleep");
            this.pushLog(`[기상] ${tg.name} 물리 피격으로 수면 해제!`);
          }
          if (res.statusKey && tg.hp > 0) {
            tg.statuses.add(res.statusKey);
          }
          if (res.drainHeal && act.caster.hp > 0) {
            act.caster.hp = Math.min(act.caster.maxHp, act.caster.hp + res.drainHeal);
          }

          // Live mode: Necrophobe Barrier check immediately when a Barrier falls!
          if (this.mode === "live" && tg.id === 386 && prevHp > 0 && tg.hp === 0) {
            const necro = this.units.enemies.find((e) => e.id === 369 && e.hp > 0);
            const remBarriers = this.units.enemies.filter((e) => e.id === 386 && e.hp > 0);
            if (necro && remBarriers.length === 0 && necro.invincibleBarrier) {
              necro.invincibleBarrier = false;
              if (necro.ai) necro.ai.mode = 1;
              this.showDialogue(this.bossMessages["E0352_00_569_b_01_01"] || "무, 무적의 배리어가…. 어쩔 수 없지!");
              this.pushLog(`[배리어 파괴!] 네크로포비아의 무적 배리어가 모두 사라져 본체 공격 가능!`);
            }
          }

          // Live mode: Monster AI FinalAttackAct on death!
          if (this.mode === "live" && tg.isEnemy && prevHp > 0 && tg.hp === 0 && tg.ai) {
            const fa = tg.ai.onDeathFinalAttack();
            if (fa?.msg) this.showDialogue(fa.msg);
            if (fa?.skill) {
              this.pushLog(`[파이널 어택] ${tg.name} 최후의 반격 → 『${fa.skill.ko}』!`);
              this.enqueueAction(tg, fa.skill, true);
            }
          }

          // Live mode: Monster AI Counter check on the final hit of an action
          if (
            this.mode === "live" &&
            tg.isEnemy &&
            tg.hp > 0 &&
            !act.isCounter &&
            hitIndex === p.multiHits - 1 &&
            tg.ai
          ) {
            const counterRes = tg.ai.onDamaged({ unit: tg, incomingSkill: act.skill, allEnemies: this.units.enemies });
            if (counterRes) {
              if (counterRes.msg) this.showDialogue(counterRes.msg);
              if (counterRes.selfBuffText) this.pushLog(`[보스 강화] ${tg.name}: ${counterRes.selfBuffText}`);
              if (counterRes.skill) {
                this.pushLog(`[AI 반격] ${tg.name} 카운터 → 『${counterRes.skill.ko}』!`);
                this.enqueueAction(tg, counterRes.skill, true);
              }
            }
          }
        }

        const color =
          res.kind === "heal" || res.kind === "absorb"
            ? "#6bff9e"
            : res.kind === "crit" || res.kind === "enchant"
              ? "#ffe066"
              : res.kind === "buff" || res.kind === "golem" || res.kind === "golem_block"
                ? "#7ee8ff"
                : res.kind === "debuff"
                  ? "#e09eff"
                  : res.kind === "immune"
                    ? "#b8c7e8"
                    : "#ffffff";

        this.popups.push({
          text: res.label,
          sub: res.condLabel || "",
          x: tg.x + (hitIndex % 2 === 0 ? -5 : 9),
          y: tg.y - 22 - (hitIndex % 4) * 10,
          vy: -42,
          color,
          life: 1.3,
          maxLife: 1.3,
        });

        if (hitIndex === 0 || (p.isRapid && hitIndex === p.multiHits - 1)) {
          const hitTag = p.multiHits > 1 ? ` [${hitIndex + 1}/${p.multiHits}타]` : "";
          this.pushLog(`[공식] ${tg.name}${hitTag}: ${res.formula}${act.reflected ? " [리플렉 반사!]" : ""}`);
        }
      }
      this.updateTargetHint();
    }

    checkBattleEnd() {
      if (this.mode !== "live" || this.battleResult) return;
      const aliveEnemies = this.units.enemies.filter((e) => e.hp > 0);
      const aliveParty = this.units.party.filter((p) => p.hp > 0);
      if (aliveEnemies.length === 0) {
        this.battleResult = "victory";
        this.units.party.forEach((p) => {
          if (p.hp > 0) {
            p.airborne = false;
            p.jumpY = 0;
            p.pose = "Win_00";
          }
        });
        this.sfx.playVictory();
        const totExp = this.units.enemies.reduce((a, b) => a + (b.exp || 0), 0);
        const enc = this.getEncounterPreset();
        const totAbp = enc.gimmick === "magic_pot" ? 100 : enc.key === "statues5" ? 8 : this.units.enemies[0]?.abp || 5;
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
      if (this.dialogueTimer > 0) {
        this.dialogueTimer = Math.max(0, this.dialogueTimer - dt);
        if (this.dialogueTimer <= 0) this.dialogueText = "";
      }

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

      const waitPaused = this.mode === "live" && this.atbMode === "wait" && this.readyPlayerQueue.length > 0;

      // Status ticks in Live ATB mode when not paused
      if (this.mode === "live" && !this.battleResult && !waitPaused) {
        const onStatusTick = (evType, u, sk, val) => {
          if (evType === "regen") {
            this.popups.push({ text: `+${val}`, sub: "리제네", x: u.x, y: u.y - 20, vy: -30, color: "#6bff9e", life: 0.9, maxLife: 0.9 });
          } else if (evType === "poison") {
            this.popups.push({ text: `${val}`, sub: "독", x: u.x, y: u.y - 20, vy: -30, color: "#d580ff", life: 0.9, maxLife: 0.9 });
          } else if (evType === "expire") {
            this.pushLog(`[해제] ${u.name}의 [${STATUS_TAGS[sk]?.txt || sk}] 상태 해제`);
          }
        };
        this.units.party.forEach((u) => window.FF5BattleEngine.stepStatusTicks(u, dt, onStatusTick));
        this.units.enemies.forEach((u) => window.FF5BattleEngine.stepStatusTicks(u, dt, onStatusTick));
      }

      // 1. Advance ATB
      if (!this.activeAction && !this.battleResult) {
        if (this.actionQueue.length > 0) {
          this.activeAction = this.actionQueue.shift();
          const c = this.activeAction.caster;
          if (!c.isEnemy) {
            c.mp = Math.max(0, c.mp - (this.activeAction.skill.mp || 0));
            c.pose = "Ready_00";
          }
          const prefix = this.activeAction.isCounter
            ? "[반격] "
            : this.activeAction.extraOpts?.dualcastLabel
              ? `[${this.activeAction.extraOpts.dualcastLabel}] `
              : "";
          this.bannerText = `${prefix}${this.activeAction.skill.ko}`;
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
          for (const pc of this.units.party) {
            if (pc.hp <= 0 || this.readyPlayerQueue.includes(pc)) continue;
            pc.atb = Math.min(100, pc.atb + window.FF5BattleEngine.calcAtbDelta(pc, dt, 100));
            if (pc.atb >= 100) {
              // Airborne Jump automatic dive!
              if (pc.airborne) {
                pc.airborne = false;
                pc.atb = 0;
                const jumpSkill = { id: 14, ko: "점프 낙하!", en: "Jump Dive", category: "job_ability", category_ko: "용기사", power: pc.weaponAtk, mp: 0, accuracy: 100, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "적 단일", process_prog: "None", pierce_reflect: true, boss_immune: false, conditions: [] };
                this.enqueueAction(pc, jumpSkill, false, { jumpDive: true });
                break;
              }
              // Berserk / Confuse auto-attack!
              if (pc.statuses.has("berserk") || pc.statuses.has("confuse")) {
                pc.atb = 0;
                const autoAtk = { id: 1, ko: pc.statuses.has("berserk") ? "버서크 공격" : "혼란 공격", en: "Auto Attack", category: "job_ability", category_ko: "물리", power: pc.weaponAtk, mp: 0, accuracy: 99, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: pc.statuses.has("confuse") && Math.random() < 0.5 ? "아군 단일" : "적 단일", process_prog: "None", pierce_reflect: true, boss_immune: false, conditions: [] };
                this.enqueueAction(pc, autoAtk, false);
                break;
              }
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
              const aiRes = en.ai
                ? en.ai.nextNormalAction({ unit: en, allEnemies: this.units.enemies, allParty: this.units.party })
                : { skill: this.skill, msg: "" };
              if (aiRes.msg) this.showDialogue(aiRes.msg);
              if (aiRes.skill) this.enqueueAction(en, aiRes.skill, false);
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
        const prog = Math.min(1, act.t / 0.22);
        if (!c.isEnemy) {
          const startX = c.baseX + (c.row === "back" ? 18 : 0);
          c.x = startX - prog * 34;
        } else {
          c.castFlash = 0.24;
        }
        if (prog >= 1) {
          act.phase = "cast";
          act.t = 0;
          this.sfx.playCast(p.isSummon ? "summon" : p.isHeal ? "heal" : p.isBuff ? "buff" : "magic");
        }
      } else if (act.phase === "cast") {
        const castDur = p.isSummon ? 0.72 : p.isJump ? 0.52 : 0.44;
        if (!c.isEnemy) {
          if (p.isJump) {
            c.pose = "LeftAttack_00";
            c.jumpY = -Math.min(1, act.t / 0.2) * 220;
          } else if (p.isPhysical && !p.isSpellblade) {
            c.pose = Math.floor(act.t * 10) % 2 ? "LeftAttack_00" : "LeftAttack_01";
          } else {
            c.pose = Math.floor(act.t * 9) % 2 ? "SkillReady_00" : "SkillReady_01";
          }
        }
        if (p.isSummon) this.dimAlpha = Math.min(0.62, act.t * 1.15);
        if (act.t >= castDur) {
          const tgs = this.getActionTargets(act);
          const hasReflect = tgs.some((tg) => tg.statuses.has("reflect"));
          if (hasReflect && p.canReflect && p.targetSide === "enemies" && !c.isEnemy) {
            if (!act.skill.pierce_reflect) {
              act.phase = "reflect";
              act.t = 0;
              this.sfx.playReflect();
              const tg0 = tgs[0];
              this.particles.push({ kind: "ring", x: tg0.x, y: tg0.y - 6, r: 30, maxR: 40, color: "#68d8ff", life: 0.4, maxLife: 0.4 });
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
        if (act.t >= 0.36) {
          act.reflected = true;
          act.phase = "impact";
          act.t = 0;
          act.hitDone = 0;
        }
      } else if (act.phase === "impact") {
        const hitInt = p.multiHits >= 8 ? 0.11 : p.isRapid ? 0.16 : 0.18;
        if (!c.isEnemy && !act.extraOpts?.enchantSelf) {
          const tgs = this.getActionTargets(act);
          if (p.isJump && tgs[0]) {
            const dp = Math.min(1, act.t / 0.14);
            c.x = tgs[0].x + 28;
            c.jumpY = -(1 - dp) * 210;
            c.pose = "LeftAttack_01";
          } else if (p.isPhysical && tgs[0]) {
            c.x = tgs[0].x + 34;
            c.pose = Math.floor(act.t * 16) % 2 ? "LeftAttack_00" : "LeftAttack_01";
          }
        }
        const expected = Math.min(p.multiHits, Math.floor(act.t / hitInt) + 1);
        while (act.hitDone < expected) {
          this.executeHit(act, act.hitDone);
          act.hitDone++;
        }
        if (act.t >= p.multiHits * hitInt + 0.42) {
          act.phase = "settle";
          act.t = 0;
        }
      } else if (act.phase === "settle") {
        this.dimAlpha = Math.max(0, this.dimAlpha - dt * 2.0);
        if (!c.isEnemy) {
          const restX = c.baseX + (c.row === "back" ? 18 : 0);
          c.x += (restX - c.x) * Math.min(1, act.t / 0.2);
          c.jumpY = 0;
          c.pose = this.mode === "preview" && act.t > 0.16 ? "Win_00" : "Default_00";
        }
        if (act.t >= 0.44) {
          if (!c.isEnemy && !this.battleResult) c.pose = c.hp <= 0 ? "Down_00" : "Default_00";
          if (this.mode === "preview") c.atb = 0;
          this.bannerText = "";
          this.activeAction = null;
          this.checkBattleEnd();
          if (this.mode === "live") this.renderCommandBar();
        }
      }
    }

    drawFFWindow(x, y, w, h, goldBorder = false) {
      const ctx = this.ctx;
      const grad = ctx.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, "#1d3272");
      grad.addColorStop(1, "#0b1433");
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = goldBorder ? "#ffd86b" : "#d8e6ff";
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
      ctx.strokeStyle = goldBorder ? "#9e6f18" : "#4d6db8";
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
          ctx.strokeStyle = "rgba(255, 224, 110, 0.85)";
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

      // 2. Encounter Boss Backdrop (e.g. Neo Exdeath giant composite sprite behind 4 target parts!)
      const enc = this.getEncounterPreset();
      const anyEnemyAlive = this.units.enemies.some((e) => e.hp > 0);
      if (enc?.backdrop_sprite && anyEnemyAlive) {
        const bimg = this.loadImg(enc.backdrop_sprite);
        if (bimg && bimg.complete && bimg.naturalWidth > 0) {
          const ratio = Math.min(188 / bimg.naturalWidth, 174 / bimg.naturalHeight, 2.0);
          const dw = Math.round(bimg.naturalWidth * ratio);
          const dh = Math.round(bimg.naturalHeight * ratio);
          const hurtAny = this.units.enemies.some((e) => e.hurtTimer > 0 && Math.floor(e.hurtTimer * 24) % 2 === 0);
          if (!hurtAny) {
            ctx.drawImage(bimg, Math.round(118 - dw / 2), Math.round(112 - dh / 2), dw, dh);
          }
        }
      }

      // 2.5 Enemies + Selected Target Marker
      const selEnemy = this.getSelectedEnemy();
      for (const en of this.units.enemies) {
        if (en.hp <= 0) continue;
        const img = en.src ? this.loadImg(en.src) : null;
        const blink = en.hurtTimer > 0 && Math.floor(en.hurtTimer * 24) % 2 === 0;
        const knock = en.hurtTimer > 0 ? -Math.sin(en.hurtTimer * 25) * 6 : 0;

        if (!blink && img && img.complete && img.naturalWidth > 0) {
          ctx.fillStyle = "rgba(0,0,0,0.4)";
          ctx.beginPath();
          ctx.ellipse(en.x, en.y + 24, 22, 6, 0, 0, Math.PI * 2);
          ctx.fill();
          const maxDim = this.units.enemies.length >= 4 ? 54 : en.isBoss ? 128 : 58;
          const ratio = Math.min(maxDim / img.naturalWidth, maxDim / img.naturalHeight, 2.0);
          const dw = Math.round(img.naturalWidth * ratio);
          const dh = Math.round(img.naturalHeight * ratio);
          ctx.drawImage(img, Math.round(en.x - dw / 2 + knock), Math.round(en.y - dh / 2), dw, dh);
        } else if (!en.src) {
          // Invisible body-part cursor orb for Neo Exdeath 4-part segments
          ctx.fillStyle = en === selEnemy ? "rgba(255, 224, 102, 0.35)" : "rgba(160, 195, 255, 0.16)";
          ctx.strokeStyle = en === selEnemy ? "#ffe066" : "rgba(180, 210, 255, 0.5)";
          ctx.lineWidth = en === selEnemy ? 2 : 1;
          ctx.beginPath();
          ctx.arc(en.x, en.y, 13, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        if (en.invincibleBarrier) {
          ctx.strokeStyle = "rgba(130, 180, 255, 0.78)";
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.arc(en.x, en.y, 34, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        if (en.statuses.has("reflect")) {
          ctx.strokeStyle = "rgba(104, 224, 255, 0.72)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(en.x + 22, en.y, 24, -Math.PI * 0.45, Math.PI * 0.45);
          ctx.stroke();
        }
        // Golden target pointer over clicked/active target
        if (en === selEnemy && this.units.enemies.length > 1) {
          ctx.fillStyle = "#ffe066";
          ctx.beginPath();
          ctx.moveTo(en.x, en.y - 24);
          ctx.lineTo(en.x - 6, en.y - 34);
          ctx.lineTo(en.x + 6, en.y - 34);
          ctx.closePath();
          ctx.fill();
        }
      }

      // 3. Party
      const activeMenuPc = this.mode === "live" ? this.getActiveMenuPlayer() : null;
      for (const pc of this.units.party) {
        const poseKey = pc.hp <= 0 ? (pc.poses?.Down_00 ? "Down_00" : "Damage_00") : pc.pose;
        const img = this.loadImg(pc.poses?.[poseKey] || pc.poses?.Default_00);
        const blink = pc.hurtTimer > 0 && Math.floor(pc.hurtTimer * 24) % 2 === 0;

        ctx.fillStyle = "rgba(0,0,0,0.4)";
        ctx.beginPath();
        ctx.ellipse(pc.x, pc.y + 18, pc.airborne ? 7 : 12, 4, 0, 0, Math.PI * 2);
        ctx.fill();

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

        if (!blink && !pc.airborne && img && img.complete && img.naturalWidth > 0) {
          // Blink ghost afterimage
          if (pc.blinkStacks > 0) {
            ctx.save();
            ctx.globalAlpha = 0.35;
            ctx.drawImage(img, Math.round(pc.x - 15), Math.round(pc.y - 21 + pc.jumpY), 42, 42);
            ctx.restore();
          }
          ctx.save();
          if (pc.hp <= 0) ctx.globalAlpha = 0.5;
          ctx.drawImage(img, Math.round(pc.x - 21), Math.round(pc.y - 21 + pc.jumpY), 42, 42);
          ctx.restore();

          // Equipped weapon sprite swing (or Spellblade aura)
          if (
            this.activeAction?.caster === pc &&
            this.activeAction.profile.isPhysical &&
            (this.activeAction.phase === "impact" || (this.activeAction.phase === "cast" && this.activeAction.profile.isSpellblade))
          ) {
            const weapSrc = pc.weapon?.sprite || this.simData.sword_sprite;
            const sw = this.loadImg(weapSrc);
            if (sw && sw.complete && sw.naturalWidth > 0) {
              ctx.save();
              ctx.translate(pc.x - 16, pc.y - 4 + pc.jumpY);
              ctx.rotate(this.activeAction.phase === "impact" ? -0.9 + Math.sin(this.activeAction.t * 30) * 0.85 : -0.3);
              if (pc.spellblade) {
                ctx.shadowColor = ATTR_COLORS[pc.spellblade.attrCode]?.[1] || "#ffe066";
                ctx.shadowBlur = 10;
              }
              ctx.drawImage(sw, -18, -10, 26, 20);
              ctx.restore();
            }
          }
        }

        // Spellblade / Haste subtle aura border
        if (pc.spellblade && pc.hp > 0 && !pc.airborne) {
          const scol = ATTR_COLORS[pc.spellblade.attrCode]?.[1] || "#ffe066";
          ctx.strokeStyle = scol;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(pc.x - 14, pc.y - 4, 4, 0, Math.PI * 2);
          ctx.stroke();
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

      // 7. Top Action / Boss Korean Dialogue Banner!
      if (this.dialogueText) {
        const bw = Math.min(480, Math.max(220, this.dialogueText.length * 10 + 48));
        const bx = Math.round((W - bw) / 2);
        this.drawFFWindow(bx, 6, bw, 28, true);
        ctx.fillStyle = "#ffe991";
        ctx.font = "bold 11px Pretendard, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(`「${this.dialogueText.slice(0, 44)}」`, W / 2, 24);
        ctx.textAlign = "left";
      } else {
        const banner = this.battleResult === "victory" ? "★ VICTORY! ★" : this.battleResult === "defeat" ? "GAME OVER" : this.bannerText;
        if (banner) {
          const bw = Math.min(360, Math.max(170, banner.length * 13 + 56));
          const bx = Math.round((W - bw) / 2);
          this.drawFFWindow(bx, 8, bw, 24, false);
          ctx.fillStyle = this.battleResult === "victory" ? "#ffe066" : "#ffffff";
          ctx.font = "bold 12px Pretendard, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(banner, W / 2, 24);
          ctx.textAlign = "left";
        }
      }

      // 7.5 Golem Physical Shield Badge (top-right stage)
      if (this.fieldState.golemHp > 0) {
        this.drawFFWindow(W - 134, 6, 128, 22, false);
        ctx.font = "bold 10px monospace";
        ctx.fillStyle = "#ffe082";
        ctx.fillText(`🗿골렘 ${this.fieldState.golemHp}/${this.fieldState.golemMaxHp}`, W - 126, 20);
      }

      // 8. Damage / Heal / Status Popups
      for (const pp of this.popups) {
        ctx.save();
        ctx.font = "bold 15px monospace";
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

      // 9. Bottom Classic Blue HUD (supports up to 5 enemies cleanly + 4 party members with status chips!)
      this.drawFFWindow(0, STAGE_H, 184, H - STAGE_H);
      this.drawFFWindow(184, STAGE_H, W - 184, H - STAGE_H);

      const enCount = this.units.enemies.length;
      const enRowH = enCount >= 5 ? 15 : enCount === 4 ? 19 : 22;
      this.units.enemies.forEach((en, i) => {
        const ry = STAGE_H + 15 + i * enRowH;
        const isSel = en === selEnemy;
        ctx.font = enCount >= 5 ? "bold 9px Pretendard, sans-serif" : "bold 10px Pretendard, sans-serif";
        ctx.fillStyle = en.hp <= 0 ? "#5a6887" : isSel ? "#ffe270" : "#ffffff";
        const shortEn = en.name.length > 13 ? en.name.slice(0, 12) + "…" : en.name;
        ctx.fillText(`${isSel ? "▶" : ""}${shortEn}`, 8, ry);
        const pct = Math.max(0, en.hp / en.maxHp);
        ctx.fillStyle = "#0b1124";
        ctx.fillRect(8, ry + 3, 166, 4);
        ctx.fillStyle = en.invincibleBarrier ? "#6ea8ff" : pct > 0.35 ? "#ff687d" : "#ffae42";
        ctx.fillRect(8, ry + 3, Math.round(166 * pct), 4);
        ctx.font = "9px monospace";
        ctx.fillStyle = "#bfd0f5";
        ctx.textAlign = "right";
        ctx.fillText(`${en.hp}/${en.maxHp}`, 174, ry);
        ctx.textAlign = "left";
      });

      this.units.party.forEach((pc, i) => {
        const ry = STAGE_H + 17 + i * 20;
        const isSelAlly = i === this.selectedAllyIdx;
        ctx.fillStyle = pc === activeMenuPc ? "#ffe270" : pc.hp <= 0 ? "#6e7a99" : isSelAlly ? "#96e0ff" : "#ffffff";
        ctx.font = "bold 10px Pretendard, sans-serif";
        ctx.fillText(pc.airborne ? `↑${pc.shortName}` : pc.shortName, 192, ry);

        ctx.font = "10px monospace";
        ctx.fillStyle = pc.hp < pc.maxHp * 0.3 ? "#ff8282" : "#e5f0ff";
        ctx.fillText(`HP${String(pc.hp).padStart(4, " ")}`, 238, ry);
        ctx.fillStyle = "#76e4ff";
        ctx.fillText(`MP${String(pc.mp).padStart(3, " ")}`, 298, ry);

        // Mini status badges (up to 3)
        let bx = 344;
        const sts = Array.from(pc.statuses).slice(0, 3);
        sts.forEach((sk) => {
          const meta = STATUS_TAGS[sk];
          if (!meta) return;
          ctx.fillStyle = meta.bg;
          ctx.fillRect(bx, ry - 9, 13, 10);
          ctx.fillStyle = "#fff";
          ctx.font = "bold 8px sans-serif";
          ctx.fillText(meta.txt, bx + 2, ry - 1);
          bx += 14;
        });

        // ATB bar (0..100)
        const pct = Math.max(0, Math.min(1, pc.atb / 100));
        ctx.fillStyle = "#080e22";
        ctx.fillRect(394, ry - 8, 106, 7);
        ctx.strokeStyle = pc.statuses.has("haste") ? "#ffe066" : "#6c8cd6";
        ctx.lineWidth = 1;
        ctx.strokeRect(394, ry - 8, 106, 7);
        ctx.fillStyle = pct >= 1 ? "#ffe066" : pc.statuses.has("haste") ? "#ff9f43" : "#4cc3ff";
        ctx.fillRect(395, ry - 7, Math.round(104 * pct), 5);
      });

      ctx.restore();
    }
  }

  window.FF5BattleSimulator = FF5BattleSimulator;
})();
