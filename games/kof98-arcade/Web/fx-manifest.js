// Source cel effects extracted from the six supplied MUGEN CNS/AIR packages.
// Art: SNK. Package provenance and reconstruction limits: docs/fx-sources.md.
// All x/y and velocity values here are NATIVE pixels: +x facing right, +y DOWN.
// atTick1 is ONE BASED within atAction, including any motion-plan startTick.
// life is a finite number of 60 Hz ticks. Never hold a finished FX's last cel.
// An id fires once per attack, even when a motion plan splits the same action.
// Unless specified, use original RGBA plus each AIR frame's blend mode.

const fx = (id, action, atAction, atTick1, x, y, life, extra = {}) => ({
  id, action, atAction, atTick1, x, y, life,
  bind:'world', layer:'front', ...extra
});
const common = (id, action, life, extra = {}) =>
  fx(id, action, undefined, 1, 0, 0, life, extra);

// Helper7000 is spawned at the move-specific event below. Its screen planes
// sit BEHIND fighters and are opaque source palette colors, not additive glow.
// 7005/7006 are full320x240 source images; color permits a pixel-exact fill.
function ikarugaStartup(id, body, tick, x, y, white = '#ffffff') {
  const extra={startup:true,ignoreHitstop:true};
  return [
    fx(`${id}.white`,7005,body,tick,0,0,4,{...extra,kind:'screen',color:white,layer:'behind',loop:true}),
    fx(`${id}.black`,7006,body,tick+4,0,0,24,{...extra,kind:'screen',color:'#000000',layer:'behind',loop:true}),
    fx(`${id}.gather`,7000,body,tick+4,x,y,13,{...extra,maxAction:7010,layer:'behind'}),
    fx(`${id}.burst`,7001,body,tick+12,x,y,17,{...extra,maxAction:7011})
  ];
}

