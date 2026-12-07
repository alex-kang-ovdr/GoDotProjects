/**
 * Documented arcade commands/class differences, reconstructed at 60 simulation ticks.
 * These hold/startup/active/recovery counts are authored calibration values, NOT
 * extracted ROM animation or collision tables. Sources: Capcom instruction card;
 * Capcom's Combat for combat connoisseurs article and its linked KazeYagami FAQ.
 */
export const MOTION_HZ=60;
export const MOTION_PROFILES={
 fighter:{chain:4,shield:true,runScale:1.8,backstepSpeed:420,backstepInvulnerable:false,jumpSpeed:535,meleeScale:1,range:112},
 cleric:{chain:4,shield:true,runScale:1.75,backstepSpeed:390,backstepInvulnerable:false,jumpSpeed:510,meleeScale:1,range:100},
 dwarf:{chain:4,shield:true,runScale:1.75,backstepSpeed:350,backstepInvulnerable:false,jumpSpeed:495,meleeScale:1.08,range:102},
 elf:{chain:6,shield:true,runScale:1.85,backstepSpeed:450,backstepInvulnerable:false,jumpSpeed:550,meleeScale:.88,range:108},
 thief:{chain:4,shield:false,runScale:1.95,backstepSpeed:540,backstepInvulnerable:true,jumpSpeed:560,meleeScale:.9,range:88},
 mage:{chain:1,shield:false,runScale:1.6,backstepSpeed:930,backstepInvulnerable:true,jumpSpeed:470,meleeScale:.65,range:75}
};
const move=(clip,startupTicks,activeTicks,recoveryTicks,extra={})=>({clip,startupTicks,activeTicks,recoveryTicks,totalTicks:startupTicks+activeTicks+recoveryTicks,damage:1,rangeScale:1,depth:52,knock:120,cancelTick:startupTicks+activeTicks,...extra});
const COMMON={
 heavy:move('heavy',10,5,15,{damage:1.65,rangeScale:1.2,knock:330,knockdown:true}),
 kick:move('kick',3,4,10,{damage:.48,rangeScale:.82,knock:280,knockdown:true}),
 crouchAttack:move('crouchAttack',7,4,13,{damage:.75,depth:44}),
 dashAttack:move('dashAttack',4,6,18,{damage:1.5,knock:380,knockdown:true,travel:350,cancelTick:12}),
 jumpAttack:move('jumpAttack',3,6,8,{damage:1.05,depth:65,air:true}),
 downAttack:move('downAttack',3,11,9,{damage:1.25,depth:58,air:true,knock:240,knockdown:true}),
 groundAttack:move('groundAttack',6,4,13,{damage:1.1,groundOnly:true,rangeScale:.85,knock:20}),
 charge:move('charge',7,9,16,{damage:1.7,knock:300,knockdown:true,travel:410,cancelTick:12}),
 rise:move('rise',5,10,20,{damage:2,rangeScale:1.1,depth:64,launch:430,knock:180,air:true,travel:160,cancelTick:99}),
 desperate:move('desperate',5,14,16,{damage:2.4,rangeScale:1.75,depth:115,knock:400,knockdown:true,area:true,invulnerable:true,cancelTick:99}),
 turnUndead:move('turnUndead',9,3,18,{damage:0,area:true,cancelTick:99}),
 cast:move('cast',15,1,20,{damage:0,cancelTick:99}),
 useItem:move('useItem',5,1,11,{damage:0,cancelTick:99}),
 pickup:move('pickup',4,1,6,{damage:0,cancelTick:99}),
 backstep:move('backstep',2,10,7,{damage:0,cancelTick:8}),
 slide:move('slide',3,16,8,{damage:.4,travel:410,depth:35,knock:180,cancelTick:9}),
 hurt:move('hurt',0,0,18,{damage:0,cancelTick:99}),
 knockdown:move('knockdown',0,0,38,{damage:0,cancelTick:99}),
 getup:move('getup',0,0,18,{damage:0,cancelTick:99}),
 land:move('land',0,0,4,{damage:0,cancelTick:99})
};
export function getMove(classId,action){
 const profile=MOTION_PROFILES[classId]||MOTION_PROFILES.fighter;
 const n=/^normal([1-6])$/.exec(action||'');
 if(n){const index=Math.min(profile.chain,Number(n[1])),last=profile.chain>1&&index===profile.chain;const speed=classId==='thief'?-1:classId==='dwarf'?1:0;
  return move(`normal${index}`,5+speed+(index===1?1:0),4,8+speed,{damage:last?1.35:1+(index-1)*.06,knock:last?310:75,knockdown:last,normal:true,chainIndex:index,cancelTick:8+speed});
 }
 const source=COMMON[action]||COMMON.heavy;
 if(classId==='thief'&&action==='charge')return {...source,damage:1,hitWindows:[[7,10],[13,16]]};
 if(classId==='mage'&&action==='heavy')return {...source,startupTicks:5,activeTicks:3,recoveryTicks:10,totalTicks:18,damage:.7,rangeScale:.8,knock:90,knockdown:false};
 if(classId==='dwarf'&&action==='desperate')return {...source,hitWindows:[[5,9],[13,17]],damage:1.4};
 return {...source};
}

