import {PROJECTILE_FX} from './fx-manifest.js';
import {sampleAction,timelineDuration} from './motion-runtime.js';

// Source coordinates and velocities are native pixels (+y down). The browser
// world uses2 units per pixel and +y up. This module never advances the clock,
// position, collision results, or FX overlays; the fixed simulation owns them.
const configuredProfile=p=>{
  const base=PROJECTILE_FX[p.move?.moveKey]?.flight??PROJECTILE_FX[p.id]?.flight;
  const variant=p.move?.sourceVariant?.flight;
  return variant?{...(base||{}),...variant}:base;
};
const profileFor=p=>p.sourceFlight??configuredProfile(p);
const facing=p=>p.face===-1?-1:1;
const ageOf=p=>Number.isFinite(p.age)?Math.floor(p.age):-1;
const getAction=(source,p,key)=>source?.getAction?.(p.id,key)??null;

function segmentAt(p,source,profile=profileFor(p)){
  const age=ageOf(p);
  if(!profile||age<0||p.life<=0||Number.isFinite(profile.life)&&age>=profile.life)return null;
  let selected=null;
  for(const segment of profile.segments||[]){
    const from=segment.from??0;
    if(age<from)continue;
    const action=getAction(source,p,segment.action);
    const duration=segment.ticks??(segment.loop?Infinity:timelineDuration(action));
    if(age>=from+duration)continue;
    if(!selected||from>=(selected.from??0))selected=segment;
  }
  return selected;
}

export function configureProjectile(p,source){
  const profile=configuredProfile(p);
  if(!profile)return;
  p.sourceFlight=profile;
  p.age=-1;
  // Core increments age and decrements life before collision/render. This extra
  // counter tick retains source age0 and the final finite cel age(life-1).
  if(Number.isFinite(profile.life)&&profile.life>0)p.life=profile.life+1;
  p.sourceTrailSeen=new Set();
  p.sourceSegment=null;
  p.sourceSample=null;
}

export function advanceProjectile(p,source){
  const profile=profileFor(p);if(!profile)return;
  const age=ageOf(p);
  let velocity=null;
  for(const event of profile.velocity||[])
    if(age>=event.at&&(!velocity||event.at>=velocity.at))velocity=event;
  if(velocity){
    if(velocity.vx!==undefined)p.vx=velocity.vx*2*facing(p);
    if(velocity.vy!==undefined)p.vy=-velocity.vy*2;
  }
  p.sourceSegment=segmentAt(p,source,profile);
  p.sourceSample=sampleProjectile(p,source);
}

export function sampleProjectile(p,source){
  const segment=segmentAt(p,source);if(!segment)return null;
  const action=getAction(source,p,segment.action);
  const tick=ageOf(p)-(segment.from??0)+(segment.startTick??0);
  const sample=sampleAction(action,tick,!!segment.loop);if(!sample)return null;
  // A blank source cel is a valid sample. Never substitute the previous visible
  // cel or a generic projectile when a source frame deliberately disappears.
  return {...sample,action,key:segment.action,scale:segment.scale??1,segment,tick};
}

export function projectileHitboxes(p,source){
  const profile=profileFor(p);
  if(!profile)return undefined;
  const age=ageOf(p);
  if(age<(profile.activeFrom??0)||profile.activeUntil!==undefined&&age>=profile.activeUntil)return [];
  const segment=segmentAt(p,source,profile);
  if(!segment||segment.hit===false)return [];
  const collisionKey=segment.collisionAction??segment.action;
  const action=getAction(source,p,collisionKey);
  const tick=age-(segment.from??0)+(segment.startTick??0);
  const sample=sampleAction(action,tick,!!segment.loop);
  if(!sample||sample.frame.blank&&segment.collisionAction===undefined)return [];
  // Ryo's1005 is an invisible collision helper; blank=true must not erase its
  // intentional boxes. Leona's blank terminal cel is disabled by activeUntil.
  const scale=2*(segment.scale??1),face=facing(p),flip=sample.frame.flip||'';
  return (sample.frame.hitboxes||[]).map(([ax,ay,bx,by])=>{
    let x1=Math.min(ax,bx),x2=Math.max(ax,bx),y1=Math.min(ay,by),y2=Math.max(ay,by);
    if(flip.includes('H'))[x1,x2]=[-x2,-x1];
    if(flip.includes('V'))[y1,y2]=[-y2,-y1];
    const left=face===1?x1:-x2,right=face===1?x2:-x1;
    return {x:p.x+left*scale,y:p.y-y2*scale,w:Math.max(1,(right-left)*scale),h:Math.max(1,(y2-y1)*scale)};
  });
}
