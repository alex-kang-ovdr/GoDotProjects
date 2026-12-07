import { Game, CHARACTERS, STAGES, W, H } from './game.js';
import { SIM_HZ } from './game-data.js';
import { Renderer, drawPortrait } from './render.js';
import { ArcadeAudio } from './audio.js';

const $ = id => document.getElementById(id);
const fixedStep = 1 / SIM_HZ;
const canvas = $('gameCanvas');
const renderer = new Renderer(canvas);
const audio = new ArcadeAudio();
let assetsReady = false;
const heroInfo = {
  marion: { name: '마리온', english: 'MARION', style: '호밍 매직 · 균형형', type: 'MAGIC TYPE', charge: '파이어 래빗' },
  valnus: { name: '발너스', english: 'VALNUS', style: '평행 샷 · 관통 레이저', type: 'LASER TYPE', charge: '로켓 펀치' },
  yuan: { name: '얀냥', english: 'YUAN-NANG', style: '직진 샷 · 비검', type: 'SWORD TYPE', charge: '여의봉 지옥 찌르기' },
  tetsu: { name: '테츠', english: 'TETSU', style: '평행 샷 · 폭죽 로켓', type: 'ROCKET TYPE', charge: '드래곤 로켓 난사' },
  ash: { name: '애쉬', english: 'ASH', style: '직진 샷 · 에너지 링', type: 'SPEED TYPE', charge: '파동탄' },
};
let selected = 'marion';
let game = createGame();
let lastMode = '';
let lastStage = -1;
let pausedByHelp = false;
let inspectingFrame = false;
let toastTimer;
let screenToastTimer;
let touchCharge = false;
let touchFire = false;
let firePointer = null;
let joystick = { x: 0, y: 0, id: null };
let drag = null;
let pointerTarget = null;
const keys = new Set();
let cpuSum = 0, cpuFrames = 0, avgCpu = 0;
const visualOptions = { hitboxes: false, scanlines: false, flash: true };

function loadTitleScreen() {
  return new Promise((resolve, reject) => {
    const title = new Image();
    title.onload = () => {
      const target = $('titleCanvas');
      const context = target.getContext('2d');
      context.imageSmoothingEnabled = false;
      context.drawImage(title, 0, 0, W, H, 0, 0, W, H);
      resolve();
    };
    title.onerror = () => reject(new Error('Title image unavailable'));
    const path = 'assets/gunbird/title-game.png';
    title.src = window.__GUNBIRD_EMBEDDED_ASSETS__?.[path] || path;
  });
}

function applyDisplay() {
  const ratio = $('aspectSelect').value === 'pixel' ? 7 / 10 : 3 / 4;
  document.documentElement.style.setProperty('--screen-ratio', ratio);
  const frame = document.querySelector('.arcade');
  frame.classList.remove('pixel-exact');
  if ($('scaleSelect').value === 'integer') {
    const fit = $('screen').getBoundingClientRect();
    const scale = Math.max(1, Math.floor((fit.height + 1) / H));
    frame.style.setProperty('--integer-width', `${H * ratio * scale}px`);
    frame.classList.add('pixel-exact');
  }
  $('resolutionLabel').textContent = `224 × 320 · ${ratio === .75 ? 'CRT 3:4' : 'PIXEL 7:10'}`;
  try {
    localStorage.setItem('gunbird-display', JSON.stringify({ aspect: $('aspectSelect').value, scale: $('scaleSelect').value }));
  } catch {}
}

function createGame() {
  return new Game({ onEvent(event) {
    audio.handleEvent(event);
    if (event.type === 'pickup' && event.item === 'power') screenToast('POWER UP');
  }});
}

function toast(message) {
  $('toast').textContent = message;
  $('toast').classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('visible'), 1900);
}

function screenToast(message) {
  $('screenToast').textContent = message;
  $('screenToast').classList.add('visible');
  clearTimeout(screenToastTimer);
  screenToastTimer = setTimeout(() => $('screenToast').classList.remove('visible'), 1300);
}

