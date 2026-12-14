'use strict';
const crypto = require('node:crypto');
const { WebSocketServer, WebSocket } = require('ws');

const BIN2_MAGIC = 0x4D53;
const DEFAULT_DROP_THRESHOLD_BYTES = 32768;
const DEFAULT_PING_INTERVAL_MS = 20000;
const DEFAULT_IDLE_SWEEP_MS = 1000;
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

function sanitizeFile(file) {
  const s = String(file || '').trim().replace(/\\/g, '/');
  if (!s || s.includes('..') || s.includes('/')) return '';
  return s.endsWith('.json') ? s : `${s}.json`;
}

function attachMotionLiveRelay(upgradeBus, options = {}) {
  const originAllowed = typeof options.originAllowed === 'function' ? options.originAllowed : () => true;
  const requireToken = options.requireToken !== false;
  const dropThresholdBytes = Number(options.dropThresholdBytes || DEFAULT_DROP_THRESHOLD_BYTES);
  const pingIntervalMs = Number(options.pingIntervalMs || DEFAULT_PING_INTERVAL_MS);
  const idleSweepMs = Number(options.idleSweepMs || DEFAULT_IDLE_SWEEP_MS);
  const nowFn = typeof options.now === 'function' ? options.now : () => Date.now();

  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
  const sessionTokens = new Map(); // token -> { room, createdAt }
  const rooms = new Map(); // roomId -> Set<ws>
  const fileLocks = new Map(); // `${roomId}:${file}` -> lease object
  const lockSeq = new Map(); // `${roomId}:${file}` -> highest fencing_token
  const unlockRequests = new Map(); // `${roomId}:${file}` -> request object

  const stats = {
    connections: 0,
    rejectedOrigin: 0,
    rejectedToken: 0,
    forwardedBinary: 0,
    droppedPoseFrames: 0,
    forwardedControl: 0,
    idleAutoReleased: 0,
  };

  function issueSessionToken(roomId = 'default') {
    const cleanRoom = String(roomId || 'default').replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, 64) || 'default';
    const token = crypto.randomBytes(16).toString('hex'); // 128-bit session token
    sessionTokens.set(token, { room: cleanRoom, createdAt: nowFn() });
    if (sessionTokens.size > 4096) {
      const oldest = sessionTokens.keys().next().value;
      if (oldest) sessionTokens.delete(oldest);
    }
    return { token, room: cleanRoom };
  }

  function verifyToken(token, requestedRoom) {
    if (!requireToken) return { ok: true, room: requestedRoom || 'default' };
    if (!token || typeof token !== 'string') return { ok: false };
    const entry = sessionTokens.get(token);
    if (!entry) return { ok: false };
    if (nowFn() - entry.createdAt > TOKEN_TTL_MS) {
      sessionTokens.delete(token);
      return { ok: false };
    }
    if (requestedRoom && requestedRoom !== entry.room && entry.room !== 'default') return { ok: false };
    return { ok: true, room: requestedRoom || entry.room };
  }

  function sendJson(ws, msg) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(msg));
    stats.forwardedControl++;
    return true;
  }

  function broadcastRoomJson(roomId, msg, exceptWs = null) {
    const set = rooms.get(roomId);
    if (!set) return;
    const raw = JSON.stringify(msg);
    for (const peer of set) {
      if (peer === exceptWs || peer.readyState !== WebSocket.OPEN) continue;
      // Control messages (lock, event, save, reload) are NEVER dropped by Drop-Oldest.
      peer.send(raw);
      stats.forwardedControl++;
    }
  }

  function effectiveIdleMs(lock) {
    if (!lock || !lock.idle_auto_release) return 0;
    if (typeof lock.idle_timeout_ms === 'number' && lock.idle_timeout_ms >= 0) return lock.idle_timeout_ms;
    return Math.max(0, Math.round(Number(lock.idle_timeout_sec || 0) * 1000));
  }

  function getLockSummary(roomId, file, ts = nowFn()) {
    const clean = sanitizeFile(file);
    if (!clean) return { file: '', locked: false, fencing_token: 0, lock: null };
    const key = `${roomId}:${clean}`;
    const lock = fileLocks.get(key) || null;
    let remMs = -1;
    if (lock) {
      const tMs = effectiveIdleMs(lock);
      if (tMs > 0) remMs = Math.max(0, tMs - (ts - lock.last_activity_ms));
    }
    return {
      file: clean,
      locked: Boolean(lock),
      fencing_token: lock ? lock.fencing_token : (lockSeq.get(key) || 0),
      idle_remaining_ms: remMs,
      lock: lock ? { ...lock, idle_remaining_ms: remMs } : null,
      pendingRequest: unlockRequests.get(key) || null,
    };
  }

  function sweepIdleLocks(ts = nowFn()) {
    const released = [];
    for (const [key, lock] of fileLocks.entries()) {
      const tMs = effectiveIdleMs(lock);
      if (tMs > 0 && (ts - lock.last_activity_ms) >= tMs) {
        fileLocks.delete(key);
        unlockRequests.delete(key);
        stats.idleAutoReleased++;
        const ev = {
          type: 'lock_auto_released',
          file: lock.file,
          previous_owner_id: lock.owner_id,
          previous_owner_name: lock.owner_name,
          fencing_token: lock.fencing_token,
          reason: 'idle_timeout',
        };
        released.push(ev);
        broadcastRoomJson(lock.roomId, ev);
        broadcastRoomJson(lock.roomId, { type: 'lock_status', file: lock.file, locked: false, reason: 'idle_timeout', fencing_token: lock.fencing_token });
      }
    }
    return released;
  }

  function handleControlMessage(ws, msg) {
    const t = String(msg.type || msg.cmd || '');
    const roomId = ws.motionMeta.room;
    const ts = nowFn();
    sweepIdleLocks(ts);

    if (t === 'hello') {
      ws.motionMeta.studioId = String(msg.studio_id || ws.motionMeta.studioId);
      ws.motionMeta.studioName = String(msg.studio_name || ws.motionMeta.studioId);
      sendJson(ws, { type: 'welcome', room: roomId, studio_id: ws.motionMeta.studioId });
      return;
    }

    if (t === 'subscribe') {
      ws.motionMeta.subscribedId = String(msg.instance_id || '');
      ws.motionMeta.poseFormat = String(msg.pose_format || (msg.include_pose === false ? 'none' : 'both'));
      ws.motionMeta.hz = Math.max(1, Math.min(60, Number(msg.hz || 30)));
      sendJson(ws, { type: 'subscribed', instance_id: ws.motionMeta.subscribedId, pose_format: ws.motionMeta.poseFormat, hz: ws.motionMeta.hz });
      return;
    }

    if (t === 'lock_status_query') {
      const f = sanitizeFile(msg.file);
      sendJson(ws, { type: 'lock_status', ...getLockSummary(roomId, f, ts) });
      return;
    }

    if (t === 'lock_acquire' || t === 'lock_force_steal') {
      const f = sanitizeFile(msg.file);
      const oid = String(msg.owner_id || ws.motionMeta.studioId);
      const oname = String(msg.owner_name || ws.motionMeta.studioName || oid);
      if (!f || !oid) {
        sendJson(ws, { type: 'lock_acquire_result', ok: false, error_code: 'INVALID_ARGS', file: f });
        return;
      }
      const key = `${roomId}:${f}`;
      const cur = fileLocks.get(key);
      const forceSteal = t === 'lock_force_steal' || Boolean(msg.force_steal);
      if (cur && cur.owner_id !== oid && !forceSteal) {
        sendJson(ws, { type: 'lock_acquire_result', ok: false, error_code: 'LOCKED_BY_OTHER', ...getLockSummary(roomId, f, ts) });
        return;
      }
      const stolenFrom = (cur && cur.owner_id !== oid && forceSteal) ? cur.owner_id : '';
      const nextTok = (lockSeq.get(key) || 0) + 1;
      lockSeq.set(key, nextTok);
      const idleAuto = msg.idle_auto_release !== undefined ? Boolean(msg.idle_auto_release) : (cur?.idle_auto_release ?? true);
      const idleSec = msg.idle_timeout_sec !== undefined ? Math.max(0, Number(msg.idle_timeout_sec)) : (cur?.idle_timeout_sec ?? 300);
      const idleMs = msg.idle_timeout_ms !== undefined ? Math.max(0, Number(msg.idle_timeout_ms)) : (idleAuto ? Math.round(idleSec * 1000) : 0);
      const lease = {
        file: f,
        roomId,
        owner_id: oid,
        owner_name: oname,
        owner_socket_id: ws.motionMeta.socketId,
        fencing_token: nextTok,
        acquired_at_ms: ts,
        last_activity_ms: ts,
        heartbeat_ms: ts,
        idle_auto_release: idleAuto,
        idle_timeout_sec: idleSec,
        idle_timeout_ms: idleMs,
        stolen_from: stolenFrom,
      };
      fileLocks.set(key, lease);
      unlockRequests.delete(key);
      sendJson(ws, { type: 'lock_acquire_result', ok: true, stolen: Boolean(stolenFrom), stolen_from: stolenFrom, ...getLockSummary(roomId, f, ts) });
      if (stolenFrom) {
        broadcastRoomJson(roomId, { type: 'lock_stolen', file: f, stolen_from: stolenFrom, new_owner_id: oid, new_owner_name: oname, fencing_token: nextTok });
      }
      broadcastRoomJson(roomId, { type: 'lock_status', ...getLockSummary(roomId, f, ts) });
      return;
    }

    if (t === 'lock_release') {
      const f = sanitizeFile(msg.file);
      const oid = String(msg.owner_id || ws.motionMeta.studioId);
      const key = `${roomId}:${f}`;
      const cur = fileLocks.get(key);
      if (cur && cur.owner_id === oid) {
        fileLocks.delete(key);
        unlockRequests.delete(key);
        broadcastRoomJson(roomId, { type: 'lock_status', file: f, locked: false, reason: String(msg.reason || 'manual'), fencing_token: lockSeq.get(key) || 0 });
      }
      return;
    }

    if (t === 'lock_touch') {
      const f = sanitizeFile(msg.file);
      const oid = String(msg.owner_id || ws.motionMeta.studioId);
      const key = `${roomId}:${f}`;
      const cur = fileLocks.get(key);
      if (cur && cur.owner_id === oid) {
        cur.last_activity_ms = ts;
        cur.heartbeat_ms = ts;
        broadcastRoomJson(roomId, { type: 'lock_status', ...getLockSummary(roomId, f, ts) });
      }
      return;
    }

    if (t === 'lock_heartbeat') {
      // Strictly updates heartbeat_ms, NEVER last_activity_ms.
      const f = sanitizeFile(msg.file);
      const oid = String(msg.owner_id || ws.motionMeta.studioId);
      const cur = fileLocks.get(`${roomId}:${f}`);
      if (cur && cur.owner_id === oid) cur.heartbeat_ms = ts;
      return;
    }

    if (t === 'lock_config') {
      const f = sanitizeFile(msg.file);
      const oid = String(msg.owner_id || ws.motionMeta.studioId);
      const key = `${roomId}:${f}`;
      const cur = fileLocks.get(key);
      if (cur && cur.owner_id === oid) {
        cur.idle_auto_release = Boolean(msg.idle_auto_release);
        cur.idle_timeout_sec = Math.max(0, Number(msg.idle_timeout_sec ?? cur.idle_timeout_sec));
        cur.idle_timeout_ms = msg.idle_timeout_ms !== undefined ? Math.max(0, Number(msg.idle_timeout_ms)) : (cur.idle_auto_release ? Math.round(cur.idle_timeout_sec * 1000) : 0);
        broadcastRoomJson(roomId, { type: 'lock_status', ...getLockSummary(roomId, f, ts) });
      }
      return;
    }

    if (t === 'lock_request_release') {
      const f = sanitizeFile(msg.file);
      const key = `${roomId}:${f}`;
      const cur = fileLocks.get(key);
      if (!cur) {
        sendJson(ws, { type: 'lock_release_response', file: f, accepted: true, reason: 'already_unlocked' });
        return;
      }
      const req = {
        type: 'lock_request_release',
        request_id: String(msg.request_id || `req_${ts}_${crypto.randomInt(10000)}`),
        file: f,
        requester_id: String(msg.requester_id || ws.motionMeta.studioId),
        requester_name: String(msg.requester_name || ws.motionMeta.studioName),
        target_owner_id: cur.owner_id,
        reason: String(msg.reason || ''),
      };
      unlockRequests.set(key, req);
      broadcastRoomJson(roomId, req, ws);
      return;
    }

    if (t === 'lock_release_response') {
      const f = sanitizeFile(msg.file);
      const key = `${roomId}:${f}`;
      const cur = fileLocks.get(key);
      const req = unlockRequests.get(key);
      const oid = String(msg.owner_id || ws.motionMeta.studioId);
      if (!cur || cur.owner_id !== oid) return;
      unlockRequests.delete(key);
      const accepted = Boolean(msg.accepted);
      if (accepted) fileLocks.delete(key);
      broadcastRoomJson(roomId, {
        type: 'lock_release_response',
        request_id: String(msg.request_id || req?.request_id || ''),
        file: f,
        owner_id: oid,
        requester_id: String(msg.requester_id || req?.requester_id || ''),
        accepted,
      });
      if (accepted) {
        broadcastRoomJson(roomId, { type: 'lock_status', file: f, locked: false, reason: 'yielded_to_request', fencing_token: lockSeq.get(key) || 0 });
      }
      return;
    }

    if (t === 'doc_save') {
      const f = sanitizeFile(msg.file);
      const oid = String(msg.owner_id || ws.motionMeta.studioId);
      const tok = Number(msg.fencing_token ?? -1);
      const key = `${roomId}:${f}`;
      const cur = fileLocks.get(key);
      const topTok = lockSeq.get(key) || 0;
      if ((cur && (cur.owner_id !== oid || (tok >= 0 && tok < cur.fencing_token))) || (!cur && tok >= 0 && tok < topTok)) {
        sendJson(ws, { type: 'doc_save_result', ok: false, status: 409, error_code: 'LEASE_STOLEN', file: f, current_lock: cur || null });
        return;
      }
      if (cur) {
        cur.last_activity_ms = ts;
        cur.heartbeat_ms = ts;
      }
      sendJson(ws, { type: 'doc_save_result', ok: true, status: 200, file: f, client_save_id: msg.client_save_id || '' });
      broadcastRoomJson(roomId, { type: 'doc_saved', file: f, owner_id: oid, fencing_token: cur?.fencing_token ?? tok, sha256: msg.sha256 || '' }, ws);
      return;
    }

    // Any other control/simulation packet (raise_event, set_variable, reload_graph, etc.) forwards without dropping.
    broadcastRoomJson(roomId, msg, ws);
  }

  wss.on('connection', (ws, req, roomId) => {
    stats.connections++;
    ws.motionMeta = {
      socketId: crypto.randomBytes(6).toString('hex'),
      studioId: `studio_${stats.connections}`,
      studioName: `Studio #${stats.connections}`,
      room: roomId,
      subscribedId: '',
      poseFormat: 'both',
      hz: 30,
      isAlive: true,
    };
    if (!rooms.has(roomId)) rooms.set(roomId, new Set());
    rooms.get(roomId).add(ws);

    ws.on('pong', () => { ws.motionMeta.isAlive = true; });

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
        if (buf.byteLength >= 4 && buf.readUInt16LE(0) === BIN2_MAGIC) {
          const set = rooms.get(roomId);
          if (!set) return;
          for (const peer of set) {
            if (peer === ws || peer.readyState !== WebSocket.OPEN) continue;
            if (peer.motionMeta.poseFormat === 'none') continue;
            if (peer.bufferedAmount > dropThresholdBytes) {
              stats.droppedPoseFrames++;
              continue;
            }
            peer.send(buf, { binary: true });
            stats.forwardedBinary++;
          }
        }
        return;
      }
      try {
        const msg = JSON.parse(data.toString('utf-8'));
        if (msg && typeof msg === 'object') handleControlMessage(ws, msg);
      } catch {
        // Ignore invalid JSON control frame
      }
    });

    ws.on('close', () => {
      const set = rooms.get(roomId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) rooms.delete(roomId);
      }
      for (const [key, lock] of fileLocks.entries()) {
        if (lock.owner_socket_id === ws.motionMeta.socketId) {
          fileLocks.delete(key);
          unlockRequests.delete(key);
          broadcastRoomJson(roomId, { type: 'lock_status', file: lock.file, locked: false, reason: 'disconnect', fencing_token: lock.fencing_token });
        }
      }
    });
  });

  const handleUpgrade = (req, socket, head) => {
    const parsed = new URL(req.url || '/', 'http://localhost');
    if (parsed.pathname !== '/motion-live') return;
    if (!originAllowed(req)) {
      stats.rejectedOrigin++;
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    const token = parsed.searchParams.get('token') || req.headers['x-motion-session-token'] || '';
    const requestedRoom = parsed.searchParams.get('room') || '';
    const verified = verifyToken(token, requestedRoom);
    if (!verified.ok) {
      stats.rejectedToken++;
      socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, verified.room);
    });
  };
  upgradeBus.on('upgrade', handleUpgrade);

  const pingTimer = setInterval(() => {
    for (const set of rooms.values()) {
      for (const ws of set) {
        if (!ws.motionMeta.isAlive) {
          ws.terminate();
          continue;
        }
        ws.motionMeta.isAlive = false;
        try { ws.ping(); } catch { /* ignore */ }
      }
    }
  }, pingIntervalMs);
  pingTimer.unref?.();

  const sweepTimer = setInterval(() => sweepIdleLocks(), idleSweepMs);
  sweepTimer.unref?.();

  return {
    issueSessionToken,
    sweepIdleLocks,
    getLockSummary,
    getStats: () => ({ ...stats, activeRooms: rooms.size, activeLocks: fileLocks.size }),
    close: () => {
      upgradeBus.off('upgrade', handleUpgrade);
      clearInterval(pingTimer);
      clearInterval(sweepTimer);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
      rooms.clear();
      fileLocks.clear();
      sessionTokens.clear();
    },
  };
}

module.exports = { attachMotionLiveRelay, sanitizeFile };
