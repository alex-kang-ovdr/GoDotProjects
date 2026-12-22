import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  allowCloudRunSameHostOrigin,
  resolvePublicOrigin,
  rewriteSeoContent,
  rewriteProxyLocation,
  buildUpstreamRequestOptions,
  injectForgeStoreLinks,
  proxyRequest,
  attachEdgeCompressionAndEtag,
  serveStatic,
  createExperimentsGcsOverlay,
} from './hub/entrypoint.mjs';
import { loadMergedCatalog } from '../../store/server/index.mjs';
import { buildCatalogSqlite, openCatalogSqlite } from '../../store/server/catalog-sqlite.mjs';
import { createStoreApp } from '../../store/server/store-api.mjs';
import { SAMPLE_CATALOG } from '../../store/web/store-catalog.js';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createServer: createForgeServer } = require('../../forge/server.cjs');

test('buildUpstreamRequestOptions uses HTTPS + SNI servername for https upstreams and strips spoofed headers', () => {
  const { isHttps, options } = buildUpstreamRequestOptions(
    'https://playhub-forge-abc123-uw.a.run.app',
    {
      url: '/forge/api/health?x=1',
      method: 'GET',
      headers: {
        host: 'playhub-hub.a.run.app',
        'x-playhub-user': 'spoofed',
        'x-playhub-internal-secret': 'leak',
        'x-custom': 'ok',
      },
    },
    '/forge',
  );
  assert.equal(isHttps, true);
  assert.equal(options.hostname, 'playhub-forge-abc123-uw.a.run.app');
  assert.equal(options.port, 443);
  assert.equal(options.servername, 'playhub-forge-abc123-uw.a.run.app');
  assert.equal(options.path, '/api/health?x=1');
  assert.equal(options.headers.host, 'playhub-forge-abc123-uw.a.run.app');
  assert.equal(options.headers['x-playhub-user'], undefined);
  assert.equal(options.headers['x-playhub-internal-secret'], undefined);
  assert.equal(options.headers['x-custom'], 'ok');

  const httpRes = buildUpstreamRequestOptions(
    'http://127.0.0.1:4173',
    { url: '/forge/', method: 'GET', headers: {} },
    '/forge',
  );
  assert.equal(httpRes.isHttps, false);
  assert.equal(httpRes.options.port, '4173');
  assert.equal(httpRes.options.servername, undefined);
  assert.equal(httpRes.options.path, '/');
});

test('rewriteProxyLocation avoids double /forge prefix and preserves external/root redirects', () => {
  assert.equal(rewriteProxyLocation('/studio', '/forge'), '/forge/studio');
  assert.equal(rewriteProxyLocation('/forge/studio', '/forge'), '/forge/studio');
  assert.equal(rewriteProxyLocation('/forge', '/forge'), '/forge');
  assert.equal(rewriteProxyLocation('/forge?tab=1', '/forge'), '/forge?tab=1');
  assert.equal(rewriteProxyLocation('/forge-other', '/forge'), '/forge/forge-other');
  assert.equal(rewriteProxyLocation('/?view=account', '/forge'), '/?view=account');
  assert.equal(rewriteProxyLocation('//evil.example/a', '/forge'), '//evil.example/a');
  assert.equal(rewriteProxyLocation('https://accounts.google.com/o/oauth2', '/forge'), 'https://accounts.google.com/o/oauth2');
});

