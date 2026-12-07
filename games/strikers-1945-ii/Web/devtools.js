import { PLANES, STAGES, WIDTH } from './game.js';

const ACTIVE = new Set(['playing', 'clear', 'paused']);
const TERMINAL = new Set(['gameover', 'victory']);
const ENEMY_TYPES = new Set(['scout', 'fighter', 'heavy', 'tank', 'boat', 'carrier']);
const ITEM_TYPES = new Set(['power', 'bomb', 'gold']);
const EXCLUDED = new Set(['canvas', 'ctx', 'art', 'audio', 'onEvent', 'callback', 'callbacks']);
const CHEATS = ['god', 'unlimitedBombs', 'infiniteGauge', 'powerLock', 'freezeSpawns', 'freezeEnemies', 'freezeBullets'];
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const noop = () => {};
const clamp = (number, min, max) => Math.max(min, Math.min(max, number));

function numeric(value, label, min, max, integer = true) {
  if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && value.trim() === '')) {
    throw new Error(`${label}: 숫자를 입력하세요.`);
  }
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max || (integer && !Number.isInteger(number))) {
    throw new Error(`${label}: ${min}~${max}${integer ? ' 정수' : ''} 범위로 입력하세요.`);
  }
  return number;
}

function choice(value, values, label) {
  if (!values.includes(value)) throw new Error(`${label} 값을 확인하세요.`);
  return value;
}

// Restrict snapshots to plain, serializable data. DOM/audio objects, callbacks,
// prototypes, and cycles never enter a checkpoint or downloadable report.
function serializable(value, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (!value || typeof value !== 'object' || seen.has(value)) return undefined;
  const isArray = Array.isArray(value);
  if (!isArray && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) return undefined;
  seen.add(value);
  const copy = isArray ? [] : {};
  for (const [key, entry] of Object.entries(value)) {
    if (UNSAFE_KEYS.has(key)) continue;
    const safe = serializable(entry, seen);
    if (safe !== undefined) copy[key] = safe;
    else if (isArray) copy[key] = null;
  }
  seen.delete(value);
  return copy;
}

export class DevTools {
  constructor(game) {
    this.game = game;
    this.checkpoint = null;
    this.history = [];
  }

  dispatch(action, payload = {}) {
    let response;
    try {
      if (typeof action !== 'string') throw new Error('개발 작업 이름을 확인하세요.');
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('작업 입력값을 확인하세요.');
      response = { ok: true, message: this._dispatch(action, payload) };
    } catch (error) {
      response = { ok: false, message: error instanceof Error ? error.message : '개발 작업을 실행하지 못했습니다.' };
    }
    this.history.push({
      at: new Date().toISOString(),
      action: String(action).slice(0, 80),
      payload: serializable(payload) ?? null,
      ok: response.ok,
      message: response.message,
      frame: this.game.frame,
      stage: this.game.stageIndex + 1,
      mode: this.game.mode,
    });
    if (this.history.length > 40) this.history.splice(0, this.history.length - 40);
    return response;
  }

  _requireActive() {
    if (!ACTIVE.has(this.game.mode)) throw new Error('출격 후 사용할 수 있습니다.');
  }

  _activeMode() {
    const game = this.game;
    return game.mode === 'paused' ? (game.previousMode === 'clear' ? 'clear' : 'playing') : game.mode;
  }

  _clearInput() {
    const game = this.game;
    game.input = { ...game.input, x: 0, y: 0, shoot: false, rapid: false, pointer: null, focus: false };
    game.cancelCharge();
  }

  _locks() {
    if (typeof this.game.applyLocks === 'function') this.game.applyLocks();
    else {
      if (this.game.settings.infiniteGauge) this.game.player.gauge = 3;
      if (this.game.settings.powerLock) this.game.player.power = 4;
    }
  }

