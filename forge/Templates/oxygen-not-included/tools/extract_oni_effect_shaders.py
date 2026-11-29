#!/usr/bin/env python3
"""
Reverse-engineering extractor for Oxygen Not Included (C:/Temp/Oxygen)
Effect Shaders, Material Parameters, GLSL Subprograms & Shader FX Textures.

Reads C:/Temp/Oxygen/OxygenNotIncluded_Data (read-only) and emits:
  - data/effect_shaders_extracted.txt (compact JSON for Godot 4.7.2 Web WASM)
"""

import base64
import io
import json
import math
import os
import re
import struct
import sys
from datetime import datetime, timezone

import numpy as np
from PIL import Image

from extract_oni_media import align4, decode_dxt1, decode_dxt5, read_cstr

DATA_DIR = r"C:\Temp\Oxygen\OxygenNotIncluded_Data"
OUT_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "data",
    "effect_shaders_extracted.txt",
)

# Exact Klei effect textures to extract from sharedassets2.assets & sharedassets0.assets
# Tuple: (asset_file, tex_name, key, target_w, target_h, fmt_out)
EFFECT_TEXTURE_SPECS = [
    ("sharedassets2.assets", "gasSteam01", "gas_detail", 128, 128, "webp"),
    ("sharedassets2.assets", "skullgas", "bad_gas", 128, 128, "webp"),
    ("sharedassets2.assets", "bubbles", "liquid_bubbles", 128, 128, "webp"),
    ("sharedassets2.assets", "lightcone", "light_cone", 128, 64, "webp"),
    ("sharedassets2.assets", "lightrays", "light_rays", 128, 128, "webp"),
    ("sharedassets2.assets", "Stars", "stars_night", 128, 128, "webp"),
    ("sharedassets2.assets", "traveling_stars", "stars_travel", 128, 128, "webp"),
    ("sharedassets2.assets", "space_ceres01", "aurora_0", 128, 128, "webp"),
    ("sharedassets2.assets", "space_ceres02", "aurora_1", 128, 128, "webp"),
    ("sharedassets2.assets", "utilities_gas_ball", "conduit_ball", 64, 32, "png"),
    ("sharedassets2.assets", "water_drip", "falling_water", 64, 64, "png"),
    ("sharedassets2.assets", "cc_day_desat", "lut_day", 256, 16, "png"),
    ("sharedassets2.assets", "cc_night", "lut_night", 256, 16, "png"),
    ("sharedassets0.assets", "smoke_trail", "smoke_trail", 160, 32, "webp"),
    ("sharedassets0.assets", "sparkle", "sparkle_strip", 128, 32, "png"),
    ("sharedassets0.assets", "normal_metal", "normal_noise", 128, 128, "webp"),
    ("sharedassets0.assets", "tiles_mesh_spec", "mesh_spec", 128, 128, "png"),
    ("sharedassets0.assets", "jetsuit_thruster_glow_fx_0", "thruster_glow", 128, 64, "png"),
    ("sharedassets0.assets", "tiles_gasmembrane", "autotile_airflow", 192, 192, "png"),
    ("sharedassets0.assets", "tiles_mesh", "autotile_mesh", 192, 192, "png"),
    ("sharedassets0.assets", "tiles_carpet", "autotile_carpet", 192, 192, "webp"),
    ("sharedassets0.assets", "tiles_plastic", "autotile_plastic", 192, 192, "webp"),
    ("sharedassets0.assets", "Demolior_final_whole", "demolior_body", 128, 128, "webp"),
    ("sharedassets0.assets", "Demolior_light_rays", "demolior_rays", 128, 128, "webp"),
    ("sharedassets0.assets", "missile_sparkle_fx", "missile_sparkle", 64, 32, "png"),
    ("sharedassets0.assets", "walls_insulation", "wall_insulation", 128, 128, "webp"),
    ("sharedassets0.assets", "laser_long_0", "laser_beam", 128, 32, "png"),
    ("sharedassets0.assets", "nuclear_waste_barrel_fx_0", "nuclear_glow", 128, 128, "webp"),
    ("sharedassets0.assets", "ceres_debris_field", "ceres_debris", 128, 128, "webp"),
    ("sharedassets0.assets", "normal_diamond", "diamond_normal", 128, 128, "webp"),
    ("sharedassets0.assets", "burner_flame_fx_0", "burner_flame", 128, 128, "webp"),
    ("sharedassets0.assets", "dream_tear_swirly_0", "portal_swirl", 128, 64, "webp"),
    ("sharedassets0.assets", "building_upgrade_fx_0", "tuneup_spark", 64, 128, "webp"),
    ("sharedassets0.assets", "sparks_radial_build_0", "cryo_spark", 128, 64, "png"),
    ("sharedassets0.assets", "temporal_tear_closed", "tear_vortex", 128, 128, "webp"),
    ("sharedassets0.assets", "projectile_fx_0", "hep_projectile", 128, 64, "webp"),
    ("sharedassets0.assets", "fiery_fx_0", "campfire_ember", 128, 128, "webp"),
    ("sharedassets0.assets", "polluted_oxygen_bubble_fx_0", "sublim_bubble", 128, 64, "webp"),
]

