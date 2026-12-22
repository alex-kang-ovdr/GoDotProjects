import fs from 'node:fs';
import path from 'node:path';
import { ApiError, json } from './security.mjs';

export const EXPERIMENT_SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const GCS_BUCKET_RE = /^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$/;
const EXPERIMENT_ROUTE_RE = /^\/api\/experiments\/([^/]+)$/;
const DELETE_CONCURRENCY = 16;

function emptyManifest() {
  return {
    schemaVersion: 1,
    basePath: '/Experiments',
    devBaseUrl: 'https://playhub-dev-2611.web.app/Experiments',
    branch: 'Hub-Experiments',
    count: 0,
    items: [],
  };
}

function normalizeManifest(raw) {
  const base = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : emptyManifest();
  const items = Array.isArray(base.items) ? base.items : [];
  return {
    ...emptyManifest(),
    ...base,
    items,
    count: items.length,
  };
}

function readLocalManifest(manifestPath) {
  try {
    if (!fs.existsSync(manifestPath)) return null;
    const raw = fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, '');
    return normalizeManifest(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeLocalManifestAtomic(manifestPath, manifest) {
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  const tmpPath = `${manifestPath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, manifestPath);
}

function resolveSafeExperimentDir(experimentsDir, slug) {
  const root = path.resolve(experimentsDir);
  const target = path.resolve(root, slug);
  if (!target.startsWith(root + path.sep)) {
    throw new ApiError(400, 'INVALID_EXPERIMENT_SLUG', '유효하지 않은 실험 폴더 경로입니다.');
  }
  if (!fs.existsSync(target)) return { target, exists: false };
  const lstat = fs.lstatSync(target);
  if (lstat.isSymbolicLink()) {
    throw new ApiError(400, 'INVALID_EXPERIMENT_SLUG', '심볼릭 링크 실험 폴더는 삭제할 수 없습니다.');
  }
  if (!lstat.isDirectory()) {
    throw new ApiError(400, 'INVALID_EXPERIMENT_SLUG', '유효한 실험 폴더가 아닙니다.');
  }
  return { target, exists: true };
}

function removeSlugFromManifest(manifest, slug, isoNow) {
  const base = normalizeManifest(manifest);
  const nextItems = base.items.filter(item => item && item.slug !== slug);
  return {
    ...base,
    items: nextItems,
    count: nextItems.length,
    generatedAt: isoNow,
  };
}

export function createExperiments({
  config = {},
  rootDir,
  now = Date.now,
  rate = () => {},
  audit = () => {},
  requireSession,
  sessionFor,
  hasAdminPrivilege,
  assertNotPlatformSanctioned,
  env = process.env,
  fetchImpl = globalThis.fetch,
  getGcsAccessToken = null,
  onDeleted = null,
} = {}) {
  const channel = String(env.PLAYHUB_CHANNEL || '').trim().toLowerCase();
  const rawBucket = (
    config?.experiments?.gcsBucket
    || env.PLAYHUB_EXPERIMENTS_BUCKET
    || (channel === 'dev' ? (config?.gameDeploy?.gcsBucket || env.PLAYHUB_GAME_DEPLOY_BUCKET || '') : '')
  );
  const gcsBucket = String(rawBucket || '').trim();
  const gcsPrefix = String(config?.experiments?.gcsPrefix || env.PLAYHUB_EXPERIMENTS_PREFIX || 'experiments')
    .replace(/^\/+|\/+$/g, '');
  const gcsEnabled = Boolean(gcsBucket && GCS_BUCKET_RE.test(gcsBucket));
  const experimentsDir = path.join(rootDir, 'Experiments');
  const localManifestPath = path.join(experimentsDir, 'manifest.json');

  let cachedToken = null;
  let cachedTokenExp = 0;
  let writeChain = Promise.resolve();

  function enqueueWrite(task) {
    const run = writeChain.then(task, task);
    writeChain = run.catch(() => {});
    return run;
  }

  async function resolveGcsToken() {
    if (typeof getGcsAccessToken === 'function') return getGcsAccessToken();
    const nowMs = Date.now();
    if (cachedToken && nowMs < cachedTokenExp - 60_000) return cachedToken;
    const res = await fetchImpl(
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
      { headers: { 'Metadata-Flavor': 'Google' } }
    );
    if (!res.ok) {
      throw new ApiError(503, 'GCS_AUTH_FAILED', `GCS 인증 토큰을 가져오지 못했습니다 (${res.status}).`);
    }
    const data = await res.json();
    cachedToken = data.access_token;
    cachedTokenExp = nowMs + (Number(data.expires_in) || 300) * 1000;
    return cachedToken;
  }

  async function gcsRequest(url, options = {}) {
    const token = await resolveGcsToken();
    const headers = { ...(options.headers || {}), Authorization: `Bearer ${token}` };
    return fetchImpl(url, { ...options, headers });
  }

  function objectKey(rel) {
    const cleanRel = String(rel || '').replace(/^\/+/, '');
    return gcsPrefix ? `${gcsPrefix}/${cleanRel}` : cleanRel;
  }

  async function gcsReadJson(objectName) {
    const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(gcsBucket)}/o/${encodeURIComponent(objectName)}?alt=media`;
    const res = await gcsRequest(url, { method: 'GET' });
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new ApiError(502, 'GCS_READ_FAILED', `GCS 파일 조회에 실패했습니다 (${res.status}).`);
    }
    return res.json();
  }

  async function gcsUploadJson(objectName, data, cacheControl = 'no-cache') {
    const params = new URLSearchParams({ uploadType: 'media', name: objectName });
    const url = `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(gcsBucket)}/o?${params}`;
    const body = Buffer.from(JSON.stringify(data, null, 2) + '\n', 'utf8');
    const res = await gcsRequest(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': cacheControl,
      },
      body,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new ApiError(502, 'GCS_UPLOAD_FAILED', `GCS 파일 업로드에 실패했습니다 (${res.status}): ${text.slice(0, 160)}`);
    }
    return res.json().catch(() => ({}));
  }

  async function gcsListObjectNames(prefix) {
    const names = [];
    let pageToken = '';
    do {
      const params = new URLSearchParams({
        prefix,
        maxResults: '1000',
        fields: 'items(name),nextPageToken',
      });
      if (pageToken) params.set('pageToken', pageToken);
      const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(gcsBucket)}/o?${params}`;
      const res = await gcsRequest(url, { method: 'GET' });
      if (!res.ok) {
        throw new ApiError(502, 'GCS_LIST_FAILED', `GCS 목록 조회에 실패했습니다 (${res.status}).`);
      }
      const data = await res.json();
      if (Array.isArray(data?.items)) {
        for (const item of data.items) {
          if (item && typeof item.name === 'string') names.push(item.name);
        }
      }
      pageToken = typeof data?.nextPageToken === 'string' ? data.nextPageToken : '';
    } while (pageToken);
    return names;
  }

  async function gcsDeleteObject(objectName) {
    const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(gcsBucket)}/o/${encodeURIComponent(objectName)}`;
    const res = await gcsRequest(url, { method: 'DELETE' });
    if (res.status === 200 || res.status === 204 || res.status === 404) return true;
    const text = await res.text().catch(() => '');
    throw new ApiError(502, 'GCS_DELETE_FAILED', `GCS 파일 삭제에 실패했습니다 (${res.status}): ${text.slice(0, 160)}`);
  }

  async function deleteGcsObjectsWithConcurrency(objectNames) {
    let idx = 0;
    const workerCount = Math.min(DELETE_CONCURRENCY, objectNames.length);
    async function worker() {
      while (idx < objectNames.length) {
        const current = objectNames[idx++];
        await gcsDeleteObject(current);
      }
    }
    if (workerCount > 0) {
      await Promise.all(Array.from({ length: workerCount }, () => worker()));
    }
  }

  function requireExperimentAdmin(req) {
    const session = requireSession(req, 'public');
    if (req.headers.authorization) {
      throw new ApiError(401, 'SESSION_REQUIRED', '브라우저 세션 인증이 필요합니다.');
    }
    if (session.traffic_type === 'qa') {
      throw new ApiError(403, 'ADMIN_REQUIRED', '관리자 계정 권한이 필요합니다.');
    }
    if (session.principal_id && typeof assertNotPlatformSanctioned === 'function') {
      assertNotPlatformSanctioned(session.principal_id);
    }
    if (!hasAdminPrivilege(session, req)) {
      throw new ApiError(403, 'ADMIN_REQUIRED', '관리자 계정으로 로그인해야 실험 게시물을 삭제할 수 있습니다.');
    }
    const adminSess = typeof sessionFor === 'function' ? sessionFor(req, 'admin') : null;
    const actor = adminSess?.admin_authenticated
      ? `admin:${adminSess.admin_username || 'admin'}`
      : `admin-user:${session.principal_id || session.id_hash.slice(0, 12)}`;
    rate(`experiments-delete:${session.id_hash}`, 30, 60000);
    return { session, actor };
  }

  async function deleteLocal(slug, actor) {
    const manifest = readLocalManifest(localManifestPath) || emptyManifest();
    const { target, exists: existsOnDisk } = resolveSafeExperimentDir(experimentsDir, slug);
    const existsInManifest = manifest.items.some(item => item && item.slug === slug);
    if (!existsInManifest && !existsOnDisk) {
      throw new ApiError(404, 'EXPERIMENT_NOT_FOUND', '해당 실험 게시물을 찾을 수 없습니다.');
    }
    if (existsOnDisk) {
      fs.rmSync(target, { recursive: true, force: true });
    }
    const nextManifest = removeSlugFromManifest(manifest, slug, new Date(now()).toISOString());
    writeLocalManifestAtomic(localManifestPath, nextManifest);
    if (typeof onDeleted === 'function') onDeleted(slug);
    audit('experiment_deleted', slug, {
      actor,
      mode: 'local-fs',
      deletedObjects: 0,
      remainingCount: nextManifest.count,
    });
    return {
      ok: true,
      deletedSlug: slug,
      mode: 'local-fs',
      deletedObjects: 0,
      manifest: nextManifest,
    };
  }

  async function deleteGcs(slug, actor) {
    const manifestKey = objectKey('manifest.json');
    const deletedKey = objectKey('_deleted.json');
    const slugPrefix = objectKey(`${slug}/`);

    const gcsManifest = await gcsReadJson(manifestKey);
    const manifest = normalizeManifest(gcsManifest || readLocalManifest(localManifestPath) || emptyManifest());
    const gcsObjectNames = await gcsListObjectNames(slugPrefix);
    const localInfo = resolveSafeExperimentDir(experimentsDir, slug);
    const existsInManifest = manifest.items.some(item => item && item.slug === slug);

    if (!existsInManifest && gcsObjectNames.length === 0 && !localInfo.exists) {
      throw new ApiError(404, 'EXPERIMENT_NOT_FOUND', '해당 실험 게시물을 찾을 수 없습니다.');
    }

    const isoNow = new Date(now()).toISOString();
    const deletedDocRaw = await gcsReadJson(deletedKey);
    const deletedMap = (deletedDocRaw && typeof deletedDocRaw.deleted === 'object' && !Array.isArray(deletedDocRaw.deleted))
      ? { ...deletedDocRaw.deleted }
      : {};
    deletedMap[slug] = {
      deletedAt: isoNow,
      deletedBy: actor,
    };
    await gcsUploadJson(deletedKey, { schemaVersion: 1, deleted: deletedMap }, 'no-store');

    const nextManifest = removeSlugFromManifest(manifest, slug, isoNow);
    await gcsUploadJson(manifestKey, nextManifest, 'no-cache');

    await deleteGcsObjectsWithConcurrency(gcsObjectNames);

    // Best-effort local cleanup (read-only container FS must never fail a succeeded GCS delete).
    try {
      if (localInfo.exists) {
        fs.rmSync(localInfo.target, { recursive: true, force: true });
      }
      if (fs.existsSync(localManifestPath)) {
        const localManifest = readLocalManifest(localManifestPath);
        if (localManifest) {
          writeLocalManifestAtomic(localManifestPath, removeSlugFromManifest(localManifest, slug, isoNow));
        }
      }
    } catch {}

    if (typeof onDeleted === 'function') onDeleted(slug);
    audit('experiment_deleted', slug, {
      actor,
      mode: 'gcs',
      deletedObjects: gcsObjectNames.length,
      remainingCount: nextManifest.count,
    });
    return {
      ok: true,
      deletedSlug: slug,
      mode: 'gcs',
      deletedObjects: gcsObjectNames.length,
      manifest: nextManifest,
    };
  }

  return {
    mode: gcsEnabled ? 'gcs' : 'local-fs',
    gcsBucket: gcsEnabled ? gcsBucket : null,
    gcsPrefix: gcsEnabled ? gcsPrefix : null,

    async deleteExperiment(slug, actor = 'system') {
      if (!EXPERIMENT_SLUG_RE.test(slug)) {
        throw new ApiError(400, 'INVALID_EXPERIMENT_SLUG', '유효하지 않은 실험 폴더 이름입니다.');
      }
      return enqueueWrite(() => (gcsEnabled ? deleteGcs(slug, actor) : deleteLocal(slug, actor)));
    },

    async publicRoute(req, res, url) {
      const m = EXPERIMENT_ROUTE_RE.exec(url.pathname);
      if (!m || req.method !== 'DELETE') return false;
      const { actor } = requireExperimentAdmin(req);
      let slug = '';
      try {
        slug = decodeURIComponent(m[1]);
      } catch {
        throw new ApiError(400, 'INVALID_EXPERIMENT_SLUG', '유효하지 않은 실험 폴더 이름입니다.');
      }
      if (!EXPERIMENT_SLUG_RE.test(slug)) {
        throw new ApiError(400, 'INVALID_EXPERIMENT_SLUG', '유효하지 않은 실험 폴더 이름입니다.');
      }
      const result = await enqueueWrite(() => (gcsEnabled ? deleteGcs(slug, actor) : deleteLocal(slug, actor)));
      json(res, 200, result);
      return true;
    },
  };
}
