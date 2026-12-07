import {SoccerGame,TEAMS,FIELD} from './engine.js';
import {createRenderer} from './renderer.js';
import {ArcadeAudio} from './audio.js';
import {SIM_HZ} from './motion-state.js';
import {createMotionInspector} from './inspector.js';

const $=id=>document.getElementById(id);
const canvas=$('game'),audio=new ArcadeAudio();
let renderer;
try {renderer=createRenderer(canvas);} catch(error) {
  $('screen-loading').textContent='3D 화면을 초기화하지 못했습니다. WebGL 2를 지원하는 브라우저에서 하드웨어 가속을 확인하세요.';
  $('screen-loading').classList.add('render-error');
  throw error;
}
const flags={korea:'🇰🇷',brazil:'🇧🇷',japan:'🇯🇵',germany:'🇩🇪',italy:'🇮🇹',argentina:'🇦🇷',france:'🇫🇷',england:'🏴',spain:'🇪🇸',netherlands:'🇳🇱',nigeria:'🇳🇬',usa:'🇺🇸',mexico:'🇲🇽',yugoslavia:'',colombia:'🇨🇴',cameroon:'🇨🇲'};
const phaseNames={ready:'READY TO PLAY',kickoff:'KICK OFF',playing:'MATCH LIVE',goal:'GOAL',restart:'RESTART',halftime:'HALF TIME',finished:'FULL TIME'};
const view={scanlines:false,hitboxes:false,aiTargets:false,ballTrail:true,showNames:false,cameraMode:'follow',cameraZoom:1,paused:false,elapsed:0,renderScale:1};
let preferences={};try{preferences=JSON.parse(localStorage.getItem('twc98.preferences.v1')||'{}');}catch{}
for(const id of ['home-team','away-team'])for(const team of TEAMS){const o=document.createElement('option');o.value=team.id;o.textContent=`${flags[team.id]||'⚑'} ${team.name} · ${team.short}`;$(id).append(o);}
$('home-team').value=TEAMS.some(t=>t.id===preferences.home)?preferences.home:'korea';
$('away-team').value=TEAMS.some(t=>t.id===preferences.away)?preferences.away:'brazil';
if(['60','99','180'].includes(String(preferences.duration)))$('duration').value=preferences.duration;
if(['easy','normal','hard'].includes(preferences.difficulty))$('difficulty').value=preferences.difficulty;
function matchOptions(){return {home:$('home-team').value,away:$('away-team').value,duration:Number($('duration').value),difficulty:$('difficulty').value,seed:98};}
const game=new SoccerGame(matchOptions());
let paused=false,simSpeed=1,ticks=0,accumulator=0,lastTime=performance.now(),fpsFrames=0,fpsTime=lastTime,fps=60,renderMs=0,lastUI=0;
let toastTimer,shootStarted=null,shootDefending=false,comboSuppressed=false,lastEvent=null,pending=new Map(),lastPassInput=-Infinity,inspectionWasPaused=false;
const pressed=new Set(),directionTaps=new Map(),touchInput={x:0,y:0,sprint:false};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function toast(message){$('toast').textContent=message;$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),2300);}
function persist(){try{localStorage.setItem('twc98.preferences.v1',JSON.stringify({...matchOptions(),aspect:$('aspect-ratio').value,scanlines:view.scanlines}));}catch{}}
function focusGame(){canvas.focus({preventScroll:true});}
function clearInput(){pressed.clear();touchInput.x=0;touchInput.y=0;touchInput.sprint=false;shootStarted=null;game.shotCharge=0;comboSuppressed=false;lastPassInput=-Infinity;for(const timer of pending.values())clearTimeout(timer);pending.clear();$('joystick-knob').style.transform='';document.querySelectorAll('.held').forEach(el=>el.classList.remove('held'));}
function startGame(){if(inspector.state.enabled)selectTab('test');clearInput();game.reset(matchOptions());game.start();paused=false;ticks=0;accumulator=0;renderer.camera.ready=false;lastEvent=null;persist();updateUI();focusGame();toast(`${game.teams[0].name} vs ${game.teams[1].name} · 킥오프`);}
function togglePause(){if(inspector.state.enabled){inspector.toggle();updateUI();return;}if(game.phase==='ready'){startGame();return;}if(game.phase==='finished'){toast('경기가 종료되었습니다. 새 경기를 시작하세요.');return;}paused=!paused;clearInput();accumulator=0;updateUI();toast(paused?'일시정지':'경기 재개');}
function step(){if(inspector.state.enabled){inspector.step();updateUI();return;}if(game.phase==='ready')game.start();if(game.phase==='finished'){toast('경기가 종료되었습니다.');return;}paused=true;game.update(1/SIM_HZ,readInput());ticks++;view.paused=true;view.elapsed=performance.now()/1000;renderer.render(game,view);updateUI();}
function doAction(action,options){if(inspector.state.enabled)return;if(paused){toast('일시정지 중 · P로 계속');return;}if(game.phase==='ready'||game.phase==='finished'){startGame();return;}if(action==='special3'&&!game.teams[0].skill3){toast('현재 팀은 기본 A+C 기술이 없습니다.');return;}game.action(action,options);}
function delayed(action){if(pending.has(action))return;pending.set(action,setTimeout(()=>{pending.delete(action);doAction(action);},75));}
function cancelPending(){for(const timer of pending.values())clearTimeout(timer);pending.clear();}
function shootDown(){if(shootStarted!==null)return;shootStarted=performance.now();shootDefending=game.ball.owner!==game.controlled;if(shootDefending)delayed('shoot');}
function shootUp(){if(shootStarted===null)return;const held=(performance.now()-shootStarted)/1000;shootStarted=null;game.shotCharge=0;if(!comboSuppressed&&!shootDefending)doAction('shoot',{power:clamp(.22+held*.75,.22,1)});comboSuppressed=false;}
function combination(action){cancelPending();lastPassInput=-Infinity;comboSuppressed=true;shootStarted=null;game.shotCharge=0;doAction(action);}
function passDown(){const now=performance.now();if(now-lastPassInput<310){cancelPending();lastPassInput=-Infinity;doAction('oneTwo');}else{lastPassInput=now;delayed('pass');}}
function readInput(){let x=(pressed.has('ArrowRight')||pressed.has('KeyD')?1:0)-(pressed.has('ArrowLeft')||pressed.has('KeyA')?1:0);let y=(pressed.has('ArrowUp')||pressed.has('KeyW')?1:0)-(pressed.has('ArrowDown')||pressed.has('KeyS')?1:0);x+=touchInput.x;y+=touchInput.y;const m=Math.hypot(x,y);if(m>1){x/=m;y/=m;}return{x,y,sprint:pressed.has('ShiftLeft')||pressed.has('ShiftRight')||touchInput.sprint};}

