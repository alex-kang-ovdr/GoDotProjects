#!/usr/bin/env python3
"""Pure-Python Khronos KTX1 + ETC1 (0x8d64) + ETC2 RGB + RGBA8_ETC2_EAC (0x9278) decoder.

Zero external dependencies (Python 3.13 stdlib only).
Decodes all 408 compressed FF5 Pixel Remaster battle effect textures from KTX1 to RGBA8 PNG,
and copies uncompressed effect PNGs into a unified PNG directory for web rendering.
"""

from __future__ import annotations

import argparse
import os
import shutil
import struct
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Tuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
import unityfs_core as ufs

# Khronos GLES 3.0 Appendix C Tables
ETC_MOD_TABLES = (
    (2, 8, -2, -8),
    (5, 17, -5, -17),
    (9, 29, -9, -29),
    (13, 42, -13, -42),
    (18, 60, -18, -60),
    (24, 80, -24, -80),
    (33, 106, -33, -106),
    (47, 183, -47, -183),
)

# Note: index mapping for ETC1/Individual/Differential is:
# (msb=0, lsb=0) -> +small (0), (msb=0, lsb=1) -> +large (1),
# (msb=1, lsb=0) -> -small (2), (msb=1, lsb=1) -> -large (3).

ETC2_DIST_TABLE = (3, 6, 11, 16, 23, 32, 41, 64)

EAC_MOD_TABLES = (
    (-3, -6, -9, -15, 2, 5, 8, 14),
    (-3, -7, -10, -13, 2, 6, 9, 12),
    (-2, -5, -8, -13, 1, 4, 7, 12),
    (-2, -4, -6, -13, 1, 3, 5, 12),
    (-3, -6, -8, -12, 2, 5, 7, 11),
    (-3, -7, -9, -11, 2, 6, 8, 10),
    (-4, -7, -8, -11, 3, 6, 7, 10),
    (-3, -5, -8, -11, 2, 4, 7, 10),
    (-2, -6, -8, -10, 1, 5, 7, 9),
    (-2, -5, -8, -10, 1, 4, 7, 9),
    (-2, -4, -8, -10, 1, 3, 7, 9),
    (-2, -5, -7, -10, 1, 4, 6, 9),
    (-2, -3, -6, -10, 1, 2, 5, 9),
    (-1, -2, -3, -10, 0, 1, 2, 9),
    (-4, -6, -8, -9, 3, 5, 7, 8),
    (-3, -5, -7, -9, 2, 4, 6, 8),
)

GL_ETC1_RGB8_OES = 0x8D64
GL_COMPRESSED_RGB8_ETC2 = 0x9274
GL_COMPRESSED_RGBA8_ETC2_EAC = 0x9278

KTX1_MAGIC = b"\xabKTX 11\xbb\r\n\x1a\n"


def _clamp255(v: int) -> int:
    return 0 if v < 0 else (255 if v > 255 else v)


