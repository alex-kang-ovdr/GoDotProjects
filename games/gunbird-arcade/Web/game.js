// Fixed 60 Hz simulation. Reference/approximation boundaries live in game-data.js.
// No DOM dependency: the same engine drives the canvas and the regression suite.
import { SIM_HZ, RULES, WEAPONS, ENEMY_TYPES, STAGE_TIMELINES } from './game-data.js';

export const W = 224;
export const H = 320;
export const CHARACTERS = [
  { id: 'marion', name: '마리온', english: 'MARION', label: '작은 마법사', description: '유도 별 · 파이어 래빗 · 윈드 셰이버', color: '#d2d8ff' },
  { id: 'valnus', name: '발너스', english: 'VALNUS', label: '철의 수호자', description: '양옆 관통 레이저 · 로켓 펀치', color: '#86cfc0' },
  { id: 'yuan', name: '얀냥', english: 'YUAN-NANG', label: '하늘의 도사', description: '직진 검 · 여의봉 · 분신', color: '#76ead2' },
  { id: 'tetsu', name: '테츠', english: 'TETSU', label: '하늘을 나는 노인', description: '폭발 로켓 · 드래곤 로켓', color: '#ffbf66' },
  { id: 'ash', name: '애쉬', english: 'ASH', label: '하늘의 모험가', description: '확산 고리탄 · 파동탄 · 과학 폭탄', color: '#78ff72' },
].map(c => ({ ...c, speed: WEAPONS[c.id].speed }));
export const STAGES = [
  { id: 'village', name: '마을', english: 'VILLAGE', bossName: 'THE TRUMP', palette: 'village' },
  { id: 'mine', name: '광산', english: 'MINE', bossName: 'PRACTICE · TRUMP II', palette: 'mine' },
  { id: 'castle', name: '성', english: 'CASTLE', bossName: 'PRACTICE · TRUMP III', palette: 'castle' },
];

const DT = 1 / SIM_HZ;
const TAU = Math.PI * 2;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const finite = (n, fallback = 0) => Number.isFinite(n) ? n : fallback;
const DIFFICULTIES = { easy: { bullets: .78, hp: .85 }, normal: { bullets: 1, hp: 1 }, hard: { bullets: 1.16, hp: 1.15 } };
const ALIASES = { fighter: 'turretcopter', bat: 'redbomb', turret: 'rotatingTurret', zeppelin: 'balloon', boss: 'trumpFirst' };
const COLOR = '#ff9d29';

function loadRecord() {
  try { return Math.max(0, finite(Number(globalThis.localStorage?.getItem('gunbird-highscore')))); }
  catch { return 0; }
}

// Swept AABB prevents ten-pixel-per-tick normal shots skipping small enemies.
function segmentBox(x0, y0, x1, y1, x, y, halfW, halfH) {
  let near = 0, far = 1;
  for (const [a, b, center, extent] of [[x0, x1, x, halfW], [y0, y1, y, halfH]]) {
    const delta = b - a;
    if (Math.abs(delta) < 1e-9) { if (Math.abs(a - center) > extent) return false; }
    else {
      let n = (center - extent - a) / delta, f = (center + extent - a) / delta;
      if (n > f) [n, f] = [f, n];
      near = Math.max(near, n); far = Math.min(far, f);
      if (near > far) return false;
    }
  }
  return true;
}

function pathFor(variant, option, initialY) {
  switch (variant) {
    case 'rotatingTurret': return option === 1 ? [[0,.4,2100],[0,.6,300],[.66,.6,10000]] : [[0,.4,2400],[option === 2 ? .99 : .66,.4,10000]];
    case 'greenRobot': return [[0,.4,300],[0,.05,1800],[0,1.2,800]];
    case 'balloon': return initialY < 0 ? [[0,0,25],[0,1.5,46],[0,0,140],[0,1.5,65],[0,0,345],[0,1,600]] : [[0,0,120],[0,1.5,65],[0,0,270],[0,1,600]];
    case 'windowGun': case 'twoCannon': case 'fourCannon': return [[0,.4,10000]];
    case 'turretcopter': return [[0,.5,4000],[option ? .8 : -.8,.5,10000]];
    case 'flyingGunner': {
      const side = option % 2 ? 1 : -1;
      return [[0,.4,option < 2 ? 1900 : option < 4 ? 1 : 300],[side*.6,0,option < 2 ? 136 : 46],[side*.1,0,10],[side*.1,0,14],[0,0,8],[0,0,70],[0,0,8],[-side*.6,0,10000]];
    }
    case 'redbomb': {
      if (option === 12 || option === 13) {
        const side = option === 12 ? -1 : 1;
        return [[0,.4,660],[0,2,50],...Array.from({length:10},(_,i)=>[side*(.5+i*.1),2-i*.1,2]),[side*1.5,1,10000]];
      }
      if (option === 11) return [[0,.4,2200],[0,2,10000]];
      if (option === 9) return [[0,.55,1990],[0,3,10000]];
      if (option === 10) return [[0,.55,1920],[0,.55,70],[0,3,10000]];
      if (option >= 2 && option <= 8) return [[0,.55,1340],[-2,0,[18,33,49,64,80,96,112][option-2]],[0,0,80],[0,2,1000]];
      if (option === 1) return [[0,2,10000]];
      return [[0,.55,600],[1.75,1.75,2000]];
    }
    default: return [[0,0,10000]];
  }
}

export class Game {
  constructor({ onEvent = () => {} } = {}) {
    this.onEvent = typeof onEvent === 'function' ? onEvent : () => {};
    this.options = { invincible: false, hitboxes: false, autoFire: true, speed: 1 };
    this._record = loadRecord(); this._uid = 0; this._seed = 1994;
    this.state = this._makeState(); this._resetRun();
  }

  _makeState(character = 'marion', stage = 0, difficulty = 'normal') {
    const crop = STAGE_TIMELINES[stage].crop;
    return {
      mode: 'attract', character, stage, difficulty, tick: 0, stageTick: 0, stageTime: 0, totalTime: 0,
      score: 0, hiScore: this._record, lives: RULES.lives, bombs: RULES.bombs, power: 1, charge: 0,
      maxPowerAmmo: 0, maxPowerAmmoMax: RULES.maxPowerVolleys,
      player: { x: W/2, y: H-64, r: 4, hitW: 8, hitH: 8, tilt: 0, invincible: 0, invincibleTick: 0,
        lifeState: 'alive', focus: false, charge: 0,
        motion: { name: 'idle', frameTick: 0, direction: 0, leanTick: 0, lifeTick: 0, chargeTick: 0, releaseTick: -1 } },
      enemies: [], bullets: [], shots: [], items: [], particles: [], texts: [], effects: [],
      scroll: { x: crop[0], y: crop[1], speedX: 0, speedY: 24, phase: 'approach' },
      train: { active: false, x: -183, frontY: -730, midY: -469, backY: -242, ageTicks: 0 },
      bombFlash: 0, bombType: character, shake: 0, boss: null, bossPhase: 0, bossParts: 0,
      kills: 0, graze: 0, warning: 0, banner: 0, combo: 0, stageKills: 0, stageBonus: 0,
    };
  }

