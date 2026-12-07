import { Game } from './sim.js';
import { Renderer } from './renderer.js';
import { CLASSES, CLASS_MAP, STAGES, SHOP } from './data.js';
import { getMove, MOTION_PROFILES } from './motion.js';

const $ = (id) => document.getElementById(id);
const storage = { get(key,fallback){try{return localStorage.getItem(key)??fallback;}catch{return fallback;}},set(key,value){try{localStorage.setItem(key,String(value));}catch{}} };
const fmt = n => Math.floor(Number(n)||0).toLocaleString('en-US');
let selectedClass = storage.get('mystara-class','fighter');
if(!CLASS_MAP[selectedClass]) selectedClass='fighter';
let difficulty = storage.get('mystara-difficulty','normal');
let bestScore = Number(storage.get('mystara-best-v3',0))||0;
let cheated=false, previousMode='', overlayKey='', helpPaused=false, motionInspection=false, toastTimer, fps=60;
const canvas=$('game-canvas');

// Small original synthesized arcade cues. Sound begins only after a user gesture.
class ArcadeAudio {
  constructor(){this.enabled=storage.get('mystara-audio','0')==='1';this.context=null;this.last={};}
  unlock(){if(!this.enabled)return;try{this.context??=new(window.AudioContext||window.webkitAudioContext)();if(this.context.state==='suspended')this.context.resume();}catch{this.enabled=false;}}
  tone(freq,seconds,type='square',volume=.035,slide=1,delay=0){
    if(!this.enabled||!this.context)return;
    const t=this.context.currentTime+delay,o=this.context.createOscillator(),g=this.context.createGain();
    o.type=type;o.frequency.setValueAtTime(freq,t);o.frequency.exponentialRampToValueAtTime(Math.max(20,freq*slide),t+seconds);
    g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(volume,t+.008);g.gain.exponentialRampToValueAtTime(.0001,t+seconds);
    o.connect(g);g.connect(this.context.destination);o.start(t);o.stop(t+seconds+.02);
  }
  play(name){
    if(!this.enabled)return;this.unlock();
    const now=performance.now();if(now-(this.last[name]||0)<45)return;this.last[name]=now;
    switch(name){
      case 'slash':this.tone(200,.075,'sawtooth',.025,.25);break;
      case 'hit':this.tone(115,.1,'square',.04,.22);this.tone(650,.04,'triangle',.035,.3);break;
      case 'hurt':this.tone(180,.19,'sawtooth',.035,.3);break;
      case 'jump':this.tone(130,.12,'triangle',.035,2.4);break;
      case 'spell':this.tone(180,.28,'sawtooth',.02,3.8);this.tone(720,.4,'sine',.035,.55,.08);break;
      case 'coin':this.tone(880,.07,'square',.018);this.tone(1320,.13,'square',.018,1,.06);break;
      case 'heal':case 'buy':[440,554,660].forEach((f,i)=>this.tone(f,.15,'triangle',.03,1,i*.08));break;
      case 'death':this.tone(150,.4,'sawtooth',.025,.15);break;
      case 'boss':[130,138,146].forEach((f,i)=>this.tone(f,.7,'sawtooth',.013,.75,i*.1));break;
      case 'win':[392,494,587,784].forEach((f,i)=>this.tone(f,.32,'triangle',.04,1,i*.14));break;
      case 'select':this.tone(440,.07,'triangle',.035,1.4);break;
    }
  }
  toggle(){this.enabled=!this.enabled;storage.set('mystara-audio',this.enabled?'1':'0');this.unlock();this.play('select');updateAudioButton();}
}
const audio=new ArcadeAudio();
function updateAudioButton(){
  $('sound-button').setAttribute('aria-pressed',String(audio.enabled));
  $('sound-button').setAttribute('aria-label',audio.enabled?'사운드 끄기':'사운드 켜기');
  $('sound-button').title=audio.enabled?'사운드 끄기':'사운드 켜기';
  $('sound-waves').setAttribute('d',audio.enabled?'M15 8c3 2 3 6 0 8m3-11c5 4 5 10 0 14':'m16 9 6 6m0-6-6 6');
}
function toast(text){if(!text)return;$('toast').textContent=text;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2200);}
function event(e){if(!e)return;if(e.type==='sound')audio.play(e.name);if(e.type==='toast')toast(e.text);}
const game=new Game({onEvent:event});
const renderer=new Renderer(canvas);
game.previewClass=selectedClass;
updateAudioButton();

