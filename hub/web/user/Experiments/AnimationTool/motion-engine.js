// PlayForge Motion Studio — Engine-Agnostic JavaScript Animation Kernel & Live Sync Bridge
// 순수 Vanilla JS (외부 의존성 0): 17-본 휴머노이드 릭, Cubic Hermite 커브 평가기,
// Motion Network 블렌딩, Event Timeline 행동/임펄스 시뮬레이션, 3D 원근 캔버스 렌더러,
// BroadcastChannel + WebSocket 실시간 멀티-엔진 동기화(MotionSync Protocol v1).

export const SYNC_CHANNEL_NAME = 'playforge-motion-sync-v1';

export const BONES = [
  { id: 'Root', parent: null, offset: [0, 0, 0], depth: 0 },
  { id: 'Hips', parent: 'Root', offset: [0, 0.96, 0], depth: 1 },
  { id: 'Spine', parent: 'Hips', offset: [0, 0.22, 0], depth: 2 },
  { id: 'Chest', parent: 'Spine', offset: [0, 0.24, 0], depth: 3 },
  { id: 'Neck', parent: 'Chest', offset: [0, 0.16, 0], depth: 4 },
  { id: 'Head', parent: 'Neck', offset: [0, 0.17, 0], depth: 5 },
  { id: 'UpperArm_L', parent: 'Chest', offset: [-0.24, 0.12, 0], depth: 4 },
  { id: 'LowerArm_L', parent: 'UpperArm_L', offset: [-0.04, -0.28, 0], depth: 5 },
  { id: 'Hand_L', parent: 'LowerArm_L', offset: [-0.02, -0.25, 0], depth: 6 },
  { id: 'UpperArm_R', parent: 'Chest', offset: [0.24, 0.12, 0], depth: 4 },
  { id: 'LowerArm_R', parent: 'UpperArm_R', offset: [0.04, -0.28, 0], depth: 5 },
  { id: 'Hand_R', parent: 'LowerArm_R', offset: [0.02, -0.25, 0], depth: 6 },
  { id: 'UpperLeg_L', parent: 'Hips', offset: [-0.12, -0.04, 0], depth: 2 },
  { id: 'LowerLeg_L', parent: 'UpperLeg_L', offset: [0, -0.44, 0], depth: 3 },
  { id: 'Foot_L', parent: 'LowerLeg_L', offset: [0, -0.44, 0.08], depth: 4 },
  { id: 'UpperLeg_R', parent: 'Hips', offset: [0.12, -0.04, 0], depth: 2 },
  { id: 'LowerLeg_R', parent: 'UpperLeg_R', offset: [0, -0.44, 0], depth: 3 },
  { id: 'Foot_R', parent: 'LowerLeg_R', offset: [0, -0.44, 0.08], depth: 4 },
];

export const ENGINE_PROFILES = {
  generic: {
    id: 'generic',
    label: 'Generic / glTF 2.0',
    upAxis: 'Y-Up (Right-Handed)',
    unit: 'meters (1.0)',
    scale: 1,
    transport: 'WebSocket JSON / glTF Stream',
    transformPosition: ([x, y, z]) => [r3(x), r3(y), r3(z)],
  },
  unreal: {
    id: 'unreal',
    label: 'Unreal Engine (Live Link)',
    upAxis: 'Z-Up (Left-Handed)',
    unit: 'centimeters (100.0)',
    scale: 100,
    transport: 'Live Link WebSocket / Control Rig',
    transformPosition: ([x, y, z]) => [r3(z * 100), r3(x * 100), r3(y * 100)],
  },
  unity: {
    id: 'unity',
    label: 'Unity (Playables / Humanoid)',
    upAxis: 'Y-Up (Left-Handed)',
    unit: 'meters (1.0)',
    scale: 1,
    transport: 'WebSocket / Editor Bridge',
    transformPosition: ([x, y, z]) => [r3(-x), r3(y), r3(z)],
  },
  roblox: {
    id: 'roblox',
    label: 'Roblox (Motor6D Bridge)',
    upAxis: 'Y-Up (Right-Handed)',
    unit: 'studs (3.57)',
    scale: 3.57,
    transport: 'HTTP/WS Local Studio Plugin',
    transformPosition: ([x, y, z]) => [r3(x * 3.57), r3(y * 3.57), r3(z * 3.57)],
  },
  custom: {
    id: 'custom',
    label: 'Custom C++ / Rust / WebGPU',
    upAxis: 'Configurable Basis Matrix',
    unit: 'meters (1.0)',
    scale: 1,
    transport: 'WebSocket / WebRTC DataChannel',
    transformPosition: ([x, y, z]) => [r3(x), r3(y), r3(z)],
  },
};

