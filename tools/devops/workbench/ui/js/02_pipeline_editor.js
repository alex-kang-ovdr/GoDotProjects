// PlayHub DevOps Workbench — Left-to-Right Stage-Column DAG Pipeline Editor
// Mirrors OVDR Workbench 03_pipeline_board.js: DnD cards/stages/gaps, parallel/sequential toggle,
// smart phase auto-placement, duplicate guard, inline parameter modal, preset CRUD & live run status.

const PIPE_DRAFT_KEY = 'playhub_devops_pipeline_draft_v1';

const PipeEditor = {
  presetId: '',
  name: '[P01] Dev 풀 배포 + 라이브 스모크 검증',
  failFast: true,
  stages: [],
  jobSeq: 10,
  stageSeq: 10,
  dirty: false,
  dragPayload: null,
  pendingDup: null,
  editingRef: null, // { stageIdx, jobIdx }
};

function cloneObj(o) {
  return JSON.parse(JSON.stringify(o));
}

function savePipeDraft() {
  try {
    localStorage.setItem(PIPE_DRAFT_KEY, JSON.stringify({
      presetId: PipeEditor.presetId,
      name: PipeEditor.name,
      failFast: PipeEditor.failFast,
      stages: PipeEditor.stages,
      jobSeq: PipeEditor.jobSeq,
      stageSeq: PipeEditor.stageSeq,
    }));
  } catch { /* ignore */ }
}

function loadPipeDraftOrDefault() {
  try {
    const raw = localStorage.getItem(PIPE_DRAFT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.stages) && parsed.stages.length) {
        PipeEditor.presetId = parsed.presetId || '';
        PipeEditor.name = parsed.name || '커스텀 파이프라인';
        PipeEditor.failFast = parsed.failFast !== false;
        PipeEditor.stages = parsed.stages;
        PipeEditor.jobSeq = Number(parsed.jobSeq) || 20;
        PipeEditor.stageSeq = Number(parsed.stageSeq) || 20;
        PipeEditor.dirty = false;
        return;
      }
    }
  } catch { /* ignore */ }

  if (WB.presets.length) {
    loadPresetIntoEditor(WB.presets[0].id, false);
  }
}

function markPipeDirty(dirty = true) {
  PipeEditor.dirty = dirty;
  const btn = $('btn-pipe-save');
  if (btn) btn.textContent = dirty ? '저장*' : '저장';
  savePipeDraft();
}

function loadPresetIntoEditor(presetId, toast = true) {
  const p = WB.presets.find((x) => x.id === presetId);
  if (!p) return;
  PipeEditor.presetId = p.id;
  PipeEditor.name = p.name;
  PipeEditor.failFast = p.failFast !== false;
  PipeEditor.stages = cloneObj(p.stages || []);
  PipeEditor.dirty = false;
  syncPipeToolbar();
  renderPipeBoard();
  savePipeDraft();
  if (toast) showSnackbar(`프리셋 '${p.name}' 불러옴`);
}

function loadPipelineRunIntoEditor(pipelineRunId) {
  const run = (WB.queue?.pipelines || []).find((p) => p.pipelineRunId === pipelineRunId);
  if (!run) return;
  const buckets = new Map();
  for (const n of run.nodes || []) {
    const idx = Number.isInteger(n.uiStage) ? n.uiStage : Number.isInteger(n.stageIndex) ? n.stageIndex : 0;
    if (!buckets.has(idx)) {
      buckets.set(idx, { id: `st${idx + 1}`, mode: n.stageMode === 'sequential' ? 'sequential' : 'parallel', jobs: [] });
    }
    const st = buckets.get(idx);
    if (n.stageMode === 'sequential') st.mode = 'sequential';
    st.jobs.push({
      id: n.id,
      label: n.label,
      kind: n.kind,
      params: cloneObj(n.params || {}),
      enabled: n.enabled !== false,
    });
  }
  PipeEditor.presetId = '';
  PipeEditor.name = run.name || '히스토리 파이프라인';
  PipeEditor.failFast = run.failFast !== false;
  PipeEditor.stages = [...buckets.entries()].sort((a, b) => a[0] - b[0]).map(([, s]) => s);
  WB.selectedPipelineRunId = run.pipelineRunId;
  markPipeDirty(false);
  syncPipeToolbar();
  renderPipeBoard();
  setActiveDock('pipeline');
  showSnackbar(`'${run.name}' 히스토리 구성을 파이프라인 편집기로 불러왔습니다.`);
}

