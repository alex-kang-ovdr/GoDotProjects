/**
 * Browser-native tactical battle engine. Battle stats, damage formula, XP and maps
 * are prototype balance values, not extracted commercial-game data.
 * Verified V rules: https://srw-v.suparobo.jp/system/04.php (ExActions / critical)
 * and the official manual /ps4/img/013.jpg (SP), /019.jpg (reactions).
 */
import { ROSTER_UNITS, ROSTER_PILOTS, ROSTER_SERIES } from './roster-data.js';

export const SAVE_VERSION = 3;
export const TERRAIN = Object.freeze({
  plain: { name: '평지', cost: 1, defense: 0, evade: 0 },
  road: { name: '도로', cost: 1, defense: 0, evade: 0 },
  forest: { name: '숲', cost: 2, defense: .18, evade: 15 },
  city: { name: '시가지', cost: 2, defense: .15, evade: 5 },
  water: { name: '수면', cost: 2, defense: 0, evade: 0 },
  mountain: { name: '암벽', cost: 99, defense: .25, evade: 10, blocked: true },
  space: { name: '우주', cost: 1, defense: 0, evade: 0 },
  asteroid: { name: '소행성', cost: 2, defense: .2, evade: 12 },
  base: { name: '보급 거점', cost: 1, defense: .2, evade: 5, repair: .08 }
});

export const SPIRITS = Object.freeze({
  focus: { id: 'focus', name: '집중', cost: 15, description: '다음 아군 턴까지 최종 명중·회피 +30.' },
  strike: { id: 'strike', name: '필중', cost: 20, description: '다음 아군 턴까지 명중률 100%.' },
  hotblood: { id: 'hotblood', name: '열혈', cost: 30, description: '다음 한 번의 공격 피해 2배.' },
  soul: { id: 'soul', name: '혼', cost: 40, description: '다음 한 번의 공격 피해 2.2배. 열혈보다 우선하며 서로 곱하지 않습니다.' },
  repair: { id: 'repair', name: '근성', cost: 20, description: '자신의 최대 HP 30% 회복.' }
});

export const EX_ACTIONS = Object.freeze({
  boostDash: {id:'boostDash',name:'부스트 대시',cost:2,description:'이동력 +2. 지형 이동 비용을 무시하고 적을 통과합니다. 이동을 확정하면 해제됩니다.'},
  directAttack: {id:'directAttack',name:'다이렉트 어택',cost:2,description:'다음 공격은 배리어·특수 회피·가드·사이즈에 의한 피해 감소를 무시합니다.'},
  smashHit: {id:'smashHit',name:'스매시 히트',cost:3,description:'다음 아군 턴까지 확정 크리티컬 1.25배. 열혈·혼과 중첩됩니다.'},
  multiAction: {id:'multiAction',name:'멀티 액션',cost:3,description:'다음 공격으로 적을 격추하면 다시 행동합니다. 격추하지 못하면 해제됩니다.'}
});
export const REACTIONS = Object.freeze({counter:{id:'counter',name:'반격',description:'사거리 안의 무기로 반격'},defend:{id:'defend',name:'방어',description:'받는 피해 50% 감소 · 반격 없음'},evade:{id:'evade',name:'회피',description:'상대 명중률 절반 · 반격 없음'}});
const emptyEx = () => ({boostDash:false,directAttack:false,smashHit:false,multiAction:false});
const defenseTraits = kind => ({barrier:kind==='boss'?700:0,specialEvade:0,guard:kind==='boss'?.15:0,sizePenalty:kind==='boss'?.1:0,shield:kind==='nu',...(UNIT_TEMPLATES[kind]?.defenses||{})});
// Official manual pp. 11, 23: Ace at 60 kills; Great Ace at 80 kills.
// Personal Ace bonuses and Ace Proud are not part of this prototype's roster.
const PILOT_RANKS = Object.freeze([
  Object.freeze({id:'normal',name:'파일럿',threshold:0,nextThreshold:60,moraleBonus:0,spRatio:.5,initialExc:0,creditMultiplier:1}),
  Object.freeze({id:'ace',name:'에이스',threshold:60,nextThreshold:80,moraleBonus:5,spRatio:.5,initialExc:0,creditMultiplier:1.1}),
  Object.freeze({id:'greatAce',name:'그레이트 에이스',threshold:80,nextThreshold:null,moraleBonus:5,spRatio:.75,initialExc:1,creditMultiplier:1.1})
]);
export function pilotRank(unitOrKills=0) {
  const kills=typeof unitOrKills==='object'?unitOrKills?.kills:unitOrKills;
  return PILOT_RANKS[kills>=80?2:kills>=60?1:0];
}

const weapon = (id, name, type, power, minRange, maxRange, enCost, maxAmmo, morale, postMove = true) =>
  ({ id, name, type, power, minRange, maxRange, enCost, maxAmmo, morale, postMove });

const LEGACY_TEMPLATES = {
  nu: { kind: 'nu', name: 'ν 건담', pilot: '아무로 레이', subtitle: '뉴타입의 의지', color: '#73d5ff', hp: 6500, en: 180, sp: 80, move: 5, armor: 1100, accuracy: 108, evasion: 26, moveType: 'ground',
    quote: 'ν 건담은 겉치레가 아니야!', spirits: ['focus', 'strike', 'hotblood', 'soul', 'repair'],
    weapons: [weapon('saber','빔 사벨','melee',3000,1,1,5,0,100),weapon('rifle','빔 라이플','beam',3400,1,4,10,0,100),weapon('funnel','핀 판넬','funnel',4600,2,6,35,0,110)] },
  mazinger: { kind: 'mazinger', name: '마징가 Z', pilot: '카부토 코우지', subtitle: '강철의 수호자', color: '#efaa49', hp: 9200, en: 200, sp: 75, move: 4, armor: 1650, accuracy: 96, evasion: 8, moveType: 'ground',
    quote: '간다! 브레스트 파이어!', spirits: ['strike', 'hotblood', 'repair', 'focus'],
    weapons: [weapon('punch','로켓 펀치','rocket',3300,1,3,10,0,100),weapon('breast','브레스트 파이어','flame',4600,1,2,30,0,110),weapon('photon','광자력 빔','beam',4100,2,5,25,0,105,false)] },
  getter: { kind: 'getter', name: '진 겟타 1', pilot: '나가레 료마', subtitle: '진화하는 투지', color: '#f27572', hp: 8500, en: 200, sp: 70, move: 5, armor: 1350, accuracy: 99, evasion: 15, moveType: 'air',
    quote: '겟타의 힘을 보여주마!', spirits: ['hotblood', 'strike', 'repair', 'focus'],
    weapons: [weapon('tomahawk','겟타 토마호크','melee',3500,1,2,5,0,100),weapon('getterbeam','겟타 빔','beam',4400,1,4,30,0,105),weapon('stoner','스토너 선샤인','orb',6000,1,3,55,0,120)] },
  huckebein: { kind: 'huckebein', name: '휴케바인', pilot: '벨트', subtitle: '검은 날개의 궤적', color: '#b7a1ff', hp: 6800, en: 190, sp: 75, move: 5, armor: 1200, accuracy: 104, evasion: 23, moveType: 'ground',
    quote: '이 한 발로 끝내주지!', spirits: ['focus', 'strike', 'hotblood', 'soul', 'repair'],
    weapons: [weapon('blade','로슈 세이버','melee',3100,1,1,5,0,100),weapon('grav','리프 슬래셔','orb',3700,2,5,15,0,100),weapon('blackhole','블랙홀 캐논','blackhole',5300,3,7,45,0,115,false)] },
  zaku: { kind: 'zaku', name: '적 양산 기체', pilot: '무인 전투 AI', subtitle: '강습형', color: '#f27662', hp: 4300, en: 100, sp: 0, move: 4, armor: 850, accuracy: 87, evasion: 12, moveType: 'ground',
    quote: 'TARGET LOCKED', spirits: [], weapons: [weapon('axe','히트 액스','melee',2300,1,1,0,0,100),weapon('machine','120mm 머신건','bullet',2500,1,4,0,12,100)] },
  artillery: { kind: 'artillery', name: '중장 포격 기체', pilot: '포격 제어 AI', subtitle: '장거리 지원형', color: '#f28d61', hp: 6100, en: 150, sp: 0, move: 3, armor: 1250, accuracy: 90, evasion: 3, moveType: 'ground',
    quote: 'ARTILLERY READY', spirits: [], weapons: [weapon('vulcan','방어 기관포','bullet',2300,1,3,0,16,100),weapon('cannon','중입자 캐논','beam',3300,3,6,15,0,100,false)] },
  boss: { kind: 'boss', name: '아크 데몬', pilot: '중추 제어체', subtitle: '요새 수호 병기', color: '#f05a88', hp: 18500, en: 300, sp: 0, move: 3, armor: 1750, accuracy: 101, evasion: 13, moveType: 'ground',
    quote: '너희의 미래는 여기서 끝난다.', spirits: [], boss: true, weapons: [weapon('claw','붕괴의 발톱','melee',3300,1,2,5,0,100),weapon('doom','섬멸 광선','beam',4000,2,6,20,0,100),weapon('annihilate','제로 포인트','blackhole',4800,3,7,35,0,120,false)] }
};

