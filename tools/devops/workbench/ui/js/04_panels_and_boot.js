// PlayHub DevOps Workbench — Panels Renderer, Dual-Action Tiles, Splitter & Boot

const CLOUD_BUILD_KINDS = [
  'gha_daily_ci',
  'gha_fast_gate',
  'gha_aos_build',
  'gha_ios_build',
  'gha_linux_ds',
  'gcp_cloudbuild_daily',
  'preflight_gate',
  'deterministic_ci',
];

const DEV_DEPLOY_CARDS = [
  { kind: 'cloudrun_deploy_dev', track: 'dev', stepBadge: 'DEV 1단계', title: 'Dev 스테이지 배포 (빌드 · 0% 슬롯)', envOverride: {} },
  { kind: 'cloudrun_publish_stage', track: 'dev', stepBadge: 'DEV 2단계', title: 'Dev 라이브 카나리 / 100% 전환', envOverride: {} },
  { kind: 'cloudrun_rollback', track: 'dev', stepBadge: 'DEV 3단계', title: 'Dev 1초 즉시 롤백', envOverride: { rollback_env: 'dev' } },
  { kind: 'local_preview_start', track: 'dev', stepBadge: 'DEV 보조', title: '로컬 격리 프리뷰 (:18280)', envOverride: {} },
  { kind: 'cloudrun_prune_ar', track: 'dev', stepBadge: 'DEV 정리', title: 'Artifact Registry 오래된 태그 정리', envOverride: {} },
];

const RELEASE_DEPLOY_CARDS = [
  { kind: 'cloudrun_deploy_release_stage', track: 'release', stepBadge: 'RELEASE 1단계', title: 'Release 스테이지 배포 (0% stage 슬롯)', envOverride: {} },
  { kind: 'cloudrun_publish_release_stage', track: 'release', stepBadge: 'RELEASE 2단계', title: 'Release 라이브 카나리 / 100% 전환', envOverride: {} },
  { kind: 'cloudrun_rollback', track: 'release', stepBadge: 'RELEASE 3단계', title: 'Release 1초 즉시 롤백', envOverride: { rollback_env: 'live' } },
  { kind: 'cloudrun_deploy_vm', track: 'release', stepBadge: 'RELEASE 보조', title: 'Single-VM 프로덕션 배포', envOverride: {} },
  { kind: 'cloudrun_prune_ar', track: 'release', stepBadge: 'RELEASE 정리', title: 'Artifact Registry 오래된 태그 정리', envOverride: {} },
];

function collectParamsForKind(kind) {
  const ref = WB.globalRef || 'PlayHub-Platform';
  switch (kind) {
    case 'gha_daily_ci':
      return {
        ref,
        upload_gcs: Boolean($('cb-upload-gcs')?.checked),
        skip_stages: $('cb-skip-stages')?.value?.trim() || '',
        waitForCompletion: false,
      };
    case 'gha_aos_build':
      return {
        ref,
        config: $('cb-aos-config')?.value || 'test',
        distribute_app_tester: Boolean($('cb-aos-distribute')?.checked),
        tester_groups: $('cb-aos-groups')?.value?.trim() || 'internal-qa',
        release_notes: $('cb-aos-notes')?.value?.trim() || '',
        waitForCompletion: false,
      };
    case 'gha_fast_gate':
    case 'gha_ios_build':
    case 'gha_linux_ds':
      return { ref, waitForCompletion: false };
    case 'gcp_cloudbuild_daily':
      return { ref, project: 'playhub-dev-2611', region: 'us-west1', archiveBucket: 'playhub-daily-ci-2611', deployDevTag: false };
    case 'preflight_gate':
      return { branch: WB.monitor?.git?.branch || 'PlayHub-Platform', includeFastQa: true };
    case 'deterministic_ci':
      return { mode: 'local', skipStages: $('cb-skip-stages')?.value?.trim() || '', withBrowser: false };
    case 'cloudrun_deploy_dev':
      return {
        ref,
        target: $('dep-target')?.value || 'both',
        update_policy: $('dep-policy')?.value || 'optional',
        force_targets: $('dep-force-targets')?.value?.trim() || '',
        waitForCompletion: false,
      };
    case 'cloudrun_publish_stage':
      return {
        ref,
        target: $('dep-target')?.value || 'both',
        canary_percent: $('dep-canary')?.value || '100',
        waitForCompletion: false,
      };
    case 'cloudrun_deploy_release_stage':
      return {
        ref,
        target: $('dep-target')?.value || 'both',
        image_tag: $('dep-image-tag')?.value?.trim() || '',
        update_policy: $('dep-policy')?.value || 'optional',
        force_targets: $('dep-force-targets')?.value?.trim() || '',
        waitForCompletion: false,
      };
    case 'cloudrun_publish_release_stage':
      return {
        ref,
        target: $('dep-target')?.value || 'both',
        canary_percent: $('dep-canary')?.value || '10',
        waitForCompletion: false,
      };
    case 'cloudrun_promote_qa':
      return {
        ref,
        target: $('dep-target')?.value || 'both',
        image_tag: $('dep-image-tag')?.value?.trim() || '',
        update_policy: $('dep-policy')?.value || 'optional',
        force_targets: $('dep-force-targets')?.value?.trim() || '',
        waitForCompletion: false,
      };
    case 'cloudrun_promote_live':
      return {
        ref,
        target: $('dep-target')?.value || 'both',
        image_tag: $('dep-image-tag')?.value?.trim() || '',
        canary_percent: $('dep-canary')?.value || '10',
        update_policy: $('dep-policy')?.value || 'optional',
        force_targets: $('dep-force-targets')?.value?.trim() || '',
        waitForCompletion: false,
      };
    case 'cloudrun_rollback': {
      const selTarget = $('dep-target')?.value || 'hub';
      return {
        ref,
        rollback_env: 'live',
        target: selTarget === 'forge' ? 'forge' : 'hub',
        rollback_revision: $('dep-rb-rev')?.value?.trim() || '',
        waitForCompletion: false,
      };
    }
    case 'cloudrun_prune_ar':
      return { ref, waitForCompletion: false };
    case 'cloudrun_deploy_vm':
      return { ref, image_tag: $('dep-image-tag')?.value?.trim() || '', waitForCompletion: false };
    case 'local_preview_start':
      return { ref, basePort: Number($('dep-preview-port')?.value) || 18280, useDetachedWorktree: true };
    default:
      return {};
  }
}