function stagesToBackendNodes(stages) {
  const nodes = [];
  let prevEnabledIds = [];
  for (let sIdx = 0; sIdx < stages.length; sIdx++) {
    const st = stages[sIdx];
    const mode = st.mode === 'sequential' ? 'sequential' : 'parallel';
    const enabledIds = [];
    let seqPrev = null;
    for (const j of st.jobs || []) {
      const enabled = j.enabled !== false;
      let dependsOn = [];
      if (enabled) {
        if (mode === 'sequential') {
          dependsOn = seqPrev ? [seqPrev] : [...prevEnabledIds];
          seqPrev = j.id;
        } else {
          dependsOn = [...prevEnabledIds];
        }
        enabledIds.push(j.id);
      }
      nodes.push({
        id: j.id,
        label: j.label,
        kind: j.kind,
        params: cloneObj(j.params || {}),
        dependsOn,
        enabled,
        uiStage: sIdx,
        stageMode: mode,
      });
    }
    if (enabledIds.length) {
      prevEnabledIds = mode === 'sequential' ? [enabledIds[enabledIds.length - 1]] : enabledIds;
    }
  }
  return nodes;
}

function computeStageEtaSec(stage) {
  const enabled = (stage?.jobs || []).filter((j) => j && j.enabled !== false);
  if (!enabled.length) return 0;
  const etas = enabled.map((j) => Number(WB.etaByKind[j.kind] ?? 15));
  return Math.round(stage.mode === 'sequential' ? etas.reduce((a, b) => a + b, 0) : Math.max(...etas));
}

function estimateEditorEtaSec() {
  let total = 0;
  for (const st of PipeEditor.stages) {
    total += computeStageEtaSec(st);
  }
  return Math.round(total);
}

function jobSignature(kind, params) {
  const p = params && typeof params === 'object' ? params : {};
  const keys = Object.keys(p).sort();
  return `${kind}::${keys.map((k) => `${k}=${JSON.stringify(p[k])}`).join('&')}`;
}

function addJobToPipeline(kind, params = {}, customLabel = null, { forceDuplicate = false } = {}) {
  const spec = WB.stepMap.get(kind);
  if (!spec) {
    showSnackbar(`알 수 없는 작업 유형: ${kind}`);
    return;
  }
  const mergedParams = { ...(spec.defaultParams || {}), ...(params || {}) };
  const label = customLabel || spec.label;
  const sig = jobSignature(kind, mergedParams);

  if (!forceDuplicate) {
    const exists = PipeEditor.stages.some((st) =>
      (st.jobs || []).some((j) => jobSignature(j.kind, j.params) === sig),
    );
    if (exists) {
      PipeEditor.pendingDup = { kind, params: mergedParams, label };
      const body = $('pipe-dup-body');
      if (body) {
        body.innerHTML = `<p style="margin:0;"><strong>${esc(label)}</strong> 작업이 동일한 파라미터로 이미 파이프라인에 존재합니다.</p><p class="small mono muted" style="margin:0;">${esc(JSON.stringify(mergedParams))}</p>`;
      }
      $('pipe-dup-modal')?.showModal();
      return;
    }
  }

  const newJob = {
    id: `n${++PipeEditor.jobSeq}`,
    label,
    kind,
    params: mergedParams,
    enabled: true,
  };

  // Smart phase-ordered placement (mirrors OVDR Workbench)
  const targetPhase = Number(spec.phase ?? 50);
  let placed = false;
  for (let i = 0; i < PipeEditor.stages.length; i++) {
    const st = PipeEditor.stages[i];
    const firstSpec = st.jobs[0] ? WB.stepMap.get(st.jobs[0].kind) : null;
    const stPhase = Number(firstSpec?.phase ?? 50);
    if (stPhase === targetPhase && st.mode === 'parallel') {
      st.jobs.push(newJob);
      placed = true;
      break;
    }
    if (stPhase > targetPhase) {
      PipeEditor.stages.splice(i, 0, {
        id: `st${++PipeEditor.stageSeq}`,
        mode: spec.category === 'deploy' ? 'sequential' : 'parallel',
        jobs: [newJob],
      });
      placed = true;
      break;
    }
  }
  if (!placed) {
    PipeEditor.stages.push({
      id: `st${++PipeEditor.stageSeq}`,
      mode: spec.category === 'deploy' ? 'sequential' : 'parallel',
      jobs: [newJob],
    });
  }

  markPipeDirty(true);
  renderPipeBoard();
  setActiveDock('pipeline');
  showSnackbar(`'${label}' 파이프라인에 추가됨`, '실행', () => runCurrentPipeline());
}

