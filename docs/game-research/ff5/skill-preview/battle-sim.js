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
    { key: "gaia", label: "지형 (풍수사 · 36배경 연동!)" },
    { key: "dance", label: "춤 (무용수 · 빨간구두 검무50%!)" },
    { key: "animals", label: "동물 (사냥꾼 · 9종 야생 호출)" },
    { key: "call_summon", label: "불러내기 (0MP 15소환수 랜덤)" },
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
    venom: { txt: "맹", bg: "#6c24a8" },
    blind: { txt: "암", bg: "#4a5368" },
    sleep: { txt: "수", bg: "#4e619e" },
    silence: { txt: "침", bg: "#7b5e8c" },
    confuse: { txt: "혼", bg: "#d44d8a" },
    berserk: { txt: "광", bg: "#d93434" },
    paralyze: { txt: "마", bg: "#c49422" },
    float: { txt: "부", bg: "#3fa7d6" },
    petrify: { txt: "석", bg: "#7d828f" },
    toad: { txt: "개", bg: "#2ca84a" },
    mini: { txt: "소", bg: "#3b84d4" },
  };

  const BATTLE_ITEMS = [
    { id: 10001, ko: "포션", en: "Potion", category: "item", category_ko: "아이템", power: 50, mp: 0, accuracy: 100, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "아군 단일", process_prog: "HEAL", pierce_reflect: true, boss_immune: false, conditions: [] },
    { id: 10002, ko: "하이 포션", en: "Hi-Potion", category: "item", category_ko: "아이템", power: 180, mp: 0, accuracy: 100, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "아군 단일", process_prog: "HEAL", pierce_reflect: true, boss_immune: false, conditions: [] },
    { id: 10003, ko: "에테르", en: "Ether", category: "item", category_ko: "아이템", power: 60, mp: 0, accuracy: 100, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "아군 단일", process_prog: "HEAL_MP", pierce_reflect: true, boss_immune: false, conditions: [] },
    { id: 10004, ko: "엘릭서", en: "Elixir", category: "item", category_ko: "아이템", power: 0, mp: 0, accuracy: 100, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "아군 단일", process_prog: "ELIXIR", pierce_reflect: true, boss_immune: false, conditions: [] },
    { id: 10005, ko: "피닉스의 깃털", en: "Phoenix Down", category: "item", category_ko: "아이템", power: 0, mp: 0, accuracy: 100, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "아군 단일", process_prog: "CURE_DEAD", pierce_reflect: true, boss_immune: false, conditions: [] },
    { id: 10006, ko: "금침", en: "Gold Needle", category: "item", category_ko: "아이템", power: 0, mp: 0, accuracy: 100, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "적 단일", process_prog: "None", pierce_reflect: true, boss_immune: false, conditions: [] },
    { id: 10007, ko: "풍마의 수리검", en: "Fuma Shuriken", category: "item", category_ko: "투척", power: 185, mp: 0, accuracy: 100, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "적 단일", process_prog: "None", pierce_reflect: true, boss_immune: false, conditions: [] },
    { id: 10008, ko: "거인의 약", en: "Giant's Drink", category: "item", category_ko: "조합", power: 0, mp: 0, accuracy: 100, hits: 1, attr: { id: 0, ko: "무속성", code: "none" }, range_ko: "아군 단일", process_prog: "GROWTH_POTION", pierce_reflect: true, boss_immune: false, conditions: [] },
  ];

  // 16-bit Chiptune Battle BGM Sequencer (Web Audio motifs matching FF5 encounter themes)
  const BGM_PATTERNS = {
    normal: {
      tempo: 152,
      lead: [330, 392, 440, 494, 523, 494, 440, 392, 330, 440, 494, 587, 523, 494, 440, 392],
      bass: [110, 110, 147, 147, 165, 165, 131, 147, 110, 110, 131, 131, 147, 147, 165, 131],
    },
    boss: {
      tempo: 164,
      lead: [294, 349, 440, 415, 440, 523, 440, 349, 330, 392, 494, 466, 494, 587, 494, 392],
      bass: [73, 73, 147, 73, 87, 87, 175, 87, 82, 82, 165, 82, 98, 98, 196, 98],
    },
    bridge: {
      tempo: 174,
      lead: [440, 523, 587, 659, 587, 523, 494, 440, 523, 587, 659, 784, 659, 587, 523, 494],
      bass: [110, 220, 110, 220, 131, 262, 147, 294, 165, 330, 147, 294, 131, 262, 123, 247],
    },
    final: {
      tempo: 168,
      lead: [262, 311, 370, 392, 466, 392, 370, 311, 294, 349, 415, 440, 523, 440, 415, 349],
      bass: [65, 131, 73, 147, 78, 156, 87, 175, 73, 147, 82, 165, 87, 175, 98, 196],
    },
  };

  class RetroSfx {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.bgmEnabled = false;
      this.bgmTimer = 0;
      this.bgmStep = 0;
      this.bgmTheme = "normal";
    }
    startBgm(theme = "normal") {
      this.bgmTheme = BGM_PATTERNS[theme] ? theme : "normal";
      if (!this.bgmEnabled) return;
      this.stopBgm();
      this.bgmStep = 0;
      const pat = BGM_PATTERNS[this.bgmTheme];
      const stepMs = Math.round((60000 / pat.tempo) / 2);
      const tick = () => {
        if (!this.bgmEnabled) return;
        const ctx = this.ensure();
        if (!ctx) return;
        const i = this.bgmStep % pat.lead.length;
        this.bgmStep++;
        const lf = pat.lead[i];
        const bf = pat.bass[i];
        this.tone(lf, (stepMs / 1000) * 0.82, "square", 0.024, lf, 0);
        this.tone(bf, (stepMs / 1000) * 0.9, "triangle", 0.032, bf, 0);
      };
      tick();
      this.bgmTimer = window.setInterval(tick, stepMs);
    }
    stopBgm() {
      if (this.bgmTimer) {
        clearInterval(this.bgmTimer);
        this.bgmTimer = 0;
      }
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
      this.armorsById = new Map((this.simData.armors || []).map((a) => [a.id, a]));
      this.bossMessages = this.simData.boss_messages || {};

      // Merge catalog abilities + all AI-referenced enemy abilities into abilitiesById
      this.abilitiesById = new Map();
      Object.values(this.simData.ai_abilities || {}).forEach((a) => {
        if (a && a.id) this.abilitiesById.set(a.id, a);
      });
      (catalog.entries || []).forEach((e) => {
        if (e.kind === "ability") this.abilitiesById.set(e.id, e);
      });

      // Persistent 4-Party Custom Configuration (Job / Weapon / Armor / Accessory / Sub-Ability / Galuf↔Krile)
      this.partyConfig = (this.simData.party || []).slice(0, 4).map((p, idx) => ({
        pid: p.id,
        name: p.name,
        jobId: p.default_job || [1, 5, 7, 20][idx] || 1,
        weaponKey: p.default_weapon || ["excalibur", "sages_staff", "ragnarok", "chicken_knife"][idx] || "excalibur",
        armorId: p.default_armor || [67, 30, 12, 42][idx] || 0,
        accId: p.default_acc || [79, 84, 82, 80][idx] || 0,
        subKey: p.default_sub || ["rapid_fire", "dualcast", "dual_wield", "spellblade"][idx] || "rapid_fire",
        row: p.default_row || (idx === 1 ? "back" : "front"),
        bonus: p.bonus || { str: 2, vit: 2, agi: 2, mag: 2 },
      }));

      this.retroSfx = new RetroSfx();
      this.sfx = window.FF5AudioPlayer
        ? new window.FF5AudioPlayer(this.simData.audio || {}, this.retroSfx)
        : this.retroSfx;
      this.vfxPlayer = window.FF5VfxPlayer ? new window.FF5VfxPlayer("sprites/vfx/", "data/vfx.json") : null;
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
      this.masterInherit = true;
      this.speedMult = 1;
      this.scopeOverride = "default"; // default | single | all

      // Drawer & Phase 11 Battle State
      this.activeDrawer = ""; // "" | "magic" | "mix" | "item"
      this.drawerSchool = "black";
      this.mixIng1 = 1;
      this.mixIng2 = 20;
      this.lastPlayerAction = null;
      this.quickState = null; // { actor, remaining }
      this.stolenLog = [];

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
      if (this.vfxPlayer) this.vfxPlayer.clear();
      this.shakeTime = 0;
      this.flashAlpha = 0;
      this.flashColor = "#ffffff";
      this.dimAlpha = 0;
      this.backdropDeathTimer = 0;
      this.backdropDeathMax = 0;
      this.encountTimer = 0;
      this.encountMax = 0.62;
      this.encountType = "screenscale";
      this._isScrubbingVfx = false;
      this.logs = [];

      // Phase 15 Interactive VFX & Sound Studio State
      this.studioOpen = false;
      this.studioTab = "timeline";
      this.audioCatalog = null;
      this.audioCatalogPromise = null;
      this.studioSeGroup = "all";
      this.studioSeQuery = "";
      this.studioExtraQuery = "";
      this.studioLoopVfx = false;
      this.studioTlStartTs = 0;
      this.studioTlTotalDur = 0;
      this.studioTlLoopTimer = 0;
      this._lastStudioHudTick = 0;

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
      this.selVfx = document.getElementById("simVfxSelect");
      this.btnPlayVfx = document.getElementById("simPlayVfxBtn");
      this.chkVfxHud = document.getElementById("simVfxHudCheck");
      this.audioNowEl = document.getElementById("simAudioNow");
      this.chkReflect = document.getElementById("simReflectCheck");
      this.btnReplay = document.getElementById("simReplayBtn");
      this.btnMode = document.getElementById("simModeBtn");
      this.btnAtbMode = document.getElementById("simAtbModeBtn");
      this.btnPartyToggle = document.getElementById("simPartyToggleBtn");
      this.partyPanel = document.getElementById("simPartyPanel");
      this.partyGrid = document.getElementById("simPartyGrid");
      this.chkMasterInherit = document.getElementById("simMasterInheritCheck");
      this.btnSpeed = document.getElementById("simSpeedBtn");
      this.btnAudioMode = document.getElementById("simAudioModeBtn");
      this.btnSfx = document.getElementById("simSfxBtn");
      this.btnBgm = document.getElementById("simBgmBtn");
      this.btnClose = document.getElementById("simCloseBtn");
      this.cmdBar = document.getElementById("simCommandBar");
      this.cmdActorEl = document.getElementById("simCmdActor");
      this.targetHintEl = document.getElementById("simTargetHint");
      this.btnScopeToggle = document.getElementById("simScopeToggleBtn");
      this.cmdBtnsEl = document.getElementById("simCmdButtons");
      this.cmdDrawerEl = document.getElementById("simCmdDrawer");

      this.selMonster.innerHTML = this.encounters
        .map((enc) => `<option value="${enc.key}">${enc.ko} — ${enc.subtitle || enc.en}</option>`)
        .join("");
      this.selBg.innerHTML = this.simData.backgrounds
        .map((b) => `<option value="${b.id}">${b.label}</option>`)
        .join("");

      if (this.selVfx) {
        const showcase = this.simData.vfx_showcase || [];
        const allIdx = this.simData.vfx_index || [];
        const extraIdx = this.simData.vfx_extra_index || [];
        const scOpts = showcase.map((x) => `<option value="${x.an}">${x.label}</option>`).join("");
        const allOpts = allIdx
          .map((x) => `<option value="${x.an}">${x.an} (PS:${x.ps}${x.spr ? ` SPR:${x.spr}` : ""}${x.tr ? ` TR:${x.tr}` : ""}${x.ac ? ` ANIM:${x.ac}` : ""}${x.sfx ? ` FX:${x.sfx}` : ""}${x.se ? ` SE:${x.se}` : ""} · ${x.dur}s)</option>`)
          .join("");
        const exOpts = extraIdx
          .map((x) => {
            const tag = x.an.startsWith("encount_") ? "[인카운터]" : "[이벤트]";
            return `<option value="${x.an}">${tag} ${x.an} (PS:${x.ps}${x.spr ? ` SPR:${x.spr}` : ""}${x.tr ? ` TR:${x.tr}` : ""}${x.ac ? ` ANIM:${x.ac}` : ""} · ${x.dur}s)</option>`;
          })
          .join("");
        this.selVfx.innerHTML =
          `<optgroup label="★ 대표 FF5 원작 연출 (${showcase.length}종)">${scOpts}</optgroup>` +
          `<optgroup label="전체 추출 전투 이펙트 (${allIdx.length}종)">${allOpts}</optgroup>` +
          (extraIdx.length ? `<optgroup label="🌠 이벤트·필드·인카운터 VFX (${extraIdx.length}종 · 478/478 완전복원)">${exOpts}</optgroup>` : "");
        // Prefetch selected VFX's authentic SE WAV so clicking Play has 0ms audio latency
        this.selVfx.addEventListener("change", () => {
          const an = this.selVfx.value;
          if (this.vfxPlayer && this.vfxPlayer.resetLayerFilters) this.vfxPlayer.resetLayerFilters();
          if (an && this.vfxPlayer) {
            this.vfxPlayer.ensureLoaded().then(() => {
              const def = this.vfxPlayer.getDef(an);
              if (this.sfx.loadSeBuffer) {
                (def?.cues || []).forEach((c) => c?.f && this.sfx.loadSeBuffer(c.f));
                if (def?.cse?.f) this.sfx.loadSeBuffer(def.cse.f);
              }
              if (this.studioOpen) {
                if (this.studioTab === "vfx_layers") this.renderStudioLayers();
                else this.renderStudioTimeline();
              }
            });
          }
        });
      }
      if (this.btnPlayVfx) {
        this.btnPlayVfx.addEventListener("click", () => this.playSelectedVfxDirect());
      }
      if (this.chkVfxHud) {
        this.chkVfxHud.addEventListener("change", () => {
          if (this.vfxPlayer) this.vfxPlayer.showHud = this.chkVfxHud.checked;
        });
      }

      // Phase 15 + Phase 16 Studio DOM bindings
      this.btnStudioToggle = document.getElementById("simStudioToggleBtn");
      this.studioPanel = document.getElementById("simStudioPanel");
      this.studioTabsEl = document.getElementById("studioTabs");
      this.studioPaneTimeline = document.getElementById("studioTabTimeline");
      this.studioPaneLayers = document.getElementById("studioTabLayers");
      this.studioPaneSeLib = document.getElementById("studioTabSeLib");
      this.studioPaneBgmBox = document.getElementById("studioTabBgmBox");
      this.studioLayerReplayBtn = document.getElementById("studioLayerReplayBtn");
      this.studioVfxPauseBtn = document.getElementById("studioVfxPauseBtn");
      this.studioStepBackBtn = document.getElementById("studioStepBackBtn");
      this.studioStepFwdBtn = document.getElementById("studioStepFwdBtn");
      this.studioVfxScrub = document.getElementById("studioVfxScrub");
      this.studioScrubTime = document.getElementById("studioScrubTime");
      this.studioVfxSpeedSel = document.getElementById("studioVfxSpeedSel");
      this.studioResetLayersBtn = document.getElementById("studioResetLayersBtn");
      this.studioLayerSummary = document.getElementById("studioLayerSummary");
      this.studioLayersBox = document.getElementById("studioLayersBox");
      this.studioMasterVol = document.getElementById("studioMasterVol");
      this.studioSeVol = document.getElementById("studioSeVol");
      this.studioBgmVol = document.getElementById("studioBgmVol");
      this.studioStopAudioBtn = document.getElementById("studioStopAudioBtn");
      this.studioPlayBothBtn = document.getElementById("studioPlayBothBtn");
      this.studioPlaySeOnlyBtn = document.getElementById("studioPlaySeOnlyBtn");
      this.studioPlayCritBtn = document.getElementById("studioPlayCritBtn");
      this.studioLoopVfxCheck = document.getElementById("studioLoopVfxCheck");
      this.studioTlMeta = document.getElementById("studioTlMeta");
      this.studioTimelineBox = document.getElementById("studioTimelineBox");
      this.studioSeSearch = document.getElementById("studioSeSearch");
      this.studioSeCount = document.getElementById("studioSeCount");
      this.studioSeGroups = document.getElementById("studioSeGroups");
      this.studioSeList = document.getElementById("studioSeList");
      this.studioBgmList = document.getElementById("studioBgmList");
      this.studioExtraVfxSearch = document.getElementById("studioExtraVfxSearch");
      this.studioExtraVfxList = document.getElementById("studioExtraVfxList");

      if (this.btnStudioToggle) {
        this.btnStudioToggle.addEventListener("click", () => this.toggleStudio());
      }
      if (this.studioTabsEl) {
        this.studioTabsEl.querySelectorAll(".studio-tab-btn").forEach((btn) => {
          btn.addEventListener("click", () => this.switchStudioTab(btn.dataset.stab));
        });
      }
      if (this.studioMasterVol) {
        this.studioMasterVol.addEventListener("input", () => {
          if (this.sfx.setMasterVolume) this.sfx.setMasterVolume(Number(this.studioMasterVol.value) / 100);
        });
      }
      if (this.studioSeVol) {
        this.studioSeVol.addEventListener("input", () => {
          if (this.sfx.setSeVolume) this.sfx.setSeVolume(Number(this.studioSeVol.value) / 100);
        });
      }
      if (this.studioBgmVol) {
        this.studioBgmVol.addEventListener("input", () => {
          if (this.sfx.setBgmVolume) this.sfx.setBgmVolume(Number(this.studioBgmVol.value) / 100);
        });
      }
      if (this.studioStopAudioBtn) {
        this.studioStopAudioBtn.addEventListener("click", () => {
          this.stopStudioLoop();
          if (this.sfx.stopAllSe) this.sfx.stopAllSe();
          this.sfx.bgmEnabled = false;
          this.sfx.stopBgm();
          this.updateAudioBadge("⏹ 사운드 정지됨");
          if (this.studioOpen && this.studioTab === "bgm_box") this.renderStudioBgmAndExtra();
        });
      }
      if (this.studioPlayBothBtn) {
        this.studioPlayBothBtn.addEventListener("click", () => this.playSelectedVfxDirect());
      }
      if (this.studioLayerReplayBtn) {
        this.studioLayerReplayBtn.addEventListener("click", () => {
          if (this.vfxPlayer && this.vfxPlayer.setPaused) {
            this.vfxPlayer.setPaused(false);
            if (this.studioVfxPauseBtn) this.studioVfxPauseBtn.textContent = "⏸ 일시정지";
          }
          this.playSelectedVfxDirect();
        });
      }
      if (this.studioVfxPauseBtn) {
        this.studioVfxPauseBtn.addEventListener("click", () => {
          if (!this.vfxPlayer || !this.vfxPlayer.setPaused) return;
          const nextP = !this.vfxPlayer.paused;
          this.vfxPlayer.setPaused(nextP);
          this.studioVfxPauseBtn.textContent = nextP ? "▶ 재개" : "⏸ 일시정지";
          this.studioVfxPauseBtn.classList.toggle("live-active", nextP);
        });
      }
      const ensurePrimaryPrimedForScrub = () => {
        if (!this.vfxPlayer || !this.selVfx) return false;
        const an = this.selVfx.value;
        if (!an || !this.vfxPlayer.hasDef(an)) return false;
        if (!this.vfxPlayer.lastPlayArgs || this.vfxPlayer.lastPlayArgs.assetName !== an) {
          const isHealOrBuff = /cure|curaga|raise|protect|shell|blink|haste|regen|float|carbuncle|golem|mightyguard|phoenix/.test(an);
          const tgs = isHealOrBuff ? this.units.party : this.units.enemies;
          const caster = this.units.party[0] || { x: 380, y: 110, isEnemy: false };
          this.vfxPlayer.clear();
          this.vfxPlayer.play(an, { targets: tgs, caster, isAll: tgs.length > 1, label: an });
        }
        return true;
      };
      const syncScrubUi = (info) => {
        if (!info) return;
        if (this.studioVfxScrub) {
          const pct = info.dur > 0 ? Math.max(0, Math.min(1000, Math.round((info.t / info.dur) * 1000))) : 0;
          this.studioVfxScrub.value = String(pct);
        }
        if (this.studioScrubTime) {
          this.studioScrubTime.textContent = `${info.t.toFixed(2)} / ${info.dur.toFixed(2)}s`;
        }
        if (this.studioVfxPauseBtn && info.paused) {
          this.studioVfxPauseBtn.textContent = "▶ 재개";
          this.studioVfxPauseBtn.classList.add("live-active");
        }
      };
      if (this.studioStepBackBtn) {
        this.studioStepBackBtn.addEventListener("click", () => {
          if (!ensurePrimaryPrimedForScrub() || !this.vfxPlayer.stepPrimary) return;
          syncScrubUi(this.vfxPlayer.stepPrimary(-1 / 30));
        });
      }
      if (this.studioStepFwdBtn) {
        this.studioStepFwdBtn.addEventListener("click", () => {
          if (!ensurePrimaryPrimedForScrub() || !this.vfxPlayer.stepPrimary) return;
          syncScrubUi(this.vfxPlayer.stepPrimary(1 / 30));
        });
      }
      if (this.studioVfxScrub) {
        this.studioVfxScrub.addEventListener("pointerdown", () => { this._isScrubbingVfx = true; });
        this.studioVfxScrub.addEventListener("pointerup", () => { this._isScrubbingVfx = false; });
        this.studioVfxScrub.addEventListener("change", () => { this._isScrubbingVfx = false; });
        this.studioVfxScrub.addEventListener("input", () => {
          if (!ensurePrimaryPrimedForScrub() || !this.vfxPlayer.seekPrimaryTo) return;
          const info = this.vfxPlayer.getPrimaryTime();
          if (!info) return;
          const targetT = (Number(this.studioVfxScrub.value) / 1000) * info.dur;
          syncScrubUi(this.vfxPlayer.seekPrimaryTo(targetT));
        });
      }
      if (this.studioVfxSpeedSel) {
        this.studioVfxSpeedSel.addEventListener("change", () => {
          if (this.vfxPlayer && this.vfxPlayer.setTimeScale) {
            this.vfxPlayer.setTimeScale(Number(this.studioVfxSpeedSel.value) || 1);
          }
        });
      }
      if (this.studioResetLayersBtn) {
        this.studioResetLayersBtn.addEventListener("click", () => {
          if (this.vfxPlayer && this.vfxPlayer.resetLayerFilters) {
            this.vfxPlayer.resetLayerFilters();
            this.renderStudioLayers();
          }
        });
      }
      if (this.studioPlaySeOnlyBtn) {
        this.studioPlaySeOnlyBtn.addEventListener("click", () => this.playSelectedVfxSeOnly(false));
      }
      if (this.studioPlayCritBtn) {
        this.studioPlayCritBtn.addEventListener("click", () => this.playSelectedVfxSeOnly(true));
      }
      if (this.studioLoopVfxCheck) {
        this.studioLoopVfxCheck.addEventListener("change", () => {
          this.studioLoopVfx = this.studioLoopVfxCheck.checked;
          if (this.studioLoopVfx) this.playSelectedVfxDirect();
          else this.stopStudioLoop();
        });
      }
      if (this.studioSeSearch) {
        this.studioSeSearch.addEventListener("input", () => {
          this.studioSeQuery = this.studioSeSearch.value.trim().toLowerCase();
          this.renderStudioSeBrowser();
        });
      }
      if (this.studioExtraVfxSearch) {
        this.studioExtraVfxSearch.addEventListener("input", () => {
          this.studioExtraQuery = this.studioExtraVfxSearch.value.trim().toLowerCase();
          this.renderStudioBgmAndExtra();
        });
      }

      this.selMonster.addEventListener("change", () => {
        this.encounterKey = this.selMonster.value;
        const enc = this.getEncounterPreset();
        if (enc?.default_bg) {
          this.bgId = enc.default_bg;
          this.selBg.value = this.bgId;
        }
        this.startBattle(true);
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
        this.startBattle(this.mode === "live");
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
      if (this.btnAudioMode) {
        this.btnAudioMode.addEventListener("click", () => {
          const nextMode = this.sfx.mode === "authentic" ? "chiptune" : "authentic";
          if (this.sfx.setMode) this.sfx.setMode(nextMode);
          this.btnAudioMode.textContent = nextMode === "authentic" ? "🎧 원작 음원" : "🎹 칩튠";
          this.btnAudioMode.classList.toggle("live-active", nextMode === "authentic");
          this.updateAudioBadge(nextMode === "authentic" ? "🎧 원작 HCA→WAV 활성" : "🎹 16비트 칩튠 모드");
        });
      }
      this.btnSfx.addEventListener("click", () => {
        const nextOn = !this.sfx.enabled;
        if (this.sfx.setEnabled) this.sfx.setEnabled(nextOn);
        else this.sfx.enabled = nextOn;
        this.btnSfx.textContent = nextOn ? "🔊 SFX ON" : "🔇 SFX OFF";
      });
      if (this.sfx && "onBgmStateChange" in this.sfx) {
        this.sfx.onBgmStateChange = (state, theme, meta) => {
          if (!this.btnBgm) return;
          const shortTitle = meta ? meta.title.split(" (")[0] : theme;
          if (!this.sfx.bgmEnabled && theme !== "victory") {
            this.btnBgm.textContent = "🎵 원작 BGM OFF";
            this.btnBgm.classList.remove("live-active");
          } else if (state === "loading") {
            this.btnBgm.textContent = `🎵 로딩: ${shortTitle}...`;
            this.btnBgm.classList.add("live-active");
          } else if (state === "playing") {
            const prefix = this.sfx.mode === "authentic" ? "🎵" : "🎹";
            this.btnBgm.textContent = `${prefix} ${shortTitle}`;
            this.btnBgm.classList.add("live-active");
            if (meta) this.updateAudioBadge(`🎵 ${shortTitle}${meta.ls != null ? ` (루프 ${meta.ls.toFixed(1)}s)` : ""}`);
          } else if (state === "error") {
            this.btnBgm.textContent = "🎵 BGM 로드 실패";
          }
          if (this.studioOpen && this.studioTab === "bgm_box") {
            this.renderStudioBgmAndExtra();
          }
        };
      }
      if (this.btnBgm) {
        this.btnBgm.addEventListener("click", () => {
          this.sfx.bgmEnabled = !this.sfx.bgmEnabled;
          if (this.sfx.bgmEnabled) {
            this.btnBgm.classList.add("live-active");
            this.sfx.startBgm(this.getEncounterPreset()?.bgm_theme || "normal");
          } else {
            this.sfx.stopBgm();
            this.btnBgm.textContent = "🎵 원작 BGM OFF";
            this.btnBgm.classList.remove("live-active");
          }
        });
      }
      if (this.chkMasterInherit) {
        this.chkMasterInherit.addEventListener("change", () => {
          this.masterInherit = this.chkMasterInherit.checked;
          this.partyConfig.forEach((_, i) => this.applyPartyConfigLive(i));
          this.renderPartyBuilder();
        });
      }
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
        if (this.sfx.playCursor) this.sfx.playCursor();
        else this.sfx.tone(1100, 0.04, "square", 0.035);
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
        if (this.sfx.playConfirm) this.sfx.playConfirm();
        else this.sfx.tone(1320, 0.04, "triangle", 0.035);
        this.updateTargetHint();
      }
    }

    updateAudioBadge(txt) {
      if (!this.audioNowEl) return;
      this.audioNowEl.textContent = txt || "🔇 대기 중";
      this.audioNowEl.title = txt || "";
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

    computeEquipProfile(cfg, weap) {
      const arm = this.armorsById.get(cfg.armorId) || null;
      const acc = this.armorsById.get(cfg.accId) || null;
      const gear = [arm, acc].filter(Boolean);
      let def = 14;
      let mdef = 12;
      let eva = 8;
      let meva = 5;
      let addStr = weap?.str || 0;
      let addVit = weap?.vit || 0;
      let addAgi = weap?.agi || 0;
      let addMag = weap?.mag || 0;
      let weight = weap?.weight || 2;
      const attrResist = {};
      const statusImmune = new Set();
      const autoStatuses = new Set();
      const armorElemBoost = [];
      let isRibbon = false;
      let isUndead = false;
      let isSwordDanceBoost = false;
      let isThiefGloves = false;
      let isElvenMantle = false;
      const traitLabels = [];

      gear.forEach((g) => {
        def += g.defense || 0;
        mdef += g.mdef || 0;
        eva += g.evasion || 0;
        meva += g.mevasion || 0;
        weight += g.weight || 0;
        addStr += g.str || 0;
        addVit += g.vit || 0;
        addAgi += g.agi || 0;
        addMag += g.mag || 0;
        Object.entries(g.attr_resist || {}).forEach(([aid, tid]) => {
          // Higher immunity/absorb takes priority (4=absorb > 3=immune > 2=half > 1=weak)
          const prev = attrResist[aid] || 0;
          if (tid > prev) attrResist[aid] = tid;
        });
        (g.status_immune || []).forEach((s) => statusImmune.add(s));
        (g.auto_statuses || []).forEach((s) => autoStatuses.add(s));
        if (g.is_ribbon) { isRibbon = true; traitLabels.push("리본면역"); }
        if (g.is_undead_armor) { isUndead = true; traitLabels.push("언데드"); }
        if (g.is_sword_dance_boost) { isSwordDanceBoost = true; traitLabels.push("검무50%"); }
        if (g.is_thief_gloves) { isThiefGloves = true; traitLabels.push("훔치기↑"); }
        if (g.is_elven_mantle) { isElvenMantle = true; traitLabels.push("1/3회피"); }
        if (g.id === 58) armorElemBoost.push(1, 2, 3); // Black Robe
      });
      if (autoStatuses.has("haste")) traitLabels.push("상시헤이스트");
      if (autoStatuses.has("reflect")) traitLabels.push("상시리플렉");
      if (autoStatuses.has("blink")) traitLabels.push("개막분신");
      if (autoStatuses.has("regen")) traitLabels.push("상시리제네");

      return {
        arm,
        acc,
        defense: def,
        mdef,
        evasion: eva,
        mevasion: meva,
        weight,
        addStr,
        addVit,
        addAgi,
        addMag,
        attrResist,
        statusImmune,
        autoStatuses,
        armorElemBoost,
        isRibbon,
        isUndead,
        isSwordDanceBoost,
        isThiefGloves,
        isElvenMantle,
        traitLabels,
      };
    }

    renderPartyBuilder() {
      if (!this.partyGrid) return;
      const jobOpts = (selId) =>
        (this.catalog.jobs || [])
          .map((j) => `<option value="${j.id}"${j.id === selId ? " selected" : ""}>${j.ko} (힘${j.str}/민${j.agi}/마${j.mag})</option>`)
          .join("");
      const weapOpts = (selKey) =>
        (this.simData.weapons || [])
          .map((w) => `<option value="${w.key}"${w.key === selKey ? " selected" : ""}>⚔ ${w.ko} (공${w.attack})</option>`)
          .join("");
      const armorList = (this.simData.armors || []).filter((a) => a.part_id !== 5);
      const accList = (this.simData.armors || []).filter((a) => a.part_id === 5);
      const armorOpts = (selId) =>
        `<option value="0">🛡 방어구 없음</option>` +
        armorList
          .map((a) => `<option value="${a.id}"${a.id === selId ? " selected" : ""}>🛡 ${a.ko} (방${a.defense}${a.is_ribbon ? "·전면역" : ""})</option>`)
          .join("");
      const accOpts = (selId) =>
        `<option value="0">💍 장신구 없음</option>` +
        accList
          .map((a) => `<option value="${a.id}"${a.id === selId ? " selected" : ""}>💍 ${a.ko}${a.auto_statuses?.length ? ` (${a.auto_statuses[0]})` : a.is_sword_dance_boost ? " (검무50%)" : ""}</option>`)
          .join("");
      const subOpts = (selKey) =>
        SUB_ABILITIES.map((s) => `<option value="${s.key}"${s.key === selKey ? " selected" : ""}>${s.label}</option>`).join("");

      this.partyGrid.innerHTML = this.partyConfig
        .map((cfg, idx) => {
          const j = this.jobsById.get(cfg.jobId) || this.jobsById.get(1);
          const weap = this.weaponsByKey.get(cfg.weaponKey) || null;
          const eq = this.computeEquipProfile(cfg, weap);
          const spr = this.simData.party_job_sprites?.[cfg.pid]?.[String(cfg.jobId)]?.Default_00 || j?.sprites?.Default_00 || "";
          const krileBtn =
            idx === 2 && this.simData.party_job_sprites?.p005
              ? `<button type="button" class="ghost-btn compact-btn pc-krile-btn" data-pidx="2" title="FF5 2세계→3세계 쿠루루 교체">${cfg.pid === "p005" ? "↔ 가라프" : "↔ 쿠루루"}</button>`
              : "";
          const traitTxt = eq.traitLabels.length ? ` · ${eq.traitLabels.slice(0, 2).join("/")}` : "";
          return `<div class="sim-party-card" data-pidx="${idx}">
            <div class="sim-party-card-head">
              <img class="sim-party-mini-spr" src="${spr}" alt="${cfg.name}" />
              <div style="flex:1;min-width:0">
                <div class="sim-party-card-name" style="display:flex;align-items:center;justify-content:space-between;gap:4px"><span>${cfg.name}</span>${krileBtn}</div>
                <div class="sim-party-card-stats">DEF ${eq.defense} · MDEF ${eq.mdef}${traitTxt}</div>
              </div>
            </div>
            <select class="pc-job-sel" data-pidx="${idx}" aria-label="${cfg.name} 직업">${jobOpts(cfg.jobId)}</select>
            <select class="pc-weap-sel" data-pidx="${idx}" aria-label="${cfg.name} 무기">${weapOpts(cfg.weaponKey)}</select>
            <select class="pc-armor-sel" data-pidx="${idx}" aria-label="${cfg.name} 방어구">${armorOpts(cfg.armorId)}</select>
            <select class="pc-acc-sel" data-pidx="${idx}" aria-label="${cfg.name} 장신구">${accOpts(cfg.accId)}</select>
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
      this.partyGrid.querySelectorAll(".pc-armor-sel").forEach((sel) => {
        sel.addEventListener("change", () => {
          const i = Number(sel.dataset.pidx);
          this.partyConfig[i].armorId = Number(sel.value);
          this.applyPartyConfigLive(i);
          this.renderPartyBuilder();
        });
      });
      this.partyGrid.querySelectorAll(".pc-acc-sel").forEach((sel) => {
        sel.addEventListener("change", () => {
          const i = Number(sel.dataset.pidx);
          this.partyConfig[i].accId = Number(sel.value);
          this.applyPartyConfigLive(i);
          this.renderPartyBuilder();
        });
      });
      this.partyGrid.querySelectorAll(".pc-sub-sel").forEach((sel) => {
        sel.addEventListener("change", () => {
          const i = Number(sel.dataset.pidx);
          this.partyConfig[i].subKey = sel.value;
          this.applyPartyConfigLive(i);
        });
      });
      this.partyGrid.querySelectorAll(".pc-krile-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const cfg = this.partyConfig[2];
          if (!cfg) return;
          if (cfg.pid === "p005") {
            cfg.pid = "p003";
            cfg.name = "가라프";
          } else {
            cfg.pid = "p005";
            cfg.name = "쿠루루";
          }
          this.applyPartyConfigLive(2);
          this.renderPartyBuilder();
        });
      });
    }

    getEffectiveJobStats(jobId, bonus) {
      const job = this.jobsById.get(jobId) || this.jobsById.get(1);
      const isMasterCarrier = this.masterInherit && (jobId === 1 || jobId === 22);
      const ms = window.FF5BattleEngine.CONST.MASTER_INHERIT_STATS;
      return {
        str: (isMasterCarrier ? ms.str : job?.str || 24) + (bonus?.str || 0),
        vit: (isMasterCarrier ? ms.vit : job?.vit || 24) + (bonus?.vit || 0),
        agi: (isMasterCarrier ? ms.agi : job?.agi || 24) + (bonus?.agi || 0),
        mag: (isMasterCarrier ? ms.mag : job?.mag || 24) + (bonus?.mag || 0),
        inherited: isMasterCarrier,
      };
    }

    applyPartyConfigLive(idx) {
      const pc = this.units.party[idx];
      const cfg = this.partyConfig[idx];
      if (!pc || !cfg) return;
      const job = this.jobsById.get(cfg.jobId) || this.jobsById.get(1);
      const weap = this.weaponsByKey.get(cfg.weaponKey) || this.simData.weapons?.[0] || null;
      const eq = this.computeEquipProfile(cfg, weap);
      const poses = this.simData.party_job_sprites?.[cfg.pid]?.[String(cfg.jobId)] || job?.sprites || pc.poses;
      const st = this.getEffectiveJobStats(cfg.jobId, cfg.bonus);
      pc.pid = cfg.pid;
      pc.shortName = cfg.name;
      pc.jobId = cfg.jobId;
      pc.name = `${cfg.name}(${job?.ko || ""}${st.inherited ? "★" : ""})`;
      pc.str = st.str + eq.addStr;
      pc.vit = st.vit + eq.addVit;
      pc.agi = Math.max(1, st.agi + eq.addAgi);
      pc.agility = pc.agi;
      pc.mag = Math.max(1, st.mag + eq.addMag);
      pc.weapon = weap;
      pc.weaponAtk = weap?.attack || 75;
      pc.weight = eq.weight;
      pc.defense = eq.defense;
      pc.mdef = eq.mdef;
      pc.evasion = eq.evasion;
      pc.attrResist = eq.attrResist;
      pc.statusImmune = eq.statusImmune;
      pc.armorElemBoost = eq.armorElemBoost;
      pc.isRibbon = eq.isRibbon;
      pc.isUndead = eq.isUndead;
      pc.isSwordDanceBoost = eq.isSwordDanceBoost;
      pc.isThiefGloves = eq.isThiefGloves;
      pc.isElvenMantle = eq.isElvenMantle;
      eq.autoStatuses.forEach((s) => {
        pc.statuses.add(s);
        if (s === "blink") pc.blinkStacks = Math.max(pc.blinkStacks || 0, 2);
      });
      pc.subKey = cfg.subKey;
      pc.poses = poses;
      Object.values(poses || {}).forEach((s) => this.loadImg(s));
      if (weap?.sprite) this.loadImg(weap.sprite);
      this.pushLog(
        `[편성] ${cfg.name} → ${job?.ko}${st.inherited ? "(마스터 계승!)" : ""} · 무기=${weap?.ko || "-"}` +
          (eq.arm ? ` · 방어구=${eq.arm.ko}` : "") +
          (eq.acc ? ` · 장신구=${eq.acc.ko}` : "") +
          (eq.traitLabels.length ? ` [${eq.traitLabels.join("/")}]` : "")
      );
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

    open(skillEntry, opts = {}) {
      // Phase 15: Unlock Web Audio synchronously inside user click gesture!
      if (this.sfx && this.sfx.ensureContext) {
        this.sfx.ensureContext();
      }
      this.skill = skillEntry;
      this.mode = "preview";
      this.syncModeButtons();
      this.selMonster.value = this.encounterKey;
      this.selBg.value = this.bgId;
      this.selElem.value = this.elemMode;
      this.chkReflect.checked = this.reflectOn;

      const job = this.jobsById.get(skillEntry.job_id);
      this.titleEl.textContent = `${skillEntry.ko} (${skillEntry.en})`;
      const vfxTag = skillEntry.vfx_name ? ` · VFX=${skillEntry.vfx_name}` : "";
      this.subEl.textContent = `#${skillEntry.id} · ${skillEntry.category_ko}${job ? ` · ${job.ko}` : ""} · prog=${skillEntry.process_prog || "None"} · MP ${skillEntry.mp} · 위력 ${skillEntry.power} · ${skillEntry.attr?.ko || "무속성"}${vfxTag}`;

      if (this.vfxPlayer) {
        const targetVfx = skillEntry.vfx_name || "";
        if (this.selVfx && targetVfx) {
          const hasOpt = Array.from(this.selVfx.options).some((o) => o.value === targetVfx);
          if (hasOpt) this.selVfx.value = targetVfx;
        }
        // Immediately prefetch vfx.json & this skill's SE WAVs so first-hit audio fires with 0ms delay!
        this.vfxPlayer.ensureLoaded().then(() => {
          const an = targetVfx || (this.selVfx ? this.selVfx.value : "");
          const def = an ? this.vfxPlayer.getDef(an) : null;
          if (def && this.sfx && this.sfx.loadSeBuffer) {
            (def.cues || []).forEach((c) => c?.f && this.sfx.loadSeBuffer(c.f));
            if (def.cse?.f) this.sfx.loadSeBuffer(def.cse.f);
          }
          if (this.studioOpen) this.renderStudioTimeline();
        });
      }

      if (opts && opts.openStudio) {
        this.toggleStudio(true);
      }

      this.backdrop.classList.remove("hidden");
      this.startBattle();
      if (!this.rafId) {
        this.lastTs = performance.now();
        const loop = (now) => {
          const dt = Math.min(0.05, (now - this.lastTs) / 1000) * this.speedMult;
          this.lastTs = now;
          this.update(dt);
          this.render();
          this.tickStudioPlayheads(now);
          this.rafId = requestAnimationFrame(loop);
        };
        this.rafId = requestAnimationFrame(loop);
      }
    }

    close() {
      this.stopStudioLoop();
      if (this.vfxPlayer && this.vfxPlayer.setPaused) {
        this.vfxPlayer.setPaused(false);
        this.vfxPlayer.resetLayerFilters();
        if (this.studioVfxPauseBtn) {
          this.studioVfxPauseBtn.textContent = "⏸ 일시정지";
          this.studioVfxPauseBtn.classList.remove("live-active");
        }
      }
      if (this.sfx.stopAllSe) this.sfx.stopAllSe();
      this.sfx.stopBgm();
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
        const eq = this.computeEquipProfile(cfg, weap);
        const poses = this.simData.party_job_sprites?.[cfg.pid]?.[String(effectiveJobId)] || job?.sprites || {};
        const st = this.getEffectiveJobStats(effectiveJobId, cfg.bonus);
        const maxHp = 2200 + (st.vit + eq.addVit) * 35;
        const maxMp = 180 + Math.max(1, st.mag + eq.addMag) * 8;
        const rowOffset = cfg.row === "back" ? 18 : 0;
        const initStatuses = new Set(eq.autoStatuses);
        return {
          idx,
          pid: cfg.pid,
          isEnemy: false,
          isBoss: false,
          isUndead: eq.isUndead,
          name: `${cfg.name}(${job?.ko || ""}${st.inherited ? "★" : ""})`,
          shortName: cfg.name,
          lv: 45, // Matches Castle Bal Statues Lv.45 for authentic Goblin Punch 8x demo!
          jobId: effectiveJobId,
          str: st.str + eq.addStr,
          vit: st.vit + eq.addVit,
          agi: Math.max(1, st.agi + eq.addAgi),
          agility: Math.max(1, st.agi + eq.addAgi),
          mag: Math.max(1, st.mag + eq.addMag),
          weight: eq.weight,
          weapon: weap,
          weaponAtk: weap?.attack || 80,
          subKey: cfg.subKey,
          defense: eq.defense,
          mdef: eq.mdef,
          evasion: eq.evasion,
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
          statuses: initStatuses,
          statusTimers: {},
          blinkStacks: initStatuses.has("blink") ? 2 : 0,
          spellblade: null,
          airborne: false,
          airborneTargetIdx: 0,
          defending: false,
          hurtTimer: 0,
          jumpY: 0,
          attrResist: eq.attrResist,
          statusImmune: eq.statusImmune,
          armorElemBoost: eq.armorElemBoost,
          isRibbon: eq.isRibbon,
          isSwordDanceBoost: eq.isSwordDanceBoost,
          isThiefGloves: eq.isThiefGloves,
          isElvenMantle: eq.isElvenMantle,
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
          species: m.species || [],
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
          stealItems: m.steal_items || [],
          dropItems: m.drop_items || [],
          dropRate: m.drop_rate || 0,
          stolen: false,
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
          disappearType: m.disappear_type || (m.is_boss ? 2 : 1),
          inType: m.in_type || 2,
          enterTimer: (m.in_type || 2) >= 5 ? 0.58 : 0,
          enterMax: 0.58,
          deathTimer: 0,
          deathMax: 0,
          atb: this.mode === "preview" ? (idx === 0 && e.category === "enemy" ? 15 : 25) : Math.random() * 45,
          ai: new window.FF5BattleEngine.MonsterAiVm(m.ai_script, this.abilitiesById, this.bossMessages),
        };
      });

      // Preload sprites (including Phase 17 Toad & Mini status sprites!)
      party.forEach((u) => {
        Object.values(u.poses || {}).forEach((s) => this.loadImg(s));
        const stMap = this.simData.party_status_sprites?.[u.pid];
        if (stMap) {
          Object.values(stMap.toad || {}).forEach((s) => this.loadImg(s));
          Object.values(stMap.mini || {}).forEach((s) => this.loadImg(s));
        }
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
      Object.values(this.simData.condition_sprites || {}).forEach((s) => this.loadImg(s));

      this.units = { party, enemies };
      this.selectedEnemyIdx = enc.gimmick === "necrophobe" && enemies.length > 1 ? 1 : 0;
      this.selectedAllyIdx = 0;
    }

    startBattle(withEncounterFx = false) {
      if (!this.skill) return;
      this.buildUnits();
      const enc0 = this.getEncounterPreset();
      if (withEncounterFx) {
        this.encountType = enc0?.encount_type || "screenscale";
        this.encountMax = this.encountType === "bossec" ? 0.78 : 0.62;
        this.encountTimer = this.encountMax;
        if (this.sfx && this.sfx.playEncounter) this.sfx.playEncounter();
      } else {
        this.encountTimer = 0;
      }
      this.fieldState = { golemHp: 0, golemMaxHp: 0 };
      this.quickState = null;
      this.activeDrawer = "";
      this.lastPlayerAction = null;
      this.stolenLog = [];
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
      if (this.vfxPlayer) {
        this.vfxPlayer.clear();
        if (withEncounterFx) {
          const encVfxName = `encount_${this.encountType}`;
          if (this.vfxPlayer.hasDef(encVfxName)) {
            this.vfxPlayer.play(encVfxName, {
              targets: [{ x: W * 0.5, y: STAGE_H * 0.5 }],
              caster: { x: W * 0.5, y: STAGE_H * 0.5 },
              isAll: true,
              label: `인카운터 (${this.encountType})`,
            });
          }
        }
      }
      this.shakeTime = 0;
      this.flashAlpha = 0;
      this.dimAlpha = 0;
      this.backdropDeathTimer = 0;
      this.backdropDeathMax = 0;
      this.logs = [];
      if (this.cmdDrawerEl) this.cmdDrawerEl.classList.add("hidden");

      const enc = this.getEncounterPreset();
      if (this.sfx.bgmEnabled) this.sfx.startBgm(enc?.bgm_theme || "normal");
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
      } else if (sub === "gaia") {
        out.push({
          key: "sub1",
          label: `🌿 지형 (${this.bgId})`,
          fn: () => {
            const rolled = window.FF5BattleEngine.rollGaiaSkill(this.bgId, this.simData.random_tables, this.abilitiesById);
            if (rolled?.skill) {
              this.pushLog(`[지형·${rolled.bgId}] 그룹#${rolled.groupId} → 『${rolled.skill.ko}』 발동!`);
              this.issuePlayerCommand(pc, rolled.skill);
            }
          },
        });
      } else if (sub === "dance") {
        out.push({
          key: "sub1",
          label: `💃 춤${pc.isSwordDanceBoost ? "(검무50%!)" : ""}`,
          fn: () => {
            const rolled = window.FF5BattleEngine.rollDanceSkill(pc, this.simData.random_tables, this.abilitiesById);
            if (rolled?.skill) {
              this.pushLog(`[춤${rolled.boosted ? "·무용장비 검무50%!" : ""}] → 『${rolled.skill.ko}』!`);
              this.issuePlayerCommand(pc, rolled.skill);
            }
          },
        });
      } else if (sub === "animals") {
        out.push({
          key: "sub1",
          label: `🐾 동물 (9종 랜덤)`,
          fn: () => {
            const rolled = window.FF5BattleEngine.rollAnimalsSkill(this.simData.random_tables, this.abilitiesById);
            if (rolled?.skill) {
              this.pushLog(`[동물] 야생 동료 호출 → 『${rolled.skill.ko}』!`);
              this.issuePlayerCommand(pc, rolled.skill);
            }
          },
        });
      } else if (sub === "call_summon") {
        out.push({
          key: "sub1",
          label: `🌀 불러내기 (0MP 소환)`,
          fn: () => {
            const rolled = window.FF5BattleEngine.rollCallSummonSkill(this.simData.random_tables, this.abilitiesById);
            if (rolled?.skill) {
              this.pushLog(`[불러내기 0MP] 랜덤 소환수 → 『${rolled.skill.ko}』!`);
              this.issuePlayerCommand(pc, rolled.skill);
            }
          },
        });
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
        { key: "drawer_magic", label: `🔮 마법·스킬`, active: this.activeDrawer === "magic", fn: () => this.toggleDrawer("magic", pc) },
        { key: "drawer_mix", label: `🧪 조합(78)`, active: this.activeDrawer === "mix", fn: () => this.toggleDrawer("mix", pc) },
        { key: "drawer_item", label: `🎒 아이템`, active: this.activeDrawer === "item", fn: () => this.toggleDrawer("item", pc) },
        { key: "steal", label: "🖐 훔치기", fn: () => this.issueStealCommand(pc) },
        { key: "mimic", label: `🪞 흉내내기${this.lastPlayerAction ? `(${this.lastPlayerAction.skill.ko.slice(0, 5)})` : ""}`, fn: () => this.issueMimicCommand(pc) },
        { key: "heal", label: "✚ 케알가(전체)", fn: () => this.issuePlayerCommand(pc, { ...curaga, range_ko: "아군 전체" }) },
        { key: "haste", label: "⚡ 헤이스트", fn: () => this.issuePlayerCommand(pc, haste) },
        { key: "blink", label: "👥 분신", fn: () => this.issuePlayerCommand(pc, blink) },
        { key: "def", label: "🛡 방어", fn: () => this.issueDefend(pc) },
        { key: "row", label: `⇄ ${pc.row === "front" ? "후열" : "전열"}`, fn: () => this.issueRowToggle(pc) },
      ];
      this.cmdBtnsEl.innerHTML = btns
        .map((b) => `<button type="button" class="${b.primary ? "sim-primary-btn" : b.active ? "ghost-btn live-active" : "ghost-btn"}" data-cmd="${b.key}">${b.label}</button>`)
        .join("");
      btns.forEach((b) => {
        const el = this.cmdBtnsEl.querySelector(`[data-cmd="${b.key}"]`);
        if (el) el.addEventListener("click", b.fn);
      });
      this.renderCmdDrawer(pc);
    }

    toggleDrawer(kind, pc) {
      this.activeDrawer = this.activeDrawer === kind ? "" : kind;
      this.renderCommandBar();
    }

    renderCmdDrawer(pc) {
      if (!this.cmdDrawerEl) return;
      if (!this.activeDrawer || !pc || this.battleResult) {
        this.cmdDrawerEl.classList.add("hidden");
        return;
      }
      this.cmdDrawerEl.classList.remove("hidden");

      if (this.activeDrawer === "magic") {
        const schools = [
          { key: "white", label: "백마법" },
          { key: "black", label: "흑마법" },
          { key: "time", label: "시공(퀵·리턴)" },
          { key: "summon", label: "소환" },
          { key: "blue", label: "청마법" },
          { key: "spellblade", label: "마법검" },
          { key: "song", label: "노래·춤" },
        ];
        const spells = (this.catalog.entries || []).filter((e) =>
          this.drawerSchool === "song" ? e.category === "song" || e.category === "dance" : e.category === this.drawerSchool
        );
        this.cmdDrawerEl.innerHTML = `
          <div class="sim-drawer-tabs">
            ${schools.map((s) => `<button type="button" class="ghost-btn compact-btn${s.key === this.drawerSchool ? " live-active" : ""}" data-school="${s.key}">${s.label}</button>`).join("")}
          </div>
          <div class="sim-drawer-grid">
            ${spells.map((sp) => `<button type="button" class="sim-spell-btn" data-abid="${sp.id}" title="${sp.desc_ko || ""}"><span>${sp.ko}</span><span class="sim-spell-mp">${sp.mp ? `MP${sp.mp}` : "0"}</span></button>`).join("")}
          </div>
        `;
        this.cmdDrawerEl.querySelectorAll("[data-school]").forEach((btn) => {
          btn.addEventListener("click", () => {
            this.drawerSchool = btn.dataset.school;
            this.renderCmdDrawer(pc);
          });
        });
        this.cmdDrawerEl.querySelectorAll("[data-abid]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const sp = this.abilitiesById.get(Number(btn.dataset.abid));
            if (!sp) return;
            this.activeDrawer = "";
            if (sp.category === "spellblade") {
              this.issuePlayerCommand(pc, sp, { enchantSelf: true });
            } else {
              this.issuePlayerCommand(pc, sp);
            }
          });
        });
      } else if (this.activeDrawer === "mix") {
        const ings = this.simData.mix_ingredients || [];
        const recipes = this.simData.mix_recipes || {};
        const key = [this.mixIng1, this.mixIng2].sort((a, b) => a - b).join("_");
        const outAid = recipes[key];
        const outAb = outAid ? this.abilitiesById.get(outAid) : null;
        const optHtml = (sel) => ings.map((i) => `<option value="${i.id}"${i.id === sel ? " selected" : ""}>${i.ko}</option>`).join("");
        this.cmdDrawerEl.innerHTML = `
          <div class="sim-mix-row">
            <select id="simMixSel1" aria-label="조합 재료 1">${optHtml(this.mixIng1)}</select>
            <span>+</span>
            <select id="simMixSel2" aria-label="조합 재료 2">${optHtml(this.mixIng2)}</select>
            <span class="sim-mix-preview">⇒ ${outAb ? `${outAb.ko}` : "레시피 없음"}</span>
            <button type="button" class="sim-primary-btn compact-btn" id="simMixExecBtn"${outAb ? "" : " disabled"}>🧪 조합 실행!</button>
          </div>
          <div class="sim-drawer-tabs">
            <button type="button" class="ghost-btn compact-btn" data-preset="1_20">★ 드래곤 파워(Lv+20)</button>
            <button type="button" class="ghost-btn compact-btn" data-preset="2_20">★ 거인의 약(HP×2)</button>
            <button type="button" class="ghost-btn compact-btn" data-preset="3_8">★ 생명의 키스(헤이스트·광·분신)</button>
            <button type="button" class="ghost-btn compact-btn" data-preset="6_20">★ 암흑의 숨결</button>
          </div>
        `;
        const s1 = document.getElementById("simMixSel1");
        const s2 = document.getElementById("simMixSel2");
        if (s1) s1.addEventListener("change", () => { this.mixIng1 = Number(s1.value); this.renderCmdDrawer(pc); });
        if (s2) s2.addEventListener("change", () => { this.mixIng2 = Number(s2.value); this.renderCmdDrawer(pc); });
        const ex = document.getElementById("simMixExecBtn");
        if (ex && outAb) {
          ex.addEventListener("click", () => {
            this.activeDrawer = "";
            this.issuePlayerCommand(pc, { ...outAb, mp: 0 });
          });
        }
        this.cmdDrawerEl.querySelectorAll("[data-preset]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const [a, b] = btn.dataset.preset.split("_").map(Number);
            this.mixIng1 = a;
            this.mixIng2 = b;
            this.renderCmdDrawer(pc);
          });
        });
      } else if (this.activeDrawer === "item") {
        this.cmdDrawerEl.innerHTML = `
          <div class="sim-drawer-grid">
            ${BATTLE_ITEMS.map((it) => `<button type="button" class="sim-spell-btn" data-itid="${it.id}"><span>${it.ko}</span><span class="sim-spell-mp">${it.range_ko}</span></button>`).join("")}
          </div>
        `;
        this.cmdDrawerEl.querySelectorAll("[data-itid]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const it = BATTLE_ITEMS.find((x) => x.id === Number(btn.dataset.itid));
            if (!it) return;
            this.activeDrawer = "";
            if (it.id === 10004 && this.getEncounterPreset()?.gimmick === "magic_pot") {
              this.issueMagicPotElixir(pc);
            } else {
              this.issuePlayerCommand(pc, it);
            }
          });
        });
      }
    }

    issueStealCommand(pc) {
      const tg = this.getSelectedEnemy();
      if (!tg) return;
      this.activeDrawer = "";
      pc.defending = false;
      pc.atb = 0;
      this.readyPlayerQueue.shift();
      const res = window.FF5BattleEngine.resolveSteal(pc, tg);
      this.sfx.tone(res.ok ? 1318 : 260, 0.12, "square", 0.05, res.ok ? 1760 : 180);
      this.popups.push({ text: res.label, sub: res.isRare ? "레어 7%!" : "", x: tg.x, y: tg.y - 26, vy: -38, color: res.ok ? "#ffe066" : "#b8c7e8", life: 1.35, maxLife: 1.35 });
      if (res.ok) this.stolenLog.push(`${tg.name}: ${res.item}`);
      this.pushLog(`[훔치기] ${pc.name} → ${res.formula}`);
      this.consumeQuickTurnIfActive(pc);
      this.renderCommandBar();
    }

    issueMimicCommand(pc) {
      if (!this.lastPlayerAction) {
        this.pushLog(`[흉내내기] 아직 복제할 아군의 직전 행동이 없습니다.`);
        return;
      }
      this.activeDrawer = "";
      pc.defending = false;
      pc.atb = 0;
      this.readyPlayerQueue.shift();
      const cloned = { ...this.lastPlayerAction.skill, mp: 0 };
      this.pushLog(`[흉내내기] ${pc.name}가 직전 행동 『${cloned.ko}』를 MP 0으로 복제!`);
      this.enqueueAction(pc, cloned, false, { ...(this.lastPlayerAction.extraOpts || {}), mimic: true });
      this.renderCommandBar();
    }

    consumeQuickTurnIfActive(pc) {
      if (this.quickState && this.quickState.actor === pc) {
        this.quickState.remaining--;
        if (this.quickState.remaining > 0 && pc.hp > 0) {
          pc.atb = 100;
          if (!this.readyPlayerQueue.includes(pc)) this.readyPlayerQueue.unshift(pc);
          this.pushLog(`[퀵] 시간 정지 지속! ${pc.shortName} 추가 즉시 행동 (남은 ${this.quickState.remaining}회)`);
        } else {
          this.quickState = null;
          this.pushLog(`[퀵 종료] 전장 시간 정지 해제 — ATB 재개!`);
        }
      }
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
      this.activeDrawer = "";
      this.readyPlayerQueue.shift();
      this.lastPlayerAction = { skill, extraOpts };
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
      // Revive spells/items can target KO'd party members!
      const isRevive =
        (act.skill.process_prog || "").toUpperCase() === "CURE_DEAD" ||
        /피닉스의\s*깃털|레이즈|아레이즈|레저렉션|리인카네이션/.test(act.skill.ko || "");
      if (isRevive && !act.caster.isEnemy) {
        const picked = this.units.party[this.selectedAllyIdx];
        if (picked && picked.hp <= 0) return [picked];
        const dead = this.units.party.find((u) => u.hp <= 0);
        if (dead) return [dead];
      }

      const side = p.targetSide === "party" ? aliveParty : aliveEnemies;
      if (side.length === 0) return [];
      if (p.isAll) return side;
      if (act.caster.isEnemy && p.targetSide === "party") {
        let tg = side[Math.floor(Math.random() * side.length)];
        // Authentic FF5 Knight Cover (감싸기): if target is Near-Death (HP <= MaxHP / 8) and attack is physical, Knight intercepts!
        if (p.isPhysical && tg && tg.hp <= tg.maxHp / window.FF5BattleEngine.CONST.RATE_HAVE_NEAR_DEATH) {
          const knight = aliveParty.find((u) => u !== tg && u.jobId === 7 && !u.airborne && u.hp > u.maxHp * 0.25);
          if (knight) {
            this.popups.push({ text: "감싸기!", sub: "나이트 수호", x: knight.x, y: knight.y - 26, vy: -30, color: "#ffe066", life: 1.0, maxLife: 1.0 });
            this.pushLog(`[감싸기] ${knight.shortName}(나이트)가 빈사 상태인 ${tg.shortName}를 대신해 물리 공격을 막았다!`);
            tg = knight;
          }
        }
        return [tg];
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

    resolveSkillVfxName(skill, profile, caster = null) {
      if (skill?.vfx_name) return skill.vfx_name;
      if (profile.isCoin) return "ef_ff5_zeninage";
      if (profile.isGolem) return "ef_ff5_golem";
      // Phase 17: Authentic weapon.csv battle_effect_asset_id for physical weapon swings (Arrow, SlashBlue, Sound, Axe, etc.)!
      if (profile.isPhysical && !profile.isThrow && caster && !caster.isEnemy && caster.weapon?.vfx_name) {
        return caster.weapon.vfx_name;
      }
      if (profile.isHeal) return "ef_ff0_curaga";
      if (profile.isBuff) return "ef_ff0_protect";
      const map = {
        fire: "ef_ff0_fira",
        ice: "ef_ff0_blizzara",
        thunder: "ef_ff0_thundara",
        earth: "ef_ff0_quake",
        water: "ef_ff5_aqua",
        holy: "ef_ff0_holy",
        wind: "ef_ff5_aera",
        poison: "ef_ff0_bio",
        dark: "ef_ff0_gravity",
        summon: "ef_ff5_bahamut",
      };
      return map[profile.fxStyle] || "ef_ff0_hitorange";
    }

    playSelectedVfxDirect() {
      if (!this.vfxPlayer || !this.selVfx) return;
      if (this.sfx && this.sfx.ensureContext) this.sfx.ensureContext();
      this.stopStudioLoop();
      const an = this.selVfx.value;
      if (!an) return;
      const optLabel = this.selVfx.options[this.selVfx.selectedIndex]?.textContent || an;
      this.vfxPlayer.ensureLoaded().then(() => {
        const def = this.vfxPlayer.getDef(an);
        if (!def) return;
        const isHealOrBuff = /cure|curaga|raise|protect|shell|blink|haste|regen|float|carbuncle|golem|mightyguard|phoenix/.test(an);
        const aliveEnemies = this.units.enemies.filter((e) => e.hp > 0);
        const aliveParty = this.units.party.filter((p) => p.hp > 0);
        const tgs = isHealOrBuff
          ? (aliveParty.length ? aliveParty : this.units.party)
          : (aliveEnemies.length ? aliveEnemies : this.units.enemies);
        const caster = this.units.party[0] || { x: 380, y: 110, isEnemy: false };
        this.vfxPlayer.clear();
        const dur = this.vfxPlayer.play(an, { targets: tgs, caster, isAll: tgs.length > 1, label: optLabel });
        this.bannerText = `✨ ${an}`;
        const style = /ifrit|fire|fira|firaga|flare|meteor|phoenix|bahamut/.test(an)
          ? "fire"
          : /shiva|blizz/.test(an)
            ? "ice"
            : /ramuh|thund|syldra/.test(an)
              ? "thunder"
              : /holy|carbuncle/.test(an)
                ? "holy"
                : isHealOrBuff
                  ? "heal"
                  : "summon";
        let playedSeNames = [];
        if (this.sfx.playVfxAudio && def.cues?.length) {
          playedSeNames = this.sfx.playVfxAudio(def, { isHeal: isHealOrBuff, fallbackStyle: style });
          if (playedSeNames.length) {
            this.updateAudioBadge(`🔊 ${playedSeNames.map((n) => n.replace(/^SWAV_/, "").replace(/\.wav$/i, "")).join(" → ")}`);
          }
        } else if (!def.ex) {
          this.sfx.playCast(def.spr?.length ? "summon" : isHealOrBuff ? "heal" : "magic");
          window.setTimeout(() => this.sfx.playImpact(style, isHealOrBuff), 260);
        }
        // Track playhead duration for Studio synchronized timeline
        let maxEnd = Math.max(0.5, Number(def.dur || dur || 1.2));
        (def.cues || []).forEach((c) => {
          const end = Number(c.t || 0) + Number(c.d || 0);
          if (end > maxEnd) maxEnd = end;
        });
        this.studioTlStartTs = performance.now();
        this.studioTlTotalDur = maxEnd;
        if (this.vfxPlayer && this.vfxPlayer.paused) {
          this.vfxPlayer.setPaused(false);
          if (this.studioVfxPauseBtn) {
            this.studioVfxPauseBtn.textContent = "⏸ 일시정지";
            this.studioVfxPauseBtn.classList.remove("live-active");
          }
        }
        if (this.studioOpen) {
          if (this.studioTab === "vfx_layers") this.renderStudioLayers();
          else this.renderStudioTimeline();
        }
        if (this.studioLoopVfx && !this.backdrop.classList.contains("hidden")) {
          this.studioTlLoopTimer = window.setTimeout(() => {
            if (this.studioLoopVfx && !this.backdrop.classList.contains("hidden")) {
              this.playSelectedVfxDirect();
            }
          }, Math.round((maxEnd + 0.35) * 1000));
        }

        const fxList = (def.sfx || []).map((s) => s.type_name).join(", ");
        this.pushLog(
          `[VFX+SE 재생] ${an} · 길이 ${dur.toFixed(2)}s · 파티클 ${def.ps.length}레이어` +
            (def.spr.length ? ` · 스프라이트 ${def.spr.length}(${def.spr[0].t})` : "") +
            (playedSeNames.length ? ` · 🔊원작SE[${playedSeNames.join(" → ")}]` : "") +
            (fxList ? ` · 화면연출[${fxList}]` : "")
        );
      });
    }

    // =========================================================================
    // Phase 15: Interactive VFX & Sound Studio (472 VFX · 536 Zero-Clip SE · 12 BGM)
    // =========================================================================
    stopStudioLoop() {
      if (this.studioTlLoopTimer) {
        clearTimeout(this.studioTlLoopTimer);
        this.studioTlLoopTimer = 0;
      }
    }

    async ensureAudioCatalog() {
      if (this.audioCatalog) return this.audioCatalog;
      if (this.audioCatalogPromise) return this.audioCatalogPromise;
      this.audioCatalogPromise = fetch("data/audio_catalog.json")
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          this.audioCatalog = j;
          return j;
        })
        .catch(() => null);
      return this.audioCatalogPromise;
    }

    toggleStudio(forceOpen = null) {
      if (!this.studioPanel) return;
      this.studioOpen = forceOpen === null ? !this.studioOpen : !!forceOpen;
      this.studioPanel.classList.toggle("hidden", !this.studioOpen);
      if (this.btnStudioToggle) {
        this.btnStudioToggle.classList.toggle("live-active", this.studioOpen);
      }
      if (this.studioOpen) {
        if (this.sfx && this.sfx.ensureContext) this.sfx.ensureContext();
        this.switchStudioTab(this.studioTab || "timeline");
      } else {
        this.stopStudioLoop();
      }
    }

    switchStudioTab(tabKey) {
      this.studioTab = tabKey || "timeline";
      if (this.studioTabsEl) {
        this.studioTabsEl.querySelectorAll(".studio-tab-btn").forEach((b) => {
          b.classList.toggle("active", b.dataset.stab === this.studioTab);
        });
      }
      if (this.studioPaneTimeline) this.studioPaneTimeline.classList.toggle("hidden", this.studioTab !== "timeline");
      if (this.studioPaneLayers) this.studioPaneLayers.classList.toggle("hidden", this.studioTab !== "vfx_layers");
      if (this.studioPaneSeLib) this.studioPaneSeLib.classList.toggle("hidden", this.studioTab !== "se_lib");
      if (this.studioPaneBgmBox) this.studioPaneBgmBox.classList.toggle("hidden", this.studioTab !== "bgm_box");

      if (this.studioTab === "timeline") {
        if (this.vfxPlayer) this.vfxPlayer.ensureLoaded().then(() => this.renderStudioTimeline());
      } else if (this.studioTab === "vfx_layers") {
        if (this.vfxPlayer) this.vfxPlayer.ensureLoaded().then(() => this.renderStudioLayers());
      } else if (this.studioTab === "se_lib") {
        this.ensureAudioCatalog().then(() => this.renderStudioSeBrowser());
      } else if (this.studioTab === "bgm_box") {
        this.ensureAudioCatalog().then(() => this.renderStudioBgmAndExtra());
      }
    }

    renderStudioLayers() {
      if (!this.studioLayersBox || !this.vfxPlayer || !this.selVfx) return;
      const an = this.selVfx.value;
      const def = this.vfxPlayer.getDef(an);
      if (!def) {
        this.studioLayersBox.innerHTML = `<div class="sim-cmd-wait">VFX 데이터를 불러오는 중...</div>`;
        return;
      }
      const clips = def.clips || [];
      const totalTracks = clips.reduce((s, c) => s + (c.tr ? c.tr.length : 0), 0);
      const sprs = def.spr || [];
      const trails = def.trails || [];
      const psList = def.ps || [];
      const sfxList = def.sfx || [];
      if (this.studioLayerSummary) {
        this.studioLayerSummary.textContent =
          `${an} · PS ${psList.length} · SPR ${sprs.length} · TR ${trails.length} · ANIM ${clips.length}클립(${totalTracks}트랙) · FX ${sfxList.length}`;
      }

      const usageLabels = { 1: "전체(W)", 2: "흡수(R)", 3: "투사체(S)", 4: "피격(H)" };
      let html = "";

      if (clips.length > 0) {
        const clipHtml = clips
          .map((c) => {
            const pCnts = {};
            (c.tr || []).forEach((t) => {
              pCnts[t.prop] = (pCnts[t.prop] || 0) + 1;
            });
            const pStr = Object.entries(pCnts)
              .map(([k, v]) => `${k}:${v}`)
              .join(" ");
            return `<span class="vfx-clip-pill" title="root_nid=${c.rn} delay=${c.dv}s">🎬 ${c.n || "clip"} (${Number(c.st || 0).toFixed(2)}s${pStr ? ` · ${pStr}` : ""})</span>`;
          })
          .join("");
        html += `<div class="vfx-clip-summary"><strong>AnimationClip (${clips.length})</strong>${clipHtml}</div>`;
      }

      const rows = [];
      const addRow = (key, tagCls, tagTxt, name, flags, tex) => {
        const isSolo = this.vfxPlayer.soloLayerKey === key;
        const isMuted = this.vfxPlayer.mutedLayers.has(key) || (this.vfxPlayer.soloLayerKey && !isSolo);
        const resolvedTex = tex === "EF_Wind01_SA.png" ? "EF_Wind03_SA.png" : tex;
        const thumb = resolvedTex
          ? `<img class="vfx-layer-thumb" src="sprites/vfx/${resolvedTex}" alt="" loading="lazy" />`
          : `<div class="vfx-layer-thumb" style="display:grid;place-items:center;font-size:0.65rem;color:#7ca2e8">✦</div>`;
        rows.push(`
          <div class="vfx-layer-row ${isMuted ? "muted" : ""} ${isSolo ? "solo" : ""}">
            <button type="button" class="vfx-layer-btn ${!this.vfxPlayer.mutedLayers.has(key) ? "on" : ""}" data-lmute="${key}" title="레이어 표시/숨기기">👁</button>
            <button type="button" class="vfx-layer-btn ${isSolo ? "on" : ""}" data-lsolo="${key}" title="이 레이어만 단독 보기">S</button>
            ${thumb}
            <span class="vfx-layer-tag ${tagCls}">${tagTxt}</span>
            <div class="vfx-layer-info">
              <div class="vfx-layer-name" title="${name}">${name}</div>
              <div class="vfx-layer-flags" title="${flags}">${flags}</div>
            </div>
          </div>
        `);
      };

      sprs.forEach((sl, idx) => {
        const fl = [
          `ord:${sl.ord || 0}`,
          usageLabels[sl.u] || "",
          sl.dv > 0 ? `+${sl.dv}s` : "",
          sl.b === "additive" ? "가산" : "알파",
          sl.t || "",
        ].filter(Boolean).join(" · ");
        addRow(`spr:${idx}`, "vfx-tag-spr", "SPR", sl.n || `sprite_${idx}`, fl, sl.t || "");
      });

      trails.forEach((tl, idx) => {
        const fl = [
          `ord:${tl.ord || 0}`,
          usageLabels[tl.u] || "",
          `t:${tl.t}s w:${tl.w}`,
          tl.m?.b === "additive" ? "가산" : "알파",
        ].filter(Boolean).join(" · ");
        addRow(`tr:${idx}`, "vfx-tag-tr", "TRAIL", tl.n || `trail_${idx}`, fl, tl.m?.t || "");
      });

      psList.forEach((pl, idx) => {
        const m = pl.m || {};
        const shp = pl.shp || {};
        const fl = [
          `ord:${pl.ord || 0}`,
          usageLabels[pl.u] || "",
          pl.dv > 0 ? `+${pl.dv}s` : "",
          pl.a === 0 ? "애니활성" : "",
          pl.rm === 1 ? "스트레치" : pl.rm === 4 ? (pl.mesh ? `메쉬:${pl.mesh}` : "메쉬") : pl.rm === 5 ? "None" : "",
          pl.wsp ? "월드" : "",
          shp.enabled && shp.thick !== undefined && shp.thick < 0.99 ? "링" : "",
          shp.enabled && shp.arc > 0 && shp.arc < 359 ? `호:${Math.round(shp.arc)}°` : "",
          pl.szy ? "3D크기" : "",
          pl.cv ? "드래그" : "",
          pl.ns ? "노이즈" : "",
          pl.ptl ? "파티클트레일" : "",
          pl.frc ? "외력" : "",
          pl.subs ? `서브이미터(${pl.subs.length})` : "",
          pl.subt ? "서브타깃" : "",
          m.nt ? "노이즈왜곡" : "",
          m.pol ? "극좌표" : "",
          m.mt ? "마스크" : "",
          m.msc ? "마스크스크롤" : "",
          m.ae ? "엣지발광" : "",
          m.co ? "컷오프" : "",
          m.ar ? "감알파" : "",
          m.swa ? "알파스케일" : "",
          m.px ? "픽셀화" : "",
          m.cr ? "감색" : "",
          m.tl ? `타일(${m.tl[0]}x${m.tl[1]})` : "",
          m.dis ? "디졸브" : "",
          m.sc ? `UV스크롤(${m.sc[0]},${m.sc[1]})` : "",
          m.gr ? "그라데이션" : "",
          m.b === "additive" ? "가산" : m.b === "subtract" ? "감산" : "알파",
        ].filter(Boolean).join(" · ");
        addRow(`ps:${idx}`, "vfx-tag-ps", "PS", pl.n || `ps_${idx}`, fl, m.t || "");
      });

      sfxList.forEach((s, idx) => {
        const rstStr = Array.isArray(s.raster) && s.raster.length >= 4 ? ` · raster:${s.raster.join("/")}` : "";
        const fl = `delay:${s.delay}s · play:${s.play}s · target:${s.target}${rstStr}`;
        addRow(`sfx:${idx}`, "vfx-tag-sfx", "FX", s.type_name || `fx_${idx}`, fl, "");
      });

      html += `<div class="vfx-layer-grid">${rows.join("")}</div>`;
      this.studioLayersBox.innerHTML = html;

      if (this.studioScrubTime && this.vfxPlayer.getPrimaryTime) {
        const pt = this.vfxPlayer.getPrimaryTime();
        const dur = pt && pt.an === an ? pt.dur : Math.max(0.55, Number(def.dur || 1.2));
        const curT = pt && pt.an === an ? pt.t : 0;
        this.studioScrubTime.textContent = `${curT.toFixed(2)} / ${dur.toFixed(2)}s`;
        if (this.studioVfxScrub && !this._isScrubbingVfx) {
          this.studioVfxScrub.value = String(Math.max(0, Math.min(1000, Math.round((curT / dur) * 1000))));
        }
      }

      this.studioLayersBox.querySelectorAll("[data-lmute]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const k = btn.dataset.lmute;
          if (this.vfxPlayer.mutedLayers.has(k)) this.vfxPlayer.mutedLayers.delete(k);
          else this.vfxPlayer.mutedLayers.add(k);
          this.renderStudioLayers();
        });
      });
      this.studioLayersBox.querySelectorAll("[data-lsolo]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const k = btn.dataset.lsolo;
          this.vfxPlayer.soloLayerKey = this.vfxPlayer.soloLayerKey === k ? "" : k;
          this.renderStudioLayers();
        });
      });
    }

    playSelectedVfxSeOnly(useCrit = false) {
      if (!this.vfxPlayer || !this.selVfx) return;
      if (this.sfx && this.sfx.ensureContext) this.sfx.ensureContext();
      const an = this.selVfx.value;
      this.vfxPlayer.ensureLoaded().then(() => {
        const def = this.vfxPlayer.getDef(an);
        if (!def) return;
        if (useCrit && def.cse?.f) {
          this.sfx.playSeFile(def.cse.f, 0, 1.0);
          this.updateAudioBadge(`⚡ ${def.cse.f.replace(/^SWAV_/, "").replace(/\.wav$/i, "")}`);
          this.studioTlStartTs = performance.now();
          this.studioTlTotalDur = Math.max(0.5, Number(def.cse.d || def.dur || 1.0));
          return;
        }
        const played = this.sfx.playVfxAudio ? this.sfx.playVfxAudio(def, { isCrit: false }) : [];
        if (played.length) {
          this.updateAudioBadge(`🔊 ${played.map((n) => n.replace(/^SWAV_/, "").replace(/\.wav$/i, "")).join(" → ")}`);
          let maxEnd = Math.max(0.5, Number(def.dur || 1.0));
          (def.cues || []).forEach((c) => {
            const end = Number(c.t || 0) + Number(c.d || 0);
            if (end > maxEnd) maxEnd = end;
          });
          this.studioTlStartTs = performance.now();
          this.studioTlTotalDur = maxEnd;
        }
      });
    }

    _wfBarsHtml(wf, count = 48) {
      if (!Array.isArray(wf) || wf.length === 0) return "";
      const step = wf.length / count;
      let html = "";
      for (let i = 0; i < count; i++) {
        const v = wf[Math.min(wf.length - 1, Math.floor(i * step))] || 0;
        const pct = Math.max(10, Math.min(100, v));
        html += `<i style="height:${pct}%"></i>`;
      }
      return html;
    }

    renderStudioTimeline() {
      if (!this.studioTimelineBox || !this.vfxPlayer || !this.selVfx) return;
      const an = this.selVfx.value;
      const def = this.vfxPlayer.getDef(an);
      if (!def) {
        this.studioTimelineBox.innerHTML = `<div class="sim-cmd-wait">VFX 데이터를 불러오는 중...</div>`;
        return;
      }
      const cues = def.cues || [];
      const cse = def.cse || null;
      const vfxDur = Math.max(0.4, Number(def.dur || 1.2));
      let totalDur = vfxDur;
      cues.forEach((c) => {
        const end = Number(c.t || 0) + Number(c.d || 0.3);
        if (end > totalDur) totalDur = end;
      });
      if (cse && Number(cse.d || 0) > totalDur) totalDur = Number(cse.d);
      this.studioTlTotalDur = totalDur;

      if (this.studioPlayCritBtn) {
        this.studioPlayCritBtn.classList.toggle("hidden", !cse);
      }
      const fxNames = [...new Set((def.sfx || []).map((s) => s.type_name))].join(" · ");
      if (this.studioTlMeta) {
        this.studioTlMeta.textContent =
          `${an} · ${vfxDur.toFixed(2)}s · PS ${def.ps.length}` +
          (def.spr.length ? ` · SPR ${def.spr.length}` : "") +
          (cues.length ? ` · SE ${cues.length}큐` : " · SE 없음") +
          (fxNames ? ` · ${fxNames}` : "") +
          (def.ex ? " · [이벤트/필드 VFX]" : "");
      }

      const vfxPct = Math.min(100, (vfxDur / totalDur) * 100);
      const rowsHtml = [];
      rowsHtml.push(`
        <div class="tl-ruler">
          <span>0.00s</span>
          <span>${(totalDur * 0.25).toFixed(2)}s</span>
          <span>${(totalDur * 0.5).toFixed(2)}s</span>
          <span>${(totalDur * 0.75).toFixed(2)}s</span>
          <span>${totalDur.toFixed(2)}s</span>
        </div>
      `);
      rowsHtml.push(`
        <div class="tl-row">
          <div class="tl-row-label" title="${an}">✨ VFX 연출</div>
          <div class="tl-track">
            <div class="tl-bar vfx-bar" data-tl-action="vfx" style="left:0%;width:${vfxPct.toFixed(1)}%">
              <span class="tl-bar-txt">${an} · PS:${def.ps.length}${def.spr.length ? ` SPR:${def.spr.length}` : ""}${fxNames ? ` [${fxNames}]` : ""} (${vfxDur.toFixed(2)}s)</span>
            </div>
            <div class="tl-playhead studio-tl-ph" style="left:0%;display:none"></div>
          </div>
        </div>
      `);

      if (cues.length === 0) {
        rowsHtml.push(`
          <div class="tl-row">
            <div class="tl-row-label">🔊 SE 큐</div>
            <div class="tl-track"><div class="tl-bar-txt" style="padding:6px 8px;font-size:0.68rem;color:#8fa6d4">이 VFX에 매핑된 전투 SE 없음 (전체 536 SE 탭에서 단독 청취 가능)</div></div>
          </div>
        `);
      } else {
        cues.forEach((cue, idx) => {
          const leftPct = Math.min(96, (Number(cue.t || 0) / totalDur) * 100);
          const widthPct = Math.max(6, Math.min(100 - leftPct, (Number(cue.d || 0.3) / totalDur) * 100));
          const shortF = (cue.f || "").replace(/^SWAV_/, "").replace(/\.wav$/i, "");
          rowsHtml.push(`
            <div class="tl-row">
              <div class="tl-row-label" title="SE #${cue.id} · ${cue.f}">🔊 SE ${idx + 1} (+${Number(cue.t || 0).toFixed(2)}s)</div>
              <div class="tl-track">
                <div class="tl-bar se-bar" data-tl-se="${cue.f}" style="left:${leftPct.toFixed(1)}%;width:${widthPct.toFixed(1)}%" title="클릭 시 단독 재생 · SE #${cue.id} · SEAD vol=${cue.vol ?? 1}">
                  <div class="tl-wf-bars">${this._wfBarsHtml(cue.wf, 36)}</div>
                  <span class="tl-bar-txt">#${cue.id} ${shortF} (${Number(cue.d || 0).toFixed(2)}s · vol ${cue.vol ?? 1})</span>
                </div>
                <div class="tl-playhead studio-tl-ph" style="left:0%;display:none"></div>
              </div>
            </div>
          `);
        });
      }

      if (cse) {
        const wPct = Math.max(8, Math.min(100, (Number(cse.d || 0.6) / totalDur) * 100));
        const shortC = (cse.f || "").replace(/^SWAV_/, "").replace(/\.wav$/i, "");
        rowsHtml.push(`
          <div class="tl-row">
            <div class="tl-row-label" title="크리티컬 전용 SE #${cse.id}">⚡ 크리티컬 SE</div>
            <div class="tl-track">
              <div class="tl-bar crit-bar" data-tl-se="${cse.f}" style="left:0%;width:${wPct.toFixed(1)}%" title="클릭 시 크리티컬 SE 재생 · SEAD vol=${cse.vol ?? 1}">
                <div class="tl-wf-bars">${this._wfBarsHtml(cse.wf, 32)}</div>
                <span class="tl-bar-txt">#${cse.id} ${shortC} (${Number(cse.d || 0).toFixed(2)}s · vol ${cse.vol ?? 1})</span>
              </div>
              <div class="tl-playhead studio-tl-ph" style="left:0%;display:none"></div>
            </div>
          </div>
        `);
      }

      this.studioTimelineBox.innerHTML = rowsHtml.join("");
      this.studioTimelineBox.querySelectorAll("[data-tl-se]").forEach((bar) => {
        bar.addEventListener("click", () => {
          const fname = bar.dataset.tlSe;
          if (!fname) return;
          this.sfx.playSeFile(fname, 0, 1.0);
          this.updateAudioBadge(`🔊 ${fname.replace(/^SWAV_/, "").replace(/\.wav$/i, "")}`);
        });
      });
      this.studioTimelineBox.querySelectorAll("[data-tl-action='vfx']").forEach((bar) => {
        bar.addEventListener("click", () => this.playSelectedVfxDirect());
      });
    }

    renderStudioSeBrowser() {
      if (!this.studioSeList || !this.studioSeGroups) return;
      const cat = this.audioCatalog;
      if (!cat) {
        this.studioSeList.innerHTML = `<div class="sim-cmd-wait">536종 SE 파형 카탈로그 로딩 중...</div>`;
        return;
      }
      // Render group chips
      const grps = [{ name: "all", count: cat.meta?.total_se || cat.se_list.length }, ...(cat.groups || [])];
      this.studioSeGroups.innerHTML = grps
        .map((g) => {
          const active = this.studioSeGroup === g.name ? "active" : "";
          const label = g.name === "all" ? `전체 (${g.count})` : `${g.name} (${g.count})`;
          return `<button type="button" class="se-grp-chip ${active}" data-segrp="${g.name}">${label}</button>`;
        })
        .join("");
      this.studioSeGroups.querySelectorAll(".se-grp-chip").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.studioSeGroup = btn.dataset.segrp;
          this.renderStudioSeBrowser();
        });
      });

      const q = this.studioSeQuery || "";
      const filtered = (cat.se_list || []).filter((s) => {
        if (this.studioSeGroup !== "all" && s.grp !== this.studioSeGroup) return false;
        if (q) {
          const hay = `${s.id} ${s.stem} ${s.grp}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      if (this.studioSeCount) {
        this.studioSeCount.textContent = `${filtered.length} / ${cat.se_list.length} SE · 무클리핑(0/${cat.se_list.length})`;
      }

      this.studioSeList.innerHTML = filtered
        .map((s) => {
          const shortName = s.stem.replace(/^SWAV_/, "");
          const silCls = s.silent ? "is-silent" : "";
          const badge = s.silent ? "무음더미" : `${s.d.toFixed(2)}s · vol ${s.vol}${s.loop ? " · 🔁" : ""}`;
          return `
            <div class="se-row-item ${silCls}" data-sef="${s.silent ? "" : s.f}" data-seloop="${s.loop}" title="#${s.id} ${s.f} · group=${s.grp} · SEAD vol=${s.vol} · peak=${s.pk} · rms=${s.rms}">
              <div class="se-play-ico">${s.silent ? "∅" : "▶"}</div>
              <div class="se-row-main">
                <div class="se-row-name">#${s.id} ${shortName}</div>
                <div class="se-row-meta">${badge}</div>
              </div>
              <div class="mini-wf">${this._wfBarsHtml(s.wf, 18)}</div>
            </div>`;
        })
        .join("");

      this.studioSeList.querySelectorAll(".se-row-item").forEach((el) => {
        el.addEventListener("click", () => {
          const fn = el.dataset.sef;
          if (!fn) return;
          if (this.sfx && this.sfx.ensureContext) this.sfx.ensureContext();
          this.sfx.playSeFile(fn, 0, 1.0);
          this.updateAudioBadge(`🔊 ${fn.replace(/^SWAV_/, "").replace(/\.wav$/i, "")}`);
        });
      });
    }

    renderStudioBgmAndExtra() {
      if (!this.studioBgmList || !this.studioExtraVfxList) return;
      const cat = this.audioCatalog;
      const bgms = cat?.bgms || this.simData.audio?.bgms || {};
      const activeKey = this.sfx.bgmState === "playing" || this.sfx.bgmState === "loading" ? this.sfx.activeBgmTheme : "";

      this.studioBgmList.innerHTML = Object.entries(bgms)
        .map(([k, b]) => {
          const isPlaying = k === activeKey;
          const dur = Number(b.dur || 1);
          const lsPct = b.ls != null ? Math.min(98, (b.ls / dur) * 100) : 0;
          const lePct = b.le != null ? Math.min(100, (b.le / dur) * 100) : 100;
          const lzW = Math.max(0, lePct - lsPct);
          return `
            <div class="bgm-card ${isPlaying ? "playing" : ""}" data-bgmkey="${k}">
              <div class="bgm-card-top">
                <div class="bgm-card-title">${isPlaying ? "⏹" : "▶"} ${b.title}</div>
                <span class="studio-meta-pill">vol ${b.vol ?? 0.6}</span>
              </div>
              <div class="bgm-card-sub">${b.desc} · ${dur.toFixed(1)}s${b.ls != null ? ` · 루프 ${b.ls.toFixed(1)}s~${b.le.toFixed(1)}s` : ""}</div>
              <div class="bgm-wf-wrap">
                ${lzW > 0 ? `<div class="bgm-loop-zone" style="left:${lsPct.toFixed(1)}%;width:${lzW.toFixed(1)}%"></div>` : ""}
                <div class="bgm-wf-bars">${this._wfBarsHtml(b.wf || [], 40)}</div>
                <div class="bgm-playhead" data-bgmph="${k}"></div>
              </div>
            </div>`;
        })
        .join("");

      this.studioBgmList.querySelectorAll(".bgm-card").forEach((card) => {
        card.addEventListener("click", () => {
          const k = card.dataset.bgmkey;
          if (!k) return;
          if (this.sfx && this.sfx.ensureContext) this.sfx.ensureContext();
          if (this.sfx.bgmState === "playing" && this.sfx.activeBgmTheme === k) {
            this.sfx.bgmEnabled = false;
            this.sfx.stopBgm();
          } else if (this.sfx.playBgmDirect) {
            this.sfx.playBgmDirect(k);
          } else {
            this.sfx.bgmEnabled = true;
            this.sfx.startBgm(k);
          }
          this.renderStudioBgmAndExtra();
        });
      });

      const extras = cat?.extra_vfx || this.simData.vfx_extra_index || [];
      const eq = this.studioExtraQuery || "";
      const filteredEx = extras.filter((x) => !eq || x.an.toLowerCase().includes(eq));
      this.studioExtraVfxList.innerHTML = filteredEx
        .map((x) => `<button type="button" class="extra-vfx-chip" data-exvfx="${x.an}" title="PS:${x.ps} SPR:${x.spr} · ${x.dur}s">${x.an} (${x.ps})</button>`)
        .join("");
      this.studioExtraVfxList.querySelectorAll(".extra-vfx-chip").forEach((btn) => {
        btn.addEventListener("click", () => {
          const an = btn.dataset.exvfx;
          if (!an || !this.selVfx) return;
          this.selVfx.value = an;
          this.playSelectedVfxDirect();
        });
      });
    }

    tickStudioPlayheads(now) {
      if (!this.studioOpen) return;
      if (now - this._lastStudioHudTick < 55) return;
      this._lastStudioHudTick = now;

      // Update Timeline playhead
      if (this.studioTab === "timeline" && this.studioTlStartTs > 0 && this.studioTlTotalDur > 0 && this.studioTimelineBox) {
        const elapsed = (now - this.studioTlStartTs) / 1000;
        const active = elapsed >= 0 && elapsed <= this.studioTlTotalDur + 0.08;
        const pct = Math.min(100, (elapsed / this.studioTlTotalDur) * 100);
        this.studioTimelineBox.querySelectorAll(".studio-tl-ph").forEach((ph) => {
          ph.style.display = active ? "block" : "none";
          if (active) ph.style.left = `${pct.toFixed(1)}%`;
        });
        if (!active) this.studioTlStartTs = 0;
      }

      // Update Phase 17 Interactive Frame Scrubber while playing
      if (this.studioTab === "vfx_layers" && !this._isScrubbingVfx && this.vfxPlayer && this.vfxPlayer.getPrimaryTime) {
        const pt = this.vfxPlayer.getPrimaryTime();
        if (pt && pt.active && pt.dur > 0) {
          if (this.studioVfxScrub) {
            this.studioVfxScrub.value = String(Math.max(0, Math.min(1000, Math.round((pt.t / pt.dur) * 1000))));
          }
          if (this.studioScrubTime) {
            this.studioScrubTime.textContent = `${pt.t.toFixed(2)} / ${pt.dur.toFixed(2)}s`;
          }
        }
      }

      // Update BGM Jukebox playhead
      if (this.studioTab === "bgm_box" && this.studioBgmList && this.sfx.getBgmProgress) {
        const prog = this.sfx.getBgmProgress();
        this.studioBgmList.querySelectorAll(".bgm-playhead").forEach((ph) => {
          const match = prog.playing && ph.dataset.bgmph === prog.theme;
          ph.style.display = match ? "block" : "none";
          if (match) ph.style.left = `${(prog.pct * 100).toFixed(1)}%`;
        });
      }
    }

    executeHit(act, hitIndex) {
      const p = act.profile;
      const aliveEnemies = this.units.enemies.filter((u) => u.hp > 0);
      const allTgs = p.isRapid && !act.caster.isEnemy ? aliveEnemies : this.getActionTargets(act);
      if (allTgs.length === 0) return;
      const tgs = p.isRapid ? [allTgs[Math.floor(Math.random() * allTgs.length)]] : allTgs;

      const vfxName = this.resolveSkillVfxName(act.skill, p, act.caster);
      let playedAuthenticVfx = false;
      let vfxDef = null;
      if (this.vfxPlayer && (hitIndex === 0 || p.isRapid)) {
        const dur = this.vfxPlayer.play(vfxName, {
          targets: tgs,
          caster: act.caster,
          isAll: p.isAll,
          label: act.skill.ko,
          retryOnLoad: hitIndex === 0,
        });
        vfxDef = this.vfxPlayer.getDef(vfxName);
        if (dur > 0) {
          playedAuthenticVfx = true;
          if (hitIndex === 0) {
            act.vfxHold = this.mode === "preview" ? Math.min(3.8, Math.max(0.65, dur * 0.82)) : Math.min(1.25, dur * 0.32);
            if (vfxDef) {
              const fxTags = [...new Set((vfxDef.sfx || []).map((s) => s.type_name))].join("+");
              const seTags = (vfxDef.cues || []).map((c) => c.f.replace(/^SWAV_/, "").replace(/\.wav$/i, "")).join("→");
              this.pushLog(
                `[원작 VFX] ${vfxName} · PS ${vfxDef.ps.length}레이어` +
                  (vfxDef.spr.length ? ` · SPR ${vfxDef.spr.length}` : "") +
                  (seTags ? ` · 🔊SE[${seTags}]` : "") +
                  (fxTags ? ` · ${fxTags}` : "")
              );
            }
          }
        }
      } else if (this.vfxPlayer) {
        vfxDef = this.vfxPlayer.getDef(vfxName);
      }
      if (!playedAuthenticVfx) {
        this.spawnRealFx(tgs, p.fxStyle);
      }

      // Evaluate battle engine outcomes first so Critical / Miss / Avoid / Golem Guard select the exact FF5 SE!
      const resolvedPairs = tgs.map((tg) => ({
        tg,
        res: window.FF5BattleEngine.resolveAction(act.caster, tg, act.skill, {
          isAll: p.isAll,
          elemOverride: this.elemMode,
          fieldState: this.fieldState,
          enchantSelf: !!act.extraOpts?.enchantSelf,
        }),
      }));

      const anyCrit = resolvedPairs.some((x) => x.res.kind === "crit");
      const allMiss = resolvedPairs.length > 0 && resolvedPairs.every((x) => x.res.kind === "miss");
      const allBlink = resolvedPairs.length > 0 && resolvedPairs.every((x) => x.res.kind === "blink");
      const allGolemBlock = resolvedPairs.length > 0 && resolvedPairs.every((x) => x.res.kind === "golem_block");

      const triggerHitAudio = (defObj) => {
        if (allMiss && this.sfx.playMiss) {
          this.sfx.playMiss();
        } else if (allBlink && this.sfx.playAvoid) {
          this.sfx.playAvoid();
        } else if (allGolemBlock && this.sfx.playGuard) {
          this.sfx.playGuard();
        } else if (this.sfx.playVfxAudio && defObj && (defObj.cues?.length || (anyCrit && defObj.cse))) {
          const played = this.sfx.playVfxAudio(defObj, {
            isCrit: anyCrit,
            isHeal: p.isHeal || p.isBuff,
            fallbackStyle: p.fxStyle,
          });
          if (played.length) {
            this.updateAudioBadge(`🔊 ${played.map((n) => n.replace(/^SWAV_/, "").replace(/\.wav$/i, "")).join(" → ")}`);
          }
        } else {
          this.sfx.playImpact(p.fxStyle, p.isHeal || p.isBuff);
        }
      };

      if (vfxDef || !this.vfxPlayer || this.sfx.mode !== "authentic") {
        triggerHitAudio(vfxDef);
      } else {
        // First hit while vfx.json is still fetching: decode & play as soon as loaded
        this.vfxPlayer.ensureLoaded().then(() => triggerHitAudio(this.vfxPlayer.getDef(vfxName)));
      }

      let enemyDiedBoss = false;
      let enemyDiedAny = false;
      for (const { tg, res } of resolvedPairs) {

        if (res.extraMpCost && !act.caster.isEnemy) {
          act.caster.mp = Math.max(0, act.caster.mp - res.extraMpCost);
        }

        if (res.kind === "enchant" && res.spellblade) {
          act.caster.spellblade = res.spellblade;
        } else if (res.kind === "quick") {
          this.quickState = { actor: act.caster, remaining: 2 };
          act.caster.atb = 100;
          if (!this.readyPlayerQueue.includes(act.caster)) this.readyPlayerQueue.unshift(act.caster);
        } else if (res.kind === "return_battle") {
          this.pushLog(`[리턴] 시공마법 리턴 발동 → 전투 개시 상태로 복귀!`);
          this.startBattle();
          return;
        } else if (res.kind === "growth_potion") {
          tg.maxHp = res.newMaxHp;
          tg.hp = res.value;
        } else if (res.kind === "lv_up") {
          tg.lv = res.value;
        } else if (res.kind === "revive") {
          tg.hp = Math.min(tg.maxHp, (tg.hp <= 0 ? 0 : tg.hp) + res.value);
          tg.pose = "Default_00";
        } else if (res.kind === "mp_heal") {
          tg.mp = Math.min(tg.maxMp || 999, (tg.mp || 0) + res.value);
        } else if (res.kind === "golem") {
          this.fieldState.golemHp = res.value;
          this.fieldState.golemMaxHp = res.value;
        } else if (res.kind === "heal" || res.kind === "absorb") {
          tg.hp = Math.min(tg.maxHp, tg.hp + res.value);
          if (res.mpHeal) tg.mp = Math.min(tg.maxMp || 999, (tg.mp || 0) + res.mpHeal);
        } else if (res.kind === "buff" || res.kind === "debuff") {
          const appliedKeys = [];
          if (res.multiStatuses) {
            res.multiStatuses.forEach((s) => {
              tg.statuses.add(s);
              appliedKeys.push(s);
              if (s === "blink") tg.blinkStacks = 2;
            });
          } else if (res.statusKey === "cure_petrify") {
            tg.statuses.delete("petrify");
          } else if (res.statusKey) {
            tg.statuses.add(res.statusKey);
            appliedKeys.push(res.statusKey);
            if (res.statusKey === "blink") tg.blinkStacks = 2;
            if (res.statusKey === "haste") tg.statuses.delete("slow");
            if (res.statusKey === "slow") tg.statuses.delete("haste");
          }
          // Phase 14: Trigger authentic condition.csv status overlay VFX on target!
          if (this.vfxPlayer && appliedKeys.length && this.simData.status_vfx) {
            const stVfx = this.simData.status_vfx[appliedKeys[0]];
            if (stVfx && stVfx !== vfxName) {
              this.vfxPlayer.play(stVfx, { targets: [tg], caster: act.caster, isAll: false, label: appliedKeys[0] });
            }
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

          if (tg.isEnemy && prevHp > 0 && tg.hp === 0) {
            enemyDiedAny = true;
            const dType = tg.disappearType || (tg.isBoss || tg.maxHp >= 5000 ? 2 : 1);
            const bigBoss = dType === 2 || dType === 3 || !!(tg.isBoss || tg.maxHp >= 5000);
            if (bigBoss) enemyDiedBoss = true;
            // Phase 17+18: Exact monster.csv disappear_type_id (1=Normal, 2=Boss scanline, 3=Neo Exdeath cosmic dissolve, 4=Gilgamesh/Page warp!)
            tg.deathMax = dType === 3 ? 3.4 : dType === 2 ? 2.5 : dType === 4 ? 1.25 : 1.05;
            tg.deathTimer = tg.deathMax;
            if (bigBoss) this.shakeTime = Math.max(this.shakeTime, 0.55);
            if (dType === 4 && this.vfxPlayer && this.vfxPlayer.hasDef("ef_ff5_gilgameshjump")) {
              this.vfxPlayer.play("ef_ff5_gilgameshjump", { targets: [tg], caster: tg, isAll: false, label: `${tg.name} 퇴장` });
            }
            const encNow = this.getEncounterPreset();
            if (encNow?.backdrop_sprite && this.units.enemies.every((e) => e.hp <= 0)) {
              this.backdropDeathMax = 3.2;
              this.backdropDeathTimer = 3.2;
              enemyDiedBoss = true;
              if (this.vfxPlayer && this.vfxPlayer.hasDef("ef_ff5_lastbossend")) {
                this.vfxPlayer.play("ef_ff5_lastbossend", { targets: [tg], caster: tg, isAll: true, label: "네오 엑스데스 소멸" });
              }
            }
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
          res.kind === "heal" || res.kind === "absorb" || res.kind === "revive" || res.kind === "growth_potion"
            ? "#6bff9e"
            : res.kind === "crit" || res.kind === "enchant" || res.kind === "quick" || res.kind === "lv_up"
              ? "#ffe066"
              : res.kind === "buff" || res.kind === "golem" || res.kind === "golem_block" || res.kind === "mp_heal"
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
      if (enemyDiedAny && this.sfx.playEnemyDefeated) {
        window.setTimeout(() => this.sfx.playEnemyDefeated(enemyDiedBoss), 200);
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
        this.sfx.stopBgm();
        this.sfx.playVictory();
        const totExp = this.units.enemies.reduce((a, b) => a + (b.exp || 0), 0);
        const enc = this.getEncounterPreset();
        const totAbp = enc.gimmick === "magic_pot" ? 100 : enc.key === "statues5" ? 8 : this.units.enemies[0]?.abp || 5;
        const drops = [];
        this.units.enemies.forEach((en) => {
          if (en.dropItems && en.dropItems.length > 0 && Math.random() * 100 < Math.max(40, en.dropRate || 50)) {
            drops.push(en.dropItems[0]);
          }
        });
        const lootStr = [
          drops.length ? `드롭[${drops.join(", ")}]` : "",
          this.stolenLog.length ? `훔친 전리품[${this.stolenLog.join(", ")}]` : "",
        ]
          .filter(Boolean)
          .join(" · ");
        this.pushLog(`[승리!] EXP +${totExp.toLocaleString()} · ABP +${totAbp}${lootStr ? ` · ${lootStr}` : ""}`);
        this.renderCommandBar();
      } else if (aliveParty.length === 0) {
        this.battleResult = "defeat";
        this.sfx.stopBgm();
        if (this.sfx.playGameOver) this.sfx.playGameOver();
        this.pushLog(`[전멸] 파티가 전멸했습니다. (레퀴엠 재생)`);
        this.renderCommandBar();
      }
    }

    update(dt) {
      if (this.encountTimer > 0) this.encountTimer = Math.max(0, this.encountTimer - dt);
      if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.9);
      if (this.dialogueTimer > 0) {
        this.dialogueTimer = Math.max(0, this.dialogueTimer - dt);
        if (this.dialogueTimer <= 0) this.dialogueText = "";
      }

      [...this.units.party, ...this.units.enemies].forEach((u) => {
        if (u.hurtTimer > 0) u.hurtTimer = Math.max(0, u.hurtTimer - dt);
        if (u.castFlash > 0) u.castFlash = Math.max(0, u.castFlash - dt);
        if (u.enterTimer > 0) u.enterTimer = Math.max(0, u.enterTimer - dt);
        if (u.deathTimer > 0) {
          u.deathTimer = Math.max(0, u.deathTimer - dt);
          if (Math.random() < (u.isBoss ? 0.55 : 0.25)) {
            this.particles.push({
              kind: "orb",
              x: u.x + (Math.random() - 0.5) * (u.isBoss ? 72 : 34),
              y: u.y + (Math.random() - 0.5) * (u.isBoss ? 68 : 30),
              vx: (Math.random() - 0.5) * 32,
              vy: -36 - Math.random() * 52,
              size: u.isBoss ? 3.5 : 2.5,
              color: Math.random() < 0.5 ? "#ff6826" : "#ffd866",
              life: 0.42,
              maxLife: 0.42,
            });
          }
        }
      });
      if (this.backdropDeathTimer > 0) {
        this.backdropDeathTimer = Math.max(0, this.backdropDeathTimer - dt);
        if (Math.random() < 0.75) {
          this.particles.push({
            kind: "orb",
            x: 118 + (Math.random() - 0.5) * 140,
            y: 112 + (Math.random() - 0.5) * 130,
            vx: (Math.random() - 0.5) * 40,
            vy: -45 - Math.random() * 65,
            size: 4,
            color: Math.random() < 0.5 ? "#ff5222" : "#ffe680",
            life: 0.52,
            maxLife: 0.52,
          });
        }
      }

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
      if (this.vfxPlayer) {
        this.vfxPlayer.update(dt);
        if (this.vfxPlayer.consumePendingBgChange) {
          const nextBgNum = this.vfxPlayer.consumePendingBgChange();
          if (nextBgNum > 0) {
            const targetBgId = `BG_FF5_${String(nextBgNum).padStart(2, "0")}`;
            if ((this.simData.backgrounds || []).some((b) => b.id === targetBgId)) {
              this.bgId = targetBgId;
              if (this.selBg) this.selBg.value = targetBgId;
              this.flashColor = "#e8d6ff";
              this.flashAlpha = 0.55;
              this.pushLog(`[배경 전환] 원작 VFX change_bg_id=${nextBgNum} → ${targetBgId} 실시간 전환!`);
            }
          }
        }
      }
      this.popups = this.popups.filter((pp) => {
        pp.life -= dt;
        if (pp.life <= 0) return false;
        if (pp.life > pp.maxLife - 0.25) {
          pp.y += pp.vy * dt;
          pp.vy += 150 * dt;
        }
        return true;
      });

      const waitPaused =
        this.mode === "live" &&
        (!!this.quickState || (this.atbMode === "wait" && this.readyPlayerQueue.length > 0));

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
          if (!p.isPhysical || p.isSpellblade) {
            const cat = act.skill.category || "";
            const castKind = p.isSummon
              ? "summon"
              : p.isSpellblade || cat === "spellblade"
                ? "spellblade"
                : cat === "dance"
                  ? "dance"
                  : cat === "song"
                    ? "song"
                    : cat === "white" || p.isHeal || p.isBuff
                      ? "white"
                      : cat === "time"
                        ? "time"
                        : cat === "blue"
                          ? "blue"
                          : "black";
            this.sfx.playCast(castKind);
            // Phase 14: Play authentic chanting.csv Spell-School Casting VFX Aura on caster!
            const chantVfx = this.simData.chanting_vfx?.[castKind];
            if (chantVfx && this.vfxPlayer && !c.isEnemy) {
              this.vfxPlayer.play(chantVfx, { targets: [c], caster: c, isAll: false, label: `${castKind} 영창` });
            }
          }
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
            const useRightHand = p.hasDualWield && (act.hitDone % 2 === 1) && c.poses?.RightAttack_00;
            const swingStep = Math.floor(act.t * 16) % 2;
            c.pose = useRightHand
              ? (swingStep ? "RightAttack_00" : "RightAttack_01")
              : (swingStep ? "LeftAttack_00" : "LeftAttack_01");
          }
        }
        const expected = Math.min(p.multiHits, Math.floor(act.t / hitInt) + 1);
        while (act.hitDone < expected) {
          this.executeHit(act, act.hitDone);
          act.hitDone++;
        }
        const impactEnd = Math.max(p.multiHits * hitInt + 0.42, act.vfxHold || 0);
        if (act.t >= impactEnd) {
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
          const finishedWasQuickCast = act.skill.id === 159 || (act.skill.process_prog || "").toUpperCase() === "QUICK" || /^퀵$|quick/i.test(act.skill.ko || "");
          this.bannerText = "";
          this.activeAction = null;
          if (this.mode === "live" && !c.isEnemy && !finishedWasQuickCast && !act.extraOpts?.dualcastLabel) {
            this.consumeQuickTurnIfActive(c);
          }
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

    /** Phase 17+18: Authentic FF5 monster.csv 4-type disintegration (1=Normal, 2=Boss scanline, 3=Neo Exdeath cosmic void, 4=Gilgamesh/Page warp) */
    _drawDisintegratingSprite(ctx, img, dx, dy, dw, dh, prog, isBoss, disType = 2) {
      const p = Math.max(0, Math.min(1, prog));
      const inv = 1 - p;
      if (inv <= 0.01) return;
      if (disType === 4) {
        // Gilgamesh / Library Page warp-leap upward spin exit!
        ctx.save();
        ctx.globalAlpha = Math.max(0, inv * 1.15);
        ctx.translate(dx + dw / 2, dy + dh / 2 - p * p * 110);
        ctx.rotate(p * Math.PI * 3.5);
        ctx.scale(Math.max(0.12, inv), Math.max(0.12, inv));
        ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
        ctx.restore();
        return;
      }
      const strips = Math.max(12, Math.min(64, Math.round(dh / 2)));
      const srcStripH = img.naturalHeight / strips;
      const dstStripH = dh / strips;
      const nowTick = Math.floor(performance.now() * 0.032);
      const isCosmic = disType === 3;
      ctx.save();
      for (let i = 0; i < strips; i++) {
        const rowFrac = i / strips;
        const threshold = rowFrac * 0.55 + ((i % 2) * 0.14);
        const stripLife = Math.max(0, Math.min(1, (inv - (1 - threshold) * 0.22) / 0.78));
        if (stripLife <= 0.02) continue;
        const spread = (i % 2 === 0 ? 1 : -1) * p * p * (isCosmic ? 42 : isBoss ? 26 : 14);
        const jitter = Math.sin(i * 1.9 + p * 28) * p * (isCosmic ? 8 : isBoss ? 5 : 2.5);
        ctx.globalAlpha = Math.max(0, Math.min(1, stripLife * (nowTick % 2 === 0 ? 1.0 : 0.78)));
        ctx.drawImage(
          img,
          0,
          i * srcStripH,
          img.naturalWidth,
          srcStripH,
          Math.round(dx + spread + jitter),
          Math.round(dy + i * dstStripH - p * (isCosmic ? 22 : isBoss ? 12 : 6)),
          dw,
          Math.ceil(dstStripH)
        );
      }
      // Iconic FF5 fiery crimson-orange (boss) or golden-white (Neo Exdeath) dissolve flash overlay
      if (nowTick % 2 === 0 && p < 0.88) {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = Math.max(0, inv * (isCosmic ? 0.68 : isBoss ? 0.52 : 0.36));
        ctx.fillStyle = isCosmic ? "#fff0b0" : isBoss ? "#ff4e1a" : "#ff8833";
        ctx.fillRect(Math.round(dx), Math.round(dy), dw, Math.round(dh * inv));
      }
      ctx.restore();
    }

    render() {
      const ctx = this.ctx;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      const vfxShake = this.vfxPlayer ? this.vfxPlayer.getShakeOffset() : { x: 0, y: 0 };
      const sx = (this.shakeTime > 0 ? (Math.random() - 0.5) * 7 : 0) + vfxShake.x;
      const sy = (this.shakeTime > 0 ? (Math.random() - 0.5) * 6 : 0) + vfxShake.y;
      if (sx !== 0 || sy !== 0) ctx.translate(sx, sy);

      // 1. Background
      ctx.fillStyle = "#080d1c";
      ctx.fillRect(0, 0, W, H);
      const bgImg = this.loadImg(this.getBgPreset()?.src);
      if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
        ctx.drawImage(bgImg, 0, 0, bgImg.naturalWidth, bgImg.naturalHeight, 0, 0, W, STAGE_H);
      }

      // 1.5 Authentic FF5 VFX Back Layer (MultiplicationColor / Summon Dim)
      if (this.vfxPlayer) this.vfxPlayer.renderBack(ctx);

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

      // 2. Encounter Boss Backdrop (e.g. Neo Exdeath giant composite sprite behind 4 target parts + boss death disintegration!)
      const enc = this.getEncounterPreset();
      const anyEnemyAlive = this.units.enemies.some((e) => e.hp > 0);
      if (enc?.backdrop_sprite && (anyEnemyAlive || this.backdropDeathTimer > 0)) {
        const bimg = this.loadImg(enc.backdrop_sprite);
        if (bimg && bimg.complete && bimg.naturalWidth > 0) {
          const ratio = Math.min(188 / bimg.naturalWidth, 174 / bimg.naturalHeight, 2.0);
          const dw = Math.round(bimg.naturalWidth * ratio);
          const dh = Math.round(bimg.naturalHeight * ratio);
          const bx = Math.round(118 - dw / 2);
          const by = Math.round(112 - dh / 2);
          if (!anyEnemyAlive && this.backdropDeathTimer > 0) {
            const prog = 1 - this.backdropDeathTimer / Math.max(0.1, this.backdropDeathMax || 3.2);
            this._drawDisintegratingSprite(ctx, bimg, bx, by, dw, dh, prog, true, 3);
          } else {
            const hurtAny = this.units.enemies.some((e) => e.hurtTimer > 0 && Math.floor(e.hurtTimer * 24) % 2 === 0);
            if (!hurtAny) {
              ctx.drawImage(bimg, bx, by, dw, dh);
            }
          }
        }
      }

      // 2.5 Enemies + Authentic 4-Type Entrance & Disintegration + Selected Target Marker
      const selEnemy = this.getSelectedEnemy();
      const entShake = this.vfxPlayer && this.vfxPlayer.getEntityShakeOffset ? this.vfxPlayer.getEntityShakeOffset() : { x: 0, y: 0 };
      for (const en of this.units.enemies) {
        if (en.hp <= 0) {
          if (en.deathTimer > 0 && en.src) {
            const img = this.loadImg(en.src);
            if (img && img.complete && img.naturalWidth > 0) {
              const maxDim = this.units.enemies.length >= 4 ? 54 : en.isBoss ? 128 : 58;
              const ratio = Math.min(maxDim / img.naturalWidth, maxDim / img.naturalHeight, 2.0);
              const dw = Math.round(img.naturalWidth * ratio);
              const dh = Math.round(img.naturalHeight * ratio);
              const prog = 1 - en.deathTimer / Math.max(0.1, en.deathMax || 1.15);
              this._drawDisintegratingSprite(ctx, img, Math.round(en.x - dw / 2), Math.round(en.y - dh / 2), dw, dh, prog, !!(en.isBoss || en.maxHp >= 5000), en.disappearType || 2);
            }
          }
          continue;
        }
        const img = en.src ? this.loadImg(en.src) : null;
        const blink = en.hurtTimer > 0 && Math.floor(en.hurtTimer * 24) % 2 === 0;
        const knock = (en.hurtTimer > 0 ? -Math.sin(en.hurtTimer * 25) * 6 : 0) + entShake.x;
        const entFrac = en.enterTimer > 0 ? 1 - en.enterTimer / Math.max(0.1, en.enterMax || 0.58) : 1;

        if (!blink && img && img.complete && img.naturalWidth > 0) {
          ctx.fillStyle = "rgba(0,0,0,0.4)";
          ctx.beginPath();
          ctx.ellipse(en.x, en.y + 24, 22 * Math.min(1, entFrac + 0.2), 6, 0, 0, Math.PI * 2);
          ctx.fill();
          const maxDim = this.units.enemies.length >= 4 ? 54 : en.isBoss ? 128 : 58;
          const ratio = Math.min(maxDim / img.naturalWidth, maxDim / img.naturalHeight, 2.0);
          const dw = Math.round(img.naturalWidth * ratio);
          const dh = Math.round(img.naturalHeight * ratio);
          ctx.save();
          let ex = Math.round(en.x - dw / 2 + knock);
          let ey = Math.round(en.y - dh / 2);
          if (entFrac < 1) {
            if (en.inType === 5) {
              ex -= Math.round((1 - entFrac) * 95);
            } else if (en.inType === 7) {
              // Book/Warp emerge vertical beam!
              ctx.globalAlpha = Math.max(0.15, entFrac);
              ey -= Math.round((1 - entFrac) * 28);
              ctx.fillStyle = `rgba(140, 220, 255, ${((1 - entFrac) * 0.55).toFixed(3)})`;
              ctx.fillRect(Math.round(en.x - 16), 0, 32, Math.round(en.y + 24));
            } else {
              // inType === 6: Boss dramatic fade-in materialize
              ctx.globalAlpha = Math.max(0.08, entFrac);
            }
          }
          ctx.drawImage(img, ex, ey, dw, dh);
          ctx.restore();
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

      // 3. Party (Phase 17: 12-pose Dying_00/RightAttack, Toad/Mini Sprite Swaps, Float/Petrify/Poison/Sleep/Confuse visuals!)
      const activeMenuPc = this.mode === "live" ? this.getActiveMenuPlayer() : null;
      const nowSec = performance.now() * 0.001;
      for (const pc of this.units.party) {
        const isToad = pc.statuses.has("toad");
        const isMini = !isToad && pc.statuses.has("mini");
        const stSprites = isToad
          ? this.simData.party_status_sprites?.[pc.pid]?.toad
          : isMini
            ? this.simData.party_status_sprites?.[pc.pid]?.mini
            : null;
        const activePoseSet = stSprites && stSprites.Default_00 ? stSprites : pc.poses;

        let poseKey = pc.hp <= 0 ? (activePoseSet?.Down_00 ? "Down_00" : "Damage_00") : pc.pose;
        if (pc.hp > 0 && pc.hp <= pc.maxHp * 0.25 && poseKey === "Default_00" && !stSprites && pc.poses?.Dying_00) {
          poseKey = "Dying_00";
        }
        if (stSprites && !stSprites[poseKey]) {
          poseKey = /Attack/.test(poseKey) ? "LeftAttack_00" : poseKey === "Win_00" ? "Win_00" : "Default_00";
        }
        const img = this.loadImg(activePoseSet?.[poseKey] || activePoseSet?.Default_00 || pc.poses?.Default_00);
        const blink = pc.hurtTimer > 0 && Math.floor(pc.hurtTimer * 24) % 2 === 0;
        const floatY = pc.hp > 0 && !pc.airborne && pc.statuses.has("float") ? -10 + Math.sin(nowSec * 5.2 + pc.idx) * 2.5 : 0;
        const drawY = Math.round(pc.y - 21 + pc.jumpY + floatY);

        ctx.fillStyle = "rgba(0,0,0,0.4)";
        ctx.beginPath();
        ctx.ellipse(pc.x, pc.y + 18, pc.airborne ? 7 : isMini ? 8 : 12, 4, 0, 0, Math.PI * 2);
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
            ctx.drawImage(img, Math.round(pc.x - 15), drawY, 42, 42);
            ctx.restore();
          }
          ctx.save();
          if (pc.hp <= 0) ctx.globalAlpha = 0.5;
          if (pc.statuses.has("petrify")) {
            ctx.filter = "grayscale(1) contrast(1.12) brightness(0.9)";
          }
          ctx.drawImage(img, Math.round(pc.x - 21), drawY, 42, 42);
          ctx.restore();

          // Phase 19: Authentic condition_effect_assets_all Blind (dark sunglasses) & Poison/Venom (floating bubbles) PNG sprites!
          if (pc.hp > 0 && pc.statuses.has("blind")) {
            const blindSrc = this.simData.condition_sprites?.blind;
            const blindImg = blindSrc ? this.loadImg(blindSrc) : null;
            if (blindImg && blindImg.complete && blindImg.naturalWidth > 0) {
              ctx.save();
              ctx.imageSmoothingEnabled = false;
              ctx.drawImage(blindImg, Math.round(pc.x - 10), drawY + 11, 20, 7);
              ctx.restore();
            }
          }
          if (pc.hp > 0 && (pc.statuses.has("poison") || pc.statuses.has("venom"))) {
            const isVen = pc.statuses.has("venom");
            const pSrc = this.simData.condition_sprites?.[isVen ? "venom" : "poison"];
            const pImg = pSrc ? this.loadImg(pSrc) : null;
            if (pImg && pImg.complete && pImg.naturalWidth > 0) {
              const pPhase = (nowSec * 1.4 + pc.idx * 0.37) % 1;
              ctx.save();
              ctx.imageSmoothingEnabled = false;
              ctx.globalAlpha = Math.sin(pPhase * Math.PI) * 0.92;
              ctx.drawImage(pImg, Math.round(pc.x - 13), Math.round(drawY - 2 - pPhase * 12), 26, 26);
              ctx.restore();
            } else if (Math.sin(nowSec * 7 + pc.idx) > 0.35) {
              ctx.save();
              ctx.globalCompositeOperation = "lighter";
              ctx.fillStyle = "rgba(176, 82, 255, 0.28)";
              ctx.beginPath();
              ctx.arc(pc.x, pc.y + floatY, 15, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }
          }

          // Sleep floating Zzz indicator
          if (pc.hp > 0 && pc.statuses.has("sleep")) {
            const zy = drawY - 2 - ((nowSec * 14) % 10);
            ctx.save();
            ctx.font = "bold 9px monospace";
            ctx.fillStyle = "#081028";
            ctx.fillText("Zzz", pc.x + 9, zy + 1);
            ctx.fillStyle = "#9ce6ff";
            ctx.fillText("Zzz", pc.x + 8, zy);
            ctx.restore();
          }

          // Confuse orbiting golden stars
          if (pc.hp > 0 && pc.statuses.has("confuse")) {
            ctx.save();
            for (let si = 0; si < 2; si++) {
              const ang = nowSec * 6.5 + si * Math.PI;
              const sx2 = pc.x + Math.cos(ang) * 11;
              const sy2 = drawY + 2 + Math.sin(ang) * 3.5;
              ctx.fillStyle = "#ffe066";
              ctx.fillRect(Math.round(sx2) - 1, Math.round(sy2) - 1, 3, 3);
            }
            ctx.restore();
          }

          // Phase 18: Authentic battle_equipment_asset.csv 3-Type Weapon Motion (1=Slash arc, 2=Thrust lunge, 3=Bow/Harp/Spin)
          if (
            this.activeAction?.caster === pc &&
            this.activeAction.profile.isPhysical &&
            (this.activeAction.phase === "impact" || (this.activeAction.phase === "cast" && this.activeAction.profile.isSpellblade))
          ) {
            const weapSrc = pc.weapon?.sprite || this.simData.sword_sprite;
            const sw = this.loadImg(weapSrc);
            if (sw && sw.complete && sw.naturalWidth > 0) {
              const mType = pc.weapon?.motion_type || 1;
              const isImp = this.activeAction.phase === "impact";
              const at = this.activeAction.t;
              ctx.save();
              let wx = pc.x - 16;
              let wy = pc.y - 4 + pc.jumpY + floatY;
              let wRot = -0.3;
              if (mType === 2) {
                // Spears / Lances / Staves / Rods: horizontal linear thrust!
                wx += isImp ? -Math.abs(Math.sin(at * 24)) * 18 : 2;
                wRot = -0.08;
              } else if (mType === 3) {
                // Bows / Harps / Axes / Boomerangs: draw/strum vibration or overhead spin
                if (pc.weapon?.weapon_prog === "AXE") {
                  wRot = isImp ? -at * 22 : -0.4;
                } else {
                  wx += isImp ? Math.sin(at * 42) * 3 : 0;
                  wRot = isImp ? -0.15 + Math.sin(at * 34) * 0.16 : -0.1;
                }
              } else {
                // Swords / Knives / Katanas: classic overhead slash arc!
                wRot = isImp ? -0.9 + Math.sin(at * 30) * 0.85 : -0.3;
              }
              ctx.translate(wx, wy);
              ctx.rotate(wRot);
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
          ctx.arc(pc.x - 14, pc.y - 4 + floatY, 4, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 4. Authentic Extracted FF5 Multi-Layer VFX Player (339 Unity Shuriken + Summons + EffectProperty!)
      if (this.vfxPlayer) {
        this.vfxPlayer.activeSeLabel = this.sfx.getLastSeLabel ? this.sfx.getLastSeLabel() : "";
        this.vfxPlayer.renderFront(ctx);
      }

      // 4.5 Legacy Fallback FX PNG Overlays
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

      // 6. Flash + Phase 18 Authentic FF5 Encounter Transition Overlay (encount_effect.csv + SE #13!)
      if (this.flashAlpha > 0) {
        ctx.fillStyle = this.flashColor;
        ctx.globalAlpha = this.flashAlpha;
        ctx.fillRect(0, 0, W, STAGE_H);
        ctx.globalAlpha = 1;
      }
      if (this.encountTimer > 0) {
        const ep = 1 - this.encountTimer / Math.max(0.1, this.encountMax || 0.62); // 0 -> 1
        const inv = 1 - ep;
        const isVoid = this.encountType === "bossec";
        const isBossEnc = this.encountType === "boss";
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, W, STAGE_H);
        ctx.clip();
        // Expanding radial swirl shutter bars
        ctx.translate(W * 0.5, STAGE_H * 0.5);
        ctx.rotate(ep * (isVoid ? 3.2 : 2.1));
        const rays = isVoid ? 12 : 8;
        for (let ri = 0; ri < rays; ri++) {
          ctx.rotate((Math.PI * 2) / rays);
          ctx.fillStyle = isVoid
            ? `rgba(130, 72, 255, ${(inv * 0.52).toFixed(3)})`
            : isBossEnc
              ? `rgba(255, 76, 42, ${(inv * 0.45).toFixed(3)})`
              : `rgba(180, 226, 255, ${(inv * 0.42).toFixed(3)})`;
          ctx.fillRect(Math.round(ep * 180), -10 * inv, 320, Math.max(2, 26 * inv));
        }
        ctx.restore();
        // Initial white/crimson flash fade-out
        if (ep < 0.45) {
          const fa = (1 - ep / 0.45) * 0.72;
          ctx.fillStyle = isVoid ? `rgba(220, 185, 255, ${fa.toFixed(3)})` : isBossEnc ? `rgba(255, 200, 170, ${fa.toFixed(3)})` : `rgba(255, 255, 255, ${fa.toFixed(3)})`;
          ctx.fillRect(0, 0, W, STAGE_H);
        }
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

      // 7.5 Golem Physical Shield & Quick Time-Stop Badges (top stage)
      if (this.fieldState.golemHp > 0) {
        this.drawFFWindow(W - 134, 6, 128, 22, false);
        ctx.font = "bold 10px monospace";
        ctx.fillStyle = "#ffe082";
        ctx.fillText(`🗿골렘 ${this.fieldState.golemHp}/${this.fieldState.golemMaxHp}`, W - 126, 20);
      }
      if (this.quickState) {
        this.drawFFWindow(6, 6, 140, 22, true);
        ctx.font = "bold 10px Pretendard, sans-serif";
        ctx.fillStyle = "#ffe66d";
        ctx.fillText(`⏱ QUICK 시간정지 (${this.quickState.remaining}회)`, 13, 20);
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
