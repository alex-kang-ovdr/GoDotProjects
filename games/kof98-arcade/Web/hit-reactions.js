// Grounded HitDef reaction selectors from the packaged community KOF98 sources.
// Ikaruga: {Kyo,Iori,Terry,Ryo}-{N,S,H}.cns and the main character CNS.
// Ehnyd: 98Mai/98Leona 02_Attacks.cns, 03_Specials.cns and 04_DMs.cns.
// Source archive identities are recorded in assets/restored/provenance.json.
// This does not import damage, knockback, hit-pause, custom victim states, or
// guard requirements. In particular ground.type Low means a BODY hit reaction,
// not a low attack requiring crouch guard. Call only after an actual hit.
//
// Elecbyte's HitDef/trigger references define Light/Medium/Hard as 0/1/2 and
// omitted animtype as Light: https://www.elecbyte.com/mugendocs/sctrls.html#hitdef
// https://www.elecbyte.com/mugendocs/trigger.html#gethitvar
// Up/Back/DiagUp and ground.type Trip need separate fall/knockdown handling;
// this deliberately returns null for them instead of substituting Hard/High.

const reaction=(hitAnimType,hitLocation)=>Object.freeze({hitAnimType,hitLocation});
const LH=reaction(0,'head'),LB=reaction(0,'body');
const MH=reaction(1,'head'),MB=reaction(1,'body');
const HH=reaction(2,'head'),HB=reaction(2,'body');

const BODY=Object.freeze({
  // Kyo-N.cns: 53/165/270; 215 has two different HitDefs (400/438).
  // Kyo630 omits animtype, so its actual default is Light, not Medium.
  kyo:Object.freeze({
    200:LH,205:LH,210:HH,230:LB,235:LB,240:HH,245:HH,
    400:LB,410:HH,430:LB,440:null,600:LH,610:MB,630:LH,640:MB,
    250:HH,650:HH,
    // Kyo-S.cns: 2102/2237,2894/3077/3248,4299/4457.
    1405:HB,1406:HH,1600:HB,1601:HB,1605:HH,1610:HB,
    1700:HB,1701:HB,1710:HH,
    // Weak Oniyaki, Nanase, Batsuyomi and Mushiki's finish launch the target.
    1100:null,1615:null,1616:null,1720:null,3200:null,3210:null,93200:null
  }),
  // Iori-N.cns: 200 is Low (41), unlike Kyo's High jab. 630 uses Light default.
  iori:Object.freeze({
    200:LB,205:LH,210:HB,215:HH,230:LB,235:LB,240:HH,245:HH,
    400:LB,410:HH,430:LB,440:null,600:LB,610:MB,630:LB,640:MB,
    250:HH,650:HH,
    // Iori-S.cns: 1095/1230/1368; strong versions1515/1650/1788.
    1200:HH,1201:HH,1202:HB,1210:HH,1211:HH,1212:HB,1100:null,
    3000:HH,3010:HH
  }),
  terry:Object.freeze({
    200:LH,205:LH,210:HH,215:HH,230:LB,235:LB,240:HH,245:HH,
    400:LB,410:HH,430:LB,440:null,600:LB,610:MB,630:LB,640:MB,
    250:HH,650:HH,
    // Terry-S.cns812/961: both Burn Knuckles are Hard/Low.
    // Rising Tackle uses Up; High Angle's body hits are Hard/High(H981/1243).
    1100:HB,1110:HB,1200:null,1210:null,3100:HH,3101:HH
  }),
  // Ryo-N.cns505: close light kick is High; standing heavy punch and
  // crouching heavy punch are Low. Ryo630 also uses default Light.
  ryo:Object.freeze({
    200:LH,205:LH,210:HB,215:HB,230:LB,235:LH,240:HH,245:HB,
    400:LB,410:HB,430:LB,440:null,600:LB,610:MB,630:LB,640:MB,
    250:HH,650:HH,
    // Ryo-S.cns1563/1771; Ryo-H.cns786,1110/1153/1197.
    1200:HH,1210:HH,3100:HH,3120:HH,1100:null,3200:null
  }),
  mai:Object.freeze({
    200:LH,205:LH,210:LH,215:LB,220:HH,225:HH,230:HB,235:HH,
    400:LB,410:LB,420:HB,430:null,
    600:LH,605:LH,610:LH,615:LH,620:HH,625:HH,630:HH,635:HH,
    240:HH,640:HH,
    // 03_Specials.cns152/181,940/1076. 04_DMs.cns549/781/986 uses Up.
    1100:HH,1400:HH,1410:HH,3102:null,3112:null,3152:null
  }),
  // Leona's heavy normals commonly use Medium, and ALL eight airborne
  // normals use Light/Low (02_Attacks.cns1051..1390), including heavy buttons.
  leona:Object.freeze({
    200:LH,205:LH,210:LH,215:LB,220:MB,225:MH,230:MH,235:MH,
    400:LB,410:LB,420:MH,430:null,
    600:LB,605:LB,610:LB,615:LB,620:LB,625:LB,630:LB,635:LB,
    240:HH,640:HH,
    // 03_Specials.cns50/136/361/427. V-Slasher's source finish is DiagUp
    // (spelled 'digup' in 04_DMs.cns394), outside this grounded contract.
    1000:HH,1001:HH,1110:HB,1111:HB,3000:HB,3011:null,3041:null
  })
});

