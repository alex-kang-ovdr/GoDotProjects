import { drawExplosion, drawPlasma, drawSecondaryShot } from './arcade-fx.js';
import { drawPixelSprite, pixelLine, pixelPolygon } from './arcade-pixel.js';

// Reconstructed weapon behaviours. Timing, damage and speeds are authored tuning,
// not ROM measurements. The original manual establishes meter-based tiers,
// hit-based charging, held-shot release and the six weapon families.
export const CHARGE_READY = 21 / 60;
const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const actors = game => game.boss ? [...game.enemies, game.boss] : game.enemies;
const findActor = (game, uid) => actors(game).find(e => !e.dead && e.uid === uid);
export const chargeLevel = game => clamp(Math.floor(game.player.gauge + 1e-8), 0, 3);

export function beginCharge(game, source = 'manual') {
  if (game.mode !== 'playing' || game.superCooldown > 0) return false;
  if (game.charging) {
    if (source === 'manual') game.chargeSource = 'manual';
    return true;
  }
  game.charging = true; game.chargeTime = 0; game.chargeSource = source;
  game.chargeSignaled = false;
  return true;
}

export function cancelCharge(game) {
  game.charging = false; game.chargeTime = 0; game.chargeSource = null;
  game.chargeSignaled = false; game.shotWasHeld = false; game.shotBurst = 0;
}

export function releaseCharge(game) {
  if (!game.charging) return false;
  const ready = game.chargeTime + 1e-8 >= CHARGE_READY;
  game.charging = false; game.chargeTime = 0; game.chargeSource = null;
  game.chargeSignaled = false;
  if (!ready) return false;
  game.shotBurst = 0;
  return game.superShot(chargeLevel(game));
}

export function movementFactor(game) {
  const beam = game.effects.find(e => e.type === 'beam' && e.ttl > 0);
  return beam ? [1, .82, .68, .48][beam.level] : 1;
}