export const MOVE_FX = Object.freeze({
  'kyo.aragami': [fx('aragami.flame',1602,1600,12,96,-68,28,{removeOnHit:true})],
  'kyo.dokugami': [fx('dokugami.flame',1602,1700,18,96,-76,28,{removeOnHit:true})],
  'kyo.konokizu': [fx('konokizu.flame',1607,1605,8,72,-80,28,{removeOnHit:true})],
  'kyo.rekka1': [fx('rekka1.flame',1607,1605,8,72,-80,28,{removeOnHit:true})],
  'kyo.yanosabi': [fx('yanosabi.flame',1326,1610,10,72,-64,28,{removeOnHit:true})],
  'kyo.tsumiyomi': [fx('tsumiyomi.flame',1607,1710,11,84,-80,28,{removeOnHit:true})],
  'kyo.nanase': [],
  'kyo.batsuyomi': [],
  'kyo.oniyaki': [
    fx('oniyaki.lower',1120,1100,10,0,0,29,{removeOnHit:true}),
    fx('oniyaki.upper',1121,1100,32,0,0,29,{removeOnHit:true})
  ],
  'kyo.orochinagi': [
    ...ikarugaStartup('orochinagi',3000,2,24,-112,'#f8f8f8'),
    fx('orochinagi.hand.start',165,3000,5,40,-96,3,{bind:'fighter'}),
    // The current body map has one6-tick3001 charge cycle. The source can hold
    // that state up to90ticks; this finite29-tick segment matches this adapter.
    fx('orochinagi.hand.charge',165,3000,8,24,-112,29,{bind:'fighter',loop:true,startTick:3}),
    fx('orochinagi.hand.release',166,3005,1,6,-60,20,{bind:'fighter'}),
    fx('orochinagi.ignition',3025,3005,14,0,0,30,{bind:'fighter',removeOnHit:true}),
    fx('orochinagi.wave',3020,3005,19,0,0,44,{
      bind:'fighter',damage:true,exclusiveDamage:true,stopOnActionExit:true,
      hitUntil:17,sourceHelper:3020,removeOnHit:true
    }),
    fx('orochinagi.hand.follow',165,3005,21,-30,-106,3,{bind:'fighter'}),
    fx('orochinagi.hand.follow2',165,3005,24,-26,-110,20,{bind:'fighter',loop:true,startTick:3}),
    fx('orochinagi.hand.fade',166,3005,44,-26,-110,20,{bind:'fighter'})
  ],
  'kyo.mushiki': [
    ...ikarugaStartup('mushiki',93200,2,4,-60,'#f8f8f8'),
    fx('mushiki.hand',165,93200,2,20,-120,4,{bind:'fighter'}),
    fx('mushiki.hand.fade',166,93200,6,4,-60,20,{bind:'fighter'}),
    fx('mushiki.ignition',1005,93200,34,0,0,26),
    // Source has both a visible Explod and an invisible collision helper3205.
    // One descriptor draws it once and attaches the source helper hitboxes.
    fx('mushiki.pillar',3205,93200,36,64,0,55,{
      damage:true,exclusiveDamage:true,hitUntil:15,sourceHelper:3205
    }),
    fx('mushiki.finish',3206,93200,78,0,0,25)
  ],
  'iori.yamiBarai': [fx('yamibarai.release',1001,1000,7,0,0,23,{bind:'fighter'})],
  'iori.oniyaki': [
    fx('iori.oniyaki.lower',1101,1100,10,0,0,39),
    fx('iori.oniyaki.upper',1102,1100,21,0,0,39)
  ],
  'iori.yaotome': [
    ...ikarugaStartup('yaotome',3000,2,20,-120),
    fx('yaotome.finish',6021,3021,17,28,-78,29),
    // Source chooses random6112..6114 and positions on each of these ticks.
    // These six fixed samples make replays deterministic within source ranges.
    fx('yaotome.fire.0',6112,3021,58,10,-45,11),
    fx('yaotome.fire.1',6113,3021,58,34,-94,22),
    fx('yaotome.fire.2',6114,3021,59,19,-68,31),
    fx('yaotome.fire.3',6112,3021,59,28,-83,11),
    fx('yaotome.fire.4',6113,3021,60,14,-90,22),
    fx('yaotome.fire.5',6114,3021,60,31,-55,31)
  ],
  'terry.powerWave': [],
  'terry.burnKnuckle': [
    fx('burnknuckle.fist',1101,1100,14,0,0,180,{
      bind:'fighter',loop:true,stopOnActionExit:true,removeOnHit:true
    })
  ],
  // Rising Tackle's visible rotation is already contained in the body cels.
  'terry.risingTackle': [],
  'terry.powerGeyser': [
    ...ikarugaStartup('powergeyser',3000,1,0,-109),
    fx('powergeyser.dust',6040,3000,40,55,0,19,{layer:'behind'}),
    fx('powergeyser.column',3020,3000,40,16,0,24,{
      damage:true,exclusiveDamage:true,hitFrom:2,hitUntil:11,sourceHelper:3020
    })
  ],
  'terry.highAngleGeyser': [
    ...ikarugaStartup('highangle',3100,1,4,-45),
    fx('highangle.dust',6040,3102,1,55,0,19,{layer:'behind'}),
    // CNS helper3120 displays AIR3020; AIR3120 does not exist.
    fx('highangle.column',3020,3102,1,16,0,24,{
      damage:true,exclusiveDamage:true,hitFrom:2,hitUntil:11,sourceHelper:3120
    })
  ],
  'mai.kachosen': [],
  'mai.ryuuenbu': [fx('ryuenbu.flame',1150,1100,14,-24,0,30,{removeOnHit:true})],
  'mai.hououNoMai': [
    fx('houou.gather',4000,3100,2,9,-89,16,{
      bind:'fighter',layer:'behind',startup:true,maxAction:4020,ignoreHitstop:true
    }),
    fx('houou.burst',4010,3100,6,9,-89,28,{
      bind:'fighter',startup:true,maxAction:4030,ignoreHitstop:true
    }),
    fx('houou.dive.flame',3105,3102,1,0,0,180,{
      bind:'fighter',loop:true,stopOnActionExit:true,removeOnHit:true
    }),
    fx('houou.landing.flame',3106,3103,1,0,0,28)
  ],
  'leona.moonSlasher': [
    fx('moonslasher.arc',1010,1000,4,23,5,19,{bind:'fighter',ignoreHitstop:true})
  ],
  'leona.vSlasher': [
    fx('vslasher.gather',4000,3000,4,-42,-113,12,{
      layer:'behind',startup:true,maxAction:4020,ignoreHitstop:true
    }),
    fx('vslasher.burst',4010,3000,14,-42,-113,16,{
      startup:true,maxAction:4030,ignoreHitstop:true
    }),
    fx('vslasher.hit.v',3015,3010,2,0,0,50)
  ],
  'ryo.koouken': [fx('koouken.charge',1001,1000,1,0,0,9,{bind:'fighter'})],
  'ryo.kohou': [],
  'ryo.ryuukoRanbu': [...ikarugaStartup('ranbu',3100,1,12,-76)],
  'ryo.tenchiHaouken': [...ikarugaStartup('tenchi',3200,1,-17,-64)]
});