function chooseHero(id) {
  if (!heroInfo[id]) return;
  selected = id;
  if (game.state.mode === 'attract') game.selectCharacter(id);
  const h = heroInfo[id];
  $('heroName').textContent = h.name;
  $('heroStyle').textContent = h.style;
  $('heroFooter').innerHTML = `${h.english} <em>·</em> ${h.type}`;
  document.querySelectorAll('.hero-card').forEach(button => {
    const active = button.dataset.hero === id;
    button.setAttribute('aria-pressed', String(active));
    drawPortrait(button.querySelector('canvas'), button.dataset.hero, active);
  });
}

for (const [id, h] of Object.entries(heroInfo)) {
  const button = document.createElement('button');
  button.className = 'hero-card';
  button.dataset.hero = id;
  button.setAttribute('aria-label', `${h.name}, ${h.style}`);
  button.setAttribute('aria-pressed', String(id === selected));
  const portrait = document.createElement('canvas');
  portrait.width = 96; portrait.height = 96;
  portrait.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span'); label.textContent = h.name;
  button.append(portrait, label);
  button.addEventListener('click', () => { chooseHero(id); audio.unlock(); audio.handleEvent({type:'select'}); });
  $('heroRoster').append(button);
}

function syncOptions() {
  visualOptions.hitboxes = $('hitboxToggle').checked;
  visualOptions.scanlines = $('crtToggle').checked;
  $('screen').classList.toggle('crt-enabled', visualOptions.scanlines);
  game.setOptions({
    invincible: $('invincibleToggle').checked,
    hitboxes: $('hitboxToggle').checked,
    autoFire: $('autofireToggle').checked,
    speed: Number($('speedSelect').value),
  });
  document.querySelector('.start-block p').innerHTML = `자동 사격 <b>${$('autofireToggle').checked ? 'ON' : 'OFF'}</b> <span>·</span> 터치 / 키보드`;
  $('fireBtn').hidden = $('autofireToggle').checked;
  document.querySelector('.touch-actions').classList.toggle('manual-mode', !$('autofireToggle').checked);
  touchFire = false;
}

function resetInput() {
  keys.clear(); touchCharge = false; touchFire = false; firePointer = null; pointerTarget = null; drag = null;
  joystick = { x: 0, y: 0, id: null };
  $('stickKnob').style.transform = '';
  $('chargeBtn').classList.remove('pressed');
  $('fireBtn').classList.remove('pressed');
}

function start(stage = Number($('stageSelect').value)) {
  if (!assetsReady) { toast('원작 그래픽을 불러오는 중입니다.'); return; }
  resetInput();
  inspectingFrame = false;
  audio.unlock();
  game.start({ character: selected, stage, difficulty: $('difficultySelect').value });
  syncOptions();
  lastMode = '';
  lastStage = -1;
  updateUI();
  canvas.focus({ preventScroll: true });
}

function home() {
  resetInput();
  inspectingFrame = false;
  game.saveRecord();
  game = createGame();
  game.selectCharacter(selected);
  syncOptions();
  lastMode = '';
  updateUI();
}

function pause() {
  if (game.state.mode === 'playing' || game.state.mode === 'paused') {
    resetInput();
    inspectingFrame = false;
    game.togglePause();
    updateUI();
  }
}

function stepFrame() {
  if (!['playing', 'paused'].includes(game.state.mode)) return;
  game.stepFrame(readInput());
  inspectingFrame = game.state.mode === 'paused';
  accumulator = 0;
  lastMode = '';
  updateUI();
  renderer.render(game.state, visualOptions);
  canvas.focus({ preventScroll: true });
}

function useBomb() {
  audio.unlock();
  if (game.state.mode !== 'playing') return;
  if (game.state.bombs <= 0) { screenToast('폭탄이 없습니다'); return; }
  game.bomb();
  updateUI();
}

