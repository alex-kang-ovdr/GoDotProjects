import {DodgeGame} from './engine.js';
import {GameRenderer} from './renderer.js';
import {Thumbstick} from './thumbstick.js';
import {InputLatch} from './input-latch.js';
import {MOTIONS} from './motions.js';
import {MotionInspector} from './motion-inspector.js';
import {characterProfile} from './characters.js';

const $=id=>document.getElementById(id);
const $$=query=>[...document.querySelectorAll(query)];
const SAVE_KEY='tongki-court-state-v1';
const PREFS_KEY='tongki-court-prefs-v1';
let activeTab='info',lastEvent=null,toastTimer=0;
let displayMode='native',crtScanlines=false,displayResizeFrame=0;
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const clock=n=>`${String(Math.floor(Math.max(0,n)/60)).padStart(2,'0')}:${String(Math.floor(Math.max(0,n)%60)).padStart(2,'0')}`;
function toast(message){$('toast').textContent=message;$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),2600);}

/** Small locally synthesized arcade cues. Audio is created only after a gesture. */
class ArcadeAudio{
 constructor(){this.enabled=false;this.ctx=null;this.last=0;}
 async toggle(){this.enabled=!this.enabled;if(this.enabled){try{this.ctx??=new(window.AudioContext||window.webkitAudioContext)();await this.ctx.resume();this.tone(440,.07,'sine',.035);}catch{this.enabled=false;toast('이 브라우저에서 효과음을 시작할 수 없습니다.');}}return this.enabled;}
 tone(freq,length=.1,wave='triangle',volume=.035,end=freq){if(!this.enabled||!this.ctx)return;const now=this.ctx.currentTime,o=this.ctx.createOscillator(),g=this.ctx.createGain();o.type=wave;o.frequency.setValueAtTime(freq,now);o.frequency.exponentialRampToValueAtTime(Math.max(30,end),now+length);g.gain.setValueAtTime(volume,now);g.gain.exponentialRampToValueAtTime(.001,now+length);o.connect(g).connect(this.ctx.destination);o.start(now);o.stop(now+length+.015);}
 event(e){if(!this.enabled)return;const t=this.ctx?.currentTime||0;if(t-this.last<.035)return;this.last=t;if(e.type==='throw')this.tone(260,.12,'triangle',.04,95);else if(e.type==='special'){this.tone(170,.28,'sawtooth',.035,580);setTimeout(()=>this.tone(700,.16,'triangle',.03,170),80);}else if(e.type==='hit')this.tone(130,.12,'square',.025,42);else if(e.type==='catch')this.tone(620,.13,'sine',.045,940);else if(e.type==='pass')this.tone(360,.08,'sine',.03,440);else if(e.type==='out')this.tone(430,.3,'triangle',.04,80);else if(e.type==='start'){[330,440,660].forEach((f,i)=>setTimeout(()=>this.tone(f,.15,'triangle',.035),i*100));}else if(e.type==='result'){(e.winner===null?[440,550,440]:e.winner===0?[440,550,660,880]:[440,330,220]).forEach((f,i)=>setTimeout(()=>this.tone(f,.25,'triangle',.04),i*130));}}
}
const audio=new ArcadeAudio();
const game=new DodgeGame({onEvent:e=>{lastEvent=e;audio.event(e);}});
const renderer=new GameRenderer($('game'));
const motionInspector=new MotionInspector({game,renderer,root:$('motion-inspector')});
function updateMotionInspector(){motionInspector.refresh();}
const input={x:0,y:0,throw:false,pass:false,jump:false,special:false,catch:false,switch:false};
const keys=new Set(),pointers=new Map(),inputLatch=new InputLatch();
const thumbstick=new Thumbstick($('thumbstick'),{onStart:startIfReady,onChange:readInput});
let lastRender=performance.now(),accumulator=0,renderCount=0,fpsStart=performance.now(),fps=60,drawMs=0,simMs=0,lastUI=0;
function readInput(){
 const actions=new Set(),pressedActions=new Set();for(const v of pointers.values()){if(v.action){pressedActions.add(v.action);actions.add(v.action);}}
 const keyX=Number(keys.has('ArrowRight')||keys.has('KeyD'))-Number(keys.has('ArrowLeft')||keys.has('KeyA'));
 const keyY=Number(keys.has('ArrowDown')||keys.has('KeyS'))-Number(keys.has('ArrowUp')||keys.has('KeyW'));
 input.analogMove=!(keyX||keyY)&&thumbstick.pointerId!==null;
 input.x=keyX||keyY?keyX:thumbstick.x;
 input.y=keyX||keyY?keyY:thumbstick.y;
 for(const [action,key] of Object.entries({throw:'KeyX',pass:'KeyZ',jump:'KeyC',special:'Space',switch:'KeyQ'}))input[action]=keys.has(key)||actions.has(action);
 for(const button of $$('[data-input]'))button.classList.toggle('pressed',input[button.dataset.input]||pressedActions.has(button.dataset.input));
 inputLatch.update(input);return input;
}
function clearInput(){keys.clear();pointers.clear();thumbstick.reset();readInput();inputLatch.cancel();game.cancelInput?.();}