function summarizeParams(params) {
  const entries = Object.entries(params || {}).filter(([, v]) => v !== '' && v !== null && v !== undefined && v !== false);
  if (!entries.length) return '기본 설정';
  return entries.slice(0, 3).map(([k, v]) => `${k}=${String(v)}`).join(' · ');
}

function syncPipeToolbar() {
  const sel = $('pipe-preset-select');
  if (sel) {
    const opts = ['<option value="">-- 프리셋 선택 --</option>'];
    for (const p of WB.presets) {
      const tag = p.builtin ? (p.overridden ? ' [수정됨]' : '') : ' [사용자]';
      opts.push(`<option value="${esc(p.id)}" ${p.id === PipeEditor.presetId ? 'selected' : ''}>${esc(p.name)}${tag}</option>`);
    }
    sel.innerHTML = opts.join('');
  }
  const nameInp = $('pipe-name-input');
  if (nameInp && document.activeElement !== nameInp) nameInp.value = PipeEditor.name;
  const ff = $('pipe-failfast-check');
  if (ff) ff.checked = PipeEditor.failFast;

  const jobCount = PipeEditor.stages.reduce((acc, s) => acc + (s.jobs || []).length, 0);
  const enabledCount = PipeEditor.stages.reduce((acc, s) => acc + (s.jobs || []).filter((j) => j.enabled !== false).length, 0);
  const eta = estimateEditorEtaSec();
  const stats = $('pipe-stats-pill');
  if (stats) stats.textContent = `${PipeEditor.stages.length} stages · ${enabledCount}/${jobCount} jobs · ETA ~${fmtSec(eta)}`;
  const tabCnt = $('pipe-tab-count');
  if (tabCnt) tabCnt.textContent = String(enabledCount);

  const activePipe = getLinkedActivePipeline();
  const cancelBtn = $('btn-pipe-cancel');
  if (cancelBtn) cancelBtn.disabled = !activePipe || activePipe.status !== 'running';
}

function getLinkedActivePipeline() {
  const pipes = WB.queue?.pipelines || [];
  if (WB.selectedPipelineRunId) {
    const exact = pipes.find((p) => p.pipelineRunId === WB.selectedPipelineRunId);
    if (exact) return exact;
  }
  return pipes.find((p) => p.status === 'running') || null;
}