// Source SuperPause freezes the opponent, while movetime lets the initiating
// body and its startup FX continue. Ryo's helper starts one tick BEFORE pause.
export const SUPER_PAUSES = Object.freeze({
  'kyo.orochinagi':{atAction:3000,atTick1:2,ticks:28,moveTime:28},
  'kyo.mushiki':{atAction:93200,atTick1:2,ticks:28,moveTime:28},
  'iori.yaotome':{atAction:3000,atTick1:2,ticks:28,moveTime:28},
  'terry.powerGeyser':{atAction:3000,atTick1:1,ticks:28,moveTime:28},
  'terry.highAngleGeyser':{atAction:3100,atTick1:1,ticks:28,moveTime:28},
  'mai.hououNoMai':{atAction:3100,atTick1:3,ticks:26,moveTime:26},
  'leona.vSlasher':{atAction:3000,atTick1:1,ticks:30,moveTime:30},
  'ryo.ryuukoRanbu':{atAction:3100,atTick1:2,ticks:28,moveTime:28},
  'ryo.tenchiHaouken':{atAction:3200,atTick1:2,ticks:28,moveTime:28}
});

function ikarugaCommon(id) {
  return {
    hit:[common(`${id}.hit`,6000,15)], heavyHit:[common(`${id}.heavyHit`,6001,15)],
    block:[common(`${id}.block`,6010,14)], heavyBlock:[common(`${id}.heavyBlock`,6011,14)],
    // These are source FALL/knockdown cels. Reuse for ordinary jump landings is
    // a browser association, not a claimed CNS52 Explod event.
    dust:[common(`${id}.dust`,6040,19,{layer:'behind'})],
    hardDust:[common(`${id}.hardDust`,6045,24,{layer:'behind'})],
    slide:[common(`${id}.slide`,6052,21,{x:-32,flip:'H'})],
    super:ikarugaStartup(`${id}.fallback`,undefined,1,0,0,id==='kyo'?'#f8f8f8':'#ffffff'),
    max:[]
  };
}
export const COMMON_FX = {
  kyo:{...ikarugaCommon('kyo'),max:[
    fx('kyo.max.aura',751,750,1,0,0,34),fx('kyo.max.dust',6061,750,15,0,0,16)
  ]},
  iori:{...ikarugaCommon('iori'),max:[fx('iori.max.dust',6061,750,6,0,0,16)]},
  terry:{...ikarugaCommon('terry'),max:[fx('terry.max.dust',6061,750,7,0,0,16)]},
  ryo:{...ikarugaCommon('ryo'),max:[fx('ryo.max.aura',755,750,3,0,0,16)]},
  mai:{
    hit:[common('mai.hit',4040,18)],heavyHit:[common('mai.heavyHit',4050,21)],
    block:[common('mai.block',4110,14)],heavyBlock:[common('mai.heavyBlock',4120,14)],
    dust:[],super:[],max:[fx('mai.max',791,790,11,0,0,12,{bind:'fighter'})]
  },
  leona:{
    hit:[common('leona.hit',4040,18)],heavyHit:[common('leona.heavyHit',4050,21)],
    block:[common('leona.block',4110,14)],heavyBlock:[common('leona.heavyBlock',4120,14)],
    dust:[common('leona.dust',4300,25,{layer:'behind'})],
    hardDust:[common('leona.hardDust',4320,23,{layer:'behind'})],
    super:[],max:[fx('leona.max',795,790,10,0,0,21,{bind:'fighter',bindTicks:20})]
  }
};

