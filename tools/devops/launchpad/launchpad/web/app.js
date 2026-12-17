const DEBUG_FLAGS = [
  { flag: '--verbose', label: '--verbose' },
  { flag: '--debug-collisions', label: '--debug-collisions' },
  { flag: '--debug-navigation', label: '--debug-navigation' },
  { flag: '--debug-paths', label: '--debug-paths' },
  { flag: '--always-on-top', label: '--always-on-top' },
  { flag: '--disable-vsync', label: '--disable-vsync' },
  { flag: '--single-window', label: '--single-window' },
  { flag: '--print-fps', label: '--print-fps' },
  { flag: '--gpu-validation', label: '--gpu-validation' },
];

const RESOLUTIONS = ['', '1280x720', '1600x900', '1920x1080', '2560x1440', '960x540', '800x600'];

const state = {
  engines: [],
  demos: [],
  presets: {},
  runs: [],
  category: 'all',
  subcategory: 'all',
  search: '',
  selectedDemoId: null,
  selectedShotIdx: 0,
  activeRunId: null,
  configByDemo: {},
  rawCmdEdited: false,
  rawCmdText: '',
  lastBuiltPlan: null,
  capturingDemoId: null,
  suiteSettings: {
    defaultTerminalMode: 'window',
    defaultResolution: '1280x720',
  },
};

function applySharedSuiteSettings(s) {
  if (!s) return;
  const eff = s.effectiveTheme || (s.theme === 'system'
    ? (window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
    : (s.theme || 'dark'));
  document.documentElement.setAttribute('data-theme', eff);
  document.documentElement.setAttribute('data-accent', s.accent || 'blue');
  document.documentElement.setAttribute('data-density', s.density || 'normal');
  state.suiteSettings = {
    defaultTerminalMode: s.defaultTerminalMode || 'window',
    defaultResolution: s.defaultResolution || '1280x720',
  };
}

try {
  const cached = JSON.parse(localStorage.getItem('playforge_suite_settings') || 'null');
  if (cached) applySharedSuiteSettings(cached);
} catch {}

window.addEventListener('message', (e) => {
  if (e.data?.type === 'playforge-suite-settings') {
    applySharedSuiteSettings(e.data.settings);
  }
});
if (window.parent && window.parent !== window) {
  window.parent.postMessage({ type: 'playforge-request-settings' }, '*');
}

const $ = (id) => document.getElementById(id);

function showToast(msg, duration = 2600) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), duration);
}

function defaultConfigForDemo(demo) {
  const saved = state.presets[demo.id];
  const mode = (demo.modes || []).find((m) => m.id === (saved?.modeId || demo.defaultModeId)) || (demo.modes || [])[0];
  return {
    modeId: mode?.id || 'default',
    engineId: saved?.engineId || mode?.engineId || demo.defaultEngineId || 'godot-4.7.2',
    launchKind: saved?.launchKind || 'auto',
    renderer: saved?.renderer ?? mode?.renderer ?? '',
    windowMode: saved?.windowMode || mode?.windowMode || 'windowed',
    resolution: saved?.resolution ?? mode?.resolution ?? state.suiteSettings.defaultResolution ?? '1280x720',
    windowPos: saved?.windowPos || '',
    debugFlags: Array.isArray(saved?.debugFlags) ? [...saved.debugFlags] : [],
    sceneOverride: saved?.sceneOverride || '',
    extraEngineArgs: saved?.extraEngineArgs || '',
    extraUserArgs: saved?.extraUserArgs || '',
    includeModeUserArgs: saved?.includeModeUserArgs !== false,
    runPreCmd: saved?.runPreCmd !== false,
    useConsole: saved?.useConsole !== undefined ? saved.useConsole : true,
    terminalMode: saved?.terminalMode || state.suiteSettings.defaultTerminalMode || 'window',
  };
}

function getDemoConfig(demo) {
  if (!state.configByDemo[demo.id]) {
    state.configByDemo[demo.id] = defaultConfigForDemo(demo);
  }
  return state.configByDemo[demo.id];
}