async function runStandaloneStep(kind, paramsOverride = null, labelOverride = null, track = null) {
  const spec = WB.stepMap.get(kind);
  const params = paramsOverride || collectParamsForKind(kind);
  const label = labelOverride || spec?.label || kind;

  const exec = async () => {
    try {
      const res = await apiJson('/api/jobs', {
        method: 'POST',
        body: JSON.stringify({ kind, label, params, dryRun: WB.dryRun }),
      });
      await refreshAll(false);
      await openJobLogViewer(res.job.jobId);
      showSnackbar(`${WB.dryRun ? '[Dry-Run] ' : ''}'${label}' 실행 시작`);
    } catch (err) {
      showSnackbar(`실행 실패: ${err.message}`, null, null, 5000);
    }
  };

  if (track === 'release' || isReleaseStep(kind, params)) {
    openReleaseGuardModal({
      title: label,
      track: 'release',
      kind,
      params,
      onConfirm: exec,
    });
  } else if (track === 'dev' || isDevDeployStep(kind, params)) {
    openReleaseGuardModal({
      title: label,
      track: 'dev',
      kind,
      params,
      onConfirm: exec,
    });
  } else {
    await exec();
  }
}

function renderDeployTrackCards(containerId, cards) {
  const el = $(containerId);
  if (!el) return;
  el.innerHTML = cards.map((card, idx) => {
    const spec = WB.stepMap.get(card.kind);
    if (!spec) return '';
    const isRel = card.track === 'release';
    const tipText = [
      `[${card.stepBadge}] ${card.title}`,
      spec.description,
      spec.workflowFile ? `워크플로우: .github/workflows/${spec.workflowFile}` : '',
      isRel ? '⚠ RELEASE 프로덕션 트랙: 실행 시 체크리스트 + 확인 문구 + 롤백 가이드 팝업이 표시됩니다.' : 'DEV 개발 트랙: playhub-dev-2611 / forge-dev-2611 대상입니다.',
    ].filter(Boolean).join('\n');
    const overrideJson = esc(JSON.stringify(card.envOverride || {}));
    return `
      <div class="job-tile ${isRel ? 'destructive' : ''}">
        <div class="job-tile-top">
          <div class="job-tile-head">
            <div class="job-tile-title">
              <span class="track-step-badge ${card.track}">${esc(card.stepBadge)}</span>
              <span>${esc(card.title)}</span>
              <span class="info-tip" tabindex="0" data-tip="${esc(tipText)}">ⓘ</span>
            </div>
            <span class="pill nodot ${isRel ? 'err' : 'ok'}">${isRel ? 'RELEASE' : 'DEV'}</span>
          </div>
          <div class="job-tile-meta">
            <span class="pill nodot info" data-tip="이 단계의 예상 소요 시간입니다.">예상 ~${fmtSec(spec.etaSec)}</span>
            ${spec.workflowFile ? `<span>· ${esc(spec.workflowFile)}</span>` : ''}
          </div>
        </div>
        <div class="job-tile-actions">
          <button class="btn sm ${isRel ? 'err' : 'primary'}" data-deploy-run="${esc(card.kind)}" data-deploy-track="${esc(card.track)}" data-deploy-title="${esc(card.title)}" data-deploy-override="${overrideJson}" data-mutating="1" data-tip="${isRel ? '강화된 Release 확인 모달(체크리스트·확인 문구·롤백 가이드)을 거쳐 실행합니다.' : 'Dev 개발 환경 대상으로 즉시 실행합니다.'}" type="button">${isRel ? '⚠ 실행 검토' : '▶ 실행'}</button>
          <button class="btn sm" data-deploy-add="${esc(card.kind)}" data-deploy-track="${esc(card.track)}" data-deploy-title="${esc(card.title)}" data-deploy-override="${overrideJson}" data-tip="현재 파라미터와 함께 하단 [파이프라인 편집기]에 추가합니다." type="button">+ 파이프라인</button>
        </div>
      </div>
    `;
  }).join('');
  applyReadOnlyGuards();
}

