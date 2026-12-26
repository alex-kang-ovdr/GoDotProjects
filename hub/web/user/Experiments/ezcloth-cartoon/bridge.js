(() => {
  const send = data => parent.postMessage(data, location.origin);
  // Replaced at packaging time for frozen -Experiment builds.
  const fixedProfile = null;
  const profileReady = fixedProfile
    ? Promise.resolve(fixedProfile)
    : fetch('../api/cartoon-profile', { cache: 'no-store' }).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  let profile = {};
  const queue = [], pointers = new Map();
  const VALID_ROLES = ['shino', 'vita', 'vivi', 'firefly', 'furina', 'kiana_hof', 'ellen_campus', 'nocturne'];
  const requestedRole = new URLSearchParams(location.search).get('role');
  const initialRole = VALID_ROLES.includes(requestedRole) ? requestedRole : 'shino';

  async function fetchBundle(role, reportProgress) {
    const [glbRes, ezRes, mfRes] = await Promise.all([
      fetch(`../assets/${role}.glb`),
      fetch(`../assets/${role}_ezcloth.json`),
      fetch(`../assets/${role}_manifest.json`),
    ]);
    if (!glbRes.ok) throw Error(`asset ${role}.glb (${glbRes.status})`);
    const totalLen = Number(glbRes.headers.get('content-length')) || 0;
    let body;
    if (glbRes.body && glbRes.body.getReader && totalLen > 0) {
      const reader = glbRes.body.getReader();
      const chunks = [];
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.byteLength;
        if (reportProgress) reportProgress(0.05 + 0.90 * Math.min(1, received / totalLen));
      }
      const merged = new Uint8Array(received);
      let offset = 0;
      for (const c of chunks) { merged.set(c, offset); offset += c.byteLength; }
      body = merged.buffer;
    } else {
      body = await glbRes.arrayBuffer();
    }
    const magic = new DataView(body).getUint32(0, true);
    if (magic !== 0x46546c67) throw Error(`invalid glTF magic: ${role}.glb`);
    const ezcloth = ezRes.ok ? await ezRes.json() : {};
    const manifest = mfRes.ok ? await mfRes.json() : {};
    return {
      bytes: new Uint8Array(body),
      specJson: JSON.stringify({ ezcloth, manifest }),
    };
  }

  // Overlap the initial character transfer with WebAssembly bootstrap.
  let first = fetchBundle(initialRole, null).catch(() => null);
  let buffer = null;
  let specStr = '{}';
  let busy = false;
  let tool = '';
  let touchStart = null;

  function enqueue(cmd) {
    if (busy) return;
    if (cmd[0] === 'move' && queue.at(-1)?.[0] === 'move') queue.pop();
    queue.push(cmd);
  }
  function fail(message) { send({ type: 'cut-error', message }); }

  window.CutBridge = {
    initialRole,
    get locked() { return fixedProfile !== null; },
    loadGraphs(role) {
      if (fixedProfile || profile.graphs?.[role]) return JSON.stringify(profile.graphs?.[role] || {});
      try {
        return localStorage.getItem('cartoon.graphs.v3.' + role) || '{}';
      } catch { return '{}'; }
    },
    async saveGraphs(role, json, revision) {
      if (fixedProfile !== null) return false;
      let ok = false;
      try {
        const parsed = JSON.parse(json);
        const res = await fetch('../api/cartoon-profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role, graphs: parsed }),
        });
        if (!res.ok) throw Error('save');
        const saved = await res.json();
        if (!saved.graphs || !Object.hasOwn(saved.graphs, role)) throw Error('invalid save');
        profile.graphs = saved.graphs;
        try { localStorage.setItem('cartoon.graphs.v3.' + role, json); } catch {}
        ok = true;
        enqueue(['graph_saved', role, revision]);
      } catch {}
      send({ type: 'graph-saved', role, ok });
      return ok;
    },
    fail,
    state(json) {
      const state = JSON.parse(json);
      tool = state.tool;
      send({ type: 'cut-state', ...state });
    },
    get ready() { return Boolean(buffer); },
    get events() { return queue.length > 0; },
    drain: () => JSON.stringify(queue.splice(0)),
    take() {
      const data = buffer;
      buffer = null;
      busy = false;
      return data;
    },
    takeSpec() {
      const out = specStr;
      specStr = '{}';
      return out;
    },
    async request(role) {
      if (busy || !VALID_ROLES.includes(role)) return;
      busy = true;
      queue.length = 0;
      pointers.clear();
      try {
        send({ type: 'cut-loading', progress: 0.05 });
        let bundle = role === initialRole ? await first : null;
        first = null;
        if (!bundle) {
          bundle = await fetchBundle(role, p => send({ type: 'cut-loading', progress: p }));
        }
        profile = await profileReady;
        send({ type: 'cut-loading', progress: 1 });
        buffer = bundle.bytes;
        specStr = bundle.specJson;
      } catch (e) {
        console.error(e);
        busy = false;
        fail('캐릭터를 불러올 수 없습니다. 연결을 확인해 주세요.');
      }
    },
  };

  const actions = [...VALID_ROLES, 'suit', 'hair', 'cut', 'pull', 'water', 'press', 'camera', 'fringe', 'tie', 'home', 'full', 'motion', 'collider', 'view_mode', 'graph_open', 'graph_close', 'lod'];
  addEventListener('message', e => {
    if (e.origin !== location.origin || e.source !== parent || e.data?.type !== 'cut-command') return;
    const { cmd, value } = e.data;
    if (fixedProfile !== null && (cmd === 'graph_open' || cmd === 'graph_close' || String(cmd).startsWith('ez_'))) return;
    if (cmd === 'wind_params' && Array.isArray(value) && value.length === 5 && value.every(Number.isFinite)) {
      if (queue.at(-1)?.[0] === cmd) queue.pop();
      enqueue([cmd, value]);
    }
    if (actions.includes(cmd)) enqueue([cmd]);
    if (['gravity_dir', 'gravity_scale', 'speed', 'cloth_slomo', 'turn', 'spin', 'yaw', 'light', 'azimuth', 'strength', 'backlight'].includes(cmd) && Number.isFinite(value)) {
      enqueue([cmd, value]);
    }
    const TOON_MAX = { outline: 3, ink: 3, cel: 3, halftone: 3, face_normal: 3, face_sss: 2, hair_gloss: 2, rim: 2 };
    if (cmd === 'toon_set' && value && typeof value === 'object' && Object.hasOwn(TOON_MAX, value.key)) {
      const m = Math.round(Number(value.mode));
      if (Number.isInteger(m) && m >= 0 && m <= TOON_MAX[value.key]) {
        enqueue(['toon_set', value.key, m]);
      }
    }
    if (cmd === 'toon_preset' && value && typeof value === 'object') {
      const clean = {};
      for (const [k, max] of Object.entries(TOON_MAX)) {
        if (Object.hasOwn(value, k)) {
          const m = Math.round(Number(value[k]));
          if (Number.isInteger(m) && m >= 0 && m <= max) clean[k] = m;
        }
      }
      enqueue(['toon_preset', clean]);
    }
    if (cmd === 'ez_curve_save') enqueue([cmd]);
    if (['ez_curve_select', 'ez_curve_set', 'ez_curve_reset', 'ez_standard_set', 'ez_stretch_set', 'ez_min_normal_set', 'ez_min_cm_set', 'ez_bend_angle_set'].includes(cmd) && value && typeof value === 'object') {
      const last = queue.at(-1);
      if (cmd === 'ez_curve_set' && last?.[0] === cmd && last[1]?.graph === value.graph && last[1]?.part === value.part) {
        queue.pop();
      }
      enqueue([cmd, value]);
      return;
    }
  });

  const pair = () => {
    const [a, b] = pointers.values();
    return [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, Math.hypot((a[0] - b[0]) * innerWidth, (a[1] - b[1]) * innerHeight)];
  };
  const pos = e => [e.clientX / innerWidth, e.clientY / innerHeight];
  const dragPos = e => {
    const p = pos(e);
    return touchStart ? [(p[0] + touchStart[0]) / 2, (p[1] + touchStart[1]) / 2] : p;
  };
  let multi = false;
  addEventListener('pointerdown', e => {
    if (busy || e.target.tagName !== 'CANVAS') return;
    e.preventDefault();
    e.target.setPointerCapture(e.pointerId);
    if (e.button === 2) { pointers.set(e.pointerId, pos(e)); multi = true; enqueue(['cancel']); return; }
    pointers.set(e.pointerId, pos(e));
    multi = pointers.size > 1;
    touchStart = !multi && tool === 'pull' && e.pointerType === 'touch' ? pos(e) : null;
    enqueue(multi ? ['cancel'] : ['down', ...pos(e)]);
  }, true);
  addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    e.preventDefault();
    if (e.buttons === 2) { enqueue(['rotate', e.movementX, e.movementY]); return; }
    const old = pointers.size === 2 ? pair() : null;
    pointers.set(e.pointerId, pos(e));
    if (old) {
      const current = pair();
      enqueue(['orbit', current[0] - old[0], current[1] - old[1], Math.max(0.6, Math.min(1.6, old[2] / Math.max(1, current[2])))]);
    } else if (!multi) enqueue(['move', ...dragPos(e)]);
  }, true);
  function finish(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (!multi) enqueue(e.type === 'pointerup' ? ['up', ...dragPos(e)] : ['cancel']);
    if (!pointers.size) { touchStart = null; if (multi) enqueue(['sync']); multi = false; }
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) addEventListener(type, finish, true);
  addEventListener('blur', () => { pointers.clear(); enqueue(['cancel']); });
  addEventListener('wheel', e => { e.preventDefault(); enqueue(['orbit', 0, 0, Math.exp(Math.sign(e.deltaY) * 0.10)]); }, { passive: false });
  addEventListener('error', e => { if (e.message) fail('3D 실행 오류 · ' + e.message.slice(0, 90)); });
  addEventListener('DOMContentLoaded', () => {
    const c = document.querySelector('canvas');
    c.style.touchAction = 'none';
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
    c.addEventListener('webglcontextlost', () => fail('그래픽 연결이 끊겼습니다. 다시 시도해 주세요.'));
    if (!window.WebAssembly || !window.WebGL2RenderingContext) fail('WebGL 2 및 WebAssembly 지원 브라우저가 필요합니다.');
    const notice = document.getElementById('status-notice');
    if (notice) new MutationObserver(() => { if (notice.textContent.trim()) fail('3D 엔진 초기화 실패 · ' + notice.textContent.slice(0, 100)); }).observe(notice, { childList: true });
    const p = document.querySelector('progress');
    if (p) new MutationObserver(() => send({ type: 'cut-loading', progress: 0.7 * (p.value / p.max || 0) })).observe(p, { attributes: true });
  });
})();
