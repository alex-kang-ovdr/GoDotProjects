const state = {
  environments: [],
  localStatus: { hub: false, admin: false, forge: false },
  probesByEnv: {},
  aos: null,
  tasks: [],
  selectedEnvId: 'local',
  selectedSerial: '',
  selectedApkPath: '',
  selectedPackageId: '',
  buildRepoId: 'PlayHub-Platform',
  buildStage: 'cfgDebug',
  autoReverseLocal: true,
  activeTaskId: null,
  viewerUrl: '',
};

const $ = (id) => document.getElementById(id);

function applySharedSuiteSettings(s) {
  if (!s) return;
  const eff = s.effectiveTheme || (s.theme === 'system'
    ? (window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
    : (s.theme || 'dark'));
  document.documentElement.setAttribute('data-theme', eff);
  document.documentElement.setAttribute('data-accent', s.accent || 'blue');
  document.documentElement.setAttribute('data-density', s.density || 'normal');
}

window.addEventListener('message', (e) => {
  if (e.data?.type === 'playforge-suite-settings') {
    applySharedSuiteSettings(e.data.settings);
  }
});
if (window.parent && window.parent !== window) {
  window.parent.postMessage({ type: 'playforge-request-settings' }, '*');
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(msg, ms = 2800) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), ms);
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function getSelectedEnv() {
  return state.environments.find((e) => e.id === state.selectedEnvId) || state.environments[0] || null;
}

async function loadState(autoProbe = true) {
  const data = await api('/api/state');
  state.environments = data.environments || [];
  state.localStatus = data.localStatus || { hub: false, admin: false, forge: false };
  state.aos = data.aos || null;
  state.tasks = data.tasks || [];

  // Default AOS selections
  const onlineDevices = (state.aos?.devices || []).filter((d) => d.state === 'device');
  if (!state.selectedSerial || !onlineDevices.some((d) => d.serial === state.selectedSerial)) {
    state.selectedSerial = onlineDevices[0]?.serial || '';
  }
  const apks = state.aos?.apks || [];
  if (!state.selectedApkPath || !apks.some((a) => a.path === state.selectedApkPath)) {
    state.selectedApkPath = apks[0]?.path || '';
  }
  const selDev = onlineDevices.find((d) => d.serial === state.selectedSerial);
  if (!state.selectedPackageId) {
    state.selectedPackageId =
      selDev?.installedPackages?.[0] || apks.find((a) => a.path === state.selectedApkPath)?.packageId || 'com.playhub.gamedev.debug';
  }

  renderEnvTabs();
  renderServices();
  renderAos();
  renderTasks();

  if (autoProbe) {
    await probeCurrentEnv(true);
  }
}

async function probeCurrentEnv(silent = false) {
  const env = getSelectedEnv();
  if (!env) return;
  state.probesByEnv[env.id] = { checking: true };
  renderServices();
  try {
    const res = await api('/api/probe', { method: 'POST', body: JSON.stringify({ envId: env.id }) });
    state.probesByEnv[env.id] = res.results;
    if (env.isLocal) {
      state.localStatus = {
        hub: Boolean(res.results.hub?.ok),
        admin: Boolean(res.results.admin?.ok),
        forge: Boolean(res.results.forge?.ok),
      };
    }
    renderServices();
    if (!silent) showToast(`${env.label} 상태 확인 완료`);
  } catch (e) {
    if (!silent) showToast(`상태 확인 실패: ${e.message}`);
  }
}

function renderEnvTabs() {
  const wrap = $('envTabs');
  wrap.innerHTML = state.environments
    .map(
      (e) => `
      <button class="env-tab ${e.id === state.selectedEnvId ? 'active' : ''}" data-env="${escapeHtml(e.id)}" data-tone="${escapeHtml(e.tone)}">
        <span>${e.isLocal ? '💻' : '☁️'}</span>
        <span>${escapeHtml(e.label)}</span>
      </button>`
    )
    .join('');

  wrap.querySelectorAll('.env-tab').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.selectedEnvId = btn.dataset.env;
      renderEnvTabs();
      renderServices();
      renderAos();
      await probeCurrentEnv(true);
    });
  });
}

