// Original1998 roster metadata, shared by selection UI, source assets and combat.
// 38 standard entries (12 teams + Shingo/Rugal),12 alternate forms,1 boss form.
// This is not the64-form KOF98 Ultimate Match roster. Availability in this web
// reconstruction is separate from the original platform's character selector.
// No imported runtime modules: this file must remain free of import cycles.
export const ROSTER_SOURCES=Object.freeze({
  original:'https://game.snk-corp.co.jp/event/virtual-console/kof98/index_kof98_j.html',
  characters1:'https://game.snk-corp.co.jp/event/virtual-console/kof98/index_kof98-chara1_j.html',
  characters2:'https://game.snk-corp.co.jp/event/virtual-console/kof98/index_kof98-chara2_j.html',
  hidden:'https://game.snk-corp.co.jp/event/virtual-console/kof98/index_kof98-chara3_j.html',
  names:'https://www.snk-corp.co.jp/kr/games/kof-portal/characters/',
  nameData:'https://www.snk-corp.co.jp/kr/games/kof-portal/characters/lang/_charalist_korean.csv',
  editions:'https://www.snk-corp.co.jp/kr/games/kof-portal/series/98/',
  sourceRepository:'https://github.com/fabioad/kof98_port_snes/tree/2074be8fdeab811984bbb8584b5cc39b20cfa9d4'
});

export const LEGACY_IDS=Object.freeze(['kyo','iori','terry','mai','leona','ryo']);
// Preserve the existing initial matchup; the source's canonical teams are below.
export const DEFAULT_TEAMS=Object.freeze([
  Object.freeze(['kyo','terry','mai']),Object.freeze(['iori','leona','ryo'])
]);

const team=(id,name,koreanName,japaneseName,members,kind='team')=>Object.freeze({
  id,name,koreanName,korean:koreanName,japaneseName,kind,members:Object.freeze(members)
});
// English/Korean team labels are UI translations of the established SNK team
// names. Portal character names/IDs below are taken directly from the KR CSV.
export const TEAMS=Object.freeze([
  team('japan','JAPAN TEAM','일본 팀','主人公チーム',['kyo','benimaru','daimon']),
  team('fatal_fury','FATAL FURY TEAM','아랑전설 팀','餓狼伝説チーム',['terry','andy','joe']),
  team('art_of_fighting','ART OF FIGHTING TEAM','용호의 권 팀','龍虎の拳チーム',['ryo','robert','yuri']),
  team('ikari','IKARI WARRIORS TEAM','이카리 팀','怒チーム',['leona','ralf','clark']),
  team('psycho_soldier','PSYCHO SOLDIER TEAM','사이코 솔저 팀','サイコソルジャーチーム',['athena','kensou','chin']),
  team('women','WOMEN FIGHTERS TEAM','여성 격투가 팀','女性格闘家チーム',['chizuru','mai','king']),
  team('korea','KOREA TEAM','한국 팀','キムチーム',['kim','chang','choi']),
  team('orochi','OROCHI TEAM','오로치 팀','オロチチーム',['yashiro','shermie','chris']),
  team('special_97',"'97 SPECIAL TEAM","'97 스페셜 팀","'97スペシャルチーム",['yamazaki','mary','billy']),
  team('yagami','YAGAMI TEAM','야가미 팀','八神チーム',['iori','mature','vice']),
  team('masters','MASTERS TEAM','아버지 팀','おやじチーム',['heidern','takuma','saisyu']),
  team('american_sports','AMERICAN SPORTS TEAM','아메리칸 스포츠 팀','アメリカンスポーツチーム',['heavyd','lucky','brian']),
  team('edit','EDIT CHARACTERS','에디트 캐릭터','エディット専用',['shingo','rugal'],'edit'),
  team('boss','BOSS','보스','ボス',['omega_rugal'],'boss')
]);
export const TEAM_BY_ID=Object.freeze(Object.fromEntries(TEAMS.map(t=>[t.id,t])));

