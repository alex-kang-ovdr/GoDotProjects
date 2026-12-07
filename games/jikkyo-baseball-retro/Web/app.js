import {BaseballGame, TEAMS, PITCHES} from './engine.js';
import {BaseballRenderer} from './renderer.js';
import {MotionLab} from './motion-lab.js';

const $ = id => document.getElementById(id);
const all = selector => [...document.querySelectorAll(selector)];
const SETTINGS_KEY = 'retro-baseball-settings-v1';
const SNAPSHOT_KEY = 'retro-baseball-match-v1';
const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
let toastTimer;
function toast(message) {
  $('toast').textContent=message; $('toast').classList.add('visible');
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),2700);
}
function readLocal(key) { try { return JSON.parse(localStorage.getItem(key)||'null'); } catch { return null; } }
function writeLocal(key,value) { try { localStorage.setItem(key,JSON.stringify(value)); return true; } catch { return false; } }
const preferences=readLocal(SETTINGS_KEY)||{};
let currentMode=['match','batting','pitching','watch'].includes(preferences.mode)?preferences.mode:'match';
let activeTab='test';
let simulationSpeed=[.25,.5,1,2,4].includes(preferences.speed)?preferences.speed:1;
const renderOptions={crt:!!preferences.crt,showZone:preferences.showZone!==false,showTrail:preferences.showTrail!==false,effects:preferences.effects!==false,dust:preferences.dust!==false,callouts:preferences.callouts!==false,cameraFollow:preferences.cameraFollow!==false,reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches};
let displayMode=preferences.displayMode==='native'?'native':'tv';
function applyDisplayMode(){
  $('playArea').dataset.display=displayMode;
  $('displayRatio').textContent=displayMode==='native'?'8:7 PIXEL':'4:3 TV';
  $('displayMode').value=displayMode;
}

class ArcadeAudio {
  constructor(){this.enabled=false;this.context=null;this.lastTime=0;}
  unlock(){
    try { if(!this.context){const Audio=window.AudioContext||window.webkitAudioContext;if(Audio)this.context=new Audio();} if(this.context?.state==='suspended')this.context.resume(); } catch {}
  }
  tone(hz,seconds=.1,type='square',volume=.025,delay=0,endHz=null){
    if(!this.enabled||!this.context)return;
    try {
      const t=this.context.currentTime+delay, o=this.context.createOscillator(),g=this.context.createGain();
      o.type=type;o.frequency.setValueAtTime(hz,t);if(endHz)o.frequency.exponentialRampToValueAtTime(endHz,t+seconds);
      g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(volume,t+.006);g.gain.exponentialRampToValueAtTime(.0001,t+seconds);
      o.connect(g);g.connect(this.context.destination);o.start(t);o.stop(t+seconds+.02);
    }catch{}
  }
  noise(seconds=.12,volume=.06){
    if(!this.enabled||!this.context)return;
    try{
      const ac=this.context,len=Math.floor(ac.sampleRate*seconds),buf=ac.createBuffer(1,len,ac.sampleRate),data=buf.getChannelData(0);
      for(let i=0;i<len;i++)data[i]=(Math.random()*2-1)*(1-i/len);
      const source=ac.createBufferSource(),filter=ac.createBiquadFilter(),gain=ac.createGain();source.buffer=buf;filter.type='lowpass';filter.frequency.value=1800;gain.gain.value=volume;source.connect(filter);filter.connect(gain);gain.connect(ac.destination);source.start();
    }catch{}
  }
  play(event){
    if(!this.enabled)return;
    if(event.type==='swing')this.tone(190,.08,'triangle',.025,0,90);
    if(event.type==='contact'){this.noise(.09,.13);this.tone(1040,.055,'square',.035);}
    if(event.type==='pitch')this.tone(340,.08,'sine',.017,0,160);
    if(event.type==='field'&&event.title.startsWith('포구')){this.noise(.035,.035);this.tone(118,.055,'triangle',.045,0,62);}
    if(event.type==='fieldAction'){this.noise(event.action==='dive'?.13:.045,.022);}
    if(event.type==='start'){[523,659,784,1046].forEach((f,i)=>this.tone(f,.12,'square',.024,i*.1));}
    if(event.type==='change'){[659,523,392].forEach((f,i)=>this.tone(f,.11,'triangle',.045,i*.12));}
    if(event.type==='result'){
      if(event.kind==='home_run'){[523,659,784,1046,784,1046,1318].forEach((f,i)=>this.tone(f,.19,'square',.028,i*.13));this.noise(.75,.06);}
      else if(['single','double','triple','walk'].includes(event.kind)){[659,784,988].forEach((f,i)=>this.tone(f,.13,'triangle',.05,i*.08));}
      else if(['strikeout','ground_out','fly_out'].includes(event.kind)){[392,330,261].forEach((f,i)=>this.tone(f,.1,'square',.02,i*.09));}
      else this.tone(event.kind==='ball'?330:523,.12,'triangle',.035);
    }
    if(event.type==='ended'){[523,659,784,659,784,1046].forEach((f,i)=>this.tone(f,.22,'square',.025,i*.16));}
  }
}
const audio=new ArcadeAudio();
let game;
let eventDirty=true;
function onEvent(event){
  audio.play(event);eventDirty=true;
  if(['result','change','ended'].includes(event.type)){
    $('srStatus').textContent=`${event.title||''} ${event.detail||''}`;
  }
  if(event.type==='ended')queueMicrotask(saveSnapshot);
}
game=new BaseballGame({innings:[3,6,9].includes(preferences.innings)?preferences.innings:3,difficulty:preferences.difficulty||'normal',mode:currentMode,userTeam:preferences.userTeam===1?1:0,away:preferences.away||'comets',home:preferences.home||'waves',onEvent});
const renderer=new BaseballRenderer($('game'));
function setSimulationSpeed(value){simulationSpeed=value;$('simSpeed').value=String(value);savePreferences();}
const motionLab=new MotionLab(game,renderer,{changed:()=>{syncSettings();eventDirty=true;renderer.render(game.state,renderOptions);updateInterface();},message:toast,getSpeed:()=>simulationSpeed,setSpeed:setSimulationSpeed});
let fieldPad={x:0,y:0},fielderLocked=false;
const keys=new Set();
const inField=()=>game.state.phase==='field'&&!!game.state.fieldPlay;
const manualField=()=>inField()&&game.state.userPitching&&!game.state.options.autoField;

