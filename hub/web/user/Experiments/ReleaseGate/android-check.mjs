#!/usr/bin/env node
/** ReleaseGate optional Android verification. No package installation unless explicitly requested. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

export const VERSION = '2026.12.12-1';
const MAX_APK_BYTES = 1024 * 1024 * 1024;
const MAX_LOG_CHARS = 16384;
const PACKAGE = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)+$/;
const CLASS = /^[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)+$/;

export const HELP = `ReleaseGate Android verification ${VERSION}
Usage:
  node android-check.mjs --apk app.apk --profile profile.json --analysis apk-analysis.json --out run/android-evidence.json
  node android-check.mjs --apk app.apk --profile profile.json --out run/android-evidence.json
    --serial DEVICE_SERIAL --install-and-launch [--activity com.example.MainActivity]

Required: --apk, --profile, --out. --analysis may be omitted only if the profile contains artifactAnalysis.
Default: read-only APK signing verification and ZIP alignment check using locally installed Android SDK tools.
Device action requires BOTH --serial and --install-and-launch. It installs with adb install -r and launches only
the validated exported launcher. It never uninstalls, clears app data, purchases, taps ads, or collects logcat.
--activity disambiguates multiple exported launcher activities; it must be present in the bound analysis.
--log PATH overrides the sibling execution.json command report. No tools are downloaded.

Identity: actual APK SHA-256 must match analysis.file.sha256; profile.version/build must equal versionName/versionCode.
For installation, profile.artifacts.packageId must equal metadata.android.packageId.
Output: ReleaseGate schemaVersion 1 evidence plus execution.json. Unexecuted checks are explicit review records with executionState:not-run and reasonCode; they count as zero executions.
Exit 0: requested local checks passed; 1: a requested check failed or is unverified; 2: invalid input.
Exit 0 never means store approval or a complete release gate. ZIP alignment does not establish 16 KB compatibility.
`;

export function parseArgs(argv) {
  const out = {};
  const values = new Set(['apk', 'profile', 'analysis', 'out', 'log', 'serial', 'activity']);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') { out.help = true; continue; }
    if (arg === '--install-and-launch') {
      if (out.installAndLaunch) throw new Error('Duplicate --install-and-launch.');
      out.installAndLaunch = true; continue;
    }
    const key = arg.startsWith('--') ? arg.slice(2) : '';
    if (!values.has(key)) throw new Error(`Unknown argument: ${arg}`);
    if (Object.hasOwn(out, key)) throw new Error(`Duplicate --${key}.`);
    const value = argv[++i];
    if (!value || value.startsWith('--')) throw new Error(`--${key} requires a value.`);
    out[key] = value;
  }
  if (out.help) return out;
  for (const key of ['apk', 'profile', 'out']) if (!out[key]) throw new Error(`Missing --${key}.`);
  if (!!out.serial !== !!out.installAndLaunch) throw new Error('--serial and --install-and-launch must be supplied together.');
  if (out.serial && !/^[A-Za-z0-9\[][A-Za-z0-9._:\[\]-]{0,255}$/.test(out.serial)) throw new Error('Invalid device serial.');
  if (out.activity && !out.installAndLaunch) throw new Error('--activity requires --install-and-launch.');
  return out;
}

function object(value) { return !!value && typeof value === 'object' && !Array.isArray(value); }
function string(value) { return typeof value === 'string' && value.length > 0; }
function readJson(filename, maxBytes) {
  const stat = fs.statSync(filename);
  if (!stat.isFile() || stat.size > maxBytes) throw new Error(`JSON input is not a supported bounded file: ${path.basename(filename)}`);
  const value = JSON.parse(fs.readFileSync(filename, 'utf8'));
  if (!object(value)) throw new Error(`JSON input must be an object: ${path.basename(filename)}`);
  return value;
}

export function hashApk(filename) {
  const stat = fs.statSync(filename);
  if (!stat.isFile() || stat.size < 4 || stat.size > MAX_APK_BYTES) throw new Error('APK must be a regular file between 4 bytes and 1 GiB.');
  const fd = fs.openSync(filename, 'r');
  const hash = crypto.createHash('sha256');
  const chunk = Buffer.allocUnsafe(1024 * 1024);
  let offset = 0;
  try {
    while (offset < stat.size) {
      const count = fs.readSync(fd, chunk, 0, Math.min(chunk.length, stat.size - offset), offset);
      if (!count) throw new Error('APK changed or could not be completely read.');
      if (offset === 0 && !chunk.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) throw new Error('Input does not begin with an APK/ZIP local-file header.');
      hash.update(chunk.subarray(0, count)); offset += count;
    }
    if (fs.fstatSync(fd).size !== stat.size) throw new Error('APK changed during hashing.');
  } finally { fs.closeSync(fd); }
  return {sha256: hash.digest('hex'), size: stat.size};
}

export function validateIdentity(profile, analysis, actual, install = false) {
  if (!object(profile) || !string(profile.id) || !string(profile.version) || !string(profile.build)) throw new Error('Profile id, version and build must be nonempty strings.');
  if (!Array.isArray(profile.platforms) || !profile.platforms.includes('android')) throw new Error('Profile must include the android platform.');
  if (!object(analysis) || analysis.schemaVersion !== 1 || analysis.kind !== 'apk') throw new Error('Analysis must be a schemaVersion 1 APK report.');
  if (!/^[a-fA-F0-9]{64}$/.test(analysis.file?.sha256 || '') || analysis.file.sha256.toLowerCase() !== actual.sha256) throw new Error('APK SHA-256 does not match the analysis. Re-analyze this exact APK.');
  if (analysis.file.size != null && analysis.file.size !== actual.size) throw new Error('APK size does not match the analysis.');
  const meta = analysis.metadata?.android;
  if (!object(meta) || !PACKAGE.test(meta.packageId || '')) throw new Error('Analysis lacks a valid decoded Android package identity.');
  if (!string(meta.versionName) || meta.versionName.startsWith('@') || !/^\d+$/.test(meta.versionCode || '')) throw new Error('Analysis must resolve versionName and versionCode from this APK.');
  if (profile.version !== meta.versionName || profile.build !== meta.versionCode) throw new Error('Profile version/build do not exactly match APK versionName/versionCode. Create or select the matching build.');
  const profilePackage = profile.artifacts?.packageId;
  if (profilePackage != null && profilePackage !== meta.packageId) throw new Error('Profile artifacts.packageId does not match the APK package.');
  if (install && profilePackage !== meta.packageId) throw new Error('Installation requires profile.artifacts.packageId matching the APK package.');
  if (profile.artifactAnalysis) {
    if (profile.artifactAnalysis.file?.sha256?.toLowerCase() !== actual.sha256) throw new Error('Profile is bound to a different APK hash. Rebind and invalidate earlier evidence.');
    const binding = profile.artifactAnalysis.binding;
    if (!object(binding) || binding.appId !== profile.id || binding.version !== profile.version || binding.build !== profile.build || !Array.isArray(binding.platforms) || !binding.platforms.includes('android')) throw new Error('Profile artifactAnalysis binding is missing or stale.');
  }
  return {appId: profile.id, version: profile.version, build: profile.build, packageId: meta.packageId, versionName: meta.versionName, versionCode: meta.versionCode, artifactSha256: actual.sha256, size: actual.size};
}

export function selectLauncher(analysis, requested) {
  const android = analysis.metadata?.android || {};
  const confirmedNames = Array.isArray(android.launcherActivities) ? android.launcherActivities : null;
  const candidates = (android.applicationEnabled === false ? [] : (android.components || [])).filter(c =>
    ['activity', 'activity-alias'].includes(c.type) && c.launcher === true && c.exported === true && c.enabled !== false && CLASS.test(c.name || '') && (!confirmedNames || confirmedNames.includes(c.name)));
  const names = [...new Set(candidates.map(c => c.name))];
  if (requested && !names.includes(requested)) throw new Error('--activity must name an enabled, exported launcher found in this APK analysis.');
  if (!requested && names.length !== 1) throw new Error(names.length ? 'Multiple exported launchers: select one with --activity.' : 'No confirmed enabled, exported launcher is available in the APK analysis.');
  const name = requested || names[0];
  const component = candidates.find(c => c.name === name);
  return {name, targetActivity: CLASS.test(component.targetActivity || '') ? component.targetActivity : null};
}

function combined(result) { return `${result.stdout || ''}\n${result.stderr || ''}`; }
function unavailable(result) { return !result.executed || result.errorCode || result.signal || result.timedOut; }
function verdict(status, detail, extra = {}) { return {status, detail, reasonCode:status==='pass'?'CRITERIA_MET':status==='fail'?'OBSERVED_FAILURE':'NOT_RUN', ...extra}; }
function unavailableReason(result){return !result.executed?'ENV_TOOL_MISSING':'TOOL_ERROR';}

export function parseSignatureResult(result) {
  if (unavailable(result)) return verdict('review', 'Signing verification did not complete; check the installed Android SDK and Java environment.',{reasonCode:unavailableReason(result)});
  const text = combined(result);
  if (/DOES NOT VERIFY|Failed to verify|APK Signature Scheme.*(?:mismatch|invalid)|JAR signature.*(?:mismatch|invalid)/i.test(text)) return verdict('fail', 'apksigner explicitly rejected the APK signature.');
  const signers = Number(text.match(/^Number of signers:\s*(\d+)\s*$/m)?.[1] || 0);
  const certificateSha256 = [...text.matchAll(/^Signer #\d+ certificate SHA-256 digest:\s*([a-fA-F0-9]{64})\s*$/gm)].map(m => m[1].toLowerCase());
  const schemes = Object.fromEntries([...text.matchAll(/^Verified using (v[^ ]+) scheme[^:]*:\s*(true|false)\s*$/gm)].map(m => [m[1], m[2] === 'true']));
  if (result.exitCode === 0 && /^Verifies\s*$/m.test(text) && signers > 0 && certificateSha256.length > 0) return verdict('pass', 'APK cryptographic signatures verified. Certificate ownership and expected release-key matching remain separate checks.', {signers, certificateSha256, schemes});
  return verdict('review', 'apksigner output did not prove successful verification; an exit code alone is insufficient.', {signers, certificateSha256, schemes});
}

export function parseAlignmentResult(result) {
  if (unavailable(result)) return verdict('review', 'ZIP alignment check did not complete. Install compatible Android SDK Build Tools.',{reasonCode:unavailableReason(result)});
  const text = combined(result);
  if (/Verification FAILED|Verification failed/i.test(text)) return verdict('fail', 'ZIP alignment verification failed. This finding is limited to APK ZIP alignment.');
  if (result.exitCode === 0 && /Verification successful/i.test(text)) return verdict('pass', 'ZIP entries satisfy zipalign -c -P 16 -v 4. ELF alignment, native dependencies and 16 KB device behavior are unverified.');
  return verdict('review', 'ZIP alignment output was inconclusive, or this zipalign version does not support -P 16.');
}

export function parseInstallResult(result) {
  if (unavailable(result)) return verdict('review', 'Installation did not complete within the tool limits.',{reasonCode:unavailableReason(result)});
  const text = combined(result);
  if (/Failure\s*\[|INSTALL_FAILED_|INSTALL_PARSE_FAILED_/i.test(text)) return verdict('fail', 'Android rejected the APK installation.');
  if (result.exitCode === 0 && /^Success\s*$/m.test(text) && !/\bFailure\b|\berror\b/i.test(text)) return verdict('pass', 'adb install -r returned an explicit Success.');
  return verdict('review', 'adb output does not establish installation success.');
}

export function parseInstalledIdentity(result) {
  if (unavailable(result) || result.exitCode !== 0) return null;
  const text = result.stdout || '';
  const versionCode = text.match(/^\s*versionCode=(\d+)(?:\s|$)/m)?.[1];
  const versionName = text.match(/^\s*versionName=([^\r\n]*)/m)?.[1]?.trim();
  return versionCode && versionName ? {versionCode, versionName} : null;
}

function normalizeActivity(value, packageId) {
  if (!value || !value.includes('/')) return null;
  const [pkg, cls] = value.trim().split('/');
  if (pkg !== packageId || !cls) return null;
  return cls.startsWith('.') ? pkg + cls : cls;
}

export function parseLaunchResult(result, identity, launcher) {
  if (unavailable(result)) return verdict('review', 'Activity launch did not complete within the tool limits.');
  const text = combined(result);
  if (/^Error(?::| type)|Permission Denial|SecurityException|ActivityNotFoundException|^Status:\s*(?:timeout|error)/im.test(text)) return verdict('fail', 'Android reported an activity launch error.');
  const observed = normalizeActivity(text.match(/^Activity:\s*(\S+)\s*$/m)?.[1], identity.packageId);
  const allowed = [launcher.name, launcher.targetActivity].filter(Boolean);
  if (result.exitCode === 0 && /^Status:\s*ok\s*$/m.test(text) && observed && allowed.includes(observed)) return verdict('pass', 'am start -W reported Status: ok for the selected launcher.', {activity: observed});
  return verdict('review', 'Activity launch identity or explicit Status: ok could not be confirmed.');
}

export function parsePidResult(result) {
  if (unavailable(result) || result.exitCode !== 0 || !/^\s*\d+(?:\s+\d+)*\s*$/.test(result.stdout || '')) return null;
  return result.stdout.trim().split(/\s+/).map(Number).filter(n => Number.isSafeInteger(n) && n > 0);
}

function existingFile(filename) { try { return fs.statSync(filename).isFile(); } catch { return false; } }
export function locateTool(name, env = process.env) {
  const suffixes = process.platform === 'win32' ? ['.exe', ''] : [''];
  const dirs = (env.PATH || '').split(path.delimiter).filter(Boolean);
  const roots = [...new Set([env.ANDROID_SDK_ROOT, env.ANDROID_HOME].filter(Boolean))];
  for (const root of roots) {
    dirs.push(path.join(root, 'platform-tools'));
    const base = path.join(root, 'build-tools');
    try { for (const v of fs.readdirSync(base).slice(0, 100).sort((a, b) => b.localeCompare(a, undefined, {numeric: true}))) dirs.push(path.join(base, v)); } catch { /* optional SDK location */ }
  }
  for (const dir of dirs) for (const suffix of suffixes) {
    const candidate = path.join(dir, name + suffix);
    if (existingFile(candidate)) return {command: candidate, prefix: []};
  }
  // Windows SDK supplies apksigner.bat; execute the installed JAR directly, without a shell.
  if (name === 'apksigner') {
    const java = locateTool('java', env);
    if (java) for (const dir of dirs) {
      const jar = path.join(dir, 'lib', 'apksigner.jar');
      if (existingFile(jar)) return {command: java.command, prefix: ['-jar', jar]};
    }
  }
  return null;
}

