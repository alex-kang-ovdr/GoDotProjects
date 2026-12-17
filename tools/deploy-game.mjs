#!/usr/bin/env node
/**
 * PlayHub Game-Only Live Deploy CLI
 *
 * Packages a single game from games/<id>/ (Web/ + game.manifest.json) into a deterministic ZIP
 * and deploys it to PlayHub's live Game Deploy API without rebuilding or redeploying Hub.
 *
 * Usage:
 *   node tools/deploy-game.mjs --id tongki-arcade-court --target https://playhub-hub-88778617121.us-west1.run.app
 *   node tools/deploy-game.mjs --id tongki-arcade-court --target http://127.0.0.1:18130 --secret <hmacSecret>
 *   node tools/deploy-game.mjs --id tongki-arcade-court --target <url> --stage-only
 *   node tools/deploy-game.mjs --id tongki-arcade-court --target <url> --activate <releaseId>
 *   node tools/deploy-game.mjs --id tongki-arcade-court --target <url> --rollback <releaseId|baked>
 *   node tools/deploy-game.mjs --target <url> --list
 */
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const GAMES_ROOT = path.join(REPO_ROOT, 'games');
const SKIP_EXTS = new Set(['.zip', '.md']);

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Pure Node deterministic ZIP builder (Deflate level 6, zero external dependencies).
 * Produces archives accepted by hub/server/artifact-storage.mjs strict ZIP validator.
 */