function renderPipeBoard() {
  syncPipeToolbar();
  const host = $('pipe-board');
  if (!host) return;

  if (!PipeEditor.stages.length) {
    host.innerHTML = `<div class="muted small" style="padding:18px;">파이프라인이 비어 있습니다. 상단 탭의 작업 타일에서 <strong>+ 파이프라인에 추가</strong>를 누르거나 좌측 <strong>프리셋</strong>을 선택하세요.</div>`;
    return;
  }

  const linkedPipe = getLinkedActivePipeline();
  const nodeStateMap = new Map();
  if (linkedPipe && linkedPipe.name === PipeEditor.name) {
    for (const n of linkedPipe.nodes || []) nodeStateMap.set(n.id, n);
  }

  const chunks = [];
  chunks.push(`<div class="pipe-stage-gap" data-gap-idx="0" title="여기에 드롭해 첫 번째 스테이지 생성">+</div>`);

  PipeEditor.stages.forEach((stage, sIdx) => {
    const isSeq = stage.mode === 'sequential';
    const stageEta = computeStageEtaSec(stage);
    const cards = (stage.jobs || []).map((job, jIdx) => {
      const live = nodeStateMap.get(job.id);
      const spec = WB.stepMap.get(job.kind);
      const jobEta = Number(WB.etaByKind[job.kind] ?? spec?.etaSec ?? 15);
      const stCls = live ? `st-${live.status}` : '';
      const disabledCls = job.enabled === false ? 'disabled' : '';
      const liveBadge = live
        ? `<span class="pill ${statusPillClass(live.status)}">${esc(statusLabelKo(live.status))}${live.elapsedSec ? ` ${fmtSec(live.elapsedSec)}` : ''}</span>`
        : `<span class="pill nodot">${esc(spec?.category || 'step')}</span>`;
      const etaLabel = live && live.status === 'running'
        ? `경과 ${fmtSec(live.elapsedSec || 0)} / 예상 ~${fmtSec(jobEta)}`
        : `예상 ~${fmtSec(jobEta)}`;
      const logBtn = live?.jobId
        ? `<button class="btn sm ghost" data-act="open-job-log" data-job-id="${esc(live.jobId)}" data-tip="이 스텝의 실시간 실행 로그를 Active Job 로그 탭에서 엽니다." type="button">로그</button>`
        : '';
      const seqArrow = isSeq && jIdx > 0 ? `<div class="pipe-seq-arrow">↓</div>` : '';

      const tipText = [
        spec?.description || '',
        `Kind: ${job.kind}`,
        `예상 소요: ~${fmtSec(jobEta)}`,
        `Params: ${JSON.stringify(job.params || {})}`,
      ].filter(Boolean).join('\n');

      return `${seqArrow}
        <div class="pipe-job-card ${stCls} ${disabledCls}" draggable="true" data-stage-idx="${sIdx}" data-job-idx="${jIdx}">
          <div class="pipe-job-top">
            <label class="pipe-job-label" style="cursor:pointer;">
              <input type="checkbox" data-act="toggle-job" data-s="${sIdx}" data-j="${jIdx}" data-tip="체크 해제 시 이 스텝은 삭제되지 않고 실행에서만 건너뜁니다." ${job.enabled !== false ? 'checked' : ''}>
              ${isSeq ? `<span class="pipe-seq-no">${jIdx + 1}</span>` : ''}
              <span>${esc(job.label)}</span>
              <span class="info-tip" tabindex="0" data-tip="${esc(tipText)}">ⓘ</span>
            </label>
            <button class="btn sm ghost" data-act="del-job" data-s="${sIdx}" data-j="${jIdx}" data-tip="이 작업을 현재 파이프라인에서 제거합니다." type="button" style="padding:1px 5px;">×</button>
          </div>
          <div class="pipe-job-params" data-tip="${esc(tipText)}">${esc(summarizeParams(job.params))}</div>
          ${live ? `<div class="prog-track"><div class="prog-fill ${statusPillClass(live.status)}" style="width:${live.progressPct || 0}%"></div></div>` : ''}
          <div class="pipe-job-foot">
            <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">
              ${liveBadge}
              <span class="small mono muted" data-tip="이 스텝의 예상 소요 시간입니다.">${esc(etaLabel)}</span>
            </div>
            <div style="display:flex;gap:4px;">
              ${logBtn}
              <button class="btn sm ghost" data-act="edit-job" data-s="${sIdx}" data-j="${jIdx}" data-tip="이 스텝의 표시 이름과 실행 파라미터(Ref, 대상, 카나리 비율 등)를 편집합니다." type="button">⚙ 편집</button>
            </div>
          </div>
        </div>`;
    }).join('');

    chunks.push(`
      <div class="pipe-stage-col" data-stage-idx="${sIdx}">
        <div class="pipe-stage-head" draggable="true" data-stage-drag="${sIdx}" data-tip="드래그해 스테이지 실행 순서를 좌우로 재배치할 수 있습니다.">
          <div class="pipe-stage-title">
            <span class="muted">⋮⋮</span>
            <span>Stage ${sIdx + 1}</span>
            <span class="pill nodot info" data-tip="${isSeq ? '순차 스테이지 예상 소요 (활성 스텝 합계)' : '병렬 스테이지 예상 소요 (활성 스텝 최대값)'}">~${fmtSec(stageEta)}</span>
          </div>
          <div style="display:flex;gap:4px;align-items:center;">
            <button class="pipe-mode-btn ${isSeq ? 'seq' : ''}" data-act="toggle-mode" data-s="${sIdx}" type="button" data-tip="${isSeq ? '현재 순차 실행(위→아래 차례대로 실행). 클릭하면 병렬 실행으로 전환합니다.' : '현재 병렬 실행(동시 실행). 클릭하면 순차 실행으로 전환합니다.'}">${isSeq ? '→ 순차' : '∥ 병렬'}</button>
            <button class="btn sm ghost" data-act="del-stage" data-s="${sIdx}" type="button" data-tip="이 Stage 컬럼과 내부 작업을 모두 제거합니다." style="padding:1px 5px;">×</button>
          </div>
        </div>
        <div class="pipe-jobs-list">${cards || '<div class="muted small" style="padding:8px;text-align:center;">여기로 작업 드롭</div>'}</div>
      </div>
    `);
    chunks.push(`<div class="pipe-stage-gap" data-gap-idx="${sIdx + 1}" data-tip="작업 카드를 여기에 드롭하면 새 Stage 컬럼으로 분할 삽입됩니다.">${sIdx < PipeEditor.stages.length - 1 ? '→' : '+'}</div>`);
  });

  host.innerHTML = chunks.join('');
  wirePipeBoardDnD(host);
}