const held=new Set(), pressed=new Set(), touchHeld=new Map();
let stick={x:0,y:0,pointer:null};
const keyMap={KeyJ:'attack',KeyZ:'attack',KeyK:'jump',KeyX:'jump',Space:'jump',KeyQ:'cycle',KeyC:'cycle',KeyI:'item',KeyV:'item',KeyL:'guard',KeyU:'magic',KeyE:'backstep',KeyR:'rise',KeyF:'charge',KeyG:'crouch',KeyT:'slide',KeyH:'desperate',ShiftLeft:'dash',ShiftRight:'dash'};
const movementCodes=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
function releaseInputs(){held.clear();pressed.clear();touchHeld.clear();stick={x:0,y:0,pointer:null};$('stick-knob').style.transform='';document.querySelectorAll('.pressed').forEach(x=>x.classList.remove('pressed'));}
function input(){
  let x=(held.has('KeyD')||held.has('ArrowRight')?1:0)-(held.has('KeyA')||held.has('ArrowLeft')?1:0),y=(held.has('KeyS')||held.has('ArrowDown')?1:0)-(held.has('KeyW')||held.has('ArrowUp')?1:0);
  x+=stick.x;y+=stick.y;const len=Math.hypot(x,y);if(len>1){x/=len;y/=len;}
  const isHeld=a=>[...held].some(k=>keyMap[k]===a)||[...touchHeld.values()].includes(a);
  const value={x,y,attack:isHeld('attack'),attackPressed:pressed.has('attack'),guard:isHeld('guard'),jump:pressed.has('jump'),jumpHeld:isHeld('jump'),magic:pressed.has('magic'),item:pressed.has('item'),cycle:pressed.has('cycle'),dash:pressed.has('dash'),backstep:pressed.has('backstep'),crouch:pressed.has('crouch'),slide:pressed.has('slide'),charge:pressed.has('charge'),rise:pressed.has('rise'),desperate:pressed.has('desperate')};
  pressed.clear();return value;
}
window.addEventListener('keydown',e=>{
  if(['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName))return;
  if($('help-dialog').open)return;
  if(e.code==='Escape'||e.code==='KeyP'){e.preventDefault();if(!e.repeat)togglePause();return;}
  if(e.code==='Enter'&&game.mode==='title'){e.preventDefault();if(!e.repeat)start();return;}
  if(movementCodes.has(e.code)||keyMap[e.code]){e.preventDefault();audio.unlock();if(!held.has(e.code)&&keyMap[e.code])pressed.add(keyMap[e.code]);held.add(e.code);}
});
window.addEventListener('keyup',e=>{held.delete(e.code);});
window.addEventListener('blur',()=>{releaseInputs();if(game.mode==='playing')game.pause();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){releaseInputs();if(game.mode==='playing')game.pause();}});

const joystick=$('joystick');
function moveStick(e){
  if(e.pointerId!==stick.pointer)return;
  const r=joystick.getBoundingClientRect(),limit=r.width*.31;
  let x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2,len=Math.hypot(x,y);
  if(len>limit){x*=limit/len;y*=limit/len;}
  stick.x=Math.abs(x/limit)<.13?0:x/limit;stick.y=Math.abs(y/limit)<.13?0:y/limit;
  $('stick-knob').style.transform=`translate(${x}px,${y}px)`;
}
joystick.addEventListener('pointerdown',e=>{e.preventDefault();if(stick.pointer!==null)return;audio.unlock();stick.pointer=e.pointerId;joystick.setPointerCapture(e.pointerId);moveStick(e);});
joystick.addEventListener('pointermove',moveStick);
function endStick(e){if(e.pointerId!==stick.pointer)return;stick={x:0,y:0,pointer:null};$('stick-knob').style.transform='';}
joystick.addEventListener('pointerup',endStick);joystick.addEventListener('pointercancel',endStick);joystick.addEventListener('lostpointercapture',endStick);
document.querySelectorAll('[data-action]').forEach(button=>{
  button.addEventListener('pointerdown',e=>{e.preventDefault();audio.unlock();const a=button.dataset.action;touchHeld.set(e.pointerId,a);pressed.add(a);button.classList.add('pressed');button.setPointerCapture(e.pointerId);});
  const end=e=>{touchHeld.delete(e.pointerId);button.classList.remove('pressed');};
  button.addEventListener('pointerup',end);button.addEventListener('pointercancel',end);button.addEventListener('lostpointercapture',end);
  button.addEventListener('contextmenu',e=>e.preventDefault());
});

function start(){
  if(!renderer.loaded)return;
  difficulty=$('difficulty')?.value||difficulty;storage.set('mystara-difficulty',difficulty);storage.set('mystara-class',selectedClass);
  game.start(selectedClass,difficulty);releaseInputs();audio.unlock();audio.play('select');
  motionInspection=false;fillMotionOptions();
  cheated=!!(game.options.godmode||game.options.infiniteMagic||!game.options.ai||game.options.speed!==1);
  syncDebug();renderOverlay(true);canvas.focus({preventScroll:true});
}
function togglePause(){releaseInputs();if(game.mode==='playing')game.pause();else if(game.mode==='paused')game.resume();renderOverlay(true);}
function title(){releaseInputs();motionInspection=false;game.mode='title';game.previewClass=selectedClass;renderOverlay(true);}
function rememberScore(){if(!cheated&&game.score>bestScore){bestScore=Math.floor(game.score);storage.set('mystara-best-v3',bestScore);}}
function renderTitle(){
  return `<div class="selection-panel"><div class="selection-label">플레이할 직업을 선택하세요</div><div class="classes" role="group" aria-label="직업 선택">${CLASSES.map(c=>`<button class="class-tile ${selectedClass===c.id?'selected':''}" data-class="${c.id}" aria-pressed="${selectedClass===c.id}" title="${c.name} · ${c.subtitle}"><canvas width="96" height="96" data-portrait="${c.id}" aria-hidden="true"></canvas><span class="class-name">${c.name}</span><span class="class-en">${c.english}</span></button>`).join('')}</div><div class="class-info"><strong id="selected-class-title"></strong><p id="selected-class-description"></p></div><div class="title-actions"><select id="difficulty" aria-label="난이도"><option value="easy" ${difficulty==='easy'?'selected':''}>모험가 · 쉬움</option><option value="normal" ${difficulty==='normal'?'selected':''}>아케이드 · 보통</option><option value="hard" ${difficulty==='hard'?'selected':''}>영웅 · 어려움</option></select><button class="primary-button" id="start-button">모험 시작</button></div><p class="best-score">HIGH SCORE ${String(bestScore).padStart(8,'0')} <span aria-hidden="true">·</span> ENTER로 시작</p></div>`;
}
function updateSelection(){
  const c=CLASS_MAP[selectedClass];game.previewClass=selectedClass;
  $('selected-class-title').textContent=c.subtitle;$('selected-class-description').textContent=c.description;
  document.querySelectorAll('[data-class]').forEach(b=>{b.classList.toggle('selected',b.dataset.class===selectedClass);b.setAttribute('aria-pressed',String(b.dataset.class===selectedClass));});
  document.querySelectorAll('[data-portrait]').forEach(c=>renderer.portrait(c,c.dataset.portrait,c.dataset.portrait===selectedClass));
  if(!$('debug-panel').classList.contains('hidden'))fillMotionOptions();
}
function renderOverlay(force=false){
  const mode=game.mode,key=mode==='shop'?`${mode}-${game.gold}-${game.weaponLevel||game.player?.weaponLevel||0}`:mode;
  if(!force&&key===overlayKey)return;overlayKey=key;
  $('screen-pause').classList.toggle('hidden',mode!=='playing');$('touch-controls').classList.toggle('menu-active',mode!=='playing');
  const o=$('menu-overlay');o.classList.toggle('title-menu',mode==='title');
  $('character-panel').classList.toggle('hidden',mode!=='title');$('play-area').classList.toggle('is-title',mode==='title');
  $('session-controls').classList.toggle('hidden',mode==='title');$('outside-pause').textContent=mode==='paused'?'계속하기':'일시정지';$('outside-pause').disabled=!['playing','paused'].includes(mode);
  if(mode!=='title')$('character-panel').innerHTML='';
  switch(mode){
    case 'title':o.innerHTML='';$('character-panel').innerHTML=renderTitle();updateSelection();document.querySelectorAll('[data-class]').forEach(b=>b.addEventListener('click',()=>{selectedClass=b.dataset.class;updateSelection();audio.play('select');}));$('start-button').addEventListener('click',start);break;
    case 'playing':o.innerHTML='';break;
    case 'paused':if(motionInspection){o.innerHTML='';break;}o.innerHTML=`<div class="modal-panel"><span class="pause-label">TAKE A BREATH</span><h2>잠시 쉬어가세요</h2><p class="modal-description">모험은 여기서 기다리고 있습니다.</p><div class="menu-actions"><button class="primary-button" id="resume-button">계속하기</button><button class="secondary-button" id="title-button">직업 선택</button></div></div>`;$('resume-button').onclick=()=>{game.resume();releaseInputs();renderOverlay(true);};$('title-button').onclick=title;break;
    case 'shop':{
      const symbols={potion:'♜',mana:'✧',dagger:'†',oil:'♟',weapon:'⚔',heal:'✚'};
      o.innerHTML=`<div class="modal-panel"><div class="shop-heading"><div><span class="eyebrow">THE WAYFARER’S REST</span><h2>여행자의 상점</h2></div><span class="gold-badge">${fmt(game.gold)} G</span></div><p class="shop-note">다음 여정을 준비하세요. 구입한 아이템은 즉시 적용됩니다.</p><div class="shop-grid">${SHOP.map(s=>`<button class="shop-card" data-buy="${s.id}" ${game.gold<s.cost?'disabled':''}><span class="shop-symbol" aria-hidden="true">${symbols[s.id]}</span><strong>${s.name}</strong><small>${s.description}</small><span class="shop-price">${s.cost} G</span></button>`).join('')}</div><button class="primary-button" id="leave-shop">여정 계속</button></div>`;
      document.querySelectorAll('[data-buy]').forEach(b=>b.onclick=()=>{const item=SHOP.find(s=>s.id===b.dataset.buy);if(game.buy(item.id)){audio.play('buy');toast(`${item.name} 구입 완료`);}else toast('지금은 구입할 수 없습니다.');renderOverlay(true);});
      $('leave-shop').onclick=()=>{game.leaveShop();releaseInputs();renderOverlay(true);};break;
    }
    case 'route':o.innerHTML=`<div class="modal-panel"><span class="eyebrow">CHOOSE YOUR PATH</span><h2>갈림길의 선택</h2><p class="modal-description">마을을 가로지르는 두 개의 길.<br>어느 길로 나아가겠습니까?</p><div class="route-grid"><button class="route-card" data-route="forest"><span>VILLAGE AT DUSK</span><strong>저녁의 마을</strong><small>놀의 매복을 돌파하세요.<br>어둠이 내리기 전 마을을 지나세요.</small></button><button class="route-card crypt" data-route="crypt"><span>VILLAGE AT NIGHT</span><strong>밤의 마을</strong><small>깨어난 망자들을 잠재우세요.<br>성스러운 마법이 빛나는 곳.</small></button></div></div>`;document.querySelectorAll('[data-route]').forEach(b=>b.onclick=()=>{game.chooseRoute(b.dataset.route);releaseInputs();renderOverlay(true);});break;
    case 'gameover':case 'victory':{
      rememberScore();const won=mode==='victory';
      o.innerHTML=`<div class="modal-panel"><p class="loss-crest">${won?'♛':'✦'}</p><span class="eyebrow">${won?'THE SHADOW HAS FALLEN':'YOUR STORY IS NOT OVER'}</span><h2>${won?'미스타라에 빛이 돌아왔다':'쓰러져도, 다시 한 번'}</h2><p class="modal-description">${won?'붉은 용을 쓰러뜨리고 모험을 완수했습니다.':'검을 다시 들 준비가 되었나요?'}</p><div class="stats-row"><div><small>SCORE</small><strong>${fmt(game.score)}</strong></div><div><small>ENEMIES</small><strong>${game.kills||0}</strong></div><div><small>BEST COMBO</small><strong>${game.bestCombo||0}</strong></div></div>${cheated?'<p class="shop-note">테스트 모드 · 최고 점수에는 반영되지 않습니다.</p>':''}<div class="menu-actions"><button class="primary-button" id="retry-button">${won?'다시 모험하기':'재도전'}</button><button class="secondary-button" id="title-button">직업 선택</button></div></div>`;
      $('retry-button').onclick=start;$('title-button').onclick=title;break;
    }
    default:o.innerHTML='';
  }
}

function syncDebug(){
  const o=game.options;$('godmode').checked=!!o.godmode;$('infinite-magic').checked=!!o.infiniteMagic;$('hitboxes').checked=!!o.hitboxes;$('ai-enabled').checked=o.ai!==false;$('game-speed').value=String(o.speed??1);
}

const motionNames={normal1:'기본 공격 1',normal2:'연속 공격 2',normal3:'연속 공격 3',normal4:'연속 공격 4',normal5:'연속 공격 5',normal6:'연속 공격 6',heavy:'강공격',kick:'마무리 공격',run:'달리기',dashAttack:'달리기 공격',jump:'점프',jumpAttack:'점프 공격',downAttack:'공중 내려찍기',crouch:'앉기',crouchWalk:'앉아 이동',crouchAttack:'앉아 공격',slide:'슬라이딩',backstep:'백스텝',guard:'방패 가드',charge:'돌진기',rise:'대공기',desperate:'메가크러시',turnUndead:'턴 언데드',cast:'주문 시전',groundAttack:'다운 공격',pickup:'줍기',hurt:'피격',knockdown:'다운',getup:'기상'};
function fillMotionOptions(){
 const classId=game.mode==='title'?selectedClass:game.player.classId,profile=MOTION_PROFILES[classId];
 $('motion-select').innerHTML=Object.entries(motionNames).filter(([id])=>{
  if(/^normal\d/.test(id))return Number(id.slice(6))<=(profile?.chain||1);
  if(['guard'].includes(id))return !['mage','thief'].includes(classId);
  if(['charge','rise','desperate'].includes(id))return classId!=='mage'&&(id!=='desperate'||classId!=='cleric');
  if(id==='turnUndead')return classId==='cleric';
  if(id==='cast')return ['elf','cleric','mage'].includes(classId);
  if(id==='kick')return classId!=='mage';
  return true;
 }).map(([id,name])=>`<option value="${id}">${name}</option>`).join('');
}
$('motion-play').onclick=()=>{
 const chosen=$('motion-select').value;
 if(!['playing','paused'].includes(game.mode)){game.start(selectedClass,difficulty);fillMotionOptions();$('motion-select').value=chosen;}
 motionInspection=true;cheated=true;releaseInputs();game.debug('ai',false);game.debug('motion',$('motion-select').value);syncDebug();renderOverlay(true);canvas.focus({preventScroll:true});
};
$('motion-step').onclick=()=>{if(game.mode==='title')return;motionInspection=true;cheated=true;releaseInputs();game.pause();game.debug('step');renderOverlay(true);};
$('motion-pause').onclick=()=>{motionInspection=true;togglePause();};
$('motion-dummy').onclick=()=>{if(!['playing','paused'].includes(game.mode)){game.start(selectedClass,difficulty);fillMotionOptions();}motionInspection=true;cheated=true;game.debug('ai',false);game.debug('dummy');syncDebug();renderOverlay(true);canvas.focus({preventScroll:true});};
function updateMotionReadout(){
 if($('debug-panel').classList.contains('hidden'))return;
 const p=game.player,action=p.action||p.state||'idle',move=p.action?getMove(p.classId,action):null,tick=p.action?p.actionTick||0:(p.anim||0)*60;
 const duration=p.action?(p.actionDurationTicks||move.totalTicks):0;
 const phase={startup:'준비',active:'판정',recovery:'회수',loop:'반복',rising:'상승',falling:'하강'}[renderer.playerPose?.phase]||p.state;
 $('motion-readout').textContent=`${motionNames[action]||action} · ${phase} · ${Math.floor(tick)}${duration?` / ${duration}`:''}F · 그림 ${(renderer.playerPose?.index??0)+1} / ${renderer.playerPose?.frameCount||1}`;
 $('motion-progress').value=duration?Math.min(1,tick/duration):0;
 const history=game.snapshot().commands||[];
 $('command-history').textContent=history.slice(-10).map(x=>`${x.tick}F:${x.name}`).join('  ');
 $('motion-pause').textContent=game.mode==='paused'?'재생':'정지';
 const fx=renderer.fxPoses?.find(e=>e.preview)||renderer.fxPoses?.[0];
 $('fx-readout').textContent=fx?`${fx.clip} · ${Math.floor(fx.tick)}F · 그림 ${fx.index+1}/${fx.frameCount}`:'';
}
function fillFxOptions(){
 const names={hit:'명중',hitSpark:'명중',guard:'방패 방어',guardSpark:'방패 방어',dust:'먼지',slideDust:'슬라이딩 먼지',magicMissile:'매직 미사일',fireball:'파이어 볼',explosion:'폭발',fireballImpact:'파이어 볼 폭발',lightning:'라이트닝 볼트',iceStorm:'아이스 스톰',cloudkill:'클라우드킬',heal:'회복',turnUndead:'턴 언데드',dagger:'투척 단검',hammer:'투척 해머',arrow:'화살',oil:'오일',flame:'화염',slingStone:'슬링'};
 $('fx-select').innerHTML=Object.entries(renderer.fx?.data.clips||{}).filter(([,clip])=>clip.frames?.length).map(([id,clip])=>`<option value="${id}">${names[id]||clip.name||id}</option>`).join('');
}
$('fx-play').onclick=()=>{
 if(!renderer.loaded)return;
 if(!['playing','paused'].includes(game.mode)){game.start(selectedClass,difficulty);fillMotionOptions();}
 const kind=$('fx-select').value,clip=renderer.fx.data.clips[kind];if(!clip)return;
 motionInspection=true;cheated=true;releaseInputs();game.debug('ai',false);
 game.debug('fx',{kind,life:Math.max(.15,clip.frames.reduce((n,f)=>n+(f.holdTicks||4),0)/60),z:clip.layer==='ground'?0:60});
 syncDebug();renderOverlay(true);canvas.focus({preventScroll:true});
};
$('fx-clear').onclick=()=>{game.debug('clearFx');};
$('screen-pause').onclick=togglePause;
$('outside-pause').onclick=togglePause;
$('sound-button').onclick=()=>audio.toggle();
$('fullscreen-button').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if($('play-area').requestFullscreen)await $('play-area').requestFullscreen();else toast('이 브라우저에서는 가로 방향으로 회전해 주세요.');}catch{toast('전체 화면을 지원하지 않는 브라우저입니다.');}};
function openHelp(){helpPaused=game.mode==='playing';if(helpPaused)game.pause();releaseInputs();renderOverlay(true);$('help-dialog').showModal();}
function closeHelp(){$('help-dialog').close();if(helpPaused&&game.mode==='paused')game.resume();helpPaused=false;renderOverlay(true);}
$('help-button').onclick=openHelp;$('help-close').onclick=closeHelp;$('help-done').onclick=closeHelp;
$('help-dialog').addEventListener('cancel',e=>{e.preventDefault();closeHelp();});
$('help-dialog').addEventListener('click',e=>{if(e.target===$('help-dialog')){const r=$('help-dialog').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeHelp();}});
$('debug-toggle').onclick=()=>{const open=$('debug-panel').classList.toggle('hidden')===false;$('debug-toggle').setAttribute('aria-expanded',String(open));$('debug-chevron').textContent=open?'⌃':'⌄';if(open)fillMotionOptions();else{motionInspection=false;renderOverlay(true);}};
for(const [id,name] of [['godmode','godmode'],['infinite-magic','infiniteMagic'],['hitboxes','hitboxes'],['ai-enabled','ai']]){
  $(id).onchange=e=>{game.debug(name,e.target.checked);if(name!=='hitboxes'&&(name!=='ai'||!e.target.checked))cheated=true;toast(`${e.target.parentElement.textContent.trim()} ${e.target.checked?'ON':'OFF'}`);canvas.focus({preventScroll:true});};
}
$('game-speed').onchange=e=>{game.debug('speed',Number(e.target.value));if(Number(e.target.value)!==1)cheated=true;canvas.focus({preventScroll:true});};
document.querySelectorAll('[data-debug]').forEach(b=>b.onclick=()=>{if(game.mode==='title'){toast('모험을 시작한 뒤 사용할 수 있습니다.');return;}cheated=true;game.debug(b.dataset.debug,b.dataset.debug==='gold'?300:undefined);renderOverlay(true);canvas.focus({preventScroll:true});});
$('stage-jump').onchange=e=>{const stage=e.target.value;if(!stage)return;if(game.mode==='title')game.start(selectedClass,difficulty);cheated=true;game.debug('stage',stage);releaseInputs();renderOverlay(true);e.target.value='';canvas.focus({preventScroll:true});};
$('character-reset').onclick=title;