test('proxyRequest rewrites Location headers cleanly without duplicating /forge', async t => {
  const upstream = http.createServer((req, res) => {
    if (req.url === '/already-prefixed') {
      res.writeHead(302, { Location: '/forge/editor' });
      res.end();
      return;
    }
    if (req.url === '/unprefixed') {
      res.writeHead(302, { Location: '/editor' });
      res.end();
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  const upPort = upstream.address().port;

  const proxy = http.createServer((req, res) => {
    proxyRequest(req, res, `http://127.0.0.1:${upPort}`, '/forge');
  });
  await new Promise(resolve => proxy.listen(0, '127.0.0.1', resolve));
  const proxyPort = proxy.address().port;

  t.after(async () => {
    await new Promise(resolve => proxy.close(resolve));
    await new Promise(resolve => upstream.close(resolve));
  });

  const r1 = await fetch(`http://127.0.0.1:${proxyPort}/forge/already-prefixed`, { redirect: 'manual' });
  assert.equal(r1.status, 302);
  assert.equal(r1.headers.get('location'), '/forge/editor');

  const r2 = await fetch(`http://127.0.0.1:${proxyPort}/forge/unprefixed`, { redirect: 'manual' });
  assert.equal(r2.status, 302);
  assert.equal(r2.headers.get('location'), '/forge/editor');
});

test('allowCloudRunSameHostOrigin permits matching *.run.app same-host origin and rejects external origins', () => {
  const origins = ['https://playhub-hub-hash-uw.a.run.app'];
  const allowed = allowCloudRunSameHostOrigin(
    { headers: { host: 'playhub-hub-88778617121.us-west1.run.app', origin: 'https://playhub-hub-88778617121.us-west1.run.app' } },
    origins,
    { K_SERVICE: 'playhub-hub' },
  );
  assert.equal(allowed, true);
  assert.ok(origins.includes('https://playhub-hub-88778617121.us-west1.run.app'));

  const deniedExternal = allowCloudRunSameHostOrigin(
    { headers: { host: 'playhub-hub-88778617121.us-west1.run.app', origin: 'https://evil.example.com' } },
    origins,
    { K_SERVICE: 'playhub-hub' },
  );
  assert.equal(deniedExternal, false);
  assert.ok(!origins.includes('https://evil.example.com'));

  const deniedLocal = allowCloudRunSameHostOrigin(
    { headers: { host: 'playhub-hub-88778617121.us-west1.run.app', origin: 'https://playhub-hub-88778617121.us-west1.run.app' } },
    ['http://localhost:8080'],
    {},
  );
  assert.equal(deniedLocal, false);
});

test('attachEdgeCompressionAndEtag strips Transfer-Encoding on chunked proxied JSON and serves gzip + 304 ETag', async t => {
  const payload = JSON.stringify({
    ok: true,
    templates: Array.from({ length: 40 }, (_, i) => ({ id: `tpl-${i}`, title: `Template ${i}`, summary: 'Shared runtime template entry' })),
  });
  const upstream = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.write(payload.slice(0, 500));
    res.end(payload.slice(500));
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  const upPort = upstream.address().port;

  const proxy = http.createServer((req, res) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    attachEdgeCompressionAndEtag(req, res, pathname);
    proxyRequest(req, res, `http://127.0.0.1:${upPort}`, '/forge');
  });
  await new Promise(resolve => proxy.listen(0, '127.0.0.1', resolve));
  const proxyPort = proxy.address().port;

  t.after(async () => {
    await new Promise(resolve => proxy.close(resolve));
    await new Promise(resolve => upstream.close(resolve));
  });

  const rawGet = (headers = {}) => new Promise((resolve, reject) => {
    const req = http.request(`http://127.0.0.1:${proxyPort}/forge/api/platform/templates`, { method: 'GET', headers }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });

  const r1 = await rawGet({ 'Accept-Encoding': 'gzip' });
  assert.equal(r1.status, 200);
  assert.equal(r1.headers['content-encoding'], 'gzip');
  assert.equal(r1.headers['transfer-encoding'], undefined, 'Transfer-Encoding must be stripped when Content-Length is set');
  assert.equal(Number(r1.headers['content-length']), r1.body.length);
  assert.ok(r1.body.length < Buffer.byteLength(payload));
  assert.equal(zlib.gunzipSync(r1.body).toString('utf8'), payload);
  assert.ok(r1.headers.etag);

  const r2 = await rawGet({ 'Accept-Encoding': 'gzip', 'If-None-Match': r1.headers.etag });
  assert.equal(r2.status, 304);
  assert.equal(r2.body.length, 0);

  const r3 = await rawGet({ 'Accept-Encoding': 'br, gzip' });
  assert.equal(r3.status, 200);
  assert.equal(r3.headers['content-encoding'], 'br');
  assert.equal(r3.headers['transfer-encoding'], undefined);
  assert.equal(zlib.brotliDecompressSync(r3.body).toString('utf8'), payload);
});

test('serveStatic supports cached Brotli/Gzip and ETag 304 Not Modified', async t => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-static-br-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
  const content = 'window.LOCALE_DATA=' + JSON.stringify(Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`k${i}`, `Translated text string number ${i}`]))) + ';\n';
  fs.writeFileSync(path.join(tmpDir, 'locale-data.js'), content, 'utf8');

  const srv = http.createServer((req, res) => serveStatic(req, res, tmpDir));
  await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;
  t.after(() => new Promise(resolve => srv.close(resolve)));

  const rawGet = (hdrs = {}) => new Promise((resolve, reject) => {
    const req = http.request(`http://127.0.0.1:${port}/locale-data.js`, { headers: hdrs }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });

  const br1 = await rawGet({ 'Accept-Encoding': 'br, gzip' });
  assert.equal(br1.status, 200);
  assert.equal(br1.headers['content-encoding'], 'br');
  assert.ok(br1.headers.etag);
  assert.ok(br1.body.length < Buffer.byteLength(content) * 0.5);
  assert.equal(zlib.brotliDecompressSync(br1.body).toString('utf8'), content);

  const cond = await rawGet({ 'Accept-Encoding': 'br, gzip', 'If-None-Match': br1.headers.etag });
  assert.equal(cond.status, 304);
  assert.equal(cond.body.length, 0);

  const gz = await rawGet({ 'Accept-Encoding': 'gzip' });
  assert.equal(gz.status, 200);
  assert.equal(gz.headers['content-encoding'], 'gzip');
  assert.equal(zlib.gunzipSync(gz.body).toString('utf8'), content);
});

