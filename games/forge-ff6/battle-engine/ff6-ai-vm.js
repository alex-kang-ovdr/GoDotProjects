// FF6 Pixel Remaster - 1:1 Monster AI Bytecode VM
// Executes extracted logic/scripts/monster_ai/sc_ai_*.json scripts verbatim using
// official opcode descriptors from script_editor/common_master.json.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FF6AiVM = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const scriptCache = new Map();

  async function loadScript(scriptName) {
    if (!scriptName) return null;
    if (scriptCache.has(scriptName)) return scriptCache.get(scriptName);
    try {
      const resp = await fetch(`/api/ai/${encodeURIComponent(scriptName)}.json`);
      if (!resp.ok) { scriptCache.set(scriptName, null); return null; }
      const data = await resp.json();
      scriptCache.set(scriptName, data);
      return data;
    } catch (_) {
      scriptCache.set(scriptName, null);
      return null;
    }
  }

  function registerScript(scriptName, jsonObj) {
    scriptCache.set(scriptName, jsonObj);
  }

  function pickWeighted(iVals, rVals, sVals, startIdx, rng) {
    const entries = [];
    let total = 0;
    for (let k = startIdx; k < Math.min(iVals.length, rVals.length); k++) {
      const aid = iVals[k];
      const w = rVals[k];
      if (aid > 0 && w > 0) {
        entries.push({ aid, w, msg: (sVals && sVals[k]) || (sVals && sVals[0]) || '' });
        total += w;
      }
    }
    if (!entries.length) {
      // Fallback: pick first positive abilityId
      for (let k = startIdx; k < iVals.length; k++) {
        if (iVals[k] > 0) return { aid: iVals[k], msg: (sVals && sVals[0]) || '' };
      }
      return null;
    }
    const roll = (rng ? rng() : Math.random()) * total;
    let acc = 0;
    for (const e of entries) {
      acc += e.w;
      if (roll < acc) return { aid: e.aid, msg: e.msg };
    }
    return entries[entries.length - 1];
  }

  function cmpOp(a, op, b) {
    switch (op) {
      case '＝': case '==': case '=': return a === b;
      case '≠': case '!=': return a !== b;
      case '≦': case '<=': return a <= b;
      case '≧': case '>=': return a >= b;
      case '＜': case '<': return a < b;
      case '＞': case '>': return a > b;
      default: return a <= b;
    }
  }

  function applyOp(cur, op, val) {
    switch (op) {
      case '＋': case '+': return cur + val;
      case '－': case '-': return cur - val;
      case '×': case '*': return cur * val;
      case '÷': case '/': return val !== 0 ? Math.floor(cur / val) : cur;
      default: return val;
    }
  }

  class MonsterAiInstance {
    constructor(monsterUnit, scriptObj) {
      this.unit = monsterUnit;
      this.script = scriptObj;
      this.mnemonics = (scriptObj && scriptObj.Mnemonics) || [];
      this.vars = new Array(32).fill(0);
      this.mode = 0;
      this.turnCount = 0;
      this.loopIndices = new Map(); // pc -> next index in LoopAct
      this.firstActDone = false;
      this.lastDamaged = false;
      this.lastRecvAbilityId = 0;
      this.lastRecvCommandType = 0;
      this.lastRecvAttrId = 0;
      this.lastRecvWasHit = false;
      this.elapsedSec = 0;
      this.activeTables = {
        normal: [],
        counters: [],
        finalActs: [],
        firstActs: [],
        timerActs: [],
      };
      this.trace = [];
    }

    recordHit(ctx) {
      this.lastDamaged = (ctx.damage || 0) > 0;
      this.lastRecvWasHit = !!ctx.hit;
      this.lastRecvAbilityId = ctx.abilityId || 0;
      this.lastRecvCommandType = ctx.commandType || 0;
      this.lastRecvAttrId = ctx.attrId || 0;
    }

    /**
     * Evaluate AI bytecode from PC=0 (up to 64 steps) to collect the current active
     * StartTable..EndTable action tables based on live battle state!
     */
    evaluateTables(battleCtx) {
      const mns = this.mnemonics;
      this.trace = [];
      const tables = { normal: [], counters: [], finalActs: [], firstActs: [], timerActs: [], msgs: [] };
      if (!mns.length) return tables;

      let pc = 0;
      let steps = 0;
      let inTable = false;
      const u = this.unit;

      while (pc >= 0 && pc < mns.length && steps < 96) {
        steps++;
        const ins = mns[pc];
        const op = ins.mnemonic;
        const iv = (ins.operands && ins.operands.iValues) || [];
        const rv = (ins.operands && ins.operands.rValues) || [];
        const sv = (ins.operands && ins.operands.sValues) || [];

        if (op === 'Exit') {
          this.trace.push(`[${pc}] Exit`);
          break;
        }
        if (op === 'Nop' || op === 'SyncAI' || op === 'Blank' || op === 'MsgClose' || op === 'DeleteExecMsg') {
          pc++;
          continue;
        }
        if (op === 'StartTable') {
          inTable = true;
          pc++;
          continue;
        }
        if (op === 'EndTable') {
          inTable = false;
          this.trace.push(`[${pc}] EndTable (act=${tables.normal.length}, ctr=${tables.counters.length})`);
          // Once we completed a valid table on a normal branch, stop scanning past JumpBattleAI
          pc++;
          if (pc < mns.length && mns[pc].mnemonic === 'JumpBattleAI') {
            break;
          }
          continue;
        }
        if (op === 'JumpBattleAI') {
          const target = iv[0] || 0;
          this.trace.push(`[${pc}] JumpBattleAI -> ${target}`);
          if (target <= pc) break; // prevent infinite loop back-jump
          pc = target;
          continue;
        }

        // --- Variable & Mode mutations ---
        if (op === 'ModeCount') {
          this.mode++;
          this.trace.push(`[${pc}] ModeCount -> ${this.mode}`);
          pc++; continue;
        }
        if (op === 'ModeSet') {
          this.mode = iv[0] || 0;
          this.trace.push(`[${pc}] ModeSet(${this.mode})`);
          pc++; continue;
        }
        if (op === 'VariableAssign') {
          const idx = iv[0] || 0;
          this.vars[idx] = iv[1] || 0;
          this.trace.push(`[${pc}] Var[${idx}] = ${this.vars[idx]}`);
          pc++; continue;
        }
        if (op === 'ValueCalc') {
          const val = iv[0] || 0;
          const idx = iv[1] || 0;
          this.vars[idx] = applyOp(this.vars[idx] || 0, sv[0] || '+', val);
          this.trace.push(`[${pc}] Var[${idx}] ${sv[0] || '+'} ${val} = ${this.vars[idx]}`);
          pc++; continue;
        }
        if (op === 'ExecMsg' || op === 'AttackAfterMes') {
          const mk = sv.find((s) => s && s.length > 0);
          if (mk) tables.msgs.push(mk);
          pc++; continue;
        }

        // --- Conditional Jumps ---
        if (op === 'IsMyCondition') {
          const cid = iv[0], addr = iv[1];
          const condMatch = u.conds && u.conds.has(cid);
          this.trace.push(`[${pc}] IsMyCondition(${cid})=${condMatch}`);
          if (condMatch && addr > pc) { pc = addr; continue; }
          pc++; continue;
        }
        if (op === 'IsNotCondition') {
          const cid = iv[0], addr = iv[1];
          const ok = !(u.conds && u.conds.has(cid));
          if (ok && addr > pc) { pc = addr; continue; }
          pc++; continue;
        }
        if (op === 'IsCheckHp') {
          // Verified from sc_ai_0A3_Intangir.json: iValues[0] = HP threshold, iValues[1] = Jump Address, sValues[0] = Op
          const threshold = iv[0] || 0;
          const jumpTo = iv[1] || 0;
          const ok = cmpOp(u.hp, sv[0] || '≦', threshold);
          this.trace.push(`[${pc}] IsCheckHp(${u.hp} ${sv[0] || '≦'} ${threshold})=${ok}`);
          if (ok && jumpTo > pc && jumpTo < mns.length) { pc = jumpTo; continue; }
          pc++; continue;
        }
        if (op === 'IsCheckMp') {
          const mpVal = iv[0] || 0;
          const jumpTo = iv[1] || 0;
          const ok = cmpOp(u.mp, sv[0] || '≦', mpVal);
          if (ok && jumpTo > pc && jumpTo < mns.length) { pc = jumpTo; continue; }
          pc++; continue;
        }
        if (op === 'IsOnlyAlive') {
          const jumpTo = iv[0] || 0;
          const aliveEnemies = (battleCtx.enemies || []).filter((e) => e.hp > 0).length;
          if (aliveEnemies === 1 && jumpTo > pc && jumpTo < mns.length) {
            this.trace.push(`[${pc}] IsOnlyAlive=true -> ${jumpTo}`);
            pc = jumpTo; continue;
          }
          pc++; continue;
        }
        if (op === 'IsUnitAliveCount') {
          const side = iv[0], cnt = iv[1], jumpTo = iv[2];
          const list = side === 1 ? (battleCtx.party || []) : (battleCtx.enemies || []);
          const alive = list.filter((x) => x.hp > 0).length;
          if (cmpOp(alive, sv[0] || '＝', cnt) && jumpTo > pc && jumpTo < mns.length) {
            pc = jumpTo; continue;
          }
          pc++; continue;
        }
        if (op === 'IsVariableComparison') {
          const idx = iv[0] || 0, cmpVal = iv[1] || 0, jumpTo = iv[2] || iv[1] || 0;
          const ok = cmpOp(this.vars[idx] || 0, sv[0] || '≧', cmpVal);
          if (ok && jumpTo > pc && jumpTo < mns.length) { pc = jumpTo; continue; }
          pc++; continue;
        }
        if (op === 'DamagedJump' || op === 'IsRecevieAttackByHit') {
          const jumpTo = iv[0] || 0;
          if (this.lastDamaged && jumpTo > pc && jumpTo < mns.length) {
            this.trace.push(`[${pc}] ${op}=true -> ${jumpTo}`);
            pc = jumpTo; continue;
          }
          pc++; continue;
        }
        if (op === 'IsCheckReceiveCommand' || op === 'IsReceiveCommand' || op === 'IsRecevieAbility') {
          const abId = iv[0], jumpTo = iv[1];
          if (this.lastRecvAbilityId === abId && jumpTo > pc && jumpTo < mns.length) {
            pc = jumpTo; continue;
          }
          pc++; continue;
        }
        if (op === 'IsReverseAttribute') {
          const attr = iv[0], jumpTo = iv[1];
          if (this.lastRecvAttrId === attr && jumpTo > pc && jumpTo < mns.length) {
            pc = jumpTo; continue;
          }
          pc++; continue;
        }
        if (op === 'IsTimerJump') {
          const sec = rv[0] || 20, jumpTo = iv[0] || 0;
          if (this.elapsedSec >= sec && jumpTo > pc && jumpTo < mns.length) {
            pc = jumpTo; continue;
          }
          pc++; continue;
        }

        // --- Action Table Entries ---
        if (op === 'Act' || op === 'ActForTarget') {
          tables.normal.push({ op, pc, iv, rv, sv });
        } else if (op === 'LoopAct') {
          tables.normal.push({ op, pc, iv, rv, sv });
        } else if (op === 'FirstAttackAct' || op === 'FirstLoopAttackAct') {
          tables.firstActs.push({ op, pc, iv, rv, sv });
        } else if (op === 'FinalAttackAct' || op === 'FinalLoopAttackAct') {
          tables.finalActs.push({ op, pc, iv, rv, sv });
        } else if (op === 'TimerAttackAct') {
          tables.timerActs.push({ op, pc, iv, rv, sv });
        } else if (op.includes('CounterAct')) {
          tables.counters.push({ op, pc, iv, rv, sv });
        }

        pc++;
      }

      this.activeTables = tables;
      return tables;
    }

    /**
     * Pick the next normal turn ability for this monster.
     */
    selectNormalAction(battleCtx, rng) {
      const tables = this.evaluateTables(battleCtx);
      this.turnCount++;

      // FirstAttackAct on turn 1
      if (!this.firstActDone && tables.firstActs.length > 0) {
        this.firstActDone = true;
        const fa = tables.firstActs[0];
        const picked = pickWeighted(fa.iv, fa.rv, fa.sv, 0, rng);
        if (picked && picked.aid !== 696) {
          this.trace.push(`→ FirstAttackAct: ability#${picked.aid}`);
          return { abilityId: picked.aid, msgKey: picked.msg || tables.msgs[0] || '', trace: [...this.trace] };
        }
      }

      // Normal table (Act / LoopAct / ActForTarget)
      if (tables.normal.length > 0) {
        const entry = tables.normal[Math.min(tables.normal.length - 1, (this.turnCount - 1) % tables.normal.length)];
        if (entry.op === 'LoopAct') {
          const valid = entry.iv.filter((x) => x > 0);
          if (valid.length > 0) {
            const li = this.loopIndices.get(entry.pc) || 0;
            const aid = valid[li % valid.length];
            this.loopIndices.set(entry.pc, li + 1);
            this.trace.push(`→ LoopAct[${li % valid.length}]: ability#${aid}`);
            return { abilityId: aid === 696 ? 1 : aid, msgKey: (entry.sv && entry.sv[0]) || tables.msgs[0] || '', trace: [...this.trace] };
          }
        }
        if (entry.op === 'ActForTarget') {
          const aid = entry.iv[2] || 1;
          this.trace.push(`→ ActForTarget: ability#${aid}`);
          return { abilityId: aid === 696 ? 1 : aid, msgKey: (entry.sv && entry.sv[0]) || '', trace: [...this.trace] };
        }
        const picked = pickWeighted(entry.iv, entry.rv, entry.sv, 0, rng);
        if (picked) {
          // 696 = Nothing/Wait in FF6 PR; convert to normal Attack(1) if alone so battle stays dynamic
          const aid = picked.aid === 696 ? 1 : picked.aid;
          this.trace.push(`→ Act: ability#${aid}`);
          return { abilityId: aid, msgKey: picked.msg || tables.msgs[0] || '', trace: [...this.trace] };
        }
      }

      this.trace.push('→ 기본 공격(ability#1)');
      return { abilityId: 1, msgKey: '', trace: [...this.trace] };
    }

    /**
     * Evaluate counterattack triggers when monster is hit!
     * Returns null if no counter triggers (or if 696 = NoAction was rolled!).
     */
    selectCounterAction(hitCtx, battleCtx, rng) {
      this.recordHit(hitCtx);
      const tables = this.evaluateTables(battleCtx);
      if (!tables.counters.length) return null;

      for (const c of tables.counters) {
        let matched = false;
        let startIdx = 0;
        if (c.op === 'CounterAct' || c.op === 'CounterActAll' || c.op === 'CounterActRandom' ||
            c.op === 'DamagedCounterAct' || c.op === 'CounterPlayerAct' || c.op === 'CounterActByHit') {
          matched = (c.op === 'DamagedCounterAct') ? (hitCtx.damage > 0) : true;
          startIdx = 0;
        } else if (c.op === 'CounterActReceiveCommand') {
          matched = (hitCtx.commandType === c.iv[0]) || (c.iv[0] === 4 && hitCtx.abilityId === 1);
          startIdx = 1;
        } else if (c.op === 'CounterActByAbility') {
          matched = (hitCtx.abilityId === c.iv[0]);
          startIdx = 1;
        } else if (c.op === 'CounterActAttribute' || c.op === 'CounterActAttributeMultiAbility') {
          matched = (hitCtx.attrId > 0 && hitCtx.attrId === c.iv[0]);
          startIdx = 1;
        }
        if (!matched) continue;

        // For startIdx=1 (e.g. CounterActReceiveCommand: iv=[cmdType, ab1, ab2], rv=[p1, p2]), align rv!
        const ivSlice = c.iv.slice(startIdx);
        const rvSlice = c.rv.length >= ivSlice.length ? c.rv.slice(0, ivSlice.length) : c.rv;
        const picked = pickWeighted(ivSlice, rvSlice, c.sv, 0, rng);
        if (picked && picked.aid > 0 && picked.aid !== 696) {
          this.trace.push(`→ ${c.op} 반격 발동: ability#${picked.aid}`);
          return { abilityId: picked.aid, msgKey: picked.msg || '', isCounter: true, trace: [...this.trace] };
        }
      }
      return null;
    }

    /**
     * Evaluate FinalAttackAct when monster HP reaches 0!
     */
    selectFinalAttack(battleCtx, rng) {
      const tables = this.evaluateTables(battleCtx);
      if (!tables.finalActs.length) return null;
      const fa = tables.finalActs[0];
      const picked = pickWeighted(fa.iv, fa.rv, fa.sv, 0, rng);
      if (picked && picked.aid > 0 && picked.aid !== 696) {
        this.trace.push(`→ FinalAttackAct 발동: ability#${picked.aid}`);
        return { abilityId: picked.aid, msgKey: picked.msg || '', isFinal: true, trace: [...this.trace] };
      }
      return null;
    }
  }

  return {
    loadScript,
    registerScript,
    MonsterAiInstance,
  };
}));
