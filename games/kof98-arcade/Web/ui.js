import { Game, ROSTER, COMMAND_LIST } from './engine.js';
import {TEAMS} from './roster.js';
import {TechniquePanel} from './technique-panel.js';
import {getTechniques} from './technique-catalog.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const setText = (selector, value) => { const element = $(selector); if (element.textContent !== value) element.textContent = value; };
const names = Object.fromEntries(ROSTER.map(character=>[character.id,character.short||character.name]));
const koreanNames = Object.fromEntries(ROSTER.map(character=>[character.id,character.korean||character.koreanName||character.name]));
const stageNames = { osaka: 'JAPAN STREET', harbor: 'USA WHARF', temple: 'JAPAN TEMPLE' };
let team = ['kyo', 'terry', 'mai'];
let opponent = ['iori', 'leona', 'ryo'];
let teamSide = 0;
let rosterFilter = 'all';
let focusedFighter = 'kyo';
let portraitRequest = 0;
let lastPhase = 'select';
let toastTimeout;
let touchManual = null;
let frameInspecting = false;
let lastToast = {message: '', time: 0};
let assetsReady = false;
let assetsLoading = true;
let assetError = '';
let starting = false;
let startRequest = 0;
let techniquePanel = null;

try {
  const saved = JSON.parse(localStorage.getItem('kof98-ui') || '{}');
  if (Array.isArray(saved.team) && saved.team.length === 3 && new Set(saved.team).size === 3 && saved.team.every(id => names[id])) team = saved.team;
  if (Array.isArray(saved.opponent) && saved.opponent.length === 3 && new Set(saved.opponent).size === 3 && saved.opponent.every(id => names[id])) opponent = saved.opponent;
  ['mode', 'stage', 'difficulty'].forEach(key => { if (saved[key] && $(`#${key}-select`).querySelector(`option[value="${saved[key]}"]`)) $(`#${key}-select`).value = saved[key]; });
} catch {}

function toast(message) {
  if (!message) return;
  const now = performance.now();
  if (lastToast.message === message && now - lastToast.time < 1400) return;
  lastToast = {message, time: now};
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => { el.hidden = true; }, 1800);
}

