import { MOTION_HZ, MOTION_CLIPS, MOTION_SCENARIOS, FEINT_WINDOW_TICKS, sampleMotion } from './motion.js';
import { FX_SCENARIOS, createPresentation, clearPresentation, cancelPresentation, cuePresentation, advancePresentation } from './presentation.js';

/**
 * Street Hoop — deterministic, dependency-free basketball simulation.
 * World coordinates are independent of the 320 × 224 renderer.
 * Ratings are balancing references, not extracted ROM data.
 */

export const COURT = Object.freeze({
  width: 960,
  height: 400,
  hoops: [{ x: 60, y: 200, z: 94 }, { x: 900, y: 200, z: 94 }],
  threePointRadius: 286,
  shotClock: 24,
});

const team = (id, name, label, flag, jersey, trim, shorts, dunk, shot, speed, defense) => ({
  id, name, label, flag,
  colors: { jersey, trim, shorts },
  stats: { dunk, shot, speed, defense },
});

export const TEAMS = Object.freeze([
  team('KOR', 'KOREA', '대한민국', '🇰🇷', '#2c75d3', '#5fb6ff', '#4f49b6', 7, 3, 6, 2),
  team('USA', 'U.S.A.', '미국', '🇺🇸', '#b041ff', '#ffd900', '#ff0000', 8, 1, 5, 4),
  team('JPN', 'JAPAN', '일본', '🇯🇵', '#ffffff', '#d3d3d3', '#ff0000', 5, 4, 4, 5),
  team('CHN', 'CHINA', '중국', '🇨🇳', '#c92540', '#ffd04f', '#8c243a', 3, 7, 3, 5),
  team('TWN', 'TAIWAN', '대만', '🇹🇼', '#00ea00', '#ffdc00', '#6a6a73', 2, 8, 4, 4),
  team('FRA', 'FRANCE', '프랑스', '🇫🇷', '#2c75d3', '#ffffff', '#ff0000', 4, 7, 5, 2),
  team('GER', 'GERMANY', '독일', '🇩🇪', '#ff2300', '#494949', '#737373', 6, 2, 2, 8),
  team('ITA', 'ITALY', '이탈리아', '🇮🇹', '#004900', '#002c00', '#ff0800', 5, 4, 5, 4),
  team('ESP', 'SPAIN', '스페인', '🇪🇸', '#ffd900', '#ff6700', '#ff0000', 4, 5, 4, 5),
  team('ENG', 'ENGLAND', '영국', '🇬🇧', '#4f4f4f', '#000000', '#8a75ff', 6, 3, 4, 5),
]);

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mix = (a, b, t) => a + (b - a) * t;
const makeStats = () => Object.fromEntries(
  ['shots', 'made', 'threes', 'dunks', 'steals', 'blocks', 'rebounds', 'passes', 'turnovers', 'possessions']
    .map(key => [key, [0, 0]])
);
const normalizeTeam = id => TEAMS.find(t => t.id === id)?.id || 'KOR';
const difficultyValue = value => ({ easy: 0.72, normal: 0.92, hard: 1.09, expert: 1.2 }[value] || 0.92);

export class GameEngine {
  constructor(options = {}) {
    this.config = {
      home: 'KOR', away: 'USA', duration: 120, difficulty: 'normal', seed: 42,
      autoPlay: false, aiFreeze: false, perfectShots: false, infiniteSuper: false,
      freeClock: false,
      ...options,
    };
    this.reset();
  }

