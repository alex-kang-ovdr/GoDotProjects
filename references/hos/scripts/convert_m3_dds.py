#!/usr/bin/env python3
"""
Pure-Python Blizzard Heroes of the Storm (.m3 MD34 -> glTF 2.0 .glb) and
(.dds DXT1/DXT3/DXT5/BGRA32 -> .png) offline asset converter (zero external deps).

Usage:
  py convert_m3_dds.py --m3 input.m3 --out output.glb
  py convert_m3_dds.py --dds input.dds --out output.png
  py convert_m3_dds.py --sample-pack
"""

import argparse
import json
import math
import struct
import zlib
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
EXTRACTED_ASSETS = REPO_ROOT / "artifacts" / "hos-extracted" / "assets"
DEFAULT_OUT_DIR = REPO_ROOT / "artifacts" / "hos-godot-assets"


# =============================================================================
# Pure-Python PNG Encoder
# =============================================================================
def write_png_rgba(path: Path, width: int, height: int, rgba: bytes) -> None:
    def chunk(ctype: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(ctype + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + ctype + data + struct.pack(">I", crc)

    stride = width * 4
    raw = bytearray((stride + 1) * height)
    for y in range(height):
        raw[y * (stride + 1)] = 0  # Filter None
        src = y * stride
        raw[y * (stride + 1) + 1 : (y + 1) * (stride + 1)] = rgba[src : src + stride]

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(bytes(raw), level=6))
        + chunk(b"IEND", b"")
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(png)


# =============================================================================
# Pure-Python DDS Decoder (DXT1 / DXT3 / DXT5 / BGRA32)
# =============================================================================
def _rgb565(c: int) -> tuple[int, int, int]:
    r = ((c >> 11) & 31) * 255 // 31
    g = ((c >> 5) & 63) * 255 // 63
    b = (c & 31) * 255 // 31
    return r, g, b


def _decode_dxt_color_block(buf: bytes, off: int, dxt1_alpha: bool) -> list[tuple[int, int, int, int]]:
    c0, c1, bits = struct.unpack_from("<HHI", buf, off)
    r0, g0, b0 = _rgb565(c0)
    r1, g1, b1 = _rgb565(c1)
    if c0 > c1 or not dxt1_alpha:
        pal = [
            (r0, g0, b0, 255),
            (r1, g1, b1, 255),
            ((2 * r0 + r1) // 3, (2 * g0 + g1) // 3, (2 * b0 + b1) // 3, 255),
            ((r0 + 2 * r1) // 3, (g0 + 2 * g1) // 3, (b0 + 2 * b1) // 3, 255),
        ]
    else:
        pal = [
            (r0, g0, b0, 255),
            (r1, g1, b1, 255),
            ((r0 + r1) // 2, (g0 + g1) // 2, (b0 + b1) // 2, 255),
            (0, 0, 0, 0),
        ]
    out = []
    for i in range(16):
        out.append(pal[(bits >> (i * 2)) & 3])
    return out


def _decode_dxt5_alpha(buf: bytes, off: int) -> list[int]:
    a0, a1 = buf[off], buf[off + 1]
    bits = int.from_bytes(buf[off + 2 : off + 8], "little")
    if a0 > a1:
        pal = [
            a0,
            a1,
            (6 * a0 + 1 * a1) // 7,
            (5 * a0 + 2 * a1) // 7,
            (4 * a0 + 3 * a1) // 7,
            (3 * a0 + 4 * a1) // 7,
            (2 * a0 + 5 * a1) // 7,
            (1 * a0 + 6 * a1) // 7,
        ]
    else:
        pal = [
            a0,
            a1,
            (4 * a0 + 1 * a1) // 5,
            (3 * a0 + 2 * a1) // 5,
            (2 * a0 + 3 * a1) // 5,
            (1 * a0 + 4 * a1) // 5,
            0,
            255,
        ]
    return [pal[(bits >> (i * 3)) & 7] for i in range(16)]


def convert_dds_to_png(dds_path: Path, png_path: Path) -> dict:
    b = dds_path.read_bytes()
    if b[:4] != b"DDS ":
        raise ValueError(f"Not a DDS file: {dds_path}")
    height, width = struct.unpack_from("<II", b, 12)
    pf_flags, fourcc, bitcnt = struct.unpack_from("<I4sI", b, 80)
    r_mask, g_mask, b_mask, a_mask = struct.unpack_from("<4I", b, 92)
    payload = b[128:]
    rgba = bytearray(width * height * 4)

    if fourcc in (b"DXT1", b"DXT3", b"DXT5"):
        bw = max(1, (width + 3) // 4)
        bh = max(1, (height + 3) // 4)
        blk_sz = 8 if fourcc == b"DXT1" else 16
        pos = 0
        for by in range(bh):
            for bx in range(bw):
                if fourcc == b"DXT1":
                    px = _decode_dxt_color_block(payload, pos, True)
                    alphas = None
                elif fourcc == b"DXT3":
                    raw_a = int.from_bytes(payload[pos : pos + 8], "little")
                    alphas = [((raw_a >> (i * 4)) & 0xF) * 17 for i in range(16)]
                    px = _decode_dxt_color_block(payload, pos + 8, False)
                else:
                    alphas = _decode_dxt5_alpha(payload, pos)
                    px = _decode_dxt_color_block(payload, pos + 8, False)
                pos += blk_sz
                for py in range(4):
                    y = by * 4 + py
                    if y >= height:
                        continue
                    for px_i in range(4):
                        x = bx * 4 + px_i
                        if x >= width:
                            continue
                        idx = py * 4 + px_i
                        r, g, b_c, a = px[idx]
                        if alphas is not None:
                            a = alphas[idx]
                        dst = (y * width + x) * 4
                        rgba[dst] = r
                        rgba[dst + 1] = g
                        rgba[dst + 2] = b_c
                        rgba[dst + 3] = a
        fmt = fourcc.decode("ascii")
    elif (pf_flags & 0x40) and bitcnt == 32:
        # Uncompressed 32-bit BGRA / RGBA
        is_bgra = b_mask == 0x000000FF and r_mask == 0x00FF0000
        n = width * height
        for i in range(n):
            p0, p1, p2, p3 = payload[i * 4 : i * 4 + 4]
            dst = i * 4
            if is_bgra:
                rgba[dst], rgba[dst + 1], rgba[dst + 2], rgba[dst + 3] = p2, p1, p0, p3
            else:
                rgba[dst], rgba[dst + 1], rgba[dst + 2], rgba[dst + 3] = p0, p1, p2, p3
        fmt = "BGRA32" if is_bgra else "RGBA32"
    else:
        raise ValueError(f"Unsupported DDS format in {dds_path.name}: flags={pf_flags:#x}, fourcc={fourcc!r}, bpp={bitcnt}")

    write_png_rgba(png_path, width, height, bytes(rgba))
    return {"src": dds_path.name, "out": str(png_path), "width": width, "height": height, "format": fmt, "png_bytes": png_path.stat().st_size}


# =============================================================================
# Pure-Python M3 (MD34) -> glTF 2.0 Binary (.glb) Converter
# =============================================================================
def convert_m3_to_glb(m3_path: Path, glb_path: Path) -> dict:
    b = m3_path.read_bytes()
    magic, idx_off, idx_cnt = struct.unpack_from("<4sII", b, 0)
    if magic != b"43DM":
        raise ValueError(f"Not an M3 MD34 file: {m3_path} (magic={magic!r})")

    entries = []
    for i in range(idx_cnt):
        t, off, cnt, ver = struct.unpack_from("<4sIII", b, idx_off + i * 16)
        entries.append((t[::-1].decode("ascii", "replace"), off, cnt, ver))

    # Locate MODL, DIV_, REGN, vertex buffer (U8__), and faces (U16_)
    modl_idx = next((i for i, e in enumerate(entries) if e[0] == "MODL"), None)
    div_idx = next((i for i, e in enumerate(entries) if e[0] == "DIV_"), None)
    if modl_idx is None or div_idx is None:
        raise ValueError(f"Missing MODL or DIV_ in {m3_path.name}")

    modl_off = entries[modl_idx][1]
    div_off = entries[div_idx][1]

    # DIV_ layout: faces_ref(cnt, idx, flags), regions_ref(cnt, idx, flags), batches_ref(...)
    faces_cnt, faces_ref, _, regn_cnt, regn_ref, _ = struct.unpack_from("<6I", b, div_off)
    if faces_ref >= idx_cnt or regn_ref >= idx_cnt:
        raise ValueError(f"Invalid DIV_ refs in {m3_path.name}")

    faces_off = entries[faces_ref][1]
    regn_off = entries[regn_ref][1]
    regn_ver = entries[regn_ref][3]

    # Determine REGN struct size from distance to next chunk (v3=36B, v4=40B, v5=48B)
    next_off = entries[regn_ref + 1][1] if regn_ref + 1 < idx_cnt else idx_off
    regn_stride = (next_off - regn_off) // max(regn_cnt, 1)
    # Parse REGN entries: v5 has (u32, u32, firstVert, numVerts, firstFaceIdx, numFaceIdxs, ...)
    regions = []
    total_verts = 0
    for r in range(regn_cnt):
        ro = regn_off + r * regn_stride
        if regn_ver >= 4:
            _, _, first_v, num_v, first_fi, num_fi = struct.unpack_from("<6I", b, ro)
        else:
            _, first_v, num_v, first_fi, num_fi = struct.unpack_from("<H4I", b, ro)
        regions.append((first_v, num_v, first_fi, num_fi))
        total_verts = max(total_verts, first_v + num_v)

    # Locate vertices U8__ entry referenced in MODL (or largest U8__ whose byte length is divisible by total_verts)
    vbuf_ref = None
    vflags = 0
    for o in range(0, min(512, len(b) - modl_off - 12), 4):
        cnt, ref, _ = struct.unpack_from("<III", b, modl_off + o)
        if 0 < ref < idx_cnt and entries[ref][0] == "U8__" and cnt == entries[ref][2] and total_verts > 0 and cnt % total_verts == 0:
            stride_cand = cnt // total_verts
            if 24 <= stride_cand <= 80:
                vbuf_ref = ref
                vflags = struct.unpack_from("<I", b, modl_off + o - 4)[0] if o >= 4 else 0
                break
    if vbuf_ref is None:
        raise ValueError(f"Could not locate vertex buffer in {m3_path.name} (total_verts={total_verts})")

    vbuf_off = entries[vbuf_ref][1]
    vbuf_bytes = entries[vbuf_ref][2]
    vstride = vbuf_bytes // total_verts
    norm_uv = bool(vflags & 0x01000000)

    # Decode vertices (Blizzard Z-up -> glTF Y-up: (x, z, -y))
    positions = bytearray()
    normals = bytearray()
    uvs = bytearray()
    min_p = [1e9, 1e9, 1e9]
    max_p = [-1e9, -1e9, -1e9]

    for vi in range(total_verts):
        vo = vbuf_off + vi * vstride
        px, py, pz = struct.unpack_from("<3f", b, vo)
        gx, gy, gz = px, pz, -py
        positions.extend(struct.pack("<3f", gx, gy, gz))
        min_p[0], min_p[1], min_p[2] = min(min_p[0], gx), min(min_p[1], gy), min(min_p[2], gz)
        max_p[0], max_p[1], max_p[2] = max(max_p[0], gx), max(max_p[1], gy), max(max_p[2], gz)

        # Normal at offset 20 (4 u8s: nx, ny, nz, sign)
        if vstride >= 24:
            nx_b, ny_b, nz_b = b[vo + 20], b[vo + 21], b[vo + 22]
            nx = (nx_b / 127.5) - 1.0
            ny = (ny_b / 127.5) - 1.0
            nz = (nz_b / 127.5) - 1.0
            gnx, gny, gnz = nx, nz, -ny
            ln = math.sqrt(gnx * gnx + gny * gny + gnz * gnz)
            if ln > 1e-5:
                gnx, gny, gnz = gnx / ln, gny / ln, gnz / ln
            else:
                gnx, gny, gnz = 0.0, 1.0, 0.0
        else:
            gnx, gny, gnz = 0.0, 1.0, 0.0
        normals.extend(struct.pack("<3f", gnx, gny, gnz))

        # UV0 at offset 24
        if vstride >= 28:
            if norm_uv:
                u_raw, v_raw = struct.unpack_from("<2H", b, vo + 24)
                u, v = u_raw / 65535.0, v_raw / 65535.0
            else:
                u_raw, v_raw = struct.unpack_from("<2h", b, vo + 24)
                u, v = u_raw / 2048.0, v_raw / 2048.0
        else:
            u, v = 0.0, 0.0
        uvs.extend(struct.pack("<2f", u, v))

    # Build triangle indices across all REGN submeshes (offset by region.first_v, flip winding for Z-up -> Y-up?
    # Note: (x, z, -y) is a proper +90deg X-rotation (det=+1), so triangle winding is preserved!)
    indices = bytearray()
    total_indices = 0
    for first_v, num_v, first_fi, num_fi in regions:
        for k in range(0, num_fi - (num_fi % 3), 3):
            i0, i1, i2 = struct.unpack_from("<3H", b, faces_off + (first_fi + k) * 2)
            v0, v1, v2 = first_v + i0, first_v + i1, first_v + i2
            if v0 < total_verts and v1 < total_verts and v2 < total_verts:
                indices.extend(struct.pack("<3I", v0, v1, v2))
                total_indices += 3

    # Assemble binary buffer (4-byte aligned segments)
    def pad4(buf: bytearray) -> bytes:
        rem = len(buf) % 4
        return bytes(buf) + (b"\x00" * ((4 - rem) % 4))

    pos_b = pad4(positions)
    nrm_b = pad4(normals)
    uv_b = pad4(uvs)
    idx_b = pad4(indices)

    off_pos = 0
    off_nrm = off_pos + len(pos_b)
    off_uv = off_nrm + len(nrm_b)
    off_idx = off_uv + len(uv_b)
    bin_blob = pos_b + nrm_b + uv_b + idx_b

    gltf = {
        "asset": {"version": "2.0", "generator": "Forge-Games-HoS convert_m3_dds.py"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": m3_path.stem, "mesh": 0}],
        "materials": [
            {
                "name": f"{m3_path.stem}_mat",
                "pbrMetallicRoughness": {"baseColorFactor": [0.85, 0.85, 0.88, 1.0], "metallicFactor": 0.1, "roughnessFactor": 0.75},
            }
        ],
        "meshes": [
            {
                "name": m3_path.stem,
                "primitives": [
                    {
                        "attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2},
                        "indices": 3,
                        "material": 0,
                        "mode": 4,
                    }
                ],
            }
        ],
        "buffers": [{"byteLength": len(bin_blob)}],
        "bufferViews": [
            {"buffer": 0, "byteOffset": off_pos, "byteLength": len(positions), "target": 34962},
            {"buffer": 0, "byteOffset": off_nrm, "byteLength": len(normals), "target": 34962},
            {"buffer": 0, "byteOffset": off_uv, "byteLength": len(uvs), "target": 34962},
            {"buffer": 0, "byteOffset": off_idx, "byteLength": len(indices), "target": 34963},
        ],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": total_verts, "type": "VEC3", "min": min_p, "max": max_p},
            {"bufferView": 1, "componentType": 5126, "count": total_verts, "type": "VEC3"},
            {"bufferView": 2, "componentType": 5126, "count": total_verts, "type": "VEC2"},
            {"bufferView": 3, "componentType": 5125, "count": total_indices, "type": "SCALAR"},
        ],
    }

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    json_pad = (4 - (len(json_bytes) % 4)) % 4
    json_chunk = json_bytes + (b" " * json_pad)

    total_len = 12 + 8 + len(json_chunk) + 8 + len(bin_blob)
    glb = (
        struct.pack("<4sII", b"glTF", 2, total_len)
        + struct.pack("<I4s", len(json_chunk), b"JSON")
        + json_chunk
        + struct.pack("<I4s", len(bin_blob), b"BIN\x00")
        + bin_blob
    )
    glb_path.parent.mkdir(parents=True, exist_ok=True)
    glb_path.write_bytes(glb)

    return {
        "src": m3_path.name,
        "out": str(glb_path),
        "vertices": total_verts,
        "triangles": total_indices // 3,
        "regions": len(regions),
        "vstride": vstride,
        "vflags": hex(vflags),
        "glb_bytes": len(glb),
    }


def run_sample_pack(out_dir: Path) -> None:
    models_out = out_dir / "models"
    icons_out = out_dir / "icons"
    report = {"models": [], "icons": [], "errors": []}

    # Pick representative HoS 3D models: Heroes (Gul'dan, Arthas), Minion, Tower, Regen Globe
    m3_patterns = [
        "storm_hero_guldan_base.m3",
        "storm_hero_arthas_base_v15.m3",
        "storm_luxcrypt_minionmega_base.m3",
        "storm_building_arenadocks_fortifiedtower.m3",
        "storm_effect_regenglobe.m3",
    ]
    for pat in m3_patterns:
        hit = None
        for cand in EXTRACTED_ASSETS.rglob(pat):
            try:
                if cand.stat().st_size > 4000:
                    hit = cand
                    break
            except OSError:
                continue
        if hit is None:
            continue
        try:
            res = convert_m3_to_glb(hit, models_out / f"{hit.stem}.glb")
            report["models"].append(res)
            print(f"[M3->GLB] {res['src']:36s} verts={res['vertices']:6,} tris={res['triangles']:6,} stride={res['vstride']} -> {res['glb_bytes']:,} B")
        except Exception as e:
            report["errors"].append(f"{hit.name}: {e}")
            print(f"[M3 ERR]  {hit.name}: {e}")

    # Convert representative UI ability/hero icons (.dds -> .png)
    dds_hits = []
    for pat in ["*storm_ui_icon_guldan*.dds", "*storm_ui_icon_arthas*.dds", "*storm_ui_icon_valla*.dds"]:
        dds_hits.extend(sorted(EXTRACTED_ASSETS.rglob(pat))[:4])
    for dp in dds_hits:
        try:
            res = convert_dds_to_png(dp, icons_out / f"{dp.stem}.png")
            report["icons"].append(res)
            print(f"[DDS->PNG] {res['src']:42s} {res['width']}x{res['height']} {res['format']:6s} -> {res['png_bytes']:,} B")
        except Exception as e:
            report["errors"].append(f"{dp.name}: {e}")
            print(f"[DDS ERR]  {dp.name}: {e}")

    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "conversion_report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Sample pack complete: {len(report['models'])} GLBs, {len(report['icons'])} PNGs, {len(report['errors'])} errors -> {out_dir}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--m3", type=Path, default=None)
    ap.add_argument("--dds", type=Path, default=None)
    ap.add_argument("--out", type=Path, default=None)
    ap.add_argument("--sample-pack", action="store_true")
    args = ap.parse_args()

    if args.sample_pack:
        run_sample_pack(args.out or DEFAULT_OUT_DIR)
    elif args.m3 and args.out:
        print(json.dumps(convert_m3_to_glb(args.m3, args.out), indent=2))
    elif args.dds and args.out:
        print(json.dumps(convert_dds_to_png(args.dds, args.out), indent=2))
    else:
        ap.print_help()


if __name__ == "__main__":
    main()
