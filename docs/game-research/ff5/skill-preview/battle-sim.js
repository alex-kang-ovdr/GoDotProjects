/**
 * FF5 Pixel Remaster Canvas 2D Side-View Battle Skill/Magic Simulator
 * Renders real extracted FF5 backgrounds, 4-party job sprites, monsters, weapons,
 * ATB gauge charge, Reflect bounce/pierce, element multipliers, and 16-bit synth SFX.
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

  // Retro Web Audio 16-bit SFX synth (no external audio assets required)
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
    tone(freq, dur, type = "square", gain = 0.08, endFreq = null, delay = 0) {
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
    noise(dur, gain = 0.07, delay = 0) {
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
      this.tone(880, 0.07, "square", 0.05, 1174, 0);
      this.tone(1318, 0.09, "square", 0.05, 1760, 0.06);
    }
    playCast(kind) {
      if (kind === "summon") {
        [330, 440, 554, 659, 880].forEach((f, i) => this.tone(f, 0.14, "triangle", 0.06, f * 1.15, i * 0.055));
      } else if (kind === "heal" || kind === "buff") {
        [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.12, "sine", 0.06, f * 1.05, i * 0.05));
      } else {
        [440, 587, 740].forEach((f, i) => this.tone(f, 0.09, "square", 0.045, f * 1.2, i * 0.045));
      }
    }
    playImpact(style, isHeal) {
      if (isHeal) {
        [659, 880, 1174, 1568].forEach((f, i) => this.tone(f, 0.15, "triangle", 0.065, f, i * 0.055));
        return;
      }
      if (style === "thunder") {
        this.noise(0.18, 0.09);
        this.tone(920, 0.22, "sawtooth", 0.07, 110);
      } else if (style === "ice") {
        [1400, 1760, 1180, 2093].forEach((f, i) => this.tone(f, 0.08, "triangle", 0.06, f * 0.7, i * 0.035));
      } else if (style === "fire" || style === "earth" || style === "summon") {
        this.noise(0.32, 0.09);
        this.tone(180, 0.34, "sawtooth", 0.08, 45);
      } else if (style === "holy") {
        [880, 1318, 1760, 2637].forEach((f, i) => this.tone(f, 0.22, "sine", 0.06, f * 1.1, i * 0.04));
      } else {
        this.noise(0.1, 0.08);
        this.tone(320, 0.12, "square", 0.07, 90);
      }
    }
    playReflect() {
      this.tone(1046, 0.09, "triangle", 0.07, 1975, 0);
      this.tone(1568, 0.11, "triangle", 0.06, 880, 0.07);
    }
  }

  class FF5BattleSimulator {
    constructor(catalog, jobsById) {
      this.catalog = catalog;
      this.jobsById = jobsById;
      this.simData = catalog.battle_sim || { backgrounds: [], party: [], monsters: [], sword_sprite: "" };
      this.sfx = new RetroSfx();
      this.imgCache = new Map();
      this.rafId = 0;
      this.lastTs = 0;

      // Simulation config
      this.skill = null;
      this.bgId = this.simData.backgrounds[0]?.id || "BG_FF5_01";
      this.monsterId = this.simData.monsters[0]?.id || 1;
      this.elemMode = "normal"; // normal | weak | resist | immune | absorb
      this.reflectOn = false;
      this.speedMult = 1;

      // Runtime state
      this.phase = "idle"; // atb -> step -> cast -> reflect -> impact -> settle -> done
      this.t = 0;
      this.particles = [];
      this.popups = [];
      this.shakeTime = 0;
      this.flashAlpha = 0;
      this.flashColor = "#ffffff";
      this.dimAlpha = 0;
      this.logs = [];
      this.units = { party: [], enemies: [] };
      this.simProfile = null;
      this.impactTriggered = false;
      this.hitCountDone = 0;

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
      this.btnSpeed = document.getElementById("simSpeedBtn");
      this.btnSfx = document.getElementById("simSfxBtn");
      this.btnClose = document.getElementById("simCloseBtn");

      // Populate dropdowns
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
        this.startSimulation();
      });
      this.selBg.addEventListener("change", () => {
        this.bgId = this.selBg.value;
      });
      this.selElem.addEventListener("change", () => {
        this.elemMode = this.selElem.value;
        this.startSimulation();
      });
      this.chkReflect.addEventListener("change", () => {
        this.reflectOn = this.chkReflect.checked;
        this.startSimulation();
      });
      this.btnReplay.addEventListener("click", () => this.startSimulation());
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

    classifySkillProfile(e) {
      const name = `${e.ko} ${e.en}`.toLowerCase();
      const desc = `${e.desc_ko} ${e.desc_en}`.toLowerCase();
      const cat = e.category;
      const isEnemyCaster = cat === "enemy";
      const isHeal =
        /케알|cure|cura|curaga|레이즈|raise|arise|에스나|esuna|포션|potion|엘릭서|elixir|화이트 윈드|white wind|차크라|chakra|치유|recover|소생|revive|생명수/.test(name) ||
        (/회복|치료|부활|restore/.test(desc) && e.power >= 0 && !/피해|데미지|damage|흡수|drain/.test(desc));
      const isBuff =
        !isHeal &&
        (/프로테스|protect|셸|shell|리플렉|reflect|블링크|blink|헤이스트|haste|리제네|regen|레비테트|float|퀵|quick|분신|image|노래|song|배리어|barrier|실드|shield|힘 축적|focus|수비|guard|마이티 가드|mighty guard/.test(name) ||
          (cat === "song" && !/레퀴엠|사랑|유혹/.test(name)) ||
          e.is_passive ||
          /아군|자신/.test(e.range_ko));
      const isAll = /전체|all|everyone/.test(e.range_ko) || /전체/.test(desc) || cat === "summon" || cat === "summon_act" || cat === "song";
      const isJump = /점프|jump/.test(name);
      const isRapid = /난사|rapid fire/.test(name);
      const isCoin = /동전|zeninage/.test(name);
      const isThrow = /던지기|throw/.test(name) && !isCoin;
      const isSpellblade = cat === "spellblade";
      const isSummon = cat === "summon" || cat === "summon_act";
      const isDance = cat === "dance";
      const isPhysical =
        isJump || isRapid || isCoin || isThrow || isSpellblade || /공격|발차기|칼등치기|발도술|약탈|용검|고블린 펀치|검무|조준|격투|이도류/.test(name);

      let fxStyle = e.attr?.code && e.attr.code !== "none" ? e.attr.code : "none";
      if (isHeal) fxStyle = "heal";
      else if (isBuff) fxStyle = "buff";
      else if (isSummon) fxStyle = "summon";
      else if (isJump) fxStyle = "jump";
      else if (isRapid) fxStyle = "rapid";
      else if (isCoin) fxStyle = "coin";
      else if (isThrow) fxStyle = "throw";
      else if (isSpellblade) fxStyle = "spellblade";
      else if (isDance) fxStyle = "dance";
      else if (cat === "song") fxStyle = "song";
      else if (fxStyle === "none" && /플레어|메테오|바하무트|기가|알마게스트/.test(name)) fxStyle = "fire";
      else if (fxStyle === "none" && /아쿠아|타이달|리바이어선/.test(name)) fxStyle = "water";
      else if (fxStyle === "none" && /홀리|레퀴엠/.test(name)) fxStyle = "holy";
      else if (fxStyle === "none" && /데스|데존|중력|그라비|블랙홀|슬로우|스톱|올드/.test(name)) fxStyle = "dark";
      else if (fxStyle === "none" && isPhysical) fxStyle = "slash";

      const multiHits = isRapid ? 4 : Math.max(1, Math.min(4, e.hits || 1));

      return {
        isEnemyCaster,
        targetSide: isEnemyCaster ? (isHeal || isBuff ? "enemies" : "party") : isHeal || isBuff ? "party" : "enemies",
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
        multiHits,
        canReflect: !isPhysical && !isSummon && !e.is_passive && !isJump && !isCoin && !isThrow,
      };
    }

    open(skillEntry) {
      this.skill = skillEntry;
      this.simProfile = this.classifySkillProfile(skillEntry);

      // Default sensible enemy preset
      if (this.simProfile.isAll && this.monsterId === 1) {
        // Goblin x3 looks awesome for AoE!
      }
      this.selMonster.value = String(this.monsterId);
      this.selBg.value = this.bgId;
      this.selElem.value = this.elemMode;
      this.chkReflect.checked = this.reflectOn;

      const job = this.jobsById.get(skillEntry.job_id);
      this.titleEl.textContent = `${skillEntry.ko} (${skillEntry.en})`;
      this.subEl.textContent = `#${skillEntry.id} · ${skillEntry.category_ko}${job ? ` · ${job.ko}` : ""} · MP ${skillEntry.mp} · 위력 ${skillEntry.power} · ${skillEntry.attr?.ko || "무속성"} · ${skillEntry.range_ko}`;

      this.backdrop.classList.remove("hidden");
      this.startSimulation();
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
      const job = this.jobsById.get(e.job_id) || this.jobsById.get(1);
      const casterSprites = job?.sprites || this.simData.party[0]?.poses || {};
      const partyPositions = [
        { x: 378, y: 78 },
        { x: 394, y: 112 },
        { x: 410, y: 146 },
        { x: 426, y: 180 },
      ];
      const party = partyPositions.map((pos, idx) => {
        const p = this.simData.party[idx] || { name: `아군${idx + 1}`, poses: {} };
        const maxHp = [2840, 2210, 3120, 2650][idx];
        const curHp = this.simProfile.isHeal ? Math.floor(maxHp * 0.48) : maxHp;
        return {
          idx,
          name: idx === 0 && job ? `${p.name}(${job.ko})` : p.name,
          shortName: p.name,
          x: pos.x,
          y: pos.y,
          baseX: pos.x,
          baseY: pos.y,
          hp: curHp,
          maxHp,
          mp: [280, 360, 140, 310][idx],
          maxMp: [280, 360, 140, 310][idx],
          atb: idx === 0 && !this.simProfile.isEnemyCaster ? 0.15 : 0.45 + idx * 0.12,
          poses: idx === 0 ? casterSprites : p.poses,
          pose: "Default_00",
          hurtTimer: 0,
          buffGlow: "",
          jumpY: 0,
          visible: true,
        };
      });

      const m = this.getMonsterPreset();
      const cnt = m.count || 1;
      const enemyCoords =
        cnt === 3
          ? [
              { x: 96, y: 92 },
              { x: 150, y: 126 },
              { x: 96, y: 162 },
            ]
          : [{ x: 126, y: 128 }];

      const enemies = enemyCoords.map((pos, idx) => ({
        idx,
        name: cnt > 1 ? `${m.ko} ${String.fromCharCode(65 + idx)}` : m.ko,
        baseName: m.ko,
        x: pos.x,
        y: pos.y,
        baseX: pos.x,
        baseY: pos.y,
        hp: m.hp,
        maxHp: m.hp,
        lv: m.lv,
        defense: m.defense,
        mdef: m.mdef,
        isBoss: m.is_boss,
        src: m.src,
        scale: cnt === 1 && m.is_boss ? 1.0 : 1.75,
        hurtTimer: 0,
        castFlash: 0,
        buffGlow: "",
        atb: idx === 0 && this.simProfile.isEnemyCaster ? 0.18 : 0.35,
      }));

      // Preload sprites
      party.forEach((u) => Object.values(u.poses || {}).forEach((s) => this.loadImg(s)));
      enemies.forEach((u) => this.loadImg(u.src));
      this.loadImg(this.getBgPreset()?.src);
      this.loadImg(this.simData.sword_sprite);

      this.units = { party, enemies };
    }

    startSimulation() {
      if (!this.skill) return;
      this.simProfile = this.classifySkillProfile(this.skill);
      this.buildUnits();
      this.phase = "atb";
      this.t = 0;
      this.particles = [];
      this.popups = [];
      this.shakeTime = 0;
      this.flashAlpha = 0;
      this.dimAlpha = 0;
      this.impactTriggered = false;
      this.hitCountDone = 0;
      this.logs = [];
      this.reflected = false;
      this.pushLog(`[ATB] ${this.simProfile.isEnemyCaster ? this.units.enemies[0].name : this.units.party[0].name} 게이지 충전 중... (실측 ATB 공식: (AGI-WT)/C + 1)`);
    }

    pushLog(msg) {
      this.logs.push(msg);
      if (this.logs.length > 6) this.logs.shift();
      this.logEl.innerHTML = this.logs.map((l) => `<div>${l}</div>`).join("");
    }

    getCaster() {
      return this.simProfile.isEnemyCaster ? this.units.enemies[0] : this.units.party[0];
    }

    getTargets() {
      const p = this.simProfile;
      if (this.reflected) {
        return p.isEnemyCaster ? [this.units.enemies[0]] : [this.units.party[0]];
      }
      const list = p.targetSide === "party" ? this.units.party : this.units.enemies;
      if (p.isAll) return list;
      return [list[0]];
    }

    computeOutcome(target) {
      const e = this.skill;
      const p = this.simProfile;
      const casterMag = 48;
      const casterStr = 45;
      const lv = 42;
      const basePow = e.power > 0 ? e.power : p.isHeal ? 55 : p.isPhysical ? 75 : p.isBuff ? 0 : 40;

      // Boss immunity check (instant death / gravity / status spells with invalid_boss=1)
      if (!p.isHeal && !p.isBuff && target.isBoss && e.boss_immune) {
        return { kind: "immune", value: 0, label: "IMMUNE", note: "보스 내성 (invalid_boss=1)" };
      }

      if (p.isHeal) {
        const M = Math.floor((lv * casterMag) / 256) + 4;
        const val = Math.min(9999, Math.max(120, Math.round(basePow * M * (p.isAll ? 0.65 : 1.0) * (0.94 + Math.random() * 0.12))));
        return { kind: "heal", value: val, label: `+${val}`, note: `회복: pow(${basePow}) × M(${M})` };
      }

      if (p.isBuff) {
        const cond = e.conditions && e.conditions[0] ? e.conditions[0].ko : e.ko;
        return { kind: "buff", value: 0, label: cond, note: `버프/패시브 발동: ${cond}` };
      }

      // Offense formula modeled on ClacExecuteFF5: (Attack - Defense) * M * elementMult
      const def = p.isPhysical ? (target.defense || 12) : (target.mdef || 10);
      let atk = p.isPhysical ? casterStr * 2 + basePow : basePow + Math.floor(basePow * 0.125 * Math.random());
      if (p.isRapid) atk = Math.round(atk * 1.15); // Rapid Fire ignores defense, 0.5x per hit × 4
      const effDef = p.isRapid || p.isCoin || /플레어|홀리|메테오|바하무트/.test(e.ko) ? 0 : Math.floor(def * 0.5);
      const M = p.isPhysical ? Math.floor((lv * casterStr) / 128) + 2 : Math.floor((lv * casterMag) / 256) + 4;

      let mult = 1.0;
      let multNote = "보통 1x";
      if (this.elemMode === "weak") { mult = 2.0; multNote = "약점 2x"; }
      else if (this.elemMode === "resist") { mult = 0.5; multNote = "반감 0.5x"; }
      else if (this.elemMode === "immune") {
        return { kind: "immune", value: 0, label: "MISS / 무효", note: "속성 무효" };
      } else if (this.elemMode === "absorb") {
        const healVal = Math.min(9999, Math.max(80, Math.round(Math.max(10, atk - effDef) * M)));
        return { kind: "absorb", value: healVal, label: `+${healVal} 흡수`, note: "속성 흡수" };
      }

      if (p.isAll && !p.isSummon && !/메테오|아쿠아/.test(e.ko)) mult *= 0.65;
      if (p.isRapid) mult *= 0.5;
      if (p.isJump) mult *= 2.0;
      if (/검무/.test(e.ko)) mult *= 4.0;

      const dmg = Math.min(9999, Math.max(25, Math.round(Math.max(12, atk - effDef) * M * mult * (0.93 + Math.random() * 0.14))));
      const condNote = e.conditions && e.conditions[0] ? ` + ${e.conditions[0].ko}` : "";
      return {
        kind: this.elemMode === "weak" || p.isJump || /검무/.test(e.ko) ? "crit" : "dmg",
        value: dmg,
        label: String(dmg),
        condLabel: e.conditions && e.conditions[0] ? e.conditions[0].ko : "",
        note: `(${atk} - ${effDef}) × M(${M}) × ${multNote}${condNote}`,
      };
    }

    spawnEffectBurst(targets, style) {
      const attrCode = this.skill.attr?.code || "none";
      const pal = ATTR_COLORS[attrCode] || ATTR_COLORS.none;

      for (const tg of targets) {
        const cx = tg.x;
        const cy = tg.y - 6;

        if (style === "fire" || style === "summon") {
          for (let i = 0; i < 34; i++) {
            const ang = (Math.PI * 2 * i) / 34 + Math.random() * 0.2;
            const spd = 35 + Math.random() * 110;
            this.particles.push({
              kind: "orb",
              x: cx + (Math.random() - 0.5) * 22,
              y: cy + 16,
              vx: Math.cos(ang) * spd * 0.55,
              vy: -60 - Math.random() * 120,
              size: 4 + Math.random() * 6,
              color: pal[i % pal.length],
              life: 0.55 + Math.random() * 0.3,
              maxLife: 0.85,
            });
          }
          this.particles.push({ kind: "ring", x: cx, y: cy, r: 8, maxR: style === "summon" ? 84 : 48, color: pal[1], life: 0.45, maxLife: 0.45 });
          this.flashColor = pal[1];
          this.flashAlpha = style === "summon" ? 0.55 : 0.28;
          this.shakeTime = style === "summon" ? 0.45 : 0.22;
        } else if (style === "ice") {
          for (let i = 0; i < 16; i++) {
            this.particles.push({
              kind: "shard",
              x: cx + (Math.random() - 0.5) * 44,
              y: cy - 75 - Math.random() * 35,
              vx: (Math.random() - 0.5) * 20,
              vy: 230 + Math.random() * 90,
              size: 5 + Math.random() * 5,
              color: pal[i % pal.length],
              life: 0.55,
              maxLife: 0.55,
            });
          }
          this.particles.push({ kind: "ring", x: cx, y: cy, r: 6, maxR: 44, color: "#aef6ff", life: 0.42, maxLife: 0.42 });
          this.flashColor = "#aef6ff";
          this.flashAlpha = 0.26;
        } else if (style === "thunder") {
          for (let b = 0; b < 3; b++) {
            const pts = [];
            let px = cx + (b - 1) * 14;
            for (let y = 0; y <= cy + 20; y += 14) {
              pts.push([px + (Math.random() - 0.5) * 18, y]);
            }
            this.particles.push({ kind: "bolt", pts, color: b === 1 ? "#ffffff" : "#ffe65c", life: 0.34, maxLife: 0.34 });
          }
          for (let i = 0; i < 20; i++) {
            const a = Math.random() * Math.PI * 2;
            this.particles.push({ kind: "orb", x: cx, y: cy, vx: Math.cos(a) * 120, vy: Math.sin(a) * 120, size: 3, color: "#fff78f", life: 0.38, maxLife: 0.38 });
          }
          this.flashColor = "#fff8b8";
          this.flashAlpha = 0.42;
          this.shakeTime = 0.2;
        } else if (style === "holy") {
          this.particles.push({ kind: "pillar", x: cx, y: cy + 24, w: 32, color: "#fff9d4", life: 0.55, maxLife: 0.55 });
          this.particles.push({ kind: "ring", x: cx, y: cy, r: 4, maxR: 62, color: "#ffe375", life: 0.5, maxLife: 0.5 });
          this.flashColor = "#fffce0";
          this.flashAlpha = 0.45;
        } else if (style === "water") {
          for (let i = 0; i < 28; i++) {
            this.particles.push({
              kind: "orb",
              x: cx - 50 + Math.random() * 100,
              y: cy + 24 - Math.random() * 20,
              vx: (Math.random() - 0.5) * 80,
              vy: -50 - Math.random() * 90,
              size: 4 + Math.random() * 5,
              color: ATTR_COLORS.water[i % 3],
              life: 0.62,
              maxLife: 0.62,
            });
          }
          this.particles.push({ kind: "ring", x: cx, y: cy, r: 10, maxR: 54, color: "#6be4ff", life: 0.48, maxLife: 0.48 });
        } else if (style === "earth") {
          this.shakeTime = 0.45;
          for (let i = 0; i < 22; i++) {
            this.particles.push({
              kind: "shard",
              x: cx + (Math.random() - 0.5) * 42,
              y: cy + 22,
              vx: (Math.random() - 0.5) * 90,
              vy: -130 - Math.random() * 80,
              size: 5 + Math.random() * 5,
              color: ATTR_COLORS.earth[i % 3],
              life: 0.58,
              maxLife: 0.58,
              gravity: 340,
            });
          }
        } else if (style === "poison" || style === "dark") {
          const dp = style === "poison" ? ATTR_COLORS.poison : ["#7c3eff", "#c78cff", "#321459"];
          for (let i = 0; i < 24; i++) {
            this.particles.push({
              kind: "orb",
              x: cx + (Math.random() - 0.5) * 34,
              y: cy + 16,
              vx: (Math.random() - 0.5) * 45,
              vy: -40 - Math.random() * 65,
              size: 5 + Math.random() * 6,
              color: dp[i % 3],
              life: 0.68,
              maxLife: 0.68,
            });
          }
          this.particles.push({ kind: "ring", x: cx, y: cy, r: 42, maxR: 4, color: dp[0], life: 0.45, maxLife: 0.45 });
        } else if (style === "heal" || style === "buff") {
          const col = style === "heal" ? "#68ffab" : "#7ad8ff";
          this.particles.push({ kind: "ring", x: cx, y: cy, r: 8, maxR: 36, color: col, life: 0.5, maxLife: 0.5 });
          for (let i = 0; i < 18; i++) {
            this.particles.push({
              kind: "orb",
              x: cx + (Math.random() - 0.5) * 28,
              y: cy + 18,
              vx: (Math.random() - 0.5) * 22,
              vy: -55 - Math.random() * 65,
              size: 3 + Math.random() * 3,
              color: i % 2 ? "#ffffff" : col,
              life: 0.65,
              maxLife: 0.65,
            });
          }
          tg.buffGlow = col;
        } else if (style === "coin") {
          for (let i = 0; i < 24; i++) {
            this.particles.push({
              kind: "orb",
              x: cx + (Math.random() - 0.5) * 48,
              y: cy - 70 - Math.random() * 40,
              vx: (Math.random() - 0.5) * 40,
              vy: 200 + Math.random() * 80,
              size: 4,
              color: i % 2 ? "#ffd84d" : "#fff4a8",
              life: 0.55,
              maxLife: 0.55,
            });
          }
          this.shakeTime = 0.2;
        } else if (style === "song" || style === "dance") {
          const glyphs = style === "song" ? ["♪", "♫"] : ["★", "♥", "✦"];
          for (let i = 0; i < 12; i++) {
            this.particles.push({
              kind: "glyph",
              glyph: glyphs[i % glyphs.length],
              x: cx + (Math.random() - 0.5) * 36,
              y: cy + 10,
              vx: (Math.random() - 0.5) * 50,
              vy: -55 - Math.random() * 55,
              color: ["#ff9be6", "#ffe46b", "#7be8ff"][i % 3],
              life: 0.78,
              maxLife: 0.78,
            });
          }
        } else {
          // Slash / Spellblade / Rapid / Jump / Wind / Neutral Magic
          this.particles.push({ kind: "slash", x: cx, y: cy, color: pal[1], life: 0.3, maxLife: 0.3 });
          this.particles.push({ kind: "ring", x: cx, y: cy, r: 6, maxR: 38, color: pal[0], life: 0.32, maxLife: 0.32 });
          for (let i = 0; i < 16; i++) {
            const a = Math.random() * Math.PI * 2;
            this.particles.push({ kind: "orb", x: cx, y: cy, vx: Math.cos(a) * 95, vy: Math.sin(a) * 95, size: 3.5, color: pal[i % 3], life: 0.38, maxLife: 0.38 });
          }
          this.shakeTime = 0.16;
        }
      }
    }

    applyImpactToTargets(targets, hitIndex = 0) {
      const p = this.simProfile;
      this.sfx.playImpact(p.fxStyle, p.isHeal || p.isBuff);
      this.spawnEffectBurst(targets, p.fxStyle);

      for (const tg of targets) {
        const res = this.computeOutcome(tg);
        if (res.kind === "heal" || res.kind === "absorb") {
          tg.hp = Math.min(tg.maxHp, tg.hp + res.value);
        } else if (res.kind === "dmg" || res.kind === "crit") {
          tg.hp = Math.max(0, tg.hp - res.value);
          tg.hurtTimer = 0.42;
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
          this.pushLog(
            `[결과] ${tg.name} → ${res.label} (${res.note})${this.reflected ? " [리플렉 반사!]" : ""}`
          );
        }
      }
    }

    update(dt) {
      this.t += dt;
      if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.9);

      // Update units hurt timers
      [...this.units.party, ...this.units.enemies].forEach((u) => {
        if (u.hurtTimer > 0) u.hurtTimer = Math.max(0, u.hurtTimer - dt);
        if (u.castFlash > 0) u.castFlash = Math.max(0, u.castFlash - dt);
      });

      // Update particles & popups
      this.particles = this.particles.filter((pt) => {
        pt.life -= dt;
        if (pt.life <= 0) return false;
        if (pt.vx !== undefined) pt.x += pt.vx * dt;
        if (pt.vy !== undefined) pt.y += pt.vy * dt;
        if (pt.gravity) pt.vy += pt.gravity * dt;
        return true;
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

      const caster = this.getCaster();
      const p = this.simProfile;
      if (!caster || !p) return;

      // State machine
      if (this.phase === "atb") {
        caster.atb = Math.min(1, caster.atb + dt * 1.45);
        this.units.party.forEach((u, i) => {
          if (u !== caster) u.atb = Math.min(0.95, u.atb + dt * (0.22 + i * 0.04));
        });
        if (caster.atb >= 1) {
          this.sfx.playAtbReady();
          this.phase = "step";
          this.t = 0;
          if (!p.isEnemyCaster) caster.pose = "Ready_00";
          this.pushLog(`[시전] ${caster.name} → 『${this.skill.ko}』 발동! (MP -${this.skill.mp})`);
          if (!p.isEnemyCaster) caster.mp = Math.max(0, caster.mp - this.skill.mp);
        }
      } else if (this.phase === "step") {
        const prog = Math.min(1, this.t / 0.28);
        if (!p.isEnemyCaster) {
          caster.x = caster.baseX - prog * 34;
        } else {
          caster.castFlash = 0.25;
        }
        if (prog >= 1) {
          this.phase = "cast";
          this.t = 0;
          this.sfx.playCast(p.isSummon ? "summon" : p.isHeal ? "heal" : p.isBuff ? "buff" : "magic");
        }
      } else if (this.phase === "cast") {
        const castDur = p.isSummon ? 0.85 : p.isJump ? 0.65 : 0.55;
        if (!p.isEnemyCaster) {
          if (p.isJump) {
            caster.pose = "LeftAttack_00";
            caster.jumpY = -Math.min(1, this.t / 0.25) * 240;
          } else if (p.isPhysical && !p.isSpellblade) {
            caster.pose = Math.floor(this.t * 10) % 2 ? "LeftAttack_00" : "LeftAttack_01";
          } else {
            caster.pose = Math.floor(this.t * 9) % 2 ? "SkillReady_00" : "SkillReady_01";
          }
        }
        if (p.isSummon) this.dimAlpha = Math.min(0.65, this.t * 1.1);
        if (this.t >= castDur) {
          // Check Reflect bounce if ON and magic is reflectable targeting enemy
          if (this.reflectOn && p.canReflect && p.targetSide === "enemies" && !p.isEnemyCaster) {
            if (!this.skill.pierce_reflect) {
              this.phase = "reflect";
              this.t = 0;
              this.sfx.playReflect();
              const tg0 = this.units.enemies[0];
              this.particles.push({ kind: "ring", x: tg0.x, y: tg0.y - 6, r: 34, maxR: 40, color: "#68d8ff", life: 0.45, maxLife: 0.45 });
              this.popups.push({ text: "REFLECT!", sub: "마법 반사", x: tg0.x, y: tg0.y - 34, vy: -30, color: "#6be4ff", life: 0.9, maxLife: 0.9 });
              this.pushLog(`[리플렉] ${tg0.name}의 리플렉 배리어가 『${this.skill.ko}』를 반사!`);
              return;
            } else {
              const tg0 = this.units.enemies[0];
              this.popups.push({ text: "PIERCE!", sub: "리플렉 관통", x: tg0.x, y: tg0.y - 44, vy: -24, color: "#6bff9e", life: 0.9, maxLife: 0.9 });
              this.pushLog(`[관통] 『${this.skill.ko}』는 리플렉 관통(invalid_reflection=1) 적용!`);
            }
          }
          this.phase = "impact";
          this.t = 0;
          this.hitCountDone = 0;
        }
      } else if (this.phase === "reflect") {
        if (this.t >= 0.42) {
          this.reflected = true;
          this.phase = "impact";
          this.t = 0;
          this.hitCountDone = 0;
        }
      } else if (this.phase === "impact") {
        const hitInterval = p.isRapid ? 0.2 : 0.22;
        if (!p.isEnemyCaster) {
          if (p.isJump) {
            const dropP = Math.min(1, this.t / 0.14);
            caster.x = this.units.enemies[0].x + 28;
            caster.jumpY = -(1 - dropP) * 220;
            caster.pose = "LeftAttack_01";
          } else if (p.isPhysical) {
            const tg = this.getTargets()[0];
            caster.x = tg ? tg.x + 36 : caster.baseX - 60;
            caster.pose = Math.floor(this.t * 14) % 2 ? "LeftAttack_00" : "LeftAttack_01";
          }
        }
        const expectedHits = Math.min(p.multiHits, Math.floor(this.t / hitInterval) + 1);
        while (this.hitCountDone < expectedHits) {
          const allTgs = this.getTargets();
          const hitTgs = p.isRapid ? [this.units.enemies[this.hitCountDone % this.units.enemies.length]] : allTgs;
          this.applyImpactToTargets(hitTgs, this.hitCountDone);
          this.hitCountDone++;
        }
        if (this.t >= p.multiHits * hitInterval + 0.55) {
          this.phase = "settle";
          this.t = 0;
        }
      } else if (this.phase === "settle") {
        this.dimAlpha = Math.max(0, this.dimAlpha - dt * 1.8);
        if (!p.isEnemyCaster) {
          const prog = Math.min(1, this.t / 0.3);
          caster.x = caster.x + (caster.baseX - caster.x) * prog;
          caster.jumpY = 0;
          caster.pose = prog >= 1 ? "Win_00" : "Default_00";
        }
        if (this.t >= 0.85) {
          if (!p.isEnemyCaster) caster.pose = "Default_00";
          caster.atb = 0;
          this.phase = "done";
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

      // Screen shake
      if (this.shakeTime > 0) {
        ctx.translate((Math.random() - 0.5) * 7, (Math.random() - 0.5) * 6);
      }

      // 1. Battle Background (real FF5 512x256 PNG)
      ctx.fillStyle = "#080d1c";
      ctx.fillRect(0, 0, W, H);
      const bgImg = this.loadImg(this.getBgPreset()?.src);
      if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
        ctx.drawImage(bgImg, 0, 0, bgImg.naturalWidth, bgImg.naturalHeight, 0, 0, W, STAGE_H);
      }

      // Dim overlay during Summon
      if (this.dimAlpha > 0) {
        ctx.fillStyle = `rgba(4, 6, 18, ${this.dimAlpha.toFixed(2)})`;
        ctx.fillRect(0, 0, W, STAGE_H);
        if (this.phase === "cast" && this.simProfile?.isSummon) {
          ctx.save();
          ctx.translate(W * 0.45, STAGE_H * 0.52);
          ctx.rotate(this.t * 2.2);
          ctx.strokeStyle = "rgba(255, 224, 110, 0.78)";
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

      // 2. Enemies (Left side)
      for (const en of this.units.enemies) {
        const img = this.loadImg(en.src);
        const blink = en.hurtTimer > 0 && Math.floor(en.hurtTimer * 24) % 2 === 0;
        const knock = en.hurtTimer > 0 ? -Math.sin(en.hurtTimer * 25) * 6 : 0;
        if (!blink) {
          // Ground shadow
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
        // Reflect Barrier preview dome on enemy
        if (this.reflectOn && !this.simProfile.isEnemyCaster) {
          ctx.strokeStyle = "rgba(104, 224, 255, 0.7)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(en.x + 22, en.y, 26, -Math.PI * 0.45, Math.PI * 0.45);
          ctx.stroke();
        }
      }

      // 3. Party (Right side)
      for (const pc of this.units.party) {
        const src = pc.poses?.[pc.pose] || pc.poses?.Default_00;
        const img = this.loadImg(src);
        const blink = pc.hurtTimer > 0 && Math.floor(pc.hurtTimer * 24) % 2 === 0;
        // Shadow
        ctx.fillStyle = "rgba(0,0,0,0.4)";
        ctx.beginPath();
        ctx.ellipse(pc.x, pc.y + 18, 12, 4, 0, 0, Math.PI * 2);
        ctx.fill();

        // Casting aura under caster
        if (pc === this.getCaster() && this.phase === "cast") {
          const pal = ATTR_COLORS[this.skill.attr?.code || "none"];
          ctx.strokeStyle = pal[1];
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(pc.x, pc.y + 16, 18 + Math.sin(this.t * 16) * 4, 6, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (!blink && img && img.complete && img.naturalWidth > 0) {
          const dw = 42;
          const dh = 42;
          ctx.drawImage(img, Math.round(pc.x - dw / 2), Math.round(pc.y - dh / 2 + pc.jumpY), dw, dh);

          // Draw sword swing on physical/spellblade attacks
          if (pc === this.getCaster() && this.simProfile.isPhysical && (this.phase === "impact" || (this.phase === "cast" && this.simProfile.isSpellblade))) {
            const sw = this.loadImg(this.simData.sword_sprite);
            if (sw && sw.complete && sw.naturalWidth > 0) {
              ctx.save();
              ctx.translate(pc.x - 16, pc.y - 4 + pc.jumpY);
              ctx.rotate(this.phase === "impact" ? -0.9 + Math.sin(this.t * 28) * 0.8 : -0.3);
              if (this.simProfile.isSpellblade) {
                ctx.shadowColor = (ATTR_COLORS[this.skill.attr?.code || "fire"] || ATTR_COLORS.fire)[0];
                ctx.shadowBlur = 10;
              }
              ctx.drawImage(sw, -18, -10, 26, 20);
              ctx.restore();
            }
          }
        }
        if (pc.buffGlow) {
          ctx.strokeStyle = pc.buffGlow;
          ctx.lineWidth = 1.5;
          ctx.strokeRect(pc.x - 16, pc.y - 16, 32, 32);
        }
      }

      // 4. Particles & Visual Effects
      for (const pt of this.particles) {
        const a = Math.max(0, pt.life / pt.maxLife);
        ctx.save();
        ctx.globalAlpha = a;
        if (pt.kind === "orb") {
          ctx.fillStyle = pt.color;
          ctx.fillRect(Math.round(pt.x - pt.size / 2), Math.round(pt.y - pt.size / 2), Math.round(pt.size), Math.round(pt.size));
        } else if (pt.kind === "shard") {
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y - pt.size);
          ctx.lineTo(pt.x + pt.size * 0.6, pt.y);
          ctx.lineTo(pt.x, pt.y + pt.size);
          ctx.lineTo(pt.x - pt.size * 0.6, pt.y);
          ctx.closePath();
          ctx.fill();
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
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(pt.x + 20, pt.y - 28);
          ctx.lineTo(pt.x - 28, pt.y + 20);
          ctx.stroke();
        } else if (pt.kind === "glyph") {
          ctx.fillStyle = pt.color;
          ctx.font = "bold 14px monospace";
          ctx.fillText(pt.glyph, pt.x, pt.y);
        }
        ctx.restore();
      }

      // 5. Screen Flash
      if (this.flashAlpha > 0) {
        ctx.fillStyle = this.flashColor;
        ctx.globalAlpha = this.flashAlpha;
        ctx.fillRect(0, 0, W, STAGE_H);
        ctx.globalAlpha = 1;
      }

      // 6. Top Classic FF5 Skill Name Banner
      if (this.phase !== "atb" && this.skill) {
        const bw = Math.min(340, Math.max(170, this.skill.ko.length * 16 + 70));
        const bx = Math.round((W - bw) / 2);
        this.drawFFWindow(bx, 8, bw, 24);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 12px Pretendard, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(this.skill.ko, W / 2, 24);
        ctx.textAlign = "left";
      }

      // 7. Damage / Heal Bounce Popups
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

      // 8. Bottom Classic FF5 Blue Battle HUD (Left: Enemies, Right: Party + ATB)
      this.drawFFWindow(0, STAGE_H, 174, H - STAGE_H);
      this.drawFFWindow(174, STAGE_H, W - 174, H - STAGE_H);

      ctx.font = "bold 11px Pretendard, sans-serif";
      this.units.enemies.forEach((en, i) => {
        const ry = STAGE_H + 19 + i * 22;
        ctx.fillStyle = en.hp <= 0 ? "#7a8bb0" : "#ffffff";
        ctx.fillText(en.name, 10, ry);
        // Enemy HP bar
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
        ctx.fillStyle = i === 0 && !this.simProfile.isEnemyCaster ? "#ffe270" : "#ffffff";
        ctx.font = "bold 11px Pretendard, sans-serif";
        ctx.fillText(pc.shortName, 184, ry);

        // HP & MP
        ctx.font = "10px monospace";
        ctx.fillStyle = pc.hp < pc.maxHp * 0.3 ? "#ff8282" : "#e5f0ff";
        ctx.fillText(`HP ${String(pc.hp).padStart(4, " ")}`, 240, ry);
        ctx.fillStyle = "#76e4ff";
        ctx.fillText(`MP ${String(pc.mp).padStart(3, " ")}`, 316, ry);

        // ATB Gauge bar
        ctx.fillStyle = "#080e22";
        ctx.fillRect(384, ry - 8, 114, 7);
        ctx.strokeStyle = "#6c8cd6";
        ctx.lineWidth = 1;
        ctx.strokeRect(384, ry - 8, 114, 7);
        ctx.fillStyle = pc.atb >= 1 ? "#ffe066" : "#4cc3ff";
        ctx.fillRect(385, ry - 7, Math.round(112 * pc.atb), 5);
      });

      ctx.restore();
    }
  }

  window.FF5BattleSimulator = FF5BattleSimulator;
})();
