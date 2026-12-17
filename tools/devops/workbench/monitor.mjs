/**
 * PlayHub DevOps Workbench — Live Status Monitor
 *
 * Aggregates read-only operational telemetry with lightweight TTL caching:
 * - Live Cloud Run services (Dev Hub, Stage Hub, Firebase Hosting) via HTTPS probe
 * - GitHub Actions recent runs & on-demand per-run job/step drilldown
 * - CLI / Toolchain readiness (node, node24, git, gh, gcloud, python)
 * - Git refs (branches, commits), worktrees, local previews, daily builds & morning briefing
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  DEFAULT_REPO_ROOT,
  getGitMetadata,
  isExistingDir,
  isExistingFile,
  resolveNode24,
  resolvePython,
  safeGit,
} from '../common.mjs';
import { generateMorningBriefing } from '../briefing.mjs';
import { listGitRefs } from '../manual-build-test.mjs';
import { listLocalPreviews } from '../local-preview.mjs';

const execFileAsync = promisify(execFile);

export const GITHUB_REPO = 'alex-kang-ovdr/GoDotProjects';

export const LIVE_ENDPOINTS = [
  {
    id: 'dev-hub',
    name: 'PlayHub Dev (Cloud Run)',
    env: 'dev',
    baseUrl: 'https://playhub-hub-88778617121.us-west1.run.app',
  },
  {
    id: 'stage-hub',
    name: 'PlayHub Stage Slot (0% Canary)',
    env: 'stage',
    baseUrl: 'https://stage---playhub-hub-88778617121.us-west1.run.app',
  },
  {
    id: 'dev-hosting',
    name: 'PlayHub Firebase Hosting (Dev)',
    env: 'hosting',
    baseUrl: 'https://playhub-dev-2611.web.app',
  },
];

export const WORKFLOW_CATALOG = [
  {
    file: 'cloudrun-pipeline.yml',
    name: 'PlayHub & PlayForge Cloud Run Pipeline',
    category: 'deploy',
    runner: 'ubuntu-latest',
    schedule: 'Push(PlayHub-Platform) + Manual',
  },
  {
    file: 'daily-ci.yml',
    name: 'PlayHub Deterministic Daily CI',
    category: 'cloud-build',
    runner: 'ubuntu-latest',
    schedule: '매일 03:30 KST + Manual',
  },
  {
    file: 'pr-fast-gate.yml',
    name: 'PR Fast Gate (Tier 1)',
    category: 'verify',
    runner: 'ubuntu-latest',
    schedule: 'PR / Push + Manual',
  },
  {
    file: 'aos-playhub-ci.yml',
    name: 'Android (AOS) APK + App Tester CI',
    category: 'mobile',
    runner: 'ubuntu-latest',
    schedule: 'Path Push / PR + Manual',
  },
  {
    file: 'ios-playhub-ci.yml',
    name: 'iOS IPA & Simulator Verification',
    category: 'mobile',
    runner: 'macos-15',
    schedule: 'Path Push / PR + Manual',
  },
  {
    file: 'linux-ds-multiplayer.yml',
    name: 'Linux Dedicated Server & NetFramework CI',
    category: 'server',
    runner: 'ubuntu-latest',
    schedule: 'Manual Dispatch',
  },
];

async function fetchJsonTimed(url, { timeoutMs = 8000, headers = {} } = {}) {
  const started = Date.now();
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'PlayHub-DevOps-Workbench/1.0',
        Accept: 'application/json',
        ...headers,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const latencyMs = Date.now() - started;
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, latencyMs, json, text: text.slice(0, 400) };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      latencyMs: Date.now() - started,
      json: null,
      error: err?.name === 'TimeoutError' ? 'Timeout' : err?.message || String(err),
    };
  }
}

export async function probeLiveEndpoint(endpoint, { timeoutMs = 7000 } = {}) {
  const base = String(endpoint.baseUrl || '').replace(/\/+$/, '');
  const ver = await fetchJsonTimed(`${base}/api/version`, { timeoutMs });
  const buildInfo = ver.json?.buildInfo || ver.json || {};
  return {
    id: endpoint.id,
    name: endpoint.name,
    env: endpoint.env,
    baseUrl: base,
    ok: ver.ok,
    status: ver.status,
    latencyMs: ver.latencyMs,
    buildId: buildInfo.buildId || null,
    buildCode: buildInfo.buildCode || null,
    channel: buildInfo.channel || null,
    updatePolicy: buildInfo.updatePolicy || null,
    commit: buildInfo.commit ? String(buildInfo.commit).slice(0, 8) : null,
    error: ver.error || (ver.ok ? null : `HTTP ${ver.status}`),
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Full live HTTP smoke test mirroring tools/devops/verify-cloudrun-live.ps1
 */
