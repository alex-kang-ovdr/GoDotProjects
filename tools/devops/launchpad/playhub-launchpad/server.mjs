import http from 'node:http';
import { allowLocalRequest } from '../local-access.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import crypto from 'node:crypto';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_DIR = path.join(__dirname, 'web');
const OVERRIDES_FILE = path.join(__dirname, 'env-overrides.json');
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..');

const PORT = Number(process.env.PLAYHUB_LAUNCHPAD_PORT || getArgValue('--port') || 18495);
const HOST = process.env.PLAYHUB_LAUNCHPAD_HOST || getArgValue('--host') || '127.0.0.1';

const PLAYHUB_PLATFORM_ROOT = path.resolve(process.env.PLAYHUB_PLATFORM_ROOT || REPO_ROOT);
const HUB_AOS_ROOT = path.resolve(process.env.HUB_AOS_ROOT || path.resolve(REPO_ROOT, '..', 'Hub-AOS'));
const NODE24_EXE = process.env.PLAYHUB_NODE24 || path.join(PLAYHUB_PLATFORM_ROOT, 'artifacts', 'local-runtime', 'node24', 'node.exe');

function getArgValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  const eq = process.argv.find((a) => a.startsWith(`${flag}=`));
  return eq ? eq.slice(flag.length + 1) : null;
}

function resolveNode24() {
  return fs.existsSync(NODE24_EXE) ? NODE24_EXE : process.execPath;
}

