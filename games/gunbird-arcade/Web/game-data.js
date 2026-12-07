// Measured reference values are separated from reconstruction choices.
// Source: EdgyPoint/Gunbird, educational C++ recreation, fixed commit below.
// These are NOT extracted arcade-program instructions or ROM data.
export const SIM_HZ = 60;
export const FIDELITY = Object.freeze({
  source: 'https://github.com/EdgyPoint/Gunbird/tree/53b72d2e1c617050895c192569ee79ed6f780660',
  commit: '53b72d2e1c617050895c192569ee79ed6f780660',
  reference: ['Marion movement, bank, charge, rabbit acceleration, two bomb waves', 'Village initial placements, path steps, enemy HP and shot patterns', 'Village scroll stops, train approach, three train turret patterns'],
  observedRules: ['3 lives; 2 bombs per life; maximum 6 bombs', 'Coin 200; excess P 2000; excess B 10000', 'Air-body contact ejects P or B; boss/ground bodies do not kill', 'Maximum power expires by firing, not elapsed time'],
  approximations: ['Other four characters: timing, damage, motion speed and bomb duration reconstructed from weapon structure and available sprite sequences', 'Full-power budget is 96 normal volleys: original finite-shot rule verified, exact arcade count unverified', 'Mine is a practice arrangement using documented village enemy behaviors; the reference mine scene has no enemy script', 'Castle preserves available redbomb placements/paths; its ending reuses train-turret patterns as a practice encounter', 'Train carriage joins and departure are stabilized: unfinished reference placement and repeated x increment bugs are not reproduced', 'Bomb protection and non-normal difficulty multipliers are playability settings, not asserted PCB timings'],
  extend: 'One extend at 400000, following repeated play observations. The original manual prints Every 400000, a documented conflict.',
  scope: 'Three selectable stages, not the original seven-stage/random-order complete game.',
});

export const RULES = Object.freeze({
  lives: 3, bombs: 2, maxBombs: 6, maxLives: 9, maxPower: 4,
  maxPowerVolleys: 96, coinScore: 200, excessPowerScore: 2000, excessBombScore: 10000,
  extendScore: 400000, extendOnce: true, playerHitbox: 8,
  bankTransitionTicks: 10, stunTicks: 64, respawnTicks: 80, invincibleTicks: 120,
  bombCooldownTicks: 125, clearTicks: 180, diagonalNormalized: false,
});

export const WEAPONS = Object.freeze({
  marion: { speed: 120, chargeTicks: 110, finishTicks: 26, releaseTicks: 0, reloadTicks: 5.4, burst: 4, subCooldown: 120, normal: 'marionBeam', sub: 'marionStar', charge: 'fireRabbit', bomb: 'bombWave', evidence: 'educational-reference' },
  valnus: { speed: 108, chargeTicks: 150, finishTicks: 18, releaseTicks: 54, releaseFrameHold: 3, releaseReach: [11,31,63,79,95,95,95,94,76,60,28,12,8,8,8,8,8,8], reloadTicks: 6, burst: 4, subCooldown: 24, normal: 'valnusShot', sub: 'valnusLaser', charge: 'rocketFist', bomb: 'valnusCross', evidence: 'structure-observed/timing-reconstructed' },
  yuan: { speed: 132, chargeTicks: 90, finishTicks: 18, releaseTicks: 60, releaseFrameHold: 5, releaseReach: [0,0,0,40,72,70,91,89,0,0,0,0], reloadTicks: 5, burst: 4, subCooldown: 28, normal: 'yuanShot', sub: 'yuanSword', charge: 'yuanStaff', bomb: 'yuanClone', evidence: 'structure-observed/timing-reconstructed' },
  tetsu: { speed: 90, chargeTicks: 180, finishTicks: 20, releaseTicks: 36, reloadTicks: 6, burst: 4, subCooldown: 32, normal: 'tetsuShot', sub: 'tetsuRocket', charge: 'chargeRocket', bomb: 'tetsuBarrel', evidence: 'structure-observed/timing-reconstructed' },
  ash: { speed: 144, chargeTicks: 100, finishTicks: 16, releaseTicks: 30, reloadTicks: 5, burst: 4, subCooldown: 32, normal: 'ashShot', sub: 'ashRing', charge: 'ashCharge', bomb: 'ashBomb', evidence: 'structure-observed/timing-reconstructed' },
});