function updateState(state = {}) {
  const phase = state.phase || 'select';
  const becameReady = !assetsReady && state.assetsReady === true;
  assetsReady = state.assetsReady === true;
  assetsLoading = state.assetsLoading ?? !assetsReady;
  assetError = state.assetError || '';
  $('#asset-overlay').hidden = assetsReady && !assetsLoading && !assetError;
  $('#asset-overlay').classList.toggle('has-error', Boolean(assetError));
  setText('#asset-title', assetError ? 'LOAD FAILED' : 'LOADING PIXELS');
  setText('#asset-message', assetError || (assetsReady ? '출전 선수의 동작을 준비하고 있습니다.' : '캐릭터 픽셀과 원본 동작 데이터를 불러오고 있습니다.'));
  $('#asset-retry').hidden = !assetError;
  $('#game-frame').setAttribute('aria-busy', String(Boolean(assetsLoading)));
  syncStartButton();
  if (!state.paused || phase === 'select') frameInspecting = false;
  $('#game-frame').classList.toggle('is-selecting', phase === 'select');
  $('#game-frame').classList.toggle('frame-inspecting', frameInspecting);
  $('.cabinet').classList.toggle('is-playing', phase !== 'select');
  document.body.classList.toggle('is-playing', phase !== 'select');
  $('#selection').hidden = phase !== 'select';
  $('#pause-overlay').hidden = !state.paused || phase === 'select' || frameInspecting || assetsLoading || Boolean(assetError);
  $('#result-actions').hidden = phase !== 'matchEnd' || assetsLoading || Boolean(assetError);
  $('#pause-button').disabled = !assetsReady || assetsLoading || Boolean(assetError) || phase === 'select' || phase === 'matchEnd';
  $('#restart-button').disabled = !assetsReady || assetsLoading || Boolean(assetError);
  $('#pause-text').textContent = state.paused ? '계속하기' : '일시정지';
  $('#fps-value').textContent = Math.round(state.fps || 60);
  $('#frame-value').textContent = state.frame ?? state.tick ?? 0;
  $('#fx-readout').textContent = `${state.fx?.count??0}${state.fx?.actions?.length?' · '+state.fx.actions.join(' / '):''}`;
  $$('[data-command]').forEach(button => { button.disabled = !assetsReady || assetsLoading || Boolean(assetError) || phase === 'select' || (button.dataset.command === 'finish' && phase !== 'fight'); });
  $$('[data-action]').forEach(button => { button.disabled = !assetsReady || assetsLoading || Boolean(assetError) || phase === 'select'; });
  for (let side = 0; side < 2; side++) {
    const motion = state.motions?.[side];
    const output = $(`#motion-${side}`);
    if (!motion) { output.textContent = '동작 준비 중'; continue; }
    const sprite = Array.isArray(motion.sprite) ? motion.sprite.join(',') : motion.sprite ?? '—';
    const hold = motion.hold === -1 ? '상태 종료까지' : `${motion.hold ?? '—'}f`;
    const timing = state.fighters?.[side]?.state === 'attack' ? `AIR 60 Hz · 판정 ${motion.sourceTiming ? 'AIR 연동' : '웹 재구성'}` : 'AIR 60 Hz';
    output.textContent = `ACTION ${motion.action ?? '—'} · CEL ${motion.frame ?? '—'}/${motion.frames ?? '—'} · HOLD ${hold} · SPRITE ${sprite} · ${timing}`;
  }
  if (state.settings) $$('[data-option]').forEach(input => {
    const value = state.settings[input.dataset.option];
    if (value === undefined) return;
    if (input.type === 'checkbox') input.checked = Boolean(value);
    else input.value = String(value);
  });
  const mode = state.mode || $('#mode-select').value;
  $('#mode-label').textContent = phase === 'select' ? 'TEAM BATTLE' : ({ arcade: '1P VS CPU', training: 'TRAINING', versus: 'LOCAL 2P' }[mode] || 'TEAM BATTLE');
  if (phase === 'select') $('#stage-label').textContent = stageNames[$('#stage-select').value];
  else if (state.stage) $('#stage-label').textContent = stageNames[state.stage] || state.stage;
  if (becameReady || (phase !== lastPhase && phase === 'select')) requestAnimationFrame(()=>{drawPortraits();focusFighter(focusedFighter);renderCommands($('#command-fighter').value||focusedFighter);});
  techniquePanel?.update(state);
  lastPhase = phase;
}

const game = new Game($('#game'), {
  onUpdate: updateState,
  onEvent(event) {
    techniquePanel?.handleEvent(event);
    if (event?.type === 'notice' && event.message) toast(event.message);
    if (event?.type === 'meter' && (event.player === undefined || event.player === 0)) toast(event.text);
    if (event?.type === 'command') {
      const messages = {reset: '위치 초기화', heal: '체력 회복', power: '파워 충전', finish: '상대 KO'};
      if (messages[event.name]) toast(messages[event.name]);
    }
  },
});
window.game = game;
techniquePanel = new TechniquePanel($('#technique-panel'),game);

function persist() {
  try { localStorage.setItem('kof98-ui', JSON.stringify({team, opponent, mode: $('#mode-select').value, stage: $('#stage-select').value, difficulty: $('#difficulty-select').value})); } catch {}
}

function rosterEntry(id) { return ROSTER.find(character => character.id === id) || {id, name:names[id], korean:koreanNames[id]}; }

function drawPortraits() {
  if (!assetsReady || !game.renderer?.portrait) return;
  $$('.fighter-card canvas').forEach(canvas => {
    try { game.renderer.portrait(canvas.dataset.fighter, canvas, {small:true}); } catch (error) { console.warn('Portrait rendering failed:', canvas.dataset.fighter, error); }
  });
}

