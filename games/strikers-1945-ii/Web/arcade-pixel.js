// Native-grid drawing shared by projectiles and support aircraft. Rotations are
// sampled into cached, nearest-pixel poses so Canvas cannot soften their edges.
const TAU = Math.PI * 2;
const sourceCache = new Map(), poseCache = new Map();
function remember(cache, key, value, limit) {
  if (cache.size >= limit) cache.delete(cache.keys().next().value);
  cache.set(key, value); return value;
}

export function pixelLine(c, color, x0, y0, x1, y1, width = 1) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  width = Math.max(1, Math.round(width)); const half = Math.floor(width / 2);
  const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
  let error = dx + dy; c.fillStyle = color;
  for (;;) {
    c.fillRect(x0 - half, y0 - half, width, width);
    if (x0 === x1 && y0 === y1) break;
    const e = error * 2;
    if (e >= dy) { error += dy; x0 += sx; }
    if (e <= dx) { error += dx; y0 += sy; }
  }
}

export function pixelPolygon(c, color, points) {
  c.fillStyle = color;
  const top = Math.ceil(Math.min(...points.map(p => p[1]))), bottom = Math.floor(Math.max(...points.map(p => p[1])));
  for (let y = top; y <= bottom; y++) {
    const crossings = [];
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [ax, ay] = points[j], [bx, by] = points[i];
      if ((ay <= y && by > y) || (by <= y && ay > y)) crossings.push(ax + (y - ay) * (bx - ax) / (by - ay));
    }
    crossings.sort((a, b) => a - b);
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const x = Math.ceil(crossings[i]), right = Math.floor(crossings[i + 1]);
      if (right >= x) c.fillRect(x, y, right - x + 1, 1);
    }
  }
}

export function drawPixelSprite(c, key, paint, x, y, angle = 0, { size = 64, steps = 32 } = {}) {
  const pose = ((Math.round(angle / TAU * steps) % steps) + steps) % steps;
  if (typeof document === 'undefined') {
    // Engine tests use a command-only context without a browser canvas.
    c.save(); c.translate(Math.round(x), Math.round(y)); c.rotate(pose / steps * TAU); paint(c); c.restore(); return;
  }
  const baseKey = `${key}:${size}`, poseKey = `${baseKey}:${steps}:${pose}`;
  let sprite = poseCache.get(poseKey);
  if (!sprite) {
    let source = sourceCache.get(baseKey);
    if (!source) {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d'); ctx.imageSmoothingEnabled = false;
      ctx.translate(size / 2, size / 2); paint(ctx);
      source = remember(sourceCache, baseKey, { canvas, pixels: ctx.getImageData(0, 0, size, size) }, 96);
    }
    if (pose === 0) sprite = source.canvas;
    else {
      sprite = document.createElement('canvas'); sprite.width = sprite.height = size;
      const ctx = sprite.getContext('2d'), output = ctx.createImageData(size, size), input = source.pixels.data;
      const a = pose / steps * TAU, cs = Math.cos(a), sn = Math.sin(a), center = size / 2;
      for (let yy = 0; yy < size; yy++) for (let xx = 0; xx < size; xx++) {
        const dx = xx - center, dy = yy - center;
        const sx = Math.round(dx * cs + dy * sn + center), sy = Math.round(-dx * sn + dy * cs + center);
        if (sx < 0 || sx >= size || sy < 0 || sy >= size) continue;
        const from = (sy * size + sx) * 4, to = (yy * size + xx) * 4;
        output.data[to] = input[from]; output.data[to + 1] = input[from + 1];
        output.data[to + 2] = input[from + 2]; output.data[to + 3] = input[from + 3];
      }
      ctx.putImageData(output, 0, 0);
    }
    remember(poseCache, poseKey, sprite, 768);
  }
  c.drawImage(sprite, Math.round(x) - size / 2, Math.round(y) - size / 2);
}