export function execute(spec, args, timeoutMs) {
  if (!spec) return {executed: false, exitCode: null, stdout: '', stderr: '', reason: 'tool-not-found'};
  const startedAt = new Date().toISOString();
  const start = performance.now();
  const run = spawnSync(spec.command, [...spec.prefix, ...args], {encoding: 'utf8', shell: false, timeout: timeoutMs, maxBuffer: 1024 * 1024, windowsHide: true});
  return {executed: !['ENOENT', 'EACCES', 'ENOEXEC'].includes(run.error?.code), startedAt, durationMs: Math.round(performance.now() - start), exitCode: run.status, signal: run.signal || null, errorCode: run.error?.code || null, timedOut: run.error?.code === 'ETIMEDOUT', stdout: run.stdout || '', stderr: run.stderr || ''};
}

function safeOutput(label, result) {
  let stdout = result.stdout || '', stderr = result.stderr || '';
  if (label.startsWith('installed-identity')) stdout = stdout.split(/\r?\n/).filter(line => /^\s*version(?:Name|Code)=/.test(line)).join('\n');
  if (label === 'signature') {
    const sanitize = text => text.split(/\r?\n/).filter(line => !/certificate DN:|public key|certificate (?:SHA-1|MD5) digest:/i.test(line)).join('\n');
    stdout = sanitize(stdout); stderr = sanitize(stderr);
  }
  return {...result, stdout: stdout.slice(0, MAX_LOG_CHARS), stderr: stderr.slice(0, MAX_LOG_CHARS), outputTruncated: stdout.length > MAX_LOG_CHARS || stderr.length > MAX_LOG_CHARS};
}