function getSelectedDemo() {
  return state.demos.find((d) => d.id === state.selectedDemoId) || null;
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function loadCatalog(keepSelection = true) {
  const data = await api('/api/catalog');
  state.engines = data.engines || [];
  state.demos = data.demos || [];
  state.presets = data.presets || {};
  state.runs = data.runs || [];

  $('branchLabel').textContent = `${data.branch} · ${state.demos.length} Demos · CMD Runner`;
  $('cntAll').textContent = state.demos.length;
  $('cntEngine').textContent = state.demos.filter((d) => d.category === 'engine').length;
  $('cntGamedev').textContent = state.demos.filter((d) => d.category === 'gamedev').length;

  if (!keepSelection || !state.selectedDemoId || !state.demos.some((d) => d.id === state.selectedDemoId)) {
    state.selectedDemoId = state.demos[0]?.id || null;
    state.selectedShotIdx = 0;
  }

  renderSubcategories();
  renderCatalog();
  renderInspector();
  await refreshCmdPreview();
  renderRuns();
}

function filteredDemos() {
  const q = state.search.trim().toLowerCase();
  return state.demos.filter((d) => {
    if (state.category !== 'all' && d.category !== state.category) return false;
    if (state.subcategory !== 'all' && d.subcategory !== state.subcategory) return false;
    if (!q) return true;
    const hay = [d.name, d.branch, d.subcategory, d.description, ...(d.tags || [])].join(' ').toLowerCase();
    return hay.includes(q);
  });
}

function renderSubcategories() {
  const wrap = $('subcatPills');
  const pool = state.demos.filter((d) => state.category === 'all' || d.category === state.category);
  const subs = ['all', ...new Set(pool.map((d) => d.subcategory))];
  if (!subs.includes(state.subcategory)) state.subcategory = 'all';

  wrap.innerHTML = subs
    .map(
      (s) =>
        `<button class="pill ${state.subcategory === s ? 'active' : ''}" data-sub="${escapeHtml(s)}">${
          s === 'all' ? '모든 분야' : escapeHtml(s)
        }</button>`
    )
    .join('');

  wrap.querySelectorAll('.pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.subcategory = btn.dataset.sub;
      renderSubcategories();
      renderCatalog();
    });
  });
}