function syncStartButton() {
  $('#start-button').disabled = team.length !== 3 || opponent.length !== 3 || !assetsReady || assetsLoading || Boolean(assetError) || starting;
  $('#start-button').setAttribute('aria-busy', String(starting));
  const current=teamSide?opponent:team;
  $('#selection-hint').textContent = assetError ? '리소스를 다시 불러온 후 시작할 수 있습니다.' : !assetsReady || assetsLoading ? '캐릭터 선택을 준비하고 있습니다.' : current.length === 3 ? '선택 순서대로 출전합니다. 선수를 눌러 교체하세요.' : `${3 - current.length}명을 더 선택하세요. 선택 순서대로 출전합니다.`;
}

function renderTeam() {
  const current=teamSide?opponent:team;
  $$('[data-team-side]').forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.teamSide)===teamSide)));
  $('[data-team-side="1"]').textContent=$('#mode-select').value==='versus'?'2P':'CPU';
  $$('.fighter-card').forEach(card => {
    const index = current.indexOf(card.dataset.fighter);
    card.classList.toggle('selected', index >= 0);
    card.setAttribute('aria-pressed', String(index >= 0));
    card.querySelector('.pick-order').textContent = index + 1;
  });
  $('#team-slots').replaceChildren();
  for (let i = 0; i < 3; i++) {
    const id = current[i];
    const slot = document.createElement('button');
    slot.type = 'button';
    slot.className = `team-slot${id ? '' : ' empty'}`;
    slot.setAttribute('aria-label', id ? `${i + 1}번 ${koreanNames[id]} 선택 해제` : `${i + 1}번 선수 미선택`);
    const order = document.createElement('span');
    order.className = 'slot-order';
    order.textContent = `0${i + 1}`;
    const label = document.createElement('span');
    label.className = 'slot-name';
    label.textContent = id ? names[id] : 'SELECT';
    slot.append(order, label);
    if (id) {
      const close = document.createElement('span');
      close.className = 'slot-close'; close.textContent = '×';
      slot.append(close);
      slot.addEventListener('click', () => selectFighter(id));
    }
    $('#team-slots').append(slot);
  }
  syncStartButton();
  persist();
}

function selectFighter(id) {
  const current=teamSide?opponent:team;
  const index = current.indexOf(id);
  if (index >= 0) current.splice(index, 1);
  else if (current.length < 3) current.push(id);
  else current[2] = id;
  focusFighter(id);
  renderTeam();
  game.unlockAudio?.();
}