/** Dependency injection exists for synthetic unit tests; the CLI always uses local tools. */
export function runChecks({args, identity, launcher, executionPath}, deps = {}) {
  const runner = deps.execute || execute, locator = deps.locateTool || locateTool;
  const commands = [], evidenceChecks = [], observations = [];
  function run(label, tool, argv, timeoutMs = 30000) {
    const spec = locator(tool);
    const result = runner(spec, argv, timeoutMs);
    commands.push({label, tool, command: spec ? [spec.command, ...spec.prefix, ...argv] : [tool, ...argv], timeoutMs, ...safeOutput(label, result)});
    return result;
  }
  function emit(id, outcome, executed) {
    evidenceChecks.push({id, status: executed?outcome.status:'review', executionState:executed?'executed':'not-run', executionKind:id==='APK-005'?'device':'static-artifact', reasonCode:outcome.reasonCode||(executed?(outcome.status==='pass'?'CRITERIA_MET':outcome.status==='fail'?'OBSERVED_FAILURE':'NOT_RUN'):'ENV_TOOL_MISSING'), platforms: ['android'], method: 'ci', evidence: outcome.detail, ref: `${executionPath}#${id}; APK SHA-256 ${identity.artifactSha256}`, at: new Date().toISOString()});
  }
  const signatureRaw = run('signature', 'apksigner', ['verify', '--verbose', '--print-certs', path.resolve(args.apk)], 60000);
  const signature = {...parseSignatureResult(signatureRaw), id: 'APK-002', executed: signatureRaw.executed};
  observations.push(signature); emit('APK-002', signature, signatureRaw.executed);
  const alignmentRaw = run('zip-alignment', 'zipalign', ['-c', '-P', '16', '-v', '4', path.resolve(args.apk)], 30000);
  const alignment = {...parseAlignmentResult(alignmentRaw), id: 'ANDROID-ZIP-ALIGNMENT', executed: alignmentRaw.executed, scope: 'ZIP-entry alignment only, not full 16 KB compatibility'};
  observations.push(alignment); emit('APK-008',alignment,alignmentRaw.executed);

  let device = {id: 'APK-005', status: 'review', detail: 'Device installation and launch were not requested.', executed: false, requested: !!args.installAndLaunch,reasonCode:'NOT_REQUESTED'};
  const environment = {node: process.version, platform: process.platform, arch: process.arch};
  if (args.installAndLaunch) {
    environment.serial = args.serial;
    const adb = (label, rest, timeout = 30000) => run(label, 'adb', ['-s', args.serial, ...rest], timeout);
    const state = adb('device-state', ['get-state']);
    if (unavailable(state) || state.exitCode !== 0 || state.stdout.trim() !== 'device') {
      device.detail = 'The explicitly selected device is unavailable or unauthorized; installation was not attempted.';device.reasonCode='ENV_TOOL_MISSING';
    } else if (signature.status !== 'pass') {
      device.detail = 'Installation was not attempted because APK signature verification is not confirmed.';device.reasonCode='NOT_RUN';
    } else {
      for (const [field, prop] of [['model', 'ro.product.model'], ['androidVersion', 'ro.build.version.release'], ['androidApi', 'ro.build.version.sdk']]) {
        const r = adb(field, ['shell', 'getprop', prop]);
        if (r.exitCode === 0 && !unavailable(r)) environment[field] = r.stdout.trim().slice(0, 80);
      }
      const installedRaw = adb('install', ['install', '-r', path.resolve(args.apk)], 60000);
      device.executed = installedRaw.executed;
      const installed = parseInstallResult(installedRaw);
      device = {...device, status: installed.status, detail: installed.detail,reasonCode:installed.reasonCode};
      if (installed.status === 'pass') {
        const before = parseInstalledIdentity(adb('installed-identity-before-launch', ['shell', 'dumpsys', 'package', identity.packageId]));
        device.installedBeforeLaunch = before;
        if (!before) { device.status = 'review'; device.detail = 'Installation succeeded, but the installed version could not be read; launch was not attempted.'; }
        else if (before.versionName !== identity.versionName || before.versionCode !== identity.versionCode) { device.status = 'fail'; device.detail = 'The installed package version does not match the bound APK; launch was not attempted.'; }
        else {
          const launch = parseLaunchResult(adb('launch', ['shell', 'am', 'start', '-W', '-n', `${identity.packageId}/${launcher.name}`], 45000), identity, launcher);
          device.status = launch.status; device.detail = launch.detail;
          if (launch.status === 'pass') {
            const pids = parsePidResult(adb('target-process', ['shell', 'pidof', identity.packageId]));
            const after = parseInstalledIdentity(adb('installed-identity-after-launch', ['shell', 'dumpsys', 'package', identity.packageId]));
            device.installedAfterLaunch = after;
            if (after && (after.versionName !== identity.versionName || after.versionCode !== identity.versionCode)) { device.status = 'fail'; device.detail = 'The installed package version changed or differs after launch.'; }
            else if (!after || !pids?.length) { device.status = 'review'; device.detail = 'Launch reported success, but the matching installed version and active package process were not both confirmed. Custom Android process names require a separate device test.'; }
            else { device.status = 'pass'; device.pids = pids; device.activity = launch.activity; device.detail = 'The exact APK was installed with adb install -r; its package/version were verified before and after launch; am start -W returned Status: ok for the selected exported launcher and the target package process existed. Scope is installation and entry-activity launch only.'; }
          }
        }
      }

    }
  }
  device.reasonCode=device.status==='pass'?'CRITERIA_MET':device.status==='fail'?'OBSERVED_FAILURE':device.executed?'EVIDENCE_SCOPE_INCOMPLETE':device.reasonCode;
  emit('APK-005',device,device.executed);observations.push(device);
  const requested = observations.filter(o => o.id !== 'APK-005' || args.installAndLaunch);
  const localExitCode = requested.every(o => o.status === 'pass') ? 0 : 1;
  const gate = requested.some(o => o.status === 'fail') ? 'blocked' : 'pending';
  return {evidenceChecks, commands, observations, environment, gate, localExitCode};
}

