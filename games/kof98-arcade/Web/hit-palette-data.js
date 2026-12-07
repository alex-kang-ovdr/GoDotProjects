// Target PalFX transcribed from the reviewed source CNS packages. This is
// palette/event data, not a generic "all special moves burn" association.
// Source ticks are ONE BASED within the current AIR action. The caller must
// invoke selectHitPalette only after a real, unguarded, non-capture hit.
// Source files/hashes: assets/restored/provenance.json.

const freezeRecipe = (life, recipe, source, extra = {}) => Object.freeze({
  life,
  add: Object.freeze([...recipe.add]),
  mul: Object.freeze([...(recipe.mul || [256, 256, 256])]),
  sinadd: Object.freeze([...recipe.sinadd]),
  color: 0,
  invertall: 1,
  source,
  ...extra,
});

const KYO = {add: [30, -40, -140], sinadd: [60, 60, 50, 10]};
const IORI = {add: [50, 0, 170], mul: [170, 170, 170], sinadd: [95, 95, 95, 15]};
const EHNYD_FIRE = {add: [80, -40, -140], mul: [256, 256, 256], sinadd: [100, 100, 100, 15]};

export const HIT_PALETTES = Object.freeze({
  'kyo.aragami': freezeRecipe(35, KYO, 'Kyo-S.cns: Statedef1600 HitDef, Anim1600 elem9..11 / Anim1601 elem10..11'),
  'kyo.dokugami': freezeRecipe(35, KYO, 'Kyo-S.cns: Statedef1700 HitDef, Anim1700 elem10..11 / Anim1701 elem10'),
  'kyo.konokizu': freezeRecipe(60, KYO, 'Kyo-S.cns: Statedef1605 HitDef, elem6..7'),
  'kyo.yanosabi': freezeRecipe(50, KYO, 'Kyo-S.cns: Statedef1610 HitDef, elem7'),
  'kyo.tsumiyomi': freezeRecipe(35, KYO, 'Kyo-S.cns: Statedef1710 HitDef, elem5'),
  'kyo.batsuyomi': freezeRecipe(60, KYO, 'Kyo-S.cns: Statedef1720 HitDef, elem5; both mode branches'),
  'kyo.oniyaki': freezeRecipe(60, KYO, 'Kyo-S.cns: Statedef1100/1110 HitDef, elem3 onward'),
  'kyo.helper.3020': freezeRecipe(60, KYO, 'Kyo-H.cns: Statedef3020 HitDef; Orochinagi wave'),
  'kyo.helper.3205': freezeRecipe(60, KYO, 'Kyo-H.cns: Statedef3205 HitDef; Mushiki pillar'),
  'kyo.helper.3220': freezeRecipe(60, KYO, 'Kyo-H.cns: Statedef3220 HitDef; Mushiki body helper'),
  'kyo.mushiki.finish': freezeRecipe(90, KYO, 'Kyo-H.cns: Statedef3200/3210 HitDef, elem21..22'),
  // Damage is at1407 elem3 (tick25). TargetState1421 and its PalFX are at
  // elem3+1 (tick26), so the palette begins one source tick after that hit.
  'kyo.kototsuki.finish': freezeRecipe(60, KYO, 'Kyo-S.cns: Statedef1407 -> target1421 PalFX', {delay: 1}),

  'iori.yamiBarai': freezeRecipe(30, IORI, 'Iori-S.cns: Statedef1020 Projectile; both strength branches'),
  'iori.oniyaki': freezeRecipe(60, IORI, 'Iori-S.cns: Statedef1100/1110 HitDef'),
  // The finishing damage is3021 elem7/tick58. Target action3025 lasts60
  // ticks, then state3026 begins its30-tick PalFX: three source ticks later.
  'iori.yaotome.finish': freezeRecipe(30, IORI, 'Iori-H.cns: target3025 -> target3026 PalFX', {delay: 3}),

  'mai.ryuuenbu': freezeRecipe(30, EHNYD_FIRE, '98Mai/03_Specials.cns: Statedef1100/1110 HitDef, elem7'),
  'mai.hououNoMai': freezeRecipe(50, EHNYD_FIRE, '98Mai/04_DMs.cns: Statedef3102/3112/3152 HitDef'),
  'leona.vSlasher.finish': freezeRecipe(50, EHNYD_FIRE, '98Leona/04_DMs.cns: Statedef3011 HitDef; finish only'),
});

