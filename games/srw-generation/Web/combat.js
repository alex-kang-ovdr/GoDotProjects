/**
 * Weapon-specific 60 Hz presentation tracks. Official art is rendered without
 * cutting it into interpolated joints. Timings and VFX are reconstructed tracks,
 * not extracted SRW V frame data. Gameplay resolves independently in engine.js.
 */
import {drawMech,drawPilot,drawBattleBackground,getMechSocket,drawPilotCutin,getMechFrameInfo} from './art.js';
import {drawBattlefieldPlate} from './battlefields.js';
import {drawEnergyStream,drawEnergyCharge,drawFunnelTrail,drawCelExplosion} from './battle-fx.js';
import {drawAttackEffect} from './attack-fx.js';
import {weaponPresentation,LEGACY_PRESENTATION} from './combat-profiles.js';
export {COMBAT_PROFILES,COMBAT_SHOWCASE} from './combat-profiles.js';
export const BATTLE_WIDTH=1280,BATTLE_HEIGHT=720;
const C=(n,a=0,b=1)=>Math.max(a,Math.min(b,n)), mix=(a,b,t)=>a+(b-a)*t;
const ease=t=>{t=C(t);return t*t*(3-2*t)},out=t=>1-(1-C(t))**3;
const rand=n=>{const s=Math.sin(n*127.1+43.7)*43758.5453;return s-Math.floor(s)};
const seq=(name,frames,fire,hits,color,kind,quote)=>({name,frames,fire,hits,color,kind,quote});
export const COMBAT_SEQUENCES={
 saber:seq('빔 사벨',330,112,[164,186,216],'#ff91ef','saber','한순간이면 충분하다!'),
 rifle:seq('빔 라이플',308,116,[146,174,205],'#ffec76','rifle','거기다!'),
 funnel:seq('핀 판넬',492,128,[213,235,257,279,301,336],'#ff476d','funnel','핀 판넬! 가라!'),
 punch:seq('로켓 펀치',360,122,[205],'#ffad49','rocket','로켓 펀치!'),
 breast:seq('브레스트 파이어',416,144,[192,216,240,264,288],'#ff672a','breast','브레스트 파이어!'),
 photon:seq('광자력 빔',336,126,[166,195,224],'#fff28a','photon','광자력 빔!'),
 tomahawk:seq('겟타 토마호크',378,122,[174,211,252],'#9bff9e','tomahawk','겟타아아! 토마호크!'),
 getterbeam:seq('겟타 빔',390,138,[185,218,251],'#ff32d4','getterbeam','겟타아아 빔!'),
 stoner:seq('스토너 선샤인',540,181,[338],'#fff089','stoner','스토너어어 선샤인!'),
 blade:seq('로슈 세이버',330,116,[168,195,224],'#ff69dc','saber','베어 가른다!'),
 grav:seq('리프 슬래셔',318,118,[151,181,211],'#5dffcb','disc','리프 슬래셔!'),
 blackhole:seq('블랙홀 캐논',516,168,[306,326,346],'#a66bff','blackhole','블랙홀 캐논! 사라져라!'),
 machine:seq('120mm 머신건',250,80,[112,127,142,157,172],'#ffda81','bullet','TARGET LOCKED'),
 vulcan:seq('방어 기관포',250,80,[112,127,142,157,172],'#ffda81','bullet','TARGET LOCKED'),
 cannon:seq('중입자 캐논',320,110,[164,186,210],'#ffb06e','rifle','FIRE CONTROL · READY'),
 axe:seq('히트 액스',300,100,[160,195],'#ffae62','tomahawk','목표를 배제한다.'),
 claw:seq('붕괴의 발톱',330,110,[166,202,232],'#ff7898','saber','모두 부서져라!'),
 doom:seq('섬멸 광선',380,122,[176,210,244],'#ff628a','getterbeam','존재하는 모든 것을 지워주마.'),
 annihilate:seq('제로 포인트',516,168,[306,326,346],'#ed5dff','blackhole','이것으로 끝이다!')
};
// Additional roster weapons share explicitly reconstructed type tracks. Their
// original names remain visible; a missile never reuses Mazinger's rocket fist.
export const ROSTER_COMBAT_FAMILIES=Object.freeze({
 melee:seq('격투',330,112,[164,186,216],'#ffbcef','saber',''),
 beam:seq('빔',308,116,[146,174,205],'#91e5ff','rifle',''),
 bullet:seq('실탄',250,80,[112,127,142,157,172],'#ffda81','bullet',''),
 rocket:seq('미사일',352,114,[176,202,228],'#ffd18a','missile',''),
 flame:seq('열 에너지',416,144,[192,216,240,264,288],'#ff783a','breast',''),
 orb:seq('에너지탄',470,181,[292],'#93f4ff','stoner',''),
 funnel:seq('원격 병기',492,128,[213,235,257,279,301,336],'#ff70b7','funnel',''),
 blackhole:seq('중력 병기',516,168,[306,326,346],'#ad88ff','blackhole',''),
 disc:seq('회전 탄체',318,118,[151,181,211],'#5dffcb','disc','')
});
const typedSequenceCache=new WeakMap();
export function getCombatSequence(weapon){
 if(typedSequenceCache.has(weapon))return typedSequenceCache.get(weapon);
 const legacy=COMBAT_SEQUENCES[weapon.id];
 const result=legacy?{...legacy,...LEGACY_PRESENTATION[weapon.id]}:{...weaponPresentation(weapon),name:weapon.name,quote:`${weapon.name}!`,reconstructed:true};
 typedSequenceCache.set(weapon,result);return result;
}
function combatSpriteSize(kind,size){
 const info=getMechFrameInfo(kind,{pose:'idle'});
 return info?Math.min(size,510*(info.referenceHeight||info.crop[3])/info.crop[2]):size;
}

