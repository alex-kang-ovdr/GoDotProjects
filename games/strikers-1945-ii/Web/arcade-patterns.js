// Authored, deterministic reconstruction of arcade-style motion and attack timing.
// These routes are not ROM-extracted coordinates or frame-exact original patterns.
// Keep every entity field plain JSON data so DEV checkpoints restore mid-burst.
const PI = Math.PI;
const TAU = PI * 2;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const ease = n => n * n * (3 - 2 * n);
const stageId = game => clamp(game.stageId ?? game.stageIndex, 0, 7);
const speedFactor = game => game.difficultyFactor || 1;

// Individual events replace the old seven-wave loop. Spawn spacing is independent
// of kills, and the first four maps retain distinct routes even when reordered.
const SCHEDULES = [
  [[1.4,'v'],[4.4,'turnL'],[7.6,'ground'],[10.5,'supplyP'],[13.6,'turnR'],[16.9,'cross'],[20.1,'heavy'],[23.3,'v'],[26.3,'ground'],[29.7,'supplyB'],[33.1,'dive'],[36.4,'cross'],[39.5,'heavy'],[42.8,'turnL']],
  [[1.4,'turnR'],[4.5,'ground'],[7.7,'v'],[10.7,'supplyP'],[14.0,'columns'],[17.3,'heavy'],[20.7,'turnL'],[24.1,'ground'],[27.4,'cross'],[30.7,'supplyB'],[34.1,'dive'],[37.4,'ground'],[40.8,'heavy'],[44.0,'columns']],
  [[1.4,'cross'],[4.6,'dive'],[7.8,'ground'],[11.0,'supplyP'],[14.2,'turnR'],[17.5,'heavy'],[20.8,'cross'],[24.1,'columns'],[27.4,'dive'],[30.7,'supplyB'],[34.0,'turnL'],[37.3,'heavy'],[40.7,'ground'],[44.0,'cross']],
  [[1.4,'columns'],[4.8,'ground'],[8.2,'turnL'],[11.6,'supplyP'],[15.0,'heavy'],[18.4,'ground'],[21.8,'v'],[25.2,'dive'],[28.6,'ground'],[32.0,'supplyB'],[35.4,'cross'],[38.8,'heavy'],[42.2,'columns'],[45.6,'ground']],
  [[1.4,'cross'],[4.5,'ground'],[7.7,'heavy'],[10.8,'supplyP'],[14.0,'dive'],[17.2,'ground'],[20.4,'turnR'],[23.6,'cross'],[26.8,'heavy'],[30.0,'supplyB'],[33.2,'columns'],[36.4,'ground'],[39.6,'dive'],[42.8,'heavy'],[46.0,'v']],
  [[1.4,'dive'],[4.5,'v'],[7.7,'cross'],[10.9,'supplyP'],[14.1,'heavy'],[17.3,'turnL'],[20.5,'dive'],[23.7,'columns'],[26.9,'heavy'],[30.1,'supplyB'],[33.3,'turnR'],[36.5,'cross'],[39.7,'heavy'],[42.9,'dive'],[46.1,'columns'],[49.0,'v']],
  [[1.4,'ground'],[4.5,'columns'],[7.7,'heavy'],[10.9,'supplyP'],[14.1,'ground'],[17.3,'cross'],[20.5,'dive'],[23.7,'ground'],[26.9,'heavy'],[30.1,'supplyB'],[33.3,'columns'],[36.5,'ground'],[39.7,'heavy'],[42.9,'cross'],[46.1,'dive'],[49.0,'ground']],
  [[1.4,'v'],[4.5,'cross'],[7.7,'heavy'],[10.9,'supplyP'],[14.1,'dive'],[17.3,'ground'],[20.5,'columns'],[23.7,'heavy'],[26.9,'cross'],[30.1,'supplyB'],[33.3,'dive'],[36.5,'ground'],[39.7,'heavy'],[42.9,'columns'],[46.1,'cross'],[49.3,'heavy'],[52.5,'dive']],
];

function pathEnemy(game, type, x, y, points, options = {}) {
  return game.enemy(type, x, y, {
    motion: 'path', path: points, pathIndex: 0, pathClock: 0,
    pathFromX: x, pathFromY: y, motionDelay: 0, angle: 0,
    fire: 1.0, burstRemaining: 0, burstClock: 0,
    ...options,
  });
}