  _resetRun() {
    this._accumulator = 0; this._chargeHeld = false; this._burstRemaining = 0; this._nextShotTick = 0;
    this._subReadyTick = 0; this._marionStars = 0; this._beamIndex = 0; this._bombState = null; this._bombReadyTick = 0;
    this._chargeRockets = null; this._clearTick = 0; this._extendAwarded = false;
    this._bossSpawned = false; this._bossIndex = 0; this._bossAdvanceTick = -1;
  }

  _random() { this._seed = (Math.imul(this._seed, 1664525) + 1013904223) >>> 0; return this._seed / 4294967296; }
  _emit(type, detail = {}) { this.onEvent({ type, ...detail }); }
  _saveRecord() {
    const s = this.state; this._record = Math.max(this._record, s.score); s.hiScore = this._record;
    try { globalThis.localStorage?.setItem('gunbird-highscore', String(this._record)); } catch { /* Private browsing / node. */ }
  }
  saveRecord() { this._saveRecord(); return this.state.hiScore; }

  start({ character = this.state.character, stage = 0, difficulty = this.state.difficulty } = {}) {
    character = WEAPONS[character] ? character : 'marion';
    difficulty = DIFFICULTIES[difficulty] ? difficulty : 'normal'; stage = clamp(Math.floor(finite(stage)),0,2);
    this._saveRecord(); this._uid = 0; this._seed = 1994 + stage*617;
    this.state = this._makeState(character,stage,difficulty); this._resetRun();
    this.state.mode = 'playing'; this._lastStart = {character,stage,difficulty};
    this._initStage(); this._beginRespawn(); this._emit('start',{stage,character});
    return this.state;
  }
  restart() { return this.start(this._lastStart || {character:this.state.character}); }
  selectCharacter(id) {
    if (!WEAPONS[id]) return;
    this.state.character = id; this._cancelCharge(); this.state.player.motion.releaseTick = -1;
    this._burstRemaining = 0; this._subReadyTick = this.state.tick; this._marionStars = 0;
  }
  togglePause() {
    if (this.state.mode === 'playing') this.state.mode = 'paused';
    else if (this.state.mode === 'paused') this.state.mode = 'playing';
    this._accumulator = 0; return this.state.mode;
  }
  setOptions(options = {}) {
    for (const key of ['invincible','hitboxes','autoFire']) if (key in options) this.options[key] = Boolean(options[key]);
    if ('speed' in options) this.options.speed = clamp(finite(Number(options.speed),1),.25,2);
  }
  addPower() {
    const s = this.state; s.power = Math.min(4,s.power+1);
    if (s.power === 4) s.maxPowerAmmo = s.maxPowerAmmoMax;
    this._text('POWER UP',s.player.x,s.player.y-18,'#fff58c'); this._emit('pickup',{item:'power',power:s.power});
  }
  addLife() { this.state.lives = Math.min(RULES.maxLives,this.state.lives+1); }
  addBomb() { this.state.bombs = Math.min(RULES.maxBombs,this.state.bombs+1); }
  clearBullets() { const count = this.state.bullets.length; this.state.bullets.length = 0; return count; }

  update(dt, input = {}) {
    if (['paused','gameover','victory'].includes(this.state.mode)) { this._accumulator = 0; return; }
    this._accumulator += clamp(finite(dt),0,.1) * this.options.speed;
    let guard = 0;
    while (this._accumulator + 1e-10 >= DT && guard++ < 12) {
      this._accumulator -= DT; this._tick(input || {});
      if (['paused','gameover','victory'].includes(this.state.mode)) { this._accumulator = 0; break; }
    }
    this._accumulator = Math.max(0,this._accumulator);
  }
  stepFrame(input = {}) {
    if (!['playing','paused'].includes(this.state.mode)) return this.state;
    this._accumulator = 0; this.state.mode = 'playing'; this._tick(input || {});
    if (this.state.mode === 'playing') this.state.mode = 'paused';
    return this.state;
  }

  _tick(input) {
    const s = this.state;
    s.tick++; s.totalTime = s.tick / SIM_HZ;
    s.bombFlash = Math.max(0,s.bombFlash-DT); s.shake = Math.max(0,s.shake-DT*12);
    s.warning = Math.max(0,s.warning-DT); s.banner = Math.max(0,s.banner-DT);
    this._updateEffects();
    if (s.mode === 'attract') {
      s.stageTick++; s.stageTime = s.stageTick/SIM_HZ; s.player.motion.frameTick++;
      s.scroll.y = STAGE_TIMELINES[s.stage].crop[1] - (s.stageTick*.4 % 700);
      return;
    }
    if (s.mode === 'clear') {
      this._setMotion('exit'); s.player.motion.frameTick++; s.player.y -= 3;
      if (++this._clearTick >= RULES.clearTicks) this.nextStage();
      return;
    }
    if (s.mode !== 'playing') return;
    s.stageTick++; s.stageTime = s.stageTick/SIM_HZ;
    this._updateStage();
    if (s.mode !== 'playing') return;
    this._updatePlayer(input); this._updateBomb(); this._updateEnemies();
    // A lethal enemy bullet wins over a same-tick boss kill. Never overwrite gameover.
    this._updateBullets();
    if (s.mode !== 'playing') return;
    this._updateShots();
    if (s.mode !== 'playing') return;
    this._updateItems(); s.enemies = s.enemies.filter(e => !e.dead);
    if (s.tick % 300 === 0) this._saveRecord();
  }

  _setMotion(name) {
    const m = this.state.player.motion;
    if (m.name !== name) { m.name = name; m.frameTick = 0; }
  }
  _cancelCharge() {
    const s = this.state; s.charge = s.player.charge = 0; s.player.motion.chargeTick = 0;
    this._chargeHeld = false; this._burstRemaining = 0;
  }
  _beginRespawn() {
    const p = this.state.player;
    p.x = 65; p.y = 333; p.lifeState = 'respawn'; p.tilt = 0; p.invincible = 0; p.invincibleTick = 0;
    Object.assign(p.motion,{lifeTick:0,chargeTick:0,releaseTick:-1,direction:0,leanTick:0});
    this._cancelCharge(); this._setMotion('respawn');
  }

