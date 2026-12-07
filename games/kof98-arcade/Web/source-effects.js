// Source CNS visual controllers. These operate on the source fighter's own
// indexed-pixel atlases; no generic flame, portrait, or character is substituted.
const finite=(value,fallback=0)=>Number.isFinite(Number(value))?Number(value):fallback;
const bound=(value,min,max)=>Math.max(min,Math.min(max,value));
const life=value=>value<0?Infinity:Math.max(0,value);
function reader(params,env,{evalValue,numericList}){
  return {
    value:(key,fallback)=>params[key]===undefined?fallback:evalValue(params[key],env,fallback),
    vector:(key,fallback)=>params[key]===undefined?[...fallback]:numericList(params[key],env).map((v,i)=>finite(v,fallback[i]??0)),
  };
}
function blend(params,read){
  if(params.trans===undefined&&params.alpha===undefined)return undefined;
  const trans=String(params.trans||'').toLowerCase();
  if(trans==='add'||trans==='addalpha'){
    const alpha=read.vector('alpha',[256,trans==='addalpha'?0:256]);
    return `AS${bound(alpha[0],0,256)}D${bound(alpha[1],0,256)}`;
  }
  if(trans==='add1')return 'A1';
  if(trans==='sub')return 'S';
  return '';
}

export function sourcePalFx(params,env,helpers,prefix=''){
  const selected={};for(const key of ['time','add','mul','sinadd','color','invertall'])if(params[prefix+key]!==undefined)selected[key]=params[prefix+key];
  const read=reader(selected,env,helpers),duration=finite(read.value('time',0));
  if(duration===0)return null;
  return {life:life(duration),add:read.vector('add',[0,0,0]),mul:read.vector('mul',[256,256,256]),
    sinadd:read.vector('sinadd',[0,0,0,1]),color:bound(finite(read.value('color',256)),0,256),invertall:!!read.value('invertall',0)};
}

