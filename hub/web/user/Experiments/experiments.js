const CATEGORY_LABELS = {
  report: '리포트',
  prototype: '프로토타입',
  demo: '데모',
  tool: '도구',
  experiment: '실험',
};

const state = {
  manifest: null,
  session: null,
  isAdmin: false,
  deletingSlugs: new Set(),
  query: '',
  category: 'all',
  status: 'all',
  sort: 'default',
};

let toastTimer = null;

function resolveApiBase() {
  if (typeof window === 'undefined' || typeof location === 'undefined') return '';
  const conf = window.PLAYHUB_CONFIG || {};
  const hostname = location.hostname.includes(':') && !location.hostname.startsWith('[')
    ? `[${location.hostname}]`
    : location.hostname;
  const sameOriginApi = conf.sameOriginApi === true || (location.protocol === 'https:' && !location.port && !conf.apiBaseUrl);
  if (sameOriginApi) return '';
  return String(conf.apiBaseUrl || `${location.protocol === 'https:' ? 'https:' : 'http:'}//${hostname}:${Number(conf.apiPort) || 8090}`).replace(/\/$/, '');
}

const API_BASE = resolveApiBase();

function shouldShowDeleteButton(sessionOrIsAdmin) {
  if (typeof sessionOrIsAdmin === 'boolean') return sessionOrIsAdmin;
  return Boolean(sessionOrIsAdmin?.isAdmin);
}

function updateAuthUi() {
  if (typeof document === 'undefined') return;
  const badge = document.getElementById('admin-badge');
  if (badge) {
    badge.hidden = !state.isAdmin;
    badge.textContent = state.session?.displayName ? `관리자 · ${state.session.displayName}` : '관리자 모드';
  }
  const loginBtn = document.getElementById('google-login-btn');
  if (loginBtn) {
    loginBtn.hidden = !(state.session && state.session.kind !== 'registered' && state.session.googleEnabled === true);
  }
  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.hidden = state.session?.kind !== 'registered';
  }
}

function buildCleanReturnUrl() {
  const url = new URL(location.href);
  url.searchParams.delete('auth');
  url.searchParams.delete('authError');
  url.searchParams.delete('authProvider');
  return url;
}

function clearAuthQueryParams() {
  if (typeof history === 'undefined' || typeof location === 'undefined') return;
  const current = new URL(location.href);
  const cleaned = buildCleanReturnUrl();
  if (cleaned.href !== current.href) {
    history.replaceState(null, '', cleaned.pathname + cleaned.search + cleaned.hash);
  }
}

function showToast(message, tone = 'info') {
  if (typeof document === 'undefined' || !message) return;
  const elNode = document.getElementById('exp-toast');
  if (!elNode) return;
  elNode.textContent = String(message);
  elNode.dataset.tone = tone;
  elNode.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  elNode.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    elNode.hidden = true;
  }, tone === 'error' ? 5200 : 3800);
}

function confirmDelete(item) {
  if (typeof document === 'undefined') return Promise.resolve(false);
  const dialog = document.getElementById('delete-confirm-dialog');
  const desc = document.getElementById('delete-dialog-desc');
  const meta = document.getElementById('delete-dialog-meta');
  const cancelBtn = document.getElementById('delete-dialog-cancel');
  const confirmBtn = document.getElementById('delete-dialog-confirm');

  if (!dialog || !cancelBtn || !confirmBtn || typeof dialog.showModal !== 'function') {
    const label = item.title || item.slug;
    return Promise.resolve(window.confirm(`"${label}" (/Experiments/${item.slug}/) 게시물을 삭제할까요?`));
  }

  if (desc) desc.textContent = `"${item.title || item.slug}" 게시물을 목록과 저장소에서 삭제합니다. 이 작업은 되돌릴 수 없습니다.`;
  if (meta) meta.textContent = `경로: /Experiments/${item.slug}/`;

  return new Promise(resolve => {
    let settled = false;
    const finish = ok => {
      if (settled) return;
      settled = true;
      cancelBtn.removeEventListener('click', onCancel);
      confirmBtn.removeEventListener('click', onConfirm);
      dialog.removeEventListener('cancel', onCancel);
      if (dialog.open) dialog.close();
      resolve(ok);
    };
    const onCancel = event => {
      event?.preventDefault?.();
      finish(false);
    };
    const onConfirm = () => finish(true);
    cancelBtn.addEventListener('click', onCancel);
    confirmBtn.addEventListener('click', onConfirm);
    dialog.addEventListener('cancel', onCancel);
    dialog.showModal();
  });
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs)) {
    if (val === undefined || val === null) continue;
    if (key === 'class') node.className = val;
    else if (key === 'text') node.textContent = val;
    else if (key.startsWith('on') && typeof val === 'function') node.addEventListener(key.slice(2), val);
    else node.setAttribute(key, String(val));
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child === undefined || child === null) continue;
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