function wirePipeBoardDnD(host) {
  host.querySelectorAll('.pipe-job-card').forEach((card) => {
    card.addEventListener('dragstart', (ev) => {
      ev.stopPropagation();
      PipeEditor.dragPayload = {
        type: 'job',
        fromStage: Number(card.dataset.stageIdx),
        fromJob: Number(card.dataset.jobIdx),
      };
      ev.dataTransfer.effectAllowed = 'move';
    });
  });

  host.querySelectorAll('.pipe-stage-head').forEach((head) => {
    head.addEventListener('dragstart', (ev) => {
      PipeEditor.dragPayload = {
        type: 'stage',
        fromStage: Number(head.dataset.stageDrag),
      };
      ev.dataTransfer.effectAllowed = 'move';
    });
  });

  host.querySelectorAll('.pipe-stage-col').forEach((col) => {
    col.addEventListener('dragover', (ev) => {
      if (!PipeEditor.dragPayload) return;
      ev.preventDefault();
      col.classList.add('drag-over');
    });
    col.addEventListener('dragleave', () => col.classList.remove('drag-over'));
    col.addEventListener('drop', (ev) => {
      ev.preventDefault();
      col.classList.remove('drag-over');
      const d = PipeEditor.dragPayload;
      PipeEditor.dragPayload = null;
      if (!d) return;
      const toStage = Number(col.dataset.stageIdx);
      if (d.type === 'job') {
        if (d.fromStage === toStage) return;
        const [moved] = PipeEditor.stages[d.fromStage].jobs.splice(d.fromJob, 1);
        if (!moved) return;
        PipeEditor.stages[toStage].jobs.push(moved);
        PipeEditor.stages = PipeEditor.stages.filter((s) => s.jobs.length > 0);
        markPipeDirty(true);
        renderPipeBoard();
      } else if (d.type === 'stage' && d.fromStage !== toStage) {
        const [movedStage] = PipeEditor.stages.splice(d.fromStage, 1);
        PipeEditor.stages.splice(toStage, 0, movedStage);
        markPipeDirty(true);
        renderPipeBoard();
      }
    });
  });

  host.querySelectorAll('.pipe-stage-gap').forEach((gap) => {
    gap.addEventListener('dragover', (ev) => {
      if (!PipeEditor.dragPayload) return;
      ev.preventDefault();
      gap.classList.add('drag-over');
    });
    gap.addEventListener('dragleave', () => gap.classList.remove('drag-over'));
    gap.addEventListener('drop', (ev) => {
      ev.preventDefault();
      gap.classList.remove('drag-over');
      const d = PipeEditor.dragPayload;
      PipeEditor.dragPayload = null;
      if (!d) return;
      let insertIdx = Number(gap.dataset.gapIdx);
      if (d.type === 'job') {
        const src = PipeEditor.stages[d.fromStage];
        const [moved] = src.jobs.splice(d.fromJob, 1);
        if (!moved) return;
        PipeEditor.stages.splice(insertIdx, 0, {
          id: `st${++PipeEditor.stageSeq}`,
          mode: 'parallel',
          jobs: [moved],
        });
        PipeEditor.stages = PipeEditor.stages.filter((s) => s.jobs.length > 0);
        markPipeDirty(true);
        renderPipeBoard();
      } else if (d.type === 'stage') {
        const [movedStage] = PipeEditor.stages.splice(d.fromStage, 1);
        if (d.fromStage < insertIdx) insertIdx--;
        PipeEditor.stages.splice(insertIdx, 0, movedStage);
        markPipeDirty(true);
        renderPipeBoard();
      }
    });
  });
}

