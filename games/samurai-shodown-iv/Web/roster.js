import {RASTER_FIGHTERS} from './animation-data.js';

// The IV arcade roster: seventeen fighters plus the selectable final boss.
// Stats are web-play parameters. Source poses and provenance live in each atlas.
const entries=[
 ['haohmaru','HAOHMARU','하오마루','覇王丸','#fffbd6','#e32418','선풍열참 · 호월참'],
 ['nakoruru','NAKORURU','나코루루','ナコルル','#ffefcf','#ea2042','마마하하 · 레라 무츠베'],
 ['rimururu','RIMURURU','리무루루','リムルル','#c6edff','#4f9ede','얼음의 정령 콘루'],
 ['hanzo','HANZO','한조','服部半蔵','#d59c51','#a36228','폭염룡 · 열풍 수리검'],
 ['galford','GALFORD','갈포드','ガルフォード','#9ad9e7','#207cc1','플라스마 블레이드 · 퍼피'],
 ['ukyo','UKYO','우쿄','橘 右京','#a4c5e7','#416bc6','거합 베기 · 츠바메가에시'],
 ['genjuro','GENJURO','겐주로','牙神幻十郎','#bf171a','#ff3f18','삼연살 · 동패광익인'],
 ['kyoshiro','KYOSHIRO','쿄시로','千両狂死郎','#f4d5a4','#e23e45','가부키 · 나기나타'],
 ['jubei','JUBEI','쥬베이','柳生十兵衛','#9bc2e2','#366cbb','야규 신카게류 · 이도류'],
 ['charlotte','CHARLOTTE','샤를로트','シャルロット','#e8dfe6','#a34a88','트라이 슬래시 · 스플래시'],
 ['tamtam','TAM TAM','탐탐','タムタム','#e7b257','#d46724','파구나 · 무라 가블'],
 ['gaira','GAIRA','가이라','花諷院骸羅','#b1c0b7','#668560','염주 · 거한의 일격'],
 ['shizumaru','SHIZUMARU','시즈마루','緋雨閑丸','#e5c1c2','#be4359','우산 · 비도류'],
 ['basara','BASARA','바사라','首斬り破沙羅','#9b91b5','#776293','그림자 · 사슬 낫'],
 ['kazuki','KAZUKI','카즈키','風間火月','#f5bb63','#e44c29','불꽃의 풍마 인술'],
 ['sogetsu','SOGETSU','소게츠','風間蒼月','#a9e5ef','#429aba','물의 풍마 인술'],
 ['amakusa','AMAKUSA','아마쿠사','天草四郎時貞','#d4b3e5','#a461cb','보주 · 명부의 파동'],
 ['zankuro','ZANKURO','잔쿠로','壬無月斬紅郎','#d6c5a1','#9c3437','무한일도류 · 최종 보스']
];
const baseStats={haohmaru:{speed:1.25,jump:4.9,reach:1,damage:1},ukyo:{speed:1.4,jump:4.7,reach:1.07,damage:.94},nakoruru:{speed:1.63,jump:5.3,reach:.82,damage:.88},genjuro:{speed:1.2,jump:4.85,reach:1.04,damage:1.06}};
export const ROSTER=entries.map(([id,name,ko,kanji,color,accent,tagline])=>({
 id,name,ko,kanji,color,accent,tagline,speed:1.25,jump:4.9,reach:1,damage:1,body:22,
 ...baseStats[id],...RASTER_FIGHTERS[id]?.profile,boss:id==='zankuro'
}));
export const CHARACTERS=Object.fromEntries(ROSTER.map(c=>[c.id,c]));
