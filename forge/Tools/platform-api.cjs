'use strict';

const crypto = require('node:crypto');
const {
  SPEC_TIERS,
  USD_PER_POINT,
  KRW_PER_POINT,
  FREE_MONTHLY_POINT_LIMIT,
  buildReleaseManifest,
  validateReleaseManifest
} = require('./release-manifest.cjs');
const MAX_BODY_BYTES = 10 * 1024 * 1024;
const MAX_PRESENCE_PER_PROJECT = 64;
const MAX_ACTIVITY_PER_SECOND = 30;
const MAX_ACTIVITY_RATE_BUCKETS = 2048;
const MAX_SESSION_PROJECTS = 64;
const MAX_SESSION_LOGS = 200;
const MAX_SESSION_COMMANDS = 32;
const REMOTE_COMMANDS = new Set(['showcase.play', 'workspace.apply', 'scene.open', 'scene.save', 'game.play', 'game.stop', 'logs.clear', 'state.get']);

function projectResponse(project) {
  const { id, name, template, mode, revision } = project;
  return { project: { id, name, template, ...(mode ? { mode } : {}) }, revision,
    updatedAt: project.updatedAt, activeReleaseId: project.activeReleaseId || null,
    files: Object.entries(project.files).map(([path, content]) => ({ path, content })) };
}
function reply(res, status, body) {
  if (res.writableEnded) return;
  const payload = Buffer.from(JSON.stringify(body), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': payload.length,
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}
async function readBody(req, provided, maxBytes = MAX_BODY_BYTES) {
  if (!req.headers['content-type']?.toLowerCase().startsWith('application/json')) throw Object.assign(new Error('JSON required'), { status: 415 });
  if (Number(req.headers['content-length']) > maxBytes) throw Object.assign(new Error('Request too large'), { status: 413 });
  if (provided !== undefined) {
    if (Buffer.isBuffer(provided)) {
      if (provided.length > maxBytes) throw Object.assign(new Error('Request too large'), { status: 413 });
      let body;
      try { body = JSON.parse(provided.toString('utf8')); } catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw Object.assign(new Error('Expected an object'), { status: 400 });
      return body;
    }
    if (!provided || typeof provided !== 'object' || Array.isArray(provided)) throw Object.assign(new Error('Expected an object'), { status: 400 });
    if (Buffer.byteLength(JSON.stringify(provided), 'utf8') > maxBytes) throw Object.assign(new Error('Request too large'), { status: 413 });
    return provided;
  }
  const raw = await new Promise((resolve, reject) => {
    const chunks = []; let bytes = 0, failed = false;
    req.on('data', chunk => {
      if (failed) return;
      bytes += chunk.length;
      if (bytes > maxBytes) { failed = true; chunks.length = 0; reject(Object.assign(new Error('Request too large'), { status: 413 })); }
      else chunks.push(chunk);
    });
    req.once('end', () => { if (!failed) resolve(Buffer.concat(chunks).toString('utf8')); });
    req.once('error', reject);
  });
  let body;
  try { body = JSON.parse(raw); } catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw Object.assign(new Error('Expected an object'), { status: 400 });
  return body;
}

function createPlatformApi(store, { validateBuild, buildMode } = {}) {
  if (!store) throw new TypeError('PlatformStore is required');
  const resolvedBuildMode = String(buildMode || process.env.PLAYFORGE_BUILD_MODE || process.env.NODE_ENV || 'debug').trim().toLowerCase();
  const remoteControlEnabled = ['debug', 'test', 'development'].includes(resolvedBuildMode);
  const presenceByProject = new Map();
  const sessionByProject = new Map();
  const connections = new Set();
  const activityBuckets = new Map();
  let shuttingDown = false;
  const getSessionState = id => {
    let state = sessionByProject.get(id);
    if (!state) {
      if (sessionByProject.size >= MAX_SESSION_PROJECTS) sessionByProject.delete(sessionByProject.keys().next().value);
      state = { logs: [], editorState: null, commands: [], updatedAt: null };
      sessionByProject.set(id, state);
    }
    return state;
  };
  const broadcastRemoteCommand = (id, command) => {
    for (const peer of presenceByProject.get(id) || []) {
      if (!peer.closed && !peer.res.writableEnded) {
        try { peer.res.write(`event: remote-command\ndata: ${JSON.stringify(command)}\n\n`); }
        catch { peer.cleanup(); }
      }
    }
  };
  const presencePayload = (id, recipient) => {
    const peers = [...(presenceByProject.get(id) || [])];
    return { count: peers.length, sessionId: recipient.sessionId,
      sessions: peers.map(peer => ({ sessionId: peer.sessionId, connectedAt: peer.connectedAt })) };
  };
  const broadcastPresence = id => {
    for (const peer of presenceByProject.get(id) || []) {
      if (!peer.closed && !peer.res.writableEnded) {
        try { peer.res.write(`event: presence\ndata: ${JSON.stringify(presencePayload(id, peer))}\n\n`); }
        catch { peer.cleanup(); }
      }
    }
  };
  const broadcastActivity = (id, event) => {
    for (const peer of presenceByProject.get(id) || []) {
      if (!peer.closed && !peer.res.writableEnded) {
        try { peer.res.write(`event: activity\ndata: ${JSON.stringify(event)}\n\n`); }
        catch { peer.cleanup(); }
      }
    }
  };
  const allowActivity = (projectId, clientId) => {
    const now = Date.now();
    const key = projectId + ':' + clientId;
    let bucket = activityBuckets.get(key);
    if (!bucket || now - bucket.startedAt >= 1000) {
      if (!bucket && activityBuckets.size >= MAX_ACTIVITY_RATE_BUCKETS) activityBuckets.delete(activityBuckets.keys().next().value);
      bucket = { startedAt: now, count: 0 };
      activityBuckets.set(key, bucket);
    }
    if (bucket.count >= MAX_ACTIVITY_PER_SECOND) return false;
    bucket.count += 1;
    return true;
  };
  const handle = async function handlePlatformApi(req, res, inputUrl, providedBody) {
    const pathname = new URL(typeof inputUrl === 'string' ? inputUrl : inputUrl.href, 'http://localhost').pathname;
    const method = req.method || 'GET';
    const sendProject = project => ({ ok: true, ...projectResponse(project) });
    const templateRoute = pathname.match(/^\/api\/platform\/templates\/([a-z0-9_-]{1,40})$/);
    const projectRoute = pathname.match(/^\/api\/platform\/projects\/([a-f0-9]{24})(?:\/(history|restore|releases|events|activity|session|logs|remote|releases\/([a-f0-9]{24})\/rollback))?$/);
    const unmatchedProjectPath = !projectRoute && pathname.startsWith('/api/platform/projects/');
    const matched = pathname === '/api/platform/templates' || pathname === '/api/platform/projects' || pathname === '/api/platform/publish-config' || !!templateRoute || !!projectRoute || unmatchedProjectPath;
    if (!matched) return false;
    try {
      if (unmatchedProjectPath) {
        return reply(res, 404, { ok: false, error: 'Project not found' }), true;
      }
      if (pathname === '/api/platform/publish-config' && method === 'GET') {
        return reply(res, 200, {
          ok: true,
          specTiers: SPEC_TIERS,
          usdPerPoint: USD_PER_POINT,
          krwPerPoint: KRW_PER_POINT,
          freeMonthlyPointLimit: FREE_MONTHLY_POINT_LIMIT
        }), true;
      }
      if (pathname === '/api/platform/templates' && method === 'GET') return reply(res, 200, { ok: true, templates: store.listTemplates() }), true;
      if (templateRoute && method === 'GET') {
        const template = store.getTemplate(templateRoute[1]);
        const { files, ...metadata } = template;
        return reply(res, 200, { ok: true, template: metadata, files: Object.entries(files).map(([path, content]) => ({ path, content })) }), true;
      }
      if (pathname === '/api/platform/projects' && method === 'GET') return reply(res, 200, { ok: true, projects: store.listProjects() }), true;
      if (pathname === '/api/platform/projects' && method === 'POST') {
        const body = await readBody(req, providedBody);
        const project = store.createProject(body);
        return reply(res, 201, sendProject(project)), true;
      }
      if (!projectRoute) return reply(res, 405, { ok: false, error: 'Method not supported' }), true;
      const [, id, action, rollbackId] = projectRoute;
      if (action === 'events' && method === 'GET') {
        const existing = presenceByProject.get(id);
        if ((existing?.size || 0) >= MAX_PRESENCE_PER_PROJECT) return reply(res, 429, { ok: false, error: 'Project presence limit reached' }), true;
        const initial = store.getProject(id);
        const unsubscribe = store.subscribe(id, event => { if (!res.writableEnded) res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`); });
        const connection = { res, sessionId: crypto.randomBytes(16).toString('hex'), connectedAt: new Date().toISOString(), closed: false, unsubscribe, heartbeat: null };
        const peers = existing || new Set();
        peers.add(connection);
        presenceByProject.set(id, peers);
        connections.add(connection);
        connection.cleanup = () => {
          if (connection.closed) return;
          connection.closed = true;
          clearInterval(connection.heartbeat);
          connection.unsubscribe();
          connections.delete(connection);
          const active = presenceByProject.get(id);
          active?.delete(connection);
          if (active && !active.size) presenceByProject.delete(id);
          if (!shuttingDown) broadcastPresence(id);
        };
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
        res.write(`event: project\ndata: ${JSON.stringify({ type: 'snapshot', project: projectResponse(initial) })}\n\n`);
        connection.heartbeat = setInterval(() => { if (!connection.closed && !res.writableEnded) res.write(': keep-alive\n\n'); }, 20000);
        connection.heartbeat.unref();
        res.once('close', connection.cleanup);
        broadcastPresence(id);
        return true;
      }
      if (action === 'activity' && method === 'POST') {
        const body = await readBody(req, providedBody, 4096);
        if (typeof body.clientId !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(body.clientId)) throw Object.assign(new Error('Invalid clientId'), { status: 400 });
        if (!['cursor', 'typing', 'step'].includes(body.kind)) throw Object.assign(new Error('Invalid activity kind'), { status: 400 });
        if (typeof body.label !== 'string' || body.label.length > 160) throw Object.assign(new Error('label must be a bounded string'), { status: 400 });
        const label = body.label.replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60);
        if (!label) throw Object.assign(new Error('label is required'), { status: 400 });
        const event = { clientId: body.clientId, label, kind: body.kind, timestamp: new Date().toISOString() };
        if (body.clickLabel !== undefined) {
          if (body.kind !== 'step' || typeof body.clickLabel !== 'string' || body.clickLabel.length > 120) throw Object.assign(new Error('clickLabel must be a bounded string on step activity'), { status: 400 });
          const clickLabel = body.clickLabel.replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60);
          if (clickLabel) {
            event.clickLabel = clickLabel;
            if (!Number.isFinite(body.x) || !Number.isFinite(body.y) || body.x < 0 || body.x > 1 || body.y < 0 || body.y > 1) throw Object.assign(new Error('click coordinates must be normalized to [0,1]'), { status: 400 });
            event.x = body.x;
            event.y = body.y;
          }
        }
        if (body.kind === 'cursor') {
          if (!Number.isFinite(body.x) || !Number.isFinite(body.y) || body.x < 0 || body.x > 1 || body.y < 0 || body.y > 1) throw Object.assign(new Error('cursor coordinates must be normalized to [0,1]'), { status: 400 });
          event.x = body.x;
          event.y = body.y;
        }
        if (body.kind === 'typing' && body.text !== undefined) {
          if (typeof body.text !== 'string' || body.text.length > 240) throw Object.assign(new Error('typing text must be at most 240 characters'), { status: 400 });
          event.text = body.text.replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120);
        }
        store.getProject(id);
        if (!allowActivity(id, body.clientId)) return reply(res, 429, { ok: false, error: 'activity_rate_limited' }), true;
        broadcastActivity(id, event);
        return reply(res, 202, { ok: true }), true;
      }
      if (!action && method === 'GET') return reply(res, 200, sendProject(store.getProject(id))), true;
      if (!action && method === 'PUT') {
        const body = await readBody(req, providedBody);
        const project = await store.updateFiles(id, body);
        return reply(res, 200, sendProject(project)), true;
      }
      if (!action && method === 'PATCH') {
        const body = await readBody(req, providedBody);
        const project = await store.renameProject(id, body);
        return reply(res, 200, sendProject(project)), true;
      }
      if (!action && method === 'DELETE') {
        const deleted = await store.deleteProject(id);
        const peers = presenceByProject.get(id);
        if (peers) {
          for (const peer of [...peers]) {
            try { peer.res.end(); } catch {}
            peer.cleanup?.();
          }
        }
        return reply(res, 200, { ok: true, ...deleted }), true;
      }
      if (action === 'history' && method === 'GET') return reply(res, 200, { ok: true, history: store.history(id) }), true;
      if (action === 'restore' && method === 'POST') {
        const body = await readBody(req, providedBody);
        const project = await store.restoreRevision(id, body.revision, body);
        return reply(res, 200, sendProject(project)), true;
      }
      if (action === 'releases' && method === 'GET') return reply(res, 200, { ok: true, releases: store.listReleases(id) }), true;
      if (action === 'releases' && method === 'POST') {
        const body = await readBody(req, providedBody);
        const project = store.getProject(id);
        const revision = body.revision === undefined ? project.revision : body.revision;
        let buildInfo = null;
        if (typeof body.buildId !== 'string' || !validateBuild) throw Object.assign(new Error('A matching successful build is required to publish a release'), { status: 409 });
        buildInfo = await validateBuild(body.buildId, id, revision);
        if (!buildInfo) throw Object.assign(new Error('Build does not match this project revision'), { status: 409 });
        const build = {
          buildId: buildInfo.buildId || buildInfo.id || body.buildId,
          ...(typeof buildInfo.previewUrl === 'string' ? { previewUrl: buildInfo.previewUrl } : {}),
          ...(typeof buildInfo.downloadUrl === 'string' ? { downloadUrl: buildInfo.downloadUrl } : {}),
          ...(typeof buildInfo.artifactSha256 === 'string' ? { artifactSha256: buildInfo.artifactSha256 } : {}),
          ...(typeof buildInfo.sourceHash === 'string' ? { sourceHash: buildInfo.sourceHash } : {}),
          ...(Number.isSafeInteger(buildInfo.bytes) ? { bytes: buildInfo.bytes } : {}),
          ...(Number.isSafeInteger(buildInfo.expandedBytes) ? { expandedBytes: buildInfo.expandedBytes } : {})
        };
        const manifestDraft = buildReleaseManifest({
          projectId: id,
          projectName: project.name,
          sourceRevision: revision,
          sourceHash: build.sourceHash || '',
          build,
          deployProfile: body.deployProfile,
          gameMetadata: body.gameMetadata,
          visibility: body.visibility
        });
        const manifestCheck = validateReleaseManifest(manifestDraft);
        if (!manifestCheck.ok) {
          return reply(res, 400, { ok: false, error: 'INVALID_RELEASE_MANIFEST', details: manifestCheck.errors }), true;
        }
        const release = await store.createRelease(id, {
          revision,
          label: body.label,
          build,
          visibility: manifestDraft.visibility,
          deployProfile: manifestDraft.deployProfile,
          gameMetadata: manifestDraft.gameMetadata,
          releaseManifest: manifestDraft
        });
        return reply(res, 201, { ok: true, release, warnings: manifestCheck.warnings }), true;
      }
      if (rollbackId && method === 'POST') {
        const body = await readBody(req, providedBody);
        const project = await store.rollbackRelease(id, rollbackId, body);
        return reply(res, 200, sendProject(project)), true;
      }
      if (action === 'session' || action === 'logs' || action === 'remote') {
        if (!remoteControlEnabled) {
          return reply(res, 403, {
            ok: false,
            error: 'Remote Control is disabled in Live builds (Debug/Test only).',
            buildMode: resolvedBuildMode,
          }), true;
        }
      }
      if ((action === 'session' || action === 'logs') && method === 'GET') {
        store.getProject(id);
        const session = getSessionState(id);
        return reply(res, 200, {
          ok: true,
          projectId: id,
          connectedPeers: presenceByProject.get(id)?.size || 0,
          editorState: session.editorState,
          logs: session.logs,
          commands: session.commands,
          updatedAt: session.updatedAt,
        }), true;
      }
      if (action === 'session' && method === 'POST') {
        store.getProject(id);
        const body = await readBody(req, providedBody, 256 * 1024);
        const session = getSessionState(id);
        if (Array.isArray(body.logs)) {
          for (const item of body.logs.slice(0, MAX_SESSION_LOGS)) {
            if (!item || typeof item !== 'object' || typeof item.text !== 'string') continue;
            const text = item.text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, 1000);
            if (!text.trim()) continue;
            const level = ['info', 'warn', 'error'].includes(item.level) ? item.level : 'info';
            const source = ['editor', 'game', 'remote'].includes(item.source) ? item.source : 'editor';
            session.logs.push({
              id: session.logs.length + 1,
              timestamp: typeof item.timestamp === 'string' ? item.timestamp.slice(0, 40) : new Date().toISOString(),
              source,
              level,
              text,
            });
          }
          if (session.logs.length > MAX_SESSION_LOGS) {
            session.logs.splice(0, session.logs.length - MAX_SESSION_LOGS);
          }
        }
        if (body.editorState && typeof body.editorState === 'object' && !Array.isArray(body.editorState)) {
          session.editorState = body.editorState;
        }
        if (body.commandResult && typeof body.commandResult === 'object' && typeof body.commandResult.id === 'string') {
          const cmd = session.commands.find(c => c.id === body.commandResult.id);
          if (cmd) {
            cmd.status = body.commandResult.ok === false ? 'failed' : 'completed';
            cmd.message = typeof body.commandResult.message === 'string' ? body.commandResult.message.slice(0, 500) : '';
            if (body.commandResult.data !== undefined) cmd.data = body.commandResult.data;
            cmd.updatedAt = new Date().toISOString();
          }
        }
        session.updatedAt = new Date().toISOString();
        const queued = session.commands.filter(c => c.status === 'queued');
        return reply(res, 200, { ok: true, logCount: session.logs.length, queuedCommands: queued }), true;
      }
      if (action === 'remote' && method === 'POST') {
        store.getProject(id);
        const body = await readBody(req, providedBody, 512 * 1024);
        if (typeof body.command !== 'string' || !REMOTE_COMMANDS.has(body.command)) {
          throw Object.assign(new Error('Unsupported remote command'), { status: 400 });
        }
        const session = getSessionState(id);
        if (body.command === 'logs.clear') {
          session.logs.length = 0;
        }
        const cmdArgs = body.arguments && typeof body.arguments === 'object' && !Array.isArray(body.arguments)
          ? body.arguments
          : (Array.isArray(body.operations) ? { operations: body.operations } : {});
        const cmd = {
          id: crypto.randomUUID(),
          command: body.command,
          arguments: cmdArgs,
          status: body.command === 'logs.clear' ? 'completed' : 'queued',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        session.commands.push(cmd);
        if (session.commands.length > MAX_SESSION_COMMANDS) {
          session.commands.splice(0, session.commands.length - MAX_SESSION_COMMANDS);
        }
        broadcastRemoteCommand(id, cmd);
        return reply(res, 202, { ok: true, command: cmd }), true;
      }
      return reply(res, 405, { ok: false, error: 'Method not supported' }), true;
    } catch (error) {
      const status = error.status || 400;
      const details = { ok: false, error: error.message };
      if (error.project) Object.assign(details, projectResponse(error.project));
      if (error.conflictingFiles) details.conflictingFiles = error.conflictingFiles;
      return reply(res, status, details), true;
    }
  };
  handle.close = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    for (const connection of [...connections]) {
      connection.cleanup();
      if (!connection.res.writableEnded) connection.res.end();
    }
    presenceByProject.clear();
    sessionByProject.clear();
    connections.clear();
    activityBuckets.clear();
  };
  return handle;
}

module.exports = { createPlatformApi, projectResponse };
