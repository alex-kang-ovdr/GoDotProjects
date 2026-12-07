/**
 * Weapon presentation data, deliberately independent of engine balance types.
 * Public screenshots establish colors, emitters and shot order where indicated.
 * Frame counts, camera paths and FX are authored web reconstructions, never
 * described as extracted animation scripts or complete original attack frames.
 */
const page = n => 'https://srw-v.suparobo.jp/character/' + n + '.php';
const styles = {
 beam: {family:'beam',kind:'rifle',style:'beam-stream',frames:312,fire:112,hits:[156,188,220],color:'#9be7ff',socket:'muzzle',camera:'beam'},
 salvo: {family:'beam',kind:'rifle',style:'naval-salvo',frames:378,fire:120,hits:[178,198,218,246],color:'#8feaff',socket:'muzzle',camera:'salvo'},
 barrage: {family:'bullet',kind:'bullet',style:'barrage',frames:270,fire:86,hits:[118,132,146,160,180],color:'#ffd27a',socket:'muzzle',camera:'salvo'},
 missile: {family:'rocket',kind:'missile',style:'missile-salvo',frames:354,fire:108,hits:[174,196,222],color:'#ffb25d',socket:'muzzle',camera:'salvo'},
 punch: {family:'rocket',kind:'rocket',style:'rocket-punch',frames:350,fire:116,hits:[204],color:'#ffb866',socket:'hand',camera:'projectile',hold:6},
 flame: {family:'flame',kind:'breast',style:'breast-flame',frames:408,fire:138,hits:[184,208,232,266],color:'#ff5a38',socket:'chest',camera:'beam'},
 slash: {family:'melee',kind:'saber',style:'slash-combo',frames:338,fire:112,hits:[166,194,230],color:'#fff2a3',socket:'weapon',camera:'melee',movement:'rush'},
 drill: {family:'melee',kind:'tomahawk',style:'drill-charge',frames:370,fire:116,hits:[186,214,248],color:'#8ee7ff',socket:'weapon',camera:'melee',movement:'rush',hold:5},
 remote: {family:'funnel',kind:'funnel',style:'remote-beams',frames:468,fire:112,hits:[200,222,244,266,288,318],color:'#ff79bb',socket:'backpack',camera:'remote'},
 gravity: {family:'blackhole',kind:'blackhole',style:'black-hole',frames:492,fire:162,hits:[292,316,340],color:'#b17cff',socket:'muzzle',camera:'orb',hold:6},
 disc: {family:'disc',kind:'disc',style:'leaf-slasher',frames:324,fire:110,hits:[152,182,212],color:'#65ffd0',socket:'muzzle',camera:'projectile'},
 wave: {family:'beam',kind:'rifle',style:'wave-cannon',frames:510,fire:196,hits:[272,298,326,360],color:'#70cfff',coreColor:'#ffffff',socket:'waveGun',camera:'beam',hold:6,chargeStart:86,cutin:[40,100],finisher:true,impactWeights:[1,1,1,2]},
 orb: {family:'orb',kind:'stoner',frames:470,fire:181,hits:[292],color:'#d9ff9c',socket:'orb',camera:'orb',hold:6,cutin:[38,98]},
};
const profiles = {};
function add(id, base, changes={}, reference=null, note='') {
 const p = {...styles[base],...changes,id,label:changes.label||base,
  reconstructed:true,authored:true,referenceStatus:reference?'official-sequence-reference':'weapon-specific-reconstruction',
  sourceUrls:reference?[reference]:[],referenceNote:note,
  timingSource:'authored-web-60hz',poseSource:'whole-sprite'};
 p.hits=Object.freeze([...p.hits]);
 if(p.cutin)p.cutin=Object.freeze([...p.cutin]);
 profiles[id]=Object.freeze(p);
}
const id=(unit,n)=>'roster-'+unit+'-'+n;
const original=page('original');

