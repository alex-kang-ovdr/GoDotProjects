#!/usr/bin/env node
import { readFile, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { analyzeArtifact, ARTIFACT_LIMITS, ANALYZER_VERSION } from './artifact-analyzer.mjs';

const HELP = `ReleaseGate artifact analyzer ${ANALYZER_VERSION}

Usage:
  node artifact-runner.mjs --input FILE --kind auto|javascript|forge|apk --out REPORT.json

Options:
  --input, --artifact FILE  APK, ZIP, or a supported loose source file
  --kind TYPE               auto (default), javascript, forge, apk
  --out FILE                Write JSON report; omit to print to stdout
  --help                    Show this help

The analyzer reads local bytes without executing uploaded code or using a device.
APK binary/text manifests, bounded JS/Godot/Lua text, and ELF LOAD headers are
inspected. DEX/PCK/WASM behavior, cryptographic signatures and actual runtime
remain unverified. Limits: 128 MiB input, 64 MiB inspected expansion.

Exit codes:
  0  Static inspection completed without an observed static failure.
     The release gate is still pending runtime/evidence; this is NOT store approval.
  1  A narrowly scoped static failure was observed.
  2  Invalid input, unsupported archive, or a tool/usage error.
`;

async function main() {
  const args = process.argv.slice(2), config = { kind: 'auto' };
  if (args.includes('--help') || args.includes('-h')) { process.stdout.write(HELP); return; }
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (!['--input', '--artifact', '--kind', '--out'].includes(flag) || !args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`Invalid option: ${flag}. Use --help.`);
    const key = flag === '--artifact' ? 'input' : flag.slice(2);
    if (Object.hasOwn(config, key) && key !== 'kind') throw new Error(`Duplicate option: ${flag}.`);
    config[key] = args[++i];
  }
  if (!config.input) throw new Error('--input is required. Use --help.');
  if (!['auto', 'javascript', 'forge', 'apk'].includes(config.kind)) throw new Error('Unsupported --kind.');
  const inputPath = path.resolve(config.input);
  if (config.out && path.resolve(config.out) === inputPath) throw new Error('Output must not overwrite the input artifact.');
  const info = await stat(inputPath);
  if (!info.isFile()) throw new Error('Input must be a regular file. ZIP the source tree for artifact analysis.');
  if (info.size > ARTIFACT_LIMITS.inputBytes) throw new Error('Input exceeds the 128 MiB analyzer limit.');
  const report = await analyzeArtifact(await readFile(inputPath), { filename: path.basename(inputPath), kind: config.kind });
  report.execution = { command: ['node', 'artifact-runner.mjs', ...args], node: process.version, platform: process.platform, toolVersion: ANALYZER_VERSION, sourceExecuted: false, deviceTested: false };
  const output = JSON.stringify(report, null, 2) + '\n';
  if (config.out) {
    await writeFile(path.resolve(config.out), output, { mode: 0o600 });
    process.stdout.write(JSON.stringify({ file: path.basename(config.input), sha256: report.file.sha256, kind: report.kind, summary: report.summary, output: path.resolve(config.out), runtimeTested: false }, null, 2) + '\n');
  } else process.stdout.write(output);
  process.exitCode = report.metadata.inputError ? 2 : report.summary.fail ? 1 : 0;
}
main().catch(error => { process.stderr.write(`Artifact analyzer: ${error.message}\n`); process.exitCode = 2; });