export async function runLiveSmokeVerify(baseUrl, { onLog = null, timeoutMs = 10000 } = {}) {
  const base = String(baseUrl || LIVE_ENDPOINTS[0].baseUrl).replace(/\/+$/, '');
  const log = (line) => {
    if (typeof onLog === 'function') onLog(line);
  };
  log(`[live-smoke] Target: ${base}`);

  const checks = [
    { id: 'version', path: '/api/version', required: true },
    { id: 'session', path: '/api/session', required: true },
    { id: 'billing_catalog', path: '/api/billing/catalog?currency=KRW&channel=web_browser', required: true },
    { id: 'billing_wallet', path: '/api/billing/wallet', required: false },
    { id: 'store_session', path: '/api/store/session', required: false },
    { id: 'forge_session', path: '/forge/api/session', required: false },
  ];

  const results = [];
  let cookieHeader = '';
  for (const chk of checks) {
    const started = Date.now();
    try {
      const res = await fetch(`${base}${chk.path}`, {
        headers: {
          'User-Agent': 'PlayHub-DevOps-Workbench/1.0',
          ...(cookieHeader ? { Cookie: cookieHeader } : {}),
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      const setCookie = res.headers.getSetCookie?.() || [];
      if (setCookie.length) {
        cookieHeader = setCookie.map((c) => c.split(';')[0]).join('; ');
      }
      const latencyMs = Date.now() - started;
      const bodyText = await res.text();
      let parsed = null;
      try {
        parsed = JSON.parse(bodyText);
      } catch {
        parsed = null;
      }
      const ok = res.ok;
      let detail = `HTTP ${res.status} (${latencyMs}ms)`;
      if (chk.id === 'version' && parsed?.buildInfo) {
        detail += ` buildId=${parsed.buildInfo.buildId || '?'} code=${parsed.buildInfo.buildCode || '?'}`;
      } else if (chk.id === 'session' && parsed) {
        detail += ` session=${Boolean(parsed.sessionId)} google=${Boolean(parsed.googleEnabled)} email=${Boolean(parsed.emailEnabled)}`;
      } else if (chk.id === 'billing_catalog' && parsed) {
        detail += ` mode=${parsed.billingMode || 'unknown'}`;
      } else if (chk.id === 'forge_session' && parsed) {
        detail += ` auth=${Boolean(parsed.authenticated)}`;
      }
      log(`[live-smoke] ${ok ? 'PASS' : chk.required ? 'FAIL' : 'WARN'} ${chk.id} (${chk.path}) -> ${detail}`);
      results.push({ id: chk.id, path: chk.path, ok, required: chk.required, status: res.status, latencyMs, detail, data: parsed });
    } catch (err) {
      const latencyMs = Date.now() - started;
      const msg = err?.message || String(err);
      log(`[live-smoke] ${chk.required ? 'FAIL' : 'WARN'} ${chk.id} (${chk.path}) -> ERROR: ${msg}`);
      results.push({ id: chk.id, path: chk.path, ok: false, required: chk.required, status: 0, latencyMs, detail: msg });
    }
  }

  const requiredFailed = results.filter((r) => r.required && !r.ok);
  const ok = requiredFailed.length === 0;
  log(`[live-smoke] Summary: ${results.filter((r) => r.ok).length}/${results.length} OK (required failures: ${requiredFailed.length})`);
  return {
    ok,
    baseUrl: base,
    passedCount: results.filter((r) => r.ok).length,
    totalCount: results.length,
    requiredFailedCount: requiredFailed.length,
    checks: results,
    checkedAt: new Date().toISOString(),
  };
}

async function execVersionCheck(cmd, args, timeoutMs = 4000) {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      timeout: timeoutMs,
      windowsHide: true,
    });
    const line = String(stdout || stderr || '').trim().split(/\r?\n/)[0] || 'ok';
    return { ok: true, version: line.slice(0, 90) };
  } catch (err) {
    return { ok: false, version: null, error: err?.code === 'ENOENT' ? '미설치' : (err?.message || '실패').slice(0, 80) };
  }
}

