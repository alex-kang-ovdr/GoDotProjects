// Lossless source DEF layers, played at 60 ticks/s in the native 320x224 canvas.
// This intentionally implements the controller subset in the reviewed stages.
const ROOT = new URL('./assets/stages/', import.meta.url);
const TAU = Math.PI * 2;
const tickValue = value => Math.max(0, Math.floor(Number(value) || 0));

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Stage atlas failed: ${file}`));
    image.src = new URL(file, ROOT).href;
  });
}

export function sampleStageAction(action, elapsed) {
  if (!action?.frames?.length) return null;
  const frames = action.frames;
  let time = tickValue(elapsed);
  const duration = action.duration ?? frames.reduce((sum, frame) => sum + Math.max(0, frame.t), 0);
  const loop = Math.max(0, Math.min(frames.length - 1, action.loop || 0));
  const prefix = frames.slice(0, loop).reduce((sum, frame) => sum + Math.max(0, frame.t), 0);
  if (duration > 0 && time >= duration && !frames.some(frame => frame.t < 0)) time = prefix + (time - prefix) % Math.max(1, duration - prefix);
  for (const frame of frames) {
    if (frame.t < 0 || time < frame.t) return frame;
    time -= Math.max(0, frame.t);
  }
  return frames.at(-1);
}

function sineState(values = [0, 0, 0]) {
  const [amplitude = 0, period = 0, phase = 0] = values;
  return {amplitude, period, time: period > 0 ? ((phase / 360 % 1 + 1) % 1) * period : 0, offset: 0};
}

function createRuntime(stage) {
  return {tick: -1, layers: stage.layers.map(layer => ({
    x: 0, y: 0, vx: layer.velocity[0], vy: layer.velocity[1],
    action: layer.action, actionStart: 0, visible: true, enabled: true,
    sinX: sineState(layer.sinX), sinY: sineState(layer.sinY)
  }))};
}

function applyController(controller, stage, runtime, tick) {
  for (let index = 0; index < stage.layers.length; index++) {
    if (controller.ids && !controller.ids.includes(stage.layers[index].id)) continue;
    const layer = runtime.layers[index], type = controller.type, value = controller.value || [];
    if (type === 'anim') { layer.action = value[0]; layer.actionStart = tick; }
    else if (type === 'visible') layer.visible = Boolean(value[0]);
    else if (type === 'enabled' || type === 'enable') layer.enabled = Boolean(value[0]);
    else if (type === 'sinx' || type === 'siny') layer[type === 'sinx' ? 'sinX' : 'sinY'] = sineState(value);
    else for (const axis of ['x', 'y']) {
      if (controller[axis] === undefined) continue;
      if (type === 'posset') layer[axis] = controller[axis];
      else if (type === 'posadd') layer[axis] += controller[axis];
      else if (type === 'velset') layer[`v${axis}`] = controller[axis];
      else if (type === 'veladd') layer[`v${axis}`] += controller[axis];
    }
  }
}

function advance(stage, runtime, target) {
  if (!stage.controllers.length && stage.layers.every(layer => !layer.velocity.some(Boolean) && !layer.sinX[0] && !layer.sinY[0])) {
    runtime.tick = target;
    return;
  }
  for (let tick = runtime.tick + 1; tick <= target; tick++) {
    for (const group of stage.controllers) {
      const groupTime = group.loop > 0 ? tick % group.loop : tick;
      for (const controller of group.items) {
        const [begin, end, loop] = controller.time;
        const time = loop > 0 ? groupTime % loop : groupTime;
        if (time >= begin && time <= end) applyController(controller, stage, runtime, tick);
      }
    }
    for (const layer of runtime.layers) {
      if (!layer.enabled) continue;
      layer.x += layer.vx;
      layer.y += layer.vy;
      for (const sine of [layer.sinX, layer.sinY]) {
        sine.offset = sine.period > 0 ? sine.amplitude * Math.sin(TAU * sine.time / sine.period) : 0;
        if (sine.period > 0) sine.time = (sine.time + 1) % sine.period;
      }
    }
  }
  runtime.tick = target;
}

function tileOffsets(origin, size, spacing, count, limit) {
  if (!count || spacing <= 0) return [0];
  if (count > 1) return Array.from({length: count}, (_, index) => index * spacing);
  const first = Math.floor((-origin - size) / spacing) + 1;
  const last = Math.ceil((limit - origin) / spacing) - 1;
  return Array.from({length: Math.max(0, last - first + 1)}, (_, index) => (first + index) * spacing);
}

export class StageBank {
  constructor() {
    this.stages = {};
    this.pages = new Map();
    this.runtime = new Map();
    this.loaded = false;
    this.ready = this.load();
  }

  async load() {
    const response = await fetch(new URL('stages.json', ROOT));
    if (!response.ok) throw new Error(`Stage definitions failed: ${response.status}`);
    const manifest = await response.json();
    this.stages = manifest.stages;
    this.ground = manifest.nativeGround;
    await Promise.all(Object.entries(this.stages).map(async ([id, stage]) => {
      this.pages.set(id, await Promise.all(stage.atlases.map(loadImage)));
    }));
    this.loaded = true;
    return this;
  }

  draw(ctx, id, tick, {foreground = false, cameraX = 0, cameraY = 0} = {}) {
    const stage = this.stages[id], pages = this.pages.get(id);
    if (!this.loaded || !stage || !pages) return false;
    const time = tickValue(tick);
    let runtime = this.runtime.get(id);
    if (!runtime || time < runtime.tick) { runtime = createRuntime(stage); this.runtime.set(id, runtime); }
    if (time > runtime.tick) advance(stage, runtime, time);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    if (!foreground) { ctx.fillStyle = stage.clear; ctx.fillRect(0, 0, 320, 224); }
    const baseline = this.ground - stage.sourceGround;
    for (let index = 0; index < stage.layers.length; index++) {
      const definition = stage.layers[index], state = runtime.layers[index];
      if (Boolean(definition.layerno) !== Boolean(foreground) || !state.visible || !state.enabled || definition.type === 'dummy') continue;
      const frame = definition.type === 'anim' ? sampleStageAction(stage.actions[String(state.action)], time - state.actionStart) : {sprite: definition.sprite, x: 0, y: 0};
      const sprite = frame && stage.sprites[frame.sprite];
      if (!sprite || sprite.blank) continue;
      const atlas = pages[sprite.page];
      const x = 160 + definition.start[0] + state.x + state.sinX.offset - cameraX * definition.delta[0] + (frame.x || 0);
      const y = baseline + definition.start[1] + state.y + state.sinY.offset - cameraY * definition.delta[1] + (frame.y || 0);
      const flipX = frame.flip?.includes('H') ? -1 : 1, flipY = frame.flip?.includes('V') ? -1 : 1;
      const left = Math.round(x) - (flipX < 0 ? sprite.w - sprite.ax : sprite.ax);
      const top = Math.round(y) - (flipY < 0 ? sprite.h - sprite.ay : sprite.ay);
      const spacingX = definition.tilespacing[0] + (definition.type === 'normal' ? sprite.sourceW : 0);
      const spacingY = definition.tilespacing[1] + (definition.type === 'normal' ? sprite.sourceH : 0);
      const xs = tileOffsets(left, sprite.w, spacingX, definition.tile[0], 320);
      const ys = tileOffsets(top, sprite.h, spacingY, definition.tile[1], 224);
      ctx.save();
      if (definition.window) {
        const [x1, y1, x2, y2] = definition.window, delta = definition.windowdelta;
        ctx.beginPath();ctx.rect(Math.round(x1 - cameraX * delta[0]), Math.round(baseline + y1 - cameraY * delta[1]), x2 - x1 + 1, y2 - y1 + 1);ctx.clip();
      }
      for (const dx of xs) for (const dy of ys) {
        const drawX = Math.round(x + dx), drawY = Math.round(y + dy);
        if (left + dx >= 320 || top + dy >= 224 || left + dx + sprite.w <= 0 || top + dy + sprite.h <= 0) continue;
        ctx.save();ctx.translate(drawX, drawY);ctx.scale(flipX, flipY);
        ctx.drawImage(atlas, sprite.x, sprite.y, sprite.w, sprite.h, -sprite.ax, -sprite.ay, sprite.w, sprite.h);ctx.restore();
      }
      ctx.restore();
    }
    ctx.restore();
    return true;
  }
}