// Yamato: each turret is registered on its own source pixels in combat-art-data.
add(id('space-battleship-yamato',1),'salvo',{label:'펄스 레이저',frames:286,fire:88,hits:[128,142,156,172,192],color:'#91ffbe',sockets:['muzzle','muzzle2','muzzle3']});
add(id('space-battleship-yamato',2),'missile',{label:'함수 어뢰',socket:'torpedo',frames:354,fire:104,hits:[174,202,230],count:3});
add(id('space-battleship-yamato',3),'remote',{label:'함재기 편대',style:'fighter-squadron',color:'#ffbd72',frames:444,fire:104,hits:[190,214,238,262,298],socket:'hangar'},page('18'),'코스모 팔콘 편대의 출격과 미사일 사격을 참고. 전투기 그림과 경로는 웹 재구성.');
add(id('space-battleship-yamato',4),'salvo',{label:'쇼크 캐논',fire:124,hits:[178,202,230],color:'#85f0ff',sockets:['muzzle','muzzle2','muzzle3'],cutin:[38,82]},page('18'),'주포별 발광과 청백색 다중 포격.');
add(id('space-battleship-yamato',5),'salvo',{label:'삼식 융합탄',style:'barrage',fire:120,hits:[176,202,232],color:'#ffcc81',sockets:['muzzle','muzzle2','muzzle3'],count:9});
add(id('space-battleship-yamato',6),'salvo',{label:'일제사격',frames:450,fire:124,hits:[180,204,228,252,278,310],color:'#a1f4ff',sockets:['muzzle','muzzle2','muzzle3'],cutin:[36,90],finisher:true},page('18'),'서로 다른 포탑에서 이어지는 사격과 집중 착탄.');
add(id('space-battleship-yamato',7),'drill',{label:'돌격 전법',style:'slash-combo',frames:410,fire:128,hits:[220,254,288],color:'#9bdfff',movement:'pass',socket:'waveGun',cutin:[38,96]});
add(id('space-battleship-yamato',9),'wave',{label:'파동포'});

// Original protagonists: blue exhaust and projectile color are separate layers.
add(id('vangray',1),'barrage',{label:'월광',frames:300,fire:104,hits:[152,178,204],color:'#ffd690'});
add(id('vangray',2),'salvo',{label:'선풍',frames:354,fire:116,hits:[160,182,204,232],color:'#ffb83f',coreColor:'#fffdf0',cutin:[34,78]},original,'황금·주황색 다발 광선과 백색 중심.');
add(id('vangray',3),'beam',{label:'신뢰',frames:438,fire:162,hits:[228,256,288],color:'#ff6fbd',coreColor:'#fff8fb',cutin:[40,102],hold:5,finisher:true,chargeStart:104},original,'대형 원형 총구의 암적색 충전과 흰 전기, 분홍·백색 발사광. 등과 다리의 청색은 부스터. 지속 광선의 형태·색은 웹 재구성.');
add(id('vangray',4),'slash',{label:'열화',frames:438,fire:138,hits:[204,238,274,310],color:'#ffbd70',movement:'pass',cutin:[42,104],finisher:true});
add(id('vangnex',1),'barrage',{label:'금강',fire:94,hits:[138,160,186]});
add(id('vangnex',2),'missile',{label:'무라사메',frames:374,fire:104,hits:[174,194,216,242],count:12,sockets:['muzzle','muzzle2']});
add(id('vangnex',4),'remote',{label:'정람',frames:440,fire:116,hits:[194,216,238,260,286],color:'#ffb65c'});
add(id('vangnex',5),'beam',{label:'순뢰',frames:420,fire:148,hits:[210,240,274],color:'#ff81c0',cutin:[36,94],finisher:true});
add(id('vangnex',6),'slash',{label:'옥염',frames:478,fire:142,hits:[204,232,260,292,336],movement:'pass',color:'#ffb66b',cutin:[42,108],finisher:true});
add(id('granvang',1),'missile',{label:'무라사메',count:12,sockets:['muzzle','muzzle2']});
add(id('granvang',2),'barrage',{label:'금강',frames:300,fire:100,hits:[142,164,190]});
add(id('granvang',3),'beam',{label:'굉뢰',frames:410,fire:150,hits:[210,240,270],color:'#ff72b5',cutin:[38,94]});
add(id('granvang',4),'gravity',{label:'흑양',color:'#ad6bff',cutin:[36,100]});
add(id('granvang',5),'wave',{label:'황아',socket:'muzzle',frames:500,fire:184,hits:[258,286,314,348],color:'#ffad54'});