function r3(v) {
  return Math.round(v * 1000) / 1000;
}

export function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function degToRad(d) {
  return (d * Math.PI) / 180;
}

export function createDefaultState() {
  return {
    mode: 'asset', // 'asset' | 'network' | 'events' | 'review'
    selectedClip: 'Walk_Fwd',
    selectedBone: 'UpperLeg_L',
    selectedProperty: 'rotation',
    selectedAxis: 'x',
    curveView: 'Curves', // 'Curves' | 'Dope Sheet'
    frame: 20,
    duration: 60,
    fps: 30,
    playing: true,
    playbackRate: 1,
    ghost: true,
    rig: true,
    path: true,
    engineProfile: 'generic',
    liveSyncEnabled: true,
    wsUrl: 'ws://127.0.0.1:9420/motion-sync',
    selectedNode: 'Locomotion',
    selectedEvent: 'Push',
    reviewStep: 2,
    reviewBranch: 'Main / b000',
    reviewPreviewDelta: null,
    params: {
      speed: 2.2,
      turn: 0.1,
      blend: 0.65,
      footIk: 0.85,
      stateRequest: 'Walk',
    },
    clips: {
      Walk_Fwd: {
        name: 'Walk_Fwd',
        frames: 60,
        fps: 30,
        kind: 'LOOP',
        channels: 8,
        tracks: {
          'UpperLeg_L.rotation.x': [
            { frame: 0, value: -24, interp: 'cubic', inTan: 0, outTan: 1.2 },
            { frame: 20, value: 12, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 30, value: 28, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 45, value: -4, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 60, value: -24, interp: 'cubic', inTan: -1.2, outTan: 0 },
          ],
          'UpperLeg_R.rotation.x': [
            { frame: 0, value: 28, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 15, value: -4, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 30, value: -24, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 45, value: 12, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 60, value: 28, interp: 'cubic', inTan: 0, outTan: 0 },
          ],
          'UpperArm_L.rotation.x': [
            { frame: 0, value: 18, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 30, value: -18, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 60, value: 18, interp: 'cubic', inTan: 0, outTan: 0 },
          ],
          'UpperArm_R.rotation.x': [
            { frame: 0, value: -18, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 30, value: 18, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 60, value: -18, interp: 'cubic', inTan: 0, outTan: 0 },
          ],
        },
      },
      Run_Fwd: {
        name: 'Run_Fwd',
        frames: 40,
        fps: 30,
        kind: 'LOOP',
        channels: 8,
        tracks: {
          'UpperLeg_L.rotation.x': [
            { frame: 0, value: -42, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 12, value: 26, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 20, value: 46, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 32, value: -18, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 40, value: -42, interp: 'cubic', inTan: 0, outTan: 0 },
          ],
        },
      },
      Idle: {
        name: 'Idle',
        frames: 90,
        fps: 30,
        kind: 'LOOP',
        channels: 2,
        tracks: {
          'UpperLeg_L.rotation.x': [
            { frame: 0, value: -2, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 45, value: 2, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 90, value: -2, interp: 'cubic', inTan: 0, outTan: 0 },
          ],
        },
      },
      Turn_Left: {
        name: 'Turn_Left',
        frames: 32,
        fps: 30,
        kind: 'TURN',
        channels: 6,
        tracks: {
          'UpperLeg_L.rotation.x': [
            { frame: 0, value: -6, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 16, value: 22, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 32, value: -6, interp: 'cubic', inTan: 0, outTan: 0 },
          ],
        },
      },
      Jump: {
        name: 'Jump',
        frames: 48,
        fps: 30,
        kind: 'ACTION',
        channels: 5,
        tracks: {
          'UpperLeg_L.rotation.x': [
            { frame: 0, value: -10, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 10, value: 38, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 24, value: -26, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 38, value: 18, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 48, value: 0, interp: 'cubic', inTan: 0, outTan: 0 },
          ],
        },
      },
      Land: {
        name: 'Land',
        frames: 18,
        fps: 30,
        kind: 'ACTION',
        channels: 5,
        tracks: {
          'UpperLeg_L.rotation.x': [
            { frame: 0, value: 30, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 7, value: 44, interp: 'cubic', inTan: 0, outTan: 0 },
            { frame: 18, value: 0, interp: 'cubic', inTan: 0, outTan: 0 },
          ],
        },
      },
    },
    nodes: [
      { id: 'Idle', type: 'CLIP', x: 34, y: 24, subtitle: 'Idle · loop', weight: 0.12 },
      { id: 'Walk_Fwd', type: 'CLIP', x: 34, y: 102, subtitle: 'Walk_Fwd · loop', weight: 0.72 },
      { id: 'Run_Fwd', type: 'CLIP', x: 34, y: 180, subtitle: 'Run_Fwd · loop', weight: 0.16 },
      { id: 'Speed', type: 'FLOAT', x: 34, y: 258, subtitle: '2.20 live input', weight: 1 },
      { id: 'Locomotion', type: 'BLEND SPACE', x: 255, y: 92, subtitle: 'Idle / Walk / Run', weight: 1 },
      { id: 'Upper Body', type: 'LAYER', x: 486, y: 36, subtitle: 'Aim · weight 0.65', weight: 0.65 },
      { id: 'Foot IK', type: 'IK', x: 486, y: 162, subtitle: 'L / R foot chain', weight: 0.85 },
      { id: 'Final Pose', type: 'OUTPUT', x: 702, y: 100, subtitle: 'Live Stream Pose', weight: 1 },
    ],
    edges: [
      ['Idle', 'Locomotion'],
      ['Walk_Fwd', 'Locomotion'],
      ['Run_Fwd', 'Locomotion'],
      ['Speed', 'Locomotion'],
      ['Locomotion', 'Upper Body'],
      ['Upper Body', 'Foot IK'],
      ['Foot IK', 'Final Pose'],
    ],
    events: [
      { id: 'Stabilise', kind: 'Behaviour', track: 'Behaviour / Balance', start: 0, end: 180, strength: 0.65, active: true, color: 'sage' },
      { id: 'Push', kind: 'Force', track: 'External Force', start: 48, end: 72, strength: 0.65, active: true, color: 'amber' },
      { id: 'Reach', kind: 'Behaviour', track: 'Behaviour / Action', start: 59, end: 98, strength: 0.72, active: true, color: 'violet' },
      { id: 'Recover', kind: 'Behaviour', track: 'Behaviour / Action', start: 102, end: 172, strength: 0.80, active: true, color: 'violet' },
    ],
    journal: [
      { id: 'c000', rev: 'r0', actor: 'USER', title: '초기 문서', op: 'baseline', changes: 0, diff: [], params: { speed: 2.2, pushStart: 48, pushEnd: 60, strength: 0.55 } },
      { id: 'c001', rev: 'r1', actor: 'AGENT', title: '01 · 모션 기본값 조절', op: 'motion.apply_commands', changes: 2, diff: [{ key: 'param.speed', before: '2.20', after: '3.40' }, { key: 'param.blend', before: '0.65', after: '0.72' }], params: { speed: 3.4, pushStart: 48, pushEnd: 60, strength: 0.55 } },
      { id: 'c002', rev: 'r2', actor: 'AGENT', title: '02 · 충격 이벤트 편집', op: 'motion.apply_commands', changes: 2, diff: [{ key: 'event.push.end', before: '60', after: '72' }, { key: 'event.push.strength', before: '0.55', after: '0.65' }], params: { speed: 3.4, pushStart: 48, pushEnd: 72, strength: 0.65 } },
      { id: 'c003', rev: 'r3', actor: 'AGENT', title: '03 · 물리 회복 강도 조절', op: 'motion.apply_commands', changes: 2, diff: [{ key: 'event.recover.strength', before: '0.70', after: '0.82' }, { key: 'ik.knee_limit', before: '35°', after: '40°' }], params: { speed: 3.4, pushStart: 48, pushEnd: 72, strength: 0.65 } },
      { id: 'c004', rev: 'r4', actor: 'AGENT', title: '04 · 회복 전이 정리', op: 'motion.apply_commands', changes: 2, diff: [{ key: 'transition.air_recover', before: '0.18s', after: '0.28s' }, { key: 'sync.delta_hz', before: '30', after: '60' }], params: { speed: 3.4, pushStart: 48, pushEnd: 72, strength: 0.65 } },
    ],
  };
}

