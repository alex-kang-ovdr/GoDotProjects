const CATEGORY_LABELS = {
  report: '리포트',
  prototype: '프로토타입',
  demo: '데모',
  tool: '도구',
  experiment: '실험',
};

const state = {
  manifest: null,
  query: '',
  category: 'all',
  status: 'all',
  sort: 'default',
};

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

  bodyChildren.push(
    el('div', { class: 'exp-actions' }, [
      el('a', { class: 'btn-primary', href: item.url, text: '실험 열기 →' }),
      copyBtn,
    ])
  );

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
}

async function init() {
  bindEvents();
  const grid = document.getElementById('experiment-grid');
  const metaEl = document.getElementById('result-meta');
  try {
    const res = await fetch('/Experiments/manifest.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.manifest = await res.json();
    render();
  } catch (err) {
    if (metaEl) metaEl.textContent = '매니페스트 로드 실패';
    if (grid) {
      grid.innerHTML = '';
      grid.appendChild(
        el('div', { class: 'empty-state' }, [
          el('p', { text: `manifest.json을 불러오지 못했습니다 (${err.message}).` }),
          el('p', { text: 'npm run experiments:sync 실행 후 새로고침하세요.' }),
        ])
      );
    }
  }
}

void init();