// Source pixels stay 320×224. Only the CSS presentation size changes.
// Native uses square pixels and integer scale; CRT applies the optional TV ratio.
function resizeDisplay(){
 displayResizeFrame=0;
 const cabinet=$('game-cabinet'),court=$('court'),screen=$('screen-wrap');
 const cs=getComputedStyle(cabinet),ps=getComputedStyle(court);
 const pixels=v=>parseFloat(v)||0;
 const availableWidth=Math.max(1,Math.floor(cabinet.clientWidth-pixels(cs.paddingLeft)-pixels(cs.paddingRight)));
 const focusFallback=document.body.classList.contains('focus-game');
 const fullscreen=document.fullscreenElement===court||document.fullscreenElement===cabinet||focusFallback;
 const baseHeight=displayMode==='crt'?240:224;
 let availableHeight=Infinity;
 if(fullscreen){
  const viewportHeight=window.visualViewport?.height||window.innerHeight;
  const controls=(document.fullscreenElement===court||focusFallback)?court.querySelector('.toolbar').getBoundingClientRect().height+court.querySelector('.control-deck').getBoundingClientRect().height:0;
  const overhead=controls+cabinet.querySelector('.cabinet-label').getBoundingClientRect().height+cabinet.querySelector('.cabinet-footer').getBoundingClientRect().height+pixels(cs.paddingTop)+pixels(cs.paddingBottom)+pixels(ps.paddingTop)+pixels(ps.paddingBottom);
  availableHeight=Math.max(1,Math.floor(viewportHeight-overhead));
 }
 const limit=Math.min(availableWidth/320,availableHeight/baseHeight,fullscreen?Infinity:2);
 const integerScale=Math.floor(limit+1e-6);
 const width=integerScale>=1?320*integerScale:Math.max(1,Math.floor(limit*320));
 const height=width*baseHeight/320;
 cabinet.style.setProperty('--game-display-width',`${width}px`);
 cabinet.style.setProperty('--game-display-height',`${height}px`);
 cabinet.dataset.displayMode=displayMode;
 cabinet.dataset.displaySize=width<500?'small':'large';
 $('display-mode').value=displayMode;
 $('scanlines').disabled=displayMode!=='crt';
 $('scanlines').checked=displayMode==='crt'&&crtScanlines;
 $('scanline-help').textContent=displayMode==='crt'?'선택형 화면 줄무늬 효과':'CRT 화면비에서 선택';
 screen.classList.toggle('crt',displayMode==='crt'&&crtScanlines);
 // Measure the final CSS box rather than infer the user-facing scale from width.
 const actual=screen.getBoundingClientRect(),scale=actual.width/320;
 const scaleText=Math.abs(scale-Math.round(scale))<.005?String(Math.round(scale)):scale.toFixed(2).replace(/0+$/,'').replace(/\.$/,'');
 const fitted=integerScale<1?' · 맞춤':'';
 $('display-metrics').textContent=`320×224 · ${scaleText}×${displayMode==='crt'?' · CRT':''}${fitted}`;
 $('display-metrics').title=`원본 320×224 · 표시 ${Math.round(actual.width)}×${Math.round(actual.height)} · ${displayMode==='crt'?'CRT 화면비 4:3':'정사각 픽셀 10:7'}${fitted?' · 공간이 작아 축소 표시':''}`;
}
function scheduleDisplayResize(){if(!displayResizeFrame)displayResizeFrame=requestAnimationFrame(resizeDisplay);}
$('display-mode').addEventListener('change',()=>{displayMode=$('display-mode').value==='crt'?'crt':'native';clearInput();resizeDisplay();persistPreferences();});
window.addEventListener('resize',scheduleDisplayResize);
window.visualViewport?.addEventListener('resize',scheduleDisplayResize);
document.addEventListener('fullscreenchange',scheduleDisplayResize);
if(typeof ResizeObserver!=='undefined'){
 const displayObserver=new ResizeObserver(scheduleDisplayResize);
 displayObserver.observe($('court'));
 displayObserver.observe($('court').querySelector('.toolbar'));
 displayObserver.observe($('court').querySelector('.control-deck'));
}