async function getGhTokenCached(cache) {
  const now = Date.now();
  if (cache.ghTokenCheckedAt && now - cache.ghTokenCheckedAt < 300000) {
    return cache.ghToken;
  }
  if (cache.ghTokenPromise) return cache.ghTokenPromise;
  cache.ghTokenPromise = (async () => {
    try {
      const { stdout } = await execFileAsync('gh', ['auth', 'token', '--hostname', 'github.com'], {
        timeout: 4500,
        windowsHide: true,
      });
      cache.ghToken = String(stdout || '').trim() || null;
    } catch {
      cache.ghToken = null;
    } finally {
      cache.ghTokenCheckedAt = Date.now();
      cache.ghTokenPromise = null;
    }
    return cache.ghToken;
  })();
  return cache.ghTokenPromise;
}

export async function fetchGitHubWorkflowRuns({ repo = GITHUB_REPO, perPage = 15, token = null, timeoutMs = 8000 } = {}) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const url = `https://api.github.com/repos/${repo}/actions/runs?per_page=${perPage}`;
  const res = await fetchJsonTimed(url, { timeoutMs, headers });
  if (!res.ok || !res.json) {
    return {
      ok: false,
      repo,
      error: res.error || `GitHub API HTTP ${res.status}`,
      runs: [],
      checkedAt: new Date().toISOString(),
    };
  }
  const runs = (res.json.workflow_runs || []).map((w) => ({
    id: w.id,
    runNumber: w.run_number,
    name: w.name,
    workflowPath: w.path || '',
    event: w.event,
    status: w.status,
    conclusion: w.conclusion,
    branch: w.head_branch,
    sha: w.head_sha ? String(w.head_sha).slice(0, 8) : '',
    fullSha: w.head_sha || '',
    commitMessage: String(w.head_commit?.message || '').split(/\r?\n/)[0].slice(0, 100),
    actor: w.actor?.login || '',
    createdAt: w.created_at,
    updatedAt: w.updated_at,
    htmlUrl: w.html_url,
  }));
  return {
    ok: true,
    repo,
    totalCount: res.json.total_count ?? runs.length,
    runs,
    checkedAt: new Date().toISOString(),
  };
}

export async function fetchGitHubRunJobs(runId, { repo = GITHUB_REPO, token = null, timeoutMs = 8000 } = {}) {
  const cleanId = String(runId || '').replace(/[^0-9]/g, '');
  if (!cleanId) throw new Error('유효한 GitHub Actions runId가 필요합니다.');
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const url = `https://api.github.com/repos/${repo}/actions/runs/${cleanId}/jobs?per_page=30`;
  const res = await fetchJsonTimed(url, { timeoutMs, headers });
  if (!res.ok || !res.json) {
    return { ok: false, runId: cleanId, error: res.error || `HTTP ${res.status}`, jobs: [] };
  }
  const jobs = (res.json.jobs || []).map((j) => ({
    id: j.id,
    name: j.name,
    status: j.status,
    conclusion: j.conclusion,
    startedAt: j.started_at,
    completedAt: j.completed_at,
    runnerName: j.runner_name || null,
    htmlUrl: j.html_url,
    steps: (j.steps || []).map((s) => ({
      number: s.number,
      name: s.name,
      status: s.status,
      conclusion: s.conclusion,
      startedAt: s.started_at,
      completedAt: s.completed_at,
    })),
  }));
  return { ok: true, runId: cleanId, jobs, checkedAt: new Date().toISOString() };
}

