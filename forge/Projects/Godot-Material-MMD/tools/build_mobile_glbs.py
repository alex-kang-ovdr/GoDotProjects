"""Build dual-tier optimized EzCloth GLBs (<slug>_ezcloth_low.glb and _high.glb)
for all 61 characters without modifying geometry, skins, joints, or animations.

Low tier (mobile/default):
  - Face/eye textures (or models with <=8 textures): cap 1024px
  - Secondary non-face/eye textures (when >8 textures): cap 512px
  - Opaque RGB -> JPEG q=82 (optimize)
  - Transparent RGBA -> PNG (optimize, compress_level=9)

High tier (desktop/optional):
  - All textures: cap 2048px (shrinks 4K -> crisp 2K)
  - Opaque RGB -> JPEG q=91 (optimize)
  - Transparent RGBA -> PNG (optimize, compress_level=9)
"""
from __future__ import annotations

import io
import json
import os
import re
import shutil
import struct
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import numpy as np
from PIL import Image

FACE_EYE_MAT_RE = re.compile(
    r"(face|eye|iris|sclera|brow|lash|mouth|lip|tooth|teeth|tongue|颜|顔|顏|脸|面|目|瞳|白目|睫|眉|口|舌|齿|歯)",
    re.IGNORECASE,
)


def parse_glb(path: Path) -> tuple[dict, bytes]:
    data = path.read_bytes()
    if len(data) < 20 or data[:4] != b"glTF":
        raise ValueError(f"Not a valid GLB: {path}")
    jlen = struct.unpack_from("<I", data, 12)[0]
    jtype = data[16:20]
    if jtype != b"JSON":
        raise ValueError(f"Missing JSON chunk in {path}")
    jchunk = json.loads(data[20 : 20 + jlen].decode("utf-8"))
    bin_off = 20 + jlen
    bin_data = b""
    if bin_off + 8 <= len(data):
        blen = struct.unpack_from("<I", data, bin_off)[0]
        bin_data = data[bin_off + 8 : bin_off + 8 + blen]
    return jchunk, bin_data


