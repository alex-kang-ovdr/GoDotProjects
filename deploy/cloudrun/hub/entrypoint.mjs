import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../../hub/server/app.mjs';
import { assertRuntimeOutput } from '../../../hub/tools/runtime-output.cjs';
import { createStoreProxy } from '../../../hub/tools/store-proxy.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
const hubRoot = path.join(repoRoot, 'hub');

const ROLE = (process.env.PLAYHUB_ROLE || 'public').trim().toLowerCase();
if (!['public', 'admin'].includes(ROLE)) {
  throw new Error('PLAYHUB_ROLE must be "public" or "admin"');
}

function readDistApiPort(surface, globalName, fallback) {
  try {
    const script = fs.readFileSync(path.join(hubRoot, 'dist', surface, 'config.js'), 'utf8');
    const match = script.match(new RegExp('^window\\.' + globalName + '=(.+);\\s*$', 's'));
    const parsed = JSON.parse(match?.[1] || '{}');
    if (Number.isInteger(parsed.apiPort) && parsed.apiPort > 0) return parsed.apiPort;
  } catch {}
  return fallback;
}

const EDGE_PORT = Number(process.env.PORT || 8080);
const DIST_PUBLIC_PORT = Number(process.env.PLAYHUB_DIST_PUBLIC_PORT || readDistApiPort('user', 'PLAYHUB_CONFIG', 8090));
const DIST_ADMIN_PORT = Number(process.env.PLAYHUB_DIST_ADMIN_PORT || readDistApiPort('admin', 'PLAYHUB_ADMIN_CONFIG', 8091));
const PUBLIC_ORIGIN = (process.env.PLAYHUB_PUBLIC_ORIGIN || '').trim().replace(/\/$/, '');
const FORGE_UPSTREAM = (process.env.PLAYHUB_FORGE_UPSTREAM || '').trim().replace(/\/$/, '');
const STORE_UPSTREAM_ENV = (process.env.PLAYHUB_STORE_UPSTREAM || '').trim().replace(/\/$/, '');
const ALLOW_REMOTE_VERIFY = process.env.PLAYHUB_FORGE_REMOTE_VERIFY === '1';
const DATA_DIR = path.resolve(process.env.PLAYHUB_DATA_DIR || '/tmp/playhub-data');
const FORGE_DIR = path.resolve(process.env.PLAYHUB_FORGE_DIR || '/tmp/playhub-forge');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.pdf': 'application/pdf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.wasm': 'application/wasm',
  '.pck': 'application/octet-stream',
};

const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.xml', '.txt', '.md', '.csv', '.gltf', '.wasm']);
const STRIP_HEADERS = new Set([
  'x-playhub-internal-secret',
  'x-playhub-user',
  'x-playhub-account-key',
  'x-forwarded-user',
  'x-forwarded-email',
  'forwarded',
]);

function buildConfig() {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  fs.mkdirSync(FORGE_DIR, { recursive: true, mode: 0o700 });

  const fallbackOrigin = PUBLIC_ORIGIN || `http://localhost:${EDGE_PORT}`;
  const isHttps = fallbackOrigin.startsWith('https://');
  const origins = [fallbackOrigin];
  if (process.env.PLAYHUB_EXTRA_ORIGINS) {
    for (const o of process.env.PLAYHUB_EXTRA_ORIGINS.split(',').map(s => s.trim()).filter(Boolean)) {
      if (!origins.includes(o)) origins.push(o);
    }
  }

  const adminSalt = process.env.PLAYHUB_ADMIN_SALT || crypto.randomBytes(16).toString('hex');
  const adminPasswordHash = process.env.PLAYHUB_ADMIN_PASSWORD_HASH ||
    crypto.scryptSync(process.env.PLAYHUB_ADMIN_PASSWORD || crypto.randomBytes(24).toString('hex'), adminSalt, 64).toString('hex');

  const google = (process.env.PLAYHUB_GOOGLE_CLIENT_ID && process.env.PLAYHUB_GOOGLE_CLIENT_SECRET)
    ? {
        clientId: process.env.PLAYHUB_GOOGLE_CLIENT_ID,
        clientSecret: process.env.PLAYHUB_GOOGLE_CLIENT_SECRET,
        redirectUri: process.env.PLAYHUB_GOOGLE_REDIRECT_URI || `${fallbackOrigin}/api/auth/google/callback`,
      }
    : {};
  const naver = (process.env.PLAYHUB_NAVER_CLIENT_ID && process.env.PLAYHUB_NAVER_CLIENT_SECRET)
    ? {
        clientId: process.env.PLAYHUB_NAVER_CLIENT_ID,
        clientSecret: process.env.PLAYHUB_NAVER_CLIENT_SECRET,
        redirectUri: process.env.PLAYHUB_NAVER_REDIRECT_URI || `${fallbackOrigin}/api/auth/naver/callback`,
      }
    : {};
  const builtinOAuthFallback = !['0', 'false', 'off', 'no'].includes(
    String(process.env.PLAYHUB_OAUTH_BUILTIN_FALLBACK || '1').trim().toLowerCase()
  );

  const forgeInternalSecret = String(process.env.PLAYHUB_FORGE_INTERNAL_SECRET || '');
  const remoteForgeConfigured = Boolean(FORGE_UPSTREAM) && forgeInternalSecret.length >= 32;
  const forgeEnabled = (process.env.PLAYHUB_FORGE_ENABLED === 'true' && isHttps) || remoteForgeConfigured;

  return {
    publicHost: '127.0.0.1',
    adminHost: '127.0.0.1',
    publicPort: DIST_PUBLIC_PORT,
    adminPort: DIST_ADMIN_PORT,
    userOrigins: origins,
    adminOrigins: [
      `http://127.0.0.1:${EDGE_PORT}`,
      `http://localhost:${EDGE_PORT}`,
      ...(ROLE === 'admin' && PUBLIC_ORIGIN ? [PUBLIC_ORIGIN] : []),
    ],
    userBaseUrl: fallbackOrigin,
    publicBaseUrl: fallbackOrigin,
    adminBaseUrl: (ROLE === 'admin' && PUBLIC_ORIGIN) ? PUBLIC_ORIGIN : `http://127.0.0.1:${EDGE_PORT}`,
    dataDir: DATA_DIR,
    secureCookies: process.env.PLAYHUB_SECURE_COOKIES ? process.env.PLAYHUB_SECURE_COOKIES === 'true' : isHttps,
    searchIndexingEnabled: process.env.PLAYHUB_SEARCH_INDEXING === 'true',
    google,
    naver,
    auth: {
      emailEnabled: true,
      builtinOAuthFallback,
    },
    admin: {
      username: process.env.PLAYHUB_ADMIN_USERNAME || 'admin',
      passwordHash: adminPasswordHash,
      salt: adminSalt,
      localAutoLogin: false,
    },
    forge: {
      enabled: forgeEnabled,
      ...(remoteForgeConfigured ? { mode: 'remote', baseUrl: FORGE_UPSTREAM } : {}),
      directory: FORGE_DIR,
      internalSecret: forgeInternalSecret || crypto.randomBytes(32).toString('hex'),
    },
    billing: {
      enabled: !['0', 'false', 'off', 'no'].includes(String(process.env.PLAYHUB_BILLING_ENABLED || '1').trim().toLowerCase()),
    },
    mobile: {
      enabled: !['0', 'false', 'off', 'no'].includes(String(process.env.PLAYHUB_MOBILE_ENABLED || '1').trim().toLowerCase()),
      ...(process.env.PLAYHUB_MOBILE_JWT_SECRET ? { jwtSecret: process.env.PLAYHUB_MOBILE_JWT_SECRET } : {}),
    },
    gameDeploy: {
      enabled: ['1', 'true', 'yes'].includes(String(process.env.PLAYHUB_GAME_DEPLOY_ENABLED || '').trim().toLowerCase()),
      storageMode: (process.env.PLAYHUB_GAME_DEPLOY_STORAGE || (process.env.PLAYHUB_GAME_DEPLOY_BUCKET ? 'gcs' : 'local-fs')).trim().toLowerCase(),
      gcsBucket: (process.env.PLAYHUB_GAME_DEPLOY_BUCKET || '').trim(),
      gcsPrefix: (process.env.PLAYHUB_GAME_DEPLOY_PREFIX || 'playhub-live').trim(),
      publicAssetBaseUrl: (process.env.PLAYHUB_GAME_DEPLOY_PUBLIC_ASSET_BASE || '').trim(),
      deploySecret: (process.env.PLAYHUB_GAME_DEPLOY_SECRET || '').trim(),
      previousDeploySecret: (process.env.PLAYHUB_GAME_DEPLOY_SECRET_PREVIOUS || '').trim(),
      allowedEmails: String(process.env.PLAYHUB_GAME_DEPLOY_ALLOWED_EMAILS || '').split(',').map(s => s.trim()).filter(Boolean),
      oidcAudience: (process.env.PLAYHUB_GAME_DEPLOY_OIDC_AUDIENCE || fallbackOrigin).trim(),
    },
    experiments: {
      gcsBucket: (process.env.PLAYHUB_EXPERIMENTS_BUCKET || (String(process.env.PLAYHUB_CHANNEL || '').trim().toLowerCase() === 'dev' ? (process.env.PLAYHUB_GAME_DEPLOY_BUCKET || '') : '')).trim(),
      gcsPrefix: (process.env.PLAYHUB_EXPERIMENTS_PREFIX || 'experiments').trim(),
    },
  };
}

