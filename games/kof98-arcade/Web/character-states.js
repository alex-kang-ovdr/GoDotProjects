// Basic character state data, taken from the same pinned CNS/AIR packages as
// assets/restored/provenance.json. These are community source timings, not a
// claim of a ROM-accurate interpreter. Sampling is read-only and zero-based.
// This module does not move a fighter or change its gameplay state.

const state=(action,duration,extra={})=>({action,duration,loop:false,...extra});
function states({family,introBody,introDuration=introBody,introDelay=0,winTime,
  getupTime,downTime,jumpStart=4,land=4,crouch=4,backstepLoop=false,backstepLand=3}){
  return {
    family,
    idle:state(0,null,{loop:true}),walk:state(20,null,{loop:true}),
    walkBack:state(21,null,{loop:true}),run:state(100,null,{loop:true}),
    crouchStart:state(10,crouch,{controlAt:crouch}),
    crouch:state(11,null,{loop:true}),crouchEnd:state(12,crouch,{controlAt:crouch}),
    jumpStart:state(40,jumpStart,{controlAt:jumpStart}),
    land:state(47,land,{controlAt:family==='ikaruga'?0:3}),
    backstep:state(105,null,{loop:backstepLoop}),
    backstepLand:state(106,backstepLand,{controlAt:backstepLand}),
    down:state(5110,downTime),downTime,
    getup:state(5120,getupTime,{controlAt:getupTime}),
    ko:state(5110,null),
    intro:state(191,introDuration,{bodyDuration:introBody,firstRoundDelay:introDelay}),
    win:state(181,winTime),
    guard:{stand:130,crouch:131,air:132},
    guardHit:{stand:150,crouch:151,air:152}
  };
}

// Ikaruga intro191: on RoundNo1 the controller resets element1 through Time48.
// Its final idle cel has t=-1, but CNS exits after four ticks in that element.
// bodyDuration below is the finite AIR prefix plus that explicit four-tick hold.
// duration includes the first-round delay; later rounds may use bodyDuration.
// Win durations use the inclusive normal-round `roundnotover` intervals plus1:
// Kyo/Terry/Ryo0..220, Iori0..340; Mai0..250; Leona's selected AIR181 is CNS182,
// whose normal-round interval is0..350. Match-result HUD helpers are not run.
export const CHARACTER_STATES={
  kyo:states({family:'ikaruga',introBody:102,introDuration:150,introDelay:48,winTime:221,getupTime:26,downTime:12}),
  iori:states({family:'ikaruga',introBody:95,introDuration:143,introDelay:48,winTime:341,getupTime:28,downTime:12}),
  terry:states({family:'ikaruga',introBody:114,introDuration:162,introDelay:48,winTime:221,getupTime:25,downTime:12,jumpStart:5,land:5}),
  mai:states({family:'ehnyd',introBody:186,winTime:251,getupTime:20,downTime:40,crouch:2}),
  leona:states({family:'ehnyd',introBody:291,winTime:351,getupTime:28,downTime:60,backstepLoop:true,backstepLand:7}),
  ryo:states({family:'ikaruga',introBody:152,introDuration:200,introDelay:48,winTime:221,getupTime:21,downTime:12})
};
CHARACTER_STATES.iori.win.loop=true; // AIR181 explicitly loops only its final two cels.
CHARACTER_STATES.iori.backstep.duration=19; // CNS105 exits at AnimTime0, before its AIR loop.
CHARACTER_STATES.mai.intro.source='01_Main.cns191: AIR191, exit at AnimTime0';
CHARACTER_STATES.leona.intro.source='01_Main.cns192: grounded intro route uses AIR191';
CHARACTER_STATES.leona.intro.note='The alternative CNS191/AIR190 intro needs a jump and accessory helpers; it is not flattened onto the ground.';
CHARACTER_STATES.leona.win.source='01_Main.cns182 uses AIR181, roundnotover through Time350';
CHARACTER_STATES.leona.backstepLand.note='AIR106 lasts3 ticks, but CNS106 holds that final cel until Time7.';
for(const id of ['kyo','iori','terry','ryo']){
  CHARACTER_STATES[id].intro.source=`${id}-KOF98 character CNS191: first-round reset through Time48; final element time>=4`;
  CHARACTER_STATES[id].down.note='common_kof.cns5110 uses sysvar(2)>=12, overriding Constants.cns liedown.time50. Recovery/quick-rise branches are not fully interpreted.';
  CHARACTER_STATES[id].land.note='common_kof.cns52→53 gives ordinary landing control at Time0; guarded/attack landing restrictions are separate.';
}
CHARACTER_STATES.mai.down.note='01_Main.cns Data.liedown.time40; common engine lie-down lifecycle.';
CHARACTER_STATES.leona.down.note='01_Main.cns Data.liedown.time60; UM.cns5110/5120 supply source body actions.';

