import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const REPO_ROOT = path.resolve(__dirname, '../../../../..');
const FRONTEND_DIR = path.join(REPO_ROOT, 'hub', 'web', 'user', 'Experiments', 'Godot-Material-MMD');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.pck': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
};

const ALLOWED_WEB_ASSET_EXTS = new Set(['.glb', '.json', '.png', '.jpg', '.jpeg', '.webp']);
const COMPRESSIBLE_EXTS = new Set(['.wasm', '.pck', '.js', '.mjs', '.css', '.html', '.json', '.svg', '.glb']);
const CACHEABLE_EXTS = new Set(['.wasm', '.pck', '.webp', '.glb', '.png', '.jpg', '.jpeg', '.js', '.css']);
const HTTP_CACHE_DIR = path.join(process.env.MMD_ASSETS_ROOT || 'D:\\Github\\output\\godot-material-mmd', '_http_cache');

function pickEncoding(req, ext, size) {
  if (!COMPRESSIBLE_EXTS.has(ext) || size < 1024) return null;
  const ae = String(req.headers['accept-encoding'] || '');
  if (/\bbr\b/i.test(ae)) return 'br';
  if (/\bgzip\b/i.test(ae)) return 'gzip';
  return null;
}

function isNoStorePath(filePath, reqPath) {
  if (!reqPath) return false;
  const lower = reqPath.toLowerCase();
  if (lower.startsWith('/api/') && !lower.startsWith('/api/web-assets/')) return true;
  if (lower === '/metrics.json' || lower.endsWith('/shot_spec.json') || lower.endsWith('.html') || lower === '/') return true;
  return false;
}

