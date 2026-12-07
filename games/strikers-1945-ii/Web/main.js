import { Game, PLANES, STAGES, WIDTH, HEIGHT } from './game.js';
import { ArcadeArt } from './art.js';
import { ArcadeAudio } from './sound.js';
import { mountDevPanel } from './dev-panel.js';

const $=id=>document.getElementById(id);
const canvas=$('game'),art=new ArcadeArt(),audio=new ArcadeAudio();
const keys=new Set();
let selected='p38',noticeUntil=0,joyX=0,joyY=0,joyId=null,dragId=null,dragLast=null,chargePointerId=null,manualChargeActive=false,manualReleaseDeferred=false;
let lastTime=performance.now(),accumulator=0,fpsFrames=0,fpsStart=lastTime,fps=60,uiTimer=0;
let soundEnabled=false,helpPaused=false,devPanelUI=null;
const metrics=[];
function resetClock(){lastTime=performance.now();accumulator=0;}
function resetMetrics(){metrics.length=0;fpsFrames=0;fpsStart=performance.now();fps=0;}
function readMetrics(){
  if(!metrics.length)return {samples:0,fps:0,updateMeanMs:0,renderMeanMs:0,frameP95Ms:0,windowFrames:180};
  const intervals=metrics.map(s=>s.interval).sort((a,b)=>a-b);
  const total=metrics.reduce((a,s)=>({interval:a.interval+s.interval,update:a.update+s.update,render:a.render+s.render,ticks:a.ticks+s.ticks}),{interval:0,update:0,render:0,ticks:0});
  return {samples:metrics.length,fps:1000/(total.interval/metrics.length),updateMeanMs:total.ticks?total.update/total.ticks:0,renderMeanMs:total.render/metrics.length,frameP95Ms:intervals[Math.max(0,Math.ceil(intervals.length*.95)-1)],windowFrames:180,description:'Update: CPU ms per simulated tick; render: Canvas command CPU ms; frame P95: requestAnimationFrame interval, not GPU time'};
}
const storage={
  get(key,fallback){try{return JSON.parse(localStorage.getItem('strikers-web-v1:'+key))??fallback;}catch{return fallback;}},
  set(key,value){try{localStorage.setItem('strikers-web-v1:'+key,JSON.stringify(value));}catch{}}
};
const bests=storage.get('bests-motion-v1',{});
const game=new Game(canvas,art,audio,onEvent);
let highScore=Math.max(0,...Object.values(bests).filter(Number.isFinite));
game.best=highScore;
function pad(n){return String(Math.floor(n)).padStart(8,'0');}
function duration(seconds){return Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');}
function status(message,seconds=2.5){$('statusText').textContent=message;noticeUntil=performance.now()+seconds*1000;}
function clearInput(){
  keys.clear();joyX=joyY=0;joyId=null;dragId=null;dragLast=null;chargePointerId=null;manualChargeActive=false;manualReleaseDeferred=false;
  game.input.x=game.input.y=0;game.input.shoot=false;game.input.rapid=false;game.input.pointer=null;game.input.focus=false;
  if(game.cancelCharge)game.cancelCharge();else{game.charging=false;game.chargeTime=0;}
  $('joystickKnob').style.transform='translate(-50%, -50%)';$('superBtn').classList.remove('held');
}
function beginManualCharge(){
  if(manualChargeActive||game.mode!=='playing')return;
  manualChargeActive=true;manualReleaseDeferred=false;game.beginCharge();$('superBtn').classList.add('held');
}
function endManualCharge(cancel=false){
  if(chargePointerId!==null||keys.has('KeyC')||keys.has('KeyL')||!manualChargeActive)return;
  manualChargeActive=false;
  if(cancel){manualReleaseDeferred=false;if(game.cancelCharge)game.cancelCharge();else{game.charging=false;game.chargeTime=0;}}
  else if(keys.has('KeyZ')||keys.has('KeyJ'))manualReleaseDeferred=true;
  else{manualReleaseDeferred=false;game.releaseCharge();}
  $('superBtn').classList.remove('held');
}
function panels(mode){
  const inspecting=mode==='paused'&&!$('devPanel').hidden;
  $('menu').hidden=mode!=='hangar';$('pauseOverlay').hidden=mode!=='paused'||inspecting;
  if($('devPauseBadge'))$('devPauseBadge').hidden=!inspecting;
  $('resultOverlay').hidden=mode!=='gameover'&&mode!=='victory';
  $('pauseBtn').disabled=!['playing','paused','clear'].includes(mode);
  $('pauseBtn').setAttribute('aria-label',mode==='paused'?'계속 플레이':'일시정지');
  $('pauseBtn').classList.toggle('active',mode==='paused');
}
function onEvent(type,data){
  if(type==='start'||type==='resume'){panels(game.mode);audio.setPaused(false);resetClock();canvas.focus({preventScroll:true});if(type==='start'){resetMetrics();devPanelUI?.syncForms({session:true});}}
  else if(type==='pause'){clearInput();panels('paused');status('일시정지 · P 또는 계속 플레이');}
  else if(type==='hangar'){clearInput();panels('hangar');status('출격 대기 · 기체를 선택하세요',60);}
  else if(type==='stage'){ $('stageSelect').value=String(game.stageId??data.index);status('STAGE '+(game.loop||1)+'-'+(data.index+1)+' · '+data.name,4);}
  else if(type==='warning')status('대형 적 접근 · 보스전 시작',3);
  else if(type==='bomb')status('지원 편대 투입 · 적탄 방어와 지원 공격');
  else if(type==='super')status(game.plane.super+' · LEVEL '+data.level);
  else if(type==='life')status('기체 재출격 · 잠시 무적 상태');
  else if(type==='practice')status('연습 모드 · 최고 기록은 갱신하지 않습니다',4);
  else if(type==='notice')status(data.message);
  else if(type==='clear')status('스테이지 클리어 · 다음 작전으로 이동',4);
  else if(type==='result'){
    clearInput();panels(data.win?'victory':'gameover');
    const key=game.selected+':'+game.difficulty;
    const isBest=!data.practice&&data.score>(bests[key]||0);
    if(!data.practice){bests[key]=Math.max(bests[key]||0,data.score);storage.set('bests-motion-v1',bests);highScore=Math.max(highScore,data.score);game.best=highScore;}
    $('bestScore').textContent=pad(highScore);
    $('resultTitle').textContent=data.win?'ALL CLEAR':'GAME OVER';
    $('resultScore').textContent=pad(data.score);
    $('resultDetail').textContent=[data.practice?'PRACTICE':isBest?'NEW BEST':'MISSION REPORT','STAGE '+(data.loop||game.loop||1)+'-'+data.stage,data.kills+'기 격파',duration(data.time)].join(' · ');
    status(data.win?'2주차의 8개 작전까지 모두 완료했습니다.':'작전 종료 · 다시 출격할 수 있습니다.',60);
  }
}

function choosePlane(id){
  selected=PLANES.some(p=>p.id===id)?id:'p38';game.selected=selected;
  document.querySelectorAll('[data-plane]').forEach(el=>{const on=el.dataset.plane===selected;el.classList.toggle('selected',on);el.setAttribute('aria-pressed',String(on));});
  storage.set('plane',selected);audio.play('ui');
}
document.querySelectorAll('[data-plane]').forEach(el=>el.addEventListener('click',()=>choosePlane(el.dataset.plane)));
choosePlane(storage.get('plane','p38'));
const savedDifficulty=storage.get('difficulty','normal');
$('difficulty').value=['easy','normal','hard'].includes(savedDifficulty)?savedDifficulty:'normal';
$('difficulty').addEventListener('change',()=>storage.set('difficulty',$('difficulty').value));
$('bestScore').textContent=pad(highScore);
document.querySelectorAll('[data-plane-preview]').forEach(el=>{
  const c=el.getContext('2d');c.imageSmoothingEnabled=false;
  art.plane(c,el.dataset.planePreview,48,29,{scale:1.45,shadow:true,time:0});
});
STAGES.forEach((s,i)=>{$('stageSelect').options[i].textContent=String(i+1).padStart(2,'0')+' · '+s.name;});
$('healBtn').textContent='기체·폭탄 보충';

async function unlockAudio(){try{await audio.unlock();audio.setEnabled(soundEnabled);}catch{}}
async function start(){
  clearInput();await unlockAudio();audio.setPaused(false);
  const seed=crypto.getRandomValues(new Uint32Array(1))[0]||19452;
  game.start(selected,$('difficulty').value,0,seed);panels('playing');devPanelUI?.refresh();
}
$('startBtn').addEventListener('click',start);
$('retryBtn').addEventListener('click',start);
$('restartBtn').addEventListener('click',start);
$('resumeBtn').addEventListener('click',()=>{unlockAudio();game.resume();});
$('hangarBtn').addEventListener('click',()=>game.hangar());
$('resultHangarBtn').addEventListener('click',()=>game.hangar());
$('pauseBtn').addEventListener('click',()=>{game.mode==='paused'?game.resume():game.pause();});
$('soundBtn').addEventListener('click',async()=>{
  soundEnabled=!soundEnabled;await unlockAudio();audio.setEnabled(soundEnabled);audio.setPaused(!['playing','clear'].includes(game.mode));
  $('soundBtn').setAttribute('aria-pressed',String(soundEnabled));$('soundBtn').setAttribute('aria-label',soundEnabled?'소리 끄기':'소리 켜기');
  $('soundBtn').querySelector('span').textContent=soundEnabled?'소리 ON':'소리 OFF';storage.set('sound',soundEnabled);if(soundEnabled)audio.play('ui');
});
soundEnabled=storage.get('sound',false)===true;
$('soundBtn').setAttribute('aria-pressed',String(soundEnabled));$('soundBtn').querySelector('span').textContent=soundEnabled?'소리 ON':'소리 OFF';
$('fullscreenBtn').addEventListener('click',async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else if($('app').requestFullscreen)await $('app').requestFullscreen();
    else status('이 브라우저에서는 기본 화면 크기로 플레이합니다.');
  }catch{status('전체 화면을 지원하지 않는 브라우저입니다.');}
});
document.addEventListener('fullscreenchange',()=>{$('fullscreenBtn').setAttribute('aria-label',document.fullscreenElement?'전체 화면 종료':'전체 화면');});
$('helpBtn').addEventListener('click',()=>{
  helpPaused=game.mode==='playing'||game.mode==='clear';if(helpPaused)game.pause();
  $('helpDialog').showModal();
});
$('closeHelpBtn').addEventListener('click',()=>$('helpDialog').close());
$('helpDialog').addEventListener('close',()=>{if(helpPaused){helpPaused=false;game.resume();}});
$('helpDialog').addEventListener('click',e=>{if(e.target===$('helpDialog')){const r=$('helpDialog').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('helpDialog').close();}});
devPanelUI=mountDevPanel({
  game,readMetrics,resetMetrics,
  beforeAction(action){
    if(['step','togglePause','startPractice','warpStage','checkpointLoad','playerHit','bossKill'].includes(action))clearInput();
    if(['startPractice','togglePause','warpStage'].includes(action))unlockAudio();
  },
  afterAction(action,result){
    panels(game.mode);
    if(['step','startPractice','warpStage','checkpointLoad'].includes(action))resetClock();
    if(['startPractice','checkpointLoad'].includes(action)){
      selected=game.selected;
      document.querySelectorAll('[data-plane]').forEach(el=>{const on=el.dataset.plane===selected;el.classList.toggle('selected',on);el.setAttribute('aria-pressed',String(on));});
      $('difficulty').value=game.difficulty;
    }
    $('autoBtn').classList.toggle('active',game.settings.autoFire);$('autoBtn').setAttribute('aria-pressed',String(game.settings.autoFire));
    $('autoBtn').querySelector('small').textContent=game.settings.autoFire?'자동 사격':'SPACE 연사';
    audio.setPaused(!['playing','clear'].includes(game.mode));
    game.render();
  },
});
$('devPanel').addEventListener('focusin',clearInput);
$('autoBtn').addEventListener('click',()=>{
  game.settings.autoFire=!game.settings.autoFire;
  $('autoBtn').classList.toggle('active',game.settings.autoFire);$('autoBtn').setAttribute('aria-pressed',String(game.settings.autoFire));
  $('autoBtn').querySelector('small').textContent=game.settings.autoFire?'자동 사격':'SPACE 연사';
  status(game.settings.autoFire?'자동 사격 ON · Z 또는 C 홀드로 차지':'자동 사격 OFF · Z 샷·차지 / SPACE 연사');
});

