import {
  ENGINE_PROFILES,
  MotionSyncBridge,
  SkeletonViewport,
  createDefaultState,
  evaluatePose,
  evaluateTrack,
  getTrackKeys,
} from './motion-engine.js';

const state = createDefaultState();
state.mode = 'asset';
state.playing = true;

const heroCanvas = document.getElementById('hero-live-canvas');
const heroViewport = heroCanvas ? new SkeletonViewport(heroCanvas, { yaw: -0.45, pitch: 0.24 }) : null;

const modeCanvasMap = {
  asset: document.getElementById('mini-asset-canvas'),
  network: document.getElementById('mini-network-canvas'),
  events: document.getElementById('mini-events-canvas'),
  review: document.getElementById('mini-review-canvas'),
};

const modeViewports = {
  asset: modeCanvasMap.asset ? new SkeletonViewport(modeCanvasMap.asset, { yaw: -0.35, pitch: 0.2, zoom: 0.92 }) : null,
  network: modeCanvasMap.network ? new SkeletonViewport(modeCanvasMap.network, { yaw: 0.35, pitch: 0.22, zoom: 0.92 }) : null,
  events: modeCanvasMap.events ? new SkeletonViewport(modeCanvasMap.events, { yaw: -0.55, pitch: 0.24, zoom: 0.92 }) : null,
  review: modeCanvasMap.review ? new SkeletonViewport(modeCanvasMap.review, { yaw: 0.25, pitch: 0.2, zoom: 0.92 }) : null,
};

const MODE_INFO = {
  asset: {
    title: '01 / ASSET STUDIO · CURVE EVALUATION',
    desc: '브라우저에서 Cubic Hermite 키프레임 커브를 실시간 평가해 18개 스켈레톤 트랜스폼을 산출합니다. 별도 런타임이나 엔진 설치 없이 즉시 포즈를 편집하고 JSON/glTF로 내보냅니다.',
  },
  network: {
    title: '02 / MOTION NETWORK · CONTINUOUS BLEND',
    desc: 'Speed 슬라이더로 Idle → Walk → Run 블렌드 스페이스와 상체 에임 레이어, Foot IK 지면 보정을 실시간으로 합성해 최종 포즈 스트림을 생성합니다.',
  },
  events: {
    title: '03 / EVENT TIMELINE · BEHAVIOUR & IMPULSE',
    desc: '시간 트랙에 배치된 Stabilise · Push · Reach · Recover 이벤트가 해당 프레임 구간에서 캐릭터의 임펄스 반응과 자세 회복을 실시간 시뮬레이션합니다.',
  },
  review: {
    title: '04 / AGENT REVIEW · DIFF & BRANCH REPLAY',
    desc: 'AI Agent 또는 작업자의 변경 단계(c000–c004)를 비파괴 리플레이로 비교하고, 승인된 패치만 실시간 브릿지를 통해 연결된 엔진으로 전파합니다.',
  },
};

const bridge = new MotionSyncBridge({ role: 'doc-preview' });

function updateModeUi() {
  const info = MODE_INFO[state.mode];
  const titleEl = document.getElementById('live-side-title');
  const descEl = document.getElementById('live-side-desc');
  const badgeEl = document.getElementById('live-vp-badge');
  if (titleEl) titleEl.textContent = info.title;
  if (descEl) descEl.textContent = info.desc;
  if (badgeEl) badgeEl.textContent = `${state.mode.toUpperCase()} · ${ENGINE_PROFILES[state.engineProfile].label}`;
  document.querySelectorAll('.live-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === state.mode);
  });
}

document.querySelectorAll('.live-tab').forEach(btn => {
  btn.onclick = () => {
    state.mode = btn.dataset.mode;
    state.duration = state.mode === 'asset' ? 60 : 180;
    state.frame = state.mode === 'events' ? 58 : 20;
    updateModeUi();
  };
});

const engineSelect = document.getElementById('doc-engine-select');
if (engineSelect) {
  engineSelect.onchange = () => {
    state.engineProfile = engineSelect.value;
    updateModeUi();
  };
}

const speedSlider = document.getElementById('doc-speed-slider');
const speedVal = document.getElementById('doc-speed-val');
if (speedSlider) {
  speedSlider.oninput = () => {
    state.params.speed = Number(speedSlider.value);
    if (speedVal) speedVal.textContent = state.params.speed.toFixed(1);
    if (state.mode === 'asset') {
      state.selectedClip = state.params.speed > 3.2 ? 'Run_Fwd' : state.params.speed < 0.7 ? 'Idle' : 'Walk_Fwd';
    }
  };
}

const playToggle = document.getElementById('doc-play-toggle');
if (playToggle) {
  playToggle.onclick = () => {
    state.playing = !state.playing;
    playToggle.textContent = state.playing ? '일시정지' : '재생';
  };
}

// Separate preview states for the 4 mode sections
const sAsset = createDefaultState(); sAsset.mode = 'asset';
const sNet = createDefaultState(); sNet.mode = 'network'; sNet.params.speed = 3.1; sNet.duration = 180;
const sEvt = createDefaultState(); sEvt.mode = 'events'; sEvt.frame = 56; sEvt.duration = 180;
const sRev = createDefaultState(); sRev.mode = 'review'; sRev.frame = 64; sRev.duration = 180;

updateModeUi();

let lastTime = performance.now();
let lastJsonAt = 0;

function animate(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (state.playing) {
    state.frame = (state.frame + dt * 30) % Math.max(1, state.duration);
    sAsset.frame = (sAsset.frame + dt * 30) % 60;
    sNet.frame = (sNet.frame + dt * 30) % 180;
    sEvt.frame = (sEvt.frame + dt * 30) % 180;
    sRev.frame = (sRev.frame + dt * 30) % 180;
  }

  if (heroViewport) {
    const pose = evaluatePose(state, state.frame);
    const ghostPose = evaluatePose(state, (state.frame - 6 + state.duration) % state.duration);
    heroViewport.render(state, pose, ghostPose);

    const pkt = bridge.publish(state, pose);
    if (now - lastJsonAt > 200) {
      lastJsonAt = now;
      const box = document.getElementById('hero-live-packet');
      if (box) {
        const keys = getTrackKeys(state);
        box.textContent = JSON.stringify({
          protocol: pkt.protocol,
          seq: pkt.seq,
          targetEngine: pkt.targetEngine,
          basis: pkt.basis,
          unit: pkt.unit,
          mode: pkt.mode,
          frame: pkt.frame,
          curveSampleDeg: Math.round(evaluateTrack(keys, state.frame % 60) * 10) / 10,
          bones: {
            Hips: pkt.bones.Hips,
            UpperLeg_L: pkt.bones.UpperLeg_L,
            Foot_L: pkt.bones.Foot_L,
          },
        }, null, 2);
      }
    }
  }

  if (modeViewports.asset) modeViewports.asset.render(sAsset, evaluatePose(sAsset), evaluatePose(sAsset, (sAsset.frame + 54) % 60));
  if (modeViewports.network) modeViewports.network.render(sNet, evaluatePose(sNet), null);
  if (modeViewports.events) modeViewports.events.render(sEvt, evaluatePose(sEvt), null);
  if (modeViewports.review) modeViewports.review.render(sRev, evaluatePose(sRev), evaluatePose(sRev, (sRev.frame + 170) % 180));

  requestAnimationFrame(animate);
}

requestAnimationFrame(animate);