function writeJson(filename, data) {
  fs.mkdirSync(path.dirname(filename), {recursive: true});
  const temporary = `${filename}.tmp-${process.pid}`;
  fs.writeFileSync(temporary, JSON.stringify(data, null, 2) + '\n', {mode: 0o600});
  fs.renameSync(temporary, filename);
}

export function main(argv = process.argv.slice(2)) {
  try {
    const args = parseArgs(argv);
    if (args.help) { process.stdout.write(HELP); return 0; }
    const profilePath = path.resolve(args.profile), apkPath = path.resolve(args.apk);
    const outputPath = path.resolve(args.out), executionPath = path.resolve(args.log || path.join(path.dirname(outputPath), 'execution.json'));
    const inputs = [apkPath, profilePath, ...(args.analysis ? [path.resolve(args.analysis)] : [])];
    if (outputPath === executionPath || inputs.includes(outputPath) || inputs.includes(executionPath)) throw new Error('Output paths must differ from each other and every input.');
    const profile = readJson(profilePath, 20 * 1024 * 1024);
    const analysis = args.analysis ? readJson(path.resolve(args.analysis), 20 * 1024 * 1024) : profile.artifactAnalysis;
    if (!analysis) throw new Error('Provide --analysis or a bound profile.artifactAnalysis.');
    const actual = hashApk(apkPath);
    const identity = validateIdentity(profile, analysis, actual, !!args.installAndLaunch);
    const launcher = args.installAndLaunch ? selectLauncher(analysis, args.activity) : null;
    const startedAt = new Date().toISOString();
    const run = runChecks({args, identity, launcher, executionPath});
    // Re-hash after tool execution so replacement during the run cannot produce current evidence.
    const after = hashApk(apkPath);
    if (after.sha256 !== actual.sha256 || after.size !== actual.size) throw new Error('APK changed during verification; no evidence is accepted. Run again with an immutable artifact.');
    const completedAt = new Date().toISOString();
    const evidence = {schemaVersion: 1, appId: identity.appId, version: identity.version, build: identity.build, artifactSha256: identity.artifactSha256, checks: run.evidenceChecks};
    const execution = {schemaVersion: 1, runner: 'releasegate-android-check', runnerVersion: VERSION, startedAt, completedAt, identity, environment: run.environment, gate: run.gate, localExitCode: run.localExitCode, scope: 'APK signature verification, ZIP alignment, and optional selected-device installation and entry-activity launch.', observations: run.observations, commands: run.commands, limitations: ['No full functional, payment, account, permission, media-policy, store-console or long-running crash test.', 'A verified certificate is not proof of ownership or that it matches the expected release signing key.', 'ZIP alignment is only one prerequisite: ELF alignment, all native dependencies, packaging and 16 KB device tests remain separate.', 'No APK was uploaded by this runner. No other device was targeted. No app data was cleared.'], nextSteps: ['Resolve review/fail observations using their command logs.', 'Import evidence into the matching APK-bound ReleaseGate profile.', 'Run the app-specific functional and policy TCs on the same build; overall store readiness remains pending.']};
    writeJson(executionPath, execution); writeJson(outputPath, evidence);
    process.stdout.write(JSON.stringify({evidence: outputPath, execution: executionPath, artifactSha256: actual.sha256, checksExported: evidence.checks.length, gate: run.gate, localExitCode: run.localExitCode, scope: execution.scope}) + '\n');
    return run.localExitCode;
  } catch (error) {
    process.stderr.write(`Android verification input/error: ${error.message}\n`);
    return 2;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main();