export function listDailyBuildsSummary(repoRoot = DEFAULT_REPO_ROOT) {
  const buildsRoot = path.join(path.resolve(repoRoot), 'artifacts', 'daily-builds');
  if (!isExistingDir(buildsRoot)) return [];
  const items = [];
  for (const entry of fs.readdirSync(buildsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const lower = entry.name.toLowerCase();
    if (lower === 'previews' || lower === 'workbench-state') continue;
    const runDir = path.join(buildsRoot, entry.name);
    const unified = path.join(runDir, 'DAILY_BUILD_MANIFEST.json');
    const det = path.join(runDir, 'deterministic-manifest.json');
    const manifestPath = isExistingFile(unified) ? unified : isExistingFile(det) ? det : null;
    if (!manifestPath) continue;
    try {
      const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      items.push({
        runId: m.runId || entry.name,
        dirName: entry.name,
        overallStatus: m.overallStatus || 'unknown',
        mode: m.mode || m.deterministicSource || 'local',
        commit: m.git?.shortCommit || '—',
        branch: m.git?.branch || '—',
        durationMs: m.durationMs ?? 0,
        finishedAt: m.finishedAt || m.startedAt || '',
        summary: m.summary || {},
        stagesCount: (m.stages || []).length,
        artifacts: (m.artifacts || []).map((a) => ({
          relativePath: a.relativePath,
          bytes: a.bytes,
          sha256: a.sha256,
        })),
        archiveStatus: m.archive?.archiveStatus || 'none',
        reportFile: isExistingFile(path.join(runDir, 'DAILY_REPORT.html'))
          ? 'DAILY_REPORT.html'
          : isExistingFile(path.join(runDir, 'deterministic-report.html'))
            ? 'deterministic-report.html'
            : null,
        manifestFile: isExistingFile(unified) ? 'DAILY_BUILD_MANIFEST.json' : 'deterministic-manifest.json',
      });
    } catch {
      // ignore corrupted manifest
    }
  }
  return items.sort((a, b) => String(b.finishedAt).localeCompare(String(a.finishedAt)));
}

export function listWorktreesCompact(repoRoot = DEFAULT_REPO_ROOT) {
  const raw = safeGit(repoRoot, ['worktree', 'list', '--porcelain']);
  if (!raw) return [];
  const entries = [];
  let curr = null;
  for (const line of raw.split(/\r?\n/)) {
    if (line.startsWith('worktree ')) {
      if (curr) entries.push(curr);
      curr = { path: line.slice('worktree '.length).trim(), head: '', branch: 'detached' };
    } else if (curr && line.startsWith('HEAD ')) {
      curr.head = line.slice(5).trim().slice(0, 8);
    } else if (curr && line.startsWith('branch ')) {
      curr.branch = line.slice(7).trim().replace(/^refs\/heads\//, '');
    }
  }
  if (curr) entries.push(curr);
  return entries
    .filter((w) => /DevOps|Platform|Admin|Cloud|Hub|Deploy/i.test(w.branch) || /PlayHub-DevOps/i.test(w.path))
    .slice(0, 16);
}

export class DevOpsMonitor {
  constructor({ repoRoot = DEFAULT_REPO_ROOT, offline = false } = {}) {
    this.repoRoot = path.resolve(repoRoot);
    this.offline = Boolean(offline);
    this._cache = {
      tools: null,
      toolsAt: 0,
      live: null,
      liveAt: 0,
      gha: null,
      ghaAt: 0,
      ghToken: null,
      ghTokenCheckedAt: 0,
    };
  }

  async checkToolchain(force = false) {
    const now = Date.now();
    if (!force && this._cache.tools && now - this._cache.toolsAt < 60000) {
      return this._cache.tools;
    }
    const node24Path = resolveNode24(this.repoRoot);
    const pythonPath = resolvePython();
    const [nodeVer, node24Ver, gitVer, ghVer, gcloudVer, pythonVer] = await Promise.all([
      execVersionCheck(process.execPath, ['--version']),
      execVersionCheck(node24Path, ['--version']),
      execVersionCheck('git', ['--version']),
      execVersionCheck('gh', ['--version']),
      process.platform === 'win32'
        ? execVersionCheck('cmd.exe', ['/d', '/s', '/c', 'gcloud --version'], 8000)
        : execVersionCheck('gcloud', ['--version'], 6000),
      pythonPath ? execVersionCheck(pythonPath, ['--version']) : Promise.resolve({ ok: false, version: null, error: '미설치' }),
    ]);

    let ghAuthenticated = false;
    if (ghVer.ok) {
      const token = await getGhTokenCached(this._cache);
      ghAuthenticated = Boolean(token);
    }

    const tools = [
      { id: 'node24', label: 'Node.js 24 (런타임)', ok: node24Ver.ok, detail: node24Ver.version || node24Ver.error, path: node24Path },
      { id: 'node', label: 'System Node', ok: nodeVer.ok, detail: nodeVer.version || nodeVer.error },
      { id: 'git', label: 'Git CLI', ok: gitVer.ok, detail: gitVer.version || gitVer.error },
      { id: 'gh', label: 'GitHub CLI (gh)', ok: ghVer.ok && ghAuthenticated, warn: ghVer.ok && !ghAuthenticated, detail: ghVer.ok ? `${ghVer.version} (${ghAuthenticated ? 'github.com 인증됨' : '미인증'})` : ghVer.error },
      { id: 'gcloud', label: 'Google Cloud SDK', ok: gcloudVer.ok, detail: gcloudVer.version || gcloudVer.error },
      { id: 'python', label: 'Python 3', ok: pythonVer.ok, detail: pythonVer.version || pythonVer.error },
    ];
    this._cache.tools = tools;
    this._cache.toolsAt = now;
    return tools;
  }

  async checkLiveEndpoints(force = false) {
    const now = Date.now();
    if (this.offline) {
      return LIVE_ENDPOINTS.map((ep) => ({
        ...ep,
        ok: false,
        status: 0,
        latencyMs: 0,
        error: 'Offline mode',
        checkedAt: new Date().toISOString(),
      }));
    }
    if (!force && this._cache.live && now - this._cache.liveAt < 20000) {
      return this._cache.live;
    }
    const results = await Promise.all(LIVE_ENDPOINTS.map((ep) => probeLiveEndpoint(ep)));
    this._cache.live = results;
    this._cache.liveAt = now;
    return results;
  }

  async checkGitHubRuns(force = false) {
    const now = Date.now();
    if (this.offline) {
      return { ok: false, repo: GITHUB_REPO, error: 'Offline mode', runs: [], checkedAt: new Date().toISOString() };
    }
    if (!force && this._cache.gha && now - this._cache.ghaAt < 20000) {
      return this._cache.gha;
    }
    const token = await getGhTokenCached(this._cache);
    const data = await fetchGitHubWorkflowRuns({ repo: GITHUB_REPO, perPage: 15, token });
    this._cache.gha = data;
    this._cache.ghaAt = now;
    return data;
  }

  async getGitHubRunDetail(runId) {
    if (this.offline) {
      return { ok: false, runId: String(runId), error: 'Offline mode', jobs: [] };
    }
    const token = await getGhTokenCached(this._cache);
    return fetchGitHubRunJobs(runId, { repo: GITHUB_REPO, token });
  }

  async getSnapshot({ force = false } = {}) {
    const [tools, liveEndpoints, gha, briefing] = await Promise.all([
      this.checkToolchain(force),
      this.checkLiveEndpoints(force),
      this.checkGitHubRuns(force),
      generateMorningBriefing({ repoRoot: this.repoRoot }),
    ]);

    const git = getGitMetadata(this.repoRoot);
    const refs = listGitRefs(this.repoRoot, 20);
    const previews = listLocalPreviews(this.repoRoot);
    const dailyBuilds = listDailyBuildsSummary(this.repoRoot);
    const worktrees = listWorktreesCompact(this.repoRoot);

    return {
      checkedAt: new Date().toISOString(),
      repoRoot: this.repoRoot,
      githubRepo: GITHUB_REPO,
      git,
      refs,
      worktrees,
      workflows: WORKFLOW_CATALOG,
      tools,
      liveEndpoints,
      gha,
      briefing,
      previews,
      dailyBuilds,
    };
  }
}
