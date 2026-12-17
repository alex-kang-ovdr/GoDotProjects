#!/usr/bin/env node
/**
 * Single-Instance Local Web Server Launcher for T3 Code Project Scripts
 *
 * Ensures only one instance of a local web server runs on a given loopback port.
 * - If already healthy on 127.0.0.1:<port><health>, prints a reuse notice and exits 0.
 * - Otherwise starts the target server:
 *   - Default (for T3 Code async:true scripts): keeps running attached so the runner
 *     keeps the process alive cleanly (no Job Object premature kill).
 *   - With --detach: spawns detached, waits until healthy, and exits 0.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const args = process.argv.slice(2);
const sepIdx = args.indexOf('--');
if (sepIdx === -1 || sepIdx === args.length - 1) {
  console.error('Usage: node single-instance.mjs --port <port> [--health /api/health] [--name Label] [--cwd DIR] [--detach] -- <exe> [args...]');
  process.exit(2);
}

const optArgs = args.slice(0, sepIdx);
const cmdArgs = args.slice(sepIdx + 1);

function getOpt(flag, fallback = '') {
  const i = optArgs.indexOf(flag);
  return i !== -1 && optArgs[i + 1] ? optArgs[i + 1] : fallback;
}

const port = Number(getOpt('--port', '0'));
const host = getOpt('--host', '127.0.0.1');
const healthPath = getOpt('--health', '/');
const name = getOpt('--name', `Server:${port}`);
const cwd = getOpt('--cwd', process.cwd());
const timeoutMs = Number(getOpt('--timeout', '12000'));
const detach = optArgs.includes('--detach');

if (!port) {
  console.error('--port is required');
  process.exit(2);
}

function checkHealth() {
  return new Promise((resolve) => {
    const req = http.get({ host, port, path: healthPath, timeout: 800 }, (res) => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 400);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const url = `http://${host}:${port}/`;

  // 1. Single-instance check: reuse if already listening & healthy
  if (await checkHealth()) {
    console.log(`[${name}] Single instance already running at ${url} — reusing.`);
    process.exit(0);
  }

  // 2. Resolve command executable
  let exe = cmdArgs[0];
  if (exe === 'node24') {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
    const node24 = process.env.PLAYHUB_NODE24 || path.join(repoRoot, 'artifacts', 'local-runtime', 'node24', 'node.exe');
    exe = fs.existsSync(node24) ? node24 : process.execPath;
  } else if (exe === 'node') {
    exe = process.execPath;
  }

  const spawnArgs = cmdArgs.slice(1);
  const effectiveCwd = fs.existsSync(cwd) ? cwd : process.cwd();

  if (detach) {
    const child = spawn(exe, spawnArgs, {
      cwd: effectiveCwd,
      detached: true,
      windowsHide: true,
      stdio: 'ignore',
    });
    child.unref();

    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await checkHealth()) {
        console.log(`[${name}] Started detached single instance (PID ${child.pid}) READY at ${url}`);
        process.exit(0);
      }
      await sleep(150);
    }
    console.error(`[${name}] Timed out waiting for ${url} (PID ${child.pid})`);
    process.exit(1);
  }

  // Attached single-instance supervisor (ideal for T3 Code async:true project scripts)
  const child = spawn(exe, spawnArgs, {
    cwd: effectiveCwd,
    windowsHide: true,
    stdio: 'inherit',
  });

  const forwardStop = () => {
    try { child.kill('SIGTERM'); } catch {}
  };
  process.once('SIGINT', forwardStop);
  process.once('SIGTERM', forwardStop);

  child.on('exit', (code) => {
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error(`[${name}] Launcher error:`, err?.message || err);
  process.exit(1);
});