const rosterById = new Map(ROSTER_UNITS.map(unit=>[unit.id,unit]));
const pilotsById = new Map(ROSTER_PILOTS.map(pilot=>[pilot.id,pilot]));
const seriesById = new Map(ROSTER_SERIES.map(series=>[series.id,series]));
export const DEFAULT_FORMATION = Object.freeze(['nu','mazinger','getter','huckebein']);
export const ALLY_KINDS = Object.freeze(ROSTER_UNITS.filter(unit=>unit.availability?.deployable!==false).map(unit=>unit.id));
const allyKindSet = new Set(ALLY_KINDS);

// These profiles are browser-playable balance values. The roster module records
// researched identities and weapon names; it does not claim these numbers came
// from the commercial game. Unknown equipment never grants invented abilities.
const ROSTER_PROFILES = Object.freeze({
  real:{hp:6200,en:180,sp:80,move:5,armor:1100,accuracy:105,evasion:24,power:3100,color:'#73d5ff'},
  super:{hp:8800,en:210,sp:75,move:4,armor:1500,accuracy:98,evasion:12,power:3500,color:'#efa55a'},
  battleship:{hp:15000,en:260,sp:85,move:4,armor:1550,accuracy:100,evasion:4,power:3700,color:'#90cdb9'},
  support:{hp:5300,en:170,sp:90,move:5,armor:950,accuracy:102,evasion:22,power:2700,color:'#d9a2e8'}
});
const FX_TYPES = new Set(['melee','beam','bullet','rocket','flame','orb','funnel','blackhole']);
const LEGACY_WEAPON_NAMES_JA = Object.freeze({
  saber:'ビーム・サーベル',rifle:'ビーム・ライフル',funnel:'フィン・ファンネル',
  punch:'ロケットパンチ',breast:'ブレストファイヤー',photon:'光子力ビーム',
  tomahawk:'ゲッタートマホーク',getterbeam:'ゲッタービーム',stoner:'ストナーサンシャイン',
  blade:'ロシュセイバー',grav:'リープスラッシャー',blackhole:'ブラックホール・キャノン'
});
const normalizedWeaponName = name => String(name||'').toLowerCase().replace(/[\s・·\-‐]/g,'');
function rosterWeaponType(w) {
  if(FX_TYPES.has(w.type)&&w.type!=='melee')return w.type;
  const name=`${w.name||''} ${w.nameJa||''} ${w.nameEn||''}`;
  if(/블랙홀|블랙 홀|ブラックホール|black.?hole/i.test(name))return 'blackhole';
  if(/판넬|비트|ファンネル|ファング|ビット|funnel|\bbit\b|fang/i.test(name))return 'funnel';
  if(/스토너|선샤인|리프.?슬래셔|サンシャイン|リープ.?スラッシャー|sunshine/i.test(name))return 'orb';
  if(/파이어|화염|러스트.?허리케인|ブレスト|ファイヤ|ファイア|ルストハリケーン|fire|flame/i.test(name))return 'flame';
  if(/미사일|로켓|바주카|아이언.?커터|ミサイル|ロケット|バズーカ|アイアンカッター|missile|rocket|bazooka/i.test(name))return 'rocket';
  if(/ゲッターレザー/.test(name))return 'melee';
  // The original 格闘/射撃 category controls pilot stats, not whether an
  // animation is a beam: Getter beams are 格闘 weapons, beam sabers are blades.
  if(w.type==='melee'&&/사벨|세이버|소드|블레이드|나이프|토마호크|サーベル|セイバー|ソード|ブレード|ナイフ|トマホーク/i.test(name))return 'melee';
  if(/빔|광선|광자|레이저|파동포|ビーム|光線|光子|レーザー|波動砲|beam|laser/i.test(name)||String(w.sourceAttributes||'').includes('B'))return 'beam';
  if(/발칸|발칸포|머신건|기관|산탄|マシンガン|バルカン|ガトリング|機銃|機関|散弾|ライフル|machine.?gun|vulcan|gatling|rifle/i.test(name))return 'bullet';
  return w.type==='melee'?'melee':'beam';
}
function rosterTemplate(unit) {
  const profile=ROSTER_PROFILES[unit.role]||ROSTER_PROFILES.real;
  const primaryPilotId=Object.hasOwn(unit,'mainPilotId')?unit.mainPilotId:unit.pilotIds?.[0]||null;
  const pilot=pilotsById.get(primaryPilotId),series=seriesById.get(unit.seriesId);
  const sizeHp=unit.size==='S'?-800:unit.size==='L'?500:unit.size==='2L'?1000:unit.size==='3L'?1800:0;
  // Map weapons stay in the researched catalogue. This tactical engine has a
  // single-target selector, so it never silently turns a MAP attack into one.
  const knownWeapons=Array.isArray(unit.weapons)?unit.weapons.filter(w=>typeof w.name==='string'&&w.name&&!w.map):[];
  const sourceWeapons=knownWeapons.length?knownWeapons:[{name:'기본 공격 (웹 재구성)',type:unit.role==='super'?'melee':'ranged',reconstructed:true}];
  const weapons=sourceWeapons.map((w,index)=>{
    const type=rosterWeaponType(w),close=type==='melee',ammo=type==='bullet'||type==='rocket';
    const finisher=index>0&&index===sourceWeapons.length-1;
    const sourceIndex=unit.weapons?.indexOf(w)??-1;
    const value=weapon(`roster-${unit.id}-${sourceIndex>=0?sourceIndex+1:index+1}`,w.name,type,profile.power+Math.min(index,5)*380,
      close?1:unit.role==='battleship'?2:1,close?2:unit.role==='battleship'?7:type==='funnel'?6:5,
      ammo?0:close?5:finisher?30:15,ammo?12:0,finisher?110:100,close||unit.role!=='battleship');
    return {...value,nameJa:w.nameJa||'',map:Boolean(w.map),sourceType:w.type,sourceUrls:w.sourceUrls||unit.sourceUrls||[],balanceSource:'web-reconstruction',reconstructedName:Boolean(w.reconstructed)};
  });
  const metadata={rosterId:unit.id,seriesId:unit.seriesId,role:unit.role,size:unit.size||'M',familyId:unit.familyId||unit.parentId||unit.id,parentId:unit.parentId||null,form:unit.form||'base',
    primaryPilotId,pilotIds:unit.pilotIds||[],subPilotIds:unit.subPilotIds||[],subPilots:(unit.subPilotIds||[]).map(id=>pilotsById.get(id)?.name||id),
    availability:unit.availability,sourceUrls:unit.sourceUrls||[],balanceSource:'web-reconstruction',omittedMapWeaponCount:(unit.weapons||[]).filter(w=>w.map).length,code:unit.nameEn||unit.id.toUpperCase()};
  const generated={...profile,...metadata,kind:unit.id,name:unit.name,pilot:pilot?.name||unit.pilot||'파일럿 미배정',
    subtitle:series?.name||series?.label||unit.seriesId,hp:profile.hp+sizeHp,moveType:unit.role==='battleship'||unit.form==='transform'?'air':'ground',
    quote:'목표 확인. 공격을 개시한다!',boss:unit.availability?.kind==='boss',spirits:unit.role==='super'?['strike','hotblood','repair','focus']:['focus','strike','hotblood','soul','repair'],weapons};
  delete generated.power;
  const legacy=LEGACY_TEMPLATES[unit.id];
  if(legacy){
    const used=new Set();
    generated.weapons=legacy.weapons.map(original=>{
      const found=weapons.find(candidate=>normalizedWeaponName(candidate.name)===normalizedWeaponName(original.name)||
        normalizedWeaponName(candidate.nameJa)===normalizedWeaponName(LEGACY_WEAPON_NAMES_JA[original.id]));
      if(found)used.add(found.id);
      return {...(found||{}),...original,name:found?.name||original.name,balanceSource:'web-reconstruction'};
    });
    generated.weapons.push(...weapons.filter(candidate=>!used.has(candidate.id)));
  }
  return {...generated,...(legacy||{}),...metadata,name:unit.name,weapons:generated.weapons,
    pilot:pilot?.name||legacy?.pilot||generated.pilot};
}
export const UNIT_TEMPLATES = Object.freeze({
  ...Object.fromEntries(ROSTER_UNITS.map(unit=>[unit.id,rosterTemplate(unit)])),
  zaku:LEGACY_TEMPLATES.zaku,artillery:LEGACY_TEMPLATES.artillery,boss:LEGACY_TEMPLATES.boss
});

