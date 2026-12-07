import {sampleAction,timelineDuration} from './motion-runtime.js';
import {MOVE_FX,COMMON_FX,PROJECTILE_FX,SUPER_PAUSES,AFTERIMAGE_FX} from './fx-manifest.js';
import {configureProjectile,advanceProjectile,projectileHitboxes} from './projectile-source.js';
import {selectHitPalette,HIT_BURN_EFFECTS} from './hit-palette-data.js';

const list=value=>value===undefined?[]:Array.isArray(value)?value:[value];
const descriptor=value=>typeof value==='number'?{action:value}:value;

// Effects advance with the fixed simulation. Rendering never creates an effect
// or advances a source animation, including when the game is paused/stepped.
export class FxSystem {
  constructor(motionSource){this.source=motionSource;this.active=[];this.serial=0;this.trace=[];this.history=[[],[]];this.burning=[null,null];this.fxSeed=98;}
  reset(arena){this.active.length=0;this.trace.length=0;this.serial=0;this.history=[[],[]];this.burning=[null,null];this.fxSeed=98;if(arena)arena.sourceShake=null;for(const f of arena?.fighters||[]){f.palFx=null;f.sourceAfterimage=null;}}
  randomVisual(){this.fxSeed=(Math.imul(this.fxSeed,1664525)+1013904223)>>>0;return this.fxSeed/4294967296;}
  clearAfterimages(side){this.history[side]=[];}
  sourceExplods(owner,id=null){return this.active.filter(effect=>effect.owner===owner&&effect.sourceExplodId!==undefined&&effect.age<effect.life&&(id===null||id===undefined||id<0||effect.sourceExplodId===id));}
  sourceExplodCount(owner,id=null){return this.sourceExplods(owner,id).length;}
  removeSourceExplods(owner,id=null){const selected=new Set(this.sourceExplods(owner,id));this.active=this.active.filter(effect=>!selected.has(effect));}
  common(id){
    const profile=this.source.data[id]?.combat;if(!profile?.strict)return COMMON_FX[id]||{};
    const fx=profile.commonFx||{};
    return {hit:fx.hitSpark,heavyHit:fx.heavyHitSpark??fx.hitSpark,block:fx.guardSpark,heavyBlock:fx.heavyGuardSpark??fx.guardSpark,
      max:fx.max,super:fx.super,dust:fx.dust};
  }
  schedule(f){
    const overrides=f.move?.sourceVariant?.fxOverrides||{};
    const moves=list(MOVE_FX[f.moveKey]).map(descriptor).map(d=>({...d,...overrides[d.id]}));
    for(const [id,patch] of Object.entries(overrides))if(!moves.some(d=>d.id===id))moves.push({id,...patch});
    const common=['super','superAlt'].includes(f.attack)&&!moves.some(d=>d.startup)?list(this.common(f.id).super).map(descriptor):[];
    return [...moves,...common];
  }
  configureAttack(f,arena){
    f.fxSeen=new Set();f.fxSchedule=this.schedule(f);
    f.fxPause=SUPER_PAUSES[f.moveKey];f.fxPauseFired=false;
    if(f.fxPause||f.move?.sourceProgram)arena.hitstop=0;
    if(['kyo.orochinagi','terry.powerGeyser'].includes(f.moveKey))f.move.helperOnly=true;
  }
  action(id,key){return this.source.getAction(id,key);}
  spawn(value,owner,arena,context={}){
    const d=descriptor(value);if(!d)return null;
    const f=arena.fighters[owner],id=d.characterId||context.id||f?.id;if(!f||!id)return null;
    const actionKey=f.isMaxSuper&&d.maxAction!==undefined?d.maxAction:d.action;
    const action=this.action(id,actionKey);
    if(d.action!==undefined&&!action?.frames?.length)return null;
    const duration=action?timelineDuration(action):1;
    const life=d.life??d.lifetime??(Number.isFinite(duration)?duration:60);
    if(!(life>0))return null;
    const face=context.face??f.facing;
    const x=(context.x??f.x)+face*(d.x||0)*2,y=(context.y??f.y)-(d.y||0)*2;
    const effect={...d,eventId:d.id,uid:++this.serial,id,owner,attackSerial:f.attackSerial,action:actionKey,age:0,life,face,x,y,
      bind:d.bind||'world',layer:d.layer||'front',nativeX:d.x||0,nativeY:d.y||0,originX:context.x??f.x,originY:context.y??f.y,
      move:{...(context.move||f.move||{}),helperOnly:false},attack:context.attack||f.attack||'special',hits:new Set()};
    this.active.push(effect);if(this.active.length>160)this.active.shift();
    this.trace.unshift({tick:arena.tick,id,action:actionKey,owner});this.trace.length=Math.min(this.trace.length,6);
    return effect;
  }
  tick(arena,{frozen=false,superFreezeOwners=null}={}){
    if(arena.sourceShake&&++arena.sourceShake.age>=arena.sourceShake.life)arena.sourceShake=null;
    for(const f of arena.fighters){
      const palette=f.palFx;
      if(!palette||superFreezeOwners?.length&&!superFreezeOwners.includes(f.side))continue;
      // Pending target-state transitions stop with HitPause. An already active
      // PalFX continues its independent palette clock through ordinary HitPause.
      if(palette.delay){if(!frozen)palette.delay--;}
      else if(++palette.age>=palette.profile.life)f.palFx=null;
    }
    for(const e of this.active){
      const superPaused=superFreezeOwners?.length&&!superFreezeOwners.includes(e.owner)&&e.age>=(e.superMoveTime||0);
      if((!superPaused||e.startup)&&(!frozen||e.ignoreHitstop)){
        e.age++;
        if(e.sourceExplodId!==undefined){e.sourceVx=(e.sourceVx||0)+(e.sourceAx||0);e.sourceVy=(e.sourceVy||0)+(e.sourceAy||0);e.sourceDx=(e.sourceDx||0)+(e.sourceVx||0);e.sourceDy=(e.sourceDy||0)+(e.sourceVy||0);}
      }
      if(e.bindTicks!==undefined&&e.bind!=='world'&&e.age>=e.bindTicks){const position=this.sample(e,arena);if(position){e.x=position.x;e.y=position.y;e.sourceDx=0;e.sourceDy=0;e.bind='world';}}
      const f=arena.fighters[e.owner];
      if(!f||e.bind==='fighter'&&e.cancelOnInterrupt!==false&&(!['attack','max'].includes(f.state)||f.attackSerial!==e.attackSerial)||e.removeOnHit&&f?.state==='hit')e.life=0;
      if(e.stopOnActionExit&&f&&String(this.source.choose(f)?.key)!==String(e.atAction))e.life=0;
    }
    this.active=this.active.filter(e=>e.age<e.life);
    for(const f of arena.fighters){
      const after=f.sourceAfterimage;
      if(after&&(!frozen||after.rule.ignoreHitstop)&&!(superFreezeOwners?.length&&!superFreezeOwners.includes(f.side)))after.age++;
      if(after&&(after.age>=after.life||f.state!=='attack'||after.attackSerial!==f.attackSerial))f.sourceAfterimage=null;
      if(f.state!=='attack')this.history[f.side]=[];
    }
  }
  step(arena,{superFreezeOwners=[]}={}){
    this.stepBurns(arena,superFreezeOwners);
    for(const f of arena.fighters){
      if(superFreezeOwners.length&&!superFreezeOwners.includes(f.side))continue;
      if(f.state==='max'&&f.fxState!=='max'){f.fxSchedule=list(this.common(f.id).max).map(descriptor);f.fxSeen=new Set();}
      f.fxState=f.state;
      if(!['attack','max'].includes(f.state)||!f.fxSchedule)continue;
      const s=this.source.choose(f);if(!s)continue;
      const actionTick=s.at+s.elapsed+1;
      const pause=f.fxPause;
      if(f.state==='attack'&&pause&&!f.fxPauseFired&&String(pause.atAction)===String(s.key)&&actionTick>=pause.atTick1){
        const prior=arena.superFreeze;
        arena.superFreeze={owners:[...new Set([...(prior?.remaining>0?prior.owners:[]),f.side])],remaining:Math.max(prior?.remaining||0,pause.ticks)};
        f.fxPauseFired=true;
      }
      f.fxSchedule.forEach((d,index)=>{
        if(f.fxSeen.has(index))return;
        if(d.atAction!==undefined&&String(d.atAction)!==String(s.key)&&!(d.atAction===3200&&s.key===93200))return;
        const tick=d.atAction!==undefined?actionTick:f.stateFrame;
        if(tick<(d.atTick1??1))return;
        f.fxSeen.add(index);this.spawn(d,f.side,arena);
      });
    }
    for(const f of arena.fighters){
      if(superFreezeOwners.length&&!superFreezeOwners.includes(f.side))continue;
      const s=this.source.choose(f);if(!s)continue;
      const rules=AFTERIMAGE_FX[f.moveKey]||[];
      const dynamic=f.sourceAfterimage;
      const rule=f.state==='attack'&&(dynamic?.rule||rules.find(d=>String(d.atAction)===String(s.key)&&s.at+s.elapsed+1>=d.atTick1));
      if(rule){
        const history=this.history[f.side];
        if(!dynamic||dynamic.age%Math.max(1,rule.timeGap||1)===0){history.unshift({frame:s.frame,x:f.x,y:f.y,face:f.facing,id:f.id,rule,tick:arena.tick});history.length=Math.min(history.length,Math.max(1,rule.length));}
      }else this.history[f.side]=[];
    }
  }
  effect(event,arena){
    // Legacy placeholder stars/circles are superseded by source events. Only
    // declared common effects are drawn; attacks carry their own flame/weapon FX.
    event.restored=true;
    if(event.type==='super'||event.type==='fire')return;
    const owner=event.owner??0,id=event.spriteId||arena.fighters[owner]?.id;
    let kind=event.type;
    if(kind==='hit'&&event.heavy)kind='heavyHit';
    if(kind==='block'&&event.heavy)kind='heavyBlock';
    const common=this.common(id);
    const entries=event.sourceSpark===false?[]:event.sourceSpark?[{action:event.sourceSpark.action}]:list(common[kind]??common[event.type]);
    for(const value of entries){
      const d=descriptor(value);if(d.atAction!==undefined)continue;
      this.spawn(d,owner,arena,{id,x:event.x,y:event.y,face:event.face,attack:event.attack,move:arena.fighters[owner]?.move});
    }
  }
  hit(owner,targetIndex,move,hit,arena){
    if(move.capture)return;
    const target=arena.fighters[targetIndex],source=arena.fighters[owner];if(!target||!source)return;
    const sample=this.source.choose(source);
    const profile=move.sourceHitPalFx||selectHitPalette(move.moveKey||source.moveKey,{
      action:hit.sourceAction??sample?.key,tick:hit.sourceTick??(sample?sample.at+sample.elapsed+1:undefined),
      helper:hit.sourceFx,event:hit.sourceEvent,strong:move.strong
    });
    if(profile)target.palFx={profile,age:0,delay:profile.delay||0};
    this.burning[owner]=profile&&HIT_BURN_EFFECTS[source.id]?{target:targetIndex,counter:1,delay:profile.delay||0,first:true}:null;
  }
  stepBurns(arena,superFreezeOwners){
    for(let owner=0;owner<2;owner++){
      const burn=this.burning[owner];if(!burn||superFreezeOwners.length&&!superFreezeOwners.includes(owner))continue;
      const source=arena.fighters[owner],target=arena.fighters[burn.target],rules=HIT_BURN_EFFECTS[source?.id];
      if(!target||!rules||target.state!=='hit'){this.burning[owner]=null;continue;}
      if(burn.delay){burn.delay--;continue;}
      burn.counter++; // Source State-2 VarAdd precedes the Explod controllers.
      const random=()=>{this.fxSeed=(Math.imul(this.fxSeed,1664525)+1013904223)>>>0;return this.fxSeed%1000;};
      for(const kind of ['burst','tail']){
        const rule=rules[kind];
        if(rule.sourceCounter&&burn.counter>rule.sourceCounter[1])continue;
        if(!burn.first&&source.stateFrame%rule.stateTimeModulo)continue;
        this.spawn({action:rule.actions[random()%rule.actions.length],x:20-random()%40,y:-20-random()%90,
          bind:'target',bindTicks:1,layer:rule.layer,cancelOnInterrupt:false},owner,arena,
          {x:target.x,y:target.y,face:target.facing});
      }
      burn.first=false;
    }
  }
  land(targetIndex,arena){
    for(let owner=0;owner<2;owner++){
      const burn=this.burning[owner],source=arena.fighters[owner],target=arena.fighters[targetIndex];
      if(!burn||burn.target!==targetIndex||burn.delay||!target?.knockdown)continue;
      const ground=HIT_BURN_EFFECTS[source.id]?.ground;
      if(ground)this.spawn({...ground,bind:'world'},owner,arena,{x:target.x,y:0,face:-target.facing});
      this.burning[owner]=null;
    }
  }
  projectileImpact(p,arena,reason='impact'){
    const field=reason==='clash'?'clashAction':['expiry','expire'].includes(reason)?'expiryAction':'hitAction';
    if(p.sourceFlight&&Object.hasOwn(p.sourceFlight,field)){
      const action=p.sourceFlight[field];
      if(action>=0&&this.source.available(p.id,action))this.spawn({action,bind:'world',scale:p.sourceFlight.scale,cancelOnInterrupt:false},p.owner,arena,{id:p.id,x:p.x,y:p.y,face:p.face,attack:'special',move:p.move});
      return;
    }
    const manifest=PROJECTILE_FX[p.move?.moveKey]||PROJECTILE_FX[p.id]||{};
    const key={hit:'impact',expiry:'expire'}[reason]||reason;
    for(const d of list(manifest[reason]??manifest[key]??(reason==='clash'?manifest.impact:undefined)))
      this.spawn(d,p.owner,arena,{id:p.id,x:p.x,y:p.y,face:p.face,attack:'special',move:p.move});
  }
  configureProjectile(p){configureProjectile(p,this.source);}
  advanceProjectile(p){advanceProjectile(p,this.source);}
  projectileHitboxes(p){return projectileHitboxes(p,this.source);}
  projectileStep(p,arena){
    const flight=p.sourceFlight;if(!flight||p.life<=0)return;
    const seen=p.sourceTrailSeen;
    for(const [type,entries] of [['trail',flight.trail||[]],['overlay',flight.overlays||[]]])entries.forEach((d,index)=>{
      if(p.age<(d.at||0)||(!d.every&&p.age!==d.at)||d.every&&(p.age-(d.at||0))%d.every)return;
      const key=`${type}:${index}:${p.age}`;if(seen.has(key))return;seen.add(key);
      this.spawn(d,p.owner,arena,{id:p.id,x:p.x,y:p.y,face:p.face,attack:'special',move:p.move});
    });
  }
  sample(e,arena){
    const action=this.action(e.id,e.action),s=sampleAction(action,e.age+(e.startTick||0),!!e.loop);if(!s)return null;
    if(e.flip)s.frame={...s.frame,flip:(s.frame.flip||'')+e.flip};
    const f=arena.fighters[e.bind==='target'?1-e.owner:e.owner];
    const position=e.bind==='world'?{x:e.x,y:e.y}:{x:f.x+e.face*(e.nativeX||0)*2,y:f.y-(e.nativeY||0)*2};
    position.x+=e.sourceDx||0;position.y+=e.sourceDy||0;
    return{...s,...position,effect:e};
  }
  hitboxes(e,arena){
    if(!e.damage&&!e.exclusiveDamage||e.age<(e.hitFrom||0)||e.hitUntil!==undefined&&e.age>=e.hitUntil)return [];
    const s=this.sample(e,arena);if(!s)return [];
    const sx=Array.isArray(e.scale)?e.scale[0]:e.scale??1,sy=Array.isArray(e.scale)?e.scale[1]:e.scale??1;
    return (s.frame.hitboxes||[]).map(([ax,ay,bx,by])=>{
      let x1=Math.min(ax,bx),x2=Math.max(ax,bx),y1=Math.min(ay,by),y2=Math.max(ay,by);
      if(s.frame.flip?.includes('H'))[x1,x2]=[-x2,-x1];if(s.frame.flip?.includes('V'))[y1,y2]=[-y2,-y1];
      return{x:s.x+(e.face===1?x1:-x2)*2*sx,y:s.y-y2*2*sy,w:(x2-x1)*2*sx,h:(y2-y1)*2*sy};
    });
  }
  contacts(arena,{superFreezeOwners=[]}={}){
    const contacts=[];
    for(const e of this.active){
      if(superFreezeOwners.length&&!superFreezeOwners.includes(e.owner))continue;
      if(!e.damage&&!e.exclusiveDamage)continue;
      if(e.age<(e.hitFrom||0)||e.hitUntil!==undefined&&e.age>=e.hitUntil)continue;
      const target=arena.fighters[1-e.owner];if(!target||target.hp<=0||target.invuln>0||target.state==='down')continue;
      const key=e.multihit?Math.floor(e.age/e.multihit):0;if(e.hits.has(key))continue;
      const boxes=this.hitboxes(e,arena);
      if(!boxes.some(a=>arena.getHurtboxes(target).some(b=>arena.boxesOverlap(a,b))))continue;
      e.hits.add(key);
      const move={...e.move,...(typeof e.damage==='object'?e.damage:{}),projectile:false};
      contacts.push({owner:e.owner,target:1-e.owner,move,hit:{attack:e.attack,attackSerial:e.attackSerial,air:false,low:false,x:target.x-e.face*16,y:target.y+70,sourceFx:e.action,sourceHelper:e.sourceHelper??e.action,sourceAction:e.action,sourceTick:e.age+1}});
    }
    return contacts;
  }
  describe(){return{count:this.active.length,actions:this.active.slice(-5).map(e=>`${e.id}:${e.action}`),trace:this.trace};}
  afterimages(side){
    const history=this.history[side],rule=history[0]?.rule;if(!rule)return[];
    const gap=Math.max(1,rule.frameGap||1),result=[];
    for(let i=gap;i<history.length;i+=gap)result.push({...history[i],paletteIndex:result.length});
    return result.reverse();
  }
}
