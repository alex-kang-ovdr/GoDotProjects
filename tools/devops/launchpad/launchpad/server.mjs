import http from 'node:http';
import { allowLocalRequest } from '../local-access.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import crypto from 'node:crypto';
import {
  DEMO_CATALOG,
  resolveCatalog,
  resolveEngineExe,
  resolveDemoScreenshots,
} from './catalog.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const WEB_DIR = path.join(__dirname, 'web');
const SUITE_DIR = path.resolve(__dirname, '..', 'suite');
const CAPTURES_DIR = path.join(__dirname, 'captures');
const TMP_RUNS_DIR = path.join(__dirname, '.tmp_runs');
const SAVED_CMDS_DIR = path.join(__dirname, 'saved_cmds');
const PRESETS_FILE = path.join(__dirname, 'presets.json');
const SUITE_SETTINGS_FILE = path.join(SUITE_DIR, 'settings.json');

for (const d of [SUITE_DIR, CAPTURES_DIR, TMP_RUNS_DIR, SAVED_CMDS_DIR]) {
  fs.mkdirSync(d, { recursive: true });
}

const DEFAULT_SUITE_SETTINGS = {
  theme: 'dark',           // 'dark' | 'light' | 'midnight' | 'system'
  accent: 'blue',          // 'blue' | 'emerald' | 'violet' | 'amber' | 'rose'
  density: 'normal',       // 'compact' | 'normal' | 'large'
  defaultTab: 'last',      // 'last' | 'godot' | 'playhub' | 'devops'
  lastTab: 'godot',
  defaultTerminalMode: 'window',
  defaultResolution: '1280x720',
  autoStartBackends: true,
};

function loadSuiteSettings() {
  try {
    if (fs.existsSync(SUITE_SETTINGS_FILE)) {
      return { ...DEFAULT_SUITE_SETTINGS, ...JSON.parse(fs.readFileSync(SUITE_SETTINGS_FILE, 'utf8')) };
    }
  } catch {}
  return { ...DEFAULT_SUITE_SETTINGS };
}

function saveSuiteSettings(patch) {
  const next = { ...loadSuiteSettings(), ...(patch || {}), updatedAt: Date.now() };
  fs.writeFileSync(SUITE_SETTINGS_FILE, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

function checkLoopbackService(port, pathName) {
  return new Promise((resolve) => {
    const started = Date.now();
    const req = http.get({ host: '127.0.0.1', port, path: pathName, timeout: 900 }, (res) => {
      res.resume();
      resolve({ ok: res.statusCode >= 200 && res.statusCode < 400, status: res.statusCode, latencyMs: Date.now() - started });
    });
    req.on('error', () => resolve({ ok: false, status: 0, latencyMs: Date.now() - started }));
    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, status: 0, latencyMs: Date.now() - started });
    });
  });
}

async function ensureCompanionService(serviceId) {
  const map = {
    playhub: {
      port: 18495,
      health: '/api/health',
      cwd: REPO_ROOT,
      exe: process.execPath,
      args: [path.resolve(__dirname, '..', 'playhub-launchpad', 'server.mjs'), '--port', '18495'],
    },
    devops: {
      port: 18360,
      health: '/api/access',
      cwd: REPO_ROOT,
      exe: process.env.PLAYHUB_NODE24 || (fs.existsSync(path.join(REPO_ROOT, 'artifacts', 'local-runtime', 'node24', 'node.exe'))
        ? path.join(REPO_ROOT, 'artifacts', 'local-runtime', 'node24', 'node.exe')
        : process.execPath),
      args: [process.env.PLAYHUB_DEVOPS_WORKBENCH_SERVER || path.join(REPO_ROOT, 'tools', 'devops', 'workbench', 'server.mjs'), '--port', '18360'],
    },
  };
  const cfg = map[serviceId];
  if (!cfg) throw new Error(`Unknown companion service: ${serviceId}`);
  const pre = await checkLoopbackService(cfg.port, cfg.health);
  if (pre.ok) return { ok: true, alreadyRunning: true, port: cfg.port };

  const child = spawn(cfg.exe, cfg.args, {
    cwd: fs.existsSync(cfg.cwd) ? cfg.cwd : process.cwd(),
    detached: true,
    windowsHide: true,
    stdio: 'ignore',
  });
  child.unref();

  const deadline = Date.now() + 9000;
  while (Date.now() < deadline) {
    const chk = await checkLoopbackService(cfg.port, cfg.health);
    if (chk.ok) return { ok: true, alreadyRunning: false, port: cfg.port, pid: child.pid };
    await new Promise((r) => setTimeout(r, 200));
  }
  return { ok: false, port: cfg.port, error: 'Timed out starting service' };
}