def decode_etc2_rgba8_or_etc1(data: bytes, width: int, height: int, has_eac_alpha: bool, is_etc2: bool = True) -> bytes:
    """Decode ETC1 RGB8 or ETC2_RGBA8_EAC raw mip0 bytes into tightly packed RGBA8 bytes."""
    bw = (width + 3) >> 2
    bh = (height + 3) >> 2
    out = bytearray(width * height * 4)
    stride = width * 4
    block_sz = 16 if has_eac_alpha else 8

    unpack_2u32 = struct.Struct(">II").unpack_from
    etc_tables = ETC_MOD_TABLES
    dist_table = ETC2_DIST_TABLE
    eac_tables = EAC_MOD_TABLES

    pos = 0
    for by in range(bh):
        py_base = by << 2
        y_lim = min(4, height - py_base)
        for bx in range(bw):
            px_base = bx << 2
            x_lim = min(4, width - px_base)

            # --- 1. Decode 8-byte EAC Alpha block if present ---
            if has_eac_alpha:
                base_cw = data[pos]
                b1 = data[pos + 1]
                mult = b1 >> 4
                tbl = eac_tables[b1 & 0xF]
                idx48 = (
                    (data[pos + 2] << 40)
                    | (data[pos + 3] << 32)
                    | (data[pos + 4] << 24)
                    | (data[pos + 5] << 16)
                    | (data[pos + 6] << 8)
                    | data[pos + 7]
                )
                hi, lo = unpack_2u32(data, pos + 8)
            else:
                base_cw = 255
                mult = 0
                tbl = eac_tables[0]
                idx48 = 0
                hi, lo = unpack_2u32(data, pos)
            pos += block_sz

            # --- 2. Decode 8-byte ETC1/ETC2 RGB block ---
            diff = (hi >> 1) & 1
            mode = 0  # 0=indiv/diff, 1=T, 2=H, 3=Planar

            if diff == 0:
                r1 = (hi >> 28) & 0xF; r1 |= r1 << 4
                r2 = (hi >> 24) & 0xF; r2 |= r2 << 4
                g1 = (hi >> 20) & 0xF; g1 |= g1 << 4
                g2 = (hi >> 16) & 0xF; g2 |= g2 << 4
                b1c = (hi >> 12) & 0xF; b1c |= b1c << 4
                b2c = (hi >> 8) & 0xF; b2c |= b2c << 4
            else:
                r5 = (hi >> 27) & 0x1F
                dr = (hi >> 24) & 7
                if dr >= 4:
                    dr -= 8
                g5 = (hi >> 19) & 0x1F
                dg = (hi >> 16) & 7
                if dg >= 4:
                    dg -= 8
                b5 = (hi >> 11) & 0x1F
                db = (hi >> 8) & 7
                if db >= 4:
                    db -= 8

                r5_2 = r5 + dr
                g5_2 = g5 + dg
                b5_2 = b5 + db

                if is_etc2 and (r5_2 < 0 or r5_2 > 31):
                    mode = 1  # T-mode
                elif is_etc2 and (g5_2 < 0 or g5_2 > 31):
                    mode = 2  # H-mode
                elif is_etc2 and (b5_2 < 0 or b5_2 > 31):
                    mode = 3  # Planar
                else:
                    r5_2 &= 0x1F
                    g5_2 &= 0x1F
                    b5_2 &= 0x1F
                    r1 = (r5 << 3) | (r5 >> 2)
                    r2 = (r5_2 << 3) | (r5_2 >> 2)
                    g1 = (g5 << 3) | (g5 >> 2)
                    g2 = (g5_2 << 3) | (g5_2 >> 2)
                    b1c = (b5 << 3) | (b5 >> 2)
                    b2c = (b5_2 << 3) | (b5_2 >> 2)

            if mode == 0:
                flip = hi & 1
                t1 = etc_tables[(hi >> 5) & 7]
                t2 = etc_tables[(hi >> 2) & 7]
                for lx in range(x_lim):
                    col_i = lx << 2
                    for ly in range(y_lim):
                        i = col_i + ly
                        pidx = (((lo >> (i + 16)) & 1) << 1) | ((lo >> i) & 1)
                        if (ly < 2) if flip else (lx < 2):
                            m = t1[pidx]
                            rr = r1 + m; gg = g1 + m; bb = b1c + m
                        else:
                            m = t2[pidx]
                            rr = r2 + m; gg = g2 + m; bb = b2c + m
                        o = (py_base + ly) * stride + ((px_base + lx) << 2)
                        out[o] = 0 if rr < 0 else (255 if rr > 255 else rr)
                        out[o + 1] = 0 if gg < 0 else (255 if gg > 255 else gg)
                        out[o + 2] = 0 if bb < 0 else (255 if bb > 255 else bb)
                        if has_eac_alpha:
                            if mult:
                                a = base_cw + tbl[(idx48 >> (45 - 3 * i)) & 7] * mult
                                out[o + 3] = 0 if a < 0 else (255 if a > 255 else a)
                            else:
                                out[o + 3] = base_cw
                        else:
                            out[o + 3] = 255

            elif mode == 1:  # T-mode
                tr1 = (((hi >> 27) & 3) << 2) | ((hi >> 24) & 3); tr1 |= tr1 << 4
                tg1 = (hi >> 20) & 0xF; tg1 |= tg1 << 4
                tb1 = (hi >> 16) & 0xF; tb1 |= tb1 << 4
                tr2 = (hi >> 12) & 0xF; tr2 |= tr2 << 4
                tg2 = (hi >> 8) & 0xF; tg2 |= tg2 << 4
                tb2 = (hi >> 4) & 0xF; tb2 |= tb2 << 4
                d = dist_table[(((hi >> 2) & 3) << 1) | (hi & 1)]
                pal = (
                    (tr1, tg1, tb1),
                    (_clamp255(tr2 + d), _clamp255(tg2 + d), _clamp255(tb2 + d)),
                    (tr2, tg2, tb2),
                    (_clamp255(tr2 - d), _clamp255(tg2 - d), _clamp255(tb2 - d)),
                )
                for lx in range(x_lim):
                    col_i = lx << 2
                    for ly in range(y_lim):
                        i = col_i + ly
                        pidx = (((lo >> (i + 16)) & 1) << 1) | ((lo >> i) & 1)
                        rr, gg, bb = pal[pidx]
                        o = (py_base + ly) * stride + ((px_base + lx) << 2)
                        out[o] = rr; out[o + 1] = gg; out[o + 2] = bb
                        if has_eac_alpha:
                            if mult:
                                a = base_cw + tbl[(idx48 >> (45 - 3 * i)) & 7] * mult
                                out[o + 3] = 0 if a < 0 else (255 if a > 255 else a)
                            else:
                                out[o + 3] = base_cw
                        else:
                            out[o + 3] = 255

            elif mode == 2:  # H-mode
                hr1 = (hi >> 27) & 0xF; hr1 |= hr1 << 4
                hg1 = (((hi >> 24) & 7) << 1) | ((hi >> 20) & 1); hg1 |= hg1 << 4
                hb1 = (((hi >> 19) & 1) << 3) | ((hi >> 15) & 7); hb1 |= hb1 << 4
                hr2 = (hi >> 11) & 0xF; hr2 |= hr2 << 4
                hg2 = (hi >> 7) & 0xF; hg2 |= hg2 << 4
                hb2 = (hi >> 3) & 0xF; hb2 |= hb2 << 4
                c1v = (hr1 << 16) | (hg1 << 8) | hb1
                c2v = (hr2 << 16) | (hg2 << 8) | hb2
                dc = 1 if c1v >= c2v else 0
                d = dist_table[(((hi >> 2) & 1) << 2) | ((hi & 1) << 1) | dc]
                pal = (
                    (_clamp255(hr1 + d), _clamp255(hg1 + d), _clamp255(hb1 + d)),
                    (_clamp255(hr1 - d), _clamp255(hg1 - d), _clamp255(hb1 - d)),
                    (_clamp255(hr2 + d), _clamp255(hg2 + d), _clamp255(hb2 + d)),
                    (_clamp255(hr2 - d), _clamp255(hg2 - d), _clamp255(hb2 - d)),
                )
                for lx in range(x_lim):
                    col_i = lx << 2
                    for ly in range(y_lim):
                        i = col_i + ly
                        pidx = (((lo >> (i + 16)) & 1) << 1) | ((lo >> i) & 1)
                        rr, gg, bb = pal[pidx]
                        o = (py_base + ly) * stride + ((px_base + lx) << 2)
                        out[o] = rr; out[o + 1] = gg; out[o + 2] = bb
                        if has_eac_alpha:
                            if mult:
                                a = base_cw + tbl[(idx48 >> (45 - 3 * i)) & 7] * mult
                                out[o + 3] = 0 if a < 0 else (255 if a > 255 else a)
                            else:
                                out[o + 3] = base_cw
                        else:
                            out[o + 3] = 255

            else:  # mode == 3: Planar
                w = (hi << 32) | lo
                ro = (w >> 57) & 0x3F
                go = (((w >> 56) & 1) << 6) | ((w >> 49) & 0x3F)
                bo = (((w >> 48) & 1) << 5) | (((w >> 43) & 3) << 3) | ((w >> 39) & 7)
                rh = (((w >> 34) & 0x1F) << 1) | ((w >> 32) & 1)
                gh = (w >> 25) & 0x7F
                bhc = (w >> 19) & 0x3F
                rv = (w >> 13) & 0x3F
                gv = (w >> 6) & 0x7F
                bv = w & 0x3F

                ro = (ro << 2) | (ro >> 4); rh = (rh << 2) | (rh >> 4); rv = (rv << 2) | (rv >> 4)
                go = (go << 1) | (go >> 6); gh = (gh << 1) | (gh >> 6); gv = (gv << 1) | (gv >> 6)
                bo = (bo << 2) | (bo >> 4); bhc = (bhc << 2) | (bhc >> 4); bv = (bv << 2) | (bv >> 4)

                drx = rh - ro; dry = rv - ro; r0 = (ro << 2) + 2
                dgx = gh - go; dgy = gv - go; g0 = (go << 2) + 2
                dbx = bhc - bo; dby = bv - bo; b0 = (bo << 2) + 2

                for lx in range(x_lim):
                    col_i = lx << 2
                    rx = lx * drx + r0
                    gx = lx * dgx + g0
                    bx_v = lx * dbx + b0
                    for ly in range(y_lim):
                        i = col_i + ly
                        rr = (rx + ly * dry) >> 2
                        gg = (gx + ly * dgy) >> 2
                        bb = (bx_v + ly * dby) >> 2
                        o = (py_base + ly) * stride + ((px_base + lx) << 2)
                        out[o] = 0 if rr < 0 else (255 if rr > 255 else rr)
                        out[o + 1] = 0 if gg < 0 else (255 if gg > 255 else gg)
                        out[o + 2] = 0 if bb < 0 else (255 if bb > 255 else bb)
                        if has_eac_alpha:
                            if mult:
                                a = base_cw + tbl[(idx48 >> (45 - 3 * i)) & 7] * mult
                                out[o + 3] = 0 if a < 0 else (255 if a > 255 else a)
                            else:
                                out[o + 3] = base_cw
                        else:
                            out[o + 3] = 255

    return bytes(out)


