import assert from 'node:assert/strict';
import * as THREE from '../Web/vendor/three.module.js';
import {freshState,spend,captureChance,addXP,loadState,SAVE_KEY,BUILDINGS,workTaskFor} from '../Web/game-data.js';
import {terrainHeight,isInland,createWorld} from '../Web/world.js';
import {PAL_SPECIES,createPal,animatePal,createPlayer,animatePlayer,createBuilding} from '../Web/models.js';
import {ACTIONS,actionState,advanceAction,isBackCapture,captureOutcome,elementMultiplier,skillDamage,segmentDistance} from '../Web/combat.js';
import {createEffects} from '../Web/effects.js';

const s=freshState();
const before={...s.inventory};assert.equal(spend(s.inventory,{wood:999}),false);assert.deepEqual(s.inventory,before);
assert.equal(spend(s.inventory,{wood:4,stone:2}),true);assert.equal(s.inventory.wood,before.wood-4);assert.equal(s.inventory.stone,before.stone-2);
const paid={...s.inventory};assert.equal(spend(s.inventory,{wood:9999},true),true);assert.deepEqual(s.inventory,paid);
for(const boss of [false,true]){
  const healthy=captureChance(100,100,boss),weak=captureChance(10,100,boss);
  assert(weak>healthy);assert(healthy>0&&weak<1);assert.equal(captureChance(100,100,boss,1,true),1);
}
assert(addXP(s,600)>1);assert(s.player.xp>=0);
assert.deepEqual(loadState({getItem:()=>'{bad'}),freshState());
const malformed=freshState();malformed.player.hp=-20;malformed.inventory.wood=-20;malformed.pals=[{species:'invalid'}];
const recovered=loadState({getItem:()=>JSON.stringify(malformed)});assert.equal(recovered.player.hp,1);assert.equal(recovered.inventory.wood,0);assert.equal(recovered.pals.length,0);
const saved=freshState();saved.pals=PAL_SPECIES.map(s=>({id:s.id,species:s.id,role:'box',level:3}));
saved.pals[0].role='work';saved.pals[0].cargo={wood:3};saved.buildings=[{type:'farm',x:0,z:10,farmStage:2,growTime:4,output:{berry:6}}];
const restored=loadState({getItem:()=>JSON.stringify(saved)});assert.equal(restored.pals.length,PAL_SPECIES.length);assert.deepEqual(restored.pals[0].cargo,{wood:3});assert.equal(restored.buildings[0].farmStage,2);assert.deepEqual(restored.buildings[0].output,{berry:6});
assert(isInland(0,12,3));assert(isInland(28,-33,3));assert(Number.isFinite(terrainHeight(0,12)));assert(!isInland(150,150));
for(const s of PAL_SPECIES.filter(p=>['wool','fox','sprout','water','dragon','cat'].includes(p.id))){const m=createPal(s.id,{boss:s.id==='dragon'});animatePal(m,2,3,true);assert(m.children.length>0);}
const player=createPlayer();animatePlayer(player,2,4,true);assert(player.children.length>0);
for(const type of Object.keys(BUILDINGS))assert(createBuilding(type).children.length>0);
const scene=new THREE.Scene(),world=createWorld(scene);assert(world.resources.length>=40);world.update(10,1/60);
assert(world.resources.every(r=>Number.isFinite(r.x)&&Number.isFinite(r.z)&&r.maxHp>0&&r.mesh.isObject3D));
for(const kind of Object.keys(ACTIONS)){
  for(const fps of [30,60,144]){
    let hits=0;const action=actionState(kind,()=>hits++),before=action.duration*action.impact-.001;
    assert.equal(advanceAction(action,before),false);assert.equal(hits,0,`${kind} must not hit during anticipation`);
    advanceAction(action,.002);assert.equal(hits,1,`${kind} commits at the animation release`);
    for(let t=0;t<1;t+=1/fps)advanceAction(action,1/fps);assert.equal(hits,1,`${kind} damage must be applied once`);
  }
}
assert.equal(isBackCapture({x:0,z:0,angle:0},{x:0,z:-2}),true);
assert.equal(isBackCapture({x:0,z:0,angle:0},{x:0,z:2}),false);
assert.deepEqual(captureOutcome(1,1,false,()=>.5),{success:true,bounce:false,escapeAfter:2});
assert.equal(captureOutcome(.1,1,true,()=>.9).bounce,false,'back throws cannot bounce');
let captured=0;
for(let i=0;i<1000;i++){let first=true;captured+=Number(captureOutcome(.25,1,false,()=>{if(first){first=false;return(i+.5)/1000;}return.2;}).success);}
assert.equal(captured,250,'visual shake and bounce rolls must not alter the catch probability');
assert.equal(elementMultiplier('fire',['grass']),2);assert.equal(elementMultiplier('water',['fire']),2);
assert.equal(elementMultiplier('fire',['water']),.5);assert.equal(elementMultiplier('neutral',['dark']),1);
assert.equal(elementMultiplier('ice',['ice','dragon']),1);assert.equal(skillDamage(10,'fire',['grass'],['fire']),24);
assert.equal(workTaskFor(['mining'],{type:'stonepit'}),'mining');assert.equal(workTaskFor(['watering'],{type:'stonepit'}),null);
assert.equal(workTaskFor(['planting'],{type:'farm',farmStage:0}),'planting');assert.equal(workTaskFor(['planting'],{type:'farm',farmStage:1}),null);
assert.equal(workTaskFor(['watering'],{type:'farm',farmStage:1}),'watering');assert.equal(workTaskFor(['gathering'],{type:'farm',farmStage:3}),'gathering');
assert.equal(workTaskFor(['transport'],{type:'farm',farmStage:2,output:{berry:6}}),'transport');assert.equal(workTaskFor(['transport'],{type:'farm',farmStage:2,output:{berry:0}}),null);
assert.equal(segmentDistance({x:1,y:0,z:1},{x:0,y:0,z:0},{x:2,y:0,z:0}),1);
const fx=createEffects(scene,{limit:40});const point=new THREE.Vector3(0,1,0),camera=new THREE.PerspectiveCamera();
for(const kind of ['hit','wood','stone','capture','fire','water','success'])fx.burst(kind,point,0xffffff,1);
assert(fx.count<=40);for(let i=0;i<180;i++)fx.update(1/60,camera);assert.equal(fx.count,0,'effects must expire completely');
console.log('PASS: full-roster save compatibility, legacy Pal models, timed actions, single-roll capture, rear bounce protection, elemental matchups, work suitability, projectile sweep, bounded FX lifecycle.');
