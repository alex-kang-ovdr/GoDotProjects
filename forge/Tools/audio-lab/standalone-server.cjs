'use strict';

// PlayForge AudioLab Standalone Web Server
// Launches the JS Web AudioLab (Stable Audio 3.0 + ElevenLabs SFX) directly without requiring full Godot WASM setup.
// Usage: node forge/Tools/audio-lab/standalone-server.cjs

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { createAudioLabHandler } = require('./audio-lab-manager.cjs');
const { createOriginPolicy } = require('../origin-policy.cjs');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
};

function createStandaloneAudioLabServer(options = {}) {
  const forgeRoot = options.forgeRoot ? path.resolve(options.forgeRoot) : path.resolve(__dirname, '../..');
  const webRoot = path.join(forgeRoot, 'OfficialGodot');
  const env = options.env || process.env;
  const originAllowed = createOriginPolicy(options.publicOrigin ?? env.PUBLIC_ORIGIN);
  const audioLab = createAudioLabHandler(forgeRoot, {
    env,
    storageDir: options.storageDir,
    stabilityApiKey: options.stabilityApiKey,
    elevenlabsApiKey: options.elevenlabsApiKey,
    stabilityBaseUrl: options.stabilityBaseUrl,
    elevenlabsBaseUrl: options.elevenlabsBaseUrl,
    stabilityMode: options.stabilityMode,
    elevenlabsMode: options.elevenlabsMode,
    allowLoopbackMock: options.allowLoopbackMock,
    persistCredentials: options.persistCredentials,
    loadSavedCredentials: options.loadSavedCredentials,
    loadDotEnv: options.loadDotEnv,
  });

  const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    const pathname = parsedUrl.pathname;

    if (pathname === '/api/health' && req.method === 'GET') {
      const body = JSON.stringify({ ok: true, service: 'playforge-audio-lab-standalone' });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
      return res.end(body);
    }

    if (pathname === '/api/audio-lab' || pathname.startsWith('/api/audio-lab/')) {
      if (!originAllowed(req)) {
        const body = JSON.stringify({ ok: false, error: 'Foreign origin' });
        res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
        return res.end(body);
      }
      if (await audioLab(req, res, parsedUrl)) return;
    }

    // Redirect root & /audio-lab to /OfficialGodot/audio-lab.html
    if (pathname === '/' || pathname === '/audio-lab' || pathname === '/audio-lab/') {
      res.writeHead(302, { Location: '/OfficialGodot/audio-lab.html', 'Cache-Control': 'no-store' });
      return res.end();
    }

    // Serve only audio-lab static assets + favicon cleanly
    const staticMap = {
      '/OfficialGodot/audio-lab.html': path.join(webRoot, 'audio-lab.html'),
      '/OfficialGodot/audio-lab.css': path.join(webRoot, 'audio-lab.css'),
      '/OfficialGodot/audio-lab.js': path.join(webRoot, 'audio-lab.js'),
      '/OfficialGodot/vendor/favicon.png': path.join(webRoot, 'vendor', 'favicon.png'),
    };
    const file = staticMap[pathname];
    if (file && fs.existsSync(file)) {
      const ext = path.extname(file).toLowerCase();
      const buf = fs.readFileSync(file);
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Length': buf.length,
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      });
      return res.end(buf);
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  });

  server.on('close', () => audioLab.close());
  return { server, audioLab };
}

if (require.main === module) {
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.AUDIO_LAB_PORT || process.env.PORT || 4185);
  const { server } = createStandaloneAudioLabServer();
  server.listen(port, host, () => {
    console.log(`PlayForge AudioLab ready: http://${host}:${port}/OfficialGodot/audio-lab.html`);
  });
}

module.exports = { createStandaloneAudioLabServer };