$('start-btn').addEventListener('click',startGame);$('pause-btn').addEventListener('click',togglePause);$('step-btn').addEventListener('click',step);
canvas.addEventListener('pointerdown',()=>{if(inspector.state.enabled){focusGame();return;}if(game.phase==='ready'||game.phase==='finished')startGame();else focusGame();});
$('sim-speed').addEventListener('change',e=>{simSpeed=Number(e.target.value);accumulator=0;toast(`시뮬레이션 속도 ${simSpeed}×`);});
for(const id of ['home-team','away-team','duration','difficulty'])$(id).addEventListener('change',()=>{persist();$('start-btn').querySelector('span').textContent='새 경기 시작';updateSkillPreview();toast('새 경기 시작 시 선택한 설정이 적용됩니다.');});
$('sound-btn').addEventListener('click',async()=>{try{const enabled=await audio.enable(!audio.enabled);$('sound-btn').setAttribute('aria-pressed',String(enabled));$('sound-btn').setAttribute('aria-label',enabled?'효과음 끄기':'효과음 켜기');$('sound-btn').title=enabled?'효과음 끄기':'효과음 켜기';toast(enabled?'효과음 켜짐':'효과음 꺼짐');}catch{toast('이 브라우저에서는 효과음을 시작할 수 없습니다.');}});
async function fullscreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else if($('game-section').requestFullscreen)await $('game-section').requestFullscreen();else toast('이 브라우저는 전체 화면을 지원하지 않습니다.');}catch{toast('브라우저에서 전체 화면을 열 수 없습니다.');}}
$('fullscreen-btn').addEventListener('click',fullscreen);
function applyAspect(){ $('screen-wrap').classList.toggle('native',$('aspect-ratio').value==='native');persist();}
if(preferences.aspect==='native')$('aspect-ratio').value='native';applyAspect();$('aspect-ratio').addEventListener('change',applyAspect);
if(preferences.scanlines){view.scanlines=true;document.querySelector('[data-view="scanlines"]').checked=true;}
function showTouch(show){$('touch-controls').classList.toggle('visible',show);$('touch-toggle').setAttribute('aria-expanded',String(show));$('touch-toggle').textContent=show?'터치 조작 접기':'터치 조작';}
showTouch(matchMedia('(pointer: coarse)').matches||innerWidth<650);$('touch-toggle').addEventListener('click',()=>showTouch(!$('touch-controls').classList.contains('visible')));

