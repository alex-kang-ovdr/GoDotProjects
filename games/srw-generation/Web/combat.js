/**
 * Weapon-specific 60 Hz presentation tracks. Official art is rendered without
 * cutting it into interpolated joints. Timings and VFX are reconstructed tracks,
 * not extracted SRW V frame data. Gameplay resolves independently in engine.js.
 */
import {drawMech,drawPilot,drawBattleBackground,getMechSocket,drawPilotCutin} from './art.js';
const C=(n,a=0,b=1)=>Math.max(a,Math.min(b,n)), mix=(a,b,t)=>a+(b-a)*t;
const ease=t=>{t=C(t);return t*t*(3-2*t)},out=t=>1-(1-C(t))**3;
const rand=n=>{const s=Math.sin(n*127.1+43.7)*43758.5453;return s-Math.floor(s)};
const seq=(name,frames,fire,hits,color,kind,quote)=>({name,frames,fire,hits,color,kind,quote});
export const COMBAT_SEQUENCES={
 saber:seq('빔 사벨',330,112,[164,186,216],'#ff91ef','saber','한순간이면 충분하다!'),
 rifle:seq('빔 라이플',308,116,[146,174,205],'#ffec76','rifle','거기다!'),
 funnel:seq('핀 판넬',492,128,[213,235,257,279,301,336],'#80eafa','funnel','핀 판넬! 가라!'),
 punch:seq('로켓 펀치',360,122,[205],'#ffad49','rocket','로켓 펀치!'),
 breast:seq('브레스트 파이어',416,144,[192,216,240,264,288],'#ff672a','breast','브레스트 파이어!'),
 photon:seq('광자력 빔',336,126,[166,195,224],'#fff28a','photon','광자력 빔!'),
 tomahawk:seq('겟타 토마호크',378,122,[174,211,252],'#9bff9e','tomahawk','겟타아아! 토마호크!'),
 getterbeam:seq('겟타 빔',390,138,[185,218,251],'#b2ff67','getterbeam','겟타아아 빔!'),
 stoner:seq('스토너 선샤인',540,181,[338],'#fff089','stoner','스토너어어 선샤인!'),
 blade:seq('로슈 세이버',330,116,[168,195,224],'#79edff','saber','베어 가른다!'),
 grav:seq('포톤 라이플',318,118,[151,181,211],'#d6a4ff','rifle','포톤 라이플, 발사!'),
 blackhole:seq('블랙홀 캐논',516,168,[306,326,346],'#a66bff','blackhole','블랙홀 캐논! 사라져라!'),
 machine:seq('120mm 머신건',250,80,[112,127,142,157,172],'#ffda81','bullet','TARGET LOCKED'),
 vulcan:seq('방어 기관포',250,80,[112,127,142,157,172],'#ffda81','bullet','TARGET LOCKED'),
 cannon:seq('중입자 캐논',320,110,[164,186,210],'#ffb06e','rifle','FIRE CONTROL · READY'),
 axe:seq('히트 액스',300,100,[160,195],'#ffae62','tomahawk','목표를 배제한다.'),
 claw:seq('붕괴의 발톱',330,110,[166,202,232],'#ff7898','saber','모두 부서져라!'),
 doom:seq('섬멸 광선',380,122,[176,210,244],'#ff628a','getterbeam','존재하는 모든 것을 지워주마.'),
 annihilate:seq('제로 포인트',516,168,[306,326,346],'#ed5dff','blackhole','이것으로 끝이다!')
};
export function getCombatSequence(weapon){return COMBAT_SEQUENCES[weapon.id]||seq(weapon.name,320,112,[168,200],'#93e7ff',weapon.type==='melee'?'saber':'rifle','공격 개시!');}
export function combatState(event,frame){const s=getCombatSequence(event.weapon),f=C(Math.floor(frame),0,s.frames),first=s.hits[0],last=s.hits.at(-1),hitIndex=s.hits.filter(v=>f>=v).length;return {sequence:s,frame:f,first,last,hitIndex,damageProgress:ease((f-first)/(last-first+44)),beat:f<42?'진입':f<s.fire?'준비':f<first?'발사':f<last+26?(event.hit?'명중':'회피'):'복귀',done:f>=s.frames};}
function path(c,pts,color,width=1){c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.strokeStyle=color;c.lineWidth=width;c.stroke();}
function poly(c,pts,fill,stroke=null,width=1){c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke()}}
function light(c,x,y,r,color,alpha=1){if(r<.1||alpha<=0)return;c.save();c.globalAlpha=alpha;const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(.35,color+'a0');g.addColorStop(1,color+'00');c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);c.restore();}
function ring(c,x,y,rx,ry,color,width=3,rotation=0){c.beginPath();c.ellipse(x,y,Math.max(.1,rx),Math.max(.1,ry),rotation,0,Math.PI*2);c.strokeStyle=color;c.lineWidth=width;c.stroke();}
function lineBeam(c,a,b,color,width=12,core=3){c.save();c.globalCompositeOperation='screen';c.shadowColor=color;c.shadowBlur=22;path(c,[[a.x,a.y],[b.x,b.y]],color,width);c.shadowBlur=0;path(c,[[a.x,a.y],[b.x,b.y]],'#fffde9',core);c.restore();}
function sparkBurst(c,x,y,t,color,size=1,seed=1){if(t<0||t>1)return;c.save();c.globalCompositeOperation='screen';c.globalAlpha=1-t;for(let i=0;i<30;i++){const angle=rand(i+seed)*Math.PI*2,dist=(24+rand(i+30)*180)*out(t)*size,len=(9+rand(i+40)*40)*(1-t)*size;const ex=x+Math.cos(angle)*dist,ey=y+Math.sin(angle)*dist*.75;path(c,[[ex,ey],[ex+Math.cos(angle)*len,ey+Math.sin(angle)*len]],i%4===0?'#ffffff':color,1+rand(i+7)*4);}c.restore();}
function smoke(c,x,y,age,size=1){if(age<0||age>1)return;c.save();c.globalAlpha=(1-age)*.65;for(let i=0;i<10;i++){const px=x+(rand(i+44)-.5)*120*age*size,py=y-(rand(i+65)*95+35)*age*size,r=(12+rand(i+77)*30)*size*(.5+age);const g=c.createRadialGradient(px-r*.2,py-r*.3,0,px,py,r);g.addColorStop(0,'#ad9e8e');g.addColorStop(.6,'#4c4648');g.addColorStop(1,'#24243200');c.fillStyle=g;c.fillRect(px-r,py-r,r*2,r*2);}c.restore();}
function explosion(c,x,y,age,size=1){if(age<0||age>1)return;c.save();c.globalCompositeOperation='screen';const pulse=Math.sin(age*Math.PI);light(c,x,y,165*pulse*size,'#ff9a27',1-age*.4);light(c,x,y,78*pulse*size,'#fffbe3');ring(c,x,y,220*age*size,110*age*size,`rgba(255,235,161,${(1-age)*.7})`,6*(1-age)+1);for(let i=0;i<9;i++){const a=i*2.4,rr=age*95*size;light(c,x+Math.cos(a)*rr,y+Math.sin(a)*rr*.7,Math.max(1,45*(1-age)*size),i%2?'#ffc844':'#fffdd4');}c.restore();sparkBurst(c,x,y,age,'#ffb65d',size,41);smoke(c,x,y,C(age-.15)*1.2,size);}
function streaks(c,f,dir,color,amount=.6){c.save();c.globalAlpha=amount;for(let i=0;i<46;i++){const y=rand(i+8)*585,x=((rand(i+44)*1600+f*29*dir)%1600+1600)%1600-160,len=80+rand(i+77)*290;path(c,[[x,y],[x-len*dir,y]],i%3===0?'#e1fcff':color,1+(i%4===0?2:0));}c.restore();}
function thrust(c,p,f,dir,intensity){c.save();c.globalCompositeOperation='screen';const len=(60+Math.sin(f*2)*14)*intensity;poly(c,[[p.x,p.y-12],[p.x-dir*len,p.y+Math.sin(f)*10],[p.x,p.y+12]],'#7adbffaa');poly(c,[[p.x,p.y-5],[p.x-dir*len*.8,p.y],[p.x,p.y+5]],'#f3ffff');light(c,p.x-dir*17,p.y,35*intensity,'#53d3ff');c.restore();}
function charge(c,p,f,start,end,color,scale=1){const t=C((f-start)/(end-start));if(f<start||f>end+10)return;const fade=f>end?1-(f-end)/10:1;c.save();c.globalCompositeOperation='screen';for(let i=0;i<10;i++){const r=(1-((t+i*.1)%1))*110*scale,a=i*2.399+f*.04;light(c,p.x+Math.cos(a)*r,p.y+Math.sin(a)*r*.7,3+6*t,color,fade);}light(c,p.x,p.y,(15+42*t+Math.sin(f*.6)*3)*scale,color,fade);ring(c,p.x,p.y,(15+26*t)*scale,(15+26*t)*scale,color,2);c.restore();}
function funnel(c,x,y,angle,size=1){c.save();c.translate(x,y);c.rotate(angle);c.scale(size,size);poly(c,[[-24,-8],[20,-5],[26,1],[18,7],[-26,5]],'#e6ebee','#272d44',2);poly(c,[[-24,5],[18,7],[14,11],[-24,10]],'#939eaf','#272d44',1.5);path(c,[[-17,-5],[15,-3]],'#fafbff',1.5);c.fillStyle='#deaa38';c.fillRect(3,-3,8,7);light(c,27,2,10,'#73f4ff');c.restore();}
function rocketFist(c,x,y,dir,f,size=1){c.save();c.translate(x,y);c.scale(dir*size,size);c.rotate(.12*Math.sin(f*.3));poly(c,[[-44,-21],[-23,-28],[12,-27],[28,-16],[29,19],[9,26],[-25,25],[-43,16]],'#243549','#0d1422',3);poly(c,[[-40,-18],[-21,-23],[3,-21],[9,17],[-23,20],[-40,14]],'#d6e0e5','#263549',2);for(let i=0;i<4;i++)poly(c,[[7+i*5,-24],[13+i*5,-24],[15+i*5,8],[9+i*5,9]],i%2?'#273b50':'#4c647c','#111c2c',1.5);thrust(c,{x:-43,y:0},f,1,1.7);c.restore();}
function drawCutin(c,event,f,s){if(f<40||f>104)return;const alpha=Math.min((f-40)/9,(104-f)/10,1),dx=(1-out((f-40)/14))*(event.attacker.team==='ally'?480:-480);c.save();c.globalAlpha=alpha;c.translate(dx,0);poly(c,[[0,166],[1280,126],[1280,366],[0,406]],'#090b29ed',event.attacker.color||'#8acfff',3);c.save();c.beginPath();c.moveTo(0,166);c.lineTo(1280,126);c.lineTo(1280,366);c.lineTo(0,406);c.closePath();c.clip();streaks(c,f,event.attacker.team==='ally'?-1:1,s.color,.45);if(!drawPilotCutin(c,event.attacker.kind,707,127,573,270,{speaking:true}))drawPilot(c,event.attacker.kind,852,128,266,{width:225,height:266,speaking:true});c.restore();c.fillStyle='#fff';c.strokeStyle='#182138';c.lineWidth=5;c.font='italic 800 38px "Noto Sans KR",sans-serif';c.textAlign='left';c.strokeText(event.weapon.name,100,267);c.fillText(event.weapon.name,100,267);c.font='700 19px "Noto Sans KR",sans-serif';c.fillStyle='#dceeff';c.fillText(event.attacker.pilot,104,308);c.restore();}
function drawDamage(c,event,f,s,x,y){const first=s.hits[0];if(f<first+5)return;const t=C((f-first-5)/16),scale=1.45-.45*out(t);c.save();c.translate(x,y-30*out(t));c.scale(scale,scale);c.textAlign='center';c.font='italic 900 61px "Arial Black",Impact,sans-serif';c.lineWidth=9;c.strokeStyle='#08060b';const str=event.hit?Math.round(event.damage*ease((f-first)/(s.hits.at(-1)-first+44))).toLocaleString('en-US'):(event.reaction==='evade'?'EVADE':'MISS');c.strokeText(str,0,0);const grad=c.createLinearGradient(0,-55,0,10);grad.addColorStop(0,'#fffff6');grad.addColorStop(.5,event.hit?'#ffee4c':'#b4ffff');grad.addColorStop(1,event.hit?'#e57c12':'#459ee7');c.fillStyle=grad;c.fillText(str,0,0);if(event.critical){c.font='italic 800 21px Arial,sans-serif';c.lineWidth=5;c.strokeText('CRITICAL',0,-66);c.fillStyle='#ffed6a';c.fillText('CRITICAL',0,-66);}if(event.reaction==='defend'){c.font='800 18px Arial,sans-serif';c.fillStyle='#c1e9ff';c.fillText('DEFEND',0,30);}c.restore();}
function hudPanel(c,unit,hp,en,x,y,right,label){
 c.save();c.translate(x,y);const w=418,mx=right?37:91,mw=286;
 const shape=right?[[16,0],[w,0],[w,77],[16,77],[0,39]]:[[0,0],[402,0],[w,39],[402,77],[0,77]];
 poly(c,shape,'#07070de8','#c1bbb3',2);
 const gold=c.createLinearGradient(0,0,0,77);gold.addColorStop(0,'#fff5ca');gold.addColorStop(.2,'#d9a34e');gold.addColorStop(.48,'#fff4cf');gold.addColorStop(.53,'#74502a');gold.addColorStop(1,'#e6b66c');
 const bx=right?0:w,sign=right?1:-1;
 poly(c,[[bx+sign*14,0],[bx+sign*26,0],[bx+sign*10,39],[bx+sign*26,77],[bx+sign*14,77],[bx,39]],gold,'#563e2c',1.5);
 path(c,[[bx+sign*9,5],[bx+sign*3,39],[bx+sign*9,71]],'#fff4db',2);
 const outer=right?w:0,os=right?-1:1;
 poly(c,[[outer,0],[outer+os*16,0],[outer+os*26,16],[outer+os*14,16],[outer+os*22,31],[outer+os*10,31]],gold,'#8b6741',1.5);
 poly(c,[[outer,77],[outer+os*16,77],[outer+os*26,61],[outer+os*14,61],[outer+os*22,46],[outer+os*10,46]],gold,'#8b6741',1.5);
 c.save();c.beginPath();c.rect(right?334:20,0,78,77);c.clip();drawMech(c,unit.kind,right?377:44,76,73,{facing:right?-1:1,team:unit.team});c.restore();
 c.textAlign='left';c.font='italic 800 18px Georgia,serif';c.fillStyle='#f5c44e';c.fillText('HP',mx,26);
 c.textAlign='right';c.font='italic 800 25px Georgia,serif';c.fillStyle='#f4f4ff';c.shadowColor='#7186aa';c.shadowBlur=3;c.fillText(`${Math.max(0,Math.round(hp))} / ${unit.maxHp}`,mx+mw,27);c.shadowBlur=0;
 c.fillStyle='#050608';c.fillRect(mx,35,mw,10);c.strokeStyle='#8993a0';c.lineWidth=1;c.strokeRect(mx,35,mw,10);
 const hpG=c.createLinearGradient(mx,0,mx+mw,0);hpG.addColorStop(0,'#65c5f4');hpG.addColorStop(.5,'#7ce0a5');hpG.addColorStop(1,'#46df00');c.fillStyle=hpG;c.fillRect(mx+2,37,(mw-4)*C(hp/unit.maxHp),6);
 c.textAlign='left';c.font='italic 800 18px Georgia,serif';c.fillStyle='#f5c44e';c.fillText('EN',mx,68);
 c.fillStyle='#050608';c.fillRect(mx+36,55,108,10);c.strokeStyle='#8993a0';c.strokeRect(mx+36,55,108,10);
 const enG=c.createLinearGradient(mx+36,0,mx+144,0);enG.addColorStop(0,'#ffe91d');enG.addColorStop(1,'#ff7c13');c.fillStyle=enG;c.fillRect(mx+38,57,104*C(en/unit.maxEn),6);
 c.textAlign='right';c.font='italic 800 23px Georgia,serif';c.fillStyle='#f6f5ff';c.fillText(`${Math.max(0,Math.round(en))} / ${unit.maxEn}`,mx+mw,69);
 if(label){const pts=right?[[118,79],[w,79],[w,105],[143,105]]:[[0,79],[300,79],[275,105],[0,105]];poly(c,pts,'#060609e8','#afb6bb',1.5);c.font='italic 800 21px Arial,sans-serif';c.textAlign='center';c.fillStyle='#fff';c.fillText(label,right?274:137,100);}
 c.restore();
}
function dialogue(c,event,s,f,stageLabel){
 const y=614,h=106;c.fillStyle='#020303';c.fillRect(0,y,1280,h);c.fillStyle='#01140b';c.fillRect(0,y-5,1280,38);
 for(let i=0;i<7;i++)path(c,[[0,y+i*4],[1280,y+i*4]],i<2?'#31c65c':`rgba(36,178,74,${.6-i*.07})`,1);
 poly(c,[[171,y-30],[677,y-30],[705,y-4],[171,y-4]],'#070d14','#d6dde1',2);poly(c,[[677,y-30],[690,y-30],[716,y-4],[705,y-4]],'#d9a33e','#e8e2ce',2);
 const py=y-44;poly(c,[[51,py],[146,py],[164,py+18],[164,716],[52,716],[43,706],[43,py+9]],'#1a2839','#c8d6df',2);
 c.save();c.beginPath();c.rect(48,py+4,111,142);c.clip();drawPilot(c,event.attacker.kind,48,py+4,142,{width:111,height:142,speaking:true});c.restore();
 c.textAlign='left';c.font='700 23px "Noto Sans KR",sans-serif';c.fillStyle='#fff';c.strokeStyle='#000';c.lineWidth=4;c.strokeText(event.attacker.pilot,194,y-10);c.fillText(event.attacker.pilot,194,y-10);
 const text=`「${s.quote}」`,chars=Math.floor(C((f-8)/26)*text.length);c.font='600 29px "Noto Sans KR",sans-serif';c.strokeText(text.slice(0,chars),198,y+41);c.fillText(text.slice(0,chars),198,y+41);
 if(stageLabel){c.textAlign='right';c.font='italic 800 18px Arial,sans-serif';c.fillStyle='#c5d8ff';c.fillText(stageLabel,1234,y-13);}
 path(c,[[0,713],[23,713],[30,707],[38,707]],'#4c5d69',1);path(c,[[1245,707],[1253,707],[1261,713],[1280,713]],'#4c5d69',1);
}
/** Render into the provided pixel-size viewport, keeping the original 16:9 frame. */
export function renderCombatFrame(c,event,frame,{width,height,environment='city',stageLabel='',sockets=false}={}){
 const st=combatState(event,frame),s=st.sequence,f=st.frame,W=1280,H=720,scale=Math.min(width/W,height/H),ox=(width-W*scale)/2,oy=(height-H*scale)/2;
 c.save();c.fillStyle='#000';c.fillRect(0,0,width,height);c.translate(ox,oy);c.scale(scale,scale);c.beginPath();c.rect(0,0,W,H);c.clip();
 const ally=event.attacker.team==='ally',dir=ally?-1:1,aBase=ally?956:324,dBase=ally?300:980,ground=552,size=event.attacker.boss?318:288,ds=event.defender.boss?318:286;
 const melee=['saber','tomahawk'].includes(s.kind),fireProgress=C((f-s.fire)/56),returnT=ease((f-st.last-28)/(s.frames-st.last-44));
 let ax=aBase,ay=ground,dx=dBase,dy=ground;
 if(melee){const dash=out((f-s.fire)/40)*(1-returnT);ax=mix(aBase,dBase-dir*135,dash);ay=ground-24*Math.sin(C((f-s.fire)/90)*Math.PI);}
 else{ax=aBase-dir*9*Math.sin(C((f-s.fire+20)/42)*Math.PI);ay=ground-(event.attacker.kind==='nu'||event.attacker.kind==='getter'?5*Math.sin(f*.045):0);}
 if(!event.hit){const dodge=ease((f-st.first+18)/16)*(1-ease((f-st.last-22)/28));dx+=dir*110*dodge;dy-=82*dodge;}
 const latestHit=[...s.hits].reverse().find(t=>f>=t),hitAge=latestHit===undefined?999:f-latestHit;
 const shake=event.hit&&hitAge<15?(1-hitAge/15)*(s.kind==='stoner'?12:7):0;
 c.save();c.translate(Math.sin(f*4.7)*shake,Math.cos(f*6.3)*shake*.65);drawBattleBackground(c,W,614,environment,f/60);
 if(['stoner','blackhole'].includes(s.kind)&&f>s.fire-80&&f<st.last+38){c.fillStyle=`rgba(0,0,18,${Math.min(.75,((f-s.fire+80)/80)*.7)})`;c.fillRect(0,0,W,614);}
 if(f>s.fire-10&&f<st.first+2&&melee)streaks(c,f,dir,s.color,.65);
 let targetAlpha=f<s.fire-18?0:C((f-s.fire+18)/20);if(event.defenderHpAfter===0&&event.hit&&f>st.last+25)targetAlpha*=1-C((f-st.last-25)/50);
 c.save();c.globalAlpha=targetAlpha;drawMech(c,event.defender.kind,dx,dy,ds,{facing:-dir,pose:hitAge<16&&event.hit?'hurt':'idle',time:f/60,flash:hitAge<7&&event.hit?1:0,team:event.defender.team});c.restore();
 const pose=f>s.fire-20&&f<st.last+20?'attack':'idle';drawMech(c,event.attacker.kind,ax,ay,size,{facing:dir,pose,time:f/60,frame:f,attackProgress:fireProgress,weaponType:s.kind,team:event.attacker.team});
 const socket=(name)=>getMechSocket(event.attacker.kind,name,ax,ay,size,{facing:dir,pose,time:f/60});
 const muzzle=socket('muzzle'),head=socket('head'),chest=socket('chest'),hand=socket('hand'),impact={x:dBase,y:ground-ds*.47};
 if(f>s.fire-48&&f<st.first&&['rifle','funnel','rocket'].includes(s.kind))thrust(c,{x:ax-dir*45,y:ay-size*.53},f,dir,.6);
 if(s.kind==='rifle'||s.kind==='bullet'||s.kind==='photon'){
  const origin=s.kind==='photon'?head:muzzle;
  if(s.kind!=='bullet')charge(c,origin,f,s.fire-33,s.fire,s.color,.5);
  s.hits.forEach((hit,i)=>{const start=hit-25,progress=C((f-start)/21),age=f-hit;
   if(f>=start&&age<9){const p={x:mix(origin.x,impact.x,progress),y:mix(origin.y,impact.y,progress)};if(s.kind==='bullet'){for(let j=0;j<3;j++)lineBeam(c,{x:p.x-dir*(24+j*26),y:p.y+(j-1)*7},{x:p.x-dir*j*26,y:p.y+(j-1)*7},s.color,4,2);}else if(s.kind==='photon'){for(const off of [-6,6])lineBeam(c,{x:origin.x,y:origin.y+off},{x:p.x,y:p.y+off},s.color,7,2);}else lineBeam(c,{x:mix(origin.x,p.x,.60),y:mix(origin.y,p.y,.60)},p,s.color,13,5);light(c,origin.x,origin.y,age<0?22:10,s.color);}
  });
 }else if(s.kind==='funnel'){
  for(let i=0;i<6;i++){const launch=s.fire-42+i*8,progress=out((f-launch)/55),a=i*Math.PI/3+f*.007;const fx=mix(ax-dir*60,impact.x+Math.cos(a)*185,progress),fy=mix(ay-size*.8,impact.y+Math.sin(a)*130-40,progress);if(f>=launch&&f<st.last+26){const fade=1-C((f-st.last)/26);c.save();c.globalAlpha=fade;funnel(c,fx,fy,Math.atan2(impact.y-fy,impact.x-fx),.8);c.restore();const hit=s.hits[i],age=f-hit;if(f>hit-18&&age<12)lineBeam(c,{x:fx,y:fy},{x:mix(fx,impact.x,C((f-hit+18)/14)),y:mix(fy,impact.y,C((f-hit+18)/14))},s.color,7,2);}}
  if(f>st.first&&f<st.last+22){ring(c,impact.x,impact.y,130,165,'#96eaff40',2,f*.01);ring(c,impact.x,impact.y,165,90,'#96eaff30',2,-f*.01);}
 }else if(s.kind==='rocket'){
  charge(c,hand,f,s.fire-24,s.fire,s.color,.45);const hit=st.first;if(f>=s.fire&&f<hit+7){const p=out((f-s.fire)/(hit-s.fire));rocketFist(c,mix(hand.x,impact.x,p),mix(hand.y,impact.y,p)-70*Math.sin(p*Math.PI),dir,f,1.1);}
 }else if(s.kind==='breast'){
  charge(c,chest,f,s.fire-53,s.fire,s.color,1.3);
  if(f>=s.fire&&f<st.last+15){const reach=out((f-s.fire)/36),end={x:mix(chest.x,impact.x,reach),y:mix(chest.y,impact.y,reach)},width=60*reach+Math.sin(f*.7)*9;c.save();c.globalCompositeOperation='screen';const g=c.createLinearGradient(chest.x,chest.y,end.x,end.y);g.addColorStop(0,'#fffbc9');g.addColorStop(.25,'#ffdc55e0');g.addColorStop(1,'#ff431599');poly(c,[[chest.x,chest.y-7],[end.x,end.y-width],[end.x+dir*50,end.y],[end.x,end.y+width],[chest.x,chest.y+7]],g);for(let i=0;i<18;i++){const p=((f-s.fire)*.07+i*.13)%1;light(c,mix(chest.x,end.x,p),mix(chest.y,end.y,p)+(rand(i)-.5)*width*1.7,9+rand(i+45)*27,'#ff9d32',.8);}c.restore();}
 }else if(s.kind==='getterbeam'){
  charge(c,chest,f,s.fire-56,s.fire,s.color,1.15);
  if(f>s.fire&&f<st.last+20){const p=out((f-s.fire)/39),end={x:mix(chest.x,impact.x,p),y:mix(chest.y,impact.y,p)};lineBeam(c,chest,end,s.color,45+Math.sin(f*.8)*9,15);for(let i=0;i<6;i++){const t=(f*.025+i/6)%1;ring(c,mix(chest.x,end.x,t),mix(chest.y,end.y,t),12,47,s.color+'88',2,.2*dir);}}
 }else if(melee){
  s.hits.forEach((hit,i)=>{const age=f-hit;if(age>=-13&&age<=17){const p=C((age+13)/24);c.save();c.translate(impact.x,impact.y);c.rotate((i%2?-.8:.8)*dir);c.globalCompositeOperation='screen';c.beginPath();c.arc(-60,20,140,-1.6+p*.8,-.8+p*1.6);c.strokeStyle=s.color;c.lineWidth=29*(1-Math.abs(age)/35);c.stroke();c.strokeStyle='#fff';c.lineWidth=7;c.stroke();c.restore();}});
 }else if(s.kind==='stoner'){
  const orbStart={x:ax+dir*23,y:ay-size-52};charge(c,orbStart,f,80,s.fire,s.color,1.5);
  if(f>100&&f<st.first+6){const travel=ease((f-s.fire)/(st.first-s.fire)),x=mix(orbStart.x,impact.x,travel),y=mix(orbStart.y,impact.y,travel)-90*Math.sin(travel*Math.PI),r=12+80*C((f-100)/90);c.save();c.globalCompositeOperation='screen';light(c,x,y,r*2.6,s.color);c.fillStyle='#fffde5';c.beginPath();c.arc(x,y,r,0,7);c.fill();ring(c,x,y,r*1.25,r*.35,'#b9ff88',5,f*.055);ring(c,x,y,r*1.12,r*.55,'#fff',3,-f*.04);for(let i=0;i<10;i++){const a=i*.628+f*.025;path(c,[[x+Math.cos(a)*r,y+Math.sin(a)*r],[x+Math.cos(a)*(r+45),y+Math.sin(a)*(r+45)]],'#d7ffad',2);}c.restore();}
  if(f>=st.first&&f<st.first+58){const p=C((f-st.first)/58);c.save();c.globalCompositeOperation='screen';light(c,impact.x,impact.y,520*Math.sin(p*Math.PI),'#fff9ac');ring(c,impact.x,impact.y,640*p,500*p,'#fffddc',7*(1-p)+1);c.restore();}
 }else if(s.kind==='blackhole'){
  charge(c,muzzle,f,78,s.fire,'#c78bff',1.4);
  if(f>=s.fire&&f<st.last+36){const travel=out((f-s.fire)/115),x=mix(muzzle.x,impact.x,travel),y=mix(muzzle.y,impact.y,travel),r=(25+95*travel)*(1-C((f-st.last)/38));light(c,x,y,r*2,'#9968ff');c.fillStyle='#020107';c.beginPath();c.arc(x,y,Math.max(.1,r),0,7);c.fill();for(let i=0;i<4;i++){ring(c,x,y,r*(1.1+i*.18),r*(.3+i*.11),'#ae8dff',3,f*.035+i*.7);}c.save();c.globalCompositeOperation='screen';for(let i=0;i<18;i++){const a=f*.025+i*2.4,p=(1-(f*.013+i*.07)%1),rr=r+160*p;light(c,x+Math.cos(a)*rr,y+Math.sin(a)*rr*.6,2+4*p,'#d7b3ff');}c.restore();}
 }
 if(event.hit){s.hits.forEach((hit,i)=>{const age=(f-hit)/38;if(age>=0&&age<1){sparkBurst(c,impact.x+(rand(i+12)-.5)*45,impact.y+(rand(i+56)-.5)*65,age,s.color,s.kind==='stoner'?1.7:.8,i*51+7);if(age<.45)light(c,impact.x,impact.y,(1-age)*80,s.color,.8);}});
  if(hitAge>=0&&hitAge<5){c.fillStyle=`rgba(255,255,238,${(.38-hitAge*.07)})`;c.fillRect(0,0,W,614);}
  if(event.defenderHpAfter===0&&f>st.last+15)explosion(c,impact.x,impact.y,(f-st.last-15)/76,1.65);
  else if(f>st.last+17)smoke(c,impact.x,impact.y,(f-st.last-17)/100,.8);
 }
 if(event.reaction==='defend'&&f>st.first-5&&f<st.last+15){ring(c,impact.x,impact.y,70,125,'#a2d9ff99',4);ring(c,impact.x,impact.y,78,133,'#72bfff44',2);}
 if(sockets){for(const [key,p] of Object.entries({muzzle,head,chest,hand})){c.fillStyle='#fb0';c.fillRect(p.x-3,p.y-3,6,6);c.font='12px monospace';c.fillText(key,p.x+6,p.y);}}
 drawDamage(c,event,f,s,event.hit?impact.x:dx,(event.hit?impact.y:dy-ds*.47)-ds*.35);c.restore();
 drawCutin(c,event,f,s);
 const hp=event.defenderHpBefore+(event.defenderHpAfter-event.defenderHpBefore)*st.damageProgress;
 if(f<45||f>st.first-12){
  const left=ally?event.defender:event.attacker,right=ally?event.attacker:event.defender;
  const attackEn=f>=s.fire?(event.attackerEnAfter??event.attacker.en):event.attacker.en;
  const attackLabel=stageLabel||'ATTACK',reactionLabel=stageLabel==='RETURN ATTACK'?'ATTACK':event.isSupport?'':event.reaction==='defend'?'DEFEND':event.reaction==='evade'?'EVADE':'RETURN ATTACK';
  hudPanel(c,left,ally?hp:left.hp,ally?left.en:attackEn,10,18,false,ally?reactionLabel:attackLabel);
  hudPanel(c,right,ally?right.hp:hp,ally?attackEn:right.en,852,18,true,ally?attackLabel:reactionLabel);
 }
 dialogue(c,event,s,f,stageLabel);
 c.restore();return {...st,viewport:{x:ox,y:oy,width:W*scale,height:H*scale},hp};
}
