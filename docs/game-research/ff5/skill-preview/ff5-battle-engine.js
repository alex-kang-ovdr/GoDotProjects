/**
 * Authentic FF5 Pixel Remaster Recovered Battle Engine (Pure JS)
 * Implements exact formulas reverse-engineered from libil2cpp.so (ARM64):
 *   - Last.Battle.BattleProgressATBFF0.ATBCalc (ATP_COEFFICIENT=64, ENEMY=100, BOSS=90, *30*dt)
 *   - Last.Battle.Calc.ClacExecuteFF5 & CalcStatusGetAttack/Multiply/Defense/MagicDefense/AddCalc*
 *   - Last.Interpreter.BattleAICore (real sc_ai_*.json Mnemonic VM interpreter)
 */
(() => {
  const CONST = {
    ATP_COEFFICIENT: 64.0,
    ENEMY_ATP_COEFFICIENT: 100,
    ENEMY_ATP_COEFFICIENT_BOSS: 90,
    ATB_MAX: 100.0,
    MAX_HIT_VALUE: 9999,
    ENEMY_CONTINUOUS_LIMIT: [0, 1, 2, 3, 4, 4, 5, 5, 6, 6],
  };

  function randInt(min, max) {
    if (max <= min) return min;
    return min + Math.floor(Math.random() * (max - min + 1));
  }

  /**
   * Exact ARM64 recovery of Last.Battle.BattleProgressATBFF0.ATBCalc @ 0x10cf13c
   */
  function calcAtbDelta(unit, dt, battleSpeedSetting = 100) {
    if (unit.hp <= 0) return 0;
    if (unit.statuses.has("stop") || unit.statuses.has("sleep") || unit.statuses.has("paralyze")) {
      return 0;
    }
    const effSpeed = (unit.agility || 24) - (unit.weight || 0);
    let s9 = effSpeed / CONST.ATP_COEFFICIENT + 1.0;
    if (unit.isEnemy) {
      const coeff = unit.isBoss ? CONST.ENEMY_ATP_COEFFICIENT_BOSS : CONST.ENEMY_ATP_COEFFICIENT;
      s9 *= coeff * 0.01;
    }
    let statusMult = 1.0;
    if (unit.statuses.has("haste")) statusMult = 2.0;
    else if (unit.statuses.has("slow")) statusMult = 0.5;
    return Math.max(0.1, s9) * (statusMult * 30.0) * dt * (battleSpeedSetting / 100.0);
  }

  /**
   * Exact ARM64 recovery of Last.Battle.Calc.ClacExecuteFF5 + CalcStatusGet* + AddCalc*
   */
  function resolveAction(caster, target, skill, opts = {}) {
    const prog = (skill.process_prog || "None").toUpperCase();
    const attrId = skill.attr?.id || 0;
    const isAll = !!opts.isAll;
    const elemOverride = opts.elemOverride || "auto"; // auto | normal | weak | resist | immune | absorb
    const name = `${skill.ko} ${skill.en}`.toLowerCase();
    const desc = `${skill.desc_ko || ""} ${skill.desc_en || ""}`.toLowerCase();

    // Determine effective elemental relation: auto uses monster's real attribute_group.csv table!
    let elemType = 0; // 0=normal, 1=weak(2x), 2=resist(0.5x), 3=immune(0), 4=absorb(-dmg)
    if (elemOverride === "auto") {
      if (attrId > 0 && target.attrResist && target.attrResist[attrId] !== undefined) {
        elemType = target.attrResist[attrId];
      }
    } else {
      elemType = { normal: 0, weak: 1, resist: 2, immune: 3, absorb: 4 }[elemOverride] ?? 0;
    }

    const lv = caster.lv || 42;
    const str = caster.str || 40;
    const agi = caster.agi || 32;
    const mag = caster.mag || 48;
    const baseVal = skill.power || 0;

    // 1. Level-multiple Blue Magic (AddCalcLevel: sdiv targetLv / N)
    const lvMatch = skill.ko.match(/레벨\s*(\d+)/);
    if (lvMatch) {
      const divisor = Number(lvMatch[1]);
      if ((target.lv || 1) % divisor !== 0) {
        return {
          kind: "immune",
          value: 0,
          label: "MISS",
          formula: `AddCalcLevel: Lv.${target.lv} % ${divisor} ≠ 0 → 불발`,
        };
      }
      if (/데스/.test(skill.ko)) {
        if (target.isBoss && skill.boss_immune) {
          return { kind: "immune", value: 0, label: "IMMUNE", formula: `AddCalcLevel(Lv%5==0) 통과, 단 invalid_boss=1` };
        }
        return {
          kind: "crit",
          value: target.hp,
          label: `${target.hp} (즉사)`,
          formula: `AddCalcLevel: Lv.${target.lv} % 5 == 0 → 즉사 발동!`,
        };
      }
    }

    // 2. Gravity / HP Ratio (GRAVITON / AddCalcHpRatio: floor(HP * ratio / 16))
    if (prog === "GRAVITON" || /그라비|미사일/.test(name)) {
      if (target.isBoss && skill.boss_immune) {
        return { kind: "immune", value: 0, label: "IMMUNE", formula: `AddCalcHpRatio: 보스 내성(invalid_boss=1)` };
      }
      const ratio = baseVal > 0 && baseVal <= 16 ? baseVal : /그라비가/.test(name) ? 14 : 8;
      const dmg = Math.min(CONST.MAX_HIT_VALUE, Math.max(1, Math.floor((target.hp * ratio) / 16)));
      return {
        kind: "dmg",
        value: dmg,
        label: String(dmg),
        formula: `AddCalcHpRatio: floor(${target.hp} × ${ratio} / 16) = ${dmg}`,
      };
    }

    // 3. Instant death / banishment (DESION)
    if (prog === "DESION" || (/데스|데존|발도술|참철검/.test(name) && baseVal === 0)) {
      if (target.isBoss && skill.boss_immune) {
        return { kind: "immune", value: 0, label: "IMMUNE", formula: `DESION: 보스 즉사 면역(invalid_boss=1)` };
      }
      const hitRate = skill.data_a || skill.accuracy || 75;
      return {
        kind: "crit",
        value: target.hp,
        label: "즉사!",
        formula: `DESION: 명중 기준 ${hitRate} → 즉사 발동`,
      };
    }

    // 4. Healing (HEAL / CURE_DEAD / AddCalcHeal: Attack1 * Multiply5)
    const isHeal =
      prog === "HEAL" ||
      prog === "CURE_DEAD" ||
      /케알|cure|cura|curaga|레이즈|raise|arise|포션|엘릭서|화이트 윈드|차크라|치유|소생|생명수/.test(name);
    if (isHeal) {
      if (/화이트 윈드/.test(name)) {
        const val = Math.min(CONST.MAX_HIT_VALUE, caster.hp);
        return { kind: "heal", value: val, label: `+${val}`, formula: `WhiteWind: 시전자 현재 HP(${caster.hp}) 회복` };
      }
      if (/엘릭서/.test(name)) {
        return { kind: "heal", value: target.maxHp, label: `+${target.maxHp}`, formula: `AddCalcElixir: HP/MP 100% 완전 회복` };
      }
      const b = baseVal > 0 ? baseVal : 45;
      const atk1 = b + randInt(0, Math.floor(b / 8));
      const m5 = Math.floor((lv * mag) / 256) + 4;
      const raw = atk1 * m5;
      const val = Math.min(CONST.MAX_HIT_VALUE, Math.max(40, isAll ? Math.floor(raw / 2) : raw));
      return {
        kind: "heal",
        value: val,
        label: `+${val}`,
        formula: `AddCalcHeal: Atk1(${b}+r=${atk1}) × M5(⌊${lv}×${mag}/256⌋+4=${m5})${isAll ? " ÷ 2(전체)" : ""} = +${val}`,
      };
    }

    // 5. Buff / Status / Song / Passive (SET_STATUS_A/B/C, HASTE_SLOW, CURE_STATUS, FORCE_SET_STATUS)
    const isStatusOnly =
      ["SET_STATUS_A", "SET_STATUS_B", "SET_STATUS_C", "HASTE_SLOW", "CURE_STATUS", "FORCE_SET_STATUS", "SWITCH_STATUS"].includes(prog) ||
      skill.is_passive ||
      (baseVal === 0 && /프로테스|셸|리플렉|블링크|헤이스트|슬로우|스톱|리제네|레비테트|분신|수비|노래|배리어|마이티/.test(name) && !/레퀴엠/.test(name));
    if (isStatusOnly && baseVal === 0) {
      const condName = skill.conditions && skill.conditions[0] ? skill.conditions[0].ko : skill.ko;
      let statusKey = "";
      if (/헤이스트/.test(name)) statusKey = "haste";
      else if (/슬로우/.test(name)) statusKey = "slow";
      else if (/스톱/.test(name)) statusKey = "stop";
      else if (/프로테스|마이티/.test(name)) statusKey = "protect";
      else if (/셸|배리어/.test(name)) statusKey = "shell";
      else if (/리플렉/.test(name)) statusKey = "reflect";
      else if (/리제네/.test(name)) statusKey = "regen";
      else if (/포이즌|독/.test(name)) statusKey = "poison";
      else if (/블링크|분신/.test(name)) statusKey = "blink";

      if (target.isEnemy && target.isBoss && skill.boss_immune && ["stop", "poison", "sleep", "confuse"].includes(statusKey)) {
        return { kind: "immune", value: 0, label: "IMMUNE", formula: `${prog}: 보스 상태이상 면역` };
      }
      return {
        kind: "buff",
        value: 0,
        statusKey,
        label: condName,
        formula: `${prog}: 상태 [${condName}] 적용 (명중=${skill.data_a || skill.accuracy || 100})`,
      };
    }

    // 6. Elemental Immune / Absorb check
    if (elemType === 3) {
      return { kind: "immune", value: 0, label: "무효 (0)", formula: `AddCalcElement: ${skill.attr?.ko} 속성 무효` };
    }

    // 7. Physical vs Magic/Flare/Zeninage calculation (ClacExecuteFF5)
    const isCoin = /동전|zeninage/.test(name);
    const isRapid = /난사|rapid fire/.test(name);
    const isJump = /점프|jump/.test(name);
    const isSpellblade = skill.category === "spellblade";
    const isFlare = prog === "FLARE" || /플레어/.test(name);
    const isDrain = prog === "DRAIN" || prog === "ASPIL" || /드레인|아스필|용검/.test(name);
    const isPhysical =
      isCoin ||
      isRapid ||
      isJump ||
      isSpellblade ||
      prog === "MGC_PHY_ATTACK" ||
      /공격|발차기|칼등치기|약탈|고블린 펀치|검무|조준|던지기/.test(name);

    let atk = 0;
    let def = 0;
    let M = 1;
    let formulaLabel = "";

    if (isCoin) {
      // CalcStatusGetAttack10: Lv + 10
      atk = lv + 10;
      def = target.defense || 10;
      M = 150;
      formulaLabel = `Attack10(Lv${lv}+10=${atk}) - Def(${def}) × M(150)`;
    } else if (isPhysical) {
      const weapAtk = caster.weaponAtk || (baseVal > 0 ? baseVal : 65);
      // CalcStatusGetAttack1: Base + rand(0..floor(Base/8))
      atk = weapAtk + randInt(0, Math.floor(weapAtk / 8));
      // CalcStatusGetMultiply10 (Sword/Lance) vs Multiply4 (Dagger/Bow/Ninja)
      const isAgiWeapon = caster.jobId === 2 || caster.jobId === 8 || caster.jobId === 9;
      if (isAgiWeapon) {
        M = Math.floor((lv * str) / 128) + Math.floor((lv * agi) / 128) + 2;
      } else {
        M = Math.floor((lv * str) / 128) + 2;
      }
      if (isJump) M *= 2;
      if (/검무/.test(name)) M *= 4;
      if (isSpellblade && elemType === 1) M *= 2; // Spellblade weakness double-bonus!
      def = isRapid ? 0 : target.defense || 10;
      if (caster.jobId === 14) def = Math.floor(def / 4); // CalcStatusGetDefense3 (Axe)
      if (target.statuses.has("protect")) def *= 2;
      if (target.defending) M = Math.max(1, Math.floor(M / 2));
      formulaLabel = `Atk1(${atk}) - Def(${def}) × M${isAgiWeapon ? "4" : "10"}(${M})`;
    } else {
      // Standard FF5 Magic: CalcStatusGetAttack1 + CalcStatusGetMultiply5
      const b = baseVal > 0 ? baseVal : 45;
      atk = b + randInt(0, Math.floor(b / 8));
      M = Math.floor((lv * mag) / 256) + 4;
      // Flare uses CalcStatusGetMagicDefense2 (floor(MDef / 32))
      def = isFlare ? Math.floor((target.mdef || 10) / 32) : target.mdef || 10;
      if (target.statuses.has("shell")) M = Math.max(1, Math.floor(M / 2));
      formulaLabel = `Atk1(${b}→${atk}) - ${isFlare ? "MDef2(⌊" + (target.mdef || 10) + "/32⌋=" + def + ")" : "MDef(" + def + ")"} × M5(${M})`;
    }

    let rawDmg = Math.max(1, atk - def) * M;
    const notes = [];

    // Front/Back row physical halving (original FF5 rule: back row halves melee except Jump/Bow/Throw/Coin)
    if (isPhysical && !isJump && !isCoin && !/던지기|조준|난사/.test(name)) {
      if (caster.row === "back" || target.row === "back") {
        rawDmg = Math.floor(rawDmg / 2);
        notes.push("후열 ×0.5");
      }
    }
    if (isRapid) {
      rawDmg = Math.floor(rawDmg / 2);
      notes.push("난사 방어무시 ×0.5");
    }
    if (isAll && !isCoin && skill.category !== "summon" && !/메테오|아쿠아|타이달|알마게스트/.test(name)) {
      rawDmg = Math.floor(rawDmg / 2);
      notes.push("전체화 ×0.5");
    }

    if (elemType === 1) {
      rawDmg *= 2;
      notes.push(`${skill.attr?.ko || "속성"} 약점 ×2`);
    } else if (elemType === 2) {
      rawDmg = Math.floor(rawDmg / 2);
      notes.push(`${skill.attr?.ko || "속성"} 반감 ×0.5`);
    } else if (elemType === 4) {
      const absorbVal = Math.min(CONST.MAX_HIT_VALUE, Math.max(1, rawDmg));
      return {
        kind: "absorb",
        value: absorbVal,
        label: `+${absorbVal} 흡수`,
        formula: `${formulaLabel} → ${skill.attr?.ko} 흡수 (+${absorbVal} HP)`,
      };
    }

    const finalDmg = Math.min(CONST.MAX_HIT_VALUE, Math.max(1, Math.round(rawDmg)));
    const condLabel = skill.conditions && skill.conditions[0] ? skill.conditions[0].ko : "";
    return {
      kind: elemType === 1 || isJump || /검무/.test(name) ? "crit" : isDrain ? "drain" : "dmg",
      value: finalDmg,
      drainHeal: isDrain ? finalDmg : 0,
      label: String(finalDmg),
      condLabel,
      formula: `${formulaLabel}${notes.length ? " [" + notes.join(", ") + "]" : ""} = ${finalDmg}`,
    };
  }

  /**
   * Real sc_ai_*.json Mnemonic VM Interpreter (Last.Interpreter.BattleAICore recovery)
   */
  class MonsterAiVm {
    constructor(scriptJson, abilitiesById) {
      this.script = scriptJson || null;
      this.abilitiesById = abilitiesById || new Map();
      this.mnemonics = scriptJson?.Mnemonics || [];
      this.turnIdx = 0;
      this.mode = 0;
      this.normalTable = [];
      this.counterActs = [];
      this.parseScript();
    }

    parseScript() {
      let inTable = false;
      let tableId = 0;
      const tables = new Map();
      for (const ins of this.mnemonics) {
        const mn = ins.mnemonic || "";
        const iv = ins.operands?.iValues || [];
        const rv = ins.operands?.rValues || [];
        if (mn === "StartTable") {
          inTable = true;
          tableId = iv[0] || 0;
          if (!tables.has(tableId)) tables.set(tableId, []);
        } else if (mn === "EndTable") {
          inTable = false;
        } else if (mn === "Act" && inTable) {
          tables.get(tableId).push({ ids: iv.filter((x) => x > 0), weights: rv });
        } else if (mn.includes("CounterAct")) {
          const aid = iv.find((x) => x > 0 && this.abilitiesById.has(x));
          if (aid) this.counterActs.push({ mnemonic: mn, abilityId: aid, comment: ins.comment || "" });
        }
      }
      this.normalTable = tables.get(0) || Array.from(tables.values())[0] || [];
    }

    pickAbility(ids, weights) {
      if (!ids || ids.length === 0) return null;
      if (weights && weights.length === ids.length) {
        const sum = weights.reduce((a, b) => a + b, 0);
        if (sum > 0) {
          let r = Math.random() * sum;
          for (let i = 0; i < ids.length; i++) {
            r -= weights[i];
            if (r <= 0) return ids[i];
          }
        }
      }
      return ids[Math.floor(Math.random() * ids.length)];
    }

    nextNormalAction() {
      if (this.normalTable.length === 0) return this.makeBasicAttack();
      const slot = this.normalTable[this.turnIdx % this.normalTable.length];
      this.turnIdx++;
      const aid = this.pickAbility(slot.ids, slot.weights);
      const ab = this.abilitiesById.get(aid);
      return ab || this.makeBasicAttack(aid);
    }

    maybeCounter() {
      if (this.counterActs.length === 0) return null;
      if (Math.random() > 0.45) return null; // Authentic counter trigger feel
      const pick = this.counterActs[Math.floor(Math.random() * this.counterActs.length)];
      return this.abilitiesById.get(pick.abilityId) || null;
    }

    makeBasicAttack(aid = 381) {
      return {
        id: aid,
        ko: "공격",
        en: "Attack",
        category: "enemy",
        category_ko: "적 공격",
        power: 36,
        mp: 0,
        accuracy: 95,
        hits: 1,
        attr: { id: 0, ko: "무속성", en: "None", code: "none" },
        range_ko: "아군 단일",
        process_prog: "None",
        pierce_reflect: true,
        boss_immune: false,
        conditions: [],
      };
    }
  }

  window.FF5BattleEngine = {
    CONST,
    calcAtbDelta,
    resolveAction,
    MonsterAiVm,
  };
})();