export function firePlayer(game, dt) {
  const p = game.player, pl = game.plane, held = !!game.input.shoot;
  if (held && !game.shotWasHeld && !game.charging) {
    beginCharge(game, 'shot'); game.shotBurst = 3; game.fireTimer = 0;
  }
  if (!held && game.shotWasHeld && game.chargeSource === 'shot') releaseCharge(game);
  game.shotWasHeld = held;
  if (game.charging) {
    game.chargeTime = Math.min(4, game.chargeTime + dt);
    if (game.chargeTime + 1e-8 >= CHARGE_READY && chargeLevel(game) && !game.chargeSignaled) {
      game.chargeSignaled = true; game.audio.play('charge');
    }
  }
  game.fireTimer -= dt; game.subTimer -= dt;
  const burst = game.shotBurst > 0 && game.chargeSource !== 'manual';
  const firing = burst || (!game.charging && !held && (game.settings.autoFire || game.input.rapid));
  if (!firing) return;
  if (game.fireTimer <= 1e-8) {
    game.fireTimer += .1;
    if (game.fireTimer < 0) game.fireTimer = .1;
    const count = [2, 3, 4, 5, 6][p.power];
    const damage = { p38: 1.75, f5u: 1.25, ta152: 1.9, ki84: 1.7, j7w: 1.8, mosquito: 2.2 }[pl.id];
    for (let i = 0; i < count; i++) {
      const side = i - (count - 1) / 2;
      const angle = -Math.PI / 2 + side * pl.spread;
      game.shot(p.x + side * 3.5, p.y - 12, Math.cos(angle) * 315, Math.sin(angle) * 315, damage, 'main');
    }
    if (burst) game.shotBurst--;
    game.fired++; game.audio.play('shoot', ['p38','f5u','ta152','ki84','j7w','mosquito'].indexOf(pl.id));
  }
  if (p.power === 0 || game.subTimer > 0) return;
  const active = game.shots.filter(s => s.weapon === pl.id && !s.special && s.ttl > 0).length;
  const pairs = p.power >= 3 ? 4 : 2;
  if (pl.id === 'p38') {
    if (active) return;
    for (let i = 0; i < pairs; i++) {
      const side = i % 2 ? 1 : -1;
      game.shot(p.x + side * (10 + Math.floor(i / 2) * 3), p.y - 6, side * 70, -155, 6.5, 'missile',
        { weapon: pl.id, homing: true, turn: 3.8, speed: 195, ttl: 2.8 });
    }
    game.subTimer = .18;
  } else if (pl.id === 'f5u') {
    if (active >= pairs * 2) return;
    for (const side of [-1, 1]) game.shot(p.x + side * 11, p.y - 7, side * 105, -295, 4 + p.power * .55, 'laser',
      { weapon: pl.id, homing: true, turn: 7.4, speed: 335, trail: [], ttl: 1.7 });
    game.subTimer = .2;
  } else if (pl.id === 'ta152') {
    if (active) return;
    const count = p.power >= 3 ? 2 : 1;
    for (let i = 0; i < count; i++) game.shot(p.x + (i - (count - 1) / 2) * 18, p.y - 9, 0, -145, 13 + p.power, 'rocket',
      { weapon: pl.id, acceleration: 230, maxSpeed: 365, blast: 10, r: 4, ttl: 3 });
    game.subTimer = .16;
  } else if (pl.id === 'ki84') {
    const count = p.power;
    if (active >= count) return;
    for (let i = active; i < count; i++) game.shot(p.x + (i - (count - 1) / 2) * 11, p.y - 5, 0, -175, 1.7, 'option',
      { weapon: pl.id, slot: i, attackTimer: .1, speed: 195, ttl: 3.6, targetId: null, latched: false, r: 3 });
    game.subTimer = .25;
  } else if (pl.id === 'j7w') {
    if (active >= pairs) return;
    for (const side of [-1, 1]) game.shot(p.x + side * 10, p.y - 5, side * 30, -190, 4, 'missile',
      { weapon: pl.id, homing: true, turn: 4.6, speed: 225, sticky: true, ttl: 2.5, tick: 0 });
    game.subTimer = .3;
  } else {
    const cap = 2 + p.power * 2;
    if (active >= cap) return;
    for (const side of [-1, 1]) game.shot(p.x + side * 10, p.y - 5, 0, -265, 6.5, 'rocket',
      { weapon: pl.id, acceleration: 100, maxSpeed: 365, blast: 7, ttl: 2 });
    game.subTimer = .12;
  }
  game.audio.play('sub');
}

export function createSuper(game, level) {
  const p = game.player;
  const type = { p38: 'missileStorm', f5u: 'beam', ta152: 'mine', ki84: 'squadron', j7w: 'blade', mosquito: 'napalm' }[game.selected];
  const durations = { missileStorm: .6, beam: [.0, 1.1, 1.7, 2.3][level], mine: 1.8 + level * .55,
    squadron: 1.3 + level * .7, blade: 1.45, napalm: 2.5 + level * .35 };
  const e = { type, x: p.x, y: p.y - 20, age: 0, ttl: durations[type], total: durations[type], level, tick: 0 };
  if (type === 'missileStorm') {
    const count = level === 3 ? 1 : 2;
    for (let i = 0; i < count; i++) game.shot(p.x + (i - (count - 1) / 2) * 23, p.y - 13, 0, -155,
      [0, 65, 110, 280][level], 'missile', { special: true, superMissile: level, acceleration: 190,
        maxSpeed: 285, blast: [0, 26, 34, 52][level], r: level === 3 ? 10 : 5, ttl: 3.5 });
  } else if (type === 'mine') {
    e.radius = [0, 23, 32, 48][level];
  } else if (type === 'squadron') {
    const count = [0, 1, 2, 4][level];
    e.posts = Array.from({ length: count }, (_, i) => ({ x:p.x, y:p.y-6, fromX:p.x,fromY:p.y-6,
      targetX:clamp(p.x + (i - (count - 1) / 2) * 22, 13, 211),targetY:p.y-28,tick:i*.025 }));
  } else if (type === 'blade') {
    e.hitIds = []; e.trail = []; e.width = [0, 10, 16, 40][level];
  } else if (type === 'napalm') {
    e.fires = []; e.originX = p.x; e.frontY = p.y - 25;
  }
  game.effects.push(e);
  if (type === 'beam' && level === 3) p.invul = Math.max(p.invul, .08);
  game.subTimer = Math.max(game.subTimer, .3);
}