  random() {
    // Mulberry32, with all randomness contained in the simulation.
    let value = this.rng += 0x6d2b79f5;
    value = Math.imul(value ^ value >>> 15, value | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  }

  reset(options = {}) {
    Object.assign(this.config, options);
    this.config.home = normalizeTeam(this.config.home);
    this.config.away = normalizeTeam(this.config.away);
    this.config.duration = clamp(Number(this.config.duration) || 120, 15, 600);
    this.rng = (Number(this.config.seed) || 42) >>> 0;
    this.eventSequence = 0;
    this.controlCooldown = 0;
    this.pendingPeriodEnd = false;
    this.state = {
      mode: 'demo', phase: 'live', paused: false, phaseTimer: 0,
      time: this.config.duration, half: 1, periodDuration: this.config.duration,
      shotClock: COURT.shotClock, scores: [0, 0], super: [this.config.infiniteSuper ? 4 : 0, 0],
      teams: [this.config.home, this.config.away],
      players: [], controlledId: 'p0-0', possessionTeam: 0,
      attackDirection: [1, -1],
      ball: { x: 400, y: 235, z: 42, vx: 0, vy: 0, vz: 0, ownerId: null, mode: 'held', t: 0 },
      message: '', messageTimer: 0, events: [], stats: makeStats(),
      elapsed: 0, tick: 0, lastShot: null, lastAction: 'READY', impactFlash: 0, rehearsal: null,
      presentation: createPresentation(),
    };
    for (let t = 0; t < 2; t++) {
      for (let i = 0; i < 3; i++) {
        this.state.players.push({
          id: `p${t}-${i}`, team: t, index: i, number: [4, 8, 12][i],
          x: t === 0 ? 340 + i * 45 : 640 + i * 25,
          y: [240, 110, 315][i], z: 0, vx: 0, vy: 0,
          facing: t === 0 ? 1 : -1, action: 'idle', animTime: i * 0.3,
          actionTimer: 0, actionDuration: 0, cooldown: 0,
          holdTime: 0, hasBall: false, aiTimer: 0.5 + i * 0.23,
          motionClip: 'idle', motionTicks: 0, motion: sampleMotion('idle'), motionEvent: '',
          direction: t === 0 ? 2 : 6, pendingAction: null, aHeld: false,
        });
      }
    }
    this._giveBall(this.state.players[0], true);
    return this.state;
  }

  start(options) {
    this.reset(options || {});
    this.state.mode = 'playing';
    this.state.phase = 'tipoff';
    this.state.phaseTimer = 1.55;
    this._message('READY?', 1.55);
    this._event('start', '경기 시작');
    return this.state;
  }

  togglePause() {
    this.state.paused = !this.state.paused;
    return this.state.paused;
  }

  update(dt = 1 / 60, input = {}) {
    if (this.state.paused || this.state.mode === 'finished' || this.state.mode === 'halftime') return this.state;
    let remaining = clamp(Number(dt) || 0, 0, 0.25);
    let first = true;
    while (remaining > 0.000001) {
      const h = Math.min(remaining, 1 / 60);
      this._advance(h, first ? input : { ...input, a: false, b: false, aReleased: false, bReleased: false, super: false, switch: false });
      first = false;
      remaining -= h;
      if (this.state.paused || this.state.mode === 'halftime' || this.state.mode === 'finished') break;
    }
    return this.state;
  }

  step(input = {}) {
    if (this.state.mode !== 'finished' && this.state.mode !== 'halftime') this._advance(1 / 60, input);
    return this.state;
  }

  snapshot() {
    return JSON.parse(JSON.stringify({ ...this.state, config: this.config, rng: this.rng >>> 0 }));
  }

  teamInfo(t) { return TEAMS.find(v => v.id === this.state.teams[t]); }
  player(id) { return this.state.players.find(p => p.id === id); }
  hoop(t) { return COURT.hoops[this.state.attackDirection[t] === 1 ? 1 : 0]; }
  owner() { return this.player(this.state.ball.ownerId); }

  _event(type, text, extra = {}) {
    this.state.events.push({ id: ++this.eventSequence, type, text, time: this.state.elapsed, ...extra });
    if (this.state.events.length > 80) this.state.events.splice(0, this.state.events.length - 80);
    this.state.lastAction = text;
    const s = this.state;
    if (type === 'rim') {
      cuePresentation(s, 'net', { team:extra.team, kind:'dunk', totalTicks:40 });
      cuePresentation(s, 'impact', { team:extra.team, delayTicks:extra.special ? 0 : 4, totalTicks:extra.special ? 4 : 8 });
    } else if (type === 'score') {
      cuePresentation(s, 'score', { team:extra.team, before:[...extra.before], after:[...s.scores], points:extra.points, special:extra.special });
      if (extra.kind !== 'dunk') cuePresentation(s, 'net', { team:extra.team, kind:'shot' });
      if (!extra.special) cuePresentation(s, 'gauge', { team:extra.team, value:s.super[extra.team] });
    } else if (type === 'super') {
      cuePresentation(s, 'super', { team:extra.team, totalTicks:Math.max(1,Math.ceil((s.ball.duration || .8) * MOTION_HZ)) });
    } else if (type === 'miss') cuePresentation(s, 'net', { team:extra.team, kind:'miss', totalTicks:18 });
  }

  _message(text, seconds = 1.2) {
    this.state.message = text;
    this.state.messageTimer = seconds;
  }

  _action(p, action, duration, clipName = action) {
    const clip = MOTION_CLIPS[clipName] || MOTION_CLIPS.idle;
    p.action = action;
    p.actionDuration = clip.totalTicks / MOTION_HZ;
    p.actionTimer = p.actionDuration;
    p.animTime = 0;
    p.motionClip = clip.id; p.motionTicks = 0; p.motionEvent = '';
    p.motionStartZ = p.z || 0;
    p.pendingAction = null;
    p.motion = { ...sampleMotion(clip.id), direction: p.direction, facing: p.facing };
  }

  _cancelMotion(p) {
    p.pendingAction = null; p.actionTimer = 0; p.actionDuration = 0; p.z = 0;
    p.action = 'idle'; p.motionClip = 'idle'; p.motionTicks = 0;
    p.motion = { ...sampleMotion('idle'), direction: p.direction, facing: p.facing };
    delete p.dunkFrom; delete p.dunkTo; delete p.airPassZ;
  }

  _publishMotion(p) {
    p.motion = { ...sampleMotion(p.motionClip, p.motionTicks), direction: p.direction, facing: p.facing };
  }

  _advanceMotion(p, dt) {
    const previous = p.motionTicks || 0;
    p.motionTicks = previous + dt * MOTION_HZ;
    if (p.actionTimer > 0) {
      const clip = MOTION_CLIPS[p.motionClip];
      p.actionTimer = Math.max(0, (clip.totalTicks - p.motionTicks) / MOTION_HZ);
      p.animTime = p.motionTicks / MOTION_HZ;
      this._actionHeight(p);
      this._publishMotion(p);
      for (const event of clip.events) {
        if (previous < event.tick && p.motionTicks >= event.tick) {
          p.motionEvent = event.name;
          if (event.name === 'release' && p.pendingAction) {
            const pending = p.pendingAction;
            const untilEvent = Math.max(0, (event.tick - previous) / MOTION_HZ);
            if (!this.config.freeClock && !this.state.rehearsal?.active && (this.state.time < untilEvent || this.state.shotClock < untilEvent)) {
              p.pendingAction = null;
            } else if (pending.type === 'shot') this._releaseShot(p);
            else if (pending.type === 'pass') this._releasePass(p);
          }
          if (event.name === 'contact' && p.action === 'steal') this._stealContact(p);
        }
      }
      if (p.actionTimer <= 0) {
        p.pendingAction = null; p.action = 'idle'; p.z = 0;
        p.motionClip = 'idle'; p.motionTicks = 0; delete p.airPassZ;
      }
    }
    this._publishMotion(p);
  }

  _actionHeight(p) {
    const c = MOTION_CLIPS[p.motionClip], tick = p.motionTicks;
    const takeoff = c.events.find(e => e.name === 'takeoff')?.tick ?? 0;
    const landing = c.events.find(e => e.name === 'land')?.tick ?? c.totalTicks;
    if (p.action === 'dunk') {
      const release = c.events.find(e => e.name === 'release')?.tick ?? 24;
      let fallStart = 0, riseEnd = takeoff;
      for (const f of c.frames) { if (f.phase === 'fall') break; fallStart += f.hold; }
      for (const f of c.frames) { if (f.phase === 'carry' || f.phase === 'fake') break; riseEnd += f.phase === 'rise' ? f.hold : 0; }
      const peak = p.motionClip === 'super-dunk' ? 145 : 98;
      if (tick < takeoff) p.z = p.motionStartZ || 0;
      else if (tick < riseEnd) p.z = Math.max(p.motionStartZ || 0, Math.sin(clamp((tick - takeoff) / Math.max(1, riseEnd - takeoff), 0, 1) * Math.PI / 2) * peak);
      else if (tick < fallStart) p.z = peak;
      else p.z = peak * (1 - clamp((tick - fallStart) / Math.max(1, landing - fallStart), 0, 1));
      if (p.dunkFrom && p.dunkTo) {
        const u = clamp((tick - takeoff) / Math.max(1, release - takeoff), 0, 1);
        p.x = mix(p.dunkFrom.x, p.dunkTo.x, u);
        p.y = mix(p.dunkFrom.y, p.dunkTo.y, u) + (p.motionClip === 'dunk-fake' ? Math.sin(u * Math.PI) * 28 : 0);
      }
    } else if (['shoot', 'block', 'rebound'].includes(p.action)) {
      const u = clamp((tick - takeoff) / Math.max(1, landing - takeoff), 0, 1);
      p.z = Math.sin(u * Math.PI) * (p.action === 'shoot' ? 44 : 76);
    } else if (p.action === 'pass' && p.airPassZ) {
      p.z = p.airPassZ * Math.max(0, 1 - tick / c.totalTicks);
    } else if (p.action !== 'catch') p.z = 0;
  }

  _locomotion(p, dt) {
    if (p.actionTimer > 0) { this._publishMotion(p); return; }
    const moving = Math.hypot(p.vx, p.vy) > 8;
    const name = p.hasBall ? 'dribble' : moving ? 'run' : p.team !== this.state.possessionTeam ? 'guard' : 'idle';
    if (p.motionClip !== name) { p.motionClip = name; p.motionTicks = 0; }
    // Keep discrete frame holds; movement changes clip cadence, never warps a sprite.
    this._publishMotion(p);
  }

  _clearBallFlight() {
    cancelPresentation(this.state,'super');
    // These fields belong to one flight only. In particular a canceled lob must
    // never turn a later ordinary rebound into an automatic alley-oop catch.
    for(const key of ['lob','lastShotTeam','targetId','shooterId','from','to','duration',
      'team','points','kind','willScore','releaseFoot','releasePose','releaseFacing',
      'rimFlashDelay','rimFlashed'])delete this.state.ball[key];
  }

  _giveBall(p, resetClock = false) {
    if (!p) return;
    const previousTeam = this.state.possessionTeam;
    for (const other of this.state.players) {
      if (other.hasBall && other.id !== p.id) other.pendingAction = null;
      other.hasBall = other.id === p.id;
    }
    this._clearBallFlight();
    Object.assign(this.state.ball, {
      ownerId: p.id, mode: 'held', x: p.x + p.facing * 15, y: p.y,
      z: 35, vx: 0, vy: 0, vz: 0, t: 0, super: false,
    });
    p.holdTime = 0;
    this.state.possessionTeam = p.team;
    if (resetClock || previousTeam !== p.team) {
      this.state.shotClock = COURT.shotClock;
      this.state.stats.possessions[p.team]++;
    }
    if (p.team === 0) this.state.controlledId = p.id;
    else this._selectDefender(true);
  }

  _selectDefender(force = false) {
    if (this.state.possessionTeam === 0 && this.owner()) return;
    const current = this.player(this.state.controlledId);
    if (!force && (this.controlCooldown > 0 || current?.actionTimer > 0.08)) return;
    const target = this.owner() || this.state.ball;
    const nearest = this.state.players.filter(p => p.team === 0)
      .sort((a, b) => distance(a, target) - distance(b, target))[0];
    if (nearest) this.state.controlledId = nearest.id;
    this.controlCooldown = 0.75;
  }

  _advance(dt, input) {
    const s = this.state;
    if (s.rehearsal?.active) input = this._rehearsalInput(dt);
    if (this.config.infiniteSuper && !s.rehearsal?.effectId) s.super[0] = 4;
    s.elapsed += dt; s.tick++;
    this.controlCooldown -= dt;
    advancePresentation(s, dt);
    s.messageTimer = Math.max(0, s.messageTimer - dt);
    if (s.messageTimer === 0) s.message = '';
    const human = s.rehearsal?.active || (s.mode !== 'demo' && !this.config.autoPlay);
    const beforeControlled = this.player(s.controlledId);
    if (human && beforeControlled && typeof input.aHeld === 'boolean') beforeControlled.aHeld = input.aHeld;
    if (human && beforeControlled?.pendingAction?.manual && !beforeControlled.pendingAction.committed) {
      const p = beforeControlled;
      if ((input.aReleased || input.aHeld === false) && p.motionTicks < FEINT_WINDOW_TICKS) this._feint(p);
      else if (p.motionTicks >= FEINT_WINDOW_TICKS) p.pendingAction.committed = true;
    }
    for (const p of s.players) {
      if(human && p.team===0 && p.id!==beforeControlled?.id)p.aHeld=false;
      p.animTime += dt; p.cooldown = Math.max(0, p.cooldown - dt); p.aiTimer -= dt;
      this._advanceMotion(p, dt);
    }
    if (s.phase !== 'live') {
      s.phaseTimer -= dt;
      if (s.phase === 'celebration') s.ball.z = Math.max(0, s.ball.z - 85 * dt);
      if (s.phaseTimer <= 0) {
        if (this.pendingPeriodEnd) { this._finishPeriod(); return; }
        if (s.phase === 'celebration') this._beginInbound(s.possessionTeam);
        else { s.phase = 'live'; this._message('GO!', 0.6); }
      }
      this._syncHeldBall();
      return;
    }
    if (this.owner()) this.owner().holdTime += dt;
    this._selectDefender();
    const controlled = this.player(s.controlledId);
    if (human && controlled) {
      if (typeof input.aHeld === 'boolean') controlled.aHeld = input.aHeld;
      if (input.switch) this.command('switchPlayer');
      const chord = (input.a && (input.b || input.bHeld)) || (input.b && input.aHeld);
      if (chord && this.owner()?.id === controlled.id && controlled.action !== 'dunk') this._alleyOop(controlled, input);
      else {
        if (input.a || input.super) {
          if (this.owner()?.id === controlled.id) {
            if (controlled.action === 'dunk' && controlled.pendingAction?.committed) this._dunkFake(controlled);
            else {
              const again = controlled.action === 'feint';
              if (again) { this._cancelMotion(controlled); controlled.cooldown = 0; }
              this._shoot(controlled, !!input.super, { ...input, auto: again });
              if (controlled.pendingAction?.manual && (input.aReleased || input.aHeld === false)) this._feint(controlled);
            }
          } else this._block(controlled);
        }
        if (input.b) {
          if (this.owner()?.id === controlled.id) this._pass(controlled, input);
          else this._steal(controlled);
        }
      }
    }
    for (const p of s.players) {
      if (human && p.id === s.controlledId) {
        const dx = Number(input.x) || 0, dy = Number(input.y) || 0, length = Math.max(1, Math.hypot(dx, dy));
        this._move(p, dx / length, dy / length, dt);
      } else if (!this.config.aiFreeze && !s.rehearsal?.active) this._ai(p, dt);
      else { p.vx = 0; p.vy = 0; if (!p.actionTimer) p.action = 'idle'; }
      this._locomotion(p, dt);
    }
    this._separatePlayers();
    this._syncHeldBall();
    this._checkHeldDunkBlock();
    this._updateBall(dt);
    if (this.state !== s || s.mode === 'halftime' || s.mode === 'finished') return;
    if (!this.config.freeClock && !s.rehearsal?.active) {
      s.time = Math.max(0, s.time - dt);
      if (s.time <= 0) {
        if (['shot','dunked'].includes(s.ball.mode) || s.phase === 'celebration') this.pendingPeriodEnd = true;
        else { this._finishPeriod(); return; }
      }
    }
    if (s.phase === 'live' && !this.config.freeClock && !s.rehearsal?.active) {
      s.shotClock = Math.max(0, s.shotClock - dt);
      if (s.shotClock <= 0 && !['shot','dunked'].includes(s.ball.mode)) this._turnover(1 - s.possessionTeam, '24 SECOND VIOLATION', '24초 공격 제한 위반');
    }
    this._syncHeldBall();
  }

  _move(p, dx, dy, dt) {
    if (p.action === 'dunk' || p.action === 'stunned') { p.vx = 0; p.vy = 0; return; }
    let speed = 144 + this.teamInfo(p.team).stats.speed * 7;
    if (p.team === 1 && this.state.mode !== 'demo') speed *= difficultyValue(this.config.difficulty);
    if (p.hasBall) speed *= 0.93;
    if (p.actionTimer > 0) speed *= ['block','rebound'].includes(p.action) ? 0.26 : ['catch','land'].includes(p.action) ? 0.4 : 0;
    p.vx = dx * speed;
    p.vy = dy * speed;
    p.x = clamp(p.x + p.vx * dt, 18, COURT.width - 18);
    p.y = clamp(p.y + p.vy * dt, 24, COURT.height - 24);
    if (!p.actionTimer && Math.hypot(dx,dy) > 0.08) {
      p.direction = (Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) + 8) % 8;
      if (Math.abs(dx) > 0.08) p.facing = dx > 0 ? 1 : -1;
    }
    if (!p.actionTimer) p.action = Math.hypot(dx, dy) > 0.08 ? 'run' : 'idle';
  }