function renderServices() {
  const env = getSelectedEnv();
  if (!env) return;

  $('envSectionTitle').textContent = `${env.isLocal ? '💻' : '☁️'} ${env.label} — Hub · Hub-Admin · Forge`;
  $('envSectionDesc').textContent = env.description;

  const quick = $('localQuickActions');
  if (env.isLocal) {
    quick.innerHTML = `
      <button class="btn btn-sm btn-green" id="btnStartLocalHub">▶ Hub+Admin 기동 (18130/18131)</button>
      <button class="btn btn-sm btn-green" id="btnStartLocalForge">▶ Forge 기동 (4177)</button>
      <button class="btn btn-sm btn-danger" id="btnStopLocalAll">⏹ 로컬 전체 중지</button>
    `;
    $('btnStartLocalHub').onclick = () => startLocal('hub');
    $('btnStartLocalForge').onclick = () => startLocal('forge');
    $('btnStopLocalAll').onclick = async () => {
      await stopLocal('hub');
      await stopLocal('forge');
    };
  } else {
    quick.innerHTML = `
      <span class="chip">GCP Hub: ${escapeHtml(env.gcpHubProject || '-')}</span>
      <span class="chip">GCP Forge: ${escapeHtml(env.gcpForgeProject || '-')}</span>
    `;
  }

  const probe = state.probesByEnv[env.id] || {};
  const meta = [
    { key: 'hub', icon: '🏠', label: 'Hub' },
    { key: 'admin', icon: '🛡', label: 'Hub-Admin' },
    { key: 'forge', icon: '⚒', label: 'Forge' },
  ];

  $('serviceGrid').innerHTML = meta
    .map(({ key, icon, label }) => {
      const svc = env.services[key];
      const st = probe.checking ? { checking: true } : probe[key];
      let pillHtml = `<span class="status-pill checking">● 확인 중...</span>`;
      if (st && !st.checking) {
        pillHtml = st.ok
          ? `<span class="status-pill online">● ONLINE ${st.status} · ${st.latencyMs}ms</span>`
          : `<span class="status-pill offline">● ${escapeHtml(st.error || 'OFFLINE')}</span>`;
      }

      const localBtns = env.isLocal
        ? key === 'forge'
          ? state.localStatus.forge
            ? `<button class="btn btn-sm btn-danger" data-stop-local="forge">⏹ 중지</button>`
            : `<button class="btn btn-sm btn-green" data-start-local="forge">▶ 기동</button>`
          : state.localStatus[key]
            ? `<button class="btn btn-sm btn-danger" data-stop-local="hub">⏹ 중지</button>`
            : `<button class="btn btn-sm btn-green" data-start-local="hub">▶ 기동</button>`
        : '';

      return `
        <article class="svc-card">
          <div class="svc-head">
            <div class="svc-name"><span>${icon}</span><span>${escapeHtml(label)}</span></div>
            ${pillHtml}
          </div>

          <div class="url-row">
            <input class="url-input" data-url-input="${key}" value="${escapeHtml(svc.url)}" />
            <button class="btn btn-sm" data-save-url="${key}" title="URL 수정 저장">저장</button>
          </div>

          ${
            svc.altUrl
              ? `<div class="alt-link">
                   <span>대체 주소:</span>
                   <a href="${escapeHtml(svc.altUrl)}" target="_blank" rel="noopener">${escapeHtml(svc.altUrl)}</a>
                 </div>`
              : ''
          }

          <div class="svc-note">
            ${escapeHtml(svc.note || '')}
            ${st?.buildId ? ` · build: <code>${escapeHtml(st.buildId)}</code>` : ''}
          </div>

          <div class="btn-row" style="margin-top:auto;padding-top:4px;">
            <button class="btn btn-sm btn-primary" data-open-embed="${key}">🪟 페이지 내 열기</button>
            <button class="btn btn-sm" data-open-ext="${key}">↗ 새 창</button>
            <button class="btn btn-sm" data-copy-url="${key}">📋</button>
            ${localBtns}
          </div>
        </article>
      `;
    })
    .join('');

  $('serviceGrid').querySelectorAll('[data-open-embed]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const key = btn.dataset.openEmbed;
      const url = getServiceInputUrl(key);
      if (env.isLocal && !state.localStatus[key]) {
        showToast(`로컬 ${key} 서버를 먼저 기동합니다...`);
        await startLocal(key === 'forge' ? 'forge' : 'hub');
      }
      openViewer(`${env.shortLabel} · ${key.toUpperCase()}`, url);
    });
  });

  $('serviceGrid').querySelectorAll('[data-open-ext]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const key = btn.dataset.openExt;
      const url = getServiceInputUrl(key);
      if (env.isLocal && !state.localStatus[key]) {
        showToast(`로컬 ${key} 서버를 기동한 뒤 엽니다...`);
        await startLocal(key === 'forge' ? 'forge' : 'hub');
      }
      try {
        await api('/api/open-external', { method: 'POST', body: JSON.stringify({ url }) });
        showToast(`브라우저에서 열었습니다: ${url}`);
      } catch {
        window.open(url, '_blank', 'noopener');
      }
    });
  });

  $('serviceGrid').querySelectorAll('[data-copy-url]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const url = getServiceInputUrl(btn.dataset.copyUrl);
      await navigator.clipboard.writeText(url);
      showToast('URL 복사됨');
    });
  });

  $('serviceGrid').querySelectorAll('[data-save-url]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const key = btn.dataset.saveUrl;
      const url = getServiceInputUrl(key);
      await api('/api/env/override', {
        method: 'POST',
        body: JSON.stringify({ envId: env.id, serviceKey: key, url }),
      });
      showToast(`${env.shortLabel} ${key} URL 저장됨`);
      await loadState(true);
    });
  });

  $('serviceGrid').querySelectorAll('[data-start-local]').forEach((btn) => {
    btn.addEventListener('click', () => startLocal(btn.dataset.startLocal));
  });

  $('serviceGrid').querySelectorAll('[data-stop-local]').forEach((btn) => {
    btn.addEventListener('click', () => stopLocal(btn.dataset.stopLocal));
  });
}