  _updatePlayer(input) {
    const s = this.state, p = s.player, m = p.motion, cfg = WEAPONS[s.character];
    m.frameTick++; m.lifeTick++; p.focus = false;
    if (m.releaseTick >= 0) m.releaseTick++;
    if (p.invincible > 0) { p.invincible = Math.max(0,p.invincible-DT); p.invincibleTick++; }
    else if (p.lifeState === 'respawn') p.invincibleTick++;
    if (p.lifeState === 'death') {
      if (m.lifeTick >= 14) p.y += m.lifeTick <= 18 ? 2 : 3;
      if (p.y > H+13) this._beginRespawn();
      return;
    }
    if (p.lifeState === 'respawn') {
      p.y -= 1;
      if (m.lifeTick >= RULES.respawnTicks) {
        p.lifeState = 'alive'; m.lifeTick = 0; p.invincible = RULES.invincibleTicks/SIM_HZ; p.invincibleTick = 0;
        this._setMotion('idle');
      }
      return;
    }
    if (p.lifeState === 'stun' && m.lifeTick >= RULES.stunTicks) { p.lifeState = 'alive'; m.lifeTick = 0; }
    let dx = clamp(finite(input.x),-1,1), dy = clamp(finite(input.y),-1,1);
    const step = cfg.speed/SIM_HZ;
    if (input.target && Number.isFinite(input.target.x) && Number.isFinite(input.target.y)) {
      const tx = input.target.x-p.x, ty = input.target.y-p.y;
      const span = Math.max(Math.abs(tx),Math.abs(ty));
      if (span > 0) { const fraction = Math.min(1,step/span); dx = tx*fraction/step; dy = ty*fraction/step; }
      else dx = dy = 0;
    }
    if (RULES.diagonalNormalized) { const length = Math.hypot(dx,dy); if (length > 1) { dx/=length; dy/=length; } }
    p.x = clamp(p.x+dx*step,14,W-14); p.y = clamp(p.y+dy*step,13,H-19);
    const direction = Math.abs(dx) > .02 ? Math.sign(dx) : 0;
    if (direction !== m.direction) { m.direction = direction; m.leanTick = 0; }
    else if (direction) m.leanTick++;
    p.tilt = direction;
    if (p.lifeState === 'stun') { this._setMotion('stun'); return; }
    this._updateWeapons(input);
    if (m.chargeTick >= cfg.chargeTicks) {
      this._setMotion(m.chargeTick < cfg.chargeTicks+cfg.finishTicks ? 'charge-finish' : 'charge-ready');
    } else this._setMotion(direction ? `${direction < 0 ? 'left' : 'right'}${m.leanTick < RULES.bankTransitionTicks ? '-enter' : ''}` : 'idle');
    if (s.character === 'marion' && s.tick%6 === 0) this._effect('magicSpark',p.x-1,p.y+13,18,{variant:Math.floor(s.tick/6)%4,vy:60});
  }

  _updateWeapons(input) {
    const s = this.state, p = s.player, m = p.motion, cfg = WEAPONS[s.character];
    const held = Boolean(input.charge), pressed = held && !this._chargeHeld, released = !held && this._chargeHeld;
    const posing = m.releaseTick >= 0 && m.releaseTick < cfg.releaseTicks;
    if (this._chargeRockets && s.tick >= this._chargeRockets.next) {
      this._chargeRocketPair(this._chargeRockets.index++); this._chargeRockets.next += 6;
      if (this._chargeRockets.index >= 5) this._chargeRockets = null;
    }
    if (released) {
      const ready = m.chargeTick >= cfg.chargeTicks;
      const remaining = this._burstRemaining, next = this._nextShotTick;
      this._cancelCharge();
      if (ready) this._releaseCharge();
      if (ready) this._nextShotTick = s.tick+Math.max(1,cfg.releaseTicks);
      else { this._burstRemaining = remaining; this._nextShotTick = next; }
      return;
    }
    this._chargeHeld = held;
    if (held && !posing) {
      if (pressed) { m.chargeTick = 0; this._burstRemaining = cfg.burst; this._nextShotTick = s.tick; }
      m.chargeTick = Math.min(cfg.chargeTicks+cfg.finishTicks+12000,m.chargeTick+1);
      s.charge = p.charge = Math.min(1,m.chargeTick/cfg.chargeTicks);
    }
    if (posing) return;
    if (!held && (this.options.autoFire || input.fire) && this._burstRemaining === 0 && s.tick >= this._nextShotTick) {
      this._burstRemaining = cfg.burst; this._nextShotTick = s.tick;
    }
    if (this._burstRemaining > 0 && s.tick+1e-8 >= this._nextShotTick) {
      this._normalVolley(); this._burstRemaining--; this._nextShotTick += cfg.reloadTicks;
    }
  }

  _shot(spriteKey, x, y, vx, vy, options = {}) {
    const s = this.state;
    if (s.shots.length >= 600) return null;
    const shot = {id:++this._uid,x,y,px:x,py:y,vx,vy,r:3,w:6,h:16,damage:1,color:CHARACTERS.find(c=>c.id===s.character).color,
      type:spriteKey,spriteKey,character:s.character,kind:'normal',ageTicks:0,frameIndex:0,lifeTicks:180,t:0,
      pierce:false,homing:false,anchored:false,splash:0,hitEvery:6,hits:{},dead:false,
      cancelsBullets:['bombWave','valnusCross','yuanClone','tetsuFlame','ashBlast'].includes(spriteKey),...options};
    s.shots.push(shot); return shot;
  }
  _normalVolley() {
    const s = this.state, p = s.player, power = s.power, id = s.character, cfg = WEAPONS[id];
    const wide = power === 2 || power === 4, burstFrame = this._beamIndex;
    this._beamIndex = (this._beamIndex+1)%3;
    const fire = (key,ox,vx,opts={}) => this._shot(key,p.x+ox,p.y-18,vx,-600,{power,burstFrame,frameIndex:burstFrame,...opts});
    if (id === 'marion') {
      const key=wide?'marionWide':'marionBeam',w=(wide?[15,13,15]:[5,6,6])[burstFrame],h=burstFrame?29:28;
      this._shot(key,p.x-14+(wide?6:11)+w/2,p.y-13+h/2,0,-600,{power,burstFrame,frameIndex:burstFrame,w,h,damage:wide?1.25:1});
      if (power >= 3) for (const side of [-1,1]) {
        const width=wide?(side<0?[14,16,12]:[14,16,14])[burstFrame]:[5,6,6][burstFrame],height=wide?30:29;
        const offset=side<0?(wide?3:9):(wide?10:14);
        this._shot(key,p.x-14+offset+width/2,p.y-13+height/2,side*105,-600,
          {power,burstFrame,frameIndex:burstFrame,w:width,h:height,damage:wide?1.25:1,side,lane:side<0?'left':'right'});
      }
    } else {
      const count = power === 4 ? 5 : power >= 2 ? 3 : 1;
      const spacing = id === 'valnus' ? 6 : id === 'tetsu' ? 7 : id === 'ash' ? 5 : 4;
      for (let i=0;i<count;i++) {
        const n = i-(count-1)/2;
        fire(cfg.normal,n*spacing,0,{damage:wide?1.25:1,w:id==='tetsu'?7:4,h:id==='tetsu'?35:25});
      }
    }
    if (power >= 3) this._subVolley();
    if (power === 4) {
      s.maxPowerAmmo = Math.max(0,s.maxPowerAmmo-1);
      if (s.maxPowerAmmo === 0) { s.power = 3; this._emit('powerdown',{reason:'ammunition',power:3}); }
    }
    this._emit('shot',{character:id,power});
  }
  _subVolley() {
    const s = this.state, p = s.player, id = s.character, cfg = WEAPONS[id];
    if (s.tick >= this._subReadyTick) {
      this._subReadyTick = s.tick+cfg.subCooldown;
      if (id === 'marion') this._marionStars = s.power === 4 ? 3 : 1;
      else for (const side of [-1,1]) {
        this._shot(cfg.sub,p.x+side*16,p.y-(id==='valnus'?140:8),0,id === 'ash' ? -240 : id === 'tetsu' ? -300 : -480,
          {kind:'sub',damage:id === 'valnus'?1.7:2,w:id === 'valnus'?10:12,h:id === 'valnus'?260:20,r:6,
            pierce:id==='valnus',splash:id==='tetsu'?19:0,side,lifeTicks:160});
      }
    }
    if (id === 'marion' && this._marionStars > 0) {
      for (const side of [-1,1]) this._shot('marionStar',p.x+side*7.5,p.y-5.5,side*120,-180,{kind:'sub',homing:true,r:7,w:15,h:15,damage:2,lifeTicks:300});
      this._marionStars--;
    }
  }