function resolveAndroidSdkTool(subpath) {
  const candidates = [
    process.env.ANDROID_SDK_ROOT ? path.join(process.env.ANDROID_SDK_ROOT, subpath) : '',
    process.env.ANDROID_HOME ? path.join(process.env.ANDROID_HOME, subpath) : '',
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk', subpath) : '',
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return path.basename(subpath);
}

const ADB_BIN = resolveAndroidSdkTool('platform-tools\\adb.exe');
const EMULATOR_BIN = resolveAndroidSdkTool('emulator\\emulator.exe');

// ==========================================
// Canonical PlayHub Environments (5 Envs x 3 Services)
// ==========================================
export const DEFAULT_ENVIRONMENTS = [
  {
    id: 'local',
    label: '로컬 데브 (Local)',
    shortLabel: 'Local Dev',
    badge: 'LOCAL',
    tone: 'emerald',
    isLocal: true,
    gcpHubProject: null,
    gcpForgeProject: null,
    description: '로컬 PC 루프백 개발 서버 (Hub 18130 · Admin 18131 · Forge 4177)',
    services: {
      hub: {
        name: 'PlayHub (User)',
        url: 'http://127.0.0.1:18130/',
        healthPath: '/api/version',
        localPort: 18130,
        localServiceKey: 'hub',
        note: 'tools/launch.cjs hub (Node 24 · Hub + Admin 통합 기동)',
      },
      admin: {
        name: 'PlayHub Admin',
        url: 'http://127.0.0.1:18131/',
        healthPath: '/',
        localPort: 18131,
        localServiceKey: 'hub',
        note: '루프백 전용 관리자 콘솔 (localAutoLogin 활성)',
      },
      forge: {
        name: 'PlayForge (Web Editor)',
        url: 'http://127.0.0.1:4177/OfficialGodot/',
        healthPath: '/OfficialGodot/',
        localPort: 4177,
        localServiceKey: 'forge',
        note: 'tools/launch.cjs forge (로컬 Godot 웹 에디터)',
      },
    },
  },
  {
    id: 'dev',
    label: '구글 Dev',
    shortLabel: 'Google Dev',
    badge: 'GCP DEV',
    tone: 'blue',
    isLocal: false,
    gcpHubProject: 'playhub-dev-2611',
    gcpForgeProject: 'forge-dev-2611',
    description: 'Google Cloud Run Dev 기본 트래픽 (playhub-dev-2611 / forge-dev-2611)',
    services: {
      hub: {
        name: 'PlayHub (Dev)',
        url: 'https://playhub-hub-88778617121.us-west1.run.app/',
        altUrl: 'https://playhub-dev-2611.web.app/',
        healthPath: '/api/version',
        note: 'Cloud Run playhub-hub (Firebase Hosting: playhub-dev-2611.web.app)',
      },
      admin: {
        name: 'PlayHub Admin (Dev)',
        url: 'https://playhub-hub-88778617121.us-west1.run.app/admin/',
        healthPath: '/api/version',
        note: 'Cloud Run Admin 서비스 배포 시 URL 자동 동기화 또는 직접 편집 가능',
      },
      forge: {
        name: 'PlayForge (Dev)',
        url: 'https://playhub-hub-88778617121.us-west1.run.app/forge/OfficialGodot/',
        altUrl: 'https://playhub-forge-qitpkc2p5q-uw.a.run.app/OfficialGodot/',
        healthPath: '/forge/api/session',
        note: 'Hub SSO 경유 /forge/OfficialGodot/ (직접 Cloud Run 주소도 지원)',
      },
    },
  },
  {
    id: 'dev-staging',
    label: '구글 Dev-Staging',
    shortLabel: 'Dev-Staging',
    badge: 'DEV STAGE',
    tone: 'amber',
    isLocal: false,
    gcpHubProject: 'playhub-dev-2611',
    gcpForgeProject: 'forge-dev-2611',
    description: 'Google Cloud Run Dev Stage 슬롯 (stage--- 태그 · 0% 카나리/검증)',
    services: {
      hub: {
        name: 'PlayHub (Dev-Staging)',
        url: 'https://stage---playhub-hub-88778617121.us-west1.run.app/',
        altUrl: 'https://stage---playhub-hub-mkomaqro6q-uw.a.run.app/',
        healthPath: '/api/version',
        note: 'Cloud Run playhub-hub stage 태그 슬롯',
      },
      admin: {
        name: 'PlayHub Admin (Dev-Staging)',
        url: 'https://stage---playhub-hub-88778617121.us-west1.run.app/admin/',
        healthPath: '/api/version',
        note: 'Dev-Staging Admin URL (필요 시 편집 또는 GCP 동기화)',
      },
      forge: {
        name: 'PlayForge (Dev-Staging)',
        url: 'https://stage---playhub-hub-88778617121.us-west1.run.app/forge/OfficialGodot/',
        altUrl: 'https://stage---playhub-forge-qitpkc2p5q-uw.a.run.app/OfficialGodot/',
        healthPath: '/forge/api/session',
        note: 'stage--- 슬롯 경유 Forge 및 직접 stage---playhub-forge',
      },
    },
  },
  {
    id: 'release',
    label: '구글 Release',
    shortLabel: 'Google Release',
    badge: 'RELEASE',
    tone: 'violet',
    isLocal: false,
    gcpHubProject: 'playhub-release-2611',
    gcpForgeProject: 'forge-release-2611',
    description: 'Google Cloud Run Release/Live 프로젝트 (playhub-release-2611 / playhub-live-2611)',
    services: {
      hub: {
        name: 'PlayHub (Release)',
        url: 'https://playhub-release-2611.web.app/',
        healthPath: '/api/version',
        note: '배포 후 상단 "☁️ GCP URL 동기화"로 실제 run.app 주소 자동 반영',
      },
      admin: {
        name: 'PlayHub Admin (Release)',
        url: 'https://playhub-release-2611.web.app/admin/',
        healthPath: '/api/version',
        note: 'Release Admin 엔드포인트 (직접 편집 가능)',
      },
      forge: {
        name: 'PlayForge (Release)',
        url: 'https://playhub-release-2611.web.app/forge/OfficialGodot/',
        healthPath: '/forge/api/session',
        note: 'Release Forge 엔드포인트 (GCP 동기화 또는 편집 가능)',
      },
    },
  },
  {
    id: 'release-staging',
    label: '구글 Release-Staging',
    shortLabel: 'Release-Staging',
    badge: 'REL STAGE',
    tone: 'rose',
    isLocal: false,
    gcpHubProject: 'playhub-release-2611',
    gcpForgeProject: 'forge-release-2611',
    description: 'Google Cloud Run Release Staging / Candidate 슬롯 (stage--- / candidate---)',
    services: {
      hub: {
        name: 'PlayHub (Release-Staging)',
        url: 'https://stage---playhub-release-2611.run.app/',
        healthPath: '/api/version',
        note: 'Release candidate/stage 태그 슬롯 (GCP 동기화 또는 URL 편집)',
      },
      admin: {
        name: 'PlayHub Admin (Release-Staging)',
        url: 'https://stage---playhub-release-2611.run.app/admin/',
        healthPath: '/api/version',
        note: 'Release-Staging Admin 엔드포인트',
      },
      forge: {
        name: 'PlayForge (Release-Staging)',
        url: 'https://stage---playhub-release-2611.run.app/forge/OfficialGodot/',
        healthPath: '/forge/api/session',
        note: 'Release-Staging Forge 엔드포인트',
      },
    },
  },
];

function loadOverrides() {
  try {
    if (fs.existsSync(OVERRIDES_FILE)) {
      return JSON.parse(fs.readFileSync(OVERRIDES_FILE, 'utf8'));
    }
  } catch {}
  return {};
}

function saveOverrides(data) {
  fs.writeFileSync(OVERRIDES_FILE, JSON.stringify(data, null, 2), 'utf8');
}

function getEffectiveEnvironments() {
  const overrides = loadOverrides();
  return DEFAULT_ENVIRONMENTS.map((env) => {
    const envOv = overrides[env.id] || {};
    const services = {};
    for (const key of ['hub', 'admin', 'forge']) {
      const base = env.services[key];
      const ov = envOv[key] || {};
      services[key] = {
        ...base,
        url: ov.url || base.url,
        altUrl: ov.altUrl !== undefined ? ov.altUrl : base.altUrl || '',
        overridden: Boolean(ov.url && ov.url !== base.url),
      };
    }
    return { ...env, services };
  });
}

// ==========================================
// Live Endpoint Health Probe
// ==========================================
async function probeUrl(baseUrl, healthPath = '/api/version', timeoutMs = 4500) {
  const clean = String(baseUrl || '').trim();
  if (!clean) return { ok: false, status: 0, latencyMs: 0, error: 'URL 미설정' };
  const started = Date.now();
  try {
    const u = new URL(clean);
    const probeTarget = healthPath.startsWith('http')
      ? healthPath
      : `${u.origin}${healthPath.startsWith('/') ? healthPath : '/' + healthPath}`;
    const res = await fetch(probeTarget, {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'User-Agent': 'PlayHub-Launchpad/1.0' },
    });
    const latencyMs = Date.now() - started;
    let buildId = null;
    let channel = null;
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      try {
        const j = await res.json();
        const bi = j?.buildInfo || j;
        buildId = bi?.buildId || null;
        channel = bi?.channel || null;
      } catch {}
    }
    // 2xx / 3xx / 401(auth gate) all indicate the service is alive
    const alive = res.status >= 200 && res.status < 404;
    return {
      ok: alive,
      status: res.status,
      latencyMs,
      buildId,
      channel,
      error: alive ? null : `HTTP ${res.status}`,
      checkedAt: new Date().toISOString(),
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      latencyMs: Date.now() - started,
      error: err?.name === 'TimeoutError' ? 'Timeout' : (err?.cause?.code || err?.message || '연결 불가').slice(0, 60),
      checkedAt: new Date().toISOString(),
    };
  }
}