export function buildZipBuffer(fileEntries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const { name, data } of fileEntries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const raw = Buffer.isBuffer(data) ? data : Buffer.from(data);
    const compressed = zlib.deflateRawSync(raw, { level: 6 });
    const useDeflate = compressed.length < raw.length;
    const body = useDeflate ? compressed : raw;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBuf, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuf);

    offset += local.length + nameBuf.length + body.length;
  }
  const centralSize = centralParts.reduce((s, b) => s + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(fileEntries.length, 8);
  eocd.writeUInt16LE(fileEntries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

export function collectGameBundle(gameDir) {
  const manifestPath = path.join(gameDir, 'game.manifest.json');
  const webDir = path.join(gameDir, 'Web');
  if (!fs.existsSync(manifestPath)) throw new Error(`Missing game.manifest.json in ${gameDir}`);
  if (!fs.existsSync(webDir)) throw new Error(`Missing Web/ directory in ${gameDir}`);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, ''));
  const entries = [{ name: 'game.manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2) + '\n', 'utf8') }];

  function walk(dir, relBase = '') {
    for (const item of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (item.name.startsWith('.') || item.name === 'node_modules' || item.name === 'game.manifest.json') continue;
      if (item.isSymbolicLink()) continue;
      const full = path.join(dir, item.name);
      const rel = relBase ? `${relBase}/${item.name}` : item.name;
      if (item.isDirectory()) walk(full, rel);
      else if (item.isFile()) {
        if (SKIP_EXTS.has(path.extname(item.name).toLowerCase())) continue;
        entries.push({ name: rel, data: fs.readFileSync(full) });
      }
    }
  }
  walk(webDir);
  const zip = buildZipBuffer(entries);
  const sha256 = crypto.createHash('sha256').update(zip).digest('hex');
  return { manifest, entriesCount: entries.length, zip, sha256 };
}

export function buildAuthHeaders({ method, pathname, bodyBuf, secret = '', oidcToken = '', actor = 'cli:deploy-game' }) {
  const headers = {};
  if (secret) {
    const ts = String(Date.now());
    const bodyHash = crypto.createHash('sha256').update(bodyBuf).digest('hex');
    const canonical = `${ts}.${method}.${pathname}.${bodyHash}`;
    headers['X-PlayHub-Deploy-Timestamp'] = ts;
    headers['X-PlayHub-Deploy-Signature'] = crypto.createHmac('sha256', secret).update(canonical).digest('hex');
    headers['X-PlayHub-Deploy-Actor'] = actor;
  } else if (oidcToken) {
    headers.Authorization = `Bearer ${oidcToken}`;
  } else {
    throw new Error('Authentication required: provide --secret (or PLAYHUB_GAME_DEPLOY_SECRET) or --oidc-token (or PLAYHUB_GAME_DEPLOY_OIDC_TOKEN)');
  }
  return headers;
}

export function buildReleaseIdempotencyKey(gameId, sha256, uploadId) {
  return `cli-${gameId}-${sha256.slice(0, 16)}-${uploadId}`;
}

async function apiJson({ target, method, pathname, body = undefined, secret = '', oidcToken = '', idempotencyKey = '' }) {
  const bodyBuf = body === undefined ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body), 'utf8');
  const headers = {
    ...buildAuthHeaders({ method, pathname, bodyBuf, secret, oidcToken }),
    ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {})
  };
  const res = await fetch(`${target.replace(/\/+$/, '')}${pathname}`, {
    method,
    headers,
    body: body === undefined ? undefined : bodyBuf
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status} ${method} ${pathname}: ${JSON.stringify(data)}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

// Cloud Run may reject a large proxy PUT before the Hub can read it.
// Only resume a Hub-issued Dev session, never overwrite an existing object.
export async function uploadDevStaging({target, id, upload, bundle}, request = fetch, getToken = async () => {
  const win = process.platform === 'win32';
  const result = await promisify(execFile)(win ? 'powershell.exe' : 'gcloud',
    win ? ['-NoProfile','-NonInteractive','-Command','gcloud.cmd auth print-access-token; exit $LASTEXITCODE'] : ['auth','print-access-token'],
    { windowsHide:true, timeout:30000 });
  return result.stdout.trim();
}) {
  if (target !== 'https://playhub-hub-88778617121.us-west1.run.app' ||
      !/^[a-z][a-z0-9-]*$/.test(id) || id !== upload.gameId ||
      !/^upl_[a-f0-9]{16,40}$/.test(upload.uploadId)) throw Error('Invalid Dev staging session');
  const key = 'live-games/staging/' + id + '/' + upload.uploadId;
  const api = 'storage.googleapis.com/storage/v1/b/playhub-dev-deploy-2611/o';
  const headers = {Authorization:'Bearer ' + await getToken()};
  const meta = await request('https://' + api + '/' + encodeURIComponent(key + '.meta.json') + '?alt=media', {headers});
  if (!meta.ok) throw Error('Dev staging metadata HTTP ' + meta.status);
  const session = await meta.json();
  if (session.gameId !== id || session.uploadId !== upload.uploadId || session.expectedSha256 !== bundle.sha256 ||
      !(session.expiresAtMs > Date.now()) || !(session.maxBytes >= bundle.zip.length)) throw Error('Dev staging session mismatch');
  const url = new URL('https://' + api.replace('.com/storage/', '.com/upload/storage/'));
  url.search = new URLSearchParams({uploadType:'media',name:key + '.zip',ifGenerationMatch:'0'});
  const result = await request(url, {method:'POST',headers:{...headers,'Content-Type':'application/zip'},body:bundle.zip});
  if (!result.ok) throw Error('Dev staging upload HTTP ' + result.status);
}

function parseArgs(argv) {
  const opts = {
    id: '',
    target: process.env.PLAYHUB_DEPLOY_TARGET || 'https://playhub-hub-88778617121.us-west1.run.app',
    secret: process.env.PLAYHUB_GAME_DEPLOY_SECRET || '',
    oidcToken: process.env.PLAYHUB_GAME_DEPLOY_OIDC_TOKEN || '',
    stageOnly: false,
    activate: '',
    rollback: '',
    list: false,
    notes: '',
    priority: null,
    gameDir: ''
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--id') opts.id = argv[++i] || '';
    else if (a === '--target') opts.target = argv[++i] || opts.target;
    else if (a === '--secret') opts.secret = argv[++i] || '';
    else if (a === '--oidc-token') opts.oidcToken = argv[++i] || '';
    else if (a === '--stage-only') opts.stageOnly = true;
    else if (a === '--activate') opts.activate = argv[++i] || '';
    else if (a === '--rollback') opts.rollback = argv[++i] || '';
    else if (a === '--list') opts.list = true;
    else if (a === '--notes') opts.notes = argv[++i] || '';
    else if (a === '--priority') opts.priority = Number(argv[++i]);
    else if (a === '--game-dir') opts.gameDir = argv[++i] || '';
    else if (a === '--help' || a === '-h') {
      console.log('Usage: node tools/deploy-game.mjs --id <gameId> --target <url> [--secret <hmac> | --oidc-token <jwt>] [--stage-only | --activate <relId> | --rollback <relId|baked> | --list]');
      process.exit(0);
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const target = opts.target.replace(/\/+$/, '');

  if (opts.list) {
    const data = await apiJson({ target, method: 'GET', pathname: '/api/deploy/games', secret: opts.secret, oidcToken: opts.oidcToken });
    console.log(JSON.stringify(data, null, 2));
    return;
  }
  if (!opts.id) throw new Error('--id <gameId> is required');

  if (opts.activate) {
    const res = await apiJson({
      target,
      method: 'POST',
      pathname: `/api/deploy/games/${encodeURIComponent(opts.id)}/activate`,
      body: { releaseId: opts.activate, notes: opts.notes },
      secret: opts.secret,
      oidcToken: opts.oidcToken
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (opts.rollback) {
    const res = await apiJson({
      target,
      method: 'POST',
      pathname: `/api/deploy/games/${encodeURIComponent(opts.id)}/rollback`,
      body: { targetReleaseId: opts.rollback, reason: opts.notes },
      secret: opts.secret,
      oidcToken: opts.oidcToken
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  const gameDir = opts.gameDir ? path.resolve(opts.gameDir) : path.join(GAMES_ROOT, opts.id);
  const bundle = collectGameBundle(gameDir);
  console.error(`[deploy-game] Packed ${opts.id}: ${bundle.entriesCount} files, ${bundle.zip.length} bytes, sha256=${bundle.sha256.slice(0, 12)}...`);

  const upload = await apiJson({
    target,
    method: 'POST',
    pathname: `/api/deploy/games/${encodeURIComponent(opts.id)}/uploads`,
    body: { contentLength: bundle.zip.length, sha256: bundle.sha256, version: bundle.manifest.version },
    secret: opts.secret,
    oidcToken: opts.oidcToken
  });

  const putUrl = upload.uploadUrl.startsWith('/') ? `${target}${upload.uploadUrl}` : upload.uploadUrl;
  const putRes = await fetch(putUrl, {
    method: upload.method || 'PUT',
    headers: upload.requiredHeaders || { 'Content-Type': 'application/zip' },
    body: bundle.zip
  });
  if (putRes.status === 413 && target === 'https://playhub-hub-88778617121.us-west1.run.app' &&
      new URL(putUrl).pathname === '/api/deploy/games/_staging/' + upload.uploadId) {
    await uploadDevStaging({target,id:opts.id,upload,bundle});
  } else if (!putRes.ok) {
    throw new Error(`Staging PUT failed (${putRes.status}): ${await putRes.text()}`);
  }

  const release = await apiJson({
    target,
    method: 'POST',
    pathname: `/api/deploy/games/${encodeURIComponent(opts.id)}/releases`,
    body: {
      uploadId: upload.uploadId,
      expectedSha256: bundle.sha256,
      channel: opts.stageOnly ? 'stage' : 'live',
      ...(Number.isSafeInteger(opts.priority) ? { priority: opts.priority } : {}),
      notes: opts.notes
    },
    secret: opts.secret,
    oidcToken: opts.oidcToken,
    idempotencyKey: buildReleaseIdempotencyKey(opts.id, bundle.sha256, upload.uploadId)
  });
  console.log(JSON.stringify(release, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(err => {
    console.error('[deploy-game] FAILED:', err.message);
    process.exitCode = 1;
  });
}
