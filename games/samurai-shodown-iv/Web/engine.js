import {animationKey,animationTick,sampleMotion,frameBoxes,motionTiming,motionDuration,getAnimation,frameDuration,RASTER_FIGHTERS} from './motion.js';
import {FX_ASSETS} from './fx-data.js';
import {CHARACTERS} from './roster.js';
export const WIDTH = 320, HEIGHT = 224, FLOOR = 203;
export const MOVES = {
  light: {startup:5,active:4,recovery:14,damage:6,reach:40,stun:16,push:2.0,stop:5,height:'mid'},
  medium:{startup:10,active:5,recovery:22,damage:12,reach:53,stun:23,push:2.8,stop:8,height:'mid'},
  heavy: {startup:20,active:7,recovery:34,damage:27,reach:65,stun:37,push:5,stop:13,height:'mid',knock:true},
  kick: {startup:7,active:5,recovery:15,damage:5,reach:37,stun:17,push:1.8,stop:4,height:'mid'},
  chain: {startup:8,active:4,recovery:22,damage:5,reach:44,stun:24,push:0.6,stop:4,height:'mid'},
  special:{startup:14,active:5,recovery:28,damage:15,reach:48,stun:27,push:3.4,stop:9,height:'mid'},
  projectile:{startup:16,active:1,recovery:26,damage:13,reach:0,stun:23,push:2.6,stop:7,height:'mid'},
  rush:{startup:10,active:16,recovery:26,damage:17,reach:40,stun:30,push:4,stop:8,height:'low',knock:true},
  upper: {startup:7,active:14,recovery:30,damage:19,reach:44,stun:34,push:3.4,stop:9,height:'high',knock:true},
  overhead:{startup:17,active:5,recovery:19,damage:10,reach:42,stun:22,push:2.6,stop:7,height:'overhead'},
  throw: {startup:4,active:3,recovery:20,damage:0,reach:52,stun:34,push:3.6,stop:4,height:'throw',knock:false},
  issen: {startup:8,active:18,recovery:32,damage:38,reach:49,stun:65,push:5.7,stop:18,height:'mid',knock:true},
  weaponFlip:{startup:18,active:12,recovery:32,damage:30,reach:67,stun:55,push:4.8,stop:16,height:'mid',knock:true},
  link:{startup:5,active:4,recovery:17,damage:7,reach:50,stun:27,push:0.6,stop:5,height:'mid'},
};
export const SPECIAL_NAMES = {haohmaru:['선풍열참','호월참'],ukyo:['거합 베기','츠바메가에시'],nakoruru:['마마하하','레라 무츠베'],genjuro:['삼연살','동패광익인'],...Object.fromEntries(Object.entries(CHARACTERS).filter(([,c])=>c.moves).map(([id,c])=>[id,[c.moves.special?.name||'필살기',c.moves.upper?.name||'특수기']]))};
const CHARACTER = CHARACTERS;
const FREE = new Set(['idle','walk','crouch','jump']);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const blank=()=>({left:false,right:false,up:false,down:false,guard:false,pressed:[]});
function fighter(id,x,facing,old){return {id,x,y:0,vx:0,vy:0,facing,state:'idle',stateFrame:0,hp:100,healthTrail:100,rage:0,rageMaxTicks:0,weapon:true,weaponX:null,capturedBy:null,flash:0,wins:old?.wins||0,move:null,connected:false,attackId:0,chain:0,chainWindow:0,chainSequence:[],chainKind:null,linkQueued:false,linkPulse:-1,combo:0,comboDamage:0,comboTimer:0,rageUsed:old?.rageUsed||false,explosion:0,explosionMax:1,issenUsed:old?.issenUsed||false,invul:0,guarded:false,lastHit:-999,inputs:[],inputBuffer:null,guardLow:false,hitLow:false,airAttackUsed:false,jumpDir:0,circleTarget:null,circleFrom:x,circleFace:facing,recoilAnimation:null,stun:0,lastDirection:5,hold:blank(),aiWait:0,aiAction:'',dash:0,lastTap:0,lastTapFrame:-99};}
export class Duel {
  constructor({onEvent=()=>{},random=Math.random}={}){
    this.onEvent=onEvent;this.random=random;this.frame=0;this.visualFrame=0;this.matchFrames=0;this.trainingReset=0;this.status='attract';this.phaseTimer=0;this.timer=60*60;this.round=1;this.stage='shrine';this.mode='arcade';this.difficulty='normal';this.dummy='idle';this.paused=false;this.hitstop=0;this.shake=0;this.flash=0;this.effects=[];this.projectiles=[];this.speed=1;this.winner=-1;this.matchWinner=-1;this.cheats={invincible:false,infiniteRage:false,infiniteTime:false,oneHit:false};this.players=[fighter('haohmaru',85,1),fighter('genjuro',235,-1)];this.lastEvent='';this.totalHits=0;this.attract=false;
  }
  event(type,data={}){this.lastEvent=type;this.onEvent({type,...data});}
  fx(key,x,y,options={}){const data=FX_ASSETS[key];if(!data)return;this.effects.push({type:'raster',key,x,y,age:0,life:options.life||data.durationTicks,facing:1,...options});}
  fighterFx(id,key,x,y,options={}){if(!RASTER_FIGHTERS[id]?.animations[key])return;this.effects.push({type:'fighterFx',id,key,x,y,age:0,life:motionDuration(id,key),facing:1,...options});}
  advanceEffects(frozen=false){this.effects=this.effects.filter(e=>{if(e.removeOnInterrupt&&(!this.players[e.owner]?.move||this.players[e.owner].attackId!==e.attackId))return false;if(!frozen||FX_ASSETS[e.key]?.sourceController?.ignorehitpause===1){e.age++;e.life--;}return e.life>0;});}
  interruptEffects(p){const owner=this.players.indexOf(p);this.effects=this.effects.filter(e=>!e.removeOnInterrupt||e.owner!==owner);}
  start({p1='haohmaru',p2='genjuro',stage='shrine',mode='arcade',difficulty='normal',dummy='idle'}={}){
    this.config={p1,p2,stage,mode,difficulty,dummy};this.matchFrames=0;this.trainingReset=0;this.totalHits=0;this.mode=mode;this.stage=stage;this.difficulty=difficulty;this.dummy=dummy;this.paused=false;this.round=1;this.winner=-1;this.matchWinner=-1;this.players=[fighter(p1,85,1),fighter(p2,235,-1)];this.effects=[];this.projectiles=[];this.status=mode==='training'?'fight':'intro';this.phaseTimer=145;this.timer=3600;this.hitstop=0;this.shake=0;this.flash=0;this.event('start');
  }
  restart(){this.start(this.config||{});}
  refill(){
    for(const p of this.players)Object.assign(p,fighter(p.id,p.x,p.facing,p),{rage:100,rageUsed:false,issenUsed:false});
    this.timer=3600;this.hitstop=0;this.trainingReset=0;this.projectiles=[];this.effects=[];
    if(this.status==='ko'||this.status==='result'){this.status='fight';this.matchWinner=-1;this.winner=-1;}
    this.event('refill');
  }
  resetPositions(){
    for(let i=0;i<2;i++){
      const p=this.players[i],keep={hp:p.hp,healthTrail:p.healthTrail,rage:p.rage,rageMaxTicks:p.rageMaxTicks,rageUsed:p.rageUsed,issenUsed:p.issenUsed,explosion:p.explosion,explosionMax:p.explosionMax,weapon:p.weapon,weaponX:p.weaponX};
      Object.assign(p,fighter(p.id,i?235:85,i?-1:1,p),keep);
    }
    this.projectiles=[];this.effects=[];this.hitstop=0;
  }
  nextRound(){this.round++;this.players=this.players.map((p,i)=>fighter(p.id,i?235:85,i?-1:1,p));this.timer=3600;this.status='intro';this.phaseTimer=145;this.winner=-1;this.effects=[];this.projectiles=[];this.hitstop=0;this.event('round');}
  setState(p,state){p.state=state;p.stateFrame=0;}
  localBoxes(p,kind){
    const sample=sampleMotion(p.id,animationKey(p),animationTick(p));
    const scale=RASTER_FIGHTERS[p.id]?.scale||1;
    // AIR sprite offsets/flips affect the picture, not its independent collision coordinates.
    return frameBoxes(sample,kind).map(box=>{const q=Array.isArray(box)?box:[box.x1,box.y1,box.x2,box.y2];if(q.some(n=>!Number.isFinite(n)))return null;const [x1,y1,x2,y2]=q.map(n=>n*scale);return{x:p.x+(p.facing===1?x1:-x2),y:FLOOR-p.y+y1,w:Math.max(1,x2-x1),h:Math.max(1,y2-y1)};}).filter(Boolean);
  }
  hurtboxes(p){const native=this.localBoxes(p,'hurt');if(native.length)return native;const low=p.state==='crouch'||p.state==='guard'&&p.guardLow||(p.move?.stance==='crouch');const w=p.id==='ukyo'?60:26,h=low?47:p.id==='ukyo'?100:83;return[{x:p.x-w/2,y:FLOOR-p.y-h,w,h}];}
  hurtbox(p){const boxes=this.hurtboxes(p);const x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y));return {x,y,w:Math.max(...boxes.map(b=>b.x+b.w))-x,h:Math.max(...boxes.map(b=>b.y+b.h))-y};}
  hitboxes(p){if(!p.move)return [];const m=p.move;if(p.stateFrame<m.startup||p.stateFrame>=m.startup+m.active)return [];
    if(m.multiHitTicks&&!m.native&&!m.multiHitTicks.some(t=>p.stateFrame>=t&&p.stateFrame<t+4))return [];
    if(m.native){return this.localBoxes(p,'hit');}
    if(m.reach<=0)return [];
    const reach=m.reach*CHARACTER[p.id].reach;const y=m.height==='low'?26:m.height==='overhead'?83:70;
    return[{x:p.facing===1?p.x+3:p.x-reach-3,y:FLOOR-p.y-y,w:reach,h:m.height==='low'?24:48}];
  }
  hitbox(p){return this.hitboxes(p)[0]||null;}
  recordInput(p,input){
    const h=(input.right?1:0)-(input.left?1:0);const v=(input.down?1:0)-(input.up?1:0);const local=h*p.facing;const dir=v===-1?8+local:v===1?2+local:5+local;
    if(dir!==p.lastDirection){p.inputs.push({dir,frame:this.frame});p.lastDirection=dir;if(h!==0&&v===0){if(p.lastTap===h&&this.frame-p.lastTapFrame<15&&FREE.has(p.state)&&p.y===0){if(h===p.facing){p.dash=12;p.vx=h*CHARACTER[p.id].speed*2.7;}else{this.setState(p,'backstep');p.vx=h*2.4;p.vy=1.7;p.y=.1;}}p.lastTap=h;p.lastTapFrame=this.frame;}}
    p.inputs=p.inputs.filter(d=>this.frame-d.frame<24);
  }
  command(p,seq){let k=seq.length-1;for(let j=p.inputs.length-1;j>=0;j--){if(p.inputs[j].dir===seq[k])k--;if(k<0){p.inputs=[];return true;}}return false;}
  activate(p,type){
    if(/^extra[123]$/.test(type)){const key=Object.keys(CHARACTER[p.id].moves||{}).filter(k=>!['special','upper','projectile','weaponFlip'].includes(k))[Number(type.at(-1))-1];if(!key)return false;type=key;}
    const opp=this.players[1-this.players.indexOf(p)];const h=p.hold||blank();const toward=p.facing===1?h.right:h.left;
    if(type==='rage'){
      if(p.explosion>0)return this.activate(p,'link');
      if(p.rageUsed||p.hp<=0||p.y>0||p.state==='knockdown')return false;
      p.rageUsed=true;p.rage=0;p.rageMaxTicks=0;p.explosion=Math.round(300+(100-p.hp)*3.6);p.explosionMax=p.explosion;p.invul=35;p.move=null;p.chain=0;p.chainSequence=[];p.linkQueued=false;p.inputBuffer=null;this.setState(p,'rage');this.flash=10;this.shake=8;this.fx('rageBurst',p.x,FLOOR,{facing:p.facing});
      if(Math.abs(p.x-opp.x)<85){opp.move=null;this.setState(opp,'hit');opp.vx=p.facing*5;opp.stun=22;}
      this.event('rage',{player:this.players.indexOf(p)});return true;
    }
    if(type==='issen'&&(!p.explosion||p.issenUsed))return false;
    if(type==='link'&&!p.explosion)return false;
    if(type==='weaponFlip'&&(!p.weapon||p.y>0||(!(p.rage>=100&&!p.rageUsed)&&p.explosion<=0)))return false;
    if(type==='upper'&&p.id==='ukyo'&&p.y<=0)return false;
    if(!p.weapon&&['special','upper','rush','projectile','chain','link','issen','weaponFlip'].includes(type))return false;
    if(type==='link'&&p.move?.type==='link'){if(p.chain>=4)return false;p.linkQueued=true;return true;}
    const nextSeq=[...(p.chainSequence||[]),type];
    const routes=[['light','light','light'],['light','medium','heavy'],['medium','medium','heavy']];
    const routeValid=routes.some(route=>nextSeq.length<=route.length&&nextSeq.every((v,i)=>v===route[i]));
    const chainCancel=p.connected&&!p.guarded&&p.chainWindow>0&&p.chainKind==='regular'&&routeValid;
    const sanrenCancel=p.id==='genjuro'&&p.move?.type==='special'&&p.connected&&type==='special'&&p.chain<3;
    const issenCancel=type==='issen'&&p.move?.type==='link'&&p.connected&&p.chain<4&&p.move.hitPulse===p.move.multiHitTicks.length-1;
    const canCancel=chainCancel||sanrenCancel||issenCancel;
    if(!FREE.has(p.state)&&!canCancel){if(!['hit','knockdown','guard','rage'].includes(p.state))p.inputBuffer={type,expires:this.frame+7};return false;}
    if(!p.weapon&&['light','medium'].includes(type)&&p.y===0&&Math.abs(p.x-p.weaponX)<27){p.weapon=true;p.weaponX=null;p.vx=0;p.move=null;this.setState(p,'pickup');this.event('pickup');return true;}
    if(type==='link'){if(p.y>0)return false;return this.startRageLink(p,1);}
    if(type==='evade'){
      if(p.y>0)return false;p.invul=19;p.move=null;this.setState(p,'evade');p.vx=0;p.inputBuffer=null;p.circleTarget=null;
      // Stationary A+B; forward+A+B only circles when the fighters are close.
      if(toward&&Math.abs(p.x-opp.x)<56){p.circleTarget=clamp(opp.x+p.facing*44,17,303);p.circleFrom=p.x;p.circleFace=p.facing;}
      this.event('evade');return true;
    }
    if(type==='throw'&&(p.y>0||opp.y>5||Math.abs(p.x-opp.x)>52))return false;
    if(p.y>0&&p.airAttackUsed&&['light','medium','heavy','kick'].includes(type))return false;
    const spec=CHARACTER[p.id].moves?.[type];
    if(type==='projectile'&&!spec&&!['haohmaru','genjuro','nakoruru'].includes(p.id))return false;
    if(spec?.groundOnly&&p.y>0||spec?.airOnly&&p.y<=0)return false;
    const base=type==='weaponFlip'?MOVES.weaponFlip:MOVES[spec?.kind]||MOVES[type]||(spec?MOVES.special:null);if(!base)return false;
    const stance=p.y>0?'air':h.down?'crouch':'stand';
    let animation=type==='chain'?'chainStart':type==='projectile'?'special':type==='rush'?'special':type;
    if(p.id==='nakoruru'&&(type==='special'||type==='projectile'))animation='hawkCast';
    if(type==='projectile'&&RASTER_FIGHTERS[p.id]?.animations.projectileCast)animation='projectileCast';
    if(p.id==='genjuro'&&type==='special'&&sanrenCancel)animation='special'+Math.min(3,p.chain+1);
    if(type==='rush'&&RASTER_FIGHTERS[p.id]?.animations.rush)animation='rush';
    if(['light','medium','heavy','kick'].includes(type)&&stance!=='stand')animation=stance+type[0].toUpperCase()+type.slice(1);
    const normalType=type==='chain'||type==='link'?'medium':type;
    const nearKey='near'+(stance==='crouch'?'Crouch':'')+normalType[0].toUpperCase()+normalType.slice(1);
    const nearRange=normalType==='heavy'?(p.id==='haohmaru'?100:p.id==='genjuro'?75:48):48;
    if(['light','medium','heavy','kick'].includes(type)&&stance!=='air'&&Math.abs(p.x-opp.x)<=nearRange&&RASTER_FIGHTERS[p.id]?.animations[nearKey])animation=nearKey;
    if(spec?.animation)animation=spec.animation;
    const timing=motionTiming(p.id,animation,spec?600:160);
    p.move={...base,...(timing||{}),type,animation,stance,near:Math.abs(p.x-opp.x)<48,profile:spec,behavior:spec?.kind};p.connected=false;p.attackId++;p.guarded=false;p.guardLow=false;if(stance!=='air')p.vx=0;p.inputBuffer=null;
    if(stance==='air'){p.move.height='overhead';p.airAttackUsed=true;}
    else{const guardHeight=getAnimation(p.id,animation)?.guardHeight;if(['mid','low','overhead'].includes(guardHeight))p.move.height=guardHeight;else if(guardHeight==='mixed')p.move.height='low';else if(stance==='crouch'&&type==='kick')p.move.height='low';}
    if(!p.weapon){p.move.damage*=.4;p.move.native=false;p.move.reach=27;}
    if(canCancel){p.chain++;p.chainSequence=chainCancel?nextSeq:p.chainSequence;p.move.damage*=Math.max(.62,1-p.chain*.10);if(chainCancel)p.move.push=type==='heavy'?2:.6;}
    else if(type==='chain'||type==='link'){p.chain=1;p.chainSequence=[];p.chainKind=type==='chain'?'regular':'rage';}
    else if(type==='special'&&p.id==='genjuro'){p.chain=1;p.chainSequence=[];p.chainKind='sanren';}
    else{p.chain=0;p.chainSequence=[];p.chainKind=null;}
    p.chainWindow=0;
    if(type==='issen'){p.issenUsed=true;p.explosion=0;p.move.damage=34+(100-p.hp)*.4;p.invul=25;p.move.native=false;p.move.startup=8;p.move.active=18;p.move.recovery=32;p.move.reach=54;this.flash=8;this.fx('dashDust',p.x,FLOOR,{owner:this.players.indexOf(p),bind:true,attackId:p.attackId,removeOnInterrupt:true,life:26,facing:p.facing});this.event('issen');}
    if(type==='weaponFlip'){p.invul=12;p.rage=0;p.rageMaxTicks=0;p.explosion=Math.max(0,p.explosion-120);p.move.native=!!timing;if(!timing)Object.assign(p.move,{startup:18,active:12,recovery:32});if(p.id==='genjuro'){p.move.damage=8;const early=Math.max(0,10-p.move.startup);p.move.startup+=early;p.move.active-=early;}this.event('weaponFlip');}
    if(type==='special'){
      if(p.id==='ukyo'){p.move.reach=83;p.move.damage=16;}
      if(p.id==='genjuro'){p.move.reach=55;p.move.damage=p.chain>=3?14:8;p.move.knock=p.chain>=3;}
    }
    if(type==='projectile'&&!spec){p.move.native=false;Object.assign(p.move,{startup:16,active:1,recovery:26});}
    if(!spec&&(type==='special'&&['haohmaru','nakoruru'].includes(p.id)||type==='projectile')){
      const total=RASTER_FIGHTERS[p.id].animations[animation].frames.reduce((n,f)=>n+Math.max(1,f.duration),0);
      const release=p.id==='haohmaru'?24:p.id==='genjuro'?21:16;
      Object.assign(p.move,{native:false,startup:release,active:1,recovery:Math.max(1,total-release),reach:0});
    }
    if(type==='rush'){p.move.native=false;Object.assign(p.move,{startup:10,active:16,recovery:26});}
    if(type==='throw'){p.move.pull=!toward;p.move.native=false;Object.assign(p.move,{startup:4,active:3,recovery:20,damage:0});}
    if(type==='upper'&&!spec){p.invul=8;p.move.reach=p.id==='ukyo'?58:44;}
    if(type==='overhead'){p.move.native=false;p.vy=2.1;}
    if(spec){
      for(const field of ['damage','reach','stun','push','stop','height','knock'])if(spec[field]!=null)p.move[field]=spec[field];
      if(spec.kind==='projectile'){
        const release=Math.max(1,(spec.release??15)+1),total=motionDuration(p.id,animation);
        Object.assign(p.move,{native:false,startup:release,active:1,recovery:Math.max(1,total-release),reach:0,release});
      }else if(spec.kind==='teleport'){
        Object.assign(p.move,{native:false,damage:0,reach:0,startup:spec.release||12,active:1,recovery:Math.max(10,motionDuration(p.id,animation)-(spec.release||12))});
      }else if(!timing){
        const total=motionDuration(p.id,animation),first=Math.min(base.startup,Math.max(1,total-6));
        Object.assign(p.move,{startup:first,active:Math.max(1,Math.min(base.active,total-first)),recovery:Math.max(1,total-first-base.active)});
      }
      if(spec.kind==='upper')p.invul=spec.invul??8;
      if(spec.kind==='grab'){p.move.height='throw';p.move.native=false;}
    }
    this.setState(p,type==='issen'?'super':type==='chain'||type==='link'?'medium':type==='upper'||type==='overhead'?'special':type);
    if(type!=='issen')this.event(type==='special'||type==='upper'?'special':'slash',{strength:type==='heavy'?1.5:.7});return true;
  }
  startRageLink(p,stage){
    if(stage>4||p.explosion<=0)return false;
    const animation=['rageLink','rageLink2','rageLink3','rageLinkFinish'][stage-1],a=getAnimation(p.id,animation),ticks=[];let time=1;
    for(let i=0;i<a.frames.length;i++){if(a.multiHitFrames?.includes(i))ticks.push(time);time+=frameDuration(a.frames[i]);}
    if(!ticks.length)ticks.push(6,15,24);
    p.move={...MOVES.link,type:'link',animation,stance:'stand',startup:1,active:time-1,recovery:1,native:a.frames.some(f=>f.clsn1?.length),multiHitTicks:ticks,hitPulse:-1,damage:stage===1?3:stage===4?5:4,push:.35,stun:42,stop:4,reach:58,knock:false,hadHit:false};
    p.chain=stage;p.chainKind='rage';p.linkQueued=false;p.linkPulse=-1;p.connected=false;p.guarded=false;p.vx=0;p.inputBuffer=null;p.attackId++;p.explosion=Math.max(1,p.explosion-30);this.setState(p,'link');this.event('slash');return true;
  }
  ai(p,opp){
    const input=blank();const dist=Math.abs(p.x-opp.x);const toward=opp.x>p.x?'right':'left';const away=toward==='right'?'left':'right';
    if(this.mode==='training'){
      if(this.dummy==='guard'){input[away]=true;input.guard=true;}
      if(this.dummy==='crouch'){input.down=true;input[away]=true;input.guard=true;}
      if(this.dummy==='jump')input.up=p.y===0;
      if(this.dummy!=='cpu')return input;
    }
    const lvl=this.difficulty==='easy'?.45:this.difficulty==='hard'?.87:.65;
    p.aiWait--;
    if(p.state==='guard'){input[away]=true;input.guard=true;input.down=!!p.hold?.down;return input;}
    if(!FREE.has(p.state)){
      if(p.connected&&p.chainWindow>0&&p.chain<4&&this.random()<.16*lvl)input.pressed.push(p.chain>=3?'heavy':'medium');return input;
    }
    if(opp.move&&dist<95&&this.random()<lvl*.9){input[away]=true;input.guard=true;if(opp.move.height==='low')input.down=true;return input;}
    if(p.aiWait>0){if(dist>68)input[toward]=true;return input;}
    p.aiWait=Math.round(9+(1-lvl)*25+this.random()*16);
    if(p.hp<30&&!p.rageUsed&&this.random()<.24*lvl){input.pressed.push('rage');return input;}
    if(p.explosion>0&&dist<145&&this.random()<.5){input.pressed.push('issen');return input;}
    if(dist>90){if(this.random()<.27)input.pressed.push('special');else input[toward]=true;if(this.random()<.10)input.up=true;}
    else if(dist>59){input[toward]=true;if(this.random()<.32)input.pressed.push(this.random()<.45?'special':'heavy');}
    else{const roll=this.random();if(dist<50&&roll<.15)input.pressed.push('throw');else if(roll<.27)input.pressed.push('chain');else if(roll<.53)input.pressed.push('light');else if(roll<.75)input.pressed.push('medium');else if(roll<.88)input.pressed.push('heavy');else input.pressed.push('kick');}
    return input;
  }
  controls(p,input){
    p.hold=input;this.recordInput(p,input);
    const pressed=input.pressed||[],held=input.heldActions||[];const buttons=new Set([...pressed,...held]);let requests=[...pressed];
    if(pressed.length){if(buttons.has('light')&&buttons.has('medium')&&buttons.has('heavy'))requests=['rage'];else if(buttons.has('medium')&&buttons.has('heavy')&&buttons.has('kick'))requests=['issen'];else if(buttons.has('light')&&buttons.has('medium'))requests=[this.command(p,[4,6,3,2])?'weaponFlip':'evade'];else if(buttons.has('heavy')&&buttons.has('kick'))requests=['chain'];else if(buttons.has('medium')&&buttons.has('heavy'))requests=['overhead'];}
    if(!requests.length&&p.inputBuffer){if(this.frame>p.inputBuffer.expires)p.inputBuffer=null;else if(FREE.has(p.state))requests.push(p.inputBuffer.type);}
    for(let action of requests){
      if(['light','medium','heavy'].includes(action)){
        const commands=CHARACTER[p.id].commands;
        const custom=commands?.find(c=>this.command(p,c.sequence));
        if(custom)action=custom.action;
        else if(p.id==='ukyo'&&p.y>0&&this.command(p,[1,2,3,6]))action='upper';
        else if(p.id==='nakoruru'&&this.command(p,[4,1,2]))action='rush';
        else if(['nakoruru','genjuro'].includes(p.id)&&this.command(p,[2,1,4]))action='projectile';
        else if(p.id!=='ukyo'&&this.command(p,[6,2,3]))action='upper';
        else if(this.command(p,[2,3,6]))action=p.id==='nakoruru'?'rush':'special';
      }
      if(action==='heavy'&&Math.abs(p.x-this.players[1-this.players.indexOf(p)].x)<=50&&(input.left||input.right)&&p.y===0)action='throw';
      this.activate(p,action);
    }
    if(!FREE.has(p.state))return;
    if(p.y>0){if(p.state!=='jump')this.setState(p,'jump');return;}
    const h=(input.right?1:0)-(input.left?1:0);
    if(input.up){p.jumpDir=h;p.vx=0;this.setState(p,'prejump');return;}
    if(input.down){p.vx=0;if(p.state!=='crouch')this.setState(p,'crouch');return;}
    if(h&&!input.guard){p.vx=h*CHARACTER[p.id].speed*(h===p.facing?1:.72);if(p.dash>0)p.vx*=2.4;if(p.state!=='walk')this.setState(p,'walk');}
    else{p.vx=0;if(p.state!=='idle')this.setState(p,'idle');}
  }
  hit(attacker,defender,move,projectile=false){
    if(defender.invul>0||defender.hp<=0||defender.state==='knockdown')return false;
    const i=this.players.indexOf(defender),relative=attacker.x<defender.x?1:-1;
    const h=defender.hold||blank();const backing=relative===1?h.right:h.left;
    const guardable=move.height!=='throw'&&defender.y<5&&(FREE.has(defender.state)||defender.state==='guard');
    const blocking=guardable&&(backing||h.guard)&&((move.height==='low')?h.down:(move.height==='overhead')?!h.down:true);
    const hitX=defender.x-relative*7,hitY=FLOOR-defender.y-(move.height==='low'?23:57);
    if(move.type==='throw'){defender.move=null;this.interruptEffects(defender);defender.inputBuffer=null;defender.stun=34;defender.hitLow=false;this.setState(defender,'hit');defender.vx=relative*(move.pull?-3.5:4.5);if(move.pull){const ax=attacker.x;attacker.x=clamp(defender.x+relative*26,17,303);defender.x=clamp(ax,17,303);attacker.facing=-relative;defender.facing=relative;}attacker.connected=true;this.hitstop=4;this.event('block');return true;}
    if(blocking){
      defender.move=null;this.interruptEffects(defender);defender.guardLow=!!h.down;this.setState(defender,'guard');defender.stun=move.type==='heavy'?18:11;defender.vx=relative*(move.push*.7);attacker.guarded=true;
      const chip=projectile?1:0;if(!(i===0&&this.cheats.invincible))defender.hp=Math.max(1,defender.hp-chip);
      this.fx(projectile||['upper','rush','weaponFlip'].includes(move.type)?'guardSpecial':move.type==='kick'?'guardBlunt':'guardBlade',hitX,hitY,{facing:relative});this.hitstop=4;
      if(!projectile&&['light','medium','heavy'].includes(move.type)){attacker.recoilAnimation=move.stance==='crouch'?'recoilLow':move.type==='light'?'recoilLight':move.type==='heavy'?'recoilHeavy':'recoil';attacker.move=null;this.interruptEffects(attacker);this.setState(attacker,'recoil');attacker.stun=move.type==='heavy'?26:move.type==='medium'?18:11;attacker.vx=-relative*(move.push*.3);attacker.chainWindow=0;}
      if(move.type==='link')move.hadContact=true;
      if(move.type==='issen'){move.animation=RASTER_FIGHTERS[attacker.id].animations.issenGuard?'issenGuard':'backstep';move.animationOffset=attacker.stateFrame-1;move.endFrame=attacker.stateFrame+motionDuration(attacker.id,move.animation);attacker.vx=-relative*2;move.blocked=true;}
      this.event('block');return true;
    }
    let damage=move.damage*CHARACTER[attacker.id].damage*(attacker.rage>=100&&!attacker.rageUsed||attacker.explosion>0?1.18:1);
    const isCounter=!!defender.move;
    if(isCounter)damage*=1.12;
    if(this.cheats.oneHit&&i===1)damage=100;
    if(this.cheats.invincible&&i===0)damage=0;
    damage=Math.round(damage);defender.hp=clamp(defender.hp-damage,0,100);
    if(!defender.rageUsed)defender.rage=clamp(defender.rage+damage*1.65,0,100);
    if(!attacker.rageUsed)attacker.rage=clamp(attacker.rage+damage*.35,0,100);
    defender.hitLow=defender.state==='crouch';defender.move=null;this.interruptEffects(defender);defender.inputBuffer=null;defender.stun=move.stun;defender.flash=5;defender.lastHit=this.frame;defender.vx=relative*move.push;defender.vy=move.knock?2.4:0;
    this.setState(defender,move.knock?'knockdown':'hit');defender.chain=0;defender.chainWindow=0;
    if(move.type==='weaponFlip'){
      move.hadHit=true;
      if(defender.weapon){defender.weapon=false;defender.weaponX=clamp(defender.x+relative*48,24,296);this.event('disarm',{player:i});}
      if(attacker.id==='nakoruru')attacker.explosion=0;
      if(attacker.id==='genjuro'){move.captured=i;defender.capturedBy=1-i;defender.vx=0;defender.vy=0;this.setState(defender,'hit');}
    }
    if(move.type==='issen'){move.animation='issenFinish';move.animationOffset=attacker.stateFrame-1;const finish=motionDuration(attacker.id,'issenFinish');move.endFrame=attacker.stateFrame+finish;move.finishStart=attacker.stateFrame;attacker.invul=finish+1;defender.stun=finish+1;attacker.vx=0;this.fx('issenFlash',defender.x,FLOOR-defender.y-60,{owner:i,bind:true,bindOffsetY:-60,facing:-relative});}
    if(move.type==='link'){move.hadHit=true;move.hadContact=true;attacker.linkPulse=move.hitPulse;}
    attacker.combo=attacker.comboTimer>0?attacker.combo+1:1;attacker.comboDamage=attacker.combo===1?damage:attacker.comboDamage+damage;attacker.comboTimer=75;
    if(attacker.chain>0&&attacker.chain<4)attacker.chainWindow=26;
    if(attacker.chainKind==='regular'&&attacker.chain===4&&!attacker.rageUsed)attacker.rage=Math.min(100,attacker.rage+15);
    this.totalHits++;this.hitstop=move.stop;this.shake=move.knock?7:3;
    if(move.type!=='issen')this.fx(move.type==='kick'||!attacker.weapon?'hitLight':projectile?'hitMedium':move.type==='heavy'||move.type==='weaponFlip'?'swordHitDown':move.type==='upper'?'swordHitUp':move.type==='medium'?'swordHitForward':'swordHitVertical',hitX,hitY,{facing:relative});
    this.event(move.type==='issen'?'heavy':move.knock?'heavy':'hit',{damage,player:1-i,counter:isCounter});
    if(this.mode==='training'&&defender.hp<=0){defender.hp=1;this.trainingReset=95;}
    return true;
  }
  spawnProjectile(p){
    const hawk=p.id==='nakoruru',card=p.id==='genjuro';this.projectiles.push({x:p.x+p.facing*23,y:hawk?FLOOR-71:card?FLOOR-53:FLOOR-30,vx:p.facing*(hawk?3.1:card?2.4:2.05),owner:this.players.indexOf(p),type:hawk?'hawk':card?'card':'wind',life:160,frame:0,move:{...MOVES.special,damage:hawk?12:card?13:15,reach:18}});this.event('special');
  }
  spawnProfileProjectile(p,spec=p.move?.profile){
    if(!spec?.projectileAnimation||!RASTER_FIGHTERS[p.id]?.animations[spec.projectileAnimation])return;
    const scale=RASTER_FIGHTERS[p.id].scale||1,source=spec.sourceOffset;
    const x=p.x+p.facing*(source?source[0]*scale:spec.offsetX??18),y=FLOOR-p.y+(source?source[1]*scale:spec.anchor==='center'?-(spec.offsetY??53):spec.offsetY||0);
    this.projectiles.push({id:p.id,animation:spec.projectileAnimation,anchor:source?'source':spec.anchor||'ground',x,y,vx:p.facing*(spec.speed??2.3),vy:spec.vy||0,facing:p.facing,owner:this.players.indexOf(p),type:'source',life:spec.life||120,frame:0,impactAnimation:spec.impactAnimation,move:{...p.move,native:false,reach:0,damage:spec.damage??13},width:spec.width,height:spec.boxHeight});
    this.event('special');
  }
  projectileBox(q){
    if(q.type==='source'){
      const sample=sampleMotion(q.id,q.animation,q.frame),scale=sample?.asset.scale||1;
      const native=frameBoxes(sample,'hit');
      // Helper coordinates stay tied to their source origin, like the drawing.
      const ref=sampleMotion(q.id,q.animation,0)?.sprite,ox=q.anchor==='center'&&ref?ref.w/2-ref.ax:0,oy=q.anchor==='center'&&ref?ref.h/2-ref.ay:0;
      if(native.length){const xs=native.flatMap(b=>[b[0],b[2]]),ys=native.flatMap(b=>[b[1],b[3]]),left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);return{x:q.x+(q.facing<0?-(right-ox):left-ox)*scale,y:q.y+(top-oy)*scale,w:(right-left)*scale,h:(bottom-top)*scale};}
      if(RASTER_FIGHTERS[q.id]?.animations[q.animation]?.sourceAttackBoxesAvailable)return{x:q.x,y:q.y,w:0,h:0};
      if(sample&&!sample.frame.blank){const r=sample.sprite,f=sample.frame,w=Math.min(q.width||r.w,90)*scale,h=Math.min(q.height||r.h,90)*scale;return{x:q.x+(q.facing<0?r.ax+ox-r.w-(f.dx||0):-r.ax-ox+(f.dx||0))*scale+(r.w*scale-w)/2,y:q.y+(-r.ay-oy+(f.dy||0))*scale+(r.h*scale-h)/2,w,h};}
      return{x:q.x,y:q.y,w:0,h:0};
    }
    return q.type==='wind'?{x:q.x-14,y:FLOOR-82,w:28,h:82}:q.type==='card'?{x:q.x-18,y:q.y-23,w:36,h:46}:{x:q.x-19,y:q.y-12,w:38,h:24};
  }
  updateFighter(p){
    p.stateFrame++;if(p.flash>0)p.flash--;if(p.invul>0)p.invul--;if(p.dash>0)p.dash--;if(p.comboTimer>0)p.comboTimer--;else{p.combo=0;p.comboDamage=0;}
    if(p.chainWindow>0)p.chainWindow--;
    if(p.explosion>0){p.explosion--;if(p.explosion===0){p.rage=0;this.event('rageEnd');}}
    // Duration and damage scaling are playable reconstruction parameters;
    // neither is presented as a measured arcade-ROM value.
    if(p.rage>=100&&!p.rageUsed){if(!p.rageMaxTicks)p.rageMaxTicks=600;if(--p.rageMaxTicks<=0)p.rage=0;}
    if(this.cheats.infiniteRage&&p===this.players[0]&&!p.rageUsed)p.rage=100;
    p.healthTrail=Math.max(p.hp,p.healthTrail-.25);
    if(p.capturedBy!=null){const captor=this.players[p.capturedBy];if(captor.move?.type==='weaponFlip'&&captor.move.captured===this.players.indexOf(p)){p.x=clamp(captor.x+captor.facing*50,17,303);p.y=captor.y;p.vx=p.vy=0;return;}p.capturedBy=null;p.stun=35;this.setState(p,'knockdown');}
    if(p.move){
      const m=p.move;
      if(m.multiHitTicks){const pulse=m.multiHitTicks.findLastIndex(t=>p.stateFrame>=t);if(pulse>m.hitPulse){m.hitPulse=pulse;p.connected=false;p.attackId++;}m.knock=(m.type==='link'?p.chain===4:m.type==='weaponFlip')&&pulse===m.multiHitTicks.length-1;}
      if(p.id==='nakoruru'&&m.animation==='crouchHeavy')m.height=sampleMotion(p.id,m.animation,animationTick(p)).index<5?'low':'mid';
      if(p.id==='ukyo'&&p.weapon&&!m.fxScheduled){const sourceStates=getAnimation(p.id,m.animation)?.sourceStates||[];m.fxScheduled=Object.entries(FX_ASSETS).filter(([key,data])=>key.startsWith('ukyo')&&sourceStates.includes(data.sourceController?.sourceState)).map(([key,data])=>({key,tick:data.sourceController.triggerTime+1,done:false}));}
      if(m.fxScheduled)for(const q of m.fxScheduled)if(!q.done&&p.stateFrame>=q.tick){q.done=true;this.fx(q.key,p.x,FLOOR-p.y,{owner:this.players.indexOf(p),bind:true,attackId:p.attackId,removeOnInterrupt:true,facing:p.facing});}
      if(!m.attachmentsScheduled){m.attachmentsScheduled=true;const a=getAnimation(p.id,m.animation);m.attachments=(a?.attachments||[]).map(q=>({...q,done:false}));const spec=m.profile;if(spec?.fxAnimation)m.attachments.push({animation:spec.fxAnimation,start:Math.max(0,spec.fxRelease??0),x:spec.fxX||0,y:spec.fxY||0,bind:spec.fxBind!==false,done:false});}
      for(const q of m.attachments||[])if(!q.done&&animationTick(p)>=q.start){q.done=true;this.fighterFx(p.id,p.facing<0&&q.animationLeft?q.animationLeft:q.animation,p.x+(q.x||0)*p.facing,FLOOR-p.y+(q.y||0),{owner:this.players.indexOf(p),bind:q.bind!==false,bindOffsetX:q.x||0,bindOffsetY:q.y||0,attackId:p.attackId,removeOnInterrupt:true,layer:q.layer||'front',facing:p.facing});}
      if(m.type==='issen'&&!p.connected&&p.stateFrame>=m.startup&&p.stateFrame<m.startup+m.active){p.vx=p.facing*8;this.effects.push({type:'after',x:p.x,y:p.y,id:p.id,facing:p.facing,age:0,life:10,frozenAnimation:animationKey(p),frozenTick:animationTick(p)});}
      else if(m.type==='special'&&p.id==='genjuro')p.vx=p.stateFrame<m.startup&&Math.abs(p.x-this.players[1-this.players.indexOf(p)].x)>36?p.facing*2.6:0;
      else if(m.type==='link'){const dist=Math.abs(p.x-this.players[1-this.players.indexOf(p)].x);p.vx=dist>48?p.facing*Math.min(3.2,dist/40):0;}
      else if(m.type==='weaponFlip'&&p.id==='genjuro'){p.vx=m.phase?0:p.facing*.2;if(m.phase==='finish'){p.y=Math.min(64,(p.stateFrame-m.phaseStart)*2.7);p.vy=.23;}}
      else if(m.behavior==='rush')p.vx=p.stateFrame>=m.startup&&p.stateFrame<m.startup+m.active?p.facing*(m.profile.speed??3):0;
      else if(m.behavior==='upper'){p.vx=p.facing*(m.profile.speed??.7);if(m.profile.launchTick==null&&p.stateFrame===m.startup&&p.y===0){p.vy=m.profile.jump??4.5;p.y=.1;}}
      else if(m.behavior==='teleport'){if(p.stateFrame===m.startup){const opp=this.players[1-this.players.indexOf(p)];p.x=clamp(opp.x+p.facing*48,17,303);p.facing*=-1;p.invul=8;}p.vx=0;}
      else if(m.type==='rush'&&!m.profile)p.vx=p.stateFrame>=m.startup&&p.stateFrame<m.startup+m.active?p.facing*4.4:0;
      else if(m.type==='upper'&&!m.profile&&p.id!=='ukyo'){p.vx=p.facing*.7;if(p.stateFrame===m.startup&&p.y===0){p.vy=5.0;p.y=.1;}}
      else if(m.type==='issen')p.vx=m.blocked?p.vx*.9:m.finishStart!=null&&p.stateFrame-m.finishStart<13?p.facing*6.5:0;
      if(m.profile?.launchTick!=null&&animationTick(p)===m.profile.launchTick&&p.y===0){p.vy=m.profile.jump??4.5;p.y=.1;}
      if(m.profile?.landTick!=null&&animationTick(p)>=m.profile.landTick){p.y=0;p.vy=0;p.vx=0;}
      if(m.behavior==='projectile'&&p.stateFrame===m.release){this.spawnProfileProjectile(p);p.connected=true;}
      else if(!m.profile&&(m.type==='projectile'||m.type==='special'&&['haohmaru','nakoruru'].includes(p.id))&&p.stateFrame===m.startup){this.spawnProjectile(p);p.connected=true;}
      if(p.stateFrame>=(m.endFrame||m.startup+m.active+m.recovery)){
        if(m.type==='link'&&p.linkQueued&&m.hadContact&&p.chain<4&&p.explosion>0)this.startRageLink(p,p.chain+1);
        else if(m.type==='weaponFlip'&&p.id==='genjuro'&&m.hadHit&&m.phase!=='finish'){
          if(!m.phase){m.phase='settle';m.animation='crouch';m.animationOffset=p.stateFrame-1;m.endFrame=p.stateFrame+9;p.vx=0;}
          else{m.phase='finish';m.animation='weaponFlipFinish';m.animationOffset=p.stateFrame-1;m.phaseStart=p.stateFrame;const a=getAnimation(p.id,m.animation);let t=p.stateFrame;m.multiHitTicks=[];for(let j=0;j<a.frames.length;j++){if(a.multiHitFrames.includes(j))m.multiHitTicks.push(t);t+=frameDuration(a.frames[j]);}m.hitPulse=-1;m.native=true;m.startup=p.stateFrame+1;m.active=motionDuration(p.id,m.animation);m.endFrame=p.stateFrame+m.active;m.damage=5;m.stun=32;m.stop=5;m.knock=false;p.connected=false;p.invul=m.active;}
        }else{if(m.type==='issen')p.explosion=0;p.move=null;p.chainWindow=0;this.setState(p,p.y>0?'jump':'idle');if(p.y<=0)p.vx=0;}
      }
    }else if(p.state==='prejump'){if(p.stateFrame>=4){p.vy=CHARACTER[p.id].jump;p.vx=p.jumpDir*1.5;p.y=.1;p.airAttackUsed=false;this.setState(p,'jump');this.event('evade');}}else if(p.state==='landing'){p.vx=0;if(p.stateFrame>=4)this.setState(p,'idle');}
    else if(p.state==='rise'){p.vx=0;if(p.stateFrame>=Math.min(36,motionDuration(p.id,'rise'))){this.setState(p,'idle');p.invul=5;}}
    else if(p.state==='pickup'){p.vx=0;if(p.stateFrame>=12)this.setState(p,'idle');}
    else if(p.state==='backstep'){p.vx*=.97;if(p.y<=0&&p.stateFrame>=16){p.vx=0;this.setState(p,'idle');}}
    else if(['hit','guard','knockdown','recoil'].includes(p.state)){
      p.vx*=.88;if(p.stateFrame>=(p.stun||20)&&p.hp>0){const down=p.state==='knockdown';this.setState(p,down?'rise':p.y>0?'jump':'idle');p.invul=down?17:3;p.vx=0;}
    }else if(p.state==='evade'){if(p.circleTarget!=null){const k=Math.min(1,p.stateFrame/15);p.x=p.circleFrom+(p.circleTarget-p.circleFrom)*k;if(k===1){p.facing=-p.circleFace;p.circleTarget=null;}}if(p.stateFrame>24){this.setState(p,'idle');p.vx=0;}}
    else if(p.state==='rage'&&p.stateFrame>32)this.setState(p,'idle');
    p.x=clamp(p.x+p.vx,17,303);
    if(p.y>0||p.vy>0){p.y+=p.vy;p.vy-=.23;if(p.y<=0){p.y=0;p.vy=0;p.airAttackUsed=false;if(p.state==='jump'||p.move?.stance==='air'){p.move=null;this.setState(p,'landing');p.vx=0;}}}
  }
  step(input=blank(),force=false){
    if(this.paused&&!force)return;
    if(this.status==='fight'||this.status==='ko'){if(this.status==='fight')this.matchFrames++;if(this.hitstop>0){this.advanceEffects(true);this.hitstop--;if(this.flash>0)this.flash--;return;}}
    this.visualFrame++;
    this.frame++;
    if(this.shake>0)this.shake-=.6;if(this.flash>0)this.flash--;
    this.advanceEffects();
    if(this.status==='attract'){for(const p of this.players)p.stateFrame++;return;}
    if(this.status==='intro'){this.phaseTimer--;for(const p of this.players)p.stateFrame++;if(this.phaseTimer===47)this.event('round');if(this.phaseTimer<=0){this.status='fight';this.event('fight');}return;}
    if(this.status==='result')return;
    if(this.status==='ko'){
      this.phaseTimer--;for(const p of this.players){this.updateFighter(p);if(p===this.players[this.winner]&&p.state!=='win'&&p.stateFrame>20&&!p.move)this.setState(p,'win');}
      if(this.phaseTimer<=0){if(this.players.some(p=>p.wins>=2)||this.round>=5){this.status='result';this.matchWinner=this.players[0].wins===this.players[1].wins?-1:this.players[0].wins>this.players[1].wins?0:1;this.event('result',{winner:this.matchWinner});}else this.nextRound();}return;
    }
    if(this.mode!=='training'&&!this.cheats.infiniteTime&&!this.players.some(p=>p.explosion>0||p.move?.type==='issen'))this.timer=Math.max(0,this.timer-1);
    const [p1,p2]=this.players;
    if(FREE.has(p1.state)&&p1.y===0)p1.facing=p1.x<p2.x?1:-1;if(FREE.has(p2.state)&&p2.y===0)p2.facing=p2.x<p1.x?1:-1;
    this.controls(p1,input);this.controls(p2,this.ai(p2,p1));
    for(const p of this.players)this.updateFighter(p);
    // Body collision stays separate from weapon collision, and allows a jumping cross-up.
    if(p1.y<35&&p2.y<35&&p1.state!=='evade'&&p2.state!=='evade'&&p1.move?.type!=='issen'&&p2.move?.type!=='issen'){
      const diff=p2.x-p1.x,gap=CHARACTER[p1.id].body+CHARACTER[p2.id].body;if(Math.abs(diff)<gap){const left=clamp((p1.x+p2.x)/2-gap/2,17,303-gap);if(diff>=0){p1.x=left;p2.x=left+gap;}else{p2.x=left;p1.x=left+gap;}}
    }
    for(let i=0;i<2;i++){
      const p=this.players[i],opp=this.players[1-i],boxes=this.hitboxes(p),hurts=this.hurtboxes(opp);
      if(!p.connected&&boxes.some(box=>hurts.some(hurt=>box.x<hurt.x+hurt.w&&box.x+box.w>hurt.x&&box.y<hurt.y+hurt.h&&box.y+box.h>hurt.y))){if(this.hit(p,opp,p.move)){p.connected=true;}}
    }
    for(const q of this.projectiles){q.x+=q.vx;q.y+=q.vy||0;q.life--;q.frame++;const target=this.players[1-q.owner];if(q.type==='hawk')q.y+=(FLOOR-target.y-42-q.y)*.025;
      const box=this.projectileBox(q);if(box.w>0&&box.h>0&&this.hurtboxes(target).some(h=>box.x<h.x+h.w&&box.x+box.w>h.x&&box.y<h.y+h.h&&box.y+box.h>h.y)){if(this.hit(this.players[q.owner],target,q.move,true)){q.life=0;if(q.impactAnimation)this.fighterFx(q.id,q.impactAnimation,target.x,FLOOR-target.y,{facing:q.facing});}}
    }
    this.projectiles=this.projectiles.filter(q=>q.life>0&&q.x>-20&&q.x<340);
    if(this.mode==='training'){
      if(this.trainingReset>0&&--this.trainingReset===0){for(const p of this.players){p.hp=100;p.healthTrail=100;}}
      for(const p of this.players)if(p.hp<100&&this.frame-p.lastHit>180&&FREE.has(p.state)){p.hp=Math.min(100,p.hp+.6);}
    }
    if((p1.hp<=0||p2.hp<=0||this.timer<=0)&&this.mode!=='training'){
      this.winner=p1.hp===p2.hp?-1:p1.hp>p2.hp?0:1;if(this.winner>=0)this.players[this.winner].wins++;this.status='ko';this.phaseTimer=155;this.projectiles=[];for(const p of this.players){if(p.move?.type==='issen'&&p.move.finishStart!=null)this.phaseTimer=Math.max(this.phaseTimer,p.move.endFrame-p.stateFrame+55);else p.move=null;p.vx=0;}
      this.event('ko',{winner:this.winner,time:this.timer<=0});
    }
  }
  snapshot(){return {frame:this.frame,matchFrames:this.matchFrames,status:this.status,round:this.round,timer:this.timer,paused:this.paused,mode:this.mode,stage:this.stage,hitstop:this.hitstop,players:this.players.map(p=>({id:p.id,x:p.x,y:p.y,hp:p.hp,rage:p.rage,state:p.state,stateFrame:p.stateFrame,animation:animationKey(p),wins:p.wins,combo:p.combo,chain:p.chain,weapon:p.weapon,weaponX:p.weaponX,rageUsed:p.rageUsed,explosion:p.explosion,issenUsed:p.issenUsed,move:p.move?.type||null})),projectiles:this.projectiles.length};}
}