def decode_ktx1_file(ktx_bytes: bytes, flip_y: bool = True) -> Tuple[int, int, int, bytes]:
    """Parse a KTX1 file and return (width, height, gl_internal_fmt, png_bytes)."""
    if not ktx_bytes.startswith(KTX1_MAGIC):
        raise ValueError("Not a KTX1 file")
    (
        endian,
        _gl_type,
        _gl_type_sz,
        _gl_fmt,
        gl_internal_fmt,
        _gl_base_internal_fmt,
        width,
        height,
        _depth,
        _num_array,
        _num_faces,
        _num_mips,
        kv_bytes,
    ) = struct.unpack_from("<13I", ktx_bytes, 12)
    if endian != 0x04030201:
        raise ValueError(f"Unsupported KTX1 endianness: {hex(endian)}")
    pos = 64 + kv_bytes
    img_sz = struct.unpack_from("<I", ktx_bytes, pos)[0]
    raw = ktx_bytes[pos + 4 : pos + 4 + img_sz]

    if gl_internal_fmt == GL_COMPRESSED_RGBA8_ETC2_EAC:
        rgba = decode_etc2_rgba8_or_etc1(raw, width, height, has_eac_alpha=True, is_etc2=True)
    elif gl_internal_fmt == GL_ETC1_RGB8_OES:
        rgba = decode_etc2_rgba8_or_etc1(raw, width, height, has_eac_alpha=False, is_etc2=False)
    elif gl_internal_fmt == GL_COMPRESSED_RGB8_ETC2:
        rgba = decode_etc2_rgba8_or_etc1(raw, width, height, has_eac_alpha=False, is_etc2=True)
    else:
        raise ValueError(f"Unsupported KTX1 glInternalFormat: {hex(gl_internal_fmt)}")

    png_bytes = ufs.encode_png(width, height, rgba, color_type=6, flip_y=flip_y)
    return width, height, gl_internal_fmt, png_bytes


