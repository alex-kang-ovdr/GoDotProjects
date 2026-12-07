import { CLASS_MAP, STAGES, SHOP } from './data.js';
import { MOTION_HZ, MOTION_PROFILES, getMove, SPELLS, SPELL_EFFECTS, CLASS_SPELLS, SPELL_BASE, CLASS_ITEMS, ITEM_NAMES } from './motion.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const sign = v => v < 0 ? -1 : 1;
const ITEM_IDS = ['potion', 'dagger', 'oil'];
const LOOP_STATES = new Set(['idle','walk','run','crouch','crouchWalk','guard','jump']);
const ENEMY_DATA = {
  goblin: { hp: 52, speed: 137, damage: 11, range: 75, xp: 22, gold: 10 },
  skeleton: { hp: 64, speed: 122, damage: 13, range: 86, xp: 26, gold: 12 },
  orc: { hp: 96, speed: 111, damage: 17, range: 96, xp: 35, gold: 16 },
  ogre: { hp: 390, speed: 95, damage: 25, range: 147, xp: 130, gold: 58 },
  dragon: { hp: 1080, speed: 74, damage: 29, range: 190, xp: 450, gold: 180 }
};
// Authored presentation anchors in world units. Preserve the source FX pivots;
// these torso/shield heights are never used by collision or damage logic.
const ENEMY_HIT_HEIGHT={goblin:67,skeleton:82,orc:100,ogre:180,dragon:50};
const PLAYER_BODY_HEIGHT_PX={fighter:74,cleric:77,dwarf:65,elf:68,mage:79,thief:76};
const PRESENTATION_PIXEL_SCALE=.4;
function enemyHitHeight(enemy){
  const altitude=enemy.z||0,down=altitude===0&&['knockdown','getup'].includes(enemy.state);
  return (down?25:ENEMY_HIT_HEIGHT[enemy.kind]||82)+altitude;
}
function playerHitHeight(player,shield=false){
  const altitude=player.z||0,down=altitude===0&&['knockdown','getup'].includes(player.action||player.state);
  const bodyHeight=PLAYER_BODY_HEIGHT_PX[player.classId]||PLAYER_BODY_HEIGHT_PX.fighter;
  return (down&&!shield?25:Math.round(bodyHeight*(shield?.60:.55)/PRESENTATION_PIXEL_SCALE))+altitude;
}

/** Canvas-independent belt-scrolling combat simulation. All coordinates use feet positions. */
export class Game {
  constructor({ onEvent } = {}) {
    this.onEvent = onEvent || (() => {});
    this.options = { godmode: false, infiniteMagic: false, hitboxes: false, ai: true, speed: 1 };
    this.seed = 1936;
    this.nextId = 1;
    this.time = 0;
    this.visualTime = 0;
    this.visualTick = 0;
    this.mode = 'title';
    this.difficulty = 'normal';
    this.classId = 'fighter';
    this.score = this.gold = this.kills = this.combo = this.bestCombo = 0;
    this.comboTimer = 0;
    this.selectedItem = 0;
    this.inventory = { potion: 0, dagger: 8, oil: 3, hammer: 8, arrow: -1, sling: -1 };
    this._resetControls();
    this.weaponLevel = 0;
    this.player = this._makePlayer('fighter');
    this.stageIndex = 0;
    this.route = null;
    this._loadStage('road', true);
  }

  _random() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  _emit(type, extra = {}) { this.onEvent({ type, ...extra }); }
  _sound(name) { this._emit('sound', { name }); }
  _toast(text) { this._emit('toast', { text }); }
  _setMode(mode) { this.mode = mode; this._emit('mode', { mode }); }
  _makePlayer(classId) {
    const c = CLASS_MAP[classId] || CLASS_MAP.fighter;
    return { id: 'player', kind: 'player', classId: c.id, x: 180, y: 545, z: 0, vz: 0,
      facing: 1, hp: c.hp, maxHp: c.hp, mp: Object.values(SPELL_BASE[c.id]||{}).reduce((a,b)=>a+b,0), maxMp: Object.values(SPELL_BASE[c.id]||{}).reduce((a,b)=>a+b,0), state: 'idle', anim: 0,
      spellSlots: {...SPELL_BASE[c.id]}, spellMax: {...SPELL_BASE[c.id]}, action: null, actionTick: 0, actionDurationTicks: 0, actionPhase: 'idle',
      actionSerial: 0, hitTargets: new Set(), actionConnected: false, crouching: false, running: false, airJumps: 0, airTurned: false, guardCounter: 0, buffTimer: 0, invisibleTimer: 0,
      attackTime: 0, attackDuration: 0, attackIndex: 0, invuln: 0, telegraph: 0,
      level: 1, xp: 0, nextLevel: 110, damage: c.damage, speed: c.speed, range: MOTION_PROFILES[c.id].range,
      dead: false, deathTime: 0, actionTimer: 0, attackCooldown: 0, magicCooldown: 0,
      dashCooldown: 0, itemCooldown: 0, comboWindow: 0, attackStep: 0, knockV: 0,
      dashX: 1, dashY: 0, guarding: false, weaponLevel: 0 };
  }

  start(classId = 'fighter', difficulty = 'normal') {
    this.classId = CLASS_MAP[classId] ? classId : 'fighter';
    this.difficulty = ['easy', 'normal', 'hard'].includes(difficulty) ? difficulty : 'normal';
    this.damageScale = this.difficulty === 'easy' ? 0.7 : this.difficulty === 'hard' ? 1.25 : 1;
    this.seed = 1936;
    this.time = 0;
    this.visualTime = 0;
    this.visualTick = 0;
    this.score = 0; this.gold = 25; this.kills = 0; this.combo = 0; this.bestCombo = 0;
    this.comboTimer = 0; this.weaponLevel = 0; this.route = null; this.selectedItem = 0;
    this.inventory = { potion: 0, dagger: 8, oil: 3, hammer: 8, arrow: -1, sling: -1 };
    this._resetControls();
    this.player = this._makePlayer(this.classId);
    this.stageIndex = 0;
    this._loadStage('road');
    this._setMode('playing');
  }
  restart() { this.start(this.classId, this.difficulty); }
  pause() { if (this.mode === 'playing') this._setMode('paused'); }
  resume() { if (this.mode === 'paused') this._setMode('playing'); }

  _loadStage(id, preview = false) {
    this.stage = STAGES[id] || STAGES.road;
    this.stageIndex = id === 'road' ? 0 : id === 'dragon' ? 2 : 1;
    this.camera = 0;
    this.enemies = []; this.props = []; this.pickups = []; this.projectiles = []; this.spellAreas = [];
    this.effects = []; this.floaters = []; this.shake = 0; this.hitstop = 0;
    this.stageProgress = 0; this.exitReady = false; this.stageComplete = false;
    this.pendingComplete = 0; this.boss = null;
    this.anchors = id === 'dragon' ? [0, this.stage.width - 960] : [0, 820, this.stage.width - 960];
    this.encounter = { index: -1, total: this.anchors.length, locked: false, remaining: 0 };
    Object.assign(this.player, { x: 180, y: 545, z: 0, vz: 0, facing: 1, state: 'idle', dead: false,
      actionTimer: 0, attackTime: 0, attackCooldown: 0, magicCooldown: 0, dashCooldown: 0,
      itemCooldown: 0, invuln: 1.2, knockV: 0, guarding: false });
    this._resetControls();
    this.player.action=null;this.player.actionTick=0;this.player.actionPhase='idle';this.player.crouching=false;this.player.running=false;this.player.airJumps=0;
    this.banner = { text: this.stage.english, sub: this.stage.subtitle, time: preview ? 0 : 3 };
    for (let i = 0; i < 5; i++) {
      const x = 380 + i * (this.stage.width - 650) / 5;
      this.props.push({ id: this.nextId++, kind: i % 3 === 1 ? 'chest' : 'barrel', x, y: i % 2 ? 609 : 452, hp: i % 3 === 1 ? 38 : 24, opened: false });
    }
    if (!preview) this._beginEncounter(0);
    this._emit('stage', { stage: this.stage.id, stageIndex: this.stageIndex });
  }

  _beginEncounter(index) {
    if (index >= this.anchors.length) return;
    this.encounter = { index, total: this.anchors.length, locked: true, remaining: 0 };
    const anchor = this.anchors[index];
    const final = index === this.anchors.length - 1;
    let kinds;
    if (final) kinds = this.stage.id === 'dragon' ? ['dragon'] : [this.stage.boss, this.stage.id === 'crypt' ? 'skeleton' : 'goblin', this.stage.id === 'crypt' ? 'skeleton' : 'goblin'];
    else if (this.stage.id === 'crypt') kinds = index === 0 ? ['skeleton', 'skeleton', 'skeleton'] : ['skeleton', 'orc', 'skeleton', 'skeleton'];
    else if (this.stage.id === 'forest') kinds = index === 0 ? ['goblin', 'orc', 'goblin'] : ['orc', 'goblin', 'orc', 'goblin'];
    else if (this.stage.id === 'dragon') kinds = ['orc', 'skeleton', 'orc', 'goblin'];
    else kinds = index === 0 ? ['goblin', 'goblin', 'goblin'] : ['goblin', 'orc', 'goblin'];
    kinds.forEach((kind, n) => this._spawn(kind, anchor + (kind === 'dragon' ? 740 : 560 + n * 93), 470 + n % 3 * 68, final && n === 0));
    this.encounter.remaining = kinds.length;
    if (final) {
      this.banner = { text: this.stage.id === 'dragon' ? 'THE CRIMSON DRAGON' : 'DANGER · AREA GUARDIAN', sub: '공격 예고를 보고 피하거나 가드하세요', time: 2.6 };
      this._sound('boss');
    } else if (index > 0) this.banner = { text: 'AMBUSH', sub: '모든 적을 쓰러뜨리고 길을 여세요', time: 1.6 };
  }