function fighterKind(character){return character.id==='omega_rugal'||character.kind==='boss'?'boss':character.variantOf||character.isVariant?'variant':'normal';}
function teamInfo(character){const all=Array.isArray(TEAMS)?TEAMS:Object.values(TEAMS);return all.find(team=>team.id===(character.teamId||character.team))||{};}
function filterRoster(){
  const query=$('#roster-search').value.trim().toLowerCase();let count=0;
  $$('.fighter-card').forEach(card=>{
    const character=rosterEntry(card.dataset.fighter),group=teamInfo(character);
    const text=[character.id,character.name,character.short,character.fullName,character.korean,character.koreanName,group.name,group.korean].filter(Boolean).join(' ').toLowerCase();
    const visible=(rosterFilter==='all'||fighterKind(character)===rosterFilter)&&(!query||text.includes(query));
    card.hidden=!visible;if(visible)count++;
  });
  $('#roster-empty').hidden=count!==0;
  $$('[data-roster-filter]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.rosterFilter===rosterFilter)));
}
async function focusFighter(id){
  const character=rosterEntry(id),group=teamInfo(character),request=++portraitRequest;
  focusedFighter=id;
  $('#focus-name').textContent=character.short||character.name;
  $('#focus-korean').textContent=koreanNames[id];
  $('#focus-team').textContent=group.name||character.team||'SINGLE ENTRY';
  $('#focus-kind').textContent=(fighterKind(character)==='boss'?'BOSS · Ω':character.variantOf?(character.id.startsWith('orochi_')?'OROCHI':'EX VERSION'):'KOF ’98')+(character.restoration==='compatibility'?' · 호환':'');
  $('#focus-note').textContent=character.restorationNote||'';$('#focus-note').hidden=!character.restorationNote;
  $$('.fighter-card.focused').forEach(card=>card.classList.remove('focused'));
  $(`.fighter-card[data-fighter="${id}"]`)?.classList.add('focused');
  if(!assetsReady)return;
  game.renderer.portrait(id,$('#focus-portrait'));
  try{await game.renderer.spriteBank.ensurePortrait(id);if(request===portraitRequest)game.renderer.portrait(id,$('#focus-portrait'));}catch{/* The always-resident original small portrait remains visible. */}
}
function renderCommands(id){
  const character=rosterEntry(id),profile=game.renderer?.spriteBank?.profiles?.[id];
  const techniques=getTechniques(id,game.motionData);
  const rows=techniques.length?techniques.map(move=>[[move.label,move.strength].filter(Boolean).join(' · '),[move.air?'공중':move.near?'근접':'',move.command].filter(Boolean).join(' · ')]):[...(COMMAND_LIST[id]||[])];
  if(!rows.length&&profile){
    for(const command of profile.commands||[]){
      const move=profile.moves?.[command.move||command.targetMoveKey||command.key];
      const label=move?.name||command.name||command.move||command.targetMoveKey;
      const input=command.display||command.notation||command.input||command.command;
      if(label&&input)rows.push([label,`${command.air?'공중 · ':''}${Array.isArray(input)?input.join(' → '):String(input)}`]);
    }
  }
  $('#move-list').replaceChildren();
  const item=document.createElement('div');item.className='move-item';
  const label=document.createElement('b');label.textContent=`${character.short||character.name} · ${koreanNames[id]}`;
  item.append(label);
  if(character.restorationNote){const note=document.createElement('p');note.className='restoration-note';note.textContent=character.restorationNote;item.append(note);}
  if(profile?.shortcuts){
    const shortcuts=document.createElement('div');shortcuts.className='move-shortcuts';
    for(const [action,key] of Object.entries({special:'L',specialBack:'H',upper:'Y',super:'O',superAlt:'N'})){
      const move=profile.moves?.[profile.shortcuts[action]];if(!move)continue;
      const row=document.createElement('p'),button=document.createElement('kbd'),name=document.createElement('span');button.textContent=key;name.textContent=`${move.air?'공중 · ':''}${move.name}`;row.append(button,name);shortcuts.append(row);
    }
    item.append(shortcuts);
  }
  const moves=document.createElement('dl');moves.className='move-commands';
  const seen=new Set();
  for(const [moveName,command] of rows){
    const key=moveName+'|'+command;if(seen.has(key))continue;seen.add(key);
    const row=document.createElement('div'),name=document.createElement('dt'),input=document.createElement('dd');
    name.textContent=moveName;input.textContent=command;row.append(name,input);moves.append(row);
  }
  if(!rows.length){const note=document.createElement('p');note.textContent=assetsReady?'A/B/C/D 기본기 · L/H/Y 필살기 · O/N 초필살기':'캐릭터 기술표를 불러오고 있습니다.';moves.append(note);}
  item.append(moves);$('#move-list').append(item);$('#command-fighter').value=id;
}
for (const {id} of ROSTER) {
  const fighter = rosterEntry(id);
  const card = document.createElement('button');
  card.type = 'button'; card.className = 'fighter-card'; card.dataset.fighter = id;
  card.setAttribute('aria-label', `${koreanNames[id]} 선택`);card.title=koreanNames[id];card.dataset.kind=fighterKind(fighter);
  const canvas = document.createElement('canvas'); canvas.width = 32; canvas.height = 28; canvas.dataset.fighter = id; canvas.setAttribute('aria-hidden', 'true');
  const order = document.createElement('span'); order.className = 'pick-order';
  const caption = document.createElement('span'); caption.className = 'fighter-name';
  const english = document.createElement('b'); english.textContent = names[id];
  const korean = document.createElement('small'); korean.textContent = fighter.korean || koreanNames[id];
  caption.append(english, korean); card.append(canvas, order, caption);
  if(fighterKind(fighter)!=='normal'){const badge=document.createElement('span');badge.className='form-badge';badge.textContent=fighterKind(fighter)==='boss'?'Ω':id.startsWith('orochi_')?'O':'EX';card.append(badge);}
  if(fighter.restoration==='compatibility'){const badge=document.createElement('span');badge.className='compatibility-mark';badge.textContent='호환';card.append(badge);card.title+=` · ${fighter.restorationNote}`;}
  card.addEventListener('click', () => selectFighter(id));
  card.addEventListener('pointerenter',()=>focusFighter(id));
  card.addEventListener('focus',()=>focusFighter(id));
  $('#roster').append(card);
  const option=document.createElement('option');option.value=id;option.textContent=koreanNames[id];$('#command-fighter').append(option);
}
$('#roster-total').textContent=ROSTER.length;
$$('[data-roster-filter]').forEach(button=>{button.querySelector('span').textContent=button.dataset.rosterFilter==='all'?ROSTER.length:ROSTER.filter(character=>fighterKind(character)===button.dataset.rosterFilter).length;button.addEventListener('click',()=>{rosterFilter=button.dataset.rosterFilter;filterRoster();});});
$('#roster-search').addEventListener('input',filterRoster);
$('#roster').addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
  const cards=$$('.fighter-card:not([hidden])'),index=cards.indexOf(event.target.closest('.fighter-card'));
  if(index<0)return;
  event.preventDefault();
  const columns=getComputedStyle($('#roster')).gridTemplateColumns.split(' ').length;
  const next=event.key==='Home'?0:event.key==='End'?cards.length-1:index+({ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}[event.key]||0);
  cards[Math.max(0,Math.min(cards.length-1,next))]?.focus({preventScroll:false});
});
$$('[data-team-side]').forEach(button=>button.addEventListener('click',()=>{teamSide=Number(button.dataset.teamSide);renderTeam();}));
$('#command-fighter').addEventListener('change',event=>renderCommands(event.target.value));
$('#focus-commands').addEventListener('click',()=>{renderCommands(focusedFighter);$('#help-button').click();$('#command-fighter').scrollIntoView({block:'center'});});
renderTeam();
focusFighter(focusedFighter);
requestAnimationFrame(drawPortraits);

