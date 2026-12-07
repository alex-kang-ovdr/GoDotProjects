/** Manual-based Dodge Danpei reimplementation. Motion holds/ticks are authored
 * reconstruction values, not timings extracted from the original ROM. */
import {MOTIONS,sampleMotion,motionDuration,getHandAnchor} from './motions.js';
import {characterProfile} from './characters.js';
export const COURT=Object.freeze({width:640,height:224,left:96,right:544,top:108,bottom:205,center:320,viewWidth:320,viewHeight:224});
export const TEAMS=Object.freeze([{id:0,name:'통키 팀',short:'TONGKI',color:'#f36b33',uniform:'#f8f4df',shorts:'#16aa62'},{id:1,name:'태백 팀',short:'TAEBAEK',color:'#6a8bdf',uniform:'#f4d349',shorts:'#e85735'},{id:2,name:'강백 팀',short:'KANGBAEK',color:'#53bd98',uniform:'#9edee7',shorts:'#284d83'}]);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),copy=v=>JSON.parse(JSON.stringify(v));
const DT=1/60,PHYSICS_DT=1/120;
const SETTINGS={difficulty:'normal',practice:false,autoPlay:false,invincible:false,infiniteSpecial:false,autoCatch:false,aiEnabled:true,speed:1,team:0,arena:'school',timeLimit:0};
const DIFFICULTY={easy:{speed:51,hold:1.75,catch:.12,dodge:.12,damage:.75},normal:{speed:65,hold:1.25,catch:.24,dodge:.23,damage:1},hard:{speed:82,hold:.88,catch:.43,dodge:.42,damage:1.15}};
const EMPTY_INPUT={x:0,y:0,throw:false,pass:false,jump:false,special:false,catch:false,switch:false,analogMove:false};
const ACTION_KEYS=['throw','pass','jump','special','catch','switch'];
const HARD_LOCK=new Set(['throw','pass','pickup','catch','catchHold','duck','hurt','down','land','jumpStart','entry']);
export const MOTION_RULES=Object.freeze({fps:60,jumpVelocity:180,jumpGravity:540,whiteFrom:14,whiteTo:26,minAirCharge:8,counterFrames:30,dashTapFrames:16,dashFrames:33,hitstopFrames:3,passLimitFrames:1800});
// Presentation holds are authored reconstruction values. They share the active
// 60 Hz simulation clock, so neither drawing speed nor hitstop can change them.
export const FX_RULES=Object.freeze({impactFlashFrames:6,hpFallPerFrame:2,trailFrames:7,normalTrailFrames:4,lifetimes:Object.freeze({launch:10,pass:8,catch:12,receive:8,hit:14,guard:11,ko:38,jump:13,land:14,dash:11,bounce:10,charge:8,counter:12,formation:11,entry:13,result:22})});
const SHOT_KINDS=['normal','dash','jump','fire','special','formation','counter'];
function segmentDistance(ax,ay,bx,by,px,py){const dx=bx-ax,dy=by-ay,d=dx*dx+dy*dy,t=d?clamp(((px-ax)*dx+(py-ay)*dy)/d,0,1):0;return Math.hypot(px-ax-dx*t,py-ay-dy*t);}
function presentationDefaults(p){return {hudHp:p.hp??100,impactFlashFrames:0,whiteReadyKind:null,whiteReadyFrame:0,...p};}
function motionDefaults(p){return presentationDefaults({motionTick:0,motionFrame:0,motionPhase:'idle',motionSerial:0,pendingAction:null,jumpTick:0,airChargeFrames:0,airHolding:false,airReleasePending:false,specialReady:false,counterFrames:0,counterSpecial:false,cheatSpecialReady:false,airVx:0,airVy:0,aiIntent:null,entryTarget:null,outFrames:0,...p});}
export class DodgeGame{
 constructor({onEvent,seed=13777}={}){this.onEvent=typeof onEvent==='function'?onEvent:()=>{};this.seed=seed>>>0;this.options={...SETTINGS};this.events=[];this.reset();}
 random(){this._seed=(Math.imul(this._seed,1664525)+1013904223)>>>0;return this._seed/4294967296;}
 emit(type,text,extra={}){const e={time:+this.state.time.toFixed(3),type,text,...extra};this.events.unshift(e);if(this.events.length>40)this.events.pop();try{this.onEvent(e);}catch{}}
 notice(text,duration=1.25){this.state.message=text;this.state.messageTime=duration;}
 reset(){
  this._seed=this.seed;this._prev={...EMPTY_INPUT};this._input={...EMPTY_INPUT};this._queuedPressed={};this._queuedReleased={};this._accumulator=0;this._selectionUntil=0;this._passCursor=0;this._lastTap={left:-10,right:-10};this._analogTapArmed=true;this.events=[];
  const players=[];for(let team=0;team<2;team++){
   const inner=team===0?[[232,149],[166,127],[204,185],[134,173]]:[[408,149],[474,127],[436,185],[506,173]],outer=team===0?[[562,159],[433,97],[433,216]]:[[78,159],[207,97],[207,216]];
   for(let i=0;i<7;i++){const[x,y]=(i<4?inner[i]:outer[i-4]);players.push(motionDefaults({id:`t${team}p${i}`,team,name:characterProfile(team,i).name,number:i+1,kind:i,x,y,z:0,vx:0,vy:0,hp:100,maxHp:100,role:i<4?'inner':'outer',alive:true,selected:team===0&&i===0,facing:team===0?1:-1,pose:'idle',poseTime:0,jumpV:0,charge:0,homeX:x,homeY:y,outSlot:i-4,catchUntil:-1,catchCooldown:0,duckUntil:0,stun:0,invuln:0,dashUntil:0,aiTimer:0,animTime:0}));}
  }
  this.state={phase:'title',time:0,frame:0,tick:0,fxFrame:0,effectSerial:0,timeLeft:Number(this.options.timeLimit)||0,players,ball:{x:320,y:155,z:4,vx:0,vy:0,vz:0,holder:null,team:null,mode:'toss',special:false,shotKind:'normal',fxFrame:0,trail:[],age:0,charge:0,passTarget:null},selectedId:'t0p0',cameraX:160,charge:0,message:'READY?',messageTime:0,score:[7,7],round:1,winner:null,energy:[100,100],stats:{shots:0,hits:0,catches:0,passes:0,specials:0},effects:[],hitstop:0,hitstopFrames:0,seed:this.seed,roundStage:'ready',tossTick:0,endingFrames:0,winnerPending:null,possessionTeam:null,possessionFrames:0,formationUses:[3,3],formation:null};
  this.emit('reset','새 경기를 준비했습니다.');return this.state;
 }
 start(){
  if(this.state.phase==='result')this.reset();
  if(this.state.phase==='title'){const s=this.state;s.phase='playing';s.roundStage='toss';s.tossTick=0;s.ball.mode='toss';s.ball.vz=192;s.ball.z=4;s.ball.x=320;s.ball.y=155;for(const p of[s.players[0],s.players[7]]){p.x=p.team?332:308;p.y=155;this.setMotion(p,'idle');}this.select(s.players[0],2);this.notice('JUMP BALL!',1.2);this.emit('start','점프볼 · C 점프, B 캐치');}
  else if(this.state.phase==='paused'){this.state.phase='playing';this.emit('resume','경기를 재개했습니다.');}return this.state;
 }
 cancelInput(action){if(action&&ACTION_KEYS.includes(action)){this._prev[action]=false;this._input[action]=false;delete this._queuedPressed[action];delete this._queuedReleased[action];if(action!=='throw')return;}else{this._prev={...EMPTY_INPUT};this._input={...EMPTY_INPUT};this._queuedPressed={};this._queuedReleased={};this._lastTap={left:-10,right:-10};this._analogTapArmed=true;}for(const p of this.state.players){if(p.team!==0||this.options.autoPlay)continue;p.airHolding=false;p.airReleasePending=false;p.airChargeFrames=0;p.charge=0;p.specialReady=false;this.syncWhiteReady(p);if(p.pose==='charge'&&!p.pendingAction)this.setMotion(p,p.z>0?'jump':'idle');}this.state.charge=0;const holder=this.player(this.state.ball.holder);this.state.ball.flash=!!holder?.whiteReadyKind;}
 togglePause(){if(this.state.phase==='playing'){this.state.phase='paused';this.cancelInput();this.emit('pause','일시 정지');}else if(this.state.phase==='paused'){this.state.phase='playing';this.cancelInput();this.emit('resume','경기를 재개했습니다.');}else if(this.state.phase==='title')this.start();return this.state.phase;}
 setOption(key,value){if(!Object.hasOwn(SETTINGS,key))return false;if(key==='difficulty'&&!Object.hasOwn(DIFFICULTY,value))return false;if(key==='speed')value=clamp(Number(value)||1,.1,4);else if(key==='timeLimit')value=[0,60,120,180,300,480].includes(Number(value))?Number(value):0;else if(key==='team')value=clamp(Math.floor(Number(value)||0),0,2);else if(key==='arena'){if(value==='stadium')value='night';if(!['school','sunset','night'].includes(value))return false;}else if(typeof SETTINGS[key]==='boolean')value=Boolean(value);this.options[key]=value;if(key==='timeLimit')this.state.timeLeft=value;return true;}
 player(id){return this.state.players.find(p=>p.id===id);}
 selected(){return this.player(this.state.selectedId);}
 alive(team,role){return this.state.players.filter(p=>p.alive&&p.team===team&&(!role||p.role===role));}
 select(p,lock=0){if(!p||!p.alive||p.team!==0)return;this.state.selectedId=p.id;for(const q of this.state.players)q.selected=q.id===p.id;if(lock)this._selectionUntil=this.state.time+lock;}
 setMotion(p,pose,{restart=true}={}){if(!MOTIONS[pose])pose='idle';if(!restart&&p.pose===pose)return;const previous=p.pose;p.pose=pose;p.motionTick=0;p.motionSerial++;p.animTime=0;this.samplePlayer(p);if(pose==='dash'&&previous!=='dash')this.effect('dash',p.x,p.y,undefined,'',{playerId:p.id,team:p.team,dir:p.facing});}
 samplePlayer(p){const m=sampleMotion(p.pose,p.motionTick);p.motionFrame=m.frame;p.motionPhase=m.phase;p.poseTime=MOTIONS[p.pose]?.loop?0:Math.max(0,(m.totalTicks-p.motionTick)/60);p.animTime=p.motionTick/60;return m;}
 locked(p){return !!p.pendingAction||HARD_LOCK.has(p.pose)&&!sampleMotion(p.pose,p.motionTick).done;}
 canAct(p){return !!p?.alive&&p.stun<=0&&(!this.locked(p)||(p.pose==='catchHold'&&p.motionTick>=4));}
 attachBall(p){const b=this.state.ball,a=getHandAnchor(p);b.x=p.x+a.x*p.facing;b.y=p.y;b.z=p.z-a.y;b.vx=0;b.vy=0;b.vz=0;this.syncWhiteReady(p);b.flash=!!p.whiteReadyKind;}
 action(name){
  if(name==='start')return this.start();if(name==='pause')return this.togglePause();if(name==='step')return this.stepFrame();if(name==='reset'){this.reset();return this.start();}
  const s=this.state,p=this.selected();
  if(name==='heal'){for(const q of s.players)if(q.team===0&&q.alive)q.hudHp=q.hp=q.maxHp;this.emit('cheat','통키 팀 체력을 회복했습니다.');return true;}
  if(name==='fillSpecial'){if(p){p.cheatSpecialReady=true;p.specialReady=true;p.charge=1;s.charge=1;this.syncWhiteReady(p);if(s.ball.holder===p.id)s.ball.flash=!!p.whiteReadyKind;}this.emit('cheat','다음 슛의 필살 타이밍을 준비했습니다.');return !!p;}
  if(name==='resetBall'){Object.assign(s.ball,{x:286,y:155,z:3,vx:0,vy:0,vz:0,holder:null,team:null,mode:'loose',age:0,fxFrame:0,special:false,shotKind:'normal',trail:[],passTarget:null,charge:0,thrower:null,target:null,flash:false});s.roundStage='play';s.formation=null;for(const q of s.players){q.pendingAction=null;q.airHolding=false;q.specialReady=false;q.charge=0;this.syncWhiteReady(q);if(['throw','pass','pickup','charge'].includes(q.pose))this.setMotion(q,'idle');}s.charge=0;this.emit('cheat','공을 코트에 다시 놓았습니다.');return true;}
  if(name==='giveBall'){const q=p?.alive?p:this.alive(0,'inner')[0]||this.alive(0)[0];if(q){s.roundStage='play';this.takeBall(q);this.emit('cheat','통키 팀에 공을 지급했습니다.');}return !!q;}
  if(name==='win'||name==='lose'){this.finish(name==='win'?0:1,'CHEAT');return true;}
  if(name==='damageEnemy'){const q=this.alive(1,'inner')[0];return q?this.damage(q,35,p,true):false;}
  if(name==='nextArena'){const list=['school','sunset','night'];this.options.arena=list[(list.indexOf(this.options.arena)+1)%3];return true;}
  if(name==='formation')return this.beginFormation();
  if(s.phase!=='playing'||s.roundStage==='ending'||!p?.alive)return false;
  if(name==='switch'){const list=this.alive(0,'inner'),i=list.indexOf(p);this.select(list[(i+1)%list.length],1.2);return true;}
  if(name==='throw')return this.pressB(p);
  if(name==='special')return s.ball.holder===p.id?this.shoot(p,1,true):this.pressB(p);
  if(name==='pass')return s.ball.holder===p.id?this.pass(p):this.pickup(p)||this.duck(p);
  if(name==='jump')return this.jump(p);
  if(name==='catch')return this.pickup(p)||this.beginCatch(p);return false;
 }
 pressB(p){const b=this.state.ball;if(b.holder===p.id){if(p.z>0||p.pose==='jumpStart'){if(this.canAct(p)||p.pose==='jumpStart'){p.airHolding=true;return true;}return false;}return this.shoot(p,.4,false);}return this.pickup(p)||this.beginCatch(p);}
 beginCatch(p){if(!this.canAct(p)||p.catchCooldown>this.state.time)return false;this.setMotion(p,'catch');p.catchUntil=this.state.time+10/60;p.catchCooldown=this.state.time+motionDuration('catch')/60;if(p.team===0)this.select(p,.38);return true;}
 duck(p){if(!this.canAct(p)||p.z>0)return false;this.setMotion(p,'duck');p.duckUntil=this.state.time+20/60;return true;}
 jump(p){if(!this.canAct(p)||p.z>0)return false;const input=p.team===0&&!this.options.autoPlay?this._input:null;const speed=this.state.time<p.dashUntil?135:76,mag=input?Math.max(1,Math.hypot(input.x,input.y)):1;p.airVx=input?input.x/mag*speed:p.vx;p.airVy=input?input.y/mag*speed:p.vy;p.jumpTick=0;p.airChargeFrames=0;p.airHolding=false;p.airReleasePending=false;this.setMotion(p,'jumpStart');if(p.team===0)this.select(p,.75);return true;}
 pickup(p){const b=this.state.ball;if(!this.canAct(p)||b.mode!=='loose'||b.z>12||p.z>1||dist(p,b)>18)return false;this.setMotion(p,'pickup');p.pendingAction={kind:'pickup',releaseTick:MOTIONS.pickup.grabTick,released:false};return true;}
 effect(type,x,y,ttl=(FX_RULES.lifetimes[type]??18)/60,text='',detail={}){
  const ttlFrames=Math.max(1,Math.round(ttl*60)),e={id:++this.state.effectSerial,type,x,y,z:detail.z??0,ageFrame:0,ttlFrames,dir:detail.dir===-1?-1:1,team:detail.team??null,power:detail.power??0,shotKind:detail.shotKind??'normal',playerId:detail.playerId??null,t:0,ttl:ttlFrames/60,text};
  this.state.effects.push(e);return e;
 }
 syncWhiteReady(p){
  const s=this.state,kind=s.phase!=='result'&&p.alive&&s.ball.holder===p.id&&!p.pendingAction?(p.counterSpecial&&p.counterFrames>0?'counter':p.specialReady||p.cheatSpecialReady||this.options.infiniteSpecial?'charge':null):null;
  if(p.whiteReadyKind===kind)return;
  // A finite ready window owns its burst; expiry, cancellation and release clear it.
  s.effects=s.effects.filter(e=>!(e.playerId===p.id&&(e.type==='charge'||e.type==='counter')));p.whiteReadyKind=kind;p.whiteReadyFrame=0;
  if(kind){const a=getHandAnchor(p);this.effect(kind,p.x+a.x*p.facing,p.y,undefined,'',{z:p.z-a.y,team:p.team,dir:p.facing,playerId:p.id,shotKind:kind==='counter'?'counter':p.team===0&&p.kind===0?'fire':'special'});}
 }
 sampleBallTrail(){const b=this.state.ball;if(b.mode!=='shot')return;const limit=b.special?FX_RULES.trailFrames:FX_RULES.normalTrailFrames;b.trail.push({x:b.x,y:b.y,z:b.z,ageFrame:0});if(b.trail.length>limit)b.trail.splice(0,b.trail.length-limit);}
 advanceEffectClock(){const s=this.state;s.fxFrame++;for(const e of s.effects){e.ageFrame++;e.t=e.ageFrame/60;}s.effects=s.effects.filter(e=>e.ageFrame<e.ttlFrames);}
 advancePlayerPresentation(p){p.impactFlashFrames=Math.max(0,p.impactFlashFrames-1);if(p.whiteReadyKind)p.whiteReadyFrame++;p.hudHp=p.hp>=p.hudHp?p.hp:Math.max(p.hp,p.hudHp-FX_RULES.hpFallPerFrame);}
 resultPresentationPending(){return this.state.effects.length>0||this.state.players.some(p=>p.impactFlashFrames>0||p.hudHp!==p.hp);}
 takeBall(p,catching=false){
  const s=this.state,b=s.ball,wasSpecial=catching&&b.special,attackType=b.attackType||'fire',contact={x:b.x,y:b.y,z:b.z,dir:b.vx<0?-1:1,shotKind:b.shotKind||'normal',power:b.power||0};p.pendingAction=null;p.airHolding=false;p.airReleasePending=false;p.airChargeFrames=0;p.charge=0;p.specialReady=false;
  Object.assign(b,{holder:p.id,mode:'held',team:p.team,vx:0,vy:0,vz:0,age:0,fxFrame:0,special:false,shotKind:'normal',trail:[],passTarget:null,charge:0,flash:false});for(const q of s.players)if(q!==p&&q.whiteReadyKind)this.syncWhiteReady(q);
  if(s.roundStage==='toss'){s.roundStage='play';this.emit('tipoff',`${p.name} 점프볼 캐치`,{player:p.id});}
  if(s.possessionTeam!==p.team){s.possessionTeam=p.team;s.possessionFrames=0;}if(s.formation&&s.formation.team!==p.team)s.formation=null;
  p.aiIntent=null;p.counterFrames=wasSpecial?MOTION_RULES.counterFrames:0;p.counterSpecial=!!wasSpecial;p.counterType=wasSpecial?attackType:null;
  p.aiTimer=s.time+DIFFICULTY[this.options.difficulty].hold+this.random()*.6;
  if(catching){s.stats.catches++;this.setMotion(p,'catchHold');this.effect('catch',contact.x,contact.y,undefined,'',{...contact,playerId:p.id,team:p.team});this.emit('catch',`${p.name} 캐치!${wasSpecial?' · 반격 가능':''}`,{player:p.id,team:p.team});if(wasSpecial)p.aiTimer=s.time+6/60;}
  else if(p.pose!=='pickup')this.setMotion(p,p.z>0?'jump':'idle');
  if(p.team===0)this.select(p,.35);this.attachBall(p);
 }
 shoot(p,charge=.4,forceSpecial=false){
  const s=this.state,b=s.ball;if(b.holder!==p.id||!this.canAct(p))return false;
  const target=this.shotTarget(p);if(!target)return false;
  const special=!!(forceSpecial||p.cheatSpecialReady||this.options.infiniteSpecial||(p.specialReady&&p.z>0)||(p.counterSpecial&&p.counterFrames>0));
  const dash=this.state.time<p.dashUntil,jump=p.z>0,counter=p.counterSpecial&&p.counterFrames>0,formation=!!s.formation&&s.formation.team===p.team;const attackType=counter?p.counterType||'fire':p.team===0&&p.kind===0?'fire':'special',shotKind=formation?'formation':counter?'counter':special?attackType==='fire'?'fire':'special':jump?'jump':dash?'dash':'normal';
  p.facing=target.x>=p.x?1:-1;this.setMotion(p,'throw');p.pendingAction={kind:'shot',releaseTick:MOTIONS.throw.releaseTick,released:false,special,attackType,shotKind,targetId:target.id,aimY:target.y+(p.team===0?this._input.y*10:0),charge:clamp(charge,0,1),dash,jump,formation};
  p.airHolding=false;p.specialReady=false;p.airChargeFrames=0;p.charge=0;p.counterFrames=0;p.counterSpecial=false;p.cheatSpecialReady=false;s.charge=0;this.syncWhiteReady(p);b.flash=false;
  return true;
 }
 shotTarget(p){return this.alive(1-p.team,'inner').reduce((a,q)=>!a||Math.abs(q.y-p.y)+Math.abs(q.x-p.x)*.12<Math.abs(a.y-p.y)+Math.abs(a.x-p.x)*.12?q:a,null);}
 pass(p){
  if(this.state.ball.holder!==p.id||!this.canAct(p))return false;
  const mates=this.alive(p.team).filter(q=>q.id!==p.id);if(!mates.length)return false;const input=p.team===0&&!this.options.autoPlay?this._input:{x:0,y:0};let candidates=mates;
  const backward=input.x*(p.team===0?1:-1)<-.35;
  if(backward){const inside=mates.filter(q=>q.role==='inner');if(inside.length)candidates=inside;}
  let q;if(Math.hypot(input.x,input.y)>.25&&!backward){const m=Math.hypot(input.x,input.y);q=candidates.reduce((best,q)=>{const dx=q.x-p.x,dy=q.y-p.y,l=Math.hypot(dx,dy)||1,score=(dx*input.x+dy*input.y)/l/m-l*.0004;return !best||score>best.score?{p:q,score}:best;},null).p;}else q=candidates.reduce((a,q)=>!a||dist(q,p)<dist(a,p)?q:a,null);
  this.queuePass(p,q);return true;
 }
 queuePass(p,q){p.facing=q.x>=p.x?1:-1;this.setMotion(p,'pass');p.pendingAction={kind:'pass',releaseTick:MOTIONS.pass.releaseTick,released:false,targetId:q.id};p.airHolding=false;p.specialReady=false;p.charge=0;this.state.charge=0;this.syncWhiteReady(p);this.state.ball.flash=false;}
 releaseAction(p){
  const a=p.pendingAction,s=this.state,b=s.ball;if(!a||a.released)return;a.released=true;
  if(a.kind==='pickup'){if(b.mode==='loose'&&b.z<=12&&dist(p,b)<=22)this.takeBall(p);return;}
  if(b.holder!==p.id)return;let target=this.player(a.targetId);
  const valid=target?.alive&&(a.kind==='shot'?target.team!==p.team&&target.role==='inner':target.team===p.team&&target.id!==p.id);
  if(!valid){
   // A cheat, restored state or roster transition may invalidate a wind-up's
   // target. Resolve once at release, never emit a throw with no destination.
   target=a.kind==='shot'?this.shotTarget(p):this.alive(p.team).filter(q=>q.id!==p.id).reduce((best,q)=>!best||dist(q,p)<dist(best,p)?q:best,null);
   if(!target){p.pendingAction=null;this.setMotion(p,p.z>0?(p.jumpV<0?'fall':'jump'):'idle');this.attachBall(p);return;}
   a.targetId=target.id;if(a.kind==='shot')a.aimY=target.y;p.facing=target.x>=p.x?1:-1;
  }
  this.attachBall(p);
  const dx=target.x-b.x,dy=(a.aimY??target.y)-b.y,len=Math.hypot(dx,dy)||1;
  if(a.kind==='pass'){
   Object.assign(b,{holder:null,team:p.team,mode:'pass',vx:dx/len*225,vy:dy/len*225,vz:0,age:0,fxFrame:0,special:false,shotKind:'normal',passTarget:target.id,thrower:p.id,trail:[],charge:0,passStartZ:b.z,passStartDistance:len,flash:false});
   this.effect('pass',b.x,b.y,undefined,'',{z:b.z,dir:p.facing,team:p.team,playerId:p.id});s.stats.passes++;if(p.team===0)this.select(p,2);this.emit('pass',`${p.name} → ${target.name} 패스`,{player:p.id,target:target.id,team:p.team,frame:s.frame});
  }else{
   const speed=a.special?405:a.dash?350:a.jump?320:280,flight=Math.max(.08,len/speed),targetZ=target.z+18;
   Object.assign(b,{holder:null,mode:'shot',team:p.team,vx:dx/len*speed,vy:dy/len*speed,vz:(targetZ-b.z)/flight,special:a.special,attackType:a.attackType,shotKind:a.shotKind??(a.formation?'formation':a.special?'fire':a.jump?'jump':a.dash?'dash':'normal'),age:0,fxFrame:0,charge:a.charge,power:a.formation?75:a.special?47:a.jump?32:a.dash?31:25,passTarget:null,thrower:p.id,trail:[],target:target.id,aiCatchRoll:this.random(),aiDodgeRoll:this.random(),flash:false});
   s.stats.shots++;if(a.special)s.stats.specials++;s.possessionFrames=0;s.formation=null;
   if(a.formation)s.effects=s.effects.filter(e=>!(e.type==='formation'&&e.playerId===p.id));this.effect(a.formation?'formation':'launch',b.x,b.y,undefined,'',{z:b.z,dir:p.facing,team:p.team,power:b.power,shotKind:b.shotKind,playerId:p.id});this.emit(a.special?'special':'throw',`${p.name} ${a.formation?'포메이션 슛!':a.special?b.shotKind==='fire'?'불꽃 슛!':b.shotKind==='counter'?'반격 슛!':'필살 슛!':a.jump?'점프 슛':a.dash?'대시 슛':'슛'}`,{player:p.id,team:p.team,frame:s.frame,shotKind:b.shotKind});
  }
 }
 damage(p,amount,thrower,cheat=false,impact=null){
  const s=this.state,contact=impact??{x:p.x,y:p.y,z:p.z+18,dir:thrower?.x<p.x?1:-1,shotKind:'normal'},details={z:contact.z,dir:contact.dir,team:p.team,power:amount,shotKind:contact.shotKind,playerId:p.id};if(!p.alive||!cheat&&p.invuln>0)return false;if(p.team===0&&this.options.invincible){this.effect('guard',contact.x,contact.y,undefined,'',details);return false;}
  const hp=p.hp;p.hp=Math.max(this.options.practice?1:0,p.hp-amount);p.pendingAction=null;p.airHolding=false;p.specialReady=false;p.counterFrames=0;p.counterSpecial=false;p.stun=motionDuration('hurt')/60;p.invuln=.55;p.vx=(thrower?.x<p.x?1:-1)*60;p.vy=0;
  this.setMotion(p,'hurt');p.impactFlashFrames=FX_RULES.impactFlashFrames;this.syncWhiteReady(p);s.stats.hits++;s.hitstopFrames=MOTION_RULES.hitstopFrames;s.hitstop=s.hitstopFrames/60;this.effect('hit',contact.x,contact.y,undefined,'',details);this.emit('hit',`${p.name} 피격 · HP ${Math.ceil(p.hp)}`,{player:p.id,damage:hp-p.hp,hp:p.hp});
  if(p.hp<=0){p.alive=false;p.stun=0;p.z=0;p.jumpV=0;p.outFrames=0;this.setMotion(p,'down');this.effect('ko',p.x,p.y,undefined,'',{dir:contact.dir,team:p.team,power:amount,playerId:p.id});s.score[p.team]=this.alive(p.team).length;this.emit('out',`${p.name} 아웃! · ${s.score[p.team]}명 남음`,{player:p.id,team:p.team});if(p.team===0)this.select(this.alive(0,'inner')[0]||this.alive(0)[0]);if(s.score[p.team]===0){s.roundStage='ending';s.endingFrames=motionDuration('down');s.winnerPending=1-p.team;}}
  return true;
 }
 enterReserve(p){const reserve=this.alive(p.team,'outer')[0];if(!reserve)return;reserve.role='inner';reserve.entryTarget={x:clamp(p.x,p.team===0?106:334,p.team===0?306:534),y:clamp(p.y,115,198)};reserve.x=clamp(reserve.x,p.team===0?104:332,p.team===0?308:536);reserve.y=clamp(reserve.y,114,201);reserve.homeX=reserve.entryTarget.x;reserve.homeY=reserve.entryTarget.y;reserve.invuln=1;this.setMotion(reserve,'entry');this.effect('entry',reserve.x,reserve.y,undefined,'',{dir:reserve.facing,team:reserve.team,playerId:reserve.id});this.emit('entry',`${reserve.name} 내야 진입`,{player:reserve.id});}
 finish(winner,reason='KNOCKOUT'){const s=this.state;s.phase='result';s.roundStage='ended';s.winner=winner;s.resultReason=reason;s.charge=0;s.formation=null;s.effects=[];for(const p of s.players){p.airHolding=false;p.charge=0;p.pendingAction=null;p.specialReady=false;p.counterSpecial=false;p.counterFrames=0;p.cheatSpecialReady=false;this.syncWhiteReady(p);}s.ball.flash=false;this.effect('result',s.cameraX+160,112,undefined,'',{team:winner});this.emit('result',winner===null?'무승부!':winner===0?'통키 팀 승리!':'상대 팀 승리!',{winner,reason});}
 beginFormation(){const s=this.state,p=this.player(s.ball.holder);if(s.phase!=='paused'||!p?.alive||p.team!==0||p.role!=='inner'||this.alive(0,'inner').length!==4||s.formationUses[0]<=0||p.pendingAction)return false;s.formationUses[0]--;s.formation={team:0,index:0,wait:0};s.phase='playing';s.roundStage='play';this.cancelInput();p.aiTimer=s.time+.2;this.attachBall(p);this.effect('formation',s.ball.x,s.ball.y,undefined,'',{z:s.ball.z,dir:p.facing,team:p.team,playerId:p.id,shotKind:'formation'});this.emit('formation','포메이션 어택 · B로 슛',{remaining:s.formationUses[0]});return true;}
 stepFrame(input={}){if(this.state.phase!=='paused')return false;this.state.phase='playing';this.queueInput(input);this.runFrame();if(this.state.phase==='playing')this.state.phase='paused';return this.state;}
 queueInput(input){const now={...EMPTY_INPUT,...input};now.x=clamp(Number(now.x)||0,-1,1);now.y=clamp(Number(now.y)||0,-1,1);for(const key of ACTION_KEYS){if(input.pressed?.[key]||now[key]&&!this._input[key])this._queuedPressed[key]=true;if(input.released?.[key]||!now[key]&&this._input[key])this._queuedReleased[key]=true;}delete now.pressed;delete now.released;this._input=now;}
 step(dt,input={}){
  if(!['playing','result'].includes(this.state.phase))return this.state;dt=clamp(Number(dt)||0,0,.1)*this.options.speed;if(dt<=0)return this.state;
  if(this.state.phase==='playing')this.queueInput(input);this._accumulator+=dt;let frames=0;
  while(this._accumulator+1e-10>=DT&&frames++<24){
   this._accumulator=Math.max(0,this._accumulator-DT);
   if(this.state.phase==='playing')this.runFrame();
   else if(this.state.phase==='result'){
    // A result clip and the last HP fall finish without moving the ball, players,
    // match timer, input, RNG or physics. No stale combat burst stays onscreen.
    if(!this.resultPresentationPending()){this._accumulator=0;break;}this.advanceEffectClock();for(const p of this.state.players)this.advancePlayerPresentation(p);
   }else break;
  }
  return this.state;
 }
 handleInput(input,pressed,released){
  const p=this.selected(),s=this.state;if(!p||this.options.autoPlay||s.roundStage==='ending')return;
  if(pressed.switch)this.action('switch');
  const q=this.selected();
  // Direction and B often arrive in the same touch frame. Commit the facing
  // before the catch locks movement; an already active action keeps its pose.
  if(q.z===0&&Math.abs(input.x)>.01&&this.canAct(q))q.facing=input.x>0?1:-1;
  if(pressed.jump)this.jump(q);if(pressed.pass)this.action('pass');if(pressed.special)this.action('special');if(pressed.catch)this.action('catch');
  if(pressed.throw)this.pressB(q);
  if(released.throw&&s.ball.holder===q.id&&(q.airHolding||q.z>0)&&!q.pendingAction){if(q.pose==='jumpStart')q.airReleasePending=true;else this.shoot(q,.6,false);q.airHolding=false;}
  const side=input.x>.5?'right':input.x<-.5?'left':null,previous=this._prev.x>.5?'right':this._prev.x<-.5?'left':null;
  const tap=direction=>{if(this.canAct(q)&&q.z===0&&s.time-this._lastTap[direction]<=MOTION_RULES.dashTapFrames/60)q.dashUntil=s.time+MOTION_RULES.dashFrames/60;this._lastTap[direction]=s.time;};
  if(input.analogMove){if(Math.abs(input.x)<.25&&Math.abs(input.y)<.25)this._analogTapArmed=true;if(this._analogTapArmed&&Math.abs(input.x)>=.78&&Math.abs(input.y)<.55){this._analogTapArmed=false;tap(input.x>0?'right':'left');}}else{if(!side)this._analogTapArmed=true;if(side&&side!==previous)tap(side);}
 }
 runFrame(){
  const s=this.state;s.time+=DT;s.frame++;s.messageTime=Math.max(0,s.messageTime-DT);
  if(this.options.timeLimit>0&&!this.options.practice){s.timeLeft=Math.max(0,s.timeLeft-DT);if(s.timeLeft===0){const home=this.alive(0),away=this.alive(1),diff=home.length-away.length||home.reduce((n,p)=>n+p.hp,0)-away.reduce((n,p)=>n+p.hp,0);this.finish(diff===0?null:diff>0?0:1,diff===0?'DRAW':'TIME');return;}}
  if(s.hitstopFrames>0){s.hitstopFrames--;s.hitstop=s.hitstopFrames/60;return;}
  s.hitstop=0;this.advanceEffectClock();s.ball.fxFrame++;for(const point of s.ball.trail)point.ageFrame=(point.ageFrame??0)+1;
  const input=this._input,pressed={...this._queuedPressed},released={...this._queuedReleased};this._queuedPressed={};this._queuedReleased={};
  this.autoSelect();this.handleInput(input,pressed,released);this._prev={...input};
  if(s.roundStage==='toss'){s.tossTick++;for(const p of[s.players[0],s.players[7]]){const automatic=p.team===1?this.options.aiEnabled:this.options.autoPlay;if(automatic){if(s.tossTick===10)this.jump(p);if(s.tossTick===27){p.facing=p.team?-1:1;this.beginCatch(p);}}}}
  for(const p of s.players)this.updatePlayerFrame(p,input);
  for(let i=0;i<2;i++){this.updatePhysics(PHYSICS_DT);s.tick++;if(s.hitstopFrames>0)break;}this.sampleBallTrail();for(const p of s.players)this.syncWhiteReady(p);
  const holder=this.player(s.ball.holder);s.charge=holder?.team===0?holder.charge:0;
  if(s.roundStage==='play'&&s.possessionTeam!==null){s.possessionFrames++;if(s.possessionFrames>=MOTION_RULES.passLimitFrames&&holder&&!holder.pendingAction&&this.canAct(holder)){this.shoot(holder,.4,false);s.possessionFrames=0;this.emit('limit','30초 패스 제한 · 자동 슛');}}
  if(s.formation&&holder&&holder.team===s.formation.team&&!holder.pendingAction&&this.canAct(holder)){s.formation.wait++;if(s.formation.wait>=18){const mates=this.alive(holder.team,'inner').filter(p=>p.id!==holder.id),target=mates[s.formation.index++%mates.length];if(target)this.queuePass(holder,target);s.formation.wait=0;}}
  if(s.roundStage==='ending'&&--s.endingFrames<=0)this.finish(s.winnerPending,'KNOCKOUT');
  const b=s.ball,focus=b.mode==='held'?this.player(b.holder)||{x:320}:b,desired=s.roundStage==='toss'?160:clamp(focus.x-160,30,290);s.cameraX+=(desired-s.cameraX)*(1-Math.exp(-DT*5.2));
 }
 updatePlayerFrame(p,input){
  const s=this.state,b=s.ball;p.invuln=Math.max(0,p.invuln-DT);p.stun=Math.max(0,p.stun-DT);this.advancePlayerPresentation(p);
  if(p.counterFrames>0){p.counterFrames--;if(!p.counterFrames)p.counterSpecial=false;}
  if(!p.alive){if(p.pose==='down'&&p.motionTick<motionDuration('down')){p.motionTick++;this.samplePlayer(p);if(p.motionTick===motionDuration('down')&&s.roundStage!=='ending')this.enterReserve(p);}return;}
  if(this.options.practice)p.hp=Math.min(p.maxHp,p.hp+30*DT);
  if(p.z>0){p.jumpTick++;const human=p.team===0&&!this.options.autoPlay&&p.id===s.selectedId;if((human&&input.throw||p.airHolding)&&b.holder===p.id&&!p.pendingAction){p.airHolding=true;p.airChargeFrames++;p.charge=clamp(p.airChargeFrames/MOTION_RULES.minAirCharge,0,1);}p.specialReady=b.holder===p.id&&!p.pendingAction&&p.jumpTick>=MOTION_RULES.whiteFrom&&p.jumpTick<=MOTION_RULES.whiteTo&&p.airChargeFrames>=MOTION_RULES.minAirCharge;}else if(!p.cheatSpecialReady){p.specialReady=false;p.charge=0;}
  if(p.cheatSpecialReady||this.options.infiniteSpecial&&b.holder===p.id){p.specialReady=true;p.charge=1;}
  let move={x:0,y:0};const human=p.team===0&&!this.options.autoPlay&&p.id===s.selectedId;
  if(s.roundStage==='ending'){p.vx=0;p.vy=0;}
  else if(p.pose==='entry'&&p.entryTarget){move=this.chase(p,p.entryTarget,150);}
  else if(p.pose==='hurt'){move={x:p.vx*.88,y:p.vy};}
  else if(!this.locked(p)){
   if(human){const speed=s.time<p.dashUntil?135:76,mag=Math.max(1,Math.hypot(input.x,input.y));move={x:input.x/mag*speed,y:input.y/mag*speed};}
   else if(p.team===1&&this.options.aiEnabled||p.team===0&&this.options.autoPlay)move=this.ai(p);
   else if(p.role==='outer'&&b.mode==='loose'){move=this.chase(p,b,58);if(dist(p,b)<18)this.pickup(p);}
  }
  if(p.z>0&&!['hurt','down'].includes(p.pose))move={x:p.airVx,y:p.airVy};
  p.vx=move.x;p.vy=move.y;if(Math.abs(move.x)>.5&&!this.locked(p)&&p.z===0)p.facing=move.x>0?1:-1;
  if(!this.locked(p)&&p.z===0){const speed=Math.hypot(move.x,move.y);this.setMotion(p,speed>100?'dash':speed>42?'run':speed>2?'walk':'idle',{restart:false});}
  else if(!this.locked(p)&&p.z>0)this.setMotion(p,p.airHolding?'charge':p.jumpV<0?'fall':'jump',{restart:false});
  // Events are keyed to action-local simulation ticks, never wall time or draw rate.
  p.motionTick++;const sample=this.samplePlayer(p);
  if(p.pose==='jumpStart'&&p.motionTick===MOTIONS.jumpStart.launchTick){p.z=.1;p.jumpV=MOTION_RULES.jumpVelocity;p.jumpTick=0;this.effect('jump',p.x,p.y,undefined,'',{team:p.team,dir:p.facing,playerId:p.id});}
  if(p.pendingAction&&!p.pendingAction.released&&p.motionTick>=p.pendingAction.releaseTick)this.releaseAction(p);
  if(sample.done){const finished=p.pose;p.pendingAction=null;if(finished==='entry'){if(p.entryTarget){p.x=p.entryTarget.x;p.y=p.entryTarget.y;p.entryTarget=null;}}if(finished==='hurt')p.stun=0;if(!['idle','run','walk','dash','charge'].includes(finished))this.setMotion(p,p.z>0?(p.jumpV<0?'fall':'jump'):'idle');if(finished==='jumpStart'&&p.airReleasePending){p.airReleasePending=false;this.shoot(p,.4,false);}}
 }
 updatePhysics(dt){
  for(const p of this.state.players){if(!p.alive)continue;p.x+=p.vx*dt;p.y+=p.vy*dt;this.bound(p);if(p.z>0||p.jumpV>0){p.z+=p.jumpV*dt;p.jumpV-=MOTION_RULES.jumpGravity*dt;if(p.z<=0){p.z=0;p.jumpV=0;p.airHolding=false;p.airChargeFrames=0;p.specialReady=false;p.charge=0;if(!p.pendingAction&&!['hurt','down'].includes(p.pose))this.setMotion(p,'land');this.effect('land',p.x,p.y,undefined,'',{team:p.team,dir:p.facing,playerId:p.id});}}}
  this.updateBall(dt);
 }
 bound(p){if(p.role==='inner'){p.x=clamp(p.x,p.team===0?104:332,p.team===0?308:536);p.y=clamp(p.y,114,201);}else if(p.outSlot===0){p.x=p.team===0?562:78;p.y=clamp(p.y,112,204);}else{p.x=clamp(p.x,p.team===0?334:104,p.team===0?536:306);p.y=p.outSlot===1?97:216;}}
 chase(p,target,speed){const dx=target.x-p.x,dy=target.y-p.y,l=Math.hypot(dx,dy);return l<2?{x:0,y:0}:{x:dx/l*speed,y:dy/l*speed};}
 ai(p){
  const s=this.state,b=s.ball,d=DIFFICULTY[this.options.difficulty];if(s.roundStage==='toss')return {x:0,y:0};
  if(b.holder===p.id){
   if(p.aiIntent==='jumpShot'){p.airHolding=true;if(p.specialReady||p.jumpTick>27){this.shoot(p,.6,false);p.aiIntent=null;}return {x:0,y:0};}
   if(s.time>=p.aiTimer){if(p.counterSpecial&&p.counterFrames>0)this.shoot(p,.6,false);else if(this.random()<.18&&this.alive(p.team).length>1)this.pass(p);else if(p.z===0&&this.random()<.35){p.aiIntent='jumpShot';this.jump(p);p.airHolding=true;}else this.shoot(p,.4,false);}
   if(p.role==='outer')return {x:0,y:0};return this.chase(p,{x:p.team===0?268:372,y:153+Math.sin(s.time*.9+p.kind)*28},d.speed*.4);
  }
  p.aiIntent=null;
  if(b.mode==='loose'){
   if(dist(p,b)<18&&b.z<=12){this.pickup(p);return {x:0,y:0};}
   const eligible=this.alive(p.team).filter(q=>q.role===p.role||dist(q,b)<38),closest=eligible.reduce((a,q)=>!a||dist(q,b)<dist(a,b)?q:a,null);if(closest===p)return this.chase(p,b,d.speed);
  }
  if(b.mode==='pass'&&b.passTarget===p.id)return {x:0,y:0};
  if(b.mode==='shot'&&b.team!==p.team&&p.role==='inner'){
   const toward=(p.x-b.x)*b.vx+(p.y-b.y)*b.vy>0,distance=dist(p,b);
   if(toward&&distance<45&&b.aiCatchRoll<d.catch){p.facing=b.x>p.x?1:-1;this.beginCatch(p);}
   if(toward&&distance<75&&b.aiDodgeRoll<d.dodge){if(distance<36&&p.z===0&&this.random()<.07)this.jump(p);return {x:0,y:(p.y<157?-1:1)*d.speed};}
  }
  if(p.role==='outer'&&b.holder===null)return this.chase(p,b,d.speed);
  return this.chase(p,{x:p.homeX+(p.role==='inner'?Math.sin(s.time*.5+p.kind)*8:0),y:p.homeY+(p.role==='inner'?Math.cos(s.time*.8+p.kind)*5:0)},d.speed*.35);
 }
 autoSelect(){const s=this.state,b=s.ball,holder=this.player(b.holder);if(holder?.team===0){this.select(holder);return;}if(s.roundStage==='toss'||s.time<this._selectionUntil)return;if(b.mode==='pass'&&b.team===0)return;if(b.mode==='shot'&&b.team===0)return;const outside=b.x<104||b.x>536||b.y<113||b.y>202,candidates=this.alive(0,outside?undefined:'inner');let best=null,n=Infinity;for(const p of candidates){const d=dist(p,b)-(p.id===s.selectedId?15:0);if(d<n){n=d;best=p;}}if(best)this.select(best);}
 catchActive(p){const m=MOTIONS.catch;return p.pose==='catch'&&p.motionTick>=m.activeFrom&&p.motionTick<=m.activeTo;}
 updateBall(dt){
  const s=this.state,b=s.ball;if(b.holder){const p=this.player(b.holder);if(p?.alive){this.attachBall(p);b.age=0;b.fxFrame=0;return;}b.holder=null;b.mode='loose';b.fxFrame=0;}b.age+=dt;
  if(b.mode==='toss'){
   b.z+=b.vz*dt;b.vz-=360*dt;for(const p of[s.players[0],s.players[7]]){if(!p.alive||!this.catchActive(p)||p.z<3||dist(p,b)>20)continue;if(Math.abs(b.z-(p.z+25))<=15){this.takeBall(p,true);return;}}
   if(b.z<=3){b.z=3;b.vz=0;}if(s.tossTick>=100){const p=this.options.aiEnabled?s.players[7]:s.players[0];this.takeBall(p);s.roundStage='play';}return;
  }
  if(b.mode==='pass'){
   const target=this.player(b.passTarget);if(!target?.alive){b.mode='loose';b.passTarget=null;b.fxFrame=0;}else{const dx=target.x-b.x,dy=target.y-b.y,l=Math.hypot(dx,dy)||1;b.vx=dx/l*225;b.vy=dy/l*225;const progress=clamp(1-l/(b.passStartDistance||l),0,1);b.z=(b.passStartZ||20)*(1-progress)+(target.z+18)*progress+Math.sin(progress*Math.PI)*20;if(l<8+225*dt){this.effect('receive',b.x,b.y,undefined,'',{z:b.z,dir:b.vx<0?-1:1,team:target.team,playerId:target.id});this.takeBall(target);this.setMotion(target,'catchHold');this.attachBall(target);this.emit('receive',`${target.name} 패스 수신`,{player:target.id,team:target.team});return;}}
  }
  const oldX=b.x,oldY=b.y,oldZ=b.z;b.x+=b.vx*dt;b.y+=b.vy*dt;
  if(b.mode==='shot'){
   b.z+=b.vz*dt;
   for(const p of s.players){
    if(!p.alive||p.team===b.team||p.role!=='inner'||p.invuln>0||segmentDistance(oldX,oldY,b.x,b.y,p.x,p.y)>8.5)continue;
    const low=p.z+3,duck=p.pose==='duck'&&p.motionTick>=MOTIONS.duck.activeFrom&&p.motionTick<=MOTIONS.duck.activeTo,high=p.z+(duck?10:32),height=(oldZ+b.z)/2;
    if(height+4<low||height-4>high)continue;
    // Left/right sprites have no opposite horizontal side for an exactly
    // vertical approach. Timing and hand height still decide that catch.
    const auto=p.team===0&&this.options.autoCatch,front=Math.abs(b.vx)<1e-6||p.facing*b.vx<0,hand=Math.abs(height-(p.z+25))<=15;
    if((auto||this.catchActive(p)&&front&&hand)&&p.stun<=0){this.takeBall(p,true);return;}
    const amount=(b.power??(b.special?47:25))*(b.team===1?DIFFICULTY[this.options.difficulty].damage:1),thrower=this.player(b.thrower);this.damage(p,amount,thrower,false,{x:b.x,y:b.y,z:height,dir:b.vx<0?-1:1,shotKind:b.shotKind||'normal'});Object.assign(b,{mode:'loose',special:false,vx:-b.vx*.22,vy:(this.random()-.5)*65,vz:75,z:Math.max(10,b.z),age:0,fxFrame:0,trail:[],flash:false});return;
   }
   if(b.age>1.65||b.z<3||b.x<67||b.x>573||b.y<91||b.y>219){b.mode='loose';b.special=false;b.vx*=.32;b.vy*=.32;b.vz=Math.max(20,b.vz*.15);b.z=Math.max(3,b.z);b.age=0;b.fxFrame=0;b.trail=[];}
  }
  if(b.mode==='loose'){
   b.vx*=Math.exp(-dt*3.2);b.vy*=Math.exp(-dt*3.2);b.z+=b.vz*dt;b.vz-=250*dt;if(b.z<3){b.z=3;if(b.vz<-30)this.effect('bounce',b.x,b.y,undefined,'',{z:3,dir:b.vx<0?-1:1,team:b.team,power:Math.abs(b.vz)});b.vz=Math.abs(b.vz)>15?Math.abs(b.vz)*.4:0;}
   if(b.x<68||b.x>572){b.x=clamp(b.x,68,572);b.vx*=-.5;}if(b.y<94||b.y>218){b.y=clamp(b.y,94,218);b.vy*=-.5;}
   const outside=b.x<104||b.x>536||b.y<113||b.y>202;
   if(b.age>2.5&&outside){const all=s.players.filter(p=>p.alive&&p.role==='outer'),q=all.sort((a,c)=>dist(a,b)-dist(c,b))[0]||s.players.filter(p=>p.alive).sort((a,c)=>dist(a,b)-dist(c,b))[0];if(q){this.takeBall(q);this.emit('return',`${q.name} 외야 공 회수`);}}
  }
 }
 motionSnapshot(){const p=this.selected();return p?{pose:p.pose,tick:p.motionTick,frame:p.motionFrame,phase:p.motionPhase,releaseTick:p.pendingAction?.releaseTick??null,released:p.pendingAction?.released??false,catchActive:this.catchActive(p),specialReady:p.specialReady,counterFrames:p.counterFrames,roundStage:this.state.roundStage,frame60:this.state.frame,physicsTick:this.state.tick}:null;}
 snapshot(){return {version:2,state:copy(this.state),options:{...this.options},events:copy(this.events),seed:this._seed,initialSeed:this.seed,selectionUntil:this._selectionUntil,passCursor:this._passCursor,lastTap:{...this._lastTap},previousInput:{...this._prev},input:{...this._input},accumulator:this._accumulator,analogTapArmed:this._analogTapArmed,queuedPressed:{...this._queuedPressed},queuedReleased:{...this._queuedReleased}};}
 restore(snapshot){
  const v=typeof snapshot==='string'?JSON.parse(snapshot):copy(snapshot),fail=message=>{throw new Error(message);},finite=(o,fields)=>!!o&&fields.every(k=>Number.isFinite(o[k]));
  if(!v||![1,2].includes(v.version)||!v.state||!Array.isArray(v.state.players)||v.state.players.length!==14||!v.state.ball||!Array.isArray(v.state.energy)||v.state.energy.length!==2)fail('지원하지 않는 경기 저장 형식입니다.');
  const s=v.state,b=s.ball,legacy=v.version===1;
  if(legacy){
   Object.assign(s,{frame:Math.floor(s.time*60),hitstopFrames:Math.ceil(s.hitstop*60),roundStage:s.phase==='title'?'ready':s.phase==='result'?'ended':'play',tossTick:0,endingFrames:0,winnerPending:null,possessionTeam:b.team,possessionFrames:0,formationUses:[3,3],formation:null});
   s.players=s.players.map(p=>{const q=motionDefaults(p);q.motionTick=MOTIONS[p.pose]?.loop?Math.floor(p.animTime*60):Math.max(0,motionDuration(p.pose)-Math.round(p.poseTime*60));if(!MOTIONS[q.pose])q.pose='idle';const sample=sampleMotion(q.pose,q.motionTick);q.motionFrame=sample.frame;q.motionPhase=sample.phase;q.charge=0;return q;});v.accumulator=0;v.analogTapArmed=true;v.queuedPressed={};v.queuedReleased={};
  }
  // Additive v2 migration: old saves had world-y already shifted upward, a
  // seconds-only effect clock, and no independent presentation state.
  if(s.fxFrame===undefined)s.fxFrame=Math.max(0,Math.floor(s.frame));
  s.players=s.players.map(p=>{if(!p)return p;const q=presentationDefaults(p);if(p.whiteReadyKind===undefined&&s.phase!=='result'&&p.alive&&b.holder===p.id&&!p.pendingAction)q.whiteReadyKind=p.counterSpecial&&p.counterFrames>0?'counter':p.specialReady||p.cheatSpecialReady||v.options?.infiniteSpecial?'charge':null;if(q.pendingAction?.kind==='shot'&&q.pendingAction.shotKind===undefined){const a=q.pendingAction;a.shotKind=a.formation?'formation':a.special?a.attackType==='fire'||a.attackType===undefined&&q.team===0&&q.kind===0?'fire':'special':a.jump?'jump':a.dash?'dash':'normal';}return q;});
  if(b.fxFrame===undefined)b.fxFrame=Math.max(0,Math.floor(b.age*60));
  if(b.shotKind===undefined){const thrower=s.players.find(p=>p?.id===b.thrower);b.shotKind=b.special?b.attackType==='fire'||b.attackType===undefined&&thrower?.team===0&&thrower.kind===0?'fire':'special':'normal';}
  if(Array.isArray(b.trail))b.trail=b.trail.map((point,i)=>point&&({...point,ageFrame:point.ageFrame===undefined?b.trail.length-i-1:point.ageFrame}));
  if(Array.isArray(s.effects))s.effects=s.effects.map((effect,i)=>{
   if(!effect)return effect;const old=effect.ageFrame===undefined,offset=old?({catch:20,hit:12,guard:10,flash:20,dust:0}[effect.type]??0):0;
   return {id:i+1,z:old?offset+(effect.type==='dust'?0:10):0,dir:1,team:null,power:0,shotKind:'normal',playerId:null,...effect,y:effect.y+offset,type:old&&effect.type==='flash'?'launch':old&&effect.type==='dust'?'land':effect.type,ageFrame:effect.ageFrame===undefined?Math.max(0,Math.round(effect.t*60)):effect.ageFrame,ttlFrames:effect.ttlFrames===undefined?Math.max(1,Math.round(effect.ttl*60)):effect.ttlFrames};
  });
  if(s.effectSerial===undefined)s.effectSerial=Array.isArray(s.effects)?Math.max(0,...s.effects.map(e=>e?.id??0)):0;
  if(!['title','playing','paused','result'].includes(s.phase)||!finite(s,['time','frame','tick','timeLeft','cameraX','charge','messageTime','round','hitstop','hitstopFrames','tossTick','endingFrames','possessionFrames'])||s.time<0||s.timeLeft<0||![null,0,1].includes(s.winner)||typeof s.message!=='string'||!['ready','toss','play','ending','ended'].includes(s.roundStage))fail('경기 저장 상태가 올바르지 않습니다.');
  if(!s.stats||!['shots','hits','catches','passes','specials'].every(k=>Number.isInteger(s.stats[k])&&s.stats[k]>=0)||!s.energy.every(n=>Number.isFinite(n)&&n>=0&&n<=100))fail('경기 통계가 올바르지 않습니다.');
  const effectIds=new Set();if(!Number.isSafeInteger(s.fxFrame)||s.fxFrame<0||!Number.isSafeInteger(s.effectSerial)||s.effectSerial<0||!Array.isArray(s.effects)||s.effects.length>1000||s.effects.some(e=>{if(!finite(e,['x','y','z','t','ttl','power'])||e.ttl<=0||e.t<0||typeof e.type!=='string'||typeof e.text!=='string'||!Number.isSafeInteger(e.id)||e.id<=0||e.id>s.effectSerial||effectIds.has(e.id)||!Number.isInteger(e.ageFrame)||e.ageFrame<0||!Number.isInteger(e.ttlFrames)||e.ttlFrames<=0||![-1,1].includes(e.dir)||![null,0,1].includes(e.team)||!SHOT_KINDS.includes(e.shotKind))return true;effectIds.add(e.id);return false;}))fail('경기 효과 상태가 올바르지 않습니다.');
  if(!Array.isArray(s.formationUses)||s.formationUses.length!==2||s.formationUses.some(n=>!Number.isInteger(n)||n<0||n>3)||![null,0,1].includes(s.possessionTeam)||![null,0,1].includes(s.winnerPending))fail('경기 진행 상태가 올바르지 않습니다.');
  if(s.formation!==null&&(!s.formation||![0,1].includes(s.formation.team)||!Number.isInteger(s.formation.index)||s.formation.index<0||!Number.isInteger(s.formation.wait)||s.formation.wait<0))fail('포메이션 상태가 올바르지 않습니다.');
  const ids=new Set(),identities=new Set(),numeric=['x','y','z','vx','vy','hp','maxHp','hudHp','impactFlashFrames','whiteReadyFrame','jumpV','charge','homeX','homeY','outSlot','catchUntil','catchCooldown','duckUntil','stun','invuln','dashUntil','aiTimer','animTime','poseTime','kind','number','motionTick','motionFrame','motionSerial','jumpTick','airChargeFrames','counterFrames','airVx','airVy','outFrames'];
  for(const p of s.players){
   if(!p||typeof p.id!=='string'||ids.has(p.id)||![0,1].includes(p.team)||!['inner','outer'].includes(p.role)||!finite(p,numeric)||p.maxHp<=0||p.hp<0||p.hp>p.maxHp||typeof p.alive!=='boolean'||typeof p.name!=='string'||!Object.hasOwn(MOTIONS,p.pose)||![-1,1].includes(p.facing)||!Number.isInteger(p.motionTick)||p.motionTick<0||p.counterFrames<0||typeof p.motionPhase!=='string'||['airHolding','airReleasePending','specialReady','counterSpecial','cheatSpecialReady'].some(k=>typeof p[k]!=='boolean'))fail('선수 저장 상태가 올바르지 않습니다.');
   const identity=p.team+':'+p.kind;if(!Number.isInteger(p.kind)||p.kind<0||p.kind>6||identities.has(identity))fail('선수 식별 정보가 올바르지 않습니다.');identities.add(identity);
   if(p.hudHp<0||p.hudHp>p.maxHp||!Number.isInteger(p.impactFlashFrames)||p.impactFlashFrames<0||p.impactFlashFrames>FX_RULES.impactFlashFrames||!Number.isInteger(p.whiteReadyFrame)||p.whiteReadyFrame<0||![null,'charge','counter'].includes(p.whiteReadyKind))fail('선수 연출 상태가 올바르지 않습니다.');
   if(p.entryTarget!==null&&!finite(p.entryTarget,['x','y']))fail('내야 진입 상태가 올바르지 않습니다.');
   if(p.aiIntent!==null&&p.aiIntent!=='jumpShot')fail('선수 AI 상태가 올바르지 않습니다.');
   ids.add(p.id);p.selected=p.id===s.selectedId;p.name=characterProfile(p.team,p.kind).name;
  }
  if(s.players.filter(p=>p.team===0).length!==7||s.players.filter(p=>p.team===1).length!==7||!s.players.some(p=>p.id===s.selectedId&&p.team===0))fail('선수 구성이 올바르지 않습니다.');
  const validId=id=>id===null||id===undefined||ids.has(id);
  if(s.effects.some(e=>!validId(e.playerId)))fail('효과 대상 상태가 올바르지 않습니다.');
  for(const p of s.players){const a=p.pendingAction;if(a!==null){if(!a||!['shot','pass','pickup'].includes(a.kind)||!Number.isInteger(a.releaseTick)||a.releaseTick<0||a.releaseTick>60||typeof a.released!=='boolean'||!validId(a.targetId)||a.kind==='shot'&&(!finite(a,['aimY','charge'])||typeof a.special!=='boolean'||typeof a.dash!=='boolean'||typeof a.jump!=='boolean'||!SHOT_KINDS.includes(a.shotKind)))fail('모션 이벤트 상태가 올바르지 않습니다.');}}
  if(!['held','loose','shot','pass','toss'].includes(b.mode)||![null,0,1].includes(b.team)||!validId(b.holder)||!validId(b.passTarget)||!validId(b.thrower)||!validId(b.target)||!finite(b,['x','y','z','vx','vy','vz','age','charge'])||typeof b.special!=='boolean'||b.mode==='held'&&!ids.has(b.holder)||b.mode!=='held'&&b.holder!==null)fail('공 저장 상태가 올바르지 않습니다.');
  if(!Number.isInteger(b.fxFrame)||b.fxFrame<0||!SHOT_KINDS.includes(b.shotKind)||!Array.isArray(b.trail)||b.trail.length>100||b.trail.some(p=>!finite(p,['x','y','z'])||!Number.isInteger(p.ageFrame)||p.ageFrame<0)||b.mode==='shot'&&!finite(b,['aiCatchRoll','aiDodgeRoll']))fail('공 이동 상태가 올바르지 않습니다.');
  for(const key of['power','passStartZ','passStartDistance'])if(b[key]!==undefined&&!Number.isFinite(b[key]))fail('공 궤도 상태가 올바르지 않습니다.');
  const options={...SETTINGS};if(v.options!==undefined&&(!v.options||typeof v.options!=='object'||Array.isArray(v.options)))fail('설정 저장 상태가 올바르지 않습니다.');
  for(const[key,value]of Object.entries(v.options||{})){
   if(!Object.hasOwn(SETTINGS,key))continue;if(typeof SETTINGS[key]==='boolean'&&typeof value!=='boolean')fail('설정 값이 올바르지 않습니다.');if(key==='difficulty'&&!Object.hasOwn(DIFFICULTY,value))fail('난이도 값이 올바르지 않습니다.');if(key==='speed'&&(!Number.isFinite(value)||value<.1||value>4))fail('속도 값이 올바르지 않습니다.');if(key==='timeLimit'&&![0,60,120,180,300,480].includes(value))fail('제한시간 값이 올바르지 않습니다.');if(key==='team'&&![0,1,2].includes(value))fail('팀 값이 올바르지 않습니다.');if(key==='arena'&&!['school','sunset','night','stadium'].includes(value))fail('경기장 값이 올바르지 않습니다.');options[key]=key==='arena'&&value==='stadium'?'night':value;
  }
  const events=v.events===undefined?[]:v.events;if(!Array.isArray(events)||events.some(e=>!e||!Number.isFinite(e.time)||typeof e.type!=='string'||typeof e.text!=='string'))fail('이벤트 기록이 올바르지 않습니다.');
  if(![v.seed,v.initialSeed].every(n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff)||!Number.isFinite(v.selectionUntil)||!Number.isInteger(v.passCursor)||v.passCursor<0||!Number.isFinite(v.accumulator)||v.accumulator<0||v.accumulator>=DT+1e-8||typeof v.analogTapArmed!=='boolean')fail('재현 상태가 올바르지 않습니다.');
  const readInput=value=>{if(value===undefined)return {...EMPTY_INPUT};if(!finite(value,['x','y'])||Math.abs(value.x)>1||Math.abs(value.y)>1||ACTION_KEYS.some(k=>typeof value[k]!=='boolean'))fail('입력 상태가 올바르지 않습니다.');return {...EMPTY_INPUT,...value};};
  const readEdges=value=>{if(!value||typeof value!=='object'||Array.isArray(value)||Object.entries(value).some(([k,v])=>!ACTION_KEYS.includes(k)||typeof v!=='boolean'))fail('입력 이벤트 상태가 올바르지 않습니다.');return {...value};};
  const previousInput=readInput(v.previousInput),input=readInput(v.input),lastTap=v.lastTap??{left:-10,right:-10},queuedPressed=readEdges(v.queuedPressed),queuedReleased=readEdges(v.queuedReleased);if(!finite(lastTap,['left','right']))fail('대시 입력 상태가 올바르지 않습니다.');
  // Commit only after validating the complete state, including delayed releases.
  s.score=[s.players.filter(p=>p.team===0&&p.alive).length,s.players.filter(p=>p.team===1&&p.alive).length];this.options=options;this.state=s;this._seed=v.seed>>>0;this.seed=v.initialSeed>>>0;this.events=events.slice(0,40);this._selectionUntil=v.selectionUntil;this._passCursor=v.passCursor;this._lastTap={...lastTap};this._prev=previousInput;this._input=input;this._accumulator=v.accumulator;this._analogTapArmed=v.analogTapArmed;this._queuedPressed=queuedPressed;this._queuedReleased=queuedReleased;this.emit('load','저장한 경기를 불러왔습니다.');return this.state;
 }
}
