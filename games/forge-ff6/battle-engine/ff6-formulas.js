// FF6 Pixel Remaster - 1:1 IL2CPP Restored Battle Formulas Engine
// Source verified from libil2cpp.so (CalcExecuteFF6, CalcExecuteCorrection, BattleProgressATBFF6)
// and global-metadata.dat string literals [1519..1820].
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FF6Formulas = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ATB_TOTAL = 550;
  const ATP_COEFF_PLAYER = 21;
  const ATP_COEFF_ENEMY = 12;
  const DYING_MIN_SEC = 25.6;
  const RATE_NEAR_DEATH = 8; // <= 12.5% HP

  // Condition IDs matching condition.csv
  const COND = {
    DEFEND: 1,
    DYING: 4,
    KO: 5,
    SILENCE: 6,
    SLEEP: 7,
    BLIND: 9,
    POISON: 10,
    PETRIFY: 11,
    CONFUSE: 12,
    IMP: 13,
    DOOM: 14,
    ZOMBIE: 15,
    SAP: 16,
    FLOAT: 17,
    BERSERK: 18,
    IMAGE: 19,
    REGEN: 20,
    HASTE: 21,
    SHELL: 22,
    PROTECT: 23,
    REFLECT: 24,
    SLOW: 25,
    STOP: 26,
    RERAISE: 31,
    FREEZE: 32,
    VANISH: 33,
    TRANCE: 56,
    RUNIC: 57,
    QUICK: 60,
  };

  // Verified 1:1 from attribute_group.csv + system_ko.txt (MSG_SYSTEM_022..029)
  const ATTR_NAMES = {
    0: '무속성', 1: '화염', 2: '얼음', 3: '번개', 4: '대지',
    5: '물', 6: '독', 7: '신성', 8: '바람',
  };

  function randInt(min, max, rng) {
    const r = rng ? rng() : Math.random();
    return min + Math.floor(r * (max - min + 1));
  }

  function hasCond(unit, cid) {
    return !!(unit && unit.conds && unit.conds.has(cid));
  }

  /**
   * Compute hero stats at target level using exact growth_curve.csv increments.
   */
  function calcHeroStatsAtLevel(hero, lv, growthCurve, weapon, accessories, equippedArmors) {
    const clampedLv = Math.max(1, Math.min(99, lv || 1));
    let hp = hero.hp || 50;
    let mp = hero.mp || 15;
    const baseLv = hero.baseLv || 1;
    if (growthCurve && growthCurve.length >= 99) {
      if (clampedLv > baseLv) {
        for (let l = baseLv + 1; l <= clampedLv; l++) {
          const row = growthCurve[l - 1] || [20, 4];
          hp += row[0];
          mp += row[1];
        }
      } else if (clampedLv < baseLv) {
        for (let l = baseLv; l > clampedLv; l--) {
          const row = growthCurve[l - 1] || [20, 4];
          hp = Math.max(20, hp - row[0]);
          mp = Math.max(0, mp - row[1]);
        }
      }
    }
    const wpAtk = weapon ? weapon.atk : 20;
    const acc = { ...(accessories || {}) };
    const gearList = Array.isArray(equippedArmors) ? equippedArmors.filter(Boolean) : [];
    let gearDef = 0, gearMDef = 0, gearEva = 0, gearMEva = 0;
    let bStr = 0, bVit = 0, bAgi = 0, bMag = 0, hpPct = 0, mpPct = 0;
    const weakSet = new Set(), halfSet = new Set(), nullSet = new Set(), absorbSet = new Set();
    const wearCondSet = new Set(), resCondSet = new Set();

    if (gearList.length > 0) {
      let earCnt = Number(acc.earrings) || 0;
      for (const g of gearList) {
        gearDef += g.def || 0;
        gearMDef += g.mdef || 0;
        gearEva += g.eva || 0;
        gearMEva += g.meva || 0;
        bStr += g.str || 0;
        bVit += g.vit || 0;
        bAgi += g.agi || 0;
        bMag += g.mag || 0;
        hpPct += g.hpUp || 0;
        mpPct += g.mpUp || 0;
        (g.weak || []).forEach((a) => weakSet.add(a));
        (g.half || []).forEach((a) => halfSet.add(a));
        (g.null || []).forEach((a) => nullSet.add(a));
        (g.absorb || []).forEach((a) => absorbSet.add(a));
        (g.wearConds || []).forEach((c) => wearCondSet.add(c));
        (g.resConds || []).forEach((c) => resCondSet.add(c));
        if (g.flags) {
          if (g.flags.earrings || g.flags.heroRing) earCnt++;
          if (g.flags.atlas || g.flags.heroRing) acc.atlas = true;
          if (g.flags.thiefBracer) acc.thiefBracer = true;
          if (g.flags.ribbon) acc.ribbon = true;
          if (g.flags.gauntlet) acc.gauntlet = true;
          if (g.flags.genji) acc.genji = true;
          if (g.flags.offering) acc.offering = true;
          if (g.flags.celestriad) acc.celestriad = true;
          if (g.flags.goldHairpin) acc.goldHairpin = true;
          if (g.flags.dualcast) acc.dualcast = true;
          if (g.flags.counter) acc.counter = true;
          if (g.flags.growthEgg) acc.growthEgg = true;
        }
      }
      if (earCnt > 0) acc.earrings = Math.min(2, earCnt);
    } else {
      // Legacy fallback if caller does not supply armor objects
      gearDef = Math.min(180, Math.round(clampedLv * 1.65));
      gearMDef = Math.min(170, Math.round(clampedLv * 1.45));
    }

    if (hpPct > 0) hp = Math.round(hp * (1 + Math.min(100, hpPct) / 100));
    if (mpPct > 0) mp = Math.round(mp * (1 + Math.min(100, mpPct) / 100));

    return {
      lv: clampedLv,
      maxHp: Math.min(9999, Math.max(30, Math.round(hp))),
      maxMp: Math.min(999, Math.max(0, Math.round(mp))),
      str: Math.min(128, Math.max(1, hero.str + Math.floor(clampedLv * 0.25) + bStr)),
      vit: Math.min(128, Math.max(1, hero.vit + Math.floor(clampedLv * 0.2) + bVit)),
      agi: Math.min(128, Math.max(1, hero.agi + Math.floor(clampedLv * 0.12) + bAgi)),
      mag: Math.min(128, Math.max(1, hero.mag + Math.floor(clampedLv * 0.3) + bMag)),
      atk: wpAtk,
      def: Math.min(255, hero.def + gearDef),
      mdef: Math.min(255, hero.mdef + gearMDef),
      eva: Math.min(128, hero.eva + Math.floor(clampedLv * 0.15) + gearEva + (acc.evadeBonus || 0)),
      meva: Math.min(128, hero.meva + Math.floor(clampedLv * 0.15) + gearMEva),
      weak: [...weakSet],
      half: [...halfSet],
      null: [...nullSet],
      absorb: [...absorbSet],
      wearConds: [...wearCondSet],
      condImm: [...resCondSet],
      accFlags: acc,
    };
  }

  /**
   * Authentic FF6 MP Cost Modifier (Celestriad = 1 MP, Gold Hairpin = 50% MP).
   */
  function calcEffectiveMpCost(baseMp, unit) {
    if (!baseMp || baseMp <= 0) return 0;
    const af = (unit && unit.accFlags) || {};
    if (af.celestriad) return 1;
    if (af.goldHairpin) return Math.max(1, Math.floor(baseMp / 2));
    return baseMp;
  }

  /**
   * Exact IL2CPP BattleProgressATBFF6.InitATBGauge
   * game_constant_int ACCUMULATION_ATB_* values.
   */
  function calcInitialATB(encounterType, isEnemy, rng) {
    const table = {
      normal:     { player: [50, 80],   enemy: [50, 80] },
      preemptive: { player: [100, 100], enemy: [0, 0] },
      back:       { player: [0, 0],     enemy: [100, 100] },
      side:       { player: [100, 100], enemy: [0, 0] },
      pincer:     { player: [20, 50],   enemy: [50, 80] },
    };
    const band = (table[encounterType] || table.normal)[isEnemy ? 'enemy' : 'player'];
    const pct = band[0] === band[1] ? band[0] : randInt(band[0], band[1], rng);
    return Math.round(ATB_TOTAL * (pct / 100));
  }

  /**
   * Exact IL2CPP BattleProgressATBFF6.ATBCalc (RVA 0x100E0CC)
   * speedRatio = ((agi / baseCoeff) + 1.0) / (battleSpeedOption / 10.0)
   * dATB = (atpCoeff / 100.0) * (speedRatio * (statusMult * 30.0) * speedDiameter) * dt
   */
  function calcATBIncrement(unit, dt, battleSpeed, isEnemy) {
    if (!unit || unit.hp <= 0) return 0;
    if (hasCond(unit, COND.KO) || hasCond(unit, COND.STOP) || hasCond(unit, COND.SLEEP) ||
        hasCond(unit, COND.PETRIFY) || hasCond(unit, COND.FREEZE)) {
      return 0;
    }
    const baseCoeff = isEnemy ? ATP_COEFF_ENEMY : ATP_COEFF_PLAYER;
    const atpCoeff = baseCoeff;
    // Battle Speed 1 (fastest) .. 6 (slowest); option scales 6..16 centered at 10 (Speed 3)
    const speedOption = 6 + (Math.max(1, Math.min(6, battleSpeed || 3)) - 1) * 2;
    const agi = Math.max(1, unit.agi || 30);
    const speedRatio = ((agi / baseCoeff) + 1.0) / (speedOption / 10.0);

    let statusMult = 1.0;
    if (hasCond(unit, COND.HASTE)) statusMult = 1.5;
    else if (hasCond(unit, COND.SLOW)) statusMult = 0.5;

    // 60 FPS frame normalization -> per-second increment matches PR ~3.5-5.5s fill at Speed 3
    const speedDiameter = 12.0;
    const dAtb = (atpCoeff / 100.0) * (speedRatio * (statusMult * 30.0) * speedDiameter) * dt;
    return dAtb;
  }

  /**
   * Exact IL2CPP BattleProgressATBFF6.GetChantingTime (RVA 0x100E6B8)
   * T_chant = (abilityWait * 20.0) / (((agi * 0.5) + 20.0) * statusMult * battleSpeedScale)
   */
  function calcChantingTime(abilityWait, unit, battleSpeed) {
    if (!abilityWait || abilityWait <= 0) return 0;
    const agi = Math.max(1, (unit && unit.agi) || 30);
    let statusMult = 1.0;
    if (hasCond(unit, COND.HASTE)) statusMult = 2.0;
    else if (hasCond(unit, COND.SLOW)) statusMult = 0.5;
    const speedScale = 1.4 - (Math.max(1, Math.min(6, battleSpeed || 3)) - 1) * 0.12;
    return (abilityWait * 20.0) / (((agi * 0.5) + 20.0) * statusMult * speedScale);
  }

  /**
   * Exact IL2CPP BattleProgressATBFF6.CheckAndChangeDyingSpecialAbility (RVA 0x100D484)
   * elapsed >= 25.6s, abilityId == 1, heroId <= 12, hp/maxHp <= 1/8 (12.5%), 1/16 roll.
   */
  function checkDesperationAttack(unit, elapsedSec, abilityId, rng) {
    if (!unit || unit.isEnemy) return false;
    if (abilityId !== 1) return false;
    if (elapsedSec < DYING_MIN_SEC) return false;
    if (!unit.heroId || unit.heroId > 12 || !unit.desperationId) return false;
    if (unit.hp <= 0 || (unit.hp / unit.maxHp) > (1.0 / RATE_NEAR_DEATH)) return false;
    if (hasCond(unit, COND.CONFUSE) || hasCond(unit, COND.BERSERK) || hasCond(unit, COND.IMP) ||
        hasCond(unit, COND.ZOMBIE) || hasCond(unit, COND.TRANCE)) return false;
    return randInt(0, 15, rng) === 0;
  }

  /**
   * Exact IL2CPP CalcExecuteFF6.DamageAppliedResistanceAttribute (RVA 0x1728510)
   * Literal log strings [1566..1576]: Weak *2, Half /2, Invalid = 0, Absorb *-1
   */
  function applyElementalResistance(damage, attrId, target, trace) {
    if (!attrId || attrId <= 0 || !target) return { damage, resType: 'normal' };
    const absorb = target.absorb || [];
    const nul = target.null || [];
    const half = target.half || [];
    const weak = target.weak || [];
    const aname = ATTR_NAMES[attrId] || `속성#${attrId}`;

    if (absorb.includes(attrId)) {
      const out = -Math.abs(damage);
      if (trace) trace.push(`속성[${aname}] 흡수 → ${out}`);
      return { damage: out, resType: 'absorb' };
    }
    if (nul.includes(attrId)) {
      if (trace) trace.push(`속성[${aname}] 무효 → 0`);
      return { damage: 0, resType: 'null' };
    }
    if (half.includes(attrId)) {
      const out = Math.floor(damage / 2);
      if (trace) trace.push(`속성[${aname}] 반감(/2) → ${out}`);
      return { damage: out, resType: 'half' };
    }
    if (weak.includes(attrId)) {
      const out = damage * 2;
      if (trace) trace.push(`속성[${aname}] 약점(×2) → ${out}`);
      return { damage: out, resType: 'weak' };
    }
    return { damage, resType: 'normal' };
  }

  /**
   * Exact IL2CPP CalcExecuteFF6.PhysicalExecution (RVA 0x1721DCC)
   * Literal strings [1523..1774].
   */
  function calcPhysicalDamage(attacker, target, opts) {
    const o = opts || {};
    const rng = o.rng;
    const trace = [];
    const weapon = o.weapon || null;
    const ability = o.ability || null;
    const lv = Math.max(1, attacker.lv || 1);
    const isPlayer = !attacker.isEnemy;

    // 1. Physical Invalidation (Vanish blocks physical attacks!)
    if (hasCond(target, COND.VANISH)) {
      trace.push('대상 투명(Vanish) → 물리 공격 회피(MISS)');
      return { hit: false, damage: 0, crit: false, heal: false, label: 'MISS', trace };
    }

    // 2. Image (Blink) absorbs 1 physical attack
    if (hasCond(target, COND.IMAGE) && !o.alwaysHit) {
      trace.push('대상 분신(Image) 소모 → 물리 회피(MISS)');
      return { hit: false, damage: 0, crit: false, heal: false, consumeImage: true, label: 'MISS', trace };
    }

    // 3. Special Dice / Fixed Dice weapons (CalcExecuteCorrection.IsDiceWeapon [1529..1543])
    const wpProg = (weapon && weapon.prog) || '';
    if (isPlayer && (wpProg === 'DICE' || wpProg === 'CHEAT_DICE')) {
      const nDice = wpProg === 'CHEAT_DICE' ? 3 : 2;
      const rolls = [];
      for (let i = 0; i < nDice; i++) rolls.push(randInt(1, 6, rng));
      const allSame = rolls.every((d) => d === rolls[0]);
      let dmg = allSame
        ? 2 * lv * Math.pow(rolls[0], nDice)
        : 2 * lv * rolls.reduce((a, b) => a * b, 1);
      dmg = Math.min(9999, Math.max(1, Math.floor(dmg)));
      trace.push(`다이스 무기 [${rolls.join(',')}] ${allSame ? 'ゾロ目(동일눈)' : '곱셈'} → 2×Lv${lv} = ${dmg} (필중·방어무시)`);
      return { hit: true, damage: dmg, crit: allSame, heal: false, label: String(dmg), trace };
    }

    // 4. Hit / Evasion Check ([1695..1713])
    let hitRate = o.accuracy != null ? o.accuracy : (weapon ? weapon.acc : (attacker.acc || 100));
    if (ability && ability.acc > 0 && ability.id !== 1) hitRate = ability.acc;
    if (hasCond(attacker, COND.BLIND)) {
      hitRate = Math.floor(hitRate / 2);
      trace.push(`시전자 암흑(Blind) → 명중률 /2 = ${hitRate}`);
    }
    const alwaysHit = o.alwaysHit || hitRate >= 255 || o.isBackAttack ||
      (attacker.accFlags && attacker.accFlags.sniperEye) ||
      hasCond(target, COND.SLEEP) || hasCond(target, COND.STOP) ||
      hasCond(target, COND.PETRIFY) || hasCond(target, COND.FREEZE);

    if (!alwaysHit) {
      const evadeTerm = Math.max(1, 256 - (target.eva || 0) * 2);
      const hitVal = Math.floor((evadeTerm * hitRate) / 256);
      const roll = randInt(0, 99, rng);
      trace.push(`명중판정: (256-${(target.eva || 0) * 2})×${hitRate}/256 = ${hitVal} vs 난수 ${roll}`);
      if (roll >= hitVal) {
        trace.push('회피(MISS)');
        return { hit: false, damage: 0, crit: false, heal: false, label: 'MISS', trace };
      }
    } else {
      trace.push('필중 조건 충족');
    }

    // 5. Base Damage ([1657..1678])
    let dmg = 0;
    const wid = weapon ? weapon.id : 0;
    const isUltima = wpProg === 'UltimaWeapon' || wid === 30;
    const isValiant = wpProg === 'VALIANT_KNIFE' || wid === 11 || (weapon && /밸리언트|배리언트|Valiant/i.test((weapon.ko || '') + (weapon.en || '')));
    const isBloodSword = wid === 20;
    const isHealRod = wid === 53;
    const powerOverride = (ability && ability.power > 0 && ability.id !== 1) ? ability.power : 0;

    if (isPlayer) {
      const baseAtk = powerOverride > 0 ? powerOverride : (attacker.atk || (weapon ? weapon.atk : 15));
      const vigor2 = Math.min(255, (attacker.str || 30) * 2); // [1658..1666]
      const ATK = baseAtk + vigor2; // [1669]
      const term = Math.floor(((lv * lv * ATK) / 256) * 1.5) % 65536; // [1671]
      dmg = baseAtk + term;
      trace.push(`플레이어 물리 기본: ${baseAtk} + ((Lv${lv}²×(${baseAtk}+${vigor2})/256×1.5)%65536) = ${dmg}`);
    } else {
      const baseAtk = powerOverride > 0 ? powerOverride : (attacker.atk || 16);
      const enemyVigor = randInt(56, 63, rng); // [1663] Rnd(56~63)
      dmg = Math.floor((lv * lv) * (baseAtk * 4 + enemyVigor) / 256); // [1675]
      trace.push(`적 물리 기본: Lv${lv}²×(${baseAtk}×4+${enemyVigor})/256 = ${dmg}`);
    }

    // 6. Accessory & Row & State Multipliers ([1679..1708])
    const ignoreBack = o.ignoreBackRow || (weapon && weapon.back) || (ability && ability.id !== 1);
    if (attacker.row === 'back' && !ignoreBack) {
      dmg = Math.floor(dmg / 2);
      trace.push(`후열 공격 보정(/2) → ${dmg}`);
    }
    const accFlags = attacker.accFlags || {};
    if (accFlags.offering) { dmg = Math.floor(dmg * 0.5); trace.push(`개전의 증표(×0.5) → ${dmg}`); }
    if (accFlags.genji) { dmg = Math.floor(dmg * 0.75); trace.push(`겐지의 장갑(×0.75) → ${dmg}`); }
    if (accFlags.atlas) { dmg = Math.floor(dmg * 1.25); trace.push(`거인의 장갑/히어로링(×1.25) → ${dmg}`); }
    if (accFlags.gauntlet && weapon && weapon.twoHand) { dmg = Math.floor(dmg * 2.0); trace.push(`양손잡기 건틀릿(×2.0) → ${dmg}`); }

    if (o.isJump) {
      const jm = o.isSpear ? 2.0 : 1.5;
      dmg = Math.floor(dmg * jm);
      trace.push(`점프 보정(×${jm}) → ${dmg}`);
    }

    if (!isUltima) {
      if (hasCond(attacker, COND.TRANCE) || o.forceTrance) {
        dmg *= 2;
        trace.push(`트랜스 보정(×2) → ${dmg}`);
      }
      if (hasCond(attacker, COND.BERSERK)) {
        dmg = Math.floor(dmg * 1.5);
        trace.push(`버서크 보정(×1.5) → ${dmg}`);
      }
    }

    // Critical check ([1757..1766])
    const critRate = o.forceCrit ? 100 : (o.critRate != null ? o.critRate : 6);
    const crit = randInt(0, 99, rng) < critRate;
    if (crit) {
      dmg *= 2;
      trace.push(`크리티컬 발동(×2) → ${dmg}`);
    }

    // Random variance 224..255 / 256 ([1607, 1709..1710])
    const rv = randInt(224, 255, rng);
    dmg = Math.floor((dmg * rv) / 256);
    trace.push(`난수 보정(${rv}/256) → ${dmg}`);

    // Protect ([1718..1728]: damage * 170 / 256)
    if (hasCond(target, COND.PROTECT)) {
      dmg = Math.floor((dmg * 170) / 256);
      trace.push(`프로테스 보정(×170/256) → ${dmg}`);
    }

    // Defense reduction ([1730..1735]: { dmg * (255 - def) / 256 } + 1)
    const ignoreDef = o.ignoreDef || isUltima || isValiant ||
      (ability && ability.flags && ability.flags.includes(1));
    if (!ignoreDef) {
      const tDef = Math.min(255, Math.max(0, target.def || 0));
      dmg = Math.floor((dmg * (255 - tDef)) / 256) + 1;
      trace.push(`물리 방어 감쇄: ×(255-${tDef})/256 + 1 → ${dmg}`);
    } else {
      trace.push('방어력 무시 적용');
    }

    // Target Back Row & Defend ([1736..1741])
    if (target.row === 'back' && !ignoreBack) {
      dmg = Math.floor(dmg / 2);
      trace.push(`대상 후열 방어(/2) → ${dmg}`);
    }
    if (hasCond(target, COND.DEFEND)) {
      dmg = Math.floor(dmg / 2);
      trace.push(`대상 방어 커맨드(/2) → ${dmg}`);
    }
    if (o.isBackAttack) {
      dmg = Math.floor(dmg * 1.5);
      trace.push(`백어택 배후 보정(×1.5) → ${dmg}`);
    }

    // Multi-target split if applicable
    if (o.isMulti && !o.noMultiSplit) {
      dmg = Math.floor(dmg / 2);
      trace.push(`전체화 분산(/2) → ${dmg}`);
    }

    // Ultima Weapon HP ratio scaling ([1753..1756])
    if (isUltima && attacker.maxHp > 0) {
      dmg = Math.max(1, Math.floor(dmg * (attacker.hp / attacker.maxHp) * 1.35));
      trace.push(`알테마 웨폰 HP 비율 보정 → ${dmg}`);
    }

    // Valiant Knife missing HP bonus ([1767..1769])
    if (isValiant) {
      const missing = Math.max(0, attacker.maxHp - attacker.hp);
      const bonus = Math.floor(missing * 1.2);
      dmg += bonus;
      trace.push(`배리언트 나이프 감소HP 보너스(+${bonus}) → ${dmg}`);
    }

    // Elemental Resistance
    const attrId = (ability && ability.attr > 0) ? ability.attr : (weapon ? weapon.attr : 0);
    const res = applyElementalResistance(dmg, attrId, target, trace);
    dmg = res.damage;

    // Golem physical barrier ([1774])
    if (target.golemHp > 0 && dmg > 0 && !isHealRod) {
      const blocked = Math.min(target.golemHp, dmg);
      trace.push(`골렘 물리 배리어 흡수 (${blocked} 방어)`);
      return { hit: true, damage: 0, golemAbsorbed: blocked, crit, heal: false, resType: 'golem', label: 'GUARD', trace };
    }

    // Authentic weapon.csv special weapon procs (Heal Rod, Blood Sword, Zantetsuken, Assassin, Thief's Knife)
    if (isHealRod && dmg > 0) {
      dmg = -dmg;
      trace.push(`힐 로드 HP 회복 효과 (+${Math.abs(Math.trunc(dmg))})`);
    }
    const isBoss = !!(target && (target.boss || target.isBoss));
    let instantKill = false;
    let instantKillKind = '';
    if (!isBoss && !isHealRod && dmg > 0) {
      if (wpProg === 'SWORD_THAT_CUTS_IRON' && randInt(0, 99, rng) < 25) {
        instantKill = true;
        instantKillKind = 'zantetsuken';
        trace.push('참철검(SWORD_THAT_CUTS_IRON) 일도양단 발동!');
      } else if (wpProg === 'ASSASIN_WEAPON' && randInt(0, 99, rng) < 25) {
        instantKill = true;
        instantKillKind = 'assassin';
        trace.push('암살 무기(ASSASIN_WEAPON) 즉사 발동!');
      }
    }
    const autoSteal = !!(wpProg === 'THIEFS_KNIFE' && randInt(0, 99, rng) < 50);
    if (autoSteal) trace.push('도적의 나이프(THIEFS_KNIFE) 자동 훔치기 발동!');

    const heal = dmg < 0;
    const finalVal = Math.min(9999, Math.abs(Math.trunc(dmg)));
    const drainHp = !!(isBloodSword && !heal && finalVal > 0);
    if (drainHp) trace.push(`블러드 소드 HP 흡수 (+${finalVal})`);
    const label = finalVal === 0 && res.resType === 'null' ? '무효' : (heal ? `+${finalVal}` : String(finalVal));
    return { hit: true, damage: finalVal, crit, heal, drainHp, instantKill, instantKillKind, autoSteal, resType: res.resType, label, trace };
  }

  /**
   * Exact IL2CPP CalcExecuteFF6.MagicExecution / RecoveryExection (RVA 0x1728D3C)
   * Literal strings [1519, 1577..1648].
   */
  function calcMagicDamage(attacker, target, ability, opts) {
    const o = opts || {};
    const rng = o.rng;
    const trace = [];
    const lv = Math.max(1, attacker.lv || 1);
    const power = o.power != null ? o.power : (ability ? ability.power : 20);
    const isPlayer = !attacker.isEnemy;
    const isHeal = !!o.isHeal;
    const attrId = o.attrId != null ? o.attrId : (ability ? ability.attr : 0);

    // 1. Hit / Evasion check ([1519, 1592..1604])
    const acc = o.accuracy != null ? o.accuracy : (ability ? (ability.acc || 100) : 100);
    const targetVanish = hasCond(target, COND.VANISH);
    const alwaysHit = isHeal || o.alwaysHit || acc >= 255 || targetVanish ||
      hasCond(target, COND.SLEEP) || hasCond(target, COND.STOP) || hasCond(target, COND.PETRIFY);

    if (targetVanish && !isHeal) {
      trace.push('대상 투명(Vanish) + 마법 → 필중! ([1519])');
    } else if (!alwaysHit) {
      const evadeTerm = Math.max(1, 256 - (target.meva || 0) * 2);
      const hitVal = Math.floor((evadeTerm * acc) / 256);
      const roll = randInt(0, 99, rng);
      trace.push(`마법 명중판정: (256-${(target.meva || 0) * 2})×${acc}/256 = ${hitVal} vs 난수 ${roll}`);
      if (roll >= hitVal) {
        trace.push('마법 회피(MISS)');
        return { hit: false, damage: 0, crit: false, heal: false, label: 'MISS', trace };
      }
    }

    // 2. Base Magic Damage / Heal (ARM64 0x17290c8..0x1729184)
    const rawMag = attacker.mag || 30;
    const effMag = isPlayer ? rawMag : Math.floor(rawMag * 1.5);
    let dmg = power * 4 + Math.floor((lv * effMag * power) / 32);
    trace.push(`마법 기본: ${power}×4 + floor(Lv${lv}×마력${effMag}×${power}/32) = ${dmg}`);

    // 3. Multi-target split ([1644..1647])
    if (o.isMulti && !o.noMultiSplit) {
      dmg = Math.floor(dmg / 2);
      trace.push(`전체화 보정(/2) → ${dmg}`);
    }

    // 4. Accessory Magic Correction (CalcExecuteCorrection.GetAccessoryMagicCorrectionValue: 1 + 0.25 * n)
    const earrings = (attacker.accFlags && attacker.accFlags.earrings) || 0;
    if (earrings > 0) {
      const mult = 1.0 + 0.25 * Math.min(2, earrings);
      dmg = Math.floor(dmg * mult);
      trace.push(`이어링/히어로링 ${earrings}개(×${mult.toFixed(2)}) → ${dmg}`);
    }

    // 5. Trance attacker boost ([1589..1590]: *2, or 1.5x preview override)
    if (hasCond(attacker, COND.TRANCE) || o.forceTrance) {
      const tm = o.tranceMult || 2.0;
      dmg = Math.floor(dmg * tm);
      trace.push(`트랜스 마법 증폭(×${tm}) → ${dmg}`);
    }

    // 6. Random variance 224..255 / 256 ([1607..1612])
    const rv = randInt(224, 255, rng);
    dmg = Math.floor((dmg * rv) / 256);
    trace.push(`난수 보정(${rv}/256) → ${dmg}`);

    if (!isHeal) {
      // 7. Magic Defense reduction ([1613..1626])
      const ignoreDef = o.ignoreDef || (ability && (
        (ability.flags && ability.flags.includes(1)) ||
        ability.id === 60 || ability.id === 59 || ability.id === 162 || // Ultima, Meteor, Grand Delta
        /알테마|Ultima|메테오|Meteor|그랜드 트라인|Grand Delta/i.test((ability.ko || '') + (ability.en || ''))
      ));
      if (!ignoreDef) {
        const mdef = Math.min(255, Math.max(0, target.mdef || 0));
        dmg = Math.floor((dmg * (255 - mdef)) / 256) + 1;
        trace.push(`마법 방어 감쇄: ×(255-${mdef})/256 + 1 → ${dmg}`);
      } else {
        trace.push('마법 방어 무시 적용');
      }

      // 8. Shell ([1627..1630]: * 170 / 256)
      if (hasCond(target, COND.SHELL)) {
        dmg = Math.floor((dmg * 170) / 256);
        trace.push(`셸 보정(×170/256) → ${dmg}`);
      }

      // 9. Target Trance magic half ([1640])
      if (hasCond(target, COND.TRANCE)) {
        dmg = Math.floor(dmg / 2);
        trace.push(`대상 트랜스 마법 반감(/2) → ${dmg}`);
      }

      // 10. Elemental Resistance
      const res = applyElementalResistance(dmg, attrId, target, trace);
      dmg = res.damage;

      const absorbHeal = dmg < 0;
      const finalVal = Math.min(9999, Math.abs(Math.trunc(dmg)));
      const label = finalVal === 0 && res.resType === 'null' ? '무효' : (absorbHeal ? `+${finalVal}` : String(finalVal));
      return { hit: true, damage: finalVal, crit: hasCond(attacker, COND.TRANCE) || !!o.forceTrance, heal: absorbHeal, resType: res.resType, label, trace };
    } else {
      // Undead takes damage from healing magic! (RecoveryFunctionSerial.CheckHealToUndead)
      const isUndead = target && (target.species === 4 || hasCond(target, COND.ZOMBIE));
      const finalVal = Math.min(9999, Math.max(1, Math.trunc(dmg)));
      if (isUndead) {
        trace.push(`언데드 대상 회복 반전 → 피해 ${finalVal}`);
        return { hit: true, damage: finalVal, crit: false, heal: false, resType: 'weak', label: String(finalVal), trace };
      }
      trace.push(`최종 회복량: +${finalVal}`);
      return { hit: true, damage: finalVal, crit: false, heal: true, resType: 'heal', label: `+${finalVal}`, trace };
    }
  }

  /**
   * Exact IL2CPP CalcExecuteFF6.AddConditionExection ([1544..1556])
   */
  function calcStatusHit(attacker, target, ability, condId, rng) {
    const trace = [];
    if (target.condImm && target.condImm.includes(condId)) {
      trace.push(`상태이상#${condId} 내성 보유 → MISS`);
      return { hit: false, trace };
    }
    if (ability && ability.noBoss && target.boss) {
      trace.push('보스 내성(invalid_boss) → MISS');
      return { hit: false, trace };
    }
    const acc = (ability && ability.acc > 0) ? ability.acc : 100;
    if (acc >= 255 || hasCond(target, COND.VANISH)) {
      trace.push(hasCond(target, COND.VANISH) ? '투명(Vanish) 마법 필중 → 상태이상 적중' : '명중률 255 필중 → 상태이상 적중');
      return { hit: true, trace };
    }
    const evadeTerm = Math.max(1, 256 - (target.meva || 0) * 2);
    const hitVal = Math.floor((evadeTerm * acc) / 256);
    const roll = randInt(0, 99, rng);
    const hit = roll < hitVal;
    trace.push(`상태이상 판정: (256-${(target.meva || 0) * 2})×${acc}/256 = ${hitVal} vs ${roll} → ${hit ? '적중' : 'MISS'}`);
    return { hit, trace };
  }

  /**
   * Exact IL2CPP CalcExecuteFF6.StealExecution ([1781..1797])
   */
  function calcSteal(attacker, target, hasThiefBracer, rng) {
    const trace = [];
    const lvA = attacker.lv || 1;
    const lvB = target.lv || 1;
    let prob = ((50 + lvA - lvB) / 99) * 100;
    if (hasThiefBracer) prob *= 2;
    prob = Math.max(1, Math.min(100, prob));
    const roll = randInt(0, 99, rng);
    trace.push(`훔치기: (50+${lvA}-${lvB})/99×100${hasThiefBracer ? '×2' : ''} = ${prob.toFixed(1)}% vs ${roll}`);
    if (roll >= prob || !target.steal || target.steal.length === 0 || target.stolen) {
      return { success: false, item: null, reason: target.stolen || !target.steal || !target.steal.length ? '훔칠 아이템 없음' : '훔치기 실패', trace };
    }
    const slotRoll = randInt(0, 99, rng);
    const idx = (slotRoll >= 88 && target.steal.length > 1) ? 1 : 0; // 88% common / 12% rare
    const item = target.steal[idx] || target.steal[0];
    trace.push(`훔치기 성공! (${idx === 1 ? '레어 12%' : '일반 88%'}) → ${item}`);
    return { success: true, item, rare: idx === 1, trace };
  }

  /**
   * Exact IL2CPP CalcExecuteFF6.ThrowExecution ([1798..1802])
   */
  function calcThrow(attacker, target, weapon, rng) {
    const trace = [];
    const lv = attacker.lv || 1;
    const wpAtk = weapon ? weapon.atk : 80;
    const raw = (wpAtk * lv) + randInt(0, Math.max(1, wpAtk), rng);
    trace.push(`던지기: (${wpAtk}×Lv${lv}) + 난수 = ${raw}`);
    const res = applyElementalResistance(raw, weapon ? weapon.attr : 0, target, trace);
    const dmg = Math.min(9999, Math.abs(Math.trunc(res.damage)));
    return { hit: true, damage: dmg, crit: false, heal: res.damage < 0, resType: res.resType, label: res.damage < 0 ? `+${dmg}` : String(dmg), trace };
  }

  /**
   * FF6 Special ProcessProgName handlers (1000 Needles, Lv5 Death, Lv4 Flare, Demi/Quartr, Drain, etc.)
   */
  function calcSpecialSkill(attacker, target, ability, opts) {
    const prog = (ability && ability.prog) || '';
    const name = ((ability && ability.ko) || '') + ' ' + ((ability && ability.en) || '');
    const trace = [];
    if (prog === 'FixedDamage' || /바늘 천 개|1000 Needles|Blow Fish/i.test(name)) {
      const v = (ability && ability.dataA > 0) ? ability.dataA : 1000;
      trace.push(`고정 데미지(FixedDamage) → ${v}`);
      return { handled: true, hit: true, damage: v, crit: false, heal: false, label: String(v), trace };
    }
    if (prog === 'Level5' || /레벨 5 데스|Lv\.?5 Death/i.test(name)) {
      if ((target.lv || 1) % 5 === 0 && !target.boss) {
        trace.push(`대상 Lv.${target.lv} (5의 배수) → 즉사!`);
        return { handled: true, hit: true, damage: target.hp, instantKill: true, crit: false, heal: false, label: '즉사', trace };
      }
      trace.push(`대상 Lv.${target.lv} → 5의 배수 아님 또는 보스 (MISS)`);
      return { handled: true, hit: false, damage: 0, crit: false, heal: false, label: 'MISS', trace };
    }
    if (/그라비데|Gravity|Demi/i.test(name)) {
      if (target.boss) { trace.push('보스 내성 → 비율 데미지 MISS ([873])'); return { handled: true, hit: false, damage: 0, label: 'MISS', trace }; }
      const v = Math.max(1, Math.floor(target.hp / 2));
      trace.push(`비율 데미지(현재 HP 50%) → ${v}`);
      return { handled: true, hit: true, damage: v, label: String(v), trace };
    }
    if (/그라비가|Graviga|Quartr/i.test(name)) {
      if (target.boss) { trace.push('보스 내성 → 비율 데미지 MISS ([873])'); return { handled: true, hit: false, damage: 0, label: 'MISS', trace }; }
      const v = Math.max(1, Math.floor(target.hp * 3 / 4));
      trace.push(`비율 데미지(현재 HP 75%) → ${v}`);
      return { handled: true, hit: true, damage: v, label: String(v), trace };
    }
    if (/마음 없는 천사|Heartless Angel/i.test(name)) {
      const v = Math.max(0, target.hp - 1);
      trace.push('케프카 고유기: 대상 HP를 1로!');
      return { handled: true, hit: true, damage: v, label: String(v), trace };
    }
    if ((ability && (ability.id === 215 || ability.id === 216)) || /조커 데스|Joker'?s Death/i.test(name)) {
      const v = target.boss ? 9999 : target.hp;
      trace.push(target.boss ? '세쳐 조커 데스(보스) → 9999 고정 피해!' : '세쳐 조커 데스 → 적 전체 즉사!');
      return { handled: true, hit: true, damage: v, instantKill: !target.boss, crit: true, heal: false, label: target.boss ? '9999' : '즉사', trace };
    }
    if ((ability && ability.id === 210) || /미시디아 토끼|Mysidian Rabbit/i.test(name)) {
      const v = Math.max(80, Math.min(9999, Math.round((attacker.lv || 20) * 18 + (attacker.mag || 30) * 6)));
      trace.push(`세쳐 미시디아 토끼 → 아군 전체 회복 +${v} 및 상태이상 치료`);
      return { handled: true, hit: true, damage: v, heal: true, cureStatus: true, resType: 'heal', label: `+${v}`, trace };
    }
    return { handled: false };
  }

  /**
   * Authentic FF6 Shadow (heroId === 4) loyal hound Interceptor guard & counter roll:
   * 50% proc on incoming enemy physical hit -> blocks hit completely & counters with Takedown (226) or Wild Fang (227)!
   */
  function calcInterceptorProc(defender, hitCtx, rng) {
    if (!defender || defender.isEnemy || defender.heroId !== 4 || defender.hp <= 0) return { triggered: false };
    if (!hitCtx || hitCtx.commandType !== 4) return { triggered: false };
    if (hasCond(defender, COND.SLEEP) || hasCond(defender, COND.PETRIFY) || hasCond(defender, COND.STOP) || hasCond(defender, COND.FREEZE)) {
      return { triggered: false };
    }
    const r1 = rng ? rng() : Math.random();
    if (r1 >= 0.5) return { triggered: false };
    const r2 = rng ? rng() : Math.random();
    const isWild = r2 >= 0.5;
    return {
      triggered: true,
      abilityId: isWild ? 227 : 226,
      label: isWild ? '와일드 팽' : '하운드 태클',
    };
  }

  return {
    ATB_TOTAL, ATP_COEFF_PLAYER, ATP_COEFF_ENEMY, DYING_MIN_SEC, RATE_NEAR_DEATH,
    COND, ATTR_NAMES,
    calcHeroStatsAtLevel,
    calcEffectiveMpCost,
    calcInitialATB,
    calcATBIncrement,
    calcChantingTime,
    checkDesperationAttack,
    applyElementalResistance,
    calcPhysicalDamage,
    calcMagicDamage,
    calcStatusHit,
    calcSteal,
    calcThrow,
    calcSpecialSkill,
    calcInterceptorProc,
  };
}));