const PORT = Number(process.env.LAUNCHPAD_PORT || getArgValue('--port') || 18490);
const HOST = process.env.LAUNCHPAD_HOST || getArgValue('--host') || '127.0.0.1';

function getArgValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  const eq = process.argv.find((a) => a.startsWith(`${flag}=`));
  return eq ? eq.slice(flag.length + 1) : null;
}

// ==========================================
// Presets persistence
// ==========================================
function loadPresets() {
  try {
    if (fs.existsSync(PRESETS_FILE)) {
      return JSON.parse(fs.readFileSync(PRESETS_FILE, 'utf8'));
    }
  } catch {
    // ignore corrupt file
  }
  return {};
}

function savePresets(data) {
  fs.writeFileSync(PRESETS_FILE, JSON.stringify(data, null, 2), 'utf8');
}

// ==========================================
// Command Builder (Windows CMD exact)
// ==========================================
export function splitArgs(str) {
  if (!str || typeof str !== 'string') return [];
  const out = [];
  let cur = '';
  let inQuote = false;
  let quoteChar = '';
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (inQuote) {
      if (ch === quoteChar) {
        inQuote = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"' || ch === "'") {
      inQuote = true;
      quoteChar = ch;
    } else if (/\s/.test(ch)) {
      if (cur.length > 0) {
        out.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0) out.push(cur);
  return out;
}

export function sanitizeCmdTitle(text) {
  const cleaned = String(text ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\|/g, ' - ')
    .replace(/[&<>^%!"]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s-]+|[\s-]+$/g, '')
    .trim();
  return cleaned || 'Godot Demo';
}

const CLASS_CACHE_SKIP_DIRS = new Set(['.git', '.godot', 'addons', 'node_modules', 'build', 'dist', 'web']);

export function needsClassCacheImport(projectPath) {
  if (!projectPath || !fs.existsSync(path.join(projectPath, 'project.godot'))) return false;
  if (fs.existsSync(path.join(projectPath, '.godot', 'global_script_class_cache.cfg'))) return false;

  const scan = (dir, depth) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return false;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < 3 && !CLASS_CACHE_SKIP_DIRS.has(entry.name)) {
          if (scan(full, depth + 1)) return true;
        }
      } else if (entry.isFile() && entry.name.endsWith('.gd')) {
        try {
          const text = fs.readFileSync(full, 'utf8');
          if (/^\s*class_name\s+\w+/m.test(text)) return true;
        } catch {
          // ignore unreadable script files
        }
      }
    }
    return false;
  };

  return scan(projectPath, 0);
}

export function buildWindowLaunchSpec(plan, batchFile) {
  const safeTitle = sanitizeCmdTitle(`${plan.demo.name} (${plan.mode.label})`);
  return {
    command: 'cmd.exe',
    args: ['/d', '/c', 'start', `"${safeTitle}"`, 'cmd.exe', '/k', quoteCmdArg(batchFile)],
    options: {
      cwd: plan.cwd,
      windowsHide: false,
      windowsVerbatimArguments: true,
      stdio: 'ignore',
      detached: true,
    },
  };
}