function updateKpis(items) {
  const totalEl = document.getElementById('kpi-total');
  const splitEl = document.getElementById('kpi-split');
  const pagesEl = document.getElementById('kpi-pages');
  const reportCount = items.filter(i => i.category === 'report').length;
  const protoCount = items.filter(i => i.category === 'prototype' || i.category === 'demo').length;
  const pageCount = items.reduce((sum, i) => sum + (Array.isArray(i.pages) ? i.pages.length : 1), 0);

  if (totalEl) totalEl.textContent = `${items.length}개`;
  if (splitEl) splitEl.textContent = `${reportCount} / ${protoCount}`;
  if (pagesEl) pagesEl.textContent = `${pageCount}p`;
}

function filterAndSort(items) {
  const q = state.query.trim().toLowerCase();
  let filtered = items.filter(item => {
    if (state.category !== 'all' && item.category !== state.category) return false;
    if (state.status !== 'all' && item.status !== state.status) return false;
    if (q) {
      const hay = [
        item.slug,
        item.title,
        item.summary,
        item.category,
        item.status,
        item.author,
        ...(Array.isArray(item.tags) ? item.tags : []),
      ].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (state.sort === 'updated') {
    filtered = [...filtered].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '') || a.slug.localeCompare(b.slug));
  } else if (state.sort === 'slug') {
    filtered = [...filtered].sort((a, b) => a.slug.localeCompare(b.slug));
  } else if (state.sort === 'size') {
    filtered = [...filtered].sort((a, b) => (b.totalBytes || 0) - (a.totalBytes || 0));
  }
  return filtered;
}

async function copyText(text, button) {
  const original = button.textContent;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = '복사됨 ✓';
  } catch {
    button.textContent = '복사 실패';
  }
  setTimeout(() => {
    button.textContent = original;
  }, 1500);
}

