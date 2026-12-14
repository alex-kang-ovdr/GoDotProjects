// Local-only adapters. Never imported by the hosted Worker bundle.
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { analyzeArtifact, ARTIFACT_LIMITS, ANALYZER_VERSION } from './artifact-analyzer.mjs';

export const LOCAL_JSON_BYTES = 8 * 1024 * 1024;

function filename(value) {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0')) throw new Error('A non-empty local file path is required.');
  return path.resolve(value);
}

/** Read only regular files, including a growth bound while reading an open file. */
export async function readRegularFile(file, { maxBytes = LOCAL_JSON_BYTES } = {}) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new Error('Invalid file byte limit.');
  const resolved = filename(file);
  const handle = await fs.open(resolved, constants.O_RDONLY | (constants.O_NONBLOCK || 0) | (constants.O_NOFOLLOW || 0));
  try {
    const before = await handle.stat();
    if (!before.isFile()) throw new Error('Input must be a regular file.');
    if (before.size > maxBytes) throw new Error(`Input exceeds ${maxBytes} bytes.`);
    const chunks = [];
    let total = 0;
    while (true) {
      const chunk = Buffer.allocUnsafe(Math.min(1024 * 1024, maxBytes - total + 1));
      const { bytesRead } = await handle.read(chunk, 0, chunk.length, null);
      if (!bytesRead) break;
      total += bytesRead;
      if (total > maxBytes) throw new Error(`Input exceeds ${maxBytes} bytes.`);
      chunks.push(chunk.subarray(0, bytesRead));
    }
    const after = await handle.stat();
    if (after.size !== before.size || after.mtimeMs !== before.mtimeMs || total !== before.size) throw new Error('Input changed while being read; retry with an immutable release file.');
    return Buffer.concat(chunks, total);
  } finally { await handle.close(); }
}

export async function readJsonFile(file, maxBytes = LOCAL_JSON_BYTES) {
  const bytes = await readRegularFile(file, { maxBytes });
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { throw new Error(`Invalid JSON: ${path.basename(file)}`); }
}

export async function resolveContainedFile(root, file, maxBytes = ARTIFACT_LIMITS.inputBytes) {
  const base = await fs.realpath(filename(root));
  if (!(await fs.stat(base)).isDirectory()) throw new Error('--root must name an existing directory.');
  if (typeof file !== 'string' || !file.trim() || file.includes('\0')) throw new Error('A file path inside the configured root is required.');
  const actual = await fs.realpath(path.isAbsolute(file) ? file : path.resolve(base, file));
  const relative = path.relative(base, actual);
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) throw new Error('File is outside the configured root.');
  const info = await fs.stat(actual);
  if (!info.isFile()) throw new Error('Input must be a regular file.');
  if (info.size > maxBytes) throw new Error(`Input exceeds ${maxBytes} bytes.`);
  return actual;
}

export async function analyzeLocalArtifact(file, kind = 'auto', { root } = {}) {
  if (!['auto', 'apk', 'javascript', 'forge'].includes(kind)) throw new Error('Artifact kind must be auto, apk, javascript or forge.');
  const actual = root ? await resolveContainedFile(root, file) : await fs.realpath(filename(file));
  const bytes = await readRegularFile(actual, { maxBytes: ARTIFACT_LIMITS.inputBytes });
  if (root && await resolveContainedFile(root, file) !== actual) throw new Error('Input location changed while reading.');
  const report = await analyzeArtifact(bytes, { filename: path.basename(actual), kind });
  report.execution = {
    tool: 'releasegate-local-artifact', toolVersion: ANALYZER_VERSION,
    node: process.version, platform: process.platform,
    input: actual, sourceExecuted: false, deviceTested: false,
    scope: 'bounded-static-artifact-bytes'
  };
  return report;
}

async function optionalStat(file) {
  try { return await fs.lstat(file); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

// Resolve an output's existing parent even before its new subdirectories exist.
async function physicalPath(file) {
  const resolved = filename(file), tail = [];
  let current = resolved;
  while (true) {
    const info = await optionalStat(current);
    if (info) return path.join(await fs.realpath(current), ...tail);
    const parent = path.dirname(current);
    if (parent === current) throw new Error('Cannot resolve output parent.');
    tail.unshift(path.basename(current));
    current = parent;
  }
}

/** Preflight every output before writing, then use exclusive temporary files + rename. */
export async function writeOutputs(entries, inputPaths = []) {
  if (!Array.isArray(entries)) throw new Error('Output entries must be an array.');
  const inputs = [];
  for (const input of inputPaths) {
    if (!input || input === '-') continue;
    const absolute = filename(input), real = await fs.realpath(absolute), stat = await fs.stat(real);
    inputs.push({ absolute, real, stat });
  }
  const targets = [];
  for (const entry of entries) {
    if (!entry || typeof entry.text !== 'string') throw new Error('Output requires a path and text.');
    const absolute = filename(entry.path), stat = await optionalStat(absolute), real = await physicalPath(absolute);
    if (stat && (!stat.isFile() || stat.isSymbolicLink())) throw new Error('Output must be a regular file, not a symlink or directory.');
    if (inputs.some(i => i.absolute === absolute || i.real === real || (stat && i.stat.dev === stat.dev && i.stat.ino === stat.ino))) throw new Error('Output must not overwrite an input file, including aliases.');
    if (targets.some(t => t.absolute === absolute || t.real === real || (stat && t.stat && t.stat.dev === stat.dev && t.stat.ino === stat.ino))) throw new Error('Output paths must be distinct, including aliases.');
    targets.push({ ...entry, absolute, real, stat });
  }
  // Do not replace a parent input path with a directory, or nest outputs in output files.
  for (const t of targets) for (const other of targets) if (t !== other && t.real.startsWith(other.real + path.sep)) throw new Error('An output path cannot be the parent of another output.');
  for (const target of targets) {
    await fs.mkdir(path.dirname(target.absolute), { recursive: true });
    if (await physicalPath(target.absolute) !== target.real) throw new Error('Output location changed while preparing the report.');
    const temporary = path.join(path.dirname(target.absolute), `.releasegate-${randomUUID()}.tmp`);
    try {
      await fs.writeFile(temporary, target.text, { flag: 'wx', mode: 0o600 });
      const now = await optionalStat(target.absolute);
      if (now && (!now.isFile() || now.isSymbolicLink())) throw new Error('Output changed to a non-regular file.');
      if (await physicalPath(target.absolute) !== target.real) throw new Error('Output location changed while writing.');
      await fs.rename(temporary, target.absolute);
    } finally { await fs.rm(temporary, { force: true }); }
  }
  return targets.map(t => t.absolute);
}
