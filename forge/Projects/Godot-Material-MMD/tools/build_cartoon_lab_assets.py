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
    "Neck": "J_Bip_C_Neck",
    "Head": "J_Bip_C_Head",
    "L_Shoulder": "J_Bip_L_Shoulder",
    "L_UpperArm": "J_Bip_L_UpperArm",
    "L_LowerArm": "J_Bip_L_LowerArm",
    "L_Hand": "J_Bip_L_Hand",
    "R_Shoulder": "J_Bip_R_Shoulder",
    "R_UpperArm": "J_Bip_R_UpperArm",
    "R_LowerArm": "J_Bip_R_LowerArm",
    "R_Hand": "J_Bip_R_Hand",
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

    # Collect active hair and skirt chains (exclude _end tip markers; store their heads as chain tips!)
    def build_chain_records(raw_chains: list[list[str]], anchor_pos: Vector, is_skirt: bool) -> list[dict]:
        records = []
        for raw_ch in raw_chains:
            active_names = []
            tip_pos = None
            for idx, bname in enumerate(raw_ch):
                b = arm.data.bones.get(bname)
                if b is None:
                    continue
                is_end = bname.endswith("_end") or (idx == len(raw_ch) - 1 and len(raw_ch) >= 2 and len(b.children) == 0 and b.length < 0.025 and is_skirt is False)
                if bname.endswith("_end"):
                    tip_pos = (arm.matrix_world @ b.head_local).copy()
                    break
                active_names.append(bname)
            if not active_names:
                continue
            # Ensure we have at least 1 active bone and a non-degenerate tip position
            last_b = arm.data.bones[active_names[-1]]
            if tip_pos is None:
                tip_pos = (arm.matrix_world @ last_b.tail_local).copy()
            root_pos = (arm.matrix_world @ arm.data.bones[active_names[0]].head_local).copy()
            if (tip_pos - root_pos).length < 0.01:
                tip_pos = root_pos + Vector((0, 0, -0.06))
            # Godot XZ azimuth around anchor_pos (x_g = x_bl, z_g = -y_bl)
            dx = root_pos.x - anchor_pos.x
            dz = (-root_pos.y) - (-anchor_pos.y)
            az = math.atan2(dx, dz)
            records.append({
                "orig_bones": active_names,
                "tip_world": tip_pos,
                "root_world": root_pos,
                "azimuth": az,
            })
        records.sort(key=lambda r: r["azimuth"])
        return records

    hips_bone = arm.data.bones["J_Bip_C_Hips"]
    hips_world = arm.matrix_world @ hips_bone.head_local
    hair_recs = build_chain_records(chains_info["hair"], head_world, is_skirt=False)
    skirt_recs = build_chain_records(chains_info["skirt"], hips_world, is_skirt=True)

    # Rename active bones in Blender (automatically updates vertex group names on all meshes!)
    # Record world heads/tips before rename/edit.
    def collect_bone_points(rec: dict) -> list[Vector]:
        pts = [(arm.matrix_world @ arm.data.bones[bn].head_local).copy() for bn in rec["orig_bones"]]
        pts.append(rec["tip_world"].copy())
        return pts

    for rec in hair_recs:
        rec["pts"] = collect_bone_points(rec)
    for rec in skirt_recs:
        rec["pts"] = collect_bone_points(rec)

    # Normalize skirt chains so all columns share the exact same bone count (required by _rebuild_shared_grid)
    skirt_bone_counts = {len(r["orig_bones"]) for r in skirt_recs}
    if len(skirt_bone_counts) != 1 and skirt_recs:
        min_bc = min(skirt_bone_counts)
        for r in skirt_recs:
            r["orig_bones"] = r["orig_bones"][:min_bc]
            r["pts"] = collect_bone_points(r)

    # Rename hair bones -> EzHair_{ci:02d}_{ri:02d}
    for ci, rec in enumerate(hair_recs):
        new_names = []
        for ri, old_bn in enumerate(rec["orig_bones"]):
            new_bn = f"EzHair_{ci:02d}_{ri:02d}"
            b = arm.data.bones[old_bn]
            b.name = new_bn
            new_names.append(new_bn)
        rec["bones"] = new_names

    # Rename skirt bones -> EzSkirt_{ci:02d}_{ri:02d}
    for ci, rec in enumerate(skirt_recs):
        new_names = []
        for ri, old_bn in enumerate(rec["orig_bones"]):
            new_bn = f"EzSkirt_{ci:02d}_{ri:02d}"
            b = arm.data.bones[old_bn]
            b.name = new_bn
            new_names.append(new_bn)
        rec["bones"] = new_names

    # Build vertex-color helper (COLOR_0 RGBA float on POINT domain -> glTF exports exact alpha!)
    def set_vertex_alpha(mesh_obj, alphas: list[float]) -> None:
        ca = mesh_obj.data.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="POINT")
        for i, a in enumerate(alphas):
            a_c = max(0.0, min(1.0, float(a)))
            ca.data[i].color = (a_c, a_c, a_c, a_c)

    # 1) Create SimMesh_Hair (independent 2-rail ribbon strips whose row midpoint == bone[k].head!)
    hair_verts: list[Vector] = []
    hair_faces: list[tuple[int, int, int, int]] = []
    hair_alphas: list[float] = []
    hair_meta = []
    half_w = 0.012
    for ci, rec in enumerate(hair_recs):
        pts = rec["pts"]
        n_rows = len(pts)
        # Choose a consistent horizontal side axis perpendicular to head radial direction
        rad = Vector((pts[0].x - head_world.x, pts[0].y - head_world.y, 0.0))
        if rad.length < 1e-4:
            rad = Vector((0.0, -1.0, 0.0))
        rad.normalize()
        side = Vector((-rad.y, rad.x, 0.0)).normalized()
        row_ids = []
        for ri, p in enumerate(pts):
            vl = len(hair_verts)
            vr = vl + 1
            hair_verts.append(p - side * half_w)
            hair_verts.append(p + side * half_w)
            a = 0.0 if ri == 0 else float(ri) / float(max(1, n_rows - 1))
            hair_alphas.extend([a, a])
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

    # 2) Create SimMesh_Skirt (closed-loop shared grid with 6 columns matching EzSkirt_00..05!)
    # Each column's left/right rail sits halfway between adjacent skirt chains in XZ azimuth.
    skirt_part_spec = None
    if len(skirt_recs) >= 3:
        n_cols = len(skirt_recs)
        n_rows = len(skirt_recs[0]["pts"])
        # Shared boundary rail vertices [col][row] (col=0..n_cols-1, wraps modulo n_cols!)
        grid_verts_bl: list[Vector] = []
        grid_alphas: list[float] = []
        rail_vid = [[0] * n_rows for _ in range(n_cols)]
        for ci in range(n_cols):
            prev_c = (ci - 1) % n_cols
            for ri in range(n_rows):
                p_prev = skirt_recs[prev_c]["pts"][ri]
                p_cur = skirt_recs[ci]["pts"][ri]
                # Place shared rail halfway between neighboring chain bones (slightly outward along radial)
                mid = (p_prev + p_cur) * 0.5
                rail_vid[ci][ri] = len(grid_verts_bl)
                grid_verts_bl.append(mid)
                a = 0.0 if ri == 0 else float(ri) / float(max(1, n_rows - 1))
                grid_alphas.append(a)
        skirt_faces = []
        grid_rows = []
        for ci in range(n_cols):
            next_c = (ci + 1) % n_cols
            col_rows = []
            for ri in range(n_rows):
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
            "cols": n_cols,
            "rows": n_rows,
            "verts": len(grid_verts_bl),
            "tris": len(skirt_faces) * 2,
            "quads": len(skirt_faces),
            "chains": n_cols,
            "bonesPerChain": n_rows - 1,
            "boneCount": sum(len(r["bones"]) for r in skirt_recs),
            "gridVertices": [bl_to_godot(v) for v in grid_verts_bl],
            "gridRows": grid_rows,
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
    body_pts_bl = sample_mat_world_points("Body_00_SKIN")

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
    # Keep radii slightly inside skirt roots so skirt rests outside colliders with 0 initial penetration.
    head_sph_center = [head_g.x, face_pivot[1] + 0.02, face_pivot[2] - 0.025]
    head_sph_r = round(min(face_radii[0] * 0.96, 0.095), 4)
    if skirt_recs:
        skirt_min_r = min(
            math.hypot(r["root_world"].x - hips_world.x, (-r["root_world"].y) - (-hips_world.y))
            for r in skirt_recs
        )
        pelvis_r_z = max(0.042, min(0.068, skirt_min_r * 0.72))
        pelvis_r_x = max(0.075, min(0.115, skirt_min_r * 0.92))
    else:
        pelvis_r_z = 0.065
        pelvis_r_x = 0.105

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

    # Shrink thigh radius safely below skirt rest surface to avoid initial pin-neighbor overlap
    thigh_r_top = round(max(0.046, min(0.064, abs(l_hi.x - r_hi.x) * 0.42)), 4)
    colliders = [
        {"id": "head_cranium", "part": "hair", "type": "sphere", "bone": "Head", "center_rest": [round(x, 4) for x in head_sph_center], "radius": head_sph_r, "use_head_rest_clamp": True},
        {"id": "neck_cap", "part": "hair", "type": "tapered_capsule", "bone_a": "Neck", "bone_b": "Head", "p0_rest": [round(x, 4) for x in neck_g], "p1_rest": [round(x, 4) for x in head_g], "radius_a": 0.042, "radius_b": 0.044},
        {"id": "torso_upper", "part": "all", "type": "box", "bone": "Chest", "center_rest": [round(chest_g.x, 4), round((chest_g.y + neck_g.y) * 0.48, 4), round(chest_g.z, 4)], "half_extents": [0.105, 0.095, 0.068], "pitch_deg": -6.0, "hair_z_bias": -1},
        {"id": "pelvis_box", "part": "skirt", "type": "box", "bone": "Hips", "center_rest": [round(hips_g.x, 4), round((hips_g.y + spine_g.y) * 0.5, 4), round(hips_g.z, 4)], "half_extents": [round(pelvis_r_x, 4), 0.062, round(pelvis_r_z, 4)], "pitch_deg": 0.0},
        {"id": "l_upper_arm", "part": "all", "type": "tapered_capsule", "bone_a": "L_UpperArm", "bone_b": "L_LowerArm", "p0_rest": [round(x, 4) for x in l_sh], "p1_rest": [round(x, 4) for x in l_el], "radius_a": 0.038, "radius_b": 0.031},
        {"id": "l_lower_arm", "part": "all", "type": "tapered_capsule", "bone_a": "L_LowerArm", "bone_b": "L_Hand", "p0_rest": [round(x, 4) for x in l_el], "p1_rest": [round(x, 4) for x in l_ha], "radius_a": 0.030, "radius_b": 0.023},
        {"id": "r_upper_arm", "part": "all", "type": "tapered_capsule", "bone_a": "R_UpperArm", "bone_b": "R_LowerArm", "p0_rest": [round(x, 4) for x in r_sh], "p1_rest": [round(x, 4) for x in r_el], "radius_a": 0.038, "radius_b": 0.031},
        {"id": "r_lower_arm", "part": "all", "type": "tapered_capsule", "bone_a": "R_LowerArm", "bone_b": "R_Hand", "p0_rest": [round(x, 4) for x in r_el], "p1_rest": [round(x, 4) for x in r_ha], "radius_a": 0.030, "radius_b": 0.023},
        {"id": "l_thigh", "part": "skirt", "type": "tapered_capsule", "bone_a": "L_UpperLeg", "bone_b": "L_LowerLeg", "p0_rest": [round(x, 4) for x in l_hi], "p1_rest": [round(x, 4) for x in l_kn], "radius_a": thigh_r_top, "radius_b": 0.042},
        {"id": "r_thigh", "part": "skirt", "type": "tapered_capsule", "bone_a": "R_UpperLeg", "bone_b": "R_LowerLeg", "p0_rest": [round(x, 4) for x in r_hi], "p1_rest": [round(x, 4) for x in r_kn], "radius_a": thigh_r_top, "radius_b": 0.042},
        {"id": "l_calf", "part": "skirt", "type": "tapered_capsule", "bone_a": "L_LowerLeg", "bone_b": "L_Foot", "p0_rest": [round(x, 4) for x in l_kn], "p1_rest": [round(x, 4) for x in l_ft], "radius_a": 0.040, "radius_b": 0.028},
        {"id": "r_calf", "part": "skirt", "type": "tapered_capsule", "bone_a": "R_LowerLeg", "bone_b": "R_Foot", "p0_rest": [round(x, 4) for x in r_kn], "p1_rest": [round(x, 4) for x in r_ft], "radius_a": 0.040, "radius_b": 0.028},
    ]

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
        }
    }
    if skirt_part_spec is not None:
        parts_meta["skirt"] = skirt_part_spec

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
    print(f"BLENDER_OK {slug}: height={manifest['height_m']}m flipped={needs_flip} hair={len(hair_recs)}ch/{parts_meta['hair']['boneCount']}b skirt={skirt_part_spec['chains'] if skirt_part_spec else 0}ch/{skirt_part_spec['boneCount'] if skirt_part_spec else 0}b skin_rgb={skin_rgb} glb={full_glb.stat().st_size/1e6:.2f}MB")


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
            if line.startswith(("BLENDER_OK", "WARN", "CLEARANCE_GUARD", "VITA_BODYSUIT")):
                print(" ", line)

        # Optimize GLB textures for instant web/mobile loading (face/eye 1024px, body/cloth/hair 512px)
        full_glb = WORK_DIR / f"{slug}_ezcloth_full.glb"
        out_glb = ASSETS_DIR / f"{slug}.glb"
        info = bmg.build_tier_glb(full_glb, out_glb, "low")
        print(f"OPTIMIZED {slug}.glb: {full_glb.stat().st_size/1e6:.2f} MB -> {info['file_bytes']/1e6:.2f} MB (est VRAM {info['vram_mb']} MB)")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