export function getTrackKeys(state) {
  const clip = state.clips[state.selectedClip] || state.clips.Walk_Fwd;
  const trackKey = `${state.selectedBone}.${state.selectedProperty}.${state.selectedAxis}`;
  if (!clip.tracks[trackKey]) {
    clip.tracks[trackKey] = [
      { frame: 0, value: 0, interp: 'cubic', inTan: 0, outTan: 0 },
      { frame: Math.round(clip.frames * 0.35), value: 14, interp: 'cubic', inTan: 0, outTan: 0 },
      { frame: Math.round(clip.frames * 0.7), value: -10, interp: 'cubic', inTan: 0, outTan: 0 },
      { frame: clip.frames, value: 0, interp: 'cubic', inTan: 0, outTan: 0 },
    ];
  }
  return clip.tracks[trackKey];
}

export function evaluateTrack(keys, frame) {
  if (!keys || keys.length === 0) return 0;
  const sorted = [...keys].sort((a, b) => a.frame - b.frame);
  if (frame <= sorted[0].frame) return sorted[0].value;
  if (frame >= sorted[sorted.length - 1].frame) return sorted[sorted.length - 1].value;

  for (let i = 0; i < sorted.length - 1; i++) {
    const k0 = sorted[i];
    const k1 = sorted[i + 1];
    if (frame >= k0.frame && frame <= k1.frame) {
      const span = Math.max(0.0001, k1.frame - k0.frame);
      const t = (frame - k0.frame) / span;
      if (k0.interp === 'step') return k0.value;
      if (k0.interp === 'linear') return k0.value + (k1.value - k0.value) * t;
      // Cubic Hermite interpolation
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      const m0 = (Number(k0.outTan) || 0) * span;
      const m1 = (Number(k1.inTan) || 0) * span;
      return h00 * k0.value + h10 * m0 + h01 * k1.value + h11 * m1;
    }
  }
  return sorted[sorted.length - 1].value;
}

