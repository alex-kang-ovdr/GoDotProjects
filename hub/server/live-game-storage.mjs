// LiveGameStoragePort: persistent immutable bundle + catalog overlay storage
// for Game-Only Live Deploy API. Supports 'local-fs' (dev/CI/portable) and 'gcs' (Cloud Run).
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  MAX_ZIP_BYTES,
  mimeTypeForAsset,
  validateAndExtractDeploymentZipFile
} from './artifact-storage.mjs';

const GAME_ID_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const RELEASE_ID_RE = /^rel_[a-z0-9_-]{6,48}$/;
const UPLOAD_ID_RE = /^upl_[a-f0-9]{16,40}$/;
const ALLOWED_EXT_RE = /\.(html|js|mjs|css|json|wasm|pck|bin|png|jpg|jpeg|webp|gif|svg|ico|ogg|wav|mp3|mp4|webm|ttf|woff|woff2|glb|gltf|txt)$/i;

export function assertGameId(gameId) {
  if (typeof gameId !== 'string' || gameId.length > 64 || !GAME_ID_RE.test(gameId)) {
    throw Object.assign(new Error('INVALID_GAME_ID'), { code: 'INVALID_GAME_ID', status: 400 });
  }
  return gameId;
}

export function assertReleaseId(releaseId) {
  if (typeof releaseId !== 'string' || !RELEASE_ID_RE.test(releaseId)) {
    throw Object.assign(new Error('INVALID_RELEASE_ID'), { code: 'INVALID_RELEASE_ID', status: 400 });
  }
  return releaseId;
}

export function assertUploadId(uploadId) {
  if (typeof uploadId !== 'string' || !UPLOAD_ID_RE.test(uploadId)) {
    throw Object.assign(new Error('INVALID_UPLOAD_ID'), { code: 'INVALID_UPLOAD_ID', status: 400 });
  }
  return uploadId;
}

