"""Attach original Phase M material data to welded TEN physics geometry.

Run: py -3 tools/ten_materials.py <FemaleCharacterStudio> <ezCloth project/local>
The display UV stream is per triangle corner so UV seams survive proxy welding.
"""
import argparse
import json
from pathlib import Path
import re
import shutil


def triples(values):
    return zip(*[iter(values)] * 3, strict=True)


def material(src, part, studio, output):
    points = list(triples(src["p"]))
    lookup = {point: i for i, point in reversed(list(enumerate(points)))}
    corners = {}
    for face in triples(src["ix"]):
        # import_ten.py retains the first ordered face after welding.
        corners.setdefault(tuple(points[i] for i in face), face)
    welded = list(triples(part["vertices"]))
    uv = src["uv"]
    if len(uv) != 2 * len(points):
        raise ValueError("Invalid UV count for " + part["name"])
    by_vertex = [value for point in welded for value in uv[lookup[point]*2:lookup[point]*2+2]]
    by_index = []
    for face in triples(part["indices"]):
        key = tuple(welded[i] for i in face)
        if key not in corners:
            raise ValueError("Mismatched triangle in " + part["name"])
        for i in corners[key]:
            by_index.extend(uv[2*i:2*i+2])
    texture = (studio / src["tex"].lstrip("/")).resolve()
    if not texture.is_relative_to((studio / "textures").resolve()) or texture.suffix != ".png":
        raise ValueError("Unexpected texture path")
    shutil.copyfile(texture, output / texture.name)
    return {"uv": by_vertex, "uv_indices": by_index, "texture": texture.name}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("studio", type=Path)
    parser.add_argument("local", type=Path)
    args = parser.parse_args()
    output = Path(__file__).resolve().parents[1] / ".local-assets/TEN/textures"
    output.mkdir(exist_ok=True, parents=True)
    html = (args.studio / "phaseM-motion-compare.html").read_text(encoding="utf-8")
    match = re.search(r'<script [^>]*id="records"[^>]*>(.*?)</script>', html, re.S)
    if not match:
        raise ValueError("Phase M records are missing")
    for filename, record in zip(("ten_02.json", "ten_03.json"), json.loads(match[1])["chars"], strict=True):
        parts = json.loads((args.local / filename).read_bytes())["parts"]
        by_name = {p["name"]: p for p in record["parts"]}
        materials = {p["name"]: material(by_name[p["name"]], p, args.studio, output) for p in parts}
        (output / filename).write_text(json.dumps(materials, separators=(",", ":")), encoding="utf-8")
        print(filename, len(materials), "parts,", sum(len(p["indices"]) // 3 for p in parts), "triangles")


if __name__ == "__main__":
    main()
