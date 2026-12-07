import * as THREE from './vendor/three.module.js';
import {PAL_SPECIES,createPlayer,createPal,animatePlayer,animatePal,createBuilding,createSphere} from './models.js';
import {createWorld,terrainHeight,isInland} from './world.js';
import {SAVE_KEY,RESOURCE_NAMES,BUILDINGS,CRAFTS,QUESTS,freshState,loadState,canAfford,spend,captureChance,xpNeeded,addXP,questValue} from './game-data.js';

const $=id=>document.getElementById(id);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const species=id=>PAL_SPECIES.find(s=>s.id===id)||PAL_SPECIES[0];
const hex=n=>'#'+Number(n).toString(16).padStart(6,'0');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let state=loadState(localStorage), started=false, paused=false, modalType=null, resetting=false;
let simTime=0,gameSpeed=1,lastTime=0,uiTime=0,saveTime=0,frameCount=0,fpsTime=0,daylight=-1;
let yaw=0,pitch=.49,cameraDistance=11.8,slot=state.slot,attackTimer=0,attackPose=0,dodgeTimer=0,jumpY=0,velocityY=0,invulnerable=0;
let moveSpeed=0,currentTarget=null,nearestResource=null,nearestBuilding=null,buildType=null,buildGhost=null,buildRotation=0,buildValid=false,capture=null;
let audioContext=null,toastId=0,announcementTimer=null,lastActionHint='';
const keys=new Set(),stick={x:0,y:0},cheats={god:false,capture:false,resources:false,hits:false};
const wild=[],owned=new Map(),effects=[],projectiles=[],floaters=[];
const coarse=matchMedia('(pointer:coarse)').matches;

const scene=new THREE.Scene();
scene.background=new THREE.Color(0x9adbe6);
scene.fog=new THREE.Fog(0xaddfe5,70,185);
const camera=new THREE.PerspectiveCamera(54,1,.1,330);
let renderer;
try{
  renderer=new THREE.WebGLRenderer({antialias:!coarse,powerPreference:'high-performance'});
}catch(error){
  $('loading').innerHTML='<div><h2>3D 화면을 시작할 수 없어요</h2><p>WebGL을 지원하는 최신 Chrome 또는 Safari에서 열어 주세요.</p><button onclick="location.reload()">다시 시도</button></div>';
  throw error;
}
renderer.setPixelRatio(Math.min(devicePixelRatio,coarse?1.4:1.75));
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.18;
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.domElement.setAttribute('aria-label','바람의 군도 3D 게임 화면');
renderer.domElement.setAttribute('tabindex','0');
$('viewport').appendChild(renderer.domElement);
const ambient=new THREE.HemisphereLight(0xc6f1ff,0x59713c,2.5);scene.add(ambient);
const sunlight=new THREE.DirectionalLight(0xffedcd,3.1);sunlight.position.set(-22,45,26);sunlight.castShadow=true;
sunlight.shadow.mapSize.set(coarse?1024:2048,coarse?1024:2048);
Object.assign(sunlight.shadow.camera,{left:-33,right:33,top:33,bottom:-33,near:1,far:120});
sunlight.shadow.bias=-.0008;sunlight.shadow.normalBias=.035;scene.add(sunlight,sunlight.target);
const world=createWorld(scene);
const player=createPlayer();scene.add(player);
if(!isInland(state.player.x,state.player.z,3)){state.player.x=0;state.player.z=12;}
player.position.set(state.player.x,terrainHeight(state.player.x,state.player.z),state.player.z);player.rotation.y=Math.PI;
let playerFacing=Math.PI;

const labelLayer=document.createElement('div');labelLayer.id='world-labels';$('game-stage').append(labelLayer);
const targetRing=new THREE.Mesh(new THREE.RingGeometry(.85,1.0,48),new THREE.MeshBasicMaterial({color:0xffd485,transparent:true,opacity:.8,side:THREE.DoubleSide,depthWrite:false}));
targetRing.rotation.x=-Math.PI/2;targetRing.visible=false;scene.add(targetRing);
const baseRing=new THREE.Mesh(new THREE.RingGeometry(13.95,14,100),new THREE.MeshBasicMaterial({color:0x70f7e2,transparent:true,opacity:.28,side:THREE.DoubleSide,depthWrite:false}));
baseRing.rotation.x=-Math.PI/2;scene.add(baseRing);

function makePal(id,x,z,boss=false){
  const s=species(id),mesh=createPal(id,{boss});mesh.position.set(x,terrainHeight(x,z),z);scene.add(mesh);
  const hp=boss?520:(s.hp||70);
  const e={id:crypto.randomUUID(),species:id,mesh,baseScale:mesh.scale.clone(),x,z,homeX:x,homeZ:z,hp,maxHp:hp,boss,level:boss?12:1+Math.floor(Math.random()*4),phase:Math.random()*10,angle:Math.random()*Math.PI*2,decision:0,aggro:0,attackCooldown:0,hitFlash:0,dead:false,respawnAt:0,capturing:false,speed:0};
  wild.push(e);return e;
}
const spawnList=[['wool',-4,5],['wool',5,1],['sprout',-10,11],['fox',10,-5],['water',-20,16],['wool',2,-14],['sprout',-15,-10],['fox',20,-12],['water',-28,-10],['sprout',11,25],['wool',-5,30],['fox',-26,-25],['water',26,16],['sprout',16,-27],['wool',-17,25],['fox',34,-4],['water',-37,5],['sprout',-4,-34]];
spawnList.forEach(([id,x,z])=>makePal(id,x,z));
makePal('dragon',world.bossPosition.x,world.bossPosition.z,true);
state.buildings.forEach(b=>instantiateBuilding(b));
state.pals.forEach(p=>instantiateOwned(p));

function instantiateBuilding(b){
  const mesh=createBuilding(b.type);mesh.position.set(b.x,terrainHeight(b.x,b.z),b.z);mesh.rotation.y=b.rotation||0;scene.add(mesh);b._mesh=mesh;b._work=0;
}
function instantiateOwned(p){
  if(p.role==='box')return;
  const mesh=createPal(p.species);const base=getBase();const x=p.role==='work'?base.x+3+Math.random()*3:player.position.x+2;const z=p.role==='work'?base.z+3:player.position.z+2;
  mesh.position.set(x,terrainHeight(x,z),z);mesh.scale.multiplyScalar(p.species==='dragon'?.66:1);scene.add(mesh);
  owned.set(p.id,{record:p,mesh,phase:Math.random()*10,attackCooldown:0,speed:0,workTimer:0});
}
function getBase(){return state.buildings.find(b=>b.type==='palbox')||world.basePosition;}
function save(){
  if(resetting)return;
  state.player.x=player.position.x;state.player.z=player.position.z;state.slot=slot;
  try{localStorage.setItem(SAVE_KEY,JSON.stringify(state,(k,v)=>k.startsWith('_')?undefined:v));$('save-status')?.classList.add('saved');}catch{toast('저장 공간을 사용할 수 없습니다. 현재 플레이는 계속됩니다.','warning');}
}
function toast(message,type='normal'){
  const el=document.createElement('div');el.className='game-toast '+type;el.textContent=message;el.dataset.toast=String(++toastId);$('toast-area').append(el);
  while($('toast-area').children.length>3)$('toast-area').firstElementChild.remove();
  setTimeout(()=>el.remove(),3500);
}
function announce(title,subtitle=''){
  clearTimeout(announcementTimer);$('announcement').innerHTML=`<strong>${esc(title)}</strong><span>${esc(subtitle)}</span>`;$('announcement').hidden=false;
  announcementTimer=setTimeout(()=>$('announcement').hidden=true,3200);
}
function sound(kind){
  if(!state.options.sound||!started)return;
  try{
    audioContext??=new (window.AudioContext||window.webkitAudioContext)();if(audioContext.state==='suspended')audioContext.resume();
    const notes={shoot:[220,110],hit:[130,55],gather:[440,660],capture:[440,660,880,1320],fail:[250,160],build:[330,440,660],jump:[180,300],click:[660],hurt:[90,65]};
    (notes[kind]||notes.click).forEach((f,i)=>{
      const o=audioContext.createOscillator(),g=audioContext.createGain(),start=audioContext.currentTime+i*.075;
      o.type=kind==='hit'||kind==='hurt'?'triangle':'sine';o.frequency.setValueAtTime(f,start);o.frequency.exponentialRampToValueAtTime(f*.75,start+.15);
      g.gain.setValueAtTime(.0001,start);g.gain.exponentialRampToValueAtTime(.065,start+.01);g.gain.exponentialRampToValueAtTime(.0001,start+.18);o.connect(g);g.connect(audioContext.destination);o.start(start);o.stop(start+.2);
    });
  }catch{}
}
function gainXP(amount){if(addXP(state,amount)){state.player.hp=100;announce(`LEVEL ${state.player.level}`,'탐험가 레벨 상승 · 체력 회복');sound('capture');}}
function costText(cost){return Object.entries(cost).map(([k,v])=>`${RESOURCE_NAMES[k]} ${v}`).join(' · ');}
function hasBase(){return state.buildings.some(b=>b.type==='palbox');}
function canAct(){return started&&!paused&&!capture;}
function faceAngle(a,b,t){let d=(b-a+Math.PI*3)%(Math.PI*2)-Math.PI;return a+d*t;}

