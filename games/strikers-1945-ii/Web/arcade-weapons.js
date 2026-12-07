import { drawHeatContact, drawNapalm, drawPlasma, drawMainShot, drawSecondaryShot } from './arcade-fx.js';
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

// The projectile origins follow the aircraft's gun stations. Levels add lanes
// without changing the established fire rate, speed, spread or damage budget.
const gunStations = {
  p38: [[-7,7],[-7,0,7],[-9,-6,6,9],[-10,-6,0,6,10],[-11,-7,-3,3,7,11]],
  f5u: [[-4,4],[-6,0,6],[-8,-3,3,8],[-10,-5,0,5,10],[-11,-7,-3,3,7,11]],
  ta152: [[-3,3],[-6,0,6],[-7,-3,3,7],[-9,-5,0,5,9],[-10,-6,-2,2,6,10]],
  ki84: [[-4,4],[-7,0,7],[-8,-3,3,8],[-10,-5,0,5,10],[-11,-7,-3,3,7,11]],
  j7w: [[-3,3],[-5,0,5],[-6,-2,2,6],[-8,-4,0,4,8],[-9,-5,-2,2,5,9]],
  mosquito: [[-8,8],[-8,0,8],[-10,-6,6,10],[-11,-6,0,6,11],[-12,-8,-3,3,8,12]],
};

// Integer sample counts avoid `% interval` leaving a remainder almost equal
// to one interval: that used to append the same position twice on the next tick.
function sampleTrail(owner, x0, y0, x1, y1, dt, limit) {
  const interval=1/60,before=clamp(owner.trailClock||0,0,interval),total=before+dt;
  const count=Math.floor((total+1e-9)/interval);
  for(let i=Math.max(0,count-limit);i<count;i++){
    const t=interval-before+i*interval,f=dt>0?clamp(t/dt,0,1):1;
    owner.trail.push({x:x0+(x1-x0)*f,y:y0+(y1-y0)*f});
  }
  if(owner.trail.length>limit)owner.trail.splice(0,owner.trail.length-limit);
  owner.trailClock=Math.max(0,total-count*interval);
}

