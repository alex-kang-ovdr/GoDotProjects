import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  dagNodesToStages,
  estimateStagesEtaSec,
  stagesToDagNodes,
  validatePipelineGraph,
} from '../workbench/dag-engine.mjs';
import { SUPPORTED_STEP_KINDS, ETA_BY_KIND } from '../workbench/step-registry.mjs';
import {
  BUILTIN_PRESETS,
  deletePresetInState,
  mergePresets,
  savePresetInState,
} from '../workbench/pipeline-presets.mjs';
import { buildWorkflowDispatchCommand } from '../workbench/job-supervisor.mjs';
import { WorkbenchStateStore } from '../workbench/state-store.mjs';
import { createWorkbenchServer } from '../workbench/server.mjs';
import { runBuild } from '../workbench/build-ui.mjs';
import { DEFAULT_REPO_ROOT } from '../common.mjs';

test('workbench UI bundle dashboard.html is in sync with modular ui/ sources', () => {
  const res = runBuild({ check: true });
  assert.equal(res.ok, true);
  assert.ok(res.bytes > 10000);
});

test('dashboard check tolerates Windows line endings but detects content changes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'playhub-bundle-'));
  try {
    const script = path.join(dir, 'build-ui.mjs');
    fs.copyFileSync(new URL('../workbench/build-ui.mjs', import.meta.url), script);
    fs.mkdirSync(path.join(dir, 'ui'));
    fs.writeFileSync(path.join(dir, 'ui', 'manifest.json'), JSON.stringify({ head: 'head.html' }));
    fs.writeFileSync(path.join(dir, 'ui', 'head.html'), '<title>Test</title>\r\n<meta charset="utf-8">');
    const fixture = await import(pathToFileURL(script).href);
    const html = fixture.buildDashboardHtml();
    assert.ok(!html.includes('\r'));
    const file = path.join(dir, 'dashboard.html');
    fs.writeFileSync(file, html.replaceAll('\n', '\r\n'));
    assert.ok(fixture.runBuild({ check: true }).ok);
    fs.appendFileSync(file, '<!-- changed -->');
    assert.throws(() => fixture.runBuild({ check: true }), /out of sync/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('dag-engine compiles parallel/sequential stages, detects cycles, and computes ETA accurately', () => {
  const stages = [
    {
      id: 'st1',
      mode: 'parallel',
      jobs: [
        { id: 'n1', label: 'Daily CI', kind: 'gha_daily_ci', params: { ref: 'PlayHub-Platform' }, enabled: true },
        { id: 'n2', label: 'AOS APK', kind: 'gha_aos_build', params: { ref: 'PlayHub-Platform' }, enabled: true },
      ],
    },
    {
      id: 'st2',
      mode: 'sequential',
      jobs: [
        { id: 'n3', label: 'Dev Deploy', kind: 'cloudrun_deploy_dev', params: { target: 'both' }, enabled: true },
        { id: 'n4', label: 'Live Smoke', kind: 'live_smoke_verify', params: { envName: 'dev' }, enabled: true },
      ],
    },
  ];

  const nodes = stagesToDagNodes(stages);
  assert.equal(nodes.length, 4);
  assert.deepEqual(nodes[0].dependsOn, []);
  assert.deepEqual(nodes[1].dependsOn, []);
  assert.deepEqual(nodes[2].dependsOn, ['n1', 'n2']);
  assert.deepEqual(nodes[3].dependsOn, ['n3']);

  const validated = validatePipelineGraph(nodes, SUPPORTED_STEP_KINDS);
  assert.equal(validated.enabledCount, 4);
  assert.equal(validated.maxParallelWidth, 2);

  // Round-trip back to stages for "파이프라인 보기"
  const reconstructed = dagNodesToStages(validated.nodes);
  assert.equal(reconstructed.length, 2);
  assert.equal(reconstructed[0].mode, 'parallel');
  assert.equal(reconstructed[1].mode, 'sequential');

  // Parallel takes max(240, 300) = 300; sequential takes sum(260, 8) = 268 => 568s
  assert.equal(estimateStagesEtaSec(stages, ETA_BY_KIND), Math.max(ETA_BY_KIND.gha_daily_ci, ETA_BY_KIND.gha_aos_build) + ETA_BY_KIND.cloudrun_deploy_dev + ETA_BY_KIND.live_smoke_verify);

  // Reject cycle, self-loop, unknown dep, unsupported kind
  assert.throws(
    () => validatePipelineGraph([
      { id: 'a', kind: 'pipeline_smoke', dependsOn: ['b'] },
      { id: 'b', kind: 'pipeline_smoke', dependsOn: ['a'] },
    ], SUPPORTED_STEP_KINDS),
    /순환 의존성/,
  );
  assert.throws(
    () => validatePipelineGraph([{ id: 'a', kind: 'pipeline_smoke', dependsOn: ['a'] }], SUPPORTED_STEP_KINDS),
    /자기 자신/,
  );
  assert.throws(
    () => validatePipelineGraph([{ id: 'a', kind: 'pipeline_smoke', dependsOn: ['missing'] }], SUPPORTED_STEP_KINDS),
    /알 수 없는 선행/,
  );
  assert.throws(
    () => validatePipelineGraph([{ id: 'a', kind: 'not_a_real_kind', dependsOn: [] }], SUPPORTED_STEP_KINDS),
    /지원하지 않는/,
  );
});

test('workflow dispatch command builder validates inputs strictly and emits safe gh commands', () => {
  const deployCmd = buildWorkflowDispatchCommand('cloudrun_promote_live', {
    ref: 'PlayHub-Platform',
    target: 'both',
    image_tag: 'sha-80d898b',
    canary_percent: '10',
    update_policy: 'force',
    force_targets: 'hub,aos,ios',
  });
  assert.equal(deployCmd.executable, 'gh');
  assert.equal(deployCmd.workflowFile, 'cloudrun-pipeline.yml');
  assert.match(deployCmd.displayCommand, /cloudrun-pipeline\.yml/);
  assert.equal(deployCmd.fields.action, 'promote-live');
  assert.equal(deployCmd.fields.canary_percent, '10');

  const relStageCmd = buildWorkflowDispatchCommand('cloudrun_deploy_release_stage', {
    ref: 'PlayHub-Platform',
    target: 'both',
    image_tag: 'sha-80d898b',
    update_policy: 'optional',
  });
  assert.equal(relStageCmd.fields.action, 'deploy-release-stage');
  assert.equal(relStageCmd.fields.image_tag, 'sha-80d898b');

  const relPubCmd = buildWorkflowDispatchCommand('cloudrun_publish_release_stage', {
    ref: 'PlayHub-Platform',
    target: 'both',
    canary_percent: '50',
  });
  assert.equal(relPubCmd.fields.action, 'publish-release-stage');
  assert.equal(relPubCmd.fields.canary_percent, '50');

  assert.throws(() => buildWorkflowDispatchCommand('cloudrun_promote_live', { ref: 'PlayHub-Platform', image_tag: '' }), /image_tag/);
  assert.throws(() => buildWorkflowDispatchCommand('cloudrun_promote_live', { ref: 'PlayHub-Platform', image_tag: 'sha-123', canary_percent: '0' }), /canary_percent/);
  assert.throws(() => buildWorkflowDispatchCommand('cloudrun_rollback', { ref: 'PlayHub-Platform', target: 'both', rollback_revision: 'rev-1' }), /hub 또는 forge/);
  assert.throws(() => buildWorkflowDispatchCommand('gha_daily_ci', { ref: '--evil;rm -rf /' }), /유효하지 않은 Git ref/);
});

test('pipeline presets store supports custom CRUD, built-in overrides, hiding, and reset', () => {
  const empty = { version: 1, custom: [], overrides: {}, hiddenBuiltins: [] };
  const initial = mergePresets(empty);
  assert.equal(initial.length, BUILTIN_PRESETS.length);

  // Save custom preset
  const { state: s1, saved: customSaved } = savePresetInState(empty, {
    name: 'My Custom Release',
    stages: [{ id: 'st1', mode: 'parallel', jobs: [{ id: 'n1', label: 'Smoke', kind: 'pipeline_smoke', params: {}, enabled: true }] }],
  });
  assert.equal(mergePresets(s1).length, BUILTIN_PRESETS.length + 1);

  // Override built-in preset
  const { state: s2 } = savePresetInState(s1, {
    id: BUILTIN_PRESETS[0].id,
    name: BUILTIN_PRESETS[0].name,
    stages: customSaved.stages,
  });
  const overridden = mergePresets(s2).find((p) => p.id === BUILTIN_PRESETS[0].id);
  assert.equal(overridden.overridden, true);

  // Hide built-in and delete custom
  const { state: s3 } = deletePresetInState(s2, { presetId: BUILTIN_PRESETS[0].id });
  assert.equal(mergePresets(s3).some((p) => p.id === BUILTIN_PRESETS[0].id), false);
  const { state: s4 } = deletePresetInState(s3, { presetId: customSaved.id });
  assert.equal(mergePresets(s4).length, BUILTIN_PRESETS.length - 1);

  // Reset built-ins
  const { state: s5 } = deletePresetInState(s4, { resetBuiltins: true });
  assert.equal(mergePresets(s5).length, BUILTIN_PRESETS.length);
});

test('WorkbenchStateStore reconciles orphaned running jobs from dead owner PIDs on load', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'playhub-wb-store-'));
  try {
    fs.writeFileSync(
      path.join(tmp, 'jobs.json'),
      JSON.stringify([
        {
          jobId: 'job-orphan-1',
          ownerPid: 99999999,
          kind: 'pipeline_smoke',
          status: 'running',
          stage: 'Running',
          createdAt: '2026-12-15T00:00:00Z',
        },
      ]),
    );
    const store = new WorkbenchStateStore(tmp);
    const job = store.getJob('job-orphan-1');
    assert.equal(job.status, 'cancelled');
    assert.match(job.stage, /Interrupted/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('workbench server enforces non-loopback security guard and executes DAG pipeline + fail-fast + SSE + read-only mode', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'playhub-wb-srv-'));
  try {
    // Non-loopback mutable without token must refuse to start
    assert.throws(
      () => createWorkbenchServer({ repoRoot: DEFAULT_REPO_ROOT, stateDir: tmp, host: '0.0.0.0', port: 0, readOnly: false, token: '' }),
      /Refusing to bind mutable/,
    );

    // Start local server on ephemeral port (offline mode for fast deterministic test)
    const wb = createWorkbenchServer({
      repoRoot: DEFAULT_REPO_ROOT,
      stateDir: tmp,
      host: '127.0.0.1',
      port: 0,
      offline: true,
    });
    const info = await wb.listen();
    try {
      const base = `http://127.0.0.1:${info.port}`;

      // 1. Health & HTML dashboard
      const health = await (await fetch(`${base}/health`)).json();
      assert.equal(health.ok, true);
      assert.equal(health.service, 'playhub-devops-workbench');

      const htmlRes = await fetch(`${base}/`);
      assert.equal(htmlRes.status, 200);
      const html = await htmlRes.text();
      assert.match(html, /PlayHub-DevOps 빌드\+쿡\+배포 워크벤치/);
      assert.match(html, /<div class="card" id="game-only">/);
      assert.match(html, /fetch\('\/api\/game-only'/);

      // The statically imported game adapter is reachable only from a local-origin request.
      const gameOnly = await fetch(`${base}/api/game-only`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: base },
        body: JSON.stringify({ action: 'invalid' }),
      });
      assert.equal(gameOnly.status, 400);
      assert.match((await gameOnly.json()).error, /게임 또는 작업을 확인하세요/);

      // 2. Poll bootstrap payload
      const poll = await (await fetch(`${base}/api/poll`)).json();
      assert.ok(Array.isArray(poll.steps) && poll.steps.length >= 15);
      assert.ok(Array.isArray(poll.presets) && poll.presets.length >= 8);

      // 3. SSE endpoint streams hello event
      const ac = new AbortController();
      const sseRes = await fetch(`${base}/api/events`, { signal: ac.signal });
      assert.equal(sseRes.status, 200);
      assert.match(sseRes.headers.get('content-type') || '', /text\/event-stream/);
      const reader = sseRes.body.getReader();
      const firstChunk = await reader.read();
      const chunkText = new TextDecoder().decode(firstChunk.value);
      assert.match(chunkText, /event: hello/);
      ac.abort();

      // 4. Run 2-stage DAG smoke pipeline (parallel + sequential)
      const runRes = await fetch(`${base}/api/pipelines/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Test DAG Smoke',
          failFast: true,
          dryRun: true,
          stages: [
            {
              id: 'st1',
              mode: 'parallel',
              jobs: [
                { id: 'n1', label: 'Smoke A', kind: 'pipeline_smoke', params: { durationMs: 120, message: 'A OK' }, enabled: true },
                { id: 'n2', label: 'Smoke B', kind: 'pipeline_smoke', params: { durationMs: 120, message: 'B OK' }, enabled: true },
              ],
            },
            {
              id: 'st2',
              mode: 'sequential',
              jobs: [
                { id: 'n3', label: 'Smoke C', kind: 'pipeline_smoke', params: { durationMs: 120, message: 'C OK' }, enabled: true },
              ],
            },
          ],
        }),
      });
      assert.equal(runRes.status, 201);
      const { pipeline } = await runRes.json();

      let finalPipe = null;
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 100));
        const list = await (await fetch(`${base}/api/pipelines`)).json();
        finalPipe = list.pipelines.find((p) => p.pipelineRunId === pipeline.pipelineRunId);
        if (finalPipe && finalPipe.status !== 'running') break;
      }
      assert.equal(finalPipe?.status, 'succeeded', JSON.stringify(finalPipe?.nodes));
      assert.equal(finalPipe?.succeededCount, 3);
      assert.equal(finalPipe?.progressPct, 100);

      // Verify child job log file is readable via API
      const n1JobId = finalPipe.nodes.find((n) => n.id === 'n1')?.jobId;
      assert.ok(n1JobId);
      const logs = await (await fetch(`${base}/api/jobs/${encodeURIComponent(n1JobId)}/logs`)).json();
      assert.ok(logs.lines.some((l) => l.includes('A OK')));

      // A single run must coexist with the pipeline in the history feed.
      const single = await fetch(`${base}/api/jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'pipeline_smoke', label: 'Standalone smoke', params: { durationMs: 100 } }),
      });
      assert.equal(single.status, 201);
      const { job } = await single.json();
      let history;
      for (let i = 0; i < 40; i++) {
        history = await (await fetch(`${base}/api/jobs`)).json();
        if (history.jobs.some(j => j.jobId === job.jobId && j.finishedAt)) break;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      const standalone = history.jobs.filter(j => !j.pipelineRunId && j.jobId === job.jobId);
      assert.equal(standalone.length, 1);
      assert.equal(standalone[0].status, 'succeeded');
      assert.ok(history.pipelines.some(p => p.pipelineRunId === pipeline.pipelineRunId));

      // 5. Verify Fail-Fast skips downstream nodes on upstream failure
      const ffRes = await fetch(`${base}/api/pipelines/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Fail-Fast Test',
          failFast: true,
          dryRun: true,
          stages: [
            { id: 'st1', mode: 'sequential', jobs: [{ id: 'f1', label: 'Will Fail', kind: 'pipeline_smoke', params: { durationMs: 100, simulateFail: true }, enabled: true }] },
            { id: 'st2', mode: 'sequential', jobs: [{ id: 'f2', label: 'Must Skip', kind: 'pipeline_smoke', params: { durationMs: 100 }, enabled: true }] },
          ],
        }),
      });
      const { pipeline: ffPipe } = await ffRes.json();
      let ffFinal = null;
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 100));
        const list = await (await fetch(`${base}/api/pipelines`)).json();
        ffFinal = list.pipelines.find((p) => p.pipelineRunId === ffPipe.pipelineRunId);
        if (ffFinal && ffFinal.status !== 'running') break;
      }
      assert.equal(ffFinal?.status, 'failed');
      assert.equal(ffFinal?.nodes.find((n) => n.id === 'f1')?.status, 'failed');
      assert.equal(ffFinal?.nodes.find((n) => n.id === 'f2')?.status, 'skipped');
    } finally {
      await wb.close();
    }

    // 6. Verify Read-Only server blocks mutating POST endpoints with 403
    const roWb = createWorkbenchServer({
      repoRoot: DEFAULT_REPO_ROOT,
      stateDir: tmp,
      host: '127.0.0.1',
      port: 0,
      readOnly: true,
      offline: true,
    });
    const roInfo = await roWb.listen();
    try {
      const res = await fetch(`http://127.0.0.1:${roInfo.port}/api/jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'pipeline_smoke' }),
      });
      assert.equal(res.status, 403);

      const gameOnly = await fetch(`http://127.0.0.1:${roInfo.port}/api/game-only`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: `http://127.0.0.1:${roInfo.port}`,
        },
        body: JSON.stringify({ action: 'invalid' }),
      });
      assert.equal(gameOnly.status, 403);
    } finally {
      await roWb.close();
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