const particleGeo=new THREE.IcosahedronGeometry(.09,0),particleMats=new Map();
const projectileGeo=new THREE.CapsuleGeometry(.055,.65,3,5),projectileMats=new Map();
function particles(pos,color=0xffd998,count=12,power=3){
  if(!particleMats.has(color))particleMats.set(color,new THREE.MeshBasicMaterial({color}));
  for(let i=0;i<count;i++){
    const mesh=new THREE.Mesh(particleGeo,particleMats.get(color));mesh.position.copy(pos);scene.add(mesh);
    effects.push({mesh,v:new THREE.Vector3((Math.random()-.5)*power,Math.random()*power+1,(Math.random()-.5)*power),age:0,life:.45+Math.random()*.5});
  }
}
function floatingText(text,pos,color='#fff'){
  const el=document.createElement('span');el.className='float-text';el.textContent=text;el.style.color=color;labelLayer.append(el);floaters.push({el,pos:pos.clone(),age:0,life:1});
}
function addProjectile(start,end,color,onHit,duration=.24,sphere=false){
  if(!projectileMats.has(color))projectileMats.set(color,new THREE.MeshBasicMaterial({color}));
  let mesh=sphere?createSphere():new THREE.Mesh(projectileGeo,projectileMats.get(color));
  if(!sphere)mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3().subVectors(end,start).normalize());
  mesh.position.copy(start);scene.add(mesh);projectiles.push({mesh,start:start.clone(),end:end.clone(),age:0,duration,onHit,sphere});return mesh;
}
function updateEffects(dt){
  for(let i=effects.length-1;i>=0;i--){let e=effects[i];e.age+=dt;e.mesh.position.addScaledVector(e.v,dt);e.v.y-=5*dt;e.mesh.scale.setScalar(Math.max(0,1-e.age/e.life));if(e.age>=e.life){scene.remove(e.mesh);effects.splice(i,1);}}
  for(let i=projectiles.length-1;i>=0;i--){const p=projectiles[i];p.age+=dt;const t=Math.min(1,p.age/p.duration);p.mesh.position.lerpVectors(p.start,p.end,t);if(p.sphere)p.mesh.position.y+=Math.sin(t*Math.PI)*1.8;if(t>=1){scene.remove(p.mesh);projectiles.splice(i,1);p.onHit?.();}}
  for(let i=floaters.length-1;i>=0;i--){const f=floaters[i];f.age+=dt;f.pos.y+=dt*.7;const v=projectScreen(f.pos);f.el.style.transform=`translate(${v.x}px,${v.y}px)`;f.el.style.opacity=String(1-f.age/f.life);if(f.age>f.life){f.el.remove();floaters.splice(i,1);}}
}
function projectScreen(pos){const v=pos.clone().project(camera);return {x:(v.x*.5+.5)*$('viewport').clientWidth,y:(-v.y*.5+.5)*$('viewport').clientHeight,visible:v.z<1&&v.z>-1};}
function findTarget(range=24){
  let best=null,score=Infinity;
  const fx=-Math.sin(yaw),fz=-Math.cos(yaw);
  for(const e of wild){if(e.dead||e.capturing)continue;const dx=e.x-player.position.x,dz=e.z-player.position.z,d=Math.hypot(dx,dz);if(d>range)continue;
    const dot=(dx*fx+dz*fz)/Math.max(.01,d);if(dot<.35&&d>3.3)continue;
    const s=d*.65+(1-dot)*11;if(s<score){score=s;best=e;}
  }return best;
}
function damagePal(e,amount,fromPal=false){
  if(e.dead||e.capturing)return;e.hp=Math.max(0,e.hp-amount);e.aggro=15;e.hitFlash=.16;e.mesh.scale.copy(e.baseScale).multiplyScalar(1.06);
  floatingText(String(Math.round(amount)),e.mesh.position.clone().add(new THREE.Vector3(0,e.boss?3.8:1.8,0)),fromPal?'#84f0d6':'#fff1bb');
  particles(e.mesh.position.clone().add(new THREE.Vector3(0,.8,0)),fromPal?0x65e6c0:0xffe4a3,8);sound('hit');
  if(e.hp<=0){
    e.dead=true;e.respawnAt=simTime+(e.boss?150:50);e.mesh.visible=false;state.inventory.berry+=e.boss?8:2;state.inventory.crystal+=e.boss?12:1;gainXP(e.boss?180:20);
    if(e.boss){state.stats.boss++;announce('유적의 수호자를 쓰러뜨렸습니다','팰 광석 +12 · 경험치 +180');checkQuests();}else toast(`${species(e.species).name} 제압 · 열매 +2 · 광석 +1`);
  }
}
function hurt(amount){
  if(cheats.god||invulnerable>0||!started||paused)return;
  state.player.hp=Math.max(0,state.player.hp-amount);invulnerable=.45;sound('hurt');$('game-stage').classList.remove('hurt');void $('game-stage').offsetWidth;$('game-stage').classList.add('hurt');
  if(state.player.hp<=0){
    const b=getBase();player.position.set(b.x,terrainHeight(b.x,b.z),b.z+3);state.player.hp=100;state.player.food=Math.max(40,state.player.food);invulnerable=3;wild.forEach(e=>e.aggro=0);announce('거점에서 다시 눈을 떴습니다','소지품과 포획한 팰은 유지됩니다');
  }
}
function attack(){
  if(!canAct()||attackTimer>0)return;
  if(buildType){placeBuilding();return;}if(slot===3){throwSphere();return;}if(slot===4){eat();return;}
  if(slot===1||slot===2){if(nearResource(3.3)){gather();return;}}
  attackTimer=slot===0?.46:.58;attackPose=.32;
  const e=findTarget(slot===0?28:3.6);
  if(slot===0){
    if(state.inventory.arrow<=0&&!cheats.resources){toast('화살이 없습니다. 작업대에서 제작하세요.','warning');return;}
    if(!cheats.resources)state.inventory.arrow--;
    const from=player.position.clone().add(new THREE.Vector3(0,1.35,0));const to=e?e.mesh.position.clone().add(new THREE.Vector3(0,e.boss?1.9:.8,0)):from.clone().add(new THREE.Vector3(-Math.sin(yaw)*24,0,-Math.cos(yaw)*24));
    playerFacing=Math.atan2(to.x-from.x,to.z-from.z);addProjectile(from,to,0xffe3a1,()=>{if(e)damagePal(e,18+state.player.level*2);});sound('shoot');
  }else if(e){playerFacing=Math.atan2(e.x-player.position.x,e.z-player.position.z);damagePal(e,24+state.player.level*2);}
  else sound('shoot');
}
function throwSphere(){
  if(!canAct()||attackTimer>0)return;if(buildType){placeBuilding();return;}
  const e=findTarget(20);if(!e){toast('화면 앞의 팰에게 가까이 다가가세요.','warning');return;}
  if(state.pals.length>=60){toast('팰 보관함이 가득 찼습니다.','warning');return;}
  if(state.inventory.sphere<=0&&!cheats.resources){toast('스피어가 없습니다. 작업대에서 제작하세요.','warning');return;}
  if(!cheats.resources)state.inventory.sphere--;attackTimer=.8;attackPose=.3;e.capturing=true;
  const chance=captureChance(e.hp,e.maxHp,e.boss,state.player.level,cheats.capture);
  capture={e,age:0,phase:'throw',chance,success:Math.random()<chance,ball:null};
  const from=player.position.clone().add(new THREE.Vector3(0,1.3,0)),to=e.mesh.position.clone().add(new THREE.Vector3(0,.8,0));
  playerFacing=Math.atan2(e.x-player.position.x,e.z-player.position.z);
  addProjectile(from,to,0x48d9ff,()=>{
    if(!capture)return;capture.phase='shake';capture.age=0;e.mesh.visible=false;particles(to,0x65e7ff,24,5);capture.ball=createSphere();capture.ball.position.copy(to);capture.ball.scale.setScalar(1.5);scene.add(capture.ball);
  },.45,true);sound('shoot');
  $('capture-progress').hidden=false;$('capture-progress').innerHTML=`<span>포획 중</span><strong>${Math.round(chance*100)}%</strong><div class="capture-track"><i></i></div>`;
}
function updateCapture(dt){
  if(!capture)return;capture.age+=dt;
  if(capture.phase==='shake'){
    const c=capture;c.ball.rotation.z=Math.sin(c.age*15)*.25;c.ball.position.y=terrainHeight(c.e.x,c.e.z)+.7+Math.abs(Math.sin(c.age*4))*.25;
    const bar=$('capture-progress').querySelector('i');if(bar)bar.style.width=`${clamp(c.age/2.2*100,0,100)}%`;
    if(c.age>=2.2){
      scene.remove(c.ball);c.e.capturing=false;
      if(c.success){
        c.e.dead=true;c.e.respawnAt=simTime+80;c.e.mesh.visible=false;
        const p={id:crypto.randomUUID(),species:c.e.species,level:c.e.level,role:state.pals.some(p=>p.role==='follow')?'box':'follow'};state.pals.push(p);instantiateOwned(p);state.stats.captured++;if(c.e.boss)state.stats.boss++;
        gainXP(c.e.boss?220:45);announce(`${species(c.e.species).name} 포획 성공!`,p.role==='follow'?'새로운 동료가 당신을 따라옵니다':'도감에서 동료를 소환하거나 거점에 배치하세요');particles(c.ball.position,0x91fff2,35,6);sound('capture');checkQuests();save();
      }else{c.e.mesh.visible=true;c.e.aggro=8;toast('스피어에서 빠져나왔어요. 체력을 더 줄여 보세요.','warning');particles(c.ball.position,0xffc788,14);sound('fail');}
      capture=null;$('capture-progress').hidden=true;
    }
  }
}
function nearResource(range=3.4){let found=null,dmin=range;for(const r of world.resources){if(r.remaining<=0||!r.mesh.visible)continue;const d=dist(player.position,r);if(d<dmin){found=r;dmin=d;}}return found;}
function nearBuilding(range=4.2){let found=null,dmin=range;for(const b of state.buildings){const d=dist(player.position,b);if(d<dmin){found=b;dmin=d;}}return found;}
function gather(){
  if(!canAct()||attackTimer>0)return;const r=nearResource(3.5);if(!r){toast('나무·돌·열매 가까이에서 채집하세요.');return;}
  attackTimer=.46;attackPose=.35;playerFacing=Math.atan2(r.x-player.position.x,r.z-player.position.z);
  const bonus=(r.type==='wood'&&slot===1)||(['stone','crystal'].includes(r.type)&&slot===2);const damage=bonus?2:1;r.hp-=damage;
  const n=r.type==='berry'?3:bonus?3:2;state.inventory[r.type]=(state.inventory[r.type]||0)+n;state.stats.gathered++;gainXP(4);
  floatingText(`+${n} ${RESOURCE_NAMES[r.type]}`,r.mesh.position.clone().add(new THREE.Vector3(0,1.5,0)),'#caffad');particles(r.mesh.position.clone().add(new THREE.Vector3(0,1,0)),r.type==='wood'?0xdeb58c:r.type==='berry'?0xff8693:0xaed7e3,10);sound('gather');
  r.mesh.rotation.z=.08;setTimeout(()=>{r.mesh.rotation.z=0;},130);
  if(r.hp<=0){r.remaining=0;r.mesh.visible=false;r.respawnAt=simTime+55;}
  checkQuests();
}
function interact(){
  if(!canAct())return;if(buildType){placeBuilding();return;}
  if(nearResource(3.5)){gather();return;}
  const b=nearBuilding();
  if(b){if(b.type==='palbox')openModal('deck');else if(b.type==='workbench')openModal('craft');else if(b.type==='campfire'){state.player.hp=Math.min(100,state.player.hp+30);toast('따뜻한 불빛에 몸을 쉬었습니다. 체력 +30');}else openModal('base');return;}
  toast('채집할 자원이나 건설물 가까이 다가가세요.');
}
function eat(){
  if(!canAct())return;if(state.inventory.berry<=0&&!cheats.resources){toast('열매가 없습니다. 붉은 열매 덤불을 찾아보세요.','warning');return;}
  if(state.player.hp>=100&&state.player.food>=100){toast('체력과 포만감이 가득 찼습니다.');return;}
  if(!cheats.resources)state.inventory.berry--;state.player.food=Math.min(100,state.player.food+25);state.player.hp=Math.min(100,state.player.hp+15);sound('gather');toast('열매 먹기 · 체력 +15 · 포만감 +25');attackTimer=.5;
}
function jump(){if(!canAct()||jumpY>.02||state.player.stamina<10)return;velocityY=7.2;state.player.stamina-=8;sound('jump');}
function dodge(){if(!canAct()||dodgeTimer>0||state.player.stamina<22)return;dodgeTimer=.42;invulnerable=.6;state.player.stamina-=22;particles(player.position,0xffffff,5,1);}
function toggleCompanion(){
  if(!started||paused)return;const f=state.pals.find(p=>p.role==='follow');if(f){setRole(f.id,'box');toast('동료를 팰박스로 돌려보냈습니다.');}else{const p=state.pals.find(p=>p.role==='box');if(p){setRole(p.id,'follow');toast(`${species(p.species).name} 소환`);}else toast('먼저 야생 팰을 포획하세요.');}
}
function setRole(id,role){
  const p=state.pals.find(p=>p.id===id);if(!p)return;
  if(role==='work'&&!hasBase()){toast('먼저 팰박스를 건설하세요.','warning');return;}
  if(role==='follow')state.pals.filter(x=>x.role==='follow'&&x.id!==id).forEach(x=>{x.role='box';const o=owned.get(x.id);if(o)scene.remove(o.mesh);owned.delete(x.id);});
  const old=owned.get(id);if(old)scene.remove(old.mesh);owned.delete(id);p.role=role;instantiateOwned(p);
  if(role==='work'){state.stats.assigned++;checkQuests();}sound('click');save();if(modalType==='deck'||modalType==='base')renderModal();
}

