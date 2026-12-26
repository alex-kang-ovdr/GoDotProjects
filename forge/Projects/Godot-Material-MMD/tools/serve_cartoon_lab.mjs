import http from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brotliCompressSync, constants as zlibConst, gzipSync } from 'node:zlib';
import { handleProfile, CC0_ROLES, ROLES } from './cartoon_profile.mjs';

const outputRoot = resolve(process.env.CARTOON_OUTPUT_ROOT || 'D:/Github/output/ezcloth-cartoon-lab');
const root = pathToFileURL(resolve(outputRoot, 'web') + sep);
const profileFile = process.env.CARTOON_PROFILE || resolve(outputRoot, 'cartoon-profile.json');
const publicOnly = process.env.CARTOON_PUBLIC_ONLY === '1';
const types = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  pck: 'application/octet-stream',
  wasm: 'application/wasm',
  glb: 'model/gltf-binary',
};

const activeRoles = publicOnly ? CC0_ROLES : ROLES;
const rolePattern = activeRoles.join('|');
const allowed = new RegExp(
  `^(?:index\\.html|sw\\.js|docs\\/(?:cartoon|cutting|bending|license)\\.html|engine\\/(?:bridge\\.js|ezcloth\\.wasm|index(?:\\.side|\\.audio(?:\\.position)?\\.worklet)?\\.(?:wasm|png|pck|js|html))|assets\\/(?:(?:${rolePattern})(?:_ezcloth|_manifest)?\\.(?:glb|json)|(?:${rolePattern})_thumb\\.jpg|licenses\\.json))$`
);
const cache = new Map();

const port = Number(process.env.CARTOON_PORT || 18530);

const server = http.createServer((req, res) => {
  if (!publicOnly && handleProfile(req, res, profileFile, activeRoles)) return;
  const key = (req.url || '/').split('?')[0].slice(1) || 'index.html';
  if (!allowed.test(key) || !['GET', 'HEAD'].includes(req.method || '')) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }
  try {
    const fileUrl = new URL(key, root);
    const st = statSync(fileUrl);
    const mtime = st.mtimeMs;
    const ext = key.split('.').at(-1) || '';
    const ae = String(req.headers['accept-encoding'] || '');
    const compressible = !['png', 'jpg', 'jpeg'].includes(ext) && st.size >= 1024;
    const enc = compressible ? (/\bbr\b/i.test(ae) ? 'br' : (/\bgzip\b/i.test(ae) ? 'gzip' : '')) : '';

    let item = cache.get(key);
    if (!item || item.mtime !== mtime) {
      item = { mtime, raw: readFileSync(fileUrl), br: null, gz: null };
      cache.set(key, item);
    }
    let payload = item.raw;
    if (enc === 'br') {
      if (!item.br) item.br = brotliCompressSync(item.raw, { params: { [zlibConst.BROTLI_PARAM_QUALITY]: 5 } });
      payload = item.br;
    } else if (enc === 'gzip') {
      if (!item.gz) item.gz = gzipSync(item.raw, { level: 5 });
      payload = item.gz;
    }
    const tag = `"${Math.trunc(mtime).toString(36)}-${payload.length}-${enc || 'raw'}"`;
    const noCache = ext === 'html' || ext === 'json' || key === 'sw.js' || key === 'engine/bridge.js';
    const hasVersion = /[?&]v=[0-9a-f]{8,}\b/i.test(req.url || '');
    const hasBust = /[?&]bust=/i.test(req.url || '');
    const cacheControl = (noCache || hasBust)
      ? 'no-store'
      : (hasVersion ? 'public, max-age=31536000, immutable' : 'no-cache');
    res.setHeader('Cache-Control', cacheControl);
    res.setHeader('ETag', tag);
    res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    if (req.headers['if-none-match'] === tag) {
      res.writeHead(304);
      res.end();
      return;
    }
    if (enc) res.setHeader('Content-Encoding', enc);
    res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream', 'Content-Length': payload.length });
    res.end(req.method === 'HEAD' ? undefined : payload);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`EzCloth Cartoon Lab (${publicOnly ? 'CC0-only' : 'CC0 + Local R&D'}) ready on http://127.0.0.1:${server.address().port}/`);
});