export function normalizeAssetRelativePath(rawAssetPath = 'index.html') {
  const cleaned = String(rawAssetPath || 'index.html').replace(/^\/+/, '') || 'index.html';
  if (cleaned.length > 240 || /[\\:\x00-\x1f\x7f%?#]/.test(cleaned)) return null;
  const parts = cleaned.split('/');
  if (parts.some(p => !p || p === '.' || p === '..' || p.startsWith('.'))) return null;
  if (!ALLOWED_EXT_RE.test(cleaned)) return null;
  return cleaned;
}

export function emptyOverlay() {
  return {
    schemaVersion: 1,
    casVersion: 0,
    updatedAt: null,
    games: {}
  };
}

function walkFiles(baseDir, current = '', out = []) {
  const fullDir = current ? path.join(baseDir, current) : baseDir;
  for (const entry of fs.readdirSync(fullDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = current ? `${current}/${entry.name}` : entry.name;
    const full = path.join(baseDir, rel);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) walkFiles(baseDir, rel, out);
    else if (entry.isFile()) out.push({ rel, full });
  }
  return out;
}

function createLocalLiveGameStorage({ dataDir, publicBasePrefix = '/live-games', stagingSignSecret }) {
  const baseRoot = path.resolve(dataDir, 'live-games-store');
  const stagingRoot = path.join(baseRoot, 'staging');
  const releasesRoot = path.join(baseRoot, 'live-games');
  const catalogRoot = path.join(baseRoot, 'live-catalog');
  const historyRoot = path.join(catalogRoot, 'history');
  const idemRoot = path.join(catalogRoot, 'idempotency');
  const overlayPath = path.join(catalogRoot, 'overlay.json');
  const prefix = String(publicBasePrefix || '/live-games').replace(/\/+$/, '');
  const signKey = String(stagingSignSecret || crypto.randomBytes(32).toString('hex'));

  for (const dir of [stagingRoot, releasesRoot, catalogRoot, historyRoot, idemRoot]) {
    fs.mkdirSync(dir, { recursive: true });
  }

  function signStagingToken(uploadId, gameId, expiresAtMs, maxBytes) {
    return crypto.createHmac('sha256', signKey)
      .update(`staging:${uploadId}:${gameId}:${expiresAtMs}:${maxBytes}`)
      .digest('hex');
  }

  function verifyStagingToken({ uploadId, gameId, expiresAtMs, maxBytes, token, nowMs = Date.now() }) {
    if (!token || !Number.isFinite(expiresAtMs) || expiresAtMs < nowMs) return false;
    const expected = signStagingToken(uploadId, gameId, expiresAtMs, maxBytes);
    const a = Buffer.from(String(token));
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  async function createUploadSession({ gameId, uploadId, contentLength, sha256, publicOrigin = '', ttlSec = 600, nowMs = Date.now() }) {
    assertGameId(gameId);
    assertUploadId(uploadId);
    const maxBytes = Math.min(MAX_ZIP_BYTES, Math.max(22, Number(contentLength) || MAX_ZIP_BYTES));
    const expiresAtMs = nowMs + ttlSec * 1000;
    const token = signStagingToken(uploadId, gameId, expiresAtMs, maxBytes);
    const metaPath = path.join(stagingRoot, `${uploadId}.meta.json`);
    fs.writeFileSync(metaPath, JSON.stringify({
      uploadId,
      gameId,
      expectedSha256: sha256 ? String(sha256).toLowerCase() : null,
      maxBytes,
      expiresAtMs,
      createdAt: new Date(nowMs).toISOString()
    }, null, 2));
    const relUrl = `/api/deploy/games/_staging/${uploadId}?gameId=${encodeURIComponent(gameId)}&exp=${expiresAtMs}&max=${maxBytes}&sig=${token}`;
    const origin = String(publicOrigin || '').replace(/\/+$/, '');
    return {
      uploadId,
      gameId,
      method: 'PUT',
      uploadUrl: origin ? `${origin}${relUrl}` : relUrl,
      requiredHeaders: { 'Content-Type': 'application/zip' },
      expiresAt: new Date(expiresAtMs).toISOString()
    };
  }

  async function writeStagingStream({ uploadId, gameId, expiresAtMs, maxBytes, token, stream, nowMs = Date.now() }) {
    assertGameId(gameId);
    assertUploadId(uploadId);
    if (!verifyStagingToken({ uploadId, gameId, expiresAtMs, maxBytes, token, nowMs })) {
      throw Object.assign(new Error('INVALID_STAGING_TOKEN'), { code: 'INVALID_STAGING_TOKEN', status: 403 });
    }
    const metaPath = path.join(stagingRoot, `${uploadId}.meta.json`);
    if (!fs.existsSync(metaPath)) {
      throw Object.assign(new Error('UPLOAD_NOT_FOUND'), { code: 'UPLOAD_NOT_FOUND', status: 404 });
    }
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (meta.gameId !== gameId) {
      throw Object.assign(new Error('UPLOAD_GAME_MISMATCH'), { code: 'UPLOAD_GAME_MISMATCH', status: 409 });
    }
    const limit = Math.min(MAX_ZIP_BYTES, Number(meta.maxBytes) || MAX_ZIP_BYTES);
    const tmpPath = path.join(stagingRoot, `.tmp-${uploadId}-${crypto.randomBytes(4).toString('hex')}.zip`);
    const destPath = path.join(stagingRoot, `${uploadId}.zip`);
    const ws = fs.createWriteStream(tmpPath);
    const hasher = crypto.createHash('sha256');
    let total = 0;
    try {
      for await (const chunk of stream) {
        total += chunk.length;
        if (total > limit) {
          throw Object.assign(new Error('UPLOAD_TOO_LARGE'), { code: 'UPLOAD_TOO_LARGE', status: 413 });
        }
        hasher.update(chunk);
        if (!ws.write(chunk)) {
          await new Promise(resolve => ws.once('drain', resolve));
        }
      }
      await new Promise((resolve, reject) => {
        ws.on('finish', resolve);
        ws.on('error', reject);
        ws.end();
      });
      const sha256 = hasher.digest('hex');
      if (meta.expectedSha256 && meta.expectedSha256 !== sha256) {
        throw Object.assign(new Error('ARTIFACT_SHA256_MISMATCH'), { code: 'ARTIFACT_SHA256_MISMATCH', status: 409 });
      }
      fs.renameSync(tmpPath, destPath);
      return { uploadId, gameId, bytes: total, sha256 };
    } catch (err) {
      try { ws.destroy(); } catch {}
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
      throw err;
    }
  }

  async function downloadStagingZipToTemp({ gameId, uploadId }) {
    assertGameId(gameId);
    assertUploadId(uploadId);
    const zipPath = path.join(stagingRoot, `${uploadId}.zip`);
    const metaPath = path.join(stagingRoot, `${uploadId}.meta.json`);
    if (!fs.existsSync(zipPath)) {
      throw Object.assign(new Error('STAGING_ARTIFACT_NOT_FOUND'), { code: 'STAGING_ARTIFACT_NOT_FOUND', status: 404 });
    }
    if (fs.existsSync(metaPath)) {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      if (meta.gameId !== gameId) {
        throw Object.assign(new Error('UPLOAD_GAME_MISMATCH'), { code: 'UPLOAD_GAME_MISMATCH', status: 409 });
      }
    }
    return { zipPath, cleanup: () => {} };
  }

  async function deleteStagingZip({ uploadId }) {
    try { fs.rmSync(path.join(stagingRoot, `${uploadId}.zip`), { force: true }); } catch {}
    try { fs.rmSync(path.join(stagingRoot, `${uploadId}.meta.json`), { force: true }); } catch {}
  }

  async function publishExtractedDir({ gameId, releaseId, sourceDir, sha256, meta = {} }) {
    assertGameId(gameId);
    assertReleaseId(releaseId);
    const gameDir = path.join(releasesRoot, gameId);
    fs.mkdirSync(gameDir, { recursive: true });
    const targetDir = path.join(gameDir, releaseId);
    const metaPath = path.join(gameDir, `${releaseId}.meta.json`);
    const artifactBaseUrl = `${prefix}/${gameId}/${releaseId}/`;
    if (fs.existsSync(targetDir)) {
      if (fs.existsSync(metaPath)) {
        const existing = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
        if (existing.sha256 === sha256) {
          return { artifactBaseUrl, reused: true };
        }
      }
      throw Object.assign(new Error('RELEASE_IMMUTABLE_CONFLICT'), { code: 'RELEASE_IMMUTABLE_CONFLICT', status: 409 });
    }
    const tmpDir = path.join(gameDir, `.tmp-${releaseId}-${crypto.randomBytes(4).toString('hex')}`);
    fs.cpSync(sourceDir, tmpDir, { recursive: true });
    fs.renameSync(tmpDir, targetDir);
    fs.writeFileSync(metaPath, JSON.stringify({
      gameId,
      releaseId,
      sha256,
      ...meta,
      storedAt: new Date().toISOString()
    }, null, 2));
    return { artifactBaseUrl, reused: false };
  }

  async function hasRelease(gameId, releaseId) {
    try {
      assertGameId(gameId);
      assertReleaseId(releaseId);
      return fs.existsSync(path.join(releasesRoot, gameId, releaseId, 'index.html'));
    } catch {
      return false;
    }
  }

  async function openAsset(gameId, releaseId, rawAssetPath = 'index.html') {
    assertGameId(gameId);
    assertReleaseId(releaseId);
    const cleaned = normalizeAssetRelativePath(rawAssetPath);
    if (!cleaned) return null;
    const baseDir = path.join(releasesRoot, gameId, releaseId);
    if (!fs.existsSync(baseDir)) return null;
    const candidate = path.resolve(baseDir, cleaned);
    const resolvedBase = path.resolve(baseDir) + path.sep;
    if (!candidate.startsWith(resolvedBase)) return null;
    try {
      const stat = fs.lstatSync(candidate);
      if (stat.isSymbolicLink() || !stat.isFile()) return null;
      return {
        relativePath: cleaned,
        size: stat.size,
        contentType: mimeTypeForAsset(cleaned),
        etag: `W/"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}"`,
        createStream: () => fs.createReadStream(candidate)
      };
    } catch {
      return null;
    }
  }

  async function readOverlay() {
    if (!fs.existsSync(overlayPath)) {
      return { overlay: emptyOverlay(), generation: '0' };
    }
    const raw = fs.readFileSync(overlayPath, 'utf8');
    const overlay = JSON.parse(raw);
    return { overlay, generation: String(overlay.casVersion || 0) };
  }

  async function writeOverlay(nextOverlay, expectedGeneration) {
    const current = await readOverlay();
    if (expectedGeneration !== undefined && expectedGeneration !== null && String(expectedGeneration) !== String(current.generation)) {
      throw Object.assign(new Error('CAS_CONFLICT'), { code: 'CAS_CONFLICT', status: 409 });
    }
    const tmp = `${overlayPath}.tmp-${crypto.randomBytes(4).toString('hex')}`;
    fs.writeFileSync(tmp, JSON.stringify(nextOverlay, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, overlayPath);
    return { overlay: nextOverlay, generation: String(nextOverlay.casVersion || 0) };
  }

  async function appendHistory(gameId, entry) {
    assertGameId(gameId);
    const file = path.join(historyRoot, `${gameId}.json`);
    const list = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
    list.unshift(entry);
    const trimmed = list.slice(0, 50);
    const tmp = `${file}.tmp-${crypto.randomBytes(4).toString('hex')}`;
    fs.writeFileSync(tmp, JSON.stringify(trimmed, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, file);
  }

  async function listHistory(gameId) {
    assertGameId(gameId);
    const file = path.join(historyRoot, `${gameId}.json`);
    if (!fs.existsSync(file)) return [];
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }

  async function getIdempotency(key) {
    const hash = crypto.createHash('sha256').update(String(key)).digest('hex');
    const file = path.join(idemRoot, `${hash}.json`);
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }

  async function putIdempotency(key, record) {
    const hash = crypto.createHash('sha256').update(String(key)).digest('hex');
    const file = path.join(idemRoot, `${hash}.json`);
    fs.writeFileSync(file, JSON.stringify(record, null, 2));
  }

  return {
    mode: 'local-fs',
    publicBasePrefix: prefix,
    createUploadSession,
    writeStagingStream,
    downloadStagingZipToTemp,
    deleteStagingZip,
    publishExtractedDir,
    hasRelease,
    openAsset,
    readOverlay,
    writeOverlay,
    appendHistory,
    listHistory,
    getIdempotency,
    putIdempotency
  };
}

/**
 * Google Cloud Storage (GCS) JSON API v1 backend for Cloud Run stateless persistence.
 * Uses GCE Metadata Server (WIF/service account) or injected getAccessToken/fetchImpl.
 */
function createGcsLiveGameStorage({
  bucket,
  keyPrefix = 'playhub-live',
  publicBasePrefix = '/live-games',
  publicAssetBaseUrl = '',
  stagingSignSecret,
  fetchImpl = globalThis.fetch,
  getAccessToken = null,
  signGcsPutUrl = null
}) {
  if (!bucket || !/^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$/.test(bucket)) {
    throw new Error('gameDeploy.gcsBucket must be a valid GCS bucket name');
  }
  const normPrefix = String(keyPrefix || '').replace(/^\/+|\/+$/g, '');
  const objKey = rel => (normPrefix ? `${normPrefix}/${rel}` : rel);
  const pubPrefix = String(publicBasePrefix || '/live-games').replace(/\/+$/, '');
  const pubAssetBase = String(publicAssetBaseUrl || '').replace(/\/+$/, '');
  const signKey = String(stagingSignSecret || crypto.randomBytes(32).toString('hex'));

  let cachedToken = null;
  let cachedTokenExp = 0;

  async function accessToken() {
    if (typeof getAccessToken === 'function') return getAccessToken();
    const nowMs = Date.now();
    if (cachedToken && nowMs < cachedTokenExp - 60_000) return cachedToken;
    const res = await fetchImpl('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', {
      headers: { 'Metadata-Flavor': 'Google' }
    });
    if (!res.ok) {
      throw Object.assign(new Error(`GCS_METADATA_TOKEN_FAILED (${res.status})`), { code: 'GCS_AUTH_FAILED', status: 503 });
    }
    const data = await res.json();
    cachedToken = data.access_token;
    cachedTokenExp = nowMs + (Number(data.expires_in) || 300) * 1000;
    return cachedToken;
  }

  async function gcsRequest(url, options = {}) {
    const token = await accessToken();
    const headers = { ...(options.headers || {}), Authorization: `Bearer ${token}` };
    return fetchImpl(url, { ...options, headers });
  }

  function signStagingToken(uploadId, gameId, expiresAtMs, maxBytes) {
    return crypto.createHmac('sha256', signKey)
      .update(`gcs-staging:${uploadId}:${gameId}:${expiresAtMs}:${maxBytes}`)
      .digest('hex');
  }

  function verifyStagingToken({ uploadId, gameId, expiresAtMs, maxBytes, token, nowMs = Date.now() }) {
    if (!token || !Number.isFinite(expiresAtMs) || expiresAtMs < nowMs) return false;
    const expected = signStagingToken(uploadId, gameId, expiresAtMs, maxBytes);
    const a = Buffer.from(String(token));
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  async function uploadObject(objectName, body, contentType, { ifGenerationMatch = null, cacheControl = null } = {}) {
    const params = new URLSearchParams({ uploadType: 'media', name: objectName });
    if (ifGenerationMatch !== null && ifGenerationMatch !== undefined) {
      params.set('ifGenerationMatch', String(ifGenerationMatch));
    }
    const url = `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(bucket)}/o?${params}`;
    const headers = { 'Content-Type': contentType || 'application/octet-stream' };
    if (cacheControl) headers['Cache-Control'] = cacheControl;
    const res = await gcsRequest(url, { method: 'POST', headers, body });
    if (res.status === 412) {
      throw Object.assign(new Error('CAS_CONFLICT'), { code: 'CAS_CONFLICT', status: 409 });
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw Object.assign(new Error(`GCS_UPLOAD_FAILED (${res.status}): ${text.slice(0, 200)}`), { code: 'GCS_UPLOAD_FAILED', status: 502 });
    }
    return res.json();
  }

  async function readJsonObject(objectName) {
    const metaUrl = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(objectName)}`;
    const metaRes = await gcsRequest(metaUrl, { method: 'GET' });
    if (metaRes.status === 404) return null;
    if (!metaRes.ok) {
      throw Object.assign(new Error(`GCS_META_FAILED (${metaRes.status})`), { code: 'GCS_READ_FAILED', status: 502 });
    }
    const meta = await metaRes.json();
    const mediaRes = await gcsRequest(`${metaUrl}?alt=media`, { method: 'GET' });
    if (mediaRes.status === 404) return null;
    if (!mediaRes.ok) {
      throw Object.assign(new Error(`GCS_READ_FAILED (${mediaRes.status})`), { code: 'GCS_READ_FAILED', status: 502 });
    }
    return { data: await mediaRes.json(), generation: String(meta.generation || '0') };
  }

  async function createUploadSession({ gameId, uploadId, contentLength, sha256, publicOrigin = '', ttlSec = 600, nowMs = Date.now() }) {
    assertGameId(gameId);
    assertUploadId(uploadId);
    const maxBytes = Math.min(MAX_ZIP_BYTES, Math.max(22, Number(contentLength) || MAX_ZIP_BYTES));
    const expiresAtMs = nowMs + ttlSec * 1000;
    const stagingKey = objKey(`staging/${gameId}/${uploadId}.zip`);
    const metaKey = objKey(`staging/${gameId}/${uploadId}.meta.json`);
    await uploadObject(metaKey, Buffer.from(JSON.stringify({
      uploadId,
      gameId,
      expectedSha256: sha256 ? String(sha256).toLowerCase() : null,
      maxBytes,
      expiresAtMs,
      createdAt: new Date(nowMs).toISOString()
    })), 'application/json');

    if (typeof signGcsPutUrl === 'function') {
      const signed = await signGcsPutUrl({ bucket, objectName: stagingKey, contentType: 'application/zip', expiresSec: ttlSec });
      return {
        uploadId,
        gameId,
        method: 'PUT',
        uploadUrl: signed,
        requiredHeaders: { 'Content-Type': 'application/zip' },
        expiresAt: new Date(expiresAtMs).toISOString()
      };
    }

    const token = signStagingToken(uploadId, gameId, expiresAtMs, maxBytes);
    const relUrl = `/api/deploy/games/_staging/${uploadId}?gameId=${encodeURIComponent(gameId)}&exp=${expiresAtMs}&max=${maxBytes}&sig=${token}`;
    const origin = String(publicOrigin || '').replace(/\/+$/, '');
    return {
      uploadId,
      gameId,
      method: 'PUT',
      uploadUrl: origin ? `${origin}${relUrl}` : relUrl,
      requiredHeaders: { 'Content-Type': 'application/zip' },
      expiresAt: new Date(expiresAtMs).toISOString()
    };
  }

  async function writeStagingStream({ uploadId, gameId, expiresAtMs, maxBytes, token, stream, nowMs = Date.now() }) {
    assertGameId(gameId);
    assertUploadId(uploadId);
    if (!verifyStagingToken({ uploadId, gameId, expiresAtMs, maxBytes, token, nowMs })) {
      throw Object.assign(new Error('INVALID_STAGING_TOKEN'), { code: 'INVALID_STAGING_TOKEN', status: 403 });
    }
    const metaObj = await readJsonObject(objKey(`staging/${gameId}/${uploadId}.meta.json`));
    if (!metaObj) {
      throw Object.assign(new Error('UPLOAD_NOT_FOUND'), { code: 'UPLOAD_NOT_FOUND', status: 404 });
    }
    const meta = metaObj.data;
    const limit = Math.min(MAX_ZIP_BYTES, Number(meta.maxBytes) || MAX_ZIP_BYTES);
    const chunks = [];
    const hasher = crypto.createHash('sha256');
    let total = 0;
    for await (const chunk of stream) {
      total += chunk.length;
      if (total > limit) {
        throw Object.assign(new Error('UPLOAD_TOO_LARGE'), { code: 'UPLOAD_TOO_LARGE', status: 413 });
      }
      hasher.update(chunk);
      chunks.push(chunk);
    }
    const sha256 = hasher.digest('hex');
    if (meta.expectedSha256 && meta.expectedSha256 !== sha256) {
      throw Object.assign(new Error('ARTIFACT_SHA256_MISMATCH'), { code: 'ARTIFACT_SHA256_MISMATCH', status: 409 });
    }
    const buf = Buffer.concat(chunks, total);
    await uploadObject(objKey(`staging/${gameId}/${uploadId}.zip`), buf, 'application/zip');
    return { uploadId, gameId, bytes: total, sha256 };
  }

  async function downloadStagingZipToTemp({ gameId, uploadId }) {
    assertGameId(gameId);
    assertUploadId(uploadId);
    const objectName = objKey(`staging/${gameId}/${uploadId}.zip`);
    const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(objectName)}?alt=media`;
    const res = await gcsRequest(url, { method: 'GET' });
    if (res.status === 404) {
      throw Object.assign(new Error('STAGING_ARTIFACT_NOT_FOUND'), { code: 'STAGING_ARTIFACT_NOT_FOUND', status: 404 });
    }
    if (!res.ok) {
      throw Object.assign(new Error(`GCS_DOWNLOAD_FAILED (${res.status})`), { code: 'GCS_READ_FAILED', status: 502 });
    }
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'playhub-gcs-zip-'));
    const zipPath = path.join(tmpDir, `${uploadId}.zip`);
    if (res.body && typeof res.body.getReader === 'function') {
      const out = fs.createWriteStream(zipPath);
      const reader = res.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength) {
            if (!out.write(Buffer.from(value.buffer, value.byteOffset, value.byteLength))) {
              await new Promise(resolve => out.once('drain', resolve));
            }
          }
        }
        await new Promise((resolve, reject) => { out.once('error', reject); out.end(resolve); });
      } catch (err) {
        try { out.destroy(); } catch {}
        try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
        throw err;
      }
    } else {
      const ab = await res.arrayBuffer();
      fs.writeFileSync(zipPath, Buffer.from(ab));
    }
    return {
      zipPath,
      cleanup: () => { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {} }
    };
  }

  async function deleteStagingZip({ gameId, uploadId }) {
    for (const suffix of ['.zip', '.meta.json']) {
      const objectName = objKey(`staging/${gameId}/${uploadId}${suffix}`);
      const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(objectName)}`;
      await gcsRequest(url, { method: 'DELETE' }).catch(() => {});
    }
  }

  async function publishExtractedDir({ gameId, releaseId, sourceDir, sha256, meta = {} }) {
    assertGameId(gameId);
    assertReleaseId(releaseId);
    const metaKey = objKey(`live-games/${gameId}/${releaseId}.meta.json`);
    const existing = await readJsonObject(metaKey);
    const artifactBaseUrl = pubAssetBase
      ? `${pubAssetBase}/live-games/${gameId}/${releaseId}/`
      : `${pubPrefix}/${gameId}/${releaseId}/`;
    if (existing) {
      if (existing.data?.sha256 === sha256) return { artifactBaseUrl, reused: true };
      throw Object.assign(new Error('RELEASE_IMMUTABLE_CONFLICT'), { code: 'RELEASE_IMMUTABLE_CONFLICT', status: 409 });
    }
    const files = walkFiles(sourceDir);
    // Upload large blobs (> 4 MiB, e.g. Godot .wasm/.pck) sequentially to prevent peak RAM OOM on 512 MiB Cloud Run containers.
    const smallFiles = [];
    const largeFiles = [];
    for (const item of files) {
      const size = fs.statSync(item.full).size;
      if (size > 4 * 1024 * 1024) largeFiles.push(item);
      else smallFiles.push(item);
    }
    for (const item of largeFiles) {
      const isHtml = item.rel.toLowerCase().endsWith('.html');
      await uploadObject(
        objKey(`live-games/${gameId}/${releaseId}/${item.rel}`),
        fs.readFileSync(item.full),
        mimeTypeForAsset(item.rel),
        { cacheControl: isHtml ? 'no-cache' : 'public, max-age=31536000, immutable' }
      );
    }
    const concurrency = 4;
    let idx = 0;
    async function worker() {
      while (idx < smallFiles.length) {
        const item = smallFiles[idx++];
        const content = fs.readFileSync(item.full);
        const isHtml = item.rel.toLowerCase().endsWith('.html');
        await uploadObject(
          objKey(`live-games/${gameId}/${releaseId}/${item.rel}`),
          content,
          mimeTypeForAsset(item.rel),
          { cacheControl: isHtml ? 'no-cache' : 'public, max-age=31536000, immutable' }
        );
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, smallFiles.length)) }, () => worker()));
    await uploadObject(
      metaKey,
      Buffer.from(JSON.stringify({ gameId, releaseId, sha256, ...meta, storedAt: new Date().toISOString() }, null, 2)),
      'application/json',
      { ifGenerationMatch: '0' }
    );
    return { artifactBaseUrl, reused: false };
  }

  async function hasRelease(gameId, releaseId) {
    try {
      assertGameId(gameId);
      assertReleaseId(releaseId);
      const existing = await readJsonObject(objKey(`live-games/${gameId}/${releaseId}.meta.json`));
      return Boolean(existing);
    } catch {
      return false;
    }
  }

  async function openAsset(gameId, releaseId, rawAssetPath = 'index.html', { headOnly = false } = {}) {
    assertGameId(gameId);
    assertReleaseId(releaseId);
    const cleaned = normalizeAssetRelativePath(rawAssetPath);
    if (!cleaned) return null;
    const objectName = objKey(`live-games/${gameId}/${releaseId}/${cleaned}`);
    if (headOnly) {
      const metaUrl = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(objectName)}`;
      const mres = await gcsRequest(metaUrl, { method: 'GET' });
      if (mres.status === 404 || !mres.ok) return null;
      const meta = await mres.json();
      const size = Number(meta?.size || 0);
      return {
        relativePath: cleaned,
        size: Number.isFinite(size) ? size : 0,
        contentType: mimeTypeForAsset(cleaned),
        etag: meta?.etag || `W/"${size.toString(16)}"`,
        createStream: () => Readable.from(Buffer.alloc(0))
      };
    }
    const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(objectName)}?alt=media`;
    const res = await gcsRequest(url, { method: 'GET' });
    if (res.status === 404) return null;
    if (!res.ok) return null;
    const headerLen = Number(res.headers.get('content-length'));
    if (res.body && typeof Readable.fromWeb === 'function') {
      const size = Number.isFinite(headerLen) && headerLen >= 0 ? headerLen : -1;
      return {
        relativePath: cleaned,
        size,
        contentType: mimeTypeForAsset(cleaned),
        etag: res.headers.get('etag') || `W/"${Math.max(size, 0).toString(16)}"`,
        createStream: () => Readable.fromWeb(res.body)
      };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    return {
      relativePath: cleaned,
      size: buf.length,
      contentType: mimeTypeForAsset(cleaned),
      etag: res.headers.get('etag') || `W/"${buf.length.toString(16)}"`,
      createStream: () => Readable.from(buf)
    };
  }

  async function readOverlay() {
    const existing = await readJsonObject(objKey('live-catalog/overlay.json'));
    if (!existing) return { overlay: emptyOverlay(), generation: '0' };
    return { overlay: existing.data, generation: existing.generation };
  }

  async function writeOverlay(nextOverlay, expectedGeneration) {
    const res = await uploadObject(
      objKey('live-catalog/overlay.json'),
      Buffer.from(JSON.stringify(nextOverlay, null, 2) + '\n', 'utf8'),
      'application/json',
      { ifGenerationMatch: expectedGeneration ?? '0', cacheControl: 'no-store' }
    );
    return { overlay: nextOverlay, generation: String(res.generation || nextOverlay.casVersion || 0) };
  }

  async function appendHistory(gameId, entry) {
    assertGameId(gameId);
    const key = objKey(`live-catalog/history/${gameId}.json`);
    const existing = await readJsonObject(key);
    const list = Array.isArray(existing?.data) ? existing.data : [];
    list.unshift(entry);
    await uploadObject(key, Buffer.from(JSON.stringify(list.slice(0, 50), null, 2) + '\n'), 'application/json');
  }

  async function listHistory(gameId) {
    assertGameId(gameId);
    const existing = await readJsonObject(objKey(`live-catalog/history/${gameId}.json`));
    return Array.isArray(existing?.data) ? existing.data : [];
  }

  async function getIdempotency(key) {
    const hash = crypto.createHash('sha256').update(String(key)).digest('hex');
    const existing = await readJsonObject(objKey(`live-catalog/idempotency/${hash}.json`));
    return existing?.data || null;
  }

  async function putIdempotency(key, record) {
    const hash = crypto.createHash('sha256').update(String(key)).digest('hex');
    await uploadObject(objKey(`live-catalog/idempotency/${hash}.json`), Buffer.from(JSON.stringify(record)), 'application/json');
  }

  return {
    mode: 'gcs',
    publicBasePrefix: pubPrefix,
    createUploadSession,
    writeStagingStream,
    downloadStagingZipToTemp,
    deleteStagingZip,
    publishExtractedDir,
    hasRelease,
    openAsset,
    readOverlay,
    writeOverlay,
    appendHistory,
    listHistory,
    getIdempotency,
    putIdempotency
  };
}

export function createLiveGameStorage(config = {}) {
  const mode = String(config?.storageMode || 'local-fs').trim().toLowerCase();
  if (mode === 'local-fs') return createLocalLiveGameStorage(config);
  if (mode === 'gcs') return createGcsLiveGameStorage(config);
  throw Object.assign(new Error(`Unsupported live game storage mode: ${mode}`), {
    code: 'UNSUPPORTED_LIVE_GAME_STORAGE_MODE',
    status: 503
  });
}

export { validateAndExtractDeploymentZipFile };
