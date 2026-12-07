import { GameEngine, TEAMS, COURT } from './engine.js';
import { Renderer } from './renderer.js';
import { ArcadeAudio } from './audio.js';
import { MOTION_CLIPS, MOTION_SCENARIOS, MOTION_HZ, inspectMotion } from './motion.js';
import { FX_SCENARIOS, inspectFX } from './presentation.js';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const setText = (selector, value) => { const el = $(selector); const text = String(value); if (el.textContent !== text) el.textContent = text; };
const setAttr = (selector, name, value) => { const el = $(selector); const text = String(value); if (el.getAttribute(name) !== text) el.setAttribute(name, text); };
const canvas = $('#game-canvas');
const storageKey = 'street-hoop-web-v1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(storageKey) || '{}'); } catch { /* Private browsing still plays. */ }

const engine = new GameEngine({ home: saved.home || 'KOR', away: saved.away || 'USA', duration: saved.duration || 120, difficulty: saved.difficulty || 'normal', seed: 94 });
const renderer = new Renderer(canvas);
const audio = new ArcadeAudio();
const preferences = {
  court: 'park',
  crt: saved.visualVersion === 2 && saved.crt === true,
  display: ['crt', 'native', 'integer'].includes(saved.display) ? saved.display : 'crt',
  music: false,
};
const held = new Set();
const pressed = { a: false, b: false };
const released = { a: false, b: false };
const actionSources = { a: new Set(), b: new Set() };
const touch = { x: 0, y: 0, pointer: null };
const logs = [];
let lastEventId = 0, activeTab = 'test', accumulator = 0, speed = 1;
let lastFrame = 0, lastUi = 0, fpsStart = 0, frameCount = 0, stepCount = 0;
let displayedFps = 60, displayedHz = 60, toastTimeout, previousMode = 'demo';
let renderedLogSignature = '';
let renderMs = 0, simulationMs = 0;

function notify(message) {
  const element = $('#toast');
  element.textContent = message;
  element.classList.add('visible');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => element.classList.remove('visible'), 2500);
}

function savePreferences() {
  const next = { home: $('#home-team').value, away: $('#away-team').value, duration: Number($('#duration-select').value), difficulty: $('#difficulty-select').value, court: preferences.court, crt: preferences.crt, display: preferences.display, visualVersion: 2 };
  try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Persistence is optional. */ }
}

for (const select of [$('#home-team'), $('#away-team')]) {
  TEAMS.forEach(team => {
    const option = document.createElement('option');
    option.value = team.id;
    option.textContent = `${team.name} / ${team.label}`;
    select.append(option);
  });
}
$('#home-team').value = engine.config.home;
$('#away-team').value = engine.config.away;
$('#duration-select').value = String(engine.config.duration);
$('#difficulty-select').value = engine.config.difficulty;
$('#display-select').value = preferences.display;
$('#crt-toggle').checked = preferences.crt;
$('#crt-overlay').hidden = !preferences.crt;

function applyDisplay() {
  const frame = $('#screen-frame');
  frame.dataset.display = preferences.display;
  const available = Math.floor($('.game-section').getBoundingClientRect().width - 10);
  const scale = Math.max(1, Math.floor(available / 320));
  frame.style.setProperty('--integer-width', `${320 * scale + 10}px`);
  setText('#display-label', preferences.display === 'crt' ? '4:3' : preferences.display === 'native' ? '1×' : `${scale}×`);
}
new ResizeObserver(applyDisplay).observe($('.game-section'));
applyDisplay();

function updateTeamStats() {
  for (const side of ['home', 'away']) {
    const team = TEAMS.find(t => t.id === $(`#${side}-team`).value) || TEAMS[0];
    const s = team.stats;
    $(`#${side}-stats`).textContent = `덩크 ${s.dunk} · 3점 ${s.shot} · 속도 ${s.speed} · 수비 ${s.defense}`;
  }
}
updateTeamStats();

function matchOptions() {
  return { home: $('#home-team').value, away: $('#away-team').value, duration: Number($('#duration-select').value), difficulty: $('#difficulty-select').value, seed: 94 };
}

function clearInput() {
  const wasA = actionHeld('a'), wasB = actionHeld('b');
  held.clear();
  actionSources.a.clear(); actionSources.b.clear();
  pressed.a = pressed.b = false;
  released.a ||= wasA; released.b ||= wasB;
  touch.x = touch.y = 0;
  touch.pointer = null;
  $$('.dpad-key,.arcade-button').forEach(el => el.classList.remove('active'));
}

function startGame() {
  if (engine.state.mode === 'halftime') {
    const overtime = engine.state.half >= 2;
    engine.command('resumeHalf');
    engine.state.paused = false;
    notify(overtime ? '30초 연장전 시작' : '후반전 · 공격 방향이 바뀝니다.');
  } else {
    engine.start(matchOptions());
    logs.length = 0;
    lastEventId = 0;
    notify('Z 짧게 페인트 · 유지 슛 / X 패스');
  }
  accumulator = 0;
  clearInput();
  savePreferences();
  if (audio.enabled) void audio.unlock();
  canvas.focus({ preventScroll: true });
  updateUi();
}

function restartGame() {
  engine.start(matchOptions());
  logs.length = 0;
  lastEventId = 0;
  accumulator = 0;
  clearInput();
  savePreferences();
  notify('새 경기로 다시 시작했습니다.');
  canvas.focus({ preventScroll: true });
  updateUi();
}