export function allowCloudRunSameHostOrigin(req, origins, env = process.env) {
  if (!env?.K_SERVICE || !Array.isArray(origins)) return false;
  const origin = typeof req?.headers?.origin === 'string' ? req.headers.origin.trim() : '';
  const host = typeof req?.headers?.host === 'string' ? req.headers.host.trim().toLowerCase() : '';
  if (!host || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/i.test(host)) return false;
  const expected = `https://${host}`;
  if (origin) {
    if (origin !== expected) return false;
  } else if (!['GET', 'HEAD'].includes(String(req?.method || 'GET').toUpperCase())) {
    return false;
  }
  if (!origins.includes(expected) && origins.length < 16) origins.push(expected);
  return true;
}

export function rewriteProxyLocation(location, stripPrefix = '') {
  if (!stripPrefix || typeof location !== 'string') return location;
  if (!location.startsWith('/') || location.startsWith('//') || location.startsWith('/?')) {
    return location;
  }
  if (
    location === stripPrefix ||
    location.startsWith(stripPrefix + '/') ||
    location.startsWith(stripPrefix + '?')
  ) {
    return location;
  }
  return stripPrefix + location;
}

export function buildUpstreamRequestOptions(targetBase, req, stripPrefix = '') {
  const targetUrl = new URL(targetBase);
  const isHttps = targetUrl.protocol === 'https:';
  const rawUrl = req.url || '/';
  const nextUrl = stripPrefix && rawUrl.startsWith(stripPrefix)
    ? (rawUrl.slice(stripPrefix.length) || '/')
    : rawUrl;

  const headers = {};
  for (const [k, v] of Object.entries(req.headers || {})) {
    const lower = k.toLowerCase();
    if (STRIP_HEADERS.has(lower) || lower.startsWith('x-playhub-')) continue;
    headers[k] = v;
  }
  headers.host = targetUrl.host;

  return {
    isHttps,
    options: {
      hostname: targetUrl.hostname,
      port: targetUrl.port || (isHttps ? 443 : 80),
      path: nextUrl,
      method: req.method,
      headers,
      ...(isHttps ? { servername: targetUrl.hostname } : {}),
    },
  };
}

const ETAG_CATALOG_PATHS = new Set([
  '/api/games',
  '/api/avatar/catalog',
  '/api/store/catalog',
  '/forge/api/platform/templates',
]);
const PUBLIC_CDN_API_TTL = Object.freeze({
  '/api/games': { browser: 60, cdn: 300, swr: 600 },
  '/api/avatar/catalog': { browser: 300, cdn: 3600, swr: 86400 },
  '/api/store/catalog': { browser: 60, cdn: 600, swr: 3600 },
});
const MAX_EDGE_COMPRESS_BYTES = 4 * 1024 * 1024;
const COMPRESSIBLE_CT_RE = /^(?:application\/json|application\/javascript|text\/javascript|text\/html|text\/css|text\/plain|image\/svg\+xml)/i;

