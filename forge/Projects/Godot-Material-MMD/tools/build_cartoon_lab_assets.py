"""Download/verify 3 CC0 VRoid VRM characters and rig them for EzCloth · Cartoon Lab.

Public-experience-safe ONLY:
  - Sendagaya_Shino ("shino" / 시노)
  - Vita ("vita" / 비타)
  - Vivi ("vivi" / 비비)

Programmatically asserts embedded VRM meta licenseName == "CC0",
allowedUserName == "Everyone", commercialUssageName == "Allow" before processing.

Usage (outer Python):
  python build_cartoon_lab_assets.py
"""
from __future__ import annotations

import hashlib
import io
import json
import math
import os
import re
import shutil
import struct
import subprocess
import sys
import urllib.request
from pathlib import Path

OUT_ROOT = Path(r"D:\Github\output\ezcloth-cartoon-lab")
RAW_DIR = OUT_ROOT / "raw"
ASSETS_DIR = OUT_ROOT / "assets"
WORK_DIR = OUT_ROOT / "work"
BLENDER_EXE = Path(r"C:\Program Files\Blender Foundation\Blender 4.3\blender.exe")

CHARACTERS = [
    {
        "slug": "shino",
        "display_name": "시노",
        "en_name": "Sendagaya Shino",
        "url": "https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/beta/Sendagaya_Shino.vrm",
    },
    {
        "slug": "vita",
        "display_name": "비타",
        "en_name": "Vita",
        "url": "https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/beta/Vita.vrm",
    },
    {
        "slug": "vivi",
        "display_name": "비비",
        "en_name": "Vivi",
        "url": "https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/beta/Vivi.vrm",
    },
]

VRM_BODY_BONE_MAP = {
    "Hips": "J_Bip_C_Hips",
    "Spine": "J_Bip_C_Spine",
    "Chest": "J_Bip_C_Chest",
    "UpperChest": "J_Bip_C_UpperChest",
    "Neck": "J_Bip_C_Neck",
    "Head": "J_Bip_C_Head",
    "L_Eye": "J_Adj_L_FaceEye",
    "R_Eye": "J_Adj_R_FaceEye",
    "L_Shoulder": "J_Bip_L_Shoulder",
    "L_UpperArm": "J_Bip_L_UpperArm",
    "L_LowerArm": "J_Bip_L_LowerArm",
    "L_Hand": "J_Bip_L_Hand",
    "L_Thumb1": "J_Bip_L_Thumb1",
    "L_Thumb2": "J_Bip_L_Thumb2",
    "L_Index1": "J_Bip_L_Index1",
    "L_Index2": "J_Bip_L_Index2",
    "L_Middle1": "J_Bip_L_Middle1",
    "L_Middle2": "J_Bip_L_Middle2",
    "L_Ring1": "J_Bip_L_Ring1",
    "L_Ring2": "J_Bip_L_Ring2",
    "L_Little1": "J_Bip_L_Little1",
    "L_Little2": "J_Bip_L_Little2",
    "R_Shoulder": "J_Bip_R_Shoulder",
    "R_UpperArm": "J_Bip_R_UpperArm",
    "R_LowerArm": "J_Bip_R_LowerArm",
    "R_Hand": "J_Bip_R_Hand",
    "R_Thumb1": "J_Bip_R_Thumb1",
    "R_Thumb2": "J_Bip_R_Thumb2",
    "R_Index1": "J_Bip_R_Index1",
    "R_Index2": "J_Bip_R_Index2",
    "R_Middle1": "J_Bip_R_Middle1",
    "R_Middle2": "J_Bip_R_Middle2",
    "R_Ring1": "J_Bip_R_Ring1",
    "R_Ring2": "J_Bip_R_Ring2",
    "R_Little1": "J_Bip_R_Little1",
    "R_Little2": "J_Bip_R_Little2",
    "L_UpperLeg": "J_Bip_L_UpperLeg",
    "L_LowerLeg": "J_Bip_L_LowerLeg",
    "L_Foot": "J_Bip_L_Foot",
    "R_UpperLeg": "J_Bip_R_UpperLeg",
    "R_LowerLeg": "J_Bip_R_LowerLeg",
    "R_Foot": "J_Bip_R_Foot",
}


def parse_glb_json(path: Path) -> tuple[dict, bytes]:
    data = path.read_bytes()
    magic, ver, _total = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF" or ver != 2:
        raise ValueError(f"Invalid GLB/VRM header: {path}")
    jlen, jtype = struct.unpack_from("<I4s", data, 12)
    if jtype != b"JSON":
        raise ValueError(f"Missing JSON chunk: {path}")
    j = json.loads(data[20 : 20 + jlen].decode("utf-8"))
    bin_off = 20 + jlen
    bin_data = b""
    if bin_off + 8 <= len(data):
        blen, _btype = struct.unpack_from("<I4s", data, bin_off)
        bin_data = data[bin_off + 8 : bin_off + 8 + blen]
    return j, bin_data


def verify_cc0_vrm(path: Path, entry: dict) -> dict:
    raw = path.read_bytes()
    sha256 = hashlib.sha256(raw).hexdigest()
    g, _ = parse_glb_json(path)
    meta = g.get("extensions", {}).get("VRM", {}).get("meta", {})
    lic = meta.get("licenseName")
    allowed = meta.get("allowedUserName")
    comm = meta.get("commercialUssageName")
    if lic != "CC0":
        raise RuntimeError(f"CC0 GUARD FAILED for {entry['slug']}: licenseName={lic!r}")
    if allowed != "Everyone":
        raise RuntimeError(f"CC0 GUARD FAILED for {entry['slug']}: allowedUserName={allowed!r}")
    if comm != "Allow":
        raise RuntimeError(f"CC0 GUARD FAILED for {entry['slug']}: commercialUssageName={comm!r}")
    return {
        "displayNameKo": entry["display_name"],
        "displayNameEn": entry["en_name"],
        "title": meta.get("title", entry["en_name"]),
        "licenseName": lic,
        "license": "CC0 1.0 Universal (Public Domain)",
        "allowedUserName": allowed,
        "commercialUsage": comm,
        "violentUsage": meta.get("violentUssageName"),
        "sexualUsage": meta.get("sexualUssageName"),
        "sourceUrl": entry["url"],
        "sha256": sha256,
        "bytes": len(raw),
    }


def extract_vrm_secondary_chains(vrm_path: Path) -> dict:
    g, _ = parse_glb_json(vrm_path)
    nodes = g.get("nodes", [])
    children = {i: n.get("children", []) for i, n in enumerate(nodes)}
    bgs = g.get("extensions", {}).get("VRM", {}).get("secondaryAnimation", {}).get("boneGroups", [])

    def walk(idx: int) -> list[str]:
        name = nodes[idx].get("name", f"node_{idx}")
        out = [name]
        ch = children.get(idx, [])
        if ch:
            out.extend(walk(ch[0]))
        return out

    hair_chains: list[list[str]] = []
    skirt_chains: list[list[str]] = []
    for bg in bgs:
        cmt = str(bg.get("comment", ""))
        for bi in bg.get("bones", []):
            ch = walk(int(bi))
            if cmt == "Skirt" or "Skirt" in ch[0]:
                skirt_chains.append(ch)
            elif ch[0].startswith("HairJoint"):
                hair_chains.append(ch)
    return {"hair": hair_chains, "skirt": skirt_chains}


def bl_to_godot(v) -> list[float]:
    # Blender Z-up (x, y, z) -> glTF/Godot Y-up (x, z, -y)
    return [round(float(v[0]), 5), round(float(v[2]), 5), round(float(-v[1]), 5)]


def classify_vroid_material(name: str) -> dict:
    low = name.lower()
    is_face_skin = "face" in low and "skin" in low
    is_body_skin = "body" in low and "skin" in low
    is_hair = "hair" in low
    is_eye_alpha = any(k in low for k in ("faceeyeline", "faceeyelash", "facebrow", "eyehighlight", "eyeextra"))
    is_eye_opaque = any(k in low for k in ("eyewhite", "eyeiris", "facemouth"))
    is_cloth = any(k in low for k in ("tops", "bottoms", "accessoryneck", "coat", "dress", "skirt", "bodysuit"))
    if is_eye_alpha:
        role = "alpha_decal"
    elif is_hair:
        role = "hair"
    elif is_cloth:
        role = "cloth"
    else:
        role = "opaque"
    return {
        "name": name,
        "role": role,
        "is_face": is_face_skin,
        "is_skin": is_face_skin or is_body_skin,
        "is_hair": is_hair,
        "is_eye_or_detail": is_eye_alpha or is_eye_opaque,
        "tearable": is_cloth,
        "alpha_mode": "mask" if is_eye_alpha or is_hair else "opaque",
        "double_sided": is_hair or is_cloth or is_eye_alpha,
    }


LACE_TEX_PATH = Path(r"D:\Github\Experiments\LaceStudio\public\assets\lace.png")
QA_DIR = OUT_ROOT / "qa"

INNERWEAR_PALETTES = {
    "shino": {
        "base": (246, 248, 253),
        "shade": (205, 217, 236),
        "trim": (122, 198, 236),
        "lace": (182, 224, 246),
        "bow": (92, 185, 232),
        "seam": (138, 160, 190),
    },
    "vita": {
        "base": (30, 43, 76),
        "shade": (18, 25, 48),
        "trim": (82, 220, 232),
        "lace": (110, 232, 240),
        "bow": (68, 212, 228),
        "seam": (14, 20, 38),
    },
    "vivi": {
        "base": (248, 242, 235),
        "shade": (222, 208, 198),
        "trim": (217, 143, 163),
        "lace": (236, 186, 198),
        "bow": (208, 118, 145),
        "seam": (182, 138, 148),
    },
}


def _read_glb_accessor_np(g: dict, bdata: bytes, acc_idx: int):
    import numpy as np

    acc = g["accessors"][acc_idx]
    bv = g["bufferViews"][acc["bufferView"]]
    off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    ctype = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}[acc["componentType"]]
    comp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
    isize = np.dtype(ctype).itemsize * comp
    stride = bv.get("byteStride", isize)
    raw = bdata[off : off + stride * acc["count"]]
    arr = np.frombuffer(raw, dtype=np.uint8).reshape(acc["count"], stride)[:, :isize].copy()
    return np.frombuffer(arr.tobytes(), dtype=ctype).reshape(acc["count"], comp)


def _extract_vrm_material_image(vrm_path: Path, mat_substr: str):
    from PIL import Image

    g, bdata = parse_glb_json(vrm_path)
    for m in g.get("materials", []):
        if mat_substr.lower() in m.get("name", "").lower():
            ti = m.get("pbrMetallicRoughness", {}).get("baseColorTexture", {}).get("index")
            if ti is not None:
                im_info = g["images"][g["textures"][ti]["source"]]
                bv = g["bufferViews"][im_info["bufferView"]]
                raw = bdata[bv.get("byteOffset", 0) : bv.get("byteOffset", 0) + bv["byteLength"]]
                return Image.open(io.BytesIO(raw)).convert("RGBA")
    raise RuntimeError(f"Material image matching {mat_substr!r} not found in {vrm_path}")


def _smoothstep(edge0, edge1, x):
    import numpy as np

    t = np.clip((x - edge0) / np.maximum(edge1 - edge0, 1e-6), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _color_transfer(src_rgb, src_mask, dst_rgb, dst_mask):
    import numpy as np

    s_px = src_rgb[src_mask]
    d_px = dst_rgb[dst_mask]
    if len(s_px) < 20 or len(d_px) < 20:
        return src_rgb.copy()
    s_mean = s_px.mean(axis=0)
    s_std = np.maximum(s_px.std(axis=0), 4.0)
    d_mean = d_px.mean(axis=0)
    d_std = np.maximum(d_px.std(axis=0), 4.0)
    # Cap std ratio to prevent amplifying slight shade variations into blotches
    ratio = np.clip(d_std / s_std, 0.55, 1.35)
    out = (src_rgb - s_mean) * ratio + d_mean
    return np.clip(out, 0.0, 255.0)


def build_inner_body_texture(slug: str, vrm_path: Path, vivi_vrm_path: Path, out_png: Path) -> None:
    """Synthesize opaque 1024x1024 Body_00_SKIN texture with restored anime skin and
    3D-projected modest anime innerwear (bra/bralette + straps + lace trim + briefs).
    """
    import numpy as np
    from PIL import Image, ImageFilter

    S = 1024
    g, bdata = parse_glb_json(vrm_path)
    body_mat_ids = {
        i for i, m in enumerate(g["materials"])
        if "body" in m.get("name", "").lower() and "skin" in m.get("name", "").lower()
    }
    body_mesh = next(m for m in g["meshes"] if "body" in m.get("name", "").lower())
    prim = next(p for p in body_mesh["primitives"] if p.get("material") in body_mat_ids)
    pos = _read_glb_accessor_np(g, bdata, prim["attributes"]["POSITION"]).astype(np.float32)
    uv = _read_glb_accessor_np(g, bdata, prim["attributes"]["TEXCOORD_0"]).astype(np.float32)
    idx = _read_glb_accessor_np(g, bdata, prim["indices"]).ravel().reshape(-1, 3)

    # Extract intact Vivi skin base (1024x1024)
    vivi_rgba = _extract_vrm_material_image(vivi_vrm_path, "body_00_skin").resize((S, S), Image.Resampling.LANCZOS)
    vivi_rgb = np.array(vivi_rgba, dtype=np.float32)[:, :, :3]
    own_rgba = _extract_vrm_material_image(vrm_path, "body_00_skin").resize((S, S), Image.Resampling.LANCZOS)
    own_arr = np.array(own_rgba, dtype=np.float32)
    own_rgb = own_arr[:, :, :3].copy()
    own_a = own_arr[:, :, 3]

    # Rasterize Body_00_SKIN 3D positions into UV space (1024x1024)
    pos_map = np.zeros((S, S, 3), dtype=np.float32)
    valid = np.zeros((S, S), dtype=bool)
    for tri in idx:
        u0, v0 = uv[tri[0], 0] * (S - 1), uv[tri[0], 1] * (S - 1)
        u1, v1 = uv[tri[1], 0] * (S - 1), uv[tri[1], 1] * (S - 1)
        u2, v2 = uv[tri[2], 0] * (S - 1), uv[tri[2], 1] * (S - 1)
        x0 = max(0, int(math.floor(min(u0, u1, u2))))
        x1 = min(S - 1, int(math.ceil(max(u0, u1, u2))))
        y0 = max(0, int(math.floor(min(v0, v1, v2))))
        y1 = min(S - 1, int(math.ceil(max(v0, v1, v2))))
        if x1 < x0 or y1 < y0:
            continue
        denom = (v1 - v2) * (u0 - u2) + (u2 - u1) * (v0 - v2)
        if abs(denom) < 1e-6:
            continue
        xs = np.arange(x0, x1 + 1, dtype=np.float32)[None, :]
        ys = np.arange(y0, y1 + 1, dtype=np.float32)[:, None]
        l0 = ((v1 - v2) * (xs - u2) + (u2 - u1) * (ys - v2)) / denom
        l1 = ((v2 - v0) * (xs - u2) + (u0 - u2) * (ys - v2)) / denom
        l2 = 1.0 - l0 - l1
        inside = (l0 >= -0.02) & (l1 >= -0.02) & (l2 >= -0.02)
        if not inside.any():
            continue
        p0, p1, p2 = pos[tri[0]], pos[tri[1]], pos[tri[2]]
        interp = l0[:, :, None] * p0 + l1[:, :, None] * p1 + l2[:, :, None] * p2
        sub_p = pos_map[y0 : y1 + 1, x0 : x1 + 1]
        sub_v = valid[y0 : y1 + 1, x0 : x1 + 1]
        sub_p[inside] = interp[inside]
        sub_v[inside] = True

    # UV grid normalized coordinates
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    uu = xx / (S - 1)
    vv = yy / (S - 1)

    # Restore full opaque anime skin across torso before painting innerwear
    if slug == "shino":
        src_ref = (uu > 0.36) & (uu < 0.64) & (vv > 0.38) & (vv < 0.46)
        dst_ref = src_ref & (own_a >= 245)
        vivi_matched = _color_transfer(vivi_rgb, src_ref, own_rgb, dst_ref)
        hole = ((own_a < 245) | ((vv > 0.34) & (vv < 0.385) & (uu > 0.238) & (uu < 0.762))).astype(np.uint8) * 255
        hole_im = Image.fromarray(hole).filter(ImageFilter.MaxFilter(11)).filter(ImageFilter.GaussianBlur(8.0))
        hm = (np.array(hole_im, dtype=np.float32) / 255.0)[:, :, None]
        base_rgb = own_rgb * (1.0 - hm) + vivi_matched * hm
        # Erase VRoid's baked blue-white panties completely using warm waist skin fill
        skin_ref = (uu > 0.36) & (uu < 0.64) & (vv > 0.38) & (vv < 0.44) & (own_a >= 245)
        skin_med = np.median(base_rgb[skin_ref], axis=0)
        panty_zone = ((vv > 0.455) & (vv < 0.645) & (uu > 0.236) & (uu < 0.764)) | ((vv > 0.475) & (vv < 0.595) & ((uu < 0.236) | (uu > 0.764)))
        # Target pale/blue panty pixels (higher blue relative to red than skin)
        panty_px = panty_zone & ((base_rgb[:, :, 2] - base_rgb[:, :, 0]) > -35.0) & (base_rgb.mean(axis=2) > 125)
        pm_im = Image.fromarray((panty_px.astype(np.uint8) * 255)).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(4.0))
        pm = (np.array(pm_im, dtype=np.float32) / 255.0)[:, :, None]
        # Blend soft skin median with subtle Vivi hip shading (matched to Shino's skin)
        hip_fill = skin_med * 0.72 + vivi_matched * 0.28
        base_rgb = base_rgb * (1.0 - pm) + hip_fill * pm
    elif slug == "vita":
        # Match Vivi's warm anime skin to Vita's bare neck/upper-chest skin pixels
        neck_ref = (uu > 0.43) & (uu < 0.57) & (vv > 0.06) & (vv < 0.14)
        dst_warm = neck_ref & ((own_rgb[:, :, 0] - own_rgb[:, :, 2]) > 20)
        src_warm = (uu > 0.43) & (uu < 0.57) & (vv > 0.06) & (vv < 0.14)
        vivi_matched = _color_transfer(vivi_rgb, src_warm, own_rgb, dst_warm)
        skin_med = np.median(own_rgb[dst_warm], axis=0) if dst_warm.any() else np.array([245.0, 214.0, 194.0], dtype=np.float32)
        torso_uv = (uu > 0.238) & (uu < 0.762) & (vv > 0.165) & (vv < 0.625)
        side_waist = ((uu < 0.238) | (uu > 0.762)) & (vv > 0.46) & (vv < 0.595)
        suit_color = (own_rgb[:, :, 2] > own_rgb[:, :, 0] - 8.0) | (own_rgb.mean(axis=2) < 165.0)
        rep = ((torso_uv | side_waist) & suit_color) | ((uu > 0.245) & (uu < 0.755) & (vv > 0.20) & (vv < 0.56))
        rep_im = Image.fromarray((rep.astype(np.uint8) * 255)).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(4.0))
        rm = (np.array(rep_im, dtype=np.float32) / 255.0)[:, :, None]
        base_rgb = own_rgb * (1.0 - rm) + vivi_matched * rm
        # Export tearable outer cyber bodysuit RGBA overlay (keeps bare skin cutouts transparent)
        bs_mask = (torso_uv | side_waist) & suit_color & (vv < 0.60)
        bs_a = np.array(
            Image.fromarray((bs_mask.astype(np.uint8) * 255)).filter(ImageFilter.GaussianBlur(0.8)),
            dtype=np.uint8,
        )
        bs_a = np.where(bs_a >= 96, 255, 0).astype(np.uint8)
        bs_rgba = np.dstack([np.clip(np.round(own_rgb), 0, 255).astype(np.uint8), bs_a])
        bs_im = Image.fromarray(bs_rgba, mode="RGBA").resize((512, 512), Image.Resampling.LANCZOS)
        bs_path = WORK_DIR / "vita_bodysuit_outer.png"
        bs_path.parent.mkdir(parents=True, exist_ok=True)
        QA_DIR.mkdir(parents=True, exist_ok=True)
        bs_im.save(bs_path)
        bs_im.save(QA_DIR / "vita_bodysuit_outer.png")
        print(f"OUTER_BODYSUIT vita: opaque_px={(np.array(bs_im)[:,:,3] >= 128).sum()}")
        # Also erase VRoid's baked white/blue panties in pelvis band
        panty_zone = ((vv > 0.455) & (vv < 0.645) & (uu > 0.236) & (uu < 0.764)) | ((vv > 0.475) & (vv < 0.595) & ((uu < 0.236) | (uu > 0.764)))
        panty_px = panty_zone & ((base_rgb[:, :, 2] - base_rgb[:, :, 0]) > -35.0) & (base_rgb.mean(axis=2) > 125)
        pm_im = Image.fromarray((panty_px.astype(np.uint8) * 255)).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(4.0))
        pm = (np.array(pm_im, dtype=np.float32) / 255.0)[:, :, None]
        base_rgb = base_rgb * (1.0 - pm) + (skin_med * 0.60 + vivi_matched * 0.40) * pm
    else:
        base_rgb = vivi_rgb.copy()
        skin_ref = (uu > 0.36) & (uu < 0.64) & (vv > 0.38) & (vv < 0.44)
        skin_med = np.median(base_rgb[skin_ref], axis=0)
        panty_zone = ((vv > 0.455) & (vv < 0.645) & (uu > 0.236) & (uu < 0.764)) | ((vv > 0.475) & (vv < 0.595) & ((uu < 0.236) | (uu > 0.764)))
        panty_px = panty_zone & ((base_rgb[:, :, 2] - base_rgb[:, :, 0]) > -35.0) & (base_rgb.mean(axis=2) > 125)
        pm_im = Image.fromarray((panty_px.astype(np.uint8) * 255)).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(4.0))
        pm = (np.array(pm_im, dtype=np.float32) / 255.0)[:, :, None]
        # Sample warm skin shade slightly below bust / inner belly so crotch matches smoothly
        skin_shade = skin_med * np.array([0.96, 0.89, 0.86], dtype=np.float32)
        base_rgb = base_rgb * (1.0 - pm) + skin_shade * pm

    # Measure EXACT 3D torso landmarks directly from VRoid Body UV anchors!
    u_verts = pos[np.unique(idx.ravel())]
    uv_verts = uv[np.unique(idx.ravel())]
    H = float(u_verts[:, 1].max())
    torso_mask_v = (u_verts[:, 1] > H * 0.74) & (u_verts[:, 1] < H * 0.88) & (np.abs(u_verts[:, 0]) < H * 0.14)
    tv = u_verts[torso_mask_v]
    z_front_sign = -1.0 if abs(float(tv[:, 2].min())) >= abs(float(tv[:, 2].max())) else 1.0
    z_mid = float((tv[:, 2].min() + tv[:, 2].max()) * 0.5)

    # Locate exact bust circle center (UV 0.43, 0.255), panty waist (UV 0.50, 0.475), crotch (UV 0.50, 0.61), navel (UV 0.50, 0.415)
    def anchor_3d(u0, u1, v0, v1, front_only=True, fallback=None):
        m = (uv_verts[:, 0] >= u0) & (uv_verts[:, 0] <= u1) & (uv_verts[:, 1] >= v0) & (uv_verts[:, 1] <= v1)
        if front_only:
            m = m & ((u_verts[:, 2] - z_mid) * z_front_sign > 0)
        if m.any():
            return u_verts[m].mean(axis=0)
        return np.array(fallback, dtype=np.float32)

    bust_l = anchor_3d(0.41, 0.45, 0.24, 0.27, True, [0.054 * H, 0.837 * H, -0.078 * H])
    pw_pt = anchor_3d(0.46, 0.54, 0.46, 0.49, True, [0.0, 0.648 * H, -0.068 * H])
    pc_m = (np.abs(uv_verts[:, 0] - 0.50) < 0.035) & (uv_verts[:, 1] > 0.58) & (uv_verts[:, 1] < 0.64)
    crotch_y = float(u_verts[pc_m, 1].min()) if pc_m.any() else 0.585 * H
    nv_pt = anchor_3d(0.48, 0.52, 0.40, 0.43, True, [0.0, 0.698 * H, -0.076 * H])

    bx = abs(float(bust_l[0])) / H
    by = float(bust_l[1]) / H
    waist_n = float(pw_pt[1]) / H
    crotch_n = crotch_y / H
    navel_n = float(nv_pt[1]) / H

    # Normalized 3D coordinate fields per UV texel
    px = pos_map[:, :, 0]
    py = pos_map[:, :, 1]
    pz = (pos_map[:, :, 2] - z_mid) * z_front_sign
    ax = np.abs(px) / H
    yn = py / H
    zf = pz / H

    # Load tileable floral lace mask from LaceStudio reference (white pattern on black bg)
    lace_im = Image.open(LACE_TEX_PATH).convert("L").resize((256, 256), Image.Resampling.LANCZOS)
    lace_tile = np.array(lace_im, dtype=np.float32) / 255.0
    lu = np.mod((px / H) * 14.0 + zf * 4.5 + 10.0, 1.0)
    lv = np.mod((py / H) * 14.0 + 10.0, 1.0)
    lace_val = lace_tile[(lv * 255).astype(np.int32), (lu * 255).astype(np.int32)]

    # --- BRA / BRALETTE MASK (aligned directly to VRoid bust circles by~0.837, bx~0.054) ---
    front_mask = _smoothstep(-0.008, 0.006, zf)
    back_mask = _smoothstep(0.004, -0.010, zf)
    # Crisp sweetheart cups tightly fitted over actual bust curves
    band_lo_y = by - 0.054
    band_hi_y = by - 0.036
    # Rounded cup ellipse centered on each breast
    dl = np.hypot((ax - (bx - 0.003)) / 0.046, (yn - (by - 0.001)) / 0.048)
    cup_ell = (1.0 - _smoothstep(0.95, 1.02, dl)) * front_mask
    # Modest triangular bralette rise connecting cup peaks to straps while dipping neatly at sternum
    cup_top_y = (by + 0.041) - 0.038 * np.exp(-((ax) / 0.024) ** 2) - 0.024 * _smoothstep(bx + 0.012, bx + 0.055, ax)
    cup_top_y = np.minimum(cup_top_y, 0.874)
    cup_fill = (1.0 - _smoothstep(cup_top_y - 0.0018, cup_top_y + 0.0018, yn)) * _smoothstep(band_lo_y - 0.0015, band_lo_y + 0.0015, yn) * front_mask * (1.0 - _smoothstep(0.088, 0.095, ax))
    # Front sternum bridge connecting left & right cups
    bridge = (1.0 - _smoothstep(0.018, 0.022, ax)) * _smoothstep(band_lo_y, band_lo_y + 0.002, yn) * (1.0 - _smoothstep(by - 0.012, by - 0.008, yn)) * front_mask
    # Continuous 360-degree underbust elastic band + slightly taller back clasp band
    band_wrap = _smoothstep(band_lo_y - 0.0012, band_lo_y + 0.0012, yn) * (1.0 - _smoothstep(band_hi_y - 0.0012, band_hi_y + 0.0012, yn)) * (1.0 - _smoothstep(0.118, 0.125, ax))
    back_panel = _smoothstep(band_lo_y - 0.003, band_lo_y, yn) * (1.0 - _smoothstep(band_hi_y + 0.006, band_hi_y + 0.009, yn)) * (1.0 - _smoothstep(0.095, 0.102, ax)) * back_mask
    # Thin shoulder straps stopping at y/H = 0.892 (strictly below outer Tops neckline 0.916!)
    strap_cx = bx + 0.009
    strap_w = 0.0052
    strap_x_mask = 1.0 - _smoothstep(strap_w - 0.001, strap_w + 0.001, np.abs(ax - strap_cx))
    strap_y_front = _smoothstep(by + 0.018, by + 0.022, yn) * (1.0 - _smoothstep(0.890, 0.895, yn)) * front_mask
    strap_y_back = _smoothstep(band_hi_y - 0.002, band_hi_y + 0.002, yn) * (1.0 - _smoothstep(0.888, 0.893, yn)) * back_mask
    bra_straps = strap_x_mask * np.maximum(strap_y_front, strap_y_back)
    bra_body = np.clip(np.maximum.reduce([cup_fill, cup_ell, bridge, band_wrap, back_panel]), 0.0, 1.0)
    bra_mask = np.clip(np.maximum(bra_body, bra_straps), 0.0, 1.0) * valid

    # --- BRIEFS / PANTIES MASK (aligned EXACTLY to VRoid pelvis waist_n~0.648 .. crotch_n~0.585) ---
    hip_w = 0.128
    front_b = _smoothstep(-0.016, 0.016, zf)
    waist_y_front = (waist_n + 0.004) - 0.010 * np.exp(-(ax / 0.055) ** 2)
    waist_y_back = waist_n + 0.008
    waist_y = waist_y_back * (1.0 - front_b) + waist_y_front * front_b
    # High-cut curved leg opening front & modest fuller coverage back
    leg_y_front = (crotch_n - 0.002) + 0.044 * _smoothstep(0.014, 0.078, ax)
    leg_y_back = (crotch_n - 0.004) + 0.028 * _smoothstep(0.022, 0.095, ax)
    leg_y = leg_y_back * (1.0 - front_b) + leg_y_front * front_b
    brief_mask = (
        (1.0 - _smoothstep(waist_y - 0.0018, waist_y + 0.0018, yn))
        * _smoothstep(leg_y - 0.0018, leg_y + 0.0018, yn)
        * (1.0 - _smoothstep(hip_w - 0.004, hip_w + 0.004, ax))
        * valid
    )

    # Protect arm/hand/leg UV islands (keep side-hip wrap uv<0.236 / uv>0.764 inside v=0.45..0.60!)
    in_torso_uv = ((uu > 0.236) & (uu < 0.764) & (vv > 0.15) & (vv < 0.65)) | (((uu < 0.236) | (uu > 0.764)) & (vv > 0.45) & (vv < 0.61))
    bra_mask *= in_torso_uv
    brief_mask *= in_torso_uv
    cloth_mask = np.clip(np.maximum(bra_mask, brief_mask), 0.0, 1.0)

    # Soft cast drop shadow on skin just outside innerwear edges (2px offset)
    pal = INNERWEAR_PALETTES[slug]
    cm_u8 = np.uint8(cloth_mask * 255)
    cm_shadow = np.array(Image.fromarray(cm_u8).filter(ImageFilter.GaussianBlur(3.0)), dtype=np.float32) / 255.0
    cm_shadow_shift = np.roll(cm_shadow, shift=2, axis=0)
    skin_occ = np.clip((cm_shadow_shift - cloth_mask) * 1.4, 0.0, 1.0)[:, :, None]
    out_rgb = base_rgb * (1.0 - 0.18 * skin_occ)

    # Innerwear shading: cup curve gradient + gentle cel folds + trim band + lace overlay + tiny center bows
    base_c = np.array(pal["base"], dtype=np.float32)
    shade_c = np.array(pal["shade"], dtype=np.float32)
    trim_c = np.array(pal["trim"], dtype=np.float32)
    lace_c = np.array(pal["lace"], dtype=np.float32)
    bow_c = np.array(pal["bow"], dtype=np.float32)
    seam_c = np.array(pal["seam"], dtype=np.float32)

    cup_shade = _smoothstep(by - 0.036, by + 0.030, yn)
    fold_tex = 0.5 + 0.5 * np.sin((ax * 95.0 + yn * 35.0) * math.pi) * 0.18
    garment_rgb = shade_c * (1.0 - cup_shade[:, :, None] * 0.72) + base_c * (cup_shade[:, :, None] * 0.72)
    garment_rgb *= (0.94 + 0.09 * fold_tex[:, :, None])

    edge_dist = np.array(Image.fromarray(cm_u8).filter(ImageFilter.MinFilter(9)), dtype=np.float32) / 255.0
    edge_band = np.clip(cloth_mask - edge_dist, 0.0, 1.0)
    edge_dist_tight = np.array(Image.fromarray(cm_u8).filter(ImageFilter.MinFilter(5)), dtype=np.float32) / 255.0
    trim_line = np.clip(cloth_mask - edge_dist_tight, 0.0, 1.0)

    bra_band_stripe = (
        _smoothstep(band_lo_y - 0.001, band_lo_y + 0.002, yn)
        * (1.0 - _smoothstep(band_lo_y + 0.009, band_lo_y + 0.012, yn))
        * bra_mask
    )
    brief_waist_stripe = (
        _smoothstep(waist_y - 0.009, waist_y - 0.006, yn)
        * (1.0 - _smoothstep(waist_y - 0.001, waist_y + 0.002, yn))
        * brief_mask
    )
    if slug in ("shino", "vivi"):
        lace_mix = np.clip(lace_val * (edge_band * 0.90 + bra_body * front_mask * 0.36 + brief_mask * 0.28), 0.0, 0.78)[:, :, None]
        garment_rgb = garment_rgb * (1.0 - lace_mix) + lace_c * lace_mix
    else:
        pipe = np.clip(bra_band_stripe + brief_waist_stripe, 0.0, 1.0)
        pipe_glow = ((np.abs(ax - bx) < 0.0026) & (yn < by + 0.018) & (yn > band_lo_y)) * bra_body * front_mask
        p_m = np.clip(pipe * 0.90 + pipe_glow * 0.80, 0.0, 1.0)[:, :, None]
        garment_rgb = garment_rgb * (1.0 - p_m) + trim_c * p_m

    stripe_m = np.clip(np.maximum(bra_band_stripe, brief_waist_stripe) * 0.70, 0.0, 1.0)[:, :, None]
    garment_rgb = garment_rgb * (1.0 - stripe_m) + trim_c * stripe_m
    trim_m = np.clip(trim_line * 0.90, 0.0, 1.0)[:, :, None]
    garment_rgb = garment_rgb * (1.0 - trim_m) + (trim_c if slug == "vita" else seam_c) * trim_m

    def bow_mask_at(cy_n: float):
        dx_b = ax
        dy_b = yn - cy_n
        knot = (dx_b < 0.0042) & (np.abs(dy_b) < 0.0038)
        wings = (dx_b >= 0.003) & (dx_b < 0.014) & (np.abs(dy_b) < 0.0035 + (dx_b - 0.003) * 0.42)
        tails = (dx_b > 0.002) & (dx_b < 0.010) & (dy_b < -0.002) & (dy_b > -0.012) & (np.abs(dx_b - (-dy_b) * 0.55) < 0.0024)
        return (knot | wings | tails) & (zf > 0.01) & in_torso_uv

    b_mask = (bow_mask_at(by - 0.025) | bow_mask_at(waist_n - 0.014)).astype(np.float32)[:, :, None]
    garment_rgb = garment_rgb * (1.0 - b_mask) + bow_c * b_mask

    cm3 = cloth_mask[:, :, None]
    out_rgb = out_rgb * (1.0 - cm3) + garment_rgb * cm3

    # Crisp anime/cartoon navel (soft peach-rose basin, faint midline, warm sienna ink arc & teardrop hollow, lower rim lift)
    navel_skin = (zf > 0.02) & (cloth_mask < 0.05) & in_torso_uv
    dy_n = yn - navel_n
    # 1) Soft elliptical upper-basin peach-rose shadow
    basin_d = np.hypot(ax / 0.0085, (dy_n - 0.001) / 0.012)
    basin_m = (1.0 - _smoothstep(0.15, 1.0, basin_d)) * navel_skin
    out_rgb *= (1.0 - basin_m[:, :, None] * np.array([0.10, 0.26, 0.31], dtype=np.float32))

    # 2) Delicate vertical abdomen midline (linea alba) hint above navel
    mid_y = _smoothstep(0.010, 0.018, dy_n) * (1.0 - _smoothstep(0.036, 0.048, dy_n))
    mid_x = 1.0 - _smoothstep(0.0012, 0.0045, ax)
    mid_m = mid_x * mid_y * navel_skin
    out_rgb *= (1.0 - mid_m[:, :, None] * np.array([0.04, 0.07, 0.08], dtype=np.float32))

    # 3) Crisp warm reddish-brown anime skin-ink linework
    # Upper hood crescent arc arching over the hollow
    arc_y = 0.0048 - 0.55 * (ax * ax) / 0.0045
    arc_d = np.abs(dy_n - arc_y)
    arc_m = (1.0 - _smoothstep(0.0007, 0.0014, arc_d)) * (1.0 - _smoothstep(0.0038, 0.0048, ax)) * navel_skin
    ink_arc = np.array([132.0, 78.0, 68.0], dtype=np.float32)
    am3 = np.clip(arc_m * 0.78, 0.0, 1.0)[:, :, None]
    out_rgb = out_rgb * (1.0 - am3) + ink_arc * am3

    # Inner vertical teardrop hollow tapering narrower toward bottom
    taper = np.clip(0.55 + 0.45 * ((dy_n + 0.0055) / 0.0105), 0.35, 1.15)
    hollow_d = np.hypot(ax / (0.0018 * taper), (dy_n + 0.0005) / 0.0052)
    hollow_m = (1.0 - _smoothstep(0.45, 1.0, hollow_d)) * navel_skin
    ink_hollow = np.array([118.0, 66.0, 58.0], dtype=np.float32)
    hm3 = np.clip(hollow_m * 0.72, 0.0, 1.0)[:, :, None]
    out_rgb = out_rgb * (1.0 - hm3) + ink_hollow * hm3

    # 4) Subtle lower-lip warm rim highlight for crisp depth under flat cel shading
    lip_d = np.hypot(ax / 0.0068, (dy_n + 0.0075) / 0.0036)
    lip_m = (1.0 - _smoothstep(0.2, 1.0, lip_d)) * navel_skin
    out_rgb = np.clip(out_rgb * (1.0 + 0.05 * lip_m[:, :, None]), 0.0, 255.0)

    final_img = Image.fromarray(np.clip(np.round(out_rgb), 0, 255).astype(np.uint8), mode="RGB")
    out_png.parent.mkdir(parents=True, exist_ok=True)
    QA_DIR.mkdir(parents=True, exist_ok=True)
    final_img.save(out_png)
    final_img.resize((512, 512), Image.Resampling.LANCZOS).save(QA_DIR / f"body_tex_{slug}.png")
    print(f"INNER_TEX {slug}: H={H:.3f} bx={bx:.3f} by={by:.3f} waist={waist_n:.3f} crotch={crotch_n:.3f} navel={navel_n:.3f} cloth_px={(cloth_mask>0.5).sum()}")


