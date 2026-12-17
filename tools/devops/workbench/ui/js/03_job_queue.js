// PlayHub DevOps Workbench — Job Queue, Run History & Live Filtered Log Viewer
// Mirrors OVDR Workbench 01_core_bridge.js queue & log filter architecture.

function matchesJobFilter(status) {
  const f = WB.jobFilter;
  if (f === 'all') return true;
  if (f === 'running') return status === 'running' || status === 'queued' || status === 'pending';
  return status === f;
}

function renderJobQueue() {
  const listEl = $('jq-list');
  if (!listEl) return;

  const jobs = WB.queue?.jobs || [];
  const pipelines = WB.queue?.pipelines || [];
  const standaloneJobs = jobs.filter((j) => !j.pipelineRunId);

  // Update badge & spinner indicator
  const runningCount = Number(WB.queue?.runningCount || 0) + Number(WB.queue?.runningPipelineCount || 0);
  const badge = $('jobs-tab-badge');
  if (badge) badge.textContent = String(pipelines.length + standaloneJobs.length);
  const ind = $('jobs-tab-ind');
  if (ind) ind.className = runningCount > 0 ? 'ltab-ind busy' : 'ltab-ind';

  // Filter counts across top-level entries (pipelines + standalone jobs)
  const topStatuses = [
    ...pipelines.map((p) => p.status),
    ...standaloneJobs.map((j) => j.status),
  ];
  const cnt = { all: topStatuses.length, running: 0, succeeded: 0, failed: 0, cancelled: 0 };
  for (const s of topStatuses) {
    if (s === 'running' || s === 'queued') cnt.running++;
    else if (s === 'succeeded') cnt.succeeded++;
    else if (s === 'failed') cnt.failed++;
    else if (s === 'cancelled') cnt.cancelled++;
  }
  for (const [k, v] of Object.entries(cnt)) {
    const el = $(`jf-cnt-${k}`);
    if (el) el.textContent = String(v);
  }

  const q = (WB.jobSearch || '').trim().toLowerCase();
  const entries = [];

  for (const p of pipelines) {
    if (!matchesJobFilter(p.status)) continue;
    if (q) {
      const hay = `${p.name} ${p.pipelineRunId} ${(p.nodes || []).map((n) => `${n.label} ${n.kind}`).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }
    entries.push({ type: 'pipeline', ts: p.createdAt || '', item: p });
  }

  const filteredStandalone = standaloneJobs.filter((j) => {
    if (!matchesJobFilter(j.status)) return false;
    if (!q) return true;
    return `${j.label} ${j.kind} ${j.jobId} ${j.stage || ''}`.toLowerCase().includes(q);
  });

  if (filteredStandalone.length) {
    entries.push({
      type: 'standalone-group',
      ts: filteredStandalone[0].createdAt || '',
      items: filteredStandalone,
    });
  }

  entries.sort((a, b) => String(b.ts).localeCompare(String(a.ts)));

  if (!entries.length) {
    listEl.innerHTML = `<div class="muted small" style="padding:14px;">표시할 작업 이력이 없습니다. 우측 상단의 <strong>⚡ DAG 스모크</strong>로 파이프라인 실행·로그·히스토리를 즉시 테스트해 보세요.</div>`;
    return;
  }

  // Preserve open state across refreshes
  const openIds = new Set();
  listEl.querySelectorAll('details.jq-run-group[open]').forEach((d) => {
    if (d.dataset.gid) openIds.add(d.dataset.gid);
  });

  const html = entries.map((entry, idx) => {
    if (entry.type === 'pipeline') {
      const p = entry.item;
      const gid = p.pipelineRunId;
      const isOpen = openIds.size ? openIds.has(gid) : idx === 0 || p.status === 'running';
      const stagesMap = new Map();
      for (const n of p.nodes || []) {
        const sIdx = Number.isInteger(n.uiStage) ? n.uiStage : Number.isInteger(n.stageIndex) ? n.stageIndex : 0;
        if (!stagesMap.has(sIdx)) stagesMap.set(sIdx, []);
        stagesMap.get(sIdx).push(n);
      }
      let pipeEtaTotal = 0;
      const laneHtml = [...stagesMap.entries()].sort((a, b) => a[0] - b[0]).map(([sIdx, nodes], colPos, arr) => {
        const isSeqStage = nodes.some((n) => n.stageMode === 'sequential');
        const enabledEtas = nodes.filter((n) => n.enabled !== false).map((n) => Number(WB.etaByKind[n.kind] ?? 15));
        const stageEta = enabledEtas.length ? Math.round(isSeqStage ? enabledEtas.reduce((a, b) => a + b, 0) : Math.max(...enabledEtas)) : 0;
        pipeEtaTotal += stageEta;
        const cards = nodes.map((n) => {
          const nEta = Number(WB.etaByKind[n.kind] ?? 15);
          const remSec = n.status === 'running' ? Math.max(0, Math.round(nEta - Number(n.elapsedSec || 0))) : null;
          const timeStr = n.status === 'running'
            ? `경과 ${fmtSec(n.elapsedSec || 0)} · 예상 ~${fmtSec(nEta)}${remSec > 0 ? ` (남은 ~${fmtSec(remSec)})` : ''}`
            : n.elapsedSec
              ? `소요 ${fmtSec(n.elapsedSec)} · 예상 ~${fmtSec(nEta)}`
              : `예상 ~${fmtSec(nEta)}`;
          return `
          <div class="pipe-job-card st-${esc(n.status)} ${n.enabled === false ? 'disabled' : ''}" style="cursor:default;">
            <div class="pipe-job-top">
              <span class="pipe-job-label">${esc(n.label)}</span>
              <span class="pill ${statusPillClass(n.status)}">${esc(statusLabelKo(n.status))}</span>
            </div>
            <div class="pipe-job-params">${esc(n.stage || '')} · ${esc(timeStr)}</div>
            <div class="prog-track"><div class="prog-fill ${statusPillClass(n.status)}" style="width:${n.progressPct || 0}%"></div></div>
            <div class="pipe-job-foot">
              <span class="small mono muted">${esc(n.kind)}</span>
              <div style="display:flex;gap:4px;">
                ${n.jobId ? `<button class="btn sm ghost" data-jq="log" data-id="${esc(n.jobId)}" data-tip="이 스텝의 전체 출력 로그를 Active Job 로그 탭에서 확인합니다." type="button">로그</button>` : ''}
                ${n.jobId && (n.status === 'running' || n.status === 'queued') ? `<button class="btn sm err" data-jq="cancel-job" data-id="${esc(n.jobId)}" data-mutating="1" data-tip="실행 중인 이 스텝 프로세스를 즉시 중단합니다." type="button">취소</button>` : ''}
              </div>
            </div>
          </div>
        `;
        }).join('');
        return `
          <div class="pipe-stage-col" style="flex:1 1 200px;min-width:180px;">
            <div class="pipe-stage-title" style="padding-bottom:4px;border-bottom:1px solid var(--bd-1);justify-content:space-between;">
              <span>Stage ${sIdx + 1} (${isSeqStage ? '순차' : '병렬'})</span>
              <span class="pill nodot info" data-tip="Stage ${sIdx + 1} 예상 소요 시간">예상 ~${fmtSec(stageEta)}</span>
            </div>
            <div class="pipe-jobs-list">${cards}</div>
          </div>
          ${colPos < arr.length - 1 ? '<div class="pipe-stage-gap" style="min-height:36px;">→</div>' : ''}
        `;
      }).join('');

      return `
        <details class="jq-run-group" data-gid="${esc(gid)}" ${isOpen ? 'open' : ''}>
          <summary>
            <div class="jq-run-meta">
              ${p.status === 'running' ? '<span class="ltab-ind busy"></span>' : ''}
              <span class="pill ${statusPillClass(p.status)}">${esc(statusLabelKo(p.status))}</span>
              <strong>${esc(p.name)}</strong>
              <span class="pill nodot ${p.dryRun ? 'ok' : 'err'}">${p.dryRun ? 'Dry-Run' : 'LIVE'}</span>
              <span class="small mono muted">${p.completedCount}/${p.enabledCount} 작업 · 소요 ${fmtSec(p.elapsedSec)} / 예상 ~${fmtSec(pipeEtaTotal)} · ${fmtTimeShort(p.createdAt)}</span>
            </div>
            <div class="jq-run-actions">
              <button class="btn sm" data-jq="inspect-pipe" data-id="${esc(gid)}" data-tip="이 히스토리 실행의 스테이지·노드 구성을 [파이프라인 편집기]로 복원해 수정하거나 다시 실행합니다." type="button">파이프라인 보기</button>
              <button class="btn sm" data-jq="retry-pipe" data-id="${esc(gid)}" data-mutating="1" data-tip="현재 상단 Dry-Run/LIVE 모드로 이 파이프라인을 동일 구성으로 재실행합니다." type="button">재실행</button>
              ${p.status === 'running' ? `<button class="btn sm err" data-jq="cancel-pipe" data-id="${esc(gid)}" data-mutating="1" data-tip="실행 중인 파이프라인과 모든 하위 작업을 즉시 취소합니다." type="button">전체 취소</button>` : ''}
            </div>
          </summary>
          <div class="prog-track"><div class="prog-fill ${statusPillClass(p.status)}" style="width:${p.progressPct || 0}%"></div></div>
          <div class="jq-run-lane"><div class="pipe-stages-host">${laneHtml}</div></div>
        </details>
      `;
    }

    // Standalone jobs group
    const gid = 'standalone-jobs';
    const isOpen = openIds.size ? openIds.has(gid) : idx === 0;
    const cards = entry.items.map((j) => {
      const jEta = Number(WB.etaByKind[j.kind] ?? 15);
      return `
      <div class="pipe-job-card st-${esc(j.status)}" style="cursor:default;">
        <div class="pipe-job-top">
          <span class="pipe-job-label">${esc(j.label)}</span>
          <span class="pill ${statusPillClass(j.status)}">${esc(statusLabelKo(j.status))}</span>
        </div>
        <div class="pipe-job-params">${esc(j.stage || '')} · ${j.elapsedSec == null ? "" : "소요 " + fmtSec(j.elapsedSec) + " · "}${j.kind.startsWith("game-") ? "" : "예상 ~" + fmtSec(jEta) + " · "}${fmtTimeShort(j.createdAt)}</div>
        <div class="prog-track"><div class="prog-fill ${statusPillClass(j.status)}" style="width:${j.progressPct || 0}%"></div></div>
        <div class="pipe-job-foot">
          <span class="pill nodot ${j.dryRun ? 'ok' : 'err'}">${j.dryRun ? 'Dry-Run' : 'LIVE'}</span>
          <div style="display:flex;gap:4px;">
            <button class="btn sm ghost" data-jq="log" data-id="${esc(j.jobId)}" data-tip="이 단독 작업의 로그를 Active Job 로그 탭에서 확인합니다." type="button">로그</button>
            <button class="btn sm ghost" data-jq="retry-job" data-id="${esc(j.jobId)}" data-mutating="1" data-tip="현재 상단 Dry-Run/LIVE 모드로 이 작업을 동일 파라미터로 재실행합니다." type="button">재실행</button>
            ${(j.status === 'running' || j.status === 'queued') ? `<button class="btn sm err" data-jq="cancel-job" data-id="${esc(j.jobId)}" data-mutating="1" data-tip="실행 중인 이 작업을 즉시 취소합니다." type="button">취소</button>` : ''}
          </div>
        </div>
      </div>
    `;
    }).join('');

    return `
      <details class="jq-run-group" data-gid="${gid}" ${isOpen ? 'open' : ''}>
        <summary>
          <div class="jq-run-meta">
            <span class="pill nodot">단독 실행 작업</span>
            <strong>${entry.items.length}건</strong>
          </div>
        </summary>
        <div class="jq-standalone-grid">${cards}</div>
      </details>
    `;
  }).join('');

  listEl.innerHTML = html;
  applyReadOnlyGuards();
}

async function openJobLogViewer(jobId) {
  if (!jobId) return;
  WB.selectedJobId = jobId;
  setActiveDock('active-log');
  const job = (WB.queue?.jobs || []).find((j) => j.jobId === jobId);
  const titleEl = $('active-log-title');
  if (titleEl) {
    titleEl.textContent = job ? `${job.label} (${job.jobId})` : jobId;
  }
  const ind = $('log-tab-ind');
  if (ind) ind.className = job && job.status === 'running' ? 'ltab-ind busy' : 'ltab-ind';

  try {
    const data = await apiJson(`/api/jobs/${encodeURIComponent(jobId)}/logs?tail=500`);
    WB.activeLogLines = Array.isArray(data.lines) ? data.lines : [];
    renderFilteredLogs();
  } catch (err) {
    WB.activeLogLines = [`ERROR: 로그 로드 실패 — ${err.message}`];
    renderFilteredLogs();
  }
}

function appendLiveSseLogLine(line) {
  WB.activeLogLines.push(String(line));
  if (WB.activeLogLines.length > 600) WB.activeLogLines.shift();
  renderFilteredLogs();
}

function renderFilteredLogs() {
  const view = $('log-view');
  const cnt = $('log-filter-count');
  const searchInp = $('log-search-input');
  if (!view) return;

  let lines = WB.activeLogLines || [];
  if (WB.logPreset === 'error') {
    lines = lines.filter((l) => /error|fail|fatal|exception|assert/i.test(l));
  } else if (WB.logPreset === 'warn') {
    lines = lines.filter((l) => /error|fail|fatal|warn|exception/i.test(l));
  } else if (WB.logPreset === 'gha') {
    lines = lines.filter((l) => /github-actions|workflow|gh\s/i.test(l));
  } else if (WB.logPreset === 'deploy') {
    lines = lines.filter((l) => /cloudrun|deploy|stage|canary|rollback|live-smoke|preview/i.test(l));
  }

  let rx = null;
  if (WB.logSearch.trim()) {
    try {
      rx = new RegExp(WB.logSearch.trim(), 'i');
      searchInp?.classList.remove('log-search-invalid');
    } catch {
      searchInp?.classList.add('log-search-invalid');
    }
  } else {
    searchInp?.classList.remove('log-search-invalid');
  }
  if (rx) lines = lines.filter((l) => rx.test(l));

  if (cnt) cnt.textContent = `${lines.length} / ${WB.activeLogLines.length} lines`;
  if (!lines.length) {
    view.textContent = WB.selectedJobId ? '(필터 조건에 일치하는 로그 라인이 없습니다)' : '작업 큐에서 [로그]를 클릭하면 실시간 스트리밍 로그가 여기에 표시됩니다.';
    return;
  }

  view.innerHTML = lines.map((l) => {
    const cls = /error|fail|fatal/i.test(l) ? 'log-line-err' : /warn/i.test(l) ? 'log-line-warn' : /pass|completed|ready|ok/i.test(l) ? 'log-line-ok' : '';
    return cls ? `<span class="${cls}">${esc(l)}</span>` : esc(l);
  }).join('\n');

  if (WB.logAutoScroll) {
    view.scrollTop = view.scrollHeight;
  }
}

function copyErrorLinesWithContext() {
  const all = WB.activeLogLines || [];
  const picked = new Set();
  all.forEach((line, idx) => {
    if (/error|fail|fatal|warn|exception|assert/i.test(line)) {
      if (idx > 0) picked.add(idx - 1);
      picked.add(idx);
      if (idx + 1 < all.length) picked.add(idx + 1);
    }
  });
  const text = [...picked].sort((a, b) => a - b).map((i) => all[i]).join('\n');
  if (!text) return showSnackbar('복사할 오류/경고 구간이 없습니다.');
  navigator.clipboard?.writeText(text).then(
    () => showSnackbar(`오류/경고 구간 ${picked.size}줄 복사 완료`),
    () => showSnackbar('클립보드 복사에 실패했습니다.'),
  );
}

function wireJobQueueEvents() {
  $('jobs-filter-chips')?.addEventListener('click', (ev) => {
    const chip = ev.target.closest('[data-jfilter]');
    if (!chip) return;
    WB.jobFilter = chip.dataset.jfilter;
    document.querySelectorAll('#jobs-filter-chips .filter-chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.jfilter === WB.jobFilter);
    });
    renderJobQueue();
  });

  $('jobs-search-input')?.addEventListener('input', (ev) => {
    WB.jobSearch = ev.target.value;
    renderJobQueue();
  });

  $('btn-jobs-expand')?.addEventListener('click', () => {
    document.querySelectorAll('#jq-list details.jq-run-group').forEach((d) => { d.open = true; });
  });
  $('btn-jobs-collapse')?.addEventListener('click', () => {
    document.querySelectorAll('#jq-list details.jq-run-group').forEach((d) => { d.open = false; });
  });
  $('btn-jobs-refresh')?.addEventListener('click', () => refreshAll(true));

  $('btn-jobs-smoke')?.addEventListener('click', async () => {
    const smokePreset = WB.presets.find((p) => p.id === 'p08_workbench_dag_smoke');
    if (!smokePreset) return showSnackbar('스모크 프리셋을 찾을 수 없습니다.');
    const nodes = stagesToBackendNodes(smokePreset.stages);
    const res = await apiJson('/api/pipelines/run', {
      method: 'POST',
      body: JSON.stringify({
        name: smokePreset.name,
        nodes,
        failFast: true,
        dryRun: true,
        maxParallel: 4,
      }),
    });
    WB.selectedPipelineRunId = res.pipeline.pipelineRunId;
    showSnackbar('DAG 스모크 파이프라인(3-Stage 병렬·순차) 실행 시작');
    await refreshAll(false);
  });

  $('jq-list')?.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-jq]');
    if (!btn) return;
    ev.preventDefault();
    ev.stopPropagation();
    const act = btn.dataset.jq;
    const id = btn.dataset.id;
    try {
      if (act === 'log') {
        await openJobLogViewer(id);
      } else if (act === 'inspect-pipe') {
        loadPipelineRunIntoEditor(id);
      } else if (act === 'cancel-job') {
        await apiJson(`/api/jobs/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: '{}' });
        showSnackbar('작업 취소 요청됨');
        await refreshAll(false);
      } else if (act === 'cancel-pipe') {
        await apiJson(`/api/pipelines/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: '{}' });
        showSnackbar('파이프라인 전체 취소 요청됨');
        await refreshAll(false);
      } else if (act === 'retry-job') {
        await apiJson(`/api/jobs/${encodeURIComponent(id)}/retry`, { method: 'POST', body: JSON.stringify({ dryRun: WB.dryRun }) });
        showSnackbar('작업을 재실행합니다.');
        await refreshAll(false);
      } else if (act === 'retry-pipe') {
        const res = await apiJson(`/api/pipelines/${encodeURIComponent(id)}/retry`, { method: 'POST', body: JSON.stringify({ dryRun: WB.dryRun }) });
        WB.selectedPipelineRunId = res.pipeline.pipelineRunId;
        showSnackbar('파이프라인을 재실행합니다.');
        await refreshAll(false);
      }
    } catch (err) {
      showSnackbar(`요청 실패: ${err.message}`);
    }
  });

  // Log Filter Bar
  $('log-filter-bar')?.addEventListener('click', (ev) => {
    const chip = ev.target.closest('[data-lpreset]');
    if (!chip) return;
    WB.logPreset = chip.dataset.lpreset;
    document.querySelectorAll('#log-filter-bar .filter-chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.lpreset === WB.logPreset);
    });
    renderFilteredLogs();
  });

  $('log-search-input')?.addEventListener('input', (ev) => {
    WB.logSearch = ev.target.value;
    renderFilteredLogs();
  });

  $('btn-log-autoscroll')?.addEventListener('click', () => {
    WB.logAutoScroll = !WB.logAutoScroll;
    $('btn-log-autoscroll').textContent = WB.logAutoScroll ? '자동 스크롤 ON' : '자동 스크롤 OFF';
  });

  $('btn-log-copy-errors')?.addEventListener('click', copyErrorLinesWithContext);
}
