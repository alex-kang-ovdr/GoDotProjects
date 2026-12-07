export const CLASSES = [
 {id:'fighter',name:'파이터',english:'FIGHTER',subtitle:'검과 방패의 선봉',description:'검의 4연격과 방패 가드. 돌진에서 대공기로 연결합니다.',color:'#edb96a',hp:150,mp:65,speed:235,damage:23,range:112,ability:'메가크러시',weapon:'sword',stats:[4,3,2]},
 {id:'elf',name:'엘프',english:'ELF',subtitle:'검술과 마법의 조화',description:'빠른 6연격, 활과 공중 사격. 주문 횟수를 나눠 사용합니다.',color:'#8fce97',hp:110,mp:110,speed:255,damage:18,range:105,ability:'파이어 볼',weapon:'sword',stats:[3,4,4]},
 {id:'dwarf',name:'드워프',english:'DWARF',subtitle:'강철의 도끼',description:'도끼의 4연격과 회전 공격. 백스텝에서 빠르게 반격합니다.',color:'#e3a475',hp:185,mp:55,speed:205,damage:30,range:100,ability:'메가크러시',weapon:'axe',stats:[5,2,1]},
 {id:'cleric',name:'클레릭',english:'CLERIC',subtitle:'어둠을 걷어내는 빛',description:'메이스 4연격과 방패. 턴 언데드, 회복·보조 주문을 사용합니다.',color:'#8dc7e2',hp:140,mp:100,speed:220,damage:22,range:98,ability:'턴 언데드',weapon:'mace',stats:[3,2,5]},
 {id:'thief',name:'시프',english:'THIEF',subtitle:'그림자 속의 칼날',description:'검의 4연격, 이단 점프와 무적 백스텝. 방패 없이 회피합니다.',color:'#d79cd3',hp:105,mp:75,speed:290,damage:17,range:92,ability:'백스텝',weapon:'sword',stats:[3,5,2]},
 {id:'mage',name:'매직 유저',english:'MAGIC USER',subtitle:'비전의 지배자',description:'약한 근접 공격과 순간이동. 한정된 주문을 서클에서 선택합니다.',color:'#b2a2ef',hp:90,mp:155,speed:225,damage:15,range:115,ability:'라이트닝 볼트',weapon:'staff',stats:[2,3,5]}
];
export const CLASS_MAP = Object.fromEntries(CLASSES.map(c=>[c.id,c]));
export const STAGES = {
 road:{id:'road',name:'낮의 마을',english:'THE VILLAGE ROAD',subtitle:'마을을 점령한 코볼트를 물리치세요',theme:'road',width:2600,boss:'ogre'},
 forest:{id:'forest',name:'저녁의 마을',english:'VILLAGE AT DUSK',subtitle:'놀의 매복을 돌파하세요',theme:'forest',width:2600,boss:'ogre'},
 crypt:{id:'crypt',name:'밤의 마을',english:'VILLAGE AT NIGHT',subtitle:'잠들지 못한 망자들을 물리치세요',theme:'crypt',width:2600,boss:'ogre'},
 dragon:{id:'dragon',name:'불타는 마을',english:'THE BURNING VILLAGE',subtitle:'붉은 용 신을 쓰러뜨리세요',theme:'dragon',width:2300,boss:'dragon'}
};
export const SHOP = [
 {id:'potion',name:'치유 물약',description:'즉시 체력 55 회복',cost:30},
 {id:'mana',name:'주문 회복',description:'레벨별 주문 횟수 회복',cost:40},
 {id:'dagger',name:'투척 단검',description:'단검 5개 · 일직선 원거리 공격',cost:25},
 {id:'oil',name:'오일 플라스크',description:'오일 3개 · 불꽃 범위 공격',cost:40},
 {id:'weapon',name:'무기 강화',description:'공격력 +15% · 최대 3회',cost:90},
 {id:'heal',name:'여관에서 휴식',description:'체력을 모두 회복',cost:35}
];
