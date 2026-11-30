#!/usr/bin/env python3
"""Pure-Python UnityFS v7 (LZ4) + Unity 2019.4 SerializedFile + PNG encoder core.

Zero external dependencies (Python 3.13 stdlib only).
Used by FF5 Pixel Remaster data, logic, and asset extractors.
"""

from __future__ import annotations

import struct
import zlib
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple


DEFAULT_APK_PATH = r"d:\games\FINAL-FANTASY-V-PIXEL-REMASTER-APK-1.0.2.apk"


def lz4_decompress(data: bytes, expected_size: int = 0) -> bytes:
    """Fast pure-Python LZ4 raw block decompressor."""
    out = bytearray()
    mv = memoryview(data)
    i = 0
    n = len(data)
    extend = out.extend
    while i < n:
        token = data[i]
        i += 1
        lit = token >> 4
        if lit == 15:
            while True:
                b = data[i]
                i += 1
                lit += b
                if b != 255:
                    break
        if lit:
            extend(mv[i : i + lit])
            i += lit
        if i >= n:
            break
        offset = data[i] | (data[i + 1] << 8)
        i += 2
        ml = (token & 0x0F) + 4
        if (token & 0x0F) == 15:
            while True:
                b = data[i]
                i += 1
                ml += b
                if b != 255:
                    break
        cur = len(out)
        start = cur - offset
        if offset >= ml:
            extend(out[start : start + ml])
        elif offset == 1:
            extend(bytes([out[-1]]) * ml)
        else:
            # Overlapping copy
            chunk = out[start:cur]
            reps, rem = divmod(ml, len(chunk))
            if reps:
                extend(chunk * reps)
            if rem:
                extend(chunk[:rem])
    return bytes(out)


@dataclass
class BundleNode:
    name: str
    offset: int
    size: int
    flags: int


def decompress_unityfs(buf: bytes) -> Tuple[bytes, List[BundleNode]]:
    """Decompress a UnityFS v6/v7 bundle into its contiguous block stream + node table."""
    pos = 0

    def read_cstr() -> str:
        nonlocal pos
        end = buf.index(b"\x00", pos)
        s = buf[pos:end].decode("utf-8", "ignore")
        pos = end + 1
        return s

    sig = read_cstr()
    if sig != "UnityFS":
        raise ValueError(f"Unsupported bundle signature: {sig!r}")
    ver = struct.unpack_from(">I", buf, pos)[0]
    pos += 4
    _u_ver = read_cstr()
    _u_rev = read_cstr()
    _size, c_info_sz, u_info_sz, flags = struct.unpack_from(">QIII", buf, pos)
    pos += 20
    if ver >= 7:
        pos = (pos + 15) & ~15
    comp_type = flags & 0x3F
    info_at_end = bool(flags & 0x80)
    if info_at_end:
        c_info = buf[len(buf) - c_info_sz :]
    else:
        c_info = buf[pos : pos + c_info_sz]
        pos += c_info_sz

    if comp_type == 0:
        info_bytes = c_info
    elif comp_type in (2, 3):
        info_bytes = lz4_decompress(c_info, u_info_sz)
    else:
        raise ValueError(f"Unsupported UnityFS info compression: {comp_type}")

    p = 16  # skip uncompressedDataHash
    block_cnt = struct.unpack_from(">I", info_bytes, p)[0]
    p += 4
    blocks = []
    for _ in range(block_cnt):
        u_sz, c_sz, b_flags = struct.unpack_from(">IIH", info_bytes, p)
        p += 10
        blocks.append((u_sz, c_sz, b_flags))

    node_cnt = struct.unpack_from(">I", info_bytes, p)[0]
    p += 4
    nodes: List[BundleNode] = []
    for _ in range(node_cnt):
        off, sz, n_flags = struct.unpack_from(">QQI", info_bytes, p)
        p += 20
        end = info_bytes.index(b"\x00", p)
        nm = info_bytes[p:end].decode("utf-8", "ignore")
        p = end + 1
        nodes.append(BundleNode(nm, off, sz, n_flags))

    stream = bytearray()
    cur = pos
    for u_sz, c_sz, b_flags in blocks:
        chunk = buf[cur : cur + c_sz]
        cur += c_sz
        bc = b_flags & 0x3F
        if bc == 0:
            stream.extend(chunk)
        elif bc in (2, 3):
            stream.extend(lz4_decompress(chunk, u_sz))
        else:
            raise ValueError(f"Unsupported UnityFS block compression: {bc}")
    return bytes(stream), nodes


