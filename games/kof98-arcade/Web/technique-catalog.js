import {CHARACTERS,LEGACY_IDS} from './roster.js';

export const TECHNIQUE_CATEGORIES=Object.freeze({normal:'기본기',special:'필살기',super:'초필살기',followup:'파생기',system:'공통 동작'});
const BUTTONS=['lp','lk','hp','hk'];
const LETTER={lp:'A',lk:'B',hp:'C',hk:'D'};
const BASIC={lp:'약손',lk:'약발',hp:'강손',hk:'강발'};
const STANCE={ground:'서서',far:'원거리',close:'근접',crouch:'앉아',air:'공중',airForward:'이동 점프'};
const cache=new WeakMap(),fallbackCache=new Map();
const BACK={kyo:['금월 양','kototsuki','B/D'],iori:['규화 1타','aoiHana0','A/C'],terry:['번 너클','burnKnuckle','A/C'],mai:['용염무','ryuuenbu','A/C'],leona:['볼텍 런처','balticLauncher','A/C'],ryo:['비연질풍각','hienShippukyaku','B/D']};
const UPPER={kyo:['귀신태우기','oniyaki'],iori:['귀신태우기','oniyaki'],terry:['라이징 태클','risingTackle'],mai:['백로의 춤','hakuro'],leona:['문 슬래셔','moonSlasher'],ryo:['호포','kohou']};
const MAIN={kyo:'aragami',iori:'yamiBarai',terry:'powerWave',mai:'kachosen',leona:'grandSaber',ryo:'koouken'};
const SUPER={kyo:'orochinagi',iori:'yaotome',terry:'powerGeyser',mai:'hououNoMai',leona:'vSlasher',ryo:'ryuukoRanbu'};
const ALT={kyo:['무식','mushiki','lp'],terry:['하이 앵글 가이저','highAngleGeyser','lk'],ryo:['천지패황권','tenchiHaouken','lp']};
const notation={kyo:['↓↘→','→↘↓↙←','→↓↘','↓↙←↙↓↘→'],iori:['↓↘→','↓↙←','→↓↘','↓↘→↘↓↙←'],terry:['↓↘→','↓↙←','→↓↘','↓↙←↙→'],mai:['↓↘→','↓↙←','→↓↘','↓↙←↓↙←'],leona:['← 모으고 →','← 모으고 →','↓ 모으고 ↑','공중 ↓↘→↘↓↙←'],ryo:['↓↘→','→↘↓↙←','→↓↘','↓↘→↘↓↙←']};
const unique=values=>[...new Set(values)];
function niceName(name,fallback){
 let value=String(name||fallback);
 if(/[\u0080-\u009f]/.test(value)&&[...value].every(c=>c.charCodeAt(0)<=255)){
  try{value=new TextDecoder('shift_jis',{fatal:true}).decode(Uint8Array.from([...value].map(c=>c.charCodeAt(0))));}catch{value=fallback;}
 }
 return value.replace(/^\s*(?:弱|強|Weak\s+|Strong\s+)/i,'').trim()||fallback;
}
function build(id,profile,map){
 const result=[],seen=new Set(),normalKeys=new Set();
 const add=spec=>{const item={fighterId:id,strength:'',stance:'ground',command:'',air:false,near:false,cost:0,...spec};
  item.id=`${id}:${item.id}`;item.buttons=item.buttons||[item.button||'lp'];item.button=item.button||item.buttons[0];item.air=item.air||item.stance==='air'||item.stance==='airForward';
  if(seen.has(item.id))return;seen.add(item.id);result.push(Object.freeze(item));};
 for(const button of BUTTONS){
  const mapping=profile?.strict?profile.normalMoves?.[button]:map?.normals?.[button]||{};
  const same=mapping?.far!==undefined&&mapping?.far===mapping?.close;
  for(const stance of (same?['ground','crouch','air','airForward']:['far','close','crouch','air','airForward'])){
   const rawStance=stance==='ground'?'far':stance,key=mapping?.[rawStance];
   if(stance==='airForward'&&(key===undefined||key===mapping.air))continue;
   if(profile?.strict&&!profile.moves?.[key])continue;
   if(profile?.strict)normalKeys.add(key);
   add({id:`normal.${stance}.${button}`,label:`${STANCE[stance]} ${BASIC[button]}`,category:'normal',token:profile?.strict?`source:${key}`:button,
    button,stance,near:stance==='close',far:stance==='far',moveKey:profile?.strict?key:`${id}.${rawStance}.${button}`,command:`${stance==='crouch'?'↓ + ':stance==='air'||stance==='airForward'?'공중 · ':''}${LETTER[button]}`});
  }
 }
 if(profile?.strict){
  const represented=new Set(),strongTargets=new Set(Object.values(profile.moves||{}).map(m=>m.strong).filter(Boolean));
  function addSource(key,buttons,command){
   const move=profile.moves?.[key];if(!move||normalKeys.has(key))return;
   const tag=`${key}:${buttons.join('+')}`;if(represented.has(tag))return;represented.add(tag);
   const category=BUTTONS.includes(move.category)?'normal':move.category==='super'?'super':move.category==='throw'||move.category==='blowback'?'normal':'special';
   const strength=buttons.length>1?buttons.map(b=>LETTER[b]).join('+'):['hp','hk'].includes(buttons[0])?'강':'약';
   const air=move.air===true,near=move.category==='throw';
   const label=move.category==='blowback'?(air?'공중 날리기':'날리기'):move.category==='throw'?niceName(command?.name||move.name,'잡기'):BUTTONS.includes(move.category)?`${air?'공중 ':''}특수 ${BASIC[move.category]}`:niceName(command?.name||move.name,category==='super'?'초필살기':'필살기');
   let display=command?.display||buttons.map(b=>LETTER[b]).join('+');
   if(command?.simultaneous?.length>1)display=display.replace(/[ABCD](?:\/[ABCD])+\s*$/,buttons.map(b=>LETTER[b]).join('+'));
   add({id:`move.${tag}`,label,category,token:`source:${key}`,button:buttons[0],buttons,strength,stance:air?'air':'ground',air,near,throwing:move.category==='throw',cost:category==='super'?100:0,
    moveKey:key,command:display,sourceCommand:command||null});
  }
  for(const command of profile.commands||[]){
   const alternatives=command.simultaneous?.length?[command.simultaneous]:(command.buttons||[]).map(b=>[b]);
   for(const buttons of alternatives)if(buttons.length&&buttons.every(b=>BUTTONS.includes(b)))addSource(command.move,unique(buttons),command);
  }
  for(const[key,move]of Object.entries(profile.moves||{})){
   if(normalKeys.has(key)||[...represented].some(tag=>tag.startsWith(key+':')))continue;
   const button=BUTTONS.includes(move.category)?move.category:move.category==='throw'?'hp':strongTargets.has(key)||/^\s*(?:強|Strong\b)/i.test(move.name||'')?'hp':'lp';
   addSource(key,[button],null);
  }
 }else if(LEGACY_IDS.includes(id)){
  add({id:'blowback',label:'날리기',category:'normal',token:'blowback',button:'hp',buttons:['hp','hk'],command:'C+D',moveKey:`${id}.blowback`});
  add({id:'blowback.air',label:'공중 날리기',category:'normal',token:'blowback',button:'hp',buttons:['hp','hk'],stance:'air',command:'공중 C+D',moveKey:`${id}.blowback`});
  for(const button of ['hp','hk'])add({id:`throw.${button}`,label:'잡기',category:'normal',token:'throw',button,strength:LETTER[button],command:`근접 ←/→ + ${LETTER[button]}`,near:true,throwing:true,moveKey:`${id}.throw`});
  const specials=[['special',CHARACTERS[id].special,MAIN[id],id==='leona'?'B/D':'A/C'],['specialBack',...BACK[id]],['upper',...UPPER[id],'A/C']];
  specials.forEach(([token,name,key,kind],index)=>{
   const pair=kind==='B/D'?['lk','hk']:['lp','hp'];pair.forEach((button,n)=>add({id:`${token}.${button}`,label:id==='kyo'&&token==='special'?(n?'독물기':'황물기'):name,category:'special',token,button,strength:n?'강':'약',command:`${notation[id][index]} + ${LETTER[button]}`,moveKey:id==='kyo'&&token==='special'?`kyo.${n?'dokugami':'aragami'}`:`${id}.${key}`}));
  });
  add({id:'super',label:CHARACTERS[id].super,category:'super',token:'super',button:'lp',air:id==='leona',stance:id==='leona'?'air':'ground',command:`${notation[id][3]} + A/C`,cost:100,moveKey:`${id}.${SUPER[id]}`});
  if(ALT[id]){const[label,key,button]=ALT[id];add({id:'superAlt',label,category:'super',token:'superAlt',button,cost:100,command:`↓↘→↓↘→ + ${button==='lk'?'B/D':'A/C'}`,moveKey:`${id}.${key}`});}
  const followups=id==='kyo'?[
   ['구상','aragami','konokizu','lp'],['팔청','konokizu','yanosabi','lp'],['칠뢰','konokizu','nanase','lk'],['죄읊기','dokugami','tsumiyomi','lp'],['벌읊기','tsumiyomi','batsuyomi','lp']
  ]:id==='iori'?[['규화 2타','aoiHana0','aoiHana1','lp'],['규화 3타','aoiHana1','aoiHana2','lp']]:[];
  for(const[label,from,key,button]of followups)add({id:`followup.${key}`,label,category:'followup',token:id==='kyo'?'special':'specialBack',button,followup:`${id}.${from}`,command:'앞 기술 사용 중',moveKey:`${id}.${key}`});
 }
 add({id:'system.jump',label:'점프',category:'system',action:'jump',button:'up',command:'↑'});
 add({id:'system.rollForward',label:'전진 구르기',category:'system',action:'roll',direction:1,button:'roll',command:'→ + A+B'});
 add({id:'system.rollBack',label:'후방 구르기',category:'system',action:'roll',direction:-1,button:'roll',command:'← + A+B'});
 add({id:'system.max',label:'MAX 발동',category:'system',action:'max',button:'max',command:'A+B+C',cost:100});
 if(id==='chin')add({id:'system.stanceExit',label:'자세 해제',category:'followup',action:'stanceExit',button:'lp',buttons:BUTTONS,command:'A+B+C+D',followupState:1510});
 return Object.freeze(result);
}
export function getTechniques(id,motionSource){
 if(!CHARACTERS[id])return [];
 const profile=motionSource?.data?.[id]?.combat||motionSource?.characters?.[id]||(motionSource?.id===id?motionSource:null);
 const map=motionSource?.maps?.[id]||{};const anchor=profile||motionSource;
 if(!anchor||typeof anchor!=='object'){if(!fallbackCache.has(id))fallbackCache.set(id,build(id,profile,map));return fallbackCache.get(id);}
 let entries=cache.get(anchor);if(!entries){entries=new Map();cache.set(anchor,entries);}if(!entries.has(id))entries.set(id,build(id,profile,map));return entries.get(id);
}
const indexCache=new WeakMap();
export function findTechnique(id,techniqueId,source){const list=getTechniques(id,source);let index=indexCache.get(list);if(!index){index=new Map(list.map(item=>[item.id,item]));indexCache.set(list,index);}return index.get(techniqueId)||null;}
