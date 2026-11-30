(() => {
  'use strict';

  const BASE_PATH = window.location.pathname.replace(/\/OfficialGodot\/audio-lab\.html.*$/, '').replace(/\/+$/, '');
  const apiUrl = p => `${BASE_PATH}${p}`;
  const urlParams = new URLSearchParams(window.location.search);
  const IS_EMBEDDED = urlParams.get('embedded') === '1';
  const PROJECT_ID = urlParams.get('project') || '';

  const $ = id => document.getElementById(id);

  // ── Application State ──
  const state = {
    status: null,
    presets: [],
    mixerSlots: [],
    assets: [],
    selectedAssetId: null,
    activeEngineTab: 'stability',
    stKind: 'bgm',
    stCategory: 'exploration',
    elCategory: 'exploration',
    elVariations: 1,
    elDurationAuto: false,
    uploadedSourceId: null,
    activeJobId: null,
    snippetLang: 'js',
    decodedBuffers: new Map(), // assetId -> AudioBuffer
    lastTrace: [],
  };

  // ── Web Audio Deck & Game Mixer Engine ──
  let audioCtx = null;
  let deckSource = null;
  let deckGain = null;
  let deckAnalyser = null;
  let deckIsPlaying = false;
  let deckLoop = true;
  let deckStartCtxTime = 0;
  let deckOffsetSec = 0;
  let deckRafId = 0;

  const mixer = {
    running: false,
    activeState: 'exploration',
    bgmMasterGain: null,
    ambMasterGain: null,
    sfxMasterGain: null,
    stateGains: {}, // stateName -> GainNode
    nodes: new Map(), // slotId -> { source, gain, assetId }
  };

  function ensureAudioContext() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
      deckGain = audioCtx.createGain();
      deckGain.gain.value = Number($('deck-volume').value || 0.85);
      deckAnalyser = audioCtx.createAnalyser();
      deckAnalyser.fftSize = 256;
      deckGain.connect(deckAnalyser);
      deckAnalyser.connect(audioCtx.destination);

      mixer.bgmMasterGain = audioCtx.createGain();
      mixer.bgmMasterGain.gain.value = Number($('mixer-bgm-vol').value || 0.72);
      mixer.bgmMasterGain.connect(audioCtx.destination);

      mixer.ambMasterGain = audioCtx.createGain();
      mixer.ambMasterGain.gain.value = Number($('mixer-amb-vol').value || 0.58);
      mixer.ambMasterGain.connect(audioCtx.destination);

      mixer.sfxMasterGain = audioCtx.createGain();
      mixer.sfxMasterGain.gain.value = Number($('mixer-sfx-vol').value || 0.9);
      mixer.sfxMasterGain.connect(audioCtx.destination);

      for (const st of ['exploration', 'building', 'combat']) {
        const g = audioCtx.createGain();
        g.gain.value = st === mixer.activeState ? 1 : 0;
        mixer.stateGains[st] = g;
      }
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  // ── Utilities ──
  let toastTimer = null;
  function showToast(msg, kind = 'ok', ms = 3200) {
    const el = $('toast');
    el.textContent = msg;
    el.className = `toast ${kind}`;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, ms);
  }

  function formatTime(sec) {
    const s = Math.max(0, Number(sec) || 0);
    const mins = Math.floor(s / 60);
    const rem = s - mins * 60;
    return `${String(mins).padStart(2, '0')}:${rem.toFixed(2).padStart(5, '0')}`;
  }

  function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
    if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${b} B`;
  }

  function categoryLabel(cat) {
    return { exploration: '🧭 탐험', building: '🔨 건설', combat: '⚔️ 전투', ui: '✨ UI' }[cat] || cat;
  }

  function kindLabel(kind) {
    return { bgm: 'BGM', ambience: '환경음', sfx: 'SFX' }[kind] || kind;
  }

  async function apiJson(path, opts = {}) {
    const res = await fetch(apiUrl(path), {
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...opts,
    });
    const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
    if (!res.ok || data.ok === false) {
      const err = new Error(data.error || `HTTP ${res.status}`);
      err.status = res.status;
      err.code = data.code;
      err.data = data;
      throw err;
    }
    return data;
  }

  async function loadAssetBuffer(asset) {
    if (!asset) return null;
    if (state.decodedBuffers.has(asset.id)) return state.decodedBuffers.get(asset.id);
    const ctx = ensureAudioContext();
    const res = await fetch(apiUrl(asset.audioUrl));
    if (!res.ok) throw new Error(`오디오 다운로드 실패 (HTTP ${res.status})`);
    const arr = await res.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arr.slice(0));
    state.decodedBuffers.set(asset.id, decoded);
    return decoded;
  }

  // ── UI Rendering: Status & Providers ──
  function renderStatus() {
    if (!state.status) return;
    const { stability, elevenlabs } = state.status.providers;

    const stPill = $('stability-pill');
    stPill.className = `status-pill ${stability.mode === 'live' ? 'live' : 'sim'}`;
    stPill.textContent = `Stable 3.0 · ${stability.mode === 'live' ? 'LIVE' : 'SIMULATION'}`;

    const elPill = $('elevenlabs-pill');
    elPill.className = `status-pill ${elevenlabs.mode === 'live' ? 'live' : 'sim'}`;
    elPill.textContent = `ElevenLabs · ${elevenlabs.mode === 'live' ? 'LIVE' : 'SIMULATION'}`;

    $('cfg-st-masked').textContent = stability.hasApiKey ? stability.maskedApiKey : '미설정';
    $('cfg-el-masked').textContent = elevenlabs.hasApiKey ? elevenlabs.maskedApiKey : '미설정';
    $('cfg-st-mode').value = stability.mode;
    $('cfg-el-mode').value = elevenlabs.mode;

    const locked = !state.status.isLocalClient;
    $('remote-lock-notice').hidden = !locked;
    $('cfg-save-btn').disabled = locked;
    $('cfg-st-key').disabled = locked;
    $('cfg-el-key').disabled = locked;
    $('cfg-st-mode').disabled = locked;
    $('cfg-el-mode').disabled = locked;
    $('cfg-st-clear').disabled = locked;
    $('cfg-el-clear').disabled = locked;
  }

  // ── UI Rendering: Presets ──
  function renderStabilityPresets() {
    const list = $('st-preset-list');
    const items = state.presets.filter(
      p => p.provider === 'stability' && p.kind === state.stKind && p.category === state.stCategory
    );
    list.innerHTML = '';
    for (const p of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-card';
      btn.dataset.presetId = p.id;
      btn.innerHTML = `<strong>${escapeHtml(p.title)}</strong><small>${escapeHtml(p.subtitle)}</small>`;
      btn.addEventListener('click', () => applyStabilityPreset(p, btn));
      list.appendChild(btn);
    }
    // Auto-select first preset when switching category/kind if prompt is empty or matches another preset
    if (items.length) {
      const firstBtn = list.querySelector('.preset-card');
      applyStabilityPreset(items[0], firstBtn, false);
    }
  }

  function applyStabilityPreset(preset, btnEl, notify = true) {
    $('st-preset-list').querySelectorAll('.preset-card').forEach(b => b.classList.remove('selected'));
    if (btnEl) btnEl.classList.add('selected');
    $('st-title').value = preset.title;
    $('st-prompt').value = preset.prompt;
    $('st-duration').value = preset.duration || 60;
    if (preset.bpm) $('st-bpm').value = preset.bpm;
    if (preset.musicalKey) $('st-key').value = preset.musicalKey;
    if (preset.defaultSlot) $('st-slot').value = preset.defaultSlot;
    updateCharCounts();
    syncDurationChips('st', String(preset.duration || 60));
    if (notify) showToast(`프리셋 적용: ${preset.title}`, 'ok', 1800);
  }

  function renderElevenPresets() {
    const list = $('el-preset-list');
    const items = state.presets.filter(
      p => p.provider === 'elevenlabs' && p.category === state.elCategory
    );
    list.innerHTML = '';
    for (const p of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-card';
      btn.dataset.presetId = p.id;
      btn.innerHTML = `<strong>${escapeHtml(p.title)}</strong><small>${escapeHtml(p.subtitle)} · ${p.duration}s</small>`;
      btn.addEventListener('click', () => applyElevenPreset(p, btn));
      list.appendChild(btn);
    }
    if (items.length) {
      const firstBtn = list.querySelector('.preset-card');
      applyElevenPreset(items[0], firstBtn, false);
    }
  }

  function applyElevenPreset(preset, btnEl, notify = true) {
    $('el-preset-list').querySelectorAll('.preset-card').forEach(b => b.classList.remove('selected'));
    if (btnEl) btnEl.classList.add('selected');
    $('el-title').value = preset.title;
    $('el-prompt').value = preset.prompt;
    state.elDurationAuto = false;
    $('el-duration').value = preset.duration || 1.2;
    $('el-duration-display').textContent = `${preset.duration || 1.2}초`;
    $('el-influence').value = preset.promptInfluence ?? 0.4;
    $('el-influence-val').textContent = String(preset.promptInfluence ?? 0.4);
    $('el-loop').checked = Boolean(preset.loop);
    if (preset.defaultSlot) $('el-slot').value = preset.defaultSlot;
    updateCharCounts();
    syncDurationChips('el', String(preset.duration || 1.2));
    if (notify) showToast(`SFX 프리셋 적용: ${preset.title}`, 'ok', 1800);
  }

  function syncDurationChips(prefix, valStr) {
    const wrap = $(`${prefix}-duration-chips`);
    if (!wrap) return;
    wrap.querySelectorAll('.chip').forEach(c => {
      const target = c.dataset[`${prefix}Dur`];
      c.classList.toggle('active', target === valStr || (Number(target) > 0 && Number(target) === Number(valStr)));
    });
  }

  function updateCharCounts() {
    $('st-char-count').textContent = `${$('st-prompt').value.length} / 10000`;
    const elLen = $('el-prompt').value.length;
    $('el-char-count').textContent = `${elLen} / 450`;
    $('el-char-count').style.color = elLen > 420 ? '#fda4af' : '';
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  // ── UI Rendering: Vault, Source Picker & Mixer Slots ──
  function renderSlotSelectOptions() {
    const sel = $('deck-assign-slot');
    sel.innerHTML = '<option value="">믹서 슬롯 배정…</option><option value="__clear__">슬롯 해제</option>';
    for (const s of state.mixerSlots) {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = s.label;
      sel.appendChild(opt);
    }
  }

  function renderSourceAssetOptions() {
    const sel = $('st-source-asset');
    const prev = sel.value;
    sel.innerHTML = '<option value="">보관함 에셋 선택 또는 파일 업로드…</option>';
    for (const a of state.assets) {
      if (a.format !== 'wav' && a.format !== 'mp3') continue;
      const opt = document.createElement('option');
      opt.value = a.id;
      opt.textContent = `[${kindLabel(a.kind)}] ${a.title} (${a.durationSec}s · ${a.format.toUpperCase()})`;
      sel.appendChild(opt);
    }
    if (prev && [...sel.options].some(o => o.value === prev)) sel.value = prev;
  }

  function renderVault() {
    const prov = $('vault-filter-provider').value;
    const cat = $('vault-filter-cat').value;
    const filtered = state.assets.filter(a => (!prov || a.provider === prov) && (!cat || a.category === cat));
    $('vault-count').textContent = String(state.assets.length);
    const list = $('vault-list');

    if (!filtered.length) {
      list.innerHTML = `<div class="empty-state">${
        state.assets.length
          ? '현재 필터 조건에 일치하는 오디오가 없습니다.'
          : '아직 생성된 오디오가 없습니다.<br>왼쪽에서 생성하거나 상단의 <strong>⚡ 기본 팩 일괄 생성</strong>을 눌러보세요.'
      }</div>`;
      return;
    }

    list.innerHTML = '';
    for (const a of filtered) {
      const slotInfo = state.mixerSlots.find(s => s.id === a.mixerSlot);
      const card = document.createElement('div');
      card.className = `vault-item${a.id === state.selectedAssetId ? ' selected' : ''}`;
      card.dataset.assetId = a.id;
      card.innerHTML = `
        <div class="vault-item-top">
          <div class="vault-item-title">${escapeHtml(a.title)}</div>
          <span class="tag ${a.mode === 'live' ? 'live' : 'sim'}">${a.mode === 'live' ? 'LIVE' : 'SIM'}</span>
        </div>
        <div class="vault-item-meta">
          <span class="tag ${a.provider}">${a.provider === 'stability' ? 'Stable 3.0' : 'ElevenLabs'}</span>
          <span class="tag ${a.category}">${categoryLabel(a.category)} · ${kindLabel(a.kind)}</span>
          <span>${Number(a.durationSec || 0).toFixed(1)}s · ${(a.format || 'wav').toUpperCase()}</span>
          ${slotInfo ? `<span class="code-tag">${escapeHtml(slotInfo.label)}</span>` : ''}
        </div>
        <div class="vault-item-actions">
          <button type="button" class="pill-btn ghost tiny" data-act="play">▶ 듣기</button>
          <button type="button" class="pill-btn ghost tiny" data-act="remix" title="Stable Audio-to-Audio 소스로 보내기">↺ 변형</button>
          <a class="pill-btn ghost tiny" href="${apiUrl(a.downloadUrl)}" download="${escapeHtml(a.downloadFileName || 'audio.wav')}">⬇</a>
          <button type="button" class="pill-btn danger tiny" data-act="delete" title="삭제">🗑</button>
        </div>
      `;

      card.addEventListener('click', e => {
        const actBtn = e.target.closest('[data-act]');
        if (actBtn) {
          e.stopPropagation();
          const act = actBtn.dataset.act;
          if (act === 'play') selectAsset(a.id, true);
          else if (act === 'remix') sendToStableAudioToAudio(a);
          else if (act === 'delete') deleteAsset(a.id);
          return;
        }
        if (e.target.closest('a')) return;
        selectAsset(a.id, false);
      });
      list.appendChild(card);
    }
  }

  function renderMixerSlots() {
    const bySlot = new Map();
    for (const a of state.assets) {
      if (a.mixerSlot) bySlot.set(a.mixerSlot, a);
    }

    for (const key of ['exploration_bgm', 'exploration_ambience', 'building_bgm', 'building_ambience', 'combat_bgm', 'combat_ambience']) {
      const el = $(`slot-${key}`);
      if (!el) continue;
      const a = bySlot.get(key);
      el.textContent = a ? `${a.title} (${Number(a.durationSec || 0).toFixed(1)}s)` : '미배정';
      el.title = a ? a.prompt : '';
    }

    const padGrid = $('sfx-pad-grid');
    padGrid.innerHTML = '';
    for (let i = 1; i <= 9; i++) {
      const slotId = `sfx_pad_${i}`;
      const a = bySlot.get(slotId);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `sfx-pad${a ? ' assigned' : ''}`;
      btn.dataset.padSlot = slotId;
      btn.disabled = !a;
      btn.innerHTML = `
        <div class="sfx-pad-top">
          <span class="sfx-pad-key">${i}</span>
          <span>${a ? `${Number(a.durationSec || 0).toFixed(1)}s` : '빈 패드'}</span>
        </div>
        <div class="sfx-pad-name">${a ? escapeHtml(a.title) : 'SFX 미배정'}</div>
      `;
      if (a) {
        btn.addEventListener('click', () => triggerSfxPad(slotId, btn));
      }
      padGrid.appendChild(btn);
    }

    renderSnippet();
  }

  function renderSnippet() {
    const bySlot = new Map();
    for (const a of state.assets) {
      if (a.mixerSlot) bySlot.set(a.mixerSlot, a);
    }
    const fileOf = (slot, fallback) => bySlot.get(slot)?.downloadFileName || fallback;

    if (state.snippetLang === 'gd') {
      $('code-snippet').textContent =
`# Godot 4.x AudioManager (PlayForge AudioLab 팩)
const STATE_TRACKS := {
  "exploration": {
    "bgm": "res://audio/${fileOf('exploration_bgm', 'exploration_bgm.wav')}",
    "amb": "res://audio/${fileOf('exploration_ambience', 'exploration_amb.wav')}"
  },
  "building": {
    "bgm": "res://audio/${fileOf('building_bgm', 'building_bgm.wav')}",
    "amb": "res://audio/${fileOf('building_ambience', 'building_amb.wav')}"
  },
  "combat": {
    "bgm": "res://audio/${fileOf('combat_bgm', 'combat_bgm.wav')}",
    "amb": "res://audio/${fileOf('combat_ambience', 'combat_amb.wav')}"
  }
}
const SFX := {
  "pad_1": "res://audio/sfx/${fileOf('sfx_pad_1', 'footstep.mp3')}",
  "pad_4": "res://audio/sfx/${fileOf('sfx_pad_4', 'build_place.mp3')}",
  "pad_7": "res://audio/sfx/${fileOf('sfx_pad_7', 'sword_slash.mp3')}"
}`;
    } else {
      $('code-snippet').textContent =
`// Web Audio API Game Soundscape Loader (PlayForge AudioLab)
const pack = await fetch('/api/audio-lab/pack.json').then(r => r.json());
const ctx = new AudioContext();

async function playSfx(url, jitter = 0.06) {
  const buf = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = 1 + (Math.random() * 2 - 1) * jitter;
  src.connect(ctx.destination);
  src.start();
}
// Exploration BGM: ${fileOf('exploration_bgm', 'exploration_bgm.wav')}
// Building BGM:    ${fileOf('building_bgm', 'building_bgm.wav')}
// Combat BGM:      ${fileOf('combat_bgm', 'combat_bgm.wav')}`;
    }
  }

  function renderWireLog() {
    if (!state.lastTrace.length) return;
    $('wire-log').textContent = JSON.stringify(state.lastTrace.slice(-10), null, 2);
  }

  // ── Waveform Deck & Post-Processing ──
  function getSelectedAsset() {
    return state.assets.find(a => a.id === state.selectedAssetId) || null;
  }

  async function selectAsset(assetId, autoPlay = false) {
    stopDeckPlayback();
    state.selectedAssetId = assetId;
    renderVault();

    const asset = getSelectedAsset();
    if (!asset) {
      $('deck-title').textContent = '왼쪽에서 BGM · 환경음 · SFX를 생성하거나 보관함에서 선택하세요';
      $('deck-badges').innerHTML = '<span class="tag neutral">선택된 오디오 없음</span>';
      $('deck-meta').textContent = '--';
      setDeckControlsEnabled(false);
      drawEmptyWaveform();
      return;
    }

    $('deck-title').textContent = asset.title;
    $('deck-badges').innerHTML = `
      <span class="tag ${asset.provider}">${asset.provider === 'stability' ? 'Stable Audio 3.0' : 'ElevenLabs SFX'}</span>
      <span class="tag ${asset.category}">${categoryLabel(asset.category)} · ${kindLabel(asset.kind)}</span>
      <span class="tag ${asset.mode === 'live' ? 'live' : 'sim'}">${asset.mode === 'live' ? 'LIVE API' : 'SIMULATION'}</span>
      <span class="code-tag">${escapeHtml(asset.model || '')}</span>
    `;
    $('deck-meta').innerHTML = `${(asset.format || 'wav').toUpperCase()} · ${asset.sampleRate || 44100}Hz · ${asset.channels || 2}ch<br>${formatBytes(asset.bytes)} · SHA ${String(asset.sha256 || '').slice(0, 8)}`;

    deckLoop = asset.kind !== 'sfx' || Boolean(asset.loopRecommended);
    updateLoopButton();

    $('download-raw-link').href = apiUrl(asset.downloadUrl);
    $('download-raw-link').download = asset.downloadFileName || `audio.${asset.format || 'wav'}`;
    $('download-raw-link').classList.remove('disabled-link');
    $('deck-assign-slot').value = asset.mixerSlot || '';

    try {
      const buf = await loadAssetBuffer(asset);
      setDeckControlsEnabled(true);
      $('trim-start').value = '0';
      $('trim-start').max = buf.duration.toFixed(2);
      $('trim-end').value = buf.duration.toFixed(2);
      $('trim-end').max = buf.duration.toFixed(2);
      $('loop-xfade').value = asset.kind === 'sfx' ? '0' : String(Math.min(1.5, Number((buf.duration * 0.15).toFixed(2))));
      $('time-current').textContent = '00:00.00';
      $('time-total').textContent = formatTime(buf.duration);
      deckOffsetSec = 0;
      drawWaveform(buf, 0);
      if (autoPlay) startDeckPlayback(0);
    } catch (err) {
      showToast(`오디오 디코딩 실패: ${err.message}`, 'err');
      setDeckControlsEnabled(false);
    }
  }

  function setDeckControlsEnabled(enabled) {
    for (const id of ['deck-play-btn', 'deck-stop-btn', 'deck-loop-btn', 'deck-rate',
      'trim-start', 'trim-end', 'loop-xfade', 'norm-peak', 'trim-silence-btn', 'export-wav-btn', 'deck-assign-slot']) {
      $(id).disabled = !enabled;
    }
    if (!enabled) $('download-raw-link').classList.add('disabled-link');
  }

  function updateLoopButton() {
    const btn = $('deck-loop-btn');
    btn.setAttribute('aria-pressed', deckLoop ? 'true' : 'false');
    btn.textContent = deckLoop ? '🔁 루프 ON' : '🔁 루프 OFF';
  }

  function startDeckPlayback(fromSec = null) {
    const asset = getSelectedAsset();
    const buf = asset ? state.decodedBuffers.get(asset.id) : null;
    if (!buf) return;
    const ctx = ensureAudioContext();
    stopDeckPlayback(false);

    const trimStart = Math.max(0, Math.min(buf.duration - 0.05, Number($('trim-start').value) || 0));
    const trimEnd = Math.max(trimStart + 0.05, Math.min(buf.duration, Number($('trim-end').value) || buf.duration));
    const offset = fromSec !== null ? Math.max(trimStart, Math.min(trimEnd - 0.01, fromSec)) : Math.max(trimStart, deckOffsetSec);
    const rate = Number($('deck-rate').value) || 1;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    src.loop = deckLoop;
    if (deckLoop) {
      src.loopStart = trimStart;
      src.loopEnd = trimEnd;
      src.start(0, offset);
    } else {
      src.start(0, offset, Math.max(0.02, trimEnd - offset));
    }
    src.connect(deckGain);
    src.onended = () => {
      if (deckSource === src && !deckLoop) {
        deckIsPlaying = false;
        deckOffsetSec = trimStart;
        $('deck-play-btn').textContent = '▶ 재생';
        $('vu-bar').style.width = '0%';
        cancelAnimationFrame(deckRafId);
        drawWaveform(buf, trimStart);
      }
    };

    deckSource = src;
    deckIsPlaying = true;
    deckStartCtxTime = ctx.currentTime;
    deckOffsetSec = offset;
    $('deck-play-btn').textContent = '⏸ 일시정지';
    tickWaveform();
  }

  function stopDeckPlayback(resetPosition = true) {
    if (deckSource) {
      try { deckSource.onended = null; deckSource.stop(); deckSource.disconnect(); } catch {}
      deckSource = null;
    }
    deckIsPlaying = false;
    cancelAnimationFrame(deckRafId);
    $('deck-play-btn').textContent = '▶ 재생';
    $('vu-bar').style.width = '0%';
    if (resetPosition) {
      const trimStart = Number($('trim-start').value) || 0;
      deckOffsetSec = trimStart;
      $('time-current').textContent = formatTime(trimStart);
      const asset = getSelectedAsset();
      const buf = asset ? state.decodedBuffers.get(asset.id) : null;
      if (buf) drawWaveform(buf, trimStart);
    }
  }

  function currentDeckPosition(buf) {
    if (!deckIsPlaying || !audioCtx) return deckOffsetSec;
    const rate = Number($('deck-rate').value) || 1;
    const trimStart = Math.max(0, Number($('trim-start').value) || 0);
    const trimEnd = Math.max(trimStart + 0.05, Math.min(buf.duration, Number($('trim-end').value) || buf.duration));
    const elapsed = (audioCtx.currentTime - deckStartCtxTime) * rate;
    let pos = deckOffsetSec + elapsed;
    if (deckLoop && trimEnd > trimStart) {
      pos = trimStart + ((pos - trimStart) % (trimEnd - trimStart));
    } else {
      pos = Math.min(trimEnd, pos);
    }
    return pos;
  }

  function tickWaveform() {
    const asset = getSelectedAsset();
    const buf = asset ? state.decodedBuffers.get(asset.id) : null;
    if (!deckIsPlaying || !buf) return;
    const pos = currentDeckPosition(buf);
    $('time-current').textContent = formatTime(pos);
    drawWaveform(buf, pos);

    if (deckAnalyser) {
      const bins = new Uint8Array(deckAnalyser.frequencyBinCount);
      deckAnalyser.getByteTimeDomainData(bins);
      let peak = 0;
      for (let i = 0; i < bins.length; i++) {
        const v = Math.abs(bins[i] - 128) / 128;
        if (v > peak) peak = v;
      }
      $('vu-bar').style.width = `${Math.min(100, Math.round(peak * 130))}%`;
    }
    deckRafId = requestAnimationFrame(tickWaveform);
  }

  function drawEmptyWaveform() {
    const canvas = $('waveform-canvas');
    const ctx2d = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx2d.fillStyle = '#080c14';
    ctx2d.fillRect(0, 0, w, h);
    ctx2d.strokeStyle = '#1f2b40';
    ctx2d.beginPath();
    ctx2d.moveTo(0, h / 2);
    ctx2d.lineTo(w, h / 2);
    ctx2d.stroke();
  }

  function drawWaveform(buf, playheadSec = 0) {
    const canvas = $('waveform-canvas');
    const ctx2d = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx2d.fillStyle = '#080c14';
    ctx2d.fillRect(0, 0, w, h);

    // Subtle horizontal grid
    ctx2d.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx2d.lineWidth = 1;
    ctx2d.beginPath();
    ctx2d.moveTo(0, h * 0.5);
    ctx2d.lineTo(w, h * 0.5);
    ctx2d.moveTo(0, h * 0.25);
    ctx2d.lineTo(w, h * 0.25);
    ctx2d.moveTo(0, h * 0.75);
    ctx2d.lineTo(w, h * 0.75);
    ctx2d.stroke();

    const ch0 = buf.getChannelData(0);
    const ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : ch0;
    const step = Math.max(1, Math.floor(ch0.length / w));
    const mid = h / 2;
    const asset = getSelectedAsset();
    const accent = asset?.provider === 'elevenlabs' ? '#a78bfa' : (
      asset?.category === 'combat' ? '#f43f5e' : asset?.category === 'building' ? '#f59e0b' : '#38bdf8'
    );

    const trimStart = Math.max(0, Number($('trim-start').value) || 0);
    const trimEnd = Math.min(buf.duration, Number($('trim-end').value) || buf.duration);
    const trimStartX = (trimStart / buf.duration) * w;
    const trimEndX = (trimEnd / buf.duration) * w;

    // Shade trimmed-out regions
    ctx2d.fillStyle = 'rgba(0, 0, 0, 0.55)';
    if (trimStartX > 0) ctx2d.fillRect(0, 0, trimStartX, h);
    if (trimEndX < w) ctx2d.fillRect(trimEndX, 0, w - trimEndX, h);

    const accentSoft = asset?.provider === 'elevenlabs' ? 'rgba(196, 181, 253, 0.62)' : (
      asset?.category === 'combat' ? 'rgba(253, 164, 175, 0.62)' : asset?.category === 'building' ? 'rgba(252, 211, 77, 0.62)' : 'rgba(125, 211, 252, 0.62)'
    );

    // Waveform bars
    const playX = (playheadSec / buf.duration) * w;
    for (let x = 0; x < w; x += 2) {
      const start = x * step;
      let peak = 0;
      for (let i = 0; i < step && start + i < ch0.length; i += Math.max(1, Math.floor(step / 12))) {
        const v = Math.max(Math.abs(ch0[start + i]), Math.abs(ch1[start + i]));
        if (v > peak) peak = v;
      }
      const barH = Math.max(2, peak * (h * 0.88));
      const inTrim = x >= trimStartX && x <= trimEndX;
      ctx2d.fillStyle = !inTrim ? '#2a3548' : (x <= playX ? accent : accentSoft);
      ctx2d.fillRect(x, mid - barH / 2, 1.5, barH);
    }

    // Trim markers
    ctx2d.strokeStyle = '#34d399';
    ctx2d.lineWidth = 1.5;
    ctx2d.beginPath();
    ctx2d.moveTo(trimStartX, 0); ctx2d.lineTo(trimStartX, h);
    ctx2d.moveTo(trimEndX, 0); ctx2d.lineTo(trimEndX, h);
    ctx2d.stroke();

    // Playhead
    ctx2d.strokeStyle = '#ffffff';
    ctx2d.lineWidth = 2;
    ctx2d.beginPath();
    ctx2d.moveTo(playX, 0);
    ctx2d.lineTo(playX, h);
    ctx2d.stroke();
  }

  function autoTrimSilence() {
    const asset = getSelectedAsset();
    const buf = asset ? state.decodedBuffers.get(asset.id) : null;
    if (!buf) return;
    const threshold = 0.008; // ~ -42 dBFS
    const ch0 = buf.getChannelData(0);
    const ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : ch0;
    let first = 0;
    let last = ch0.length - 1;
    for (let i = 0; i < ch0.length; i++) {
      if (Math.max(Math.abs(ch0[i]), Math.abs(ch1[i])) >= threshold) { first = i; break; }
    }
    for (let i = ch0.length - 1; i >= first; i--) {
      if (Math.max(Math.abs(ch0[i]), Math.abs(ch1[i])) >= threshold) { last = i; break; }
    }
    const startSec = Math.max(0, (first / buf.sampleRate) - 0.008);
    const endSec = Math.min(buf.duration, (last / buf.sampleRate) + 0.03);
    $('trim-start').value = startSec.toFixed(2);
    $('trim-end').value = Math.max(startSec + 0.05, endSec).toFixed(2);
    drawWaveform(buf, startSec);
    showToast(`무음 자동 트림 완료: ${startSec.toFixed(2)}s ~ ${endSec.toFixed(2)}s`);
  }

  function exportProcessedWav() {
    const asset = getSelectedAsset();
    const buf = asset ? state.decodedBuffers.get(asset.id) : null;
    if (!buf) return;

    const sr = buf.sampleRate;
    const chCount = Math.min(2, buf.numberOfChannels);
    const trimStart = Math.max(0, Math.min(buf.duration - 0.05, Number($('trim-start').value) || 0));
    const trimEnd = Math.max(trimStart + 0.05, Math.min(buf.duration, Number($('trim-end').value) || buf.duration));
    const startSample = Math.floor(trimStart * sr);
    const endSample = Math.floor(trimEnd * sr);
    const sliceLen = Math.max(1, endSample - startSample);

    const xfadeSec = Math.max(0, Number($('loop-xfade').value) || 0);
    const xfadeSamples = xfadeSec > 0 && sliceLen > Math.floor(xfadeSec * sr * 2.2)
      ? Math.floor(xfadeSec * sr)
      : 0;
    const outLen = sliceLen - xfadeSamples;

    const channels = [];
    for (let c = 0; c < chCount; c++) {
      const src = buf.getChannelData(c);
      const out = new Float32Array(outLen);
      for (let i = 0; i < outLen; i++) {
        out[i] = src[startSample + i];
      }
      // Equal-power seamless loop crossfade: blend tail into head
      if (xfadeSamples > 0) {
        for (let i = 0; i < xfadeSamples; i++) {
          const t = i / xfadeSamples;
          const gainHead = Math.sin(t * Math.PI * 0.5);
          const gainTail = Math.cos(t * Math.PI * 0.5);
          out[i] = out[i] * gainHead + src[startSample + outLen + i] * gainTail;
        }
      }
      channels.push(out);
    }

    // Peak Normalize to -1 dBFS (~0.891) if enabled
    if ($('norm-peak').checked) {
      let peak = 0;
      for (const ch of channels) {
        for (let i = 0; i < ch.length; i++) {
          const v = Math.abs(ch[i]);
          if (v > peak) peak = v;
        }
      }
      if (peak > 0.0005) {
        const gain = 0.891 / peak;
        for (const ch of channels) {
          for (let i = 0; i < ch.length; i++) ch[i] = Math.max(-1, Math.min(1, ch[i] * gain));
        }
      }
    }

    // Encode RIFF 16-bit PCM WAV
    const dataBytes = outLen * chCount * 2;
    const wav = new ArrayBuffer(44 + dataBytes);
    const view = new DataView(wav);
    const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataBytes, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, chCount, true);
    view.setUint32(24, sr, true);
    view.setUint32(28, sr * chCount * 2, true);
    view.setUint16(32, chCount * 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, dataBytes, true);

    let offset = 44;
    for (let i = 0; i < outLen; i++) {
      for (let c = 0; c < chCount; c++) {
        const sample = Math.max(-1, Math.min(1, channels[c][i]));
        view.setInt16(offset, Math.round(sample * 32767), true);
        offset += 2;
      }
    }

    const blob = new Blob([wav], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const baseName = (asset.downloadFileName || 'audio').replace(/\.[^.]+$/, '');
    a.href = url;
    a.download = `${baseName}${xfadeSamples ? '_loop' : '_trim'}.wav`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast(`가공 WAV 내보내기 완료 (${(outLen / sr).toFixed(2)}s${xfadeSamples ? ' · 심리스 루프' : ''})`);
  }

  // ── Interactive Game State Crossfade Mixer ──
  async function startMixer() {
    const ctx = ensureAudioContext();
    stopMixer();

    const bySlot = new Map();
    for (const a of state.assets) if (a.mixerSlot) bySlot.set(a.mixerSlot, a);

    const slotsToStart = [
      { slotId: 'exploration_bgm', stateName: 'exploration', layer: 'bgm' },
      { slotId: 'exploration_ambience', stateName: 'exploration', layer: 'ambience' },
      { slotId: 'building_bgm', stateName: 'building', layer: 'bgm' },
      { slotId: 'building_ambience', stateName: 'building', layer: 'ambience' },
      { slotId: 'combat_bgm', stateName: 'combat', layer: 'bgm' },
      { slotId: 'combat_ambience', stateName: 'combat', layer: 'ambience' },
    ];

    let startedCount = 0;
    for (const entry of slotsToStart) {
      const asset = bySlot.get(entry.slotId);
      if (!asset) continue;
      try {
        const buf = await loadAssetBuffer(asset);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;

        const stateGain = ctx.createGain();
        stateGain.gain.value = entry.stateName === mixer.activeState ? 1 : 0;

        src.connect(stateGain);
        stateGain.connect(entry.layer === 'bgm' ? mixer.bgmMasterGain : mixer.ambMasterGain);
        src.start(0);

        mixer.nodes.set(entry.slotId, { source: src, stateGain, stateName: entry.stateName, assetId: asset.id });
        startedCount += 1;
      } catch {}
    }

    if (startedCount === 0) {
      showToast('믹서에 배정된 BGM/환경음이 없습니다. 먼저 생성하거나 [⚡ 기본 팩 일괄 생성]을 눌러주세요.', 'err', 4200);
      return;
    }

    mixer.running = true;
    $('mixer-toggle-btn').textContent = '⏹ 믹서 정지';
    $('mixer-toggle-btn').classList.add('danger');
    $('mixer-toggle-btn').classList.remove('primary');
    showToast(`인게임 믹서 재생 시작 (${categoryLabel(mixer.activeState)} · ${startedCount}개 레이어)`);
  }

  function stopMixer() {
    for (const node of mixer.nodes.values()) {
      try { node.source.stop(); node.source.disconnect(); node.stateGain.disconnect(); } catch {}
    }
    mixer.nodes.clear();
    mixer.running = false;
    $('mixer-toggle-btn').textContent = '▶ 믹서 재생';
    $('mixer-toggle-btn').classList.remove('danger');
    $('mixer-toggle-btn').classList.add('primary');
  }

  function switchMixerState(nextState) {
    mixer.activeState = nextState;
    document.querySelectorAll('.state-card').forEach(card => {
      card.classList.toggle('active', card.dataset.mixerState === nextState);
    });
    if (!mixer.running || !audioCtx) return;

    const fadeSec = Number($('mixer-xfade').value) || 1.6;
    const now = audioCtx.currentTime;
    for (const node of mixer.nodes.values()) {
      const target = node.stateName === nextState ? 1 : 0;
      node.stateGain.gain.cancelScheduledValues(now);
      node.stateGain.gain.setValueAtTime(node.stateGain.gain.value, now);
      node.stateGain.gain.linearRampToValueAtTime(target, now + fadeSec);
    }
    showToast(`상태 전환 → ${categoryLabel(nextState)} (${fadeSec.toFixed(1)}s 크로스페이드)`, 'ok', 1800);
  }

  async function triggerSfxPad(slotId, padEl = null) {
    const asset = state.assets.find(a => a.mixerSlot === slotId);
    if (!asset) return;
    const btn = padEl || document.querySelector(`[data-pad-slot="${slotId}"]`);
    if (btn) {
      btn.classList.add('firing');
      setTimeout(() => btn.classList.remove('firing'), 180);
    }
    try {
      const ctx = ensureAudioContext();
      const buf = await loadAssetBuffer(asset);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      if ($('sfx-pitch-jitter').checked) {
        src.playbackRate.value = 1 + (Math.random() * 2 - 1) * 0.06;
      }
      src.connect(mixer.sfxMasterGain);
      src.start(0);
    } catch (err) {
      showToast(`SFX 재생 실패: ${err.message}`, 'err');
    }
  }

  // ── Generation Jobs (Stable Audio 3.0 & ElevenLabs SFX) ──
  function setGeneratingUI(busy, label = '', pct = 0) {
    $('st-generate-btn').disabled = busy;
    $('el-generate-btn').disabled = busy;
    $('starter-pack-btn').disabled = busy;
    $('st-cancel-btn').hidden = !busy || state.activeEngineTab !== 'stability';
    $('el-cancel-btn').hidden = !busy || state.activeEngineTab !== 'elevenlabs';
    $('job-progress-box').hidden = !busy;
    if (busy) {
      $('job-stage-label').textContent = label || '생성 요청 중…';
      $('job-pct').textContent = `${pct}%`;
      $('job-progress-bar').style.width = `${pct}%`;
    }
  }

  async function runGenerationJob(payload) {
    setGeneratingUI(true, '작업 제출 중…', 6);
    try {
      const { job } = await apiJson('/api/audio-lab/jobs', {
        method: 'POST',
        body: JSON.stringify({ ...payload, projectId: PROJECT_ID || undefined }),
      });
      state.activeJobId = job.id;

      // Poll until terminal state
      let latest = job;
      while (latest.status === 'queued' || latest.status === 'running') {
        setGeneratingUI(true, latest.stageLabel || '생성 중…', latest.progress || 15);
        await new Promise(r => setTimeout(r, 320));
        const polled = await apiJson(`/api/audio-lab/jobs/${encodeURIComponent(job.id)}`);
        latest = polled.job;
      }

      if (Array.isArray(latest.trace) && latest.trace.length) {
        state.lastTrace.push(...latest.trace);
        renderWireLog();
      }

      if (latest.status !== 'succeeded') {
        throw new Error(latest.errorMessage || `생성 실패 (${latest.status})`);
      }

      await refreshAssets();
      if (latest.assets?.length) {
        await selectAsset(latest.assets[0].id, false);
        if (mixer.running && latest.assets.some(a => a.mixerSlot && !a.mixerSlot.startsWith('sfx_'))) {
          await startMixer();
        }
      }
      showToast(`생성 완료: ${latest.title} (${latest.assets.length}개)`);
      return latest;
    } finally {
      state.activeJobId = null;
      setGeneratingUI(false);
    }
  }

  async function submitStabilityJob() {
    const operation = $('st-operation').value;
    const payload = {
      provider: 'stability',
      kind: state.stKind,
      category: state.stCategory,
      operation,
      title: $('st-title').value.trim() || `${categoryLabel(state.stCategory)} ${kindLabel(state.stKind)}`,
      prompt: $('st-prompt').value.trim(),
      duration: Number($('st-duration').value) || 60,
      bpm: state.stKind === 'bgm' ? Number($('st-bpm').value) || undefined : undefined,
      musicalKey: state.stKind === 'bgm' ? $('st-key').value.trim() || undefined : undefined,
      loopFriendly: $('st-loop-friendly').checked,
      outputFormat: $('st-format').value,
      model: $('st-model').value.trim() || 'stable-audio-3',
      seed: $('st-seed').value ? Number($('st-seed').value) : undefined,
      steps: $('st-steps').value ? Number($('st-steps').value) : undefined,
      cfgScale: $('st-cfg').value ? Number($('st-cfg').value) : undefined,
      promptUpscaling: $('st-upscaling').checked,
      assignSlot: $('st-slot').value || undefined,
    };

    if (operation === 'audio-to-audio' || operation === 'inpaint') {
      if (state.uploadedSourceId) payload.sourceUploadId = state.uploadedSourceId;
      else if ($('st-source-asset').value) payload.sourceAssetId = $('st-source-asset').value;
      else {
        showToast(`${operation} 작업에는 기준 오디오(보관함 선택 또는 업로드)가 필요합니다.`, 'err');
        return;
      }
      if (operation === 'audio-to-audio') payload.strength = Number($('st-strength').value);
      if (operation === 'inpaint') {
        payload.maskStart = Number($('st-mask-start').value);
        payload.maskEnd = Number($('st-mask-end').value);
      }
    }

    try {
      await runGenerationJob(payload);
    } catch (err) {
      showToast(err.message, 'err', 4500);
    }
  }

  async function submitElevenJob() {
    const payload = {
      provider: 'elevenlabs',
      kind: 'sfx',
      category: state.elCategory,
      operation: 'sound-generation',
      title: $('el-title').value.trim() || `${categoryLabel(state.elCategory)} SFX`,
      prompt: $('el-prompt').value.trim(),
      modelId: $('el-model').value,
      outputFormat: $('el-format').value,
      duration: state.elDurationAuto ? 'auto' : Number($('el-duration').value),
      promptInfluence: Number($('el-influence').value),
      variations: state.elVariations,
      loop: $('el-loop').checked,
      dryMix: $('el-dry-mix').checked,
      assignSlot: $('el-slot').value || undefined,
    };
    try {
      await runGenerationJob(payload);
    } catch (err) {
      showToast(err.message, 'err', 4500);
    }
  }

  async function generateStarterPack() {
    const anyLive = state.status?.providers?.stability?.mode === 'live' ||
                    state.status?.providers?.elevenlabs?.mode === 'live';
    if (anyLive && !window.confirm('현재 Live API 모드가 활성화되어 있습니다. 탐험·건설·전투 BGM/환경음 6종 + SFX 3종(총 9회 API 호출)을 생성할까요?')) {
      return;
    }

    const starterIds = [
      'bgm-explore-forest',
      'amb-explore-forest',
      'bgm-build-cozy-base',
      'amb-build-forge',
      'bgm-combat-skirmish',
      'amb-combat-battlefield',
      'sfx-explore-chest',
      'sfx-build-place',
      'sfx-combat-sword',
    ];

    try {
      for (let i = 0; i < starterIds.length; i++) {
        const p = state.presets.find(item => item.id === starterIds[i]);
        if (!p) continue;
        setGeneratingUI(true, `기본 팩 생성 중 (${i + 1}/${starterIds.length}): ${p.title}`, Math.round(((i + 0.3) / starterIds.length) * 100));
        const res = await apiJson('/api/audio-lab/jobs?sync=1', {
          method: 'POST',
          body: JSON.stringify({
            provider: p.provider,
            kind: p.kind,
            category: p.category,
            operation: p.provider === 'stability' ? 'text-to-audio' : 'sound-generation',
            title: p.title,
            prompt: p.prompt,
            duration: p.provider === 'stability' ? Math.min(30, p.duration || 30) : p.duration,
            bpm: p.bpm,
            musicalKey: p.musicalKey,
            promptInfluence: p.promptInfluence,
            assignSlot: p.defaultSlot,
            outputFormat: p.provider === 'stability' ? 'wav' : 'mp3_44100_128',
          }),
        });
        if (Array.isArray(res.job?.trace)) state.lastTrace.push(...res.job.trace);
      }
      renderWireLog();
      await refreshAssets();
      if (state.assets.length) await selectAsset(state.assets[0].id, false);
      showToast('탐험·건설·전투 BGM/환경음 6종 + SFX 3종 기본 팩이 믹서에 자동 배정되었습니다!', 'ok', 4200);
    } catch (err) {
      showToast(`기본 팩 생성 중단: ${err.message}`, 'err', 4500);
    } finally {
      setGeneratingUI(false);
    }
  }

  async function cancelActiveJob() {
    if (!state.activeJobId) return;
    try {
      await apiJson(`/api/audio-lab/jobs/${encodeURIComponent(state.activeJobId)}/cancel`, { method: 'POST' });
      showToast('작업 중단 요청을 전송했습니다.');
    } catch {}
  }

  function sendToStableAudioToAudio(asset) {
    switchEngineTab('stability');
    $('st-operation').value = 'audio-to-audio';
    syncStableOperationUI();
    state.uploadedSourceId = null;
    $('st-source-asset').value = asset.id;
    $('st-source-status').textContent = `보관함 에셋 선택됨: ${asset.title}`;
    $('st-title').value = `${asset.title} (Variation)`;
    $('st-prompt').value = asset.prompt || '';
    updateCharCounts();
    showToast(`Stable Audio-to-Audio 소스로 설정됨: ${asset.title}`);
  }

  async function deleteAsset(assetId) {
    try {
      await apiJson(`/api/audio-lab/assets/${encodeURIComponent(assetId)}`, { method: 'DELETE' });
      state.decodedBuffers.delete(assetId);
      if (state.selectedAssetId === assetId) {
        stopDeckPlayback();
        state.selectedAssetId = null;
      }
      await refreshAssets();
      if (!state.selectedAssetId && state.assets.length) {
        await selectAsset(state.assets[0].id, false);
      } else if (!state.assets.length) {
        await selectAsset(null, false);
      }
      showToast('오디오 에셋이 삭제되었습니다.');
    } catch (err) {
      showToast(`삭제 실패: ${err.message}`, 'err');
    }
  }

  async function assignSelectedAssetToSlot(slotVal) {
    const asset = getSelectedAsset();
    if (!asset) return;
    const mixerSlot = slotVal === '__clear__' ? null : slotVal;
    try {
      await apiJson(`/api/audio-lab/assets/${encodeURIComponent(asset.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ mixerSlot }),
      });
      await refreshAssets();
      if (mixer.running && (!mixerSlot || !mixerSlot.startsWith('sfx_'))) {
        await startMixer();
      }
      showToast(mixerSlot ? `믹서 슬롯 배정 완료 (${mixerSlot})` : '믹서 슬롯 배정을 해제했습니다.');
    } catch (err) {
      showToast(`슬롯 배정 실패: ${err.message}`, 'err');
    }
  }

  // ── Uploads for Stable Audio-to-Audio / Inpaint ──
  async function handleSourceAudioFile(file) {
    if (!file) return;
    $('st-source-status').textContent = `업로드 중: ${file.name}…`;
    try {
      const arr = await file.arrayBuffer();
      const bytes = new Uint8Array(arr);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 8192) {
        bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      const dataBase64 = btoa(bin);
      const { upload } = await apiJson('/api/audio-lab/uploads', {
        method: 'POST',
        body: JSON.stringify({ fileName: file.name, dataBase64 }),
      });
      state.uploadedSourceId = upload.id;
      $('st-source-asset').value = '';
      $('st-source-status').textContent = `업로드 완료: ${upload.fileName} (${upload.durationSec}s · ${formatBytes(upload.bytes)})`;
      showToast('소스 오디오 업로드 완료');
    } catch (err) {
      $('st-source-status').textContent = `업로드 실패: ${err.message}`;
      showToast(`소스 업로드 실패: ${err.message}`, 'err');
    }
  }

  // ── Config Modal & Account Quotas ──
  async function refreshAccounts() {
    $('cfg-st-balance').textContent = '크레딧 조회 중…';
    $('cfg-el-quota').textContent = '할당량 조회 중…';
    try {
      const data = await apiJson('/api/audio-lab/accounts');
      if (data.stability?.mode === 'live') {
        $('cfg-st-balance').textContent = data.stability.ok
          ? `Stability 크레딧: ${Number(data.stability.credits ?? 0).toFixed(2)} cr`
          : `조회 실패: ${data.stability.error}`;
      } else {
        $('cfg-st-balance').textContent = '시뮬레이션 모드 (크레딧 미소모)';
      }

      if (data.elevenlabs?.mode === 'live') {
        $('cfg-el-quota').textContent = data.elevenlabs.ok
          ? `ElevenLabs (${data.elevenlabs.tier}): 잔여 ${Number(data.elevenlabs.remainingCharacters ?? 0).toLocaleString()} / ${Number(data.elevenlabs.characterLimit ?? 0).toLocaleString()} chars`
          : `조회 실패: ${data.elevenlabs.error}`;
      } else {
        $('cfg-el-quota').textContent = '시뮬레이션 모드 (크레딧 미소모)';
      }
    } catch (err) {
      $('cfg-st-balance').textContent = err.message;
    }
  }

  async function saveConfig(extra = {}) {
    const body = {
      stabilityMode: $('cfg-st-mode').value,
      elevenlabsMode: $('cfg-el-mode').value,
      ...extra,
    };
    const stKey = $('cfg-st-key').value.trim();
    const elKey = $('cfg-el-key').value.trim();
    if (stKey) body.stabilityApiKey = stKey;
    if (elKey) body.elevenlabsApiKey = elKey;

    try {
      state.status = await apiJson('/api/audio-lab/config', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      $('cfg-st-key').value = '';
      $('cfg-el-key').value = '';
      renderStatus();
      await refreshAccounts();
      showToast('API 키 및 실행 모드 설정이 저장되었습니다.');
    } catch (err) {
      showToast(err.message, 'err', 4200);
    }
  }

  // ── Data Refresh ──
  async function refreshStatus() {
    state.status = await apiJson('/api/audio-lab/status');
    state.mixerSlots = state.status.mixerSlots || [];
    renderStatus();
    renderSlotSelectOptions();
  }

  async function refreshPresets() {
    const data = await apiJson('/api/audio-lab/presets');
    state.presets = data.presets || [];
    renderStabilityPresets();
    renderElevenPresets();
  }

  async function refreshAssets() {
    const data = await apiJson('/api/audio-lab/assets');
    state.assets = data.assets || [];
    renderVault();
    renderSourceAssetOptions();
    renderMixerSlots();
  }

  function switchEngineTab(tab) {
    state.activeEngineTab = tab;
    document.querySelectorAll('.engine-tab').forEach(btn => {
      const active = btn.dataset.engineTab === tab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    $('pane-stability').hidden = tab !== 'stability';
    $('pane-elevenlabs').hidden = tab !== 'elevenlabs';
  }

  function syncStableOperationUI() {
    const op = $('st-operation').value;
    const needsSource = op === 'audio-to-audio' || op === 'inpaint';
    $('st-source-box').hidden = !needsSource;
    $('st-strength-row').hidden = op !== 'audio-to-audio';
    $('st-inpaint-row').hidden = op !== 'inpaint';
  }

  // ── Event Binding ──
  function bindEvents() {
    if (IS_EMBEDDED) {
      $('back-to-forge').hidden = true;
      $('close-drawer-btn').hidden = false;
      $('close-drawer-btn').addEventListener('click', () => {
        window.parent?.postMessage({ source: 'playforge-audio-lab', type: 'close' }, window.location.origin);
      });
    }

    document.querySelectorAll('.engine-tab').forEach(btn => {
      btn.addEventListener('click', () => switchEngineTab(btn.dataset.engineTab));
    });

    // Stable kind & category selectors
    $('st-kind-group').addEventListener('click', e => {
      const btn = e.target.closest('[data-st-kind]');
      if (!btn) return;
      state.stKind = btn.dataset.stKind;
      $('st-kind-group').querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b === btn));
      $('st-bpm').disabled = state.stKind !== 'bgm';
      $('st-key').disabled = state.stKind !== 'bgm';
      renderStabilityPresets();
    });

    $('st-cat-group').addEventListener('click', e => {
      const btn = e.target.closest('[data-st-cat]');
      if (!btn) return;
      state.stCategory = btn.dataset.stCat;
      $('st-cat-group').querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b === btn));
      renderStabilityPresets();
    });

    $('st-operation').addEventListener('change', syncStableOperationUI);
    $('st-strength').addEventListener('input', () => { $('st-strength-val').textContent = $('st-strength').value; });
    $('st-source-file').addEventListener('change', e => handleSourceAudioFile(e.target.files?.[0]));
    $('st-source-asset').addEventListener('change', () => {
      if ($('st-source-asset').value) {
        state.uploadedSourceId = null;
        $('st-source-status').textContent = '보관함 에셋을 기준 소스로 사용합니다.';
      }
    });

    $('st-duration-chips').addEventListener('click', e => {
      const chip = e.target.closest('[data-st-dur]');
      if (!chip) return;
      $('st-duration').value = chip.dataset.stDur;
      syncDurationChips('st', chip.dataset.stDur);
    });
    $('st-duration').addEventListener('input', () => syncDurationChips('st', $('st-duration').value));

    // ElevenLabs category, duration, variations
    $('el-cat-group').addEventListener('click', e => {
      const btn = e.target.closest('[data-el-cat]');
      if (!btn) return;
      state.elCategory = btn.dataset.elCat;
      $('el-cat-group').querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b === btn));
      renderElevenPresets();
    });

    $('el-duration-chips').addEventListener('click', e => {
      const chip = e.target.closest('[data-el-dur]');
      if (!chip) return;
      const v = chip.dataset.elDur;
      if (v === 'auto') {
        state.elDurationAuto = true;
        $('el-duration-display').textContent = 'Auto (AI 결정)';
      } else {
        state.elDurationAuto = false;
        $('el-duration').value = v;
        $('el-duration-display').textContent = `${v}초`;
      }
      syncDurationChips('el', v);
    });

    $('el-duration').addEventListener('input', () => {
      state.elDurationAuto = false;
      $('el-duration-display').textContent = `${$('el-duration').value}초`;
      syncDurationChips('el', $('el-duration').value);
    });

    $('el-influence').addEventListener('input', () => { $('el-influence-val').textContent = $('el-influence').value; });

    $('el-var-group').addEventListener('click', e => {
      const btn = e.target.closest('[data-el-var]');
      if (!btn) return;
      state.elVariations = Number(btn.dataset.elVar) || 1;
      $('el-var-group').querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b === btn));
    });

    $('el-loop').addEventListener('change', () => {
      if ($('el-loop').checked && $('el-model').value === 'eleven_text_to_sound_v3') {
        showToast('심리스 루프 생성 시 ElevenLabs v2 루프 모델이 자동 적용됩니다.', 'ok', 2800);
      }
    });

    $('st-prompt').addEventListener('input', updateCharCounts);
    $('el-prompt').addEventListener('input', updateCharCounts);

    // Generate & Cancel
    $('st-generate-btn').addEventListener('click', submitStabilityJob);
    $('el-generate-btn').addEventListener('click', submitElevenJob);
    $('st-cancel-btn').addEventListener('click', cancelActiveJob);
    $('el-cancel-btn').addEventListener('click', cancelActiveJob);
    $('starter-pack-btn').addEventListener('click', generateStarterPack);

    // Waveform Deck Controls
    $('deck-play-btn').addEventListener('click', () => {
      if (deckIsPlaying) {
        const asset = getSelectedAsset();
        const buf = asset ? state.decodedBuffers.get(asset.id) : null;
        if (buf) deckOffsetSec = currentDeckPosition(buf);
        stopDeckPlayback(false);
      } else {
        startDeckPlayback();
      }
    });
    $('deck-stop-btn').addEventListener('click', () => stopDeckPlayback(true));
    $('deck-loop-btn').addEventListener('click', () => {
      deckLoop = !deckLoop;
      updateLoopButton();
      if (deckSource) deckSource.loop = deckLoop;
    });
    $('deck-volume').addEventListener('input', () => {
      if (deckGain) deckGain.gain.value = Number($('deck-volume').value);
    });
    $('deck-rate').addEventListener('change', () => {
      if (deckIsPlaying) startDeckPlayback(currentDeckPosition(state.decodedBuffers.get(state.selectedAssetId)));
    });
    $('waveform-canvas').addEventListener('click', e => {
      const asset = getSelectedAsset();
      const buf = asset ? state.decodedBuffers.get(asset.id) : null;
      if (!buf) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const sec = frac * buf.duration;
      deckOffsetSec = sec;
      $('time-current').textContent = formatTime(sec);
      drawWaveform(buf, sec);
      if (deckIsPlaying) startDeckPlayback(sec);
    });
    for (const id of ['trim-start', 'trim-end']) {
      $(id).addEventListener('change', () => {
        const asset = getSelectedAsset();
        const buf = asset ? state.decodedBuffers.get(asset.id) : null;
        if (buf) drawWaveform(buf, deckOffsetSec);
      });
    }
    $('trim-silence-btn').addEventListener('click', autoTrimSilence);
    $('export-wav-btn').addEventListener('click', exportProcessedWav);
    $('deck-assign-slot').addEventListener('change', e => {
      if (e.target.value) assignSelectedAssetToSlot(e.target.value);
    });

    // Game State Mixer Controls
    $('mixer-toggle-btn').addEventListener('click', () => {
      if (mixer.running) stopMixer();
      else startMixer();
    });
    document.querySelectorAll('[data-switch-state]').forEach(btn => {
      btn.addEventListener('click', () => switchMixerState(btn.dataset.switchState));
    });
    document.querySelectorAll('.state-card').forEach(card => {
      card.addEventListener('click', e => {
        if (e.target.closest('button')) return;
        switchMixerState(card.dataset.mixerState);
      });
    });
    $('mixer-xfade').addEventListener('input', () => { $('mixer-xfade-val').textContent = `${Number($('mixer-xfade').value).toFixed(1)}s`; });
    $('mixer-bgm-vol').addEventListener('input', () => { if (mixer.bgmMasterGain) mixer.bgmMasterGain.gain.value = Number($('mixer-bgm-vol').value); });
    $('mixer-amb-vol').addEventListener('input', () => { if (mixer.ambMasterGain) mixer.ambMasterGain.gain.value = Number($('mixer-amb-vol').value); });
    $('mixer-sfx-vol').addEventListener('input', () => { if (mixer.sfxMasterGain) mixer.sfxMasterGain.gain.value = Number($('mixer-sfx-vol').value); });

    // Keyboard shortcuts 1..9 for SFX Trigger Pads
    window.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key >= '1' && e.key <= '9') {
        triggerSfxPad(`sfx_pad_${e.key}`);
      }
    });

    // Vault & Snippets
    $('vault-filter-provider').addEventListener('change', renderVault);
    $('vault-filter-cat').addEventListener('change', renderVault);
    $('export-pack-btn').addEventListener('click', async () => {
      try {
        const pack = await apiJson('/api/audio-lab/pack.json');
        const blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'playforge-audio-pack.json';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        showToast('게임 오디오 팩 JSON을 다운로드했습니다.');
      } catch (err) {
        showToast(`팩 내보내기 실패: ${err.message}`, 'err');
      }
    });

    document.querySelectorAll('[data-snippet-lang]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.snippetLang = btn.dataset.snippetLang;
        document.querySelectorAll('[data-snippet-lang]').forEach(b => b.classList.toggle('active', b === btn));
        renderSnippet();
      });
    });
    $('copy-snippet-btn').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText($('code-snippet').textContent);
        showToast('통합 코드 스니펫을 클립보드에 복사했습니다.');
      } catch {
        showToast('클립보드 복사에 실패했습니다.', 'err');
      }
    });

    // Config Modal
    $('open-config-btn').addEventListener('click', () => {
      $('config-modal').hidden = false;
      refreshAccounts();
    });
    $('close-config-btn').addEventListener('click', () => { $('config-modal').hidden = true; });
    $('config-modal').addEventListener('click', e => {
      if (e.target === $('config-modal')) $('config-modal').hidden = true;
    });
    $('cfg-refresh-accounts').addEventListener('click', refreshAccounts);
    $('cfg-save-btn').addEventListener('click', () => saveConfig());
    $('cfg-st-clear').addEventListener('click', () => saveConfig({ clearStabilityKey: true, stabilityMode: 'simulation' }));
    $('cfg-el-clear').addEventListener('click', () => saveConfig({ clearElevenlabsKey: true, elevenlabsMode: 'simulation' }));
  }

  // ── Bootstrap ──
  async function init() {
    drawEmptyWaveform();
    bindEvents();
    try {
      await Promise.all([refreshStatus(), refreshPresets(), refreshAssets()]);
      if (state.assets.length) {
        await selectAsset(state.assets[0].id, false);
      }
    } catch (err) {
      showToast(`초기화 오류: ${err.message}`, 'err', 5000);
    }
  }

  init();
})();