export function combatState(event,frame){
 const s=getCombatSequence(event.weapon),f=C(Math.floor(frame),0,s.frames),first=s.hits[0],last=s.hits.at(-1),hitIndex=s.hits.filter(v=>f>=v).length;
 const weights=s.impactWeights||s.hits.map(()=>1),totalWeight=weights.reduce((a,b)=>a+b,0);
 const damageProgress=event.hit?s.hits.reduce((total,h,i)=>total+ease((f-h)/(i===s.hits.length-1?16:9))*weights[i]/totalWeight,0):0;
 const hold=s.hold||(['stoner','blackhole','rocket'].includes(s.kind)?6:3),hitStop=event.hit&&s.hits.some(h=>f>=h&&f<h+hold),motionFrame=hitStop?s.hits.find(h=>f>=h&&f<h+hold):f;
 const cutin=s.cutin||(event.attacker.kind==='getter'&&s.kind==='getterbeam'?[40,104]:null),inCutin=cutin&&f>=cutin[0]&&f<cutin[1];
 return {sequence:s,frame:f,first,last,hitIndex,damageProgress:C(damageProgress),hitStop,motionFrame,inCutin:Boolean(inCutin),beat:inCutin?'컷인':f<34?'진입':f<s.fire?'준비':f<first?'발사':f<last+26?(event.hit?'명중':'회피'):event.defenderHpAfter===0&&event.hit?'격추':'복귀',done:f>=s.frames};
}
/** Whole images translate between shots; no articulated sprite interpolation. */
export function combatPositions(event,frame){
 const st=combatState(event,frame),s=st.sequence,f=st.motionFrame,dir=event.attacker.team==='ally'?-1:1;
 const aBase=dir===-1?956:324,dBase=dir===-1?300:980,ground=552;
 const size=combatSpriteSize(event.attacker.kind,event.attacker.boss?318:288),defenderSize=combatSpriteSize(event.defender.kind,event.defender.boss?318:286);
 const movement=s.movement||(['saber','tomahawk'].includes(s.kind)?'rush':'stationary');
 let ax=aBase,ay=ground,dx=dBase,dy=ground;
 if(movement!=='stationary'){
  const start=s.approachStart??s.fire,contact=s.approachHit??st.first;
  const approach=out((f-start)/Math.max(12,contact-start-10)),recover=ease((f-st.last-48)/Math.max(20,s.frames-st.last-66));
  const pass=movement==='pass'?ease((f-st.last+12)/28):0;
  ax=mix(aBase,dBase-dir*(135-pass*270),approach*(1-recover));
  ay=ground-Math.round((s.airborne?58:22)*Math.sin(C((f-start)/Math.max(1,st.last-start+24))*Math.PI));
 }else if(f>=s.fire&&f<st.last+20){
  const shot=[s.fire,...s.hits.map(h=>h-36)].filter(h=>f>=h).at(-1),kick=1-ease((f-shot)/14);
  ax-=dir*(s.style==='wave-cannon'?16:7)*kick;
 }
 if(!event.hit){const dodge=ease((f-st.first+18)/16)*(1-ease((f-st.last-22)/28));dx+=dir*110*dodge;dy-=82*dodge;}
 const latest=s.hits.filter(h=>f>=h).at(-1),age=latest===undefined?999:f-latest;
 if(event.hit&&age<28)dx+=dir*18*Math.sin(C(age/28)*Math.PI);
 const impact=getMechSocket(event.defender.kind,'chest',dBase,ground,defenderSize,{facing:-dir,motion:false});
 return {attacker:{x:ax,y:ay,size},defender:{x:dx,y:dy,size:defenderSize},impact,dir,aBase,dBase,ground,movement};
}
/** Held 2D pose selection; world translation and camera are separate tracks. */
export function getCombatMotion(event,frame){
 const st=combatState(event,frame),s=st.sequence,f=st.motionFrame,melee=['saber','tomahawk'].includes(s.kind);
 let pose='idle',start=0;
 if(f>=s.fire-42&&f<s.fire){pose='windup';start=s.fire-42;}
 if(f>=s.fire&&f<st.last+20){pose='attack';start=s.fire;
  if(['rifle','bullet','photon','disc','missile'].includes(s.kind)){const shot=s.hits.map(h=>h-25).filter(h=>f>=h).at(-1);if(shot!==undefined){pose=f-shot>7&&f-shot<22?'recoil':'attack';start=pose==='recoil'?shot+8:shot;}}
  if(melee){const next=s.hits.find(h=>f<h),recent=s.hits.filter(h=>f>=h).at(-1);if(recent!==undefined&&f-recent<9){pose='attack';start=recent-13;}else if(next!==undefined&&next-f>13){pose='windup';start=recent??s.fire;}else {pose='attack';start=(next??recent??s.fire)-13;}}
 }
 if(s.kind==='stoner'&&f>=80&&f<s.fire){pose='windup';start=80;}
 if(f>=st.last+20&&f<st.last+46){pose='recoil';start=st.last+20;}
 const latest=s.hits.filter(h=>f>=h).at(-1),hurt=event.hit&&latest!==undefined&&f-latest<28;
 return {attacker:{pose,motionTime:Math.max(0,f-start)/60,weaponType:s.kind},defender:{pose:hurt?'hurt':event.reaction==='defend'&&f>=st.first-20?'guard':!event.hit&&f>=st.first-18&&f<st.last+40?'move':'idle',motionTime:hurt?(f-latest)/60:f/60,weaponType:s.kind},state:st};
}
export function combatCamera(event,frame,mode='cinematic'){
 const st=combatState(event,frame),s=st.sequence,f=st.motionFrame,ally=event.attacker.team==='ally';
 if(mode==='wide')return {zoom:1,x:640,y:307,shot:'전체'};
 if(s.camera){
  const p=combatPositions(event,f),a=p.attacker,d=p.defender,wide={zoom:1,x:640,y:307,shot:'전체'};
  const focus=(point,sx,sy,zoom,shot)=>({zoom,x:point.x-(sx-640)/zoom,y:point.y-(sy-307)/zoom,shot});
  const blend=(a,b,t,shot)=>({zoom:mix(a.zoom,b.zoom,ease(t)),x:mix(a.x,b.x,ease(t)),y:mix(a.y,b.y,ease(t)),shot});
  const emitter=getMechSocket(event.attacker.kind,s.socket||'muzzle',p.aBase,p.ground,a.size,{facing:p.dir,motion:false});
  const actor=focus({x:p.aBase,y:p.ground-a.size*.48},ally?890:390,330,1.32,'기체');
  const close=focus(emitter,ally?920:360,330,s.style==='wave-cannon'?1.6:1.86,'충전');
  const impact=focus(p.impact,ally?520:760,350,s.camera==='salvo'||s.camera==='remote'?1.25:s.camera==='melee'?1.35:1.62,'피격');
  const finishing=s.camera==='melee'&&s.movement==='pass',finish=focus({x:a.x,y:a.y-a.size*.48},ally?540:740,345,1.4,'끝자세');
  const finishStart=st.last+(event.hit&&event.defenderHpAfter===0?56:22),returnStart=st.last+(finishing&&event.hit&&event.defenderHpAfter===0?86:66);
  if(f>returnStart)return blend(finishing?finish:impact,wide,(f-returnStart)/40,'복귀');
  if(s.camera==='beam'||s.camera==='orb'){
   if(f<s.fire-42)return actor;
   if(f<s.fire-14)return blend(actor,close,(f-s.fire+42)/28,'충전');
   if(f<st.first)return {...close,shot:f<s.fire?'충전':'발사'};
   return impact;
  }
  if(f<s.fire-6)return actor;
  if(f<st.first-14)return blend(actor,wide,(f-s.fire+6)/Math.max(1,st.first-s.fire-20),s.camera==='remote'?'전개':'접근');
  if(f<st.first)return wide;
  if(s.camera==='remote'&&f<st.last-18)return {...wide,shot:'포위 사격'};
  if(finishing&&f>finishStart)return blend(impact,finish,(f-finishStart)/26,'끝자세');
  return impact;
 }
 const attacker=ally?956:324,defender=ally?300:980;
 const focus=(world,screen,zoom,shot,feet=552)=>({zoom,x:world-(screen-640)/zoom,y:552-(feet-307)/zoom,shot});
 const a=focus(attacker,ally?900:380,1.42,'기체'),wide={zoom:1,x:640,y:307,shot:'이동'};
 const beam=['getterbeam','breast','blackhole'].includes(s.kind),close=focus(attacker,ally?990:290,s.kind==='getterbeam'?2.25:1.9,'발사',s.kind==='getterbeam'?700:622);
 const d=focus(defender,ally?470:810,beam?1.72:1.48,'피격',590);
 if(beam){
  if(f<s.fire-36)return a;
  if(f<s.fire-12){const t=ease((f-s.fire+36)/24);return {zoom:mix(a.zoom,close.zoom,t),x:mix(a.x,close.x,t),y:mix(a.y,close.y,t),shot:'충전'};}
  // The published beam sequence cuts from the firing actor to the victim.
  if(f<st.first)return close;
 }else{
  if(f<s.fire-4)return a;
  if(f<st.first-10){const t=ease((f-s.fire+4)/Math.max(1,st.first-s.fire-14));return {zoom:mix(a.zoom,wide.zoom,t),x:mix(a.x,wide.x,t),y:mix(a.y,wide.y,t),shot:'발사'};}
  if(f<st.first+9){const t=ease((f-st.first+10)/19);return {zoom:mix(1,d.zoom,t),x:mix(640,d.x,t),y:mix(307,d.y,t),shot:'피격'};}
 }
 if(f>st.last+70){const t=ease((f-st.last-70)/40);return {zoom:mix(d.zoom,1,t),x:mix(d.x,640,t),y:mix(d.y,307,t),shot:'복귀'};}
 return d;
}