  _spawn(kind = 'goblin', x = this.camera + 740, y = 540, boss = false) {
    kind = ENEMY_DATA[kind] ? kind : 'goblin';
    const d = ENEMY_DATA[kind];
    const hpScale = (this.difficulty === 'easy' ? 0.83 : this.difficulty === 'hard' ? 1.16 : 1) * (1 + this.stageIndex * 0.1);
    const e = { id: this.nextId++, kind, x: clamp(x, this.camera + 45, this.camera + 885), y: clamp(y, 440, 628), z: 0,
      facing: -1, hp: Math.round(d.hp * hpScale), maxHp: Math.round(d.hp * hpScale), mp: 0, maxMp: 0,
      state: 'idle', anim: this._random() * 2, attackTime: 0, attackDuration: 0.35, attackIndex: 0,
      invuln: 0, telegraph: 0, telegraphMax: 0, telegraphKind: 'melee', telegraphRange: d.range,
      elite: boss, boss: boss || kind === 'dragon', dead: false, deathTime: 0, cooldown: 0.7 + this._random() * 0.8,
      speed: d.speed, damage: d.damage, range: d.range, xp: d.xp, gold: d.gold, hurtTimer: 0,
      knockV: 0, attacks: 0, orbit: (this._random() - 0.5) * 55 };
    this.enemies.push(e);
    if (e.boss) this.boss = e;
    return e;
  }

