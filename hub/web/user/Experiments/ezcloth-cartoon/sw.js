const CACHE_NAME = 'ezcloth-cartoon-data-v2';
// Replaced at build time by build_cartoon_lab_web.ps1 with SHA-256 hashes
// for heavy static data ONLY (engine wasm/pck/js and character .glb/_thumb.jpg).
// All settings/configs (*.json, *.html, bridge.js, sw.js, /api/*) are excluded.
const ASSET_HASHES = {};

function versionedUrl(rel, hash) {
  const u = new URL(rel, self.registration.scope);
  u.search = `?v=${hash}`;
  return u.href;
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(n => n !== CACHE_NAME).map(n => caches.delete(n)));
    const cache = await caches.open(CACHE_NAME);
    const keep = new Set(
      Object.entries(ASSET_HASHES).map(([rel, hash]) => versionedUrl(rel, hash))
    );
    const stored = await cache.keys();
    await Promise.all(
      stored.filter(req => !keep.has(req.url)).map(req => cache.delete(req))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  const data = event.data;
  if (!data || data.type !== 'clear-actor-cache' || !data.role) return;
  const targets = new Set([
    `assets/${data.role}.glb`,
    `assets/${data.role}_thumb.jpg`,
  ]);
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const scopePath = new URL(self.registration.scope).pathname;
    const stored = await cache.keys();
    await Promise.all(
      stored.filter(req => {
        const u = new URL(req.url);
        if (!u.pathname.startsWith(scopePath)) return false;
        return targets.has(u.pathname.slice(scopePath.length));
      }).map(req => cache.delete(req))
    );
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const scopeUrl = new URL(self.registration.scope);
  const reqUrl = new URL(req.url);
  if (reqUrl.origin !== scopeUrl.origin || !reqUrl.pathname.startsWith(scopeUrl.pathname)) return;
  const rel = reqUrl.pathname.slice(scopeUrl.pathname.length);
  if (!Object.hasOwn(ASSET_HASHES, rel)) return;

  const cacheKey = versionedUrl(rel, ASSET_HASHES[rel]);
  const forceFresh = reqUrl.searchParams.has('bust') || req.cache === 'no-store' || req.cache === 'reload';
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    if (!forceFresh) {
      const hit = await cache.match(cacheKey);
      if (hit) return hit;
    }
    const freshReq = new Request(cacheKey, { cache: 'no-store' });
    const res = await fetch(freshReq);
    if (res && res.ok && res.status === 200) {
      cache.put(cacheKey, res.clone()).catch(() => {});
    }
    return res;
  })());
});