const controlled=['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyW','KeyA','KeyS','KeyD','KeyZ','KeyJ','KeyX','KeyK','KeyC','KeyL','ShiftLeft','ShiftRight','Space'];
document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||$('helpDialog').open)return;
  if(e.code==='F2'){e.preventDefault();if(!e.repeat)devPanelUI.toggle();return;}
  if(e.target instanceof HTMLElement&&['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;
  if(e.code==='Period'&&game.mode==='paused'){e.preventDefault();if(!e.repeat)devPanelUI.run('step',{frames:e.shiftKey?10:1});return;}
  if(e.target instanceof HTMLElement&&e.target.closest('#devPanel'))return;
  if(e.code==='Enter'&&!e.repeat){
    if(e.target instanceof HTMLButtonElement)return;
    if(['hangar','gameover','victory'].includes(game.mode)){e.preventDefault();start();}else if(game.mode==='paused'){e.preventDefault();game.resume();}
    return;
  }
  if(e.code==='KeyP'||e.code==='Escape'){
    if(!e.repeat){e.preventDefault();game.mode==='paused'?game.resume():game.pause();}return;
  }
  if(game.mode!=='playing')return;
  if(controlled.includes(e.code)){e.preventDefault();keys.add(e.code);}
  if(!e.repeat&&(e.code==='KeyX'||e.code==='KeyK'))game.bomb();
  if(!e.repeat&&(e.code==='KeyC'||e.code==='KeyL'))beginManualCharge();
});
document.addEventListener('keyup',e=>{
  keys.delete(e.code);
  if(e.code==='KeyC'||e.code==='KeyL')endManualCharge();
  if((e.code==='KeyZ'||e.code==='KeyJ')&&manualReleaseDeferred&&!keys.has('KeyZ')&&!keys.has('KeyJ')){manualReleaseDeferred=false;game.releaseCharge();}
});
window.addEventListener('blur',()=>{clearInput();game.pause();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearInput();game.pause();}else{resetClock();resetMetrics();}});
window.addEventListener('pagehide',()=>audio.setPaused(true));