  _releaseCharge() {
    const s = this.state, p = s.player, id = s.character;
    p.motion.releaseTick = 0;
    switch (id) {
      case 'marion': this._shot('fireRabbit',p.x,p.y-13,0,-27,{kind:'charge',w:32,h:58,r:15,damage:12,pierce:true,lifeTicks:240}); break;
      case 'valnus': for (const side of [-1,1]) this._shot('rocketFist',p.x+side*16,p.y-20,0,0,{kind:'charge',anchored:true,renderWithPlayer:true,side,w:22,h:30,r:12,damage:12,pierce:true,lifeTicks:54}); break;
      case 'yuan': this._shot('yuanStaff',p.x,p.y-30,0,0,{kind:'charge',anchored:true,renderWithPlayer:true,w:10,h:25,r:5,damage:12,pierce:true,lifeTicks:60}); break;
      case 'tetsu': this._chargeRocketPair(0); this._chargeRockets = {index:1,next:s.tick+6}; break;
      case 'ash': this._shot('ashCharge',p.x,p.y-18,0,-180,{kind:'charge',w:32,h:32,r:15,damage:12,splash:28,lifeTicks:100}); break;
    }
    this._emit('charge',{character:id});
  }
  _chargeRocketPair(index) {
    const p = this.state.player;
    for (const side of [-1,1]) this._shot('chargeRocket',p.x+side*(6+index*3),p.y-10,side*(index-2)*12,-210,
      {kind:'charge',damage:5,w:10,h:25,r:6,splash:24,lifeTicks:170});
  }

  bomb() {
    const s = this.state, p = s.player;
    if (s.mode !== 'playing' || p.lifeState !== 'alive' || s.bombs <= 0 || s.tick < this._bombReadyTick) return false;
    s.bombs--; this._cancelCharge(); this._bombReadyTick = s.tick+RULES.bombCooldownTicks;
    this._bombState = {character:s.character,start:s.tick,x:p.x,y:p.y};
    s.bombType = s.character; s.bombFlash = .3; s.shake = 3;
    if (s.character === 'marion' || s.character === 'valnus') {
      p.invincible = Math.max(p.invincible,RULES.bombCooldownTicks/SIM_HZ); p.invincibleTick = 0;
      this.clearBullets();
    }
    this._spawnBomb(s.character,0); this._emit('bomb',{character:s.character}); return true;
  }

  _spawnBomb(id, wave) {
    const s = this.state, p = s.player;
    if (id === 'marion') {
      for (let direction=0;direction<8;direction++) {
        const vectors = [[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1]], [dx,dy] = vectors[direction];
        this._shot('bombWave',p.x,p.y,dx*150,dy*150,{kind:'bomb',direction,w:36,h:36,r:18,damage:10,pierce:true,lifeTicks:240,wave});
      }
    } else if (id === 'valnus') {
      this._shot('valnusCross',p.x,p.y-30,0,-30,{kind:'bomb',w:30,h:260,r:15,damage:10,pierce:true,lifeTicks:125,axis:'vertical'});
      this._shot('valnusCross',p.x,p.y-30,0,-30,{kind:'bomb',w:220,h:28,r:14,damage:10,pierce:true,lifeTicks:125,axis:'horizontal'});
    } else if (id === 'yuan') {
      for (let i=0;i<5;i++) this._shot('yuanClone',p.x+(i-2)*15,p.y+20,Math.sin((i-2)*.2)*120,-180,
        {kind:'bomb',w:26,h:45,r:14,damage:10,pierce:true,lifeTicks:150,direction:i-2,index:i});
    } else if (id === 'tetsu') {
      this._shot('tetsuBarrel',32+wave*40,-24,0,180,{kind:'bomb',w:20,h:26,r:10,damage:8,pierce:true,lifeTicks:120,index:wave,detonateY:105+wave%2*38});
    } else {
      this._shot('ashBomb',p.x,p.y-14,0,-180,{kind:'bomb',w:24,h:30,r:13,damage:0,pierce:true,lifeTicks:55});
    }
  }

  _updateBomb() {
    const b = this._bombState;
    if (!b) return;
    const age = this.state.tick-b.start;
    if (age <= 18 && (b.character === 'marion' || b.character === 'valnus')) this.clearBullets();
    if (b.character === 'marion' && age === 30) this._spawnBomb('marion',1);
    if (b.character === 'tetsu' && age > 0 && age <= 48 && age%12 === 0) this._spawnBomb('tetsu',age/12);
    if (age > 180) this._bombState = null;
  }

  _updateShots() {
    const s = this.state, p = s.player;
    // A snapshot avoids giving newly split fragments two updates on their birth tick.
    for (const shot of [...s.shots]) {
      if (shot.dead) continue;
      shot.ageTicks++; shot.t = shot.ageTicks/SIM_HZ;
      shot.px = shot.x; shot.py = shot.y;
      if (shot.spriteKey === 'fireRabbit') shot.vy = shot.ageTicks < 15 ? -27 : shot.ageTicks < 31 ? -180 : -420;
      if (shot.spriteKey === 'chargeRocket') shot.vy = Math.max(-540,shot.vy-12);
      if (shot.spriteKey === 'tetsuRocket') shot.vy = Math.max(-510,shot.vy-9);
      if (shot.spriteKey === 'ashRing') { shot.w = Math.min(56,12+shot.ageTicks*.8); shot.r = shot.w/2; shot.h = 16; }
      if (shot.homing) {
        let target = null, dist = Infinity;
        // ModuleEnemies::NearestEnemy works in sprite upper-left coordinates,
        // immediately steering at STAR_SPEED=2 plus the source's .3 bias.
        const sx=shot.x-7.5, sy=shot.y-7.5;
        for (const e of s.enemies) {
          const ex=e.x-e.w/2, ey=e.y-e.h/2;
          if(e.dead||e.hp<=0||ex<=0||ex>=W||ey<=0||ey>=H)continue;
          const d=(ex-sx)**2+(ey-sy)**2;
          if (d < dist) { dist=d; target={x:ex,y:ey}; }
        }
        if (target) {
          const dx=target.x-sx,dy=target.y-sy,length=Math.hypot(dx,dy)||1;
          shot.vx=(dx/length*2+.3)*SIM_HZ; shot.vy=(dy/length*2+.3)*SIM_HZ;
        } else { shot.vx=(sx<p.x-14?-2:2)*SIM_HZ; shot.vy=-3*SIM_HZ; }
      }
      if (shot.anchored) {
        if (p.lifeState !== 'alive') { shot.dead = true; continue; }
        const cfg = WEAPONS[shot.character], pose = Math.min(cfg.releaseReach.length-1,Math.floor(p.motion.releaseTick/cfg.releaseFrameHold));
        const reach = cfg.releaseReach[Math.max(0,pose)];
        shot.active = reach > 0;
        if (shot.spriteKey === 'rocketFist') { shot.x = p.x+shot.side*12; shot.y = p.y-reach; }
        else { shot.h = reach; shot.x = p.x; shot.y = p.y-14-reach/2; }
      } else { shot.x += shot.vx*DT; shot.y += shot.vy*DT; }
      if (shot.spriteKey === 'tetsuBarrel' && shot.y >= shot.detonateY) {
        this._shot('tetsuFlame',shot.x,shot.y,0,-12,{kind:'bomb',w:40,h:92,r:22,damage:8,pierce:true,lifeTicks:100});
        this._effect('mediumExplosion',shot.x,shot.y,45); shot.dead = true;
      }
      if (shot.ageTicks >= shot.lifeTicks) {
        if (shot.spriteKey === 'ashBomb') this._ashBlast(shot);
        else if (shot.spriteKey === 'ashCharge') this._splitAsh(shot);
        shot.dead = true;
      }
      if (shot.dead || shot.active === false) continue;
      if (shot.cancelsBullets) s.bullets = s.bullets.filter(b => Math.abs(b.x-shot.x)>shot.w/2+b.r || Math.abs(b.y-shot.y)>shot.h/2+b.r);
      for (const e of s.enemies) {
        if (e.dead || !e.visible || e.invulnerable || (e.type === 'boss' && e.entering)) continue;
        if (shot.hits[e.id] !== undefined && (shot.ageTicks-shot.hits[e.id] < shot.hitEvery || (!shot.anchored && shot.kind === 'sub'))) continue;
        if (!segmentBox(shot.px,shot.py,shot.x,shot.y,e.x,e.y,e.hitW/2+shot.w/2,e.hitH/2+shot.h/2)) continue;
        shot.hits[e.id] = shot.ageTicks;
        this._damageEnemy(e,shot.damage);
        if (shot.splash) this._splash(shot.x,shot.y,shot.splash,shot.damage*.5,e.id);
        if (shot.spriteKey === 'ashCharge') this._splitAsh(shot);
        if (!shot.pierce) { shot.dead = true; this._effect('impact',shot.x,shot.y,10); }
        if (s.mode !== 'playing' || shot.dead) break;
      }
      if (s.mode !== 'playing') break;
      if (shot.x < -150 || shot.x > W+150 || shot.y < -180 || shot.y > H+150) shot.dead = true;
    }
    s.shots = s.shots.filter(shot=>!shot.dead);
  }