function updateUI() {
  const s = game.state;
  if (lastMode !== s.mode) {
    $('homeOverlay').hidden = s.mode !== 'attract';
    $('pauseOverlay').hidden = s.mode !== 'paused' || inspectingFrame;
    $('resultOverlay').hidden = !['gameover', 'victory'].includes(s.mode);
    $('pauseLabel').textContent = s.mode === 'paused' ? '계속하기' : '일시정지';
    $('pauseBtn').setAttribute('aria-label', s.mode === 'paused' ? '계속하기' : '일시정지');
    $('pauseBtn').querySelector('use').setAttribute('href', s.mode === 'paused' ? '#i-play' : '#i-pause');
    $('pauseBtn').disabled = !['playing', 'paused'].includes(s.mode);
    $('stepFrameBtn').disabled = !['playing', 'paused'].includes(s.mode);
    $('chargeBtn').disabled = s.mode !== 'playing';
    $('bombBtn').disabled = s.mode !== 'playing';
    $('fireBtn').disabled = s.mode !== 'playing';
    $('controlDeck').classList.toggle('inactive', s.mode !== 'playing');
    const modeLabels = { attract:'READY TO FLY',playing:'MISSION IN PROGRESS',paused:'FLIGHT PAUSED',clear:'STAGE CLEAR',gameover:'GAME OVER',victory:'ALL CLEAR' };
    $('sessionLabel').textContent = modeLabels[s.mode] || s.mode.toUpperCase();
    document.body.dataset.mode = s.mode;
    if (['gameover', 'victory'].includes(s.mode)) {
      resetInput();
      const victory = s.mode === 'victory';
      $('resultTitle').textContent = victory ? 'ALL CLEAR!' : 'GAME OVER';
      $('resultKicker').textContent = victory ? 'THE SKY IS YOURS' : 'ONE MORE FLIGHT?';
      $('resultScore').textContent = String(Math.floor(s.score)).padStart(7, '0');
      $('resultNote').textContent = victory ? '3개 스테이지를 모두 클리어했습니다.' : '다시 하늘로 올라볼까요?';
      $('retryBtn').innerHTML = `${victory ? '새로운 모험' : '다시 도전'} <kbd>ENTER</kbd>`;
    }
    lastMode = s.mode;
  }
  if (lastStage !== s.stage || s.mode === 'attract') {
    $('stageLabel').innerHTML = s.mode === 'attract' ? '1 PLAYER <em>·</em> 3 STAGES' : `STAGE 0${s.stage + 1} <em>·</em> ${s.difficulty.toUpperCase()}`;
    lastStage = s.stage;
  }
  $('bombCount').textContent = `× ${s.bombs}`;
  $('chargeRing').style.setProperty('--charge', Math.min(1, Math.max(0, s.charge || 0)));
  $('chargeBtn').classList.toggle('ready', s.charge >= .99);
  $('bulletLabel').textContent = s.bullets.length;
  const motion = s.player.motion;
  const motionLabel = motion ? `${motion.name.toUpperCase()} ${motion.frameTick}f` : 'IDLE 0f';
  const ammo = s.power === 4 ? ` · AMMO ${s.maxPowerAmmo}/${s.maxPowerAmmoMax}` : '';
  $('devReadout').textContent = `${s.mode.toUpperCase()} · TICK ${s.tick || 0} · ${motionLabel} · CHARGE ${motion?.chargeTick || 0}f · POWER ${s.power}${ammo} · LIFE ${s.lives} · BOMB ${s.bombs} · ENEMY ${s.enemies.length} · CPU ${avgCpu.toFixed(2)} ms`;
}

$('startBtn').addEventListener('click', () => start());
$('retryBtn').addEventListener('click', () => start());
$('restartBtn').addEventListener('click', () => start());
$('resumeBtn').addEventListener('click', pause);
$('pauseBtn').addEventListener('click', pause);
for (const id of ['pauseHomeBtn','resultHomeBtn']) $(id).addEventListener('click', home);
$('brandHome').addEventListener('click', event => { event.preventDefault(); home(); });
$('bombBtn').addEventListener('pointerdown', event => { event.preventDefault(); useBomb(); });
$('bombBtn').addEventListener('click', event => { if (event.detail === 0) useBomb(); });