function path(c,pts,color,width=1){c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.strokeStyle=color;c.lineWidth=width;c.stroke();}
function poly(c,pts,fill,stroke=null,width=1){c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke()}}
function light(c,x,y,r,color,alpha=1){if(r<.1||alpha<=0)return;c.save();c.globalAlpha=alpha;const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(.35,color+'a0');g.addColorStop(1,color+'00');c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);c.restore();}
function ring(c,x,y,rx,ry,color,width=3,rotation=0){c.beginPath();c.ellipse(x,y,Math.max(.1,rx),Math.max(.1,ry),rotation,0,Math.PI*2);c.strokeStyle=color;c.lineWidth=width;c.stroke();}
function lineBeam(c,a,b,color,width=12,core=3){c.save();c.globalCompositeOperation='screen';c.globalAlpha=.18;path(c,[[a.x,a.y],[b.x,b.y]],color,width*2.8);c.globalAlpha=.4;path(c,[[a.x,a.y],[b.x,b.y]],color,width*1.6);c.globalAlpha=1;path(c,[[a.x,a.y],[b.x,b.y]],color,width);path(c,[[a.x,a.y],[b.x,b.y]],'#fff9fc',core);c.restore();}
/** Irregular cel-like impact shapes advance on held two-frame drawings. */
function impactCel(c,x,y,age,color,size=1,seed=0){
 if(age<0||age>24)return;const step=Math.floor(age/2),t=age/24,r=(25+86*out(t))*size;
 c.save();c.translate(Math.round(x),Math.round(y));c.globalCompositeOperation='screen';c.globalAlpha=(1-t)**.7;
 for(let layer=0;layer<3;layer++){const points=[];for(let i=0;i<24;i++){const a=i*Math.PI/12+seed*.31,rr=r*(i%2?.20+rand(i+step+seed)*.25:.65+rand(i*7+seed)*.45)*(1-layer*.24);points.push([Math.cos(a)*rr,Math.sin(a)*rr*.88]);}poly(c,points,layer===2?'#fffef3':layer===1?'#fff2b7':color);}
 c.restore();
}
function groundDust(c,x,y,age,size=1){if(age<0||age>50)return;const t=age/50;c.save();c.globalAlpha=(1-t)*.4;for(let i=0;i<7;i++){const xx=x+(i-3)*(9+t*24)*size,yy=y-6-t*12*(i%3);c.fillStyle=i%2?'#a59782':'#c1b7a0';c.beginPath();c.ellipse(xx,yy,(8+t*24)*size,(3+t*9)*size,0,0,Math.PI*2);c.fill();}c.restore();}
function sparkBurst(c,x,y,t,color,size=1,seed=1){if(t<0||t>1)return;c.save();c.globalCompositeOperation='screen';c.globalAlpha=1-t;for(let i=0;i<30;i++){const angle=rand(i+seed)*Math.PI*2,dist=(24+rand(i+30)*180)*out(t)*size,len=(9+rand(i+40)*40)*(1-t)*size;const ex=x+Math.cos(angle)*dist,ey=y+Math.sin(angle)*dist*.75;path(c,[[ex,ey],[ex+Math.cos(angle)*len,ey+Math.sin(angle)*len]],i%4===0?'#ffffff':color,1+rand(i+7)*4);}c.restore();}
function smoke(c,x,y,age,size=1){if(age<0||age>1)return;c.save();c.globalAlpha=(1-age)*.65;for(let i=0;i<10;i++){const px=x+(rand(i+44)-.5)*120*age*size,py=y-(rand(i+65)*95+35)*age*size,r=(12+rand(i+77)*30)*size*(.5+age);const g=c.createRadialGradient(px-r*.2,py-r*.3,0,px,py,r);g.addColorStop(0,'#ad9e8e');g.addColorStop(.6,'#4c4648');g.addColorStop(1,'#24243200');c.fillStyle=g;c.fillRect(px-r,py-r,r*2,r*2);}c.restore();}