TARGET_MATERIALS = {
    "Water",
    "NorthernLights",
    "Stars_Surface",
    "Stars_Space",
    "Stars_Orbit",
    "GasTest",
    "bubbles",
    "fallingWater",
    "gasFlowVis",
    "liquidFlowVis",
    "LightBuffer",
    "LightCircle",
    "LightCone",
    "DebugSimDiseaseOverlay",
    "DebugSimHeatOverlay",
    "BackWallArray",
    "LargeImpactorFragments",
    "hearts_fx",
    "meteorshowerparticle",
    "matLiquid",
    "tiles_solid",
    "BGPlanet",
    "Sparkle",
    "pollinated_fx",
    "VistaParallax_light",
}

TARGET_SHADERS = [
    ("sharedassets0.assets", 2756, "Klei/PostFX/LightBufferCompositor", "oni_light_compositor.gdshader + oni_bloom_lights.gdshader + oni_biome_fx.gdshader"),
    ("sharedassets0.assets", 2788, "Klei/PostFX/BloomComposite", "oni_bloom_lights.gdshader"),
    ("sharedassets0.assets", 2810, "Klei/PostFX/BloomMask", "oni_bloom_lights.gdshader"),
    ("sharedassets0.assets", 2792, "Klei/PostFX/Blur", "oni_bloom_lights.gdshader"),
    ("sharedassets0.assets", 2799, "Klei/NorthernLights", "oni_space_sky.gdshader"),
    ("sharedassets0.assets", 2766, "Klei/Stars", "oni_space_sky.gdshader"),
    ("sharedassets0.assets", 2765, "Klei/GasTest", "oni_gas_volume.gdshader"),
    ("sharedassets0.assets", 2772, "Klei/Liquid", "oni_water_surface.gdshader"),
    ("sharedassets0.assets", 2790, "Klei/FallingWater", "oni_water_surface.gdshader + oni_bloomed_particles.gdshader"),
    ("sharedassets0.assets", 2808, "Klei/Bubbles", "oni_water_surface.gdshader + oni_bloomed_particles.gdshader"),
    ("sharedassets0.assets", 2800, "Klei/Stipple", "oni_overlay_fx.gdshader"),
    ("sharedassets0.assets", 2818, "Klei/BloomedParticleShader", "oni_bloomed_particles.gdshader"),
    ("sharedassets0.assets", 2798, "Klei/ConduitBall", "oni_conduit_flow.gdshader + oni_bloomed_particles.gdshader"),
    ("sharedassets0.assets", 2764, "Klei/PostFX/ScannerNetwork", "oni_overlay_fx.gdshader"),
    ("sharedassets0.assets", 2773, "Klei/PostFX/SkyVisibility", "oni_overlay_fx.gdshader"),
    ("sharedassets0.assets", 2796, "Klei/PostFX/FogOfWar", "oni_light_compositor.gdshader"),
    ("sharedassets0.assets", 2770, "Klei/PostFX/GridCompositor", "oni_gas_volume.gdshader"),
    ("sharedassets0.assets", 2786, "Klei/PostFX/LightBufferShadowed", "oni_bloom_lights.gdshader"),
    ("sharedassets0.assets", 2769, "Klei/BatchedAnimationShine", "oni_tile_surface.gdshader + oni_biome_fx.gdshader"),
    ("sharedassets0.assets", 2803, "Klei/Flow", "oni_gas_volume.gdshader"),
    ("sharedassets0.assets", 2797, "Klei/Area Visualizer", "oni_area_visualizer.gdshader"),
    ("sharedassets0.assets", 2760, "Klei/BuildingCell", "oni_area_visualizer.gdshader"),
    ("sharedassets0.assets", 2785, "Klei/BackWallArray", "oni_backwall_array.gdshader"),
    ("sharedassets0.assets", 2762, "Klei/BatchedAnimationPstTemperature", "oni_tile_surface.gdshader"),
    ("sharedassets0.assets", 2767, "Klei/RocketPath", "main.gd OniStarmapCanvas + oni_area_visualizer.gdshader"),
    ("sharedassets0.assets", 2801, "Klei/PostFX/RocketLaunchCondition", "oni_area_visualizer.gdshader"),
    ("sharedassets0.assets", 2758, "Klei/Substance", "oni_dig_damage.gdshader + oni_tile_surface.gdshader"),
    ("sharedassets0.assets", 2787, "Klei/TiledBlock", "oni_dig_damage.gdshader"),
    ("sharedassets0.assets", 2806, "Klei/BatchedAnimation", "oni_dig_damage.gdshader"),
    ("sharedassets0.assets", 2794, "Klei/LiquidSubstance", "oni_water_surface.gdshader"),
    ("sharedassets0.assets", 2757, "Klei/StatusItem", "oni_renderer.gd status badge"),
    ("sharedassets0.assets", 2802, "Klei/Prioritizable", "oni_renderer.gd priority badge"),
    ("sharedassets0.assets", 2804, "Klei/PostFX/SimDebugViewCompositor", "oni_conduit_flow.gdshader"),
    ("sharedassets0.assets", 2782, "Klei/PostFX/Range", "oni_conduit_flow.gdshader + oni_area_visualizer.gdshader"),
    ("sharedassets0.assets", 2775, "Klei/DLC4/LargeImpactorCometShader", "oni_impactor_fx.gdshader"),
    ("sharedassets0.assets", 2759, "Klei/DLC4/DemoliorBackground", "oni_impactor_fx.gdshader"),
    ("sharedassets0.assets", 2761, "Klei/PostFX/LargeImpactorVisualizerShader", "oni_impactor_fx.gdshader"),
    ("sharedassets0.assets", 2809, "Klei/LargeImpactorFragments", "oni_impactor_fx.gdshader"),
    ("sharedassets0.assets", 2813, "Klei/BatchedAnimationHuman", "oni_vitality_aura.gdshader"),
    ("sharedassets0.assets", 2815, "Klei/LerpEffect", "oni_vitality_aura.gdshader"),
    ("sharedassets0.assets", 2783, "Klei/PostFX/HueSaturation", "oni_vitality_aura.gdshader + oni_atmosphere_fx.gdshader"),
    ("sharedassets0.assets", 2795, "Klei/TiledWall", "oni_backwall_array.gdshader"),
    ("sharedassets0.assets", 2817, "Klei/PostFX/ClusterCoverPostFX", "oni_space_sky.gdshader"),
    ("sharedassets0.assets", 2793, "Klei/Lightbuffer", "oni_light_compositor.gdshader"),
    ("sharedassets0.assets", 2763, "Klei/AnimationInvisible", "oni_holo_bridge_fx.gdshader"),
    ("sharedassets0.assets", 2814, "Klei/AnimationSimple", "oni_laser_nuclear_fx.gdshader + oni_reactor_hep_fx.gdshader"),
    ("sharedassets0.assets", 2774, "Klei/Biome/Unlit Transparent", "oni_holo_bridge_fx.gdshader + oni_campfire_mercury_fx.gdshader"),
    ("sharedassets0.assets", 2780, "Klei/PostFX/CameraRenderTexture", "oni_atmosphere_fx.gdshader"),
    ("sharedassets0.assets", 2784, "Klei/PostFX/Desaturate", "oni_holo_bridge_fx.gdshader"),
    ("sharedassets0.assets", 2777, "Klei/PostFX/Fill", "oni_overlay_fx.gdshader"),
    ("sharedassets0.assets", 2768, "Klei/PostFX/FullScreen", "oni_atmosphere_fx.gdshader"),
    ("sharedassets0.assets", 2791, "Klei/Sprite2DMask", "oni_laser_nuclear_fx.gdshader + oni_portal_tuneup_fx.gdshader + oni_reactor_hep_fx.gdshader"),
    ("sharedassets0.assets", 2778, "Klei/TexturePage", "oni_holo_bridge_fx.gdshader + oni_thermal_station_fx.gdshader + oni_campfire_mercury_fx.gdshader"),
    ("sharedassets0.assets", 2789, "Klei/Unlit Transparent", "oni_laser_nuclear_fx.gdshader + oni_thermal_station_fx.gdshader + oni_reactor_hep_fx.gdshader"),
    ("sharedassets2.assets", 84, "Hidden/BlurEffectConeTap", "oni_bloom_lights.gdshader"),
    ("sharedassets2.assets", 85, "Hidden/ColorCorrection3DLut", "oni_atmosphere_fx.gdshader"),
]