const directionKeys=new Set(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyW','KeyA','KeyS','KeyD']);
const gameKeys=new Set([...directionKeys,'KeyZ','KeyX','KeyC','KeyV','KeyB','KeyN','ShiftLeft','ShiftRight','Enter','KeyP','Period','KeyF']);
function isFormTarget(target){return target instanceof Element&&!!target.closest('input,select,textarea,[contenteditable=true]');}
window.addEventListener('keydown',e=>{
  if(isFormTarget(e.target)||e.ctrlKey||e.metaKey||e.altKey)return;
  if(e.code==='Tab'){if(document.activeElement===canvas&&!e.shiftKey&&!inspector.state.enabled){e.preventDefault();doAction('switch');}return;}
  if(e.code==='Escape'){clearInput();canvas.blur();return;}
  if(!gameKeys.has(e.code))return;
  if(e.target instanceof HTMLButtonElement&&e.code==='Enter')return;
  e.preventDefault();if(e.repeat)return;pressed.add(e.code);
  if(directionKeys.has(e.code)){const t=performance.now();if(t-(directionTaps.get(e.code)||0)<260)doAction('dash');directionTaps.set(e.code,t);return;}
  if(e.code==='Enter'){startGame();return;}if(e.code==='KeyP'){togglePause();return;}if(e.code==='Period'){step();return;}if(e.code==='KeyF'){fullscreen();return;}
  if(pressed.has('KeyZ')&&pressed.has('KeyX')){combination('special');return;}
  if(pressed.has('KeyX')&&pressed.has('KeyC')){combination('special2');return;}
  if(pressed.has('KeyZ')&&pressed.has('KeyC')){combination('special3');return;}
  if(e.code==='KeyZ')shootDown();else if(e.code==='KeyX')passDown();else if(e.code==='KeyC')delayed('lob');else if(e.code==='KeyV')combination('special');else if(e.code==='KeyB')combination('special2');else if(e.code==='KeyN')combination('special3');
});
window.addEventListener('keyup',e=>{if(pressed.has(e.code))e.preventDefault();pressed.delete(e.code);if(e.code==='KeyZ')shootUp();if(!pressed.has('KeyZ')&&!pressed.has('KeyX')&&!pressed.has('KeyC'))comboSuppressed=false;});
window.addEventListener('blur',()=>{clearInput();if(game.phase!=='ready'&&game.phase!=='finished'&&!paused){paused=true;updateUI();}});
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearInput();if(game.phase!=='ready'&&game.phase!=='finished'){paused=true;updateUI();}}lastTime=performance.now();accumulator=0;});