function syncSoundButton() {
  const muted = game.audio?.muted ?? true;
  $('#sound-button').setAttribute('aria-pressed', String(!muted));
  $('#sound-button').setAttribute('aria-label', muted ? '효과음 켜기' : '효과음 끄기');
  $('#sound-button').title = muted ? '효과음 켜기' : '효과음 끄기';
}

async function startGame() {
  if (team.length !== 3 || opponent.length !== 3 || !assetsReady || assetsLoading || assetError || starting) return;
  const request=++startRequest;
  starting = true;
  syncStartButton();
  frameInspecting = false;
  releaseTouch();
  const settings = {team: [...team], team2:[...opponent], stage: $('#stage-select').value, difficulty: $('#difficulty-select').value, mode: $('#mode-select').value};
  try {
    persist(); game.unlockAudio?.();
    if (await game.start(settings) === false) return;
    $('#stage-label').textContent = stageNames[settings.stage];
    if (settings.mode === 'training') openPanel('training', true);
    $('#game').focus({preventScroll:true});
    syncSoundButton();
  } catch (error) {
    if(request===startRequest){console.error('Match start failed:', error);toast('대전을 시작하지 못했습니다. 다시 시도해 주세요.');}
  } finally {
    if(request===startRequest){starting = false;updateState(game.getState());}
  }
}
function teamSelect() { startRequest++;starting=false;frameInspecting = false; releaseTouch(); game.toSelect(); $('#selection').hidden = false; $('#pause-overlay').hidden = true; $('#result-actions').hidden = true; renderTeam(); drawPortraits(); }
function togglePause() { if (game.getState().phase !== 'select' && game.getState().phase !== 'matchEnd') { frameInspecting = false; releaseTouch(); game.pause(); } }
function restart() { frameInspecting = false; releaseTouch(); if (game.getState().phase === 'select') { startGame(); return; } game.restart(); $('#game').focus({preventScroll:true}); }