test('loadMergedCatalog reads precompressed collected-catalog.json.gz when uncompressed JSON is absent', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'store-gz-catalog-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'data'), { recursive: true });
    const gz = zlib.gzipSync(JSON.stringify({ items: [] }));
    fs.writeFileSync(path.join(tmpDir, 'data', 'collected-catalog.json.gz'), gz);
    const catalog = loadMergedCatalog(tmpDir);
    assert.ok(Array.isArray(catalog) && catalog.length > 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('forge/server.cjs serves precompressed-only vendor-release (.br/.gz + wasm-meta.json) with identity fallback', async t => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-precomp-'));

  const jsRaw = Buffer.from('console.log("godot-editor-release");'.repeat(20), 'utf8');
  const wasmRaw = Buffer.concat([Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]), Buffer.alloc(2048, 0x42)]);
  fs.writeFileSync(path.join(tmpDir, 'godot.editor.js.gz'), zlib.gzipSync(jsRaw));
  fs.writeFileSync(path.join(tmpDir, 'godot.editor.js.br'), zlib.brotliCompressSync(jsRaw));
  fs.writeFileSync(path.join(tmpDir, 'godot.editor.wasm.gz'), zlib.gzipSync(wasmRaw));
  fs.writeFileSync(path.join(tmpDir, 'godot.editor.wasm.br'), zlib.brotliCompressSync(wasmRaw));
  const tag = `${wasmRaw.length}-deadbeef`;
  fs.writeFileSync(path.join(tmpDir, 'wasm-meta.json'), JSON.stringify({
    rawBytes: wasmRaw.length,
    validWasm: true,
    debugSymbolsStripped: true,
    contentTag: tag,
  }));

  const srv = createForgeServer({ webEditorVendorDir: tmpDir, hubAuth: false });
  await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;
  t.after(async () => {
    await new Promise(resolve => { srv.close(resolve); srv.closeAllConnections?.(); });
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const rawGet = (p, hdrs = {}) => new Promise((resolve, reject) => {
    const req = http.request(`http://127.0.0.1:${port}${p}`, { headers: hdrs }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });

  const healthRes = await rawGet('/api/health');
  const health = JSON.parse(healthRes.body.toString('utf8'));
  assert.equal(health.webEditorWasmRelease, true);
  assert.equal(health.webEditorWasmBytes, wasmRaw.length);
  assert.equal(health.webEditorWasmTag, tag);

  const brRes = await rawGet(`/OfficialGodot/vendor/v/${tag}/godot.editor.wasm`, { 'Accept-Encoding': 'br, gzip' });
  assert.equal(brRes.status, 200);
  assert.equal(brRes.headers['content-encoding'], 'br');
  assert.equal(brRes.headers['cache-control'], 'public, max-age=31536000, immutable');
  assert.ok(zlib.brotliDecompressSync(brRes.body).equals(wasmRaw));

  const gzRes = await rawGet('/OfficialGodot/vendor/godot.editor.js', { 'Accept-Encoding': 'gzip' });
  assert.equal(gzRes.status, 200);
  assert.equal(gzRes.headers['content-encoding'], 'gzip');
  assert.ok(zlib.gunzipSync(gzRes.body).equals(jsRaw));

  const plainRes = await rawGet('/OfficialGodot/vendor/godot.editor.js', { 'Accept-Encoding': 'identity' });
  assert.equal(plainRes.status, 200);
  assert.equal(plainRes.headers['content-encoding'], undefined);
  assert.ok(plainRes.body.equals(jsRaw));
});

test('attachEdgeCompressionAndEtag emits public CDN-Cache-Control for anonymous catalogs and private no-store for authenticated requests', async t => {
  const payload = JSON.stringify({ items: Array.from({ length: 20 }, (_, i) => ({ id: i, name: `game-${i}` })) });
  const srv = http.createServer((req, res) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    attachEdgeCompressionAndEtag(req, res, pathname);
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(payload);
  });
  await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;
  t.after(() => new Promise(resolve => { srv.close(resolve); srv.closeAllConnections?.(); }));

  const rawGet = (p, hdrs = {}) => new Promise((resolve, reject) => {
    const req = http.request(`http://127.0.0.1:${port}${p}`, { headers: hdrs }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });

  const anonGames = await rawGet('/api/games', { 'Accept-Encoding': 'br' });
  assert.equal(anonGames.status, 200);
  assert.match(String(anonGames.headers['cache-control']), /public.*s-maxage=300/);
  assert.match(String(anonGames.headers['cdn-cache-control']), /public.*max-age=300/);

  const authStore = await rawGet('/api/store/catalog?limit=12', { 'Accept-Encoding': 'br', Cookie: 'playhub_session=secret' });
  assert.equal(authStore.status, 200);
  assert.equal(authStore.headers['cache-control'], 'private, no-cache');
  assert.equal(authStore.headers['cdn-cache-control'], 'no-store');
});

test('SQLite-backed Store catalog serves filtered queries, slug detail, and SHA-256 verified artifacts with parity', async t => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'store-sqlite-test-'));
  let app = null;
  t.after(async () => {
    if (app) await app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
  const dbPath = path.join(tmpDir, 'collected-catalog.sqlite');
  const built = buildCatalogSqlite({ entries: SAMPLE_CATALOG, collectedCount: 0, dbPath });
  assert.equal(built.count, SAMPLE_CATALOG.length);

  const reader = openCatalogSqlite(dbPath);
  try {
    assert.equal(reader.meta.catalog_total, SAMPLE_CATALOG.length);
    const pkgOnly = reader.query({ release_kind: 'package' }, { paginate: true, page: 1, limit: 10 });
    assert.ok(pkgOnly.total >= 1);
    assert.ok(pkgOnly.items.every(i => i.release_kind === 'package'));
    const qMatch = reader.query({ q: 'fortress' }, { paginate: true, page: 1, limit: 10 });
    assert.ok(qMatch.items.some(i => i.asset_id === 'lowpoly-fortress-pack'));
  } finally {
    reader.close();
  }

  app = createStoreApp({
    dataDir: path.join(tmpDir, 'saved'),
    serveStatic: false,
    catalogDbPath: dbPath,
  });
  const addr = await app.listen(0, '127.0.0.1');

  const health = await (await fetch(`http://127.0.0.1:${addr.port}/api/store/health`)).json();
  assert.equal(health.catalog_backend, 'sqlite');
  assert.equal(health.catalog_count, SAMPLE_CATALOG.length);

  const catRes = await (await fetch(`http://127.0.0.1:${addr.port}/api/store/catalog?release_kind=package&limit=2&page=1`)).json();
  assert.equal(catRes.items.length, 2);
  assert.equal(catRes.catalog_total, SAMPLE_CATALOG.length);

  const detail = await (await fetch(`http://127.0.0.1:${addr.port}/api/store/packages/lowpoly-fortress-pack`)).json();
  assert.equal(detail.asset_id, 'lowpoly-fortress-pack');

  const artRes = await fetch(`http://127.0.0.1:${addr.port}${detail.artifact_url}`);
  assert.equal(artRes.status, 200);
  assert.equal(artRes.headers.get('x-playforge-artifact-digest'), detail.artifact_digest);
});

test('serveStatic rewrites baked localhost:8080 SEO URLs to active Cloud Run publicOrigin', async t => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-seo-rewrite-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(tmpDir, 'index.html'), '<html><head><link rel="canonical" href="http://localhost:8080/"></head><body></body></html>', 'utf8');
  fs.writeFileSync(path.join(tmpDir, 'robots.txt'), 'User-agent: *\nDisallow: /\nSitemap: http://localhost:8080/sitemap.xml\n', 'utf8');
  fs.writeFileSync(path.join(tmpDir, 'sitemap.xml'), '<?xml version="1.0"?><urlset><url><loc>http://localhost:8080/</loc></url></urlset>', 'utf8');

  const srv = http.createServer((req, res) => serveStatic(req, res, tmpDir, {
    publicOrigin: resolvePublicOrigin(req, '', { K_SERVICE: 'playhub-hub' }),
    searchIndexingEnabled: false,
  }));
  await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;
  t.after(() => new Promise(resolve => srv.close(resolve)));

  const rawGet = p => new Promise((resolve, reject) => {
    const req = http.request(`http://127.0.0.1:${port}${p}`, {
      headers: { Host: 'playhub-hub-88778617121.us-west1.run.app', 'Accept-Encoding': 'identity' },
    }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    });
    req.on('error', reject);
    req.end();
  });

  const idx = await rawGet('/');
  const robots = await rawGet('/robots.txt');
  const sitemap = await rawGet('/sitemap.xml');

  assert.match(idx, /https:\/\/playhub-hub-88778617121\.us-west1\.run\.app\//);
  assert.doesNotMatch(idx, /localhost:8080/);
  assert.match(robots, /Sitemap: https:\/\/playhub-hub-88778617121\.us-west1\.run\.app\/sitemap\.xml/);
  assert.match(sitemap, /https:\/\/playhub-hub-88778617121\.us-west1\.run\.app\//);
  assert.doesNotMatch(rewriteSeoContent('Disallow: /\nSitemap: http://localhost:8080/sitemap.xml', '/robots.txt', '.txt', 'https://playhub.example', true), /^Disallow:\s*\/$/m);
});

