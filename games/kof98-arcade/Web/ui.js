import { Game, ROSTER, COMMAND_LIST } from './engine.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const setText = (selector, value) => { const element = $(selector); if (element.textContent !== value) element.textContent = value; };
const names = { kyo: 'KYO', iori: 'IORI', terry: 'TERRY', mai: 'MAI', leona: 'LEONA', ryo: 'RYO' };
const koreanNames = { kyo: '쿠사나기 쿄', iori: '야가미 이오리', terry: '테리 보가드', mai: '시라누이 마이', leona: '레오나', ryo: '료 사카자키' };
const stageNames = { osaka: 'JAPAN STREET', harbor: 'USA WHARF', temple: 'JAPAN TEMPLE' };
let team = ['kyo', 'terry', 'mai'];
let lastPhase = 'select';
let toastTimeout;
let touchManual = null;
let frameInspecting = false;
let lastToast = {message: '', time: 0};
let assetsReady = false;
let assetsLoading = true;
let assetError = '';
let starting = false;

try {
  const saved = JSON.parse(localStorage.getItem('kof98-ui') || '{}');
  if (Array.isArray(saved.team) && saved.team.length === 3 && new Set(saved.team).size === 3 && saved.team.every(id => names[id])) team = saved.team;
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
  if (becameReady || (phase !== lastPhase && phase === 'select')) requestAnimationFrame(drawPortraits);
  lastPhase = phase;
}

const game = new Game($('#game'), {
  onUpdate: updateState,
  onEvent(event) {
    if (event?.type === 'notice' && event.message) toast(event.message);
    if (event?.type === 'meter' && (event.player === undefined || event.player === 0)) toast(event.text);
    if (event?.type === 'command') {
      const messages = {reset: '위치 초기화', heal: '체력 회복', power: '파워 충전', finish: '상대 KO'};
      if (messages[event.name]) toast(messages[event.name]);
    }
  },
});
window.game = game;

function persist() {
  try { localStorage.setItem('kof98-ui', JSON.stringify({team, mode: $('#mode-select').value, stage: $('#stage-select').value, difficulty: $('#difficulty-select').value})); } catch {}
}

function rosterEntry(id) { return ROSTER.find(character => character.id === id) || {id, name:names[id], korean:koreanNames[id]}; }

function drawPortraits() {
  if (!assetsReady || !game.renderer?.portrait) return;
  $$('.fighter-card canvas').forEach(canvas => {
    try { game.renderer.portrait(canvas.dataset.fighter, canvas); } catch (error) { console.warn('Portrait rendering failed:', canvas.dataset.fighter, error); }
  });
}

function syncStartButton() {
  $('#start-button').disabled = team.length !== 3 || !assetsReady || assetsLoading || Boolean(assetError) || starting;
  $('#start-button').setAttribute('aria-busy', String(starting));
  $('#selection-hint').textContent = assetError ? '리소스를 다시 불러온 후 시작할 수 있습니다.' : !assetsReady || assetsLoading ? '픽셀과 동작 데이터를 준비하고 있습니다.' : team.length === 3 ? '팀 준비 완료. 선수를 눌러 교체하세요.' : `${3 - team.length}명을 더 선택하세요. 선택 순서대로 출전합니다.`;
}

function renderTeam() {
  $$('.fighter-card').forEach(card => {
    const index = team.indexOf(card.dataset.fighter);
    card.classList.toggle('selected', index >= 0);
    card.setAttribute('aria-pressed', String(index >= 0));
    card.querySelector('.pick-order').textContent = index + 1;
  });
  $('#team-slots').replaceChildren();
  for (let i = 0; i < 3; i++) {
    const id = team[i];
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
  const index = team.indexOf(id);
  if (index >= 0) team.splice(index, 1);
  else if (team.length < 3) team.push(id);
  else team[2] = id;
  renderTeam();
  game.unlockAudio?.();
}

for (const id of ['kyo', 'iori', 'terry', 'mai', 'leona', 'ryo']) {
  const fighter = rosterEntry(id);
  const card = document.createElement('button');
  card.type = 'button'; card.className = 'fighter-card'; card.dataset.fighter = id;
  card.setAttribute('aria-label', `${koreanNames[id]} 선택`);
  const canvas = document.createElement('canvas'); canvas.width = 180; canvas.height = 250; canvas.dataset.fighter = id; canvas.setAttribute('aria-hidden', 'true');
  const order = document.createElement('span'); order.className = 'pick-order';
  const caption = document.createElement('span'); caption.className = 'fighter-name';
  const english = document.createElement('b'); english.textContent = names[id];
  const korean = document.createElement('small'); korean.textContent = fighter.korean || koreanNames[id];
  caption.append(english, korean); card.append(canvas, order, caption);
  card.addEventListener('click', () => selectFighter(id));
  $('#roster').append(card);
  const item = document.createElement('div'); item.className = 'move-item';
  const label = document.createElement('b'); label.textContent = names[id];
  const moves = document.createElement('dl'); moves.className = 'move-commands';
  for (const [moveName, command] of COMMAND_LIST[id] || []) {
    const row = document.createElement('div');
    const name = document.createElement('dt'); name.textContent = moveName;
    const input = document.createElement('dd'); input.textContent = command;
    row.append(name, input); moves.append(row);
  }
  item.append(label, moves); $('#move-list').append(item);
}
renderTeam();
requestAnimationFrame(drawPortraits);

function syncSoundButton() {
  const muted = game.audio?.muted ?? true;
  $('#sound-button').setAttribute('aria-pressed', String(!muted));
  $('#sound-button').setAttribute('aria-label', muted ? '효과음 켜기' : '효과음 끄기');
  $('#sound-button').title = muted ? '효과음 켜기' : '효과음 끄기';
}

async function startGame() {
  if (team.length !== 3 || !assetsReady || assetsLoading || assetError || starting) return;
  starting = true;
  syncStartButton();
  frameInspecting = false;
  releaseTouch();
  const settings = {team: [...team], stage: $('#stage-select').value, difficulty: $('#difficulty-select').value, mode: $('#mode-select').value};
  try {
    persist(); game.unlockAudio?.();
    if (await game.start(settings) === false) return;
    $('#stage-label').textContent = stageNames[settings.stage];
    if (settings.mode === 'training') openPanel('training', true);
    $('#game').focus({preventScroll:true});
    syncSoundButton();
  } catch (error) {
    console.error('Match start failed:', error);
    toast('대전을 시작하지 못했습니다. 다시 시도해 주세요.');
  } finally {
    starting = false;
    updateState(game.getState());
  }
}
function teamSelect() { frameInspecting = false; releaseTouch(); game.toSelect(); $('#selection').hidden = false; $('#pause-overlay').hidden = true; $('#result-actions').hidden = true; renderTeam(); drawPortraits(); }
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
$('#random-button').addEventListener('click', () => { team = Object.keys(names).sort(() => Math.random() - 0.5).slice(0, 3); renderTeam(); });
['mode','stage','difficulty'].forEach(key => $(`#${key}-select`).addEventListener('change', () => { persist(); $('#difficulty-select').disabled = $('#mode-select').value === 'versus'; $('#stage-label').textContent = stageNames[$('#stage-select').value]; }));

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