// Shields are tested before the player's hit check, using the bullet's whole
// travelled segment. The later visual/effect pass must not decide survival.
export function weaponIntercept(game, bullet) {
  for (const e of game.effects) {
    if (e.ttl <= 0) continue;
    if (e.type === 'mine') {
      const radius = e.radius || 25 + e.level * 7;
      if (game.sweptIntersects(bullet.prevX, bullet.prevY, bullet.x, bullet.y, bullet.r,
        { x: e.x, y: e.y, rx: radius, ry: radius })) return true;
    } else if (e.type === 'beam' && e.level === 3 && bullet.y < game.player.y && Math.abs(bullet.x - game.player.x) <= 14 + bullet.r) return true;
  }
  return false;
}

// Constant-speed steering uses a bounded angular change, rather than blending
// velocity vectors (which made old missiles stall on sharp turns).
export function updateWeaponShot(game, s, dt) {
  s.prevX = s.x; s.prevY = s.y;
  if (s.attachedTo != null) {
    const target = findActor(game, s.attachedTo);
    if (!target) { s.ttl = 0; return true; }
    s.x = target.x + s.offsetX; s.y = target.y + s.offsetY;
    s.tick -= dt;
    if (s.tick <= 0) { s.tick += .1; game.damageEnemy(target, 1.8, !!s.special); }
    return true;
  }
  if (s.kind === 'option') {
    let target = s.targetId == null ? null : findActor(game, s.targetId);
    if (!target) { target = game.target(s.x, 330); s.targetId = target?.uid ?? null; s.latched = false; }
    if (target) {
      const tx = target.x + ((s.slot || 0) % 2 ? 1 : -1) * Math.min(12, target.rx * .45);
      const ty = target.y + target.ry * .5;
      const dx = tx - s.x, dy = ty - s.y, dist = Math.hypot(dx, dy);
      if (dist <= 5 || s.latched) {
        s.latched = true; s.x = tx; s.y = ty; s.vx = 0; s.vy = -1;
        s.attackTimer -= dt;
        if (s.attackTimer <= 0) { s.attackTimer += .12; game.damageEnemy(target, s.damage, !!s.special); game.hits++; }
      } else {
        const step = Math.min(dist, s.speed * dt);
        s.vx = dx / dist * s.speed; s.vy = dy / dist * s.speed;
        s.x += dx / dist * step; s.y += dy / dist * step;
      }
    } else { s.y -= 48 * dt; s.vx = 0; s.vy = -48; }
    return true;
  }
  if (s.homing) {
    let target = s.targetId == null ? null : findActor(game, s.targetId);
    if (!target) { target = game.target(s.x, s.y); s.targetId = target?.uid ?? null; }
    let angle = Math.atan2(s.vy, s.vx);
    if (target) {
      const desired = Math.atan2(target.y - s.y, target.x - s.x);
      const delta = Math.atan2(Math.sin(desired - angle), Math.cos(desired - angle));
      angle += clamp(delta, -s.turn * dt, s.turn * dt);
    }
    const speed = s.speed || Math.hypot(s.vx, s.vy) || 195;
    s.vx = Math.cos(angle) * speed; s.vy = Math.sin(angle) * speed;
  } else if (s.acceleration) {
    const speed = Math.min(s.maxSpeed, Math.hypot(s.vx, s.vy) + s.acceleration * dt);
    const a = Math.atan2(s.vy, s.vx); s.vx = Math.cos(a) * speed; s.vy = Math.sin(a) * speed;
  }
  s.x += s.vx * dt; s.y += s.vy * dt;
  if (s.trail) {
    // Sample by simulation time, not render/tick count, for the same trail at
    // 0.25x and 2x developer playback speeds.
    const before=s.trailClock||0,total=before+dt,interval=1/60;
    for(let t=interval-before;t<=dt+1e-8;t+=interval){
      const f=clamp(t/dt,0,1);s.trail.push({x:s.prevX+(s.x-s.prevX)*f,y:s.prevY+(s.y-s.prevY)*f});
      if(s.trail.length>7)s.trail.shift();
    }
    s.trailClock=total%interval;
  }
  return false;
}