test('forge/server.cjs allows direct guest access without login gate when allowGuest is enabled', async t => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-guest-direct-'));
  const srv = createForgeServer({
    hubAuth: {
      verifyUrl: 'http://127.0.0.1:9/internal/session/verify',
      internalSecret: 'g'.repeat(32),
      accountsDirectory: path.join(tmpDir, 'accounts'),
      studioDirectory: path.join(tmpDir, 'studios'),
    },
    allowGuest: true,
    buildDirectory: path.join(tmpDir, 'builds'),
  });
  await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;
  t.after(async () => {
    await new Promise(resolve => { srv.close(resolve); srv.closeAllConnections?.(); });
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const htmlRes = await fetch(`http://127.0.0.1:${port}/OfficialGodot/index.html`, {
    headers: { Accept: 'text/html' },
  });
  assert.equal(htmlRes.status, 200);
  const html = await htmlRes.text();
  assert.doesNotMatch(html, /PlayForge 로그인 필요/);
  assert.doesNotMatch(html, /PlayHub 로그인이 필요합니다/);

  const sessRes = await fetch(`http://127.0.0.1:${port}/api/session`);
  assert.equal(sessRes.status, 200);
  const sess = await sessRes.json();
  assert.equal(sess.authenticated, true);
  assert.equal(sess.guest, true);
  assert.equal(sess.displayName, '게스트');
  assert.match(sess.accountKey, /^[a-f0-9]{64}$/);
});

test('proxyRequest + attachEdgeCompressionAndEtag rejects truncated upstream JSON with 502 instead of 200 truncated body', async t => {
  const fullPayload = JSON.stringify({ ok: true, blob: 'x'.repeat(200000) });
  const partialPayload = fullPayload.slice(0, 64000);

  const upstream = http.createServer((req, res) => {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(fullPayload),
    });
    res.write(partialPayload, () => {
      // Simulate premature upstream socket drop mid-JSON
      req.socket.destroy();
    });
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  const upPort = upstream.address().port;

  const proxy = http.createServer((req, res) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    attachEdgeCompressionAndEtag(req, res, pathname);
    proxyRequest(req, res, `http://127.0.0.1:${upPort}`, '/forge');
  });
  await new Promise(resolve => proxy.listen(0, '127.0.0.1', resolve));
  const proxyPort = proxy.address().port;

  t.after(async () => {
    await new Promise(resolve => { proxy.close(resolve); proxy.closeAllConnections?.(); });
    await new Promise(resolve => { upstream.close(resolve); upstream.closeAllConnections?.(); });
  });

  const res = await fetch(`http://127.0.0.1:${proxyPort}/forge/api/platform/projects/0bd41315e1caad182f0fbc44`, {
    headers: { 'Accept-Encoding': 'br, gzip' },
  });
  assert.equal(res.status, 502);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.match(String(body.error), /^UPSTREAM_/);
});

