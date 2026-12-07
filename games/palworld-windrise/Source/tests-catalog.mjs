/**
 * Complete roster regression checks. Run: node tests-catalog.mjs
 * Uses real data, model geometry, animation and FX buffers, without a renderer.
 * No GPU shader compilation, pixel validation, external requests or real FPS.
 */
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import * as THREE from '../Web/vendor/three.module.js';
import {PAL_CATALOG,PAL_BY_ID} from '../Web/pal-catalog.js';
import {PAL_SPECIES,createPal,animatePal,disposePal} from '../Web/models.js';
import {PAL_SKILLS,ELEMENT_SKILLS,getPalSkill,PAL_SKILL_VARIANTS} from '../Web/pal-skills.js';
import {PAL_PORTRAITS,palPortrait} from '../Web/pal-portraits.js';
import {freshState,loadState,SAVE_KEY} from '../Web/game-data.js';
import {createEffects} from '../Web/effects.js';

const results=[],ids=PAL_CATALOG.map(p=>p.id),elements=['neutral','fire','water','grass','electric','ice','ground','dark','dragon'];
const legacy=['wool','fox','sprout','water','dragon','cat'];
const metrics={catalog:PAL_CATALOG.length,naturalSkills:0,defaultSkills:0,skillIdentities:0,modelFamilies:0,structuralSignatures:0,maxModelDraws:0,maxModelTriangles:0,portraitFiles:0,uniquePortraitContents:0,maxFxResidentNodes:0};
async function test(name,fn){try{await fn();results.push({name,status:'passed'});console.log('PASS '+name);}catch(error){results.push({name,status:'failed',error:error.message});console.error('FAIL '+name+'\n'+error.stack);}}
const finite=(values,label)=>{for(const value of values)assert.ok(Number.isFinite(value),label+' must contain finite values');};
const snapshots=root=>{const values=[];root.traverse(node=>values.push(...node.position.toArray(),...node.quaternion.toArray(),...node.scale.toArray()));return values;};

await test('catalog exposes every distinct species and preserves the six stable save IDs',()=>{
  assert.equal(PAL_CATALOG.length,300,'Current roster includes 299 entries plus the flower Gumoss form');
  assert.equal(new Set(ids).size,ids.length,'Catalog IDs must be unique');
  assert.deepEqual(PAL_SPECIES.map(p=>p.id),ids,'The model species list must expose the complete catalog');
  for(const id of legacy)assert.ok(PAL_BY_ID.get(id),id+' legacy ID must survive');
  for(const pal of PAL_CATALOG){
    assert.equal(PAL_BY_ID.get(pal.id),pal);assert.ok(pal.name&&pal.english&&(pal.dex||pal.collab),pal.id+' identity or documented collaboration');
    assert.ok(pal.elements.every(e=>elements.includes(e)),pal.id+' has a recognized element');
    for(const field of['hp','size','speed','radius','aimHeight'])assert.ok(Number.isFinite(pal[field])&&pal[field]>0,pal.id+' '+field);
    if(pal.variantOf)assert.ok(PAL_BY_ID.has(pal.variantOf),pal.id+' variant must reference a real base species');
  }
  assert.equal(PAL_BY_ID.get('gumoss-flower').variantOf,'gumoss');
  assert.deepEqual(PAL_BY_ID.get('astralym').elements,[],'Do not invent an original element for the unavailable Astralym data');
});

await test('all species and carried production survive one complete collection save',()=>{
  const state=freshState();state.pals=ids.map((id,i)=>({id:'catalog-test-'+i,species:id,role:'box',level:1+i%20}));
  state.pals[0].role='work';state.pals[0].cargo={wood:3,stone:2};
  state.buildings=[{id:'catalog-farm',type:'farm',x:0,z:12,farmStage:2,growTime:4,output:{berry:6}}];
  const serialized=JSON.stringify(state),storage={getItem:key=>key===SAVE_KEY?serialized:null};
  const restored=loadState(storage);
  assert.deepEqual(restored.pals.map(p=>p.species),ids,'No six-species filter or former 60-Pal truncation may discard a collected species');
  assert.deepEqual(restored.pals[0].cargo,{wood:3,stone:2});assert.deepEqual(restored.buildings[0].output,{berry:6});
  const bad={...state,pals:[...state.pals,{id:'invalid',species:'not-a-pal',role:'box'}]};
  assert.equal(loadState({getItem:()=>JSON.stringify(bad)}).pals.some(p=>p.species==='not-a-pal'),false);
});

