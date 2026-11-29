#!/usr/bin/env python3
"""Extract FF5 Pixel Remaster visual & audio assets from APK into artifacts/ff5/assets/.

Zero external dependencies (Python 3.13 stdlib only):
  - Uncompressed Unity Texture2D (RGBA32/RGB24/ARGB32/BGRA32/Alpha8) -> standard .png (Y-flipped)
  - GPU-compressed Texture2D (ETC2/ASTC) -> standard .ktx (KTX1 64-byte header)
  - Field object animation metadata (TextAsset anim_info) -> alongside PNGs
  - SEAD Audio containers -> audio/se/*.sab (sabf) & audio/bgm/*.mab (mabf)
"""

from __future__ import annotations

import argparse
import collections
import json
import struct
import time
import zipfile
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from unityfs_core import (
    DEFAULT_APK_PATH,
    decompress_unityfs,
    parse_serialized_file,
    parse_text_asset,
    parse_texture2d,
    texture_to_png,
)

# Unity TextureFormat -> OpenGL internalFormat for KTX1 wrapper
KTX_GL_INTERNAL_FORMAT: Dict[int, int] = {
    34: 0x8D64,  # ETC_RGB4
    45: 0x9274,  # ETC2_RGB
    46: 0x9276,  # ETC2_RGBA1
    47: 0x9278,  # ETC2_RGBA8
    48: 0x93B0,  # ASTC_RGB_4x4 / ASTC_4x4
    49: 0x93B2,  # ASTC_5x5
    50: 0x93B4,  # ASTC_6x6
    51: 0x93B7,  # ASTC_8x8
    52: 0x93BB,  # ASTC_10x10
    53: 0x93BD,  # ASTC_12x12
    54: 0x93B0,  # ASTC_RGBA_4x4
    55: 0x93B2,  # ASTC_RGBA_5x5
    56: 0x93B4,  # ASTC_RGBA_6x6
    57: 0x93B7,  # ASTC_RGBA_8x8
    58: 0x93BB,  # ASTC_RGBA_10x10
    59: 0x93BD,  # ASTC_RGBA_12x12
}


def wrap_ktx1(width: int, height: int, internal_fmt: int, raw_data: bytes) -> bytes:
    """Wrap GPU-compressed mip0 texture bytes into a valid KTX1 container."""
    ident = b"\xabKTX 11\xbb\r\n\x1a\n"
    hdr = struct.pack(
        "<13I",
        0x04030201,  # endianness
        0,  # glType (compressed)
        1,  # glTypeSize
        0,  # glFormat (compressed)
        internal_fmt,  # glInternalFormat
        0x1908,  # glBaseInternalFormat (GL_RGBA)
        width,
        height,
        0,  # pixelDepth
        0,  # numberOfArrayElements
        1,  # numberOfFaces
        1,  # numberOfMipmapLevels
        0,  # bytesOfKeyValueData
    )
    return ident + hdr + struct.pack("<I", len(raw_data)) + raw_data


def safe_name(s: str) -> str:
    return "".join(c if c.isalnum() or c in "._-" else "_" for c in s).strip("_") or "unnamed"


def bundle_stem(entry: str) -> str:
    base = Path(entry).name
    idx = base.find("_assets_all_")
    return base[:idx] if idx != -1 else base.replace(".bundle", "")


def extract_textures_from_bundle(
    z: zipfile.ZipFile,
    entry: str,
    out_dir: Path,
    include_text: bool = False,
    per_bundle_subdir: bool = True,
) -> Dict[str, int]:
    st, nodes = decompress_unityfs(z.read(entry))
    cab = st[nodes[0].offset : nodes[0].offset + nodes[0].size]
    sf = parse_serialized_file(cab)

    # Locate .resS node if present
    ress_map: Dict[str, bytes] = {}
    for nd in nodes[1:]:
        ress_map[nd.name] = st[nd.offset : nd.offset + nd.size]

    target_dir = out_dir / bundle_stem(entry) if per_bundle_subdir else out_dir
    b_stem = bundle_stem(entry)
    png_cnt = ktx_cnt = txt_cnt = skip_cnt = total_bytes = 0
    seen: Dict[str, int] = {}

    for obj in sf.objects:
        if obj.class_id == 28:  # Texture2D
            tex = parse_texture2d(cab, obj)
            raw = tex.image_data
            if (not raw) and tex.stream_size > 0:
                res_name = Path(tex.stream_path).name
                res_buf = ress_map.get(res_name)
                if res_buf is None and ress_map:
                    res_buf = next(iter(ress_map.values()))
                if res_buf is not None:
                    raw = res_buf[tex.stream_offset : tex.stream_offset + tex.stream_size]
            if not raw:
                skip_cnt += 1
                continue

            base = safe_name(tex.name)
            if not per_bundle_subdir and base.lower() in ("thumbnail", "default", "default_00", "texture"):
                base = f"{b_stem}_{base}"
            if base in seen:
                seen[base] += 1
                base = f"{base}_{seen[base]}"
            else:
                seen[base] = 0

            png = texture_to_png(tex, raw)
            if png is not None:
                target_dir.mkdir(parents=True, exist_ok=True)
                (target_dir / f"{base}.png").write_bytes(png)
                png_cnt += 1
                total_bytes += len(png)
            elif tex.texture_format in KTX_GL_INTERNAL_FORMAT:
                ktx = wrap_ktx1(tex.width, tex.height, KTX_GL_INTERNAL_FORMAT[tex.texture_format], raw)
                target_dir.mkdir(parents=True, exist_ok=True)
                (target_dir / f"{base}.ktx").write_bytes(ktx)
                ktx_cnt += 1
                total_bytes += len(ktx)
            else:
                skip_cnt += 1
        elif include_text and obj.class_id == 49:  # TextAsset (e.g. anim_info)
            nm, raw = parse_text_asset(cab, obj)
            target_dir.mkdir(parents=True, exist_ok=True)
            ext = ".json" if raw.lstrip().startswith((b"{", b"[")) else ".txt"
            (target_dir / f"{safe_name(nm)}{ext}").write_bytes(raw)
            txt_cnt += 1
            total_bytes += len(raw)

    return {"png": png_cnt, "ktx": ktx_cnt, "text": txt_cnt, "skipped": skip_cnt, "bytes": total_bytes}