function renderDualActionTiles(containerId, kinds) {
  const el = $(containerId);
  if (!el) return;
  el.innerHTML = kinds.map((kind) => {
    const spec = WB.stepMap.get(kind);
    if (!spec) return '';
    const tipText = [
      spec.description,
      spec.workflowFile ? `워크플로우: .github/workflows/${spec.workflowFile}` : '',
      `예상 소요: ~${fmtSec(spec.etaSec)}`,
    ].filter(Boolean).join('\n');
    return `
      <div class="job-tile ${spec.destructive ? 'destructive' : ''}">
        <div class="job-tile-top">
          <div class="job-tile-head">
            <div class="job-tile-title">
              <span>${esc(spec.shortLabel || spec.label)}</span>
              <span class="info-tip" tabindex="0" data-tip="${esc(tipText)}">ⓘ</span>
            </div>
            <span class="pill nodot ${spec.destructive ? 'err' : spec.mutatesCloud ? 'info' : 'ok'}">${spec.destructive ? '주의' : spec.mutatesCloud ? 'Cloud' : 'Local'}</span>
          </div>
          <div class="job-tile-meta">
            <span class="pill nodot info" data-tip="이 단계의 예상 소요 시간입니다.">예상 ~${fmtSec(spec.etaSec)}</span>
            ${spec.workflowFile ? `<span>· ${esc(spec.workflowFile)}</span>` : ''}
          </div>
        </div>
        <div class="job-tile-actions">
          <button class="btn sm ${spec.destructive ? 'warn' : 'primary'}" data-tile-run="${esc(kind)}" data-mutating="1" data-tip="${esc(spec.description)}\n클릭하면 단독 작업으로 즉시 실행합니다." type="button">▶ 실행</button>
          <button class="btn sm" data-tile-add="${esc(kind)}" data-tip="현재 입력된 파라미터와 함께 하단 [파이프라인 편집기]에 자동 단계 배치로 추가합니다." type="button">+ 파이프라인</button>
        </div>
      </div>
    `;
  }).join('');
  applyReadOnlyGuards();
}