function streaks(c,f,dir,color,amount=.6){c.save();c.globalAlpha=amount;for(let i=0;i<46;i++){const y=rand(i+8)*585,x=((rand(i+44)*1600+f*29*dir)%1600+1600)%1600-160,len=80+rand(i+77)*290;path(c,[[x,y],[x-len*dir,y]],i%3===0?'#e1fcff':color,1+(i%4===0?2:0));}c.restore();}
function thrust(c,p,f,dir,intensity){c.save();c.globalCompositeOperation='screen';const len=(60+Math.sin(f*2)*14)*intensity;poly(c,[[p.x,p.y-12],[p.x-dir*len,p.y+Math.sin(f)*10],[p.x,p.y+12]],'#7adbffaa');poly(c,[[p.x,p.y-5],[p.x-dir*len*.8,p.y],[p.x,p.y+5]],'#f3ffff');light(c,p.x-dir*17,p.y,35*intensity,'#53d3ff');c.restore();}
function charge(c,p,f,start,end,color,scale=1){const t=C((f-start)/(end-start));if(f<start||f>end+10)return;const fade=f>end?1-(f-end)/10:1;c.save();c.globalCompositeOperation='screen';for(let i=0;i<10;i++){const r=(1-((t+i*.1)%1))*110*scale,a=i*2.399+f*.04;light(c,p.x+Math.cos(a)*r,p.y+Math.sin(a)*r*.7,3+6*t,color,fade);}light(c,p.x,p.y,(15+42*t+Math.sin(f*.6)*3)*scale,color,fade);ring(c,p.x,p.y,(15+26*t)*scale,(15+26*t)*scale,color,2);c.restore();}
function funnel(c,x,y,angle,size=1){c.save();c.translate(Math.round(x),Math.round(y));c.rotate(angle);c.scale(size,size);poly(c,[[-24,-8],[20,-5],[26,1],[18,7],[-26,5]],'#f0eeed','#272d44',2);poly(c,[[-24,5],[18,7],[14,11],[-24,10]],'#939eaf','#272d44',1.5);path(c,[[-17,-5],[15,-3]],'#fafbff',1.5);c.fillStyle='#deaa38';c.fillRect(3,-3,8,7);light(c,-25,2,12,'#ffef5a');c.restore();}
function rocketFist(c,x,y,dir,f,size=1){c.save();c.translate(x,y);c.scale(dir*size,size);c.rotate(.12*Math.sin(f*.3));poly(c,[[-44,-21],[-23,-28],[12,-27],[28,-16],[29,19],[9,26],[-25,25],[-43,16]],'#243549','#0d1422',3);poly(c,[[-40,-18],[-21,-23],[3,-21],[9,17],[-23,20],[-40,14]],'#d6e0e5','#263549',2);for(let i=0;i<4;i++)poly(c,[[7+i*5,-24],[13+i*5,-24],[15+i*5,8],[9+i*5,9]],i%2?'#273b50':'#4c647c','#111c2c',1.5);thrust(c,{x:-43,y:0},f,1,1.7);c.restore();}
function drawCutin(c,event,f,s){
 const old=event.attacker.kind==='getter'&&s.kind==='getterbeam',span=s.cutin||(old?[40,104]:null);
 if(!span||f<span[0]||f>=span[1])return false;
 const age=f-span[0],end=span[1]-span[0],dir=event.attacker.team==='ally'?-1:1;
 c.save();c.beginPath();c.rect(0,0,1280,584);c.clip();c.globalAlpha=C(Math.min(age/4,(end-age)/4));
 if(old){c.fillStyle='#090b21';c.fillRect(0,0,1280,614);const drawn=drawPilotCutin(c,event.attacker.kind,0,0,1280,584,{pilotId:event.attacker.pilotId,weaponId:event.weapon.id,originalScene:true});c.restore();return drawn;}
 if(drawPilotCutin(c,event.attacker.kind,0,0,1280,584,{pilotId:event.attacker.pilotId,weaponId:event.weapon.id,originalScene:true,sceneOnly:true})){c.restore();return true;}
 c.fillStyle='#05081bf0';c.fillRect(0,0,1280,584);
 const band=c.createLinearGradient(0,584,1280,0);band.addColorStop(0,'#060b23');band.addColorStop(.45,s.color+'75');band.addColorStop(1,'#0a1329');
 poly(c,[[0,70],[1280,0],[1280,490],[0,584]],band);
 streaks(c,Math.floor(f/2)*2,-dir,s.color,.3);
 const slide=dir*(1-out(age/10))*190,portraitX=(dir===-1?700:40)+slide;
 const drawn=drawPilotCutin(c,event.attacker.kind,portraitX,-15,560,610,{pilotId:event.attacker.pilotId,weaponId:event.weapon.id,portrait:true});
 if(!drawn)drawPilot(c,event.attacker.kind,portraitX+80,90,350,{pilotId:event.attacker.pilotId,width:295,height:350});
 path(c,[[0,78],[1280,8]],'#ffffffb0',2);path(c,[[0,579],[1280,485]],s.color,4);
 const tx=dir===-1?105:1175;c.textAlign=dir===-1?'left':'right';c.font='italic 800 40px "Noto Sans KR",sans-serif';c.lineWidth=6;c.strokeStyle='#050817';c.strokeText(event.attacker.pilot,tx,350);c.fillStyle='#ffffff';c.fillText(event.attacker.pilot,tx,350);
 c.font='700 25px "Noto Sans KR",sans-serif';c.fillStyle=s.color;c.fillText(s.name,tx,397);c.restore();return true;
}