function chooseBuilding(type){
  const recipe=BUILDINGS[type];if(!recipe)return;
  if(state.buildings.filter(b=>b.type===type).length>=recipe.limit){toast(`${recipe.name}은 최대 ${recipe.limit}개까지 지을 수 있습니다.`,'warning');return;}
  if(!canAfford(state.inventory,recipe.cost,cheats.resources)){toast('건설 재료가 부족합니다.','warning');return;}
  if(type!=='palbox'&&!hasBase()){toast('거점의 중심인 팰박스를 먼저 건설하세요.','warning');return;}
  cancelBuild();buildType=type;buildRotation=0;buildGhost=createBuilding(type);buildGhost.traverse(o=>{if(o.isMesh){o.material=o.material.clone();o.material.transparent=true;o.material.opacity=.5;o.material.depthWrite=false;}});scene.add(buildGhost);closeModal();toast('설치 위치를 고르세요 · E / 클릭 설치 · R 회전 · Esc 취소');
}
function updateBuild(){
  if(!buildGhost)return;const x=Math.round((player.position.x-Math.sin(yaw)*5)*2)/2,z=Math.round((player.position.z-Math.cos(yaw)*5)*2)/2;
  buildGhost.position.set(x,terrainHeight(x,z),z);buildGhost.rotation.y=buildRotation;
  buildValid=isInland(x,z,4)&&state.buildings.every(b=>Math.hypot(b.x-x,b.z-z)>3.3)&&(!hasBase()||Math.hypot(getBase().x-x,getBase().z-z)<16)&&world.resources.every(r=>r.type==='berry'||r.remaining<=0||Math.hypot(r.x-x,r.z-z)>2.2);
  buildGhost.traverse(o=>{if(o.isMesh&&o.material.emissive)o.material.emissive.setHex(buildValid?0x265742:0xa5162b);});
}
function placeBuilding(){
  if(!buildType||!buildGhost)return;if(!buildValid){toast('거점 안의 비어 있는 평지에 설치하세요.','warning');return;}
  const type=buildType,recipe=BUILDINGS[type];if(!spend(state.inventory,recipe.cost,cheats.resources)){toast('재료가 부족합니다.','warning');cancelBuild();return;}
  const b={id:crypto.randomUUID(),type,x:buildGhost.position.x,z:buildGhost.position.z,rotation:buildRotation};state.buildings.push(b);instantiateBuilding(b);state.stats.built++;particles(b._mesh.position.clone().add(new THREE.Vector3(0,1,0)),0xacebd8,24,4);cancelBuild();sound('build');gainXP(20);toast(`${recipe.name} 건설 완료`);checkQuests();save();
}
function cancelBuild(){if(buildGhost){scene.remove(buildGhost);buildGhost.traverse(o=>{if(o.isMesh)o.material.dispose();});}buildGhost=null;buildType=null;}
function craft(type){
  const c=CRAFTS[type];if(!c)return;if(!state.buildings.some(b=>b.type==='workbench')){toast('작업대를 먼저 건설하세요.','warning');return;}
  if(!spend(state.inventory,c.cost,cheats.resources)){toast('제작 재료가 부족합니다.','warning');return;}
  for(const [k,n]of Object.entries(c.output))state.inventory[k]=(state.inventory[k]||0)+n;sound('build');toast(`${c.name} 제작 완료`);gainXP(5);save();renderModal();
}
function checkQuests(){
  for(const q of QUESTS){if(questValue(state,q)>=q.goal&&!state.questsClaimed.includes(q.id)){state.questsClaimed.push(q.id);gainXP(q.reward);toast(`목표 완료 · ${q.name} · EXP +${q.reward}`,'success');}}
}