function familyKey(kind) {
  let unit=rosterById.get(kind),key=unit?.familyId||unit?.id||kind;
  const seen=new Set();
  while(unit?.parentId&&!seen.has(unit.id)){
    seen.add(unit.id);unit=rosterById.get(unit.parentId);
    if(unit)key=unit.familyId||unit.id;
  }
  return key;
}
function canonicalPilotId(id) {
  const seen=new Set();
  while(id&&!seen.has(id)&&pilotsById.get(id)?.aliasOf){seen.add(id);id=pilotsById.get(id).aliasOf;}
  return id||null;
}
export function getSelectablePilots(kind) {
  const unit=rosterById.get(kind);if(!unit)return [];
  const main=Object.hasOwn(unit,'mainPilotId')?unit.mainPilotId:unit.pilotIds?.[0];
  return [...new Set([main,...(unit.selectablePilotIds||unit.alternatePilotIds||[])])].filter(id=>pilotsById.has(id));
}
export function effectivePilot(kind,campaign={}) {
  const unit=rosterById.get(kind);if(!unit)return null;
  const selected=campaign?.pilotAssignments?.[kind],allowed=getSelectablePilots(kind);
  const primary=Object.hasOwn(unit,'mainPilotId')?unit.mainPilotId:unit.pilotIds?.[0];
  return pilotsById.get(selected&&allowed.includes(selected)?selected:primary)||null;
}
function seedPilotProgress(campaign) {
  campaign.pilotProgress=campaign.pilotProgress||{};
  for(const [kind,progress] of Object.entries(campaign.pilots||{})){
    if(!progress||!UNIT_TEMPLATES[kind])continue;
    const id=canonicalPilotId(progress.pilotId??UNIT_TEMPLATES[kind].primaryPilotId);
    if(id&&pilotsById.has(id)&&!Object.hasOwn(campaign.pilotProgress,id))campaign.pilotProgress[id]={level:progress.level,xp:progress.xp,kills:progress.kills};
  }
}
function formationConflict(kinds,kind,campaign={}) {
  const pilotId=canonicalPilotId(effectivePilot(kind,campaign)?.id);
  return kinds.find(other=>other===kind||familyKey(other)===familyKey(kind)||
    (pilotId&&canonicalPilotId(effectivePilot(other,campaign)?.id)===pilotId));
}
export function formationStatus(input,campaign={}) {
  if(!Array.isArray(input)||input.length!==4)return {ok:false,error:'출격 기체를 네 기 선택하세요.'};
  const formation=[];
  for(const kind of input){
    if(typeof kind!=='string'||!allyKindSet.has(kind))return {ok:false,error:'출격할 수 없는 기체가 포함되어 있습니다.'};
    const conflict=formationConflict(formation,kind,campaign);
    if(conflict)return {ok:false,error:`${UNIT_TEMPLATES[kind].name}: 같은 기체의 형태 또는 같은 주 파일럿을 중복 편성할 수 없습니다.`,conflict};
    formation.push(kind);
  }
  return {ok:true,formation};
}
export function normalizeFormation(input,campaign={}) {
  const formation=[];
  for(const kind of [...(Array.isArray(input)?input:[]),...DEFAULT_FORMATION,...ALLY_KINDS]){
    if(allyKindSet.has(kind)&&!formationConflict(formation,kind,campaign))formation.push(kind);
    if(formation.length===4)break;
  }
  return formation;
}
export function setFormation(g,input) {
  const result=formationStatus(input,g?.campaign);if(!result.ok)return result;
  if(!g?.campaign)return {ok:false,error:'편성을 저장할 작전이 없습니다.'};
  g.campaign.formation=[...result.formation];
  return {ok:true,formation:[...result.formation],appliesTo:'next-sortie'};
}
export function setPilotAssignment(g,kind,pilotId) {
  if(!g?.campaign)return {ok:false,error:'파일럿 배정을 저장할 작전이 없습니다.'};
  if(!allyKindSet.has(kind)||!getSelectablePilots(kind).includes(pilotId))return {ok:false,error:'이 기체에 배정할 수 없는 파일럿입니다.'};
  const pilotAssignments={...(g.campaign.pilotAssignments||{})},affectedKinds=[];
  // A protagonist choice follows the same hull's upgrades/forms, provided
  // that each form explicitly lists that pilot as a valid selection.
  for(const candidate of ALLY_KINDS){
    if(familyKey(candidate)===familyKey(kind)&&getSelectablePilots(candidate).includes(pilotId)){
      pilotAssignments[candidate]=pilotId;affectedKinds.push(candidate);
    }
  }
  const candidateCampaign={...g.campaign,pilotAssignments};
  const formation=formationStatus(g.campaign.formation||DEFAULT_FORMATION,candidateCampaign);
  if(!formation.ok)return formation;
  seedPilotProgress(g.campaign);
  g.campaign.pilotAssignments=pilotAssignments;
  return {ok:true,pilot:pilotsById.get(pilotId),pilotId,kind,affectedKinds,appliesTo:'next-sortie'};
}

export const SCENARIOS = Object.freeze([
  { id: 'city', index: 0, name: '푸른 별의 수호자', title: '푸른 별의 수호자', location: '지구 · 제7 방위 구역', subtitle: '도시 방어 작전', difficulty: 'NORMAL', reward: 18000, turnLimit: 18, environment: 'city',
    briefing: '정체불명의 기동 병기가 도시 외곽에 접근 중이다. 네 기체의 힘을 모아 방어선을 돌파하고 적 부대를 격파하라.',
    objective: '적 부대 전멸', loss: '아군 전멸 또는 18턴 초과', allyStarts: [[2,3],[2,7],[1,5],[3,9]],
    enemies: [['zaku',9,3],['zaku',11,6],['zaku',13,9],['zaku',14,2],['artillery',15,6],['artillery',15,10]], reinforcements: [] },
  { id: 'orbit', index: 1, name: '별들의 교차점', title: '별들의 교차점', location: '지구 궤도 · 잔해 지대', subtitle: '궤도 요격 작전', difficulty: 'HARD', reward: 24000, turnLimit: 18, environment: 'space',
    briefing: '궤도에 집결한 적 함대를 요격한다. 소행성 뒤에서 포격을 피하고, 제3턴에 접근하는 증원 부대에 대비하라.',
    objective: '증원을 포함한 모든 적 격파', loss: '아군 전멸 또는 18턴 초과', allyStarts: [[2,3],[2,8],[3,5],[1,6]],
    enemies: [['zaku',10,2],['zaku',10,9],['zaku',12,5],['artillery',15,3],['artillery',15,8]],
    reinforcements: [{turn:3,units:[['zaku',16,1],['zaku',16,10],['artillery',17,6]]}] },
  { id: 'fortress', index: 2, name: '새벽을 여는 일격', title: '새벽을 여는 일격', location: '적 중앙 요새 · 제로 게이트', subtitle: '최종 결전', difficulty: 'EXPERT', reward: 40000, turnLimit: 22, environment: 'fortress',
    briefing: '침공을 지휘하는 중추 제어체 아크 데몬을 격파하라. 보급 거점을 활용해 전열을 정비하고 강력한 필살기로 적 요새를 돌파하라.',
    objective: '아크 데몬 및 호위 부대 격파', loss: '아군 전멸 또는 22턴 초과', allyStarts: [[2,2],[2,8],[1,5],[3,10]],
    enemies: [['zaku',8,2],['zaku',8,9],['zaku',11,5],['artillery',12,2],['artillery',12,9],['artillery',15,4],['boss',16,6]], reinforcements: [] }
]);

const clone = value => JSON.parse(JSON.stringify(value));
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const distance = (a,b) => Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
const fail = error => ({ok:false,error});
const success = data => ({ok:true,...data});
const inBounds = (g,x,y) => Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&y>=0&&x<g.width&&y<g.height;
const living = u => u.hp>0;
const allies = g => g.units.filter(u=>u.team==='ally'&&living(u));
const enemies = g => g.units.filter(u=>u.team==='enemy'&&living(u));

export function getUnit(g,id) { if(!g||!Array.isArray(g.units)||id==null)return undefined;return typeof id==='object' ? g.units.find(u=>u.id===id.id) : g.units.find(u=>u.id===id); }
export function getScenario(id=0) { const named=typeof id==='string'&&SCENARIOS.find(s=>s.id===id);return named||SCENARIOS[clamp(Math.trunc(Number(id)||0),0,SCENARIOS.length-1)]; }
export function getTerrain(g,x,y) { return TERRAIN[g.terrain[y]?.[x]]||TERRAIN.plain; }
export function livingUnits(g,team) { return g.units.filter(u=>living(u)&&(!team||u.team===team)); }

function makeTerrain(index) {
  const map = Array.from({length:12},()=>Array(18).fill(index===1?'space':'plain'));
  const fill=(type,x,y,w,h)=>{for(let yy=y;yy<y+h;yy++)for(let xx=x;xx<x+w;xx++)map[yy][xx]=type;};
  if(index===0){
    fill('road',0,5,18,2);fill('road',5,0,2,12);fill('road',12,0,1,12);
    fill('city',7,1,3,3);fill('city',7,8,3,3);fill('city',13,7,2,2);
    fill('forest',3,1,2,2);fill('forest',3,8,2,3);fill('forest',10,7,2,2);fill('forest',15,0,3,2);
    fill('water',15,9,3,3);map[10][15]='road';map[3][9]='road';map[3][2]='base';map[8][2]='base';
  }else if(index===1){
    fill('asteroid',6,1,2,3);fill('asteroid',8,7,3,2);fill('asteroid',12,4,2,3);fill('asteroid',14,10,3,2);
    map[5][2]='base';map[6][3]='base';
  }else{
    fill('road',0,5,18,2);fill('road',6,0,2,12);fill('road',12,0,2,12);
    fill('mountain',9,0,1,3);fill('mountain',9,9,1,3);fill('mountain',9,4,1,1);fill('mountain',9,7,1,1);
    fill('city',14,1,3,3);fill('city',14,8,3,3);fill('forest',3,1,2,2);fill('forest',3,8,2,2);
    map[5][7]='base';map[6][7]='base';map[6][16]='base';
  }
  return map;
}