test('forge/server.cjs JSON responses include explicit Content-Length for truncation detection', async t => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-json-cl-'));
  const srv = createForgeServer({
    hubAuth: false,
    platformWorkspace: path.join(tmpDir, 'platform'),
    buildDirectory: path.join(tmpDir, 'builds'),
  });
  await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;
  t.after(async () => {
    await new Promise(resolve => { srv.close(resolve); srv.closeAllConnections?.(); });
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const res = await fetch(`http://127.0.0.1:${port}/api/platform/templates`);
  assert.equal(res.status, 200);
  const cl = Number(res.headers.get('content-length'));
  const raw = Buffer.from(await res.arrayBuffer());
  assert.equal(cl, raw.length, 'platform-api JSON responses must send exact Content-Length');

  const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
  assert.equal(healthRes.status, 200);
  const hcl = Number(healthRes.headers.get('content-length'));
  const hraw = Buffer.from(await healthRes.arrayBuffer());
  assert.equal(hcl, hraw.length, 'server.cjs json() responses must send exact Content-Length');
});

test('injectForgeStoreLinks injects Asset Store entry links idempotently into Forge main HTML', async t => {
  const sampleHtml = '<html><body><button id="desktopDownloadBtn">⬇ 설치버전</button><button id="sidebarDesktopDownloadBtn">⬇ 설치버전 다운로드</button></body></html>';
  const once = injectForgeStoreLinks(sampleHtml);
  assert.match(once, /data-testid="forge-store-btn"[^>]*>🧩 에셋 스토어<\/a>/);
  assert.match(once, /data-testid="forge-sidebar-store-link"[^>]*>🧩 에셋 스토어 \(11,830\+\)<\/a>/);
  assert.equal(injectForgeStoreLinks(once), once, 'must be idempotent when Forge HTML already includes store links');

  const upstream = http.createServer((req, res) => {
    const gz = zlib.gzipSync(Buffer.from(sampleHtml, 'utf8'));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Encoding': 'gzip', 'Content-Length': gz.length });
    res.end(gz);
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  const upPort = upstream.address().port;

  const proxy = http.createServer((req, res) => {
    proxyRequest(req, res, `http://127.0.0.1:${upPort}`, '/forge', null, { transformHtml: injectForgeStoreLinks });
  });
  await new Promise(resolve => proxy.listen(0, '127.0.0.1', resolve));
  const proxyPort = proxy.address().port;
  t.after(async () => {
    await new Promise(resolve => { proxy.close(resolve); proxy.closeAllConnections?.(); });
    await new Promise(resolve => { upstream.close(resolve); upstream.closeAllConnections?.(); });
  });

  const res = await fetch(`http://127.0.0.1:${proxyPort}/forge/OfficialGodot/`);
  assert.equal(res.status, 200);
  const body = await res.text();
  assert.match(body, /href="\/store\/" data-testid="forge-store-btn"/);
  assert.match(body, /href="\/store\/" data-testid="forge-sidebar-store-link"/);
});

test('createExperimentsGcsOverlay serves GCS objects first with ETag/no-store CDN headers and falls back cleanly on 404', async t => {
  const objects = new Map([
    ['experiments/index.html', '<!doctype html><html><body>GCS Portal</body></html>'],
    ['experiments/demo-live/index.html', '<!doctype html><html><body>GCS Demo Live</body></html>'],
    ['experiments/demo-live/data.json', '{"ok":true}'],
  ]);
  const overlay = createExperimentsGcsOverlay({
    bucket: 'playhub-dev-deploy-2611',
    prefix: 'experiments',
    getAccessToken: async () => 'test-token',
    fetchImpl: async (url, opts) => {
      assert.equal(opts.headers.Authorization, 'Bearer test-token');
      const m = String(url).match(/\/o\/([^?]+)\?alt=media$/);
      const key = m ? decodeURIComponent(m[1]) : '';
      if (!objects.has(key)) return new Response('not found', { status: 404 });
      return new Response(objects.get(key), { status: 200 });
    },
  });
  assert.ok(overlay);

  const tmpStatic = fs.mkdtempSync(path.join(os.tmpdir(), 'exp-overlay-fallback-'));
  fs.mkdirSync(path.join(tmpStatic, 'Experiments/baked-only'), { recursive: true });
  fs.writeFileSync(path.join(tmpStatic, 'Experiments/baked-only/index.html'), '<!doctype html><html><body>Baked Fallback</body></html>', 'utf8');

  const srv = http.createServer((req, res) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    void overlay.tryServe(req, res, pathname).then(served => {
      if (!served && !res.headersSent) serveStatic(req, res, fs.realpathSync(tmpStatic));
    });
  });
  await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;
  t.after(async () => {
    await new Promise(resolve => { srv.close(resolve); srv.closeAllConnections?.(); });
    fs.rmSync(tmpStatic, { recursive: true, force: true });
  });

  const base = `http://127.0.0.1:${port}`;
  const rRoot = await fetch(`${base}/Experiments`);
  assert.equal(rRoot.status, 200);
  assert.equal(rRoot.headers.get('x-playhub-experiments-source'), 'gcs');
  assert.equal(rRoot.headers.get('cdn-cache-control'), 'no-store');
  assert.match(await rRoot.text(), /GCS Portal/);

  const etag = rRoot.headers.get('etag');
  assert.ok(etag);
  const r304 = await fetch(`${base}/Experiments`, { headers: { 'If-None-Match': etag } });
  assert.equal(r304.status, 304);

  const rSub = await fetch(`${base}/Experiments/demo-live`);
  assert.equal(rSub.status, 200);
  assert.match(await rSub.text(), /GCS Demo Live/);

  const rFallback = await fetch(`${base}/Experiments/baked-only/`);
  assert.equal(rFallback.status, 200);
  assert.equal(rFallback.headers.get('x-playhub-experiments-source'), null);
  assert.match(await rFallback.text(), /Baked Fallback/);

  const r404 = await fetch(`${base}/Experiments/missing-exp/`);
  assert.equal(r404.status, 404);
  assert.equal(r404.headers.get('cache-control'), 'no-store');

  assert.deepEqual(overlay.resolveRelativeObject('/Experiments/%2e%2e/secret.txt'), { error: 400 });
  assert.deepEqual(overlay.resolveRelativeObject('/Experiments/.hidden/index.html'), { error: 400 });
  const rawHiddenStatus = await new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: '/Experiments/.hidden/index.html', method: 'GET' }, res => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on('error', reject);
    req.end();
  });
  assert.equal(rawHiddenStatus, 400);
});