function option(value,text){const el=document.createElement('option');el.value=value;el.textContent=text;return el;}
for(const team of TEAMS){$('awayTeam').append(option(team.id,team.name));$('homeTeam').append(option(team.id,team.name));}
for(const [index,pitch] of PITCHES.entries()){
  const button=document.createElement('button');button.dataset.pitch=pitch.id;button.title=`${index+1} 키 · ${pitch.name} · 기준 ${pitch.speed} km/h`;
  const key=document.createElement('span');key.textContent=index+1;button.append(key,document.createTextNode(pitch.name));button.addEventListener('click',()=>{game.setPitchType(pitch.id);updateInterface();});$('pitchButtons').append(button);
}
$('simSpeed').value=simulationSpeed;
$('crtToggle').checked=renderOptions.crt;$('zoneToggle').checked=renderOptions.showZone;$('trailToggle').checked=renderOptions.showTrail;
for(const [id,key] of [['effectsToggle','effects'],['dustToggle','dust'],['calloutsToggle','callouts'],['cameraFollowToggle','cameraFollow']])$(id).checked=renderOptions[key];
applyDisplayMode();
function syncSettings(){
  const s=game.state;currentMode=s.mode;
  fielderLocked=!!game.exportState().internal.fielderLock;
  fieldPad={x:0,y:0};keys.clear();
  $('awayTeam').value=s.teams[0].id;$('homeTeam').value=s.teams[1].id;$('innings').value=s.innings;$('difficulty').value=s.options.difficulty;$('userSide').value=s.userTeam;
  all('[data-mode]').forEach(b=>{const active=b.dataset.mode===s.mode;b.classList.toggle('active',active);b.setAttribute('aria-pressed',active);});
  all('[data-cheat]').forEach(input=>input.checked=!!s.cheats[input.dataset.cheat]);
  document.querySelector('.team-dot.away').style.background=s.teams[0].color;document.querySelector('.team-dot.home').style.background=s.teams[1].color;
}
syncSettings();
function savePreferences(){const s=game.state;writeLocal(SETTINGS_KEY,{mode:s.mode,innings:s.innings,difficulty:s.options.difficulty,userTeam:s.userTeam,away:s.teams[0].id,home:s.teams[1].id,speed:simulationSpeed,displayMode,...renderOptions});}
function saveSnapshot(){
  if(!game||motionLab.returnSnapshot)return;
  const s=game.state;if(!s.running&&s.phase!=='ended')return;
  const success=writeLocal(SNAPSHOT_KEY,{game:game.exportState(),savedAt:new Date().toISOString(),preferences:{speed:simulationSpeed,...renderOptions}});
  $('saveStatus').textContent=success?'경기 자동 저장됨':'브라우저 저장 공간 사용 불가';
}
const previousSnapshot=readLocal(SNAPSHOT_KEY);
if([1,2].includes(previousSnapshot?.game?.version))$('resumeBtn').hidden=false;
$('resumeBtn').addEventListener('click',()=>{
  try{game.importState(previousSnapshot.game);motionLab.detach();if(game.state.running&&!game.state.paused)game.togglePause();syncSettings();updateInterface();$('resumeBtn').hidden=true;toast('저장한 경기를 불러왔습니다. 재개를 눌러 계속하세요.');}
  catch(error){toast(`저장 경기를 읽을 수 없습니다: ${error.message}`);$('resumeBtn').hidden=true;}
});
function newMatch({start=false,keepCheats=true}={}){
  motionLab.detach();fieldPad={x:0,y:0};fielderLocked=false;
  const cheats=keepCheats?{...game.state.cheats}:{};
  let away=$('awayTeam').value,home=$('homeTeam').value;
  if(away===home){home=TEAMS.find(t=>t.id!==away).id;$('homeTeam').value=home;}
  game.reset({innings:Number($('innings').value),difficulty:$('difficulty').value,mode:currentMode,userTeam:Number($('userSide').value),away,home});
  for(const [key,value] of Object.entries(cheats))game.setCheat(key,value);
  if(start)game.start();syncSettings();savePreferences();eventDirty=true;updateInterface();
}
function togglePlay(){
  audio.unlock();
  if(game.state.phase==='ended')newMatch({start:true});
  else if(!game.state.running)game.start();
  else game.togglePause();
  updateInterface();
}
$('playBtn').addEventListener('click',togglePlay);
$('debugPauseBtn').addEventListener('click',togglePlay);
$('resetBtn').addEventListener('click',()=>{newMatch();toast('새 경기를 준비했습니다. 경기 시작을 눌러주세요.');});
all('[data-mode]').forEach(button=>button.addEventListener('click',()=>{if(currentMode===button.dataset.mode)return;currentMode=button.dataset.mode;newMatch();toast(`${button.textContent} 모드로 변경했습니다.`);}));
for(const id of ['awayTeam','homeTeam','innings','difficulty','userSide'])$(id).addEventListener('change',()=>{newMatch();toast('새 경기 설정을 적용했습니다.');$('game').focus({preventScroll:true});});
// A mouse click on Start must hand keyboard input to the game, so the next
// Space swings instead of activating the still-focused Pause button.
document.addEventListener('click',event=>{
  if(event.detail>0&&event.target instanceof Element&&event.target.closest('.launch-bar button,.action-controls button,#pitchButtons button,#pitchBtn,#fieldControls button,#runnerControls button'))$('game').focus({preventScroll:true});
});

