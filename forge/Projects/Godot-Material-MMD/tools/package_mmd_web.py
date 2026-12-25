"""Package a fresh Godot Web export into an explicit MMD page staging directory."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
from pathlib import Path


REQUIRED = ("mmd_web.html", "mmd_web.js", "mmd_web.pck", "mmd_web.wasm", "mmd_web.side.wasm", "ezcloth.wasm")
OPTIONAL = ("mmd_web.audio.worklet.js", "mmd_web.audio.position.worklet.js", "mmd_web.png")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--export-dir", type=Path, required=True, help="Godot Web export output directory")
    parser.add_argument("--page-dir", type=Path, required=True, help="isolated MMD page staging copy to update")
    args = parser.parse_args()
    export_dir = args.export_dir.resolve()
    page_dir = args.page_dir.resolve()
    web_dir = page_dir / "godot-web"
    source_viewer = web_dir / "viewer.html"
    if not source_viewer.is_file():
        parser.error(f"staging page is missing its custom viewer shell: {source_viewer}")
    missing = [name for name in REQUIRED if not (export_dir / name).is_file()]
    if missing:
        parser.error(f"Web export is incomplete in {export_dir}: {', '.join(missing)}")

    export_html = (export_dir / "mmd_web.html").read_text(encoding="utf-8")
    libraries_match = re.search(r'"gdextensionLibs"\s*:\s*(\[[^\]]*\])', export_html)
    if not libraries_match:
        parser.error("Godot export HTML did not report its GDExtension libraries")
    libraries = json.loads(libraries_match.group(1))
    if "ezcloth.wasm" not in libraries:
        parser.error("Godot export omitted the shared ezcloth.wasm library")

    web_dir.mkdir(parents=True, exist_ok=True)
    for name in REQUIRED + OPTIONAL:
        source = export_dir / name
        destination = web_dir / name
        if source.is_file() and source.resolve() != destination.resolve():
            shutil.copy2(source, destination)

    notice = Path(__file__).resolve().parents[1] / "addons/playforge_material_mmd/README_by_Weytant.txt"
    shutil.copy2(notice, web_dir / notice.name)
    viewer = source_viewer.read_text(encoding="utf-8")
    # Godot loads the pack independently of the HTML and JS cache keys.
    pack = web_dir / "mmd_web.pck"
    revision = hashlib.sha256(pack.read_bytes()).hexdigest()[:12]
    pack_name = f"mmd_web-{revision}.pck"
    shutil.copy2(pack, web_dir / pack_name)
    viewer = re.sub(r'^[ \t]*mainPack: "mmd_web-[a-f0-9]+\.pck",\n', '', viewer, flags=re.M)
    viewer = viewer.replace('executable: "mmd_web",', f'executable: "mmd_web",\n      mainPack: "{pack_name}",', 1)
    file_sizes = (
        "fileSizes: {\n"
        f'        "{pack_name}": {(web_dir / "mmd_web.pck").stat().st_size},\n'
        f'        "mmd_web.wasm": {(web_dir / "mmd_web.wasm").stat().st_size},\n'
        "      },"
    )
    viewer, count = re.subn(r"fileSizes:\s*\{.*?\},", file_sizes, viewer, count=1, flags=re.DOTALL)
    if count != 1:
        parser.error("custom viewer shell is missing its GODOT_CONFIG.fileSizes block")
    viewer, count = re.subn(
        r"gdextensionLibs:\s*\[[^\]]*\]",
        "gdextensionLibs: " + json.dumps(libraries),
        viewer,
        count=1,
    )
    if count != 1:
        parser.error("custom viewer shell is missing its GODOT_CONFIG.gdextensionLibs field")
    source_viewer.write_text(viewer, encoding="utf-8")
    print(f"Packaged {len(REQUIRED) + sum((export_dir / name).is_file() for name in OPTIONAL)} Web files into {web_dir}")
    print(f"Updated custom viewer sizes and GDExtensions: {libraries}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