function openStepEditModal(sIdx, jIdx) {
  const job = PipeEditor.stages[sIdx]?.jobs?.[jIdx];
  if (!job) return;
  const spec = WB.stepMap.get(job.kind);
  PipeEditor.editingRef = { sIdx, jIdx };
  $('step-edit-title').textContent = `스텝 파라미터 편집 — ${spec?.shortLabel || job.kind}`;
  const body = $('step-edit-body');

  const fields = [];
  fields.push(`
    <div class="field">
      <label for="se-label">작업 표시 이름</label>
      <input type="text" id="se-label" value="${esc(job.label)}">
    </div>
  `);

  for (const f of spec?.paramSchema || []) {
    const val = job.params?.[f.key] ?? spec?.defaultParams?.[f.key] ?? '';
    if (f.type === 'boolean') {
      fields.push(`
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
          <input type="checkbox" data-se-key="${esc(f.key)}" data-se-type="boolean" ${val ? 'checked' : ''}>
          <span>${esc(f.label)}</span>
        </label>
      `);
    } else if (f.type === 'select') {
      const opts = (f.options || []).map((o) => `<option value="${esc(o)}" ${String(val) === String(o) ? 'selected' : ''}>${esc(o)}</option>`).join('');
      fields.push(`
        <div class="field">
          <label>${esc(f.label)}</label>
          <select data-se-key="${esc(f.key)}" data-se-type="select">${opts}</select>
        </div>
      `);
    } else {
      fields.push(`
        <div class="field">
          <label>${esc(f.label)}</label>
          <input type="${f.type === 'number' ? 'number' : 'text'}" data-se-key="${esc(f.key)}" data-se-type="${esc(f.type)}" value="${esc(val)}" placeholder="${esc(f.placeholder || '')}">
        </div>
      `);
    }
  }
  body.innerHTML = fields.join('');
  $('step-edit-modal')?.showModal();
}

function saveStepEditModal() {
  const ref = PipeEditor.editingRef;
  if (!ref) return;
  const job = PipeEditor.stages[ref.sIdx]?.jobs?.[ref.jIdx];
  if (!job) return;
  const lbl = $('se-label')?.value?.trim();
  if (lbl) job.label = lbl;
  document.querySelectorAll('#step-edit-body [data-se-key]').forEach((el) => {
    const k = el.dataset.seKey;
    const t = el.dataset.seType;
    if (t === 'boolean') job.params[k] = Boolean(el.checked);
    else if (t === 'number') job.params[k] = Number(el.value);
    else job.params[k] = el.value;
  });
  markPipeDirty(true);
  renderPipeBoard();
  $('step-edit-modal')?.close();
  showSnackbar(`'${job.label}' 파라미터 반영됨`);
}