def build_shino_hair_textures(vrm_path: Path, out_scalp_png: Path, out_cards_png: Path) -> None:
    """Seal HairBack_00_HAIR transparent bald cutouts above the natural forehead hairline
    and apply smooth matched root AO shading to both scalp cap and Hair_00_HAIR_01 cards.
    """
    import numpy as np
    from PIL import Image, ImageFilter

    S = 1024
    g, bdata = parse_glb_json(vrm_path)
    mats = g.get("materials", [])
    hb_mat_ids = {i for i, m in enumerate(mats) if "hairback" in m.get("name", "").lower()}
    eye_mat_ids = {i for i, m in enumerate(mats) if "eyeiris" in m.get("name", "").lower()}
    face_mat_ids = {i for i, m in enumerate(mats) if "face_00_skin" in m.get("name", "").lower()}

    min_y = 1e9
    eye_zs = []
    face_zs = []
    hb_pos = hb_uv = hb_idx = None
    for mesh in g.get("meshes", []):
        for p in mesh.get("primitives", []):
            attrs = p.get("attributes", {})
            if "POSITION" not in attrs:
                continue
            pos_m = _read_glb_accessor_np(g, bdata, attrs["POSITION"]).astype(np.float32)
            if pos_m.size:
                min_y = min(min_y, float(pos_m[:, 1].min()))
            mi = p.get("material")
            if mi in eye_mat_ids:
                eye_zs.extend(pos_m[:, 2].tolist())
            elif mi in face_mat_ids:
                face_zs.extend(pos_m[:, 2].tolist())
            elif mi in hb_mat_ids and hb_pos is None:
                hb_pos = pos_m
                hb_uv = _read_glb_accessor_np(g, bdata, attrs["TEXCOORD_0"]).astype(np.float32)
                hb_idx = _read_glb_accessor_np(g, bdata, p["indices"]).ravel().reshape(-1, 3)

    if hb_pos is None or hb_uv is None or hb_idx is None:
        raise RuntimeError(f"HairBack_00_HAIR primitive not found in {vrm_path}")
    if not math.isfinite(min_y):
        min_y = 0.0
    z_mid = float((min(face_zs) + max(face_zs)) * 0.5) if face_zs else 0.0
    eye_z_mean = float(np.mean(eye_zs)) if eye_zs else (z_mid - 0.05)
    face_z_mean = float(np.mean(face_zs)) if face_zs else z_mid
    z_front_sign = -1.0 if eye_z_mean < face_z_mean else 1.0

    # Grounded 3D coordinates (y_g matches Godot height, z_f > 0 is front/forehead)
    pos_g = np.stack([hb_pos[:, 0], hb_pos[:, 1] - min_y, (hb_pos[:, 2] - z_mid) * z_front_sign], axis=1).astype(np.float32)

    pos_map = np.zeros((S, S, 3), dtype=np.float32)
    valid = np.zeros((S, S), dtype=bool)
    for tri in hb_idx:
        u0, v0 = hb_uv[tri[0], 0] * (S - 1), hb_uv[tri[0], 1] * (S - 1)
        u1, v1 = hb_uv[tri[1], 0] * (S - 1), hb_uv[tri[1], 1] * (S - 1)
        u2, v2 = hb_uv[tri[2], 0] * (S - 1), hb_uv[tri[2], 1] * (S - 1)
        x0 = max(0, int(math.floor(min(u0, u1, u2))))
        x1 = min(S - 1, int(math.ceil(max(u0, u1, u2))))
        y0 = max(0, int(math.floor(min(v0, v1, v2))))
        y1 = min(S - 1, int(math.ceil(max(v0, v1, v2))))
        if x1 < x0 or y1 < y0:
            continue
        denom = (v1 - v2) * (u0 - u2) + (u2 - u1) * (v0 - v2)
        if abs(denom) < 1e-6:
            continue
        xs = np.arange(x0, x1 + 1, dtype=np.float32)[None, :]
        ys = np.arange(y0, y1 + 1, dtype=np.float32)[:, None]
        l0 = ((v1 - v2) * (xs - u2) + (u2 - u1) * (ys - v2)) / denom
        l1 = ((v2 - v0) * (xs - u2) + (u0 - u2) * (ys - v2)) / denom
        l2 = 1.0 - l0 - l1
        inside = (l0 >= -0.02) & (l1 >= -0.02) & (l2 >= -0.02)
        if not inside.any():
            continue
        interp = l0[:, :, None] * pos_g[tri[0]] + l1[:, :, None] * pos_g[tri[1]] + l2[:, :, None] * pos_g[tri[2]]
        sub_p = pos_map[y0 : y1 + 1, x0 : x1 + 1]
        sub_v = valid[y0 : y1 + 1, x0 : x1 + 1]
        sub_p[inside] = interp[inside]
        sub_v[inside] = True

    # 4-pixel border dilation in pure numpy to eliminate seam/mipmap bleed
    pos_d = pos_map.copy()
    val_d = valid.copy()
    for _ in range(4):
        src_p = pos_d.copy()
        src_v = val_d.copy()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sh_v = np.roll(np.roll(src_v, dy, axis=0), dx, axis=1)
            sh_p = np.roll(np.roll(src_p, dy, axis=0), dx, axis=1)
            if dy == -1:
                sh_v[-1, :] = False
            elif dy == 1:
                sh_v[0, :] = False
            if dx == -1:
                sh_v[:, -1] = False
            elif dx == 1:
                sh_v[:, 0] = False
            fill = (~val_d) & sh_v
            if fill.any():
                pos_d[fill] = sh_p[fill]
                val_d[fill] = True

    hb_rgba = _extract_vrm_material_image(vrm_path, "hairback_00_hair").resize((S, S), Image.Resampling.LANCZOS)
    hb_arr = np.array(hb_rgba, dtype=np.float32)
    orig_rgb = hb_arr[:, :, :3].copy()
    orig_a = hb_arr[:, :, 3].copy()
    opaque_before = float((orig_a[valid] >= 128).mean() * 100.0) if valid.any() else 0.0

    px = pos_d[:, :, 0]
    py = pos_d[:, :, 1]
    pz = pos_d[:, :, 2]
    ax = np.abs(px)
    az = np.arctan2(px, np.maximum(0.01, pz))
    az_full = np.arctan2(px, pz)

    # Natural forehead hairline well above eyebrows (FaceBrow max y ~ 1.533m)
    wisp = 0.0045 * (0.5 + 0.5 * np.sin(az * 34.0)) * (0.6 + 0.4 * np.cos(az * 71.0 + 0.7))
    y_hl = 1.556 - 0.022 * np.clip((ax / 0.075) ** 2, 0.0, 1.3) - wisp
    front_cov = _smoothstep(y_hl - 0.004, y_hl + 0.004, py)
    temple_cov = _smoothstep(0.056, 0.068, ax) * _smoothstep(1.462, 1.474, py) * _smoothstep(0.068, 0.048, pz)
    back_cov = _smoothstep(0.032, 0.008, pz) * _smoothstep(1.394, 1.404, py)
    crown_cov = _smoothstep(1.560, 1.572, py)
    seal_mask = np.clip(np.maximum.reduce([front_cov, temple_cov, back_cov, crown_cov]), 0.0, 1.0) * val_d
    # Feather alpha edge 1px for crisp anti-aliased hairline under MASK/CLIP
    seal_soft = np.array(Image.fromarray(np.uint8(seal_mask * 255.0)).filter(ImageFilter.GaussianBlur(0.8)), dtype=np.float32) / 255.0
    seal_soft = np.where(val_d, np.maximum(seal_mask, seal_soft), 0.0)

    new_a = np.maximum(orig_a, seal_soft * 255.0)
    opaque_px = orig_rgb[orig_a >= 200]
    orig_med = np.median(opaque_px, axis=0) if len(opaque_px) >= 20 else np.array([163.0, 163.0, 163.0], dtype=np.float32)
    strand_tex = 1.0 + 0.07 * np.sin(az_full * 85.0) + 0.04 * np.cos(az_full * 190.0)
    root_ao = 0.90 + 0.06 * _smoothstep(1.56, 1.625, py)
    synth_rgb = np.clip(orig_med[None, None, :] * (strand_tex * root_ao)[:, :, None], 0.0, 255.0)

    fill_w = np.clip((new_a - orig_a) / 255.0, 0.0, 1.0)[:, :, None]
    out_rgb = orig_rgb * (1.0 - fill_w) + synth_rgb * fill_w
    # Gently darken existing opaque HairBack pixels to match root AO seamlessly
    exist_w = np.clip(orig_a / 255.0, 0.0, 1.0)[:, :, None] * (1.0 - fill_w)
    out_rgb = out_rgb * (1.0 - exist_w) + (orig_rgb * 0.94) * exist_w

    # Propagate sealed color slightly into transparent margin so mipmaps have no dark halo
    out_rgba = np.dstack([np.clip(np.round(out_rgb), 0, 255).astype(np.uint8), np.clip(np.round(new_a), 0, 255).astype(np.uint8)])
    scalp_im = Image.fromarray(out_rgba, mode="RGBA")
    out_scalp_png.parent.mkdir(parents=True, exist_ok=True)
    QA_DIR.mkdir(parents=True, exist_ok=True)
    scalp_im.save(out_scalp_png)
    scalp_im.resize((512, 512), Image.Resampling.LANCZOS).save(QA_DIR / "shino_hairback_scalp.png")
    opaque_after = float((new_a[valid] >= 128).mean() * 100.0) if valid.any() else 0.0

    # Hair cards texture: solid opaque alpha + smooth root AO depth gradient (v=0..0.20)
    cards_rgba = _extract_vrm_material_image(vrm_path, "hair_00_hair_01").convert("RGBA")
    c_arr = np.array(cards_rgba, dtype=np.float32)
    ch, cw = c_arr.shape[:2]
    vv = (np.arange(ch, dtype=np.float32) / max(1, ch - 1))[:, None]
    ao_mul = (0.72 + 0.28 * _smoothstep(0.00, 0.20, vv))[:, :, None]
    c_rgb = np.clip(np.round(c_arr[:, :, :3] * ao_mul), 0, 255).astype(np.uint8)
    c_a = np.full((ch, cw), 255, dtype=np.uint8)
    cards_im = Image.fromarray(np.dstack([c_rgb, c_a]), mode="RGBA")
    cards_im.save(out_cards_png)
    cards_im.resize((256, 512), Image.Resampling.LANCZOS).save(QA_DIR / "shino_hair_cards_root.png")
    root_lum = float(c_rgb[: int(ch * 0.12)].mean())
    print(f"SHINO_HAIR_TEX: scalp_opaque_before={opaque_before:.1f}% scalp_opaque_after={opaque_after:.1f}% cards_root_mean_lum={root_lum:.1f}")