export function applySourceEffect(controller,f,arena,source,env,helpers){
  const p=controller.params||{},read=reader(p,env,helpers),type=controller.type;
  if(type==='palfx'){
    const profile=sourcePalFx(p,env,helpers);
    f.palFx=profile?{profile,age:0,delay:0,origin:'source'}:null;
    return true;
  }
  if(type==='afterimage'){
    const duration=finite(read.value('time',1));
    if(!duration){f.sourceAfterimage=null;arena.fxData?.clearAfterimages(f.side);return true;}
    f.sourceAfterimage={age:0,life:life(duration),attackSerial:f.attackSerial,rule:{
      length:bound(Math.round(finite(read.value('length',20))),1,60),
      timeGap:bound(Math.round(finite(read.value('timegap',1))),1,60),frameGap:bound(Math.round(finite(read.value('framegap',4))),1,60),
      palBright:read.vector('palbright',[30,30,30]),palContrast:read.vector('palcontrast',[120,120,220]),palPostBright:read.vector('palpostbright',[0,0,0]),
      palAdd:read.vector('paladd',[10,10,25]),palMul:read.vector('palmul',[.65,.65,.75]),palColor:finite(read.value('palcolor',256)),
      palInvert:!!read.value('palinvertall',read.value('palinvert',0)),blend:blend(p,read),ignoreHitstop:!!read.value('ignorehitpause',1),source:true,
    }};
    arena.fxData?.clearAfterimages(f.side);return true;
  }
  if(type==='afterimagetime'){
    if(f.sourceAfterimage){const time=finite(read.value('time',0));f.sourceAfterimage.life=f.sourceAfterimage.age+life(time);if(!time){f.sourceAfterimage=null;arena.fxData?.clearAfterimages(f.side);}}
    return true;
  }
  if(type==='removeexplod'){
    const id=p.id===undefined?null:finite(read.value('id',-1));
    arena.fxData?.removeSourceExplods(f.side,id);return true;
  }
  if(type==='modifyexplod'){
    const id=finite(read.value('id',-1));
    for(const effect of arena.fxData?.sourceExplods(f.side,id)||[]){
      if(p.pos!==undefined){const xy=read.vector('pos',[0,0]);effect.nativeX=xy[0];effect.nativeY=xy[1];if(effect.bind==='world'){effect.x=effect.originX+effect.face*xy[0]*2;effect.y=effect.originY-xy[1]*2;}}
      if(p.scale!==undefined)effect.scale=read.vector('scale',[1,1]);
      if(p.vel!==undefined||p.velocity!==undefined){const xy=read.vector(p.vel!==undefined?'vel':'velocity',[0,0]);effect.sourceVx=xy[0]*effect.face*2;effect.sourceVy=-xy[1]*2;}
      if(p.accel!==undefined){const xy=read.vector('accel',[0,0]);effect.sourceAx=xy[0]*effect.face*2;effect.sourceAy=-xy[1]*2;}
      if(p.trans!==undefined||p.alpha!==undefined)effect.blend=blend(p,read);
      if(p.sprpriority!==undefined)effect.layer=finite(read.value('sprpriority',0))<0?'behind':'front';
    }
    return true;
  }
  if(type==='explod'){
    if(!arena.fxData)return true;
    // F-prefixed anims belong to external fight.def, which is not this SFF.
    const expression=String(p.anim??'').trim();if(/^f\s*\d/i.test(expression))return true;
    const action=finite(helpers.evalValue(expression.replace(/^s(?=[\d(])/i,''),env,NaN),NaN);
    if(!Number.isFinite(action)||!source.getAction(f.id,action))return true;
    const xy=read.vector('pos',[0,0]),random=read.vector('random',[0,0]);
    for(let i=0;i<2;i++)if(random[i])xy[i]+=arena.fxData.randomVisual()*random[i]-random[i]/2;
    const facing=f.facing*(finite(read.value('facing',1))<0?-1:1),postype=String(p.postype||'p1').toLowerCase();
    const target=arena.fighters[1-f.side];let origin={x:f.x,y:f.y},binding='fighter';
    if(postype==='p2'&&target){origin={x:target.x,y:target.y};binding='target';}
    else if(['left','right','front','back'].includes(postype)){
      const right=postype==='right'||postype==='front'&&f.facing>0||postype==='back'&&f.facing<0;
      origin={x:right?640:0,y:374};binding='world';
    }
    const bindtime=finite(read.value('bindtime',0)),removetime=finite(read.value('removetime',-2));
    if(!bindtime)binding='world';
    const velocity=read.vector(p.velocity!==undefined?'velocity':'vel',[0,0]),accel=read.vector('accel',[0,0]);
    const descriptor={action,x:xy[0],y:xy[1],bind:binding,bindTicks:bindtime>0?bindtime:undefined,
      sourceExplodId:finite(read.value('id',-1)),sourceOwnPal:!!read.value('ownpal',0),
      sourceVx:velocity[0]*facing*2,sourceVy:-velocity[1]*2,sourceAx:accel[0]*facing*2,sourceAy:-accel[1]*2,
      sourceDx:0,sourceDy:0,scale:read.vector('scale',[1,1]),blend:blend(p,read),
      flip:finite(read.value('vfacing',1))<0?'V':'',layer:finite(read.value('sprpriority',0))<0?'behind':'front',
      cancelOnInterrupt:false,removeOnHit:!!read.value('removeongethit',0),ignoreHitstop:!!read.value('ignorehitpause',0),
      superMoveTime:finite(read.value('supermovetime',0)),loop:removetime!==-2,
    };
    if(removetime!==-2)descriptor.life=life(removetime);
    arena.fxData.spawn(descriptor,f.side,arena,{id:f.id,face:facing,...origin});return true;
  }
  if(type==='envshake'){
    const duration=finite(read.value('time',0));
    if(duration>0)arena.sourceShake={age:0,life:duration,frequency:finite(read.value('freq',60)),amplitude:finite(read.value('ampl',-4)),phase:finite(read.value('phase',0))};
    return true;
  }
  return false;
}
