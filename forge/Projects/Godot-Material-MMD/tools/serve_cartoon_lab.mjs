import http from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { brotliCompressSync, constants as zlibConst, gzipSync } from 'node:zlib';

const root = new URL('file:///D:/Github/output/ezcloth-cartoon-lab/web/');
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

// STRICT CC0-ONLY ALLOWLIST: impossible to expose any MMD / non-CC0 files.
const allowed = /^(?:index\.html|docs\/(?:cartoon|cutting|license)\.html|engine\/(?:bridge\.js|ezcloth\.wasm|index(?:\.side|\.audio(?:\.position)?\.worklet)?\.(?:wasm|png|pck|js|html))|assets\/(?:(?:shino|vita|vivi)(?:_ezcloth|_manifest)?\.(?:glb|json)|licenses\.json))$/;
const cache = new Map();

const port = Number(process.env.CARTOON_PORT || 18530);

const server = http.createServer((req, res) => {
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
    res.setHeader('Cache-Control', ext === 'html' ? 'no-store' : 'public, max-age=3600');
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
  console.log(`EzCloth Cartoon Lab (CC0-only) ready on http://127.0.0.1:${server.address().port}/`);
});