function renderCatalog() {
  const grid = $('demoGrid');
  const list = filteredDemos();
  if (list.length === 0) {
    grid.innerHTML = `<div style="grid-column:1/-1;color:var(--text-muted);text-align:center;padding:30px;">조건에 맞는 데모가 없습니다.</div>`;
    return;
  }

  const engineMap = new Map(state.engines.map((e) => [e.id, e]));

  grid.innerHTML = list
    .map((d) => {
      const shot = d.screenshots[0];
      const isSelected = d.id === state.selectedDemoId;
      const hasPreset = Boolean(state.presets[d.id]);
      const eng = engineMap.get(d.defaultEngineId);
      return `
        <article class="demo-card ${isSelected ? 'selected' : ''}" data-id="${escapeHtml(d.id)}">
          <div class="card-thumb">
            ${
              shot
                ? `<img src="${escapeHtml(shot.url)}" alt="${escapeHtml(d.name)}" />`
                : `<div class="thumb-placeholder"><span>📷 스샷 없음</span><span>선택 후 '라이브 스샷 캡처' 가능</span></div>`
            }
            <div class="thumb-badges">
              <span class="badge ${d.category === 'engine' ? 'badge-engine' : 'badge-gamedev'}">
                ${d.category === 'engine' ? 'ENGINE' : 'GAMEDEV'} · ${escapeHtml(d.subcategory)}
              </span>
              ${
                d.screenshots.length > 0
                  ? `<span class="badge badge-shotcount">🖼 ${d.screenshots.length}</span>`
                  : ''
              }
            </div>
            ${hasPreset ? `<span class="badge badge-preset">★ 저장된 옵션</span>` : ''}
          </div>
          <div class="card-body">
            <div class="card-title-row">
              <div class="card-title">${escapeHtml(d.name)}</div>
              <span class="dot ${d.projectExists && d.engineAvailable ? 'ok' : 'err'}" title="${
                d.projectExists ? 'project.godot 확인됨' : 'project.godot 없음'
              }"></span>
            </div>
            <div class="card-branch">${escapeHtml(d.branch)} · ${escapeHtml(eng?.shortName || d.defaultEngineId)}</div>
            <div class="card-desc">${escapeHtml(d.description)}</div>
            <div class="card-footer">
              <button class="btn btn-sm btn-primary" data-quick-launch="${escapeHtml(d.id)}" title="현재/기본 옵션으로 즉시 CMD 실행">▶ 실행</button>
              <button class="btn btn-sm" data-open-config="${escapeHtml(d.id)}">⚙ 옵션 (${d.modes.length}모드)</button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  grid.querySelectorAll('.demo-card').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-quick-launch]')) return;
      const id = card.dataset.id;
      selectDemo(id, true);
    });
  });

  grid.querySelectorAll('[data-quick-launch]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.quickLaunch;
      await selectDemo(id, false);
      await launchSelectedDemo(false);
    });
  });

  grid.querySelectorAll('[data-open-config]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      selectDemo(btn.dataset.openConfig, true);
    });
  });
}

async function selectDemo(demoId, switchNarrowToInspector = false) {
  state.selectedDemoId = demoId;
  state.selectedShotIdx = 0;
  state.rawCmdEdited = false;
  state.rawCmdText = '';
  renderCatalog();
  renderInspector();
  await refreshCmdPreview();
  if (switchNarrowToInspector && window.innerWidth < 960) {
    setNarrowView('inspector');
  }
}

function setNarrowView(mode) {
  const ws = $('workspace');
  ws.classList.remove('narrow-show-catalog', 'narrow-show-inspector');
  ws.classList.add(mode === 'inspector' ? 'narrow-show-inspector' : 'narrow-show-catalog');
  $('btnShowCatalog').classList.toggle('btn-primary', mode === 'catalog');
  $('btnShowInspector').classList.toggle('btn-primary', mode === 'inspector');
}

function renderInspector() {
  const panel = $('inspectorPanel');
  const demo = getSelectedDemo();
  if (!demo) {
    panel.innerHTML = `<div style="color:var(--text-muted);text-align:center;padding:30px;">선택된 데모가 없습니다.</div>`;
    return;
  }

  const cfg = getDemoConfig(demo);
  const shots = demo.screenshots || [];
  if (state.selectedShotIdx >= shots.length) state.selectedShotIdx = 0;
  const activeShot = shots[state.selectedShotIdx] || null;
  const isCapturing = state.capturingDemoId === demo.id;

  panel.innerHTML = `
    <div class="inspector-header">
      <div>
        <div class="inspector-title">${escapeHtml(demo.name)}</div>
        <div class="inspector-meta">
          <span class="meta-chip">${escapeHtml(demo.branch)}</span>
          <span class="meta-chip">${escapeHtml(demo.subcategory)}</span>
          <span class="meta-chip" style="color:${demo.projectExists ? '#86efac' : '#fda4af'}">
            ${demo.projectExists ? '● project.godot OK' : '● 경로 없음'}
          </span>
        </div>
      </div>
      <div class="action-row">
        <button class="btn btn-sm" id="btnOpenFolder" title="Explorer로 프로젝트 폴더 열기">📂 폴더</button>
        <button class="btn btn-sm" id="btnCaptureShot" ${isCapturing ? 'disabled' : ''}>
          ${isCapturing ? '⏳ 캡처 중...' : '📸 스샷 캡처'}
        </button>
      </div>
    </div>

    <div style="font-size:12px;color:var(--text-muted);">${escapeHtml(demo.description)}</div>

    <!-- Screenshot Stage -->
    <div>
      <div class="shot-stage" id="shotStage">
        ${
          activeShot
            ? `<img src="${escapeHtml(activeShot.url)}" alt="${escapeHtml(activeShot.caption)}" id="mainShotImg" />
               <div class="shot-caption-bar">
                 <span>${escapeHtml(activeShot.caption)}</span>
                 <span>${state.selectedShotIdx + 1} / ${shots.length} · 클릭 확대</span>
               </div>`
            : `<div class="thumb-placeholder" style="height:100%;">
                 <span style="font-size:13px;">📷 등록된 스크린샷이 없습니다</span>
                 <span>우상단 '📸 스샷 캡처' 버튼으로 Godot 실행 화면을 바로 찍을 수 있습니다.</span>
               </div>`
        }
      </div>
      ${
        shots.length > 1
          ? `<div class="shot-thumbs" style="margin-top:6px;">
               ${shots
                 .map(
                   (s, idx) => `
                   <div class="shot-thumb ${idx === state.selectedShotIdx ? 'active' : ''}" data-shot-idx="${idx}" title="${escapeHtml(s.caption)}">
                     <img src="${escapeHtml(s.url)}" alt="${escapeHtml(s.caption)}" loading="lazy" />
                   </div>`
                 )
                 .join('')}
             </div>`
          : ''
      }
    </div>

    <!-- Mode Presets -->
    <div>
      <div class="section-label">
        <span>1. 실행 모드 선택 (Mode Preset)</span>
        <span style="font-family:var(--font-mono);font-size:10px;">${demo.modes.length}개 프리셋</span>
      </div>
      <div class="mode-grid">
        ${demo.modes
          .map(
            (m) => `
            <button class="mode-btn ${cfg.modeId === m.id ? 'active' : ''}" data-mode-id="${escapeHtml(m.id)}">
              <div class="mode-btn-title">${escapeHtml(m.label)}</div>
              <div class="mode-btn-desc">${escapeHtml(m.desc || '')}</div>
            </button>`
          )
          .join('')}
      </div>
    </div>

    <!-- Engine & Launch Options -->
    <div>
      <div class="section-label">
        <span>2. 엔진 & 실행 옵션</span>
        <button class="btn btn-sm" id="btnResetDemoCfg">기본값 복원</button>
      </div>
      <div class="opt-grid">
        <div class="field full">
          <label>Godot 엔진 바이너리</label>
          <select id="optEngineId">
            ${state.engines
              .map(
                (e) =>
                  `<option value="${escapeHtml(e.id)}" ${cfg.engineId === e.id ? 'selected' : ''}>
                    ${e.available ? '●' : '○'} ${escapeHtml(e.name)} (${escapeHtml(e.version)})
                  </option>`
              )
              .join('')}
          </select>
        </div>

        <div class="field">
          <label>실행 타입 (Launch Kind)</label>
          <select id="optLaunchKind">
            <option value="auto" ${cfg.launchKind === 'auto' ? 'selected' : ''}>모드 기본값</option>
            <option value="play" ${cfg.launchKind === 'play' ? 'selected' : ''}>플레이 런타임 (Play)</option>
            <option value="editor" ${cfg.launchKind === 'editor' ? 'selected' : ''}>에디터 열기 (--editor)</option>
            <option value="headless" ${cfg.launchKind === 'headless' ? 'selected' : ''}>헤드리스 (--headless)</option>
          </select>
        </div>

        <div class="field">
          <label>렌더러 (--rendering-method)</label>
          <select id="optRenderer">
            <option value="" ${cfg.renderer === '' ? 'selected' : ''}>프로젝트 기본값</option>
            <option value="forward_plus" ${cfg.renderer === 'forward_plus' ? 'selected' : ''}>forward_plus (Vulkan)</option>
            <option value="mobile" ${cfg.renderer === 'mobile' ? 'selected' : ''}>mobile (Vulkan Mobile)</option>
            <option value="gl_compatibility" ${cfg.renderer === 'gl_compatibility' ? 'selected' : ''}>gl_compatibility (OpenGL)</option>
          </select>
        </div>

        <div class="field">
          <label>창 모드</label>
          <select id="optWindowMode">
            <option value="default" ${cfg.windowMode === 'default' ? 'selected' : ''}>프로젝트 기본</option>
            <option value="windowed" ${cfg.windowMode === 'windowed' ? 'selected' : ''}>창 모드 (--windowed)</option>
            <option value="maximized" ${cfg.windowMode === 'maximized' ? 'selected' : ''}>최대화 (--maximized)</option>
            <option value="fullscreen" ${cfg.windowMode === 'fullscreen' ? 'selected' : ''}>전체화면 (--fullscreen)</option>
            <option value="borderless" ${cfg.windowMode === 'borderless' ? 'selected' : ''}>테두리 없음 (--borderless)</option>
          </select>
        </div>

        <div class="field">
          <label>해상도 (--resolution)</label>
          <select id="optResolution">
            ${RESOLUTIONS.map(
              (r) => `<option value="${r}" ${cfg.resolution === r ? 'selected' : ''}>${r || '기본 해상도'}</option>`
            ).join('')}
          </select>
        </div>

        <div class="field">
          <label>창 위치 (--position, 예: 80,60)</label>
          <input id="optWindowPos" type="text" value="${escapeHtml(cfg.windowPos)}" placeholder="예: 80,60" />
        </div>

        <div class="field">
          <label>씬 오버라이드 (res://...tscn)</label>
          <input id="optSceneOverride" type="text" value="${escapeHtml(cfg.sceneOverride)}" placeholder="비워두면 모드/프로젝트 기본 씬" />
        </div>

        <div class="field full">
          <label>디버그 / 엔진 플래그 토글</label>
          <div class="flag-chips" id="debugFlagChips">
            ${DEBUG_FLAGS.map(
              (f) => `
              <button type="button" class="chip-toggle ${cfg.debugFlags.includes(f.flag) ? 'active' : ''}" data-flag="${f.flag}">
                ${f.label}
              </button>`
            ).join('')}
          </div>
        </div>

        <div class="field full">
          <label>추가 엔진 인자 (Extra Engine Args · '--' 앞)</label>
          <input id="optExtraEngineArgs" type="text" value="${escapeHtml(cfg.extraEngineArgs)}" placeholder="예: --fixed-fps 60 --quit-after 300" />
        </div>

        <div class="field full">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <label>사용자 인자 (User Args · '--' 뒤)</label>
            <label class="checkbox-inline">
              <input type="checkbox" id="optIncludeModeUserArgs" ${cfg.includeModeUserArgs ? 'checked' : ''} />
              모드 기본 인자 포함
            </label>
          </div>
          <input id="optExtraUserArgs" type="text" value="${escapeHtml(cfg.extraUserArgs)}" placeholder="예: --stage=2 --fresh --bench" />
          ${
            (demo.argHints || []).length > 0
              ? `<div class="flag-chips" style="margin-top:4px;">
                   ${demo.argHints
                     .map(
                       (h) => `
                       <button type="button" class="chip-hint" data-hint-flag="${escapeHtml(h.flag)}" title="${escapeHtml(h.desc)}">
                         + ${escapeHtml(h.flag)}
                       </button>`
                     )
                     .join('')}
                 </div>`
              : ''
          }
        </div>

        <div class="field full" style="flex-direction:row;flex-wrap:wrap;gap:14px;">
          <label class="checkbox-inline">
            <input type="checkbox" id="optUseConsole" ${cfg.useConsole ? 'checked' : ''} />
            콘솔 바이너리 사용 (_console.exe)
          </label>
          ${
            demo.preCmd
              ? `<label class="checkbox-inline">
                   <input type="checkbox" id="optRunPreCmd" ${cfg.runPreCmd ? 'checked' : ''} />
                   사전 링크 스크립트 실행 (preCmd)
                 </label>`
              : ''
          }
        </div>
      </div>
    </div>

    <!-- CMD Execution Mode & Command Preview -->
    <div>
      <div class="section-label">
        <span>3. CMD 실행 방식 & 명령어</span>
        <span id="exeStatusBadge" style="font-family:var(--font-mono);font-size:10px;"></span>
      </div>

      <div class="terminal-mode-row" style="margin-bottom:8px;">
        <button type="button" class="term-opt ${cfg.terminalMode === 'window' ? 'active' : ''}" data-term-mode="window">
          🪟 새 CMD 창 열기
        </button>
        <button type="button" class="term-opt ${cfg.terminalMode === 'embedded' ? 'active' : ''}" data-term-mode="embedded">
          🖥 내장 콘솔 실행
        </button>
        <button type="button" class="term-opt ${cfg.terminalMode === 'detached' ? 'active' : ''}" data-term-mode="detached">
          🚀 백그라운드 실행
        </button>
      </div>

      <div class="cmd-box">
        <div class="cmd-box-header">
          <span>Windows CMD 명령어 (직접 편집 가능)</span>
          <button class="btn btn-sm" id="btnResetRawCmd" style="display:${state.rawCmdEdited ? 'inline-flex' : 'none'};">자동생성 복원</button>
        </div>
        <textarea class="cmd-textarea" id="cmdPreviewInput" spellcheck="false">${escapeHtml(
          state.rawCmdEdited ? state.rawCmdText : state.lastBuiltPlan?.fullCmd || ''
        )}</textarea>
      </div>

      <div class="action-row" style="margin-top:9px;">
        <button class="btn btn-launch" id="btnLaunchCmd" style="flex:1 1 160px;">▶ CMD로 실행</button>
        <button class="btn" id="btnCopyCmd">📋 CMD 복사</button>
        <button class="btn" id="btnExportCmd">💾 .cmd 저장</button>
        <button class="btn" id="btnSavePreset">⭐ 프리셋 저장</button>
      </div>
    </div>
  `;

  bindInspectorEvents(demo, cfg);
}

function bindInspectorEvents(demo, cfg) {
  const mainShotImg = $('mainShotImg');
  if (mainShotImg) {
    mainShotImg.addEventListener('click', () => {
      const s = demo.screenshots[state.selectedShotIdx];
      if (!s) return;
      $('lightboxImg').src = s.url;
      $('lightboxCaption').textContent = `${demo.name} — ${s.caption}`;
      $('lightboxModal').classList.add('open');
    });
  }

  document.querySelectorAll('[data-shot-idx]').forEach((el) => {
    el.addEventListener('click', () => {
      state.selectedShotIdx = Number(el.dataset.shotIdx);
      renderInspector();
    });
  });

  $('btnOpenFolder')?.addEventListener('click', async () => {
    try {
      await api('/api/open-folder', { method: 'POST', body: JSON.stringify({ demoId: demo.id }) });
      showToast('Explorer에서 프로젝트 폴더를 열었습니다.');
    } catch (e) {
      showToast(`폴더 열기 실패: ${e.message}`);
    }
  });

  $('btnCaptureShot')?.addEventListener('click', async () => {
    state.capturingDemoId = demo.id;
    renderInspector();
    showToast(`${demo.name} 라이브 스샷 캡처 중... (Godot 창이 잠시 열립니다)`, 5000);
    try {
      const res = await api('/api/capture', {
        method: 'POST',
        body: JSON.stringify({ demoId: demo.id, ...cfg }),
      });
      showToast(`스샷 캡처 완료! (${Math.round(res.sizeBytes / 1024)}KB)`);
      state.capturingDemoId = null;
      await loadCatalog(true);
    } catch (e) {
      state.capturingDemoId = null;
      renderInspector();
      showToast(`캡처 실패: ${e.message}`, 4500);
    }
  });

  // Mode buttons
  document.querySelectorAll('[data-mode-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const modeId = btn.dataset.modeId;
      const mode = demo.modes.find((m) => m.id === modeId);
      cfg.modeId = modeId;
      if (mode?.engineId) cfg.engineId = mode.engineId;
      if (mode?.renderer !== undefined) cfg.renderer = mode.renderer;
      if (mode?.windowMode) cfg.windowMode = mode.windowMode;
      if (mode?.resolution) cfg.resolution = mode.resolution;
      state.rawCmdEdited = false;
      renderInspector();
      await refreshCmdPreview();
    });
  });

  $('btnResetDemoCfg')?.addEventListener('click', async () => {
    delete state.presets[demo.id];
    state.configByDemo[demo.id] = defaultConfigForDemo(demo);
    state.rawCmdEdited = false;
    renderInspector();
    await refreshCmdPreview();
    showToast('옵션을 기본값으로 복원했습니다.');
  });

  const bindField = (id, key, prop = 'value') => {
    const el = $(id);
    if (!el) return;
    const evt = el.tagName === 'INPUT' && el.type === 'text' ? 'input' : 'change';
    el.addEventListener(evt, async () => {
      cfg[key] = el[prop];
      state.rawCmdEdited = false;
      await refreshCmdPreview();
    });
  };

  bindField('optEngineId', 'engineId');
  bindField('optLaunchKind', 'launchKind');
  bindField('optRenderer', 'renderer');
  bindField('optWindowMode', 'windowMode');
  bindField('optResolution', 'resolution');
  bindField('optWindowPos', 'windowPos');
  bindField('optSceneOverride', 'sceneOverride');
  bindField('optExtraEngineArgs', 'extraEngineArgs');
  bindField('optExtraUserArgs', 'extraUserArgs');
  bindField('optIncludeModeUserArgs', 'includeModeUserArgs', 'checked');
  bindField('optUseConsole', 'useConsole', 'checked');
  bindField('optRunPreCmd', 'runPreCmd', 'checked');

  document.querySelectorAll('[data-flag]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const flag = btn.dataset.flag;
      const idx = cfg.debugFlags.indexOf(flag);
      if (idx === -1) cfg.debugFlags.push(flag);
      else cfg.debugFlags.splice(idx, 1);
      btn.classList.toggle('active');
      state.rawCmdEdited = false;
      await refreshCmdPreview();
    });
  });

  document.querySelectorAll('[data-hint-flag]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const flag = btn.dataset.hintFlag;
      const cur = (cfg.extraUserArgs || '').trim();
      if (!cur.includes(flag)) {
        cfg.extraUserArgs = cur ? `${cur} ${flag}` : flag;
        $('optExtraUserArgs').value = cfg.extraUserArgs;
        state.rawCmdEdited = false;
        await refreshCmdPreview();
      }
    });
  });

  document.querySelectorAll('[data-term-mode]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      cfg.terminalMode = btn.dataset.termMode;
      document.querySelectorAll('[data-term-mode]').forEach((b) => b.classList.toggle('active', b === btn));
      await refreshCmdPreview();
    });
  });

  $('cmdPreviewInput')?.addEventListener('input', (e) => {
    state.rawCmdEdited = true;
    state.rawCmdText = e.target.value;
    const resetBtn = $('btnResetRawCmd');
    if (resetBtn) resetBtn.style.display = 'inline-flex';
  });

  $('btnResetRawCmd')?.addEventListener('click', async () => {
    state.rawCmdEdited = false;
    state.rawCmdText = '';
    await refreshCmdPreview();
    const resetBtn = $('btnResetRawCmd');
    if (resetBtn) resetBtn.style.display = 'none';
  });

  $('btnLaunchCmd')?.addEventListener('click', () => launchSelectedDemo(true));

  $('btnCopyCmd')?.addEventListener('click', async () => {
    const cmdText = $('cmdPreviewInput')?.value || state.lastBuiltPlan?.fullCmd || '';
    try {
      await navigator.clipboard.writeText(cmdText);
      showToast('CMD 명령어를 클립보드에 복사했습니다.');
    } catch {
      $('cmdPreviewInput')?.select();
      document.execCommand('copy');
      showToast('CMD 명령어를 복사했습니다.');
    }
  });

  $('btnExportCmd')?.addEventListener('click', async () => {
    try {
      const payload = {
        demoId: demo.id,
        ...cfg,
        rawCmd: state.rawCmdEdited ? state.rawCmdText : '',
      };
      const res = await api('/api/export-cmd', { method: 'POST', body: JSON.stringify(payload) });
      // Also trigger download
      const blob = new Blob([res.content], { type: 'text/plain;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = res.filename;
      a.click();
      URL.revokeObjectURL(a.href);
      showToast(`저장 완료: saved_cmds/${res.filename}`);
    } catch (e) {
      showToast(`저장 실패: ${e.message}`);
    }
  });

  $('btnSavePreset')?.addEventListener('click', async () => {
    try {
      const res = await api('/api/presets', {
        method: 'POST',
        body: JSON.stringify({ demoId: demo.id, config: cfg }),
      });
      state.presets = res.presets;
      renderCatalog();
      showToast(`'${demo.name}' 실행 프리셋을 저장했습니다.`);
    } catch (e) {
      showToast(`프리셋 저장 실패: ${e.message}`);
    }
  });
}

async function refreshCmdPreview() {
  const demo = getSelectedDemo();
  if (!demo) return;
  const cfg = getDemoConfig(demo);
  try {
    const plan = await api('/api/build-cmd', {
      method: 'POST',
      body: JSON.stringify({ demoId: demo.id, ...cfg }),
    });
    state.lastBuiltPlan = plan;
    const input = $('cmdPreviewInput');
    if (input && !state.rawCmdEdited) {
      input.value = plan.fullCmd;
    }
    const badge = $('exeStatusBadge');
    if (badge) {
      badge.textContent = plan.exeExists ? '● EXE 준비됨' : '● EXE 경로 없음';
      badge.style.color = plan.exeExists ? '#86efac' : '#fda4af';
    }
  } catch (e) {
    showToast(`CMD 생성 오류: ${e.message}`);
  }
}

async function launchSelectedDemo(useRawIfEdited = true) {
  const demo = getSelectedDemo();
  if (!demo) return;
  const cfg = getDemoConfig(demo);
  try {
    const payload = {
      demoId: demo.id,
      ...cfg,
      rawCmd: useRawIfEdited && state.rawCmdEdited ? state.rawCmdText : '',
    };
    const res = await api('/api/launch', { method: 'POST', body: JSON.stringify(payload) });
    state.activeRunId = res.run.runId;
    showToast(`▶ ${demo.name} 실행 시작 (${cfg.terminalMode})`);
    await pollRuns(true);
  } catch (e) {
    showToast(`실행 실패: ${e.message}`, 4000);
  }
}

async function pollRuns(fetchActiveLogs = false) {
  try {
    const data = await api('/api/runs');
    state.runs = data.runs || [];
    renderRuns();
    if (fetchActiveLogs && state.activeRunId) {
      await loadRunLogs(state.activeRunId);
    } else if (state.activeRunId) {
      const active = state.runs.find((r) => r.runId === state.activeRunId);
      if (active && active.status === 'running') {
        await loadRunLogs(state.activeRunId);
      }
    }
  } catch {
    // ignore transient poll errors
  }
}

async function loadRunLogs(runId) {
  try {
    const data = await api(`/api/runs/${encodeURIComponent(runId)}/logs`);
    const run = data.run;
    const wrap = $('logConsoleWrap');
    const box = $('logConsole');
    const title = $('activeLogTitle');
    const killBtn = $('btnKillActiveRun');
    wrap.style.display = 'flex';
    title.textContent = `${run.demoName} · ${run.modeLabel} (PID ${run.pid || '-'}) [${run.status}]`;
    killBtn.style.display = run.status === 'running' ? 'inline-flex' : 'none';
    killBtn.onclick = () => killRun(run.runId);

    box.innerHTML = (run.logs || [])
      .map((l) => `<div class="log-line ${escapeHtml(l.stream)}">${escapeHtml(l.line)}</div>`)
      .join('');
    box.scrollTop = box.scrollHeight;
  } catch {
    // ignore
  }
}

async function killRun(runId) {
  try {
    await api(`/api/runs/${encodeURIComponent(runId)}/kill`, { method: 'POST', body: '{}' });
    showToast('프로세스를 종료했습니다.');
    await pollRuns(true);
  } catch (e) {
    showToast(`종료 실패: ${e.message}`);
  }
}

function renderRuns() {
  const runningCount = state.runs.filter((r) => r.status === 'running').length;
  $('runningLabel').textContent = `실행중 ${runningCount}`;
  $('runningDot').className = `dot ${runningCount > 0 ? 'ok' : ''}`;
  $('btnRunsToggle').classList.toggle('running', runningCount > 0);
  $('runsSummary').textContent = `총 ${state.runs.length}건 · 활성 ${runningCount}건`;

  const list = $('runsList');
  if (state.runs.length === 0) {
    list.innerHTML = `<div style="font-size:11.5px;color:var(--text-dim);">아직 실행한 데모가 없습니다. 데모를 고르고 '▶ CMD로 실행'을 눌러보세요.</div>`;
    return;
  }

  list.innerHTML = state.runs
    .slice(0, 8)
    .map((r) => {
      const elapsed = Math.max(0, Math.round(((r.endedAt || Date.now()) - r.startedAt) / 1000));
      return `
        <div class="run-item ${r.runId === state.activeRunId ? 'active' : ''}" data-run-id="${escapeHtml(r.runId)}">
          <div class="run-head">
            <div style="display:flex;align-items:center;gap:6px;min-width:0;">
              <span class="run-status ${escapeHtml(r.status)}">${escapeHtml(r.status)}</span>
              <strong style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(r.demoName)}</strong>
              <span style="color:var(--text-dim);font-size:11px;">(${escapeHtml(r.modeLabel)})</span>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
              <span style="font-family:var(--font-mono);font-size:10.5px;color:var(--text-muted);">PID ${r.pid || '-'} · ${elapsed}s</span>
              ${
                r.status === 'running'
                  ? `<button class="btn btn-sm btn-danger" data-kill-run="${escapeHtml(r.runId)}">⏹</button>`
                  : ''
              }
            </div>
          </div>
          <div style="font-family:var(--font-mono);font-size:10.5px;color:var(--text-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
            ${escapeHtml(r.command)}
          </div>
        </div>
      `;
    })
    .join('');

  list.querySelectorAll('.run-item').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-kill-run]')) return;
      state.activeRunId = el.dataset.runId;
      renderRuns();
      loadRunLogs(state.activeRunId);
    });
  });

  list.querySelectorAll('[data-kill-run]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      killRun(btn.dataset.killRun);
    });
  });
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Global UI bindings
$('searchInput').addEventListener('input', (e) => {
  state.search = e.target.value;
  renderCatalog();
});

$('categoryTabs').querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.category = btn.dataset.cat;
    state.subcategory = 'all';
    $('categoryTabs')
      .querySelectorAll('.tab-btn')
      .forEach((b) => b.classList.toggle('active', b === btn));
    renderSubcategories();
    renderCatalog();
  });
});

$('btnRefresh').addEventListener('click', () => {
  loadCatalog(true);
  showToast('카탈로그를 새로고침했습니다.');
});

$('btnShowCatalog').addEventListener('click', () => setNarrowView('catalog'));
$('btnShowInspector').addEventListener('click', () => setNarrowView('inspector'));

$('btnRunsToggle').addEventListener('click', () => {
  if (window.innerWidth < 960) setNarrowView('inspector');
  $('runsPanel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
});

$('btnClearRuns').addEventListener('click', async () => {
  try {
    const res = await api('/api/runs', { method: 'DELETE' });
    state.runs = res.runs || [];
    if (!state.runs.some((r) => r.runId === state.activeRunId)) {
      state.activeRunId = null;
      $('logConsoleWrap').style.display = 'none';
    }
    renderRuns();
    showToast('실행 이력을 삭제했습니다.');
  } catch (e) {
    showToast(`이력 삭제 실패: ${e.message}`);
  }
});

$('btnCloseLightbox').addEventListener('click', () => $('lightboxModal').classList.remove('open'));
$('lightboxModal').addEventListener('click', (e) => {
  if (e.target === $('lightboxModal')) $('lightboxModal').classList.remove('open');
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') $('lightboxModal').classList.remove('open');
});

// Boot
loadCatalog(false);
setInterval(() => pollRuns(false), 2500);