function pilotProgress(kind,campaign,activePilot) {
  const pilotId=canonicalPilotId(activePilot?.id),shared=pilotId&&campaign.pilotProgress?.[pilotId];
  if(shared)return shared;
  const legacy=campaign.pilots?.[kind];
  const legacyPilotId=canonicalPilotId(legacy?.pilotId??UNIT_TEMPLATES[kind]?.primaryPilotId);
  return legacy&&legacyPilotId===pilotId?legacy:{};
}
function makeUnit(kind,team,x,y,id,campaign,difficulty) {
  const t=UNIT_TEMPLATES[kind], upgrades=campaign.upgrades?.[kind]||{},activePilot=effectivePilot(kind,campaign);
  const pilot=team==='ally'?pilotProgress(kind,campaign,activePilot):{},level=pilot.level||1;
  const rank=pilotRank(pilot.kills||0);
  const factor=team==='enemy'?(difficulty==='easy'?.75:difficulty==='hard'?1.18:1):1;
  const maxHp=Math.round((t.hp+(upgrades.hp||0)*600)*factor);
  const maxEn=t.en+(upgrades.en||0)*15;
  const maxSp=t.sp+(team==='ally'?(level-1)*2:0);
  return {...clone(t),pilot:activePilot?.name||t.pilot,pilotId:activePilot?.id||null,primaryPilotId:activePilot?.id||t.primaryPilotId||null,
    quote:activePilot&&activePilot.id!==t.primaryPilotId?'목표 확인. 공격을 개시한다!':t.quote,
    id,team,x,y,maxHp,hp:maxHp,maxEn,en:maxEn,maxSp,sp:Math.floor(maxSp*rank.spRatio),morale:100+rank.moraleBonus,
    armor:Math.round((t.armor+(upgrades.armor||0)*100)*factor),accuracy:t.accuracy+level-1,evasion:t.evasion+level-1,
    weapons:t.weapons.map(w=>({...w,power:Math.round((w.power+(upgrades.weapon||0)*200)*factor),ammo:w.maxAmmo||0})),
    moved:false,acted:false,moveOrigin:null,status:{focus:false,strike:false,hotblood:false,soul:false},kills:pilot.kills||0,level,xp:pilot.xp||0,
    exc:rank.initialExc,ex:emptyEx(),reaction:'counter',defenses:defenseTraits(kind),supportSkill:team==='ally'?1:0,supportRemaining:team==='ally'?1:0};
}

/** Creates an isolated unit for the catalogue / animation studio, without
 * replacing a deployed unit or changing campaign resources. */
export function createPreviewUnit(kind,options={}) {
  if(!Object.hasOwn(UNIT_TEMPLATES,kind))return null;
  const team=options.team==='enemy'?'enemy':'ally';
  const campaign=clone(options.campaign||{upgrades:{},pilots:{}});
  campaign.upgrades=isRecord(campaign.upgrades)?campaign.upgrades:{};
  campaign.pilots=isRecord(campaign.pilots)?campaign.pilots:{};
  campaign.pilotAssignments=isRecord(campaign.pilotAssignments)?campaign.pilotAssignments:{};
  campaign.pilotProgress=isRecord(campaign.pilotProgress)?campaign.pilotProgress:{};
  if(Number.isInteger(options.level)){
    const active=effectivePilot(kind,campaign),saved=pilotProgress(kind,campaign,active),pilotId=canonicalPilotId(active?.id);
    const progress={level:clamp(options.level,1,99),kills:saved.kills||0,xp:0};
    campaign.pilots[kind]={...progress,pilotId:active?.id||null};
    if(pilotId)campaign.pilotProgress[pilotId]=progress;
  }
  const unit=makeUnit(kind,team,Number.isInteger(options.x)?options.x:2,Number.isInteger(options.y)?options.y:5,
    options.id||`preview-${kind}`,campaign,options.difficulty||'normal');
  if(Number.isFinite(options.morale))unit.morale=clamp(options.morale,50,150);
  return unit;
}

export function createGame(scenarioIndex=0, options={}) {
  const s=getScenario(scenarioIndex), campaign=clone(options.campaign||{credits:6000,upgrades:{},cleared:[]});
  campaign.credits=Number.isFinite(campaign.credits)?Math.max(0,campaign.credits):6000;
  campaign.upgrades=campaign.upgrades||{};campaign.cleared=Array.isArray(campaign.cleared)?campaign.cleared:[];
  campaign.pilots=campaign.pilots||{};
  campaign.pilotAssignments=isRecord(campaign.pilotAssignments)?campaign.pilotAssignments:{};
  campaign.pilotProgress=isRecord(campaign.pilotProgress)?campaign.pilotProgress:{};
  seedPilotProgress(campaign);
  campaign.formation=normalizeFormation(options.formation??campaign.formation,campaign);
  const g={version:SAVE_VERSION,scenarioIndex:s.index,scenarioId:s.id,title:s.name,width:18,height:12,terrain:makeTerrain(s.index),
    units:[],turn:1,phase:'player',seed:(options.seed??20261206)>>>0,initialSeed:(options.seed??20261206)>>>0,
    difficulty:['easy','normal','hard'].includes(options.difficulty)?options.difficulty:'normal',campaign,
    cheats:{godMode:false,infiniteResources:false,oneHit:false},log:[],stats:{attacks:0,damage:0,kills:0,spirits:0,exActions:0,supports:0},
    enemyQueue:[],enemyCursor:0,reinforcementsSpawned:[],rewardGranted:false};
  campaign.formation.forEach((kind,i)=>g.units.push(makeUnit(kind,'ally',...s.allyStarts[i],`ally-${kind}`,campaign,g.difficulty)));
  s.enemies.forEach(([kind,x,y],i)=>g.units.push(makeUnit(kind,'enemy',x,y,`enemy-${i}`,{upgrades:{}},g.difficulty)));
  if(s.index===2)g.units.filter(u=>u.team==='ally').forEach(u=>u.morale+=10);
  log(g,`${s.name} · 작전 개시`);return g;
}

function log(g,message) { g.log.push({turn:g.turn,phase:g.phase,message});if(g.log.length>80)g.log.shift(); }
function random(g) { g.seed=(Math.imul(g.seed,1664525)+1013904223)>>>0;return g.seed/4294967296; }
function ownPhase(g,u) { return (g.phase==='player'&&u.team==='ally')||(g.phase==='enemy'&&u.team==='enemy'); }
function canAct(g,u) { if(!u||!living(u))return fail('행동할 기체가 없습니다.');if(!ownPhase(g,u))return fail('현재 진영의 턴이 아닙니다.');if(u.acted)return fail('이미 행동을 마쳤습니다.');return success(); }

export function effectiveMove(u) {return u.move+(u.ex?.boostDash?2:0);}
export function exActionStatus(g,id,actionId) {
  const u=getUnit(g,id),action=EX_ACTIONS[actionId];
  if(!u||u.team!=='ally'||!living(u))return fail('아군 기체를 선택하세요.');
  if(g.phase!=='player')return fail('아군 턴에만 사용할 수 있습니다.');
  if(!Object.hasOwn(EX_ACTIONS,actionId))return fail('알 수 없는 Ex 액션입니다.');
  if(actionId==='boostDash'&&u.moveOrigin?.boostDash)return fail('현재 이동에 이미 적용되었습니다. 이동 취소 또는 행동 완료 후 사용하세요.');
  if(u.ex[actionId])return fail('이미 적용 중입니다.');
  if(u.exc<action.cost)return fail(`ExC ${action.cost} 필요`);
  return success({unit:u,action});
}
export function useExAction(g,id,actionId) {
  const check=exActionStatus(g,id,actionId);if(!check.ok)return check;
  const {unit:u,action}=check;u.exc-=action.cost;u.ex[actionId]=true;g.stats.exActions++;
  log(g,`${u.name} · ${action.name} · ExC ${u.exc}`);return success({unit:u,action});
}
export function setReaction(g,id,reaction) {
  const u=getUnit(g,id);if(!u||!living(u)||u.team!=='ally')return fail('아군 기체를 선택하세요.');
  if(!Object.hasOwn(REACTIONS,reaction))return fail('알 수 없는 대응입니다.');
  if(!['player','enemy'].includes(g.phase))return fail('종료된 작전입니다.');
  u.reaction=reaction;return success({unit:u,reaction});
}
export function levelXpRequired(level=1) {return 200+(level-1)*50;}
function gainExperience(g,u,amount) {
  if(u.team!=='ally')return 0;
  u.xp+=amount;let levels=0;
  while(u.level<99&&u.xp>=levelXpRequired(u.level)){
    u.xp-=levelXpRequired(u.level);u.level++;u.maxSp+=2;u.accuracy++;u.evasion++;u.exc=Math.min(10,u.exc+1);levels++;
  }
  if(u.level===99)u.xp=Math.min(u.xp,levelXpRequired(99)-1);
  const progress={level:u.level,xp:u.xp,kills:u.kills};
  g.campaign.pilots[u.kind]={...progress,pilotId:u.pilotId||null};
  const pilotId=canonicalPilotId(u.pilotId);
  if(pilotId){g.campaign.pilotProgress=g.campaign.pilotProgress||{};g.campaign.pilotProgress[pilotId]=progress;}
  if(levels)log(g,`${u.pilot} · LEVEL ${u.level} · ExC +${levels}`);return levels;
}

