import { arcadeText, drawMainShot, drawSecondaryShot, drawEnemyBullet, drawExplosion, drawParticle, drawBombIcon, drawImpact, drawCharge } from './arcade-fx.js';
import { drawPixelSprite } from './arcade-pixel.js';
import { CHARGE_READY, chargeLevel, beginCharge, cancelCharge, releaseCharge, movementFactor, firePlayer, createSuper, updateWeaponShot, hitWeaponShot, updateSuperEffect, drawWeaponShot, drawSuperEffect, weaponIntercept } from './arcade-weapons.js';
import { launchSupport, updateSupport, supportIntercept, supportLaserIntercept, drawSupport } from './arcade-support.js';
import { spawnStageWave, updateEnemyMotion, updateBossMotion } from './arcade-patterns.js';
import { BOSS_ART_PROFILES } from './arcade-boss-art.js';
import { sweepActor, overlapsActor } from './arcade-collision.js';

export const WIDTH = 224;
export const HEIGHT = 320;

export const PLANES = [
  {id:'p38', name:'P-38 LIGHTNING', short:'P-38', speed:144, weapon:'homing', spread:0.03, color:'#809fff', super:'TYPE II MISSILE', description:'집중 사격 · 유도 미사일'},
  {id:'f5u', name:'F-5U FLYING PANCAKE', short:'F-5U', speed:174, weapon:'laser', spread:0.18, color:'#39c9ff', super:'BUSTER LASER', description:'확산 사격 · 추적 레이저'},
  {id:'ta152', name:'FOCKE-WULF Ta152', short:'Ta152', speed:138, weapon:'rocket', spread:0.025, color:'#16f57a', super:'PLASMA MINE', description:'집중 사격 · 대형 로켓'},
  {id:'ki84', name:'Ki-84 HAYATE', short:'Ki-84', speed:150, weapon:'options', spread:0.17, color:'#ffe84a', super:'SHUSUI STRIKE', description:'확산 사격 · 지원기 돌격'},
  {id:'j7w', name:'J7W SHINDEN', short:'J7W', speed:156, weapon:'heat', spread:0.025, color:'#b15fff', super:'SAMURAI SWORD', description:'집중 사격 · 열추적탄'},
  {id:'mosquito', name:'DH98 MOSQUITO', short:'DH98', speed:120, weapon:'rapid', spread:0.2, color:'#26ef91', super:'ROYAL NAPALM', description:'확산 사격 · 연속 로켓'},
];

export const STAGES = [
  {name:'PACIFIC FRONT', ko:'태평양 전선', theme:'ocean', boss:'IRON ALBATROSS', duration:46},
  {name:'PORT ASSAULT', ko:'항만 강습', theme:'harbor', boss:'STEEL LEVIATHAN', duration:48},
  {name:'ALPINE STRIKE', ko:'산악 요격', theme:'alpine', boss:'MOUNTAIN FORTRESS', duration:48},
  {name:'DESERT RAID', ko:'사막 기지', theme:'desert', boss:'DESERT SCORPION', duration:50},
  {name:'IRON FLEET', ko:'기동 함대', theme:'fleet', boss:'DREADNOUGHT', duration:50},
  {name:'HIGH ALTITUDE', ko:'고고도 추격', theme:'sky', boss:'FLYING CITADEL', duration:52},
  {name:'ARMORED GATE', ko:'강철 요새', theme:'fortress', boss:'GUARDIAN', duration:52},
  {name:'LAST STRONGHOLD', ko:'최후의 거점', theme:'core', boss:'OMEGA CORE', duration:56},
];

const clamp = (v,a,b) => Math.max(a, Math.min(b,v));
const TAU = Math.PI*2;
const FONT = {
 '0':'111101101101111','1':'010110010010111','2':'111001111100111','3':'111001111001111','4':'101101111001001','5':'111100111001111','6':'111100111101111','7':'111001010010010','8':'111101111101111','9':'111101111001111',
 A:'010101111101101',B:'110101110101110',C:'011100100100011',D:'110101101101110',E:'111100110100111',F:'111100110100100',G:'011100101101011',H:'101101111101101',I:'111010010010111',J:'001001001101010',K:'101101110101101',L:'100100100100111',M:'101111111101101',N:'101111111111101',O:'010101101101010',P:'110101110100100',Q:'010101101111011',R:'110101110101101',S:'011100010001110',T:'111010010010010',U:'101101101101111',V:'101101101101010',W:'101101111111101',X:'101101010101101',Y:'101101010010010',Z:'111001010100111',
 '-':'000000111000000',':':'000010000010000','.':'000000000000010','/':'001001010100100','!':'010010010000010','+':'000010111010000','?':'110001010000010', ' ':'000000000000000'
};

export function pixelText(ctx,text,x,y,color='#fff1cf',scale=1,align='left') {
  text=String(text).toUpperCase();
  const w=text.length*4*scale-scale;
  if(align==='center') x-=w/2;
  if(align==='right') x-=w;
  x=Math.round(x); y=Math.round(y); ctx.fillStyle=color;
  for(let i=0;i<text.length;i++){
    const g=FONT[text[i]] || FONT['?'];
    for(let j=0;j<15;j++) if(g[j]==='1') ctx.fillRect(x+i*4*scale+(j%3)*scale,y+Math.floor(j/3)*scale,scale,scale);
  }
}

