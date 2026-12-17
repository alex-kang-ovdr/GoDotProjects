/**
 * PlayHub DevOps Workbench — Job & DAG Pipeline Supervisor
 *
 * Mirrors OVDR Workbench's pipeline_supervisor.py in pure Node.js ESM:
 * - Standalone job execution & DAG multi-stage coordinator (parallel + sequential)
 * - Fail-fast propagation & transitive skip on upstream failure/cancellation
 * - Live line-by-line log streaming to disk (<jobId>.log) and SSE EventBus
 * - Safe Dry-Run planning mode (validates inputs & emits exact CLI commands without cloud mutations)
 * - Clean process-tree cancellation (Windows taskkill /T /F, POSIX SIGKILL) & one-click retry
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { DEFAULT_REPO_ROOT, resolveNode24 } from '../common.mjs';
import { createManualTriggerPlan, validateGitRef } from '../manual-build-test.mjs';
import { startLocalPreview } from '../local-preview.mjs';
import { runLocalNightly } from '../run-local-nightly.mjs';
import { validatePipelineGraph, dagNodesToStages } from './dag-engine.mjs';
import { getStepSpec, SUPPORTED_STEP_KINDS } from './step-registry.mjs';
import { GITHUB_REPO, LIVE_ENDPOINTS, runLiveSmokeVerify } from './monitor.mjs';

const SAFE_TAG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const SAFE_REVISION_RE = /^[a-z][a-z0-9-]{0,62}$/;
const SAFE_FORCE_TARGETS_RE = /^(all|\*|(aos|ios|forge-desktop|forge-web|forge|hub|godot-server)(,(aos|ios|forge-desktop|forge-web|forge|hub|godot-server))*)$/;

function makeId(prefix) {
  const d = new Date();
  const stamp = [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
    '-',
    String(d.getHours()).padStart(2, '0'),
    String(d.getMinutes()).padStart(2, '0'),
    String(d.getSeconds()).padStart(2, '0'),
  ].join('');
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${stamp}-${rand}`;
}

function killProcessTree(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return;
  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
        timeout: 5000,
      });
      return;
    } catch {
      // fallback below
    }
  }
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    // ignore
  }
}

function resolveSmokeUrl(params = {}) {
  if (params.baseUrl && /^https?:\/\//i.test(String(params.baseUrl).trim())) {
    return String(params.baseUrl).trim();
  }
  const byEnv = LIVE_ENDPOINTS.find((e) => e.env === params.envName);
  return byEnv ? byEnv.baseUrl : LIVE_ENDPOINTS[0].baseUrl;
}

/**
 * Validate inputs and construct the concrete `gh workflow run` argv for GHA/CloudRun steps.
 */