def load_asset_table(apath: str):
    with open(apath, "rb") as f:
        hdr = f.read(48)
        _, data_off, _ = struct.unpack(">QQQ", hdr[24:48])
        read_cstr(f)
        f.read(5)
        tcnt = struct.unpack("<i", f.read(4))[0]
        types = []
        for _ in range(tcnt):
            cid = struct.unpack("<i", f.read(4))[0]
            f.read(3)
            if cid == 114:
                f.read(16)
            f.read(16)
            types.append(cid)
        ocnt = struct.unpack("<i", f.read(4))[0]
        align4(f)
        objs = {}
        for _ in range(ocnt):
            pid = struct.unpack("<q", f.read(8))[0]
            boff = struct.unpack("<Q", f.read(8))[0]
            bsz = struct.unpack("<I", f.read(4))[0]
            tid = struct.unpack("<i", f.read(4))[0]
            cid = types[tid] if 0 <= tid < len(types) else -1
            objs[pid] = (boff, bsz, cid)
    return data_off, objs


def read_str_buf(buf: bytes, pos: int):
    if pos + 4 > len(buf):
        return None, pos
    ln = struct.unpack_from("<i", buf, pos)[0]
    pos += 4
    if ln < 0 or ln > 4096 or pos + ln > len(buf):
        return None, pos
    s = buf[pos : pos + ln].decode("utf-8", errors="replace")
    pos = (pos + ln + 3) & ~3
    return s, pos


