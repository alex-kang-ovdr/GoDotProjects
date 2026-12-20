"""Run from the unpacked RallyOn-Web folder with Python 3."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import re
from urllib.parse import urlsplit

SAFE_NM_CLIP = re.compile(r"^/nm/clips/[A-Za-z0-9_.-]+\.json$")
ALLOWED_PATHS = {
    "/index.html","/page.js","/style.css","/LICENSE.txt","/game.js",
    "/game.side.wasm","/ezcloth_sheet.wasm","/game.wasm","/game.pck",
    "/game.audio.worklet.js","/game.audio.position.worklet.js",
    "/ball_simulator.wasm","/ball_simulator_wasm_bridge.js",
    "/nm/eve_web.glb","/nm/tachy_web.glb","/nm/motions_manifest.json",
}

class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".wasm":"application/wasm", ".pck":"application/octet-stream", ".js":"text/javascript", ".glb":"model/gltf-binary", ".json":"application/json"}

    def send_head(self):
        name = urlsplit(self.path).path
        if name == "/":
            name = "/index.html"
        is_nm_clip = ".." not in name and bool(SAFE_NM_CLIP.match(name))
        if name not in ALLOWED_PATHS and not is_nm_clip:
            self.send_error(404)
            return None
        path = Path(name[1:])
        zipped = path.with_name(path.name + ".gz")
        if (self.command == "GET" and "gzip" in self.headers.get("Accept-Encoding","")
                and zipped.is_file() and zipped.stat().st_mtime_ns >= path.stat().st_mtime_ns):
            self.send_response(200)
            self.send_header("Content-Type",self.guess_type(str(path)))
            self.send_header("Content-Encoding","gzip")
            self.send_header("Content-Length",str(zipped.stat().st_size))
            self.end_headers()
            return zipped.open("rb")
        self.path = name
        return super().send_head()

    def list_directory(self, path):
        self.send_error(404)

    def end_headers(self):
        self.send_header("Vary","Accept-Encoding")
        self.send_header("Cache-Control","no-cache")
        self.send_header("X-Content-Type-Options","nosniff")
        super().end_headers()

if __name__=="__main__":
    os.chdir(Path(__file__).resolve().parent)
    with ThreadingHTTPServer(("127.0.0.1",8741), Handler) as server:
        print("RallyOn   http://127.0.0.1:8741/   Ctrl+C to stop",flush=True)
        try: server.serve_forever()
        except KeyboardInterrupt: print("Stopped")
