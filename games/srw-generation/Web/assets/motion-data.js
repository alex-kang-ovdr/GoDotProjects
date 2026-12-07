// Whole-sprite 2D poses. All variant sheets are explicitly reconstructed.
// No skeleton, joint interpolation, crossfade or in-between deformation is used.
const make=(kind,referenceHeight,rows)=>rows.map((r,index)=>{
  const [id,label,crop,anchor,sockets]=r;
  return Object.freeze({kind,frameId:kind+'.'+id,id,frameName:label,label,index,
    asset:'motion_'+kind,crop,anchor,referenceHeight,facing:-1,provenance:'reconstructed',
    sockets:{...sockets,feet:anchor}});
});

export const MOTION_SPRITES=Object.freeze({
 nu:make('nu',470,[
  ['rifle_aim','라이플 조준',[27,12,454,468],[292,480],{head:[266,214],chest:[281,279],abdomen:[282,334],hand:[181,291],muzzle:[30,276],weapon:[30,276],backpack:[369,155],orb:[175,260]}],
  ['rifle_recoil','라이플 반동',[569,12,426,472],[805,484],{head:[790,199],chest:[799,269],abdomen:[805,326],hand:[692,264],muzzle:[576,216],weapon:[576,216],backpack:[881,138],orb:[692,264]}],
  ['saber_windup','사벨 준비',[91,530,401,463],[279,993],{head:[250,712],chest:[277,778],abdomen:[278,829],hand:[159,667],muzzle:[159,667],weapon:[297,565],backpack:[381,657],orb:[159,667]}],
  ['saber_strike','사벨 베기',[539,530,456,462],[804,992],{head:[751,724],chest:[789,790],abdomen:[812,854],hand:[785,841],muzzle:[785,841],weapon:[548,931],backpack:[883,659],orb:[785,841]}],
  ['funnel_command','핀 판넬 전개',[69,1108,347,401],[266,1509],{head:[249,1215],chest:[268,1296],abdomen:[270,1352],hand:[111,1257],muzzle:[111,1257],weapon:[111,1257],backpack:[334,1186],orb:[111,1257]}],
  ['hurt','방어·피격',[557,1043,438,470],[810,1513],{head:[738,1250],chest:[771,1313],abdomen:[806,1365],hand:[667,1354],muzzle:[561,1451],weapon:[561,1451],backpack:[886,1178],orb:[667,1354]}],
 ]),
 getter:make('getter',450,[
  ['axe_windup','토마호크 준비',[44,27,443,454],[278,481],{head:[240,266],chest:[270,317],abdomen:[250,356],hand:[278,149],muzzle:[250,356],weapon:[54,104],backpack:[395,200],orb:[282,127]}],
  ['axe_strike','토마호크 베기',[509,106,503,373],[802,479],{head:[775,247],chest:[786,305],abdomen:[803,354],hand:[779,346],muzzle:[803,354],weapon:[517,389],backpack:[927,221],orb:[779,346]}],
  ['beam_fire','하복부 겟타 빔',[50,563,440,423],[266,986],{head:[209,668],chest:[229,736],abdomen:[206,774],hand:[107,815],muzzle:[206,774],weapon:[206,774],backpack:[393,713],orb:[206,774]}],
  ['stoner_charge','스토너 선샤인 준비',[570,530,430,456],[793,986],{head:[785,681],chest:[786,750],abdomen:[764,791],hand:[696,575],handRight:[844,565],muzzle:[774,547],weapon:[774,547],backpack:[932,733],orb:[774,547]}],
  ['stoner_release','스토너 선샤인 투척',[24,1087,474,417],[289,1504],{head:[256,1214],chest:[276,1277],abdomen:[278,1325],hand:[90,1252],muzzle:[88,1241],weapon:[88,1241],backpack:[415,1272],orb:[88,1241]}],
  ['hurt','방어·피격',[560,1080,441,427],[795,1507],{head:[812,1202],chest:[818,1270],abdomen:[791,1329],hand:[729,1169],muzzle:[791,1329],weapon:[729,1169],backpack:[938,1225],orb:[777,1169]}],
 ]),
 mazinger:make('mazinger',450,[
  ['punch_windup','로켓 펀치 준비',[14,54,485,400],[246,454],{head:[223,168],chest:[226,237],abdomen:[235,283],hand:[310,171],muzzle:[310,171],weapon:[310,171],backpack:[365,147],orb:[310,171]}],
  ['punch_launch','로켓 펀치 사출',[527,54,485,400],[760,454],{head:[736,165],chest:[756,238],abdomen:[765,281],hand:[653,224],muzzle:[653,224],weapon:[653,224],backpack:[866,142],orb:[653,224]}],
  ['breast_charge','브레스트 파이어 준비',[13,565,484,400],[251,965],{head:[225,661],chest:[230,717],abdomen:[238,781],hand:[123,787],muzzle:[230,717],weapon:[230,717],backpack:[365,664],orb:[230,717]}],
  ['breast_fire','브레스트 파이어 발사',[524,565,489,400],[776,965],{head:[708,681],chest:[717,743],abdomen:[774,808],hand:[863,766],muzzle:[717,743],weapon:[717,743],backpack:[880,664],orb:[717,743]}],
  ['photon_fire','광자력 빔',[13,1079,487,418],[270,1497],{head:[214,1167],chest:[238,1250],abdomen:[245,1310],hand:[138,1342],muzzle:[214,1167],weapon:[214,1167],backpack:[371,1178],orb:[214,1167]}],
  ['hurt','방어·피격',[525,1095,487,399],[779,1494],{head:[738,1201],chest:[764,1268],abdomen:[776,1326],hand:[750,1258],muzzle:[764,1268],weapon:[750,1258],backpack:[890,1201],orb:[750,1258]}],
 ]),
 huckebein:make('huckebein',470,[
  ['rifle_aim','보존 사격 포즈',[22,19,445,461],[296,480],{head:[271,164],chest:[271,230],abdomen:[278,294],hand:[194,275],muzzle:[26,264],weapon:[26,264],backpack:[367,135],orb:[194,275]}],
  ['rifle_recoil','보존 반동 포즈',[545,40,442,442],[802,482],{head:[778,167],chest:[779,229],abdomen:[792,290],hand:[676,249],muzzle:[551,170],weapon:[551,170],backpack:[905,121],orb:[676,249]}],
  ['saber_windup','로슈 세이버 준비',[65,529,383,459],[268,988],{head:[252,701],chest:[249,766],abdomen:[269,819],hand:[150,633],muzzle:[150,633],weapon:[313,541],backpack:[336,646],orb:[150,633]}],
  ['saber_strike','로슈 세이버 베기',[494,538,514,445],[817,983],{head:[742,726],chest:[776,792],abdomen:[810,840],hand:[651,828],muzzle:[651,828],weapon:[502,910],backpack:[889,669],orb:[651,828]}],
  ['blackhole_aim','블랙홀 캐논',[21,1036,456,467],[295,1503],{head:[279,1190],chest:[279,1247],abdomen:[287,1317],hand:[194,1303],muzzle:[36,1258],weapon:[36,1258],backpack:[373,1178],orb:[36,1258]}],
  ['hurt','방어·피격',[542,1037,418,474],[797,1511],{head:[766,1212],chest:[782,1269],abdomen:[797,1328],hand:[823,1224],muzzle:[551,1393],weapon:[551,1393],backpack:[893,1186],orb:[823,1224]}],
 ]),
});