@dataclass
class UnityObject:
    path_id: int
    offset: int
    size: int
    class_id: int


@dataclass
class SerializedFile:
    version: int
    unity_version: str
    data: bytes
    objects: List[UnityObject]
    container: Dict[int, str]  # path_id -> original asset path


def parse_serialized_file(cab: bytes) -> SerializedFile:
    """Parse Unity 2019.4 (format 21) SerializedFile header, object table, and AssetBundle container."""
    _meta_size, _file_size, ver, data_off = struct.unpack_from(">IIII", cab, 0)
    endian = cab[16]
    pos = 20
    end = cab.index(b"\x00", pos)
    u_ver = cab[pos:end].decode("ascii", "ignore")
    pos = end + 1
    bo = "<" if endian == 0 else ">"
    _target_plat = struct.unpack_from(bo + "i", cab, pos)[0]
    pos += 4
    enable_tt = cab[pos]
    pos += 1
    type_cnt = struct.unpack_from(bo + "i", cab, pos)[0]
    pos += 4
    types: List[int] = []
    for _ in range(type_cnt):
        cid = struct.unpack_from(bo + "i", cab, pos)[0]
        pos += 4
        _is_stripped = cab[pos]
        pos += 1
        _script_idx = struct.unpack_from(bo + "h", cab, pos)[0]
        pos += 2
        if cid == 114:
            pos += 16
        pos += 16
        if enable_tt:
            nc, sbs = struct.unpack_from(bo + "ii", cab, pos)
            pos += 8
            node_sz = 32 if ver >= 19 else 24
            pos += nc * node_sz + sbs
            if ver >= 21:
                dep_cnt = struct.unpack_from(bo + "i", cab, pos)[0]
                pos += 4 + dep_cnt * 4
        types.append(cid)

    obj_cnt = struct.unpack_from(bo + "i", cab, pos)[0]
    pos += 4
    objs: List[UnityObject] = []
    for _ in range(obj_cnt):
        pos = (pos + 3) & ~3
        pid = struct.unpack_from(bo + "q", cab, pos)[0]
        pos += 8
        b_start, b_size, t_idx = struct.unpack_from(bo + "III", cab, pos)
        pos += 12
        objs.append(UnityObject(pid, data_off + b_start, b_size, types[t_idx]))

    container: Dict[int, str] = {}
    for o in objs:
        if o.class_id == 142:  # AssetBundle
            try:
                container.update(_parse_assetbundle_container(cab, o.offset, o.size))
            except Exception:
                pass
            break

    return SerializedFile(ver, u_ver, cab, objs, container)


def _read_aligned_string(buf: bytes, pos: int) -> Tuple[str, int]:
    slen = struct.unpack_from("<I", buf, pos)[0]
    pos += 4
    s = buf[pos : pos + slen].decode("utf-8", "ignore")
    pos = (pos + slen + 3) & ~3
    return s, pos


def _parse_assetbundle_container(cab: bytes, off: int, size: int) -> Dict[int, str]:
    pos = off
    _name, pos = _read_aligned_string(cab, pos)
    preload_cnt = struct.unpack_from("<I", cab, pos)[0]
    pos += 4 + preload_cnt * 12  # int32 fileID + int64 pathID
    cont_cnt = struct.unpack_from("<I", cab, pos)[0]
    pos += 4
    mapping: Dict[int, str] = {}
    for _ in range(cont_cnt):
        key, pos = _read_aligned_string(cab, pos)
        _preload_idx, _preload_sz, _file_id, path_id = struct.unpack_from("<iiiq", cab, pos)
        pos += 20
        if path_id != 0 and path_id not in mapping:
            mapping[path_id] = key
    return mapping


def parse_text_asset(cab: bytes, obj: UnityObject) -> Tuple[str, bytes]:
    """Return (name, raw_bytes) from a Unity TextAsset (classID 49)."""
    name, pos = _read_aligned_string(cab, obj.offset)
    dlen = struct.unpack_from("<I", cab, pos)[0]
    return name, cab[pos + 4 : pos + 4 + dlen]