// Candidate folders identify the audited community packages, not a claim that
// each package exclusively contains arcade98 artwork or fully exact CNS logic.
// Mai deliberately keeps the verified Ehnyd replacement; repo Mai-KOF98 is a
// different2002-based package. The asset manifest records the actual files used.
const baseRows=[
  ['kyo','KYO KUSANAGI','쿠사나기 쿄','japan','c001','Kyo-KOF98'],
  ['benimaru','BENIMARU NIKAIDO','니카이도 베니마루','japan','c002','Benimaru-KOF98'],
  ['daimon','GORO DAIMON','다이몬 고로','japan','c003','Daimon-KOF98'],
  ['terry','TERRY BOGARD','테리 보가드','fatal_fury','c004','Terry-KOF98'],
  ['andy','ANDY BOGARD','앤디 보가드','fatal_fury','c005','Andy-KOF98'],
  ['joe','JOE HIGASHI','죠 히가시','fatal_fury','c006','Joe-KOF98'],
  ['ryo','RYO SAKAZAKI','료 사카자키','art_of_fighting','c007','Ryo-KOF98'],
  ['robert','ROBERT GARCIA','로버트 가르시아','art_of_fighting','c008','Robert-KOF98'],
  ['yuri','YURI SAKAZAKI','유리 사카자키','art_of_fighting','c016','Yuri'],
  ['leona','LEONA HEIDERN','레오나 하이데른','ikari','c031','Leona-KOF98'],
  ['ralf','RALF JONES','랄프 존스','ikari','c011','Ralf-KOF98'],
  ['clark','CLARK STILL','클락 스틸','ikari','c012','Clark-KOF98'],
  ['athena','ATHENA ASAMIYA','아사미야 아테나','psycho_soldier','c013','Athena-98'],
  ['kensou','SIE KENSOU','시이 켄수','psycho_soldier','c014','Kensou'],
  ['chin','CHIN GENTSAI','친 겐사이','psycho_soldier','c015','chin-kofa'],
  ['chizuru','CHIZURU KAGURA','카구라 치즈루','women','c038','CHIZURU'],
  ['mai','MAI SHIRANUI','시라누이 마이','women','c017','Mai98-Ehnyd'],
  ['king','KING','킹','women','c018','KING'],
  ['kim','KIM KAPHWAN','김 갑환','korea','c022','Kim-KOF98'],
  ['chang','CHANG KOEHAN','장 거한','korea','c023','chang-kofa'],
  ['choi','CHOI BOUNGE','최 번개','korea','c024','choi-kofa'],
  ['yashiro','YASHIRO NANAKASE','나나카세 야시로','orochi','c040','Yashiro-KOF98'],
  ['shermie','SHERMIE','셸미','orochi','c041','Shermie-KOF98'],
  ['chris','CHRIS','크리스','orochi','c042','Chris-KOF98'],
  ['yamazaki','RYUJI YAMAZAKI','야마자키 류지','special_97','c043','Yamazaki-KOF98'],
  ['mary','BLUE MARY','블루 마리','special_97','c044','bluemary-kofa'],
  ['billy','BILLY KANE','빌리 칸','special_97','c028','BILLY'],
  ['iori','IORI YAGAMI','야가미 이오리','yagami','c026','Iori-KOF98'],
  ['mature','MATURE','매츄어','yagami','c033','Mature-KOF98'],
  ['vice','VICE','바이스','yagami','c034','Vice-KOF98'],
  ['heidern','HEIDERN','하이데른','masters','c010','Heidern-KOF98'],
  ['takuma','TAKUMA SAKAZAKI','타쿠마 사카자키','masters','c009','Takuma-KOF98'],
  ['saisyu','SAISYU KUSANAGI','쿠사나기 사이슈','masters','c029','Saisyu-KOF98'],
  ['heavyd','HEAVY D!','헤비 D!','american_sports','c019','heavy-d-kofa'],
  ['lucky','LUCKY GLAUBER','럭키 글로버','american_sports','c020','LUCKY'],
  ['brian','BRIAN BATTLER','브라이언 배틀러','american_sports','c021','BRIAN'],
  ['shingo','SHINGO YABUKI','야부키 신고','edit','c045','Shingo-KOF98'],
  ['rugal','RUGAL BERNSTEIN','루갈 번스타인','edit','c025','Rugal-KOF98']
];

// Compatibility values for the six existing browser move profiles. These
// authored UI/gameplay defaults are not presented as source ROM measurements.
const legacy={
  kyo:{tag:'불꽃의 계승자',color:'#ff9c35',special:'황물기',super:'대사치',speed:2.7,projectile:false},
  iori:{tag:'보랏빛 불꽃',color:'#b77cff',special:'어둠 쫓기',super:'팔치녀',speed:2.85,projectile:true},
  terry:{tag:'전설의 늑대',color:'#f2554e',special:'파워 웨이브',super:'파워 가이저',speed:2.5,projectile:true},
  mai:{tag:'시라누이류 닌자',color:'#ff6f98',special:'화접선',super:'봉황의 춤',speed:3.05,projectile:true},
  leona:{tag:'침묵의 병사',color:'#6ca8ff',special:'그랜드 세이버',super:'V 슬래셔',speed:2.9,projectile:false},
  ryo:{tag:'무적의 용',color:'#fdb447',special:'호황권',super:'용호난무',speed:2.45,projectile:true}
};

