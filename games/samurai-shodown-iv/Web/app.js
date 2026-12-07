import {Duel,WIDTH,HEIGHT,FLOOR,SPECIAL_NAMES} from './engine.js';
import {ArcadeArt,CHARS,STAGES} from './art.js';
import {ArcadeAudio} from './audio.js';
const $=id=>document.getElementById(id),canvas=$('game'),ctx=canvas.getContext('2d',{alpha:false});
ctx.imageSmoothingEnabled=false;
const art=new ArcadeArt(),audio=new ArcadeAudio();
const byId=Object.fromEntries(CHARS.map(c=>[c.id,c]));
const kanji={haohmaru:'覇王丸',ukyo:'橘 右京',nakoruru:'ナコルル',genjuro:'牙神幻十郎'};
let selected='haohmaru',mode='arcade',hasStarted=false,showBoxes=false,showInputs=false,forceTouch=false,activeDialog=null;
let toastTimer,announcement='',announcementTimer=0,lastCounter=0;
const settings={stage:'shrine',opponent:'genjuro',difficulty:'normal'};
try{const saved=JSON.parse(localStorage.getItem('samurai-iv-options')||'{}');if(byId[saved.selected])selected=saved.selected;if(STAGES.some(s=>s.id===saved.stage))settings.stage=saved.stage;if(byId[saved.opponent])settings.opponent=saved.opponent;if(['easy','normal','hard'].includes(saved.difficulty))settings.difficulty=saved.difficulty;if(saved.sound===false)audio.enabled=false;}catch{}
function saveSettings(){try{localStorage.setItem('samurai-iv-options',JSON.stringify({...settings,selected,sound:audio.enabled}));}catch{}}
function toast(text){$('toast').textContent=text;$('toast').classList.add('shown');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('shown'),1800);}
const game=new Duel({onEvent(e){
  audio.play(e.type,e.strength||1);
  if(e.type==='rage'){announcement='RAGE EXPLOSION';announcementTimer=70;}
  if(e.type==='issen'){announcement='FATAL FLASH';announcementTimer=54;}
  if(e.type==='hit'||e.type==='heavy'){if(e.counter)lastCounter=game.visualFrame+42;}
  if(e.type==='result'){showResult(e.winner);}
}});
game.stage=settings.stage;game.players[0].id=selected;game.players[1].id=settings.opponent;
$('stage').value=settings.stage;$('opponent').value=settings.opponent;$('difficulty').value=settings.difficulty;
$('sound').setAttribute('aria-pressed',String(audio.enabled));
const held=new Set(),touchMove={left:false,right:false,up:false,down:false};let queue=[],inputHistory=[];
const mapping={KeyZ:'light',KeyX:'medium',KeyC:'heavy',KeyV:'kick',KeyF:'special',KeyG:'upper',KeyQ:'evade',KeyE:'throw',KeyH:'overhead',KeyB:'chain',KeyR:'rage',KeyT:'issen'};
const actionLabels={light:'A',medium:'B',heavy:'C',kick:'D',special:'SPECIAL',upper:'UPPER',evade:'AB',throw:'THROW',chain:'CD',rage:'ABC',issen:'BCD',overhead:'BC'};
function addAction(action){queue.push({action,t:performance.now()});inputHistory.unshift(actionLabels[action]||action);inputHistory=inputHistory.slice(0,8);}
function clearInput(){held.clear();queue=[];Object.keys(touchMove).forEach(k=>touchMove[k]=false);$('stick-knob').style.transform='';document.querySelectorAll('.active[data-action]').forEach(b=>b.classList.remove('active'));}
function getInput(force=false){const now=performance.now();if(!game.paused)queue=queue.filter(q=>now-q.t<220);let pressed=[];if(game.hitstop<=0&&(!game.paused||force)){pressed=queue.map(q=>q.action);queue=[];}return {left:held.has('ArrowLeft')||held.has('KeyA')||touchMove.left,right:held.has('ArrowRight')||held.has('KeyD')||touchMove.right,up:held.has('ArrowUp')||held.has('KeyW')||touchMove.up,down:held.has('ArrowDown')||held.has('KeyS')||touchMove.down,pressed};}
function updateMatchLabel(){$('match-label').innerHTML=`${kanji[game.players[0].id]} <i>VS</i> ${kanji[game.players[1].id]}`;}
function drawRoster(){
  $('roster').replaceChildren();
  for(const char of CHARS){
    const b=document.createElement('button');b.className='character'+(char.id===selected?' selected':'');b.setAttribute('aria-pressed',String(char.id===selected));b.setAttribute('aria-label',`${char.ko} 선택 · ${char.tagline}`);b.title=char.tagline;b.dataset.character=char.id;
    const portrait=document.createElement('canvas');portrait.width=80;portrait.height=80;art.drawPortrait(portrait.getContext('2d'),char.id,0,0,80);b.appendChild(portrait);
    const info=document.createElement('span');info.innerHTML=`<b>${char.ko}</b><small>${char.name}</small>`;b.appendChild(info);
    if(selected===char.id){const badge=document.createElement('span');badge.className='player-badge';badge.textContent='1P';b.appendChild(badge);}
    b.addEventListener('click',()=>{selected=char.id;audio.unlock();audio.play('ui');saveSettings();drawRoster();if(!hasStarted){game.players[0].id=selected;updateMatchLabel();}else{toast(`${char.ko} 선택 · 재시작 시 적용`);}});
    $('roster').appendChild(b);
  }
}
drawRoster();updateMatchLabel();
function start(){
  clearInput();hasStarted=true;audio.unlock();$('start-layer').hidden=true;$('result-layer').hidden=true;$('pause-layer').hidden=true;$('pause').disabled=false;$('pause').textContent='일시정지';
  game.start({p1:selected,p2:settings.opponent,stage:settings.stage,mode,difficulty:settings.difficulty,dummy:$('dummy').value});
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
  button.addEventListener('pointerdown',e=>{e.preventDefault();button.setPointerCapture(e.pointerId);button.classList.add('active');audio.unlock();addAction(button.dataset.action);});
  for(const evt of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(evt,()=>button.classList.remove('active'));
  button.addEventListener('contextmenu',e=>e.preventDefault());
}
const alphabet={A:['01110','10001','10001','11111','10001','10001','10001'],B:['11110','10001','10001','11110','10001','10001','11110'],C:['01111','10000','10000','10000','10000','10000','01111'],D:['11110','10001','10001','10001','10001','10001','11110'],E:['11111','10000','10000','11110','10000','10000','11111'],F:['11111','10000','10000','11110','10000','10000','10000'],G:['01111','10000','10000','10111','10001','10001','01111'],H:['10001','10001','10001','11111','10001','10001','10001'],I:['111','010','010','010','010','010','111'],J:['00111','00010','00010','00010','10010','10010','01100'],K:['10001','10010','10100','11000','10100','10010','10001'],L:['10000','10000','10000','10000','10000','10000','11111'],M:['10001','11011','10101','10101','10001','10001','10001'],N:['10001','11001','11001','10101','10011','10011','10001'],O:['01110','10001','10001','10001','10001','10001','01110'],P:['11110','10001','10001','11110','10000','10000','10000'],Q:['01110','10001','10001','10001','10101','10010','01101'],R:['11110','10001','10001','11110','10100','10010','10001'],S:['01111','10000','10000','01110','00001','00001','11110'],T:['11111','00100','00100','00100','00100','00100','00100'],U:['10001','10001','10001','10001','10001','10001','01110'],V:['10001','10001','10001','10001','10001','01010','00100'],W:['10001','10001','10001','10101','10101','10101','01010'],X:['10001','10001','01010','00100','01010','10001','10001'],Y:['10001','10001','01010','00100','00100','00100','00100'],Z:['11111','00001','00010','00100','01000','10000','11111'],'0':['01110','10001','10011','10101','11001','10001','01110'],'1':['010','110','010','010','010','010','111'],'2':['01110','10001','00001','00010','00100','01000','11111'],'3':['11110','00001','00001','01110','00001','00001','11110'],'4':['00010','00110','01010','10010','11111','00010','00010'],'5':['11111','10000','10000','11110','00001','00001','11110'],'6':['01110','10000','10000','11110','10001','10001','01110'],'7':['11111','00001','00010','00100','01000','01000','01000'],'8':['01110','10001','10001','01110','10001','10001','01110'],'9':['01110','10001','10001','01111','00001','00001','01110'],'-':['00000','00000','00000','11111','00000','00000','00000'],':':['0','1','1','0','1','1','0'],'.':['0','0','0','0','0','1','1'],'/':['00001','00010','00010','00100','01000','01000','10000'],'!':['1','1','1','1','1','0','1'],' ':['000','000','000','000','000','000','000']};
function textWidth(text,s=1){return [...text].reduce((sum,ch)=>sum+((alphabet[ch]?.[0].length||4)+1)*s,0)-s;}
function pxText(text,x,y,color='#eedbbb',scale=1,align='left',shadow=true){text=String(text).toUpperCase();if(align==='center')x-=textWidth(text,scale)/2;if(align==='right')x-=textWidth(text,scale);x=Math.round(x);y=Math.round(y);if(shadow){ctx.fillStyle='#100e19';paint(x+scale,y+scale);}ctx.fillStyle=color;paint(x,y);function paint(ox,oy){let dx=ox;for(const ch of text){const glyph=alphabet[ch]||alphabet[' '];for(let row=0;row<7;row++)for(let col=0;col<glyph[row].length;col++)if(glyph[row][col]==='1')ctx.fillRect(dx+col*scale,oy+row*scale,scale,scale);dx+=(glyph[0].length+1)*scale;}}}
function rect(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));}
function hud(){
  const [a,b]=game.players;
  rect(5,6,139,23,'#171221c4');rect(176,6,139,23,'#171221c4');
  for(let i=0;i<2;i++){
    const p=game.players[i],x=i?179:36,w=105;art.drawPortrait(ctx,p.id,i?286:6,7,28,i?-1:1);
    rect(x-1,10,w+2,10,'#140d1b');rect(x,11,w,8,'#7d3e34');const trail=Math.round(p.healthTrail/100*w),hp=Math.round(p.hp/100*w);rect(i?x+w-trail:x,11,trail,7,'#b63f35');rect(i?x+w-hp:x,11,hp,7,p.hp<25?'#df6f4c':'#d2af62');rect(i?x+w-hp:x,11,hp,2,p.hp<25?'#ffd096':'#ffe7a0');rect(x,18,w,1,'#715738');
    pxText(byId[p.id].name,i?284:37,23,'#f1ddba',1,i?'right':'left');
    for(let j=0;j<2;j++){const rx=i?280-j*8:40+j*8;rect(rx,33,5,4,j<p.wins?'#f5d380':'#39303b');rect(rx+1,32,3,1,j<p.wins?'#fff0b5':'#67514a');}
    const meterX=i?216:10;rect(meterX-1,208,95,10,'#181321');
    if(p.explosion>0){const v=Math.round(92*p.explosion/p.explosionMax);rect(i?meterX+92-v:meterX,209,v,7,Math.floor(game.visualFrame/6)%2?'#de572f':'#f2a858');pxText('BURST',i?306:11,199,'#ffd389',1,i?'right':'left');}
    else if(p.rageUsed){pxText('USED',meterX+46,210,'#756a68',.8,'center');}
    else{const v=Math.round(p.rage*.92);rect(i?meterX+92-v:meterX,209,v,7,p.rage>=100?'#f79344':'#ac3b38');rect(i?meterX+92-v:meterX,209,v,2,'#f6a16a');pxText(p.rage>=100?'RAGE MAX':'RAGE',i?306:11,199,p.rage>=100?'#ffe28c':'#d0b19b',1,i?'right':'left');}
  }
  rect(145,5,30,29,'#1e1825');ctx.strokeStyle='#b5945f';ctx.lineWidth=1;ctx.strokeRect(145.5,5.5,29,28);
  const time=mode==='training'||game.cheats.infiniteTime?'--':Math.ceil(game.timer/60).toString().padStart(2,'0');pxText(time,160,10,game.timer<600?'#ed8571':'#f3d79a',2,'center');pxText('TIME',160,27,'#a4927b',.65,'center',false);
  if(hasStarted)pxText(mode==='training'?'TRAINING':`DUEL ${game.round}`,160,38,'#e9cfa6',.8,'center');
  for(let i=0;i<2;i++){const p=game.players[i];if(p.combo>1){pxText(`${p.combo} HITS`,i?306:14,57,'#ffdc90',1,i?'right':'left');pxText(`${p.comboDamage} DAMAGE`,i?306:14,68,'#f2bd9b',.7,i?'right':'left');}}
}
function visualFighter(p){let state=p.state,stateFrame=p.stateFrame;if(state==='rage')state='win';if(state==='evade')state='crouch';if(p.move){const m=p.move,s=p.stateFrame;if(m.type==='heavy'){stateFrame=s<m.startup?(s/m.startup)*11:s<m.startup+m.active?15+(s-m.startup):29+(s-m.startup-m.active)*.3;}else if(m.type==='issen'){stateFrame=s<m.startup?(s/m.startup)*14:s<m.startup+m.active?17+(s-m.startup)*.5:31;}else if(['light','medium','special','upper','chain','link','overhead','throw'].includes(m.type)){stateFrame=s<m.startup?(s/m.startup)*4:s<m.startup+m.active?7+(s-m.startup)*.6:20+(s-m.startup-m.active)*.3;}}
 return {...p,state,stateFrame,rageActive:p.explosion>0};}