// ==========================================
// Job & Log Manager (Local Servers + AOS tasks)
// ==========================================
const tasks = new Map();
const managedLocalProcesses = new Map(); // 'hub' | 'forge' -> { pid, startedAt, taskId }

function appendTaskLog(task, stream, chunk) {
  const lines = String(chunk).split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (i === lines.length - 1 && line === '') continue;
    task.logs.push({ ts: Date.now(), stream, line });
    if (task.logs.length > 1500) task.logs.shift();
  }
}

function createTask(title, category) {
  const id = `t_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
  const task = {
    id,
    title,
    category,
    status: 'running',
    pid: null,
    exitCode: null,
    startedAt: Date.now(),
    endedAt: null,
    logs: [],
  };
  tasks.set(id, task);
  // Trim history
  if (tasks.size > 30) {
    const oldest = [...tasks.values()].sort((a, b) => a.startedAt - b.startedAt);
    for (const t of oldest) {
      if (tasks.size <= 30) break;
      if (t.status !== 'running') tasks.delete(t.id);
    }
  }
  return task;
}

function serializeTask(t, includeLogs = false) {
  return {
    id: t.id,
    title: t.title,
    category: t.category,
    status: t.status,
    pid: t.pid,
    exitCode: t.exitCode,
    startedAt: t.startedAt,
    endedAt: t.endedAt,
    logCount: t.logs.length,
    ...(includeLogs ? { logs: t.logs } : { tail: t.logs.slice(-5) }),
  };
}

function checkLocalPortAlive(port, pathName = '/') {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: pathName, timeout: 700 }, (res) => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function startLocalService(serviceKey) {
  const isHub = serviceKey === 'hub' || serviceKey === 'admin';
  const key = isHub ? 'hub' : 'forge';
  const checkPort = isHub ? 18130 : 4177;
  const checkPath = isHub ? '/api/version' : '/OfficialGodot/';

  if (await checkLocalPortAlive(checkPort, checkPath)) {
    return { ok: true, alreadyRunning: true, service: key, port: checkPort };
  }

  const launchScript = path.join(PLAYHUB_PLATFORM_ROOT, 'tools', 'launch.cjs');
  if (!fs.existsSync(launchScript)) {
    throw new Error(`launch.cjs not found: ${launchScript}`);
  }

  const task = createTask(isHub ? 'Local Hub + Admin 기동 (18130/18131)' : 'Local Forge 기동 (4177)', 'local-server');
  const nodeBin = resolveNode24();
  const env = {
    ...process.env,
    PLAYHUB_NO_BROWSER: '1',
    PLAYHUB_NO_PAUSE: '1',
    PLAYHUB_NODE_BIN: nodeBin,
  };

  appendTaskLog(task, 'sys', `[Launch] "${nodeBin}" "${launchScript}" ${key}`);
  const child = spawn(nodeBin, [launchScript, key], {
    cwd: PLAYHUB_PLATFORM_ROOT,
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  task.pid = child.pid;
  managedLocalProcesses.set(key, { pid: child.pid, startedAt: Date.now(), taskId: task.id });

  child.stdout.on('data', (c) => appendTaskLog(task, 'stdout', c));
  child.stderr.on('data', (c) => appendTaskLog(task, 'stderr', c));
  child.on('exit', (code) => {
    task.status = code === 0 ? 'exited' : 'stopped';
    task.exitCode = code;
    task.endedAt = Date.now();
    if (managedLocalProcesses.get(key)?.pid === child.pid) {
      managedLocalProcesses.delete(key);
    }
    appendTaskLog(task, 'sys', `[Exit] code=${code}`);
  });

  // Wait up to 12 seconds for port to come alive
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    if (await checkLocalPortAlive(checkPort, checkPath)) {
      appendTaskLog(task, 'sys', `[Ready] http://127.0.0.1:${checkPort}${checkPath} 응답 확인`);
      return { ok: true, alreadyRunning: false, service: key, port: checkPort, pid: child.pid, taskId: task.id };
    }
    if (task.endedAt) break;
    await new Promise((r) => setTimeout(r, 250));
  }

  return {
    ok: await checkLocalPortAlive(checkPort, checkPath),
    service: key,
    port: checkPort,
    pid: child.pid,
    taskId: task.id,
    note: '기동 중입니다. 콘솔 로그를 확인하세요.',
  };
}