export function attachEdgeCompressionAndEtag(req, res, pathname) {
  if (req.method !== 'GET') return;
  if (pathname.endsWith('/events')) return;
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  const preferredEnc = /\bbr\b/i.test(acceptEncoding)
    ? 'br'
    : (/\bgzip\b/i.test(acceptEncoding) ? 'gzip' : null);
  const allowEtag = ETAG_CATALOG_PATHS.has(pathname);
  if (!preferredEnc && !allowEtag) return;

  const origWriteHead = res.writeHead.bind(res);
  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);
  let intercepted = false;
  let passthrough = false;
  let savedStatus = 200;
  let savedHeaders = {};
  const chunks = [];
  let totalLen = 0;

  const mergeHeaders = (extra) => {
    const merged = {};
    for (const [k, v] of Object.entries(res.getHeaders())) merged[k.toLowerCase()] = v;
    if (extra && typeof extra === 'object') {
      for (const [k, v] of Object.entries(extra)) {
        if (v !== undefined) merged[k.toLowerCase()] = v;
      }
    }
    return merged;
  };

  const restoreMethods = () => {
    res.writeHead = origWriteHead;
    res.write = origWrite;
    res.end = origEnd;
  };

  const flushPassthrough = () => {
    passthrough = true;
    intercepted = false;
    restoreMethods();
    origWriteHead(savedStatus, savedHeaders);
    for (const c of chunks) origWrite(c);
    chunks.length = 0;
  };

  const abortIntercept = () => {
    chunks.length = 0;
    totalLen = 0;
    passthrough = true;
    intercepted = false;
    restoreMethods();
  };
  res.__playhubAbortEdgeCompression = abortIntercept;
  res.__playhubEdgeCompressionActive = () => intercepted;

  const decideIntercept = (statusCode, hdrObj) => {
    const merged = mergeHeaders(hdrObj);
    const ct = String(merged['content-type'] || '');
    const hasCe = Boolean(merged['content-encoding']);
    const isSse = ct.toLowerCase().includes('text/event-stream');
    if (statusCode === 200 && !hasCe && !isSse && COMPRESSIBLE_CT_RE.test(ct)) {
      intercepted = true;
      savedStatus = statusCode;
      savedHeaders = merged;
      return true;
    }
    passthrough = true;
    restoreMethods();
    return false;
  };

  res.writeHead = (statusCode, statusMsgOrHeaders, maybeHeaders) => {
    const hdrObj = typeof statusMsgOrHeaders === 'object' ? statusMsgOrHeaders : maybeHeaders;
    if (decideIntercept(statusCode, hdrObj)) return res;
    return origWriteHead(statusCode, statusMsgOrHeaders, maybeHeaders);
  };

  res.write = (chunk, encoding, cb) => {
    if (!intercepted && !passthrough) {
      if (!decideIntercept(res.statusCode || 200, null)) {
        return origWrite(chunk, encoding, cb);
      }
    }
    if (!intercepted || passthrough) return origWrite(chunk, encoding, cb);
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), typeof encoding === 'string' ? encoding : 'utf8');
    totalLen += buf.length;
    if (totalLen > MAX_EDGE_COMPRESS_BYTES) {
      flushPassthrough();
      return origWrite(buf, cb);
    }
    chunks.push(buf);
    if (typeof encoding === 'function') encoding();
    else if (typeof cb === 'function') cb();
    return true;
  };

  res.end = (chunk, encoding, cb) => {
    if (!intercepted && !passthrough) {
      if (!decideIntercept(res.statusCode || 200, null)) {
        return origEnd(chunk, encoding, cb);
      }
    }
    if (!intercepted || passthrough) return origEnd(chunk, encoding, cb);
    if (chunk && typeof chunk !== 'function') {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), typeof encoding === 'string' ? encoding : 'utf8');
      totalLen += buf.length;
      chunks.push(buf);
    }
    const doneCb = typeof chunk === 'function' ? chunk : (typeof encoding === 'function' ? encoding : cb);
    const body = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
    chunks.length = 0;
    passthrough = true;
    intercepted = false;
    restoreMethods();

    for (const name of res.getHeaderNames()) res.removeHeader(name);
    const outHeaders = { ...savedHeaders };
    delete outHeaders['content-length'];
    delete outHeaders['transfer-encoding'];
    delete outHeaders.connection;
    delete outHeaders['keep-alive'];
    delete outHeaders['proxy-connection'];
    const hasAuthContext = Boolean(req.headers.cookie || req.headers.authorization || outHeaders['set-cookie']);
    const cdnTtl = PUBLIC_CDN_API_TTL[pathname] || null;
    if (allowEtag && !outHeaders['set-cookie']) {
      const etag = `W/"${crypto.createHash('sha256').update(body).digest('hex').slice(0, 16)}"`;
      outHeaders.etag = etag;
      if (cdnTtl && !hasAuthContext) {
        outHeaders['cache-control'] = `public, max-age=${cdnTtl.browser}, s-maxage=${cdnTtl.cdn}, stale-while-revalidate=${cdnTtl.swr}`;
        outHeaders['cdn-cache-control'] = `public, max-age=${cdnTtl.cdn}, stale-while-revalidate=${cdnTtl.swr}`;
      } else {
        outHeaders['cache-control'] = 'private, no-cache';
        outHeaders['cdn-cache-control'] = 'no-store';
      }
      const inm = String(req.headers['if-none-match'] || '').trim();
      if (inm === etag) {
        delete outHeaders['content-type'];
        origWriteHead(304, outHeaders);
        return origEnd(doneCb);
      }
    } else if (!outHeaders['cdn-cache-control']) {
      outHeaders['cdn-cache-control'] = 'no-store';
    }
    if (preferredEnc && body.length >= 1024) {
      const compressed = preferredEnc === 'br'
        ? zlib.brotliCompressSync(body, {
            params: {
              [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
              [zlib.constants.BROTLI_PARAM_SIZE_HINT]: body.length,
            },
          })
        : zlib.gzipSync(body, { level: 6 });
      outHeaders['content-encoding'] = preferredEnc;
      if (!outHeaders.vary) outHeaders.vary = 'Accept-Encoding';
      else if (!/\baccept-encoding\b/i.test(String(outHeaders.vary))) outHeaders.vary = `${outHeaders.vary}, Accept-Encoding`;
      outHeaders['content-length'] = compressed.length;
      origWriteHead(savedStatus, outHeaders);
      return origEnd(compressed, doneCb);
    }
    outHeaders['content-length'] = body.length;
    origWriteHead(savedStatus, outHeaders);
    return origEnd(body, doneCb);
  };
}

export function injectForgeStoreLinks(html) {
  if (typeof html !== 'string' || !html || html.includes('data-testid="forge-store-btn"')) return html;
  let out = html;
  out = out.replace(
    /(<button[^>]*\bid="desktopDownloadBtn"[^>]*>)/i,
    '<a class="forge-btn secondary" href="/store/" data-testid="forge-store-btn">🧩 에셋 스토어</a>\n      $1',
  );
  if (!out.includes('data-testid="forge-sidebar-store-link"')) {
    out = out.replace(
      /(<button[^>]*\bid="sidebarDesktopDownloadBtn"[^>]*>)/i,
      '<a class="forge-nav-item" href="/store/" data-testid="forge-sidebar-store-link">🧩 에셋 스토어 (11,830+)</a>\n        $1',
    );
  }
  return out;
}