def parse_texture2d_unity6(raw: bytes, data_dir: str):
    """Parse Unity 6 Texture2D including embedded image data and .resS StreamingInfo."""
    name, pos = read_str_buf(raw, 0)
    if name is None or pos + 28 > len(raw):
        return None
    pos += 4  # m_ForcedFallbackFormat(i4) — Wait: Unity 6 has m_ForcedFallbackFormat(4) + m_DownscaleFallback(1) + m_IsAlphaChannelOptional(1) + pad(2) OR 4 bytes total
    # Detect exact offset of (w, h, completeImageSize, mipsStripped, textureFormat)
    w = h = img_sz = mips_s = fmt = 0
    for shift in (0, 4):
        if pos + shift + 20 > len(raw):
            continue
        cw, ch, csz, cmip, cfmt = struct.unpack_from("<5i", raw, pos + shift)
        if 4 <= cw <= 8192 and 4 <= ch <= 8192 and cfmt in (1, 3, 4, 5, 10, 12, 25) and csz >= 0 and 0 <= cmip <= 16:
            w, h, img_sz, mips_s, fmt = cw, ch, csz, cmip, cfmt
            break
    if w == 0:
        return None

    pixels = None
    stream_path = ""
    ress_idx = raw.find(b".resS")
    if ress_idx > 0:
        for back in range(10, 64):
            cand = ress_idx + 5 - back
            if cand >= 16:
                plen = struct.unpack_from("<i", raw, cand - 4)[0]
                if plen == back:
                    stream_path = raw[cand : cand + plen].decode("ascii", "ignore")
                    s_off = struct.unpack_from("<Q", raw, cand - 16)[0]
                    s_sz = struct.unpack_from("<I", raw, cand - 8)[0]
                    rp = os.path.join(data_dir, stream_path)
                    if os.path.exists(rp) and s_sz > 0:
                        with open(rp, "rb") as rf:
                            rf.seek(s_off)
                            pixels = rf.read(s_sz)
                    break

    # Embedded image data (when not in .resS, e.g., cc_day_desat / cc_night / small textures)
    if pixels is None and img_sz > 0:
        # Find embedded byte array size prefix == img_sz
        target_bytes = struct.pack("<i", img_sz)
        idx = raw.find(target_bytes, pos + 20)
        if idx > 0 and idx + 4 + img_sz <= len(raw):
            pixels = raw[idx + 4 : idx + 4 + img_sz]

    return {
        "name": name,
        "width": w,
        "height": h,
        "format": fmt,
        "image_size": img_sz,
        "stream_path": stream_path,
        "pixels": pixels,
    }