export function buildWorkflowDispatchCommand(kind, params = {}) {
  const ref = String(params.ref || 'PlayHub-Platform').trim();
  if (!ref || !/^[A-Za-z0-9._/-]{1,120}$/.test(ref) || ref.includes('..') || ref.startsWith('-')) {
    throw new Error(`유효하지 않은 Git ref: ${ref}`);
  }

  const fields = [];
  let workflowFile = '';

  switch (kind) {
    case 'gha_daily_ci':
      workflowFile = 'daily-ci.yml';
      fields.push(['ref', ref]);
      fields.push(['upload_gcs', params.upload_gcs === false ? 'false' : 'true']);
      if (params.skip_stages) fields.push(['skip_stages', String(params.skip_stages).trim()]);
      break;
    case 'gha_fast_gate':
      workflowFile = 'pr-fast-gate.yml';
      break;
    case 'gha_aos_build': {
      workflowFile = 'aos-playhub-ci.yml';
      const cfg = String(params.config || 'test').trim();
      if (!['test', 'release', 'debug', 'dev'].includes(cfg)) throw new Error(`유효하지 않은 AOS config: ${cfg}`);
      fields.push(['config', cfg]);
      fields.push(['distribute_app_tester', params.distribute_app_tester === false ? 'false' : 'true']);
      if (params.tester_groups) fields.push(['tester_groups', String(params.tester_groups).trim()]);
      if (params.release_notes) fields.push(['release_notes', String(params.release_notes).trim()]);
      break;
    }
    case 'gha_ios_build':
      workflowFile = 'ios-playhub-ci.yml';
      break;
    case 'gha_linux_ds':
      workflowFile = 'linux-ds-multiplayer.yml';
      fields.push(['ref', ref]);
      break;
    case 'cloudrun_deploy_dev':
    case 'cloudrun_publish_stage':
    case 'cloudrun_deploy_release_stage':
    case 'cloudrun_publish_release_stage':
    case 'cloudrun_promote_qa':
    case 'cloudrun_promote_live':
    case 'cloudrun_rollback':
    case 'cloudrun_prune_ar':
    case 'cloudrun_deploy_vm': {
      workflowFile = 'cloudrun-pipeline.yml';
      const actionMap = {
        cloudrun_deploy_dev: 'deploy-dev',
        cloudrun_publish_stage: 'publish-stage',
        cloudrun_deploy_release_stage: 'deploy-release-stage',
        cloudrun_publish_release_stage: 'publish-release-stage',
        cloudrun_promote_qa: 'promote-qa',
        cloudrun_promote_live: 'promote-live',
        cloudrun_rollback: 'rollback',
        cloudrun_prune_ar: 'prune-ar',
        cloudrun_deploy_vm: 'deploy-vm',
      };
      const action = actionMap[kind];
      fields.push(['action', action]);

      const target = String(params.target || (action === 'rollback' ? 'hub' : 'both')).trim();
      if (action === 'rollback') {
        if (!['hub', 'forge'].includes(target)) throw new Error('롤백은 target이 hub 또는 forge여야 합니다.');
      } else if (!['both', 'hub', 'forge'].includes(target)) {
        throw new Error(`유효하지 않은 target: ${target}`);
      }
      if (action !== 'prune-ar' && action !== 'deploy-vm') {
        fields.push(['target', target]);
      }

      if (['deploy-release-stage', 'promote-qa', 'promote-live', 'deploy-vm'].includes(action)) {
        const tag = String(params.image_tag || '').trim();
        if (!SAFE_TAG_RE.test(tag)) throw new Error(`유효한 불변 image_tag가 필요합니다 (예: sha-80d898b). 입력값: '${tag}'`);
        fields.push(['image_tag', tag]);
      }

      if (['publish-stage', 'publish-release-stage', 'promote-live'].includes(action)) {
        const pct = String(params.canary_percent || '100').trim();
        if (!/^([1-9][0-9]?|100)$/.test(pct)) throw new Error(`canary_percent는 1~100 정수여야 합니다: ${pct}`);
        fields.push(['canary_percent', pct]);
      }

      if (['deploy-dev', 'deploy-release-stage', 'promote-qa', 'promote-live'].includes(action)) {
        const policy = String(params.update_policy || 'optional').trim();
        if (!['optional', 'force'].includes(policy)) throw new Error(`update_policy는 optional 또는 force여야 합니다: ${policy}`);
        fields.push(['update_policy', policy]);
        const ft = String(params.force_targets || '').trim();
        if (ft) {
          if (!SAFE_FORCE_TARGETS_RE.test(ft)) throw new Error(`유효하지 않은 force_targets: ${ft}`);
          fields.push(['force_targets', ft]);
        }
      }

      if (action === 'rollback') {
        const rev = String(params.rollback_revision || '').trim();
        if (!SAFE_REVISION_RE.test(rev)) throw new Error(`유효한 Cloud Run 리비전명이 필요합니다 (예: playhub-hub-00042-abc). 입력값: '${rev}'`);
        const rEnv = String(params.rollback_env || 'live').trim();
        if (!['dev', 'live'].includes(rEnv)) throw new Error(`rollback_env는 dev 또는 live여야 합니다: ${rEnv}`);
        fields.push(['rollback_revision', rev]);
        fields.push(['rollback_env', rEnv]);
      }
      break;
    }
    default:
      throw new Error(`워크플로우 디스패치 미지원 kind: ${kind}`);
  }

  const args = ['workflow', 'run', workflowFile, '--repo', GITHUB_REPO, '--ref', ref];
  for (const [k, v] of fields) {
    args.push('-f', `${k}=${v}`);
  }

  return {
    executable: 'gh',
    args,
    workflowFile,
    ref,
    fields: Object.fromEntries(fields),
    displayCommand: `gh ${args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}`,
  };
}

export class JobSupervisor {
  constructor({ repoRoot = DEFAULT_REPO_ROOT, stateStore, eventBus } = {}) {
    this.repoRoot = path.resolve(repoRoot);
    this.store = stateStore;
    this.bus = eventBus;
    this._runningHandles = new Map(); // jobId -> { cancel: fn, child: ChildProcess|null }
    this._runningPipelines = new Map(); // pipelineRunId -> { cancelled: boolean }
  }

  listState() {
    const jobs = this.store.listJobs();
    const pipelines = this.store.listPipelines();
    return {
      runningCount: jobs.filter((j) => j.status === 'running' || j.status === 'queued').length,
      runningPipelineCount: pipelines.filter((p) => p.status === 'running' || p.status === 'queued').length,
      totalCount: jobs.length,
      jobs,
      pipelines,
    };
  }

  getJobLogs(jobId, tailLines = 300) {
    const job = this.store.getJob(jobId);
    if (!job) throw new Error(`작업을 찾을 수 없습니다: ${jobId}`);
    const logPath = this.store.getJobLogPath(jobId);
    if (!fs.existsSync(logPath)) {
      return { jobId, lines: [], totalLines: 0, logPath };
    }
    const content = fs.readFileSync(logPath, 'utf8');
    const allLines = content.split(/\r?\n/);
    if (allLines.length && allLines[allLines.length - 1] === '') allLines.pop();
    const lines = tailLines > 0 ? allLines.slice(-tailLines) : allLines;
    return { jobId, lines, totalLines: allLines.length, logPath };
  }

  _appendLog(jobId, text) {
    const logPath = this.store.getJobLogPath(jobId);
    const ts = new Date().toISOString().slice(11, 19);
    const lines = String(text ?? '').split(/\r?\n/);
    const formatted = [];
    for (const raw of lines) {
      if (raw === '' && lines.length > 1) continue;
      const line = `[${ts}] ${raw}`;
      formatted.push(line);
      this.bus.publish('log', { jobId, line });
    }
    if (formatted.length) {
      fs.appendFileSync(logPath, formatted.join('\n') + '\n', 'utf8');
    }
  }