def extract_audio_bundle(z: zipfile.ZipFile, entry: str, out_dir: Path, default_ext: str) -> Dict[str, int]:
    st, nodes = decompress_unityfs(z.read(entry))
    cab = st[nodes[0].offset : nodes[0].offset + nodes[0].size]
    sf = parse_serialized_file(cab)
    out_dir.mkdir(parents=True, exist_ok=True)
    files = 0
    total_bytes = 0
    for obj in sf.objects:
        if obj.class_id != 49:
            continue
        nm, raw = parse_text_asset(cab, obj)
        fname = safe_name(nm)
        if not fname.endswith((".sab", ".mab", ".bytes")):
            fname += default_ext
        (out_dir / fname).write_bytes(raw)
        files += 1
        total_bytes += len(raw)
    return {"files": files, "bytes": total_bytes}


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract FF5 Pixel Remaster sprites, tilesets, and SEAD audio")
    parser.add_argument("--apk", default=DEFAULT_APK_PATH)
    parser.add_argument(
        "--out",
        default=str(Path(__file__).resolve().parents[3] / "artifacts" / "ff5" / "assets"),
    )
    parser.add_argument("--skip-bgm", action="store_true", help="Skip 151MB ff5_bgm bundle")
    parser.add_argument("--skip-gallery", action="store_true", help="Skip 178 gl_ff5 gallery bundles")
    args = parser.parse_args()

    t0 = time.time()
    out_root = Path(args.out)
    out_root.mkdir(parents=True, exist_ok=True)
    manifest: Dict[str, object] = {"apk": args.apk, "out": str(out_root), "categories": {}}

    with zipfile.ZipFile(args.apk) as z:
        names = z.namelist()
        bundles = [n for n in names if n.startswith("assets/assetpack/") and n.endswith(".bundle")]

        categories: List[Tuple[str, List[str], bool, bool]] = [
            ("sprites/battle_char", [b for b in bundles if "/bc_ff5_" in b], False, True),
            ("sprites/monster", [b for b in bundles if "/mt_ff5_" in b], False, False),
            ("sprites/field_obj", [b for b in bundles if "/mo_ff5_" in b], True, True),
            ("sprites/weapon", [b for b in bundles if "/wp_ff5_" in b], False, True),
            ("battle_bg", [b for b in bundles if "/bg_ff5_" in b], False, False),
            (
                "map_tilesets",
                [
                    b
                    for b in bundles
                    if "/map_" in b and not any(x in b for x in ("/map_ui_", "/map_script_"))
                ],
                False,
                True,
            ),
            ("sprites/monster_battle", [b for b in bundles if "/mn_ff5_" in b], False, False),
            ("effects", [b for b in bundles if "/ef_" in b or "/effects_textures_" in b], False, True),
        ]
        if not args.skip_gallery:
            categories.append(("gallery", [b for b in bundles if "/gl_ff5_" in b], False, False))

        for cat_name, blist, inc_txt, per_sub in categories:
            agg = collections.Counter()
            t_cat = time.time()
            for bn in sorted(blist):
                st = extract_textures_from_bundle(z, bn, out_root / cat_name, include_text=inc_txt, per_bundle_subdir=per_sub)
                for k, v in st.items():
                    agg[k] += v
            agg["bundles"] = len(blist)
            agg["elapsed_sec"] = round(time.time() - t_cat, 2)
            manifest["categories"][cat_name] = dict(agg)
            print(
                f"[assets] {cat_name:20s}: bundles={len(blist):3d} png={agg['png']:4d} ktx={agg['ktx']:4d} "
                f"txt={agg['text']:3d} skip={agg['skipped']:2d} ({agg['bytes']/1024/1024:6.2f} MB, {agg['elapsed_sec']}s)"
            )

        # Audio SEAD extraction
        se_bn = next((b for b in bundles if "/ff5_se_assets_all_" in b), None)
        if se_bn:
            t_a = time.time()
            st = extract_audio_bundle(z, se_bn, out_root / "audio" / "se", ".sab")
            st["elapsed_sec"] = round(time.time() - t_a, 2)
            manifest["categories"]["audio/se"] = st
            print(f"[assets] {'audio/se':20s}: files={st['files']:4d} ({st['bytes']/1024/1024:6.2f} MB, {st['elapsed_sec']}s)")

        if not args.skip_bgm:
            bgm_bn = next((b for b in bundles if "/ff5_bgm_assets_all_" in b), None)
            if bgm_bn:
                t_a = time.time()
                st = extract_audio_bundle(z, bgm_bn, out_root / "audio" / "bgm", ".mab")
                st["elapsed_sec"] = round(time.time() - t_a, 2)
                manifest["categories"]["audio/bgm"] = st
                print(f"[assets] {'audio/bgm':20s}: files={st['files']:4d} ({st['bytes']/1024/1024:6.2f} MB, {st['elapsed_sec']}s)")

    manifest["elapsed_sec"] = round(time.time() - t0, 2)
    (out_root / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[assets] Done in {manifest['elapsed_sec']}s -> {out_root}")


if __name__ == "__main__":
    main()