// Super robots. Detached fists, drill charges and chest cones are not missiles.
add(id('mazinger-zero',4),'punch',{label:'아이언 커터',style:'iron-cutter',color:'#ffaf62',count:2});
add(id('mazinger-zero',5),'flame',{label:'브레스트 파이어',frames:420,fire:148,hits:[198,226,254,286],color:'#ff582b',cutin:[36,90]});
add(id('mazinger-zero',6),'beam',{label:'광자력 빔',socket:'head',sockets:['head','head2'],frames:348,fire:118,hits:[164,194,224],color:'#ffe86f'});
add(id('mazinger-zero',7),'flame',{label:'파이널 브레스트 노바',frames:514,fire:194,hits:[254,282,310,352],color:'#ff371f',coreColor:'#fff1b0',cutin:[42,116],hold:6,finisher:true,impactWeights:[1,1,1,3]});
add(id('mazin-emperor-g',1),'flame',{label:'러스트 타이푼',socket:'head',color:'#a5d7da',fire:120,hits:[170,194,218]});
add(id('mazin-emperor-g',2),'punch',{label:'그레이트 스매셔 펀치',frames:376,fire:124,hits:[204,238],color:'#ffc46b',count:2});
add(id('mazin-emperor-g',3),'slash',{label:'엠페러 블레이드',style:'cross-slash',frames:410,fire:128,hits:[192,242],color:'#fff4d1',movement:'pass',cutin:[206,232],hold:5},page('special'),'쌍검 전개·접근, 방향이 다른 베기, 파일럿 컷인, 흰 X자 검궤적과 황주황 충격.');
add(id('mazin-emperor-g',4),'flame',{label:'그레이트 블래스터',frames:438,fire:156,hits:[216,242,270,300],color:'#ff648d',coreColor:'#fff9ef',cutin:[38,98],finisher:true},page('special'),'가슴의 붉은 V자 발광에서 백황색 충전, 붉은 가장자리의 백색·분홍 에너지 원뿔.');
add(id('mazin-emperor-g',5),'beam',{label:'썬더 볼트 브레이커',socket:'head',frames:412,fire:146,hits:[204,238,270],color:'#91bdff',coreColor:'#ffffff',cutin:[36,92]});
add(id('mazin-emperor-g',6),'slash',{label:'엠페러 소드',frames:460,fire:154,hits:[240,294],color:'#fff1a0',movement:'pass',cutin:[44,114],finisher:true,hold:6,impactWeights:[1,3]});
add(id('shin-getter-2',1),'missile',{label:'드릴 미사일',socket:'weapon',frames:330,fire:112,hits:[190],count:1,color:'#a2dcff'});
add(id('shin-getter-2',2),'drill',{label:'플라즈마 드릴 허리케인',frames:408,fire:128,hits:[202,226,254,282],color:'#b6a2ff',cutin:[34,90]});
add(id('shin-getter-2',3),'drill',{label:'드릴 허리케인',color:'#bce7ff'});
add(id('shin-getter-3',1),'punch',{label:'해머 펀치',frames:330,fire:110,hits:[190],socket:'hand'});
add(id('shin-getter-3',2),'missile',{label:'미사일 스톰',frames:394,fire:110,hits:[180,200,220,242,266],count:15,sockets:['muzzle','muzzle2']});
add(id('shin-getter-dragon',5),'beam',{label:'겟타 빔',socket:'abdomen',frames:410,fire:142,hits:[198,226,256],color:'#ff35c6',cutin:[38,96]});
add(id('shin-getter-dragon',6),'drill',{label:'진 샤인 스파크',style:'drill-charge',frames:488,fire:158,hits:[250,290,334],color:'#e5ff87',socket:'chest',movement:'pass',cutin:[42,112],finisher:true,hold:6});