@dataclass
class Texture2DInfo:
    name: str
    width: int
    height: int
    complete_image_size: int
    texture_format: int
    mip_count: int
    image_data: bytes
    stream_offset: int
    stream_size: int
    stream_path: str


def parse_texture2d(cab: bytes, obj: UnityObject) -> Texture2DInfo:
    """Parse Unity 2019.4 Texture2D (classID 28) fields and StreamingInfo."""
    name, p = _read_aligned_string(cab, obj.offset)
    # m_ForcedFallbackFormat(i32), m_DownscaleFallback(bool) + align4
    p += 5
    p = (p + 3) & ~3
    w, h, comp_sz, tfmt, mips = struct.unpack_from("<iiiii", cab, p)
    p += 20
    # m_IsReadable(1), m_StreamingMipmaps(1) + align4, m_StreamingMipmapsPriority(4)
    p += 2
    p = (p + 3) & ~3
    p += 4
    # m_ImageCount(4), m_TextureDimension(4)
    p += 8
    # GLTextureSettings: m_FilterMode(4), m_Aniso(4), m_MipBias(4), m_WrapU(4), m_WrapV(4), m_WrapW(4) = 24
    p += 24
    # m_LightmapFormat(4), m_ColorSpace(4)
    p += 8
    # image data vector<UInt8>: int32 size + bytes + align4
    img_sz = struct.unpack_from("<I", cab, p)[0]
    p += 4
    img_bytes = cab[p : p + img_sz]
    p = (p + img_sz + 3) & ~3
    # StreamingInfo (Unity 2019.4): uint32 offset, uint32 size, string path
    s_off, s_sz = 0, 0
    s_path = ""
    if p + 8 <= obj.offset + obj.size:
        s_off, s_sz = struct.unpack_from("<II", cab, p)
        p += 8
        if p + 4 <= obj.offset + obj.size:
            s_path, p = _read_aligned_string(cab, p)
    return Texture2DInfo(name, w, h, comp_sz, tfmt, mips, img_bytes, s_off, s_sz, s_path)


def encode_png(width: int, height: int, pixels: bytes, color_type: int, flip_y: bool = True) -> bytes:
    """Pure-Python PNG encoder. color_type: 6=RGBA8, 2=RGB8, 0=Gray8."""
    bpp = {6: 4, 2: 3, 0: 1}[color_type]
    stride = width * bpp
    if len(pixels) < stride * height:
        raise ValueError(f"Pixel buffer too small: {len(pixels)} < {stride * height}")
    raw = bytearray((stride + 1) * height)
    rows = range(height - 1, -1, -1) if flip_y else range(height)
    dst = 0
    for y in rows:
        raw[dst] = 0  # filter None
        dst += 1
        src = y * stride
        raw[dst : dst + stride] = pixels[src : src + stride]
        dst += stride

    def chunk(ctype: bytes, payload: bytes) -> bytes:
        crc = zlib.crc32(ctype)
        crc = zlib.crc32(payload, crc) & 0xFFFFFFFF
        return struct.pack(">I", len(payload)) + ctype + payload + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, color_type, 0, 0, 0)
    idat = zlib.compress(bytes(raw), level=6)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


_ETC1_MOD = (
    (2, 8, -2, -8),
    (5, 17, -5, -17),
    (9, 29, -9, -29),
    (13, 42, -13, -42),
    (18, 60, -18, -60),
    (24, 80, -24, -80),
    (33, 106, -33, -106),
    (47, 183, -47, -183),
)


