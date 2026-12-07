// Small, explicit CNS animation adapters. AIR cel durations remain unchanged.
// Source: Ikaruga KOF98 packages (Terry-H.cns, Ryo-H.cns/Ryo-S.cns) and
// Ehnyd 98Mai/98Leona (04_DMs.cns). See assets/restored/provenance.json.
// World units are twice native pixels; positive world y/velocity points up.
// These adapters reproduce selected animation/launch/landing/binding transitions,
// not the full CNS damage, helper, or super-pause controller system.

// Tick is the one-based core stateFrame. x/y are offsets from the fighter's
// foot in world units; x is multiplied by facing by the projectile spawner.
// Weak/default actions are used by the current move map. Strong Iori/Mai use
// the same launch tick; strong Terry uses20 and strong Ryo uses16 instead.
export const PROJECTILE_EVENTS = Object.freeze({
  'iori.yamiBarai': {tick:10, x:96, y:0},      // AIR1000 elem4+1; Helper1020
  'terry.powerWave': {tick:16, x:0, y:0},       // AIR1000 elem7+1; Helper1020
  'mai.kachosen': {tick:15, x:90, y:110},       // AIR1000 elem5; Projectile1050
  'ryo.koouken': {tick:11, x:4, y:0},          // AIR1000 elem4+1; Helper1005/Explod1002
  'leona.balticLauncher': {tick:10, x:96, y:192} // AIR1300 elem2; Helper1310
});