await test('every species has its own skill entry, source status and a supported element',()=>{
  assert.deepEqual(Object.keys(PAL_SKILLS).sort(),[...ids].sort());
  assert.deepEqual(Object.keys(ELEMENT_SKILLS).sort(),[...elements].sort());
  const styles=new Set(['air','fire','water','leaf','ice','electric','ground','dark','dragon','poison','breath']);
  const states=new Set([null,'burn','freeze','shock','slow','blind','poison','wet']),seenElements=new Set(),identities=new Set();
  for(const pal of PAL_CATALOG){
    const action=getPalSkill(pal.id);assert.equal(action.catalogId,pal.id,pal.id+' must not silently use the Lamball fallback');
    assert.equal(action,PAL_SKILLS[pal.id]);assert.ok(Object.isFrozen(action));assert.ok(action.name&&action.english&&action.id);
    assert.equal(action.tuning,'browser-prototype');assert.ok(elements.includes(action.element));seenElements.add(action.element);identities.add(action.id);
    assert.ok(styles.has(action.style),pal.id+' unsupported FX style');assert.ok(states.has(action.status),pal.id+' unsupported status');
    for(const key of['cooldown','windup','recovery','range','speed','power','radius'])assert.ok(Number.isFinite(action[key])&&action[key]>0,pal.id+' '+key);
    assert.ok(Number.isInteger(action.volley)&&action.volley>=1&&action.volley<=5);assert.ok(action.interval>=0&&action.spread>=0);
    assert.ok(action.statusChance>=0&&action.statusChance<=1);assert.ok(action.statusDuration>=0);
    if(action.style==='breath')assert.ok(action.duration>0);
    if(action.selection==='verified-learnset'){
      metrics.naturalSkills++;assert.equal(action.referencePal,pal.english);assert.ok(action.referenceCode&&Number.isInteger(action.learnedAt));assert.match(action.reference,/palcalc/);
    }else{
      metrics.defaultSkills++;assert.equal(action.selection,'elemental-default');assert.equal(action.referencePal,null);assert.equal(action.referenceCode,null);assert.match(action.note,/웹/);
    }
  }
  assert.deepEqual([...seenElements].sort(),[...elements].sort());
  assert.ok(metrics.naturalSkills>=280,'Most species should use a skill present in their actual recorded natural learnset');
  assert.equal(getPalSkill('astralym').elementKnown,false);assert.equal(getPalSkill('astralym').selection,'elemental-default');
  metrics.skillIdentities=identities.size;assert.ok(identities.size>=25,'The full roster should not collapse to the original six skill definitions');
  for(const[id,expected]of Object.entries({wool:['air-cannon',8,2.9],cat:['air-cannon',8,2.7],fox:['ignis-blast',11,3.2],sprout:['wind-cutter',10,3.0],water:['aqua-gun',9,2.7],dragon:['ice-missile',18,4.1]})){
    const s=getPalSkill(id);assert.deepEqual([s.id,s.power,s.cooldown],expected,id+' existing combat tuning must stay stable');
  }
  assert.equal(PAL_SKILL_VARIANTS.foxBreath.style,'breath');assert.equal(PAL_SKILL_VARIANTS.waterBubble.acquisition,'skill-fruit');
});