export function computeLocomotionWeights(speed) {
  const s = clamp(Number(speed) || 0, 0, 6);
  const idle = clamp(1 - s / 1.8, 0, 1);
  const run = clamp((s - 2.2) / 2.6, 0, 1);
  const walk = clamp(1 - idle - run, 0, 1);
  const sum = idle + walk + run || 1;
  return { idle: idle / sum, walk: walk / sum, run: run / sum };
}

export function evaluatePose(state, frameOverride = null) {
  const f = frameOverride !== null ? frameOverride : state.frame;
  const clip = state.clips[state.selectedClip] || state.clips.Walk_Fwd;
  const normT = (f / Math.max(1, clip.frames)) * Math.PI * 2;
  const rot = {};
  for (const b of BONES) rot[b.id] = [0, 0, 0];

  let hipLift = 0;
  let hipShiftZ = 0;
  let hipShiftX = 0;
  let impulseMag = 0;
  let reachWeight = 0;
  let recoverWeight = 0;

  if (state.mode === 'asset') {
    const customLegL = evaluateTrack(clip.tracks['UpperLeg_L.rotation.x'], f % Math.max(1, clip.frames));
    const amp = state.selectedClip === 'Idle' ? 0.14 : state.selectedClip === 'Run_Fwd' ? 1.55 : state.selectedClip === 'Jump' ? 1.25 : 1.0;

    if (state.selectedClip === 'Jump') {
      const p = clamp(f / Math.max(1, clip.frames), 0, 1);
      hipLift = Math.sin(p * Math.PI) * 0.44 - (p < 0.2 ? Math.sin((p / 0.2) * Math.PI) * 0.1 : 0);
      rot.UpperLeg_L[0] = customLegL;
      rot.UpperLeg_R[0] = customLegL * 0.85;
      rot.LowerLeg_L[0] = -Math.abs(customLegL) * 0.9 - 12;
      rot.LowerLeg_R[0] = -Math.abs(customLegL) * 0.85 - 12;
      rot.UpperArm_L[0] = -customLegL * 1.1;
      rot.UpperArm_R[0] = -customLegL * 1.1;
      rot.UpperArm_L[2] = -24 - Math.sin(p * Math.PI) * 32;
      rot.UpperArm_R[2] = 24 + Math.sin(p * Math.PI) * 32;
    } else if (state.selectedClip === 'Idle') {
      hipLift = Math.sin(normT) * 0.018;
      rot.Spine[0] = Math.sin(normT) * 2.5;
      rot.Chest[1] = Math.sin(normT * 0.5) * 4;
      rot.UpperLeg_L[0] = customLegL;
      rot.UpperLeg_R[0] = -customLegL;
      rot.UpperArm_L[2] = -10;
      rot.UpperArm_R[2] = 10;
    } else {
      const legL = customLegL;
      const legR = clip.tracks['UpperLeg_R.rotation.x']
        ? evaluateTrack(clip.tracks['UpperLeg_R.rotation.x'], f % Math.max(1, clip.frames))
        : -legL;
      hipLift = Math.abs(Math.sin(normT)) * 0.055 * amp;
      rot.Hips[1] = Math.sin(normT) * 8 * amp + (state.selectedClip === 'Turn_Left' ? (f / clip.frames) * 45 : 0);
      rot.Spine[1] = -rot.Hips[1] * 0.55;
      rot.Chest[0] = state.selectedClip === 'Run_Fwd' ? 14 : 5;
      rot.UpperLeg_L[0] = legL;
      rot.UpperLeg_R[0] = legR;
      rot.LowerLeg_L[0] = -Math.max(4, -legL * 0.9 + 18 * amp);
      rot.LowerLeg_R[0] = -Math.max(4, -legR * 0.9 + 18 * amp);
      rot.UpperArm_L[0] = -legL * 0.72;
      rot.UpperArm_R[0] = -legR * 0.72;
      rot.LowerArm_L[0] = 22 * amp + Math.max(0, rot.UpperArm_L[0] * 0.5);
      rot.LowerArm_R[0] = 22 * amp + Math.max(0, rot.UpperArm_R[0] * 0.5);
      rot.UpperArm_L[2] = -12;
      rot.UpperArm_R[2] = 12;
    }

    // Apply currently edited arbitrary bone/property/axis track so editing any bone updates live
    const curKey = `${state.selectedBone}.${state.selectedProperty}.${state.selectedAxis}`;
    if (clip.tracks[curKey] && state.selectedProperty === 'rotation' && curKey !== 'UpperLeg_L.rotation.x') {
      const axisIdx = state.selectedAxis === 'x' ? 0 : state.selectedAxis === 'y' ? 1 : 2;
      rot[state.selectedBone][axisIdx] = evaluateTrack(clip.tracks[curKey], f % Math.max(1, clip.frames));
    }
  } else {
    // Network / Events / Review mode: continuous locomotion + layers + behavioural events
    const speed = state.params.speed;
    const turn = state.params.turn;
    const blend = state.params.blend;
    const w = computeLocomotionWeights(speed);
    const freq = 0.09 + speed * 0.045;
    const phase = f * freq;
    const stride = w.idle * 4 + w.walk * 28 + w.run * 48;

    hipLift = Math.abs(Math.sin(phase)) * (w.walk * 0.05 + w.run * 0.11);
    rot.Hips[1] = turn * 32 + Math.sin(phase) * (w.walk * 7 + w.run * 12);
    rot.Spine[1] = -rot.Hips[1] * 0.45 + turn * 20 * blend;
    rot.Chest[0] = w.run * 16 + w.walk * 5;
    rot.Chest[1] = turn * 26 * blend;
    rot.UpperLeg_L[0] = Math.sin(phase) * stride;
    rot.UpperLeg_R[0] = -Math.sin(phase) * stride;
    rot.LowerLeg_L[0] = -Math.max(4, Math.cos(phase) * stride * 0.7 + stride * 0.35);
    rot.LowerLeg_R[0] = -Math.max(4, -Math.cos(phase) * stride * 0.7 + stride * 0.35);
    rot.UpperArm_L[0] = -Math.sin(phase) * stride * 0.72;
    rot.UpperArm_R[0] = Math.sin(phase) * stride * 0.72;
    rot.LowerArm_L[0] = 24 + blend * 22;
    rot.LowerArm_R[0] = 24 + blend * 22;
    rot.UpperArm_L[2] = -14;
    rot.UpperArm_R[2] = 14;

    if (state.mode === 'events' || state.mode === 'review') {
      const pushEv = state.events.find(e => e.id === 'Push');
      const reachEv = state.events.find(e => e.id === 'Reach');
      const recoverEv = state.events.find(e => e.id === 'Recover');
      const preview = state.mode === 'review' ? state.reviewPreviewDelta : null;
      const pStart = preview?.pushStart ?? pushEv?.start ?? 48;
      const pEnd = preview?.pushEnd ?? pushEv?.end ?? 72;
      const pStr = preview?.strength ?? pushEv?.strength ?? 0.65;

      if (pushEv?.active && f >= pStart && f <= pEnd) {
        const u = (f - pStart) / Math.max(1, pEnd - pStart);
        impulseMag = Math.sin(u * Math.PI) * pStr;
        hipShiftX += impulseMag * 0.24;
        hipShiftZ -= impulseMag * 0.14;
        rot.Spine[2] -= impulseMag * 34;
        rot.Chest[2] -= impulseMag * 24;
        rot.Chest[0] -= impulseMag * 18;
        rot.Head[2] += impulseMag * 16;
      }
      if (reachEv?.active && f >= reachEv.start && f <= reachEv.end) {
        const u = (f - reachEv.start) / Math.max(1, reachEv.end - reachEv.start);
        reachWeight = Math.sin(u * Math.PI) * reachEv.strength;
        rot.UpperArm_R[0] = -68 * reachWeight;
        rot.UpperArm_R[2] = 48 * reachWeight;
        rot.LowerArm_R[0] = 18 * reachWeight;
        rot.UpperArm_L[2] = -36 * reachWeight;
      }
      if (recoverEv?.active && f >= recoverEv.start && f <= recoverEv.end) {
        const u = (f - recoverEv.start) / Math.max(1, recoverEv.end - recoverEv.start);
        recoverWeight = Math.sin(u * Math.PI) * recoverEv.strength;
        hipLift -= recoverWeight * 0.06;
        rot.Spine[0] += recoverWeight * 8;
        rot.UpperLeg_L[0] += recoverWeight * 10;
      }
    }
  }

  // Forward kinematics (3D Euler XYZ)
  const world = {};
  const worldRot = {};

  for (const b of BONES) {
    const localRot = rot[b.id];
    if (!b.parent) {
      world[b.id] = [hipShiftX, 0, hipShiftZ];
      worldRot[b.id] = [...localRot];
      continue;
    }
    const pPos = world[b.parent];
    const pRot = worldRot[b.parent];
    const curRot = [
      pRot[0] + localRot[0],
      pRot[1] + localRot[1],
      pRot[2] + localRot[2],
    ];
    let [ox, oy, oz] = b.offset;
    if (b.id === 'Hips') oy += hipLift;
    const rotated = rotateXYZ([ox, oy, oz], b.id === 'Hips' ? pRot : curRot);
    world[b.id] = [pPos[0] + rotated[0], pPos[1] + rotated[1], pPos[2] + rotated[2]];
    worldRot[b.id] = curRot;
  }

  // Ground Foot IK clamp (prevents foot penetration under y=0)
  const ikW = state.mode === 'asset' ? 0.5 : state.params.footIk;
  for (const footId of ['Foot_L', 'Foot_R']) {
    if (world[footId][1] < 0.03) {
      world[footId][1] = world[footId][1] * (1 - ikW) + 0.03 * ikW;
    }
  }

  return {
    frame: r3(f),
    world,
    rot,
    meta: {
      impulseMag: r3(impulseMag),
      reachWeight: r3(reachWeight),
      recoverWeight: r3(recoverWeight),
    },
  };
}

