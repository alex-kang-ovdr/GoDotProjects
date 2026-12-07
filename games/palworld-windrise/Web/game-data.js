import {PAL_CATALOG} from './pal-catalog.js';
export const SAVE_KEY = 'palworld-windrise-v1';
export const PAL_CAPACITY=1024;
const knownPalIds=new Set(PAL_CATALOG.map(p=>p.id));
export const RESOURCE_NAMES = { wood: '목재', stone: '돌', berry: '열매', crystal: '팰 광석', sphere: '팰 스피어', arrow: '화살' };
export const WINDRISE_ZONES = [
  { id: 'sanctum', name: '알파 베비뇽의 성소', eyebrow: 'ALPHA SANCTUM', x: 28, z: -33, radius: 17 },
  { id: 'ruins', name: '고대 유적 아치', eyebrow: 'ANCIENT ARCHWAY', x: -3, z: -25, radius: 14 },
  { id: 'spire', name: '바람의 첨탑', eyebrow: 'WINDRISE SPIRE', x: -31, z: -29, radius: 15 },
  { id: 'coast', name: '에메랄드 해안', eyebrow: 'EMERALD COAST', coastMinRadius: 47 },
  { id: 'meadow', name: '시작의 초원', eyebrow: 'WINDRISE ISLAND' },
];
export function zoneAt(x, z) {
  for (const zone of WINDRISE_ZONES) {
    if (zone.radius && Math.hypot(x - zone.x, z - zone.z) <= zone.radius) return zone;
    if (zone.coastMinRadius && Math.hypot(x, z) >= zone.coastMinRadius) return zone;
  }
  return WINDRISE_ZONES[WINDRISE_ZONES.length - 1];
}
export const BUILDINGS = {
  palbox: { name: '팰박스', icon: 'box', cost: {wood:12,stone:8,crystal:2}, description: '거점의 중심. 포획한 팰을 작업에 배치합니다.', limit: 1 },
  workbench: { name: '작업대', icon: 'tools', cost: {wood:10,stone:4}, description: '스피어와 화살을 제작하는 작은 작업대.', limit: 3 },
  campfire: { name: '모닥불', icon: 'flame', cost: {wood:8,stone:5}, description: '주변에서 체력을 회복하고 동료가 쉽니다.', limit: 4 },
  farm: { name: '열매 농장', icon: 'leaf', cost: {wood:10,stone:8}, description: '파종·물 주기·성장·수확을 거쳐 열매를 생산합니다.', limit: 4 },
  lumber: { name: '벌목장', icon: 'tree', cost: {wood:14,stone:8}, description: '작업 팰이 12초마다 목재를 모읍니다.', limit: 3 },
  stonepit: { name: '채석장', icon: 'gem', cost: {wood:10,stone:14}, description: '작업 팰이 12초마다 돌과 광석을 채굴합니다.', limit: 3 },
};
export const CRAFTS = {
  sphere: {name:'팰 스피어 ×5',cost:{wood:2,stone:2,crystal:1},output:{sphere:5}},
  arrow: {name:'화살 ×20',cost:{wood:3,stone:1},output:{arrow:20}},
};
export function workTaskFor(types,building){
  const can=type=>types.includes(type);
  if(can('transport')&&building.output&&Object.values(building.output).some(v=>Number.isFinite(v)&&v>0))return 'transport';
  if(building.type==='lumber'&&can('lumbering'))return 'lumbering';
  if(building.type==='stonepit'&&can('mining'))return 'mining';
  if(building.type==='campfire'&&can('kindling'))return 'kindling';
  if(building.type==='farm'){
    const stage=building.farmStage||0;
    if(stage===0&&can('planting'))return 'planting';
    if(stage===1&&can('watering'))return 'watering';
    if(stage===3&&can('gathering'))return 'gathering';
  }
  return null;
}
export function freshState(){
  return {version:1, player:{x:0,z:12,hp:100,stamina:100,food:100,level:1,xp:0}, inventory:{wood:12,stone:8,berry:8,crystal:3,sphere:20,arrow:100}, pals:[], buildings:[], stats:{gathered:0,captured:0,built:0,assigned:0,boss:0}, worldTime:.36, day:1, questsClaimed:[], options:{sound:true,bgm:true,sfxVolume:.78,reverb:.28,atmosphere:true,quality:'balanced',sensitivity:1,renderScale:1,effects:true,shake:true}, slot:0};
}
export function loadState(storage){
  const base=freshState();
  try{
    const raw=JSON.parse(storage.getItem(SAVE_KEY)||'null');
    if(!raw||raw.version!==1) return base;
    for(const key of ['player','inventory','stats','options']) if(raw[key]&&typeof raw[key]==='object') Object.assign(base[key],raw[key]);
    base.pals=Array.isArray(raw.pals)?raw.pals.filter(p=>p&&knownPalIds.has(p.species)).slice(0,PAL_CAPACITY).map(p=>({...p,role:['follow','work','box'].includes(p.role)?p.role:'box',level:Math.max(1,Math.min(100,Math.floor(Number(p.level)||1)))})):[];
    base.buildings=Array.isArray(raw.buildings)?raw.buildings.filter(b=>BUILDINGS[b.type]&&Number.isFinite(b.x)&&Number.isFinite(b.z)).slice(0,24):[];
    base.questsClaimed=Array.isArray(raw.questsClaimed)?raw.questsClaimed:[];
    base.worldTime=Number.isFinite(raw.worldTime)?raw.worldTime:.36;
    base.day=Number.isFinite(raw.day)?raw.day:1;
    base.slot=Number.isInteger(raw.slot)?Math.max(0,Math.min(4,raw.slot)):0;
    for(const k of ['x','z','hp','stamina','food','level','xp']) if(!Number.isFinite(base.player[k])) base.player[k]=freshState().player[k];
    base.player.hp=Math.max(1,Math.min(100,base.player.hp));
    base.player.stamina=Math.max(0,Math.min(100,base.player.stamina));
    base.player.food=Math.max(0,Math.min(100,base.player.food));
    for(const k of Object.keys(base.inventory)) base.inventory[k]=Math.max(0,Math.floor(Number(base.inventory[k])||0));
    return base;
  } catch {return base;}
}
export function canAfford(inv,cost,free=false){return free||Object.entries(cost).every(([k,n])=>(inv[k]||0)>=n);}
export function spend(inv,cost,free=false){
  if(!canAfford(inv,cost,free)) return false;
  if(!free) for(const [k,n] of Object.entries(cost)) inv[k]-=n;
  return true;
}
export function captureChance(hp,maxHp,boss=false,level=1,guaranteed=false){
  if(guaranteed) return 1;
  const ratio=Math.max(0,Math.min(1,hp/maxHp));
  return Math.min(.97,Math.max(.08,(boss?.12:.34)+(1-ratio)*.55+Math.min(level-1,12)*.014));
}
export function xpNeeded(level){return 60+level*40;}
export function addXP(state,amount){
  state.player.xp+=amount; let levels=0;
  while(state.player.xp>=xpNeeded(state.player.level)){state.player.xp-=xpNeeded(state.player.level);state.player.level++;levels++;}
  return levels;
}
export const QUESTS=[
  {id:'gather',name:'자원을 5회 채집하세요',goal:5,stat:'gathered',hint:'나무·돌·열매 곁에서 E',reward:35},
  {id:'capture',name:'첫 번째 팰을 포획하세요',goal:1,stat:'captured',hint:'약화시킨 뒤 Q를 눌러 조준하고 놓기',reward:60},
  {id:'base',name:'팰박스를 건설하세요',goal:1,stat:'palbox',hint:'B · 팰박스 선택 후 설치',reward:60},
  {id:'assign',name:'팰을 거점에 배치하세요',goal:1,stat:'assigned',hint:'도감에서 작업 배치 선택',reward:60},
  {id:'boss',name:'알파 베비뇽에 도전하세요',goal:1,stat:'boss',hint:'북동쪽 표식 · 처치 또는 포획',reward:160},
];
export function questValue(state,q){return q.stat==='palbox'?state.buildings.filter(b=>b.type==='palbox').length:state.stats[q.stat]||0;}