let joystickPointer=null;
function moveStick(e){const rect=$('joystick').getBoundingClientRect();const radius=rect.width*.32;let dx=(e.clientX-rect.left-rect.width/2)/radius,dy=(e.clientY-rect.top-rect.height/2)/radius;const d=Math.hypot(dx,dy);if(d>1){dx/=d;dy/=d;}touchInput.x=Math.abs(dx)<.1?0:dx;touchInput.y=Math.abs(dy)<.1?0:-dy;$('joystick-knob').style.transform=`translate(${dx*radius}px,${dy*radius}px)`;}
$('joystick').addEventListener('pointerdown',e=>{e.preventDefault();joystickPointer=e.pointerId;$('joystick').setPointerCapture(e.pointerId);if(game.phase==='ready')startGame();moveStick(e);});
$('joystick').addEventListener('pointermove',e=>{if(e.pointerId===joystickPointer){e.preventDefault();moveStick(e);}});
function endStick(e){if(e.pointerId!==joystickPointer)return;joystickPointer=null;touchInput.x=0;touchInput.y=0;$('joystick-knob').style.transform='';}
$('joystick').addEventListener('pointerup',endStick);$('joystick').addEventListener('pointercancel',endStick);$('joystick').addEventListener('lostpointercapture',endStick);
for(const button of document.querySelectorAll('[data-action]')){
  button.addEventListener('pointerdown',e=>{e.preventDefault();button.setPointerCapture(e.pointerId);button.classList.add('held');if(button.dataset.action==='shoot')shootDown();else if(button.dataset.action==='pass')passDown();else if(button.dataset.action.startsWith('special'))combination(button.dataset.action);else doAction(button.dataset.action);});
  button.addEventListener('pointerup',e=>{e.preventDefault();button.classList.remove('held');if(button.dataset.action==='shoot')shootUp();});
  button.addEventListener('pointercancel',()=>{button.classList.remove('held');if(button.dataset.action==='shoot'){shootStarted=null;game.shotCharge=0;cancelPending();}});
  button.addEventListener('lostpointercapture',()=>button.classList.remove('held'));
  button.addEventListener('keydown',e=>{if(e.code==='Space'||e.code==='Enter'){e.preventDefault();if(!e.repeat)doAction(button.dataset.action);}});
}
for(const button of document.querySelectorAll('[data-hold]')){
  button.addEventListener('pointerdown',e=>{e.preventDefault();button.setPointerCapture(e.pointerId);touchInput[button.dataset.hold]=true;button.classList.add('held');});
  for(const evt of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(evt,()=>{touchInput[button.dataset.hold]=false;button.classList.remove('held');});
}

const inspector=createMotionInspector({game,view,teams:TEAMS,onEnter(){inspectionWasPaused=paused;paused=true;clearInput();accumulator=0;renderer.camera.ready=false;},onExit(){paused=inspectionWasPaused;clearInput();accumulator=0;renderer.camera.ready=false;}});
function selectTab(name){for(const tab of document.querySelectorAll('[data-tab]')){const active=tab.dataset.tab===name;tab.classList.toggle('active',active);tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;$(`panel-${tab.dataset.tab}`).hidden=!active;}inspector.setActive(name==='motion');updateUI();}
$('motion-return').addEventListener('click',()=>{selectTab('test');focusGame();});
$('render-scale').addEventListener('change',e=>{view.renderScale=Number(e.target.value);updateUI();});
for(const tab of document.querySelectorAll('[data-tab]')){tab.addEventListener('click',()=>selectTab(tab.dataset.tab));tab.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();e.stopPropagation();const tabs=[...document.querySelectorAll('[data-tab]')];let index=tabs.indexOf(tab);index=e.key==='Home'?0:e.key==='End'?tabs.length-1:(index+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;selectTab(tabs[index].dataset.tab);tabs[index].focus();});}
const debugLabels={shootScenario:'슈팅 연습',freeKick:'프리킥',corner:'코너킥',penalty:'페널티킥',lastMinute:'남은 시간 10초',resetBall:'중앙 리셋',possession:'1P 공 소유',goalHome:'1P 득점',goalAway:'CPU 득점',endMatch:'경기 종료',aerial:'공중볼',keeperSave:'골키퍼 세이브',skillScenario:'국가 기술'};
for(const button of document.querySelectorAll('[data-debug]'))button.addEventListener('click',()=>{if(inspector.state.enabled)selectTab('test');clearInput();if(game.phase==='finished'){game.reset(matchOptions());game.start();}if(game.phase==='ready')game.start();game.debug(button.dataset.debug,{slot:Number($('skill-slot').value)});paused=false;accumulator=0;renderer.camera.ready=false;updateUI();focusGame();toast(`${debugLabels[button.dataset.debug]} 적용`);});
$('skill-slot').addEventListener('change',updateUI);
for(const input of document.querySelectorAll('[data-setting]'))input.addEventListener('change',()=>{game.settings[input.dataset.setting]=input.checked;toast(`${input.closest('label').querySelector('span').childNodes[0].textContent.trim()} ${input.checked?'ON':'OFF'}`);});
for(const input of document.querySelectorAll('[data-view]'))input.addEventListener('change',()=>{view[input.dataset.view]=input.checked;persist();toast(`${input.closest('label').querySelector('span').childNodes[0].textContent.trim()} ${input.checked?'ON':'OFF'}`);});
$('wide-camera').addEventListener('change',e=>{view.cameraMode=e.target.checked?'wide':'follow';toast(e.target.checked?'와이드 카메라':'볼 추적 카메라');});
for(const input of document.querySelectorAll('[data-range]'))input.addEventListener('input',()=>{const key=input.dataset.range,value=Number(input.value);if(key==='cameraZoom')view.cameraZoom=value;else game.settings[key]=value;$(`out-${key}`).textContent=`${value.toFixed(2)}×`;});
$('defaults-btn').addEventListener('click',()=>{Object.assign(game.settings,{ai:true,freezeClock:false,infiniteSuper:true,invincible:false,keeper:true,shotAssist:true,playerSpeed:1,ballSpeed:1});Object.assign(view,{scanlines:false,hitboxes:false,aiTargets:false,ballTrail:true,showNames:false,cameraMode:'follow',cameraZoom:1});for(const input of document.querySelectorAll('[data-setting]'))input.checked=game.settings[input.dataset.setting];for(const input of document.querySelectorAll('[data-view]'))input.checked=view[input.dataset.view];for(const input of document.querySelectorAll('[data-range]')){input.value=1;$(`out-${input.dataset.range}`).textContent='1.00×';}$('wide-camera').checked=false;$('sim-speed').value='1';simSpeed=1;$('aspect-ratio').value='crt';applyAspect();persist();toast('시뮬레이션·카메라·치트 설정을 복원했습니다.');});
function updateSkillPreview(){const t=TEAMS.find(t=>t.id===$('home-team').value);$('team-skill').textContent=t.skill;$('team-skill-note').textContent=`${t.name} · A+B ${t.skill} / B+C ${t.skill2}${t.skill3?' / A+C '+t.skill3:''}`;}