function resolveSafeSubpath(rootDir, reqSubPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(reqSubPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  const segments = decoded.split('/');
  if (segments.some((s) => s === '..')) return null;
  const normRoot = path.resolve(rootDir);
  const target = path.resolve(normRoot, '.' + (decoded.startsWith('/') ? decoded : '/' + decoded));
  if (target !== normRoot && !target.startsWith(normRoot + path.sep)) return null;
  return target;
}

export function createCompareServer({
  assetsRoot = process.env.MMD_ASSETS_ROOT || 'D:\\Github\\output\\godot-material-mmd',
  capturesDir = path.join(assetsRoot, 'captures'),
  frontendDir = FRONTEND_DIR,
  webAssetAllowlist = null,
  godotPort = 18521,
  blenderPort = 18522,
} = {}) {
  const proxyUpstream = (port, reqPath, timeoutMs, res, isHead, offlineBody) => {
    const reqUp = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: reqPath,
        method: 'GET',
        timeout: timeoutMs,
      },
      (upRes) => {
        const headers = {
          'Content-Type': upRes.headers['content-type'] || 'application/octet-stream',
          'Cache-Control': 'no-store',
        };
        if (upRes.headers['content-length']) headers['Content-Length'] = upRes.headers['content-length'];
        if (upRes.headers['x-render-ms']) headers['X-Render-Ms'] = upRes.headers['x-render-ms'];
        if (upRes.headers['x-godot-slug']) headers['X-Godot-Slug'] = upRes.headers['x-godot-slug'];
        if (upRes.headers['x-blender-slug']) headers['X-Blender-Slug'] = upRes.headers['x-blender-slug'];
        res.writeHead(upRes.statusCode || 200, headers);
        if (isHead) {
          upRes.resume();
          res.end();
          return;
        }
        upRes.pipe(res);
      }
    );
    const sendOffline = () => {
      if (res.headersSent) {
        res.end();
        return;
      }
      const buf = Buffer.from(JSON.stringify(offlineBody));
      res.writeHead(503, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': buf.length,
        'Cache-Control': 'no-store',
      });
      if (isHead) res.end();
      else res.end(buf);
    };
    reqUp.on('timeout', () => {
      reqUp.destroy(new Error('timeout'));
    });
    reqUp.on('error', sendOffline);
    reqUp.end();
  };

  const server = http.createServer((req, res) => {
    const method = (req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    const rawUrl = req.url || '/';
    const qIdx = rawUrl.indexOf('?');
    const pathname = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
    const isHead = method === 'HEAD';

    const sendBytes = (status, contentType, buf, extraHeaders = {}) => {
      res.writeHead(status, {
        'Content-Type': contentType,
        'Content-Length': buf.length,
        'Cache-Control': 'no-store',
        ...extraHeaders,
      });
      if (isHead) res.end();
      else res.end(buf);
    };

    const sendFile = (filePath) => {
      fs.stat(filePath, (err, st) => {
        if (err || !st.isFile()) {
          sendBytes(404, 'text/plain; charset=utf-8', Buffer.from('Not Found'));
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        const mime = MIME_TYPES[ext] || 'application/octet-stream';
        const etag = `W/"${st.size}-${Math.trunc(st.mtimeMs)}"`;
        const cacheable = CACHEABLE_EXTS.has(ext) && !isNoStorePath(filePath, pathname);
        const headers = {
          'Content-Type': mime,
          'Cache-Control': cacheable ? 'public, max-age=3600' : 'no-store',
        };
        if (cacheable) {
          headers['ETag'] = etag;
          if (req.headers['if-none-match'] === etag) {
            res.writeHead(304, { ETag: etag, 'Cache-Control': 'public, max-age=3600' });
            res.end();
            return;
          }
        }
        const enc = pickEncoding(req, ext, st.size);
        if (enc) {
          headers['Content-Encoding'] = enc;
          headers['Vary'] = 'Accept-Encoding';
          // Cache large .wasm files compressed on disk so repeated loads are instant
          if (ext === '.wasm' && st.size >= 1048576) {
            const safeName = `${path.basename(filePath)}.${st.size}-${Math.trunc(st.mtimeMs)}.${enc}`;
            const cachedPath = path.join(HTTP_CACHE_DIR, safeName);
            const serveCached = (targetPath) => {
              fs.stat(targetPath, (cerr, cst) => {
                if (cerr || !cst.isFile()) {
                  res.writeHead(200, headers);
                  if (isHead) { res.end(); return; }
                  const z = enc === 'br'
                    ? zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } })
                    : zlib.createGzip({ level: 6 });
                  fs.createReadStream(filePath).pipe(z).pipe(res);
                  return;
                }
                headers['Content-Length'] = cst.size;
                res.writeHead(200, headers);
                if (isHead) { res.end(); return; }
                fs.createReadStream(targetPath).pipe(res);
              });
            };
            if (fs.existsSync(cachedPath)) {
              serveCached(cachedPath);
              return;
            }
            fs.mkdir(HTTP_CACHE_DIR, { recursive: true }, () => {
              const tmp = `${cachedPath}.${process.pid}.${Date.now()}.tmp`;
              const z = enc === 'br'
                ? zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } })
                : zlib.createGzip({ level: 6 });
              const out = fs.createWriteStream(tmp);
              fs.createReadStream(filePath).pipe(z).pipe(out);
              out.on('finish', () => {
                fs.rename(tmp, cachedPath, () => serveCached(cachedPath));
              });
              out.on('error', () => {
                try { fs.unlinkSync(tmp); } catch {}
                serveCached(cachedPath);
              });
            });
            return;
          }
          res.writeHead(200, headers);
          if (isHead) {
            res.end();
            return;
          }
          const z = enc === 'br'
            ? zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } })
            : zlib.createGzip({ level: 5 });
          fs.createReadStream(filePath).pipe(z).pipe(res);
          return;
        }
        headers['Content-Length'] = st.size;
        res.writeHead(200, headers);
        if (isHead) {
          res.end();
          return;
        }
        fs.createReadStream(filePath).pipe(res);
      });
    };

    if (pathname === '/api/health') {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 18520;
      const body = Buffer.from(JSON.stringify({
        ok: true,
        mode: 'live-png',
        port,
        godotPort,
        blenderPort,
        shotCount: 30,
        capturesRoot: capturesDir,
        webAssetsAvailable: fs.existsSync(path.join(assetsRoot, 'shot_spec.json')),
      }));
      sendBytes(200, 'application/json; charset=utf-8', body);
      return;
    }

    if (pathname === '/api/godot/health') {
      proxyUpstream(godotPort, '/health', 4000, res, isHead, {
        ok: false,
        offline: true,
        godotPort,
      });
      return;
    }

    if (pathname === '/api/godot/render') {
      const qs = qIdx >= 0 ? rawUrl.slice(qIdx) : '';
      proxyUpstream(godotPort, `/render${qs}`, 20000, res, isHead, {
        ok: false,
        error: 'Godot live render daemon offline',
      });
      return;
    }

    if (pathname === '/api/blender/health') {
      proxyUpstream(blenderPort, '/health', 4000, res, isHead, {
        ok: false,
        offline: true,
        blenderPort,
      });
      return;
    }

    if (pathname === '/api/blender/render') {
      const qs = qIdx >= 0 ? rawUrl.slice(qIdx) : '';
      proxyUpstream(blenderPort, `/render${qs}`, 30000, res, isHead, {
        ok: false,
        error: 'Blender live render daemon offline',
      });
      return;
    }

    if (pathname.startsWith('/api/web-assets/')) {
      const sub = pathname.slice('/api/web-assets/'.length);
      if (webAssetAllowlist && !webAssetAllowlist.has(sub)) {
        sendBytes(404, 'text/plain; charset=utf-8', Buffer.from('Not Found'));
        return;
      }
      const target = resolveSafeSubpath(assetsRoot, sub);
      if (!target) {
        sendBytes(404, 'text/plain; charset=utf-8', Buffer.from('Not Found'));
        return;
      }
      const ext = path.extname(target).toLowerCase();
      if (!ALLOWED_WEB_ASSET_EXTS.has(ext)) {
        sendBytes(404, 'text/plain; charset=utf-8', Buffer.from('Not Found'));
        return;
      }
      sendFile(target);
      return;
    }

    if (pathname === '/metrics.json') {
      sendFile(path.join(capturesDir, 'metrics.json'));
      return;
    }

    if (pathname.startsWith('/captures/')) {
      const sub = pathname.slice('/captures/'.length);
      const target = resolveSafeSubpath(capturesDir, sub);
      if (!target) {
        sendBytes(404, 'text/plain; charset=utf-8', Buffer.from('Not Found'));
        return;
      }
      sendFile(target);
      return;
    }

    if (pathname === '/' || pathname === '/index.html') {
      const indexFile = path.join(frontendDir, 'index.html');
      fs.readFile(indexFile, 'utf8', (err, html) => {
        if (err) {
          sendBytes(500, 'text/plain; charset=utf-8', Buffer.from('Missing index.html'));
          return;
        }
        const rewritten = html.replace(
          /<base\s+href="\/Experiments\/Godot-Material-MMD\/"\s*\/?>/i,
          '<base href="/" />'
        );
        sendBytes(200, 'text/html; charset=utf-8', Buffer.from(rewritten, 'utf8'));
      });
      return;
    }

    const staticTarget = resolveSafeSubpath(frontendDir, pathname.slice(1));
    if (!staticTarget) {
      sendBytes(404, 'text/plain; charset=utf-8', Buffer.from('Not Found'));
      return;
    }
    sendFile(staticTarget);
  });
  return server;
}