// All values below are NATIVE pixels per source tick. y/vy are positive DOWN;
// the browser converts x/vx by*2 and y/vy by*-2, gravity by*2. Do not compare
// these directly with the old authored world-unit movement speeds.
// Ikaruga normal/hyper jumps share vertical speed; run/down-up only multiplies
// horizontal speed by1.5. Their state55 hop sets vy=-8 and uses AIR49.
function ikarugaPhysics(jumpY,gravity,jumpX,run,backX,backY,backGravity,drag,runStartTicks=3){
  return {size:{front:15,back:16,airFront:11,airBack:12},walkFwd:2.8,walkBack:-2.8,runFwd:run,runStartTicks,runMinTicks:14,
    jump:{vy:jumpY,fwd:jumpX,back:-jumpX},hop:{vy:-8,action:49},
    runJump:{vy:jumpY,fwd:jumpX*1.5,back:-jumpX*1.5},gravity,
    standFriction:.85,crouchFriction:.82,
    backstep:{vx:backX,vy:backY,gravity:backGravity,drag,startTicks:3,landTicks:3},
    source:'Constants.cns [Velocity]/[Movement]; common_kof.cns40/55/100/105/106'};
}
export const CHARACTER_PHYSICS={
  kyo:ikarugaPhysics(-10,.61,3.2,7,-12,-4,.54,.9),
  iori:ikarugaPhysics(-9.8,.64,3,7,-12,-3.5,.5,.92,1),
  terry:ikarugaPhysics(-10,.56,3.5,7,-10,-4.2,.62,.9),
  ryo:ikarugaPhysics(-10,.59,3,6.5,-12,-4,.55,.9),
  mai:{size:{front:20,back:20,airFront:15,airBack:15},walkFwd:3.4,walkBack:-3.4,runFwd:6.4,runStartTicks:3,runMinTicks:10,
    jump:{vy:-9.5,fwd:3.2,back:-3},hop:{vy:-6},
    runJump:{vy:-9.5,fwd:5,back:-4.8},gravity:.5,standFriction:.85,crouchFriction:.82,
    backstep:{vx:-6,vy:-3.8,gravity:.4,drag:1,startTicks:3,landTicks:3},
    source:'01_Main.cns [Velocity]/[Movement],40/100/105/106'},
  leona:{size:{front:18,back:17,airFront:12,airBack:12},walkFwd:2.4,walkBack:-2.2,runFwd:5.5,runStartTicks:0,runMinTicks:0,
    jump:{vy:-8.5,fwd:3.5,back:-3},hop:{vy:-6},
    runJump:{vy:-8.5,fwd:4,back:-3},gravity:.54,standFriction:.8,crouchFriction:.8,
    backstep:{vx:-5,vy:-3.5,gravity:.54,drag:1,startTicks:0,landTicks:7},
    declaredJumpY:{directional:-8.89,runJump:-9},
    note:'State40 sets y from const(velocity.jump.y) and overrides only run-jump x. Directional/runjump y constants are not used by that controller.',
    source:'01_Main.cns [Velocity]/[Movement],40/100/105/106'}
};
CHARACTER_PHYSICS.iori.backstep.duration=19;

// Source reaction mapping, from common_kof.cns5000/5001/5010/5011 and the same
// standard AIR numbering in the Ehnyd packages. `animtype` is a HitDef reaction
// strength, not the pressed attack button: Light=0, Medium=1, Hard=2. GroundType
// High selects head5000, Low selects body5010; a crouching target uses5020.
// Ikaruga also reverses High/Low selection for a rear hit; pass hitAction when
// the caller has enough metadata to implement that source-facing distinction.
//
//                  first AIR action       subsequent recovery AIR
// head/high         5000,5001,5002          5005,5006,5007
// body/low          5010,5011,5012          5015,5016,5017
// crouching         5020,5021,5022          5025,5026,5027
//
// The first action runs through its actual positive frame holds. Once it ends,
// CNS5001/5011 chooses action+5; that action's final -1 hold remains indefinite
// until gameplay hitstun ends. During global hitstop, the caller leaves the
// state clock at0, preserving the initial shake cel rather than advancing it.
export const HIT_REACTIONS={
  head:{impact:[5000,5001,5002],recover:[5005,5006,5007]},
  body:{impact:[5010,5011,5012],recover:[5015,5016,5017]},
  crouch:{impact:[5020,5021,5022],recover:[5025,5026,5027]},
  air:{rise:5050,fall:5060},groundImpact:5100,down:5110,getup:5120
};