function drawDamage(c,event,f,s,x,y){const first=s.hits[0];if(f<first+5)return;const t=C((f-first-5)/16),scale=1.45-.45*out(t);c.save();c.translate(Math.round(x),Math.round(y-24*out(t)));c.scale(scale,scale);c.textAlign='center';c.font='italic 900 58px "Arial Black",Impact,sans-serif';c.lineWidth=9;c.strokeStyle='#08060b';const str=event.hit?Math.round(event.damage*combatState(event,f).damageProgress).toLocaleString('en-US'):(event.reaction==='evade'?'EVADE':'MISS');c.strokeText(str,0,0);const grad=c.createLinearGradient(0,-55,0,10);grad.addColorStop(0,'#fffff6');grad.addColorStop(.5,event.hit?'#ffee4c':'#b4ffff');grad.addColorStop(1,event.hit?'#e57c12':'#459ee7');c.fillStyle=grad;c.fillText(str,0,0);if(event.critical){c.font='italic 800 21px Arial,sans-serif';c.lineWidth=5;c.strokeText('CRITICAL',0,-66);c.fillStyle='#ffed6a';c.fillText('CRITICAL',0,-66);}if(event.reaction==='defend'){c.font='800 18px Arial,sans-serif';c.fillStyle='#c1e9ff';c.fillText('DEFEND',0,30);}c.restore();}
function hudPanel(c,unit,hp,en,x,y,right,label){
 c.save();c.translate(x,y);const w=418,barX=right?83:129,barW=205;
 const shape=right?[[16,0],[w,0],[w,77],[16,77],[0,39]]:[[0,0],[402,0],[w,39],[402,77],[0,77]];
 poly(c,shape,'#050509ee','#c8c2b9',2);
 const gold=c.createLinearGradient(0,0,0,77);gold.addColorStop(0,'#fff7cf');gold.addColorStop(.2,'#bc8746');gold.addColorStop(.48,'#fff0bd');gold.addColorStop(.53,'#6a4829');gold.addColorStop(1,'#e5b76d');
 const bx=right?0:w,sign=right?1:-1;
 for(const shift of [0,12])poly(c,[[bx+sign*(14+shift),0],[bx+sign*(23+shift),0],[bx+sign*(9+shift),39],[bx+sign*(23+shift),77],[bx+sign*(14+shift),77],[bx+sign*shift,39]],gold,'#5e4831',1.3);
 path(c,[[bx+sign*9,5],[bx+sign*3,39],[bx+sign*9,71]],'#fff4db',2);
 const outer=right?w:0,os=right?-1:1;
 for(const bottom of [false,true]){c.save();if(bottom){c.translate(0,77);c.scale(1,-1);}poly(c,[[outer,-9],[outer+os*34,-9],[outer+os*42,4],[outer+os*32,4],[outer+os*42,25],[outer+os*27,25],[outer+os*21,13],[outer+os*10,13]],gold,'#c7aa77',1.5);poly(c,[[outer,29],[outer+os*22,29],[outer+os*32,42],[outer+os*20,42],[outer+os*25,54],[outer+os*12,54]],gold,'#593e27',1.3);c.restore();}
 c.save();c.beginPath();c.rect(right?304:49,-7,80,86);c.clip();drawMech(c,unit.kind,right?347:87,76,78,{facing:right?-1:1,team:unit.team});c.restore();
 c.textAlign='left';c.font='italic 800 18px Georgia,serif';c.fillStyle='#f7c43d';c.fillText('HP',right?51:339,22);
 c.textAlign='right';c.font='italic 800 25px Georgia,serif';c.fillStyle='#f6f5ff';c.shadowColor='#647d9d';c.shadowBlur=2;c.fillText(`${Math.max(0,Math.round(hp))} / ${unit.maxHp}`,barX+barW,23);c.shadowBlur=0;
 c.fillStyle='#050608';c.fillRect(barX,32,barW,10);c.strokeStyle='#9aa0a8';c.lineWidth=1;c.strokeRect(barX,32,barW,10);
 const hpG=c.createLinearGradient(barX,0,barX+barW,0);hpG.addColorStop(0,'#5ec5f0');hpG.addColorStop(.5,'#73dc8d');hpG.addColorStop(1,'#48e900');c.fillStyle=hpG;c.fillRect(barX+2,34,(barW-4)*C(hp/unit.maxHp),6);
 c.textAlign='left';c.font='italic 800 18px Georgia,serif';c.fillStyle='#f7c43d';c.fillText('EN',right?51:339,68);
 const ex=right?83:250,ew=83;c.fillStyle='#050608';c.fillRect(ex,55,ew,10);c.strokeStyle='#9aa0a8';c.strokeRect(ex,55,ew,10);
 const enG=c.createLinearGradient(ex,0,ex+ew,0);enG.addColorStop(0,'#fff31b');enG.addColorStop(1,'#ff7925');c.fillStyle=enG;c.fillRect(ex+2,57,(ew-4)*C(en/unit.maxEn),6);
 c.textAlign=right?'right':'left';c.font='italic 800 23px Georgia,serif';c.fillStyle='#f6f5ff';c.fillText(`${Math.max(0,Math.round(en))} / ${unit.maxEn}`,right?288:129,69);
 if(label){const pts=right?[[118,79],[w,79],[w,103],[143,103]]:[[0,79],[300,79],[275,103],[0,103]];poly(c,pts,'#050509ee','#afb6bb',1.5);c.font='italic 800 21px Arial,sans-serif';c.textAlign='center';c.fillStyle='#fff';c.fillText(label.toLowerCase().replace(/\b\w/g,m=>m.toUpperCase()),right?274:137,99);}
 c.restore();
}

function dialogue(c,event,s,f,stageLabel){
 const y=614,h=106;c.fillStyle='#010202';c.fillRect(0,y-31,1280,h+31);c.fillStyle='#001408';c.fillRect(0,y,1280,42);
 for(let i=0;i<10;i++)path(c,[[0,y+i*4],[1280,y+i*4]],i<2?'#37bb62':`rgba(30,154,63,${.66-i*.06})`,1);
 poly(c,[[0,y-31],[715,y-31],[744,y-4],[0,y-4]],'#030607','#bec8ce',1.5);poly(c,[[711,y-31],[724,y-31],[752,y-4],[739,y-4]],'#d5a04b','#eee1bd',1.5);
 const py=y-44;poly(c,[[56,py],[164,py],[180,py+17],[180,718],[63,718],[53,709],[53,py+8]],'#151a23','#bbc5cc',2);
 c.save();c.beginPath();c.rect(57,py+4,119,142);c.clip();drawPilot(c,event.attacker.kind,57,py+4,142,{width:119,height:142,speaking:true,pilotId:event.attacker.pilotId});c.restore();
 c.textAlign='left';c.font='700 23px "Noto Sans KR",sans-serif';c.fillStyle='#fff';c.strokeStyle='#000';c.lineWidth=4;c.strokeText(event.attacker.pilot,239,y-9);c.fillText(event.attacker.pilot,239,y-9);
 const text=`「${s.quote}」`,chars=Math.floor(C((f-8)/26)*text.length);c.font='500 29px "Noto Sans KR",sans-serif';c.strokeText(text.slice(0,chars),263,y+41);c.fillText(text.slice(0,chars),263,y+41);
 path(c,[[0,713],[23,713],[30,707],[49,707]],'#424d58',1);path(c,[[1245,707],[1253,707],[1261,713],[1280,713]],'#424d58',1);
}