const hold=(id,ticks=12)=>[[id,ticks]];
const rifle={windup:hold('rifle_aim',12),attack:[['rifle_aim',2],['rifle_recoil',5],['rifle_aim',5]],recoil:[['rifle_recoil',7],['rifle_aim',5]]};
const saber={windup:hold('saber_windup',10),attack:hold('saber_strike',8),recoil:[['saber_strike',10],['saber_windup',8]]};
export const MOTION_TRACKS=Object.freeze({
 nu:{rifle,saber,funnel:{windup:hold('funnel_command',18),attack:hold('funnel_command',12),recoil:hold('funnel_command',12)}},
 getter:{
  axe:{windup:hold('axe_windup',12),attack:hold('axe_strike',8),recoil:[['axe_strike',10],['axe_windup',10]]},
  beam:{windup:hold('beam_fire',18),attack:hold('beam_fire',12),recoil:hold('beam_fire',12)},
  stoner:{windup:hold('stoner_charge',24),attack:hold('stoner_release',12),recoil:hold('stoner_release',12)},
 },
 mazinger:{
  rocket:{windup:hold('punch_windup',14),attack:hold('punch_launch',10),recoil:hold('punch_launch',12)},
  breast:{windup:hold('breast_charge',18),attack:hold('breast_fire',12),recoil:[['breast_fire',14],['breast_charge',10]]},
  photon:{windup:hold('photon_fire',16),attack:hold('photon_fire',12),recoil:hold('photon_fire',10)},
 },
 huckebein:{rifle,saber,blackhole:{windup:hold('blackhole_aim',24),attack:hold('blackhole_aim',12),recoil:hold('blackhole_aim',12)}},
});

export function motionFamily(kind,weaponType=''){
 const w=String(weaponType).toLowerCase();
 if(kind==='nu')return /funnel/.test(w)?'funnel':/saber|blade|melee/.test(w)?'saber':'rifle';
 if(kind==='getter')return /stoner|orb/.test(w)?'stoner':/beam/.test(w)?'beam':'axe';
 if(kind==='mazinger')return /photon/.test(w)?'photon':/breast|flame/.test(w)?'breast':'rocket';
 if(kind==='huckebein')return /blackhole/.test(w)?'blackhole':/saber|blade|melee/.test(w)?'saber':'rifle';
 return '';
}

/** Global animation frame is deliberately ignored: only pose-local time is used. */
export function selectMotionFrame(kind,opts={}){
 const list=MOTION_SPRITES[kind];if(!list)return null;
 const explicit=opts.poseFrame??opts.motionFrame;
 if(explicit!==undefined&&explicit!==null){
  if(Number.isInteger(explicit))return {...list[Math.max(0,Math.min(list.length-1,explicit))],holdTicks:1};
  const match=list.find(f=>f.id===explicit||f.frameId===explicit);
  if(match)return {...match,holdTicks:1};
 }
 const pose=opts.pose||'idle';
 if(['idle','move','evade'].includes(pose))return null;
 if(['hurt','guard','defend'].includes(pose))return {...list.find(f=>f.id==='hurt'),holdTicks:8};
 const family=motionFamily(kind,opts.weaponType);
 const key=['windup','aim','charge'].includes(pose)?'windup':['recoil','recover','followthrough'].includes(pose)?'recoil':'attack';
 const track=MOTION_TRACKS[kind]?.[family]?.[key];if(!track)return null;
 let tick=Math.floor(Math.max(0,Number(opts.motionTime)||0)*60);
 let chosen=track.at(-1);
 for(const entry of track){chosen=entry;if(tick<entry[1])break;tick-=entry[1];}
 return {...list.find(f=>f.id===chosen[0]),holdTicks:chosen[1]};
}