/** Dijkstra is used because forest, city, water and debris cost two movement. */
export function reachableTiles(g,id, options={}) {
  const u=getUnit(g,id);if(!u||!living(u)||(!options.ignoreActions&&(u.moved||u.acted)))return [];
  const key=(x,y)=>`${x},${y}`, origin={x:u.x,y:u.y,cost:0,path:[{x:u.x,y:u.y}]};
  const found=new Map([[key(u.x,u.y),origin]]), open=[origin];
  const occupied=new Map(g.units.filter(o=>living(o)&&o.id!==u.id).map(o=>[key(o.x,o.y),o]));
  while(open.length){
    open.sort((a,b)=>a.cost-b.cost||a.y-b.y||a.x-b.x);const p=open.shift();
    if(found.get(key(p.x,p.y))!==p)continue;
    for(const [dx,dy] of [[0,-1],[-1,0],[1,0],[0,1]]){
      const x=p.x+dx,y=p.y+dy;if(!inBounds(g,x,y)||(occupied.has(key(x,y))&&!u.ex.boostDash))continue;
      const t=getTerrain(g,x,y);if(t.blocked)continue;
      const cost=p.cost+(u.moveType==='air'||u.ex.boostDash?1:t.cost);if(cost>effectiveMove(u))continue;
      const old=found.get(key(x,y));if(old&&old.cost<=cost)continue;
      const next={x,y,cost,path:[...p.path,{x,y}]};found.set(key(x,y),next);open.push(next);
    }
  }
  return [...found.values()].filter(p=>!occupied.has(key(p.x,p.y)));
}

export function moveUnit(g,id,x,y) {
  const u=getUnit(g,id), valid=canAct(g,u);if(!valid.ok)return valid;if(u.moved)return fail('이동은 한 번만 가능합니다.');
  const tile=reachableTiles(g,id).find(p=>p.x===x&&p.y===y);if(!tile)return fail('이동 범위 밖이거나 경로가 막혀 있습니다.');
  if(x===u.x&&y===u.y)return success({unit:u,path:tile.path,from:{x,y},to:{x,y},unchanged:true});
  const from={x:u.x,y:u.y};u.moveOrigin={...from,boostDash:u.ex.boostDash};u.x=x;u.y=y;u.moved=true;u.ex.boostDash=false;
  return success({unit:u,from,to:{x,y},path:tile.path});
}

export function cancelMove(g,id) {
  const u=getUnit(g,id), valid=canAct(g,u);if(!valid.ok)return valid;if(!u.moveOrigin)return fail('취소할 이동이 없습니다.');
  const from={x:u.x,y:u.y}, to={...u.moveOrigin};
  if(g.units.some(o=>living(o)&&o.id!==id&&o.x===to.x&&o.y===to.y))return fail('원래 위치에 다른 기체가 있습니다.');
  if(u.moveOrigin.boostDash)u.ex.boostDash=true;
  u.x=to.x;u.y=to.y;u.moved=false;u.moveOrigin=null;return success({unit:u,from,to});
}

export function weaponStatus(g,id,weaponId, options={}) {
  const u=getUnit(g,id);if(!u||!living(u))return fail('기체를 찾을 수 없습니다.');
  const w=u.weapons.find(w=>w.id===weaponId);if(!w)return fail('무기가 없습니다.');
  if(!options.counter&&!options.ignoreActions&&u.acted)return fail('행동 완료');
  if(!options.counter&&u.moved&&!w.postMove)return fail('이동 후 사용 불가');
  if(u.morale<w.morale)return fail(`기력 ${w.morale} 필요`);
  if(!(g.cheats.infiniteResources&&u.team==='ally')){
    if(u.en<w.enCost)return fail('EN 부족');if(w.maxAmmo>0&&w.ammo<1)return fail('탄약 부족');
  }
  return success({weapon:w});
}

export function availableTargets(g,id,weaponId) {
  const u=getUnit(g,id), w=weaponStatus(g,id,weaponId);if(!u||!w.ok)return [];
  return g.units.filter(target=>living(target)&&target.team!==u.team&&distance(u,target)>=w.weapon.minRange&&distance(u,target)<=w.weapon.maxRange);
}

function attackNumbers(g,a,d,w, options={}) {
  const reaction=options.reaction||'counter',support=Boolean(options.support),direct=Boolean(a.ex.directAttack&&!support),terrain=getTerrain(g,d.x,d.y);
  const baseHit=82+(a.accuracy-95)-d.evasion+(a.status.focus?30:0)-(d.status.focus?30:0)-terrain.evade+(a.morale-d.morale)*.2;
  const baseHitChance=a.status.strike?100:clamp(Math.round(baseHit*(reaction==='evade'?.5:1)),0,100);
  // Manual p. 24: special evasion becomes active at morale 130.
  const specialEvadeChance=!direct&&!a.status.strike&&d.morale>=130?(d.defenses?.specialEvade||0):0;
  const hitChance=Math.round(baseHitChance*(1-specialEvadeChance));
  let baseDamage=Math.max(250,Math.round((w.power*(.75+a.morale/400)-d.armor*.8)*(1-terrain.defense)));
  const spiritMultiplier=support?1:a.status.soul?2.2:a.status.hotblood?2:1;
  if(!direct){baseDamage*=1-(d.defenses?.sizePenalty||0);if(d.morale>=130)baseDamage*=1-(d.defenses?.guard||0);}
  baseDamage*=spiritMultiplier;
  const barrierAbsorbed=direct?0:Math.min(baseDamage,d.defenses?.barrier||0);
  baseDamage-=barrierAbsorbed;
  // Shield defense is a physical guard: damage received is 40%, not 50%.
  const shieldDefense=reaction==='defend'&&!direct&&Boolean(d.defenses?.shield);
  if(reaction==='defend')baseDamage*=shieldDefense?.4:.5;
  if(support)baseDamage*=.5;
  baseDamage=Math.round(baseDamage);
  const guaranteedCritical=Boolean(a.ex.smashHit),criticalChance=guaranteedCritical?100:spiritMultiplier>1?0:clamp(8+Math.floor((a.morale-100)/3)+(a.kind==='nu'?5:0),5,30);
  if(a.team==='ally'&&g.cheats.oneHit)baseDamage=d.hp;
  if(d.team==='ally'&&g.cheats.godMode)baseDamage=0;
  return {hitChance,baseHitChance,specialEvadeChance,shieldDefense,barrierAbsorbed,baseDamage,damage:Math.round(baseDamage*(guaranteedCritical?1.25:1)),criticalChance,guaranteedCritical,directAttack:direct,reaction,spiritMultiplier,barrierIgnored:direct&&(d.defenses?.barrier||0)>0};
}

function bestCounter(g,attacker,defender) {
  const dist=distance(attacker,defender), choices=defender.weapons.filter(w=>weaponStatus(g,defender.id,w.id,{counter:true,ignoreActions:true}).ok&&dist>=w.minRange&&dist<=w.maxRange);
  choices.sort((a,b)=>attackNumbers(g,defender,attacker,b).damage-attackNumbers(g,defender,attacker,a).damage||a.enCost-b.enCost);
  return choices[0]||null;
}

export function availableSupportAttacks(g,attackerId,defenderId, options={}) {
  const a=getUnit(g,attackerId),d=getUnit(g,defenderId);if(!a||!d||!living(a)||!living(d)||a.team===d.team)return [];
  const reaction=options.reaction||d.reaction||'counter';if(!Object.hasOwn(REACTIONS,reaction))return [];
  const choices=[];
  for(const u of g.units){
    if(u.id===a.id||u.team!==a.team||!living(u)||u.acted||u.supportSkill<1||u.supportRemaining<1||distance(a,u)!==1||getTerrain(g,a.x,a.y).blocked)continue;
    const range=distance(u,d);
    for(const w of u.weapons){
      if(!weaponStatus(g,u.id,w.id).ok||range<w.minRange||range>w.maxRange)continue;
      const f=attackNumbers(g,u,d,w,{support:true,reaction});choices.push({unitId:u.id,name:u.name,weaponId:w.id,weaponName:w.name,...f});
    }
  }
  return choices.sort((a,b)=>b.damage*b.hitChance-a.damage*a.hitChance);
}

export function forecast(g,attackerId,defenderId,weaponId, options={}) {
  const a=getUnit(g,attackerId),d=getUnit(g,defenderId);if(!a||!d||!living(a)||!living(d))return fail('유효한 대상을 선택하세요.');
  if(a.team===d.team)return fail('아군을 공격할 수 없습니다.');
  const check=weaponStatus(g,a.id,weaponId);if(!check.ok)return check;const w=check.weapon, dist=distance(a,d);
  if(dist<w.minRange||dist>w.maxRange)return fail('무기 사거리 밖입니다.');
  const reaction=options.reaction||d.reaction||'counter';if(!Object.hasOwn(REACTIONS,reaction))return fail('알 수 없는 대응입니다.');
  const numbers=attackNumbers(g,a,d,w,{reaction}),cw=reaction==='counter'?bestCounter(g,a,d):null;
  const support=options.support?availableSupportAttacks(g,a.id,d.id,{reaction})[0]||null:null;
  return success({...numbers,weapon:w,range:dist,counter:cw?{weaponId:cw.id,name:cw.name,type:cw.type,...attackNumbers(g,d,a,cw)}:null,support});
}

function consume(g,u,w) { if(!(g.cheats.infiniteResources&&u.team==='ally')){u.en=Math.max(0,u.en-w.enCost);if(w.maxAmmo)w.ammo--;} }