function getServiceInputUrl(key) {
  const input = document.querySelector(`[data-url-input="${key}"]`);
  return input ? input.value.trim() : getSelectedEnv()?.services?.[key]?.url || '';
}

function openViewer(title, url) {
  state.viewerUrl = url;
  $('viewerTitle').textContent = title;
  $('viewerUrl').textContent = url;
  $('viewerFrame').src = url;
  $('viewerWrap').classList.add('open');
  $('viewerWrap').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function startLocal(service) {
  showToast(`로컬 ${service} 서버 기동 중...`, 4000);
  try {
    const res = await api('/api/local/start', { method: 'POST', body: JSON.stringify({ service }) });
    if (res.taskId) {
      state.activeTaskId = res.taskId;
      await loadTaskLogs(res.taskId);
    }
    showToast(res.alreadyRunning ? `로컬 ${service} 이미 실행 중 (Single Instance)` : `로컬 ${service} 기동 완료!`);
    await loadState(true);
  } catch (e) {
    showToast(`기동 실패: ${e.message}`, 4500);
  }
}

async function stopLocal(service) {
  try {
    const res = await api('/api/local/stop', { method: 'POST', body: JSON.stringify({ service }) });
    showToast(`로컬 ${service} 중지 완료 (PID: ${(res.killedPids || []).join(', ') || '없음'})`);
    await loadState(true);
  } catch (e) {
    showToast(`중지 실패: ${e.message}`);
  }
}

// ==========================================
// AOS Emulator & Device UI
// ==========================================
function renderAos() {
  const aos = state.aos;
  if (!aos) return;

  const onlineDevices = (aos.devices || []).filter((d) => d.state === 'device');
  const physicalDevices = onlineDevices.filter((d) => !d.isEmulator);
  const runningEmus = onlineDevices.filter((d) => d.isEmulator);
  const avds = aos.avds || [];

  $('aosSummary').textContent = `실물 USB 디바이스 ${physicalDevices.length}대 · 부팅된 에뮬레이터 ${runningEmus.length}대 · 설치된 AVD ${avds.length}개 · 빌드된 APK ${(aos.apks || []).length}개`;

  const cards = [];

  // Physical USB devices
  for (const d of physicalDevices) {
    const selected = state.selectedSerial === d.serial;
    cards.push(`
      <div class="target-card ${selected ? 'selected' : ''}" data-select-serial="${escapeHtml(d.serial)}">
        <div class="svc-head">
          <strong>📱 실물 디바이스 · ${escapeHtml(d.model)}</strong>
          <span class="status-pill online">● USB 연결됨</span>
        </div>
        <div class="btn-row">
          <span class="chip">${escapeHtml(d.serial)}</span>
          <span class="chip">설치된 PlayHub: ${d.installedPackages.length}개</span>
        </div>
        <div class="svc-note">
          ${d.installedPackages.length ? d.installedPackages.join(', ') : '아직 PlayHub APK 미설치 — 아래에서 APK 설치 후 실행 가능'}
        </div>
        <div class="btn-row">
          <button class="btn btn-sm" data-adb-reverse="${escapeHtml(d.serial)}">🔁 로컬 포트 포워딩 (adb reverse)</button>
        </div>
      </div>
    `);
  }

  // Android Emulators (AVDs)
  for (const avd of avds) {
    const dev = runningEmus.find((d) => d.avdName === avd.name || d.serial === avd.serial);
    const serial = dev?.serial || avd.serial || '';
    const selected = Boolean(serial && state.selectedSerial === serial);
    cards.push(`
      <div class="target-card ${selected ? 'selected' : ''}" ${serial ? `data-select-serial="${escapeHtml(serial)}"` : ''}>
        <div class="svc-head">
          <strong>🖥 Android 에뮬레이터 · ${escapeHtml(avd.name)}</strong>
          ${
            avd.booted
              ? `<span class="status-pill online">● 부팅됨 (${escapeHtml(serial)})</span>`
              : `<span class="status-pill offline">● 꺼짐</span>`
          }
        </div>
        <div class="svc-note">
          ${
            avd.booted
              ? `설치된 PlayHub: ${dev?.installedPackages?.join(', ') || '미설치'} · 로컬 Hub는 10.0.2.2:18130`
              : '에뮬레이터 부팅 후 APK 설치·실행 가능 (Single Instance)'
          }
        </div>
        <div class="btn-row">
          ${
            avd.booted
              ? `<button class="btn btn-sm btn-primary" data-select-serial="${escapeHtml(serial)}">✓ 타깃 선택</button>`
              : `<button class="btn btn-sm btn-green" data-boot-avd="${escapeHtml(avd.name)}">▶ 에뮬레이터 부팅</button>`
          }
        </div>
      </div>
    `);
  }

  if (cards.length === 0) {
    cards.push(`<div class="svc-note">연결된 USB 디바이스나 Android AVD가 없습니다.</div>`);
  }

  $('aosTargetsGrid').innerHTML = cards.join('');

  $('aosTargetsGrid').querySelectorAll('[data-select-serial]').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-adb-reverse]') || e.target.closest('[data-boot-avd]')) return;
      state.selectedSerial = el.dataset.selectSerial;
      const dev = onlineDevices.find((d) => d.serial === state.selectedSerial);
      if (dev?.installedPackages?.[0]) state.selectedPackageId = dev.installedPackages[0];
      renderAos();
    });
  });

  $('aosTargetsGrid').querySelectorAll('[data-boot-avd]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const avdName = btn.dataset.bootAvd;
      showToast(`에뮬레이터(${avdName}) 부팅 중...`, 4000);
      try {
        const res = await api('/api/aos/boot-emulator', { method: 'POST', body: JSON.stringify({ avdName }) });
        if (res.taskId) {
          state.activeTaskId = res.taskId;
          await loadTaskLogs(res.taskId);
        }
        showToast(res.alreadyBooted ? '이미 부팅된 에뮬레이터입니다.' : '에뮬레이터 창을 띄웠습니다. 잠시 후 새로고침하세요.');
        setTimeout(() => refreshAos(), 4000);
      } catch (err) {
        showToast(`부팅 실패: ${err.message}`);
      }
    });
  });

  $('aosTargetsGrid').querySelectorAll('[data-adb-reverse]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const serial = btn.dataset.adbReverse;
      try {
        await api('/api/aos/reverse', { method: 'POST', body: JSON.stringify({ serial }) });
        showToast(`${serial}: tcp:18130 / 18132 / 4177 포트 포워딩 완료!`);
      } catch (err) {
        showToast(`adb reverse 실패: ${err.message}`);
      }
    });
  });

  // AOS Controls
  const env = getSelectedEnv();
  const selDev = onlineDevices.find((d) => d.serial === state.selectedSerial);
  const isEmuTarget = Boolean(selDev?.isEmulator);
  const targetHubUrl = env?.isLocal
    ? isEmuTarget
      ? 'http://10.0.2.2:18130'
      : 'http://127.0.0.1:18130'
    : env?.services?.hub?.url || '';

  const apks = aos.apks || [];
  const selectedApk = apks.find((a) => a.path === state.selectedApkPath) || apks[0] || null;
  const installedPkgs = selDev?.installedPackages || [];

  $('aosControls').innerHTML = `
    <div class="form-grid">
      <div class="field">
        <label>실행 대상 타깃 (ADB Serial)</label>
        <select id="aosSerialSelect">
          ${
            onlineDevices.length
              ? onlineDevices
                  .map(
                    (d) =>
                      `<option value="${escapeHtml(d.serial)}" ${d.serial === state.selectedSerial ? 'selected' : ''}>
                        ${d.isEmulator ? '🖥 에뮬레이터' : '📱 디바이스'} · ${escapeHtml(d.model)} (${escapeHtml(d.serial)})
                      </option>`
                  )
                  .join('')
              : `<option value="">연결된 디바이스/부팅된 에뮬레이터 없음</option>`
          }
        </select>
      </div>

      <div class="field">
        <label>설치/실행할 빌드된 APK</label>
        <select id="aosApkSelect">
          ${
            apks.length
              ? apks
                  .map(
                    (a) =>
                      `<option value="${escapeHtml(a.path)}" ${a.path === state.selectedApkPath ? 'selected' : ''}>
                        ${escapeHtml(a.name)} (${a.sizeMB}MB)
                      </option>`
                  )
                  .join('')
              : `<option value="">빌드된 APK 없음 (아래 Gradle 빌드 사용)</option>`
          }
        </select>
      </div>

      <div class="field">
        <label>실행할 패키지 ID</label>
        <input id="aosPkgInput" type="text" value="${escapeHtml(state.selectedPackageId || selectedApk?.packageId || 'com.playhub.gamedev.debug')}" />
      </div>
    </div>

    <div class="btn-row">
      <label class="checkbox-inline">
        <input type="checkbox" id="chkAutoReverse" ${state.autoReverseLocal ? 'checked' : ''} />
        로컬 환경 시 adb reverse 자동 실행
      </label>
      <span class="chip">현재 선택 환경 Hub URL: ${escapeHtml(targetHubUrl)}</span>
    </div>

    <div class="btn-row">
      <button class="btn btn-green" id="btnAosInstallAndRun" ${!state.selectedSerial || !selectedApk ? 'disabled' : ''}>
        📦 APK 설치 + 실행
      </button>
      <button class="btn btn-primary" id="btnAosRunOnly" ${!state.selectedSerial ? 'disabled' : ''}>
        ▶ 설치된 앱 바로 실행
      </button>
      <button class="btn btn-danger" id="btnAosStopApp" ${!state.selectedSerial ? 'disabled' : ''}>
        ⏹ 앱 강제 종료
      </button>
    </div>

    <div style="border-top:1px solid var(--border);padding-top:8px;display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;">
      <div class="field" style="min-width:150px;">
        <label>Gradle 프로젝트</label>
        <select id="aosBuildRepo">
          <option value="PlayHub-Platform" ${state.buildRepoId === 'PlayHub-Platform' ? 'selected' : ''}>PlayHub-Platform</option>
          <option value="Hub-AOS" ${state.buildRepoId === 'Hub-AOS' ? 'selected' : ''}>Hub-AOS</option>
        </select>
      </div>
      <div class="field" style="min-width:140px;">
        <label>빌드 Flavor</label>
        <select id="aosBuildStage">
          <option value="cfgDebug" ${state.buildStage === 'cfgDebug' ? 'selected' : ''}>cfgDebug (로컬/팜선택)</option>
          <option value="cfgDev" ${state.buildStage === 'cfgDev' ? 'selected' : ''}>cfgDev (Dev/팜선택)</option>
          <option value="cfgTest" ${state.buildStage === 'cfgTest' ? 'selected' : ''}>cfgTest (QA/Test)</option>
          <option value="cfgRelease" ${state.buildStage === 'cfgRelease' ? 'selected' : ''}>cfgRelease (Release)</option>
        </select>
      </div>
      <button class="btn" id="btnAosBuildInstall" ${!state.selectedSerial ? 'disabled' : ''}>
        🔨 현재 환경(${escapeHtml(env?.shortLabel || '')}) URL로 빌드 + 설치 실행${isEmuTarget ? ' (x86_64 포함)' : ''}
      </button>
    </div>
  `;

  $('aosSerialSelect')?.addEventListener('change', (e) => {
    state.selectedSerial = e.target.value;
    renderAos();
  });

  $('aosApkSelect')?.addEventListener('change', (e) => {
    state.selectedApkPath = e.target.value;
    const found = apks.find((a) => a.path === state.selectedApkPath);
    if (found) state.selectedPackageId = found.packageId;
    renderAos();
  });

  $('aosPkgInput')?.addEventListener('input', (e) => {
    state.selectedPackageId = e.target.value.trim();
  });

  $('chkAutoReverse')?.addEventListener('change', (e) => {
    state.autoReverseLocal = e.target.checked;
  });

  $('aosBuildRepo')?.addEventListener('change', (e) => { state.buildRepoId = e.target.value; });
  $('aosBuildStage')?.addEventListener('change', (e) => { state.buildStage = e.target.value; });

  $('btnAosInstallAndRun')?.addEventListener('click', () => runAosLaunch(true));
  $('btnAosRunOnly')?.addEventListener('click', () => runAosLaunch(false));

  $('btnAosStopApp')?.addEventListener('click', async () => {
    try {
      await api('/api/aos/stop', {
        method: 'POST',
        body: JSON.stringify({ serial: state.selectedSerial, packageId: state.selectedPackageId }),
      });
      showToast(`앱 종료 완료: ${state.selectedPackageId}`);
    } catch (e) {
      showToast(`종료 실패: ${e.message}`);
    }
  });

  $('btnAosBuildInstall')?.addEventListener('click', async () => {
    showToast(`Gradle 빌드 시작 (${state.buildRepoId} · ${state.buildStage})... 아래 콘솔 로그 확인`, 4500);
    try {
      const res = await api('/api/aos/build-install', {
        method: 'POST',
        body: JSON.stringify({
          serial: state.selectedSerial,
          repoId: state.buildRepoId,
          stage: state.buildStage,
          hubBaseUrl: targetHubUrl,
          includeX86: isEmuTarget,
        }),
      });
      state.activeTaskId = res.task.id;
      await pollTasks(true);
    } catch (e) {
      showToast(`빌드 시작 실패: ${e.message}`);
    }
  });
}

