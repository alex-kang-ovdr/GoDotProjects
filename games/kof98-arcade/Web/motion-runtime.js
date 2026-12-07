// AIR timelines are source data: retain each cel's hold, axis, and collision boxes.
// Hand-audited motion plans and the bounded source-controller adapter share these
// timelines; the surrounding game remains a JavaScript reconstruction.
import {createMotionPlan,PROJECTILE_EVENTS} from './motion-adapters.js';
import {CHARACTER_STATES,CHARACTER_PHYSICS,selectCharacterState} from './character-states.js';
import {selectHitReaction} from './hit-reactions.js';
import {getCombat,hasSourceCombat,resolveSourceCommand,sourceMoveDefinition,configureSourceAttack,advanceSourceAttack,sourceSelection,sourceHitEvent,sourceContact} from './source-combat.js';
export const FALLBACK_MAP = {
  states:{idle:0,walk:20,walkBack:21,run:100,crouch:11,jump:50,jumpForward:51,jumpBack:52,backstep:105,roll:700,block:150,blockCrouch:151,blockAir:152,hit:5000,hitCrouch:5020,airHit:5050,down:5110,ko:5110,win:180,max:730},
  normals:{lp:{far:200,close:205,crouch:400,air:600},hp:{far:210,close:215,crouch:410,air:610},lk:{far:230,close:235,crouch:430,air:630},hk:{far:240,close:245,crouch:440,air:640}},
  moves:{},projectile:1005,hitSpark:6000,guardSpark:6010
};
const finiteTick=t=>Math.max(0,Math.floor(Number(t)||0));
// Source CNS velocity phases are independent of the attack's collision span.
const RUSH_PHASES={
  'terry.burnKnuckle':{start:14,end:24,speed:15},
  'ryo.hienShippukyaku':{start:7,end:29,speed:8},
  'leona.grandSaber':{start:10,end:26,speed:16},
  'kyo.kototsuki':{start:6,end:23,speed:17}
};
export function timelineDuration(action){return (action?.frames||[]).reduce((n,f)=>n+(f.t<0?Infinity:Math.max(0,f.t)),0);}
export function sampleAction(action,tick,loop=false){
  if(!action?.frames?.length)return null;
  const frames=action.frames;let time=finiteTick(tick),start=0;
  const total=timelineDuration(action),tailIndex=Math.min(frames.length-1,Math.max(0,action.loop||0));
  const prefix=frames.slice(0,tailIndex).reduce((n,f)=>n+Math.max(0,f.t),0);
  if(loop&&total>0&&time>=total&&!frames.some(f=>f.t<0))time=prefix+(time-prefix)%Math.max(1,total-prefix);
  for(let i=0;i<frames.length;i++){
    const f=frames[i],hold=f.t;
    if(hold<0||i===frames.length-1||time<start+hold)return {frame:f,index:i,elapsed:time-start,hold,at:start,total};
    start+=Math.max(0,hold);
  }
  return null;
}
export function sourceAttackTiming(action,gate={}){
  if(!action?.frames?.length)return null;
  let time=0,first=null,last=0;const intervals=[];
  for(const f of action.frames){
    if(f.t<0)return null; // A CNS state transition controls a negative hold.
    const len=Math.max(0,f.t),start=Math.max(time+1,gate.collisionFrom??1),end=Math.min(time+len+1,gate.collisionUntil??Infinity);
    if(f.hitboxes?.length&&start<end){
      if(first===null)first=start-1;
      if(intervals.at(-1)?.end===start)intervals.at(-1).end=end;else intervals.push({start,end});
      last=end-1;
    }
    time+=len;
  }
  if(first===null||time<=0)return null;
  return {startup:first+1,active:Math.max(1,last-first),recovery:Math.max(0,time-last),total:time,intervals};
}
function union(boxes){
  if(!boxes?.length)return null;
  const x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y));
  return {x,y,w:Math.max(...boxes.map(b=>b.x+b.w))-x,h:Math.max(...boxes.map(b=>b.y+b.h))-y};
}

