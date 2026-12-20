"""Build a self-contained Rally On Web directory using Godot 4.7.2."""
import argparse
import hashlib
import json
import shutil
import gzip
import subprocess
from pathlib import Path

root = Path(__file__).resolve().parents[1]
args = argparse.ArgumentParser()
args.add_argument("godot")
args.add_argument("output", type=Path)
config = args.parse_args()
out = config.output.resolve()
if out.is_relative_to(root):
    args.error("Choose an output folder outside the Godot project")
bin_dir = root/"addons/motion_studio_ezcloth/bin"
manifest = bin_dir/"build.json"
if not manifest.exists():
    args.error("Build the shared TEN DLL and WASM first with tools/build_ten.py")
for name, expected in json.loads(manifest.read_text())["binaries"].items():
    if hashlib.sha256((bin_dir/name).read_bytes()).hexdigest() != expected:
        args.error(f"{name} does not match the shared TEN build. Run tools/build_ten.py")
out.mkdir(parents=True, exist_ok=True)
subprocess.run([config.godot, "--headless", "--path", str(root), "--export-release",
                "Web", str(out/"game.html")], check=True)
if (out/"ezcloth_sheet.wasm").read_bytes() != (bin_dir/"ezcloth_sheet.wasm").read_bytes():
    raise RuntimeError("The web export did not include the current TEN module")
for name in ["index.html","style.css","page.js","LICENSE.txt","serve.py","Start.cmd"]:
    shutil.copyfile(root/"web"/name, out/name)
for name in ["ball_simulator.wasm","ball_simulator_wasm_bridge.js"]:
    shutil.copyfile(root/"addons/ball_simulator/web"/name, out/name)

for name in ["game.js","game.wasm","game.pck","game.side.wasm","ezcloth_sheet.wasm"]:
    with (out/name).open("rb") as raw, gzip.open(out/(name+".gz"),"wb",compresslevel=5) as compressed:
        shutil.copyfileobj(raw,compressed)

nm_dir = root / ".local-assets/NM"
if (nm_dir / "manifest.json").is_file():
    nm_out = out / "nm"
    nm_clips_out = nm_out / "clips"
    nm_clips_out.mkdir(parents=True, exist_ok=True)
    for name in ["eve_web.glb", "tachy_web.glb"]:
        src = nm_dir / name
        if src.is_file():
            shutil.copyfile(src, nm_out / name)
    manifest_out = nm_out / "motions_manifest.json"
    shutil.copyfile(nm_dir / "manifest.json", manifest_out)
    with manifest_out.open("rb") as raw, gzip.open(nm_out / "motions_manifest.json.gz", "wb", compresslevel=5) as compressed:
        shutil.copyfileobj(raw, compressed)
    for clip_src in sorted((nm_dir / "clips").glob("*.json")):
        clip_dst = nm_clips_out / clip_src.name
        shutil.copyfile(clip_src, clip_dst)
        with clip_dst.open("rb") as raw, gzip.open(nm_clips_out / (clip_src.name + ".gz"), "wb", compresslevel=5) as compressed:
            shutil.copyfileobj(raw, compressed)