function rotateXYZ([x, y, z], [rxDeg, ryDeg, rzDeg]) {
  const rx = degToRad(rxDeg);
  const ry = degToRad(ryDeg);
  const rz = degToRad(rzDeg);
  // X
  let y1 = y * Math.cos(rx) - z * Math.sin(rx);
  let z1 = y * Math.sin(rx) + z * Math.cos(rx);
  let x1 = x;
  // Y
  let x2 = x1 * Math.cos(ry) + z1 * Math.sin(ry);
  let z2 = -x1 * Math.sin(ry) + z1 * Math.cos(ry);
  let y2 = y1;
  // Z
  let x3 = x2 * Math.cos(rz) - y2 * Math.sin(rz);
  let y3 = x2 * Math.sin(rz) + y2 * Math.cos(rz);
  return [x3, y3, z2];
}

export class SkeletonViewport {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.yaw = options.yaw ?? -0.42;
    this.pitch = options.pitch ?? 0.24;
    this.zoom = options.zoom ?? 1.0;
    this.interactive = options.interactive !== false;
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;

    if (this.interactive) {
      this._bindCamera();
    }
  }

  _bindCamera() {
    this.canvas.addEventListener('pointerdown', e => {
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.canvas.setPointerCapture?.(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', e => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.yaw += dx * 0.0085;
      this.pitch = clamp(this.pitch + dy * 0.006, -0.35, 1.15);
    });
    const end = () => { this.dragging = false; };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
    this.canvas.addEventListener('wheel', e => {
      e.preventDefault();
      this.zoom = clamp(this.zoom * (e.deltaY > 0 ? 0.92 : 1.08), 0.55, 2.2);
    }, { passive: false });
  }

  project(pt, w, h) {
    const cx = pt[0];
    const cy = pt[1] - 0.98;
    const cz = pt[2];
    const cosY = Math.cos(this.yaw);
    const sinY = Math.sin(this.yaw);
    const rx = cx * cosY + cz * sinY;
    const rz = -cx * sinY + cz * cosY;

    const cosP = Math.cos(this.pitch);
    const sinP = Math.sin(this.pitch);
    const ry = cy * cosP - rz * sinP;
    const dz = cy * sinP + rz * cosP + 3.45;
    const fov = Math.min(w, h) * 0.98 * this.zoom;
    const scale = fov / Math.max(0.6, dz);
    return {
      x: w * 0.5 + rx * scale,
      y: h * 0.53 - ry * scale,
      scale,
      depth: dz,
    };
  }

  render(state, pose, ghostPose = null) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width || this.canvas.width || 640));
    const h = Math.max(180, Math.round(rect.height || this.canvas.height || 360));
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#192b36');
    bg.addColorStop(1, '#101d26');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Floor perspective grid
    ctx.strokeStyle = 'rgba(72, 102, 118, 0.34)';
    ctx.lineWidth = 1;
    const gridN = 6;
    for (let i = -gridN; i <= gridN; i++) {
      const a = this.project([i * 0.45, 0, -gridN * 0.45], w, h);
      const b = this.project([i * 0.45, 0, gridN * 0.45], w, h);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      const c = this.project([-gridN * 0.45, 0, i * 0.45], w, h);
      const d = this.project([gridN * 0.45, 0, i * 0.45], w, h);
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();
    }

    // Center axes on floor
    const origin = this.project([0, 0.005, 0], w, h);
    const xEnd = this.project([0.75, 0.005, 0], w, h);
    const zEnd = this.project([0, 0.005, 0.75], w, h);
    ctx.strokeStyle = 'rgba(234, 197, 129, 0.55)';
    ctx.beginPath(); ctx.moveTo(origin.x, origin.y); ctx.lineTo(xEnd.x, xEnd.y); ctx.stroke();
    ctx.strokeStyle = 'rgba(182, 215, 189, 0.55)';
    ctx.beginPath(); ctx.moveTo(origin.x, origin.y); ctx.lineTo(zEnd.x, zEnd.y); ctx.stroke();

    // Motion path arc
    if (state.path) {
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = 'rgba(182, 215, 189, 0.42)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = -6; i <= 6; i++) {
        const z = i * 0.22;
        const x = Math.sin(i * 0.32) * (state.params.turn || 0.1) * 0.8;
        const p = this.project([x, 0.01, z], w, h);
        if (i === -6) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Ground shadow
    const hipShadow = this.project([pose.world.Hips[0], 0.005, pose.world.Hips[2]], w, h);
    ctx.fillStyle = 'rgba(6, 13, 19, 0.55)';
    ctx.beginPath();
    ctx.ellipse(hipShadow.x, hipShadow.y, 44 * this.zoom, 13 * this.zoom, 0, 0, Math.PI * 2);
    ctx.fill();

    // Optional ghost pose
    if (state.ghost && ghostPose) {
      this._drawSkeleton(ctx, ghostPose, state, w, h, true);
    }

    // Active pose
    this._drawSkeleton(ctx, pose, state, w, h, false);

    // Push force impulse vector
    if (pose.meta.impulseMag > 0.05) {
      const target = this.project(pose.world.Chest, w, h);
      const start = this.project([pose.world.Chest[0] - 0.65 * pose.meta.impulseMag - 0.25, pose.world.Chest[1], pose.world.Chest[2]], w, h);
      ctx.strokeStyle = '#eac581';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(target.x, target.y);
      ctx.stroke();
      ctx.fillStyle = '#eac581';
      ctx.font = '600 11px ui-monospace, Consolas, monospace';
      ctx.fillText(`IMPULSE ${pose.meta.impulseMag.toFixed(2)}`, start.x - 10, start.y - 8);
    }
  }

  _drawSkeleton(ctx, pose, state, w, h, isGhost) {
    const projected = {};
    for (const b of BONES) {
      projected[b.id] = this.project(pose.world[b.id], w, h);
    }

    // Limb capsules
    for (const b of BONES) {
      if (!b.parent || b.id === 'Hips') continue;
      const a = projected[b.parent];
      const c = projected[b.id];
      const isSelected = !isGhost && (b.id === state.selectedBone || b.parent === state.selectedBone);
      ctx.lineCap = 'round';
      ctx.lineWidth = isGhost ? 5 : b.id === 'Spine' || b.id === 'Chest' ? 14 : 9.5;
      ctx.strokeStyle = isGhost
        ? 'rgba(182, 215, 189, 0.16)'
        : isSelected
          ? '#eac581'
          : '#b6d7bd';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();

      if (!isGhost && state.rig) {
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = isSelected ? '#fff2cf' : '#263e47';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(c.x, c.y);
        ctx.stroke();
      }
    }

    // Head sphere
    const head = projected.Head;
    ctx.fillStyle = isGhost ? 'rgba(182, 215, 189, 0.18)' : '#d5e7d9';
    ctx.strokeStyle = isGhost ? 'rgba(182, 215, 189, 0.2)' : '#253b47';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(head.x, head.y, Math.max(7, 0.115 * head.scale), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (isGhost) return;

    // Joints
    for (const b of BONES) {
      if (b.id === 'Root' || b.id === 'Head') continue;
      const p = projected[b.id];
      const isSelected = b.id === state.selectedBone;
      ctx.fillStyle = isSelected ? '#eac581' : '#96bfa5';
      ctx.strokeStyle = isSelected ? '#fff3d4' : '#1b2e37';
      ctx.lineWidth = isSelected ? 2.2 : 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, isSelected ? 6.5 : 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (isSelected) {
        ctx.fillStyle = '#f3d9a4';
        ctx.font = '600 11px ui-monospace, Consolas, monospace';
        ctx.fillText(b.id, p.x + 11, p.y - 6);
      }
    }
  }
}