function beamIntercept(game, e, bullet) {
  const radius=bullet.r||0,x=game.player.x,y=game.player.y,halfWidth=28;
  const x0=bullet.prevX??bullet.x,y0=bullet.prevY??bullet.y;
  const dx=bullet.x-x0,dy=bullet.y-y0;
  // The level-three column ends in a capsule around the aircraft. Its radius
  // follows the visible 56-pixel column reconstructed from the official image.
  if(game.sweptIntersects(x0,y0,bullet.x,bullet.y,radius,{x,y,rx:halfWidth,ry:halfWidth}))return true;
  let enter=0,exit=1;
  for(const [origin,delta,min,max] of [[x0,dx,x-halfWidth-radius,x+halfWidth+radius],[y0,dy,-radius,y]]){
    if(Math.abs(delta)<1e-12){if(origin<min||origin>max)return false;continue;}
    const a=(min-origin)/delta,b=(max-origin)/delta;
    enter=Math.max(enter,Math.min(a,b));exit=Math.min(exit,Math.max(a,b));
    if(enter>exit)return false;
  }
  return exit>=0&&enter<=1;
}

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
      const station=gunStations[pl.id]?.[p.power]?.[i]??side*3.5;
      game.shot(p.x + station, p.y - 12, Math.cos(angle) * 315, Math.sin(angle) * 315, damage, 'main',
        {mainPlane:pl.id,power:p.power});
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
  game.impact?.(p.x,p.y-12,'release',-Math.PI/2,game.plane.color);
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
    } else if (e.type === 'beam' && e.level === 3 && beamIntercept(game,e,bullet)) return true;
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
    s.attachAge=(s.attachAge||0)+dt;
    s.tick -= dt;
    if (s.tick <= 0) {
      s.tick += .1;
      if(game.damageEnemy(target, 1.8, !!s.special)>0)game.impact?.(s.x,s.y,'heat',-Math.PI/2,'#ffb94a');
    }
    return true;
  }
  if (s.kind === 'option') {
    s.attackFlash=Math.max(0,(s.attackFlash||0)-dt);
    let target = s.targetId == null ? null : findActor(game, s.targetId);
    if (!target) { target = game.target(s.x, 330); s.targetId = target?.uid ?? null; s.latched = false; }
    if (target) {
      const tx = target.x + ((s.slot || 0) % 2 ? 1 : -1) * Math.min(12, target.rx * .45);
      const ty = target.y + target.ry * .5;
      const dx = tx - s.x, dy = ty - s.y, dist = Math.hypot(dx, dy);
      if (dist <= 5 || s.latched) {
        s.latched = true; s.x = tx; s.y = ty; s.vx = 0; s.vy = -1;
        s.attackTimer -= dt;
        if (s.attackTimer <= 0) {
          s.attackTimer += .12;s.attackFlash=.06;
          if(game.damageEnemy(target, s.damage, !!s.special)>0)game.impact?.(s.x,s.y-10,'hit',-Math.PI/2,'#ffdf72');
          game.hits++;
        }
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
    sampleTrail(s,s.prevX,s.prevY,s.x,s.y,dt,7);
  }
  return false;
}

export function hitWeaponShot(game, s, target) {
  game.damageEnemy(target, s.damage, !!s.special); game.hits++;
  if (s.sticky && !target.dead) {
    s.attachedTo = target.uid; s.offsetX = clamp(s.x - target.x, -target.rx, target.rx);
    s.offsetY = clamp(s.y - target.y, -target.ry, target.ry);
    s.vx = 0; s.vy = -1; s.ttl = .7; s.tick = .1;s.attachAge=0;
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
    const offsets = e.level === 2 ? [-13, 13] : [0], width = e.level === 3 ? 56 : 9;
    e.hitClock=(e.hitClock||0)+dt;const spark=e.hitClock>=.075;if(spark)e.hitClock%=.075;
    for (const offset of offsets) for (const t of targets) if (!t.dead && t.y < e.y && Math.abs(t.x - e.x - offset) < t.rx + width / 2){
      const damage=game.damageEnemy(t, dt * [0, 86, 78, 215][e.level], true);
      if(spark&&damage>0)game.impact?.(clamp(e.x+offset,t.x-t.rx,t.x+t.rx),Math.min(e.y,t.y+t.ry),'beam',-Math.PI/2,'#abffff');
    }
    if (e.level === 3) {
      game.player.invul = Math.max(game.player.invul, dt * 1.5);
      game.bullets = game.bullets.filter(b => !beamIntercept(game,e,b));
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
        for (const side of [-1, 1]) game.shot(post.x + side * 3, post.y - 7, 0, -360, 4.3, 'laser', { weapon:'ki84',special: true, ttl: 1.2 });
        game.impact?.(post.x,post.y-9,'muzzle',-Math.PI/2,'#ffdf72');
      }
    }
  } else if (e.type === 'blade') {
    e.trail ||= []; e.hitIds ||= [];
    const oldY = e.y; e.y -= 285 * dt;
    sampleTrail(e,e.x,oldY,e.x,e.y,dt,6);
    for (const t of targets) if (!t.dead && !e.hitIds.includes(t.uid) && Math.abs(t.x - e.x) < t.rx + e.width / 2 && t.y + t.ry > e.y - 25 && t.y - t.ry < oldY + 7) {
      e.hitIds.push(t.uid); game.damageEnemy(t, [0, 82, 155, 390][e.level], true);
    }
    if (e.y < -55) e.ttl = 0;
  } else if (e.type === 'napalm') {
    e.fires ||= []; e.frontY = (e.frontY ?? e.y) - 76 * dt;
    e.hitClock=(e.hitClock||0)+dt;const spark=e.hitClock>=.1;if(spark)e.hitClock%=.1;
    const contacts=new Set();
    if (e.tick <= 0 && e.frontY > -15) {
      e.tick += .105;
      const offsets = e.level >= 2 ? [-13, 13] : [0];
      for (const offset of offsets) e.fires.push({ x: (e.originX ?? e.x) + offset, y: e.frontY, age: 0, radius: 13 + e.level * 3 });
    }
    for (const f of e.fires) {
      f.age += dt;
      for (const t of targets) if (!t.dead && Math.hypot(t.x - f.x, t.y - f.y) < f.radius + t.rx * .55){
        const damage=game.damageEnemy(t, dt * [0, 27, 31, 44][e.level], true);
        if(spark&&damage>0&&!contacts.has(t.uid)){
          contacts.add(t.uid);game.impact?.(clamp(f.x,t.x-t.rx,t.x+t.rx),clamp(f.y,t.y-t.ry,t.y+t.ry),'heat',-Math.PI/2,'#ffd86c');
        }
      }
    }
    e.fires = e.fires.filter(f => f.age < .52);
  }
}