function updatePlayer(dt){
  attackTimer=Math.max(0,attackTimer-dt);attackPose=Math.max(0,attackPose-dt);dodgeTimer=Math.max(0,dodgeTimer-dt);invulnerable=Math.max(0,invulnerable-dt);
  let x=(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0)+stick.x;
  let z=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0)-stick.y;
  let input=Math.hypot(x,z);if(input>1){x/=input;z/=input;}input=Math.min(input,1);
  const sprint=(keys.has('ShiftLeft')||keys.has('ShiftRight')||Math.hypot(stick.x,stick.y)>.88)&&state.player.stamina>5;
  const speed=dodgeTimer>0?12:sprint?7.2:4.3;moveSpeed=input*speed;
  let dx=Math.cos(yaw)*x-Math.sin(yaw)*z,dz=-Math.sin(yaw)*x-Math.cos(yaw)*z;
  if(dodgeTimer>0&&input<.1){dx=-Math.sin(yaw);dz=-Math.cos(yaw);input=1;moveSpeed=speed;}
  if(input>.03){
    const nx=player.position.x+dx*speed*dt,nz=player.position.z+dz*speed*dt;
    if(isInland(nx,nz,1.5)){
      const collision=state.buildings.some(b=>!['farm','campfire','stonepit'].includes(b.type)&&Math.hypot(b.x-nx,b.z-nz)<1.35);
      const treeHit=world.resources.some(r=>r.remaining>0&&r.type==='wood'&&Math.hypot(r.x-nx,r.z-nz)<.58);
      if(!collision&&!treeHit){player.position.x=nx;player.position.z=nz;}
    }
    playerFacing=Math.atan2(dx,dz);if(sprint&&dodgeTimer<=0)state.player.stamina=Math.max(0,state.player.stamina-dt*13);
  }
  if(!sprint||input<.03)state.player.stamina=Math.min(100,state.player.stamina+dt*21);
  if(cheats.god){state.player.hp=100;state.player.stamina=100;state.player.food=100;}
  if(jumpY>0||velocityY>0){velocityY-=18*dt;jumpY=Math.max(0,jumpY+velocityY*dt);if(jumpY===0)velocityY=0;}
  player.position.y=terrainHeight(player.position.x,player.position.z)+jumpY;
  player.rotation.y=faceAngle(player.rotation.y,playerFacing,Math.min(1,dt*13));
  animatePlayer(player,simTime,moveSpeed,attackPose>0);if(dodgeTimer>0)player.rotation.x=-Math.sin(dodgeTimer/.42*Math.PI)*.8;else player.rotation.x=0;
  state.player.food=Math.max(0,state.player.food-dt*.075);if(state.player.food<=0)state.player.hp=Math.max(1,state.player.hp-dt*.4);
  if(state.buildings.some(b=>b.type==='campfire'&&dist(player.position,b)<5))state.player.hp=Math.min(100,state.player.hp+dt*3);
  if(state.player.food>65&&state.player.hp<100&&!wild.some(e=>e.aggro>0&&!e.dead&&dist(e,player.position)<10))state.player.hp=Math.min(100,state.player.hp+dt*.8);
}
function updateWild(dt){
  for(const e of wild){
    if(e.dead){if(simTime>e.respawnAt){e.dead=false;e.hp=e.maxHp;e.x=e.homeX;e.z=e.homeZ;e.mesh.visible=true;e.aggro=0;e.mesh.scale.copy(e.baseScale);}else continue;}
    if(e.capturing)continue;
    e.attackCooldown=Math.max(0,e.attackCooldown-dt);e.aggro=Math.max(0,e.aggro-dt);e.decision-=dt;
    if(e.hitFlash>0){e.hitFlash-=dt;if(e.hitFlash<=0)e.mesh.scale.copy(e.baseScale);}
    const d=dist(e,player.position);let moving=false,speed=0;
    if(e.boss&&d<15&&started)e.aggro=5;
    if(e.aggro>0&&started){
      const dx=player.position.x-e.x,dz=player.position.z-e.z;e.angle=Math.atan2(dx,dz);
      if(d>(e.boss?7:1.9)){speed=e.boss?2.2:(e.species==='wool'?2.5:3.3);moving=true;}
      else if(e.attackCooldown<=0){
        e.attackCooldown=e.boss?2.4:1.8;
        if(e.boss){
          const start=e.mesh.position.clone().add(new THREE.Vector3(0,2,0)),end=player.position.clone().add(new THREE.Vector3(0,.8,0));
          addProjectile(start,end,0x9a79ff,()=>{particles(end,0xb494ff,15,4);if(Math.hypot(player.position.x-end.x,player.position.z-end.z)<2.3&&jumpY<1.2)hurt(22);},.7);
        }else{if(jumpY<1.1)hurt(5+e.level);e.mesh.position.y+=.2;}
      }
      if(d>28)e.aggro=0;
    }else{
      if(e.decision<=0){e.decision=2+Math.random()*4;e.angle+=Math.random()*2-1;e.wander=Math.random()>.35;}
      if(Math.hypot(e.x-e.homeX,e.z-e.homeZ)>8)e.angle=Math.atan2(e.homeX-e.x,e.homeZ-e.z);
      moving=e.wander;speed=e.boss?.55:.6;
    }
    if(moving){const nx=e.x+Math.sin(e.angle)*speed*dt,nz=e.z+Math.cos(e.angle)*speed*dt;if(isInland(nx,nz,3)){e.x=nx;e.z=nz;}else e.angle+=Math.PI;}
    e.speed=moving?speed:0;e.mesh.position.set(e.x,terrainHeight(e.x,e.z),e.z);e.mesh.rotation.y=faceAngle(e.mesh.rotation.y,e.angle,Math.min(1,dt*5));animatePal(e.mesh,simTime+e.phase,e.speed,e.aggro>0&&e.attackCooldown>1.5);
  }
}
function updateOwned(dt){
  const base=getBase();
  for(const o of owned.values()){
    const p=o.record;o.attackCooldown=Math.max(0,o.attackCooldown-dt);let targetX,targetZ,moving=false,attacking=false;
    if(p.role==='follow'){
      let enemy=wild.find(e=>!e.dead&&!e.capturing&&e.aggro>0&&dist(e,player.position)<16);
      if(enemy){targetX=enemy.x;targetZ=enemy.z;const d=Math.hypot(o.mesh.position.x-targetX,o.mesh.position.z-targetZ);
        if(d<6&&o.attackCooldown<=0){o.attackCooldown=1.6;attacking=true;const from=o.mesh.position.clone().add(new THREE.Vector3(0,1,0)),end=enemy.mesh.position.clone().add(new THREE.Vector3(0,1,0));addProjectile(from,end,species(p.species).color,()=>damagePal(enemy,10+p.level*2,true),.4);}
        if(d<3){targetX=o.mesh.position.x;targetZ=o.mesh.position.z;}
      }else{targetX=player.position.x+Math.cos(yaw)*1.7+Math.sin(yaw)*1.8;targetZ=player.position.z-Math.sin(yaw)*1.7+Math.cos(yaw)*1.8;}
      if(Math.hypot(o.mesh.position.x-player.position.x,o.mesh.position.z-player.position.z)>30)o.mesh.position.set(player.position.x+2,player.position.y,player.position.z+2);
    }else{
      const stations=state.buildings.filter(b=>['farm','lumber','stonepit'].includes(b.type));const index=state.pals.filter(p=>p.role==='work').findIndex(p=>p.id===o.record.id);
      const station=stations.length?stations[index%stations.length]:null;
      targetX=station?station.x+1.5:base.x+4+Math.sin(o.phase)*2;targetZ=station?station.z+1:base.z+Math.cos(o.phase)*4;
      o.workTimer+=dt;if(o.workTimer>=12){o.workTimer=0;
        const type=station?.type==='lumber'?'wood':station?.type==='stonepit'?'stone':'berry';const n=p.species==='sprout'&&type==='berry'?5:3;
        state.inventory[type]+=n;if(station?.type==='stonepit')state.inventory.crystal++;floatingText(`+${n} ${RESOURCE_NAMES[type]}`,o.mesh.position.clone().add(new THREE.Vector3(0,2,0)),'#86f6c4');
      }
      attacking=Math.hypot(o.mesh.position.x-targetX,o.mesh.position.z-targetZ)<2;
    }
    const dx=targetX-o.mesh.position.x,dz=targetZ-o.mesh.position.z,d=Math.hypot(dx,dz);moving=d>.8;
    if(moving){const speed=p.role==='follow'?Math.min(7,2+d):2.5;const step=Math.min(d,speed*dt);o.mesh.position.x+=dx/d*step;o.mesh.position.z+=dz/d*step;o.mesh.rotation.y=faceAngle(o.mesh.rotation.y,Math.atan2(dx,dz),Math.min(1,dt*8));o.speed=speed;}else o.speed=0;
    o.mesh.position.y=terrainHeight(o.mesh.position.x,o.mesh.position.z);animatePal(o.mesh,simTime+o.phase,o.speed,attacking);
  }
}
function updateCamera(dt,instant=false){
  const wanted=new THREE.Vector3(player.position.x+Math.sin(yaw)*Math.cos(pitch)*cameraDistance,terrainHeight(player.position.x,player.position.z)+1.7+Math.sin(pitch)*cameraDistance,player.position.z+Math.cos(yaw)*Math.cos(pitch)*cameraDistance);
  wanted.y=Math.max(wanted.y,terrainHeight(wanted.x,wanted.z)+1.5);camera.position.lerp(wanted,instant?1:1-Math.exp(-dt*14));
  camera.lookAt(player.position.x-Math.sin(yaw)*2,player.position.y+1.3,player.position.z-Math.cos(yaw)*2);
  sunlight.position.set(player.position.x-22,45,player.position.z+26);sunlight.target.position.set(player.position.x,0,player.position.z);
}