export const ENEMY_TYPES = Object.freeze({
  turretcopter: { type: 'fighter', w: 32, h: 35, hp: 1, score: 200, ground: false, frames: 6, hold: 5 },
  redbomb: { type: 'bat', w: 28, h: 32, hp: 1, score: 200, ground: false, frames: 4, hold: 5 },
  balloon: { type: 'zeppelin', w: 53, h: 53, hitW: 42, hp: 19, damaged: 7, score: 500, ground: false, frames: 5, hold: 1 / .45 },
  rotatingTurret: { type: 'turret', w: 27, h: 32, hp: 2, damaged: 1, score: 500, ground: true, frames: 1, hold: 1 },
  greenRobot: { type: 'turret', w: 76, h: 76, hitH: 56, hp: 87, damaged: 20, score: 4000, ground: true, drop: 'power', frames: 4, hold: 1 / .15 },
  windowGun: { type: 'turret', w: 22, h: 23, hp: 7, damaged: 4, score: 200, ground: true, frames: 3, hold: 10 },
  twoCannon: { type: 'turret', w: 30, h: 42, hp: 10, damaged: 7, score: 200, ground: true, drop: 'power', frames: 25, hold: 1 / .155 },
  fourCannon: { type: 'turret', w: 30, h: 42, hp: 10, damaged: 7, score: 200, ground: true, drop: 'coin', frames: 28, hold: 5 },
  flyingGunner: { type: 'fighter', w: 32, h: 36, hp: 1, score: 200, ground: false, frames: 4, hold: 5 },
  trumpFirst: { type: 'boss', w: 60, h: 60, hp: 106, damaged: 7, score: 6000, ground: true, frames: 3, hold: 10 },
  trumpSecond: { type: 'boss', w: 60, h: 60, hp: 106, damaged: 7, score: 6000, ground: true, frames: 3, hold: 10 },
  trumpThird: { type: 'boss', w: 60, h: 60, hp: 106, damaged: 7, score: 6000, ground: true, frames: 3, hold: 10 },
});

// Source coordinates are sprite upper-left. Spawn conversion is done once by Game.
const spawn = (variant, x, y, option = 0, tick = 0) => ({ variant, x, y, option, tick });
export const VILLAGE_WAVES = [
  ...[[3,-60,0],[35,-60,0],[35,-340,0],[65,-340,0],[133,-340,0],[165,-340,0],
    [70,-890,0],[39,-890,0],[101,-890,0],[132,-890,1],[163,-890,1],[194,-890,1],
    [-30,-840,2],[-60,-840,2],[-90,-840,2]].map(v => spawn('rotatingTurret', ...v)),
  spawn('greenRobot',73,-90), spawn('windowGun',26,-122), spawn('windowGun',170,-122),
  spawn('balloon',50,20), spawn('balloon',150,-50),
  spawn('twoCannon',26,-525), spawn('twoCannon',26,-585),
  spawn('fourCannon',160,-520), spawn('fourCannon',160,-580), spawn('fourCannon',160,-460),
  ...[[-73,-720,1],[-53,-670,1],[-33,-720,1],[243,-720,0],[263,-670,0],[283,-720,0]].map(v => spawn('flyingGunner',...v)),
  ...[[20,-300,12],[55,-310,12],[85,-320,12],[115,-330,13],[145,-340,13],[175,-350,13]].map(v => spawn('redbomb',...v)),
  ...[[180,-940],[50,-970],[87,-990],[190,-1020],[5,-1050],[118,-1080],[180,-1110],[22,-1110],
    [50,-1140],[87,-1170],[190,-1200],[5,-1230],[118,-1260],[22,-1290]].map(v => spawn('redbomb',...v,11)),
];

const castleWaves = [spawn('balloon',97,-170),
  ...[[-20,-315],[-48,-347],[-76,-375],[-106,-411]].map(v => spawn('redbomb',...v,0)),
  ...[2,3,4,5,6,7,8].map(option => spawn('redbomb',225,-710,option)),
  ...[[77,-1190,9],[125,-1190,9],[51,-1280,9],[147,-1280,9],[3,-1280,9],[195,-1280,9],
    [51,-1366,9],[147,-1366,9],[3,-1366,10],[195,-1366,10],[77,-1456,9],[125,-1456,9],[112,-1473,10],
    [77,-1746,9],[125,-1746,9],[51,-1836,9],[147,-1836,9],[3,-1836,9],[195,-1836,9],
    [51,-1932,9],[147,-1932,9],[3,-1922,10],[195,-1922,10],[77,-2012,9],[125,-2012,9],[112,-2029,10]].map(v => spawn('redbomb',...v)),
];

// The mine reference has no enemy script. These are explicit practice placements,
// reusing the measured village paths rather than pretending to recover mine data.
const mineWaves = [spawn('balloon',36,-36), spawn('balloon',142,-100),
  ...[0,1,2,3,4,5].flatMap(i => [spawn('rotatingTurret',28,-100-i*180),spawn('rotatingTurret',164,-180-i*180)]),
  spawn('greenRobot',74,-430),
  ...[0,1,2,3,4,5].flatMap(i => [spawn('redbomb',20,-340-i*100,12),spawn('redbomb',176,-340-i*100,13)]),
];

export const STAGE_TIMELINES = [
  { id: 'village', crop: [320,5312], scrollPerTick: .4, waves: VILLAGE_WAVES, bossTick: 3130,
    firstPanTick: 2405, firstPanTicks: 290, stopTicks: 210, secondPanTicks: 105, secondStopTicks: 120, evidence: 'educational-reference' },
  { id: 'mine', crop: [5,3215], scrollPerTick: .4, waves: mineWaves, bossTick: 3300, evidence: 'practice-arrangement' },
  { id: 'castle', crop: [0,1357], scrollPerTick: .55, waves: castleWaves, bossTick: 3600, evidence: 'partial-reference/practice-ending' },
];