function pauseGame() {
  if (engine.state.mode === 'halftime' || engine.state.mode === 'finished') return;
  const paused = engine.togglePause();
  clearInput();
  accumulator = 0;
  notify(paused ? '일시정지 · 1F 버튼으로 한 프레임씩 진행할 수 있습니다.' : '경기를 계속합니다.');
  updateUi();
}

$('#start-button').addEventListener('click', startGame);
$('#restart-button').addEventListener('click', restartGame);
$('#pause-button').addEventListener('click', pauseGame);
$('#settings-button').addEventListener('click', () => {
  const panel = $('#match-settings');
  panel.hidden = !panel.hidden;
  $('#settings-button').setAttribute('aria-expanded', String(!panel.hidden));
});
for (const id of ['home-team', 'away-team', 'duration-select', 'difficulty-select']) {
  $(`#${id}`).addEventListener('change', () => { updateTeamStats(); savePreferences(); });
}
$('#display-select').addEventListener('change', event => { preferences.display = event.target.value; applyDisplay(); savePreferences(); });
$('#crt-toggle').addEventListener('change', event => { preferences.crt = event.target.checked; $('#crt-overlay').hidden = !preferences.crt; savePreferences(); });

$('#sound-button').addEventListener('click', async () => {
  if (audio.enabled) {
    audio.setEnabled(false);
    notify('사운드 OFF');
  } else {
    const ready = await audio.unlock();
    if (!ready) { notify('이 브라우저에서 사운드를 시작하지 못했습니다. 다시 눌러 주세요.'); return; }
    audio.setEnabled(true);
    audio.play('click');
    notify('사운드 ON');
  }
  const button = $('#sound-button');
  button.setAttribute('aria-pressed', String(audio.enabled));
  button.setAttribute('aria-label', `사운드 ${audio.enabled ? '끄기' : '켜기'}`);
  button.title = `사운드 ${audio.enabled ? '끄기' : '켜기'}`;
  button.querySelector('use').setAttribute('href', audio.enabled ? '#i-sound' : '#i-mute');
});
$('#music-toggle').addEventListener('change', async event => {
  preferences.music = event.target.checked;
  audio.setMusic(preferences.music);
  if (preferences.music && !audio.enabled) {
    const ready = await audio.unlock();
    if (!ready) {
      preferences.music = false; event.target.checked = false; audio.setMusic(false);
      notify('이 브라우저에서 사운드를 시작하지 못했습니다.'); return;
    }
    audio.setEnabled(true);
    $('#sound-button').setAttribute('aria-pressed', 'true');
    $('#sound-button').setAttribute('aria-label', '사운드 끄기');
    $('#sound-button').title = '사운드 끄기';
    $('#sound-button use').setAttribute('href', '#i-sound');
  }
  notify(`아케이드 비트 ${preferences.music ? 'ON' : 'OFF'}`);
});

$('#fullscreen-button').addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if ($('#arcade').requestFullscreen) await $('#arcade').requestFullscreen();
    else notify('이 브라우저는 전체 화면 전환을 지원하지 않습니다.');
  } catch { notify('전체 화면을 열지 못했습니다. 브라우저 설정을 확인해 주세요.'); }
});

const help = $('#help-dialog');
let pausedBeforeHelp = false;
let playAfterHelp = false;
$('#help-button').addEventListener('click', () => {
  pausedBeforeHelp = engine.state.paused;
  playAfterHelp = false;
  engine.state.paused = true;
  clearInput();
  help.showModal();
});
$('#close-help').addEventListener('click', () => help.close());
help.addEventListener('click', event => { if (event.target === help) help.close(); });
help.addEventListener('close', () => {
  if (playAfterHelp) {
    if (engine.state.mode === 'demo' || engine.state.mode === 'finished' || engine.state.mode === 'halftime') startGame();
    else { engine.state.paused = false; canvas.focus({ preventScroll: true }); }
  } else engine.state.paused = pausedBeforeHelp;
  accumulator = 0; updateUi();
});
$('#help-play').addEventListener('click', () => { playAfterHelp = true; help.close(); });

