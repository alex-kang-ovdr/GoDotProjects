/**
 * CPU integration smoke test for the real browser entry module.
 * Run: node tests-integration.mjs [--mobile]
 * No browser, WebGL context, external dependency, network or production edit.
 * DOM/canvas layout and WebGLRenderer are intentionally mocked. This validates
 * JavaScript input/state/AI/FX integration, NOT pixels, GPU shaders or real FPS.
 */
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import {webcrypto} from 'node:crypto';
import * as RealThree from '../Web/vendor/three.module.js';
import {freshState,loadState,SAVE_KEY} from '../Web/game-data.js';
import {PAL_CATALOG} from '../Web/pal-catalog.js';
import {getPalSkill} from '../Web/pal-skills.js';

const project=dirname(fileURLToPath(import.meta.url)),dist=join(project,'..','Web');
const mobile=process.argv.includes('--mobile'),results=[],savedGlobals=new Map();
const install=(name,value)=>{savedGlobals.set(name,Object.getOwnPropertyDescriptor(globalThis,name));Object.defineProperty(globalThis,name,{value,writable:true,configurable:true});};
const restore=()=>{for(const[name,descriptor]of savedGlobals)if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];};
let fakeTime=1000,nextTimer=1,nextRAF=1,renderedFrames=0;
const timers=new Map(),rafs=new Map();