export function quoteCmdArg(arg) {
  const s = String(arg);
  if (s === '') return '""';
  if (/[\s"&|<>^()]/.test(s)) {
    return `"${s.replace(/"/g, '\\"')}"`;
  }
  return s;
}

export function buildLaunchPlan(payload) {
  const demo = DEMO_CATALOG.find((d) => d.id === payload.demoId);
  if (!demo) {
    throw new Error(`Unknown demoId: ${payload.demoId}`);
  }
  const mode =
    (demo.modes || []).find((m) => m.id === payload.modeId) ||
    (demo.modes || [])[0] || {
      id: 'default',
      label: 'Default',
      engineArgs: [],
      userArgs: [],
    };

  const engineId = payload.engineId || mode.engineId || demo.defaultEngineId || 'godot-4.7.2';
  const useConsole =
    payload.useConsole !== undefined
      ? Boolean(payload.useConsole)
      : payload.terminalMode === 'embedded' || payload.terminalMode === 'window';
  const exePath = resolveEngineExe(engineId, useConsole);

  const engineArgs = ['--path', demo.projectPath];
  const modeEngineArgs = [...(mode.engineArgs || [])];

  // Launch kind override: auto | play | editor | headless
  const launchKind = payload.launchKind || 'auto';
  const hasEditorInMode = modeEngineArgs.includes('--editor');
  if (launchKind === 'editor') {
    if (!hasEditorInMode) engineArgs.push('--editor');
  } else if (launchKind === 'headless') {
    engineArgs.push('--headless');
  }

  for (const a of modeEngineArgs) {
    if (launchKind === 'play' && a === '--editor') continue;
    if (launchKind === 'headless' && a === '--editor') continue;
    if (!engineArgs.includes(a)) engineArgs.push(a);
  }

  // Rendering method
  const renderer = payload.renderer !== undefined && payload.renderer !== '' ? payload.renderer : mode.renderer || '';
  if (renderer && renderer !== 'default') {
    engineArgs.push('--rendering-method', renderer);
  }

  // Window mode & resolution
  const isHeadless = engineArgs.includes('--headless');
  const windowMode = payload.windowMode || mode.windowMode || 'default';
  const resolution = payload.resolution || mode.resolution || '';
  if (!isHeadless) {
    if (windowMode === 'windowed') {
      engineArgs.push('--windowed');
      if (resolution) engineArgs.push('--resolution', resolution);
    } else if (windowMode === 'fullscreen') {
      engineArgs.push('--fullscreen');
    } else if (windowMode === 'maximized') {
      engineArgs.push('--maximized');
    } else if (windowMode === 'borderless') {
      engineArgs.push('--windowed', '--borderless');
      if (resolution) engineArgs.push('--resolution', resolution);
    } else if (resolution) {
      engineArgs.push('--resolution', resolution);
    }
    if (payload.windowPos && /^\d+,\d+$/.test(payload.windowPos.trim())) {
      engineArgs.push('--position', payload.windowPos.trim());
    }
  }

  // Debug / Engine toggles
  const ALLOWED_FLAGS = new Set([
    '--verbose',
    '--debug-collisions',
    '--debug-navigation',
    '--debug-paths',
    '--always-on-top',
    '--disable-vsync',
    '--single-window',
    '--print-fps',
    '--gpu-validation',
    '--profiling',
  ]);
  for (const f of payload.debugFlags || []) {
    if (ALLOWED_FLAGS.has(f) && !engineArgs.includes(f)) {
      engineArgs.push(f);
    }
  }

  // Extra engine args
  const extraEngine = splitArgs(payload.extraEngineArgs || '');
  for (const a of extraEngine) engineArgs.push(a);

  // Scene argument (if not using --script and not pure --editor without explicit scene override)
  const sceneOverride = (payload.sceneOverride || '').trim();
  const effectiveScene =
    sceneOverride || (!engineArgs.includes('--editor') && !engineArgs.includes('--script') ? mode.scene || '' : '');
  if (effectiveScene) {
    engineArgs.push(effectiveScene);
  }

  // User args after '--'
  const userArgs = [];
  if (payload.includeModeUserArgs !== false) {
    userArgs.push(...(mode.userArgs || []));
  }
  const extraUser = splitArgs(payload.extraUserArgs || '');
  for (const a of extraUser) userArgs.push(a);

  const finalArgs = [...engineArgs];
  if (userArgs.length > 0) {
    finalArgs.push('--', ...userArgs);
  }

  const godotCmd = `${quoteCmdArg(exePath)} ${finalArgs.map(quoteCmdArg).join(' ')}`;
  const usePreCmd = Boolean(demo.preCmd) && payload.runPreCmd !== false;
  const cdPart = `cd /d ${quoteCmdArg(demo.projectPath)}`;
  const fullCmd = usePreCmd ? `${cdPart} && ${demo.preCmd} && ${godotCmd}` : `${cdPart} && ${godotCmd}`;
  const safeTitle = sanitizeCmdTitle(`${demo.name} - ${mode.label}`);
  const needsImport =
    !engineArgs.includes('--editor') && payload.autoImportCache !== false && needsClassCacheImport(demo.projectPath);
  const importCmd = needsImport
    ? `${quoteCmdArg(exePath)} --headless --import --path ${quoteCmdArg(demo.projectPath)}`
    : '';

  const batLines = [
    '@echo off',
    'chcp 65001 >nul',
    'setlocal',
    `title ${safeTitle}`,
    cdPart,
  ];
  if (usePreCmd) batLines.push(demo.preCmd);
  if (needsImport) batLines.push(`if not exist ".godot\\global_script_class_cache.cfg" ${importCmd}`);
  batLines.push(godotCmd);
  batLines.push('exit /b %errorlevel%');

  return {
    demo,
    mode,
    engineId,
    exePath,
    cwd: demo.projectPath,
    args: finalArgs,
    godotCmd,
    fullCmd,
    needsImport,
    importCmd,
    safeTitle,
    batContent: batLines.join('\r\n') + '\r\n',
  };
}

// ==========================================
// Process / Run Manager
// ==========================================
const runs = new Map();
const MAX_RUN_HISTORY = 40;
const MAX_LOG_LINES = 2000;

function trimRuns() {
  if (runs.size <= MAX_RUN_HISTORY) return;
  const entries = [...runs.values()].sort((a, b) => a.startedAt - b.startedAt);
  for (const r of entries) {
    if (runs.size <= MAX_RUN_HISTORY) break;
    if (r.status !== 'running') runs.delete(r.runId);
  }
}

function appendLog(run, stream, chunk) {
  const text = chunk.toString('utf8');
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (i === lines.length - 1 && line === '') continue;
    run.logs.push({ ts: Date.now(), stream, line });
    if (run.logs.length > MAX_LOG_LINES) run.logs.shift();
  }
}