// Projectile clocks are ZERO BASED age, unlike body atTick1. Native velocities
// must be multiplied by facing and the browser's2 world units per pixel.
// collisionAction overrides the visible action when a source invisible helper
// supplies the collision boxes. A blank visual cel never creates a fallback box.
export const PROJECTILE_FX = {
  iori:{
    hit:[common('iori.projectile.hit',1025,10)],
    clash:[common('iori.projectile.clash',1025,10)],
    expiry:[common('iori.projectile.expiry',1025,10)],
    flight:{life:300,velocity:[{at:0,vx:4}],segments:[{action:1020,from:0,ticks:300,loop:true}],
      trail:[{action:1025,at:6,every:6,life:10,x:0,y:0,layer:'behind'}]}
  },
  terry:{hit:[],clash:[],expiry:[],flight:{
    life:25,velocity:[{at:0,vx:2.5},{at:11,vx:0}],
    segments:[{action:1020,from:0,ticks:25}]
  }},
  mai:{
    hit:[common('mai.fan.hit',1060,22)],clash:[common('mai.fan.clash',1060,22)],expiry:[],
    // No source lifetime is specified; the engine removes the fan offscreen.
    flight:{velocity:[{at:0,vx:3.5}],segments:[{action:1050,from:0,loop:true}]}
  },
  ryo:{hit:[],clash:[],expiry:[],flight:{
    life:33,velocity:[{at:0,vx:2.5},{at:13,vx:0}],
    segments:[{action:1002,collisionAction:1005,from:0,ticks:33}]
  }},
  leona:{
    hit:[common('leona.baltic.cut',4210,23,{bind:'target',bindTicks:1,x:-10,y:-85,flip:'H',ignoreHitstop:true})],
    clash:[],expiry:[],flight:{
      life:41,velocity:[{at:0,vx:0}],activeFrom:12,activeUntil:30,
      segments:[
        {action:1310,from:0,ticks:6,scale:.5,hit:false},
        {action:1310,from:6,ticks:6,scale:.5,hit:false},
        {action:1311,sourceHelper:1312,from:12,ticks:28,scale:1}
      ],
      // The last main-action cel is blank. Source tail helpers overlap its
      // final visible cel atage29; render these overlays without hitboxes.
      overlays:[
        {action:1310,at:29,life:6,scale:.5,hit:false},
        {action:1310,at:35,life:6,scale:.25,hit:false}
      ]
    }
  }
};

// Optional source afterimage recipes. They reference previous BODY snapshots;
// they are not separate recolored sprite sheets. Defaults are resolved from
// MUGEN's AfterImage palette rules; source body atlas pixels remain unchanged.
const ikarugaTrail={life:2,length:11,timeGap:1,frameGap:3,palColor:0,
  palBright:[30,30,30],palAdd:[60,20,100],palContrast:[220,200,350],palMul:[.65,.65,.75],blend:'normal'};
const leonaTrail={life:20,length:7,timeGap:1,frameGap:3,palBright:[0,0,0],
  palColor:256,palContrast:[255,255,255],palAdd:[0,0,0],palMul:[1,1,1],blend:'normal'};
export const AFTERIMAGE_FX = {
  'iori.yaotome':[{atAction:3000,atTick1:35,...ikarugaTrail}],
  'terry.highAngleGeyser':[{atAction:3100,atTick1:31,...ikarugaTrail}],
  'ryo.ryuukoRanbu':[
    {atAction:3100,atTick1:40,...ikarugaTrail},
    {atAction:3121,atTick1:7,...ikarugaTrail}
  ],
  'ryo.tenchiHaouken':[{atAction:3200,atTick1:32,...ikarugaTrail}],
  'leona.vSlasher':[
    {atAction:3000,atTick1:31,...leonaTrail},
    {atAction:3010,atTick1:1,...leonaTrail},
    {atAction:3011,atTick1:1,...leonaTrail}
  ]
};
