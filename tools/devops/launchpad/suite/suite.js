const $ = (id) => document.getElementById(id);

const TAB_URLS = {
  godot: '/godot',
  playhub: 'http://127.0.0.1:18495/',
  devops: 'http://127.0.0.1:18360/',
};

const state = {
  activeTab: 'godot',
  loadedTabs: new Set(['godot']),
  settings: {
    theme: 'dark',
    accent: 'blue',
    density: 'normal',
    defaultTab: 'last',
    lastTab: 'godot',
    defaultTerminalMode: 'window',
    defaultResolution: '1280x720',
    autoStartBackends: true,
  },
  services: {
    godot: { ok: true, port: 18490 },
    playhub: { ok: false, port: 18495 },
    devops: { ok: false, port: 18360 },
  },
};

function showToast(msg, ms = 2200) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), ms);
}

function resolveEffectiveTheme(themePref) {
  if (themePref === 'system') {
    return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return themePref || 'dark';
}

function applySettingsToShell() {
  const s = state.settings;
  const effTheme = resolveEffectiveTheme(s.theme);
  const root = document.documentElement;
  root.setAttribute('data-theme', effTheme);
  root.setAttribute('data-accent', s.accent || 'blue');
  root.setAttribute('data-density', s.density || 'normal');

  const icons = { dark: '🌙', light: '☀️', midnight: '🌌', system: '💻' };
  $('btnQuickTheme').textContent = icons[s.theme] || '🌙';

  // Adapt external DevOps Workbench iframe in light mode
  const devopsFrame = $('frame-devops');
  if (devopsFrame) {
    devopsFrame.classList.toggle('invert-light', effTheme === 'light');
  }

  // Sync drawer controls
  document.querySelectorAll('[data-theme-val]').forEach((b) =>
    b.classList.toggle('active', b.dataset.themeVal === s.theme)
  );
  document.querySelectorAll('[data-accent-val]').forEach((b) =>
    b.classList.toggle('active', b.dataset.accentVal === s.accent)
  );
  document.querySelectorAll('[data-density-val]').forEach((b) =>
    b.classList.toggle('active', b.dataset.densityVal === s.density)
  );
  $('optDefaultTab').value = s.defaultTab || 'last';
  $('optDefaultTerm').value = s.defaultTerminalMode || 'window';
  $('optDefaultRes').value = s.defaultResolution || '1280x720';
  $('optAutoStart').checked = s.autoStartBackends !== false;

  try {
    localStorage.setItem('playforge_suite_settings', JSON.stringify({ ...s, effectiveTheme: effTheme }));
  } catch {}

  broadcastSettingsToFrames();
}

function broadcastSettingsToFrames() {
  const payload = {
    type: 'playforge-suite-settings',
    settings: {
      ...state.settings,
      effectiveTheme: resolveEffectiveTheme(state.settings.theme),
    },
  };
  for (const id of ['frame-godot', 'frame-playhub', 'frame-devops']) {
    const frame = $(id);
    if (frame?.contentWindow) {
      try {
        frame.contentWindow.postMessage(payload, '*');
      } catch {}
    }
  }
}

async function saveSettings(patch) {
  state.settings = { ...state.settings, ...patch };
  applySettingsToShell();
  try {
    await fetch('/api/suite/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
  } catch {}
}

async function refreshServices() {
  try {
    const res = await fetch('/api/suite/services');
    const data = await res.json();
    if (data.ok && data.services) {
      state.services = data.services;
      renderServiceDots();
      renderServicesList();
    }
  } catch {}
}

function renderServiceDots() {
  for (const key of ['godot', 'playhub', 'devops']) {
    const dot = $(`dot-${key}`);
    if (!dot) continue;
    const ok = Boolean(state.services[key]?.ok);
    dot.className = `tab-dot ${ok ? 'ok' : 'off'}`;
  }
}

function renderServicesList() {
  const wrap = $('servicesList');
  const rows = [
    { key: 'godot', label: '🎮 Godot Demo Launchpad', port: 18490 },
    { key: 'playhub', label: '🚀 PlayHub Launchpad', port: 18495 },
    { key: 'devops', label: '🔧 빌드·쿡·배포 Workbench', port: 18360 },
  ];
  wrap.innerHTML = rows
    .map((r) => {
      const st = state.services[r.key] || {};
      return `
        <div class="svc-status-row">
          <div>
            <strong>${r.label}</strong>
            <div style="font-family:monospace;font-size:10.5px;color:var(--text-dim);">127.0.0.1:${r.port}</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <span style="color:${st.ok ? '#22c55e' : '#f43f5e'};font-weight:700;font-size:11px;">
              ${st.ok ? `● ON (${st.latencyMs ?? 0}ms)` : '● OFF'}
            </span>
            ${
              !st.ok && r.key !== 'godot'
                ? `<button class="icon-btn" data-ensure-svc="${r.key}">▶ 기동</button>`
                : ''
            }
          </div>
        </div>
      `;
    })
    .join('');

  wrap.querySelectorAll('[data-ensure-svc]').forEach((btn) => {
    btn.addEventListener('click', () => ensureAndLoadTab(btn.dataset.ensureSvc));
  });
}

async function ensureAndLoadTab(tabId) {
  if (tabId === 'godot') return;
  const overlay = $(`overlay-${tabId}`);
  const msg = $(`msg-${tabId}`);
  const frame = $(`frame-${tabId}`);

  await refreshServices();
  if (state.services[tabId]?.ok) {
    overlay?.classList.remove('show');
    if (!state.loadedTabs.has(tabId)) {
      frame.src = TAB_URLS[tabId];
      state.loadedTabs.add(tabId);
    }
    return;
  }

  overlay?.classList.add('show');
  if (state.settings.autoStartBackends !== false) {
    msg.textContent = '백엔드 서버를 자동 기동 중입니다 (Single Instance)...';
    try {
      const res = await fetch('/api/suite/ensure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ service: tabId }),
      });
      const data = await res.json();
      if (data.ok) {
        await refreshServices();
        overlay?.classList.remove('show');
        frame.src = TAB_URLS[tabId];
        state.loadedTabs.add(tabId);
        showToast(`${tabId === 'playhub' ? 'PlayHub Launchpad' : '빌드·쿡·배포 Workbench'} 기동 완료`);
        return;
      }
      msg.textContent = `자동 기동 실패: ${data.error || '알 수 없는 오류'}`;
    } catch (e) {
      msg.textContent = `자동 기동 오류: ${e.message}`;
    }
  } else {
    msg.textContent = '서버가 꺼져 있습니다. 아래 버튼으로 기동하세요.';
  }
}

async function switchTab(tabId, persist = true) {
  if (!TAB_URLS[tabId]) return;
  state.activeTab = tabId;

  document.querySelectorAll('.shell-tab').forEach((b) =>
    b.classList.toggle('active', b.dataset.tab === tabId)
  );
  document.querySelectorAll('.tab-pane').forEach((p) =>
    p.classList.toggle('active', p.id === `pane-${tabId}`)
  );

  if (tabId !== 'godot' && !state.loadedTabs.has(tabId)) {
    await ensureAndLoadTab(tabId);
  } else if (tabId !== 'godot') {
    await refreshServices();
    if (!state.services[tabId]?.ok) {
      await ensureAndLoadTab(tabId);
    }
  }

  broadcastSettingsToFrames();
  if (persist) {
    saveSettings({ lastTab: tabId });
  }
}

// Frame load -> push settings right away
for (const id of ['frame-godot', 'frame-playhub', 'frame-devops']) {
  $(id)?.addEventListener('load', () => {
    setTimeout(broadcastSettingsToFrames, 80);
  });
}

// Listen for child frames requesting current settings
window.addEventListener('message', (e) => {
  if (e.data?.type === 'playforge-request-settings') {
    broadcastSettingsToFrames();
  }
});

// UI bindings
document.querySelectorAll('.shell-tab').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab, true));
});

