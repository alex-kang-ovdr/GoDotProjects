// Fixed-step fighting simulation. Positions are logical pixels; a step is 1/60s.
// Command/system rules: SNK's KOF '98 Virtual Console guide. Timing/damage below
// are authored approximations unless a loaded animation profile supplies them.
import {getMoveVariant} from './move-variants.js';
import {ROSTER,CHARACTERS,LEGACY_IDS,DEFAULT_TEAMS} from './roster.js';
import {techniqueStatus,requestTechnique,processTechnique,restoreTechniqueInputs,cancelTechniques} from './technique-actions.js';
export {ROSTER,CHARACTERS,LEGACY_IDS} from './roster.js';
export const LEGACY_ROSTER=LEGACY_IDS.map(id=>CHARACTERS[id]);
export const SIM_HZ = 60;
export const RULES_SOURCE = 'https://game.snk-corp.co.jp/event/virtual-console/kof98/index_kof98_j.html';
export const MOVES = {
  lp: {startup:5,active:4,recovery:10,damage:42,range:76,low:80,high:134,stun:19,blockstun:11,push:9,meter:7},
  lk: {startup:6,active:5,recovery:12,damage:48,range:94,low:34,high:100,stun:21,blockstun:12,push:12,meter:8},
  hp: {startup:11,active:6,recovery:20,damage:93,range:99,low:65,high:145,stun:30,blockstun:18,push:18,meter:11},
  hk: {startup:13,active:7,recovery:23,damage:110,range:126,low:62,high:151,stun:33,blockstun:20,push:25,meter:12},
  special: {startup:12,active:9,recovery:25,damage:135,range:132,low:34,high:145,stun:36,blockstun:22,push:26,meter:14,chip:10},
  upper: {startup:7,active:15,recovery:29,damage:145,range:100,low:10,high:195,stun:43,blockstun:24,push:26,meter:13,chip:12,launch:10},
  super: {startup:17,active:28,recovery:30,damage:235,range:198,low:8,high:184,stun:48,blockstun:29,push:32,meter:0,chip:24,launch:11},
  throw: {startup:3,active:2,recovery:30,damage:135,range:72,low:0,high:160,stun:49,blockstun:0,push:44,meter:9,launch:8,unblockable:true},
  blowback: {startup:15,active:7,recovery:28,damage:125,range:132,low:35,high:160,stun:43,blockstun:22,push:48,meter:10,launch:7}
};
MOVES.specialBack={...MOVES.special,startup:10,active:12,recovery:24,range:115};
MOVES.superAlt={...MOVES.super};
export const COMMAND_LIST={
  kyo:[['황물기 / 독물기','↓↘→ + A / C'],['귀신태우기','→↓↘ + A/C'],['금월 양','→↘↓↙← + B/D'],['대사치','↓↙←↙↓↘→ + A/C'],['무식','↓↘→↓↘→ + A/C']],
  iori:[['어둠 쫓기','↓↘→ + A/C'],['규화','↓↙← + A/C · 3회'],['귀신태우기','→↓↘ + A/C'],['팔치녀','↓↘→↘↓↙← + A/C']],
  terry:[['파워 웨이브','↓↘→ + A/C'],['번 너클','↓↙← + A/C'],['라이징 태클','→↓↘ + A/C'],['파워 가이저','↓↙←↙→ + A/C'],['하이 앵글 가이저','↓↘→↓↘→ + B/D']],
  mai:[['화접선','↓↘→ + A/C'],['용염무','↓↙← + A/C'],['백로의 춤','→↓↘ + A/C'],['봉황의 춤','↓↙←↓↙← + A/C']],
  leona:[['그랜드 세이버','← 모으고 → + B/D'],['볼텍 런처','← 모으고 → + A/C'],['문 슬래셔','↓ 모으고 ↑ + A/C'],['V 슬래셔','공중 ↓↘→↘↓↙← + A/C']],
  ryo:[['호황권','↓↘→ + A/C'],['호포','→↓↘ + A/C'],['비연질풍각','→↘↓↙← + B/D'],['용호난무','↓↘→↘↓↙← + A/C'],['천지패황권','↓↘→↓↘→ + A/C']]
};
const ATTACK_ACTIONS = ['superAlt','super','specialBack','special','upper','blowback','hp','hk','lp','lk'];
const NORMALS=['lp','lk','hp','hk'];
const SPECIALS=['special','specialBack','upper'];
const SUPERS=['super','superAlt'];
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const neutralInput=()=>({held:new Set(),pressed:new Set(),directions:[],lastDir:5,lastHorizontal:0,lastTap:-1000,run:false,buffer:null,lastButtons:{},backCharge:0,downCharge:0,backReadyUntil:-1,downReadyUntil:-1,lastDown:-1000});