function turnFormation(game, left, count = 5, drop = 'gold') {
  const sign = left ? 1 : -1;
  const mirror = x => left ? x : 224 - x;
  for (let i = 0; i < count; i++) {
    pathEnemy(game, 'scout', mirror(15), -26 - i * 4, [
      [1.05, mirror(35), 58, 'linear'],
      [.8, mirror(100), 115, 'curve'],
      [.7, mirror(182), 102, 'curve'],
      [.95, mirror(252), -42, 'curve'],
    ], { motionDelay: i * .17, fire: 1.4 + i * .03, drop: i === count - 1 ? drop : null, bankSign: sign });
  }
}

function crossFormation(game, dense = false) {
  for (const sign of [-1, 1]) {
    const count = dense ? 4 : 3;
    for (let i = 0; i < count; i++) {
      const x = sign < 0 ? 18 : 206;
      pathEnemy(game, 'fighter', x, -32, [
        [.95, x, 62, 'linear'],
        [1.35, 112 - sign * 67, 156, 'curve'],
        [1.3, 112 - sign * 135, 245, 'linear'],
      ], { motionDelay: i * .3 + (sign > 0 ? .22 : 0), fire: 1.3, drop: i === count - 1 && sign > 0 ? 'gold' : null });
    }
  }
}

function groundFormation(game, map) {
  const type = ['ocean', 'fleet'].includes(game.stage.theme) ? 'boat' : 'tank';
  const xs = map === 3 || map === 6 ? [38, 112, 186] : [40, 184];
  xs.forEach((x, i) => game.enemy(type, x, -14 - i * 44, {
    motion: 'ground', groundScroll: game.scroll, vy: 0, fire: 1.7 + i * .55,
    burstRemaining: 0, burstClock: 0, drop: i === xs.length - 1 ? 'gold' : null,
  }));
}

export function spawnStageWave(game) {
  const map = stageId(game), schedule = SCHEDULES[map], index = game.wave++;
  const event = schedule[index];
  if (!event) { game.nextWave = game.stage.duration + 1; return; }
  const kind = event[1], dense = game.stageIndex >= 4;
  if (kind === 'turnL' || kind === 'turnR') turnFormation(game, kind === 'turnL', dense ? 6 : 5);
  else if (kind === 'cross') crossFormation(game, dense);
  else if (kind === 'ground') groundFormation(game, map);
  else if (kind === 'v') {
    for (let i = 0; i < 5; i++) {
      const side = i - 2, x = 112 + side * 28;
      pathEnemy(game, 'scout', x, -28 - Math.abs(side) * 15, [
        [1.6, x, 90 - Math.abs(side) * 15, 'linear'],
        [1.25, 112 + side * 42, 180, 'curve'],
        [1.5, 112 + side * 60, 350, 'linear'],
      ], { fire: 1.15 + Math.abs(side) * .15, drop: i === 2 ? 'gold' : null });
    }
  } else if (kind === 'columns') {
    for (let i = 0; i < 6; i++) {
      const left = i % 2 === 0, x = left ? 49 : 175;
      pathEnemy(game, 'fighter', x, -30, [
        [1.2, x, 86, 'linear'], [.48, x, 86, 'linear'],
        [1.15, left ? 146 : 78, 177, 'curve'], [1.1, left ? 198 : 26, 354, 'linear'],
      ], { motionDelay: Math.floor(i / 2) * .43 + (left ? 0 : .18), fire: 1.1, drop: i === 5 ? 'gold' : null });
    }
  } else if (kind === 'dive') {
    const aim = clamp(game.player.x, 35, 189);
    for (const side of [-1, 1]) {
      const x = 112 + side * 71;
      pathEnemy(game, 'fighter', x, -32, [
        [1.1, x, 67, 'curve'], [.55, x, 67, 'linear'],
        [1.05, aim + side * 14, 248, 'curve'], [.7, 112 - side * 106, 354, 'linear'],
      ], { fire: 1.35, drop: side === 1 ? 'gold' : null });
    }
  } else if (kind === 'heavy') {
    const side = index % 2 ? -1 : 1, x = 112 + side * 34;
    pathEnemy(game, 'heavy', x, -42, [
      [1.8, x, 66, 'curve'], [2.15, 112 - side * 26, 74, 'curve'],
      [1.7, 112 - side * 64, -60, 'curve'],
    ], { fire: 1.65, drop: index < 10 ? 'power' : 'gold' });
    if (dense) turnFormation(game, side < 0, 3, null);
  } else if (kind === 'supplyP' || kind === 'supplyB') {
    pathEnemy(game, 'carrier', 112, -38, [
      [1.7, 112, 69, 'curve'], [2.4, index % 2 ? 76 : 148, 87, 'curve'],
      [2.7, 112, 354, 'linear'],
    ], { fire: 2.0, drop: kind === 'supplyP' ? 'power' : 'bomb' });
  }
  game.nextWave = schedule[index + 1]?.[0] ?? game.stage.duration + 1;
}