def blender_worker(slug: str) -> None:
    import bpy
    import numpy as np
    from mathutils import Euler, Matrix, Vector

    entry = next(c for c in CHARACTERS if c["slug"] == slug)
    vrm_path = RAW_DIR / f"{slug}.vrm"
    tmp_glb = WORK_DIR / f"{slug}_src.glb"
    full_glb = WORK_DIR / f"{slug}_ezcloth_full.glb"
    ez_json_path = ASSETS_DIR / f"{slug}_ezcloth.json"
    manifest_path = ASSETS_DIR / f"{slug}_manifest.json"
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)

    shutil.copy2(vrm_path, tmp_glb)
    chains_info = extract_vrm_secondary_chains(vrm_path)

    # Clear scene cleanly
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(tmp_glb))

    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if arm is None:
        raise RuntimeError(f"No armature found in {slug}")
    # Exclude Blender glTF importer's bone display Icosphere helper meshes!
    meshes = [
        o for o in bpy.data.objects
        if o.type == "MESH"
        and not o.name.startswith("Icosphere")
        and any(m.type == "ARMATURE" for m in o.modifiers)
    ]
    if not meshes:
        meshes = [o for o in bpy.data.objects if o.type == "MESH" and not o.name.startswith("Icosphere")]
    if not meshes:
        raise RuntimeError(f"No meshes found in {slug}")
    # Delete any non-character helper objects (like Icosphere bone shapes)
    for o in list(bpy.data.objects):
        if o.type == "MESH" and o not in meshes:
            bpy.data.objects.remove(o, do_unlink=True)

    # Find top-level objects (avoid double-rotating children)
    top_objs = [o for o in bpy.data.objects if o.parent is None]

    # Measure head & eye world coords to check forward facing (-Y in Blender = +Z in Godot)
    bpy.context.view_layer.update()

    def sample_mat_world_points(mat_substr: str) -> list[Vector]:
        pts: list[Vector] = []
        for obj in meshes:
            mw = obj.matrix_world
            mat_indices = {
                i for i, slot in enumerate(obj.material_slots)
                if slot.material and mat_substr.lower() in slot.material.name.lower()
            }
            if not mat_indices:
                continue
            for poly in obj.data.polygons:
                if poly.material_index in mat_indices:
                    for vi in poly.vertices:
                        pts.append(mw @ obj.data.vertices[vi].co)
        return pts

    head_bone = arm.data.bones.get("J_Bip_C_Head")
    head_world = arm.matrix_world @ head_bone.head_local if head_bone else Vector((0, 0, 1.45))
    eye_pts = sample_mat_world_points("EyeIris") or sample_mat_world_points("FaceEyeline")
    if eye_pts:
        eye_mean_y = sum(p.y for p in eye_pts) / len(eye_pts)
        needs_flip = eye_mean_y > head_world.y
    else:
        needs_flip = False

    if needs_flip:
        rot_m = Matrix.Rotation(math.pi, 4, "Z")
        for o in top_objs:
            o.matrix_world = rot_m @ o.matrix_world
        bpy.context.view_layer.update()

    # Ground feet at Z = 0 using actual mesh vertices
    min_z = min(
        (obj.matrix_world @ v.co).z
        for obj in meshes
        for v in obj.data.vertices
    )
    if abs(min_z) > 1e-5:
        for o in top_objs:
            o.location.z -= min_z
        bpy.context.view_layer.update()

    # Apply transforms cleanly on armature + meshes (keep hierarchy exact!)
    bpy.ops.object.select_all(action="DESELECT")
    # Remove any empty root parent first (preserving world matrix)
    for obj in list(bpy.data.objects):
        if obj.type == "EMPTY" and obj.children:
            for ch in list(obj.children):
                mw = ch.matrix_world.copy()
                ch.parent = None
                ch.matrix_world = mw
            bpy.data.objects.remove(obj, do_unlink=True)

    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for obj in meshes:
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.context.view_layer.update()

    # Double-check forward facing after apply!
    head_bone = arm.data.bones["J_Bip_C_Head"]
    head_world = arm.matrix_world @ head_bone.head_local
    eye_pts = sample_mat_world_points("EyeIris") or sample_mat_world_points("FaceEyeline")
    if eye_pts:
        eye_mean_y = sum(p.y for p in eye_pts) / len(eye_pts)
        assert eye_mean_y < head_world.y, f"{slug} still facing backwards! eye_y={eye_mean_y} head_y={head_world.y}"

    # Verify body bones exist
    for canon, bname in VRM_BODY_BONE_MAP.items():
        if bname not in arm.data.bones:
            print(f"WARN {slug}: missing bone {canon} -> {bname}")

    # Shino Hair Root-to-Scalp Modeling Fix: run BEFORE BVH/SimMesh/bones/skinning
    from mathutils.bvhtree import BVHTree

    shino_hair_obj = None
    shino_root_t_by_vert: dict[int, float] = {}
    shino_scalp_bvh = None
    shino_cran_c = Vector((0.0, 0.0, 1.50))
    if slug == "shino":
        body_obj_hr = next((o for o in meshes if "body" in o.name.lower()), None)
        face_obj_hr = next((o for o in meshes if "face" in o.name.lower()), None)
        shino_hair_obj = next(
            (
                o for o in meshes
                if any(s.material and "hair_00_hair_01" in s.material.name.lower() for s in o.material_slots)
            ),
            None,
        )
        cran_c = Vector((head_world.x, head_world.y - 0.005, head_world.z + 0.070))
        shino_cran_c = cran_c

        # 1) Enforce HairBack_00_HAIR clearance >= +1.8mm over Face_00_SKIN to prevent hairline Z-fighting
        if body_obj_hr is not None and face_obj_hr is not None:
            fmw = face_obj_hr.matrix_world
            f_idxs = {
                i for i, s in enumerate(face_obj_hr.material_slots)
                if s.material and "face_00_skin" in s.material.name.lower()
            }
            f_verts = [fmw @ v.co for v in face_obj_hr.data.vertices]
            f_polys = [tuple(p.vertices) for p in face_obj_hr.data.polygons if p.material_index in f_idxs]
            hb_idxs = {
                i for i, s in enumerate(body_obj_hr.material_slots)
                if s.material and "hairback" in s.material.name.lower()
            }
            if f_polys and hb_idxs:
                face_bvh = BVHTree.FromPolygons(f_verts, f_polys)
                bmw = body_obj_hr.matrix_world
                bmw_inv = bmw.inverted()
                hb_vset = set()
                for p in body_obj_hr.data.polygons:
                    if p.material_index in hb_idxs:
                        hb_vset.update(p.vertices)
                hb_pushed = 0
                hb_max_push = 0.0
                for vi in hb_vset:
                    wv = bmw @ body_obj_hr.data.vertices[vi].co
                    if wv.z < 1.455:
                        continue
                    hit_loc, _hn, _hi, dist = face_bvh.find_nearest(wv)
                    if hit_loc is None or dist >= 0.015:
                        continue
                    rad = wv - cran_c
                    if rad.length < 1e-5:
                        continue
                    rad.normalize()
                    cl = (wv - hit_loc).dot(rad)
                    if cl < 0.0018:
                        shift = min(0.004, 0.0018 - cl)
                        body_obj_hr.data.vertices[vi].co = bmw_inv @ (wv + rad * shift)
                        hb_pushed += 1
                        hb_max_push = max(hb_max_push, shift)
                if hb_pushed:
                    body_obj_hr.data.update()
                print(f"SHINO_HAIR_SCALP_CLR: pushed={hb_pushed} max_push_mm={hb_max_push*1000:.2f}")

        # 2) Ground ALL 31 F00_000_Hair_00_HAIR_01 welded islands onto HairBack scalp dome (skip HAIR_02 clip!)
        if body_obj_hr is not None and shino_hair_obj is not None:
            bmw = body_obj_hr.matrix_world
            hb_idxs = {
                i for i, s in enumerate(body_obj_hr.material_slots)
                if s.material and "hairback" in s.material.name.lower()
            }
            hb_verts = [bmw @ v.co for v in body_obj_hr.data.vertices]
            hb_polys = [tuple(p.vertices) for p in body_obj_hr.data.polygons if p.material_index in hb_idxs]
            if hb_polys:
                scalp_bvh = BVHTree.FromPolygons(hb_verts, hb_polys)
                shino_scalp_bvh = scalp_bvh
                hmw = shino_hair_obj.matrix_world
                hmw_inv = hmw.inverted()
                h01_idxs = {
                    i for i, s in enumerate(shino_hair_obj.material_slots)
                    if s.material and "hair_00_hair_01" in s.material.name.lower()
                }
                h02_idxs = {
                    i for i, s in enumerate(shino_hair_obj.material_slots)
                    if s.material and "hair_00_hair_02" in s.material.name.lower()
                }
                h02_vset = {
                    vi for p in shino_hair_obj.data.polygons
                    if p.material_index in h02_idxs
                    for vi in p.vertices
                }
                h01_polys = [
                    tuple(p.vertices) for p in shino_hair_obj.data.polygons
                    if p.material_index in h01_idxs and not any(vi in h02_vset for vi in p.vertices)
                ]
                h01_vset = {vi for vs in h01_polys for vi in vs}
                uv_layer = shino_hair_obj.data.uv_layers.active.data if shino_hair_obj.data.uv_layers.active else None

                # Compute per-vertex mean Blender UV v (1.0=top/root, 0.0=bottom/tip)
                v_sum_uv = {vi: 0.0 for vi in h01_vset}
                v_cnt_uv = {vi: 0 for vi in h01_vset}
                if uv_layer is not None:
                    for p in shino_hair_obj.data.polygons:
                        if p.material_index not in h01_idxs:
                            continue
                        for li in p.loop_indices:
                            vi = shino_hair_obj.data.loops[li].vertex_index
                            if vi in v_sum_uv:
                                v_sum_uv[vi] += float(uv_layer[li].uv.y)
                                v_cnt_uv[vi] += 1
                v_bl_map = {vi: (v_sum_uv[vi] / v_cnt_uv[vi] if v_cnt_uv[vi] else 0.5) for vi in h01_vset}

                # Weld by 0.1mm quantized 3D position
                world_co = {vi: (hmw @ shino_hair_obj.data.vertices[vi].co).copy() for vi in h01_vset}
                key_to_uid: dict[tuple[int, int, int], int] = {}
                u_to_orig: list[list[int]] = []
                u_pos: list[Vector] = []
                vi_to_u: dict[int, int] = {}
                for vi in sorted(h01_vset):
                    wv = world_co[vi]
                    key = (int(round(wv.x * 10000.0)), int(round(wv.y * 10000.0)), int(round(wv.z * 10000.0)))
                    uid = key_to_uid.get(key)
                    if uid is None:
                        uid = len(u_pos)
                        key_to_uid[key] = uid
                        u_pos.append(wv.copy())
                        u_to_orig.append([])
                    vi_to_u[vi] = uid
                    u_to_orig[uid].append(vi)

                u_vbl = [
                    sum(v_bl_map[vi] for vi in ovis) / max(1, len(ovis))
                    for ovis in u_to_orig
                ]
                n_u = len(u_pos)
                adj_u: list[set[int]] = [set() for _ in range(n_u)]
                for vs in h01_polys:
                    us = [vi_to_u[vi] for vi in vs]
                    for k in range(len(us)):
                        a, b = us[k], us[(k + 1) % len(us)]
                        if a != b:
                            adj_u[a].add(b)
                            adj_u[b].add(a)

                seen_u = [False] * n_u
                comps_u: list[list[int]] = []
                for u0 in range(n_u):
                    if seen_u[u0]:
                        continue
                    comp = []
                    stk = [u0]
                    seen_u[u0] = True
                    while stk:
                        cur = stk.pop()
                        comp.append(cur)
                        for nb in adj_u[cur]:
                            if not seen_u[nb]:
                                seen_u[nb] = True
                                stk.append(nb)
                    comps_u.append(comp)

                before_max_d = 0.0
                after_min_d = 1e9
                after_max_d = 0.0
                moved_u = 0
                grounded_orig_vs: set[int] = set()
                new_u_pos = [p.copy() for p in u_pos]
                for comp in comps_u:
                    v_min_c = min(u_vbl[u] for u in comp)
                    v_max_c = max(u_vbl[u] for u in comp)
                    span_v = max(1e-4, v_max_c - v_min_c)
                    t_root_u = {u: max(0.0, min(1.0, (v_max_c - u_vbl[u]) / span_v)) for u in comp}
                    lo_z = [u_pos[u].z for u in comp if t_root_u[u] < 0.15]
                    hi_z = [u_pos[u].z for u in comp if t_root_u[u] > 0.85]
                    if lo_z and hi_z and (sum(lo_z) / len(lo_z)) < (sum(hi_z) / len(hi_z)):
                        t_root_u = {u: 1.0 - t_root_u[u] for u in comp}

                    # Precompute scalp projections for root/upper zone t_root <= 0.32
                    proj_u: dict[int, tuple[Vector, Vector, float]] = {}
                    for u in comp:
                        tr = t_root_u[u]
                        if tr <= 0.32:
                            hit_loc, hit_n, _hi, dist = scalp_bvh.find_nearest(u_pos[u])
                            if hit_loc is not None and dist is not None:
                                hn = hit_n.copy() if hit_n is not None else (hit_loc - cran_c).normalized()
                                if hn.dot(hit_loc - cran_c) < 0.0:
                                    hn = -hn
                                if hn.length > 1e-6:
                                    hn.normalize()
                                proj_u[u] = (hit_loc.copy(), hn, float(dist))
                                if tr <= 0.08:
                                    before_max_d = max(before_max_d, float(dist))

                    for u in comp:
                        tr = t_root_u[u]
                        for vi in u_to_orig[u]:
                            shino_root_t_by_vert[vi] = tr
                        if tr > 0.30 or u not in proj_u:
                            continue
                        hit_loc, hn, dist = proj_u[u]
                        wv = u_pos[u]
                        if tr <= 0.06:
                            target = hit_loc - hn * 0.0015
                            w_blend = 1.0
                            for vi in u_to_orig[u]:
                                grounded_orig_vs.add(vi)
                        else:
                            if tr <= 0.08:
                                for vi in u_to_orig[u]:
                                    grounded_orig_vs.add(vi)
                            ring_ds = [
                                proj_u[nb][2]
                                for nb in comp
                                if nb in proj_u and abs(t_root_u[nb] - tr) <= 0.035
                            ]
                            med_d = float(np.median(ring_ds)) if ring_ds else dist
                            is_inner = dist <= med_d + 0.0005
                            if is_inner:
                                w_blend = 1.0 - float(_smoothstep(0.06, 0.30, tr))
                                target_off = -0.0015 + 0.0035 * ((tr - 0.06) / 0.24)
                                target = hit_loc + hn * target_off
                            else:
                                w_blend = 1.0 - float(_smoothstep(0.06, 0.22, tr))
                                arch_r = -0.0015 + 0.012 * ((tr - 0.06) / 0.16)
                                target = hit_loc + hn * min(dist, arch_r)
                        delta = target - wv
                        if delta.length > 0.032:
                            target = wv + delta.normalized() * 0.032
                        nwv = wv.lerp(target, w_blend)
                        if wv.z >= 1.545 and nwv.z < 1.540:
                            nwv.z = 1.540
                        if (nwv - wv).length > 1e-5:
                            new_u_pos[u] = nwv
                            moved_u += 1

                for u in range(n_u):
                    if new_u_pos[u] != u_pos[u]:
                        lco = hmw_inv @ new_u_pos[u]
                        for vi in u_to_orig[u]:
                            shino_hair_obj.data.vertices[vi].co = lco.copy()
                if uv_layer is not None and grounded_orig_vs:
                    for p in shino_hair_obj.data.polygons:
                        if p.material_index not in h01_idxs:
                            continue
                        for li in p.loop_indices:
                            vi = shino_hair_obj.data.loops[li].vertex_index
                            if vi in grounded_orig_vs and uv_layer[li].uv.y < 0.92:
                                uv_layer[li].uv.y = 0.92
                shino_hair_obj.data.update()

                # Re-measure root cap distances after grounding
                worst_info = ""
                for ci_chk, comp in enumerate(comps_u):
                    v_min_c = min(u_vbl[u] for u in comp)
                    v_max_c = max(u_vbl[u] for u in comp)
                    span_v = max(1e-4, v_max_c - v_min_c)
                    t_root_u = {u: max(0.0, min(1.0, (v_max_c - u_vbl[u]) / span_v)) for u in comp}
                    lo_z = [new_u_pos[u].z for u in comp if t_root_u[u] < 0.15]
                    hi_z = [new_u_pos[u].z for u in comp if t_root_u[u] > 0.85]
                    if lo_z and hi_z and (sum(lo_z) / len(lo_z)) < (sum(hi_z) / len(hi_z)):
                        t_root_u = {u: 1.0 - t_root_u[u] for u in comp}
                    for u in comp:
                        if t_root_u[u] <= 0.08:
                            _hl, _hn, _hi, d_after = scalp_bvh.find_nearest(new_u_pos[u])
                            if d_after is not None:
                                after_min_d = min(after_min_d, float(d_after))
                                if float(d_after) > after_max_d:
                                    after_max_d = float(d_after)
                                    worst_info = f"isl={ci_chk} u={u} tr={t_root_u[u]:.3f} old_z={u_pos[u].z:.3f} new_z={new_u_pos[u].z:.3f} moved={(new_u_pos[u]-u_pos[u]).length*1000:.2f}mm lo_z={sum(lo_z)/len(lo_z):.3f} hi_z={sum(hi_z)/len(hi_z):.3f}"
                if after_min_d > 1e8:
                    after_min_d = 0.0
                print(
                    f"SHINO_HAIR_ROOT_GROUND: islands={len(comps_u)} moved={moved_u} "
                    f"before_max_mm={before_max_d*1000:.2f} after_min_mm={after_min_d*1000:.2f} after_max_mm={after_max_d*1000:.2f} worst=[{worst_info}]"
                )
                assert after_max_d <= 0.006, f"Shino hair root grounding exceeded 6mm: {after_max_d*1000:.2f}mm"

    # Collect original hair & skirt chains, snapshot vertex weights & skirt BVH BEFORE editing bones

    def _catmull_rom_resample(ctrl: list[Vector], n_segs: int) -> list[Vector]:
        if len(ctrl) < 2:
            return ctrl[:]
        if len(ctrl) == 2:
            return [ctrl[0].lerp(ctrl[1], i / n_segs) for i in range(n_segs + 1)]
        ext = [ctrl[0] + (ctrl[0] - ctrl[1])] + list(ctrl) + [ctrl[-1] + (ctrl[-1] - ctrl[-2])]
        dense: list[Vector] = [ctrl[0].copy()]
        steps_per = 12
        for i in range(len(ctrl) - 1):
            p0, p1, p2, p3 = ext[i], ext[i + 1], ext[i + 2], ext[i + 3]
            for s in range(1, steps_per + 1):
                t = s / steps_per
                t2 = t * t
                t3 = t2 * t
                pt = 0.5 * (
                    (2.0 * p1)
                    + (-p0 + p2) * t
                    + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                    + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
                )
                dense.append(pt)
        cum = [0.0]
        for i in range(1, len(dense)):
            cum.append(cum[-1] + (dense[i] - dense[i - 1]).length)
        total = cum[-1]
        if total < 1e-5:
            return [ctrl[0].lerp(ctrl[-1], i / n_segs) for i in range(n_segs + 1)]
        out: list[Vector] = [ctrl[0].copy()]
        di = 0
        for k in range(1, n_segs):
            target = total * (k / n_segs)
            while di + 1 < len(cum) - 1 and cum[di + 1] < target:
                di += 1
            denom = max(1e-8, cum[di + 1] - cum[di])
            u = (target - cum[di]) / denom
            out.append(dense[di].lerp(dense[di + 1], u))
        out.append(ctrl[-1].copy())
        return out

    def _build_raw_chain_info(raw_chains: list[list[str]]) -> list[dict]:
        items = []
        for raw_ch in raw_chains:
            active_names = []
            end_names = []
            end_head = None
            for bname in raw_ch:
                b = arm.data.bones.get(bname)
                if b is None:
                    continue
                if bname.endswith("_end"):
                    end_names.append(bname)
                    if end_head is None:
                        end_head = (arm.matrix_world @ b.head_local).copy()
                    break
                active_names.append(bname)
            if not active_names:
                continue
            parent_b = arm.data.bones[active_names[0]].parent
            items.append({
                "orig_bones": active_names,
                "end_names": end_names,
                "end_head": end_head,
                "parent_name": parent_b.name if parent_b else "J_Bip_C_Head",
            })
        return items

    hips_bone = arm.data.bones["J_Bip_C_Hips"]
    hips_world = (arm.matrix_world @ hips_bone.head_local).copy()
    hair_raw = _build_raw_chain_info(chains_info["hair"])
    skirt_raw = _build_raw_chain_info(chains_info["skirt"])

    # Snapshot original vertex weights for each hair chain & the whole skirt
    hair_bone_to_ci: dict[str, int] = {}
    for ci, rec in enumerate(hair_raw):
        for bn in rec["orig_bones"]:
            hair_bone_to_ci[bn] = ci
    old_skirt_names: set[str] = set()
    for rec in skirt_raw:
        old_skirt_names.update(rec["orig_bones"])
    # Also include any leftover skirt bone matching J_Sec_*_Skirt* (non-_end)
    for b in arm.data.bones:
        if "skirt" in b.name.lower() and not b.name.endswith("_end"):
            old_skirt_names.add(b.name)

    hair_owned: list[list[tuple[object, int, float, Vector]]] = [[] for _ in hair_raw]
    hair_tip_owned: list[list[Vector]] = [[] for _ in hair_raw]
    hair_orig_w_map: list[dict[tuple[object, int], float]] = [{} for _ in hair_raw]
    skirt_owned: list[tuple[object, int, float, Vector]] = []
    skirt_bvh_verts: list[Vector] = []
    skirt_bvh_polys: list[tuple[int, ...]] = []
    old_hair_names = set(hair_bone_to_ci.keys())

    # Pre-partition hair render meshes into connected islands & full hair BVH
    hair_render_objs = [
        o for o in meshes
        if any(
            s.material and "hair" in s.material.name.lower() and "hairback" not in s.material.name.lower()
            for s in o.material_slots
        )
    ]
    if not hair_render_objs:
        hair_render_objs = [
            o for o in meshes
            if any(s.material and "hair" in s.material.name.lower() for s in o.material_slots)
        ]

    all_hair_bvh_verts: list[Vector] = []
    all_hair_bvh_polys: list[tuple[int, ...]] = []
    skull_top_z = head_world.z + 0.18
    chain_island_vsets: dict[tuple[int, object], set[int]] = {}
    chain_island_vlist: list[list[tuple[object, int, Vector]]] = [[] for _ in hair_raw]

    def _dist_to_raw_chain(pt: Vector, ci_idx: int) -> float:
        r_pts = [(arm.matrix_world @ arm.data.bones[bn].head_local) for bn in hair_raw[ci_idx]["orig_bones"]]
        if len(r_pts) == 1:
            return (pt - r_pts[0]).length
        best = 1e9
        for s in range(len(r_pts) - 1):
            a, b = r_pts[s], r_pts[s + 1]
            ab = b - a
            l2 = ab.length_squared
            t = 0.0 if l2 < 1e-10 else max(0.0, min(1.0, (pt - a).dot(ab) / l2))
            d = (pt - (a + ab * t)).length
            if d < best:
                best = d
        return best

    for obj in meshes:
        mw = obj.matrix_world
        vg_names = {vg.index: vg.name for vg in obj.vertex_groups}
        mesh_skirt_vset = set()
        bot_mat_idxs = {
            i for i, s in enumerate(obj.material_slots)
            if s.material and "bottoms" in s.material.name.lower()
        }
        shino_bot_vset = set()
        if slug == "shino" and bot_mat_idxs:
            for p in obj.data.polygons:
                if p.material_index in bot_mat_idxs:
                    for vi in p.vertices:
                        if (mw @ obj.data.vertices[vi].co).z <= 1.032:
                            shino_bot_vset.add(vi)

        for v in obj.data.vertices:
            wv = mw @ v.co
            ci_weights: dict[int, float] = {}
            last_ci_w: dict[int, float] = {}
            sk_w = 0.0
            for g in v.groups:
                gn = vg_names.get(g.group)
                if not gn or g.weight <= 1e-4:
                    continue
                if gn in hair_bone_to_ci:
                    ci = hair_bone_to_ci[gn]
                    ci_weights[ci] = ci_weights.get(ci, 0.0) + g.weight
                    if gn == hair_raw[ci]["orig_bones"][-1]:
                        last_ci_w[ci] = last_ci_w.get(ci, 0.0) + g.weight
                elif gn in old_skirt_names:
                    sk_w += g.weight
            for ci, wt in ci_weights.items():
                if wt > 0.01:
                    hair_owned[ci].append((obj, v.index, wt, wv))
                    hair_orig_w_map[ci][(obj, v.index)] = wt
                    if last_ci_w.get(ci, 0.0) > 0.05:
                        hair_tip_owned[ci].append(wv)
            if slug == "shino" and v.index in shino_bot_vset:
                skirt_owned.append((obj, v.index, max(sk_w, 1.0), wv))
                mesh_skirt_vset.add(v.index)
            elif sk_w > 0.02:
                skirt_owned.append((obj, v.index, sk_w, wv))
                mesh_skirt_vset.add(v.index)
        if mesh_skirt_vset:
            base_v = len(skirt_bvh_verts)
            for v in obj.data.vertices:
                skirt_bvh_verts.append(mw @ v.co)
            for p in obj.data.polygons:
                if slug == "shino" and bot_mat_idxs and p.material_index not in bot_mat_idxs:
                    continue
                if any(vi in mesh_skirt_vset for vi in p.vertices):
                    skirt_bvh_polys.append(tuple(base_v + vi for vi in p.vertices))

    # Build hair islands & assign each island (or split vertex) strictly to its owning hair chain
    hair_z_vals: list[float] = []
    for obj in hair_render_objs:
        mw = obj.matrix_world
        vg_names = {vg.index: vg.name for vg in obj.vertex_groups}
        h_mat_idxs = {
            i for i, s in enumerate(obj.material_slots)
            if s.material and "hair" in s.material.name.lower() and "hairback" not in s.material.name.lower()
        }
        if not h_mat_idxs:
            h_mat_idxs = {i for i, s in enumerate(obj.material_slots) if s.material and "hair" in s.material.name.lower()}
        base_v = len(all_hair_bvh_verts)
        for v in obj.data.vertices:
            all_hair_bvh_verts.append(mw @ v.co)
        h_vset = set()
        h_polys = []
        for p in obj.data.polygons:
            if p.material_index in h_mat_idxs:
                all_hair_bvh_polys.append(tuple(base_v + vi for vi in p.vertices))
                h_polys.append(tuple(p.vertices))
                h_vset.update(p.vertices)
        for vi in h_vset:
            hair_z_vals.append(all_hair_bvh_verts[base_v + vi].z)
        adj: dict[int, set[int]] = {vi: set() for vi in h_vset}
        for vs in h_polys:
            for k in range(len(vs)):
                a, b = vs[k], vs[(k + 1) % len(vs)]
                adj[a].add(b)
                adj[b].add(a)
        seen_v = set()
        for vi0 in h_vset:
            if vi0 in seen_v:
                continue
            comp = []
            q = [vi0]
            seen_v.add(vi0)
            while q:
                u = q.pop()
                comp.append(u)
                for nb in adj[u]:
                    if nb not in seen_v:
                        seen_v.add(nb)
                        q.append(nb)
            ci_hits: dict[int, int] = {}
            for vi in comp:
                for g in obj.data.vertices[vi].groups:
                    gn = vg_names.get(g.group)
                    if gn in hair_bone_to_ci and g.weight > 0.05:
                        ci_hits[hair_bone_to_ci[gn]] = ci_hits.get(hair_bone_to_ci[gn], 0) + 1
            if not ci_hits:
                continue
            if len(ci_hits) == 1:
                ci_only = next(iter(ci_hits.keys()))
                vdst = chain_island_vsets.setdefault((ci_only, obj), set())
                for vi in comp:
                    vdst.add(vi)
                    chain_island_vlist[ci_only].append((obj, vi, all_hair_bvh_verts[base_v + vi]))
            else:
                # Split multi-chain island per vertex by highest weight (tie -> closest raw bone polyline)
                cand_cis = list(ci_hits.keys())
                for vi in comp:
                    best_ci = None
                    best_w = 0.05
                    cw: dict[int, float] = {}
                    for g in obj.data.vertices[vi].groups:
                        gn = vg_names.get(g.group)
                        if gn in hair_bone_to_ci and g.weight > 0.01:
                            c = hair_bone_to_ci[gn]
                            cw[c] = cw.get(c, 0.0) + g.weight
                    for c, w in cw.items():
                        if w > best_w:
                            best_w = w
                            best_ci = c
                    wv = all_hair_bvh_verts[base_v + vi]
                    if best_ci is None:
                        best_ci = min(cand_cis, key=lambda c: _dist_to_raw_chain(wv, c))
                    vdst = chain_island_vsets.setdefault((best_ci, obj), set())
                    vdst.add(vi)
                    chain_island_vlist[best_ci].append((obj, vi, wv))

    if hair_z_vals:
        skull_top_z = max(hair_z_vals)
    all_hair_bvh = BVHTree.FromPolygons(all_hair_bvh_verts, all_hair_bvh_polys) if all_hair_bvh_polys else None

    def _build_chain_bvh(ci_idx: int):
        b_verts: list[Vector] = []
        b_polys: list[tuple[int, ...]] = []
        for obj in hair_render_objs:
            vset = chain_island_vsets.get((ci_idx, obj))
            if not vset:
                continue
            mw = obj.matrix_world
            bv = len(b_verts)
            for v in obj.data.vertices:
                b_verts.append(mw @ v.co)
            for p in obj.data.polygons:
                if any(vi in vset for vi in p.vertices):
                    b_polys.append(tuple(bv + vi for vi in p.vertices))
        if b_polys:
            return BVHTree.FromPolygons(b_verts, b_polys)
        return all_hair_bvh

    def _snap_to_bvh(bvh, pt: Vector, thr: float = 0.0) -> Vector:
        if bvh is None:
            return pt.copy()
        hit, _hn, _hi, dist = bvh.find_nearest(pt)
        if hit is not None and dist is not None and dist > thr:
            return hit.copy()
        return pt.copy()

    # Build hair chain records: root raising along own island, zero phantom overhang, surface-snapped ribbons
    hair_recs: list[dict] = []
    for ci, rec in enumerate(hair_raw):
        orig_bones = rec["orig_bones"]
        raw_pts = [(arm.matrix_world @ arm.data.bones[bn].head_local).copy() for bn in orig_bones]
        owned_pts = [x[3] for x in hair_owned[ci]]
        tip_pts = hair_tip_owned[ci] or owned_pts
        isl_entries = chain_island_vlist[ci]
        isl_pts = [x[2] for x in isl_entries] if isl_entries else owned_pts
        chain_bvh = _build_chain_bvh(ci)
        raw_snapped = [_snap_to_bvh(chain_bvh, p, 0.003) for p in raw_pts]

        # Raise root upward along ci's own connected island (Shino connects all the way to HairBack scalp dome!)
        orig_root_z = raw_pts[0].z
        isl_z_max = max((p.z for p in isl_pts), default=orig_root_z)
        avail_up = isl_z_max - orig_root_z
        is_front_bang = (raw_pts[0].y < head_world.y - 0.05) and (orig_root_z > head_world.z + 0.08)
        raised_prefix: list[Vector] = []
        if slug == "shino" and shino_scalp_bvh is not None and shino_hair_obj is not None:
            tr_entries = [
                (wv, shino_root_t_by_vert[vi])
                for (o, vi, wv) in isl_entries
                if o is shino_hair_obj and vi in shino_root_t_by_vert
            ]
            if tr_entries:
                near_cur = sorted(tr_entries, key=lambda x: (x[0] - raw_snapped[0]).length_squared)[:6]
                tr_cur = float(np.median([x[1] for x in near_cur]))
                if tr_cur > 0.04:
                    r0_pts = [wv for wv, tr in tr_entries if tr <= 0.05]
                    if r0_pts:
                        r0_near = min(r0_pts, key=lambda p: (p - raw_snapped[0]).length_squared)
                        arc_est = (r0_near - raw_snapped[0]).length
                    else:
                        arc_est = max(0.05, isl_z_max - orig_root_z)
                    n_up = max(2, min(6, int(round(arc_est / 0.026))))
                    up_steps: list[Vector] = []
                    cur = raw_snapped[0].copy()
                    for j in range(n_up - 1, -1, -1):
                        if j == 0:
                            cands = [(wv, tr) for wv, tr in tr_entries if tr <= 0.045]
                        else:
                            tr_lvl = tr_cur * (float(j) / float(n_up))
                            tr_band = max(0.038, 0.60 * tr_cur / float(n_up))
                            cands = [(wv, tr) for wv, tr in tr_entries if abs(tr - tr_lvl) <= tr_band]
                        if not cands:
                            continue
                        loc_c = [(wv, tr) for wv, tr in cands if (wv - cur).length <= 0.070]
                        if len(loc_c) < 3:
                            loc_c = [(wv, tr) for wv, tr in cands if (wv - cur).length <= 0.115]
                        if not loc_c:
                            loc_c = cands
                        w_sum = 0.0
                        acc_p = Vector((0.0, 0.0, 0.0))
                        for wv, _tr in loc_c:
                            d_c = (wv - cur).length
                            w_c = math.exp(-((d_c / 0.036) ** 2))
                            acc_p += wv * w_c
                            w_sum += w_c
                        centroid = acc_p / max(1e-8, w_sum)
                        if j == 0:
                            hit_s, hn_s, _hi, _ds = shino_scalp_bvh.find_nearest(centroid)
                            if hit_s is not None:
                                hn_o = hn_s.copy() if hn_s is not None else (hit_s - shino_cran_c).normalized()
                                if hn_o.dot(hit_s - shino_cran_c) < 0.0:
                                    hn_o = -hn_o
                                if hn_o.length > 1e-6:
                                    hn_o.normalize()
                                pt = hit_s + hn_o * 0.0010
                            else:
                                pt = centroid
                            up_steps.append(pt)
                            cur = pt
                        else:
                            pt = _snap_to_bvh(chain_bvh, centroid, 0.0)
                            hit_s, hn_s, _hi, _ds = shino_scalp_bvh.find_nearest(pt)
                            if hit_s is not None:
                                hn_o = hn_s.copy() if hn_s is not None else (hit_s - shino_cran_c).normalized()
                                if hn_o.dot(hit_s - shino_cran_c) < 0.0:
                                    hn_o = -hn_o
                                if hn_o.length > 1e-6:
                                    hn_o.normalize()
                                if (pt - hit_s).dot(hn_o) < 0.0015:
                                    pt = hit_s + hn_o * 0.0018
                            if (pt - cur).length >= 0.006:
                                up_steps.append(pt)
                                cur = pt
                    raised_prefix = list(reversed(up_steps))
        else:
            if avail_up <= 0.020 or orig_root_z >= skull_top_z - 0.038:
                z_target = orig_root_z
            elif is_front_bang:
                z_target = min(orig_root_z + min(0.055, avail_up * 0.58), skull_top_z - 0.032)
            else:
                z_target = min(orig_root_z + avail_up * 0.65, skull_top_z - 0.055)

            if z_target > orig_root_z + 0.012 and isl_pts:
                up_steps = []
                cur = raw_snapped[0].copy()
                z_cur = cur.z
                z_targets: list[float] = []
                z_walk = z_cur + 0.022
                while z_walk < z_target - 0.008:
                    z_targets.append(z_walk)
                    z_walk += 0.022
                z_targets.append(z_target)
                for z_lvl in z_targets:
                    same_half = abs(cur.y - head_world.y) > 0.03
                    cand = [
                        p for p in isl_pts
                        if abs(p.z - z_lvl) <= 0.016
                        and math.hypot(p.x - cur.x, p.y - cur.y) <= 0.048
                        and (not same_half or (p.y - head_world.y) * (cur.y - head_world.y) > 0.0)
                    ]
                    if len(cand) < 4:
                        cand = [
                            p for p in isl_pts
                            if abs(p.z - z_lvl) <= 0.020
                            and math.hypot(p.x - cur.x, p.y - cur.y) <= 0.075
                            and (not same_half or (p.y - head_world.y) * (cur.y - head_world.y) > 0.0)
                        ]
                    if not cand:
                        continue
                    centroid = sum(cand, Vector((0, 0, 0))) / len(cand)
                    hit = _snap_to_bvh(chain_bvh, centroid, 0.0)
                    step = hit - cur
                    if 0.008 <= step.length <= 0.048 and step.z > 0.004:
                        up_steps.append(hit)
                        cur = hit
                raised_prefix = list(reversed(up_steps))

        # True tip direction & zero phantom overhang
        if len(raw_snapped) >= 2 and (raw_snapped[-1] - raw_snapped[-2]).length > 1e-5:
            t_dir = (raw_snapped[-1] - raw_snapped[-2]).normalized()
        elif owned_pts:
            mean_v = sum((p - raw_snapped[-1] for p in owned_pts), Vector((0, 0, 0))) / len(owned_pts)
            t_dir = mean_v.normalized() if mean_v.length > 1e-4 else Vector((0.0, 0.0, -1.0))
        else:
            t_dir = Vector((0.0, 0.0, -1.0))

        end_head = rec["end_head"]
        tip_pos = None
        if end_head is not None and chain_bvh is not None:
            eh_hit, _hn, _hi, eh_d = chain_bvh.find_nearest(end_head)
            dv = end_head - raw_snapped[-1]
            eh_thr = 0.005 if slug == "shino" else 0.008
            if eh_hit is not None and eh_d <= eh_thr and dv.length > 0.008 and dv.normalized().dot(t_dir) > 0.60:
                tip_pos = eh_hit.copy()
        if tip_pos is None and tip_pts:
            tip_cands = []
            for p in tip_pts:
                dv = p - raw_snapped[-1]
                proj = dv.dot(t_dir)
                if 0.004 < proj < 0.09:
                    perp = (dv - t_dir * proj).length
                    if perp <= max(0.014, proj * 0.45):
                        tip_cands.append((p, proj))
            if len(tip_cands) >= 4:
                projs = [x[1] for x in tip_cands]
                if float(np.percentile(projs, 90)) >= 0.008:
                    p_thr = float(np.percentile(projs, 85))
                    ext_pts = [p for p, prj in tip_cands if prj >= p_thr]
                    tc = sum(ext_pts, Vector((0, 0, 0))) / len(ext_pts)
                    hit_t = _snap_to_bvh(chain_bvh, tc, 0.0)
                    dv_h = hit_t - raw_snapped[-1]
                    if dv_h.length > 0.006 and dv_h.normalized().dot(t_dir) > 0.65:
                        tip_pos = hit_t
        if tip_pos is not None and chain_bvh is not None:
            chk_h, _chk_n, _chk_i, chk_d = chain_bvh.find_nearest(tip_pos)
            if chk_h is not None and chk_d > 0.004:
                tip_pos = chk_h.copy()

        raw_ctrl = raised_prefix + raw_snapped + ([tip_pos] if tip_pos is not None else [])
        ctrl_pts: list[Vector] = []
        for p in raw_ctrl:
            if not ctrl_pts or (p - ctrl_pts[-1]).length >= 0.004:
                ctrl_pts.append(p)
        if len(ctrl_pts) < 2:
            ctrl_pts = raw_snapped[:] if len(raw_snapped) >= 2 else [raw_snapped[0], raw_snapped[0] + t_dir * 0.03]

        total_len = sum((ctrl_pts[i + 1] - ctrl_pts[i]).length for i in range(len(ctrl_pts) - 1))
        if slug == "shino":
            n_bones = max(5 if total_len < 0.22 else 7, min(14, int(round(total_len / 0.036))))
        else:
            n_bones = max(3 if total_len < 0.065 else 4, min(10, int(round(total_len / 0.028))))
        pts = _catmull_rom_resample(ctrl_pts, n_bones)
        pts = [_snap_to_bvh(chain_bvh, p, 0.003) for p in pts]
        if len(pts) >= 3:
            sm_pts = [pts[0].copy()]
            for ri in range(1, len(pts) - 1):
                sm_pts.append(pts[ri].lerp((pts[ri - 1] + pts[ri + 1]) * 0.5, 0.25))
            sm_pts.append(pts[-1].copy())
            pts = [_snap_to_bvh(chain_bvh, p, 0.004) for p in sm_pts]

        if slug == "shino" and shino_scalp_bvh is not None:
            hit_s0, hn_s0, _hi0, _d0 = shino_scalp_bvh.find_nearest(pts[0])
            if hit_s0 is not None:
                hn0 = hn_s0.copy() if hn_s0 is not None else (hit_s0 - shino_cran_c).normalized()
                if hn0.dot(hit_s0 - shino_cran_c) < 0.0:
                    hn0 = -hn0
                if hn0.length > 1e-6:
                    hn0.normalize()
                pts[0] = hit_s0 + hn0 * 0.0010
            for ri_sc in range(1, len(pts)):
                hit_sr, hn_sr, _hir, d_sr = shino_scalp_bvh.find_nearest(pts[ri_sc])
                if hit_sr is not None and d_sr is not None and d_sr < 0.015:
                    hnr = hn_sr.copy() if hn_sr is not None else (hit_sr - shino_cran_c).normalized()
                    if hnr.dot(hit_sr - shino_cran_c) < 0.0:
                        hnr = -hnr
                    if hnr.length > 1e-6:
                        hnr.normalize()
                    if (pts[ri_sc] - hit_sr).dot(hnr) < 0.0015:
                        pts[ri_sc] = hit_sr + hnr * 0.0018

        end_dir_ref = (ctrl_pts[-1] - ctrl_pts[-2]).normalized() if (ctrl_pts[-1] - ctrl_pts[-2]).length > 1e-5 else t_dir
        cur_end_dir = (pts[-1] - pts[-2]).normalized() if (pts[-1] - pts[-2]).length > 1e-5 else end_dir_ref
        assert cur_end_dir.dot(end_dir_ref) > -0.2 or total_len < 0.03, f"Hair tip flip on {slug} chain {ci}"

        dx = pts[0].x - head_world.x
        dz = (-pts[0].y) - (-head_world.y)
        az = math.atan2(dx, dz)

        # Parallel-transported orthonormal ribbon & bone frames along pts[0..n_bones]
        x_segs: list[Vector] = []
        z_segs: list[Vector] = []
        t_segs: list[Vector] = []
        for k in range(n_bones):
            tk = pts[k + 1] - pts[k]
            tk = tk.normalized() if tk.length > 1e-6 else Vector((0.0, 0.0, -1.0))
            t_segs.append(tk)
        out0 = Vector((pts[0].x - head_world.x, pts[0].y - head_world.y, 0.0))
        if out0.length < 1e-4:
            out0 = Vector((0.0, -1.0, 0.0))
        out0.normalize()
        t0 = t_segs[0]
        z0 = out0 - t0 * out0.dot(t0)
        if z0.length < 1e-4:
            fb = Vector((0.0, -1.0, 0.0)) if abs(t0.y) < 0.9 else Vector((1.0, 0.0, 0.0))
            z0 = fb - t0 * fb.dot(t0)
        z0.normalize()
        x0 = t0.cross(z0)
        if x0.length < 1e-6:
            x0 = Vector((1.0, 0.0, 0.0))
        x0.normalize()
        x_segs.append(x0)
        z_segs.append(z0)
        for k in range(1, n_bones):
            q_pt = t_segs[k - 1].rotation_difference(t_segs[k])
            zk = q_pt @ z_segs[k - 1]
            zk = zk - t_segs[k] * zk.dot(t_segs[k])
            if zk.length < 1e-5:
                zk = z_segs[k - 1] - t_segs[k] * z_segs[k - 1].dot(t_segs[k])
            if zk.length < 1e-5:
                fb = Vector((0.0, -1.0, 0.0)) if abs(t_segs[k].y) < 0.9 else Vector((1.0, 0.0, 0.0))
                zk = fb - t_segs[k] * fb.dot(t_segs[k])
            zk.normalize()
            xk = t_segs[k].cross(zk).normalized()
            x_segs.append(xk)
            z_segs.append(zk)

        row_sides: list[Vector] = [x_segs[0].copy()]
        for ri in range(1, n_bones):
            avg_x = x_segs[ri - 1] + x_segs[ri]
            if avg_x.length < 1e-5:
                avg_x = x_segs[ri].copy()
            else:
                avg_x.normalize()
            row_sides.append(avg_x)
        row_sides.append(x_segs[-1].copy())

        # Per-row local strand half-width + surface-distance clamp (symmetric so headOffMm == 0.000mm)
        def _proj_u_local(pt: Vector) -> float:
            best_d2 = 1e9
            best_u = 0.0
            for s in range(len(pts) - 1):
                a, b = pts[s], pts[s + 1]
                ab = b - a
                l2 = ab.length_squared
                t = 0.0 if l2 < 1e-10 else max(0.0, min(1.0, (pt - a).dot(ab) / l2))
                q = a + ab * t
                d2 = (pt - q).length_squared
                if d2 < best_d2:
                    best_d2 = d2
                    best_u = float(s) + t
            return best_u

        isl_u = [_proj_u_local(p) for p in isl_pts]

        def _probe_extent(origin: Vector, s_dir: Vector, t_dir: Vector, n_dir: Vector, raw_w: float) -> float:
            w = min(raw_w, 0.072)
            if chain_bvh is None:
                return max(0.0030, w)
            while w > 0.0035:
                p_try = origin + s_dir * w
                hit, _hn, _hi, _d = chain_bvh.find_nearest(p_try)
                if hit is not None:
                    err = hit - p_try
                    if (
                        abs(err.dot(s_dir)) <= 0.009
                        and abs(err.dot(t_dir)) <= 0.016
                        and abs(err.dot(n_dir)) <= 0.036
                    ):
                        break
                w *= 0.88
            return max(0.0030, w)

        row_half_widths: list[float] = []
        for ri in range(n_bones + 1):
            if ri == 0:
                t_ri = t_segs[0]
            elif ri == n_bones:
                t_ri = t_segs[-1]
            else:
                t_sum = t_segs[ri - 1] + t_segs[ri]
                t_ri = t_sum.normalized() if t_sum.length > 1e-6 else t_segs[ri]
            s_ri = row_sides[ri]
            n_ri = s_ri.cross(t_ri)
            if n_ri.length > 1e-6:
                n_ri.normalize()
            else:
                n_ri = z_segs[min(ri, n_bones - 1)]
            u_win = 0.45 if ri in (0, n_bones) else 0.72
            row_pts = [p for p, u in zip(isl_pts, isl_u) if abs(u - ri) <= u_win]
            if len(row_pts) < 4 and isl_pts:
                row_pts = sorted(isl_pts, key=lambda p: (p - pts[ri]).length_squared)[:12]
            if row_pts:
                s_lat = [(p - pts[ri]).dot(s_ri) for p in row_pts]
                raw_neg = max(0.0, float(-np.percentile(s_lat, 4)))
                raw_pos = max(0.0, float(np.percentile(s_lat, 96)))
                w_neg = _probe_extent(pts[ri], -s_ri, t_ri, n_ri, raw_neg)
                w_pos = _probe_extent(pts[ri], s_ri, t_ri, n_ri, raw_pos)
                hw_avg = 0.5 * (w_neg + w_pos)
                w_min = min(w_neg, w_pos)
                asym_allow = 0.018 if w_min >= 0.020 else 0.012
                hw = min(hw_avg, w_min + asym_allow)
            else:
                hw = 0.008
            if ri == 0:
                hw = min(hw, 0.044)
            hw = float(np.clip(hw, 0.0035, 0.068))
            row_half_widths.append(hw)
        if len(row_half_widths) >= 3:
            sm_hws = row_half_widths[:]
            for ri in range(1, len(row_half_widths) - 1):
                sm_hws[ri] = 0.2 * row_half_widths[ri - 1] + 0.6 * row_half_widths[ri] + 0.2 * row_half_widths[ri + 1]
            row_half_widths = sm_hws

        hair_recs.append({
            "orig_bones": orig_bones,
            "end_names": rec["end_names"],
            "parent_name": rec["parent_name"],
            "owned": hair_owned[ci],
            "orig_w_map": hair_orig_w_map[ci],
            "island_verts": isl_entries,
            "pts": pts,
            "orig_root_z": orig_root_z,
            "raised_mm": round((pts[0].z - orig_root_z) * 1000.0, 1),
            "is_front_bang": is_front_bang,
            "side": row_sides[0],
            "row_sides": row_sides,
            "z_segs": z_segs,
            "row_half_widths": row_half_widths,
            "n_bones": n_bones,
            "azimuth": az,
        })
    hair_recs.sort(key=lambda r: r["azimuth"])

    # Assign final renamed EzHair_{ci:02d}_{ri:02d} names
    for ci, rec in enumerate(hair_recs):
        rec["bones"] = [f"EzHair_{ci:02d}_{ri:02d}" for ri in range(rec["n_bones"])]
    raised_summary = ", ".join(f"ch{ci:02d}:{rec['raised_mm']:+.0f}mm({'B' if rec['is_front_bang'] else 'H'})" for ci, rec in enumerate(hair_recs))
    print(f"HAIR_ROOTS {slug}: [{raised_summary}]")
    width_items = [
        (ci, max(rec["row_half_widths"]) * 2000.0, float(np.median(rec["row_half_widths"])) * 2000.0)
        for ci, rec in enumerate(hair_recs)
    ]
    max_w_mm = max((x[1] for x in width_items), default=0.0)
    wide_str = ", ".join(f"ch{ci:02d}:{mx:.0f}/{md:.0f}mm" for ci, mx, md in width_items if mx >= 36.0)
    print(f"HAIR_WIDTHS {slug}: max_w_mm={max_w_mm:.1f} wide_chains=[{wide_str}]")
    if slug == "shino" and shino_scalp_bvh is not None:
        root_ds = [float(shino_scalp_bvh.find_nearest(rec["pts"][0])[3]) * 1000.0 for rec in hair_recs]
        root_zs = [float(rec["pts"][0].z) for rec in hair_recs]
        max_sc_mm = max(root_ds) if root_ds else 0.0
        min_rz = min(root_zs) if root_zs else 0.0
        max_rz = max(root_zs) if root_zs else 0.0
        print(f"SHINO_HAIR_CHAIN_SCALP: chains={len(hair_recs)} max_root_scalp_mm={max_sc_mm:.2f} min_root_z={min_rz:.3f} max_root_z={max_rz:.3f}")
        assert max_sc_mm <= 3.0, f"Shino hair chain root exceeded 3mm from scalp: {max_sc_mm:.2f}mm"
        assert min_rz >= 1.590, f"Shino hair chain root too low: {min_rz:.3f}m"

    # Build closed-ring Skirt 16 cols x 5 bones (6 rows) projected onto actual skirt BVH surface (CW from above -> outward winding!)
    skirt_part_spec = None
    skirt_cols_bones: list[list[str]] = []
    skirt_bone_pts: list[list[Vector]] = []
    skirt_z_top_cols: list[float] = []
    skirt_z_bot_cols: list[float] = []
    skirt_rail_pts: list[list[Vector]] = []
    skirt_t_row = [0.0, 0.23, 0.44, 0.64, 0.83, 1.0]
    skirt_n_cols = 16
    skirt_n_bones = 5
    skirt_n_rows = 6
    if (skirt_raw or slug == "shino") and skirt_owned and skirt_bvh_polys:
        skirt_bvh = BVHTree.FromPolygons(skirt_bvh_verts, skirt_bvh_polys)
        s_pts_world = [x[3] for x in skirt_owned]
        all_r = [math.hypot(p.x - hips_world.x, p.y - hips_world.y) for p in s_pts_world]
        med_r = float(np.median(all_r)) if all_r else 0.16

        def _ang_diff(a: float, b: float) -> float:
            d = (a - b + math.pi) % (2.0 * math.pi) - math.pi
            return d

        def _sector_zs(az_c: float, half_win: float, top_pct: float, bot_pct: float) -> tuple[float, float]:
            zs = [
                p.z for p in s_pts_world
                if abs(_ang_diff(math.atan2(p.x - hips_world.x, -(p.y - hips_world.y)), az_c)) <= half_win
            ]
            if len(zs) < 4:
                zs = [p.z for p in s_pts_world]
            return float(np.percentile(zs, top_pct)), float(np.percentile(zs, bot_pct))

        top_pct = 96.0 if slug == "shino" else 90.0
        bot_pct = 1.0 if slug == "shino" else 3.0
        # CW azimuth order (pi -> -pi) guarantees outward winding in _rebuild_shared_grid!
        rail_azs = [math.pi - (k / skirt_n_cols) * 2.0 * math.pi for k in range(skirt_n_cols)]
        all_zt_med = float(np.median([_sector_zs(az_k, (2.0 * math.pi / skirt_n_cols) * 1.15, top_pct, bot_pct)[0] for az_k in rail_azs]))
        raw_zt = []
        raw_zb = []
        for az_k in rail_azs:
            zt, zb = _sector_zs(az_k, (2.0 * math.pi / skirt_n_cols) * 1.15, top_pct, bot_pct)
            if slug == "shino":
                zt = min(zt, 1.025)
            else:
                zt = min(zt, all_zt_med + 0.025)
            if zt - zb < 0.08:
                zt = zb + 0.10
            raw_zt.append(zt)
            raw_zb.append(zb)
        zt_sm = [0.25 * raw_zt[(i - 1) % skirt_n_cols] + 0.5 * raw_zt[i] + 0.25 * raw_zt[(i + 1) % skirt_n_cols] for i in range(skirt_n_cols)]
        zb_sm = [0.25 * raw_zb[(i - 1) % skirt_n_cols] + 0.5 * raw_zb[i] + 0.25 * raw_zb[(i + 1) % skirt_n_cols] for i in range(skirt_n_cols)]

        radii_grid = [[med_r] * skirt_n_rows for _ in range(skirt_n_cols)]
        z_grid = [[0.0] * skirt_n_rows for _ in range(skirt_n_cols)]
        for ci in range(skirt_n_cols):
            az_k = rail_azs[ci]
            dir_bl = Vector((math.sin(az_k), -math.cos(az_k), 0.0))
            for ri in range(skirt_n_rows):
                z = zt_sm[ci] * (1.0 - skirt_t_row[ri]) + zb_sm[ci] * skirt_t_row[ri]
                z_grid[ci][ri] = z
                best_r = None
                for dz_try in (0.0, 0.008, -0.008):
                    o_try = Vector((hips_world.x, hips_world.y, z + dz_try))
                    hit_loc, _hn, _hi, hit_d = skirt_bvh.ray_cast(o_try, dir_bl, 0.45)
                    if hit_loc is not None and 0.08 <= hit_d <= 0.36:
                        best_r = hit_d if best_r is None else max(best_r, hit_d)
                if best_r is None:
                    band_rs = [
                        math.hypot(p.x - hips_world.x, p.y - hips_world.y)
                        for p in s_pts_world
                        if abs(_ang_diff(math.atan2(p.x - hips_world.x, -(p.y - hips_world.y)), az_k)) <= (2.0 * math.pi / skirt_n_cols) * 1.25
                        and abs(p.z - z) <= 0.045
                    ]
                    best_r = float(np.percentile(band_rs, 75)) if band_rs else med_r
                radii_grid[ci][ri] = float(np.clip(best_r, 0.095, 0.34))

        for _ in range(2):
            nxt_r = [row[:] for row in radii_grid]
            for ri in range(skirt_n_rows):
                for ci in range(skirt_n_cols):
                    rp = radii_grid[(ci - 1) % skirt_n_cols][ri]
                    rc = radii_grid[ci][ri]
                    rn = radii_grid[(ci + 1) % skirt_n_cols][ri]
                    nxt_r[ci][ri] = max(rc * 0.92, 0.25 * rp + 0.5 * rc + 0.25 * rn)
            radii_grid = nxt_r

        skirt_rail_pts = []
        for ci in range(skirt_n_cols):
            az_k = rail_azs[ci]
            dir_bl = Vector((math.sin(az_k), -math.cos(az_k), 0.0))
            col_pts = []
            for ri in range(skirt_n_rows):
                p = Vector((hips_world.x, hips_world.y, z_grid[ci][ri])) + dir_bl * radii_grid[ci][ri]
                hit_loc, _hn, _hi, hit_d = skirt_bvh.find_nearest(p)
                if hit_loc is not None and hit_d is not None and hit_d > 0.010:
                    p = p.lerp(hit_loc, min(1.0, (hit_d - 0.004) / hit_d))
                col_pts.append(p)
            skirt_rail_pts.append(col_pts)

        # Ensure strictly outward quad winding
        p00, p10, p11 = skirt_rail_pts[0][0], skirt_rail_pts[1][0], skirt_rail_pts[1][1]
        out_chk = Vector(((p00.x + p10.x) * 0.5 - hips_world.x, (p00.y + p10.y) * 0.5 - hips_world.y, 0.0))
        if (p10 - p00).cross(p11 - p10).dot(out_chk) < 0.0:
            skirt_rail_pts.reverse()
            rail_azs.reverse()
            zt_sm.reverse()
            zb_sm.reverse()

        for ci in range(skirt_n_cols):
            nc = (ci + 1) % skirt_n_cols
            for ri in range(skirt_n_rows - 1):
                z_cur = (skirt_rail_pts[ci][ri].z + skirt_rail_pts[nc][ri].z) * 0.5
                z_nxt = (skirt_rail_pts[ci][ri + 1].z + skirt_rail_pts[nc][ri + 1].z) * 0.5
                if z_nxt >= z_cur - 0.010:
                    drop = (z_nxt - (z_cur - 0.012))
                    skirt_rail_pts[ci][ri + 1].z -= drop
                    skirt_rail_pts[nc][ri + 1].z -= drop

        for ci in range(skirt_n_cols):
            nc = (ci + 1) % skirt_n_cols
            b_pts = [(skirt_rail_pts[ci][ri] + skirt_rail_pts[nc][ri]) * 0.5 for ri in range(skirt_n_rows)]
            skirt_bone_pts.append(b_pts)
            skirt_cols_bones.append([f"EzSkirt_{ci:02d}_{ri:02d}" for ri in range(skirt_n_bones)])
            skirt_z_top_cols.append((zt_sm[ci] + zt_sm[nc]) * 0.5)
            skirt_z_bot_cols.append((zb_sm[ci] + zb_sm[nc]) * 0.5)

    # Shino-specific extra cloth parts: tophem (vest lower hem) & sleeve_l / sleeve_r (short shirt sleeves)
    extra_ring_parts: list[dict] = []
    if slug == "shino":
        body_obj = next((o for o in meshes if "body" in o.name.lower()), None)
        if body_obj is not None:
            bmw = body_obj.matrix_world
            tops_mat_idxs = {
                i for i, s in enumerate(body_obj.material_slots)
                if s.material and "tops" in s.material.name.lower()
            }
            tops_vset = set()
            tops_polys = []
            for p in body_obj.data.polygons:
                if p.material_index in tops_mat_idxs:
                    tops_polys.append(list(p.vertices))
                    tops_vset.update(p.vertices)
            t_adj: dict[int, set[int]] = {vi: set() for vi in tops_vset}
            for vs in tops_polys:
                for k in range(len(vs)):
                    a, b = vs[k], vs[(k + 1) % len(vs)]
                    t_adj[a].add(b)
                    t_adj[b].add(a)
            t_seen = set()
            t_islands: list[list[int]] = []
            for vi0 in tops_vset:
                if vi0 in t_seen:
                    continue
                comp = []
                q = [vi0]
                t_seen.add(vi0)
                while q:
                    u = q.pop()
                    comp.append(u)
                    for nb in t_adj[u]:
                        if nb not in t_seen:
                            t_seen.add(nb)
                            q.append(nb)
                t_islands.append(comp)
            t_islands.sort(key=len, reverse=True)

            def _build_closed_tube(
                part_id: str,
                sim_name: str,
                bone_prefix: str,
                anchor_canon: str,
                parent_bone: str,
                n_cols: int,
                n_bones: int,
                axis_origin: Vector,
                axis_dir: Vector,
                e_u: Vector,
                e_v: Vector,
                u_root_fn,
                u_tip_fn,
                bvh,
                sample_pts: list[Vector],
                r_bounds: tuple[float, float],
                skin_entries: list[tuple[object, int, Vector]],
                max_travel_m: float,
                default_params: dict,
                param_curves: dict,
                alpha_curve: dict,
            ) -> dict:
                n_rows = n_bones + 1
                t_row = [float(i) / float(n_bones) for i in range(n_rows)]
                thetas = [-math.pi + (k / n_cols) * 2.0 * math.pi for k in range(n_cols)]
                raw_ur = [float(u_root_fn(th)) for th in thetas]
                raw_ut = [float(u_tip_fn(th)) for th in thetas]
                ur_sm = [0.25 * raw_ur[(i - 1) % n_cols] + 0.5 * raw_ur[i] + 0.25 * raw_ur[(i + 1) % n_cols] for i in range(n_cols)]
                ut_sm = [0.25 * raw_ut[(i - 1) % n_cols] + 0.5 * raw_ut[i] + 0.25 * raw_ut[(i + 1) % n_cols] for i in range(n_cols)]
                r_min, r_max = r_bounds
                # Pre-project sample points onto (u, theta, r)
                samp_utr = []
                for p in sample_pts:
                    rel = p - axis_origin
                    u = rel.dot(axis_dir)
                    pu = rel.dot(e_u)
                    pv = rel.dot(e_v)
                    samp_utr.append((u, math.atan2(pv, pu), math.hypot(pu, pv)))

                r_grid = [[(r_min + r_max) * 0.5] * n_rows for _ in range(n_cols)]
                u_grid = [[0.0] * n_rows for _ in range(n_cols)]
                for ci in range(n_cols):
                    th = thetas[ci]
                    r_dir = (math.cos(th) * e_u + math.sin(th) * e_v).normalized()
                    for ri in range(n_rows):
                        u = ur_sm[ci] * (1.0 - t_row[ri]) + ut_sm[ci] * t_row[ri]
                        u_grid[ci][ri] = u
                        orig = axis_origin + axis_dir * u
                        best_r = None
                        for du_try in (0.0, 0.005, -0.005):
                            ot = orig + axis_dir * du_try
                            hit_loc, _hn, _hi, hit_d = bvh.ray_cast(ot, r_dir, r_max + 0.08)
                            if hit_loc is not None and r_min <= hit_d <= r_max:
                                best_r = hit_d if best_r is None else max(best_r, hit_d)
                        if best_r is None:
                            half_w = (2.0 * math.pi / n_cols) * 1.25
                            band = [
                                sr for su, sth, sr in samp_utr
                                if abs((sth - th + math.pi) % (2.0 * math.pi) - math.pi) <= half_w
                                and abs(su - u) <= 0.032 and r_min <= sr <= r_max
                            ]
                            if band:
                                best_r = float(np.percentile(band, 75))
                            else:
                                guess = orig + r_dir * ((r_min + r_max) * 0.45)
                                hit_loc, _hn, _hi, _hd = bvh.find_nearest(guess)
                                if hit_loc is not None:
                                    best_r = (hit_loc - orig).dot(r_dir)
                                else:
                                    best_r = (r_min + r_max) * 0.45
                        r_grid[ci][ri] = float(np.clip(best_r, r_min, r_max))

                # 1 light circular Laplacian smooth + final BVH snap if > 4mm
                nxt_r = [row[:] for row in r_grid]
                for ri in range(n_rows):
                    for ci in range(n_cols):
                        rp = r_grid[(ci - 1) % n_cols][ri]
                        rc = r_grid[ci][ri]
                        rn = r_grid[(ci + 1) % n_cols][ri]
                        nxt_r[ci][ri] = 0.25 * rp + 0.5 * rc + 0.25 * rn
                r_grid = nxt_r

                rail_pts: list[list[Vector]] = []
                for ci in range(n_cols):
                    th = thetas[ci]
                    r_dir = (math.cos(th) * e_u + math.sin(th) * e_v).normalized()
                    col_p = []
                    for ri in range(n_rows):
                        orig_u = axis_origin + axis_dir * u_grid[ci][ri]
                        p = orig_u + r_dir * r_grid[ci][ri]
                        hit_loc, _hn, _hi, hit_d = bvh.find_nearest(p)
                        if hit_loc is not None and hit_d is not None and hit_d > 0.004:
                            r_hit = (hit_loc - orig_u).dot(r_dir)
                            p = orig_u + r_dir * float(np.clip(r_hit, r_min, r_max))
                        col_p.append(p)
                    rail_pts.append(col_p)

                # Verify strictly outward quad winding ((p10 - p00) x (p11 - p10) . outward > 0)
                p00, p10, p11 = rail_pts[0][0], rail_pts[1][0], rail_pts[1][1]
                mid_p = (p00 + p10) * 0.5
                rel_m = mid_p - axis_origin
                out_m = rel_m - axis_dir * rel_m.dot(axis_dir)
                if (p10 - p00).cross(p11 - p10).dot(out_m) < 0.0:
                    rail_pts.reverse()
                    thetas.reverse()
                    ur_sm.reverse()
                    ut_sm.reverse()

                col_bones = [[f"{bone_prefix}{ci:02d}_{ri:02d}" for ri in range(n_bones)] for ci in range(n_cols)]
                col_bpts = [
                    [(rail_pts[ci][ri] + rail_pts[(ci + 1) % n_cols][ri]) * 0.5 for ri in range(n_rows)]
                    for ci in range(n_cols)
                ]
                return {
                    "part_id": part_id,
                    "sim_name": sim_name,
                    "bone_prefix": bone_prefix,
                    "anchor_canon": anchor_canon,
                    "parent_bone": parent_bone,
                    "n_cols": n_cols,
                    "n_bones": n_bones,
                    "n_rows": n_rows,
                    "t_row": t_row,
                    "axis_origin": axis_origin,
                    "axis_dir": axis_dir,
                    "e_u": e_u,
                    "e_v": e_v,
                    "thetas": thetas,
                    "ur_sm": ur_sm,
                    "ut_sm": ut_sm,
                    "rail_pts": rail_pts,
                    "bone_pts": col_bpts,
                    "cols_bones": col_bones,
                    "skin_entries": skin_entries,
                    "max_travel_m": max_travel_m,
                    "default_params": default_params,
                    "param_curves": param_curves,
                    "alpha_curve": alpha_curve,
                }

            # 2C: Shino tophem (vest lower hem, excluding inner collapsed underside cap apex r < 0.05m & z < 1.02m)
            if t_islands:
                top_main = t_islands[0]
                top_main_set = set(top_main)
                apex_exclude = {
                    vi for vi in top_main
                    if (bmw @ body_obj.data.vertices[vi].co).z < 1.02
                    and math.hypot((bmw @ body_obj.data.vertices[vi].co).x - hips_world.x, (bmw @ body_obj.data.vertices[vi].co).y - hips_world.y) < 0.05
                }
                th_verts = [bmw @ v.co for v in body_obj.data.vertices]
                th_polys = [
                    tuple(p.vertices) for p in body_obj.data.polygons
                    if p.material_index in tops_mat_idxs
                    and all(vi in top_main_set and vi not in apex_exclude and th_verts[vi].z <= 1.12 for vi in p.vertices)
                ]
                th_bvh = BVHTree.FromPolygons(th_verts, th_polys) if th_polys else None
                th_outer_pts = [th_verts[vi] for vi in top_main if vi not in apex_exclude and th_verts[vi].z <= 1.12]
                th_axis_origin = Vector((hips_world.x, hips_world.y, 1.072))
                th_axis_dir = Vector((0.0, 0.0, -1.0))  # u increases downward (u=0 at z=1.072, u=0.15 at z=0.922)
                th_eu = Vector((0.0, -1.0, 0.0))
                th_ev = th_axis_dir.cross(th_eu).normalized()
                if th_bvh is not None and th_outer_pts:
                    def _th_ut(th: float) -> float:
                        us = []
                        for p in th_outer_pts:
                            rel = p - th_axis_origin
                            pth = math.atan2(rel.dot(th_ev), rel.dot(th_eu))
                            if abs((pth - th + math.pi) % (2.0 * math.pi) - math.pi) <= (2.0 * math.pi / 16.0) * 1.15:
                                us.append(rel.dot(th_axis_dir))
                        return float(np.percentile(us, 98)) if len(us) >= 3 else 0.145

                    th_skin = [(body_obj, vi, th_verts[vi]) for vi in top_main if vi not in apex_exclude and th_verts[vi].z <= 1.077]
                    extra_ring_parts.append(_build_closed_tube(
                        "tophem", "SimMesh_TopHem", "EzTopHem_", "Spine", "J_Bip_C_Spine",
                        16, 4, th_axis_origin, th_axis_dir, th_eu, th_ev,
                        lambda _th: 0.0, _th_ut, th_bvh, th_outer_pts, (0.075, 0.21),
                        th_skin, 0.10,
                        {
                            "stiffness": 0.94, "lateral_stiffness": 0.90, "shear_stiffness": 0.85,
                            "stretch_stiffness": 0.96, "allowed_stretch": 0.04,
                            "bend_stiffness": 0.45, "bend_max_angle_deg": 65.0,
                            "use_min_normal_dist": True, "min_normal_dist": -0.004,
                            "reference_pose_scale": 1.15, "reference_pose_stiffness": 0.36,
                            "damping": 0.036, "particle_friction": 0.30, "particle_radius": 0.6,
                            "world_damp_loc": 0.25, "world_damp_rot": 0.20,
                            "wind_scale": 1.15, "iterations": 4, "substeps": 2, "limit_angle": 75.0,
                        },
                        {
                            "reference_pose_stiffness": {"y_min": 0.0, "y_max": 1.0, "points": [{"x": 0.0, "y": 1.0}, {"x": 0.22, "y": 0.0}, {"x": 1.0, "y": 0.05}]},
                            "reference_pose_scale": {"y_min": 0.20, "y_max": 1.18, "points": [{"x": 0.0, "y": 0.0}, {"x": 0.22, "y": 1.0}, {"x": 1.0, "y": 0.96}]},
                            "bend_stiffness": {"y_min": 0.42, "y_max": 1.0, "points": [{"x": 0.0, "y": 1.0}, {"x": 0.45, "y": 0.52}, {"x": 1.0, "y": 0.52}]},
                        },
                        {"points": [{"x": 0.0, "y": 1.0}, {"x": 0.20, "y": 0.0}, {"x": 1.0, "y": 0.0}]},
                    ))
                    print(f"TOPHEM shino: excluded_apex={len(apex_exclude)} skin_verts={len(th_skin)}")

            # 2D: Shino sleeve_l & sleeve_r (short shirt sleeves: outer + inner lining + cuff rim)
            sleeve_defs = [
                ("sleeve_l", "SimMesh_SleeveL", "EzSleeveL_", "L_UpperArm", "J_Bip_L_UpperArm", "J_Bip_L_LowerArm", +1.0),
                ("sleeve_r", "SimMesh_SleeveR", "EzSleeveR_", "R_UpperArm", "J_Bip_R_UpperArm", "J_Bip_R_LowerArm", -1.0),
            ]
            for pid_s, s_name, b_pref, anch_c, b_up, b_lo, x_sign in sleeve_defs:
                s_isls = []
                for comp in t_islands:
                    pts_c = [bmw @ body_obj.data.vertices[vi].co for vi in comp]
                    mean_x = sum(p.x for p in pts_c) / len(pts_c)
                    min_z = min(p.z for p in pts_c)
                    if x_sign > 0 and mean_x > 0.125 and max(p.x for p in pts_c) > 0.20 and min_z > 1.18:
                        s_isls.append(comp)
                    elif x_sign < 0 and mean_x < -0.125 and min(p.x for p in pts_c) < -0.20 and min_z > 1.18:
                        s_isls.append(comp)
                if not s_isls:
                    continue
                s_isls.sort(key=len, reverse=True)
                outer_set = set(s_isls[0])
                all_sl_vset = set().union(*s_isls)
                p0 = (arm.matrix_world @ arm.data.bones[b_up].head_local).copy()
                p1 = (arm.matrix_world @ arm.data.bones[b_lo].head_local).copy()
                a_dir = (p1 - p0).normalized()
                e_u = Vector((0.0, -1.0, 0.0))
                e_u = (e_u - a_dir * e_u.dot(a_dir)).normalized()
                e_v = a_dir.cross(e_u).normalized()
                sl_verts = [bmw @ v.co for v in body_obj.data.vertices]
                sl_polys = [
                    tuple(p.vertices) for p in body_obj.data.polygons
                    if p.material_index in tops_mat_idxs and all(vi in outer_set for vi in p.vertices)
                ]
                sl_bvh = BVHTree.FromPolygons(sl_verts, sl_polys) if sl_polys else None
                sl_outer_pts = [sl_verts[vi] for vi in outer_set]
                if sl_bvh is None or not sl_outer_pts:
                    continue

                def _sl_ut(th: float, _p0=p0, _ad=a_dir, _eu=e_u, _ev=e_v, _pts=sl_outer_pts) -> float:
                    us = []
                    for p in _pts:
                        rel = p - _p0
                        pth = math.atan2(rel.dot(_ev), rel.dot(_eu))
                        if abs((pth - th + math.pi) % (2.0 * math.pi) - math.pi) <= (2.0 * math.pi / 12.0) * 1.25:
                            us.append(rel.dot(_ad))
                    return float(np.percentile(us, 97)) if len(us) >= 3 else 0.148

                sl_skin = [
                    (body_obj, vi, sl_verts[vi])
                    for vi in all_sl_vset
                    if (sl_verts[vi] - p0).dot(a_dir) >= 0.042
                ]
                extra_ring_parts.append(_build_closed_tube(
                    pid_s, s_name, b_pref, anch_c, b_up,
                    12, 4, p0, a_dir, e_u, e_v,
                    lambda _th: 0.048, _sl_ut, sl_bvh, sl_outer_pts, (0.032, 0.068),
                    sl_skin, 0.09,
                    {
                        "stiffness": 0.94, "lateral_stiffness": 0.90, "shear_stiffness": 0.85,
                        "stretch_stiffness": 0.96, "allowed_stretch": 0.04,
                        "bend_stiffness": 0.42, "bend_max_angle_deg": 75.0,
                        "use_min_normal_dist": True, "min_normal_dist": -0.004,
                        "reference_pose_scale": 1.15, "reference_pose_stiffness": 0.34,
                        "damping": 0.034, "particle_friction": 0.30, "particle_radius": 0.5,
                        "world_damp_loc": 0.25, "world_damp_rot": 0.20,
                        "wind_scale": 1.25, "iterations": 4, "substeps": 2, "limit_angle": 75.0,
                    },
                    {
                        "reference_pose_stiffness": {"y_min": 0.0, "y_max": 1.0, "points": [{"x": 0.0, "y": 1.0}, {"x": 0.22, "y": 0.0}, {"x": 1.0, "y": 0.05}]},
                        "reference_pose_scale": {"y_min": 0.20, "y_max": 1.18, "points": [{"x": 0.0, "y": 0.0}, {"x": 0.22, "y": 1.0}, {"x": 1.0, "y": 0.96}]},
                        "bend_stiffness": {"y_min": 0.40, "y_max": 1.0, "points": [{"x": 0.0, "y": 1.0}, {"x": 0.45, "y": 0.50}, {"x": 1.0, "y": 0.50}]},
                    },
                    {"points": [{"x": 0.0, "y": 1.0}, {"x": 0.20, "y": 0.0}, {"x": 1.0, "y": 0.0}]},
                ))
                print(f"SLEEVE {pid_s}: islands={len(s_isls)} outerV={len(outer_set)} skin_verts={len(sl_skin)}")

    # Rebuild Armature bones cleanly in EDIT mode (only hair/skirt chains; body/bust/sleeve untouched!)
    old_remove_names = set(old_hair_names) | set(old_skirt_names)
    for rec in hair_recs:
        old_remove_names.update(rec["end_names"])
    for rec in skirt_raw:
        old_remove_names.update(rec["end_names"])

    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    ebones = arm.data.edit_bones
    for bname in list(old_remove_names):
        eb = ebones.get(bname)
        if eb is not None:
            ebones.remove(eb)
    # Remove any orphaned _end bones whose parent was deleted
    for eb in list(ebones):
        if eb.name.endswith("_end") and ("hairjoint" in eb.name.lower() or "skirt" in eb.name.lower()):
            ebones.remove(eb)

    arm_inv = arm.matrix_world.inverted()
    arm_inv_rot = arm_inv.to_3x3()
    for ci, rec in enumerate(hair_recs):
        pts = rec["pts"]
        z_segs = rec["z_segs"]
        parent_eb = ebones.get(rec["parent_name"]) or ebones.get("J_Bip_C_Head")
        prev_eb = parent_eb
        for ri, bn in enumerate(rec["bones"]):
            eb = ebones.new(bn)
            eb.head = arm_inv @ pts[ri]
            eb.tail = arm_inv @ pts[ri + 1]
            eb.align_roll((arm_inv_rot @ z_segs[ri]).normalized())
            eb.parent = prev_eb
            eb.use_connect = ri > 0
            eb.use_deform = True
            prev_eb = eb

    for ci in range(len(skirt_cols_bones)):
        b_pts = skirt_bone_pts[ci]
        nc = (ci + 1) % skirt_n_cols
        prev_eb = ebones.get("J_Bip_C_Hips")
        for ri, bn in enumerate(skirt_cols_bones[ci]):
            eb = ebones.new(bn)
            eb.head = arm_inv @ b_pts[ri]
            eb.tail = arm_inv @ b_pts[ri + 1]
            x_col = skirt_rail_pts[nc][ri] - skirt_rail_pts[ci][ri]
            t_col = b_pts[ri + 1] - b_pts[ri]
            z_col = x_col.cross(t_col)
            if z_col.length > 1e-6:
                z_col.normalize()
                out_xy = Vector((b_pts[ri].x - hips_world.x, b_pts[ri].y - hips_world.y, 0.0))
                if out_xy.length > 1e-5 and z_col.dot(out_xy) < 0.0:
                    z_col = -z_col
                eb.align_roll((arm_inv_rot @ z_col).normalized())
            eb.parent = prev_eb
            eb.use_connect = ri > 0
            eb.use_deform = True
            prev_eb = eb

    for ep in extra_ring_parts:
        ep_nc = ep["n_cols"]
        ep_org = ep["axis_origin"]
        ep_ad = ep["axis_dir"]
        for ci in range(ep_nc):
            nc = (ci + 1) % ep_nc
            b_pts = ep["bone_pts"][ci]
            prev_eb = ebones.get(ep["parent_bone"])
            for ri, bn in enumerate(ep["cols_bones"][ci]):
                eb = ebones.new(bn)
                eb.head = arm_inv @ b_pts[ri]
                eb.tail = arm_inv @ b_pts[ri + 1]
                x_col = ep["rail_pts"][nc][ri] - ep["rail_pts"][ci][ri]
                t_col = b_pts[ri + 1] - b_pts[ri]
                z_col = x_col.cross(t_col)
                if z_col.length > 1e-6:
                    z_col.normalize()
                    rel_b = b_pts[ri] - ep_org
                    out_r = rel_b - ep_ad * rel_b.dot(ep_ad)
                    if out_r.length > 1e-5 and z_col.dot(out_r) < 0.0:
                        z_col = -z_col
                    eb.align_roll((arm_inv_rot @ z_col).normalized())
                eb.parent = prev_eb
                eb.use_connect = ri > 0
                eb.use_deform = True
                prev_eb = eb

    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()

    # Audit every skirt bone chain: parent continuity, zero gaps, strictly downward direction
    if skirt_cols_bones:
        max_dz = -1e9
        bad_dir = 0
        bad_par = 0
        for ci, col_bns in enumerate(skirt_cols_bones):
            prev_tail = None
            for ri, bn in enumerate(col_bns):
                b = arm.data.bones[bn]
                exp_par = "J_Bip_C_Hips" if ri == 0 else col_bns[ri - 1]
                if b.parent is None or b.parent.name != exp_par:
                    bad_par += 1
                hw = arm.matrix_world @ b.head_local
                tw = arm.matrix_world @ b.tail_local
                if prev_tail is not None and (hw - prev_tail).length >= 0.0005:
                    raise RuntimeError(f"Skirt bone gap on {slug} {bn}: {(hw - prev_tail).length*1000:.3f}mm")
                dz = tw.z - hw.z
                max_dz = max(max_dz, dz)
                local_y_z = (arm.matrix_world.to_3x3() @ b.matrix_local.to_3x3().col[1]).normalized().z
                if dz >= -0.008 or local_y_z >= -0.5:
                    bad_dir += 1
                prev_tail = tw
        assert bad_par == 0 and bad_dir == 0, f"Skirt chain check failed on {slug}: bad_par={bad_par} bad_dir={bad_dir} max_dz={max_dz*1000:.1f}mm"
        print(f"SKIRT_CHAINS {slug}: cols={len(skirt_cols_bones)} bones={sum(len(c) for c in skirt_cols_bones)} max_dz_mm={max_dz*1000:.1f} bad_dir={bad_dir} bad_par={bad_par}")

    # Re-skin hair, skirt, and Shino extra ring parts cleanly
    all_new_hair_bones = [bn for rec in hair_recs for bn in rec["bones"]]
    all_new_skirt_bones = [bn for col in skirt_cols_bones for bn in col]

    def _project_chain_u(pt: Vector, pts: list[Vector]) -> float:
        best_d2 = 1e9
        best_u = 0.0
        for s in range(len(pts) - 1):
            a, b = pts[s], pts[s + 1]
            ab = b - a
            l2 = ab.length_squared
            t = 0.0 if l2 < 1e-10 else max(0.0, min(1.0, (pt - a).dot(ab) / l2))
            q = a + ab * t
            d2 = (pt - q).length_squared
            if d2 < best_d2:
                best_d2 = d2
                best_u = float(s) + t
        return best_u

    def _eval_tube_weights(ep: dict, wv: Vector) -> tuple[float, dict[str, float]]:
        rel = wv - ep["axis_origin"]
        u = rel.dot(ep["axis_dir"])
        ang = math.atan2(rel.dot(ep["e_v"]), rel.dot(ep["e_u"]))
        nc = ep["n_cols"]
        nb = ep["n_bones"]
        t_row = ep["t_row"]
        thetas = ep["thetas"]
        # Map ang smoothly into column index respecting thetas direction (ascending vs reversed)
        d0 = (thetas[1] - thetas[0] + math.pi) % (2.0 * math.pi) - math.pi
        if d0 >= 0.0:
            col_f = ((ang - thetas[0]) % (2.0 * math.pi)) / (2.0 * math.pi) * nc - 0.5
        else:
            col_f = ((thetas[0] - ang) % (2.0 * math.pi)) / (2.0 * math.pi) * nc - 0.5
        c0 = int(math.floor(col_f)) % nc
        c1 = (c0 + 1) % nc
        fc = col_f - math.floor(col_f)
        ur = ep["ur_sm"][c0] * (1.0 - fc) + ep["ur_sm"][c1] * fc
        ut = ep["ut_sm"][c0] * (1.0 - fc) + ep["ut_sm"][c1] * fc
        tu = max(0.0, min(1.0, (u - ur) / max(1e-4, ut - ur)))
        w_sim = float(_smoothstep(0.0, 0.22, tu))
        if w_sim <= 0.005:
            return 0.0, {}
        mids = [(t_row[i] + t_row[i + 1]) * 0.5 for i in range(nb)]
        if tu <= mids[0]:
            r0, r1, fr = 0, 0, 0.0
        elif tu >= mids[-1]:
            r0, r1, fr = nb - 1, nb - 1, 0.0
        else:
            r0 = 0
            while r0 + 1 < len(mids) and mids[r0 + 1] < tu:
                r0 += 1
            r1 = r0 + 1
            fr = (tu - mids[r0]) / max(1e-5, mids[r1] - mids[r0])
        out: dict[str, float] = {}
        for ci_k, wc in ((c0, 1.0 - fc), (c1, fc)):
            for ri_k, wr in ((r0, 1.0 - fr), (r1, fr)):
                if wc * wr > 1e-4:
                    bn = ep["cols_bones"][ci_k][ri_k]
                    out[bn] = out.get(bn, 0.0) + w_sim * wc * wr
        return w_sim, out

    for obj in meshes:
        old_vg_names = {vg.index: vg.name for vg in obj.vertex_groups}
        add_weights: dict[int, dict[str, float]] = {}
        hair_override_verts: dict[int, float] = {}
        skirt_override_verts: dict[int, float] = {}
        tube_override_verts: dict[int, float] = {}

        for rec in hair_recs:
            pts = rec["pts"]
            bns = rec["bones"]
            nb = len(bns)
            root_dir = (pts[1] - pts[0]).normalized() if len(pts) >= 2 and (pts[1] - pts[0]).length > 1e-6 else Vector((0.0, 0.0, -1.0))
            orig_w_map = rec["orig_w_map"]
            uniq_v: dict[int, tuple[Vector, float]] = {}
            for ow_obj, vi, wv in rec["island_verts"]:
                if ow_obj is obj:
                    uniq_v[vi] = (wv, orig_w_map.get((obj, vi), 0.0))
            for ow_obj, vi, wt, wv in rec["owned"]:
                if ow_obj is obj and vi not in uniq_v:
                    uniq_v[vi] = (wv, wt)

            for vi, (wv, orig_w) in uniq_v.items():
                if (wv - pts[0]).dot(root_dir) <= 0.0 and orig_w <= 0.01:
                    if slug == "shino" and obj is shino_hair_obj and vi in shino_root_t_by_vert and shino_root_t_by_vert[vi] <= 0.20:
                        hair_override_verts[vi] = 0.0
                        add_weights.setdefault(vi, {})
                    continue
                u = _project_chain_u(wv, pts)
                t_mob = float(_smoothstep(0.0, 0.75, u))
                w_hair = max(orig_w, t_mob) if orig_w > 0.01 else t_mob
                if slug == "shino" and obj is shino_hair_obj and vi in shino_root_t_by_vert:
                    rt = shino_root_t_by_vert[vi]
                    w_hair *= float(_smoothstep(0.08, 0.20, rt))
                    if w_hair <= 0.01:
                        hair_override_verts[vi] = 0.0
                        add_weights.setdefault(vi, {})
                        continue
                if w_hair <= 0.01:
                    continue
                w_hair = min(1.0, w_hair)
                hair_override_verts[vi] = min(1.0, hair_override_verts.get(vi, 0.0) + w_hair)
                s_idx = min(nb - 1, max(0, int(math.floor(u))))
                frac = u - s_idx
                dst = add_weights.setdefault(vi, {})
                if frac < 0.5 and s_idx > 0:
                    w_prev = 0.5 * (0.5 - frac) / 0.5
                    dst[bns[s_idx - 1]] = dst.get(bns[s_idx - 1], 0.0) + w_hair * w_prev
                    dst[bns[s_idx]] = dst.get(bns[s_idx], 0.0) + w_hair * (1.0 - w_prev)
                elif frac > 0.5 and s_idx + 1 < nb:
                    w_next = 0.5 * (frac - 0.5) / 0.5
                    dst[bns[s_idx]] = dst.get(bns[s_idx], 0.0) + w_hair * (1.0 - w_next)
                    dst[bns[s_idx + 1]] = dst.get(bns[s_idx + 1], 0.0) + w_hair * w_next
                else:
                    dst[bns[s_idx]] = dst.get(bns[s_idx], 0.0) + w_hair

        if skirt_cols_bones:
            for ow_obj, vi, wt, wv in skirt_owned:
                if ow_obj is not obj:
                    continue
                az = math.atan2(wv.x - hips_world.x, -(wv.y - hips_world.y))
                # CW azimuth order: col 0 center is at pi - 0.5 * step
                col_f = ((math.pi - az) % (2.0 * math.pi)) / (2.0 * math.pi) * skirt_n_cols - 0.5
                c0 = int(math.floor(col_f)) % skirt_n_cols
                c1 = (c0 + 1) % skirt_n_cols
                fc = col_f - math.floor(col_f)
                zt = skirt_z_top_cols[c0] * (1.0 - fc) + skirt_z_top_cols[c1] * fc
                zb = skirt_z_bot_cols[c0] * (1.0 - fc) + skirt_z_bot_cols[c1] * fc
                if slug == "shino" and wv.z > zt + 0.005:
                    continue
                tz = max(0.0, min(1.0, (zt - wv.z) / max(1e-4, zt - zb)))
                w_eff = float(_smoothstep(0.0, 0.16, tz)) if slug == "shino" else wt
                if slug == "shino" and w_eff <= 0.005:
                    continue
                mids = [(skirt_t_row[i] + skirt_t_row[i + 1]) * 0.5 for i in range(skirt_n_bones)]
                if tz <= mids[0]:
                    r0, r1, fr = 0, 0, 0.0
                elif tz >= mids[-1]:
                    r0, r1, fr = skirt_n_bones - 1, skirt_n_bones - 1, 0.0
                else:
                    r0 = 0
                    while r0 + 1 < len(mids) and mids[r0 + 1] < tz:
                        r0 += 1
                    r1 = r0 + 1
                    fr = (tz - mids[r0]) / max(1e-5, mids[r1] - mids[r0])
                dst = add_weights.setdefault(vi, {})
                for ci_k, wc in ((c0, 1.0 - fc), (c1, fc)):
                    for ri_k, wr in ((r0, 1.0 - fr), (r1, fr)):
                        if wc * wr > 1e-4:
                            bn = skirt_cols_bones[ci_k][ri_k]
                            dst[bn] = dst.get(bn, 0.0) + w_eff * wc * wr
                if slug == "shino":
                    skirt_override_verts[vi] = w_eff

        for ep in extra_ring_parts:
            for ow_obj, vi, wv in ep["skin_entries"]:
                if ow_obj is not obj:
                    continue
                w_sim, tw = _eval_tube_weights(ep, wv)
                if w_sim <= 0.005 or not tw:
                    continue
                dst = add_weights.setdefault(vi, {})
                for bn, w in tw.items():
                    dst[bn] = dst.get(bn, 0.0) + w
                tube_override_verts[vi] = min(1.0, tube_override_verts.get(vi, 0.0) + w_sim)

        # Collect existing preserved weights for touched vertices before deleting old groups
        preserved_by_v: dict[int, dict[str, float]] = {}
        for vi in add_weights:
            pw: dict[str, float] = {}
            for g in obj.data.vertices[vi].groups:
                gn = old_vg_names.get(g.group)
                if gn and gn not in old_remove_names and g.weight > 1e-4:
                    pw[gn] = g.weight
            preserved_by_v[vi] = pw

        for vg in list(obj.vertex_groups):
            if vg.name in old_remove_names:
                obj.vertex_groups.remove(vg)

        if not add_weights:
            continue
        vg_map = {vg.name: vg for vg in obj.vertex_groups}
        needed_names = {bn for d in add_weights.values() for bn in d}
        if hair_override_verts:
            needed_names.add("J_Bip_C_Head")
        for bn in sorted(needed_names):
            if bn not in vg_map:
                vg_map[bn] = obj.vertex_groups.new(name=bn)
        for vi, dst in add_weights.items():
            pw = dict(preserved_by_v.get(vi, {}))
            if vi in hair_override_verts:
                w_tot = min(1.0, sum(dst.values()))
                rem = max(0.0, 1.0 - w_tot)
                p_sum = sum(pw.values())
                merged = {}
                if rem > 1e-4:
                    if p_sum > 1e-4:
                        for bn, w in pw.items():
                            merged[bn] = w * (rem / p_sum)
                    else:
                        merged["J_Bip_C_Head"] = rem
                for bn, w in dst.items():
                    merged[bn] = merged.get(bn, 0.0) + w
            elif vi in skirt_override_verts:
                w_sk = skirt_override_verts[vi]
                if w_sk > 0.5:
                    pw = {bn: w for bn, w in pw.items() if bn not in ("J_Bip_L_UpperLeg", "J_Bip_R_UpperLeg")}
                rem = max(0.0, 1.0 - w_sk)
                p_sum = sum(pw.values())
                merged = {}
                if rem > 1e-4 and p_sum > 1e-4:
                    for bn, w in pw.items():
                        merged[bn] = w * (rem / p_sum)
                for bn, w in dst.items():
                    merged[bn] = merged.get(bn, 0.0) + w
            elif vi in tube_override_verts:
                w_tb = tube_override_verts[vi]
                rem = max(0.0, 1.0 - w_tb)
                p_sum = sum(pw.values())
                merged = {}
                if rem > 1e-4 and p_sum > 1e-4:
                    for bn, w in pw.items():
                        merged[bn] = w * (rem / p_sum)
                for bn, w in dst.items():
                    merged[bn] = merged.get(bn, 0.0) + w
            else:
                merged = pw
                for bn, w in dst.items():
                    merged[bn] = merged.get(bn, 0.0) + w
            top4 = sorted(merged.items(), key=lambda kv: kv[1], reverse=True)[:4]
            s4 = sum(w for _, w in top4)
            if s4 > 1e-6:
                for bn, w in top4:
                    if bn in vg_map:
                        vg_map[bn].add([vi], w / s4, "REPLACE")

    # Zero-unskinned-bone guard: ensure every EzHair_* / EzSkirt_* / extra ring bone deforms >= 1 vertex
    def _weighted_bone_counts(target_names: list[str]) -> dict[str, int]:
        cnt = {bn: 0 for bn in target_names}
        tset = set(target_names)
        for obj in meshes:
            gmap = {vg.index: vg.name for vg in obj.vertex_groups if vg.name in tset}
            if not gmap:
                continue
            for v in obj.data.vertices:
                for g in v.groups:
                    gn = gmap.get(g.group)
                    if gn and g.weight > 0.005:
                        cnt[gn] += 1
        return cnt

    hair_cnt = _weighted_bone_counts(all_new_hair_bones)
    for rec in hair_recs:
        pool = [(o, vi, 1.0, wv) for o, vi, wv in rec["island_verts"]] or rec["owned"]
        if not pool:
            continue
        for ri, bn in enumerate(rec["bones"]):
            if hair_cnt[bn] > 0:
                continue
            mid = (rec["pts"][ri] + rec["pts"][ri + 1]) * 0.5
            nearest = sorted(pool, key=lambda x: (x[3] - mid).length_squared)[:2]
            for ow_obj, vi, _wt, _wv in nearest:
                vg = ow_obj.vertex_groups.get(bn) or ow_obj.vertex_groups.new(name=bn)
                vg.add([vi], 0.15, "ADD")
                hair_cnt[bn] += 1

    skirt_cnt = _weighted_bone_counts(all_new_skirt_bones)
    if skirt_cols_bones and skirt_owned:
        for ci in range(skirt_n_cols):
            for ri, bn in enumerate(skirt_cols_bones[ci]):
                if skirt_cnt[bn] > 0:
                    continue
                mid = (skirt_bone_pts[ci][ri] + skirt_bone_pts[ci][ri + 1]) * 0.5
                nearest = sorted(skirt_owned, key=lambda x: (x[3] - mid).length_squared)[:2]
                for ow_obj, vi, _wt, _wv in nearest:
                    vg = ow_obj.vertex_groups.get(bn) or ow_obj.vertex_groups.new(name=bn)
                    vg.add([vi], 0.15, "ADD")
                    skirt_cnt[bn] += 1

    extra_cnt_all: dict[str, int] = {}
    for ep in extra_ring_parts:
        eb_names = [bn for col in ep["cols_bones"] for bn in col]
        ec = _weighted_bone_counts(eb_names)
        pool = ep["skin_entries"]
        if pool:
            for ci in range(ep["n_cols"]):
                for ri, bn in enumerate(ep["cols_bones"][ci]):
                    if ec[bn] > 0:
                        continue
                    mid = (ep["bone_pts"][ci][ri] + ep["bone_pts"][ci][ri + 1]) * 0.5
                    nearest = sorted(pool, key=lambda x: (x[2] - mid).length_squared)[:2]
                    for ow_obj, vi, _wv in nearest:
                        vg = ow_obj.vertex_groups.get(bn) or ow_obj.vertex_groups.new(name=bn)
                        vg.add([vi], 0.15, "ADD")
                        ec[bn] += 1
        extra_cnt_all.update(ec)

    unskinned = [bn for bn, c in {**hair_cnt, **skirt_cnt, **extra_cnt_all}.items() if c == 0]
    if unskinned:
        print(f"WARN {slug}: unskinned bones ({len(unskinned)}): {unskinned[:8]}")

    # Build vertex-color helper (COLOR_0 RGBA float on POINT domain -> glTF exports exact alpha!)
    def set_vertex_alpha(mesh_obj, alphas: list[float]) -> None:
        ca = mesh_obj.data.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="POINT")
        for i, a in enumerate(alphas):
            a_c = max(0.0, min(1.0, float(a)))
            ca.data[i].color = (a_c, a_c, a_c, a_c)

    # 1) Create SimMesh_Hair (per-row surface-clamped tapered 2-rail ribbon strips; midpoint == bone.head)
    hair_verts: list[Vector] = []
    hair_faces: list[tuple[int, int, int, int]] = []
    hair_alphas: list[float] = []
    hair_meta = []
    for ci, rec in enumerate(hair_recs):
        pts = rec["pts"]
        row_sides = rec["row_sides"]
        row_hws = rec["row_half_widths"]
        n_rows = len(pts)
        row_ids = []
        for ri, p in enumerate(pts):
            t_r = float(ri) / float(max(1, n_rows - 1))
            hw = row_hws[ri]
            s_vec = row_sides[ri]
            vl = len(hair_verts)
            vr = vl + 1
            hair_verts.append(p - s_vec * hw)
            hair_verts.append(p + s_vec * hw)
            hair_alphas.extend([0.0 if ri == 0 else t_r, 0.0 if ri == 0 else t_r])
            row_ids.append([vl, vr])
            if ri > 0:
                p0, p1 = row_ids[ri - 1]
                hair_faces.append((p0, p1, vr, vl))
        hair_meta.append({"label": f"hair_{ci:02d}", "bones": rec["bones"], "rows": n_rows})

    hair_mesh_data = bpy.data.meshes.new("SimMesh_Hair")
    hair_mesh_data.from_pydata([tuple(v) for v in hair_verts], [], hair_faces)
    hair_mesh_data.update()
    hair_obj = bpy.data.objects.new("SimMesh_Hair", hair_mesh_data)
    bpy.context.scene.collection.objects.link(hair_obj)
    hair_obj.parent = arm
    set_vertex_alpha(hair_obj, hair_alphas)

    # 2) Create SimMesh_Skirt (closed-loop 16x5 surface-fitted shared grid!)
    skirt_part_spec = None
    if skirt_rail_pts:
        grid_verts_bl: list[Vector] = []
        grid_alphas: list[float] = []
        rail_vid = [[0] * skirt_n_rows for _ in range(skirt_n_cols)]
        for ci in range(skirt_n_cols):
            for ri in range(skirt_n_rows):
                rail_vid[ci][ri] = len(grid_verts_bl)
                grid_verts_bl.append(skirt_rail_pts[ci][ri])
                grid_alphas.append(0.0 if ri == 0 else skirt_t_row[ri])
        skirt_faces = []
        grid_rows = []
        for ci in range(skirt_n_cols):
            next_c = (ci + 1) % skirt_n_cols
            col_rows = []
            for ri in range(skirt_n_rows):
                lx = rail_vid[ci][ri]
                ry = rail_vid[next_c][ri]
                col_rows.append([lx, ry])
                if ri > 0:
                    px, py = col_rows[ri - 1]
                    skirt_faces.append((px, py, ry, lx))
            grid_rows.append(col_rows)

        skirt_mesh_data = bpy.data.meshes.new("SimMesh_Skirt")
        skirt_mesh_data.from_pydata([tuple(v) for v in grid_verts_bl], [], skirt_faces)
        skirt_mesh_data.update()
        skirt_obj = bpy.data.objects.new("SimMesh_Skirt", skirt_mesh_data)
        bpy.context.scene.collection.objects.link(skirt_obj)
        skirt_obj.parent = arm
        set_vertex_alpha(skirt_obj, grid_alphas)

        skirt_part_spec = {
            "simMeshNode": "SimMesh_Skirt",
            "anchorBone": "Hips",
            "bonePrefix": "EzSkirt_",
            "closedLoop": True,
            "panelStarts": [0],
            "cols": skirt_n_cols,
            "rows": skirt_n_rows,
            "verts": len(grid_verts_bl),
            "tris": len(skirt_faces) * 2,
            "quads": len(skirt_faces),
            "chains": skirt_n_cols,
            "bonesPerChain": skirt_n_bones,
            "boneCount": skirt_n_cols * skirt_n_bones,
            "gridVertices": [bl_to_godot(v) for v in grid_verts_bl],
            "gridRows": grid_rows,
            "maxTravelM": 0.22,
            "defaultParams": {
                "stiffness": 0.94,
                "lateral_stiffness": 0.88,
                "shear_stiffness": 0.82,
                "stretch_stiffness": 0.96,
                "allowed_stretch": 0.05,
                "bend_stiffness": 0.30,
                "bend_max_angle_deg": 95.0,
                "reference_pose_scale": 1.24,
                "reference_pose_stiffness": 0.42,
                "damping": 0.032,
                "particle_friction": 0.30,
                "particle_radius": 0.7,
                "world_damp_loc": 0.25,
                "world_damp_rot": 0.20,
                "wind_scale": 1.25,
                "iterations": 4,
                "substeps": 2,
                "limit_angle": 85.0,
            },
            "paramCurves": {
                "reference_pose_stiffness": {
                    "y_min": 0.0,
                    "y_max": 1.0,
                    "points": [
                        {"x": 0.0, "y": 1.0},
                        {"x": 0.18, "y": 0.0},
                        {"x": 1.0, "y": 0.03},
                    ],
                },
                "reference_pose_scale": {
                    "y_min": 0.20,
                    "y_max": 1.26,
                    "points": [
                        {"x": 0.0, "y": 0.0},
                        {"x": 0.18, "y": 1.0},
                        {"x": 1.0, "y": 0.97},
                    ],
                },
                "bend_stiffness": {
                    "y_min": 0.35,
                    "y_max": 1.0,
                    "points": [
                        {"x": 0.0, "y": 1.0},
                        {"x": 0.42, "y": 0.48},
                        {"x": 1.0, "y": 0.48},
                    ],
                },
                "bend_max_angle_deg": {
                    "y_min": 0.55,
                    "y_max": 1.0,
                    "points": [
                        {"x": 0.0, "y": 0.0},
                        {"x": 0.38, "y": 0.42},
                        {"x": 1.0, "y": 1.0},
                    ],
                },
            },
            "alphaCurve": {
                "points": [
                    {"x": 0.0, "y": 1.0},
                    {"x": 0.15, "y": 0.0},
                    {"x": 1.0, "y": 0.0},
                ],
            },
        }

    # 3) Create SimMesh objects for Shino extra ring parts (tophem, sleeve_l, sleeve_r)
    extra_part_specs: dict[str, dict] = {}
    extra_g_pts: dict[str, list[Vector]] = {}
    for ep in extra_ring_parts:
        ep_nc = ep["n_cols"]
        ep_nr = ep["n_rows"]
        ep_tr = ep["t_row"]
        ep_verts_bl: list[Vector] = []
        ep_alphas: list[float] = []
        ep_vid = [[0] * ep_nr for _ in range(ep_nc)]
        for ci in range(ep_nc):
            for ri in range(ep_nr):
                ep_vid[ci][ri] = len(ep_verts_bl)
                ep_verts_bl.append(ep["rail_pts"][ci][ri])
                ep_alphas.append(0.0 if ri == 0 else ep_tr[ri])
        ep_faces = []
        ep_grid_rows = []
        for ci in range(ep_nc):
            next_c = (ci + 1) % ep_nc
            c_rows = []
            for ri in range(ep_nr):
                lx = ep_vid[ci][ri]
                ry = ep_vid[next_c][ri]
                c_rows.append([lx, ry])
                if ri > 0:
                    px, py = c_rows[ri - 1]
                    ep_faces.append((px, py, ry, lx))
            ep_grid_rows.append(c_rows)
        em_data = bpy.data.meshes.new(ep["sim_name"])
        em_data.from_pydata([tuple(v) for v in ep_verts_bl], [], ep_faces)
        em_data.update()
        em_obj = bpy.data.objects.new(ep["sim_name"], em_data)
        bpy.context.scene.collection.objects.link(em_obj)
        em_obj.parent = arm
        set_vertex_alpha(em_obj, ep_alphas)
        extra_g_pts[ep["part_id"]] = [Vector(bl_to_godot(v)) for v in ep_verts_bl]
        extra_part_specs[ep["part_id"]] = {
            "simMeshNode": ep["sim_name"],
            "anchorBone": ep["anchor_canon"],
            "bonePrefix": ep["bone_prefix"],
            "closedLoop": True,
            "panelStarts": [0],
            "cols": ep_nc,
            "rows": ep_nr,
            "verts": len(ep_verts_bl),
            "tris": len(ep_faces) * 2,
            "quads": len(ep_faces),
            "chains": ep_nc,
            "bonesPerChain": ep["n_bones"],
            "boneCount": ep_nc * ep["n_bones"],
            "gridVertices": [bl_to_godot(v) for v in ep_verts_bl],
            "gridRows": ep_grid_rows,
            "maxTravelM": ep["max_travel_m"],
            "defaultParams": ep["default_params"],
            "paramCurves": ep["param_curves"],
            "alphaCurve": ep["alpha_curve"],
        }

    # Compute tight anatomical colliders in Godot space from body bones + skin bounds
    def bone_g(bname: str) -> Vector:
        b = arm.data.bones[bname]
        return Vector(bl_to_godot(arm.matrix_world @ b.head_local))

    def bone_tail_g(bname: str) -> Vector:
        b = arm.data.bones[bname]
        return Vector(bl_to_godot(arm.matrix_world @ b.tail_local))

    def bbox_of_pts(pts_bl: list[Vector]) -> tuple[list[float], list[float]]:
        gs = [bl_to_godot(p) for p in pts_bl]
        lo = [min(p[i] for p in gs) for i in range(3)]
        hi = [max(p[i] for p in gs) for i in range(3)]
        return lo, hi

    face_pts_bl = sample_mat_world_points("Face_00_SKIN")
    hair_pts_bl = sample_mat_world_points("HAIR")

    head_g = bone_g("J_Bip_C_Head")
    neck_g = bone_g("J_Bip_C_Neck")
    chest_g = bone_g("J_Bip_C_Chest")
    spine_g = bone_g("J_Bip_C_Spine")
    hips_g = bone_g("J_Bip_C_Hips")

    if face_pts_bl:
        flo, fhi = bbox_of_pts(face_pts_bl)
        face_pivot = [(flo[0] + fhi[0]) * 0.5, (flo[1] + fhi[1]) * 0.5 + 0.01, (flo[2] + fhi[2]) * 0.5 - 0.015]
        face_radii = [
            max(0.055, (fhi[0] - flo[0]) * 0.52),
            max(0.075, (fhi[1] - flo[1]) * 0.52),
            max(0.055, (fhi[2] - flo[2]) * 0.65),
        ]
    else:
        face_pivot = [head_g.x, head_g.y + 0.08, head_g.z + 0.02]
        face_radii = [0.085, 0.10, 0.075]

    if hair_pts_bl:
        hlo, hhi = bbox_of_pts(hair_pts_bl)
        hair_center = [(hlo[0] + hhi[0]) * 0.5, max(head_g.y + 0.06, (hlo[1] + hhi[1]) * 0.52), (hlo[2] + hhi[2]) * 0.5]
    else:
        hair_center = [face_pivot[0], face_pivot[1] + 0.03, face_pivot[2]]

    # Fit tight head sphere, torso/pelvis boxes, arm & leg tapered capsules
    # Size pelvis & thigh strictly inside the actual 16-col skirt surface for 0mm rest overlap!
    head_sph_center = [head_g.x, face_pivot[1] + 0.02, face_pivot[2] - 0.025]
    head_sph_r = round(min(face_radii[0] * 0.96, 0.095), 4)
    l_sh = bone_g("J_Bip_L_UpperArm")
    l_el = bone_g("J_Bip_L_LowerArm")
    l_ha = bone_g("J_Bip_L_Hand")
    r_sh = bone_g("J_Bip_R_UpperArm")
    r_el = bone_g("J_Bip_R_LowerArm")
    r_ha = bone_g("J_Bip_R_Hand")
    l_hi = bone_g("J_Bip_L_UpperLeg")
    l_kn = bone_g("J_Bip_L_LowerLeg")
    l_ft = bone_g("J_Bip_L_Foot")
    r_hi = bone_g("J_Bip_R_UpperLeg")
    r_kn = bone_g("J_Bip_R_LowerLeg")
    r_ft = bone_g("J_Bip_R_Foot")

    if skirt_rail_pts:
        sk_g = [Vector(bl_to_godot(p)) for col in skirt_rail_pts for p in col]
        sk_top_g = [Vector(bl_to_godot(col[0])) for col in skirt_rail_pts]
        pelvis_cy = round((hips_g.y + spine_g.y) * 0.5, 4)
        near_pelvis = [p for p in sk_g if abs(p.y - pelvis_cy) <= 0.08] or sk_top_g
        min_px = min(abs(p.x - hips_g.x) for p in near_pelvis if abs(p.x - hips_g.x) > 0.06) if any(abs(p.x - hips_g.x) > 0.06 for p in near_pelvis) else 0.11
        min_pz = min(abs(p.z - hips_g.z) for p in near_pelvis if abs(p.z - hips_g.z) > 0.04) if any(abs(p.z - hips_g.z) > 0.04 for p in near_pelvis) else 0.075
        pelvis_r_x = round(max(0.062, min(0.112, min_px - 0.016)), 4)
        pelvis_r_z = round(max(0.036, min(0.064, min_pz - 0.016)), 4)
        # Keep thigh capsule radius safely inside the closest skirt rest vertex along hip..knee
        max_th = max(0.042, min(0.062, abs(l_hi.x - r_hi.x) * 0.42))
        for p in sk_g:
            if p.y > l_hi.y + 0.02 or p.y < l_kn.y:
                continue
            for hip_p, kn_p in ((l_hi, l_kn), (r_hi, r_kn)):
                ax = kn_p - hip_p
                t = max(0.0, min(1.0, (p - hip_p).dot(ax) / max(1e-6, ax.length_squared)))
                d = (p - (hip_p + ax * t)).length
                if d < max_th + 0.010:
                    max_th = max(0.034, min(max_th, d - 0.012))
        thigh_r_top = round(max_th, 4)
    else:
        pelvis_r_x = 0.100
        pelvis_r_z = 0.058
        thigh_r_top = round(max(0.046, min(0.062, abs(l_hi.x - r_hi.x) * 0.42)), 4)

    # Eliminate hair rest collider overlap (0.00mm on non-clamped neck_cap / torso_upper / upper_arms)
    hair_g = [Vector(bl_to_godot(v)) for v in hair_verts]

    def _fit_capsule_to_pts(pts_g: list[Vector], p0: Vector, p1: Vector, ra: float, rb: float, margin: float, min_r: float) -> tuple[float, float]:
        ab = p1 - p0
        l2 = max(1e-8, ab.length_squared)
        for _ in range(4):
            max_over = 0.0
            for p in pts_g:
                t = max(0.0, min(1.0, (p - p0).dot(ab) / l2))
                d = (p - (p0 + ab * t)).length
                r_cur = ra * (1.0 - t) + rb * t
                over = (r_cur + margin) - d
                if over > max_over:
                    max_over = over
            if max_over <= 1e-5:
                break
            ra = max(min_r, ra - max_over)
            rb = max(min_r, rb - max_over)
            if ra <= min_r + 1e-5 and rb <= min_r + 1e-5:
                break
        return round(ra, 4), round(rb, 4)

    neck_ra, neck_rb = _fit_capsule_to_pts(hair_g, neck_g, head_g, 0.040, 0.042, 0.006, 0.018)
    l_arm_guard = hair_g + extra_g_pts.get("sleeve_l", [])
    r_arm_guard = hair_g + extra_g_pts.get("sleeve_r", [])
    l_ua_ra, l_ua_rb = _fit_capsule_to_pts(l_arm_guard, l_sh, l_el, 0.038, 0.031, 0.005, 0.020)
    r_ua_ra, r_ua_rb = _fit_capsule_to_pts(r_arm_guard, r_sh, r_el, 0.038, 0.031, 0.005, 0.020)

    t_pitch = -6.0
    t_rot = Matrix.Rotation(math.radians(t_pitch), 3, "X")
    t_rot_inv = t_rot.transposed()
    t_ctr = Vector((chest_g.x, (chest_g.y + neck_g.y) * 0.48, chest_g.z))
    t_hx, t_hy, t_hz = 0.102, 0.092, 0.064
    t_margin = 0.005
    torso_guard = hair_g + extra_g_pts.get("tophem", [])
    for _ in range(8):
        changed = False
        for p in torso_guard:
            lp = t_rot_inv @ (p - t_ctr)
            if abs(lp.x) < t_hx + t_margin and abs(lp.y) < t_hy + t_margin and abs(lp.z) < t_hz + t_margin:
                pen_back = lp.z + t_hz + t_margin
                pen_side = (t_hx + t_margin) - abs(lp.x)
                pen_top = (t_hy + t_margin) - lp.y
                pen_bot = lp.y + t_hy + t_margin
                if lp.y < -0.02 and pen_bot <= pen_side + 0.025 and t_hy - pen_bot * 0.5 >= 0.052:
                    shift_y = pen_bot * 0.5
                    t_hy -= shift_y
                    t_ctr = t_ctr + t_rot @ Vector((0.0, shift_y, 0.0))
                    changed = True
                elif lp.z <= 0.01 and pen_back <= pen_side + 0.025 and t_hz - pen_back * 0.5 >= 0.036:
                    shift = pen_back * 0.5
                    t_hz -= shift
                    t_ctr = t_ctr + t_rot @ Vector((0.0, 0.0, shift))
                    changed = True
                elif pen_side <= pen_top and t_hx > 0.078:
                    t_hx = max(0.078, abs(lp.x) - t_margin)
                    changed = True
                elif lp.y > 0.0 and t_hy - pen_top * 0.5 >= 0.052:
                    shift_y = pen_top * 0.5
                    t_hy -= shift_y
                    t_ctr = t_ctr + t_rot @ Vector((0.0, -shift_y, 0.0))
                    changed = True
                elif t_hz > 0.036:
                    shift = min(pen_back * 0.5, t_hz - 0.036)
                    if shift > 1e-5:
                        t_hz -= shift
                        t_ctr = t_ctr + t_rot @ Vector((0.0, 0.0, shift))
                        changed = True
        if not changed:
            break

    colliders = [
        {"id": "head_cranium", "part": "hair", "type": "sphere", "bone": "Head", "center_rest": [round(x, 4) for x in head_sph_center], "radius": head_sph_r, "use_head_rest_clamp": True},
        {"id": "neck_cap", "part": "hair", "type": "tapered_capsule", "bone_a": "Neck", "bone_b": "Head", "p0_rest": [round(x, 4) for x in neck_g], "p1_rest": [round(x, 4) for x in head_g], "radius_a": neck_ra, "radius_b": neck_rb},
        {"id": "torso_upper", "part": "all", "type": "box", "bone": "Chest", "center_rest": [round(t_ctr.x, 4), round(t_ctr.y, 4), round(t_ctr.z, 4)], "half_extents": [round(t_hx, 4), round(t_hy, 4), round(t_hz, 4)], "pitch_deg": t_pitch, "hair_z_bias": -1},
        {"id": "pelvis_box", "part": "skirt", "type": "box", "bone": "Hips", "center_rest": [round(hips_g.x, 4), round((hips_g.y + spine_g.y) * 0.5, 4), round(hips_g.z, 4)], "half_extents": [round(pelvis_r_x, 4), 0.056, round(pelvis_r_z, 4)], "pitch_deg": 0.0},
        {"id": "l_upper_arm", "part": "all", "type": "tapered_capsule", "bone_a": "L_UpperArm", "bone_b": "L_LowerArm", "p0_rest": [round(x, 4) for x in l_sh], "p1_rest": [round(x, 4) for x in l_el], "radius_a": l_ua_ra, "radius_b": l_ua_rb},
        {"id": "l_lower_arm", "part": "all", "type": "tapered_capsule", "bone_a": "L_LowerArm", "bone_b": "L_Hand", "p0_rest": [round(x, 4) for x in l_el], "p1_rest": [round(x, 4) for x in l_ha], "radius_a": 0.030, "radius_b": 0.023},
        {"id": "r_upper_arm", "part": "all", "type": "tapered_capsule", "bone_a": "R_UpperArm", "bone_b": "R_LowerArm", "p0_rest": [round(x, 4) for x in r_sh], "p1_rest": [round(x, 4) for x in r_el], "radius_a": r_ua_ra, "radius_b": r_ua_rb},
        {"id": "r_lower_arm", "part": "all", "type": "tapered_capsule", "bone_a": "R_LowerArm", "bone_b": "R_Hand", "p0_rest": [round(x, 4) for x in r_el], "p1_rest": [round(x, 4) for x in r_ha], "radius_a": 0.030, "radius_b": 0.023},
        {"id": "l_thigh", "part": "skirt", "type": "tapered_capsule", "bone_a": "L_UpperLeg", "bone_b": "L_LowerLeg", "p0_rest": [round(x, 4) for x in l_hi], "p1_rest": [round(x, 4) for x in l_kn], "radius_a": thigh_r_top, "radius_b": 0.038},
        {"id": "r_thigh", "part": "skirt", "type": "tapered_capsule", "bone_a": "R_UpperLeg", "bone_b": "R_LowerLeg", "p0_rest": [round(x, 4) for x in r_hi], "p1_rest": [round(x, 4) for x in r_kn], "radius_a": thigh_r_top, "radius_b": 0.038},
        {"id": "l_calf", "part": "skirt", "type": "tapered_capsule", "bone_a": "L_LowerLeg", "bone_b": "L_Foot", "p0_rest": [round(x, 4) for x in l_kn], "p1_rest": [round(x, 4) for x in l_ft], "radius_a": 0.038, "radius_b": 0.028},
        {"id": "r_calf", "part": "skirt", "type": "tapered_capsule", "bone_a": "R_LowerLeg", "bone_b": "R_Foot", "p0_rest": [round(x, 4) for x in r_kn], "p1_rest": [round(x, 4) for x in r_ft], "radius_a": 0.038, "radius_b": 0.028},
    ]
    if slug == "shino":
        tb_pitch = 8.0
        tb_rot = Matrix.Rotation(math.radians(tb_pitch), 3, "X")
        tb_rot_inv = tb_rot.transposed()
        tb_ctr = Vector((chest_g.x, 1.185, -0.028))
        tb_hx, tb_hy, tb_hz = 0.098, 0.140, 0.052
        tb_margin = 0.004
        for _ in range(6):
            tb_changed = False
            for p in hair_g:
                lp = tb_rot_inv @ (p - tb_ctr)
                if abs(lp.x) < tb_hx + tb_margin and abs(lp.y) < tb_hy + tb_margin and abs(lp.z) < tb_hz + tb_margin:
                    pen_back = lp.z + tb_hz + tb_margin
                    pen_front = tb_hz + tb_margin - lp.z
                    pen_side = tb_hx + tb_margin - abs(lp.x)
                    if lp.z < 0.0 and pen_back <= pen_side + 0.015 and tb_hz - pen_back * 0.5 >= 0.024:
                        sh_z = pen_back * 0.5
                        tb_hz -= sh_z
                        tb_ctr = tb_ctr + tb_rot @ Vector((0.0, 0.0, sh_z))
                        tb_changed = True
                    elif lp.z >= 0.0 and pen_front <= pen_side + 0.015 and tb_hz - pen_front * 0.5 >= 0.024:
                        sh_z = pen_front * 0.5
                        tb_hz -= sh_z
                        tb_ctr = tb_ctr - tb_rot @ Vector((0.0, 0.0, sh_z))
                        tb_changed = True
                    elif tb_hx > 0.060:
                        tb_hx = max(0.060, abs(lp.x) - tb_margin)
                        tb_changed = True
            if not tb_changed:
                break
        colliders.append({
            "id": "torso_back_hair",
            "part": "hair",
            "type": "box",
            "bone": "Chest",
            "center_rest": [round(tb_ctr.x, 4), round(tb_ctr.y, 4), round(tb_ctr.z, 4)],
            "half_extents": [round(tb_hx, 4), round(tb_hy, 4), round(tb_hz, 4)],
            "pitch_deg": tb_pitch,
            "hair_z_bias": -1,
        })
        if skirt_rail_pts:
            sk_g_pts = [Vector(bl_to_godot(p)) for col in skirt_rail_pts for p in col]
            pb_ctr = Vector((hips_g.x, 0.905, -0.006))
            pb_hx, pb_hy, pb_hz = 0.122, 0.078, 0.095
            pb_margin = 0.006
            for _ in range(8):
                pb_changed = False
                for p in sk_g_pts:
                    lp = p - pb_ctr
                    if abs(lp.x) < pb_hx + pb_margin and abs(lp.y) < pb_hy + pb_margin and abs(lp.z) < pb_hz + pb_margin:
                        pen_back = lp.z + pb_hz + pb_margin
                        pen_front = pb_hz + pb_margin - lp.z
                        pen_side = pb_hx + pb_margin - abs(lp.x)
                        if lp.z < 0.0 and pen_back <= pen_side + 0.015 and pb_hz - pen_back * 0.5 >= 0.036:
                            sh_z = pen_back * 0.5
                            pb_hz -= sh_z
                            pb_ctr.z += sh_z
                            pb_changed = True
                        elif lp.z >= 0.0 and pen_front <= pen_side + 0.015 and pb_hz - pen_front * 0.5 >= 0.036:
                            sh_z = pen_front * 0.5
                            pb_hz -= sh_z
                            pb_ctr.z -= sh_z
                            pb_changed = True
                        elif pb_hx > 0.062:
                            pb_hx = max(0.062, abs(lp.x) - pb_margin)
                            pb_changed = True
                if not pb_changed:
                    break
            for c_entry in colliders:
                if c_entry["id"] == "pelvis_box":
                    c_entry["center_rest"] = [round(pb_ctr.x, 4), round(pb_ctr.y, 4), round(pb_ctr.z, 4)]
                    c_entry["half_extents"] = [round(pb_hx, 4), round(pb_hy, 4), round(pb_hz, 4)]
                    break
    if "tophem" in extra_g_pts:
        th_pts_g = extra_g_pts["tophem"]
        th_ys = [p.y for p in th_pts_g]
        th_cy = (min(th_ys) + max(th_ys)) * 0.5
        th_hy = max(0.032, (max(th_ys) - min(th_ys)) * 0.45)
        th_near_x = [abs(p.x - hips_g.x) for p in th_pts_g if abs(p.x - hips_g.x) > 0.05]
        th_near_z = [abs(p.z - hips_g.z) for p in th_pts_g if abs(p.z - hips_g.z) > 0.04]
        th_hx = round(max(0.055, min(0.115, (min(th_near_x) if th_near_x else 0.095) - 0.008)), 4)
        th_hz = round(max(0.040, min(0.088, (min(th_near_z) if th_near_z else 0.072) - 0.008)), 4)
        colliders.append({
            "id": "tophem_waist",
            "part": "tophem",
            "type": "box",
            "bone": "Hips",
            "center_rest": [round(hips_g.x, 4), round(th_cy, 4), round(hips_g.z, 4)],
            "half_extents": [th_hx, round(th_hy, 4), th_hz],
            "pitch_deg": 0.0,
        })

    # Diagnostic rest-pose overlap check (excluding head_cranium which uses per-vertex use_head_rest_clamp)
    def _measure_max_pen(verts_g: list[Vector], part_tag: str) -> tuple[float, list[str]]:
        worst = 0.0
        notes = []
        for c in colliders:
            if c["part"] not in ("all", part_tag) or c.get("use_head_rest_clamp"):
                continue
            ct = c["type"]
            cw = 0.0
            if ct == "sphere":
                cp = Vector(c["center_rest"])
                rr = c["radius"]
                for p in verts_g:
                    cw = max(cw, rr - (p - cp).length)
            elif ct == "tapered_capsule":
                cp0 = Vector(c["p0_rest"])
                cp1 = Vector(c["p1_rest"])
                ab = cp1 - cp0
                l2 = max(1e-8, ab.length_squared)
                for p in verts_g:
                    u = max(0.0, min(1.0, (p - cp0).dot(ab) / l2))
                    rr = c["radius_a"] * (1.0 - u) + c["radius_b"] * u
                    cw = max(cw, rr - (p - (cp0 + ab * u)).length)
            elif ct == "box":
                cc = Vector(c["center_rest"])
                he = Vector(c["half_extents"])
                ri_m = Matrix.Rotation(math.radians(-c.get("pitch_deg", 0.0)), 3, "X")
                for p in verts_g:
                    lp = ri_m @ (p - cc)
                    if abs(lp.x) < he.x and abs(lp.y) < he.y and abs(lp.z) < he.z:
                        cw = max(cw, min(he.x - abs(lp.x), he.y - abs(lp.y), he.z - abs(lp.z)))
            if cw > 1e-4:
                notes.append(f"{c['id']}={cw*1000:.2f}mm")
            worst = max(worst, cw)
        return worst * 1000.0, notes

    hair_pen_mm, hair_pen_notes = _measure_max_pen(hair_g, "hair")
    skirt_g_pts = [Vector(bl_to_godot(p)) for col in skirt_rail_pts for p in col] if skirt_rail_pts else []
    skirt_pen_mm, skirt_pen_notes = _measure_max_pen(skirt_g_pts, "skirt")
    extra_pen_str = ""
    for ep_id, ep_pts in extra_g_pts.items():
        ep_mm, ep_notes = _measure_max_pen(ep_pts, ep_id)
        extra_pen_str += f" {ep_id}_max_mm={ep_mm:.2f} {ep_notes}"
    print(f"REST_PEN {slug}: hair_max_mm={hair_pen_mm:.2f} {hair_pen_notes} skirt_max_mm={skirt_pen_mm:.2f} {skirt_pen_notes}{extra_pen_str} neck=({neck_ra},{neck_rb}) l_ua=({l_ua_ra},{l_ua_rb}) r_ua=({r_ua_ra},{r_ua_rb}) torso_he=({t_hx:.4f},{t_hy:.4f},{t_hz:.4f}) torso_cz={t_ctr.z:.4f}")

    # Sample representative skin color from Face_00_SKIN texture for tear reveal
    skin_rgb = [0.96, 0.80, 0.72]
    for mat in bpy.data.materials:
        if "face_00_skin" in mat.name.lower() and mat.use_nodes:
            for node in mat.node_tree.nodes:
                if node.type == "TEX_IMAGE" and node.image is not None:
                    img = node.image
                    px = np.array(img.pixels[:], dtype=np.float32)
                    if px.size >= 4:
                        px = px.reshape((-1, 4))
                        # Sample bright opaque skin pixels (upper quartile avoids eyes/blush/background)
                        opaque = px[px[:, 3] > 0.9][:, :3]
                        lum = opaque @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
                        mask = (lum > 0.45) & (opaque[:, 0] >= opaque[:, 2])
                        if mask.sum() > 20:
                            med = np.median(opaque[mask], axis=0)
                            skin_rgb = [round(float(med[0]), 4), round(float(med[1]), 4), round(float(med[2]), 4)]
                    break

    # Measure Godot bounding box
    all_pts_bl = [obj.matrix_world @ Vector(c) for obj in meshes for c in obj.bound_box]
    bmin_g, bmax_g = bbox_of_pts(all_pts_bl)

    # Replace Body_00_SKIN texture with restored opaque skin + modest innerwear PNG and make material OPAQUE
    inner_png = WORK_DIR / f"{slug}_body_inner.png"
    if inner_png.is_file():
        body_tex_img = bpy.data.images.load(str(inner_png), check_existing=False)
        body_tex_img.pack()
        for mat in bpy.data.materials:
            low_m = mat.name.lower()
            if "body" in low_m and "skin" in low_m and mat.use_nodes:
                if hasattr(mat, "blend_method"):
                    mat.blend_method = "OPAQUE"
                nt = mat.node_tree
                bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
                tex_n = next((n for n in nt.nodes if n.type == "TEX_IMAGE"), None)
                if tex_n is not None:
                    tex_n.image = body_tex_img
                if bsdf is not None and "Alpha" in bsdf.inputs:
                    for lk in list(bsdf.inputs["Alpha"].links):
                        nt.links.remove(lk)
                    bsdf.inputs["Alpha"].default_value = 1.0

    # Shino: pack sealed HairBack scalp cap texture & root-AO Hair_00_HAIR_01 texture
    if slug == "shino":
        scalp_png = WORK_DIR / "shino_hairback_scalp.png"
        cards_png = WORK_DIR / "shino_hair_cards_root.png"
        if scalp_png.is_file():
            scalp_img = bpy.data.images.load(str(scalp_png), check_existing=False)
            scalp_img.pack()
            for mat in bpy.data.materials:
                if "hairback" in mat.name.lower() and mat.use_nodes:
                    if hasattr(mat, "blend_method"):
                        mat.blend_method = "CLIP"
                    if hasattr(mat, "alpha_threshold"):
                        mat.alpha_threshold = 0.5
                    nt = mat.node_tree
                    tex_n = next((n for n in nt.nodes if n.type == "TEX_IMAGE"), None)
                    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
                    if tex_n is not None:
                        tex_n.image = scalp_img
                        if bsdf is not None and "Alpha" in bsdf.inputs and not bsdf.inputs["Alpha"].is_linked:
                            nt.links.new(tex_n.outputs["Alpha"], bsdf.inputs["Alpha"])
        if cards_png.is_file():
            cards_img = bpy.data.images.load(str(cards_png), check_existing=False)
            cards_img.pack()
            for mat in bpy.data.materials:
                if "hair_00_hair_01" in mat.name.lower() and mat.use_nodes:
                    nt = mat.node_tree
                    tex_n = next((n for n in nt.nodes if n.type == "TEX_IMAGE"), None)
                    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
                    if tex_n is not None:
                        tex_n.image = cards_img
                    if bsdf is not None and "Alpha" in bsdf.inputs:
                        for lk in list(bsdf.inputs["Alpha"].links):
                            nt.links.remove(lk)
                        bsdf.inputs["Alpha"].default_value = 1.0

    # 3D Body Clearance Guard: push covered torso/pelvis Body_00_SKIN vertices smoothly inward
    # where signed clearance to outer cloth (Tops/Bottoms) is < 3.6mm so intact clothes never poke.
    from mathutils.bvhtree import BVHTree

    cloth_verts: list[Vector] = []
    cloth_polys: list[tuple[int, ...]] = []
    cloth_y_min = 999.0
    cloth_y_max = -999.0
    for obj in meshes:
        mw = obj.matrix_world
        c_idxs = {
            i for i, slot in enumerate(obj.material_slots)
            if slot.material and any(k in slot.material.name.lower() for k in ("tops", "bottoms", "skirt", "dress"))
        }
        if not c_idxs:
            continue
        base_v = len(cloth_verts)
        for v in obj.data.vertices:
            wv = mw @ v.co
            cloth_verts.append(wv)
        for p in obj.data.polygons:
            if p.material_index in c_idxs:
                pts = [cloth_verts[base_v + vi] for vi in p.vertices]
                for pt in pts:
                    if abs(pt.x) < 0.24:
                        cloth_y_min = min(cloth_y_min, pt.z)
                        cloth_y_max = max(cloth_y_max, pt.z)
                cloth_polys.append(tuple(base_v + vi for vi in p.vertices))
    if cloth_polys:
        cloth_bvh = BVHTree.FromPolygons(cloth_verts, cloth_polys)
        for obj in meshes:
            if obj.data.shape_keys is not None:
                continue
            b_idxs = {
                i for i, slot in enumerate(obj.material_slots)
                if slot.material and "body" in slot.material.name.lower() and "skin" in slot.material.name.lower()
            }
            if not b_idxs:
                continue
            mw = obj.matrix_world
            mw_inv = mw.inverted()
            n_verts = len(obj.data.vertices)
            adj = [set() for _ in range(n_verts)]
            body_vset = set()
            for p in obj.data.polygons:
                if p.material_index in b_idxs:
                    vs = list(p.vertices)
                    body_vset.update(vs)
                    for k in range(len(vs)):
                        a, b = vs[k], vs[(k + 1) % len(vs)]
                        adj[a].add(b)
                        adj[b].add(a)
            push = [0.0] * n_verts
            touched = set()
            for vi in body_vset:
                v = obj.data.vertices[vi]
                wv = mw @ v.co
                if wv.z < cloth_y_min + 0.012 or wv.z > cloth_y_max - 0.012 or abs(wv.x) > 0.21:
                    continue
                wn = (mw.to_3x3() @ v.normal).normalized()
                hit_loc, _hit_n, _hit_i, dist = cloth_bvh.find_nearest(wv)
                if hit_loc is None or dist > 0.036:
                    continue
                clearance = (hit_loc - wv).dot(wn)
                if clearance < 0.0036:
                    push[vi] = min(0.0085, 0.0040 - clearance)
                    touched.add(vi)
            if touched:
                # Expand smooth neighborhood 1 hop and Laplacian smooth 4 iterations
                smooth_set = set(touched)
                for vi in touched:
                    smooth_set.update(adj[vi])
                for _it in range(4):
                    nxt = push[:]
                    for vi in smooth_set:
                        nb = adj[vi]
                        if nb:
                            avg = sum(push[j] for j in nb) / len(nb)
                            nxt[vi] = max(push[vi], push[vi] * 0.5 + avg * 0.5) if vi in touched else (push[vi] * 0.5 + avg * 0.5)
                    push = nxt
                max_p = 0.0
                for vi in smooth_set:
                    if push[vi] > 1e-5:
                        v = obj.data.vertices[vi]
                        wv = mw @ v.co
                        wn = (mw.to_3x3() @ v.normal).normalized()
                        v.co = mw_inv @ (wv - wn * push[vi])
                        max_p = max(max_p, push[vi])
                obj.data.update()
                # Re-check minimum clearance after push
                post_min = 1.0
                for vi in touched:
                    v = obj.data.vertices[vi]
                    wv = mw @ v.co
                    wn = (mw.to_3x3() @ v.normal).normalized()
                    hit_loc, _hn, _hi, dist = cloth_bvh.find_nearest(wv)
                    if hit_loc is not None and dist <= 0.04:
                        post_min = min(post_min, (hit_loc - wv).dot(wn))
                print(f"CLEARANCE_GUARD {slug}: adjusted={len(touched)} max_push_mm={max_p*1000:.2f} post_min_mm={post_min*1000:.2f}")

    # Vita-specific tearable outer bodysuit overlay: preserves her authentic cyber bodysuit
    # while intact, sitting between Body_00_SKIN (+1.2..2.2mm) and Tops_01_CLOTH X-straps.
    if slug == "vita":
        bs_png = WORK_DIR / "vita_bodysuit_outer.png"
        body_obj = next((o for o in meshes if "body" in o.name.lower()), None)
        if bs_png.is_file() and body_obj is not None and body_obj.data.shape_keys is None:
            import bmesh

            bs_b_idxs = {
                i for i, slot in enumerate(body_obj.material_slots)
                if slot.material and "body" in slot.material.name.lower() and "skin" in slot.material.name.lower()
            }
            mw = body_obj.matrix_world
            mw_inv = mw.inverted()
            h_bl = max((mw @ v.co).z for v in body_obj.data.vertices)
            bs_mesh = body_obj.data.copy()
            bs_mesh.name = "Vita_Bodysuit_Mesh"
            bs_obj = body_obj.copy()
            bs_obj.name = "Vita_Bodysuit"
            bs_obj.data = bs_mesh
            bpy.context.scene.collection.objects.link(bs_obj)

            bm = bmesh.new()
            bm.from_mesh(bs_mesh)
            bm.faces.ensure_lookup_table()
            del_faces = []
            for f in bm.faces:
                if f.material_index not in bs_b_idxs:
                    del_faces.append(f)
                    continue
                c = mw @ f.calc_center_median()
                if c.z < 0.44 * h_bl or c.z > 0.90 * h_bl or abs(c.x) > 0.23:
                    del_faces.append(f)
            if del_faces:
                bmesh.ops.delete(bm, geom=del_faces, context="FACES")
            bm.normal_update()
            for v in bm.verts:
                wv = mw @ v.co
                wn = (mw.to_3x3() @ v.normal).normalized()
                off = 0.0022
                if cloth_polys:
                    hit_loc, _hn, _hi, dist = cloth_bvh.find_nearest(wv)
                    if hit_loc is not None and dist < 0.012:
                        cl = (hit_loc - wv).dot(wn)
                        if cl > 0.0:
                            off = min(0.0022, max(0.0012, cl - 0.0012))
                        else:
                            off = 0.0016
                v.co = mw_inv @ (wv + wn * off)
            for f in bm.faces:
                f.material_index = 0
            bm.to_mesh(bs_mesh)
            bm.free()

            bs_img = bpy.data.images.load(str(bs_png), check_existing=False)
            bs_img.pack()
            bs_mat = bpy.data.materials.new("F00_002_01_Bodysuit_01_CLOTH")
            bs_mat.use_nodes = True
            if hasattr(bs_mat, "blend_method"):
                bs_mat.blend_method = "CLIP"
            if hasattr(bs_mat, "alpha_threshold"):
                bs_mat.alpha_threshold = 0.5
            nt = bs_mat.node_tree
            bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
            tex_node = nt.nodes.new("ShaderNodeTexImage")
            tex_node.image = bs_img
            if bsdf is not None:
                nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
                nt.links.new(tex_node.outputs["Alpha"], bsdf.inputs["Alpha"])
                bsdf.inputs["Roughness"].default_value = 0.45
                bsdf.inputs["Specular IOR Level"].default_value = 0.25
            bs_mesh.materials.clear()
            bs_mesh.materials.append(bs_mat)
            bs_mesh.update()
            meshes.append(bs_obj)
            print(f"VITA_BODYSUIT: verts={len(bs_mesh.vertices)} polys={len(bs_mesh.polygons)}")

    # Collect material manifest AFTER any overlay meshes (e.g. Vita_Bodysuit) are appended
    mat_list = []
    seen_mats = set()
    for obj in meshes:
        for slot in obj.material_slots:
            if not slot.material or slot.material.name in seen_mats:
                continue
            seen_mats.add(slot.material.name)
            mat_list.append(classify_vroid_material(slot.material.name))

    # Export full GLB (keep textures embedded, vertex colors, skins, blendshapes)
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    for obj in meshes:
        obj.select_set(True)
    hair_obj.select_set(True)
    if skirt_part_spec is not None:
        bpy.data.objects["SimMesh_Skirt"].select_set(True)
    for ep in extra_ring_parts:
        s_obj = bpy.data.objects.get(ep["sim_name"])
        if s_obj is not None:
            s_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm

    bpy.ops.export_scene.gltf(
        filepath=str(full_glb),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_attributes=True,
        export_materials="EXPORT",
        export_skins=True,
        export_all_influences=False,
        export_def_bones=False,
    )

    # Save EzCloth metadata
    parts_meta = {
        "hair": {
            "simMeshNode": "SimMesh_Hair",
            "anchorBone": "Head",
            "bonePrefix": "EzHair_",
            "closedLoop": False,
            "chains": len(hair_recs),
            "boneCount": sum(len(r["bones"]) for r in hair_recs),
            "verts": len(hair_verts),
            "tris": len(hair_faces) * 2,
            "quads": len(hair_faces),
            "meta": hair_meta,
            "ribbonAntiTwist": 0.55,
            "maxTravelM": 0.24,
            "defaultParams": {
                "stiffness": 0.96,
                "lateral_stiffness": 0.96,
                "shear_stiffness": 0.94,
                "stretch_stiffness": 0.96,
                "allowed_stretch": 0.03,
                "bend_stiffness": 0.84,
                "bend_max_angle_deg": 38.0,
                "reference_pose_scale": 1.28,
                "reference_pose_stiffness": 0.44,
                "damping": 0.032,
                "particle_friction": 0.26,
                "particle_radius": 0.6,
                "world_damp_loc": 0.25,
                "world_damp_rot": 0.20,
                "wind_scale": 1.35,
                "iterations": 4,
                "substeps": 2,
                "limit_angle": 85.0,
            },
            "paramCurves": {
                "reference_pose_stiffness": {
                    "y_min": 0.0,
                    "y_max": 1.0,
                    "points": [
                        {"x": 0.0, "y": 1.0},
                        {"x": 0.18, "y": 0.0},
                        {"x": 1.0, "y": 0.03},
                    ],
                },
                "reference_pose_scale": {
                    "y_min": 0.14,
                    "y_max": 1.32,
                    "points": [
                        {"x": 0.0, "y": 0.0},
                        {"x": 0.18, "y": 1.0},
                        {"x": 1.0, "y": 0.97},
                    ],
                },
                "bend_stiffness": {
                    "y_min": 0.44,
                    "y_max": 1.0,
                    "points": [
                        {"x": 0.0, "y": 1.0},
                        {"x": 0.42, "y": 0.48},
                        {"x": 1.0, "y": 0.48},
                    ],
                },
                "bend_max_angle_deg": {
                    "y_min": 0.30,
                    "y_max": 1.0,
                    "points": [
                        {"x": 0.0, "y": 0.0},
                        {"x": 0.35, "y": 0.36},
                        {"x": 0.70, "y": 0.74},
                        {"x": 1.0, "y": 1.0},
                    ],
                },
            },
            "alphaCurve": {
                "points": (
                    [
                        {"x": 0.0, "y": 1.0},
                        {"x": 0.14, "y": 1.0},
                        {"x": 0.28, "y": 0.0},
                        {"x": 1.0, "y": 0.0},
                    ]
                    if slug == "shino"
                    else [
                        {"x": 0.0, "y": 1.0},
                        {"x": 0.15, "y": 0.0},
                        {"x": 1.0, "y": 0.0},
                    ]
                ),
            },
        }
    }
    if skirt_part_spec is not None:
        parts_meta["skirt"] = skirt_part_spec
    for ep_id, ep_spec in extra_part_specs.items():
        parts_meta[ep_id] = ep_spec

    ez_spec = {
        "version": 4,
        "slug": slug,
        "displayName": entry["display_name"],
        "license": "CC0 1.0 Universal",
        "sourceVrm": f"{slug}.vrm",
        "outputGlb": f"{slug}.glb",
        "rigMode": "vrm_springbone_ezcloth",
        "bodyBoneMap": VRM_BODY_BONE_MAP,
        "groundPlane": {"enabled": True, "y": 0.0},
        "lodProfiles": {
            "0": {"label": "높음", "hairRowStride": 1, "hairChainStride": 1, "skirtColStride": 1, "skirtRowStride": 1, "substeps": 2, "iterations": 3, "enableBend": True, "edgeCollide": True},
            "1": {"label": "중간", "hairRowStride": 2, "hairChainStride": 1, "skirtColStride": 2, "skirtRowStride": 2, "substeps": 1, "iterations": 2, "enableBend": True, "edgeCollide": False},
            "2": {"label": "낮음", "hairRowStride": 99, "hairChainStride": 2, "skirtColStride": 2, "skirtRowStride": 99, "substeps": 1, "iterations": 1, "enableBend": False, "edgeCollide": False},
        },
        "parts": parts_meta,
        "colliders": colliders,
    }
    ez_json_path.write_text(json.dumps(ez_spec, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    manifest = {
        "slug": slug,
        "display_name": entry["display_name"],
        "en_name": entry["en_name"],
        "license": "CC0 1.0 Universal (Public Domain)",
        "height_m": round(bmax_g[1] - bmin_g[1], 4),
        "bmin_godot": [round(x, 4) for x in bmin_g],
        "bmax_godot": [round(x, 4) for x in bmax_g],
        "face_pivot_local": [round(x, 4) for x in face_pivot],
        "face_ellipsoid_radii": [round(x, 4) for x in face_radii],
        "hair_center_local": [round(x, 4) for x in hair_center],
        "skin_reveal_srgb": skin_rgb,
        "materials": mat_list,
    }
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    extra_summary = " ".join(f"{k}={v['chains']}ch/{v['boneCount']}b" for k, v in extra_part_specs.items())
    print(f"BLENDER_OK {slug}: height={manifest['height_m']}m flipped={needs_flip} hair={len(hair_recs)}ch/{parts_meta['hair']['boneCount']}b skirt={skirt_part_spec['chains'] if skirt_part_spec else 0}ch/{skirt_part_spec['boneCount'] if skirt_part_spec else 0}b {extra_summary} skin_rgb={skin_rgb} glb={full_glb.stat().st_size/1e6:.2f}MB")


def main() -> int:
    if "--blender-worker" in sys.argv:
        idx = sys.argv.index("--blender-worker")
        blender_worker(sys.argv[idx + 1])
        return 0

    RAW_DIR.mkdir(parents=True, exist_ok=True)
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    WORK_DIR.mkdir(parents=True, exist_ok=True)

    # Import texture optimizer from sibling tool
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import build_mobile_glbs as bmg

    licenses = {}
    for entry in CHARACTERS:
        slug = entry["slug"]
        vrm_path = RAW_DIR / f"{slug}.vrm"
        if not vrm_path.is_file() or vrm_path.stat().st_size < 100000:
            print(f"Downloading {slug} from {entry['url']} ...")
            req = urllib.request.Request(entry["url"], headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=60) as r:
                vrm_path.write_bytes(r.read())
        licenses[slug] = verify_cc0_vrm(vrm_path, entry)
        print(f"VERIFIED CC0: {slug} ({licenses[slug]['bytes']/1e6:.2f} MB)")

    (ASSETS_DIR / "licenses.json").write_text(json.dumps(licenses, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Keep Body_00_SKIN at crisp 1024px JPEG so innerwear straps/lace remain sharp
    bmg.FACE_EYE_MAT_RE = re.compile(r"body_00_skin|" + bmg.FACE_EYE_MAT_RE.pattern, re.IGNORECASE)

    # Synthesize opaque restored skin + 3D-projected modest anime innerwear before Blender rig pass
    vivi_vrm = RAW_DIR / "vivi.vrm"
    for entry in CHARACTERS:
        slug = entry["slug"]
        out_png = WORK_DIR / f"{slug}_body_inner.png"
        build_inner_body_texture(slug, RAW_DIR / f"{slug}.vrm", vivi_vrm, out_png)
        if slug == "shino":
            build_shino_hair_textures(
                RAW_DIR / "shino.vrm",
                WORK_DIR / "shino_hairback_scalp.png",
                WORK_DIR / "shino_hair_cards_root.png",
            )

    # Run Blender headless worker per character (WindowStyle Hidden on Windows via creationflags)
    cf = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
    for entry in CHARACTERS:
        slug = entry["slug"]
        cmd = [
            str(BLENDER_EXE),
            "-b",
            "--factory-startup",
            "--python-exit-code",
            "1",
            "-P",
            str(Path(__file__).resolve()),
            "--",
            "--blender-worker",
            slug,
        ]
        print(f"Running Blender rig worker for {slug} ...")
        res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", creationflags=cf)
        if res.returncode != 0:
            print("STDOUT:", res.stdout[-2000:])
            print("STDERR:", res.stderr[-2000:])
            raise RuntimeError(f"Blender worker failed for {slug} (rc={res.returncode})")
        for line in res.stdout.splitlines():
            if line.startswith(("BLENDER_OK", "WARN", "CLEARANCE_GUARD", "VITA_BODYSUIT", "REST_PEN", "HAIR_ROOTS", "HAIR_WIDTHS", "TOPHEM", "SLEEVE", "SKIRT_CHAINS", "SHINO_HAIR_")):
                print(" ", line)

        # Optimize GLB textures for instant web/mobile loading (face/eye 1024px, body/cloth/hair 512px)
        full_glb = WORK_DIR / f"{slug}_ezcloth_full.glb"
        out_glb = ASSETS_DIR / f"{slug}.glb"
        info = bmg.build_tier_glb(full_glb, out_glb, "low")
        print(f"OPTIMIZED {slug}.glb: {full_glb.stat().st_size/1e6:.2f} MB -> {info['file_bytes']/1e6:.2f} MB (est VRAM {info['vram_mb']} MB)")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