const map=$('debug-map'),mapctx=map.getContext('2d');
function drawDebugMap(){const c=mapctx,w=map.width,h=map.height;c.fillStyle='#15261d';c.fillRect(0,0,w,h);c.strokeStyle='#415845';c.lineWidth=1;c.strokeRect(6.5,6.5,w-13,h-13);c.beginPath();c.moveTo(w/2,6);c.lineTo(w/2,h-6);c.stroke();c.beginPath();c.ellipse(w/2,h/2,26,26,0,0,Math.PI*2);c.stroke();c.strokeRect(6,66,36,68);c.strokeRect(w-42,66,36,68);for(const p of game.players){const x=6+p.x/FIELD.length*(w-12),y=h-6-p.y/FIELD.width*(h-12);c.fillStyle=game.teams[p.team].primary;c.fillRect(x-3,y-3,6,6);if(p.id===game.controlled){c.strokeStyle='#fff9b1';c.strokeRect(x-5,y-5,10,10);}}const b=game.ball;c.fillStyle='#fff4be';c.beginPath();c.arc(6+b.x/FIELD.length*(w-12),h-6-b.y/FIELD.width*(h-12),3,0,Math.PI*2);c.fill();}
function updateUI(){
  const inspecting=inspector.state.enabled,displayPaused=inspecting?!inspector.playing:paused;
  const info=typeof renderer.getInfo==='function'?renderer.getInfo():renderer.info||{};
  $('phase-label').textContent=inspecting?'3D MOTION':paused?'PAUSED':phaseNames[game.phase]||game.phase.toUpperCase();$('live-light').classList.toggle('paused',displayPaused);
  $('fps-value').textContent=Math.round(fps);$('pause-btn').classList.toggle('active',displayPaused);$('pause-btn').querySelector('span').textContent=displayPaused?'계속':'일시정지';$('pause-btn').querySelector('use').setAttribute('href',displayPaused?'#i-play':'#i-pause');
  $('render-backend').textContent=info.error?'WebGL 2 확인 필요':`3D · ${352*view.renderScale}×${224*view.renderScale}`;
  $('touch-special3').hidden=!game.teams[0].skill3;
  $('skill-slot-third').disabled=!game.teams[0].skill3;
  if($('skill-slot').value==='3'&&!game.teams[0].skill3)$('skill-slot').value='1';
  const skillSlot=Number($('skill-slot').value),team=game.teams[0],skill=skillSlot===3?team.skill3:skillSlot===2?team.skill2:team.skill;
  $('skill-scenario-note').textContent=`${team.short} · ${skill} · 배치 후 ${skillSlot===3?'N':skillSlot===2?'B':'V'} 키로 실행`;
  if(game.phase!=='ready')$('start-btn').querySelector('span').textContent='새 경기';
  let hint=game.phase==='ready'?'경기 시작 버튼 또는 Enter로 킥오프':game.phase==='finished'?`${game.score[0]} : ${game.score[1]} · 경기 종료 · Enter로 새 경기`:paused?'일시정지 · P 계속 / . 1프레임':'이동 WASD · Z 슛 · X 패스 · C 로빙 · V 기술';
  if(shootStarted!==null&&!shootDefending)hint=`슛 파워 ${Math.round(game.shotCharge*100)}% · Z를 놓으면 슛`;
  if(inspecting){inspector.refresh();hint=`${inspector.clip.label||inspector.state.motion} · ${Math.floor(inspector.state.frame)+1} F · 아래 패널에서 회전·프레임 조절`;}
  $('match-hint').textContent=info.error?'3D 화면을 표시하려면 WebGL 2와 하드웨어 가속이 필요합니다.':hint;
  if(!$('panel-debug').hidden){const player=game.getPlayer(game.controlled),owner=game.owner;$('stat-player').textContent=player?`${game.teams[player.team].short} #${player.number} ${player.role}`:'—';$('stat-owner').textContent=owner?`${game.teams[owner.team].short} #${owner.number}`:'FREE BALL';$('stat-ball').textContent=[game.ball.x,game.ball.y,game.ball.z].map(n=>n.toFixed(0)).join(' / ');$('stat-state').textContent=`${game.phase} / ${ticks}`;$('stat-render').textContent=`${renderMs.toFixed(2)} ms`;$('stat-actions').textContent=`${game.stats.shots.join(':')} / ${game.stats.passes.join(':')}`;$('stat-backend').textContent=info.backend||'WebGL 2';$('stat-geometry').textContent=`${info.drawCalls??info.calls??'—'} / ${info.triangles??'—'}`;$('stat-motion').textContent=player?.motion?`${player.motion.name} / ${Math.floor(player.motion.frame)+1} F`:player?.anim||'—';$('stat-motion-phase').textContent=player?.motion?.phase||'—';drawDebugMap();}
  if(game.events[0]!==lastEvent){lastEvent=game.events[0];$('latest-event').textContent=lastEvent?.text||'기록 없음';$('event-list').replaceChildren();for(const event of game.events){const li=document.createElement('li'),time=document.createElement('time');time.textContent=`${Math.floor(event.time/60)}:${String(Math.floor(event.time%60)).padStart(2,'0')}`;li.append(time,document.createTextNode(`[${event.type}] ${event.text}`));$('event-list').append(li);}}
}
game.onEvent=event=>audio.event(event);
$('export-log').addEventListener('click',()=>{const payload={version:'2.0.0',savedAt:new Date().toISOString(),options:game.options,settings:game.settings,view:{...view,elapsed:undefined},phase:game.phase,clock:game.clock,score:game.score,stats:game.stats,ball:game.ball,controlled:game.controlled,players:game.players,events:game.events};const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='tecmo-world-cup-98-session.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);toast('진행 상태와 이벤트 로그를 저장했습니다.');});

function frame(now){
  // Fixed arcade timing remains independent of the display refresh rate.
  const delta=Math.min((now-lastTime)/1000,.25);lastTime=now;fpsFrames++;
  if(now-fpsTime>=650){fps=fpsFrames*1000/(now-fpsTime);fpsFrames=0;fpsTime=now;}
  if(shootStarted!==null&&!shootDefending)game.shotCharge=clamp(.22+(now-shootStarted)/1000*.75,.22,1);
  inspector.update(delta,simSpeed);
  if(!paused&&!inspector.state.enabled&&game.phase!=='ready'&&game.phase!=='finished'){accumulator+=delta*simSpeed;let count=0;while(accumulator>=1/SIM_HZ&&count++<30){game.update(1/SIM_HZ,readInput());accumulator-=1/SIM_HZ;ticks++;}}else accumulator=0;
  view.paused=paused;view.elapsed=now/1000;const renderStart=performance.now();renderer.render(game,view);renderMs=renderMs*.85+(performance.now()-renderStart)*.15;
  if(now-lastUI>150){lastUI=now;updateUI();}
  requestAnimationFrame(frame);
}
updateSkillPreview();updateUI();renderer.render(game,view);$('screen-loading').remove();requestAnimationFrame(frame);
// Read-only inspection endpoint for reproducible local QA. Controls are available in the external web panels.
window.arcadeLab=Object.freeze({snapshot:()=>({phase:game.phase,clock:game.clock,score:[...game.score],controlled:game.controlled,paused,ticks,ball:{...game.ball,trail:[...game.ball.trail]},players:game.players.map(p=>({...p})),settings:{...game.settings},view:{...view},stats:structuredClone(game.stats),events:[...game.events],fps,renderMs})});