export class Game {
  constructor(canvas, art, audio, onEvent=()=>{}) {
    this.canvas=canvas; this.ctx=canvas.getContext('2d',{alpha:false});
    this.ctx.imageSmoothingEnabled=false; this.art=art; this.audio=audio; this.onEvent=onEvent;
    this.settings={autoFire:true,god:false,hitbox:false,unlimitedBombs:false,infiniteGauge:false,powerLock:false,freezeSpawns:false,freezeEnemies:false,freezeBullets:false,speed:1,crt:false};
    this.input={x:0,y:0,shoot:false,rapid:false,pointer:null,focus:false};
    this.mode='hangar'; this.selected='p38'; this.difficulty='normal'; this.stageIndex=0;
    this.score=0; this.best=0; this.time=0; this.totalTime=0; this.scroll=0; this.seed=19452; this.initialSeed=19452;
    this.bullets=[]; this.shots=[]; this.enemies=[]; this.items=[]; this.particles=[]; this.effects=[]; this.texts=[];this.impacts=[];this.fxSeed=19452^0x6d2b79f5;
    this.player={x:112,y:262,lives:3,bombs:2,power:0,gauge:1,invul:0,bank:0,bombFlip:0};
    this.loop=1;this.stageOrder=[0,1,2,3,4,5,6,7];this.fixedOrder=false;this.nextEntityId=1;
    this.supports=[];this.supportState=null;this.chargeSource=null;this.shotWasHeld=false;this.shotBurst=0;this.chargeSignaled=false;
    this.extendAwarded=false;this.nextExtend=600000;
    this.boss=null;this.bossWreck=null; this.bombTime=0; this.shake=0; this.flash=0; this.chargeTime=0; this.charging=false;
    this.intro=0; this.warning=0; this.clearTimer=0; this.frame=0; this.practice=false;
    this.stageTime=0; this.nextWave=0; this.wave=0; this.fireTimer=0; this.subTimer=0; this.superCooldown=0;
  }

  random(){ this.seed^=this.seed<<13;this.seed^=this.seed>>>17;this.seed^=this.seed<<5;return (this.seed>>>0)/4294967296; }
  fxRandom(){this.fxSeed^=this.fxSeed<<13;this.fxSeed^=this.fxSeed>>>17;this.fxSeed^=this.fxSeed<<5;return(this.fxSeed>>>0)/4294967296;}
  get visualFrame(){return Math.floor(this.totalTime*60+1e-7);}
  get drawTime(){return this.mode==='hangar'?this.time:this.totalTime;}
  emit(type,data={}){ this.onEvent(type,data); }
  get plane(){return PLANES.find(p=>p.id===this.selected)||PLANES[0];}
  get stageId(){return this.stageOrder?.[this.stageIndex] ?? this.stageIndex;}
  get stage(){return STAGES[this.stageId];}
  get difficultyFactor(){return (this.difficulty==='easy'?0.72:this.difficulty==='hard'?1.25:1)*(this.loop===2?1.24:1);}
  setPractice(){if(!this.practice){this.practice=true;this.emit('practice');}}
  get cheatsActive(){return this.settings.god||this.settings.unlimitedBombs||this.settings.infiniteGauge||this.settings.powerLock||this.settings.freezeSpawns||this.settings.freezeEnemies||this.settings.freezeBullets||this.settings.speed!==1;}
  applyLocks(){if(this.settings.infiniteGauge)this.player.gauge=3;if(this.settings.powerLock)this.player.power=4;}

  start(id='p38',difficulty='normal',stage=0,seed=19452,config={}){
    this.selected=PLANES.some(p=>p.id===id)?id:'p38';
    this.difficulty=['easy','normal','hard'].includes(difficulty)?difficulty:'normal';
    this.player={x:112,y:265,lives:3,bombs:2,power:0,gauge:1,invul:2.8,bank:0,bombFlip:0};
    this.score=0;this.totalTime=0;this.time=0;this.frame=0;this.previousMode='playing';this.nextExtend=600000;this.extendAwarded=false;this.practice=!!(this.cheatsActive||stage!==0||config.fixedOrder||config.loop===2);
    this.initialSeed=Number.isInteger(Number(seed))&&Number(seed)>0&&Number(seed)<=4294967295?Number(seed):19452;
    this.seed=this.initialSeed;this.fxSeed=(this.initialSeed^0x6d2b79f5)||1;this.nextEntityId=1;this.loop=config.loop===2?2:1;this.fixedOrder=!!config.fixedOrder;
    this.stageOrder=[0,1,2,3,4,5,6,7];
    if(!this.fixedOrder)for(let i=3;i>0;i--){const j=Math.floor(this.random()*(i+1));[this.stageOrder[i],this.stageOrder[j]]=[this.stageOrder[j],this.stageOrder[i]];}
    this.kills=0;this.fired=0;this.hits=0;this.cancelCharge();this.applyLocks();
    this.mode='playing';this.startStage(stage);this.audio.play('start');this.emit('start');
  }

  startStage(index){
    this.stageIndex=clamp(index,0,7);this.stageTime=0;this.scroll=0;this.nextWave=1.4;this.wave=0;
    this.enemies=[];this.bullets=[];this.shots=[];this.items=[];this.particles=[];this.effects=[];this.texts=[];this.impacts=[];
    this.boss=null;this.bossWreck=null;this.bossSpawned=false;this.supports=[];this.supportState=null;this.player.bombFlip=0;this.intro=2.3;this.warning=0;this.clearTimer=0;this.bombTime=0;this.flash=0;this.shake=0;
    this.player.x=112;this.player.y=263;this.player.invul=2.8;this.fireTimer=0;this.subTimer=0;this.superCooldown=0;this.cancelCharge();
    this.mode='playing';this.audio.setIntensity(this.stageIndex,false);this.emit('stage',{index:this.stageIndex,name:this.stage.ko});
  }