export function proxyRequest(req, res, targetBase, stripPrefix = '', extraTlsOptions = null, { transformHtml = null } = {}) {
  const { isHttps, options } = buildUpstreamRequestOptions(targetBase, req, stripPrefix);
  const transport = isHttps ? https : http;
  const reqOpts = isHttps && extraTlsOptions ? { ...options, ...extraTlsOptions } : options;
  if (typeof transformHtml === 'function') {
    reqOpts.headers = { ...reqOpts.headers, 'accept-encoding': 'identity' };
  }
  let settled = false;

  const failProxy = (code = 'UPSTREAM_UNAVAILABLE') => {
    if (settled) return;
    settled = true;
    if (typeof res.__playhubAbortEdgeCompression === 'function') {
      res.__playhubAbortEdgeCompression();
    }
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: false, error: code }));
    } else if (!res.writableEnded) {
      res.destroy();
    }
  };

  const upstream = transport.request(reqOpts, upRes => {
    const outHeaders = { ...upRes.headers };
    delete outHeaders.connection;
    delete outHeaders['keep-alive'];
    delete outHeaders['proxy-connection'];
    if (typeof outHeaders.location === 'string') {
      outHeaders.location = rewriteProxyLocation(outHeaders.location, stripPrefix);
    }
    const declaredLength = Number(upRes.headers['content-length']);
    const checkLength = Number.isFinite(declaredLength) && declaredLength >= 0;
    let receivedBytes = 0;
    let upstreamFailed = false;

    const abortStream = (code = 'UPSTREAM_TRUNCATED') => {
      if (upstreamFailed) return;
      upstreamFailed = true;
      upRes.unpipe(res);
      failProxy(code);
    };

    const ctype = String(outHeaders['content-type'] || '').toLowerCase();
    const shouldTransformHtml = typeof transformHtml === 'function'
      && req.method === 'GET'
      && (upRes.statusCode || 200) === 200
      && ctype.includes('text/html');

    if (shouldTransformHtml) {
      const chunks = [];
      upRes.on('data', chunk => {
        receivedBytes += chunk.length;
        chunks.push(chunk);
      });
      upRes.on('aborted', () => abortStream('UPSTREAM_ABORTED'));
      upRes.on('error', () => abortStream('UPSTREAM_STREAM_ERROR'));
      upRes.on('close', () => {
        if (!upRes.complete) abortStream('UPSTREAM_INCOMPLETE');
      });
      upRes.on('end', () => {
        if (upstreamFailed || settled) return;
        if (!upRes.complete || (checkLength && receivedBytes !== declaredLength)) {
          abortStream('UPSTREAM_TRUNCATED');
          return;
        }
        settled = true;
        let rawBuf = Buffer.concat(chunks);
        const enc = String(outHeaders['content-encoding'] || '').trim().toLowerCase();
        try {
          if (enc === 'gzip') rawBuf = zlib.gunzipSync(rawBuf);
          else if (enc === 'br') rawBuf = zlib.brotliDecompressSync(rawBuf);
          else if (enc === 'deflate') rawBuf = zlib.inflateSync(rawBuf);
        } catch {}
        delete outHeaders['content-encoding'];
        delete outHeaders['transfer-encoding'];
        delete outHeaders.etag;
        const transformed = Buffer.from(transformHtml(rawBuf.toString('utf8')), 'utf8');
        outHeaders['content-length'] = transformed.length;
        if (!res.headersSent) res.writeHead(upRes.statusCode || 200, outHeaders);
        if (!res.writableEnded) res.end(transformed);
      });
      return;
    }

    upRes.on('data', chunk => {
      receivedBytes += chunk.length;
    });
    upRes.on('aborted', () => abortStream('UPSTREAM_ABORTED'));
    upRes.on('error', () => abortStream('UPSTREAM_STREAM_ERROR'));
    upRes.on('close', () => {
      if (!upRes.complete) {
        abortStream('UPSTREAM_INCOMPLETE');
      }
    });
    upRes.on('end', () => {
      if (upstreamFailed || settled) return;
      if (!upRes.complete || (checkLength && receivedBytes !== declaredLength)) {
        abortStream('UPSTREAM_TRUNCATED');
        return;
      }
      settled = true;
      if (!res.writableEnded) res.end();
    });

    res.writeHead(upRes.statusCode || 502, outHeaders);
    if (req.method === 'HEAD') {
      upRes.resume();
      settled = true;
      res.end();
      return;
    }
    upRes.pipe(res, { end: false });
  });

  upstream.on('error', () => failProxy('UPSTREAM_UNAVAILABLE'));
  res.on('close', () => {
    if (!res.writableEnded) upstream.destroy();
  });
  if (['GET', 'HEAD'].includes(req.method || 'GET')) upstream.end();
  else req.pipe(upstream);
}

const STATIC_COMPRESS_CACHE = new Map();
const STATIC_COMPRESS_MAX_FILE_BYTES = 1536 * 1024;
const STATIC_COMPRESS_MAX_TOTAL_BYTES = 8 * 1024 * 1024;
let staticCompressCacheBytes = 0;