export function hitWeaponShot(game, s, target) {
  game.damageEnemy(target, s.damage, !!s.special); game.hits++;
  if (s.sticky && !target.dead) {
    s.attachedTo = target.uid; s.offsetX = clamp(s.x - target.x, -target.rx, target.rx);
    s.offsetY = clamp(s.y - target.y, -target.ry, target.ry);
    s.vx = 0; s.vy = -1; s.ttl = .7; s.tick = .1;
    return;
  }
  if (s.blast) {
    game.explosion(s.x, s.y, s.blast * .65, s.superMissile > 0);
    for (const e of actors(game)) if (e !== target && !e.dead && Math.hypot(e.x - s.x, e.y - s.y) < s.blast + e.rx * .5)
      game.damageEnemy(e, s.damage * .5, !!s.special);
  }
  s.ttl = 0;
}

export function updateSuperEffect(game, e, dt, targets) {
  if (e.type === 'beam') {
    e.x = game.player.x; e.y = game.player.y - 12;
    const offsets = e.level === 2 ? [-13, 13] : [0], width = e.level === 3 ? 28 : 9;
    e.hitClock=(e.hitClock||0)+dt;const spark=e.hitClock>=.075;if(spark)e.hitClock%=.075;
    for (const offset of offsets) for (const t of targets) if (!t.dead && t.y < e.y && Math.abs(t.x - e.x - offset) < t.rx + width / 2){
      game.damageEnemy(t, dt * [0, 86, 78, 215][e.level], true);
      if(spark)game.impact?.(clamp(e.x+offset,t.x-t.rx,t.x+t.rx),t.y+t.ry,'hit',-Math.PI/2,'#abffff');
    }
    if (e.level === 3) {
      game.player.invul = Math.max(game.player.invul, dt * 1.5);
      game.bullets = game.bullets.filter(b => !(b.y < e.y && Math.abs(b.x - e.x) < width / 2));
    }
  } else if (e.type === 'mine') {
    if (e.age > .6) e.y -= (12 + e.level * 5) * dt;
    const radius = e.radius || 25 + e.level * 7;
    for (const t of targets) if (!t.dead && Math.hypot(t.x - e.x, t.y - e.y) < radius + t.rx * .6)
      game.damageEnemy(t, dt * [0, 62, 94, 135][e.level], true);
    game.bullets = game.bullets.filter(b => Math.hypot(b.x - e.x, b.y - e.y) > radius);
  } else if (e.type === 'squadron') {
    for (const post of e.posts || []) {
      if(post.targetX!==undefined){const t=clamp(e.age/.18,0,1),ease=1-(1-t)**2;post.x=post.fromX+(post.targetX-post.fromX)*ease;post.y=post.fromY+(post.targetY-post.fromY)*ease;}
      post.tick -= dt;
      if (e.age > .18 && post.tick <= 0) {
        post.tick += .07;
        for (const side of [-1, 1]) game.shot(post.x + side * 3, post.y - 7, 0, -360, 4.3, 'laser', { special: true, ttl: 1.2 });
      }
    }
  } else if (e.type === 'blade') {
    e.trail ||= []; e.hitIds ||= [];
    e.trail.push({ x: e.x, y: e.y }); if (e.trail.length > 6) e.trail.shift();
    const oldY = e.y; e.y -= 285 * dt;
    for (const t of targets) if (!t.dead && !e.hitIds.includes(t.uid) && Math.abs(t.x - e.x) < t.rx + e.width / 2 && t.y + t.ry > e.y - 25 && t.y - t.ry < oldY + 7) {
      e.hitIds.push(t.uid); game.damageEnemy(t, [0, 82, 155, 390][e.level], true);
    }
    if (e.y < -55) e.ttl = 0;
  } else if (e.type === 'napalm') {
    e.fires ||= []; e.frontY = (e.frontY ?? e.y) - 76 * dt;
    if (e.tick <= 0 && e.frontY > -15) {
      e.tick += .105;
      const offsets = e.level >= 2 ? [-13, 13] : [0];
      for (const offset of offsets) e.fires.push({ x: (e.originX ?? e.x) + offset, y: e.frontY, age: 0, radius: 13 + e.level * 3 });
    }
    for (const f of e.fires) {
      f.age += dt;
      for (const t of targets) if (!t.dead && Math.hypot(t.x - f.x, t.y - f.y) < f.radius + t.rx * .55)
        game.damageEnemy(t, dt * [0, 27, 31, 44][e.level], true);
    }
    e.fires = e.fires.filter(f => f.age < .52);
  }
}