async function stopLocalService(serviceKey) {
  const key = serviceKey === 'admin' ? 'hub' : serviceKey;
  const ports = key === 'hub' ? [18130, 18131, 18132, 18133] : [4177];
  const managed = managedLocalProcesses.get(key);
  const pids = new Set();
  if (managed?.pid) pids.add(managed.pid);

  // Also check listening PIDs on those exact loopback ports
  try {
    const psCmd = `Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in @(${ports.join(',')}) } | Select-Object -ExpandProperty OwningProcess -Unique`;
    const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-Command', psCmd], {
      timeout: 5000,
      windowsHide: true,
    });
    for (const line of stdout.split(/\r?\n/)) {
      const pid = Number(line.trim());
      if (Number.isInteger(pid) && pid > 0) pids.add(pid);
    }
  } catch {}

  for (const pid of pids) {
    try {
      await execFileAsync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { timeout: 5000, windowsHide: true });
    } catch {}
  }
  managedLocalProcesses.delete(key);
  return { ok: true, service: key, killedPids: [...pids] };
}

// ==========================================
// GCP Cloud Run Auto-Sync (us-west1)
// ==========================================
async function syncGcpUrls() {
  const overrides = loadOverrides();
  const discovered = {};

  async function queryProject(projectId) {
    try {
      const { stdout } = await execFileAsync(
        'gcloud.cmd',
        ['run', 'services', 'list', '--project', projectId, '--region', 'us-west1', '--format=json'],
        { timeout: 15000, windowsHide: true }
      );
      return JSON.parse(stdout || '[]');
    } catch {
      return [];
    }
  }

  const [devHubSvcs, devForgeSvcs, relHubSvcs, relForgeSvcs, liveHubSvcs, liveForgeSvcs] = await Promise.all([
    queryProject('playhub-dev-2611'),
    queryProject('forge-dev-2611'),
    queryProject('playhub-release-2611'),
    queryProject('forge-release-2611'),
    queryProject('playhub-live-2611'),
    queryProject('forge-live-2611'),
  ]);

  function findSvc(svcs, name) {
    return (svcs || []).find((s) => s?.metadata?.name === name) || null;
  }
  function findTagUrl(svc, tagNames) {
    for (const t of svc?.status?.traffic || []) {
      if (t?.tag && tagNames.includes(t.tag) && t.url) return t.url;
    }
    return null;
  }

  const devHub = findSvc(devHubSvcs, 'playhub-hub');
  const devAdmin = findSvc(devHubSvcs, 'playhub-admin');
  const devForge = findSvc(devForgeSvcs, 'playhub-forge');

  if (devHub?.status?.url) {
    const base = devHub.status.url.replace(/\/$/, '');
    overrides.dev = overrides.dev || {};
    overrides.dev.hub = { url: `${base}/`, altUrl: 'https://playhub-dev-2611.web.app/' };
    overrides.dev.forge = {
      url: `${base}/forge/OfficialGodot/`,
      altUrl: devForge?.status?.url ? `${devForge.status.url.replace(/\/$/, '')}/OfficialGodot/` : '',
    };
    if (devAdmin?.status?.url) {
      overrides.dev.admin = { url: `${devAdmin.status.url.replace(/\/$/, '')}/` };
    }
    discovered.dev = { hub: base, forge: devForge?.status?.url || null, admin: devAdmin?.status?.url || null };

    const stageHub = findTagUrl(devHub, ['stage', 'staging', 'qa']);
    const stageForge = findTagUrl(devForge, ['stage', 'staging', 'qa']);
    if (stageHub) {
      const sb = stageHub.replace(/\/$/, '');
      overrides['dev-staging'] = overrides['dev-staging'] || {};
      overrides['dev-staging'].hub = { url: `${sb}/` };
      overrides['dev-staging'].forge = {
        url: `${sb}/forge/OfficialGodot/`,
        altUrl: stageForge ? `${stageForge.replace(/\/$/, '')}/OfficialGodot/` : '',
      };
      discovered['dev-staging'] = { hub: sb, forge: stageForge };
    }
  }

  const relHub = findSvc(relHubSvcs, 'playhub-hub') || findSvc(liveHubSvcs, 'playhub-hub');
  const relAdmin = findSvc(relHubSvcs, 'playhub-admin') || findSvc(liveHubSvcs, 'playhub-admin');
  const relForge = findSvc(relForgeSvcs, 'playhub-forge') || findSvc(liveForgeSvcs, 'playhub-forge');

  if (relHub?.status?.url) {
    const rb = relHub.status.url.replace(/\/$/, '');
    overrides.release = overrides.release || {};
    overrides.release.hub = { url: `${rb}/` };
    overrides.release.forge = {
      url: `${rb}/forge/OfficialGodot/`,
      altUrl: relForge?.status?.url ? `${relForge.status.url.replace(/\/$/, '')}/OfficialGodot/` : '',
    };
    if (relAdmin?.status?.url) {
      overrides.release.admin = { url: `${relAdmin.status.url.replace(/\/$/, '')}/` };
    }
    discovered.release = { hub: rb, forge: relForge?.status?.url || null, admin: relAdmin?.status?.url || null };

    const relStageHub = findTagUrl(relHub, ['stage', 'staging', 'candidate']);
    const relStageForge = findTagUrl(relForge, ['stage', 'staging', 'candidate']);
    if (relStageHub) {
      const rsb = relStageHub.replace(/\/$/, '');
      overrides['release-staging'] = overrides['release-staging'] || {};
      overrides['release-staging'].hub = { url: `${rsb}/` };
      overrides['release-staging'].forge = {
        url: `${rsb}/forge/OfficialGodot/`,
        altUrl: relStageForge ? `${relStageForge.replace(/\/$/, '')}/OfficialGodot/` : '',
      };
      discovered['release-staging'] = { hub: rsb, forge: relStageForge };
    }
  }

  saveOverrides(overrides);
  return { ok: true, discovered, environments: getEffectiveEnvironments() };
}