function getCachedCompressedStatic(realPath, stat, encoding) {
  if (stat.size < 1024 || stat.size > STATIC_COMPRESS_MAX_FILE_BYTES) return null;
  const key = `${realPath}:${stat.size}:${Math.trunc(stat.mtimeMs)}:${encoding}`;
  const hit = STATIC_COMPRESS_CACHE.get(key);
  if (hit) {
    STATIC_COMPRESS_CACHE.delete(key);
    STATIC_COMPRESS_CACHE.set(key, hit);
    return hit;
  }
  const raw = fs.readFileSync(realPath);
  const compressed = encoding === 'br'
    ? zlib.brotliCompressSync(raw, {
        params: {
          [zlib.constants.BROTLI_PARAM_QUALITY]: 5,
          [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length,
        },
      })
    : zlib.gzipSync(raw, { level: 6 });
  if (compressed.length >= raw.length) return null;
  while (staticCompressCacheBytes + compressed.length > STATIC_COMPRESS_MAX_TOTAL_BYTES && STATIC_COMPRESS_CACHE.size > 0) {
    const oldestKey = STATIC_COMPRESS_CACHE.keys().next().value;
    const oldestVal = STATIC_COMPRESS_CACHE.get(oldestKey);
    STATIC_COMPRESS_CACHE.delete(oldestKey);
    if (oldestVal) staticCompressCacheBytes -= oldestVal.length;
  }
  if (compressed.length <= STATIC_COMPRESS_MAX_TOTAL_BYTES) {
    STATIC_COMPRESS_CACHE.set(key, compressed);
    staticCompressCacheBytes += compressed.length;
  }
  return compressed;
}

export function resolvePublicOrigin(req, fallbackOrigin = PUBLIC_ORIGIN, env = process.env) {
  if (PUBLIC_ORIGIN && /^https?:\/\//i.test(PUBLIC_ORIGIN)) return PUBLIC_ORIGIN;
  if (env?.K_SERVICE && typeof req?.headers?.host === 'string') {
    const host = req.headers.host.trim().toLowerCase();
    if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/i.test(host)) {
      return `https://${host}`;
    }
  }
  return fallbackOrigin || '';
}

export function rewriteSeoContent(text, pathname, ext, publicOrigin, searchIndexingEnabled = false) {
  let out = String(text);
  if (publicOrigin && /^https?:\/\/[A-Za-z0-9.:-]+$/i.test(publicOrigin) && publicOrigin !== 'http://localhost:8080') {
    out = out.replaceAll('http://localhost:8080', publicOrigin);
  }
  if (pathname === '/robots.txt' && searchIndexingEnabled) {
    out = out.replace(/^Disallow:\s*\/\s*$/m, 'Disallow: /games/\nDisallow: /shared/\nDisallow: /catalog/');
  }
  return out;
}

export function serveStatic(req, res, staticRoot, options = {}) {
  if (!['GET', 'HEAD'].includes(req.method || '')) {
    res.writeHead(405);
    res.end();
    return;
  }
  const parsed = new URL(req.url || '/', 'http://localhost');
  let pathname;
  try {
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    res.writeHead(400);
    res.end('Bad request');
    return;
  }
  if (pathname.includes('\0') || pathname.includes('\\') || pathname.split('/').some(s => s === '..' || s.startsWith('.'))) {
    res.writeHead(400);
    res.end('Bad request');
    return;
  }
  let target = path.resolve(staticRoot, '.' + pathname);
  if (target !== staticRoot && !target.startsWith(staticRoot + path.sep)) {
    res.writeHead(403);
    res.end();
    return;
  }
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
    target = path.join(target, 'index.html');
  }
  // SPA fallback for live-deployed games whose /play/<id>/index.html was not pre-baked into the container.
  if ((!fs.existsSync(target) || !fs.statSync(target).isFile()) && /^\/play\/[a-z][a-z0-9]*(?:-[a-z0-9]+)*\/?$/.test(pathname)) {
    const spaFallback = path.join(staticRoot, 'index.html');
    if (fs.existsSync(spaFallback) && fs.statSync(spaFallback).isFile()) {
      target = spaFallback;
    }
  }
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
    res.writeHead(404, { 'Cache-Control': 'no-store', 'CDN-Cache-Control': 'no-store' });
    res.end('Not found');
    return;
  }
  const real = fs.realpathSync(target);
  const ext = path.extname(real).toLowerCase();
  const mime = MIME[ext];
  if (!real.startsWith(staticRoot + path.sep) || !mime) {
    res.writeHead(404, { 'Cache-Control': 'no-store', 'CDN-Cache-Control': 'no-store' });
    res.end('Not found');
    return;
  }

  const stat = fs.statSync(real);
  const seoPublicOrigin = typeof options.publicOrigin === 'string' ? options.publicOrigin : '';
  const searchIndexingEnabled = options.searchIndexingEnabled === true;
  const shouldRewriteSeo = Boolean(
    !pathname.startsWith('/games/') &&
    (pathname === '/robots.txt' || pathname === '/sitemap.xml' || ext === '.html') &&
    ((seoPublicOrigin && seoPublicOrigin !== 'http://localhost:8080') || (pathname === '/robots.txt' && searchIndexingEnabled))
  );
  const etagBase = `${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}`;
  const etag = shouldRewriteSeo
    ? `W/"${etagBase}-${crypto.createHash('sha256').update(`${seoPublicOrigin}|${searchIndexingEnabled}`).digest('hex').slice(0, 8)}"`
    : `W/"${etagBase}"`;
  const headers = {
    'Content-Type': mime,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600, stale-while-revalidate=86400',
    'CDN-Cache-Control': ext === '.html' ? 'public, max-age=60, stale-while-revalidate=300' : 'public, max-age=86400, stale-while-revalidate=604800',
    'ETag': etag,
  };
  if (pathname.startsWith('/games/')) {
    headers['Access-Control-Allow-Origin'] = '*';
    headers['Cross-Origin-Resource-Policy'] = 'cross-origin';
  }
  const inm = String(req.headers['if-none-match'] || '').trim();
  if (inm === etag) {
    delete headers['Content-Type'];
    res.writeHead(304, headers);
    res.end();
    return;
  }

  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  const encoding = COMPRESSIBLE.has(ext)
    ? (/\bbr\b/i.test(acceptEncoding) ? 'br' : (/\bgzip\b/i.test(acceptEncoding) ? 'gzip' : null))
    : null;

  if (shouldRewriteSeo) {
    const rewritten = Buffer.from(
      rewriteSeoContent(fs.readFileSync(real, 'utf8'), pathname, ext, seoPublicOrigin, searchIndexingEnabled),
      'utf8'
    );
    if (encoding && rewritten.length >= 1024) {
      headers.Vary = 'Accept-Encoding';
      const compressed = encoding === 'br'
        ? zlib.brotliCompressSync(rewritten, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: rewritten.length } })
        : zlib.gzipSync(rewritten, { level: 6 });
      if (compressed.length < rewritten.length) {
        headers['Content-Encoding'] = encoding;
        headers['Content-Length'] = compressed.length;
        res.writeHead(200, headers);
        res.end(req.method === 'HEAD' ? undefined : compressed);
        return;
      }
    }
    headers['Content-Length'] = rewritten.length;
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : rewritten);
    return;
  }

  if (encoding) {
    headers.Vary = 'Accept-Encoding';
    const cached = getCachedCompressedStatic(real, stat, encoding);
    if (cached) {
      headers['Content-Encoding'] = encoding;
      headers['Content-Length'] = cached.length;
      res.writeHead(200, headers);
      res.end(req.method === 'HEAD' ? undefined : cached);
      return;
    }
    if (req.method !== 'HEAD') {
      headers['Content-Encoding'] = encoding;
      res.writeHead(200, headers);
      const compressor = encoding === 'br'
        ? zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } })
        : zlib.createGzip({ level: 6 });
      fs.createReadStream(real).pipe(compressor).pipe(res);
      return;
    }
  }

  headers['Content-Length'] = stat.size;
  res.writeHead(200, headers);
  if (req.method === 'HEAD') res.end();
  else fs.createReadStream(real).pipe(res);
}