  _silence(callback) {
    const audio = this.game.audio;
    if (!audio) return callback();
    const play = audio.play;
    const setPaused = audio.setPaused;
    setPaused?.call(audio, true);
    audio.play = noop;
    audio.setPaused = value => { if (value) setPaused?.call(audio, true); };
    try { return callback(); }
    finally {
      audio.play = play;
      audio.setPaused = setPaused;
      setPaused?.call(audio, true);
    }
  }

  // Certain engine helpers intentionally change mode. A paused debugging
  // session must retain the resulting simulation mode without resuming it.
  _preservePause(callback) {
    const game = this.game;
    if (game.mode !== 'paused') return callback();
    const activeMode = this._activeMode();
    this._clearInput();
    return this._silence(() => {
      game.mode = activeMode;
      try { return callback(); }
      finally {
        if (!TERMINAL.has(game.mode)) {
          game.previousMode = game.mode === 'clear' ? 'clear' : 'playing';
          game.mode = 'paused';
          game.emit('pause');
        }
      }
    });
  }

  _boss() {
    this._requireActive();
    const boss = this.game.boss;
    if (!boss || boss.dead) throw new Error('먼저 보스를 소환하세요.');
    if (!Number.isFinite(boss.maxHp) || boss.maxHp <= 0) throw new Error('보스 체력 정보를 확인하세요.');
    return boss;
  }

  _capture() {
    const state = {};
    for (const [key, value] of Object.entries(this.game)) {
      if (EXCLUDED.has(key) || UNSAFE_KEYS.has(key)) continue;
      const safe = serializable(value);
      if (safe !== undefined) state[key] = safe;
    }
    return state;
  }

