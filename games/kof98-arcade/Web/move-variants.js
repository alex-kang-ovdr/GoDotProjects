// Weak/strong selection from the already packaged KOF98 CNS/AIR characters.
// Ikaruga: {Kyo,Iori,Terry,Ryo}-S.cns; Ehnyd:03_Specials.cns.
// See assets/restored/provenance.json. These are community source controllers,
// not verified arcade ROM frame data. Only the default KOF98 actions are used.
// Body ticks are ONE BASED. Projectile ages are ZERO BASED/native velocity.
// sourceMotion uses browser world units (2/native pixel, positive y upward).
// Existing browser damage budgets are shared across source hit windows below;
// original damage multipliers, victim states and hit-pause are not interpreted.

const pair=(weak,strong)=>({weak,strong});
const body=(action,extra={})=>({action,...extra});
const motion=(events,gravity=0,drag=null,ranges=[])=>({events,gravity,drag,ranges});
const hits=(windows,budget,launch=0)=>windows.map(([tick,duration],i)=>({
  tick,duration,id:`source-${i+1}`,
  move:{damage:i===windows.length-1?budget-Math.floor(budget/windows.length)*i:Math.floor(budget/windows.length),
    launch:Array.isArray(launch)?launch[i]:launch,push:0,stun:36}
}));
const shot=(action,tick,x,y,velocity,extra={})=>body(action,{
  projectileEvent:{tick,x,y},flight:{velocity},...extra
});
const fx=(atAction,atTick1,extra={})=>({atAction,atTick1,...extra});
const rise=(action,landing,events,gravity,drag,extra={})=>body([action,landing],{
  move:{sourceMotion:motion(events,gravity,drag)},...extra
});
const kototsukiFx={
  'kototsuki.explosion':{id:'kototsuki.explosion',action:6105,atAction:1407,atTick1:25,x:72,y:-110,life:80,bind:'world',layer:'front',ignoreHitstop:true}
};