// All supported weak/strong variants above share the same palette recipe and
// duration. Their source action timing can differ, so use the observed action
// rather than guessing a variant from the button. Unknown/uncited attacks return
// null: Terry/Ryo energy attacks, Mai's fan/Hakuro, Iori's Aoi Hana, Kyo Nanase,
// Leona's Baltic/Moon Slasher, and capture contacts have no mapped target burn.
export function selectHitPalette(moveKey, {action, tick, helper, event, strong} = {}) {
  const key = String(moveKey || '');
  const character = key.split('.')[0];
  if (helper !== undefined && helper !== null) {
    return HIT_PALETTES[`${character}.helper.${Number(helper)}`] || null;
  }
  const a = Number(action), t = Number(tick);
  const within = (number, from, until) => a === number && t >= from && t < until;
  const choose = valid => valid ? HIT_PALETTES[key] : null;
  switch (key) {
    case 'kyo.aragami':
      return choose(within(1600, 12, 20) || within(1601, 14, 19));
    case 'kyo.dokugami':
      return choose(within(1700, 18, 24) || within(1701, 19, 22));
    case 'kyo.konokizu':
      return choose(within(1605, 8, 16));
    case 'kyo.yanosabi':
      return choose(within(1610, 11, 14));
    case 'kyo.tsumiyomi':
      return choose(within(1710, 11, 14));
    case 'kyo.batsuyomi':
      return choose(within(1720, 11, 16));
    case 'kyo.oniyaki':
      return choose(within(1100, 6, 23) || within(1110, 6, 26) || within(1112, 6, 32));
    case 'kyo.mushiki':
      // The93200 rendering adapter embeds source3220 helper hit cels at51/61.
      if (a === 3220 || a === 93200 && (t === 51 || t === 61)) return HIT_PALETTES['kyo.helper.3220'];
      return ((a === 3200 || a === 93200) && t >= 78 && t < 83 || within(3210, 80, 85))
        ? HIT_PALETTES['kyo.mushiki.finish'] : null;
    case 'kyo.kototsuki':
      return a === 1407 && (t === 25 || event === 'finish')
        ? HIT_PALETTES['kyo.kototsuki.finish'] : null;
    case 'iori.yamiBarai':
      // Only the projectile can contact; its owner may have left action1000.
      return HIT_PALETTES[key];
    case 'iori.oniyaki':
      return choose(within(1100, 6, 18) || within(1110, 6, 24));
    case 'iori.yaotome':
      return a === 3021 && (t === 58 || event === 'finish')
        ? HIT_PALETTES['iori.yaotome.finish'] : null;
    case 'mai.ryuuenbu':
      return choose(within(1100, 17, 21) || within(1110, 21, 26));
    case 'mai.hououNoMai':
      return choose([3102, 3112, 3152].includes(a));
    case 'leona.vSlasher':
      return [3011, 3041].includes(a) && (within(a, 1, 10) || event === 'finish')
        ? HIT_PALETTES['leona.vSlasher.finish'] : null;
    default:
      return null;
  }
}

// Optional target flame emissions, transcribed from each character's State-2.
// These are separate source sprites with ownpal=1, so do not recolor them with
// the victim's PalFX. Their lifetime comes from their own finite AIR action.
// Source modulo tests use the ATTACKER'S STATE TIME, not the victim PalFX age.
// Keep these literal conditions when implementing the source emission clock;
// they are data only and are not a claim to interpret arbitrary CNS variables.
const burnEmission = (actions, stateTimeModulo, extra = {}) => Object.freeze({
  actions: Object.freeze(actions),
  onMoveHit1: true,
  stateTimeModulo,
  targetMoveType: 'H',
  excludeTargetStateType: 'L',
  nativeX: Object.freeze({base: 20, randomModulo: 40, sign: -1}),
  nativeY: Object.freeze({base: -20, randomModulo: 90, sign: -1}),
  bind: 'target',
  bindTicks: 1,
  ownpal: 1,
  sprpriority: 5,
  layer: 'front',
  ...extra,
});

export const HIT_BURN_EFFECTS = Object.freeze({
  kyo: Object.freeze({
    source: 'Kyo-2-3.cns: State-2 var29/var30 and three Explod controllers',
    burst: burnEmission([6102, 6103, 6104], 2, {sourceCounter: Object.freeze([1, 8])}),
    tail: burnEmission([6100, 6101], 4, {sourceCounterMin: 1}),
    ground: Object.freeze({action: 6106, x: 0, y: 0, facing: -1, ownpal: 1, sprpriority: 2}),
  }),
  iori: Object.freeze({
    source: 'Iori-2-3.cns: State-2 var29/var30 and three Explod controllers',
    burst: burnEmission([6112, 6113, 6114], 2, {sourceCounter: Object.freeze([1, 8])}),
    tail: burnEmission([6110, 6111], 4, {sourceCounterMin: 1}),
    ground: Object.freeze({action: 6116, x: 0, y: 0, facing: -1, ownpal: 1, sprpriority: 2}),
  }),
});

export const HIT_BURN_SOURCE_RULES = Object.freeze({
  activation: 'var28=2 && MoveHit=1; ProjHitTime(1000)=1; listed custom target-state Time=1; source helpers may set parent var29/30 directly',
  counter: 'Set var30=1 on activation, then State-2 VarAdd increments while var30>=1',
  stop: 'non-burning MoveHit; opponent ctrl=1; opponent MoveType!=H; opponent StateType=L except state5100; opponent state5120; Iori additionally state3131',
  landing: 'target state5100/5614/5616/5690 at Time=1, or target state5611 with anim5610/5611/5615/5616 elem2',
  customTargetStarts: Object.freeze({kyo: Object.freeze([1421]), iori: Object.freeze([1321, 3026, 3067, 3130])}),
});