  _updateJob(job, patch) {
    Object.assign(job, patch);
    if (job.startedAt) {
      const endMs = job.finishedAt ? Date.parse(job.finishedAt) : Date.now();
      job.elapsedSec = Math.max(0, Number(((endMs - Date.parse(job.startedAt)) / 1000).toFixed(2)));
    }
    this.store.saveJob(job);
    this.bus.publish('job', { job });
    return job;
  }

  _spawnAndStream(jobId, executable, args, { cwd = this.repoRoot, env = process.env, timeoutMs = 600000 } = {}) {
    return new Promise((resolve) => {
      let settled = false;
      let timedOut = false;
      let child = null;
      let timer = null;
      let stdoutBuf = '';
      let stderrBuf = '';

      const flushBuf = (buf) => {
        const parts = buf.split(/\r?\n/);
        const rem = parts.pop() || '';
        for (const line of parts) {
          if (line.length) this._appendLog(jobId, line);
        }
        return rem;
      };

      const finish = (result) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (stdoutBuf.trim()) this._appendLog(jobId, stdoutBuf.trim());
        if (stderrBuf.trim()) this._appendLog(jobId, stderrBuf.trim());
        resolve(result);
      };

      try {
        child = spawn(executable, args, {
          cwd,
          env,
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        });
      } catch (err) {
        this._appendLog(jobId, `ERROR: 프로세스 시작 실패: ${err.message}`);
        finish({ exitCode: null, code: 'START_FAILED', error: err.message });
        return;
      }

      const handle = this._runningHandles.get(jobId);
      if (handle) handle.child = child;

      const job = this.store.getJob(jobId);
      if (job) {
        this._updateJob(job, { pid: child.pid ?? null });
      }

      timer = setTimeout(() => {
        timedOut = true;
        this._appendLog(jobId, `ERROR: 실행 시간 초과 (${Math.round(timeoutMs / 1000)}s) — 프로세스 종료`);
        killProcessTree(child.pid);
      }, timeoutMs);

      child.stdout?.on('data', (chunk) => {
        stdoutBuf = flushBuf(stdoutBuf + chunk.toString('utf8'));
      });
      child.stderr?.on('data', (chunk) => {
        stderrBuf = flushBuf(stderrBuf + chunk.toString('utf8'));
      });
      child.once('error', (err) => {
        this._appendLog(jobId, `ERROR: ${err.message}`);
        finish({ exitCode: null, code: err.code === 'ENOENT' ? 'TOOL_NOT_FOUND' : 'PROCESS_ERROR', error: err.message });
      });
      child.once('close', (exitCode, signal) => {
        finish({
          exitCode,
          signal: signal || null,
          code: timedOut ? 'TIMEOUT' : signal ? 'TERMINATED' : exitCode === 0 ? 'OK' : 'NON_ZERO_EXIT',
        });
      });
    });
  }

  startJob({
    kind,
    label = null,
    params = {},
    dryRun = true,
    pipelineMeta = null,
    actor = 'user',
  }) {
    if (!SUPPORTED_STEP_KINDS.has(kind)) {
      throw new Error(`지원하지 않는 작업 kind: ${kind}`);
    }
    const spec = getStepSpec(kind);
    const mergedParams = { ...(spec?.defaultParams || {}), ...(params || {}) };
    const jobId = makeId('job');
    const now = new Date().toISOString();
    const logPath = this.store.getJobLogPath(jobId);
    fs.writeFileSync(logPath, '', 'utf8');

    const job = {
      jobId,
      ownerPid: process.pid,
      kind,
      label: label || spec?.label || kind,
      category: spec?.category || 'general',
      dryRun: Boolean(dryRun),
      status: 'queued',
      stage: 'Queued',
      progressPct: 0,
      pid: null,
      params: mergedParams,
      createdAt: now,
      startedAt: null,
      finishedAt: null,
      elapsedSec: 0,
      exitCode: null,
      logPath,
      result: null,
      error: null,
      ...(pipelineMeta
        ? {
            pipelineRunId: pipelineMeta.pipelineRunId,
            pipelineName: pipelineMeta.pipelineName,
            pipelineNodeId: pipelineMeta.nodeId,
            pipelineNodeLabel: pipelineMeta.nodeLabel,
            pipelineStage: pipelineMeta.stageIndex,
            dependsOn: pipelineMeta.dependsOn || [],
          }
        : {}),
    };

    this.store.saveJob(job);
    this.bus.publish('job', { job });

    if (!pipelineMeta) {
      const act = this.store.recordActivity({
        actor,
        tool: `job:${kind}`,
        summary: `${dryRun ? '[Dry-Run] ' : ''}${job.label} 실행 시작`,
        meta: { jobId, kind, dryRun: Boolean(dryRun) },
      });
      this.bus.publish('activity', { event: act });
    }

    const handle = { cancelled: false, child: null, cancelTimers: [] };
    this._runningHandles.set(jobId, handle);

    queueMicrotask(() => {
      this._executeJobAsync(job, handle).catch((err) => {
        this._appendLog(jobId, `FATAL: ${err?.stack || err?.message || String(err)}`);
        this._updateJob(job, {
          status: 'failed',
          stage: 'Unhandled Error',
          finishedAt: new Date().toISOString(),
          exitCode: 1,
          error: err?.message || String(err),
        });
      });
    });

    return job;
  }

  async _sleepCancellable(ms, handle) {
    const clamped = Math.max(0, Math.min(Number(ms) || 0, 15000));
    if (clamped === 0) return;
    await new Promise((resolve) => {
      const t = setTimeout(resolve, clamped);
      handle.cancelTimers.push(() => {
        clearTimeout(t);
        resolve();
      });
    });
  }

  async _executeJobAsync(job, handle) {
    const { jobId, kind, params, dryRun } = job;
    const node24 = resolveNode24(this.repoRoot);

    this._updateJob(job, {
      status: 'running',
      startedAt: new Date().toISOString(),
      stage: dryRun ? 'Dry-Run 검증 중' : '실행 중',
      progressPct: 10,
    });

    this._appendLog(jobId, `=== PlayHub DevOps Job [${jobId}] ===`);
    this._appendLog(jobId, `Kind: ${kind} | Label: ${job.label} | Dry-Run: ${dryRun}`);
    this._appendLog(jobId, `Params: ${JSON.stringify(params)}`);

    try {
      if (handle.cancelled) throw Object.assign(new Error('Cancelled before start'), { cancelled: true });

      let result = null;
      let exitCode = 0;

      if (kind === 'pipeline_smoke') {
        const dur = Math.max(100, Math.min(Number(params.durationMs) || 600, 8000));
        this._appendLog(jobId, `[smoke] Step 1/3: Initializing isolated context (${dur}ms)`);
        this._updateJob(job, { stage: 'Smoke 1/3 (Init)', progressPct: 33 });
        await this._sleepCancellable(Math.round(dur * 0.45), handle);
        if (handle.cancelled) throw Object.assign(new Error('Cancelled by user'), { cancelled: true });

        this._appendLog(jobId, `[smoke] Step 2/3: ${params.message || 'Checking pipeline telemetry'}`);
        this._updateJob(job, { stage: 'Smoke 2/3 (Execute)', progressPct: 68 });
        await this._sleepCancellable(Math.round(dur * 0.55), handle);
        if (handle.cancelled) throw Object.assign(new Error('Cancelled by user'), { cancelled: true });

        if (params.simulateFail) {
          this._appendLog(jobId, 'ERROR: [smoke] Simulated failure triggered (simulateFail=true)');
          throw new Error('Simulated smoke failure');
        }
        this._appendLog(jobId, '[smoke] Step 3/3: Completed cleanly (0 errors).');
        result = { smokeOk: true, message: params.message || 'OK' };
      } else if (kind === 'live_smoke_verify') {
        const baseUrl = resolveSmokeUrl(params);
        if (dryRun) {
          this._appendLog(jobId, `[dry-run] 대상 URL 스모크 계획: ${baseUrl}`);
          this._appendLog(jobId, '[dry-run] 점검 엔드포인트: /api/version, /api/session, /api/billing/catalog, /api/billing/wallet, /api/store/session, /forge/api/session');
          await this._sleepCancellable(250, handle);
          result = { dryRun: true, baseUrl };
        } else {
          this._updateJob(job, { stage: `Probing ${baseUrl}`, progressPct: 35 });
          const smoke = await runLiveSmokeVerify(baseUrl, {
            onLog: (line) => this._appendLog(jobId, line),
          });
          result = smoke;
          if (!smoke.ok) {
            throw new Error(`라이브 스모크 실패 (${smoke.requiredFailedCount}건 필수 엔드포인트 오류)`);
          }
        }
      } else if (kind === 'preflight_gate') {
        const branch = String(params.branch || 'PlayHub-Platform').trim();
        const commands = [
          { title: '소유권 검사', args: ['tools/worktree-ownership/check-ownership.mjs', '--branch', branch] },
          { title: '스킬 동기화 검사', args: ['tools/agent-skills/sync-skills.mjs', '--check'] },
        ];
        if (params.includeFastQa !== false) {
          commands.push({ title: 'Tier 1 Fast QA', args: ['tools/qa/fast-gate.mjs'] });
        }

        if (dryRun) {
          for (const c of commands) {
            this._appendLog(jobId, `[dry-run] ${c.title}: "${node24}" ${c.args.join(' ')}`);
          }
          await this._sleepCancellable(220, handle);
          result = { dryRun: true, plannedSteps: commands.length };
        } else {
          for (let i = 0; i < commands.length; i++) {
            if (handle.cancelled) throw Object.assign(new Error('Cancelled by user'), { cancelled: true });
            const c = commands[i];
            this._updateJob(job, {
              stage: `${c.title} (${i + 1}/${commands.length})`,
              progressPct: Math.round(((i + 0.2) / commands.length) * 90),
            });
            this._appendLog(jobId, `>>> ${c.title}: node ${c.args.join(' ')}`);
            const res = await this._spawnAndStream(jobId, node24, c.args, { cwd: this.repoRoot, timeoutMs: 300000 });
            if (handle.cancelled) throw Object.assign(new Error('Cancelled by user'), { cancelled: true });
            if (res.exitCode !== 0) {
              exitCode = res.exitCode ?? 1;
              throw new Error(`${c.title} 실패 (exit ${res.exitCode}, ${res.code})`);
            }
          }
          result = { passedSteps: commands.length };
        }
      } else if (kind === 'deterministic_ci') {
        const mode = params.mode === 'cloud' ? 'cloud' : 'local';
        const args = ['tools/devops/run-deterministic-ci.mjs', '--mode', mode];
        if (params.skipStages) args.push('--skip-stages', String(params.skipStages).trim());
        if (params.withBrowser) args.push('--with-browser');
        if (dryRun) args.push('--dry-run');

        this._updateJob(job, { stage: dryRun ? 'Deterministic CI Dry-Run' : 'Deterministic CI 실행 중', progressPct: 30 });
        this._appendLog(jobId, `>>> "${node24}" ${args.join(' ')}`);
        const res = await this._spawnAndStream(jobId, node24, args, { cwd: this.repoRoot, timeoutMs: 900000 });
        if (handle.cancelled) throw Object.assign(new Error('Cancelled by user'), { cancelled: true });
        if (res.exitCode !== 0) {
          exitCode = res.exitCode ?? 1;
          throw new Error(`결정론적 CI 실패 (exit ${res.exitCode})`);
        }
        result = { mode, dryRun, exitCode: 0 };
      } else if (kind === 'local_preview_start') {
        const ref = String(params.ref || 'HEAD').trim();
        const basePort = Number(params.basePort) || 18280;
        const useDetachedWorktree = params.useDetachedWorktree !== false;
        const plan = createManualTriggerPlan({
          repoRoot: this.repoRoot,
          ref,
          buildTarget: 'local',
          testTarget: 'local-preview',
          localBasePort: basePort,
        });
        if (dryRun) {
          this._appendLog(jobId, `[dry-run] Ref: ${plan.source.ref} (${plan.source.shortCommit}) — ${plan.source.subject}`);
          this._appendLog(jobId, `[dry-run] Isolated User URL: ${plan.isolation.devUrlPattern}`);
          this._appendLog(jobId, `[dry-run] Ports: ${JSON.stringify(plan.isolation.ports)}`);
          this._appendLog(jobId, `[dry-run] Checkout: ${plan.localExecution.checkoutCommand}`);
          await this._sleepCancellable(250, handle);
          result = { dryRun: true, plan };
        } else {
          this._updateJob(job, { stage: `프리뷰 빌드 · 기동 (:${basePort})`, progressPct: 40 });
          this._appendLog(jobId, `[preview] Starting isolated preview for ${ref} on port ${basePort}...`);
          const state = await startLocalPreview({
            repoRoot: this.repoRoot,
            ref,
            basePort,
            useDetachedWorktree,
          });
          this._appendLog(jobId, `[preview] READY: ${state.urls.user} (PID ${state.pid})`);
          result = state;
        }
      } else if (kind === 'local_nightly_archive') {
        this._updateJob(job, { stage: dryRun ? '아카이브 Dry-Run' : '아카이브 · 보존 GC 실행 중', progressPct: 45 });
        const { manifest, outDir } = await runLocalNightly({
          repoRoot: this.repoRoot,
          fallbackLocalDeterministic: Boolean(params.fallbackLocalDeterministic),
          skipArchive: Boolean(params.skipArchive),
          prune: params.prune !== false,
          dryRun,
        });
        this._appendLog(jobId, `[nightly] RunID: ${manifest.runId} | Status: ${manifest.overallStatus}`);
        this._appendLog(jobId, `[nightly] Output: ${outDir}`);
        result = { runId: manifest.runId, overallStatus: manifest.overallStatus, outDir, dryRun };
      } else if (kind === 'gcp_cloudbuild_daily') {
        const ref = String(params.ref || 'PlayHub-Platform').trim();
        const resolved = validateGitRef(this.repoRoot, ref);
        const project = String(params.project || 'playhub-dev-2611').trim();
        const region = String(params.region || 'us-west1').trim();
        const archiveBucket = String(params.archiveBucket || 'playhub-daily-ci-2611').trim();
        const deployDevTag = params.deployDevTag ? 'true' : 'false';
        const subs = `_MODE=cloud,_ARCHIVE_BUCKET=${archiveBucket},_DEPLOY_DEV_TAG=${deployDevTag},BRANCH_NAME=${resolved.ref},SHORT_SHA=${resolved.shortCommit},COMMIT_SHA=${resolved.commit}`;
        const args = [
          'builds', 'submit',
          '--project', project,
          '--region', region,
          '--config', 'tools/devops/cloudbuild.daily.yaml',
          '--substitutions', subs,
          '.',
        ];
        const display = `gcloud ${args.join(' ')}`;
        this._appendLog(jobId, `[cloudbuild] Ref: ${resolved.ref} @ ${resolved.shortCommit} (${resolved.subject})`);
        this._appendLog(jobId, `[cloudbuild] Command: ${display}`);
        if (dryRun) {
          this._appendLog(jobId, '[dry-run] GCP Cloud Build 명령어 및 치환 변수 검증 완료 (실제 제출 생략).');
          await this._sleepCancellable(250, handle);
          result = { dryRun: true, command: display, ref: resolved };
        } else {
          this._updateJob(job, { stage: 'GCP Cloud Build 제출 중', progressPct: 35 });
          const res = process.platform === 'win32'
            ? await this._spawnAndStream(jobId, 'cmd.exe', ['/d', '/s', '/c', 'gcloud', ...args], { cwd: this.repoRoot, timeoutMs: 1800000 })
            : await this._spawnAndStream(jobId, 'gcloud', args, { cwd: this.repoRoot, timeoutMs: 1800000 });
          if (handle.cancelled) throw Object.assign(new Error('Cancelled by user'), { cancelled: true });
          if (res.exitCode !== 0) {
            exitCode = res.exitCode ?? 1;
            throw new Error(`GCP Cloud Build 제출 실패 (exit ${res.exitCode})`);
          }
          result = { submitted: true, command: display, ref: resolved };
        }
      } else {
        // GitHub Actions workflow_dispatch (gha_* and cloudrun_*)
        const dispatch = buildWorkflowDispatchCommand(kind, params);
        this._appendLog(jobId, `[github-actions] Workflow: .github/workflows/${dispatch.workflowFile}`);
        this._appendLog(jobId, `[github-actions] Ref: ${dispatch.ref} | Inputs: ${JSON.stringify(dispatch.fields)}`);
        this._appendLog(jobId, `[github-actions] Command: ${dispatch.displayCommand}`);
        this._appendLog(jobId, `[github-actions] Actions URL: https://github.com/${GITHUB_REPO}/actions/workflows/${dispatch.workflowFile}`);

        if (dryRun) {
          this._appendLog(jobId, '[dry-run] 파라미터·정책·태그 화이트리스트 검증 통과 (실제 GitHub Actions 트리거 생략).');
          await this._sleepCancellable(300, handle);
          result = { dryRun: true, ...dispatch };
        } else {
          this._updateJob(job, { stage: `GHA 디스패치 (${dispatch.workflowFile})`, progressPct: 40 });
          const res = await this._spawnAndStream(jobId, dispatch.executable, dispatch.args, {
            cwd: this.repoRoot,
            timeoutMs: 120000,
          });
          if (handle.cancelled) throw Object.assign(new Error('Cancelled by user'), { cancelled: true });
          if (res.exitCode !== 0) {
            exitCode = res.exitCode ?? 1;
            throw new Error(`gh workflow run 실패 (exit ${res.exitCode}, ${res.code})`);
          }
          this._appendLog(jobId, `[github-actions] 워크플로우 디스패치 완료! 상태 모니터링 탭에서 실시간 진행률을 확인하세요.`);
          result = { dispatched: true, ...dispatch };
        }
      }

      if (handle.cancelled) throw Object.assign(new Error('Cancelled by user'), { cancelled: true });

      this._updateJob(job, {
        status: 'succeeded',
        stage: dryRun ? 'Dry-Run 통과' : '완료',
        progressPct: 100,
        finishedAt: new Date().toISOString(),
        exitCode,
        result,
        error: null,
      });
    } catch (err) {
      const isCancelled = Boolean(err?.cancelled || handle.cancelled);
      this._appendLog(jobId, isCancelled ? '[job] 사용자 요청으로 취소되었습니다.' : `ERROR: ${err?.message || String(err)}`);
      this._updateJob(job, {
        status: isCancelled ? 'cancelled' : 'failed',
        stage: isCancelled ? '취소됨' : '실패',
        finishedAt: new Date().toISOString(),
        exitCode: isCancelled ? null : job.exitCode ?? 1,
        error: isCancelled ? 'Cancelled' : err?.message || String(err),
      });
    } finally {
      this._runningHandles.delete(jobId);
    }
  }

  cancelJob(jobId) {
    const job = this.store.getJob(jobId);
    if (!job) throw new Error(`작업을 찾을 수 없습니다: ${jobId}`);
    if (job.status !== 'running' && job.status !== 'queued') {
      return { jobId, cancelled: false, status: job.status };
    }
    const handle = this._runningHandles.get(jobId);
    if (handle) {
      handle.cancelled = true;
      for (const fn of handle.cancelTimers) {
        try { fn(); } catch { /* ignore */ }
      }
      handle.cancelTimers = [];
      if (handle.child?.pid) killProcessTree(handle.child.pid);
    } else if (job.pid) {
      killProcessTree(job.pid);
    }
    this._updateJob(job, {
      status: 'cancelled',
      stage: '취소됨',
      finishedAt: new Date().toISOString(),
      error: 'Cancelled by user',
    });
    return { jobId, cancelled: true, status: 'cancelled' };
  }

  retryJob(jobId, { dryRunOverride = null, actor = 'user' } = {}) {
    const prev = this.store.getJob(jobId);
    if (!prev) throw new Error(`재실행할 작업을 찾을 수 없습니다: ${jobId}`);
    return this.startJob({
      kind: prev.kind,
      label: prev.label,
      params: prev.params,
      dryRun: dryRunOverride !== null ? Boolean(dryRunOverride) : Boolean(prev.dryRun),
      actor,
    });
  }

  /**
   * Start a multi-stage DAG Pipeline Run.
   */
  startPipeline({
    name = '커스텀 파이프라인',
    nodes = [],
    failFast = true,
    dryRun = true,
    maxParallel = 4,
    actor = 'user',
  }) {
    const validated = validatePipelineGraph(nodes, SUPPORTED_STEP_KINDS);
    const clampedParallel = Math.max(1, Math.min(8, Number(maxParallel) || 4));
    const pipelineRunId = makeId('pipe');
    const now = new Date().toISOString();

    const pipe = {
      pipelineRunId,
      ownerPid: process.pid,
      name: String(name || '커스텀 파이프라인').trim(),
      status: 'running',
      failFast: failFast !== false,
      dryRun: Boolean(dryRun),
      maxParallel: clampedParallel,
      maxParallelWidth: validated.maxParallelWidth,
      maxConcurrentObserved: 0,
      totalCount: validated.totalCount,
      enabledCount: validated.enabledCount,
      completedCount: 0,
      succeededCount: 0,
      failedCount: 0,
      skippedCount: 0,
      runningCount: 0,
      progressPct: 0,
      createdAt: now,
      startedAt: now,
      finishedAt: null,
      elapsedSec: 0,
      nodes: validated.nodes.map((n) => ({
        ...n,
        status: n.enabled ? 'pending' : 'skipped',
        stage: n.enabled ? '대기' : '비활성 스킵',
        progressPct: n.enabled ? 0 : 100,
        jobId: null,
        elapsedSec: 0,
        exitCode: null,
        error: null,
      })),
    };

    this.store.savePipeline(pipe);
    this.bus.publish('pipeline', { pipeline: pipe });

    const act = this.store.recordActivity({
      actor,
      tool: 'pipeline:run',
      summary: `${dryRun ? '[Dry-Run] ' : ''}파이프라인 '${pipe.name}' 실행 (${validated.enabledCount}개 작업)`,
      meta: { pipelineRunId, enabledCount: validated.enabledCount, dryRun: Boolean(dryRun) },
    });
    this.bus.publish('activity', { event: act });

    const ctrl = { cancelled: false };
    this._runningPipelines.set(pipelineRunId, ctrl);
    this._coordinatePipeline(pipe, ctrl);

    return pipe;
  }

  _recomputePipelineStats(pipe) {
    let completed = 0;
    let succeeded = 0;
    let failed = 0;
    let skipped = 0;
    let cancelled = 0;
    let running = 0;
    let progressSum = 0;
    let enabledTotal = 0;

    for (const n of pipe.nodes) {
      if (!n.enabled) {
        skipped++;
        continue;
      }
      enabledTotal++;
      if (n.status === 'succeeded') {
        completed++;
        succeeded++;
        progressSum += 100;
      } else if (n.status === 'failed') {
        completed++;
        failed++;
        progressSum += 100;
      } else if (n.status === 'skipped') {
        completed++;
        skipped++;
        progressSum += 100;
      } else if (n.status === 'cancelled') {
        completed++;
        cancelled++;
        progressSum += 100;
      } else if (n.status === 'running' || n.status === 'queued') {
        running++;
        progressSum += Number(n.progressPct) || 0;
      }
    }

    pipe.completedCount = completed;
    pipe.succeededCount = succeeded;
    pipe.failedCount = failed;
    pipe.skippedCount = skipped;
    pipe.runningCount = running;
    pipe.maxConcurrentObserved = Math.max(pipe.maxConcurrentObserved || 0, running);
    pipe.progressPct = enabledTotal > 0 ? Math.round(progressSum / enabledTotal) : 100;
    const endMs = pipe.finishedAt ? Date.parse(pipe.finishedAt) : Date.now();
    pipe.elapsedSec = Math.max(0, Number(((endMs - Date.parse(pipe.startedAt)) / 1000).toFixed(2)));
    return { completed, succeeded, failed, skipped, cancelled, running, enabledTotal };
  }

  _coordinatePipeline(pipe, ctrl) {
    const byId = new Map(pipe.nodes.map((n) => [n.id, n]));

    const tick = () => {
      // 1. Sync running child jobs into node entries
      for (const node of pipe.nodes) {
        if (!node.jobId) continue;
        const job = this.store.getJob(node.jobId);
        if (!job) continue;
        node.status = job.status;
        node.stage = job.stage;
        node.progressPct = job.progressPct;
        node.elapsedSec = job.elapsedSec;
        node.exitCode = job.exitCode;
        node.error = job.error;
      }

      // 2. Handle manual cancellation
      if (ctrl.cancelled) {
        for (const node of pipe.nodes) {
          if (node.status === 'running' || node.status === 'queued') {
            if (node.jobId) this.cancelJob(node.jobId);
            node.status = 'cancelled';
            node.stage = '취소됨';
          } else if (node.status === 'pending') {
            node.status = 'cancelled';
            node.stage = '파이프라인 취소';
          }
        }
      }

      // 3. Fail-fast check
      const anyFailed = pipe.nodes.some((n) => n.enabled && n.status === 'failed');
      if (pipe.failFast && anyFailed) {
        for (const node of pipe.nodes) {
          if (node.status === 'running' || node.status === 'queued') {
            if (node.jobId) this.cancelJob(node.jobId);
            node.status = 'cancelled';
            node.stage = '선행 실패 중단 (Fail-fast)';
          } else if (node.status === 'pending') {
            node.status = 'skipped';
            node.stage = '선행 실패 (Fail-fast)';
          }
        }
      }

      // 4. Transitive upstream failure/skip/cancel propagation
      let changed = true;
      while (changed) {
        changed = false;
        for (const node of pipe.nodes) {
          if (!node.enabled || node.status !== 'pending') continue;
          const blockedBy = (node.dependsOn || []).find((depId) => {
            const dep = byId.get(depId);
            return dep && ['failed', 'cancelled', 'skipped'].includes(dep.status);
          });
          if (blockedBy) {
            node.status = 'skipped';
            node.stage = `선행 '${blockedBy}' 미완료 스킵`;
            changed = true;
          }
        }
      }

      // 5. Launch ready pending nodes up to maxParallel
      if (!ctrl.cancelled && !(pipe.failFast && anyFailed)) {
        let currentRunning = pipe.nodes.filter((n) => n.status === 'running' || n.status === 'queued').length;
        for (const node of pipe.nodes) {
          if (currentRunning >= pipe.maxParallel) break;
          if (!node.enabled || node.status !== 'pending') continue;
          const ready = (node.dependsOn || []).every((depId) => {
            const dep = byId.get(depId);
            return !dep || !dep.enabled || dep.status === 'succeeded';
          });
          if (!ready) continue;

          const childJob = this.startJob({
            kind: node.kind,
            label: node.label,
            params: node.params,
            dryRun: pipe.dryRun,
            pipelineMeta: {
              pipelineRunId: pipe.pipelineRunId,
              pipelineName: pipe.name,
              nodeId: node.id,
              nodeLabel: node.label,
              stageIndex: node.stageIndex,
              dependsOn: node.dependsOn,
            },
          });
          node.jobId = childJob.jobId;
          node.status = childJob.status;
          node.stage = childJob.stage;
          currentRunning++;
        }
      }

      const stats = this._recomputePipelineStats(pipe);
      const stillActive = pipe.nodes.some((n) => n.enabled && ['pending', 'queued', 'running'].includes(n.status));

      if (!stillActive) {
        pipe.finishedAt = new Date().toISOString();
        if (ctrl.cancelled) pipe.status = 'cancelled';
        else if (stats.failed > 0) pipe.status = 'failed';
        else pipe.status = 'succeeded';
        this._recomputePipelineStats(pipe);
        this.store.savePipeline(pipe);
        this.bus.publish('pipeline', { pipeline: pipe });
        this._runningPipelines.delete(pipe.pipelineRunId);
        return;
      }

      this.store.savePipeline(pipe);
      this.bus.publish('pipeline', { pipeline: pipe });
      setTimeout(tick, 140);
    };

    setTimeout(tick, 20);
  }

  cancelPipeline(pipelineRunId) {
    const pipe = this.store.getPipeline(pipelineRunId);
    if (!pipe) throw new Error(`파이프라인 실행을 찾을 수 없습니다: ${pipelineRunId}`);
    const ctrl = this._runningPipelines.get(pipelineRunId);
    if (ctrl) {
      ctrl.cancelled = true;
    }
    for (const node of pipe.nodes || []) {
      if (node.jobId && (node.status === 'running' || node.status === 'queued')) {
        try { this.cancelJob(node.jobId); } catch { /* ignore */ }
      }
      if (node.status === 'pending' || node.status === 'running' || node.status === 'queued') {
        node.status = 'cancelled';
        node.stage = '취소됨';
      }
    }
    pipe.status = 'cancelled';
    pipe.finishedAt = new Date().toISOString();
    this._recomputePipelineStats(pipe);
    this.store.savePipeline(pipe);
    this.bus.publish('pipeline', { pipeline: pipe });
    return { pipelineRunId, cancelled: true };
  }

  retryPipeline(pipelineRunId, { dryRunOverride = null, actor = 'user' } = {}) {
    const prev = this.store.getPipeline(pipelineRunId);
    if (!prev) throw new Error(`재실행할 파이프라인을 찾을 수 없습니다: ${pipelineRunId}`);
    const stages = dagNodesToStages(prev.nodes || []);
    const freshNodes = (prev.nodes || []).map((n) => ({
      id: n.id,
      label: n.label,
      kind: n.kind,
      params: n.params,
      dependsOn: n.dependsOn,
      enabled: n.enabled,
      uiStage: n.uiStage,
      stageMode: n.stageMode,
    }));
    return this.startPipeline({
      name: prev.name,
      nodes: freshNodes,
      failFast: prev.failFast,
      dryRun: dryRunOverride !== null ? Boolean(dryRunOverride) : Boolean(prev.dryRun),
      maxParallel: prev.maxParallel,
      actor,
      _stages: stages,
    });
  }
}