function followPath(e, dt) {
  let remaining = dt;
  while (remaining > 0 && e.pathIndex < e.path.length) {
    const point = e.path[e.pathIndex], duration = point[0];
    const used = Math.min(remaining, Math.max(0, duration - e.pathClock));
    e.pathClock += used; remaining -= used;
    let t = clamp(e.pathClock / duration, 0, 1);
    if (point[3] === 'curve') t = ease(t);
    e.x = e.pathFromX + (point[1] - e.pathFromX) * t;
    e.y = e.pathFromY + (point[2] - e.pathFromY) * t;
    if (e.pathClock >= duration - 1e-9) {
      e.pathIndex++; e.pathClock = 0; e.pathFromX = e.x; e.pathFromY = e.y;
    } else break;
  }
  if (e.pathIndex >= e.path.length) e.dead = true;
}

function enemyBurst(game, e) {
  const speed = (91 + game.stageIndex * 4) * speedFactor(game);
  const angle = e.burstAngle, heavy = e.type === 'heavy';
  if (heavy) {
    game.fan(e.x - 12, e.y + 13, angle, 3, .12, speed * .83, 1);
    game.fan(e.x + 12, e.y + 13, angle, 3, .12, speed * .83, 1);
  } else if (e.type === 'carrier') game.fan(e.x, e.y + 12, PI / 2, 5, .2, speed * .8, 0);
  else if (e.type === 'boat') game.fan(e.x, e.y + 6, angle, 3, .11, speed, 0);
  else if (e.type === 'tank') game.bullet(e.x, e.y + 3, angle, speed * 1.12, 0);
  else if (e.type === 'fighter' && game.stageIndex >= 3) game.fan(e.x, e.y + 8, angle, 3, .14, speed, 1);
  else game.bullet(e.x, e.y + 7, angle, speed, 0);
}

export function updateEnemyMotion(game, e, dt) {
  if (e.dead || game.settings.freezeEnemies) return;
  if (e.motionDelay > 0) { e.motionDelay = Math.max(0, e.motionDelay - dt); return; }
  const oldX = e.x, oldY = e.y;
  e.age += dt;
  if (e.motion === 'path') followPath(e, dt);
  else if (e.motion === 'ground') {
    const delta = game.scroll - e.groundScroll;
    // A long debug freeze must not teleport a tank when play resumes.
    e.y += delta >= 0 && delta <= dt * 80 ? delta : dt * (game.boss ? 9 : 21);
    e.groundScroll = game.scroll;
  } else { e.x += e.vx * dt; e.y += e.vy * dt; }
  if (e.type !== 'tank' && e.type !== 'boat' && Math.hypot(e.x - oldX, e.y - oldY) > .01) {
    const direction = Math.atan2(e.y - oldY, e.x - oldX) - PI / 2;
    const difference = Math.atan2(Math.sin(direction - (e.angle || 0)), Math.cos(direction - (e.angle || 0)));
    e.angle = (e.angle || 0) + clamp(difference, -dt * 5, dt * 5);
  }
  if (e.dead || game.mode !== 'playing') return;
  e.fire -= dt;
  e.burstClock = (e.burstClock || 0) - dt;
  if (e.burstRemaining > 0 && e.burstClock <= 0) {
    enemyBurst(game, e); e.burstRemaining--; e.burstClock += .16;
  }
  if (e.fire <= 0 && !(e.burstRemaining > 0)) {
    if (e.y < 10 || e.y > 238 || Math.hypot(e.x - game.player.x, e.y - game.player.y) < 30) return;
    e.burstAngle = Math.atan2(game.player.y - e.y, game.player.x - e.x);
    e.burstRemaining = e.type === 'tank' || e.type === 'boat' ? 3 : e.type === 'heavy' ? 2 : 1;
    e.burstClock = 0;
    e.fire = (e.type === 'scout' ? 2.8 : e.type === 'heavy' ? 1.9 : 2.2) / speedFactor(game);
  }
}