function renderMonitorPanel() {
  const m = WB.monitor;
  if (!m) return;

  // Header metadata
  const repoMeta = $('repo-meta');
  if (repoMeta) {
    repoMeta.textContent = `${m.git?.branch || '—'} @ ${m.git?.shortCommit || '—'} · ${m.githubRepo}`;
  }
  const cbRef = $('cb-ref-badge');
  if (cbRef) cbRef.textContent = `Ref: ${WB.globalRef}`;

  // Global ref dropdown
  const refSel = $('global-ref-select');
  if (refSel) {
    const branches = (m.refs?.branches || []).map((b) => b.name);
    const ordered = [...new Set(['PlayHub-Platform', m.git?.branch, ...branches].filter(Boolean))];
    const sig = ordered.join('|');
    if (refSel.dataset.sig !== sig) {
      refSel.dataset.sig = sig;
      refSel.innerHTML = ordered.map((b) => `<option value="${esc(b)}">${esc(b)}</option>`).join('');
    }
    refSel.value = ordered.includes(WB.globalRef) ? WB.globalRef : ordered[0] || 'PlayHub-Platform';
    WB.globalRef = refSel.value;
  }

  // Preflight CLI Pill
  const tools = m.tools || [];
  const okTools = tools.filter((t) => t.ok).length;
  const pf = $('preflight-pill');
  if (pf) {
    pf.textContent = `CLI ${okTools}/${tools.length} 준비`;
    pf.className = `pill ${okTools >= 4 ? 'ok' : 'warn'}`;
  }

  // KPI strip
  const devEp = (m.liveEndpoints || []).find((e) => e.id === 'dev-hub');
  const stageEp = (m.liveEndpoints || []).find((e) => e.id === 'stage-hub');
  const latestRun = (m.gha?.runs || [])[0];
  const kpi = $('monitor-kpi-grid');
  if (kpi) {
    kpi.innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">Dev Cloud Run 상태</div>
        <div class="kpi-val">
          <span class="pill ${devEp?.ok ? 'ok' : 'err'}">${devEp?.ok ? 'HEALTHY' : 'OFFLINE'}</span>
          <span>${devEp?.latencyMs ? `${devEp.latencyMs}ms` : '—'}</span>
        </div>
        <div class="kpi-sub">${esc(devEp?.buildId || devEp?.error || '미확인')}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Stage 슬롯 (0% 카나리)</div>
        <div class="kpi-val">
          <span class="pill ${stageEp?.ok ? 'ok' : 'warn'}">${stageEp?.ok ? 'READY' : 'UNREACHABLE'}</span>
          <span>${stageEp?.latencyMs ? `${stageEp.latencyMs}ms` : '—'}</span>
        </div>
        <div class="kpi-sub">${esc(stageEp?.buildCode || stageEp?.error || '—')}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">최신 GitHub Actions</div>
        <div class="kpi-val">
          <span class="pill ${statusPillClass(latestRun?.conclusion || latestRun?.status)}">${esc(statusLabelKo(latestRun?.conclusion || latestRun?.status || '—'))}</span>
          <span style="font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(latestRun?.name || '없음')}</span>
        </div>
        <div class="kpi-sub">${latestRun ? `${esc(latestRun.branch)} @ ${esc(latestRun.sha)}` : esc(m.gha?.error || '—')}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">작업 큐 · 오늘 데일리</div>
        <div class="kpi-val">
          <span class="pill ${statusPillClass(m.briefing?.verdict)}">${esc(m.briefing?.verdict || '—')}</span>
          <span>실행중 ${WB.queue?.runningCount || 0}건</span>
        </div>
        <div class="kpi-sub">KST ${esc(m.briefing?.todayKst || '')} · 프리뷰 ${(m.previews || []).filter((p) => p.alive).length}개 활성</div>
      </div>
    `;
  }

  // Live Endpoints Grid
  const epGrid = $('live-endpoints-grid');
  if (epGrid) {
    epGrid.innerHTML = (m.liveEndpoints || []).map((ep) => {
      const epTip = [
        `URL: ${ep.baseUrl}`,
        `Build ID: ${ep.buildId || '—'}`,
        `Build Code: ${ep.buildCode || '—'}`,
        `Channel: ${ep.channel || ep.env} · Policy: ${ep.updatePolicy || '—'}`,
        ep.error ? `오류: ${ep.error}` : `응답: HTTP ${ep.status} (${ep.latencyMs}ms)`,
      ].join('\n');
      return `
      <div class="env-card">
        <div class="env-card-head">
          <strong style="display:inline-flex;align-items:center;gap:5px;">
            <span>${esc(ep.name)}</span>
            <span class="info-tip" tabindex="0" data-tip="${esc(epTip)}">ⓘ</span>
          </strong>
          <span class="pill ${ep.ok ? 'ok' : 'err'}">${ep.ok ? `${ep.status} · ${ep.latencyMs}ms` : esc(ep.error || 'FAIL')}</span>
        </div>
        <div class="env-card-meta">
          <div>Code: <strong>${esc(ep.buildCode || '—')}</strong></div>
          <div>Policy: <strong>${esc(ep.updatePolicy || '—')}</strong></div>
        </div>
        <div class="job-tile-actions">
          <button class="btn sm primary" data-live-smoke-run="${esc(ep.baseUrl)}" data-live-smoke-env="${esc(ep.env)}" data-mutating="1" data-tip="대상 URL의 /api/version, /api/session, /api/billing, /api/store, /forge/api/session을 일괄 HTTP 스모크 검증합니다." type="button">▶ 스모크</button>
          <button class="btn sm" data-live-smoke-add="${esc(ep.baseUrl)}" data-live-smoke-env="${esc(ep.env)}" data-tip="배포 후 사후 검증 스텝으로 하단 [파이프라인 편집기]에 추가합니다." type="button">+ 파이프라인</button>
        </div>
      </div>
    `;
    }).join('');
  }

  // GitHub Actions Runs Table
  const wfFilter = $('gha-workflow-filter');
  const runs = m.gha?.runs || [];
  if (wfFilter) {
    const names = [...new Set(runs.map((r) => r.name).filter(Boolean))];
    const prevVal = WB.ghaWorkflowFilter;
    wfFilter.innerHTML = ['<option value="">전체 워크플로우</option>', ...names.map((n) => `<option value="${esc(n)}" ${n === prevVal ? 'selected' : ''}>${esc(n)}</option>`)].join('');
  }
  const tbody = $('gha-runs-tbody');
  if (tbody) {
    const filtered = WB.ghaWorkflowFilter ? runs.filter((r) => r.name === WB.ghaWorkflowFilter) : runs;
    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="muted">${esc(m.gha?.error || '조회된 GitHub Actions 실행 이력이 없습니다.')}</td></tr>`;
    } else {
      tbody.innerHTML = filtered.map((r) => {
        const st = r.status === 'completed' ? (r.conclusion || 'completed') : r.status;
        const rowTip = [
          `${r.name} #${r.runNumber}`,
          `커밋: ${r.commitMessage || '—'}`,
          `이벤트: ${r.event || '—'} · 실행자: ${r.actor || '—'}`,
          `브랜치: ${r.branch} @ ${r.sha}`,
        ].join('\n');
        return `
          <tr class="clickable" data-gha-run="${esc(r.id)}" data-gha-name="${esc(r.name)}" data-gha-url="${esc(r.htmlUrl || '')}" data-tip="${esc(rowTip)}">
            <td><strong>${esc(r.name)}</strong> <span class="small mono muted">#${esc(r.runNumber)}</span></td>
            <td><span class="pill ${statusPillClass(st)}">${esc(statusLabelKo(st))}</span></td>
            <td class="mono small">${esc(r.branch)} <code>${esc(r.sha)}</code></td>
            <td class="small mono">${fmtTimeShort(r.createdAt)}</td>
            <td><a class="btn sm ghost" href="${esc(r.htmlUrl || '#')}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">열기</a></td>
          </tr>
        `;
      }).join('');
    }
  }

  // Morning Briefing
  const bv = $('briefing-verdict-pill');
  if (bv) {
    bv.textContent = m.briefing?.verdict || '—';
    bv.className = `pill ${statusPillClass(m.briefing?.verdict)}`;
  }
  const bd = $('briefing-date-meta');
  if (bd) bd.textContent = `KST ${m.briefing?.todayKst || ''} · 마지막 ${m.briefing?.manifestDate || '없음'}`;
  const bBody = $('briefing-body');
  if (bBody) {
    const runId = m.briefing?.runId;
    const acts = (m.briefing?.actions || []).map((a) => `<li>${esc(a)}</li>`).join('');
    const fails = (m.briefing?.failingStages || []).map((f) => {
      const logUrl = runId && f.logFile ? `/runs/${encodeURIComponent(runId)}/${f.logFile.split('/').map(encodeURIComponent).join('/')}` : null;
      return `<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-top:6px;padding:6px 8px;background:var(--err-bg);border:1px solid var(--err-bd);border-radius:7px;">
        <div class="small"><code>${esc(f.id)}</code> <strong>${esc(f.title)}</strong> — ${esc(f.lastLine || f.message)}</div>
        ${logUrl ? `<a class="btn sm" href="${esc(logUrl)}" target="_blank" rel="noopener noreferrer" data-tip="실패한 스테이지 로그 원문을 새 탭에서 엽니다.">로그 열기</a>` : ''}
      </div>`;
    }).join('');
    const repLink = runId
      ? `<div style="margin-top:8px;"><a class="btn sm ghost" href="/runs/${encodeURIComponent(runId)}/DAILY_REPORT.html" target="_blank" rel="noopener noreferrer" data-tip="최신 데일리 빌드 전체 HTML 리포트를 엽니다.">전체 DAILY_REPORT.html 열기</a></div>`
      : '';
    bBody.innerHTML = `<ul style="margin:0;padding-left:18px;">${acts || '<li>액션 없음</li>'}</ul>${fails}${repLink}`;
  }

  // Local Previews
  const lpBody = $('local-previews-body');
  if (lpBody) {
    const list = m.previews || [];
    if (!list.length) {
      lpBody.innerHTML = `<div class="muted small">실행 중인 로컬 격리 프리뷰가 없습니다. [배포 · 릴리스] 탭에서 시작할 수 있습니다.</div>`;
    } else {
      lpBody.innerHTML = list.map((p) => `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--bd-1);">
          <div>
            <span class="pill ${p.alive ? 'ok' : 'warn'}">${p.alive ? 'RUNNING' : esc(p.status || 'STOPPED')}</span>
            <strong class="mono small">${esc(p.runId)}</strong>
            ${p.urls?.user ? `<a class="small mono" href="${esc(p.urls.user)}" target="_blank" rel="noopener noreferrer">${esc(p.urls.user)}</a>` : ''}
          </div>
          <div style="display:flex;gap:4px;">
            <button class="btn sm" data-prev-act="stop" data-prev-id="${esc(p.runId)}" data-mutating="1" data-tip="실행 중인 로컬 프리뷰 서버 프로세스만 안전하게 중지합니다(체크아웃·로그 보존)." type="button">중지</button>
            <button class="btn sm err" data-prev-act="cleanup" data-prev-id="${esc(p.runId)}" data-mutating="1" data-tip="로컬 프리뷰 서버를 중지하고 임시 detached 워크트리와 데이터를 모두 정리합니다." type="button">정리</button>
          </div>
        </div>
      `).join('');
    }
  }
}

