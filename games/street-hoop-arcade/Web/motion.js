/**
 * Discrete Street Hoop motion choreography.
 * Controls are documented by the original Data East instruction card/manual.
 * Frame holds below are reconstruction/calibration values, NOT extracted ROM tables.
 * 6 MHz / (384 * 264) is the documented Neo Geo NTSC display cadence.
 */
export const MOTION_HZ = 6000000 / (384 * 264);
export const FEINT_WINDOW_TICKS = 7;
const frame = (pose, hold, phase = pose) => ({ pose, hold, phase });
const clip = (id, label, frames, events = [], loop = false) => Object.freeze({
  id, label, frames, events, loop,
  totalTicks: frames.reduce((sum, f) => sum + f.hold, 0),
  timingSource: 'calibrated reconstruction; original per-frame ROM durations unavailable',
});

export const MOTION_CLIPS = Object.freeze({
  idle: clip('idle', '대기', [frame('idle', 12), frame('idle', 12)], [], true),
  guard: clip('guard', '수비 대기', [frame('guard-a', 8, 'ready'), frame('guard-b', 8, 'ready')], [], true),
  run: clip('run', '달리기', [frame('run-a', 4, 'plant'), frame('run-b', 3, 'stride'), frame('run-c', 4, 'plant'), frame('run-d', 3, 'stride')], [], true),
  dribble: clip('dribble', '드리블', [frame('dribble-high', 6, 'push'), frame('dribble-down', 6, 'drop'), frame('dribble-low', 3, 'bounce'), frame('dribble-up', 6, 'return'), frame('dribble-catch', 7, 'catch')], [{ tick: 12, name: 'bounce' }], true),
  feint: clip('feint', '슛 페인트', [frame('gather', 4, 'raise'), frame('feint', 4, 'fake'), frame('gather-low', 4, 'lower'), frame('idle', 4, 'recover')]),
  shoot: clip('shoot', '점프 슛', [frame('gather-low', 5, 'gather'), frame('gather', 5, 'gather'), frame('shoot-rise', 12, 'rise'), frame('shoot-aim', 11, 'apex'), frame('shoot', 3, 'release'), frame('shoot-follow', 7, 'follow'), frame('shoot-fall', 12, 'fall'), frame('land', 6, 'land'), frame('idle', 5, 'recover')], [{ tick: 10, name: 'takeoff' }, { tick: 33, name: 'release' }, { tick: 55, name: 'land' }]),
  dunk: clip('dunk', '덩크', [frame('gather-low', 6, 'gather'), frame('gather', 6, 'plant'), frame('dunk-rise', 22, 'rise'), frame('dunk-carry', 30, 'carry'), frame('dunk-reach', 6, 'carry'), frame('dunk-rim', 5, 'release'), frame('dunk-hang', 18, 'hang'), frame('dunk-fall', 13, 'fall'), frame('land', 8, 'land'), frame('idle', 6, 'recover')], [{ tick: 12, name: 'takeoff' }, { tick: 70, name: 'release' }, { tick: 106, name: 'land' }]),
  'dunk-fake': clip('dunk-fake', '덩크 페이크', [frame('dunk-fake', 7, 'fake'), frame('dunk-carry', 7, 'carry'), frame('dunk-rim', 4, 'release'), frame('dunk-hang', 6, 'hang'), frame('dunk-fall', 8, 'fall'), frame('land', 6, 'land'), frame('idle', 4, 'recover')], [{ tick: 14, name: 'release' }, { tick: 32, name: 'land' }]),
  'super-shot': clip('super-shot', '슈퍼 3점 슛', [frame('gather-low', 6, 'gather'), frame('gather', 5, 'gather'), frame('super-rise', 13, 'rise'), frame('shoot-aim', 12, 'apex'), frame('shoot', 5, 'release'), frame('shoot-follow', 9, 'follow'), frame('shoot-fall', 12, 'fall'), frame('land', 6, 'land'), frame('idle', 5, 'recover')], [{ tick: 11, name: 'takeoff' }, { tick: 36, name: 'release' }, { tick: 62, name: 'land' }]),
  'super-dunk': clip('super-dunk', '슈퍼 덩크', [frame('gather-low', 7, 'gather'), frame('gather', 7, 'plant'), frame('super-rise', 30, 'rise'), frame('dunk-carry', 38, 'carry'), frame('dunk-reach', 6, 'carry'), frame('dunk-rim', 6, 'release'), frame('dunk-hang', 14, 'hang'), frame('dunk-fall', 22, 'fall'), frame('land', 8, 'land'), frame('idle', 6, 'recover')], [{ tick: 14, name: 'takeoff' }, { tick: 88, name: 'release' }, { tick: 130, name: 'land' }]),
  pass: clip('pass', '패스', [frame('pass-windup', 8, 'windup'), frame('pass-release', 3, 'release'), frame('pass-follow', 4, 'follow'), frame('idle', 5, 'recover')], [{ tick: 8, name: 'release' }]),
  catch: clip('catch', '패스 받기', [frame('catch', 4, 'catch'), frame('gather-low', 3, 'secure'), frame('idle', 3, 'recover')]),
  block: clip('block', '점프 블록', [frame('block-gather', 5, 'gather'), frame('block-rise', 16, 'rise'), frame('block', 14, 'active'), frame('block-fall', 24, 'fall'), frame('land', 6, 'land'), frame('guard-a', 5, 'recover')], [{ tick: 5, name: 'takeoff' }, { tick: 21, name: 'active' }, { tick: 59, name: 'land' }]),
  steal: clip('steal', '스틸', [frame('steal-ready', 4, 'windup'), frame('steal-reach', 5, 'active'), frame('steal-follow', 4, 'follow'), frame('guard-a', 8, 'recover')], [{ tick: 4, name: 'contact' }]),
  rebound: clip('rebound', '리바운드 점프', [frame('block-gather', 3, 'gather'), frame('rebound-rise', 6, 'rise'), frame('rebound-catch', 10, 'active'), frame('rebound-fall', 8, 'fall'), frame('land', 6, 'land'), frame('guard-a', 4, 'recover')], [{ tick: 3, name: 'takeoff' }, { tick: 9, name: 'active' }, { tick: 27, name: 'land' }]),
  stunned: clip('stunned', '공 뺏김', [frame('stunned', 7, 'hit'), frame('stunned', 7, 'recoil'), frame('land', 7, 'recover')]),
  land: clip('land', '착지', [frame('land', 5, 'land'), frame('idle', 5, 'recover')]),
});