// helper is the source CNS STATE, not merely its displayed AIR action.
// Example: Terry helper3120 displays AIR3020 but has a different animtype.
// Mai uses a Projectile controller in state1000/1010, identified by projanim1050.
const HELPERS=Object.freeze({
  kyo:Object.freeze({3020:HH,3205:HH,3220:HH}), // Kyo-H.cns395/3140/3296
  iori:Object.freeze({1020:HB}),                // Iori-S.cns208
  terry:Object.freeze({3020:null,3120:HH}),     // Terry-H.cns307/1458
  ryo:Object.freeze({1005:HH}),                // Ryo-S.cns213/252
  mai:Object.freeze({1050:HH}),                // 03_Specials.cns26/83
  leona:Object.freeze({1312:HH})               // 03_Specials.cns1352, AIR1311
});

// All tick arguments are ONE BASED action-local source ticks. A projectile
// caller converts age0 into tick1. Unknown clocks use the first HitDef, while
// known clocks select the actual later definition instead of a button-strength
// heuristic. These rules select appearance; the collision system owns activity.
const between=(tick,start,end)=>tick>=start&&tick<end;
const hasTick=tick=>typeof tick==='number'&&Number.isFinite(tick);
const integer=value=>value!==null&&value!==undefined&&value!==''&&Number.isInteger(Number(value))?Number(value):null;
const lookup=(map,key)=>map&&Object.hasOwn(map,key)?map[key]:null;

export function selectHitReaction(id,{action,helper,event,tick}={}){
  if(!Object.hasOwn(BODY,id))return null;
  const timed=hasTick(tick);
  if(helper!==undefined&&helper!==null){
    const key=integer(helper);if(key===null)return null;
    if(id==='terry'&&key===1020){
      // Terry-S.cns187/227 (and266/306 for strong): AIR elems2..5 High,
      // elems6..7 Low. AIR1020 element6 starts at action tick10 (age9).
      if(!timed)return HH;
      return between(tick,2,10)?HH:between(tick,10,14)?HB:null;
    }
    return lookup(HELPERS[id],key);
  }
  const key=integer(action);if(key===null)return null;
  if(id==='kyo'){
    // Kyo-N.cns400/438: close heavy punch starts Low and then becomes High.
    if(key===215||key===216){
      if(!timed)return HB;
      return between(tick,3,6)?HB:between(tick,6,key===215?15:11)?HH:null;
    }
    if(key===217)return !timed||between(tick,5,8)?HB:null;
    // Strong Oniyaki's first hit is Hard/High; its second is Up/High.
    if(key===1110||key===1112)return !timed||between(tick,6,10)?HH:null;
  }
  if(id==='iori'){
    if(key===1110)return !timed||between(tick,6,11)?HH:null;
    if(key===3020){
      // Iori-H.cns387/421/455/489/523/557/591, AIR elems6/10/17/26/32/37/44.
      const starts=[10,18,32,50,62,72,86],types=[HH,HB,HH,HB,HB,HH,HB];
      if(!timed){
        const match=/^strike-([1-7])$/.exec(String(event??''));
        return match?types[Number(match[1])-1]:HH;
      }
      let selected=null;
      for(let i=0;i<starts.length;i++)if(tick>=starts[i])selected=types[i];
      return selected;
    }
  }
  if(id==='ryo'){
    // Ryo-S.cns985/1024: strong Kohou begins Hard/Low, then changes to Up.
    if(key===1110)return !timed||between(tick,5,8)?HB:null;
    // Ryo-H.cns1324/1365: Ranbu's last phase changes from Hard to Up.
    if(key===3121)return !timed||between(tick,10,13)?HH:null;
  }
  if(id==='mai'&&key===1110){
    // 03_Specials.cns260/282/311: strong Ryuuenbu's early elbow is Low;
    // the flame HitDef replaces it at element7, action tick21.
    if(!timed)return HB;
    return tick>=21?HH:tick>=8?HB:null;
  }
  return lookup(BODY[id],key);
}
