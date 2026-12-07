import * as THREE from './vendor/three.module.js';
import {PAL_SPECIES,createPlayer,createPal,animatePlayer,animatePal,createBuilding,createSphere,setPlayerTool,disposePal} from './models.js';
import {createWorld,terrainHeight,isInland} from './world.js';
import {SAVE_KEY,PAL_CAPACITY,RESOURCE_NAMES,BUILDINGS,CRAFTS,QUESTS,freshState,loadState,canAfford,spend,captureChance,xpNeeded,addXP,questValue,workTaskFor} from './game-data.js';
import {createEffects} from './effects.js';
import {actionState,advanceAction,isBackCapture,captureOutcome,elementMultiplier,skillDamage,segmentDistance} from './combat.js';
import {PAL_SKILLS,PAL_SKILL_VARIANTS,getPalSkill} from './pal-skills.js';
import {palPortrait} from './pal-portraits.js';
import {createDeckState,mountPalDeck} from './paldeck-ui.js';
import {createPalViewer} from './pal-viewer.js';

const $=id=>document.getElementById(id);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const speciesById=new Map(PAL_SPECIES.map(s=>[s.id,s]));
const species=id=>speciesById.get(id)||speciesById.get('wool');
const hex=n=>'#'+Number(n).toString(16).padStart(6,'0');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let state=loadState(localStorage), started=false, paused=false, modalType=null, resetting=false;
let simTime=0,gameSpeed=1,lastTime=0,uiTime=0,saveTime=0,frameCount=0,fpsTime=0,daylight=-1;
let yaw=0,pitch=.34,cameraDistance=9.8,slot=state.slot,attackTimer=0,attackPose=0,dodgeTimer=0,jumpY=0,velocityY=0,invulnerable=0;
let moveSpeed=0,currentTarget=null,nearestResource=null,nearestBuilding=null,buildType=null,buildGhost=null,buildRotation=0,buildValid=false,capture=null;
let audioContext=null,toastId=0,announcementTimer=null,lastActionHint='';
let playerAction=null,accumulator=0,footstepDistance=0,landingTimer=0,cameraShake=0,hitPause=0,hudHidden=false;
let bowDrawing=false,bowCharge=0,sphereAiming=false,aimClock=0,statusFxClock=0,companionPortrait='';
const STATUS_KEYS=['burn','freeze','shock','slow','blind','poison'];
const STATUS_LABELS={burn:'화상',freeze:'빙결',shock:'감전',slow:'진흙',blind:'암흑',poison:'독'};
const freshStatus=()=>({burn:0,freeze:0,shock:0,slow:0,blind:0,poison:0,tick:0,poisonTick:0});
const playerStatus=freshStatus();
const deckUI=createDeckState();let deckMount=null,palViewer=null;
const keys=new Set(),stick={x:0,y:0},cheats={god:false,capture:false,resources:false,hits:false};
const wild=[],owned=new Map(),projectiles=[],floaters=[],skillEvents=[],breaths=[];
const coarse=matchMedia('(pointer:coarse)').matches;

const scene=new THREE.Scene();
scene.background=new THREE.Color(0x9adbe6);
scene.fog=new THREE.Fog(0xaddfe5,70,185);
const camera=new THREE.PerspectiveCamera(57,1,.1,330);
let renderer;
try{
  renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
}catch(error){
  $('loading').innerHTML='<div><h2>3D 화면을 시작할 수 없어요</h2><p>WebGL을 지원하는 최신 Chrome 또는 Safari에서 열어 주세요.</p><button onclick="location.reload()">다시 시도</button></div>';
  throw error;
}
renderer.setPixelRatio(Math.min(devicePixelRatio,coarse?1.4:1.75));
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.08;
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.domElement.setAttribute('aria-label','바람의 군도 3D 게임 화면');
renderer.domElement.setAttribute('tabindex','0');
$('viewport').appendChild(renderer.domElement);
const ambient=new THREE.HemisphereLight(0xcee7ff,0x526f44,1.75);scene.add(ambient);
const sunlight=new THREE.DirectionalLight(0xfff1dc,2.55);sunlight.position.set(-22,45,26);sunlight.castShadow=true;
sunlight.shadow.mapSize.set(coarse?1024:2048,coarse?1024:2048);
Object.assign(sunlight.shadow.camera,{left:-33,right:33,top:33,bottom:-33,near:1,far:120});
sunlight.shadow.bias=-.0008;sunlight.shadow.normalBias=.035;scene.add(sunlight,sunlight.target);
const world=createWorld(scene);
const fx=createEffects(scene,{limit:coarse?180:280,quality:state.options.quality});
const player=createPlayer();scene.add(player);
setPlayerTool(player,slot);
if(!isInland(state.player.x,state.player.z,3)){state.player.x=0;state.player.z=12;}
player.position.set(state.player.x,terrainHeight(state.player.x,state.player.z),state.player.z);player.rotation.y=Math.PI;
let playerFacing=Math.PI;

const labelLayer=document.createElement('div');labelLayer.id='world-labels';($('playfield')||$('game-stage')).append(labelLayer);
const targetRing=new THREE.Mesh(new THREE.RingGeometry(.85,1.0,48),new THREE.MeshBasicMaterial({color:0xffd485,transparent:true,opacity:.8,side:THREE.DoubleSide,depthWrite:false}));
targetRing.rotation.x=-Math.PI/2;targetRing.visible=false;scene.add(targetRing);
const baseRing=new THREE.Mesh(new THREE.RingGeometry(13.95,14,100),new THREE.MeshBasicMaterial({color:0x70f7e2,transparent:true,opacity:.28,side:THREE.DoubleSide,depthWrite:false}));
baseRing.rotation.x=-Math.PI/2;scene.add(baseRing);
const aimPositions=new Float32Array(33*3),aimGeometry=new THREE.BufferGeometry();aimGeometry.setAttribute('position',new THREE.BufferAttribute(aimPositions,3));
const aimArc=new THREE.Line(aimGeometry,new THREE.LineDashedMaterial({color:0xffd36b,dashSize:.16,gapSize:.1,transparent:true,opacity:.72,depthWrite:false}));aimArc.frustumCulled=false;aimArc.visible=false;scene.add(aimArc);
function aimHeight(e){return e.mesh.userData.aimHeight??species(e.species).aimHeight??(e.boss?1.7:.85);}
function collisionRadius(e){return e.mesh.userData.radius??species(e.species).radius??(e.boss?1.4:.7);}
function palCenter(e){return e.mesh.position.clone().add(new THREE.Vector3(0,aimHeight(e),0));}

function makePal(id,x,z,boss=false){
  const s=species(id),mesh=createPal(id,{boss});mesh.position.set(x,terrainHeight(x,z),z);scene.add(mesh);
  const hp=boss?520:(s.hp||70);
  const e={id:crypto.randomUUID(),species:id,mesh,baseScale:mesh.scale.clone(),x,z,homeX:x,homeZ:z,hp,maxHp:hp,boss,level:boss?11:1+Math.floor(Math.random()*4),phase:Math.random()*10,angle:Math.random()*Math.PI*2,decision:0,aggro:0,attackCooldown:0,hitFlash:0,dead:false,respawnAt:0,capturing:false,speed:0,action:null,defeatedAt:0,status:freshStatus(),casts:0};
  wild.push(e);return e;
}
function replaceWildModel(e,id){
  disposePal(e.mesh);const mesh=createPal(id,{boss:e.boss});scene.add(mesh);e.mesh=mesh;e.baseScale=mesh.scale.clone();e.species=id;e.maxHp=e.boss?520:(species(id).hp||70);e.hp=e.maxHp;e.status=freshStatus();e.casts=0;
}
function spawnCatalogPal(id,companion=false){
  if(!speciesById.has(id))return;
  if(!started)startGame();
  if(companion){
    let p=state.pals.find(p=>p.species===id);
    if(!p){if(state.pals.length>=PAL_CAPACITY){toast('팰 보관함이 가득 찼습니다.','warning');return;}p={id:crypto.randomUUID(),species:id,level:Math.max(1,state.player.level),role:'box'};state.pals.push(p);}
    closeModal();setRole(p.id,'follow');toast(`${species(id).name} · 동료 소환`);return;
  }
  const previous=wild.filter(e=>e.testSpawn);
  if(previous.length>=8){const oldest=previous.find(e=>e.dead&&!e.capturing)||previous.find(e=>!e.capturing);if(!oldest){toast('포획을 마친 뒤 소환하세요.','warning');return;}oldest.dead=true;disposePal(oldest.mesh);wild.splice(wild.indexOf(oldest),1);}
  let x=player.position.x-Math.sin(yaw)*6,z=player.position.z-Math.cos(yaw)*6;
  if(!isInland(x,z,2)){x=player.position.x+2;z=player.position.z+2;}
  const e=makePal(id,x,z);e.testSpawn=true;e.angle=Math.atan2(player.position.x-x,player.position.z-z);e.mesh.rotation.y=e.angle;e.wander=false;e.decision=4;
  closeModal();if(state.options.effects)fx.burst('summon',palCenter(e),species(id).color,.8);toast(`${species(id).name} · 필드 소환`);updateUI();
}
function mountCatalog(){
  deckMount=mountPalDeck($('paldeck-root'),{pals:PAL_SPECIES,state,ui:deckUI,art:palPortrait,getSkill:getPalSkill,hasBase,workStatus:id=>owned.get(id)?.workName,onRole:setRole,onSpawn:id=>spawnCatalogPal(id),onCompanion:id=>spawnCatalogPal(id,true),stopPreview:()=>palViewer?.clear(),onPreview:(element,p)=>{palViewer??=createPalViewer(THREE.WebGLRenderer);return palViewer.show(element,p);}});
}
const spawnList=[['wool',-4,5],['wool',5,1],['sprout',-10,11],['fox',10,-5],['water',-20,16],['wool',2,-14],['sprout',-15,-10],['fox',20,-12],['water',-28,-10],['sprout',11,25],['wool',-5,30],['fox',-26,-25],['water',26,16],['sprout',16,-27],['wool',-17,25],['fox',34,-4],['water',-37,5],['sprout',-4,-34]];
const naturalCatalog=PAL_SPECIES.filter(p=>!p.collab&&!p.cosmetic&&p.elements?.length&&p.id!=='dragon'&&(p.rarity||0)<10);
spawnList.forEach(([id,x,z],i)=>{const e=makePal(i<6||!naturalCatalog.length?id:naturalCatalog[(i*17+state.day*23)%naturalCatalog.length].id,x,z);if(i>=6)e.catalogSeed=i*17;});
makePal('cat',4,8);makePal('cat',-12,-4);makePal('cat',15,18);
makePal('dragon',world.bossPosition.x,world.bossPosition.z,true);
state.buildings.forEach(b=>instantiateBuilding(b));
state.pals.forEach(p=>instantiateOwned(p));