function ensureRunning(){
  if(game.state.phase==='ended')newMatch({start:true});
  else if(!game.state.running)game.start();
  else if(game.state.paused){toast('경기를 재개한 후 조작하세요.');return false;}
  audio.unlock();return true;
}
function swing(bunt=false){if(ensureRunning()){const accepted=game.swing({bunt});if(!accepted&&game.state.userBatting&&game.state.phase==='ready')toast('투수가 공을 던진 다음 스윙하세요.');}}
$('swingBtn').addEventListener('pointerdown',event=>{event.preventDefault();swing();});
$('buntBtn').addEventListener('click',()=>swing(true));
$('swingBtn').addEventListener('click',event=>{if(event.detail===0)swing();});
$('powerBtn').addEventListener('click',()=>{game.togglePower();updateInterface();});
function startPitch(){if(ensureRunning()){game.beginPitch();updateInterface();}}
$('pitchBtn').addEventListener('pointerdown',event=>{event.preventDefault();startPitch();});
$('pitchBtn').addEventListener('click',event=>{if(event.detail===0)startPitch();});
$('fieldAutoBtn').addEventListener('click',()=>{game.setOption('autoField',!game.state.options.autoField);fieldPad={x:0,y:0};game.setFieldInput(0,0);updateInterface();});
$('fielderLockBtn').addEventListener('click',()=>{fielderLocked=!fielderLocked;game.setFielderLock(fielderLocked);updateInterface();});
function fieldAction(){
  if(!inField()||!game.state.userPitching||!ensureRunning())return;
  const x=Number(keys.has('ArrowRight')||keys.has('KeyD'))-Number(keys.has('ArrowLeft')||keys.has('KeyA'));
  const y=Number(keys.has('ArrowDown')||keys.has('KeyS'))-Number(keys.has('ArrowUp')||keys.has('KeyW'));
  game.setFieldInput(x||y?x:fieldPad.x,x||y?y:fieldPad.y);
  game.fieldAction('auto');updateInterface();
}
$('fieldActionBtn').addEventListener('pointerdown',event=>{event.preventDefault();fieldAction();});
$('fieldActionBtn').addEventListener('click',event=>{if(event.detail===0)fieldAction();});
all('[data-throw]').forEach(button=>button.addEventListener('click',()=>{game.throwTo(Number(button.dataset.throw));updateInterface();}));
all('[data-runner]').forEach(button=>button.addEventListener('click',()=>{game.setRunnerCommand(button.dataset.runner);updateInterface();}));

