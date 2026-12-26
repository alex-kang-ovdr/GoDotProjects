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


def _split_glb(glb_path: Path) -> tuple[dict, bytearray]:
    raw = glb_path.read_bytes()
    jlen, jtype = struct.unpack_from("<I4s", raw, 12)
    if jtype != b"JSON":
        raise ValueError(f"Missing JSON chunk in {glb_path}")
    gj = json.loads(raw[20 : 20 + jlen].decode("utf-8"))
    b_off = 20 + jlen
    blen, btype = struct.unpack_from("<I4s", raw, b_off)
    if btype != b"BIN\x00":
        raise ValueError(f"Missing BIN chunk in {glb_path}")
    return gj, bytearray(raw[b_off + 8 : b_off + 8 + blen])


def _write_glb_atomic(glb_path: Path, gj: dict, bin_buf: bytearray) -> None:
    jbytes = json.dumps(gj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    jpad = (4 - (len(jbytes) % 4)) % 4
    jchunk = jbytes + (b" " * jpad)
    bpad = (4 - (len(bin_buf) % 4)) % 4
    bchunk = bytes(bin_buf) + (b"\x00" * bpad)
    total = 12 + 8 + len(jchunk) + 8 + len(bchunk)
    out = bytearray()
    out += struct.pack("<III", 0x46546C67, 2, total)
    out += struct.pack("<I4s", len(jchunk), b"JSON") + jchunk
    out += struct.pack("<I4s", len(bchunk), b"BIN\x00") + bchunk
    tmp = glb_path.with_suffix(".glb.tmp")
    tmp.write_bytes(out)
    os.replace(tmp, glb_path)


def _point_penetrates_colliders(pt: np.ndarray, colliders: list[dict], pid: str, margin: float = 0.004) -> bool:
    for c in colliders:
        if c.get("part") not in ("all", pid) or c.get("use_head_rest_clamp"):
            continue
        ct = str(c.get("type", ""))
        if ct == "sphere":
            cp = np.array(c["center_rest"], dtype=np.float64)
            rr = float(c["radius"]) + margin
            if float(np.linalg.norm(pt - cp)) < rr:
                return True
        elif ct in ("tapered_capsule", "capsule"):
            p0 = np.array(c["p0_rest"], dtype=np.float64)
            p1 = np.array(c["p1_rest"], dtype=np.float64)
            ab = p1 - p0
            l2 = float(np.dot(ab, ab))
            u = 0.0 if l2 < 1e-10 else max(0.0, min(1.0, float(np.dot(pt - p0, ab)) / l2))
            if ct == "tapered_capsule":
                rr = float(c["radius_a"]) * (1.0 - u) + float(c["radius_b"]) * u + margin
            else:
                rr = float(c.get("radius", c.get("radius_a", 0.0))) + margin
            if float(np.linalg.norm(pt - (p0 + ab * u))) < rr:
                return True
        elif ct == "box":
            cc = np.array(c["center_rest"], dtype=np.float64)
            he = np.array(c["half_extents"], dtype=np.float64)
            rel = pt - cc
            pitch = float(c.get("pitch_deg", 0.0))
            if abs(pitch) > 1e-5:
                ang = math.radians(-pitch)
                ca, sa = math.cos(ang), math.sin(ang)
                lp = np.array([rel[0], ca * rel[1] - sa * rel[2], sa * rel[1] + ca * rel[2]], dtype=np.float64)
            else:
                lp = rel
            if (
                abs(lp[0]) < he[0] + margin
                and abs(lp[1]) < he[1] + margin
                and abs(lp[2]) < he[2] + margin
            ):
                return True
    return False


def _walk_ribbon_edges(cands_by_row: list[list[tuple[int, int]]], adj_edges: set[tuple[int, int]], path: list[tuple[int, int]], used: set[int]) -> bool:
    if len(path) == len(cands_by_row):
        return True
    for a, b in cands_by_row[len(path)]:
        if a in used or b in used:
            continue
        if path:
            pa, pb = path[-1]
            ea, eb = (pa, a) if pa < a else (a, pa)
            ea2, eb2 = (pb, b) if pb < b else (b, pb)
            fa, fb = (pa, b) if pa < b else (b, pa)
            fa2, fb2 = (pb, a) if pb < a else (a, pb)
            if (ea, eb) in adj_edges and (ea2, eb2) in adj_edges:
                edge = (a, b)
            elif (fa, fb) in adj_edges and (fa2, fb2) in adj_edges:
                edge = (b, a)
            else:
                continue
        else:
            edge = (a, b)
        used.add(edge[0])
        used.add(edge[1])
        path.append(edge)
        if _walk_ribbon_edges(cands_by_row, adj_edges, path, used):
            return True
        path.pop()
        used.remove(edge[0])
        used.remove(edge[1])
    return False


def widen_hair_simmesh(glb_path: Path, ez_path: Path, slug: str) -> None:
    """Widen narrow SimMesh hair ribbons to cover wide rendered hair cards."""
    gj, bin_buf = _split_glb(glb_path)
    ez = json.loads(ez_path.read_text(encoding="utf-8"))
    parts = ez.get("parts", {})
    hair_pids = [pid for pid in parts if any(k in pid.lower() for k in ("hair", "bang", "curl"))]
    if not hair_pids:
        return

    nodes = gj.get("nodes", [])
    meshes = gj.get("meshes", [])
    skins = gj.get("skins", [])
    by_name, world_mats = compute_world_mats(gj)
    colliders = ez.get("colliders", [])
    glb_dirty = False
    ez_dirty = False

    def _edge_key(a: int, b: int) -> tuple[int, int]:
        return (a, b) if a < b else (b, a)

    for pid in hair_pids:
        pspec = parts[pid]
        sim_name = str(pspec.get("simMeshNode", "SimMesh_" + pid.capitalize()))
        prefix = str(pspec.get("bonePrefix", "EzHair_"))
        sim_ni = by_name.get(sim_name)
        if sim_ni is None or "mesh" not in nodes[sim_ni]:
            continue
        Wsim = world_mats[sim_ni]
        Wsim_inv = np.linalg.inv(Wsim)
        sim_mesh = meshes[nodes[sim_ni]["mesh"]]

        # Read all SimMesh vertices and record exact binary write offsets
        pos_entries: list[tuple[int, int, int, int]] = []  # (acc_idx, byte_off, local_idx, stride)
        pos_local_list: list[np.ndarray] = []
        raw_tris: list[np.ndarray] = []
        v_off = 0
        for prim in sim_mesh.get("primitives", []):
            attrs = prim.get("attributes", {})
            if "POSITION" not in attrs:
                continue
            acc_idx = attrs["POSITION"]
            acc = gj["accessors"][acc_idx]
            if acc.get("componentType") != 5126 or acc.get("type") != "VEC3":
                continue
            bv = gj["bufferViews"][acc["bufferView"]]
            base_off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
            stride = bv.get("byteStride", 0) or 12
            p_loc = _read_glb_accessor(gj, bin_buf, acc_idx).astype(np.float64)
            pos_local_list.append(p_loc)
            for li in range(len(p_loc)):
                pos_entries.append((acc_idx, base_off + li * stride, li, stride))
            if "indices" in prim:
                idx = _read_glb_accessor(gj, bin_buf, prim["indices"]).astype(np.int64).reshape(-1, 3) + v_off
                raw_tris.append(idx)
            v_off += len(p_loc)
        if not pos_local_list or not raw_tris:
            continue
        pos_local = np.vstack(pos_local_list)
        pos_w = (Wsim[:3, :3] @ pos_local.T).T + Wsim[:3, 3]
        tris = np.vstack(raw_tris)

        # Weld coincident positions (0.1mm) for topology discovery & synchronized writes
        key_map: dict[tuple[int, int, int], int] = {}
        weld_pos: list[np.ndarray] = []
        weld_members: list[list[int]] = []
        raw_to_weld = np.zeros(len(pos_w), dtype=np.int64)
        for vi, p in enumerate(pos_w):
            k = (int(round(p[0] * 10000.0)), int(round(p[1] * 10000.0)), int(round(p[2] * 10000.0)))
            wi = key_map.get(k)
            if wi is None:
                wi = len(weld_pos)
                key_map[k] = wi
                weld_pos.append(p.copy())
                weld_members.append([])
            weld_members[wi].append(vi)
            raw_to_weld[vi] = wi
        weld_pts = np.array(weld_pos, dtype=np.float64)
        adj_edges: set[tuple[int, int]] = set()
        edge_centers: dict[tuple[int, int], np.ndarray] = {}
        for tri in tris:
            w0, w1, w2 = int(raw_to_weld[tri[0]]), int(raw_to_weld[tri[1]]), int(raw_to_weld[tri[2]])
            for a, b in ((w0, w1), (w1, w2), (w2, w0)):
                if a != b:
                    ek = _edge_key(a, b)
                    if ek not in adj_edges:
                        adj_edges.add(ek)
                        edge_centers[ek] = 0.5 * (weld_pts[a] + weld_pts[b])

        # Discover chains matching bonePrefix
        chains: dict[int, list[tuple[int, str, int]]] = {}
        for ni, nd in enumerate(nodes):
            bn = nd.get("name", "")
            if not bn.startswith(prefix):
                continue
            segs = bn[len(prefix) :].split("_")
            if len(segs) >= 2 and segs[0].isdigit() and segs[1].isdigit():
                chains.setdefault(int(segs[0]), []).append((int(segs[1]), bn, ni))
        if not chains:
            continue
        sorted_cids = sorted(chains.keys())
        for cid in sorted_cids:
            chains[cid].sort()
        bone_to_chain = {bn: cid for cid in sorted_cids for _, bn, _ in chains[cid]}

        # Dominant-chain rendered vertex ownership (prevents neighbor bleed on dense strands)
        chain_rpts: dict[int, list[np.ndarray]] = {cid: [] for cid in sorted_cids}
        cid_to_slot = {cid: i for i, cid in enumerate(sorted_cids)}
        for ni, nd in enumerate(nodes):
            if "mesh" not in nd or "skin" not in nd:
                continue
            if "simmesh" in str(nd.get("name", "")).lower():
                continue
            jnames = [nodes[j].get("name", "") for j in skins[nd["skin"]]["joints"]]
            rel_j = {ji: cid_to_slot[bone_to_chain[jn]] for ji, jn in enumerate(jnames) if jn in bone_to_chain}
            if not rel_j:
                continue
            Wm = world_mats[ni]
            for prim in meshes[nd["mesh"]].get("primitives", []):
                attrs = prim.get("attributes", {})
                if "JOINTS_0" not in attrs or "WEIGHTS_0" not in attrs or "POSITION" not in attrs:
                    continue
                pv = _read_glb_accessor(gj, bin_buf, attrs["POSITION"]).astype(np.float64)
                j0 = _read_glb_accessor(gj, bin_buf, attrs["JOINTS_0"])
                w0 = _read_glb_accessor(gj, bin_buf, attrs["WEIGHTS_0"]).astype(np.float64)
                n_v = len(pv)
                # Fast sparse mask of vertices influenced by any hair bone in this part
                rel_set = set(rel_j.keys())
                has_any = np.zeros(n_v, dtype=bool)
                for k in range(4):
                    col_j = j0[:, k]
                    for ji in rel_set:
                        has_any |= (col_j == ji) & (w0[:, k] > 0.0)
                if not np.any(has_any):
                    continue
                sel_idx = np.nonzero(has_any)[0]
                mat = np.zeros((len(sel_idx), len(sorted_cids)), dtype=np.float64)
                j_sel = j0[sel_idx]
                w_sel = w0[sel_idx]
                for k in range(4):
                    for ji, slot in rel_j.items():
                        m = j_sel[:, k] == ji
                        if np.any(m):
                            mat[m, slot] += w_sel[m, k]
                best_slot = np.argmax(mat, axis=1)
                best_w = mat[np.arange(len(sel_idx)), best_slot]
                keep = best_w >= 0.45
                if not np.any(keep):
                    continue
                pw = (Wm[:3, :3] @ pv[sel_idx[keep]].T).T + Wm[:3, 3]
                bs = best_slot[keep]
                for slot in np.unique(bs):
                    cid = sorted_cids[int(slot)]
                    chain_rpts[cid].append(pw[bs == slot])

        # Match each chain's ribbon rows (gridRows direct mapping vs edge-walk discovery)
        grid_rows = pspec.get("gridRows")
        grid_verts = pspec.get("gridVertices")
        use_grid = isinstance(grid_rows, list) and isinstance(grid_verts, list) and len(grid_rows) == len(sorted_cids)
        grid_pts_np = np.array(grid_verts, dtype=np.float64) if use_grid else None

        def _nearest_weld(pt: np.ndarray, tol: float = 0.0015) -> int:
            d = np.linalg.norm(weld_pts - pt, axis=1)
            idx_m = int(np.argmin(d))
            return idx_m if float(d[idx_m]) <= tol else -1

        def _probe_chain_extent(origin: np.ndarray, s_dir: np.ndarray, t_dir: np.ndarray, n_dir: np.ndarray, raw_w: float, rpts: np.ndarray) -> float:
            w = min(raw_w, 0.068)
            while w > 0.0035:
                p_try = origin + s_dir * w
                diffs = rpts - p_try
                d2 = np.einsum("ij,ij->i", diffs, diffs)
                err = diffs[int(np.argmin(d2))]
                if (
                    abs(float(np.dot(err, s_dir))) <= 0.010
                    and abs(float(np.dot(err, t_dir))) <= 0.018
                    and abs(float(np.dot(err, n_dir))) <= 0.035
                ):
                    break
                w *= 0.88
            return max(0.0030, w)

        max_before = 0.0
        max_after = 0.0
        widened_chains = 0
        part_modified = False
        new_weld_pos: dict[int, np.ndarray] = {}
        new_grid_pos: dict[int, list[float]] = {}

        for ci_slot, cid in enumerate(sorted_cids):
            b_list = chains[cid]
            if len(b_list) < 2 or not chain_rpts[cid]:
                continue
            rpts = np.vstack(chain_rpts[cid])
            if len(rpts) < 4:
                continue
            b_pos = np.array([world_mats[ni][:3, 3] for _, _, ni in b_list], dtype=np.float64)
            n_bones = len(b_list)

            row_pairs: list[tuple[int, int]] = []
            g_pairs: list[tuple[int, int]] | None = None
            if use_grid:
                raw_rows = grid_rows[ci_slot]
                if len(raw_rows) != n_bones + 1:
                    continue
                ok = True
                g_pairs = []
                for gr in raw_rows:
                    gl, gr_i = int(gr[0]), int(gr[1])
                    wl = _nearest_weld(grid_pts_np[gl])
                    wr = _nearest_weld(grid_pts_np[gr_i])
                    if wl < 0 or wr < 0 or wl == wr:
                        ok = False
                        break
                    row_pairs.append((wl, wr))
                    g_pairs.append((gl, gr_i))
                if not ok:
                    continue
            else:
                cands_by_row: list[list[tuple[int, int]]] = []
                ok = True
                for ri in range(n_bones + 1):
                    bp = b_pos[min(ri, n_bones - 1)]
                    is_tip = ri == n_bones
                    cands: list[tuple[float, tuple[int, int]]] = []
                    for ek, ctr in edge_centers.items():
                        d2 = float(np.dot(ctr - bp, ctr - bp))
                        if not is_tip and d2 > 0.0015 * 0.0015:
                            continue
                        if is_tip:
                            b_dir = bp - b_pos[max(0, ri - 2)]
                            bn_l = float(np.linalg.norm(b_dir))
                            if bn_l > 1e-6:
                                b_dir = b_dir / bn_l
                                dv = ctr - bp
                                dn_l = float(np.linalg.norm(dv))
                                if dn_l < 1e-5 or float(np.dot(dv / dn_l, b_dir)) < 0.2:
                                    continue
                                d2 += (1.0 - float(np.dot(dv / dn_l, b_dir))) * 0.01
                            if d2 > 0.14 * 0.14:
                                continue
                        cands.append((d2, ek))
                    if not cands:
                        ok = False
                        break
                    cands.sort(key=lambda x: x[0])
                    cands_by_row.append([ek for _, ek in cands[:12]])
                if not ok:
                    continue
                used: set[int] = set()
                if not _walk_ribbon_edges(cands_by_row, adj_edges, row_pairs, used):
                    continue

            # Measure & compute widened symmetric half-widths per row
            row_mids = []
            row_sides = []
            row_orig_hw = []
            for wl, wr in row_pairs:
                pl, pr = weld_pts[wl], weld_pts[wr]
                mid = 0.5 * (pl + pr)
                sv = pr - pl
                sl = float(np.linalg.norm(sv))
                if sl < 1e-6:
                    row_mids = []
                    break
                row_mids.append(mid)
                row_sides.append(sv / sl)
                row_orig_hw.append(0.5 * sl)
            if not row_mids:
                continue

            chain_max_before = max(row_orig_hw) * 2000.0
            max_before = max(max_before, chain_max_before)
            new_hws = row_orig_hw[:]
            for ri in range(len(row_pairs)):
                mid = row_mids[ri]
                s_ri = row_sides[ri]
                hw_orig = row_orig_hw[ri]
                t_ri = row_mids[min(ri + 1, len(row_mids) - 1)] - row_mids[max(0, ri - 1)]
                t_l = float(np.linalg.norm(t_ri))
                t_ri = t_ri / t_l if t_l > 1e-6 else np.array([0.0, -1.0, 0.0], dtype=np.float64)
                n_ri = np.cross(s_ri, t_ri)
                n_l = float(np.linalg.norm(n_ri))
                n_ri = n_ri / n_l if n_l > 1e-6 else np.array([0.0, 0.0, 1.0], dtype=np.float64)
                seg_len = (
                    float(np.linalg.norm(row_mids[min(ri + 1, len(row_mids) - 1)] - row_mids[ri]))
                    if ri < len(row_mids) - 1
                    else float(np.linalg.norm(row_mids[ri] - row_mids[ri - 1]))
                )
                u_win = max(seg_len * (0.45 if ri in (0, len(row_pairs) - 1) else 0.65), 0.018)
                ra = (rpts - mid) @ t_ri
                rmask = np.abs(ra) <= u_win
                if int(np.sum(rmask)) < 4:
                    new_hws[ri] = hw_orig
                    continue
                row_rpts = rpts[rmask]
                s_lat = (row_rpts - mid) @ s_ri
                raw_neg = max(0.0, float(-np.percentile(s_lat, 4)))
                raw_pos = max(0.0, float(np.percentile(s_lat, 96)))
                w_neg = _probe_chain_extent(mid, -s_ri, t_ri, n_ri, raw_neg, rpts)
                w_pos = _probe_chain_extent(mid, s_ri, t_ri, n_ri, raw_pos, rpts)
                hw_avg = 0.5 * (w_neg + w_pos)
                w_min = min(w_neg, w_pos)
                asym_allow = 0.016 if w_min >= 0.018 else 0.010
                hw = min(hw_avg, w_min + asym_allow)
                if ri == 0:
                    hw = min(hw, 0.042)
                hw = max(hw_orig, min(0.064, hw))
                new_hws[ri] = hw

            if len(new_hws) >= 3:
                sm_hws = new_hws[:]
                for ri in range(1, len(new_hws) - 1):
                    sm_hws[ri] = max(row_orig_hw[ri], 0.2 * new_hws[ri - 1] + 0.6 * new_hws[ri] + 0.2 * new_hws[ri + 1])
                new_hws = sm_hws

            # Guard against body collider penetration
            for ri in range(len(row_pairs)):
                mid = row_mids[ri]
                s_ri = row_sides[ri]
                hw_orig = row_orig_hw[ri]
                hw = new_hws[ri]
                while hw > hw_orig + 1e-4:
                    pl_t = mid - s_ri * hw
                    pr_t = mid + s_ri * hw
                    if not (
                        _point_penetrates_colliders(pl_t, colliders, pid, 0.004)
                        or _point_penetrates_colliders(pr_t, colliders, pid, 0.004)
                    ):
                        break
                    hw = max(hw_orig, hw * 0.88)
                new_hws[ri] = hw

            chain_max_after = max(new_hws) * 2000.0
            max_after = max(max_after, chain_max_after)
            if chain_max_after > chain_max_before + 0.5:
                widened_chains += 1
            for ri, (wl, wr) in enumerate(row_pairs):
                hw = new_hws[ri]
                if hw <= row_orig_hw[ri] + 1e-5:
                    continue
                pl_new = row_mids[ri] - row_sides[ri] * hw
                pr_new = row_mids[ri] + row_sides[ri] * hw
                new_weld_pos[wl] = pl_new
                new_weld_pos[wr] = pr_new
                if g_pairs is not None:
                    gl, gr_i = g_pairs[ri]
                    new_grid_pos[gl] = [round(float(pl_new[0]), 6), round(float(pl_new[1]), 6), round(float(pl_new[2]), 6)]
                    new_grid_pos[gr_i] = [round(float(pr_new[0]), 6), round(float(pr_new[1]), 6), round(float(pr_new[2]), 6)]
                part_modified = True

        if part_modified:
            touched_accs: set[int] = set()
            for wi, p_w_new in new_weld_pos.items():
                p_loc_new = (Wsim_inv[:3, :3] @ p_w_new) + Wsim_inv[:3, 3]
                vals = struct.pack("<fff", float(p_loc_new[0]), float(p_loc_new[1]), float(p_loc_new[2]))
                for vi in weld_members[wi]:
                    acc_idx, byte_off, _li, _stride = pos_entries[vi]
                    bin_buf[byte_off : byte_off + 12] = vals
                    touched_accs.add(acc_idx)
            for acc_idx in touched_accs:
                arr = _read_glb_accessor(gj, bin_buf, acc_idx).astype(np.float64)
                gj["accessors"][acc_idx]["min"] = [float(x) for x in np.min(arr, axis=0)]
                gj["accessors"][acc_idx]["max"] = [float(x) for x in np.max(arr, axis=0)]
            if use_grid and new_grid_pos:
                for gi, xyz in new_grid_pos.items():
                    grid_verts[gi] = xyz
                ez_dirty = True
            glb_dirty = True
        print(
            f"RESEARCH_HAIR_WIDEN {slug}.{pid}: chains={len(sorted_cids)} widened={widened_chains} "
            f"max_w_before={max_before:.1f}mm -> after={max_after:.1f}mm"
        )

    if glb_dirty:
        _write_glb_atomic(glb_path, gj, bin_buf)
    if ez_dirty:
        write_json_atomic(ez_path, ez)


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
        widen_hair_simmesh(dst_glb, dst_ez, slug)
        build_thumb(slug, dst_thumb)

        gj = parse_glb_json(dst_glb)
        ez = json.loads(dst_ez.read_text(encoding="utf-8"))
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
