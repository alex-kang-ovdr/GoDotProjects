#!/usr/bin/env node
// Auto-detecting bridge between E:\HavokSDK Vision Engine Viewer and Godot 4.7.2 MotionStudio NPR Viewer.
//
// Usage:
//   node vision-bridge.mjs --probe
//   node vision-bridge.mjs --dump-stream <path-to-.model-or-.vmesh>
//   node vision-bridge.mjs --port-file <path-to-.model-or-.anim>
//   node vision-bridge.mjs --launch-godot [--asset <path>]
//   node vision-bridge.mjs --launch-vision [--viewer vModelViewer|vForge|vAnimTool|hat] [--asset <path>]

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGlbFromVisionModel, parseVisionAnim, parseVisionModel, probeHavokSdk } from './vision-port.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_DIR = path.resolve(__dirname, '..');
const LOCAL_PORTED_DIR = path.join(PROJECT_DIR, 'local', 'ported');
const GODOT_EXE = 'D:\\Github\\GoDot-Engine\\Godot_v4.7.2-stable_win64.exe';
const HAVOK_ROOT = 'e:\\HavokSDK';
const VISION_DRIVE = 'h:\\내 드라이브\\2018.1 Vision';
const SOULWORKER_ROOT = 'h:\\내 드라이브\\SoulWorker';

function countZips(dir, maxDepth = 2, depth = 0) {
  if (depth > maxDepth || !fs.existsSync(dir)) return 0;
  let total = 0;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return 0; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) total += countZips(full, maxDepth, depth + 1);
    else if (/\.zip$/i.test(e.name)) total++;
  }
  return total;
}

export function probeEnvironment() {
  const sdk = probeHavokSdk(HAVOK_ROOT);
  return {
    godotExe: fs.existsSync(GODOT_EXE) ? GODOT_EXE : null,
    projectDir: PROJECT_DIR,
    havokRootExists: sdk.exists,
    visionSdkDir: sdk.visionSdkDir,
    visionBinaries: sdk.visionBinaries,
    preferredTools: sdk.preferredTools,
    hatTools: sdk.hatTools,
    contentTools: sdk.contentTools,
    visionDriveExists: fs.existsSync(VISION_DRIVE),
    visionZipCount: countZips(VISION_DRIVE),
    soulworkerRootExists: fs.existsSync(SOULWORKER_ROOT),
  };
}

function portSingleFile(rawPath) {
  if (!fs.existsSync(rawPath)) throw new Error(`File not found: ${rawPath}`);
  fs.mkdirSync(LOCAL_PORTED_DIR, { recursive: true });
  const ext = path.extname(rawPath).toLowerCase();
  const base = path.basename(rawPath, path.extname(rawPath));
  const buf = fs.readFileSync(rawPath);
  if (ext === '.model') {
    const parsed = parseVisionModel(buf);
    const glb = buildGlbFromVisionModel(parsed, { name: base });
    const outPath = path.join(LOCAL_PORTED_DIR, `${base}.glb`);
    fs.writeFileSync(outPath, glb);
    return { kind: 'glb', input: rawPath, output: outPath, vertexCount: parsed.vertexCount, triangleCount: parsed.triangleCount };
  }
  if (ext === '.anim') {
    const parsed = parseVisionAnim(buf);
    const outPath = path.join(LOCAL_PORTED_DIR, `${base}.swanim.json`);
    fs.writeFileSync(outPath, JSON.stringify(parsed, null, 2) + '\n', 'utf8');
    return { kind: 'swanim', input: rawPath, output: outPath, clipCount: parsed.clips.length };
  }
  throw new Error(`Unsupported Vision extension: ${ext} (expected .model or .anim)`);
}

function argValue(flag) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : null;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const env = probeEnvironment();
  if (process.argv.includes('--probe') || process.argv.length <= 2) {
    console.log(JSON.stringify(env, null, 2));
    process.exit(0);
  }

  const portFile = argValue('--port-file');
  if (portFile) {
    console.log(JSON.stringify(portSingleFile(portFile), null, 2));
    process.exit(0);
  }

  const dumpStream = argValue('--dump-stream');
  if (dumpStream) {
    const exe = env.preferredTools?.vDumpStream;
    if (!exe) {
      console.error('vDumpStream.exe not found under E:\\HavokSDK\\Vision-2014.2\\');
      process.exit(1);
    }
    const ext = path.extname(dumpStream).toLowerCase();
    const flag = ext === '.vmesh' ? '-mesh' : '-model';
    const res = spawnSync(exe, [flag, dumpStream, '-list'], { cwd: path.dirname(exe), encoding: 'utf8', timeout: 10000 });
    process.stdout.write(res.stdout || '');
    process.stderr.write(res.stderr || '');
    process.exit(res.status ?? 0);
  }

  const assetArg = argValue('--asset');
  if (process.argv.includes('--launch-vision')) {
    const viewerName = (argValue('--viewer') || 'vModelViewer').toLowerCase();
    let viewer = null;
    if (viewerName === 'hat') {
      viewer = env.hatTools.find(p => /AnimationTool\.exe$/i.test(p)) || env.hatTools[0] || null;
    } else if (viewerName === 'vforge') {
      viewer = env.preferredTools?.vForge || null;
    } else if (viewerName === 'vanimtool') {
      viewer = env.preferredTools?.vAnimTool || null;
    } else {
      viewer = env.preferredTools?.vModelViewer || env.visionBinaries[0] || null;
    }
    if (!viewer) {
      console.log('E:\\HavokSDK\\ 에 요청한 Vision 네이티브 뷰어를 찾지 못했습니다.');
      console.log(`탐지된 Vision 도구: ${env.visionBinaries.length}종 · HAT: ${env.hatTools.length}종 · ContentTools: ${env.contentTools.length}종`);
      process.exit(0);
    }
    const args = assetArg ? [assetArg] : [];
    spawn(viewer, args, { cwd: path.dirname(viewer), detached: true, stdio: 'ignore' }).unref();
    console.log(`Launched Vision viewer: ${viewer}`);
    process.exit(0);
  }

  if (process.argv.includes('--launch-godot')) {
    if (!env.godotExe) {
      console.error(`Godot 4.7.2 executable not found at ${GODOT_EXE}`);
      process.exit(1);
    }
    let userArgs = [];
    if (assetArg) {
      const ext = path.extname(assetArg).toLowerCase();
      if (ext === '.model' || ext === '.anim') {
        const res = portSingleFile(assetArg);
        userArgs = ['--', '--open', res.output];
      } else {
        userArgs = ['--', '--open', assetArg];
      }
    }
    spawn(env.godotExe, ['--path', PROJECT_DIR, ...userArgs], { detached: true, stdio: 'ignore' }).unref();
    console.log(`Launched Godot 4.7.2 SoulWorker-ToonStudio: ${env.godotExe}`);
    process.exit(0);
  }
}