export function sampleMotion(name, time = 0) {
  const c = MOTION_CLIPS[name] || MOTION_CLIPS.idle;
  const raw = Math.max(0, Number(time) || 0);
  const tick = c.loop ? Math.floor(raw) % c.totalTicks : Math.min(c.totalTicks - 1, Math.floor(raw));
  let start = 0, index = 0;
  for (; index < c.frames.length - 1; index++) {
    if (tick < start + c.frames[index].hold) break;
    start += c.frames[index].hold;
  }
  const f = c.frames[index];
  return { clip: c.id, label: c.label, phase: f.phase, pose: f.pose, frame: index, frameCount: c.frames.length, tick, totalTicks: c.totalTicks, frameTick: tick - start, holdTicks: f.hold, cycle: Math.floor(raw / c.totalTicks), complete: !c.loop && raw >= c.totalTicks, timingSource: c.timingSource };
}

export function inspectMotion(player, state) {
  if (!player) return null;
  return { ...sampleMotion(player.motionClip || 'idle', player.motionTicks || 0), ...player.motion, playerId: player.id, direction: player.direction ?? (player.facing > 0 ? 2 : 6), facing: player.facing, heldBall: !!player.hasBall, pending: player.pendingAction?.type || null, event: player.motionEvent || '', tickHz: MOTION_HZ };
}

export const MOTION_SCENARIOS = Object.freeze([
  ['idle','대기',1.5],['run','달리기',2.2],['dribble','드리블',2.2],['feint','슛 페인트',1.2],['shoot','점프 슛',2.3],['dunk','덩크',2.5],['dunk-fake','덩크 페이크',2.7],['dunk-pass','덩크 중 패스',2.2],['pass','패스 / 받기',1.8],['block','블록',1.8],['steal','스틸',1.5],['rebound','리바운드',1.8],['rebound-dunk','리바운드 덩크',2.7],['alley-oop','앨리웁',3],['super-shot','슈퍼 3점',2.8],['super-dunk','슈퍼 덩크',3.2],
].map(([id,label,duration]) => ({id,label,duration})));