function renderEnvRefsPanel() {
  const m = WB.monitor;
  if (!m) return;

  const tg = $('toolchain-grid');
  if (tg) {
    tg.innerHTML = (m.tools || []).map((t) => `
      <div class="env-card">
        <div class="env-card-head">
          <strong>${esc(t.label)}</strong>
          <span class="pill ${t.ok ? 'ok' : t.warn ? 'warn' : 'err'}">${t.ok ? 'READY' : t.warn ? 'AUTH' : 'MISSING'}</span>
        </div>
        <div class="small mono muted">${esc(t.detail || '—')}</div>
      </div>
    `).join('');
  }

  const rt = $('git-refs-tbody');
  if (rt) {
    const rows = [];
    for (const b of (m.refs?.branches || []).slice(0, 12)) {
      const tip = `${b.name} (${b.shortCommit})\n${b.subject || ''}`;
      rows.push(`
        <tr data-tip="${esc(tip)}">
          <td class="mono"><strong>${esc(b.name)}</strong> <code>${esc(b.shortCommit)}</code></td>
          <td><button class="btn sm" data-pick-ref="${esc(b.name)}" data-pick-sha="${esc(b.shortCommit)}" data-tip="이 브랜치를 기본 Git Ref로, sha-${esc(b.shortCommit)}를 배포 이미지 태그로 반영합니다." type="button">선택</button></td>
        </tr>
      `);
    }
    for (const c of (m.refs?.commits || []).slice(0, 10)) {
      const tip = `${c.shortCommit} (${c.author})\n${c.subject || ''}`;
      rows.push(`
        <tr data-tip="${esc(tip)}">
          <td class="mono"><code>${esc(c.shortCommit)}</code> <span class="small muted">${esc(c.author)}</span></td>
          <td><button class="btn sm ghost" data-pick-ref="${esc(c.shortCommit)}" data-pick-sha="${esc(c.shortCommit)}" data-tip="이 커밋 SHA(${esc(c.shortCommit)})를 기본 Ref와 이미지 태그에 적용합니다." type="button">SHA 적용</button></td>
        </tr>
      `);
    }
    rt.innerHTML = rows.join('') || '<tr><td colspan="2" class="muted">Git 이력 없음</td></tr>';
  }

  const dt = $('daily-builds-tbody');
  if (dt) {
    const builds = m.dailyBuilds || [];
    if (!builds.length) {
      dt.innerHTML = '<tr><td colspan="4" class="muted">데일리 빌드 이력이 없습니다.</td></tr>';
    } else {
      dt.innerHTML = builds.map((b) => {
        const rep = b.reportFile ? `<a href="/runs/${encodeURIComponent(b.dirName)}/${encodeURIComponent(b.reportFile)}" target="_blank" rel="noopener noreferrer">HTML</a>` : '—';
        const js = `<a href="/runs/${encodeURIComponent(b.dirName)}/${encodeURIComponent(b.manifestFile)}" target="_blank" rel="noopener noreferrer">JSON</a>`;
        const bTip = `Run ID: ${b.runId}\n아카이브: ${b.archiveStatus}\n브랜치: ${b.branch} (${b.commit})\n완료: ${b.finishedAt || '—'}`;
        return `
          <tr data-tip="${esc(bTip)}">
            <td class="mono small"><strong>${esc(b.runId)}</strong></td>
            <td><span class="pill ${statusPillClass(b.overallStatus)}">${esc(b.overallStatus)}</span></td>
            <td class="mono small"><code>${esc(b.commit)}</code></td>
            <td class="small">${rep} · ${js}</td>
          </tr>
        `;
      }).join('');
    }
  }
}

function renderActivityPane() {
  const el = $('activity-list');
  if (!el) return;
  const list = [...(WB.activity || [])].reverse();
  if (!list.length) {
    el.innerHTML = '<div class="muted small" style="padding:10px;">기록된 활동 이벤트가 없습니다.</div>';
    return;
  }
  el.innerHTML = list.map((a) => `
    <div style="display:flex;justify-content:space-between;gap:8px;padding:6px 8px;background:var(--dock-col);border:1px solid var(--bd-1);border-radius:7px;">
      <div>
        <span class="pill nodot info">${esc(a.tool)}</span>
        <strong style="margin-left:6px;">${esc(a.summary)}</strong>
      </div>
      <span class="small mono muted">${fmtTimeShort(a.ts)}</span>
    </div>
  `).join('');
}

