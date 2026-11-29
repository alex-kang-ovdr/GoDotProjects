#!/usr/bin/env python3
"""
Pure-Python Blizzard Heroes of the Storm (.m3 MD34 -> glTF 2.0 .glb) and
(.dds DXT1/DXT3/DXT5/BGRA32 -> .png) offline asset converter (zero external deps).

Supports:
  - Geometry: POSITION, NORMAL, TEXCOORD_0 (Blizzard Z-up -> glTF Y-up via R_x(-90°))
  - Skeletal Skinning: BONE v1 hierarchy, IREF inverseBindMatrices (IBM = IREF * C^-1),
    per-region DIV_ boneLookup (U16_) remapping, JOINTS_0 (u16x4), WEIGHTS_0 (f32x4)
  - PBR Materials & Embedded Textures: BAT_ -> MATM -> MAT_ v19 -> LAYR v26
    (Diffuse baseColorTexture, Emissive emissiveTexture, DXT5nm Normal normalTexture)
    decoded directly from extracted HoS .dds assets into embedded PNG bufferViews.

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
EXTRACTED_ROOT = REPO_ROOT / "artifacts" / "hos-extracted"
EXTRACTED_ASSETS = EXTRACTED_ROOT / "assets"
ALIASES_JSON = EXTRACTED_ROOT / "asset_aliases.json"
DEFAULT_OUT_DIR = REPO_ROOT / "artifacts" / "hos-godot-assets"

SQRT2_HALF = math.sqrt(0.5)

# Precompute RGB565 -> (r, g, b) lookup table for faster pure-Python DXT decoding
_RGB565_LUT: list[tuple[int, int, int]] = [
    (((c >> 11) & 31) * 255 // 31, ((c >> 5) & 63) * 255 // 63, (c & 31) * 255 // 31)
    for c in range(65536)
]


# =============================================================================
# Pure-Python PNG Encoder
# =============================================================================
def encode_png_rgba(width: int, height: int, rgba: bytes | bytearray) -> bytes:
    def chunk(ctype: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(ctype + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + ctype + data + struct.pack(">I", crc)

    stride = width * 4
    raw = bytearray((stride + 1) * height)
    mv = memoryview(rgba)
    for y in range(height):
        row_out = y * (stride + 1)
        raw[row_out] = 0  # Filter None
        src = y * stride
        raw[row_out + 1 : row_out + 1 + stride] = mv[src : src + stride]

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(bytes(raw), level=6))
        + chunk(b"IEND", b"")
    )


def write_png_rgba(path: Path, width: int, height: int, rgba: bytes | bytearray) -> int:
    png = encode_png_rgba(width, height, rgba)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(png)
    return len(png)


# =============================================================================
# Pure-Python DDS Decoder (DXT1 / DXT3 / DXT5 / DXT5nm / BGRA32)
# =============================================================================
def _decode_dxt_color_block(buf: bytes, off: int, dxt1_alpha: bool) -> list[tuple[int, int, int, int]]:
    c0, c1, bits = struct.unpack_from("<HHI", buf, off)
    r0, g0, b0 = _RGB565_LUT[c0]
    r1, g1, b1 = _RGB565_LUT[c1]
    if c0 > c1 or not dxt1_alpha:
        pal = (
            (r0, g0, b0, 255),
            (r1, g1, b1, 255),
            ((2 * r0 + r1) // 3, (2 * g0 + g1) // 3, (2 * b0 + b1) // 3, 255),
            ((r0 + 2 * r1) // 3, (g0 + 2 * g1) // 3, (b0 + 2 * b1) // 3, 255),
        )
    else:
        pal = (
            (r0, g0, b0, 255),
            (r1, g1, b1, 255),
            ((r0 + r1) // 2, (g0 + g1) // 2, (b0 + b1) // 2, 255),
            (0, 0, 0, 0),
        )
    return [pal[(bits >> (i * 2)) & 3] for i in range(16)]


def _decode_dxt5_alpha(buf: bytes, off: int) -> list[int]:
    a0, a1 = buf[off], buf[off + 1]
    bits = int.from_bytes(buf[off + 2 : off + 8], "little")
    if a0 > a1:
        pal = (
            a0,
            a1,
            (6 * a0 + 1 * a1) // 7,
            (5 * a0 + 2 * a1) // 7,
            (4 * a0 + 3 * a1) // 7,
            (3 * a0 + 4 * a1) // 7,
            (2 * a0 + 5 * a1) // 7,
            (1 * a0 + 6 * a1) // 7,
        )
    else:
        pal = (
            a0,
            a1,
            (4 * a0 + 1 * a1) // 5,
            (3 * a0 + 2 * a1) // 5,
            (2 * a0 + 3 * a1) // 5,
            (1 * a0 + 4 * a1) // 5,
            0,
            255,
        )
    return [pal[(bits >> (i * 3)) & 7] for i in range(16)]


def decode_dds_to_rgba(
    dds_path: Path,
    *,
    normal_dxt5nm: bool = False,
    opaque_alpha: bool = False,
) -> tuple[int, int, bytearray, str]:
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
        is_dxt1 = fourcc == b"DXT1"
        is_dxt3 = fourcc == b"DXT3"
        for by in range(bh):
            base_y = by * 4
            for bx in range(bw):
                if is_dxt1:
                    px = _decode_dxt_color_block(payload, pos, True)
                    alphas = None
                elif is_dxt3:
                    raw_a = int.from_bytes(payload[pos : pos + 8], "little")
                    alphas = [((raw_a >> (i * 4)) & 0xF) * 17 for i in range(16)]
                    px = _decode_dxt_color_block(payload, pos + 8, False)
                else:
                    alphas = _decode_dxt5_alpha(payload, pos)
                    px = _decode_dxt_color_block(payload, pos + 8, False)
                pos += blk_sz
                base_x = bx * 4
                for py in range(4):
                    y = base_y + py
                    if y >= height:
                        break
                    row_off = y * width
                    py4 = py * 4
                    for px_i in range(4):
                        x = base_x + px_i
                        if x >= width:
                            break
                        idx = py4 + px_i
                        r, g, b_c, a = px[idx]
                        if alphas is not None:
                            a = alphas[idx]
                        dst = (row_off + x) * 4
                        if normal_dxt5nm and fourcc == b"DXT5":
                            # Blizzard HoS/SC2 DXT5nm: A = X, G = Y (DirectX -> OpenGL/glTF flip G)
                            nx = (a / 127.5) - 1.0
                            ny = ((255 - g) / 127.5) - 1.0
                            nz = math.sqrt(max(0.0, 1.0 - nx * nx - ny * ny))
                            rgba[dst] = a
                            rgba[dst + 1] = 255 - g
                            rgba[dst + 2] = int(nz * 127.5 + 127.5)
                            rgba[dst + 3] = 255
                        else:
                            rgba[dst] = r
                            rgba[dst + 1] = g
                            rgba[dst + 2] = b_c
                            rgba[dst + 3] = 255 if opaque_alpha else a
        fmt = "DXT5nm" if (normal_dxt5nm and fourcc == b"DXT5") else fourcc.decode("ascii")
    elif (pf_flags & 0x40) and bitcnt == 32:
        is_bgra = b_mask == 0x000000FF and r_mask == 0x00FF0000
        n = width * height
        for i in range(n):
            p0, p1, p2, p3 = payload[i * 4 : i * 4 + 4]
            dst = i * 4
            if is_bgra:
                rgba[dst], rgba[dst + 1], rgba[dst + 2] = p2, p1, p0
            else:
                rgba[dst], rgba[dst + 1], rgba[dst + 2] = p0, p1, p2
            rgba[dst + 3] = 255 if opaque_alpha else p3
        fmt = "BGRA32" if is_bgra else "RGBA32"
    else:
        raise ValueError(
            f"Unsupported DDS format in {dds_path.name}: flags={pf_flags:#x}, fourcc={fourcc!r}, bpp={bitcnt}"
        )

    return width, height, rgba, fmt


def convert_dds_to_png_bytes(
    dds_path: Path,
    *,
    normal_dxt5nm: bool = False,
    opaque_alpha: bool = False,
) -> tuple[bytes, dict]:
    w, h, rgba, fmt = decode_dds_to_rgba(
        dds_path, normal_dxt5nm=normal_dxt5nm, opaque_alpha=opaque_alpha
    )
    png = encode_png_rgba(w, h, rgba)
    return png, {"src": dds_path.name, "width": w, "height": h, "format": fmt, "png_bytes": len(png)}


def convert_dds_to_png(dds_path: Path, png_path: Path) -> dict:
    png, meta = convert_dds_to_png_bytes(dds_path)
    png_path.parent.mkdir(parents=True, exist_ok=True)
    png_path.write_bytes(png)
    meta["out"] = str(png_path)
    return meta


# =============================================================================
# HoS Texture Resolver (Direct Mod Paths + asset_aliases.json Cache)
# =============================================================================
class TextureResolver:
    def __init__(self, assets_root: Path = EXTRACTED_ASSETS, aliases_json: Path = ALIASES_JSON):
        self.assets_root = assets_root
        self.aliases_json = aliases_json
        self._alias_by_name: dict[str, str] | None = None
        self._tex_dir_index: dict[str, Path] | None = None
        self._png_cache: dict[tuple[Path, bool, bool], tuple[bytes, dict]] = {}

    def _ensure_aliases(self) -> dict[str, str]:
        if self._alias_by_name is None:
            self._alias_by_name = {}
            if self.aliases_json.exists():
                try:
                    raw = json.loads(self.aliases_json.read_text(encoding="utf-8"))
                    for k, v in raw.items():
                        bn = Path(k.replace("\\", "/")).name.lower()
                        if bn.endswith(".dds") and bn not in self._alias_by_name:
                            self._alias_by_name[bn] = v
                except Exception:
                    pass
        return self._alias_by_name

    def _ensure_tex_dir_index(self) -> dict[str, Path]:
        if self._tex_dir_index is None:
            self._tex_dir_index = {}
            tex_dir = self.assets_root / "mods" / "heroes.stormmod" / "base.stormassets" / "assets" / "textures"
            if tex_dir.exists():
                for p in tex_dir.iterdir():
                    if p.suffix.lower() == ".dds":
                        self._tex_dir_index[p.name.lower()] = p
        return self._tex_dir_index

    def resolve(self, m3_tex_path: str, m3_path: Path | None = None) -> Path | None:
        if not m3_tex_path:
            return None
        rel = m3_tex_path.replace("\\", "/").lstrip("/").lower()
        if not rel.endswith(".dds"):
            return None

        # 1. Relative to M3's own *.stormassets ancestor (hero/map mod overrides)
        if m3_path is not None:
            for parent in m3_path.parents:
                if parent.name.lower().endswith(".stormassets"):
                    cand = parent / rel
                    if cand.exists():
                        return cand
                    break

        # 2. Standard core/heroes mod roots
        for mod in ("heroes.stormmod", "core.stormmod", "heroesdata.stormmod"):
            cand = self.assets_root / "mods" / mod / "base.stormassets" / rel
            if cand.exists():
                return cand

        # 3. Basename lookup in heroes.stormmod textures folder
        bn = Path(rel).name
        tex_idx = self._ensure_tex_dir_index()
        if bn in tex_idx:
            return tex_idx[bn]

        # 4. Alias table fallback (deduped CKeys across mods)
        aliases = self._ensure_aliases()
        if bn in aliases:
            cand = self.assets_root / aliases[bn]
            if cand.exists():
                return cand

        return None

    def get_png_bytes(
        self,
        dds_path: Path,
        *,
        normal_dxt5nm: bool = False,
        opaque_alpha: bool = False,
    ) -> tuple[bytes, dict]:
        key = (dds_path, normal_dxt5nm, opaque_alpha)
        if key not in self._png_cache:
            self._png_cache[key] = convert_dds_to_png_bytes(
                dds_path, normal_dxt5nm=normal_dxt5nm, opaque_alpha=opaque_alpha
            )
        return self._png_cache[key]


# =============================================================================
# Quaternion & Coordinate Helpers (Blizzard Z-up -> glTF Y-up: R_x(-90°))
# =============================================================================
def _quat_normalize(q: tuple[float, float, float, float]) -> list[float]:
    qx, qy, qz, qw = q
    if not (math.isfinite(qx) and math.isfinite(qy) and math.isfinite(qz) and math.isfinite(qw)):
        return [0.0, 0.0, 0.0, 1.0]
    n = math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw)
    if n < 1e-6:
        return [0.0, 0.0, 0.0, 1.0]
    return [qx / n, qy / n, qz / n, qw / n]


def _quat_mul(a: tuple[float, float, float, float], b: tuple[float, float, float, float]) -> tuple[float, float, float, float]:
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return (
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    )


def _sanitize_vec3(v: tuple[float, float, float], fallback: float = 0.0) -> list[float]:
    return [x if math.isfinite(x) else fallback for x in v]


# =============================================================================
# Pure-Python M3 (MD34) -> glTF 2.0 Binary (.glb) Converter
# =============================================================================
def convert_m3_to_glb(
    m3_path: Path,
    glb_path: Path,
    *,
    embed_textures: bool = True,
    embed_skin: bool = True,
    resolver: TextureResolver | None = None,
) -> dict:
    b = m3_path.read_bytes()
    magic, idx_off, idx_cnt = struct.unpack_from("<4sII", b, 0)
    if magic != b"43DM":
        raise ValueError(f"Not an M3 MD34 file: {m3_path} (magic={magic!r})")

    entries: list[tuple[str, int, int, int]] = []
    for i in range(idx_cnt):
        t, off, cnt, ver = struct.unpack_from("<4sIII", b, idx_off + i * 16)
        entries.append((t[::-1].decode("ascii", "replace"), off, cnt, ver))

    def get_char_str(ref_idx: int) -> str:
        if 0 < ref_idx < idx_cnt and entries[ref_idx][0] == "CHAR":
            _, o, c, _ = entries[ref_idx]
            return b[o : o + c].rstrip(b"\x00").decode("utf-8", "replace")
        return ""

    def chunk_span(entry_idx: int) -> int:
        nxt = entries[entry_idx + 1][1] if entry_idx + 1 < idx_cnt else idx_off
        return max(0, nxt - entries[entry_idx][1])

    # Locate MODL & DIV_
    modl_idx = next((i for i, e in enumerate(entries) if e[0] == "MODL"), None)
    div_idx = next((i for i, e in enumerate(entries) if e[0] == "DIV_"), None)
    if modl_idx is None or div_idx is None:
        raise ValueError(f"Missing MODL or DIV_ in {m3_path.name}")

    modl_off = entries[modl_idx][1]
    div_off = entries[div_idx][1]

    # DIV_ layout: faces(cnt,ref,flg), regions(cnt,ref,flg), batches(cnt,ref,flg), ...
    faces_cnt, faces_ref, _, regn_cnt, regn_ref, _, bat_cnt, bat_ref, _ = struct.unpack_from("<9I", b, div_off)
    if faces_ref >= idx_cnt or regn_ref >= idx_cnt:
        raise ValueError(f"Invalid DIV_ refs in {m3_path.name}")

    faces_off = entries[faces_ref][1]
    regn_off = entries[regn_ref][1]
    regn_ver = entries[regn_ref][3]
    regn_stride = chunk_span(regn_ref) // max(regn_cnt, 1)

    # Parse REGN entries (including firstBoneLookupIndex / numberOfBoneLookupIndices)
    regions: list[dict] = []
    total_verts = 0
    for r in range(regn_cnt):
        ro = regn_off + r * regn_stride
        if regn_ver >= 4:
            _, _, first_v, num_v, first_fi, num_fi = struct.unpack_from("<6I", b, ro)
            num_bones, first_bl, num_bl = struct.unpack_from("<3H", b, ro + 24)
        else:
            _, first_v, num_v, first_fi, num_fi = struct.unpack_from("<H4I", b, ro)
            num_bones, first_bl, num_bl = struct.unpack_from("<3H", b, ro + 18)
        regions.append(
            {
                "index": r,
                "first_v": first_v,
                "num_v": num_v,
                "first_fi": first_fi,
                "num_fi": num_fi,
                "num_bones": num_bones,
                "first_bl": first_bl,
                "num_bl": num_bl,
            }
        )
        total_verts = max(total_verts, first_v + num_v)

    # Parse BAT_ -> region_index -> matm_index mapping
    region_to_matm: dict[int, int] = {}
    if 0 < bat_ref < idx_cnt and entries[bat_ref][0] == "BAT_" and bat_cnt > 0:
        bat_off = entries[bat_ref][1]
        bat_ver = entries[bat_ref][3]
        bat_stride = 14 if bat_ver == 1 else (chunk_span(bat_ref) // max(bat_cnt, 1))
        for bi in range(bat_cnt):
            bo = bat_off + bi * bat_stride
            if bo + 12 <= len(b):
                _, _, regn_i, _, _, matm_i = struct.unpack_from("<6H", b, bo)
                if regn_i < regn_cnt and regn_i not in region_to_matm:
                    region_to_matm[regn_i] = matm_i

    # Locate vertex buffer (U8__) referenced in MODL
    vbuf_ref = None
    vflags = 0
    for o in range(0, min(512, len(b) - modl_off - 12), 4):
        cnt, ref, _ = struct.unpack_from("<III", b, modl_off + o)
        if (
            0 < ref < idx_cnt
            and entries[ref][0] == "U8__"
            and cnt == entries[ref][2]
            and total_verts > 0
            and cnt % total_verts == 0
        ):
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

    # Locate BONE, IREF, boneLookup (U16_ right after DIV_ ref in MODL)
    bone_idx = next((i for i, e in enumerate(entries) if e[0] == "BONE"), None)
    iref_idx = next((i for i, e in enumerate(entries) if e[0] == "IREF"), None)
    bone_lookup: tuple[int, ...] = ()
    # In MODL, boneLookup ref immediately follows the DIV_ ref (12 bytes later)
    for o in range(0, min(256, len(b) - modl_off - 24), 4):
        c_div, r_div, _ = struct.unpack_from("<III", b, modl_off + o)
        if r_div == div_idx and c_div == 1:
            bl_cnt, bl_ref, _ = struct.unpack_from("<III", b, modl_off + o + 12)
            if 0 < bl_ref < idx_cnt and entries[bl_ref][0] == "U16_" and bl_cnt == entries[bl_ref][2]:
                bone_lookup = struct.unpack_from(f"<{bl_cnt}H", b, entries[bl_ref][1])
            break

    has_skin = (
        embed_skin
        and bone_idx is not None
        and iref_idx is not None
        and entries[bone_idx][2] > 0
        and entries[bone_idx][2] == entries[iref_idx][2]
        and len(bone_lookup) > 0
        and vstride >= 20
    )
    bone_cnt = entries[bone_idx][2] if has_skin else 0

    # Build vertex -> region lookup for bone index remapping
    vert_region: list[dict | None] = [None] * total_verts
    for reg in regions:
        fv, nv = reg["first_v"], reg["num_v"]
        for vi in range(fv, min(fv + nv, total_verts)):
            vert_region[vi] = reg

    # Decode vertices (Blizzard Z-up -> glTF Y-up via R_x(-90°): (x, y, z) -> (x, z, -y))
    positions = bytearray()
    normals = bytearray()
    uvs = bytearray()
    joints_buf = bytearray()
    weights_buf = bytearray()
    min_p = [1e9, 1e9, 1e9]
    max_p = [-1e9, -1e9, -1e9]

    for vi in range(total_verts):
        vo = vbuf_off + vi * vstride
        px, py, pz = struct.unpack_from("<3f", b, vo)
        gx, gy, gz = px, pz, -py
        positions.extend(struct.pack("<3f", gx, gy, gz))
        if gx < min_p[0]: min_p[0] = gx
        if gy < min_p[1]: min_p[1] = gy
        if gz < min_p[2]: min_p[2] = gz
        if gx > max_p[0]: max_p[0] = gx
        if gy > max_p[1]: max_p[1] = gy
        if gz > max_p[2]: max_p[2] = gz

        if has_skin:
            bw = b[vo + 12 : vo + 16]
            bi = b[vo + 16 : vo + 20]
            reg = vert_region[vi]
            first_bl = reg["first_bl"] if reg else 0
            num_bl = reg["num_bl"] if reg else len(bone_lookup)
            w_sum = bw[0] + bw[1] + bw[2] + bw[3]
            j_out = [0, 0, 0, 0]
            w_out = [0.0, 0.0, 0.0, 0.0]
            if w_sum > 0:
                inv_sum = 1.0 / float(w_sum)
                for k in range(4):
                    if bw[k] > 0:
                        bl_i = first_bl + bi[k]
                        g_bone = bone_lookup[bl_i] if (bi[k] < num_bl and bl_i < len(bone_lookup)) else 0
                        if g_bone >= bone_cnt:
                            g_bone = 0
                        j_out[k] = g_bone
                        w_out[k] = bw[k] * inv_sum
            else:
                # Fallback rigid bind to region's first bone so vertex stays valid
                fallback_bone = bone_lookup[first_bl] if first_bl < len(bone_lookup) else 0
                j_out[0] = fallback_bone if fallback_bone < bone_cnt else 0
                w_out[0] = 1.0
            joints_buf.extend(struct.pack("<4H", *j_out))
            weights_buf.extend(struct.pack("<4f", *w_out))

        # Normal at offset 20 (4 u8s: nx, ny, nz, sign)
        if vstride >= 24:
            nx = (b[vo + 20] / 127.5) - 1.0
            ny = (b[vo + 21] / 127.5) - 1.0
            nz = (b[vo + 22] / 127.5) - 1.0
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

    # Parse Materials (MATM -> MAT_ v19 -> LAYR v26 -> CHAR texture paths)
    matm_idx = next((i for i, e in enumerate(entries) if e[0] == "MATM"), None)
    mat_idx = next((i for i, e in enumerate(entries) if e[0] == "MAT_"), None)
    matm_table: list[tuple[int, int]] = []
    if matm_idx is not None:
        _, mo, mc, _ = entries[matm_idx]
        for k in range(mc):
            matm_table.append(struct.unpack_from("<II", b, mo + k * 8))

    def read_layr_tex(mat_base: int, field_off: int) -> str:
        if mat_base + field_off + 12 > len(b):
            return ""
        c, ref, _ = struct.unpack_from("<III", b, mat_base + field_off)
        if c >= 1 and 0 < ref < idx_cnt and entries[ref][0] == "LAYR":
            lo = entries[ref][1]
            # LAYR+0 is u32 id, LAYR+4 is imagePath CHAR ref (cnt, idx, flg)
            lc, lref, _ = struct.unpack_from("<III", b, lo + 4)
            if lc > 1:
                return get_char_str(lref)
        return ""

    mat_defs: list[dict] = []
    if mat_idx is not None:
        _, m_off, m_cnt, m_ver = entries[mat_idx]
        m_stride = 340 if m_ver == 19 else (chunk_span(mat_idx) // max(m_cnt, 1))
        for m in range(m_cnt):
            base = m_off + m * m_stride
            name_ref = struct.unpack_from("<I", b, base + 4)[0] if base + 8 <= len(b) else 0
            mat_name = get_char_str(name_ref) or f"{m3_path.stem}_mat_{m}"
            diff_tex = read_layr_tex(base, 52)
            emis_tex = read_layr_tex(base, 100)
            norm_tex = read_layr_tex(base, 172)
            mat_defs.append(
                {
                    "name": mat_name,
                    "diff": diff_tex,
                    "emis": emis_tex,
                    "norm": norm_tex,
                }
            )

    # Assemble binary buffer segments with helper
    bin_chunks: list[bytes] = []
    bin_offset = 0
    buffer_views: list[dict] = []
    accessors: list[dict] = []

    def add_buffer_view(raw: bytes | bytearray, target: int | None = None) -> int:
        nonlocal bin_offset
        raw_bytes = bytes(raw)
        bv: dict = {"buffer": 0, "byteOffset": bin_offset, "byteLength": len(raw_bytes)}
        if target is not None:
            bv["target"] = target
        bv_idx = len(buffer_views)
        buffer_views.append(bv)
        pad = (4 - (len(raw_bytes) % 4)) % 4
        bin_chunks.append(raw_bytes + (b"\x00" * pad))
        bin_offset += len(raw_bytes) + pad
        return bv_idx

    def add_accessor(
        raw: bytes | bytearray,
        component_type: int,
        count: int,
        acc_type: str,
        target: int | None = None,
        min_v: list[float] | None = None,
        max_v: list[float] | None = None,
    ) -> int:
        bv_idx = add_buffer_view(raw, target=target)
        acc: dict = {
            "bufferView": bv_idx,
            "componentType": component_type,
            "count": count,
            "type": acc_type,
        }
        if min_v is not None:
            acc["min"] = min_v
        if max_v is not None:
            acc["max"] = max_v
        idx = len(accessors)
        accessors.append(acc)
        return idx

    acc_pos = add_accessor(positions, 5126, total_verts, "VEC3", target=34962, min_v=min_p, max_v=max_p)
    acc_nrm = add_accessor(normals, 5126, total_verts, "VEC3", target=34962)
    acc_uv = add_accessor(uvs, 5126, total_verts, "VEC2", target=34962)
    acc_joints = add_accessor(joints_buf, 5123, total_verts, "VEC4", target=34962) if has_skin else None
    acc_weights = add_accessor(weights_buf, 5126, total_verts, "VEC4", target=34962) if has_skin else None

    # Build glTF materials & embedded PNG images/textures
    if resolver is None and embed_textures:
        resolver = TextureResolver()

    images: list[dict] = []
    textures: list[dict] = []
    gltf_materials: list[dict] = []
    img_cache: dict[tuple[Path, bool, bool], int] = {}
    embedded_tex_names: list[str] = []

    def embed_texture(rel_tex: str, *, is_normal: bool = False, opaque_alpha: bool = False) -> int | None:
        if not embed_textures or not rel_tex or resolver is None:
            return None
        dds_path = resolver.resolve(rel_tex, m3_path)
        if dds_path is None:
            return None
        key = (dds_path, is_normal, opaque_alpha)
        if key in img_cache:
            return img_cache[key]
        try:
            png_bytes, meta = resolver.get_png_bytes(
                dds_path, normal_dxt5nm=is_normal, opaque_alpha=opaque_alpha
            )
        except Exception:
            return None
        bv_idx = add_buffer_view(png_bytes)
        img_idx = len(images)
        images.append({"bufferView": bv_idx, "mimeType": "image/png", "name": dds_path.stem})
        tex_idx = len(textures)
        textures.append({"sampler": 0, "source": img_idx})
        img_cache[key] = tex_idx
        embedded_tex_names.append(f"{dds_path.name} ({meta['width']}x{meta['height']} {meta['format']})")
        return tex_idx

    # Map matm_idx -> gltf_material_idx
    matm_to_gltf: dict[int, int] = {}

    def get_gltf_material(matm_i: int | None) -> int:
        key = -1 if matm_i is None else matm_i
        if key in matm_to_gltf:
            return matm_to_gltf[key]

        mat_def = None
        if matm_i is not None and 0 <= matm_i < len(matm_table):
            m_type, m_sub = matm_table[matm_i]
            if m_type == 1 and 0 <= m_sub < len(mat_defs):
                mat_def = mat_defs[m_sub]
        if mat_def is None and mat_defs:
            # Fallback to primary standard material if composite/displacement ref
            mat_def = mat_defs[0]

        pbr: dict = {"metallicFactor": 0.08, "roughnessFactor": 0.72}
        mat_obj: dict = {
            "name": mat_def["name"] if mat_def else f"{m3_path.stem}_mat",
            "pbrMetallicRoughness": pbr,
        }
        if mat_def:
            # Blizzard HoS hero/unit diffuse alpha holds team-color mask, so force opaque alpha on baseColor
            diff_tex_idx = embed_texture(mat_def["diff"], opaque_alpha=True)
            emis_tex_idx = embed_texture(mat_def["emis"], opaque_alpha=True)
            norm_tex_idx = embed_texture(mat_def["norm"], is_normal=True)
            if diff_tex_idx is not None:
                pbr["baseColorTexture"] = {"index": diff_tex_idx}
                pbr["baseColorFactor"] = [1.0, 1.0, 1.0, 1.0]
            elif emis_tex_idx is not None:
                # VFX meshes like RegenGlobe HeartInner only author an emissive map
                pbr["baseColorTexture"] = {"index": emis_tex_idx}
                pbr["baseColorFactor"] = [1.0, 1.0, 1.0, 1.0]
            else:
                pbr["baseColorFactor"] = [0.85, 0.85, 0.88, 1.0]
            if emis_tex_idx is not None:
                mat_obj["emissiveTexture"] = {"index": emis_tex_idx}
                mat_obj["emissiveFactor"] = [0.85, 0.85, 0.85]
            if norm_tex_idx is not None:
                mat_obj["normalTexture"] = {"index": norm_tex_idx}
        else:
            pbr["baseColorFactor"] = [0.85, 0.85, 0.88, 1.0]

        g_idx = len(gltf_materials)
        gltf_materials.append(mat_obj)
        matm_to_gltf[key] = g_idx
        return g_idx

    # Build per-region mesh primitives (grouped by glTF material index for draw-call efficiency)
    indices_by_mat: dict[int, bytearray] = {}
    total_indices = 0
    for reg in regions:
        fv, first_fi, num_fi = reg["first_v"], reg["first_fi"], reg["num_fi"]
        g_mat = get_gltf_material(region_to_matm.get(reg["index"], 0 if matm_table else None))
        buf = indices_by_mat.setdefault(g_mat, bytearray())
        for k in range(0, num_fi - (num_fi % 3), 3):
            i0, i1, i2 = struct.unpack_from("<3H", b, faces_off + (first_fi + k) * 2)
            v0, v1, v2 = fv + i0, fv + i1, fv + i2
            if v0 < total_verts and v1 < total_verts and v2 < total_verts:
                buf.extend(struct.pack("<3I", v0, v1, v2))
                total_indices += 3

    primitives: list[dict] = []
    for g_mat, idx_arr in indices_by_mat.items():
        if not idx_arr:
            continue
        cnt = len(idx_arr) // 4
        acc_idx = add_accessor(idx_arr, 5125, cnt, "SCALAR", target=34963)
        attrs: dict[str, int] = {"POSITION": acc_pos, "NORMAL": acc_nrm, "TEXCOORD_0": acc_uv}
        if has_skin and acc_joints is not None and acc_weights is not None:
            attrs["JOINTS_0"] = acc_joints
            attrs["WEIGHTS_0"] = acc_weights
        primitives.append({"attributes": attrs, "indices": acc_idx, "material": g_mat, "mode": 4})

    # Build scene graph & optional skeletal skin
    nodes: list[dict] = []
    skins: list[dict] = []
    if has_skin:
        # Node 0 = Root container, Node 1 = Skinned Mesh, Nodes 2..2+bone_cnt-1 = Bones
        root_children: list[int] = [1]
        nodes.append({"name": m3_path.stem, "children": root_children})
        nodes.append({"name": f"{m3_path.stem}_mesh", "mesh": 0, "skin": 0})

        bone_off = entries[bone_idx][1]
        bone_stride = 160 if entries[bone_idx][3] == 1 else (chunk_span(bone_idx) // max(bone_cnt, 1))
        bone_parents: list[int] = []
        bone_children: list[list[int]] = [[] for _ in range(bone_cnt)]

        # Pre-create bone node dicts
        q_c = (-SQRT2_HALF, 0.0, 0.0, SQRT2_HALF)  # R_x(-90°): Z-up -> Y-up
        for k in range(bone_cnt):
            base = bone_off + k * bone_stride
            name_ref = struct.unpack_from("<I", b, base + 8)[0]
            bname = get_char_str(name_ref) or f"Bone_{k}"
            parent = struct.unpack_from("<h", b, base + 20)[0]
            pos = struct.unpack_from("<3f", b, base + 32)
            rot = struct.unpack_from("<4f", b, base + 68)
            scl = struct.unpack_from("<3f", b, base + 116)
            bone_parents.append(parent)

            if parent < 0 or parent >= bone_cnt:
                # Root bone: left-multiply local TRS by C = R_x(-90°)
                t = _sanitize_vec3((pos[0], pos[2], -pos[1]), 0.0)
                q = _quat_normalize(_quat_mul(q_c, rot))
                s = _sanitize_vec3(scl, 1.0)
                root_children.append(2 + k)
            else:
                t = _sanitize_vec3(pos, 0.0)
                q = _quat_normalize(rot)
                s = _sanitize_vec3(scl, 1.0)
                bone_children[parent].append(2 + k)

            nodes.append({"name": bname, "translation": t, "rotation": q, "scale": s})

        for k in range(bone_cnt):
            if bone_children[k]:
                nodes[2 + k]["children"] = bone_children[k]

        # Inverse Bind Matrices: IBM_gltf = IREF_m3 * C^{-1}
        # Since C^{-1} = R_x(+90°) maps [x, y, z] -> [x, -z, y], columns become (c0, c2, -c1, c3)
        iref_off = entries[iref_idx][1]
        ibm_buf = bytearray()
        for k in range(bone_cnt):
            m = struct.unpack_from("<16f", b, iref_off + k * 64)
            c0 = m[0:4]
            c1 = m[4:8]
            c2 = m[8:12]
            c3 = m[12:16]
            ibm_cols = (
                c0[0], c0[1], c0[2], c0[3],
                c2[0], c2[1], c2[2], c2[3],
                -c1[0], -c1[1], -c1[2], -c1[3],
                c3[0], c3[1], c3[2], c3[3],
            )
            ibm_buf.extend(struct.pack("<16f", *ibm_cols))

        acc_ibm = add_accessor(ibm_buf, 5126, bone_cnt, "MAT4")
        skins.append(
            {
                "name": f"{m3_path.stem}_skin",
                "joints": list(range(2, 2 + bone_cnt)),
                "inverseBindMatrices": acc_ibm,
            }
        )
    else:
        nodes.append({"name": m3_path.stem, "mesh": 0})

    bin_blob = b"".join(bin_chunks)
    gltf: dict = {
        "asset": {"version": "2.0", "generator": "Forge-Games-HoS convert_m3_dds.py v2"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": nodes,
        "materials": gltf_materials,
        "meshes": [{"name": m3_path.stem, "primitives": primitives}],
        "buffers": [{"byteLength": len(bin_blob)}],
        "bufferViews": buffer_views,
        "accessors": accessors,
    }
    if skins:
        gltf["skins"] = skins
    if images:
        gltf["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}]
        gltf["images"] = images
        gltf["textures"] = textures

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
        "primitives": len(primitives),
        "materials": len(gltf_materials),
        "textures_embedded": embedded_tex_names,
        "bones": bone_cnt,
        "skinned": has_skin,
        "vstride": vstride,
        "vflags": hex(vflags),
        "glb_bytes": len(glb),
    }


def run_sample_pack(out_dir: Path, *, embed_textures: bool = True, embed_skin: bool = True) -> None:
    models_out = out_dir / "models"
    icons_out = out_dir / "icons"
    report: dict = {"models": [], "icons": [], "errors": []}
    resolver = TextureResolver()

    # Representative HoS 3D models: Heroes (Gul'dan, Arthas), Minion, Tower, Regen Globe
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
            res = convert_m3_to_glb(
                hit,
                models_out / f"{hit.stem}.glb",
                embed_textures=embed_textures,
                embed_skin=embed_skin,
                resolver=resolver,
            )
            report["models"].append(res)
            print(
                f"[M3->GLB] {res['src']:42s} verts={res['vertices']:6,} tris={res['triangles']:6,} "
                f"bones={res['bones']:3d} mats={res['materials']} tex={len(res['textures_embedded'])} "
                f"-> {res['glb_bytes']:,} B"
            )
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
    print(
        f"Sample pack complete: {len(report['models'])} GLBs, {len(report['icons'])} PNGs, "
        f"{len(report['errors'])} errors -> {out_dir}"
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--m3", type=Path, default=None)
    ap.add_argument("--dds", type=Path, default=None)
    ap.add_argument("--out", type=Path, default=None)
    ap.add_argument("--sample-pack", action="store_true")
    ap.add_argument("--no-textures", action="store_true")
    ap.add_argument("--no-skin", action="store_true")
    args = ap.parse_args()

    if args.sample_pack:
        run_sample_pack(
            args.out or DEFAULT_OUT_DIR,
            embed_textures=not args.no_textures,
            embed_skin=not args.no_skin,
        )
    elif args.m3 and args.out:
        print(
            json.dumps(
                convert_m3_to_glb(
                    args.m3,
                    args.out,
                    embed_textures=not args.no_textures,
                    embed_skin=not args.no_skin,
                ),
                indent=2,
            )
        )
    elif args.dds and args.out:
        print(json.dumps(convert_dds_to_png(args.dds, args.out), indent=2))
    else:
        ap.print_help()


if __name__ == "__main__":
    main()
