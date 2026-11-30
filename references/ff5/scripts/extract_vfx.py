#!/usr/bin/env python3
"""Pure-Python Unity 2019.4 Battle VFX Choreography Extractor for FF5 Pixel Remaster.

Zero external dependencies (Python 3.13 stdlib only).
Parses all 339 unique battle_effect_asset.csv UnityFS bundles (351 rows) via full
Unity 2019.4 TypeTree binary deserialization, resolving:
  - EffectPrefab hierarchy (deduplicated from EffectPrefab.prefab root)
  - Shuriken ParticleSystem + ParticleSystemRenderer + LastEffectMaster Material
    (textures, _Src/_Dst blend modes, shader keywords, gradient colors, UV flipbooks/sprites)
  - SpriteRenderer summon & prop layers (e.g. Bahamut MN_FF5_155_C00, Ifrit MN_FF5_046_C00,
    Odin MN_FF5_149_C00, Leviathan MN_FF5_159_C00, Phoenix, Carbuncle, Syldra, etc.)
  - AnimationClip durations & binding summaries
  - Square Enix EffectProperty screen/camera/background controllers (NegaPosi invert,
    ShakerType camera shake, background darkness, fade curves, tint gradients, SE/BG switches)
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import struct
import sys
import time
import zipfile
import zlib
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
import unityfs_core as ufs

DEFAULT_CSV_PATH = Path(
    r"D:\Github\GoDotProjects-worktrees\Forge-Games-FF5\artifacts\ff5\data\master\battle_effect_asset.csv"
)
DEFAULT_OUT_DIR = Path(
    r"D:\Github\GoDotProjects-worktrees\Forge-Games-FF5\artifacts\ff5\vfx"
)

# Exact Unity 2019.4 CommonString table (byte-offset indexed)
_COMMON_STRING_LIST = [
    "AABB", "AnimationClip", "AnimationCurve", "AnimationState", "Array",
    "Base", "BitField", "bitset", "bool", "char", "ColorRGBA", "Component",
    "data", "deque", "double", "dynamic_array", "FastPropertyName", "first",
    "float", "Font", "GameObject", "Generic Mono", "GradientNEW", "GUID",
    "GUIStyle", "int", "list", "long long", "map", "Matrix4x4f", "MdFour",
    "MonoBehaviour", "MonoScript", "m_ByteSize", "m_Curve",
    "m_EditorClassIdentifier", "m_EditorHideFlags", "m_Enabled",
    "m_ExtensionPtr", "m_GameObject", "m_Index", "m_IsArray", "m_IsStatic",
    "m_MetaFlag", "m_Name", "m_ObjectHideFlags", "m_PrefabInternal",
    "m_PrefabParentObject", "m_Script", "m_StaticEditorFlags", "m_Type",
    "m_Version", "Object", "pair", "PPtr<Component>", "PPtr<GameObject>",
    "PPtr<Material>", "PPtr<MonoBehaviour>", "PPtr<MonoScript>",
    "PPtr<Object>", "PPtr<Prefab>", "PPtr<Sprite>", "PPtr<TextAsset>",
    "PPtr<Texture>", "PPtr<Texture2D>", "PPtr<Transform>", "Prefab",
    "Quaternionf", "Rectf", "RectInt", "RectOffset", "second", "set",
    "short", "size", "SInt16", "SInt32", "SInt64", "SInt8", "staticvector",
    "string", "TextAsset", "TextMesh", "Texture", "Texture2D", "Transform",
    "TypelessData", "UInt16", "UInt32", "UInt64", "UInt8", "unsigned int",
    "unsigned long long", "unsigned short", "vector", "Vector2f", "Vector3f",
    "Vector4f", "m_ScriptingClassIdentifier", "Gradient", "Type*",
    "int2_storage", "int3_storage", "BoundsInt",
    "m_CorrespondingSourceObject", "m_PrefabInstance", "m_PrefabAsset",
    "FileSize", "Hash128",
]

COMMON_STRINGS: Dict[int, str] = {}
_off = 0
for _s in _COMMON_STRING_LIST:
    COMMON_STRINGS[_off] = _s
    _off += len(_s) + 1


class TTNode:
    __slots__ = ("level", "type", "name", "byte_size", "meta_flag", "children")

    def __init__(self, level: int, typ: str, name: str, byte_size: int, meta_flag: int) -> None:
        self.level = level
        self.type = typ
        self.name = name
        self.byte_size = byte_size
        self.meta_flag = meta_flag
        self.children: List[TTNode] = []


def _read_tt_str(sbuf: bytes, off: int) -> str:
    if off & 0x80000000:
        idx = off & 0x7FFFFFFF
        return COMMON_STRINGS.get(idx, f"common_{idx}")
    end = sbuf.index(b"\x00", off)
    return sbuf[off:end].decode("utf-8", "ignore")


def _build_tt_tree(flat_nodes: List[Tuple[int, str, str, int, int]]) -> Optional[TTNode]:
    if not flat_nodes:
        return None
    root = TTNode(*flat_nodes[0])
    stack = [root]
    for row in flat_nodes[1:]:
        nd = TTNode(*row)
        while len(stack) > nd.level:
            stack.pop()
        stack[-1].children.append(nd)
        stack.append(nd)
    return root


def _read_tt_value(buf: bytes, pos: int, node: TTNode) -> Tuple[Any, int]:
    t = node.type
    align = bool(node.meta_flag & 0x4000)
    if t == "bool":
        v = buf[pos] != 0
        pos += 1
    elif t in ("SInt8", "char"):
        v = struct.unpack_from("<b", buf, pos)[0]
        pos += 1
    elif t == "UInt8":
        v = buf[pos]
        pos += 1
    elif t in ("SInt16", "short"):
        v = struct.unpack_from("<h", buf, pos)[0]
        pos += 2
    elif t in ("UInt16", "unsigned short"):
        v = struct.unpack_from("<H", buf, pos)[0]
        pos += 2
    elif t in ("SInt32", "int"):
        v = struct.unpack_from("<i", buf, pos)[0]
        pos += 4
    elif t in ("UInt32", "unsigned int", "Type*"):
        v = struct.unpack_from("<I", buf, pos)[0]
        pos += 4
    elif t in ("SInt64", "long long"):
        v = struct.unpack_from("<q", buf, pos)[0]
        pos += 8
    elif t in ("UInt64", "unsigned long long", "FileSize"):
        v = struct.unpack_from("<Q", buf, pos)[0]
        pos += 8
    elif t == "float":
        v = struct.unpack_from("<f", buf, pos)[0]
        pos += 4
    elif t == "double":
        v = struct.unpack_from("<d", buf, pos)[0]
        pos += 8
    elif t == "string":
        sz = struct.unpack_from("<i", buf, pos)[0]
        pos += 4
        v = buf[pos : pos + sz].decode("utf-8", "ignore")
        pos = (pos + sz + 3) & ~3
        align = False
    elif t == "TypelessData":
        sz = struct.unpack_from("<i", buf, pos)[0]
        pos += 4
        v = None
        pos += sz
    elif node.children and node.children[0].type == "Array":
        an = node.children[0]
        arr_align = bool(an.meta_flag & 0x4000) or align
        en = an.children[1]
        cnt = struct.unpack_from("<i", buf, pos)[0]
        pos += 4
        if en.type in ("UInt8", "SInt8", "char"):
            v = None
            pos += cnt
        else:
            v = []
            for _ in range(cnt):
                ev, pos = _read_tt_value(buf, pos, en)
                v.append(ev)
        if arr_align:
            pos = (pos + 3) & ~3
        align = False
    elif t == "pair":
        v0, pos = _read_tt_value(buf, pos, node.children[0])
        v1, pos = _read_tt_value(buf, pos, node.children[1])
        v = (v0, v1)
    else:
        v = {}
        for ch in node.children:
            cv, pos = _read_tt_value(buf, pos, ch)
            v[ch.name] = cv
    if align:
        pos = (pos + 3) & ~3
    return v, pos


def parse_serialized_with_typetree(
    cab: bytes,
    want_cids: Optional[set] = None,
) -> Tuple[Dict[int, Tuple[int, int, Any]], List[str], Dict[int, str]]:
    """Parse a Unity 2019.4 SerializedFile using embedded TypeTrees.

    Returns:
      objects_map: {path_id: (class_id, tt_node_count, parsed_dict)}
      externals: list of external archive paths (1-based indexed by m_FileID)
      container: {path_id: asset_path} from AssetBundle (classID 142)
    """
    _ms, _fs, ver, data_off = struct.unpack_from(">IIII", cab, 0)
    bo = "<" if cab[16] == 0 else ">"
    pos = cab.index(b"\x00", 20) + 1 + 4
    enable_tt = cab[pos]
    pos += 1
    type_cnt = struct.unpack_from(bo + "i", cab, pos)[0]
    pos += 4
    types: List[Tuple[int, int, Optional[TTNode]]] = []
    for _ in range(type_cnt):
        cid = struct.unpack_from(bo + "i", cab, pos)[0]
        pos += 7
        if cid == 114:
            pos += 16
        pos += 16
        flat: List[Tuple[int, str, str, int, int]] = []
        if enable_tt:
            nc, sbs = struct.unpack_from(bo + "ii", cab, pos)
            pos += 8
            node_sz = 32 if ver >= 19 else 24
            raw_nodes = cab[pos : pos + nc * node_sz]
            pos += nc * node_sz
            sbuf = cab[pos : pos + sbs]
            pos += sbs
            if ver >= 21:
                dep_cnt = struct.unpack_from(bo + "i", cab, pos)[0]
                pos += 4 + dep_cnt * 4
            if want_cids is None or cid in want_cids or cid == 142:
                for i in range(nc):
                    _, lvl, _, toff, noff, bsz, _, mf = struct.unpack_from(bo + "HBBIIiiI", raw_nodes, i * node_sz)
                    flat.append((lvl, _read_tt_str(sbuf, toff), _read_tt_str(sbuf, noff), bsz, mf))
            types.append((cid, nc, _build_tt_tree(flat) if flat else None))
        else:
            types.append((cid, 0, None))

    obj_cnt = struct.unpack_from(bo + "i", cab, pos)[0]
    pos += 4
    raw_objs: List[Tuple[int, int, int, int]] = []
    for _ in range(obj_cnt):
        pos = (pos + 3) & ~3
        pid = struct.unpack_from(bo + "q", cab, pos)[0]
        pos += 8
        b_start, b_size, t_idx = struct.unpack_from(bo + "III", cab, pos)
        pos += 12
        raw_objs.append((pid, data_off + b_start, b_size, t_idx))

    sc_cnt = struct.unpack_from(bo + "i", cab, pos)[0]
    pos += 4
    for _ in range(sc_cnt):
        pos += 4
        pos = (pos + 3) & ~3
        pos += 8

    ext_cnt = struct.unpack_from(bo + "i", cab, pos)[0]
    pos += 4
    externals: List[str] = []
    for _ in range(ext_cnt):
        pos = cab.index(b"\x00", pos) + 1
        pos += 20
        end = cab.index(b"\x00", pos)
        externals.append(cab[pos:end].decode("utf-8", "ignore"))
        pos = end + 1

    container: Dict[int, str] = {}
    parsed: Dict[int, Tuple[int, int, Any]] = {}
    for pid, off, sz, t_idx in raw_objs:
        cid, nc, tree = types[t_idx]
        if cid == 142:
            try:
                container.update(ufs._parse_assetbundle_container(cab, off, sz))
            except Exception:
                pass
            continue
        if want_cids is not None and cid not in want_cids:
            continue
        if tree is None:
            continue
        val, _ = _read_tt_value(cab, off, tree)
        parsed[pid] = (cid, nc, val)

    return parsed, externals, container


def _r3(v: float) -> float:
    if not isinstance(v, (int, float)) or math.isnan(v) or math.isinf(v):
        return 0.0
    return round(float(v), 3)


def _rgba(c: Optional[dict]) -> List[float]:
    if not isinstance(c, dict):
        return [1.0, 1.0, 1.0, 1.0]
    return [_r3(c.get("r", 1.0)), _r3(c.get("g", 1.0)), _r3(c.get("b", 1.0)), _r3(c.get("a", 1.0))]


def _vec3(v: Optional[dict]) -> List[float]:
    if not isinstance(v, dict):
        return [0.0, 0.0, 0.0]
    return [_r3(v.get("x", 0.0)), _r3(v.get("y", 0.0)), _r3(v.get("z", 0.0))]


def _quat_to_euler_z_deg(q: Optional[dict]) -> float:
    if not isinstance(q, dict):
        return 0.0
    x, y, z, w = q.get("x", 0.0), q.get("y", 0.0), q.get("z", 0.0), q.get("w", 1.0)
    siny_cosp = 2.0 * (w * z + x * y)
    cosy_cosp = 1.0 - 2.0 * (y * y + z * z)
    return _r3(math.degrees(math.atan2(siny_cosp, cosy_cosp)))


def _minmax_curve(mm: Optional[dict]) -> Dict[str, Any]:
    if not isinstance(mm, dict):
        return {"mode": 0, "min": 0.0, "max": 0.0}
    state = int(mm.get("minMaxState", 0))
    sc = _r3(mm.get("scalar", 0.0))
    mn = _r3(mm.get("minScalar", sc))
    if state == 0:
        out: Dict[str, Any] = {"mode": 0, "min": sc, "max": sc}
    elif state == 3:
        lo, hi = (mn, sc) if mn <= sc else (sc, mn)
        out = {"mode": 3, "min": lo, "max": hi}
    else:
        keys = mm.get("maxCurve", {}).get("m_Curve", [])
        pts = [[_r3(k.get("time", 0.0)), _r3(k.get("value", 0.0) * (sc if sc != 0 else 1.0))] for k in keys[:8]]
        out = {"mode": state, "min": min(mn, sc), "max": max(mn, sc), "curve": pts}
    return out


def _extract_gradient(g: Optional[dict]) -> Dict[str, Any]:
    if not isinstance(g, dict):
        return {"colors": [[0.0, 1.0, 1.0, 1.0]], "alphas": [[0.0, 1.0]]}
    nc = max(1, min(8, int(g.get("m_NumColorKeys", 2))))
    na = max(1, min(8, int(g.get("m_NumAlphaKeys", 2))))
    colors = []
    for i in range(nc):
        k = g.get(f"key{i}", {})
        t = _r3(g.get(f"ctime{i}", 0) / 65535.0)
        colors.append([t, _r3(k.get("r", 1.0)), _r3(k.get("g", 1.0)), _r3(k.get("b", 1.0))])
    alphas = []
    for i in range(na):
        k = g.get(f"key{i}", {})
        t = _r3(g.get(f"atime{i}", 0) / 65535.0)
        alphas.append([t, _r3(k.get("a", 1.0))])
    return {"colors": colors, "alphas": alphas}


def _minmax_gradient(mmg: Optional[dict]) -> Dict[str, Any]:
    if not isinstance(mmg, dict):
        return {"mode": 0, "color": [1.0, 1.0, 1.0, 1.0]}
    state = int(mmg.get("minMaxState", 0))
    if state == 0:
        return {"mode": 0, "color": _rgba(mmg.get("maxColor"))}
    if state == 2:
        return {"mode": 2, "min": _rgba(mmg.get("minColor")), "max": _rgba(mmg.get("maxColor"))}
    if state == 1:
        return {"mode": 1, "gradient": _extract_gradient(mmg.get("maxGradient"))}
    return {
        "mode": state,
        "min_gradient": _extract_gradient(mmg.get("minGradient")),
        "max_gradient": _extract_gradient(mmg.get("maxGradient")),
    }


def _classify_mesh_arch(mesh_name: str) -> str:
    n = (mesh_name or "").lower()
    if any(k in n for k in ("cylinder", "beam", "pillar", "ray", "laser", "line")):
        return "cylinder"
    if any(k in n for k in ("cone", "funnel", "fan")):
        return "cone"
    if any(k in n for k in ("dome", "sphere", "orb", "shield", "barrier")):
        return "dome"
    if any(k in n for k in ("wave", "tsunami", "water")):
        return "wave"
    if any(k in n for k in ("slash", "arc", "crescent", "cut", "blade", "sword")):
        return "slash"
    if any(k in n for k in ("spiral", "tornado", "vortex", "whirl")):
        return "spiral"
    if any(k in n for k in ("ring", "circle", "torus")):
        return "ring"
    if any(k in n for k in ("spike", "ice", "crystal", "kunai", "needle", "lance", "arrow", "spear")):
        return "spike"
    if any(k in n for k in ("rock", "crater", "cube", "stone", "meteor", "debris")):
        return "rock"
    if any(k in n for k in ("chain", "ribbon", "rope")):
        return "chain"
    return "plane"


def _build_global_asset_indices(zf: zipfile.ZipFile) -> Tuple[Dict[int, str], Dict[int, dict], Dict[int, dict], Dict[int, dict]]:
    """Index shaders_assets_all, effects_textures_assets_all, and effects_meshes_assets_all once."""
    # 1. Shaders
    sh_bn = next(n for n in zf.namelist() if "shaders_assets_all_" in n)
    st, nodes = ufs.decompress_unityfs(zf.read(sh_bn))
    cab = st[nodes[0].offset : nodes[0].offset + nodes[0].size]
    sf = ufs.parse_serialized_file(cab)
    shader_map: Dict[int, str] = {}
    for o in sf.objects:
        if o.class_id == 48:
            cname = sf.container.get(o.path_id, "")
            sname, _ = ufs._read_aligned_string(cab, o.offset)
            shader_map[o.path_id] = Path(cname).name if cname else sname

    # 2. Effects textures (Texture2D + Sprite)
    et_bn = next(n for n in zf.namelist() if "effects_textures_assets_all_" in n)
    st, nodes = ufs.decompress_unityfs(zf.read(et_bn))
    cab = st[nodes[0].offset : nodes[0].offset + nodes[0].size]
    sf = ufs.parse_serialized_file(cab)
    tex_map: Dict[int, dict] = {}
    for o in sf.objects:
        if o.class_id == 28:
            ti = ufs.parse_texture2d(cab, o)
            tex_map[o.path_id] = {
                "name": ti.name,
                "file": f"{ti.name}.png",
                "w": ti.width,
                "h": ti.height,
                "fmt": ti.texture_format,
            }

    parsed_spr, _, _ = parse_serialized_with_typetree(cab, want_cids={213})
    sprite_map: Dict[int, dict] = {}
    for pid, (_cid, _nc, val) in parsed_spr.items():
        rd = val.get("m_RD", {})
        tex_pid = rd.get("texture", {}).get("m_PathID", 0)
        rect = val.get("m_Rect", {})
        tinfo = tex_map.get(tex_pid)
        sprite_map[pid] = {
            "name": val.get("m_Name", ""),
            "tex_name": tinfo["name"] if tinfo else "",
            "tex_file": tinfo["file"] if tinfo else "",
            "tex_w": tinfo["w"] if tinfo else 0,
            "tex_h": tinfo["h"] if tinfo else 0,
            "rect": [
                _r3(rect.get("x", 0.0)),
                _r3(rect.get("y", 0.0)),
                _r3(rect.get("width", 0.0)),
                _r3(rect.get("height", 0.0)),
            ],
            "ppu": _r3(val.get("m_PixelsToUnits", 100.0)),
        }

    # 3. Effects meshes (179 3D Effect Meshes from effects_meshes_assets_all!)
    mesh_map: Dict[int, dict] = {}
    mesh_bn = next((n for n in zf.namelist() if "effects_meshes_assets_all_" in n), None)
    if mesh_bn:
        st_m, nodes_m = ufs.decompress_unityfs(zf.read(mesh_bn))
        cab_m = st_m[nodes_m[0].offset : nodes_m[0].offset + nodes_m[0].size]
        sf_m = ufs.parse_serialized_file(cab_m)
        for o in sf_m.objects:
            if o.class_id == 43:
                mname, _ = ufs._read_aligned_string(cab_m, o.offset)
                if mname:
                    mesh_map[o.path_id] = {"name": mname, "arch": _classify_mesh_arch(mname)}

    return shader_map, tex_map, sprite_map, mesh_map


# Official Last.Battle.Effect / Global.ReactitonType enum (Token 0x0200173e)
REACTION_TYPE_NAMES = [
    "CameraShake", "CameraShakeStop", "DamageColor", "MultiplicationColor",
    "AdditionalColor", "NegativePositive", "BlendMode", "Mosaic",
    "MultiSprite", "Raster", "Cutting", "Curve",
    "Preset", "OverrideColor", "MoveCharaProg", "MoveEffect",
    "Sprite", "DirectSprite", "Unique", "MoveEntity",
    "EnemyChangeSprite", "CreatePrefab", "ChangeBackGround", "Follow",
    "MoveCharaV2", "HollowColor", "Afterimage", "Zpos",
    "TargetMove", "WhiteOut", "CaracterMask", "MoveCharaMulti",
    "CharaReverse", "CharaVoltex", "MoveCharaRandom", "MoveCharaV2Target",
    "Dissolve", "Dice", "Rotation", "Offset",
    "ShakeEntity", "PlaySe",
]

TARGET_TYPE_NAMES = ["Entity", "Background", "Object", "Attacker"]

# Unity 2019.4 AnimationClip genericBindings attribute CRC32 lookup
_ANIM_ATTR_NAMES: Dict[int, str] = {
    1: "m_LocalPosition",
    2: "m_LocalRotation",
    3: "m_LocalScale",
    4: "localEulerAnglesRaw",
}
for _attr_str in (
    "m_IsActive", "m_Enabled",
    "m_Color.r", "m_Color.g", "m_Color.b", "m_Color.a",
    "m_FlipX", "m_FlipY", "m_Sprite", "m_SortingOrder",
    "m_Time", "m_Emitting", "m_Parameters.widthMultiplier",
    "EmissionModule.enabled", "EmissionModule.rateOverTime.scalar",
    "InitialModule.startColor.maxColor.r", "InitialModule.startColor.maxColor.g",
    "InitialModule.startColor.maxColor.b", "InitialModule.startColor.maxColor.a",
    "InitialModule.startSize.scalar", "InitialModule.startSpeed.scalar",
    "simulationSpeed", "looping",
):
    _ANIM_ATTR_NAMES[zlib.crc32(_attr_str.encode("utf-8")) & 0xFFFFFFFF] = _attr_str

# Unity customType==22 (kBindMaterialProperty): lower 28 bits = crc32(prop) & 0x0FFFFFFF, top 4 bits = channel (4=r,5=g,6=b,7=a,8=float)
_MAT_PROP_CRC28: Dict[int, str] = {}
for _mp in (
    "_Color", "_TintColor", "_AlphaEdgeColor", "_EmissionColor", "_EmisColor",
    "_GradientBlackColor", "_GradientWhiteColor",
    "_BaseOffsetX", "_BaseOffsetY", "_BaseScrollX", "_BaseScrollY",
    "_MOffsetX", "_MOffsetY", "_MaskScrollX", "_MaskScrollY",
    "_NOffsetX", "_NOffsetY", "_NoiseScrollX", "_NoiseScrollY",
    "_TileX", "_TileY", "_MTileX", "_MTileY", "_NTileX", "_NTileY",
    "_Alpha", "_AlphaEdge", "_AlphaEdgeMax", "_AlphaEdgeMin",
    "_Cutoff", "_CutOffThreshold", "_Dissolve", "_DissolveOffset",
    "_Emission", "_AEmission", "_NoiseScale", "_PixelScale", "_Rspeed",
    "_MainTex_ST", "_MaskTex_ST", "_NoiseTex_ST",
):
    _MAT_PROP_CRC28[zlib.crc32(_mp.encode("utf-8")) & 0x0FFFFFFF] = _mp


def _resolve_anim_attr(attr_id: int, custom_type: int, is_pptr: int, type_id: int) -> str:
    if is_pptr and type_id == 212:
        return "m_Sprite"
    if custom_type == 22:
        ch = (attr_id >> 28) & 0xF
        pname = _MAT_PROP_CRC28.get(attr_id & 0x0FFFFFFF)
        if pname:
            suffix = {4: ".r", 5: ".g", 6: ".b", 7: ".a"}.get(ch, "")
            return f"mat.{pname}{suffix}"
        return f"mat_{attr_id}"
    return _ANIM_ATTR_NAMES.get(attr_id, f"attr_{attr_id}")


def _decode_streamed_clip(sc: dict) -> Dict[int, List[Tuple[float, float]]]:
    """Decode Unity 2019.4 StreamedClip uint32 words into {curve_idx: [(time, value), ...]}."""
    words = sc.get("data") or []
    if not words:
        return {}
    raw = struct.pack(f"<{len(words)}I", *words)
    pos = 0
    end = len(raw)
    curves: Dict[int, List[Tuple[float, float]]] = {}
    while pos + 8 <= end:
        t, cnt = struct.unpack_from("<fI", raw, pos)
        pos += 8
        for _ in range(cnt):
            if pos + 20 > end:
                break
            cidx, _c0, _c1, _c2, c3 = struct.unpack_from("<Iffff", raw, pos)
            pos += 20
            if -10.0 < t < 1e5 and not math.isnan(c3) and not math.isinf(c3):
                pts = curves.setdefault(cidx, [])
                rt = round(float(t), 4)
                rv = round(float(c3), 4)
                if not pts or abs(pts[-1][0] - rt) > 1e-4 or abs(pts[-1][1] - rv) > 1e-4:
                    pts.append((rt, rv))
    return curves


def _decode_dense_clip(dc: dict, base_idx: int) -> Dict[int, List[Tuple[float, float]]]:
    """Decode Unity 2019.4 DenseClip fixed-rate samples if present."""
    fcnt = int(dc.get("m_FrameCount", 0) or 0)
    ccnt = int(dc.get("m_CurveCount", 0) or 0)
    sr = float(dc.get("m_SampleRate", 30.0) or 30.0)
    t0 = float(dc.get("m_BeginTime", 0.0) or 0.0)
    arr = dc.get("m_SampleArray") or []
    if fcnt <= 0 or ccnt <= 0 or len(arr) < fcnt * ccnt:
        return {}
    out: Dict[int, List[Tuple[float, float]]] = {}
    step = max(1, fcnt // 24)
    frames = list(range(0, fcnt, step))
    if (fcnt - 1) not in frames:
        frames.append(fcnt - 1)
    for c in range(ccnt):
        pts = []
        for f in frames:
            val = float(arr[f * ccnt + c])
            if not math.isnan(val) and not math.isinf(val):
                pts.append((round(t0 + f / sr, 4), round(val, 4)))
        out[base_idx + c] = pts
    return out


def _sample_curve_val(pts: List[Tuple[float, float]], t: float) -> float:
    if not pts:
        return 0.0
    if t <= pts[0][0]:
        return pts[0][1]
    if t >= pts[-1][0]:
        return pts[-1][1]
    for i in range(len(pts) - 1):
        t0, v0 = pts[i]
        t1, v1 = pts[i + 1]
        if t0 <= t <= t1:
            span = t1 - t0
            if span <= 1e-6:
                return v1
            return v0 + (v1 - v0) * ((t - t0) / span)
    return pts[-1][1]


def _downsample_keyframes(pts: List[Tuple[float, ...]], max_pts: int = 24) -> List[List[float]]:
    if len(pts) <= max_pts:
        return [[_r3(x) for x in p] for p in pts]
    step = (len(pts) - 1) / float(max_pts - 1)
    out = []
    for i in range(max_pts):
        p = pts[int(round(i * step))]
        out.append([_r3(x) for x in p])
    return out


def _parse_material(
    mat_val: dict,
    ext_kind: Dict[int, str],
    shader_map: Dict[int, str],
    tex_map: Dict[int, dict],
    local_tex_map: Optional[Dict[int, dict]] = None,
) -> dict:
    sh_pptr = mat_val.get("m_Shader", {})
    sh_name = ""
    if ext_kind.get(sh_pptr.get("m_FileID", 0)) == "shader":
        sh_name = shader_map.get(sh_pptr.get("m_PathID", 0), "")

    sp = mat_val.get("m_SavedProperties", {})
    tex_envs = {k: v for k, v in sp.get("m_TexEnvs", [])}
    floats = {k: float(v) for k, v in sp.get("m_Floats", [])}
    colors = {k: _rgba(v) for k, v in sp.get("m_Colors", [])}

    def _resolve_tex(prop: str) -> Optional[dict]:
        te = tex_envs.get(prop)
        if not isinstance(te, dict):
            return None
        tp = te.get("m_Texture", {})
        fid, pid = tp.get("m_FileID", 0), tp.get("m_PathID", 0)
        if pid == 0:
            return None
        if fid == 0 and local_tex_map and pid in local_tex_map:
            return local_tex_map[pid]
        if ext_kind.get(fid) == "tex" and pid in tex_map:
            return tex_map[pid]
        return None

    main_t = _resolve_tex("_MainTex")
    mask_t = _resolve_tex("_MaskTex")
    noise_t = _resolve_tex("_NoiseTex")
    kws = [k for k in mat_val.get("m_ShaderKeywords", "").split() if k]
    kw_set = set(kws)

    src_b = int(round(floats.get("_Src", floats.get("_SrcBlend", 5.0))))
    dst_b = int(round(floats.get("_Dst", floats.get("_DstBlend", 10.0))))
    # Unity BlendMode: 1=One, 5=SrcAlpha, 10=OneMinusSrcAlpha
    if "SUBTRACT_ON" in kw_set or floats.get("_Subtract", 0.0) >= 0.5:
        blend = "subtract" if dst_b == 10 else "additive"
    elif dst_b == 1:
        blend = "additive"
    else:
        blend = "alpha"

    # Extract ALL LastEffectMaster color & gradient ramp properties
    mat_colors: Dict[str, List[float]] = {}
    for ck in (
        "_Color", "_TintColor", "_AlphaEdgeColor",
        "_GradientBlackColor", "_GradientWhiteColor",
        "_Color1", "_Color2", "_Color3", "_Color4",
        "_EmisColor", "_EmissionColor",
    ):
        if ck in colors:
            c = colors[ck]
            if ck in ("_Color", "_TintColor", "_GradientBlackColor", "_GradientWhiteColor") or c not in (
                [1.0, 1.0, 1.0, 1.0],
                [0.0, 0.0, 0.0, 1.0],
            ):
                mat_colors[ck] = c

    use_mask = ("MASK_ON" in kw_set or floats.get("_UseMask", 0.0) >= 0.5) and bool(mask_t)
    mask_scroll_on = "MASK_SCROLL_ON" in kw_set or floats.get("_MaskScroll", 0.0) >= 0.5
    use_noise = ("NOISE_ON" in kw_set or floats.get("_UseNoise", 0.0) >= 0.5) and bool(noise_t)
    polar_on = "POLAR_ON" in kw_set
    alpha_red_on = "ALPHA_REDUCTION_ON" in kw_set
    scale_alpha_on = "SCALE_WITH_ALPHA_ON" in kw_set
    alpha_edge = "ALPHA_EDGE_ON" in kw_set or floats.get("_AlphaEdge", 0.0) >= 0.5
    cutoff_on = "CUTOFF_ON" in kw_set
    pixelate_on = "PIXELATE_ON" in kw_set
    color_red_on = "COLOR_REDUCTION_ON" in kw_set
    # Only suppress _BaseScrollX/Y when shader explicitly has _BaseScroll toggle turned OFF (and no SCROLL_ON keyword)
    scroll_disabled = ("_BaseScroll" in floats and floats.get("_BaseScroll", 0.0) < 0.5 and "SCROLL_ON" not in kw_set)
    base_scroll = [0.0, 0.0] if scroll_disabled else [_r3(floats.get("_BaseScrollX", 0.0)), _r3(floats.get("_BaseScrollY", 0.0))]

    return {
        "name": mat_val.get("m_Name", ""),
        "shader": sh_name,
        "texture": main_t["file"] if main_t else "",
        "tex_w": main_t["w"] if main_t else 0,
        "tex_h": main_t["h"] if main_t else 0,
        "tex_fmt": main_t["fmt"] if main_t else 0,
        "mask_texture": mask_t["file"] if use_mask else "",
        "use_mask": use_mask,
        "mask_scroll": [_r3(floats.get("_MaskScrollX", 0.0)), _r3(floats.get("_MaskScrollY", 0.0))] if (use_mask and mask_scroll_on) else [0.0, 0.0],
        "noise_texture": noise_t["file"] if use_noise else "",
        "use_noise": use_noise,
        "noise_scale": _r3(floats.get("_NoiseScale", 0.2)) if use_noise else 0.0,
        "noise_scroll": [_r3(floats.get("_NoiseScrollX", 0.0)), _r3(floats.get("_NoiseScrollY", 0.0))] if use_noise else [0.0, 0.0],
        "polar": polar_on,
        "alpha_reduction": alpha_red_on,
        "scale_with_alpha": scale_alpha_on,
        "blend": blend,
        "src_blend": src_b,
        "dst_blend": dst_b,
        "base_to_alpha": "BASE_TO_ALPHA_ON" in kw_set or floats.get("_BaseToAlpha", 0.0) >= 0.5,
        "premul_alpha": "PREMULTIPLYALPHA_ON" in kw_set or floats.get("_PreMultiplyAlpha", 0.0) >= 0.5,
        "use_gradient": "GRDIENT_ON" in kw_set or floats.get("_UseGradient", 0.0) >= 0.5,
        "dissolve": "DISSOLVE_ON" in kw_set or floats.get("_Dissolve", 0.0) >= 0.5,
        "alpha_edge": alpha_edge,
        "edge_width": _r3(floats.get("_AlphaEdgeWidth", 0.2)) if alpha_edge else 0.0,
        "cutoff": cutoff_on,
        "pixelate": pixelate_on,
        "color_reduction": color_red_on,
        "scroll": base_scroll,
        "tile": [_r3(floats.get("_TileX", 1.0)), _r3(floats.get("_TileY", 1.0))],
        "emission": _r3(floats.get("_Emission", 0.0)),
        "colors": mat_colors,
        "keywords": kws,
    }


def _decode_bundle_textures_to_png(
    st: bytes,
    nodes: list,
    cab: bytes,
    out_dir: Optional[Path],
    prefix_tag: str = "",
) -> Tuple[Dict[int, dict], Dict[int, dict]]:
    """Decode any embedded Texture2D (cid=28) & Sprite (cid=213) inside a self-contained bundle (e.g. encount_* / condition_effect)."""
    ress_map = {nd.name: st[nd.offset : nd.offset + nd.size] for nd in nodes[1:]}
    sf = ufs.parse_serialized_file(cab)
    local_tex_map: Dict[int, dict] = {}
    for o in sf.objects:
        if o.class_id != 28:
            continue
        ti = ufs.parse_texture2d(cab, o)
        if not ti.name or ti.name.lower() == "screenshot":
            continue
        raw = ti.image_data
        if not raw and ti.stream_size > 0:
            rn = Path(ti.stream_path).name
            rb = ress_map.get(rn) or (next(iter(ress_map.values())) if ress_map else b"")
            if rb and ti.stream_offset + ti.stream_size <= len(rb):
                raw = rb[ti.stream_offset : ti.stream_offset + ti.stream_size]
        fname = f"{prefix_tag}{ti.name}.png" if prefix_tag else f"{ti.name}.png"
        if out_dir is not None and raw:
            png_bytes = ufs.texture_to_png(ti, raw)
            if png_bytes:
                out_dir.mkdir(parents=True, exist_ok=True)
                (out_dir / fname).write_bytes(png_bytes)
        local_tex_map[o.path_id] = {
            "name": ti.name,
            "file": fname,
            "w": ti.width,
            "h": ti.height,
            "fmt": ti.texture_format,
        }

    parsed_spr, _, _ = parse_serialized_with_typetree(cab, want_cids={213})
    local_sprite_map: Dict[int, dict] = {}
    for pid, (_cid, _nc, val) in parsed_spr.items():
        rd = val.get("m_RD", {})
        tex_pid = rd.get("texture", {}).get("m_PathID", 0)
        rect = val.get("m_Rect", {})
        tinfo = local_tex_map.get(tex_pid)
        if not tinfo:
            continue
        local_sprite_map[pid] = {
            "name": val.get("m_Name", ""),
            "tex_name": tinfo["name"],
            "tex_file": tinfo["file"],
            "tex_w": tinfo["w"],
            "tex_h": tinfo["h"],
            "rect": [
                _r3(rect.get("x", 0.0)),
                _r3(rect.get("y", 0.0)),
                _r3(rect.get("width", 0.0)),
                _r3(rect.get("height", 0.0)),
            ],
            "ppu": _r3(val.get("m_PixelsToUnits", 100.0)),
        }
    return local_tex_map, local_sprite_map


def extract_single_vfx_bundle(
    bundle_bytes: bytes,
    asset_name: str,
    csv_meta: dict,
    shader_map: Dict[int, str],
    tex_map: Dict[int, dict],
    sprite_map: Dict[int, dict],
    mesh_map: Optional[Dict[int, dict]] = None,
    local_tex_out_dir: Optional[Path] = None,
) -> dict:
    """Extract complete deduplicated VFX choreography (v6: Shaders+Noise/Polar+179 Meshes+Ring/Arc+Local/World+831 AnimTracks+Encount)."""
    st, nodes = ufs.decompress_unityfs(bundle_bytes)
    cab = st[nodes[0].offset : nodes[0].offset + nodes[0].size]

    want = {1, 4, 21, 74, 91, 95, 96, 114, 198, 199, 212}
    objs, externals, container = parse_serialized_with_typetree(cab, want_cids=want)

    local_tex_map: Dict[int, dict] = {}
    local_sprite_map: Dict[int, dict] = {}
    if local_tex_out_dir is not None:
        local_tex_map, local_sprite_map = _decode_bundle_textures_to_png(st, nodes, cab, local_tex_out_dir)

    ext_kind: Dict[int, str] = {}
    for idx, e in enumerate(externals, start=1):
        if "1180b6d2" in e:
            ext_kind[idx] = "shader"
        elif "3af328a2" in e:
            ext_kind[idx] = "tex"
        elif "54a19281" in e:
            ext_kind[idx] = "mesh"
        else:
            ext_kind[idx] = e

    # Pre-parse all local Materials
    materials: Dict[int, dict] = {}
    for pid, (cid, _nc, val) in objs.items():
        if cid == 21:
            materials[pid] = _parse_material(val, ext_kind, shader_map, tex_map, local_tex_map)

    # Pre-index AnimatorControllers (91) -> AnimationClip PathIDs (74)
    ctrl_to_clips: Dict[int, List[int]] = {}
    for pid, (cid, _nc, val) in objs.items():
        if cid == 91:
            ctrl_to_clips[pid] = [c.get("m_PathID", 0) for c in val.get("m_AnimationClips", []) if c.get("m_PathID", 0)]

    # Index GameObject -> components
    go_info: Dict[int, dict] = {}
    tf_by_go: Dict[int, int] = {}
    go_by_tf: Dict[int, int] = {}
    comp_by_go: Dict[int, Dict[int, List[int]]] = {}

    for pid, (cid, nc, val) in objs.items():
        if cid == 1:
            go_info[pid] = {
                "name": val.get("m_Name", ""),
                "active": bool(val.get("m_IsActive", True)),
            }
        elif cid == 4:
            gopid = val.get("m_GameObject", {}).get("m_PathID", 0)
            tf_by_go[gopid] = pid
            go_by_tf[pid] = gopid
        elif cid in (95, 96, 114, 198, 199, 212):
            gopid = val.get("m_GameObject", {}).get("m_PathID", 0)
            comp_by_go.setdefault(gopid, {}).setdefault(cid, []).append(pid)

    # Find canonical root Transform: EffectPrefab.prefab or EncountPrefab.prefab if present, else all root transforms
    root_tfs: List[int] = []
    for pid, cpath in container.items():
        clow = cpath.lower()
        if (clow.endswith("/effectprefab.prefab") or clow.endswith("/encountprefab.prefab")) and pid in tf_by_go:
            root_tfs = [tf_by_go[pid]]
            break
    if not root_tfs:
        for pid, (cid, _nc, val) in objs.items():
            if cid == 4 and val.get("m_Father", {}).get("m_PathID", 0) == 0:
                root_tfs.append(pid)

    # DFS traverse from root_tfs computing scene graph nodes, cumulative world transforms, sub-prefab timing,
    # ParticleSystems, SpriteRenderers, TrailRenderers, EffectProperty screen FX, and Animator bindings
    scene_nodes: List[dict] = []
    tf_to_nid: Dict[int, int] = {}
    nid_children: Dict[int, List[int]] = {}
    animator_bindings: List[Tuple[int, int, float]] = []  # (anim_root_nid, clip_pid, delay_view)
    particle_layers: List[dict] = []
    sprite_layers: List[dict] = []
    trail_layers: List[dict] = []
    screen_fx: List[dict] = []
    prefab_roots: List[dict] = []
    textures_used: set = set()
    max_duration = 0.0

    def walk_tf(
        tf_pid: int,
        parent_nid: int,
        p_pos: Tuple[float, float, float],
        p_scl: Tuple[float, float, float],
        p_rot_z: float,
        parent_active: bool,
        cam_type: int,
        usage_type: int,
        delay_view: float,
        depth: int,
    ) -> None:
        nonlocal max_duration
        if tf_pid not in objs:
            return
        _cid, _nc, tf_val = objs[tf_pid]
        gopid = go_by_tf.get(tf_pid, 0)
        g = go_info.get(gopid, {"name": "", "active": True})
        local_active = g["active"]
        active = parent_active and local_active

        lp = _vec3(tf_val.get("m_LocalPosition"))
        ls = _vec3(tf_val.get("m_LocalScale"))
        if ls == [0.0, 0.0, 0.0]:
            ls = [1.0, 1.0, 1.0]
        lrz = _quat_to_euler_z_deg(tf_val.get("m_LocalRotation"))

        w_pos = (
            _r3(p_pos[0] + lp[0] * p_scl[0]),
            _r3(p_pos[1] + lp[1] * p_scl[1]),
            _r3(p_pos[2] + lp[2] * p_scl[2]),
        )
        w_scl = (_r3(p_scl[0] * ls[0]), _r3(p_scl[1] * ls[1]), _r3(p_scl[2] * ls[2]))
        w_rot_z = _r3(p_rot_z + lrz)

        comps = comp_by_go.get(gopid, {})

        # 1. MonoBehaviour (EffectPrefab sub-root metadata OR EffectProperty screen/camera/BG fx)
        cur_cam = cam_type
        cur_usage = usage_type
        cur_delay_v = delay_view
        is_sub_prefab_root = False
        for mb_pid in comps.get(114, []):
            _, mb_nc, mb_val = objs[mb_pid]
            if mb_nc == 26:  # EffectPrefab root descriptor (independently instantiated at origin at runtime!)
                is_sub_prefab_root = True
                cur_cam = int(mb_val.get("selectedCameraType", cur_cam))
                cur_usage = int(mb_val.get("usageType", cur_usage))
                cur_delay_v = _r3(mb_val.get("delayViewTime", 0.0))
                prefab_roots.append({
                    "name": g["name"],
                    "usage_type": cur_usage,
                    "camera_type": cur_cam,
                    "position_type": int(mb_val.get("positionType", 0)),
                    "delay_view": cur_delay_v,
                    "delay_se": _r3(mb_val.get("delaySeTime", 0.0)),
                    "scale_up": bool(mb_val.get("isScaleUp", 0)),
                })
        # Reset Unity Prefab Editor staging offset (e.g. y=-800 / -1620) on EffectPrefab sub-roots!
        if is_sub_prefab_root:
            lp = [0.0, 0.0, 0.0]
            w_pos = (0.0, 0.0, 0.0)
        for mb_pid in comps.get(114, []):
            _, mb_nc, mb_val = objs[mb_pid]
            if mb_nc > 100:  # EffectProperty controller (759 nodes)
                ep = mb_val.get("effectProperty", {})
                if isinstance(ep, dict):
                    delay_t = _r3(ep.get("delayTime", 0.0) + cur_delay_v)
                    play_t = _r3(ep.get("playTime", 0.0))
                    if delay_t + play_t > max_duration:
                        max_duration = delay_t + play_t
                    fade_keys = [
                        [_r3(k.get("time", 0.0)), _r3(k.get("value", 0.0))]
                        for k in ep.get("fade", {}).get("m_Curve", [])[:8]
                    ]
                    cam = ep.get("cameraProperty", {}) if isinstance(ep.get("cameraProperty"), dict) else {}
                    bg = ep.get("backGroundProperty", {}) if isinstance(ep.get("backGroundProperty"), dict) else {}
                    sh = ep.get("shaderProperty", {}) if isinstance(ep.get("shaderProperty"), dict) else {}
                    rtype = int(mb_val.get("currentType", 0))
                    rname = REACTION_TYPE_NAMES[rtype] if 0 <= rtype < len(REACTION_TYPE_NAMES) else f"Unknown_{rtype}"
                    ttype = int(ep.get("targetType", 0))
                    tname = TARGET_TYPE_NAMES[ttype] if 0 <= ttype < len(TARGET_TYPE_NAMES) else f"Target_{ttype}"
                    sfx_entry: Dict[str, Any] = {
                        "go": g["name"],
                        "type": rtype,
                        "type_name": rname,
                        "target": tname,
                        "delay": delay_t,
                        "play": play_t,
                        "bg_darkness": _r3(ep.get("backGroundDarknessRatio", 0.0)),
                        "shaker_type": int(cam.get("shakerType", 0)) if rname == "CameraShake" else 0,
                        "negaposi": _r3(bg.get("NegaPosiWeight", 0.0)) if rname == "NegativePositive" else 0.0,
                        "change_bg_id": int(ep.get("changeBgId", 0)),
                        "change_se_id": int(ep.get("changeSeId", 0)),
                        "is_fade": bool(ep.get("isFade", 0)),
                        "fade_curve": fade_keys,
                    }
                    if rname == "DamageColor":
                        sfx_entry["damage_color1"] = _rgba(sh.get("DamageColor1"))
                        sfx_entry["damage_color2"] = _rgba(sh.get("DamageColor2"))
                        sfx_entry["damage_speed"] = _r3(sh.get("DamageSpeed", 0.0))
                    elif rname in ("MultiplicationColor", "AdditionalColor", "OverrideColor", "WhiteOut", "HollowColor"):
                        if "TintColor" in sh:
                            sfx_entry["tint_gradient"] = _extract_gradient(sh.get("TintColor"))
                        if "OverrideTargetColor" in sh:
                            sfx_entry["override_color"] = _rgba(sh.get("OverrideTargetColor"))
                    elif rname == "Cutting":
                        sfx_entry["cutting_height"] = _r3(sh.get("CuttingHeight", 0.5))
                        sfx_entry["cutting_range"] = _r3(sh.get("CuttingRange", 0.0))
                    elif rname == "Raster":
                        rs = ep.get("rasterStatus", {}) if isinstance(ep.get("rasterStatus"), dict) else {}
                        amp = rs.get("amplitude", {}) if isinstance(rs.get("amplitude"), dict) else {}
                        sfx_entry["raster"] = [
                            _r3(rs.get("frequency", 0.1)),
                            _r3(amp.get("x", 3.0)),
                            _r3(amp.get("y", 1.0)),
                            _r3(rs.get("speed", 2.0)),
                        ]
                    screen_fx.append(sfx_entry)

        nid = len(scene_nodes)
        tf_to_nid[tf_pid] = nid
        if parent_nid >= 0:
            nid_children.setdefault(parent_nid, []).append(nid)
        scene_nodes.append({
            "id": nid,
            "p": parent_nid,
            "n": g["name"],
            "lp": lp,
            "ls": ls,
            "lrz": lrz,
            "a": 1 if local_active else 0,
            "u": cur_usage,
            "dv": cur_delay_v,
            "cam": cur_cam,
        })

        # Collect Animator (95) -> AnimatorController (91) -> AnimationClips (74)
        for anim_pid in comps.get(95, []):
            _, _, anim_val = objs[anim_pid]
            cpid = anim_val.get("m_Controller", {}).get("m_PathID", 0)
            for clip_pid in ctrl_to_clips.get(cpid, []):
                if clip_pid in objs:
                    animator_bindings.append((nid, clip_pid, cur_delay_v))

        # 2. ParticleSystem (198) + ParticleSystemRenderer (199)
        ps_pids = comps.get(198, [])
        psr_pids = comps.get(199, [])
        if ps_pids:
            _, _, ps = objs[ps_pids[0]]
            psr = objs[psr_pids[0]][2] if psr_pids else {}

            # Resolve material
            mat_info: dict = {}
            for mp in psr.get("m_Materials", []):
                mpid = mp.get("m_PathID", 0)
                if mpid and mpid in materials:
                    mat_info = materials[mpid]
                    break
            if mat_info.get("texture"):
                textures_used.add(mat_info["texture"])
            if mat_info.get("mask_texture"):
                textures_used.add(mat_info["mask_texture"])

            im = ps.get("InitialModule", {})
            em = ps.get("EmissionModule", {})
            sh = ps.get("ShapeModule", {})
            cm = ps.get("ColorModule", {})
            sm = ps.get("SizeModule", {})
            rm = ps.get("RotationModule", {})
            vm = ps.get("VelocityModule", {})
            uv = ps.get("UVModule", {})
            cvm = ps.get("ClampVelocityModule", {})
            nm_mod = ps.get("NoiseModule", {})
            tr_mod = ps.get("TrailModule", {})
            fm = ps.get("ForceModule", {})
            subm = ps.get("SubModule", {})

            clamp_vel_info = None
            if isinstance(cvm, dict) and cvm.get("enabled"):
                dr_mm = _minmax_curve(cvm.get("drag"))
                lim_mm = _minmax_curve(cvm.get("magnitude"))
                clamp_vel_info = {
                    "dampen": _r3(cvm.get("dampen", 0.0)),
                    "drag": _r3(dr_mm["max"]),
                    "limit": _r3(lim_mm["max"]),
                }

            noise_info = None
            if isinstance(nm_mod, dict) and nm_mod.get("enabled"):
                st_mm = _minmax_curve(nm_mod.get("strength"))
                sp_mm = _minmax_curve(nm_mod.get("scrollSpeed"))
                pa_mm = _minmax_curve(nm_mod.get("positionAmount"))
                noise_info = {
                    "str": _r3(st_mm["max"]),
                    "freq": _r3(nm_mod.get("frequency", 0.5)),
                    "spd": _r3(sp_mm["max"]),
                    "pos": _r3(pa_mm["max"] if pa_mm["max"] else 1.0),
                }

            p_trail_info = None
            if isinstance(tr_mod, dict) and tr_mod.get("enabled"):
                tl_mm = _minmax_curve(tr_mod.get("lifetime"))
                tw_mm = _minmax_curve(tr_mod.get("widthOverTrail"))
                p_trail_info = {
                    "ratio": _r3(tr_mod.get("ratio", 1.0)),
                    "life": _r3(tl_mm["max"] if tl_mm["max"] > 0 else 0.5),
                    "w": _r3(tw_mm["max"] if tw_mm["max"] > 0 else 1.0),
                    "inherit": bool(tr_mod.get("inheritParticleColor", True)),
                    "col": _minmax_gradient(tr_mod.get("colorOverTrail")),
                }

            force_info = None
            if isinstance(fm, dict) and fm.get("enabled"):
                fx_mm = _minmax_curve(fm.get("x"))
                fy_mm = _minmax_curve(fm.get("y"))
                if abs(fx_mm["max"]) > 1e-3 or abs(fy_mm["max"]) > 1e-3:
                    force_info = {"x": fx_mm, "y": fy_mm}

            raw_sub_refs = []
            if isinstance(subm, dict) and subm.get("enabled"):
                for se_item in subm.get("subEmitters", []):
                    epid = se_item.get("emitter", {}).get("m_PathID", 0)
                    if epid:
                        raw_sub_refs.append({
                            "ps_pid": epid,
                            "type": int(se_item.get("type", 0)),  # 0=Birth, 1=Collision, 2=Death
                            "prob": _r3(se_item.get("emitProbability", 1.0)),
                        })

            delay = _minmax_curve(ps.get("startDelay"))
            life = _minmax_curve(im.get("startLifetime"))
            dur = _r3(ps.get("lengthInSec", 1.0))
            total_t = cur_delay_v + delay["max"] + dur + life["max"]
            if total_t > max_duration and not bool(ps.get("looping", False)):
                max_duration = total_t
            elif cur_delay_v + delay["max"] + dur > max_duration:
                max_duration = cur_delay_v + delay["max"] + dur

            bursts = []
            for b in em.get("m_Bursts", []):
                bc = _minmax_curve(b.get("countCurve"))
                bursts.append({
                    "time": _r3(b.get("time", 0.0)),
                    "min": int(round(bc["min"])),
                    "max": int(round(bc["max"])),
                    "cycles": int(b.get("cycleCount", 1)),
                    "interval": _r3(b.get("repeatInterval", 0.01)),
                })

            uv_info: Dict[str, Any] = {"enabled": bool(uv.get("enabled", False))}
            if uv_info["enabled"]:
                uv_mode = int(uv.get("mode", 0))
                uv_info["mode"] = uv_mode
                uv_info["tiles_x"] = max(1, int(uv.get("tilesX", 1)))
                uv_info["tiles_y"] = max(1, int(uv.get("tilesY", 1)))
                uv_info["cycles"] = _r3(uv.get("cycles", 1.0))
                uv_info["fps"] = _r3(uv.get("fps", 30.0))
                uv_info["row_mode"] = int(uv.get("rowMode", 0))
                uv_info["row_index"] = int(uv.get("rowIndex", 0))
                if uv_mode == 1:
                    uv_sprites = []
                    for sp_item in uv.get("sprites", []):
                        sp_pptr = sp_item.get("sprite", {})
                        if ext_kind.get(sp_pptr.get("m_FileID", 0)) == "tex":
                            sp_obj = sprite_map.get(sp_pptr.get("m_PathID", 0))
                            if sp_obj:
                                uv_sprites.append(sp_obj)
                                if sp_obj["tex_file"]:
                                    textures_used.add(sp_obj["tex_file"])
                    uv_info["sprites"] = uv_sprites

            # Check shape module (Phase 19: preserve exact radiusThickness hollow rings & partial arc!)
            shape_info: Dict[str, Any] = {"enabled": bool(sh.get("enabled", False))}
            if shape_info["enabled"]:
                rad = sh.get("radius", {})
                arc_raw = sh.get("arc", {})
                arc_val = _r3(arc_raw.get("value", 360.0) if isinstance(arc_raw, dict) else float(arc_raw or 360.0))
                r_thick = _r3(sh.get("radiusThickness", 1.0))
                shape_info.update({
                    "type": int(sh.get("type", 0)),
                    "radius": _r3(rad.get("value", 1.0) if isinstance(rad, dict) else float(rad or 0.0)),
                    "angle": _r3(sh.get("angle", 25.0)),
                    "scale": _vec3(sh.get("m_Scale")),
                    "pos": _vec3(sh.get("m_Position")),
                    "thick": r_thick,
                    "arc": arc_val,
                })

            rm_val = int(psr.get("m_RenderMode", 0))
            mesh_info = None
            if rm_val == 4 and mesh_map:
                mp = psr.get("m_Mesh", {})
                if ext_kind.get(mp.get("m_FileID", 0)) == "mesh":
                    mesh_info = mesh_map.get(mp.get("m_PathID", 0))

            is_size3d = bool(im.get("size3D", False))
            layer = {
                "nid": nid,
                "name": g["name"],
                "active": active,
                "usage_type": cur_usage,
                "delay_view": cur_delay_v,
                "camera_type": cur_cam,
                "world_space": int(ps.get("moveWithTransform", 0)) == 1,
                "pos": list(w_pos),
                "scale": list(w_scl),
                "rot_z": w_rot_z,
                "sorting_order": int(psr.get("m_SortingOrder", 0)),
                "render_mode": rm_val,
                "mesh_name": mesh_info["name"] if mesh_info else "",
                "mesh_arch": mesh_info["arch"] if mesh_info else "",
                "length_scale": _r3(psr.get("m_LengthScale", 2.0)),
                "velocity_scale": _r3(psr.get("m_VelocityScale", 0.0)),
                "duration": dur,
                "looping": bool(ps.get("looping", False)),
                "sim_speed": _r3(ps.get("simulationSpeed", 1.0)),
                "delay": delay,
                "lifetime": life,
                "speed": _minmax_curve(im.get("startSpeed")),
                "size": _minmax_curve(im.get("startSize")),
                "size3d": is_size3d,
                "size_y": _minmax_curve(im.get("startSizeY")) if is_size3d else None,
                "rotation": _minmax_curve(im.get("startRotation")),
                "gravity": _minmax_curve(im.get("gravityModifier")),
                "max_particles": int(im.get("maxNumParticles", 1000)),
                "start_color": _minmax_gradient(im.get("startColor")),
                "color_over_life": _minmax_gradient(cm.get("gradient")) if cm.get("enabled") else None,
                "size_over_life": _minmax_curve(sm.get("curve")) if sm.get("enabled") else None,
                "rot_over_life": _minmax_curve(rm.get("curve")) if rm.get("enabled") else None,
                "vel_over_life": {
                    "x": _minmax_curve(vm.get("x")),
                    "y": _minmax_curve(vm.get("y")),
                } if vm.get("enabled") else None,
                "clamp_vel": clamp_vel_info,
                "noise": noise_info,
                "p_trail": p_trail_info,
                "force": force_info,
                "_ps_pid": ps_pids[0],
                "_sub_refs": raw_sub_refs,
                "emission_enabled": bool(em.get("enabled", True)),
                "rate": _minmax_curve(em.get("rateOverTime")),
                "bursts": bursts,
                "shape": shape_info,
                "uv": uv_info,
                "material": {
                    "name": mat_info.get("name", ""),
                    "texture": mat_info.get("texture", ""),
                    "mask_texture": mat_info.get("mask_texture", ""),
                    "use_mask": mat_info.get("use_mask", False),
                    "mask_scroll": mat_info.get("mask_scroll", [0.0, 0.0]),
                    "noise_texture": mat_info.get("noise_texture", ""),
                    "use_noise": mat_info.get("use_noise", False),
                    "noise_scale": mat_info.get("noise_scale", 0.0),
                    "noise_scroll": mat_info.get("noise_scroll", [0.0, 0.0]),
                    "polar": mat_info.get("polar", False),
                    "alpha_reduction": mat_info.get("alpha_reduction", False),
                    "scale_with_alpha": mat_info.get("scale_with_alpha", False),
                    "tex_w": mat_info.get("tex_w", 0),
                    "tex_h": mat_info.get("tex_h", 0),
                    "blend": mat_info.get("blend", "additive"),
                    "base_to_alpha": mat_info.get("base_to_alpha", False),
                    "premul_alpha": mat_info.get("premul_alpha", False),
                    "use_gradient": mat_info.get("use_gradient", False),
                    "dissolve": mat_info.get("dissolve", False),
                    "alpha_edge": mat_info.get("alpha_edge", False),
                    "edge_width": mat_info.get("edge_width", 0.0),
                    "cutoff": mat_info.get("cutoff", False),
                    "pixelate": mat_info.get("pixelate", False),
                    "color_reduction": mat_info.get("color_reduction", False),
                    "scroll": mat_info.get("scroll", [0.0, 0.0]),
                    "tile": mat_info.get("tile", [1.0, 1.0]),
                    "emission": mat_info.get("emission", 0.0),
                    "colors": mat_info.get("colors", {}),
                },
            }
            if mat_info.get("mask_texture"):
                textures_used.add(mat_info["mask_texture"])
            if mat_info.get("noise_texture"):
                textures_used.add(mat_info["noise_texture"])
            particle_layers.append(layer)

        # 3. SpriteRenderer (212) — Summon bodies, trails, coins, props!
        for sr_pid in comps.get(212, []):
            _, _, sr = objs[sr_pid]
            sp_pptr = sr.get("m_Sprite", {})
            sp_obj = None
            sp_fid = sp_pptr.get("m_FileID", 0)
            sp_pid = sp_pptr.get("m_PathID", 0)
            if sp_fid == 0 and sp_pid in local_sprite_map:
                sp_obj = local_sprite_map[sp_pid]
            elif ext_kind.get(sp_fid) == "tex":
                sp_obj = sprite_map.get(sp_pid)
            mat_info = {}
            for mp in sr.get("m_Materials", []):
                mpid = mp.get("m_PathID", 0)
                if mpid and mpid in materials:
                    mat_info = materials[mpid]
                    break
            tex_file = sp_obj["tex_file"] if sp_obj else mat_info.get("texture", "")
            if tex_file:
                textures_used.add(tex_file)
            sprite_layers.append({
                "nid": nid,
                "name": g["name"],
                "active": active,
                "usage_type": cur_usage,
                "delay_view": cur_delay_v,
                "camera_type": cur_cam,
                "pos": list(w_pos),
                "scale": list(w_scl),
                "rot_z": w_rot_z,
                "sorting_order": int(sr.get("m_SortingOrder", 0)),
                "color": _rgba(sr.get("m_Color")),
                "flip_x": bool(sr.get("m_FlipX", False)),
                "flip_y": bool(sr.get("m_FlipY", False)),
                "sprite": sp_obj,
                "texture": tex_file,
                "blend": mat_info.get("blend", "alpha"),
            })

        # 4. TrailRenderer (96) — Holy orbiting light ribbons, Arrow/Axe/Ring projectile trails!
        for tr_pid in comps.get(96, []):
            _, _, tr = objs[tr_pid]
            mat_info = {}
            for mp in tr.get("m_Materials", []):
                mpid = mp.get("m_PathID", 0)
                if mpid and mpid in materials:
                    mat_info = materials[mpid]
                    break
            if mat_info.get("texture"):
                textures_used.add(mat_info["texture"])
            tparams = tr.get("m_Parameters", {}) if isinstance(tr.get("m_Parameters"), dict) else {}
            w_keys = [
                [_r3(k.get("time", 0.0)), _r3(k.get("value", 1.0))]
                for k in tparams.get("widthCurve", {}).get("m_Curve", [])[:8]
            ]
            trail_layers.append({
                "nid": nid,
                "name": g["name"],
                "active": active,
                "usage_type": cur_usage,
                "delay_view": cur_delay_v,
                "camera_type": cur_cam,
                "pos": list(w_pos),
                "sorting_order": int(tr.get("m_SortingOrder", 0)),
                "time": _r3(tr.get("m_Time", 0.4)),
                "width": _r3(tparams.get("widthMultiplier", 4.0)),
                "width_curve": w_keys,
                "color_gradient": _extract_gradient(tparams.get("colorGradient")),
                "material": {
                    "texture": mat_info.get("texture", ""),
                    "blend": mat_info.get("blend", "additive"),
                    "base_to_alpha": mat_info.get("base_to_alpha", False),
                    "use_gradient": mat_info.get("use_gradient", False),
                    "scroll": mat_info.get("scroll", [0.0, 0.0]),
                    "colors": mat_info.get("colors", {}),
                },
            })

        for ch in tf_val.get("m_Children", []):
            ch_pid = ch.get("m_PathID", 0)
            if ch_pid:
                walk_tf(ch_pid, nid, w_pos, w_scl, w_rot_z, active, cur_cam, cur_usage, cur_delay_v, depth + 1)

    for rtf in root_tfs:
        walk_tf(rtf, -1, (0.0, 0.0, 0.0), (1.0, 1.0, 1.0), 0.0, True, 0, 0, 0.0, 0)

    # Helper: resolve relative CRC32 path hashes under any Animator root nid
    def _build_rel_hash_map(root_nid: int) -> Dict[int, int]:
        hmap: Dict[int, int] = {0: root_nid}
        def _dfs(cur: int, prefix: str) -> None:
            for ch in nid_children.get(cur, []):
                nm = scene_nodes[ch]["n"]
                rp = f"{prefix}/{nm}" if prefix else nm
                h = zlib.crc32(rp.encode("utf-8")) & 0xFFFFFFFF
                if h not in hmap:
                    hmap[h] = ch
                _dfs(ch, rp)
        _dfs(root_nid, "")
        return hmap

    def _decode_one_clip(clip_pid: int, root_nid: int, clip_delay_v: float) -> Optional[dict]:
        entry = objs.get(clip_pid)
        if not entry or entry[0] != 74:
            return None
        val = entry[2]
        mc = val.get("m_MuscleClip", {})
        stop_t = _r3(mc.get("m_StopTime", 0.0))
        if clip_delay_v + stop_t > max_duration:
            max_duration_box[0] = max(max_duration_box[0], clip_delay_v + stop_t)
        clip_data = mc.get("m_Clip", {}).get("data", {})
        sc = clip_data.get("m_StreamedClip", {})
        dc = clip_data.get("m_DenseClip", {})
        cc = clip_data.get("m_ConstantClip", {})

        sc_count = int(sc.get("curveCount", 0) or 0)
        dc_count = int(dc.get("m_CurveCount", 0) or 0)
        curves = _decode_streamed_clip(sc)
        if dc_count > 0:
            curves.update(_decode_dense_clip(dc, sc_count))
        const_arr = cc.get("data") or []
        const_base = sc_count + dc_count
        for ci, cv in enumerate(const_arr):
            if (const_base + ci) not in curves:
                curves[const_base + ci] = [(0.0, _r3(float(cv)))]

        cbc = val.get("m_ClipBindingConstant", {})
        gb = cbc.get("genericBindings", [])
        pptr_map = cbc.get("pptrCurveMapping", [])

        hmap = _build_rel_hash_map(root_nid) if root_nid >= 0 else {}
        tracks: List[dict] = []
        pptr_sprites: List[dict] = []
        sprite_idx_map: Dict[Tuple[int, int], int] = {}

        cidx = 0
        for b in gb:
            ph = int(b.get("path", 0))
            attr_id = int(b.get("attribute", 0))
            tid = int(b.get("typeID", 0))
            ctype = int(b.get("customType", 0))
            is_pptr = int(b.get("isPPtrCurve", 0))
            dim = 3 if attr_id in (1, 3, 4) else (4 if attr_id == 2 else 1)

            target_nid = hmap.get(ph, -1)
            aname = _resolve_anim_attr(attr_id, ctype, is_pptr, tid)

            if target_nid >= 0:
                if attr_id == 1:  # m_LocalPosition (x, y, z)
                    cx = curves.get(cidx, [])
                    cy = curves.get(cidx + 1, [])
                    ts = sorted({t for t, _ in cx} | {t for t, _ in cy})
                    if ts:
                        pts = [(t, _sample_curve_val(cx, t), _sample_curve_val(cy, t)) for t in ts]
                        tracks.append({"nid": target_nid, "prop": "pos", "k": _downsample_keyframes(pts, 28)})
                elif attr_id == 3:  # m_LocalScale (x, y, z)
                    cx = curves.get(cidx, [])
                    cy = curves.get(cidx + 1, [])
                    ts = sorted({t for t, _ in cx} | {t for t, _ in cy})
                    if ts:
                        pts = [(t, _sample_curve_val(cx, t), _sample_curve_val(cy, t)) for t in ts]
                        tracks.append({"nid": target_nid, "prop": "scale", "k": _downsample_keyframes(pts, 24)})
                elif attr_id == 4:  # localEulerAnglesRaw (x, y, z deg)
                    cz = curves.get(cidx + 2, [])
                    if cz:
                        tracks.append({"nid": target_nid, "prop": "rot_z", "k": _downsample_keyframes(cz, 24)})
                elif attr_id == 2:  # m_LocalRotation (quat x,y,z,w -> rot_z deg)
                    qx = curves.get(cidx, [])
                    qy = curves.get(cidx + 1, [])
                    qz = curves.get(cidx + 2, [])
                    qw = curves.get(cidx + 3, [])
                    ts = sorted({t for t, _ in qx} | {t for t, _ in qy} | {t for t, _ in qz} | {t for t, _ in qw})
                    if ts:
                        pts = []
                        for t in ts:
                            q = {
                                "x": _sample_curve_val(qx, t),
                                "y": _sample_curve_val(qy, t),
                                "z": _sample_curve_val(qz, t),
                                "w": _sample_curve_val(qw, t),
                            }
                            pts.append((t, _quat_to_euler_z_deg(q)))
                        tracks.append({"nid": target_nid, "prop": "rot_z", "k": _downsample_keyframes(pts, 24)})
                elif is_pptr and tid == 212 and pptr_map:
                    c0 = curves.get(cidx, [])
                    if c0:
                        s_keys = []
                        for t, raw_idx in c0:
                            idx_i = int(round(raw_idx))
                            if 0 <= idx_i < len(pptr_map):
                                pp = pptr_map[idx_i]
                                fid, spid = pp.get("m_FileID", 0), pp.get("m_PathID", 0)
                                if ext_kind.get(fid) == "tex" and spid in sprite_map:
                                    skey = (fid, spid)
                                    if skey not in sprite_idx_map:
                                        sp_obj = sprite_map[spid]
                                        if sp_obj["tex_file"]:
                                            textures_used.add(sp_obj["tex_file"])
                                        sprite_idx_map[skey] = len(pptr_sprites)
                                        pptr_sprites.append({
                                            "t": sp_obj["tex_file"],
                                            "tw": sp_obj["tex_w"],
                                            "th": sp_obj["tex_h"],
                                            "r": sp_obj["rect"],
                                        })
                                    s_keys.append([_r3(t), sprite_idx_map[skey]])
                        if s_keys:
                            tracks.append({"nid": target_nid, "prop": "sprite", "k": s_keys[:48]})
                else:
                    c0 = curves.get(cidx, [])
                    if c0:
                        prop_alias = {
                            "m_IsActive": "active",
                            "m_Color.r": "col_r",
                            "m_Color.g": "col_g",
                            "m_Color.b": "col_b",
                            "m_Color.a": "col_a",
                            "m_FlipX": "flip_x",
                            "EmissionModule.rateOverTime.scalar": "rate",
                            "InitialModule.startColor.maxColor.r": "p_r",
                            "InitialModule.startColor.maxColor.g": "p_g",
                            "InitialModule.startColor.maxColor.b": "p_b",
                            "InitialModule.startColor.maxColor.a": "p_alpha",
                            "simulationSpeed": "sim_spd",
                            "mat._BaseOffsetX": "uv_ox",
                            "mat._BaseOffsetY": "uv_oy",
                            "mat._MOffsetX": "mox",
                            "mat._MOffsetY": "moy",
                            "mat._AEmission": "emis",
                            "mat._DissolveOffset": "dis_off",
                            "mat._Color.r": "col_r",
                            "mat._Color.g": "col_g",
                            "mat._Color.b": "col_b",
                            "mat._Color.a": "col_a",
                        }.get(aname)
                        if prop_alias:
                            tracks.append({"nid": target_nid, "prop": prop_alias, "k": _downsample_keyframes(c0, 24)})
            cidx += dim

        out_clip: Dict[str, Any] = {
            "name": val.get("m_Name", ""),
            "root_nid": root_nid,
            "delay_view": clip_delay_v,
            "stop_time": stop_t,
            "binding_count": len(gb),
            "tracks": tracks,
        }
        if pptr_sprites:
            out_clip["sprites"] = pptr_sprites
        return out_clip

    max_duration_box = [max_duration]
    anim_clips: List[dict] = []
    decoded_pairs: set = set()
    for root_nid, clip_pid, clip_dv in animator_bindings:
        key = (root_nid, clip_pid)
        if key in decoded_pairs:
            continue
        decoded_pairs.add(key)
        dc = _decode_one_clip(clip_pid, root_nid, clip_dv)
        if dc:
            anim_clips.append(dc)
    # Fallback: capture any AnimationClip not referenced by an Animator under root
    used_clip_pids = {cp for _, cp in decoded_pairs}
    for pid, (cid, _nc, _val) in objs.items():
        if cid == 74 and pid not in used_clip_pids:
            dc = _decode_one_clip(pid, 0 if scene_nodes else -1, 0.0)
            if dc:
                anim_clips.append(dc)

    max_duration = max_duration_box[0]

    # Prune scene_nodes to only nodes referenced by layers, trails, animation tracks, or their ancestors
    keep_nids: set = set()
    def _mark_ancestors(nid: int) -> None:
        cur = nid
        while cur >= 0 and cur not in keep_nids:
            keep_nids.add(cur)
            cur = scene_nodes[cur]["p"]

    for pl in particle_layers:
        _mark_ancestors(pl["nid"])
    for sl in sprite_layers:
        _mark_ancestors(sl["nid"])
    for tl in trail_layers:
        _mark_ancestors(tl["nid"])
    for ac in anim_clips:
        for tr in ac.get("tracks", []):
            _mark_ancestors(tr["nid"])

    compact_nodes = [scene_nodes[i] for i in sorted(keep_nids)]

    # Phase 17: Resolve SubModule (Sub-Emitter) ParticleSystem PathIDs -> target nid & mark sub-targets!
    ps_pid_to_nid: Dict[int, int] = {pl["_ps_pid"]: pl["nid"] for pl in particle_layers if "_ps_pid" in pl}
    sub_target_nids: set = set()
    for pl in particle_layers:
        resolved_subs = []
        for sr in pl.pop("_sub_refs", []):
            tnid = ps_pid_to_nid.get(sr["ps_pid"])
            if tnid is not None and tnid != pl["nid"]:
                resolved_subs.append({"nid": tnid, "type": sr["type"], "prob": sr["prob"]})
                sub_target_nids.add(tnid)
        pl.pop("_ps_pid", None)
        if resolved_subs:
            pl["sub_emitters"] = resolved_subs
    for pl in particle_layers:
        if pl["nid"] in sub_target_nids:
            pl["is_sub_target"] = True

    # Sort layers by sorting_order then original order
    particle_layers.sort(key=lambda x: x["sorting_order"])
    sprite_layers.sort(key=lambda x: x["sorting_order"])
    trail_layers.sort(key=lambda x: x["sorting_order"])

    return {
        "asset_name": asset_name,
        "effect_ids": csv_meta.get("ids", []),
        "position_type": csv_meta.get("position_type", 0),
        "display_type": csv_meta.get("display_type", 0),
        "se_asset_id": csv_meta.get("se_asset_id", 0),
        "se_asset_id_2": csv_meta.get("se_asset_id_2", 0),
        "critical_se_asset_id": csv_meta.get("critical_se_asset_id", 0),
        "duration": _r3(min(max_duration, 10.0) if max_duration > 0 else 1.2),
        "prefab_roots": prefab_roots,
        "nodes": compact_nodes,
        "screen_fx": screen_fx,
        "anim_clips": anim_clips,
        "sprite_layers": sprite_layers,
        "trail_layers": trail_layers,
        "particle_layers": particle_layers,
        "textures": sorted(textures_used),
    }


def extract_all_vfx(apk_path: Path, csv_path: Path, out_dir: Path) -> dict:
    t0 = time.time()
    effects_dir = out_dir / "effects"
    effects_dir.mkdir(parents=True, exist_ok=True)

    # Load battle_effect_asset.csv
    rows_by_asset: Dict[str, dict] = {}
    id_to_asset: Dict[int, dict] = {}
    with open(csv_path, encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            aname = row["asset_name"].strip()
            if not aname:
                continue
            eid = int(row["id"])
            key = aname.lower()
            entry = rows_by_asset.setdefault(
                key,
                {
                    "canonical_name": aname,
                    "ids": [],
                    "position_type": int(row["position_type"] or 0),
                    "display_type": int(row["display_type"] or 0),
                    "se_asset_id": int(row["se_asset_id"] or 0),
                    "se_asset_id_2": int(row["se_asset_id_2"] or 0),
                    "critical_se_asset_id": int(row["critical_se_asset_id"] or 0),
                },
            )
            entry["ids"].append(eid)
            id_to_asset[eid] = {
                "id": eid,
                "asset_name": key,
                "canonical_name": aname,
                "position_type": int(row["position_type"] or 0),
                "display_type": int(row["display_type"] or 0),
                "se_asset_id": int(row["se_asset_id"] or 0),
                "se_asset_id_2": int(row["se_asset_id_2"] or 0),
                "critical_se_asset_id": int(row["critical_se_asset_id"] or 0),
            }

    with zipfile.ZipFile(apk_path, "r") as zf:
        shader_map, tex_map, sprite_map, mesh_map = _build_global_asset_indices(zf)
        all_bundles = [n for n in zf.namelist() if n.startswith("assets/assetpack/") and n.endswith(".bundle")]
        bundle_by_prefix: Dict[str, str] = {}
        for bn in all_bundles:
            stem = Path(bn).name.lower()
            if "_assets_all_" in stem:
                prefix = stem.split("_assets_all_")[0]
                bundle_by_prefix[prefix] = bn

        catalog_effects: Dict[str, dict] = {}
        total_ps = 0
        total_spr = 0
        total_trails = 0
        total_sfx = 0
        total_clips = 0
        total_anim_tracks = 0
        total_size3d = 0
        total_scrolling = 0
        total_clamp_vel = 0
        total_noise = 0
        total_p_trail = 0
        total_force = 0
        total_sub_emit = 0
        total_dissolve = 0
        total_mask = 0
        total_alpha_edge = 0
        total_cutoff = 0
        total_pixelate = 0
        total_tile = 0
        total_noise_shader = 0
        total_polar = 0
        total_alpha_red = 0
        total_mesh_ps = 0
        total_hollow_ring = 0
        total_partial_arc = 0
        total_world_space = 0
        all_textures: Counter = Counter()
        blend_counts: Counter = Counter()
        missing_bundles: List[str] = []

        for key in sorted(rows_by_asset):
            meta = rows_by_asset[key]
            bn = bundle_by_prefix.get(key)
            if not bn:
                missing_bundles.append(key)
                continue
            data = extract_single_vfx_bundle(
                zf.read(bn),
                asset_name=key,
                csv_meta=meta,
                shader_map=shader_map,
                tex_map=tex_map,
                sprite_map=sprite_map,
                mesh_map=mesh_map,
            )
            (effects_dir / f"{key}.json").write_text(
                json.dumps(data, ensure_ascii=False, separators=(",", ":")),
                encoding="utf-8",
            )
            total_ps += len(data["particle_layers"])
            total_spr += len(data["sprite_layers"])
            total_trails += len(data.get("trail_layers", []))
            total_sfx += len(data["screen_fx"])
            total_clips += len(data["anim_clips"])
            total_anim_tracks += sum(len(ac.get("tracks", [])) for ac in data["anim_clips"])
            for t in data["textures"]:
                all_textures[t] += 1
            for pl in data["particle_layers"]:
                blend_counts[pl["material"]["blend"]] += 1
                if pl.get("size3d"):
                    total_size3d += 1
                sc = pl["material"].get("scroll", [0.0, 0.0])
                if abs(sc[0]) > 1e-4 or abs(sc[1]) > 1e-4:
                    total_scrolling += 1
                if pl.get("clamp_vel"):
                    total_clamp_vel += 1
                if pl.get("noise"):
                    total_noise += 1
                if pl.get("p_trail"):
                    total_p_trail += 1
                if pl.get("force"):
                    total_force += 1
                if pl.get("sub_emitters"):
                    total_sub_emit += 1
                if pl["material"].get("dissolve"):
                    total_dissolve += 1
                if pl["material"].get("use_mask"):
                    total_mask += 1
                if pl["material"].get("alpha_edge"):
                    total_alpha_edge += 1
                if pl["material"].get("cutoff"):
                    total_cutoff += 1
                if pl["material"].get("pixelate"):
                    total_pixelate += 1
                if pl["material"].get("use_noise"):
                    total_noise_shader += 1
                if pl["material"].get("polar"):
                    total_polar += 1
                if pl["material"].get("alpha_reduction"):
                    total_alpha_red += 1
                if pl.get("render_mode") == 4:
                    total_mesh_ps += 1
                if pl.get("world_space"):
                    total_world_space += 1
                shp = pl.get("shape", {})
                if shp.get("enabled"):
                    if shp.get("thick", 1.0) < 0.99:
                        total_hollow_ring += 1
                    if 0 < shp.get("arc", 360.0) < 359.0:
                        total_partial_arc += 1
                tl_uv = pl["material"].get("tile", [1.0, 1.0])
                if abs(tl_uv[0] - 1.0) > 1e-2 or abs(tl_uv[1] - 1.0) > 1e-2:
                    total_tile += 1

            catalog_effects[key] = {
                "canonical_name": meta["canonical_name"],
                "effect_ids": meta["ids"],
                "position_type": meta["position_type"],
                "display_type": meta["display_type"],
                "se_asset_id": meta["se_asset_id"],
                "duration": data["duration"],
                "particle_layer_count": len(data["particle_layers"]),
                "sprite_layer_count": len(data["sprite_layers"]),
                "trail_layer_count": len(data.get("trail_layers", [])),
                "screen_fx_count": len(data["screen_fx"]),
                "anim_clip_count": len(data["anim_clips"]),
                "anim_track_count": sum(len(ac.get("tracks", [])) for ac in data["anim_clips"]),
                "textures": data["textures"],
                "has_summon_sprite": any(
                    (sl.get("texture", "").startswith("MN_FF5_") or "FF5_" in sl.get("texture", ""))
                    for sl in data["sprite_layers"]
                ),
            }

        # Phase 15 + 16: Also extract ALL remaining 133 event/field `ef_*.bundle` files (472/472 = 100% of APK ef_*!)
        extra_dir = out_dir / "effects_extra"
        extra_dir.mkdir(parents=True, exist_ok=True)
        extra_effects: Dict[str, dict] = {}
        extra_trails = 0
        extra_tracks = 0
        for prefix in sorted(bundle_by_prefix):
            if not prefix.startswith("ef_") or prefix in rows_by_asset:
                continue
            bn = bundle_by_prefix[prefix]
            try:
                data = extract_single_vfx_bundle(
                    zf.read(bn),
                    asset_name=prefix,
                    csv_meta={"ids": [], "canonical_name": prefix, "position_type": 0, "display_type": 0, "se_asset_id": 0, "se_asset_id_2": 0, "critical_se_asset_id": 0},
                    shader_map=shader_map,
                    tex_map=tex_map,
                    sprite_map=sprite_map,
                    mesh_map=mesh_map,
                )
                (extra_dir / f"{prefix}.json").write_text(
                    json.dumps(data, ensure_ascii=False, separators=(",", ":")),
                    encoding="utf-8",
                )
                et = len(data.get("trail_layers", []))
                ea = sum(len(ac.get("tracks", [])) for ac in data["anim_clips"])
                extra_trails += et
                extra_tracks += ea
                extra_effects[prefix] = {
                    "duration": data["duration"],
                    "particle_layer_count": len(data["particle_layers"]),
                    "sprite_layer_count": len(data["sprite_layers"]),
                    "trail_layer_count": et,
                    "screen_fx_count": len(data["screen_fx"]),
                    "anim_clip_count": len(data["anim_clips"]),
                    "anim_track_count": ea,
                    "textures": data["textures"],
                }
            except Exception as exc:
                extra_effects[prefix] = {"error": str(exc)}

        # Phase 19: Extract ALL 6 authentic encount_*.bundle Unity VFXs + decode their embedded textures + condition_effect PNGs!
        encount_dir = out_dir / "effects_encount"
        encount_dir.mkdir(parents=True, exist_ok=True)
        vfx_tex_png_dir = out_dir.parent / "assets" / "effects" / "effects_textures_png"
        encount_effects: Dict[str, dict] = {}
        encount_tracks = 0
        for prefix in sorted(bundle_by_prefix):
            if not prefix.startswith("encount_"):
                continue
            bn = bundle_by_prefix[prefix]
            try:
                data = extract_single_vfx_bundle(
                    zf.read(bn),
                    asset_name=prefix,
                    csv_meta={"ids": [], "canonical_name": prefix, "position_type": 8, "display_type": 1, "se_asset_id": 13, "se_asset_id_2": 0, "critical_se_asset_id": 0},
                    shader_map=shader_map,
                    tex_map=tex_map,
                    sprite_map=sprite_map,
                    mesh_map=mesh_map,
                    local_tex_out_dir=vfx_tex_png_dir,
                )
                (encount_dir / f"{prefix}.json").write_text(
                    json.dumps(data, ensure_ascii=False, separators=(",", ":")),
                    encoding="utf-8",
                )
                ea = sum(len(ac.get("tracks", [])) for ac in data["anim_clips"])
                encount_tracks += ea
                encount_effects[prefix] = {
                    "duration": data["duration"],
                    "particle_layer_count": len(data["particle_layers"]),
                    "sprite_layer_count": len(data["sprite_layers"]),
                    "anim_clip_count": len(data["anim_clips"]),
                    "anim_track_count": ea,
                    "textures": data["textures"],
                }
            except Exception as exc:
                encount_effects[prefix] = {"error": str(exc)}

        # Decode authentic condition_effect_assets_all status PNGs (Blind, Poison, Venom)!
        condition_pngs: List[str] = []
        cond_bn = bundle_by_prefix.get("condition_effect")
        if cond_bn:
            st_c, nodes_c = ufs.decompress_unityfs(zf.read(cond_bn))
            cab_c = st_c[nodes_c[0].offset : nodes_c[0].offset + nodes_c[0].size]
            ctex_map, _ = _decode_bundle_textures_to_png(st_c, nodes_c, cab_c, vfx_tex_png_dir)
            condition_pngs = sorted(v["file"] for v in ctex_map.values())

    elapsed = round(time.time() - t0, 2)
    summary = {
        "schema": "ff5_vfx_choreography_v6",
        "source_apk": apk_path.name,
        "csv_rows": len(id_to_asset),
        "unique_effects_extracted": len(catalog_effects),
        "extra_event_effects_extracted": len(extra_effects),
        "total_ef_bundles_extracted": len(catalog_effects) + len(extra_effects),
        "encount_effects_extracted": len(encount_effects),
        "total_vfx_bundles_extracted": len(catalog_effects) + len(extra_effects) + len(encount_effects),
        "condition_effect_pngs": condition_pngs,
        "indexed_effect_meshes": len(mesh_map),
        "missing_bundles": missing_bundles,
        "total_particle_layers": total_ps,
        "total_sprite_layers": total_spr,
        "total_trail_layers": total_trails + extra_trails,
        "total_screen_fx": total_sfx,
        "total_anim_clips": total_clips + sum(e.get("anim_clip_count", 0) for e in extra_effects.values() if isinstance(e, dict)) + sum(e.get("anim_clip_count", 0) for e in encount_effects.values() if isinstance(e, dict)),
        "total_anim_tracks": total_anim_tracks + extra_tracks + encount_tracks,
        "total_size3d_layers": total_size3d,
        "total_scrolling_layers": total_scrolling,
        "total_clamp_vel_layers": total_clamp_vel,
        "total_noise_layers": total_noise,
        "total_p_trail_layers": total_p_trail,
        "total_force_layers": total_force,
        "total_sub_emitter_layers": total_sub_emit,
        "total_dissolve_layers": total_dissolve,
        "total_mask_layers": total_mask,
        "total_alpha_edge_layers": total_alpha_edge,
        "total_cutoff_layers": total_cutoff,
        "total_pixelate_layers": total_pixelate,
        "total_tile_layers": total_tile,
        "total_noise_shader_layers": total_noise_shader,
        "total_polar_layers": total_polar,
        "total_alpha_red_layers": total_alpha_red,
        "total_mesh_particle_layers": total_mesh_ps,
        "total_hollow_ring_layers": total_hollow_ring,
        "total_partial_arc_layers": total_partial_arc,
        "total_world_space_layers": total_world_space,
        "unique_textures_referenced": len(all_textures),
        "blend_modes": dict(blend_counts),
        "top_textures": all_textures.most_common(25),
        "elapsed_sec": elapsed,
        "id_to_asset": {str(k): v for k, v in sorted(id_to_asset.items())},
        "effects": catalog_effects,
        "extra_effects": extra_effects,
        "encount_effects": encount_effects,
    }
    (out_dir / "vfx_catalog.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return summary


def main() -> None:
    ap = argparse.ArgumentParser(description="Extract all FF5 Pixel Remaster VFX choreographies (v6).")
    ap.add_argument("--apk", default=ufs.DEFAULT_APK_PATH)
    ap.add_argument("--csv", default=str(DEFAULT_CSV_PATH))
    ap.add_argument("--out", default=str(DEFAULT_OUT_DIR))
    args = ap.parse_args()

    res = extract_all_vfx(Path(args.apk), Path(args.csv), Path(args.out))
    print(f"[extract_vfx] Done in {res['elapsed_sec']}s (schema={res['schema']}):")
    print(f"  Effects extracted : {res['unique_effects_extracted']} battle + {res['extra_event_effects_extracted']} event + {res['encount_effects_extracted']} encount = {res['total_vfx_bundles_extracted']}/478 (missing={len(res['missing_bundles'])})")
    print(f"  Particle layers   : {res['total_particle_layers']} (meshes={res['total_mesh_particle_layers']}/{res['indexed_effect_meshes']}idx, worldSpace={res['total_world_space_layers']}, ring={res['total_hollow_ring_layers']}, arc={res['total_partial_arc_layers']}, noiseShader={res['total_noise_shader_layers']}, polar={res['total_polar_layers']}, alphaRed={res['total_alpha_red_layers']})")
    print(f"  Sprite / Trail    : {res['total_sprite_layers']} sprites, {res['total_trail_layers']} TrailRenderers | conditionPNGs={res['condition_effect_pngs']}")
    print(f"  Screen FX         : {res['total_screen_fx']}")
    print(f"  AnimationClips    : {res['total_anim_clips']} clips, {res['total_anim_tracks']} decoded keyframe tracks!")
    print(f"  Textures used     : {res['unique_textures_referenced']} unique PNGs")
    print(f"  Blend modes       : {res['blend_modes']}")


if __name__ == "__main__":
    main()