function drawProjectiles(){for(const q of game.projectiles){const x=Math.round(q.x),y=Math.round(q.y);if(q.type==='hawk'){const flap=Math.floor(q.frame/5)%3;ctx.save();ctx.translate(x,y);ctx.scale(q.vx>0?1:-1,1);rect(-5,-2,11,4,'#ece1bf');rect(6,-1,5,2,'#d2a64e');ctx.fillStyle='#766a60';ctx.beginPath();ctx.moveTo(-1,-1);ctx.lineTo(-10,-12+flap*6);ctx.lineTo(5,-5+flap*3);ctx.fill();ctx.beginPath();ctx.moveTo(-1,2);ctx.lineTo(-13,11-flap*5);ctx.lineTo(5,6-flap*2);ctx.fill();ctx.restore();}else{for(let n=0;n<6;n++){const yy=y+14-n*7,r=3+n*1.7;ctx.strokeStyle=n%2?'#d7e9c5':'#85c4b3';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(x+Math.sin(q.frame*.5+n)*2,yy,r,2,0,0,Math.PI*1.65);ctx.stroke();}}}}
function drawAttacks(){for(const p of game.players){if(!p.move)continue;const m=p.move,t=p.stateFrame-m.startup;if(t<0||t>m.active+3||['special','throw','kick','issen'].includes(m.type))continue;ctx.save();ctx.translate(Math.round(p.x),Math.round(FLOOR-p.y-45));ctx.scale(p.facing,1);const heavy=m.type==='heavy';ctx.globalAlpha=Math.max(.1,1-t/(m.active+4));ctx.strokeStyle=heavy?'#fff4ca':'#d5e8e9';ctx.lineWidth=heavy?4:2;ctx.beginPath();ctx.moveTo(20,-31);ctx.quadraticCurveTo(70,-17,m.reach+5,13);ctx.stroke();ctx.strokeStyle=heavy?'#f8b968':'#7ba7b4';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(17,-34);ctx.quadraticCurveTo(75,-17,m.reach+9,19);ctx.stroke();ctx.restore();}}
function drawEffects(){for(const e of game.effects){if(e.type==='after'){ctx.save();ctx.globalAlpha=e.t/e.max*.24;art.drawFighter(ctx,{id:e.id,x:e.x,y:e.y,facing:e.facing,state:'super',stateFrame:20,weapon:true},game.visualFrame);ctx.restore();continue;}const age=e.max-e.t;ctx.save();ctx.globalAlpha=Math.min(1,e.t/7);if(e.type==='issen'){rect(0,e.y-1,320,2,'#fff1c9');rect(0,e.y+3,320,1,'#be373d');}for(let n=0;n<11;n++){const angle=n*Math.PI*2/11+1.3,r=age*1.25;const x=e.x+Math.cos(angle)*r,y=e.y+Math.sin(angle)*r*.75;rect(x,y,n%3===0?4:2,n%3===0?2:1,n%2?e.color:'#ffffff');}ctx.strokeStyle=e.color;ctx.lineWidth=e.type==='block'?1:2;ctx.beginPath();if(e.type==='block')ctx.arc(e.x,e.y,5+age*.55,0,Math.PI*2);else{ctx.moveTo(e.x-10-age,e.y+6+age*.3);ctx.lineTo(e.x+10+age,e.y-6-age*.3);ctx.moveTo(e.x-4,e.y-9);ctx.lineTo(e.x+4,e.y+9);}ctx.stroke();ctx.restore();}}
function debug(){for(const p of game.players){const hurt=game.hurtbox(p);ctx.fillStyle='#40deaa25';ctx.strokeStyle='#61e7ab';ctx.lineWidth=.7;ctx.fillRect(hurt.x,hurt.y,hurt.w,hurt.h);ctx.strokeRect(hurt.x,hurt.y,hurt.w,hurt.h);const hit=game.hitbox(p);if(hit){ctx.fillStyle='#ff595840';ctx.fillRect(hit.x,hit.y,hit.w,hit.h);ctx.strokeStyle='#ff7970';ctx.strokeRect(hit.x,hit.y,hit.w,hit.h);}pxText(p.state,Math.max(20,Math.min(280,p.x)),FLOOR-p.y-84,'#b2ffd1',.65,'center');}}
function title(){
  rect(53,43,214,65,'#171523bb');ctx.save();ctx.textAlign='center';ctx.lineJoin='round';ctx.font='900 30px Georgia,serif';ctx.strokeStyle='#1b101b';ctx.lineWidth=4;ctx.strokeText('SAMURAI',160,69);ctx.fillStyle='#f2d29c';ctx.fillText('SAMURAI',160,69);ctx.font='900 27px Georgia,serif';ctx.strokeText('SHODOWN',149,93);ctx.fillStyle='#eed2a3';ctx.fillText('SHODOWN',149,93);ctx.font='bold italic 24px Georgia,serif';ctx.strokeText('IV',244,93);ctx.fillStyle='#e26c52';ctx.fillText('IV',244,93);ctx.restore();pxText("AMAKUSA'S REVENGE".replace("'",''),160,102,'#e4bb77',.75,'center');
}
function centerMessage(top,bottom,color='#f9dd9d'){ctx.save();ctx.globalAlpha=.65;rect(30,78,260,45,'#201523');ctx.restore();pxText(top,160,84,color,2,'center');if(bottom)pxText(bottom,160,110,'#e4c0a1',1,'center');}
function render(){
  ctx.setTransform(1,0,0,1,0,0);ctx.imageSmoothingEnabled=false;ctx.save();
  if(game.shake>0&&!matchMedia('(prefers-reduced-motion:reduce)').matches)ctx.translate(Math.round(Math.sin(game.visualFrame*2.5)*game.shake*.45),Math.round(Math.cos(game.visualFrame*2.9)*game.shake*.22));
  art.drawStage(ctx,game.stage,game.visualFrame);
  if(game.players.some(p=>p.explosion>0)){rect(0,39,320,154,'#38102044');}
  for(const e of game.effects)if(e.type==='after'){ctx.save();ctx.globalAlpha=e.t/e.max*.18;art.drawFighter(ctx,{...e,state:'super',stateFrame:22,weapon:true},game.visualFrame);ctx.restore();}
  for(const p of game.players)art.drawFighter(ctx,visualFighter(p),game.visualFrame);
  drawAttacks();drawProjectiles();drawEffects();if(showBoxes)debug();ctx.restore();
  if(game.flash>0){ctx.save();ctx.globalAlpha=game.flash/18;rect(0,0,320,224,'#fff6d4');ctx.restore();}
  hud();
  if(game.status==='attract')title();
  if(game.status==='intro'){if(game.phaseTimer>48)centerMessage(`DUEL ${game.round}`,'ENGARDE');else centerMessage('FIGHT!','', '#ffe2aa');}
  if(game.status==='ko'&&game.phaseTimer>70)centerMessage(game.timer<=0?'TIME UP':game.winner<0?'DRAW':'K.O.','', '#f6c58b');
  if(announcementTimer>0){announcementTimer--;if(game.status==='fight')pxText(announcement,160,49,'#ffd48a',1,'center');}
  if(lastCounter>game.visualFrame)pxText('COUNTER',160,70,'#f7bf9c',.8,'center');
  if(showInputs){rect(5,180,125,12,'#0b1522c9');pxText(inputHistory.join(' '),8,183,'#c4e6d5',.65);}
  if(game.paused&&$('pause-layer').hidden)pxText('PAUSED',160,80,'#f0d7a2',1,'center');
}
let lastTime=performance.now(),accumulator=0,fpsTime=lastTime,renderCount=0,fps=60;
function loop(now){
 const elapsed=Math.min((now-lastTime)/1000,.08);lastTime=now;accumulator+=elapsed*game.speed;
 let steps=0;while(accumulator>=1/60&&steps<6){game.step(getInput());accumulator-=1/60;steps++;}
 render();audio.tick(game.visualFrame,game.stage);renderCount++;
 if(now-fpsTime>=500){fps=Math.round(renderCount*1000/(now-fpsTime));renderCount=0;fpsTime=now;$('perf').textContent=`${fps} FPS`;
   const status=game.paused?'PAUSED':game.status==='attract'?'READY TO DUEL':game.status==='intro'?`DUEL ${game.round}`:game.status==='result'?'DUEL COMPLETE':mode==='training'?'TRAINING':`DUEL ${game.round} · ${Math.ceil(game.timer/60)} SEC`;$('game-status').textContent=status;
   if($('dev-panel').open)$('telemetry').textContent=game.players.map((p,i)=>`P${i+1} ${p.state.toUpperCase()} ${p.stateFrame}F | HP ${Math.ceil(p.hp)} | RAGE ${Math.floor(p.rage)} | ${p.combo} HIT`).join('    /    ')+`    · HITSTOP ${game.hitstop}F`;
   $('touch-issen').classList.toggle('muted',game.players[0].explosion<=0);$('touch-rage').classList.toggle('muted',game.players[0].rageUsed&&game.players[0].explosion<=0);
 }
 requestAnimationFrame(loop);
}
// Read-only state is exposed for development inspection; gameplay uses the same public engine.
window.samurai={snapshot:()=>game.snapshot(),getFrameData:()=>import('./engine.js').then(m=>m.MOVES)};
requestAnimationFrame(loop);
