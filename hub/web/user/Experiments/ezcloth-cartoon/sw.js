const CACHE_NAME = 'ezcloth-cartoon-data-v1';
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

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const scopeUrl = new URL(self.registration.scope);
  const reqUrl = new URL(req.url);
  if (reqUrl.origin !== scopeUrl.origin || !reqUrl.pathname.startsWith(scopeUrl.pathname)) return;
  const rel = reqUrl.pathname.slice(scopeUrl.pathname.length);
  if (!Object.hasOwn(ASSET_HASHES, rel)) return;

  const cacheKey = versionedUrl(rel, ASSET_HASHES[rel]);
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
    const res = await fetch(req);
    if (res && res.ok && res.status === 200) {
      cache.put(cacheKey, res.clone()).catch(() => {});
    }
    return res;
  })());
});