let chargePointer = null;
$('chargeBtn').addEventListener('pointerdown', event => {
  if (game.state.mode !== 'playing') return;
  event.preventDefault(); audio.unlock();
  chargePointer = event.pointerId; touchCharge = true;
  $('chargeBtn').setPointerCapture(event.pointerId);
  $('chargeBtn').classList.add('pressed');
});
function releaseCharge(event) {
  if (event && chargePointer !== event.pointerId) return;
  touchCharge = false; chargePointer = null;
  $('chargeBtn').classList.remove('pressed');
}
for (const event of ['pointerup','pointercancel','lostpointercapture']) $('chargeBtn').addEventListener(event, releaseCharge);
$('chargeBtn').addEventListener('keydown', event => { if (event.code === 'Space' || event.code === 'Enter') { event.preventDefault(); event.stopPropagation(); touchCharge = true; } });
$('chargeBtn').addEventListener('keyup', event => { if (event.code === 'Space' || event.code === 'Enter') { event.preventDefault(); event.stopPropagation(); touchCharge = false; } });

$('fireBtn').addEventListener('pointerdown', event => {
  if (game.state.mode !== 'playing') return;
  event.preventDefault(); audio.unlock();
  firePointer = event.pointerId; touchFire = true;
  $('fireBtn').setPointerCapture(event.pointerId);
  $('fireBtn').classList.add('pressed');
});
for (const event of ['pointerup','pointercancel','lostpointercapture']) $('fireBtn').addEventListener(event, e => {
  if (e.pointerId !== firePointer) return;
  touchFire = false; firePointer = null;
  $('fireBtn').classList.remove('pressed');
});
$('fireBtn').addEventListener('keydown', event => { if (event.code === 'Space' || event.code === 'Enter') { event.preventDefault(); event.stopPropagation(); touchFire = true; } });
$('fireBtn').addEventListener('keyup', event => { if (event.code === 'Space' || event.code === 'Enter') { event.preventDefault(); event.stopPropagation(); touchFire = false; } });

function moveStick(event) {
  if (joystick.id !== event.pointerId) return;
  const bounds = $('stickArea').getBoundingClientRect();
  const max = 29;
  let dx = event.clientX - (bounds.left + bounds.width / 2);
  let dy = event.clientY - (bounds.top + bounds.height / 2 - 7);
  const len = Math.hypot(dx, dy);
  if (len > max) { dx *= max / len; dy *= max / len; }
  const magnitude = Math.hypot(dx,dy)/max;
  const direction = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  joystick.x = magnitude < .18 ? 0 : Math.round(Math.cos(direction));
  joystick.y = magnitude < .18 ? 0 : Math.round(Math.sin(direction));
  $('stickKnob').style.transform = `translate(${dx}px,${dy}px)`;
}
$('stickArea').addEventListener('pointerdown', event => {
  if (game.state.mode !== 'playing') return;
  event.preventDefault(); audio.unlock();
  joystick.id = event.pointerId; pointerTarget = null;
  $('stickArea').setPointerCapture(event.pointerId);
  moveStick(event);
});
$('stickArea').addEventListener('pointermove', moveStick);
for (const name of ['pointerup','pointercancel','lostpointercapture']) $('stickArea').addEventListener(name, event => {
  if (event.pointerId !== joystick.id) return;
  joystick = { x: 0, y: 0, id: null };
  $('stickKnob').style.transform = '';
});