export class MotionSource {
  constructor(data={},maps={}){this.data=data;this.maps=maps;}
  map(id){
    const profile=getCombat(this,id);
    if(profile?.strict)return {states:Object.fromEntries(Object.entries(profile.states||{}).map(([k,v])=>[k,v.action])),normals:profile.normals||{},moves:profile.actionMap||{},...profile.commonFx};
    const m=this.maps[id]||{};return {...FALLBACK_MAP,...m,states:{...FALLBACK_MAP.states,...m.states},normals:{...FALLBACK_MAP.normals,...m.normals},moves:m.moves||{}};
  }
  getAction(id,key){return this.data[id]?.actions?.[String(key)]||null;}
  available(id,key){const a=this.getAction(id,key);return !!a&&a.frames.some(f=>this.data[id].sprites[f.sprite]);}
  stateProfile(id,state){return getCombat(this,id)?.states?.[state]??CHARACTER_STATES[id]?.[state];}
  physics(id){return getCombat(this,id)?.physics??(this.data[id]?CHARACTER_PHYSICS[id]:undefined);}
  commandAttack(arena,player,button){return resolveSourceCommand(arena,player,button,this);}
  moveDefinition(f,attack,button,variant){return sourceMoveDefinition(this,f,attack,button,variant);}
  contact(f,target,move,hit,blocked){sourceContact(f,target,move,hit,blocked,this);}
  reaction(id,hit){return this.data[id]?selectHitReaction(id,hit):null;}
  choose(f){
    const m=this.map(f.id),a=this.data[f.id];if(!a)return null;
    if(f.boundPose&&f.state==='hit'){
      const pose=f.boundPose,sourceId=pose.source==='target'?f.id:pose.source;
      const key=this.getAction(sourceId,pose.action)?pose.action:pose.fallbackAction;
      const action=this.getAction(sourceId,key),sample=sampleAction(action,pose.tick||0,false);
      // ChangeAnim2 borrows the captor's AIR, while every pixel and axis still
      // belongs to the captured fighter's own SFF (required get-hit sprites).
      if(sample&&a.sprites[sample.frame.sprite])return {...sample,action,key,sprite:a.sprites[sample.frame.sprite],loop:false,poseSource:sourceId};
    }
    let key,loop=false,tick=f.stateFrame||0,startFrame=0;
    if(f.state==='attack'){
      if(f.move?.sourceProgram){
        const selected=sourceSelection(f);if(!selected)return null;
        const action=this.getAction(f.id,selected.key),sample=sampleAction(action,selected.tick,selected.loop);
        return sample?{...sample,action,key:selected.key,sprite:a.sprites?.[sample.frame.sprite],loop:selected.loop}:null;
      }
      const variant=this.normalVariant(f,m);
      key=f.motionAction??f.move?.sourceVariant?.action??m.moves?.[f.moveKey]??m.moves?.[f.attack]??m.normals[f.attack]?.[variant];
      if(key&&typeof key==='object'&&!Array.isArray(key))key=key[variant]??key.action;
      if(key===undefined&&!hasSourceCombat(this,f.id))key=m.normals.hp?.far;
      tick=Math.max(0,(f.stateFrame||0)-1);
    }else{
      const selected=selectCharacterState(f,this);
      if(selected){({key,loop,tick}=selected);startFrame=selected.startFrame||0;}
      else{
      loop=['idle','walk','crouch','win'].includes(f.state);
      tick=f.state==='idle'?(f.animationTick??f.animTick??f.stateFrame??0):f.stateFrame||0;
      if(f.state==='walk')key=m.states[f.running?'run':f.walkBack?'walkBack':'walk'];
      else if(f.state==='jump')key=m.states[f.vx*f.facing>.2?'jumpForward':f.vx*f.facing<-.2?'jumpBack':'jump'];
      else if(f.state==='roll')key=m.states[f.rollDir*f.facing<0?'rollBack':'roll'];
      else if(f.state==='block')key=m.states[f.y>0?'blockAir':f.crouching?'blockCrouch':'block'];
      else if(f.state==='hit')key=m.states[f.y>0||f.knockdown?'airHit':f.crouching?'hitCrouch':'hit'];
      else if(f.state==='ko')key=m.states[f.y>0?'airHit':'ko'];
      else key=m.states[f.state]??0;
      }
    }
    if(f.state==='attack'&&f.motionPlan){
      const phase=f.motionPlan.segments[f.motionPhase||0];key=phase.action;tick=(phase.startTick||0)+Math.max(0,(f.stateFrame||0)-(f.motionPhaseStart||0)-1);loop=!!phase.loop;
    }else if(Array.isArray(key)){
      const list=key.filter(k=>this.available(f.id,k));
      let at=0,keyFound=list.at(-1);
      for(let k=0;k<list.length;k++){
        const dur=timelineDuration(this.getAction(f.id,list[k]));
        if(tick<at+dur||k===list.length-1){keyFound=list[k];tick-=at;break;}at+=dur;
      }key=keyFound;
    }
    if(!this.available(f.id,key)){
      if(hasSourceCombat(this,f.id))return null;
      const candidates=f.state==='attack'?[200,210,0]:f.state==='ko'?[5110,5120,5050,0]:f.state==='hit'?[5000,5010,0]:[key,0];key=candidates.find(k=>this.available(f.id,k));
    }
    const action=this.getAction(f.id,key),sample=sampleAction(startFrame?{...action,frames:action.frames.slice(startFrame),loop:0}:action,tick,loop);
    return sample?{...sample,index:sample.index+startFrame,action,key,sprite:a.sprites[sample.frame.sprite],loop}:null;
  }
  configureAttack(f){
    f.motionAction=null;f.sourceTiming=false;f.sourceCollision=false;f.sourceIntervals=null;f.motionPlan=null;f.motionPhase=0;f.motionPhaseStart=0;f.motionEntered=false;f.motionDone=false;f.motionFrozen=false;f.motionReleasePhase=null;
    if(f.move.sourceDefinition&&!f.move.guardCancel){configureSourceAttack(f,f.move.sourceDefinition,this);return;}
    const map=this.map(f.id),variant=this.normalVariant(f,map);
    const sourceVariant=f.move.sourceVariant||{};
    let key=sourceVariant.action??map.moves?.[f.moveKey]??map.moves?.[f.attack]??map.normals[f.attack]?.[variant];
    if(key&&typeof key==='object'&&!Array.isArray(key))key=key[variant]??key.action;
    if(key!==undefined)f.motionAction=key;
    if(f.move.guardCancel)return;
    const rush=RUSH_PHASES[f.moveKey];if(rush&&!f.move.sourceMotion){f.move.rushStart=sourceVariant.move?.rushStart??rush.start;f.move.rushEnd=sourceVariant.move?.rushEnd??rush.end;f.move.rushSpeed=sourceVariant.move?.rushSpeed??rush.speed;}
    const projectile=sourceVariant.projectileEvent??PROJECTILE_EVENTS[f.moveKey];
    if(projectile&&f.move.projectile){
      f.move.projectileTick=projectile.tick;f.move.projectileOffsetX=projectile.x;f.move.projectileOffsetY=projectile.y;
    }
    const plan=createMotionPlan(f);
    if(plan){f.motionPlan=plan;f.move.motionDriven=true;f.move.visualTimingSource='source-cns-adapter';return;}
    const list=(Array.isArray(key)?key:[key]).map(k=>this.getAction(f.id,k)).filter(Boolean);
    const action={frames:list.flatMap(a=>a.frames)},duration=timelineDuration(action);
    if(['lp','lk','hp','hk','blowback'].includes(f.attack)&&['air','airForward'].includes(variant)&&action.frames.some(frame=>frame.t<0)){
      f.sourceCollision=true;f.move.untilLand=true;f.move.visualTimingSource='source-air';
    }
    if(Number.isFinite(duration)&&duration>0&&f.attack!=='throw'){
      f.move.recovery=Math.max(f.move.recovery,duration+1-f.move.startup-f.move.active);
      f.move.visualDuration=duration;f.move.visualTimingSource='source-air';
    }
    const simple=(['lp','lk','hp','hk','blowback','special','specialBack','upper'].includes(f.attack)||['kyo.mushiki','ryo.tenchiHaouken'].includes(f.moveKey))&&!f.move.projectile&&f.moveKey!=='kyo.kototsuki';
    if(!simple)return;
    const timing=sourceAttackTiming(action,sourceVariant);
    if(!timing)return;
    f.move={...f.move,startup:timing.startup,active:timing.active,recovery:timing.recovery,timingSource:'source-air'};
    f.sourceTiming=true;f.sourceIntervals=timing.intervals;
  }
  advance(f,arena){
    if(f.state==='attack'&&f.move?.sourceProgram){advanceSourceAttack(f,arena,this);return;}
    if(f.state!=='attack'||!f.motionPlan||f.motionDone)return;
    const phases=f.motionPlan.segments;
    let phase=phases[f.motionPhase],tick=Math.max(0,f.stateFrame-f.motionPhaseStart-1);
    if(f.motionEntered){
      let next=null;
      const allowed=tick>=(phase.minTicks||0);
      const landed=f.hitLanded??f.hitConfirmed;
      if(allowed&&phase.nextOnHit!==undefined&&landed)next=phase.nextOnHit;
      else if(allowed&&phase.nextOnGuard!==undefined&&f.guardConfirmed)next=phase.nextOnGuard;
      else if(allowed&&phase.nextOnNear&&arena?.fighters?.[1-f.side]&&Math.abs(arena.fighters[1-f.side].x-f.x)/2<phase.nextOnNear.distance)next=phase.nextOnNear.next;
      else if(allowed&&phase.duration==='contact'){
        if(landed)next=phase.nextOnHit??f.motionPhase+1;
        else if(f.y<=0&&tick>0)next=phase.nextOnLand??f.motionPhase+1;
      }else if(allowed&&phase.duration==='apex'&&f.vy<=0)next=f.motionPhase+1;
      else if(allowed&&phase.duration==='land'&&f.y<=0&&tick>0)next=f.motionPhase+1;
      else if(typeof phase.duration==='number'&&tick>=phase.duration)next=phase.next??f.motionPhase+1;
      if(next!==null){
        if(next<0||next>=phases.length){f.motionDone=true;f.motionFrozen=false;return;}
        f.motionPhase=next;f.motionPhaseStart=f.stateFrame-1;f.motionEntered=false;phase=phases[next];tick=0;
      }
    }
    if(!f.motionEntered){
      const enter=phase.enter||{};f.motionFrozen=!!enter.freeze;
      if(enter.resetContact){f.hitConfirmed=false;f.hitLanded=false;f.guardConfirmed=false;}
      if(enter.x!==undefined)f.x=Math.max(44,Math.min(596,f.x+enter.x*f.facing));
      if(enter.vx!==undefined)f.vx=enter.vx*f.facing;
      if(enter.vy!==undefined){f.vy=enter.vy;if(f.vy>0)f.y=Math.max(.1,f.y);}
      f.move.gravity=enter.gravity??.66;
      if(enter.ground){f.y=0;f.vy=0;}
      if(enter.freeze){f.vx=0;f.vy=0;}
      f.motionEntered=true;
    }
  }
  normalVariant(f,map=this.map(f.id)){
    const variant=f.normalVariant||(f.airAttack||f.y>0?'air':f.crouching?'crouch':'far');
    return variant==='air'&&Math.abs(f.vx||0)>.2&&map.normals[f.attack]?.airForward!==undefined?'airForward':variant;
  }
  boxes(f,type){
    const chosen=this.choose(f);if(!chosen)return undefined;
    const boxes=chosen.frame[type==='hit'?'hitboxes':'hurtboxes'];
    if(!boxes)return undefined;
    const scale=2,face=f.facing===-1?-1:1,flip=chosen.frame.flip||'';
    return boxes.map(([x1,y1,x2,y2])=>{
      [x1,x2]=[Math.min(x1,x2),Math.max(x1,x2)];[y1,y2]=[Math.min(y1,y2),Math.max(y1,y2)];
      if(flip.includes('H'))[x1,x2]=[-x2,-x1];
      if(flip.includes('V'))[y1,y2]=[-y2,-y1];
      const left=face===1?x1:-x2,right=face===1?x2:-x1;
      return {x:f.x+left*scale,y:f.y-y2*scale,w:Math.max(1,(right-left)*scale),h:Math.max(1,(y2-y1)*scale)};
    });
  }
  hitboxes(f){
    if(f.state==='attack'&&f.move?.sourceProgram)return sourceHitEvent(f)?this.boxes(f,'hit')??[]:[];
    const gate=f.move?.sourceVariant;
    if(f.state==='attack'&&gate&&(gate.collisionFrom!==undefined||gate.collisionUntil!==undefined)){
      const s=this.choose(f),tick=s?s.at+s.elapsed+1:f.stateFrame;
      if(tick<(gate.collisionFrom??1)||tick>=(gate.collisionUntil??Infinity))return [];
    }
    if(f.state==='attack'&&f.sourceCollision)return this.boxes(f,'hit');
    if(f.state==='attack'&&f.motionPlan){
      const phase=f.motionPlan.segments[f.motionPhase];
      return phase.hit?this.boxes(f,'hit'):[];
    }
    if(!f.sourceTiming||f.state!=='attack')return undefined;
    if(f.stateFrame<f.move.startup||f.stateFrame>=f.move.startup+f.move.active)return [];
    return this.boxes(f,'hit');
  }
  hitEvent(f){
    if(f.state!=='attack'||!f.move)return null;
    if(f.move.sourceProgram)return sourceHitEvent(f);
    const phase=f.motionPlan?.segments[f.motionPhase||0];
    const sample=this.choose(f);if(!sample)return undefined;
    const tick=sample.at+sample.elapsed+1;
    const events=phase?.events??f.move.sourceVariant?.hitEvents;
    if(events){
      const event=events.find(e=>tick>=e.tick&&tick<e.tick+(e.duration||1));
      return event?{id:`${f.motionPhase||0}:${event.id??event.tick}`,event:event.id,move:event.move,targetOnly:event.targetOnly}:null;
    }
    if(!f.move.multihit)return undefined;
    if(!f.sourceTiming&&!phase?.hit)return phase?null:undefined;
    const timing=sourceAttackTiming(sample.action);
    if(!timing)return undefined;
    const index=timing.intervals.findIndex(i=>tick>=i.start&&tick<i.end);
    return index<0?null:{id:`${f.motionPhase||0}:${sample.key}:${index}`};
  }
  hurtboxes(f){return this.boxes(f,'hurt');}
  hitbox(f){const b=this.hitboxes(f);return b===undefined?undefined:union(b);}
  hurtbox(f){const b=this.hurtboxes(f);return b===undefined?undefined:union(b);}
  describe(f){const s=this.choose(f);return s?{action:s.key,frame:s.index+1,frames:s.action.frames.length,hold:s.hold,sprite:s.frame.sprite,sourceTiming:!!(f.sourceTiming||f.sourceCollision)}:null;}
}