def pack_glb(jchunk: dict, bin_data: bytes) -> bytes:
    jbytes = json.dumps(jchunk, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    jpad = (4 - (len(jbytes) % 4)) % 4
    jbytes += b" " * jpad
    bpad = (4 - (len(bin_data) % 4)) % 4
    bin_padded = bin_data + b"\x00" * bpad
    total = 12 + 8 + len(jbytes) + 8 + len(bin_padded)
    header = struct.pack("<4sII", b"glTF", 2, total)
    jc = struct.pack("<I4s", len(jbytes), b"JSON") + jbytes
    bc = struct.pack("<I4s", len(bin_padded), b"BIN\x00") + bin_padded
    return header + jc + bc


def collect_face_eye_image_indices(jchunk: dict) -> set[int]:
    textures = jchunk.get("textures", [])
    out: set[int] = set()
    for mat in jchunk.get("materials", []):
        name = str(mat.get("name", ""))
        if not FACE_EYE_MAT_RE.search(name):
            continue
        pbr = mat.get("pbrMetallicRoughness", {})
        for key in ("baseColorTexture", "metallicRoughnessTexture"):
            ti = (pbr.get(key) or {}).get("index")
            if ti is not None and 0 <= ti < len(textures):
                src = textures[ti].get("source")
                if src is not None:
                    out.add(int(src))
        for key in ("normalTexture", "occlusionTexture", "emissiveTexture"):
            ti = (mat.get(key) or {}).get("index")
            if ti is not None and 0 <= ti < len(textures):
                src = textures[ti].get("source")
                if src is not None:
                    out.add(int(src))
    return out


def is_image_opaque(im: Image.Image) -> bool:
    if im.mode not in ("RGBA", "LA", "PA"):
        return True
    alpha = im.getchannel("A")
    lo, _hi = alpha.getextrema()
    return lo >= 250


def reencode_image(raw: bytes, max_dim: int, jpeg_q: int) -> tuple[bytes, str, int, int, bool]:
    with Image.open(io.BytesIO(raw)) as im:
        im.load()
        if im.mode == "P":
            im = im.convert("RGBA" if "transparency" in im.info else "RGB")
        opaque = is_image_opaque(im)
        w, h = im.size
        if max(w, h) > max_dim:
            scale = max_dim / float(max(w, h))
            nw = max(1, int(round(w * scale)))
            nh = max(1, int(round(h * scale)))
            im = im.resize((nw, nh), Image.Resampling.LANCZOS)
            w, h = nw, nh
        buf = io.BytesIO()
        if opaque:
            if im.mode != "RGB":
                im = im.convert("RGB")
            im.save(buf, format="JPEG", quality=jpeg_q, optimize=True)
            return buf.getvalue(), "image/jpeg", w, h, True
        if im.mode != "RGBA":
            im = im.convert("RGBA")
        im.save(buf, format="PNG", optimize=True, compress_level=9)
        return buf.getvalue(), "image/png", w, h, False


def build_tier_glb(src_path: Path, dst_path: Path, tier: str) -> dict:
    jchunk, bin_data = parse_glb(src_path)
    images = jchunk.get("images", [])
    bvs = jchunk.get("bufferViews", [])
    if not images:
        tmp = dst_path.with_suffix(".tmp")
        shutil.copy2(src_path, tmp)
        os.replace(tmp, dst_path)
        return {"file_bytes": dst_path.stat().st_size, "vram_mb": 0.0, "img_cnt": 0}

    face_eye_imgs = collect_face_eye_image_indices(jchunk)
    img_bvs = {int(im["bufferView"]): i for i, im in enumerate(images) if "bufferView" in im}

    # Re-encode each image once.
    encoded: dict[int, tuple[bytes, str, int, int]] = {}
    vram_bytes = 0.0
    for ii, im in enumerate(images):
        if "bufferView" not in im:
            continue
        bvi = int(im["bufferView"])
        bv = bvs[bvi]
        off = int(bv.get("byteOffset", 0))
        ln = int(bv.get("byteLength", 0))
        raw = bin_data[off : off + ln]
        if tier == "low":
            if len(images) <= 8 or ii in face_eye_imgs:
                max_dim = 1024
            else:
                max_dim = 512
            jpeg_q = 82
        else:
            max_dim = 2048
            jpeg_q = 91
        new_bytes, mime, w, h, _op = reencode_image(raw, max_dim=max_dim, jpeg_q=jpeg_q)
        encoded[ii] = (new_bytes, mime, w, h)
        # Approximate RGBA8 + mipmaps VRAM footprint
        vram_bytes += float(w) * float(h) * 4.0 * 1.3333

    # Rebuild BIN chunk keeping all non-image bufferViews byte-exact and 4-byte aligned.
    new_bin = bytearray()
    new_bvs = json.loads(json.dumps(bvs))
    new_images = json.loads(json.dumps(images))
    for bvi, bv in enumerate(bvs):
        if bvi in img_bvs:
            ii = img_bvs[bvi]
            payload, mime, _w, _h = encoded[ii]
            new_images[ii]["mimeType"] = mime
        else:
            off = int(bv.get("byteOffset", 0))
            ln = int(bv.get("byteLength", 0))
            payload = bin_data[off : off + ln]
        pad = (4 - (len(new_bin) % 4)) % 4
        if pad:
            new_bin.extend(b"\x00" * pad)
        new_bvs[bvi]["byteOffset"] = len(new_bin)
        new_bvs[bvi]["byteLength"] = len(payload)
        new_bin.extend(payload)

    new_j = json.loads(json.dumps(jchunk))
    new_j["bufferViews"] = new_bvs
    new_j["images"] = new_images
    if new_j.get("buffers"):
        new_j["buffers"][0]["byteLength"] = len(new_bin)

    glb_bytes = pack_glb(new_j, bytes(new_bin))
    tmp = dst_path.with_suffix(".tmp")
    tmp.write_bytes(glb_bytes)
    os.replace(tmp, dst_path)
    return {
        "file_bytes": len(glb_bytes),
        "vram_mb": round(vram_bytes / 1048576.0, 2),
        "img_cnt": len(images),
    }


def process_one(slug: str, assets_root: Path) -> dict:
    ad = assets_root / "assets" / slug
    ez_src = ad / f"{slug}_ezcloth.glb"
    base_src = ad / f"{slug}.glb"
    src = ez_src if ez_src.is_file() else base_src
    if not src.is_file():
        raise FileNotFoundError(f"Missing GLB for {slug}: {src}")
    stem = f"{slug}_ezcloth" if src == ez_src else slug
    low_dst = ad / f"{stem}_low.glb"
    high_dst = ad / f"{stem}_high.glb"
    orig_bytes = src.stat().st_size

    # Compute original VRAM quickly
    jc, bd = parse_glb(src)
    bvs = jc.get("bufferViews", [])
    orig_vram = 0.0
    for im in jc.get("images", []):
        bvi = im.get("bufferView")
        if bvi is None:
            continue
        bv = bvs[bvi]
        raw = bd[bv.get("byteOffset", 0) : bv.get("byteOffset", 0) + bv.get("byteLength", 0)]
        try:
            with Image.open(io.BytesIO(raw)) as pil:
                orig_vram += float(pil.size[0]) * float(pil.size[1]) * 4.0 * 1.3333
        except Exception:
            pass

    high_info = build_tier_glb(src, high_dst, "high")
    low_info = build_tier_glb(src, low_dst, "low")
    return {
        "slug": slug,
        "glb_low_rel": f"assets/{slug}/{low_dst.name}",
        "glb_high_rel": f"assets/{slug}/{high_dst.name}",
        "orig_bytes": orig_bytes,
        "glb_low_bytes": low_info["file_bytes"],
        "glb_high_bytes": high_info["file_bytes"],
        "orig_vram_mb": round(orig_vram / 1048576.0, 2),
        "high_vram_mb": high_info["vram_mb"],
        "low_vram_mb": low_info["vram_mb"],
        "img_cnt": low_info["img_cnt"],
    }


def write_json_atomic(path: Path, data: dict) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def main() -> int:
    assets_root = Path(os.environ.get("MMD_ASSETS_ROOT", r"D:\Github\output\godot-material-mmd"))
    repo_root = Path(__file__).resolve().parents[1]
    spec_path = assets_root / "shot_spec.json"
    cman_path = repo_root / "data" / "characters_manifest.json"
    cap_metrics_path = assets_root / "captures" / "metrics.json"
    web_metrics_path = repo_root.parents[2] / "hub" / "web" / "user" / "Experiments" / "Godot-Material-MMD" / "data" / "metrics.json"

    only = set()
    if "--only" in sys.argv:
        idx = sys.argv.index("--only")
        only = {s.strip() for s in sys.argv[idx + 1].split(",") if s.strip()}

    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    slugs = [c["slug"] for c in spec["characters"] if (not only or c["slug"] in only)]
    print(f"Building dual-tier GLBs (low + high) for {len(slugs)} characters...")

    results: dict[str, dict] = {}
    errors: list[str] = []
    with ThreadPoolExecutor(max_workers=min(8, max(2, os.cpu_count() or 4))) as ex:
        futs = {ex.submit(process_one, s, assets_root): s for s in slugs}
        for fut in as_completed(futs):
            s = futs[fut]
            try:
                r = fut.result()
                results[s] = r
                print(
                    f"  OK {s:18s}: orig={r['orig_bytes']/1048576:5.2f}MB ({r['orig_vram_mb']:5.1f}MB VRAM) "
                    f"-> high={r['glb_high_bytes']/1048576:5.2f}MB ({r['high_vram_mb']:5.1f}MB) "
                    f"-> low={r['glb_low_bytes']/1048576:5.2f}MB ({r['low_vram_mb']:5.1f}MB)"
                )
            except Exception as exc:
                errors.append(f"{s}: {exc}")
                print(f"  ERR {s}: {exc}")

    if errors:
        print(f"ERRORS ({len(errors)}):", errors)
        return 1

    # Update manifests & metrics atomically
    def patch_entries(items: list[dict]):
        for ch in items:
            r = results.get(ch["slug"])
            if not r:
                continue
            ch["glb_low_rel"] = r["glb_low_rel"]
            ch["glb_high_rel"] = r["glb_high_rel"]
            ch["glb_low_bytes"] = r["glb_low_bytes"]
            ch["glb_high_bytes"] = r["glb_high_bytes"]

    patch_entries(spec["characters"])
    write_json_atomic(spec_path, spec)

    cman = json.loads(cman_path.read_text(encoding="utf-8"))
    patch_entries(cman["characters"])
    write_json_atomic(cman_path, cman)

    for mp in (cap_metrics_path, web_metrics_path):
        if mp.is_file():
            m = json.loads(mp.read_text(encoding="utf-8"))
            patch_entries(m["characters"])
            write_json_atomic(mp, m)

    rows = list(results.values())
    orig_mb = np.array([r["orig_bytes"] / 1048576 for r in rows])
    high_mb = np.array([r["glb_high_bytes"] / 1048576 for r in rows])
    low_mb = np.array([r["glb_low_bytes"] / 1048576 for r in rows])
    ovram = np.array([r["orig_vram_mb"] for r in rows])
    hvram = np.array([r["high_vram_mb"] for r in rows])
    lvram = np.array([r["low_vram_mb"] for r in rows])
    print("\n=== SUMMARY ===")
    print(f"  GLB orig: sum={orig_mb.sum():.1f}MB med={np.median(orig_mb):.2f}MB max={orig_mb.max():.2f}MB")
    print(f"  GLB high: sum={high_mb.sum():.1f}MB med={np.median(high_mb):.2f}MB max={high_mb.max():.2f}MB ({100*(1-high_mb.sum()/orig_mb.sum()):.1f}% smaller)")
    print(f"  GLB low : sum={low_mb.sum():.1f}MB med={np.median(low_mb):.2f}MB max={low_mb.max():.2f}MB ({100*(1-low_mb.sum()/orig_mb.sum()):.1f}% smaller)")
    print(f"  VRAM orig: sum={ovram.sum():.1f}MB med={np.median(ovram):.1f}MB max={ovram.max():.1f}MB")
    print(f"  VRAM high: sum={hvram.sum():.1f}MB med={np.median(hvram):.1f}MB max={hvram.max():.1f}MB ({100*(1-hvram.sum()/max(1e-6,ovram.sum())):.1f}% smaller)")
    print(f"  VRAM low : sum={lvram.sum():.1f}MB med={np.median(lvram):.1f}MB max={lvram.max():.1f}MB ({100*(1-lvram.sum()/max(1e-6,ovram.sum())):.1f}% smaller)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
