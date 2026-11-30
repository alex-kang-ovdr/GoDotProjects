'use strict';

// PlayForge AudioLab — Game Audio Preset Catalog & Prompt Builder
// Stable Audio 3.0: Exploration / Building / Combat BGM & Ambience
// ElevenLabs SFX: Short Game Sound Effects (Exploration / Building / Combat / UI)

const CATEGORIES = [
  { id: 'exploration', label: '탐험', enLabel: 'Exploration', color: '#38bdf8', icon: '🧭' },
  { id: 'building', label: '건설', enLabel: 'Building', color: '#f59e0b', icon: '🔨' },
  { id: 'combat', label: '전투', enLabel: 'Combat', color: '#f43f5e', icon: '⚔️' },
  { id: 'ui', label: 'UI · 시스템', enLabel: 'UI & System', color: '#a78bfa', icon: '✨' },
];

const KINDS = [
  { id: 'bgm', label: 'BGM', provider: 'stability', defaultDuration: 60, maxDuration: 380, minDuration: 6 },
  { id: 'ambience', label: '환경음', provider: 'stability', defaultDuration: 45, maxDuration: 380, minDuration: 6 },
  { id: 'sfx', label: '짧은 효과음 (SFX)', provider: 'elevenlabs', defaultDuration: 1.5, maxDuration: 30, minDuration: 0.1 },
];