def _worker_decode_one(args: Tuple[str, str]) -> Tuple[str, int, int, int, str]:
    src_path, dst_path = args
    try:
        raw = Path(src_path).read_bytes()
        w, h, fmt, png = decode_ktx1_file(raw, flip_y=True)
        Path(dst_path).write_bytes(png)
        return Path(src_path).name, w, h, fmt, ""
    except Exception as exc:
        return Path(src_path).name, 0, 0, 0, str(exc)


def decode_directory(src_dir: Path, dst_dir: Path, copy_existing_png: bool = True, workers: int = 0) -> dict:
    """Decode all *.ktx in src_dir to PNG in dst_dir, optionally copying existing *.png too."""
    dst_dir.mkdir(parents=True, exist_ok=True)
    ktx_files = sorted(src_dir.glob("*.ktx"))
    png_files = sorted(src_dir.glob("*.png"))

    t0 = time.time()
    copied = 0
    if copy_existing_png:
        for p in png_files:
            out_p = dst_dir / p.name
            if not out_p.exists() or out_p.stat().st_size != p.stat().st_size:
                shutil.copy2(p, out_p)
            copied += 1

    tasks = [(str(p), str(dst_dir / (p.stem + ".png"))) for p in ktx_files]
    max_w = workers or max(1, min(os.cpu_count() or 4, 8))
    ok = 0
    errors = []
    fmt_counts = {}

    if max_w > 1 and len(tasks) > 8:
        with ProcessPoolExecutor(max_workers=max_w) as pool:
            for name, w, h, fmt, err in pool.map(_worker_decode_one, tasks, chunksize=8):
                if err:
                    errors.append((name, err))
                else:
                    ok += 1
                    k = hex(fmt)
                    fmt_counts[k] = fmt_counts.get(k, 0) + 1
    else:
        for item in tasks:
            name, w, h, fmt, err = _worker_decode_one(item)
            if err:
                errors.append((name, err))
            else:
                ok += 1
                k = hex(fmt)
                fmt_counts[k] = fmt_counts.get(k, 0) + 1

    elapsed = round(time.time() - t0, 2)
    return {
        "ktx_total": len(ktx_files),
        "ktx_decoded": ok,
        "png_copied": copied,
        "total_png_ready": ok + copied,
        "formats": fmt_counts,
        "errors": errors,
        "elapsed_sec": elapsed,
    }


def main() -> None:
    ap = argparse.ArgumentParser(description="Decode FF5 KTX1 ETC1/ETC2_EAC effect textures to RGBA8 PNG.")
    ap.add_argument(
        "--src",
        default=r"D:\Github\GoDotProjects-worktrees\Forge-Games-FF5\artifacts\ff5\assets\effects\effects_textures",
    )
    ap.add_argument(
        "--dst",
        default=r"D:\Github\GoDotProjects-worktrees\Forge-Games-FF5\artifacts\ff5\assets\effects\effects_textures_png",
    )
    ap.add_argument("--workers", type=int, default=0)
    args = ap.parse_args()
    res = decode_directory(Path(args.src), Path(args.dst), copy_existing_png=True, workers=args.workers)
    print(f"[etc2_decoder] Done in {res['elapsed_sec']}s:")
    print(f"  KTX decoded : {res['ktx_decoded']}/{res['ktx_total']} formats={res['formats']}")
    print(f"  PNG copied  : {res['png_copied']}")
    print(f"  Total PNGs  : {res['total_png_ready']}")
    if res["errors"]:
        print(f"  ERRORS ({len(res['errors'])}):", res["errors"][:10])
        sys.exit(1)


if __name__ == "__main__":
    main()