async function runCurrentPipeline() {
  if (!PipeEditor.stages.length) {
    showSnackbar('실행할 파이프라인 작업이 없습니다.');
    return;
  }
  const releaseSteps = [];
  const devDeploySteps = [];
  for (const st of PipeEditor.stages) {
    for (const j of st.jobs || []) {
      if (j.enabled === false) continue;
      if (isReleaseStep(j.kind, j.params)) releaseSteps.push(j.label || j.kind);
      else if (isDevDeployStep(j.kind, j.params)) devDeploySteps.push(j.label || j.kind);
    }
  }
  const exec = async () => {
    try {
      const nodes = stagesToBackendNodes(PipeEditor.stages);
      const res = await apiJson('/api/pipelines/run', {
        method: 'POST',
        body: JSON.stringify({
          name: PipeEditor.name || '커스텀 파이프라인',
          nodes,
          failFast: PipeEditor.failFast,
          dryRun: WB.dryRun,
          maxParallel: 4,
        }),
      });
      WB.selectedPipelineRunId = res.pipeline.pipelineRunId;
      setActiveDock('jobs');
      showSnackbar(`${WB.dryRun ? '[Dry-Run] ' : ''}파이프라인 '${res.pipeline.name}' 실행 시작`, '편집기 보기', () => setActiveDock('pipeline'));
      await refreshAll(false);
    } catch (err) {
      showSnackbar(`파이프라인 실행 실패: ${err.message}`, null, null, 5000);
    }
  };
  if (releaseSteps.length > 0) {
    openReleaseGuardModal({
      title: `파이프라인 '${PipeEditor.name}'`,
      track: 'release',
      isPipeline: true,
      releaseStepLabels: releaseSteps,
      onConfirm: exec,
    });
  } else if (devDeploySteps.length > 0) {
    openReleaseGuardModal({
      title: `파이프라인 '${PipeEditor.name}'`,
      track: 'dev',
      isPipeline: true,
      releaseStepLabels: devDeploySteps,
      onConfirm: exec,
    });
  } else {
    await exec();
  }
}

async function saveCurrentPreset() {
  try {
    const name = ($('pipe-name-input')?.value || PipeEditor.name || '').trim();
    if (!name) return showSnackbar('프리셋 이름을 입력하세요.');
    PipeEditor.name = name;
    const res = await apiJson('/api/presets', {
      method: 'POST',
      body: JSON.stringify({
        id: PipeEditor.presetId || undefined,
        name,
        failFast: PipeEditor.failFast,
        stages: PipeEditor.stages,
      }),
    });
    WB.presets = res.presets || WB.presets;
    PipeEditor.presetId = res.saved?.id || '';
    markPipeDirty(false);
    syncPipeToolbar();
    showSnackbar(`프리셋 '${name}' 저장 완료`);
  } catch (err) {
    showSnackbar(`프리셋 저장 실패: ${err.message}`);
  }
}

async function deleteCurrentPreset() {
  if (!PipeEditor.presetId) return showSnackbar('삭제할 저장된 프리셋이 선택되지 않았습니다.');
  try {
    const res = await apiJson(`/api/presets/${encodeURIComponent(PipeEditor.presetId)}`, { method: 'DELETE' });
    WB.presets = res.presets || [];
    PipeEditor.presetId = '';
    syncPipeToolbar();
    showSnackbar('프리셋이 삭제(또는 숨김 처리)되었습니다.');
  } catch (err) {
    showSnackbar(`프리셋 삭제 실패: ${err.message}`);
  }
}

async function resetBuiltinPresets() {
  try {
    const res = await apiJson('/api/presets/reset', { method: 'POST', body: '{}' });
    WB.presets = res.presets || [];
    if (WB.presets.length) loadPresetIntoEditor(WB.presets[0].id, false);
    showSnackbar('기본 내장 프리셋 8종이 복원되었습니다.');
  } catch (err) {
    showSnackbar(`기본 복원 실패: ${err.message}`);
  }
}

