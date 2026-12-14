// Game-Only Live Deploy API (/api/deploy/games/*) & Immutable Live Game Serving (/live-games/*)
// Enables single-game upload, sandbox validation, stage preview, CAS activation, and instant rollback
// without rebuilding or redeploying the PlayHub Cloud Run container.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  assertGameId,
  assertReleaseId,
  assertUploadId,
  createLiveGameStorage,
  emptyOverlay,
  validateAndExtractDeploymentZipFile
} from './live-game-storage.mjs';
import { validGameUpdateDate } from './catalog.mjs';
import { ApiError, json, readJson } from './security.mjs';

const DEPLOY_MODES = new Set(['singleplay', 'mo', 'mmo']);
const PUB_STATUSES = new Set(['published', 'unpublished', 'suspended']);
const VISIBILITIES = new Set(['public', 'unlisted', 'private']);
const SAFE_COVER_RE = /^([A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+$/;
const LIVE_GAMES_RE = /^\/live-games\/([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\/(rel_[a-z0-9_-]{6,48})(?:\/(.*))?$/;
const STAGING_PUT_RE = /^\/api\/deploy\/games\/_staging\/(upl_[a-f0-9]{16,40})$/;
const DEPLOY_GAME_RE = /^\/api\/deploy\/games\/([a-z][a-z0-9]*(?:-[a-z0-9]+)*)(?:\/(uploads|releases|activate|rollback|status))?$/;

const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

function readRawBody(req, maxBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new ApiError(413, 'PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks, size)));
    req.on('error', reject);
  });
}

function parseJsonBuffer(buf) {
  if (!buf.length) return {};
  try {
    const parsed = JSON.parse(buf.toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new ApiError(400, 'INVALID_JSON_OBJECT');
    }
    return parsed;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(400, 'INVALID_JSON');
  }
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function validateGameManifest(manifest, gameId, extractedDir) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new ApiError(422, 'INVALID_MANIFEST', 'game.manifest.json이 올바르지 않습니다.');
  }
  if (manifest.schemaVersion !== 1 || manifest.id !== gameId || manifest.slug !== gameId || manifest.entry !== 'index.html') {
    throw new ApiError(422, 'MANIFEST_IDENTITY_MISMATCH', 'manifest id/slug/entry가 gameId와 일치해야 합니다.');
  }
  if (manifest.publishedOn !== undefined && !validGameUpdateDate(manifest.publishedOn)) {
    throw new ApiError(422, 'MANIFEST_INVALID_DATE', 'publishedOn 날짜 형식이 올바르지 않습니다.');
  }
  if (manifest.updatedOn !== undefined && !validGameUpdateDate(manifest.updatedOn)) {
    throw new ApiError(422, 'MANIFEST_INVALID_DATE', 'updatedOn 날짜 형식이 올바르지 않습니다.');
  }
  for (const locale of ['ko', 'en']) {
    for (const field of ['title', 'summary', 'instructions']) {
      if (typeof manifest[field]?.[locale] !== 'string' || !manifest[field][locale].trim()) {
        throw new ApiError(422, 'MANIFEST_MISSING_LOCALE', `${field}.${locale} 필드가 필요합니다.`);
      }
    }
  }
  if (manifest.capabilities?.workers !== false) {
    throw new ApiError(422, 'MANIFEST_UNSUPPORTED_WORKERS', 'capabilities.workers는 false여야 합니다.');
  }
  if (!Array.isArray(manifest.capabilities?.externalNetwork) || manifest.capabilities.externalNetwork.length !== 0) {
    throw new ApiError(422, 'MANIFEST_EXTERNAL_NETWORK_FORBIDDEN', 'capabilities.externalNetwork는 빈 배열이어야 합니다.');
  }
  const cover = manifest.media?.cover;
  if (typeof cover !== 'string' || !SAFE_COVER_RE.test(cover) || cover.split('/').some(s => s === '.' || s === '..')) {
    throw new ApiError(422, 'MANIFEST_INVALID_COVER', 'media.cover 경로가 올바르지 않습니다.');
  }
  for (const rel of ['index.html', cover, ...(Array.isArray(manifest.media?.screenshots) ? manifest.media.screenshots : [])]) {
    const full = path.resolve(extractedDir, rel);
    if (!full.startsWith(path.resolve(extractedDir) + path.sep) || !fs.existsSync(full) || fs.lstatSync(full).isSymbolicLink()) {
      throw new ApiError(422, 'MANIFEST_MISSING_ASSET', `필수 에셋 누락: ${rel}`);
    }
  }
  const deployMode = manifest.deployMode ? String(manifest.deployMode) : 'singleplay';
  if (!DEPLOY_MODES.has(deployMode)) {
    throw new ApiError(422, 'INVALID_DEPLOY_MODE', 'deployMode는 singleplay, mo, mmo 중 하나여야 합니다.');
  }
}

function auditSandboxViolations(extractedDir) {
  const violations = [];
  const htmlPath = path.join(extractedDir, 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');
  for (const m of html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)\s*=\s*["'](https?:\/\/[^"']+)["']/gi)) {
    violations.push(`index.html: ${m[1]}`);
  }
  for (const entry of fs.readdirSync(extractedDir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.toLowerCase().endsWith('.css')) {
      const css = fs.readFileSync(path.join(extractedDir, entry.name), 'utf8');
      for (const m of css.matchAll(/@import\s+url\(['"]?(https?:\/\/[^'")]+)['"]?\)/gi)) {
        violations.push(`${entry.name}: ${m[1]}`);
      }
    }
  }
  return violations;
}

function copySharedSdkIfReferenced(extractedDir, sharedDir) {
  const indexPath = path.join(extractedDir, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');
  const hasSharedRef = /(?:src|href)\s*=\s*["']\/shared\//i.test(html);
  if (hasSharedRef && sharedDir && fs.existsSync(sharedDir)) {
    const vendorDir = path.join(extractedDir, 'vendor');
    fs.mkdirSync(vendorDir, { recursive: true });
    for (const entry of fs.readdirSync(sharedDir, { withFileTypes: true })) {
      if (entry.isFile() && !entry.name.startsWith('.')) {
        const dest = path.join(vendorDir, entry.name);
        if (!fs.existsSync(dest)) fs.copyFileSync(path.join(sharedDir, entry.name), dest);
      }
    }
    html = html.replace(/((?:src|href)\s*=\s*["'])\/shared\//gi, '$1vendor/');
    fs.writeFileSync(indexPath, html, 'utf8');
  }
  return { hasSdkBridge: hasSharedRef || /vendor\/sdk\.js|playhub-bridge\.js|GameSDK/i.test(html) };
}

function generateReleaseId(nowMs) {
  const stamp = new Date(nowMs).toISOString().slice(0, 10).replace(/-/g, '');
  return `rel_${stamp}_${crypto.randomBytes(4).toString('hex')}`;
}

export function createGameDeploy({
  config = {},
  rootDir,
  platformRoot = null,
  now = Date.now,
  audit = () => {},
  storage = null,
  fetchImpl = globalThis.fetch,
  verifyOidcToken = null,
  env = process.env
} = {}) {
  const gd = config.gameDeploy || {};
  const enabled = gd.enabled === true || env?.PLAYHUB_GAME_DEPLOY_ENABLED === '1' || env?.PLAYHUB_GAME_DEPLOY_ENABLED === 'true';
  const deploySecret = String(gd.deploySecret || env?.PLAYHUB_GAME_DEPLOY_SECRET || '');
  const previousDeploySecret = String(gd.previousDeploySecret || env?.PLAYHUB_GAME_DEPLOY_SECRET_PREVIOUS || '');
  const allowedEmails = Array.isArray(gd.allowedEmails)
    ? gd.allowedEmails.map(s => String(s).trim().toLowerCase()).filter(Boolean)
    : String(env?.PLAYHUB_GAME_DEPLOY_ALLOWED_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const expectedAudience = String(gd.oidcAudience || env?.PLAYHUB_GAME_DEPLOY_OIDC_AUDIENCE || config.userBaseUrl || '').replace(/\/+$/, '');
  const overlayTtlMs = Math.max(1000, Number(gd.overlayTtlMs) || 10_000);
  const publicOrigin = String(config.userBaseUrl || '').replace(/\/+$/, '');

  const hasAuthConfigured = deploySecret.length >= 32 || allowedEmails.length > 0;
  const active = enabled && hasAuthConfigured;

  const store = storage || (enabled ? createLiveGameStorage({
    storageMode: gd.storageMode || env?.PLAYHUB_GAME_DEPLOY_STORAGE || 'local-fs',
    dataDir: config.dataDir || os.tmpdir(),
    bucket: gd.gcsBucket || env?.PLAYHUB_GAME_DEPLOY_BUCKET || '',
    keyPrefix: gd.gcsPrefix || env?.PLAYHUB_GAME_DEPLOY_PREFIX || 'playhub-live',
    publicBasePrefix: gd.publicBasePrefix || '/live-games',
    publicAssetBaseUrl: gd.publicAssetBaseUrl || env?.PLAYHUB_GAME_DEPLOY_PUBLIC_ASSET_BASE || '',
    stagingSignSecret: deploySecret || crypto.randomBytes(32).toString('hex'),
    fetchImpl
  }) : null);

  const sharedDir = platformRoot
    ? path.join(platformRoot, 'hub', 'shared')
    : path.resolve(rootDir || '.', 'shared');

  const frameAncestors = ["'self'", ...((Array.isArray(config.userOrigins) ? config.userOrigins : [])
    .filter(o => typeof o === 'string' && /^https?:\/\//i.test(o)))];
  const liveCsp = `sandbox allow-scripts allow-pointer-lock; frame-ancestors ${[...new Set(frameAncestors)].join(' ')}`;

  let cachedOverlay = emptyOverlay();
  let cachedGeneration = '0';
  let cachedAt = 0;
  let refreshInFlight = null;

  async function refreshOverlay(force = false) {
    if (!store) return cachedOverlay;
    const t = now();
    if (!force && cachedAt > 0 && t - cachedAt < overlayTtlMs) return cachedOverlay;
    if (refreshInFlight) return refreshInFlight;
    refreshInFlight = store.readOverlay()
      .then(({ overlay, generation }) => {
        cachedOverlay = overlay && typeof overlay === 'object' ? overlay : emptyOverlay();
        cachedGeneration = String(generation ?? '0');
        cachedAt = now();
        return cachedOverlay;
      })
      .catch(() => cachedOverlay)
      .finally(() => { refreshInFlight = null; });
    return refreshInFlight;
  }

  function getCachedOverlay() {
    if (!store) return null;
    if (now() - cachedAt >= overlayTtlMs && !refreshInFlight) {
      void refreshOverlay(false);
    }
    return cachedOverlay;
  }

  async function authenticate(req, pathname, bodyBuf) {
    if (!active) throw new ApiError(404, 'NOT_FOUND');

    // 1. Check Scoped HMAC Deploy Token
    const sig = String(req.headers['x-playhub-deploy-signature'] || '').trim();
    const tsRaw = String(req.headers['x-playhub-deploy-timestamp'] || '').trim();
    if (sig && tsRaw) {
      if (deploySecret.length < 32 && previousDeploySecret.length < 32) {
        throw new ApiError(401, 'DEPLOY_AUTH_FAILED');
      }
      const ts = Number(tsRaw);
      if (!Number.isFinite(ts) || Math.abs(now() - ts) > MAX_CLOCK_SKEW_MS) {
        throw new ApiError(401, 'DEPLOY_TIMESTAMP_EXPIRED');
      }
      const bodyHash = crypto.createHash('sha256').update(bodyBuf).digest('hex');
      const canonical = `${tsRaw}.${req.method}.${pathname}.${bodyHash}`;
      const secrets = [deploySecret, previousDeploySecret].filter(s => s.length >= 32);
      const matched = secrets.some(secret => {
        const expected = crypto.createHmac('sha256', secret).update(canonical).digest('hex');
        return timingSafeEqualHex(sig.toLowerCase(), expected);
      });
      if (!matched) throw new ApiError(401, 'DEPLOY_SIGNATURE_INVALID');
      const actor = String(req.headers['x-playhub-deploy-actor'] || 'cli:hmac').slice(0, 80);
      return { actor, method: 'hmac' };
    }

    // 2. Check GCP OIDC Bearer JWT
    const auth = String(req.headers.authorization || '').trim();
    if (auth.toLowerCase().startsWith('bearer ') && allowedEmails.length > 0) {
      const token = auth.slice(7).trim();
      if (!token || token.length > 4096) throw new ApiError(401, 'DEPLOY_TOKEN_INVALID');
      let claims;
      if (typeof verifyOidcToken === 'function') {
        claims = await verifyOidcToken(token);
      } else {
        const res = await fetchImpl(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`);
        if (!res.ok) throw new ApiError(401, 'OIDC_TOKEN_INVALID');
        claims = await res.json();
      }
      const email = String(claims?.email || '').trim().toLowerCase();
      const verified = claims?.email_verified === true || claims?.email_verified === 'true';
      const aud = String(claims?.aud || '').replace(/\/+$/, '');
      if (!verified || !email || !allowedEmails.includes(email)) {
        throw new ApiError(403, 'OIDC_EMAIL_FORBIDDEN');
      }
      if (expectedAudience && aud && aud !== expectedAudience) {
        throw new ApiError(403, 'OIDC_AUDIENCE_MISMATCH');
      }
      return { actor: `oidc:${email}`, method: 'oidc' };
    }

    throw new ApiError(401, 'DEPLOY_AUTH_REQUIRED');
  }

  async function serveLiveAsset(req, res, gameId, releaseId, rawAssetPath) {
    if (!store) return false;
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Range, If-None-Match, If-Modified-Since',
        'Access-Control-Max-Age': '86400',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer'
      });
      res.end();
      return true;
    }
    if (!['GET', 'HEAD'].includes(req.method || '')) {
      res.writeHead(405, { Allow: 'GET, HEAD, OPTIONS' });
      res.end();
      return true;
    }
    const isHead = req.method === 'HEAD';
    const asset = await store.openAsset(gameId, releaseId, rawAssetPath || 'index.html', { headOnly: isHead });
    if (!asset) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return true;
    }
    const lowerRel = asset.relativePath.toLowerCase();
    const isHtml = lowerRel.endsWith('.html');
    // Stream gzip for text/WASM/PCK assets so 38MB+ Godot index.wasm stays well under Cloud Run's 32 MiB HTTP/1.1 response limit.
    const isCompressible = /\.(?:html|js|mjs|css|json|svg|txt|wasm|pck)$/.test(lowerRel);
    const acceptEncoding = String(req.headers?.['accept-encoding'] || '');
    const useGzip = !isHead && isCompressible && acceptEncoding.includes('gzip');
    const headers = {
      'Content-Type': asset.contentType,
      'ETag': asset.etag,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Access-Control-Allow-Origin': '*',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Cache-Control': isHtml ? 'no-cache' : 'public, max-age=31536000, immutable',
      'CDN-Cache-Control': isHtml ? 'public, max-age=30, stale-while-revalidate=120' : 'public, max-age=31536000, immutable'
    };
    if (isHtml) {
      headers['Content-Security-Policy'] = liveCsp;
    }
    if (useGzip) {
      headers['Content-Encoding'] = 'gzip';
      headers.Vary = 'Accept-Encoding';
    } else if (Number.isFinite(asset.size) && asset.size >= 0) {
      headers['Content-Length'] = asset.size;
    }
    if (req.headers['if-none-match'] === asset.etag) {
      delete headers['Content-Type'];
      delete headers['Content-Length'];
      delete headers['Content-Encoding'];
      res.writeHead(304, headers);
      res.end();
      return true;
    }
    res.writeHead(200, headers);
    if (isHead) {
      res.end();
      return true;
    }
    const stream = asset.createStream();
    stream.on('error', () => { if (!res.writableEnded) res.destroy(); });
    if (useGzip) {
      const gz = zlib.createGzip({ level: 5 });
      gz.on('error', () => { if (!res.writableEnded) res.destroy(); });
      stream.pipe(gz).pipe(res);
    } else {
      stream.pipe(res);
    }
    return true;
  }

  async function handleReleaseCreate(req, res, gameId, body, authCtx) {
    const idemKey = String(req.headers['idempotency-key'] || '').trim();
    const requestHash = crypto.createHash('sha256').update(JSON.stringify({ gameId, body })).digest('hex');
    if (idemKey) {
      const prior = await store.getIdempotency(`release:${gameId}:${idemKey}`);
      if (prior) {
        if (prior.requestHash !== requestHash) throw new ApiError(409, 'IDEMPOTENCY_CONFLICT');
        json(res, prior.status, prior.body);
        return;
      }
    }

    const uploadId = assertUploadId(body.uploadId);
    const expectedSha256 = body.expectedSha256 ? String(body.expectedSha256).toLowerCase() : null;
    if (expectedSha256 && !/^[a-f0-9]{64}$/.test(expectedSha256)) {
      throw new ApiError(400, 'INVALID_SHA256');
    }
    const channel = body.channel === 'stage' ? 'stage' : 'live';
    const visibility = VISIBILITIES.has(body.visibility) ? body.visibility : 'public';
    const priority = Number.isSafeInteger(body.priority) ? body.priority : null;

    const staged = await store.downloadStagingZipToTemp({ gameId, uploadId });
    const extractDir = fs.mkdtempSync(path.join(os.tmpdir(), `playhub-live-extract-${gameId}-`));
    try {
      const extracted = validateAndExtractDeploymentZipFile(staged.zipPath, extractDir, { expectedSha256 });
      const manifestPath = path.join(extractDir, 'game.manifest.json');
      if (!fs.existsSync(manifestPath)) {
        throw new ApiError(422, 'MANIFEST_MISSING', 'ZIP 루트에 game.manifest.json이 필요합니다.');
      }
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, ''));
      if (body.deployMode && DEPLOY_MODES.has(body.deployMode)) {
        manifest.deployMode = body.deployMode;
      }
      if (Array.isArray(body.tags) && body.tags.length) {
        manifest.tags = [...new Set(body.tags.map(t => String(t).trim().toLowerCase()).filter(Boolean))].slice(0, 8);
      }
      validateGameManifest(manifest, gameId, extractDir);

      const violations = auditSandboxViolations(extractDir);
      if (violations.length > 0) {
        throw new ApiError(422, 'SANDBOX_EXTERNAL_NETWORK_VIOLATION', `외부 네트워크 참조가 검출되었습니다: ${violations.slice(0, 3).join(', ')}`);
      }

      const { hasSdkBridge } = copySharedSdkIfReferenced(extractDir, sharedDir);
      const stamp = now();
      const today = new Date(stamp).toISOString().slice(0, 10);
      manifest.updatedOn = manifest.updatedOn || today;
      manifest.publishedOn = manifest.publishedOn || today;
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

      const releaseId = body.releaseId ? assertReleaseId(body.releaseId) : generateReleaseId(stamp);
      const published = await store.publishExtractedDir({
        gameId,
        releaseId,
        sourceDir: extractDir,
        sha256: extracted.sha256,
        meta: {
          bytes: extracted.bytes,
          expandedBytes: extracted.expandedBytes,
          entryCount: extracted.entryCount,
          actor: authCtx.actor,
          notes: typeof body.notes === 'string' ? body.notes.slice(0, 240) : ''
        }
      });

      const { overlay, generation } = await store.readOverlay();
      const prevEntry = overlay.games?.[gameId] || null;
      const nextCas = (Number(overlay.casVersion) || 0) + 1;
      const nextEntry = {
        gameId,
        activeReleaseId: channel === 'live' ? releaseId : (prevEntry?.activeReleaseId || null),
        stageReleaseId: releaseId,
        status: channel === 'live' ? 'published' : (prevEntry?.status || 'staged'),
        visibility: channel === 'live' ? visibility : (prevEntry?.visibility || visibility),
        priority: priority !== null ? priority : (Number.isSafeInteger(prevEntry?.priority) ? prevEntry.priority : 150),
        deployMode: manifest.deployMode || 'singleplay',
        artifactSha256: extracted.sha256,
        artifactBaseUrl: channel === 'live' ? published.artifactBaseUrl : (prevEntry?.artifactBaseUrl || published.artifactBaseUrl),
        stageArtifactBaseUrl: published.artifactBaseUrl,
        manifest: channel === 'live' ? manifest : (prevEntry?.manifest || manifest),
        stageManifest: manifest,
        publishedAt: prevEntry?.publishedAt || new Date(stamp).toISOString(),
        updatedAt: new Date(stamp).toISOString(),
        updatedBy: authCtx.actor
      };
      const nextOverlay = {
        schemaVersion: 1,
        casVersion: nextCas,
        updatedAt: new Date(stamp).toISOString(),
        games: { ...(overlay.games || {}), [gameId]: nextEntry }
      };
      const saved = await store.writeOverlay(nextOverlay, generation);
      cachedOverlay = saved.overlay;
      cachedGeneration = saved.generation;
      cachedAt = now();

      await store.appendHistory(gameId, {
        releaseId,
        action: channel === 'live' ? 'publish_live' : 'publish_stage',
        fromReleaseId: prevEntry?.activeReleaseId || null,
        toReleaseId: releaseId,
        sha256: extracted.sha256,
        artifactBaseUrl: published.artifactBaseUrl,
        manifest,
        actor: authCtx.actor,
        notes: typeof body.notes === 'string' ? body.notes.slice(0, 240) : '',
        casVersion: nextCas,
        createdAt: new Date(stamp).toISOString()
      });
      await store.deleteStagingZip({ gameId, uploadId });
      audit('game_deploy_release', authCtx.actor, { gameId, releaseId, channel, sha256: extracted.sha256, casVersion: nextCas });

      const previewBase = publicOrigin ? `${publicOrigin}/play/${gameId}/` : `/play/${gameId}/`;
      const responseBody = {
        gameId,
        releaseId,
        channel,
        casVersion: nextCas,
        previewUrl: `${previewBase}?release=${encodeURIComponent(releaseId)}`,
        liveUrl: channel === 'live' ? previewBase : null,
        artifactBaseUrl: published.artifactBaseUrl,
        reused: published.reused,
        validation: {
          fileCount: extracted.entryCount,
          bytes: extracted.bytes,
          expandedBytes: extracted.expandedBytes,
          sha256: extracted.sha256,
          hasIndexHtml: true,
          hasCover: true,
          hasSdkBridge,
          externalNetworkViolations: []
        }
      };
      if (idemKey) {
        await store.putIdempotency(`release:${gameId}:${idemKey}`, { requestHash, status: 201, body: responseBody });
      }
      json(res, 201, responseBody);
    } finally {
      staged.cleanup();
      try { fs.rmSync(extractDir, { recursive: true, force: true }); } catch {}
    }
  }

  async function handleActivate(req, res, gameId, body, authCtx) {
    const releaseId = assertReleaseId(body.releaseId);
    if (!await store.hasRelease(gameId, releaseId)) {
      throw new ApiError(404, 'RELEASE_NOT_FOUND');
    }
    const { overlay, generation } = await store.readOverlay();
    if (body.expectedCasVersion !== undefined && Number(body.expectedCasVersion) !== Number(overlay.casVersion || 0)) {
      throw new ApiError(409, 'CAS_CONFLICT');
    }
    const prevEntry = overlay.games?.[gameId];
    if (!prevEntry) throw new ApiError(404, 'GAME_OVERLAY_NOT_FOUND');
    const history = await store.listHistory(gameId);
    const targetHist = history.find(h => h.releaseId === releaseId);
    const manifest = (prevEntry.stageReleaseId === releaseId && prevEntry.stageManifest)
      ? prevEntry.stageManifest
      : (targetHist?.manifest || prevEntry.manifest);
    const artifactBaseUrl = (prevEntry.stageReleaseId === releaseId && prevEntry.stageArtifactBaseUrl)
      ? prevEntry.stageArtifactBaseUrl
      : (targetHist?.artifactBaseUrl || `${store.publicBasePrefix}/${gameId}/${releaseId}/`);

    const stamp = now();
    const nextCas = (Number(overlay.casVersion) || 0) + 1;
    const nextEntry = {
      ...prevEntry,
      activeReleaseId: releaseId,
      status: 'published',
      visibility: VISIBILITIES.has(body.visibility) ? body.visibility : (prevEntry.visibility || 'public'),
      deployMode: manifest?.deployMode || prevEntry.deployMode || 'singleplay',
      artifactSha256: targetHist?.sha256 || prevEntry.artifactSha256,
      artifactBaseUrl,
      manifest,
      updatedAt: new Date(stamp).toISOString(),
      updatedBy: authCtx.actor
    };
    const nextOverlay = {
      schemaVersion: 1,
      casVersion: nextCas,
      updatedAt: new Date(stamp).toISOString(),
      games: { ...(overlay.games || {}), [gameId]: nextEntry }
    };
    const saved = await store.writeOverlay(nextOverlay, generation);
    cachedOverlay = saved.overlay;
    cachedGeneration = saved.generation;
    cachedAt = now();

    await store.appendHistory(gameId, {
      releaseId,
      action: 'activate',
      fromReleaseId: prevEntry.activeReleaseId || null,
      toReleaseId: releaseId,
      sha256: nextEntry.artifactSha256,
      artifactBaseUrl,
      manifest,
      actor: authCtx.actor,
      notes: typeof body.notes === 'string' ? body.notes.slice(0, 240) : '',
      casVersion: nextCas,
      createdAt: new Date(stamp).toISOString()
    });
    audit('game_deploy_activate', authCtx.actor, { gameId, releaseId, casVersion: nextCas });

    const liveUrl = publicOrigin ? `${publicOrigin}/play/${gameId}/` : `/play/${gameId}/`;
    json(res, 200, { gameId, activeReleaseId: releaseId, casVersion: nextCas, liveUrl, artifactBaseUrl });
  }

  async function handleRollback(req, res, gameId, body, authCtx) {
    const target = String(body.targetReleaseId || '').trim();
    const { overlay, generation } = await store.readOverlay();
    if (body.expectedCasVersion !== undefined && Number(body.expectedCasVersion) !== Number(overlay.casVersion || 0)) {
      throw new ApiError(409, 'CAS_CONFLICT');
    }
    const prevEntry = overlay.games?.[gameId];
    if (!prevEntry) throw new ApiError(404, 'GAME_OVERLAY_NOT_FOUND');

    const stamp = now();
    const nextCas = (Number(overlay.casVersion) || 0) + 1;
    const nextGames = { ...(overlay.games || {}) };

    if (target === 'baked') {
      delete nextGames[gameId];
      const nextOverlay = { schemaVersion: 1, casVersion: nextCas, updatedAt: new Date(stamp).toISOString(), games: nextGames };
      const saved = await store.writeOverlay(nextOverlay, generation);
      cachedOverlay = saved.overlay;
      cachedGeneration = saved.generation;
      cachedAt = now();
      await store.appendHistory(gameId, {
        releaseId: 'baked',
        action: 'rollback_to_baked',
        fromReleaseId: prevEntry.activeReleaseId || null,
        toReleaseId: 'baked',
        actor: authCtx.actor,
        reason: typeof body.reason === 'string' ? body.reason.slice(0, 240) : '',
        casVersion: nextCas,
        createdAt: new Date(stamp).toISOString()
      });
      audit('game_deploy_rollback_baked', authCtx.actor, { gameId, casVersion: nextCas });
      json(res, 200, { gameId, activeReleaseId: null, rolledBackTo: 'baked', casVersion: nextCas });
      return;
    }

    const targetReleaseId = assertReleaseId(target);
    if (!await store.hasRelease(gameId, targetReleaseId)) {
      throw new ApiError(404, 'RELEASE_NOT_FOUND');
    }
    const history = await store.listHistory(gameId);
    const targetHist = history.find(h => h.releaseId === targetReleaseId && h.manifest);
    if (!targetHist) throw new ApiError(404, 'RELEASE_HISTORY_NOT_FOUND');

    nextGames[gameId] = {
      ...prevEntry,
      activeReleaseId: targetReleaseId,
      status: 'published',
      artifactSha256: targetHist.sha256,
      artifactBaseUrl: targetHist.artifactBaseUrl || `${store.publicBasePrefix}/${gameId}/${targetReleaseId}/`,
      manifest: targetHist.manifest,
      deployMode: targetHist.manifest?.deployMode || prevEntry.deployMode || 'singleplay',
      updatedAt: new Date(stamp).toISOString(),
      updatedBy: authCtx.actor
    };
    const nextOverlay = { schemaVersion: 1, casVersion: nextCas, updatedAt: new Date(stamp).toISOString(), games: nextGames };
    const saved = await store.writeOverlay(nextOverlay, generation);
    cachedOverlay = saved.overlay;
    cachedGeneration = saved.generation;
    cachedAt = now();
    await store.appendHistory(gameId, {
      releaseId: targetReleaseId,
      action: 'rollback',
      fromReleaseId: prevEntry.activeReleaseId || null,
      toReleaseId: targetReleaseId,
      sha256: targetHist.sha256,
      artifactBaseUrl: nextGames[gameId].artifactBaseUrl,
      manifest: targetHist.manifest,
      actor: authCtx.actor,
      reason: typeof body.reason === 'string' ? body.reason.slice(0, 240) : '',
      casVersion: nextCas,
      createdAt: new Date(stamp).toISOString()
    });
    audit('game_deploy_rollback', authCtx.actor, { gameId, targetReleaseId, casVersion: nextCas });
    json(res, 200, { gameId, activeReleaseId: targetReleaseId, casVersion: nextCas, artifactBaseUrl: nextGames[gameId].artifactBaseUrl });
  }

  async function handleStatusPatch(req, res, gameId, body, authCtx) {
    const { overlay, generation } = await store.readOverlay();
    if (body.expectedCasVersion !== undefined && Number(body.expectedCasVersion) !== Number(overlay.casVersion || 0)) {
      throw new ApiError(409, 'CAS_CONFLICT');
    }
    const prevEntry = overlay.games?.[gameId];
    if (body.status !== undefined && !PUB_STATUSES.has(body.status)) {
      throw new ApiError(422, 'INVALID_STATUS');
    }
    if (body.visibility !== undefined && !VISIBILITIES.has(body.visibility)) {
      throw new ApiError(422, 'INVALID_VISIBILITY');
    }
    const stamp = now();
    const nextCas = (Number(overlay.casVersion) || 0) + 1;
    const nextEntry = {
      ...(prevEntry || { gameId, activeReleaseId: null, manifest: null, artifactBaseUrl: null }),
      status: body.status ?? prevEntry?.status ?? 'unpublished',
      visibility: body.visibility ?? prevEntry?.visibility ?? 'public',
      priority: Number.isSafeInteger(body.priority) ? body.priority : (prevEntry?.priority ?? 150),
      updatedAt: new Date(stamp).toISOString(),
      updatedBy: authCtx.actor
    };
    const nextOverlay = {
      schemaVersion: 1,
      casVersion: nextCas,
      updatedAt: new Date(stamp).toISOString(),
      games: { ...(overlay.games || {}), [gameId]: nextEntry }
    };
    const saved = await store.writeOverlay(nextOverlay, generation);
    cachedOverlay = saved.overlay;
    cachedGeneration = saved.generation;
    cachedAt = now();
    audit('game_deploy_status', authCtx.actor, { gameId, status: nextEntry.status, visibility: nextEntry.visibility, casVersion: nextCas });
    json(res, 200, { gameId, status: nextEntry.status, visibility: nextEntry.visibility, priority: nextEntry.priority, casVersion: nextCas });
  }

  async function publicRoute(req, res, url) {
    const p = url.pathname;

    // 1. Public immutable live-game asset serving: /live-games/<gameId>/<releaseId>/<asset>
    const liveMatch = p.match(LIVE_GAMES_RE);
    if (liveMatch) {
      if (!store) return false;
      return serveLiveAsset(req, res, liveMatch[1], liveMatch[2], liveMatch[3] || 'index.html');
    }

    if (!p.startsWith('/api/deploy/games')) return false;
    if (!active) throw new ApiError(404, 'NOT_FOUND');

    // 2. Signed staging binary PUT (local-fs & fallback GCS staging proxy)
    const stagingMatch = p.match(STAGING_PUT_RE);
    if (stagingMatch && req.method === 'PUT') {
      const uploadId = stagingMatch[1];
      const gameId = url.searchParams.get('gameId') || '';
      const exp = Number(url.searchParams.get('exp') || 0);
      const max = Number(url.searchParams.get('max') || 0);
      const sig = url.searchParams.get('sig') || '';
      const result = await store.writeStagingStream({
        uploadId,
        gameId,
        expiresAtMs: exp,
        maxBytes: max,
        token: sig,
        stream: req,
        nowMs: now()
      });
      json(res, 200, result);
      return true;
    }

    // 3. Authenticated control-plane endpoints
    const bodyBuf = ['GET', 'HEAD'].includes(req.method || '') ? Buffer.alloc(0) : await readRawBody(req);
    const authCtx = await authenticate(req, p, bodyBuf);

    if (p === '/api/deploy/games' && req.method === 'GET') {
      const overlay = await refreshOverlay(true);
      json(res, 200, {
        storageMode: store.mode,
        casVersion: overlay.casVersion || 0,
        updatedAt: overlay.updatedAt || null,
        games: Object.values(overlay.games || {})
      });
      return true;
    }

    const m = p.match(DEPLOY_GAME_RE);
    if (!m) throw new ApiError(404, 'NOT_FOUND');
    const gameId = assertGameId(m[1]);
    const action = m[2] || '';

    if (action === 'uploads' && req.method === 'POST') {
      const body = parseJsonBuffer(bodyBuf);
      const uploadId = `upl_${crypto.randomBytes(12).toString('hex')}`;
      const session = await store.createUploadSession({
        gameId,
        uploadId,
        contentLength: body.contentLength,
        sha256: body.sha256,
        publicOrigin,
        nowMs: now()
      });
      json(res, 201, session);
      return true;
    }
    if (action === 'releases' && req.method === 'POST') {
      const body = parseJsonBuffer(bodyBuf);
      await handleReleaseCreate(req, res, gameId, body, authCtx);
      return true;
    }
    if (action === 'releases' && req.method === 'GET') {
      const overlay = await refreshOverlay(true);
      const history = await store.listHistory(gameId);
      json(res, 200, {
        gameId,
        casVersion: overlay.casVersion || 0,
        current: overlay.games?.[gameId] || null,
        history
      });
      return true;
    }
    if (action === 'activate' && req.method === 'POST') {
      const body = parseJsonBuffer(bodyBuf);
      await handleActivate(req, res, gameId, body, authCtx);
      return true;
    }
    if (action === 'rollback' && req.method === 'POST') {
      const body = parseJsonBuffer(bodyBuf);
      await handleRollback(req, res, gameId, body, authCtx);
      return true;
    }
    if (action === 'status' && req.method === 'PATCH') {
      const body = parseJsonBuffer(bodyBuf);
      await handleStatusPatch(req, res, gameId, body, authCtx);
      return true;
    }

    throw new ApiError(404, 'NOT_FOUND');
  }

  // Warm initial overlay cache asynchronously on startup if enabled
  if (store) {
    void refreshOverlay(true);
  }

  return {
    enabled: active,
    storageMode: store?.mode || null,
    publicRoute,
    refreshOverlay,
    getCachedOverlay
  };
}