class FakeEvent{
  constructor(type,options={}){Object.assign(this,{type,bubbles:true,cancelable:true,defaultPrevented:false,button:0,buttons:0,pointerId:1,pointerType:'mouse',clientX:400,clientY:300,repeat:false},options);}
  preventDefault(){if(this.cancelable)this.defaultPrevented=true;}
  stopPropagation(){this.stopped=true;}
  stopImmediatePropagation(){this.immediate=true;this.stopped=true;}
}
class Events{
  constructor(){this.listeners=new Map();}
  addEventListener(type,listener,options={}){if(!this.listeners.has(type))this.listeners.set(type,[]);this.listeners.get(type).push({listener,once:!!options?.once});}
  removeEventListener(type,listener){this.listeners.set(type,(this.listeners.get(type)||[]).filter(item=>item.listener!==listener));}
  dispatchEvent(event){
    event.target??=this;event.currentTarget=this;
    for(const item of[...(this.listeners.get(event.type)||[])]){if(typeof item.listener==='function')item.listener.call(this,event);else item.listener.handleEvent(event);if(item.once)this.removeEventListener(event.type,item.listener);if(event.immediate)break;}
    if(!event.immediate&&typeof this['on'+event.type]==='function')this['on'+event.type](event);
    if(event.bubbles&&!event.stopped&&this.parentNode)this.parentNode.dispatchEvent(event);
    return !event.defaultPrevented;
  }
}
class ClassList{
  constructor(element){this.element=element;}
  values(){return new Set(this.element.className.split(/\s+/).filter(Boolean));}
  contains(name){return this.values().has(name);}
  add(...names){const set=this.values();names.forEach(name=>set.add(name));this.element.className=[...set].join(' ');}
  remove(...names){const set=this.values();names.forEach(name=>set.delete(name));this.element.className=[...set].join(' ');}
  toggle(name,force){const value=force??!this.contains(name);value?this.add(name):this.remove(name);return value;}
}
function styleObject(){return{setProperty(name,value){this[name]=String(value);},getPropertyValue(name){return this[name]||'';},removeProperty(name){delete this[name];}};}
const decode=s=>s.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ');
const dataName=name=>name.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase());
function matchesSimple(element,selector){
  if(selector==='*')return true;
  const tag=selector.match(/^[A-Za-z][\w-]*/)?.[0];if(tag&&element.tagName!==tag.toUpperCase())return false;
  const id=selector.match(/#([\w-]+)/)?.[1];if(id&&element.id!==id)return false;
  for(const match of selector.matchAll(/\.([\w-]+)/g))if(!element.classList.contains(match[1]))return false;
  for(const match of selector.matchAll(/\[([^\]=\s]+)(?:\s*=\s*["']?([^\]"']*)["']?)?\]/g)){
    if(!element.hasAttribute(match[1]))return false;if(match[2]!==undefined&&element.getAttribute(match[1])!==match[2])return false;
  }
  return true;
}
function matchesSelector(element,selector){
  return selector.split(',').some(part=>{
    const terms=part.trim().split(/\s+(?![^\[]*\])/);let current=element;if(!matchesSimple(current,terms.pop()||'*'))return false;
    while(terms.length){const term=terms.pop();current=current.parentElement;while(current&&!matchesSimple(current,term))current=current.parentElement;if(!current)return false;}return true;
  });
}
function canvasContext(canvas){
  const ctx={canvas,measureText:text=>({width:String(text).length*7}),createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}}),getImageData:()=>({data:new Uint8ClampedArray(4)}),setLineDash(){}};
  for(const name of['clearRect','fillRect','strokeRect','save','restore','beginPath','closePath','arc','ellipse','clip','translate','rotate','scale','moveTo','lineTo','quadraticCurveTo','bezierCurveTo','rect','fill','stroke','fillText','strokeText','drawImage','setTransform','resetTransform'])ctx[name]=()=>{};
  return ctx;
}
class Element extends Events{
  constructor(tag,document){super();this.tagName=tag.toUpperCase();this.ownerDocument=document;this.parentNode=null;this.children=[];this.attributes=new Map();this.dataset={};this.style=styleObject();this.classList=new ClassList(this);this._text='';this._html='';this.hidden=false;this.disabled=false;this.checked=false;this.value='';this.width=tag==='canvas'?300:0;this.height=tag==='canvas'?150:0;this._captures=new Set();}
  get nodeType(){return 1;}get parentElement(){return this.parentNode instanceof Element?this.parentNode:null;}
  get id(){return this.attributes.get('id')||'';}set id(value){this.attributes.set('id',String(value));}
  get className(){return this.attributes.get('class')||'';}set className(value){this.attributes.set('class',String(value));}
  get firstElementChild(){return this.children[0]||null;}get childNodes(){return this.children;}
  get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
  set textContent(text){this.children.forEach(child=>child.parentNode=null);this.children=[];this._text=String(text??'');this._html='';}
  get innerHTML(){return this._html;}set innerHTML(html){this.children.forEach(child=>child.parentNode=null);this.children=[];this._text='';this._html=String(html);parseHTML(this._html,this,this.ownerDocument);}
  get clientWidth(){return this._clientWidth??(this.id==='joystick'?112:this.id==='viewport'?mobile?412:1280:this.tagName==='CANVAS'?this.width||300:120);}
  set clientWidth(value){this._clientWidth=value;}
  get clientHeight(){return this._clientHeight??(this.id==='joystick'?112:this.id==='viewport'?mobile?650:720:this.tagName==='CANVAS'?this.height||150:40);}
  set clientHeight(value){this._clientHeight=value;}
  get offsetWidth(){return this.clientWidth;}get offsetHeight(){return this.clientHeight;}
  setAttribute(name,value){value=String(value);this.attributes.set(name,value);if(name.startsWith('data-'))this.dataset[dataName(name)]=value;
    if(['hidden','disabled','checked','selected'].includes(name))this[name]=true;if(name==='value')this.value=value;if(name==='width'||name==='height')this[name]=+value;}
  getAttribute(name){return this.attributes.get(name)??null;}hasAttribute(name){return this.attributes.has(name);}
  removeAttribute(name){this.attributes.delete(name);if(['hidden','disabled','checked'].includes(name))this[name]=false;}
  appendChild(child){child.remove?.();this.children.push(child);child.parentNode=this;return child;}
  append(...children){children.forEach(child=>typeof child==='string'?this._text+=child:this.appendChild(child));}
  removeChild(child){const i=this.children.indexOf(child);if(i>=0){this.children.splice(i,1);child.parentNode=null;}return child;}
  remove(){this.parentNode?.removeChild?.(this);}
  contains(other){return other===this||this.children.some(child=>child.contains(other));}
  matches(selector){return matchesSelector(this,selector);}
  closest(selector){let current=this;while(current){if(current.matches(selector))return current;current=current.parentElement;}return null;}
  querySelectorAll(selector){const found=[];const walk=node=>{for(const child of node.children){if(child.matches(selector))found.push(child);walk(child);}};walk(this);return found;}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  focus(){this.ownerDocument.activeElement=this;}blur(){if(this.ownerDocument.activeElement===this)this.ownerDocument.activeElement=this.ownerDocument.body;}
  click(){if(!this.disabled)this.dispatchEvent(new FakeEvent('click'));}
  getBoundingClientRect(){const width=this.clientWidth,height=this.clientHeight,left=this.id==='joystick'?20:0,top=this.id==='joystick'?500:0;return{x:left,y:top,left,top,width,height,right:left+width,bottom:top+height};}
  setPointerCapture(id){this._captures.add(id);}releasePointerCapture(id){this._captures.delete(id);}hasPointerCapture(id){return this._captures.has(id);}
  getContext(kind){if(kind!=='2d')throw new Error('The CPU harness must not request a GPU context');return this._context??=canvasContext(this);}
  async requestFullscreen(){this.ownerDocument.fullscreenElement=this;}
}
function parseHTML(html,root,document){
  const stack=[root],voidTags=new Set(['AREA','BASE','BR','COL','EMBED','HR','IMG','INPUT','LINK','META','PARAM','SOURCE','TRACK','WBR']);
  for(const match of html.matchAll(/<!--[\s\S]*?-->|<[^>]+>|[^<]+/g)){
    const token=match[0];if(token.startsWith('<!--')||/^<!|^<\?/.test(token))continue;
    if(token.startsWith('</')){const tag=token.match(/^<\/\s*([^\s>]+)/)?.[1]?.toUpperCase();for(let i=stack.length-1;i>0;i--)if(stack[i].tagName===tag){stack.length=i;break;}continue;}
    if(token.startsWith('<')){
      const tag=token.match(/^<\s*([^\s/>]+)/)?.[1];if(!tag)continue;const el=document.createElement(tag),attrs=token.slice(token.indexOf(tag)+tag.length).replace(/\/?\s*>$/,'');
      for(const a of attrs.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))el.setAttribute(a[1],decode(a[2]??a[3]??a[4]??''));
      stack.at(-1).appendChild(el);if(el.tagName==='OPTION'&&el.selected&&el.parentNode)el.parentNode.value=el.value;
      if(!voidTags.has(el.tagName)&&!token.endsWith('/>'))stack.push(el);
    }else stack.at(-1)._text+=decode(token);
  }
}
class Document extends Events{
  constructor(){super();this.children=[];this.hidden=false;this.fullscreenElement=null;this.activeElement=null;}
  createElement(tag){return new Element(tag,this);}createElementNS(_ns,tag){return this.createElement(tag);}
  appendChild(child){this.children.push(child);child.parentNode=this;return child;}
  removeChild(child){this.children.splice(this.children.indexOf(child),1);child.parentNode=null;}
  querySelectorAll(selector){return Element.prototype.querySelectorAll.call(this,selector);}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  getElementById(id){return this.querySelector('#'+id);}
  get documentElement(){return this.querySelector('html');}get body(){return this.querySelector('body');}get head(){return this.querySelector('head');}
  async exitFullscreen(){this.fullscreenElement=null;}
}
const document=new Document(),window=new Events();document.parentNode=window;document.defaultView=window;
Object.assign(window,{document,innerWidth:mobile?412:1280,innerHeight:mobile?850:820,devicePixelRatio:1,location:{reload(){throw new Error('Unexpected page reload in test');}}});
const storage=new Map(),localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,String(value)),removeItem:key=>storage.delete(key),clear:()=>storage.clear()};
const seed=freshState();seed.options.sound=false;localStorage.setItem(SAVE_KEY,JSON.stringify(seed));
const timeout=(fn,delay=0,...args)=>{const id=nextTimer++;timers.set(id,{fn:()=>fn(...args),due:fakeTime+Math.max(0,delay)});return id;};
const raf=fn=>{const id=nextRAF++;rafs.set(id,fn);return id;};
Object.assign(window,{localStorage,matchMedia:()=>({matches:mobile,addEventListener(){},removeEventListener(){}}),requestAnimationFrame:raf,cancelAnimationFrame:id=>rafs.delete(id),setTimeout:timeout,clearTimeout:id=>timers.delete(id)});
class Renderer{
  constructor(){this.domElement=document.createElement('canvas');this.shadowMap={enabled:false,type:null};this.info={render:{calls:0,triangles:0}};this.pixelRatio=1;}
  setPixelRatio(value){this.pixelRatio=value;}getPixelRatio(){return this.pixelRatio;}
  setSize(w,h){this.domElement.clientWidth=w;this.domElement.clientHeight=h;this.domElement.width=Math.round(w*this.pixelRatio);this.domElement.height=Math.round(h*this.pixelRatio);}
  getSize(target){return target.set(this.domElement.clientWidth,this.domElement.clientHeight);}
  getDrawingBufferSize(target){return target.set(this.domElement.width,this.domElement.height);}
  render(scene,camera){scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);renderedFrames++;}
  dispose(){}
}
for(const[name,value]of Object.entries({window,document,localStorage,location:window.location,devicePixelRatio:1,innerWidth:window.innerWidth,innerHeight:window.innerHeight,matchMedia:window.matchMedia,requestAnimationFrame:raf,cancelAnimationFrame:window.cancelAnimationFrame,setTimeout:timeout,clearTimeout:window.clearTimeout,ResizeObserver:class{constructor(fn){this.fn=fn;}observe(){this.fn([]);}unobserve(){}disconnect(){}},Event:FakeEvent,KeyboardEvent:FakeEvent,PointerEvent:FakeEvent,MouseEvent:FakeEvent,HTMLElement:Element,HTMLCanvasElement:Element,crypto:webcrypto}))install(name,value);
install('__windriseHarnessThree',{...RealThree,WebGLRenderer:Renderer});
let randomSeed=17416;const originalRandom=Math.random;Math.random=()=>{randomSeed=(1664525*randomSeed+1013904223)>>>0;return randomSeed/4294967296;};
let temporary;

