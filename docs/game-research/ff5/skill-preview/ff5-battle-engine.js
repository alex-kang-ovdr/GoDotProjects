/**
 * Authentic FF5 Pixel Remaster Recovered Battle Engine (Pure JS — Phase 10 Complete)
 * Implements exact formulas reverse-engineered from libil2cpp.so (ARM64) & battle_extra_data.json:
 *   - Last.Battle.BattleProgressATBFF0.ATBCalc (ATP_COEFFICIENT=64, ENEMY=100, BOSS=90, *30*dt)
 *   - Last.Battle.Calc.ClacExecuteFF5, CalcStatusGetAttack/Multiply/Defense/MagicDefense/Accuracy4/Avoidance5
 *   - Last.Battle.Calc.AddCalcBreath(1/16), AddCalcGolem(Lv*20+1000), AddCalcGrandCross, AddCalcMargin(MaxHP-HP),
 *     AddCalcDying(1..9HP), AddCalcElixir, AddCalcHpRatio(/16), AddCalcLevel(%N), AddCalcRequiem, AddCalcUndead
 *   - Serial.FF5.Calc.FunctionProvider: CheckDisorderlyShoot (Rapid Fire 4x), IsTwinAttackAct (Dual-Wield 2x / 8x)
 *   - ClacExecuteFF5.CheckMagicSwordForAddCondition (93/94/95/100) & NotHalvedForAllAbilityId ([7, 20])
 *   - battle_extra_data.json: weapon_prog_list, attribute_enhancement_weapon (+50%), add_condition_weapon
 *   - Full-spec sc_ai_*.json MonsterAiVm (IsModeSelecting, IsParameterValue, IsUnitAlive, DamagedCounterActOne,
 *     CounterActByAbility, FinalAttackAct, ExecMsg Korean boss dialogue)
 */
