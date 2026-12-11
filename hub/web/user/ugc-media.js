(function (root) {
  'use strict';

  const MAX_BYTES = 5 * 1024 * 1024;
  const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes)) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('파일을 선택해 주세요.'));
      if (file.type && !ALLOWED_TYPES.has(file.type.toLowerCase())) {
        return reject(new Error('PNG, JPEG, WebP 이미지만 업로드할 수 있습니다.'));
      }
      if (file.size > MAX_BYTES) {
        return reject(new Error('이미지 파일 크기는 최대 5MB까지 허용됩니다.'));
      }
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('이미지 파일을 읽지 못했습니다.'));
      reader.readAsDataURL(file);
    });
  }

  function visibilityLabel(v) {
    return { public: '공개', unlisted: '링크 전용', private: '비공개' }[v] || v;
  }

  function statusLabel(s) {
    return { published: '게시 중', unpublished: '비공개 전환', suspended: '운영 차단' }[s] || s;
  }

  function mount(container, { api, toast = () => {}, session = null, onCatalogChanged = null } = {}) {
    if (!container || typeof api !== 'function') return () => {};
    let alive = true;
    let loading = false;
    let payload = null;
    let adminCreators = null;
    let expandedMeta = new Set();

    async function load() {
      if (!alive || loading) return;
      loading = true;
      renderLoading();
      try {
        const requests = [api('/api/creator/games', { timeout: 10000 })];
        if (session?.isAdmin) {
          requests.push(api('/api/creator/admin/creators', { timeout: 10000 }).catch(() => null));
        }
        const [gamesRes, creatorsRes] = await Promise.all(requests);
        if (!alive) return;
        payload = gamesRes;
        adminCreators = creatorsRes || null;
        render();
      } catch (err) {
        if (!alive) return;
        container.innerHTML = `<div class="ugc-manager-head"><h2 id="account-ugc-heading">내가 올린 UGC 게임 · 이미지 관리</h2></div>
          <p class="muted">${esc(err?.message || 'UGC 게임 목록을 불러오지 못했습니다.')}</p>`;
      } finally {
        loading = false;
      }
    }

    function renderLoading() {
      container.innerHTML = `<div class="ugc-manager-head"><h2 id="account-ugc-heading">내가 올린 UGC 게임 · 이미지 관리</h2></div>
        <p class="muted">업로드한 UGC 게임과 이미지를 불러오는 중입니다...</p>`;
    }

    async function notifyCatalog() {
      if (typeof onCatalogChanged === 'function') {
        try { await onCatalogChanged(); } catch {}
      }
    }

    function render() {
      if (!alive || !payload) return;
      const actingAs = payload.actingAs || null;
      const creator = payload.creator || null;
      const games = Array.isArray(payload.games) ? payload.games : [];
      const isAdmin = Boolean(payload.isAdmin || session?.isAdmin);

      let adminBarHtml = '';
      if (isAdmin && adminCreators) {
        const list = adminCreators.creators || [];
        const options = list.map(c => {
          const selected = actingAs && actingAs.id === c.id ? ' selected' : '';
          const prov = (c.providers || []).join('/') || 'registered';
          return `<option value="${esc(c.id)}"${selected}>${esc(c.displayName)} (${esc(prov)} · 게임 ${c.publicationCount}개)</option>`;
        }).join('');
        adminBarHtml = `<div class="ugc-admin-impersonate-bar" data-testid="portal-admin-impersonate-bar">
          <div class="ugc-admin-impersonate-row">
            <label for="ugc-admin-creator-select"><strong>관리자 역할 전환</strong>
              <select id="ugc-admin-creator-select" data-testid="portal-admin-creator-select">
                <option value="">-- 크리에이터 계정 선택 --</option>
                ${options}
              </select>
            </label>
            <button type="button" class="button primary small" id="ugc-admin-impersonate-start" data-testid="portal-impersonate-start">크리에이터 역할로 보기·편집</button>
            ${actingAs ? '<button type="button" class="button secondary small" id="ugc-admin-impersonate-stop" data-testid="portal-impersonate-stop">역할 종료</button>' : ''}
          </div>
        </div>`;
      }

      const actingBannerHtml = actingAs
        ? `<div class="ugc-impersonation-banner" data-testid="portal-impersonation-banner" role="status">
            <div>
              <strong>크리에이터 역할로 편집 중: ${esc(actingAs.displayName)}</strong>
              <span class="muted"> (${esc((actingAs.providers || []).join(', ') || 'registered')}) · 이 화면의 모든 이미지 및 게임 변경은 해당 크리에이터 소유 게임에 반영되며 관리자 감사 로그에 기록됩니다.</span>
            </div>
            <button type="button" class="button secondary small" data-stop-impersonation>역할 종료</button>
          </div>`
        : '';

      const gamesHtml = games.length
        ? `<div class="ugc-game-list" data-testid="ugc-creator-game-list">${games.map(g => renderGameCard(g)).join('')}</div>`
        : `<div class="ugc-empty-box" data-testid="ugc-creator-empty">
            <p><strong>${actingAs ? `${esc(actingAs.displayName)} 계정이` : '아직'} 게시한 UGC 게임이 없습니다.</strong></p>
            <p class="muted">PlayForge에서 게임을 빌드해 게시하면 이 화면에서 대표 이미지(커버)와 스크린샷을 직접 선택해 올리고 변경할 수 있습니다.</p>
          </div>`;

      container.innerHTML = `
        <div class="ugc-manager-head">
          <div>
            <h2 id="account-ugc-heading">${actingAs ? `${esc(actingAs.displayName)}의 UGC 게임 · 이미지 관리` : '내가 올린 UGC 게임 · 이미지 관리'}</h2>
            <p class="muted">${creator ? `계정: ${esc(creator.displayName)} · 게시 게임 ${games.length}개` : ''} · 대표 이미지와 스크린샷(PNG · JPEG · WebP, 최대 5MB)을 직접 선택해 업로드·변경할 수 있습니다.</p>
          </div>
          <button type="button" class="button secondary small" id="ugc-games-refresh">목록 새로고침</button>
        </div>
        ${adminBarHtml}
        ${actingBannerHtml}
        ${gamesHtml}
      `;

      bindEvents();
    }

    function renderGameCard(g) {
      const assets = Array.isArray(g.mediaAssets) ? g.mediaAssets : [];
      const coverSrc = g.coverUrl || '';
      const metaOpen = expandedMeta.has(g.gameId);

      const assetsHtml = assets.length
        ? `<div class="ugc-media-grid" data-testid="ugc-media-grid-${esc(g.gameId)}">
            ${assets.map(a => `
              <figure class="ugc-media-tile ${a.isActiveCover ? 'is-cover' : ''}" data-asset-id="${esc(a.id)}">
                <img src="${esc(a.url)}" alt="${esc(a.role === 'cover' ? '대표 이미지' : '스크린샷')}" loading="lazy">
                <figcaption>
                  <div class="ugc-media-meta">
                    <span class="ugc-pill ${a.isActiveCover ? 'ok' : ''}">${a.isActiveCover ? '현재 대표' : (a.isActiveScreenshot ? '스크린샷' : '보관됨')}</span>
                    <small class="muted">${a.width && a.height ? `${a.width}×${a.height} · ` : ''}${formatBytes(a.bytes)}</small>
                  </div>
                  <div class="ugc-media-actions">
                    ${a.isActiveCover ? '' : `<button type="button" class="text-button small" data-set-cover="${esc(g.gameId)}" data-asset="${esc(a.id)}">대표로 선택</button>`}
                    <button type="button" class="text-button small danger-text" data-del-asset="${esc(g.gameId)}" data-asset="${esc(a.id)}">삭제</button>
                  </div>
                </figcaption>
              </figure>
            `).join('')}
          </div>`
        : '<p class="muted ugc-media-empty">직접 업로드한 이미지가 아직 없습니다. 위 버튼으로 PNG, JPEG, WebP 이미지를 선택해 올려보세요.</p>';

      return `<article class="ugc-game-card" data-game-id="${esc(g.gameId)}" data-testid="ugc-game-card-${esc(g.gameId)}">
        <div class="ugc-game-top">
          <div class="ugc-cover-preview-wrap">
            ${coverSrc
              ? `<img class="ugc-cover-preview" data-testid="ugc-cover-img-${esc(g.gameId)}" src="${esc(coverSrc)}" alt="${esc(g.title)} 대표 이미지">`
              : `<div class="ugc-cover-placeholder">대표 이미지 없음</div>`}
            <span class="ugc-cover-badge">${g.hasCustomCover ? '사용자 지정 커버' : '기본 커버'}</span>
          </div>
          <div class="ugc-game-info">
            <div class="ugc-game-title-row">
              <h3>${esc(g.title)}</h3>
              <span class="ugc-pill">${esc(statusLabel(g.status))}</span>
              <span class="ugc-pill">${esc(visibilityLabel(g.visibility))}</span>
              <a class="text-button small" href="/play/${esc(g.gameId)}/" target="_blank" rel="noopener">게임 페이지 ↗</a>
            </div>
            <p class="muted ugc-game-id">ID: <code>${esc(g.gameId)}</code> · 버전 CAS #${g.casVersion}</p>
            <p class="ugc-game-summary">${esc(g.summary || '소개가 입력되지 않았습니다.')}</p>
            <div class="ugc-upload-toolbar">
              <label class="button primary small ugc-file-label" data-testid="upload-cover-label-${esc(g.gameId)}">
                대표 이미지 선택·변경
                <input type="file" accept="image/png,image/jpeg,image/webp" hidden data-upload-role="cover" data-upload-game="${esc(g.gameId)}" data-testid="upload-cover-input-${esc(g.gameId)}">
              </label>
              <label class="button secondary small ugc-file-label" data-testid="upload-shot-label-${esc(g.gameId)}">
                스크린샷 추가
                <input type="file" accept="image/png,image/jpeg,image/webp" hidden data-upload-role="screenshot" data-upload-game="${esc(g.gameId)}" data-testid="upload-shot-input-${esc(g.gameId)}">
              </label>
              ${g.hasCustomCover ? `<button type="button" class="button secondary small" data-reset-cover="${esc(g.gameId)}">기본 커버 복원</button>` : ''}
              <button type="button" class="text-button small" data-toggle-meta="${esc(g.gameId)}">${metaOpen ? '정보 편집 닫기' : '제목·설명 편집'}</button>
            </div>
            <div class="ugc-inline-status muted" data-game-status="${esc(g.gameId)}" role="status"></div>
          </div>
        </div>
        <form class="ugc-meta-form" data-meta-form="${esc(g.gameId)}" ${metaOpen ? '' : 'hidden'}>
          <div class="ugc-meta-grid">
            <label>게임 제목<input name="title" type="text" maxlength="80" value="${esc(g.title)}" required></label>
            <label>공개 범위
              <select name="visibility">
                <option value="public"${g.visibility === 'public' ? ' selected' : ''}>공개 (public)</option>
                <option value="unlisted"${g.visibility === 'unlisted' ? ' selected' : ''}>링크 전용 (unlisted)</option>
                <option value="private"${g.visibility === 'private' ? ' selected' : ''}>비공개 (private)</option>
              </select>
            </label>
          </div>
          <label>한 줄 소개<input name="summary" type="text" maxlength="240" value="${esc(g.summary || '')}"></label>
          <label>플레이 방법<textarea name="instructions" rows="2" maxlength="600">${esc(g.instructions || '')}</textarea></label>
          <div class="save-actions">
            <button type="submit" class="button primary small">게임 정보 저장</button>
          </div>
        </form>
        <div class="ugc-media-section">
          <h4>업로드된 게임 이미지 (${assets.length}개 · 스크린샷 ${(g.screenshots || []).length}/8)</h4>
          ${assetsHtml}
        </div>
      </article>`;
    }

    function setGameStatus(gameId, msg, isError = false) {
      const node = container.querySelector(`[data-game-status="${CSS.escape(gameId)}"]`);
      if (!node) return;
      node.textContent = msg || '';
      node.classList.toggle('danger-text', isError);
    }

    function updateSingleGame(updatedGame) {
      if (!payload || !updatedGame) return;
      const idx = (payload.games || []).findIndex(g => g.gameId === updatedGame.gameId);
      if (idx >= 0) payload.games[idx] = updatedGame;
      render();
    }

    function bindEvents() {
      container.querySelector('#ugc-games-refresh')?.addEventListener('click', () => void load());

      container.querySelector('#ugc-admin-impersonate-start')?.addEventListener('click', async () => {
        const select = container.querySelector('#ugc-admin-creator-select');
        const creatorId = select?.value;
        if (!creatorId) {
          toast('역할로 전환할 크리에이터 계정을 선택해 주세요.', { type: 'warn' });
          return;
        }
        try {
          await api('/api/creator/impersonation', { method: 'POST', body: { creatorId } });
          toast('선택한 크리에이터 역할로 전환했습니다.');
          await load();
        } catch (err) {
          toast(err?.message || '크리에이터 역할 전환에 실패했습니다.', { type: 'error' });
        }
      });

      for (const stopBtn of container.querySelectorAll('#ugc-admin-impersonate-stop, [data-stop-impersonation]')) {
        stopBtn.addEventListener('click', async () => {
          try {
            await api('/api/creator/impersonation', { method: 'DELETE', body: {} });
            toast('크리에이터 역할 대리 편집을 종료했습니다.');
            await load();
          } catch (err) {
            toast(err?.message || '역할 종료에 실패했습니다.', { type: 'error' });
          }
        });
      }

      for (const input of container.querySelectorAll('input[data-upload-game]')) {
        input.addEventListener('change', async () => {
          const file = input.files?.[0];
          const gameId = input.dataset.uploadGame;
          const role = input.dataset.uploadRole || 'cover';
          input.value = '';
          if (!file || !gameId) return;
          setGameStatus(gameId, `${role === 'cover' ? '대표 이미지' : '스크린샷'}를 검증 및 업로드하는 중...`);
          try {
            const dataUrl = await readFileAsDataUrl(file);
            const res = await api(`/api/creator/games/${encodeURIComponent(gameId)}/media`, {
              method: 'POST',
              body: { role, dataUrl, setAsCover: role === 'cover' },
              timeout: 20000
            });
            updateSingleGame(res.game);
            toast(role === 'cover' ? '대표 이미지를 변경했습니다.' : '스크린샷을 추가했습니다.');
            await notifyCatalog();
          } catch (err) {
            setGameStatus(gameId, err?.message || '이미지 업로드에 실패했습니다.', true);
            toast(err?.message || '이미지 업로드에 실패했습니다.', { type: 'error' });
          }
        });
      }

      for (const btn of container.querySelectorAll('[data-set-cover]')) {
        btn.addEventListener('click', async () => {
          const gameId = btn.dataset.setCover;
          const assetId = btn.dataset.asset;
          btn.disabled = true;
          try {
            const res = await api(`/api/creator/games/${encodeURIComponent(gameId)}/media`, {
              method: 'PATCH',
              body: { coverAssetId: assetId }
            });
            updateSingleGame(res.game);
            toast('대표 이미지를 변경했습니다.');
            await notifyCatalog();
          } catch (err) {
            toast(err?.message || '대표 이미지 변경에 실패했습니다.', { type: 'error' });
            btn.disabled = false;
          }
        });
      }

      for (const btn of container.querySelectorAll('[data-reset-cover]')) {
        btn.addEventListener('click', async () => {
          const gameId = btn.dataset.resetCover;
          btn.disabled = true;
          try {
            const res = await api(`/api/creator/games/${encodeURIComponent(gameId)}/media`, {
              method: 'PATCH',
              body: { resetCoverToDefault: true }
            });
            updateSingleGame(res.game);
            toast('기본 커버 이미지로 복원했습니다.');
            await notifyCatalog();
          } catch (err) {
            toast(err?.message || '기본 커버 복원에 실패했습니다.', { type: 'error' });
            btn.disabled = false;
          }
        });
      }

      for (const btn of container.querySelectorAll('[data-del-asset]')) {
        btn.addEventListener('click', async () => {
          const gameId = btn.dataset.delAsset;
          const assetId = btn.dataset.asset;
          btn.disabled = true;
          try {
            const res = await api(`/api/creator/games/${encodeURIComponent(gameId)}/media/${encodeURIComponent(assetId)}`, {
              method: 'DELETE',
              body: {}
            });
            updateSingleGame(res.game);
            toast('이미지를 삭제했습니다.');
            await notifyCatalog();
          } catch (err) {
            toast(err?.message || '이미지 삭제에 실패했습니다.', { type: 'error' });
            btn.disabled = false;
          }
        });
      }

      for (const btn of container.querySelectorAll('[data-toggle-meta]')) {
        btn.addEventListener('click', () => {
          const gameId = btn.dataset.toggleMeta;
          if (expandedMeta.has(gameId)) expandedMeta.delete(gameId);
          else expandedMeta.add(gameId);
          render();
        });
      }

      for (const form of container.querySelectorAll('form[data-meta-form]')) {
        form.addEventListener('submit', async ev => {
          ev.preventDefault();
          const gameId = form.dataset.metaForm;
          const submitBtn = form.querySelector('button[type="submit"]');
          if (submitBtn) submitBtn.disabled = true;
          try {
            const body = {
              title: form.elements.title.value.trim(),
              summary: form.elements.summary.value.trim(),
              instructions: form.elements.instructions.value.trim(),
              visibility: form.elements.visibility.value
            };
            const res = await api(`/api/creator/games/${encodeURIComponent(gameId)}`, {
              method: 'PATCH',
              body
            });
            updateSingleGame(res.game);
            toast('게임 정보를 저장했습니다.');
            await notifyCatalog();
          } catch (err) {
            toast(err?.message || '게임 정보 저장에 실패했습니다.', { type: 'error' });
          } finally {
            if (submitBtn) submitBtn.disabled = false;
          }
        });
      }
    }

    void load();
    return () => { alive = false; };
  }

  root.PlayHubUgcMedia = { mount };
})(window);