async function runAosLaunch(installFirst) {
  const env = getSelectedEnv();
  const selDev = (state.aos?.devices || []).find((d) => d.serial === state.selectedSerial);
  const reverseLocal = Boolean(env?.isLocal && state.autoReverseLocal && !selDev?.isEmulator);
  showToast(installFirst ? 'APK 설치 및 실행 중...' : 'PlayHub AOS 앱 실행 중...', 4000);
  try {
    const res = await api('/api/aos/launch', {
      method: 'POST',
      body: JSON.stringify({
        serial: state.selectedSerial,
        apkPath: state.selectedApkPath,
        packageId: state.selectedPackageId,
        installFirst,
        reverseLocal,
      }),
    });
    if (res.task?.id) {
      state.activeTaskId = res.task.id;
      await loadTaskLogs(res.task.id);
    }
    showToast(res.ok ? `▶ ${res.packageId} 실행 완료!` : `실행 오류: ${res.error}`, 4000);
    await refreshAos();
  } catch (e) {
    showToast(`실행 실패: ${e.message}`, 4500);
  }
}

async function refreshAos() {
  const res = await api('/api/aos/status');
  state.aos = res.aos;
  renderAos();
}

// ==========================================
// Tasks & Logs
// ==========================================
async function pollTasks(forceLogs = false) {
  try {
    const res = await api('/api/tasks');
    state.tasks = res.tasks || [];
    renderTasks();
    if (state.activeTaskId) {
      const active = state.tasks.find((t) => t.id === state.activeTaskId);
      if (forceLogs || active?.status === 'running') {
        await loadTaskLogs(state.activeTaskId);
      }
    }
  } catch {}
}