function strike(g,a,d,w, options={}) {
  const numbers=attackNumbers(g,a,d,w,options), attacker=clone(a), defender=clone(d), hpBefore=d.hp;
  consume(g,a,w);const hitRoll=random(g)*100,hit=hitRoll<numbers.hitChance,critical=hit&&random(g)*100<numbers.criticalChance;
  const specialEvaded=!hit&&numbers.specialEvadeChance>0&&hitRoll<numbers.baseHitChance;
  const damage=hit?Math.min(d.hp,Math.round(numbers.baseDamage*(critical?1.25:1))):0;
  d.hp=Math.max(0,d.hp-damage);
  if(!options.support){a.status.hotblood=false;a.status.soul=false;a.ex.directAttack=false;}
  return {attacker,defender,weapon:clone(w),hit,critical,damage,hitChance:numbers.hitChance,reaction:numbers.reaction,directAttack:numbers.directAttack,barrierIgnored:numbers.barrierIgnored,shieldDefense:hit&&numbers.shieldDefense,barrierAbsorbed:hit?numbers.barrierAbsorbed:0,specialEvadeChance:numbers.specialEvadeChance,specialEvaded,isSupport:Boolean(options.support),defenderHpBefore:hpBefore,defenderHpAfter:d.hp,attackerEnAfter:a.en,excGained:0,levelsGained:0,defeated:d.hp===0?[d.id]:[]};
}

/** Keep the complete exchange on the forecast's combat stats. Rewards and
 * morale are committed after all HP/resource changes and lethal checks. */
function awardStrike(g,event) {
  const a=getUnit(g,event.attacker.id),d=getUnit(g,event.defender.id),excBefore=a.exc;
  const {hit,damage}=event,killed=event.defenderHpAfter===0;
  const creditMultiplier=pilotRank(a).creditMultiplier;
  a.morale=clamp(a.morale+(hit?3:1),50,150);d.morale=clamp(d.morale+(hit?2:1),50,150);
  if(killed){a.kills++;a.exc=Math.min(10,a.exc+1);a.morale=clamp(a.morale+5,50,150);if(a.team==='ally'){g.stats.kills++;g.campaign.credits+=Math.round((d.boss?6000:1500)*creditMultiplier);}g.units.filter(u=>living(u)&&u.team===a.team).forEach(u=>u.morale=clamp(u.morale+2,50,150));}
  if(a.team==='ally'){g.stats.attacks++;g.stats.damage+=damage;}
  event.levelsGained=gainExperience(g,a,hit?(killed?150:50):10);event.excGained=a.exc-excBefore;
}

function checkOutcome(g) {
  if(['victory','defeat'].includes(g.phase))return g.phase;
  const scenario=SCENARIOS[g.scenarioIndex];
  if(allies(g).length===0||g.turn>scenario.turnLimit){g.phase='defeat';log(g,allies(g).length===0?'아군 전멸 · 작전 실패':'작전 제한 시간 초과');return g.phase;}
  const pending=scenario.reinforcements.some((_,i)=>!g.reinforcementsSpawned.includes(i));
  if(enemies(g).length===0&&!pending){
    g.phase='victory';if(!g.rewardGranted){g.campaign.credits+=scenario.reward;g.rewardGranted=true;if(!g.campaign.cleared.includes(g.scenarioIndex))g.campaign.cleared.push(g.scenarioIndex);}
    log(g,`작전 성공 · 보상 ${scenario.reward.toLocaleString()} 크레딧`);
  }
  return g.phase;
}

export function resolveAttack(g,attackerId,defenderId,weaponId, options={}) {
  const a=getUnit(g,attackerId),d=getUnit(g,defenderId),valid=canAct(g,a);if(!valid.ok)return valid;
  const f=forecast(g,attackerId,defenderId,weaponId,options);if(!f.ok)return f;
  const multi=a.ex.multiAction,plannedSupport=f.support,w=a.weapons.find(w=>w.id===weaponId), battle=strike(g,a,d,w,{reaction:f.reaction});battle.counter=null;battle.support=null;
  a.ex.multiAction=false;
  a.acted=true;a.moveOrigin=null;
  if(d.hp>0&&a.hp>0&&f.reaction==='counter'){const cw=bestCounter(g,a,d);if(cw){battle.counter=strike(g,d,a,cw);battle.defeated.push(...battle.counter.defeated);}}
  if(plannedSupport&&a.hp>0&&d.hp>0){
    const eligible=availableSupportAttacks(g,a.id,d.id,{reaction:f.reaction}).find(s=>s.unitId===plannedSupport.unitId&&s.weaponId===plannedSupport.weaponId);
    if(eligible){const supporter=getUnit(g,eligible.unitId),sw=supporter.weapons.find(w=>w.id===eligible.weaponId);supporter.supportRemaining--;g.stats.supports++;
      battle.support=strike(g,supporter,d,sw,{support:true,reaction:f.reaction});battle.defeated.push(...battle.support.defeated);
    }
  }
  [battle,battle.counter,battle.support].filter(Boolean).forEach(event=>awardStrike(g,event));
  // Multi Action's condition is the unit's own next attack, not a supporter's kill.
  battle.actionRestored=Boolean(multi&&a.hp>0&&battle.defenderHpAfter===0);
  if(battle.actionRestored){a.acted=false;a.moved=false;a.moveOrigin=null;log(g,`${a.name} · 멀티 액션 · 행동 회복`);}
  log(g,`${a.name} · ${w.name} · ${battle.hit?`${battle.damage.toLocaleString()} 피해`:'회피'}`);
  if(battle.counter)log(g,`${d.name} 반격 · ${battle.counter.hit?`${battle.counter.damage.toLocaleString()} 피해`:'회피'}`);
  if(battle.support)log(g,`${battle.support.attacker.name} 원호 · ${battle.support.hit?`${battle.support.damage.toLocaleString()} 피해`:'회피'}`);
  checkOutcome(g);return success({battle,status:g.phase});
}

export function useSpirit(g,id,spiritId) {
  const u=getUnit(g,id),s=SPIRITS[spiritId];if(!u||!living(u)||u.team!=='ally')return fail('아군 기체를 선택하세요.');
  if(!['player','enemy'].includes(g.phase))return fail('종료된 작전에서는 사용할 수 없습니다.');
  if(!s||!u.spirits.includes(spiritId))return fail('사용할 수 없는 정신 커맨드입니다.');
  if(!g.cheats.infiniteResources&&u.sp<s.cost)return fail('SP가 부족합니다.');
  if(spiritId!=='repair'&&u.status[spiritId])return fail('이미 적용 중입니다.');
  if(spiritId==='repair'&&u.hp===u.maxHp)return fail('HP가 이미 가득 찼습니다.');
  if(!g.cheats.infiniteResources)u.sp-=s.cost;
  if(spiritId==='repair')u.hp=Math.min(u.maxHp,u.hp+Math.round(u.maxHp*.30));else u.status[spiritId]=true;
  g.stats.spirits++;log(g,`${u.pilot} · ${s.name}`);return success({unit:u,spirit:s});
}

export function waitUnit(g,id) {
  const u=getUnit(g,id),valid=canAct(g,u);if(!valid.ok)return valid;u.acted=true;u.moveOrigin=null;return success({unit:u});
}

export function endPlayerTurn(g) {
  if(g.phase!=='player')return fail('아군 턴이 아닙니다.');
  allies(g).forEach(u=>{u.acted=true;u.moveOrigin=null;});g.phase='enemy';g.enemyQueue=enemies(g).map(u=>u.id);g.enemyCursor=0;
  enemies(g).forEach(u=>{u.moved=false;u.acted=false;u.moveOrigin=null;u.en=Math.min(u.maxEn,u.en+10);});
  log(g,'ENEMY PHASE');return success({phase:g.phase,remaining:g.enemyQueue.length});
}

function addReinforcements(g) {
  const scenario=SCENARIOS[g.scenarioIndex],spawned=[];
  scenario.reinforcements.forEach((r,i)=>{
    if(r.turn>g.turn||g.reinforcementsSpawned.includes(i))return;
    g.reinforcementsSpawned.push(i);
    r.units.forEach(([kind,x,y],n)=>{
      let spot={x,y};const free=(p)=>inBounds(g,p.x,p.y)&&!getTerrain(g,p.x,p.y).blocked&&!g.units.some(u=>living(u)&&u.x===p.x&&u.y===p.y);
      if(!free(spot)){const candidates=[];for(let yy=0;yy<g.height;yy++)for(let xx=0;xx<g.width;xx++)if(free({x:xx,y:yy}))candidates.push({x:xx,y:yy});candidates.sort((a,b)=>distance(a,{x,y})-distance(b,{x,y}));spot=candidates[0];}
      if(!spot)return;const u=makeUnit(kind,'enemy',spot.x,spot.y,`reinforcement-${i}-${n}`,{upgrades:{}},g.difficulty);g.units.push(u);spawned.push(u);
    });
    log(g,`적 증원 출현 · ${r.units.length}기`);
  });return spawned;
}

export function startPlayerTurn(g) {
  if(g.phase!=='enemy')return fail('적 턴 종료 후에만 턴을 시작할 수 있습니다.');
  g.turn++;g.phase='player';const spawned=addReinforcements(g);
  allies(g).forEach(u=>{
    u.moved=false;u.acted=false;u.moveOrigin=null;u.status.focus=false;u.status.strike=false;u.ex.smashHit=false;u.supportRemaining=u.supportSkill;
    u.sp=Math.min(u.maxSp,u.sp+5);u.en=Math.min(u.maxEn,u.en+15);u.morale=clamp(u.morale+2,50,150);
    const terrain=getTerrain(g,u.x,u.y);if(terrain.repair){u.hp=Math.min(u.maxHp,u.hp+Math.round(u.maxHp*terrain.repair));u.en=Math.min(u.maxEn,u.en+20);}
  });
  g.enemyQueue=[];g.enemyCursor=0;checkOutcome(g);if(g.phase==='player')log(g,`PLAYER PHASE · TURN ${g.turn}`);
  return success({phase:g.phase,type:'phase',spawned});
}