const PRESETS = [
  // =========================================================================
  // Stable Audio 3.0 — 탐험 (Exploration) BGM
  // =========================================================================
  {
    id: 'bgm-explore-forest',
    provider: 'stability',
    kind: 'bgm',
    category: 'exploration',
    title: '신비로운 고대 숲 탐험',
    subtitle: '서정적 플루트·하프·따뜻한 현악 패드',
    prompt: 'Lush fantasy exploration game BGM for an ancient glowing forest, gentle wooden flute melody, plucked Celtic harp arpeggios, warm legato strings, soft ambient pad, subtle organic hand percussion, wondrous and curious mood, clean modern game soundtrack mix, seamless loopable structure',
    bpm: 92,
    musicalKey: 'D Dorian',
    duration: 60,
    loopRecommended: true,
    tags: ['탐험', '숲', '오케스트라', '루프'],
    defaultSlot: 'exploration_bgm',
  },
  {
    id: 'bgm-explore-ruins',
    provider: 'stability',
    kind: 'bgm',
    category: 'exploration',
    title: '광활한 설원과 잊힌 유적',
    subtitle: '미니멀 피아노·에어리 신스·저음 첼로',
    prompt: 'Atmospheric open-world exploration game music for snowy mountain ruins, delicate felt piano motifs with spacious reverb, airy analog synth pads, deep resonant solo cello, distant crystalline bell harmonics, contemplative and vast adventure mood, steady tempo, loop-friendly game score',
    bpm: 84,
    musicalKey: 'A Minor',
    duration: 60,
    loopRecommended: true,
    tags: ['탐험', '설원', '유적', '피아노'],
    defaultSlot: 'exploration_bgm',
  },
  {
    id: 'bgm-explore-frontier',
    provider: 'stability',
    kind: 'bgm',
    category: 'exploration',
    title: '미지 행성·심우주 탐사',
    subtitle: '아날로그 신스·펄스 아르페지오·우주 텍스처',
    prompt: 'Sci-fi frontier exploration soundtrack, warm analog polysynth chords, subtle pulsing modular arpeggio, deep smooth sub bass, shimmering glass texture, awe-inspiring mysterious space discovery atmosphere, crisp studio production, seamless loopable video game BGM',
    bpm: 78,
    musicalKey: 'F Minor',
    duration: 60,
    loopRecommended: true,
    tags: ['탐험', 'SF', '신스', '미지'],
    defaultSlot: 'exploration_bgm',
  },
  {
    id: 'bgm-explore-dusk',
    provider: 'stability',
    kind: 'bgm',
    category: 'exploration',
    title: '황혼의 오픈월드 여정',
    subtitle: '어쿠스틱 기타·바이올린·경쾌한 행진 리듬',
    prompt: 'Uplifting RPG overworld adventure BGM at golden dusk, fingerpicked acoustic guitar, bright soaring solo violin, gentle snare brushes and bodhran pulse, warm French horn swells, hopeful frontier spirit, balanced game soundtrack mix, loopable arrangement',
    bpm: 102,
    musicalKey: 'G Major',
    duration: 60,
    loopRecommended: true,
    tags: ['탐험', '오픈월드', '어쿠스틱'],
    defaultSlot: 'exploration_bgm',
  },

  // =========================================================================
  // Stable Audio 3.0 — 건설 (Building / Base-Building) BGM
  // =========================================================================
  {
    id: 'bgm-build-cozy-base',
    provider: 'stability',
    kind: 'bgm',
    category: 'building',
    title: '따뜻한 거점 건설 · 크래프팅',
    subtitle: '마림바·어쿠스틱 기타·경쾌한 피치카토',
    prompt: 'Cozy base-building and crafting game BGM, playful wooden marimba pattern, warm acoustic guitar strumming, light pizzicato strings, gentle upright bass groove, soft shaker rhythm, cozy productive and creative atmosphere, uncluttered mix suitable for long gameplay sessions, seamless loop',
    bpm: 108,
    musicalKey: 'C Major',
    duration: 60,
    loopRecommended: true,
    tags: ['건설', '크래프팅', '마림바', '힐링'],
    defaultSlot: 'building_bgm',
  },
  {
    id: 'bgm-build-workshop',
    provider: 'stability',
    kind: 'bgm',
    category: 'building',
    title: '활기찬 공방 · 대장간 확장',
    subtitle: '리드미컬 타악·목관·피아노 모티프',
    prompt: 'Lively town building and workshop management game soundtrack, rhythmic woodblock and light anvil percussion pulse, cheerful clarinet and bassoon interplay, bouncy staccato piano chords, warm acoustic bass, industrious and optimistic mood, loopable game BGM',
    bpm: 114,
    musicalKey: 'G Major',
    duration: 60,
    loopRecommended: true,
    tags: ['건설', '공방', '마을', '경영'],
    defaultSlot: 'building_bgm',
  },
  {
    id: 'bgm-build-factory',
    provider: 'stability',
    kind: 'bgm',
    category: 'building',
    title: '자동화 공장 · 기지 설계',
    subtitle: '정교한 신스 시퀀스·글리치 퍼커션·로파이 그루브',
    prompt: 'Focused factory automation and sci-fi base construction game BGM, crisp rhythmic synth sequencer, clean muted electric guitar plucks, deep tight bass groove, subtle clockwork percussive ticks, intellectual flow-state energy, modern indie strategy soundtrack, loopable',
    bpm: 118,
    musicalKey: 'D Mixolydian',
    duration: 60,
    loopRecommended: true,
    tags: ['건설', '자동화', '전략', 'SF'],
    defaultSlot: 'building_bgm',
  },
  {
    id: 'bgm-build-citadel',
    provider: 'stability',
    kind: 'bgm',
    category: 'building',
    title: '성채 축조 · 전략 준비',
    subtitle: '중후한 첼로 오스티나토·프렌치 호른·팀파니',
    prompt: 'Strategic fortress building and defense preparation game music, steady low cello ostinato, noble French horn harmonies, measured frame drum and timpani groove, harpsichord accents, determined architectural tension without overwhelming combat chaos, seamless loop',
    bpm: 100,
    musicalKey: 'E Minor',
    duration: 60,
    loopRecommended: true,
    tags: ['건설', '전략', '성채', '오케스트라'],
    defaultSlot: 'building_bgm',
  },

  // =========================================================================
  // Stable Audio 3.0 — 전투 (Combat / Boss) BGM
  // =========================================================================
  {
    id: 'bgm-combat-skirmish',
    provider: 'stability',
    kind: 'bgm',
    category: 'combat',
    title: '긴박한 필드 교전',
    subtitle: '빠른 현악 오스티나토·타격감 강한 드럼·브라스',
    prompt: 'High-energy action RPG skirmish combat BGM, driving 16th-note staccato string ostinato, punchy war drums and modern hybrid percussion, aggressive low brass stabs, electric cello lead melody, urgent adrenaline rush, crisp punchy game mix, seamless loopable battle track',
    bpm: 142,
    musicalKey: 'D Minor',
    duration: 60,
    loopRecommended: true,
    tags: ['전투', '교전', '타격감', '오케스트라'],
    defaultSlot: 'combat_bgm',
  },
  {
    id: 'bgm-combat-boss',
    provider: 'stability',
    kind: 'bgm',
    category: 'combat',
    title: '대규모 보스전 오케스트라',
    subtitle: '웅장한 코러스·타이코 드럼·금관 팡파르',
    prompt: 'Epic colossal boss fight game soundtrack, thundering taiko drums and orchestral timpani, massive brass fanfare, rapid aggressive violin runs, dramatic wordless choir swells, intense dark heroic tension, blockbuster action game production, loopable climax structure',
    bpm: 150,
    musicalKey: 'C Minor',
    duration: 90,
    loopRecommended: true,
    tags: ['전투', '보스전', '웅장함', '코러스'],
    defaultSlot: 'combat_bgm',
  },
  {
    id: 'bgm-combat-cyber',
    provider: 'stability',
    kind: 'bgm',
    category: 'combat',
    title: '하이브리드 아레나 전투',
    subtitle: '디스토션 신스 베이스·브레이크비트·메탈 기타',
    prompt: 'Intense cyberpunk hybrid arena combat music, gritty distorted reese synth bass, slamming industrial breakbeat drums, razor-sharp palm-muted electric guitar riffs, urgent arpeggiated synth lead, high-octane competitive shooter energy, tight modern mix, loopable',
    bpm: 138,
    musicalKey: 'F# Minor',
    duration: 60,
    loopRecommended: true,
    tags: ['전투', '하이브리드', '신스', '아레나'],
    defaultSlot: 'combat_bgm',
  },

  // =========================================================================
  // Stable Audio 3.0 — 환경음 (Ambience)
  // =========================================================================
  {
    id: 'amb-explore-forest',
    provider: 'stability',
    kind: 'ambience',
    category: 'exploration',
    title: '고대 숲 바람 · 새소리 · 시냇물',
    subtitle: '탐험용 자연 스테레오 환경음',
    prompt: 'Continuous natural forest ambience for game exploration, gentle breeze rustling through dense leaves, distant soft woodland birds chirping occasionally, subtle babbling brook far away, no music, no voices, realistic stereo field recording, seamless loopable background bed',
    duration: 45,
    loopRecommended: true,
    tags: ['환경음', '탐험', '숲', '자연'],
    defaultSlot: 'exploration_ambience',
  },
  {
    id: 'amb-explore-cavern',
    provider: 'stability',
    kind: 'ambience',
    category: 'exploration',
    title: '지하 동굴 · 물방울 · 저주파 울림',
    subtitle: '던전/유적 탐사 공간감 환경음',
    prompt: 'Deep underground cavern ambience for dungeon exploration, subtle hollow subterranean wind draft, sparse echoing water droplets splashing in distant pools, very low eerie stone room tone, no music, no voices, cinematic stereo game ambience, seamless loop',
    duration: 45,
    loopRecommended: true,
    tags: ['환경음', '탐험', '동굴', '던전'],
    defaultSlot: 'exploration_ambience',
  },
  {
    id: 'amb-explore-campfire',
    provider: 'stability',
    kind: 'ambience',
    category: 'exploration',
    title: '밤 야영지 · 모닥불 · 귀뚜라미',
    subtitle: '휴식 및 야간 탐험 환경음',
    prompt: 'Cozy night wilderness camp ambience, warm crackling wooden campfire with soft popping embers, gentle nighttime crickets in the grass, light evening breeze, no music, no talking, high-fidelity stereo game environment loop',
    duration: 45,
    loopRecommended: true,
    tags: ['환경음', '탐험', '야간', '모닥불'],
    defaultSlot: 'exploration_ambience',
  },
  {
    id: 'amb-build-forge',
    provider: 'stability',
    kind: 'ambience',
    category: 'building',
    title: '대장간 화로 · 원경 망치질 · 풀무',
    subtitle: '건설/크래프팅 거점 작업장 환경음',
    prompt: 'Medieval blacksmith and base workshop ambience, warm roaring hearth fire crackle, subtle distant rhythmic hammering on metal and timber carpentry, soft leather bellows air puff, no music, no speech, natural stereo background loop for building mode',
    duration: 45,
    loopRecommended: true,
    tags: ['환경음', '건설', '대장간', '공방'],
    defaultSlot: 'building_ambience',
  },
  {
    id: 'amb-build-machinery',
    provider: 'stability',
    kind: 'ambience',
    category: 'building',
    title: '기계 공방 · 톱니바퀴 · 증기 밸브',
    subtitle: '자동화/스팀펑크 거점 환경음',
    prompt: 'Steady industrial base-building workshop ambience, smooth turning clockwork gears, soft rhythmic mechanical hum, occasional gentle steam valve hiss in the background, warm resonant hall acoustics, no music, no voices, seamless stereo loop',
    duration: 45,
    loopRecommended: true,
    tags: ['환경음', '건설', '기계', '공장'],
    defaultSlot: 'building_ambience',
  },
  {
    id: 'amb-combat-battlefield',
    provider: 'stability',
    kind: 'ambience',
    category: 'combat',
    title: '전장 원경 포성 · 불꽃 · 거친 바람',
    subtitle: '전투 아레나 긴장감 배경 환경음',
    prompt: 'Tense outdoor battlefield ambience for game combat, gusty smoky wind sweeping across stone ruins, crackling fires nearby, muffled distant siege thunder and low sub rumble, no music, no dialogue, wide stereo field recording, seamless loopable bed',
    duration: 45,
    loopRecommended: true,
    tags: ['환경음', '전투', '전장', '폭풍'],
    defaultSlot: 'combat_ambience',
  },

  // =========================================================================
  // ElevenLabs SFX — 짧은 게임 효과음 (Short Game SFX)
  // =========================================================================
  {
    id: 'sfx-explore-footstep',
    provider: 'elevenlabs',
    kind: 'sfx',
    category: 'exploration',
    title: '잔디·흙 발소리',
    subtitle: '짧은 원샷 이동 폴리가구',
    prompt: 'Single crisp footstep on dry grass and packed forest dirt trail, clean foley game sound effect, close mic, dry acoustic, no reverb tail',
    duration: 0.6,
    promptInfluence: 0.45,
    loop: false,
    tags: ['효과음', '탐험', '발소리'],
    defaultSlot: 'sfx_pad_1',
  },
  {
    id: 'sfx-explore-chest',
    provider: 'elevenlabs',
    kind: 'sfx',
    category: 'exploration',
    title: '보물상자 열기 + 반짝임',
    subtitle: '나무 경첩 + 마법 보상 차임',
    prompt: 'Heavy wooden treasure chest latch clicks open with a short creak, followed immediately by a bright magical shimmering chime reward sound, clean RPG game SFX',
    duration: 2.2,
    promptInfluence: 0.4,
    loop: false,
    tags: ['효과음', '탐험', '보상', '상자'],
    defaultSlot: 'sfx_pad_2',
  },
  {
    id: 'sfx-explore-door',
    provider: 'elevenlabs',
    kind: 'sfx',
    category: 'exploration',
    title: '고대 석문 열림',
    subtitle: '묵직한 돌 마찰 + 저음 착지',
    prompt: 'Heavy ancient stone dungeon door grinding open smoothly and locking into place with a deep low resonant thud, game sound effect',
    duration: 2.8,
    promptInfluence: 0.4,
    loop: false,
    tags: ['효과음', '탐험', '문', '유적'],
    defaultSlot: 'sfx_pad_3',
  },
  {
    id: 'sfx-build-place',
    provider: 'elevenlabs',
    kind: 'sfx',
    category: 'building',
    title: '건물·블록 배치 착지음',
    subtitle: '묵직한 목재/석재 스냅 + 팝',
    prompt: 'Satisfying game building placement sound effect, crisp tactile snap followed by a solid wooden and stone block thud settling firmly onto ground, clean studio mix',
    duration: 0.9,
    promptInfluence: 0.5,
    loop: false,
    tags: ['효과음', '건설', '배치', '블록'],
    defaultSlot: 'sfx_pad_4',
  },
  {
    id: 'sfx-build-gather',
    provider: 'elevenlabs',
    kind: 'sfx',
    category: 'building',
    title: '목재·광석 채집 타격',
    subtitle: '도끼/곡괭이 타격 + 파편 튀김',
    prompt: 'Sharp pickaxe strike hitting stone and wood resource node with crisp flying debris chips, punchy survival crafting game SFX, dry mix',
    duration: 0.8,
    promptInfluence: 0.45,
    loop: false,
    tags: ['효과음', '건설', '채집', '타격'],
    defaultSlot: 'sfx_pad_5',
  },
  {
    id: 'sfx-build-complete',
    provider: 'elevenlabs',
    kind: 'sfx',
    category: 'building',
    title: '건설 완료 망치질 + 팡파르',
    subtitle: '두 번의 망치질 후 밝은 완성 차임',
    prompt: 'Two crisp carpenter hammer hits on wood followed by a warm triumphant acoustic marimba and brass completion chime, strategy game construction finished SFX',
    duration: 2.4,
    promptInfluence: 0.4,
    loop: false,
    tags: ['효과음', '건설', '완성', '팡파르'],
    defaultSlot: 'sfx_pad_6',
  },
  {
    id: 'sfx-combat-sword',
    provider: 'elevenlabs',
    kind: 'sfx',
    category: 'combat',
    title: '강철 검 휘두르기 (Whoosh)',
    subtitle: '날카로운 공기 가름 + 금속 엣지',
    prompt: 'Fast razor-sharp steel sword slash through air with crisp metallic ring whoosh, punchy action game combat SFX, tight transient',
    duration: 0.6,
    promptInfluence: 0.5,
    loop: false,
    tags: ['효과음', '전투', '검격', 'Whoosh'],
    defaultSlot: 'sfx_pad_7',
  },
  {
    id: 'sfx-combat-parry',
    provider: 'elevenlabs',
    kind: 'sfx',
    category: 'combat',
    title: '금속 방패 패링 충돌',
    subtitle: '날카로운 스파크 + 묵직한 공명',
    prompt: 'High-impact metallic sword-on-shield parry clang with bright sparkling steel resonance and tight sub punch, action RPG combat SFX',
    duration: 1.1,
    promptInfluence: 0.45,
    loop: false,
    tags: ['효과음', '전투', '패링', '충돌'],
    defaultSlot: 'sfx_pad_8',
  },
  {
    id: 'sfx-combat-fireball',
    provider: 'elevenlabs',
    kind: 'sfx',
    category: 'combat',
    title: '화염구 시전 · 폭발',
    subtitle: '불꽃 발사 슈욱 + 묵직한 폭발음',
    prompt: 'Magical fireball whoosh launch quickly igniting into a punchy fiery explosion impact with crackling embers, fantasy combat game SFX',
    duration: 2.0,
    promptInfluence: 0.4,
    loop: false,
    tags: ['효과음', '전투', '마법', '폭발'],
    defaultSlot: 'sfx_pad_9',
  },
  {
    id: 'sfx-ui-click',
    provider: 'elevenlabs',
    kind: 'sfx',
    category: 'ui',
    title: '깔끔한 UI 버튼 클릭',
    subtitle: '촉각적 미니멀 UI 틱/팝',
    prompt: 'Clean tactile modern video game UI button confirm click, subtle warm wooden glass pop, ultra short crisp transient, zero background noise',
    duration: 0.5,
    promptInfluence: 0.55,
    loop: false,
    tags: ['효과음', 'UI', '클릭'],
    defaultSlot: 'sfx_pad_1',
  },
  {
    id: 'sfx-ui-levelup',
    provider: 'elevenlabs',
    kind: 'sfx',
    category: 'ui',
    title: '레벨업 · 업적 달성 차임',
    subtitle: '화사한 상승 아르페지오 + 신스 글로우',
    prompt: 'Bright uplifting RPG level-up notification jingle, ascending crystalline harp and warm bell triad chord with subtle golden shimmer tail',
    duration: 2.5,
    promptInfluence: 0.38,
    loop: false,
    tags: ['효과음', 'UI', '레벨업', '보상'],
    defaultSlot: 'sfx_pad_2',
  },
];