// Real robots. Multi-hit paths and colors observed on public character pages.
add(id('00-qan-t',3),'remote',{label:'GN 소드 비트',color:'#70ffae',count:6});
add(id('00-qan-t',4),'slash',{label:'GN 소드 V',frames:372,fire:124,hits:[188,234],color:'#ffeaa4',movement:'pass',cutin:[36,90]},page('09'),'초록 GN 입자와 검, 접근 뒤 세로·가로 방향의 황금색 절단.');
add(id('00-qan-t',6),'slash',{label:'세븐 소드',frames:444,fire:130,hits:[190,218,246,278,312],color:'#98ffbc',movement:'pass',cutin:[38,96]});
add(id('00-qan-t',7),'slash',{label:'트란잠',frames:458,fire:142,hits:[202,230,258,288,324],color:'#ff7dc7',movement:'pass',cutin:[40,102],finisher:true,afterimage:true});
add(id('00-qan-t',8),'slash',{label:'트란잠 라이저 소드',frames:496,fire:166,hits:[252,334],color:'#9affb7',movement:'pass',cutin:[40,112],finisher:true,hold:6,impactWeights:[1,3]});
add(id('unicorn-gundam-ntd',2),'salvo',{label:'빔 개틀링',frames:294,fire:90,hits:[126,142,158,176,198],color:'#aaffb6'});
add(id('unicorn-gundam-ntd',4),'beam',{label:'빔 매그넘',style:'magnum-beam',frames:370,fire:140,hits:[206],color:'#ff6bda',coreColor:'#ffffff',cutin:[38,96],hold:6,scale:1.3},page('10'),'총구 백색 중심·자홍빛과 청백색 전기 외곽.');
add(id('unicorn-gundam-ntd',5),'slash',{label:'NT-D 연속 공격',frames:420,fire:120,hits:[182,210,238,276],color:'#ff91c4',movement:'pass',cutin:[36,90]});
add(id('unicorn-gundam-ntd',6),'remote',{label:'실드 판넬',style:'shield-funnels',frames:440,fire:118,hits:[200,232,264,298],color:'#b1ffb5',count:3});
add(id('unicorn-gundam-ntd',7),'slash',{label:'NT-D 각성',frames:470,fire:148,hits:[214,248,284,324],color:'#abffca',movement:'pass',cutin:[40,104],finisher:true});
add(id('unicorn-gundam-ntd',8),'beam',{label:'트윈 빔 매그넘',style:'magnum-beam',frames:432,fire:154,hits:[218,268],color:'#ff76d2',sockets:['muzzle','muzzle2'],cutin:[38,102],hold:6,finisher:true,scale:1.25});
add(id('villkiss',2),'barrage',{label:'돌격',frames:384,fire:112,hits:[156,208,254],color:'#ffd59a',movement:'rush',approachStart:166,approachHit:208,cutin:[220,244]},page('19'),'원거리 사격→접근 사격→앙쥬 컷인→총구 근접 발사.');
add(id('villkiss',4),'barrage',{label:'동결 불릿',frames:320,fire:112,hits:[160,190,220],color:'#c7f3ff'});
add(id('villkiss',5),'beam',{label:'세이란',frames:398,fire:140,hits:[200,228,258],color:'#c184ff',sockets:['muzzle','muzzle2'],cutin:[36,94]});
add(id('villkiss',7),'barrage',{label:'고기동 공격',frames:432,fire:124,hits:[172,198,224,292],color:'#ffd8a1',movement:'pass',approachStart:230,approachHit:292,secondaryStyle:'slash-combo',splitAt:246,afterimage:true,cutin:[36,94]},page('19'),'라이플 근접 연사와 폭발 뒤 검으로 지나가는 마지막 베기. 조종간 원화는 미복원.');
add(id('villkiss',9),'beam',{label:'디스코드 페이저',frames:490,fire:186,hits:[254,282,312,344],color:'#dfb4ff',coreColor:'#fff9ff',socket:'chest',cutin:[40,114],finisher:true});
add(id('arx-8-laevatein',5),'barrage',{label:'복서 2',frames:320,fire:110,hits:[160,190,220],count:9,color:'#ffc77d'});
add(id('arx-8-laevatein',6),'slash',{label:'강습',frames:394,fire:118,hits:[180,212,252],color:'#ffd78a',movement:'pass'});
add(id('arx-8-laevatein',7),'beam',{label:'데몰리션 건',frames:430,fire:158,hits:[238],color:'#ffdc96',cutin:[38,102],hold:6,finisher:true,scale:1.4});
add(id('arx-8-laevatein',8),'slash',{label:'람다 스트라이크',frames:452,fire:144,hits:[212,250,300],color:'#bbecff',movement:'pass',cutin:[38,102],finisher:true});
add(id('black-selena',2),'barrage',{label:'핸드 캐논',frames:304,fire:98,hits:[146,168,194],color:'#ffbc70',sockets:['muzzle','muzzle2']});
add(id('black-selena',3),'barrage',{label:'근접 핸드 캐논',frames:360,fire:112,hits:[184,208,238],color:'#ffbd7a',movement:'rush',sockets:['muzzle','muzzle2']});
add(id('black-selena',4),'drill',{label:'디스토션 어택',style:'distortion-charge',frames:412,fire:132,hits:[228,266],color:'#92eaff',socket:'chest',movement:'pass',cutin:[36,94]},page('12'),'투명한 원형 장벽의 청백색 전면과 주황 테두리, 기체 돌진과 전기·파편.');
add(id('black-selena',5),'drill',{label:'디스토션 어택 S',style:'distortion-charge',frames:456,fire:150,hits:[238,294],color:'#b7a7ff',socket:'chest',movement:'pass',cutin:[40,104],finisher:true,hold:6});
add(id('mightgaine',4),'beam',{label:'시그널 빔',style:'signal-beam',socket:'head',frames:344,fire:124,hits:[178,206,234],color:'#65e8ff'},page('11'),'이마에서 청록·자홍색으로 꼬이는 광선.');
add(id('mightgaine',3),'slash',{label:'동륜검',frames:380,fire:128,hits:[194,242],color:'#fff0a5',movement:'pass',cutin:[36,92]},page('11'),'검 인출 뒤 내려베기, 통과하며 가로베기.');
add(id('mightgaine',5),'slash',{label:'세로 일문자 베기',frames:426,fire:148,hits:[258],color:'#fff4b0',movement:'pass',cutin:[40,108],finisher:true,hold:6});
add(id('great-mightgaine',6),'slash',{label:'진 정면 베기',frames:460,fire:162,hits:[288],color:'#fff5a4',movement:'pass',cutin:[42,114],finisher:true,hold:6});
add(id('great-mightgaine',7),'wave',{label:'퍼펙트 캐논',socket:'muzzle',frames:478,fire:174,hits:[246,274,310],color:'#ffcd62',impactWeights:[1,1,2]});