// ==========================================
// Android (AOS) Discovery & Runner (Emulator + Physical Device)
// ==========================================
function scanBuiltApks() {
  const roots = [
    { label: 'PlayHub-Platform', root: path.join(PLAYHUB_PLATFORM_ROOT, 'android', 'app', 'build', 'outputs', 'apk') },
    { label: 'Hub-AOS', root: path.join(HUB_AOS_ROOT, 'android', 'app', 'build', 'outputs', 'apk') },
  ];
  const results = [];
  function walk(dir, repoLabel, relBase) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, repoLabel, relBase);
      } else if (entry.isFile() && entry.name.endsWith('.apk')) {
        const stat = fs.statSync(full);
        const lower = entry.name.toLowerCase();
        let stage = 'debug';
        if (lower.includes('cfgdev')) stage = 'dev';
        else if (lower.includes('cfgtest')) stage = 'test';
        else if (lower.includes('cfgrelease')) stage = 'release';
        else if (lower.includes('cfglive')) stage = 'live';
        const branchSeg = repoLabel === 'PlayHub-Platform' ? 'gamedev' : 'hub_aos';
        results.push({
          id: `${repoLabel}:${path.relative(relBase, full).replaceAll('\\', '/')}`,
          repo: repoLabel,
          name: `${repoLabel} · ${entry.name}`,
          fileName: entry.name,
          stage,
          packageId: `com.playhub.${branchSeg}.${stage}`,
          path: full,
          sizeMB: Number((stat.size / (1024 * 1024)).toFixed(1)),
          mtimeMs: stat.mtimeMs,
        });
      }
    }
  }
  for (const r of roots) walk(r.root, r.label, r.root);
  return results.sort((a, b) => b.mtimeMs - a.mtimeMs);
}

async function listAdbDevices() {
  try {
    const { stdout } = await execFileAsync(ADB_BIN, ['devices', '-l'], { timeout: 6000, windowsHide: true });
    const devices = [];
    for (const line of stdout.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('List of devices')) continue;
      const parts = trimmed.split(/\s+/);
      const serial = parts[0];
      const state = parts[1];
      if (!serial || !state) continue;
      const modelMatch = trimmed.match(/model:(\S+)/);
      const deviceMatch = trimmed.match(/device:(\S+)/);
      const isEmulator = serial.startsWith('emulator-');
      let avdName = null;
      let installedPackages = [];
      if (state === 'device') {
        if (isEmulator) {
          try {
            const { stdout: avdOut } = await execFileAsync(ADB_BIN, ['-s', serial, 'emu', 'avd', 'name'], {
              timeout: 3000,
              windowsHide: true,
            });
            avdName = avdOut.split(/\r?\n/)[0]?.trim() || null;
          } catch {}
        }
        try {
          const { stdout: pmOut } = await execFileAsync(ADB_BIN, ['-s', serial, 'shell', 'pm', 'list', 'packages', 'playhub'], {
            timeout: 4000,
            windowsHide: true,
          });
          installedPackages = pmOut
            .split(/\r?\n/)
            .map((l) => l.replace(/^package:/, '').trim())
            .filter(Boolean);
        } catch {}
      }
      devices.push({
        serial,
        state,
        isEmulator,
        avdName,
        model: modelMatch ? modelMatch[1] : isEmulator ? avdName || serial : serial,
        deviceCode: deviceMatch ? deviceMatch[1] : '',
        installedPackages,
      });
    }
    return devices;
  } catch (err) {
    return [];
  }
}

async function listAvds() {
  try {
    const { stdout } = await execFileAsync(EMULATOR_BIN, ['-list-avds'], { timeout: 6000, windowsHide: true });
    return stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('[') && !l.includes('ERROR'));
  } catch {
    return [];
  }
}

async function getAosInventory() {
  const [devices, avds] = await Promise.all([listAdbDevices(), listAvds()]);
  const apks = scanBuiltApks();
  const bootedAvds = new Set(devices.filter((d) => d.isEmulator && d.avdName).map((d) => d.avdName));
  return {
    adbBin: ADB_BIN,
    adbExists: fs.existsSync(ADB_BIN),
    emulatorBin: EMULATOR_BIN,
    emulatorExists: fs.existsSync(EMULATOR_BIN),
    devices,
    avds: avds.map((name) => {
      const runningDev = devices.find((d) => d.isEmulator && d.avdName === name);
      return {
        name,
        booted: bootedAvds.has(name),
        serial: runningDev?.serial || null,
      };
    }),
    apks,
    gradleProjects: [
      { id: 'PlayHub-Platform', path: path.join(PLAYHUB_PLATFORM_ROOT, 'android') },
      { id: 'Hub-AOS', path: path.join(HUB_AOS_ROOT, 'android') },
    ].filter((g) => fs.existsSync(path.join(g.path, 'gradlew.bat'))),
  };
}