function wirePipeEditorEvents() {
  $('pipe-preset-select')?.addEventListener('change', (ev) => {
    if (ev.target.value) loadPresetIntoEditor(ev.target.value, true);
  });
  $('pipe-name-input')?.addEventListener('input', (ev) => {
    PipeEditor.name = ev.target.value;
    markPipeDirty(true);
  });
  $('pipe-failfast-check')?.addEventListener('change', (ev) => {
    PipeEditor.failFast = Boolean(ev.target.checked);
    markPipeDirty(true);
  });
  $('btn-pipe-save')?.addEventListener('click', saveCurrentPreset);
  $('btn-pipe-delete')?.addEventListener('click', deleteCurrentPreset);
  $('btn-pipe-reset-builtins')?.addEventListener('click', resetBuiltinPresets);
  $('btn-pipe-run')?.addEventListener('click', runCurrentPipeline);
  $('btn-pipe-cancel')?.addEventListener('click', async () => {
    const active = getLinkedActivePipeline();
    if (!active) return;
    await apiJson(`/api/pipelines/${encodeURIComponent(active.pipelineRunId)}/cancel`, { method: 'POST', body: '{}' });
    showSnackbar(`파이프라인 '${active.name}' 취소 요청됨`);
    await refreshAll(false);
  });
  $('btn-pipe-add-stage')?.addEventListener('click', () => {
    PipeEditor.stages.push({ id: `st${++PipeEditor.stageSeq}`, mode: 'parallel', jobs: [] });
    markPipeDirty(true);
    renderPipeBoard();
  });
  $('btn-pipe-clear')?.addEventListener('click', () => {
    PipeEditor.presetId = '';
    PipeEditor.name = '새 파이프라인';
    PipeEditor.stages = [];
    markPipeDirty(true);
    renderPipeBoard();
  });

  $('pipe-board')?.addEventListener('click', (ev) => {
    const target = ev.target.closest('[data-act]');
    if (!target) return;
    const act = target.dataset.act;
    const s = Number(target.dataset.s);
    const j = Number(target.dataset.j);
    if (act === 'toggle-mode') {
      const st = PipeEditor.stages[s];
      if (!st) return;
      st.mode = st.mode === 'sequential' ? 'parallel' : 'sequential';
      markPipeDirty(true);
      renderPipeBoard();
    } else if (act === 'del-stage') {
      PipeEditor.stages.splice(s, 1);
      markPipeDirty(true);
      renderPipeBoard();
    } else if (act === 'del-job') {
      PipeEditor.stages[s]?.jobs?.splice(j, 1);
      PipeEditor.stages = PipeEditor.stages.filter((st) => st.jobs.length > 0);
      markPipeDirty(true);
      renderPipeBoard();
    } else if (act === 'toggle-job') {
      const job = PipeEditor.stages[s]?.jobs?.[j];
      if (job) {
        job.enabled = Boolean(target.checked);
        markPipeDirty(true);
        renderPipeBoard();
      }
    } else if (act === 'edit-job') {
      openStepEditModal(s, j);
    } else if (act === 'open-job-log') {
      openJobLogViewer(target.dataset.jobId);
    }
  });

  $('btn-step-edit-close')?.addEventListener('click', () => $('step-edit-modal')?.close());
  $('btn-step-edit-cancel')?.addEventListener('click', () => $('step-edit-modal')?.close());
  $('btn-step-edit-save')?.addEventListener('click', saveStepEditModal);

  $('btn-dup-close')?.addEventListener('click', () => $('pipe-dup-modal')?.close());
  $('btn-dup-cancel')?.addEventListener('click', () => $('pipe-dup-modal')?.close());
  $('btn-dup-force')?.addEventListener('click', () => {
    $('pipe-dup-modal')?.close();
    if (PipeEditor.pendingDup) {
      const { kind, params, label } = PipeEditor.pendingDup;
      PipeEditor.pendingDup = null;
      addJobToPipeline(kind, params, label, { forceDuplicate: true });
    }
  });
}