$('#start-button').addEventListener('click', startGame);
$('#asset-retry').addEventListener('click', () => location.reload());
$('#team-button').addEventListener('click', teamSelect);
$('#pause-team-button').addEventListener('click', teamSelect);
$('#result-team-button').addEventListener('click', teamSelect);
$('#brand-link').addEventListener('click', event => { event.preventDefault(); teamSelect(); });
$('#restart-button').addEventListener('click', restart);
$('#rematch-button').addEventListener('click', restart);
$('#pause-button').addEventListener('click', togglePause);
$('#resume-button').addEventListener('click', togglePause);
$('#random-button').addEventListener('click', () => { const pool=ROSTER.filter(character=>rosterFilter==='all'||fighterKind(character)===rosterFilter).map(character=>character.id);const candidates=pool.length>=3?pool:ROSTER.map(character=>character.id);for(let i=candidates.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[candidates[i],candidates[j]]=[candidates[j],candidates[i]];}if(teamSide)opponent=candidates.slice(0,3);else team=candidates.slice(0,3);renderTeam();focusFighter((teamSide?opponent:team)[0]); });
['mode','stage','difficulty'].forEach(key => $(`#${key}-select`).addEventListener('change', () => { persist(); $('#difficulty-select').disabled = $('#mode-select').value === 'versus'; $('#stage-label').textContent = stageNames[$('#stage-select').value];renderTeam(); }));

$('#sound-button').addEventListener('click', () => { game.unlockAudio?.(); game.setMuted?.(!(game.audio?.muted ?? true)); syncSoundButton(); });
syncSoundButton();

$('#fullscreen-button').addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
    else toast('이 브라우저는 전체 화면을 지원하지 않습니다.');
  } catch { toast('전체 화면을 사용할 수 없습니다.'); }
});
document.addEventListener('fullscreenchange', () => { document.body.classList.toggle('fullscreen-active', !!document.fullscreenElement); $('#fullscreen-button').setAttribute('aria-label', document.fullscreenElement ? '전체 화면 해제' : '전체 화면'); });
$('#touch-button').addEventListener('click', () => {
  const current = getComputedStyle($('#touch-controls')).display !== 'none';
  touchManual = !current;
  $('#touch-controls').classList.toggle('visible', touchManual);
  $('#touch-controls').classList.toggle('hidden-manually', !touchManual);
  $('#touch-button').setAttribute('aria-pressed', String(touchManual));
  document.body.classList.toggle('touch-enabled', touchManual);
  if (!touchManual) releaseTouch();
});

function openPanel(name, forceOpen = false) {
  const button = $(`[data-panel="${name}"]`);
  const opening = forceOpen || button?.getAttribute('aria-selected') !== 'true';
  $$('[data-panel]').forEach(tab => { const active = opening && tab.dataset.panel === name; tab.setAttribute('aria-selected', String(active)); $(`#panel-${tab.dataset.panel}`).hidden = !active; });
}
$$('[data-panel]').forEach(tab => tab.addEventListener('click', () => openPanel(tab.dataset.panel)));
$$('[data-option]').forEach(input => input.addEventListener('change', () => {
  const key = input.dataset.option;
  const value = input.type === 'checkbox' ? input.checked : key === 'speed' ? Number(input.value) : input.value;
  game.setOption(key, value);
}));
$$('[data-command]').forEach(button => button.addEventListener('click', () => {
  if (button.dataset.command === 'step') { frameInspecting = true; releaseTouch(); }
  game.command(button.dataset.command);
}));

let helpWasPlaying = false;
$('#help-button').addEventListener('click', () => {
  const state = game.getState();
  helpWasPlaying = state.phase !== 'select' && state.phase !== 'matchEnd' && !state.paused;
  if (helpWasPlaying) { releaseTouch(); game.pause(); }
  $('#help-dialog').showModal();
});
$('#close-help-button').addEventListener('click', () => $('#help-dialog').close());
$('#help-dialog').addEventListener('click', event => { if (event.target === $('#help-dialog')) { const r = $('#help-dialog').getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) $('#help-dialog').close(); } });
$('#help-dialog').addEventListener('close', () => { if (helpWasPlaying && game.getState().paused) game.pause(); helpWasPlaying = false; $('#game').focus({preventScroll:true}); });

