import {
  buildPowerShellCopyScript,
  buildSelectionCsv,
  buildSelectionManifest,
  triggerDownload,
} from './export.js';

const DOMAIN_LABELS = {
  all: '전체',
  player: '플레이어',
  equipment: '코스튬 · 장비',
  weapon: '무기 · 아바타',
  npc: 'NPC',
  monster: '몬스터 · 보스',
  akashic: '아카식',
  gui: 'UI · 일러스트',
  cutscene: '컷씬',
  camera: '카메라 · 씬',
  fx: '스킬 FX',
  shader: 'NPR 셰이더 · LUT',
};

const AVAILABILITY_LABELS = {
  'disk+assetlib': '디스크+AssetLib',
  disk_only: '디스크 보유',
  mixed: '일부 디스크 보유',
  assetlib_only: 'AssetLib 전용',
};

const PAGE_SIZE = 48;

const state = {
  summary: null,
  assetsIndex: null,
  filesByGroupIdx: new Map(),
  activeView: 'catalog',
  domain: 'all',
  character: 'all',
  availability: 'all',
  tier: 'all',
  assetType: 'all',
  sort: 'default',
  search: '',
  page: 1,
  selectedGroupIds: new Set(),
  expandedGroupIds: new Set(),
  exportTypes: new Set(['Model', 'Animation', 'Texture', 'Shader', 'GUI', 'Particle', 'Havok', 'StaticMesh', 'Camera', 'Scene']),
};

const els = {
  sourcePill: document.getElementById('source-pill'),
  honestyCallout: document.getElementById('honesty-callout'),
  viewTabs: document.getElementById('view-tabs'),
  kpiAssetlib: document.getElementById('kpi-assetlib'),
  kpiCataloged: document.getElementById('kpi-cataloged'),
  kpiGroups: document.getElementById('kpi-groups'),
  kpiOndisk: document.getElementById('kpi-ondisk'),
  kpiOndiskSub: document.getElementById('kpi-ondisk-sub'),
  kpiLibonly: document.getElementById('kpi-libonly'),
  kpiShaders: document.getElementById('kpi-shaders'),
  rosterStrip: document.getElementById('roster-strip'),
  domainChips: document.getElementById('domain-chips'),
  searchInput: document.getElementById('search-input'),
  availabilityFilter: document.getElementById('availability-filter'),
  tierFilter: document.getElementById('tier-filter'),
  typeFilter: document.getElementById('type-filter'),
  sortSelect: document.getElementById('sort-select'),
  resultsSummary: document.getElementById('results-summary'),
  selectVisible: document.getElementById('select-visible'),
  clearVisible: document.getElementById('clear-visible'),
  resetFilters: document.getElementById('reset-filters'),
  catalogGrid: document.getElementById('catalog-grid'),
  pagination: document.getElementById('pagination'),
  playersGrid: document.getElementById('players-grid'),
  sceneLineupBody: document.querySelector('#scene-lineup-table tbody'),
  previewsGallery: document.getElementById('previews-gallery'),
  shadersetsCount: document.getElementById('shadersets-count'),
  shadersetsBody: document.querySelector('#shadersets-table tbody'),
  cellEffectsCount: document.getElementById('cell-effects-count'),
  cellEffectsGrid: document.getElementById('cell-effects-grid'),
  wrappedEquations: document.getElementById('wrapped-equations'),
  incFilesBody: document.querySelector('#inc-files-table tbody'),
  shaderDepsBody: document.querySelector('#shader-deps-table tbody'),
  auditBody: document.querySelector('#audit-table tbody'),
  trayTotal: document.getElementById('tray-total'),
  trayDetail: document.getElementById('tray-detail'),
  trayClear: document.getElementById('tray-clear'),
  trayTypeChecks: document.getElementById('tray-type-checks'),
  btnExportJson: document.getElementById('btn-export-json'),
  btnExportCsv: document.getElementById('btn-export-csv'),
  btnExportPs1: document.getElementById('btn-export-ps1'),
  errorBanner: document.getElementById('error-banner'),
  lightbox: document.getElementById('lightbox'),
  lightboxImg: document.getElementById('lightbox-img'),
  lightboxTitle: document.getElementById('lightbox-title'),
  lightboxMeta: document.getElementById('lightbox-meta'),
  lightboxClose: document.getElementById('lightbox-close'),
};

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function fmtNum(n) {
  return Number(n || 0).toLocaleString('ko-KR');
}