$('superBtn').addEventListener('pointerdown',e=>{
  e.preventDefault();if(game.mode!=='playing'||chargePointerId!==null||e.button!==0)return;
  chargePointerId=e.pointerId;$('superBtn').setPointerCapture(e.pointerId);beginManualCharge();unlockAudio();
});
$('superBtn').addEventListener('pointerup',e=>{if(e.pointerId!==chargePointerId)return;e.preventDefault();chargePointerId=null;endManualCharge();});
function cancelSuperPointer(e){if(e.pointerId!==chargePointerId)return;chargePointerId=null;endManualCharge(true);}
$('superBtn').addEventListener('pointercancel',cancelSuperPointer);
$('superBtn').addEventListener('lostpointercapture',cancelSuperPointer);
$('superBtn').addEventListener('click',e=>{if(e.detail===0)game.superShot(3);});
$('bombBtn').addEventListener('pointerdown',e=>{e.preventDefault();unlockAudio();game.bomb();});
$('bombBtn').addEventListener('click',e=>{if(e.detail===0)game.bomb();});

const joystick=$('joystick'),knob=$('joystickKnob');
function updateJoystick(e){
  const r=joystick.getBoundingClientRect(),radius=r.width*.32;
  let dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2;
  const len=Math.hypot(dx,dy);if(len>radius){dx*=radius/len;dy*=radius/len;}
  joyX=dx/radius;joyY=dy/radius;
  knob.style.transform=`translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
}
joystick.addEventListener('pointerdown',e=>{
  if(game.mode!=='playing'||joyId!==null||e.button!==0)return;e.preventDefault();joyId=e.pointerId;game.input.pointer=null;joystick.setPointerCapture(e.pointerId);updateJoystick(e);
});
joystick.addEventListener('pointermove',e=>{if(e.pointerId===joyId){e.preventDefault();updateJoystick(e);}});
function resetJoy(e){if(e.pointerId===joyId){joyId=null;joyX=joyY=0;knob.style.transform='translate(-50%, -50%)';}}
joystick.addEventListener('pointerup',resetJoy);joystick.addEventListener('pointercancel',resetJoy);joystick.addEventListener('lostpointercapture',resetJoy);
canvas.addEventListener('pointerdown',e=>{
  if(game.mode!=='playing'||dragId!==null||e.button!==0)return;e.preventDefault();dragId=e.pointerId;dragLast={x:e.clientX,y:e.clientY};game.input.pointer={x:game.player.x,y:game.player.y};canvas.setPointerCapture(e.pointerId);canvas.focus({preventScroll:true});
});
canvas.addEventListener('pointermove',e=>{
  if(e.pointerId!==dragId||!dragLast||game.mode!=='playing')return;e.preventDefault();
  const r=canvas.getBoundingClientRect();
  const target=game.input.pointer||{x:game.player.x,y:game.player.y};
  game.input.pointer={
    x:Math.max(9,Math.min(WIDTH-9,target.x+(e.clientX-dragLast.x)*WIDTH/r.width)),
    y:Math.max(36,Math.min(HEIGHT-18,target.y+(e.clientY-dragLast.y)*HEIGHT/r.height)),
  };
  dragLast={x:e.clientX,y:e.clientY};
});
function resetDrag(e){if(e.pointerId===dragId){dragId=null;dragLast=null;game.input.pointer=null;}}
canvas.addEventListener('pointerup',resetDrag);canvas.addEventListener('pointercancel',resetDrag);canvas.addEventListener('lostpointercapture',resetDrag);
canvas.addEventListener('contextmenu',e=>e.preventDefault());

function syncUI(){
  const s=game.snapshot();$('fpsText').textContent=Math.round(fps)+' FPS';
  devPanelUI?.refresh();panels(game.mode);
  $('superBtn').classList.toggle('ready',s.gauge>=1&&s.mode==='playing');
  $('superBtn').classList.toggle('held',game.charging);
  $('superBtn').style.setProperty('--charge',Math.min(100,s.gauge/3*100)+'%');
  $('superBtn').querySelector('small').textContent=s.chargeReady?'READY LV.'+s.chargeLevel:s.chargeProgress>0?'충전 '+Math.round(s.chargeProgress*100)+'%':s.gauge>=1?'LV.'+Math.floor(s.gauge)+' · 홀드':'게이지 필요';
  $('bombBtn').querySelector('small').textContent=game.settings.unlimitedBombs?'무제한':s.bombs+'개 보유';
  if(performance.now()>noticeUntil){
    $('statusText').textContent=s.mode==='playing'?s.plane.toUpperCase()+' · '+(s.loop||1)+'-'+s.stage+' '+s.stageName+(s.practice?' · PRACTICE':''):s.mode==='hangar'?'출격 대기 · 기체를 선택하세요':s.mode==='paused'?'일시정지 · P 또는 계속 플레이':s.mode==='clear'?'스테이지 클리어 · 다음 작전 준비':s.mode==='victory'?'ALL CLEAR · 2주차 완료':'작전 종료 · 다시 출격하세요';
  }
}
function frame(now){
  const rawInterval=Math.max(.01,now-lastTime),dt=Math.min(.1,rawInterval/1000);lastTime=now;
  const advancing=['playing','clear','hangar'].includes(game.mode);
  if(advancing)accumulator+=dt;else accumulator=0;
  let steps=0;
  game.input.x=(keys.has('ArrowRight')||keys.has('KeyD')?1:0)-(keys.has('ArrowLeft')||keys.has('KeyA')?1:0)+joyX;
  game.input.y=(keys.has('ArrowDown')||keys.has('KeyS')?1:0)-(keys.has('ArrowUp')||keys.has('KeyW')?1:0)+joyY;
  game.input.shoot=keys.has('KeyZ')||keys.has('KeyJ');game.input.rapid=keys.has('Space');game.input.focus=keys.has('ShiftLeft')||keys.has('ShiftRight');
  if(game.input.x||game.input.y)game.input.pointer=null;
  const updateStart=performance.now();
  while(accumulator>=1/60&&steps<6){game.update(1/60);accumulator-=1/60;steps++;}
  const updateEnd=performance.now();game.render();const renderEnd=performance.now();
  if(!document.hidden){metrics.push({interval:rawInterval,update:updateEnd-updateStart,render:renderEnd-updateEnd,ticks:steps});if(metrics.length>180)metrics.shift();}
  fpsFrames++;uiTimer+=dt;
  if(now-fpsStart>=800){fps=fpsFrames*1000/(now-fpsStart);fpsFrames=0;fpsStart=now;}
  if(uiTimer>.18){uiTimer=0;syncUI();}
  requestAnimationFrame(frame);
}
panels('hangar');syncUI();requestAnimationFrame(frame);