async function loadTaskLogs(taskId) {
  try {
    const res = await api(`/api/tasks/${encodeURIComponent(taskId)}/logs`);
    const t = res.task;
    $('taskLogWrap').style.display = 'flex';
    $('taskLogTitle').textContent = `${t.title} [${t.status}] (PID ${t.pid || '-'})`;
    const box = $('taskLogBox');
    box.innerHTML = (t.logs || [])
      .map((l) => `<div class="log-line ${escapeHtml(l.stream)}">${escapeHtml(l.line)}</div>`)
      .join('');
    box.scrollTop = box.scrollHeight;
  } catch {}
}

function renderTasks() {
  const wrap = $('tasksList');
  if (!state.tasks.length) {
    wrap.innerHTML = `<div class="svc-note">아직 실행한 작업이 없습니다.</div>`;
    return;
  }
  wrap.innerHTML = state.tasks
    .slice(0, 8)
    .map(
      (t) => `
      <div class="task-item ${t.id === state.activeTaskId ? 'active' : ''}" data-task-id="${escapeHtml(t.id)}">
        <span><strong>${escapeHtml(t.title)}</strong> <span class="chip">${escapeHtml(t.status)}</span></span>
        <span class="chip">PID ${t.pid || '-'} · 로그 ${t.logCount}줄</span>
      </div>`
    )
    .join('');

  wrap.querySelectorAll('.task-item').forEach((el) => {
    el.addEventListener('click', () => {
      state.activeTaskId = el.dataset.taskId;
      renderTasks();
      loadTaskLogs(state.activeTaskId);
    });
  });
}

