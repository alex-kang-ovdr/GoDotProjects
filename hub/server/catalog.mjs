import { readFileSync, realpathSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { digest, ApiError } from './security.mjs';

const validId = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const localized = value => typeof value === 'string' ? value : value?.ko || value?.en || '';
function resolveCatalogAssetUrl(baseUrl, rawPath) {
  const clean = typeof rawPath === 'string' ? rawPath.trim() : '';
  if (!clean || clean.includes('..')) return '';
  if (/^\/(?:ugc-media|live-games|play-ugc|games)\//.test(clean)) return clean;
  return `${baseUrl}${clean}`;
}
function resolveCatalogScreenshots(baseUrl, list) {
  if (!Array.isArray(list)) return [];
  return list
    .map(item => resolveCatalogAssetUrl(baseUrl, item))
    .filter(Boolean)
    .slice(0, 8);
}
export function validGameUpdateDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function readCatalog(rootDir, db, options = {}) {
  let catalog;
  try { catalog = JSON.parse(readFileSync(resolve(rootDir, 'catalog/games.json'), 'utf8')); }
  catch { throw new ApiError(503, 'CATALOG_UNAVAILABLE', '게임 목록을 읽을 수 없습니다.'); }
  if (catalog.schemaVersion !== 1 || !Array.isArray(catalog.entries) || catalog.entries.length > 1000) throw new ApiError(503, 'CATALOG_INVALID');
  const liveOverlay = typeof options?.getLiveOverlay === 'function' ? options.getLiveOverlay() : (options?.liveOverlay || null);
  const overlayGamesMap = liveOverlay && typeof liveOverlay.games === 'object' && liveOverlay.games ? liveOverlay.games : {};
  const previewRelease = options?.previewRelease || null;
  const seen = new Set();

  const liveGames = [];
  const suppressedStaticIds = new Set();
  for (const [gameId, entry] of Object.entries(overlayGamesMap)) {
    if (!validId.test(gameId || '') || !entry || typeof entry !== 'object') continue;
    const isPreviewMatch = Boolean(previewRelease && previewRelease.gameId === gameId && previewRelease.releaseId);
    const useStage = isPreviewMatch && entry.stageReleaseId === previewRelease.releaseId && entry.stageManifest;
    const manifest = useStage ? entry.stageManifest : entry.manifest;
    const releaseId = useStage ? entry.stageReleaseId : entry.activeReleaseId;
    const rawBase = useStage ? (entry.stageArtifactBaseUrl || entry.artifactBaseUrl) : entry.artifactBaseUrl;
    const status = entry.status || 'unpublished';
    const visibility = entry.visibility || 'public';

    // Explicit unpublished/suspended overlay acts as an immediate kill-switch even for baked static games.
    if (!isPreviewMatch && (status === 'unpublished' || status === 'suspended')) {
      suppressedStaticIds.add(gameId);
      continue;
    }
    if (!manifest || typeof manifest !== 'object' || !releaseId || !rawBase) continue;
    const isPublicActive = isPreviewMatch || (status === 'published' && visibility === 'public');
    const override = db.prepare('SELECT enabled FROM game_overrides WHERE game_id=?').get(gameId);
    const baseUrl = String(rawBase).replace(/\/?$/, '/');
    const coverRel = manifest.media?.cover || 'assets/cover.png';
    seen.add(gameId);
    liveGames.push({
      id: gameId,
      title: localized(manifest.title) || gameId,
      description: localized(manifest.summary) || '',
      genre: manifest.tags?.[0] || 'arcade',
      tags: Array.isArray(manifest.tags) ? manifest.tags : ['arcade'],
      enabled: isPublicActive && (override ? override.enabled === 1 : true),
      catalogEnabled: isPublicActive,
      entryUrl: `${baseUrl}${manifest.entry || 'index.html'}`,
      coverUrl: resolveCatalogAssetUrl(baseUrl, coverRel),
      screenshots: resolveCatalogScreenshots(baseUrl, manifest.media?.screenshots),
      controls: Array.isArray(manifest.controls) ? manifest.controls : ['keyboard', 'mouse'],
      orientation: manifest.viewport?.orientation || 'any',
      instructions: localized(manifest.instructions) || '',
      saveSchemaVersion: manifest.save?.schemaVersion || 1,
      pointerLock: manifest.capabilities?.pointerLock === true,
      publishedOn: validGameUpdateDate(manifest.publishedOn) ? manifest.publishedOn : undefined,
      updatedOn: validGameUpdateDate(manifest.updatedOn) ? manifest.updatedOn : undefined,
      buildId: `${manifest.version || '1.0.0'}-${String(entry.artifactSha256 || '').slice(0, 12) || digest(JSON.stringify(manifest)).slice(0, 12)}`,
      source: 'live-release',
      deployMode: entry.deployMode || manifest.deployMode || 'singleplay',
      activeReleaseId: releaseId,
      priority: Number.isSafeInteger(entry.priority) ? entry.priority : 150
    });
  }
  liveGames.sort((a, b) => (b.priority - a.priority) || a.id.localeCompare(b.id));

  const staticSeen = new Set();
  const staticGames = [];
  for (const entry of catalog.entries) {
    if (!validId.test(entry.id || '') || entry.path !== `games/${entry.id}` || staticSeen.has(entry.id)) throw new ApiError(503, 'CATALOG_INVALID');
    staticSeen.add(entry.id);
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    let raw, manifest;
    try {
      const gameRoot = realpathSync(resolve(rootDir, entry.path));
      const allowed = realpathSync(resolve(rootDir, 'games')) + sep;
      if (!gameRoot.startsWith(allowed)) throw new Error();
      raw = readFileSync(resolve(gameRoot, 'game.manifest.json'), 'utf8'); manifest = JSON.parse(raw);
    } catch { throw new ApiError(503, 'MANIFEST_INVALID', `게임 manifest를 확인하세요: ${entry.id}`); }
    if (manifest.id !== entry.id || manifest.entry !== 'index.html') throw new ApiError(503, 'MANIFEST_INVALID');
    const override = db.prepare('SELECT enabled FROM game_overrides WHERE game_id=?').get(entry.id);
    const suppressed = suppressedStaticIds.has(entry.id);
    staticGames.push({
      id: entry.id, title: localized(manifest.title), description: localized(manifest.summary),
      genre: manifest.tags?.[0] || 'puzzle', tags: manifest.tags || [],
      enabled: !suppressed && entry.enabled === true && (override ? override.enabled === 1 : true),
      catalogEnabled: !suppressed && entry.enabled === true, entryUrl: `/games/${entry.id}/index.html`,
      coverUrl: `/games/${entry.id}/${manifest.media?.cover || 'assets/cover.svg'}`,
      screenshots: resolveCatalogScreenshots(`/games/${entry.id}/`, manifest.media?.screenshots),
      controls: manifest.controls || [], orientation: manifest.viewport?.orientation || 'any',
      instructions: localized(manifest.instructions), saveSchemaVersion: manifest.save?.schemaVersion || 1,
      publishedOn: validGameUpdateDate(manifest.publishedOn) ? manifest.publishedOn : undefined,
      updatedOn: validGameUpdateDate(manifest.updatedOn) ? manifest.updatedOn : undefined,
      buildId: `${manifest.version || '0.1.0'}-${digest(raw).slice(0, 12)}`,
      deployMode: manifest.deployMode || manifest.deployProfile?.deployMode || 'singleplay',
      ...(manifest.deployProfile && typeof manifest.deployProfile === 'object' ? { deployProfile: manifest.deployProfile } : {})
    });
  }

  let ugcRows = [];
  try {
    const hasTable = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='hub_publications'").get();
    if (hasTable) {
      ugcRows = db.prepare('SELECT * FROM hub_publications ORDER BY published_at DESC, game_id ASC').all();
    }
  } catch {}

  const ugcGames = [];
  for (const row of ugcRows) {
    if (!validId.test(row.game_id || '') || seen.has(row.game_id)) continue;
    let manifest;
    try { manifest = JSON.parse(row.manifest_json); } catch { continue; }
    if (!manifest || typeof manifest !== 'object') continue;
    seen.add(row.game_id);
    const override = db.prepare('SELECT enabled FROM game_overrides WHERE game_id=?').get(row.game_id);
    const isPublicActive = row.status === 'published' && row.visibility === 'public';
    const rawBaseUrl = String(row.artifact_base_url || '').replace(/\/?$/, '/');
    const ugcOrigin = typeof options?.ugcOrigin === 'string' && options.ugcOrigin ? options.ugcOrigin.replace(/\/+$/, '') : '';
    const baseUrl = ugcOrigin && rawBaseUrl.startsWith('/') ? `${ugcOrigin}${rawBaseUrl}` : rawBaseUrl;
    let deployProfile = null;
    if (row.deploy_profile_json) {
      try {
        const parsed = JSON.parse(row.deploy_profile_json);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) deployProfile = parsed;
      } catch {}
    }
    const cover = resolveCatalogAssetUrl(baseUrl, manifest.media?.cover);
    const screenshots = resolveCatalogScreenshots(baseUrl, manifest.media?.screenshots);
    ugcGames.push({
      id: row.game_id,
      title: localized(manifest.title) || row.game_id,
      description: localized(manifest.summary) || '',
      genre: manifest.tags?.[0] || 'arcade',
      tags: Array.isArray(manifest.tags) ? manifest.tags : ['arcade'],
      enabled: isPublicActive && (override ? override.enabled === 1 : true),
      catalogEnabled: isPublicActive,
      entryUrl: `${baseUrl}${manifest.entry || 'index.html'}`,
      coverUrl: cover,
      screenshots,
      controls: Array.isArray(manifest.controls) ? manifest.controls : ['keyboard', 'mouse'],
      orientation: manifest.viewport?.orientation || 'any',
      instructions: localized(manifest.instructions) || '',
      saveSchemaVersion: manifest.save?.schemaVersion || 1,
      pointerLock: manifest.capabilities?.pointerLock === true,
      publishedOn: validGameUpdateDate(manifest.publishedOn) ? manifest.publishedOn : undefined,
      updatedOn: validGameUpdateDate(manifest.updatedOn) ? manifest.updatedOn : undefined,
      buildId: `${manifest.version || '0.1.0'}-${String(row.artifact_sha256 || '').slice(0, 12) || digest(row.manifest_json).slice(0, 12)}`,
      source: 'ugc',
      deployMode: row.deploy_mode || deployProfile?.deployMode || 'singleplay',
      ...(deployProfile ? { deployProfile } : {}),
      visibility: row.visibility || 'public',
      publicationStatus: row.status,
      hostSlug: row.host_slug,
      activeReleaseId: row.active_release_id,
      casVersion: row.cas_version
    });
  }

  return [...liveGames, ...staticGames, ...ugcGames];
}
export function findGame(rootDir, db, id, activeOnly = true, options = {}) {
  const game = readCatalog(rootDir, db, options).find(g => g.id === id && (!activeOnly || g.enabled));
  if (!game) throw new ApiError(404, 'GAME_NOT_FOUND'); return game;
}