function serializeRun(r, includeLogs = false) {
  return {
    runId: r.runId,
    demoId: r.demoId,
    demoName: r.demoName,
    modeLabel: r.modeLabel,
    terminalMode: r.terminalMode,
    command: r.command,
    cwd: r.cwd,
    pid: r.pid,
    status: r.status,
    exitCode: r.exitCode,
    startedAt: r.startedAt,
    endedAt: r.endedAt,
    logCount: r.logs.length,
    tail: r.logs.slice(-6),
    ...(includeLogs ? { logs: r.logs } : {}),
  };
}

function launchDemo(payload) {
  const plan = buildLaunchPlan(payload);
  const terminalMode = payload.terminalMode || 'embedded'; // 'embedded' | 'window' | 'detached'
  const rawCmd = (payload.rawCmd || '').trim();
  const effectiveCmd = rawCmd || plan.fullCmd;

  const runId = `run_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const batchFile = path.join(TMP_RUNS_DIR, `${runId}.cmd`);

  const batBody = rawCmd
    ? ['@echo off', 'chcp 65001 >nul', 'setlocal', `cd /d ${quoteCmdArg(plan.cwd)}`, rawCmd, 'exit /b %errorlevel%'].join(
        '\r\n'
      ) + '\r\n'
    : plan.batContent;
  fs.writeFileSync(batchFile, batBody, 'utf8');

  const run = {
    runId,
    demoId: plan.demo.id,
    demoName: plan.demo.name,
    modeLabel: plan.mode.label,
    terminalMode,
    command: effectiveCmd,
    cwd: plan.cwd,
    batchFile,
    pid: null,
    status: 'running',
    exitCode: null,
    startedAt: Date.now(),
    endedAt: null,
    logs: [],
    child: null,
  };

  appendLog(run, 'sys', `[Launchpad] Mode: ${terminalMode} | CWD: ${plan.cwd}`);
  appendLog(run, 'sys', `[CMD] ${effectiveCmd}`);

  if (terminalMode === 'window') {
    // Open a visible Windows CMD window running the batch file and keep it open (/k)
    const spec = buildWindowLaunchSpec(plan, batchFile);
    const child = spawn(spec.command, spec.args, spec.options);
    child.unref();
    run.pid = child.pid;
    run.status = 'launched-window';
    run.endedAt = Date.now();
    appendLog(run, 'sys', `[Launchpad] 새 Windows CMD 창으로 실행했습니다 (launcher PID ${child.pid}).`);
  } else if (terminalMode === 'detached') {
    const child = spawn('cmd.exe', ['/d', '/c', batchFile], {
      cwd: plan.cwd,
      windowsHide: true,
      stdio: 'ignore',
      detached: true,
    });
    child.unref();
    run.pid = child.pid;
    run.child = child;
    child.on('exit', (code) => {
      run.status = 'exited';
      run.exitCode = code;
      run.endedAt = Date.now();
      appendLog(run, 'sys', `[Launchpad] 프로세스 종료 (exit code ${code})`);
    });
    appendLog(run, 'sys', `[Launchpad] 백그라운드 프로세스로 실행했습니다 (PID ${child.pid}).`);
  } else {
    // Embedded console with live stdout/stderr streaming
    const child = spawn('cmd.exe', ['/d', '/c', batchFile], {
      cwd: plan.cwd,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    run.pid = child.pid;
    run.child = child;
    child.stdout.on('data', (chunk) => appendLog(run, 'stdout', chunk));
    child.stderr.on('data', (chunk) => appendLog(run, 'stderr', chunk));
    child.on('error', (err) => {
      run.status = 'error';
      run.endedAt = Date.now();
      appendLog(run, 'stderr', `[Error] ${err.message}`);
    });
    child.on('exit', (code) => {
      if (run.status === 'running') run.status = 'exited';
      run.exitCode = code;
      run.endedAt = Date.now();
      appendLog(run, 'sys', `[Launchpad] 프로세스 종료 (exit code ${code})`);
    });
  }

  runs.set(runId, run);
  trimRuns();
  return serializeRun(run, true);
}

function killRun(runId) {
  return new Promise((resolve, reject) => {
    const run = runs.get(runId);
    if (!run) return reject(new Error('Run not found'));
    if (!run.pid) return resolve({ ok: true, alreadyStopped: true });
    execFile('taskkill.exe', ['/PID', String(run.pid), '/T', '/F'], (err, stdout, stderr) => {
      run.status = 'killed';
      run.endedAt = Date.now();
      appendLog(run, 'sys', `[Launchpad] 프로세스 트리 강제 종료 요청 (PID ${run.pid})`);
      if (err && !/not found/i.test(stderr || '')) {
        return resolve({ ok: false, error: stderr || err.message, run: serializeRun(run) });
      }
      resolve({ ok: true, stdout: (stdout || '').trim(), run: serializeRun(run) });
    });
  });
}

// ==========================================
// Live Screenshot Capture via Godot --write-movie
// ==========================================
function captureDemoScreenshot(payload) {
  return new Promise((resolve, reject) => {
    const demo = DEMO_CATALOG.find((d) => d.id === payload.demoId);
    if (!demo) return reject(new Error('Unknown demoId'));
    const mode =
      (demo.modes || []).find((m) => m.id === payload.modeId) ||
      (demo.modes || [])[0] || { id: 'default', engineArgs: [], userArgs: [] };

    const engineId = payload.engineId || mode.engineId || demo.defaultEngineId || 'godot-4.7.2';
    const exePath = resolveEngineExe(engineId, true);
    if (!fs.existsSync(exePath)) {
      return reject(new Error(`Godot binary not found: ${exePath}`));
    }

    const ts = Date.now();
    const tmpDir = path.join(TMP_RUNS_DIR, `cap_${demo.id}_${ts}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    const movieOut = path.join(tmpDir, 'frame.png');

    const frames = Number(payload.frames || 45);
    const args = [
      '--path',
      demo.projectPath,
      '--windowed',
      '--resolution',
      '1280x720',
      '--write-movie',
      movieOut,
      '--fixed-fps',
      '15',
      '--quit-after',
      String(frames),
    ];

    const renderer = payload.renderer || mode.renderer || '';
    if (renderer && renderer !== 'default') {
      args.push('--rendering-method', renderer);
    }

    const sceneOverride = (payload.sceneOverride || '').trim();
    const effectiveScene = sceneOverride || mode.scene || '';
    if (effectiveScene) args.push(effectiveScene);

    const userArgs = [];
    if (payload.includeModeUserArgs !== false) {
      for (const ua of mode.userArgs || []) {
        if (!ua.startsWith('--motion=')) userArgs.push(ua);
      }
    }
    const extraUser = splitArgs(payload.extraUserArgs || '');
    userArgs.push(...extraUser);
    if (userArgs.length > 0) args.push('--', ...userArgs);

    const child = spawn(exePath, args, {
      cwd: demo.projectPath,
      windowsHide: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stderrBuf = '';
    child.stderr.on('data', (c) => {
      stderrBuf += c.toString('utf8').slice(-2000);
    });

    const timeoutMs = Number(payload.timeoutMs || 28000);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      execFile('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], () => {});
    }, timeoutMs);

    child.on('exit', () => {
      clearTimeout(timer);
      try {
        const files = fs
          .readdirSync(tmpDir)
          .filter((f) => /\.png$/i.test(f))
          .map((f) => {
            const full = path.join(tmpDir, f);
            const stat = fs.statSync(full);
            return { name: f, full, size: stat.size };
          })
          .sort((a, b) => a.name.localeCompare(b.name));

        // Pick the last substantial frame (fallback to largest frame)
        const nonTiny = files.filter((f) => f.size > 15000);
        const chosen = nonTiny.length > 0 ? nonTiny[nonTiny.length - 1] : files[files.length - 1];

        if (!chosen) {
          fs.rmSync(tmpDir, { recursive: true, force: true });
          return reject(
            new Error(
              `캡처된 프레임이 없습니다${timedOut ? ' (시간 초과)' : ''}. ${stderrBuf.slice(-300)}`
            )
          );
        }

        const outName = `${demo.id}__${ts}.png`;
        const outPath = path.join(CAPTURES_DIR, outName);
        fs.copyFileSync(chosen.full, outPath);
        fs.rmSync(tmpDir, { recursive: true, force: true });

        resolve({
          ok: true,
          filePath: outPath,
          url: `/api/image?id=${encodeURIComponent(demo.id)}&idx=0&t=${ts}`,
          frameCount: files.length,
          sizeBytes: chosen.size,
        });
      } catch (e) {
        fs.rmSync(tmpDir, { recursive: true, force: true });
        reject(e);
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      fs.rmSync(tmpDir, { recursive: true, force: true });
      reject(err);
    });
  });
}