  _splitAsh(shot) {
    if (shot.split) return; shot.split = true;
    for (let i=0;i<8;i++) {
      const angle = -Math.PI*.9+i*Math.PI*.8/7;
      this._shot('ashShard',shot.x,shot.y,Math.cos(angle)*230,Math.sin(angle)*230,
        {kind:'charge',w:12,h:18,r:6,damage:4,lifeTicks:75,frameIndex:i,direction:i});
    }
    this._effect('mediumExplosion',shot.x,shot.y,32);
  }
  _ashBlast(shot) {
    this._shot('ashBlast',shot.x,shot.y,0,0,{kind:'bomb',w:145,h:145,r:72,damage:10,pierce:true,lifeTicks:90});
    this._effect('largeExplosion',shot.x,shot.y,90); this.state.shake = 4;
  }
  _splash(x,y,radius,damage,exceptId) {
    for (const e of this.state.enemies) if (!e.dead && e.id !== exceptId && e.visible && !e.entering && Math.hypot(e.x-x,e.y-y) < radius+e.r) this._damageEnemy(e,damage);
    this._effect('smallExplosion',x,y,25);
  }

  _initStage() {
    const s = this.state, data = STAGE_TIMELINES[s.stage];
    s.stageTick = 0; s.stageTime = 0; s.stageKills = 0; s.banner = 2.6; s.boss = null; s.bossPhase = 0;
    s.scroll = {x:data.crop[0],y:data.crop[1],speedX:0,speedY:data.scrollPerTick*SIM_HZ,phase:'approach'};
    s.train = {active:false,x:-183,frontY:-730,midY:-469,backY:-242,ageTicks:0};
    this._bossSpawned = false; this._bossIndex = 0; this._bossAdvanceTick = -1;
    this._bossOrder = s.stage === 0 ? ['trumpFirst','trumpSecond','trumpThird'] : [s.stage === 1 ? 'trumpSecond' : 'trumpThird'];
    s.bossParts = this._bossOrder.length;
    for (const wave of data.waves) this._spawnWave(wave);
  }
  _spawnWave(wave) {
    const def = ENEMY_TYPES[wave.variant];
    if (!def) return;
    const e = this._enemy(wave.variant,wave.x+def.w/2,wave.y+def.h/2,
      {scripted:true,option:wave.option,sourceX:wave.x,sourceY:wave.y,delayTicks:wave.tick||0});
    e.path = pathFor(wave.variant,wave.option,wave.y); e.pathIndex = 0; e.pathAge = 0;
    if (wave.variant === 'balloon') e.drop = wave.x < W/2 ? 'power' : 'bomb';
  }
  _updateStage() {
    const s = this.state, profile = STAGE_TIMELINES[s.stage];
    this._updateScroll();
    if (!this._bossSpawned && s.stageTick >= profile.bossTick) this._spawnBoss();
    if (this._bossAdvanceTick >= 0 && s.tick >= this._bossAdvanceTick) {
      this._bossAdvanceTick = -1; this._bossIndex++;
      if (this._bossIndex < this._bossOrder.length) this._spawnBoss();
      else this._finishStage();
    }
    if (s.stage === 0 && this._bossSpawned && s.stageTick%360 === 0 && s.enemies.length < 80) {
      const x = 16+this._random()*(W-64);
      this._spawnWave({variant:'turretcopter',x,y:-50,option:Math.floor(s.stageTick/360)%2,tick:0});
    }
  }
  _updateScroll() {
    const s = this.state, t = s.stageTick, c = s.scroll, train = s.train;
    if (s.stage !== 0) {
      const profile = STAGE_TIMELINES[s.stage]; c.y = Math.max(0,profile.crop[1]-t*profile.scrollPerTick);
      c.speedY = c.y > 0 ? profile.scrollPerTick*SIM_HZ : 0; c.phase = this._bossSpawned ? 'practice-boss' : 'approach'; return;
    }
    const moveTrain = dy => { train.frontY+=dy; train.midY+=dy; train.backY+=dy; };
    train.ageTicks++;
    if (t <= 2405) { c.y = 5312-t*.4; c.x = 320; c.phase = 'approach'; moveTrain(.4); }
    else if (t <= 2695) { c.y = 4350-(t-2405)*.4; c.x = Math.max(129,320-(t-2405)*.66); c.phase = 'village-pan'; train.active = true; moveTrain(.4); }
    else if (t <= 2905) { c.x = 129; c.y = 4234; c.phase = 'village-stop'; }
    else if (t <= 3010) { c.x = Math.max(60,129-(t-2905)*.66); c.y = 4234-(t-2905)*.4; c.phase = 'village-departure'; moveTrain(-5.4+(t-2905)*.01); }
    else if (t <= 3130) { c.x = 60; c.phase = 'village-stop-2'; }
    else {
      const age = t-3130, speed = Math.min(10,.4*Math.pow(1.015,Math.min(age,240)));
      c.y -= speed;
      if (c.y < 4000) c.trainBackground = true;
      if (c.y < 0) c.y += 4000;
      c.phase = c.trainBackground ? (age < 218 ? 'train-acceleration' : 'train-battle') : 'village-acceleration'; c.speedY = speed*SIM_HZ;
      const sweep = (age-218+40000)%302;
      if (age >= 218) c.x = sweep < 91 ? 60-sweep*.66 : sweep < 151 ? 0 : sweep < 242 ? (sweep-151)*.66 : 60;
      if (s.boss && !s.boss.dead) {
        const part = s.boss.trainPart || 'backY', offset = s.boss.trainOffset || 130;
        moveTrain(clamp(70-offset-train[part],-5,5));
      }
    }
    train.x = -183+(320-c.x);
    if (t <= 3130) { c.speedY = c.phase.includes('stop') ? 0 : 24; c.speedX = c.phase==='village-pan'||c.phase==='village-departure' ? -39.6 : 0; }
  }

