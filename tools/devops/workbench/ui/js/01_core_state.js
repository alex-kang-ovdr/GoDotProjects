// PlayHub DevOps Workbench — Core State, HTTP/SSE Bridge, Theme, Toast & Guards

const THEMES = [
  { id: 'claude-light', label: 'Claude Light' },
  { id: 'claude-dark', label: 'Claude Dark' },
  { id: 'vscode-light', label: 'VS Code Light' },
  { id: 'vscode-dark', label: 'VS Code Dark' },
  { id: 'codex-light', label: 'Codex Light' },
  { id: 'codex-dark', label: 'Codex Dark' },
];

const WB = {
  access: { mode: 'local', readOnly: false, canMutate: true },
  steps: [],
  stepMap: new Map(),
  etaByKind: {},
  presets: [],
  monitor: null,
  queue: { runningCount: 0, runningPipelineCount: 0, totalCount: 0, jobs: [], pipelines: [] },
  activity: [],
  globalRef: 'PlayHub-Platform',
  dryRun: true,
  devDestructiveGuard: false,
  devWarnPopup: false,
  releaseDestructiveGuard: true,
  releaseWarnPopup: true,
  activeTab: 'monitor',
  activeDock: 'pipeline',
  selectedJobId: null,
  selectedPipelineRunId: null,
  activeLogLines: [],
  logPreset: 'all',
  logSearch: '',
  logAutoScroll: true,
  jobFilter: 'all',
  jobSearch: '',
  ghaWorkflowFilter: '',
  sseConnected: false,
  pollTimer: null,
  sseRefreshTimer: null,
  snackbarTimer: null,
  pendingLiveAction: null,
};

function $(id) { return document.getElementById(id); }

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function fmtSec(sec) {
  const n = Number(sec);
  if (!Number.isFinite(n) || n < 0) return '0s';
  if (n < 60) return `${n < 10 ? n.toFixed(1) : Math.round(n)}s`;
  const m = Math.floor(n / 60);
  const s = Math.round(n % 60);
  return `${m}m ${s}s`;
}