  update(dt, input = {}) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (this.mode === 'title') {
      this.time += Math.min(dt, 0.1); this.visualTick += Math.min(dt, 0.1)*MOTION_HZ;this.visualTime=this.visualTick/MOTION_HZ; this.player.anim += dt;
      return;
    }
    if (this.mode !== 'playing') return;
    this._captureInput(input);
    let remaining = Math.min(dt, 0.1) * clamp(Number(this.options.speed) || 1, 0.25, 2);
    let first = true;
    while (remaining > 0.000001 && this.mode === 'playing') {
      const step = Math.min(remaining, 1 / 60);
      const frameInput = this._inputState;
      this._step(step, frameInput);
      remaining -= step; first = false;
    }
  }

  _step(dt, input) {
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 24);
    if (this.banner) this.banner.time = Math.max(0, this.banner.time - dt);
    this.comboTimer -= dt;
    if (this.comboTimer <= 0) this.combo = 0;
    if (this.hitstop > 0) { this.hitstop = Math.max(0,this.hitstop-dt); return; }
    this.visualTick += dt*MOTION_HZ;this.visualTime=this.visualTick/MOTION_HZ;
    this._tickVisuals(dt);
    if (this.stageComplete) {
      this.pendingComplete -= dt;
      if (this.pendingComplete <= 0) {
        if (this.stage.id === 'dragon') { this._sound('win'); this._setMode('victory'); }
        else this._setMode('shop');
      }
      return;
    }
    this._tickPlayer(dt, input);
    if (this.mode !== 'playing') return;
    for (const e of this.enemies) this._tickEnemy(e, dt);
    this._tickProjectiles(dt);
    this._tickSpellAreas(dt);
    this._tickPickups(dt, input);
    this.enemies = this.enemies.filter(e => !e.dead || e.deathTime < 1.35);
    this.encounter.remaining = this.enemies.filter(e => !e.dead).length;
    if (this.encounter.locked && this.encounter.remaining === 0) {
      this.encounter.locked = false;
      this.score += 200;
      this._syncCharges();
      this.banner = { text: 'GO!', sub: '오른쪽으로 이동하세요', time: 1.5 };
      if (this.encounter.index === this.anchors.length - 1) {
        this.exitReady = true;
        // The final boss closes the quest immediately; ordinary stages retain their walk-off exit.
        if (this.stage.id === 'dragon') { this._completeStage(); return; }
      }
    }
    if (!this.encounter.locked && !this.exitReady) {
      const next = this.encounter.index + 1;
      if (next < this.anchors.length && this.player.x > this.anchors[next] + 150) this._beginEncounter(next);
    }
    const anchor = this.anchors[Math.max(0, this.encounter.index)];
    const maxX = this.encounter.locked ? anchor + 880 : this.stage.width - 45;
    this.player.x = clamp(this.player.x, Math.max(40, anchor + 32), maxX);
    let targetCamera = clamp(this.player.x - 350, 0, this.stage.width - 960);
    if (this.encounter.locked) targetCamera = anchor;
    this.camera += (targetCamera - this.camera) * Math.min(1, dt * 7);
    if (Math.abs(this.camera - targetCamera) < 0.1) this.camera = targetCamera;
    this.stageProgress = clamp(this.player.x / (this.stage.width - 60), 0, 1);
    if (this.exitReady && this.player.x >= this.stage.width - 125) this._completeStage();
  }

  _resetControls() {
    this._inputState={x:0,y:0,attack:false,jumpHeld:false};this._previousAttack=false;this._previousDir={x:0,y:0};
    this._directionHistory=[];this._inputHistory=[];this._commands=[];this._lastTap={dir:0,time:-9};this._lastJump=-9;this._lastAttack=-9;this._commandStamp=-9;
    this._wheelState={open:false,page:0,index:0};this._selection={kind:'item',id:'none'};
  }
  _syncCharges() {
    const p=this.player;if(!p)return;
    p.mp=Object.values(p.spellSlots||{}).reduce((a,b)=>a+b,0);p.maxMp=Object.values(p.spellMax||{}).reduce((a,b)=>a+b,0);
  }
  _restoreSpells(full=false) {
    const p=this.player;
    for(const [level,base] of Object.entries(p.spellMax||{}))p.spellSlots[level]=full?base:Math.max(p.spellSlots[level]||0,base);
    this._syncCharges();
  }
  get wheel() {
    const p=this.player,items=(CLASS_ITEMS[p.classId]||[]).map(id=>({id,name:ITEM_NAMES[id],english:id.toUpperCase(),kind:'item',count:['none','shield','arrow','sling'].includes(id)?-1:this.inventory[id]||0}));
    const spells=(CLASS_SPELLS[p.classId]||[]).map(id=>({...SPELLS[id],kind:'spell',count:p.spellSlots[SPELLS[id].level]||0}));
    const pages=[{id:'items',name:'ITEMS',entries:items}];for(let i=0;i<spells.length;i+=4)pages.push({id:`spells${i/4+1}`,name:`SPELLS ${i/4+1}`,entries:spells.slice(i,i+4)});
    const page=Math.min(this._wheelState.page,pages.length-1),entries=pages[page].entries,index=this._wheelState.index%entries.length;
    return {open:this._wheelState.open,page,index,pages,entries,selected:entries[index]};
  }
  get selection() {
    const all=this.wheel.pages.flatMap(p=>p.entries);return all.find(e=>e.kind===this._selection.kind&&e.id===this._selection.id)||all[0];
  }
  _queueCommand(name,extra={}) {
    if(name==='attack')this._commands=this._commands.filter(c=>c.name!=='attack');
    this._commands.push({name,time:this.time,expires:this.time+.24,...extra});this._commands=this._commands.slice(-10);
    this._inputHistory.push({name,tick:Math.round(this.time*60)});this._inputHistory=this._inputHistory.slice(-12);
  }
  _hasMotion(kind,facing) {
    const h=this._directionHistory.filter(d=>d.time>=Math.max(this.time-.4,this._commandStamp));
    if(kind==='rise'){let down=false;for(const d of h){if(d.y===1)down=true;else if(down&&d.y===-1)return true;}return false;}
    let phase=0;for(const d of h){const x=d.x*facing;if(phase===0&&d.y===1&&x<=0)phase=1;else if(phase===1&&d.y===1&&x===1)phase=2;else if(phase>=1&&d.y===0&&x===1)return true;}return false;
  }
  _captureInput(input) {
    const p=this.player,dx=Math.abs(input.x||0)>.35?sign(input.x):0,dy=Math.abs(input.y||0)>.35?sign(input.y):0;
    const attack=!!input.attack,attackEdge=input.attackPressed===undefined?attack&&!this._previousAttack:!!input.attackPressed;
    const jump=!!input.jump;if(dx||dy||attackEdge||jump||input.cycle||input.item||input.magic||input.dash||input.guard||input.backstep||input.slide||input.charge||input.rise||input.desperate)p.previewLoop=null;this._inputState={...input,x:clamp(Number(input.x)||0,-1,1),y:clamp(Number(input.y)||0,-1,1),attack,jumpHeld:!!input.jumpHeld};
    if(dx!==this._previousDir.x||dy!==this._previousDir.y){this._directionHistory.push({x:dx,y:dy,time:this.time});this._directionHistory=this._directionHistory.slice(-16);this._inputHistory.push({name:`${dx},${dy}`,tick:Math.round(this.time*60)});this._inputHistory=this._inputHistory.slice(-12);}
    if(dx&&dx!==this._previousDir.x){if(this._lastTap.dir===dx&&this.time-this._lastTap.time<.26&&this._previousDir.x===0)this._queueCommand('run',{dir:dx});this._lastTap={dir:dx,time:this.time};}
    this._inputState.guardRequested=!!input.guard||(MOTION_PROFILES[p.classId].shield&&attack&&!attackEdge&&dx*p.facing<0);
    // B belongs to the open circle. Outside it, simultaneous A+B takes priority
    // over the separate A-then-B backstep command.
    const circleOpen=this._wheelState.open||!!input.cycle;
    const desperate=!circleOpen&&(!!input.desperate||(attackEdge&&(jump||input.jumpHeld&&this.time-this._lastJump<.08))||(jump&&attack&&this.time-this._lastAttack<.08));
    if(input.cycle)this._queueCommand('cycle');if(input.item)this._queueCommand('item');if(input.interact)this._queueCommand('interact');
    if(desperate)this._queueCommand('desperate');
    else {
      if(jump){if(circleOpen)this._queueCommand('wheelPage');else if(this._hasMotion('quarter',p.facing)){this._queueCommand('slide');this._commandStamp=this.time;}else if((this.time-this._lastJump<.23&&p.z<65)||(p.z===0&&this.time-this._lastAttack<.23))this._queueCommand('backstep');else this._queueCommand('jump',{high:dy<0,crouch:dy>0});}
      if(attackEdge){if(this._hasMotion('rise',p.facing)){this._queueCommand('rise');this._commandStamp=this.time;}else if(this._hasMotion('quarter',p.facing)){this._queueCommand('charge');this._commandStamp=this.time;}else this._queueCommand('attack',{forward:dx*p.facing>0,down:dy>0,dir:dx});}
    }
    for(const key of ['backstep','crouch','slide','charge','rise'])if(input[key])this._queueCommand(key);
    if(input.dash)this._queueCommand('run',{dir:dx||p.facing});if(input.magic)this._queueCommand('magic');
    if(attackEdge)this._lastAttack=this.time;if(jump&&!circleOpen)this._lastJump=this.time;this._previousAttack=attack;this._previousDir={x:dx,y:dy};
  }
  _startAction(name,extra={}) {
    const p=this.player,m=getMove(p.classId,name);
    p.action=name;p.actionTick=0;p.actionDurationTicks=m.totalTicks;p.actionPhase=m.startupTicks?'startup':m.activeTicks?'active':'recovery';p.actionSerial++;
    p.chainNext=0;p.chainWindow=0;p.actionTimer=m.totalTicks/60;p.attackDuration=m.totalTicks/60;p.attackTime=0;p.anim=0;p.hitTargets=new Set();p.actionConnected=false;p.desperatePaid=false;p.actionExtra=extra;
    p.guarding=false;p.itemGuard=false;p.running=false;p.state=['cast','backstep','slide','hurt','knockdown','getup','pickup','land'].includes(name)?name:'attack';
    if(name==='backstep'){p.z=0;p.vz=0;p.crouching=false;}
    if(name==='rise'){p.z=Math.max(p.z,1);p.vz=405;p.crouching=false;}
    if(name==='slide'){p.z=0;p.vz=0;p.crouching=true;}
    if(name==='downAttack')p.vz=Math.min(p.vz,-130);
    if(m.normal){p.attackIndex=m.chainIndex-1;p.attackStep=p.attackIndex;p.comboWindow=.5;}
    if(['desperate','turnUndead','cast'].includes(name))this._sound('spell');else if(!['hurt','knockdown','getup','land','pickup'].includes(name))this._sound(name==='backstep'?'jump':'slash');
  }
  _actionCanCancel(name) {
    const p=this.player;if(!p.action)return true;const m=getMove(p.classId,p.action);
    if(name==='desperate')return !['knockdown','getup'].includes(p.action);
    if(name==='rise'&&p.classId!=='mage'&&p.action==='charge')return p.actionTick>=m.startupTicks;
    if(name==='item'&&p.classId==='elf'&&p.action==='rise')return true;
    if(p.action==='backstep')return ['dwarf','thief','mage'].includes(p.classId)&&p.actionTick>=m.cancelTick;
    if(['hurt','knockdown','getup','cast','turnUndead','desperate'].includes(p.action))return false;
    if(name==='attack'&&m.normal)return p.actionConnected&&p.actionTick>=m.cancelTick;
    if(['charge','rise','backstep','slide'].includes(name))return p.actionTick>=m.cancelTick;
    return false;
  }
  _consumeCommands() {
    const p=this.player,profile=MOTION_PROFILES[p.classId];this._commands=this._commands.filter(c=>c.expires>=this.time);
    const priority={cycle:100,wheelPage:99,desperate:95,backstep:90,rise:85,charge:80,slide:75,magic:65,item:60,jump:55,crouch:54,attack:50,interact:45,run:40};
    const sorted=[...this._commands].sort((a,b)=>(priority[b.name]||0)-(priority[a.name]||0));
    for(const command of sorted){const name=command.name;
      if(name==='cycle'){if(!this._wheelState.open){this._wheelState.open=true;const w=this.wheel;const page=w.pages.findIndex(q=>q.entries.some(e=>e.id===this._selection.id&&e.kind===this._selection.kind));this._wheelState.page=Math.max(0,page);this._wheelState.index=Math.max(0,this.wheel.entries.findIndex(e=>e.id===this._selection.id));}else this._wheelState.index=(this._wheelState.index+1)%this.wheel.entries.length;this._removeCommand(command);continue;}
      if(name==='wheelPage'){if(this._wheelState.open){this._wheelState.page=(this._wheelState.page+1)%this.wheel.pages.length;this._wheelState.index=0;}this._removeCommand(command);continue;}
      if(name==='item'&&this._wheelState.open){const e=this.wheel.selected;this._selection={id:e.id,kind:e.kind};this.selectedItem=Math.max(0,ITEM_IDS.indexOf(e.id));this._wheelState.open=false;this._removeCommand(command);continue;}
      if(name==='attack'&&this._wheelState.open){this._selection={id:this.wheel.selected.id,kind:this.wheel.selected.kind};this._wheelState.open=false;}
      if(!this._actionCanCancel(name))continue;
      let accepted=false;
      if(name==='desperate'){if(p.classId==='cleric'){this._startAction('turnUndead');accepted=true;}else if(p.classId!=='mage'&&p.hp>Math.max(6,Math.ceil(p.maxHp*.06))){this._startAction('desperate');accepted=true;}else this._removeCommand(command);}
      else if(name==='magic'){accepted=this._cast();this._removeCommand(command);}
      else if(name==='item'){accepted=this._useItem();this._removeCommand(command);}
      else if(name==='backstep'){this._startAction('backstep');accepted=true;}
      else if(name==='slide'&&p.z===0){this._startAction('slide');accepted=true;}
      else if(['charge','rise'].includes(name)){if(p.classId!=='mage'&&p.z===0){this._startAction(name);p.crouching=false;accepted=true;}else this._removeCommand(command);}
      else if(name==='crouch'&&p.z===0){p.crouching=!p.crouching;p.state=p.crouching?'crouch':'idle';p.action=null;accepted=true;}
      else if(name==='run'&&p.z===0&&!p.crouching){p.action=null;p.running=true;p.facing=command.dir;p.runDir=command.dir;p.runBumped=new Set();p.state='run';accepted=true;}
      else if(name==='jump'){
        if(p.crouching&&p.z===0){p.crouching=false;p.state='idle';accepted=true;}
        else if(command.crouch&&p.z===0){p.crouching=true;p.running=false;p.state='crouch';accepted=true;}
        else if(p.z===0||(p.classId==='thief'&&p.airJumps<2)){const run=p.running;p.action=null;p.z=Math.max(1,p.z);p.vz=profile.jumpSpeed*(command.high?1.2:1);p.airJumps++;p.airTurned=false;p.airRun=run;p.airDirection=p.facing;p.running=false;p.state='jump';p.anim=0;this._sound('jump');accepted=true;}
        else this._removeCommand(command);
      }else if(name==='interact'){accepted=this._interact()||this._pickupNear();if(!accepted)this._removeCommand(command);}
      else if(name==='attack'){
        let action='normal1';const previous=p.action,oldMove=previous&&getMove(p.classId,previous);
        if(p.z>0)action=command.down?'downAttack':'jumpAttack';
        else if(p.running)action='dashAttack';else if(p.crouching)action='crouchAttack';
        else if(this._pickupNear()) {this._startAction('pickup');accepted=true;}
        else if(this._groundTarget())action='groundAttack';
        else if(oldMove?.normal&&p.actionConnected&&oldMove.chainIndex<profile.chain)action=`normal${oldMove.chainIndex+1}`;
        else if(p.chainNext&&p.chainWindow>0)action=`normal${p.chainNext}`;
        else if(command.forward)action='heavy';
        if(!accepted){if(command.dir&&p.z===0&&!oldMove?.normal)p.facing=command.dir;this._startAction(action);accepted=true;}
      }
      if(accepted){this._removeCommand(command);break;}
    }
  }
  _removeCommand(command){this._commands=this._commands.filter(c=>c!==command);}
  _groundTarget(){const p=this.player;return this.enemies.some(e=>!e.dead&&['knockdown','getup'].includes(e.state)&&Math.abs(e.x-p.x)<p.range+30&&Math.abs(e.y-p.y)<48);}
  _tickPlayer(dt,input) {
    const p=this.player,profile=MOTION_PROFILES[p.classId];p.anim+=dt;p.invuln=Math.max(0,p.invuln-dt);p.guardCounter=Math.max(0,p.guardCounter-dt);p.buffTimer=Math.max(0,p.buffTimer-dt);p.invisibleTimer=Math.max(0,p.invisibleTimer-dt);
    for(const key of ['attackCooldown','magicCooldown','dashCooldown','itemCooldown','comboWindow','chainWindow'])p[key]=Math.max(0,p[key]-dt);
    if(this.options.infiniteMagic)this._restoreSpells(true);if(this.options.godmode)p.hp=p.maxHp;if(p.hp<=0){this._playerDead();return;}
    const wasAir=p.z>0;if(wasAir||p.vz>0){p.vz-=1450*dt;p.z+=p.vz*dt;if(p.z<=0){p.z=0;p.vz=0;p.airJumps=0;p.airRun=false;this._fx('dust',p.x,p.y,{radius:16,life:.2});if(!p.action||['jumpAttack','downAttack','rise'].includes(p.action))this._startAction('land');}}
    p.x+=p.knockV*dt;p.knockV*=Math.exp(-10*dt);
    if(p.action)this._advanceAction(dt);
    if(p.previewLoop&&!this._commands.length){p.state=p.previewLoop;return;}
    let ix=input.x||0,iy=input.y||0;const len=Math.hypot(ix,iy);if(len>1){ix/=len;iy/=len;}
    if(p.guarding&&p.guardCounter>0&&ix*p.facing>.3&&(input.attack||input.guard)){this._startAction('rise');p.guardCounter=0;}
    if(!p.action){
      p.guarding=profile.shield&&!!(input.guardRequested||p.itemGuard)&&p.z===0;
      if(p.guarding){p.running=false;p.state='guard';if(ix*p.facing>0)ix=0;p.x+=ix*p.speed*.18*dt;p.y+=iy*p.speed*.14*dt;}
      else if(p.z>0){if(Math.abs(ix)>.3&&sign(ix)!==p.airDirection&&!p.airTurned){p.airDirection=sign(ix);p.facing=p.airDirection;p.airTurned=true;}p.x+=(p.airRun?p.airDirection*p.speed*1.55:ix*p.speed*.7)*dt;p.y+=iy*p.speed*.32*dt;p.state='jump';}
      else if(p.running){if(len<.1||ix*p.runDir<-.2)p.running=false;else{p.x+=ix*p.speed*profile.runScale*dt;p.y+=iy*p.speed*profile.runScale*.63*dt;p.state='run';this._runCollision();}}
      if(!p.guarding&&p.z===0&&!p.running){if(Math.abs(ix)>.15)p.facing=sign(ix);const speed=p.speed*(p.crouching?.32:1);p.x+=ix*speed*dt;p.y+=iy*speed*.63*dt;p.state=p.crouching?(len>.1?'crouchWalk':'crouch'):(len>.1?'walk':'idle');}
    }
    if(p.z>0&&p.action&&['jumpAttack','downAttack','useItem'].includes(p.action)){if(Math.abs(ix)>.3&&sign(ix)!==p.airDirection&&!p.airTurned){p.airDirection=sign(ix);p.facing=p.airDirection;p.airTurned=true;}p.x+=(p.airRun?p.airDirection*p.speed*1.55:ix*p.speed*.55)*dt;p.y+=iy*p.speed*.24*dt;}
    this._consumeCommands();p.y=clamp(p.y,422,640);this._syncCharges();
  }
  _advanceAction(dt){
    const p=this.player,m=getMove(p.classId,p.action),old=p.actionTick;p.actionTick=Math.min(m.totalTicks,p.actionTick+dt*60);p.attackTime=p.actionTick/60;p.actionTimer=(m.totalTicks-p.actionTick)/60;
    p.actionPhase=p.actionTick<m.startupTicks?'startup':p.actionTick<m.startupTicks+m.activeTicks?'active':'recovery';
    if(p.action==='backstep'&&p.actionPhase==='active')p.x-=p.facing*MOTION_PROFILES[p.classId].backstepSpeed*dt;
    else if(m.travel&&p.actionPhase==='active')p.x+=p.facing*m.travel*dt;
    if(p.action==='slide'&&this._inputState.jumpHeld&&p.actionTick>=m.startupTicks+m.activeTicks-1&&p.actionTick<45){p.actionTick=Math.min(p.actionTick,m.startupTicks+m.activeTicks-2);p.slideExtended=(p.slideExtended||0)+dt;if(p.slideExtended>.34)p.actionTick=m.startupTicks+m.activeTicks;}
    const windows=m.hitWindows||[[m.startupTicks,m.startupTicks+m.activeTicks]];
    for(let index=0;index<windows.length;index++){const [start,end]=windows[index];if(p.actionTick>=start&&old<end&&m.activeTicks>0){
      if(['cast','useItem','pickup'].includes(p.action)){if(!p.hitTargets.has('effect')){p.hitTargets.add('effect');if(p.action==='cast')this._resolveSpell(p.actionExtra.spell);else if(p.action==='useItem')this._resolveItem(p.actionExtra.item);}}
      else this._resolvePlayerAttack(index);
    }}
    if(p.actionTick>=m.totalTicks){const previous=p.action,connected=p.actionConnected;p.action=null;p.actionPhase='idle';p.actionTimer=0;p.slideExtended=0;
      if(previous==='knockdown'){this._startAction('getup');p.invuln=Math.max(p.invuln,.32);}
      else if(m.normal&&p.classId!=='mage'&&connected&&this._inputState.attack&&!this._commands.some(c=>c.name==='attack'))this._startAction('kick');
      else {if(m.normal&&connected&&m.chainIndex<MOTION_PROFILES[p.classId].chain){p.chainNext=m.chainIndex+1;p.chainWindow=.25;}p.state=p.z>0?'jump':p.crouching?'crouch':'idle';}
    }
  }
  _isMoveInvulnerable(){const p=this.player;if(!p.action)return false;const m=getMove(p.classId,p.action);return !!m.invulnerable||(p.action==='backstep'&&MOTION_PROFILES[p.classId].backstepInvulnerable&&p.actionTick>=2&&p.actionTick<15);}
  _runCollision(){const p=this.player;for(const e of this.enemies){if(e.dead||e.boss||p.runBumped?.has(e.id)||Math.abs(e.x-p.x)>35||Math.abs(e.y-p.y)>32)continue;p.runBumped.add(e.id);this._hurtEnemy(e,3,p.facing,230,{knockdown:true});if(p.classId==='thief'&&!e.stolen){e.stolen=true;this._pickup('gold',e.x,e.y,e.gold);}}}
  _attack(){this._startAction('normal1');}
  _resolvePlayerAttack(window=0){
    const p=this.player,m=getMove(p.classId,p.action),profile=MOTION_PROFILES[p.classId];if(!p.action)return;
    if(!p.hitTargets.has(`fx${window}`)){p.hitTargets.add(`fx${window}`);this._fx(p.action==='turnUndead'?'turnUndead':'slash',p.x+p.facing*45,p.y,{owner:'player',classId:p.classId,z:Math.max(30,p.z+40),facing:p.facing,radius:profile.range*m.rangeScale,life:p.action==='turnUndead'?.5:.14,spellId:p.action==='turnUndead'?'turnUndead':null,phase:'impact',spin:m.area});}
    let hit=false;
    for(const e of this.enemies){if(e.dead||p.hitTargets.has(`${window}:${e.id}`))continue;
      const dx=e.x-p.x,extra=e.kind==='dragon'?85:e.kind==='ogre'?28:10,grounded=['knockdown','getup'].includes(e.state);
      if(p.action==='turnUndead'){if(e.kind!=='skeleton'||e.boss||e.x<this.camera-30||e.x>this.camera+990)continue;if(this._hurtEnemy(e,e.hp+1,p.facing,0,{knockdown:true})){hit=true;p.hitTargets.add(`${window}:${e.id}`);}continue;}
      if(m.groundOnly&&!grounded)continue;if(grounded&&!m.groundOnly&&!m.area&&p.action!=='downAttack')continue;
      if(!m.area&&dx*p.facing< -20)continue;
      if(Math.abs(dx)>profile.range*m.rangeScale+extra||Math.abs(e.y-p.y)>m.depth)continue;
      if(!m.area&&Math.abs((e.z||0)-p.z)>85&&p.action!=='downAttack')continue;
      const damage=p.damage*profile.meleeScale*m.damage*(p.buffTimer>0?1.5:1);
      if(this._hurtEnemy(e,damage,p.facing,m.knock,{knockdown:m.knockdown,launch:m.launch,ground:m.groundOnly})){p.hitTargets.add(`${window}:${e.id}`);hit=true;}
    }
    if(p.action!=='turnUndead')for(const prop of this.props){if(prop.opened||p.hitTargets.has(`prop:${prop.id}`)||Math.abs(prop.y-p.y)>m.depth||Math.abs(prop.x-p.x)>profile.range*m.rangeScale+20||(prop.x-p.x)*p.facing< -20)continue;prop.hp-=p.damage*m.damage;p.hitTargets.add(`prop:${prop.id}`);if(prop.hp<=0)this._openProp(prop);}
    if(hit){p.actionConnected=true;if(p.action==='desperate'&&!p.desperatePaid){p.hp=Math.max(1,p.hp-Math.max(6,Math.ceil(p.maxHp*.06)));p.desperatePaid=true;}}
  }
  _cast(spellId){
    const p=this.player,list=CLASS_SPELLS[p.classId];
    if(!list){if(p.classId!=='mage'&&p.hp>Math.max(6,Math.ceil(p.maxHp*.06))){this._startAction('desperate');return true;}return false;}
    const selected=this.selection,chosen=spellId||(selected?.kind==='spell'?selected.id:p.classId==='cleric'?'cureSerious':p.classId==='elf'?'fireball':'lightning');
    if(!list.includes(chosen)||p.magicCooldown>0||p.z>0)return false;const spell=SPELLS[chosen];
    if((p.spellSlots[spell.level]||0)<=0&&!this.options.infiniteMagic){this._toast('이 레벨의 주문 횟수가 없습니다');p.magicCooldown=.18;return false;}
    if(!this.options.infiniteMagic)p.spellSlots[spell.level]--;
    p.magicCooldown=.7;this._syncCharges();this._startAction('cast',{spell:chosen});
    const effect=SPELL_EFFECTS[chosen];
    if(effect?.release)this._fx(effect.charge||effect.release,p.x,p.y,{spellId:chosen,phase:'charge',z:60,facing:p.facing,life:getMove(p.classId,'cast').startupTicks/MOTION_HZ,follow:'player',actionSerial:p.actionSerial});
    return true;
  }
  _resolveSpell(id){
    const p=this.player,spell=SPELLS[id];if(!spell)return;this._float(spell.name,p.x,p.y-75,'#c0e8ff');p.invuln=Math.max(p.invuln,.55);
    const effectProfile=SPELL_EFFECTS[id];
    if(effectProfile?.charge)this._fx(effectProfile.release,p.x+p.facing*25,p.y,{spellId:id,phase:'release',z:60,facing:p.facing,life:effectProfile.releaseTicks/MOTION_HZ});
    const visible=this.enemies.filter(e=>!e.dead&&e.x>this.camera-30&&e.x<this.camera+990);
    if(id==='cureSerious'||id==='cureCritical'){p.hp=Math.min(p.maxHp,p.hp+(id==='cureCritical'?75:42));this._fx('heal',p.x,p.y,{spellId:id,phase:'impact',z:40,radius:100,life:.7});}
    else if(id==='bless'||id==='striking'){p.buffTimer=id==='striking'?18:12;this._fx('heal',p.x,p.y,{spellId:id,phase:'status',z:40,radius:70,life:.7});}
    else if(id==='invisibility'){p.invisibleTimer=8;this._fx('invisibility',p.x,p.y,{spellId:id,phase:'status',z:40,radius:70,life:.5});}
    else if(id==='holdPerson'||id==='continualLight'){for(const e of visible.slice(0,3)){if(e.boss)continue;e.state='hurt';e.hurtTimer=id==='holdPerson'?3:1.5;e.anim=0;e.telegraph=0;this._fx(id,e.x,e.y,{spellId:id,phase:'status',z:45,radius:50,life:.6});}}
    else if(id==='magicMissile'){
      const effect=SPELL_EFFECTS[id],targets=visible.slice().sort((a,b)=>Math.hypot(a.x-p.x,(a.y-p.y)*1.5)-Math.hypot(b.x-p.x,(b.y-p.y)*1.5));
      for(let i=-1;i<=1;i++)this._projectile(effect.kind,p.x+p.facing*35,p.y+i*18,p.facing*effect.speed,0,{spellId:id,damage:42+p.level*3,z:effect.z+i*5,life:effect.life,radius:effect.radius,homing:true,speed:effect.speed,targetId:targets[(i+1)%Math.max(1,targets.length)]?.id,impactKind:effect.impact});
    }else if(id==='fireball'){
      const effect=SPELL_EFFECTS[id];this._projectile(effect.kind,p.x+p.facing*40,p.y,p.facing*effect.speed,0,{spellId:id,damage:100+p.level*5,z:effect.z,vz:effect.vz,gravity:effect.gravity,life:effect.life,radius:effect.radius,explosive:true,piercing:true,impactRadius:effect.impactRadius,impactKind:effect.impact});
    }else if(['lightning','iceStorm','cloudkill'].includes(id)){
      if(id==='iceStorm')this._fx('iceStormBurst',p.x,p.y,{spellId:id,phase:'release',z:0,life:.45,facing:p.facing});
      this._spellArea(id);
    }
  }
  _spellArea(spellId){
    const p=this.player,profile=SPELL_EFFECTS[spellId],line=spellId==='lightning';
    const x=line?p.x+p.facing*25:this.camera+480,y=line?p.y:535;
    const endX=p.facing>0?this.camera+990:this.camera-30;
    const shape=line?'line':'screen';
    const fx=this._fx(profile.kind,x,y,{spellId,phase:'release',shape,z:profile.z,facing:p.facing,endX:line?endX:undefined,width:line?Math.abs(endX-x):960,height:line?profile.depth*2:230,life:profile.life});
    this.spellAreas.push({id:this.nextId++,kind:profile.kind,spellId,x,y,z:profile.z,facing:p.facing,shape,endX,left:this.camera-30,right:this.camera+990,depth:profile.depth||115,damage:105+p.level*5,age:0,frameTick:0,life:profile.life,maxLife:profile.life,bornTime:this.visualTime,impactTick:profile.impactTick,activeTicks:profile.activeTicks,hitTargets:new Set(),fxId:fx.id});
  }
  _tickSpellAreas(dt){
    for(const area of this.spellAreas){
      if(area.bornTime===this.visualTime)continue;
      const oldTick=area.frameTick;area.frameTick+=dt*MOTION_HZ;area.age=area.frameTick/MOTION_HZ;area.life=Math.max(0,area.maxLife-area.age);
      const phase=area.frameTick<area.impactTick?'release':area.frameTick<area.impactTick+area.activeTicks?'impact':'linger';
      const fx=this.effects.find(effect=>effect.id===area.fxId);if(fx)fx.phase=phase;
      if(area.life<=0||area.frameTick<area.impactTick||oldTick>=area.impactTick+area.activeTicks)continue;
      if(area.spellId==='lightning'){area.y=clamp(area.y+(this._inputState.y||0)*80*dt,422,640);if(fx)fx.y=area.y;}
      for(const e of this.enemies){
        if(e.dead||area.hitTargets.has(e.id)||e.x<area.left||e.x>area.right)continue;
        const extra=e.kind==='dragon'?80:e.kind==='ogre'?25:10;
        if(area.shape==='line'&&((e.x-area.x)*area.facing< -extra||Math.abs(e.y-area.y)>area.depth||Math.abs((e.z||0)+40-area.z)>90))continue;
        // Poison gas cannot kill the undead; its single application is not a
        // damage-over-time field just because the visible gas keeps drifting.
        if(area.spellId==='cloudkill'&&e.kind==='skeleton')continue;
        const damage=area.spellId==='cloudkill'&&!e.boss?e.hp:area.damage,hitHeight=enemyHitHeight(e);
        if(this._hurtEnemy(e,damage,sign(e.x-area.x),200,{knockdown:area.spellId==='iceStorm',suppressHitFx:true})){
          area.hitTargets.add(e.id);this.shake=Math.max(this.shake,5);
          this._fx(area.spellId==='lightning'?'lightningImpact':area.spellId==='iceStorm'?'iceStormImpact':'hit',e.x,e.y,{spellId:area.spellId,phase:'impact',z:area.spellId==='iceStorm'?0:area.spellId==='cloudkill'?hitHeight:45,life:.45,facing:area.spellId==='cloudkill'?sign(e.x-area.x):area.facing});
        }
      }
    }
    this.spellAreas=this.spellAreas.filter(area=>area.life>0);
  }
  _hurtEnemy(e,damage,facing=1,knock=140,extra={}){
    if(e.dead||e.invuln>0)return false;const hitHeight=enemyHitHeight(e);damage=Math.max(1,Math.round(damage));e.hp-=damage;e.invuln=.065;e.knockV=facing*knock*(e.boss?.12:1);
    if(!e.boss){e.telegraph=0;e.anim=0;if(extra.launch){e.state='launched';e.z=Math.max(1,e.z||0);e.vz=extra.launch;e.hurtTimer=.3;}else if(extra.knockdown){e.state='knockdown';e.hurtTimer=.7;e.z=0;e.vz=0;}else if(extra.ground){e.state='knockdown';e.hurtTimer=Math.max(.3,e.hurtTimer||0);}else if(e.z>0){e.state='launched';e.vz=Math.max(e.vz||0,130);}else{e.state='hurt';e.hurtTimer=.25;}}
    this.combo++;this.comboTimer=2.4;this.bestCombo=Math.max(this.bestCombo,this.combo);this.score+=damage*2;
    this._float(String(damage),e.x+(this._random()-.5)*30,e.y-75,damage>60?'#ffe49b':'#f4efdf');if(!extra.suppressHitFx)this._fx('hit',e.x-facing*10,e.y,{z:hitHeight,facing,radius:damage>60?45:26,life:.2});
    this._sound('hit');this.hitstop=Math.max(this.hitstop,damage>50?5/60:3/60);this.shake=Math.max(this.shake,damage>50?4:1.6);if(e.hp<=0)this._killEnemy(e);return true;
  }

  _killEnemy(e) {
    if (e.dead) return;
    e.hp = 0; e.dead = true; e.state = 'dead'; e.deathTime = 0; e.telegraph = 0;
    this.kills++; this.score += e.boss ? 1500 : 100;
    this._sound(e.boss ? 'win' : 'death');
    this._addXp(e.xp);
    const gold = Math.round(e.gold * (this.player.classId === 'thief' ? 1.3 : 1));
    this._pickup('gold', e.x, e.y, gold);
    if (e.boss) { this._pickup('health', e.x - 35, e.y + 14, 38); this._pickup('mana', e.x + 35, e.y + 14, 42); }
    else if (this._random() < 0.26) this._pickup(this._random() < 0.6 ? 'health' : 'mana', e.x + 24, e.y, 18);
  }

  _addXp(amount) {
    const p = this.player; p.xp += amount;
    while (p.xp >= p.nextLevel) {
      p.xp -= p.nextLevel; p.level++; p.nextLevel = Math.round(p.nextLevel * 1.5);
      p.maxHp += 10; p.hp = Math.min(p.maxHp,p.hp+35); p.damage += 2; this._restoreSpells(false);
      this._float('LEVEL UP!', p.x, p.y - 110, '#ffe08b');
      this._fx('heal', p.x, p.y, { radius: 100, color: '#ffdf85', life: 0.8 });
      this._toast(`레벨 ${p.level} · 체력과 주문 횟수가 회복되었습니다`);
      this._sound('heal');
    }
  }

  _tickEnemy(e, dt) {
    e.anim += dt;
    if(e.z>0){e.vz=(e.vz||0)-1450*dt;e.z=Math.max(0,e.z+e.vz*dt);if(e.z===0&&e.state==='launched'){e.state='knockdown';e.hurtTimer=.6;e.anim=0;}}
    if (e.dead) { e.deathTime += dt; return; }
    e.invuln = Math.max(0, e.invuln - dt); e.cooldown = Math.max(0, e.cooldown - dt);
    e.x += e.knockV * dt; e.knockV *= Math.exp(-9 * dt);
    const anchor = this.anchors[Math.max(0, this.encounter.index)];
    e.x = clamp(e.x, anchor + 45, anchor + 895);
    if(e.state==='launched')return;
    if(e.state==='knockdown'){e.hurtTimer-=dt;if(e.hurtTimer<=0){e.state='getup';e.hurtTimer=.3;e.anim=0;}return;}
    if(e.state==='getup'){e.hurtTimer-=dt;if(e.hurtTimer<=0){e.state='idle';e.invuln=.12;}return;}
    if (e.state === 'hurt') { e.hurtTimer -= dt; if (e.hurtTimer <= 0) e.state = 'idle'; return; }
    if(e.training){e.state='idle';return;}
    if (!this.options.ai) { e.state = 'idle'; e.telegraph = 0; return; }
    if (e.state === 'windup') {
      e.telegraph -= dt;
      if (e.telegraph <= 0) { e.telegraph = 0; this._enemyStrike(e); }
      return;
    }
    if(e.state==='attack'){e.attackTime+=dt;e.actionTick=e.attackTime*60;e.actionPhase=e.actionTick<e.startupTicks?'startup':e.actionTick<e.startupTicks+5?'active':'recovery';if(!e.attackHit&&e.actionTick>=e.startupTicks){e.attackHit=true;this._performEnemyStrike(e);}if(e.attackTime>=e.attackDuration){e.state='idle';e.action=null;e.actionPhase='idle';}return;}
    const p = this.player, dx = p.x - e.x, dy = p.y - e.y;
    e.facing = sign(dx);
    const distance = Math.abs(dx), lane = Math.abs(dy);
    const range = e.kind === 'dragon' ? 250 : e.range - 8;
    const wantAttack = p.invisibleTimer<=0&&distance <= range && lane < (e.boss ? 80 : 43);
    if (e.cooldown <= 0 && (wantAttack || e.kind === 'dragon' && distance < 670)) {
      e.attacks++;
      e.telegraphKind = e.kind === 'dragon' ? (e.attacks % 3 === 1 ? 'fire' : e.attacks % 3 === 2 ? 'melee' : 'slam') : e.boss && e.attacks % 3 === 0 ? 'slam' : 'melee';
      if (e.telegraphKind === 'melee' && !wantAttack) e.telegraphKind = 'fire';
      e.telegraphMax = e.kind === 'dragon' ? 1.0 : e.boss ? 0.8 : 0.52;
      e.telegraph = e.telegraphMax; e.state = 'windup'; e.anim=0; e.telegraphX = p.x; e.telegraphY = p.y;
      e.telegraphRange = e.telegraphKind === 'fire' ? 680 : e.telegraphKind === 'slam' ? (e.kind === 'dragon' ? 245 : 190) : e.range;
      return;
    }
    let mx = 0, my = 0;
    if (distance > range * 0.82) mx = sign(dx);
    else if (distance < 42 && !e.boss) mx = -sign(dx) * 0.4;
    const targetY = p.y + (distance > 170 ? e.orbit : 0);
    if (Math.abs(targetY - e.y) > 8) my = sign(targetY - e.y);
    // A little crowd separation keeps sprites readable and prevents every enemy from occupying one point.
    let sepX = 0, sepY = 0;
    for (const other of this.enemies) if (other !== e && !other.dead) {
      const sx = e.x - other.x, sy = e.y - other.y;
      if (Math.abs(sx) < 43 && Math.abs(sy) < 31) { sepX += sign(sx) * 0.4; sepY += sign(sy) * 0.4; }
    }
    const l = Math.max(1, Math.hypot(mx, my));
    e.x += (mx / l + sepX) * e.speed * dt;
    e.y = clamp(e.y + (my / l + sepY) * e.speed * 0.63 * dt, 430, 635);
    e.state = Math.abs(mx) + Math.abs(my) > 0 ? 'walk' : 'idle';
  }

  _enemyStrike(e) {
    const p = this.player;
    e.state='attack';e.action='attack';e.anim=0;e.attackTime=0;e.attackDuration=e.boss?.62:.4;e.startupTicks=e.boss?10:6;e.actionTick=0;e.actionDurationTicks=e.attackDuration*60;e.actionPhase='startup';e.attackHit=false;
    e.attackIndex = (e.attacks - 1) % 3;
    e.cooldown = e.boss ? 1.25 : 1.15 + this._random() * 0.55;
  }

  _performEnemyStrike(e) {
    const p=this.player;
    if (e.telegraphKind === 'fire') {
      this._sound('spell');
      this._fx('flame', e.x + e.facing * 100, e.telegraphY, { owner:'enemy',radius:95,z:42,life:.45,facing:e.facing,color:'#ff713a' });
      for (let i = -1; i <= 1; i++) this._projectile('fire', e.x + e.facing * 92, e.telegraphY + i * 34, e.facing * (400 + Math.abs(i) * 22), 0, { hostile: true, damage: e.damage, z: 28, life: 2.2, radius: 29, source: e.id, color: '#ff783e' });
    } else if (e.telegraphKind === 'slam') {
      this._fx('dust', e.x, e.y, { owner:'enemy',radius:e.telegraphRange,color:'#ea9e60',life:.55 });
      this.shake = 7; this._sound('hit');
      if (Math.abs(p.x - e.x) < e.telegraphRange && Math.abs(p.y - e.y) < 100 && p.z < 48) this._hurtPlayer(e.damage * 1.15, e.x, true);
    } else {
      this._fx('slash', e.x + e.facing * 50, e.y, { owner:'enemy',classId:null,z:46,radius:e.range,color:'#e68163',facing:e.facing,life:.22 });
      if ((p.x - e.x) * e.facing > -20 && Math.abs(p.x - e.x) < e.range + 20 && Math.abs(p.y - e.y) < (e.boss ? 70 : 46) && p.z < 62) this._hurtPlayer(e.damage, e.x);
    }
  }

  _hurtPlayer(damage, sourceX, unblockable = false) {
    const p = this.player;
    if (p.dead || p.invuln > 0 || this._isMoveInvulnerable() || this.options.godmode) return;
    const incomingFacing=sign(p.x-sourceX),hitHeight=playerHitHeight(p);
    if (p.guarding && !unblockable && (sourceX - p.x) * p.facing >= -12) {
      this._fx('guard', p.x + p.facing * 30, p.y, { owner:'player',classId:p.classId,z:playerHitHeight(p,true),facing:incomingFacing,radius:35,color:'#a9e7ff',life:.23 });
      this._float('GUARD', p.x, p.y - 92, '#a9e7ff');
      p.invuln=.08;p.guardCounter=.24;p.knockV=-p.facing*55;this.hitstop=Math.max(this.hitstop,3/60);
      this._sound('hit'); return;
    }
    const dealt = Math.max(1, Math.round(damage * (this.damageScale || 1)));
    p.hp=Math.max(0,p.hp-dealt);this._startAction(unblockable||p.z>0?'knockdown':'hurt');p.invuln=.72;p.running=false;p.crouching=false;p.chainNext=0;
    p.guarding = false; p.knockV = sign(p.x - sourceX) * 200;
    this.combo = 0; this.comboTimer = 0; this.shake = 5;
    this._float(`−${dealt}`, p.x, p.y - 95, '#ff9a88');
    this._fx('hit', p.x, p.y, { z:hitHeight,facing:incomingFacing,radius:32,color:'#ff795e',life:.28 });
    this._sound('hurt');
    if (p.hp <= 0) this._playerDead();
  }

  _playerDead() {
    if (this.player.dead) return;
    Object.assign(this.player, { hp: 0, dead: true, state: 'dead', deathTime: 0, guarding: false });
    this._sound('death'); this._setMode('gameover');
  }

  _projectile(kind, x, y, vx, vy, extra = {}) {
    const life=extra.life??1.4;
    const projectile={id:this.nextId++,kind,spellId:null,phase:'travel',x,y,z:35,vx,vy,vz:0,gravity:0,life,maxLife:life,age:0,frameTick:0,bornTime:this.visualTime,facing:sign(vx),angle:Math.atan2(vy,vx),hostile:false,damage:30,radius:18,hitTargets:new Set(),impacted:false,...extra};
    this.projectiles.push(projectile);return projectile;
  }
  _homeMissile(b,dt){
    const available=this.enemies.filter(e=>!e.dead&&e.x>this.camera-30&&e.x<this.camera+990);
    const standing=available.filter(e=>!['knockdown','getup'].includes(e.state));
    const candidates=standing.length?standing:available;
    let target=candidates.find(e=>e.id===b.targetId);
    if(!target)target=candidates.sort((a,c)=>Math.hypot(a.x-b.x,(a.y-b.y)*1.5)-Math.hypot(c.x-b.x,(c.y-b.y)*1.5))[0];
    if(!target)return;
    b.targetId=target.id;
    const hovering=['knockdown','getup'].includes(target.state),dx=target.x-b.x,dy=target.y-b.y,distance=Math.hypot(dx,dy);
    const speed=hovering?Math.min(b.speed,distance*5):b.speed,blend=Math.min(1,dt*9);
    b.vx+=((distance?dx/distance:0)*speed-b.vx)*blend;
    b.vy+=((distance?dy/distance:0)*speed-b.vy)*blend;
    b.vz=clamp(((target.z||0)+(hovering?105:42)-b.z)*9,-250,250);
  }
  _projectileContact(b,target,width=35,depth=35,height=58){
    const dx=b.x-b.previousX,dy=b.y-b.previousY,length=dx*dx+dy*dy;
    const t=length?clamp(((target.x-b.previousX)*dx+(target.y-b.previousY)*dy)/length,0,1):1;
    const x=b.previousX+dx*t,y=b.previousY+dy*t,z=b.previousZ+(b.z-b.previousZ)*t;
    return Math.abs(target.x-x)<b.radius+width&&Math.abs(target.y-y)<b.radius+depth&&Math.abs((target.z||0)+40-z)<height;
  }
  _tickProjectiles(dt) {
    for (const b of this.projectiles) {
      if(b.life<=0||b.impacted||b.bornTime===this.visualTime)continue;
      b.previousX=b.x;b.previousY=b.y;b.previousZ=b.z;
      b.frameTick+=dt*MOTION_HZ;b.age=b.frameTick/MOTION_HZ;b.life=Math.max(0,b.maxLife-b.age);
      if(b.life<=0)continue;
      if(b.homing)this._homeMissile(b,dt);
      b.vz-=b.gravity*dt;b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt;
      b.facing=sign(b.vx);b.angle=Math.atan2(b.vy-b.vz,b.vx);
      if (b.hostile) {
        const p = this.player;
        if(p.crouching&&['arrow','dagger'].includes(b.kind)&&b.z>24)continue;
        if (this._projectileContact(b,p,20,17,58)) {
          this._hurtPlayer(b.damage,b.x-sign(b.vx)*30);this._impactProjectile(b,'enemy');
        }
      } else {
        for (const e of this.enemies) {
          const extra = e.kind === 'dragon' ? 80 : e.kind === 'ogre' ? 25 : 10;
          if(e.dead||b.hitTargets.has(e.id)||b.homing&&['knockdown','getup'].includes(e.state))continue;
          if (this._projectileContact(b,e,25+extra,22,e.kind==='dragon'?100:58)) {
            if(b.piercing){
              b.hitTargets.add(e.id);
              if(this._hurtEnemy(e,b.damage,b.facing,175,{knockdown:true,suppressHitFx:true}))this._fx('flame',e.x,e.y,{spellId:b.spellId,phase:'impact',sourceId:b.id,targetId:e.id,z:35+(e.z||0),life:.4});
              continue;
            }
            this._impactProjectile(b,'enemy',e);break;
          }
        }
        if (b.life > 0) for (const prop of this.props) {
          if(!prop.opened&&!b.hitTargets.has(`prop:${prop.id}`)&&b.z<90&&this._projectileContact(b,prop,20,25,65)){
            b.hitTargets.add(`prop:${prop.id}`);prop.hp-=b.damage;if(prop.hp<=0)this._openProp(prop);
            if(!b.piercing){this._impactProjectile(b,'prop');break;}
          }
        }
        if(!b.impacted&&b.gravity&&b.z<=0){b.z=0;if(b.explosive)this._impactProjectile(b,'ground');else b.life=0;}
        if(!b.impacted&&b.kind==='oil'&&b.life<.12)this._impactProjectile(b,'ground');
      }
    }
    this.projectiles = this.projectiles.filter(b => b.life > 0 && b.x > this.camera - 180 && b.x < this.camera + 1150);
  }
  _impactProjectile(b,reason,target=null){
    if(b.impacted)return false;
    const impactKind=b.impactKind||(b.kind==='fire'?'flame':'hit'),hitHeight=target&&impactKind==='hit'?enemyHitHeight(target):b.z;
    b.impacted=true;b.phase='impact';b.life=0;
    if(b.explosive&&!b.hostile)this._explosion(b.x,b.y,b.damage,b.impactRadius||(b.kind==='oil'?160:140),{spellId:b.spellId,kind:b.kind==='oil'?'flame':b.impactKind||'explosion',sourceId:b.id,hitTargets:b.hitTargets,reason});
    else{
      if(target&&!b.hitTargets.has(target.id)){b.hitTargets.add(target.id);this._hurtEnemy(target,b.damage,b.facing,175,{suppressHitFx:true});}
      this._fx(impactKind,b.x,b.y,{spellId:b.spellId,phase:'impact',z:hitHeight,facing:b.facing,sourceId:b.id,life:.3,radius:42});
    }
    return true;
  }
  _explosion(x, y, damage, radius,extra={}) {
    this._fx(extra.kind||'explosion',x,y,{spellId:extra.spellId||null,phase:'impact',radius,life:.7,z:0,sourceId:extra.sourceId});
    this.shake = 4;
    const hitTargets=extra.hitTargets||new Set();
    for(const e of this.enemies){
      if(e.dead||hitTargets.has(e.id)||Math.abs(e.x-x)>=radius+(e.kind==='dragon'?75:0)||Math.abs(e.y-y)>=100||(e.z||0)>110)continue;
      if(extra.spellId==='fireball'&&extra.reason==='ground'&&e.kind==='dragon')continue;
      hitTargets.add(e.id);this._hurtEnemy(e,damage,sign(e.x-x),260,{knockdown:true,suppressHitFx:true});
    }
  }

  _useItem(){
    const p=this.player,e=this.selection;if(p.itemCooldown>0||p.dead)return false;
    if(e.kind==='spell')return this._cast(e.id);
    if(e.id==='none'){this._startAction(p.classId==='mage'?'heavy':'kick');return true;}
    if(e.id==='shield'){p.itemGuard=!p.itemGuard;p.guarding=p.itemGuard;p.state=p.itemGuard?'guard':'idle';return true;}
    if(!CLASS_ITEMS[p.classId].includes(e.id))return false;
    if(e.count===0){this._toast('선택한 아이템이 없습니다');p.itemCooldown=.2;return false;}
    if(e.count>0)this.inventory[e.id]--;p.itemCooldown=.32;this._startAction('useItem',{item:e.id});return true;
  }
  _resolveItem(id){
    const p=this.player;
    if(id==='oil')this._projectile('oil',p.x+p.facing*30,p.y,p.facing*420,0,{damage:100,z:48+p.z,life:.75,explosive:true,radius:20});
    else this._projectile(id==='arrow'?'arrow':id==='sling'?'slingStone':id,p.x+p.facing*35,p.y,p.facing*(id==='hammer'?530:790),0,{damage:id==='hammer'?48:id==='sling'?22:38+p.level*3,z:37+p.z});
    this._sound('slash');
  }
  _pickupNear(){
    const p=this.player,item=this.pickups.find(q=>q.life>0&&q.age>.1&&Math.abs(q.x-p.x)<65&&Math.abs(q.y-p.y)<46&&p.z<5);
    if(!item)return false;this._collect(item);return true;
  }
  _interact(){
    const p=this.player;
    for(const prop of this.props)if(!prop.opened&&Math.abs(prop.x-p.x)<105&&Math.abs(prop.y-p.y)<75){this._startAction('pickup');this._openProp(prop);return true;}
    return false;
  }
  _openProp(prop){
    if(prop.opened)return;prop.opened=true;prop.hp=0;
    const multiplier=this.player.classId==='dwarf'?1.6:1;
    this._pickup('gold',prop.x,prop.y,Math.round((prop.kind==='chest'?35:12)*multiplier));
    if(prop.kind==='chest')this._pickup('potion',prop.x+34,prop.y+8,40);
    else if(this._random()<.4)this._pickup('health',prop.x+20,prop.y,20);
    this._fx('dust',prop.x,prop.y,{radius:58,life:.5,color:'#bc8e56'});this._sound('hit');
  }
  _pickup(kind,x,y,value){this.pickups.push({id:this.nextId++,kind,x,y,value,life:35,age:0});}
  _tickPickups(dt,input){
    const p=this.player;
    for(const item of this.pickups){item.age+=dt;item.life-=dt;const close=Math.abs(p.x-item.x)<65&&Math.abs(p.y-item.y)<46;
      if(item.age>.15&&close&&p.z<8&&(p.state==='slide'||p.action==='slide'))this._collect(item);
    }
    this.pickups=this.pickups.filter(i=>i.life>0);
  }
  _collect(item){
    if(item.life<=0)return;item.life=0;const p=this.player;
    if(item.kind==='gold'){this.gold+=item.value;this.score+=item.value*5;this._float(`+${item.value} G`,item.x,item.y-35,'#ffdc84');this._sound('coin');}
    else if(item.kind==='health'||item.kind==='potion'){const amount=item.kind==='potion'?Math.max(35,item.value):item.value;p.hp=Math.min(p.maxHp,p.hp+amount);this._float(`+${amount} HP`,item.x,item.y-35,'#a4efb2');this._sound('heal');}
    else if(item.kind==='mana'||item.kind==='scroll'){const levels=Object.keys(p.spellSlots||{}).sort((a,b)=>a-b),level=levels.find(k=>p.spellSlots[k]<p.spellMax[k])||levels[0];if(level)p.spellSlots[level]=Math.min(9,p.spellSlots[level]+1);this._syncCharges();this._float('+SCROLL',item.x,item.y-35,'#a7c6ff');this._sound('heal');}
    else if(this.inventory[item.kind]!==undefined&&this.inventory[item.kind]>=0){this.inventory[item.kind]+=item.value;this._sound('coin');}
  }

  _completeStage() {
    if (this.stageComplete) return;
    for (const item of this.pickups) this._collect(item);
    this.pickups = [];
    this.projectiles=[];this.spellAreas=[];
    this.stageComplete = true; this.pendingComplete = 1.4;
    this.player.state = 'idle'; this.player.action=null; this.player.actionPhase='idle'; this.player.actionTimer = 0;
    this.score += 1000; this.gold += 35;
    this.banner = { text: this.stage.id === 'dragon' ? 'QUEST COMPLETE' : 'STAGE CLEAR', sub: this.stage.id === 'dragon' ? '어둠을 물리쳤습니다' : '보너스 35 G · 상인이 기다리고 있습니다', time: 2 };
    this._sound('win');
  }
  leaveShop() {
    if (this.mode !== 'shop') return false;
    if (this.stageIndex === 0) this._setMode('route');
    else { this._loadStage('dragon'); this._setMode('playing'); }
    return true;
  }
  chooseRoute(id) {
    if (this.mode !== 'route' || !['forest', 'crypt'].includes(id)) return false;
    this.route = id; this._loadStage(id); this._setMode('playing'); return true;
  }
  buy(id) {
    if (this.mode !== 'shop') return false;
    const item = SHOP.find(s => s.id === id);
    if (!item || this.gold < item.cost) { this._toast('골드가 부족합니다'); return false; }
    const p = this.player;
    if (id === 'weapon' && this.weaponLevel >= 3) { this._toast('무기가 최대 강화 상태입니다'); return false; }
    if (id === 'heal' && p.hp >= p.maxHp) { this._toast('체력이 가득 차 있습니다'); return false; }
    if(id==='mana'&&(!p.maxMp||p.mp>=p.maxMp)){this._toast('회복할 주문 횟수가 없습니다');return false;}
    if(id==='potion'&&p.hp>=p.maxHp){this._toast('체력이 가득 차 있습니다');return false;}
    this.gold -= item.cost;
    if (id === 'potion') p.hp=Math.min(p.maxHp,p.hp+55);
    else if (id === 'dagger') this.inventory.dagger += 5;
    else if (id === 'oil') this.inventory.oil += 3;
    else if (id === 'heal') p.hp = p.maxHp;
    else if (id === 'mana') this._restoreSpells(true);
    else if (id === 'weapon') { this.weaponLevel++; p.weaponLevel = this.weaponLevel; p.damage += CLASS_MAP[p.classId].damage * 0.15; }
    this._sound('buy'); this._toast(`${item.name} 구입 완료`);
    this._emit('purchase', { item: id, gold: this.gold }); return true;
  }

  _fx(kind, x, y, extra = {}) {
    const life = extra.life ?? 0.45;
    const effect={ id:this.nextId++, kind, spellId:null, phase:'impact', age:0, frameTick:0, x, y, z:0, life, maxLife:life, facing:1, color:'#ffe1a1', radius:45, ...extra };
    this.effects.push(effect);
    if (this.effects.length > 160) this.effects.splice(0, this.effects.length - 160);
    return effect;
  }
  _float(text, x, y, color) {
    this.floaters.push({ text, x, y, z: 0, life: 1.05, color });
    if (this.floaters.length > 60) this.floaters.shift();
  }
  _tickVisuals(dt) {
    for (const fx of this.effects) {
      fx.frameTick+=dt*MOTION_HZ;fx.age=fx.frameTick/MOTION_HZ;fx.life=Math.max(0,fx.maxLife-fx.age);
      if(fx.follow==='player'){
        if(fx.actionSerial!==this.player.actionSerial||this.player.action!=='cast'){fx.life=0;continue;}
        fx.x=this.player.x;fx.y=this.player.y;fx.facing=this.player.facing;
      }
    }
    for (const f of this.floaters) { f.life -= dt; f.y -= dt * 35; }
    this.effects = this.effects.filter(f => f.life > 0);
    this.floaters = this.floaters.filter(f => f.life > 0);
  }

  debug(action, value) {
    if (['godmode', 'infiniteMagic', 'hitboxes', 'ai'].includes(action)) { this.options[action] = value === undefined ? !this.options[action] : !!value; return this.options[action]; }
    if (action === 'speed') { this.options.speed = clamp(Number(value) || 1, 0.25, 2); return this.options.speed; }
    if(action==='fx'){
      const spec=typeof value==='string'?{kind:value}:value;if(!spec||typeof spec.kind!=='string')return false;
      this.effects=this.effects.filter(effect=>!effect.preview||effect.kind!==spec.kind);
      const p=this.player;return this._fx(spec.kind,p.x+p.facing*180,p.y,{phase:'impact',spellId:spec.spellId||null,life:clamp(Number(spec.life)||.7,.05,8),z:Number.isFinite(spec.z)?spec.z:60,facing:p.facing,preview:true}).id;
    }
    if(action==='clearFx'){this.effects=[];this.floaters=[];return true;}
    if(action==='heal'){this.player.hp=this.player.maxHp;this._restoreSpells(true);return true;}
    if(action==='step'){if(this.mode!=='paused')return false;this.mode='playing';this._inputState={x:0,y:0,attack:false};this._commands=[];this._step(1/60,this._inputState);if(this.mode==='playing')this.mode='paused';return true;}
    if(action==='dummy'){const e=this._spawn('skeleton',this.player.x+95,this.player.y,false);e.hp=e.maxHp=10000;e.training=true;e.cooldown=999;this.encounter.locked=true;return e.id;}
    if(action==='motion'){const p=this.player;p.invuln=0;p.knockV=0;p.z=0;p.vz=0;p.crouching=false;p.running=false;p.guarding=false;p.previewLoop=null;this._commands=[];if(LOOP_STATES.has(value)){p.action=null;p.actionPhase='idle';p.actionTick=0;p.state=value;p.previewLoop=value==='jump'?null:value;p.crouching=['crouch','crouchWalk'].includes(value);if(value==='jump'){p.z=1;p.vz=MOTION_PROFILES[p.classId].jumpSpeed;}}else{this._startAction(value);if(value==='cast')p.actionExtra.spell=(CLASS_SPELLS[p.classId]||[])[0];}return true;}
    if(action==='select'){const entry=this.wheel.pages.flatMap(p=>p.entries).find(e=>e.id===value);if(!entry)return false;this._selection={kind:entry.kind,id:entry.id};return true;}
    if (action === 'gold') { this.gold += Number.isFinite(Number(value)) ? Number(value) : 500; return this.gold; }
    if (action === 'spawn') { const e = this._spawn(value || 'goblin', this.camera + 770, 535, value === 'dragon' || value === 'ogre'); this.encounter.locked = true; this.exitReady = false; return e.id; }
    if (action === 'clear') { for (const e of this.enemies) if (!e.dead) this._killEnemy(e); return true; }
    if (action === 'boss') {
      this.player.hp = this.player.maxHp; this._restoreSpells(true);
      this._loadStage('dragon');
      this.enemies = []; this.projectiles = []; this.effects = []; this.pickups = [];
      const last = this.anchors.length - 1, anchor = this.anchors[last];
      this.camera = anchor; this.player.x = anchor + 230;
      this._beginEncounter(last); this._setMode('playing'); return true;
    }
    if (action === 'stage') {
      if (!STAGES[value]) return false;
      this.player.hp = this.player.maxHp; this._restoreSpells(true);
      this._loadStage(value); this._setMode('playing'); return true;
    }
    if (action === 'revive') {
      this.player.hp = this.player.maxHp; this._restoreSpells(true);
      this.player.dead = false; this.player.state = 'idle'; this.player.action=null; this.player.actionPhase='idle'; this.player.actionTimer = 0; this.player.invuln = 2;
      this._setMode('playing'); return true;
    }
    return false;
  }

  snapshot() {
    const p = this.player;
    return { mode: this.mode, time: Math.round(this.time * 100) / 100, visualTime:Math.round(this.visualTime*1000)/1000, stage: this.stage.id, stageIndex: this.stageIndex,
      route: this.route, difficulty: this.difficulty, camera: Math.round(this.camera),
      player: { classId: p.classId, x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z), hp: p.hp, maxHp: p.maxHp, mp: Math.round(p.mp), maxMp: p.maxMp, level: p.level, xp: p.xp, state: p.state, facing: p.facing, damage:p.damage,dead:p.dead,action:p.action,actionTick:Math.round(p.actionTick*10)/10,actionDurationTicks:p.actionDurationTicks,actionPhase:p.actionPhase,crouching:p.crouching,running:p.running,guarding:p.guarding,airJumps:p.airJumps,spellSlots:{...p.spellSlots},spellMax:{...p.spellMax} },
      encounter: { ...this.encounter }, enemies: this.enemies.filter(e => !e.dead).map(e => ({ id: e.id, kind: e.kind, x: Math.round(e.x), y: Math.round(e.y), hp: e.hp, state: e.state, telegraph: e.telegraph, boss: e.boss })),
      score: this.score, gold: this.gold, kills: this.kills, combo: this.combo, bestCombo: this.bestCombo,
      inventory:{...this.inventory},selectedItem:this.selection.id,selection:this.selection,wheel:this.wheel,commands:this._inputHistory.slice(-10), weaponLevel: this.weaponLevel,
      exitReady: this.exitReady, stageComplete: this.stageComplete, options: { ...this.options },
      projectiles: this.projectiles.length, pickups: this.pickups.length, effects: this.effects.length, spellAreas:this.spellAreas.length };
  }
}