def _decode_etc1_rgb4(w: int, h: int, data: bytes) -> bytes:
    """Pure-Python Khronos ETC1 (Unity TextureFormat 34 ETC_RGB4) -> RGB24 bytes."""
    bw = (w + 3) // 4
    bh = (h + 3) // 4
    out = bytearray(w * h * 3)
    off = 0
    for by in range(bh):
        for bx in range(bw):
            if off + 8 > len(data):
                break
            hi, lo = struct.unpack_from(">II", data, off)
            off += 8
            diff = (hi >> 1) & 1
            flip = hi & 1
            t0 = _ETC1_MOD[(hi >> 5) & 7]
            t1 = _ETC1_MOD[(hi >> 2) & 7]
            if diff:
                r0 = (hi >> 27) & 31
                g0 = (hi >> 19) & 31
                b0 = (hi >> 11) & 31
                dr = ((hi >> 24) & 7) - (((hi >> 24) & 4) << 1)
                dg = ((hi >> 16) & 7) - (((hi >> 16) & 4) << 1)
                db = ((hi >> 8) & 7) - (((hi >> 8) & 4) << 1)
                r1 = max(0, min(31, r0 + dr))
                g1 = max(0, min(31, g0 + dg))
                b1 = max(0, min(31, b0 + db))
                c0 = ((r0 << 3) | (r0 >> 2), (g0 << 3) | (g0 >> 2), (b0 << 3) | (b0 >> 2))
                c1 = ((r1 << 3) | (r1 >> 2), (g1 << 3) | (g1 >> 2), (b1 << 3) | (b1 >> 2))
            else:
                r0, r1 = (hi >> 28) & 15, (hi >> 24) & 15
                g0, g1 = (hi >> 20) & 15, (hi >> 16) & 15
                b0, b1 = (hi >> 12) & 15, (hi >> 8) & 15
                c0 = ((r0 << 4) | r0, (g0 << 4) | g0, (b0 << 4) | b0)
                c1 = ((r1 << 4) | r1, (g1 << 4) | g1, (b1 << 4) | b1)
            for py in range(4):
                y = by * 4 + py
                if y >= h:
                    continue
                for px in range(4):
                    x = bx * 4 + px
                    if x >= w:
                        continue
                    idx = px * 4 + py
                    lsb = (lo >> idx) & 1
                    msb = (lo >> (idx + 16)) & 1
                    sel = (msb << 1) | lsb
                    sub = (py >= 2) if flip else (px >= 2)
                    br, bg, bb = c1 if sub else c0
                    mod = (t1 if sub else t0)[sel]
                    o = (y * w + x) * 3
                    out[o] = 0 if br + mod < 0 else 255 if br + mod > 255 else br + mod
                    out[o + 1] = 0 if bg + mod < 0 else 255 if bg + mod > 255 else bg + mod
                    out[o + 2] = 0 if bb + mod < 0 else 255 if bb + mod > 255 else bb + mod
    return bytes(out)


def texture_to_png(tex: Texture2DInfo, raw_bytes: bytes) -> Optional[bytes]:
    """Convert Unity Texture2D pixel bytes into PNG bytes (RGBA32/RGB24/ARGB32/BGRA32/Alpha8/ETC_RGB4)."""
    fmt = tex.texture_format
    w, h = tex.width, tex.height
    if w <= 0 or h <= 0:
        return None
    if fmt == 4:  # RGBA32
        return encode_png(w, h, raw_bytes, color_type=6, flip_y=True)
    if fmt == 3:  # RGB24
        return encode_png(w, h, raw_bytes, color_type=2, flip_y=True)
    if fmt == 34:  # ETC_RGB4 (Khronos ETC1)
        rgb = _decode_etc1_rgb4(w, h, raw_bytes)
        return encode_png(w, h, rgb, color_type=2, flip_y=True)
    if fmt == 1:  # Alpha8 -> grayscale
        return encode_png(w, h, raw_bytes, color_type=0, flip_y=True)
    if fmt == 5:  # ARGB32 -> RGBA32
        n = w * h * 4
        rgba = bytearray(n)
        rgba[0::4] = raw_bytes[1:n:4]
        rgba[1::4] = raw_bytes[2:n:4]
        rgba[2::4] = raw_bytes[3:n:4]
        rgba[3::4] = raw_bytes[0:n:4]
        return encode_png(w, h, bytes(rgba), color_type=6, flip_y=True)
    if fmt == 14:  # BGRA32 -> RGBA32
        n = w * h * 4
        rgba = bytearray(n)
        rgba[0::4] = raw_bytes[2:n:4]
        rgba[1::4] = raw_bytes[1:n:4]
        rgba[2::4] = raw_bytes[0:n:4]
        rgba[3::4] = raw_bytes[3:n:4]
        return encode_png(w, h, bytes(rgba), color_type=6, flip_y=True)
    return None