function isFormTarget(target) { return target instanceof Element && Boolean(target.closest('input,select,textarea,[contenteditable="true"]')); }
const gameCodes = new Set(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyW','KeyA','KeyS','KeyD','KeyZ','KeyX','Enter','KeyP','Escape','KeyR']);
function actionHeld(action) { return held.has(action === 'a' ? 'KeyZ' : 'KeyX') || actionSources[action].size > 0; }
function syncActionButton(action) { $(`#action-${action}`).classList.toggle('active', actionHeld(action)); }
window.addEventListener('keydown', event => {
  if (help.open || isFormTarget(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
  if (!gameCodes.has(event.code)) return;
  // Enter/Space on a focused web button belongs to the button, not the court.
  if (event.code === 'Enter' && event.target instanceof Element && event.target.closest('button')) return;
  event.preventDefault();
  const wasActionHeld = event.code === 'KeyZ' ? actionHeld('a') : event.code === 'KeyX' ? actionHeld('b') : false;
  held.add(event.code);
  if (event.repeat) return;
  if (audio.enabled) void audio.unlock();
  if (event.code === 'KeyZ') { if (!wasActionHeld) pressed.a = true; syncActionButton('a'); }
  else if (event.code === 'KeyX') { if (!wasActionHeld) pressed.b = true; syncActionButton('b'); }
  else if (event.code === 'Enter') startGame();
  else if (event.code === 'KeyP' || event.code === 'Escape') pauseGame();
  else if (event.code === 'KeyR') restartGame();
});
window.addEventListener('keyup', event => {
  const action = event.code === 'KeyZ' ? 'a' : event.code === 'KeyX' ? 'b' : null;
  const wasHeld = action && actionHeld(action);
  held.delete(event.code);
  if (action) { if (wasHeld && !actionHeld(action)) released[action] = true; syncActionButton(action); }
  // A web button can move focus to the canvas on keydown; release still belongs
  // to that button even when its keyup is delivered to a different element.
  if (['Space', 'Enter'].includes(event.code)) for (const key of ['a','b']) {
    if (actionSources[key].delete(`button-${event.code}`)) {
      if (!actionHeld(key)) released[key] = true;
      syncActionButton(key);
    }
  }
});

function actionInput(action) {
  if (engine.state.mode === 'demo' || engine.state.mode === 'finished') { startGame(); return; }
  if (engine.state.mode === 'halftime') { startGame(); return; }
  pressed[action] = true;
  if (audio.enabled) void audio.unlock();
  canvas.focus({ preventScroll: true });
}
for (const action of ['a', 'b']) {
  const element = $(`#action-${action}`);
  const begin = source => {
    if (!actionHeld(action)) actionInput(action);
    actionSources[action].add(source);
    syncActionButton(action);
  };
  const end = source => {
    if (!actionSources[action].delete(source)) return;
    if (!actionHeld(action)) released[action] = true;
    syncActionButton(action);
  };
  element.addEventListener('pointerdown', event => {
    event.preventDefault();
    element.setPointerCapture(event.pointerId);
    begin(event.pointerId);
  });
  const release = event => end(event.pointerId);
  element.addEventListener('pointerup', release);
  element.addEventListener('pointercancel', release);
  element.addEventListener('lostpointercapture', release);
  element.addEventListener('keydown', event => {
    if (!['Space', 'Enter'].includes(event.code)) return;
    event.preventDefault(); event.stopPropagation();
    if (!event.repeat) begin(`button-${event.code}`);
  });
  element.addEventListener('keyup', event => {
    if (!['Space', 'Enter'].includes(event.code)) return;
    event.preventDefault(); event.stopPropagation(); end(`button-${event.code}`);
  });
  element.addEventListener('click', event => { if (event.detail === 0 && !actionHeld(action)) { actionInput(action); released[action] = true; } });
  element.addEventListener('contextmenu', event => event.preventDefault());
}
const dpad = $('#dpad');
function updateDpad(event) {
  const r = dpad.getBoundingClientRect();
  const x = (event.clientX - r.left) / r.width * 2 - 1;
  const y = (event.clientY - r.top) / r.height * 2 - 1;
  touch.x = Math.abs(x) > 0.30 ? Math.sign(x) : 0;
  touch.y = Math.abs(y) > 0.30 ? Math.sign(y) : 0;
  $$('.dpad-key').forEach(button => {
    const dx = Number(button.dataset.dx), dy = Number(button.dataset.dy);
    button.classList.toggle('active', dx !== 0 ? dx === touch.x : dy === touch.y);
  });
}
dpad.addEventListener('pointerdown', event => {
  event.preventDefault();
  touch.pointer = event.pointerId;
  dpad.setPointerCapture(event.pointerId);
  updateDpad(event);
});
dpad.addEventListener('pointermove', event => { if (event.pointerId === touch.pointer) updateDpad(event); });
const releaseDpad = event => {
  if (event.pointerId !== touch.pointer) return;
  touch.pointer = null; touch.x = touch.y = 0;
  $$('.dpad-key').forEach(button => button.classList.remove('active'));
};
dpad.addEventListener('pointerup', releaseDpad);
dpad.addEventListener('pointercancel', releaseDpad);
dpad.addEventListener('lostpointercapture', releaseDpad);
dpad.addEventListener('contextmenu', event => event.preventDefault());

function getInput() {
  let x = Number(touch.x > 0 || held.has('ArrowRight') || held.has('KeyD')) - Number(touch.x < 0 || held.has('ArrowLeft') || held.has('KeyA'));
  let y = Number(touch.y > 0 || held.has('ArrowDown') || held.has('KeyS')) - Number(touch.y < 0 || held.has('ArrowUp') || held.has('KeyW'));
  const length = Math.hypot(x, y);
  if (length > 1) { x /= length; y /= length; }
  const input = { x, y, a: pressed.a, aHeld: actionHeld('a'), aReleased: released.a, b: pressed.b, bHeld: actionHeld('b'), bReleased: released.b };
  pressed.a = pressed.b = false;
  released.a = released.b = false;
  return input;
}
window.addEventListener('blur', clearInput);
document.addEventListener('visibilitychange', () => {
  clearInput();
  accumulator = 0;
  if (document.hidden && engine.state.mode === 'playing') engine.state.paused = true;
  audio.update(engine.state);
});

$$('[data-tab]').forEach(button => button.addEventListener('click', () => {
  activeTab = button.dataset.tab;
  $$('[data-tab]').forEach(tab => { tab.setAttribute('aria-selected', String(tab === button)); tab.tabIndex = tab === button ? 0 : -1; });
  for (const tab of ['test', 'motion', 'fx', 'debug', 'log']) $(`#panel-${tab}`).hidden = tab !== activeTab;
  updateUi();
}));
$('.tabs').addEventListener('keydown', event => {
  if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
  event.preventDefault(); event.stopPropagation();
  const buttons = $$('[data-tab]');
  const current = buttons.indexOf(document.activeElement);
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (current + (event.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length;
  buttons[next].click(); buttons[next].focus();
});
$('#speed-select').addEventListener('change', event => { speed = Number(event.target.value); accumulator = 0; notify(`시뮬레이션 속도 ${speed}×`); });
$('#step-button').addEventListener('click', () => {
  engine.state.paused = true;
  engine.step(getInput());
  processEvents();
  renderer.render(engine.state, { court: preferences.court, difficulty: engine.config.difficulty });
  updateUi();
});

$$('[data-cheat]').forEach(input => input.addEventListener('change', () => {
  engine.command(input.dataset.cheat, input.checked);
  engine.config[input.dataset.cheat] = input.checked;
  notify(`${input.closest('label').querySelector('strong').textContent} ${input.checked ? 'ON' : 'OFF'}`);
}));
$('#autoplay-toggle').addEventListener('change', event => {
  engine.config.autoPlay = event.target.checked;
  engine.command('autoplay', event.target.checked);
  notify(`1P 자동 플레이 ${event.target.checked ? 'ON' : 'OFF'}`);
});
$$('[data-scenario]').forEach(button => button.addEventListener('click', () => {
  if (engine.state.mode === 'demo' || engine.state.mode === 'finished' || engine.state.mode === 'halftime') {
    engine.start(matchOptions()); logs.length = 0; lastEventId = 0;
  }
  engine.command('scenario', button.dataset.scenario);
  engine.state.paused = false;
  accumulator = 0;
  clearInput();
  const messages = { three: '3점 슛 · Z / A 유지로 슛, 짧게 눌러 페인트', dunk: '덩크 · 골대 방향으로 이동하며 Z / A', block: '블록 수비 · 상대 슛에 맞춰 Z / A' };
  notify(messages[button.dataset.scenario]);
  canvas.focus({ preventScroll: true });
  updateUi();
}));
$$('[data-command]').forEach(button => button.addEventListener('click', () => {
  if (engine.state.mode === 'demo') { engine.start(matchOptions()); lastEventId = 0; logs.length = 0; }
  const command = button.dataset.command;
  if (command === 'possession') engine.command('setPossession', 0);
  if (command === 'super') engine.command('fillSuper', 0);
  if (command === 'score') engine.command('addScore', { team: 0, points: 2 });
  if (command === 'clock') engine.command('setClock', 10);
  if (command === 'half') engine.command('nextHalf');
  notify(button.textContent.trim());
  processEvents(); updateUi();
}));
$('#snapshot-button').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ ...engine.snapshot(), web: { version: '4.0.0', court: preferences.court, display: preferences.display, speed, fps: displayedFps } }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `Street_Hoop_State_${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  notify('현재 경기 상태를 JSON으로 저장했습니다.');
});
$('#clear-log-button').addEventListener('click', () => { logs.length = 0; updateLog(); notify('이벤트 로그를 지웠습니다.'); });

for (const scenario of MOTION_SCENARIOS) {
  const option = document.createElement('option');
  option.value = scenario.id; option.textContent = scenario.label;
  $('#motion-select').append(option);
}
$('#motion-select').value = 'dribble';
setText('#motion-rate', `${MOTION_HZ.toFixed(2)} Hz`);
const phaseNames = { idle:'대기', run:'이동', dribble:'드리블', gather:'준비', windup:'준비', prepare:'준비', anticipation:'준비', rise:'도약', takeoff:'도약', lift:'도약', air:'공중', flight:'공중', release:'릴리스', follow:'팔로스루', followThrough:'팔로스루', land:'착지', landing:'착지', recover:'회복', recovery:'회복', reach:'팔 뻗기', contact:'접촉', catch:'캐치', hold:'보유', fake:'페인트', feint:'페인트', carry:'운반', slam:'슬램', hang:'림 매달림', bounce:'바운드', plant:'발 디딤', push:'밀기', fall:'낙하', ready:'준비', stride:'보폭', drop:'내리기', return:'돌아오기', raise:'들기', lower:'내리기', apex:'정점', secure:'공 확보', active:'판정', hit:'피격', recoil:'반동' };
const phaseName = value => phaseNames[value] || value || '대기';
let renderedMotionClip = '';
function startMotion() {
  if (['demo','finished','halftime'].includes(engine.state.mode)) {
    engine.start(matchOptions()); logs.length = 0; lastEventId = 0;
  }
  clearInput(); accumulator = 0;
  engine.command('motionScenario', { name: $('#motion-select').value, loop: $('#motion-loop').checked });
  engine.state.paused = false;
  processEvents(); updateUi();
}
$('#motion-play').addEventListener('click', () => {
  const rehearsal = engine.state.rehearsal;
  if (rehearsal?.active && !rehearsal.effectId && !rehearsal.done && rehearsal.name === $('#motion-select').value) {
    engine.state.paused = !engine.state.paused; clearInput(); accumulator = 0; updateUi();
  } else startMotion();
});
$('#motion-restart').addEventListener('click', startMotion);
$('#motion-stop').addEventListener('click', () => {
  engine.command('motionStop'); engine.state.paused = false;
  clearInput(); accumulator = 0; updateUi();
});
$('#motion-loop').addEventListener('change', event => {
  if (engine.state.rehearsal && !engine.state.rehearsal.effectId) engine.state.rehearsal.loop = event.target.checked;
});
$('#motion-select').addEventListener('change', () => updateMotionPanel(engine.state));

function updateMotionPanel(state) {
  const rehearsal = state.rehearsal;
  const player = state.players.find(p => p.id === (rehearsal?.playerId || state.controlledId)) || state.players[0];
  if (!player) return;
  const motion = inspectMotion(player, state);
  if (!motion) return;
  const clip = MOTION_CLIPS[motion.clip] || { label: motion.clip, totalTicks: 1, frames: [] };
  const total = Math.max(1, Number(motion.totalTicks || clip.totalTicks) || 1);
  const tick = motion.complete && !clip.loop ? total : Math.max(0, Number(motion.tick) || 0);
  const progress = Math.min(100, (clip.loop ? tick % total : tick) / total * 100);
  const pose = renderer.art?.pose(player, state);
  const selectedActive = rehearsal?.active && !rehearsal.effectId && !rehearsal.done && rehearsal.name === $('#motion-select').value;
  setText('#motion-play', selectedActive ? (state.paused ? '계속' : '일시정지') : '재생');
  setText('#motion-name', clip.label || motion.clip || '대기');
  setText('#motion-state', rehearsal?.done ? '완료' : state.paused ? '일시정지' : rehearsal?.active ? '재생 중' : '실시간');
  setText('#motion-actor', `${player.team === 0 ? '1P' : 'CPU'} #${player.number} · ${motion.facing < 0 ? '왼쪽' : '오른쪽'}`);
  setText('#motion-phase', phaseName(motion.phase));
  setText('#motion-pose', pose?.frameName || motion.pose || '—');
  setText('#motion-frame', `${(Number(motion.frame) || 0) + 1} / ${Math.max(1, clip.frames.length)}`);
  setText('#motion-hold', `${Math.floor(Number(motion.frameTick) || 0) + 1} / ${Number(motion.holdTicks) || 1}F`);
  setText('#motion-tick', `${Math.floor(tick)} / ${total}`);
  setText('#motion-ball', state.ball.ownerId === player.id ? '보유' : ({held:'다른 선수',shot:'슛 비행',pass:'패스 중',loose:'루즈 볼',dunked:'림 통과',scored:'득점 완료'})[state.ball.mode] || state.ball.mode);
  const signature = `${motion.clip}:${clip.frames.length}:${total}`;
  if (signature !== renderedMotionClip) {
    renderedMotionClip = signature;
    const segments = $('#motion-segments'); segments.replaceChildren();
    for (const [index, frame] of clip.frames.entries()) {
      const segment = document.createElement('span');
      segment.style.flexGrow = String(frame.hold || 1);
      segment.dataset.index = index;
      segment.title = `${index + 1} · ${phaseName(frame.phase)} · ${frame.hold}F · ${frame.pose}`;
      segments.append(segment);
    }
    $$('#motion-timeline .motion-event').forEach(el => el.remove());
    for (const event of clip.events || []) {
      const marker = document.createElement('span'); marker.className = 'motion-event';
      marker.style.left = `${Math.min(100, Math.max(0, event.tick / total * 100))}%`;
      marker.title = `${phaseName(event.name)} · ${event.tick}F`;
      $('#motion-timeline').append(marker);
    }
  }
  $$('#motion-segments span').forEach((element, index) => element.classList.toggle('current', index === motion.frame));
  $('#motion-cursor').style.left = `${progress}%`;
  setAttr('#motion-timeline', 'aria-valuenow', Math.floor(progress));
  setAttr('#motion-timeline', 'aria-valuetext', `${clip.label || motion.clip}, ${phaseName(motion.phase)}, ${Math.floor(tick)} / ${total}틱`);
}

for (const scenario of FX_SCENARIOS) {
  const option = document.createElement('option');
  option.value = scenario.id; option.textContent = scenario.label;
  $('#fx-select').append(option);
}
const fxPhaseNames = { idle:'대기', delay:'대기', before:'기존 점수', previous:'기존 점수', enter:'등장', entry:'등장', rise:'등장', update:'점수 갱신', count:'점수 갱신', after:'새 점수', updated:'새 점수', hold:'유지', display:'표시', settle:'안정', exit:'퇴장', out:'퇴장', return:'축소', flash:'점등', on:'점등', active:'진행', release:'방출', flight:'비행', contact:'접촉', folded:'접힘', stretch:'늘어남', recoil:'복원', recover:'복원', recovery:'복원', fall:'통과', pass:'통과', through:'통과', ready:'충전 완료', full:'충전 완료', fill:'채움', charged:'충전 반영', blink:'점멸', swing:'흔들림', done:'완료' };
const fxPhaseName = phase => fxPhaseNames[phase] || phase || '대기';
let renderedFXSignature = '';
function startFX() {
  if (['demo','finished','halftime'].includes(engine.state.mode)) {
    engine.start(matchOptions()); logs.length = 0; lastEventId = 0;
  }
  clearInput(); accumulator = 0;
  engine.command('fxScenario', { name: $('#fx-select').value, loop: $('#fx-loop').checked });
  engine.state.paused = false;
  processEvents(); updateUi();
}
$('#fx-play').addEventListener('click', () => {
  const rehearsal = inspectFX(engine.state).rehearsal;
  if (rehearsal?.active && !rehearsal.done && rehearsal.name === $('#fx-select').value) {
    engine.state.paused = !engine.state.paused; clearInput(); accumulator = 0; updateUi();
  } else startFX();
});
$('#fx-restart').addEventListener('click', startFX);
$('#fx-stop').addEventListener('click', () => {
  engine.command('fxStop'); engine.state.paused = false;
  clearInput(); accumulator = 0; processEvents(); updateUi();
});
$('#fx-loop').addEventListener('change', event => {
  if (inspectFX(engine.state).rehearsal && engine.state.rehearsal) engine.state.rehearsal.loop = event.target.checked;
});
$('#fx-select').addEventListener('change', () => updateFXPanel(engine.state));
function updateFXPanel(state) {
  const fx = inspectFX(state), rehearsal = fx.rehearsal;
  const selected = rehearsal?.active && !rehearsal.done && rehearsal.name === $('#fx-select').value;
  const label = FX_SCENARIOS.find(item => item.id === rehearsal?.name)?.label || '경기 연출';
  setText('#fx-play', selected ? (state.paused ? '계속' : '일시정지') : '재생');
  setText('#fx-name', label);
  setText('#fx-state', rehearsal?.done ? '완료' : state.paused ? '일시정지' : rehearsal?.active ? '재생 중' : '실시간');
  setText('#fx-cycle', rehearsal?.loop ? `${(rehearsal.cycle || 0) + 1}회` : '');
  setText('#fx-clock', `${Number(fx.tickHz || MOTION_HZ).toFixed(2)} Hz`);
  const progress = rehearsal ? (rehearsal.done ? 100 : Math.min(100, Math.max(0, rehearsal.elapsed / Math.max(.01, rehearsal.duration) * 100))) : 0;
  $('#fx-progress').hidden = !rehearsal;
  $('#fx-progress i').style.width = `${progress}%`;
  setAttr('#fx-progress','aria-valuenow',Math.floor(progress));
  setAttr('#fx-progress','aria-valuetext',`${label}, ${Math.floor(progress)}%`);
  const score = values => Array.isArray(values) ? values.map(n => String(n).padStart(2,'0')).join(' – ') : '—';
  setText('#fx-score', fx.score ? score(fx.score.display || fx.score.after) : '—');
  setText('#fx-net', fx.net ? fxPhaseName(fx.net.phase) : '대기');
  setText('#fx-flash', fx.flash ? fxPhaseName(fx.flash.phase) : '대기');
  const cues = fx.active || [];
  const signature = cues.map(cue => `${cue.id}:${cue.type}`).join('|');
  if (signature !== renderedFXSignature || !$('#fx-cues').childElementCount) {
    renderedFXSignature = signature;
    const list = $('#fx-cues'); list.replaceChildren();
    if (!cues.length) {
      const empty = document.createElement('p'); empty.className = 'fx-empty'; empty.textContent = '진행 중인 연출이 없습니다.'; list.append(empty);
    } else for (const cue of cues) {
      const row = document.createElement('div'); row.className = 'fx-cue';
      const name = document.createElement('strong'); name.textContent = cue.label || cue.type;
      const phase = document.createElement('span'); phase.className = 'fx-cue-phase';
      const tick = document.createElement('span'); tick.className = 'fx-cue-tick';
      const bar = document.createElement('div'); bar.className = 'fx-cue-bar'; bar.setAttribute('role','progressbar'); bar.setAttribute('aria-label',cue.label || cue.type); bar.setAttribute('aria-valuemin','0'); bar.setAttribute('aria-valuemax','100');
      bar.append(document.createElement('i')); row.append(name,phase,tick,bar); list.append(row);
    }
  }
  $$('#fx-cues .fx-cue').forEach((row,index) => {
    const cue = cues[index]; if (!cue) return;
    const tick = Math.max(0,Math.floor(cue.tick || 0)), total = Math.max(1,cue.totalTicks || 1);
    const phase = fxPhaseName(cue.phase), counter = `${tick} / ${total}F`;
    const phaseNode = row.querySelector('.fx-cue-phase'), tickNode = row.querySelector('.fx-cue-tick');
    if (phaseNode.textContent !== phase) phaseNode.textContent = phase;
    if (tickNode.textContent !== counter) tickNode.textContent = counter;
    const bar = row.querySelector('.fx-cue-bar'), percent = Math.min(100,tick / total * 100);
    bar.firstElementChild.style.width = `${percent}%`;
    bar.setAttribute('aria-valuenow',String(Math.floor(percent)));
    bar.setAttribute('aria-valuetext',`${phase}, ${counter}`);
  });
}

function processEvents() {
  const events = engine.state.events || [];
  if (events.length && events[events.length - 1].id < lastEventId) lastEventId = 0;
  for (const event of events) {
    if (event.id <= lastEventId) continue;
    lastEventId = event.id;
    if (engine.state.mode !== 'demo') {
      logs.unshift({ ...event });
      if (logs.length > 100) logs.length = 100;
      const sounds = { shot: event.kind === 'dunk' ? 'dunk' : 'shot', pass: 'pass', super: 'super', score: event.kind === 'dunk' ? 'dunk' : 'score', block: 'block', steal: 'steal', start: 'start', halftime: 'whistle', finish: 'whistle', turnover: 'whistle', rebound: 'bounce', catch: 'bounce', jump: 'shot' };
      if (sounds[event.type]) audio.play(sounds[event.type]);
    }
  }
}
function clockText(seconds) {
  const safe = Math.max(0, seconds || 0);
  return `${Math.floor(safe / 60)}:${String(Math.floor(safe % 60)).padStart(2, '0')}`;
}

const debugDefinitions = [
  ['phase', '경기 상태'], ['ball', '공 상태'], ['owner', '볼 소유자'],
  ['clock', '경기 / 공격 시간'], ['position', '공 월드 좌표'], ['shots', '슛 성공 / 시도'],
  ['passes', '패스 / 스틸'], ['blocks', '블록 / 리바운드'], ['tick', '시뮬레이션 프레임'],
  ['cost', '업데이트 / 렌더 비용'], ['score', '현재 점수'], ['super', '슈퍼샷 게이지'],
];
for (const [id, label] of debugDefinitions) {
  const div = document.createElement('div'); div.className = 'metric';
  const span = document.createElement('span'); span.textContent = label;
  const b = document.createElement('b'); b.id = `metric-${id}`; b.textContent = '—';
  div.append(span, b); $('#debug-metrics').append(div);
}
const mini = $('#debug-canvas').getContext('2d');
function updateMinimap(s) {
  const w = 300, h = 130, inset = 10;
  const sx = x => inset + x / COURT.width * (w - inset * 2);
  const sy = y => inset + y / COURT.height * (h - inset * 2);
  mini.fillStyle = '#202c21'; mini.fillRect(0, 0, w, h);
  mini.strokeStyle = '#5e7150'; mini.lineWidth = 1;
  mini.strokeRect(10, 10, 280, 110);
  mini.beginPath(); mini.moveTo(150, 10); mini.lineTo(150, 120); mini.stroke();
  mini.beginPath(); mini.ellipse(150, 65, 22, 20, 0, 0, Math.PI * 2); mini.stroke();
  for (const hoop of COURT.hoops) {
    mini.strokeRect(hoop.x < 480 ? 10 : 240, 43, 50, 44);
    mini.fillStyle = '#f38236'; mini.fillRect(sx(hoop.x) - 2, sy(hoop.y) - 3, 4, 6);
  }
  for (const p of s.players) {
    const x = sx(p.x), y = sy(p.y);
    if (p.id === s.controlledId) { mini.strokeStyle = '#e5edbe'; mini.beginPath(); mini.arc(x, y, 7, 0, Math.PI * 2); mini.stroke(); }
    mini.fillStyle = p.team === 0 ? '#df7459' : '#6c9dcc';
    mini.beginPath(); mini.arc(x, y, 4, 0, Math.PI * 2); mini.fill();
  }
  mini.fillStyle = '#ffb24f'; mini.beginPath(); mini.arc(sx(s.ball.x), sy(s.ball.y), 2.5, 0, Math.PI * 2); mini.fill();
}
function updateDebug(s) {
  const owner = s.players.find(p => p.id === s.ball.ownerId);
  const st = s.stats || {};
  $('#metric-phase').textContent = `${s.half > 2 ? 'OT' : s.half + 'H'} · ${s.phase.toUpperCase()}`;
  $('#metric-ball').textContent = s.ball.mode.toUpperCase();
  $('#metric-owner').textContent = owner ? `${owner.team === 0 ? '1P' : 'CPU'} #${owner.number}` : 'FREE BALL';
  $('#metric-clock').textContent = `${clockText(s.time)} / ${(s.shotClock || 0).toFixed(1)}s`;
  $('#metric-position').textContent = `${Math.round(s.ball.x)}, ${Math.round(s.ball.y)}, ${Math.round(s.ball.z)}`;
  $('#metric-shots').textContent = `${st.made?.[0] || 0} / ${st.shots?.[0] || 0}`;
  $('#metric-passes').textContent = `${st.passes?.[0] || 0} / ${st.steals?.[0] || 0}`;
  $('#metric-blocks').textContent = `${st.blocks?.[0] || 0} / ${st.rebounds?.[0] || 0}`;
  $('#metric-tick').textContent = String(s.tick || 0).padStart(6, '0');
  $('#metric-cost').textContent = `${simulationMs.toFixed(2)} / ${renderMs.toFixed(2)} ms`;
  $('#metric-score').textContent = `${s.scores[0]} : ${s.scores[1]}`;
  $('#metric-super').textContent = `${s.super[0]} / 4 · ${s.super[1]} / 4`;
  $('#engine-info').textContent = `고정 60Hz · RNG ${engine.config.seed} · ${s.paused ? 'PAUSED' : `${speed}× SPEED`} · 좌표: x, y, 높이`;
  updateMinimap(s);
}
function updateLog() {
  setText('#log-count', logs.length);
  const signature = `${logs.length}:${logs[0]?.id}:${logs[0]?.time}:${logs[0]?.text}`;
  if (signature === renderedLogSignature) return;
  renderedLogSignature = signature;
  const list = $('#event-log');
  list.replaceChildren();
  if (!logs.length) {
    const li = document.createElement('li'); li.className = 'empty-log'; li.textContent = '경기를 시작하면 이벤트가 기록됩니다.'; list.append(li); return;
  }
  for (const event of logs.slice(0, 50)) {
    const li = document.createElement('li');
    const time = document.createElement('time'); time.textContent = clockText(event.time);
    const type = document.createElement('span'); type.className = 'log-type'; type.textContent = event.type;
    const description = document.createElement('span'); description.textContent = event.text;
    li.append(time, type, description); list.append(li);
  }
}
function updateUi() {
  const s = engine.state;
  const mode = s.paused ? 'PAUSED' : s.mode === 'demo' ? 'ATTRACT MODE' : s.mode === 'halftime' ? (s.half >= 2 ? 'OVERTIME' : 'HALF TIME') : s.mode === 'finished' ? 'FULL TIME' : 'LIVE MATCH';
  setText('#mode-label', mode);
  $('#live-light').classList.toggle('playing', s.mode === 'playing' && !s.paused);
  setAttr('#pause-button use', 'href', s.paused ? '#i-play' : '#i-pause');
  setAttr('#pause-button', 'aria-label', s.paused ? '계속하기' : '일시정지');
  setAttr('#pause-button', 'title', s.paused ? '계속하기 · P' : '일시정지 · P');
  $('#pause-button').disabled = s.mode === 'halftime' || s.mode === 'finished';
  setText('#start-button span', s.mode === 'halftime' ? (s.half >= 2 ? '연장 시작' : '후반 시작') : s.mode === 'playing' ? '새 경기' : s.mode === 'finished' ? '다시 도전' : '경기 시작');
  const home = TEAMS.find(t => t.id === s.teams[0]) || TEAMS[0];
  const away = TEAMS.find(t => t.id === s.teams[1]) || TEAMS[1];
  setText('#home-label', home.name); setText('#away-label', away.name);
  if ($('.home-dot').dataset.team !== home.id) { $('.home-dot').style.background = home.colors.jersey; $('.home-dot').dataset.team = home.id; }
  if ($('.away-dot').dataset.team !== away.id) { $('.away-dot').style.background = away.colors.jersey; $('.away-dot').dataset.team = away.id; }
  let hint;
  if (s.mode === 'demo') hint = '시작 버튼 또는 ENTER를 눌러 코트에 입장하세요.';
  else if (s.mode === 'halftime') hint = s.half >= 2 ? '동점 · ENTER 또는 연장 시작 버튼으로 30초 연장전을 시작하세요.' : '전반 종료 · ENTER 또는 후반 시작 버튼을 누르세요.';
  else if (s.mode === 'finished') hint = s.scores[0] > s.scores[1] ? 'YOU WIN! 멋진 경기였습니다. 새 경기로 다시 도전하세요.' : 'GAME OVER · 새 경기에서 다시 도전하세요.';
  else if (s.paused) hint = '일시정지 · P로 계속 / 개발 콘솔의 1F로 한 프레임 진행';
  else if (engine.config.autoPlay) hint = '1P 자동 플레이 중 · 아래에서 해제하면 직접 조작합니다.';
  else if (inspectFX(s).rehearsal) hint = `${FX_SCENARIOS.find(f => f.id === inspectFX(s).rehearsal.name)?.label || '연출'} · 연출 재생 / 1F로 단계 확인`;
  else if (s.rehearsal?.active || s.rehearsal?.done) hint = `${MOTION_SCENARIOS.find(m => m.id === s.rehearsal.name)?.label || s.rehearsal.name} · ${s.rehearsal.done ? '재생 완료' : '모션 재생'} / 1F로 단계 확인`;
  else if (s.possessionTeam === 0) hint = 'Z 짧게 페인트 · 유지 슛 / 골대 방향 + Z 덩크 / X 패스';
  else hint = '수비 · Z 점프 / 블록 · X 스틸';
  setText('#play-hint', hint);
  setText('#fps-value', displayedFps);
  setText('#tick-value', displayedHz);
  setText('#log-count', logs.length);
  if (activeTab === 'debug') updateDebug(s);
  if (activeTab === 'motion') updateMotionPanel(s);
  if (activeTab === 'fx') updateFXPanel(s);
  if (activeTab === 'log') updateLog();
  if (s.mode !== previousMode) {
    if (s.mode === 'halftime') notify(s.half >= 2 ? `동점 ${s.scores[0]} : ${s.scores[1]} · 연장 시작을 누르세요.` : `전반 종료 ${s.scores[0]} : ${s.scores[1]} · 후반 시작을 누르세요.`);
    if (s.mode === 'finished') notify(`경기 종료 ${s.scores[0]} : ${s.scores[1]}`);
    previousMode = s.mode;
  }
}

function frame(now) {
  if (!lastFrame) { lastFrame = now; fpsStart = now; }
  const dt = Math.min(Math.max((now - lastFrame) / 1000, 0), 0.25);
  lastFrame = now;
  const simulationStart = performance.now();
  if (!document.hidden && !engine.state.paused && engine.state.mode !== 'halftime' && engine.state.mode !== 'finished') {
    accumulator += dt * speed;
    let count = 0;
    while (accumulator >= 1 / 60 && count < 30) {
      engine.update(1 / 60, getInput());
      accumulator -= 1 / 60;
      count++; stepCount++;
    }
  } else accumulator = 0;
  simulationMs = simulationMs * .9 + (performance.now() - simulationStart) * .1;
  processEvents();
  const renderStart = performance.now();
  renderer.render(engine.state, { court: preferences.court, difficulty: engine.config.difficulty });
  renderMs = renderMs * .9 + (performance.now() - renderStart) * .1;
  if (activeTab === 'motion') updateMotionPanel(engine.state);
  if (activeTab === 'fx') updateFXPanel(engine.state);
  audio.update(engine.state);
  frameCount++;
  if (now - fpsStart >= 1000) {
    const seconds = (now - fpsStart) / 1000;
    displayedFps = Math.round(frameCount / seconds);
    displayedHz = Math.round(stepCount / seconds);
    frameCount = stepCount = 0; fpsStart = now;
  }
  if (now - lastUi > 250) { updateUi(); lastUi = now; }
  requestAnimationFrame(frame);
}

window.addEventListener('error', event => {
  $('#fatal-error').hidden = false;
  $('#fatal-error').textContent = `실행 오류: ${event.message} · 페이지를 새로고침해 주세요.`;
});
// The developer console and exported snapshots deliberately live outside the game canvas.
window.arcadeLab = { engine, renderer, audio, version: '4.0.0' };
updateUi();
requestAnimationFrame(frame);