  pause(){
    if(this.mode==='playing'||this.mode==='clear'){this.previousMode=this.mode;this.mode='paused';this.input.x=this.input.y=0;this.input.shoot=false;this.input.rapid=false;this.input.pointer=null;this.cancelCharge();this.audio.setPaused(true);this.emit('pause');}
  }
  resume(){if(this.mode==='paused'){this.mode=this.previousMode||'playing';this.audio.setPaused(false);this.emit('resume');}}
  hangar(){this.mode='hangar';this.bullets=[];this.enemies=[];this.shots=[];this.effects=[];this.impacts=[];this.supports=[];this.supportState=null;this.bombTime=0;this.boss=null;this.bossWreck=null;this.cancelCharge();this.audio.setPaused(true);this.emit('hangar');}
  warp(index){this.fixedOrder=true;this.stageOrder=[0,1,2,3,4,5,6,7];this.setPractice();if(this.mode==='hangar'||this.mode==='gameover'||this.mode==='victory')this.start(this.selected,this.difficulty,index,this.initialSeed,{fixedOrder:true,loop:this.loop});else this.startStage(index);this.setPractice();this.audio.setPaused(false);this.emit('resume');}
  skipToBoss(){if(this.mode!=='playing')return;this.setPractice();this.enemies=[];this.bullets=[];this.stageTime=this.stage.duration;this.warning=2;}
  addPower(){this.setPractice();this.player.power=4;this.audio.play('power');this.notify('MAX POWER','#ffcf68');}
  fillGauge(){this.setPractice();this.player.gauge=3;this.notify('SUPER READY','#8ce7ff');}
  heal(){this.setPractice();this.player.lives=5;this.player.bombs=5;this.player.invul=3;this.notify('SUPPLY READY','#9fe7c8');}

  beginCharge(source='manual'){return beginCharge(this,source);}
  cancelCharge(){cancelCharge(this);}
  releaseCharge(){return releaseCharge(this);}
  superShot(requested=3){
    if(this.mode!=='playing'||this.superCooldown>0)return false;
    const p=this.player,level=Math.min(clamp(Math.floor(requested),0,3),chargeLevel(this));
    if(level<1){this.emit('notice',{message:'슈퍼 게이지 1칸 이상 필요'});return false;}
    if(!this.settings.infiniteGauge)p.gauge=Math.max(0,p.gauge-level);
    this.superCooldown=.6;this.audio.play('super');this.shake=1.5;
    createSuper(this,level);this.notify('SUPER SHOT LV.'+level,'#8de9ff');this.emit('super',{level});return true;
  }
  bomb(){return launchSupport(this);}

  notify(text,color='#fff0c9'){this.texts.push({text,x:112,y:206,ttl:1.6,color,center:true});}
  addScore(n){
    this.score+=Math.round(n);
    if(!this.extendAwarded&&this.score>=this.nextExtend){this.player.lives=Math.min(9,this.player.lives+1);this.extendAwarded=true;this.notify('EXTEND 1UP','#88ffb2');this.audio.play('power');}
  }

  enemy(type,x,y,opts={}){
    if(this.enemies.length>=200)return null;
    const cfg={scout:[5,6,6,350],fighter:[10,8,8,650],heavy:[52,18,17,2600],tank:[23,9,10,900],boat:[40,10,20,1600],carrier:[34,19,17,1500]}[type];
    const e={uid:this.nextEntityId++,type,x,y,originX:x,vx:0,vy:type==='scout'?56:33,age:0,hp:cfg[0]*(1+this.stageIndex*.1),maxHp:cfg[0],rx:cfg[1],ry:cfg[2],value:cfg[3],fire:.7+this.random()*.7,pattern:0,flash:0,drop:null,...opts};
    this.enemies.push(e);return e;
  }

  spawnWave(){spawnStageWave(this);}

  spawnBoss(){
    this.bossSpawned=true;this.enemies=[];this.bullets=[];
    const hp=(1150+this.stageIndex*185)*(this.difficulty==='easy'?.8:this.difficulty==='hard'?1.12:1);
    const profile=BOSS_ART_PROFILES[this.stageId];
    this.bossWreck=null;
    this.boss={uid:this.nextEntityId++,type:'boss'+this.stageId,x:112,y:-profile.height/2-4,hp,maxHp:hp,rx:profile.rx,ry:profile.ry,entryY:profile.entryY,width:profile.width,height:profile.height,
      hitRegions:profile.hitRegions.map(region=>({...region})),turrets:profile.mounts.map(m=>({...m,angle:Math.PI/2,recoil:0,flash:0})),
      value:20000+this.stageIndex*5000,phase:0,fire:1.1,fire2:2.6,age:0,flash:0,dead:false,entered:false};
    this.audio.setIntensity(this.stageIndex,true);this.emit('boss');
  }

  bullet(x,y,angle,speed=66,color=0,radius=2){
    if(this.bullets.length>=520)return;
    this.bullets.push({x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,r:radius,color,age:0});
  }
  fan(x,y,angle,count,spread,speed,color=0){
    for(let i=0;i<count;i++)this.bullet(x,y,angle+(i-(count-1)/2)*spread,speed,color);
  }
  fireEnemy(e){
    if(e.y<8||e.y>240||Math.hypot(e.x-this.player.x,e.y-this.player.y)<30)return;
    const a=Math.atan2(this.player.y-e.y,this.player.x-e.x);
    const s=(58+this.stageIndex*4)*this.difficultyFactor;
    if(e.type==='scout')this.bullet(e.x,e.y+7,a,s,0);
    else if(e.type==='fighter')this.fan(e.x,e.y+8,a,this.stageIndex<3?1:3,.17,s+5,1);
    else if(e.type==='heavy')this.fan(e.x,e.y+13,a,5,.2,s*.9,1);
    else if(e.type==='carrier')this.fan(e.x,e.y+13,Math.PI/2,7,.2,s*.85,0);
    else this.fan(e.x,e.y+3,a,3,.13,s*1.1,0);
    e.fire=(e.type==='scout'?2.2:e.type==='heavy'?1.35:1.8)/this.difficultyFactor;
  }

  updateBoss(dt){updateBossMotion(this,dt);}

  shot(x,y,vx,vy,damage=1,kind='main',extra={}){
    if(this.shots.length>=320)return;
    this.shots.push({x,y,vx,vy,damage,kind,r:kind==='main'?2:3,age:0,ttl:3,...extra});
  }
  firePlayer(dt){firePlayer(this,dt);}

