// UGC Creator Game Media Management & Admin "Act-as-Creator" Role Module
// - Allows registered UGC creators (Google / Naver / Email) to directly upload, select,
//   replace, and delete cover thumbnails & screenshots for their uploaded UGC games.
// - Allows authenticated admins (Admin Console & privileged Hub admins) to view and edit
//   a specific creator's UGC games and images acting in that creator's role, with full audit logging.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { transaction } from './db.mjs';
import { forgeAccountKey } from './forge-account.mjs';
import { ApiError, json, readJson, uid } from './security.mjs';

export const MAX_UGC_MEDIA_BYTES = 5 * 1024 * 1024; // 5 MiB per raster image
export const MAX_UGC_SCREENSHOTS = 8;
export const MAX_UGC_ASSETS_PER_GAME = 24;

const GAME_ID_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const MEDIA_FILENAME_RE = /^[a-f0-9]{16,64}\.(png|jpg|webp)$/;
const ASSET_ID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PUBLIC_MEDIA_SERVE_RE = /^\/ugc-media\/([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\/([a-f0-9]{16,64}\.(?:png|jpg|webp))$/;
const ADMIN_MEDIA_SERVE_RE = /^\/api\/admin\/ugc-media\/([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\/([a-f0-9]{16,64}\.(?:png|jpg|webp))$/;

const CREATOR_GAME_MEDIA_RE = /^\/api\/creator\/games\/([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\/media(?:\/([0-9a-f-]+))?$/i;
const CREATOR_GAME_ITEM_RE = /^\/api\/creator\/games\/([a-z][a-z0-9]*(?:-[a-z0-9]+)*)$/;
const ADMIN_CREATOR_GAMES_RE = /^\/api\/admin\/creators\/([^/]+)\/games$/;
const ADMIN_CREATOR_GAME_ITEM_RE = /^\/api\/admin\/creators\/([^/]+)\/games\/([a-z][a-z0-9]*(?:-[a-z0-9]+)*)$/;
const ADMIN_CREATOR_GAME_MEDIA_RE = /^\/api\/admin\/creators\/([^/]+)\/games\/([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\/media(?:\/([0-9a-f-]+))?$/i;

const MIME_BY_EXT = Object.freeze({
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp'
});

const VISIBILITIES = new Set(['private', 'unlisted', 'public']);
const PUB_STATUSES = new Set(['published', 'unpublished']);

function parsePngDimensions(buf) {
  if (buf.length < 24) return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  return { width, height };
}

function parseJpegDimensions(buf) {
  let offset = 2;
  while (offset + 4 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset++;
      continue;
    }
    while (offset < buf.length && buf[offset] === 0xff) offset++;
    if (offset >= buf.length) break;
    const marker = buf[offset++];
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      continue;
    }
    if (offset + 2 > buf.length) break;
    const segmentLen = buf.readUInt16BE(offset);
    if (segmentLen < 2 || offset + segmentLen > buf.length) break;
    if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb)) {
      if (offset + 7 <= buf.length) {
        const height = buf.readUInt16BE(offset + 3);
        const width = buf.readUInt16BE(offset + 5);
        return { width, height };
      }
    }
    offset += segmentLen;
  }
  return null;
}

function parseWebpDimensions(buf) {
  if (buf.length < 30) return null;
  const chunk = buf.subarray(12, 16).toString('ascii');
  if (chunk === 'VP8X' && buf.length >= 30) {
    const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    return { width, height };
  }
  if (chunk === 'VP8L' && buf.length >= 25 && buf[20] === 0x2f) {
    const bits = buf.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height };
  }
  if (chunk === 'VP8 ' && buf.length >= 30 && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a) {
    const width = buf.readUInt16LE(26) & 0x3fff;
    const height = buf.readUInt16LE(28) & 0x3fff;
    return { width, height };
  }
  return null;
}

/**
 * Strictly validates an uploaded raster image buffer or base64/dataUrl payload.
 * Only PNG, JPEG, and WebP are accepted (magic bytes verified); SVG/HTML/XML/GIF are rejected.
 */
export function validateRasterImage({ dataUrl = null, dataBase64 = null, buffer = null } = {}) {
  let rawBuf = null;
  if (Buffer.isBuffer(buffer)) {
    rawBuf = buffer;
  } else {
    let b64 = typeof dataBase64 === 'string' ? dataBase64.trim() : '';
    if (!b64 && typeof dataUrl === 'string') {
      const m = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
      if (!m) {
        throw new ApiError(415, 'UNSUPPORTED_IMAGE_TYPE', 'PNG, JPEG, WebP 형식의 이미지만 업로드할 수 있습니다.');
      }
      b64 = m[2];
    }
    if (!b64) {
      throw new ApiError(400, 'EMPTY_IMAGE', '업로드할 이미지 데이터가 비어 있습니다.');
    }
    const cleanB64 = b64.replace(/\s+/g, '');
    if (cleanB64.length > Math.ceil((MAX_UGC_MEDIA_BYTES * 4) / 3) + 64) {
      throw new ApiError(413, 'IMAGE_TOO_LARGE', '이미지는 최대 5MB까지 업로드할 수 있습니다.');
    }
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleanB64)) {
      throw new ApiError(400, 'INVALID_IMAGE_ENCODING', '이미지 인코딩 형식이 올바르지 않습니다.');
    }
    rawBuf = Buffer.from(cleanB64, 'base64');
  }

  if (!rawBuf || rawBuf.length < 12) {
    throw new ApiError(400, 'INVALID_IMAGE', '유효한 이미지 파일이 아닙니다.');
  }
  if (rawBuf.length > MAX_UGC_MEDIA_BYTES) {
    throw new ApiError(413, 'IMAGE_TOO_LARGE', '이미지는 최대 5MB까지 업로드할 수 있습니다.');
  }

  // Reject SVG / XML / HTML payloads explicitly
  const headAscii = rawBuf.subarray(0, 64).toString('utf8').trimStart().toLowerCase();
  if (headAscii.startsWith('<svg') || headAscii.startsWith('<?xml') || headAscii.startsWith('<!doctype') || headAscii.startsWith('<html')) {
    throw new ApiError(415, 'UNSUPPORTED_IMAGE_TYPE', '보안상 SVG/HTML은 허용되지 않습니다. PNG, JPEG, WebP 이미지를 선택해 주세요.');
  }

  let ext = null;
  let dims = null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (rawBuf.length >= 24
      && rawBuf[0] === 0x89 && rawBuf[1] === 0x50 && rawBuf[2] === 0x4e && rawBuf[3] === 0x47
      && rawBuf[4] === 0x0d && rawBuf[5] === 0x0a && rawBuf[6] === 0x1a && rawBuf[7] === 0x0a) {
    ext = 'png';
    dims = parsePngDimensions(rawBuf);
  }
  // JPEG: FF D8 FF
  else if (rawBuf[0] === 0xff && rawBuf[1] === 0xd8 && rawBuf[2] === 0xff) {
    ext = 'jpg';
    dims = parseJpegDimensions(rawBuf);
  }
  // WebP: RIFF....WEBP
  else if (rawBuf.length >= 16
      && rawBuf.subarray(0, 4).toString('ascii') === 'RIFF'
      && rawBuf.subarray(8, 12).toString('ascii') === 'WEBP') {
    ext = 'webp';
    dims = parseWebpDimensions(rawBuf);
  } else {
    throw new ApiError(415, 'UNSUPPORTED_IMAGE_TYPE', 'PNG, JPEG, WebP 이미지만 업로드할 수 있습니다.');
  }

  if (dims && (dims.width <= 0 || dims.height <= 0 || dims.width > 8192 || dims.height > 8192)) {
    throw new ApiError(422, 'INVALID_IMAGE_DIMENSIONS', '이미지 해상도는 1×1 ~ 8192×8192 범위여야 합니다.');
  }

  const sha256 = crypto.createHash('sha256').update(rawBuf).digest('hex');
  return {
    buffer: rawBuf,
    ext,
    mimeType: MIME_BY_EXT[ext],
    bytes: rawBuf.length,
    sha256,
    width: dims?.width ?? null,
    height: dims?.height ?? null,
    filename: `${sha256.slice(0, 24)}.${ext}`
  };
}

function cleanStr(val, maxLen) {
  if (typeof val !== 'string') return '';
  return val.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').trim().slice(0, maxLen);
}

function safeJsonParse(raw, fallback = null) {
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

function ownerKeysForIdentities(identities) {
  const keys = new Set();
  for (const row of identities || []) {
    if (!row?.provider || !row?.subject) continue;
    let iss = null;
    if (row.provider === 'google') iss = 'https://accounts.google.com';
    else if (row.provider === 'email') iss = 'https://playhub.local/auth/email';
    else if (row.provider === 'naver') iss = 'https://playhub.local/auth/naver';
    if (!iss) continue;
    try {
      keys.add(forgeAccountKey({ iss, sub: row.subject }));
    } catch {}
  }
  return [...keys];
}

function resolveMediaUrl(rawPath, artifactBaseUrl, ugcOrigin) {
  const clean = typeof rawPath === 'string' ? rawPath.trim() : '';
  if (!clean || clean.includes('..')) return '';
  if (/^\/(?:ugc-media|live-games|play-ugc|games)\//.test(clean)) return clean;
  if (/^https?:\/\//i.test(clean)) return clean;
  const rawBase = String(artifactBaseUrl || '').replace(/\/?$/, '/');
  const base = ugcOrigin && rawBase.startsWith('/') ? `${ugcOrigin}${rawBase}` : rawBase;
  return base ? `${base}${clean}` : clean;
}

function toAdminPreviewUrl(publicUrl) {
  if (typeof publicUrl === 'string' && publicUrl.startsWith('/ugc-media/')) {
    return '/api/admin' + publicUrl;
  }
  return publicUrl;
}

export function createUgcMedia({
  config = {},
  db,
  requireSession,
  hasAdminPrivilege = () => false,
  now = Date.now,
  audit = () => {},
  ugcOrigin = null
}) {
  const mediaRoot = path.resolve(config.dataDir, 'ugc-media');

  db.exec(`
    CREATE TABLE IF NOT EXISTS ugc_game_media (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('cover', 'screenshot')),
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      bytes INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      width INTEGER,
      height INTEGER,
      sort_order INTEGER NOT NULL DEFAULT 0,
      uploaded_by TEXT NOT NULL,
      act_as_owner_id TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ugc_game_media_game ON ugc_game_media(game_id, role, sort_order ASC, created_at DESC);
    CREATE INDEX IF NOT EXISTS ugc_game_media_owner ON ugc_game_media(owner_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS admin_creator_impersonations (
      session_hash TEXT PRIMARY KEY,
      actor_type TEXT NOT NULL CHECK(actor_type IN ('admin_console', 'public_admin')),
      admin_actor TEXT NOT NULL,
      creator_id TEXT NOT NULL REFERENCES users(id),
      started_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  function hasTable(tableName) {
    return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(tableName));
  }

  function resolveCreatorProfile(creatorId) {
    if (typeof creatorId !== 'string' || !creatorId.trim()) return null;
    const user = db.prepare("SELECT id, kind, display_name, created_at FROM users WHERE id=? AND kind='registered'").get(creatorId.trim());
    if (!user) return null;
    const idRows = db.prepare('SELECT provider, subject FROM identities WHERE user_id=? ORDER BY provider ASC').all(user.id);
    const providers = [...new Set(idRows.map(r => r.provider))];
    const ownerKeys = ownerKeysForIdentities(idRows);
    const pubs = listPublicationsForCreator({ id: user.id, ownerKeys });
    let submissionCount = 0;
    if (hasTable('creator_submissions')) {
      submissionCount = db.prepare('SELECT COUNT(*) AS n FROM creator_submissions WHERE owner_id=?').get(user.id)?.n || 0;
    }
    const mediaCount = db.prepare('SELECT COUNT(*) AS n FROM ugc_game_media WHERE owner_id=?').get(user.id)?.n || 0;
    return {
      id: user.id,
      displayName: user.display_name || `크리에이터-${user.id.slice(0, 6)}`,
      providers,
      ownerKeys,
      publicationCount: pubs.length,
      submissionCount,
      mediaCount,
      createdAt: new Date(user.created_at).toISOString()
    };
  }

  function publicCreatorSummary(profile) {
    if (!profile) return null;
    return {
      id: profile.id,
      displayName: profile.displayName,
      providers: profile.providers,
      publicationCount: profile.publicationCount,
      submissionCount: profile.submissionCount,
      mediaCount: profile.mediaCount,
      createdAt: profile.createdAt
    };
  }

  function listAllCreators() {
    const users = db.prepare("SELECT id FROM users WHERE kind='registered' ORDER BY created_at DESC, id ASC LIMIT 200").all();
    const list = [];
    for (const u of users) {
      const profile = resolveCreatorProfile(u.id);
      if (profile) list.push(publicCreatorSummary(profile));
    }
    list.sort((a, b) => (b.publicationCount - a.publicationCount) || (b.submissionCount - a.submissionCount) || String(b.createdAt).localeCompare(String(a.createdAt)));
    return list;
  }

  function listPublicationsForCreator(creator) {
    if (!hasTable('hub_publications')) return [];
    const keys = creator.ownerKeys || [];
    if (!keys.length) {
      return db.prepare('SELECT * FROM hub_publications WHERE owner_id=? ORDER BY updated_at DESC, game_id ASC').all(creator.id);
    }
    const placeholders = keys.map(() => '?').join(',');
    return db.prepare(`SELECT * FROM hub_publications WHERE owner_id=? OR owner_key IN (${placeholders}) ORDER BY updated_at DESC, game_id ASC`)
      .all(creator.id, ...keys);
  }

  function findOwnedPublication(creator, gameId) {
    if (!GAME_ID_RE.test(gameId || '') || !hasTable('hub_publications')) {
      throw new ApiError(404, 'GAME_NOT_FOUND', '게임을 찾을 수 없습니다.');
    }
    const pub = db.prepare('SELECT * FROM hub_publications WHERE game_id=?').get(gameId);
    if (!pub) throw new ApiError(404, 'GAME_NOT_FOUND', '게임을 찾을 수 없습니다.');
    const ownsById = pub.owner_id === creator.id;
    const ownsByKey = (creator.ownerKeys || []).includes(pub.owner_key);
    if (!ownsById && !ownsByKey) {
      throw new ApiError(404, 'GAME_NOT_FOUND', '해당 크리에이터가 소유한 UGC 게임을 찾을 수 없습니다.');
    }
    return pub;
  }

  function listGameMediaRows(gameId) {
    return db.prepare('SELECT * FROM ugc_game_media WHERE game_id=? ORDER BY role ASC, sort_order ASC, created_at DESC').all(gameId);
  }

  function formatCreatorGame(pub, { adminPreview = false } = {}) {
    const manifest = safeJsonParse(pub.manifest_json, {}) || {};
    const deployProfile = safeJsonParse(pub.deploy_profile_json, null);
    const mediaMeta = manifest.media && typeof manifest.media === 'object' ? manifest.media : {};
    const rawCover = typeof mediaMeta.cover === 'string' ? mediaMeta.cover.trim() : '';
    const rawDefaultCover = typeof mediaMeta.defaultCover === 'string' ? mediaMeta.defaultCover.trim() : '';
    const rawScreenshots = Array.isArray(mediaMeta.screenshots)
      ? mediaMeta.screenshots.filter(s => typeof s === 'string' && s.trim() && !s.includes('..')).map(s => s.trim())
      : [];

    const coverUrl = resolveMediaUrl(rawCover, pub.artifact_base_url, ugcOrigin);
    const defaultCoverUrl = resolveMediaUrl(rawDefaultCover, pub.artifact_base_url, ugcOrigin);
    const screenshots = rawScreenshots.map(s => {
      const publicUrl = resolveMediaUrl(s, pub.artifact_base_url, ugcOrigin);
      return adminPreview ? toAdminPreviewUrl(publicUrl) : publicUrl;
    });

    const assetRows = listGameMediaRows(pub.game_id);
    const mediaAssets = assetRows.map(row => {
      const publicUrl = `/ugc-media/${row.game_id}/${row.filename}`;
      const adminUrl = `/api/admin/ugc-media/${row.game_id}/${row.filename}`;
      return {
        id: row.id,
        gameId: row.game_id,
        role: row.role,
        filename: row.filename,
        mimeType: row.mime_type,
        bytes: row.bytes,
        width: row.width,
        height: row.height,
        sortOrder: row.sort_order,
        publicUrl,
        adminUrl,
        url: adminPreview ? adminUrl : publicUrl,
        isActiveCover: rawCover === publicUrl,
        isActiveScreenshot: rawScreenshots.includes(publicUrl),
        uploadedBy: row.uploaded_by,
        actAsOwnerId: row.act_as_owner_id || null,
        createdAt: new Date(row.created_at).toISOString()
      };
    });

    const ownerRow = db.prepare('SELECT display_name FROM users WHERE id=?').get(pub.owner_id);
    const rawBaseUrl = String(pub.artifact_base_url || '');
    const artifactBaseUrl = ugcOrigin && rawBaseUrl.startsWith('/') ? `${ugcOrigin}${rawBaseUrl}` : rawBaseUrl;
    const titleObj = manifest.title && typeof manifest.title === 'object' ? manifest.title : { ko: String(manifest.title || pub.game_id), en: String(manifest.title || pub.game_id) };
    const summaryObj = manifest.summary && typeof manifest.summary === 'object' ? manifest.summary : { ko: String(manifest.summary || ''), en: String(manifest.summary || '') };
    const instructionsObj = manifest.instructions && typeof manifest.instructions === 'object' ? manifest.instructions : { ko: String(manifest.instructions || ''), en: String(manifest.instructions || '') };

    return {
      gameId: pub.game_id,
      ownerId: pub.owner_id,
      ownerName: ownerRow?.display_name || null,
      projectId: pub.project_id,
      activeReleaseId: pub.active_release_id,
      status: pub.status,
      visibility: pub.visibility,
      deployMode: pub.deploy_mode,
      title: titleObj.ko || titleObj.en || pub.game_id,
      titleLocalized: titleObj,
      summary: summaryObj.ko || summaryObj.en || '',
      summaryLocalized: summaryObj,
      instructions: instructionsObj.ko || instructionsObj.en || '',
      instructionsLocalized: instructionsObj,
      tags: Array.isArray(manifest.tags) ? manifest.tags : ['arcade'],
      entryUrl: `${artifactBaseUrl}index.html`,
      coverUrl: adminPreview ? toAdminPreviewUrl(coverUrl) : coverUrl,
      publicCoverUrl: coverUrl,
      defaultCoverUrl: adminPreview ? toAdminPreviewUrl(defaultCoverUrl) : defaultCoverUrl,
      hasCustomCover: rawCover.startsWith('/ugc-media/'),
      screenshots,
      publicScreenshots: rawScreenshots.map(s => resolveMediaUrl(s, pub.artifact_base_url, ugcOrigin)),
      mediaAssets,
      deployProfile,
      casVersion: pub.cas_version,
      publishedAt: new Date(pub.published_at).toISOString(),
      updatedAt: new Date(pub.updated_at).toISOString()
    };
  }

  function listCreatorSubmissionsSummary(creator) {
    if (!hasTable('creator_submissions')) return [];
    const keys = creator.ownerKeys || [];
    const rows = keys.length
      ? db.prepare(`SELECT id, project_id, release_id, title, description, game_slug, status, publication_status, published_game_id, updated_at
          FROM creator_submissions WHERE owner_id=? OR owner_key IN (${keys.map(() => '?').join(',')})
          ORDER BY updated_at DESC, id DESC LIMIT 50`).all(creator.id, ...keys)
      : db.prepare(`SELECT id, project_id, release_id, title, description, game_slug, status, publication_status, published_game_id, updated_at
          FROM creator_submissions WHERE owner_id=? ORDER BY updated_at DESC, id DESC LIMIT 50`).all(creator.id);
    return rows.map(r => ({
      id: r.id,
      projectId: r.project_id,
      releaseId: r.release_id,
      title: r.title,
      description: r.description,
      gameSlug: r.game_slug || null,
      status: r.status,
      publicationStatus: r.publication_status || 'unpublished',
      publishedGameId: r.published_game_id || null,
      updatedAt: new Date(r.updated_at).toISOString()
    }));
  }

  function cleanupUnreferencedFile(gameId, filename) {
    if (!GAME_ID_RE.test(gameId || '') || !MEDIA_FILENAME_RE.test(filename || '')) return;
    const stillUsed = db.prepare('SELECT 1 FROM ugc_game_media WHERE game_id=? AND filename=? LIMIT 1').get(gameId, filename);
    if (stillUsed) return;
    const full = path.resolve(mediaRoot, gameId, filename);
    if (!full.startsWith(mediaRoot + path.sep)) return;
    try { if (fs.existsSync(full)) fs.unlinkSync(full); } catch {}
  }

  function writeMediaFileAtomic(gameId, filename, buffer) {
    const dir = path.resolve(mediaRoot, gameId);
    if (!dir.startsWith(mediaRoot + path.sep)) {
      throw new ApiError(400, 'INVALID_GAME_ID');
    }
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const dest = path.resolve(dir, filename);
    if (!dest.startsWith(dir + path.sep)) {
      throw new ApiError(400, 'INVALID_MEDIA_FILENAME');
    }
    if (fs.existsSync(dest)) return dest;
    const tmp = `${dest}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, buffer);
    try {
      fs.renameSync(tmp, dest);
    } catch (err) {
      try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch {}
      if (!fs.existsSync(dest)) throw err;
    }
    return dest;
  }

  function serveMediaFile(req, res, gameId, filename) {
    if (!['GET', 'HEAD'].includes(req.method || 'GET')) {
      throw new ApiError(405, 'METHOD_NOT_ALLOWED');
    }
    if (!GAME_ID_RE.test(gameId || '') || !MEDIA_FILENAME_RE.test(filename || '')) {
      throw new ApiError(404, 'MEDIA_NOT_FOUND');
    }
    const row = db.prepare('SELECT mime_type, bytes FROM ugc_game_media WHERE game_id=? AND filename=? LIMIT 1').get(gameId, filename);
    if (!row) throw new ApiError(404, 'MEDIA_NOT_FOUND');
    const full = path.resolve(mediaRoot, gameId, filename);
    if (!full.startsWith(mediaRoot + path.sep) || !fs.existsSync(full)) {
      throw new ApiError(404, 'MEDIA_NOT_FOUND');
    }
    const stat = fs.lstatSync(full);
    if (!stat.isFile() || stat.isSymbolicLink()) {
      throw new ApiError(404, 'MEDIA_NOT_FOUND');
    }
    const headers = {
      'Content-Type': row.mime_type || MIME_BY_EXT[path.extname(filename).slice(1).toLowerCase()] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Referrer-Policy': 'no-referrer'
    };
    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    const stream = fs.createReadStream(full);
    stream.on('error', () => { if (!res.writableEnded) res.destroy(); });
    stream.pipe(res);
    return true;
  }

  function recordPubHistory(gameId, releaseId, action, actorLabel, reason, casVersion, stamp, manifestJson, deployProfileJson, artifactSha256) {
    if (!hasTable('hub_publication_history')) return;
    db.prepare(`INSERT INTO hub_publication_history
      (id, game_id, from_release_id, to_release_id, action, actor_id, reason, cas_version, created_at, manifest_json, deploy_profile_json, artifact_sha256)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(uid(), gameId, releaseId, releaseId, action, actorLabel, reason, casVersion, stamp, manifestJson, deployProfileJson, artifactSha256);
  }

  function uploadGameMedia({ creator, gameId, body, actorLabel, actAsOwnerId = null, adminPreview = false }) {
    const pub = findOwnedPublication(creator, gameId);
    const role = body?.role === 'screenshot' ? 'screenshot' : 'cover';
    const setAsCover = role === 'cover' ? (body?.setAsCover !== false) : (body?.setAsCover === true);
    const validated = validateRasterImage({ dataUrl: body?.dataUrl, dataBase64: body?.dataBase64 });

    const existingCount = db.prepare('SELECT COUNT(*) AS n FROM ugc_game_media WHERE game_id=?').get(gameId)?.n || 0;
    if (existingCount >= MAX_UGC_ASSETS_PER_GAME) {
      throw new ApiError(409, 'MEDIA_LIMIT_EXCEEDED', `게임당 최대 ${MAX_UGC_ASSETS_PER_GAME}개의 이미지를 보관할 수 있습니다. 기존 이미지를 삭제한 뒤 다시 업로드해 주세요.`);
    }

    writeMediaFileAtomic(gameId, validated.filename, validated.buffer);

    const result = transaction(db, () => {
      const freshPub = findOwnedPublication(creator, gameId);
      const manifest = safeJsonParse(freshPub.manifest_json, {}) || {};
      const media = manifest.media && typeof manifest.media === 'object' ? { ...manifest.media } : {};
      const publicUrl = `/ugc-media/${gameId}/${validated.filename}`;
      const stamp = now();

      if (typeof media.cover === 'string' && media.cover && !media.cover.startsWith('/ugc-media/') && !media.defaultCover) {
        media.defaultCover = media.cover;
      }

      const assetId = uid();
      const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM ugc_game_media WHERE game_id=? AND role=?').get(gameId, role)?.m ?? -1;
      db.prepare(`INSERT INTO ugc_game_media
        (id, game_id, owner_id, role, filename, mime_type, bytes, sha256, width, height, sort_order, uploaded_by, act_as_owner_id, created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(assetId, gameId, freshPub.owner_id, role, validated.filename, validated.mimeType, validated.bytes, validated.sha256,
          validated.width, validated.height, maxOrder + 1, actorLabel, actAsOwnerId, stamp);

      if (setAsCover) {
        media.cover = publicUrl;
      }
      if (role === 'screenshot') {
        const shots = Array.isArray(media.screenshots) ? media.screenshots.filter(s => typeof s === 'string' && s.trim()) : [];
        if (!shots.includes(publicUrl)) {
          if (shots.length >= MAX_UGC_SCREENSHOTS) {
            throw new ApiError(409, 'SCREENSHOT_LIMIT_EXCEEDED', `스크린샷은 최대 ${MAX_UGC_SCREENSHOTS}장까지 등록할 수 있습니다.`);
          }
          shots.push(publicUrl);
        }
        media.screenshots = shots;
      }

      manifest.media = media;
      manifest.updatedOn = new Date(stamp).toISOString().slice(0, 10);
      const nextManifestJson = JSON.stringify(manifest);
      const nextCas = freshPub.cas_version + 1;
      const updated = db.prepare('UPDATE hub_publications SET manifest_json=?, cas_version=?, updated_at=? WHERE game_id=? AND cas_version=?')
        .run(nextManifestJson, nextCas, stamp, gameId, freshPub.cas_version);
      if (updated.changes !== 1) throw new ApiError(409, 'PUBLICATION_CAS_CONFLICT');

      recordPubHistory(gameId, freshPub.active_release_id, 'media_update', actorLabel,
        actAsOwnerId ? `admin act-as-creator (${actAsOwnerId}) uploaded ${role}` : `creator uploaded ${role}`,
        nextCas, stamp, nextManifestJson, freshPub.deploy_profile_json, freshPub.artifact_sha256);

      audit('ugc_game_media_uploaded', gameId, {
        actor: actorLabel,
        ownerId: freshPub.owner_id,
        ...(actAsOwnerId ? { actAsCreatorId: actAsOwnerId } : {}),
        assetId,
        role,
        setAsCover,
        filename: validated.filename,
        bytes: validated.bytes,
        sha256Prefix: validated.sha256.slice(0, 16)
      });

      const updatedPub = db.prepare('SELECT * FROM hub_publications WHERE game_id=?').get(gameId);
      const game = formatCreatorGame(updatedPub, { adminPreview });
      const asset = game.mediaAssets.find(a => a.id === assetId) || null;
      return { game, asset };
    });

    return result;
  }

  function updateGameMediaSelection({ creator, gameId, body, actorLabel, actAsOwnerId = null, adminPreview = false }) {
    findOwnedPublication(creator, gameId);
    return transaction(db, () => {
      const freshPub = findOwnedPublication(creator, gameId);
      const manifest = safeJsonParse(freshPub.manifest_json, {}) || {};
      const media = manifest.media && typeof manifest.media === 'object' ? { ...manifest.media } : {};
      const assets = listGameMediaRows(gameId);
      const assetById = new Map(assets.map(a => [a.id, a]));
      const stamp = now();
      let changed = false;

      if (body?.resetCoverToDefault === true) {
        media.cover = typeof media.defaultCover === 'string' ? media.defaultCover : '';
        changed = true;
      } else if (typeof body?.coverAssetId === 'string' && body.coverAssetId.trim()) {
        const asset = assetById.get(body.coverAssetId.trim());
        if (!asset) throw new ApiError(404, 'MEDIA_ASSET_NOT_FOUND', '선택한 이미지를 찾을 수 없습니다.');
        if (typeof media.cover === 'string' && media.cover && !media.cover.startsWith('/ugc-media/') && !media.defaultCover) {
          media.defaultCover = media.cover;
        }
        media.cover = `/ugc-media/${gameId}/${asset.filename}`;
        changed = true;
      }

      if (Array.isArray(body?.screenshotAssetIds)) {
        if (body.screenshotAssetIds.length > MAX_UGC_SCREENSHOTS) {
          throw new ApiError(400, 'SCREENSHOT_LIMIT_EXCEEDED', `스크린샷은 최대 ${MAX_UGC_SCREENSHOTS}장까지 선택할 수 있습니다.`);
        }
        const nextShots = [];
        const seenUrls = new Set();
        for (let i = 0; i < body.screenshotAssetIds.length; i++) {
          const id = String(body.screenshotAssetIds[i] || '').trim();
          const asset = assetById.get(id);
          if (!asset) throw new ApiError(404, 'MEDIA_ASSET_NOT_FOUND', '선택한 스크린샷 이미지를 찾을 수 없습니다.');
          const url = `/ugc-media/${gameId}/${asset.filename}`;
          if (!seenUrls.has(url)) {
            seenUrls.add(url);
            nextShots.push(url);
            db.prepare('UPDATE ugc_game_media SET sort_order=? WHERE id=?').run(i, asset.id);
          }
        }
        media.screenshots = nextShots;
        changed = true;
      }

      if (!changed) {
        throw new ApiError(400, 'NO_MEDIA_CHANGES', '변경할 이미지 항목을 지정해 주세요.');
      }

      manifest.media = media;
      manifest.updatedOn = new Date(stamp).toISOString().slice(0, 10);
      const nextManifestJson = JSON.stringify(manifest);
      const nextCas = freshPub.cas_version + 1;
      const updated = db.prepare('UPDATE hub_publications SET manifest_json=?, cas_version=?, updated_at=? WHERE game_id=? AND cas_version=?')
        .run(nextManifestJson, nextCas, stamp, gameId, freshPub.cas_version);
      if (updated.changes !== 1) throw new ApiError(409, 'PUBLICATION_CAS_CONFLICT');

      recordPubHistory(gameId, freshPub.active_release_id, 'media_update', actorLabel,
        actAsOwnerId ? `admin act-as-creator (${actAsOwnerId}) updated media selection` : 'creator updated media selection',
        nextCas, stamp, nextManifestJson, freshPub.deploy_profile_json, freshPub.artifact_sha256);

      audit('ugc_game_media_updated', gameId, {
        actor: actorLabel,
        ownerId: freshPub.owner_id,
        ...(actAsOwnerId ? { actAsCreatorId: actAsOwnerId } : {}),
        cover: media.cover || '',
        screenshotCount: Array.isArray(media.screenshots) ? media.screenshots.length : 0
      });

      return { game: formatCreatorGame(db.prepare('SELECT * FROM hub_publications WHERE game_id=?').get(gameId), { adminPreview }) };
    });
  }

  function deleteGameMedia({ creator, gameId, assetId, actorLabel, actAsOwnerId = null, adminPreview = false }) {
    if (!ASSET_ID_RE.test(assetId || '')) throw new ApiError(404, 'MEDIA_ASSET_NOT_FOUND');
    findOwnedPublication(creator, gameId);
    let removedFilename = null;
    const result = transaction(db, () => {
      const freshPub = findOwnedPublication(creator, gameId);
      const row = db.prepare('SELECT * FROM ugc_game_media WHERE id=? AND game_id=?').get(assetId, gameId);
      if (!row) throw new ApiError(404, 'MEDIA_ASSET_NOT_FOUND', '삭제할 이미지를 찾을 수 없습니다.');
      removedFilename = row.filename;
      const publicUrl = `/ugc-media/${gameId}/${row.filename}`;
      db.prepare('DELETE FROM ugc_game_media WHERE id=?').run(assetId);

      const manifest = safeJsonParse(freshPub.manifest_json, {}) || {};
      const media = manifest.media && typeof manifest.media === 'object' ? { ...manifest.media } : {};
      const stillReferenced = Boolean(db.prepare('SELECT 1 FROM ugc_game_media WHERE game_id=? AND filename=? LIMIT 1').get(gameId, row.filename));

      if (!stillReferenced && media.cover === publicUrl) {
        const fallbackCover = db.prepare("SELECT filename FROM ugc_game_media WHERE game_id=? AND role='cover' ORDER BY created_at DESC LIMIT 1").get(gameId);
        media.cover = fallbackCover ? `/ugc-media/${gameId}/${fallbackCover.filename}` : (typeof media.defaultCover === 'string' ? media.defaultCover : '');
      }
      if (!stillReferenced && Array.isArray(media.screenshots)) {
        media.screenshots = media.screenshots.filter(s => s !== publicUrl);
      }

      const stamp = now();
      manifest.media = media;
      manifest.updatedOn = new Date(stamp).toISOString().slice(0, 10);
      const nextManifestJson = JSON.stringify(manifest);
      const nextCas = freshPub.cas_version + 1;
      const updated = db.prepare('UPDATE hub_publications SET manifest_json=?, cas_version=?, updated_at=? WHERE game_id=? AND cas_version=?')
        .run(nextManifestJson, nextCas, stamp, gameId, freshPub.cas_version);
      if (updated.changes !== 1) throw new ApiError(409, 'PUBLICATION_CAS_CONFLICT');

      audit('ugc_game_media_deleted', gameId, {
        actor: actorLabel,
        ownerId: freshPub.owner_id,
        ...(actAsOwnerId ? { actAsCreatorId: actAsOwnerId } : {}),
        assetId,
        filename: row.filename
      });

      return { game: formatCreatorGame(db.prepare('SELECT * FROM hub_publications WHERE game_id=?').get(gameId), { adminPreview }) };
    });
    if (removedFilename) cleanupUnreferencedFile(gameId, removedFilename);
    return result;
  }

  function updateGameMetadata({ creator, gameId, body, actorLabel, actAsOwnerId = null, allowStatus = false, adminPreview = false }) {
    findOwnedPublication(creator, gameId);
    return transaction(db, () => {
      const freshPub = findOwnedPublication(creator, gameId);
      const manifest = safeJsonParse(freshPub.manifest_json, {}) || {};
      let nextVisibility = freshPub.visibility;
      let nextStatus = freshPub.status;
      let nextUnpublishedBy = freshPub.unpublished_by;
      let changed = false;

      if (body?.title !== undefined) {
        if (typeof body.title === 'string') {
          const t = cleanStr(body.title, 80);
          if (!t) throw new ApiError(422, 'INVALID_TITLE', '게임 제목을 입력해 주세요.');
          manifest.title = { ...(typeof manifest.title === 'object' ? manifest.title : {}), ko: t, en: cleanStr(manifest.title?.en, 80) || t };
        } else if (body.title && typeof body.title === 'object') {
          const ko = cleanStr(body.title.ko, 80);
          const en = cleanStr(body.title.en, 80);
          if (!ko && !en) throw new ApiError(422, 'INVALID_TITLE', '게임 제목을 입력해 주세요.');
          manifest.title = { ...(typeof manifest.title === 'object' ? manifest.title : {}), ko: ko || en, en: en || ko };
        } else {
          throw new ApiError(422, 'INVALID_TITLE');
        }
        changed = true;
      }

      if (body?.summary !== undefined) {
        if (typeof body.summary === 'string') {
          const s = cleanStr(body.summary, 240);
          manifest.summary = { ...(typeof manifest.summary === 'object' ? manifest.summary : {}), ko: s, en: cleanStr(manifest.summary?.en, 240) || s };
        } else if (body.summary && typeof body.summary === 'object') {
          const ko = cleanStr(body.summary.ko, 240);
          const en = cleanStr(body.summary.en, 240);
          manifest.summary = { ...(typeof manifest.summary === 'object' ? manifest.summary : {}), ko: ko || en, en: en || ko };
        } else {
          throw new ApiError(422, 'INVALID_SUMMARY');
        }
        changed = true;
      }

      if (body?.instructions !== undefined) {
        if (typeof body.instructions === 'string') {
          const ins = cleanStr(body.instructions, 600);
          manifest.instructions = { ...(typeof manifest.instructions === 'object' ? manifest.instructions : {}), ko: ins, en: cleanStr(manifest.instructions?.en, 600) || ins };
        } else if (body.instructions && typeof body.instructions === 'object') {
          const ko = cleanStr(body.instructions.ko, 600);
          const en = cleanStr(body.instructions.en, 600);
          manifest.instructions = { ...(typeof manifest.instructions === 'object' ? manifest.instructions : {}), ko: ko || en, en: en || ko };
        } else {
          throw new ApiError(422, 'INVALID_INSTRUCTIONS');
        }
        changed = true;
      }

      if (body?.tags !== undefined) {
        if (!Array.isArray(body.tags)) throw new ApiError(422, 'INVALID_TAGS');
        const cleanedTags = [...new Set(body.tags.map(t => cleanStr(String(t || ''), 24).toLowerCase().replace(/[^a-z0-9-]/g, '')).filter(Boolean))].slice(0, 6);
        manifest.tags = cleanedTags.length ? cleanedTags : ['arcade'];
        changed = true;
      }

      if (body?.visibility !== undefined) {
        if (!VISIBILITIES.has(body.visibility)) throw new ApiError(422, 'INVALID_VISIBILITY');
        nextVisibility = body.visibility;
        if (manifest.seo && typeof manifest.seo === 'object') {
          manifest.seo.indexable = nextVisibility === 'public';
        }
        changed = true;
      }

      if (body?.status !== undefined) {
        if (!allowStatus && freshPub.status === 'suspended') {
          throw new ApiError(403, 'PUBLICATION_SUSPENDED_BY_ADMIN');
        }
        if (!PUB_STATUSES.has(body.status)) throw new ApiError(422, 'INVALID_PUBLICATION_STATUS');
        if (!allowStatus && freshPub.status === 'unpublished' && freshPub.unpublished_by === 'admin' && body.status === 'published') {
          throw new ApiError(403, 'PUBLICATION_UNPUBLISHED_BY_ADMIN', '운영자가 비공개 처리한 게임은 제작자가 공개로 바꿀 수 없습니다.');
        }
        nextStatus = body.status;
        nextUnpublishedBy = nextStatus === 'unpublished' ? (actAsOwnerId ? 'admin' : 'creator') : null;
        changed = true;
      }

      if (!changed) throw new ApiError(400, 'NO_METADATA_CHANGES', '변경할 항목이 없습니다.');

      const stamp = now();
      manifest.updatedOn = new Date(stamp).toISOString().slice(0, 10);
      if (manifest.seo && typeof manifest.seo === 'object') {
        manifest.seo.title = `${manifest.title?.ko || gameId} | PlayHub`;
        manifest.seo.description = manifest.summary?.ko || '';
      }
      const nextManifestJson = JSON.stringify(manifest);
      const nextCas = freshPub.cas_version + 1;
      const updated = db.prepare('UPDATE hub_publications SET visibility=?, status=?, unpublished_by=?, manifest_json=?, cas_version=?, updated_at=? WHERE game_id=? AND cas_version=?')
        .run(nextVisibility, nextStatus, nextUnpublishedBy, nextManifestJson, nextCas, stamp, gameId, freshPub.cas_version);
      if (updated.changes !== 1) throw new ApiError(409, 'PUBLICATION_CAS_CONFLICT');

      recordPubHistory(gameId, freshPub.active_release_id, 'metadata_update', actorLabel,
        actAsOwnerId ? `admin act-as-creator (${actAsOwnerId}) edited metadata` : 'creator edited metadata',
        nextCas, stamp, nextManifestJson, freshPub.deploy_profile_json, freshPub.artifact_sha256);

      audit('ugc_game_metadata_updated', gameId, {
        actor: actorLabel,
        ownerId: freshPub.owner_id,
        ...(actAsOwnerId ? { actAsCreatorId: actAsOwnerId } : {}),
        visibility: nextVisibility,
        status: nextStatus
      });

      return { game: formatCreatorGame(db.prepare('SELECT * FROM hub_publications WHERE game_id=?').get(gameId), { adminPreview }) };
    });
  }

  function getImpersonation(sessionHash) {
    if (!sessionHash) return null;
    const row = db.prepare('SELECT * FROM admin_creator_impersonations WHERE session_hash=?').get(sessionHash);
    if (!row) return null;
    const creator = resolveCreatorProfile(row.creator_id);
    if (!creator) {
      db.prepare('DELETE FROM admin_creator_impersonations WHERE session_hash=?').run(sessionHash);
      return null;
    }
    return {
      active: true,
      actorType: row.actor_type,
      adminActor: row.admin_actor,
      creator,
      startedAt: new Date(row.started_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString()
    };
  }

  function setImpersonation({ sessionHash, actorType, adminActor, creatorId }) {
    const creator = resolveCreatorProfile(creatorId);
    if (!creator) {
      throw new ApiError(404, 'CREATOR_NOT_FOUND', '선택한 크리에이터 계정을 찾을 수 없습니다.');
    }
    const stamp = now();
    db.prepare(`INSERT INTO admin_creator_impersonations(session_hash, actor_type, admin_actor, creator_id, started_at, updated_at)
      VALUES(?,?,?,?,?,?)
      ON CONFLICT(session_hash) DO UPDATE SET actor_type=excluded.actor_type, admin_actor=excluded.admin_actor, creator_id=excluded.creator_id, updated_at=excluded.updated_at`)
      .run(sessionHash, actorType, adminActor, creator.id, stamp, stamp);
    audit('admin_impersonate_creator_start', creator.id, {
      admin: adminActor,
      actorType,
      actAsCreatorId: creator.id,
      creatorDisplayName: creator.displayName
    });
    return getImpersonation(sessionHash);
  }

  function clearImpersonation(sessionHash, adminActor = null) {
    if (!sessionHash) return false;
    const existing = db.prepare('SELECT * FROM admin_creator_impersonations WHERE session_hash=?').get(sessionHash);
    if (!existing) return false;
    db.prepare('DELETE FROM admin_creator_impersonations WHERE session_hash=?').run(sessionHash);
    audit('admin_impersonate_creator_stop', existing.creator_id, {
      admin: adminActor || existing.admin_actor,
      actorType: existing.actor_type,
      actAsCreatorId: existing.creator_id
    });
    return true;
  }

  function requireRegisteredUser(req) {
    const session = requireSession(req, 'public');
    if (req.headers.authorization) throw new ApiError(401, 'REGISTERED_LOGIN_REQUIRED', '등록된 계정 로그인이 필요합니다.');
    if (!session?.principal_id || session.traffic_type === 'qa') {
      throw new ApiError(401, 'REGISTERED_LOGIN_REQUIRED', '등록된 계정으로 로그인한 뒤 이용할 수 있습니다.');
    }
    const creator = resolveCreatorProfile(session.principal_id);
    if (!creator) {
      throw new ApiError(401, 'REGISTERED_LOGIN_REQUIRED', '게스트 계정은 이용할 수 없습니다. 정식 계정으로 로그인해 주세요.');
    }
    return { session, creator };
  }

  function resolveEffectivePublicCreator(req) {
    const { session, creator: selfCreator } = requireRegisteredUser(req);
    const isAdmin = Boolean(hasAdminPrivilege(session, req));
    if (isAdmin) {
      const imp = getImpersonation(session.id_hash);
      if (imp) {
        return {
          session,
          selfCreator,
          targetCreator: imp.creator,
          isAdmin: true,
          actingAs: publicCreatorSummary(imp.creator),
          actorLabel: `admin-user:${selfCreator.id}`,
          actAsOwnerId: imp.creator.id
        };
      }
    }
    return {
      session,
      selfCreator,
      targetCreator: selfCreator,
      isAdmin,
      actingAs: null,
      actorLabel: `user:${selfCreator.id}`,
      actAsOwnerId: null
    };
  }

  function requirePublicAdmin(req) {
    const { session, creator } = requireRegisteredUser(req);
    if (!hasAdminPrivilege(session, req)) {
      throw new ApiError(403, 'ADMIN_REQUIRED', '관리자 권한이 필요합니다.');
    }
    return { session, creator };
  }

  return {
    servePublicMedia(req, res, pathname) {
      const m = PUBLIC_MEDIA_SERVE_RE.exec(pathname || '');
      if (!m) return false;
      return serveMediaFile(req, res, m[1], m[2]);
    },

    clearImpersonationForSession(sessionHash, adminActor = null) {
      return clearImpersonation(sessionHash, adminActor);
    },

    getActiveImpersonationSummary(sessionHash) {
      const imp = getImpersonation(sessionHash);
      return imp ? { active: true, creator: publicCreatorSummary(imp.creator), startedAt: imp.startedAt } : { active: false, creator: null };
    },

    async publicRoute(req, res, url) {
      const { pathname } = url;

      if (PUBLIC_MEDIA_SERVE_RE.test(pathname)) {
        return serveMediaFile(req, res, PUBLIC_MEDIA_SERVE_RE.exec(pathname)[1], PUBLIC_MEDIA_SERVE_RE.exec(pathname)[2]);
      }

      // Admin-in-portal creator listing & impersonation controls (strictly gated by hasAdminPrivilege)
      if (pathname === '/api/creator/admin/creators' && req.method === 'GET') {
        const { session } = requirePublicAdmin(req);
        const imp = getImpersonation(session.id_hash);
        json(res, 200, {
          creators: listAllCreators(),
          impersonation: imp ? { active: true, creator: publicCreatorSummary(imp.creator), startedAt: imp.startedAt } : { active: false, creator: null }
        });
        return true;
      }

      if (pathname === '/api/creator/impersonation') {
        const { session, creator } = requirePublicAdmin(req);
        if (req.method === 'GET') {
          const imp = getImpersonation(session.id_hash);
          json(res, 200, {
            active: Boolean(imp),
            creator: imp ? publicCreatorSummary(imp.creator) : null,
            startedAt: imp?.startedAt || null
          });
          return true;
        }
        if (req.method === 'POST') {
          const body = await readJson(req, 4096);
          const imp = setImpersonation({
            sessionHash: session.id_hash,
            actorType: 'public_admin',
            adminActor: `admin-user:${creator.id}`,
            creatorId: body.creatorId
          });
          json(res, 200, {
            active: true,
            creator: publicCreatorSummary(imp.creator),
            startedAt: imp.startedAt
          });
          return true;
        }
        if (req.method === 'DELETE') {
          clearImpersonation(session.id_hash, `admin-user:${creator.id}`);
          json(res, 200, { active: false, creator: null });
          return true;
        }
      }

      // Registered creator's own games (or active impersonated creator's games if admin)
      if (pathname === '/api/creator/games' && req.method === 'GET') {
        const ctx = resolveEffectivePublicCreator(req);
        const pubs = listPublicationsForCreator(ctx.targetCreator);
        json(res, 200, {
          creator: publicCreatorSummary(ctx.targetCreator),
          actingAs: ctx.actingAs,
          isAdmin: ctx.isAdmin,
          games: pubs.map(p => formatCreatorGame(p)),
          submissions: listCreatorSubmissionsSummary(ctx.targetCreator)
        });
        return true;
      }

      const mediaMatch = CREATOR_GAME_MEDIA_RE.exec(pathname);
      if (mediaMatch) {
        const ctx = resolveEffectivePublicCreator(req);
        const [, gameId, assetId] = mediaMatch;
        if (!assetId && req.method === 'POST') {
          const body = await readJson(req, 8 * 1024 * 1024);
          const result = uploadGameMedia({
            creator: ctx.targetCreator,
            gameId,
            body,
            actorLabel: ctx.actorLabel,
            actAsOwnerId: ctx.actAsOwnerId
          });
          json(res, 201, { ...result, actingAs: ctx.actingAs });
          return true;
        }
        if (!assetId && req.method === 'PATCH') {
          const body = await readJson(req, 32 * 1024);
          const result = updateGameMediaSelection({
            creator: ctx.targetCreator,
            gameId,
            body,
            actorLabel: ctx.actorLabel,
            actAsOwnerId: ctx.actAsOwnerId
          });
          json(res, 200, { ...result, actingAs: ctx.actingAs });
          return true;
        }
        if (assetId && req.method === 'DELETE') {
          const result = deleteGameMedia({
            creator: ctx.targetCreator,
            gameId,
            assetId,
            actorLabel: ctx.actorLabel,
            actAsOwnerId: ctx.actAsOwnerId
          });
          json(res, 200, { ...result, actingAs: ctx.actingAs });
          return true;
        }
      }

      const gameItemMatch = CREATOR_GAME_ITEM_RE.exec(pathname);
      if (gameItemMatch) {
        const ctx = resolveEffectivePublicCreator(req);
        const gameId = gameItemMatch[1];
        if (req.method === 'GET') {
          const pub = findOwnedPublication(ctx.targetCreator, gameId);
          json(res, 200, { game: formatCreatorGame(pub), actingAs: ctx.actingAs });
          return true;
        }
        if (req.method === 'PATCH') {
          const body = await readJson(req, 32 * 1024);
          const result = updateGameMetadata({
            creator: ctx.targetCreator,
            gameId,
            body,
            actorLabel: ctx.actorLabel,
            actAsOwnerId: ctx.actAsOwnerId,
            allowStatus: Boolean(ctx.actAsOwnerId)
          });
          json(res, 200, { ...result, actingAs: ctx.actingAs });
          return true;
        }
      }

      return false;
    },

    async adminRoute(req, res, url, adminSession) {
      const { pathname } = url;
      const adminUser = adminSession?.admin_username || 'admin';
      const actorLabel = `admin:${adminUser}`;

      const serveMatch = ADMIN_MEDIA_SERVE_RE.exec(pathname);
      if (serveMatch) {
        return serveMediaFile(req, res, serveMatch[1], serveMatch[2]);
      }

      if (pathname === '/api/admin/creators' && req.method === 'GET') {
        const imp = getImpersonation(adminSession?.id_hash);
        json(res, 200, {
          creators: listAllCreators(),
          activeImpersonation: imp
            ? { active: true, creator: publicCreatorSummary(imp.creator), startedAt: imp.startedAt }
            : { active: false, creator: null }
        });
        return true;
      }

      if (pathname === '/api/admin/impersonation/creator') {
        if (req.method === 'GET') {
          const imp = getImpersonation(adminSession?.id_hash);
          json(res, 200, {
            active: Boolean(imp),
            creator: imp ? publicCreatorSummary(imp.creator) : null,
            startedAt: imp?.startedAt || null
          });
          return true;
        }
        if (req.method === 'POST') {
          const body = await readJson(req, 4096);
          const imp = setImpersonation({
            sessionHash: adminSession.id_hash,
            actorType: 'admin_console',
            adminActor: adminUser,
            creatorId: body.creatorId
          });
          json(res, 200, {
            active: true,
            creator: publicCreatorSummary(imp.creator),
            startedAt: imp.startedAt
          });
          return true;
        }
        if (req.method === 'DELETE') {
          clearImpersonation(adminSession.id_hash, adminUser);
          json(res, 200, { active: false, creator: null });
          return true;
        }
      }

      const creatorGamesMatch = ADMIN_CREATOR_GAMES_RE.exec(pathname);
      if (creatorGamesMatch && req.method === 'GET') {
        const creatorId = decodeURIComponent(creatorGamesMatch[1]);
        const creator = resolveCreatorProfile(creatorId);
        if (!creator) throw new ApiError(404, 'CREATOR_NOT_FOUND', '크리에이터 계정을 찾을 수 없습니다.');
        const pubs = listPublicationsForCreator(creator);
        json(res, 200, {
          creator: publicCreatorSummary(creator),
          games: pubs.map(p => formatCreatorGame(p, { adminPreview: true })),
          submissions: listCreatorSubmissionsSummary(creator)
        });
        return true;
      }

      const creatorMediaMatch = ADMIN_CREATOR_GAME_MEDIA_RE.exec(pathname);
      if (creatorMediaMatch) {
        const creatorId = decodeURIComponent(creatorMediaMatch[1]);
        const gameId = creatorMediaMatch[2];
        const assetId = creatorMediaMatch[3];
        const creator = resolveCreatorProfile(creatorId);
        if (!creator) throw new ApiError(404, 'CREATOR_NOT_FOUND', '크리에이터 계정을 찾을 수 없습니다.');

        if (!assetId && req.method === 'POST') {
          const body = await readJson(req, 8 * 1024 * 1024);
          const result = uploadGameMedia({
            creator,
            gameId,
            body,
            actorLabel,
            actAsOwnerId: creator.id,
            adminPreview: true
          });
          json(res, 201, { ...result, actAsCreator: publicCreatorSummary(creator) });
          return true;
        }
        if (!assetId && req.method === 'PATCH') {
          const body = await readJson(req, 32 * 1024);
          const result = updateGameMediaSelection({
            creator,
            gameId,
            body,
            actorLabel,
            actAsOwnerId: creator.id,
            adminPreview: true
          });
          json(res, 200, { ...result, actAsCreator: publicCreatorSummary(creator) });
          return true;
        }
        if (assetId && req.method === 'DELETE') {
          const result = deleteGameMedia({
            creator,
            gameId,
            assetId,
            actorLabel,
            actAsOwnerId: creator.id,
            adminPreview: true
          });
          json(res, 200, { ...result, actAsCreator: publicCreatorSummary(creator) });
          return true;
        }
      }

      const creatorGameItemMatch = ADMIN_CREATOR_GAME_ITEM_RE.exec(pathname);
      if (creatorGameItemMatch) {
        const creatorId = decodeURIComponent(creatorGameItemMatch[1]);
        const gameId = creatorGameItemMatch[2];
        const creator = resolveCreatorProfile(creatorId);
        if (!creator) throw new ApiError(404, 'CREATOR_NOT_FOUND', '크리에이터 계정을 찾을 수 없습니다.');
        if (req.method === 'GET') {
          const pub = findOwnedPublication(creator, gameId);
          json(res, 200, {
            game: formatCreatorGame(pub, { adminPreview: true }),
            actAsCreator: publicCreatorSummary(creator)
          });
          return true;
        }
        if (req.method === 'PATCH') {
          const body = await readJson(req, 32 * 1024);
          const result = updateGameMetadata({
            creator,
            gameId,
            body,
            actorLabel,
            actAsOwnerId: creator.id,
            allowStatus: true,
            adminPreview: true
          });
          json(res, 200, { ...result, actAsCreator: publicCreatorSummary(creator) });
          return true;
        }
      }

      return false;
    }
  };
}