$('btnQuickTheme').addEventListener('click', () => {
  const order = ['dark', 'light', 'midnight'];
  const next = order[(order.indexOf(state.settings.theme) + 1) % order.length];
  saveSettings({ theme: next });
  showToast(`테마 변경: ${next}`);
});

$('btnReloadTab').addEventListener('click', () => {
  const frame = $(`frame-${state.activeTab}`);
  if (frame) {
    frame.src = TAB_URLS[state.activeTab];
    showToast('현재 탭을 새로고침했습니다.');
  }
});

$('btnOpenExt').addEventListener('click', () => {
  const url = state.activeTab === 'godot' ? `http://127.0.0.1:18490/godot` : TAB_URLS[state.activeTab];
  window.open(url, '_blank', 'noopener');
});

$('btnOpenSettings').addEventListener('click', () => {
  refreshServices();
  $('settingsDrawer').classList.add('open');
});
$('btnCloseSettings').addEventListener('click', () => $('settingsDrawer').classList.remove('open'));
$('settingsDrawer').addEventListener('click', (e) => {
  if (e.target === $('settingsDrawer')) $('settingsDrawer').classList.remove('open');
});

document.querySelectorAll('[data-theme-val]').forEach((b) => {
  b.addEventListener('click', () => saveSettings({ theme: b.dataset.themeVal }));
});
document.querySelectorAll('[data-accent-val]').forEach((b) => {
  b.addEventListener('click', () => saveSettings({ accent: b.dataset.accentVal }));
});
document.querySelectorAll('[data-density-val]').forEach((b) => {
  b.addEventListener('click', () => saveSettings({ density: b.dataset.densityVal }));
});

$('optDefaultTab').addEventListener('change', (e) => saveSettings({ defaultTab: e.target.value }));
$('optDefaultTerm').addEventListener('change', (e) => saveSettings({ defaultTerminalMode: e.target.value }));
$('optDefaultRes').addEventListener('change', (e) => saveSettings({ defaultResolution: e.target.value }));
$('optAutoStart').addEventListener('change', (e) => saveSettings({ autoStartBackends: e.target.checked }));
$('btnCheckServices').addEventListener('click', async () => {
  await refreshServices();
  showToast('서비스 상태를 갱신했습니다.');
});

$('btnStartPlayhub').addEventListener('click', () => ensureAndLoadTab('playhub'));
$('btnStartDevops').addEventListener('click', () => ensureAndLoadTab('devops'));

window.matchMedia?.('(prefers-color-scheme: light)').addEventListener('change', () => {
  if (state.settings.theme === 'system') applySettingsToShell();
});

// Boot
async function boot() {
  try {
    const res = await fetch('/api/suite/settings');
    const data = await res.json();
    if (data.ok && data.settings) {
      state.settings = { ...state.settings, ...data.settings };
    }
  } catch {}
  applySettingsToShell();
  await refreshServices();

  const urlTab = new URLSearchParams(location.search).get('tab');
  const initialTab =
    urlTab && TAB_URLS[urlTab]
      ? urlTab
      : state.settings.defaultTab === 'last'
        ? state.settings.lastTab || 'godot'
        : state.settings.defaultTab || 'godot';

  await switchTab(initialTab, false);
  setInterval(refreshServices, 8000);
}

boot();
