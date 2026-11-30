#!/usr/bin/env python3
"""
Pure-Python Blizzard Heroes of the Storm (.m3/.m3a MD34 -> glTF 2.0 .glb) and
(.dds DXT1/DXT3/DXT5/BGRA32 -> .png) offline asset converter (zero external deps).

v3 Capabilities:
  - Geometry: POSITION, NORMAL, TEXCOORD_0 (Blizzard Z-up -> glTF Y-up via R_x(-90°))
  - Skeletal Skinning: BONE v1 hierarchy, IREF inverseBindMatrices (IBM = IREF * C^-1),
    per-region DIV_ boneLookup (U16_) remapping, JOINTS_0 (u16x4), WEIGHTS_0 (f32x4)
  - Skeletal Animations (M3 embedded & external .m3a): SEQS v2 + STG_ v0 + STC_ v4 +
    SD3V v0 (translation/scale) + SD4Q v0 (rotation) matched by BONE animId, with
    shared timestamp accessor deduplication and Y-up root-bone keyframe transform
  - PBR Materials & Embedded Textures: BAT_ -> MATM -> MAT_ v19 -> LAYR v26
    (Diffuse baseColorTexture, Emissive emissiveTexture, DXT5nm Normal normalTexture)
    decoded directly from extracted HoS .dds assets into embedded PNG bufferViews.

Usage:
  py convert_m3_dds.py --m3 input.m3 [--m3a anims.m3a] --out output.glb
  py convert_m3_dds.py --dds input.dds --out output.png
  py convert_m3_dds.py --sample-pack
"""

import argparse
import json
import math
import shutil
import struct
import zlib
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
EXTRACTED_ROOT = REPO_ROOT / "artifacts" / "hos-extracted"
EXTRACTED_ASSETS = EXTRACTED_ROOT / "assets"
ALIASES_JSON = EXTRACTED_ROOT / "asset_aliases.json"
DEFAULT_OUT_DIR = REPO_ROOT / "artifacts" / "hos-godot-assets"

SQRT2_HALF = math.sqrt(0.5)
Q_ZUP_TO_YUP = (-SQRT2_HALF, 0.0, 0.0, SQRT2_HALF)  # R_x(-90°): (x, y, z) -> (x, z, -y)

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
    elif bitcnt == 8:
        n = width * height
        for i in range(n):
            v = payload[i]
            dst = i * 4
            rgba[dst] = v
            rgba[dst + 1] = v
            rgba[dst + 2] = v
            rgba[dst + 3] = 255 if opaque_alpha else v
        fmt = "L8/A8"
    else:
        raise ValueError(
            f"Unsupported DDS format in {dds_path.name}: flags={pf_flags:#x}, fourcc={fourcc!r}, bpp={bitcnt}"
        )

    return width, height, rgba, fmt