def decode_rgba_image(info: dict):
    w, h, fmt, raw = info["width"], info["height"], info["format"], info["pixels"]
    if not raw or w <= 0 or h <= 0:
        return None
    if fmt == 10:
        rgba = decode_dxt1(raw, w, h)
    elif fmt == 12:
        rgba = decode_dxt5(raw, w, h)
    elif fmt == 4:
        need = w * h * 4
        if len(raw) < need:
            return None
        rgba = np.frombuffer(raw[:need], dtype=np.uint8).reshape(h, w, 4).copy()
    elif fmt == 3:
        need = w * h * 3
        if len(raw) < need:
            return None
        rgb = np.frombuffer(raw[:need], dtype=np.uint8).reshape(h, w, 3)
        rgba = np.concatenate([rgb, np.full((h, w, 1), 255, dtype=np.uint8)], axis=-1)
    elif fmt == 1:
        need = w * h
        if len(raw) < need:
            return None
        a = np.frombuffer(raw[:need], dtype=np.uint8).reshape(h, w, 1)
        rgba = np.concatenate([np.full((h, w, 3), 255, dtype=np.uint8), a], axis=-1)
    else:
        return None
    rgba = np.flipud(rgba)
    return Image.fromarray(rgba, mode="RGBA")


def parse_material_saved_props(blob: bytes):
    name, pos = read_str_buf(blob, 0)
    if name is None:
        return None
    n = len(blob)
    best = None
    for off in range(pos, n - 8, 4):
        try:
            p = off
            icnt = struct.unpack_from("<i", blob, p)[0]
            if not (0 <= icnt <= 64):
                continue
            p += 4
            ints_d = {}
            ok = True
            for _ in range(icnt):
                k, p2 = read_str_buf(blob, p)
                if not k or not k.startswith("_") or p2 + 4 > n:
                    ok = False
                    break
                ints_d[k] = struct.unpack_from("<i", blob, p2)[0]
                p = p2 + 4
            if not ok or p + 4 > n:
                continue
            fcnt = struct.unpack_from("<i", blob, p)[0]
            if not (0 <= fcnt <= 256):
                continue
            p += 4
            fl_d = {}
            for _ in range(fcnt):
                k, p2 = read_str_buf(blob, p)
                if not k or not k.startswith("_") or p2 + 4 > n:
                    ok = False
                    break
                v = struct.unpack_from("<f", blob, p2)[0]
                if not math.isfinite(v) or abs(v) > 1e8:
                    ok = False
                    break
                fl_d[k] = round(v, 5)
                p = p2 + 4
            if not ok or p + 4 > n:
                continue
            ccnt = struct.unpack_from("<i", blob, p)[0]
            if not (0 <= ccnt <= 128):
                continue
            p += 4
            cl_d = {}
            for _ in range(ccnt):
                k, p2 = read_str_buf(blob, p)
                if not k or not k.startswith("_") or p2 + 16 > n:
                    ok = False
                    break
                rgba = struct.unpack_from("<4f", blob, p2)
                if not all(math.isfinite(x) and -1e4 <= x <= 1e4 for x in rgba):
                    ok = False
                    break
                cl_d[k] = [round(x, 4) for x in rgba]
                p = p2 + 16
            if not ok:
                continue
            if n - p in (0, 4, 8):
                score = fcnt + ccnt * 2 + icnt
                if best is None or score > best[0]:
                    best = (score, ints_d, fl_d, cl_d)
        except Exception:
            pass
    if best:
        _, ints_d, fl_d, cl_d = best
        return {"name": name, "ints": ints_d, "floats": fl_d, "colors": cl_d}
    return None