async function openGhaRunDetail(runId, runName, htmlUrl) {
  setActiveDock('gha-detail');
  $('gha-detail-title').textContent = `${runName} (#${runId})`;
  $('gha-detail-meta').textContent = 'Job · Step 로딩 중...';
  const ext = $('gha-detail-ext');
  if (ext) {
    ext.href = htmlUrl || '#';
    ext.style.display = htmlUrl ? 'inline-flex' : 'none';
  }
  const body = $('gha-detail-body');
  body.innerHTML = '<div class="muted small">GitHub Actions API에서 Job/Step 상태를 가져오는 중...</div>';

  try {
    const data = await apiJson(`/api/monitor/gha-run/${encodeURIComponent(runId)}`);
    if (!data.ok) {
      $('gha-detail-meta').textContent = data.error || '조회 실패';
      body.innerHTML = `<div class="muted small">${esc(data.error || '조회할 수 없습니다.')}</div>`;
      return;
    }
    $('gha-detail-meta').textContent = `${data.jobs.length}개 Job · ${fmtTimeShort(data.checkedAt)}`;
    body.innerHTML = data.jobs.map((j) => {
      const st = j.status === 'completed' ? (j.conclusion || 'completed') : j.status;
      const steps = (j.steps || []).map((s) => {
        const sst = s.status === 'completed' ? (s.conclusion || 'completed') : s.status;
        return `<span class="gha-step-pill"><span class="pill ${statusPillClass(sst)}" style="padding:1px 5px;">${esc(s.number)}</span> ${esc(s.name)}</span>`;
      }).join('');
      return `
        <div class="env-card">
          <div class="env-card-head">
            <strong>${esc(j.name)}</strong>
            <span class="pill ${statusPillClass(st)}">${esc(statusLabelKo(st))}</span>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:5px;">${steps || '<span class="muted small">스텝 없음</span>'}</div>
        </div>
      `;
    }).join('');
  } catch (err) {
    body.innerHTML = `<div class="muted small">오류: ${esc(err.message)}</div>`;
  }
}

async function refreshAll(force = false) {
  try {
    const data = await apiJson(`/api/poll${force ? '?force=1' : ''}`);
    WB.access = data.access || WB.access;
    WB.steps = data.steps || [];
    WB.stepMap = new Map(WB.steps.map((s) => [s.kind, s]));
    WB.etaByKind = data.etaByKind || {};
    WB.presets = data.presets || [];
    WB.monitor = data.monitor || null;
    WB.queue = data.queue || WB.queue;
    WB.activity = data.activity || [];

    if (!PipeEditor.stages.length && !localStorage.getItem(PIPE_DRAFT_KEY)) {
      loadPipeDraftOrDefault();
    }

    renderMonitorPanel();
    renderDualActionTiles('cloud-build-tiles', CLOUD_BUILD_KINDS);
    renderDeployTrackCards('deploy-tiles-dev', DEV_DEPLOY_CARDS);
    renderDeployTrackCards('deploy-tiles-release', RELEASE_DEPLOY_CARDS);
    renderEnvRefsPanel();
    renderPipeBoard();
    renderJobQueue();
    renderActivityPane();
    applyReadOnlyGuards();

    const summary = $('dock-status-summary');
    if (summary) {
      summary.textContent = `실행중 ${WB.queue.runningCount} · 파이프라인 ${WB.queue.pipelines.length} · 갱신 ${fmtTimeShort(data.ts)}`;
    }
  } catch (err) {
    showSnackbar(`상태 갱신 오류: ${err.message}`);
  }
}

function wireSplitter() {
  const splitter = $('log-splitter');
  const body = $('log-body');
  if (!splitter || !body) return;
  const saved = Number(localStorage.getItem('playhub_devops_dock_height'));
  if (Number.isFinite(saved) && saved >= 120 && saved <= 650) {
    body.style.height = `${saved}px`;
  }
  let dragging = false;
  let startY = 0;
  let startH = 270;

  splitter.addEventListener('pointerdown', (ev) => {
    dragging = true;
    startY = ev.clientY;
    startH = body.getBoundingClientRect().height;
    splitter.classList.add('dragging');
    splitter.setPointerCapture(ev.pointerId);
  });
  splitter.addEventListener('pointermove', (ev) => {
    if (!dragging) return;
    const maxH = Math.round(window.innerHeight * 0.72);
    const nextH = Math.max(120, Math.min(maxH, startH + (startY - ev.clientY)));
    body.style.height = `${nextH}px`;
  });
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    splitter.classList.remove('dragging');
    localStorage.setItem('playhub_devops_dock_height', String(Math.round(body.getBoundingClientRect().height)));
  };
  splitter.addEventListener('pointerup', endDrag);
  splitter.addEventListener('pointercancel', endDrag);
  splitter.addEventListener('dblclick', () => {
    body.style.height = '270px';
    localStorage.setItem('playhub_devops_dock_height', '270');
  });
}

