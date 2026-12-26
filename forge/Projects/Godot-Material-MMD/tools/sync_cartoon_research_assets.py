"""Stage the 5 local R&D characters into D:\\Github\\output\\ezcloth-cartoon-lab\\assets\\
strictly outside Git folders, generating Cartoon Lab manifests and bust thumbnails.

Characters:
  - firefly      (반디 / Firefly)
  - furina       (푸리나 / Furina)
  - kiana_hof    (키아나 / Kiana HoF)
  - ellen_campus (엘렌 / Ellen Campus)
  - nocturne     (녹턴 / Nocturne Mobile)

Usage:
  python sync_cartoon_research_assets.py
"""
from __future__ import annotations

import json
import math
import os
import re
import shutil
import struct
from pathlib import Path

import numpy as np
from PIL import Image

SRC_ASSETS = Path(r"D:\Github\output\godot-material-mmd\assets")
SRC_SHOTS = Path(
    r"D:\Github\GoDotProjects-worktrees\Godot-Material-MMD\hub\web\user\Experiments"
    r"\Godot-Material-MMD\shots\matrix\godot_after\raw\k1_s1\lit"
)
DST_ASSETS = Path(r"D:\Github\output\ezcloth-cartoon-lab\assets")

CHARACTERS = [
    {"slug": "firefly", "display_name": "반디", "en_name": "Firefly", "shader_mode": "cartoon"},
    {"slug": "furina", "display_name": "푸리나", "en_name": "Furina", "shader_mode": "cartoon"},
    {"slug": "kiana_hof", "display_name": "키아나", "en_name": "Kiana HoF", "shader_mode": "cartoon"},
    {"slug": "ellen_campus", "display_name": "엘렌", "en_name": "Ellen Campus", "shader_mode": "cartoon"},
    {"slug": "nocturne", "display_name": "녹턴", "en_name": "Nocturne Mobile", "shader_mode": "nocturne"},
]

FACE_RE = re.compile(r"^(脸|颜|颜2|顔|face)$", re.IGNORECASE)
HAIR_RE = re.compile(r"(头发|髮|辫子|hair)", re.IGNORECASE)
EYE_DETAIL_RE = re.compile(
    r"(眉|睫|眼|目|白目|星目|目光|目影|瞳|齿|牙|舌|口|二重|表情|eye|brow|lash|mouth|tooth|teeth|tongue)",
    re.IGNORECASE,
)


def parse_glb_json(path: Path) -> dict:
    raw = path.read_bytes()
    if len(raw) < 20 or raw[:4] != b"glTF":
        raise ValueError(f"Invalid GLB header: {path}")
    jlen, jtype = struct.unpack_from("<I4s", raw, 12)
    if jtype != b"JSON":
        raise ValueError(f"Missing JSON chunk in {path}")
    return json.loads(raw[20 : 20 + jlen].decode("utf-8"))


def compute_world_mats(gj: dict) -> tuple[dict[str, int], dict[int, np.ndarray]]:
    nodes = gj.get("nodes", [])
    parent: dict[int, int] = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []):
            parent[c] = i

    def local_mat(i: int) -> np.ndarray:
        n = nodes[i]
        if "matrix" in n:
            return np.array(n["matrix"], dtype=float).reshape(4, 4).T
        t = n.get("translation", [0.0, 0.0, 0.0])
        r = n.get("rotation", [0.0, 0.0, 0.0, 1.0])
        s = n.get("scale", [1.0, 1.0, 1.0])
        x, y, z, w = r
        R = np.array(
            [
                [1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y - z * w), 2.0 * (x * z + y * w)],
                [2.0 * (x * y + z * w), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z - x * w)],
                [2.0 * (x * z - y * w), 2.0 * (y * z + x * w), 1.0 - 2.0 * (x * x + y * y)],
            ],
            dtype=float,
        )
        M = np.eye(4, dtype=float)
        M[:3, :3] = R * np.array(s, dtype=float)
        M[:3, 3] = t
        return M

    cache: dict[int, np.ndarray] = {}

    def world_mat(i: int) -> np.ndarray:
        if i in cache:
            return cache[i]
        M = local_mat(i)
        if i in parent:
            M = world_mat(parent[i]) @ M
        cache[i] = M
        return M

    by_name = {str(n["name"]): i for i, n in enumerate(nodes) if "name" in n}
    all_w = {i: world_mat(i) for i in range(len(nodes))}
    return by_name, all_w