  skipToBoss() {
    const s = this.state;
    if (!['playing','paused'].includes(s.mode) || (s.boss && !s.boss.dead)) return;
    s.enemies.length = s.bullets.length = 0; s.stageTick = STAGE_TIMELINES[s.stage].bossTick;
    s.stageTime = s.stageTick/SIM_HZ; this._bossIndex = 0; this._bossAdvanceTick = -1;
    if (s.stage === 0) {
      Object.assign(s.scroll,{x:60,y:4192,phase:'village-acceleration',speedY:24});
      Object.assign(s.train,{active:true,x:77,frontY:-548,midY:-287,backY:-60});
    }
    this._spawnBoss(true);
  }
  _spawnBoss(immediate = false) {
    const s = this.state, key = this._bossOrder?.[this._bossIndex] || 'trumpFirst';
    this._bossSpawned = true; s.warning = immediate ? 0 : 1.5;
    const e = this._enemy(key,W/2,immediate ? 70 : -38,{entering:!immediate,scriptedBoss:true,phase:this._bossIndex+1,attackTick:0});
    e.trainPart = this._bossIndex === 0 ? 'backY' : this._bossIndex === 1 ? 'midY' : 'frontY';
    e.trainOffset = this._bossIndex === 0 ? 130 : this._bossIndex === 1 ? 130 : 180;
    if (s.stage === 0) {
      s.train.active = true; e.x = s.train.x+45; e.y = s.train[e.trainPart]+e.trainOffset;
      e.entering = !immediate && Math.abs(e.y-70)>2;
    }
    s.boss = e; s.bossPhase = e.phase; this._emit('boss',{stage:s.stage,phase:e.phase,variant:key});
  }
  nextStage() {
    const s = this.state;
    if (!['playing','paused','clear'].includes(s.mode)) return;
    if (s.stage >= STAGES.length-1) { s.mode = 'victory'; this._saveRecord(); this._emit('victory',{score:s.score}); return; }
    s.stage++; s.mode = 'playing'; s.enemies.length = s.bullets.length = s.shots.length = s.items.length = s.effects.length = 0;
    this._cancelCharge(); this._bombState = null; this._chargeRockets = null; this._bombReadyTick = s.tick;
    this._initStage(); this._beginRespawn(); this._emit('stage',{stage:s.stage});
  }
  _finishStage() {
    const s = this.state;
    if (s.mode !== 'playing') return;
    s.mode = 'clear'; s.stageBonus = 0; this._clearTick = 0;
    s.bullets.length = s.shots.length = 0; this._cancelCharge(); this._setMotion('exit');
    this._saveRecord(); this._emit('clear',{stage:s.stage,score:s.score,bonus:0});
  }

  _enemy(type,x,y,extra = {}) {
    const variant = extra.variant || ALIASES[type] || type, def = ENEMY_TYPES[variant] || ENEMY_TYPES.turretcopter;
    const hp = def.hp*DIFFICULTIES[this.state.difficulty].hp;
    const e = {id:++this._uid,type:def.type,variant,spriteKey:variant,x:finite(x),y:finite(y),vx:0,vy:0,r:Math.min(def.w,def.h)/2,
      w:def.w,h:def.h,hitW:def.hitW||def.w,hitH:def.hitH||def.h,hp,maxHp:hp,damagedHp:def.damaged||0,
      color:COLOR,t:0,ageTicks:0,phase:1,hit:0,dead:false,ground:def.ground,flying:!def.ground,score:def.score,drop:def.drop,
      visible:false,everVisible:false,entering:false,attackTick:0,reloadTick:0,option:0,
      motion:{name:'stand',frameTick:0,angleIndex:0,telegraphTick:0,phaseTick:0},...extra};
    this.state.enemies.push(e); return e;
  }
  _updateEnemies() {
    const s = this.state, p = s.player;
    for (const e of s.enemies) {
      if (e.dead) continue;
      e.ageTicks++; e.t = e.ageTicks/SIM_HZ; e.hit = Math.max(0,e.hit-DT); e.motion.frameTick++; e.motion.phaseTick++;
      if (e.delayTicks > 0 && e.ageTicks < e.delayTicks) continue;
      if (e.scriptedBoss) {
        if (s.stage === 0) { e.x = s.train.x+45; e.y = s.train[e.trainPart]+e.trainOffset; if (Math.abs(e.y-70)<2) e.entering = false; }
        else if (e.entering) { e.y += 1; if (e.y >= 70) e.entering = false; }
        if (!e.entering) e.attackTick++;
      } else if (e.path) this._advancePath(e);
      else { e.x += finite(e.vx)*DT; e.y += finite(e.vy)*DT; }
      e.visible = e.x+e.w/2 >= 0 && e.x-e.w/2 <= W && e.y+e.h/2 >= 0 && e.y-e.h/2 <= H;
      e.everVisible ||= e.visible;
      if (e.everVisible && (e.y > H+e.h || e.x < -e.w*2 || e.x > W+e.w*2 || e.y < -e.h*3)) { e.dead = true; continue; }
      if (e.ageTicks > 18000) { e.dead = true; continue; }
      const directions=e.variant==='rotatingTurret'?28:16;
      e.motion.angleIndex = ((Math.round(Math.atan2(p.x-e.x,p.y-e.y)/TAU*directions)%directions)+directions)%directions;
      if(e.variant==='greenRobot') {
        e.motion.angleIndex=((Math.round(Math.atan2(p.x-(e.x-18),p.y-(e.y-15))/TAU*16)%16)+16)%16;
        e.motion.angleIndex2=((Math.round(Math.atan2(p.x-(e.x+18),p.y-(e.y-15))/TAU*16)%16)+16)%16;
      }
      this._enemyMotion(e);
      if (e.visible && e.fireTimer !== 9999 && !e.entering) this._enemyFire(e);
      if (e.visible && !e.ground && e.type !== 'boss' && p.lifeState === 'alive' && !this.options.invincible && p.invincible <= 0 &&
        Math.abs(p.x-e.x) < (p.hitW+e.hitW)/2 && Math.abs(p.y-e.y) < (p.hitH+e.hitH)/2) this._bodyHit();
    }
  }
  _advancePath(e) {
    const index = Math.min(e.pathIndex,e.path.length-1), step = e.path[index];
    if (e.variant === 'redbomb' && e.option === 10 && index === 2 && !e.aimedDive) {
      const ticks = Math.max(1,(this.state.player.y-e.y)/3); step[0] = clamp((this.state.player.x-e.x)/ticks,-4,4); e.aimedDive = true;
    }
    e.vx = step[0]*SIM_HZ; e.vy = step[1]*SIM_HZ; e.x += step[0]; e.y += step[1];
    if (++e.pathAge >= step[2] && e.pathIndex < e.path.length-1) { e.pathIndex++; e.pathAge = 0; e.reloadTick = 0; }
  }
  _enemyMotion(e) {
    let name = 'stand'; const y = e.y-e.h/2;
    if (e.variant === 'greenRobot') name = e.pathIndex === 1 ? 'walk-backward' : e.pathIndex === 2 ? 'walk-forward' : 'stand';
    else if (e.variant === 'windowGun') name = e.ageTicks < 370 || e.ageTicks >= 560 ? 'closed' : e.ageTicks < 380 ? 'opening' : e.ageTicks < 550 ? 'attacking' : 'closing';
    else if (e.variant === 'twoCannon' || e.variant === 'fourCannon') name = y > 0 && y < 120 ? 'attacking' : 'closed';
    else if (e.type === 'boss') name = e.entering ? 'stand' : 'attacking';
    else if (e.flying) name = 'flying';
    if (e.motion.name !== name) { e.motion.name = name; e.motion.frameTick = 0; }
    e.telegraph = e.motion.telegraphTick > 0 ? e.motion.telegraphTick/SIM_HZ : 0;
    if (e.motion.telegraphTick > 0) e.motion.telegraphTick--;
  }