// These four forms use the identified compatibility packages while an exact
// original-98 edition remains unavailable. Other entries are still bounded
// source reconstructions; omission here is not a claim of ROM equivalence.
const compatibilityNotes={
  yuri:'현재 Ohgaki 개조판의 모션·기술을 사용합니다. 원작 ’98의 유리 초 어퍼가 누락되어 있으며, ’98 전용 소스로 교체가 필요합니다.',
  yuri_ex:'원작 ’98 EX 전용 소스를 확보하지 못해 Ohgaki 개조판을 호환 연결했습니다. 기본형과 EX형의 기술·판정 차이는 완전히 복원되지 않았습니다.',
  mai_ex:'원작 ’98 EX 전용 소스를 확보하지 못해 Ehnyd의 혼합 소스에서 확인된 기술을 연결했습니다. EX 무사사비의 춤의 모으기 진입과 EX 전용 판정·타이밍은 미복원입니다.',
  billy_ex:'원작 ’98 EX 전용 소스를 확보하지 못해 J.Lee의 혼합 소스에서 확인된 기술을 연결했습니다. EX 전용 판정·타이밍과 기본형과의 차이는 미검증입니다.'
};
const restorationMetadata=id=>compatibilityNotes[id]?{
  restoration:'compatibility',restorationNote:compatibilityNotes[id]
}:{};

export const BASE_ROSTER=Object.freeze(baseRows.map(([id,name,koreanName,teamId,portalId,sourceFolder])=>Object.freeze({
  id,assetId:id,name,fullName:name,short:id==='heavyd'?'HEAVY D!':id==='mary'?'B.MARY':id.toUpperCase(),
  koreanName,korean:koreanName,team:teamId,teamId,portalId,sourceFolder,
  // null means the source palette baked into the asset. The exact ACT/palno is
  // asset provenance, not a runtime numeric recoloring option.
  palette:null,variantOf:null,isVariant:false,variantType:'normal',kind:'normal',isBoss:false,
  edition:'kof98',selection:'standard',tag:TEAM_BY_ID[teamId].koreanName,color:'#b9c2ce',
  special:'',super:'',speed:2.7,projectile:false,...legacy[id],...restorationMetadata(id)
})));
const baseById=Object.fromEntries(BASE_ROSTER.map(c=>[c.id,c]));

const alternate=(id,baseId,{name,short,koreanName,assetId=baseId,portalId,sourceFolder,team:teamId,variantType='ex',isBoss=false}={})=>{
  const base=baseById[baseId];
  return Object.freeze({...base,id,assetId,name:name||`EX ${base.name}`,koreanName:koreanName||`EX ${base.koreanName}`,
    fullName:name||`EX ${base.name}`,short:short||`EX${base.short.replace(/[ .!]/g,'')}`,
    korean:koreanName||`EX ${base.koreanName}`,portalId:portalId||base.portalId,
    sourceFolder:sourceFolder||base.sourceFolder,team:teamId||base.team,teamId:teamId||base.team,palette:null,
    variantOf:baseId,isVariant:true,variantType,kind:variantType,isBoss,selection:isBoss?'boss':'hidden',
    tag:isBoss?'원작 보스':variantType==='orochi'?'오로치 각성':'EX 버전',
    // EX moves are selected by their own source profile, never the base label.
    special:'',super:'',...restorationMetadata(id)});
};

export const VARIANT_ROSTER=Object.freeze([
  alternate('kyo_ex','kyo',{name:"KYO KUSANAGI '95",koreanName:"쿠사나기 쿄 '95"}),
  alternate('terry_ex','terry'),alternate('andy_ex','andy'),alternate('joe_ex','joe'),
  // RobertEX.def in the repo is a1999 costume, not98's EX Art of Fighting mode.
  alternate('ryo_ex','ryo'),alternate('robert_ex','robert'),
  alternate('yuri_ex','yuri'),alternate('mai_ex','mai'),alternate('billy_ex','billy'),
  alternate('orochi_yashiro','yashiro',{name:'OROCHI YASHIRO',short:'O.YASHIRO',koreanName:'메마른 대지의 야시로',
    assetId:'orochi_yashiro',portalId:'c048',variantType:'orochi'}),
  alternate('orochi_shermie','shermie',{name:'OROCHI SHERMIE',short:'O.SHERMIE',koreanName:'미쳐 날뛰는 번개의 셸미',
    portalId:'c049',variantType:'orochi'}),
  alternate('orochi_chris','chris',{name:'OROCHI CHRIS',short:'O.CHRIS',koreanName:'불꽃의 운명의 크리스',
    portalId:'c050',variantType:'orochi'}),
  alternate('omega_rugal','rugal',{name:'OMEGA RUGAL',short:'O.RUGAL',koreanName:'오메가 루갈',
    assetId:'omega_rugal',sourceFolder:'omegarugal98',portalId:'c030',team:'boss',variantType:'boss',isBoss:true})
]);

export const ROSTER=Object.freeze([...BASE_ROSTER,...VARIANT_ROSTER]);
export const CHARACTERS=Object.freeze(Object.fromEntries(ROSTER.map(c=>[c.id,c])));
export const BASE_IDS=Object.freeze(BASE_ROSTER.map(c=>c.id));
export const FORM_IDS=Object.freeze(ROSTER.map(c=>c.id));
export const TEAM_DEFINITIONS=TEAMS;
// Explicitly excluded from this original1998 scope: Eiji, Kasumi, Geese,
// Krauser, Mr.Big, Goenitz, Orochi, Orochi Iori/Leona, EX King/Yamazaki/Mary.
// Some are present in the source repository or98UM, which does not add them here.
