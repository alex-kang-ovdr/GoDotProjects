// Bounded execution of the published character's own CNS attack controllers.
// This is intentionally separate from the six hand-restored legacy adapters.
// Unknown expressions return undefined. The build records controller coverage;
// expressions are never evaluated as JavaScript or replaced by another fighter.
import {applySourceEffect,sourcePalFx} from './source-effects.js';
const cache=new Map();
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const splitArgs=text=>{
  const out=[];let start=0,level=0,quoted=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];if(ch==='"')quoted=!quoted;
    if(quoted)continue;
    if(ch==='('||ch==='[')level++;else if(ch===')'||ch===']')level--;
    else if(ch===','&&!level){out.push(text.slice(start,i).trim());start=i+1;}
  }
  out.push(text.slice(start).trim());return out;
};
export {splitArgs};

function normalize(expression){
  return String(expression??'').toLowerCase().trim()
    .replace(/!\s*command\s*=\s*("[^"\n]+")/g,'command!=$1')
    .replace(/\b(root|parent|target)\s*,\s*([a-z_][a-z0-9_]*)/g,'$1$2')
    .replace(/\b(vel|pos|p2dist|p2bodydist|screenpos)\s+([xy])\b/g,'$1$2')
    .replace(/\banimelem\s*=\s*(\d+)\s*,\s*(>=|<=|!=|=|>|<)?\s*/g,(_,elem,op)=>`animelemtime(${elem})${op||'='}`)
    .replace(/\banimelem\s*=\s*(\d+)(?!\s*,)/g,'animelemtime($1)=0');
}
const precedence={':=':0,'||':1,'^^':2,'&&':3,'|':4,'^':5,'&':6,'=':7,'==':7,'!=':7,'<>':7,'>':8,'<':8,'>=':8,'<=':8,'+':9,'-':9,'*':10,'/':10,'%':10,'**':11};
export function parseSourceExpression(expression){
  const text=normalize(expression);if(cache.has(text))return cache.get(text);
  const tokens=text.match(/"[^"\n]*"|(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[a-z_][a-z0-9_.]*|:=|\*\*|&&|\|\||\^\^|>=|<=|!=|==|<>|[+\-*/%=<>!~&|^(),\[\]]/g)||[];
  let index=0;
  function atom(){
    const t=tokens[index++];if(t===undefined)throw new Error('missing operand');
    if(['!','~','+','-'].includes(t))return ['unary',t,atom()];
    if(t==='('){const x=expr();if(tokens[index]===','){index++;const y=expr(),end=tokens[index++];if(end!==')'&&end!==']')throw new Error('range end');return ['range',x,y,false,end===']'];}if(tokens[index++]!==')')throw new Error('missing )');return x;}
    if(t==='['){const a=expr();if(tokens[index++]!==',')throw new Error('range comma');const b=expr();const end=tokens[index++];if(end!==']'&&end!==')')throw new Error('range end');return ['range',a,b,true,end===']'];}
    if(t.startsWith('"'))return ['literal',t.slice(1,-1)];
    if(/^(?:\d|\.)/.test(t))return ['literal',Number(t)];
    if(/^[a-z_]/.test(t)){
      if(tokens[index]==='('){index++;const args=[];while(tokens[index]!==')'){args.push(expr());if(tokens[index]!==',')break;index++;}if(tokens[index++]!==')')throw new Error('function )');return ['call',t,args];}
      return ['name',t];
    }
    throw new Error('unknown token');
  }
  function expr(min=0){let left=atom();while((precedence[tokens[index]]??-1)>=min){const op=tokens[index++],right=expr(precedence[op]+(op==='**'?0:1));left=['binary',op,left,right];}return left;}
  let result;try{result=expr();if(index!==tokens.length||tokens.join('').replace(/\s/g,'')!==text.replace(/\s/g,''))result=null;}catch{result=null;}
  cache.set(text,result);return result;
}
const number=value=>Number.isFinite(Number(value))?Number(value):undefined;
function evaluate(node,env){
  if(!node)return undefined;
  if(node[0]==='literal')return node[1];
  if(node[0]==='name')return env.value(node[1]);
  if(node[0]==='range')return {lo:evaluate(node[1],env),hi:evaluate(node[2],env),includeLo:node[3],includeHi:node[4]};
  if(node[0]==='unary'){
    const v=evaluate(node[2],env);if(v===undefined)return undefined;
    return node[1]==='!'?!v:node[1]==='~'?~v:node[1]==='-'?-v:+v;
  }
  if(node[0]==='call'){
    if(node[1]==='ifelse'||node[1]==='cond'){
      const cond=evaluate(node[2][0],env);return cond===undefined?undefined:evaluate(node[2][cond?1:2],env);
    }
    if(node[1]==='const')return env.constant(node[2][0]?.[1]);
    if(node[1]==='targetconst')return env.targetConstant?.(node[2][0]?.[1]);
    const args=node[2].map(a=>evaluate(a,env));if(args.some(v=>v===undefined))return undefined;
    const math={abs:Math.abs,ceil:Math.ceil,floor:Math.floor,sin:Math.sin,cos:Math.cos,exp:Math.exp,ln:Math.log,sqrt:Math.sqrt,min:Math.min,max:Math.max};
    return math[node[1]]?math[node[1]](...args):env.call(node[1],args);
  }
  const op=node[1];
  if(['=','==','!=','<>'].includes(op)&&node[2]?.[0]==='name'&&['command','targetcommand'].includes(node[2][1])){
    const match=env.command?.(evaluate(node[3],env),node[2][1]==='targetcommand')??false;return op==='!='||op==='<>'?!match:match;
  }
  if(op===':='){
    const target=node[2],value=evaluate(node[3],env);
    if(target[0]!=='call'||!['var','fvar','sysvar','sysfvar'].includes(target[1])||value===undefined)return undefined;
    return env.assign?.(target[1],evaluate(target[2][0],env),value);
  }
  const a=evaluate(node[2],env);
  if(op==='&&'&&a!==undefined&&!a)return false;
  if(op==='||'&&a!==undefined&&a)return true;
  const b=evaluate(node[3],env);if(a===undefined||b===undefined)return undefined;
  if((op==='='||op==='=='||op==='!=')&&b&&typeof b==='object'&&'lo'in b){
    const inside=(b.includeLo?a>=b.lo:a>b.lo)&&(b.includeHi?a<=b.hi:a<b.hi);return op==='!='?!inside:inside;
  }
  switch(op){
    case'=':case'==':return a===b;case'!=':case'<>':return a!==b;
    case'>':return a>b;case'<':return a<b;case'>=':return a>=b;case'<=':return a<=b;
    case'&&':return !!a&&!!b;case'||':return !!a||!!b;case'^^':return !!a!==!!b;
    case'+':return a+b;case'-':return a-b;case'*':return a*b;case'/':return b?a/b:0;case'%':return b?a%b:0;case'**':return a**b;
    case'&':return a&b;case'|':return a|b;case'^':return a^b;
  }
}
export function evaluateSourceExpression(expression,env){return evaluate(parseSourceExpression(expression),env);}

export const getCombat=(source,id)=>source.data[id]?.combat;
export const hasSourceCombat=(source,id)=>!!getCombat(source,id)?.strict;
function actionInfo(source,f){
  const run=f.sourceRun,action=source.getAction(f.id,run?.action),frames=action?.frames||[];
  let start=0,index=0;
  const starts=[];
  for(let n=0;n<frames.length;n++){
    starts.push(start);if(run.animTick>=start)index=n;
    if(frames[n].t<0){start=Infinity;break;}start+=Math.max(0,frames[n].t);
  }
  return {frames,starts,index,duration:start};
}
function environment(f,arena,source){
  const run=f.sourceRun,profile=getCombat(source,f.id),info=actionInfo(source,f),target=arena.fighters[1-f.side];
  const value=name=>{
    const names={time:run.time,anim:run.action,animtime:Number.isFinite(info.duration)?Math.min(0,run.animTick-info.duration):-1,
      stateno:run.state,prevstateno:run.previous,statetype:run.type?.toLowerCase()||'s',movetype:'a',physics:run.physics?.toLowerCase()||'n',
      ctrl:0,alive:f.hp>0,life:f.hp,lifemax:f.maxHp,power:f.power*10,powermax:f.maxPower*10,
      posx:f.x/2,posy:-(run.landedPosition??f.y)/2,velx:f.vx*f.facing/2,vely:-(run.landedVelocity??f.vy)/2,facing:f.facing,
      p2distx:(target.x-f.x)*f.facing/2,p2disty:(f.y-target.y)/2,
      p2bodydistx:Math.abs(target.x-f.x)/2-(profile.physics?.size?.front??15)-(source.physics(target.id)?.size?.front??15),
      p2bodydisty:(f.y-target.y)/2,p2statetype:target.y>0?'a':target.crouching?'c':'s',p2movetype:target.state==='attack'?'a':['hit','block'].includes(target.state)?'h':'i',
      p2stateno:target.sourceRun?.state??(target.state==='hit'?5000:target.state==='block'?150:0),
      movehit:run.hitAt===null?0:run.time-run.hitAt+1,moveguarded:run.guardAt===null?0:run.time-run.guardAt+1,
      movecontact:run.contactAt===null?0:run.time-run.contactAt+1,movereversed:0,numtarget:f.lastHitTarget!==null?1:0,
      numproj:arena.projectiles.filter(p=>p.owner===f.side).length,ishelper:0,roundstate:2,roundno:arena.round,win:0,lose:0,
      gametime:arena.tick,random:0,palno:profile.palno??1,pi:Math.PI,hitpausetime:0,inguarddist:0,
      screenposx:f.x/2,screenposy:187-f.y/2,frontedgedist:(f.facing>0?596-f.x:f.x-44)/2,backedgedist:(f.facing>0?f.x-44:596-f.x)/2,
      frontedgebodydist:(f.facing>0?596-f.x:f.x-44)/2-(profile.physics?.size?.front??15),backedgebodydist:(f.facing>0?f.x-44:596-f.x)/2-(profile.physics?.size?.back??15),
      s:'s',c:'c',a:'a',l:'l',n:'n',h:'h',i:'i',u:'u',true:1,false:0};
    if(name.startsWith('target'))return {life:target.hp,stateno:run.targetState??target.sourceRun?.state??5000,statetype:target.y>0?'a':'s',facing:target.facing}[name.slice(6)];
    name=name.replace(/^(?:root|parent)/,'');return Object.hasOwn(names,name)?names[name]:undefined;
  };
  return {value,constant:name=>profile.constants?.[name],targetConstant:name=>getCombat(source,target.id)?.constants?.[name]??({'size.ground.front':source.physics(target.id)?.size?.front??15,'size.ground.back':source.physics(target.id)?.size?.back??15}[name]),command:(name,opponent=false)=>sourceCommandHeld(name,opponent?target:f,arena,opponent?getCombat(source,target.id)||{}:profile),assign:(name,index,value)=>(run.vars[`${name}:${index}`]=value),call:(name,args)=>{
    name=name.replace(/^(?:root|parent)/,'');
    if(name==='var'||name==='fvar'||name==='sysvar'||name==='sysfvar')return run.vars[`${name}:${args[0]}`]??(name==='fvar'?1:0);
    if(name==='animelemtime')return info.starts[args[0]-1]===undefined?undefined:run.animTick-info.starts[args[0]-1];
    if(name==='animelemno')return info.index+1;
    if(name==='animexist'||name==='selfanimexist')return !!source.getAction(f.id,args[0]);
    if(name==='numhelper')return arena.projectiles.filter(p=>p.owner===f.side&&p.sourceHelper===args[0]).length;
    if(name==='ishelper')return 0;
    if(name==='numprojid')return arena.projectiles.filter(p=>p.owner===f.side&&p.sourceProjectileId===args[0]).length;
    if(name==='numtarget')return f.lastHitTarget!==null?1:0;
    if(name==='numexplod')return arena.fxData?.sourceExplodCount?.(f.side,args[0])||0;
    if(name==='gethitvar')return 0;
    return undefined;
  }};
}
function sourceCommandHeld(name,f,arena,profile){
  const input=arena.inputs[f.side],definition=profile.inputCommands?.[name],raw=definition?.raw;
  // A technique button supplies only its selected CMD at the same simulation
  // tick as its exact state entry. Other commands and later ticks still use the
  // ordinary input history, including held-button and release conditions.
  const requested=f.techniqueCommand,command=requested?.definition;
  if(requested?.tick===arena.tick&&requested.serial===f.attackSerial&&f.state==='attack'&&requested.moveKey===f.moveKey&&
    f.move?.sourceDefinition?.key===requested.moveKey&&command?.move===requested.moveKey&&command.commandName?.toLowerCase()===name&&
    profile.commands?.some(c=>c.move===command.move&&c.commandName===command.commandName&&c.raw===command.raw))return true;
  if(raw){
    const parts=splitArgs(raw);if(parts.length>1)return profile.commands?.some(c=>c.commandName.toLowerCase()===name&&c.buttons.some(b=>arena.tick-(input.lastButtons[b]??-1000)<=1)&&arena.hasMotion(f.side,c.pattern,c.time||24))??false;
    const direction=arena.directionFor(f.side).dir,dirs={B:[4],DB:[1],D:[2],DF:[3],F:[6],UF:[9],U:[8],UB:[7]};
    return parts[0].split('+').every(part=>{
      const token=part.trim(),value=token.replace(/^[~/$>\d]+/,'');
      const button=profile.inputButtons?.[value];
      if(button)return token.includes('/')?input.held.has(button):arena.tick-(input.lastButtons[button]??-1000)<=1;
      if(dirs[value]){
        const accepted=token.includes('$')?{B:[1,4,7],D:[1,2,3],F:[3,6,9],U:[7,8,9]}[value]??dirs[value]:dirs[value];
        return accepted.includes(direction);
      }
      return false;
    });
  }
  const direction=arena.directionFor(f.side).dir;
  const hold={holddown:[1,2,3],holdup:[7,8,9],holdfwd:[3,6,9],holdforward:[3,6,9],holdback:[1,4,7]};
  const basic=(profile.inputButtons||{x:'lp',a:'lk',y:'hp',b:'hk'})[name];
  if(basic)return arena.tick-(input.lastButtons[basic]??-1000)<=1;
  return hold[name]?.includes(direction)??false;
}
const evalValue=(text,env,fallback)=>{const result=evaluateSourceExpression(text,env);return result===undefined?fallback:result;};
function conditions(controller,env){
  if(controller.all?.some(e=>!evalValue(e,env,false)))return false;
  return !controller.any?.length||controller.any.some(group=>group.every(e=>!!evalValue(e,env,false)));
}
const numericList=(text,env)=>splitArgs(String(text??'')).map(v=>number(evalValue(v,env,undefined)));
function switchState(f,state,source){
  const run=f.sourceRun,profile=getCombat(source,f.id),next=profile.program?.[String(state)];
  if(!next||state>=5000&&state<6000){run.done=true;return false;}
  run.previous=run.state;run.state=state;run.time=0;run.animTick=0;run.occurrence++;run.executed={};run.hit=null;run.hitAt=null;run.guardAt=null;run.contactAt=null;run.entered=false;run.entryOverride=false;
  run.binding=null;run.bindUntil=0;
  delete run.landedVelocity;delete run.landedPosition;
  return true;
}
function setAnimation(run,key,source,id,element=1){
  if(!Number.isFinite(key))return;
  run.action=key;run.animTick=0;run.animCycle=0;
  if(element>1)run.animTick=(source?.getAction(id,key)?.frames||[]).slice(0,element-1).reduce((sum,frame)=>sum+Math.max(0,frame.t),0);
}
function attackDamage(text,env,fallback){
  const value=numericList(text,env)[0];return Number.isFinite(value)?clamp(Math.round(value),0,1000):fallback;
}
function hitDefinition(controller,f,arena,source,env,index,commit=true){
  const p=controller.params,run=f.sourceRun,damage=numericList(p.damage,env),ground=numericList(p['ground.velocity'],env),air=numericList(p['air.velocity'],env);
  const attr=(p.attr||'').toLowerCase(),throwing=attr.includes('nt')||attr.includes('st')||attr.includes('ht');
  const spark=value=>{
    if(value===undefined)return undefined;
    if(value.trim()==='-1')return false;
    const match=/^s\s*(.+)$/i.exec(value);if(!match)return undefined;
    const action=number(evalValue(match[1],env,undefined));if(action===undefined)return undefined;
    const xy=numericList(p.sparkxy,env);return {action,x:xy[0]??0,y:xy[1]??0};
  };
  const launch=(f.y>0?air[1]:ground[1])??0,push=(f.y>0?air[0]:ground[0])??0;
  const move={damage:clamp(damage[0]??0,0,1000),chip:Math.max(0,damage[1]??0),
    stun:Math.max(1,number(evalValue(p['ground.hittime'],env,undefined))??f.move.stun),
    blockstun:Math.max(1,number(evalValue(p['guard.hittime'],env,undefined))??f.move.blockstun),
    push:-push*2/.28,launch:launch<0?-launch*2:0,unblockable:throwing||!p.guardflag,
    sourceGuardFlag:(p.guardflag||'').toUpperCase(),sourceHitType:(p['ground.type']||'high').toLowerCase(),
    sourceAnimType:(p.animtype||'light').toLowerCase(),
    sourceHitSpark:spark(p.sparkno),sourceGuardSpark:spark(p['guard.sparkno']),
    sourceHitPause:numericList(p.pausetime??'0,0',env),
    sourceGuardPause:numericList(p['guard.pausetime']??p.pausetime??'0,0',env),
    sourceHitPalFx:sourcePalFx(p,env,{evalValue,numericList},'palfx.'),
    sourceTargetState:number(evalValue(p.p2stateno,env,undefined)),sourceAttackerState:number(evalValue(p.p1stateno,env,undefined))};
  if(move.damage===0&&(throwing||move.sourceTargetState!==undefined))move.capture=true;
  if(commit){const id=`cns:${run.occurrence}:${index}:${run.hitGeneration++}`;run.hit={id,event:`state${run.state}.hit${index}`,move};}
  return move;
}
function setSourceVariable(controller,vars,env){
  const p=controller.params,val=(key,fallback)=>evalValue(p[key],env,fallback);
  let name=p.fv!==undefined?`fvar:${val('fv',0)}`:p.v!==undefined?`var:${val('v',0)}`:null,value=val('value',0);
  for(const[key,expression]of Object.entries(p)){const match=/^(var|fvar|sysvar|sysfvar)\((\d+)\)$/.exec(key);if(match){name=`${match[1]}:${match[2]}`;value=evalValue(expression,env,0);}}
  if(name)vars[name]=controller.type==='varadd'?(vars[name]||0)+value:value;
}
function helperFlight(child,stateId,helperId,f,arena,source,parentEnv){
  if(!child.controllers)return {flight:child.flight,move:child.move};
  const vars={},executed=new Set(),velocity=[],segments=[];
  let action=child.action,actionAt=0,age=0,life=child.flight.life,vx=0,vy=0,hit=null,activeFrom=null,bindOwner=false,bindX=0,bindY=0,collisionAction;
  const env={...parentEnv,value:name=>{
    if(/^(root|parent)/.test(name))return parentEnv.value(name);
    const a=source.getAction(f.id,action),duration=(a?.frames||[]).reduce((sum,frame)=>frame.t<0?Infinity:sum+Math.max(0,frame.t),0);
    const values={time:age,anim:action,stateno:stateId,animtime:Number.isFinite(duration)?Math.min(0,age-actionAt-duration):-1,
      movehit:0,movecontact:0,moveguarded:0,movereversed:0,ishelper:1,velx:vx,vely:vy,gametime:parentEnv.value('gametime')+age};
    return Object.hasOwn(values,name)?values[name]:parentEnv.value(name);
  },assign:(name,index,value)=>(vars[`${name}:${index}`]=value),call:(name,args)=>{
    if(/^(root|parent)/.test(name)){if(/numprojid$/.test(name))return 1;return parentEnv.call(name,args);}
    if(['var','fvar','sysvar','sysfvar'].includes(name))return vars[`${name}:${args[0]}`]??0;
    if(name==='ishelper')return !args.length||args[0]===helperId;
    if(name==='animelemtime'||name==='animelemno'){
      const frames=source.getAction(f.id,action)?.frames||[];let at=0,index=0,starts=[];
      for(let i=0;i<frames.length;i++){starts.push(at);if(age-actionAt>=at)index=i;at+=frames[i].t<0?Infinity:frames[i].t;}
      return name==='animelemno'?index+1:starts[args[0]-1]===undefined?undefined:age-actionAt-starts[args[0]-1];
    }
    return parentEnv.call(name,args);
  }};
  const header=numericList(child.header?.velset,env);vx=header[0]??0;vy=header[1]??0;
  const headerAction=number(evalValue(child.header?.anim,env,action));if(headerAction!==undefined&&source.getAction(f.id,headerAction))action=headerAction;
  let oldVx,oldVy;
  for(age=0;age<life;age++){
    let destroyed=false;
    for(let index=0;index<child.controllers.length;index++){
      const c=child.controllers[index],p=c.params;
      if(c.persistent===0&&executed.has(index)||!conditions(c,env))continue;
      executed.add(index);
      if(c.type==='varset'||c.type==='varadd')setSourceVariable(c,vars,env);
      else if(c.type==='velset'||c.type==='veladd'||c.type==='velmul'){
        for(const axis of ['x','y']){const value=number(evalValue(p[axis],env,undefined));if(value===undefined)continue;
          const old=axis==='x'?vx:vy,next=c.type==='velset'?value:c.type==='veladd'?old+value:old*value;
          if(axis==='x')vx=next;else vy=next;
        }
      }else if(c.type==='changeanim'){
        const key=number(evalValue(p.value,env,undefined));if(key!==undefined&&source.getAction(f.id,key)&&key!==action){action=key;actionAt=age;}
      }else if(c.type==='destroyself'){life=age;destroyed=true;break;}
      else if(c.type==='hitdef'||c.type==='projectile'&&p.attr){
        if(activeFrom===null){activeFrom=age;hit=hitDefinition(c,f,arena,source,env,index,false);}
        collisionAction=c.type==='projectile'?number(evalValue(p.projanim,env,undefined)):action;
      }else if(c.type==='bindtoroot'||c.type==='bindtoparent'){
        bindOwner=true;const xy=numericList(p.pos,env);bindX=xy[0]??0;bindY=xy[1]??0;
      }
    }
    if(destroyed)break;
    if(vx!==oldVx||vy!==oldVy){velocity.push({at:age,vx,vy});oldVx=vx;oldVy=vy;}
    const previous=segments.at(-1);
    if(!previous||previous.action!==action||previous.collisionAction!==collisionAction){
      if(previous)previous.ticks=age-previous.from;
      segments.push({from:age,action,...(collisionAction!==undefined?{collisionAction}:{}),loop:true,startTick:age-actionAt});
    }
  }
  if(segments.length)segments.at(-1).ticks=life-segments.at(-1).from;
  return {flight:{life:Math.max(1,life),vx:velocity[0]?.vx??0,vy:velocity[0]?.vy??0,velocity,segments,ownerStates:child.flight.ownerStates,
    activeFrom:activeFrom??life,activeUntil:life,bindOwner,bindX,bindY},move:hit??child.move};
}
function sourceChild(f,arena,source,c,env,index){
  const run=f.sourceRun,p=c.params,profile=getCombat(source,f.id);
  if(c.type==='projectile'){
    const action=number(evalValue(p.projanim,env,undefined));if(action===undefined||!source.getAction(f.id,action))return;
    const pos=numericList(p.offset,env),velocity=numericList(p.velocity,env),duration=number(evalValue(p.projremovetime,env,-1));
    const life=duration>0?duration:300,scale=numericList(p.projscale,env)[0]??1;
    const flight={life,vx:velocity[0]??0,vy:velocity[1]??0,segments:[{from:0,action,collisionAction:action,ticks:life,loop:true,scale}],
      hitAction:number(evalValue(p.projhitanim,env,undefined)),expiryAction:number(evalValue(p.projremanim,env,undefined)),
      clashAction:number(evalValue(p.projcancelanim??p.projhitanim,env,undefined))};
    if(!p.attr||number(evalValue(p.projhits,env,1))===0)flight.activeUntil=0;
    const move={...f.move,...hitDefinition(c,f,arena,source,env,index,false),projectile:true,sourceVariant:{flight}};
    const target=arena.fighters[1-f.side],origin=p.postype?.toLowerCase()==='p2'?target:f;
    const projectile=arena.spawnSourceProjectile(f.side,{move,x:(pos[0]??0)*2,y:-(pos[1]??0)*2,sourceHelper:Number(evalValue(p.projid,env,action)),origin});
    projectile.sourceProjectileId=number(evalValue(p.projid,env,undefined));return;
  }
  const stateId=number(evalValue(p.stateno??p.projanim??p.anim,env,undefined));
  const child=profile.children?.[String(stateId)];if(!child)return;
  const pos=numericList(p.pos??p.offset,env),x=(pos[0]??0)*2,y=-(pos[1]??0)*2;
  if(child.flight&&c.type!=='explod'){
    const helperId=number(evalValue(p.id,env,stateId));
    const resolved=helperFlight(child,stateId,helperId,f,arena,source,env);
    const move={...f.move,...resolved.move,projectile:true,sourceVariant:{flight:resolved.flight}};
    const projectile=arena.spawnSourceProjectile(f.side,{move,x,y,sourceHelper:helperId,origin:f});projectile.sourceHelperState=stateId;
    if(resolved.flight.bindOwner){projectile.sourceBindX=resolved.flight.bindX*2;projectile.sourceBindY=-resolved.flight.bindY*2;}
  }else if(child.action!==undefined){
    arena.fxData?.spawn?.({id:`source.${run.state}.${index}`,action:child.action,x:x/2,y:-y/2,
      life:child.life,bind:p.bindtime&&Number(p.bindtime)!==0?'fighter':'world',layer:Number(p.sprpriority)<0?'behind':'front',
      scale:child.scale,ignoreHitstop:p.ignorehitpause==='1'},f.side,arena);
  }
}
export function configureSourceAttack(f,definition,source){
  const profile=getCombat(source,f.id);
  f.sourceRun={state:definition.entry,previous:0,time:-1,animTick:-1,animCycle:0,type:f.y>0?'A':f.crouching?'C':'S',physics:f.y>0?'A':'S',action:definition.action,entryOverride:definition.entryAction!==undefined,occurrence:0,entered:false,done:false,
    executed:{},vars:{...(profile.initialVars||{})},hit:null,hitAt:null,guardAt:null,contactAt:null,hitGeneration:0,
    spawned:new Set(),targetState:null,targetPose:null,binding:null};
  f.sourceRun.vars['var:59']=0;f.sourceRun.vars['var:58']=0;
  f.move.motionDriven=true;f.move.sourceProgram=true;f.move.projectile=false;f.move.gravity=0;
  f.sourceTiming=true;f.sourceCollision=true;
}
export function advanceSourceAttack(f,arena,source){
  const run=f.sourceRun;if(!run||run.done)return;
  const profile=getCombat(source,f.id),previousAction=source.getAction(f.id,run.action),previousDuration=actionInfo(source,f).duration;
  const holdTail=profile.program?.[String(run.state)]?.repair?.holdLastAirborne&&(f.y>0||run.landedVelocity!==undefined);
  if(!holdTail&&Number.isFinite(previousDuration)&&previousDuration>0&&run.animTick>=previousDuration){
    const loop=previousAction?.loop??0;run.animTick=(previousAction?.frames||[]).slice(0,loop).reduce((sum,frame)=>sum+Math.max(0,frame.t),0)-1;run.animCycle++;
  }
  run.time++;run.animTick++;if(run.bindUntil===undefined||run.bindUntil<=run.time)run.binding=null;
  if(run.targetPose)run.targetPose.tick++;
  if(run.pendingState!==undefined){const next=run.pendingState;delete run.pendingState;if(!switchState(f,next,source))return;}
  for(let transition=0;transition<6;transition++){
    const state=profile.program?.[String(run.state)];if(!state){run.done=true;return;}
    let env=environment(f,arena,source);
    if(!run.entered){
      const h=state.header;if(h.type&&h.type.toUpperCase()!=='U')run.type=h.type.toUpperCase();if(h.physics&&h.physics.toUpperCase()!=='U')run.physics=h.physics.toUpperCase();
      if(h.anim!==undefined&&!run.entryOverride)setAnimation(run,number(evalValue(h.anim,env,undefined))??run.action,source,f.id);
      const velocity=numericList(h.velset,env);
      if(velocity[0]!==undefined)f.vx=velocity[0]*2*f.facing;
      if(velocity[1]!==undefined){f.vy=-velocity[1]*2;if(f.vy>0)f.y=Math.max(.1,f.y);}
      run.entered=true;
    }
    env=environment(f,arena,source);
    f.move.gravity=run.physics==='A'?(profile.physics?.gravity??.5)*2:0;
    f.crouching=run.type==='C';
    let changed=false;
    for(let index=0;index<state.controllers.length;index++){
      const c=state.controllers[index],p=c.params;
      env=environment(f,arena,source);
      if(c.persistent===0&&run.executed[index])continue;
      if(!conditions(c,env))continue;
      run.executed[index]=(run.executed[index]||0)+1;
      if(c.persistent>1&&(run.executed[index]-1)%c.persistent!==0)continue;
      if(applySourceEffect(c,f,arena,source,env,{evalValue,numericList}))continue;
      const val=(key,fallback)=>evalValue(p[key],env,fallback);
      if(c.type==='changestate'||c.type==='selfstate'){
        const next=number(val('value',undefined));if(next===undefined)continue;
        if(!switchState(f,next,source))return;changed=true;break;
      }else if(c.type==='changeanim'){setAnimation(run,number(val('value',undefined)),source,f.id,number(val('elem',1)));}
      else if(['velset','veladd','velmul'].includes(c.type)){
        for(const axis of ['x','y']){const n=number(val(axis,undefined));if(n===undefined)continue;
          const prop=axis==='x'?'vx':'vy',v=axis==='x'?n*2*f.facing:-n*2;
          f[prop]=c.type==='velset'?v:c.type==='veladd'?f[prop]+v:f[prop]*n;
        }if(f.vy>0)f.y=Math.max(.1,f.y);
      }else if(c.type==='posadd'||c.type==='posset'){
        const x=number(val('x',undefined)),y=number(val('y',undefined));
        if(x!==undefined)f.x=c.type==='posadd'?f.x+x*2*f.facing:x*2;
        if(y!==undefined)f.y=Math.max(0,c.type==='posadd'?f.y-y*2:-y*2);
      }else if(c.type==='hitdef')hitDefinition(c,f,arena,source,env,index);
      else if(c.type==='movehitreset'){run.hitAt=run.guardAt=run.contactAt=null;}
      else if(c.type==='nothitby'){f.invuln=Math.max(f.invuln,2);}
      else if(c.type==='gravity')f.vy-=(profile.physics?.gravity??.5)*2;
      else if(c.type==='statetypeset'){if(p.statetype||p.value)run.type=(p.statetype??p.value).toUpperCase();if(p.physics)run.physics=p.physics.toUpperCase();}
      else if(c.type==='turn')f.facing*=-1;
      else if(c.type==='poweradd'){const amount=Number(val('value',0))||0;if(amount>0)f.power=clamp(f.power+amount/10,0,f.maxPower);}
      else if(c.type==='varset'||c.type==='varadd'||c.type==='varrandom'){
        setSourceVariable(c,run.vars,env);
      }else if(c.type==='helper'||c.type==='projectile'||c.type==='explod')sourceChild(f,arena,source,c,env,index);
      else if(c.type==='superpause'){
        const duration=number(val('time',0))||0;if(duration&&!run.superPause){run.superPause=true;arena.hitstop=0;arena.superFreeze={owners:[f.side],remaining:duration};}
      }else if(c.type==='targetbind'&&f.lastHitTarget!==null){
        const xy=numericList(p.pos,env);run.binding={x:xy[0]??0,y:xy[1]??0,...(run.targetPose?{pose:run.targetPose}:{})};
        const duration=number(val('time',1));run.bindUntil=duration<0?Infinity:run.time+duration;
      }else if(c.type==='targetstate'&&f.lastHitTarget!==null){
        const targetState=number(val('value',undefined));if(targetState!==undefined){run.targetState=targetState;run.targetPose=targetPose(profile,targetState,source,arena.fighters[f.lastHitTarget]);}
      }else if(c.type==='targetlifeadd'&&f.lastHitTarget!==null){
        const value=number(val('value',undefined));if(value<0){
          run.hit={id:`damage:${run.occurrence}:${index}:${run.time}`,event:`state${run.state}.damage${index}`,targetOnly:true,move:{damage:-value,capture:false,unblockable:true,launch:0,push:0,sourceHitSpark:false,sourceHitPause:[0,0],nonLethal:Number(val('kill',1))===0}};
        }
      }
    }
    if(changed)continue;
    if(run.physics==='S'&&f.y===0)f.vx*=profile.physics?.standFriction??.85;
    // A declared finite AIR with no state exit must return control; indefinite
    // cels rely on their explicit source landing/contact transitions instead.
    const info=actionInfo(source,f);
    if(!state.hasExit&&Number.isFinite(info.duration)&&run.animTick>=info.duration)run.done=true;
    if(f.stateFrame>1200)run.done=true; // Bound malformed/unsupported source loops.
    delete run.landedVelocity;
    delete run.landedPosition;
    return;
  }
  run.done=true;
}
function targetPose(profile,stateId,source,target){
  const state=profile.program?.[String(stateId)];if(!state)return null;
  const c=state.controllers.find(c=>c.type==='changeanim2'||c.type==='changeanim');
  const key=Number(c?.params.value??state.header.anim);if(!Number.isFinite(key))return null;
  return {source:c?.type==='changeanim2'?profile.id:'target',action:key,tick:0};
}
export function sourceContact(f,target,move,hit,blocked,source){
  const run=f.sourceRun;if(!run||!f.move?.sourceProgram||hit.attackSerial!==f.attackSerial)return;
  run.contactAt=run.time;
  if(blocked)run.guardAt=run.time;else{
    run.hitAt=run.time;
    if(move.sourceTargetState>=200){run.targetState=move.sourceTargetState;run.targetPose=targetPose(getCombat(source,f.id),move.sourceTargetState,source,target);}
    if(move.sourceAttackerState>=200)run.pendingState=move.sourceAttackerState;
  }
}
export function sourceSelection(f){const run=f.sourceRun;return run&&!run.done?{key:run.action,tick:Math.max(0,run.animTick),loop:false}:null;}
export function sourceHitEvent(f){return f.sourceRun?.hit??null;}

export function resolveSourceCommand(arena,player,button,source){
  const f=arena.fighters[player],profile=getCombat(source,f.id);if(!profile?.strict)return undefined;
  const input=arena.inputs[player],direction=arena.directionFor(player);
  for(const command of profile.commands||[]){
    if(!command.buttons?.includes(button))continue;
    if(command.air===true&&f.y<=0||command.air===false&&f.y>0)continue;
    if(command.simultaneous?.some(b=>!input.held.has(b)))continue;
    if(command.charge){
      const kind=command.charge.direction==='down'?'down':'back',required=command.charge.ticks;
      const held=kind==='down'?input.downCharge:input.backCharge;
      const released=kind==='down'?input.lastDownCharge:input.lastBackCharge;
      const releasedAt=kind==='down'?input.lastDownChargeTick:input.lastBackChargeTick;
      if(held<required&&!(arena.tick-(releasedAt??-1000)<=10&&released>=required))continue;
    }
    if(command.pattern?.length&&!arena.hasMotion(player,command.pattern,command.time||32))continue;
    if(command.holdDir&&direction.dir!==command.holdDir)continue;
    const move=profile.moves[command.move];if(!move)continue;
    return `source:${command.move}`;
  }
  return button;
}
export function sourceMoveDefinition(source,f,attack,button,variant){
  const profile=getCombat(source,f.id);if(!profile?.strict)return undefined;
  let key=String(attack).startsWith('source:')?attack.slice(7):profile.normalMoves?.[attack]?.[variant];
  if(!key)key=profile.shortcuts?.[attack];
  let move=profile.moves?.[key];
  if(move?.strong&&['hp','hk'].includes(button)){key=move.strong;move=profile.moves[key]??move;}
  return move?{...move,key}:null;
}