  _bullet(x,y,angle,speed,color = '#ff8e34',r = 3) {
    if (this.state.bullets.length >= 700) return null;
    const b = {id:++this._uid,x,y,px:x,py:y,vx:Math.cos(finite(angle))*finite(speed),vy:Math.sin(finite(angle))*finite(speed),r,
      color,type:r > 3 ? 'big' : 'small',ageTicks:0,frameIndex:0,t:0};
    this.state.bullets.push(b); return b;
  }
  _vectorBullet(x,y,vx,vy,big = false) {
    const mul = DIFFICULTIES[this.state.difficulty].bullets;
    return this._bullet(x,y,Math.atan2(vy,vx),Math.hypot(vx,vy)*SIM_HZ*mul,'#ff9c32',big?6:3);
  }
  _aimed(x,y,offsetX = 0,offsetY = 0,big = false,divisor = 1) {
    const p = this.state.player, dx = p.x-14+offsetX-x, dy = p.y-13+offsetY-y, length = Math.hypot(dx,dy)||1;
    return this._vectorBullet(x,y,(dx/length*4+.3)/divisor,(dy/length*4+.3)/divisor,big);
  }
  _enemyFire(e) {
    const x = e.x-e.w/2, y = e.y-e.h/2, t = e.reloadTick;
    switch (e.variant) {
      case 'rotatingTurret': if (t%60 === 0) { this._aimed(x+5,y+10,0,0,false,1.5); e.motion.telegraphTick = 5; } e.reloadTick++; break;
      case 'windowGun':
        if (e.motion.name === 'attacking') { if (t%30 === 0) this._vectorBullet(x+10,y+10,t%60===0?1.5:-1.5,2); e.reloadTick++; } break;
      case 'twoCannon':
        if (e.motion.name === 'attacking') { if ([10,19,43,53].includes(t%155)) this._aimed(x+16,y+(t%155===10||t%155===43?20:11),0,16); e.reloadTick++; } break;
      case 'fourCannon':
        if (e.motion.name === 'attacking') { if (t%140===5) { this._aimed(x+12,y+3,41,11); this._aimed(x+12,y+3,-41,11); } e.reloadTick++; } break;
      case 'balloon':
        if (e.pathIndex === 2 || e.pathIndex === 4) { if (t===0||t===40) {this._vectorBullet(x+25,y+44,2,1); this._vectorBullet(x+9,y+44,-2,1);} e.reloadTick++; } break;
      case 'greenRobot':
        if (e.pathIndex === 1 && (y<50||y>77)) {
          if (t%180===0||t%180===6) { this._aimed(x+8,y+13,-25); this._aimed(x+48,y+13,-25); e.motion.telegraphTick=6; } e.reloadTick++;
        } break;
      case 'trumpFirst': case 'trumpSecond': case 'trumpThird': this._trainFire(e); break;
      // Turretcopters, red bombs, and flying gunners have no shooting method in
      // the reference. Do not invent generic aimed fire for every enemy.
    }
  }
  _trainFire(e) {
    const x=e.x-30,y=e.y-30,t=e.attackTick%180;
    if (e.variant !== 'trumpThird') {
      if (t===0||t===10) for (const ox of t===0?[10,46]:[5,51]) this._vectorBullet(x+ox,y+13,0,3);
      if (e.variant==='trumpFirst' && [60,90,120].includes(t)) {
        for (const barrel of [9,46]) for (const offset of t===120?[-100,100,0]:[-60,100]) this._aimed(x+barrel,y+13,offset,0,true);
      }
      if (e.variant==='trumpSecond' && (t===60||t===80)) {
        const ox=t===60?5:51;
        for (const sx of [-1,1]) for (const sy of [-1,1]) for (const [vx,vy] of [[1.5,2],[2,1.5],[.5,2.5],[2.5,.5]]) this._vectorBullet(x+ox,y+13,sx*vx,sy*vy,true);
      }
    } else {
      if ([1,7,12].includes(t)) for (const ox of [10,46]) for (const side of [-1,1]) this._vectorBullet(x+ox,y+13,side*(t===1?2:t===7?1.5:.3),1.5);
      if (t>=25&&t<=95&&t%10===5) { const v=[.3,.6,.9,.6,.3,.6,.9,.6][(t-25)/10]; this._vectorBullet(x+9,y+13,-v,3,true); this._vectorBullet(x+46,y+13,v,3,true); }
    }
    e.motion.phaseTick=t; e.motion.telegraphTick = [55,75,115].includes(t)?5:e.motion.telegraphTick;
  }