export const MOVE_VARIANTS=Object.freeze({
  'kyo.aragami':pair(body(1600,{collisionFrom:12}),body(1600,{collisionFrom:12})),
  'kyo.dokugami':pair(body(1700,{collisionFrom:18}),body(1700,{collisionFrom:18})),
  'kyo.oniyaki':pair(
    rise(1100,1105,[{tick:3,x:16},{tick:6,x:16},{tick:10,vx:10,vy:12},{tick:39,ground:true,vx:0}],.84,{from:11,until:39,factor:.85},{
      hitEvents:hits([[6,4],[10,13]],145,24)
    }),
    rise(1110,1115,[{tick:3,x:16},{tick:6,x:16},{tick:10,vx:10,vy:16},{tick:48,ground:true,vx:0}],.84,{from:11,until:48,factor:.85},{
      hitEvents:hits([[6,4],[10,16]],145,[0,24]),
      fxOverrides:{'oniyaki.lower':fx(1110,10),'oniyaki.upper':fx(1110,35)}
    })
  ),
  // Both Kototsuki strengths share AIR1400; source1410 permits a longer run.
  // The explicit contact/capture/failed-run plan is in motion-adapters.js.
  'kyo.kototsuki':pair(
    body([1400,1405,1406,1407],{move:{rushStart:6,rushEnd:23,rushSpeed:17},fxOverrides:kototsukiFx}),
    body([1400,1405,1406,1407],{move:{rushStart:6,rushEnd:31,rushSpeed:17},fxOverrides:kototsukiFx})
  ),
  'iori.yamiBarai':pair(
    shot(1000,10,96,0,[{at:0,vx:4}]),
    shot(1010,10,96,0,[{at:0,vx:7}],{fxOverrides:{'yamibarai.release':fx(1010,7)}})
  ),
  'iori.oniyaki':pair(
    rise(1100,1105,[{tick:8,x:32},{tick:10,x:64,vy:10},{tick:29,ground:true,vx:0}],1.04,null,{
      hitEvents:hits([[6,2],[8,2],[10,8]],145,24)
    }),
    rise(1110,1115,[{tick:8,x:32},{tick:11,x:64,vy:18},{tick:46,ground:true,vx:0}],1.04,null,{
      hitEvents:hits([[6,2],[8,3],[11,13]],145,[0,0,24]),
      fxOverrides:{'iori.oniyaki.lower':fx(1110,11),'iori.oniyaki.upper':fx(1110,27)}
    })
  ),
  'iori.aoiHana0':pair(
    body(1200,{move:{sourceMotion:motion([{tick:1,vx:12},{tick:5,x:32},{tick:9,vx:0}],0,{from:2,until:9,factor:.85})}}),
    body(1210,{move:{sourceMotion:motion([{tick:1,vx:20},{tick:8,x:32},{tick:12,vx:0}],0,{from:2,until:12,factor:.85})}})
  ),
  'iori.aoiHana1':pair(
    body(1201,{move:{sourceMotion:motion([{tick:1,vx:12},{tick:8,vx:0}],0,{from:2,until:8,factor:.85})}}),
    body(1211,{move:{sourceMotion:motion([{tick:1,vx:20},{tick:12,vx:0}],0,{from:2,until:12,factor:.85})}})
  ),
  'iori.aoiHana2':pair(
    rise(1202,1203,[{tick:7,vx:12,vy:8},{tick:20,ground:true,vx:0}],1.24),
    rise(1212,1213,[{tick:7,vx:12,vy:12},{tick:27,ground:true,vx:0}],1.24)
  ),
  'terry.powerWave':pair(
    shot(1000,16,0,0,[{at:0,vx:2.5},{at:11,vx:0}]),
    shot(1010,20,0,0,[{at:0,vx:5},{at:11,vx:0}],{
      move:{sourceMotion:motion([{tick:15,vx:16},{tick:19,vx:0}],0,{from:15,until:19,factor:.85})}
    })
  ),
  'terry.burnKnuckle':pair(
    rise(1100,1105,[{tick:14,vx:15,vy:1.6},{tick:24,ground:true,vx:0}],.4),
    rise(1110,1115,[{tick:18,vx:19,vy:3.6},{tick:37,ground:true,vx:0}],.4,null,{
      fxOverrides:{'burnknuckle.fist':fx(1110,18)}
    })
  ),
  'terry.risingTackle':pair(
    rise(1200,1205,[{tick:1,x:16},{tick:3,x:16},{tick:6,x:16},{tick:10,vx:2,vy:16},{tick:42,ground:true,vx:0}],1,{from:11,until:42,factor:.9},{
      collisionFrom:6,hitEvents:hits([[6,4],[10,1],[13,2],[17,2],[21,1]],145,20)
    }),
    rise(1210,1215,[{tick:1,x:16},{tick:3,x:16},{tick:6,x:16},{tick:10,vx:12,vy:21},{tick:53,ground:true,vx:0}],1,{from:11,until:53,factor:.9},{
      collisionFrom:6,hitEvents:hits([[6,4],[10,1],[13,2],[17,2],[21,2],[25,2],[29,2]],145,20)
    })
  ),
  'ryo.koouken':pair(
    shot(1000,11,4,0,[{at:0,vx:2.5},{at:13,vx:0}],{
      move:{sourceMotion:motion([{tick:10,x:16},{tick:13,x:16}])}
    }),
    shot(1010,16,-6,0,[{at:0,vx:5},{at:13,vx:0}],{
      move:{sourceMotion:motion([{tick:15,x:16},{tick:16,x:16},{tick:17,x:16},{tick:18,x:16},{tick:21,x:8},{tick:24,x:4}])},
      fxOverrides:{'koouken.charge':fx(1010,3,{action:1011,life:12})}
    })
  ),
  'ryo.kohou':pair(
    rise(1100,1101,[{tick:6,vx:4,vy:12},{tick:29,ground:true,vx:0}],1,{from:7,until:29,factor:.85},{
      hitEvents:hits([[3,3],[6,12]],145,24)
    }),
    rise(1110,1111,[{tick:8,vx:12,vy:17},{tick:41,ground:true,vx:0}],1,{from:9,until:41,factor:.85},{
      hitEvents:hits([[5,3],[8,17]],145,[0,24])
    })
  ),
  'ryo.hienShippukyaku':pair(
    rise(1200,1201,[{tick:1,x:16},{tick:2,x:16},{tick:3,x:16},{tick:4,x:16},{tick:5,x:16},{tick:7,vx:8,vy:8},{tick:29,ground:true,vx:0}],.75,null,{
      hitEvents:hits([[7,3],[10,6]],135,[0,13])
    }),
    rise(1210,1211,[{tick:1,x:16},{tick:2,x:16},{tick:4,x:16},{tick:6,x:16},{tick:8,x:16},{tick:10,vx:12,vy:12},{tick:42,ground:true,vx:0}],.75,null,{
      hitEvents:hits([[10,4],[14,5],[28,6]],135,[0,13,13])
    })
  ),
  'mai.kachosen':pair(
    shot(1000,15,90,110,[{at:0,vx:3.5}]),
    shot(1010,15,90,110,[{at:0,vx:5.2}])
  ),
  'mai.ryuuenbu':pair(
    body(1100),
    body(1110,{
      move:{sourceMotion:motion([{tick:14,x:12},{tick:17,x:24}])},
      hitEvents:hits([[8,3],[21,5]],135),fxOverrides:{'ryuenbu.flame':fx(1110,18)}
    })
  ),
  'mai.hakuro':pair(
    body(1400,{move:{sourceMotion:motion([],0,null,[{from:6,until:29,x:7}])},hitEvents:hits([[12,2],[18,2],[29,3]],145,[0,0,9.6])}),
    body(1410,{move:{sourceMotion:motion([],0,null,[{from:6,until:45,x:7}])},hitEvents:hits([[12,2],[18,2],[28,2],[34,2],[45,3]],145,[0,0,0,0,9.6])})
  ),
  'leona.moonSlasher':pair(
    body(1000),
    body(1001,{
      move:{sourceMotion:motion([{tick:11,x:12},{tick:13,x:12},{tick:15,x:12},{tick:19,x:12}])},
      fxOverrides:{'moonslasher.arc':fx(1001,7)}
    })
  ),
  'leona.grandSaber':pair(
    body([1100,1110],{fxOverrides:{'grandsaber.slash':{id:'grandsaber.slash',action:1115,atAction:1110,atTick1:7,x:0,y:0,life:17,bind:'world',layer:'front'}}}),
    body([1101,1111],{fxOverrides:{'grandsaber.slash':{id:'grandsaber.slash',action:1115,atAction:1111,atTick1:8,x:0,y:0,life:17,bind:'world',layer:'front'}}})
  ),
  'leona.balticLauncher':pair(
    shot(1300,10,96,192,[{at:0,vx:0}]),
    shot([1305,1306],20,96,192,[{at:0,vx:0},{at:12,vx:2.5},{at:30,vx:0}])
  )
});

export function getMoveVariant(moveKey,strong=false){
  const variants=MOVE_VARIANTS[moveKey];
  return variants?(strong?variants.strong:variants.weak):null;
}