def compute_bounds(gj: dict) -> tuple[list[float], list[float]]:
    bmin = [1e9, 1e9, 1e9]
    bmax = [-1e9, -1e9, -1e9]
    accessors = gj.get("accessors", [])
    for m in gj.get("meshes", []):
        if str(m.get("name", "")).startswith("SimMesh_"):
            continue
        for p in m.get("primitives", []):
            pi = p.get("attributes", {}).get("POSITION")
            if pi is None:
                continue
            acc = accessors[pi]
            if "min" in acc and "max" in acc:
                for k in range(3):
                    bmin[k] = min(bmin[k], float(acc["min"][k]))
                    bmax[k] = max(bmax[k], float(acc["max"][k]))
    if bmin[0] > bmax[0]:
        return [-0.5, 0.0, -0.5], [0.5, 1.65, 0.5]
    return bmin, bmax


def build_thumb(slug: str, dst_path: Path) -> None:
    face_src = SRC_SHOTS / f"{slug}_face.webp"
    front_src = SRC_SHOTS / f"{slug}_front.webp"
    src = front_src if front_src.is_file() else face_src
    if not src.is_file():
        raise FileNotFoundError(f"Missing thumbnail source for {slug}: {front_src} / {face_src}")
    with Image.open(src) as im:
        im = im.convert("RGB")
        w, h = im.size
        if src == front_src:
            # Upper-body / bust crop centered horizontally around the head/chest
            crop_h = int(round(h * 0.52))
            crop_w = min(w, int(round(crop_h * 0.8)))
            x0 = max(0, (w - crop_w) // 2)
            y0 = max(0, int(round(h * 0.03)))
            im = im.crop((x0, y0, min(w, x0 + crop_w), min(h, y0 + crop_h)))
        else:
            crop_w = min(w, int(round(h * 0.8)))
            x0 = max(0, (w - crop_w) // 2)
            im = im.crop((x0, 0, min(w, x0 + crop_w), h))
        im = im.resize((96, 120), Image.Resampling.LANCZOS)
        tmp = dst_path.with_suffix(".tmp")
        im.save(tmp, format="JPEG", quality=72, optimize=True)
        os.replace(tmp, dst_path)


CTYPE_MAP = {
    5120: np.int8,
    5121: np.uint8,
    5122: np.int16,
    5123: np.uint16,
    5125: np.uint32,
    5126: np.float32,
}
CCNT_MAP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def _read_glb_accessor(gj: dict, bin_data: bytes, idx: int) -> np.ndarray:
    acc = gj["accessors"][idx]
    bv = gj["bufferViews"][acc["bufferView"]]
    off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    dt = CTYPE_MAP[acc["componentType"]]
    cnt = acc["count"]
    k = CCNT_MAP[acc["type"]]
    stride = bv.get("byteStride", 0)
    el_bytes = np.dtype(dt).itemsize * k
    if stride and stride != el_bytes:
        arr = np.empty((cnt, k), dtype=dt)
        for i in range(cnt):
            arr[i] = np.frombuffer(bin_data, dtype=dt, count=k, offset=off + i * stride)
    else:
        arr = np.frombuffer(bin_data, dtype=dt, count=cnt * k, offset=off)
        if k > 1:
            arr = arr.reshape(cnt, k)
    return arr


def compute_inverted_winding_materials(glb_path: Path, gj: dict) -> set[str]:
    raw = glb_path.read_bytes()
    jlen, _ = struct.unpack_from("<I4s", raw, 12)
    b_off = 20 + jlen
    if b_off + 8 > len(raw):
        return set()
    blen, btype = struct.unpack_from("<I4s", raw, b_off)
    if btype != b"BIN\x00":
        return set()
    bin_data = raw[b_off + 8 : b_off + 8 + blen]
    mats_glb = gj.get("materials", [])
    stats: dict[str, list[float]] = {}
    for m in gj.get("meshes", []):
        if str(m.get("name", "")).startswith("SimMesh_"):
            continue
        for p in m.get("primitives", []):
            mi = p.get("material", -1)
            mname = mats_glb[mi].get("name", f"mat_{mi}") if 0 <= mi < len(mats_glb) else ""
            attrs = p.get("attributes", {})
            if "POSITION" not in attrs or "NORMAL" not in attrs or "indices" not in p:
                continue
            pos = _read_glb_accessor(gj, bin_data, attrs["POSITION"]).astype(np.float64)
            nrm = _read_glb_accessor(gj, bin_data, attrs["NORMAL"]).astype(np.float64)
            idx = _read_glb_accessor(gj, bin_data, p["indices"]).astype(np.int64).reshape(-1, 3)
            e1 = pos[idx[:, 1]] - pos[idx[:, 0]]
            e2 = pos[idx[:, 2]] - pos[idx[:, 0]]
            fn = np.cross(e1, e2)
            fl = np.linalg.norm(fn, axis=1, keepdims=True)
            valid = fl[:, 0] > 1e-12
            if not np.any(valid):
                continue
            fn = fn[valid] / fl[valid]
            vn = nrm[idx[valid, 0]] + nrm[idx[valid, 1]] + nrm[idx[valid, 2]]
            vl = np.linalg.norm(vn, axis=1, keepdims=True)
            v2 = vl[:, 0] > 1e-12
            if not np.any(v2):
                continue
            dots = np.sum(fn[v2] * (vn[v2] / vl[v2]), axis=1)
            cur = stats.setdefault(mname, [0.0, 0.0])
            cur[0] += float(np.sum(dots))
            cur[1] += float(len(dots))
    return {m for m, (s, c) in stats.items() if c > 0.0 and (s / c) < -0.5}


def classify_material(src_mat: dict, inverted_mats: set[str]) -> dict:
    name = str(src_mat.get("name", ""))
    orig_name = str(src_mat.get("orig_name", ""))
    probe = orig_name or name
    is_face = bool(FACE_RE.match(orig_name.strip())) or bool(FACE_RE.match(name.strip()))
    is_hair = bool(HAIR_RE.search(probe))
    is_eye = bool(EYE_DETAIL_RE.search(probe)) and not is_face
    is_skin = bool(src_mat.get("is_skin", False)) or is_face
    is_inner_lining = (name in inverted_mats) or ("内侧" in orig_name)

    alpha_mode = str(src_mat.get("alpha_mode", "opaque") or "opaque").lower()
    raw_scissor = src_mat.get("alpha_scissor", 0.0)
    alpha_scissor = float(raw_scissor) if raw_scissor is not None else 0.0
    if alpha_mode == "blend":
        role = "alpha_decal"
    elif is_hair:
        role = "hair"
    else:
        role = "opaque"

    return {
        "name": name,
        "orig_name": orig_name,
        "role": role,
        "is_face": is_face,
        "is_skin": is_skin,
        "is_hair": is_hair,
        "is_eye_or_detail": is_eye,
        "has_outline": (not is_eye) and (not is_inner_lining),
        "tearable": False,
        "alpha_mode": alpha_mode,
        "alpha_scissor": alpha_scissor,
        "double_sided": bool(src_mat.get("double_sided", True)),
    }


def write_json_atomic(path: Path, payload: dict) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def main() -> int:
    DST_ASSETS.mkdir(parents=True, exist_ok=True)
    for cfg in CHARACTERS:
        slug = cfg["slug"]
        src_dir = SRC_ASSETS / slug
        src_glb = src_dir / (f"{slug}_ezcloth.glb" if slug == "nocturne" else f"{slug}_ezcloth_high.glb")
        src_ez = src_dir / f"{slug}_ezcloth.json"
        src_mf = src_dir / "manifest.json"
        for p in (src_glb, src_ez, src_mf):
            if not p.is_file():
                raise FileNotFoundError(f"Missing source asset for {slug}: {p}")

        dst_glb = DST_ASSETS / f"{slug}.glb"
        dst_ez = DST_ASSETS / f"{slug}_ezcloth.json"
        dst_mf = DST_ASSETS / f"{slug}_manifest.json"
        dst_thumb = DST_ASSETS / f"{slug}_thumb.jpg"

        shutil.copy2(src_glb, dst_glb)
        shutil.copy2(src_ez, dst_ez)
        build_thumb(slug, dst_thumb)

        gj = parse_glb_json(src_glb)
        ez = json.loads(src_ez.read_text(encoding="utf-8"))
        mf_in = json.loads(src_mf.read_text(encoding="utf-8"))
        by_name, world_mats = compute_world_mats(gj)
        bmin, bmax = compute_bounds(gj)
        height_m = max(1.2, round(bmax[1] - bmin[1], 4))

        bbm = ez.get("bodyBoneMap", {})

        def bone_pos(key: str) -> np.ndarray | None:
            bn = bbm.get(key)
            if bn and bn in by_name:
                return world_mats[by_name[bn]][:3, 3]
            return None

        hips = bone_pos("Hips")
        head = bone_pos("Head")
        l_up = bone_pos("L_UpperArm")
        l_lo = bone_pos("L_LowerArm")

        if hips is not None:
            root_offset_xz = [round(float(-hips[0]), 4), round(float(-hips[2]), 4)]
        else:
            root_offset_xz = [0.0, 0.0]

        if head is not None:
            hx, hy, hz = float(head[0]), float(head[1]), float(head[2])
        else:
            hx, hy, hz = 0.0, height_m * 0.82, 0.0

        if cfg["shader_mode"] == "nocturne":
            arm_relax_deg = 0.0
        elif l_up is not None and l_lo is not None:
            vec = l_lo - l_up
            rest_arm_drop_deg = math.degrees(math.atan2(-float(vec[1]), abs(float(vec[0])) + 1e-6))
            arm_relax_deg = max(0.0, min(64.0, round(62.0 - rest_arm_drop_deg, 1)))
        else:
            arm_relax_deg = 24.0

        inverted_mats = compute_inverted_winding_materials(src_glb, gj)
        materials = [classify_material(m, inverted_mats) for m in mf_in.get("materials", [])]
        face_count = sum(1 for m in materials if m["is_face"])
        hair_count = sum(1 for m in materials if m["is_hair"])
        decal_count = sum(1 for m in materials if m["role"] == "alpha_decal")
        no_outline_count = sum(1 for m in materials if not m["has_outline"])

        manifest_out = {
            "slug": slug,
            "display_name": cfg["display_name"],
            "en_name": cfg["en_name"],
            "license": "Local R&D Only (Non-Redistributable)",
            "research_only": True,
            "shader_mode": cfg["shader_mode"],
            "height_m": height_m,
            "root_offset_xz": root_offset_xz,
            "arm_relax_deg": arm_relax_deg,
            "bmin_godot": [round(x, 4) for x in bmin],
            "bmax_godot": [round(x, 4) for x in bmax],
            "face_pivot_local": [round(hx, 4), round(hy + 0.075, 4), round(hz + 0.02, 4)],
            "face_ellipsoid_radii": [0.095, 0.115, 0.085],
            "hair_center_local": [round(hx, 4), round(hy + 0.055, 4), round(hz - 0.03, 4)],
            "skin_reveal_srgb": [0.95, 0.80, 0.72],
            "materials": materials,
        }
        write_json_atomic(dst_mf, manifest_out)
        print(
            f"SYNC_OK {slug:13s} glb={dst_glb.stat().st_size:8d}B thumb={dst_thumb.stat().st_size:5d}B "
            f"h={height_m:.3f} off_xz={root_offset_xz} arm_relax={arm_relax_deg:.1f} "
            f"mats={len(materials)}(face={face_count},hair={hair_count},decal={decal_count},no_outline={no_outline_count}) "
            f"parts={list(ez.get('parts', {}).keys())}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