  target(x,y){
    let found=null,dist=Infinity;
    for(const e of this.boss?[...this.enemies,this.boss]:this.enemies){
      if(e.dead||e.y>y+20||e.y<0)continue;const d=Math.abs(e.x-x)*.8+Math.abs(e.y-y)*.3;
      if(d<dist){dist=d;found=e;}
    }return found;
  }
  intersects(x,y,r,e){return overlapsActor(x,y,r,e);}
  sweepContact(x0,y0,x1,y1,r,e){
    // Frozen actors have no motion this tick, even after a moving checkpoint.
    const target=this.settings.freezeEnemies&&e.type?{...e,prevX:e.x,prevY:e.y}:e;
    return sweepActor(x0??x1,y0??y1,x1,y1,r,target);
  }
  sweptIntersects(x0,y0,x1,y1,r,e){return this.sweepContact(x0,y0,x1,y1,r,e)!==null;}
  contactPoint(x0,y0,x1,y1,r,e){const point=this.sweepContact(x0,y0,x1,y1,r,e);return point?{x:point.x,y:point.y}:{x:x1,y:y1};}
  damageEnemy(e,damage,fromSpecial=false,force=false){
    if(e.dead||(!force&&(this.mode!=='playing'||(e===this.boss&&e.transition>0))))return 0;
    const actual=Math.min(Math.max(0,e.hp),Math.max(0,damage));
    e.hp-=damage;e.flash=.05;
    // Higher meter tiers take more hits; empty fire and special attacks give none.
    if(!fromSpecial)this.player.gauge=Math.min(3,this.player.gauge+actual*.006/[1,1.65,2.5,2.5][chargeLevel(this)]);
    if(e.hp<=0){
      e.dead=true;this.kills++;this.addScore(e.value);this.explosion(e.x,e.y,e.rx>20?30:e.rx>10?15:9,e.rx>10,e.type==='tank'||e.type==='boat');
      this.audio.play(e.rx>20?'bigExplode':'explode');this.shake=Math.max(this.shake,e.rx>20?5:1.2);
      if(e===this.boss){this.defeatBoss();return actual;}
      if(this.loop===2&&!fromSpecial&&e.y>0&&Math.hypot(e.x-this.player.x,e.y-this.player.y)>38){
        const a=Math.atan2(this.player.y-e.y,this.player.x-e.x);
        this.fan(e.x,e.y,a,e.type==='heavy'?3:1,.15,85*this.difficultyFactor,0);
      }
      if(e.drop)this.items.push({x:e.x,y:e.y,type:e.drop,age:0,vx:(this.random()-.5)*26,vy:22});
      else if(this.random()<.22)this.items.push({x:e.x,y:e.y,type:'gold',age:0,vx:0,vy:25});
    }
    return actual;
  }
  defeatBoss(){
    const b=this.boss;this.bullets=[];this.enemies=[];this.effects=this.effects.filter(e=>e.type!=='laser');
    if(!b)return;
    this.bossWreck={...b,phase:1,deathAge:0,turrets:(b.turrets||[]).map(t=>({...t,recoil:0,flash:0,destroyed:true}))};
    this.mode='clear';this.clearTimer=4.7;this.cancelCharge();this.boss=null;this.flash=.25;
    this.clearBonus=10000+this.player.lives*1000+this.player.bombs*500;
    this.addScore(this.clearBonus);
    const regions=b.hitRegions?.length?b.hitRegions:[{x:0,y:0,rx:b.rx,ry:b.ry}];
    for(let i=0;i<22;i++){
      const region=regions[i%regions.length],a=this.fxRandom()*TAU,r=Math.sqrt(this.fxRandom())*.78;
      this.effects.push({type:'delayedExplosion',x:b.x+region.x+Math.cos(a)*region.rx*r,y:b.y+region.y+Math.sin(a)*region.ry*r,age:0,ttl:.06+i*.06,total:.06+i*.06,level:1,tick:0});
    }
    this.effects.push({type:'delayedExplosion',x:b.x,y:b.y,age:0,ttl:1.45,total:1.45,level:1,tick:0,final:true});
    this.audio.play('clear');this.audio.setIntensity(this.stageIndex,false);this.emit('clear');
  }