function drawShusui(c, x, y, frame=0) {
  const phase=Math.floor(frame/2)%3;
  drawPixelSprite(c,`shusui:${phase}`,cc=>drawSecondaryShot(cc,{kind:'option'},phase*2),x,y);
}

function drawTypeIIMissile(c, level, frame) {
  const w=[0,6,8,12][level],nose=[0,-20,-25,-33][level],tail=[0,14,17,23][level];
  pixelPolygon(c,'#101b3c',[[0,nose-2],[w,nose+13],[w,tail-8],[w+7,tail+3],[w+7,tail+7],[w-2,tail+3],[-w+2,tail+3],[-w-7,tail+7],[-w-7,tail+3],[-w,tail-8],[-w,nose+13]]);
  pixelPolygon(c,'#536e9b',[[0,nose],[w-2,nose+13],[w-2,tail],[-w+2,tail],[-w+2,nose+13]]);
  pixelPolygon(c,'#bacde2',[[0,nose+1],[2,nose+12],[2,tail],[-w+3,tail],[-w+3,nose+12]]);
  pixelPolygon(c,'#ecf4ec',[[-1,nose+5],[0,nose+3],[0,tail-2],[-3,tail-2],[-3,nose+12]]);
  for(const yy of [nose+14,tail-5]){c.fillStyle='#174b8e';c.fillRect(-w+2,yy,w*2-4,3);c.fillStyle='#3ca6eb';c.fillRect(-w+3,yy,w-2,1);}
  pixelLine(c,'#99e1ed',-w-5,tail+3,-w+2,tail-8);pixelLine(c,'#8ca9c9',w+5,tail+3,w-2,tail-8);
  if(level>=2){
    pixelPolygon(c,'#2e507b',[[-w+1,nose+15],[-w-5,nose+21],[-w-5,nose+25],[-w+1,nose+22]]);
    pixelPolygon(c,'#718fad',[[w-1,nose+15],[w+5,nose+21],[w+5,nose+25],[w-1,nose+22]]);
    pixelLine(c,'#b2d4dc',-w-4,nose+21,-w+1,nose+16);
  }
  if(level===3){c.fillStyle='#2d4774';c.fillRect(-5,nose+13,11,6);c.fillStyle='#9fc0cb';c.fillRect(-4,nose+13,3,6);}
  const plume=9+frame%3*3;
  pixelPolygon(c,'#b62c0a',[[-w+3,tail],[w-3,tail],[w-4,tail+plume],[0,tail+plume+8],[-w+4,tail+plume]]);
  pixelPolygon(c,'#ff9616',[[-w+4,tail],[w-4,tail],[0,tail+plume+3]]);
  pixelPolygon(c,'#ffffd0',[[-w+5,tail],[w-5,tail],[0,tail+plume-2]]);
}