window.addEventListener('keydown', event => {
  if (event.repeat || /INPUT|SELECT|TEXTAREA/.test(event.target.tagName) || $('#help-dialog').open) return;
  if (event.code === 'Enter') {
    if (event.target.tagName === 'BUTTON') return;
    event.preventDefault();
    const state = game.getState();
    if (state.phase === 'select') startGame();
    else if (state.phase === 'matchEnd') restart();
    else if (state.paused) togglePause();
  } else if (event.code === 'KeyP' || event.code === 'Escape') { event.preventDefault(); togglePause(); }
});

const touchDirections = new Set();
const touchButtons = new Map();
let stickPointer = null;
function updateStick(event) {
  const rect = $('#stick').getBoundingClientRect();
  let x = event.clientX - rect.left - rect.width / 2;
  let y = event.clientY - rect.top - rect.height / 2;
  const radius = rect.width * .33;
  const distance = Math.hypot(x, y);
  if (distance > radius) { x *= radius / distance; y *= radius / distance; }
  $('#stick-knob').style.transform = `translate(${x}px,${y}px)`;
  const active = new Set();
  if (x < -radius * .3) active.add('left');
  if (x > radius * .3) active.add('right');
  if (y < -radius * .3) active.add('up');
  if (y > radius * .3) active.add('down');
  for (const direction of ['left', 'right', 'up', 'down']) {
    if (active.has(direction) !== touchDirections.has(direction)) game.setInput(direction, active.has(direction));
  }
  touchDirections.clear(); active.forEach(direction => touchDirections.add(direction));
}
function resetStick() {
  touchDirections.forEach(direction => game.setInput(direction, false));
  touchDirections.clear(); stickPointer = null; $('#stick-knob').style.transform = '';
}
function releaseTouch() {
  resetStick();
  touchButtons.forEach(({action, button}) => { game.setInput(action, false); button.classList.remove('pressed'); });
  touchButtons.clear();
}
$('#stick').addEventListener('pointerdown', event => { if (stickPointer !== null) return; event.preventDefault(); stickPointer = event.pointerId; $('#stick').setPointerCapture(event.pointerId); game.unlockAudio?.(); updateStick(event); });
$('#stick').addEventListener('pointermove', event => { if (event.pointerId === stickPointer) { event.preventDefault(); updateStick(event); } });
['pointerup','pointercancel','lostpointercapture'].forEach(type => $('#stick').addEventListener(type, event => { if (event.pointerId === stickPointer) resetStick(); }));
$$('[data-action]').forEach(button => {
  button.addEventListener('pointerdown', event => {
    event.preventDefault(); button.setPointerCapture(event.pointerId); game.unlockAudio?.();
    const action = button.dataset.action;
    touchButtons.set(event.pointerId, {action, button}); button.classList.add('pressed'); game.setInput(action, true);
  });
  const release = event => { const item = touchButtons.get(event.pointerId); if (!item) return; touchButtons.delete(event.pointerId); const stillHeld = [...touchButtons.values()].some(entry => entry.action === item.action); if (!stillHeld) { game.setInput(item.action, false); item.button.classList.remove('pressed'); } };
  ['pointerup','pointercancel','lostpointercapture'].forEach(type => button.addEventListener(type, release));
  button.addEventListener('contextmenu', event => event.preventDefault());
});
window.addEventListener('blur', releaseTouch);
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseTouch(); });
$('#difficulty-select').disabled = $('#mode-select').value === 'versus';
$('#stage-label').textContent = stageNames[$('#stage-select').value];
$('#touch-button').setAttribute('aria-pressed', String(matchMedia('(pointer:coarse)').matches));
document.body.classList.toggle('touch-enabled', matchMedia('(pointer:coarse)').matches);
matchMedia('(pointer:coarse)').addEventListener('change', event => {
  if (touchManual !== null) return;
  document.body.classList.toggle('touch-enabled', event.matches);
  $('#touch-button').setAttribute('aria-pressed', String(event.matches));
});
updateState(game.getState());
game.ready.then(() => { updateState(game.getState()); drawPortraits(); }).catch(error => {
  console.error('Asset initialization failed:', error);
  updateState({...game.getState(), assetsReady:false, assetsLoading:false, assetError:'픽셀 리소스를 불러오지 못했습니다. 새로고침해 주세요.'});
});