function drawShusui(c, x, y) {
  drawPixelSprite(c,'shusui',cc=>drawSecondaryShot(cc,{kind:'option'},0),x,y);
}

function drawTypeIIMissile(c, level, frame) {
  const big=level===3,w=big?12:6,nose=big?-33:-20,tail=big?23:14;
  pixelPolygon(c,'#101b3c',[[0,nose-2],[w,nose+13],[w,tail-8],[w+7,tail+3],[w+7,tail+7],[w-2,tail+3],[-w+2,tail+3],[-w-7,tail+7],[-w-7,tail+3],[-w,tail-8],[-w,nose+13]]);
  pixelPolygon(c,'#536e9b',[[0,nose],[w-2,nose+13],[w-2,tail],[-w+2,tail],[-w+2,nose+13]]);
  pixelPolygon(c,'#bacde2',[[0,nose+1],[2,nose+12],[2,tail],[-w+3,tail],[-w+3,nose+12]]);
  pixelPolygon(c,'#ecf4ec',[[-1,nose+5],[0,nose+3],[0,tail-2],[-3,tail-2],[-3,nose+12]]);
  for(const yy of [nose+14,tail-5]){c.fillStyle='#174b8e';c.fillRect(-w+2,yy,w*2-4,3);c.fillStyle='#3ca6eb';c.fillRect(-w+3,yy,w-2,1);}
  pixelLine(c,'#99e1ed',-w-5,tail+3,-w+2,tail-8);pixelLine(c,'#8ca9c9',w+5,tail+3,w-2,tail-8);
  const plume=9+frame%3*3;
  pixelPolygon(c,'#b62c0a',[[-w+3,tail],[w-3,tail],[w-4,tail+plume],[0,tail+plume+8],[-w+4,tail+plume]]);
  pixelPolygon(c,'#ff9616',[[-w+4,tail],[w-4,tail],[0,tail+plume+3]]);
  pixelPolygon(c,'#ffffd0',[[-w+5,tail],[w-5,tail],[0,tail+plume-2]]);
}

