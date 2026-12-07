// Small, explicit CNS animation adapters. AIR cel durations remain unchanged.
// Source: Ikaruga KOF98 packages (Terry-H.cns, Ryo-H.cns/Ryo-S.cns) and
// Ehnyd 98Mai/98Leona (04_DMs.cns). See assets/restored/provenance.json.
// World units are twice native pixels; positive world y/velocity points up.
// These adapters reproduce animation/launch/landing transitions, not the full
// CNS target-binding, damage, helper, or super-pause controller system.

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
// without replaying its prefix. next=-1 ends the plan. nextOnHit may interrupt
// a finite contact window as well as a duration:'contact' phase.
const PLANS = {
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
      'The airborne startup freezes position for30 source ticks, then action3000 loops from its fourth cel while diving.',
      'Hit branch3011 has21 finite ticks, then holds until landing. Native gravity is0.54.',
      'The browser ground plane replaces the source PosY>=10 threshold; target binding and hit-pause remain browser approximations.'
    ],
    segments:[
      {action:3000, duration:30, enter:{vx:0,vy:0,gravity:0,freeze:true}, hit:false},
      {action:3000, startTick:30, duration:'contact', minTicks:0, loop:true, enter:{vx:12,vy:-15,gravity:0}, hit:true, nextOnHit:2, nextOnLand:5},
      {action:3010, duration:16, enter:{vx:0,vy:0,gravity:0,freeze:true}, hit:false},
      {action:3011, duration:'land', minTicks:21, enter:{vx:8,vy:22,gravity:1.08}, hit:true},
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
      'The web adapter enters the combo on a confirmed hit. The source normal-mode condition also permits guarded contact.',
      'Once the combo starts, its visual route completes. Source target binding, per-hit damage and the failed-combo3125 exit are not interpreted here.'
    ],
    segments:[
      {action:3100, duration:39, enter:{vx:0,vy:0,gravity:0,freeze:true,ground:true}, hit:false},
      {action:3100, startTick:39, duration:13, enter:{vx:20,vy:2,gravity:.3}, hit:true, nextOnHit:4, next:2},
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
  const plan=PLANS[key];
  if(!plan)return null;
  return {key,source:plan.source,notes:[...plan.notes],segments:plan.segments.map(s=>({...s,enter:s.enter?{...s.enter}:undefined}))};
}