// ==========================================
// HTTP Server Helpers
// ==========================================
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        req.destroy();
        reject(new Error('Body too large'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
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
    const pathname = url.pathname;

    // Unified 3-Tab Suite Shell at /
    if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
      const suiteHtml = path.join(SUITE_DIR, 'index.html');
      const targetHtml = fs.existsSync(suiteHtml) ? suiteHtml : path.join(WEB_DIR, 'index.html');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      fs.createReadStream(targetHtml).pipe(res);
      return;
    }

    // Standalone Godot Demo Launchpad view at /godot
    if (req.method === 'GET' && (pathname === '/godot' || pathname === '/godot/')) {
      const htmlPath = path.join(WEB_DIR, 'index.html');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      fs.createReadStream(htmlPath).pipe(res);
      return;
    }

    // Shared Suite Assets (/suite-assets/*)
    if (req.method === 'GET' && pathname.startsWith('/suite-assets/')) {
      const rel = pathname.slice('/suite-assets/'.length);
      const target = path.resolve(SUITE_DIR, rel);
      if (!target.startsWith(SUITE_DIR) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(target).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(target).pipe(res);
      return;
    }

    // Unified Suite APIs: Settings, Services Health, Auto-Ensure Companions
    if (req.method === 'GET' && pathname === '/api/suite/settings') {
      return sendJson(res, 200, { ok: true, settings: loadSuiteSettings() });
    }
    if (req.method === 'POST' && pathname === '/api/suite/settings') {
      const body = await readJsonBody(req);
      const settings = saveSuiteSettings(body);
      return sendJson(res, 200, { ok: true, settings });
    }
    if (req.method === 'GET' && pathname === '/api/suite/services') {
      const [playhub, devops] = await Promise.all([
        checkLoopbackService(18495, '/api/health'),
        checkLoopbackService(18360, '/api/access'),
      ]);
      return sendJson(res, 200, {
        ok: true,
        services: {
          godot: { ok: true, status: 200, latencyMs: 0, port: PORT, url: `http://127.0.0.1:${PORT}/godot` },
          playhub: { ...playhub, port: 18495, url: 'http://127.0.0.1:18495/' },
          devops: { ...devops, port: 18360, url: 'http://127.0.0.1:18360/' },
        },
      });
    }
    if (req.method === 'POST' && pathname === '/api/suite/ensure') {
      const body = await readJsonBody(req);
      const result = await ensureCompanionService(body.service);
      return sendJson(res, 200, result);
    }

    if (req.method === 'GET' && pathname.startsWith('/assets/')) {
      const rel = pathname.slice('/assets/'.length);
      const target = path.resolve(WEB_DIR, rel);
      if (!target.startsWith(WEB_DIR) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(target).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(target).pipe(res);
      return;
    }

    // API: Health
    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, {
        ok: true,
        port: PORT,
        branch: path.basename(REPO_ROOT),
        worktree: REPO_ROOT,
      });
    }

    // API: Catalog
    if (req.method === 'GET' && pathname === '/api/catalog') {
      const catalog = resolveCatalog(CAPTURES_DIR);
      const presets = loadPresets();
      const activeRuns = [...runs.values()]
        .sort((a, b) => b.startedAt - a.startedAt)
        .map((r) => serializeRun(r, false));
      return sendJson(res, 200, {
        branch: path.basename(REPO_ROOT),
        worktree: REPO_ROOT,
        ...catalog,
        presets,
        runs: activeRuns,
      });
    }

    // API: Verified Screenshot Proxy
    if (req.method === 'GET' && pathname === '/api/image') {
      const id = url.searchParams.get('id') || '';
      const idx = Number(url.searchParams.get('idx') || '0');
      const demo = DEMO_CATALOG.find((d) => d.id === id);
      if (!demo) {
        res.writeHead(404);
        res.end('Demo not found');
        return;
      }
      const shots = resolveDemoScreenshots(demo, CAPTURES_DIR);
      const shot = shots[idx];
      if (!shot || !fs.existsSync(shot.path)) {
        res.writeHead(404);
        res.end('Screenshot not found');
        return;
      }
      const ext = path.extname(shot.path).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'image/png',
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(shot.path).pipe(res);
      return;
    }

    // API: Build CMD preview
    if (req.method === 'POST' && pathname === '/api/build-cmd') {
      const body = await readJsonBody(req);
      const plan = buildLaunchPlan(body);
      return sendJson(res, 200, {
        ok: true,
        exePath: plan.exePath,
        exeExists: fs.existsSync(plan.exePath),
        cwd: plan.cwd,
        args: plan.args,
        godotCmd: plan.godotCmd,
        fullCmd: plan.fullCmd,
        batContent: plan.batContent,
      });
    }

    // API: Launch Demo via CMD
    if (req.method === 'POST' && pathname === '/api/launch') {
      const body = await readJsonBody(req);
      const run = launchDemo(body);
      return sendJson(res, 200, { ok: true, run });
    }

    // API: List Runs
    if (req.method === 'GET' && pathname === '/api/runs') {
      const list = [...runs.values()]
        .sort((a, b) => b.startedAt - a.startedAt)
        .map((r) => serializeRun(r, false));
      return sendJson(res, 200, { ok: true, runs: list });
    }

    // API: Clear non-running Runs History
    if (req.method === 'DELETE' && pathname === '/api/runs') {
      for (const [id, r] of runs.entries()) {
        if (r.status !== 'running') {
          runs.delete(id);
          if (r.batchFile && fs.existsSync(r.batchFile)) {
            try { fs.unlinkSync(r.batchFile); } catch {}
          }
        }
      }
      const list = [...runs.values()]
        .sort((a, b) => b.startedAt - a.startedAt)
        .map((r) => serializeRun(r, false));
      return sendJson(res, 200, { ok: true, runs: list });
    }

    // API: Run Logs
    const logsMatch = pathname.match(/^\/api\/runs\/([^/]+)\/logs$/);
    if (req.method === 'GET' && logsMatch) {
      const run = runs.get(decodeURIComponent(logsMatch[1]));
      if (!run) return sendJson(res, 404, { ok: false, error: 'Run not found' });
      return sendJson(res, 200, { ok: true, run: serializeRun(run, true) });
    }

    // API: Kill Run
    const killMatch = pathname.match(/^\/api\/runs\/([^/]+)\/kill$/);
    if (req.method === 'POST' && killMatch) {
      const result = await killRun(decodeURIComponent(killMatch[1]));
      return sendJson(res, 200, result);
    }

    // API: Live Screenshot Capture
    if (req.method === 'POST' && pathname === '/api/capture') {
      const body = await readJsonBody(req);
      const result = await captureDemoScreenshot(body);
      return sendJson(res, 200, result);
    }

    // API: Save Per-Demo Preset
    if (req.method === 'POST' && pathname === '/api/presets') {
      const body = await readJsonBody(req);
      if (!body.demoId) return sendJson(res, 400, { ok: false, error: 'demoId required' });
      const presets = loadPresets();
      presets[body.demoId] = {
        ...body.config,
        updatedAt: Date.now(),
      };
      savePresets(presets);
      return sendJson(res, 200, { ok: true, presets });
    }

    // API: Export .cmd file to saved_cmds/
    if (req.method === 'POST' && pathname === '/api/export-cmd') {
      const body = await readJsonBody(req);
      const plan = buildLaunchPlan(body);
      const rawCmd = (body.rawCmd || '').trim();
      const safeName = `${plan.demo.id}_${plan.mode.id}`.replace(/[^a-zA-Z0-9_-]/g, '_');
      const filePath = path.join(SAVED_CMDS_DIR, `Run_${safeName}.cmd`);
      const content = rawCmd
        ? ['@echo off', 'chcp 65001 >nul', 'setlocal', `cd /d ${quoteCmdArg(plan.cwd)}`, rawCmd, 'pause'].join('\r\n') +
          '\r\n'
        : plan.batContent;
      fs.writeFileSync(filePath, content, 'utf8');
      return sendJson(res, 200, { ok: true, filePath, filename: path.basename(filePath), content });
    }

    // API: Open Project Folder in Explorer
    if (req.method === 'POST' && pathname === '/api/open-folder') {
      const body = await readJsonBody(req);
      const demo = DEMO_CATALOG.find((d) => d.id === body.demoId);
      if (!demo || !fs.existsSync(demo.projectPath)) {
        return sendJson(res, 404, { ok: false, error: 'Project directory not found' });
      }
      const child = spawn('explorer.exe', [demo.projectPath], { detached: true, stdio: 'ignore' });
      child.unref();
      return sendJson(res, 200, { ok: true, path: demo.projectPath });
    }

    res.writeHead(404);
    res.end('Not found');
  } catch (err) {
    sendJson(res, 500, { ok: false, error: err?.message || String(err) });
  }
});

const isMainModule = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      const req = http.get(`http://${HOST}:${PORT}/api/health`, (res) => {
        if (res.statusCode === 200) {
          console.log(`[Godot Demo Launchpad] Already running at http://${HOST}:${PORT}/ (reusing existing instance)`);
          process.exit(0);
        } else {
          console.error(`[Godot Demo Launchpad] Port ${PORT} is in use by another process.`);
          process.exit(1);
        }
      });
      req.on('error', () => {
        console.error(`[Godot Demo Launchpad] Port ${PORT} is in use by another process.`);
        process.exit(1);
      });
      req.setTimeout(2000, () => {
        req.destroy();
        console.error(`[Godot Demo Launchpad] Port ${PORT} is busy (health check timed out).`);
        process.exit(1);
      });
      return;
    }
    console.error('[Godot Demo Launchpad] Server error:', err);
    process.exit(1);
  });

  server.listen(PORT, HOST, () => {
    console.log(`[Godot Demo Launchpad] Listening at http://${HOST}:${PORT}/`);
    console.log(`[Godot Demo Launchpad] Repo: ${path.basename(REPO_ROOT)} | Demos: ${DEMO_CATALOG.length}`);
  });
}

export { server };