// Fixed 60 Hz simulation. The renderer is decoupled from the update cadence.
let last=performance.now(),accumulator=0,statsTimer=0,frames=0,fpsTimer=0,renderMs=0;
function frame(now){
  const rawDt=(now-last)/1000,dt=Math.min(rawDt,.25);last=now;accumulator+=dt;frames++;fpsTimer+=rawDt;
  if(fpsTimer>=.5){fps=frames/fpsTimer;frames=0;fpsTimer=0;}
  let safety=0;while(accumulator>=1/60&&safety++<15){game.update(1/60,input());accumulator-=1/60;}
  accumulator=Math.min(accumulator,1/60);
  const renderStart=performance.now();renderer.render(game,dt);renderMs=renderMs*.9+(performance.now()-renderStart)*.1;renderOverlay();updateMotionReadout();
  if(game.mode!==previousMode){
    if(['shop','route','victory','gameover','paused'].includes(game.mode))releaseInputs();
    if(['victory','gameover'].includes(game.mode))rememberScore();previousMode=game.mode;
  }
  statsTimer+=dt;if(statsTimer>.3){
    statsTimer=0;const p=game.player;
    $('location-label').textContent=game.mode==='title'?'THE ADVENTURE AWAITS':game.stage.english;
    $('session-label').innerHTML=game.mode==='title'?'384 × 224 <em>·</em> 4:3':`${CLASS_MAP[p.classId||selectedClass]?.english||'HERO'} <em>·</em> 384 × 224`;
    $('run-status').textContent=game.mode==='title'?'검을 들고, 당신의 모험을 시작하세요.':`${game.stage.name} · ${game.kills||0} 처치 · ${fmt(game.gold)} G${cheated?' · 테스트 모드':''}`;
    if(game.mode!=='title'){
     const wheel=game.wheel,entry=wheel?.open?wheel.entries?.[wheel.index]:game.selection;
     const count=entry?.count<0?'무제한':`${entry?.count??0}${entry?.kind==='spell'?'회':'개'}`;
     $('item-status').textContent=entry?`${entry.name} · ${count}${wheel?.open?' · C 선택 / B 페이지 / D 확정':''}`:'C로 아이템 선택';
    }
    $('debug-stats').textContent=`${Math.round(fps)} FPS · DRAW ${renderMs.toFixed(1)} ms · ENEMY ${(game.enemies||[]).filter(e=>!e.dead&&e.hp>0).length} · X ${Math.round(p?.x||0)} / ${game.stage.width}`;
  }
  requestAnimationFrame(frame);
}
syncDebug();
try{await renderer.ready;fillFxOptions();renderOverlay(true);$('loading').remove();last=performance.now();requestAnimationFrame(frame);}
catch(error){console.error(error);$('loading').innerHTML='<p>게임 그래픽을 불러오지 못했습니다.</p><button class="primary-button" id="reload-button">다시 불러오기</button>';$('reload-button').onclick=()=>location.reload();}

// A small documented read API helps future debugging without putting telemetry in the game frame.
window.MystaraQuest={snapshot:()=>({...game.snapshot(),fps:Math.round(fps),cheated,selectedClass,difficulty,render:{width:384,height:224,aspect:'4:3',originalSprites:true,assetsReady:renderer.loaded,pose:renderer.playerPose,fx:renderer.fxPoses||[]}}),version:'4.0.0'};