const inputKeys=new Set(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyW','KeyA','KeyS','KeyD','Space','KeyJ','KeyK','KeyL','KeyP','KeyQ','KeyE','KeyR','ShiftLeft','ShiftRight','Escape','Digit1','Digit2','Digit3','Digit4','Digit5']);
function formTarget(target){return target instanceof HTMLElement&&!!target.closest('input,select,textarea,button,[contenteditable=true]');}
document.addEventListener('keydown',event=>{
  if(formTarget(event.target)||!inputKeys.has(event.code)||event.ctrlKey||event.metaKey||event.altKey)return;
  event.preventDefault();keys.add(event.code);if(event.repeat)return;
  if(event.code==='KeyP'||event.code==='Escape'){togglePlay();return;}
  if(inField()){
    if((event.code==='Space'||event.code==='KeyJ')&&game.state.userPitching){fieldAction();return;}
    if(event.code==='ShiftLeft'||event.code==='ShiftRight'){game.setFielderLock(true);return;}
    if(event.code.startsWith('Digit')&&safelyThrow(Number(event.code.slice(-1))))return;
    const command={KeyQ:'advance',KeyE:'hold',KeyR:'retreat'}[event.code];
    if(command&&game.state.userBatting){game.setRunnerCommand(command);return;}
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyW','KeyA','KeyS','KeyD'].includes(event.code))return;
  }
  if(event.code==='KeyL'){game.togglePower();updateInterface();return;}
  if(event.code.startsWith('Digit')){const pitch=PITCHES[Number(event.code.slice(-1))-1];if(pitch)game.setPitchType(pitch.id);updateInterface();return;}
  if(event.code==='KeyK'){swing(true);return;}
  if(event.code==='Space'||event.code==='KeyJ'){
    if(!ensureRunning())return;
    if(game.state.userPitching)game.beginPitch();else game.swing();
  }
});
function safelyThrow(base){if(base<1||base>4||!game.state.userPitching)return false;game.throwTo(base);return true;}
document.addEventListener('keyup',event=>{keys.delete(event.code);if(event.code==='ShiftLeft'||event.code==='ShiftRight')game.setFielderLock(fielderLocked);});
window.addEventListener('blur',()=>{keys.clear();fieldPad={x:0,y:0};game.setFieldInput(0,0);game.setFielderLock(fielderLocked);});
document.addEventListener('visibilitychange',()=>{
  keys.clear();fieldPad={x:0,y:0};game.setFieldInput(0,0);
  if(document.hidden&&game.state.running&&!game.state.paused){game.togglePause();saveSnapshot();}
});

const aimPad=$('aimPad');
function aimFromPad(event){
  const r=aimPad.getBoundingClientRect(),x=clamp((event.clientX-r.left)/r.width*2-1,-1,1),y=clamp((event.clientY-r.top)/r.height*2-1,-1,1);
  if(manualField()){fieldPad={x,y};game.setFieldInput(x,y);}else if(!inField())game.setAim(x,y);
}
aimPad.addEventListener('pointerdown',event=>{event.preventDefault();aimPad.setPointerCapture(event.pointerId);aimFromPad(event);});
aimPad.addEventListener('pointermove',event=>{if(aimPad.hasPointerCapture(event.pointerId))aimFromPad(event);});
function releaseAimPad(event){fieldPad={x:0,y:0};game.setFieldInput(0,0);if(aimPad.hasPointerCapture(event.pointerId))aimPad.releasePointerCapture(event.pointerId);}
aimPad.addEventListener('pointerup',releaseAimPad);aimPad.addEventListener('pointercancel',releaseAimPad);aimPad.addEventListener('lostpointercapture',()=>{fieldPad={x:0,y:0};game.setFieldInput(0,0);});
let canvasDown=null;
$('game').addEventListener('pointermove',event=>{if(!inField()&&(event.pointerType==='mouse'||canvasDown)){const p=renderer.screenToAim(event.clientX,event.clientY);game.setAim(p.x,p.y);}});
$('game').addEventListener('pointerdown',event=>{event.preventDefault();$('game').focus({preventScroll:true});canvasDown={x:event.clientX,y:event.clientY,type:event.pointerType};if(!inField()){const p=renderer.screenToAim(event.clientX,event.clientY);game.setAim(p.x,p.y);}$('game').setPointerCapture(event.pointerId);});
$('game').addEventListener('pointerup',event=>{
  if(!inField()&&canvasDown&&Math.hypot(event.clientX-canvasDown.x,event.clientY-canvasDown.y)<10&&canvasDown.type==='mouse'&&game.state.userBatting)swing();
  canvasDown=null;if($('game').hasPointerCapture(event.pointerId))$('game').releasePointerCapture(event.pointerId);
});
$('game').addEventListener('pointercancel',()=>{canvasDown=null;});

const commandLabels={loadBases:'만루 상황을 만들었습니다.',clearBases:'주자를 비웠습니다.',resetCount:'볼·스트라이크·아웃을 초기화했습니다.',nextHalf:'공수를 교대합니다.',homeRun:'홈런 판정을 실행합니다.',strikeout:'삼진 판정을 적용했습니다.',walk:'볼넷 판정을 적용했습니다.'};
function runCommand(name,payload={}){
  const accepted=game.command(name,payload);
  if(accepted){
    motionLab.resetRecording();
    if(!game.state.running&&game.state.phase!=='ended')game.start();
    syncSettings();eventDirty=true;updateInterface();toast(commandLabels[name]||'테스트 상황을 적용했습니다.');
  }else toast('현재 진행 중인 플레이가 끝난 뒤 다시 시도하세요.');
}
all('[data-command]').forEach(button=>button.addEventListener('click',()=>runCommand(button.dataset.command)));
$('scenarioBtn').addEventListener('click',()=>runCommand('scenario',{id:$('scenario').value}));
all('[data-cheat]').forEach(input=>input.addEventListener('change',()=>{game.setCheat(input.dataset.cheat,input.checked);updateInterface();toast(`${input.closest('label').querySelector('span').firstChild.textContent} ${input.checked?'ON':'OFF'}`);}));
$('simSpeed').addEventListener('change',()=>{setSimulationSpeed(Number($('simSpeed').value));updateInterface();});
$('stepBtn').addEventListener('click',()=>motionLab.step(1));
for(const [id,key] of [['crtToggle','crt'],['zoneToggle','showZone'],['trailToggle','showTrail'],['effectsToggle','effects'],['dustToggle','dust'],['calloutsToggle','callouts'],['cameraFollowToggle','cameraFollow']])$(id).addEventListener('change',()=>{renderOptions[key]=$(id).checked;if(key==='showTrail')game.setOption(key,renderOptions[key]);savePreferences();renderer.render(game.state,renderOptions);updateInterface();});
$('displayMode').addEventListener('change',()=>{displayMode=$('displayMode').value==='native'?'native':'tv';applyDisplayMode();savePreferences();});
all('[data-tab]').forEach(button=>button.addEventListener('click',()=>{
  activeTab=button.dataset.tab;
  motionLab.setEnabled(activeTab==='motion');
  all('[data-tab]').forEach(b=>{const active=b===button;b.classList.toggle('active',active);b.setAttribute('aria-selected',active);});
  all('.console-panel').forEach(panel=>panel.hidden=panel.id!==`panel-${activeTab}`);
  eventDirty=true;updateInterface();
}));
$('collapseTools').addEventListener('click',()=>{const hidden=!$('toolsContent').hidden;$('toolsContent').hidden=hidden;$('collapseTools').textContent=hidden?'패널 펼치기':'패널 접기';$('collapseTools').setAttribute('aria-expanded',!hidden);});
function download(data,name,type='application/json'){
  const blob=new Blob([typeof data==='string'?data:JSON.stringify(data,null,2)],{type});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
$('exportBtn').addEventListener('click',()=>{download(game.exportState(),'retro-baseball-save.json');toast('현재 경기 상태를 JSON으로 저장했습니다.');});
$('importBtn').addEventListener('click',()=>$('importFile').click());
$('importFile').addEventListener('change',async event=>{
  const file=event.target.files[0];if(!file)return;
  try{if(file.size>500000)throw new Error('500 KB 이하의 경기 저장 파일을 선택하세요.');game.importState(await file.text());motionLab.detach();if(game.state.running&&!game.state.paused)game.togglePause();syncSettings();eventDirty=true;updateInterface();toast('경기 상태를 불러왔습니다. 재개를 눌러 계속하세요.');}
  catch(error){toast(`불러오기 실패: ${error.message}`);}
  finally{event.target.value='';}
});
$('exportLogBtn').addEventListener('click',()=>download({savedAt:new Date().toISOString(),teams:game.state.teams.map(t=>t.name),score:game.state.score,lines:game.state.lines,stats:game.state.stats,logs:game.state.logs},'retro-baseball-record.json'));
$('audioBtn').addEventListener('click',()=>{
  audio.unlock();audio.enabled=!audio.enabled;$('audioBtn').setAttribute('aria-pressed',audio.enabled);$('audioBtn').setAttribute('aria-label',audio.enabled?'효과음 끄기':'효과음 켜기');$('audioBtn').title=audio.enabled?'효과음 끄기':'효과음 켜기';
  $('audioBtn').innerHTML=audio.enabled?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Zm4 3a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Zm5 4 5 6m0-6-5 6"/></svg>';
  if(audio.enabled)audio.tone(659,.12,'triangle',.04);toast(audio.enabled?'레트로 효과음 ON':'레트로 효과음 OFF');
});
$('fullscreenBtn').addEventListener('click',async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else if($('playArea').requestFullscreen)await $('playArea').requestFullscreen();else toast('이 브라우저는 전체화면을 지원하지 않습니다.');}
  catch{toast('전체화면을 실행할 수 없습니다. 브라우저 화면 회전을 이용하세요.');}
});
document.addEventListener('fullscreenchange',()=>{$('fullscreenBtn').title=document.fullscreenElement?'전체화면 종료':'게임 전체화면';});