export function createExperimentsGcsOverlay({
  bucket = '',
  prefix = 'experiments',
  fetchImpl = globalThis.fetch,
  getAccessToken = null,
  deletedCacheTtlMs = 5000,
} = {}) {
  const cleanBucket = String(bucket || '').trim();
  if (!cleanBucket || !/^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$/.test(cleanBucket)) {
    return null;
  }
  const cleanPrefix = String(prefix || 'experiments').replace(/^\/+|\/+$/g, '');
  let cachedToken = null;
  let cachedTokenExp = 0;
  const localDeletedSlugs = new Set();
  const deletedCache = { slugs: new Set(), fetchedAt: 0 };

  function markDeleted(slug) {
    if (typeof slug === 'string' && slug) {
      localDeletedSlugs.add(slug);
      deletedCache.fetchedAt = 0;
    }
  }

  async function isDeletedSlug(slug) {
    if (!slug) return false;
    if (localDeletedSlugs.has(slug)) return true;
    const nowMs = Date.now();
    if (deletedCache.fetchedAt > 0 && nowMs - deletedCache.fetchedAt < deletedCacheTtlMs) {
      return deletedCache.slugs.has(slug);
    }
    try {
      const token = await resolveToken();
      const deletedObject = cleanPrefix ? `${cleanPrefix}/_deleted.json` : '_deleted.json';
      const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(cleanBucket)}/o/${encodeURIComponent(deletedObject)}?alt=media`;
      const gcsRes = await fetchImpl(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (gcsRes.status === 404) {
        deletedCache.slugs = new Set();
        deletedCache.fetchedAt = nowMs;
        return false;
      }
      if (!gcsRes.ok) {
        return deletedCache.slugs.has(slug);
      }
      const data = await gcsRes.json();
      const nextSlugs = new Set(
        data && typeof data.deleted === 'object' && !Array.isArray(data.deleted)
          ? Object.keys(data.deleted)
          : []
      );
      deletedCache.slugs = nextSlugs;
      deletedCache.fetchedAt = nowMs;
      return nextSlugs.has(slug);
    } catch {
      return deletedCache.slugs.has(slug);
    }
  }

  async function resolveToken() {
    if (typeof getAccessToken === 'function') return getAccessToken();
    const nowMs = Date.now();
    if (cachedToken && nowMs < cachedTokenExp - 60_000) return cachedToken;
    const res = await fetchImpl('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', {
      headers: { 'Metadata-Flavor': 'Google' },
    });
    if (!res.ok) throw new Error(`GCS_METADATA_TOKEN_FAILED (${res.status})`);
    const data = await res.json();
    cachedToken = data.access_token;
    cachedTokenExp = nowMs + (Number(data.expires_in) || 300) * 1000;
    return cachedToken;
  }

  function resolveRelativeObject(rawPathname) {
    let decoded;
    try {
      decoded = decodeURIComponent(rawPathname);
    } catch {
      return { error: 400 };
    }
    if (decoded !== '/Experiments' && !decoded.startsWith('/Experiments/')) return null;
    const tail = decoded === '/Experiments' ? '' : decoded.slice('/Experiments/'.length);
    if (tail.includes('\0') || tail.includes('\\')) return { error: 400 };
    const trimmed = tail.replace(/^\/+/, '');
    const rawParts = trimmed ? trimmed.split('/') : [];
    const hadTrailingSlash = decoded.endsWith('/');
    const parts = rawParts.filter(Boolean);
    if (parts.some(p => p === '.' || p === '..' || p.startsWith('.'))) return { error: 400 };
    if (parts.length > 0 && parts[0].startsWith('_')) return { error: 404 };

    let rel;
    if (parts.length === 0) {
      rel = 'index.html';
    } else if (hadTrailingSlash || !path.posix.extname(parts[parts.length - 1])) {
      rel = `${parts.join('/')}/index.html`;
    } else {
      rel = parts.join('/');
    }
    const ext = path.posix.extname(rel).toLowerCase();
    const mime = MIME[ext];
    if (!mime) return { error: 404 };
    const objectName = cleanPrefix ? `${cleanPrefix}/${rel}` : rel;
    return { rel, ext, mime, objectName };
  }

  async function tryServe(req, res, pathname) {
    if (pathname !== '/Experiments' && !pathname.startsWith('/Experiments/')) return false;
    if (!['GET', 'HEAD'].includes(req.method || '')) {
      res.writeHead(405, { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' });
      res.end();
      return true;
    }
    const resolved = resolveRelativeObject(pathname);
    if (!resolved) return false;
    if (resolved.error) {
      res.writeHead(resolved.error, { 'Cache-Control': 'no-store', 'CDN-Cache-Control': 'no-store' });
      res.end(resolved.error === 400 ? 'Bad request' : 'Not found');
      return true;
    }
    try {
      const token = await resolveToken();
      const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(cleanBucket)}/o/${encodeURIComponent(resolved.objectName)}?alt=media`;
      const gcsRes = await fetchImpl(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (gcsRes.status === 404) {
        const slashIdx = resolved.rel.indexOf('/');
        const slug = slashIdx > 0 ? resolved.rel.slice(0, slashIdx) : '';
        if (slug && await isDeletedSlug(slug)) {
          res.writeHead(404, {
            'Cache-Control': 'no-store',
            'CDN-Cache-Control': 'no-store',
            'X-PlayHub-Experiments-Source': 'gcs-deleted',
          });
          res.end('Not found');
          return true;
        }
        return false;
      }
      if (!gcsRes.ok) {
        console.error(`[experiments_gcs] upstream ${gcsRes.status} for ${resolved.objectName}`);
        return false;
      }
      const slashIdx = resolved.rel.indexOf('/');
      if (slashIdx > 0) {
        localDeletedSlugs.delete(resolved.rel.slice(0, slashIdx));
      }
      const rawBuf = Buffer.from(await gcsRes.arrayBuffer());
      const hash = crypto.createHash('sha256').update(rawBuf).digest('hex').slice(0, 16);
      const etag = `W/"gcs-${hash}"`;
      const isDynamic = ['.html', '.json', '.js', '.mjs', '.css'].includes(resolved.ext);
      const headers = {
        'Content-Type': resolved.mime,
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'X-PlayHub-Experiments-Source': 'gcs',
        'Cache-Control': isDynamic ? 'no-cache' : 'public, max-age=60, must-revalidate',
        'CDN-Cache-Control': 'no-store',
        ETag: etag,
      };
      const inm = String(req.headers['if-none-match'] || '').trim();
      if (inm === etag) {
        delete headers['Content-Type'];
        res.writeHead(304, headers);
        res.end();
        return true;
      }
      const acceptEncoding = String(req.headers['accept-encoding'] || '');
      const encoding = COMPRESSIBLE.has(resolved.ext) && rawBuf.length >= 1024
        ? (/\bbr\b/i.test(acceptEncoding) ? 'br' : (/\bgzip\b/i.test(acceptEncoding) ? 'gzip' : null))
        : null;
      let outBuf = rawBuf;
      if (encoding) {
        const compressed = encoding === 'br'
          ? zlib.brotliCompressSync(rawBuf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: rawBuf.length } })
          : zlib.gzipSync(rawBuf, { level: 6 });
        if (compressed.length < rawBuf.length) {
          outBuf = compressed;
          headers['Content-Encoding'] = encoding;
          headers.Vary = 'Accept-Encoding';
        }
      }
      headers['Content-Length'] = outBuf.length;
      res.writeHead(200, headers);
      res.end(req.method === 'HEAD' ? undefined : outBuf);
      return true;
    } catch (err) {
      console.error(`[experiments_gcs] fallback to local static (${resolved.objectName}):`, err?.message || err);
      return false;
    }
  }

  return { bucket: cleanBucket, prefix: cleanPrefix, resolveRelativeObject, tryServe, markDeleted };
}

