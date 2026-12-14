/* PlayHub sandbox bridge for ES-module singleplay arcade games. */
(function () {
  'use strict';
  const scriptEl = document.currentScript;
  const gameId = scriptEl?.dataset?.gameId || 'arcade-game';
  const embedded = parent !== window && new URLSearchParams(location.hash.slice(1)).has('nonce');
  const maxStorageBytes = 512 * 1024;
  const maxSaveLength = 60000;
  const encoder = new TextEncoder();

  // Prevent canvas tainting (SecurityError on getImageData) inside PlayHub's opaque-origin iframe or sandboxed CSP document.
  const opaqueOrigin = window.origin === 'null' || location.origin === 'null';
  if ((embedded || opaqueOrigin) && typeof window.Image === 'function') {
    const NativeImage = window.Image;
    window.Image = function PlayHubImage(w, h) {
      const img = arguments.length ? new NativeImage(w, h) : new NativeImage();
      img.crossOrigin = 'anonymous';
      return img;
    };
    window.Image.prototype = NativeImage.prototype;
  }

  function createMemoryStorage(onChange) {
    const map = new Map();
    let size = 0;
    const byteLen = v => encoder.encode(v).length;
    const storage = {
      get length() { return map.size; },
      key(index) { return [...map.keys()][Number(index) >>> 0] ?? null; },
      getItem(key) { return map.has(String(key)) ? map.get(String(key)) : null; },
      setItem(key, value) {
        key = String(key); value = String(value);
        const prev = map.get(key);
        if (prev === value) return;
        const next = size + byteLen(value) + (prev === undefined ? byteLen(key) : -byteLen(prev));
        if (next > maxStorageBytes) throw new DOMException('QuotaExceededError', 'QuotaExceededError');
        map.set(key, value); size = next; onChange?.();
      },
      removeItem(key) {
        key = String(key);
        const prev = map.get(key);
        if (prev === undefined) return;
        map.delete(key); size -= byteLen(key) + byteLen(prev); onChange?.();
      },
      clear() {
        if (!map.size) return;
        map.clear(); size = 0; onChange?.();
      }
    };
    return { storage, map, entries: () => [...map.entries()] };
  }

  let revision = 0;
  let writable = false;
  let saveTimer = null;
  let saving = false;

  const localMem = createMemoryStorage(() => {
    revision++;
    if (embedded && writable && !saveTimer && !saving) saveTimer = setTimeout(persist, 600);
  });
  const sessionMem = createMemoryStorage();

  function installSafeStorage(name, mem) {
    let broken = false;
    try {
      const s = window[name];
      const probe = '__playhub_probe__';
      s.setItem(probe, '1');
      s.removeItem(probe);
    } catch (_) {
      broken = true;
    }
    if (broken || embedded) {
      try {
        Object.defineProperty(window, name, { configurable: true, value: mem.storage });
      } catch (_) {}
    }
  }

  installSafeStorage('localStorage', localMem);
  installSafeStorage('sessionStorage', sessionMem);

  function buildSnapshot() {
    if (!writable || revision === 0) return null;
    const entries = localMem.entries();
    const payload = { gameId, schemaVersion: 1, legacyStorage: entries };
    if (JSON.stringify(payload).length > maxSaveLength) return null;
    return payload;
  }

  async function persist() {
    saveTimer = null;
    if (!embedded || !window.GameSDK || saving) return;
    saving = true;
    const v = revision;
    try {
      const snap = buildSnapshot();
      if (snap && v === revision) await window.GameSDK.save(snap);
    } catch (_) {
    } finally {
      saving = false;
      if (v !== revision) saveTimer = setTimeout(persist, 600);
    }
  }

  if (embedded && window.GameSDK) {
    window.GameSDK.onSnapshot(async () => buildSnapshot());
    window.GameSDK.connect().then(async () => {
      try {
        const res = await window.GameSDK.load();
        const saved = res?.value;
        if (saved && saved.gameId === gameId && Array.isArray(saved.legacyStorage)) {
          for (const pair of saved.legacyStorage) {
            if (Array.isArray(pair) && pair.length === 2 && typeof pair[0] === 'string' && typeof pair[1] === 'string') {
              localMem.map.set(pair[0], pair[1]);
            }
          }
        }
        writable = true;
      } catch (_) {
        writable = true;
      }
      try { await window.GameSDK.ready(); } catch (_) {}
      setInterval(() => {
        if (!document.hidden) window.GameSDK.activity().catch(() => {});
      }, 2000);
    }).catch(() => {});
  }
})();