/** One complete enemy action per call; the UI controls pacing and animations. */
export function nextEnemyAction(g, options={}) {
  if(g.phase!=='enemy')return fail('적 턴이 아닙니다.');checkOutcome(g);if(g.phase!=='enemy')return success({type:'phase',phase:g.phase});
  let u;while(g.enemyCursor<g.enemyQueue.length){u=getUnit(g,g.enemyQueue[g.enemyCursor++]);if(u&&living(u)&&!u.acted)break;u=null;}
  if(!u)return startPlayerTurn(g);
  const targets=allies(g), positions=reachableTiles(g,u.id), origin={x:u.x,y:u.y};let best=null;
  for(const p of positions){
    const moved=p.x!==u.x||p.y!==u.y;
    for(const t of targets){
      const dist=distance(p,t);
      for(const w of u.weapons){
        if(moved&&!w.postMove)continue;if(!weaponStatus(g,u.id,w.id,{ignoreActions:true}).ok||dist<w.minRange||dist>w.maxRange)continue;
        const virtual={...u,x:p.x,y:p.y},f=attackNumbers(g,virtual,t,w,{reaction:options.reaction||t.reaction});
        const score=f.damage*f.hitChance/100+(f.damage>=t.hp?1600:0)+(1-t.hp/t.maxHp)*450+getTerrain(g,p.x,p.y).defense*250-p.cost*22-(moved?80:0);
        if(!best||score>best.score)best={p,t,w,score};
      }
    }
  }
  let path=[origin],movement=null;
  if(best){
    if(best.p.x!==u.x||best.p.y!==u.y){movement=moveUnit(g,u.id,best.p.x,best.p.y);path=movement.path;}
    const attack=resolveAttack(g,u.id,best.t.id,best.w.id,{reaction:options.reaction||best.t.reaction});return {...attack,type:'attack',unitId:u.id,path,from:origin,to:{x:u.x,y:u.y},movement};
  }
  positions.sort((a,b)=>{
    const da=Math.min(...targets.map(t=>distance(a,t))),db=Math.min(...targets.map(t=>distance(b,t)));
    return da-db-getTerrain(g,a.x,a.y).defense+getTerrain(g,b.x,b.y).defense||a.cost-b.cost;
  });
  const p=positions[0];if(p&&(p.x!==u.x||p.y!==u.y)){movement=moveUnit(g,u.id,p.x,p.y);path=movement.path;}
  u.acted=true;u.moveOrigin=null;return success({type:'move',unitId:u.id,path,from:origin,to:{x:u.x,y:u.y}});
}

export const UPGRADE_STATS = Object.freeze({hp:{name:'최대 HP',step:600},en:{name:'최대 EN',step:15},armor:{name:'장갑',step:100},weapon:{name:'무기 위력',step:200}});
export function upgradeCost(g,kind,stat) { const level=g.campaign.upgrades?.[kind]?.[stat]||0;return 2000+level*1000; }
export function upgradeUnit(g,kind,stat) {
  if(!allyKindSet.has(kind)||!Object.hasOwn(UPGRADE_STATS,stat))return fail('유효한 개조 항목이 아닙니다.');
  if(g.phase==='enemy')return fail('적 턴에는 개조할 수 없습니다.');
  const levels=g.campaign.upgrades[kind]||(g.campaign.upgrades[kind]={}),level=levels[stat]||0,cost=upgradeCost(g,kind,stat);
  if(level>=5)return fail('최대 개조 단계입니다.');if(g.campaign.credits<cost)return fail('크레딧이 부족합니다.');
  g.campaign.credits-=cost;levels[stat]=level+1;
  const u=g.units.find(u=>u.kind===kind&&u.team==='ally');if(u){
    if(stat==='hp'){u.maxHp+=600;if(living(u))u.hp+=600;}
    if(stat==='en'){u.maxEn+=15;u.en+=15;}
    if(stat==='armor')u.armor+=100;if(stat==='weapon')u.weapons.forEach(w=>w.power+=200);
  }
  log(g,`${UNIT_TEMPLATES[kind].name} · ${UPGRADE_STATS[stat].name} 개조 ${level+1}`);return success({kind,stat,level:level+1,cost,unit:u});
}

export function nextScenario(g) {
  if(g.phase!=='victory')return fail('현재 작전을 먼저 완료하세요.');
  if(g.scenarioIndex>=SCENARIOS.length-1)return success({complete:true,game:g});
  return success({game:createGame(g.scenarioIndex+1,{seed:g.seed,difficulty:g.difficulty,campaign:g.campaign}),complete:false});
}

export function resetActions(g) {
  if(['victory','defeat'].includes(g.phase))return fail('작전을 다시 시작하세요.');
  g.phase='player';g.enemyQueue=[];g.enemyCursor=0;allies(g).forEach(u=>{u.moved=false;u.acted=false;u.moveOrigin=null;});return success();
}
export function healAll(g) { allies(g).forEach(u=>{u.hp=u.maxHp;u.en=u.maxEn;u.sp=u.maxSp;u.weapons.forEach(w=>w.ammo=w.maxAmmo);});return success(); }
export function setCheat(g,key,value) { if(!Object.hasOwn(g.cheats,key))return fail('알 수 없는 치트입니다.');g.cheats[key]=Boolean(value);return success(); }
export function boostMorale(g,value=150) { allies(g).forEach(u=>u.morale=clamp(Number(value)||150,50,150));return success(); }
export function boostExC(g,value=10) { allies(g).forEach(u=>u.exc=clamp(Math.trunc(Number(value)||0),0,10));return success(); }
export function serializeGame(g) { return JSON.stringify({format:'srw-generation',version:SAVE_VERSION,game:g}); }

function migrateLegacySave(g) {
  if(!Array.isArray(g.units)||!isRecord(g.campaign)||!isRecord(g.stats))return false;
  g.campaign.pilots={};g.stats.exActions=0;g.stats.supports=0;
  for(const u of g.units){
    if(!isRecord(u)||!isRecord(u.status)||!Array.isArray(u.spirits))return false;
    u.status.soul=false;u.exc=0;u.ex=emptyEx();u.xp=0;u.reaction='counter';u.defenses=defenseTraits(u.kind);
    u.supportSkill=u.team==='ally'?1:0;u.supportRemaining=u.supportSkill;
    if(['nu','huckebein'].includes(u.kind)&&!u.spirits.includes('soul'))u.spirits.splice(Math.max(0,u.spirits.indexOf('repair')),0,'soul');
    if(u.team==='ally')g.campaign.pilots[u.kind]={level:u.level,xp:u.xp,kills:u.kills};
  }
  // Preserve already-earned HP, EN, SP, credits, positions and current turn.
  g.version=SAVE_VERSION;return true;
}

function migrateRosterSave(g) {
  if(!Array.isArray(g.units)||!isRecord(g.campaign))return false;
  if(!Object.hasOwn(g.campaign,'formation'))g.campaign.formation=normalizeFormation(g.units.filter(u=>u?.team==='ally').map(u=>u.kind));
  for(const unit of g.units){
    if(!isRecord(unit)||!Array.isArray(unit.weapons)||!Object.hasOwn(UNIT_TEMPLATES,unit.kind))return false;
    if(unit.team!=='ally')continue;
    const upgrade=g.campaign.upgrades?.[unit.kind]?.weapon||0;
    for(const weapon of UNIT_TEMPLATES[unit.kind].weapons){
      if(!unit.weapons.some(saved=>saved?.id===weapon.id))unit.weapons.push({...clone(weapon),power:weapon.power+upgrade*200,ammo:weapon.maxAmmo||0});
    }
  }
  g.version=SAVE_VERSION;return true;
}

