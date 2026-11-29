import fs from 'node:fs';
import path from 'node:path';
import {
  SCHEMA_VERSION,
  MAX_NOTES,
  statusLabels,
  uid,
  validateImportedSession
} from '../../web/user/change-request/model.mjs';

const MAX_BODY_BYTES = 2_000_000;

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('요청 크기가 2MB를 초과했습니다.'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(Object.assign(new Error('JSON 형식이 올바르지 않습니다.'), { status: 400 }));
      }
    });
    req.on('error', err => reject(err));
  });
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

/**
 * Dev-only ChangeRequest JSON store & API.
 * Strictly disabled (returns false -> 404) when enabled === false (prod/release builds).
 */
export function createChangeRequest({ enabled = false, storePath = null } = {}) {
  const resolvedPath = enabled && storePath ? path.resolve(storePath) : null;

  function readStore() {
    if (!resolvedPath || !fs.existsSync(resolvedPath)) {
      return { schemaVersion: SCHEMA_VERSION, updatedAt: null, notes: [] };
    }
    try {
      const raw = JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));
      const parsed = validateImportedSession(raw);
      if (!parsed.ok) return { schemaVersion: SCHEMA_VERSION, updatedAt: null, notes: [] };
      return {
        schemaVersion: SCHEMA_VERSION,
        updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
        notes: parsed.notes
      };
    } catch {
      return { schemaVersion: SCHEMA_VERSION, updatedAt: null, notes: [] };
    }
  }

  function writeStore(notes) {
    const updatedAt = new Date().toISOString();
    const payload = { schemaVersion: SCHEMA_VERSION, updatedAt, notes };
    if (resolvedPath) {
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
      const tmp = `${resolvedPath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmp, resolvedPath);
    }
    return payload;
  }

  async function publicRoute(req, res, url) {
    if (!enabled) return false;
    const pathname = url.pathname;
    if (pathname !== '/api/dev/change-requests' && !pathname.startsWith('/api/dev/change-requests/')) {
      return false;
    }

    if (pathname === '/api/dev/change-requests') {
      if (req.method === 'GET') {
        const data = readStore();
        sendJson(res, 200, { ok: true, ...data });
        return true;
      }
      if (req.method === 'PUT') {
        try {
          const body = await readJsonBody(req);
          const parsed = validateImportedSession(body);
          if (!parsed.ok) {
            sendJson(res, 400, { ok: false, error: parsed.error });
            return true;
          }
          if (parsed.notes.length > MAX_NOTES) {
            sendJson(res, 400, { ok: false, error: `최대 ${MAX_NOTES}개까지 저장할 수 있습니다.` });
            return true;
          }
          const saved = writeStore(parsed.notes);
          sendJson(res, 200, { ok: true, count: saved.notes.length, ...saved });
          return true;
        } catch (err) {
          sendJson(res, err.status || 400, { ok: false, error: err.message || '저장에 실패했습니다.' });
          return true;
        }
      }
      sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
      return true;
    }

    // PATCH /api/dev/change-requests/:id
    const id = decodeURIComponent(pathname.slice('/api/dev/change-requests/'.length));
    if (!id || !/^[a-zA-Z0-9_-]{1,100}$/.test(id)) {
      sendJson(res, 400, { ok: false, error: '유효하지 않은 변경 요청 ID입니다.' });
      return true;
    }
    if (req.method !== 'PATCH') {
      sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const current = readStore();
      const idx = current.notes.findIndex(n => n.id === id);
      if (idx < 0) {
        sendJson(res, 404, { ok: false, error: '해당 변경 요청을 찾을 수 없습니다.' });
        return true;
      }
      const next = structuredClone(current.notes[idx]);
      if (body.status !== undefined) {
        if (!Object.prototype.hasOwnProperty.call(statusLabels, body.status)) {
          sendJson(res, 400, { ok: false, error: '지원하지 않는 상태 값입니다.' });
          return true;
        }
        next.status = body.status;
      }
      if (body.selected !== undefined) {
        if (typeof body.selected !== 'boolean') {
          sendJson(res, 400, { ok: false, error: 'selected는 boolean이어야 합니다.' });
          return true;
        }
        next.selected = body.selected;
      }
      if (typeof body.reply === 'string' && body.reply.trim()) {
        if (next.replies.length >= 50) {
          sendJson(res, 400, { ok: false, error: '댓글은 최대 50개까지 허용합니다.' });
          return true;
        }
        next.replies.push({
          id: uid(),
          body: body.reply.trim().slice(0, 4000),
          createdAt: new Date().toISOString()
        });
      }
      next.updatedAt = new Date().toISOString();
      const updatedNotes = current.notes.map((n, i) => (i === idx ? next : n));
      const parsed = validateImportedSession({ schemaVersion: SCHEMA_VERSION, notes: updatedNotes });
      if (!parsed.ok) {
        sendJson(res, 400, { ok: false, error: parsed.error });
        return true;
      }
      const saved = writeStore(parsed.notes);
      sendJson(res, 200, { ok: true, note: saved.notes[idx], updatedAt: saved.updatedAt });
      return true;
    } catch (err) {
      sendJson(res, err.status || 400, { ok: false, error: err.message || '업데이트에 실패했습니다.' });
      return true;
    }
  }

  return { enabled, storePath: resolvedPath, readStore, writeStore, publicRoute };
}
