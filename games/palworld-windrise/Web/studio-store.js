/**
 * Shared Studio Override Store for Pal Editor & Sound Editor.
 * Persists user customizations in localStorage so both editors and the main
 * Playable Game (`index.html`) stay live-synchronized without mutating static catalog files.
 */

export const PAL_OVERRIDES_KEY = 'palworld-windrise-custom-pals-v1';
export const SFX_OVERRIDES_KEY = 'palworld-windrise-custom-sfx-v1';

export const WORK_LABELS = Object.freeze({
  kindling: '불 피우기',
  watering: '관개',
  planting: '씨뿌리기',
  electricity: '발전',
  handiwork: '수작업',
  gathering: '채집',
  lumbering: '벌목',
  mining: '채광',
  medicine: '제약',
  cooling: '냉각',
  transport: '운반',
  ranch: '목장',
});

export const ELEMENT_LABELS = Object.freeze({
  neutral: '무속성',
  fire: '화염',
  water: '물',
  grass: '풀',
  electric: '번개',
  ice: '얼음',
  ground: '땅',
  dark: '어둠',
  dragon: '용',
});

function getStorage(storage) {
  if (storage) return storage;
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {}
  return null;
}

export function loadPalOverrides(storage) {
  const s = getStorage(storage);
  if (!s) return {};
  try {
    const raw = JSON.parse(s.getItem(PAL_OVERRIDES_KEY) || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

export function getPalOverride(id, storage) {
  if (!id) return null;
  const all = loadPalOverrides(storage);
  return all[id] || null;
}

export function savePalOverride(id, patch, storage) {
  const s = getStorage(storage);
  if (!s || !id || !patch) return false;
  try {
    const all = loadPalOverrides(s);
    all[id] = { ...patch, updatedAt: new Date().toISOString() };
    s.setItem(PAL_OVERRIDES_KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

export function deletePalOverride(id, storage) {
  const s = getStorage(storage);
  if (!s || !id) return false;
  try {
    const all = loadPalOverrides(s);
    delete all[id];
    s.setItem(PAL_OVERRIDES_KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

export function clearPalOverrides(storage) {
  const s = getStorage(storage);
  if (!s) return false;
  try {
    s.removeItem(PAL_OVERRIDES_KEY);
    return true;
  } catch {
    return false;
  }
}

export function formatWorkSummary(workLevels = {}) {
  const parts = Object.entries(workLevels)
    .filter(([, lv]) => Number(lv) > 0)
    .map(([k, lv]) => `${WORK_LABELS[k] || k} ${lv}`);
  return parts.length ? parts.join(' · ') : '없음';
}

export function formatElementLabel(elements = []) {
  if (!Array.isArray(elements) || !elements.length) return '미확인';
  return elements.map(e => ELEMENT_LABELS[e] || e).join(' · ');
}

export function applyPalMetadataOverride(basePal, override) {
  if (!override) return basePal;
  const elements = Array.isArray(override.elements) && override.elements.length ? override.elements : basePal.elements;
  const workLevels = override.workLevels && typeof override.workLevels === 'object' ? override.workLevels : basePal.workLevels;
  const workTypes = Object.entries(workLevels || {}).filter(([, lv]) => Number(lv) > 0).map(([k]) => k);
  const palette = Array.isArray(override.profile?.palette) && override.profile.palette.length >= 4
    ? override.profile.palette.map(n => Number(n) & 0xffffff)
    : basePal.palette;
  return {
    ...basePal,
    name: override.name || basePal.name,
    english: override.english || basePal.english,
    elements,
    element: formatElementLabel(elements),
    color: palette?.[0] ?? basePal.color,
    palette,
    hp: Number.isFinite(override.hp) ? Math.max(10, Math.min(2000, Math.round(override.hp))) : basePal.hp,
    speed: Number.isFinite(override.speed) ? Math.max(0.5, Math.min(8, Number(override.speed))) : basePal.speed,
    size: Number.isFinite(override.size) ? Math.max(0.4, Math.min(3.0, Number(override.size))) : basePal.size,
    workLevels,
    workTypes,
    work: formatWorkSummary(workLevels),
    partnerSkill: override.partnerSkill ?? basePal.partnerSkill,
    description: override.description ?? basePal.description,
    customSkill: override.customSkill || null,
    _customized: true,
  };
}

export function applyPalProfileOverride(baseProfile, override) {
  if (!override?.profile) return baseProfile;
  const o = override.profile;
  const next = { ...baseProfile, ...o };
  if (Array.isArray(o.palette) && o.palette.length >= 4) {
    next.palette = o.palette.slice(0, 4).map(v => Number(v) & 0xffffff);
  }
  if (o.family && o.family !== 'legacy') {
    delete next.legacy;
  }
  return next;
}

export function defaultBgmMix() {
  return {
    layers: {
      piano: { enabled: true, solo: false, gain: 1.0 },
      strings: { enabled: true, solo: false, gain: 1.0 },
      flute: { enabled: true, solo: false, gain: 0.95 },
      harp: { enabled: true, solo: false, gain: 0.92 },
      glass: { enabled: true, solo: false, gain: 0.95 },
      violin: { enabled: true, solo: false, gain: 0.90 },
      perc: { enabled: true, solo: false, gain: 0.88 },
    },
    eq: {
      enabled: true,
      bands: { sub: 1.5, lowMid: 0.5, mid: 0.0, presence: -1.5, air: 0.5 },
    },
    space: {
      reverb: 0.58,
      preDelayMs: 34,
      width: 1.15,
      warmth: 0.65,
    },
  };
}

export function defaultSfxOverrides() {
  return {
    version: 3,
    master: { volume: 0.78, power: 1.0, random: 0.06, reverb: 0.28, bgm: true },
    cues: {},
    bgmMix: defaultBgmMix(),
    customSynth: {
      name: '팰 스피어 공명 (어쿠스틱)',
      tone1: { enabled: true, type: 'sine', f1: 185, f2: 58, delay: 0, dur: 0.28, vol: 0.24, cutoff: 1400 },
      tone2: { enabled: true, type: 'triangle', f1: 392, f2: 587.3, delay: 0.04, dur: 0.48, vol: 0.16, cutoff: 2200 },
      noise: { enabled: true, bank: 'pink', delay: 0.01, dur: 0.26, vol: 0.20, hp: 520, lp: 2800 },
      chime: { enabled: true, notes: [523.25, 659.25, 783.99, 1046.5], step: 0.055, dur: 0.72, vol: 0.16 },
    },
  };
}

export function loadSfxOverrides(storage) {
  const base = defaultSfxOverrides();
  const s = getStorage(storage);
  if (!s) return base;
  try {
    const raw = JSON.parse(s.getItem(SFX_OVERRIDES_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return base;
    const rawSynth = raw.customSynth && typeof raw.customSynth === 'object' ? raw.customSynth : {};
    const sanitizeWave = w => (w === 'square' || !w ? 'triangle' : w);
    const tone1 = { ...base.customSynth.tone1, ...(rawSynth.tone1 || {}) };
    const tone2 = { ...base.customSynth.tone2, ...(rawSynth.tone2 || {}) };
    tone1.type = sanitizeWave(tone1.type);
    tone2.type = sanitizeWave(tone2.type);
    const rawBgm = raw.bgmMix && typeof raw.bgmMix === 'object' ? raw.bgmMix : {};
    const mergedLayers = {};
    for (const [k, def] of Object.entries(base.bgmMix.layers)) {
      const ov = rawBgm.layers?.[k];
      mergedLayers[k] = {
        enabled: ov?.enabled !== undefined ? Boolean(ov.enabled) : def.enabled,
        solo: ov?.solo !== undefined ? Boolean(ov.solo) : false,
        gain: Number.isFinite(Number(ov?.gain)) ? Math.max(0, Math.min(1.8, Number(ov.gain))) : def.gain,
      };
    }
    const mergedBands = {};
    for (const [k, defVal] of Object.entries(base.bgmMix.eq.bands)) {
      const v = Number(rawBgm.eq?.bands?.[k]);
      mergedBands[k] = Number.isFinite(v) ? Math.max(-12, Math.min(12, v)) : defVal;
    }
    const rawSpace = rawBgm.space && typeof rawBgm.space === 'object' ? rawBgm.space : {};
    const clampNum = (val, a, b, fb) => (Number.isFinite(Number(val)) ? Math.max(a, Math.min(b, Number(val))) : fb);
    return {
      ...base,
      master: { ...base.master, ...(raw.master || {}) },
      cues: raw.cues && typeof raw.cues === 'object' ? { ...raw.cues } : {},
      bgmMix: {
        layers: mergedLayers,
        eq: {
          enabled: rawBgm.eq?.enabled !== undefined ? Boolean(rawBgm.eq.enabled) : base.bgmMix.eq.enabled,
          bands: mergedBands,
        },
        space: {
          reverb: clampNum(rawSpace.reverb, 0, 1, base.bgmMix.space.reverb),
          preDelayMs: clampNum(rawSpace.preDelayMs, 0, 80, base.bgmMix.space.preDelayMs),
          width: clampNum(rawSpace.width, 0, 1.5, base.bgmMix.space.width),
          warmth: clampNum(rawSpace.warmth, 0, 1, base.bgmMix.space.warmth),
        },
      },
      customSynth: {
        ...base.customSynth,
        ...rawSynth,
        tone1,
        tone2,
        noise: { ...base.customSynth.noise, ...(rawSynth.noise || {}) },
        chime: { ...base.customSynth.chime, ...(rawSynth.chime || {}) },
      },
    };
  } catch {
    return base;
  }
}

export function saveSfxOverrides(cfg, storage) {
  const s = getStorage(storage);
  if (!s || !cfg) return false;
  try {
    s.setItem(SFX_OVERRIDES_KEY, JSON.stringify({ ...cfg, version: 3, updatedAt: new Date().toISOString() }));
    return true;
  } catch {
    return false;
  }
}

export function clearSfxOverrides(storage) {
  const s = getStorage(storage);
  if (!s) return false;
  try {
    s.removeItem(SFX_OVERRIDES_KEY);
    return true;
  } catch {
    return false;
  }
}