canvas.addEventListener('pointerdown', event => {
  if (game.state.mode !== 'playing') return;
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  event.preventDefault(); audio.unlock();
  const rect = canvas.getBoundingClientRect();
  drag = { id:event.pointerId,clientX:event.clientX,clientY:event.clientY,playerX:game.state.player.x,playerY:game.state.player.y,scaleX:W/rect.width,scaleY:H/rect.height };
  pointerTarget = { x:game.state.player.x, y:game.state.player.y };
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', event => {
  if (!drag || drag.id !== event.pointerId) return;
  event.preventDefault();
  pointerTarget = { x:drag.playerX + (event.clientX-drag.clientX)*drag.scaleX, y:drag.playerY + (event.clientY-drag.clientY)*drag.scaleY };
});
for (const event of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(event, e => { if (drag && drag.id === e.pointerId) { drag = null; pointerTarget = null; } });
canvas.addEventListener('contextmenu', event => event.preventDefault());

$('helpBtn').addEventListener('click', () => {
  pausedByHelp = game.state.mode === 'playing';
  if (pausedByHelp) pause();
  $('helpDialog').showModal();
});
$('helpDialog').addEventListener('close', () => { if (pausedByHelp && game.state.mode === 'paused') pause(); pausedByHelp = false; });

function muteToggle() {
  audio.unlock();
  audio.toggle();
  updateAudioButton();
  try { localStorage.setItem('gunbird-sound', String(audio.enabled)); } catch {}
}
function updateAudioButton() {
  $('soundBtn').setAttribute('aria-label', audio.enabled ? '사운드 끄기' : '사운드 켜기');
  $('soundBtn').setAttribute('aria-pressed', String(audio.enabled));
  $('soundBtn').querySelector('use').setAttribute('href', audio.enabled ? '#i-volume' : '#i-mute');
}
$('soundBtn').addEventListener('click', muteToggle);
try { audio.setEnabled(localStorage.getItem('gunbird-sound') !== 'false'); } catch {}
updateAudioButton();

async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if ($('app').requestFullscreen) await $('app').requestFullscreen();
    else toast('브라우저 메뉴에서 전체 화면을 사용할 수 있습니다.');
  } catch { toast('이 브라우저에서는 전체 화면을 사용할 수 없습니다.'); }
}
$('fullscreenBtn').addEventListener('click', fullscreen);

for (const id of ['invincibleToggle','hitboxToggle','autofireToggle','crtToggle','speedSelect']) $(id).addEventListener('change', () => {
  syncOptions();
  if (id === 'invincibleToggle') toast(`무적 ${$('invincibleToggle').checked ? 'ON' : 'OFF'}`);
});
$('applyStageBtn').addEventListener('click', () => { start(); toast(`${STAGES[game.state.stage]?.name || '선택 스테이지'} 시작`); });
function withActive(action, message) {
  if (!['playing','paused'].includes(game.state.mode)) start();
  if (!['playing','paused'].includes(game.state.mode)) return;
  action(); updateUI();
  if (message) screenToast(message);
}
$('powerBtn').addEventListener('click', () => withActive(() => { for (let i=0;i<4;i++) game.addPower(); }, 'POWER MAX'));
$('lifeBtn').addEventListener('click', () => withActive(() => game.addLife(), '목숨 +1'));
$('addBombBtn').addEventListener('click', () => withActive(() => game.addBomb(), '폭탄 +1'));
$('bossBtn').addEventListener('click', () => withActive(() => { if (game.state.mode === 'paused') game.togglePause(); game.skipToBoss(); }, 'BOSS APPROACHING'));
$('clearBulletsBtn').addEventListener('click', () => withActive(() => game.clearBullets(), '적 탄 제거'));
$('stepFrameBtn').addEventListener('click', stepFrame);
$('nextStageBtn').addEventListener('click', () => withActive(() => { if (game.state.mode === 'paused') game.togglePause(); game.nextStage(); }, '다음 스테이지'));