  loseLife(){
    const p=this.player;if(p.invul>0||this.settings.god||this.mode!=='playing')return;
    p.lives--;this.audio.play('death');this.shake=6;this.flash=.15;
    this.bullets=[];this.effects=[];this.impacts=[];this.shots=[];this.supports=[];this.supportState=null;this.bombTime=0;this.cancelCharge();
    // Clear attacks first: the player's blast must survive this state reset.
    this.explosion(p.x,p.y,22,true);
    if(p.lives<=0){this.mode='gameover';this.finish(false);return;}
    const oldPower=p.power;p.power=0;p.bombs=2;p.gauge=1;p.bombFlip=0;this.applyLocks();
    for(let i=0;i<Math.min(oldPower,3);i++)this.items.push({x:clamp(p.x+(i-1)*13,12,212),y:Math.max(130,p.y-50),type:'power',age:0,vx:(i-1)*18,vy:-15});
    p.x=112;p.y=270;p.invul=3;this.notify('READY','#a6e7ff');this.emit('life');
  }
  contactEnemy(e){
    if(e.type==='tank'||e.type==='boat'||this.player.invul>0||this.settings.god||this.mode!=='playing')return;
    this.player.power=Math.max(0,this.player.power-1);this.player.invul=.8;this.applyLocks();
    this.explosion(this.player.x,this.player.y-8,7);this.audio.play('hit');this.notify('POWER DOWN','#ffbe6d');
  }
  finish(win){
    this.audio.setPaused(true);this.charging=false;
    this.emit('result',{win,score:this.score,stage:this.stageIndex+1,loop:this.loop,kills:this.kills,time:this.totalTime,practice:this.practice});
  }
  impact(x,y,kind='hit',angle=0,color){
    if(this.impacts.length>=96)this.impacts.shift();
    const total=kind==='muzzle'?.09:kind==='cancel'?.22:kind==='debris'?.38:.15;
    this.impacts.push({x,y,kind,angle,color,age:0,ttl:total,total});
  }
  muzzle(x,y,angle){this.impact(x,y,'muzzle',angle);}
  explosion(x,y,size=10,big=false,grounded=false){
    const count=big?17:8;
    for(let i=0;i<count;i++){
      if(this.particles.length>=350)this.particles.shift();
      const a=this.fxRandom()*TAU,s=(15+this.fxRandom()*42)*(big?1.3:1),smoke=i%3===0,total=(smoke?.55:.22)+this.fxRandom()*.45;
      this.particles.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,age:0,ttl:total,total,size:1+this.fxRandom()*(big?5:3),smoke,grounded});
    }
    const total=big?.72:.46;
    this.effects.push({type:'explosion',x,y,age:0,ttl:total,total,size,level:1,tick:0,grounded});
  }

  update(dt){
    if(this.mode==='paused'||this.mode==='gameover'||this.mode==='victory')return;
    this.time+=dt;this.frame++;
    if(this.mode==='hangar'){this.scroll+=dt*18;return;}
    if(this.cheatsActive)this.setPractice();
    this.applyLocks();
    dt*=this.settings.speed;
    const scrollStep=dt*(this.boss?9:21);
    this.totalTime+=dt;this.scroll+=scrollStep;if(!this.settings.freezeSpawns)this.stageTime+=dt;
    this.flash=Math.max(0,this.flash-dt);this.shake=Math.max(0,this.shake-dt*15);this.intro=Math.max(0,this.intro-dt);
    this.superCooldown=Math.max(0,this.superCooldown-dt);
    const p=this.player;
    p.invul=Math.max(0,p.invul-dt);p.prevX=p.x;p.prevY=p.y;
    if(this.mode==='playing'){
      let dx=this.input.x,dy=this.input.y;const len=Math.hypot(dx,dy);if(len>1){dx/=len;dy/=len;}
      const speed=this.plane.speed*movementFactor(this)*(this.input.focus?.43:1);
      if(this.input.pointer&&len<.05){
        const tx=clamp(this.input.pointer.x,9,WIDTH-9),ty=clamp(this.input.pointer.y,36,HEIGHT-18);
        const distance=Math.hypot(tx-p.x,ty-p.y),step=Math.min(distance,speed*dt);
        dx=distance?(tx-p.x)/distance:0;dy=distance?(ty-p.y)/distance:0;
        p.x+=dx*step;p.y+=dy*step;
      }else{p.x=clamp(p.x+dx*speed*dt,9,WIDTH-9);p.y=clamp(p.y+dy*speed*dt,36,HEIGHT-18);}
      p.bank+=(dx-p.bank)*Math.min(1,dt*18);
      this.firePlayer(dt);
      if(!this.settings.freezeSpawns){
        if(this.stageTime<this.stage.duration){if(this.stageTime>=this.nextWave)this.spawnWave();}
        else if(!this.bossSpawned){
          if(this.warning===0){this.warning=2.8;this.audio.play('warning');this.emit('warning');}
          this.warning-=dt;if(this.warning<=0){this.warning=0;this.spawnBoss();}
        }
      }
      this.updateBoss(dt);
    }else if(this.mode==='clear'){
      this.clearTimer-=dt;p.invul=1;
      if(this.bossWreck){this.bossWreck.deathAge+=dt;this.bossWreck.age+=dt;if(this.bossWreck.deathAge>=1.5)this.bossWreck=null;}
      if(this.clearTimer<1.4)p.y-=70*dt;
      if(this.clearTimer<=0){
        if(this.stageIndex===7){if(this.loop===1){this.loop=2;this.startStage(0);this.notify('SECOND LOOP','#ffe45a');}else{this.mode='victory';this.finish(true);}}else this.startStage(this.stageIndex+1);
      }
    }

    for(const e of this.enemies){
      if(e.dead)continue;e.flash=Math.max(0,e.flash-dt);
      if(!this.settings.freezeEnemies){
        updateEnemyMotion(this,e,dt);
      }
      if(e.y>HEIGHT+28||e.x<-45||e.x>WIDTH+45)e.dead=true;
      if(e.y>0&&this.intersects(p.x,p.y,4,e))this.contactEnemy(e);
      if(this.mode==='gameover')return;
    }
    if(this.boss&&this.intersects(p.x,p.y,4,this.boss))this.contactEnemy(this.boss);
    if(this.mode==='gameover')return;

    const targets=this.boss?[...this.enemies,this.boss]:this.enemies;
    updateSupport(this,dt,targets);
    for(const s of [...this.shots]){
      if(s.ttl<=0)continue;
      s.age+=dt;s.ttl-=dt;
      if(updateWeaponShot(this,s,dt))continue;
      if(s.kind==='missile'||s.kind==='rocket'){
        s.exhaustClock=(s.exhaustClock||0)+dt;
        if(s.exhaustClock>=.05&&this.particles.length<300){
          s.exhaustClock%=.05;
          this.particles.push({x:s.x,y:s.y+4,vx:0,vy:18,age:0,ttl:.28,total:.28,size:s.superMissile?3:1.7,smoke:true,weapon:s.weapon||(s.superMissile?'p38':undefined),hot:!!s.superMissile});
        }
      }
      let first=null;
      if(this.mode==='playing')for(const e of targets){
        if(e.dead||e.y<=-10||(e===this.boss&&e.transition>0))continue;
        const point=this.sweepContact(s.prevX,s.prevY,s.x,s.y,s.r,e);
        if(point&&(!first||point.t<first.point.t))first={e,point};
      }
      if(first){
        const {e,point}=first;
        s.x=point.x;s.y=point.y;
        hitWeaponShot(this,s,e);
        this.impact(point.x,point.y,'hit',Math.atan2(s.vy,s.vx));
        this.audio.play('hit');
      }
    }
    for(const b of this.bullets){
      if(b.dead)continue;
      const swept=this.settings.freezeBullets?{...b,prevX:b.x,prevY:b.y}:b;
      if(!this.settings.freezeBullets){b.prevX=b.x;b.prevY=b.y;b.age+=dt;b.x+=b.vx*dt;b.y+=b.vy*dt;}
      if(supportIntercept(this,swept)||weaponIntercept(this,swept)){b.dead=true;this.impact(b.x,b.y,'cancel');continue;}
      // Relative swept collision catches fast bullets even at DEV 2x speed.
      if(this.sweptIntersects(swept.prevX-p.prevX,swept.prevY-p.prevY,b.x-p.x,b.y-p.y,b.r,{x:0,y:0,rx:1.7,ry:1.7})){
        this.loseLife();b.dead=true;
      }
      if(this.mode==='gameover')return;
    }
    this.updateEffects(dt,targets);
    if(this.mode==='gameover')return;
    for(const item of this.items){
      item.age+=dt;if(item.type==='power'&&item.vy<22)item.vy=Math.min(22,item.vy+24*dt);item.y+=item.vy*dt;item.x+=item.vx*dt;
      if(item.x<10||item.x>214)item.vx*=-1;
      if(Math.hypot(item.x-p.x,item.y-p.y)<15){
        item.dead=true;
        if(item.type==='power'){
          if(p.power<4){p.power++;this.notify('POWER UP','#ffe68a');}else this.addScore(2000);
          this.audio.play('power');
        }else if(item.type==='bomb'){
          if(p.bombs<9)p.bombs++;else this.addScore(2000);
          this.notify('BOMB +1','#9ff2aa');this.audio.play('power');
        }else{const goldValue=200+Math.round((Math.sin(item.age*5)+1)*.5)*300;this.addScore(goldValue);this.texts.push({text:String(goldValue),x:item.x,y:item.y,ttl:.75,color:'#ffe88b'});this.audio.play('coin');}
      }
    }
    for(const a of this.particles){a.age+=dt;a.ttl-=dt;a.x+=a.vx*dt;a.y+=a.vy*dt+(a.grounded?scrollStep:0);a.vx*=Math.pow(.98,dt*60);}
    for(const a of this.impacts){a.age+=dt;a.ttl-=dt;}
    for(const t of this.texts){t.ttl-=dt;if(!t.center)t.y-=15*dt;}
    this.enemies=this.enemies.filter(e=>!e.dead);this.shots=this.shots.filter(s=>s.ttl>0&&s.y>-30&&s.y<350&&s.x>-30&&s.x<254);
    this.bullets=this.bullets.filter(b=>!b.dead&&b.y>-30&&b.y<340&&b.x>-25&&b.x<249);
    this.items=this.items.filter(a=>!a.dead&&a.y<340);this.particles=this.particles.filter(a=>a.ttl>0);this.effects=this.effects.filter(a=>a.ttl>0);this.texts=this.texts.filter(a=>a.ttl>0);this.impacts=this.impacts.filter(a=>a.ttl>0);
  }

  updateEffects(dt,targets){
    // A snapshot prevents newly spawned effects from extending this pass.
    for(const e of [...this.effects]){
      if(!this.effects.includes(e))continue;
      if(e.type!=='laser'||!this.settings.freezeBullets){e.age+=dt;e.ttl-=dt;e.tick-=dt;}
      if(e.type==='delayedExplosion'){
        if(e.ttl<=0){
          this.explosion(e.x,e.y,e.final?48:17,true);
          if(e.final){this.flash=Math.max(this.flash,.2);this.shake=6;this.audio.play('bigExplode');}
        }
        continue;
      }
      if(e.type==='explosion'){if(e.grounded)e.y+=dt*(this.boss?9:21);continue;}
      if(e.type==='laser'){
        if(e.age>.9){
          supportLaserIntercept(this,e,dt);
          if(this.mode==='playing'&&Math.abs(this.player.x-e.x)<e.w/2+1.7&&this.player.y>e.y&&this.player.y<(e.blockY??HEIGHT))this.loseLife();
        }
        if(this.mode==='gameover')return;
        continue;
      }
      if(this.mode==='playing')updateSuperEffect(this,e,dt,targets);
    }
  }

  drawEffects(ctx,layer){
    for(const e of this.effects){
      if(e.type==='delayedExplosion')continue;
      if(e.type==='explosion'&&layer===1){
        drawExplosion(ctx,e);
      }else if(e.type==='laser'&&layer===1){
        const x=Math.round(e.x),y=Math.round(e.y),end=Math.round(e.blockY??HEIGHT),h=Math.max(0,end-y);
        if(e.age<.9){ctx.fillStyle=Math.floor(e.age*60)%12<6?'#ff6383':'#572e44';ctx.fillRect(x,y,1,HEIGHT-y);pixelText(ctx,'!',x,HEIGHT-26,'#ff8b8b',2,'center');}
        else{
          ctx.fillStyle='#760d35';ctx.fillRect(x-Math.ceil(e.w*.8),y,Math.ceil(e.w*1.6),h);
          ctx.fillStyle='#ed496b';ctx.fillRect(x-Math.ceil(e.w*.5),y,Math.ceil(e.w),h);
          ctx.fillStyle='#fff4ea';ctx.fillRect(x-Math.ceil(e.w*.22),y,Math.ceil(e.w*.44),h);
          for(let yy=y+Math.floor(e.age*120)%10;yy<end;yy+=10){ctx.fillStyle='#ffb4b2';ctx.fillRect(x-Math.ceil(e.w*.5)-1,yy,2,Math.min(4,end-yy));}
        }
      }else{drawSuperEffect(this,ctx,e,layer);}
    }
  }

  render(){
    const c=this.ctx,p=this.player,frame=this.visualFrame,time=this.drawTime;c.save();c.imageSmoothingEnabled=false;
    c.fillStyle='#102a26';c.fillRect(0,0,WIDTH,HEIGHT);
    if(this.shake>0)c.translate(Math.round(Math.sin(frame*2.3)*this.shake*.5),Math.round(Math.cos(frame*1.7)*this.shake*.4));
    this.art.background(c,this.stage.theme,this.scroll,time);
    if(this.mode==='hangar'){
      this.art.plane(c,this.selected,112,259,{scale:1.65,time,shadow:true,bank:Math.sin(time)*.1});c.restore();return;
    }
    for(const e of this.enemies)if(e.type==='tank'||e.type==='boat')this.art.enemy(c,e.type,e.x,e.y,{time:e.age,flash:e.flash>0?.65:0,turretAngle:e.turretAngle,turretRecoil:e.recoil});
    for(const item of this.items)this.drawItem(c,item);
    this.drawEffects(c,0);
    for(const s of this.shots){
      if(drawWeaponShot(this,c,s))continue;
      const angle=Math.atan2(s.vy,s.vx)+Math.PI/2;
      if(s.kind==='main')drawPixelSprite(c,`main:${this.selected}:${p.power>=3}`,cc=>drawMainShot(cc,this.selected,p.power),s.x,s.y,angle);
      else drawPixelSprite(c,`${s.kind}:${s.weapon||s.color||this.selected}:${frame%3}`,cc=>drawSecondaryShot(cc,s,frame),s.x,s.y,angle);
    }
    for(const e of this.enemies)if(e.type!=='tank'&&e.type!=='boat')this.art.enemy(c,e.type,e.x,e.y,{angle:e.angle||0,time:e.age,flash:e.flash>0?.65:0});
    if(this.boss){const b=this.boss;this.art.enemy(c,b.type,b.x,b.y,{phase:b.phase,angle:b.angle||0,time:b.age,flash:b.flash>0?.65:0,turrets:b.turrets,transition:b.transition||0});}
    if(this.bossWreck){const b=this.bossWreck;c.save();c.globalAlpha=Math.min(1,(1.5-b.deathAge)*5);this.art.enemy(c,b.type,b.x,b.y,{phase:1,time:b.age,turrets:b.turrets,wreck:true});c.restore();}
    if(p.lives>0&&!(p.invul>0&&frame%8<3)){
      c.save();
      if(p.bombFlip>0){const t=1-p.bombFlip/.65;this.art.plane(c,this.selected,p.x,p.y,{scale:.75,bank:p.bank,time,shadow:false,flip:t});}
      else this.art.plane(c,this.selected,p.x,p.y,{scale:.75,bank:p.bank,time,shadow:true});
      c.restore();
    }
    if(this.charging){
      const level=chargeLevel(this),ready=this.chargeTime+1e-8>=CHARGE_READY;
      drawCharge(c,p,{time,level,ready,progress:Math.min(1,this.chargeTime/CHARGE_READY),color:this.plane.color});
      pixelText(c,(ready?'LV.':'WAIT ')+Math.max(0,level),p.x,p.y+19,level>0?'#f6f9c4':'#ff8d8d',1,'center');
    }
    for(const a of this.particles)drawParticle(c,a);
    c.globalAlpha=1;
    this.drawEffects(c,1);
    for(const e of this.impacts)drawImpact(c,e);
    for(const b of this.bullets)drawEnemyBullet(c,b);
    drawSupport(this,c);
    if(this.settings.hitbox||this.input.focus){
      c.fillStyle='#062e38';c.fillRect(p.x-3,p.y-3,6,6);c.fillStyle='#b8ffff';c.fillRect(Math.round(p.x)-1,Math.round(p.y)-1,3,3);
    }
    if(this.settings.hitbox){
      c.strokeStyle='#78e8be';c.lineWidth=.6;
      for(const e of this.boss?[...this.enemies,this.boss]:this.enemies)for(const r of e.hitRegions||[{x:0,y:0,rx:e.rx,ry:e.ry}]){c.beginPath();c.ellipse(e.x+r.x,e.y+r.y,r.rx,r.ry,0,0,TAU);c.stroke();}
    }
    for(const t of this.texts){c.globalAlpha=Math.min(1,t.ttl*3);pixelText(c,t.text,t.x,t.y,t.color,1,t.center?'center':'left');}c.globalAlpha=1;
    if(this.flash>0){c.globalAlpha=Math.min(.6,this.flash*2);c.fillStyle='#fff5d6';c.fillRect(0,0,WIDTH,HEIGHT);c.globalAlpha=1;}
    c.restore();this.drawHUD(c);
    if(this.settings.crt){c.fillStyle='#00000024';for(let y=0;y<HEIGHT;y+=2)c.fillRect(0,y,WIDTH,1);}
  }

  drawItem(c,item){
    const x=Math.round(item.x),y=Math.round(item.y);
    if(item.type==='gold'){
      c.fillStyle='#362b13';c.fillRect(x-11,y-3,23,9);c.fillRect(x-9,y-5,19,11);
      c.fillStyle='#9c681e';c.fillRect(x-10,y,21,5);c.fillStyle='#ce9732';c.fillRect(x-10,y-2,21,4);
      c.fillStyle='#f6cf59';c.fillRect(x-9,y-4,19,7);c.fillStyle='#fff1a6';c.fillRect(x-8,y-4,17,1);c.fillRect(x-10,y-2,1,4);
      pixelText(c,'GOLD',x,y-3,'#9a6a25',1,'center');
      if(Math.sin(item.age*5)>.6){c.fillStyle='#fff8d8';c.fillRect(x+8,y-7,1,5);c.fillRect(x+6,y-5,5,1);}
    }else{
      const power=item.type==='power',letter=power?'P':'B';
      c.fillStyle='#111719';c.fillRect(x-12,y-4,22,9);c.fillRect(x-9,y-5,16,11);c.fillRect(x+10,y-2,3,5);
      c.fillStyle=power?'#9a6a2b':'#62706c';c.fillRect(x-11,y-3,20,7);c.fillRect(x+9,y-1,3,3);
      c.fillStyle=power?'#e5bd64':'#344141';c.fillRect(x-9,y-4,16,8);
      c.fillStyle=power?'#fff0b0':'#9ba6a0';c.fillRect(x-9,y-4,15,1);c.fillRect(x-11,y-3,2,2);
      c.fillStyle=power?'#694d2c':'#172729';c.fillRect(x-9,y+2,16,2);
      if(!power){c.fillStyle='#b1beb7';c.fillRect(x-13,y-5,3,3);c.fillRect(x-13,y+3,3,3);c.fillRect(x-14,y-2,3,5);}
      for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]])arcadeText(c,letter,x+dx,y-3+dy,'#eaf0d5',1,'center');
      arcadeText(c,letter,x,y-3,power?'#138b99':'#78b184',1,'center');
    }
  }
  drawHUD(c){
    const p=this.player,frame=this.visualFrame;
    // Scores sit directly on the playfield, as on the arcade board.
    arcadeText(c,'1P:',4,4,'#fff33f');
    arcadeText(c,String(this.score).padStart(7,'0'),26,4);
    arcadeText(c,this.loop+'-'+(this.stageIndex+1),112,5,'#ffffff',1,'center');
    pixelText(c,'HI',220,3,'#ffec53',1,'right');
    arcadeText(c,String(Math.max(this.best,this.practice?0:this.score)).padStart(7,'0'),220,11,'#ffffff',1,'right');
    for(let i=0;i<Math.max(0,p.lives-1);i++)this.art.plane(c,this.selected,8+i*11,20,{scale:.28,shadow:false,time:0});
    if(this.practice)pixelText(c,'PRACTICE',220,23,'#ffd344',1,'right');

    // Continuous 3-level comb gauge, green through yellow to red.
    const gx=5,gy=310,ticks=42,filled=Math.floor(clamp(p.gauge/3,0,1)*ticks);
    c.fillStyle='#050609bb';c.fillRect(gx-2,gy-4,88,14);
    arcadeText(c,'LV.'+Math.floor(p.gauge),gx,298,'#ffffff');
    for(let i=0;i<ticks;i++){
      const h=i<13?6:i<26?8:10;
      c.fillStyle=i<filled?(i<13?'#1bff14':i<26?'#fff41c':'#ff1607'):'#333832';
      c.fillRect(gx+i*2,gy+10-h,1,h-1);
    }
    drawBombIcon(c,104,311);
    arcadeText(c,String(p.bombs),112,309);
    if(this.settings.unlimitedBombs)pixelText(c,'INF',125,312,'#fff343');

    // Extra boss diagnostics belong to the explicit hitbox view.
    if(this.boss&&this.settings.hitbox){
      c.fillStyle='#020308';c.fillRect(14,33,196,4);c.fillStyle='#ff421d';c.fillRect(15,34,Math.round(194*clamp(this.boss.hp/this.boss.maxHp,0,1)),2);
      pixelText(c,this.stage.boss,112,41,'#ffffff',1,'center');
    }
    if(this.intro>0){
      arcadeText(c,'STAGE '+this.loop+'-'+(this.stageIndex+1),112,128,'#ffffff',2,'center');
      arcadeText(c,this.stage.name,112,152,'#ffdc4d',1,'center');
    }
    if(this.warning>0){
      c.fillStyle='#060509aa';c.fillRect(0,115,WIDTH,51);
      for(let x=-14;x<WIDTH;x+=14){c.fillStyle='#e91c0e';c.fillRect(x+frame%14,115,8,2);c.fillRect(x-frame%14,164,8,2);}
      if(frame%32<24)arcadeText(c,'WARNING',112,127,'#ff2813',3,'center');
      pixelText(c,'LARGE ENEMY APPROACHING',112,154,'#ffff8a',1,'center');
    }
    if(this.mode==='clear'&&this.clearTimer<3.1){
      arcadeText(c,'STAGE CLEAR',112,130,'#fff54d',2,'center');
      arcadeText(c,'BONUS '+this.clearBonus,112,155,'#ffffff',1,'center');
      pixelText(c,this.stageIndex===7&&this.loop===1?'SECOND LOOP NEXT':'MISSION COMPLETE',112,172,'#8cffff',1,'center');
    }
  }

  snapshot(){return {loop:this.loop,stageId:this.stageId,stageOrder:[...this.stageOrder],chargeReady:this.charging&&this.chargeTime+1e-8>=CHARGE_READY&&chargeLevel(this)>0,chargeLevel:chargeLevel(this),chargeProgress:this.charging?Math.min(1,this.chargeTime/CHARGE_READY):0,bossAction:this.boss?.motionState||'',supportCount:this.supports.filter(a=>!a.dead).length,mode:this.mode,previousMode:this.previousMode,plane:this.selected,difficulty:this.difficulty,stage:this.stageIndex+1,stageName:this.stage.ko,stageTime:this.stageTime,score:this.score,lives:this.player.lives,bombs:this.player.bombs,power:this.player.power,gauge:this.player.gauge,bullets:this.bullets.length,playerShots:this.shots.length,particles:this.particles.length,effects:this.effects.length,impacts:this.impacts.length,visualFrame:this.visualFrame,fxRandomState:this.fxSeed>>>0,items:this.items.length,enemies:this.enemies.length+(this.boss?1:0),bossHP:this.boss?Math.ceil(this.boss.hp):null,bossMaxHP:this.boss?Math.ceil(this.boss.maxHp):null,bossPhase:this.boss?this.boss.phase:null,frame:this.frame,initialSeed:this.initialSeed,randomState:this.seed>>>0,practice:this.practice,seconds:this.totalTime};}
}