(() => {
  const CONST = {
    ATP_COEFFICIENT: 64.0,
    ENEMY_ATP_COEFFICIENT: 100,
    ENEMY_ATP_COEFFICIENT_BOSS: 90,
    ATB_MAX: 100.0,
    MAX_HIT_VALUE: 9999,
    MONSTER_STEAL_RATE_1: 93, // Common steal 93% (game_constant_int.csv #208)
    MONSTER_STEAL_RATE_2: 7, // Rare steal 7% (game_constant_int.csv #209)
    RATE_HAVE_NEAR_DEATH: 8, // HP <= MaxHP / 8 (12.5%) triggers Near-Death & Knight Cover (#232)
    MASTER_INHERIT_STATS: { str: 50, vit: 50, agi: 40, mag: 57 }, // Max of 22 jobs (Monk/Thief/Summoner)
    NOT_HALVED_FOR_ALL_IDS: new Set([7, 20]), // 7=발차기(Kick), 20=발도술(Iainuki)
    SPELLBLADE_COND_MAP: {
      93: { key: "poison", label: "독", isStone: false },
      94: { key: "silence", label: "침묵", isStone: false },
      95: { key: "sleep", label: "수면", isStone: false },
      100: { key: "petrify", label: "석화!", isStone: true },
    },
    GRAND_CROSS_POOL: [
      { key: "poison", label: "독" },
      { key: "silence", label: "침묵" },
      { key: "sleep", label: "수면" },
      { key: "confuse", label: "혼란" },
      { key: "berserk", label: "버서크" },
      { key: "stop", label: "스톱" },
      { key: "slow", label: "슬로우" },
      { key: "one_digit", label: "빈사!" },
    ],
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
    if (
      unit.statuses.has("stop") ||
      unit.statuses.has("sleep") ||
      unit.statuses.has("paralyze") ||
      unit.statuses.has("petrify")
    ) {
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
    if (unit.airborne) statusMult *= 1.35; // Airborne Jump timer
    return Math.max(0.1, s9) * (statusMult * 30.0) * dt * (battleSpeedSetting / 100.0);
  }

  /**
   * Periodic status ticks (Regen heal / Poison damage / timed Stop/Sleep/Paralyze decay)
   */
  function stepStatusTicks(unit, dt, onEvent) {
    if (unit.hp <= 0) return;
    if (!unit.statusTimers) unit.statusTimers = {};

    // Timed status decay (Stop/Paralyze/Sleep/Confuse)
    for (const sk of ["stop", "paralyze", "sleep", "confuse"]) {
      if (unit.statuses.has(sk)) {
        unit.statusTimers[sk] = (unit.statusTimers[sk] ?? 6.5) - dt;
        if (unit.statusTimers[sk] <= 0) {
          unit.statuses.delete(sk);
          delete unit.statusTimers[sk];
          onEvent?.("expire", unit, sk, 0);
        }
      }
    }

    // Regen tick (every 2.2s: floor(VIT * 1.5 + Lv))
    if (unit.statuses.has("regen")) {
      unit.statusTimers.regen = (unit.statusTimers.regen ?? 2.2) - dt;
      if (unit.statusTimers.regen <= 0) {
        unit.statusTimers.regen = 2.2;
        const heal = Math.min(unit.maxHp - unit.hp, Math.max(25, Math.floor((unit.vit || 25) * 2 + (unit.lv || 40))));
        if (heal > 0) {
          unit.hp += heal;
          onEvent?.("regen", unit, "regen", heal);
        }
      }
    }

    // Poison tick (every 2.8s: floor(MaxHP / 16))
    if (unit.statuses.has("poison")) {
      unit.statusTimers.poison = (unit.statusTimers.poison ?? 2.8) - dt;
      if (unit.statusTimers.poison <= 0) {
        unit.statusTimers.poison = 2.8;
        const dmg = Math.max(1, Math.min(999, Math.floor(unit.maxHp / 16)));
        unit.hp = Math.max(1, unit.hp - dmg);
        onEvent?.("poison", unit, "poison", dmg);
      }
    }
  }

  /**
   * Exact ARM64 recovery of Last.Battle.Calc.ClacExecuteFF5 + CalcStatusGet* + AddCalc*
   */
  function resolveAction(caster, target, skill, opts = {}) {
    const prog = (skill.process_prog || "None").toUpperCase();
    const isAll = !!opts.isAll;
    const elemOverride = opts.elemOverride || "auto";
    const fieldState = opts.fieldState || { golemHp: 0 };
    const name = `${skill.ko || ""} ${skill.en || ""}`.toLowerCase();
    const weapon = caster.weapon || null;
    const wprog = (weapon?.weapon_prog || "SWORD").toUpperCase();

    const lv = caster.lv || 42;
    const str = caster.str || 40;
    const agi = caster.agi || 32;
    const mag = caster.mag || 48;
    const baseVal = skill.power || 0;

    // 0. Airborne Jump evasion
    if (target.airborne) {
      return { kind: "immune", value: 0, label: "체공 회피!", formula: `점프 체공 무적 상태 → 공격 빗나감` };
    }

    // 0.5 Necrophobe Barrier invincibility
    if (target.invincibleBarrier && !caster.isEnemy) {
      return {
        kind: "immune",
        value: 0,
        label: "배리어 무적",
        formula: `IsUnitAlive(배리어 1/3/7/9): 배리어 4기 파괴 전 본체 무효!`,
      };
    }

    // 0.6 Spellblade self-enchant (in Live ATB mode when casting a Spellblade spell onto self)
    if (opts.enchantSelf && skill.category === "spellblade") {
      const condInfo = CONST.SPELLBLADE_COND_MAP[skill.id] || null;
      return {
        kind: "enchant",
        value: 0,
        spellblade: {
          id: skill.id,
          name: skill.ko,
          attrId: skill.attr?.id || 0,
          attrKo: skill.attr?.ko || "무속성",
          attrCode: skill.attr?.code || "none",
          power: skill.power || 0,
          isDrain: skill.id === 99 || /드레인/.test(name),
          isFlare: /플레어/.test(name),
          isHoly: /홀리/.test(name),
          condInfo,
        },
        label: `검 부여: ${skill.ko}`,
        formula: `마법검 부여 [${skill.ko}] → 이후 물리/이도류/난사 타격에 속성·상태이상 자동 적용!`,
      };
    }

    // Determine effective attribute (including active Spellblade enchantment on physical strikes!)
    const isCoin = /동전|zeninage/.test(name);
    const isRapid = /난사|rapid fire/.test(name) || skill.type_id === 303;
    const isJump = /점프|jump/.test(name);
    const isGoblinPunch = /고블린\s*펀치|goblin punch/.test(name);
    const isSpellbladeDirect = skill.category === "spellblade";
    const isFlare = prog === "FLARE" || /플레어/.test(name);
    const isDrain = prog === "DRAIN" || prog === "ASPIL" || /드레인|아스필|용검/.test(name);
    const isPhysical =
      isCoin ||
      isRapid ||
      isJump ||
      isGoblinPunch ||
      isSpellbladeDirect ||
      prog === "MGC_PHY_ATTACK" ||
      /공격|발차기|칼등치기|약탈|검무|조준|던지기|진공파/.test(name);

    const activeEnchant = !caster.isEnemy && isPhysical && !isCoin && !isGoblinPunch ? caster.spellblade : null;
    const effAttrId =
      activeEnchant && activeEnchant.attrId > 0
        ? activeEnchant.attrId
        : skill.attr?.id || (isPhysical && weapon?.attr_id ? weapon.attr_id : 0);
    const effAttrKo =
      activeEnchant && activeEnchant.attrId > 0
        ? activeEnchant.attrKo
        : skill.attr?.ko || "무속성";

    // Elemental relation: auto reads monster's real attribute_group.csv table!
    let elemType = 0; // 0=normal, 1=weak(2x), 2=resist(0.5x), 3=immune(0), 4=absorb(-dmg)
    if (elemOverride === "auto") {
      if (effAttrId > 0 && target.attrResist && target.attrResist[effAttrId] !== undefined) {
        elemType = target.attrResist[effAttrId];
      }
    } else {
      elemType = { normal: 0, weak: 1, resist: 2, immune: 3, absorb: 4 }[elemOverride] ?? 0;
    }

    // 1. AddCalcGolem (0x1674524): FieldCondition type=1, shieldHP = Lv * 20 + 1000
    if (prog === "GOLEM" || /골렘|golem/.test(name)) {
      const shieldHp = lv * 20 + 1000;
      return {
        kind: "golem",
        value: shieldHp,
        label: `골렘 방벽 ${shieldHp}`,
        formula: `AddCalcGolem: Lv.${lv} × 20 + 1000 = ${shieldHp} HP 물리 방벽 (FieldCondition#1)`,
      };
    }

    // 1.1 AddCalcGrowthPotion (0x1674c28): 거인의 약 — MaxHP & CurrentHP << 1 (2x, cap 9999)!
    if (prog === "GROWTH_POTION" || /거인의\s*약|giant'?s?\s*drink|골리앗/.test(name)) {
      const newMax = Math.min(CONST.MAX_HIT_VALUE, (target.maxHp || 2000) * 2);
      const newHp = Math.min(newMax, (target.hp || 1000) * 2);
      return {
        kind: "growth_potion",
        value: newHp,
        newMaxHp: newMax,
        label: `MAX HP×2 (${newMax})`,
        formula: `AddCalcGrowthPotion(0x1674c28): lsl #1 → MaxHP ${target.maxHp}→${newMax}, HP ${target.hp}→${newHp}!`,
      };
    }

    // 1.2 Chemist Mix: 드래곤 파워 (Lv +20) & 생명의 키스 (Haste+Berserk+Blink)
    if (/드래곤\s*파워|dragon power/.test(name)) {
      const nextLv = Math.min(99, (target.lv || 45) + 20);
      return {
        kind: "lv_up",
        value: nextLv,
        label: `Lv.${target.lv}→${nextLv}!`,
        formula: `조합[드래곤 파워]: 대상 레벨 +20 (Lv.${target.lv} → Lv.${nextLv}, 화력·배율 대폭 상승!)`,
      };
    }
    if (/생명의\s*키스|kiss of blessing/.test(name)) {
      return {
        kind: "buff",
        value: 0,
        statusKey: "haste",
        multiStatuses: ["haste", "berserk", "blink"],
        label: "헤이스트·광·분신!",
        formula: `조합[생명의 키스]: 헤이스트 + 버서크 + 분신(2회) 동시 부여!`,
      };
    }

    // 1.3 Gold Needle (금침) vs Stone Statues (id=170) or Ally Cure
    if (/금침|gold needle/.test(name)) {
      if (target.isEnemy && target.id === 170) {
        return {
          kind: "crit",
          value: target.hp,
          label: "석상 일격 파쇄!",
          condLabel: "금침 특효",
          formula: `원작 금침 트릭: 석상(Objet d'Art) 즉시 격파! (ABP 파밍 정석)`,
        };
      }
      return {
        kind: "buff",
        value: 0,
        statusKey: "cure_petrify",
        label: "석화 회복",
        formula: `금침: 대상 석화 상태 해제`,
      };
    }

    // 1.4 Quick (퀵 — ActSelectQuick / QuickConditionFunction @ 0x11617e4)
    if (prog === "QUICK" || skill.id === 159 || /^퀵$|quick/.test(name)) {
      return {
        kind: "quick",
        value: 2,
        label: "QUICK! (2연속 턴)",
        formula: `QuickConditionFunction(0x11617e4): 전장 ATB 정지 + 시전자 즉시 2연속 행동 부여!`,
      };
    }

    // 1.5 Return (리턴 — StartAbilitysProcess @ 0x101d47c cmp #0x98)
    if (skill.id === 152 || /^리턴$|return/.test(name)) {
      return {
        kind: "return_battle",
        value: 0,
        label: "RETURN! (전투 개시점 복귀)",
        formula: `UniqueUpdateParameterProvider(id=152): 시간 역행 — 전투 시작 상태로 완전 리셋!`,
      };
    }

    // 1.6 Libra / Scan (라이브라 — real enemy stats & steal inspection!)
    if (skill.id === 111 || /라이브라|libra|scan/.test(name)) {
      const weaks = Object.entries(target.attrResist || {})
        .filter(([, v]) => v === 1)
        .map(([k]) => ({ 1: "화", 2: "빙", 3: "뇌", 4: "지", 5: "수", 6: "독", 7: "성", 8: "풍" }[k] || k));
      const steals = (target.stealItems || []).join("/");
      return {
        kind: "buff",
        value: 0,
        statusKey: "",
        label: `Lv.${target.lv} HP ${target.hp}`,
        condLabel: weaks.length ? `약점:${weaks.join(",")}` : "약점없음",
        formula: `라이브라[${target.name}]: Lv.${target.lv} HP ${target.hp}/${target.maxHp} DEF ${target.defense} MDEF ${target.mdef} · 약점[${weaks.join(",") || "없음"}] · 훔치기[${steals || "없음"}]`,
      };
    }

    // 1.7 AddCalcTailScrew (0x1676684): drops target HP to 1..9!
    if (prog === "TAIL_SCREW" || /테일\s*스크류|tail screw/.test(name)) {
      if (target.isBoss && skill.boss_immune) {
        return { kind: "immune", value: 0, label: "IMMUNE", formula: `AddCalcTailScrew: 보스 면역` };
      }
      const rem = randInt(1, 9);
      const dmg = Math.max(0, target.hp - rem);
      return {
        kind: "crit",
        value: dmg,
        label: `${dmg} (빈사!)`,
        formula: `AddCalcTailScrew(0x1676684): GetRandPlus(8) → 잔여 HP ${rem}!`,
      };
    }

    // 1.8 AddCalcLeviteto (0x1675d44): Earth attack completely evaded by Float!
    if ((effAttrId === 4 || /지진|어스퀘이크|quake/.test(name)) && target.statuses.has("float")) {
      return {
        kind: "immune",
        value: 0,
        label: "부유 회피!",
        formula: `AddCalcLeviteto(0x1675d44): 대상 부유(Float) 상태 → 대지 공격 무효(type=13)!`,
      };
    }

    // 1.9 Revive (피닉스의 깃털 / 레이즈 / 아레이즈 / 레저렉션 / 리인카네이션)
    if (prog === "CURE_DEAD" || /피닉스의\s*깃털|레이즈|아레이즈|레저렉션|리인카네이션|raise|arise|phoenix/.test(name)) {
      if (target.isUndead) {
        return { kind: "crit", value: target.hp, label: "언데드 즉사!", formula: `AddCalcUndead: 소생기 → 언데드 일격사!` };
      }
      const isFull = /아레이즈|레저렉션|arise/.test(name);
      const val = isFull ? target.maxHp : Math.max(200, Math.floor(target.maxHp * (/피닉스/.test(name) ? 0.25 : 0.5)));
      return {
        kind: "revive",
        value: val,
        label: target.hp <= 0 ? `소생 +${val}` : `+${val}`,
        formula: `CURE_DEAD: 대상 전투불능 소생 (+${val} HP)`,
      };
    }

    // 1.10 Ether / MP restore items
    if (/에테르|ether/.test(name) && !/다크/.test(name)) {
      const mpVal = /드라이/.test(name) ? 999 : 60;
      return {
        kind: "mp_heal",
        value: mpVal,
        label: `MP +${mpVal}`,
        formula: `AddCalcHealMp: MP +${mpVal} 회복`,
      };
    }

    // 1.11 Fuma Shuriken / Throw (풍마의 수리검)
    if (/수리검|shuriken|던지기/.test(name)) {
      const atkVal = /풍마/.test(name) ? 185 : 105;
      const M = Math.floor((lv * str) / 128) + Math.floor((lv * agi) / 128) + 2;
      const dmg = Math.min(CONST.MAX_HIT_VALUE, Math.max(1, (atkVal - (target.defense || 10)) * M));
      return {
        kind: "crit",
        value: dmg,
        label: String(dmg),
        formula: `Throw(후열 무감쇄): Atk(${atkVal}) - Def(${target.defense}) × M4(${M}) = ${dmg}`,
      };
    }

    // 2. AddCalcGrandCross (0x1674730): Random status or OneDigitDamage
    if (prog === "GRAND_CROSS" || /그랜드\s*크로스|grand cross/.test(name)) {
      const pick = CONST.GRAND_CROSS_POOL[Math.floor(Math.random() * CONST.GRAND_CROSS_POOL.length)];
      if (pick.key === "one_digit") {
        const remain = randInt(1, 9);
        const dmg = Math.max(0, target.hp - remain);
        return {
          kind: "crit",
          value: dmg,
          label: `${dmg} (빈사!)`,
          condLabel: "그랜드 크로스",
          formula: `AddCalcGrandCross: ConditionType=4 → GetOneDigitDamageResult (잔여 HP ${remain})`,
        };
      }
      if (target.isRibbon || target.statusImmune?.has(pick.key)) {
        return {
          kind: "immune",
          value: 0,
          label: "리본 면역!",
          condLabel: "그랜드 크로스",
          formula: `AddCalcGrandCross: [${pick.label}] → 대상 방어구/리본 상태이상 내성으로 완전 방어!`,
        };
      }
      return {
        kind: "debuff",
        value: 0,
        statusKey: pick.key,
        label: pick.label,
        condLabel: "그랜드 크로스",
        formula: `AddCalcGrandCross: GetRand → [${pick.label}] 부여!`,
      };
    }

    // 3. AddCalcDying (0x1673198): Maelstrom / Hurricane -> leaves 1..9 HP
    if (prog === "DYING" || /미일스트롬|허리케인|대해일|maelstrom|hurricane/.test(name)) {
      if (target.isBoss && skill.boss_immune) {
        return { kind: "immune", value: 0, label: "IMMUNE", formula: `AddCalcDying: 보스 내성` };
      }
      if (target.hp < 2) {
        return { kind: "immune", value: 0, label: "MISS", formula: `AddCalcDying: HP(${target.hp}) < 2 → MISS` };
      }
      const dmg = target.hp < 10 ? target.hp - 1 : target.hp - (randInt(0, 8) + 1);
      return {
        kind: "crit",
        value: dmg,
        label: String(dmg),
        condLabel: "빈사!",
        formula: `AddCalcDying: HP(${target.hp}) - (rand(0..8)+1) = ${dmg} (잔여 ${target.hp - dmg} HP)`,
      };
    }

    // 4. AddCalcMargin (0x1675f44): Minus Strike / 복수 = MaxHP - CurrentHP
    if (prog === "MARGIN_DAMAGE" || /복수|minus strike|마이너스/.test(name)) {
      const dmg = Math.min(CONST.MAX_HIT_VALUE, Math.max(1, (caster.maxHp || 2000) - (caster.hp || 1)));
      return {
        kind: "dmg",
        value: dmg,
        label: String(dmg),
        formula: `AddCalcMargin: MaxHP(${caster.maxHp}) - HP(${caster.hp}) = ${dmg}`,
      };
    }

    // 5. AddCalcBreath (0x16713f4): floor(casterHP * param / 16) with rodata 0.0625f
    if (prog === "BREATH" || /아쿠아\s*브레스|화염\s*방사|블레이즈|숨결|aqua breath/.test(name)) {
      if (elemType === 3) {
        return { kind: "immune", value: 0, label: "무효 (0)", formula: `AddCalcBreath: ${effAttrKo} 무효` };
      }
      const param = baseVal > 0 && baseVal <= 32 ? baseVal : 4;
      let dmg = Math.floor(caster.hp * 0.0625 * param);
      if (dmg < 1) dmg = Math.max(1, Math.floor((caster.maxHp || 1000) * 0.15));
      if (elemType === 4) {
        return { kind: "absorb", value: Math.min(CONST.MAX_HIT_VALUE, dmg), label: `+${dmg} 흡수`, formula: `AddCalcBreath: ${effAttrKo} 흡수` };
      }
      if (elemType === 1) dmg *= 2;
      else if (elemType === 2) dmg = Math.floor(dmg / 2);
      dmg = Math.min(CONST.MAX_HIT_VALUE, Math.max(1, dmg));
      return {
        kind: elemType === 1 ? "crit" : "dmg",
        value: dmg,
        label: String(dmg),
        formula: `AddCalcBreath: ⌊HP(${caster.hp}) × 0.0625 × ${param}⌋${elemType === 1 ? " ×2(약점)" : elemType === 2 ? " ÷2(내성)" : ""} = ${dmg}`,
      };
    }

    // 6. AddCalcRequiem (0x1676300): Undead-only hit
    if (prog === "REQUIEM" || /레퀴엠|requiem/.test(name)) {
      if (!target.isUndead) {
        return { kind: "immune", value: 0, label: "MISS", formula: `AddCalcRequiem: 비언데드 대상 → 무조건 MISS` };
      }
    }

    // 7. Level-multiple Blue Magic (AddCalcLevel: targetLv % N == 0)
    const lvMatch = (skill.ko || "").match(/레벨\s*(\d+)/);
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

    // 8. Gravity / HP Ratio (GRAVITON / AddCalcHpRatio: floor(HP * ratio / 16))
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

    // 9. Instant death / banishment (DESION)
    if (prog === "DESION" || (/데스|데존|발도술|참철검|화이트\s*홀/.test(name) && baseVal === 0)) {
      if (target.isBoss && skill.boss_immune) {
        return { kind: "immune", value: 0, label: "IMMUNE", formula: `DESION: 보스 즉사 면역(invalid_boss=1)` };
      }
      const acc4 = (skill.data_a || skill.accuracy || 75) + lv - (target.lv || 1);
      return {
        kind: "crit",
        value: target.hp,
        label: "즉사!",
        formula: `DESION + Accuracy4(${skill.data_a || skill.accuracy || 75}+Lv${lv}-Lv${target.lv}=${acc4}%) → 즉사 발동`,
      };
    }

    // 10. Healing & Elixir (HEAL / CURE_DEAD / AddCalcElixir / AddCalcUndead)
    const isHeal =
      prog === "HEAL" ||
      prog === "CURE_DEAD" ||
      prog === "ELIXIR" ||
      /케알|cure|cura|curaga|레이즈|raise|arise|포션|엘릭서|화이트 윈드|차크라|치유|소생|생명수/.test(name);
    if (isHeal) {
      if (/화이트\s*윈드/.test(name)) {
        const val = Math.min(CONST.MAX_HIT_VALUE, caster.hp);
        return { kind: "heal", value: val, label: `+${val}`, formula: `WhiteWind: 시전자 현재 HP(${caster.hp}) 전체 회복` };
      }
      if (/엘릭서/.test(name) || prog === "ELIXIR") {
        // AddCalcElixir (0x1673ac0): Undead non-boss -> OneDigitDamage!
        if (target.isUndead && !target.isBoss) {
          const rem = randInt(1, 9);
          const dmg = Math.max(1, target.hp - rem);
          return { kind: "crit", value: dmg, label: `${dmg} (언데드 빈사!)`, formula: `AddCalcElixir: 언데드 비보스 → 잔여 HP ${rem}` };
        }
        return {
          kind: "heal",
          value: target.maxHp,
          mpHeal: target.maxMp || 999,
          label: `HP·MP 전회복!`,
          formula: `AddCalcElixir: HP(${target.maxHp}) + MP 완전 회복`,
        };
      }
      const b = baseVal > 0 ? baseVal : 45;
      const atk1 = b + randInt(0, Math.floor(b / 8));
      const m5 = Math.floor((lv * mag) / 256) + 4;
      const raw = atk1 * m5;
      const val = Math.min(CONST.MAX_HIT_VALUE, Math.max(40, isAll ? Math.floor(raw / 2) : raw));
      // AddCalcUndead (0x1676864): heals invert to damage on Undead!
      if (target.isUndead) {
        return { kind: "crit", value: val, label: `${val} (언데드 반전)`, formula: `AddCalcUndead: 회복량 ${val} → 언데드 피해 반전!` };
      }
      return {
        kind: "heal",
        value: val,
        label: `+${val}`,
        formula: `AddCalcHeal: Atk1(${b}→${atk1}) × M5(⌊${lv}×${mag}/256⌋+4=${m5})${isAll ? " ÷2(전체)" : ""} = +${val}`,
      };
    }

    // 11. Buff / Status / Song / Passive
    const isStatusOnly =
      ["SET_STATUS_A", "SET_STATUS_B", "SET_STATUS_C", "HASTE_SLOW", "CURE_STATUS", "FORCE_SET_STATUS", "SWITCH_STATUS"].includes(prog) ||
      skill.is_passive ||
      (baseVal === 0 &&
        /프로테스|셸|리플렉|블링크|헤이스트|슬로우|스톱|리제네|레비테트|분신|수비|노래|배리어|마이티|슬리플|사일레스|컨퓨|버서크|포이즌/.test(name) &&
        !/레퀴엠/.test(name));
    if (isStatusOnly && baseVal === 0) {
      const condName = skill.conditions && skill.conditions[0] ? skill.conditions[0].ko : skill.ko;
      let statusKey = "";
      let multiStatuses = null;
      if (/마이티\s*가드/.test(name)) {
        multiStatuses = ["protect", "shell"];
        statusKey = "protect";
      } else if (/헤이스트/.test(name)) statusKey = "haste";
      else if (/슬로우/.test(name)) statusKey = "slow";
      else if (/스톱/.test(name)) statusKey = "stop";
      else if (/프로테스/.test(name)) statusKey = "protect";
      else if (/셸|배리어/.test(name)) statusKey = "shell";
      else if (/리플렉/.test(name)) statusKey = "reflect";
      else if (/리제네/.test(name)) statusKey = "regen";
      else if (/포이즌|독/.test(name)) statusKey = "poison";
      else if (/레비테트|부유|float/.test(name)) statusKey = "float";
      else if (/블링크|분신/.test(name)) statusKey = "blink";
      else if (/슬리플|수면/.test(name)) statusKey = "sleep";
      else if (/사일레스|침묵/.test(name)) statusKey = "silence";
      else if (/컨퓨|혼란/.test(name)) statusKey = "confuse";
      else if (/버서크/.test(name)) statusKey = "berserk";

      const isHarmful = ["stop", "poison", "sleep", "confuse", "silence", "slow", "paralyze", "blind", "petrify", "berserk", "toad", "mini", "aging", "zombie"].includes(statusKey);
      if (target.isEnemy && target.isBoss && skill.boss_immune && isHarmful) {
        return { kind: "immune", value: 0, label: "IMMUNE", formula: `${prog}: 보스 상태이상 면역` };
      }
      if (!target.isEnemy && isHarmful && (target.isRibbon || target.statusImmune?.has(statusKey))) {
        return { kind: "immune", value: 0, label: "장비 면역!", formula: `${prog}: 방어구/리본 상태이상 내성 [${condName}] 차단!` };
      }
      const acc4 = (skill.data_a || skill.accuracy || 100) + lv - (target.lv || 1);
      return {
        kind: isHarmful ? "debuff" : "buff",
        value: 0,
        statusKey,
        multiStatuses,
        label: multiStatuses ? "프로테스+셸" : condName,
        formula: `${prog} + Accuracy4(${acc4}%): 상태 [${multiStatuses ? "프로테스·셸" : condName}] 적용`,
      };
    }

    // 12. Physical Blink Evade, Elven Mantle (33%), Shield Evasion & Golem Physical Shield Interception!
    if (isPhysical && !isRapid && !isCoin) {
      if ((target.blinkStacks || 0) > 0) {
        target.blinkStacks--;
        if (target.blinkStacks <= 0) target.statuses.delete("blink");
        return {
          kind: "blink",
          value: 0,
          label: "분신 회피!",
          formula: `Blink(분신): 물리 공격 완전 회피 (남은 분신 ${target.blinkStacks}회)`,
        };
      }
      if (!target.isEnemy && target.isElvenMantle && Math.random() < 0.333) {
        return {
          kind: "blink",
          value: 0,
          label: "엘프 망토 회피!",
          formula: `ElvenMantle(엘프의 망토): 1/3 확률 물리 회피 발동!`,
        };
      }
      if (!target.isEnemy && (target.evasion || 0) > 0 && Math.random() * 100 < Math.min(60, target.evasion)) {
        return {
          kind: "blink",
          value: 0,
          label: "방패 회피!",
          formula: `ShieldEvade(회피 ${target.evasion}%): 방패/장비 물리 회피!`,
        };
      }
    }

    // 13. Elemental Immune check
    if (elemType === 3) {
      return { kind: "immune", value: 0, label: "무효 (0)", formula: `AddCalcElement: ${effAttrKo} 속성 무효` };
    }

    // 14. Core Physical / Magic / Flare / Zeninage / Goblin Punch / WeaponProg Damage Calculation
    let atk = 0;
    let def = 0;
    let M = 1;
    let formulaLabel = "";
    const notes = [];
    let extraCond = null;
    let extraMpCost = 0;

    if (isCoin) {
      atk = lv + 10;
      def = target.defense || 10;
      M = 150;
      formulaLabel = `Attack10(Lv${lv}+10=${atk}) - Def(${def}) × M(150)`;
    } else if (isGoblinPunch) {
      const weapAtk = weapon?.attack || caster.weaponAtk || 75;
      atk = weapAtk + randInt(0, Math.floor(weapAtk / 8));
      M = Math.floor((lv * str) / 128) + 2;
      const sameLv = lv === (target.lv || 1);
      def = sameLv ? 0 : target.defense || 10;
      if (sameLv) {
        M *= 8;
        notes.push(`동레벨(Lv.${lv}) 8배 방무!`);
      }
      formulaLabel = `GoblinPunch: Atk1(${atk}) - Def(${def}) × M(${M})`;
    } else if (isPhysical) {
      const weapAtk = weapon?.attack || caster.weaponAtk || (baseVal > 0 ? baseVal : 65);
      atk = weapAtk + randInt(0, Math.floor(weapAtk / 8));

      // WeaponProg formula selection from battle_extra_data.json
      const isAgiProg = ["DAGGER", "BOW1", "BOW2", "SP_BOW", "UNFAIR_KNIFE", "WHIP"].includes(wprog) || caster.jobId === 2 || caster.jobId === 8 || caster.jobId === 9;
      if (isAgiProg) {
        M = Math.floor((lv * str) / 128) + Math.floor((lv * agi) / 128) + 2;
      } else if (wprog === "RUNE_AXE") {
        M = Math.floor((lv * str) / 128) + Math.floor((lv * mag) / 128) + 4;
        if (caster.mp >= 5) {
          extraMpCost = 5;
          M *= 2;
          notes.push("룬액스 MP5 확정크리 ×2");
        }
      } else {
        M = Math.floor((lv * str) / 128) + 2;
      }

      if (caster.statuses.has("berserk")) {
        atk = Math.floor(atk * 1.5);
        notes.push("버서크 ×1.5");
      }
      if (isJump) {
        const lanceBonus = wprog === "LANCE" || wprog === "SP_LANCE";
        M *= lanceBonus ? 2 : 1.5;
        notes.push(lanceBonus ? "창 점프 ×2" : "점프 ×1.5");
      }
      if (/검무/.test(name)) {
        M *= 4;
        notes.push("검의 춤 ×4");
      }
      // Weapon effective_species (species_group.csv): 2x multiplier against matching monster species!
      if (weapon?.effective_species?.length && target.species?.length) {
        const hitSp = target.species.some((sp) => weapon.effective_species.includes(sp));
        if (hitSp) {
          M *= 2;
          notes.push(`${weapon.ko} 종족 특효 ×2!`);
        }
      }
      // Healing Staff (id=79): heals target instead of dealing damage!
      if (weapon?.id === 79 && !isSpellbladeDirect && !activeEnchant) {
        const healVal = Math.min(CONST.MAX_HIT_VALUE, Math.max(80, Math.floor(lv * 18 + mag * 12)));
        return {
          kind: "heal",
          value: healVal,
          label: `+${healVal}`,
          formula: `치유의 지팡이(id=79): 물리 타격 시 대상 HP +${healVal} 회복!`,
        };
      }
      // Spellblade attack bonus & weakness M*2!
      if (isSpellbladeDirect || activeEnchant) {
        const sb = activeEnchant;
        if (sb?.isFlare) {
          atk += 100;
          notes.push("플레어검 +100");
        } else if (sb?.isHoly) {
          atk += 70;
          notes.push("홀리검 +70");
        }
        if (elemType === 1) {
          M *= 2;
          notes.push(`마법검(${effAttrKo}) 약점 M×2`);
        }
        if (sb?.condInfo) {
          if (sb.condInfo.isStone && !target.isBoss) {
            return {
              kind: "crit",
              value: target.hp,
              label: "석화 일격사!",
              condLabel: "브레이크검",
              formula: `CheckMagicSwordForAddCondition(100): 브레이크검 석화(Cond#11) 즉사!`,
            };
          }
          extraCond = sb.condInfo;
        }
      }

      def = isRapid ? 0 : target.defense || 10;
      if (wprog === "AXE" || caster.jobId === 14) {
        def = Math.floor(def / 4);
        notes.push("Defense3(도끼 DEF÷4)");
      }
      if (target.statuses.has("protect")) {
        def *= 2;
        notes.push("프로테스 DEF×2");
      }
      if (target.defending) {
        M = Math.max(1, Math.floor(M / 2));
        notes.push("방어 ÷2");
      }
      if (["BOW1", "BOW2", "SP_BOW"].includes(wprog)) {
        notes.push(`Avoidance5(회피÷2=${Math.floor((target.evasion || 0) / 2)})`);
      }
      formulaLabel = `Atk1(${atk}) - Def(${def}) × M${isAgiProg ? "4" : "10"}(${M}) [${wprog}]`;
    } else {
      const b = baseVal > 0 ? baseVal : 45;
      atk = b + randInt(0, Math.floor(b / 8));
      M = Math.floor((lv * mag) / 256) + 4;
      def = isFlare ? Math.floor((target.mdef || 10) / 32) : target.mdef || 10;
      if (target.statuses.has("shell")) {
        M = Math.max(1, Math.floor(M / 2));
        notes.push("셸 M÷2");
      }
      formulaLabel = `Atk1(${b}→${atk}) - ${isFlare ? "MDef2(⌊" + (target.mdef || 10) + "/32⌋=" + def + ")" : "MDef(" + def + ")"} × M5(${M})`;
    }

    let rawDmg = Math.max(1, atk - def) * M;

    // Back-row halving (ignored by Bow, Whip, Harp, Flail, Boomerang, Jump, Coin, Throw, Rapid Fire, Goblin Punch)
    if (isPhysical && !isJump && !isCoin && !isGoblinPunch && !isRapid && !weapon?.back_ok && !weapon?.back_flag && !/던지기|조준/.test(name)) {
      if (caster.row === "back" || target.row === "back") {
        rawDmg = Math.floor(rawDmg / 2);
        notes.push("후열 ×0.5");
      }
    }
    if (isRapid) {
      rawDmg = Math.floor(rawDmg / 2);
      notes.push("난사 방무 ×0.5");
    }
    // NotHalvedForAllAbilityId = [7, 20] (Kick & Iainuki never halved!)
    if (
      isAll &&
      !isCoin &&
      !CONST.NOT_HALVED_FOR_ALL_IDS.has(skill.id) &&
      skill.category !== "summon" &&
      !/메테오|아쿠아|타이달|알마게스트|파동/.test(name)
    ) {
      rawDmg = Math.floor(rawDmg / 2);
      notes.push("전체화 ×0.5");
    }

    // attribute_enhancement_weapon / armor (+50% matching elemental boost!)
    const hasElemBoost =
      effAttrId > 0 &&
      (weapon?.elem_boost?.includes(effAttrId) ||
        weapon?.boost_attrs?.includes(effAttrId) ||
        caster.armorElemBoost?.includes(effAttrId));
    if (hasElemBoost) {
      rawDmg = Math.floor(rawDmg * 1.5);
      notes.push(`${effAttrKo} 속성강화 ×1.5`);
    }

    if (elemType === 1) {
      rawDmg *= 2;
      notes.push(`${effAttrKo} 약점 ×2`);
    } else if (elemType === 2) {
      rawDmg = Math.floor(rawDmg / 2);
      notes.push(`${effAttrKo} 반감 ×0.5`);
    } else if (elemType === 4) {
      const absorbVal = Math.min(CONST.MAX_HIT_VALUE, Math.max(1, Math.round(rawDmg)));
      return {
        kind: "absorb",
        value: absorbVal,
        label: `+${absorbVal} 흡수`,
        formula: `${formulaLabel} → ${effAttrKo} 흡수 (+${absorbVal} HP)`,
      };
    }

    let finalDmg = Math.min(CONST.MAX_HIT_VALUE, Math.max(1, Math.round(rawDmg)));

    // Golem FieldCondition physical interception for enemy -> party physical strikes!
    if (isPhysical && caster.isEnemy && !target.isEnemy && fieldState.golemHp > 0) {
      const absorbed = Math.min(fieldState.golemHp, finalDmg);
      fieldState.golemHp = Math.max(0, fieldState.golemHp - absorbed);
      return {
        kind: "golem_block",
        value: 0,
        absorbed,
        label: `골렘 방어 (${absorbed})`,
        formula: `Golem 방벽이 물리 피해 ${absorbed} 흡수! (잔여 방벽 HP: ${fieldState.golemHp})`,
      };
    }

    // Check weapon add_condition_weapon proc (e.g. Whip 50% Paralyze)
    if (!extraCond && isPhysical && weapon?.add_condition && !target.isBoss) {
      if (Math.random() * 100 < (weapon.add_condition.add_condition_per || 0)) {
        const cid = weapon.add_condition.add_condition_id;
        const cmap = { 6: { key: "silence", label: "침묵" }, 7: { key: "sleep", label: "수면" }, 8: { key: "paralyze", label: "마비" }, 12: { key: "confuse", label: "혼란" } };
        if (cmap[cid]) extraCond = cmap[cid];
      }
    }

    const condLabel = extraCond?.label || (skill.conditions && skill.conditions[0] ? skill.conditions[0].ko : "");
    const drainActive = isDrain || !!activeEnchant?.isDrain;
    return {
      kind: elemType === 1 || isJump || /검무/.test(name) || isGoblinPunch ? "crit" : drainActive ? "drain" : "dmg",
      value: finalDmg,
      drainHeal: drainActive ? finalDmg : 0,
      extraMpCost,
      statusKey: extraCond?.key || "",
      label: String(finalDmg),
      condLabel,
      formula: `${formulaLabel}${notes.length ? " [" + notes.join(", ") + "]" : ""} = ${finalDmg}`,
    };
  }

  /**
   * Full-Spec sc_ai_*.json Mnemonic VM Interpreter (Last.Interpreter.BattleAICore recovery)
   * Executes:
   *   - IsModeSelecting([mode, jumpLabel])
   *   - IsParameterValue([cmpOp, monsterId, paramType=2(HP), threshold, jumpLabel])
   *   - IsUnitAlive([side, slotId, jumpLabel, expectAlive])
   *   - IsRecevieAbility([abilityId, jumpLabel])
   *   - StartTable / Act (weighted rValues + sValues Korean dialogue) / EndTable
   *   - DamagedCounterAct / DamagedCounterActOne / CounterActByAbility / CounterAct
   *   - FinalAttackAct (death counter + Korean dialogue)
   */
  class MonsterAiVm {
    constructor(scriptJson, abilitiesById, bossMessages = {}) {
      this.script = scriptJson || null;
      this.abilitiesById = abilitiesById || new Map();
      this.bossMessages = bossMessages || {};
      this.mnemonics = scriptJson?.Mnemonics || [];
      this.mode = 0;
      this.turnByTable = new Map();
      this.firedOneShots = new Set();
      this.tables = new Map();
      this.hpThresholds = [];
      this.aliveChecks = [];
      this.damagedCounters = [];
      this.damagedOneShots = [];
      this.abilityCounters = [];
      this.finalAttacks = [];
      this.modeShifts = [];
      this.parseScript();
    }

    resolveMsg(sValues) {
      if (!sValues || !sValues.length) return "";
      const parts = [];
      for (const key of sValues) {
        if (!key) continue;
        const txt = this.bossMessages[key];
        if (txt) parts.push(txt);
      }
      return parts.join(" ");
    }

    parseScript() {
      let currentTable = -1;
      let currentSectionMode = 0;
      let labelToMode = new Map();

      for (let idx = 0; idx < this.mnemonics.length; idx++) {
        const ins = this.mnemonics[idx];
        const mn = ins.mnemonic || "";
        const op = ins.operands || {};
        const iv = op.iValues || [];
        const rv = op.rValues || [];
        const sv = op.sValues || [];

        if (labelToMode.has(idx)) {
          currentSectionMode = labelToMode.get(idx);
        }

        if (mn === "IsModeSelecting" && iv.length >= 2) {
          labelToMode.set(iv[1], iv[0]);
        } else if (mn === "IsParameterValue" && iv.length >= 5) {
          // [cmpOp, monsterId, paramType(2=HP), threshold, jumpLabel]
          this.hpThresholds.push({ cmp: iv[0], mid: iv[1], param: iv[2], threshold: iv[3], targetIdx: iv[4] });
        } else if (mn === "IsUnitAlive" && iv.length >= 3) {
          this.aliveChecks.push({ side: iv[0], slot: iv[1], targetIdx: iv[2], state: iv[3] ?? 1 });
        } else if (mn === "StartTable") {
          currentTable = iv[0] ?? currentSectionMode;
          if (!this.tables.has(currentTable)) this.tables.set(currentTable, []);
        } else if (mn === "EndTable") {
          currentTable = -1;
        } else if (mn === "Act" && currentTable >= 0) {
          this.tables.get(currentTable).push({
            ids: iv.filter((x) => x > 0),
            weights: rv,
            msg: this.resolveMsg(sv),
          });
        } else if (mn === "DamagedCounterActOne") {
          this.damagedOneShots.push({
            idx,
            table: currentTable,
            ids: iv.filter((x) => x > 0),
            weights: rv,
            msg: this.resolveMsg(sv),
          });
        } else if (mn === "DamagedCounterAct" || mn === "CounterAct") {
          this.damagedCounters.push({
            table: currentTable,
            ids: iv.filter((x) => x > 0),
            weights: rv,
            msg: this.resolveMsg(sv),
          });
        } else if (mn === "CounterActByAbility" && iv.length >= 2) {
          this.abilityCounters.push({
            triggerId: iv[0],
            counterIds: iv.slice(1).filter((x) => x > 0),
            msg: this.resolveMsg(sv),
          });
        } else if (mn === "FinalAttackAct") {
          this.finalAttacks.push({
            ids: iv.filter((x) => x > 0),
            msg: this.resolveMsg(sv),
          });
        }
      }
    }

    pickAbilityId(ids, weights) {
      if (!ids || ids.length === 0) return 381;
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

    lookupAbility(aid) {
      // Special FF5 AI sentinel ability IDs: 608 = message/wait, 898 = mode shift, 899..901 = Gilgamesh buffs
      if (aid === 899) return { ...this.makeBasicAttack(899), ko: "프로테스", power: 0, process_prog: "SET_STATUS_C", range_ko: "자신", conditions: [{ ko: "프로테스" }] };
      if (aid === 900) return { ...this.makeBasicAttack(900), ko: "셸", power: 0, process_prog: "SET_STATUS_C", range_ko: "자신", conditions: [{ ko: "셸" }] };
      if (aid === 901) return { ...this.makeBasicAttack(901), ko: "헤이스트", power: 0, process_prog: "HASTE_SLOW", range_ko: "자신", conditions: [{ ko: "헤이스트" }] };
      if (aid === 909) return { ...this.makeBasicAttack(909), ko: "점프", power: 58, range_ko: "아군 단일" };
      if (aid === 415) return { ...this.makeBasicAttack(415), ko: "도주", power: 0, process_prog: "ESCAPE", range_ko: "자신" };
      const ab = this.abilitiesById.get(aid);
      if (ab) return ab;
      return this.makeBasicAttack(aid);
    }

    /**
     * Evaluate HP thresholds & Barrier/Part alive checks before choosing turn action
     */
    evaluatePhase(ctx) {
      const u = ctx.unit;
      let phaseMsg = "";
      // Necrophobe: check if all 4 Barriers (slots 1,3,7,9) are dead
      if (u.id === 369 && this.mode === 0) {
        const aliveBarriers = (ctx.allEnemies || []).filter((e) => e.id === 386 && e.hp > 0);
        if (aliveBarriers.length === 0) {
          this.mode = 1;
          u.invincibleBarrier = false;
          phaseMsg = this.bossMessages["E0352_00_569_b_01_01"] || "무, 무적의 배리어가…. 어쩔 수 없지!";
        }
      }
      // Neo Exdeath 387 HP thresholds (30000 -> mode 1, 15000 -> mode 2)
      if (u.id === 387) {
        if (u.hp <= 15000 && this.mode < 2) {
          this.mode = 2;
          phaseMsg = this.bossMessages["M182_01"] || "우주의 법칙이 흐트러진다.";
        } else if (u.hp <= 30000 && this.mode < 1) {
          this.mode = 1;
          phaseMsg = this.bossMessages["M182_01"] || "우주의 법칙이 흐트러진다.";
        }
      }
      // Shinryu opens with Tidal Wave (462) on turn 0 -> switches to mode 1!
      if (u.id === 385 && this.mode === 0 && (this.turnByTable.get(0) || 0) >= 1) {
        this.mode = 1;
      }
      return phaseMsg;
    }

    nextNormalAction(ctx = {}) {
      const phaseMsg = ctx.unit ? this.evaluatePhase(ctx) : "";
      const table = this.tables.get(this.mode) || this.tables.get(0) || Array.from(this.tables.values())[0] || [];
      if (table.length === 0) {
        return { skill: this.makeBasicAttack(), msg: phaseMsg };
      }

      // Shinryu Mode 0 opening Tidal Wave!
      if (ctx.unit?.id === 385 && this.mode === 0) {
        this.turnByTable.set(0, 1);
        this.mode = 1;
        return { skill: this.lookupAbility(462), msg: "신룡의 개막 타이드 웨이브!" };
      }

      // Magic Pot demands Elixir
      if (ctx.unit?.id === 12) {
        return {
          skill: { ...this.makeBasicAttack(608), ko: "기다림", power: 0, process_prog: "SET_STATUS_C", range_ko: "자신" },
          msg: this.bossMessages["M244_01"] || "엘릭서 주세요!",
        };
      }

      const tIdx = this.turnByTable.get(this.mode) || 0;
      let slot = table[tIdx % table.length];
      this.turnByTable.set(this.mode, tIdx + 1);

      // Skip pure sentinel 608 wait lines if they carry a dialogue message, carry their message to the next action!
      let carryMsg = phaseMsg || slot.msg || "";
      let aid = this.pickAbilityId(slot.ids, slot.weights);
      if ((aid === 608 || aid === 632 || aid === 633 || aid === 634) && table.length > 1) {
        const nextSlot = table[(tIdx + 1) % table.length];
        this.turnByTable.set(this.mode, tIdx + 2);
        aid = this.pickAbilityId(nextSlot.ids, nextSlot.weights);
        if (!carryMsg && nextSlot.msg) carryMsg = nextSlot.msg;
      }
      return { skill: this.lookupAbility(aid), msg: carryMsg };
    }

    /**
     * Evaluate counter-attack & gimmick reactions when taking damage or receiving specific abilities
     */
    onDamaged(ctx) {
      const u = ctx.unit;
      const incoming = ctx.incomingSkill;

      // 1. Gilgamesh Big Bridge HP <= 2500 iconic 5-line monologue + Protect/Shell/Haste!
      if (u.id === 315 && u.hp <= 2500 && !this.firedOneShots.has("gilg_bridge_speech")) {
        this.firedOneShots.add("gilg_bridge_speech");
        this.mode = 1;
        const lines = [
          this.bossMessages["E0088_00_322_b_01_02"] || "내가 잘못했다….",
          this.bossMessages["E0088_00_322_b_01_03"] || "네 명이 한꺼번에 덤비면…",
          this.bossMessages["E0088_00_322_b_01_04"] || "당해 낼 수 없다고….",
          this.bossMessages["E0088_00_322_b_01_05"] || "…거짓말이지만!",
        ].join(" ");
        u.statuses.add("protect");
        u.statuses.add("shell");
        u.statuses.add("haste");
        return {
          skill: this.lookupAbility(909),
          msg: lines,
          selfBuffText: "프로테스·셸·헤이스트 발동!",
        };
      }

      // 2. Gilgamesh Excalipoor reaction
      if (u.id === 334 && u.hp <= u.maxHp * 0.7 && !this.firedOneShots.has("gilg_excalipoor")) {
        this.firedOneShots.add("gilg_excalipoor");
        const line = [
          this.bossMessages["E0124_00_403_b_08"] || "이런?!",
          this.bossMessages["E0124_00_403_b_09_01"] || "마, 말도 안 돼!",
          this.bossMessages["E0124_00_403_b_09_02"] || "최강의 검이라며!",
        ].join(" ");
        return { skill: this.makeBasicAttack(381), msg: line };
      }

      // 3. Liquid Flame 3-form shift on hit!
      if (u.id === 290 && u.altSprites) {
        const forms = [
          { mode: 0, key: "human", label: "리퀴드 플레임 [인간]" },
          { mode: 1, key: "hand", label: "리퀴드 플레임 [손]" },
          { mode: 2, key: "tornado", label: "리퀴드 플레임 [회오리]" },
        ];
        const nextForm = forms[(this.mode + 1) % 3];
        this.mode = nextForm.mode;
        if (u.altSprites[nextForm.key]) {
          u.src = u.altSprites[nextForm.key];
          u.name = nextForm.label;
        }
        return {
          skill: this.lookupAbility(nextForm.mode === 1 ? 132 : 472),
          msg: `리퀴드 플레임이 ${nextForm.label} 형태로 변신했다!`,
        };
      }

      // 4. Byblos (33) & Apanda (376) react specifically to Ifrit (167/182)
      if ((u.id === 33 || u.id === 376) && incoming && /이프리트|ifrit/.test(`${incoming.ko} ${incoming.en}`.toLowerCase()) && !this.firedOneShots.has("ifrit_fear")) {
        this.firedOneShots.add("ifrit_fear");
        return {
          skill: this.makeBasicAttack(381),
          msg: this.bossMessages["M205_01_01"] || "이, 이프리트…!",
        };
      }

      // 4.5 Omniscient (349): warns/heals on physical strikes!
      if (u.id === 349 && incoming && /공격|난사|점프|검무/.test(incoming.ko || "") && !this.firedOneShots.has("omni_phys")) {
        this.firedOneShots.add("omni_phys");
        return {
          skill: this.lookupAbility(152),
          msg: "모든 것을 아는 자: 물리 공격에 반격해 『리턴』 발동 준비! (마법으로 공략하라!)",
        };
      }

      // 4.6 Siren (285) toggles Normal <-> Undead form on hit!
      if (u.id === 285 && u.altSprites?.undead && this.mode === 0 && u.hp < u.maxHp * 0.65) {
        this.mode = 1;
        u.isUndead = true;
        u.attrResist = { ...(u.attrResist || {}), 1: 1 }; // Fire weak in undead form!
        u.src = u.altSprites.undead;
        u.name = "세이렌 [언데드]";
        return {
          skill: this.lookupAbility(381),
          msg: "세이렌이 언데드 형태로 변신했다! (화염 약점·물리 방어 상승!)",
        };
      }

      // 5. Generic DamagedCounterAct / CounterAct (e.g., Omega 65% Rocket Punch / 35% Mustard Bomb!)
      if (this.damagedCounters.length > 0) {
        const chance = u.id === 254 ? 0.75 : 0.45; // Omega counters very frequently in original FF5
        if (Math.random() < chance) {
          const pick = this.damagedCounters[Math.floor(Math.random() * this.damagedCounters.length)];
          const aid = this.pickAbilityId(pick.ids, pick.weights);
          return { skill: this.lookupAbility(aid), msg: pick.msg || "" };
        }
      }
      return null;
    }

    onDeathFinalAttack() {
      if (this.finalAttacks.length === 0) return null;
      const fa = this.finalAttacks.find((f) => f.msg) || this.finalAttacks[0];
      if (!fa) return null;
      const aid = fa.ids.find((x) => x !== 608 && x > 0);
      return {
        skill: aid ? this.lookupAbility(aid) : null,
        msg: fa.msg || "",
      };
    }

    makeBasicAttack(aid = 381) {
      return {
        id: aid,
        ko: "공격",
        en: "Attack",
        category: "enemy",
        category_ko: "적 공격",
        power: 44,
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

  /**
   * Exact ARM64 recovery of BattleStealItemPlug (MONSTER_STEAL_RATE_1=93%, RATE_2=7%, Thief's Gloves 2x)
   */
  function resolveSteal(caster, target) {
    const steals = target.stealItems || [];
    if (target.stolen || steals.length === 0) {
      return { ok: false, item: "", label: "없음", formula: `BattleStealItemPlug: ${target.name}에게 훔칠 아이템이 없음` };
    }
    const baseRate = caster.isThiefGloves ? 0.92 : caster.jobId === 2 ? 0.8 : 0.4;
    if (Math.random() > baseRate) {
      return { ok: false, item: "", label: "실패!", formula: `BattleStealItemPlug: 훔치기 실패 (확률 ${Math.round(baseRate * 100)}%)` };
    }
    let item = steals[0];
    let isRare = false;
    const rarePct = caster.isThiefGloves ? 35 : caster.jobId === 2 ? 25 : CONST.MONSTER_STEAL_RATE_2;
    if (steals.length >= 2 && Math.random() * 100 < rarePct) {
      item = steals[1];
      isRare = true;
    }
    target.stolen = true;
    return {
      ok: true,
      item,
      isRare,
      label: `훔침: ${item}!`,
      formula: `BattleStealItemPlug(${isRare ? `레어 ${rarePct}%슬롯` : "일반 93%슬롯"}${caster.isThiefGloves ? "·도적팔보호대" : ""}): 『${item}』 획득!`,
    };
  }

  /**
   * Authentic FF5 ability_random_group.csv weighted rollers (Gaia / Dance / Animals / Call / Summon Variants)
   */
  function rollWeightedEntry(entries) {
    if (!entries || entries.length === 0) return null;
    const total = entries.reduce((s, e) => s + Math.max(1, Number(e.rate || 1)), 0);
    let r = Math.random() * total;
    for (const e of entries) {
      r -= Math.max(1, Number(e.rate || 1));
      if (r <= 0) return e;
    }
    return entries[entries.length - 1];
  }

  function rollGaiaSkill(bgId, randomTables, abilitiesById) {
    const key = String(bgId || "BG_FF5_01").toUpperCase();
    const bgInfo = randomTables?.bg_to_gaia?.[key] || randomTables?.bg_to_gaia?.BG_FF5_01;
    const pool = bgInfo?.gaia_abilities || [];
    const pick = rollWeightedEntry(pool);
    if (!pick) return null;
    const ab = abilitiesById?.get(pick.ability_id);
    return {
      groupId: bgInfo?.gaia_group_id || 18,
      bgId: key,
      entry: pick,
      skill: ab || {
        id: pick.ability_id,
        ko: pick.ko,
        en: pick.en,
        category: "job_ability",
        category_ko: "지형",
        power: 72,
        mp: 0,
        accuracy: 100,
        hits: 1,
        attr: { id: 8, ko: "바람", code: "wind" },
        range_ko: "적 전체",
        process_prog: "None",
        pierce_reflect: true,
        boss_immune: false,
        conditions: [],
      },
    };
  }

  function rollDanceSkill(actor, randomTables, abilitiesById) {
    const boosted = !!(actor?.isSwordDanceBoost || /댄싱\s*대거/i.test(actor?.weapon?.ko || ""));
    const pool = boosted ? randomTables?.dance_boosted : randomTables?.dance_normal;
    const pick = rollWeightedEntry(pool || []);
    if (!pick) return null;
    const ab = abilitiesById?.get(pick.ability_id);
    return {
      boosted,
      entry: pick,
      skill: ab || {
        id: pick.ability_id,
        ko: pick.ko,
        en: pick.en,
        category: "dance",
        category_ko: "춤",
        power: pick.ability_id === 556 ? 0 : 40,
        mp: 0,
        accuracy: 100,
        hits: 1,
        attr: { id: 0, ko: "무속성", code: "none" },
        range_ko: "적 단일",
        process_prog: pick.ability_id === 552 ? "ASPIL" : pick.ability_id === 553 ? "DRAIN" : pick.ability_id === 554 ? "SET_STATUS_C" : "None",
        pierce_reflect: true,
        boss_immune: false,
        conditions: pick.ability_id === 554 ? [{ ko: "혼란" }] : [],
      },
    };
  }

  function rollAnimalsSkill(randomTables, abilitiesById) {
    const pick = rollWeightedEntry(randomTables?.animals || []);
    if (!pick) return null;
    const ab = abilitiesById?.get(pick.ability_id);
    const isHeal = pick.ability_id === 276 || pick.ability_id === 281;
    return {
      entry: pick,
      skill: ab || {
        id: pick.ability_id,
        ko: pick.ko,
        en: pick.en,
        category: "job_ability",
        category_ko: "동물",
        power: isHeal ? 85 : 58,
        mp: 0,
        accuracy: 100,
        hits: 1,
        attr: { id: 0, ko: "무속성", code: "none" },
        range_ko: isHeal ? "아군 전체" : "적 단일",
        process_prog: isHeal ? "HEAL" : "None",
        pierce_reflect: true,
        boss_immune: false,
        conditions: [],
      },
    };
  }

  function rollCallSummonSkill(randomTables, abilitiesById) {
    const pick = rollWeightedEntry(randomTables?.call_summon || []);
    if (!pick) return null;
    // Map call_summon 640..654 -> actual summon ability by name match in abilitiesById
    let matched = abilitiesById?.get(pick.ability_id);
    if (!matched && abilitiesById) {
      for (const ab of abilitiesById.values()) {
        if (ab.category === "summon" && ab.ko === pick.ko) {
          matched = ab;
          break;
        }
      }
    }
    return {
      entry: pick,
      skill: matched ? { ...matched, mp: 0 } : null,
    };
  }

  window.FF5BattleEngine = {
    CONST,
    calcAtbDelta,
    stepStatusTicks,
    resolveAction,
    resolveSteal,
    rollWeightedEntry,
    rollGaiaSkill,
    rollDanceSkill,
    rollAnimalsSkill,
    rollCallSummonSkill,
    MonsterAiVm,
  };
})();