// Global controls
$('btnRefreshAll').addEventListener('click', () => loadState(true));
$('btnProbeEnv').addEventListener('click', () => probeCurrentEnv(false));
$('btnRefreshAos').addEventListener('click', async () => {
  await refreshAos();
  showToast('ADB 디바이스·에뮬레이터·APK 목록 갱신 완료');
});

$('btnSyncGcp').addEventListener('click', async () => {
  showToast('GCP Cloud Run 서비스 URL 조회 중...', 5000);
  try {
    const res = await api('/api/gcp/sync', { method: 'POST', body: '{}' });
    state.environments = res.environments || state.environments;
    renderServices();
    await probeCurrentEnv(true);
    const keys = Object.keys(res.discovered || {});
    showToast(keys.length ? `GCP 동기화 완료: ${keys.join(', ')}` : 'GCP 조회 완료 (추가 변경 없음)');
  } catch (e) {
    showToast(`GCP 동기화 실패: ${e.message}`);
  }
});

$('btnViewerReload').addEventListener('click', () => {
  if (state.viewerUrl) $('viewerFrame').src = state.viewerUrl;
});
$('btnViewerExternal').addEventListener('click', () => {
  if (state.viewerUrl) {
    api('/api/open-external', { method: 'POST', body: JSON.stringify({ url: state.viewerUrl }) }).catch(() =>
      window.open(state.viewerUrl, '_blank', 'noopener')
    );
  }
});
$('btnViewerClose').addEventListener('click', () => {
  $('viewerWrap').classList.remove('open');
  $('viewerFrame').src = 'about:blank';
});

$('btnClearTasks').addEventListener('click', async () => {
  await api('/api/tasks', { method: 'DELETE' });
  await pollTasks(false);
  showToast('완료된 작업 이력을 지웠습니다.');
});

loadState(true);
setInterval(() => pollTasks(false), 2500);