export class Arena {
  constructor({onEvent=()=>{},seed=6831}={}) {
    this.onEvent=onEvent;this.seed=seed>>>0;this.tick=0;this.frame=0;this.stageStartTick=0;
    this.phase='select';this.phaseTick=0;this.message='SELECT YOUR TEAM';this.paused=false;
    this.mode='arcade';this.stage='osaka';this.difficulty='normal';this.round=1;
    this.teams=DEFAULT_TEAMS.map(team=>[...team]);this.teamIndex=[0,0];
    this.combo=[0,0];this.comboClock=[0,0];this.maxCombo=0;this.lastDamage=0;
    this.timeLeft=60;this.timeFrames=3600;this.effects=[];this.projectiles=[];this.hitstop=0;this.superFreeze=null;this.shake=0;
    this.winner=null;this.inputs=[neutralInput(),neutralInput()];this.inputHistory=[];
    this.settings={hitboxes:false,scanlines:false,shadows:true,effects:true,stageMotion:true,infiniteHp:false,infinitePower:false,infiniteTime:false,invulnerable:false,speed:1,cpuBehavior:'fight'};
    this.motionData=null;this.fxData=null;
    this.fighters=[this.makeFighter('kyo',0),this.makeFighter('iori',1)];
    this.ai={wait:25,hold:0};this.lastConfig=null;this.stats={hits:0,blocks:0,damage:0,rounds:0};
  }
  random(){this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;return this.seed/4294967296;}
  emit(type,data={}){this.onEvent({type,...data});}
  powerLimit(side){return (3+Math.min(2,this.teamIndex[side]||0))*100;}
  makeFighter(id,side){return {id,side,name:CHARACTERS[id].name,x:side===0?176:464,y:0,facing:side===0?1:-1,vx:0,vy:0,hp:1000,maxHp:1000,power:0,maxPower:this.powerLimit(side),maxStocks:this.powerLimit(side)/100,maxMode:false,maxFrames:0,maxDuration:600,isMaxSuper:false,guardGauge:100,state:'idle',stateFrame:0,animTick:0,animationTick:0,animId:null,running:false,walkBack:false,attack:null,move:null,moveName:'',moveKey:'',normalVariant:'far',hitTargets:new Set(),hitConfirmed:false,hitLanded:false,guardConfirmed:false,lastHitTarget:null,boundBy:null,projectileSpawned:false,stun:0,knockdown:false,invuln:0,rollDir:1,crouching:false,airAttack:false,jumpHeld:0,jumpType:'normal',rekkaStep:0,throwButton:'hp',hurtFlash:0,guardFlash:0,attackSerial:0,comboTaken:0,recoverClock:0};}
  setInput(action,held,player=0){
    const i=this.inputs[player];if(!i)return;
    if(held){if(!i.held.has(action)){i.pressed.add(action);i.lastButtons[action]=this.tick;}i.held.add(action);}else i.held.delete(action);
  }
  clearInputs(){cancelTechniques(this);for(const i of this.inputs){Object.assign(i,neutralInput());}}
  techniqueStatus(player,id){return techniqueStatus(this,player,id);}
  requestTechnique(player,id){return requestTechnique(this,player,id);}
  start(config={}){
    let team=(config.team||DEFAULT_TEAMS[0]).filter((id,n,a)=>CHARACTERS[id]&&a.indexOf(id)===n).slice(0,3);
    for(const c of ROSTER)if(team.length<3&&!team.includes(c.id))team.push(c.id);
    const remaining=[...DEFAULT_TEAMS[1],...ROSTER.map(c=>c.id)].filter((id,n,ids)=>!team.includes(id)&&ids.indexOf(id)===n);
    const supplied=(config.team2||[]).filter((id,n,a)=>CHARACTERS[id]&&a.indexOf(id)===n).slice(0,3);
    for(const id of remaining)if(supplied.length<3&&!supplied.includes(id))supplied.push(id);
    this.teams=[team,supplied.slice(0,3)];
    this.mode=['arcade','training','versus'].includes(config.mode)?config.mode:'arcade';
    this.stage=['osaka','harbor','temple'].includes(config.stage)?config.stage:'osaka';
    this.difficulty=['easy','normal','hard'].includes(config.difficulty)?config.difficulty:'normal';
    this.lastConfig={team:[...team],team2:[...this.teams[1]],mode:this.mode,stage:this.stage,difficulty:this.difficulty};
    this.teamIndex=[0,0];this.round=1;this.paused=false;this.winner=null;this.stats={hits:0,blocks:0,damage:0,rounds:0};
    this.maxCombo=0;this.lastDamage=0;this.settings.cpuBehavior=this.mode==='training'?'stand':'fight';
    this.spawnRound();this.emit('start',{mode:this.mode});
  }
  spawnRound(survivor=null){
    const old=this.fighters;
    this.fighters=this.teams.map((t,p)=>{
      const f=this.makeFighter(t[Math.min(2,this.teamIndex[p])],p);
      if(survivor===p){f.hp=Math.min(1000,old[p].hp+170);f.power=old[p].power;}
      else if(this.round>1)f.power=Math.min(f.maxPower,old[p].power);
      if(this.mode==='training')f.power=f.maxPower;
      return f;
    });
    this.introFrames=0;
    for(const f of this.fighters){
      const intro=this.motionData?.stateProfile?.(f.id,'intro');
      if(intro){f.state='intro';f.introFirstRound=this.round===1;f.introDuration=intro.bodyDuration+(f.introFirstRound?intro.firstRoundDelay:0);this.introFrames=Math.max(this.introFrames,f.introDuration);}
    }
    this.clearInputs();this.phase='intro';this.phaseTick=0;this.stageStartTick=this.tick;this.message=this.introFrames?'':`ROUND ${this.round}`;
    this.timeFrames=3600;this.timeLeft=60;this.combo=[0,0];this.comboClock=[0,0];
    this.effects=[];this.projectiles=[];this.shake=0;this.hitstop=0;this.superFreeze=null;this.ai={wait:40,hold:0};this.lastOutcome=null;
    this.fxData?.reset?.(this);
  }
  restart(){this.start(this.lastConfig||{});}
  toSelect(){this.phase='select';this.phaseTick=0;this.paused=false;this.message='SELECT YOUR TEAM';this.clearInputs();this.effects=[];this.projectiles=[];this.superFreeze=null;this.fxData?.reset?.(this);this.emit('select');}
  pause(force){if(this.phase==='select'||this.phase==='matchEnd')return;this.paused=typeof force==='boolean'?force:!this.paused;this.clearInputs();this.emit('pause',{paused:this.paused});}
  setOption(key,value){
    if(!(key in this.settings))return;
    if(key==='speed')this.settings.speed=clamp(Number(value)||1,0.25,1);
    else if(key==='cpuBehavior')this.settings.cpuBehavior=['fight','stand','guard','jump'].includes(value)?value:'fight';
    else this.settings[key]=!!value;
    if(key==='infinitePower'&&value)this.fighters.forEach(f=>f.power=f.maxPower);
    if(key==='infiniteHp'&&value)this.fighters.forEach(f=>f.hp=f.maxHp);
    this.emit('option',{key,value:this.settings[key]});
  }
  command(name){
    if(name==='step'){if(this.phase!=='select'){this.paused=true;this.step(true);}return;}
    if(name==='reset'){
      this.fighters.forEach((f,p)=>{const replacement=this.makeFighter(f.id,p);replacement.power=f.power;this.fighters[p]=replacement;});
      this.effects=[];this.projectiles=[];this.hitstop=0;this.superFreeze=null;this.shake=0;this.combo=[0,0];this.comboClock=[0,0];this.clearInputs();
      this.timeFrames=3600;this.timeLeft=60;this.phase='fight';this.phaseTick=0;this.message='';this.winner=null;
      this.fxData?.reset?.(this);
    }
    if(name==='heal')this.fighters.forEach(f=>{f.hp=f.maxHp;f.recoverClock=0;});
    if(name==='power')this.fighters.forEach(f=>f.power=f.maxPower);
    if(name==='finish'&&this.phase==='fight'){this.fighters[1].hp=0;this.evaluateKO();}
    this.emit('command',{name});
  }
  step(force=false){
    if(this.paused&&!force)return;
    this.tick++;this.frame++;this.phaseTick++;
    const superFreezeOwners=this.superFreeze?.remaining>0?[...new Set(this.superFreeze.owners)]:[];
    const active=player=>!superFreezeOwners.length||superFreezeOwners.includes(player);
    if(this.superFreeze?.remaining>0&&--this.superFreeze.remaining<=0)this.superFreeze=null;
    this.shake=Math.max(0,this.shake-.6);
    for(const e of this.effects)e.life--;
    this.effects=this.effects.filter(e=>e.life>0);
    for(const f of this.fighters){if(this.hitstop<=0&&active(f.side))f.animTick++;f.hurtFlash=Math.max(0,f.hurtFlash-1);f.guardFlash=Math.max(0,f.guardFlash-1);}
    for(const f of this.fighters)f.animationTick=f.animTick;
    this.fxData?.tick?.(this,{frozen:this.hitstop>0,phase:this.phase,superFreezeOwners});
    if(this.phase==='select'){for(const f of this.fighters)f.stateFrame++;return;}
    if(this.phase==='intro'){
      for(const f of this.fighters){f.stateFrame++;if(f.state==='intro'&&f.stateFrame>=f.introDuration)this.changeState(f,'idle');}
      const bannerTick=this.phaseTick-(this.introFrames||0);
      this.message=bannerTick<=0?'':bannerTick<40?`ROUND ${this.round}`:bannerTick<78?'READY':'FIGHT!';
      if(bannerTick===78)this.emit('fight');
      if(bannerTick>=108){this.phase='fight';this.phaseTick=0;this.message='';this.inputs.forEach(i=>i.pressed.clear());for(const f of this.fighters)this.changeState(f,'idle');}
      return;
    }
    if(this.phase==='roundEnd'||this.phase==='matchEnd'){
      for(const f of this.fighters){
        f.stateFrame++;if(f.y>0||f.vy!==0){f.y=Math.max(0,f.y+f.vy);f.vy-=(this.motionData?.physics?.(f.id)?.gravity??.35)*2;if(f.y===0)f.vy=0;}
        if(f.pendingWin&&f.y===0){f.pendingWin=false;this.changeState(f,'win');this.roundEndDuration=Math.max(this.roundEndDuration,this.phaseTick+(this.motionData?.stateProfile?.(f.id,'win')?.duration||150));}
      }
      if(this.phase==='roundEnd'&&this.phaseTick>=(this.roundEndDuration||150))this.nextRound();
      return;
    }
    if(this.hitstop>0){this.hitstop--;return;}
    if(this.mode!=='versus'&&active(1))this.updateAI();
    for(let p=0;p<2;p++)if(active(p)&&!processTechnique(this,p))this.readInput(p);
    for(let p=0;p<2;p++)if(active(p))this.updateFighter(p);
    restoreTechniqueInputs(this);
    this.updateBindings(superFreezeOwners);
    this.resolvePush(superFreezeOwners);
    this.fxData?.step?.(this,{superFreezeOwners});
    // Collect both contacts before applying stun: neither player gets update-order priority.
    const contacts=[active(0)?this.collectMelee(0):null,active(1)?this.collectMelee(1):null,...(this.fxData?.contacts?.(this,{superFreezeOwners})||[])].filter(Boolean);
    for(const contact of contacts)this.applyHit(contact.owner,contact.target,contact.move,contact.hit);
    if(!superFreezeOwners.length)this.updateProjectiles();
    for(let p=0;p<2;p++){
      if(!active(p))continue;
      this.inputs[p].pressed.clear();const f=this.fighters[p];
      if(this.comboClock[p]>0)this.comboClock[p]--;else this.combo[p]=0;
      if(this.settings.infiniteHp)f.hp=f.maxHp;
      if(this.settings.infinitePower)f.power=f.maxPower;
      if(this.mode==='training'&&f.hp>0){
        f.recoverClock++;
        if(f.recoverClock>160&&f.state!=='hit'&&f.state!=='block')f.hp=f.maxHp;
      }
    }
    if(!superFreezeOwners.length&&!this.settings.infiniteTime&&this.mode!=='training'){
      this.timeFrames=Math.max(0,this.timeFrames-1);this.timeLeft=Math.ceil(this.timeFrames/60);
      if(this.timeFrames===0){this.endRound(this.fighters[0].hp===this.fighters[1].hp?-1:(this.fighters[0].hp>this.fighters[1].hp?0:1),'TIME UP');return;}
    }
    this.evaluateKO();
  }
  directionFor(player){
    const i=this.inputs[player],f=this.fighters[player];
    const h=(i.held.has('right')?1:0)-(i.held.has('left')?1:0);
    const v=(i.held.has('up')?1:0)-(i.held.has('down')?1:0);
    return {h,v,dir:v>0?(h*f.facing<0?7:h*f.facing>0?9:8):v<0?(h*f.facing<0?1:h*f.facing>0?3:2):(h*f.facing<0?4:h*f.facing>0?6:5)};
  }
  hasMotion(player,pattern,window=32){
    const dirs=this.inputs[player].directions.filter(d=>this.tick-d.tick<=window&&d.dir!==5);
    let n=pattern.length-1;
    for(let k=dirs.length-1;k>=0&&n>=0;k--){if(dirs[k].dir===pattern[n])n--;}
    return n<0;
  }
  recordInput(player,action){
    if(player===0){this.inputHistory.unshift({action,frame:this.frame});this.inputHistory=this.inputHistory.slice(0,12);}
  }
  commandAttack(player,button){
    const resolved=this.motionData?.commandAttack?.(this,player,button);
    if(resolved!==undefined)return resolved;
    const f=this.fighters[player],i=this.inputs[player],d=this.directionFor(player);
    const punch=button==='lp'||button==='hp',kick=button==='lk'||button==='hk';
    const motion=(pattern,window=42)=>this.hasMotion(player,pattern,window);
    if(f.id==='kyo'&&f.state==='attack'&&f.attack==='special'&&f.move?.rekka){
      if(f.moveKey==='kyo.aragami'&&punch&&motion([2,3,6]))return 'special';
      if(f.moveKey==='kyo.dokugami'&&punch&&motion([6,3,2,1,4]))return 'special';
      if(f.moveKey==='kyo.konokizu'&&(punch||kick))return 'special';
      if(f.moveKey==='kyo.tsumiyomi'&&punch&&d.h===f.facing)return 'special';
      return button;
    }
    if(punch){
      if(f.id==='kyo'&&motion([2,1,4,1,2,3,6],52))return 'super';
      if(f.id==='kyo'&&motion([2,3,6,2,3,6],48))return 'superAlt';
      if(['iori','ryo','leona'].includes(f.id)&&motion([2,3,6,3,2,1,4],52))return 'super';
      if(f.id==='terry'&&motion([2,1,4,1,6],48))return 'super';
      if(f.id==='mai'&&motion([2,1,4,2,1,4],48))return 'super';
      if(f.id==='ryo'&&motion([2,3,6,2,3,6],48))return 'superAlt';
      if(f.id==='leona'){
        if(d.v>0&&i.downReadyUntil>=this.tick)return 'upper';
        if(d.h===f.facing&&i.backReadyUntil>=this.tick)return 'specialBack';
      }else{
        if(motion([6,2,3],26))return 'upper';
        if(motion([2,3,6],30))return 'special';
        if(['iori','terry','mai'].includes(f.id)&&motion([2,1,4],30))return 'specialBack';
      }
    }
    if(kick){
      if(f.id==='terry'&&motion([2,3,6,2,3,6],48))return 'superAlt';
      if(['kyo','ryo'].includes(f.id)&&motion([6,3,2,1,4],40))return 'specialBack';
      if(f.id==='leona'&&d.h===f.facing&&i.backReadyUntil>=this.tick)return 'special';
    }
    return button;
  }
  activateMax(player){
    const f=this.fighters[player];
    if(!this.canAct(f)||f.y>0||f.maxMode)return false;
    if(f.power<100){this.emit('meter',{player,text:'MAX 발동: 파워 1칸 필요'});return false;}
    f.power-=100;f.maxMode=true;f.maxFrames=600;f.state='max';f.stateFrame=0;f.vx=0;f.attack=null;f.move=null;f.crouching=false;
    this.effect('max',f.x,88,28,'#ffdd42',f.facing,{owner:player,spriteId:f.id});this.hitstop=10;this.recordInput(player,'MAX');this.emit('max',{player});return true;
  }
  readInput(player){
    const i=this.inputs[player],f=this.fighters[player],d=this.directionFor(player);
    if(d.dir!==i.lastDir){i.directions.push({dir:d.dir,tick:this.tick});i.directions=i.directions.filter(x=>this.tick-x.tick<60);i.lastDir=d.dir;}
    if(d.h===-f.facing)i.backCharge++;else{if(i.backCharge>0){i.lastBackCharge=i.backCharge;i.lastBackChargeTick=this.tick;}if(i.backCharge>=30)i.backReadyUntil=this.tick+10;i.backCharge=0;}
    if(d.v<0){i.downCharge++;i.lastDown=this.tick;}else{if(i.downCharge>0){i.lastDownCharge=i.downCharge;i.lastDownChargeTick=this.tick;}if(i.downCharge>=30)i.downReadyUntil=this.tick+10;i.downCharge=0;}
    // Direction changes inside quarter-circle commands must not trigger a dash.
    if(d.v!==0){i.lastTap=-1000;i.tapDirection=0;}
    if(d.v===0&&d.h!==0&&d.h!==i.lastHorizontal){
      if(this.tick-i.lastTap<15&&i.tapDirection===d.h){
        if(d.h===f.facing)i.run=true;
        else if(f.y===0&&this.canAct(f)){
          this.changeState(f,'backstep');f.jumpType='backstep';f.invuln=1;f.backstepLaunched=false;
          const physics=this.motionData?.physics?.(f.id);
          if(physics){f.y=0;f.vy=0;f.vx=0;}else{f.y=.1;f.vy=4.7;f.vx=-f.facing*4.6;}
        }
      }
      i.tapDirection=d.h;i.lastTap=this.tick;
    }
    if(d.h===0||d.h!==f.facing)i.run=false;
    f.running=i.run&&d.h===f.facing;f.walkBack=d.h===-f.facing;
    i.lastHorizontal=d.v===0?d.h:0;
    const abc=i.held.has('lp')&&i.held.has('lk')&&i.held.has('hp')&&['lp','lk','hp'].some(a=>i.pressed.has(a));
    if(i.pressed.has('max')||abc){this.activateMax(player);i.buffer=null;return;}
    if(i.pressed.has('roll')||(i.pressed.has('lp')&&i.held.has('lk'))||(i.pressed.has('lk')&&i.held.has('lp'))){
      if(f.state==='hit'&&f.knockdown&&f.y<28&&f.vy<0){f.y=0;f.vy=0;f.state='roll';f.stateFrame=0;f.stun=0;f.knockdown=false;f.rollDir=d.h||-f.facing;f.vx=f.rollDir*5;f.invuln=24;this.emit('roll');return;}
      if(f.y===0&&(this.canAct(f)||f.state==='block'&&f.power>=100)){
        const wasBlocking=f.state==='block';if(wasBlocking)f.power-=100;
        f.state='roll';f.stateFrame=0;f.attack=null;f.move=null;f.stun=0;f.rollDir=d.h||(wasBlocking?-f.facing:f.facing);f.vx=f.rollDir*5.8;
        this.recordInput(player,'ROLL');this.emit('roll');return;
      }
    }
    if(i.pressed.has('hp')&&i.held.has('hk')||i.pressed.has('hk')&&i.held.has('hp')){
      i.pressed.delete('hp');i.pressed.delete('hk');i.pressed.add('blowback');
    }
    for(const action of ATTACK_ACTIONS)if(i.pressed.has(action)){
      let attack=NORMALS.includes(action)?this.commandAttack(player,action):action;
      if(attack===action&&['hp','hk'].includes(action)&&d.h&&Math.abs(f.x-this.fighters[1-player].x)<68&&f.y===0&&this.fighters[1-player].y===0&&!['hit','block','down'].includes(this.fighters[1-player].state)){
        attack='throw';f.throwButton=action;
      }
      i.buffer={attack,button:action,expires:this.tick+8};break;
    }
    if(i.buffer){
      if(i.buffer.expires<this.tick)i.buffer=null;
      else if(this.startAttack(player,i.buffer.attack,i.buffer.button)){i.buffer=null;i.directions=d.dir===5?[]:[{dir:d.dir,tick:this.tick}];i.backReadyUntil=-1;i.downReadyUntil=-1;}
    }
    if(!this.canAct(f))return;
    const physics=this.motionData?.physics?.(f.id);
    if(f.y>0){
      if(!i.held.has('up')&&f.jumpHeld<7&&f.vy>4){f.vy=Math.min(f.vy,physics?-physics.hop.vy*2:5.4);f.jumpType=f.jumpType==='super'?'hyperhop':'hop';}
      return;
    }
    if(i.pressed.has('up')){
      const boosted=i.run||this.tick-i.lastDown<=10;
      if(physics&&this.motionData?.stateProfile?.(f.id,'jumpStart')){
        this.changeState(f,'jumpStart');f.pendingJump={direction:d.h,boosted};f.vx=0;f.vy=0;
      }else{f.state='jump';f.stateFrame=0;f.y=.1;f.vy=boosted?13.4:12.0;f.vx=d.h*(boosted?4.5:3.1);}
      f.jumpHeld=0;f.airAttack=false;f.crouching=false;f.jumpType=boosted?'super':'normal';f.jumpTailTick=null;f.hitFallTick=null;
      this.recordInput(player,'JUMP');this.emit('jump');return;
    }
    f.crouching=i.held.has('down');
    if(f.crouching){this.changeState(f,'crouch');f.vx=0;}
    else if(d.h&&!i.held.has('guard')){
      const mode=i.run?'run':d.h===f.facing?'forward':'back';
      if(f.locomotionMode!==mode){f.locomotionMode=mode;f.locomotionTick=0;}else f.locomotionTick=(f.locomotionTick||0)+1;
      this.changeState(f,'walk');
      f.vx=physics?f.facing*2*(i.run?physics.runFwd:d.h===f.facing?physics.walkFwd:physics.walkBack):d.h*CHARACTERS[f.id].speed*(i.run?1.8:d.h===f.facing?1:.72);
      if(physics&&i.run&&f.locomotionTick<physics.runStartTicks)f.vx=0;
    }else{if(f.state!=='land')this.changeState(f,'idle');f.vx=0;f.locomotionMode=null;}
  }
  canAct(f){return ['idle','walk','crouch','jump'].includes(f.state)||f.state==='land'&&f.stateFrame>=(this.motionData?.stateProfile?.(f.id,'land')?.controlAt??Infinity);}
  changeState(f,state){if(f.state!==state){f.state=state;f.stateFrame=0;f.stateStartTick=this.tick;}}
  moveProfile(f,attack,button,variant,rekkaStep=0,previous=null){
    const m={...MOVES[attack],cancelable:false,timingSource:'authored',moveKey:`${f.id}.${attack}`,moveName:attack,strong:previous?.strong??['hp','hk'].includes(button)};
    if(NORMALS.includes(attack)){
      m.cancelable=['lp','lk'].includes(attack)||variant==='close'&&attack==='hp'||variant==='crouch'&&attack==='hp';
      if(variant==='close'&&['hp','hk'].includes(attack)){m.startup=attack==='hp'?5:7;m.range=attack==='hp'?80:91;m.recovery=attack==='hp'?17:20;}
      if(variant==='far'&&attack==='hp')m.range=f.id==='iori'?112:f.id==='ryo'?105:99;
      if(variant==='far'&&attack==='hk')m.range=f.id==='leona'?135:f.id==='mai'?133:126;
      if(variant==='crouch'){m.low=8;m.high=attack==='hp'?105:67;if(attack==='hk'){m.launch=5;m.stun=41;m.cancelable=false;}}
      if(variant==='air'){m.low=0;m.high=80;m.range+=8;m.recovery=15;m.cancelable=false;}
      m.moveName={lp:'약손',lk:'약발',hp:'강손',hk:'강발'}[attack];m.moveKey=`${f.id}.${variant}.${attack}`;
      return m;
    }
    if(attack==='special'){
      m.moveName=CHARACTERS[f.id].special;m.projectile=CHARACTERS[f.id].projectile;
      if(f.id==='kyo'){
        m.strong=previous?.strong??button==='hp';
        const strong=m.strong,kick=['lk','hk','special'].includes(button);
        const key=rekkaStep===2?(strong?'batsuyomi':kick?'nanase':'yanosabi'):rekkaStep===1?(strong?'tsumiyomi':'konokizu'):strong?'dokugami':'aragami';
        m.moveName={aragami:'황물기',dokugami:'독물기',konokizu:'구상',yanosabi:'팔청',nanase:'칠뢰',tsumiyomi:'죄읊기',batsuyomi:'벌읊기'}[key];m.moveKey=`kyo.${key}`;
        m.range=strong?154:146;m.startup=rekkaStep?9:strong?18:12;m.active=12;m.rekka=rekkaStep<2;m.damage=rekkaStep===2?115:rekkaStep===1?75:strong?155:135;m.launch=rekkaStep===2?7:0;
      }
      if(f.id==='leona'){m.moveKey='leona.grandSaber';m.range=102;m.active=16;m.startup=10;m.rush=true;}
      if(f.id==='terry')m.moveKey='terry.powerWave';
      if(f.id==='iori')m.moveKey='iori.yamiBarai';
      if(f.id==='mai')m.moveKey='mai.kachosen';
      if(f.id==='ryo'){m.moveKey='ryo.koouken';m.range=125;m.projectileLife=13;m.projectileSpeed=3.4;}
    }
    if(attack==='specialBack'){
      const names={kyo:'금월 양',iori:'규화',terry:'번 너클',mai:'용염무',leona:'볼텍 런처',ryo:'비연질풍각'};
      const keys={kyo:'kototsuki',iori:'aoiHana',terry:'burnKnuckle',mai:'ryuuenbu',leona:'balticLauncher',ryo:'hienShippukyaku'};
      m.moveName=names[f.id];m.moveKey=`${f.id}.${keys[f.id]}`;
      if(['kyo','terry','ryo'].includes(f.id)){m.rush=true;m.active=18;m.range=110;}
      if(f.id==='iori'){m.rekka=true;m.moveKey+=''+rekkaStep;m.startup=8;m.damage=rekkaStep===2?110:82;m.launch=rekkaStep===2?8:0;m.range=135;}
      if(f.id==='mai'){m.range=115;m.high=185;m.startup=9;}
      if(f.id==='leona'){m.projectile=true;m.projectileLife=36;m.projectileSpeed=.8;m.high=170;}
    }
    if(attack==='upper'){
      const names={kyo:'귀신태우기',iori:'귀신태우기',terry:'라이징 태클',mai:'백로의 춤',leona:'문 슬래셔',ryo:'호포'};
      const keys={kyo:'oniyaki',iori:'oniyaki',terry:'risingTackle',mai:'hakuro',leona:'moonSlasher',ryo:'kohou'};
      m.moveName=names[f.id];m.moveKey=`${f.id}.${keys[f.id]}`;m.launch=10;
      if(f.id==='leona'){m.startup=6;m.high=220;m.range=125;m.upperGround=true;}
      if(f.id==='mai'){m.launch=6;m.high=175;m.upperGround=true;}
    }
    if(SUPERS.includes(attack)){
      m.noMeter=true;
      m.moveName=attack==='super'?CHARACTERS[f.id].super:{kyo:'무식',terry:'하이 앵글 가이저',ryo:'천지패황권'}[f.id]||CHARACTERS[f.id].super;
      m.moveKey=`${f.id}.${attack==='superAlt'?{kyo:'mushiki',terry:'highAngleGeyser',ryo:'tenchiHaouken'}[f.id]||'superAlt':{kyo:'orochinagi',iori:'yaotome',terry:'powerGeyser',mai:'hououNoMai',leona:'vSlasher',ryo:'ryuukoRanbu'}[f.id]}`;
      // Body fallback cannot damage before the source helper becomes active.
      // Loaded FX replaces these approximate rectangles with helper collision.
      if(f.id==='kyo'&&attack==='super'){m.range=270;m.damage=290;m.startup=55;m.active=17;m.recovery=27;m.timingSource='source-cns-event';}
      if(f.id==='kyo'&&attack==='superAlt'){m.range=166;m.damage=82;m.active=38;m.multihit=10;m.launch=0;}
      if(f.id==='terry'&&attack==='super'){m.range=205;m.high=260;m.damage=310;m.startup=42;m.active=9;m.recovery=48;m.timingSource='source-cns-event';}
      if(f.id==='terry'&&attack==='superAlt'){m.rush=true;m.range=120;m.damage=110;m.multihit=11;}
      if(['iori','ryo'].includes(f.id)&&attack==='super'){m.range=116;m.active=38;m.damage=88;m.launch=0;m.rush=true;m.multihit=9;}
      if(f.id==='ryo'&&attack==='superAlt'){m.range=145;m.startup=22;m.damage=340;m.active=8;m.stun=75;}
      if(f.id==='mai'){m.range=130;m.high=225;m.active=36;m.multihit=9;m.damage=82;m.launch=5;}
      if(f.id==='leona'){m.range=125;m.high=150;m.low=-35;m.active=24;m.damage=280;m.rush=true;m.dive=true;}
    }
    const sourceVariant=getMoveVariant(m.moveKey,m.strong);
    if(sourceVariant){m.sourceVariant=sourceVariant;Object.assign(m,sourceVariant.move||{});}
    return m;
  }
  startAttack(player,attack,button=attack,options={}){
    const f=this.fighters[player],i=this.inputs[player];
    const requestedVariant=f.y>0?'air':i.held.has('down')?'crouch':Math.abs(f.x-this.fighters[1-player].x)<82?'close':'far';
    const exactKey=options.exactSource&&String(attack).startsWith('source:')?attack.slice(7):null;
    const exactMove=exactKey&&this.motionData?.data?.[f.id]?.combat?.moves?.[exactKey];
    const sourceDefinition=exactMove?{...exactMove,key:exactKey}:this.motionData?.moveDefinition?.(f,attack,button,requestedVariant);
    if(sourceDefinition===null)return false;
    if(sourceDefinition)attack=sourceDefinition.category||'special';
    else if(!LEGACY_IDS.includes(f.id))return false;
    if(!sourceDefinition&&attack==='superAlt'&&!['kyo','terry','ryo'].includes(f.id))attack='super';
    if(!MOVES[attack])return false;
    const guardCancel=f.state==='block'&&attack==='blowback'&&f.power>=100;
    const oldMove=f.move;
    const normalCancel=f.state==='attack'&&f.hitConfirmed&&oldMove?.cancelable&&f.stateFrame>=oldMove.startup&&f.stateFrame<oldMove.startup+oldMove.active+8&&(SPECIALS.includes(attack)||SUPERS.includes(attack));
    const rekka=f.state==='attack'&&oldMove?.rekka&&f.attack===attack&&f.rekkaStep<2&&f.stateFrame>=oldMove.startup&&f.stateFrame<oldMove.startup+oldMove.active+18;
    if(!this.canAct(f)&&!normalCancel&&!rekka&&!guardCancel)return false;
    const airSuper=(sourceDefinition?.air===true||f.id==='leona'&&attack==='super')&&f.y>0;
    if(f.y>0&&(!NORMALS.includes(attack)&&attack!=='blowback'&&!airSuper||f.airAttack&&!airSuper))return false;
    if((sourceDefinition?.air===true||f.id==='leona'&&SUPERS.includes(attack))&&f.y===0){this.emit('meter',{player,text:'점프 중 사용하는 기술입니다'});i.buffer=null;return false;}
    if(SUPERS.includes(attack)&&f.power<100){this.emit('meter',{player,text:'초필살기: 파워 1칸 필요'});i.buffer=null;return false;}
    f.isMaxSuper=SUPERS.includes(attack)&&f.maxMode;
    if(SUPERS.includes(attack)){
      f.power-=100;if(f.maxMode){f.maxMode=false;f.maxFrames=0;}
      this.hitstop=16;this.effect('super',f.x,f.y+88,42,CHARACTERS[f.id].color,f.facing,{owner:player,spriteId:f.id});this.shake=5;this.emit('super',{id:f.id,player});
    }else this.emit(SPECIALS.includes(attack)?'fire':['hp','hk','blowback','throw'].includes(attack)?'heavy':'light',{id:f.id,player});
    if(guardCancel)f.power-=100;
    f.crouching=f.y===0&&i.held.has('down')&&NORMALS.includes(attack);
    f.normalVariant=f.y>0?'air':f.crouching?'crouch':Math.abs(f.x-this.fighters[1-player].x)<82?'close':'far';
    f.rekkaStep=rekka?f.rekkaStep+1:0;
    f.state='attack';f.stateFrame=0;f.attack=attack;
    f.move=sourceDefinition?{...MOVES[attack],...sourceDefinition,moveKey:sourceDefinition.key,moveName:sourceDefinition.name,
      sourceDefinition,strong:['hp','hk'].includes(button),cancelable:sourceDefinition.cancelable??NORMALS.includes(attack),timingSource:'source-cns'}:
      this.moveProfile(f,attack,button,f.normalVariant,f.rekkaStep,rekka?oldMove:null);
    f.moveName=f.move.moveName;f.moveKey=f.move.moveKey;f.animId=null;
    f.hitTargets.clear();f.hitConfirmed=false;f.hitLanded=false;f.guardConfirmed=false;f.lastHitTarget=null;f.projectileSpawned=false;f.attackSerial++;
    if(f.y>0)f.airAttack=true;else f.vx=0;
    f.move.damageMultiplier=f.isMaxSuper?1.4:f.maxMode?1.25:1;
    if(f.y>0&&(NORMALS.includes(attack)||attack==='blowback')){const physics=this.motionData?.physics?.(f.id);if(physics)f.move.gravity=physics.gravity*2;}
    if(f.maxMode)f.move.damage=Math.round(f.move.damage*1.25);
    if(f.isMaxSuper){f.move.damage=Math.round(f.move.damage*1.4);f.move.chip=Math.round((f.move.chip||0)*1.4);}
    if(guardCancel){f.move.startup=3;f.move.damage=30;f.move.meter=0;f.move.guardCancel=true;f.invuln=14;f.stun=0;}
    if(SPECIALS.includes(attack))f.power=clamp(f.power+4,0,f.maxPower);
    this.motionData?.configureAttack?.(f);
    this.fxData?.configureAttack?.(f,this);
    this.recordInput(player,attack.toUpperCase());return true;
  }
  updateFighter(player){
    const f=this.fighters[player],opp=this.fighters[1-player];
    if(f.state==='attack'||f.stateStartTick!==this.tick)f.stateFrame++;
    f.invuln=Math.max(0,f.invuln-1);
    const physics=this.motionData?.physics?.(f.id);
    if(f.maxMode){f.maxFrames=Math.max(0,f.maxFrames-1);if(!f.maxFrames)f.maxMode=false;}
    if(f.state==='max'&&f.stateFrame>=24){f.state='idle';f.stateFrame=0;}
    if(f.state==='down'){
      f.stun--;if(f.stun<=0){const getup=this.motionData?.stateProfile?.(f.id,'getup');this.changeState(f,getup?'getup':'idle');f.knockdown=false;f.invuln=getup?getup.duration:8;}
    }
    if(['getup','land','backstepLand'].includes(f.state)){
      const profile=this.motionData?.stateProfile?.(f.id,f.state);
      if(f.state==='getup')f.invuln=Math.max(f.invuln,1);
      if(profile&&f.stateFrame>=profile.duration){this.changeState(f,'idle');f.vx=0;}
    }
    if(f.state==='jumpStart'&&physics){
      const profile=this.motionData.stateProfile(f.id,'jumpStart');
      if(f.stateFrame>=profile.duration){
        const pending=f.pendingJump||{},jump=pending.boosted?physics.runJump:physics.jump,hop=!this.inputs[player].held.has('up');
        this.changeState(f,'jump');f.y=.1;f.vy=-2*(hop?physics.hop.vy:jump.vy);
        f.jumpDirection=(pending.direction||0)*f.facing;
        f.vx=f.jumpDirection===0?0:f.facing*2*(f.jumpDirection>0?jump.fwd:jump.back);
        f.jumpType=hop?(pending.boosted?'hyperhop':'hop'):pending.boosted?'super':'normal';
        f.repairMaiJumpTail=f.id==='mai';f.jumpTailTick=null;f.jumpHeld=0;f.pendingJump=null;
      }
    }
    if(f.state==='backstep'&&physics){
      const back=physics.backstep;
      if(!f.backstepLaunched&&f.stateFrame>=back.startTicks){f.backstepLaunched=true;f.vx=back.vx*2*f.facing;f.vy=-back.vy*2;f.y=.1;}
      else if(f.backstepLaunched)f.vx*=back.drag;
      if(back.duration&&f.stateFrame>=back.duration){f.y=0;f.vy=0;f.vx=0;this.changeState(f,'backstepLand');}
    }
    if(this.canAct(f))f.guardGauge=Math.min(100,f.guardGauge+.08);
    if(this.canAct(f)&&f.y===0&&Math.abs(opp.x-f.x)>4)f.facing=opp.x>=f.x?1:-1;
    if(f.state==='roll'){
      if(f.stateFrame<24)f.invuln=2;
      else f.vx*=.72;
      if(f.stateFrame>=34){f.state='idle';f.stateFrame=0;f.vx=0;}
    }
    if(f.state==='attack'){
      const previousPhase=f.motionPhase,previouslyEntered=f.motionEntered;
      this.motionData?.advance?.(f,this);
      const m=f.move;
      this.advanceSourceMotion(f);
      const phase=f.motionPlan?.segments[f.motionPhase||0];
      if(phase?.bindToTarget&&(!previouslyEntered||previousPhase!==f.motionPhase)&&f.hitLanded){
        const target=this.fighters[f.lastHitTarget],offset=phase.bindToTarget;
        if(target?.hp>0&&target.side!==f.side){
          f.x=clamp(target.x+(offset.x||0)*2*target.facing,44,596);
          f.y=Math.max(0,target.y-(offset.y||0)*2);
        }
      }
      if(phase?.drag!==undefined)f.vx*=phase.drag;
      if(f.attack==='upper'&&!m.motionDriven){
        if(f.stateFrame<12)f.invuln=2;
        if(!m.sourceMotion&&f.stateFrame===m.startup&&!m.upperGround){f.vy=10;f.y=Math.max(.1,f.y);f.vx=f.facing*1.65;}
      }
      if(!m.motionDriven&&!m.sourceMotion&&SPECIALS.includes(f.attack)&&m.rush){
        const begin=m.rushStart??m.startup,end=m.rushEnd??m.startup+m.active;
        if(f.stateFrame>=begin&&f.stateFrame<end)f.vx=f.facing*Math.min(m.rushSpeed??6.4,Math.max(0,(opp.x-f.x)*f.facing-62));
        else if(f.stateFrame>=end&&f.y===0)f.vx=0;
      }
      else if(f.attack==='special'&&f.id==='kyo'&&f.stateFrame===m.startup)f.vx=f.facing*3;
      if(!m.motionDriven&&SUPERS.includes(f.attack)&&f.stateFrame>=m.startup&&f.stateFrame<m.startup+m.active){
        if(m.rush){f.vx=f.facing*7.8;f.invuln=f.stateFrame<m.startup+5?2:0;}
        if(m.dive&&f.stateFrame===m.startup)f.vy=-7.5;
        if((f.stateFrame-m.startup)%6===0)this.effect('fire',f.x+f.facing*(f.id==='terry'?72:85),f.y+65,24,CHARACTERS[f.id].color,f.facing,{owner:player,spriteId:f.id,attack:f.attack,moveKey:f.moveKey});
      }
      if(m.projectile&&!f.projectileSpawned&&f.stateFrame>=(m.projectileTick??m.startup)){
        f.projectileSpawned=true;const p={x:f.x+f.facing*(m.projectileOffsetX??48),y:f.y+(m.projectileOffsetY??(f.id==='terry'||f.id==='iori'?30:87)),owner:player,id:f.id,color:CHARACTERS[f.id].color,face:f.facing,vx:f.facing*(m.projectileSpeed??(f.id==='mai'?6.7:5.4)),life:m.projectileLife||105,age:0,radius:f.id==='mai'?17:25,damage:m.damage,move:{...m},height:48,serial:f.attackSerial,super:false};
        this.fxData?.configureProjectile?.(p,this);this.projectiles.push(p);
        this.effect('fire',f.x+f.facing*48,72,14,CHARACTERS[f.id].color,f.facing,{owner:player,spriteId:f.id,attack:f.attack,moveKey:f.moveKey});
      }
      const total=m.startup+m.active+m.recovery;
      if(m.sourceProgram?f.sourceRun?.done:f.motionPlan?f.motionDone:(!m.untilLand||f.y===0)&&f.stateFrame>=total){f.attack=null;f.move=null;f.motionFrozen=false;f.state=f.y>0?'jump':'idle';f.stateFrame=0;if(f.y===0)f.vx=0;}
      else if(!m.motionDriven&&!m.sourceMotion&&f.stateFrame>=m.startup+m.active&&f.y===0)f.vx*=.7;
    }
    if(f.state==='hit'||f.state==='block'){
      f.stun--;f.vx*=.86;
      if(f.stun<=0&&f.y===0){f.state='idle';f.stateFrame=0;f.attack=null;f.knockdown=false;f.invuln=2;}
    }
    if((f.y>0||f.vy>0)&&!(f.state==='attack'&&f.motionFrozen)){
      f.jumpHeld++;f.y+=f.vy;
      f.vy-=f.state==='attack'?(f.move?.gravity??.66):f.state==='hit'?(f.hitGravity??.66):physics&&['jump','backstep'].includes(f.state)?(f.state==='backstep'?physics.backstep.gravity:physics.gravity)*2:.66;
      if(f.state==='jump'&&f.repairMaiJumpTail&&f.vy<4){f.jumpTailTick=Number.isFinite(f.jumpTailTick)?f.jumpTailTick+1:0;}
      if(f.state==='hit'&&f.vy<=0){f.hitFallTick=Number.isFinite(f.hitFallTick)?f.hitFallTick+1:0;}
      if(f.y<=0){if(f.move?.sourceProgram){f.sourceRun.landedVelocity=f.vy;f.sourceRun.landedPosition=f.y;}f.y=0;f.vy=0;f.vx*=.5;f.airAttack=false;
        this.fxData?.land?.(player,this);
        if(f.state==='jump'||f.state==='backstep'){
          const state=f.state==='backstep'?'backstepLand':'land';this.changeState(f,this.motionData?.stateProfile?.(f.id,state)?state:'idle');f.vx=0;
        }
        else if(f.state==='hit'&&f.knockdown){this.changeState(f,'down');f.stun=this.motionData?.stateProfile?.(f.id,'down')?.duration??32;f.vx=0;}
        else if(f.state==='attack'&&(['lp','lk','hp','hk','blowback'].includes(f.attack)||f.move?.sourceProgram&&f.sourceRun?.physics==='A')){
          if(f.sourceRun)f.sourceRun.done=true;
          this.changeState(f,this.motionData?.stateProfile?.(f.id,'land')?'land':'idle');f.attack=null;f.move=null;f.vx=0;
        }
        this.effect('dust',f.x,0,13,'#bdc0ca',f.facing,{owner:player,spriteId:f.id});
      }
    }
    f.x=clamp(f.x+f.vx,44,596);
    if(f.y===0&&f.state==='idle')f.vx=0;
  }
  advanceSourceMotion(f){
    const motion=f.move?.sourceMotion;if(!motion||f.move.motionDriven)return;
    const tick=f.stateFrame;
    if(motion.gravity!==undefined)f.move.gravity=motion.gravity;
    for(const event of motion.events||[])if(event.tick===tick){
      if(event.x!==undefined)f.x=clamp(f.x+event.x*f.facing,44,596);
      if(event.vx!==undefined)f.vx=event.vx*f.facing;
      if(event.vy!==undefined)f.vy=event.vy;
      if(event.ground){f.y=0;f.vy=0;}
    }
    const drag=motion.drag;
    if(drag&&tick>=drag.from&&tick<drag.until)f.vx*=drag.factor;
    for(const range of motion.ranges||[])if(tick>=range.from&&tick<range.until)
      f.x=clamp(f.x+(range.x||0)*f.facing,44,596);
  }
  updateBindings(superFreezeOwners=[]){
    const bindings=new Map(),releases=new Map();
    for(const f of this.fighters){
      const phase=f.state==='attack'&&!f.motionDone?(f.move?.sourceProgram?{bind:f.sourceRun?.binding}:f.motionPlan?.segments[f.motionPhase||0]):null;
      const target=this.fighters[f.lastHitTarget];
      if(phase?.bind&&f.hitConfirmed&&f.hp>0&&target?.hp>0)bindings.set(target.side,{owner:f,offset:phase.bind});
      if(phase?.releaseTarget&&f.motionReleasePhase!==f.motionPhase&&f.hitLanded&&target?.hp>0){
        releases.set(target.side,{owner:f,release:phase.releaseTarget});f.motionReleasePhase=f.motionPhase;
      }
    }
    for(const target of this.fighters){
      if(superFreezeOwners.length&&!superFreezeOwners.includes(target.side))continue;
      const binding=bindings.get(target.side);
      if(target.boundBy!==null&&binding?.owner.side!==target.boundBy){target.boundBy=null;if(target.state==='hit')target.stun=Math.max(target.stun,6);}
      if(!binding){
        target.boundPose=null;
        const pending=releases.get(target.side);
        if(pending){
          const {owner,release}=pending;
          target.vx=release.vx*owner.facing;target.vy=release.vy;target.hitGravity=release.gravity;
          target.hitAirAction=this.motionData?.available?.(target.id,release.action)?release.action:release.fallbackAction;
          target.hitFallAction=release.fallAction??(target.hitAirAction===5051?5061:5060);
          target.hitFallTick=null;target.state='hit';target.stateFrame=0;target.knockdown=!!release.knockdown;
          target.stun=Math.max(target.stun,2);
        }
        continue;
      }
      const {owner,offset}=binding,dx=(offset.x||0)*2*owner.facing;
      const desired=owner.x+dx;
      owner.x=clamp(owner.x+clamp(desired,44,596)-desired,44,596);
      target.x=clamp(owner.x+dx,44,596);target.y=Math.max(0,owner.y-(offset.y||0)*2);
      target.boundBy=owner.side;target.state='hit';target.attack=null;target.move=null;target.stun=Math.max(target.stun,2);
      target.vx=0;target.vy=0;target.knockdown=false;
      const sample=this.motionData?.choose?.(owner);
      target.boundPose=offset.pose?{...offset.pose,tick:offset.pose.tick??(sample?sample.at+sample.elapsed:0)}:null;
    }
  }
  resolvePush(superFreezeOwners=[]){
    const [a,b]=this.fighters;
    const alignedCapture=(f,target)=>f.state==='attack'&&f.hitLanded&&f.lastHitTarget===target.side&&f.motionPlan?.segments[f.motionPhase||0]?.bindToTarget;
    if(a.state==='roll'||b.state==='roll'||a.boundBy===b.side||b.boundBy===a.side||alignedCapture(a,b)||alignedCapture(b,a)||Math.abs(a.y-b.y)>95)return;
    let delta=b.x-a.x;const width=62;if(Math.abs(delta)>=width)return;
    const sign=delta>=0?1:-1,overlap=width-Math.abs(delta);
    if(superFreezeOwners.length===1){const moving=this.fighters[superFreezeOwners[0]],fixed=this.fighters[1-moving.side];moving.x=clamp(fixed.x+(moving.x<fixed.x?-width:width),44,596);return;}
    a.x=clamp(a.x-sign*overlap*.5,44,596);b.x=clamp(b.x+sign*overlap*.5,44,596);
    if(Math.abs(a.x-b.x)<width){if(a.x<=44||a.x>=596)b.x=clamp(a.x+sign*width,44,596);else a.x=clamp(b.x-sign*width,44,596);}
  }
  getHitbox(f){
    if(f.move?.helperOnly)return null;
    const source=this.motionData?.hitbox?.(f);if(source!==undefined)return source;
    if(f.state!=='attack'||!f.move||f.stateFrame<f.move.startup||f.stateFrame>=f.move.startup+f.move.active)return null;
    if(f.move.projectile)return null;
    return {x:f.facing===1?f.x+15:f.x-f.move.range,y:f.y+f.move.low,w:f.move.range-15,h:f.move.high-f.move.low};
  }
  getHurtbox(f){const source=this.motionData?.hurtbox?.(f);if(source!==undefined)return source;return {x:f.x-25,y:f.y+5,w:50,h:f.crouching?94:f.state==='down'?32:168};}
  getHitboxes(f){if(f.move?.helperOnly)return [];const source=this.motionData?.hitboxes?.(f);if(source!==undefined)return source;const box=this.getHitbox(f);return box?[box]:[];}
  getHurtboxes(f){const source=this.motionData?.hurtboxes?.(f);if(source!==undefined)return source;const box=this.getHurtbox(f);return box?[box]:[];}
  boxesOverlap(a,b){return a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;}
  collectMelee(player){
    const f=this.fighters[player],target=this.fighters[1-player];
    if(f.state!=='attack'||!f.move||f.move.helperOnly)return;
    const sourceEvent=this.motionData?.hitEvent?.(f);
    if(sourceEvent===null)return;
    const targetOnly=!!sourceEvent?.targetOnly&&f.hitLanded&&f.lastHitTarget===target.side;
    if(sourceEvent?.targetOnly&&!targetOnly)return;
    const boxes=this.getHitboxes(f);
    if(!targetOnly&&!boxes.length||target.hp<=0||target.state==='down'||target.invuln>0&&!(f.attack==='throw'&&target.state==='roll'))return;
    const multi=f.move.multihit||0;
    const hitKey=sourceEvent!==undefined?sourceEvent.id:multi?Math.floor((f.stateFrame-f.move.startup)/multi):0;
    const hurtboxes=this.getHurtboxes(target);
    if(f.hitTargets.has(hitKey)||!targetOnly&&!boxes.some(a=>hurtboxes.some(b=>this.boxesOverlap(a,b))))return;
    if(f.attack==='throw'&&!targetOnly&&(target.y>0||['hit','block'].includes(target.state)))return;
    f.hitTargets.add(hitKey);
    const move={...f.move,...sourceEvent?.move};
    if(sourceEvent?.move?.damage!==undefined)move.damage=Math.round(move.damage*(f.move.damageMultiplier??(f.isMaxSuper?1.4:1)));
    if(targetOnly)move.unblockable=true;
    if(sourceEvent===undefined&&multi&&hitKey>=Math.ceil(f.move.active/multi)-1){move.launch=11;move.push=48;}
    const source=this.motionData?.choose?.(f);
    return {owner:player,target:1-player,move,hit:{attack:f.attack,attackSerial:f.attackSerial,air:f.y>0,low:f.crouching&&['lk','hk'].includes(f.attack),x:target.x-f.facing*15,y:Math.min(target.y+145,Math.max(target.y+35,f.y+f.move.low+18)),sourceAction:source?.key,sourceTick:source?source.at+source.elapsed+1:undefined,sourceEvent:sourceEvent?.event}};
  }
  resolveMelee(player){const c=this.collectMelee(player);if(c)this.applyHit(c.owner,c.target,c.move,c.hit);}
  applyHit(owner,targetIndex,move,hit={}){
    const a=this.fighters[owner],t=this.fighters[targetIndex];
    if(t.invuln>0&&!(move.unblockable&&t.state==='roll')||t.hp<=0||t.state==='down'||targetIndex===0&&this.settings.invulnerable)return false;
    const inp=this.inputs[targetIndex],d=this.directionFor(targetIndex);
    const back=d.h===-t.facing||inp.held.has('guard');
    const crouch=inp.held.has('down');
    if(move.unblockable&&hit.attack==='throw'&&d.h&&this.tick-(inp.lastButtons[a.throwButton]??-1000)<=7){
      if(a.throwTechAt===this.tick||t.throwTechAt===this.tick)return false;
      for(const f of [a,t]){f.state='idle';f.stateFrame=0;f.attack=null;f.move=null;f.invuln=12;f.throwTechAt=this.tick;f.vx=(f===a?-1:1)*a.facing*4;}
      this.effect('block',(a.x+t.x)/2,90,16,'#d6f0ff',a.facing,{owner,spriteId:a.id});this.hitstop=5;this.emit('throwtech',{player:targetIndex});return false;
    }
    const airGuard=t.y>0&&['jump','block'].includes(t.state)&&(hit.air||hit.projectile);
    const guardable=airGuard||(['idle','walk','crouch','block'].includes(t.state)||t.state==='land'&&this.canAct(t))&&t.y===0;
    const flags=move.sourceGuardFlag;
    const sourceGuard=flags===undefined?airGuard||(!hit.low||crouch)&&(!hit.air||!crouch):airGuard?flags.includes('A'):flags.includes('M')||flags.includes(crouch?'L':'H');
    const blocked=!move.unblockable&&guardable&&back&&sourceGuard;
    const currentAttack=hit.attackSerial===undefined||hit.attackSerial===a.attackSerial;
    if(currentAttack){a.hitConfirmed=true;a.lastHitTarget=targetIndex;if(blocked)a.guardConfirmed=true;else a.hitLanded=true;}
    const x=hit.x??t.x-a.facing*16,y=hit.y??t.y+90;
    const sourceSpark=blocked?move.sourceGuardSpark:move.sourceHitSpark;
    let sparkX=x,sparkY=y;
    if(sourceSpark){
      // CNS spark x is relative to the target's near body edge; y is relative
      // to the attacker's axis. Keep these native offsets separate from AIR axes.
      const size=this.motionData?.physics?.(t.id)?.size,rear=t.facing===a.facing;
      const width=(t.y>0?(rear?size?.airBack:size?.airFront):(rear?size?.back:size?.front))??15;
      sparkX=t.x-a.facing*(width+(sourceSpark.x||0))*2;sparkY=a.y-(sourceSpark.y||0)*2;
    }
    if(blocked){
      const chip=move.chip||0;if(!this.settings.infiniteHp)t.hp=Math.max(0,t.hp-chip);
      t.state='block';t.stateFrame=0;t.stun=move.blockstun;t.guardFlash=10;t.vx=a.facing*move.push*.22;
      t.power=clamp(t.power+5,0,t.maxPower);a.power=clamp(a.power+move.meter*.4,0,a.maxPower);
      t.guardGauge=Math.max(0,t.guardGauge-Math.max(5,move.damage*.13));
      if(t.guardGauge===0){t.state='hit';t.stun=46;t.maxMode=false;t.maxFrames=0;t.guardGauge=100;this.emit('guardbreak',{player:targetIndex});}
      this.effect('block',sparkX,sparkY,15,'#83d7ff',a.facing,{owner,spriteId:a.id,heavy:move.damage>=90,attack:hit.attack,moveKey:move.moveKey||a.moveKey,sourceSpark});this.hitstop=Math.max(this.hitstop,4);this.emit('block');this.stats.blocks++;
    }else{
      const capture=move.capture===true;
      const continuing=t.state==='hit'&&(t.stun>0||t.y>0);
      if(!continuing)this.combo[owner]=0;
      if(!capture)this.combo[owner]++;
      this.comboClock[owner]=90;this.maxCombo=Math.max(this.maxCombo,this.combo[owner]);
      const damage=capture?0:Math.round(move.damage*Math.max(.42,Math.pow(.9,this.combo[owner]-1)));
      if(!this.settings.infiniteHp)t.hp=Math.max(move.nonLethal?1:0,t.hp-damage);
      t.state='hit';t.stateFrame=0;t.stun=move.stun;t.hurtFlash=12;t.attack=null;t.move=null;t.vx=a.facing*move.push*.28;t.recoverClock=0;
      const reaction=this.motionData?.reaction?.(a.id,{action:hit.sourceAction,helper:hit.sourceHelper??hit.sourceFx,tick:hit.sourceTick,event:hit.sourceEvent});
      t.hitAnimType=move.sourceAnimType!==undefined?({light:0,medium:1,hard:2}[move.sourceAnimType]??0):reaction?.hitAnimType??0;
      t.hitLocation=crouch?'crouch':move.sourceHitType!==undefined?(move.sourceHitType==='low'?'body':'head'):reaction?.hitLocation??'head';t.hitFallTick=null;
      t.hitAirAction=move.hitAirAction!==undefined?(this.motionData?.available?.(t.id,move.hitAirAction)?move.hitAirAction:move.hitAirFallback):undefined;
      t.hitFallAction=move.hitFallAction;
      t.hitGravity=move.hitGravity??.66;
      if(move.launch){t.vy=move.launch;t.y=Math.max(1,t.y);t.knockdown=true;}
      this.fxData?.hit?.(owner,targetIndex,move,hit,this);
      t.power=clamp(t.power+12,0,t.maxPower);a.power=clamp(a.power+(move.guardCancel||move.noMeter?0:move.meter+5),0,a.maxPower);
      this.lastDamage=damage;if(owner===0&&!capture){this.stats.hits++;this.stats.damage+=damage;}
      this.effect('hit',sparkX,sparkY,19,CHARACTERS[a.id].color,a.facing,{owner,spriteId:a.id,heavy:move.damage>=90,attack:hit.attack,moveKey:move.moveKey||a.moveKey,sourceSpark});
      if([...SUPERS,...SPECIALS].includes(hit.attack))this.effect('fire',x,y,24,CHARACTERS[a.id].color,a.facing,{owner,spriteId:a.id,heavy:move.damage>=90,attack:hit.attack,moveKey:move.moveKey||a.moveKey});
      this.hitstop=Math.max(this.hitstop,SUPERS.includes(hit.attack)?7:move.damage>=90?7:4);this.shake=move.damage>=90?6:2;
      this.emit('hit',{heavy:move.damage>=90,damage,combo:this.combo[owner],owner});
    }
    const sourcePause=blocked?move.sourceGuardPause:move.sourceHitPause;
    if(sourcePause?.length){const ticks=sourcePause.filter(Number.isFinite);if(ticks.length)this.hitstop=Math.max(...ticks);}
    this.motionData?.contact?.(a,t,move,hit,blocked);
    t.crouching=crouch;return true;
  }
  spawnSourceProjectile(owner,{move,x=0,y=0,sourceHelper,origin}){
    const f=this.fighters[owner],flight=move.sourceVariant?.flight;origin=origin||f;
    const p={x:origin.x+x*f.facing,y:origin.y+y,owner,id:f.id,color:CHARACTERS[f.id].color,face:f.facing,vx:(flight?.vx??0)*2*f.facing,
      vy:-(flight?.vy??0)*2,life:flight?.life??180,age:0,radius:0,damage:move.damage,move,serial:f.attackSerial,sourceHelper,super:SUPERS.includes(f.attack)};
    this.fxData?.configureProjectile?.(p,this);this.projectiles.push(p);return p;
  }
  updateProjectiles(){
    for(const p of this.projectiles){
      p.life--;p.age=(p.age??0)+1;this.fxData?.advanceProjectile?.(p,this);
      if(p.sourceFlight?.ownerStates&&(!this.fighters[p.owner].move?.sourceProgram||!p.sourceFlight.ownerStates.includes(this.fighters[p.owner].sourceRun?.state)))p.life=0;
      if(p.sourceFlight?.bindOwner){const owner=this.fighters[p.owner];p.x=owner.x+(p.sourceBindX||0)*p.face;p.y=owner.y+(p.sourceBindY||0);}
      else{p.x+=p.vx;if(p.vy)p.y+=p.vy;}
      if(p.x<-35||p.x>675)p.life=0;
      if(p.life<=0){this.fxData?.projectileImpact?.(p,this,'expiry');continue;}
      this.fxData?.projectileStep?.(p,this);
      const t=this.fighters[1-p.owner];
      const boxes=this.getProjectileHitboxes(p);
      if(p.life>0&&t.hp>0&&t.state!=='down'&&t.invuln<=0&&boxes.some(box=>this.getHurtboxes(t).some(hurtbox=>this.boxesOverlap(box,hurtbox)))){
        this.applyHit(p.owner,1-p.owner,{...(p.move||MOVES.special),damage:p.damage},{attack:'special',attackSerial:p.serial,low:false,air:false,projectile:true,x:p.x,y:p.y,sourceAction:p.sourceSegment?.action,sourceHelper:p.sourceSegment?.sourceHelper??p.sourceSegment?.collisionAction??p.sourceSegment?.action,sourceTick:(p.sourceSample?.tick??p.age)+1});p.life=0;this.fxData?.projectileImpact?.(p,this,'hit');
      }
    }
    for(let n=0;n<this.projectiles.length;n++)for(let m=n+1;m<this.projectiles.length;m++){
      const a=this.projectiles[n],b=this.projectiles[m];
      if(a.owner!==b.owner&&a.life>0&&b.life>0&&this.getProjectileHitboxes(a).some(x=>this.getProjectileHitboxes(b).some(y=>this.boxesOverlap(x,y)))){a.life=0;b.life=0;this.fxData?.projectileImpact?.(a,this,'clash');this.fxData?.projectileImpact?.(b,this,'clash');this.effect('block',(a.x+b.x)/2,(a.y+b.y)/2,20,'#ffffff',1,{owner:a.owner,spriteId:a.id});}
    }
    this.projectiles=this.projectiles.filter(p=>p.life>0);
  }
  getProjectileHitboxes(p){return this.fxData?.projectileHitboxes?.(p,this)??[{x:p.x-p.radius,y:p.y-p.radius,w:p.radius*2,h:p.radius*2}];}
  effect(type,x,y,life,color,face,details={}){const effect={type,x,y,life,maxLife:life,color,face,...details};this.fxData?.effect?.(effect,this);this.effects.push(effect);if(this.effects.length>80)this.effects.shift();}
  evaluateKO(){
    if(this.phase!=='fight')return;
    if(this.fighters.some(f=>f.hp<=0))this.endRound(this.fighters[0].hp<=0&&this.fighters[1].hp<=0?-1:this.fighters[0].hp<=0?1:0,'K.O.');
  }
  endRound(winner,message){
    this.winner=winner;this.lastOutcome=winner;this.phase='roundEnd';this.phaseTick=0;this.message=message;this.stats.rounds++;
    this.projectiles=[];this.hitstop=0;this.superFreeze=null;this.clearInputs();
    this.roundEndDuration=Math.max(150,winner>=0?this.motionData?.stateProfile?.(this.fighters[winner].id,'win')?.duration||0:0);
    this.fighters.forEach((f,p)=>{f.pendingWin=winner===p&&f.y>0;f.state=winner===p?(f.pendingWin?'jump':'win'):'ko';f.stateFrame=0;f.attack=null;f.move=null;f.vx=0;});
    this.shake=winner===-1?4:8;this.emit('ko',{winner});
  }
  nextRound(){
    if(this.mode==='training'){this.spawnRound();this.phase='fight';this.message='';for(const f of this.fighters)this.changeState(f,'idle');return;}
    const w=this.lastOutcome;
    for(let p=0;p<2;p++)if(w!==p)this.teamIndex[p]++;
    if(this.teamIndex[0]>=3||this.teamIndex[1]>=3){
      this.winner=this.teamIndex[0]>=3&&this.teamIndex[1]>=3?-1:this.teamIndex[0]>=3?1:0;
      this.phase='matchEnd';this.phaseTick=0;this.message=this.winner===-1?'DRAW GAME':this.winner===0?'YOU WIN!':this.mode==='versus'?'PLAYER 2 WINS':'TRY AGAIN';
      this.emit('win',{winner:this.winner});return;
    }
    this.round++;this.spawnRound(w);this.winner=null;
  }
  updateAI(){
    const inp=this.inputs[1],f=this.fighters[1],enemy=this.fighters[0];
    const behavior=this.settings.cpuBehavior;
    inp.pressed.clear();
    if(behavior!=='fight'){
      const next=new Set();
      if(behavior==='guard'){next.add('guard');if(enemy.crouching)next.add('down');}
      if(behavior==='jump'&&f.y===0&&this.canAct(f))next.add('up');
      for(const a of next)if(!inp.held.has(a))inp.pressed.add(a);
      inp.held=next;return;
    }
    const diff=this.difficulty==='hard'?2:this.difficulty==='easy'?0:1;
    this.ai.wait--;
    if(this.ai.wait>0)return;
    this.ai.wait=Math.round(10+this.random()*(24-diff*6)+(2-diff)*7);
    inp.held.clear();
    const dist=Math.abs(enemy.x-f.x),toward=f.facing===1?'right':'left',away=f.facing===1?'left':'right';
    const press=(a)=>{inp.held.add(a);inp.pressed.add(a);};
    if(!this.canAct(f))return;
    const attacking=enemy.state==='attack'||this.projectiles.some(p=>p.owner===0&&Math.abs(p.x-f.x)<180);
    if(attacking&&dist<200&&this.random()<.25+diff*.17){inp.held.add(away);if(enemy.crouching)inp.held.add('down');return;}
    if(f.power>=200&&!f.maxMode&&f.y===0&&dist>120&&this.random()<.1){press('max');return;}
    if(f.power>=100&&dist<220&&this.random()<.12+diff*.08){press(f.id==='leona'&&f.y===0?'up':'super');return;}
    if(dist>180){
      if(CHARACTERS[f.id].projectile&&this.random()<.35){press('special');return;}
      inp.held.add(toward);if(this.random()<.17+diff*.04)press('up');return;
    }
    if(dist>110){
      const r=this.random();
      if(r<.28)press('special');else if(r<.46){inp.held.add(toward);press('up');}else if(r<.55)press('hk');else inp.held.add(toward);return;
    }
    const r=this.random();
    if(r<.1){inp.held.add(away);return;}
    if(r<.18){inp.held.add(toward);press('roll');return;}
    if(r<.28)inp.held.add('down');
    const attack=['lp','lk','hp','hk','special','specialBack'][Math.floor(this.random()*6)];press(attack);
  }
  getState(){return {phase:this.phase,paused:this.paused,frame:this.frame,tick:this.tick,combo:[...this.combo],maxCombo:this.maxCombo,lastDamage:this.lastDamage,mode:this.mode,stage:this.stage,difficulty:this.difficulty,message:this.message,settings:{...this.settings},fighters:this.fighters.map(f=>({id:f.id,hp:f.hp,power:f.power,maxPower:f.maxPower,maxStocks:f.maxStocks,maxMode:f.maxMode,maxFrames:f.maxFrames,maxDuration:f.maxDuration,state:f.state,attack:f.attack,moveName:f.moveName,moveKey:f.moveKey,normalVariant:f.normalVariant,jumpType:f.jumpType,x:f.x,y:f.y})),timeLeft:this.timeLeft,round:this.round,winner:this.winner,teamIndex:[...this.teamIndex],inputHistory:this.inputHistory.slice(0,8),stats:{...this.stats}};}
}