function updateUI(){
  $('hp-bar').style.width=`${state.player.hp}%`;$('hp-label').textContent=`${Math.ceil(state.player.hp)} / 100`;
  $('stamina-bar').style.width=`${state.player.stamina}%`;$('food-bar').style.width=`${state.player.food}%`;$('level-label').textContent=`LV. ${state.player.level}`;$('exp-bar').style.width=`${state.player.xp/xpNeeded(state.player.level)*100}%`;
  const counts=[state.inventory.arrow,null,null,state.inventory.sphere,state.inventory.berry];document.querySelectorAll('[data-slot]').forEach(el=>{const s=+el.dataset.slot;el.classList.toggle('active',s===slot);el.classList.toggle('selected',s===slot);const n=el.querySelector('[data-count]');if(n)n.textContent=counts[s]??'∞';});
  const f=state.pals.find(p=>p.role==='follow');$('companion-name').textContent=f?species(f.species).name:'함께할 팰을 찾아보세요';$('companion-state').textContent=f?`LV. ${f.level} · ${wild.some(e=>e.aggro>0&&!e.dead)?'전투 지원':'따라오는 중'} · T 회수`:'Q 포획 · T 동료 소환';
  currentTarget=findTarget(24);nearestResource=nearResource(3.5);
  const target=started&&!paused&&!buildType?currentTarget:null;
  $('target-card').hidden=!target;targetRing.visible=!!target;
  if(target){$('target-name').textContent=species(target.species).name;$('target-level').textContent=`${target.boss?'ALPHA · ':''}LV. ${target.level}`;$('target-health').style.width=`${target.hp/target.maxHp*100}%`;$('target-chance').textContent=`포획 ${Math.round(captureChance(target.hp,target.maxHp,target.boss,state.player.level,cheats.capture)*100)}% · ${Math.round(dist(target,player.position))}m`;targetRing.position.set(target.x,terrainHeight(target.x,target.z)+.06,target.z);targetRing.scale.setScalar(target.boss?2:1);}
  let hint='';
  if(started&&!paused){
    if(buildType)hint=`${BUILDINGS[buildType].name} · ${buildValid?'E / 클릭 설치':'설치할 공간이 필요합니다'} · R 회전 · Esc 취소`;
    else if(nearestResource)hint=`E 채집 · ${RESOURCE_NAMES[nearestResource.type]}`;
    else{const b=nearBuilding();if(b)hint=`E ${BUILDINGS[b.type].name}`;else if(target)hint=`${coarse?'공격으로 약화시킨 후 포획':'마우스 공격 · Q 포획'}`;}
  }
  if(hint!==lastActionHint){$('interact-hint').textContent=hint;$('interact-hint').hidden=!hint;lastActionHint=hint;}
  const hour=Math.floor(state.worldTime*24),minute=Math.floor(state.worldTime*24%1*60);$('time-label').textContent=`${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')}`;$('day-label').textContent=`DAY ${String(state.day).padStart(2,'0')}`;$('coords').textContent=`${Math.round(player.position.x)}, ${Math.round(-player.position.z)}`;
  const headings=['N','NE','E','SE','S','SW','W','NW'];const heading=(((-yaw/(Math.PI*2)*360)%360)+360)%360;$('compass').innerHTML=`<span>${headings[(Math.round(heading/45)+7)%8]}</span><b>${headings[Math.round(heading/45)%8]}</b><span>${headings[(Math.round(heading/45)+1)%8]}</span>`;
  $('quest-list').innerHTML=QUESTS.map(q=>{const v=Math.min(q.goal,questValue(state,q));return `<li class="${v>=q.goal?'complete':''}"><span class="quest-check">${v>=q.goal?'✓':''}</span><span>${q.name}<small>${q.hint}</small></span><b>${v}/${q.goal}</b></li>`;}).join('');
  $('quest-title').textContent=`섬에서 첫날 · ${state.questsClaimed.length}/${QUESTS.length}`;
  $('entity-label').textContent=`팰 ${wild.filter(e=>!e.dead).length+owned.size} · ${renderer.info.render.calls} draws`;
  const base=getBase();baseRing.visible=hasBase();baseRing.position.set(base.x,terrainHeight(base.x,base.z)+.06,base.z);
  drawMinimap();
}
function drawMinimap(){
  const canvas=$('minimap'),ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;ctx.clearRect(0,0,w,h);ctx.save();ctx.beginPath();ctx.arc(w/2,h/2,w/2-2,0,Math.PI*2);ctx.clip();
  ctx.fillStyle='#2a7180';ctx.fillRect(0,0,w,h);ctx.translate(w/2,h/2);const scale=w/152;ctx.scale(scale,scale);
  ctx.beginPath();for(let i=0;i<=100;i++){const a=i/100*Math.PI*2;let r=0;for(let q=45;q<76;q+=1)if(isInland(Math.cos(a)*q,Math.sin(a)*q))r=q;const x=Math.cos(a)*r,z=Math.sin(a)*r;i?ctx.lineTo(x,z):ctx.moveTo(x,z);}ctx.closePath();ctx.fillStyle='#8eaa73';ctx.fill();ctx.strokeStyle='#d7cc9c';ctx.lineWidth=3;ctx.stroke();
  ctx.strokeStyle='#ffffff14';ctx.lineWidth=.5;for(let i=-60;i<=60;i+=20){ctx.beginPath();ctx.moveTo(i,-70);ctx.lineTo(i,70);ctx.moveTo(-70,i);ctx.lineTo(70,i);ctx.stroke();}
  wild.forEach(e=>{if(e.dead)return;ctx.fillStyle=e.boss?'#c995ff':'#e6e6bb';ctx.beginPath();ctx.arc(e.x,e.z,e.boss?3:1.4,0,Math.PI*2);ctx.fill();});
  state.buildings.forEach(b=>{ctx.fillStyle='#75fff0';ctx.fillRect(b.x-1.7,b.z-1.7,3.4,3.4);});
  ctx.translate(player.position.x,player.position.z);ctx.rotate(-yaw);ctx.fillStyle='#fff';ctx.shadowColor='#ffffff';ctx.shadowBlur=4;ctx.beginPath();ctx.moveTo(0,-4.5);ctx.lineTo(3.2,3);ctx.lineTo(0,1.5);ctx.lineTo(-3.2,3);ctx.closePath();ctx.fill();ctx.restore();
}

function startGame(){
  started=true;$('welcome').hidden=true;$('game-stage').classList.add('started');sound('click');renderer.domElement.focus({preventScroll:true});toast(state.pals.length?'모험을 이어갑니다.':'WASD 이동 · 우클릭 드래그로 둘러보기 · E 채집');
}
function setSlot(n){slot=n;sound('click');updateUI();}
function resize(){const w=$('viewport').clientWidth,h=$('viewport').clientHeight;if(!w||!h)return;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();}
new ResizeObserver(resize).observe($('viewport'));