await test('all 3D models have finite geometry, animated poses and bounded draw cost',()=>{
  const families=new Set(),signatures=new Set(),baseSignatures=new Set(),baseSpecies=PAL_CATALOG.filter(p=>!p.variantOf&&!p.cosmetic);
  let animated=0;
  for(const pal of PAL_CATALOG){
    const model=createPal(pal.id),data=model.userData;
    assert.equal(data.species,pal.id,pal.id+' model identity');assert.ok(data.family&&data.profileKey,pal.id+' model family/profile metadata');
    families.add(data.family);assert.ok(data.radius>0&&data.aimHeight>0);finite(model.scale.toArray(),pal.id+' root scale');
    let draws=0,triangles=0;const hash=createHash('sha256');
    model.updateMatrixWorld(true);
    model.traverse(node=>{
      finite(node.matrixWorld.elements,pal.id+' matrix');
      if(!node.isMesh)return;
      const geometry=node.geometry,position=geometry.getAttribute('position');assert.ok(position?.count>0,pal.id+' geometry exists');
      for(const[name,attribute]of Object.entries(geometry.attributes))finite(attribute.array,pal.id+' '+name);
      if(geometry.index){for(const index of geometry.index.array)assert.ok(index>=0&&index<position.count,pal.id+' valid vertex index');}
      draws+=Array.isArray(node.material)?Math.max(1,geometry.groups.length):1;
      triangles+=(geometry.index?geometry.index.count:position.count)/3;
      // Color and species labels are excluded: recoloring a six-species fallback
      // must not count as a structurally different character.
      hash.update(String(position.count));hash.update(node.matrixWorld.elements.map(x=>Math.round(x*1000)).join(','));
      const stride=Math.max(1,Math.floor(position.array.length/240));
      for(let i=0;i<position.array.length;i+=stride)hash.update(String(Math.round(position.array[i]*1000))+',');
    });
    assert.ok(draws>0&&draws<=32,pal.id+' draw budget: '+draws);assert.ok(triangles>0&&triangles<=45000,pal.id+' triangle budget: '+triangles);
    metrics.maxModelDraws=Math.max(metrics.maxModelDraws,draws);metrics.maxModelTriangles=Math.max(metrics.maxModelTriangles,triangles);
    const signature=hash.digest('hex');signatures.add(signature);if(!pal.variantOf&&!pal.cosmetic)baseSignatures.add(signature);
    const before=snapshots(model);
    for(const[t,speed,attack,action]of[[.2,0,false,{}],[.75,3,false,{}],[1.1,0,true,{attackPhase:.45}],[1.7,0,true,{work:true,carry:true,hit:.3}],[2.4,2,false,{}]]){
      animatePal(model,t,speed,attack,action);model.updateMatrixWorld(true);finite(snapshots(model),pal.id+' animation pose');
      model.traverse(node=>finite(node.matrixWorld.elements,pal.id+' animated matrix'));
    }
    if(snapshots(model).some((n,i)=>Math.abs(n-before[i])>1e-6))animated++;
    const bounds=new THREE.Box3().setFromObject(model),extent=bounds.getSize(new THREE.Vector3());finite([...bounds.min.toArray(),...bounds.max.toArray()],pal.id+' bounds');
    assert.ok(extent.x>0&&extent.y>0&&extent.z>0&&Math.max(...extent.toArray())<40,pal.id+' plausible finite extent');
    disposePal(model);
  }
  metrics.modelFamilies=families.size;metrics.structuralSignatures=signatures.size;
  assert.ok(families.size>=15,'Entire roster needs many body families, not the original six branches');
  assert.ok(baseSignatures.size>=baseSpecies.length*.60,'At least 60% of distinct base species must have distinct non-color model structure');
  assert.ok(animated>=PAL_CATALOG.length*.95,'Nearly all models must visibly change pose across the real animation API');
});

await test('all species resolve to their own existing local portrait assets',async()=>{
  const files=new Set(),hashes=new Set();
  for(const pal of PAL_CATALOG){
    const portrait=PAL_PORTRAITS[pal.id];assert.ok(portrait,pal.id+' explicit portrait record');
    const html=palPortrait(pal.id);assert.ok(html.includes(pal.english),pal.id+' portrait label cannot silently use Lamball');
    const src=html.match(/(?:src|href)="([^"]+)"/)?.[1];assert.ok(src,pal.id+' portrait image URL');
    const url=new URL(src,new URL('../Web/',import.meta.url));assert.equal(url.protocol,'file:',pal.id+' portrait is bundled, not a network dependency');
    const path=fileURLToPath(url),file=await stat(path);assert.ok(file.size>100,pal.id+' image file has content');
    files.add(path);const content=await readFile(path);hashes.add(createHash('sha256').update(content).digest('hex'));
    if(/\.webp$/i.test(path)){assert.equal(content.toString('ascii',0,4),'RIFF');assert.equal(content.toString('ascii',8,12),'WEBP');}
    const compact=palPortrait(pal.id,{compact:true});assert.ok(compact.includes(pal.english),pal.id+' compact portrait identity');
  }
  metrics.portraitFiles=files.size;metrics.uniquePortraitContents=hashes.size;
  assert.ok(files.size>=PAL_CATALOG.length-1,'Only the explicitly cosmetic Gumoss form may share an asset');
  assert.ok(hashes.size>=PAL_CATALOG.length*.95,'Duplicating a handful of fallback files must not pass portrait coverage');
});

