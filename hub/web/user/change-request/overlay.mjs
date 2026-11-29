/**
 * PlayHub Change Request (Dev Notes) host-mountable overlay controller.
 * Separates annotation UX from any sample page renderer and provides a clean
 * mount/unmount lifecycle with zero leakage into host clicks, keyboard, or styles.
 */
import {
  SCHEMA_VERSION,
  MAX_NOTES,
  clamp01,
  normalizePoint,
  normalizeBox,
  translateBox,
  applyBoxGeometry,
  boxChangeMeaning,
  uid,
  validateImportedSession,
  formatConcisePrompt,
  statusLabels,
  typeLabels,
  pageLabels,
  viewportLabels,
  MARKING_COLORS,
  DEFAULT_MARKING_COLOR,
  getMarkingColor
} from './model.mjs';

const TOOL_ICONS = { pin: 'pin', arrow: 'arrow', box: 'box' };
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = name => `<svg class="cr-icon" aria-hidden="true"><use href="#cr-i-${name}"/></svg>`;

const ICON_SPRITE = `<svg class="cr-icon-defs" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs>
<symbol id="cr-i-cursor" viewBox="0 0 24 24"><path d="M5 3l14 9-7 1-3 7z"/></symbol>
<symbol id="cr-i-pin" viewBox="0 0 24 24"><path d="M20 10a8 8 0 0 1-8 8l-5 3v-4a8 8 0 1 1 13-7zM8 9h8M8 12h5"/></symbol>
<symbol id="cr-i-arrow" viewBox="0 0 24 24"><path d="M4 19L20 4M10 4h10v10"/><circle cx="4" cy="19" r="2"/></symbol>
<symbol id="cr-i-box" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="4 3"/></symbol>
<symbol id="cr-i-spark" viewBox="0 0 24 24"><path d="M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5zM20 2v4M18 4h4"/></symbol>
<symbol id="cr-i-download" viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M4 16v5h16v-5"/></symbol>
<symbol id="cr-i-upload" viewBox="0 0 24 24"><path d="M12 15V3M7 8l5-5 5 5M4 16v5h16v-5"/></symbol>
<symbol id="cr-i-copy" viewBox="0 0 24 24"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V3H3v13h5"/></symbol>
<symbol id="cr-i-close" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></symbol>
<symbol id="cr-i-undo" viewBox="0 0 24 24"><path d="M8 5L3 10l5 5M3 10h11a6 6 0 0 1 0 12"/></symbol>
<symbol id="cr-i-list" viewBox="0 0 24 24"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></symbol>
<symbol id="cr-i-trash" viewBox="0 0 24 24"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/></symbol>
<symbol id="cr-i-edit" viewBox="0 0 24 24"><path d="M14 5l5 5M4 20l5-1L21 7l-5-5L4 14z"/></symbol>
<symbol id="cr-i-eye" viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></symbol>
<symbol id="cr-i-target" viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></symbol>
</defs></svg>`;

