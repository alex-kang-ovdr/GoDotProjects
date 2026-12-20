"""Build Windows and browser EzClothTen from a single frozen MotionStudio native source set."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile
import zipfile

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("studio",type=Path)
parser.add_argument("archive",type=Path)
parser.add_argument("--emsdk",type=Path,required=True)
args = parser.parse_args()
native = args.studio.resolve()/"addons/motion_studio_ezcloth/native"
archive = args.archive.resolve()
upstream = runpy.run_path(str(native/"build.py"))
dest = root/"addons/motion_studio_ezcloth/bin"
dest.mkdir(parents=True,exist_ok=True)

def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()

def run(cmd,cwd,**kwargs):
    subprocess.run(cmd,cwd=cwd,check=True,**kwargs)

for name,expected in upstream["HASHES"].items():
    if digest(archive/name) != expected:
        raise ValueError("Unexpected native input: "+name)
cpp = archive/"godot-cpp"
revision = upstream["GODOT_CPP"]
env = os.environ.copy()
env["PATH"] = os.pathsep.join([str(Path(sys.executable).parent),
    str(args.emsdk.resolve()/"upstream/emscripten"),env["PATH"]])
with tempfile.TemporaryDirectory() as tmp:
    work = Path(tmp)
    run(["git","init","--quiet"],work)
    with zipfile.ZipFile(archive/upstream["SOURCE"]) as z:
        for path in z.namelist():
            if path.startswith("Plugins/ProceduralCloth/"):
                z.extract(path,work)
    run(["git","apply",str(archive/upstream["PATCH"])],work)
    headers = work/"Plugins/ProceduralCloth/Source/ProceduralCloth/Public/btCloth"
    run(["git","archive","--output="+str(work/"cpp.tar"),revision],cpp)
    inputs = [*native.glob("*.hpp"),native/"free_sheet_extension.cpp",native/"build_profile.json"]
    snapshot = work/"sources"
    snapshot.mkdir()
    for file in inputs:
        shutil.copyfile(file,snapshot/file.name)
    manifest = {"godot_cpp":revision,"sources":{f.name:digest(f) for f in
        [*snapshot.iterdir(),*headers.glob("*.h")]},"binaries":{}}
    for platform,arch,extension in [("windows","x86_64","dll"),("web","wasm32","wasm")]:
        # The generated Godot Variant headers depend on pointer width.
        folder = work/platform
        (folder/"cpp").mkdir(parents=True)
        run(["tar","-xf",str(work/"cpp.tar")],folder/"cpp")
        shutil.copytree(snapshot,folder/"native")
        shutil.copytree(headers,folder/"btCloth")
        shutil.copyfile(root/"tools/TenSConstruct",folder/"SConstruct")
        flags = ["threads=no","lto=none"] if platform=="web" else []
        run([sys.executable,"-m","SCons","-j8","platform="+platform,"arch="+arch,
            "target=template_release","build_profile="+str(folder/"native/build_profile.json"),*flags],
            folder,env=env)
        name = "ezcloth_sheet."+extension
        manifest["binaries"][name] = digest(folder/name)
        shutil.copyfile(folder/name,work/name)
    for name in manifest["binaries"]:
        shutil.copyfile(work/name,dest/name)
    (dest/"build.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf8")
