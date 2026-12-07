import {MOTIONS,sampleMotion,getHandAnchor} from './motions.js';
import {FX_CLIPS,sampleFx} from './pixel-fx.js';
import {FX_RULES} from './engine.js';
import {characterProfile,drawCharacterPortrait} from './characters.js';
const PHASE={idle:'대기',walk:'걷기',run:'달리기',dash:'대시',crouch:'준비',push:'도약 준비',launch:'도약',rise:'상승',apex:'정점',fall:'하강',landing:'착지',charge:'차지',windup:'준비',release:'릴리스',recovery:'후딜레이',reach:'손 뻗기',grab:'줍기',active:'판정',secure:'확보',impact:'충격',recoil:'밀림',down:'다운',out:'아웃',entry:'진입',flash:'섬광',burst:'확산',fade:'소멸',settle:'잔여',ready:'준비 완료',hold:'유지',spin:'회전',travel:'비행',swish:'스윙',follow:'잔상',clear:'소멸',clamp:'포착',contact:'접촉',split:'분산',scatter:'흩어짐',deflect:'튕김',stars:'별',spread:'퍼짐',white:'백색'};
const BALLS={normal:'일반 공',dash:'달리기 슛',jump:'점프 슛',fire:'통키 불꽃탄',special:'일반 특수탄',formation:'포메이션 슛',counter:'불꽃탄 반격',white:'흰 공 타이밍'};
const BALL_CLIPS=Object.fromEntries(Object.keys(BALLS).map(kind=>{const count=['white','special'].includes(kind)?1:['dash','fire','counter'].includes(kind)?2:4;return[kind,{totalTicks:count*2,loop:true,frames:Array.from({length:count},(_,frame)=>({frame,ticks:2,phase:kind==='white'?'white':'spin'}))}];}));
const EFFECT_POSE={launch:'throw',pass:'pass',catch:'catchHold',receive:'catchHold',hit:'hurt',guard:'catch',ko:'down',jump:'jumpStart',land:'land',dash:'dash',charge:'charge',counter:'catchHold',entry:'entry'};
export class MotionInspector{
 constructor({game,renderer,root}){
  this.game=game;this.renderer=renderer;this.root=root;this.mode='live';this.tick=0;this.playing=false;this.accumulator=0;this.select=root.querySelector('#motion-pose');this.range=root.querySelector('#motion-tick');this.canvas=root.querySelector('#motion-preview');
  this.characterSelect=root.querySelector('#motion-character');this.facingSelect=root.querySelector('#motion-facing');
  for(const team of[0,1]){const group=document.createElement('optgroup');group.label=team?'태백 팀':'통키 팀';for(const p of game.state.players.filter(p=>p.team===team)){const option=document.createElement('option'),profile=characterProfile(p.team,p.kind);option.value=p.id;option.textContent=profile.label||profile.name;option.title=profile.sourceName||profile.name;group.append(option);}this.characterSelect.append(group);}
  this.characterSelect.addEventListener('change',()=>this.refresh());this.facingSelect.addEventListener('change',()=>{this.detach();this.playing=false;this.refresh();});
  for(const [label,entries] of [['공중 모션',[['air:throw','공중 투구'],['air:pass','공중 패스']]],['공 · 슛',Object.entries(BALLS).map(([key,label])=>['ball:'+key,label])],['발생 효과',Object.entries(FX_CLIPS).map(([key,clip])=>['fx:'+key,clip.label])]]){
   const group=document.createElement('optgroup');group.label=label;for(const [value,label]of entries){const option=document.createElement('option');option.value=value;option.textContent=label;group.append(option);}this.select.append(group);
  }
  this.select.addEventListener('change',()=>{this.mode=this.select.value;this.tick=0;this.accumulator=0;this.playing=false;this.refresh();});
  this.range.addEventListener('input',()=>{this.detach();this.tick=Number(this.range.value);this.playing=false;this.refresh();});
  root.querySelector('#motion-play').addEventListener('click',()=>{this.detach();this.playing=!this.playing;this.refresh();});
  root.querySelector('#motion-prev').addEventListener('click',()=>this.step(-1));root.querySelector('#motion-next').addEventListener('click',()=>this.step(1));root.querySelector('#motion-anchor').addEventListener('change',()=>this.refresh());this.refresh();
 }
 clip(){return this.mode.startsWith('fx:')?FX_CLIPS[this.mode.slice(3)]:this.mode.startsWith('ball:')?BALL_CLIPS[this.mode.slice(5)]:MOTIONS[this.mode.startsWith('air:')?this.mode.slice(4):this.mode]||MOTIONS.idle;}
 sourcePlayer(){return this.game.player(this.characterSelect.value)||this.game.selected();}
 detach(){if(this.mode==='live'){const p=this.sourcePlayer();this.mode=p?.pose||'idle';this.select.value=this.mode;this.tick=p?.motionTick||0;}}
 step(delta){this.detach();this.tick=Math.max(0,Math.min(this.clip().totalTicks-1,this.tick+delta));this.playing=false;this.refresh();}
 advance(dt){if(this.playing){this.accumulator+=dt*60*this.game.options.speed;const n=Math.floor(this.accumulator);this.accumulator-=n;this.tick=(this.tick+n)%this.clip().totalTicks;}this.refresh();}
 refresh(){
  const selected=this.sourcePlayer();if(!selected)return;const profile=characterProfile(selected.team,selected.kind);
  const live=this.mode==='live',isEffect=this.mode.startsWith('fx:'),isBall=this.mode.startsWith('ball:'),isAir=this.mode.startsWith('air:'),type=this.mode.split(':')[1],pose=live?selected.pose:isEffect?EFFECT_POSE[type]||'idle':isBall?'idle':isAir?type:this.mode;
  const clip=live?MOTIONS[pose]||MOTIONS.idle:this.clip(),tick=live?selected.motionTick||0:this.tick;
  const sample=isEffect?sampleFx(type,tick):isBall?{localTick:tick%clip.totalTicks,frame:Math.floor(tick%clip.totalTicks/2),phase:type==='white'?'ready':'spin'}:sampleMotion(pose,tick);
  this.range.max=String(clip.totalTicks-1);this.range.value=String(sample.localTick);this.root.querySelector('#motion-play').textContent=this.playing?'정지':'재생';
  const label=isEffect?FX_CLIPS[type].label+' · '+(PHASE[sample.phase]||sample.phase):isBall?BALLS[type]:PHASE[sample.phase]||sample.phase;
  this.root.querySelector('#motion-readout').textContent=(profile.label||profile.name)+' · '+sample.localTick+' / '+(clip.totalTicks-1)+' f · '+label+' · 그림 '+(sample.frame+1)+(Number.isFinite(clip.releaseTick)?' · 릴리스 '+clip.releaseTick+'f':'')+(Number.isFinite(clip.activeFrom)?' · 판정 '+clip.activeFrom+'–'+clip.activeTo+'f':'');
  const timeline=this.root.querySelector('#motion-timeline'),key=live?pose:this.mode;
  if(timeline.dataset.pose!==key){timeline.replaceChildren();for(const f of clip.frames){const span=document.createElement('span');span.style.flex=String(f.ticks);span.className='motion-segment '+f.phase;span.title=(PHASE[f.phase]||f.phase)+' · '+f.ticks+'f';timeline.append(span);}timeline.dataset.pose=key;}
  timeline.style.setProperty('--motion-progress',(sample.localTick+.5)/clip.totalTicks*100+'%');
  const c=this.canvas.getContext('2d');c.imageSmoothingEnabled=false;c.fillStyle='#d86c48';c.fillRect(0,0,320,88);c.fillStyle='#f8fcd8';c.fillRect(0,75,320,1);
  drawCharacterPortrait(c,selected.team,selected.kind,24,28);
  const facing=!live&&[-1,1].includes(Number(this.facingSelect.value))?Number(this.facingSelect.value):selected.facing;
  if(isBall){
   const b={x:160,y:74,z:28,vx:300*facing,vy:0,mode:type==='white'?'held':'shot',holder:type==='white'?selected.id:null,special:['fire','special','formation','counter'].includes(type),shotKind:type,attackType:type==='counter'?'fire':type,flash:type==='white',fxFrame:tick,age:tick/60,trail:[]};
   this.renderer.shadow(c,160,74,true);this.renderer.ball(c,b,0);if(type==='white')this.renderer.fx.drawHeldAura(c,{...selected,whiteReadyKind:'charge'},b,0);if(this.root.querySelector('#motion-anchor').checked)this.anchor(c,160,46,160,74);return;
  }
  const motionTick=isEffect?Math.min(tick+(type==='launch'?7:type==='pass'?5:0),MOTIONS[pose].totalTicks-1):tick,motion=sampleMotion(pose,motionTick);
  const p={...selected,facing,pose,motionTick,motionFrame:motion.frame,motionPhase:motion.phase,alive:pose!=='down',x:160,y:74,z:live?selected.z:isAir?16:0,impactFlashFrames:live?selected.impactFlashFrames:isEffect&&['hit','ko'].includes(type)?Math.max(0,FX_RULES.impactFlashFrames-tick):0};
  const a=getHandAnchor(p),handX=160+a.x*p.facing,handY=74-p.z+a.y;
  this.renderer.shadow(c,160,74);
  const handEffect=['launch','pass','catch','receive','charge','counter'].includes(type);
  const e=isEffect?{id:0,type,x:handEffect?handX:160,y:74,z:FX_CLIPS[type].layer==='ground'||['ko','result'].includes(type)?0:handEffect?-a.y:20,ageFrame:tick,ttlFrames:clip.totalTicks,dir:p.facing,team:p.team,power:25,shotKind:'normal'}:null;
  if(e&&FX_CLIPS[type].layer==='ground')this.renderer.effect(c,e,0);
  const liveEffects=live?(this.game.state.effects||[]).filter(e=>e.playerId===selected.id).map(e=>({...e,x:e.x-selected.x+160,y:e.y-selected.y+74})):[];
  for(const effect of liveEffects)if(FX_CLIPS[effect.type]?.layer==='ground')this.renderer.effect(c,effect,0);
  this.renderer.sprites.draw(c,p,0,160,74);
  if(live&&this.game.state.ball.holder===selected.id){const ball={...this.game.state.ball,x:handX,y:74,z:p.z-a.y};this.renderer.ball(c,ball,0);this.renderer.fx.drawHeldAura(c,p,ball,0);}
  if(isEffect&&['charge','counter'].includes(type)){const ball={x:handX,y:74,z:-a.y,holder:p.id,mode:'held'};this.renderer.ball(c,ball,0);this.renderer.fx.drawHeldAura(c,{...p,whiteReadyKind:type},ball,0);}
  if(e&&FX_CLIPS[type].layer!=='ground')this.renderer.effect(c,e,0);
  for(const effect of liveEffects)if(FX_CLIPS[effect.type]?.layer!=='ground')this.renderer.effect(c,effect,0);
  if(this.root.querySelector('#motion-anchor').checked)this.anchor(c,handX,handY,160,74);
 }
 anchor(c,x,y,groundX,groundY){x=Math.round(x);y=Math.round(y);c.fillStyle='#68fcf8';c.fillRect(x-3,y,7,1);c.fillRect(x,y-3,1,7);c.fillStyle='#f8fc00';c.fillRect(groundX-2,groundY-1,5,1);c.fillRect(groundX,groundY-3,1,5);}
}