// Mouse and touch use the same actions; the camera never requires pointer lock.
let cameraDrag=null,joystickPointer=null,joystickOrigin={x:0,y:0},heldAttack=false,heldGather=false;
const canvas=renderer.domElement;
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('pointerdown',e=>{
  if(!started||paused)return;canvas.focus({preventScroll:true});
  if(e.button===2||e.pointerType==='touch'){cameraDrag={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);}
  else if(e.button===0){heldAttack=true;attack();}
});
canvas.addEventListener('pointermove',e=>{if(cameraDrag?.id===e.pointerId){const dx=e.clientX-cameraDrag.x,dy=e.clientY-cameraDrag.y;yaw-=dx*.005*state.options.sensitivity;pitch=clamp(pitch+dy*.004*state.options.sensitivity,.15,1.15);cameraDrag.x=e.clientX;cameraDrag.y=e.clientY;}});
const releasePointer=e=>{if(cameraDrag?.id===e.pointerId)cameraDrag=null;heldAttack=false;};canvas.addEventListener('pointerup',releasePointer);canvas.addEventListener('pointercancel',releasePointer);
canvas.addEventListener('wheel',e=>{e.preventDefault();cameraDistance=clamp(cameraDistance+e.deltaY*.012,6,19);},{passive:false});
window.addEventListener('pointerup',()=>{heldAttack=false;heldGather=false;});
window.addEventListener('blur',()=>{keys.clear();heldAttack=false;heldGather=false;stick.x=0;stick.y=0;});
document.addEventListener('visibilitychange',()=>{if(document.hidden){keys.clear();heldAttack=false;save();}});
window.addEventListener('pagehide',save);
window.addEventListener('keydown',e=>{
  if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
  if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();
  if(e.code==='Escape'){if(modalType)closeModal();else if(buildType)cancelBuild();else if(started)openModal('settings');return;}
  if(!started){if(e.code==='Enter')startGame();return;}if(e.repeat)return;
  if(e.code==='KeyB'){openModal('build');return;}if(e.code==='Tab'||e.code==='KeyI'){e.preventDefault();openModal('bag');return;}if(e.code==='KeyP'){openModal('deck');return;}if(e.code==='KeyM'){openModal('map');return;}
  if(paused)return;keys.add(e.code);
  if(/^Digit[1-5]$/.test(e.code))setSlot(+e.code.slice(-1)-1);
  if(e.code==='KeyQ')throwSphere();if(e.code==='KeyE')interact();if(e.code==='Space')jump();if(e.code==='KeyC')dodge();if(e.code==='KeyT')toggleCompanion();if(e.code==='KeyR'&&buildType)buildRotation+=Math.PI/2;
});
window.addEventListener('keyup',e=>keys.delete(e.code));
const joystick=$('joystick');
joystick.addEventListener('pointerdown',e=>{e.preventDefault();joystickPointer=e.pointerId;joystick.setPointerCapture(e.pointerId);const r=joystick.getBoundingClientRect();joystickOrigin={x:r.left+r.width/2,y:r.top+r.height/2};moveJoystick(e);});
function moveJoystick(e){if(e.pointerId!==joystickPointer)return;const dx=e.clientX-joystickOrigin.x,dy=e.clientY-joystickOrigin.y,d=Math.hypot(dx,dy),max=joystick.clientWidth*.32;stick.x=dx/Math.max(max,d);stick.y=dy/Math.max(max,d);$('joystick-knob').style.transform=`translate(${stick.x*max}px,${stick.y*max}px)`;}
joystick.addEventListener('pointermove',moveJoystick);
function releaseJoystick(){joystickPointer=null;stick.x=0;stick.y=0;$('joystick-knob').style.transform='translate(0,0)';}
joystick.addEventListener('pointerup',releaseJoystick);joystick.addEventListener('pointercancel',releaseJoystick);
document.querySelectorAll('[data-action]').forEach(el=>{
  el.addEventListener('pointerdown',e=>{e.preventDefault();el.setPointerCapture(e.pointerId);const action=el.dataset.action;if(action==='attack'){heldAttack=true;attack();}if(action==='interact'){heldGather=true;interact();}if(action==='capture')throwSphere();if(action==='jump')jump();if(action==='dodge')dodge();if(action==='companion')toggleCompanion();});
  el.addEventListener('pointerup',()=>{heldAttack=false;heldGather=false;});el.addEventListener('pointercancel',()=>{heldAttack=false;heldGather=false;});
});
document.querySelectorAll('[data-slot]').forEach(el=>el.addEventListener('click',()=>setSlot(+el.dataset.slot)));
$('btn-start').onclick=startGame;$('btn-guide').onclick=()=>openModal('guide');
for(const [id,type]of [['btn-deck','deck'],['btn-build','build'],['btn-bag','bag'],['btn-settings','settings']])$(id).onclick=()=>openModal(type);
$('minimap').onclick=()=>openModal('map');$('modal-close').onclick=closeModal;document.querySelector('[data-close-modal]')?.addEventListener('click',closeModal);
$('btn-fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{toast('이 브라우저에서는 전체화면을 지원하지 않습니다.');}};
$('btn-quests').onclick=()=>{$('quest-panel').classList.toggle('collapsed');$('btn-quests').setAttribute('aria-expanded',String(!$('quest-panel').classList.contains('collapsed')));};
$('btn-dev').onclick=()=>{const c=$('dev-controls');c.hidden=!c.hidden;$('dev-panel').classList.toggle('expanded',!c.hidden);$('btn-dev').setAttribute('aria-expanded',String(!c.hidden));};
for(const [id,key]of [['cheat-god','god'],['cheat-capture','capture'],['cheat-resources','resources'],['debug-hits','hits']])$(id).onchange=e=>{cheats[key]=e.target.checked;if(key==='hits')toggleDebug(cheats.hits);toast(`${e.target.closest('label')?.textContent.trim()||key} ${e.target.checked?'ON':'OFF'}`);};
$('game-speed').onchange=e=>{gameSpeed=+e.target.value;};
document.querySelectorAll('[data-cheat]').forEach(el=>el.onclick=()=>runCheat(el.dataset.cheat));
$('btn-reset').onclick=()=>openModal('reset');

function runCheat(type){
  if(type==='resources'){for(const k of ['wood','stone','crystal','berry'])state.inventory[k]+=100;toast('재료 각 +100');}
  if(type==='spheres'){state.inventory.sphere+=50;state.inventory.arrow+=200;toast('스피어 +50 · 화살 +200');}
  if(type==='heal'){state.player.hp=state.player.stamina=state.player.food=100;toast('모든 생존 수치 회복');}
  if(type==='spawn'){makePal(PAL_SPECIES[Math.floor(Math.random()*4)].id,player.position.x-Math.sin(yaw)*6,player.position.z-Math.cos(yaw)*6);toast('야생 팰 소환');}
  if(type==='boss'){const b=world.bossPosition;player.position.set(b.x,terrainHeight(b.x,b.z+12),b.z+12);yaw=0;invulnerable=3;toast('수호룡 유적으로 이동');}
  if(type==='base'){const b=getBase();player.position.set(b.x,terrainHeight(b.x,b.z+4),b.z+4);yaw=0;invulnerable=3;toast('거점으로 이동');}
  updateUI();save();
}
let debugGroup=null;
function toggleDebug(show){
  if(debugGroup){scene.remove(debugGroup);debugGroup=null;}
  if(!show)return;debugGroup=new THREE.Group();scene.add(debugGroup);
  for(const e of wild){const helper=new THREE.Mesh(new THREE.SphereGeometry(e.boss?2.2:.8,8,6),new THREE.MeshBasicMaterial({color:0xffe981,wireframe:true,transparent:true,opacity:.65}));helper.userData.entity=e;debugGroup.add(helper);}
}

function palArt(id){
  const s=species(id),c=hex(s.color),ears=id==='wool'?'<ellipse cx="30" cy="41" rx="16" ry="9" fill="#bba58b"/><ellipse cx="90" cy="41" rx="16" ry="9" fill="#bba58b"/>':id==='sprout'?'<path d="M45 44Q16 4 38 8Q57 13 54 44M66 42Q64 2 87 5Q95 22 73 46" fill="#a9e995"/>':id==='fox'?'<path d="M27 53L22 10L54 39M68 40L98 10L93 57" fill="#e69444"/><path d="M30 34L29 20L45 38M78 38L91 20L89 37" fill="#ffe1b6"/>':id==='dragon'?'<path d="M28 52L19 14L48 38M70 38L100 14L93 55" fill="#b7d8eb"/>':'<path d="M46 37L53 14L62 31L77 21L76 40" fill="#8cdcf1"/>';
  return `<svg viewBox="0 0 120 110" role="img" aria-label="${esc(s.name)}"><ellipse cx="60" cy="98" rx="32" ry="5" fill="#000" opacity=".12"/>${ears}<ellipse cx="60" cy="65" rx="36" ry="34" fill="${c}"/><ellipse cx="60" cy="78" rx="26" ry="20" fill="#fff3d9"/><ellipse cx="45" cy="61" rx="4" ry="6" fill="#253344"/><ellipse cx="75" cy="61" rx="4" ry="6" fill="#253344"/><circle cx="46" cy="59" r="1.5" fill="#fff"/><circle cx="76" cy="59" r="1.5" fill="#fff"/><path d="M56 73Q60 79 64 73M52 83Q60 88 68 83" fill="none" stroke="#695c56" stroke-width="2.5" stroke-linecap="round"/><ellipse cx="33" cy="73" rx="6" ry="3" fill="#f68f96" opacity=".55"/><ellipse cx="87" cy="73" rx="6" ry="3" fill="#f68f96" opacity=".55"/></svg>`;
}
function openModal(type){modalType=type;paused=true;keys.clear();stick.x=stick.y=0;heldAttack=false;heldGather=false;$('modal').hidden=false;renderModal();$('modal-close').focus({preventScroll:true});}
function closeModal(){modalType=null;paused=false;$('modal').hidden=true;if(started)canvas.focus({preventScroll:true});}
function renderModal(){
  const titles={deck:'팰 도감',build:'거점 건설',bag:'탐험가의 가방',settings:'설정',guide:'모험 안내',craft:'작업대',base:'거점 관리',map:'바람의 군도',reset:'새로운 모험'};$('modal-title').textContent=titles[modalType]||'';
  let html='';
  if(modalType==='deck'){
    html=`<div class="modal-tabs"><button class="active" data-deck-tab="owned">내 팰 ${state.pals.length}</button><button data-deck-tab="all">전체 도감 5</button><span class="subtle">동료 1 · 작업 ${state.pals.filter(p=>p.role==='work').length}</span></div><div id="deck-cards" class="pal-grid">${ownedCards()}</div>`;
  }
  if(modalType==='build'){
    html=`<p class="modal-lead">팰박스를 중심으로 나만의 작은 거점을 만드세요.</p><div class="resource-strip">${['wood','stone','crystal'].map(k=>`<span>${RESOURCE_NAMES[k]} <b>${state.inventory[k]}</b></span>`).join('')}</div><div class="build-grid">${Object.entries(BUILDINGS).map(([id,b])=>`<button class="build-card" data-build="${id}" ${state.buildings.filter(x=>x.type===id).length>=b.limit?'disabled':''}><span class="building-symbol ${id}">${buildingIcon(id)}</span><strong>${b.name}</strong><p>${b.description}</p><small class="${canAfford(state.inventory,b.cost,cheats.resources)?'':'insufficient'}">${costText(b.cost)}</small></button>`).join('')}</div><p class="modal-footnote">선택 후 E 또는 클릭으로 설치 · R 회전 · Esc 취소</p>`;
  }
  if(modalType==='bag'||modalType==='craft'){
    html=`<div class="inventory-grid">${Object.entries(RESOURCE_NAMES).map(([k,name])=>`<div class="inventory-item"><span>${resourceIcon(k)}</span><strong>${name}</strong><b>${state.inventory[k]}</b></div>`).join('')}</div><h3>제작</h3><div class="craft-list">${Object.entries(CRAFTS).map(([id,c])=>`<div class="craft-row"><div><strong>${c.name}</strong><small>${costText(c.cost)}</small></div><button class="primary" data-craft="${id}" ${!canAfford(state.inventory,c.cost,cheats.resources)||!state.buildings.some(b=>b.type==='workbench')?'disabled':''}>제작</button></div>`).join('')}</div>${!state.buildings.some(b=>b.type==='workbench')?'<p class="modal-footnote">스피어·화살 제작에는 거점의 작업대가 필요합니다.</p>':''}<div class="modal-actions"><button data-eat>열매 먹기 · 체력 +15</button><button data-save>저장하기</button></div>`;
  }
  if(modalType==='base'){
    html=`<div class="modal-stat-row"><div><small>건설물</small><b>${state.buildings.length}</b></div><div><small>작업 중인 팰</small><b>${state.pals.filter(p=>p.role==='work').length}</b></div><div><small>생산 주기</small><b>12초</b></div></div><p class="modal-lead">팰을 배치하면 농장·벌목장·채석장에서 자동으로 자원을 모읍니다.</p><div class="pal-grid">${ownedCards()}</div><button class="primary" data-open="build">건설물 추가</button>`;
  }
  if(modalType==='settings'){
    html=`<div class="settings-list"><label><span>효과음</span><input id="setting-sound" type="checkbox" ${state.options.sound?'checked':''}></label><label><span>그래픽 품질</span><select id="setting-quality"><option value="low" ${state.options.quality==='low'?'selected':''}>가볍게</option><option value="balanced" ${state.options.quality==='balanced'?'selected':''}>균형</option><option value="high" ${state.options.quality==='high'?'selected':''}>높음</option></select></label><label><span>시점 감도</span><input id="setting-sensitivity" aria-label="시점 감도" type="range" min="0.4" max="2" step="0.1" value="${state.options.sensitivity}"></label></div><div class="modal-actions"><button data-open="guide">조작 안내</button><button data-save>지금 저장</button><button data-export>저장 내보내기</button></div><p class="modal-footnote">진행 상황은 이 브라우저에 자동 저장됩니다. 설정 창에서는 게임이 일시 정지됩니다.</p><div class="about-line">PALWORLD WEB · 바람의 군도<br><span>팰월드에서 영감을 받은 독자 모델 기반 싱글 플레이 프로토타입</span></div>`;
  }
  if(modalType==='guide'){
    html=`<p class="modal-lead">자원을 모으고, 팰과 친구가 되어 섬의 유적에 도전하세요.</p><div class="guide-grid">${[['W A S D','이동'],['Shift','달리기'],['Space','점프'],['C','회피'],['마우스 클릭','공격 / 도구 사용'],['우클릭 드래그','카메라 회전'],['휠','카메라 거리'],['Q','스피어 던지기'],['E','채집 / 상호작용'],['1–5','장비 변경'],['T','동료 소환 / 회수'],['B · Tab · P','건설 · 가방 · 도감']].map(([k,v])=>`<div><kbd>${k}</kbd><span>${v}</span></div>`).join('')}</div><div class="guide-note"><strong>모바일</strong><p>왼쪽 스틱으로 이동하고 빈 화면을 드래그해 둘러보세요. 오른쪽 버튼으로 공격·포획·채집합니다. 스틱을 끝까지 밀면 달립니다.</p></div><div class="guide-note"><strong>첫 번째 목표</strong><p>나무와 돌 곁에서 채집 → 팰을 공격해 체력 감소 → 스피어 포획 → 팰박스 건설 → 도감에서 작업 배치. 보라색 지도 표식은 수호룡입니다.</p></div>`;
  }
  if(modalType==='map'){
    html='<p class="modal-lead">초원에서 준비를 마친 뒤 북동쪽 수호자의 유적으로 향하세요.</p><canvas id="large-map" width="560" height="460" aria-label="섬 전체 지도"></canvas><div class="map-legend"><span>● 탐험가</span><span class="mint">■ 거점</span><span class="gold">● 야생 팰</span><span class="purple">● 수호룡</span></div>';
  }
  if(modalType==='reset')html='<p class="modal-lead">현재 브라우저의 진행 상황을 초기화하고 새로운 모험을 시작합니다.</p><div class="modal-actions"><button data-close>돌아가기</button><button class="danger" id="confirm-reset">초기화 후 시작</button></div>';
  $('modal-content').innerHTML=html;
  bindModal();if(modalType==='map')drawLargeMap();
}
function ownedCards(){
  if(!state.pals.length)return '<div class="empty-state"><div class="empty-orb"></div><h3>첫 만남을 기다리고 있어요</h3><p>야생 팰을 약화시킨 뒤 Q로 스피어를 던져 보세요.</p></div>';
  return state.pals.map(p=>{const s=species(p.species);return `<article class="pal-card"><div class="pal-portrait" style="--pal-color:${hex(s.color)}">${palArt(p.species)}<span class="pal-element">${s.element}</span></div><div class="pal-card-info"><small>LV. ${p.level} · ${p.role==='follow'?'동행 중':p.role==='work'?'작업 중':'보관 중'}</small><h3>${s.name}</h3><p>${s.work}</p><div class="pal-actions"><button data-role="follow" data-pal="${p.id}" class="${p.role==='follow'?'active':''}">동행</button><button data-role="work" data-pal="${p.id}" class="${p.role==='work'?'active':''}" ${!hasBase()?'disabled':''}>작업</button><button data-role="box" data-pal="${p.id}" class="${p.role==='box'?'active':''}">보관</button></div></div></article>`;}).join('');
}
function buildingIcon(id){const paths={palbox:'M8 8h16v18H8z M12 4h8v4 M12 13h8 M12 18h8 M13 26v3m6-3v3',workbench:'M4 12h24v5H4z M8 17v12m16-12v12 M9 8l7 4 8-8',campfire:'M6 27l20-5M6 22l20 5M16 3c5 9 9 12 5 17-2 4-9 4-11-1-3-6 4-9 6-16z',farm:'M4 25h24M8 20V9m8 11V5m8 15V9M8 13l-4-4m12 1l5-5m3 9l4-4',lumber:'M16 3L6 15h5l-7 8h10v7h4v-7h10l-7-8h5z',stonepit:'M4 25l4-15 12-6 9 17-8 7z M8 10l13 18m-1-24l1 24'};return `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[id]}"/></svg>`;}
function resourceIcon(k){return buildingIcon(k==='wood'?'lumber':k==='stone'||k==='crystal'?'stonepit':k==='berry'?'farm':k==='sphere'?'palbox':'workbench');}
function bindModal(){
  $('modal-content').querySelectorAll('[data-build]').forEach(el=>el.onclick=()=>chooseBuilding(el.dataset.build));
  $('modal-content').querySelectorAll('[data-role]').forEach(el=>el.onclick=()=>setRole(el.dataset.pal,el.dataset.role));
  $('modal-content').querySelectorAll('[data-craft]').forEach(el=>el.onclick=()=>craft(el.dataset.craft));
  $('modal-content').querySelectorAll('[data-open]').forEach(el=>el.onclick=()=>openModal(el.dataset.open));
  $('modal-content').querySelector('[data-close]')?.addEventListener('click',closeModal);
  $('modal-content').querySelector('[data-eat]')?.addEventListener('click',()=>{const prev=paused;paused=false;eat();paused=prev;renderModal();});
  $('modal-content').querySelectorAll('[data-save]').forEach(el=>el.onclick=()=>{save();toast('모험을 저장했습니다.','success');});
  $('modal-content').querySelector('[data-export]')?.addEventListener('click',()=>{save();const blob=new Blob([localStorage.getItem(SAVE_KEY)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='windrise-save.json';a.click();URL.revokeObjectURL(a.href);});
  $('confirm-reset')?.addEventListener('click',()=>{resetting=true;localStorage.removeItem(SAVE_KEY);location.reload();});
  $('setting-sound')?.addEventListener('change',e=>{state.options.sound=e.target.checked;save();});
  $('setting-quality')?.addEventListener('change',e=>{state.options.quality=e.target.value;applyQuality();save();});
  $('setting-sensitivity')?.addEventListener('input',e=>state.options.sensitivity=+e.target.value);
  $('modal-content').querySelectorAll('[data-deck-tab]').forEach(el=>el.onclick=()=>{document.querySelectorAll('[data-deck-tab]').forEach(b=>b.classList.toggle('active',b===el));$('deck-cards').innerHTML=el.dataset.deckTab==='owned'?ownedCards():PAL_SPECIES.map(s=>`<article class="pal-card"><div class="pal-portrait" style="--pal-color:${hex(s.color)}">${palArt(s.id)}<span class="pal-element">${s.element}</span></div><div class="pal-card-info"><small>${state.pals.some(p=>p.species===s.id)?'발견 완료':'미포획'}</small><h3>${s.name}</h3><p>${s.description}</p><small>특기 · ${s.work}</small></div></article>`).join('');$('deck-cards').querySelectorAll('[data-role]').forEach(b=>b.onclick=()=>setRole(b.dataset.pal,b.dataset.role));});
}
function drawLargeMap(){
  const c=$('large-map'),ctx=c.getContext('2d');ctx.fillStyle='#173e4b';ctx.fillRect(0,0,c.width,c.height);ctx.save();ctx.translate(280,230);ctx.scale(2.7,2.7);ctx.beginPath();
  for(let i=0;i<=140;i++){let a=i/140*Math.PI*2,r=50;for(let q=40;q<78;q++)if(isInland(Math.cos(a)*q,Math.sin(a)*q))r=q;const x=Math.cos(a)*r,z=Math.sin(a)*r;i?ctx.lineTo(x,z):ctx.moveTo(x,z);}ctx.closePath();ctx.fillStyle='#829d6a';ctx.fill();ctx.strokeStyle='#d1c29a';ctx.lineWidth=2;ctx.stroke();
  world.resources.forEach(r=>{ctx.fillStyle=r.type==='wood'?'#345d46':r.type==='crystal'?'#83dcec':'#c4c3a1';ctx.beginPath();ctx.arc(r.x,r.z,.8,0,7);ctx.fill();});
  wild.filter(e=>!e.dead).forEach(e=>{ctx.fillStyle=e.boss?'#d9a6ff':'#f5dc9b';ctx.beginPath();ctx.arc(e.x,e.z,e.boss?3:1.5,0,7);ctx.fill();});
  state.buildings.forEach(b=>{ctx.fillStyle='#72f4d4';ctx.fillRect(b.x-1.5,b.z-1.5,3,3);});ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(player.position.x,player.position.z,2.5,0,7);ctx.fill();ctx.restore();ctx.fillStyle='#e9efe3';ctx.font='14px system-ui';ctx.fillText('N',275,28);ctx.fillStyle='#cbe0c8';ctx.fillText('시작의 초원',245,310);ctx.fillStyle='#edd2ff';ctx.fillText('수호자의 유적',352,127);
}
function applyQuality(){const q=state.options.quality;renderer.setPixelRatio(Math.min(devicePixelRatio,q==='low'?1:q==='high'?2:coarse?1.35:1.6));renderer.shadowMap.enabled=q!=='low';resize();}

function frame(ms){
  requestAnimationFrame(frame);const elapsed=lastTime?Math.max(0,(ms-lastTime)/1000):1/60;let rawdt=Math.min(elapsed,.05);lastTime=ms;frameCount++;fpsTime+=elapsed;
  if(fpsTime>1){$('fps-label').textContent=`${Math.round(frameCount/fpsTime)} FPS`;frameCount=0;fpsTime=0;}
  const dt=paused?0:rawdt*gameSpeed;simTime+=dt;
  if(!paused){
    world.update?.(simTime,dt);updateWild(dt);
    if(started){
      updatePlayer(dt);updateOwned(dt);updateCapture(dt);if(heldAttack)attack();if(heldGather||keys.has('KeyE')){if(nearResource(3.5))gather();}
      updateBuild();state.worldTime+=dt/900;if(state.worldTime>=1){state.worldTime-=1;state.day++;}
      for(const r of world.resources)if(r.remaining<=0&&simTime>=r.respawnAt){r.remaining=1;r.hp=r.maxHp;r.mesh.visible=true;}
      saveTime+=dt;if(saveTime>=8){saveTime=0;save();}
    }
    updateEffects(dt);if(debugGroup)debugGroup.children.forEach(h=>{const e=h.userData.entity;h.visible=!e.dead;h.position.copy(e.mesh.position);h.position.y+=e.boss?1.8:.8;});
  }
  updateCamera(rawdt);uiTime+=rawdt;if(uiTime>.12){uiTime=0;updateUI();}
  const day=Math.max(.18,Math.sin((state.worldTime-.22)*Math.PI*2)*.5+.5);if(Math.abs(day-daylight)>.01){daylight=day;sunlight.intensity=1.1+day*2.1;ambient.intensity=1.25+day*1.35;scene.background?.setRGB(.24+day*.33,.39+day*.4,.5+day*.35);scene.fog.color.copy(scene.background);}
  renderer.render(scene,camera);
}

applyQuality();resize();updateCamera(1,true);updateUI();$('loading').hidden=true;
if(state.pals.length||state.buildings.length||state.stats.gathered>0)$('btn-start').textContent='모험 계속하기';
requestAnimationFrame(frame);
// A small read-only snapshot is useful for reproducible development checks.
window.windrise={getState:()=>JSON.parse(JSON.stringify(state,(k,v)=>k.startsWith('_')?undefined:v)),getDiagnostics:()=>({started,paused,wild:wild.filter(e=>!e.dead).length,owned:owned.size,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,resources:world.resources.length,target:currentTarget?.species,buildType,capturing:!!capture,position:{x:player.position.x,y:player.position.y,z:player.position.z}})};