async function bootEmulator(avdName) {
  const inv = await getAosInventory();
  const existing = inv.avds.find((a) => a.name === avdName);
  if (existing?.booted) {
    return { ok: true, alreadyBooted: true, avdName, serial: existing.serial };
  }
  const task = createTask(`AOS 에뮬레이터 부팅 (${avdName})`, 'aos-emulator');
  appendTaskLog(task, 'sys', `[Emulator] "${EMULATOR_BIN}" -avd ${avdName} -netdelay none -netspeed full`);
  const child = spawn(EMULATOR_BIN, ['-avd', avdName, '-netdelay', 'none', '-netspeed', 'full'], {
    detached: true,
    windowsHide: false,
    stdio: 'ignore',
  });
  child.unref();
  task.pid = child.pid;
  task.status = 'launched';
  task.endedAt = Date.now();
  appendTaskLog(task, 'sys', `[Emulator] 부팅 프로세스 시작 (PID ${child.pid}). 10~20초 후 adb devices에 온라인 표시됩니다.`);
  return { ok: true, alreadyBooted: false, avdName, pid: child.pid, taskId: task.id };
}

async function runAdbReverse(serial) {
  const ports = [18130, 18132, 4177];
  const results = [];
  for (const p of ports) {
    const { stdout, stderr } = await execFileAsync(ADB_BIN, ['-s', serial, 'reverse', `tcp:${p}`, `tcp:${p}`], {
      timeout: 6000,
      windowsHide: true,
    });
    results.push({ port: p, out: (stdout || stderr || 'ok').trim() });
  }
  return { ok: true, serial, ports: results };
}

async function launchAosApp({ serial, apkPath, packageId, installFirst = false, reverseLocal = false }) {
  if (!serial) throw new Error('대상 디바이스/에뮬레이터(serial)를 선택해 주세요.');
  const task = createTask(`AOS 앱 실행 (${serial})`, 'aos-run');

  try {
    if (reverseLocal) {
      appendTaskLog(task, 'sys', `[adb reverse] tcp:18130, tcp:18132, tcp:4177 포트 포워딩 설정 중...`);
      await runAdbReverse(serial);
      appendTaskLog(task, 'stdout', 'adb reverse 완료 (로컬 데브 서버 연결 가능)');
    }

    if (installFirst) {
      if (!apkPath || !fs.existsSync(apkPath)) {
        throw new Error(`APK 파일을 찾을 수 없습니다: ${apkPath}`);
      }
      appendTaskLog(task, 'sys', `[adb install] "${ADB_BIN}" -s ${serial} install -r -t "${apkPath}"`);
      const { stdout, stderr } = await execFileAsync(ADB_BIN, ['-s', serial, 'install', '-r', '-t', apkPath], {
        timeout: 90000,
        windowsHide: true,
      });
      if (stdout) appendTaskLog(task, 'stdout', stdout);
      if (stderr) appendTaskLog(task, 'stderr', stderr);
    }

    // Resolve packageId if not explicitly given
    let targetPkg = packageId;
    if (!targetPkg) {
      const devices = await listAdbDevices();
      const dev = devices.find((d) => d.serial === serial);
      targetPkg = dev?.installedPackages?.[0] || 'com.playhub.gamedev.debug';
    }

    const component = `${targetPkg}/com.playhub.aos.ui.MainActivity`;
    appendTaskLog(task, 'sys', `[adb launch] "${ADB_BIN}" -s ${serial} shell am start -n ${component}`);
    const { stdout, stderr } = await execFileAsync(
      ADB_BIN,
      ['-s', serial, 'shell', 'am', 'start', '-W', '-n', component],
      { timeout: 15000, windowsHide: true }
    );
    if (stdout) appendTaskLog(task, 'stdout', stdout);
    if (stderr) appendTaskLog(task, 'stderr', stderr);

    task.status = 'completed';
    task.exitCode = 0;
    task.endedAt = Date.now();
    return { ok: true, serial, packageId: targetPkg, task: serializeTask(task, true) };
  } catch (err) {
    appendTaskLog(task, 'stderr', err?.stderr || err?.message || String(err));
    task.status = 'error';
    task.exitCode = 1;
    task.endedAt = Date.now();
    return { ok: false, error: err?.message || String(err), task: serializeTask(task, true) };
  }
}

async function stopAosApp({ serial, packageId }) {
  if (!serial || !packageId) throw new Error('serial and packageId required');
  await execFileAsync(ADB_BIN, ['-s', serial, 'shell', 'am', 'force-stop', packageId], {
    timeout: 8000,
    windowsHide: true,
  });
  return { ok: true, serial, packageId };
}