function startPause(){clearInput();if(game.state.phase==='title'||game.state.phase==='result')game.start();else game.togglePause();updateUI();}
function startIfReady(){if(game.state.phase==='title')game.start();}
const keyCodes=new Set(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyW','KeyA','KeyS','KeyD','KeyX','KeyZ','KeyC','Space','KeyQ','KeyF','Enter','KeyP','Escape']);
window.addEventListener('keydown',e=>{
 if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||e.ctrlKey||e.altKey||e.metaKey)return;
 if(e.target.closest?.('button,a')&&['Enter','Space'].includes(e.code))return;
 if(!keyCodes.has(e.code))return;e.preventDefault();
 if(e.code==='Enter'||e.code==='KeyP'){if(!e.repeat)startPause();return;}
 if(e.code==='KeyF'){if(!e.repeat&&game.state.phase==='paused')startFormation();return;}
 if(e.code==='Escape'){if(document.body.classList.contains('focus-game')){document.body.classList.remove('focus-game');scheduleDisplayResize();}if(game.state.phase==='playing'){clearInput();game.togglePause();updateUI();}return;}
 if(game.state.phase==='title')startIfReady();keys.add(e.code);readInput();
});
window.addEventListener('keyup',e=>{keys.delete(e.code);readInput();});
window.addEventListener('blur',()=>{clearInput();if(game.state.phase==='playing'){game.togglePause();updateUI();}});
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearInput();if(game.state.phase==='playing')game.togglePause();}lastRender=performance.now();accumulator=0;updateUI();});
window.addEventListener('resize',clearInput);
document.addEventListener('fullscreenchange',clearInput);
for(const button of $$('[data-input]')){
 button.addEventListener('pointerdown',e=>{e.preventDefault();startIfReady();button.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{action:button.dataset.input});readInput();});
 const release=e=>{const ptr=pointers.get(e.pointerId);if(!ptr)return;pointers.delete(e.pointerId);readInput();if(e.type!=='pointerup'&&!input[ptr.action]){inputLatch.cancel(ptr.action);game.cancelInput?.(ptr.action);}button.classList.remove('pressed');};
 button.addEventListener('pointerup',release);button.addEventListener('pointercancel',release);button.addEventListener('lostpointercapture',release);button.addEventListener('contextmenu',e=>e.preventDefault());
 button.addEventListener('click',e=>{if(e.detail===0){startIfReady();inputLatch.pulse(button.dataset.input);}});
}
$('game').addEventListener('pointerdown',()=>{if(['title','result'].includes(game.state.phase))startPause();$('game').focus({preventScroll:true});});
$('start').addEventListener('click',()=>{startPause();$('game').focus({preventScroll:true});});
document.addEventListener('click',e=>{if(e.detail>0)e.target.closest?.('button')?.blur();});
function startFormation(){clearInput();if(!game.action('formation'))toast('공을 가진 채 일시정지 · 내야 4명 · 남은 횟수 필요');updateUI();}
$('formation').addEventListener('click',startFormation);
$('restart').addEventListener('click',()=>{clearInput();game.reset();game.start();updateUI();toast('새 경기를 시작했습니다.');});
$('sound').addEventListener('click',async()=>{const on=await audio.toggle();$('sound').setAttribute('aria-pressed',String(on));$('sound').setAttribute('aria-label',on?'효과음 끄기':'효과음 켜기');$('sound').title=on?'효과음 끄기':'효과음 켜기';$('sound').innerHTML=on?'<svg viewBox="0 0 24 24"><path d="m11 5-6 4H2v6h3l6 4zM16 8c3 3 3 5 0 8m3-11c5 5 5 9 0 14"/></svg>':'<svg viewBox="0 0 24 24"><path d="m11 5-6 4H2v6h3l6 4zM16 8l6 8m0-8-6 8"/></svg>';toast(on?'아케이드 효과음 ON':'효과음 OFF');});
$('fullscreen').addEventListener('click',async()=>{clearInput();if(document.body.classList.contains('focus-game')){document.body.classList.remove('focus-game');clearInput();scheduleDisplayResize();return;}try{if(document.fullscreenElement)await document.exitFullscreen();else if($('court').requestFullscreen)await $('court').requestFullscreen();else{document.body.classList.toggle('focus-game');scheduleDisplayResize();$('court').scrollIntoView({block:'start'});toast(document.body.classList.contains('focus-game')?'집중 화면 ON · 버튼을 다시 누르면 돌아갑니다.':'집중 화면 OFF');}}catch{document.body.classList.toggle('focus-game');scheduleDisplayResize();toast('집중 화면으로 전환했습니다.');}});
$('mode').addEventListener('change',()=>{const v=$('mode').value;game.setOption('practice',v==='practice');game.setOption('autoPlay',v==='watch');clearInput();if(game.state.phase==='result')game.reset();toast(v==='practice'?'연습 모드 · 체력이 계속 회복됩니다.':v==='watch'?'AI가 양 팀을 조작합니다.':'일반 경기 · 직접 조작');persistPreferences();updateUI();});
$('difficulty').addEventListener('change',()=>{game.setOption('difficulty',$('difficulty').value);toast(`난이도: ${$('difficulty').selectedOptions[0].text}`);persistPreferences();});
$('speed').addEventListener('change',()=>{$('debug-speed').value=$('speed').value;game.setOption('speed',Number($('speed').value));toast(`시뮬레이션 속도 ${$('speed').selectedOptions[0].text}`);updateUI();});
$('debug-speed').addEventListener('change',()=>{$('speed').value=$('debug-speed').value;$('speed').dispatchEvent(new Event('change'));});
$('arena').addEventListener('change',()=>{game.setOption('arena',$('arena').value);persistPreferences();toast(`${$('arena').selectedOptions[0].text}으로 변경했습니다.`);});
$('time-limit').addEventListener('change',()=>{game.setOption('timeLimit',Number($('time-limit').value));toast(Number($('time-limit').value)?`지금부터 ${$('time-limit').selectedOptions[0].text} 제한`:'시간제한 없이 진행합니다.');updateUI();});
$('scanlines').addEventListener('change',()=>{crtScanlines=$('scanlines').checked;resizeDisplay();persistPreferences();});
for(const checkbox of $$('[data-option]'))checkbox.addEventListener('change',()=>{game.setOption(checkbox.dataset.option,checkbox.checked);toast(`${checkbox.closest('label').querySelector('b').textContent} ${checkbox.checked?'ON':'OFF'}`);updateUI();});
for(const button of $$('[data-action]'))button.addEventListener('click',()=>{game.action(button.dataset.action);toast(lastEvent?.text||'테스트 실행 완료');updateUI();});
$('step').addEventListener('click',()=>{clearInput();if(game.state.phase==='title')game.start();if(game.state.phase==='result'){toast('다시 시작한 뒤 프레임을 진행하세요.');return;}if(game.state.phase==='playing')game.togglePause();if(typeof game.stepFrame==='function')game.stepFrame();else{const speed=game.options.speed;game.options.speed=1;game.state.phase='playing';game.step(1/60,{});if(game.state.phase==='playing')game.state.phase='paused';game.options.speed=speed;}renderer.draw(game.options.practice?{...game.state,timeLeft:0}:game.state,{arena:game.options.arena});updateUI();});
function setTab(tab,focus=false){if(!['info','tools','debug','guide','notes'].includes(tab))return;activeTab=tab;for(const b of $$('.tab')){const on=b.dataset.tab===tab;b.classList.toggle('active',on);b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1;}for(const p of $$('.tab-panel'))p.hidden=p.id!==`panel-${tab}`;if(focus)$(`tab-${tab}`).focus();updateUI();}
for(const b of $$('.tab')){b.addEventListener('click',()=>setTab(b.dataset.tab));b.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();e.stopPropagation();const tabs=$$('.tab');let i=tabs.indexOf(b);i=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;setTab(tabs[i].dataset.tab,true);});}
for(const b of $$('[data-open-tab]'))b.addEventListener('click',()=>{setTab(b.dataset.openTab);$('workbench').scrollIntoView({behavior:'smooth',block:'start'});});
function syncControls(){const o=game.options;$('mode').value=o.autoPlay?'watch':o.practice?'practice':'match';$('difficulty').value=o.difficulty;$('speed').value=String(o.speed);$('debug-speed').value=String(o.speed);$('arena').value=o.arena;$('time-limit').value=String(o.timeLimit);for(const cb of $$('[data-option]'))cb.checked=!!o[cb.dataset.option];}
function persistPreferences(){try{localStorage.setItem(PREFS_KEY,JSON.stringify({difficulty:game.options.difficulty,arena:game.options.arena,displayVersion:2,displayMode,scanlines:crtScanlines}));}catch{}}
try{const p=JSON.parse(localStorage.getItem(PREFS_KEY)||'null');if(p){game.setOption('difficulty',p.difficulty);game.setOption('arena',p.displayVersion===2?p.arena:'school');if(p.displayVersion===2){displayMode=p.displayMode==='crt'?'crt':'native';crtScanlines=!!p.scanlines;}}if(localStorage.getItem(SAVE_KEY))$('saved-status').textContent='저장된 경기 상태 있음';}catch{}
$('save-state').addEventListener('click',()=>{try{const payload={savedAt:new Date().toISOString(),game:game.snapshot()};localStorage.setItem(SAVE_KEY,JSON.stringify(payload));$('saved-status').textContent=`저장됨 · ${new Date().toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'})}`;toast('현재 경기 상태를 저장했습니다.');}catch{toast('브라우저 저장소를 사용할 수 없습니다. JSON으로 내보내세요.');}});
$('load-state').addEventListener('click',()=>{try{const raw=localStorage.getItem(SAVE_KEY);if(!raw){toast('저장한 경기 상태가 없습니다.');return;}const payload=JSON.parse(raw);game.restore(payload.game);if(game.state.phase==='playing')game.togglePause();clearInput();syncControls();updateUI();toast('경기를 불러왔습니다. 계속하기를 누르세요.');}catch(e){toast(`불러오기 실패: ${e.message}`);}});
$('export-state').addEventListener('click',()=>{const payload=JSON.stringify(game.snapshot(),null,2),blob=new Blob([payload],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`tongki-state-${Date.now()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('경기 상태 JSON을 내보냈습니다.');});
$('copy-state').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(JSON.stringify(game.snapshot(),null,2));toast('경기 상태를 복사했습니다.');}catch{toast('클립보드 접근이 불가능합니다. JSON 내보내기를 이용하세요.');}});
$('clear-log').addEventListener('click',()=>{game.events.length=0;updateUI();toast('이벤트 로그를 비웠습니다.');});
function renderRoster(team,target){
 const players=game.state.players.filter(p=>p.team===team),inner=players.filter(p=>p.role==='inner'&&p.alive).slice(0,4),fallen=players.filter(p=>!p.alive);while(inner.length<4&&fallen.length)inner.push(fallen.shift());
 const outer=players.filter(p=>p.role==='outer'&&p.alive),rows=inner.map(p=>{const row=document.createElement('div');row.className=`roster-row ${p.id===game.state.selectedId?'selected':''}`;const n=document.createElement('span');n.className='roster-number';n.textContent=p.number;const name=document.createElement('span');name.className='roster-name';name.textContent=p.name;name.title=characterProfile(p.team,p.kind).sourceName||p.name;const bar=document.createElement('span');bar.className=`roster-bar ${team?'away':''}`;const fill=document.createElement('i');fill.style.width=`${clamp(p.hp/p.maxHp*100,0,100)}%`;bar.append(fill);const hp=document.createElement('span');hp.className='roster-hp';hp.textContent=p.alive?Math.ceil(p.hp):'OUT';row.append(n,name,bar,hp);return row;});
 const bench=document.createElement('div');bench.className='roster-bench';bench.append(document.createTextNode(`외야 ${outer.length}명 `));for(let i=0;i<3;i++){const dot=document.createElement('span');dot.className=`bench-dot ${i>=outer.length?'out':''}`;bench.append(dot);}target.classList.toggle('away-roster',team===1);target.replaceChildren(...rows,bench);
}
function updateUI(){
 const s=game.state,o=game.options;
 const labels={title:'경기 시작',playing:'일시정지',paused:'계속하기',result:'다시 도전'};
 const ballHolder=s.players.find(p=>p.id===s.ball.holder),formationRemaining=s.formationUses?.[0]??3;$('formation').hidden=s.phase!=='paused'||ballHolder?.team!==0;$('formation').disabled=formationRemaining<=0||ballHolder?.role!=='inner'||!!ballHolder?.pendingAction||s.players.filter(p=>p.team===0&&p.role==='inner'&&p.alive).length!==4;$('formation-count').textContent=String(formationRemaining);
 $('start-label').textContent=labels[s.phase]||'경기 시작';$('start').querySelector('.play-icon').textContent=s.phase==='playing'?'Ⅱ':'▶';
 const status={title:'READY TO PLAY',playing:o.autoPlay?'AI EXHIBITION':o.practice?'PRACTICE SESSION':'MATCH IN PROGRESS',paused:'PAUSED',result:s.winner===null?'DRAW GAME':s.winner===0?'PLAYER 1 WINS':'MATCH FINISHED'};
 $('phase-status').textContent=status[s.phase];$('build-state').textContent=s.phase==='playing'?'SIMULATION RUNNING':s.phase==='paused'?'SIMULATION PAUSED':'SIMULATION READY';
 $('home-count').textContent=`${s.score[0]}명`;$('away-count').textContent=`${s.score[1]}명`;$('match-time').textContent=o.practice?`연습 ${clock(s.time)}`:o.timeLimit>0?`남은 ${clock(s.timeLeft)}`:clock(s.time);
 $('stat-shots').textContent=s.stats.shots;$('stat-hits').textContent=s.stats.hits;$('stat-catches').textContent=s.stats.catches;$('stat-specials').textContent=s.stats.specials;
 const selectedPlayer=game.selected(),isCounter=(selectedPlayer?.counterFrames||0)>0,isReady=!!selectedPlayer?.specialReady||!!selectedPlayer?.cheatSpecialReady;const charge=clamp(selectedPlayer?.charge||0,0,1);$('energy-number').textContent=isCounter?'반격 가능':isReady?'지금 놓기':charge>0?'타이밍 대기':'점프 후 X 유지';$('energy-bar').style.width=`${isReady||isCounter?100:charge*100}%`;$('energy-bar').classList.toggle('ready',isReady||isCounter);
 $('latest-event').textContent=game.events[0]?.text||'새 이벤트를 기다리는 중입니다.';
 const cheats=[['invincible','무적'],['infiniteSpecial','필살 타이밍 무제한'],['autoCatch','자동 캐치']].filter(([k])=>o[k]).map(([,v])=>v);if(!o.aiEnabled)cheats.push('AI 정지');$('active-cheats').textContent=cheats.length?cheats.join(' · '):'치트 OFF';$('active-cheats').style.color=cheats.length?'#ffae76':'';
 if(activeTab==='info'){renderRoster(0,$('home-roster'));renderRoster(1,$('away-roster'));}
 if(activeTab==='debug'){
  updateMotionInspector();
  renderer.drawDebug($('debug-canvas'),s);
  const selected=s.players.find(p=>p.id===s.selectedId),b=s.ball,data=[['RENDER',`${fps} fps · ${drawMs.toFixed(2)} ms`],['SIMULATION',`${simMs.toFixed(2)} ms / frame`],['FRAME / SUBSTEP',`${s.frame??0} / ${s.tick}`],['GAME TIME',`${s.time.toFixed(2)} s`],['BALL',b.mode.toUpperCase()+' · '+(b.shotKind||'normal').toUpperCase()],['BALL XYZ',`${b.x.toFixed(0)}, ${b.y.toFixed(0)}, ${b.z.toFixed(0)}`],['VELOCITY',`${Math.hypot(b.vx,b.vy).toFixed(1)} px/s`],['SELECTED',selected?`${selected.name} #${selected.number}`:'—'],['MOTION',selected?`${selected.pose} / ${selected.motionPhase||'hold'}`:'—'],['ACTION TICK',selected?`${selected.motionTick||0} / ${MOTIONS[selected.pose]?.totalTicks??'loop'}`:'—'],['SPRITE FRAME',String(selected?.motionFrame??0)],['CATCH WINDOW',selected?.motionPhase==='active'&&selected?.pose==='catch'?'ACTIVE':'—'],['COUNTER',`${selected?.counterFrames||0} f`],['FX / HITSTOP',`${s.effects.length} / ${s.hitstopFrames||0} f`],['CAMERA X',`${s.cameraX.toFixed(1)} px`],['TIME SCALE',`${o.speed}×`]];
  const dl=$('telemetry');dl.replaceChildren();for(const [k,v]of data){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=k;dd.textContent=v;dl.append(dt,dd);}
  const log=$('event-log');log.replaceChildren();for(const e of game.events){const row=document.createElement('div');row.className='event-row';const t=document.createElement('time');t.textContent=clock(e.time);const txt=document.createElement('span');txt.textContent=e.text;row.append(t,txt);log.append(row);}if(!game.events.length)log.textContent='기록이 없습니다.';
 }
}
function frame(now){
 const elapsed=Math.min(.1,(now-lastRender)/1000);lastRender=now;accumulator+=elapsed;
 const started=performance.now();readInput();let loops=0;while(accumulator>=1/60&&loops<6){game.step(1/60,inputLatch.take(input));accumulator-=1/60;loops++;}if(loops===6)accumulator=0;simMs=simMs*.9+(performance.now()-started)*.1;
 if(activeTab==='debug')motionInspector.advance(elapsed);
 const d=performance.now();renderer.draw(game.options.practice?{...game.state,timeLeft:0}:game.state,{arena:game.options.arena});drawMs=drawMs*.9+(performance.now()-d)*.1;
 renderCount++;if(now-fpsStart>=1000){fps=Math.round(renderCount*1000/(now-fpsStart));$('fps').textContent=fps;renderCount=0;fpsStart=now;}
 if(now-lastUI>180){updateUI();lastUI=now;}requestAnimationFrame(frame);
}
syncControls();setTab('info');resizeDisplay();requestAnimationFrame(frame);
// Local developer hooks expose the exact running game without adding framebuffer controls.
window.tongki={game,renderer,motionInspector,getState:()=>game.snapshot(),metrics:()=>({fps,drawMs,simMs,phase:game.state.phase})};
window.addEventListener('error',e=>{console.error('Tongki runtime:',e.message);});