// A state has a destination, duration, firing pattern and a deliberate wind-up.
// Speed and density scale with progression, but a stream captures its aim once;
// already-fired bullets never home onto the player.
const state = (name, duration, x, y, pattern, interval = .4, delay = .4) => ({name,duration,x,y,pattern,interval,delay});
const BOSS_STATES = [
  [
    [state('twin-lock',2.8,112,58,'twinAim',.28,.65),state('left-bank',2.5,70,68,'wingSweep',.18,.55),state('right-bank',3.0,154,68,'wingSweep',.18,.45),state('recenter',1.2,112,58,'none')],
    [state('cross-burst',2.6,112,76,'crossAim',.22,.6),state('left-dive',2.4,67,94,'twinAim',.18,.5),state('right-dive',2.8,157,94,'wingSweep',.13,.3),state('withdraw',1.1,112,56,'ring',.5,.5)],
  ],
  [
    [state('port-turrets',3.2,92,64,'alternating',.3,.7),state('starboard-turrets',3.2,132,64,'alternating',.3,.5),state('escort-launch',2.4,112,54,'escort',1.3,.4),state('central-fan',2.4,112,64,'fixedFan',.5,.6)],
    [state('port-barrage',3.0,72,65,'curtain',.38,.6),state('starboard-barrage',3.0,152,65,'curtain',.38,.5),state('rotary-cannon',3.4,112,59,'spiral',.14,.5),state('escort-launch',2.4,112,62,'escort',1.1,.35)],
  ],
  [
    [state('forward-pressure',2.6,112,91,'crossAim',.42,.8),state('left-route',2.5,69,67,'ring',.65,.4),state('right-route',3.2,155,67,'spiral',.18,.6),state('reset',1.2,112,58,'none')],
    [state('wide-spiral',3.6,112,73,'spiral',.12,.6),state('left-snap',2.4,65,63,'crossAim',.25,.45),state('right-snap',2.8,159,63,'crossAim',.25,.45),state('expanding-ring',2.0,112,58,'ring',.48,.4)],
  ],
  [
    [state('rail-guns',3.3,112,70,'rail',.28,.6),state('side-lock',2.7,105,69,'twinAim',.38,.5),state('rail-curtain',3.2,119,70,'curtain',.42,.7),state('reload',1.2,112,67,'none')],
    [state('train-sweep-left',3.1,76,76,'rail',.19,.45),state('train-sweep-right',3.6,148,76,'curtain',.3,.5),state('fixed-escort',2.5,112,65,'escort',1.25,.35),state('center-volley',2.4,112,72,'twinAim',.22,.45)],
  ],
  [
    [state('claw-crossfire',3.0,112,70,'claw',.3,.7),state('forward-lunge',2.3,112,106,'twinAim',.34,.75),state('withdraw',1.5,112,55,'none'),state('wide-fan',3.0,112,64,'fixedFan',.42,.65)],
    [state('left-claw',2.6,74,77,'claw',.2,.55),state('right-claw',3.0,150,77,'claw',.2,.45),state('rapid-lock',3.1,112,67,'crossAim',.16,.55),state('core-ring',2.3,112,62,'ring',.45,.5)],
  ],
  [
    [state('cross-flight-left',2.8,70,78,'cross',.3,.5),state('cross-flight-right',3.3,154,54,'cross',.3,.5),state('forward-salvo',2.6,112,86,'fixedFan',.4,.7),state('climb',1.3,112,54,'none')],
    [state('paired-spiral',3.6,112,69,'spiral',.12,.6),state('cross-flight',3.2,70,85,'cross',.2,.5),state('laser-lock',2.5,154,57,'laneLaser',1.15,.55),state('cross-return',3.0,112,65,'crossAim',.22,.6)],
  ],
  [
    [state('turret-bank',3.0,112,67,'alternating',.22,.65),state('rotary-bank',3.2,100,64,'spiral',.15,.55),state('gapped-wall',3.0,124,67,'curtain',.38,.7),state('central-lock',2.3,112,66,'crossAim',.34,.55)],
    [state('left-bank',3.0,76,74,'fixedFan',.3,.55),state('right-bank',3.5,148,74,'curtain',.27,.45),state('rotary-bank',3.2,112,62,'spiral',.11,.5),state('rapid-bank',2.8,112,76,'alternating',.14,.6)],
  ],
  [
    [state('outer-crown',3.5,112,62,'ring',.52,.7),state('left-orbit',3.0,72,77,'spiral',.14,.4),state('right-orbit',3.5,152,77,'spiral',.14,.4),state('core-pressure',2.8,112,89,'claw',.28,.65)],
    [state('final-crown',3.2,112,69,'ring',.34,.55),state('left-sweep',3.0,67,83,'wingSweep',.11,.4),state('right-sweep',3.7,157,83,'wingSweep',.11,.4),state('dual-lock',3.0,112,54,'laneLaser',1.0,.6),state('core-stream',3.2,112,80,'crossAim',.15,.65)],
  ],
];