function buildAndInstallAos({ serial, repoId = 'PlayHub-Platform', stage = 'cfgDebug', hubBaseUrl = '', includeX86 = false }) {
  const androidDir = path.join(repoId === 'Hub-AOS' ? HUB_AOS_ROOT : PLAYHUB_PLATFORM_ROOT, 'android');
  const gradlew = path.join(androidDir, 'gradlew.bat');
  if (!fs.existsSync(gradlew)) throw new Error(`gradlew.bat not found: ${gradlew}`);

  const buildType = stage === 'cfgDebug' || stage === 'cfgDev' ? 'Debug' : 'Release';
  const taskName = `assemble${stage[0].toUpperCase()}${stage.slice(1)}${buildType}`;
  const gradleArgs = [taskName];
  if (hubBaseUrl) gradleArgs.push(`-PhubBaseUrl=${hubBaseUrl.replace(/\/$/, '')}`);
  if (includeX86) gradleArgs.push('-PincludeX86=true');

  const task = createTask(`AOS Gradle 빌드+설치 (${repoId} · ${taskName})`, 'aos-build');
  appendTaskLog(task, 'sys', `[Gradle] ${gradlew} ${gradleArgs.join(' ')}`);

  const child = spawn('cmd.exe', ['/d', '/c', gradlew, ...gradleArgs], {
    cwd: androidDir,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  task.pid = child.pid;
  child.stdout.on('data', (c) => appendTaskLog(task, 'stdout', c));
  child.stderr.on('data', (c) => appendTaskLog(task, 'stderr', c));

  child.on('exit', async (code) => {
    task.exitCode = code;
    if (code !== 0) {
      task.status = 'error';
      task.endedAt = Date.now();
      appendTaskLog(task, 'stderr', `[Gradle] 빌드 실패 (exit code ${code})`);
      return;
    }
    appendTaskLog(task, 'sys', `[Gradle] 빌드 성공!`);
    const apkDir = path.join(androidDir, 'app', 'build', 'outputs', 'apk', stage, buildType.toLowerCase());
    const apkFile = fs.existsSync(apkDir)
      ? fs.readdirSync(apkDir).find((f) => f.endsWith('.apk'))
      : null;

    if (serial && apkFile) {
      const fullApk = path.join(apkDir, apkFile);
      const branchSeg = repoId === 'PlayHub-Platform' ? 'gamedev' : 'hub_aos';
      const stageSuffix = stage.replace(/^cfg/, '').toLowerCase();
      const pkg = `com.playhub.${branchSeg}.${stageSuffix}`;
      try {
        appendTaskLog(task, 'sys', `[adb install] ${serial} ← ${fullApk}`);
        const { stdout } = await execFileAsync(ADB_BIN, ['-s', serial, 'install', '-r', '-t', fullApk], {
          timeout: 90000,
          windowsHide: true,
        });
        appendTaskLog(task, 'stdout', stdout);
        appendTaskLog(task, 'sys', `[adb start] ${pkg}/com.playhub.aos.ui.MainActivity`);
        const { stdout: startOut } = await execFileAsync(
          ADB_BIN,
          ['-s', serial, 'shell', 'am', 'start', '-W', '-n', `${pkg}/com.playhub.aos.ui.MainActivity`],
          { timeout: 15000, windowsHide: true }
        );
        appendTaskLog(task, 'stdout', startOut);
        task.status = 'completed';
      } catch (e) {
        appendTaskLog(task, 'stderr', `[Install/Launch Error] ${e.message}`);
        task.status = 'error';
      }
    } else {
      task.status = 'completed';
    }
    task.endedAt = Date.now();
  });

  return serializeTask(task, true);
}

// ==========================================
// HTTP Server
// ==========================================
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 1024 * 1024) {
        req.destroy();
        reject(new Error('Body too large'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (!allowLocalRequest(req, PORT)) {
    res.writeHead(403);
    return res.end('Local requests only');
  }
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    const p = url.pathname;

    if (req.method === 'GET' && p === '/suite-theme.css') {
      const themeFile = path.resolve(__dirname, '..', 'suite', 'theme-shared.css');
      if (fs.existsSync(themeFile)) {
        res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-cache' });
        fs.createReadStream(themeFile).pipe(res);
        return;
      }
    }

    if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      fs.createReadStream(path.join(WEB_DIR, 'index.html')).pipe(res);
      return;
    }

    if (req.method === 'GET' && p.startsWith('/assets/')) {
      const target = path.resolve(WEB_DIR, p.slice('/assets/'.length));
      if (!target.startsWith(WEB_DIR) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(target).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      fs.createReadStream(target).pipe(res);
      return;
    }

    if (req.method === 'GET' && p === '/api/health') {
      return sendJson(res, 200, { ok: true, service: 'playhub-launchpad', port: PORT });
    }

    if (req.method === 'GET' && p === '/api/state') {
      const environments = getEffectiveEnvironments();
      const aos = await getAosInventory();
      const localStatus = {
        hub: await checkLocalPortAlive(18130, '/api/version'),
        admin: await checkLocalPortAlive(18131, '/'),
        forge: await checkLocalPortAlive(4177, '/OfficialGodot/'),
      };
      return sendJson(res, 200, {
        ok: true,
        environments,
        localStatus,
        aos,
        tasks: [...tasks.values()].sort((a, b) => b.startedAt - a.startedAt).map((t) => serializeTask(t, false)),
      });
    }

    if (req.method === 'POST' && p === '/api/probe') {
      const body = await readJsonBody(req);
      const envs = getEffectiveEnvironments();
      const env = envs.find((e) => e.id === body.envId);
      if (!env) return sendJson(res, 404, { ok: false, error: 'Environment not found' });
      const [hub, admin, forge] = await Promise.all([
        probeUrl(env.services.hub.url, env.services.hub.healthPath),
        probeUrl(env.services.admin.url, env.services.admin.healthPath),
        probeUrl(env.services.forge.url, env.services.forge.healthPath),
      ]);
      return sendJson(res, 200, { ok: true, envId: env.id, results: { hub, admin, forge } });
    }

    if (req.method === 'POST' && p === '/api/env/override') {
      const body = await readJsonBody(req);
      if (!body.envId || !['hub', 'admin', 'forge'].includes(body.serviceKey)) {
        return sendJson(res, 400, { ok: false, error: 'envId and valid serviceKey required' });
      }
      const overrides = loadOverrides();
      overrides[body.envId] = overrides[body.envId] || {};
      if (!body.url) {
        delete overrides[body.envId][body.serviceKey];
      } else {
        overrides[body.envId][body.serviceKey] = {
          ...(overrides[body.envId][body.serviceKey] || {}),
          url: String(body.url).trim(),
        };
      }
      saveOverrides(overrides);
      return sendJson(res, 200, { ok: true, environments: getEffectiveEnvironments() });
    }

    if (req.method === 'POST' && p === '/api/gcp/sync') {
      const result = await syncGcpUrls();
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && p === '/api/local/start') {
      const body = await readJsonBody(req);
      const result = await startLocalService(body.service || 'hub');
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && p === '/api/local/stop') {
      const body = await readJsonBody(req);
      const result = await stopLocalService(body.service || 'hub');
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && p === '/api/open-external') {
      const body = await readJsonBody(req);
      const targetUrl = String(body.url || '').trim();
      if (!/^https?:\/\//i.test(targetUrl)) return sendJson(res, 400, { ok: false, error: 'http/https URL required' });
      const child = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', targetUrl], {
        detached: true,
        windowsHide: true,
        stdio: 'ignore',
      });
      child.unref();
      return sendJson(res, 200, { ok: true, url: targetUrl });
    }

    // AOS endpoints
    if (req.method === 'GET' && p === '/api/aos/status') {
      return sendJson(res, 200, { ok: true, aos: await getAosInventory() });
    }

    if (req.method === 'POST' && p === '/api/aos/boot-emulator') {
      const body = await readJsonBody(req);
      if (!body.avdName) return sendJson(res, 400, { ok: false, error: 'avdName required' });
      return sendJson(res, 200, await bootEmulator(body.avdName));
    }

    if (req.method === 'POST' && p === '/api/aos/reverse') {
      const body = await readJsonBody(req);
      if (!body.serial) return sendJson(res, 400, { ok: false, error: 'serial required' });
      return sendJson(res, 200, await runAdbReverse(body.serial));
    }

    if (req.method === 'POST' && p === '/api/aos/launch') {
      const body = await readJsonBody(req);
      return sendJson(res, 200, await launchAosApp(body));
    }

    if (req.method === 'POST' && p === '/api/aos/stop') {
      const body = await readJsonBody(req);
      return sendJson(res, 200, await stopAosApp(body));
    }

    if (req.method === 'POST' && p === '/api/aos/build-install') {
      const body = await readJsonBody(req);
      return sendJson(res, 200, { ok: true, task: buildAndInstallAos(body) });
    }

    // Task logs
    if (req.method === 'GET' && p === '/api/tasks') {
      const list = [...tasks.values()].sort((a, b) => b.startedAt - a.startedAt).map((t) => serializeTask(t, false));
      return sendJson(res, 200, { ok: true, tasks: list });
    }

    const logMatch = p.match(/^\/api\/tasks\/([^/]+)\/logs$/);
    if (req.method === 'GET' && logMatch) {
      const t = tasks.get(decodeURIComponent(logMatch[1]));
      if (!t) return sendJson(res, 404, { ok: false, error: 'Task not found' });
      return sendJson(res, 200, { ok: true, task: serializeTask(t, true) });
    }

    if (req.method === 'DELETE' && p === '/api/tasks') {
      for (const [id, t] of tasks.entries()) {
        if (t.status !== 'running') tasks.delete(id);
      }
      return sendJson(res, 200, { ok: true });
    }

    res.writeHead(404);
    res.end('Not found');
  } catch (err) {
    sendJson(res, 500, { ok: false, error: err?.message || String(err) });
  }
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    const req = http.get(`http://${HOST}:${PORT}/api/health`, (res) => {
      if (res.statusCode === 200) {
        console.log(`[PlayHub Launchpad] Already running at http://${HOST}:${PORT}/ (reusing single instance)`);
        process.exit(0);
      } else {
        console.error(`[PlayHub Launchpad] Port ${PORT} is in use.`);
        process.exit(1);
      }
    });
    req.on('error', () => process.exit(1));
    return;
  }
  console.error('[PlayHub Launchpad] Server error:', err);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`[PlayHub Launchpad] Listening at http://${HOST}:${PORT}/`);
});