function renderCard(item) {
  const catClass = `cat-${item.category || 'experiment'}`;
  const stClass = `st-${item.status || 'active'}`;
  const catLabel = CATEGORY_LABELS[item.category] || item.category || '실험';

  const cardChildren = [];
  if (item.thumbnail) {
    cardChildren.push(el('img', { class: 'exp-thumb', src: item.thumbnail, alt: `${item.title} 미리보기`, loading: 'lazy' }));
  }

  cardChildren.push(
    el('div', { class: 'exp-banner' }, [
      el('span', { class: 'slug-path', text: `/Experiments/${item.slug}/` }),
      el('div', { class: 'badge-row' }, [
        el('span', { class: `badge ${catClass}`, text: catLabel }),
        el('span', { class: `badge ${stClass}`, text: item.status || 'active' }),
      ]),
    ])
  );

  const bodyChildren = [
    el('h3', { class: 'exp-title', text: item.title || item.slug }),
    el('p', { class: 'exp-summary', text: item.summary || '설명이 등록되지 않은 실험 폴더입니다.' }),
    el('div', { class: 'exp-meta' }, [
      item.updatedAt ? el('span', { text: `업데이트 ${item.updatedAt}` }) : null,
      item.author ? el('span', { text: `담당 ${item.author}` }) : null,
      el('span', { text: `파일 ${item.fileCount ?? 0}개 · ${formatBytes(item.totalBytes)}` }),
    ]),
  ];

  if (Array.isArray(item.tags) && item.tags.length > 0) {
    bodyChildren.push(
      el('div', { class: 'tag-list' }, item.tags.map(tag => el('span', { class: 'tag', text: `#${tag}` })))
    );
  }

  if (Array.isArray(item.pages) && item.pages.length > 1) {
    bodyChildren.push(
      el('div', { class: 'subpages' }, [
        el('div', { class: 'subpages-title', text: `포함된 페이지 (${item.pages.length})` }),
        el('ul', {}, item.pages.map(page =>
          el('li', {}, [
            el('a', { href: page.url, text: `${page.title} (${page.path})` }),
          ])
        )),
      ])
    );
  }

  const copyBtn = el('button', {
    type: 'button',
    class: 'btn-ghost',
    text: 'Dev URL 복사',
    title: item.devUrl || item.url,
    onclick: () => copyText(item.devUrl || new URL(item.url, location.origin).href, copyBtn),
  });

  const actionNodes = [
    el('a', { class: 'btn-primary', href: item.url, text: '실험 열기 →' }),
    copyBtn,
  ];

  if (shouldShowDeleteButton(state.isAdmin)) {
    const isDeleting = state.deletingSlugs.has(item.slug);
    actionNodes.push(
      el('button', {
        type: 'button',
        class: 'btn-danger',
        'data-action': 'delete-experiment',
        'data-slug': item.slug,
        text: isDeleting ? '삭제 중...' : '삭제',
        disabled: isDeleting ? 'disabled' : null,
        title: `${item.title || item.slug} 게시물 삭제`,
        onclick: () => void deleteExperiment(item),
      })
    );
  }

  bodyChildren.push(el('div', { class: 'exp-actions' }, actionNodes));

  cardChildren.push(el('div', { class: 'exp-body' }, bodyChildren));
  return el('article', { class: 'exp-card', 'data-slug': item.slug }, cardChildren);
}

function render() {
  const grid = document.getElementById('experiment-grid');
  const metaEl = document.getElementById('result-meta');
  if (!grid || !state.manifest) return;

  const allItems = Array.isArray(state.manifest.items) ? state.manifest.items : [];
  updateKpis(allItems);
  const shown = filterAndSort(allItems);

  if (metaEl) {
    metaEl.textContent = `총 ${allItems.length}개 실험 폴더 중 ${shown.length}개 표시 중`;
  }

  grid.innerHTML = '';
  if (shown.length === 0) {
    grid.appendChild(
      el('div', { class: 'empty-state' }, [
        el('p', { text: allItems.length === 0 ? '아직 등록된 실험 하위 폴더가 없습니다.' : '조건에 맞는 실험 폴더가 없습니다.' }),
        el('p', { text: 'hub/web/user/Experiments/<폴더명>/index.html을 추가하고 npm run experiments:sync를 실행하세요.' }),
      ])
    );
    return;
  }

  for (const item of shown) {
    grid.appendChild(renderCard(item));
  }
}