function startBossState(game, b, index = 0, cycle = 0) {
  const route = BOSS_STATES[stageId(game)][b.phase ? 1 : 0], spec = route[index % route.length];
  b.ai = {phase:b.phase,index:index % route.length,cycle,clock:0,nextShot:spec.delay,shot:0,fromX:b.x,fromY:b.y,aimX:game.player.x,aimY:game.player.y};
  b.motionState = spec.name;
}

function bossAttack(game, b, spec) {
  const ai = b.ai, x = b.x, y = b.y, n = ai.shot++, phase = b.phase ? 1 : 0;
  const speed = (90 + game.stageIndex * 5 + phase * 12) * speedFactor(game);
  const aim = Math.atan2(ai.aimY - y - 20, ai.aimX - x), direction = (ai.index + ai.cycle) % 2 ? -1 : 1;
  const fan = (xx,yy,a,count,gap,s=speed,color=0) => game.fan(xx,yy,a,count,gap,s,color);
  const bullet = (xx,yy,a,s=speed,color=0,r=2) => game.bullet(xx,yy,a,s,color,r);
  if (spec.pattern === 'twinAim') {
    // Three-shot bursts keep a captured angle, then take a fresh reading.
    if (n % 3 === 0) { ai.aimX = game.player.x; ai.aimY = game.player.y; }
    for (const side of [-1,1]) {
      const a = Math.atan2(ai.aimY-y-22, ai.aimX-x-side*34);
      fan(x+side*34,y+22,a,phase?3:1,.12,speed*1.15);
    }
  } else if (spec.pattern === 'crossAim') {
    if (n % 4 === 0) { ai.aimX = game.player.x; ai.aimY = game.player.y; }
    fan(x,y+27,Math.atan2(ai.aimY-y-27,ai.aimX-x),3+phase*2,.13,speed*1.1);
  } else if (spec.pattern === 'wingSweep') {
    const sweep = -.6 + (n % 13) * .1;
    for (const side of [-1,1]) fan(x+side*35,y+21,PI/2+sweep*direction+side*.16,2+phase,.16,speed*.91,1);
  } else if (spec.pattern === 'alternating') {
    const side = n%2 ? 1 : -1;
    fan(x+side*43,y+17,aim+side*.18,4+phase,.15,speed,1);
  } else if (spec.pattern === 'fixedFan') {
    fan(x,y+24,PI/2+(n%2?.07:-.07),9+phase*2,.14,speed*.85,1);
  } else if (spec.pattern === 'curtain') {
    const gap = (n*2+ai.index)%9;
    for(let i=0;i<9;i++) if(Math.abs(i-gap)>1) bullet(20+i*23,y+26,PI/2,speed*.8,i%2);
  } else if (spec.pattern === 'ring') {
    const count=14+phase*4, offset=n*.19;
    for(let i=0;i<count;i++) bullet(x,y+22,TAU*i/count+offset,speed*.78,i%2,2.2);
  } else if (spec.pattern === 'spiral') {
    const angle = PI/2+n*.22*direction;
    for(let i=0;i<4;i++) bullet(x,y+18,angle+i*PI/2,speed*.87,i%2);
    if(phase&&n%3===0) for(let i=0;i<4;i++) bullet(x,y+18,-angle+i*PI/2,speed*.7,1);
  } else if (spec.pattern === 'rail') {
    for(const side of [-1,1]) fan(x+side*39,y+24,PI/2+(n%2?.035:-.035),phase?3:2,.11,speed*1.25);
  } else if (spec.pattern === 'claw') {
    for(const side of [-1,1]) fan(x+side*52,y+18,PI/2-side*(.4+(n%4)*.06),4+phase,.13,speed,1);
  } else if (spec.pattern === 'cross') {
    for(const side of [-1,1]) fan(x+side*28,y+18,PI/2+side*(.35+(n%5)*.07),3+phase,.14,speed*.95,1);
  } else if (spec.pattern === 'laneLaser') {
    const xx = clamp(game.player.x,24,200);
    game.effects.push({type:'laser',x:xx,y:y+22,w:7+phase*2,age:0,ttl:1.7,total:1.7,level:1,tick:0});
    if(stageId(game)===7&&n%2===1) {
      const second=clamp(xx+(xx<112?55:-55),20,204);
      game.effects.push({type:'laser',x:second,y:y+22,w:7,age:0,ttl:1.7,total:1.7,level:1,tick:0});
    }
  } else if (spec.pattern === 'escort') {
    if(game.settings.freezeSpawns) return;
    if(stageId(game)===3) {
      for(const side of [-1,1]) pathEnemy(game,'scout',x+side*36,y+8,[[1.0,x+side*72,y+95,'linear'],[2.0,x+side*89,352,'linear']],{fire:.55,drop:null});
    } else {
      const side=n%2?1:-1;
      for(let i=0;i<3;i++) pathEnemy(game,'scout',x+side*43,y+8,[[.8,x+side*76,120,'curve'],[1.5,112-side*122,230,'curve']],{motionDelay:i*.15,fire:.9,drop:null});
    }
  }
}

