/**
 * PlayHub DevOps Workbench — DAG Pipeline Engine
 *
 * Mirrors the OVDR Workbench stage-column <-> DAG architecture:
 * - Normalizes nodes & validates acyclic dependencies via Kahn's topological sort
 * - Compiles Left-to-Right UI Stage Columns (parallel | sequential) into DAG nodes
 * - Reconstructs UI Stage Columns from historical DAG runs for "파이프라인 보기" inspection
 */

export function normalizeStageMode(mode) {
  return mode === 'sequential' ? 'sequential' : 'parallel';
}

/**
 * Compile UI Stage Columns [{ id, mode: 'parallel'|'sequential', jobs: [...] }]
 * into backend DAG nodes preserving uiStage & stageMode layout metadata.
 */
export function stagesToDagNodes(stages = []) {
  const nodes = [];
  let prevEnabledIds = [];

  for (let sIdx = 0; sIdx < stages.length; sIdx++) {
    const stage = stages[sIdx];
    const mode = normalizeStageMode(stage?.mode);
    const jobs = Array.isArray(stage?.jobs) ? stage.jobs : [];
    const enabledInStage = [];
    let seqPrevId = null;

    for (const job of jobs) {
      if (!job || typeof job !== 'object') continue;
      const id = String(job.id || `n${nodes.length + 1}`).trim();
      const enabled = job.enabled !== false;
      let dependsOn = [];
      if (enabled) {
        if (mode === 'sequential') {
          dependsOn = seqPrevId ? [seqPrevId] : [...prevEnabledIds];
          seqPrevId = id;
        } else {
          dependsOn = [...prevEnabledIds];
        }
        enabledInStage.push(id);
      }

      nodes.push({
        id,
        label: String(job.label || job.kind || id),
        kind: String(job.kind || ''),
        params: job.params && typeof job.params === 'object' ? { ...job.params } : {},
        dependsOn,
        enabled,
        uiStage: sIdx,
        stageMode: mode,
      });
    }

    if (enabledInStage.length > 0) {
      prevEnabledIds = mode === 'sequential' ? [enabledInStage[enabledInStage.length - 1]] : enabledInStage;
    }
  }

  return nodes;
}

/**
 * Convert backend DAG nodes back into UI Stage Columns for visual editing or inspection.
 */
export function dagNodesToStages(nodes = []) {
  if (!Array.isArray(nodes) || !nodes.length) return [];
  const buckets = new Map();
  for (const node of nodes) {
    const idx = Number.isInteger(node.uiStage) ? node.uiStage : Number.isInteger(node.stageIndex) ? node.stageIndex : 0;
    if (!buckets.has(idx)) {
      buckets.set(idx, {
        id: `st${idx + 1}`,
        mode: normalizeStageMode(node.stageMode),
        jobs: [],
      });
    }
    const bucket = buckets.get(idx);
    if (node.stageMode === 'sequential') bucket.mode = 'sequential';
    bucket.jobs.push({
      id: node.id,
      label: node.label || node.kind,
      kind: node.kind,
      params: node.params && typeof node.params === 'object' ? { ...node.params } : {},
      enabled: node.enabled !== false,
    });
  }
  return [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, stage], i) => ({ ...stage, id: `st${i + 1}` }));
}

/**
 * Validate & topologically sort a DAG pipeline definition.
 * Computes stageIndex (depth) and maxParallelWidth via Kahn's algorithm.
 */