function instantiateBuilding(b){
  const mesh=createBuilding(b.type);mesh.position.set(b.x,terrainHeight(b.x,b.z),b.z);mesh.rotation.y=b.rotation||0;scene.add(mesh);b._mesh=mesh;b._work=0;
}
function instantiateOwned(p){
  if(p.role==='box')return;
  const mesh=createPal(p.species);const base=getBase();const x=p.role==='work'?base.x+3+Math.random()*3:player.position.x+2;const z=p.role==='work'?base.z+3:player.position.z+2;
  const ownedScale=p.species==='dragon'?.66:1;
  mesh.position.set(x,terrainHeight(x,z),z);mesh.scale.multiplyScalar(ownedScale);mesh.userData.aimHeight*=ownedScale;mesh.userData.radius*=ownedScale;scene.add(mesh);
  owned.set(p.id,{record:p,mesh,phase:Math.random()*10,attackCooldown:0,speed:0,workTimer:0,casts:0,workName:'',delivery:p.cargo||null});
  const cargo=new THREE.Mesh(new THREE.BoxGeometry(.42,.34,.34),new THREE.MeshStandardMaterial({color:0x9f784a,roughness:.9}));cargo.material.userData.instanceOwned=true;cargo.position.set(0,mesh.userData.aimHeight/mesh.scale.y*.62,Math.max(.32,mesh.userData.radius/mesh.scale.z*.65));cargo.castShadow=true;cargo.visible=!!p.cargo;mesh.add(cargo);owned.get(p.id).cargoMesh=cargo;
  if(started)fx.burst('summon',mesh.position.clone().add(new THREE.Vector3(0,.8,0)),0x7af7ff,.7);
}
function getBase(){return state.buildings.find(b=>b.type==='palbox')||world.basePosition;}
function save(){
  if(resetting)return;
  state.player.x=player.position.x;state.player.z=player.position.z;state.slot=slot;
  try{localStorage.setItem(SAVE_KEY,JSON.stringify(state,(k,v)=>k.startsWith('_')?undefined:v));$('save-status')?.classList.add('saved');}catch{toast('저장 공간을 사용할 수 없습니다. 현재 플레이는 계속됩니다.','warning');}
}
function toast(message,type='normal'){
  const el=document.createElement('div');el.className='game-toast '+type;el.textContent=message;el.dataset.toast=String(++toastId);$('toast-area').append(el);
  while($('toast-area').children.length>2)$('toast-area').firstElementChild.remove();
  setTimeout(()=>el.remove(),2400);
}
function announce(title,subtitle=''){
  clearTimeout(announcementTimer);$('announcement').innerHTML=`<strong>${esc(title)}</strong><span>${esc(subtitle)}</span>`;$('announcement').hidden=false;
  announcementTimer=setTimeout(()=>$('announcement').hidden=true,2200);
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
function canAct(){return started&&!paused&&!capture&&!sphereAiming&&playerStatus.freeze<=0&&playerStatus.shock<=0;}
function faceAngle(a,b,t){let d=(b-a+Math.PI*3)%(Math.PI*2)-Math.PI;return a+d*t;}

const projectileGeo=new THREE.CylinderGeometry(.022,.022,.78,6),projectileMats=new Map();
function particles(pos,color=0xffd998,count=12,power=3){
  if(state.options.effects)fx.burst('hit',pos,color,Math.min(1.3,count/14));
}
function floatingText(text,pos,color='#fff'){
  if(floaters.length>16){floaters.shift().el.remove();}
  const el=document.createElement('span');el.className='float-text';el.textContent=text;el.style.color=color;labelLayer.append(el);floaters.push({el,pos:pos.clone(),age:0,life:.9});
}
function addProjectile(start,end,color,onHit,duration=.24,sphere=false,options={}){
  if(!projectileMats.has(color))projectileMats.set(color,new THREE.MeshBasicMaterial({color}));
  let mesh=sphere?createSphere():new THREE.Mesh(options.kind&&options.kind!=='arrow'?new THREE.SphereGeometry(.12,10,8):projectileGeo,projectileMats.get(color));
  if(!sphere)mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3().subVectors(end,start).normalize());
  mesh.position.copy(start);scene.add(mesh);projectiles.push({mesh,start:start.clone(),end:end.clone(),previous:start.clone(),age:0,duration,onHit,sphere,color,trailAge:0,...options});return mesh;
}
function updateEffects(dt){
  for(let i=projectiles.length-1;i>=0;i--){
    const p=projectiles[i];p.age+=dt;p.trailAge+=dt;const t=Math.min(1,p.age/p.duration);p.previous.copy(p.mesh.position);p.mesh.position.lerpVectors(p.start,p.end,t);
    if(p.sphere){p.mesh.position.y+=Math.sin(t*Math.PI)*1.7;p.mesh.rotation.x+=dt*7;p.mesh.rotation.z+=dt*4;}
    let impact=false,blocked=false;
    if(p.entity&&!p.entity.dead&&!p.entity.capturing){
      const center=palCenter(p.entity);
      impact=segmentDistance(center,p.previous,p.mesh.position)<collisionRadius(p.entity)+(p.hitRadius||0);
    }
    if(p.targetPlayer)impact=segmentDistance(player.position.clone().add(new THREE.Vector3(0,.9,0)),p.previous,p.mesh.position)<.45+(p.hitRadius||.1);
    if(p.collision){
      blocked=p.mesh.position.y<terrainHeight(p.mesh.position.x,p.mesh.position.z)+.08;
      if(!blocked)blocked=world.resources.some(r=>r.remaining>0&&r.type==='wood'&&segmentDistance({x:r.x,y:p.mesh.position.y,z:r.z},p.previous,p.mesh.position)<.35&&p.mesh.position.y<terrainHeight(r.x,r.z)+3.4);
    }
    if(state.options.effects&&p.trailAge>.035){p.trailAge=0;if(p.kind&&p.kind!=='arrow')fx.projectile(p.kind,p.mesh.position,p.end.clone().sub(p.start).normalize(),p.color,p.targetPlayer?.85:.65);else fx.trail(p.mesh.position,p.sphere?0x5be9ff:p.color,p.sphere?.15:.055);}
    if(impact||blocked||t>=1){
      scene.remove(p.mesh);if(p.kind&&p.kind!=='arrow'&&!p.sphere)p.mesh.geometry.dispose();projectiles.splice(i,1);
      if(blocked){if(state.options.effects)fx.burst('stone',p.mesh.position,0xbac3ae,.4);}
      else if((!p.entity&&!p.targetPlayer)||impact)p.onHit?.(p.mesh.position.clone());
    }
  }
  for(let i=floaters.length-1;i>=0;i--){const f=floaters[i];f.age+=dt;f.pos.y+=dt*.45;const v=projectScreen(f.pos);f.el.style.transform=`translate(${v.x}px,${v.y}px)`;f.el.style.opacity=String(v.visible?1-f.age/f.life:0);if(f.age>f.life){f.el.remove();floaters.splice(i,1);}}
  fx.update(dt,camera);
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
function damagePal(e,amount,fromPal=false,hit={}){
  if(e.dead||e.capturing)return;e.hp=Math.max(0,e.hp-amount);e.aggro=15;e.hitFlash=.24;
  const strong=hit.effectiveness>1;
  floatingText(`${Math.round(amount)}${strong?'!':''}`,palCenter(e).add(new THREE.Vector3(0,.8,0)),strong?'#ffb75f':fromPal?'#84f0d6':'#fff1bb');
  if(!hit.dot){if(state.options.effects)fx.burst(hit.style||'hit',palCenter(e),hit.color||(fromPal?0x65e6c0:0xffe4a3),.6);sound('hit');}
  if(hit.status&&Math.random()<hit.statusChance){
    if(!(hit.status==='burn'&&species(e.species).elements?.includes('fire'))&&!(hit.status==='freeze'&&species(e.species).elements?.includes('ice'))){e.status[hit.status]=hit.statusDuration;e.status.power=hit.statusPower||1.5;if(hit.status==='freeze'||hit.status==='shock')e.action=null;e.status[hit.status+'Power']=hit.statusPower||1.2;}
  }
  if(!fromPal){cameraShake=Math.max(cameraShake,.055);hitPause=.032;}
  if(e.hp<=0){
    e.dead=true;e.defeatedAt=simTime;e.action=null;e.respawnAt=e.testSpawn?Infinity:simTime+(e.boss?150:50);state.inventory.berry+=e.boss?8:2;state.inventory.crystal+=e.boss?12:1;gainXP(e.boss?180:20);
    if(e.boss){state.stats.boss++;announce('알파 베비뇽 격파','팰 광석 +12 · 경험치 +180');checkQuests();}else toast(`${species(e.species).name} 제압 · 열매 +2 · 광석 +1`);
  }
}
function hurt(amount){
  if(cheats.god||invulnerable>0||!started||paused)return;
  state.player.hp=Math.max(0,state.player.hp-amount);invulnerable=.45;cameraShake=Math.max(cameraShake,.14);sound('hurt');($('playfield')||$('game-stage')).classList.remove('hurt');void $('game-stage').offsetWidth;($('playfield')||$('game-stage')).classList.add('hurt');
  if(state.player.hp<=0){
    const b=getBase();player.position.set(b.x,terrainHeight(b.x,b.z),b.z+3);state.player.hp=100;state.player.food=Math.max(40,state.player.food);invulnerable=3;wild.forEach(e=>e.aggro=0);announce('거점에서 다시 눈을 떴습니다','소지품과 포획한 팰은 유지됩니다');
  }
}
function attack(){
  if(!canAct()||attackTimer>0)return;
  if(buildType){placeBuilding();return;}if(slot===3){beginCaptureAim();return;}if(slot===4){eat();return;}
  if(slot===1||slot===2){if(nearResource(3.3)){gather();return;}}
  const e=findTarget(slot===0?28:3.6);
  if(slot===0){
    if(state.inventory.arrow<=0&&!cheats.resources){toast('화살이 없습니다. 작업대에서 제작하세요.','warning');return;}
    if(!bowDrawing){bowDrawing=true;bowCharge=0;}
  }else{
    if(e)playerFacing=Math.atan2(e.x-player.position.x,e.z-player.position.z);
    beginAction('melee',()=>{const point=player.position.clone().add(new THREE.Vector3(Math.sin(playerFacing)*.9,.9,Math.cos(playerFacing)*.9));if(state.options.effects)fx.slash(point,playerFacing,0xffedc7,1.15);if(e&&dist(e,player.position)<3.6)damagePal(e,24+state.player.level*2);else sound('shoot');});
  }
}
function releaseBow(){
  if(!bowDrawing)return;const charge=clamp(bowCharge/.8,0,1);bowDrawing=false;
  if(!canAct()||attackTimer>0)return;
  const e=findTarget(14+charge*18);if(e)playerFacing=Math.atan2(e.x-player.position.x,e.z-player.position.z);
  beginAction('ranged',()=>{
    if(!cheats.resources)state.inventory.arrow--;
    const from=toolOrigin('ranged'),to=e&&!e.dead?palCenter(e):from.clone().add(new THREE.Vector3(-Math.sin(yaw)*(14+charge*18),0,-Math.cos(yaw)*(14+charge*18)));
    if(playerStatus.blind>0){to.y+=1.1;to.x+=(Math.random()-.5)*2;}
    addProjectile(from,to,0xffe9bf,()=>{if(e)damagePal(e,Math.round((18+state.player.level*2)*(.55+charge*.65)));},Math.max(.13,from.distanceTo(to)/(27+charge*20)),false,{entity:e,kind:'arrow',collision:true});
    if(state.options.effects)fx.flash(from,0xffe8b8,.3,.07);cameraShake=Math.max(cameraShake,.025);sound('shoot');
  });
  playerAction.age=playerAction.duration*.44;
}
function beginCaptureAim(){
  if(!canAct()||attackTimer>0||sphereAiming)return;
  if(buildType){placeBuilding();return;}
  if(state.inventory.sphere<=0&&!cheats.resources){toast('팰 스피어가 없습니다.','warning');return;}
  bowDrawing=false;sphereAiming=true;aimClock=0;setPlayerTool(player,3);
}
function releaseCaptureAim(){if(!sphereAiming)return;sphereAiming=false;aimArc.visible=false;throwSphere();if(!capture)setPlayerTool(player,slot);}
function cancelAim(){bowDrawing=false;sphereAiming=false;aimArc.visible=false;if(!capture&&!playerAction)setPlayerTool(player,slot);}
function beginAction(kind,onImpact){bowDrawing=false;sphereAiming=false;aimArc.visible=false;playerAction=actionState(kind,onImpact);attackTimer=playerAction.duration;attackPose=playerAction.duration;}
function toolOrigin(kind){
  // Sample the current release pose so the projectile starts at the held tool.
  if(playerAction)animatePlayer(player,simTime,moveSpeed,true,{attackPhase:playerAction.age/playerAction.duration,attackKind:playerAction.kind,jumping:jumpY>0,grounded:jumpY===0,landing:landingTimer/.18,aiming:kind==='ranged'});
  player.updateMatrixWorld(true);
  return player.userData.rig.sockets[kind].getWorldPosition(new THREE.Vector3());
}
function chanceFor(e){return cheats.capture?1:Math.min(.97,captureChance(e.hp,e.maxHp,e.boss,state.player.level)*(STATUS_KEYS.some(k=>e.status[k]>0)?1.09:1));}
function throwSphere(){
  if(!canAct()||attackTimer>0)return;if(buildType){placeBuilding();return;}
  const e=findTarget(20);if(!e){toast('화면 앞의 팰에게 가까이 다가가세요.','warning');return;}
  if(state.pals.length>=PAL_CAPACITY){toast('팰 보관함이 가득 찼습니다.','warning');return;}
  if(state.inventory.sphere<=0&&!cheats.resources){toast('스피어가 없습니다. 작업대에서 제작하세요.','warning');return;}
  if(!cheats.resources)state.inventory.sphere--;e.capturing=true;e.action=null;
  const chance=chanceFor(e);
  capture={e,age:0,phase:'windup',chance,...captureOutcome(chance,e.hp/e.maxHp,isBackCapture(e,player.position)),ball:null,lastPulse:-1};
  playerFacing=Math.atan2(e.x-player.position.x,e.z-player.position.z);
  setPlayerTool(player,3);
  beginAction('throw',()=>{
    if(!capture)return;capture.phase='throw';capture.age=0;
    const from=toolOrigin('throw'),to=palCenter(e);
    addProjectile(from,to,0x48d9ff,()=>{
      if(capture?.bounce){e.capturing=false;e.aggro=6;if(state.options.effects)fx.burst('release',to,0xffd172,.5);toast('스피어가 튕겼습니다 · 약화시키거나 뒤에서 던지세요.','warning');capture=null;setPlayerTool(player,slot);$('capture-progress').hidden=true;return;}
      if(!capture)return;capture.phase='absorb';capture.age=0;capture.ball=createSphere();capture.ball.position.copy(to);capture.ball.scale.setScalar(1.25);scene.add(capture.ball);
      if(state.options.effects){fx.burst('capture',to,0x4deaff,.8);fx.beam(e.mesh.position.clone().add(new THREE.Vector3(0,1.4,0)),to,0x92fcff,.35);}
    },Math.max(.35,from.distanceTo(to)/28),true);sound('shoot');
  });
  $('capture-progress').hidden=false;$('capture-progress').innerHTML=`<span>스피어 투척</span><strong>${Math.round(chance*100)}%</strong><div class="capture-track"><i></i></div>`;
}
function updateCapture(dt){
  if(!capture)return;capture.age+=dt;
  if(capture.phase==='absorb'){
    const c=capture,t=clamp(c.age/.32,0,1);c.e.mesh.scale.copy(c.e.baseScale).multiplyScalar(1-t*.98);
    if(state.options.effects)fx.captureSwirl(c.ball.position,t);
    if(t>=1){c.e.mesh.visible=false;c.e.mesh.scale.copy(c.e.baseScale);c.phase='shake';c.age=0;}
  }
  if(capture.phase==='shake'){
    const c=capture,cycle=c.age/.86,pulse=Math.floor(cycle),local=cycle%1;
    c.ball.rotation.z=Math.sin(local*Math.PI*4)*Math.sin(local*Math.PI)*.26;c.ball.position.y=terrainHeight(c.e.x,c.e.z)+1.2+Math.sin(c.age*2)*.06;
    if(pulse!==c.lastPulse&&pulse<2){c.lastPulse=pulse;if(state.options.effects)fx.ring(c.ball.position,0xffcd64,.75,.45,false);sound('click');}
    const label=$('capture-progress').querySelector('span');if(label)label.textContent=`스피어 확인 ${Math.min(2,pulse+1)} / 2`;
    const bar=$('capture-progress').querySelector('i');if(bar)bar.style.width=`${clamp(c.age/1.72*100,0,100)}%`;
    if(c.age>=c.escapeAfter*.86){
      scene.remove(c.ball);c.e.capturing=false;
      if(c.success){
        c.e.dead=true;c.e.defeatedAt=-100;c.e.respawnAt=c.e.testSpawn?Infinity:simTime+80;c.e.mesh.visible=false;
        const p={id:crypto.randomUUID(),species:c.e.species,level:c.e.level,role:state.pals.some(p=>p.role==='follow')?'box':'follow'};state.pals.push(p);instantiateOwned(p);state.stats.captured++;if(c.e.boss)state.stats.boss++;
        gainXP(c.e.boss?220:45);announce(`${species(c.e.species).name} 포획 성공!`,p.role==='follow'?'동료로 합류했습니다':'팰 도감에 등록했습니다');if(state.options.effects)fx.burst('success',c.ball.position,0x91fff2,1.2);sound('capture');checkQuests();save();
      }else{c.e.mesh.visible=true;c.e.mesh.scale.copy(c.e.baseScale);c.e.aggro=8;c.e.hitFlash=.15;toast('포획 실패 · 더 약화시키거나 뒤에서 던져 보세요.','warning');if(state.options.effects)fx.burst('release',c.ball.position,0xffc788,.8);sound('fail');}
      capture=null;setPlayerTool(player,slot);$('capture-progress').hidden=true;
    }
  }
}
function nearResource(range=3.4){let found=null,dmin=range;for(const r of world.resources){if(r.remaining<=0||!r.mesh.visible)continue;const d=dist(player.position,r);if(d<dmin){found=r;dmin=d;}}return found;}
function nearBuilding(range=4.2){let found=null,dmin=range;for(const b of state.buildings){const d=dist(player.position,b);if(d<dmin){found=b;dmin=d;}}return found;}
function gather(){
  if(!canAct()||attackTimer>0)return;const r=nearResource(3.5);if(!r){toast('나무·돌·열매 가까이에서 채집하세요.');return;}
  playerFacing=Math.atan2(r.x-player.position.x,r.z-player.position.z);const tool=r.type==='wood'?1:r.type==='berry'?4:2;setPlayerTool(player,tool);
  beginAction('gather',()=>{
    if(r.remaining<=0||dist(player.position,r)>3.8)return;
    const bonus=(r.type==='wood'&&slot===1)||(['stone','crystal'].includes(r.type)&&slot===2);r.hp-=bonus?2:1;
    const n=r.type==='berry'?3:bonus?3:2;state.inventory[r.type]=(state.inventory[r.type]||0)+n;state.stats.gathered++;gainXP(4);
    const pos=r.mesh.position.clone().add(new THREE.Vector3(0,r.type==='wood'?1.1:.7,0));
    floatingText(`+${n} ${RESOURCE_NAMES[r.type]}`,pos.clone().add(new THREE.Vector3(0,.6,0)),'#caffad');
    if(state.options.effects)fx.burst(r.type==='wood'?'wood':r.type==='berry'?'hit':'stone',pos,r.type==='wood'?0xb98c57:r.type==='berry'?0xf48b9e:r.type==='crystal'?0x69e4ff:0xbec9cc,.7);
    sound('gather');r._shake=.25;cameraShake=Math.max(cameraShake,.032);
    if(r.hp<=0){r.remaining=0;r._fall=r.type==='wood'?.65:0;r.mesh.visible=!!r._fall;r.respawnAt=simTime+55;}
    checkQuests();
  });
}
function interact(){
  if(!canAct())return;if(buildType){placeBuilding();return;}
  if(nearResource(3.5)){gather();return;}
  const b=nearBuilding();
  if(b&&hasOutput(b)){creditOutput(takeOutput(b));toast('생산된 자원을 수거했습니다.');sound('gather');return;}
  if(b){if(b.type==='palbox')openModal('deck');else if(b.type==='workbench')openModal('craft');else if(b.type==='campfire'){state.player.hp=Math.min(100,state.player.hp+30);toast('따뜻한 불빛에 몸을 쉬었습니다. 체력 +30');}else openModal('base');return;}
  toast('채집할 자원이나 건설물 가까이 다가가세요.');
}
function hasOutput(b){return !!b.output&&Object.values(b.output).some(v=>Number.isFinite(v)&&v>0);}
function takeOutput(b){const output=b.output||{};b.output={};return output;}
function creditOutput(output){for(const [type,n]of Object.entries(output||{}))if(RESOURCE_NAMES[type]&&Number.isFinite(n)&&n>0)state.inventory[type]+=Math.floor(n);}
function eat(){
  if(!canAct()||attackTimer>0)return;if(state.inventory.berry<=0&&!cheats.resources){toast('열매가 없습니다. 붉은 열매 덤불을 찾아보세요.','warning');return;}
  if(state.player.hp>=100&&state.player.food>=100){toast('체력과 포만감이 가득 찼습니다.');return;}
  setPlayerTool(player,4);beginAction('eat',()=>{if(!cheats.resources)state.inventory.berry--;state.player.food=Math.min(100,state.player.food+25);state.player.hp=Math.min(100,state.player.hp+15);sound('gather');toast('열매 · 체력 +15 · 포만감 +25');if(state.options.effects)fx.ring(player.position.clone().add(new THREE.Vector3(0,.12,0)),0x83efb9,.8,.6,true);});
}
function jump(){if(!canAct()||jumpY>.02||state.player.stamina<10)return;velocityY=7.2;state.player.stamina-=8;sound('jump');}
function dodge(){cancelAim();if(!canAct()||dodgeTimer>0||state.player.stamina<22)return;dodgeTimer=.42;invulnerable=.44;state.player.stamina-=22;if(playerAction&&!playerAction.committed){playerAction=null;attackTimer=0;setPlayerTool(player,slot);}if(state.options.effects)fx.dust(player.position,1.3);}
function toggleCompanion(){
  if(!started||paused)return;const f=state.pals.find(p=>p.role==='follow');if(f){setRole(f.id,'box');toast('동료를 팰박스로 돌려보냈습니다.');}else{const p=state.pals.find(p=>p.role==='box');if(p){setRole(p.id,'follow');toast(`${species(p.species).name} 소환`);}else toast('먼저 야생 팰을 포획하세요.');}
}
function setRole(id,role){
  const p=state.pals.find(p=>p.id===id);if(!p)return;
  if(role==='work'&&!species(p.species).workTypes?.length){toast('작업 적성이 등록되지 않은 팰입니다.','warning');return;}
  if(role==='work'&&!hasBase()){toast('먼저 팰박스를 건설하세요.','warning');return;}
  if(role==='follow')state.pals.filter(x=>x.role==='follow'&&x.id!==id).forEach(x=>{x.role='box';const o=owned.get(x.id);if(o)disposePal(o.mesh);owned.delete(x.id);});
  if(p.cargo){creditOutput(p.cargo);delete p.cargo;}
  const old=owned.get(id);if(old)disposePal(old.mesh);owned.delete(id);p.role=role;instantiateOwned(p);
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
  landingTimer=Math.max(0,landingTimer-dt);
  for(const k of STATUS_KEYS)playerStatus[k]=Math.max(0,(playerStatus[k]||0)-dt);
  if(playerStatus.burn>0||playerStatus.poison>0){playerStatus.tick+=dt;if(playerStatus.tick>=1){playerStatus.tick=0;hurt(Math.max(1,Math.round((playerStatus.burn>0?(playerStatus.burnPower||1.2):0)+(playerStatus.poison>0?(playerStatus.poisonPower||1.2):0))));}}else playerStatus.tick=0;
  $('playfield').classList.toggle('blinded',playerStatus.blind>0);
  if(playerStatus.freeze>0||playerStatus.shock>0){cancelAim();keys.clear();}
  if(bowDrawing){bowCharge=Math.min(.8,bowCharge+dt);const target=findTarget(32);playerFacing=target?Math.atan2(target.x-player.position.x,target.z-player.position.z):Math.PI+yaw;}
  if(sphereAiming){aimClock+=dt;const target=findTarget(20);playerFacing=target?Math.atan2(target.x-player.position.x,target.z-player.position.z):Math.PI+yaw;}
  if(playerAction&&advanceAction(playerAction,dt)){playerAction=null;if(!capture)setPlayerTool(player,slot);}
  let x=(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0)+stick.x;
  let z=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0)-stick.y;
  let input=Math.hypot(x,z);if(input>1){x/=input;z/=input;}input=Math.min(input,1);
  const sprint=(keys.has('ShiftLeft')||keys.has('ShiftRight')||Math.hypot(stick.x,stick.y)>.88)&&state.player.stamina>5;
  const speed=playerStatus.freeze>0||playerStatus.shock>0?0:dodgeTimer>0?12:(sprint&&!bowDrawing&&!sphereAiming?7.2:4.3)*(bowDrawing||sphereAiming||playerAction?.kind==='ranged'?.58:playerAction?.kind==='melee'||playerAction?.kind==='gather'?.45:1)*(playerStatus.slow>0?.62:1);moveSpeed=input*speed;
  let dx=Math.cos(yaw)*x-Math.sin(yaw)*z,dz=-Math.sin(yaw)*x-Math.cos(yaw)*z;
  if(dodgeTimer>0&&input<.1){dx=-Math.sin(yaw);dz=-Math.cos(yaw);input=1;moveSpeed=speed;}
  if(input>.03){
    const nx=player.position.x+dx*speed*dt,nz=player.position.z+dz*speed*dt;
    if(isInland(nx,nz,1.5)){
      const collision=state.buildings.some(b=>!['farm','campfire','stonepit'].includes(b.type)&&Math.hypot(b.x-nx,b.z-nz)<1.35);
      const treeHit=world.resources.some(r=>r.remaining>0&&r.type==='wood'&&Math.hypot(r.x-nx,r.z-nz)<.58);
      if(!collision&&!treeHit){player.position.x=nx;player.position.z=nz;}
    }
    if(!playerAction&&!bowDrawing&&!sphereAiming)playerFacing=Math.atan2(dx,dz);if(sprint&&dodgeTimer<=0&&!bowDrawing&&!sphereAiming)state.player.stamina=Math.max(0,state.player.stamina-dt*13);
  }
  if(!sprint||input<.03)state.player.stamina=Math.min(100,state.player.stamina+dt*21);
  if(cheats.god){state.player.hp=100;state.player.stamina=100;state.player.food=100;}
  if(jumpY>0||velocityY>0){velocityY-=18*dt;jumpY=Math.max(0,jumpY+velocityY*dt);if(jumpY===0){velocityY=0;landingTimer=.18;if(state.options.effects)fx.dust(player.position,1.6);cameraShake=Math.max(cameraShake,.032);}}
  player.position.y=terrainHeight(player.position.x,player.position.z)+jumpY;
  player.rotation.y=faceAngle(player.rotation.y,playerFacing,Math.min(1,dt*13));
  animatePlayer(player,simTime,moveSpeed,!!playerAction||bowDrawing||sphereAiming,{attackPhase:bowDrawing?.10+.28*(bowCharge/.8):sphereAiming?Math.min(.2,aimClock*.8):playerAction?playerAction.age/playerAction.duration:undefined,attackKind:bowDrawing?'ranged':sphereAiming?'throw':playerAction?.kind,jumping:jumpY>0,dodging:dodgeTimer>0?1-dodgeTimer/.42:false,grounded:jumpY===0,landing:landingTimer/.18,aiming:bowDrawing||playerAction?.kind==='ranged'});
  if(jumpY===0&&input>.1){footstepDistance+=moveSpeed*dt;if(footstepDistance>.95){footstepDistance=0;if(state.options.effects)fx.dust(player.position,sprint?.75:.4);}}
  state.player.food=Math.max(0,state.player.food-dt*.075);if(state.player.food<=0)state.player.hp=Math.max(1,state.player.hp-dt*.4);
  if(state.buildings.some(b=>b.type==='campfire'&&dist(player.position,b)<5))state.player.hp=Math.min(100,state.player.hp+dt*3);
  if(state.player.food>65&&state.player.hp<100&&!wild.some(e=>e.aggro>0&&!e.dead&&dist(e,player.position)<10))state.player.hp=Math.min(100,state.player.hp+dt*.8);
}
function skillFor(caster,distance){
  const id=caster.species||caster.record.species;
  if(id==='fox'&&distance<5.8&&caster.casts%3===2)return PAL_SKILL_VARIANTS.foxBreath;
  return getPalSkill(id);
}
function palActionPhase(action){
  if(!action)return undefined;
  const release=action.duration*action.impact;
  return action.age<=release?.38*action.age/release:.38+.62*(action.age-release)/Math.max(.001,action.duration-release);
}
function startPalAction(caster,enemy,skill,ally=false){
  const action=actionState('ranged',()=>castPalSkill(caster,enemy,skill,ally));
  action.duration=skill.windup+skill.recovery;action.impact=skill.windup/action.duration;action.skill=skill;
  caster.action=action;caster.attackCooldown=skill.cooldown;caster.casts++;
  if(caster.boss&&state.options.effects)fx.telegraph(new THREE.Vector3(player.position.x,terrainHeight(player.position.x,player.position.z)+.05,player.position.z),1.2,skill.windup+.6);
}
function skillHit(caster,enemy,skill,ally,scale=1){
  const id=caster.species||caster.record.species,level=caster.level||caster.record?.level||1;
  const power=(skill.power+level*.35)*scale;
  if(ally){
    if(enemy.dead||enemy.capturing)return;
    const effectiveness=elementMultiplier(skill.element,species(enemy.species).elements||[]);
    damagePal(enemy,skillDamage(power,skill.element,species(enemy.species).elements,species(id).elements),true,{...skill,effectiveness});
  }else{
    if(invulnerable>0||cheats.god||!started)return;
    hurt(Math.round(power));
    if(skill.status&&Math.random()<skill.statusChance){playerStatus[skill.status]=skill.statusDuration;playerStatus[skill.status+'Power']=skill.statusPower||1.2;playerStatus.tick=0;if(skill.status==='freeze'||skill.status==='shock'){playerAction=null;attackTimer=0;cancelAim();}}
  }
}
function castPalSkill(caster,enemy,skill,ally){
  if(caster.dead||caster.capturing||(caster.status?.freeze>0||caster.status?.shock>0)||caster.mesh.parent!==scene)return;
  const baseEnd=ally?palCenter(enemy):player.position.clone().add(new THREE.Vector3(0,.9,0));
  if(caster.status?.blind>0)baseEnd.y+=1.6;
  if(skill.style==='breath'){
    const from=palCenter(caster),dir=baseEnd.clone().sub(from).normalize();
    breaths.push({caster,enemy,skill,ally,dir,age:0,tick:0,fxAge:0});return;
  }
  for(let i=0;i<skill.volley;i++)skillEvents.push({remaining:i*skill.interval,run:()=>{
    if(caster.dead||caster.capturing||caster.status?.freeze>0||caster.status?.shock>0||caster.mesh.parent!==scene||ally&&(enemy.dead||enemy.capturing))return;
    const from=palCenter(caster);from.add(new THREE.Vector3(Math.sin(caster.mesh.rotation.y)*.35,0,Math.cos(caster.mesh.rotation.y)*.35));
    if(skill.style==='ice')from.add(new THREE.Vector3((i-1)*.5,.45,0));
    const end=baseEnd.clone();end.x+=(i-(skill.volley-1)/2)*skill.spread;
    addProjectile(from,end,skill.color,hitPos=>{if(state.options.effects)fx.burst(skill.style,hitPos,skill.color,.65);skillHit(caster,enemy,skill,ally,1/skill.volley);},Math.max(.12,from.distanceTo(end)/skill.speed),false,{kind:skill.style,entity:ally?enemy:null,targetPlayer:!ally,hitRadius:skill.radius*.27,collision:true});
  }});
}
function updateSkillEffects(dt){
  for(let i=skillEvents.length-1;i>=0;i--){const e=skillEvents[i];e.remaining-=dt;if(e.remaining<=0){skillEvents.splice(i,1);e.run();}}
  for(let i=breaths.length-1;i>=0;i--){
    const b=breaths[i];b.age+=dt;b.tick+=dt;b.fxAge+=dt;
    if(b.age>b.skill.duration||b.caster.dead||b.caster.capturing||(b.caster.status?.freeze>0||b.caster.status?.shock>0)||b.caster.mesh.parent!==scene){breaths.splice(i,1);continue;}
    const from=palCenter(b.caster),to=from.clone().addScaledVector(b.dir,b.skill.range);
    if(state.options.effects&&b.fxAge>=.07){b.fxAge=0;fx.breath(from,to,b.skill.color,.8);}
    if(b.tick>=.19){b.tick=0;const p=b.ally?palCenter(b.enemy):player.position.clone().add(new THREE.Vector3(0,.8,0));if(segmentDistance(p,from,to)<b.skill.radius)skillHit(b.caster,b.enemy,b.skill,b.ally,.19/b.skill.duration);}
  }
  statusFxClock+=dt;
  if(statusFxClock>=.12){statusFxClock=0;if(state.options.effects){
    for(const e of wild)if(!e.dead&&!e.capturing)for(const k of STATUS_KEYS)if(e.status[k]>0)fx.status(e.mesh.position,k,simTime,aimHeight(e));
    for(const k of STATUS_KEYS)if(playerStatus[k]>0)fx.status(player.position,k,simTime);
  }}
  aimArc.visible=sphereAiming&&started&&!paused;
  if(aimArc.visible){
    player.updateMatrixWorld(true);const from=player.userData.rig.sockets.throw.getWorldPosition(new THREE.Vector3()),target=findTarget(20);
    const to=target?palCenter(target):player.position.clone().add(new THREE.Vector3(-Math.sin(yaw)*14,.9,-Math.cos(yaw)*14));
    for(let i=0;i<=32;i++){const t=i/32;aimPositions[i*3]=lerp(from.x,to.x,t);aimPositions[i*3+1]=lerp(from.y,to.y,t)+Math.sin(t*Math.PI)*1.7;aimPositions[i*3+2]=lerp(from.z,to.z,t);}
    aimGeometry.attributes.position.needsUpdate=true;aimArc.computeLineDistances();
  }
}
function updateWild(dt){
  for(const e of wild){
    if(e.dead){
      if(simTime>e.respawnAt){if(e.catalogSeed!=null&&naturalCatalog.length){e.catalogSeed++;replaceWildModel(e,naturalCatalog[(e.catalogSeed+state.day*23)%naturalCatalog.length].id);}e.dead=false;e.hp=e.maxHp;e.x=e.homeX;e.z=e.homeZ;e.mesh.visible=true;e.aggro=0;e.action=null;e.status=freshStatus();e.mesh.scale.copy(e.baseScale);}
      else{const deathAge=simTime-e.defeatedAt;if(deathAge<.7){animatePal(e.mesh,simTime+e.phase,0,false,{dead:clamp(deathAge/.7,0,1)});}else e.mesh.visible=false;continue;}
    }
    if(e.capturing)continue;
    for(const k of STATUS_KEYS)e.status[k]=Math.max(0,(e.status[k]||0)-dt);
    if(e.status.burn>0||e.status.poison>0){e.status.tick=(e.status.tick||0)+dt;if(e.status.tick>=1){e.status.tick=0;damagePal(e,(e.status.burn>0?(e.status.burnPower||e.status.power||1.2):0)+(e.status.poison>0?(e.status.poisonPower||1.2):0),true,{dot:true});}}else e.status.tick=0;
    if(e.dead)continue;
    if(e.status.freeze>0||e.status.shock>0){e.speed=0;animatePal(e.mesh,simTime+e.phase,0,false,{hit:.12});continue;}
    e.attackCooldown=Math.max(0,e.attackCooldown-dt);e.aggro=Math.max(0,e.aggro-dt);e.decision-=dt;
    if(e.hitFlash>0)e.hitFlash=Math.max(0,e.hitFlash-dt);
    if(e.action&&advanceAction(e.action,dt))e.action=null;
    const d=dist(e,player.position);let moving=false,speed=0;
    if(e.boss&&d<15&&started)e.aggro=5;
    if(e.aggro>0&&started){
      const dx=player.position.x-e.x,dz=player.position.z-e.z;e.angle=Math.atan2(dx,dz);
      const skill=skillFor(e,d),range=Math.min(skill.range*.64,e.boss?11:8);
      if(d>range&&!e.action){speed=e.boss?Math.min(3,species(e.species).speed):Math.max(1.5,species(e.species).speed*1.22);moving=true;}
      else if(e.attackCooldown<=0&&!e.action){
        startPalAction(e,null,skill,false);
      }
      if(d>28)e.aggro=0;
    }else{
      if(e.decision<=0){e.decision=2+Math.random()*4;e.angle+=Math.random()*2-1;e.wander=Math.random()>.35;}
      if(Math.hypot(e.x-e.homeX,e.z-e.homeZ)>8)e.angle=Math.atan2(e.homeX-e.x,e.homeZ-e.z);
      moving=e.wander;speed=e.boss?.55:Math.min(1.6,species(e.species).speed*.32);
    }
    if(e.action)moving=false;if(e.hitFlash>0)speed*=.4;if(e.status.slow>0)speed*=.62;
    if(moving){const nx=e.x+Math.sin(e.angle)*speed*dt,nz=e.z+Math.cos(e.angle)*speed*dt;if(isInland(nx,nz,3)){e.x=nx;e.z=nz;}else e.angle+=Math.PI;}
    e.speed=moving?speed:0;e.mesh.position.set(e.x,terrainHeight(e.x,e.z),e.z);e.mesh.rotation.y=faceAngle(e.mesh.rotation.y,e.angle,Math.min(1,dt*5));animatePal(e.mesh,simTime+e.phase,e.speed,!!e.action,{attackPhase:palActionPhase(e.action),hit:e.hitFlash/.24});
  }
}
function updateOwned(dt){
  const base=getBase();
  for(const o of owned.values()){
    const p=o.record;o.attackCooldown=Math.max(0,o.attackCooldown-dt);if(o.action&&advanceAction(o.action,dt))o.action=null;let targetX,targetZ,moving=false,attacking=false;
    if(p.role==='follow'){
      let enemy=wild.find(e=>!e.dead&&!e.capturing&&e.aggro>0&&dist(e,player.position)<16);
      if(enemy){targetX=enemy.x;targetZ=enemy.z;const d=Math.hypot(o.mesh.position.x-targetX,o.mesh.position.z-targetZ);
        const skill=skillFor(o,d);
        if(d<skill.range*.75&&o.attackCooldown<=0&&!o.action){attacking=true;o.mesh.rotation.y=Math.atan2(enemy.x-o.mesh.position.x,enemy.z-o.mesh.position.z);startPalAction(o,enemy,skill,true);}
        if(d<3){targetX=o.mesh.position.x;targetZ=o.mesh.position.z;}
      }else{targetX=player.position.x+Math.cos(yaw)*1.7+Math.sin(yaw)*1.8;targetZ=player.position.z-Math.sin(yaw)*1.7+Math.cos(yaw)*1.8;}
      if(Math.hypot(o.mesh.position.x-player.position.x,o.mesh.position.z-player.position.z)>30)o.mesh.position.set(player.position.x+2,player.position.y,player.position.z+2);
    }else if(o.delivery){
      targetX=base.x+2;targetZ=base.z+2;o.workName='운반 중';
      if(Math.hypot(o.mesh.position.x-targetX,o.mesh.position.z-targetZ)<1.8){creditOutput(o.delivery);o.delivery=null;delete p.cargo;floatingText('운반 완료',o.mesh.position.clone().add(new THREE.Vector3(0,1.5,0)),'#b6f5d1');}
    }else{
      const types=species(p.species).workTypes||[];
      const stations=state.buildings.filter(b=>workTaskFor(types,b));const index=state.pals.filter(p=>p.role==='work').findIndex(p=>p.id===o.record.id);
      const station=stations.length?stations[index%stations.length]:null;
      const task=station?workTaskFor(types,station):null;
      o.workName=task?({planting:'파종',watering:'물 주기',gathering:'수확',lumbering:'벌목',mining:'채광',kindling:'불 피우기',transport:'운반'}[task]):'작업 대기';
      targetX=station?station.x+1.5:base.x+4+Math.sin(o.phase)*2;targetZ=station?station.z+1:base.z+Math.cos(o.phase)*4;
      const atWork=!!task&&Math.hypot(o.mesh.position.x-targetX,o.mesh.position.z-targetZ)<2;
      if(atWork)o.workTimer+=dt*(1+Math.max(0,(species(p.species).workLevels?.[task]||1)-1)*.18);else o.workTimer=0;
      if(o.workTimer>=(task==='transport'?1:station?.type==='farm'?3:task==='kindling'?4:12)){o.workTimer=0;
        if(task==='transport'){o.delivery=takeOutput(station);p.cargo=o.delivery;}
        else if(task==='planting')station.farmStage=1;
        else if(task==='watering'){station.farmStage=2;station.growTime=0;}
        else if(task==='kindling'){station._heated=6;if(state.options.effects)fx.burst('fire',station._mesh.position.clone().add(new THREE.Vector3(0,.7,0)),0xffb64b,.3);}
        else if(task){const type=task==='lumbering'?'wood':task==='mining'?'stone':'berry',n=task==='gathering'?6:3;station.output??={};station.output[type]=(station.output[type]||0)+n;if(task==='mining')station.output.crystal=(station.output.crystal||0)+1;if(task==='gathering')station.farmStage=0;floatingText(`${RESOURCE_NAMES[type]} ${n} 생산`,o.mesh.position.clone().add(new THREE.Vector3(0,1.7,0)),'#86f6c4');}
      }
      attacking=atWork;
    }
    const dx=targetX-o.mesh.position.x,dz=targetZ-o.mesh.position.z,d=Math.hypot(dx,dz);moving=d>.8&&!o.action;
    if(moving){const speciesSpeed=species(p.species).speed;const speed=(p.role==='follow'?Math.min(Math.max(4.6,speciesSpeed*1.7),2+d):Math.min(3.4,1.4+speciesSpeed*.45))*(o.delivery?.82:1);const step=Math.min(d,speed*dt);o.mesh.position.x+=dx/d*step;o.mesh.position.z+=dz/d*step;o.mesh.rotation.y=faceAngle(o.mesh.rotation.y,Math.atan2(dx,dz),Math.min(1,dt*8));o.speed=speed;}else o.speed=0;
    o.cargoMesh.visible=!!o.delivery;
    o.mesh.position.y=terrainHeight(o.mesh.position.x,o.mesh.position.z);animatePal(o.mesh,simTime+o.phase,o.speed,!!o.action,{attackPhase:palActionPhase(o.action),work:p.role==='work'&&attacking,carry:!!o.delivery});
  }
}
function updateCamera(dt,instant=false){
  const aiming=bowDrawing||sphereAiming||playerAction?.kind==='ranged';
  const shoulder=aiming?.85:.65,aimOffset=aiming?-2.1:0;
  const wanted=new THREE.Vector3(player.position.x+Math.sin(yaw)*Math.cos(pitch)*(cameraDistance+aimOffset)+Math.cos(yaw)*shoulder,terrainHeight(player.position.x,player.position.z)+1.5+Math.sin(pitch)*(cameraDistance+aimOffset),player.position.z+Math.cos(yaw)*Math.cos(pitch)*(cameraDistance+aimOffset)-Math.sin(yaw)*shoulder);
  wanted.y=Math.max(wanted.y,terrainHeight(wanted.x,wanted.z)+1.5);camera.position.lerp(wanted,instant?1:1-Math.exp(-dt*14));
  cameraShake=Math.max(0,cameraShake-dt*.65);const shake=state.options.shake?cameraShake:0;
  camera.position.x+=Math.sin(simTime*93)*shake;camera.position.y+=Math.cos(simTime*81)*shake*.6;
  camera.lookAt(player.position.x-Math.sin(yaw)*2.8+Math.cos(yaw)*shoulder,player.position.y+1.2,player.position.z-Math.cos(yaw)*2.8-Math.sin(yaw)*shoulder);
  const fov=57+(moveSpeed>6?3:0)-(aiming?8:0);camera.fov=lerp(camera.fov,fov,Math.min(1,dt*7));camera.updateProjectionMatrix();
  sunlight.position.set(player.position.x-22,45,player.position.z+26);sunlight.target.position.set(player.position.x,0,player.position.z);
}