export function drawWeaponShot(game, c, s) {
  const frame=game.visualFrame;
  if(s.kind==='main'){
    const plane=s.mainPlane||game.selected,power=s.power??game.player.power;
    drawPixelSprite(c,`main-five:${plane}:${power}`,cc=>drawMainShot(cc,plane,power),s.x,s.y,Math.atan2(s.vy,s.vx)+Math.PI/2);return true;
  }
  if (s.trail?.length) {
    const trail=[...s.trail,{x:s.x,y:s.y}];
    for(const [color,width] of [['#0739aa',5],['#168eff',3],['#afffff',1]])
      for(let i=1;i<trail.length;i++)pixelLine(c,color,trail[i-1].x,trail[i-1].y,trail[i].x,trail[i].y,width);
  }
  if (s.superMissile) {
    drawPixelSprite(c,`typeII:${s.superMissile}:${frame%3}`,cc=>drawTypeIIMissile(cc,s.superMissile,frame),s.x,s.y,Math.atan2(s.vy,s.vx)+Math.PI/2,{size:128});return true;
  }
  if (s.kind === 'option' && s.latched) {
    drawShusui(c, s.x, s.y,frame);
    if (s.attackFlash>0) { c.fillStyle = '#f7ab28'; c.fillRect(Math.round(s.x)-2,Math.round(s.y)-16,5,7);c.fillStyle='#fff6a1';c.fillRect(Math.round(s.x)-1,Math.round(s.y)-17,2,9); }
    return true;
  }
  if (s.attachedTo != null) {
    drawHeatContact(c,s); return true;
  }
  if(['missile','rocket','laser','option'].includes(s.kind)){
    const phase=Math.floor(frame/2)%3;
    drawPixelSprite(c,`secondary:${s.kind}:${s.weapon||game.selected}:${phase}`,cc=>drawSecondaryShot(cc,s,phase*2),s.x,s.y,Math.atan2(s.vy,s.vx)+Math.PI/2);return true;
  }
  return false;
}

export function drawSuperEffect(game, c, e, layer) {
  const frame=game.visualFrame;
  if (e.type === 'beam' && layer === 0) {
    const width = e.level === 3 ? 56 : 9, offsets = e.level === 2 ? [-13, 13] : [0];
    for (const offset of offsets) {
      const x = Math.round(e.x + offset), y = Math.round(e.y),baseY=e.level===3?Math.round(game.player.y):y;
      // The outer envelope remains at the active hit width. Ignition and
      // shutdown modulate only the luminous core, keeping the shield readable.
      const envelope=Math.min(1,(e.age||0)/.075,(e.ttl||0)/.12),core=.12+.1*clamp(envelope,0,1);
      const bands=e.level===3?[['#1735d9',1.06],['#367fff',1],['#6bd9ff',.83],['#b0ffff',.5+.15*envelope]]:[['#0737a0',1.16],['#179fff',1],['#80efff',.48+.14*envelope],['#ffffff',core]];
      for (const [color, scale] of bands) {
        c.fillStyle = color; c.fillRect(Math.round(x - width * scale / 2), 0, Math.max(1, Math.round(width * scale)), baseY);
        if(e.level===3){
          const radius=width*scale/2,cap=[];
          for(let i=0;i<=20;i++){const a=i*Math.PI/20;cap.push([x+Math.cos(a)*radius,baseY+Math.sin(a)*radius]);}
          pixelPolygon(c,color,cap);
        }
      }
      for(let yy=0;yy<y;yy+=12){const ty=yy+(frame*2)%12;c.fillStyle='#d1ffff';c.fillRect(Math.round(x-width/2),ty,1,Math.max(0,Math.min(7,y-ty)));}
      if(e.level<3){
        pixelPolygon(c,'#1a91ed',[[x-width/2-4,y-7],[x+width/2+4,y-7],[x+width/2,y+4],[x-width/2,y+4]]);
        pixelPolygon(c,'#c4ffff',[[x-width/2,y-4],[x+width/2,y-4],[x+2,y+6],[x-2,y+6]]);
      }
    }
    return true;
  }
  if (e.type === 'mine' && layer === 0) { drawPlasma(c, e); return true; }
  if (e.type === 'squadron' && layer === 1) {
    for (const post of e.posts || []) drawShusui(c, post.x, post.y,frame);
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
    for (const f of e.fires || []) drawNapalm(c,f);
    return true;
  }
  return false;
}