export function validatePipelineGraph(rawNodes, supportedKinds) {
  if (!Array.isArray(rawNodes) || rawNodes.length === 0) {
    throw new Error('파이프라인에 최소 1개 이상의 작업 노드가 필요합니다.');
  }

  const normalized = [];
  const byId = new Map();

  for (let i = 0; i < rawNodes.length; i++) {
    const raw = rawNodes[i];
    if (!raw || typeof raw !== 'object') {
      throw new Error(`노드 #${i + 1} 형식이 올바르지 않습니다.`);
    }
    const id = String(raw.id || `n${i + 1}`).trim();
    if (!id || !/^[A-Za-z0-9._-]{1,64}$/.test(id)) {
      throw new Error(`유효하지 않은 노드 ID: ${id}`);
    }
    if (byId.has(id)) {
      throw new Error(`중복된 노드 ID: ${id}`);
    }
    const kind = String(raw.kind || '').trim();
    if (!kind) {
      throw new Error(`노드 '${id}'에 작업 kind가 비어 있습니다.`);
    }
    if (supportedKinds && !supportedKinds.has(kind)) {
      throw new Error(`지원하지 않는 작업 kind: ${kind}`);
    }
    const dependsOn = Array.isArray(raw.dependsOn)
      ? [...new Set(raw.dependsOn.map((d) => String(d).trim()).filter(Boolean))]
      : [];
    if (dependsOn.includes(id)) {
      throw new Error(`노드 '${id}'가 자기 자신을 선행 의존(self-loop)합니다.`);
    }

    const node = {
      id,
      label: String(raw.label || kind).trim() || kind,
      kind,
      params: raw.params && typeof raw.params === 'object' ? { ...raw.params } : {},
      dependsOn,
      enabled: raw.enabled !== false,
      uiStage: Number.isInteger(raw.uiStage) ? raw.uiStage : null,
      stageMode: normalizeStageMode(raw.stageMode),
    };
    normalized.push(node);
    byId.set(id, node);
  }

  // Validate references & build adjacency
  const inDegree = new Map();
  const dependents = new Map();
  for (const node of normalized) {
    inDegree.set(node.id, 0);
    dependents.set(node.id, []);
  }
  for (const node of normalized) {
    for (const dep of node.dependsOn) {
      if (!byId.has(dep)) {
        throw new Error(`노드 '${node.id}'가 알 수 없는 선행 노드 '${dep}'에 의존합니다.`);
      }
      dependents.get(dep).push(node.id);
      inDegree.set(node.id, (inDegree.get(node.id) || 0) + 1);
    }
  }

  // Kahn's topological sort + stage depth calculation
  const queue = [];
  const depth = new Map();
  for (const node of normalized) {
    if (inDegree.get(node.id) === 0) {
      queue.push(node.id);
      depth.set(node.id, 0);
    }
  }

  const order = [];
  while (queue.length > 0) {
    const curr = queue.shift();
    order.push(curr);
    const currDepth = depth.get(curr) || 0;
    for (const next of dependents.get(curr)) {
      depth.set(next, Math.max(depth.get(next) || 0, currDepth + 1));
      const deg = (inDegree.get(next) || 0) - 1;
      inDegree.set(next, deg);
      if (deg === 0) queue.push(next);
    }
  }

  if (order.length !== normalized.length) {
    const stuck = normalized.filter((n) => (inDegree.get(n.id) || 0) > 0).map((n) => n.id);
    throw new Error(`순환 의존성(Cycle)이 감지되었습니다: ${stuck.join(', ')}`);
  }

  const stageCounts = new Map();
  const orderedNodes = normalized.map((node) => {
    const stageIndex = depth.get(node.id) || 0;
    if (node.enabled) {
      stageCounts.set(stageIndex, (stageCounts.get(stageIndex) || 0) + 1);
    }
    return {
      ...node,
      stageIndex,
      uiStage: node.uiStage !== null ? node.uiStage : stageIndex,
    };
  });

  const maxParallelWidth = stageCounts.size ? Math.max(...stageCounts.values()) : 0;
  const enabledCount = orderedNodes.filter((n) => n.enabled).length;

  return {
    nodes: orderedNodes,
    topoOrder: order,
    enabledCount,
    totalCount: orderedNodes.length,
    maxParallelWidth,
  };
}

/**
 * Compute estimated pipeline wall-clock seconds from stage layout + ETA lookup.
 * Parallel stages take max(job ETAs); sequential stages take sum(job ETAs).
 */
export function estimateStagesEtaSec(stages = [], etaByKind = {}) {
  let total = 0;
  for (const stage of stages) {
    const mode = normalizeStageMode(stage?.mode);
    const enabledJobs = (stage?.jobs || []).filter((j) => j && j.enabled !== false);
    if (!enabledJobs.length) continue;
    const etas = enabledJobs.map((j) => Number(etaByKind[j.kind] ?? 15));
    if (mode === 'sequential') {
      total += etas.reduce((acc, v) => acc + v, 0);
    } else {
      total += Math.max(...etas);
    }
  }
  return Math.round(total);
}