function fmtTimeShort(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
  const pad = (v) => String(v).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function statusPillClass(status) {
  const s = String(status || '').toLowerCase();
  if (['succeeded', 'success', 'pass', 'completed', 'ok', 'healthy'].includes(s)) return 'ok';
  if (['running', 'queued', 'in_progress', 'pending', 'starting'].includes(s)) return 'info';
  if (['failed', 'failure', 'error', 'fail'].includes(s)) return 'err';
  if (['cancelled', 'skipped', 'warn', 'partial', 'missed_today'].includes(s)) return 'warn';
  return '';
}

function statusLabelKo(status) {
  const map = {
    pending: '대기',
    queued: '큐 대기',
    running: '실행 중',
    succeeded: '성공',
    failed: '실패',
    cancelled: '취소',
    skipped: '건너뜀',
    in_progress: '진행 중',
    completed: '완료',
    success: '성공',
    failure: '실패',
  };
  return map[String(status || '').toLowerCase()] || String(status || '—');
}

async function apiJson(url, opts = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data;
}

function showSnackbar(message, ctaLabel = null, ctaFn = null, durationMs = 3600) {
  const bar = $('action-snackbar');
  const txt = $('snackbar-text');
  const btn = $('snackbar-cta');
  if (!bar || !txt || !btn) return;
  txt.textContent = message;
  if (ctaLabel && typeof ctaFn === 'function') {
    btn.textContent = ctaLabel;
    btn.style.display = 'inline-flex';
    btn.onclick = () => {
      bar.classList.remove('visible');
      ctaFn();
    };
  } else {
    btn.style.display = 'none';
    btn.onclick = null;
  }
  bar.classList.add('visible');
  clearTimeout(WB.snackbarTimer);
  WB.snackbarTimer = setTimeout(() => bar.classList.remove('visible'), durationMs);
}

function applyTheme(themeId) {
  const found = THEMES.find((t) => t.id === themeId) || THEMES[0];
  document.documentElement.setAttribute('data-theme', found.id);
  localStorage.setItem('playhub_devops_theme', found.id);
  const lbl = $('theme-label');
  if (lbl) lbl.textContent = found.label;
}

function cycleTheme() {
  const curr = document.documentElement.getAttribute('data-theme') || 'claude-light';
  const idx = THEMES.findIndex((t) => t.id === curr);
  const next = THEMES[(idx + 1) % THEMES.length];
  applyTheme(next.id);
}

function setActiveTab(tabId) {
  WB.activeTab = tabId;
  document.querySelectorAll('#top-tabs .top-tab').forEach((btn) => {
    const on = btn.dataset.tab === tabId;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  document.querySelectorAll('.panel').forEach((p) => {
    p.classList.toggle('active', p.dataset.panel === tabId);
  });
}

function setActiveDock(dockId) {
  WB.activeDock = dockId;
  document.querySelectorAll('#log-tabs .log-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.dock === dockId);
  });
  document.querySelectorAll('.dock-pane').forEach((pane) => {
    pane.classList.toggle('active', pane.dataset.dockPane === dockId);
  });
}

function updateDryRunUi() {
  const wrap = $('global-dryrun-wrap');
  const chk = $('global-dryrun-check');
  const lbl = $('global-dryrun-label');
  if (!wrap || !chk || !lbl) return;
  chk.checked = WB.dryRun;
  wrap.classList.toggle('live-mode', !WB.dryRun);
  lbl.textContent = WB.dryRun ? 'Dry-Run 안전' : 'LIVE 실행 모드';
}

function applyReadOnlyGuards() {
  const ro = Boolean(WB.access?.readOnly || !WB.access?.canMutate);
  const banner = $('ro-notice');
  if (banner) banner.classList.toggle('visible', ro);
  const modePill = $('wb-mode-pill');
  if (modePill) {
    modePill.textContent = String(WB.access?.mode || 'local').toUpperCase();
    modePill.className = `pill nodot ${ro ? 'warn' : 'info'}`;
  }
  document.querySelectorAll('[data-mutating="1"]').forEach((el) => {
    if (ro) {
      if (!el.hasAttribute('data-ro-orig')) el.setAttribute('data-ro-orig', el.disabled ? '1' : '0');
      el.disabled = true;
    } else if (el.hasAttribute('data-ro-orig')) {
      el.disabled = el.getAttribute('data-ro-orig') === '1';
      el.removeAttribute('data-ro-orig');
    }
  });
}

function updateReleaseGuardTogglesUi() {
  const syncToggle = (wrapId, chkId, lblId, isOn, baseText) => {
    const wrap = $(wrapId);
    const chk = $(chkId);
    const lbl = $(lblId);
    if (!wrap || !chk || !lbl) return;
    chk.checked = isOn;
    wrap.classList.toggle('off', !isOn);
    lbl.textContent = isOn ? `${baseText} ON` : `${baseText} OFF`;
  };
  syncToggle('dev-destructive-guard-wrap', 'dev-destructive-guard-check', 'dev-destructive-guard-label', WB.devDestructiveGuard, '파괴적 액션 보호');
  syncToggle('dev-warn-popup-wrap', 'dev-warn-popup-check', 'dev-warn-popup-label', WB.devWarnPopup, '경고 안내 팝업');
  syncToggle('rel-destructive-guard-wrap', 'rel-destructive-guard-check', 'rel-destructive-guard-label', WB.releaseDestructiveGuard, '파괴적 액션 보호');
  syncToggle('rel-warn-popup-wrap', 'rel-warn-popup-check', 'rel-warn-popup-label', WB.releaseWarnPopup, '경고 안내 팝업');
}

function isReleaseStep(kind, params = {}) {
  if (['cloudrun_deploy_release_stage', 'cloudrun_publish_release_stage', 'cloudrun_promote_qa', 'cloudrun_promote_live', 'cloudrun_deploy_vm'].includes(kind)) return true;
  if (kind === 'cloudrun_rollback' && (params?.rollback_env || 'live') === 'live') return true;
  return false;
}

function isDevDeployStep(kind, params = {}) {
  if (['cloudrun_deploy_dev', 'cloudrun_publish_stage', 'cloudrun_prune_ar', 'local_preview_start'].includes(kind)) return true;
  if (kind === 'cloudrun_rollback' && params?.rollback_env === 'dev') return true;
  return false;
}

function isDestructiveStepForTrack(track, kind, params = {}) {
  if (track === 'release') {
    if (['cloudrun_publish_release_stage', 'cloudrun_promote_live', 'cloudrun_deploy_vm'].includes(kind)) return true;
    if (kind === 'cloudrun_rollback' && (params?.rollback_env || 'live') === 'live') return true;
    return false;
  }
  return ['cloudrun_publish_stage', 'cloudrun_rollback', 'cloudrun_prune_ar'].includes(kind);
}

function openRollbackGuideModal() {
  $('rollback-guide-modal')?.showModal();
}

function openReleaseGuardModal({
  title,
  track = 'release',
  kind = '',
  params = {},
  isPipeline = false,
  releaseStepLabels = [],
  onConfirm,
}) {
  const isRel = track === 'release';
  const isDry = Boolean(WB.dryRun);
  const guardEnabled = isRel ? WB.releaseDestructiveGuard : WB.devDestructiveGuard;
  const popupEnabled = isRel ? WB.releaseWarnPopup : WB.devWarnPopup;
  const destructive = isPipeline || isDestructiveStepForTrack(track, kind, params);
  const needStrictGuard = !isDry && destructive && guardEnabled;
  const needPopup = popupEnabled || needStrictGuard;

  if (!needPopup) {
    return onConfirm();
  }

  const modal = $('release-guard-modal');
  if (!modal) return onConfirm();

  const isRollback = kind === 'cloudrun_rollback';
  const expectedPhrase = isRollback ? 'ROLLBACK' : isRel ? 'RELEASE' : 'DEV';
  const trackTag = isRel ? 'RELEASE 프로덕션' : 'DEV 개발';
  const projectLabel = isRel ? 'playhub-release-2611 / forge-release-2611' : 'playhub-dev-2611 / forge-dev-2611';

  WB.pendingLiveAction = onConfirm;
  WB.rgExpectedPhrase = expectedPhrase;
  WB.rgRequireStrict = needStrictGuard;
  WB.rgIsDry = isDry;

  const titleEl = $('rg-title');
  if (titleEl) {
    titleEl.textContent = isDry
      ? `⚠ [${trackTag} Dry-Run 사전검토] ${title}`
      : `${isRel ? '🚨' : '⚠'} [${trackTag} 실행 확인] ${title}`;
  }

  const alertBox = $('rg-alert-box');
  if (alertBox) {
    alertBox.className = isDry || !isRel ? 'guard-alert dry' : 'guard-alert';
    alertBox.innerHTML = isDry
      ? `<strong>${esc(trackTag)} · Dry-Run 안전 모드 사전 검토</strong><br>실제 클라우드 트래픽은 변경되지 않으며, 파라미터와 롤백 절차를 사전에 점검합니다.`
      : isRollback
        ? `<strong>${isRel ? '🚨 LIVE 프로덕션' : '⚠ DEV 환경'} 1초 즉시 롤백 경고</strong><br><code>${esc(projectLabel)}</code> 트래픽 100%가 지정된 리비전으로 즉시 전환됩니다.`
        : `<strong>${isRel ? '🚨 LIVE 프로덕션 릴리스 경고' : '⚠ DEV 배포/전환 안내'}</strong><br>대상 프로젝트(<code>${esc(projectLabel)}</code>)에 배포·전환 작업이 실행됩니다. 이상 발생 시 <strong>롤백 가이드</strong> 절차로 1초 내 복구하세요.`;
  }

  // Summary Grid & Required Field Validation
  const summaryEl = $('rg-summary-grid');
  const warnEl = $('rg-validation-warn');
  const missing = [];
  if (!isPipeline) {
    if (['cloudrun_deploy_release_stage', 'cloudrun_promote_qa', 'cloudrun_promote_live', 'cloudrun_deploy_vm'].includes(kind) && !String(params.image_tag || '').trim()) {
      missing.push('불변 이미지 태그(image_tag)가 비어 있습니다. [배포 공통 파라미터] 또는 [브랜치·커밋]에서 태그를 지정하세요.');
    }
    if (kind === 'cloudrun_rollback' && !String(params.rollback_revision || '').trim()) {
      missing.push('롤백 대상 리비전명(rollback_revision)이 비어 있습니다. [롤백 가이드] 1단계 명령어로 리비전명을 조회해 입력하세요.');
    }
  }

  if (summaryEl) {
    const items = isPipeline
      ? [
          ['실행 유형', `${trackTag} 포함 DAG 파이프라인`],
          ['실행 모드', isDry ? 'Dry-Run (시뮬레이션)' : `${trackTag} LIVE`],
          ['포함 스텝', releaseStepLabels.join(', ') || '—'],
          ['대상 프로젝트', projectLabel],
        ]
      : [
          ['대상 환경', `${trackTag} (${projectLabel})`],
          ['실행 모드', isDry ? 'Dry-Run (시뮬레이션)' : 'LIVE 실행'],
          ['컴포넌트', params.target || 'both'],
          ['이미지 태그', params.image_tag || '—'],
          ['카나리 비율', params.canary_percent ? `${params.canary_percent}%` : '—'],
          ['업데이트 정책', `${params.update_policy || 'optional'}${params.force_targets ? ` (${params.force_targets})` : ''}`],
          ...(isRollback ? [['롤백 리비전', params.rollback_revision || '(미입력)']] : []),
        ];
    summaryEl.innerHTML = items.map(([k, v]) => `<div><span class="muted">${esc(k)}:</span> <strong>${esc(v)}</strong></div>`).join('');
  }

  WB.rgHasMissing = missing.length > 0;
  if (warnEl) {
    if (missing.length) {
      warnEl.style.display = 'block';
      warnEl.innerHTML = `<strong>필수 입력값 누락</strong><br>${missing.map((m) => `• ${esc(m)}`).join('<br>')}`;
    } else {
      warnEl.style.display = 'none';
      warnEl.innerHTML = '';
    }
  }

  // Checklist & Phrase requirements (enforced strictly when destructive guard is ON in LIVE mode)
  const checklistEl = $('rg-checklist');
  const phraseBox = $('rg-phrase-box');
  const phraseInp = $('rg-phrase-input');
  const expectedEl = $('rg-expected-phrase');
  const confirmBtn = $('btn-rg-confirm');

  if (expectedEl) expectedEl.textContent = expectedPhrase;
  if (phraseInp) {
    phraseInp.value = '';
    phraseInp.placeholder = `${expectedPhrase} 입력`;
  }
  document.querySelectorAll('.rg-chk').forEach((c) => { c.checked = false; });

  if (checklistEl) checklistEl.style.display = needStrictGuard ? 'flex' : 'none';
  if (phraseBox) phraseBox.style.display = needStrictGuard ? 'flex' : 'none';
  if (confirmBtn) {
    confirmBtn.textContent = isDry
      ? `▶ ${isRel ? 'Release' : 'Dev'} Dry-Run 검증 실행`
      : isRollback ? `🚨 ${isRel ? 'LIVE' : 'DEV'} 1초 즉시 롤백 실행` : `🚀 ${isRel ? 'RELEASE 프로덕션' : 'DEV'} 실행`;
  }

  updateReleaseGuardButtonState();
  modal.showModal();
}

function updateReleaseGuardButtonState() {
  const confirmBtn = $('btn-rg-confirm');
  if (!confirmBtn) return;
  if (WB.rgHasMissing) {
    confirmBtn.disabled = true;
    return;
  }
  if (!WB.rgRequireStrict) {
    confirmBtn.disabled = false;
    return;
  }
  const allChecked = [...document.querySelectorAll('.rg-chk')].every((c) => c.checked);
  const typed = ($('rg-phrase-input')?.value || '').trim().toUpperCase();
  confirmBtn.disabled = !(allChecked && typed === WB.rgExpectedPhrase);
}

function scheduleSseRefresh() {
  if (WB.sseRefreshTimer) return;
  WB.sseRefreshTimer = setTimeout(() => {
    WB.sseRefreshTimer = null;
    refreshAll(false);
  }, 240);
}

function connectSse() {
  const pill = $('sse-pill');
  if (typeof EventSource === 'undefined') {
    if (pill) { pill.textContent = 'Poll 모드'; pill.className = 'pill warn'; }
    return;
  }
  const es = new EventSource('/api/events', { withCredentials: true });
  es.addEventListener('hello', () => {
    WB.sseConnected = true;
    if (pill) { pill.textContent = 'SSE 실시간'; pill.className = 'pill ok'; }
    resetAdaptivePoll();
  });
  es.addEventListener('log', (ev) => {
    try {
      const env = JSON.parse(ev.data);
      const p = env.payload || {};
      if (p.jobId && p.jobId === WB.selectedJobId && typeof appendLiveSseLogLine === 'function') {
        appendLiveSseLogLine(p.line || '');
      }
    } catch { /* ignore */ }
  });
  for (const evType of ['job', 'pipeline', 'activity']) {
    es.addEventListener(evType, () => scheduleSseRefresh());
  }
  es.onerror = () => {
    WB.sseConnected = false;
    if (pill) { pill.textContent = 'SSE 재연결중'; pill.className = 'pill warn'; }
    resetAdaptivePoll();
  };
}

function resetAdaptivePoll() {
  if (WB.pollTimer) clearInterval(WB.pollTimer);
  const ms = WB.sseConnected ? 15000 : 3500;
  WB.pollTimer = setInterval(() => refreshAll(false), ms);
}

function initTooltipSystem() {
  const tipEl = $('wb-tooltip');
  if (!tipEl) return;
  let activeTarget = null;

  const positionTooltip = (anchor) => {
    const rect = anchor.getBoundingClientRect();
    tipEl.style.left = '0px';
    tipEl.style.top = '0px';
    tipEl.classList.add('visible');
    const tw = tipEl.offsetWidth;
    const th = tipEl.offsetHeight;
    const pad = 10;
    let left = rect.left + rect.width / 2 - tw / 2;
    left = Math.max(pad, Math.min(window.innerWidth - tw - pad, left));
    let top = rect.top - th - 8;
    if (top < pad) top = rect.bottom + 8;
    if (top + th > window.innerHeight - pad) top = Math.max(pad, window.innerHeight - th - pad);
    tipEl.style.left = `${Math.round(left)}px`;
    tipEl.style.top = `${Math.round(top)}px`;
  };

  const showTip = (target) => {
    let text = target?.getAttribute('data-tip');
    if (!text && target?.hasAttribute('title')) {
      text = target.getAttribute('title');
      if (text) {
        target.setAttribute('data-tip', text);
        target.removeAttribute('title');
      }
    }
    if (!text) return;
    activeTarget = target;
    tipEl.textContent = text;
    positionTooltip(target);
  };

  const hideTip = () => {
    activeTarget = null;
    tipEl.classList.remove('visible');
  };

  document.addEventListener('mouseover', (ev) => {
    const t = ev.target?.closest?.('[data-tip],[title]');
    if (t) showTip(t);
    else if (activeTarget) hideTip();
  });
  document.addEventListener('mouseout', (ev) => {
    if (!activeTarget) return;
    const related = ev.relatedTarget?.closest?.('[data-tip],[title]');
    if (related !== activeTarget) hideTip();
  });
  document.addEventListener('focusin', (ev) => {
    const t = ev.target?.closest?.('[data-tip],[title]');
    if (t) showTip(t);
  });
  document.addEventListener('focusout', () => hideTip());
  window.addEventListener('scroll', hideTip, true);
  window.addEventListener('resize', hideTip);
}