function bindEvents() {
  const searchInput = document.getElementById('search-input');
  searchInput?.addEventListener('input', event => {
    state.query = event.target.value || '';
    render();
  });

  const chipGroup = document.getElementById('category-chips');
  chipGroup?.addEventListener('click', event => {
    const btn = event.target.closest('button[data-category]');
    if (!btn) return;
    state.category = btn.getAttribute('data-category') || 'all';
    for (const chip of chipGroup.querySelectorAll('.chip')) {
      chip.classList.toggle('active', chip === btn);
    }
    render();
  });

  document.getElementById('status-filter')?.addEventListener('change', event => {
    state.status = event.target.value || 'all';
    render();
  });

  document.getElementById('sort-select')?.addEventListener('change', event => {
    state.sort = event.target.value || 'default';
    render();
  });

  document.getElementById('google-login-btn')?.addEventListener('click', () => {
    const start = new URL(`${API_BASE}/api/auth/google/start`, location.origin);
    start.searchParams.set('returnTo', buildCleanReturnUrl().href);
    location.href = start.href;
  });

  document.getElementById('logout-btn')?.addEventListener('click', async () => {
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (state.session?.csrfToken) headers['X-CSRF-Token'] = state.session.csrfToken;
      await fetch(`${API_BASE}/api/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers,
        body: '{}',
      });
    } catch {}
    await loadSession();
    render();
    showToast('로그아웃되었습니다.', 'info');
  });
}

async function loadSession() {
  try {
    const res = await fetch(`${API_BASE}/api/session`, {
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.session = data;
    state.isAdmin = shouldShowDeleteButton(data);
  } catch {
    state.session = null;
    state.isAdmin = false;
  }
  updateAuthUi();
}

async function loadManifest() {
  const res = await fetch('/Experiments/manifest.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  state.manifest = await res.json();
}

async function deleteExperiment(item) {
  if (!state.isAdmin || state.deletingSlugs.has(item.slug)) return;
  const approved = await confirmDelete(item);
  if (!approved) return;

  state.deletingSlugs.add(item.slug);
  render();

  try {
    const headers = {};
    if (state.session?.csrfToken) headers['X-CSRF-Token'] = state.session.csrfToken;
    const res = await fetch(`${API_BASE}/api/experiments/${encodeURIComponent(item.slug)}`, {
      method: 'DELETE',
      credentials: 'include',
      cache: 'no-store',
      headers,
    });
    let data = {};
    try {
      data = await res.json();
    } catch {}

    if (res.status === 401 || res.status === 403) {
      await loadSession();
      showToast(data?.error?.message || '관리자 권한이 없거나 세션이 만료되었습니다.', 'error');
      return;
    }
    if (res.status === 404 && data?.error?.code === 'NOT_FOUND') {
      showToast('삭제 API가 아직 서버에 배포되지 않았습니다.', 'error');
      return;
    }
    if (!res.ok) {
      showToast(data?.error?.message || `게시물 삭제에 실패했습니다. (HTTP ${res.status})`, 'error');
      return;
    }

    if (data?.manifest && Array.isArray(data.manifest.items)) {
      state.manifest = data.manifest;
    } else if (state.manifest && Array.isArray(state.manifest.items)) {
      const nextItems = state.manifest.items.filter(entry => entry.slug !== item.slug);
      state.manifest = { ...state.manifest, items: nextItems, count: nextItems.length };
    }
    showToast(`"${item.title || item.slug}" 게시물을 삭제했습니다.`, 'success');
  } catch (err) {
    showToast(`게시물 삭제 중 오류가 발생했습니다. (${err?.message || 'NETWORK'})`, 'error');
  } finally {
    state.deletingSlugs.delete(item.slug);
    render();
  }
}

async function init() {
  bindEvents();
  const grid = document.getElementById('experiment-grid');
  const metaEl = document.getElementById('result-meta');
  const [manifestResult] = await Promise.allSettled([loadManifest(), loadSession()]);
  if (typeof location !== 'undefined') {
    const params = new URLSearchParams(location.search);
    const authStatus = params.get('auth');
    const authError = params.get('authError');
    if (authStatus === 'success') {
      showToast(state.isAdmin ? '관리자 계정으로 로그인되었습니다.' : 'Google 계정으로 로그인되었습니다.', 'success');
      clearAuthQueryParams();
    } else if (authError) {
      showToast(`로그인에 실패했습니다 (${authError}).`, 'error');
      clearAuthQueryParams();
    }
  }
  if (manifestResult.status === 'fulfilled') {
    render();
    return;
  }
  const err = manifestResult.reason;
  if (metaEl) metaEl.textContent = '매니페스트 로드 실패';
  if (grid) {
    grid.innerHTML = '';
    grid.appendChild(
      el('div', { class: 'empty-state' }, [
        el('p', { text: `manifest.json을 불러오지 못했습니다 (${err?.message || err}).` }),
        el('p', { text: 'npm run experiments:sync 실행 후 새로고침하세요.' }),
      ])
    );
  }
}

export {
  API_BASE,
  state,
  resolveApiBase,
  shouldShowDeleteButton,
  filterAndSort,
  renderCard,
  init,
};

if (typeof document !== 'undefined') {
  void init();
}