const MIXER_SLOTS = [
  { id: 'exploration_bgm', label: '탐험 BGM', state: 'exploration', layer: 'bgm' },
  { id: 'exploration_ambience', label: '탐험 환경음', state: 'exploration', layer: 'ambience' },
  { id: 'building_bgm', label: '건설 BGM', state: 'building', layer: 'bgm' },
  { id: 'building_ambience', label: '건설 환경음', state: 'building', layer: 'ambience' },
  { id: 'combat_bgm', label: '전투 BGM', state: 'combat', layer: 'bgm' },
  { id: 'combat_ambience', label: '전투 환경음', state: 'combat', layer: 'ambience' },
  ...Array.from({ length: 9 }, (_, i) => ({
    id: `sfx_pad_${i + 1}`,
    label: `SFX 패드 ${i + 1}`,
    state: 'sfx',
    layer: 'sfx',
    shortcut: String(i + 1),
  })),
];

const VALID_SLOT_IDS = new Set(MIXER_SLOTS.map(s => s.id));

function buildEnhancedPrompt(input = {}) {
  const base = String(input.prompt || '').trim();
  const provider = input.provider === 'elevenlabs' ? 'elevenlabs' : 'stability';
  const kind = ['bgm', 'ambience', 'sfx'].includes(input.kind) ? input.kind : (provider === 'elevenlabs' ? 'sfx' : 'bgm');
  const extras = [];

  if (provider === 'stability') {
    if (kind === 'bgm') {
      const bpm = Number(input.bpm);
      if (Number.isFinite(bpm) && bpm >= 40 && bpm <= 220 && !/\bbpm\b/i.test(base)) {
        extras.push(`${Math.round(bpm)} BPM`);
      }
      const key = String(input.musicalKey || '').trim();
      if (key && !base.toLowerCase().includes(key.toLowerCase())) {
        extras.push(`key of ${key}`);
      }
      if (input.loopFriendly && !/loop/i.test(base)) {
        extras.push('seamless loopable game soundtrack');
      }
      if (input.instrumentalOnly !== false && !/no vocal|instrumental/i.test(base)) {
        extras.push('instrumental game BGM');
      }
    } else if (kind === 'ambience') {
      if (!/no music/i.test(base)) extras.push('no music, no speech');
      if (input.loopFriendly && !/loop/i.test(base)) extras.push('seamless loopable stereo field ambience');
    }
  } else {
    // ElevenLabs SFX prompt has a 450-character limit — keep additions compact!
    if (input.dryMix && !/dry|no reverb/i.test(base)) {
      extras.push('clean dry game SFX');
    }
  }

  let combined = extras.length ? `${base}, ${extras.join(', ')}` : base;
  if (provider === 'elevenlabs' && combined.length > 450) {
    combined = base.slice(0, 450);
  } else if (provider === 'stability' && combined.length > 10000) {
    combined = combined.slice(0, 10000);
  }
  return combined;
}

function getPresetById(id) {
  return PRESETS.find(p => p.id === id) || null;
}

module.exports = {
  CATEGORIES,
  KINDS,
  PRESETS,
  MIXER_SLOTS,
  VALID_SLOT_IDS,
  buildEnhancedPrompt,
  getPresetById,
};