function dispatch(target,type,options={}){return target.dispatchEvent(new FakeEvent(type,options));}
function key(type,code,options={}){return dispatch(window,type,{code,target:document.activeElement||document.body,...options});}
function step(frames){
  for(let i=0;i<frames;i++){
    fakeTime+=1000/60;
    for(const[id,timer]of[...timers])if(timer.due<=fakeTime){timers.delete(id);timer.fn();}
    const pending=[...rafs.values()];rafs.clear();assert.ok(pending.length>0,'The real app should continue scheduling frames');pending.forEach(fn=>fn(fakeTime));
  }
}
function test(name,fn){try{fn();results.push({name,status:'passed'});console.log('PASS '+name);}catch(error){results.push({name,status:'failed',error:error.message});console.error('FAIL '+name+'\n'+error.stack);}}

try{
  parseHTML(await readFile(join(dist,'index.html'),'utf8'),document,document);document.activeElement=document.body;
  let source=await readFile(join(dist,'main.js'),'utf8');
  assert.ok(source.includes("import * as THREE from './vendor/three.module.js';"),'Main Three import contract changed; update only this harness');
  source=source.replace("import * as THREE from './vendor/three.module.js';",'const THREE=globalThis.__windriseHarnessThree;');
  source=source.replace(/from\s+(['"])(\.\.?\/[^'"]+)\1/g,(_match,_quote,path)=>'from '+JSON.stringify(pathToFileURL(resolve(dist,path)).href));
  source+=`\n// Test-only bridge in the temporary module; never written to production.\n
    globalThis.__windriseIntegration={state,scene,camera,world,player,wild,owned,fx,projectiles,skillEvents,breaths,
      read:()=>({simTime,started,paused,bowDrawing,bowCharge,sphereAiming,heldAttack,heldGather,attackTimer,slot,action:playerAction?.kind,capture:!!capture,phase:capture?.phase,shake:capture?.lastPulse}),
      resetView:()=>{yaw=0;pitch=.34;playerFacing=Math.PI;player.position.set(0,terrainHeight(0,12),12);clearInput();},
      instantiateOwned,instantiateBuilding,startPalAction,updateSkillEffects,setRole,makePal,freshStatus,
    };\n`;
  temporary=await mkdtemp(join(tmpdir(),'windrise-cpu-'));const entry=join(temporary,'main-under-test.mjs');await writeFile(entry,source);
  await import(pathToFileURL(entry).href);
  const app=globalThis.__windriseIntegration,canvas=app.scene?document.getElementById('viewport').querySelector('canvas'):null;
  const metrics={burst:[],projectile:[],breath:0,status:[]};
  for(const method of['burst','projectile','breath','status']){const original=app.fx[method];app.fx[method]=(...args)=>{if(method==='breath')metrics.breath++;else metrics[method].push(args[method==='status'?1:0]);return original(...args);};}
  const resetMetrics=()=>{metrics.burst.length=metrics.projectile.length=metrics.status.length=0;metrics.breath=0;};
  function target(species='wool',range=6){
    app.resetView();
    for(const e of app.wild){e.dead=true;e.defeatedAt=-1000;e.respawnAt=1e9;e.mesh.visible=false;e.action=null;e.capturing=false;e.aggro=0;}
    const e=app.wild.find(p=>p.species===species)||app.makePal(species,0,12-range);assert.ok(e,'Species fixture exists: '+species);
    Object.assign(e,{dead:false,defeatedAt:0,hp:e.maxHp,x:0,z:12-range,homeX:0,homeZ:12-range,angle:0,decision:999,wander:false,attackCooldown:999,aggro:0,casts:0,status:app.freshStatus(),action:null});
    e.mesh.position.set(e.x,app.world.resources[0].mesh.position.y,e.z);e.mesh.scale.copy(e.baseScale);e.mesh.visible=true;
    return e;
  }
  const chooseSlot=n=>document.querySelector(`[data-slot="${n}"]`).click();
  const checkbox=id=>{const element=document.getElementById(id);element.checked=true;dispatch(element,'change');};
  const stopOwned=()=>{for(const o of app.owned.values()){app.scene.remove(o.mesh);o.record.role='box';}app.owned.clear();};

  test('real main initializes and advances 60 CPU frames',()=>{
    assert.equal(app.world.resources.length,49);assert.ok(app.wild.length>=22);const validIds=new Set(PAL_CATALOG.map(p=>p.id));
    for(const pal of app.wild)assert.ok(validIds.has(pal.species),'Wild spawn must resolve to a catalog species');
    for(const id of['wool','fox','sprout','water','dragon','cat'])assert.ok(app.wild.some(p=>p.species===id),'Legacy tutorial species remains available: '+id);
    step(60);assert.ok(app.read().simTime>.9);assert.equal(document.getElementById('loading').hidden,true);assert.equal(app.read().started,false);
  });
  test('start button and keyboard movement',()=>{document.getElementById('btn-start').click();assert.equal(app.read().started,true);checkbox('cheat-god');const before=app.player.position.z;key('keydown','KeyW');step(24);key('keyup','KeyW');step(3);assert.ok(app.player.position.z<before-.3);});
  test('held bow attack releases exactly one arrow',()=>{
    target();chooseSlot(0);const before=app.state.inventory.arrow;
    dispatch(canvas,'pointerdown',{pointerId:11,button:0});step(60);assert.equal(app.state.inventory.arrow,before);assert.equal(app.read().bowDrawing,true);
    dispatch(canvas,'pointerup',{pointerId:11,button:0});step(70);assert.equal(app.state.inventory.arrow,before-1);assert.equal(app.read().heldAttack,false);assert.equal(app.read().bowDrawing,false);
    step(30);assert.equal(app.state.inventory.arrow,before-1);
  });
  test('touch attack released outside the button fires once',()=>{
    target('cat');chooseSlot(0);const before=app.state.inventory.arrow,button=document.querySelector('[data-action="attack"]');
    dispatch(button,'pointerdown',{pointerId:21,pointerType:'touch'});step(35);assert.equal(app.state.inventory.arrow,before);
    dispatch(window,'pointerup',{pointerId:21,pointerType:'touch'});step(70);assert.equal(app.state.inventory.arrow,before-1);assert.equal(app.read().heldAttack,false);
  });
  test('pointercancel cancels a drawn bow without firing',()=>{
    target();const before=app.state.inventory.arrow;dispatch(canvas,'pointerdown',{pointerId:31});step(12);dispatch(canvas,'pointercancel',{pointerId:31});step(50);assert.equal(app.state.inventory.arrow,before);assert.equal(app.read().bowDrawing,false);
  });
  test('Q holds aim, releases one sphere, and completes a successful capture',()=>{
    stopOwned();const e=target('wool');e.hp=1;checkbox('cheat-capture');const before=app.state.inventory.sphere,caught=app.state.stats.captured;resetMetrics();
    key('keydown','KeyQ');step(35);assert.equal(app.read().sphereAiming,true);assert.equal(app.state.inventory.sphere,before);assert.equal(app.read().capture,false);
    key('keyup','KeyQ');key('keyup','KeyQ');assert.equal(app.state.inventory.sphere,before-1);assert.equal(app.read().capture,true);
    let highestShake=-1;for(let i=0;i<210;i++){step(1);highestShake=Math.max(highestShake,app.read().shake??-1);}
    assert.equal(app.state.stats.captured,caught+1);assert.equal(app.read().capture,false);assert.equal(app.state.inventory.sphere,before-1);assert.equal(highestShake,1,'Two shake cycles indexed 0 and 1');assert.ok(metrics.burst.includes('success'));assert.ok(app.owned.size>0);
  });
  test('modal pauses simulation and cancels held input',()=>{
    stopOwned();target('cat');const before=app.state.inventory.arrow;dispatch(canvas,'pointerdown',{pointerId:41});step(10);
    document.getElementById('btn-bag').click();const t=app.read().simTime;assert.equal(app.read().paused,true);assert.equal(app.read().bowDrawing,false);step(60);assert.equal(app.read().simTime,t);assert.equal(app.state.inventory.arrow,before);
    assert.equal(key('keydown','Tab'),true,'The paused game must leave normal keyboard focus navigation alone');
    assert.equal(key('keydown','Space'),true,'The paused game must leave keyboard button activation alone');assert.equal(app.read().paused,true);
    dispatch(window,'pointerup',{pointerId:41});document.getElementById('modal-close').click();step(10);assert.ok(app.read().simTime>t);assert.equal(app.state.inventory.arrow,before);
  });
  test('Escape cancels sphere aim without spending a sphere',()=>{
    target('cat');const before=app.state.inventory.sphere;key('keydown','KeyQ');step(8);key('keydown','Escape');key('keyup','KeyQ');step(20);assert.equal(app.state.inventory.sphere,before);assert.equal(app.read().sphereAiming,false);assert.equal(app.read().capture,false);
  });
  test('modal DOM routes and settings events execute',()=>{
    for(const id of['btn-deck','btn-build','btn-settings','btn-guide']){document.getElementById(id).click();assert.equal(app.read().paused,true);step(2);
      if(id==='btn-deck')document.querySelector('[data-deck-tab="all"]')?.click();
      if(id==='btn-settings'){const quality=document.getElementById('setting-quality');quality.value='low';dispatch(quality,'change');quality.value='balanced';dispatch(quality,'change');}
      document.getElementById('modal-close').click();assert.equal(app.read().paused,false);
    }
    document.getElementById('minimap').click();assert.ok(document.getElementById('large-map'));document.getElementById('modal-close').click();
  });
  test('complete catalog search, 3D detail, field summon and saved companion use the selected species',()=>{
    stopOwned();document.getElementById('btn-deck').click();document.querySelector('[data-deck-tab="all"]').click();
    const search=document.getElementById('pal-search');search.value='Jetragon';dispatch(search,'input');
    const filter=document.getElementById('pal-element-filter');filter.value='dragon';dispatch(filter,'change');
    const cards=document.querySelectorAll('[data-inspect]');assert.equal(cards.length,1);assert.equal(cards[0].dataset.inspect,'jetragon');
    cards[0].click();const stage=document.getElementById('pal-model-stage');assert.ok(stage?.querySelector('canvas'),'Detail must initialize the actual preview using the injected renderer');
    for(const mode of['idle','walk','attack','hit','carry']){document.querySelector(`[data-motion="${mode}"]`).click();step(5);}
    const rotation=document.getElementById('pal-rotation');rotation.value='115';dispatch(rotation,'input');document.getElementById('pal-auto-rotate').click();
    document.getElementById('pal-spawn').click();assert.equal(app.read().paused,false);assert.ok(app.wild.some(p=>p.species==='jetragon'&&!p.dead&&p.testSpawn));
    document.getElementById('btn-deck').click();const detail=document.querySelector('[data-inspect="jetragon"]');if(detail)detail.click();
    document.getElementById('pal-companion').click();const record=app.state.pals.find(p=>p.species==='jetragon');assert.ok(record);assert.equal(record.role,'follow');
    assert.equal(app.owned.get(record.id)?.mesh.userData.species,'jetragon');dispatch(window,'pagehide');assert.ok(loadState(localStorage).pals.some(p=>p.id===record.id&&p.species==='jetragon'));
    app.setRole(record.id,'box');
  });
  test('owned Pal detail can assign an individual after the first sixteen records',()=>{
    const extras=Array.from({length:17},(_,i)=>({id:'cpu-owned-page-'+i,species:'jetragon',level:i+1,role:'box'}));app.state.pals.push(...extras);
    document.getElementById('btn-deck').click();const detail=document.querySelector('[data-inspect="jetragon"]');if(detail)detail.click();
    const late=extras.at(-1),selector=`[data-pal="${late.id}"][data-role="follow"]`;
    assert.equal(document.querySelector(selector),null,'The late individual starts after the first page');
    document.getElementById('pal-owned-next').click();const follow=document.querySelector(selector);assert.ok(follow,'Next page exposes the actual late individual');
    follow.click();assert.equal(late.role,'follow');assert.equal(app.owned.get(late.id)?.mesh.userData.species,'jetragon');
    app.setRole(late.id,'box');document.getElementById('modal-close').click();
  });
  test('touch joystick moves and pointercancel releases movement',()=>{
    target('cat');const joystick=document.getElementById('joystick'),r=joystick.getBoundingClientRect(),x=app.player.position.x;
    dispatch(joystick,'pointerdown',{pointerId:51,pointerType:'touch',clientX:r.left+r.width,clientY:r.top+r.height/2});step(24);dispatch(joystick,'pointercancel',{pointerId:51,pointerType:'touch'});assert.ok(app.player.position.x>x+.3);
    const after=app.player.position.x;step(12);assert.ok(Math.abs(app.player.position.x-after)<.15);
  });
  test('wild AI winds up and sends all five skill FX styles through the frame loop',()=>{
    stopOwned();for(const[id,style]of[['wool','air'],['fox','fire'],['sprout','leaf'],['water','water'],['dragon','ice']]){
      const e=target(id,7);e.attackCooldown=0;e.aggro=10;resetMetrics();step(140);
      assert.ok(e.casts>0,id+' AI should cast');assert.ok(metrics.projectile.includes(style),id+' should emit '+style+' projectile FX');assert.ok(app.fx.count<=app.fx.capacity);
    }
  });
  test('new electric, ground, dark, dragon and poison AI skills reach their actual FX callbacks',()=>{
    stopOwned();for(const style of['electric','ground','dark','dragon','poison']){
      const pal=PAL_CATALOG.find(p=>!p.collab&&getPalSkill(p.id).style===style);assert.ok(pal,'Catalog has a '+style+' skill');
      const e=target(pal.id,7);e.attackCooldown=0;e.aggro=10;resetMetrics();step(180);
      assert.ok(e.casts>0,pal.id+' new AI should cast');assert.ok(metrics.projectile.includes(style),pal.id+' must emit '+style+' FX');assert.ok(app.fx.count<=app.fx.capacity);
    }
  });
  test('close Foxparks AI emits a timed flame breath',()=>{const e=target('fox',4);e.attackCooldown=0;e.aggro=10;e.casts=2;resetMetrics();step(120);assert.ok(metrics.breath>0);assert.equal(app.breaths.length,0);});
  test('burn and freeze status visual callbacks execute',()=>{const e=target('cat',7);resetMetrics();e.status.burn=1;e.status.freeze=.7;step(50);assert.ok(metrics.status.includes('burn'));assert.ok(metrics.status.includes('freeze'));});
  test('shock stops movement while slow, blind and poison tick, emit effects and expire',()=>{
    const e=target('cat',7);e.wander=true;resetMetrics();Object.assign(e.status,{shock:.35,slow:1.1,blind:.9,poison:1.3,poisonPower:1.2});
    const start={x:e.x,z:e.z,hp:e.hp};step(12);assert.equal(e.x,start.x);assert.equal(e.z,start.z);assert.equal(e.speed,0);
    for(const status of['shock','slow','blind','poison'])assert.ok(metrics.status.includes(status),status+' must render through main');
    step(110);for(const status of['shock','slow','blind','poison'])assert.equal(e.status[status],0,status+' must expire');
    assert.ok(e.hp<start.hp&&e.hp>=start.hp-3,'Poison must apply a bounded timed damage tick');assert.ok(Math.hypot(e.x-start.x,e.z-start.z)>.1,'Movement must resume after shock');
  });
  test('captured ally AI damages an aggro enemy using its elemental skill',()=>{
    stopOwned();const e=target('fox',6);e.aggro=10;const record={id:'cpu-test-companion',species:'sprout',level:2,role:'follow'};app.state.pals.push(record);app.instantiateOwned(record);const before=e.hp;resetMetrics();step(160);assert.ok(e.hp<before,'Ally cast should reach enemy and apply damage');assert.ok(metrics.projectile.includes('leaf'));
  });
  let farm,harvestInventory;
  const until=(predicate,maxFrames,message)=>{for(let i=0;i<maxFrames&&!predicate();i++)step(1);assert.ok(predicate(),message);};
  const addWorker=(id,species)=>{
    const record={id,species,level:1,role:'box'};app.state.pals.push(record);app.setRole(id,'work');
    const worker=app.owned.get(id);assert.ok(worker,'Work assignment should instantiate the Pal');
    worker.mesh.position.set(farm.x+1.5,farm._mesh.position.y,farm.z+1);return worker;
  };
  test('farm completes planting, watering, growth and harvest into station output',()=>{
    stopOwned();app.resetView();
    for(const e of app.wild){e.dead=true;e.defeatedAt=-1000;e.respawnAt=1e9;e.mesh.visible=false;e.action=null;e.capturing=false;e.aggro=0;}
    for(const b of app.state.buildings)app.scene.remove(b._mesh);app.state.buildings.length=0;
    const base={id:'cpu-test-base',type:'palbox',x:0,z:12};
    farm={id:'cpu-test-farm',type:'farm',x:10,z:12,farmStage:0,output:{}};
    for(const b of[base,farm]){app.state.buildings.push(b);app.instantiateBuilding(b);}
    addWorker('cpu-test-planter','sprout');addWorker('cpu-test-waterer','water');
    harvestInventory=app.state.inventory.berry;const stages=[0],stageTimes=new Map([[0,app.read().simTime]]);
    for(let i=0;i<2100&&!(farm.output.berry>0);i++){
      step(1);if(farm.farmStage!==stages.at(-1)){stages.push(farm.farmStage);stageTimes.set(farm.farmStage,app.read().simTime);}
      assert.equal(app.state.inventory.berry,harvestInventory,'Production must stay at the farm until collected');
    }
    assert.deepEqual(stages,[0,1,2,3,0],'One complete farm cycle should occur in order');
    assert.ok(stageTimes.get(3)-stageTimes.get(2)>=8.9,'The planted, watered crop must actually finish its growth timer');
    assert.deepEqual(farm.output,{berry:6});assert.equal(farm.farmStage,0);
    for(const id of['cpu-test-planter','cpu-test-waterer'])app.setRole(id,'box');
  });
  test('competing transport workers preserve output through pickup, saved cargo, delivery and reassignment',()=>{
    assert.equal(farm?.output?.berry,6,'The completed harvest is the transport fixture');
    const first=addWorker('cpu-test-carrier-a','wool'),second=addWorker('cpu-test-carrier-b','wool');
    const cargoCount=()=>[...app.owned.values()].reduce((n,o)=>n+(o.delivery?.berry||0),0);
    const conserved=expected=>assert.equal(app.state.inventory.berry+(farm.output.berry||0)+cargoCount(),expected,'Inventory + station output + carried cargo must be conserved');
    const total=harvestInventory+6;
    until(()=>cargoCount()>0,180,'A worker should collect the completed output');
    assert.deepEqual(farm.output,{});assert.equal(app.state.inventory.berry,harvestInventory);assert.equal(cargoCount(),6);conserved(total);
    const carriers=[first,second].filter(o=>o.delivery);assert.equal(carriers.length,1,'Two workers cannot claim the same output');
    const carrying=carriers[0];assert.equal(carrying.cargoMesh.visible,true);assert.deepEqual(carrying.record.cargo,{berry:6});
    dispatch(window,'pagehide');const restored=loadState(localStorage),savedPal=restored.pals.find(p=>p.id===carrying.record.id);
    assert.deepEqual(savedPal.cargo,{berry:6});assert.deepEqual(restored.buildings.find(b=>b.id===farm.id).output,{});
    // Recreate one saved worker through the same constructor used at app startup.
    app.scene.remove(carrying.mesh);app.owned.delete(carrying.record.id);
    app.state.pals[app.state.pals.findIndex(p=>p.id===savedPal.id)]=savedPal;app.instantiateOwned(savedPal);
    assert.deepEqual(app.owned.get(savedPal.id).delivery,{berry:6});conserved(total);
    until(()=>app.state.inventory.berry===total,360,'Restored cargo should reach the base and be credited');
    assert.equal(cargoCount(),0);assert.equal(savedPal.cargo,undefined);assert.equal(app.owned.get(savedPal.id).cargoMesh.visible,false);
    step(90);conserved(total);assert.equal(app.state.inventory.berry,total,'Delivery must credit exactly once');
    // A second already-produced batch exercises interruption during the return trip.
    farm.output={berry:6};for(const o of app.owned.values()){o.mesh.position.set(farm.x+1.5,farm._mesh.position.y,farm.z+1);o.workTimer=0;}
    until(()=>cargoCount()>0,180,'The next batch should be collected');conserved(total+6);
    const interrupted=[...app.owned.values()].find(o=>o.delivery);app.setRole(interrupted.record.id,'box');
    assert.equal(interrupted.record.cargo,undefined);assert.equal(app.owned.has(interrupted.record.id),false);
    assert.equal(app.state.inventory.berry,total+6,'Reassignment should safely credit the carried batch');
    app.setRole(interrupted.record.id,'box');step(90);conserved(total+6);assert.equal(app.state.inventory.berry,total+6,'Repeated reassignment cannot duplicate cargo');
  });
  test('frame loop remains live, state and effect budget remain finite',()=>{
    step(60);assert.ok(rafs.size>0);assert.ok(app.fx.count<=app.fx.capacity);for(const number of[app.player.position.x,app.player.position.y,app.player.position.z,app.state.player.hp,app.read().simTime])assert.ok(Number.isFinite(number));
    dispatch(window,'blur');assert.equal(app.read().heldAttack,false);assert.equal(app.read().heldGather,false);dispatch(window,'pagehide');assert.ok(localStorage.getItem(SAVE_KEY));
  });
  console.log(JSON.stringify({scope:'CPU integration only; DOM/canvas/WebGL renderer mocked',mode:mobile?'mobile input profile':'desktop input profile',renderedMockFrames:renderedFrames,passed:results.filter(r=>r.status==='passed').length,failed:results.filter(r=>r.status==='failed').length,effectBudget:app.fx.capacity,results},null,2));
  if(results.some(result=>result.status==='failed'))process.exitCode=1;
}catch(error){console.error('CPU integration initialization failed:\n'+error.stack);process.exitCode=1;}
finally{Math.random=originalRandom;restore();delete globalThis.__windriseIntegration;if(temporary)await rm(temporary,{recursive:true,force:true});}