def _resize_rgba_nearest(rgba: bytearray, sw: int, sh: int, dw: int, dh: int) -> bytearray:
    if sw == dw and sh == dh:
        return rgba
    out = bytearray(dw * dh * 4)
    for y in range(dh):
        sy = min(sh - 1, (y * sh) // dh)
        srow = sy * sw
        drow = y * dw
        for x in range(dw):
            sx = min(sw - 1, (x * sw) // dw)
            si = (srow + sx) * 4
            di = (drow + x) * 4
            out[di : di + 4] = rgba[si : si + 4]
    return out


def compose_vfx_rgba_png(
    color_dds: Path | None,
    alpha_dds: Path | None = None,
    *,
    blend_mode: int = 1,
    max_dim: int = 512,
) -> tuple[bytes, dict]:
    """Compose a Blizzard VFX color DDS + optional alphaMask DDS into a transparent RGBA PNG.
    Preserves true alpha masks (Storm_Streak02, CleanBeam_C, Storm_FrostSplat01, etc.) and
    derives clean luminance alpha for additive/alpha-add fire/lightning sheets with opaque alpha.
    """
    if color_dds is None and alpha_dds is None:
        raise ValueError("compose_vfx_rgba_png requires at least one DDS path")

    if color_dds is not None:
        w, h, rgba, fmt = decode_dds_to_rgba(color_dds, opaque_alpha=False)
        src_name = color_dds.name
    else:
        w, h, a_rgba, fmt = decode_dds_to_rgba(alpha_dds, opaque_alpha=False)
        src_name = alpha_dds.name
        # Alpha-only VFX mask: tint white with mask luminance/alpha
        rgba = bytearray(len(a_rgba))
        has_var_alpha = any(a_rgba[i] < 250 for i in range(3, len(a_rgba), 4))
        for i in range(0, len(a_rgba), 4):
            lum = max(a_rgba[i], a_rgba[i + 1], a_rgba[i + 2])
            a_val = a_rgba[i + 3] if has_var_alpha else lum
            rgba[i] = max(lum, a_val)
            rgba[i + 1] = max(lum, a_val)
            rgba[i + 2] = max(lum, a_val)
            rgba[i + 3] = a_val

    if max(w, h) > max_dim:
        scale = max_dim / max(w, h)
        nw, nh = max(4, int(round(w * scale))), max(4, int(round(h * scale)))
        rgba = _resize_rgba_nearest(rgba, w, h, nw, nh)
        w, h = nw, nh

    if color_dds is not None and alpha_dds is not None and alpha_dds != color_dds:
        try:
            aw, ah, a_rgba, _ = decode_dds_to_rgba(alpha_dds, opaque_alpha=False)
            if aw != w or ah != h:
                a_rgba = _resize_rgba_nearest(a_rgba, aw, ah, w, h)
            has_var_a = any(a_rgba[i] < 250 for i in range(3, len(a_rgba), 4))
            has_col_a = any(rgba[i] < 250 for i in range(3, len(rgba), 4))
            for i in range(0, len(rgba), 4):
                mask = a_rgba[i + 3] if has_var_a else max(a_rgba[i], a_rgba[i + 1], a_rgba[i + 2])
                if has_col_a:
                    rgba[i + 3] = (rgba[i + 3] * mask) // 255
                else:
                    rgba[i + 3] = mask
        except Exception:
            pass
    elif blend_mode in (2, 3):
        # Additive / AlphaAdd texture with all-opaque alpha -> derive clean luminance alpha
        if not any(rgba[i] < 250 for i in range(3, len(rgba), 4)):
            for i in range(0, len(rgba), 4):
                rgba[i + 3] = max(rgba[i], rgba[i + 1], rgba[i + 2])

    png = encode_png_rgba(w, h, rgba)
    return png, {"src": src_name, "width": w, "height": h, "format": fmt, "png_bytes": len(png)}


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
# Pure-Python IMA-ADPCM (0x0011) -> 16-bit PCM WAV Decoder
# =============================================================================
_IMA_INDEX_TABLE = (-1, -1, -1, -1, 2, 4, 6, 8, -1, -1, -1, -1, 2, 4, 6, 8)
_IMA_STEP_TABLE = (
    7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31,
    34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143,
    157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658,
    724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024,
    3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899,
    15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
)


def _ima_step(nibble: int, pred: int, idx: int) -> tuple[int, int]:
    step = _IMA_STEP_TABLE[idx]
    diff = step >> 3
    if nibble & 1:
        diff += step >> 2
    if nibble & 2:
        diff += step >> 1
    if nibble & 4:
        diff += step
    if nibble & 8:
        pred -= diff
    else:
        pred += diff
    if pred > 32767:
        pred = 32767
    elif pred < -32768:
        pred = -32768
    idx += _IMA_INDEX_TABLE[nibble]
    if idx < 0:
        idx = 0
    elif idx > 88:
        idx = 88
    return pred, idx


def convert_wav_to_pcm16(wav_in: Path, wav_out: Path) -> dict:
    raw = wav_in.read_bytes()
    if raw[:4] != b"RIFF" or raw[8:12] != b"WAVE":
        raise ValueError(f"Not a RIFF WAVE file: {wav_in}")
    fmt_tag = channels = sample_rate = block_align = bps = 0
    data_chunk = b""
    pos = 12
    while pos + 8 <= len(raw):
        cid, csz = struct.unpack_from("<4sI", raw, pos)
        payload = raw[pos + 8 : pos + 8 + csz]
        if cid == b"fmt " and len(payload) >= 16:
            fmt_tag, channels, sample_rate, _, block_align, bps = struct.unpack_from("<HHIIHH", payload, 0)
        elif cid == b"data":
            data_chunk = payload
        pos += 8 + csz + (csz & 1)

    wav_out.parent.mkdir(parents=True, exist_ok=True)
    if fmt_tag in (1, 3):
        wav_out.write_bytes(raw)
        return {"src": wav_in.name, "out": str(wav_out), "codec": "PCM" if fmt_tag == 1 else "IEEE_FLOAT", "channels": channels, "sample_rate": sample_rate, "bytes": len(raw)}
    if fmt_tag != 0x0011 or channels not in (1, 2) or block_align < 4 * channels:
        raise ValueError(f"Unsupported WAV format in {wav_in.name}: tag={fmt_tag:#06x} ch={channels} ba={block_align}")

    pcm = bytearray()
    n_blocks = len(data_chunk) // block_align
    for bi in range(n_blocks):
        bo = bi * block_align
        preds = []
        idxs = []
        for c in range(channels):
            p, ix, _ = struct.unpack_from("<hBB", data_chunk, bo + c * 4)
            preds.append(p)
            idxs.append(min(88, max(0, ix)))
        for c in range(channels):
            pcm.extend(struct.pack("<h", preds[c]))
        body_off = bo + 4 * channels
        body_end = bo + block_align
        if channels == 1:
            p, ix = preds[0], idxs[0]
            for byte in data_chunk[body_off:body_end]:
                p, ix = _ima_step(byte & 0x0F, p, ix)
                pcm.extend(struct.pack("<h", p))
                p, ix = _ima_step((byte >> 4) & 0x0F, p, ix)
                pcm.extend(struct.pack("<h", p))
        else:
            # Stereo IMA-ADPCM: 4 bytes (8 nibbles) per channel interleaved
            cur = body_off
            while cur + 8 <= body_end:
                ch_samples = [[], []]
                for c in range(2):
                    p, ix = preds[c], idxs[c]
                    for byte in data_chunk[cur + c * 4 : cur + (c + 1) * 4]:
                        p, ix = _ima_step(byte & 0x0F, p, ix)
                        ch_samples[c].append(p)
                        p, ix = _ima_step((byte >> 4) & 0x0F, p, ix)
                        ch_samples[c].append(p)
                    preds[c], idxs[c] = p, ix
                for si in range(8):
                    pcm.extend(struct.pack("<hh", ch_samples[0][si], ch_samples[1][si]))
                cur += 8

    byte_rate = sample_rate * channels * 2
    pcm_ba = channels * 2
    hdr = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + len(pcm),
        b"WAVE",
        b"fmt ",
        16,
        1,  # PCM
        channels,
        sample_rate,
        byte_rate,
        pcm_ba,
        16,
        b"data",
        len(pcm),
    )
    out_bytes = hdr + bytes(pcm)
    wav_out.write_bytes(out_bytes)
    return {
        "src": wav_in.name,
        "out": str(wav_out),
        "codec": "IMA-ADPCM->PCM16",
        "channels": channels,
        "sample_rate": sample_rate,
        "bytes": len(out_bytes),
    }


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

        if m3_path is not None:
            for parent in m3_path.parents:
                if parent.name.lower().endswith(".stormassets"):
                    cand = parent / rel
                    if cand.exists():
                        return cand
                    break

        for mod in ("heroes.stormmod", "core.stormmod", "heroesdata.stormmod"):
            cand = self.assets_root / "mods" / mod / "base.stormassets" / rel
            if cand.exists():
                return cand

        bn = Path(rel).name
        tex_idx = self._ensure_tex_dir_index()
        if bn in tex_idx:
            return tex_idx[bn]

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
# MD34 Binary Chunk Parser (shared by .m3 and .m3a)
# =============================================================================
def _parse_md34(raw: bytes, label: str) -> tuple[list[tuple[str, int, int, int]], int]:
    magic, idx_off, idx_cnt = struct.unpack_from("<4sII", raw, 0)
    if magic != b"43DM":
        raise ValueError(f"Not an M3/M3A MD34 file: {label} (magic={magic!r})")
    entries: list[tuple[str, int, int, int]] = []
    for i in range(idx_cnt):
        t, off, cnt, ver = struct.unpack_from("<4sIII", raw, idx_off + i * 16)
        entries.append((t[::-1].decode("ascii", "replace"), off, cnt, ver))
    return entries, idx_off


def _md34_char(raw: bytes, entries: list[tuple[str, int, int, int]], ref_idx: int) -> str:
    if 0 < ref_idx < len(entries) and entries[ref_idx][0] == "CHAR":
        _, o, c, _ = entries[ref_idx]
        return raw[o : o + c].rstrip(b"\x00").decode("utf-8", "replace")
    return ""


def _md34_span(entries: list[tuple[str, int, int, int]], idx_off: int, entry_idx: int) -> int:
    nxt = entries[entry_idx + 1][1] if entry_idx + 1 < len(entries) else idx_off
    return max(0, nxt - entries[entry_idx][1])


def extract_md34_vfx_tracks(
    raw: bytes,
    entries: list[tuple[str, int, int, int]],
    idx_off: int,
) -> tuple[dict[int, dict], dict[int, dict]]:
    """Extract SD2V (slot 1: UV offset scroll) and SDR3 (slot 5: opacity/brightness/emission rate)
    keyframe tracks from STC_ chunks keyed by animId (u32).
    """
    sd2v_map: dict[int, dict] = {}
    sdr3_map: dict[int, dict] = {}
    stc_i = next((i for i, e in enumerate(entries) if e[0] == "STC_"), None)
    if stc_i is None:
        return sd2v_map, sdr3_map
    idx_cnt = len(entries)
    co, cc, cv = entries[stc_i][1], entries[stc_i][2], entries[stc_i][3]
    stc_stride = 204 if cv == 4 else (_md34_span(entries, idx_off, stc_i) // max(cc, 1))

    for c in range(cc):
        base = co + c * stc_stride
        if base + 120 > len(raw):
            continue
        aid_cnt, aid_ref, _ = struct.unpack_from("<III", raw, base + 20)
        aref_cnt, aref_ref, _ = struct.unpack_from("<III", raw, base + 32)
        if not (0 < aid_ref < idx_cnt and 0 < aref_ref < idx_cnt and aid_cnt == aref_cnt and aid_cnt > 0):
            continue
        aids = struct.unpack_from(f"<{aid_cnt}I", raw, entries[aid_ref][1])
        arefs = [struct.unpack_from("<HH", raw, entries[aref_ref][1] + j * 4) for j in range(aref_cnt)]

        sd2v_cnt, sd2v_ref, _ = struct.unpack_from("<III", raw, base + 60)
        sdr3_cnt, sdr3_ref, _ = struct.unpack_from("<III", raw, base + 108)
        has_sd2v = 0 < sd2v_ref < idx_cnt and entries[sd2v_ref][0] == "SD2V"
        has_sdr3 = 0 < sdr3_ref < idx_cnt and entries[sdr3_ref][0] == "SDR3"

        for aid, (aidx, atype) in zip(aids, arefs):
            if atype == 1 and has_sd2v and aidx < sd2v_cnt:
                sd_off = entries[sd2v_ref][1] + aidx * 32
                f_cnt, f_ref, _, _, _, k_cnt, k_ref, _ = struct.unpack_from("<8I", raw, sd_off)
                if f_cnt > 0 and f_cnt == k_cnt and f_ref < idx_cnt and k_ref < idx_cnt:
                    frames = [round(f / 1000.0, 3) for f in struct.unpack_from(f"<{f_cnt}i", raw, entries[f_ref][1])]
                    vals = [[round(v, 3) for v in struct.unpack_from("<2f", raw, entries[k_ref][1] + fi * 8)] for fi in range(min(k_cnt, 16))]
                    if aid not in sd2v_map or len(frames) > len(sd2v_map[aid]["frames"]):
                        sd2v_map[aid] = {"frames": frames[:16], "vals": vals}
            elif atype == 5 and has_sdr3 and aidx < sdr3_cnt:
                sd_off = entries[sdr3_ref][1] + aidx * 32
                f_cnt, f_ref, _, _, _, k_cnt, k_ref, _ = struct.unpack_from("<8I", raw, sd_off)
                if f_cnt > 0 and f_cnt == k_cnt and f_ref < idx_cnt and k_ref < idx_cnt:
                    frames = [round(f / 1000.0, 3) for f in struct.unpack_from(f"<{f_cnt}i", raw, entries[f_ref][1])]
                    raw_v = struct.unpack_from(f"<{k_cnt}f", raw, entries[k_ref][1])
                    vals = [round(v, 3) if math.isfinite(v) else 0.0 for v in raw_v[:16]]
                    if aid not in sdr3_map or len(frames) > len(sdr3_map[aid]["frames"]):
                        sdr3_map[aid] = {"frames": frames[:16], "vals": vals}

    return sd2v_map, sdr3_map


def _extract_md34_animations(
    raw: bytes,
    entries: list[tuple[str, int, int, int]],
    idx_off: int,
    bone_anim_map: dict[int, tuple[int, str, bool]],
    max_anims: int | None = None,
) -> list[dict]:
    """
    Extract SEQS/STG_/STC_/SD3V/SD4Q animation clips from an MD34 buffer (.m3 or .m3a).
    bone_anim_map: animId (u32) -> (bone_idx, path ['translation'|'rotation'|'scale'], is_root_bone)
    Returns list of dicts: {name, duration_sec, tracks: [(bone_idx, path, times_f32, values_flat, is_quat)]}
    """
    seqs_i = next((i for i, e in enumerate(entries) if e[0] == "SEQS"), None)
    stg_i = next((i for i, e in enumerate(entries) if e[0] == "STG_"), None)
    stc_i = next((i for i, e in enumerate(entries) if e[0] == "STC_"), None)
    if seqs_i is None or stg_i is None or stc_i is None:
        return []

    idx_cnt = len(entries)
    so, sc, sv = entries[seqs_i][1], entries[seqs_i][2], entries[seqs_i][3]
    seq_stride = 92 if sv == 2 else (_md34_span(entries, idx_off, seqs_i) // max(sc, 1))
    seqs: list[tuple[str, int, int]] = []
    for s in range(sc):
        base = so + s * seq_stride
        _, _, _, nref, _, start_ms, end_ms = struct.unpack_from("<7I", raw, base)
        seqs.append((_md34_char(raw, entries, nref) or f"Anim_{s}", start_ms, end_ms))

    sto, stc_n, _ = entries[stg_i][1], entries[stg_i][2], entries[stg_i][3]
    stg_stride = _md34_span(entries, idx_off, stg_i) // max(stc_n, 1)
    stgs: list[tuple[str, tuple[int, ...]]] = []
    for g in range(stc_n):
        base = sto + g * stg_stride
        _, nref, _, ic, iref, _ = struct.unpack_from("<6I", raw, base)
        gname = _md34_char(raw, entries, nref)
        if 0 < iref < idx_cnt and ic > 0 and entries[iref][0] in ("U32_", "I32_"):
            stc_indices = struct.unpack_from(f"<{ic}I", raw, entries[iref][1])
        else:
            stc_indices = ()
        stgs.append((gname, stc_indices))

    co, cc, cv = entries[stc_i][1], entries[stc_i][2], entries[stc_i][3]
    stc_stride = 204 if cv == 4 else (_md34_span(entries, idx_off, stc_i) // max(cc, 1))

    # Pre-index STC_ chunks
    stcs: list[dict] = []
    for c in range(cc):
        base = co + c * stc_stride
        aid_cnt, aid_ref, _ = struct.unpack_from("<III", raw, base + 20)
        aref_cnt, aref_ref, _ = struct.unpack_from("<III", raw, base + 32)
        if 0 < aid_ref < idx_cnt and 0 < aref_ref < idx_cnt and aid_cnt == aref_cnt and aid_cnt > 0:
            aids = struct.unpack_from(f"<{aid_cnt}I", raw, entries[aid_ref][1])
            arefs = [struct.unpack_from("<HH", raw, entries[aref_ref][1] + j * 4) for j in range(aref_cnt)]
        else:
            aids, arefs = (), []
        # SD3V at slot 2 (+72), SD4Q at slot 3 (+84)
        sd3v_cnt, sd3v_ref, _ = struct.unpack_from("<III", raw, base + 72)
        sd4q_cnt, sd4q_ref, _ = struct.unpack_from("<III", raw, base + 84)
        stcs.append(
            {
                "aids": aids,
                "arefs": arefs,
                "sd3v_ref": sd3v_ref if (0 < sd3v_ref < idx_cnt and entries[sd3v_ref][0] == "SD3V") else 0,
                "sd3v_cnt": sd3v_cnt,
                "sd4q_ref": sd4q_ref if (0 < sd4q_ref < idx_cnt and entries[sd4q_ref][0] == "SD4Q") else 0,
                "sd4q_cnt": sd4q_cnt,
            }
        )

    # Match SEQS to STG_ by index (falling back to name match)
    stg_by_name = {gname: stc_indices for gname, stc_indices in stgs}
    clips: list[dict] = []
    used_names: dict[str, int] = {}

    for si, (sname, start_ms, end_ms) in enumerate(seqs):
        if max_anims is not None and len(clips) >= max_anims:
            break
        stc_indices = stgs[si][1] if (si < len(stgs) and stgs[si][0] == sname) else stg_by_name.get(sname, ())
        if not stc_indices:
            continue

        # Collect best track per (bone_idx, path) across STC_ entries in this STG_
        channel_map: dict[tuple[int, str], tuple[list[float], list[float], bool]] = {}
        for ci in stc_indices:
            if ci >= len(stcs):
                continue
            stc = stcs[ci]
            for aid, (aidx, atype) in zip(stc["aids"], stc["arefs"]):
                match = bone_anim_map.get(aid)
                if match is None:
                    continue
                bone_k, path, is_root = match
                if path in ("translation", "scale") and atype == 2 and stc["sd3v_ref"] and aidx < stc["sd3v_cnt"]:
                    sd_off = entries[stc["sd3v_ref"]][1] + aidx * 32
                    f_cnt, f_ref, _, _, _, k_cnt, k_ref, _ = struct.unpack_from("<8I", raw, sd_off)
                    if f_cnt == 0 or f_cnt != k_cnt or f_ref >= idx_cnt or k_ref >= idx_cnt:
                        continue
                    frames = struct.unpack_from(f"<{f_cnt}i", raw, entries[f_ref][1])
                    k_off = entries[k_ref][1]
                    times: list[float] = []
                    vals: list[float] = []
                    last_t = -1.0
                    for fi in range(f_cnt):
                        t = max(0.0, float(frames[fi] - start_ms) / 1000.0)
                        if t <= last_t:
                            continue
                        vx, vy, vz = struct.unpack_from("<3f", raw, k_off + fi * 12)
                        if not (math.isfinite(vx) and math.isfinite(vy) and math.isfinite(vz)):
                            continue
                        if is_root and path == "translation":
                            vx, vy, vz = vx, vz, -vy
                        times.append(t)
                        vals.extend((vx, vy, vz))
                        last_t = t
                    if times:
                        ch_key = (bone_k, path)
                        if ch_key not in channel_map or len(times) > len(channel_map[ch_key][0]):
                            channel_map[ch_key] = (times, vals, False)

                elif path == "rotation" and atype == 3 and stc["sd4q_ref"] and aidx < stc["sd4q_cnt"]:
                    sd_off = entries[stc["sd4q_ref"]][1] + aidx * 32
                    f_cnt, f_ref, _, _, _, k_cnt, k_ref, _ = struct.unpack_from("<8I", raw, sd_off)
                    if f_cnt == 0 or f_cnt != k_cnt or f_ref >= idx_cnt or k_ref >= idx_cnt:
                        continue
                    frames = struct.unpack_from(f"<{f_cnt}i", raw, entries[f_ref][1])
                    k_off = entries[k_ref][1]
                    times = []
                    vals = []
                    last_t = -1.0
                    prev_q: list[float] | None = None
                    for fi in range(f_cnt):
                        t = max(0.0, float(frames[fi] - start_ms) / 1000.0)
                        if t <= last_t:
                            continue
                        qx, qy, qz, qw = struct.unpack_from("<4f", raw, k_off + fi * 16)
                        if is_root:
                            qn = _quat_normalize(_quat_mul(Q_ZUP_TO_YUP, (qx, qy, qz, qw)))
                        else:
                            qn = _quat_normalize((qx, qy, qz, qw))
                        if prev_q is not None:
                            dot = prev_q[0] * qn[0] + prev_q[1] * qn[1] + prev_q[2] * qn[2] + prev_q[3] * qn[3]
                            if dot < 0.0:
                                qn = [-qn[0], -qn[1], -qn[2], -qn[3]]
                        prev_q = qn
                        times.append(t)
                        vals.extend(qn)
                        last_t = t
                    if times:
                        ch_key = (bone_k, path)
                        if ch_key not in channel_map or len(times) > len(channel_map[ch_key][0]):
                            channel_map[ch_key] = (times, vals, True)

        if not channel_map:
            continue

        # Ensure unique clip name
        base_name = sname.strip() or f"Anim_{si}"
        if base_name in used_names:
            used_names[base_name] += 1
            clip_name = f"{base_name}_{used_names[base_name]}"
        else:
            used_names[base_name] = 0
            clip_name = base_name

        dur = max(0.0, float(end_ms - start_ms) / 1000.0)
        tracks = [
            (bk, path, tv[0], tv[1], tv[2])
            for (bk, path), tv in sorted(channel_map.items())
        ]
        clips.append({"name": clip_name, "duration": dur, "tracks": tracks})

    return clips


# =============================================================================
# Pure-Python M3/M3A (MD34) -> glTF 2.0 Binary (.glb) Converter
# =============================================================================
def convert_m3_to_glb(
    m3_path: Path,
    glb_path: Path,
    *,
    m3a_paths: list[Path] | None = None,
    embed_textures: bool = True,
    embed_skin: bool = True,
    embed_anims: bool = True,
    max_anims: int | None = None,
    resolver: TextureResolver | None = None,
) -> dict:
    b = m3_path.read_bytes()
    entries, idx_off = _parse_md34(b, str(m3_path))
    idx_cnt = len(entries)

    def get_char_str(ref_idx: int) -> str:
        return _md34_char(b, entries, ref_idx)

    def chunk_span(entry_idx: int) -> int:
        return _md34_span(entries, idx_off, entry_idx)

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
                fallback_bone = bone_lookup[first_bl] if first_bl < len(bone_lookup) else 0
                j_out[0] = fallback_bone if fallback_bone < bone_cnt else 0
                w_out[0] = 1.0
            joints_buf.extend(struct.pack("<4H", *j_out))
            weights_buf.extend(struct.pack("<4f", *w_out))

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

    sd2v_tracks, sdr3_tracks = extract_md34_vfx_tracks(b, entries, idx_off)

    def read_layr_info(mat_base: int, field_off: int) -> dict:
        if mat_base + field_off + 12 > len(b):
            return {"tex": "", "uv_anim": None, "bright_anim": None}
        c, ref, _ = struct.unpack_from("<III", b, mat_base + field_off)
        if c >= 1 and 0 < ref < idx_cnt and entries[ref][0] == "LAYR":
            lo = entries[ref][1]
            lc, lref, _ = struct.unpack_from("<III", b, lo + 4)
            tex = get_char_str(lref) if lc > 1 else ""
            # Verified LAYR v26 offsets: +52 = SDR3 brightness/opacity animId, +192 = SD2V UV offset animId
            bright_anim = None
            uv_anim = None
            if lo + 56 <= len(b):
                b_aid = struct.unpack_from("<I", b, lo + 52)[0]
                if b_aid in sdr3_tracks:
                    bright_anim = sdr3_tracks[b_aid]
            if lo + 196 <= len(b):
                u_aid = struct.unpack_from("<I", b, lo + 192)[0]
                if u_aid in sd2v_tracks:
                    uv_anim = sd2v_tracks[u_aid]
            return {"tex": tex, "uv_anim": uv_anim, "bright_anim": bright_anim}
        return {"tex": "", "uv_anim": None, "bright_anim": None}

    blend_labels = {0: "Opaque", 1: "AlphaBlend", 2: "Add", 3: "AlphaAdd", 4: "Mod", 5: "Mod2x"}
    mat_defs: list[dict] = []
    if mat_idx is not None:
        _, m_off, m_cnt, m_ver = entries[mat_idx]
        m_stride = 340 if m_ver == 19 else (chunk_span(mat_idx) // max(m_cnt, 1))
        for m in range(m_cnt):
            base = m_off + m * m_stride
            name_ref = struct.unpack_from("<I", b, base + 4)[0] if base + 8 <= len(b) else 0
            mat_name = get_char_str(name_ref) or f"{m3_path.stem}_mat_{m}"
            m_flags, m_blend = struct.unpack_from("<II", b, base + 16) if base + 24 <= len(b) else (0, 0)
            l_diff = read_layr_info(base, 52)
            l_emis = read_layr_info(base, 100)
            l_a1 = read_layr_info(base, 148)
            l_a2 = read_layr_info(base, 160)
            l_norm = read_layr_info(base, 172)
            mat_defs.append(
                {
                    "name": mat_name,
                    "flags": m_flags,
                    "blend": m_blend,
                    "blend_name": blend_labels.get(m_blend, f"Mode_{m_blend}"),
                    "diff": l_diff["tex"],
                    "emis": l_emis["tex"],
                    "alpha1": l_a1["tex"],
                    "alpha2": l_a2["tex"],
                    "norm": l_norm["tex"],
                    "uv_anim": l_emis["uv_anim"] or l_diff["uv_anim"] or l_a1["uv_anim"],
                    "bright_anim": l_emis["bright_anim"] or l_diff["bright_anim"],
                    "alpha_anim": l_a1["bright_anim"] or l_a2["bright_anim"],
                }
            )

    # Binary buffer builder
    bin_chunks: list[bytes] = []
    bin_offset = 0
    buffer_views: list[dict] = []
    accessors: list[dict] = []

    def add_buffer_view(raw_data: bytes | bytearray, target: int | None = None) -> int:
        nonlocal bin_offset
        raw_bytes = bytes(raw_data)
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
        raw_data: bytes | bytearray,
        component_type: int,
        count: int,
        acc_type: str,
        target: int | None = None,
        min_v: list[float] | None = None,
        max_v: list[float] | None = None,
    ) -> int:
        bv_idx = add_buffer_view(raw_data, target=target)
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

    def embed_vfx_composed(color_rel: str, alpha_rel: str, blend_raw: int) -> int | None:
        if not embed_textures or resolver is None:
            return None
        c_path = resolver.resolve(color_rel, m3_path) if color_rel else None
        a_path = resolver.resolve(alpha_rel, m3_path) if alpha_rel else None
        if c_path is None and a_path is None:
            return None
        key = (c_path or a_path, False, False) if (a_path is None and blend_raw not in (2, 3)) else (c_path, a_path, blend_raw)
        if key in img_cache:
            return img_cache[key]
        try:
            png_bytes, meta = compose_vfx_rgba_png(c_path, a_path, blend_mode=blend_raw, max_dim=512)
        except Exception:
            return None
        bv_idx = add_buffer_view(png_bytes)
        img_idx = len(images)
        images.append({"bufferView": bv_idx, "mimeType": "image/png", "name": (c_path or a_path).stem})
        tex_idx = len(textures)
        textures.append({"sampler": 0, "source": img_idx})
        img_cache[key] = tex_idx
        embedded_tex_names.append(f"{meta['src']} ({meta['width']}x{meta['height']} VFX-{blend_labels.get(blend_raw, blend_raw)})")
        return tex_idx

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
            mat_def = mat_defs[0]

        pbr: dict = {"metallicFactor": 0.08, "roughnessFactor": 0.72}
        mat_obj: dict = {
            "name": mat_def["name"] if mat_def else f"{m3_path.stem}_mat",
            "pbrMetallicRoughness": pbr,
        }
        if mat_def:
            blend_raw = int(mat_def.get("blend", 0))
            blend_name = mat_def.get("blend_name", "Opaque")
            alpha_rel = mat_def.get("alpha1", "") or mat_def.get("alpha2", "")
            is_vfx_translucent = blend_raw != 0 or bool(alpha_rel)

            if is_vfx_translucent:
                primary_rel = mat_def["diff"] or mat_def["emis"]
                vfx_tex_idx = embed_vfx_composed(primary_rel, alpha_rel, blend_raw)
                emis_tex_idx = embed_vfx_composed(mat_def["emis"], alpha_rel, blend_raw) if mat_def["emis"] else vfx_tex_idx
                if vfx_tex_idx is not None:
                    pbr["baseColorTexture"] = {"index": vfx_tex_idx}
                pbr["baseColorFactor"] = [1.0, 1.0, 1.0, 1.0]
                if emis_tex_idx is not None:
                    mat_obj["emissiveTexture"] = {"index": emis_tex_idx}
                    mat_obj["emissiveFactor"] = [1.0, 1.0, 1.0]
                mat_obj["alphaMode"] = "BLEND"
                mat_obj["doubleSided"] = True
                emissive_only = bool(mat_def["emis"]) and not bool(mat_def["diff"])
                extras_d: dict = {
                    "hos_blend": blend_name,
                    "hos_blend_raw": blend_raw,
                    "hos_mat_flags": hex(int(mat_def.get("flags", 0))),
                    "hos_emissive_only": emissive_only,
                }
                if mat_def.get("uv_anim"):
                    extras_d["hos_uv_anim"] = mat_def["uv_anim"]
                if mat_def.get("bright_anim"):
                    extras_d["hos_bright_anim"] = mat_def["bright_anim"]
                if mat_def.get("alpha_anim"):
                    extras_d["hos_alpha_anim"] = mat_def["alpha_anim"]
                mat_obj["extras"] = extras_d
            else:
                diff_tex_idx = embed_texture(mat_def["diff"], opaque_alpha=True)
                emis_tex_idx = embed_texture(mat_def["emis"], opaque_alpha=True)
                norm_tex_idx = embed_texture(mat_def["norm"], is_normal=True)
                if diff_tex_idx is not None:
                    pbr["baseColorTexture"] = {"index": diff_tex_idx}
                    pbr["baseColorFactor"] = [1.0, 1.0, 1.0, 1.0]
                elif emis_tex_idx is not None:
                    pbr["baseColorTexture"] = {"index": emis_tex_idx}
                    pbr["baseColorFactor"] = [1.0, 1.0, 1.0, 1.0]
                else:
                    pbr["baseColorFactor"] = [0.85, 0.85, 0.88, 1.0]
                if emis_tex_idx is not None:
                    mat_obj["emissiveTexture"] = {"index": emis_tex_idx}
                    mat_obj["emissiveFactor"] = [0.85, 0.85, 0.85]
                if norm_tex_idx is not None:
                    mat_obj["normalTexture"] = {"index": norm_tex_idx}
                mat_obj["extras"] = {"hos_blend": "Opaque", "hos_blend_raw": 0}
        else:
            pbr["baseColorFactor"] = [0.85, 0.85, 0.88, 1.0]

        g_idx = len(gltf_materials)
        gltf_materials.append(mat_obj)
        matm_to_gltf[key] = g_idx
        return g_idx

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

    # Scene graph, skeleton, and optional M3/M3A animations
    nodes: list[dict] = []
    skins: list[dict] = []
    gltf_animations: list[dict] = []
    anim_names: list[str] = []
    bone_anim_map: dict[int, tuple[int, str, bool]] = {}
    bone_by_name: dict[str, tuple[int, bool]] = {}

    if has_skin:
        root_children: list[int] = [1]
        nodes.append({"name": m3_path.stem, "children": root_children})
        nodes.append({"name": f"{m3_path.stem}_mesh", "mesh": 0, "skin": 0})

        bone_off = entries[bone_idx][1]
        bone_stride = 160 if entries[bone_idx][3] == 1 else (chunk_span(bone_idx) // max(bone_cnt, 1))
        bone_children: list[list[int]] = [[] for _ in range(bone_cnt)]

        for k in range(bone_cnt):
            base = bone_off + k * bone_stride
            name_ref = struct.unpack_from("<I", b, base + 8)[0]
            bname = get_char_str(name_ref) or f"Bone_{k}"
            parent = struct.unpack_from("<h", b, base + 20)[0]
            loc_aid = struct.unpack_from("<I", b, base + 28)[0]
            pos = struct.unpack_from("<3f", b, base + 32)
            rot_aid = struct.unpack_from("<I", b, base + 64)[0]
            rot = struct.unpack_from("<4f", b, base + 68)
            scl_aid = struct.unpack_from("<I", b, base + 108)[0]
            scl = struct.unpack_from("<3f", b, base + 112)

            is_root = parent < 0 or parent >= bone_cnt
            bone_by_name[bname.lower()] = (k, is_root)
            if loc_aid:
                bone_anim_map[loc_aid] = (k, "translation", is_root)
            if rot_aid:
                bone_anim_map[rot_aid] = (k, "rotation", is_root)
            if scl_aid:
                bone_anim_map[scl_aid] = (k, "scale", is_root)

            if is_root:
                t = _sanitize_vec3((pos[0], pos[2], -pos[1]), 0.0)
                q = _quat_normalize(_quat_mul(Q_ZUP_TO_YUP, rot))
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

        iref_off = entries[iref_idx][1]
        ibm_buf = bytearray()
        for k in range(bone_cnt):
            m = struct.unpack_from("<16f", b, iref_off + k * 64)
            c0, c1, c2, c3 = m[0:4], m[4:8], m[8:12], m[12:16]
            ibm_buf.extend(
                struct.pack(
                    "<16f",
                    c0[0], c0[1], c0[2], c0[3],
                    c2[0], c2[1], c2[2], c2[3],
                    -c1[0], -c1[1], -c1[2], -c1[3],
                    c3[0], c3[1], c3[2], c3[3],
                )
            )

        acc_ibm = add_accessor(ibm_buf, 5126, bone_cnt, "MAT4")
        skins.append(
            {
                "name": f"{m3_path.stem}_skin",
                "joints": list(range(2, 2 + bone_cnt)),
                "inverseBindMatrices": acc_ibm,
            }
        )

        # Extract embedded animations from .m3 + external .m3a sources
        if embed_anims and bone_anim_map:
            raw_clips = _extract_md34_animations(b, entries, idx_off, bone_anim_map, max_anims=max_anims)
            for m3a_p in (m3a_paths or []):
                if not m3a_p.exists():
                    continue
                rem = None if max_anims is None else max(0, max_anims - len(raw_clips))
                if rem == 0:
                    break
                ba = m3a_p.read_bytes()
                ea, a_idx_off = _parse_md34(ba, str(m3a_p))
                # Merge direct animId matches with cross-skin .m3a BONE-name retargeting
                merged_map = dict(bone_anim_map)
                a_bone_i = next((i for i, e in enumerate(ea) if e[0] == "BONE"), None)
                if a_bone_i is not None:
                    abo, abc, abv = ea[a_bone_i][1], ea[a_bone_i][2], ea[a_bone_i][3]
                    ab_stride = 160 if abv == 1 else (_md34_span(ea, a_idx_off, a_bone_i) // max(abc, 1))
                    for ak in range(abc):
                        abase = abo + ak * ab_stride
                        anm = _md34_char(ba, ea, struct.unpack_from("<I", ba, abase + 8)[0]).lower()
                        if anm in bone_by_name:
                            tk, t_root = bone_by_name[anm]
                            for off_aid, prop in ((28, "translation"), (64, "rotation"), (108, "scale")):
                                a_aid = struct.unpack_from("<I", ba, abase + off_aid)[0]
                                if a_aid and a_aid not in merged_map:
                                    merged_map[a_aid] = (tk, prop, t_root)
                raw_clips.extend(_extract_md34_animations(ba, ea, a_idx_off, merged_map, max_anims=rem))

            # Share identical timestamp accessors across tracks to keep GLB compact
            time_acc_cache: dict[bytes, int] = {}
            for clip in raw_clips:
                channels: list[dict] = []
                samplers: list[dict] = []
                for bk, path, times, vals, is_quat in clip["tracks"]:
                    t_bytes = struct.pack(f"<{len(times)}f", *times)
                    if t_bytes not in time_acc_cache:
                        time_acc_cache[t_bytes] = add_accessor(
                            t_bytes,
                            5126,
                            len(times),
                            "SCALAR",
                            min_v=[times[0]],
                            max_v=[times[-1]],
                        )
                    t_acc = time_acc_cache[t_bytes]
                    v_bytes = struct.pack(f"<{len(vals)}f", *vals)
                    v_acc = add_accessor(
                        v_bytes,
                        5126,
                        len(times),
                        "VEC4" if is_quat else "VEC3",
                    )
                    samp_idx = len(samplers)
                    samplers.append({"input": t_acc, "interpolation": "LINEAR", "output": v_acc})
                    channels.append(
                        {
                            "sampler": samp_idx,
                            "target": {"node": 2 + bk, "path": path},
                        }
                    )
                if channels:
                    gltf_animations.append(
                        {
                            "name": clip["name"],
                            "channels": channels,
                            "samplers": samplers,
                        }
                    )
                    anim_names.append(clip["name"])
    else:
        nodes.append({"name": m3_path.stem, "mesh": 0})

    bin_blob = b"".join(bin_chunks)
    gltf: dict = {
        "asset": {"version": "2.0", "generator": "Forge-Games-HoS convert_m3_dds.py v3"},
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
    if gltf_animations:
        gltf["animations"] = gltf_animations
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
        "m3a": [p.name for p in (m3a_paths or []) if p.exists()],
        "out": str(glb_path),
        "vertices": total_verts,
        "triangles": total_indices // 3,
        "regions": len(regions),
        "primitives": len(primitives),
        "materials": len(gltf_materials),
        "textures_embedded": embedded_tex_names,
        "bones": bone_cnt,
        "skinned": has_skin,
        "animations": len(gltf_animations),
        "animation_sample": anim_names[:10],
        "vstride": vstride,
        "vflags": hex(vflags),
        "glb_bytes": len(glb),
    }


def run_sample_pack(
    out_dir: Path,
    *,
    embed_textures: bool = True,
    embed_skin: bool = True,
    embed_anims: bool = True,
) -> None:
    models_out = out_dir / "models"
    icons_out = out_dir / "icons"
    audio_out = out_dir / "audio"
    report: dict = {"models": [], "icons": [], "audio": [], "errors": []}
    resolver = TextureResolver()

    base_assets = EXTRACTED_ASSETS / "mods" / "heroes.stormmod" / "base.stormassets" / "assets"

    # Representative HoS 3D models + companion .m3a animation packs
    specs = [
        (
            base_assets / "units/heroes/storm_hero_guldan_base/storm_hero_guldan_base.m3",
            [base_assets / "units/heroes/storm_hero_guldan_requiredanims/storm_hero_guldan_requiredanims.m3a"],
        ),
        (
            base_assets / "units/heroes/storm_hero_arthas_base/storm_hero_arthas_base_v15.m3",
            [base_assets / "units/heroes/storm_hero_arthas_requiredanims/storm_hero_arthas_requiredanims_v15.m3a"],
        ),
        (
            base_assets / "units/minions/storm_luxcrypt_minionmega_base/storm_luxcrypt_minionmega_base.m3",
            [base_assets / "units/minions/storm_luxoria_minionmega_requiredanims/storm_luxoria_minionmega_requiredanims.m3a"],
        ),
        (
            base_assets / "buildings/arenadocks/storm_building_arenadocks_fortifiedtower/storm_building_arenadocks_fortifiedtower.m3",
            [],
        ),
        (
            base_assets / "effects/storm_effect_regenglobe/storm_effect_regenglobe.m3",
            [],
        ),
    ]

    for m3_p, m3a_list in specs:
        if not m3_p.exists():
            hit = next((c for c in EXTRACTED_ASSETS.rglob(m3_p.name) if c.stat().st_size > 4000), None)
            if hit is None:
                continue
            m3_p = hit
        try:
            res = convert_m3_to_glb(
                m3_p,
                models_out / f"{m3_p.stem}.glb",
                m3a_paths=[p for p in m3a_list if p.exists()],
                embed_textures=embed_textures,
                embed_skin=embed_skin,
                embed_anims=embed_anims,
                resolver=resolver,
            )
            report["models"].append(res)
            print(
                f"[M3->GLB] {res['src']:42s} verts={res['vertices']:6,} tris={res['triangles']:6,} "
                f"bones={res['bones']:3d} anims={res['animations']:2d} tex={len(res['textures_embedded'])} "
                f"-> {res['glb_bytes']:,} B"
            )
        except Exception as e:
            report["errors"].append(f"{m3_p.name}: {e}")
            print(f"[M3 ERR]  {m3_p.name}: {e}")

    # Convert representative UI ability/hero icons (.dds -> .png)
    tex_dir = base_assets / "textures"
    dds_hits: list[Path] = []
    if tex_dir.exists():
        for pat in ["*storm_ui_icon_guldan*.dds", "*storm_ui_icon_arthas*.dds", "*storm_ui_icon_valla*.dds"]:
            dds_hits.extend(sorted(tex_dir.glob(pat))[:4])
    for dp in dds_hits:
        try:
            res = convert_dds_to_png(dp, icons_out / f"{dp.stem}.png")
            report["icons"].append(res)
            print(f"[DDS->PNG] {res['src']:42s} {res['width']}x{res['height']} {res['format']:6s} -> {res['png_bytes']:,} B")
        except Exception as e:
            report["errors"].append(f"{dp.name}: {e}")
            print(f"[DDS ERR]  {dp.name}: {e}")

    # Stage representative HoS audio samples (.ogg + IMA-ADPCM .wav -> PCM16 .wav)
    snd_dir = base_assets / "sounds"
    if snd_dir.exists():
        audio_out.mkdir(parents=True, exist_ok=True)
        for ap in sorted(snd_dir.rglob("*.ogg"))[:3]:
            dst = audio_out / ap.name
            shutil.copy2(ap, dst)
            report["audio"].append({"src": ap.name, "out": str(dst), "codec": "OGG_VORBIS", "bytes": dst.stat().st_size})
            print(f"[AUDIO]   {ap.name:48s} OGG_VORBIS        -> {dst.stat().st_size:,} B")
        for ap in sorted(snd_dir.rglob("*.wav"))[:3]:
            dst = audio_out / ap.name
            try:
                ares = convert_wav_to_pcm16(ap, dst)
                report["audio"].append(ares)
                print(f"[AUDIO]   {ap.name:48s} {ares['codec']:17s} -> {ares['bytes']:,} B")
            except Exception as e:
                report["errors"].append(f"{ap.name}: {e}")
                print(f"[AUD ERR] {ap.name}: {e}")

    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "conversion_report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(
        f"Sample pack complete: {len(report['models'])} GLBs, {len(report['icons'])} PNGs, "
        f"{len(report['audio'])} audio files, {len(report['errors'])} errors -> {out_dir}"
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--m3", type=Path, default=None)
    ap.add_argument("--m3a", type=Path, action="append", default=[])
    ap.add_argument("--dds", type=Path, default=None)
    ap.add_argument("--wav", type=Path, default=None)
    ap.add_argument("--out", type=Path, default=None)
    ap.add_argument("--sample-pack", action="store_true")
    ap.add_argument("--no-textures", action="store_true")
    ap.add_argument("--no-skin", action="store_true")
    ap.add_argument("--no-anims", action="store_true")
    ap.add_argument("--max-anims", type=int, default=None)
    args = ap.parse_args()

    if args.sample_pack:
        run_sample_pack(
            args.out or DEFAULT_OUT_DIR,
            embed_textures=not args.no_textures,
            embed_skin=not args.no_skin,
            embed_anims=not args.no_anims,
        )
    elif args.m3 and args.out:
        print(
            json.dumps(
                convert_m3_to_glb(
                    args.m3,
                    args.out,
                    m3a_paths=args.m3a,
                    embed_textures=not args.no_textures,
                    embed_skin=not args.no_skin,
                    embed_anims=not args.no_anims,
                    max_anims=args.max_anims,
                ),
                indent=2,
            )
        )
    elif args.dds and args.out:
        print(json.dumps(convert_dds_to_png(args.dds, args.out), indent=2))
    elif args.wav and args.out:
        print(json.dumps(convert_wav_to_pcm16(args.wav, args.out), indent=2))
    else:
        ap.print_help()


if __name__ == "__main__":
    main()
