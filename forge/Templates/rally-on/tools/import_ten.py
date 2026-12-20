"""Sync TEN runtime and local, non-redistributed assets from an EzCloth studio checkout."""
import hashlib
import json
import shutil
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
studio = Path(sys.argv[1])
addon = Path("addons/motion_studio_ezcloth")
dest = root / addon
assets = root / ".local-assets/TEN"
for directory in (assets, dest/"runtime", dest/"bin"):
    directory.mkdir(parents=True, exist_ok=True)
for file in ("binding", "cloth", "chain", "ten_cloth", "ten_motion", "ten"):
    source = studio / addon / "runtime" / (file + ".gd")
    text = source.read_text(encoding="utf8")
    if file == "ten":
        # Expose the existing simulation loop to a live pose, without a clip seek.
        marker = "\tfor part in parts:"
        start = text.index(marker, text.index("func sample("))
        tab = chr(9)
        lines = [tab+"return apply_pose(skin, world, reset, index, skip_body)", "",
            "func apply_pose(skin: Array[Transform3D], world: Dictionary, reset: bool, index := -1, skip_body := false) -> bool:",
            tab+"root = world.LowerTorso"]
        text = text[:start] + chr(10).join(lines) + chr(10) + text[start:]
    (dest/"runtime"/source.name).write_text(text, encoding="utf8", newline=chr(10))
for rig in ("ten_02", "ten_03"):
    body = studio/"local"/(rig+".json")
    proxy = json.loads(body.with_suffix(".proxy.json").read_text(encoding="utf8"))
    if proxy.get("animationHash") and proxy["animationHash"] != hashlib.sha256(body.read_bytes()).hexdigest():
        raise ValueError(f"{rig}: proxy and animation do not match")
    # Keep the physical profile. Recorded Run/Kick/Jump frames are not tennis inputs.
    for part in proxy["parts"].values():
        part.pop("motion", None)
    shutil.copyfile(body, assets/body.name)
    (assets/(rig+".proxy.json")).write_text(json.dumps(proxy,separators=(",",":")),encoding="utf8")
    print(rig, list(proxy["parts"]))