function fmtBytes(bytes) {
  const b = Number(bytes || 0);
  if (b <= 0) return '0 B';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / 1024 / 1024).toFixed(2)} MB`;
  return `${(b / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function showError(msg) {
  els.errorBanner.hidden = false;
  els.errorBanner.textContent = msg;
}

function openLightbox(src, title, meta) {
  els.lightboxImg.src = src;
  els.lightboxImg.alt = title || '미리보기';
  els.lightboxTitle.textContent = title || '';
  els.lightboxMeta.textContent = meta || '';
  els.lightbox.hidden = false;
}

function closeLightbox() {
  els.lightbox.hidden = true;
  els.lightboxImg.removeAttribute('src');
}

function switchView(viewId) {
  const valid = ['catalog', 'players', 'shaders', 'audit', 'viewer'];
  if (!valid.includes(viewId)) viewId = 'catalog';
  state.activeView = viewId;
  for (const btn of els.viewTabs.querySelectorAll('.tab-btn')) {
    btn.classList.toggle('active', btn.dataset.view === viewId);
  }
  for (const id of valid) {
    const el = document.getElementById(`view-${id}`);
    if (el) {
      el.hidden = id !== viewId;
      el.classList.toggle('active', id === viewId);
    }
  }
  if (location.hash !== `#${viewId}`) {
    history.replaceState(null, '', `#${viewId}`);
  }
}

function renderKpis() {
  const s = state.summary.summary;
  const npr = state.summary.nprShaders;
  els.sourcePill.textContent = s.sourceRoot;
  els.kpiAssetlib.textContent = fmtNum(s.assetlibTotalEntries);
  els.kpiCataloged.textContent = fmtNum(s.totalCatalogedFiles);
  els.kpiGroups.textContent = `${fmtNum(s.totalGroups)}개 그룹`;
  els.kpiOndisk.textContent = fmtNum(s.onDiskAssetCount);
  els.kpiOndiskSub.textContent = `전체 디스크 ${fmtNum(s.totalDiskFiles)}개 · ${fmtBytes(s.totalDiskBytes)}`;
  els.kpiLibonly.textContent = fmtNum(s.assetlibOnlyCount);
  els.kpiShaders.textContent = `${npr.cellShadingEffects.length} / ${npr.shaderSets.length}`;
  if (els.honestyCallout) {
    const emptyFolders = (state.summary.diskAudit || [])
      .filter(a => a.status === 'empty_on_disk' && ['Character', 'Item', 'Fiction', 'CutScene', 'World'].includes(a.folder))
      .map(a => `<code>${esc(a.folder)}/</code>`);
    const vforgeDisk = fmtNum(s.vforgeThumbnailDiskCount || 0);
    const vforgeGroups = fmtNum(s.vforgeThumbnailGroupsAttached || 0);
    const emptyText = emptyFolders.length > 0
      ? `반면 ${emptyFolders.join(', ')} 폴더는 현재 디스크상 <strong>빈 디렉터리(0개 파일)</strong>이므로 해당 항목은 <code>AssetLib 전용</code>으로 표시됩니다.`
      : '모든 주요 캐릭터·아이템 폴더가 디스크에 동기화되었습니다.';
    els.honestyCallout.innerHTML =
      `<strong>보유 상태 투명 고지:</strong> 현재 로컬 디스크(${fmtNum(s.totalDiskFiles)}개 · ${fmtBytes(s.totalDiskBytes)})에는 ` +
      `<strong>NPR Toon 셰이더 · Toon LUT · GUI DDS 아틀라스 · 카메라 · 씬 라인업</strong>과 ` +
      `<code>AssetMgmt_data/thumbnails/</code> 내 vForge 해시 매칭 썸네일 <strong>${vforgeDisk}장</strong>(카탈로그 <strong>${vforgeGroups}개 그룹</strong> 연결)이 실물로 존재합니다. ` +
      `${emptyText} 동기화 완료 후 재스캔 또는 수집 스크립트(<code>.ps1</code>)로 즉시 추출할 수 있습니다.`;
  }
}

function renderRosterStrip() {
  const html = state.summary.characters.map(c => {
    const active = state.character === c.id ? 'active' : '';
    const imgHtml = c.portrait
      ? `<img src="${esc(c.portrait)}" alt="${esc(c.nameKo)}" loading="lazy" />`
      : '';
    return `
      <button type="button" class="roster-card ${active}" data-char="${esc(c.id)}" style="--char-accent:${esc(c.accent)}" aria-pressed="${state.character === c.id}">
        <div class="roster-thumb">${imgHtml}</div>
        <div class="roster-meta">
          <div class="roster-code">${esc(c.id)} · ${esc(c.weaponCode)}</div>
          <div class="roster-name">${esc(c.nameKo)}</div>
          <div class="roster-stat">코스튬 ${c.stats.equipmentSets} · 총 ${fmtNum(c.stats.totalFiles)}건</div>
        </div>
      </button>
    `;
  }).join('');
  els.rosterStrip.innerHTML = html;
}

function renderDomainChips() {
  const gc = state.summary.summary.groupCountsByDomain;
  const order = ['all', 'shader', 'gui', 'player', 'equipment', 'weapon', 'npc', 'monster', 'akashic', 'cutscene', 'camera', 'fx'];
  els.domainChips.innerHTML = order.map(key => {
    const count = key === 'all' ? state.summary.summary.totalGroups : (gc[key] || 0);
    const active = state.domain === key ? 'active' : '';
    return `
      <button type="button" class="chip ${active}" data-domain="${esc(key)}">
        <span>${esc(DOMAIN_LABELS[key] || key)}</span>
        <span class="chip-count">${fmtNum(count)}</span>
      </button>
    `;
  }).join('');
}

function populateSelectFilters() {
  const tiers = [...new Set(state.summary.groups.map(g => g.tier))].sort((a, b) => a.localeCompare(b));
  els.tierFilter.innerHTML = '<option value="all">티어/분류: 전체</option>' +
    tiers.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('');

  const types = Object.keys(state.summary.summary.assetTypeCounts).sort((a, b) => a.localeCompare(b));
  els.typeFilter.innerHTML = '<option value="all">파일 타입: 전체</option>' +
    types.map(t => `<option value="${esc(t)}">${esc(t)} (${fmtNum(state.summary.summary.assetTypeCounts[t])})</option>`).join('');
}

function getFilteredGroups() {
  const q = state.search.trim().toLowerCase();
  const list = state.summary.groups.filter(g => {
    if (state.domain !== 'all' && g.domain !== state.domain) return false;
    if (state.character !== 'all' && g.character !== state.character) return false;
    if (state.availability === 'ondisk' && g.onDiskCount === 0) return false;
    if (state.availability === 'assetlib_only' && g.availability !== 'assetlib_only') return false;
    if (state.tier !== 'all' && g.tier !== state.tier) return false;
    if (state.assetType !== 'all' && !g.types[state.assetType]) return false;
    if (q) {
      const hay = `${g.name} ${g.id} ${g.character} ${g.tier} ${g.domain} ${g.shaders.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (state.sort === 'count_desc') {
    list.sort((a, b) => b.totalCount - a.totalCount || a.name.localeCompare(b.name));
  } else if (state.sort === 'bytes_desc') {
    list.sort((a, b) => b.diskBytes - a.diskBytes || b.onDiskCount - a.onDiskCount || a.name.localeCompare(b.name));
  } else if (state.sort === 'name_asc') {
    list.sort((a, b) => a.name.localeCompare(b.name));
  } else {
    // Default: real on-disk groups first, then shader/gui/player/equipment/weapon/npc/monster
    const domainRank = { shader: 0, player: 1, gui: 2, camera: 3, equipment: 4, weapon: 5, npc: 6, monster: 7, akashic: 8, cutscene: 9, fx: 10 };
    list.sort((a, b) => {
      const ad = a.onDiskCount > 0 ? 0 : 1;
      const bd = b.onDiskCount > 0 ? 0 : 1;
      if (ad !== bd) return ad - bd;
      const ar = domainRank[a.domain] ?? 99;
      const br = domainRank[b.domain] ?? 99;
      if (ar !== br) return ar - br;
      return b.totalCount - a.totalCount || a.name.localeCompare(b.name);
    });
  }
  return list;
}

function renderGroupFilesHtml(groupIdx) {
  if (!state.assetsIndex) {
    return '<p class="section-note" style="margin:6px 0 0">상세 파일 인덱스(assets-index.json) 로딩 중...</p>';
  }
  const rows = state.filesByGroupIdx.get(groupIdx) || [];
  if (!rows.length) {
    return '<p class="section-note" style="margin:6px 0 0">표시할 파일이 없습니다.</p>';
  }
  const cap = 120;
  const shown = rows.slice(0, cap).map(r => {
    const [, filePath, type, avail, bytes] = r;
    const isDisk = avail !== 'assetlib_only';
    const metaText = isDisk ? `${type} · ${fmtBytes(bytes)}` : `${type} · index`;
    return `
      <li class="group-file-item">
        <span class="group-file-path" title="${esc(filePath)}">${esc(filePath)}</span>
        <span class="group-file-meta ${isDisk ? 'ondisk' : ''}">${esc(metaText)}</span>
      </li>
    `;
  }).join('');
  const extra = rows.length > cap ? `<li class="group-file-item"><span class="group-file-path">... 외 ${fmtNum(rows.length - cap)}개 파일 (내보내기에 전체 포함)</span></li>` : '';
  return `<ul class="group-files-list">${shown}${extra}</ul>`;
}

function renderCatalogGrid() {
  const filtered = getFilteredGroups();
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (state.page > totalPages) state.page = totalPages;
  const start = (state.page - 1) * PAGE_SIZE;
  const slice = filtered.slice(start, start + PAGE_SIZE);
  const totalFiles = filtered.reduce((s, g) => s + g.totalCount, 0);
  const totalOnDisk = filtered.reduce((s, g) => s + g.onDiskCount, 0);

  els.resultsSummary.textContent = `검색 결과 ${fmtNum(filtered.length)}개 그룹 · ${fmtNum(totalFiles)}개 파일 (디스크 보유 ${fmtNum(totalOnDisk)}개)`;

  if (!slice.length) {
    els.catalogGrid.innerHTML = '<div class="empty-state">조건에 일치하는 캐릭터 에셋 그룹이 없습니다. 필터를 완화하거나 초기화해 보세요.</div>';
    els.pagination.innerHTML = '';
    return;
  }

  els.catalogGrid.innerHTML = slice.map(g => {
    const checked = state.selectedGroupIds.has(g.id);
    const expanded = state.expandedGroupIds.has(g.id);
    const availClass = g.availability === 'assetlib_only' ? 'assetlib' : (g.availability === 'mixed' ? 'mixed' : 'disk');
    const typeBadges = Object.entries(g.types)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([t, cnt]) => `<span class="badge domain">${esc(t)} ${cnt}</span>`)
      .join('');
    const shaderBadge = g.shaders.length
      ? `<span class="badge shader" title="${esc(g.shaders.join(', '))}">${esc(g.shaders[0])}${g.shaders.length > 1 ? ` +${g.shaders.length - 1}` : ''}</span>`
      : '';
    const previewBtn = g.preview
      ? `<button type="button" class="group-preview-btn" data-zoom-src="${esc(g.preview)}" data-zoom-title="${esc(g.name)}" data-zoom-meta="${esc(g.id)}" title="미리보기 확대">
           <img src="${esc(g.preview)}" alt="${esc(g.name)}" loading="lazy" />
         </button>`
      : '';
    return `
      <article class="group-card ${checked ? 'selected' : ''}" data-group-id="${esc(g.id)}">
        <div class="group-head">
          <div class="group-title-wrap">
            <input type="checkbox" class="group-check" data-select-group="${esc(g.id)}" ${checked ? 'checked' : ''} aria-label="${esc(g.name)} 선택" />
            <div style="min-width:0">
              <div class="group-name">${esc(g.name)}</div>
              <div class="group-id">${esc(g.id)}</div>
            </div>
          </div>
          ${previewBtn}
        </div>
        <div class="badge-row">
          <span class="badge ${availClass}">${esc(AVAILABILITY_LABELS[g.availability] || g.availability)}</span>
          <span class="badge domain">${esc(DOMAIN_LABELS[g.domain] || g.domain)}</span>
          <span class="badge domain">${esc(g.character)}</span>
          <span class="badge domain">${esc(g.tier)}</span>
          ${shaderBadge}
        </div>
        <div class="group-stats">
          <span>총 ${fmtNum(g.totalCount)}개</span>
          <span>디스크 ${fmtNum(g.onDiskCount)}개</span>
          <span>${g.diskBytes > 0 ? fmtBytes(g.diskBytes) : '0 B (인덱스)'}</span>
        </div>
        <div class="badge-row">${typeBadges}</div>
        <details class="group-details" data-expand-group="${esc(g.id)}" data-group-idx="${g.idx}" ${expanded ? 'open' : ''}>
          <summary>파일 목록 ${expanded ? '접기 ▲' : `보기 (${fmtNum(g.totalCount)}) ▼`}</summary>
          <div class="group-files-container">${expanded ? renderGroupFilesHtml(g.idx) : ''}</div>
        </details>
      </article>
    `;
  }).join('');

  // Render pagination
  if (totalPages <= 1) {
    els.pagination.innerHTML = '';
    return;
  }
  const btns = [];
  btns.push(`<button type="button" class="page-btn" data-page="${state.page - 1}" ${state.page <= 1 ? 'disabled' : ''}>이전</button>`);
  const rangeStart = Math.max(1, state.page - 2);
  const rangeEnd = Math.min(totalPages, rangeStart + 4);
  if (rangeStart > 1) {
    btns.push(`<button type="button" class="page-btn" data-page="1">1</button>`);
    if (rangeStart > 2) btns.push('<span class="section-note">…</span>');
  }
  for (let p = rangeStart; p <= rangeEnd; p++) {
    btns.push(`<button type="button" class="page-btn ${p === state.page ? 'active' : ''}" data-page="${p}">${p}</button>`);
  }
  if (rangeEnd < totalPages) {
    if (rangeEnd < totalPages - 1) btns.push('<span class="section-note">…</span>');
    btns.push(`<button type="button" class="page-btn" data-page="${totalPages}">${totalPages}</button>`);
  }
  btns.push(`<button type="button" class="page-btn" data-page="${state.page + 1}" ${state.page >= totalPages ? 'disabled' : ''}>다음</button>`);
  els.pagination.innerHTML = btns.join('');
}

function renderPlayersView() {
  els.playersGrid.innerHTML = state.summary.characters.map(c => {
    const imgHtml = c.portrait
      ? `<img src="${esc(c.portrait)}" alt="${esc(c.nameKo)}" loading="lazy" />`
      : '';
    return `
      <article class="player-detail-card" style="--char-accent:${esc(c.accent)}">
        <div class="player-portrait" data-zoom-src="${esc(c.portrait || '')}" data-zoom-title="${esc(`${c.id} · ${c.nameKo}`)}" data-zoom-meta="${esc(c.nameEn)}">
          ${imgHtml}
        </div>
        <div class="player-body">
          <div>
            <span class="badge domain" style="color:${esc(c.accent)};margin-bottom:4px">${esc(c.id)} · ${esc(c.role)}</span>
            <h3>${esc(c.nameKo)}</h3>
            <div class="player-sub">${esc(c.nameEn)} · 무기: ${esc(c.weaponKo)} (<code>${esc(c.weaponCode)}</code>)</div>
          </div>
          <div class="mini-stats">
            <div class="mini-stat"><span>플레이어 베이스</span><strong>${fmtNum(c.stats.playerFiles)}개</strong></div>
            <div class="mini-stat"><span>코스튬 세트</span><strong>${fmtNum(c.stats.equipmentSets)}세트 (${fmtNum(c.stats.equipmentFiles)})</strong></div>
            <div class="mini-stat"><span>Normal / Prem / Spec</span><strong>${c.stats.equipmentByTier.Normal} / ${c.stats.equipmentByTier.Premium} / ${c.stats.equipmentByTier.Special}</strong></div>
            <div class="mini-stat"><span>무기 그룹 / 스킬 FX</span><strong>${c.stats.weaponGroups}그룹 / ${fmtNum(c.stats.fxFiles)}개</strong></div>
          </div>
          <p class="player-notes">${esc(c.notes)}</p>
          <div class="results-actions">
            <button type="button" class="btn small" data-jump-char="${esc(c.id)}">일람표에서 보기</button>
          </div>
        </div>
      </article>
    `;
  }).join('');

  els.sceneLineupBody.innerHTML = state.summary.sceneLineup.models.map(m => `
    <tr>
      <td><code>${esc(m.shapeName)}</code></td>
      <td><code>${esc(m.modelFile)}</code></td>
      <td><span class="badge ${m.customMaterialSetName === 'default' ? 'domain' : 'shader'}">${esc(m.customMaterialSetName)}</span></td>
    </tr>
  `).join('');
}

function renderColorSwatch(colorObj) {
  if (!colorObj) return '<span class="section-note">-</span>';
  return `<span class="swatch"><span class="swatch-chip" style="background:${esc(colorObj.hex)}"></span><span>${esc(colorObj.hex)} (a=${colorObj.alpha})</span></span>`;
}

function renderShadersView() {
  const npr = state.summary.nprShaders;

  els.previewsGallery.innerHTML = state.summary.guiPreviews.map(p => `
    <article class="gallery-card">
      <button type="button" class="gallery-img-btn" data-zoom-src="${esc(p.previewPath)}" data-zoom-title="${esc(p.label)}" data-zoom-meta="${esc(`${p.sourcePath} · ${p.sourceFormat} ${p.sourceWidth}×${p.sourceHeight} (${fmtBytes(p.sourceBytes)})`)}">
        <img src="${esc(p.previewPath)}" alt="${esc(p.label)}" loading="lazy" />
      </button>
      <div class="gallery-meta">
        <strong>${esc(p.label)}</strong>
        <small>${esc(p.sourcePath)}</small>
        <small>${esc(p.sourceFormat)} ${p.sourceWidth}×${p.sourceHeight} → ${p.previewWidth}×${p.previewHeight}</small>
      </div>
    </article>
  `).join('');

  els.shadersetsCount.textContent = fmtNum(npr.shaderSets.length);
  els.shadersetsBody.innerHTML = npr.shaderSets.map(s => {
    const texParts = [];
    if (s.toonTexture) texParts.push(`Toon: ${s.toonTexture}`);
    if (s.shadowMaskMap) texParts.push(`Mask: ${s.shadowMaskMap}`);
    if (s.glowMask) texParts.push(`GlowMask: ${s.glowMask}`);
    if (s.baseTexture) texParts.push(`Base: ${s.baseTexture}`);
    if (s.soulFlowSpeed) texParts.push(`Flow: ${s.soulFlowSpeed}`);
    if (s.uvSpeed) texParts.push(`UV: ${s.uvSpeed}`);
    return `
      <tr>
        <td><strong>${esc(s.materialName)}</strong></td>
        <td><code>${esc(s.effectLibrary)}</code><br /><span class="badge shader" style="margin-top:3px">${esc(s.effectName)}</span></td>
        <td>${s.inflate != null ? esc(s.inflate) : '-'}</td>
        <td>${renderColorSwatch(s.shadowColor)}</td>
        <td>${s.glowColor ? `${renderColorSwatch(s.glowColor)}<br /><small>power=${esc(s.glowPower)}</small>` : '-'}</td>
        <td style="font-size:0.74rem;color:var(--text-muted)">${texParts.length ? texParts.map(t => `<div><code>${esc(t)}</code></div>`).join('') : '-'}</td>
      </tr>
    `;
  }).join('');

  els.cellEffectsCount.textContent = fmtNum(npr.cellShadingEffects.length);
  els.cellEffectsGrid.innerHTML = npr.cellShadingEffects.map(fx => {
    const techText = fx.techniques.map(t => `${t.name} [${t.passes.join(', ')}]`).join(' · ');
    const paramsHtml = fx.params.slice(0, 6).map(p =>
      `<li><strong>${esc(p.name)}</strong> (${esc(p.type || 'param')})${p.description ? ` — ${esc(p.description)}` : ''}${p.defaultValue ? ` <code>${esc(p.defaultValue)}</code>` : ''}</li>`
    ).join('');
    return `
      <article class="effect-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
          <h4>${esc(fx.name)}</h4>
          ${fx.hasOutlinePass ? '<span class="badge disk">Outline Pass</span>' : '<span class="badge domain">Surface</span>'}
        </div>
        <div class="section-note" style="font-size:0.74rem">${esc(techText || 'Technique 정보 없음')}</div>
        <ul class="effect-params">${paramsHtml || '<li>등록된 PARAMCOMMENT 없음</li>'}</ul>
      </article>
    `;
  }).join('');

  els.wrappedEquations.innerHTML = npr.wrappedEquations.map(eq => `
    <div class="eq-card">
      <small>${esc(eq.name)}</small>
      <code>${esc(eq.expr)}</code>
    </div>
  `).join('');

  els.incFilesBody.innerHTML = npr.incFiles.map(f => `
    <tr>
      <td><strong>${esc(f.name)}</strong></td>
      <td><code>${esc(f.path)}</code></td>
      <td>${fmtBytes(f.bytes)}</td>
      <td>${esc(f.description)}</td>
    </tr>
  `).join('');

  els.shaderDepsBody.innerHTML = npr.shaderDependencies.map(d => `
    <tr>
      <td><code>${esc(d.path)}</code></td>
      <td><strong>${fmtNum(d.count)}</strong></td>
    </tr>
  `).join('');
}

function renderAuditView() {
  const statusMap = {
    full_or_active: { label: '디스크 활성', cls: 'disk' },
    partial: { label: '부분 보유', cls: 'mixed' },
    empty_on_disk: { label: '디스크 비어 있음', cls: 'assetlib' },
    disk_only: { label: '디스크 전용', cls: 'shader' },
  };
  els.auditBody.innerHTML = state.summary.diskAudit.map(row => {
    const st = statusMap[row.status] || { label: row.status, cls: 'domain' };
    return `
      <tr>
        <td><code>${esc(row.folder)}</code></td>
        <td>${fmtNum(row.assetlibCount)}</td>
        <td><strong>${fmtNum(row.onDiskCount)}</strong></td>
        <td>${row.onDiskBytes > 0 ? fmtBytes(row.onDiskBytes) : '-'}</td>
        <td><span class="badge ${st.cls}">${esc(st.label)}</span></td>
      </tr>
    `;
  }).join('');
}

function getSelectedMatchingFiles() {
  const selectedGroups = state.summary.groups.filter(g => state.selectedGroupIds.has(g.id));
  const selectedIdxMap = new Map(selectedGroups.map(g => [g.idx, g]));
  const matchingFiles = [];

  if (state.assetsIndex) {
    for (const [groupIdx, relPath, type, avail, bytes, shaders] of state.assetsIndex.rows) {
      const g = selectedIdxMap.get(groupIdx);
      if (!g) continue;
      if (!state.exportTypes.has(type)) continue;
      matchingFiles.push({
        groupId: g.id,
        domain: g.domain,
        character: g.character,
        tier: g.tier,
        groupName: g.name,
        path: relPath,
        assetType: type,
        availability: avail,
        diskBytes: bytes,
        shaders,
      });
    }
  }
  return { selectedGroups, matchingFiles };
}

function renderTray() {
  const { selectedGroups, matchingFiles } = getSelectedMatchingFiles();
  const hasSelection = selectedGroups.length > 0;
  let onDiskCount = 0;
  let libOnlyCount = 0;
  let totalBytes = 0;

  if (state.assetsIndex) {
    for (const f of matchingFiles) {
      if (f.availability === 'assetlib_only') libOnlyCount++;
      else {
        onDiskCount++;
        totalBytes += f.diskBytes;
      }
    }
    els.trayTotal.textContent = `선택된 그룹 ${fmtNum(selectedGroups.length)}개 · 파일 ${fmtNum(matchingFiles.length)}개`;
    els.trayDetail.textContent = hasSelection
      ? `실제 디스크 보유 ${fmtNum(onDiskCount)}개 (${fmtBytes(totalBytes)}) · AssetLib 전용 ${fmtNum(libOnlyCount)}개`
      : "카드를 체크하거나 '현재 필터 전체 선택'으로 수집 대상을 고르세요.";
  } else {
    els.trayTotal.textContent = `선택된 그룹 ${fmtNum(selectedGroups.length)}개`;
    els.trayDetail.textContent = '파일 인덱스 로딩 중...';
  }

  const ready = hasSelection && Boolean(state.assetsIndex) && matchingFiles.length > 0;
  els.trayClear.disabled = !hasSelection;
  els.btnExportJson.disabled = !ready;
  els.btnExportCsv.disabled = !ready;
  els.btnExportPs1.disabled = !ready;
}

function bindEvents() {
  els.viewTabs.addEventListener('click', e => {
    const btn = e.target.closest('[data-view]');
    if (!btn) return;
    switchView(btn.dataset.view);
  });

  els.rosterStrip.addEventListener('click', e => {
    const card = e.target.closest('[data-char]');
    if (!card) return;
    const id = card.dataset.char;
    state.character = state.character === id ? 'all' : id;
    state.page = 1;
    renderRosterStrip();
    renderCatalogGrid();
  });

  els.domainChips.addEventListener('click', e => {
    const chip = e.target.closest('[data-domain]');
    if (!chip) return;
    state.domain = chip.dataset.domain;
    state.page = 1;
    renderDomainChips();
    renderCatalogGrid();
  });

  els.searchInput.addEventListener('input', () => {
    state.search = els.searchInput.value;
    state.page = 1;
    renderCatalogGrid();
  });

  els.availabilityFilter.addEventListener('change', () => {
    state.availability = els.availabilityFilter.value;
    state.page = 1;
    renderCatalogGrid();
  });

  els.tierFilter.addEventListener('change', () => {
    state.tier = els.tierFilter.value;
    state.page = 1;
    renderCatalogGrid();
  });

  els.typeFilter.addEventListener('change', () => {
    state.assetType = els.typeFilter.value;
    state.page = 1;
    renderCatalogGrid();
  });

  els.sortSelect.addEventListener('change', () => {
    state.sort = els.sortSelect.value;
    state.page = 1;
    renderCatalogGrid();
  });

  els.selectVisible.addEventListener('click', () => {
    for (const g of getFilteredGroups()) state.selectedGroupIds.add(g.id);
    renderCatalogGrid();
    renderTray();
  });

  els.clearVisible.addEventListener('click', () => {
    for (const g of getFilteredGroups()) state.selectedGroupIds.delete(g.id);
    renderCatalogGrid();
    renderTray();
  });

  els.resetFilters.addEventListener('click', () => {
    state.domain = 'all';
    state.character = 'all';
    state.availability = 'all';
    state.tier = 'all';
    state.assetType = 'all';
    state.sort = 'default';
    state.search = '';
    state.page = 1;
    els.searchInput.value = '';
    els.availabilityFilter.value = 'all';
    els.tierFilter.value = 'all';
    els.typeFilter.value = 'all';
    els.sortSelect.value = 'default';
    renderRosterStrip();
    renderDomainChips();
    renderCatalogGrid();
  });

  els.catalogGrid.addEventListener('change', e => {
    const chk = e.target.closest('[data-select-group]');
    if (!chk) return;
    const id = chk.dataset.selectGroup;
    if (chk.checked) state.selectedGroupIds.add(id);
    else state.selectedGroupIds.delete(id);
    const card = chk.closest('.group-card');
    if (card) card.classList.toggle('selected', chk.checked);
    renderTray();
  });

  els.catalogGrid.addEventListener('toggle', e => {
    const details = e.target.closest('[data-expand-group]');
    if (!details) return;
    const id = details.dataset.expandGroup;
    const idx = Number(details.dataset.groupIdx);
    const summaryEl = details.querySelector('summary');
    const container = details.querySelector('.group-files-container');
    if (details.open) {
      state.expandedGroupIds.add(id);
      if (container) container.innerHTML = renderGroupFilesHtml(idx);
      if (summaryEl) summaryEl.textContent = '파일 목록 접기 ▲';
    } else {
      state.expandedGroupIds.delete(id);
      const grp = state.summary.groups[idx];
      if (summaryEl && grp) summaryEl.textContent = `파일 목록 보기 (${fmtNum(grp.totalCount)}) ▼`;
    }
  }, true);

  els.pagination.addEventListener('click', e => {
    const btn = e.target.closest('[data-page]');
    if (!btn || btn.disabled) return;
    state.page = Number(btn.dataset.page);
    renderCatalogGrid();
    window.scrollTo({ top: document.getElementById('view-catalog').offsetTop - 70, behavior: 'smooth' });
  });

  document.body.addEventListener('click', e => {
    const zoom = e.target.closest('[data-zoom-src]');
    if (zoom && zoom.dataset.zoomSrc) {
      openLightbox(zoom.dataset.zoomSrc, zoom.dataset.zoomTitle, zoom.dataset.zoomMeta);
      return;
    }
    const jump = e.target.closest('[data-jump-char]');
    if (jump) {
      state.character = jump.dataset.jumpChar;
      state.domain = 'all';
      state.page = 1;
      switchView('catalog');
      renderRosterStrip();
      renderDomainChips();
      renderCatalogGrid();
    }
  });

  els.lightbox.addEventListener('click', e => {
    if (e.target.dataset.close === '1' || e.target === els.lightboxClose) closeLightbox();
  });

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !els.lightbox.hidden) closeLightbox();
  });

  els.trayClear.addEventListener('click', () => {
    state.selectedGroupIds.clear();
    renderCatalogGrid();
    renderTray();
  });

  els.trayTypeChecks.addEventListener('change', e => {
    const chk = e.target.closest('input[type="checkbox"]');
    if (!chk) return;
    if (chk.checked) state.exportTypes.add(chk.value);
    else state.exportTypes.delete(chk.value);
    renderTray();
  });

  els.btnExportJson.addEventListener('click', () => {
    const { selectedGroups, matchingFiles } = getSelectedMatchingFiles();
    const manifest = buildSelectionManifest(selectedGroups, matchingFiles, {
      sourceRoot: state.summary.summary.sourceRoot,
      categories: [...state.exportTypes],
    });
    triggerDownload(
      'soulworker-character-selection.json',
      JSON.stringify(manifest, null, 2) + '\n',
      'application/json;charset=utf-8'
    );
  });

  els.btnExportCsv.addEventListener('click', () => {
    const { matchingFiles } = getSelectedMatchingFiles();
    const csv = buildSelectionCsv(matchingFiles);
    triggerDownload('soulworker-character-assets.csv', csv, 'text/csv;charset=utf-8');
  });

  els.btnExportPs1.addEventListener('click', () => {
    const { matchingFiles } = getSelectedMatchingFiles();
    const ps1 = buildPowerShellCopyScript(matchingFiles, state.summary.summary.sourceRoot);
    triggerDownload('collect-soulworker-assets.ps1', '\uFEFF' + ps1, 'text/plain;charset=utf-8');
  });
}

async function renderViewerPortingReport() {
  const tbody = document.querySelector('#porting-checklist-table tbody');
  const note = document.getElementById('porting-summary-note');
  const sdkBox = document.getElementById('vision-sdk-tools');
  if (!tbody) return;
  try {
    const res = await fetch('data/porting-report.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const report = await res.json();
    const s = report.summary || {};
    if (note) {
      const sdkPart = s.visionSdkModelsTotal ? ` + Vision SDK ${s.visionSdkModelsOk}/${s.visionSdkModelsTotal}` : '';
      const skinPart = s.skinnedModelsOk ? ` (스키닝 ${s.skinnedModelsOk})` : '';
      const tlPart = s.fxTimelinesCount ? ` · 스킬 FX ${s.fxTimelinesCount}종(${s.fxTimelineAnimationsCount}애니)` : '';
      note.textContent = `모델 ${s.portedModelsOk}/${s.portedModelsTotal}${skinPart}${sdkPart} · 애니 ${s.portedAnimsOk}/${s.portedAnimsTotal} (${s.portedAnimClips}클립) · 텍스처 ${s.decodedTexturesCount} · FX ${s.fxPresetsCount}프리셋/${s.fxLayersCount}레이어${tlPart} · 셰이더 ${s.materialPresetsCount} · 컷씬 ${s.cutsceneCount}`;
    }
    const badgeMap = {
      pass: { label: 'PASS', cls: 'disk' },
      pending: { label: '설치 대기', cls: 'mixed' },
      warn: { label: 'WARN', cls: 'assetlib' },
      fail: { label: 'FAIL', cls: 'assetlib' },
    };
    tbody.innerHTML = (report.checklist || []).map(item => {
      const b = badgeMap[item.status] || { label: item.status, cls: 'domain' };
      return `
        <tr>
          <td><strong>${esc(item.label)}</strong></td>
          <td><span class="badge ${b.cls}">${esc(b.label)}</span></td>
          <td>${esc(item.detail)}</td>
        </tr>
      `;
    }).join('');
    if (sdkBox && report.havokProbe) {
      const hp = report.havokProbe;
      const visionTools = Object.entries(hp.preferredTools || {});
      const hatTools = hp.hatTools || [];
      if (visionTools.length || hatTools.length) {
        const items = [
          ...visionTools.map(([name, p]) => `<li><span class="badge disk">Vision 2014.2</span> <strong>${esc(name)}</strong> <code>${esc(p)}</code></li>`),
          ...hatTools.map(p => `<li><span class="badge shader">HAT 2015.1</span> <code>${esc(p)}</code></li>`),
        ].join('');
        sdkBox.innerHTML = `<h4>탐지된 네이티브 SDK 도구 (${visionTools.length + hatTools.length}종)</h4><ul class="effect-params">${items}</ul>`;
        sdkBox.hidden = false;
      }
    }
  } catch (err) {
    if (note) note.textContent = `리포트 로드 실패: ${err.message}`;
  }
}

async function renderViewerParityReport() {
  const tbody = document.querySelector('#parity-metrics-table tbody');
  const note = document.getElementById('parity-summary-note');
  const notesList = document.getElementById('parity-notes-list');
  if (!tbody) return;
  try {
    const res = await fetch('data/parity-report.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const report = await res.json();
    const b = report.beforeMetrics || {};
    const a = report.metrics || {};
    if (note && a.magicBallParity && a.characterParity) {
      note.textContent = `배경 Δ ${a.characterParity.bgDeltaRgb} · 캐릭터 IoU ${a.characterParity.silhouetteIoU} / 휘도 Δ ${a.characterParity.lumaDelta} / RGB Δ ${a.characterParity.rgbDelta} · MagicBall IoU ${a.magicBallParity.silhouetteIoU}`;
    }
    const rows = [];
    if (a.characterParity) {
      const cb = b.characterParity || {};
      const ca = a.characterParity;
      rows.push(['Character 배경 RGB Δ', cb.bgDeltaRgb ?? '-', ca.bgDeltaRgb, `Vision ${ca.visionBg?.join(',')} vs Godot ${ca.godotBg?.join(',')}`]);
      rows.push(['Character 실루엣 IoU', cb.silhouetteIoU ?? '-', ca.silhouetteIoU, '3/4 전신 정합 (502×376 · FOV 45°)']);
      rows.push(['Character 높이 비율', cb.heightRatio ?? '-', ca.heightRatio, '목표 1.000 (dist 3.35m / target_y 0.82m)']);
      rows.push(['Character Vision 휘도 (Luma)', cb.visionFgLuma ?? '-', ca.visionFgLuma, '무조명 실루엣 → Fullbright=FALSE + light0/1']);
      rows.push(['Character 휘도 Δ (Luma)', cb.lumaDelta ?? '-', ca.lumaDelta, `Vision ${ca.visionFgLuma} vs Godot ${ca.godotFgLuma}`]);
      rows.push(['Character 평균 RGB Δ', cb.rgbDelta ?? '-', ca.rgbDelta, `Vision (${ca.visionFgRgb?.join(',')}) vs Godot (${ca.godotFgRgb?.join(',')})`]);
      rows.push(['Character 채도 (Saturation)', `${cb.visionSat ?? '-'} / ${cb.godotSat ?? '-'}`, `${ca.visionSat} / ${ca.godotSat}`, 'ambient_floor 0.68 · vision_gamma 0.82']);
      rows.push(['Character 암부 비율 (Dark)', `${cb.visionDarkRatio ?? '-'} / ${cb.godotDarkRatio ?? '-'}`, `${ca.visionDarkRatio} / ${ca.godotDarkRatio}`, '머리카락·부츠·음영 분포 일치']);
    }
    if (a.magicBallParity) {
      const mb = b.magicBallParity || {};
      const ma = a.magicBallParity;
      rows.push(['MagicBall 실루엣 IoU', mb.silhouetteIoU ?? '-', ma.silhouetteIoU, 'mv_savescreenshot 502×376 · ball-dist 1.70m']);
      rows.push(['MagicBall 배경 RGB Δ', mb.bgDeltaRgb ?? '-', ma.bgDeltaRgb, `rgb(${ma.godotBg?.join(',')})`]);
      rows.push(['MagicBall 휘도 Δ (Luma)', mb.lumaDelta ?? '-', ma.lumaDelta, `Vision ${ma.visionFgLuma} vs Godot ${ma.godotFgLuma}`]);
      rows.push(['MagicBall 평균 RGB Δ', mb.rgbDelta ?? '-', ma.rgbDelta, `Vision (${ma.visionFgRgb?.join(',')}) vs Godot (${ma.godotFgRgb?.join(',')})`]);
      rows.push(['MagicBall 채도 (Saturation)', `${mb.visionSat ?? '-'} / ${mb.godotSat ?? '-'}`, `${ma.visionSat} / ${ma.godotSat}`, 'DXT3 blubber.dds 풀브라이트 보정']);
    }
    tbody.innerHTML = rows.map(([k, bef, aft, memo]) => `
      <tr>
        <td><strong>${esc(k)}</strong></td>
        <td>${esc(String(bef))}</td>
        <td><span class="badge disk">${esc(String(aft))}</span></td>
        <td>${esc(memo)}</td>
      </tr>
    `).join('');
    if (notesList && Array.isArray(report.calibrationNotes)) {
      notesList.innerHTML = report.calibrationNotes.map(n => `<li>${esc(n)}</li>`).join('');
    }
  } catch (err) {
    if (note) note.textContent = `비교 리포트 로드 실패: ${err.message}`;
  }
}

async function init() {
  bindEvents();
  const initialHash = location.hash.replace(/^#/, '');
  if (['catalog', 'players', 'shaders', 'audit', 'viewer'].includes(initialHash)) {
    switchView(initialHash);
  }
  void renderViewerPortingReport();
  void renderViewerParityReport();

  try {
    const res = await fetch('data/catalog-summary.json');
    if (!res.ok) throw new Error(`catalog-summary.json HTTP ${res.status}`);
    state.summary = await res.json();

    renderKpis();
    renderRosterStrip();
    renderDomainChips();
    populateSelectFilters();
    renderCatalogGrid();
    renderPlayersView();
    renderShadersView();
    renderAuditView();
    renderTray();
  } catch (err) {
    showError(`요약 데이터를 불러오지 못했습니다: ${err.message}`);
    return;
  }

  try {
    const res = await fetch('data/assets-index.json');
    if (!res.ok) throw new Error(`assets-index.json HTTP ${res.status}`);
    state.assetsIndex = await res.json();
    state.filesByGroupIdx.clear();
    for (const row of state.assetsIndex.rows) {
      const idx = row[0];
      if (!state.filesByGroupIdx.has(idx)) state.filesByGroupIdx.set(idx, []);
      state.filesByGroupIdx.get(idx).push(row);
    }
    // Hydrate any currently expanded cards
    for (const id of state.expandedGroupIds) {
      const details = els.catalogGrid.querySelector(`[data-expand-group="${CSS.escape(id)}"]`);
      if (details) {
        const container = details.querySelector('.group-files-container');
        if (container) container.innerHTML = renderGroupFilesHtml(Number(details.dataset.groupIdx));
      }
    }
    renderTray();
  } catch (err) {
    showError(`상세 파일 인덱스를 불러오지 못했습니다: ${err.message}`);
  }
}

init();