export function updateBossMotion(game, dt) {
  const b=game.boss;
  if(!b||b.dead||game.settings.freezeEnemies) return;
  b.age+=dt; b.flash=Math.max(0,b.flash-dt);
  if(!b.entered) {
    b.motionState='entry';
    b.y=Math.min(58,b.y+Math.max(15,Math.min(55,(58-b.y)*1.8))*dt);
    if(b.y>=58) { b.entered=true;startBossState(game,b); }
    return;
  }
  if(b.phase===0&&b.hp<b.maxHp*.52) {
    b.phase=1; b.transition=1.1; b.ai=null; b.motionState='armor-break';
    game.bullets=[]; game.effects=game.effects.filter(e=>e.type!=='laser');
    game.flash=.16; game.shake=5;
    for(const dx of [-44,-22,0,22,44]) game.explosion(b.x+dx,b.y+(dx%3)*7,12,true);
    game.notify('ARMOR BREAK','#ffb285'); game.audio.play('bigExplode');
  }
  if(b.transition>0) {
    b.transition=Math.max(0,b.transition-dt); b.angle=Math.sin(b.transition*27)*.025;
    if(b.transition===0) {b.angle=0;startBossState(game,b);}
    return;
  }
  if(!b.ai||b.ai.phase!==b.phase) startBossState(game,b);
  const ai=b.ai, route=BOSS_STATES[stageId(game)][b.phase?1:0], spec=route[ai.index];
  ai.clock+=dt;
  const t=ease(clamp(ai.clock/(spec.duration*.7),0,1));
  const oldX=b.x;
  b.x=ai.fromX+(spec.x-ai.fromX)*t; b.y=ai.fromY+(spec.y-ai.fromY)*t;
  b.angle=clamp((b.x-oldX)/Math.max(dt,.001)*.0007,-.035,.035);
  // While catches up safely under DEV time scaling without dropping salvos.
  while(ai.clock>=ai.nextShot&&ai.nextShot<spec.duration&&spec.pattern!=='none') {
    bossAttack(game,b,spec);
    ai.nextShot+=spec.interval/(game.difficulty==='hard'?1.08:game.difficulty==='easy'?.88:1);
  }
  if(ai.clock>=spec.duration) {
    const index=(ai.index+1)%route.length;
    startBossState(game,b,index,ai.cycle+(index===0?1:0));
  }
  if(b.phase) {
    b.smokeClock=(b.smokeClock||0)+dt;
    if(b.smokeClock>=.12&&game.particles.length<300) {
      b.smokeClock=0;
      game.particles.push({x:b.x+(Math.floor(b.age*7)%2?34:-34),y:b.y+10,vx:3,vy:24,age:0,ttl:.65,size:3,smoke:true});
    }
  }
}
