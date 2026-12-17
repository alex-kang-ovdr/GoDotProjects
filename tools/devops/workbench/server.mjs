#!/usr/bin/env node
/**
 * PlayHub DevOps Workbench — Standalone HTTP + SSE Server
 *
 * Adapts the OVDR Workbench architecture for PlayHub Cloud Build, Deployment
 * Pipeline Editing, Job Queue & Run History, and Live Status Monitoring.
 *
 * Security model:
 * - Default binds strictly to 127.0.0.1:18360 (loopback local mode).
 * - Non-loopback host (--host 0.0.0.0) refuses to start in mutable mode without
 *   --read-only or --token (>= 12 chars).
 * - Safe static report viewer blocks `previews/` and path traversal.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DEFAULT_REPO_ROOT, isExistingFile } from '../common.mjs';
import { resolveRunFilePath } from '../serve-report.mjs';
import { stopLocalPreview } from '../local-preview.mjs';
import { createManualTriggerPlan } from '../manual-build-test.mjs';
import { localRequest, gameAction } from '../deploy/game-workbench.mjs';
import { EventBus } from './event-bus.mjs';
import { WorkbenchStateStore } from './state-store.mjs';
import { DevOpsMonitor, runLiveSmokeVerify } from './monitor.mjs';
import { JobSupervisor } from './job-supervisor.mjs';
import { STEP_SPECS, SUPPORTED_STEP_KINDS, ETA_BY_KIND } from './step-registry.mjs';
import { mergePresets, savePresetInState, deletePresetInState } from './pipeline-presets.mjs';
import { dagNodesToStages, stagesToDagNodes, validatePipelineGraph, estimateStagesEtaSec } from './dag-engine.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DASHBOARD_HTML_PATH = path.join(HERE, 'dashboard.html');
const TOKEN_COOKIE = 'playhub_devops_wb_token';
const MAX_BODY_BYTES = 1024 * 1024; // 1 MiB

const REPORT_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.log': 'text/plain; charset=utf-8',
  '.png': 'image/png',
};

function isLoopbackHost(host) {
  const h = String(host || '127.0.0.1').trim().toLowerCase();
  return h === '127.0.0.1' || h === 'localhost' || h === '::1';
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request body too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('Invalid JSON payload'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

export function createWorkbenchServer({
  repoRoot = DEFAULT_REPO_ROOT,
  stateDir = null,
  host = '127.0.0.1',
  port = 18360,
  readOnly = false,
  token = '',
  offline = false,
} = {}) {
  const resolvedRoot = path.resolve(repoRoot);
  const resolvedStateDir = stateDir
    ? path.resolve(stateDir)
    : path.join(resolvedRoot, 'artifacts', 'daily-builds', 'workbench-state');
  const buildsRoot = path.join(resolvedRoot, 'artifacts', 'daily-builds');
  const cleanToken = String(token || '').trim();

  if (!isLoopbackHost(host) && !readOnly && cleanToken.length < 12) {
    throw new Error(
      `Refusing to bind mutable DevOps Workbench on non-loopback host '${host}' without --read-only or --token (>= 12 chars).`,
    );
  }

  const mode = readOnly ? 'readonly' : cleanToken ? 'token' : 'local';
  const bus = new EventBus();
  const store = new WorkbenchStateStore(resolvedStateDir);
  const monitor = new DevOpsMonitor({ repoRoot: resolvedRoot, offline });
  const supervisor = new JobSupervisor({ repoRoot: resolvedRoot, stateStore: store, eventBus: bus });

  const getAccessInfo = (req) => {
    const authHeader = String(req.headers.authorization || '');
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const cookies = parseCookies(req.headers.cookie);
    const cookieToken = cookies[TOKEN_COOKIE] || '';
    const tokenValid = cleanToken
      ? timingSafeEqualStr(bearer, cleanToken) || timingSafeEqualStr(cookieToken, cleanToken)
      : false;
    const authenticated = !cleanToken || tokenValid;
    const canRead = mode === 'readonly' || authenticated;
    const canMutate = !readOnly && authenticated;
    return {
      mode,
      readOnly: Boolean(readOnly),
      tokenEnabled: Boolean(cleanToken),
      authenticated,
      canRead,
      canMutate,
      host,
      port,
    };
  };

  const requireMutate = (req, res) => {
    const acc = getAccessInfo(req);
    if (!acc.canMutate) {
      sendJson(res, acc.readOnly ? 403 : 401, {
        error: acc.readOnly
          ? '읽기 전용 모드에서는 빌드·배포·편집 변경 작업을 실행할 수 없습니다.'
          : '인증 토큰이 필요합니다.',
        access: acc,
      });
      return false;
    }
    return true;
  };

  const requireRead = (req, res) => {
    const acc = getAccessInfo(req);
    if (!acc.canRead) {
      sendJson(res, 401, { error: '인증 토큰이 필요합니다.', access: acc });
      return false;
    }
    return true;
  };

  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');

    const url = new URL(req.url || '/', `http://${req.headers.host || `${host}:${port}`}`);
    const pathname = url.pathname;
    const method = req.method || 'GET';

    try {
      // Public Health & Access
      if (method === 'GET' && pathname === '/health') {
        sendJson(res, 200, {
          ok: true,
          service: 'playhub-devops-workbench',
          version: '1.0.0',
          mode,
          repoRoot: resolvedRoot,
          sseClients: bus.subscriberCount,
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/access') {
        sendJson(res, 200, getAccessInfo(req));
        return;
      }

      if (method === 'POST' && pathname === '/api/auth') {
        const body = await readJsonBody(req);
        if (!cleanToken) {
          sendJson(res, 200, getAccessInfo(req));
          return;
        }
        if (!timingSafeEqualStr(body?.token, cleanToken)) {
          sendJson(res, 401, { error: '토큰이 일치하지 않습니다.' });
          return;
        }
        res.setHeader('Set-Cookie', `${TOKEN_COOKIE}=${encodeURIComponent(cleanToken)}; Path=/; HttpOnly; SameSite=Strict`);
        sendJson(res, 200, { ...getAccessInfo(req), authenticated: true, canRead: true, canMutate: !readOnly });
        return;
      }

      if (method === 'POST' && pathname === '/api/logout') {
        res.setHeader('Set-Cookie', `${TOKEN_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict`);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (method === 'POST' && pathname === '/api/game-only') {
        if (!requireMutate(req, res)) return;
        const boundPort = server.address()?.port ?? port;
        if (mode !== 'local' || !localRequest(req, boundPort)) {
          sendJson(res, 403, {error:'로컬 워크벤치에서만 사용할 수 있습니다.'});
          return;
        }
        sendJson(res, 200, await gameAction(await readJsonBody(req), supervisor));
        return;
      }

      // Main Dashboard HTML
      if ((method === 'GET' || method === 'HEAD') && (pathname === '/' || pathname === '/index.html' || pathname === '/dashboard')) {
        if (!isExistingFile(DASHBOARD_HTML_PATH)) {
          res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('dashboard.html not built yet. Run: node tools/devops/workbench/build-ui.mjs');
          return;
        }
        let html = fs.readFileSync(DASHBOARD_HTML_PATH, 'utf8');
        const panel = path.resolve(HERE, '../deploy/game-workbench.html');
        if (mode === 'local' && isExistingFile(panel)) {
          const marker = '<section class="panel" id="panel-deploy" data-panel="deploy">';
          html = html.replace(marker, () => marker + fs.readFileSync(panel,'utf8'));
        }
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store, must-revalidate',
        });
        res.end(method === 'HEAD' ? undefined : html);
        return;
      }

      // SSE Real-Time Stream
      if (method === 'GET' && pathname === '/api/events') {
        if (!requireRead(req, res)) return;
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        });
        const writeEvent = (type, data) => {
          res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
        };
        writeEvent('hello', {
          service: 'playhub-devops-workbench',
          ts: new Date().toISOString(),
          mode,
        });
        const unsubscribe = bus.subscribe((env) => {
          writeEvent(env.type, env);
        });
        const ping = setInterval(() => {
          try {
            res.write(': ping\n\n');
          } catch {
            // ignore
          }
        }, 15000);
        req.on('close', () => {
          clearInterval(ping);
          unsubscribe();
        });
        return;
      }

      // Unified Bootstrap / Adaptive Poll
      if (method === 'GET' && pathname === '/api/poll') {
        if (!requireRead(req, res)) return;
        const force = url.searchParams.get('force') === '1';
        const sinceSeq = Number(url.searchParams.get('since_seq') || 0);
        const monitorSnap = await monitor.getSnapshot({ force });
        const queue = supervisor.listState();
        const presets = mergePresets(store.getPresetsState());
        sendJson(res, 200, {
          ts: new Date().toISOString(),
          access: getAccessInfo(req),
          steps: STEP_SPECS,
          etaByKind: ETA_BY_KIND,
          presets,
          queue,
          monitor: monitorSnap,
          activity: store.listActivity(sinceSeq, 60),
        });
        return;
      }

      // Monitor & GHA Drilldown
      if (method === 'GET' && pathname === '/api/monitor') {
        if (!requireRead(req, res)) return;
        const force = url.searchParams.get('force') === '1';
        sendJson(res, 200, await monitor.getSnapshot({ force }));
        return;
      }

      const ghaMatch = /^\/api\/monitor\/gha-run\/([0-9]+)$/.exec(pathname);
      if (method === 'GET' && ghaMatch) {
        if (!requireRead(req, res)) return;
        sendJson(res, 200, await monitor.getGitHubRunDetail(ghaMatch[1]));
        return;
      }

      if (method === 'POST' && pathname === '/api/monitor/probe') {
        if (!requireRead(req, res)) return;
        const body = await readJsonBody(req);
        const result = await runLiveSmokeVerify(body?.baseUrl);
        sendJson(res, 200, result);
        return;
      }

      // Step Catalog & Manual Trigger Plan Preview
      if (method === 'GET' && pathname === '/api/steps') {
        if (!requireRead(req, res)) return;
        sendJson(res, 200, { steps: STEP_SPECS, etaByKind: ETA_BY_KIND });
        return;
      }

      if (method === 'POST' && pathname === '/api/plan/manual') {
        if (!requireRead(req, res)) return;
        const body = await readJsonBody(req);
        const plan = createManualTriggerPlan({
          repoRoot: resolvedRoot,
          ref: body?.ref || 'HEAD',
          buildTarget: body?.buildTarget || 'github-actions',
          testTarget: body?.testTarget || 'dev-tag',
          localBasePort: Number(body?.localBasePort) || 18280,
        });
        sendJson(res, 200, plan);
        return;
      }

      // Presets CRUD
      if (method === 'GET' && pathname === '/api/presets') {
        if (!requireRead(req, res)) return;
        sendJson(res, 200, { presets: mergePresets(store.getPresetsState()) });
        return;
      }

      if (method === 'POST' && pathname === '/api/presets') {
        if (!requireMutate(req, res)) return;
        const body = await readJsonBody(req);
        const nodes = stagesToDagNodes(body?.stages || []);
        validatePipelineGraph(nodes, SUPPORTED_STEP_KINDS);
        const { state, saved } = savePresetInState(store.getPresetsState(), body);
        store.savePresetsState(state);
        const act = store.recordActivity({
          actor: 'user',
          tool: 'preset:save',
          summary: `파이프라인 프리셋 '${saved.name}' 저장`,
          meta: { presetId: saved.id },
        });
        bus.publish('activity', { event: act });
        sendJson(res, 200, { saved, presets: mergePresets(state) });
        return;
      }

      if (method === 'POST' && pathname === '/api/presets/reset') {
        if (!requireMutate(req, res)) return;
        const { state } = deletePresetInState(store.getPresetsState(), { resetBuiltins: true });
        store.savePresetsState(state);
        sendJson(res, 200, { reset: true, presets: mergePresets(state) });
        return;
      }

      const presetDelMatch = /^\/api\/presets\/([^/]+)$/.exec(pathname);
      if (method === 'DELETE' && presetDelMatch) {
        if (!requireMutate(req, res)) return;
        const presetId = decodeURIComponent(presetDelMatch[1]);
        const { state, deletedId } = deletePresetInState(store.getPresetsState(), { presetId });
        store.savePresetsState(state);
        sendJson(res, 200, { deletedId, presets: mergePresets(state) });
        return;
      }

      // Jobs API
      if (method === 'GET' && pathname === '/api/jobs') {
        if (!requireRead(req, res)) return;
        sendJson(res, 200, supervisor.listState());
        return;
      }

      if (method === 'POST' && pathname === '/api/jobs') {
        if (!requireMutate(req, res)) return;
        const body = await readJsonBody(req);
        const job = supervisor.startJob({
          kind: body?.kind,
          label: body?.label || null,
          params: body?.params || {},
          dryRun: body?.dryRun !== false,
        });
        sendJson(res, 201, { job });
        return;
      }

      const jobLogsMatch = /^\/api\/jobs\/([^/]+)\/logs$/.exec(pathname);
      if (method === 'GET' && jobLogsMatch) {
        if (!requireRead(req, res)) return;
        const jobId = decodeURIComponent(jobLogsMatch[1]);
        const tail = Number(url.searchParams.get('tail') || 400);
        sendJson(res, 200, supervisor.getJobLogs(jobId, tail));
        return;
      }

      const jobCancelMatch = /^\/api\/jobs\/([^/]+)\/cancel$/.exec(pathname);
      if (method === 'POST' && jobCancelMatch) {
        if (!requireMutate(req, res)) return;
        const jobId = decodeURIComponent(jobCancelMatch[1]);
        sendJson(res, 200, supervisor.cancelJob(jobId));
        return;
      }

      const jobRetryMatch = /^\/api\/jobs\/([^/]+)\/retry$/.exec(pathname);
      if (method === 'POST' && jobRetryMatch) {
        if (!requireMutate(req, res)) return;
        const jobId = decodeURIComponent(jobRetryMatch[1]);
        const body = await readJsonBody(req);
        const job = supervisor.retryJob(jobId, {
          dryRunOverride: typeof body?.dryRun === 'boolean' ? body.dryRun : null,
        });
        sendJson(res, 201, { job });
        return;
      }

      // Pipelines API
      if (method === 'GET' && pathname === '/api/pipelines') {
        if (!requireRead(req, res)) return;
        sendJson(res, 200, { pipelines: store.listPipelines() });
        return;
      }

      if (method === 'POST' && pathname === '/api/pipelines/validate') {
        if (!requireRead(req, res)) return;
        const body = await readJsonBody(req);
        const nodes = Array.isArray(body?.stages) ? stagesToDagNodes(body.stages) : body?.nodes || [];
        const validated = validatePipelineGraph(nodes, SUPPORTED_STEP_KINDS);
        const stages = Array.isArray(body?.stages) ? body.stages : dagNodesToStages(validated.nodes);
        sendJson(res, 200, {
          ok: true,
          ...validated,
          etaSec: estimateStagesEtaSec(stages, ETA_BY_KIND),
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/pipelines/run') {
        if (!requireMutate(req, res)) return;
        const body = await readJsonBody(req);
        const nodes = Array.isArray(body?.stages) ? stagesToDagNodes(body.stages) : body?.nodes || [];
        const pipeline = supervisor.startPipeline({
          name: body?.name || '커스텀 파이프라인',
          nodes,
          failFast: body?.failFast !== false,
          dryRun: body?.dryRun !== false,
          maxParallel: Number(body?.maxParallel) || 4,
        });
        sendJson(res, 201, { pipeline });
        return;
      }

      const pipeCancelMatch = /^\/api\/pipelines\/([^/]+)\/cancel$/.exec(pathname);
      if (method === 'POST' && pipeCancelMatch) {
        if (!requireMutate(req, res)) return;
        const pipelineRunId = decodeURIComponent(pipeCancelMatch[1]);
        sendJson(res, 200, supervisor.cancelPipeline(pipelineRunId));
        return;
      }

      const pipeRetryMatch = /^\/api\/pipelines\/([^/]+)\/retry$/.exec(pathname);
      if (method === 'POST' && pipeRetryMatch) {
        if (!requireMutate(req, res)) return;
        const pipelineRunId = decodeURIComponent(pipeRetryMatch[1]);
        const body = await readJsonBody(req);
        const pipeline = supervisor.retryPipeline(pipelineRunId, {
          dryRunOverride: typeof body?.dryRun === 'boolean' ? body.dryRun : null,
        });
        sendJson(res, 201, { pipeline });
        return;
      }

      // Local Previews Stop / Cleanup
      const previewActMatch = /^\/api\/previews\/([^/]+)\/(stop|cleanup)$/.exec(pathname);
      if (method === 'POST' && previewActMatch) {
        if (!requireMutate(req, res)) return;
        const runId = decodeURIComponent(previewActMatch[1]);
        const action = previewActMatch[2];
        const result = stopLocalPreview({
          repoRoot: resolvedRoot,
          runId,
          cleanup: action === 'cleanup',
        });
        sendJson(res, 200, result);
        return;
      }

      // Safe Static Daily Build Report Viewer (reuses resolveRunFilePath security guard)
      if ((method === 'GET' || method === 'HEAD') && pathname.startsWith('/runs/')) {
        if (!requireRead(req, res)) return;
        let rel = null;
        try {
          rel = decodeURIComponent(pathname.slice('/runs/'.length));
        } catch {
          rel = null;
        }
        const target = rel === null ? null : resolveRunFilePath(buildsRoot, rel);
        if (!target) {
          res.writeHead(400);
          res.end('Bad path');
          return;
        }
        const ext = path.extname(target).toLowerCase();
        if (!REPORT_MIME[ext] || !isExistingFile(target)) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        res.writeHead(200, { 'Content-Type': REPORT_MIME[ext], 'Cache-Control': 'no-cache' });
        if (method === 'HEAD') res.end();
        else fs.createReadStream(target).pipe(res);
        return;
      }

      sendJson(res, 404, { error: `Not found: ${method} ${pathname}` });
    } catch (err) {
      const code = Number(err?.statusCode) || 400;
      sendJson(res, code, { error: err?.message || String(err) });
    }
  });

  return {
    server,
    bus,
    store,
    monitor,
    supervisor,
    listen() {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          const addr = server.address();
          const actualPort = typeof addr === 'object' && addr ? addr.port : port;
          resolve({ host, port: actualPort, url: `http://${host}:${actualPort}/`, mode });
        });
      });
    },
    close() {
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

function parseCliArgs(argv) {
  const opts = {
    repoRoot: DEFAULT_REPO_ROOT,
    host: '127.0.0.1',
    port: 18360,
    readOnly: false,
    token: process.env.PLAYHUB_DEVOPS_WB_TOKEN || '',
    offline: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (t === '--help' || t === '-h') opts.help = true;
    else if (t === '--read-only') opts.readOnly = true;
    else if (t === '--offline') opts.offline = true;
    else if (t === '--repo-root') opts.repoRoot = path.resolve(argv[++i]);
    else if (t === '--host') opts.host = argv[++i];
    else if (t === '--port') opts.port = Number(argv[++i]);
    else if (t === '--token') opts.token = argv[++i];
  }
  return opts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(
      'PlayHub DevOps Workbench Server\n' +
        'Usage: node tools/devops/workbench/server.mjs [--port 18360] [--host 127.0.0.1] [--read-only] [--token <secret>] [--offline]',
    );
    process.exit(0);
  }
  const wb = createWorkbenchServer(opts);
  const info = await wb.listen();
  console.log(`PlayHub DevOps Workbench READY at ${info.url} (mode=${info.mode})`);
}
