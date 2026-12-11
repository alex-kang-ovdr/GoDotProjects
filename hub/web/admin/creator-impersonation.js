// Admin Console "Act-as-Creator" (Creator Role View & UGC Media/Metadata Editor)

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = text;
  if (className) node.className = className;
  return node;
};

const raw = (tag, text, className) => {
  const node = el(tag, text, className);
  node.dataset.noTranslate = '';
  node.translate = false;
  return node;
};

const pill = (text, tone = 'muted', noTranslate = false) =>
  (noTranslate ? raw : el)('span', text, `pill ${tone}`);

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('파일을 선택해 주세요.'));
    if (file.type && !ALLOWED_TYPES.has(file.type.toLowerCase())) {
      return reject(new Error('PNG, JPEG, WebP 이미지만 업로드할 수 있습니다.'));
    }
    if (file.size > MAX_BYTES) {
      return reject(new Error('이미지는 최대 5MB까지 업로드할 수 있습니다.'));
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('이미지를 읽지 못했습니다.'));
    reader.readAsDataURL(file);
  });
}

export function createCreatorImpersonationController({ api, apiBase = '', notice, handleAuthError, onNavigate, kstStamp }) {
  let creators = [];
  let activeImpersonation = { active: false, creator: null };
  let creatorData = null; // { creator, games, submissions }
  let searchQuery = '';
  let panelEl = null;
  let bannerEl = null;

  function resolveUrl(url) {
    if (!url) return '';
    if (url.startsWith('/api/admin/')) return apiBase + url;
    return url;
  }

  function paintBanner() {
    if (!bannerEl) return;
    if (!activeImpersonation?.active || !activeImpersonation.creator) {
      bannerEl.hidden = true;
      bannerEl.replaceChildren();
      return;
    }
    const c = activeImpersonation.creator;
    bannerEl.hidden = false;
    const info = el('div', '', 'impersonation-banner-copy');
    info.append(
      el('strong', `크리에이터 역할로 보기·편집 중: ${c.displayName}`),
      el('span', ` (${(c.providers || []).join(', ') || 'registered'} · 게시 게임 ${c.publicationCount}개) · 모든 변경은 감사 로그에 관리자+대상 크리에이터로 함께 기록됩니다.`, 'muted')
    );
    const actions = el('div', '', 'inline-actions');
    const goBtn = el('button', '크리에이터 편집 화면 보기', 'quiet');
    goBtn.type = 'button';
    goBtn.addEventListener('click', () => onNavigate?.('hub', 'creators'));
    const stopBtn = el('button', '역할 종료', 'danger-btn');
    stopBtn.type = 'button';
    stopBtn.dataset.testid = 'admin-impersonation-stop';
    stopBtn.addEventListener('click', () => void stopImpersonation());
    actions.append(goBtn, stopBtn);
    bannerEl.replaceChildren(info, actions);
  }

  async function syncBanner() {
    try {
      const res = await api('/api/admin/impersonation/creator');
      activeImpersonation = res?.active ? res : { active: false, creator: null };
      paintBanner();
      return activeImpersonation;
    } catch {
      return activeImpersonation;
    }
  }

  async function startImpersonation(creatorId) {
    try {
      const res = await api('/api/admin/impersonation/creator', {
        method: 'POST',
        body: { creatorId }
      });
      activeImpersonation = res;
      paintBanner();
      notice(`"${res.creator.displayName}" 크리에이터 계정 역할로 전환했습니다.`);
      await loadCreatorGames(creatorId);
    } catch (err) {
      if (!handleAuthError(err)) notice(err.message || '크리에이터 역할 전환에 실패했습니다.', true);
    }
  }

  async function stopImpersonation() {
    try {
      await api('/api/admin/impersonation/creator', { method: 'DELETE', body: {} });
      activeImpersonation = { active: false, creator: null };
      creatorData = null;
      paintBanner();
      notice('크리에이터 역할 보기를 종료했습니다.');
      if (panelEl && !panelEl.hidden) render();
    } catch (err) {
      if (!handleAuthError(err)) notice(err.message || '역할 종료에 실패했습니다.', true);
    }
  }

  async function loadCreatorGames(creatorId) {
    try {
      creatorData = await api(`/api/admin/creators/${encodeURIComponent(creatorId)}/games`);
      render();
    } catch (err) {
      if (!handleAuthError(err)) notice(err.message || '크리에이터 게임을 불러오지 못했습니다.', true);
    }
  }

  async function loadView(container, banner) {
    panelEl = container;
    bannerEl = banner;
    try {
      const res = await api('/api/admin/creators');
      creators = res.creators || [];
      activeImpersonation = res.activeImpersonation?.active ? res.activeImpersonation : { active: false, creator: null };
      paintBanner();
      if (activeImpersonation.active && activeImpersonation.creator) {
        creatorData = await api(`/api/admin/creators/${encodeURIComponent(activeImpersonation.creator.id)}/games`);
      } else {
        creatorData = null;
      }
      render();
    } catch (err) {
      if (!handleAuthError(err)) notice(err.message || '크리에이터 목록을 불러오지 못했습니다.', true);
    }
  }

  function render() {
    if (!panelEl) return;
    const sec = el('section', '', 'panel');
    const head = el('div', '', 'section-heading');
    const leftHead = el('div', '');
    leftHead.append(
      el('p', 'ACT AS CREATOR · UGC MEDIA & METADATA', 'eyebrow'),
      el('h2', '특정 크리에이터 계정 역할로 보기 및 게임·이미지 편집')
    );
    const refreshBtn = el('button', '목록 새로고침', 'quiet');
    refreshBtn.type = 'button';
    refreshBtn.addEventListener('click', () => void loadView(panelEl, bannerEl));
    head.append(leftHead, refreshBtn);
    sec.append(head);
    sec.append(el('p', '관리자가 특정 크리에이터의 계정 역할로 들어가 해당 크리에이터가 올린 UGC 게임의 대표 이미지·스크린샷을 직접 선택해 업로드·변경하거나 메타데이터를 편집할 수 있습니다. 모든 작업은 감사 로그에 기록됩니다.', 'muted'));

    const workspace = el('div', '', 'review-workspace creator-role-workspace');

    // Left Pane: Creator Roster
    const listPane = el('div', '', 'review-queue-pane');
    const searchInput = el('input', '');
    searchInput.type = 'search';
    searchInput.placeholder = '크리에이터 이름 또는 ID 검색';
    searchInput.value = searchQuery;
    searchInput.dataset.testid = 'admin-creator-search';
    searchInput.style.width = '100%';
    searchInput.style.marginBottom = '10px';
    searchInput.addEventListener('input', () => {
      searchQuery = searchInput.value;
      render();
      const restored = panelEl.querySelector('[data-testid="admin-creator-search"]');
      if (restored) {
        restored.focus();
        restored.setSelectionRange(searchQuery.length, searchQuery.length);
      }
    });
    listPane.append(searchInput);

    const q = searchQuery.trim().toLowerCase();
    const filtered = creators.filter(c => !q || c.displayName.toLowerCase().includes(q) || c.id.toLowerCase().includes(q));
    if (!filtered.length) {
      listPane.append(el('p', '등록된 크리에이터 계정이 없습니다.', 'empty'));
    } else {
      for (const c of filtered) {
        const active = activeImpersonation?.active && activeImpersonation.creator?.id === c.id;
        const btn = el('button', '', 'review-queue-btn' + (active ? ' selected' : ''));
        btn.type = 'button';
        btn.dataset.testid = `admin-creator-select-${c.id}`;
        btn.append(raw('strong', c.displayName));
        const meta = el('div', '', 'review-queue-meta');
        meta.append(
          raw('span', `${(c.providers || []).join('/') || 'registered'} · 게임 ${c.publicationCount} · 이미지 ${c.mediaCount}`),
          pill(active ? '역할 활성' : '선택', active ? 'ok' : 'muted')
        );
        btn.append(meta);
        btn.addEventListener('click', () => void startImpersonation(c.id));
        listPane.append(btn);
      }
    }

    // Right Pane: Acting-as-Creator Detail & Editor
    const detailPane = el('div', '', 'review-detail-pane');
    detailPane.dataset.testid = 'admin-creator-editor-pane';
    if (!activeImpersonation?.active || !creatorData) {
      detailPane.append(el('p', '왼쪽 목록에서 크리에이터 계정을 선택하면 해당 크리에이터 역할로 들어가 UGC 게임과 이미지를 보고 편집할 수 있습니다.', 'empty'));
    } else {
      const c = creatorData.creator;
      const roleHeader = el('div', '', 'section-heading');
      const roleTitle = el('div', '');
      roleTitle.append(
        pill('크리에이터 역할 활성', 'warn'),
        el('h3', `${c.displayName} 계정의 UGC 게임 (${(creatorData.games || []).length}개)`)
      );
      const exitBtn = el('button', '역할 종료', 'quiet');
      exitBtn.type = 'button';
      exitBtn.addEventListener('click', () => void stopImpersonation());
      roleHeader.append(roleTitle, exitBtn);
      detailPane.append(roleHeader);

      const games = creatorData.games || [];
      if (!games.length) {
        detailPane.append(el('p', '이 크리에이터가 게시한 UGC 게임이 없습니다.', 'empty'));
      } else {
        for (const g of games) {
          detailPane.append(buildGameEditorCard(c.id, g));
        }
      }

      const subs = creatorData.submissions || [];
      if (subs.length) {
        detailPane.append(el('h3', `연결된 제출 기록 (${subs.length}건)`));
        const ul = el('ul', '', 'creator-sub-list');
        for (const sub of subs.slice(0, 10)) {
          const li = el('li', '');
          li.append(
            raw('strong', `${sub.title} (${sub.gameSlug || sub.id.slice(0, 8)})`),
            el('span', ` · 상태: ${sub.status} / 게시: ${sub.publicationStatus} · ${kstStamp ? kstStamp(sub.updatedAt) : sub.updatedAt}`, 'muted')
          );
          ul.append(li);
        }
        detailPane.append(ul);
      }
    }

    workspace.append(listPane, detailPane);
    sec.append(workspace);
    panelEl.replaceChildren(sec);
  }

  function buildGameEditorCard(creatorId, g) {
    const card = el('article', '', 'sub-card creator-game-card');
    card.dataset.testid = `admin-creator-game-${g.gameId}`;

    const top = el('div', '', 'creator-game-top');
    const coverWrap = el('div', '', 'creator-cover-wrap');
    if (g.coverUrl) {
      const img = el('img', '', 'creator-cover-thumb');
      img.src = resolveUrl(g.coverUrl);
      img.alt = `${g.title} 대표 이미지`;
      img.dataset.testid = `admin-creator-cover-${g.gameId}`;
      coverWrap.append(img);
    } else {
      coverWrap.append(el('div', '커버 없음', 'l10n-media-empty'));
    }
    coverWrap.append(pill(g.hasCustomCover ? '사용자 지정 커버' : '기본 커버', g.hasCustomCover ? 'ok' : 'muted'));

    const info = el('div', '', 'creator-game-info');
    const headRow = el('div', '', 'inline-actions');
    headRow.append(
      raw('strong', g.title),
      pill(g.status, g.status === 'published' ? 'ok' : 'warn', true),
      pill(g.visibility, g.visibility === 'public' ? 'info' : 'muted', true),
      raw('small', `${g.gameId} · CAS #${g.casVersion}`)
    );
    info.append(headRow, el('p', g.summary || '설명 없음', 'muted'));

    // Upload controls
    const uploadRow = el('div', '', 'inline-actions');
    const makeUploadBtn = (labelText, role, primary) => {
      const lbl = el('label', labelText, `${primary ? 'primary' : 'quiet'} l10n-upload-btn`);
      lbl.dataset.testid = `admin-upload-${role}-label-${g.gameId}`;
      const input = el('input', '');
      input.type = 'file';
      input.accept = 'image/png,image/jpeg,image/webp';
      input.hidden = true;
      input.dataset.testid = `admin-upload-${role}-input-${g.gameId}`;
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        try {
          const dataUrl = await readFileAsDataUrl(file);
          const res = await api(`/api/admin/creators/${encodeURIComponent(creatorId)}/games/${encodeURIComponent(g.gameId)}/media`, {
            method: 'POST',
            body: { role, dataUrl, setAsCover: role === 'cover' }
          });
          replaceGame(res.game);
          notice(`${g.title}: ${role === 'cover' ? '대표 이미지를 변경' : '스크린샷을 추가'}했습니다. (크리에이터 역할 대리 편집)`);
        } catch (err) {
          if (!handleAuthError(err)) notice(err.message || '이미지 업로드에 실패했습니다.', true);
        }
      });
      lbl.append(input);
      return lbl;
    };

    uploadRow.append(
      makeUploadBtn('대표 이미지 선택·변경', 'cover', true),
      makeUploadBtn('스크린샷 추가', 'screenshot', false)
    );
    if (g.hasCustomCover) {
      const resetBtn = el('button', '기본 커버 복원', 'quiet');
      resetBtn.type = 'button';
      resetBtn.addEventListener('click', async () => {
        try {
          const res = await api(`/api/admin/creators/${encodeURIComponent(creatorId)}/games/${encodeURIComponent(g.gameId)}/media`, {
            method: 'PATCH',
            body: { resetCoverToDefault: true }
          });
          replaceGame(res.game);
          notice(`${g.title}: 기본 커버로 복원했습니다.`);
        } catch (err) {
          if (!handleAuthError(err)) notice(err.message || '기본 커버 복원에 실패했습니다.', true);
        }
      });
      uploadRow.append(resetBtn);
    }
    info.append(uploadRow);
    top.append(coverWrap, info);
    card.append(top);

    // Uploaded Media Assets Grid
    const mediaTitle = el('h4', `등록된 이미지 (${(g.mediaAssets || []).length}개 · 스크린샷 ${(g.screenshots || []).length}/8)`);
    mediaTitle.style.margin = '12px 0 6px';
    card.append(mediaTitle);

    const grid = el('div', '', 'l10n-media-grid');
    if (!(g.mediaAssets || []).length) {
      card.append(el('p', '직접 업로드한 이미지가 없습니다. 위 버튼에서 PNG/JPEG/WebP 이미지를 선택해 업로드하세요.', 'muted'));
    } else {
      for (const a of g.mediaAssets) {
        const cell = el('div', '', 'l10n-media-cell');
        const thumb = el('img', '', 'l10n-media-thumb');
        thumb.src = resolveUrl(a.adminUrl || a.url);
        thumb.alt = a.role;
        cell.append(
          thumb,
          pill(a.isActiveCover ? '현재 대표' : (a.isActiveScreenshot ? '스크린샷' : '보관'), a.isActiveCover ? 'ok' : 'muted'),
          raw('small', `${a.width && a.height ? `${a.width}×${a.height} · ` : ''}${formatBytes(a.bytes)}`)
        );
        const btnRow = el('div', '', 'inline-actions');
        if (!a.isActiveCover) {
          const setBtn = el('button', '대표 선택', 'quiet');
          setBtn.type = 'button';
          setBtn.addEventListener('click', async () => {
            try {
              const res = await api(`/api/admin/creators/${encodeURIComponent(creatorId)}/games/${encodeURIComponent(g.gameId)}/media`, {
                method: 'PATCH',
                body: { coverAssetId: a.id }
              });
              replaceGame(res.game);
              notice(`${g.title}: 대표 이미지를 변경했습니다.`);
            } catch (err) {
              if (!handleAuthError(err)) notice(err.message || '대표 이미지 선택에 실패했습니다.', true);
            }
          });
          btnRow.append(setBtn);
        }
        const delBtn = el('button', '삭제', 'quiet');
        delBtn.type = 'button';
        delBtn.addEventListener('click', async () => {
          try {
            const res = await api(`/api/admin/creators/${encodeURIComponent(creatorId)}/games/${encodeURIComponent(g.gameId)}/media/${encodeURIComponent(a.id)}`, {
              method: 'DELETE',
              body: {}
            });
            replaceGame(res.game);
            notice(`${g.title}: 이미지를 삭제했습니다.`);
          } catch (err) {
            if (!handleAuthError(err)) notice(err.message || '이미지 삭제에 실패했습니다.', true);
          }
        });
        btnRow.append(delBtn);
        cell.append(btnRow);
        grid.append(cell);
      }
      card.append(grid);
    }

    // Metadata Editor Form
    const details = el('details', '');
    details.append(el('summary', '게임 제목·소개·공개 상태 편집'));
    const form = el('form', '', 'creator-meta-form');
    const titleInput = el('input', '');
    titleInput.type = 'text'; titleInput.maxLength = 80; titleInput.required = true; titleInput.value = g.title || '';
    const summaryInput = el('input', '');
    summaryInput.type = 'text'; summaryInput.maxLength = 240; summaryInput.value = g.summary || '';
    const insInput = el('textarea', '');
    insInput.rows = 2; insInput.maxLength = 600; insInput.value = g.instructions || '';
    const visSelect = el('select', '');
    for (const [val, lbl] of [['public', '공개 (public)'], ['unlisted', '링크 전용 (unlisted)'], ['private', '비공개 (private)']]) {
      const opt = el('option', lbl); opt.value = val; if (g.visibility === val) opt.selected = true; visSelect.append(opt);
    }
    const statusSelect = el('select', '');
    for (const [val, lbl] of [['published', '게시 중 (published)'], ['unpublished', '비공개 전환 (unpublished)']]) {
      const opt = el('option', lbl); opt.value = val; if (g.status === val) opt.selected = true; statusSelect.append(opt);
    }
    const wrapField = (lbl, ctrl) => { const l = el('label', lbl); l.append(ctrl); return l; };
    const saveBtn = el('button', '크리에이터 역할로 정보 저장', 'primary');
    saveBtn.type = 'submit';
    saveBtn.dataset.testid = `admin-save-meta-${g.gameId}`;
    form.append(
      wrapField('게임 제목', titleInput),
      wrapField('한 줄 소개', summaryInput),
      wrapField('플레이 방법', insInput),
      wrapField('공개 범위', visSelect),
      wrapField('게시 상태', statusSelect),
      saveBtn
    );
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      saveBtn.disabled = true;
      try {
        const res = await api(`/api/admin/creators/${encodeURIComponent(creatorId)}/games/${encodeURIComponent(g.gameId)}`, {
          method: 'PATCH',
          body: {
            title: titleInput.value.trim(),
            summary: summaryInput.value.trim(),
            instructions: insInput.value.trim(),
            visibility: visSelect.value,
            status: statusSelect.value
          }
        });
        replaceGame(res.game);
        notice(`${res.game.title}: 게임 메타데이터를 저장했습니다.`);
      } catch (err) {
        if (!handleAuthError(err)) notice(err.message || '저장에 실패했습니다.', true);
      } finally {
        saveBtn.disabled = false;
      }
    });
    details.append(form);
    card.append(details);
    return card;
  }

  function replaceGame(updated) {
    if (!creatorData || !updated) return;
    const idx = (creatorData.games || []).findIndex(g => g.gameId === updated.gameId);
    if (idx >= 0) creatorData.games[idx] = updated;
    render();
  }

  return {
    bindBanner(banner) {
      bannerEl = banner;
      paintBanner();
    },
    syncBanner,
    loadView,
    startImpersonation,
    stopImpersonation,
    reset() {
      creators = [];
      activeImpersonation = { active: false, creator: null };
      creatorData = null;
      paintBanner();
    }
  };
}
