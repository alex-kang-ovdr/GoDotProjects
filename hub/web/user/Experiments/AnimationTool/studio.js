import {
  BONES,
  ENGINE_PROFILES,
  MotionSyncBridge,
  SkeletonViewport,
  clamp,
  computeLocomotionWeights,
  createDefaultState,
  evaluatePose,
  evaluateTrack,
  getTrackKeys,
} from './motion-engine.js';

const state = createDefaultState();
let selectedKeyIndex = 1;
let activePropTab = 'primary';
let lastPacket = null;
let dragKeyIdx = -1;
let statusNote = '';

const viewportCanvas = document.getElementById('viewport-canvas');
const viewport = new SkeletonViewport(viewportCanvas);

const syncBridge = new MotionSyncBridge({
  role: 'studio',
  onStatus: info => {
    statusNote = info.note || '';
    updateSyncPill(info);
  },
});

function updateSyncPill(info = {}) {
  const label = document.getElementById('sync-label');
  if (!label) return;
  if (info.wsState === 'connected') {
    label.textContent = `LIVE SYNC · WS + ${info.peerCount || 0} tab`;
  } else if ((info.peerCount || 0) > 0) {
    label.textContent = `LIVE SYNC · ${info.peerCount} Receiver 연결됨`;
  } else {
    label.textContent = 'LIVE SYNC · BroadcastChannel 대기';
  }
}

function setStatus(msg) {
  const el = document.getElementById('status-text');
  if (el) el.textContent = msg;
}

function renderClipList() {
  const list = document.getElementById('clip-list');
  const count = document.getElementById('clip-count');
  const query = (document.getElementById('clip-search')?.value || '').trim().toLowerCase();
  const clips = Object.values(state.clips).filter(c => !query || c.name.toLowerCase().includes(query));
  if (count) count.textContent = String(Object.keys(state.clips).length).padStart(2, '0');
  if (!list) return;
  list.innerHTML = '';
  for (const clip of clips) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `clip-item${clip.name === state.selectedClip ? ' active' : ''}`;
    btn.innerHTML = `<div><span class="c-name">${clip.name}</span><span class="c-meta">${clip.frames}f · ${clip.fps} FPS · ${clip.channels} ch</span></div><span class="clip-kind">${clip.kind}</span>`;
    btn.onclick = () => {
      state.selectedClip = clip.name;
      if (state.mode === 'asset') {
        state.duration = clip.frames;
        state.frame = Math.min(state.frame, state.duration);
        syncScrubberBounds();
      }
      selectedKeyIndex = 0;
      setStatus(`클립 선택: ${clip.name} (${clip.frames} frames)`);
      renderAllStatic();
    };
    list.appendChild(btn);
  }
}

function renderBoneTree() {
  const tree = document.getElementById('bone-tree');
  if (!tree) return;
  tree.innerHTML = '';
  for (const b of BONES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `bone-row${b.id === state.selectedBone ? ' active' : ''}`;
    btn.style.paddingLeft = `${8 + b.depth * 11}px`;
    btn.textContent = `${b.depth > 0 ? '└ ' : '◆ '}${b.id}`;
    btn.onclick = () => {
      state.selectedBone = b.id;
      selectedKeyIndex = 0;
      setStatus(`본 선택: ${b.id} (${state.selectedProperty}.${state.selectedAxis})`);
      renderAllStatic();
    };
    tree.appendChild(btn);
  }
}

function syncScrubberBounds() {
  const scrub = document.getElementById('frame-scrubber');
  const rangeEl = document.getElementById('scrubber-range');
  if (scrub) {
    scrub.max = String(state.duration);
    scrub.value = String(state.frame);
  }
  if (rangeEl) rangeEl.textContent = `0–${state.duration}f · ${state.fps} FPS`;
}