function formatTime(value,decimal=false){const m=Math.floor(value/60),s=value%60;return `${String(m).padStart(2,'0')}:${decimal?s.toFixed(1).padStart(4,'0'):String(Math.floor(s)).padStart(2,'0')}`;}
function cell(tag,text,className=''){const n=document.createElement(tag);n.textContent=text;if(className)n.className=className;return n;}
function renderScore(){
  const s=game.state,table=$('scoreTable');table.replaceChildren();
  const count=Math.max(s.innings,s.inning),head=document.createElement('thead'),hr=document.createElement('tr');hr.append(cell('th','TEAM'));
  for(let i=0;i<count;i++)hr.append(cell('th',i+1));for(const t of ['R','H','E'])hr.append(cell('th',t));head.append(hr);table.append(head);
  const body=document.createElement('tbody');
  for(let team=0;team<2;team++){
    const row=document.createElement('tr');row.append(cell('td',s.teams[team].english));
    for(let i=0;i<count;i++){
      const future=i>=s.inning||(i===s.inning-1&&team===1&&s.half==='top');
      const skipped=s.phase==='ended'&&future&&team===1;
      row.append(cell('td',future?(skipped?'X':'–'):(s.lines[team][i]??0),i===s.inning-1&&team===s.battingTeam?'current':''));
    }
    row.append(cell('td',s.score[team],'total'),cell('td',s.hits[team]),cell('td',s.errors[team]));body.append(row);
  }
  table.append(body);
}
function renderLog(){
  const log=$('eventLog');log.replaceChildren();
  if(!game.state.logs.length){log.append(cell('li','경기가 시작되면 플레이 기록이 표시됩니다.','empty-log'));return;}
  for(const event of game.state.logs){const li=document.createElement('li');li.append(cell('time',formatTime(event.time)),cell('strong',event.title),cell('span',event.detail));log.append(li);}
}
function renderChart(){
  const c=$('pitchChart'),ctx=c.getContext('2d'),w=c.width,h=c.height;
  ctx.clearRect(0,0,w,h);ctx.fillStyle='#10202b';ctx.fillRect(0,0,w,h);
  const zx=75,zy=47,zw=130,zh=146;
  ctx.strokeStyle='#274353';ctx.lineWidth=1;
  for(let x=10;x<w;x+=20){ctx.beginPath();ctx.moveTo(x,10);ctx.lineTo(x,h-10);ctx.stroke();}
  for(let y=10;y<h;y+=20){ctx.beginPath();ctx.moveTo(10,y);ctx.lineTo(w-10,y);ctx.stroke();}
  ctx.fillStyle='#31453544';ctx.fillRect(zx,zy,zw,zh);ctx.strokeStyle='#89a193';ctx.lineWidth=1.4;ctx.strokeRect(zx,zy,zw,zh);ctx.setLineDash([3,5]);
  for(let i=1;i<3;i++){ctx.beginPath();ctx.moveTo(zx+zw*i/3,zy);ctx.lineTo(zx+zw*i/3,zy+zh);ctx.stroke();ctx.beginPath();ctx.moveTo(zx,zy+zh*i/3);ctx.lineTo(zx+zw,zy+zh*i/3);ctx.stroke();}ctx.setLineDash([]);
  ctx.font='10px ui-monospace, monospace';ctx.fillStyle='#718b9c';ctx.textAlign='center';ctx.fillText('PITCH LOCATION',140,18);
  const history=game.state.pitchHistory;
  if(!history.length){ctx.fillStyle='#7f95a4';ctx.font='12px sans-serif';ctx.fillText('첫 투구를 기다리는 중',140,126);}
  for(let i=history.length-1;i>=0;i--){const p=history[i],x=140+p.x*zw/(2*.86),y=120+p.y*zh/(2*.86);ctx.globalAlpha=i===0?1:.7;ctx.beginPath();ctx.arc(x,y,i===0?9:7,0,Math.PI*2);ctx.fillStyle=p.strike?'#edcc7c':'#789ab2';ctx.fill();if(i===0){ctx.lineWidth=2;ctx.strokeStyle='#e9f1eb';ctx.stroke();}ctx.fillStyle='#16252f';ctx.font='bold 9px ui-monospace, monospace';ctx.fillText(history.length-i,x,y+3);}ctx.globalAlpha=1;
  const aim=game.state.aim;ctx.strokeStyle='#cc7668';ctx.lineWidth=1;const ax=140+aim.x*zw/(2*.86),ay=120+aim.y*zh/(2*.86);ctx.strokeRect(ax-5,ay-5,10,10);
}
function updateInterface(){
  const s=game.state;const playText=!s.running?(s.phase==='ended'?'다시 경기':'경기 시작'):s.paused?'경기 재개':'일시정지';
  $('playBtn').querySelector('span').textContent=playText;
  $('playBtn').querySelector('svg').innerHTML=s.running&&!s.paused?'<path d="M6 4v12M14 4v12" stroke="currentColor" stroke-width="4"/>':'<path d="m6 4 9 6-9 6Z" fill="currentColor" stroke="none"/>';
  $('debugPauseBtn').textContent=playText;
  $('matchLabel').textContent=`${s.teams[0].english} vs ${s.teams[1].english} · ${s.innings} INNINGS`;
  const phaseLabels={ready:s.userPitching?'구종 선택 · 투구 시작':'투수 준비',windup:s.userPitching?'릴리스 전 · 코스 조절':'투구 준비',pitch:'투구 중',contact:'타격 접촉',field:'타구 · 수비 진행',result:s.lastResult?.title||'판정',change:'공수 교대',ended:'경기 종료'};
  $('gameStatus').textContent=!s.running&&s.phase!=='ended'?'경기 시작을 눌러 플레이하세요':s.paused?'일시정지 · 경기 재개를 눌러주세요':`${s.inning}회 ${s.half==='top'?'초':'말'} · ${phaseLabels[s.phase]||s.phase}`;
  $('stateDot').style.background=s.paused?'#d5af65':s.running?'#a5c4ad':'#6f8594';
  const field=inField();
  $('batControls').hidden=!s.userBatting||field;$('pitchControls').hidden=!s.userPitching||field;$('watchControls').hidden=s.mode!=='watch';
  $('fieldControls').hidden=!field||!s.userPitching;$('runnerControls').hidden=!field||!s.userBatting;
  $('roleLabel').textContent=field&&s.userPitching?'FIELDING':field&&s.userBatting?'RUNNING':s.userBatting?'BATTING':s.userPitching?'PITCHING':'SPECTATOR';
  $('roleLabel').style.color=s.userBatting?'var(--yellow)':'var(--blue)';
  $('controlTitle').textContent=field&&s.userPitching?(s.options.autoField?'자동 수비 · 직접 송구 가능':'공을 따라 이동하고, 송구하세요'):field&&s.userBatting?'주자의 진루와 귀루를 지시하세요':s.userBatting?'공을 끝까지 보고, 스윙!':s.userPitching?'모션 중 코스를 정하세요':'다이아몬드 위의 한 경기';
  $('controlHint').textContent=field&&s.userPitching?'방향키 이동 · J 점프/다이빙 · 1–4 송구':field&&s.userBatting?'Q 진루 · E 정지 · R 귀루':s.userBatting?'방향키 / 마우스 조준 · Space 타격':'1–5 구종 선택 · Space 투구 · 릴리스 전 조준';
  $('powerBtn').setAttribute('aria-pressed',s.power);$('powerBtn').lastElementChild.textContent=s.power?'강진 타격':'일반 타격';
  $('pitchBtn').querySelector('strong').textContent=s.phase==='windup'?'코스 조절 중':'투구 시작';$('pitchBtn').disabled=!['ready','ended'].includes(s.phase);
  all('[data-pitch]').forEach(b=>{b.classList.toggle('active',b.dataset.pitch===s.pitchType);b.setAttribute('aria-pressed',b.dataset.pitch===s.pitchType);b.disabled=!['ready','result','ended'].includes(s.phase);});
  $('fieldAutoBtn').setAttribute('aria-pressed',!!s.options.autoField);$('fieldAutoBtn').textContent=s.options.autoField?'수비 AUTO':'수비 수동';
  $('fielderLockBtn').setAttribute('aria-pressed',fielderLocked||keys.has('ShiftLeft')||keys.has('ShiftRight'));
  const selectedFielder=s.fieldPlay?.fielders?.[s.fieldPlay.selected];
  $('fieldActionBtn').disabled=!field||!['flight','chase'].includes(s.fieldPlay?.stage)||s.fieldPlay?.possession!=null||!!selectedFielder?.action||(selectedFielder?.actionCooldown||0)>0;
  all('[data-runner]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.runner===(!s.fieldPlay?.runnerCommand||s.fieldPlay.runnerCommand==='auto'?'advance':s.fieldPlay.runnerCommand)));
  all('[data-throw]').forEach(b=>{b.disabled=!field||s.fieldPlay?.possession==null||!!s.fieldPlay?.throw;});
  $('autoLabel').textContent=`수비 ${s.options.autoField?'AUTO':'수동'} · 주루 지시`;
  const knob=field?fieldPad:s.aim;$('aimKnob').style.left=`${50+knob.x*34}%`;$('aimKnob').style.top=`${50+knob.y*34}%`;
  const cheats=Object.values(s.cheats).filter(Boolean).length;$('cheatCount').textContent=cheats?`${cheats} ON`:'OFF';$('cheatCount').classList.toggle('on',cheats>0);
  $('metricPhase').textContent=s.paused?'PAUSED':s.phase.toUpperCase();$('metricTime').textContent=formatTime(s.time,true);
  $('metricSpeed').replaceChildren(document.createTextNode(s.lastPitch?`${s.lastPitch.speed} `:'— '),cell('small','km/h'));
  $('metricPitch').textContent=s.lastPitch?`${PITCHES.find(p=>p.id===s.lastPitch.type)?.name||''} · ${s.lastPitch.strike?'스트라이크 코스':'볼 코스'}`:'아직 투구가 없습니다';
  $('metricContact').replaceChildren(document.createTextNode(`${s.stats.contacts} `),cell('small',`/ ${s.stats.swings}`));
  $('metricTiming').textContent=s.lastResult?.timing!=null?`스윙 타이밍 ${s.lastResult.timing>0?'늦음':'빠름'} ${Math.abs(s.lastResult.timing*100).toFixed(1)}%`:'타격 / 스윙';
  $('metricResult').textContent=s.lastResult?.title||'PLAY BALL';$('metricDetail').textContent=s.lastResult?.detail||'첫 번째 타석을 기다리는 중';
  $('logCount').textContent=s.logs.length;
  if(activeTab==='analysis'){
    renderChart();$('statPitches').textContent=s.stats.pitches;$('statRate').textContent=s.stats.swings?`${Math.round(s.stats.contacts/s.stats.swings*100)}%`:'0%';$('statHomeRuns').textContent=s.stats.homeRuns;$('statAim').textContent=`${s.aim.x.toFixed(2)} / ${s.aim.y.toFixed(2)}`;$('statStamina').textContent=`${Math.round(s.pitcher.stamina)}%`;$('statDistance').textContent=s.lastResult?.distance?`${Math.round(s.lastResult.distance)} m`:'—';
  }
  if(activeTab==='record'&&eventDirty){renderScore();renderLog();}
  motionLab.update();
  if(activeTab==='motion'){
    const info=renderer.getPresentationInfo?.(s,renderOptions),camera=info?.camera;
    const labels={ball:'타구',receiver:'송구 수신',runner:'주자',fielder:'선택 야수',plate:'타석',overview:'필드'};
    $('motionCamera').textContent=camera?`${labels[camera.target]||camera.target||'필드'} · ${Math.round(camera.x)}, ${Math.round(camera.y)}`:'—';
    $('motionEffects').textContent=info?.effectLabel||'—';
  }
  eventDirty=false;
}

let last=performance.now(),uiTime=0,fpsElapsed=0,fpsFrames=0,saveElapsed=0;
function frame(now){
  const rawDt=(now-last)/1000;last=now;const dt=clamp(rawDt,0,.25);
  if(!document.hidden){
    if(game.state.running&&!game.state.paused){
      let x=Number(keys.has('ArrowRight')||keys.has('KeyD'))-Number(keys.has('ArrowLeft')||keys.has('KeyA'));
      let y=Number(keys.has('ArrowDown')||keys.has('KeyS'))-Number(keys.has('ArrowUp')||keys.has('KeyW'));
      if(manualField()){
        const length=Math.max(1,Math.hypot(x,y));game.setFieldInput(x||y?x/length:fieldPad.x,x||y?y/length:fieldPad.y);
      }else if(!inField()&&(x||y)){const length=Math.hypot(x,y);game.setAim(game.state.aim.x+x/length*dt*2.8,game.state.aim.y+y/length*dt*2.8);}
    }
    // Preserve wall-clock speed on a slow display and substep large speed-up
    // values rather than letting the engine's catch-up bound discard time.
    let simulated=dt*simulationSpeed;
    while(simulated>0){const step=Math.min(simulated,.2);motionLab.advance(step);simulated-=step;}
    renderer.render(game.state,renderOptions);
    uiTime+=dt;fpsElapsed+=rawDt;fpsFrames++;saveElapsed+=dt;
    if(uiTime>.08||eventDirty){updateInterface();uiTime=0;}
    if(fpsElapsed>=.75){$('fps').textContent=Math.round(fpsFrames/fpsElapsed);fpsElapsed=0;fpsFrames=0;}
    if(saveElapsed>8){saveSnapshot();saveElapsed=0;}
  }
  requestAnimationFrame(frame);
}
updateInterface();requestAnimationFrame(frame);
window.addEventListener('pagehide',saveSnapshot);
// Explicit inspection hook for local development, never drawn into the game frame.
window.baseball={game,renderer,renderOptions,inspect:()=>game.exportState()};