const isDirectExecution =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  const config = buildConfig();
  const deployed = assertRuntimeOutput(hubRoot, config);
  const experimentsBucket = (config.experiments?.gcsBucket || '').trim();
  const experimentsOverlay = ROLE === 'public' && experimentsBucket
    ? createExperimentsGcsOverlay({
        bucket: experimentsBucket,
        prefix: (config.experiments?.gcsPrefix || 'experiments').trim(),
      })
    : null;
  const app = createApp(config, {
    rootDir: deployed.user,
    platformRoot: repoRoot,
    onExperimentDeleted: slug => experimentsOverlay?.markDeleted?.(slug),
  });
  const staticRoot = fs.realpathSync(ROLE === 'admin' ? deployed.admin : deployed.user);
  const apiHandler = ROLE === 'admin' ? app.adminHandler : app.publicHandler;

  let embeddedStore = null;
  let storeProxy = null;
  let storeInitPromise = null;
  const storeInternalSecret = process.env.PLAYHUB_STORE_INTERNAL_SECRET || crypto.randomBytes(32).toString('hex');
  const embeddedStoreScriptExists = fs.existsSync(path.join(repoRoot, 'store', 'server', 'store-api.mjs'));
  const storeProxyEnabled = ROLE === 'public' && (Boolean(STORE_UPSTREAM_ENV) || embeddedStoreScriptExists);
  const isStorePath = p => p === '/store' || p.startsWith('/store/') || p === '/api/store' || p.startsWith('/api/store/');

  if (ROLE === 'public' && STORE_UPSTREAM_ENV) {
    storeProxy = createStoreProxy({
      upstream: STORE_UPSTREAM_ENV,
      allowedOrigins: config.userOrigins,
      resolveSessionIdentity: req => app.resolveStoreIdentity(req),
      internalSecret: storeInternalSecret,
    });
  }

  async function ensureStoreProxy() {
    if (storeProxy) return storeProxy;
    if (!storeProxyEnabled) return null;
    if (!storeInitPromise) {
      storeInitPromise = (async () => {
        try {
          const storeRoot = path.join(repoRoot, 'store');
          const storeDataDir = path.join(DATA_DIR, 'store');
          fs.mkdirSync(storeDataDir, { recursive: true, mode: 0o700 });
          const sqliteCatalogPath = path.join(storeRoot, 'data', 'collected-catalog.sqlite');
          const useSqliteCatalog = fs.existsSync(sqliteCatalogPath);
          const { createStoreApp } = await import('../../../store/server/store-api.mjs');
          const storeOpts = {
            dataDir: storeDataDir,
            webDir: path.join(storeRoot, 'web'),
            serveStatic: true,
            internalSecret: storeInternalSecret,
            anonymousWhenUnverified: true,
          };
          if (useSqliteCatalog) {
            storeOpts.catalogDbPath = sqliteCatalogPath;
          } else {
            const { loadMergedCatalog } = await import('../../../store/server/index.mjs');
            storeOpts.catalog = loadMergedCatalog(storeRoot);
            storeOpts.ownCatalog = true;
          }
          embeddedStore = createStoreApp(storeOpts);
          const storeAddr = await embeddedStore.listen(0, '127.0.0.1');
          storeProxy = createStoreProxy({
            upstream: `http://127.0.0.1:${storeAddr.port}`,
            allowedOrigins: config.userOrigins,
            resolveSessionIdentity: req => app.resolveStoreIdentity(req),
            internalSecret: storeInternalSecret,
          });
          return storeProxy;
        } catch (err) {
          storeInitPromise = null;
          console.error('[cloudrun_hub] embedded store startup failed:', err?.message || err);
          return null;
        }
      })();
    }
    return storeInitPromise;
  }

  const stripSpoofedHeaders = req => {
    for (const key of Object.keys(req.headers)) {
      const lower = key.toLowerCase();
      if (lower === 'x-playhub-internal-secret' && ALLOW_REMOTE_VERIFY) continue;
      if (STRIP_HEADERS.has(lower) || lower.startsWith('x-playhub-')) {
        delete req.headers[key];
      }
    }
  };

  const isCloudRunDev = Boolean(process.env.K_SERVICE) && String(process.env.PLAYHUB_CHANNEL || '').trim().toLowerCase() === 'dev';
  let requestsTotal = 0;
  let bytesOut = 0;

  const edge = http.createServer((req, res) => {
    if (isCloudRunDev) {
      requestsTotal += 1;
      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);
      res.write = (chunk, encoding, cb) => {
        if (chunk) bytesOut += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(String(chunk), typeof encoding === 'string' ? encoding : 'utf8');
        return origWrite(chunk, encoding, cb);
      };
      res.end = (chunk, encoding, cb) => {
        if (chunk && typeof chunk !== 'function') bytesOut += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(String(chunk), typeof encoding === 'string' ? encoding : 'utf8');
        return origEnd(chunk, encoding, cb);
      };
    }
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;

    if (pathname === '/_healthz') {
      const payload = { ok: true, role: ROLE, revision: process.env.K_REVISION || 'local' };
      if (isCloudRunDev) {
        const mem = process.memoryUsage();
        const toMb = b => Math.round((b / (1024 * 1024)) * 100) / 100;
        payload.serverMetrics = {
          rssMb: toMb(mem.rss),
          heapUsedMb: toMb(mem.heapUsed),
          heapTotalMb: toMb(mem.heapTotal),
          externalMb: toMb(mem.external),
          uptimeSec: Math.round(process.uptime()),
          requestsTotal,
          bytesOut,
          forgeGatewayMode: config.forge?.mode || 'local',
        };
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(payload));
      return;
    }

    if (ROLE === 'public') {
      if (ALLOW_REMOTE_VERIFY && pathname === '/internal/session/verify') {
        stripSpoofedHeaders(req);
        apiHandler(req, res);
        return;
      }
      if (pathname.startsWith('/internal/') || pathname === '/internal' || pathname.startsWith('/api/admin')) {
        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'NOT_FOUND' }));
        return;
      }
      if (pathname === '/config.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('window.PLAYHUB_CONFIG={"apiPort":443,"apiBaseUrl":location.origin,"mode":"cloud-run","buildMode":"prod","includeDevDemoUi":false};\n');
        return;
      }
      if (/^\/playforge\/?$/i.test(pathname)) {
        res.writeHead(302, { Location: '/forge/OfficialGodot/', 'Cache-Control': 'no-store' });
        res.end();
        return;
      }
      if (storeProxyEnabled && isStorePath(pathname)) {
        attachEdgeCompressionAndEtag(req, res, pathname);
        void ensureStoreProxy().then(proxy => {
          if (!proxy) {
            if (!res.headersSent) {
              res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
              res.end(JSON.stringify({ error: { code: 'STORE_UNAVAILABLE', message: 'Asset Store unavailable' } }));
            }
            return;
          }
          proxy.handle(req, res);
        });
        return;
      }
      if (pathname.startsWith('/runtime/godot/')) {
        if (!['GET', 'HEAD'].includes(req.method || '')) {
          res.writeHead(405, { Allow: 'GET, HEAD' });
          res.end();
          return;
        }
        const rel = pathname.slice('/runtime/godot/'.length);
        const parts = rel.split('/');
        const runtimeBase = path.join(repoRoot, 'runtime', 'godot');
        if (parts.length !== 2 || parts.some(p => !/^[0-9A-Za-z._-]{1,80}$/.test(p) || p.startsWith('.'))) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const target = path.resolve(runtimeBase, parts[0], parts[1]);
        const gzPath = target + '.gz';
        const hasRaw = target.startsWith(runtimeBase + path.sep) && fs.existsSync(target) && fs.statSync(target).isFile();
        const hasGz = gzPath.startsWith(runtimeBase + path.sep) && fs.existsSync(gzPath) && fs.statSync(gzPath).isFile();
        if (!hasRaw && !hasGz) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const ext = path.extname(target).toLowerCase();
        const mime = MIME[ext];
        if (!mime) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const acceptEncoding = String(req.headers['accept-encoding'] || '');
        const wantsGzip = acceptEncoding.includes('gzip');
        const headers = {
          'Content-Type': mime,
          'Cache-Control': 'public, max-age=31536000, immutable',
          'CDN-Cache-Control': 'public, max-age=31536000, immutable',
          'Access-Control-Allow-Origin': '*',
          'Cross-Origin-Resource-Policy': 'cross-origin',
          'X-Content-Type-Options': 'nosniff',
        };
        if (hasGz && wantsGzip) {
          headers['Content-Encoding'] = 'gzip';
          headers.Vary = 'Accept-Encoding';
          headers['Content-Length'] = fs.statSync(gzPath).size;
          res.writeHead(200, headers);
          if (req.method === 'HEAD') res.end();
          else fs.createReadStream(gzPath).pipe(res);
          return;
        }
        if (hasRaw) {
          headers['Content-Length'] = fs.statSync(target).size;
          res.writeHead(200, headers);
          if (req.method === 'HEAD') res.end();
          else fs.createReadStream(target).pipe(res);
          return;
        }
        // Only .gz exists and client did not advertise gzip: stream gunzipped on the fly.
        res.writeHead(200, headers);
        if (req.method === 'HEAD') res.end();
        else fs.createReadStream(gzPath).pipe(zlib.createGunzip()).pipe(res);
        return;
      }
      if (pathname === '/forge') {
        res.writeHead(308, { Location: '/forge/' });
        res.end();
        return;
      }
      if (pathname.startsWith('/forge/')) {
        if (!FORGE_UPSTREAM) {
          res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'FORGE_UPSTREAM_NOT_CONFIGURED' }));
          return;
        }
        allowCloudRunSameHostOrigin(req, config.userOrigins);
        const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
        if (reqOrigin) {
          if (!config.userOrigins.includes(reqOrigin)) {
            res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: 'Foreign origin' }));
            return;
          }
          delete req.headers.origin;
        }
        if (pathname.startsWith('/forge/api/')) attachEdgeCompressionAndEtag(req, res, pathname);
        const isForgeLobbyHtml = req.method === 'GET' && (pathname === '/forge/OfficialGodot/' || pathname === '/forge/OfficialGodot/index.html');
        proxyRequest(req, res, FORGE_UPSTREAM, '/forge', null, isForgeLobbyHtml ? { transformHtml: injectForgeStoreLinks } : {});
        return;
      }
    } else {
      if (pathname === '/config.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('window.PLAYHUB_ADMIN_CONFIG={"apiPort":443,"apiBaseUrl":location.origin,"mode":"cloud-run-admin"};\n');
        return;
      }
    }

    if (pathname.startsWith('/api/') || (ROLE === 'public' && (pathname.startsWith('/play-ugc/') || pathname.startsWith('/ugc-media/') || pathname.startsWith('/live-games/')))) {
      if (ROLE === 'public') allowCloudRunSameHostOrigin(req, config.userOrigins);
      stripSpoofedHeaders(req);
      if (pathname.startsWith('/api/') && !pathname.startsWith('/api/deploy/')) attachEdgeCompressionAndEtag(req, res, pathname);
      apiHandler(req, res);
      return;
    }

    if (ROLE === 'public' && experimentsOverlay && (pathname === '/Experiments' || pathname.startsWith('/Experiments/'))) {
      void experimentsOverlay.tryServe(req, res, pathname).then(served => {
        if (!served && !res.headersSent) {
          serveStatic(req, res, staticRoot, {
            publicOrigin: resolvePublicOrigin(req, config.userBaseUrl),
            searchIndexingEnabled: config.searchIndexingEnabled === true,
          });
        }
      });
      return;
    }

    serveStatic(req, res, staticRoot, ROLE === 'public' ? {
      publicOrigin: resolvePublicOrigin(req, config.userBaseUrl),
      searchIndexingEnabled: config.searchIndexingEnabled === true,
    } : {});
  });

  const EDGE_HOST = process.env.HOST || '0.0.0.0';
  if (ROLE === 'public' && app.ugcMultiplayer) {
    edge.on('upgrade', (req, socket, head) => {
      if (app.ugcMultiplayer.handleUpgrade(req, socket, head)) return;
      if (!FORGE_UPSTREAM) socket.destroy();
    });
  }

  await new Promise((resolve, reject) => {
    edge.once('error', reject);
    edge.listen(EDGE_PORT, EDGE_HOST, resolve);
  });

  console.log(JSON.stringify({
    event: 'cloudrun_hub_listening',
    role: ROLE,
    port: EDGE_PORT,
    publicOrigin: config.userBaseUrl,
    forgeProxyEnabled: Boolean(FORGE_UPSTREAM),
    storeProxyEnabled,
    remoteVerifyEnabled: ALLOW_REMOTE_VERIFY,
    revision: process.env.K_REVISION || 'local',
  }));

  const shutdown = async () => {
    edge.closeAllConnections?.();
    edge.close();
    await embeddedStore?.close?.();
    await app.close();
    process.exit(0);
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