/** Render into the provided pixel-size viewport, keeping the original 16:9 frame. */
export function renderCombatFrame(c,event,frame,{width=1280,height=720,environment='city',stageLabel='',sockets=false,cameraMode='cinematic'}={}){
 const st=combatState(event,frame),s=st.sequence,f=st.frame,W=1280,H=720,scale=Math.min(width/W,height/H),ox=(width-W*scale)/2,oy=(height-H*scale)/2;
 c.save();c.fillStyle='#000';c.fillRect(0,0,width,height);c.translate(ox,oy);c.scale(scale,scale);c.beginPath();c.rect(0,0,W,H);c.clip();
 const positions=combatPositions(event,f),ally=event.attacker.team==='ally',dir=positions.dir,aBase=positions.aBase,dBase=positions.dBase,ground=positions.ground,size=positions.attacker.size,ds=positions.defender.size;
 const motion=getCombatMotion(event,f),pf=motion.state.motionFrame,cam=combatCamera(event,f,cameraMode);
 const melee=['saber','tomahawk'].includes(s.kind),fireProgress=C((pf-s.fire)/56);
 const ax=positions.attacker.x,ay=positions.attacker.y,dx=positions.defender.x,dy=positions.defender.y;
 const latestHit=[...s.hits].reverse().find(t=>f>=t),hitAge=latestHit===undefined?999:f-latestHit;
 const shake=event.hit&&hitAge<15?(1-hitAge/15)*(s.finisher&&latestHit===st.last?12:s.kind==='stoner'?12:6):0;
 c.save();c.beginPath();c.rect(0,0,W,614);c.clip();c.translate(Math.round(Math.sin(f*4.7)*shake),Math.round(Math.cos(f*6.3)*shake*.65));
 if(!drawBattlefieldPlate(c,W,614,environment,pf,cam))drawBattleBackground(c,W,614,environment,pf/60);
 if(s.kind==='getterbeam'&&f>s.fire-38&&f<st.last+22){const dark=ease((f-s.fire+38)/38)*(1-ease((f-st.last-4)/18));c.fillStyle=`rgba(55,0,37,${dark*.48})`;c.fillRect(0,0,W,614);}
 if((['stoner','blackhole'].includes(s.kind)||s.style==='wave-cannon')&&f>s.fire-80&&f<st.last+38){c.fillStyle=`rgba(0,0,18,${Math.min(.75,((f-s.fire+80)/80)*.7)})`;c.fillRect(0,0,W,614);}
 if(f>(s.approachStart??s.fire)-10&&f<(s.approachHit??st.first)+2&&positions.movement!=='stationary')streaks(c,pf,dir,s.color,.45);
 c.save();c.translate(640,307);c.scale(cam.zoom,cam.zoom);c.translate(-cam.x,-cam.y);
 const separatedShot=cameraMode!=='wide'&&['beam','orb'].includes(s.camera);
 const attackerVisible=!(separatedShot&&f>=st.first&&f<st.last+66);
 let targetAlpha=f<(separatedShot?st.first:s.fire-18)?0:1;if(event.defenderHpAfter===0&&event.hit&&f>st.last+25)targetAlpha*=1-C((f-st.last-25)/50);
 c.save();c.globalAlpha=targetAlpha;drawMech(c,event.defender.kind,Math.round(dx),Math.round(dy),ds,{facing:-dir,...motion.defender,pixelRatio:cam.zoom,time:pf/60,flash:hitAge<3&&event.hit?1:0,team:event.defender.team});c.restore();
 const actorOpts={facing:dir,...motion.attacker,motion:!s.reconstructed&&event.weapon.id!=='grav',pixelRatio:cam.zoom,time:pf/60,frame:pf,attackProgress:fireProgress,team:event.attacker.team};
 if(attackerVisible&&s.afterimage&&pf>=s.fire&&pf<st.last+18){for(let i=3;i>0;i--){const prior=combatPositions(event,pf-i*4).attacker;c.save();c.globalAlpha=.18/i;drawMech(c,event.attacker.kind,Math.round(prior.x-dir*i*20),Math.round(prior.y),size,{...actorOpts,shadow:false});c.restore();}}
 if(attackerVisible)drawMech(c,event.attacker.kind,Math.round(ax),Math.round(ay),size,actorOpts);
 const socket=(name)=>getMechSocket(event.attacker.kind,name,Math.round(ax),Math.round(ay),size,actorOpts);
 const muzzle=socket('muzzle'),head=socket('head'),chest=socket('chest'),hand=socket('hand'),abdomen=socket('abdomen'),impact=positions.impact;
 // The target close-up is a separate shot. Continue the incoming beam beyond
 // its edge so a hidden firing unit does not leave a floating muzzle in view.
 const beamOrigin=point=>{
  if(!separatedShot||s.camera!=='beam'||f<st.first||f>=st.last+66)return point;
  const x=cam.x+((ally?W+180:-180)-640)/cam.zoom,slope=(point.y-impact.y)/(point.x-impact.x||1);
  return {x,y:impact.y+(x-impact.x)*slope};
 };
 if(melee||s.kind==='rocket')groundDust(c,aBase,ground+3,f-s.fire,1.1);
 if(f>s.fire-48&&f<st.first&&(['rifle','funnel','rocket'].includes(s.kind)||positions.movement!=='stationary'))thrust(c,socket('thruster'),pf,dir,.6);
 const fxOptions={style:s.style,frame:pf,fire:s.fire,hits:s.secondaryStyle?s.hits.slice(0,-1):s.hits,finish:s.frames,origin:beamOrigin(socket(s.socket||'muzzle')),target:impact,origins:s.sockets?.map(name=>beamOrigin(socket(name))),dir,color:s.color,coreColor:s.coreColor,seed:event.weapon.id,hit:event.hit,kill:event.hit&&event.defenderHpAfter===0,scale:s.scale||1,count:s.count};
 const customFx=s.style?drawAttackEffect(c,fxOptions):false;
 if(s.secondaryStyle)drawAttackEffect(c,{...fxOptions,style:s.secondaryStyle,fire:s.splitAt,hits:[st.last],origin:socket('weapon')});
 if(!customFx&&(s.kind==='rifle'||s.kind==='bullet'||s.kind==='photon')){
  const origin=s.kind==='photon'?head:muzzle;
  if(s.kind!=='bullet')charge(c,origin,f,s.fire-33,s.fire,s.color,.5);
  s.hits.forEach((hit,i)=>{const start=hit-25,progress=C((f-start)/21),age=f-hit;
   if(f>=start&&age<9){const p={x:mix(origin.x,impact.x,progress),y:mix(origin.y,impact.y,progress)};if(s.kind==='bullet'){for(let j=0;j<3;j++)lineBeam(c,{x:p.x-dir*(24+j*26),y:p.y+(j-1)*7},{x:p.x-dir*j*26,y:p.y+(j-1)*7},s.color,4,2);}else if(s.kind==='photon'){for(const off of [-6,6])lineBeam(c,{x:origin.x,y:origin.y+off},{x:p.x,y:p.y+off},s.color,7,2);}else lineBeam(c,{x:mix(origin.x,p.x,.60),y:mix(origin.y,p.y,.60)},p,s.color,13,5);light(c,origin.x,origin.y,age<0?22:10,s.color);}
  });
 }else if(!customFx&&s.kind==='disc'){
  charge(c,muzzle,f,s.fire-27,s.fire,s.color,.6);
  s.hits.forEach((hit,i)=>{const start=hit-29,p=C((pf-start)/29);if(f>=start&&f<hit+7){
   const px=mix(muzzle.x,impact.x,p),py=mix(muzzle.y,impact.y,p)-Math.sin(p*Math.PI)*(60+i*18);
   c.save();c.translate(px,py);c.rotate(-dir*.35);c.globalCompositeOperation='screen';
   ring(c,0,0,33,10,s.color,7,pf*.2);ring(c,0,0,25,7,'#effff9',4,pf*.2);
   for(let k=0;k<3;k++){const a=pf*.35+k*Math.PI*2/3;poly(c,[[Math.cos(a)*10,Math.sin(a)*10],[Math.cos(a+.8)*47,Math.sin(a+.8)*17],[Math.cos(a+.35)*29,Math.sin(a+.35)*12]],'#a8ffdb');}
   c.restore();light(c,px,py,36,s.color,.5);
  }});
 }else if(!customFx&&s.kind==='missile'){
  s.hits.forEach((hit,i)=>{const start=hit-54,p=C((pf-start)/54);if(f>=start&&f<hit+3){
   const arc=95+i*22,px=mix(muzzle.x,impact.x,p),py=mix(muzzle.y,impact.y,p)-Math.sin(p*Math.PI)*arc;
   const angle=Math.atan2(impact.y-muzzle.y-Math.PI*Math.cos(p*Math.PI)*arc,impact.x-muzzle.x);
   c.save();c.translate(Math.round(px),Math.round(py));c.rotate(angle);
   poly(c,[[-19,-5],[13,-5],[25,0],[13,5],[-19,5]],'#dde2da','#273246',1.5);poly(c,[[-16,-5],[-25,-12],[-23,5],[-16,5]],'#a2b6bd','#273246',1);
   poly(c,[[-20,-4],[-60-i*6,0],[-20,4]],'#ffe690');poly(c,[[-20,-2],[-42,0],[-20,2]],'#fffde6');c.restore();
   smoke(c,px-dir*20,py,(p*.4)%1,.24);
  }});
 }else if(!customFx&&s.kind==='funnel'){
  const launchPoint=socket('backpack'),lanes=[[-110,-156],[115,-188],[210,-22],[-88,136],[122,102],[40,-220]],depth=[.72,1.02,1.3,.64,1.06,1.48];
  for(let i=0;i<6;i++){
   const launch=s.fire-42+i*8,end={x:impact.x+lanes[i][0]*-dir,y:impact.y+lanes[i][1]},position=t=>{const u=out((t-launch)/(58+i*3)),v=1-u,p0=launchPoint,p1={x:launchPoint.x+dir*(160+i*25),y:launchPoint.y-180+i*35},p2={x:end.x-dir*190,y:end.y-70};return {x:v*v*v*p0.x+3*v*v*u*p1.x+3*v*u*u*p2.x+u*u*u*end.x,y:v*v*v*p0.y+3*v*v*u*p1.y+3*v*u*u*p2.y+u*u*u*end.y};};
   const p=position(pf);if(f>=launch&&f<st.last+26){c.save();c.globalAlpha=1-C((f-st.last)/26);
    drawFunnelTrail(c,Array.from({length:13},(_,j)=>position(pf-j*3)),7*depth[i],pf+i*7);
    if(s.reconstructed){c.save();c.translate(p.x,p.y);c.rotate(Math.atan2(impact.y-p.y,impact.x-p.x));c.scale(depth[i],depth[i]);poly(c,[[-17,-6],[12,-4],[21,0],[12,4],[-17,6],[-23,0]],'#c6d5e6','#29354e',2);light(c,16,0,8,s.color);c.restore();}else funnel(c,p.x,p.y,Math.atan2(impact.y-p.y,impact.x-p.x),depth[i]);c.restore();const hit=s.hits[i],age=f-hit;
    if(f>hit-18&&age<10){lineBeam(c,p,{x:mix(p.x,impact.x,C((f-hit+18)/14)),y:mix(p.y,impact.y,C((f-hit+18)/14))},s.color,3.3,1.25);light(c,p.x,p.y,14,'#ff6386');}
   }
  }
 }else if(!customFx&&s.kind==='rocket'){
  charge(c,hand,f,s.fire-24,s.fire,s.color,.45);const hit=st.first;if(f>=s.fire&&f<hit+7){const p=out((f-s.fire)/(hit-s.fire));rocketFist(c,mix(hand.x,impact.x,p),mix(hand.y,impact.y,p)-70*Math.sin(p*Math.PI),dir,f,1.1);}
 }else if(!customFx&&s.kind==='breast'){
  charge(c,chest,f,s.fire-53,s.fire,s.color,1.3);
  if(f>=s.fire&&f<st.last+15){const reach=out((f-s.fire)/36),end={x:mix(chest.x,impact.x,reach),y:mix(chest.y,impact.y,reach)},width=60*reach+Math.sin(f*.7)*9;c.save();c.globalCompositeOperation='screen';const g=c.createLinearGradient(chest.x,chest.y,end.x,end.y);g.addColorStop(0,'#fffbc9');g.addColorStop(.25,'#ffdc55e0');g.addColorStop(1,'#ff431599');poly(c,[[chest.x,chest.y-7],[end.x,end.y-width],[end.x+dir*50,end.y],[end.x,end.y+width],[chest.x,chest.y+7]],g);for(let i=0;i<18;i++){const p=((f-s.fire)*.07+i*.13)%1;light(c,mix(chest.x,end.x,p),mix(chest.y,end.y,p)+(rand(i)-.5)*width*1.7,9+rand(i+45)*27,'#ff9d32',.8);}c.restore();}
 }else if(!customFx&&s.kind==='getterbeam'){
  const origin=beamOrigin(event.attacker.kind==='getter'?abdomen:chest);
  drawEnergyCharge(c,origin,pf,s.fire-56,s.fire,s.color);
  if(f>s.fire&&f<st.last+20){const p=out((f-s.fire)/39),end={x:mix(origin.x,impact.x,p),y:mix(origin.y,impact.y,p)};
   drawEnergyStream(c,origin,end,pf,{width:80*p,color:s.color});
  }
 }else if(!customFx&&melee){
  s.hits.forEach((hit,i)=>{const age=f-hit;if(age>=-13&&age<=17){const p=C((age+13)/24);c.save();c.translate(impact.x,impact.y);c.rotate((i%2?-.8:.8)*dir);c.globalCompositeOperation='screen';c.beginPath();c.arc(-60,20,140,-1.6+p*.8,-.8+p*1.6);c.strokeStyle=s.color;c.lineWidth=29*(1-Math.abs(age)/35);c.stroke();c.strokeStyle='#fff';c.lineWidth=7;c.stroke();c.restore();}});
 }else if(!customFx&&s.kind==='stoner'){
  const orbSocket=socket('orb'),orbStart={x:orbSocket.x,y:orbSocket.y-34};charge(c,orbStart,f,80,s.fire,s.color,1.5);
  if(f>100&&f<st.first+6){const travel=ease((f-s.fire)/(st.first-s.fire)),x=mix(orbStart.x,impact.x,travel),y=mix(orbStart.y,impact.y,travel)-90*Math.sin(travel*Math.PI),r=12+80*C((f-100)/90);c.save();c.globalCompositeOperation='screen';light(c,x,y,r*2.6,s.color);c.fillStyle='#fffde5';c.beginPath();c.arc(x,y,r,0,7);c.fill();ring(c,x,y,r*1.25,r*.35,'#b9ff88',5,f*.055);ring(c,x,y,r*1.12,r*.55,'#fff',3,-f*.04);for(let i=0;i<10;i++){const a=i*.628+f*.025;path(c,[[x+Math.cos(a)*r,y+Math.sin(a)*r],[x+Math.cos(a)*(r+45),y+Math.sin(a)*(r+45)]],'#d7ffad',2);}c.restore();}
  if(f>=st.first&&f<st.first+58){const p=C((f-st.first)/58);c.save();c.globalCompositeOperation='screen';light(c,impact.x,impact.y,520*Math.sin(p*Math.PI),'#fff9ac');ring(c,impact.x,impact.y,640*p,500*p,'#fffddc',7*(1-p)+1);c.restore();}
 }else if(!customFx&&s.kind==='blackhole'){
  charge(c,muzzle,f,78,s.fire,'#c78bff',1.4);
  if(f>=s.fire&&f<st.last+36){const travel=out((f-s.fire)/115),x=mix(muzzle.x,impact.x,travel),y=mix(muzzle.y,impact.y,travel),r=(25+95*travel)*(1-C((f-st.last)/38));light(c,x,y,r*2,'#9968ff');c.fillStyle='#020107';c.beginPath();c.arc(x,y,Math.max(.1,r),0,7);c.fill();for(let i=0;i<4;i++){ring(c,x,y,r*(1.1+i*.18),r*(.3+i*.11),'#ae8dff',3,f*.035+i*.7);}c.save();c.globalCompositeOperation='screen';for(let i=0;i<18;i++){const a=f*.025+i*2.4,p=(1-(f*.013+i*.07)%1),rr=r+160*p;light(c,x+Math.cos(a)*rr,y+Math.sin(a)*rr*.6,2+4*p,'#d7b3ff');}c.restore();}
 }
 if(event.hit){if(!customFx)s.hits.forEach((hit,i)=>{const age=(f-hit)/38;if(age>=0&&age<1){sparkBurst(c,impact.x+(rand(i+12)-.5)*45,impact.y+(rand(i+56)-.5)*65,age,s.color,s.kind==='stoner'?1.7:.8,i*51+7);impactCel(c,impact.x,impact.y,f-hit,s.color,s.kind==='stoner'?1.65:melee?1.1:.75,i*7);if(age<.45)light(c,impact.x,impact.y,(1-age)*80,s.color,.45);}});
  if(hitAge>=0&&hitAge<2){c.fillStyle=`rgba(255,248,239,${.14-hitAge*.04})`;c.fillRect(-1000,-1000,3300,2600);}
  if(event.defenderHpAfter===0&&f>st.last+15)drawCelExplosion(c,impact.x,impact.y,f-st.last-15,{size:1.45,pink:['funnel','getterbeam'].includes(s.kind)});
  else if(!customFx&&s.kind==='funnel'&&f>=st.last)drawCelExplosion(c,impact.x,impact.y,f-st.last,{size:1.05,pink:true});
  else if(f>st.last+17)smoke(c,impact.x,impact.y,(f-st.last-17)/100,.8);
 }
 if(event.hit&&event.barrierAbsorbed>0&&hitAge<18){ring(c,impact.x,impact.y,70,125,'#a2d9ff99',4);ring(c,impact.x,impact.y,78,133,'#72bfff44',2);}
 if(event.hit&&event.shieldDefense&&hitAge<15)impactCel(c,impact.x-dir*34,impact.y,hitAge,'#d9e6ff',.64,34);
 if(sockets){for(const key of new Set(['muzzle','head','chest','hand','abdomen',s.socket,...(s.sockets||[])].filter(Boolean))){const p=socket(key);c.fillStyle='#fb0';c.fillRect(p.x-3,p.y-3,6,6);c.font='12px monospace';c.fillText(key,p.x+6,p.y);}}
 c.restore();
 if(s.kind==='getterbeam'&&f>s.fire-38&&f<st.last+22){const a=ease((f-s.fire+38)/38)*(1-ease((f-st.last-4)/18));c.save();c.globalCompositeOperation='screen';c.globalAlpha=a*.24;c.fillStyle='#f000a8';c.fillRect(0,0,W,614);const g=c.createLinearGradient(ally?W:0,0,ally?0:W,0);g.addColorStop(0,'#ff1bdd00');g.addColorStop(1,'#ff1bdd');c.fillStyle=g;c.globalAlpha=a*.19;c.fillRect(0,0,W,614);c.restore();}
 const damageX=C(((event.hit?impact.x:dx)-cam.x)*cam.zoom+640,130,1150),damageY=C(((event.hit?impact.y:dy-ds*.47)-ds*.35-cam.y)*cam.zoom+307,185,530);
 drawDamage(c,event,f,s,damageX,damageY);c.restore();
 const cutinVisible=drawCutin(c,event,f,s);
 const hp=event.defenderHpBefore+(event.defenderHpAfter-event.defenderHpBefore)*st.damageProgress;
 const hudVisible=!cutinVisible&&!(s.kind==='getterbeam'&&f>=104&&f<st.first)&&(f<45||f>=st.first);
 if(hudVisible){
  const left=ally?event.defender:event.attacker,right=ally?event.attacker:event.defender;
  const attackEn=f>=s.fire?(event.attackerEnAfter??event.attacker.en):event.attacker.en;
  const attackLabel=stageLabel||'ATTACK',reactionLabel=stageLabel==='RETURN ATTACK'?'ATTACK':event.isSupport?'':event.reaction==='defend'?'DEFEND':event.reaction==='evade'?'EVADE':'RETURN ATTACK';
  hudPanel(c,left,ally?hp:left.hp,ally?left.en:attackEn,0,18,false,ally?reactionLabel:attackLabel);
  hudPanel(c,right,ally?right.hp:hp,ally?attackEn:right.en,862,18,true,ally?attackLabel:reactionLabel);
 }
 dialogue(c,event,s,f,stageLabel);
 c.restore();return {...st,viewport:{x:ox,y:oy,width:W*scale,height:H*scale},hp,hudVisible,cutinVisible,camera:cam,positions,actorsVisible:{attacker:attackerVisible,defender:targetAlpha>0},actorFrame:getMechFrameInfo(event.attacker.kind,actorOpts)};
}