  _dispatch(action, payload) {
    const game = this.game;
    switch (action) {
      case 'togglePause': {
        this._requireActive();
        if (game.mode === 'paused') { game.resume(); return '플레이를 재개했습니다.'; }
        game.pause();
        return '일시정지했습니다.';
      }
      case 'step': {
        const frames = numeric(payload.frames ?? 1, '프레임', 1, 10);
        if (frames !== 1 && frames !== 10) throw new Error('1프레임 또는 10프레임을 선택하세요.');
        this._requireActive();
        const speed = game.settings.speed;
        const activeMode = this._activeMode();
        game.setPractice();
        this._clearInput();
        let advanced = 0;
        this._silence(() => {
          game.mode = activeMode;
          game.settings.speed = 1;
          try {
            for (; advanced < frames && !TERMINAL.has(game.mode); advanced++) game.update(1 / 60);
          } finally {
            game.settings.speed = speed;
            this._clearInput();
            if (!TERMINAL.has(game.mode)) {
              game.previousMode = game.mode === 'clear' ? 'clear' : 'playing';
              game.mode = 'paused';
              game.emit('pause');
            }
          }
        });
        return `${advanced}프레임 진행${TERMINAL.has(game.mode) ? ' · 게임 종료' : ' · 일시정지 유지'}`;
      }
      case 'startPractice': {
        const plane = choice(payload.plane ?? game.selected, PLANES.map(plane => plane.id), '기체');
        const difficulty = choice(payload.difficulty ?? game.difficulty, ['easy', 'normal', 'hard'], '난이도');
        const stage = numeric(payload.stage ?? 0, '스테이지', 0, STAGES.length - 1);
        const seed = numeric(payload.seed ?? 19452, '시드', 1, 4294967295);
        this._preservePause(() => {
          this._clearInput();
          game.start(plane, difficulty, stage, seed, { fixedOrder: true });
          game.setPractice();
          this._locks();
          game.audio?.setPaused(false);
        });
        return `연습 출격 · STAGE ${stage + 1} · 시드 ${seed}`;
      }
      case 'warpStage': {
        const stage = numeric(payload.stage, '스테이지', 0, STAGES.length - 1);
        const wasPaused = game.mode === 'paused';
        this._preservePause(() => {
          this._clearInput();
          if (!ACTIVE.has(game.mode)) game.start(game.selected, game.difficulty, stage, game.initialSeed || 19452, { fixedOrder: true, loop: game.loop });
          else { game.fixedOrder = true; game.stageOrder = [0,1,2,3,4,5,6,7]; game.startStage(stage); }
          game.setPractice();
          this._locks();
          game.audio?.setPaused(false);
          // Stage events update the HUD; resume also removes a terminal overlay.
          if (!wasPaused) game.emit('resume');
        });
        return `STAGE ${stage + 1} 이동${game.mode === 'paused' ? ' · 일시정지 유지' : ''}`;
      }
      case 'bossSpawn': {
        this._requireActive();
        game.setPractice();
        this._preservePause(() => {
          game.enemies = [];
          game.bullets = [];
          game.effects = [];
          game.shots = [];
          game.particles = [];
          game.impacts = [];
          game.bombTime = 0; game.supports = []; game.supportState = null; game.player.bombFlip = 0;
          game.clearTimer = 0;
          game.intro = 0;
          game.warning = 0;
          game.stageTime = game.stage.duration;
          game.mode = 'playing';
          game.spawnBoss();
          game.bossSpawned = true;
          game.boss.y = game.boss.entryY ?? 58;
          game.boss.entered = true;
          this._clearInput();
        });
        return '보스 전투를 준비했습니다.';
      }
      case 'bossHP': {
        const percent = numeric(payload.percent, '보스 HP', 1, 100, false);
        const boss = this._boss();
        game.setPractice();
        boss.hp = boss.maxHp * percent / 100;
        boss.phase = percent < 52 ? 1 : 0;
        boss.flash = 0.1; boss.ai = null; boss.transition = 0;
        return `보스 HP ${percent}% · PHASE ${boss.phase + 1}`;
      }
      case 'bossPhase': {
        const phase = numeric(payload.phase, '보스 단계', 0, 1);
        const boss = this._boss();
        game.setPractice();
        boss.phase = phase;
        if (phase === 0 && boss.hp < boss.maxHp * 0.52) boss.hp = boss.maxHp * 0.6;
        if (phase === 1 && boss.hp >= boss.maxHp * 0.52) boss.hp = boss.maxHp * 0.5;
        boss.fire = 1.1;
        boss.fire2 = 2.6;
        boss.flash = 0.1; boss.ai = null; boss.transition = 0;
        return `보스 PHASE ${phase + 1} · HP 동기화`;
      }
      case 'bossKill': {
        const boss = this._boss();
        game.setPractice();
        this._preservePause(() => game.damageEnemy(boss, boss.hp + boss.maxHp, true, true));
        return '보스 격파 · 스테이지 클리어';
      }
      case 'playerHit': {
        this._requireActive();
        if (this._activeMode() !== 'playing') throw new Error('클리어 연출 중에는 피격 테스트를 할 수 없습니다.');
        game.setPractice();
        this._preservePause(() => {
          const god = game.settings.god;
          const bombTime = game.bombTime;
          const oldInvulnerability = game.player.invul;
          game.settings.god = false;
          game.bombTime = 0;
          game.player.invul = 0;
          try { game.loseLife(); }
          finally {
            game.settings.god = god;
            game.bombTime = bombTime;
            game.player.invul = Math.max(oldInvulnerability, game.player.invul);
            this._locks();
            this._clearInput();
          }
        });
        return game.mode === 'gameover' ? '피격 테스트 · 게임 오버' : `피격 테스트 · 잔기 ${game.player.lives}`;
      }
      case 'resources': {
        const rules = { lives: [1, 9, true], bombs: [0, 9, true], power: [0, 4, true], gauge: [0, 3, false] };
        const labels = { lives: '잔기', bombs: '폭탄', power: '파워', gauge: '슈퍼 게이지' };
        const pending = {};
        const entries = Object.entries(payload);
        if (entries.length === 0) throw new Error('변경할 자원을 입력하세요.');
        for (const [key, value] of entries) {
          if (!Object.hasOwn(rules, key)) throw new Error('자원 항목을 확인하세요.');
          pending[key] = numeric(value, labels[key], ...rules[key]);
        }
        this._requireActive();
        game.setPractice();
        Object.assign(game.player, pending);
        this._locks();
        return '자원을 적용했습니다. 활성화된 파워·게이지 고정을 유지합니다.';
      }
      case 'equipFull': {
        this._requireActive();
        game.setPractice();
        Object.assign(game.player, { lives: 9, bombs: 9, power: 4, gauge: 3 });
        this._locks();
        return '최대 장비 · 잔기 9 · 폭탄 9 · 파워 4 · 슈퍼 3';
      }
      case 'spawnEnemy': {
        const type = choice(payload.type, [...ENEMY_TYPES], '적 종류');
        const count = numeric(payload.count ?? 1, '적 수', 1, 10);
        if (![1, 5, 10].includes(count)) throw new Error('적 수는 1·5·10 중 선택하세요.');
        const side = choice(payload.x ?? 'center', ['left', 'center', 'right'], '소환 위치');
        this._requireActive();
        if (game.enemies.length + count > 200) throw new Error('일반 적을 먼저 정리하세요.');
        game.setPractice();
        const center = { left: 44, center: 112, right: 180 }[side];
        const columns = Math.min(5, count);
        for (let i = 0; i < count; i++) {
          const x = clamp(center + (i % columns - (columns - 1) / 2) * 11, 22, WIDTH - 22);
          const y = count === 1 ? 42 : 26 + Math.floor(i / columns) * 35;
          game.enemy(type, x, y, { fire: 1.4 + i % 3 * 0.15, pattern: 0 });
        }
        return `${type.toUpperCase()} ${count}기 소환`;
      }
      case 'spawnItem': {
        const type = choice(payload.type, [...ITEM_TYPES], '아이템 종류');
        const count = numeric(payload.count ?? 1, '아이템 수', 1, 5);
        if (![1, 3, 5].includes(count)) throw new Error('아이템 수는 1·3·5 중 선택하세요.');
        this._requireActive();
        if (game.items.length + count > 200) throw new Error('아이템을 먼저 정리하세요.');
        game.setPractice();
        for (let i = 0; i < count; i++) game.items.push({
          type,
          x: clamp(game.player.x + (i - (count - 1) / 2) * 18, 10, WIDTH - 10),
          y: clamp(game.player.y - 48, 50, 240),
          age: 0, vx: 0, vy: 18,
        });
        return `${type === 'power' ? '파워' : type === 'bomb' ? '폭탄' : '금괴'} ${count}개 소환`;
      }
      case 'spawnPattern': {
        const pattern = choice(payload.pattern, ['fan', 'ring', 'aimed', 'laser'], '탄막 패턴');
        this._requireActive();
        if (game.bombTime > 0) throw new Error('폭탄 효과를 지운 후 탄막을 소환하세요.');
        const needed = { fan: 11, ring: 24, aimed: 9, laser: 0 }[pattern];
        if (game.bullets.length + needed > 520 || game.effects.length >= 200) throw new Error('적탄·효과를 먼저 정리하세요.');
        game.setPractice();
        const speed = 76 * game.difficultyFactor;
        if (pattern === 'fan') game.fan(112, 62, Math.PI / 2, 11, 0.14, speed, 1);
        else if (pattern === 'ring') {
          for (let i = 0; i < 24; i++) game.bullet(112, 112, Math.PI * 2 * i / 24, speed * 0.8, i % 2, 2);
        } else if (pattern === 'aimed') {
          for (const x of [46, 112, 178]) game.fan(x, 62, Math.atan2(game.player.y - 62, game.player.x - x), 3, 0.12, speed, 0);
        } else game.effects.push({ type: 'laser', x: clamp(game.player.x, 20, 204), y: 50, w: 10, age: 0, ttl: 2, total: 2, level: 1, tick: 0 });
        return `${{ fan: '부채꼴', ring: '원형', aimed: '조준', laser: '예고 레이저' }[pattern]} 패턴 소환`;
      }
      case 'clearBullets': {
        this._requireActive(); game.setPractice();
        game.bullets = [];
        game.effects = game.effects.filter(effect => effect.type !== 'laser');
        return '적탄과 적 레이저를 제거했습니다.';
      }
      case 'clearEnemies': {
        this._requireActive(); game.setPractice(); game.enemies = [];
        return '일반 적을 제거했습니다. 보스는 유지합니다.';
      }
      case 'clearItems': {
        this._requireActive(); game.setPractice(); game.items = [];
        return '아이템을 제거했습니다.';
      }
      case 'clearEffects': {
        this._requireActive(); game.setPractice();
        game.effects = []; game.particles = []; game.texts = []; game.impacts = [];
        game.flash = 0; game.shake = 0; game.bombTime = 0; game.supports = []; game.supportState = null; game.player.bombFlip = 0;
        return '공격 효과·파티클·화면 흔들림을 제거했습니다.';
      }
      case 'resetCheats': {
        for (const key of CHEATS) game.settings[key] = false;
        game.settings.speed = 1;
        return '치트와 정지 옵션을 해제했습니다. 연습 기록 표시는 유지합니다.';
      }
      case 'checkpointSave': {
        this._requireActive();
        this.checkpoint = { schemaVersion: 1, savedAt: new Date().toISOString(), state: this._capture() };
        return `체크포인트 저장 · STAGE ${game.stageIndex + 1} · 프레임 ${game.frame}`;
      }
      case 'checkpointLoad': {
        if (!this.checkpoint?.state) throw new Error('저장된 체크포인트가 없습니다.');
        const state = serializable(this.checkpoint.state);
        if (!state || !ACTIVE.has(state.mode) || !state.player || !Number.isInteger(state.stageIndex) || state.stageIndex < 0 || state.stageIndex >= STAGES.length) {
          throw new Error('체크포인트 상태를 확인하세요.');
        }
        const best = game.best;
        game.audio?.setPaused(true);
        // Remove simulation fields created after the checkpoint (e.g. clearBonus).
        for (const [key, value] of Object.entries(game)) {
          if (!EXCLUDED.has(key) && key !== 'best' && !Object.hasOwn(state, key) && serializable(value) !== undefined) delete game[key];
        }
        for (const [key, value] of Object.entries(state)) {
          if (!EXCLUDED.has(key) && !UNSAFE_KEYS.has(key) && key !== 'best') game[key] = value;
        }
        game.best = best;
        game.previousMode = state.mode === 'clear' || (state.mode === 'paused' && state.previousMode === 'clear') ? 'clear' : 'playing';
        game.mode = 'paused';
        game.practice = true;
        this._clearInput();
        this._locks();
        game.audio?.setIntensity(game.stageIndex, Boolean(game.boss));
        game.emit('stage', { index: game.stageIndex, name: game.stage.ko, restored: true });
        game.emit('practice');
        game.emit('pause');
        return `체크포인트 복원 · 프레임 ${game.frame} · 일시정지`;
      }
      default:
        throw new Error('지원하지 않는 개발 작업입니다.');
    }
  }

  report({ includeState = true, includeCheckpoint = false } = {}) {
    const game = this.game;
    const report = {
      schemaVersion: 1,
      game: 'strikers-1945-ii',
      snapshot: serializable(typeof game.snapshot === 'function' ? game.snapshot() : {
        mode: game.mode, previousMode: game.previousMode, plane: game.selected,
        difficulty: game.difficulty, stage: game.stageIndex + 1, frame: game.frame,
        initialSeed: game.initialSeed, randomState: game.seed >>> 0,
        score: game.score, practice: game.practice, seconds: game.totalTime,
        player: game.player, boss: game.boss,
      }),
      settings: serializable(game.settings),
      history: serializable(this.history),
      checkpointAvailable: Boolean(this.checkpoint),
    };
    if (includeState) report.state = this._capture();
    if (includeCheckpoint && this.checkpoint) report.checkpoint = serializable(this.checkpoint);
    return report;
  }
}