def lz4_decompress(src: bytes, uncomp_len: int) -> bytes:
    out = bytearray()
    i = 0
    n = len(src)
    while i < n and len(out) < uncomp_len:
        token = src[i]
        i += 1
        lit = token >> 4
        if lit == 15:
            while i < n:
                b = src[i]
                i += 1
                lit += b
                if b != 255:
                    break
        out.extend(src[i : i + lit])
        i += lit
        if i >= n or len(out) >= uncomp_len or i + 2 > n:
            break
        off = src[i] | (src[i + 1] << 8)
        i += 2
        if off == 0 or off > len(out):
            break
        ml = (token & 15) + 4
        if (token & 15) == 15:
            while i < n:
                b = src[i]
                i += 1
                ml += b
                if b != 255:
                    break
        st = len(out) - off
        for j in range(ml):
            out.append(out[st + j])
    return bytes(out)


def extract_shader_uniforms_from_glsl(blob: bytes):
    n = len(blob)
    uniforms = set()
    samplers = set()
    frag_count = 0
    for pos in range(0, n - 32, 4):
        p_cnt = struct.unpack_from("<I", blob, pos)[0]
        if not (1 <= p_cnt <= 8) or pos + 4 + p_cnt * 4 > n:
            continue
        plats = struct.unpack_from(f"<{p_cnt}I", blob, pos + 4)
        if not all(p in (4, 9, 11, 14, 15, 17, 18, 19, 20) for p in plats) or len(set(plats)) != p_cnt:
            continue
        q = pos + 4 + p_cnt * 4
        try:
            def read_vvu32(q0):
                outer = struct.unpack_from("<I", blob, q0)[0]
                if outer != p_cnt:
                    return None, q0
                q0 += 4
                res = []
                for _ in range(outer):
                    inner = struct.unpack_from("<I", blob, q0)[0]
                    if inner > 64:
                        return None, q0
                    q0 += 4
                    res.append(struct.unpack_from(f"<{inner}I", blob, q0))
                    q0 += inner * 4
                return res, q0

            offsets, q = read_vvu32(q)
            clens, q = read_vvu32(q) if offsets is not None else (None, q)
            dlens, q = read_vvu32(q) if clens is not None else (None, q)
            if dlens is None:
                continue
            blob_len = struct.unpack_from("<I", blob, q)[0]
            q += 4
            if not (16 <= blob_len <= n - q):
                continue
            cblob = blob[q : q + blob_len]
            for pi, plat in enumerate(plats):
                if plat in (9, 15):
                    for si in range(len(offsets[pi])):
                        off, cl, dl = offsets[pi][si], clens[pi][si], dlens[pi][si]
                        if off + cl <= blob_len and dl <= 2_000_000:
                            dec = lz4_decompress(cblob[off : off + cl], dl)
                            for m in re.finditer(rb"#version [^\x00]{30,12000}", dec):
                                txt = m.group(0).decode("ascii", errors="ignore")
                                if "SV_Target" in txt or "gl_FragColor" in txt:
                                    frag_count += 1
                                for um in re.finditer(r"uniform\s+(?:highp\s+|mediump\s+|lowp\s+)?(float|vec2|vec3|vec4|int)\s+(_[A-Za-z0-9_]+)", txt):
                                    uniforms.add(f"{um.group(1)} {um.group(2)}")
                                for sm in re.finditer(r"sampler(?:2D|3D|2DArray)\s+([_A-Za-z][A-Za-z0-9_]+)", txt):
                                    samplers.add(sm.group(1))
            if frag_count > 0:
                break
        except Exception:
            pass
    return frag_count, sorted(uniforms), sorted(samplers)