const gameplayKeys = new Set(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyW','KeyA','KeyS','KeyD','KeyZ','KeyX','KeyJ','Space']);
window.addEventListener('keydown', event => {
  if ($('helpDialog').open || event.target.matches('input,select,textarea')) return;
  if (event.target === $('chargeBtn') && ['Enter','Space'].includes(event.code)) return;
  if (['Enter','Space'].includes(event.code) && event.target.closest('button,a,summary')) return;
  if (gameplayKeys.has(event.code)) { event.preventDefault(); keys.add(event.code); }
  if (event.repeat) return;
  if (event.code === 'Enter') {
    event.preventDefault();
    if (game.state.mode === 'paused') pause();
    else if (['attract','gameover','victory'].includes(game.state.mode)) start();
  } else if (event.code === 'KeyX' || event.code === 'Space') useBomb();
  else if (event.code === 'KeyP' || event.code === 'Escape') { event.preventDefault(); pause(); }
  else if (event.code === 'Period') { event.preventDefault(); stepFrame(); }
  else if (event.code === 'KeyR') { event.preventDefault(); start(); }
  else if (event.code === 'KeyF') fullscreen();
  else if (event.code === 'KeyM') muteToggle();
  else if (game.state.mode === 'attract' && /^Digit[1-5]$/.test(event.code)) chooseHero(Object.keys(heroInfo)[Number(event.code.slice(-1))-1]);
});
window.addEventListener('keyup', event => keys.delete(event.code));
window.addEventListener('blur', () => { resetInput(); if (game.state.mode === 'playing') { game.togglePause(); updateUI(); } });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { resetInput(); if (game.state.mode === 'playing') game.togglePause(); updateUI(); }
});
window.addEventListener('pagehide', () => game.saveRecord());

function readInput() {
  const x = Number(keys.has('ArrowRight') || keys.has('KeyD')) - Number(keys.has('ArrowLeft') || keys.has('KeyA'));
  const y = Number(keys.has('ArrowDown') || keys.has('KeyS')) - Number(keys.has('ArrowUp') || keys.has('KeyW'));
  return {
    x: Math.max(-1,Math.min(1,x + joystick.x)), y: Math.max(-1,Math.min(1,y + joystick.y)),
    fire: keys.has('KeyJ') || touchFire, charge: keys.has('KeyZ') || touchCharge,
    target: pointerTarget,
  };
}

chooseHero(selected);
syncOptions();
updateUI();
try {
  const saved = JSON.parse(localStorage.getItem('gunbird-display') || 'null');
  if (saved && ['crt','pixel'].includes(saved.aspect)) $('aspectSelect').value = saved.aspect;
  if (saved && ['fit','integer'].includes(saved.scale)) $('scaleSelect').value = saved.scale;
} catch {}
for (const id of ['aspectSelect', 'scaleSelect']) $(id).addEventListener('change', applyDisplay);
let displayFrame;
function queueDisplay() {
  cancelAnimationFrame(displayFrame);
  displayFrame = requestAnimationFrame(applyDisplay);
}
window.addEventListener('resize', queueDisplay);
document.addEventListener('fullscreenchange', queueDisplay);
applyDisplay();
Promise.all([renderer.ready, loadTitleScreen()]).then(() => {
  if (renderer.assetError) throw renderer.assetError;
  assetsReady = true;
  $('startBtn').disabled = false;
  $('startBtn').querySelector('span').textContent = '게임 시작';
  chooseHero(selected);
}).catch(() => {
  $('startBtn').querySelector('span').textContent = '화면을 새로고침해 주세요';
  toast('그래픽을 불러오지 못했습니다. 새로고침해 주세요.');
});
let last = performance.now(), accumulator = 0, uiTime = 0, fpsTime = 0, fpsFrames = 0;
function frame(now) {
  const elapsed = Math.min(.1, Math.max(0,(now-last)/1000));
  last = now;
  if (!document.hidden) {
    const cpuStart = performance.now();
    accumulator += elapsed;
    const input = readInput();
    while (accumulator >= fixedStep) {
      game.update(fixedStep,input);
      accumulator -= fixedStep;
    }
    renderer.render(game.state, visualOptions);
    cpuSum += performance.now() - cpuStart;
    cpuFrames++;
    audio.tick(game.state);
    uiTime += elapsed;
    fpsTime += elapsed; fpsFrames++;
    if (uiTime >= .08 || lastMode !== game.state.mode) { updateUI(); uiTime = 0; }
    if (fpsTime >= .6) { $('fpsLabel').textContent = String(Math.round(fpsFrames/fpsTime)); avgCpu = cpuFrames ? cpuSum/cpuFrames : 0; cpuSum = 0; cpuFrames = 0; fpsTime = 0; fpsFrames = 0; }
  } else accumulator = 0;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
