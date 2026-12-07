import { HUD_DATA } from './assets/native-hud-data.js';
import { inspectFX } from './presentation.js';
import { drawLargeScore, drawGaugeBurst } from './native-fx.js';

/** Native screenshot glyphs. Provenance/limitations: assets/native-hud-sources.json. */
const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
const names = { KOR: 'KOREA', USA: 'U.S.A', JPN: 'JAPAN', CHN: 'CHINA', TWN: 'TAIWAN', FRA: 'FRANCE', GER: 'GERMANY', ITA: 'ITALY', ESP: 'SPAIN', ENG: 'ENGLAND' };
const cache = new Map();

function surface(sprite, palette = sprite.p) {
  if (!sprite) return null;
  const key = sprite.d + palette.join(',');
  if (cache.has(key)) return cache.get(key);
  const canvas = typeof OffscreenCanvas !== 'undefined'
    ? new OffscreenCanvas(sprite.w, sprite.h)
    : document.createElement('canvas');
  canvas.width = sprite.w; canvas.height = sprite.h;
  const context = canvas.getContext('2d');
  for (let i = 0; i < sprite.d.length; i++) {
    const color = palette[alphabet.indexOf(sprite.d[i])];
    if (!color) continue;
    context.fillStyle = color;
    context.fillRect(i % sprite.w, Math.floor(i / sprite.w), 1, 1);
  }
  cache.set(key, canvas);
  return canvas;
}

function draw(ctx, sprite, x, y, scale = 1, palette) {
  const image = surface(sprite, palette);
  if (!image) return;
  ctx.drawImage(image, Math.round(x), Math.round(y), sprite.w * scale, sprite.h * scale);
}

function country(ctx, text, x, side) {
  const palette = side === 0 ? HUD_DATA.red : HUD_DATA.blue;
  for (const char of text) {
    const sprite = HUD_DATA.country[char];
    draw(ctx, sprite, x, 0, 1, palette);
    x += char === '.' ? 8 : 16;
  }
}

function score(ctx, value, x) {
  const text = String(Math.max(0, Math.min(99, Math.floor(value || 0)))).padStart(2, '0');
  [...text].forEach((char, i) => draw(ctx, HUD_DATA.score[char], x + i * 8, 0));
}

function timerText(time) {
  const t = Math.max(0, Number(time) || 0);
  if (t < 60) return (Math.floor(t * 10) / 10).toFixed(1).padStart(4, '0');
  return Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
}

function timer(ctx, time) {
  const text = timerText(time);
  const scale = time > 0 && time < 10 ? 2 : 1;
  const width = text.length * 8;
  const x = 160 - (width + 8) * scale / 2;
  const y = scale === 2 ? 168 : 188;
  ctx.fillStyle = '#000'; ctx.fillRect(x - 1, y, (width + 8) * scale + 2, 25 * scale);
  ctx.fillStyle = '#fff'; ctx.fillRect(x, y + scale, (width + 8) * scale, 23 * scale);
  ctx.fillStyle = '#000'; ctx.fillRect(x + scale, y + scale * 2, (width + 6) * scale, 21 * scale);
  [...text].forEach((char, i) => draw(ctx, HUD_DATA.timer[char], x + (4 + i * 8) * scale, y + 4 * scale, scale));
}

function gauge(ctx, value, side) {
  if(Number(value)>=4)drawGaugeBurst(ctx,side);
  draw(ctx, HUD_DATA.extras[side ? 'gaugeRight' : 'gaugeLeft'], side ? 204 : 24, 198);
  const width = Math.max(0, Math.min(48, Math.round((Number(value) || 0) * 12)));
  if (!width) return;
  const fill = surface(HUD_DATA.extras.fill);
  if (side) ctx.drawImage(fill, 48 - width, 0, width, 7, 256 - width, 201, width, 7);
  else ctx.drawImage(fill, 0, 0, width, 7, 64, 201, width, 7);
}

export class NativeHUD {
  constructor() { this.ready = true; }

  render(ctx, state, options = {}) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    const left = names[state.teams?.[0]] || 'KOREA';
    const right = names[state.teams?.[1]] || 'U.S.A';
    const leftWidth = [...left].reduce((sum, c) => sum + (c === '.' ? 8 : 16), 0);
    country(ctx, left, 128 - leftWidth, 0);
    country(ctx, right, 192, 1);
    const fx=inspectFX(state);
    if(!fx.score){
      score(ctx, state.scores?.[0], 136);
      draw(ctx, HUD_DATA.score['-'], 152, 0);
      score(ctx, state.scores?.[1], 168);
    }else drawLargeScore(ctx,fx.score);
    if (options.insertCoin !== false && Math.floor((state.elapsed || 0) * 1.5) % 3 !== 2) {
      draw(ctx, HUD_DATA.extras.insertCoin, 216, 16);
    }
    gauge(ctx, state.super?.[0], 0);
    gauge(ctx, state.super?.[1], 1);
    timer(ctx, Number.isFinite(options.clock) ? options.clock : state.time);
    if (options.footer !== false) {
      const footer = surface(HUD_DATA.extras.footer);
      ctx.drawImage(footer, 0, 0, 48, 8, 128, 216, 48, 8);
      const level = ({ easy: 2, normal: 4, hard: 8, expert: 8 })[options.difficulty]
        || ([2, 4, 8].includes(options.difficulty) ? options.difficulty : 4);
      draw(ctx, HUD_DATA.extras['level' + level], 176, 216);
      draw(ctx, HUD_DATA.extras.credit, 216, 216);
    }
    ctx.restore();
    return true;
  }
}

/** Marker tip is at (x, y), so callers can place it just above a player's head. */
export function drawPlayerIndicator(ctx, x, y) {
  draw(ctx, HUD_DATA.extras.player, x - 8, y - 16);
}

/** Native 12×13 ball, centered on the supplied world projection. */
export function drawBall(ctx, x, y, scale = 1) {
  draw(ctx, HUD_DATA.extras.ball, x - 6 * scale, y - 6.5 * scale, scale);
}

export const NATIVE_HUD_PROVENANCE = 'assets/native-hud-sources.json';