function renderWorkspace() {
  const body = document.getElementById('workspace-body');
  const title = document.getElementById('ws-title');
  const controls = document.getElementById('ws-controls');
  if (!body || !title || !controls) return;
  controls.innerHTML = '';

  if (state.mode === 'asset') {
    title.textContent = `Motion Workspace — ${state.curveView} (${state.selectedBone}.${state.selectedProperty}.${state.selectedAxis})`;
    for (const v of ['Curves', 'Dope Sheet']) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `mini-btn${state.curveView === v ? ' amber' : ''}`;
      b.textContent = v;
      b.onclick = () => { state.curveView = v; renderWorkspace(); };
      controls.appendChild(b);
    }
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'mini-btn primary';
    addBtn.textContent = '+ 현재 프레임 키 추가';
    addBtn.onclick = () => {
      const keys = getTrackKeys(state);
      const val = Math.round(evaluateTrack(keys, state.frame) * 10) / 10;
      keys.push({ frame: Math.round(state.frame), value: val, interp: 'cubic', inTan: 0, outTan: 0 });
      keys.sort((a, b) => a.frame - b.frame);
      selectedKeyIndex = keys.findIndex(k => k.frame === Math.round(state.frame));
      setStatus(`키 추가: Frame ${Math.round(state.frame)} = ${val}°`);
      renderProperties();
      drawCurveWorkspace();
    };
    controls.appendChild(addBtn);

    body.innerHTML = '<canvas id="curve-canvas" class="curve-canvas"></canvas>';
    bindCurveCanvasEvents();
    drawCurveWorkspace();
    return;
  }

  if (state.mode === 'network') {
    title.textContent = 'Motion Workspace — Interactive Motion Network';
    const fitBtn = document.createElement('button');
    fitBtn.type = 'button';
    fitBtn.className = 'mini-btn';
    fitBtn.textContent = '레이아웃 초기화';
    fitBtn.onclick = () => {
      const defaults = createDefaultState().nodes;
      state.nodes.forEach((n, idx) => { n.x = defaults[idx].x; n.y = defaults[idx].y; });
      renderWorkspace();
    };
    controls.appendChild(fitBtn);

    const wrap = document.createElement('div');
    wrap.className = 'graph-wrap';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'graph-svg');
    wrap.appendChild(svg);

    const w = computeLocomotionWeights(state.params.speed);
    const dynamicSub = {
      Idle: `weight ${(w.idle * 100).toFixed(0)}%`,
      Walk_Fwd: `weight ${(w.walk * 100).toFixed(0)}%`,
      Run_Fwd: `weight ${(w.run * 100).toFixed(0)}%`,
      Speed: `${state.params.speed.toFixed(2)} live input`,
      Locomotion: `turn ${state.params.turn.toFixed(2)} · blend ${state.params.blend.toFixed(2)}`,
      'Upper Body': `Aim · weight ${state.params.blend.toFixed(2)}`,
      'Foot IK': `L/R ground clamp ${(state.params.footIk * 100).toFixed(0)}%`,
      'Final Pose': `${ENGINE_PROFILES[state.engineProfile].id.toUpperCase()} live out`,
    };

    const redrawEdges = () => {
      svg.innerHTML = '';
      for (const [fromId, toId] of state.edges) {
        const a = state.nodes.find(n => n.id === fromId);
        const b = state.nodes.find(n => n.id === toId);
        if (!a || !b) continue;
        const x1 = a.x + 162;
        const y1 = a.y + 32;
        const x2 = b.x;
        const y2 = b.y + 32;
        const mid = (x1 + x2) / 2;
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`);
        p.setAttribute('fill', 'none');
        const active = fromId === state.selectedNode || toId === state.selectedNode;
        p.setAttribute('stroke', active ? '#eac581' : '#5e8476');
        p.setAttribute('stroke-width', active ? '2.6' : '1.7');
        svg.appendChild(p);
      }
    };

    for (const node of state.nodes) {
      const div = document.createElement('div');
      div.className = `graph-node${node.id === state.selectedNode ? ' selected' : ''}`;
      div.dataset.type = node.type;
      div.style.left = `${node.x}px`;
      div.style.top = `${node.y}px`;
      div.innerHTML = `<div class="n-type">${node.type}</div><div class="n-title">${node.id}</div><div class="n-sub">${dynamicSub[node.id] || node.subtitle}</div>`;
      div.addEventListener('pointerdown', e => {
        state.selectedNode = node.id;
        const startX = e.clientX;
        const startY = e.clientY;
        const ox = node.x;
        const oy = node.y;
        const onMove = ev => {
          node.x = Math.max(8, ox + ev.clientX - startX);
          node.y = Math.max(8, oy + ev.clientY - startY);
          div.style.left = `${node.x}px`;
          div.style.top = `${node.y}px`;
          redrawEdges();
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          renderWorkspace();
          renderProperties();
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });
      wrap.appendChild(div);
    }
    redrawEdges();
    body.innerHTML = '';
    body.appendChild(wrap);
    return;
  }

  if (state.mode === 'events') {
    title.textContent = 'Motion Workspace — Behaviour Event Board & Timeline';
    const layout = document.createElement('div');
    layout.className = 'events-layout';

    const cards = document.createElement('div');
    cards.className = 'event-cards';
    for (const ev of state.events) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `event-card ${ev.color}${ev.id === state.selectedEvent ? ' selected' : ''}`;
      btn.innerHTML = `<strong>${ev.id}</strong><span>${ev.kind} · ${ev.start}–${ev.end}f · str ${ev.strength.toFixed(2)}</span>`;
      btn.onclick = () => {
        state.selectedEvent = ev.id;
        state.frame = Math.round((ev.start + ev.end) / 2);
        syncScrubberBounds();
        setStatus(`이벤트 선택: ${ev.id} (${ev.start}–${ev.end}f)`);
        renderWorkspace();
        renderProperties();
      };
      cards.appendChild(btn);
    }
    layout.appendChild(cards);

    const tracks = [
      { label: 'Behaviour / Balance', items: state.events.filter(e => e.id === 'Stabilise') },
      { label: 'External Force', items: state.events.filter(e => e.id === 'Push') },
      { label: 'Behaviour / Action', items: state.events.filter(e => e.id === 'Reach' || e.id === 'Recover') },
    ];
    for (const lane of tracks) {
      const row = document.createElement('div');
      row.className = 'track-lane';
      const label = document.createElement('div');
      label.className = 'mono-dim';
      label.textContent = lane.label;
      const barWrap = document.createElement('div');
      barWrap.className = 'track-bar-wrap';

      for (const ev of lane.items) {
        const bar = document.createElement('div');
        bar.className = `track-bar ${ev.color}`;
        bar.style.left = `${(ev.start / state.duration) * 100}%`;
        bar.style.width = `${Math.max(4, ((ev.end - ev.start) / state.duration) * 100)}%`;
        bar.style.opacity = ev.active ? '1' : '0.35';
        bar.textContent = `${ev.id} (${ev.start}-${ev.end}f)`;
        bar.onclick = () => {
          state.selectedEvent = ev.id;
          renderWorkspace();
          renderProperties();
        };
        barWrap.appendChild(bar);
      }
      const playhead = document.createElement('div');
      playhead.className = 'track-playhead';
      playhead.dataset.playhead = '1';
      playhead.style.left = `${(state.frame / state.duration) * 100}%`;
      barWrap.appendChild(playhead);

      row.appendChild(label);
      row.appendChild(barWrap);
      layout.appendChild(row);
    }
    body.innerHTML = '';
    body.appendChild(layout);
    return;
  }

  if (state.mode === 'review') {
    title.textContent = `Motion Workspace — Agent Operation Journal (${state.reviewBranch})`;
    const list = document.createElement('div');
    list.className = 'journal-list';
    state.journal.forEach((entry, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `journal-row${idx === state.reviewStep ? ' selected' : ''}`;
      btn.innerHTML = `
        <div>
          <div class="j-id">${entry.id} · ${entry.actor}</div>
          <div class="j-title">${entry.title}</div>
          <div class="j-op">${entry.op}</div>
        </div>
        <div class="mono-dim">${entry.rev} · ${entry.changes} changes</div>
      `;
      btn.onclick = () => {
        state.reviewStep = idx;
        state.reviewPreviewDelta = null;
        state.params.speed = entry.params.speed;
        const pushEv = state.events.find(e => e.id === 'Push');
        if (pushEv) {
          pushEv.start = entry.params.pushStart;
          pushEv.end = entry.params.pushEnd;
          pushEv.strength = entry.params.strength;
        }
        setStatus(`작업 기록 검토: ${entry.id} (${entry.title})`);
        renderWorkspace();
        renderProperties();
      };
      list.appendChild(btn);
    });
    body.innerHTML = '';
    body.appendChild(list);
  }
}

function bindCurveCanvasEvents() {
  const canvas = document.getElementById('curve-canvas');
  if (!canvas) return;
  const hitRadius = 12;

  const getCoords = e => {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top, w: rect.width, h: rect.height };
  };

  canvas.addEventListener('pointerdown', e => {
    const { x, y, w, h } = getCoords(e);
    const padL = 46, padR = 24, padT = 22, padB = 26;
    const keys = getTrackKeys(state);
    let found = -1;
    keys.forEach((k, idx) => {
      const kx = padL + (k.frame / Math.max(1, state.duration)) * (w - padL - padR);
      const ky = padT + ((60 - k.value) / 120) * (h - padT - padB);
      if (Math.hypot(x - kx, y - ky) <= hitRadius) found = idx;
    });
    if (found >= 0) {
      selectedKeyIndex = found;
      dragKeyIdx = found;
      canvas.setPointerCapture?.(e.pointerId);
      renderProperties();
      drawCurveWorkspace();
    } else {
      const f = clamp(((x - padL) / Math.max(1, w - padL - padR)) * state.duration, 0, state.duration);
      state.frame = Math.round(f * 2) / 2;
      syncScrubberBounds();
      drawCurveWorkspace();
    }
  });

  canvas.addEventListener('pointermove', e => {
    if (dragKeyIdx < 0) return;
    const { x, y, w, h } = getCoords(e);
    const padL = 46, padR = 24, padT = 22, padB = 26;
    const keys = getTrackKeys(state);
    const k = keys[dragKeyIdx];
    if (!k) return;
    k.frame = Math.round(clamp(((x - padL) / Math.max(1, w - padL - padR)) * state.duration, 0, state.duration));
    k.value = Math.round(clamp(60 - ((y - padT) / Math.max(1, h - padT - padB)) * 120, -60, 60) * 10) / 10;
    state.frame = k.frame;
    syncScrubberBounds();
    renderProperties();
    drawCurveWorkspace();
  });

  const endDrag = () => {
    if (dragKeyIdx >= 0) {
      const keys = getTrackKeys(state);
      const target = keys[dragKeyIdx];
      keys.sort((a, b) => a.frame - b.frame);
      selectedKeyIndex = Math.max(0, keys.indexOf(target));
      dragKeyIdx = -1;
      renderProperties();
      drawCurveWorkspace();
    }
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
}

function drawCurveWorkspace() {
  const canvas = document.getElementById('curve-canvas');
  if (!canvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(300, Math.round(rect.width || 700));
  const h = Math.max(160, Math.round(rect.height || 200));
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const padL = 46, padR = 24, padT = 22, padB = 26;
  const plotW = Math.max(10, w - padL - padR);
  const plotH = Math.max(10, h - padT - padB);
  const xOf = f => padL + (f / Math.max(1, state.duration)) * plotW;
  const yOf = val => padT + ((60 - val) / 120) * plotH;

  ctx.fillStyle = '#122029';
  ctx.fillRect(0, 0, w, h);

  // Grid lines
  ctx.strokeStyle = 'rgba(65, 92, 108, 0.35)';
  ctx.lineWidth = 1;
  ctx.font = '10px ui-monospace, Consolas, monospace';
  ctx.fillStyle = '#7e99a6';
  for (const val of [-60, -30, 0, 30, 60]) {
    const y = yOf(val);
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
    ctx.fillText(`${val}°`, 8, y + 3);
  }
  const step = Math.max(5, Math.round(state.duration / 10));
  for (let f = 0; f <= state.duration; f += step) {
    const x = xOf(f);
    ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, h - padB); ctx.stroke();
    ctx.fillText(`${f}`, x - 6, 14);
  }

  const keys = getTrackKeys(state);

  if (state.curveView === 'Curves') {
    ctx.strokeStyle = '#b6d7bd';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    const samples = 120;
    for (let i = 0; i <= samples; i++) {
      const f = (i / samples) * state.duration;
      const val = evaluateTrack(keys, f);
      const x = xOf(f);
      const y = yOf(clamp(val, -60, 60));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Playhead
  const px = xOf(state.frame);
  ctx.strokeStyle = '#eac581';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(px, padT); ctx.lineTo(px, h - padB); ctx.stroke();

  // Keyframe diamonds
  keys.forEach((k, idx) => {
    const x = xOf(k.frame);
    const y = state.curveView === 'Dope Sheet' ? padT + plotH * 0.5 : yOf(clamp(k.value, -60, 60));
    const sel = idx === selectedKeyIndex;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = sel ? '#eac581' : '#b6d7bd';
    ctx.strokeStyle = sel ? '#fff3d4' : '#15252e';
    ctx.lineWidth = sel ? 2 : 1.4;
    const r = sel ? 6.5 : 5;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.strokeRect(-r, -r, r * 2, r * 2);
    ctx.restore();
  });
}

function renderProperties() {
  const tabsEl = document.getElementById('prop-tabs');
  const body = document.getElementById('prop-body');
  const badge = document.getElementById('prop-mode-badge');
  if (!tabsEl || !body || !badge) return;
  badge.textContent = state.mode.toUpperCase();

  const tabDefs = state.mode === 'asset'
    ? [
        { id: 'primary', label: 'Keyframe' },
        { id: 'output', label: 'Export' },
        { id: 'sync', label: 'Live Sync' },
      ]
    : state.mode === 'network'
      ? [
          { id: 'primary', label: 'Parameters' },
          { id: 'sync', label: 'Live Sync' },
        ]
      : state.mode === 'events'
        ? [
            { id: 'primary', label: 'Event' },
            { id: 'sync', label: 'Live Sync' },
          ]
        : [
            { id: 'primary', label: 'Diff & Edit' },
            { id: 'sync', label: 'Live Sync' },
          ];

  if (!tabDefs.some(t => t.id === activePropTab)) activePropTab = 'primary';

  tabsEl.innerHTML = '';
  for (const t of tabDefs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `prop-tab${activePropTab === t.id ? ' active' : ''}`;
    btn.textContent = t.label;
    btn.onclick = () => { activePropTab = t.id; renderProperties(); };
    tabsEl.appendChild(btn);
  }

  body.innerHTML = '';

  if (activePropTab === 'sync') {
    renderLiveSyncPanel(body);
    return;
  }

  if (state.mode === 'asset' && activePropTab === 'output') {
    const group = document.createElement('div');
    group.className = 'prop-group';
    group.innerHTML = `
      <div class="section-label">TARGET ENGINE ADAPTER</div>
      <label class="field-label">출력 좌표계 / 엔진 프리셋</label>
      <select id="export-engine" class="mini-select">
        ${Object.values(ENGINE_PROFILES).map(p => `<option value="${p.id}" ${p.id === state.engineProfile ? 'selected' : ''}>${p.label}</option>`).join('')}
      </select>
      <div class="diff-card" id="engine-spec-card"></div>
      <button type="button" class="mini-btn primary" id="btn-dl-clip">현재 클립 JSON 내보내기</button>
    `;
    body.appendChild(group);
    const updateSpec = () => {
      const p = ENGINE_PROFILES[state.engineProfile];
      document.getElementById('engine-spec-card').textContent = `Basis: ${p.upAxis}\nUnit: ${p.unit}\nTransport: ${p.transport}`;
    };
    updateSpec();
    group.querySelector('#export-engine').onchange = e => {
      state.engineProfile = e.target.value;
      updateSpec();
      setStatus(`출력 엔진 프리셋 변경: ${ENGINE_PROFILES[state.engineProfile].label}`);
    };
    group.querySelector('#btn-dl-clip').onclick = () => downloadJson(`${state.selectedClip}_${state.engineProfile}.motion.json`, {
      schema: 'playforge.motion-clip/v1',
      targetEngine: ENGINE_PROFILES[state.engineProfile],
      clip: state.clips[state.selectedClip],
    });
    return;
  }

  if (state.mode === 'asset') {
    const keys = getTrackKeys(state);
    selectedKeyIndex = clamp(selectedKeyIndex, 0, Math.max(0, keys.length - 1));
    const k = keys[selectedKeyIndex] || { frame: 0, value: 0, interp: 'cubic', inTan: 0, outTan: 0 };
    const g = document.createElement('div');
    g.className = 'prop-group';
    g.innerHTML = `
      <div class="section-label">${state.selectedClip} · ${state.selectedBone}</div>
      <div class="grid-2">
        <div>
          <label class="field-label">Property</label>
          <select id="inp-prop" class="mini-select"><option value="rotation">rotation</option></select>
        </div>
        <div>
          <label class="field-label">Axis</label>
          <select id="inp-axis" class="mini-select">
            <option value="x" ${state.selectedAxis === 'x' ? 'selected' : ''}>x</option>
            <option value="y" ${state.selectedAxis === 'y' ? 'selected' : ''}>y</option>
            <option value="z" ${state.selectedAxis === 'z' ? 'selected' : ''}>z</option>
          </select>
        </div>
      </div>
      <div class="grid-2">
        <div>
          <label class="field-label">Frame</label>
          <input id="inp-frame" type="number" class="field-input" value="${k.frame}" min="0" max="${state.duration}" />
        </div>
        <div>
          <label class="field-label">값 (°)</label>
          <input id="inp-val" type="number" step="0.5" class="field-input" value="${k.value}" min="-90" max="90" />
        </div>
      </div>
      <div>
        <label class="field-label">Interpolation</label>
        <select id="inp-interp" class="mini-select">
          <option value="cubic" ${k.interp === 'cubic' ? 'selected' : ''}>cubic (Hermite)</option>
          <option value="linear" ${k.interp === 'linear' ? 'selected' : ''}>linear</option>
          <option value="step" ${k.interp === 'step' ? 'selected' : ''}>step</option>
        </select>
      </div>
      <div class="grid-2">
        <div>
          <label class="field-label">In tangent</label>
          <input id="inp-intan" type="number" step="0.1" class="field-input" value="${k.inTan}" />
        </div>
        <div>
          <label class="field-label">Out tangent</label>
          <input id="inp-outtan" type="number" step="0.1" class="field-input" value="${k.outTan}" />
        </div>
      </div>
      <div class="btn-row">
        <button type="button" class="mini-btn primary" id="btn-upd-key">키 업데이트</button>
        <button type="button" class="mini-btn" id="btn-del-key">키 삭제</button>
      </div>
    `;
    body.appendChild(g);

    g.querySelector('#inp-axis').onchange = e => {
      state.selectedAxis = e.target.value;
      selectedKeyIndex = 0;
      renderWorkspace();
      renderProperties();
    };
    g.querySelector('#btn-upd-key').onclick = () => {
      k.frame = clamp(Number(g.querySelector('#inp-frame').value) || 0, 0, state.duration);
      k.value = clamp(Number(g.querySelector('#inp-val').value) || 0, -90, 90);
      k.interp = g.querySelector('#inp-interp').value;
      k.inTan = Number(g.querySelector('#inp-intan').value) || 0;
      k.outTan = Number(g.querySelector('#inp-outtan').value) || 0;
      keys.sort((a, b) => a.frame - b.frame);
      selectedKeyIndex = Math.max(0, keys.indexOf(k));
      state.frame = k.frame;
      syncScrubberBounds();
      setStatus(`키 업데이트 완료: Frame ${k.frame} = ${k.value}° (${k.interp})`);
      drawCurveWorkspace();
    };
    g.querySelector('#btn-del-key').onclick = () => {
      if (keys.length <= 2) {
        setStatus('최소 2개 키프레임은 유지해야 합니다.');
        return;
      }
      keys.splice(selectedKeyIndex, 1);
      selectedKeyIndex = Math.max(0, selectedKeyIndex - 1);
      setStatus('선택 키 삭제 완료');
      renderProperties();
      drawCurveWorkspace();
    };
    return;
  }

  if (state.mode === 'network') {
    const g = document.createElement('div');
    g.className = 'prop-group';
    g.innerHTML = `
      <div class="section-label">LIVE PARAMETERS · NODE: ${state.selectedNode}</div>
      <div class="slider-row">
        <div class="slider-head"><span>Speed</span><b id="val-speed">${state.params.speed.toFixed(2)}</b></div>
        <input id="sl-speed" type="range" min="0" max="5" step="0.05" value="${state.params.speed}" />
      </div>
      <div class="slider-row">
        <div class="slider-head"><span>Turn</span><b id="val-turn">${state.params.turn.toFixed(2)}</b></div>
        <input id="sl-turn" type="range" min="-1" max="1" step="0.05" value="${state.params.turn}" />
      </div>
      <div class="slider-row">
        <div class="slider-head"><span>Upper Body Blend</span><b id="val-blend">${state.params.blend.toFixed(2)}</b></div>
        <input id="sl-blend" type="range" min="0" max="1" step="0.02" value="${state.params.blend}" />
      </div>
      <div class="slider-row">
        <div class="slider-head"><span>Foot IK Ground Clamp</span><b id="val-ik">${state.params.footIk.toFixed(2)}</b></div>
        <input id="sl-ik" type="range" min="0" max="1" step="0.05" value="${state.params.footIk}" />
      </div>
      <div class="section-label" style="margin-top:8px;">STATE PRESETS</div>
      <div class="btn-row">
        <button type="button" class="mini-btn" data-preset="idle">Idle (0.2)</button>
        <button type="button" class="mini-btn" data-preset="walk">Walk (2.2)</button>
        <button type="button" class="mini-btn" data-preset="run">Run (4.6)</button>
        <button type="button" class="mini-btn" data-preset="turn">Turn (+0.7)</button>
      </div>
    `;
    body.appendChild(g);

    const bindSlider = (id, outId, key) => {
      g.querySelector(id).oninput = e => {
        state.params[key] = Number(e.target.value);
        g.querySelector(outId).textContent = state.params[key].toFixed(2);
        renderWorkspace();
      };
    };
    bindSlider('#sl-speed', '#val-speed', 'speed');
    bindSlider('#sl-turn', '#val-turn', 'turn');
    bindSlider('#sl-blend', '#val-blend', 'blend');
    bindSlider('#sl-ik', '#val-ik', 'footIk');

    g.querySelectorAll('[data-preset]').forEach(btn => {
      btn.onclick = () => {
        const p = btn.dataset.preset;
        if (p === 'idle') { state.params.speed = 0.2; state.params.turn = 0; }
        if (p === 'walk') { state.params.speed = 2.2; state.params.turn = 0.1; }
        if (p === 'run') { state.params.speed = 4.6; state.params.turn = 0; }
        if (p === 'turn') { state.params.speed = 2.4; state.params.turn = 0.7; }
        setStatus(`네트워크 프리셋 적용: ${p}`);
        renderWorkspace();
        renderProperties();
      };
    });
    return;
  }

  if (state.mode === 'events') {
    const ev = state.events.find(e => e.id === state.selectedEvent) || state.events[0];
    const g = document.createElement('div');
    g.className = 'prop-group';
    g.innerHTML = `
      <div class="section-label">${ev.kind.toUpperCase()} · ${ev.id}</div>
      <div class="grid-2">
        <div>
          <label class="field-label">시작 프레임</label>
          <input id="ev-start" type="number" class="field-input" value="${ev.start}" min="0" max="${state.duration}" />
        </div>
        <div>
          <label class="field-label">종료 프레임</label>
          <input id="ev-end" type="number" class="field-input" value="${ev.end}" min="0" max="${state.duration}" />
        </div>
      </div>
      <div class="slider-row">
        <div class="slider-head"><span>Strength</span><b id="val-ev-str">${ev.strength.toFixed(2)}</b></div>
        <input id="ev-str" type="range" min="0" max="1" step="0.02" value="${ev.strength}" />
      </div>
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
        <input id="ev-active" type="checkbox" ${ev.active ? 'checked' : ''} />
        <span>재생 구간에 이벤트 적용</span>
      </label>
    `;
    body.appendChild(g);
    g.querySelector('#ev-start').onchange = e => {
      ev.start = clamp(Number(e.target.value) || 0, 0, ev.end - 1);
      renderWorkspace();
    };
    g.querySelector('#ev-end').onchange = e => {
      ev.end = clamp(Number(e.target.value) || 1, ev.start + 1, state.duration);
      renderWorkspace();
    };
    g.querySelector('#ev-str').oninput = e => {
      ev.strength = Number(e.target.value);
      g.querySelector('#val-ev-str').textContent = ev.strength.toFixed(2);
      renderWorkspace();
    };
    g.querySelector('#ev-active').onchange = e => {
      ev.active = e.target.checked;
      renderWorkspace();
    };
    return;
  }

  // Review mode
  const entry = state.journal[state.reviewStep] || state.journal[0];
  const g = document.createElement('div');
  g.className = 'prop-group';
  const diffsHtml = entry.diff.length
    ? entry.diff.map(d => `<div class="diff-card"><div>${d.key}</div><div style="margin-top:4px;"><span class="diff-old">${d.before}</span> → <span class="diff-new">${d.after}</span></div></div>`).join('')
    : '<div class="diff-card">기준 스냅샷 (변경 없음)</div>';

  g.innerHTML = `
    <div class="section-label">${entry.id} · ${entry.rev} · ${entry.actor}</div>
    <strong>${entry.title}</strong>
    ${diffsHtml}
    <div class="section-label" style="margin-top:6px;">단계 값 수정 · 분기 테스트</div>
    <div class="grid-2">
      <div><label class="field-label">Push 시작</label><input id="rv-start" type="number" class="field-input" value="${entry.params.pushStart}" /></div>
      <div><label class="field-label">Push 종료</label><input id="rv-end" type="number" class="field-input" value="${entry.params.pushEnd}" /></div>
    </div>
    <div><label class="field-label">Push 강도</label><input id="rv-str" type="number" step="0.05" min="0" max="1" class="field-input" value="${entry.params.strength}" /></div>
    <div class="btn-row">
      <button type="button" class="mini-btn amber" id="btn-rv-preview">수정안 미리보기</button>
      <button type="button" class="mini-btn primary" id="btn-rv-branch">새 분기 적용</button>
    </div>
  `;
  body.appendChild(g);

  g.querySelector('#btn-rv-preview').onclick = () => {
    state.reviewPreviewDelta = {
      pushStart: Number(g.querySelector('#rv-start').value) || 48,
      pushEnd: Number(g.querySelector('#rv-end').value) || 72,
      strength: clamp(Number(g.querySelector('#rv-str').value) || 0.65, 0, 1),
    };
    state.frame = Math.round((state.reviewPreviewDelta.pushStart + state.reviewPreviewDelta.pushEnd) / 2);
    syncScrubberBounds();
    setStatus(`수정안 미리보기 중 (Push ${state.reviewPreviewDelta.pushStart}–${state.reviewPreviewDelta.pushEnd}f, str ${state.reviewPreviewDelta.strength})`);
  };
  g.querySelector('#btn-rv-branch').onclick = () => {
    const start = Number(g.querySelector('#rv-start').value) || 48;
    const end = Number(g.querySelector('#rv-end').value) || 72;
    const str = clamp(Number(g.querySelector('#rv-str').value) || 0.65, 0, 1);
    const nextIdx = state.journal.length;
    const newId = `c${String(nextIdx).padStart(3, '0')}`;
    state.journal.push({
      id: newId,
      rev: `r${nextIdx}`,
      actor: 'USER',
      title: `${String(nextIdx).padStart(2, '0')} · 분기 수정안 적용`,
      op: 'motion.branch_apply',
      changes: 2,
      diff: [
        { key: 'event.push.end', before: String(entry.params.pushEnd), after: String(end) },
        { key: 'event.push.strength', before: String(entry.params.strength), after: String(str) },
      ],
      params: { speed: entry.params.speed, pushStart: start, pushEnd: end, strength: str },
    });
    state.reviewBranch = `Branch / b00${nextIdx - 4}`;
    state.reviewStep = nextIdx;
    state.reviewPreviewDelta = null;
    const pushEv = state.events.find(e => e.id === 'Push');
    if (pushEv) { pushEv.start = start; pushEv.end = end; pushEv.strength = str; }
    setStatus(`새 분기(${state.reviewBranch})에 ${newId} 적용 완료`);
    renderWorkspace();
    renderProperties();
  };
}

function renderLiveSyncPanel(container) {
  const g = document.createElement('div');
  g.className = 'prop-group';
  g.innerHTML = `
    <div class="section-label">REALTIME MULTI-ENGINE SYNC (v1)</div>
    <label class="field-label">타깃 엔진 좌표계 어댑터</label>
    <select id="sync-engine" class="mini-select">
      ${Object.values(ENGINE_PROFILES).map(p => `<option value="${p.id}" ${p.id === state.engineProfile ? 'selected' : ''}>${p.label}</option>`).join('')}
    </select>
    <label class="field-label">외부 엔진 WebSocket 엔드포인트 (선택)</label>
    <input id="sync-ws-url" type="text" class="field-input" value="${state.wsUrl}" />
    <div class="btn-row">
      <button type="button" class="mini-btn primary" id="btn-ws-connect">WS 연결</button>
      <a class="mini-btn amber" style="text-align:center;" href="receiver.html" target="_blank" rel="noopener">가상 엔진 수신기 ↗</a>
    </div>
    <div class="mono-dim" id="ws-note">${statusNote || 'BroadcastChannel로 같은 브라우저의 수신기 탭과 즉시 60fps 연동됩니다.'}</div>
    <div class="section-label" style="margin-top:6px;">LIVE POSE PACKET PREVIEW</div>
    <pre class="packet-box" id="packet-preview">대기 중...</pre>
  `;
  container.appendChild(g);

  g.querySelector('#sync-engine').onchange = e => {
    state.engineProfile = e.target.value;
    setStatus(`실시간 연동 엔진 프리셋: ${ENGINE_PROFILES[state.engineProfile].label}`);
  };
  g.querySelector('#btn-ws-connect').onclick = () => {
    state.wsUrl = g.querySelector('#sync-ws-url').value.trim();
    syncBridge.connectWebSocket(state.wsUrl);
  };
}

function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderAllStatic() {
  renderClipList();
  renderBoneTree();
  renderWorkspace();
  renderProperties();
}

function bindTopbar() {
  document.querySelectorAll('.mode-tab').forEach(btn => {
    btn.onclick = () => {
      state.mode = btn.dataset.mode;
      document.querySelectorAll('.mode-tab').forEach(b => b.classList.toggle('active', b === btn));
      state.duration = state.mode === 'asset' ? (state.clips[state.selectedClip]?.frames || 60) : 180;
      state.frame = state.mode === 'asset' ? 20 : 62;
      activePropTab = 'primary';
      syncScrubberBounds();
      setStatus(`모드 전환: ${btn.textContent}`);
      renderAllStatic();
    };
  });

  const bindToggle = (id, key) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.onclick = () => {
      state[key] = !state[key];
      el.classList.toggle('active', state[key]);
    };
  };
  bindToggle('btn-ghost', 'ghost');
  bindToggle('btn-rig', 'rig');
  bindToggle('btn-path', 'path');

  document.getElementById('btn-play').onclick = () => {
    state.playing = !state.playing;
    document.getElementById('btn-play').textContent = state.playing ? '일시정지' : '재생';
  };
  document.getElementById('btn-prev').onclick = () => {
    state.playing = false;
    document.getElementById('btn-play').textContent = '재생';
    state.frame = (state.frame - 1 + state.duration) % state.duration;
    syncScrubberBounds();
  };
  document.getElementById('btn-next').onclick = () => {
    state.playing = false;
    document.getElementById('btn-play').textContent = '재생';
    state.frame = (state.frame + 1) % state.duration;
    syncScrubberBounds();
  };
  document.getElementById('select-rate').onchange = e => {
    state.playbackRate = Number(e.target.value) || 1;
  };
  document.getElementById('frame-scrubber').oninput = e => {
    state.frame = Number(e.target.value) || 0;
  };
  document.getElementById('clip-search').oninput = () => renderClipList();

  document.getElementById('btn-new-clip').onclick = () => {
    const name = `Clip_${Object.keys(state.clips).length + 1}`;
    state.clips[name] = {
      name,
      frames: 48,
      fps: 30,
      kind: 'ACTION',
      channels: 4,
      tracks: {
        'UpperLeg_L.rotation.x': [
          { frame: 0, value: -14, interp: 'cubic', inTan: 0, outTan: 0 },
          { frame: 24, value: 22, interp: 'cubic', inTan: 0, outTan: 0 },
          { frame: 48, value: -14, interp: 'cubic', inTan: 0, outTan: 0 },
        ],
      },
    };
    state.selectedClip = name;
    state.duration = 48;
    state.frame = 0;
    syncScrubberBounds();
    setStatus(`새 클립 생성: ${name}`);
    renderAllStatic();
  };

  document.getElementById('btn-dup-clip').onclick = () => {
    const src = state.clips[state.selectedClip];
    if (!src) return;
    const name = `${src.name}_Copy`;
    state.clips[name] = JSON.parse(JSON.stringify({ ...src, name }));
    state.selectedClip = name;
    setStatus(`클립 복제: ${name}`);
    renderAllStatic();
  };

  document.getElementById('btn-export-json').onclick = () => {
    downloadJson(`playforge-motion-project-${Date.now()}.json`, {
      schema: 'playforge.motion-project/v1',
      engineAgnostic: true,
      targetEngine: state.engineProfile,
      clips: state.clips,
      nodes: state.nodes,
      events: state.events,
      journal: state.journal,
    });
    setStatus('엔진 독립 프로젝트 JSON을 다운로드했습니다.');
  };
}

let lastTime = performance.now();
let lastPacketUiAt = 0;

function tick(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (state.playing) {
    state.frame = (state.frame + dt * state.fps * state.playbackRate) % Math.max(1, state.duration);
    const scrub = document.getElementById('frame-scrubber');
    if (scrub) scrub.value = String(state.frame);
  }

  const pose = evaluatePose(state, state.frame);
  const ghostFrame = (state.frame - 6 + state.duration) % Math.max(1, state.duration);
  const ghostPose = state.ghost ? evaluatePose(state, ghostFrame) : null;
  viewport.render(state, pose, ghostPose);

  if (state.mode === 'asset') drawCurveWorkspace();
  if (state.mode === 'events') {
    document.querySelectorAll('[data-playhead="1"]').forEach(el => {
      el.style.left = `${(state.frame / Math.max(1, state.duration)) * 100}%`;
    });
  }

  const hudMode = document.getElementById('hud-mode');
  if (hudMode) hudMode.textContent = `${state.mode.toUpperCase()} · ${state.mode === 'asset' ? state.selectedClip : state.selectedNode}`;
  const hudBone = document.getElementById('hud-bone-info');
  if (hudBone) hudBone.textContent = `${state.selectedBone} · ${ENGINE_PROFILES[state.engineProfile].id}`;
  const readout = document.getElementById('frame-readout');
  if (readout) {
    const fInt = Math.round(state.frame);
    readout.textContent = `${String(fInt).padStart(3, '0')} / ${String(state.duration).padStart(3, '0')} f · ${(state.frame / state.fps).toFixed(2)}s`;
  }

  // Publish live sync frame packet
  if (state.liveSyncEnabled) {
    lastPacket = syncBridge.publish(state, pose);
    if (now - lastPacketUiAt > 180) {
      lastPacketUiAt = now;
      const preview = document.getElementById('packet-preview');
      if (preview && lastPacket) {
        const compact = {
          protocol: lastPacket.protocol,
          seq: lastPacket.seq,
          targetEngine: lastPacket.targetEngine,
          basis: lastPacket.basis,
          unit: lastPacket.unit,
          mode: lastPacket.mode,
          frame: lastPacket.frame,
          sampleBones: {
            Hips: lastPacket.bones.Hips,
            [state.selectedBone]: lastPacket.bones[state.selectedBone],
            Foot_L: lastPacket.bones.Foot_L,
          },
        };
        preview.textContent = JSON.stringify(compact, null, 2);
      }
      const metrics = document.getElementById('status-metrics');
      if (metrics && lastPacket) {
        metrics.textContent = `motion-sync/v1 · seq #${lastPacket.seq} · ${lastPacket.targetEngine} (${lastPacket.basis})`;
      }
    }
  }

  requestAnimationFrame(tick);
}

bindTopbar();
syncScrubberBounds();
renderAllStatic();
requestAnimationFrame(tick);