function wireGlobalEvents() {
  $('top-tabs')?.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.top-tab');
    if (btn) setActiveTab(btn.dataset.tab);
  });
  $('log-tabs')?.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.log-tab');
    if (btn) setActiveDock(btn.dataset.dock);
  });
  $('btn-theme-toggle')?.addEventListener('click', cycleTheme);
  $('btn-refresh')?.addEventListener('click', () => refreshAll(true));
  $('btn-probe-all-live')?.addEventListener('click', () => refreshAll(true));
  $('btn-refresh-gha')?.addEventListener('click', () => refreshAll(true));
  $('btn-recheck-tools')?.addEventListener('click', () => refreshAll(true));

  $('global-ref-select')?.addEventListener('change', (ev) => {
    WB.globalRef = ev.target.value;
    const cbRef = $('cb-ref-badge');
    if (cbRef) cbRef.textContent = `Ref: ${WB.globalRef}`;
    showSnackbar(`기본 Git Ref를 '${WB.globalRef}'(으)로 전환했습니다.`);
  });

  $('global-dryrun-check')?.addEventListener('change', (ev) => {
    WB.dryRun = Boolean(ev.target.checked);
    updateDryRunUi();
    showSnackbar(WB.dryRun ? 'Dry-Run 안전 모드 활성화 (클라우드 변경 없음)' : 'LIVE 실행 모드 활성화 (실제 워크플로우 실행)');
  });

  $('gha-workflow-filter')?.addEventListener('change', (ev) => {
    WB.ghaWorkflowFilter = ev.target.value;
    renderMonitorPanel();
  });

  // Delegated clicks inside main-scroll (tiles, live smoke, GHA rows, git refs, previews)
  $('main-scroll')?.addEventListener('click', async (ev) => {
    const depRun = ev.target.closest('[data-deploy-run]');
    if (depRun) {
      const kind = depRun.dataset.deployRun;
      const track = depRun.dataset.deployTrack;
      const title = depRun.dataset.deployTitle;
      let ov = {};
      try { ov = JSON.parse(depRun.dataset.deployOverride || '{}'); } catch { ov = {}; }
      const params = { ...collectParamsForKind(kind), ...ov };
      await runStandaloneStep(kind, params, title, track);
      return;
    }
    const depAdd = ev.target.closest('[data-deploy-add]');
    if (depAdd) {
      const kind = depAdd.dataset.deployAdd;
      const title = depAdd.dataset.deployTitle;
      let ov = {};
      try { ov = JSON.parse(depAdd.dataset.deployOverride || '{}'); } catch { ov = {}; }
      const params = { ...collectParamsForKind(kind), ...ov };
      addJobToPipeline(kind, params, title);
      return;
    }
    const dFilter = ev.target.closest('[data-dtrack-filter]');
    if (dFilter) {
      const mode = dFilter.dataset.dtrackFilter;
      const devCard = $('deploy-track-dev');
      const relCard = $('deploy-track-release');
      if (devCard) devCard.style.display = mode === 'release' ? 'none' : 'flex';
      if (relCard) relCard.style.display = mode === 'dev' ? 'none' : 'flex';
      return;
    }
    const runBtn = ev.target.closest('[data-tile-run]');
    if (runBtn) {
      await runStandaloneStep(runBtn.dataset.tileRun);
      return;
    }
    const addBtn = ev.target.closest('[data-tile-add]');
    if (addBtn) {
      const kind = addBtn.dataset.tileAdd;
      const params = collectParamsForKind(kind);
      addJobToPipeline(kind, params);
      return;
    }
    const smokeRun = ev.target.closest('[data-live-smoke-run]');
    if (smokeRun) {
      await runStandaloneStep('live_smoke_verify', {
        envName: smokeRun.dataset.liveSmokeEnv,
        baseUrl: smokeRun.dataset.liveSmokeRun,
      }, `라이브 스모크 (${smokeRun.dataset.liveSmokeEnv})`);
      return;
    }
    const smokeAdd = ev.target.closest('[data-live-smoke-add]');
    if (smokeAdd) {
      addJobToPipeline('live_smoke_verify', {
        envName: smokeAdd.dataset.liveSmokeEnv,
        baseUrl: smokeAdd.dataset.liveSmokeAdd,
      }, `라이브 스모크 (${smokeAdd.dataset.liveSmokeEnv})`);
      return;
    }
    const ghaRow = ev.target.closest('[data-gha-run]');
    if (ghaRow) {
      await openGhaRunDetail(ghaRow.dataset.ghaRun, ghaRow.dataset.ghaName, ghaRow.dataset.ghaUrl);
      return;
    }
    const pickRef = ev.target.closest('[data-pick-ref]');
    if (pickRef) {
      const ref = pickRef.dataset.pickRef;
      const sha = pickRef.dataset.pickSha;
      WB.globalRef = ref;
      if ($('plan-ref-input')) $('plan-ref-input').value = ref;
      if ($('dep-image-tag') && sha) $('dep-image-tag').value = `sha-${sha}`;
      const cbRef = $('cb-ref-badge');
      if (cbRef) cbRef.textContent = `Ref: ${ref}`;
      showSnackbar(`Ref='${ref}', 이미지 태그='sha-${sha}' 반영됨`);
      return;
    }
    const prevBtn = ev.target.closest('[data-prev-act]');
    if (prevBtn) {
      try {
        await apiJson(`/api/previews/${encodeURIComponent(prevBtn.dataset.prevId)}/${prevBtn.dataset.prevAct}`, { method: 'POST', body: '{}' });
        showSnackbar(`로컬 프리뷰 ${prevBtn.dataset.prevAct} 완료`);
        await refreshAll(true);
      } catch (err) {
        showSnackbar(`프리뷰 제어 실패: ${err.message}`);
      }
    }
  });

  $('btn-run-nightly-archive')?.addEventListener('click', () => {
    addJobToPipeline('local_nightly_archive', { fallbackLocalDeterministic: false, skipArchive: false, prune: true });
  });

  $('btn-briefing-run-daily')?.addEventListener('click', () => {
    runStandaloneStep('local_nightly_archive', {
      fallbackLocalDeterministic: true,
      skipArchive: true,
      prune: false,
    }, '오늘 로컬 데일리 CI + 브리핑 갱신');
  });

  $('btn-gen-plan')?.addEventListener('click', async () => {
    try {
      const plan = await apiJson('/api/plan/manual', {
        method: 'POST',
        body: JSON.stringify({
          ref: $('plan-ref-input')?.value?.trim() || 'HEAD',
          buildTarget: $('plan-build-target')?.value || 'github-actions',
          testTarget: $('plan-test-target')?.value || 'dev-tag',
          localBasePort: Number($('plan-port-input')?.value) || 18280,
        }),
      });
      $('manual-plan-output').textContent = JSON.stringify(plan, null, 2);
      showSnackbar(`수동 빌드 플랜 생성됨 (${plan.runId})`);
    } catch (err) {
      $('manual-plan-output').textContent = `ERROR: ${err.message}`;
    }
  });

  // Dev Track Guard Toggles (Default OFF for fast dev iteration)
  $('dev-destructive-guard-check')?.addEventListener('change', (ev) => {
    WB.devDestructiveGuard = Boolean(ev.target.checked);
    updateReleaseGuardTogglesUi();
    showSnackbar(WB.devDestructiveGuard
      ? 'Dev 파괴적 액션 보호 ON (체크리스트 + 확인 문구 적용)'
      : 'Dev 파괴적 액션 보호 OFF (빠른 개발 실행)');
  });

  $('dev-warn-popup-check')?.addEventListener('change', (ev) => {
    WB.devWarnPopup = Boolean(ev.target.checked);
    updateReleaseGuardTogglesUi();
    showSnackbar(WB.devWarnPopup
      ? 'Dev 경고 안내 팝업 ON'
      : 'Dev 경고 안내 팝업 OFF');
  });

  // Release Track Guard Toggles (Default ON for Release safety)
  $('rel-destructive-guard-check')?.addEventListener('change', (ev) => {
    WB.releaseDestructiveGuard = Boolean(ev.target.checked);
    updateReleaseGuardTogglesUi();
    showSnackbar(WB.releaseDestructiveGuard
      ? 'Release 파괴적 액션 보호 ON (체크리스트 + 확인 문구 필수)'
      : '⚠ Release 파괴적 액션 보호 OFF (체크리스트·문구 입력 생략)');
  });

  $('rel-warn-popup-check')?.addEventListener('change', (ev) => {
    WB.releaseWarnPopup = Boolean(ev.target.checked);
    updateReleaseGuardTogglesUi();
    showSnackbar(WB.releaseWarnPopup
      ? 'Release 경고 안내 팝업 ON (영향 범위·롤백 가이드 표시)'
      : '⚠ Release 경고 안내 팝업 OFF (일반 안내 팝업 생략)');
  });

  // Reinforced Release Guard Modal + Rollback Guide Modal
  $('btn-open-dev-rollback-guide')?.addEventListener('click', openRollbackGuideModal);
  $('btn-open-rollback-guide')?.addEventListener('click', openRollbackGuideModal);
  $('btn-rg-rollback-guide')?.addEventListener('click', openRollbackGuideModal);
  $('btn-rg-close')?.addEventListener('click', () => $('release-guard-modal')?.close());
  $('btn-rg-cancel')?.addEventListener('click', () => $('release-guard-modal')?.close());
  document.querySelectorAll('.rg-chk').forEach((chk) => {
    chk.addEventListener('change', updateReleaseGuardButtonState);
  });
  $('rg-phrase-input')?.addEventListener('input', updateReleaseGuardButtonState);
  $('btn-rg-confirm')?.addEventListener('click', async () => {
    $('release-guard-modal')?.close();
    const fn = WB.pendingLiveAction;
    WB.pendingLiveAction = null;
    if (typeof fn === 'function') await fn();
  });

  $('btn-rbg-close')?.addEventListener('click', () => $('rollback-guide-modal')?.close());
  $('btn-rbg-ok')?.addEventListener('click', () => $('rollback-guide-modal')?.close());
  $('btn-rbg-focus-rollback')?.addEventListener('click', () => {
    $('rollback-guide-modal')?.close();
    $('release-guard-modal')?.close();
    setActiveTab('deploy');
    const relCard = $('deploy-track-release');
    if (relCard) relCard.style.display = 'flex';
    const inp = $('dep-rb-rev');
    if (inp) {
      inp.scrollIntoView({ behavior: 'smooth', block: 'center' });
      inp.focus();
    }
    showSnackbar('롤백 리비전명 입력란으로 이동했습니다.');
  });
  $('rollback-guide-modal')?.addEventListener('click', (ev) => {
    const copyBtn = ev.target.closest('[data-copy-cmd]');
    if (!copyBtn) return;
    const text = $(copyBtn.dataset.copyCmd)?.textContent?.trim();
    if (!text) return;
    navigator.clipboard?.writeText(text).then(
      () => showSnackbar('명령어가 클립보드에 복사되었습니다.'),
      () => showSnackbar('복사에 실패했습니다.'),
    );
  });
}

async function boot() {
  applyTheme(localStorage.getItem('playhub_devops_theme') || 'claude-light');
  updateDryRunUi();
  updateReleaseGuardTogglesUi();
  initTooltipSystem();
  wireSplitter();
  wireGlobalEvents();
  wirePipeEditorEvents();
  wireJobQueueEvents();
  loadPipeDraftOrDefault();
  await refreshAll(true);
  connectSse();
  resetAdaptivePoll();
}

window.addEventListener('DOMContentLoaded', boot);
