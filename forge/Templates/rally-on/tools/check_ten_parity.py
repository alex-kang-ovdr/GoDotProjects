"""Compare C++ TEN positions in a Windows headless run and served Web export."""
import argparse
import base64
import math
import struct
import shutil
import tempfile
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
args = argparse.ArgumentParser()
args.add_argument("godot")
args.add_argument("url")
config = args.parse_args()
# Release templates ignore --script. Swap only the main scene in a temporary QA pack.
with tempfile.TemporaryDirectory() as tmp:
    project = Path(tmp)/"project"
    shutil.copytree(root,project,ignore=shutil.ignore_patterns(".godot","native","*.obj"))
    probe = (root/"tests/ten_parity.gd").read_text().replace("extends SceneTree","extends Node").replace(
        "func _initialize()", "func _ready()").replace("root.add_child", "add_child").replace("quit(", "get_tree().quit(")
    (project/"probe.gd").write_text(probe)
    (project/"scenes/main.tscn").write_text('[gd_scene format=3]\n[ext_resource type="Script" path="res://probe.gd" id="1"]\n[node name="Probe" type="Node"]\nscript = ExtResource("1")\n')
    for flags in [["--editor","--quit"],["--export-pack","Web",str(Path(tmp)/"qa.pck")]]:
        subprocess.run([config.godot,"--headless","--path",str(project),*flags],check=True,stdout=subprocess.DEVNULL)
    pack = (Path(tmp)/"qa.pck").read_bytes()

def collect(lines):
    poses = {}
    for line in lines:
        if line.startswith("POSE "):
            _, part, clip, frame, raw = line.split()
            poses[part, clip, frame] = list(struct.iter_unpack("<fff",base64.b64decode(raw)))
    if len(poses) != 720:
        raise ValueError(f"Expected 720 pose records, got {len(poses)}")
    return poses

desktop = collect(subprocess.check_output([config.godot,"--headless","--path",str(root),
    "--script","res://tests/ten_parity.gd"],encoding="utf8").splitlines())
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome",headless=True,args=["--enable-unsafe-swiftshader"])
    page = browser.new_page()
    results = []
    def capture(msg):
        if msg.text.startswith("POSE "):
            results.append(msg.text)
        elif msg.type in ("log","error","warning"):
            print(msg.text[:200])
    page.on("console", capture)
    page.route("**/game.pck",lambda route:route.fulfill(body=pack,content_type="application/octet-stream"))
    with page.expect_console_message(predicate=lambda msg: msg.text=="TEN_PARITY_END",timeout=30000):
        page.goto(config.url)
    browser.close()
web = collect(results)
for part in sorted({k[0] for k in desktop}):
    errors = [math.dist(a,b)*1000 for key in desktop if key[0]==part
              for a,b in zip(desktop[key],web[key],strict=True)]
    if not errors or not all(map(math.isfinite,errors)): raise ValueError("non-finite pose")
    if max(errors)>0.1: raise ValueError(f"{part} maximum deviation {max(errors)} mm exceeds 0.1 mm")
    print(part,len(errors),"samples, mean mm",round(sum(errors)/len(errors),4),
          "max mm",round(max(errors),4))