await test('all element and status FX preserve caller vectors, expire, and share the fixed pool',()=>{
  const camera=new THREE.PerspectiveCamera(),scene=new THREE.Scene();scene.fog=new THREE.Fog(0x8bc9ee,90,210);
  const fx=createEffects(scene,{limit:180}),pos=new THREE.Vector3(2,1,3),to=new THREE.Vector3(4,2,-3),direction=new THREE.Vector3(0,0,-1);
  const originals=[pos.toArray(),to.toArray(),direction.toArray()],styles=[...new Set(Object.values(PAL_SKILLS).map(s=>s.style))],states=[...new Set(Object.values(PAL_SKILLS).map(s=>s.status).filter(Boolean))];
  const group=scene.children.find(node=>node.name==='Combat and capture FX');assert.ok(group);assert.equal(group.children.filter(n=>n.isPoints).length,2);
  for(const points of group.children.filter(n=>n.isPoints)){
    assert.equal(points.geometry.getAttribute('position').count,180);assert.ok(points.material.uniforms.fogNear&&points.material.uniforms.fogFar);
    for(const source of[points.material.vertexShader,points.material.fragmentShader])for(const[,chunk]of source.matchAll(/#include\s+<([^>]+)>/g))assert.ok(THREE.ShaderChunk[chunk],chunk+' exists in the shipped Three version');
  }
  for(const height of[.4,3]){
    fx.clear();fx.status(pos,'blind',0,height);const buffer=group.children.find(n=>n.isPoints).geometry,positions=buffer.getAttribute('position'),alpha=buffer.getAttribute('aAlpha');
    const visible=Array.from({length:alpha.count},(_,i)=>i).filter(i=>alpha.getX(i)>0);assert.ok(visible.length>0);
    for(const i of visible)assert.ok(Math.abs(positions.getY(i)-(pos.y+height))<1e-5,'Blind FX must follow the actual head height for small and tall units');
  }
  for(const style of styles){
    fx.clear();fx.projectile(style,pos,direction);fx.burst(style,pos);fx.breath(pos,to,style==='dragon'?0xf389dd:0xff963c);fx.lightning(pos,to);
    assert.ok(fx.count>0,style+' emits FX');assert.ok(fx.count<=180);assert.deepEqual([pos.toArray(),to.toArray(),direction.toArray()],originals,style+' cannot mutate caller vectors');
    for(let i=0;i<150;i++)fx.update(1/60,camera);assert.equal(fx.count,0,style+' must expire');
  }
  for(let frame=0;frame<150;frame++){
    for(const style of styles){fx.projectile(style,pos,direction);if(frame%7===0)fx.burst(style,pos);}
    for(const state of states)fx.status(pos,state,frame/60);
    fx.update(1/60,camera);assert.ok(fx.count<=180,'All effects share the same capacity');
    metrics.maxFxResidentNodes=Math.max(metrics.maxFxResidentNodes,group.children.length);assert.ok(group.children.length<=74,'Two particle buffers plus at most 72 reusable accents');
    for(const points of group.children.filter(n=>n.isPoints))for(const attribute of Object.values(points.geometry.attributes))finite(attribute.array,'FX particle buffer');
  }
  for(let i=0;i<180;i++)fx.update(1/60,camera);assert.equal(fx.count,0);fx.clear();assert.equal(fx.count,0);
});

console.log(JSON.stringify({scope:'Complete catalog CPU validation; no GPU renderer or pixel claims',...metrics,passed:results.filter(r=>r.status==='passed').length,failed:results.filter(r=>r.status==='failed').length,results},null,2));
if(results.some(r=>r.status==='failed'))process.exitCode=1;