export function restoreGame(json) {
  try{
    const data=typeof json==='string'?JSON.parse(json):clone(json),g=data?.game;
    if(data?.format!=='srw-generation'||![1,2,SAVE_VERSION].includes(data.version)||!g||g.version!==data.version)return fail('지원하지 않는 저장 데이터입니다.');
    const migrated=data.version!==SAVE_VERSION;
    if(data.version===1&&!migrateLegacySave(g))return fail('이전 저장 데이터를 변환할 수 없습니다.');
    if(migrated&&!migrateRosterSave(g))return fail('이전 편성 데이터를 변환할 수 없습니다.');
    if(!Number.isInteger(g.scenarioIndex)||!SCENARIOS[g.scenarioIndex]||g.width!==18||g.height!==12||!Array.isArray(g.units)||g.units.length<4||g.units.length>40)return fail('저장 데이터의 구성이 올바르지 않습니다.');
    if(!Array.isArray(g.terrain)||g.terrain.length!==12||g.terrain.some(r=>!Array.isArray(r)||r.length!==18||r.some(t=>!Object.hasOwn(TERRAIN,t))))return fail('지형 데이터가 올바르지 않습니다.');
    if(!['player','enemy','victory','defeat'].includes(g.phase)||!Number.isInteger(g.turn)||g.turn<1||g.turn>100||g.scenarioId!==SCENARIOS[g.scenarioIndex].id||!['easy','normal','hard'].includes(g.difficulty)||!Number.isInteger(g.seed)||g.seed<0||g.seed>4294967295||!Number.isInteger(g.initialSeed)||g.initialSeed<0||g.initialSeed>4294967295||!isRecord(g.campaign)||!Number.isFinite(g.campaign.credits)||g.campaign.credits<0)return fail('게임 상태가 올바르지 않습니다.');
    for(const field of ['pilotAssignments','pilotProgress']){
      if(!Object.hasOwn(g.campaign,field))g.campaign[field]={};
      if(!isRecord(g.campaign[field]))return fail('파일럿 배정·성장 데이터가 올바르지 않습니다.');
    }
    for(const [kind,id] of Object.entries(g.campaign.pilotAssignments))if(!allyKindSet.has(kind)||!getSelectablePilots(kind).includes(id))return fail('파일럿 배정이 올바르지 않습니다.');
    const ids=new Set(),positions=new Set();
    for(const u of g.units){
      if(!isRecord(u)||!Object.hasOwn(UNIT_TEMPLATES,u.kind)||typeof u.id!=='string'||ids.has(u.id)||!['ally','enemy'].includes(u.team)||!inBounds(g,u.x,u.y)||typeof u.moved!=='boolean'||typeof u.acted!=='boolean')return fail('기체 데이터가 올바르지 않습니다.');
      ids.add(u.id);if(living(u)){const key=`${u.x},${u.y}`;if(positions.has(key))return fail('기체 위치가 중복되어 있습니다.');positions.add(key);}
      if(['hp','maxHp','en','maxEn','sp','maxSp','armor','accuracy','evasion','move','morale'].some(k=>!Number.isFinite(u[k]))||u.hp<0||u.hp>u.maxHp||u.en<0||u.en>u.maxEn||u.sp<0||u.sp>u.maxSp||u.maxHp<=0||u.maxHp>100000||u.move<0||u.move>12||u.morale<50||u.morale>150)return fail('기체 능력치가 올바르지 않습니다.');
      if(!Array.isArray(u.weapons)||u.weapons.length<1||u.weapons.length>64||u.weapons.some(w=>!isRecord(w)||typeof w.id!=='string'||typeof w.name!=='string'||typeof w.type!=='string'||typeof w.postMove!=='boolean'||!Number.isFinite(w.morale)||w.morale<50||w.morale>150||!Number.isFinite(w.power)||w.power<0||w.power>50000||!Number.isFinite(w.enCost)||w.enCost<0||!Number.isInteger(w.minRange)||!Number.isInteger(w.maxRange)||w.minRange<1||w.maxRange<w.minRange||w.maxRange>18||!Number.isInteger(w.ammo)||w.ammo<0||!Number.isInteger(w.maxAmmo)||w.maxAmmo<0||w.ammo>w.maxAmmo))return fail('무기 데이터가 올바르지 않습니다.');
      if(u.kind==='huckebein'){
        const slasher=u.weapons.find(weapon=>weapon.id==='grav'),verified=UNIT_TEMPLATES.huckebein.weapons.find(weapon=>weapon.id==='grav');
        if(slasher&&verified){slasher.name=verified.name;slasher.type=verified.type;}
      }
      if(u.team==='ally'){
        if(!Object.hasOwn(u,'pilotId'))u.pilotId=u.primaryPilotId||UNIT_TEMPLATES[u.kind].primaryPilotId||null;
        if(u.pilotId!==null&&!getSelectablePilots(u.kind).includes(u.pilotId))return fail('배치된 파일럿이 올바르지 않습니다.');
        u.primaryPilotId=u.pilotId;
        u.pilot=pilotsById.get(u.pilotId)?.name||'파일럿 미배정';
      }
      if(!isRecord(u.status)||['focus','strike','hotblood','soul'].some(k=>typeof u.status[k]!=='boolean')||!Array.isArray(u.spirits)||u.spirits.some(s=>!Object.hasOwn(SPIRITS,s)))return fail('정신 커맨드 데이터가 올바르지 않습니다.');
      if(!isRecord(u.ex)||Object.keys(EX_ACTIONS).some(k=>typeof u.ex[k]!=='boolean')||!Number.isInteger(u.exc)||u.exc<0||u.exc>10||!Object.hasOwn(REACTIONS,u.reaction)||!Number.isInteger(u.level)||u.level<1||u.level>99||!Number.isInteger(u.xp)||u.xp<0||u.xp>=levelXpRequired(u.level)||!Number.isInteger(u.kills)||u.kills<0)return fail('Ex 액션·성장 데이터가 올바르지 않습니다.');
      if(!isRecord(u.defenses)||!Number.isFinite(u.defenses.barrier)||u.defenses.barrier<0||u.defenses.barrier>10000||['specialEvade','guard','sizePenalty'].some(k=>!Number.isFinite(u.defenses[k])||u.defenses[k]<0||u.defenses[k]>.95)||(Object.hasOwn(u.defenses,'shield')&&typeof u.defenses.shield!=='boolean')||!Number.isInteger(u.supportSkill)||u.supportSkill<0||u.supportSkill>4||!Number.isInteger(u.supportRemaining)||u.supportRemaining<0||u.supportRemaining>u.supportSkill)return fail('방어·원호 데이터가 올바르지 않습니다.');
      // Older v2 saves predate the shield flag. Infer equipment without
      // recalculating SP, morale or ExC already earned in the current map.
      if(!Object.hasOwn(u.defenses,'shield'))u.defenses.shield=defenseTraits(u.kind).shield;
      if(u.moveOrigin&&(!isRecord(u.moveOrigin)||!inBounds(g,u.moveOrigin.x,u.moveOrigin.y)||!u.moved||u.acted||(Object.hasOwn(u.moveOrigin,'boostDash')&&typeof u.moveOrigin.boostDash!=='boolean')))return fail('이동 기록이 올바르지 않습니다.');
    }
    if(!isRecord(g.cheats)||['godMode','infiniteResources','oneHit'].some(k=>typeof g.cheats[k]!=='boolean')||!Array.isArray(g.log)||g.log.some(l=>!isRecord(l)||typeof l.message!=='string'||!Number.isInteger(l.turn))||!Array.isArray(g.enemyQueue)||!Number.isInteger(g.enemyCursor)||g.enemyCursor<0||g.enemyCursor>g.enemyQueue.length||g.enemyQueue.some(id=>!ids.has(id))||!Array.isArray(g.reinforcementsSpawned)||!isRecord(g.stats)||['attacks','damage','kills','spirits','exActions','supports'].some(k=>!Number.isFinite(g.stats[k])||g.stats[k]<0)||!isRecord(g.campaign.upgrades)||!isRecord(g.campaign.pilots)||!Array.isArray(g.campaign.cleared)||g.campaign.cleared.some(i=>!Number.isInteger(i)||!SCENARIOS[i]))return fail('저장 상태가 불완전합니다.');
    if(new Set(g.enemyQueue).size!==g.enemyQueue.length||g.enemyQueue.some(id=>getUnit(g,id).team!=='enemy')||new Set(g.reinforcementsSpawned).size!==g.reinforcementsSpawned.length||g.reinforcementsSpawned.some(i=>!Number.isInteger(i)||!SCENARIOS[g.scenarioIndex].reinforcements[i]||SCENARIOS[g.scenarioIndex].reinforcements[i].turn>g.turn))return fail('턴 진행 또는 증원 기록이 올바르지 않습니다.');
    if(!formationStatus(g.campaign.formation,g.campaign).ok)return fail('출격 편성 데이터가 올바르지 않습니다.');
    const deployed=g.units.filter(u=>u.team==='ally'),deployedAssignments=Object.fromEntries(deployed.map(u=>[u.kind,u.pilotId]));
    if(!formationStatus(deployed.map(u=>u.kind),{pilotAssignments:deployedAssignments}).ok)return fail('배치된 아군 편성이 올바르지 않습니다.');
    for(const [kind,stats] of Object.entries(g.campaign.upgrades))if(!allyKindSet.has(kind)||!isRecord(stats)||Object.entries(stats).some(([s,n])=>!Object.hasOwn(UPGRADE_STATS,s)||!Number.isInteger(n)||n<0||n>5))return fail('개조 데이터가 올바르지 않습니다.');
    const validProgress=pilot=>isRecord(pilot)&&Number.isInteger(pilot.level)&&pilot.level>=1&&pilot.level<=99&&Number.isInteger(pilot.xp)&&pilot.xp>=0&&pilot.xp<levelXpRequired(pilot.level)&&Number.isInteger(pilot.kills)&&pilot.kills>=0;
    for(const [kind,pilot] of Object.entries(g.campaign.pilots))if(!allyKindSet.has(kind)||!validProgress(pilot)||(pilot.pilotId!=null&&!getSelectablePilots(kind).includes(pilot.pilotId)))return fail('파일럿 성장 데이터가 올바르지 않습니다.');
    for(const [id,pilot] of Object.entries(g.campaign.pilotProgress))if(!pilotsById.has(id)||!validProgress(pilot))return fail('파일럿 개인 성장 데이터가 올바르지 않습니다.');
    seedPilotProgress(g.campaign);
    return success({game:g,migrated});
  }catch{return fail('저장 파일을 읽을 수 없습니다.');}
}