// Segment contract:
// duration:number consumes that many source ticks. apex/land/contact wait for
// physics/contact after minTicks. startTick continues a split AIR action
// without replaying its prefix. next=-1 ends the plan. nextOnHit means an actual
// unguarded hit; nextOnGuard is explicit. Events use one-based action-local ticks.
// bind is a native-pixel target offset; bindToTarget aligns the attacker once
// on phase entry, relative to the captured target's facing and foot position.
// Damage overrides remain authored values unless explicitly sourced below.
const PLANS = {
  'iori.yaotome': {
    source:'Iori-H.cns:3000(MoveHit)→3020→3021; whiff/MoveGuarded→3001',
    notes:[
      'The source rush starts at action tick35 and lasts through tick50. Guarding takes the recovery route.',
      '3020 binds the captured target48 native pixels ahead; its seven hit definitions follow source cels6/10/17/26/32/37/44.',
      '3021 binds at32 then24 native pixels. Its tick58 uses captured-target damage because the source uses TargetLifeAdd without a collision box.',
      'Per-hit damage, generic victim hit poses and global hitstop remain browser approximations.'
    ],
    segments:[
      {action:3000,duration:34,enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true},hit:false},
      {action:3000,startTick:34,duration:16,enter:{vx:18,vy:0,gravity:0,ground:true},hit:true,nextOnHit:3,nextOnGuard:2,next:2,
        events:[{tick:35,duration:16,id:'catch',move:{damage:1,chip:0,launch:0,push:0,stun:40,blockstun:20,nonLethal:true}}]},
      {action:3001,duration:40,enter:{vx:18,vy:0,gravity:0,ground:true},drag:.9,hit:false,next:-1},
      {action:3020,duration:95,enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true},bind:{x:48,y:0},hit:true,
        events:[10,18,32,50,62,72,86].map((tick,n)=>({tick,duration:2,id:`strike-${n+1}`,move:{damage:35,chip:0,launch:0,push:0,stun:20,nonLethal:true}}))},
      {action:3021,duration:16,enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true},bind:{x:32,y:0},hit:false},
      {action:3021,startTick:16,duration:41,enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true},bind:{x:24,y:0},hit:false},
      {action:3021,startTick:57,duration:28,enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true},hit:true,next:-1,
        events:[{tick:58,duration:1,id:'finish',targetOnly:true,move:{damage:160,chip:0,launch:11,push:40,stun:48}}]}
    ]
  },
  'mai.hououNoMai': {
    source:'98Mai/04_DMs.cns:3100→3101(apex)→3102(land)→3103',
    notes:[
      '3101 has13 finite ticks, then holds its final cel until ascent ends.',
      '3102 repeats its8 source cels while descending.',
      'The browser snaps to its ground plane instead of the source PosY>=24 threshold; landing can differ by a few ticks.'
    ],
    segments:[
      {action:3100, duration:30, enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true}, hit:false},
      {action:3101, duration:'apex', minTicks:13, enter:{vx:4,vy:16.8,gravity:.6}, hit:false},
      {action:3102, duration:'land', minTicks:8, loop:true, enter:{vx:9,vy:-6,gravity:.8}, hit:true},
      {action:3103, duration:26, enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true}, hit:false, next:-1}
    ]
  },
  'leona.vSlasher': {
    source:'98Leona/04_DMs.cns:3000→3010(on hit)→3011→3012; miss→3005',
    notes:[
      'The airborne startup freezes position for30 source ticks, then action3000 loops from its fourth cel while diving. Only an actual hit enters3010; guarded contact continues to the miss landing.',
      'The source dive captures for0 damage/5 guard damage. State3010 binds to the target foot at20 native pixels and grounds Leona against a grounded target; its V effect precedes the separate220/1 rebound hit.',
      'Hit branch3011 has21 finite ticks, then holds until landing. Native gravity is0.54.',
      'The browser ground plane replaces the source PosY>=10 threshold. The rebound is restricted to the captured target; victim hit-pause, pushback and MAX scaling remain browser approximations.'
    ],
    segments:[
      {action:3000, duration:30, enter:{vx:0,vy:0,gravity:0,freeze:true}, hit:false},
      {action:3000, startTick:30, duration:'contact', minTicks:0, loop:true, enter:{vx:12,vy:-15,gravity:0}, hit:true, nextOnHit:2, nextOnLand:5,
        events:[{tick:31,duration:6,id:'capture',move:{capture:true,damage:0,chip:5,launch:0,push:0,stun:40,blockstun:10,noMeter:true}}]},
      {action:3010, duration:16, enter:{vx:0,vy:0,gravity:0,freeze:true}, bindToTarget:{x:20,y:0}, hit:false},
      {action:3011, duration:'land', minTicks:21, enter:{vx:8,vy:22,gravity:1.08}, hit:true,
        events:[{tick:1,duration:9,id:'finish',targetOnly:true,move:{damage:220,chip:1,launch:16,push:43,stun:20,noMeter:true}}]},
      {action:3012, duration:12, enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true}, hit:false, next:-1},
      {action:3005, duration:30, enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true}, hit:false, next:-1}
    ]
  },
  'terry.highAngleGeyser': {
    source:'Terry-H.cns:3100→3101(launch at element2)→3102',
    notes:[
      '3100 rush begins at source tick30 and ends with its43-tick action.',
      '3101 launches at source tick3; startTick preserves that delayed event and all28 finite ticks before its hold.',
      'The final source geyser is helper3120; this plan preserves the fighter animation, while helper damage remains a browser approximation.'
    ],
    segments:[
      {action:3100, duration:30, enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true}, hit:false},
      {action:3100, startTick:30, duration:13, enter:{vx:25,vy:0,gravity:0,ground:true}, hit:true},
      {action:3101, duration:3, enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true}, hit:true},
      {action:3101, startTick:3, duration:'land', minTicks:25, enter:{vx:6,vy:12,gravity:.8}, hit:true},
      {action:3102, duration:44, enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true}, hit:false, next:-1}
    ]
  },
  'ryo.ryuukoRanbu': {
    source:'Ryo-H.cns:3100→3120(on contact)→3121→Ryo-S.cns1111; miss→3105',
    notes:[
      'The rush begins at source tick39, may enter the combo on contact, and otherwise ends at tick52.',
      '3121 launches at source tick15, preserves its49 finite ticks, then holds until landing; the successful landing action is1111, not3125.',
      'The source normal-mode condition permits both actual hits and guarded contact to enter the combo.',
      'Once the combo starts, its visual route completes. Source target binding, per-hit damage and the failed-combo3125 exit are not interpreted here.'
    ],
    segments:[
      {action:3100, duration:39, enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true}, hit:false},
      {action:3100, startTick:39, duration:13, enter:{vx:20,vy:2,gravity:.3}, hit:true, nextOnHit:4, nextOnGuard:4, next:2},
      {action:3105, duration:23, enter:{vx:20,vy:0,gravity:0,ground:true}, hit:false},
      {action:3105, startTick:23, duration:9, enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true}, hit:false, next:-1},
      {action:3120, duration:133, enter:{vx:2,vy:0,gravity:0,ground:true}, hit:true},
      {action:3121, duration:15, enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true}, hit:true},
      {action:3121, startTick:15, duration:'land', minTicks:34, enter:{vx:10,vy:21,gravity:1}, hit:true},
      {action:1111, duration:12, enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true}, hit:false, next:-1}
    ]
  }
};