const clock=value=>Math.max(0,Math.floor(Number(value)||0));
const action=(source,id,key)=>source?.getAction?.(id,key)??null;
const duration=a=>(a?.frames||[]).reduce((sum,frame)=>sum+(frame.t<0?Infinity:Math.max(0,frame.t)),0);
const choose=(f,source,key,tick,loop=false,extra={})=>action(source,f.id,key)?.frames?.length?{key,tick:clock(tick),loop,...extra}:undefined;

// Required metadata: f.state/stateFrame and existing facing/vx/y/vy flags.
// Optional clocks are also zero-based:
// - introFirstRound=false suppresses the first-round source reset delay.
// - introDelay overrides that delay when a caller chooses its own intro route.
// - locomotionTick can reset a walk/run/backward animation when its mode changes.
// - hitAnimType / hitLocation (or exact hitAction) choose a source reaction.
// - hitFallTick selects the optional5060 descent action from its own tick0.
// - repairMaiJumpTail + jumpTailTick explicitly enable the documented repair.
export function selectCharacterState(f,source){
  const cfg=source?.data?.[f.id]?.combat?.states??CHARACTER_STATES[f.id];if(!cfg)return undefined;
  const tick=clock(f.stateFrame);
  if(f.state==='intro'){
    const intro=cfg.intro,delay=f.introDelay??(f.introFirstRound===false?0:intro.firstRoundDelay);
    const bodyTick=Math.max(0,tick-delay);
    if(tick>=delay+intro.bodyDuration)return choose(f,source,0,tick-delay-intro.bodyDuration,true);
    return choose(f,source,intro.action,bodyTick,false);
  }
  if(f.state==='win')return choose(f,source,f.winAction??cfg.win.action,tick,cfg.win.loop);
  if(f.state==='walk'){
    const key=f.running?(cfg.run?.action??100):f.walkBack?(cfg.walkBack?.action??21):(cfg.walk?.action??20);
    return choose(f,source,key,f.locomotionTick??tick,true);
  }
  if(f.state==='idle')return choose(f,source,cfg.idle?.action??0,tick,true); // Local clock, not lifetime animTick.
  if(f.state==='jump'){
    const direction=f.jumpDirection??((f.vx||0)*(f.facing||1));
    let key=f.jumpAction??(direction>.2?(cfg.jumpForward?.action??42):direction<-.2?(cfg.jumpBack?.action??43):(cfg.jump?.action??41));
    if(['hop','hyperhop'].includes(f.jumpType)&&action(source,f.id,49))key=49;
    // The Mai package's41/042/043 contains a middle -1, then four otherwise
    // unreachable descent cels. CNS50 attempts Anim+3, but44/45/46 are absent.
    // This is an OPTIONAL browser repair, not an invented source action ID.
    // MotionSource must sample frames.slice(startFrame) when this is returned.
    if(f.id==='mai'&&f.repairMaiJumpTail===true&&Number.isFinite(f.jumpTailTick))
      return choose(f,source,key,f.jumpTailTick,false,{startFrame:4,repair:'mai-jump-tail'});
    return choose(f,source,key,tick,!action(source,f.id,key)?.frames.some(frame=>frame.t<0));
  }
  if(f.state==='block'||f.state==='guard'){
    const table=f.state==='block'?cfg.guardHit:cfg.guard;
    if(!table)return undefined;
    return choose(f,source,table[f.y>0?'air':f.crouching?'crouch':'stand'],tick,false);
  }
  if(f.state==='hit'){
    if(f.y>0||f.knockdown){
      const fall=f.hitFallAction??5060;
      if(Number.isFinite(f.hitFallTick)&&action(source,f.id,fall))return choose(f,source,fall,f.hitFallTick);
      return choose(f,source,f.hitAirAction??5050,tick);
    }
    const named={light:0,medium:1,hard:2};
    const strength=Math.max(0,Math.min(2,Math.trunc(named[f.hitAnimType]??(Number(f.hitAnimType)||0))));
    const location=f.hitLocation??(f.crouching?'crouch':f.hitGroundType===2?'body':'head');
    const table=HIT_REACTIONS[location]??HIT_REACTIONS.head;
    const key=f.hitAction??table.impact[strength],first=action(source,f.id,key),end=duration(first);
    if(tick>=end&&action(source,f.id,key+5))return choose(f,source,key+5,tick-end,false);
    return choose(f,source,key,tick,false);
  }
  if(f.state==='ko'&&f.y>0)return choose(f,source,5050,tick);
  if(f.state==='groundImpact')return choose(f,source,5100,tick);
  if(['jumpStart','land','getup','down','ko','backstep','backstepLand','crouchStart','crouch','crouchEnd'].includes(f.state)){
    const selected=cfg[f.state];return selected?choose(f,source,selected.action,tick,selected.loop):undefined;
  }
  return undefined;
}
