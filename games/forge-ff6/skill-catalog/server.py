import http.server
import socketserver
import os
import re
import urllib.parse
import mimetypes

PORT = int(os.environ.get('FF6_PREVIEW_PORT', '18660'))
WEB_ROOT = os.path.dirname(os.path.abspath(__file__))
FORGE_FF6_ROOT = os.path.abspath(os.path.join(WEB_ROOT, '..'))
BATTLE_ENGINE_ROOT = os.path.join(FORGE_FF6_ROOT, 'battle-engine')
REPO_ROOT = os.path.abspath(os.path.join(WEB_ROOT, '..', '..', '..'))
EXTRACTED_ROOT = os.path.join(REPO_ROOT, 'artifacts', 'ff6-extracted')
CATALOG_JSON = os.path.join(EXTRACTED_ROOT, 'data', 'compiled', 'skills_web_catalog.json')
BATTLE_DB_JSON = os.path.join(EXTRACTED_ROOT, 'data', 'compiled', 'battle_engine_db.json')
VFX_PREFABS_ROOT = os.path.join(EXTRACTED_ROOT, 'assets', 'effects_prefabs')
MONSTER_AI_ROOT = os.path.join(EXTRACTED_ROOT, 'logic', 'scripts', 'monster_ai')
AUDIO_WAV_ROOT = os.path.join(EXTRACTED_ROOT, 'assets', 'audio', 'wav')
TEX_ROOT = os.path.join(EXTRACTED_ROOT, 'assets', 'textures')

RANGE_RE = re.compile(r'bytes=(\d*)-(\d*)')


class FF6PreviewHandler(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, fmt, *args):
        pass

    def _safe_join(self, base, rel):
        rel = urllib.parse.unquote(rel).lstrip('/')
        full = os.path.abspath(os.path.join(base, *rel.split('/')))
        if not full.startswith(os.path.abspath(base)):
            return None
        return full

    def _send_file(self, fpath, content_type=None, head_only=False):
        if not fpath or not os.path.isfile(fpath):
            self.send_error(404, 'Not Found')
            return
        size = os.path.getsize(fpath)
        if not content_type:
            ext = os.path.splitext(fpath)[1].lower()
            content_type = {
                '.html': 'text/html',
                '.css': 'text/css',
                '.js': 'application/javascript',
                '.json': 'application/json',
                '.wav': 'audio/wav',
                '.png': 'image/png',
                '.svg': 'image/svg+xml',
            }.get(ext) or mimetypes.guess_type(fpath)[0] or 'application/octet-stream'
        if content_type.startswith('text/') or content_type in ('application/json', 'application/javascript'):
            content_type += '; charset=utf-8'

        rng = self.headers.get('Range')
        start, end = 0, size - 1
        status = 200
        if rng:
            m = RANGE_RE.match(rng.strip())
            if m:
                s_str, e_str = m.groups()
                if s_str:
                    start = int(s_str)
                if e_str:
                    end = min(int(e_str), size - 1)
                if start >= size or start > end:
                    self.send_response(416)
                    self.send_header('Content-Range', f'bytes */{size}')
                    self.send_header('Content-Length', '0')
                    self.end_headers()
                    return
                status = 206

        length = end - start + 1
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Content-Length', str(length))
        self.send_header('Cache-Control', 'public, max-age=60')
        if status == 206:
            self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.end_headers()
        if head_only:
            return
        with open(fpath, 'rb') as f:
            f.seek(start)
            rem = length
            while rem > 0:
                chunk = f.read(min(65536, rem))
                if not chunk:
                    break
                try:
                    self.wfile.write(chunk)
                except (BrokenPipeError, ConnectionResetError):
                    break
                rem -= len(chunk)

    def _route(self, head_only=False):
        path = urllib.parse.urlsplit(self.path).path
        if path in ('/', '/index.html'):
            return self._send_file(os.path.join(WEB_ROOT, 'index.html'), 'text/html', head_only)
        if path == '/api/catalog.json':
            return self._send_file(CATALOG_JSON, 'application/json', head_only)
        if path == '/api/battle-db.json':
            return self._send_file(BATTLE_DB_JSON, 'application/json', head_only)
        if path.startswith('/api/vfx/'):
            fp = self._safe_join(VFX_PREFABS_ROOT, path[len('/api/vfx/'):])
            return self._send_file(fp, 'application/json', head_only)
        if path.startswith('/api/ai/'):
            fp = self._safe_join(MONSTER_AI_ROOT, path[len('/api/ai/'):])
            return self._send_file(fp, 'application/json', head_only)
        if path.startswith('/battle-engine/'):
            fp = self._safe_join(BATTLE_ENGINE_ROOT, path[len('/battle-engine/'):])
            return self._send_file(fp, None, head_only)
        if path.startswith('/media/audio/'):
            fp = self._safe_join(AUDIO_WAV_ROOT, path[len('/media/audio/'):])
            return self._send_file(fp, 'audio/wav', head_only)
        if path.startswith('/media/textures/'):
            fp = self._safe_join(TEX_ROOT, path[len('/media/textures/'):])
            return self._send_file(fp, None, head_only)
        fp = self._safe_join(WEB_ROOT, path)
        return self._send_file(fp, None, head_only)

    def do_GET(self):
        self._route(head_only=False)

    def do_HEAD(self):
        self._route(head_only=True)


class ReusableThreadingServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == '__main__':
    srv = ReusableThreadingServer(('127.0.0.1', PORT), FF6PreviewHandler)
    print(f'FF6 Skill Catalog & Battle Simulator running on http://127.0.0.1:{PORT}/', flush=True)
    srv.serve_forever()