export function createMotionPlan(f){
  const key=f.moveKey;
  if(key==='kyo.kototsuki'){
    const strong=!!f.move?.strong,elbow=strong?23:18;
    const pose={source:'kyo',action:1420};
    return {key,source:'Kyo-S.cns:1400/1410→1405(MoveContact)→1406(actual grab hit)→1407;miss1401',
      notes:['The running body has no attack. It approaches within64 native pixels before the tick9–12 elbow.',
        'Both elbow hit and guard enter the reach animation. Only an actual tick12–14 grab enters the lift/explosion; guarded reaches recover without capture.',
        'AIR1420 is a ChangeAnim2 victim pose: use its timeline with the captured character own sprites.',
        'The source explosion damages at1407/tick25; tick26 lowers the target, then tick27 releases it. Browser damage budgets and hit-pause remain approximate.'],
      segments:[
        {action:1400,duration:5,enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true},hit:false},
        {action:1400,startTick:5,duration:strong?25:17,loop:true,enter:{vx:17,vy:0,gravity:0,ground:true},hit:false,
          nextOnNear:{distance:64,next:3},next:2},
        {action:1401,duration:12,enter:{vy:0,gravity:0,ground:true},drag:.65,hit:false,next:-1},
        {action:1405,duration:8,enter:{vy:0,gravity:0,ground:true},drag:.97,hit:false},
        {action:1405,startTick:8,duration:4,drag:.8,hit:true,nextOnHit:7,nextOnGuard:7,next:5,
          events:[{tick:9,duration:4,id:'elbow',move:{damage:elbow,chip:10,launch:0,push:12/.28,stun:40,blockstun:22}}]},
        {action:1405,startTick:12,duration:13,drag:.8,hit:false},
        {action:1405,startTick:25,duration:11,enter:{vx:0,vy:0,gravity:0,ground:true},hit:false,next:-1},
        {action:1406,duration:38,enter:{vx:0,vy:0,gravity:0,ground:true,resetContact:true},hit:true,nextOnHit:10,
          events:[{tick:12,duration:3,id:'grab',move:{capture:true,damage:0,chip:0,launch:0,push:0,stun:40,blockstun:17,noMeter:true,
            sourceHitSpark:{action:6021,x:-25,y:-60},sourceGuardSpark:{action:6012,x:-25,y:-60}}}]},
        {action:1406,startTick:38,duration:4,enter:{x:16,vx:0,vy:0,gravity:0,ground:true},hit:false},
        {action:1406,startTick:42,duration:7,enter:{x:16,vx:0,vy:0,gravity:0,ground:true},hit:false,next:-1},
        {action:1407,duration:4,enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true},bind:{x:75,y:-87,pose},hit:false},
        {action:1407,startTick:4,duration:20,enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true},bind:{x:72,y:-110,pose},hit:false},
        {action:1407,startTick:24,duration:1,enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true},bind:{x:72,y:-110,pose},hit:true,
          events:[{tick:25,duration:1,id:'finish',targetOnly:true,move:{damage:135-elbow,chip:0,launch:0,push:0,stun:48,noMeter:true,hitAirAction:5051,hitAirFallback:5030,hitGravity:1.1,sourceHitSpark:false}}]},
        {action:1407,startTick:25,duration:1,enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true},bind:{x:72,y:-48,pose:{source:'target',action:5051,fallbackAction:5030,tick:0}},hit:false},
        {action:1407,startTick:26,duration:38,enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true},hit:false,
          releaseTarget:{action:5051,fallbackAction:5030,vx:4,vy:24,gravity:1.1,knockdown:true}},
        {action:1407,startTick:64,duration:4,enter:{x:16,vx:0,vy:0,gravity:0,freeze:true,ground:true},hit:false},
        {action:1407,startTick:68,duration:8,enter:{x:16,vx:0,vy:0,gravity:0,freeze:true,ground:true},hit:false,next:-1}
      ]};
  }
  if(key==='leona.grandSaber'){
    const strong=!!f.move?.strong,action=strong?1101:1100,start=strong?14:9;
    return {key,source:'98Leona/03_Specials.cns:1100/1101→1110/1111 near;1105/1106 miss',
      notes:['Only a moving run within50 native body-distance pixels enters the slash. The strong run lasts10 source ticks longer.',
        'Standing friction0.8 comes from01_Main.cns. Opponent spacing uses the browser body width; Sonic Kick is outside the mapped move set.'],
      segments:[
        {action,duration:start,enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true},hit:false},
        {action,startTick:start,duration:strong?21:16,loop:true,enter:{vx:16,vy:0,gravity:0,ground:true},hit:false,
          nextOnNear:{distance:50,next:3},next:2},
        {action:strong?1106:1105,duration:strong?27:24,enter:{vy:0,gravity:0,ground:true},drag:.8,hit:false,next:-1},
        {action:strong?1111:1110,duration:strong?30:29,enter:{vy:0,gravity:0,ground:true},drag:.8,hit:true,next:-1}
      ]};
  }
  if(key==='leona.balticLauncher'&&f.move?.strong){
    return {key,source:'98Leona/03_Specials.cns:1305(element3 launches)→1306 on landing',
      notes:['The strong launcher creates its helper at action tick20 and rises with native velocity3,-7 and gravity0.38.',
        'AIR1305 holds its final cel until landing. Source helper multi-hit counters and victim hit-pause remain approximations.'],
      segments:[
        {action:1305,duration:19,enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true},hit:false},
        {action:1305,startTick:19,duration:'land',minTicks:19,enter:{vx:6,vy:14,gravity:.76},hit:false},
        {action:1306,duration:18,enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true},hit:false,next:-1}
      ]};
  }
  const plan=PLANS[key];
  if(!plan)return null;
  return {key,source:plan.source,notes:[...plan.notes],segments:plan.segments.map(s=>({...s,enter:s.enter?{...s.enter}:undefined}))};
}