def main():
    tables = {}
    for fn in ("sharedassets0.assets", "sharedassets2.assets"):
        tables[fn] = load_asset_table(os.path.join(DATA_DIR, fn))

    # 1) Extract 16 real Klei shader FX textures
    wanted_by_file = {}
    for af, tname, key, tw, th, fout in EFFECT_TEXTURE_SPECS:
        wanted_by_file.setdefault(af, {})[tname] = (key, tw, th, fout)

    shader_textures = {}
    for af, spec_map in wanted_by_file.items():
        doff, objs = tables[af]
        apath = os.path.join(DATA_DIR, af)
        with open(apath, "rb") as f:
            for pid, (boff, bsz, cid) in objs.items():
                if cid != 28:
                    continue
                f.seek(doff + boff)
                head = f.read(min(bsz, 128))
                tname, _ = read_str_buf(head, 0)
                if tname not in spec_map:
                    continue
                key, tw, th, fout = spec_map[tname]
                f.seek(doff + boff)
                raw = f.read(bsz)
                info = parse_texture2d_unity6(raw, DATA_DIR)
                if not info:
                    print(f"[WARN] parse failed: {af}:{tname}")
                    continue
                img = decode_rgba_image(info)
                if img is None:
                    print(f"[WARN] decode failed: {af}:{tname} fmt={info['format']} {info['width']}x{info['height']} px={bool(info['pixels'])}")
                    continue
                if (img.width, img.height) != (tw, th):
                    resample = Image.Resampling.NEAREST if key.startswith("lut_") else Image.Resampling.LANCZOS
                    img = img.resize((tw, th), resample)
                buf = io.BytesIO()
                if fout == "webp":
                    img.save(buf, format="WEBP", quality=78, method=5)
                else:
                    img.save(buf, format="PNG", optimize=True)
                b64 = base64.b64encode(buf.getvalue()).decode("ascii")
                shader_textures[key] = {
                    "source_file": af,
                    "source_name": tname,
                    "orig_w": info["width"],
                    "orig_h": info["height"],
                    "orig_fmt": info["format"],
                    "w": tw,
                    "h": th,
                    "encoding": fout,
                    "png_b64": b64,
                }
                print(f"  [TEX] {key:16s} <- {af}:{tname} ({info['width']}x{info['height']} fmt={info['format']}) -> {tw}x{th} {fout} {len(b64)} B")

    # 2) Extract exact serialized Material floats & colors
    materials = {}
    for af in ("sharedassets0.assets", "sharedassets2.assets"):
        doff, objs = tables[af]
        apath = os.path.join(DATA_DIR, af)
        with open(apath, "rb") as f:
            for pid, (boff, bsz, cid) in objs.items():
                if cid != 21 or bsz > 65536:
                    continue
                f.seek(doff + boff)
                blob = f.read(bsz)
                mname, _ = read_str_buf(blob, 0)
                if mname not in TARGET_MATERIALS:
                    continue
                parsed = parse_material_saved_props(blob)
                if parsed:
                    parsed["file"] = af
                    parsed["path_id"] = pid
                    materials[mname] = parsed

    # 3) Extract decompiled GLSL fragment metadata for 21 Klei shaders
    shader_specs = []
    for af, pid, sname, godot_port in TARGET_SHADERS:
        doff, objs = tables[af]
        boff, bsz, _ = objs[pid]
        with open(os.path.join(DATA_DIR, af), "rb") as f:
            f.seek(doff + boff)
            blob = f.read(bsz)
        fcnt, uniforms, samplers = extract_shader_uniforms_from_glsl(blob)
        shader_specs.append({
            "name": sname,
            "file": af,
            "path_id": pid,
            "byte_size": bsz,
            "glsl_frags": fcnt,
            "uniforms": uniforms,
            "samplers": samplers,
            "godot_port": godot_port,
        })

    doc = {
        "extracted_at_utc": datetime.now(timezone.utc).isoformat(),
        "source": "C:/Temp/Oxygen/OxygenNotIncluded_Data (Unity 6000.3.5f2)",
        "shader_textures_count": len(shader_textures),
        "materials_count": len(materials),
        "glsl_shaders_port_count": len(shader_specs),
        "klei_blur_weights": {
            "center": 0.227027029,
            "tap1_offset": 1.40733302,
            "tap1_weight": 0.31621623,
            "tap2_offset": 3.29421496,
            "tap2_weight": 0.0702702701,
        },
        "klei_luma_weights": [0.22, 0.707, 0.071],
        "shader_textures": shader_textures,
        "materials": materials,
        "shader_specs": shader_specs,
    }

    raw_json = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
    with open(OUT_PATH, "w", encoding="utf-8") as wf:
        wf.write(raw_json)
    print(f"\nWROTE {OUT_PATH}: {len(raw_json.encode('utf-8')):,} B | textures={len(shader_textures)} materials={len(materials)} shaders={len(shader_specs)}")


if __name__ == "__main__":
    main()