function parsePort() {
  const args = process.argv.slice(2);
  const idx = args.indexOf('--port');
  if (idx >= 0 && args[idx + 1]) {
    const p = Number(args[idx + 1]);
    if (Number.isInteger(p) && p >= 0 && p <= 65535) return p;
  }
  if (process.env.PORT) {
    const p = Number(process.env.PORT);
    if (Number.isInteger(p) && p >= 0 && p <= 65535) return p;
  }
  return 18520;
}

function parseGodotPort() {
  const args = process.argv.slice(2);
  const idx = args.indexOf('--godot-port');
  if (idx >= 0 && args[idx + 1]) {
    const p = Number(args[idx + 1]);
    if (Number.isInteger(p) && p >= 0 && p <= 65535) return p;
  }
  if (process.env.GODOT_RENDER_PORT) {
    const p = Number(process.env.GODOT_RENDER_PORT);
    if (Number.isInteger(p) && p >= 0 && p <= 65535) return p;
  }
  return 18521;
}

function parseBlenderPort() {
  const args = process.argv.slice(2);
  const idx = args.indexOf('--blender-port');
  if (idx >= 0 && args[idx + 1]) {
    const p = Number(args[idx + 1]);
    if (Number.isInteger(p) && p >= 0 && p <= 65535) return p;
  }
  if (process.env.BLENDER_RENDER_PORT) {
    const p = Number(process.env.BLENDER_RENDER_PORT);
    if (Number.isInteger(p) && p >= 0 && p <= 65535) return p;
  }
  return 18522;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const port = parsePort();
  const godotPort = parseGodotPort();
  const blenderPort = parseBlenderPort();
  const host = '127.0.0.1';
  const server = createCompareServer({ godotPort, blenderPort });
  server.listen(port, host, () => {
    console.log(`COMPARE_VIEWER_READY http://${host}:${port}/ godotPort=${godotPort} blenderPort=${blenderPort}`);
  });
}
