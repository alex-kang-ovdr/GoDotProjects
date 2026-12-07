import {Duel,WIDTH,HEIGHT,FLOOR,SPECIAL_NAMES} from './engine.js';
import {ArcadeArt,CHARS,STAGES} from './art.js';
import {ArcadeAudio} from './audio.js';
import {FX_ASSETS} from './fx-data.js';
import {animationKey,animationTick,motionInfo,motionTiming,RASTER_FIGHTERS} from './motion.js';
const $=id=>document.getElementById(id),canvas=$('game'),ctx=canvas.getContext('2d',{alpha:false});
ctx.imageSmoothingEnabled=false;
const art=new ArcadeArt(),audio=new ArcadeAudio();
const byId=Object.fromEntries(CHARS.map(c=>[c.id,c]));
const kanji=Object.fromEntries(CHARS.map(c=>[c.id,c.kanji]));
let selected='haohmaru',mode='arcade',hasStarted=false,showBoxes=false,showInputs=false,forceTouch=false,activeDialog=null;
let toastTimer,announcement='',announcementTimer=0,lastCounter=0;
const settings={stage:'castle',opponent:'genjuro',difficulty:'normal'};
try{const saved=JSON.parse(localStorage.getItem('samurai-iv-options')||'{}');if(byId[saved.selected])selected=saved.selected;if(STAGES.some(s=>s.id===saved.stage))settings.stage=saved.stage;if(byId[saved.opponent])settings.opponent=saved.opponent;if(['easy','normal','hard'].includes(saved.difficulty))settings.difficulty=saved.difficulty;if(saved.sound===false)audio.enabled=false;}catch{}
function saveSettings(){try{localStorage.setItem('samurai-iv-options',JSON.stringify({...settings,selected,sound:audio.enabled}));}catch{}}
function toast(text){$('toast').textContent=text;$('toast').classList.add('shown');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('shown'),1800);}
const game=new Duel({onEvent(e){
  audio.play(e.type,e.strength||1);
  if(e.type==='rage'){announcement='RAGE EXPLOSION';announcementTimer=game.visualFrame+70;}
  if(e.type==='issen'){announcement='FATAL FLASH';announcementTimer=game.visualFrame+54;}
  if(e.type==='hit'||e.type==='heavy'){if(e.counter)lastCounter=game.visualFrame+42;}
  if(e.type==='result'){showResult(e.winner);}
}});
game.stage=settings.stage;game.players[0].id=selected;game.players[1].id=settings.opponent;
$('opponent').replaceChildren(...CHARS.map(c=>{const o=document.createElement('option');o.value=c.id;o.textContent=c.ko+(c.boss?' · BOSS':'');return o;}));
$('stage').value=settings.stage;$('opponent').value=settings.opponent;$('difficulty').value=settings.difficulty;
$('sound').setAttribute('aria-pressed',String(audio.enabled));
const held=new Set(),touchHeld=new Map(),touchMove={left:false,right:false,up:false,down:false};let queue=[],inputHistory=[];
const mapping={KeyZ:'light',KeyX:'medium',KeyC:'heavy',KeyV:'kick',KeyF:'special',KeyG:'upper',KeyJ:'projectile',KeyU:'extra1',KeyI:'extra2',KeyO:'extra3',KeyQ:'evade',KeyE:'throw',KeyH:'overhead',KeyB:'chain',KeyR:'rage',KeyT:'issen',KeyY:'weaponFlip'};
const actionLabels={light:'A',medium:'B',heavy:'C',kick:'D',special:'SPECIAL',upper:'UPPER',evade:'AB',throw:'THROW',chain:'CD',rage:'ABC',issen:'BCD',overhead:'BC',weaponFlip:'WFT'};
function addAction(action){queue.push({action,frame:game.frame});inputHistory.unshift(actionLabels[action]||action);inputHistory=inputHistory.slice(0,8);}
function clearInput(){held.clear();touchHeld.clear();queue=[];Object.keys(touchMove).forEach(k=>touchMove[k]=false);$('stick-knob').style.transform='';document.querySelectorAll('.active[data-action]').forEach(b=>b.classList.remove('active'));}
function getInput(force=false){if(!game.paused)queue=queue.filter(q=>game.frame-q.frame<13);let pressed=[];if(game.hitstop<=0&&(!game.paused||force)){pressed=queue.map(q=>q.action);queue=[];}return {left:held.has('ArrowLeft')||held.has('KeyA')||touchMove.left,right:held.has('ArrowRight')||held.has('KeyD')||touchMove.right,up:held.has('ArrowUp')||held.has('KeyW')||touchMove.up,down:held.has('ArrowDown')||held.has('KeyS')||touchMove.down,heldActions:[...held].map(code=>mapping[code]).filter(Boolean).concat([...touchHeld.values()]),pressed};}
function updateMatchLabel(){$('match-label').innerHTML=`${kanji[game.players[0].id]} <i>VS</i> ${kanji[game.players[1].id]}`;}
function updateTouchMoves(id){const c=byId[id],extras=Object.entries(c.moves||{}).filter(([k])=>!['special','upper','projectile','weaponFlip'].includes(k));for(const b of document.querySelectorAll('.touch-specials [data-action]')){const key=b.dataset.action,extra=/^extra([12])$/.exec(key),m=extra?extras[+extra[1]-1]?.[1]:c.moves?.[key];b.hidden=extra?!m:key==='projectile'&&!m&&!['haohmaru','genjuro','nakoruru'].includes(id);if(m?.name){b.title=m.name;b.setAttribute('aria-label',m.name+' · '+b.textContent);}else{b.removeAttribute('title');b.removeAttribute('aria-label');}}}
function drawRoster(){
  $('roster').replaceChildren();
  for(const char of CHARS){
    const b=document.createElement('button');b.className='character'+(char.id===selected?' selected':'');b.setAttribute('aria-pressed',String(char.id===selected));b.setAttribute('aria-label',`${char.ko} 선택 · ${char.tagline}`);b.title=char.tagline;b.dataset.character=char.id;
    const portrait=document.createElement('canvas');portrait.width=80;portrait.height=80;art.drawPortrait(portrait.getContext('2d'),char.id,0,0,80);b.appendChild(portrait);
    const info=document.createElement('span');info.innerHTML=`<b>${char.ko}</b><small>${char.name}</small>`;b.appendChild(info);
    if(char.boss){const boss=document.createElement('span');boss.className='boss-badge';boss.textContent='BOSS';b.appendChild(boss);}
    if(selected===char.id){const badge=document.createElement('span');badge.className='player-badge';badge.textContent='1P';b.appendChild(badge);}
    b.addEventListener('click',()=>{selected=char.id;audio.unlock();audio.play('ui');saveSettings();drawRoster();if(!hasStarted){game.players[0].id=selected;updateMatchLabel();}else{toast(`${char.ko} 선택 · 재시작 시 적용`);}});
    $('roster').appendChild(b);
  }
  const c=byId[selected],names=SPECIAL_NAMES[selected]||[];
  $('selected-moves').replaceChildren();
  const title=document.createElement('b');title.textContent=c.ko;$('selected-moves').appendChild(title);
  for(const [key,label] of [['F',c.moves?.special?.name||names[0]],['G',c.moves?.upper?.name||names[1]],['J',c.moves?.projectile?.name||(['nakoruru','genjuro'].includes(selected)?'투사체':null)]])if(label){const s=document.createElement('span');const k=document.createElement('kbd');k.textContent=key;s.append(k,document.createTextNode(' '+label));$('selected-moves').appendChild(s);}
  Object.entries(c.moves||{}).filter(([k])=>!['special','upper','projectile','weaponFlip'].includes(k)).slice(0,3).forEach(([,m],i)=>{const s=document.createElement('span'),k=document.createElement('kbd');k.textContent=['U','I','O'][i];s.append(k,document.createTextNode(' '+m.name));$('selected-moves').appendChild(s);});
  if(!hasStarted)updateTouchMoves(selected);
}
updateMatchLabel();$('start').disabled=true;$('start').innerHTML='리소스 로딩 중';art.ready.then(()=>{drawRoster();$('start').disabled=false;$('start').innerHTML='대전 시작 <kbd>ENTER</kbd>';}).catch(()=>{$('start').textContent='리소스를 불러오지 못했습니다';toast('페이지를 새로고침해 주세요');});
function start(){
  if(!art.loaded)return;
  clearInput();hasStarted=true;audio.unlock();$('start-layer').hidden=true;$('result-layer').hidden=true;$('pause-layer').hidden=true;$('pause').disabled=false;$('pause').textContent='일시정지';
  game.start({p1:selected,p2:settings.opponent,stage:settings.stage,mode,difficulty:settings.difficulty,dummy:$('dummy').value});
  updateTouchMoves(selected);
  $('selection').classList.add('closed');$('select-toggle').setAttribute('aria-expanded','false');updateMatchLabel();canvas.focus({preventScroll:true});
}
function showResult(winner){$('result-title').textContent=winner===0?'승 리':winner===1?'패 배':'무 승 부';$('result-kicker').textContent=winner===0?'YOU ARE THE WINNER':winner===1?'THE DUEL IS NOT OVER':'DRAW GAME';$('result-detail').textContent=`${byId[game.players[0].id].ko} ${game.players[0].wins} : ${game.players[1].wins} ${byId[game.players[1].id].ko}`;$('result-layer').hidden=false;clearInput();if(winner===0)audio.play('win');}
function pause(value=!game.paused){if(!hasStarted||game.status==='result')return;game.paused=value;clearInput();$('pause-layer').hidden=!value;$('pause').textContent=value?'계속하기':'일시정지';if(!value)canvas.focus({preventScroll:true});}
$('start').onclick=start;$('restart').onclick=start;$('rematch').onclick=start;$('pause').onclick=()=>pause();$('resume').onclick=()=>pause(false);
$('return-select').onclick=()=>{hasStarted=false;game.status='attract';game.players.forEach((p,i)=>{p.state='idle';p.stateFrame=0;p.move=null;p.x=i?235:85;p.y=0;p.hp=100;p.rage=0;p.explosion=0;p.rageUsed=false;p.wins=0;});game.players[0].id=selected;game.players[1].id=settings.opponent;game.effects=[];game.projectiles=[];$('result-layer').hidden=true;$('start-layer').hidden=false;$('selection').classList.remove('closed');$('select-toggle').setAttribute('aria-expanded','true');$('pause').disabled=true;updateMatchLabel();};
$('select-toggle').onclick=()=>{const closed=$('selection').classList.toggle('closed');$('select-toggle').setAttribute('aria-expanded',String(!closed));};
$('stage').onchange=e=>{settings.stage=e.target.value;game.stage=settings.stage;saveSettings();};
$('opponent').onchange=e=>{settings.opponent=e.target.value;saveSettings();if(!hasStarted){game.players[1].id=settings.opponent;updateMatchLabel();}else toast('상대 변경 · 재시작 시 적용');};
$('difficulty').onchange=e=>{settings.difficulty=e.target.value;game.difficulty=settings.difficulty;saveSettings();};
for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>{if(mode===b.dataset.mode)return;mode=b.dataset.mode;document.querySelectorAll('[data-mode]').forEach(x=>{const s=x===b;x.classList.toggle('selected',s);x.setAttribute('aria-pressed',String(s));});if(hasStarted)start();};
$('sound').onclick=()=>{audio.unlock();audio.setEnabled(!audio.enabled);$('sound').setAttribute('aria-pressed',String(audio.enabled));saveSettings();};
$('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $('app').requestFullscreen();}catch{toast('이 브라우저에서는 전체 화면을 지원하지 않습니다');}};
function openDialog(id){if(hasStarted&&!game.paused)pause(true);clearInput();activeDialog=$(id);activeDialog.showModal();}
$('help').onclick=()=>openDialog('help-dialog');$('about').onclick=()=>openDialog('about-dialog');
for(const d of document.querySelectorAll('dialog')){d.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>d.close());d.addEventListener('close',()=>{activeDialog=null;});d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}});}
$('hitboxes').onchange=e=>showBoxes=e.target.checked;$('input-view').onchange=e=>showInputs=e.target.checked;$('scanline').onchange=e=>$('scanlines').hidden=!e.target.checked;$('speed').onchange=e=>game.speed=Number(e.target.value);
for(const key of ['invincible','infiniteRage','infiniteTime','oneHit'])$(key).onchange=e=>{game.cheats[key]=e.target.checked;if(key==='infiniteRage'&&e.target.checked){game.players[0].rage=100;}};
$('dummy').onchange=e=>{game.dummy=e.target.value;if(mode!=='training')toast('더미 행동은 트레이닝에서 적용됩니다');};
$('refill').onclick=()=>{game.refill();$('result-layer').hidden=true;toast('체력 · 분노 회복');};$('positions').onclick=()=>game.resetPositions();
$('step').onclick=()=>{if(!hasStarted)start();if(!game.paused)pause(true);$('pause-layer').hidden=true;game.step(getInput(true),true);};
$('touch-toggle').onclick=()=>{const isCoarse=matchMedia('(pointer:coarse)').matches;if(isCoarse){$('touch-panel').classList.toggle('force-hidden');forceTouch=!$('touch-panel').classList.contains('force-hidden');}else{forceTouch=!forceTouch;$('touch-panel').classList.toggle('visible',forceTouch);}$('touch-toggle').setAttribute('aria-pressed',String(forceTouch));};
window.addEventListener('keydown',e=>{
  if(activeDialog)return;if(/SELECT|INPUT|TEXTAREA/.test(e.target.tagName))return;
  const controlled=mapping[e.code]||['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyW','KeyA','KeyS','KeyD','Enter','Space','KeyP','Escape'].includes(e.code);if(!controlled)return;e.preventDefault();
  if(e.repeat)return;audio.unlock();
  if(e.code==='Enter'){if(!hasStarted||game.status==='result')start();else if(game.paused)pause(false);return;}
  if(e.code==='KeyP'||e.code==='Escape'){pause();return;}
  held.add(e.code);if(mapping[e.code])addAction(mapping[e.code]);
});
window.addEventListener('keyup',e=>held.delete(e.code));window.addEventListener('blur',()=>{clearInput();if(hasStarted&&game.status==='fight')pause(true);});document.addEventListener('visibilitychange',()=>{if(document.hidden){clearInput();if(hasStarted&&game.status==='fight')pause(true);}});
let stickPointer=null;
function moveStick(e){const r=$('stick').getBoundingClientRect(),dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2,max=r.width*.28,len=Math.hypot(dx,dy);const ratio=len>max?max/len:1;$('stick-knob').style.transform=`translate(${dx*ratio}px,${dy*ratio}px)`;const dead=r.width*.13;touchMove.left=dx < -dead;touchMove.right=dx>dead;touchMove.up=dy < -dead;touchMove.down=dy>dead;}
$('stick').addEventListener('pointerdown',e=>{e.preventDefault();stickPointer=e.pointerId;$('stick').setPointerCapture(e.pointerId);moveStick(e);audio.unlock();});$('stick').addEventListener('pointermove',e=>{if(e.pointerId===stickPointer){e.preventDefault();moveStick(e);}});
function releaseStick(e){if(e.pointerId!==stickPointer)return;stickPointer=null;Object.keys(touchMove).forEach(k=>touchMove[k]=false);$('stick-knob').style.transform='';}
$('stick').addEventListener('pointerup',releaseStick);$('stick').addEventListener('pointercancel',releaseStick);$('stick').addEventListener('lostpointercapture',releaseStick);
for(const button of document.querySelectorAll('[data-action]')){
  button.addEventListener('pointerdown',e=>{e.preventDefault();button.setPointerCapture(e.pointerId);button.classList.add('active');touchHeld.set(e.pointerId,button.dataset.action);audio.unlock();addAction(button.dataset.action);});
  for(const evt of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(evt,e=>{touchHeld.delete(e.pointerId);button.classList.remove('active');});
  button.addEventListener('contextmenu',e=>e.preventDefault());
}
const alphabet={A:['01110','10001','10001','11111','10001','10001','10001'],B:['11110','10001','10001','11110','10001','10001','11110'],C:['01111','10000','10000','10000','10000','10000','01111'],D:['11110','10001','10001','10001','10001','10001','11110'],E:['11111','10000','10000','11110','10000','10000','11111'],F:['11111','10000','10000','11110','10000','10000','10000'],G:['01111','10000','10000','10111','10001','10001','01111'],H:['10001','10001','10001','11111','10001','10001','10001'],I:['111','010','010','010','010','010','111'],J:['00111','00010','00010','00010','10010','10010','01100'],K:['10001','10010','10100','11000','10100','10010','10001'],L:['10000','10000','10000','10000','10000','10000','11111'],M:['10001','11011','10101','10101','10001','10001','10001'],N:['10001','11001','11001','10101','10011','10011','10001'],O:['01110','10001','10001','10001','10001','10001','01110'],P:['11110','10001','10001','11110','10000','10000','10000'],Q:['01110','10001','10001','10001','10101','10010','01101'],R:['11110','10001','10001','11110','10100','10010','10001'],S:['01111','10000','10000','01110','00001','00001','11110'],T:['11111','00100','00100','00100','00100','00100','00100'],U:['10001','10001','10001','10001','10001','10001','01110'],V:['10001','10001','10001','10001','10001','01010','00100'],W:['10001','10001','10001','10101','10101','10101','01010'],X:['10001','10001','01010','00100','01010','10001','10001'],Y:['10001','10001','01010','00100','00100','00100','00100'],Z:['11111','00001','00010','00100','01000','10000','11111'],'0':['01110','10001','10011','10101','11001','10001','01110'],'1':['010','110','010','010','010','010','111'],'2':['01110','10001','00001','00010','00100','01000','11111'],'3':['11110','00001','00001','01110','00001','00001','11110'],'4':['00010','00110','01010','10010','11111','00010','00010'],'5':['11111','10000','10000','11110','00001','00001','11110'],'6':['01110','10000','10000','11110','10001','10001','01110'],'7':['11111','00001','00010','00100','01000','01000','01000'],'8':['01110','10001','10001','01110','10001','10001','01110'],'9':['01110','10001','10001','01111','00001','00001','01110'],'-':['00000','00000','00000','11111','00000','00000','00000'],':':['0','1','1','0','1','1','0'],'.':['0','0','0','0','0','1','1'],'/':['00001','00010','00010','00100','01000','01000','10000'],'!':['1','1','1','1','1','0','1'],' ':['000','000','000','000','000','000','000']};
function textWidth(text,s=1){return [...text].reduce((sum,ch)=>sum+((alphabet[ch]?.[0].length||4)+1)*s,0)-s;}
function pxText(text,x,y,color='#eedbbb',scale=1,align='left',shadow=true){scale=Math.max(1,Math.round(scale));text=String(text).toUpperCase();if(align==='center')x-=textWidth(text,scale)/2;if(align==='right')x-=textWidth(text,scale);x=Math.round(x);y=Math.round(y);if(shadow){ctx.fillStyle='#100e19';paint(x+scale,y+scale);}ctx.fillStyle=color;paint(x,y);function paint(ox,oy){let dx=ox;for(const ch of text){const glyph=alphabet[ch]||alphabet[' '];for(let row=0;row<7;row++)for(let col=0;col<glyph[row].length;col++)if(glyph[row][col]==='1')ctx.fillRect(dx+col*scale,oy+row*scale,scale,scale);dx+=(glyph[0].length+1)*scale;}}}
function rect(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));}
function hud(){
  const elapsed=game.matchFrames||0,hundredths=Math.floor((elapsed%60)*100/60),secs=Math.floor(elapsed/60)%60,mins=Math.floor(elapsed/3600);
  art.bitmapText(ctx,`${String(mins).padStart(2,'0')}:${String(secs).padStart(2,'0')}:${String(hundredths).padStart(2,'0')}`,8,6,'system');
  art.bitmapText(ctx,mode==='training'?'TRAINING':`CPU LEVEL ${settings.difficulty==='hard'?8:settings.difficulty==='easy'?2:4}`,312,6,'system','right');
  for(let side=0;side<2;side++){
    const p=game.players[side],x=side?177:16,health=Math.max(0,Math.min(1,p.hp/100)),rows=[Math.max(0,health*2-1),Math.min(1,health*2)];
    rect(x+1,19,126,17,'#08070b');
    art.drawHudSprite(ctx,'11,1',side?305:16,18,{facing:side?-1:1});
    for(let row=0;row<2;row++){const fill=Math.round(126*rows[row]),left=side?x+1:x+127-fill;ctx.save();ctx.beginPath();ctx.rect(left,19+row*9,fill,8);ctx.clip();art.drawHudSprite(ctx,'13,0',x+1,19+row*9);ctx.restore();}
    art.drawHudSprite(ctx,'50,1',side?312:8,39,{facing:side?-1:1});
    art.bitmapText(ctx,byId[p.id].name,side?295:25,40,'name',side?'right':'left');
    art.bitmapText(ctx,['SLASH','BUST'].includes(byId[p.id].style)?byId[p.id].style:['haohmaru','ukyo','nakoruru','genjuro'].includes(p.id)?'SLASH':'',side?312:8,50,'name',side?'right':'left');
    for(let win=0;win<p.wins;win++)art.drawHudSprite(ctx,'50,0',side?184+win*8:128+win*8,41);
    if(!p.rageUsed||p.explosion>0){
      const meterX=side?216:24;art.drawHudSprite(ctx,side?'rageRight':'rageLeft',meterX,208);
      const value=p.explosion>0?p.explosion/p.explosionMax:p.rage/100,width=Math.round(63*Math.max(0,value)),left=side?meterX+63-width:meterX+14;
      ctx.save();ctx.beginPath();ctx.rect(left,213,width,3);ctx.clip();art.drawHudSprite(ctx,'16,'+(Math.floor(game.visualFrame/5)%8),side?meterX:meterX+14,213);ctx.restore();
      if(p.explosion>0)art.bitmapText(ctx,'RAGE',side?299:24,200,'name',side?'right':'left');
      else if(p.rage>=100)art.bitmapText(ctx,'MAX',side?299:24,200,'name',side?'right':'left');
    }
    if(!p.weapon){art.bitmapText(ctx,'NO WEAPON',side?308:12,60,'name',side?'right':'left');}
    if(p.combo>1){art.bitmapText(ctx,String(p.combo)+' HITS',side?308:12,72,'system',side?'right':'left');}
  }
  art.drawHudAnimation(ctx,'versus',game.visualFrame,160,32);
  if(mode==='training'||game.cheats.infiniteTime)pxText('--',160,36,'#ffe433',2,'center');
  else art.bitmapText(ctx,String(Math.ceil(game.timer/60)).padStart(2,'0'),160,34,'time','center');
}
function visualFighter(p){return {...p,rageActive:p.explosion>0};}
function drawProjectiles(){
  for(const p of game.players)if(p.id==='nakoruru'&&!game.projectiles.some(q=>q.owner===game.players.indexOf(p)&&q.type==='hawk'))art.drawProjectile(ctx,{type:'hawk',companion:true,x:p.x-p.facing*24,y:FLOOR-129-Math.round(Math.sin(game.visualFrame/20)*3),vx:p.facing,frame:game.visualFrame});
  for(const p of game.players){const c=byId[p.id].companion;if(!c)continue;const owner=game.players.indexOf(p),attack=c.attackAnimation||byId[p.id].moves?.upper?.projectileAnimation;if(game.projectiles.some(q=>q.owner===owner&&q.animation===attack))continue;const key=Math.abs(p.vx)>.1&&c.walkAnimation?c.walkAnimation:c.animation;art.drawAtlasMotion(ctx,p.id,key,game.visualFrame,p.x+p.facing*(c.x||0),FLOOR+(c.y||0),{facing:p.facing});}
  for(const q of game.projectiles)art.drawProjectile(ctx,q);
}
function drawEffects(layer='front'){for(const e of game.effects){if(e.type==='raster'){const behind=(FX_ASSETS[e.key]?.sourceController?.sprpriority??3)<2;if(behind===(layer==='back'))art.drawEffect(ctx,e,game.players);}else if(e.type==='fighterFx'&&(e.layer||'front')===layer)art.drawFighterEffect(ctx,e,game.players);}}
function debug(){for(const p of game.players){ctx.lineWidth=1;for(const hurt of game.hurtboxes(p)){ctx.fillStyle='#40deaa20';ctx.strokeStyle='#61e7ab';ctx.fillRect(hurt.x,hurt.y,hurt.w,hurt.h);ctx.strokeRect(Math.round(hurt.x)+.5,Math.round(hurt.y)+.5,Math.round(hurt.w),Math.round(hurt.h));}for(const hit of game.hitboxes(p)){ctx.fillStyle='#ff595840';ctx.fillRect(hit.x,hit.y,hit.w,hit.h);ctx.strokeStyle='#ff7970';ctx.strokeRect(Math.round(hit.x)+.5,Math.round(hit.y)+.5,Math.round(hit.w),Math.round(hit.h));}pxText(animationKey(p),Math.max(30,Math.min(285,p.x)),FLOOR-p.y-109,'#b2ffd1',.6,'center');}}
function title(){art.drawTitle(ctx);}
function centerMessage(top,bottom,color='#f9dd9d'){ctx.save();ctx.globalAlpha=.65;rect(30,78,260,45,'#201523');ctx.restore();pxText(top,160,84,color,2,'center');if(bottom)pxText(bottom,160,110,'#e4c0a1',1,'center');}
let cameraZoom=1,cameraFrame=-1;
const reducedMotion=matchMedia('(prefers-reduced-motion:reduce)').matches;
function render(){
  ctx.setTransform(1,0,0,1,0,0);ctx.imageSmoothingEnabled=false;
  if(!art.loaded){rect(0,0,320,224,'#10151c');pxText('LOADING SPRITES',160,104,'#e6c990',1,'center');return;}
  if(game.status==='attract'){title();return;}
  const distance=Math.abs(game.players[0].x-game.players[1].x);const target=1+Math.max(0,Math.min(1,(200-distance)/150))*.16;
  if(game.visualFrame!==cameraFrame){const ticks=cameraFrame<0?1:Math.max(1,game.visualFrame-cameraFrame);cameraZoom+=(target-cameraZoom)*(1-Math.pow(.93,ticks));cameraFrame=game.visualFrame;}
  const midpoint=(game.players[0].x+game.players[1].x)/2;const half=160/cameraZoom;const center=Math.max(half,Math.min(320-half,midpoint));
  ctx.save();if(game.shake>0&&!reducedMotion)ctx.translate(Math.round(Math.sin(game.visualFrame*2.5)*game.shake*.3),Math.round(Math.cos(game.visualFrame*2.9)*game.shake*.16));
  ctx.translate(160,FLOOR);ctx.scale(cameraZoom,cameraZoom);ctx.translate(-center,-FLOOR);
  art.drawStage(ctx,game.stage,game.visualFrame);
  
  for(const e of game.effects)if(e.type==='after'){ctx.save();ctx.globalAlpha=e.life/10*.3;art.drawFighter(ctx,{...e,afterimage:true},game.visualFrame);ctx.restore();}
  for(const p of game.players)if(!p.weapon&&p.weaponX!=null)art.bitmapText(ctx,'A/B',p.weaponX,FLOOR-7,'name','center');
  drawEffects('back');for(const p of game.players)art.drawFighter(ctx,visualFighter(p),game.visualFrame);
  drawProjectiles();drawEffects();if(showBoxes)debug();ctx.restore();
  if(game.flash>0){ctx.save();ctx.globalAlpha=game.flash/18;rect(0,0,320,224,'#fffce6');ctx.restore();}
  hud();
  if(game.status==='intro'){const elapsed=145-game.phaseTimer;if(elapsed<82)art.drawHudAnimation(ctx,'round'+Math.min(3,game.round),elapsed,160,113);else art.drawHudAnimation(ctx,'fight',70+elapsed-82,160,113);}
  if(game.status==='ko'&&game.phaseTimer>30)art.drawHudAnimation(ctx,game.timer<=0?'time':game.winner<0?'draw':'ko',155-game.phaseTimer,160,111);
  if(announcementTimer>game.visualFrame&&game.status==='fight')art.bitmapText(ctx,announcement,160,62,'name','center');
  if(lastCounter>game.visualFrame)art.bitmapText(ctx,'COUNTER',160,84,'name','center');
  if(showInputs){rect(5,184,125,12,'#0b1522c9');pxText(inputHistory.join(' '),8,187,'#c4e6d5',.65);}
  if(game.paused&&$('pause-layer').hidden)pxText('PAUSED',160,88,'#f0d7a2',1,'center');
}
let lastTime=performance.now(),accumulator=0,fpsTime=lastTime,renderCount=0,fps=60;
function loop(now){
 const elapsed=Math.min((now-lastTime)/1000,.08);lastTime=now;accumulator+=elapsed*game.speed;
 let steps=0;while(accumulator>=1/60&&steps<6){game.step(getInput());accumulator-=1/60;steps++;}
 render();audio.tick(game.visualFrame,game.stage);renderCount++;
 if(now-fpsTime>=500){fps=Math.round(renderCount*1000/(now-fpsTime));renderCount=0;fpsTime=now;$('perf').textContent=`${fps} FPS`;
   const status=game.paused?'PAUSED':game.status==='attract'?'READY TO DUEL':game.status==='intro'?`DUEL ${game.round}`:game.status==='result'?'DUEL COMPLETE':mode==='training'?'TRAINING':`DUEL ${game.round} · ${Math.ceil(game.timer/60)} SEC`;$('game-status').textContent=status;
   if($('dev-panel').open)$('telemetry').textContent=game.players.map((p,i)=>`P${i+1} ${motionInfo(p)} · ${p.stateFrame}F | HP ${Math.ceil(p.hp)} | ${p.move?`${p.move.startup}/${p.move.active}/${p.move.recovery}`:'--'}`).join('    /    ')+`    · HITSTOP ${game.hitstop}F`;
   $('touch-issen').classList.toggle('muted',game.players[0].explosion<=0);$('touch-weapon').classList.toggle('muted',!game.players[0].weapon||(game.players[0].rage<100&&game.players[0].explosion<=0));$('touch-rage').classList.toggle('muted',game.players[0].rageUsed&&game.players[0].explosion<=0);
 }
 requestAnimationFrame(loop);
}
// Read-only state is exposed for development inspection; gameplay uses the same public engine.
window.samurai={snapshot:()=>game.snapshot(),getFrameData:()=>import('./engine.js').then(m=>m.MOVES),getMotionInfo:()=>game.players.map(p=>({id:p.id,motion:motionInfo(p),timing:p.move&&{startup:p.move.startup,active:p.move.active,recovery:p.move.recovery}}))};
requestAnimationFrame(loop);