export function drawWeaponShot(game, c, s) {
  const frame=game.visualFrame;
  if (s.trail?.length) {
    const trail=[...s.trail,{x:s.x,y:s.y}];
    for(const [color,width] of [['#0739aa',5],['#168eff',3],['#afffff',1]])
      for(let i=1;i<trail.length;i++)pixelLine(c,color,trail[i-1].x,trail[i-1].y,trail[i].x,trail[i].y,width);
  }
  if (s.superMissile) {
    drawPixelSprite(c,`typeII:${s.superMissile}:${frame%3}`,cc=>drawTypeIIMissile(cc,s.superMissile,frame),s.x,s.y,Math.atan2(s.vy,s.vx)+Math.PI/2,{size:128});return true;
  }
  if (s.kind === 'option' && s.latched) {
    drawShusui(c, s.x, s.y);
    if (frame % 6 < 3) { c.fillStyle = '#fff6a1'; c.fillRect(Math.round(s.x)-1,Math.round(s.y)-15,3,8); }
    return true;
  }
  if (s.attachedTo != null) {
    drawExplosion(c, { x: s.x, y: s.y, size: 7, age: (s.age * 2) % .4, total: .4 }); return true;
  }
  return false;
}

export function drawSuperEffect(game, c, e, layer) {
  const frame=game.visualFrame;
  if (e.type === 'beam' && layer === 0) {
    const width = e.level === 3 ? 28 : 9, offsets = e.level === 2 ? [-13, 13] : [0];
    for (const offset of offsets) {
      const x = Math.round(e.x + offset), y = Math.round(e.y);
      for (const [color, scale] of [['#0737a0',1.45],['#179fff',1],['#80efff',.62],['#ffffff',.22]]) {
        c.fillStyle = color; c.fillRect(Math.round(x - width * scale / 2), 0, Math.max(1, Math.round(width * scale)), y);
      }
      for(let yy=0;yy<y;yy+=12){const ty=yy+(frame*2)%12;c.fillStyle='#d1ffff';c.fillRect(Math.round(x-width/2)-2,ty,2,Math.max(0,Math.min(7,y-ty)));}
      pixelPolygon(c,'#1a91ed',[[x-width/2-4,y-7],[x+width/2+4,y-7],[x+width/2,y+4],[x-width/2,y+4]]);
      pixelPolygon(c,'#c4ffff',[[x-width/2,y-4],[x+width/2,y-4],[x+2,y+6],[x-2,y+6]]);
    }
    return true;
  }
  if (e.type === 'mine' && layer === 0) { drawPlasma(c, e); return true; }
  if (e.type === 'squadron' && layer === 1) {
    for (const post of e.posts || []) drawShusui(c, post.x, post.y);
    return true;
  }
  if (e.type === 'blade' && layer === 1) {
    const trail = e.trail || [], width = e.width || 16;
    c.save();
    for (let i = 0; i <= trail.length; i++) {
      const p = trail[i] || e;
      c.globalAlpha = i === trail.length ? 1 : (i + 1) / (trail.length + 1) * .36;
      const x=Math.round(p.x),y=Math.round(p.y);
      const shape=[[x,y-29],[x+width*.18,y-8],[x+width/2,y+7],[x+3,y+3],[x,y+13],[x-3,y+3],[x-width/2,y+7],[x-width*.18,y-8]];
      pixelPolygon(c,i===trail.length?'#4e32ad':'#7653c8',shape);
      if(i===trail.length){
        pixelPolygon(c,'#c3a8ff',[[x,y-27],[x+width*.13,y-6],[x+width*.4,y+4],[x+2,y],[x,y+9],[x-2,y],[x-width*.4,y+4],[x-width*.13,y-6]]);
        pixelPolygon(c,'#ffffff',[[x,y-25],[x+2,y-7],[x+width*.3,y+3],[x,y-2],[x-width*.3,y+3],[x-2,y-7]]);
        pixelLine(c,'#fff7c8',x,y-20,x,y+8);
      }
    }
    c.restore(); return true;
  }
  if (e.type === 'napalm' && layer === 0) {
    for (const f of e.fires || []) drawExplosion(c, { x: f.x, y: f.y, size: f.radius * 1.25, age: f.age, total: .52 });
    return true;
  }
  return false;
}
