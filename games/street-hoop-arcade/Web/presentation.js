import { MOTION_HZ } from './motion.js';

/**
 * Presentation clocks belong to the simulation, not requestAnimationFrame.
 * Score timing follows the recorded f333–374 / f574–617 sequences. Durations,
 * net recovery and unrecorded super variants are calibration, not ROM tables.
 */
export const FX_SCENARIOS = Object.freeze([
  { id:'two-point', label:'2점 득점', motion:'shoot', duration:4.2 },
  { id:'three-point', label:'3점 득점', motion:'shoot', duration:4.5 },
  { id:'dunk', label:'덩크 / 림 / 임팩트', motion:'dunk', duration:3.8 },
  { id:'super-shot', label:'슈퍼 3점', motion:'super-shot', duration:4.8 },
  { id:'super-dunk', label:'슈퍼 덩크', motion:'super-dunk', duration:4.3 },
  { id:'rim-miss', label:'림 맞고 리바운드', motion:'shoot', duration:3.7 },
  { id:'gauge-full', label:'슈퍼 게이지 충전', motion:'shoot', duration:4.5 },
]);

const labels = { score:'득점 표시', net:'골망', impact:'덩크 임팩트', super:'슈퍼 발동', gauge:'게이지 충전' };
export function createPresentation() { return { ticks:0, sequence:0, cues:[] }; }

export function clearPresentation(state) {
  state.presentation = createPresentation();
  state.impactFlash = 0;
}

export function cancelPresentation(state,types){
  const selected=new Set(Array.isArray(types)?types:[types]);
  if(state.presentation)state.presentation.cues=state.presentation.cues.filter(c=>!selected.has(c.type));
  syncFlash(state);
}

export function cuePresentation(state, type, payload = {}) {
  const p = state.presentation || (state.presentation = createPresentation());
  const defaults = { score:84, net:26, impact:8, super:48, gauge:28 };
  // A new contact replaces the same basket's old recovery; a new score replaces
  // its old scoreboard. There is no cross-possession accumulation of trails.
  p.cues = p.cues.filter(c => c.type !== type || (type === 'net' && c.team !== payload.team));
  const cue = { id:++p.sequence, type, ticks:0, totalTicks:defaults[type] || 24, ...payload };
  p.cues.push(cue);
  syncFlash(state);
  return cue;
}

function phase(cue) {
  const tick = Math.floor(cue.ticks);
  if (cue.type === 'score') return tick < 7 ? 'previous' : tick < 74 ? 'updated' : 'return';
  if (cue.type === 'impact') return tick < (cue.delayTicks || 0) ? 'delay' : 'flash';
  if (cue.type === 'net' && cue.kind === 'dunk') return tick < 4 ? 'contact' : tick < 27 ? 'folded' : tick < 35 ? 'recover' : 'settle';
  if (cue.type === 'net') return tick < 5 ? 'contact' : tick < 13 ? 'stretch' : tick < 20 ? 'swing' : 'recover';
  if (cue.type === 'gauge') return tick < 12 ? 'charged' : 'ready';
  return tick < 8 ? 'release' : 'flight';
}

function syncFlash(state) {
  const cue = state.presentation?.cues.find(c => c.type === 'impact');
  state.impactFlash = cue && cue.ticks >= (cue.delayTicks || 0)
    ? Math.max(0, cue.totalTicks - cue.ticks) / MOTION_HZ : 0;
}

export function advancePresentation(state, dt) {
  const p = state.presentation || (state.presentation = createPresentation());
  const delta = Math.max(0, Number(dt) || 0) * MOTION_HZ;
  const tidy=value=>Math.abs(value-Math.round(value))<1e-9?Math.round(value):value;
  p.ticks = tidy(p.ticks+delta);
  for (const cue of p.cues) cue.ticks = tidy(cue.ticks+delta);
  p.cues = p.cues.filter(c => c.ticks < c.totalTicks);
  syncFlash(state);
}

export function inspectFX(state) {
  const p = state.presentation || { ticks:0, cues:[] };
  const active = p.cues.map(c => ({ ...c, label:labels[c.type] || c.type, tick:Math.floor(c.ticks), phase:phase(c) }));
  const score = active.find(c => c.type === 'score') || null;
  if (score) score.display = [...(score.tick < 7 ? score.before : score.after)];
  const r = state.rehearsal;
  return {
    tick:Math.floor(p.ticks), tickHz:MOTION_HZ, active, score,
    net:active.find(c => c.type === 'net') || null,
    flash:active.find(c => c.type === 'impact') || null,
    rehearsal:r?.effectId ? { name:r.effectId, active:r.active, done:r.done, loop:r.loop,
      elapsed:r.elapsed, duration:r.duration, cycle:r.cycle } : null,
  };
}