function updateUI(){
  $('hp-bar').style.width=`${state.player.hp}%`;$('hp-label').textContent=`${Math.ceil(state.player.hp)} / 100`;
  $('stamina-bar').style.width=`${state.player.stamina}%`;$('food-bar').style.width=`${state.player.food}%`;$('level-label').textContent=`LV. ${state.player.level}`;$('exp-bar').style.width=`${state.player.xp/xpNeeded(state.player.level)*100}%`;
  const counts=[state.inventory.arrow,null,null,state.inventory.sphere,state.inventory.berry];document.querySelectorAll('[data-slot]').forEach(el=>{const s=+el.dataset.slot;el.classList.toggle('active',s===slot);el.classList.toggle('selected',s===slot);const n=el.querySelector('[data-count]');if(n)n.textContent=counts[s]??'∞';});
  const f=state.pals.find(p=>p.role==='follow');$('companion-name').textContent=f?species(f.species).name:'함께할 팰을 찾아보세요';$('companion-state').textContent=f?`LV. ${f.level} · ${getPalSkill(f.species).name} · T 회수`:'Q 눌러 조준 · 놓아 포획';
  if(f?.species!==companionPortrait){companionPortrait=f?.species;document.querySelector('.companion-icon').innerHTML=f?palPortrait(f.species,{compact:true}):'<svg class="icon filled"><use href="#i-paw"/></svg>';}
  currentTarget=findTarget(24);nearestResource=nearResource(3.5);
  const target=started&&!paused&&!buildType?currentTarget:null;
  $('target-card').hidden=!target;targetRing.visible=!!target;
  if(target){$('target-name').textContent=species(target.species).name;$('target-level').textContent=`${target.boss?'ALPHA · ':''}LV. ${target.level}`;$('target-health').style.width=`${target.hp/target.maxHp*100}%`;$('target-chance').textContent=sphereAiming?`${Math.round(chanceFor(target)*100)}%${isBackCapture(target,player.position)?' · BACK BONUS':''}`:target.action?.skill?target.action.skill.name:`${species(target.species).element} · ${Math.round(dist(target,player.position))}m${STATUS_KEYS.some(k=>target.status[k]>0)?' · '+STATUS_KEYS.filter(k=>target.status[k]>0).map(k=>STATUS_LABELS[k]).join(' · '):''}`;targetRing.position.set(target.x,terrainHeight(target.x,target.z)+.06,target.z);targetRing.scale.setScalar(collisionRadius(target)*1.25);targetRing.material.color.setHex(sphereAiming?0xffd477:0xdff8f0);}
  $('reticle').classList.toggle('bow-drawing',bowDrawing);$('reticle').classList.toggle('sphere-aiming',sphereAiming);$('reticle').style.setProperty('--charge',`${Math.round(bowCharge/.8*360)}deg`);
  let hint='';
  if(started&&!paused){
    if(buildType)hint=`${BUILDINGS[buildType].name} · ${buildValid?'E / 클릭 설치':'설치할 공간이 필요합니다'} · R 회전 · Esc 취소`;
    else if(sphereAiming)hint=target?'놓아서 투척 · Esc 취소':'팰에게 조준 · Esc 취소';
    else if(bowDrawing)hint=`활 시위 ${Math.round(bowCharge/.8*100)}% · 놓아서 발사`;
    else if(nearestResource)hint=`E 채집 · ${RESOURCE_NAMES[nearestResource.type]}`;
    else{const b=nearBuilding();if(b)hint=`E ${hasOutput(b)?'생산 자원 수거':BUILDINGS[b.type].name}`;else if(target)hint=`${coarse?'공격 길게 누르기 · 포획 누른 뒤 놓기':'왼쪽 버튼 당겨서 사격 · Q 조준 후 놓기'}`;}
  }
  if(hint!==lastActionHint){$('interact-hint').textContent=hint;$('interact-hint').hidden=!hint;lastActionHint=hint;}
  const hour=Math.floor(state.worldTime*24),minute=Math.floor(state.worldTime*24%1*60);$('time-label').textContent=`${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')}`;$('day-label').textContent=`DAY ${String(state.day).padStart(2,'0')}`;$('coords').textContent=`${Math.round(player.position.x)}, ${Math.round(-player.position.z)}`;
  const headings=['N','NE','E','SE','S','SW','W','NW'];const heading=(((-yaw/(Math.PI*2)*360)%360)+360)%360;$('compass').innerHTML=`<span>${headings[(Math.round(heading/45)+7)%8]}</span><b>${headings[Math.round(heading/45)%8]}</b><span>${headings[(Math.round(heading/45)+1)%8]}</span>`;
  $('quest-list').innerHTML=QUESTS.map(q=>{const v=Math.min(q.goal,questValue(state,q));return `<li class="${v>=q.goal?'complete':''}"><span class="quest-check">${v>=q.goal?'✓':''}</span><span>${q.name}<small>${q.hint}</small></span><b>${v}/${q.goal}</b></li>`;}).join('');
  $('quest-title').textContent=`목표 ${state.questsClaimed.length}/${QUESTS.length}`;
  $('entity-label').textContent=`팰 ${wild.filter(e=>!e.dead).length+owned.size} · ${renderer.info.render.calls} draws`;
  if($('motion-label'))$('motion-label').textContent=playerStatus.freeze>0?'빙결':capture?'포획':sphereAiming?'투척 조준':bowDrawing?'활 시위':playerAction?({ranged:'사격',melee:'공격',gather:'채집',throw:'투척',eat:'먹기'}[playerAction.kind]||'행동'):moveSpeed>.1?'이동':'대기';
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
function setSlot(n){if(capture||playerAction)return;if(slot===n)return;cancelAim();slot=n;setPlayerTool(player,slot);sound('click');updateUI();}
function resize(){const w=$('viewport').clientWidth,h=$('viewport').clientHeight;if(!w||!h)return;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();}
new ResizeObserver(resize).observe($('viewport'));

// Mouse and touch use the same actions; the camera never requires pointer lock.
let cameraDrag=null,joystickPointer=null,joystickOrigin={x:0,y:0},heldAttack=false,heldGather=false;
const attackPointers=new Set(),gatherPointers=new Set(),capturePointers=new Set();
function releaseActionPointer(e){const wasAttack=attackPointers.delete(e.pointerId),wasCapture=capturePointers.delete(e.pointerId);gatherPointers.delete(e.pointerId);heldAttack=attackPointers.size>0;heldGather=gatherPointers.size>0;if(e.type==='pointercancel'){if(wasAttack||wasCapture)cancelAim();return;}if(wasAttack&&!heldAttack){if(slot===3)releaseCaptureAim();else releaseBow();}if(wasCapture&&!capturePointers.size)releaseCaptureAim();}
function clearInput(){keys.clear();attackPointers.clear();gatherPointers.clear();capturePointers.clear();heldAttack=heldGather=false;cameraDrag=null;releaseJoystick();cancelAim();}
const canvas=renderer.domElement;
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('pointerdown',e=>{
  if(!started||paused)return;canvas.focus({preventScroll:true});
  if(e.button===2||e.pointerType==='touch'){cameraDrag={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);}
  else if(e.button===0){attackPointers.add(e.pointerId);heldAttack=true;canvas.setPointerCapture(e.pointerId);attack();}
});
canvas.addEventListener('pointermove',e=>{if(cameraDrag?.id===e.pointerId){const dx=e.clientX-cameraDrag.x,dy=e.clientY-cameraDrag.y;yaw-=dx*.005*state.options.sensitivity;pitch=clamp(pitch+dy*.004*state.options.sensitivity,.15,1.15);cameraDrag.x=e.clientX;cameraDrag.y=e.clientY;}});
const releasePointer=e=>{if(cameraDrag?.id===e.pointerId)cameraDrag=null;releaseActionPointer(e);};canvas.addEventListener('pointerup',releasePointer);canvas.addEventListener('pointercancel',releasePointer);
canvas.addEventListener('wheel',e=>{e.preventDefault();cameraDistance=clamp(cameraDistance+e.deltaY*.012,6,19);},{passive:false});
window.addEventListener('pointerup',releaseActionPointer);window.addEventListener('pointercancel',releaseActionPointer);
window.addEventListener('blur',clearInput);
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearInput();save();}});
window.addEventListener('pagehide',save);
window.addEventListener('keydown',e=>{
  if(e.code==='Escape'&&modalType){closeModal();return;}
  if(modalType)return;
  if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
  if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();
  if(e.code==='Escape'){if(modalType)closeModal();else if(bowDrawing||sphereAiming)cancelAim();else if(buildType)cancelBuild();else if(started)openModal('settings');return;}
  if(e.code==='KeyH'&&!e.repeat){toggleHUD();return;}
  if(!started){if(e.code==='Enter')startGame();return;}if(e.repeat)return;
  if(e.code==='KeyB'){openModal('build');return;}if(e.code==='Tab'||e.code==='KeyI'){e.preventDefault();openModal('bag');return;}if(e.code==='KeyP'){openModal('deck');return;}if(e.code==='KeyM'){openModal('map');return;}
  if(paused)return;keys.add(e.code);
  if(/^Digit[1-5]$/.test(e.code))setSlot(+e.code.slice(-1)-1);
  if(e.code==='KeyQ')beginCaptureAim();if(e.code==='KeyE')interact();if(e.code==='Space')jump();if(e.code==='KeyC')dodge();if(e.code==='KeyT')toggleCompanion();if(e.code==='KeyR'&&buildType)buildRotation+=Math.PI/2;
});
window.addEventListener('keyup',e=>{keys.delete(e.code);if(e.code==='KeyQ')releaseCaptureAim();});
const joystick=$('joystick');
joystick.addEventListener('pointerdown',e=>{e.preventDefault();if(joystickPointer!==null)return;joystickPointer=e.pointerId;joystick.setPointerCapture(e.pointerId);const r=joystick.getBoundingClientRect();joystickOrigin={x:r.left+r.width/2,y:r.top+r.height/2};moveJoystick(e);});
function moveJoystick(e){if(e.pointerId!==joystickPointer)return;const dx=e.clientX-joystickOrigin.x,dy=e.clientY-joystickOrigin.y,d=Math.hypot(dx,dy),max=joystick.clientWidth*.32;stick.x=dx/Math.max(max,d);stick.y=dy/Math.max(max,d);$('joystick-knob').style.transform=`translate(${stick.x*max}px,${stick.y*max}px)`;}
joystick.addEventListener('pointermove',moveJoystick);
function releaseJoystick(e){if(e&&e.pointerId!==joystickPointer)return;joystickPointer=null;stick.x=0;stick.y=0;$('joystick-knob').style.transform='translate(0,0)';}
joystick.addEventListener('pointerup',releaseJoystick);joystick.addEventListener('pointercancel',releaseJoystick);
document.querySelectorAll('[data-action]').forEach(el=>{
  el.addEventListener('pointerdown',e=>{e.preventDefault();el.setPointerCapture(e.pointerId);const action=el.dataset.action;if(action==='attack'){attackPointers.add(e.pointerId);heldAttack=true;attack();}if(action==='interact'){gatherPointers.add(e.pointerId);heldGather=true;interact();}if(action==='capture'){capturePointers.add(e.pointerId);beginCaptureAim();}if(action==='jump')jump();if(action==='dodge')dodge();if(action==='companion')toggleCompanion();});
  el.addEventListener('pointerup',releaseActionPointer);el.addEventListener('pointercancel',releaseActionPointer);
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
if($('btn-hud'))$('btn-hud').onclick=toggleHUD;
function toggleHUD(){hudHidden=!hudHidden;document.body.classList.toggle('hud-hidden',hudHidden);$('btn-hud')?.setAttribute('aria-pressed',String(hudHidden));}
document.querySelectorAll('[data-fx]').forEach(el=>el.onclick=()=>{
  const type=el.dataset.fx,pos=player.position.clone().add(new THREE.Vector3(-Math.sin(yaw)*3,type==='dust'?.05:1.1,-Math.cos(yaw)*3));
  const color={fire:0xff9544,water:0x60e4ff,ice:0xa6edff,leaf:0x9ae75d,capture:0xffd778,electric:0xffe37c,ground:0xba905e,dark:0xc38aee,dragon:0xab83ff,poison:0xbdf379}[type]||0xffe1a5;
  if(type==='dust')fx.dust(pos,2);else fx.burst(type==='capture'?'success':type,pos,color,1);
  sound(type==='capture'?'capture':'hit');
});

function runCheat(type){
  if(type==='resources'){for(const k of ['wood','stone','crystal','berry'])state.inventory[k]+=100;toast('재료 각 +100');}
  if(type==='spheres'){state.inventory.sphere+=50;state.inventory.arrow+=200;toast('스피어 +50 · 화살 +200');}
  if(type==='heal'){state.player.hp=state.player.stamina=state.player.food=100;toast('모든 생존 수치 회복');}
  if(type==='spawn'){spawnCatalogPal($('spawn-species').value||'wool');return;}
  if(type==='catalog'){deckUI.tab='all';deckUI.selected=null;openModal('deck');return;}
  if(type==='boss'){const b=world.bossPosition;player.position.set(b.x,terrainHeight(b.x,b.z+12),b.z+12);yaw=0;invulnerable=3;toast('알파 베비뇽에게 이동');}
  if(type==='base'){const b=getBase();player.position.set(b.x,terrainHeight(b.x,b.z+4),b.z+4);yaw=0;invulnerable=3;toast('거점으로 이동');}
  updateUI();save();
}
let debugGroup=null;
function toggleDebug(show){
  if(debugGroup){scene.remove(debugGroup);debugGroup=null;}
  if(!show)return;debugGroup=new THREE.Group();scene.add(debugGroup);
  for(const e of wild){const helper=new THREE.Mesh(new THREE.SphereGeometry(collisionRadius(e),8,6),new THREE.MeshBasicMaterial({color:0xffe981,wireframe:true,transparent:true,opacity:.65}));helper.userData.entity=e;debugGroup.add(helper);}
}

function palArt(id){return palPortrait(id);}
function openModal(type){modalType=type;paused=true;clearInput();$('modal').hidden=false;renderModal();$('modal-close').focus({preventScroll:true});}
function closeModal(){deckMount?.dispose();deckMount=null;palViewer?.clear();modalType=null;paused=false;$('modal').hidden=true;if(started)canvas.focus({preventScroll:true});}
function renderModal(){
  deckMount?.dispose();deckMount=null;palViewer?.clear();$('modal-dialog').classList.toggle('paldeck-dialog',modalType==='deck');
  const titles={deck:'팰 도감',build:'거점 건설',bag:'탐험가의 가방',settings:'설정',guide:'모험 안내',craft:'작업대',base:'거점 관리',map:'바람의 군도',reset:'새로운 모험'};$('modal-title').textContent=titles[modalType]||'';
  let html='';
  if(modalType==='deck'){html='<div id="paldeck-root"></div>';}
  if(modalType==='build'){
    html=`<p class="modal-lead">팰박스를 중심으로 나만의 작은 거점을 만드세요.</p><div class="resource-strip">${['wood','stone','crystal'].map(k=>`<span>${RESOURCE_NAMES[k]} <b>${state.inventory[k]}</b></span>`).join('')}</div><div class="build-grid">${Object.entries(BUILDINGS).map(([id,b])=>`<button class="build-card" data-build="${id}" ${state.buildings.filter(x=>x.type===id).length>=b.limit?'disabled':''}><span class="building-symbol ${id}">${buildingIcon(id)}</span><strong>${b.name}</strong><p>${b.description}</p><small class="${canAfford(state.inventory,b.cost,cheats.resources)?'':'insufficient'}">${costText(b.cost)}</small></button>`).join('')}</div><p class="modal-footnote">선택 후 E 또는 클릭으로 설치 · R 회전 · Esc 취소</p>`;
  }
  if(modalType==='bag'||modalType==='craft'){
    html=`<div class="inventory-grid">${Object.entries(RESOURCE_NAMES).map(([k,name])=>`<div class="inventory-item"><span>${resourceIcon(k)}</span><strong>${name}</strong><b>${state.inventory[k]}</b></div>`).join('')}</div><h3>제작</h3><div class="craft-list">${Object.entries(CRAFTS).map(([id,c])=>`<div class="craft-row"><div><strong>${c.name}</strong><small>${costText(c.cost)}</small></div><button class="primary" data-craft="${id}" ${!canAfford(state.inventory,c.cost,cheats.resources)||!state.buildings.some(b=>b.type==='workbench')?'disabled':''}>제작</button></div>`).join('')}</div>${!state.buildings.some(b=>b.type==='workbench')?'<p class="modal-footnote">스피어·화살 제작에는 거점의 작업대가 필요합니다.</p>':''}<div class="modal-actions"><button data-eat>열매 먹기 · 체력 +15</button><button data-save>저장하기</button></div>`;
  }
  if(modalType==='base'){
    html=`<div class="modal-stat-row"><div><small>건설물</small><b>${state.buildings.length}</b></div><div><small>작업 중인 팰</small><b>${state.pals.filter(p=>p.role==='work').length}</b></div><div><small>벌목·채광 주기</small><b>12초</b></div></div><p class="modal-lead">큐룰리스는 파종·벌목, 펭키는 물 주기, 까부냥은 채광·수확을 맡습니다. 농장은 파종·물 주기·성장·수확 순서로 생산합니다. 도로롱 등 운반 팰이 생산물을 거점으로 옮기거나, 직접 E로 수거할 수 있습니다.</p><div class="pal-grid">${ownedCards()}</div><button class="primary" data-open="build">건설물 추가</button>`;
  }
  if(modalType==='settings'){
    html=`<div class="settings-list"><label><span>효과음</span><input id="setting-sound" type="checkbox" ${state.options.sound?'checked':''}></label><label><span>그래픽 품질</span><select id="setting-quality"><option value="low" ${state.options.quality==='low'?'selected':''}>가볍게</option><option value="balanced" ${state.options.quality==='balanced'?'selected':''}>균형</option><option value="high" ${state.options.quality==='high'?'selected':''}>높음</option></select></label><label><span>렌더링 해상도</span><select id="setting-resolution">${[.75,1,1.25].map(n=>`<option value="${n}" ${state.options.renderScale===n?'selected':''}>${Math.round(n*100)}%</option>`).join('')}</select></label><label><span>전투·포획 FX</span><input id="setting-effects" type="checkbox" ${state.options.effects?'checked':''}></label><label><span>타격 시 화면 흔들림</span><input id="setting-shake" type="checkbox" ${state.options.shake?'checked':''}></label><label><span>시점 감도</span><input id="setting-sensitivity" aria-label="시점 감도" type="range" min="0.4" max="2" step="0.1" value="${state.options.sensitivity}"></label></div><div class="modal-actions"><button data-open="guide">조작 안내</button><button data-save>지금 저장</button><button data-export>저장 내보내기</button></div><p class="modal-footnote">H: HUD 표시 전환 · 브라우저 자동 저장 · 메뉴를 열면 일시 정지</p><div class="about-line">PALWORLD WEB · 바람의 군도<br><span>팰월드 캐릭터를 참고해 재제작한 팬 프로젝트 · 싱글 플레이</span></div>`;
  }
  if(modalType==='guide'){
    html=`<p class="modal-lead">자원을 모으고, 팰과 친구가 되어 섬의 유적에 도전하세요.</p><div class="guide-grid">${[['W A S D','이동'],['Shift','달리기'],['Space','점프'],['C','회피'],['왼쪽 버튼 유지·해제','활 당기기 / 발사'],['우클릭 드래그','카메라 회전'],['휠','카메라 거리'],['Q 유지·해제','스피어 조준 / 투척'],['E','채집 / 상호작용'],['1–5','장비 변경'],['T','동료 소환 / 회수'],['B · Tab · P','건설 · 가방 · 도감']].map(([k,v])=>`<div><kbd>${k}</kbd><span>${v}</span></div>`).join('')}</div><div class="guide-note"><strong>모바일</strong><p>왼쪽 스틱으로 이동하고 빈 화면을 드래그해 둘러보세요. 공격 버튼을 길게 누르고 놓으면 활을 쏩니다. 포획 버튼도 누르면 조준하고 놓으면 던집니다. 스틱을 끝까지 밀면 달립니다.</p></div><div class="guide-note"><strong>첫 번째 목표</strong><p>나무와 돌 곁에서 채집 → 팰을 공격해 체력 감소 → 스피어 포획 → 팰박스 건설 → 도감에서 작업 배치. 북동쪽 지도 표식은 알파 베비뇽입니다.</p></div>`;
  }
  if(modalType==='map'){
    html='<p class="modal-lead">초원에서 준비를 마친 뒤 북동쪽 알파 베비뇽이 있는 초원으로 향하세요.</p><canvas id="large-map" width="560" height="460" aria-label="섬 전체 지도"></canvas><div class="map-legend"><span>● 탐험가</span><span class="mint">■ 거점</span><span class="gold">● 야생 팰</span><span class="purple">● 알파 베비뇽</span></div>';
  }
  if(modalType==='reset')html='<p class="modal-lead">현재 브라우저의 진행 상황을 초기화하고 새로운 모험을 시작합니다.</p><div class="modal-actions"><button data-close>돌아가기</button><button class="danger" id="confirm-reset">초기화 후 시작</button></div>';
  $('modal-content').innerHTML=html;
  bindModal();if(modalType==='map')drawLargeMap();if(modalType==='deck')mountCatalog();
}
function ownedCards(){
  if(!state.pals.length)return '<div class="empty-state"><div class="empty-orb"></div><h3>첫 만남을 기다리고 있어요</h3><p>야생 팰을 약화시킨 뒤 Q로 스피어를 던져 보세요.</p></div>';
  return state.pals.map(p=>{const s=species(p.species);return `<article class="pal-card"><div class="pal-portrait" style="--pal-color:${hex(s.color)}">${palArt(p.species)}<span class="pal-element">${s.element}</span></div><div class="pal-card-info"><small>LV. ${p.level} · ${p.role==='follow'?'동행 중':p.role==='work'?'작업 중':'보관 중'}</small><h3>${s.name}</h3><small>${s.english}</small><p>${s.work}</p><span class="skill-label">${getPalSkill(s.id).name}</span>${p.role==='work'?`<small class="work-state">${owned.get(p.id)?.workName||'작업 대기'}</small>`:''}<div class="pal-actions"><button data-role="follow" data-pal="${p.id}" class="${p.role==='follow'?'active':''}">동행</button><button data-role="work" data-pal="${p.id}" class="${p.role==='work'?'active':''}" ${!hasBase()||!s.workTypes?.length?'disabled':''}>작업</button><button data-role="box" data-pal="${p.id}" class="${p.role==='box'?'active':''}">보관</button></div></div></article>`;}).join('');
}
function buildingIcon(id){const paths={palbox:'M8 8h16v18H8z M12 4h8v4 M12 13h8 M12 18h8 M13 26v3m6-3v3',workbench:'M4 12h24v5H4z M8 17v12m16-12v12 M9 8l7 4 8-8',campfire:'M6 27l20-5M6 22l20 5M16 3c5 9 9 12 5 17-2 4-9 4-11-1-3-6 4-9 6-16z',farm:'M4 25h24M8 20V9m8 11V5m8 15V9M8 13l-4-4m12 1l5-5m3 9l4-4',lumber:'M16 3L6 15h5l-7 8h10v7h4v-7h10l-7-8h5z',stonepit:'M4 25l4-15 12-6 9 17-8 7z M8 10l13 18m-1-24l1 24'};return `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[id]}"/></svg>`;}
function resourceIcon(k){return buildingIcon(k==='wood'?'lumber':k==='stone'||k==='crystal'?'stonepit':k==='berry'?'farm':k==='sphere'?'palbox':'workbench');}
function bindModal(){
  $('modal-content').querySelectorAll('[data-build]').forEach(el=>el.onclick=()=>chooseBuilding(el.dataset.build));
  $('modal-content').querySelectorAll('[data-role]').forEach(el=>el.onclick=()=>setRole(el.dataset.pal,el.dataset.role));
  $('modal-content').querySelectorAll('[data-craft]').forEach(el=>el.onclick=()=>craft(el.dataset.craft));
  $('modal-content').querySelectorAll('[data-open]').forEach(el=>el.onclick=()=>openModal(el.dataset.open));
  $('modal-content').querySelector('[data-close]')?.addEventListener('click',closeModal);
  $('modal-content').querySelector('[data-eat]')?.addEventListener('click',()=>{closeModal();eat();});
  $('modal-content').querySelectorAll('[data-save]').forEach(el=>el.onclick=()=>{save();toast('모험을 저장했습니다.','success');});
  $('modal-content').querySelector('[data-export]')?.addEventListener('click',()=>{save();const blob=new Blob([localStorage.getItem(SAVE_KEY)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='windrise-save.json';a.click();URL.revokeObjectURL(a.href);});
  $('confirm-reset')?.addEventListener('click',()=>{resetting=true;localStorage.removeItem(SAVE_KEY);location.reload();});
  $('setting-sound')?.addEventListener('change',e=>{state.options.sound=e.target.checked;save();});
  $('setting-quality')?.addEventListener('change',e=>{state.options.quality=e.target.value;applyQuality();save();});
  $('setting-resolution')?.addEventListener('change',e=>{state.options.renderScale=+e.target.value;applyQuality();save();});
  $('setting-effects')?.addEventListener('change',e=>{state.options.effects=e.target.checked;if(!e.target.checked)fx.clear();save();});
  $('setting-shake')?.addEventListener('change',e=>{state.options.shake=e.target.checked;save();});
  $('setting-sensitivity')?.addEventListener('input',e=>state.options.sensitivity=+e.target.value);
  $('modal-content').querySelectorAll('[data-deck-tab]').forEach(el=>el.onclick=()=>{document.querySelectorAll('[data-deck-tab]').forEach(b=>b.classList.toggle('active',b===el));$('deck-cards').innerHTML=el.dataset.deckTab==='owned'?ownedCards():PAL_SPECIES.map(s=>`<article class="pal-card"><div class="pal-portrait" style="--pal-color:${hex(s.color)}">${palArt(s.id)}<span class="pal-element">${s.element}</span></div><div class="pal-card-info"><small>${state.pals.some(p=>p.species===s.id)?'발견 완료':'미포획'}</small><h3>${s.name}</h3><small>${s.english}</small><p>${s.description}</p><span class="skill-label">${getPalSkill(s.id).name}</span><small>원작 작업 적성 · ${s.work}</small></div></article>`).join('');$('deck-cards').querySelectorAll('[data-role]').forEach(b=>b.onclick=()=>setRole(b.dataset.pal,b.dataset.role));});
}
function drawLargeMap(){
  const c=$('large-map'),ctx=c.getContext('2d');ctx.fillStyle='#173e4b';ctx.fillRect(0,0,c.width,c.height);ctx.save();ctx.translate(280,230);ctx.scale(2.7,2.7);ctx.beginPath();
  for(let i=0;i<=140;i++){let a=i/140*Math.PI*2,r=50;for(let q=40;q<78;q++)if(isInland(Math.cos(a)*q,Math.sin(a)*q))r=q;const x=Math.cos(a)*r,z=Math.sin(a)*r;i?ctx.lineTo(x,z):ctx.moveTo(x,z);}ctx.closePath();ctx.fillStyle='#829d6a';ctx.fill();ctx.strokeStyle='#d1c29a';ctx.lineWidth=2;ctx.stroke();
  world.resources.forEach(r=>{ctx.fillStyle=r.type==='wood'?'#345d46':r.type==='crystal'?'#83dcec':'#c4c3a1';ctx.beginPath();ctx.arc(r.x,r.z,.8,0,7);ctx.fill();});
  wild.filter(e=>!e.dead).forEach(e=>{ctx.fillStyle=e.boss?'#d9a6ff':'#f5dc9b';ctx.beginPath();ctx.arc(e.x,e.z,e.boss?3:1.5,0,7);ctx.fill();});
  state.buildings.forEach(b=>{ctx.fillStyle='#72f4d4';ctx.fillRect(b.x-1.5,b.z-1.5,3,3);});ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(player.position.x,player.position.z,2.5,0,7);ctx.fill();ctx.restore();ctx.fillStyle='#e9efe3';ctx.font='14px system-ui';ctx.fillText('N',275,28);ctx.fillStyle='#cbe0c8';ctx.fillText('시작의 초원',245,310);ctx.fillStyle='#edd2ff';ctx.fillText('알파 베비뇽',352,127);
}
function applyQuality(){const q=state.options.quality;const scale=Number(state.options.renderScale)||1;renderer.setPixelRatio(Math.min(devicePixelRatio*scale,q==='low'?1.2:q==='high'?2.5:coarse?1.7:2));renderer.shadowMap.enabled=q!=='low';fx.setQuality(q);resize();}

function simulate(dt){
  simTime+=dt;world.update?.(simTime,dt);updateWild(dt);
  if(started){
    updatePlayer(dt);updateOwned(dt);updateCapture(dt);if(heldAttack)attack();if(heldGather||keys.has('KeyE')){if(nearResource(3.5))gather();}
    updateBuild();state.worldTime+=dt/900;if(state.worldTime>=1){state.worldTime-=1;state.day++;}
    for(const r of world.resources){
      if(r._shake>0){r._shake=Math.max(0,r._shake-dt);r.mesh.rotation.z=Math.sin(r._shake*52)*r._shake*.2;}
      if(r._fall>0){r._fall=Math.max(0,r._fall-dt);r.mesh.rotation.z=(1-r._fall/.65)*1.45;if(r._fall===0)r.mesh.visible=false;}
      if(r.remaining<=0&&simTime>=r.respawnAt){r.remaining=1;r.hp=r.maxHp;r.mesh.visible=true;r.mesh.rotation.z=0;}
    }
    for(const b of state.buildings){if(b.type==='farm'&&b.farmStage===2){b.growTime=(b.growTime||0)+dt;if(b.growTime>=9)b.farmStage=3;}if(b._heated>0)b._heated=Math.max(0,b._heated-dt);}
    for(const b of state.buildings)if(b.type==='campfire'){
      for(const [i,f]of (b._mesh.userData.flames||[]).entries()){f.userData._baseScale??=f.scale.clone();f.scale.copy(f.userData._baseScale);f.scale.y*=1+Math.sin(simTime*8+i*2)*.12;}
    }
    saveTime+=dt;if(saveTime>=8){saveTime=0;save();}
  }
  updateSkillEffects(dt);updateEffects(dt);
  if(debugGroup)debugGroup.children.forEach(h=>{const e=h.userData.entity;h.visible=!e.dead;h.position.copy(e.mesh.position);h.position.y+=aimHeight(e);});
}

function frame(ms){
  requestAnimationFrame(frame);const elapsed=lastTime?Math.max(0,(ms-lastTime)/1000):1/60;let rawdt=Math.min(elapsed,.05);lastTime=ms;frameCount++;fpsTime+=elapsed;
  if(fpsTime>1){$('fps-label').textContent=`${Math.round(frameCount/fpsTime)} FPS`;frameCount=0;fpsTime=0;}
  if(!paused&&!document.hidden){
    accumulator+=Math.min(elapsed,.25)*gameSpeed;let steps=0;const fixed=1/60;
    while(accumulator>=fixed&&steps<15){const slowed=hitPause>0;hitPause=Math.max(0,hitPause-fixed);simulate(slowed?fixed*.18:fixed);accumulator-=fixed;steps++;}
    if(steps===15)accumulator=Math.min(accumulator,fixed);
  }else accumulator=0;
  updateCamera(rawdt);uiTime+=rawdt;if(uiTime>.12){uiTime=0;updateUI();}
  const day=Math.max(.18,Math.sin((state.worldTime-.22)*Math.PI*2)*.5+.5);if(Math.abs(day-daylight)>.01){daylight=day;sunlight.intensity=.6+day*2;ambient.intensity=.8+day*1.1;scene.background?.setHex(0x729fc4).lerp(new THREE.Color(0x8bc9ee),day);scene.fog.color.copy(scene.background);}
  renderer.render(scene,camera);palViewer?.update(rawdt);
}

$('spawn-species').innerHTML=PAL_SPECIES.map(s=>`<option value="${s.id}">${s.dex?'#'+s.dex+' ':''}${s.name}</option>`).join('');
applyQuality();resize();updateCamera(1,true);updateUI();$('loading').hidden=true;
if(state.pals.length||state.buildings.length||state.stats.gathered>0)$('btn-start').textContent='모험 계속하기';
requestAnimationFrame(frame);
// A small read-only snapshot is useful for reproducible development checks.
window.windrise={getState:()=>JSON.parse(JSON.stringify(state,(k,v)=>k.startsWith('_')?undefined:v)),getDiagnostics:()=>({started,paused,fixedHz:60,action:playerAction?.kind||'idle',effects:fx.count,wild:wild.filter(e=>!e.dead).length,owned:owned.size,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,resources:world.resources.length,target:currentTarget?.species,buildType,capturing:!!capture,position:{x:player.position.x,y:player.position.y,z:player.position.z}})};