export const SPELLS={
 magicMissile:{id:'magicMissile',name:'매직 미사일',english:'MAGIC MISSILE',level:1},
 fireball:{id:'fireball',name:'파이어 볼',english:'FIREBALL',level:3},
 lightning:{id:'lightning',name:'라이트닝 볼트',english:'LIGHTNING BOLT',level:3},
 iceStorm:{id:'iceStorm',name:'아이스 스톰',english:'ICE STORM',level:4},
 cloudkill:{id:'cloudkill',name:'클라우드 킬',english:'CLOUDKILL',level:5},
 invisibility:{id:'invisibility',name:'인비지빌리티',english:'INVISIBILITY',level:2},
 bless:{id:'bless',name:'블레스',english:'BLESS',level:2},
 holdPerson:{id:'holdPerson',name:'홀드 퍼슨',english:'HOLD PERSON',level:2},
 striking:{id:'striking',name:'스트라이킹',english:'STRIKING',level:3},
 continualLight:{id:'continualLight',name:'컨티뉴얼 라이트',english:'CONTINUAL LIGHT',level:3},
 cureSerious:{id:'cureSerious',name:'큐어 시리어스',english:'CURE SERIOUS',level:4},
 cureCritical:{id:'cureCritical',name:'큐어 크리티컬',english:'CURE CRITICAL',level:5}
};
// Spell shapes follow the contemporary Magic User's Manual. These flight speeds,
// visual holds and impact delays are reconstruction values, not ROM timing data.
export const SPELL_EFFECTS={
 magicMissile:{kind:'magicMissile',charge:'magicMissileCharge',release:'magicMissileRelease',releaseTicks:17,impact:'magicMissileImpact',speed:620,life:1.5,z:54,radius:18},
 fireball:{kind:'fireball',charge:'fireballCharge',release:'fireballRelease',releaseTicks:12,impact:'explosion',speed:610,life:1.5,z:88,vz:-30,gravity:360,radius:45,impactRadius:140},
 lightning:{kind:'lightning',release:'lightningRelease',life:.42,z:48,impactTick:1,activeTicks:7,depth:46},
 iceStorm:{kind:'iceStorm',release:'iceStormRelease',life:.8,z:0,impactTick:12,activeTicks:1},
 cloudkill:{kind:'cloudkill',life:1.15,z:0,impactTick:8,activeTicks:24}
};
export const CLASS_SPELLS={mage:['magicMissile','fireball','lightning','iceStorm','cloudkill'],elf:['magicMissile','invisibility','fireball','iceStorm'],cleric:['bless','holdPerson','striking','continualLight','cureSerious','cureCritical']};
export const SPELL_BASE={mage:{1:8,3:5,4:3,5:2},elf:{1:5,2:3,3:3,4:2},cleric:{2:5,3:4,4:3,5:2}};
export const CLASS_ITEMS={fighter:['none','dagger','hammer','oil','shield'],dwarf:['none','dagger','hammer','oil','shield'],cleric:['none','hammer','oil'],elf:['none','dagger','hammer','oil','arrow'],thief:['none','dagger','hammer','oil','sling'],mage:['none','dagger','oil']};
export const ITEM_NAMES={none:'맨손',dagger:'투척 단검',hammer:'투척 해머',oil:'오일',arrow:'활',sling:'슬링',shield:'방패'};