// Existing authored whole-pose tracks retain their IDs and timing.
export const LEGACY_PRESENTATION = Object.freeze({
 funnel:{style:'fin-funnels',socket:'backpack',camera:'remote',label:'핀 판넬',cutin:[38,94],sourceUrls:[page('05')],referenceStatus:'official-sequence-reference',referenceNote:'황금 추진 곡선, 분리 판넬의 적분홍 교차 빔과 분홍 폭발.'},
 grav:{style:'leaf-slasher',socket:'muzzle',camera:'projectile',label:'리프 슬래셔'},
 blackhole:{style:'black-hole',socket:'muzzle',camera:'orb',label:'블랙홀 캐논',cutin:[38,98]},
 getterbeam:{socket:'abdomen',camera:'beam',label:'겟타 빔',sourceUrls:[page('13')],referenceStatus:'official-sequence-reference',referenceNote:'복부의 백색 중심과 자홍색 나선·빔. 기존 공식 료마 컷인 유지.'},
});
export const COMBAT_PROFILES=Object.freeze(profiles);

/** Name-first routing fixes source 格闘/射撃 being mistaken for visual type. */
export function classifyWeaponPresentation(weapon){
 const n=[weapon.nameJa,weapon.name,weapon.nameEn].filter(Boolean).join(' ');
 if(/ブラックホール|블랙.?홀|black.?hole/i.test(n))return 'gravity';
 if(/リープ.?スラッシャー|리프.?슬래셔|leaf.?slasher|スライサー|슬라이서|ブーメラン|부메랑/i.test(n))return 'disc';
 if(/アイアンカッター|아이언.?커터/.test(n))return 'punch';
 if(/ブレスト|ブラスター|브레스트|블래스터|ルスト|러스트|ファイヤ|ファイア|파이어/i.test(n))return 'flame';
 if(/パンチ|펀치|punch/i.test(n))return 'punch';
 if(/ミサイル|誘導弾|魚雷|미사일|유도탄|어뢰|バズーカ|바주카|missile|torpedo/i.test(n))return 'missile';
 if(/ドリル|드릴|drill/i.test(n))return 'drill';
 if(/ファンネル|ファング|ビット|ドラグーン|판넬|팡|비트|드라군|funnel|\bbit\b/i.test(n))return 'remote';
 if(/サーベル|セイバー|ソード|ブレード|ナイフ|トマホーク|剣|斬|사벨|세이버|소드|블레이드|토마호크|일문자|참격/i.test(n)&&!/ライフル|ビームガン|라이플/.test(n))return 'slash';
 if(/突撃|強襲|格闘|돌격|강습|격투|クロー|클로/.test(n))return 'slash';
 if(/バルカン|ガトリング|マシンガン|機銃|機関|散弾|발칸|벌컨|개틀링|머신건|기관|산탄|ハンドカノン|핸드.?캐논/.test(n)&&!/ビーム|빔/.test(n))return 'barrage';
 if(/サンシャイン|선샤인|sunshine/i.test(n))return 'orb';
 if(/波動砲|파동포/.test(n))return 'wave';
 return ({melee:'slash',beam:'beam',bullet:'barrage',rocket:'missile',flame:'flame',orb:'orb',funnel:'remote',blackhole:'gravity',disc:'disc'})[weapon.type]||'beam';
}
export function weaponPresentation(weapon){
 const exact=COMBAT_PROFILES[weapon.id];if(exact)return exact;
 const base=classifyWeaponPresentation(weapon),s={...styles[base],label:({beam:'빔 사격',salvo:'다중 포격',barrage:'연사',missile:'유도탄',punch:'비행 펀치',flame:'방사',slash:'연속 베기',drill:'드릴 돌격',remote:'원격 사격',gravity:'중력탄',disc:'회전 탄체',wave:'대구경 빔',orb:'에너지탄'})[base],reconstructed:true,authored:false,referenceStatus:'type-reconstruction',timingSource:'authored-web-60hz'};
 const n=(weapon.nameJa||'')+' '+(weapon.name||'');
 if(/ドラグーン|드라군/.test(n))s.style='dragoon-swarm';
 if(/フィン|핀.?판넬/.test(n))s.style='fin-funnels';
 if(/シールド|실드/.test(n)&&base==='remote')s.style='shield-funnels';
 if(/光子力|광자력/.test(n)){s.socket='head';s.color='#ffe877';}
 if(/ゲッタービーム|겟타.?빔/.test(n)){s.socket=/頭部|머리|두부/.test(n)?'head':'abdomen';s.color='#ff38c7';}
 if(/アイアンカッター|아이언.?커터/.test(n))s.style='iron-cutter';
 if(/ルスト|러스트/.test(n)){s.socket='head';s.color='#b5d6ca';}
 return s;
}