function colorContrast(color) {
  const channels = [1, 3, 5]
    .map(offset => parseInt(color.slice(offset, offset + 2), 16) / 255)
    .map(value => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  const white = 1.05 / (luminance + 0.05);
  const black = (luminance + 0.05) / 0.05;
  return { ink: white >= black ? '#ffffff' : '#000000', outline: white < 3 };
}

function colorDescription(color) {
  const value = color.toLowerCase();
  const name = MARKING_COLORS.find(item => item.value === value)?.label || '사용자 색상';
  return `${name} ${value.toUpperCase()}`;
}

function svgEl(name, attrs = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

function svgText(parent, x, y, text, attrs = {}) {
  const el = svgEl('text', { x, y, ...attrs });
  el.textContent = text;
  parent.append(el);
  return el;
}

export function mountChangeRequest({
  surfaceRoot = document.body,
  project = 'PLAY HUB',
  siteId = 'playhub-web',
  build = 'dev',
  storageKey = 'playhub-change-request:v1',
  apiEndpoint = '/api/dev/change-requests',
  getContext,
  onNavigatePage = null,
  initialOpen = true
} = {}) {
  if (document.getElementById('playhub-cr-root')) {
    return window.__playhubChangeRequestInstance;
  }

  let destroyed = false;
  let active = Boolean(initialOpen);
  let drawerOpen = false;
  let notes = [];
  let history = [];
  let selectedId = null;
  let draft = null;
  let editingId = null;
  let gesture = null;
  let toastTimer = 0;
  let mode = 'browse';
  let showSamples = true;
  let showMarkers = true;
  let statusFilter = 'all';
  let chosenColor = DEFAULT_MARKING_COLOR;
  let lastGestureAt = 0;
  let framePending = false;
  let rafId = 0;
  let bootError = '';

  const readCtx = () => {
    const raw = typeof getContext === 'function' ? getContext() : {};
    const page = raw.page && Object.prototype.hasOwnProperty.call(pageLabels, raw.page) ? raw.page : 'home';
    const viewport = raw.viewport === 'mobile' ? 'mobile' : 'desktop';
    const route = typeof raw.route === 'string' && raw.route.startsWith('/') ? raw.route : (location.pathname + location.search);
    return { page, viewport, route, build: raw.build || build, siteId: raw.siteId || siteId };
  };

  let ctx = readCtx();

  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      const parsed = validateImportedSession(saved);
      if (parsed.ok) notes = parsed.notes;
      else bootError = '이전 기록을 읽지 못했습니다. 원본 저장값은 유지했습니다.';
    }
  } catch {
    bootError = '브라우저 저장 공간을 사용할 수 없습니다. 기록 JSON을 내려받아 보관하세요.';
  }

  // Ensure surfaceRoot is positioned so absolute SVG layer aligns with document content
  const prevSurfacePosition = surfaceRoot.style.position;
  if (getComputedStyle(surfaceRoot).position === 'static') {
    surfaceRoot.style.position = 'relative';
  }

  // SVG annotation layer inside surfaceRoot (scrolls natively with host content)
  const annotationLayer = svgEl('svg', {
    id: 'cr-annotation-layer',
    class: 'cr-annotation-layer',
    'aria-label': '화면 변경 의도 마킹 레이어'
  });
  annotationLayer.hidden = true;
  surfaceRoot.append(annotationLayer);

  // Isolated UI root for toolbar, draw shield, drawer, dialogs, and launcher
  const uiRoot = document.createElement('div');
  uiRoot.id = 'playhub-cr-root';
  uiRoot.innerHTML = `
    ${ICON_SPRITE}
    <div id="cr-draw-shield" class="cr-draw-shield" hidden></div>

    <div id="cr-tool-hint" class="cr-tool-hint" role="status" aria-live="polite" hidden>
      <span class="cr-hint-key">V</span>
      <span id="cr-tool-hint-text">화면 위 도구를 선택해 메모를 남기세요.</span>
    </div>

    <div id="cr-floating-toolbar" class="cr-floating-toolbar" role="group" aria-label="화면 마킹 도구" data-testid="cr-toolbar">
      <div class="cr-toolbar-group" role="group" aria-label="마킹 도구">
        <button class="cr-tool-btn active" type="button" data-cr-tool="browse" aria-pressed="true" aria-label="탐색" title="화면 탐색 (V)">${icon('cursor')}<span class="cr-sr-only">탐색</span></button>
        <button class="cr-tool-btn" type="button" data-cr-tool="pin" aria-pressed="false" aria-label="메모" title="메모 (M)">${icon('pin')}<span class="cr-sr-only">메모</span></button>
        <button class="cr-tool-btn" type="button" data-cr-tool="arrow" aria-pressed="false" aria-label="이동 화살표" title="이동 화살표 (A)">${icon('arrow')}<span class="cr-sr-only">이동 화살표</span></button>
        <button class="cr-tool-btn" type="button" data-cr-tool="box" aria-pressed="false" aria-label="박스" title="영역 박스 (B)">${icon('box')}<span class="cr-sr-only">박스</span></button>
      </div>
      <span class="cr-toolbar-sep" aria-hidden="true"></span>
      <div class="cr-toolbar-group">
        <button id="cr-undo-btn" class="cr-icon-btn" type="button" title="마지막 변경 되돌리기 (Ctrl+Z)" aria-label="마지막 변경 되돌리기" disabled>${icon('undo')}</button>
        <button id="cr-markers-btn" class="cr-icon-btn cr-marker-toggle" type="button" title="마킹 표시 또는 숨기기" aria-label="마킹 표시" aria-pressed="true">
          <svg class="cr-icon" aria-hidden="true"><use href="#cr-i-eye"/><path class="cr-eye-slash" d="M4 4l16 16"/></svg>
        </button>
      </div>
      <span class="cr-toolbar-sep" aria-hidden="true"></span>
      <div class="cr-toolbar-group">
        <button id="cr-drawer-toggle" class="cr-tool-btn cr-panel-toggle" type="button" aria-pressed="false" title="기록 패널 열기/닫기">${icon('list')}<span id="cr-toolbar-count">0</span></button>
      </div>
    </div>

    <aside id="cr-drawer" class="cr-drawer" aria-label="화면 변경 요청 기록" data-testid="cr-drawer" hidden>
      <div class="cr-drawer-head">
        <h2 class="cr-drawer-title">
          <span>변경 요청</span>
          <span class="cr-dev-pill">DEV</span>
          <span id="cr-list-count" class="cr-count-badge">0</span>
        </h2>
        <div class="cr-drawer-head-actions">
          <button id="cr-export-btn" class="cr-icon-btn" type="button" title="기록 JSON 내보내기" aria-label="기록 JSON 내보내기">${icon('download')}</button>
          <button id="cr-import-btn" class="cr-icon-btn" type="button" title="기록 JSON 가져오기" aria-label="기록 JSON 가져오기">${icon('upload')}</button>
          <input id="cr-import-file" type="file" accept="application/json,.json" hidden>
          <button id="cr-drawer-close" class="cr-icon-btn" type="button" title="패널 닫기" aria-label="패널 닫기">${icon('close')}</button>
        </div>
      </div>
      <div class="cr-drawer-context">
        <span id="cr-context-label">홈 · 데스크톱</span>
        <span id="cr-save-state">이 브라우저에 저장됨</span>
      </div>

      <div id="cr-list-view" class="cr-list-view">
        <div class="cr-filters">
          <select id="cr-status-filter" class="cr-select" aria-label="기록 상태 필터">
            <option value="all">모든 상태</option>
            <option value="open">열림</option>
            <option value="review">검토 중</option>
            <option value="resolved">해결됨</option>
          </select>
          <div class="cr-filter-actions">
            <button id="cr-select-all" class="cr-chip-btn cr-chip-select" type="button">모두 선택</button>
            <button id="cr-delete-selected" class="cr-chip-btn cr-chip-danger" type="button" disabled>선택 삭제</button>
          </div>
        </div>
        <div id="cr-notes-list" class="cr-notes-list"></div>
      </div>

      <div id="cr-detail-view" class="cr-detail-view" hidden></div>

      <div class="cr-prompt-launcher">
        <div id="cr-selected-summary" class="cr-prompt-summary">복사할 기록을 선택하세요</div>
        <button id="cr-copy-prompt-btn" class="cr-primary-btn" type="button" disabled>
          ${icon('copy')}
          <span>프롬프트 복사</span>
          <span id="cr-selected-count" class="cr-btn-count">0</span>
        </button>
      </div>
    </aside>

    <dialog id="cr-composer-dialog" class="cr-dialog" aria-labelledby="cr-composer-title">
      <form id="cr-composer-form">
        <div class="cr-dialog-head">
          <div>
            <h2 id="cr-composer-title">어떻게 바꾸면 좋을까요?</h2>
          </div>
          <button id="cr-cancel-composer" class="cr-icon-btn" type="button" aria-label="닫기">${icon('close')}</button>
        </div>
        <label class="cr-field">메모
          <textarea id="cr-body-input" name="body" rows="4" maxlength="4000" placeholder="현재 모습과 원하는 결과를 적어주세요. 버그라면 재현 순서도 함께요." required></textarea>
        </label>
        <fieldset class="cr-color-field">
          <legend>마킹 색상</legend>
          <div class="cr-color-row">
            <div id="cr-color-palette" class="cr-color-palette" role="group" aria-label="마킹 색상"></div>
            <output id="cr-color-value" class="cr-color-value" aria-live="polite"></output>
          </div>
          <label class="cr-color-request-check">
            <input id="cr-color-change-request" type="checkbox">
            <span>UI 색상 변경 요청</span>
          </label>
          <p id="cr-color-hint" class="cr-color-hint">이 기록의 표시색에만 적용됩니다.</p>
        </fieldset>
        <div class="cr-dialog-footer">
          <span>선택 위치와 화면 정보가 함께 저장됩니다</span>
          <button class="cr-primary-btn" type="submit">메모 저장</button>
        </div>
      </form>
    </dialog>

    <div id="cr-toast" class="cr-toast" role="status" aria-live="polite" hidden></div>
  `;
  document.body.append(uiRoot);

  const $ = id => uiRoot.querySelector(`#${id}`);
  const stamp = () => new Date().toISOString();

  function toast(message) {
    clearTimeout(toastTimer);
    const el = $('cr-toast');
    if (!el) return;
    el.textContent = message;
    el.hidden = false;
    toastTimer = setTimeout(() => { el.hidden = true; }, 3400);
  }

  function checkpoint() {
    history.push(JSON.stringify(notes));
    if (history.length > 30) history.shift();
    $('cr-undo-btn').disabled = !history.length;
  }

  let serverSyncTimer = 0;

  async function pushToServer() {
    if (!apiEndpoint || destroyed) return;
    try {
      const res = await fetch(apiEndpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ schemaVersion: SCHEMA_VERSION, notes })
      });
      if (res.ok && !destroyed) {
        $('cr-save-state').textContent = '서버 JSON 동기화됨';
      }
    } catch {
      // Keep localStorage fallback silently when offline
    }
  }

  function noteUpdatedMs(n) {
    return Date.parse(n?.updatedAt || n?.createdAt || '') || 0;
  }

  async function pullFromServer({ pushLocalIfMissing = false } = {}) {
    if (!apiEndpoint || destroyed) return;
    try {
      const res = await fetch(apiEndpoint, { method: 'GET', cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      const parsed = validateImportedSession({ schemaVersion: SCHEMA_VERSION, notes: data.notes || [] });
      if (!parsed.ok) return;
      const serverMap = new Map(parsed.notes.map(n => [n.id, n]));
      const merged = new Map();
      let changed = false;
      let needsPush = false;

      for (const localNote of notes) {
        const remote = serverMap.get(localNote.id);
        if (!remote) {
          merged.set(localNote.id, localNote);
          needsPush = true;
        } else if (noteUpdatedMs(remote) >= noteUpdatedMs(localNote)) {
          merged.set(remote.id, remote);
          if (JSON.stringify(remote) !== JSON.stringify(localNote)) changed = true;
        } else {
          merged.set(localNote.id, localNote);
          needsPush = true;
        }
      }
      for (const remote of parsed.notes) {
        if (!merged.has(remote.id)) {
          merged.set(remote.id, remote);
          changed = true;
        }
      }

      if (changed) {
        notes = [...merged.values()];
        try { localStorage.setItem(storageKey, JSON.stringify({ schemaVersion: SCHEMA_VERSION, notes })); } catch {}
        renderNotes();
        if (selectedId) renderDetail();
        queueOverlay();
      }
      $('cr-save-state').textContent = '서버 JSON 동기화됨';
      if (pushLocalIfMissing && needsPush && notes.length) {
        void pushToServer();
      }
    } catch {
      // Offline or server endpoint unavailable
    }
  }

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ schemaVersion: SCHEMA_VERSION, notes }));
      $('cr-save-state').textContent = '저장 중…';
    } catch {
      $('cr-save-state').textContent = '저장 공간 부족 · JSON 백업 필요';
      toast('브라우저에 저장하지 못했습니다. 기록을 JSON으로 내려받아 주세요.');
    }
    clearTimeout(serverSyncTimer);
    serverSyncTimer = setTimeout(() => { void pushToServer(); }, 180);
  }

  function surfaceRect() {
    const r = surfaceRoot.getBoundingClientRect();
    const width = Math.max(1, r.width, surfaceRoot.scrollWidth);
    const height = Math.max(1, r.height, surfaceRoot.scrollHeight, window.innerHeight);
    return { left: r.left, top: r.top, width, height };
  }

  function surfaceSize() {
    const r = surfaceRect();
    return { width: Math.round(r.width), height: Math.round(r.height) };
  }

  function surfacePoint(event) {
    return normalizePoint({ x: event.clientX, y: event.clientY }, surfaceRect());
  }

  const BROAD_CONTAINER_IDS = new Set(['hub.main', 'hub.header', 'hub.nav', 'hub.account', 'hub.footer']);
  const RENDER_SURFACE_TAGS = new Set(['CANVAS', 'IFRAME', 'VIDEO', 'SVG']);

  function isRenderSurface(el) {
    if (!el || el.nodeType !== 1 || !RENDER_SURFACE_TAGS.has(el.tagName)) return false;
    if (el === annotationLayer || uiRoot.contains(el)) return false;
    const r = el.getBoundingClientRect();
    return r.width >= 48 && r.height >= 48;
  }

  function renderSurfaceSummary(el, regionRect = null) {
    const tag = el.tagName.toLowerCase();
    const r = el.getBoundingClientRect();
    const baseName = elementTextSnippet(el, 40) || `렌더링 뷰(${tag})`;
    const sizeText = `${Math.round(r.width)}×${Math.round(r.height)}px`;
    if (regionRect && r.width > 0 && r.height > 0) {
      const rx = clamp01((regionRect.x1 - r.left) / r.width);
      const ry = clamp01((regionRect.y1 - r.top) / r.height);
      const rw = clamp01((regionRect.x2 - regionRect.x1) / r.width);
      const rh = clamp01((regionRect.y2 - regionRect.y1) / r.height);
      const pct = v => `${(v * 100).toFixed(1)}%`;
      return `${baseName} [${tag} ${sizeText} · 뷰 내부 x=${pct(rx)}, y=${pct(ry)}, ${pct(rw)}×${pct(rh)} · DOM 미추출]`;
    }
    return `${baseName} [${tag} ${sizeText} · 렌더링 뷰 · DOM 미추출]`;
  }

  function elementTextSnippet(el, maxLen = 70) {
    if (!el) return '';
    const raw = (el.dataset?.reviewLabel || el.getAttribute?.('aria-label') || el.getAttribute?.('placeholder') || el.textContent || '')
      .replace(/\s+/g, ' ')
      .trim();
    return raw.length > maxLen ? raw.slice(0, maxLen - 1) + '…' : raw;
  }

  function describeDomSelector(el) {
    if (!el || el.nodeType !== 1) return 'body';
    if (el.dataset?.reviewId) return `[data-review-id="${el.dataset.reviewId}"]`;
    if (el.dataset?.testid) return `[data-testid="${el.dataset.testid}"]`;
    if (el.dataset?.navView) return `[data-nav-view="${el.dataset.navView}"]`;
    const tag = el.tagName.toLowerCase();
    const classes = [...(el.classList || [])].filter(c => c && !c.startsWith('cr-')).slice(0, 2);
    const selfPart = el.id ? `#${el.id}` : (classes.length ? `${tag}.${classes.join('.')}` : tag);
    if (el.id) return selfPart;
    const anchor = el.parentElement?.closest?.('[id],[data-review-id],[data-testid]');
    if (anchor && surfaceRoot.contains(anchor) && !uiRoot.contains(anchor)) {
      const parentPart = anchor.id
        ? `#${anchor.id}`
        : anchor.dataset?.testid
          ? `[data-testid="${anchor.dataset.testid}"]`
          : `[data-review-id="${anchor.dataset.reviewId}"]`;
      return `${parentPart} ${selfPart}`;
    }
    return selfPart;
  }

  function buildTargetFromElement(el) {
    if (!el || el.nodeType !== 1 || uiRoot.contains(el) || el === annotationLayer || annotationLayer.contains(el)) return null;
    if (el.hasAttribute('data-review-id')) {
      return {
        el,
        id: el.dataset.reviewId,
        label: elementTextSnippet(el) || el.dataset.reviewId,
        selector: `[data-review-id="${el.dataset.reviewId}"]`
      };
    }
    if (el.hasAttribute('data-testid')) {
      const tid = el.dataset.testid;
      return {
        el,
        id: `testid:${tid}`,
        label: elementTextSnippet(el) || tid,
        selector: `[data-testid="${tid}"]`
      };
    }
    if (el.hasAttribute('data-nav-view')) {
      const navId = el.dataset.navView;
      return {
        el,
        id: `nav:${navId}`,
        label: elementTextSnippet(el) || navId,
        selector: `[data-nav-view="${navId}"]`
      };
    }
    const selector = describeDomSelector(el);
    const snippet = elementTextSnippet(el);
    return {
      el,
      id: `dom:${selector}`.slice(0, 150),
      label: snippet ? `"${snippet}"` : selector,
      selector
    };
  }

  function resolveReviewCandidate(el) {
    if (!el || uiRoot.contains(el) || el === annotationLayer || annotationLayer.contains(el)) return null;
    if (isRenderSurface(el)) {
      const selector = describeDomSelector(el);
      return { el, id: `dom:${selector}`.slice(0, 150), label: renderSurfaceSummary(el), selector };
    }
    const semantic = el.closest?.('a,button,input,select,textarea,h1,h2,h3,h4,p,li,label,img,small,summary,canvas,iframe,video,[data-testid],[data-nav-view]');
    if (semantic && surfaceRoot.contains(semantic) && !uiRoot.contains(semantic)) {
      if (isRenderSurface(semantic)) {
        const selector = describeDomSelector(semantic);
        return { el: semantic, id: `dom:${selector}`.slice(0, 150), label: renderSurfaceSummary(semantic), selector };
      }
      return buildTargetFromElement(semantic);
    }
    const tagged = el.closest?.('[data-review-id],[data-testid],[data-nav-view]');
    if (tagged && surfaceRoot.contains(tagged) && !uiRoot.contains(tagged) && !BROAD_CONTAINER_IDS.has(tagged.dataset?.reviewId)) {
      return buildTargetFromElement(tagged);
    }
    return { el: null, id: 'canvas', label: '화면 영역 (DOM 요소 미매칭 · 좌표/메모 기준)', selector: 'body' };
  }

  function targetForBox(boxGeom) {
    const sr = surfaceRect();
    const bx1 = sr.left + boxGeom.x * sr.width;
    const by1 = sr.top + boxGeom.y * sr.height;
    const bx2 = bx1 + boxGeom.w * sr.width;
    const by2 = by1 + boxGeom.h * sr.height;
    const boxArea = Math.max(1, (bx2 - bx1) * (by2 - by1));

    const candidates = surfaceRoot.querySelectorAll(
      'a,button,input,select,textarea,h1,h2,h3,h4,p,li,label,img,small,summary,canvas,iframe,video,svg,[data-testid],[data-nav-view],[data-review-id]'
    );
    const scored = [];
    for (const el of candidates) {
      if (uiRoot.contains(el) || el === annotationLayer || annotationLayer.contains(el)) continue;
      if (el.dataset?.reviewId && BROAD_CONTAINER_IDS.has(el.dataset.reviewId)) continue;
      if (el.tagName === 'SVG' && !isRenderSurface(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const ix = Math.max(0, Math.min(bx2, r.right) - Math.max(bx1, r.left));
      const iy = Math.max(0, Math.min(by2, r.bottom) - Math.max(by1, r.top));
      const overlap = ix * iy;
      if (overlap <= 0) continue;
      const elArea = Math.max(1, r.width * r.height);
      const coverage = overlap / Math.min(elArea, boxArea);
      if (coverage < 0.15) continue;
      scored.push({ el, overlap, coverage, elArea, renderSurface: isRenderSurface(el) });
    }

    if (!scored.length) {
      return { id: 'canvas', label: '화면 영역 (DOM 요소 미매칭 · 좌표/메모 기준)', selector: 'body' };
    }

    // Prefer elements tightly contained inside the box; drop parent if a child is also matched
    const matchedSet = new Set(scored.map(s => s.el));
    const leafScored = scored.filter(s => ![...matchedSet].some(other => other !== s.el && s.el.contains(other)));
    const pool = (leafScored.length ? leafScored : scored)
      .sort((a, b) => (b.coverage - a.coverage) || (a.elArea - b.elArea));

    if (pool[0].renderSurface) {
      const surfaceEl = pool[0].el;
      const selector = describeDomSelector(surfaceEl);
      return {
        id: `dom:${selector}`.slice(0, 150),
        label: renderSurfaceSummary(surfaceEl, { x1: bx1, y1: by1, x2: bx2, y2: by2 }),
        selector
      };
    }

    const primary = buildTargetFromElement(pool[0].el);
    if (!primary) return { id: 'canvas', label: '화면 영역 (DOM 요소 미매칭 · 좌표/메모 기준)', selector: 'body' };

    const labels = [];
    const seenLabels = new Set();
    for (const item of pool.slice(0, 3)) {
      const snippet = elementTextSnippet(item.el, 60);
      if (snippet && !seenLabels.has(snippet)) {
        seenLabels.add(snippet);
        labels.push(`"${snippet}"`);
      }
    }
    return {
      id: primary.id,
      label: labels.length ? labels.join(', ').slice(0, 280) : primary.label,
      selector: primary.selector
    };
  }

  function makeTarget(el, client) {
    const found = resolveReviewCandidate(el);
    if (!found || !found.el) {
      return {
        id: found?.id || 'canvas',
        label: found?.label || '화면 영역 (DOM 요소 미매칭 · 좌표/메모 기준)',
        selector: found?.selector || 'body'
      };
    }
    const r = found.el.getBoundingClientRect();
    const offset = (client && r.width > 0 && r.height > 0)
      ? { x: clamp01((client.x - r.left) / r.width), y: clamp01((client.y - r.top) / r.height) }
      : { x: 0.5, y: 0.5 };
    return { id: found.id, label: found.label || found.id, selector: found.selector, offset };
  }

  function targetAt(client) {
    const shield = $('cr-draw-shield');
    const shieldWasVisible = !shield.hidden;
    const prevLayerPointer = annotationLayer.style.pointerEvents;
    if (shieldWasVisible) shield.style.display = 'none';
    annotationLayer.style.pointerEvents = 'none';
    const elements = document.elementsFromPoint(client.x, client.y);
    const hit = elements.find(el => !uiRoot.contains(el) && el !== annotationLayer && !annotationLayer.contains(el) && surfaceRoot.contains(el));
    annotationLayer.style.pointerEvents = prevLayerPointer;
    if (shieldWasVisible) shield.style.display = '';
    return makeTarget(hit, client);
  }

  function targetElement(target) {
    if (!target?.id || target.id === 'canvas' || target.id.startsWith('dom:')) return null;
    if (target.id.startsWith('testid:')) {
      const tid = target.id.slice(7);
      return [...surfaceRoot.querySelectorAll('[data-testid]')].find(el => !uiRoot.contains(el) && el.dataset.testid === tid) || null;
    }
    if (target.id.startsWith('nav:')) {
      const navId = target.id.slice(4);
      return [...surfaceRoot.querySelectorAll('[data-nav-view]')].find(el => !uiRoot.contains(el) && el.dataset.navView === navId) || null;
    }
    return [...surfaceRoot.querySelectorAll('[data-review-id]')].find(el => !uiRoot.contains(el) && el.dataset.reviewId === target.id) || null;
  }

  function anchoredPoint(target, fallback) {
    const el = targetElement(target);
    if (!el) return fallback;
    const a = el.getBoundingClientRect();
    if (a.width <= 0 || a.height <= 0) return fallback;
    const r = surfaceRect();
    const o = target.offset || { x: 0.5, y: 0.5 };
    return {
      x: clamp01((a.left - r.left + a.width * o.x) / r.width),
      y: clamp01((a.top - r.top + a.height * o.y) / r.height)
    };
  }

  function baseNote(type, geometry, target) {
    return {
      id: uid(),
      type,
      title: '',
      body: '',
      category: type === 'box' ? 'bug' : 'layout',
      priority: 'P2',
      status: 'open',
      page: ctx.page,
      viewport: ctx.viewport,
      build: ctx.build,
      siteId: ctx.siteId,
      route: ctx.route,
      createdAt: stamp(),
      geometry,
      target,
      color: chosenColor,
      designSize: surfaceSize(),
      replies: [],
      selected: true,
      sample: false,
      url: location.origin + location.pathname + location.search
    };
  }

  function visibleNotes() {
    return notes.filter(n => n.page === ctx.page && n.viewport === ctx.viewport && (showSamples || !n.sample));
  }

  function filteredNotes() {
    return notes.filter(n => (showSamples || !n.sample) && (statusFilter === 'all' || n.status === statusFilter));
  }

  function includedNotes() {
    return notes.filter(n => (showSamples || !n.sample));
  }

  function selectedNotes(includeResolved = false) {
    return includedNotes().filter(n => n.selected && (includeResolved || n.status !== 'resolved'));
  }

  function noteNumber(note) {
    return notes.indexOf(note) + 1;
  }

  function afterChange({ detail = false } = {}) {
    save();
    renderNotes();
    if (detail && selectedId) renderDetail();
    queueOverlay();
  }

  function updateColorPalettes() {
    const color = draft ? getMarkingColor(draft) : chosenColor;
    $('cr-color-palette').querySelectorAll('[data-color]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.color === color));
    });
    $('cr-color-value').textContent = colorDescription(color);
  }

  function mountColorPalette() {
    const container = $('cr-color-palette');
    container.replaceChildren();
    for (const item of MARKING_COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cr-swatch';
      btn.dataset.color = item.value;
      btn.style.setProperty('--cr-swatch', item.value);
      btn.setAttribute('aria-label', `마킹 색상 ${item.label} ${item.value.toUpperCase()}`);
      btn.title = `${item.label} ${item.value.toUpperCase()}`;
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', () => {
        if (draft) {
          draft.color = item.value;
          queueOverlay();
        }
        updateColorPalettes();
      });
      container.append(btn);
    }
  }

  function queueOverlay() {
    if (destroyed || framePending) return;
    framePending = true;
    rafId = requestAnimationFrame(() => {
      framePending = false;
      renderOverlay();
    });
  }

  function addBadge(parent, x, y, note, color, isDraft = false) {
    const contrast = colorContrast(color);
    parent.append(svgEl('circle', {
      cx: x, cy: y, r: 14, fill: color,
      stroke: contrast.outline ? '#475569' : '#ffffff',
      'stroke-width': contrast.outline ? 1.5 : 2.5
    }));
    svgText(parent, x, y + 4.2, isDraft ? '+' : String(noteNumber(note)), {
      'text-anchor': 'middle', fill: contrast.ink, 'font-size': 11.5, 'font-weight': 800
    });
  }

  function addHandle(parent, x, y, note, handle) {
    const attrs = { cx: x, cy: y, class: 'cr-handle', 'data-handle': handle, 'data-note-id': note.id };
    parent.append(svgEl('circle', { ...attrs, r: 18, fill: 'transparent' }));
    const color = getMarkingColor(note);
    const el = svgEl('circle', {
      ...attrs, r: 7.5, fill: '#ffffff',
      stroke: colorContrast(color).outline ? '#475569' : color,
      'stroke-width': 2.5
    });
    el.style.cursor = 'grab';
    parent.append(el);
  }

  function addBoxLabel(parent, x, y, label, color) {
    const group = svgEl('g', { 'pointer-events': 'none' });
    group.style.pointerEvents = 'none';
    const left = Math.max(4, x);
    group.append(svgEl('rect', {
      x: left - 4, y: y - 14, width: 78, height: 21, rx: 5,
      fill: '#ffffff', 'fill-opacity': '0.96', stroke: color, 'stroke-width': 1, 'pointer-events': 'none'
    }));
    svgText(group, left + 3, y + 0.5, label, {
      fill: '#334155', 'font-size': 11, 'font-weight': 700, 'pointer-events': 'none'
    });
    parent.append(group);
  }

  function addBoxOrigin(svg, note, W, H) {
    const o = note.boxOrigin;
    const ghost = svgEl('g', { class: 'cr-box-origin', 'pointer-events': 'none', 'aria-hidden': 'true' });
    ghost.style.pointerEvents = 'none';
    ghost.append(svgEl('rect', {
      x: o.x * W, y: o.y * H, width: o.w * W, height: o.h * H, rx: 7,
      fill: 'none', stroke: '#64748b', 'stroke-width': 2, 'stroke-dasharray': '6 5', 'pointer-events': 'none'
    }));
    addBoxLabel(ghost, Math.min(W - 86, o.x * W + 4), Math.max(18, o.y * H - 8), '처음 영역', '#64748b');
    svg.append(ghost);
  }

  function addBoxMoveHandle(parent, note, W, H) {
    const g = note.geometry;
    const x = (g.x + g.w / 2) * W;
    const y = (g.y + g.h / 2) * H;
    const group = svgEl('g', {
      'data-handle': 'box-move', 'data-note-id': note.id,
      class: 'cr-handle', 'aria-label': '박스 이동'
    });
    group.style.cursor = 'move';
    group.style.touchAction = 'none';
    group.append(svgEl('circle', { cx: x, cy: y, r: 20, fill: '#ffffff', 'fill-opacity': '0.96', stroke: '#64748b', 'stroke-width': 1.5 }));
    group.append(svgEl('path', {
      d: `M ${x - 9} ${y} H ${x + 9} M ${x} ${y - 9} V ${y + 9} M ${x - 5} ${y - 4} L ${x - 9} ${y} L ${x - 5} ${y + 4} M ${x + 5} ${y - 4} L ${x + 9} ${y} L ${x + 5} ${y + 4} M ${x - 4} ${y - 5} L ${x} ${y - 9} L ${x + 4} ${y - 5} M ${x - 4} ${y + 5} L ${x} ${y + 9} L ${x + 4} ${y + 5}`,
      fill: 'none', stroke: '#334155', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'pointer-events': 'none'
    }));
    parent.append(group);
  }

  function renderOverlay() {
    if (destroyed) return;
    if (!active || (!showMarkers && !gesture && !draft)) {
      annotationLayer.hidden = true;
      annotationLayer.replaceChildren();
      return;
    }
    const r = surfaceRect();
    const W = r.width, H = r.height;
    if (!W || !H) return;
    annotationLayer.hidden = false;
    annotationLayer.style.width = `${W}px`;
    annotationLayer.style.height = `${H}px`;
    annotationLayer.setAttribute('viewBox', `0 0 ${W} ${H}`);
    annotationLayer.replaceChildren();

    const display = showMarkers ? visibleNotes().filter(n => n.id !== editingId) : [];
    const items = [...display, ...(draft ? [draft] : []), ...(gesture?.temporary ? [gesture.temporary] : [])];

    for (const note of items) {
      const color = getMarkingColor(note);
      const contrast = colorContrast(color);
      const isSelected = note.id === selectedId;
      const isDraft = note === draft || note === gesture?.temporary;
      const g = note.geometry;
      const group = svgEl('g', {
        'data-note-id': note.id,
        class: 'cr-marker' + (isSelected ? ' selected' : ''),
        opacity: note.status === 'resolved' ? '0.45' : '1'
      });
      if (!isDraft) {
        group.setAttribute('tabindex', '0');
        group.setAttribute('role', 'button');
        group.setAttribute('aria-label', `${typeLabels[note.type]} ${noteNumber(note)}: ${note.title}`);
        group.style.cursor = 'pointer';
      }
      const title = svgEl('title');
      title.textContent = note.title || typeLabels[note.type];
      group.append(title);

      const point = note.type === 'arrow'
        ? anchoredPoint(note.target, g.start)
        : note.type === 'pin'
          ? anchoredPoint(note.target, g)
          : { x: g.x, y: g.y };
      const x = point.x * W, y = point.y * H;

      if (note.type === 'arrow') {
        const end = note.destinationTarget?.id && note.destinationTarget.id !== 'canvas'
          ? anchoredPoint(note.destinationTarget, g.end)
          : g.end;
        const ex = end.x * W, ey = end.y * H, angle = Math.atan2(ey - y, ex - x), size = 14;
        group.append(svgEl('line', { x1: x, y1: y, x2: ex, y2: ey, stroke: 'transparent', 'stroke-width': 22, 'pointer-events': 'stroke' }));
        if (contrast.outline) {
          group.append(svgEl('line', { x1: x, y1: y, x2: ex, y2: ey, stroke: '#475569', 'stroke-width': isSelected ? 6 : 5, 'stroke-linecap': 'round', 'stroke-dasharray': isDraft ? '7 5' : '', 'pointer-events': 'none' }));
        }
        group.append(svgEl('line', { x1: x, y1: y, x2: ex, y2: ey, stroke: color, 'stroke-width': isSelected ? 4 : 3, 'stroke-linecap': 'round', 'stroke-dasharray': isDraft ? '7 5' : '' }));
        const headD = `M ${ex - size * Math.cos(angle - 0.5)} ${ey - size * Math.sin(angle - 0.5)} L ${ex} ${ey} L ${ex - size * Math.cos(angle + 0.5)} ${ey - size * Math.sin(angle + 0.5)}`;
        if (contrast.outline) group.append(svgEl('path', { d: headD, fill: 'none', stroke: '#475569', 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'pointer-events': 'none' }));
        group.append(svgEl('path', { d: headD, fill: 'none', stroke: color, 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
        group.append(svgEl('circle', { cx: x, cy: y, r: 7, fill: '#ffffff', stroke: contrast.outline ? '#475569' : color, 'stroke-width': 3 }));
        svgText(group, x + 10, y - 12, '시작', { fill: '#25314d', 'font-size': 12, 'font-weight': 700, 'paint-order': 'stroke', stroke: '#ffffff', 'stroke-width': 4 });
        svgText(group, Math.min(W - 46, ex + 9), Math.max(18, ey - 12), '도착', { fill: '#25314d', 'font-size': 12, 'font-weight': 700, 'paint-order': 'stroke', stroke: '#ffffff', 'stroke-width': 4 });
        if (isSelected && !isDraft) {
          addHandle(group, x, y, note, 'start');
          addHandle(group, ex, ey, note, 'end');
        }
        addBadge(group, (x + ex) / 2, (y + ey) / 2, note, color, isDraft);
      } else if (note.type === 'box') {
        const meaning = boxChangeMeaning(note);
        if (meaning.changed) addBoxOrigin(annotationLayer, note, W, H);
        if (contrast.outline) {
          group.append(svgEl('rect', { x: g.x * W, y: g.y * H, width: g.w * W, height: g.h * H, rx: 7, fill: 'none', stroke: '#475569', 'stroke-width': isSelected ? 5 : 4.5, 'stroke-dasharray': isDraft ? '7 5' : '', 'pointer-events': 'none' }));
        }
        const body = svgEl('rect', {
          x: g.x * W, y: g.y * H, width: g.w * W, height: g.h * H, rx: 7,
          fill: color, 'fill-opacity': '0.09', stroke: color,
          'stroke-width': isSelected ? 3 : 2.5, 'stroke-dasharray': isDraft ? '7 5' : '',
          'pointer-events': 'all', 'data-box-body': note.id
        });
        if (mode === 'browse' && !isDraft) {
          body.style.cursor = 'move';
          body.style.touchAction = 'none';
        }
        group.append(body);
        addBadge(group, g.x * W + 16, g.y * H + 16, note, color, isDraft);
        if (meaning.changed || isSelected) {
          addBoxLabel(group, Math.min(W - 104, g.x * W + 38), Math.min(H - 12, g.y * H + 17), meaning.changed ? '변경 영역' : '검토 범위', color);
        }
        if (isSelected && !isDraft) {
          addHandle(group, g.x * W, g.y * H, note, 'box-start');
          addHandle(group, (g.x + g.w) * W, (g.y + g.h) * H, note, 'box-end');
          if (mode === 'browse') addBoxMoveHandle(group, note, W, H);
        }
      } else {
        addBadge(group, x, y, note, color, isDraft);
        if (isSelected && !isDraft) addHandle(group, x, y + 26, note, 'point');
      }

      if (!isDraft) {
        group.addEventListener('click', event => {
          event.stopPropagation();
          if (Date.now() - lastGestureAt < 220) return;
          selectNote(note.id);
        });
        group.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            selectNote(note.id);
          }
        });
      }
      annotationLayer.append(group);
    }
  }

  function geometrySummary(note) {
    const g = note.geometry;
    const d = note.designSize || surfaceSize();
    const pt = p => `${Math.round(p.x * d.width)}, ${Math.round(p.y * d.height)}`;
    if (note.type === 'arrow') return `시작 (${pt(g.start)}) → 도착 (${pt(g.end)}) px`;
    if (note.type === 'box') {
      const meaning = boxChangeMeaning(note);
      return meaning.changed
        ? `처음 영역 → 변경 영역 · ${meaning.description}`
        : '검토 범위 · 탐색 도구에서 본체로 이동, 모서리로 크기 조절';
    }
    return `위치 (${pt(g)}) px`;
  }

  function renderNotes() {
    const list = filteredNotes();
    const listEl = $('cr-notes-list');
    listEl.replaceChildren();
    $('cr-toolbar-count').textContent = String(notes.length);
    $('cr-list-count').textContent = String(list.length);
    $('cr-context-label').textContent = `${pageLabels[ctx.page] || ctx.page} · ${viewportLabels[ctx.viewport] || ctx.viewport}`;

    const selCount = selectedNotes().length;
    const anyCheckedInList = list.some(n => n.selected);
    const allCheckedInList = list.length > 0 && list.every(n => n.selected);
    $('cr-selected-count').textContent = String(selCount);
    $('cr-selected-summary').textContent = selCount
      ? `${selCount}개 기록이 선택됐어요`
      : '복사할 기록을 선택하세요';
    $('cr-copy-prompt-btn').disabled = selCount === 0;
    $('cr-select-all').disabled = list.length === 0;
    $('cr-select-all').textContent = allCheckedInList ? '선택 해제' : '모두 선택';
    $('cr-delete-selected').disabled = !anyCheckedInList;

    if (!list.length) {
      listEl.innerHTML = `<div class="cr-empty">${icon('pin')}<h3>아직 화면 기록이 없어요.</h3><p>하단 도구막대에서 메모·화살표·박스를 고르고 실제 PlayHub 화면에 남겨보세요.</p><button type="button" class="cr-secondary-btn" id="cr-empty-pin-btn">첫 메모 남기기</button></div>`;
      listEl.querySelector('#cr-empty-pin-btn')?.addEventListener('click', () => setMode('pin'));
      return;
    }

    for (const note of list) {
      const card = document.createElement('article');
      card.className = 'cr-note-card' + (selectedId === note.id ? ' selected' : '') + (note.status === 'resolved' ? ' resolved' : '');
      card.style.setProperty('--cr-note-color', getMarkingColor(note));

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'cr-note-checkbox';
      checkbox.checked = note.selected;
      checkbox.setAttribute('aria-label', `${note.title} 프롬프트에 포함`);
      checkbox.addEventListener('change', () => {
        checkpoint();
        note.selected = checkbox.checked;
        afterChange();
      });

      const statusSelect = document.createElement('select');
      statusSelect.className = `cr-status-select ${note.status}`;
      statusSelect.setAttribute('aria-label', `${note.title} 처리 상태`);
      statusSelect.innerHTML = Object.entries(statusLabels)
        .map(([v, t]) => `<option value="${v}" ${v === note.status ? 'selected' : ''}>${t}</option>`)
        .join('');
      statusSelect.addEventListener('click', e => e.stopPropagation());
      statusSelect.addEventListener('change', event => {
        event.stopPropagation();
        checkpoint();
        note.status = event.target.value;
        note.updatedAt = stamp();
        afterChange();
        toast(`기록을 ${statusLabels[note.status]} 상태로 바꿨어요.`);
      });

      card.innerHTML = `
        <div class="cr-note-top">
          <span class="cr-note-kind">${icon(TOOL_ICONS[note.type])}<b>${String(noteNumber(note)).padStart(2, '0')}</b>${typeLabels[note.type]}</span>
        </div>
        <button type="button" class="cr-note-select-btn">
          <h3 class="cr-note-title">${esc(note.title)}</h3>
          <p class="cr-note-body">${esc(note.body || '메모를 추가해 보세요.')}</p>
        </button>
        <div class="cr-note-meta">
          <span>${pageLabels[note.page] || note.page} · ${note.viewport === 'mobile' ? '모바일' : 'PC'}</span>
          ${note.sample ? '<span class="cr-sample-tag">예시</span>' : ''}
          ${note.replies.length ? `<span>댓글 ${note.replies.length}</span>` : ''}
        </div>
      `;
      const topRow = card.querySelector('.cr-note-top');
      topRow.prepend(checkbox);
      topRow.append(statusSelect);
      card.querySelector('.cr-note-select-btn').addEventListener('click', () => selectNote(note.id));
      listEl.append(card);
    }
  }

  function scrollToNote(note) {
    const p = note.type === 'arrow'
      ? anchoredPoint(note.target, note.geometry.start)
      : note.type === 'box'
        ? { x: note.geometry.x, y: note.geometry.y }
        : anchoredPoint(note.target, note.geometry);
    const r = surfaceRect();
    const targetY = Math.max(0, p.y * r.height - window.innerHeight / 2);
    window.scrollTo({ top: targetY, behavior: 'smooth' });
  }

  function selectNote(id) {
    const note = notes.find(n => n.id === id);
    if (!note) return;
    if (note.page !== ctx.page && typeof onNavigatePage === 'function') {
      onNavigatePage(note.page, note.route);
    }
    selectedId = id;
    setDrawerOpen(true);
    renderNotes();
    renderDetail();
    queueOverlay();
    if (note.page === ctx.page) {
      requestAnimationFrame(() => scrollToNote(note));
    }
  }

  function closeDetail() {
    selectedId = null;
    $('cr-detail-view').hidden = true;
    $('cr-list-view').hidden = false;
    queueOverlay();
  }

  function renderDetail() {
    const note = notes.find(n => n.id === selectedId);
    if (!note) {
      closeDetail();
      return;
    }
    $('cr-list-view').hidden = true;
    const view = $('cr-detail-view');
    view.hidden = false;
    const missing = note.page === ctx.page && note.viewport === ctx.viewport && note.target?.id !== 'canvas' && !targetElement(note.target);
    const diffScreen = note.page !== ctx.page || note.viewport !== ctx.viewport;

    view.innerHTML = `
      <div class="cr-detail-head">
        <button type="button" class="cr-text-btn" id="cr-back-to-list">${icon('list')}전체 기록</button>
      </div>
      <div class="cr-note-kind" style="margin-bottom:6px;">${icon(TOOL_ICONS[note.type])}${typeLabels[note.type]} #${noteNumber(note)}</div>
      <h3 style="margin:0 0 6px;font-size:16px;">${esc(note.title)}</h3>
      <div class="cr-note-meta" style="margin-bottom:8px;">
        <span>${pageLabels[note.page] || note.page} · ${viewportLabels[note.viewport] || note.viewport}</span>
        ${note.sample ? '<span class="cr-sample-tag">예시 기록</span>' : ''}
      </div>
      <p class="cr-detail-body">${esc(note.body)}</p>
      <div class="cr-info-box"><strong>대상 요소:</strong> ${esc(note.target?.label || '화면 영역')}<small>${esc(note.target?.selector || 'body')}</small></div>
      ${diffScreen ? `<div class="cr-warning-box">다른 화면(${pageLabels[note.page] || note.page} · ${viewportLabels[note.viewport]})에서 기록된 메모입니다.</div>` : ''}
      ${missing ? '<div class="cr-warning-box">현재 화면에서 원래 요소를 찾지 못했어요. 기록된 비율 위치로 표시합니다.</div>' : ''}
      <div class="cr-info-box">
        ${esc(geometrySummary(note))}
        <small>${note.type === 'box' ? '점선은 처음 영역, 실선은 변경 영역입니다. 좌표 복사가 아닌 변경 의도를 전달합니다.' : '화면의 조절점을 드래그해 위치를 바꿀 수 있어요.'}</small>
      </div>
      <label class="cr-field">처리 상태
        <select id="cr-detail-status">
          ${Object.entries(statusLabels).map(([v, t]) => `<option value="${v}" ${v === note.status ? 'selected' : ''}>${t}</option>`).join('')}
        </select>
      </label>
      <div class="cr-detail-actions">
        <button id="cr-view-note-btn" class="cr-secondary-btn" type="button">${icon('target')}위치 보기</button>
        <button id="cr-edit-note-btn" class="cr-secondary-btn" type="button">${icon('edit')}수정</button>
        <button id="cr-delete-note-btn" class="cr-icon-btn" type="button" aria-label="이 기록 삭제" style="margin-left:auto;color:#b94e5c;">${icon('trash')}</button>
      </div>
      <div>
        <h4 style="margin:0 0 8px;font-size:13px;color:#68758c;">댓글 (${note.replies.length})</h4>
        <div class="cr-reply-list">
          ${note.replies.length
            ? note.replies.map(r => `<div class="cr-reply-item"><b><span>나</span><span>${new Date(r.createdAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}</span></b><p>${esc(r.body)}</p></div>`).join('')
            : '<p style="font-size:12.5px;color:#949db0;margin:0;">추가 맥락이나 결정한 내용을 남겨보세요.</p>'}
        </div>
        <form id="cr-reply-form" class="cr-reply-form">
          <textarea id="cr-reply-input" rows="2" maxlength="2000" placeholder="추가 의견 남기기…" required></textarea>
          <button class="cr-secondary-btn" type="submit" style="align-self:flex-end;">댓글 남기기</button>
        </form>
      </div>
    `;

    view.querySelector('#cr-back-to-list').addEventListener('click', closeDetail);
    view.querySelector('#cr-view-note-btn').addEventListener('click', () => {
      if (note.page !== ctx.page && typeof onNavigatePage === 'function') {
        onNavigatePage(note.page, note.route);
      } else {
        scrollToNote(note);
      }
    });
    view.querySelector('#cr-detail-status').addEventListener('change', event => {
      checkpoint();
      note.status = event.target.value;
      note.updatedAt = stamp();
      afterChange({ detail: true });
      toast(`기록을 ${statusLabels[note.status]} 상태로 바꿨어요.`);
    });
    view.querySelector('#cr-edit-note-btn').addEventListener('click', () => openComposer(structuredClone(note), note.id));
    view.querySelector('#cr-delete-note-btn').addEventListener('click', () => {
      checkpoint();
      notes = notes.filter(n => n.id !== note.id);
      closeDetail();
      afterChange();
      toast('기록을 삭제했어요. 되돌리기로 복구할 수 있습니다.');
    });
    view.querySelector('#cr-reply-form').addEventListener('submit', event => {
      event.preventDefault();
      const body = view.querySelector('#cr-reply-input').value.trim();
      if (!body) return;
      if (note.replies.length >= 50) {
        toast('댓글은 기록당 50개까지 남길 수 있어요.');
        return;
      }
      checkpoint();
      note.replies.push({ id: uid(), body, createdAt: stamp() });
      note.updatedAt = stamp();
      afterChange({ detail: true });
      toast('댓글을 추가했어요. 프롬프트에도 포함됩니다.');
    });
  }

  function updateColorHint() {
    const checked = Boolean($('cr-color-change-request')?.checked);
    const hint = $('cr-color-hint');
    if (hint) {
      hint.textContent = checked
        ? '선택한 색상을 실제 제품 UI 색상 변경 요청으로 프롬프트에 포함합니다.'
        : '이 기록의 표시색에만 적용됩니다.';
    }
  }

  function openComposer(note, existingId = null) {
    draft = note;
    editingId = existingId;
    $('cr-composer-title').textContent = existingId ? '메모를 다듬어 주세요.' : '어떻게 바꾸면 좋을까요?';
    $('cr-body-input').value = note.body || '';
    $('cr-body-input').required = true;
    $('cr-color-change-request').checked = Boolean(note.colorChangeRequest);
    updateColorPalettes();
    updateColorHint();
    $('cr-composer-dialog').showModal();
    queueOverlay();
    setTimeout(() => $('cr-body-input').focus(), 40);
  }

  function cancelComposer() {
    draft = null;
    editingId = null;
    const dlg = $('cr-composer-dialog');
    if (dlg.open) dlg.close();
    queueOverlay();
  }

  function setMode(next) {
    cancelGesture();
    mode = next;
    document.documentElement.dataset.crMode = active ? mode : 'browse';
    $('cr-draw-shield').hidden = !active || mode === 'browse';
    $('cr-tool-hint').hidden = !active || mode === 'browse';
    uiRoot.querySelectorAll('[data-cr-tool]').forEach(btn => {
      const pressed = btn.dataset.crTool === mode;
      btn.classList.toggle('active', pressed);
      btn.setAttribute('aria-pressed', String(pressed));
    });
    const hints = {
      browse: ['V', '화면 위 도구를 선택해 메모를 남기세요.'],
      pin: ['M', '의견을 남길 위치를 클릭하세요. (ESC로 탐색)'],
      arrow: ['A', '시작 → 도착까지 드래그하세요. (ESC로 취소)'],
      box: ['B', '영역을 그린 뒤 탐색 모드에서 이동·크기를 조절하세요. (ESC로 취소)']
    };
    $('cr-tool-hint').querySelector('.cr-hint-key').textContent = hints[mode][0];
    $('cr-tool-hint-text').textContent = hints[mode][1];
    queueOverlay();
  }

  function setDrawerOpen(next) {
    drawerOpen = Boolean(next);
    $('cr-drawer').hidden = !active || !drawerOpen;
    $('cr-drawer-toggle').setAttribute('aria-pressed', String(drawerOpen));
    $('cr-drawer-toggle').classList.toggle('active', drawerOpen);
    if (drawerOpen) void pullFromServer();
  }

  function setActive(next) {
    active = Boolean(next);
    $('cr-floating-toolbar').hidden = !active;
    if (!active) {
      cancelGesture();
      setMode('browse');
      $('cr-drawer').hidden = true;
      delete document.documentElement.dataset.crMode;
    } else {
      document.documentElement.dataset.crMode = mode;
      $('cr-drawer').hidden = !drawerOpen;
    }
    queueOverlay();
  }

  function restoreEditedNote(current) {
    notes = notes.map(n => (n.id === current.noteId ? structuredClone(current.original) : n));
  }

  function boxGeometryChanged(before, after) {
    const size = surfaceSize();
    return ['x', 'w'].some(key => Math.abs(after[key] - before[key]) * size.width > 2) ||
      ['y', 'h'].some(key => Math.abs(after[key] - before[key]) * size.height > 2);
  }

  function cancelGesture() {
    if (!gesture) return;
    const current = gesture;
    gesture = null;
    if (current.kind === 'edit') restoreEditedNote(current);
    if (current.captureEl?.hasPointerCapture?.(current.pointerId)) {
      current.captureEl.releasePointerCapture(current.pointerId);
    }
    queueOverlay();
    if (current.kind === 'edit' && selectedId) renderDetail();
  }

  // Pointer handlers for editing existing markers/handles on annotationLayer
  const onAnnotationPointerDown = event => {
    if (!active || event.button !== 0 || gesture) return;
    const handle = event.target.closest?.('[data-handle]');
    const body = mode === 'browse' ? event.target.closest?.('[data-box-body]') : null;
    if (!handle && !body) return;

    const noteId = handle ? handle.dataset.noteId : body.dataset.boxBody;
    const note = notes.find(n => n.id === noteId);
    if (!note) return;
    const action = handle ? handle.dataset.handle : 'box-move';
    if (action === 'box-move' && mode !== 'browse') return;

    event.preventDefault();
    event.stopPropagation();
    gesture = {
      kind: 'edit',
      handle: action,
      noteId: note.id,
      original: structuredClone(note),
      start: surfacePoint(event),
      pointerId: event.pointerId,
      captureEl: annotationLayer
    };
    if (note.type === 'arrow') {
      note.geometry = {
        start: anchoredPoint(note.target, note.geometry.start),
        end: anchoredPoint(note.destinationTarget, note.geometry.end)
      };
    } else if (note.type === 'pin') {
      note.geometry = anchoredPoint(note.target, note.geometry);
    }
    note.designSize = surfaceSize();
    if (note.type === 'box') {
      selectedId = note.id;
      renderNotes();
      if (drawerOpen) renderDetail();
    }
    annotationLayer.setPointerCapture(event.pointerId);
    queueOverlay();
  };

  // Pointer handlers for drawing new pin/arrow/box on draw shield
  const onShieldPointerDown = event => {
    if (!active || event.button !== 0 || gesture || mode === 'browse') return;
    event.preventDefault();
    event.stopPropagation();
    const pt = surfacePoint(event);
    const tgt = targetAt({ x: event.clientX, y: event.clientY });
    if (mode === 'pin') {
      openComposer(baseNote('pin', pt, tgt));
      lastGestureAt = Date.now();
      return;
    }
    const geom = mode === 'arrow' ? { start: pt, end: pt } : { x: pt.x, y: pt.y, w: 0, h: 0 };
    const shield = $('cr-draw-shield');
    gesture = {
      kind: 'draw',
      start: pt,
      pointerId: event.pointerId,
      temporary: baseNote(mode, geom, tgt),
      captureEl: shield
    };
    shield.setPointerCapture(event.pointerId);
    queueOverlay();
  };

  const onWindowPointerMove = event => {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const p = surfacePoint(event);
    if (gesture.kind === 'draw') {
      gesture.temporary.geometry = gesture.temporary.type === 'arrow'
        ? { start: gesture.start, end: p }
        : normalizeBox(gesture.start, p);
    } else {
      const note = notes.find(n => n.id === gesture.noteId);
      if (!note) return;
      if (gesture.handle === 'start') {
        note.geometry.start = p;
        note.target = { id: 'canvas', label: '이동 시작 위치', selector: 'body' };
      }
      if (gesture.handle === 'end') {
        note.geometry.end = p;
        note.destinationTarget = null;
      }
      if (gesture.handle === 'point') {
        note.geometry = p;
        note.target = { id: 'canvas', label: '선택한 화면 위치', selector: 'body' };
      }
      if (note.type === 'box') {
        const original = gesture.original;
        const g = original.geometry;
        let next;
        if (gesture.handle === 'box-move') next = translateBox(g, { x: p.x - gesture.start.x, y: p.y - gesture.start.y });
        if (gesture.handle === 'box-start') next = normalizeBox(p, { x: g.x + g.w, y: g.y + g.h });
        if (gesture.handle === 'box-end') next = normalizeBox({ x: g.x, y: g.y }, p);
        if (next) Object.assign(note, applyBoxGeometry(original, next, { moving: gesture.handle === 'box-move' }));
      }
      note.designSize = surfaceSize();
    }
    queueOverlay();
  };

  const onWindowPointerUp = event => {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    event.preventDefault();
    lastGestureAt = Date.now();
    const current = gesture;
    gesture = null;
    if (current.captureEl?.hasPointerCapture?.(event.pointerId)) {
      current.captureEl.releasePointerCapture(event.pointerId);
    }
    if (current.kind === 'edit') {
      const note = notes.find(n => n.id === current.noteId);
      if (!note) return;
      if (note.type === 'box' && !boxGeometryChanged(current.original.geometry, note.geometry)) {
        restoreEditedNote(current);
        queueOverlay();
        if (current.handle === 'box-move') selectNote(note.id);
        else if (selectedId === note.id) renderDetail();
        return;
      }
      if (current.handle === 'start' || current.handle === 'point') {
        note.target = targetAt({ x: event.clientX, y: event.clientY });
      }
      if (current.handle === 'end') {
        note.destinationTarget = targetAt({ x: event.clientX, y: event.clientY });
      }
      const valid = validateImportedSession({ schemaVersion: 1, notes: [note] });
      const size = surfaceSize();
      if (!valid.ok || (note.type === 'box' && (note.geometry.w * size.width < 20 || note.geometry.h * size.height < 20))) {
        restoreEditedNote(current);
        toast('조절 범위가 너무 작아요. 이전 위치로 되돌렸습니다.');
        queueOverlay();
        if (selectedId === note.id) renderDetail();
        return;
      }
      const prior = notes.map(n => (n.id === note.id ? current.original : n));
      history.push(JSON.stringify(prior));
      if (history.length > 30) history.shift();
      $('cr-undo-btn').disabled = false;
      note.updatedAt = stamp();
      afterChange({ detail: true });
      toast(note.type === 'box' ? '처음 영역과 변경 영역을 함께 기록했어요.' : '마킹 위치를 조정했어요.');
      return;
    }

    const note = current.temporary;
    const g = note.geometry;
    const size = surfaceSize();
    if (
      (note.type === 'arrow' && Math.hypot((g.end.x - g.start.x) * size.width, (g.end.y - g.start.y) * size.height) < 18) ||
      (note.type === 'box' && (g.w * size.width < 20 || g.h * size.height < 20))
    ) {
      toast('조금 더 넓게 드래그해 주세요.');
      queueOverlay();
      return;
    }
    if (note.type === 'arrow') {
      note.destinationTarget = targetAt({ x: event.clientX, y: event.clientY });
    }
    if (note.type === 'box') {
      note.target = targetForBox(g);
      note.boxOrigin = { ...g };
      note.boxTranslation = { x: 0, y: 0 };
    }
    openComposer(note);
  };

  const onKeyDown = event => {
    if (event.altKey && event.shiftKey && event.key.toLowerCase() === 'r') {
      event.preventDefault();
      setActive(!active);
      return;
    }
    if (!active) return;
    if (event.key === 'Escape') {
      cancelGesture();
      if (!$('cr-composer-dialog').open) setMode('browse');
      return;
    }
    if (event.target.closest?.('input,textarea,select,[contenteditable]') || document.querySelector('dialog[open]')) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      $('cr-undo-btn').click();
      return;
    }
    const keyMap = { v: 'browse', m: 'pin', a: 'arrow', b: 'box' };
    const nextTool = keyMap[event.key.toLowerCase()];
    if (nextTool && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      setMode(nextTool);
    }
  };

  // Wire UI events
  $('cr-drawer-toggle').addEventListener('click', () => setDrawerOpen(!drawerOpen));
  $('cr-drawer-close').addEventListener('click', () => setDrawerOpen(false));
  uiRoot.querySelectorAll('[data-cr-tool]').forEach(btn => {
    btn.addEventListener('click', () => setMode(btn.dataset.crTool));
  });
  $('cr-markers-btn').addEventListener('click', () => {
    showMarkers = !showMarkers;
    $('cr-markers-btn').setAttribute('aria-pressed', String(showMarkers));
    queueOverlay();
  });
  $('cr-undo-btn').addEventListener('click', () => {
    if (!history.length) return;
    notes = JSON.parse(history.pop());
    $('cr-undo-btn').disabled = !history.length;
    closeDetail();
    afterChange();
    toast('마지막 변경을 되돌렸어요.');
  });
  $('cr-status-filter').addEventListener('change', event => {
    statusFilter = event.target.value;
    renderNotes();
  });
  $('cr-select-all').addEventListener('click', () => {
    const list = filteredNotes();
    if (!list.length) return;
    const all = list.every(n => n.selected);
    checkpoint();
    list.forEach(n => { n.selected = !all; });
    afterChange();
  });
  $('cr-delete-selected').addEventListener('click', () => {
    const targets = new Set(filteredNotes().filter(n => n.selected).map(n => n.id));
    if (!targets.size) return;
    checkpoint();
    notes = notes.filter(n => !targets.has(n.id));
    if (selectedId && targets.has(selectedId)) closeDetail();
    afterChange();
    toast(`선택한 ${targets.size}개 기록을 삭제했어요. 되돌리기로 복구할 수 있습니다.`);
  });

  $('cr-color-change-request').addEventListener('change', updateColorHint);

  $('cr-composer-form').addEventListener('submit', event => {
    event.preventDefault();
    if (!draft) return;
    if (!editingId && notes.length >= MAX_NOTES) {
      toast('한 작업 공간에 200개까지 기록할 수 있어요.');
      return;
    }
    const body = $('cr-body-input').value.trim();
    if (!body) return;
    const firstLine = body.split(/\r?\n/).map(s => s.trim()).find(Boolean) || '';
    const derivedTitle = firstLine.slice(0, 60) || typeLabels[draft.type] || '화면 메모';
    checkpoint();
    draft.title = derivedTitle;
    draft.body = body;
    if ($('cr-color-change-request').checked) draft.colorChangeRequest = true;
    else delete draft.colorChangeRequest;
    draft.updatedAt = stamp();
    const savedNote = draft;
    if (editingId) {
      notes = notes.map(n => (n.id === editingId ? savedNote : n));
    } else {
      notes.push(savedNote);
      chosenColor = getMarkingColor(savedNote);
    }
    draft = null;
    editingId = null;
    $('cr-composer-dialog').close();
    afterChange();
    selectedId = savedNote.id;
    if (drawerOpen) renderDetail();
    queueOverlay();
    toast('화면 기록을 저장했어요.');
  });
  $('cr-cancel-composer').addEventListener('click', cancelComposer);
  $('cr-composer-dialog').addEventListener('cancel', () => {
    draft = null;
    editingId = null;
    queueOverlay();
  });

  function downloadFile(name, body, type) {
    const blob = new Blob([body], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  async function copyPlainText(text) {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (!ok) throw new Error('clipboard copy failed');
  }

  $('cr-copy-prompt-btn').addEventListener('click', async () => {
    const activeSel = selectedNotes(false);
    if (!activeSel.length) {
      toast('복사할 미해결 기록을 먼저 선택해 주세요.');
      return;
    }
    const text = formatConcisePrompt({
      notes: includedNotes(),
      project,
      build: ctx.build,
      includeResolved: false
    });
    try {
      await copyPlainText(text);
      toast(`프롬프트(${activeSel.length}건)를 클립보드에 복사했어요.`);
    } catch {
      toast('클립보드 복사에 실패했어요. 브라우저 권한을 확인해 주세요.');
    }
  });
  $('cr-export-btn').addEventListener('click', () => {
    const payload = {
      schemaVersion: SCHEMA_VERSION,
      project,
      siteId: ctx.siteId,
      exportedAt: stamp(),
      notes
    };
    downloadFile(`PlayHub_ChangeRequest_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(payload, null, 2), 'application/json');
    toast(`${notes.length}개 기록의 JSON 내보내기를 시작했어요.`);
  });
  $('cr-import-btn').addEventListener('click', () => $('cr-import-file').click());
  $('cr-import-file').addEventListener('change', async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 2_000_000) throw new Error('2MB 이하의 기록 JSON을 선택해 주세요.');
      const parsed = validateImportedSession(await file.text());
      if (!parsed.ok) throw new Error(parsed.error);
      const merged = new Map(notes.map(n => [n.id, n]));
      parsed.notes.forEach(n => merged.set(n.id, n));
      if (merged.size > MAX_NOTES) throw new Error('합친 기록이 200개를 초과합니다.');
      checkpoint();
      notes = [...merged.values()];
      closeDetail();
      afterChange();
      toast(`${parsed.notes.length}개 기록을 가져왔어요. 같은 ID의 기록은 갱신했습니다.`);
    } catch (error) {
      toast(error.message || '기록 파일을 읽지 못했습니다.');
    } finally {
      event.target.value = '';
    }
  });

  annotationLayer.addEventListener('pointerdown', onAnnotationPointerDown);
  $('cr-draw-shield').addEventListener('pointerdown', onShieldPointerDown);
  window.addEventListener('pointermove', onWindowPointerMove);
  window.addEventListener('pointerup', onWindowPointerUp);
  window.addEventListener('pointercancel', cancelGesture);
  window.addEventListener('resize', queueOverlay);
  const onWindowFocus = () => { void pullFromServer(); };
  window.addEventListener('focus', onWindowFocus);
  document.addEventListener('keydown', onKeyDown);

  const resizeObserver = new ResizeObserver(queueOverlay);
  resizeObserver.observe(surfaceRoot);

  mountColorPalette();
  updateColorPalettes();
  renderNotes();
  setActive(initialOpen);
  void pullFromServer({ pushLocalIfMissing: true });
  if (bootError) toast(bootError);

  const api = {
    setContext(nextCtx = {}) {
      cancelGesture();
      ctx = { ...readCtx(), ...nextCtx };
      if (!Object.prototype.hasOwnProperty.call(pageLabels, ctx.page)) ctx.page = 'home';
      renderNotes();
      if (selectedId) renderDetail();
      queueOverlay();
    },
    open() { setActive(true); setDrawerOpen(true); },
    close() { setActive(false); },
    setMode,
    exportSession() {
      return { schemaVersion: SCHEMA_VERSION, project, siteId: ctx.siteId, notes: structuredClone(notes) };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelGesture();
      cancelAnimationFrame(rafId);
      clearTimeout(toastTimer);
      clearTimeout(serverSyncTimer);
      resizeObserver.disconnect();
      annotationLayer.removeEventListener('pointerdown', onAnnotationPointerDown);
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', cancelGesture);
      window.removeEventListener('resize', queueOverlay);
      window.removeEventListener('focus', onWindowFocus);
      document.removeEventListener('keydown', onKeyDown);
      delete document.documentElement.dataset.crMode;
      surfaceRoot.style.position = prevSurfacePosition;
      annotationLayer.remove();
      uiRoot.remove();
      delete window.__playhubChangeRequestInstance;
    }
  };

  window.__playhubChangeRequestInstance = api;
  return api;
}