export class MotionSyncBridge {
  constructor({ role = 'studio', onPacket = null, onStatus = null } = {}) {
    this.role = role;
    this.onPacket = onPacket;
    this.onStatus = onStatus;
    this.seq = 0;
    this.bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(SYNC_CHANNEL_NAME) : null;
    this.ws = null;
    this.wsState = 'idle'; // 'idle' | 'connecting' | 'connected' | 'error'
    this.peerCount = 0;
    this.lastLatencyMs = 0;

    if (this.bc) {
      this.bc.onmessage = ev => {
        const msg = ev.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'hello' && msg.role !== this.role) {
          this.peerCount = Math.max(1, this.peerCount + 1);
          this.bc.postMessage({ type: 'ack', role: this.role, ts: Date.now() });
          this._emitStatus();
          return;
        }
        if (msg.type === 'ack' && msg.role !== this.role) {
          this.peerCount = Math.max(1, this.peerCount);
          this._emitStatus();
          return;
        }
        if (msg.type === 'pose_frame' && this.onPacket) {
          this.lastLatencyMs = Math.max(0, Date.now() - (msg.ts || Date.now()));
          this.onPacket(msg);
        }
      };
      this.bc.postMessage({ type: 'hello', role: this.role, ts: Date.now() });
    }
  }

  connectWebSocket(url) {
    this.disconnectWebSocket();
    if (!url || !/^wss?:\/\//i.test(url)) {
      this.wsState = 'error';
      this._emitStatus('ws:// 또는 wss:// 엔드포인트만 지원합니다.');
      return;
    }
    this.wsState = 'connecting';
    this._emitStatus(`연결 시도 중 (${url})`);
    try {
      const ws = new WebSocket(url);
      this.ws = ws;
      ws.onopen = () => {
        this.wsState = 'connected';
        ws.send(JSON.stringify({ protocol: 'motion-sync/v1', type: 'handshake', role: this.role, ts: Date.now() }));
        this._emitStatus(`WebSocket 연결됨 (${url})`);
      };
      ws.onmessage = ev => {
        try {
          const parsed = JSON.parse(String(ev.data));
          if (this.onPacket) this.onPacket(parsed);
        } catch {}
      };
      ws.onerror = () => {
        this.wsState = 'error';
        this._emitStatus('로컬 엔진 어댑터 미응답 (BroadcastChannel 모드는 계속 활성)');
      };
      ws.onclose = () => {
        if (this.wsState === 'connected') this.wsState = 'idle';
        this._emitStatus();
      };
    } catch {
      this.wsState = 'error';
      this._emitStatus('WebSocket 초기화 실패');
    }
  }

  disconnectWebSocket() {
    if (this.ws) {
      try { this.ws.close(); } catch {}
      this.ws = null;
    }
    this.wsState = 'idle';
    this._emitStatus();
  }

  buildPacket(state, pose) {
    const profile = ENGINE_PROFILES[state.engineProfile] || ENGINE_PROFILES.generic;
    const bones = {};
    for (const b of BONES) {
      bones[b.id] = {
        pos: profile.transformPosition(pose.world[b.id]),
        rot: pose.rot[b.id].map(r3),
      };
    }
    return {
      protocol: 'motion-sync/v1',
      type: 'pose_frame',
      seq: ++this.seq,
      ts: Date.now(),
      targetEngine: profile.id,
      basis: profile.upAxis,
      unit: profile.unit,
      mode: state.mode,
      clip: state.selectedClip,
      frame: pose.frame,
      duration: state.duration,
      fps: state.fps,
      selectedBone: state.selectedBone,
      params: { ...state.params },
      meta: pose.meta,
      bones,
    };
  }

  publish(state, pose) {
    const packet = this.buildPacket(state, pose);
    if (this.bc) {
      this.bc.postMessage(packet);
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(packet));
    }
    return packet;
  }

  _emitStatus(note = '') {
    if (this.onStatus) {
      this.onStatus({
        wsState: this.wsState,
        peerCount: this.peerCount,
        latencyMs: this.lastLatencyMs,
        note,
      });
    }
  }

  close() {
    this.disconnectWebSocket();
    if (this.bc) this.bc.close();
  }
}