export const COMBAT_SHOWCASE=Object.freeze([
 {unit:'space-battleship-yamato',weapon:id('space-battleship-yamato',9),label:'야마토 · 파동포',environment:'space'},
 {unit:'space-battleship-yamato',weapon:id('space-battleship-yamato',6),label:'야마토 · 일제사격',environment:'space'},
 {unit:'vangray',weapon:id('vangray',3),label:'뱅레이 · 신뢰'},
 {unit:'mazin-emperor-g',weapon:id('mazin-emperor-g',3),label:'마징엠페러 G · 블레이드'},
 {unit:'mazin-emperor-g',weapon:id('mazin-emperor-g',4),label:'마징엠페러 G · 블래스터'},
 {unit:'nu',weapon:'funnel',label:'ν 건담 · 핀 판넬',environment:'space'},
 {unit:'getter',weapon:'getterbeam',label:'진 겟타 1 · 겟타 빔'},
 {unit:'00-qan-t',weapon:id('00-qan-t',4),label:'더블오 퀀터 · GN 소드 V'},
 {unit:'unicorn-gundam-ntd',weapon:id('unicorn-gundam-ntd',4),label:'유니콘 · 빔 매그넘'},
 {unit:'mazinger-zero',weapon:id('mazinger-zero',7),label:'마징가 ZERO · 브레스트 노바'},
 {unit:'black-selena',weapon:id('black-selena',5),label:'블랙 사레나 · 디스토션 어택 S',environment:'space'},
 {unit:'mightgaine',weapon:id('mightgaine',5),label:'마이트가인 · 세로 일문자 베기'},
]);