  _moveTowards(p, target, dt, stop = 10) {
    const dx = target.x - p.x, dy = target.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d < stop) this._move(p, 0, 0, dt);
    else this._move(p, dx / d, dy / d, dt);
  }

  _ai(p, dt) {
    if (p.actionTimer > 0.08 && ['shoot', 'dunk', 'stunned', 'block', 'steal', 'pass', 'feint', 'catch', 'rebound', 'land'].includes(p.action)) {
      this._move(p, 0, 0, dt);
      return;
    }
    const s = this.state;
    const owner = this.owner();
    const hoop = this.hoop(p.team);
    const direction = s.attackDirection[p.team];
    if (owner?.id === p.id) {
      const stats = this.teamInfo(p.team).stats;
      const range = distance(p, hoop);
      const defenders = s.players.filter(o => o.team !== p.team);
      const nearest = Math.min(...defenders.map(o => distance(o, p)));
      const shootingTeam = stats.shot >= 6;
      const preferred = shootingTeam ? 304 : (stats.dunk >= 6 ? 86 : 182);
      let target = { x: hoop.x - direction * preferred, y: 200 + Math.sin(s.elapsed * 0.9 + p.index) * 46 };
      if (range < preferred - 35) target = { x: p.x, y: 200 };
      if (nearest < 52) target.y = 200 + (p.index % 2 ? -62 : 62);
      this._moveTowards(p, target, dt, 14);
      if (p.aiTimer <= 0 && p.cooldown <= 0) {
        p.aiTimer = 0.3 + this.random() * 0.45;
        const urgent = s.shotClock < 3.3;
        const favorable = range < 128 || (shootingTeam && range > 285 && range < 355) || (range < 255 && nearest > 75);
        if ((p.holdTime > 0.65 && favorable) || urgent || (p.holdTime > 2.1 && range < 330)) {
          this._shoot(p);
        } else if (p.holdTime > 1.05 && nearest < 90 && this.random() < 0.20) {
          this._pass(p);
        }
      }
    } else if (owner?.team === p.team) {
      const spread = [-108, 0, 110][p.index];
      let tx = owner.x + direction * (p.index === 1 ? 135 : 85);
      tx = clamp(tx, 130, 830);
      const ty = clamp(200 + spread + Math.sin(s.elapsed * 0.8 + p.index * 2) * 21, 55, 345);
      this._moveTowards(p, { x: tx, y: ty }, dt, 18);
    } else if (owner) {
      const defenders = s.players.filter(o => o.team === p.team);
      const chaser = [...defenders].sort((a, b) => distance(a, owner) - distance(b, owner))[0];
      let target;
      if (chaser.id === p.id) target = { x: owner.x + s.attackDirection[owner.team] * 34, y: owner.y };
      else {
        const mark = s.players.find(o => o.team !== p.team && o.index === p.index && o.id !== owner.id)
          || s.players.find(o => o.team !== p.team && o.id !== owner.id);
        target = { x: mark.x + s.attackDirection[owner.team] * 40, y: mix(mark.y, 200, 0.18) };
      }
      this._moveTowards(p, target, dt, 16);
      if (p.aiTimer <= 0) {
        p.aiTimer = 0.4 + this.random() * 0.55;
        const d = distance(p, owner);
        const aggression = p.team === 1 ? difficultyValue(this.config.difficulty) : 0.8;
        if (d < 64 && p.cooldown <= 0 && this.random() < 0.19 * aggression) this._steal(p);
      }
    } else {
      const b = s.ball;
      const target = b.mode === 'shot' ? b.to || b : b;
      const dx = (p.index - 1) * 31;
      this._moveTowards(p, { x: target.x + dx, y: target.y + (p.index - 1) * 22 }, dt, 18);
      const nearestDefender = s.players.filter(o => o.team === p.team)
        .sort((a, c) => distance(a, b) - distance(c, b))[0];
      if (b.mode === 'pass' && b.team !== p.team && distance(p,b)<75 && p.cooldown<=0) this._steal(p);
      if (b.mode === 'shot' && b.team !== p.team && !b.super && nearestDefender.id === p.id
        && distance(p, b) < 92 && b.t > 0.16 && b.t < b.duration * 0.7 && p.cooldown <= 0) {
        if (this.random() < dt * 1.8 * difficultyValue(this.config.difficulty)) this._block(p);
      }
    }
  }

  _separatePlayers() {
    const players = this.state.players;
    for (let i = 0; i < players.length; i++) {
      for (let j = i + 1; j < players.length; j++) {
        const a = players[i], b = players[j];
        if (a.z > 20 || b.z > 20) continue;
        let dx = a.x - b.x, dy = a.y - b.y;
        let d = Math.hypot(dx, dy);
        const minimum = a.team === b.team ? 29 : 25;
        if (d >= minimum) continue;
        if (d < 0.01) { dx = i % 2 ? 1 : -1; dy = 0.5; d = Math.hypot(dx, dy); }
        const push = (minimum - d) * 0.23;
        a.x = clamp(a.x + dx / d * push, 18, 942);
        a.y = clamp(a.y + dy / d * push, 24, 376);
        b.x = clamp(b.x - dx / d * push, 18, 942);
        b.y = clamp(b.y - dy / d * push, 24, 376);
      }
    }
  }

  _shoot(p, requestedSuper = false, input = {}) {
    if (this.state.phase !== 'live' || this.owner()?.id !== p.id || p.cooldown > 0 || p.actionTimer > 0.001) return false;
    const s = this.state, hoop = this.hoop(p.team), range = distance(p, hoop);
    const isSuper = s.super[p.team] >= 4 || (p.team === 0 && this.config.infiniteSuper && !s.rehearsal?.effectId);
    if (requestedSuper && !isSuper) this._event('info', '슈퍼샷 게이지를 먼저 채우세요.', { team: p.team });
    // Browser input supplies press/held/release edges. Legacy {a:true} and AI calls
    // commit automatically; only explicit short human taps select the documented feint.
    const explicit = typeof input.aHeld === 'boolean' && !input.auto;
    const approach = (Number(input.x) || 0) * s.attackDirection[p.team] > 0.2 || p.vx * s.attackDirection[p.team] > 18;
    const dunk = isSuper ? range <= COURT.threePointRadius : !!input.forceDunk || (range < 145 && Math.abs(p.y - hoop.y) < 94 && (approach || !explicit));
    const clip = isSuper ? dunk ? 'super-dunk' : 'super-shot' : dunk ? 'dunk' : 'shoot';
    const releaseTick = MOTION_CLIPS[clip].events.find(e => e.name === 'release').tick;
    const startZ = p.z || 0;
    this._action(p, dunk ? 'dunk' : 'shoot', 0, clip);
    p.facing = s.attackDirection[p.team]; p.direction = p.facing > 0 ? 2 : 6;
    p.pendingAction = { type: 'shot', kind: dunk ? 'dunk' : 'shot', isSuper, range, points: dunk ? 2 : range > COURT.threePointRadius ? 3 : 2, manual: explicit, committed: !explicit, releaseTick, from: {x:p.x,y:p.y} };
    if (dunk) {
      p.dunkFrom = { x: p.x, y: p.y };
      p.dunkTo = { x: hoop.x - p.facing * 22, y: hoop.y + 7 };
    }
    if (input.rebound) { p.motionTicks = releaseTick - 10; p.motionStartZ = startZ; p.pendingAction.committed = true; p.pendingAction.manual = false; }
    this._publishMotion(p);
    this._event('gather', dunk ? '덩크 준비' : '슛 준비', { team: p.team, action: clip });
    return true;
  }

  _feint(p) {
    if (this.owner()?.id !== p.id) return false;
    this._action(p, 'feint', 0, 'feint'); p.cooldown = 0;
    this._event('feint', '슛 페인트', {team:p.team});
    return true;
  }

  _dunkFake(p) {
    if (p.pendingAction?.type !== 'shot' || p.pendingAction.kind !== 'dunk' || p.motionClip === 'dunk-fake' || !['rise','carry'].includes(p.motion?.phase)) return false;
    const pending = { ...p.pendingAction, manual: false, committed: true };
    this._action(p, 'dunk', 0, 'dunk-fake');
    p.pendingAction = { ...pending, releaseTick: MOTION_CLIPS['dunk-fake'].events.find(e => e.name === 'release').tick };
    p.dunkFrom = {x:p.x,y:p.y};
    this._event('dunkFake', '덩크 중 페이크', {team:p.team});
    return true;
  }

  _releaseShot(p) {
    const pending = p.pendingAction;
    if (!pending || pending.type !== 'shot' || this.owner()?.id !== p.id || this.state.phase !== 'live') { p.pendingAction = null; return false; }
    const s = this.state, hoop = this.hoop(p.team), dunk = pending.kind === 'dunk', isSuper = pending.isSuper;
    const range = pending.range, points = pending.points;
    const nearest = Math.min(...s.players.filter(o => o.team !== p.team).map(o => distance(o,p)));
    const stats = this.teamInfo(p.team).stats;
    let chance = dunk ? 0.88 + stats.dunk * .012 : .91 - range * .00118 + stats.shot * .023;
    chance -= clamp((92-nearest)/92,0,1) * (dunk ? .17 : .27);
    if (p.team === 1) chance += (difficultyValue(this.config.difficulty)-.92)*.2;
    chance = clamp(chance,.12,dunk?.97:.94);
    if (isSuper || (p.team===0 && this.config.perfectShots)) chance=1;
    let made=this.random()<chance;
    if (s.rehearsal?.effectId) made = s.rehearsal.effectId !== 'rim-miss';
    if (isSuper && !(p.team===0&&this.config.infiniteSuper&&!s.rehearsal?.effectId)) s.super[p.team]=0;
    // A normal dunk is already at the rim in its release pose. Keep only one
    // display tick of ball travel; super travel remains a separate estimated effect.
    const duration=dunk?(isSuper?.14:1/MOTION_HZ):clamp(.72+range/710,.85,1.55);
    const start = dunk ? {x:hoop.x-p.facing*16,y:hoop.y+2,z:hoop.z+12} : {x:p.x,y:p.y,z:p.z+70};
    this._clearBallFlight();
    Object.assign(s.ball,{mode:'shot',ownerId:null,...start,from:{...start},to:{...hoop},t:0,duration,team:p.team,shooterId:p.id,points,super:isSuper,kind:dunk?'dunk':'shot',willScore:made,vx:0,vy:0,vz:0});
    s.ball.releaseFoot={x:p.x,y:p.y,z:p.z};s.ball.releasePose=p.motion?.pose||'shoot';s.ball.releaseFacing=p.facing;
    p.hasBall=false; p.pendingAction=null; p.cooldown=Math.max(p.cooldown,p.actionTimer);
    s.stats.shots[p.team]++;
    s.lastShot={team:p.team,points,kind:dunk?'dunk':'shot',from:pending.from,chance,made:null,super:isSuper,releaseFoot:{x:p.x,y:p.y,z:p.z},releasePose:s.ball.releasePose,releaseFacing:p.facing};
    this._event(isSuper?'super':'shot',isSuper?'SUPER SHOT!':dunk?'덩크 릴리스':points+'점 슛',{team:p.team,points});
    if (isSuper) this._message('SUPER SHOT!',duration+.45);
    return true;
  }

  _pass(p, input = {}, lob = false) {
    const airCancel = p.action === 'dunk' && p.pendingAction?.type === 'shot';
    if (this.owner()?.id !== p.id || (!airCancel && (p.cooldown > 0 || p.actionTimer > .001))) return false;
    const teammates = this.state.players.filter(o => o.team === p.team && o.id !== p.id);
    const aim = Math.hypot(Number(input.x)||0,Number(input.y)||0), defenders = this.state.players.filter(o=>o.team!==p.team);
    const score = q => {
      if (lob) return -distance(q,this.hoop(p.team));
      const open=Math.min(...defenders.map(o=>distance(o,q))),advance=(q.x-p.x)*this.state.attackDirection[p.team];
      const directional=aim>.15?((q.x-p.x)*(input.x||0)+(q.y-p.y)*(input.y||0))/((distance(p,q)||1)*aim)*220:0;
      return open*.65+advance*.22+directional;
    };
    const target=teammates.sort((a,b)=>score(b)-score(a))[0];
    if(!target || (lob && distance(target,this.hoop(p.team))>175)) return lob ? this._pass(p,input,false) : false;
    const airZ=p.z||0;
    this._action(p,'pass',0,'pass'); p.airPassZ=airZ;
    p.pendingAction={type:'pass',targetId:target.id,lob,releaseTick:8,committed:true};
    if (airCancel) this._event('dunkPass','덩크 취소 / 공중 패스',{team:p.team});
    return true;
  }

  _alleyOop(p,input={}) {
    if (p.pendingAction?.type==='shot' && p.motionTicks<FEINT_WINDOW_TICKS) this._cancelMotion(p);
    return this._pass(p,input,true);
  }

  _releasePass(p) {
    const pending=p.pendingAction,target=this.player(pending?.targetId);
    if(!pending || !target || this.owner()?.id!==p.id) {p.pendingAction=null;return false;}
    this._clearBallFlight();
    Object.assign(this.state.ball,{mode:'pass',ownerId:null,from:{x:p.x,y:p.y,z:p.z+42},x:p.x,y:p.y,z:p.z+42,t:0,duration:clamp(distance(p,target)/(pending.lob?450:800),.20,pending.lob?.78:.62),targetId:target.id,team:p.team,super:false,lob:!!pending.lob});
    this.state.ball.releaseFoot={x:p.x,y:p.y,z:p.z};
    this.state.ball.releasePose=p.motion?.pose||'pass-release';
    this.state.ball.releaseFacing=p.facing;
    p.hasBall=false;p.pendingAction=null;p.cooldown=Math.max(p.actionTimer,.18);
    this.state.stats.passes[p.team]++;
    this._event(pending.lob?'alleyOop':'pass',pending.lob?'앨리웁 패스':'#'+p.number+' → #'+target.number+' 패스',{team:p.team});
    return true;
  }

  _block(p) {
    if(p.cooldown>0 || p.actionTimer>.001) return false;
    const rebound=this.state.ball.mode==='loose'||(this.state.ball.mode==='shot'&&this.state.ball.team===p.team);
    this._action(p,rebound?'rebound':'block',0,rebound?'rebound':'block');
    p.cooldown=p.actionDuration+.08;
    this._event('jump',rebound?'리바운드 점프':'점프 / 블록',{team:p.team});
    return true;
  }

  _steal(p) {
    if(p.cooldown>0||p.actionTimer>.001)return false;
    this._action(p,'steal',0,'steal');p.cooldown=.65;
    return true;
  }

  _stealContact(p) {
    const owner=this.owner();
    if(!owner||owner.team===p.team||owner.action==='dunk'||owner.z>25)return false;
    const d=distance(p,owner);
    const forward=(owner.x-p.x)*p.facing;
    if(d>75||forward< -18)return false;
    const chance=clamp(.35+this.teamInfo(p.team).stats.defense*.042-d*.003,.15,.72);
    if(this.random()<chance){
      this._action(owner,'stunned',0,'stunned');owner.cooldown=.65;
      this._giveBall(p,true);this.state.stats.steals[p.team]++;this.state.stats.turnovers[1-p.team]++;
      this._message('STEAL!',.72);this._event('steal','스틸 성공',{team:p.team});return true;
    }
    this._event('stealMiss','스틸 시도',{team:p.team});return false;
  }

  _catchBall(p,kind='catch') {
    const b=this.state.ball,wasRebound=b.lastShotTeam!==undefined,lob=!!b.lob;
    const airborne=p.z>10,putback=(lob || (wasRebound&&airborne&&p.aHeld))&&distance(p,this.hoop(p.team))<165;
    this._giveBall(p,this.state.possessionTeam!==p.team);
    if(wasRebound){this.state.stats.rebounds[p.team]++;this._event('rebound','리바운드',{team:p.team});}
    delete b.lastShotTeam;delete b.lob;
    if(putback){
      p.cooldown=0;p.actionTimer=0;
      this._shoot(p,false,{forceDunk:true,rebound:true,auto:true});
      this._event(lob?'alleyCatch':'reboundDunk',lob?'앨리웁 공중 캐치':'리바운드 덩크 연결',{team:p.team});
    }else{
      this._action(p,'catch',0,'catch');p.cooldown=p.actionDuration;
      this._event('catch',kind==='pass'?'#'+p.number+' 패스 수신':'공 캐치',{team:p.team});
    }
  }

  _checkHeldDunkBlock() {
    const s=this.state,owner=this.owner(),b=s.ball;
    if(!owner || owner.action!=='dunk' || !owner.pendingAction || owner.pendingAction.isSuper || (owner.team===0&&this.config.perfectShots))return;
    if(!['rise','carry'].includes(owner.motion?.phase))return;
    const blocker=s.players.find(p=>p.team!==owner.team&&p.action==='block'&&p.motion?.phase==='active'&&distance(p,b)<42&&Math.abs(b.z-(p.z+70))<38);
    if(!blocker)return;
    const pending=owner.pendingAction;
    s.stats.shots[owner.team]++;s.stats.blocks[blocker.team]++;
    s.lastShot={team:owner.team,points:2,kind:'dunk',from:pending.from,chance:0,made:false,super:false};
    this._action(owner,'stunned',0,'stunned');
    this._loose(b.x,b.y,b.z,s.attackDirection[blocker.team]*100,30,30);
    b.lastShotTeam=owner.team;
    this._event('block','덩크 블록',{team:blocker.team});
    this._message('BLOCK!',.8);
  }

  _syncHeldBall() {
    const owner=this.owner();if(!owner)return;
    const m=owner.motion||sampleMotion(owner.motionClip,owner.motionTicks);
    let z;
    if(owner.pendingAction || owner.actionTimer>0){
      z=owner.z+(['rise','apex','release','carry','hang','fake'].includes(m.phase)?78:['gather','plant','windup','catch','secure'].includes(m.phase)?49:42);
    }else{
      // The ball shares the dribble clip's exact cycle: hand -> floor -> hand.
      const u=(owner.motionTicks%MOTION_CLIPS.dribble.totalTicks)/MOTION_CLIPS.dribble.totalTicks;
      z=u<12/28?40+(4-40)*(u/(12/28)):4+(40-4)*((u-12/28)/(16/28));
    }
    Object.assign(this.state.ball,{x:owner.x+owner.facing*15,y:owner.y+6,z,vx:owner.vx,vy:owner.vy,attached:!!owner.pendingAction||owner.actionTimer>0});
  }

  _updateBall(dt) {
    const s = this.state, b = s.ball;
    if (b.mode === 'held') return;
    if (b.mode === 'dunked') {
      b.z = Math.max(0,b.z-dt*190);
      const shooter=this.player(b.shooterId);
      if(!shooter || shooter.motion?.phase==='land' || shooter.motion?.phase==='recover' || shooter.actionTimer<=0) this._score(b.team,b.points,'dunk',b.super);
      return;
    }
    if (b.mode === 'pass') {
      b.t += dt;
      const target = this.player(b.targetId);
      if (!target) { this._loose(b.x, b.y, b.z); return; }
      const u = clamp(b.t / b.duration, 0, 1);
      b.x = mix(b.from.x, target.x, u);
      b.y = mix(b.from.y, target.y, u);
      b.z = mix(b.from.z,b.lob?104:42,u) + Math.sin(u * Math.PI) * (b.lob?115:22);
      if(b.lob && u>.58 && target.actionTimer<=0){this._action(target,'rebound',0,'rebound');target.motionTicks=7;}
      if (!b.lob && u > 0.2 && u < 0.93) {
        const interceptor = s.players.find(p => p.team !== b.team && p.action === 'steal' && p.motion?.phase === 'active' && p.z < 28 && distance(p, b) < 28);
        if (interceptor && this.random() < dt * 2) {
          const oldTeam = b.team;
          this._giveBall(interceptor, true);
          s.stats.steals[interceptor.team]++;
          s.stats.turnovers[oldTeam]++;
          this._message('INTERCEPT!', 0.8);
          this._event('steal', '패스 가로채기', { team: interceptor.team });
          return;
        }
      }
      if (u >= 1) {
        this._catchBall(target,'pass');
      }
      return;
    }
    if (b.mode === 'shot') {
      b.t += dt;
      const u = clamp(b.t / b.duration, 0, 1);
      b.x = mix(b.from.x, b.to.x, u);
      b.y = mix(b.from.y, b.to.y, u);
      b.z = mix(b.from.z, b.to.z, u) + Math.sin(u * Math.PI) * (b.kind === 'dunk' ? 5 : 125);
      if (!b.super && !(b.team === 0 && this.config.perfectShots) && u > 0.07 && u < 0.92) {
        const blocker = s.players.find(p => p.team !== b.team && p.action === 'block' && p.motion?.phase === 'active' && p.z > 18
          && distance(p, b) < 38 && Math.abs(b.z - (p.z + 70)) < 34);
        if (blocker) {
          const shotTeam = b.team;
          s.stats.blocks[blocker.team]++;
          if (s.lastShot) s.lastShot.made = false;
          this._loose(b.x, b.y, b.z, this.state.attackDirection[blocker.team] * 115, 35 * (this.random() - 0.5), 35);
          s.ball.lastShotTeam = shotTeam;
          this._message('BLOCK!', 0.9);
          this._event('block', '블록 성공', { team: blocker.team });
          if (this.pendingPeriodEnd) this._finishPeriod();
          return;
        }
      }
      if (u >= 1) {
        if (b.willScore) {
          if(b.kind==='dunk'){
            b.mode='dunked';b.z=94;
            this._event('rim','림 접촉',{team:b.team,special:b.super});
          }
          else this._score(b.team,b.points,b.kind,b.super);
        }
        else {
          const shotTeam = b.team;
          if (s.lastShot) s.lastShot.made = false;
          this._loose(b.x + (this.random() - 0.5) * 45, b.y + (this.random() - 0.5) * 50, 85,
            (this.random() - 0.5) * 155, (this.random() - 0.5) * 100, 90);
          s.ball.lastShotTeam = shotTeam;
          s.shotClock = Math.max(s.shotClock, 14);
          this._event('miss', '슛 실패 · 리바운드', { team: shotTeam });
          if (this.pendingPeriodEnd) this._finishPeriod();
        }
      }
      return;
    }
    if (b.mode === 'loose') {
      b.t += dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vz -= 420 * dt;
      b.z += b.vz * dt;
      if (b.z < 0) { b.z = 0; b.vz = Math.abs(b.vz) * 0.55; b.vx *= 0.72; b.vy *= 0.72; }
      if (b.x < 20 || b.x > 940) { b.x = clamp(b.x, 20, 940); b.vx *= -0.6; }
      if (b.y < 24 || b.y > 376) { b.y = clamp(b.y, 24, 376); b.vy *= -0.6; }
      if (b.t > .18) {
        const catcher=s.players.filter(p=>p.action!=='stunned'&&distance(p,b)<38&&(
          (b.z<30&&p.z<10)||(p.motion?.phase==='active'&&['rebound','block'].includes(p.action)&&Math.abs(b.z-(p.z+60))<42)
        )).sort((a,c)=>distance(a,b)-distance(c,b))[0];
        if(catcher)this._catchBall(catcher,'rebound');
      }
    }
  }

  _loose(x, y, z, vx = 0, vy = 0, vz = 0) {
    for (const p of this.state.players) { p.hasBall = false; p.pendingAction = null; }
    this._clearBallFlight();
    Object.assign(this.state.ball, { mode: 'loose', ownerId: null, x, y, z, vx, vy, vz, t: 0, super: false });
  }

  _score(teamIndex, points, kind = 'shot', special = false) {
    const s = this.state;
    const before = [...s.scores];
    s.scores[teamIndex] += points;
    s.stats.made[teamIndex]++;
    if (points === 3) s.stats.threes[teamIndex]++;
    if (kind === 'dunk') s.stats.dunks[teamIndex]++;
    if (!special) s.super[teamIndex] = Math.min(4, s.super[teamIndex] + 1);
    if (s.lastShot) s.lastShot.made = true;
    const title = special ? 'SUPER SHOT!' : kind === 'dunk' ? 'SLAM DUNK!' : points === 3 ? '3 POINTS!' : 'NICE SHOT!';
    this._message(title, 1.1);
    this._event('score', `${this.teamInfo(teamIndex).name} +${points} · ${title}`, { team: teamIndex, points, kind, special, before });
    s.phase = 'celebration';
    s.phaseTimer = special ? 1.15 : 0.9;
    s.possessionTeam = 1 - teamIndex;
    s.shotClock = COURT.shotClock;
    s.ball.mode = 'scored';
    s.ball.ownerId = null;
    for (const p of s.players) p.hasBall = false;
  }

  _beginInbound(teamIndex) {
    const s = this.state;
    const direction = s.attackDirection[teamIndex];
    const startX = direction === 1 ? 130 : 830;
    for (const p of s.players) {
      const offense = p.team === teamIndex;
      p.x = clamp(startX + direction * (offense ? [0, 175, 210][p.index] : [270, 340, 360][p.index]), 25, 935);
      p.y = [205, 105, 315][p.index] + (offense ? 0 : 8);
      p.z = 0; p.vx = 0; p.vy = 0;
      this._cancelMotion(p); p.cooldown = 0.08;
      p.facing = s.attackDirection[p.team];
    }
    const receiver = s.players.find(p => p.team === teamIndex && p.index === 0);
    this._giveBall(receiver, true);
    s.phase = 'inbound';
    s.phaseTimer = 0.55;
  }

  _turnover(toTeam, title, text) {
    this.state.stats.turnovers[1 - toTeam]++;
    this._event('turnover', text, { team: toTeam });
    this._beginInbound(toTeam);
    this._message(title, 1.2);
  }

  _finishPeriod() {
    const s = this.state;
    this.pendingPeriodEnd = false;
    clearPresentation(s);
    for(const p of s.players)this._cancelMotion(p);
    s.time = 0;
    if (s.mode === 'demo') {
      this.reset();
      return;
    }
    if (s.half === 1) {
      s.mode = 'halftime';
      this._message('HALF TIME', 999);
      this._event('halftime', '전반 종료 · 후반을 시작하세요.');
    } else if (s.scores[0] === s.scores[1]) {
      s.mode = 'halftime';
      this._message('OVERTIME', 999);
      this._event('overtime', '동점 · 30초 연장전');
    } else {
      s.mode = 'finished';
      this._message(s.scores[0] > s.scores[1] ? 'YOU WIN!' : 'GAME OVER', 999);
      this._event('finish', s.scores[0] > s.scores[1] ? '경기 종료 · 승리' : '경기 종료 · 패배', { winner: s.scores[0] > s.scores[1] ? 0 : 1 });
    }
  }

  _resumeHalf() {
    const s = this.state;
    if (s.mode !== 'halftime') return false;
    s.half++;
    s.time = s.half === 2 ? this.config.duration : 30;
    s.periodDuration = s.time;
    s.attackDirection = s.half === 2 ? [-1, 1] : s.attackDirection;
    s.mode = 'playing';
    s.paused = false;
    this._beginInbound(s.half % 2 === 0 ? 1 : 0);
    this._message(s.half === 2 ? '2ND HALF' : 'OVERTIME', 1.2);
    return true;
  }

  command(name, payload) {
    const s = this.state;
    switch (name) {
      case 'setPossession': {
        clearPresentation(s);
        const t = Number(payload) === 1 ? 1 : 0;
        this._giveBall(s.players.find(p => p.team === t && p.index === 0), true);
        s.phase = 'live';
        this._event('debug', `공 소유권: ${this.teamInfo(t).name}`, { team: t });
        break;
      }
      case 'fillSuper': {
        const t = Number(payload) === 1 ? 1 : 0;
        s.super[t] = 4;
        this._event('debug', 'SUPER SHOT 충전', { team: t });
        break;
      }
      case 'addScore': {
        cancelPresentation(s,'score');
        const t = Number(payload?.team) === 1 ? 1 : 0;
        s.scores[t] = Math.max(0, s.scores[t] + (Number(payload?.points) || 1));
        this._event('debug', `점수 변경: ${this.teamInfo(t).name}`, { team: t });
        break;
      }
      case 'setClock': s.time = clamp(Number(payload) || 0, 0, 600); this.pendingPeriodEnd = false; break;
      case 'setShotClock': s.shotClock = clamp(Number(payload) || 0, 0, 24); break;
      case 'nextHalf': case 'endPeriod':
        if (s.mode === 'halftime') this._resumeHalf();
        else this._finishPeriod();
        break;
      case 'resumeHalf': this._resumeHalf(); break;
      case 'switchPlayer': {
        const own = s.players.filter(p => p.team === 0);
        const index = own.findIndex(p => p.id === s.controlledId);
        s.controlledId = own[(index + 1) % own.length].id;
        this.controlCooldown = 1.4;
        break;
      }
      case 'toggleAI': this.config.autoPlay = payload === undefined ? !this.config.autoPlay : !!payload; break;
      case 'autoplay': case 'autoPlay': this.config.autoPlay = !!payload; break;
      case 'aiFreeze': case 'perfectShots': case 'infiniteSuper': case 'freeClock':
        this.config[name] = payload === undefined ? !this.config[name] : !!payload;
        if (name === 'infiniteSuper' && this.config.infiniteSuper) s.super[0] = 4;
        break;
      case 'setDifficulty': this.config.difficulty = ['easy', 'normal', 'hard', 'expert'].includes(payload) ? payload : 'normal'; break;
      case 'setDuration': this.config.duration = clamp(Number(payload) || 120, 15, 600); break;
      case 'resetStats': s.stats = makeStats(); s.events = []; break;
      case 'scenario': s.rehearsal=null; this._scenario(payload); break;
      case 'motionScenario': this._motionScenario(payload); break;
      case 'motionStop': this._stopMotionRehearsal(); break;
      case 'fxScenario': this._fxScenario(payload); break;
      case 'fxStop': this._stopMotionRehearsal(); clearPresentation(s); break;
      case 'pause': s.paused = payload === undefined ? !s.paused : !!payload; break;
      case 'reset': this.reset(payload || {}); break;
      case 'start': this.start(payload); break;
      default: return false;
    }
    return this.state;
  }

  _stopMotionRehearsal() {
    const s=this.state;
    if(!s.rehearsal)return;
    s.rehearsal=null;s.paused=false;this.controlCooldown=0;
    clearPresentation(s);
    // The lab isolates players while running. Its scheduling values must never
    // escape into normal play, especially when a teammate owns the ball.
    for(const p of s.players){p.aiTimer=.2+p.index*.1;p.aHeld=false;}
    const owner=this.owner();
    if(owner?.team===0)s.controlledId=owner.id;
    else this._selectDefender(true);
  }

  _motionScenario(payload) {
    const name=typeof payload==='string'?payload:payload?.name;
    const def=MOTION_SCENARIOS.find(v=>v.id===name)||MOTION_SCENARIOS[0];
    const cycle=Number(payload?.cycle)||0, loop=!!payload?.loop;
    this._scenario(['dunk','dunk-fake','dunk-pass','rebound-dunk','super-dunk'].includes(def.id)?'dunk':'three');
    const s=this.state,p=s.players[0],hoop=this.hoop(0),dir=s.attackDirection[0];
    for(const q of s.players){if(q.id!==p.id){q.x=clamp(p.x-dir*(100+q.index*55),25,935);q.y=q.team===0?95+q.index*85:340-q.index*45;}q.cooldown=0;q.aiTimer=999;}
    if(def.id==='run'||def.id==='idle')this._giveBall(s.players[1],true);
    s.controlledId=p.id;this.controlCooldown=100;
    if(['super-shot','super-dunk'].includes(def.id))s.super[0]=4;else s.super[0]=0;
    if(def.id==='pass'||def.id==='dunk-pass'){s.players[1].x=clamp(p.x+dir*105,45,915);s.players[1].y=p.y-75;}
    if(def.id==='alley-oop'){p.x=hoop.x-dir*290;p.y=220;s.players[1].x=hoop.x-dir*65;s.players[1].y=185;}
    if(def.id==='steal'){
      const enemy=s.players[3];enemy.x=p.x+dir*32;enemy.y=p.y;p.facing=dir;
      this._giveBall(enemy,true);s.controlledId=p.id;
    }
    if(['rebound','rebound-dunk','block'].includes(def.id)){
      this._loose(p.x+dir*12,p.y,120,0,0,0);s.ball.lastShotTeam=1;
      if(def.id==='block'){
        const shooter=s.players[3];shooter.x=p.x+dir*38;shooter.y=p.y;
        this._giveBall(shooter,true);this._shoot(shooter,false,{auto:true});s.controlledId=p.id;
      }
    }
    s.message='';s.messageTimer=0;s.paused=false;
    s.rehearsal={name:def.id,playerId:p.id,active:true,done:false,loop,elapsed:0,duration:def.duration,cycle,flags:{}};
    this._syncHeldBall();
  }

  _fxScenario(payload) {
    const name=typeof payload==='string'?payload:payload?.name;
    const def=FX_SCENARIOS.find(v=>v.id===name)||FX_SCENARIOS[0];
    this._motionScenario({name:def.motion,loop:!!payload?.loop,cycle:Number(payload?.cycle)||0});
    const s=this.state,p=s.players[0],hoop=this.hoop(0);
    Object.assign(s.rehearsal,{effectId:def.id,duration:def.duration});
    if(def.id==='two-point'){p.x=hoop.x-s.attackDirection[0]*220;p.y=hoop.y;}
    if(def.id==='gauge-full')s.super[0]=3;
    this._syncHeldBall();
  }

  _restartRehearsal(r) {
    const args={name:r.effectId||r.name,loop:true,cycle:r.cycle+1};
    if(r.effectId)this._fxScenario(args);else this._motionScenario(args);
  }

  _rehearsalInput(dt) {
    const r=this.state.rehearsal;
    if(!r?.active)return {};
    if(r.done){
      if(r.loop){this._restartRehearsal(r);return this._rehearsalInput(dt);}
      return {};
    }
    const t=r.elapsed;r.elapsed+=dt;
    if(r.elapsed>=r.duration){
      if(r.loop){this._restartRehearsal(r);return this._rehearsalInput(dt);}
      r.done=true;this.state.paused=true;return {};
    }
    const input={a:false,b:false,aHeld:false,aReleased:false,bHeld:false,bReleased:false,x:0,y:0};
    const pulse=(key,time)=>{if(t>=time&&!r.flags[key]){r.flags[key]=true;return true;}return false;};
    const dir=this.state.attackDirection[0];
    if(r.name==='idle')return input;
    if(r.name==='run'||r.name==='dribble'){input.x=t<1.1?dir:-dir;return input;}
    if(r.name==='pass'){input.b=pulse('pass',.12);return input;}
    if(r.name==='steal'){input.b=pulse('steal',.12);return input;}
    if(r.name==='block'){input.a=pulse('jump',.25);input.aHeld=t>=.25&&t<1.1;return input;}
    if(r.name==='alley-oop'){input.a=input.b=pulse('lob',.12);input.aHeld=input.bHeld=t>=.12&&t<.4;return input;}
    if(r.name==='rebound'||r.name==='rebound-dunk'){input.a=pulse('rebound',.02);input.aHeld=r.name==='rebound-dunk'||t<.08;input.aReleased=r.name==='rebound'&&pulse('release',.09);return input;}
    if(r.name==='feint'){input.a=pulse('feint',.12);input.aHeld=t>=.12&&t<.18;input.aReleased=pulse('release',.18);return input;}
    input.x=['dunk','dunk-fake','dunk-pass','super-dunk'].includes(r.name)&&t<.28?dir:0;
    input.a=pulse('shoot',.12);input.aHeld=t>=.12&&t<1.55;
    if(r.name==='dunk-fake'&&pulse('fake',.70))input.a=true;
    if(r.name==='dunk-pass'&&pulse('cancel',.70))input.b=true;
    return input;
  }

  _scenario(name) {
    const s = this.state;
    clearPresentation(s);
    s.mode = 'playing'; s.phase = 'live'; s.paused = false;
    s.time = Math.max(s.time, 30); s.shotClock = 24;
    this.pendingPeriodEnd = false;this.controlCooldown=0;
    const hoop = this.hoop(0);
    const direction = s.attackDirection[0];
    for (const p of s.players) {
      this._cancelMotion(p); p.cooldown=0;p.vx=0;p.vy=0;p.aiTimer=.3+p.index*.23;
      p.x = clamp(hoop.x - direction * (p.team === 0 ? 240 + p.index * 35 : 120 + p.index * 35), 25, 935);
      p.y = [90, 200, 325][p.index];
      p.facing = s.attackDirection[p.team];
    }
    const p = s.players[0];
    if (name === 'three') {
      p.x = hoop.x - direction * 325; p.y = 200;
      this._giveBall(p, true);
      this._message('3 POINT PRACTICE', 1.1);
    } else if (name === 'dunk') {
      p.x = hoop.x - direction * 95; p.y = 205;
      this._giveBall(p, true);
      this._message('DUNK PRACTICE', 1.1);
    } else if (name === 'block') {
      const opponent = s.players[3];
      const theirHoop = this.hoop(1);
      opponent.x = theirHoop.x - s.attackDirection[1] * 160;
      opponent.y = 200;
      p.x = opponent.x + s.attackDirection[1] * 38; p.y = 200;
      this._giveBall(opponent, true);
      s.controlledId = p.id;
      opponent.aiTimer = 0.8; opponent.holdTime = 2;
      this._message('BLOCK PRACTICE', 1.1);
    } else if (name === 'super') {
      p.x = hoop.x - direction * 330; p.y = 200;
      this._giveBall(p, true);
      s.super[0] = 4;
      this._message('SUPER SHOT READY', 1.1);
    }
    this._event('debug', `연습 상황: ${name}`);
  }
}