  _updateBullets() {
    const s=this.state,p=s.player;
    for (const b of s.bullets) {
      b.px=b.x; b.py=b.y; b.x+=b.vx*DT; b.y+=b.vy*DT; b.ageTicks++; b.t=b.ageTicks/SIM_HZ; b.frameIndex=Math.floor(b.ageTicks/3);
      // Resolve protection areas before a player hit, including a bullet that
      // crosses an active clone/flame/blast during this tick. Thrown barrels
      // and Ash's undetonated bomb do not provide premature protection.
      if (s.shots.some(shot=>!shot.dead&&shot.cancelsBullets&&shot.active!==false&&
          segmentBox(b.px,b.py,b.x,b.y,shot.x+shot.vx*DT,shot.y+shot.vy*DT,shot.w/2+b.r,shot.h/2+b.r))) {
        b.dead=true; continue;
      }
      if (!this.options.invincible && p.invincible<=0 && (p.lifeState==='alive'||p.lifeState==='stun') &&
          segmentBox(b.px,b.py,b.x,b.y,p.x,p.y,p.hitW/2+b.r,p.hitH/2+b.r)) {
        b.dead=true; this._hitPlayer(); if (s.mode!=='playing') break;
      }
    }
    s.bullets=s.bullets.filter(b=>!b.dead&&b.x>-40&&b.x<W+40&&b.y>-60&&b.y<H+40&&b.ageTicks<900);
  }
  _bodyHit() {
    const s=this.state,p=s.player;
    if (p.lifeState!=='alive') return;
    if (s.power>1) { s.power--; s.maxPowerAmmo=0; this._item(p.x,p.y-14,'power',{pickupDelay:30,vx:p.x<W/2?60:-60,vy:-60}); }
    else if (s.bombs>0) { s.bombs--; this._item(p.x,p.y-14,'bomb',{pickupDelay:30,vx:p.x<W/2?60:-60,vy:-60}); }
    this._cancelCharge(); p.lifeState='stun'; p.motion.lifeTick=0; p.motion.releaseTick=-1; this._setMotion('stun');
    this._effect('playerCollision',p.x,p.y,16); this._effect('playerStunned',p.x,p.y,64,{ownerId:'player'});
    this._emit('stun',{power:s.power,bombs:s.bombs});
  }
  _hitPlayer() {
    const s=this.state,p=s.player;
    if (s.mode!=='playing'||this.options.invincible||p.invincible>0||!['alive','stun'].includes(p.lifeState)) return false;
    const oldPower=s.power;
    s.lives=Math.max(0,s.lives-1); s.power=1; s.maxPowerAmmo=0; s.bombs=RULES.bombs;
    this._cancelCharge(); this._chargeRockets=null; p.lifeState='death'; p.motion.lifeTick=0; p.motion.releaseTick=-1;
    this._setMotion('death'); this._effect('playerDeath',p.x,p.y,24); s.shake=3;
    for(let i=0;i<Math.min(3,oldPower-1);i++) this._item(clamp(p.x+(i-1)*16,15,W-15),p.y-20,'power',{pickupDelay:80,vx:i%2?60:-60,vy:-60});
    this._emit('hit',{lives:s.lives});
    if (s.lives===0) { s.mode='gameover'; this._saveRecord(); this._emit('gameover',{score:s.score}); }
    return true;
  }
  _damageEnemy(e,damage) {
    const s=this.state;
    if (s.mode!=='playing'||e.dead||e.entering||damage<=0) return;
    e.hp=Math.max(0,e.hp-damage); e.hit=.05;
    if (e.hp>0) return;
    e.dead=true; s.kills++; s.stageKills++; this._award(e.score);
    this._effect(e.type==='boss'?'bossExplosion':e.variant==='greenRobot'?'largeExplosion':e.r>20?'mediumExplosion':'smallExplosion',e.x,e.y,e.type==='boss'?90:48);
    this._emit('kill',{enemy:e.type,variant:e.variant,x:e.x,y:e.y});
    if (e.drop) this._item(e.x,e.y,e.drop);
    if (e.type==='boss' && e===s.boss) {
      this.clearBullets(); s.shake=6; this._bossAdvanceTick=s.tick+60;
      if (this._bossIndex>=this._bossOrder.length-1) this._finishStage();
    }
  }

  _item(x,y,type,extra={}) {
    if (this.state.items.length>=50) return null;
    const i={id:++this._uid,x:finite(x),y:finite(y),type,t:0,ageTicks:0,frameIndex:0,
      vx:type==='coin'?0:60*(this._random()<.5?-1:1),vy:type==='coin'?24:60,pickupDelay:0,...extra};
    this.state.items.push(i); return i;
  }
  _updateItems() {
    const s=this.state,p=s.player;
    for(const i of s.items) {
      i.ageTicks++; i.t=i.ageTicks/SIM_HZ; i.frameIndex=Math.floor(i.ageTicks/4); i.x+=i.vx*DT; i.y+=i.vy*DT;
      if(i.type!=='coin') {
        if(i.x<20&&i.vx<0||i.x>W-20&&i.vx>0)i.vx=-i.vx;
        if(i.y<51&&i.vy<0||i.y>228&&i.vy>0)i.vy=-i.vy;
      }
      if(i.ageTicks>=i.pickupDelay && ['alive','stun'].includes(p.lifeState) && Math.abs(p.x-i.x)<15&&Math.abs(p.y-i.y)<12) {
        i.dead=true;
        if(i.type==='power') {
          if(s.power===4) {s.maxPowerAmmo=s.maxPowerAmmoMax;this._award(RULES.excessPowerScore);this._emit('pickup',{item:'power',power:4});}
          else this.addPower();
        }else if(i.type==='bomb') {
          if(s.bombs===RULES.maxBombs)this._award(RULES.excessBombScore);else s.bombs++;
          this._emit('pickup',{item:'bomb',bombs:s.bombs});
        }else {this._award(RULES.coinScore);this._emit('pickup',{item:'coin'});}
      }
    }
    s.items=s.items.filter(i=>!i.dead&&i.ageTicks<2400&&i.y<H+30);
  }

  _award(points) {
    const s=this.state; s.score+=Math.max(0,Math.round(finite(points))); s.hiScore=Math.max(s.hiScore,s.score);
    if(!this._extendAwarded&&s.score>=RULES.extendScore) {
      this._extendAwarded=true;this.addLife();this._text('1UP',s.player.x,s.player.y-22,'#ffff80');this._emit('pickup',{item:'life',lives:s.lives});
    }
  }
  _effect(type,x,y,durationTicks,extra={}) {
    const s=this.state;
    if(s.effects.length>=140)s.effects.shift();
    const e={id:++this._uid,type,x,y,ageTicks:0,elapsedTicks:0,durationTicks,character:s.character,direction:0,phase:0,scale:1,...extra};
    s.effects.push(e);return e;
  }
  _text(text,x,y,color='#fff') {
    if(this.state.texts.length>=20)this.state.texts.shift();
    this.state.texts.push({x,y,text,color,life:.8});
  }
  _updateEffects() {
    const s=this.state;
    for(const e of s.effects) {e.ageTicks++;e.elapsedTicks=e.ageTicks;if(e.ownerId==='player'){e.x=s.player.x;e.y=s.player.y-16;}e.x+=finite(e.vx)*DT;e.y+=finite(e.vy)*DT;}
    s.effects=s.effects.filter(e=>e.ageTicks<e.durationTicks);
    for(const t of s.texts){t.life-=DT;t.y-=.15;}s.texts=s.texts.filter(t=>t.life>0);
    for(const p of s.particles){p.life-=DT;p.x+=finite(p.vx)*DT;p.y+=finite(p.vy)*DT;}s.particles=s.particles.filter(p=>p.life>0);
  }
  snapshot() {
    const s=this.state;
    return {mode:s.mode,character:s.character,stage:s.stage,stageTime:s.stageTime,tick:s.tick,stageTick:s.stageTick,score:s.score,lives:s.lives,bombs:s.bombs,power:s.power,
      maxPowerAmmo:s.maxPowerAmmo,charge:s.charge,player:{...s.player,motion:{...s.player.motion}},enemies:s.enemies.length,bullets:s.bullets.length,shots:s.shots.length,
      boss:s.boss?{hp:s.boss.hp,maxHp:s.boss.maxHp,phase:s.boss.phase,variant:s.boss.variant}:null};
  }
}