test('createExperimentsGcsOverlay blocks _-prefixed paths, honors _deleted.json/markDeleted tombstones, and restores on republish', async t => {
  const objects = new Map([
    ['experiments/_deleted.json', JSON.stringify({ schemaVersion: 1, deleted: { 'baked-deleted': { deletedAt: '2026-12-23T00:00:00Z' } } })],
  ]);
  const overlay = createExperimentsGcsOverlay({
    bucket: 'playhub-dev-deploy-2611',
    prefix: 'experiments',
    deletedCacheTtlMs: 0,
    getAccessToken: async () => 'test-token',
    fetchImpl: async url => {
      const m = String(url).match(/\/o\/([^?]+)\?alt=media$/);
      const key = m ? decodeURIComponent(m[1]) : '';
      if (!objects.has(key)) return new Response('not found', { status: 404 });
      return new Response(objects.get(key), { status: 200 });
    },
  });

  const tmpStatic = fs.mkdtempSync(path.join(os.tmpdir(), 'exp-overlay-tombstone-'));
  for (const slug of ['baked-deleted', 'runtime-deleted']) {
    fs.mkdirSync(path.join(tmpStatic, `Experiments/${slug}`), { recursive: true });
    fs.writeFileSync(path.join(tmpStatic, `Experiments/${slug}/index.html`), `<html>${slug}</html>`, 'utf8');
  }

  const srv = http.createServer((req, res) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    void overlay.tryServe(req, res, pathname).then(served => {
      if (!served && !res.headersSent) serveStatic(req, res, fs.realpathSync(tmpStatic));
    });
  });
  await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;
  t.after(async () => {
    await new Promise(resolve => { srv.close(resolve); srv.closeAllConnections?.(); });
    fs.rmSync(tmpStatic, { recursive: true, force: true });
  });

  const base = `http://127.0.0.1:${port}`;
  assert.deepEqual(overlay.resolveRelativeObject('/Experiments/_deleted.json'), { error: 404 });
  const deletedJsonRes = await fetch(`${base}/Experiments/_deleted.json`);
  assert.equal(deletedJsonRes.status, 404);

  // Tombstone in GCS _deleted.json blocks baked static fallback
  const rTombstone = await fetch(`${base}/Experiments/baked-deleted/`);
  assert.equal(rTombstone.status, 404);
  assert.equal(rTombstone.headers.get('x-playhub-experiments-source'), 'gcs-deleted');

  // Before markDeleted, baked static fallback still serves
  const rBefore = await fetch(`${base}/Experiments/runtime-deleted/`);
  assert.equal(rBefore.status, 200);

  // After markDeleted, baked fallback is blocked immediately
  overlay.markDeleted('runtime-deleted');
  const rAfter = await fetch(`${base}/Experiments/runtime-deleted/`);
  assert.equal(rAfter.status, 404);
  assert.equal(rAfter.headers.get('x-playhub-experiments-source'), 'gcs-deleted');

  // Republishing the same slug into GCS serves 200 again
  objects.set('experiments/runtime-deleted/index.html', '<html>Republished</html>');
  const rRepublished = await fetch(`${base}/Experiments/runtime-deleted/`);
  assert.equal(rRepublished.status, 200);
  assert.equal(rRepublished.headers.get('x-playhub-experiments-source'), 'gcs');
  assert.match(await rRepublished.text(), /Republished/);
});
