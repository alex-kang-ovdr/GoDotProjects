#!/usr/bin/env python3
"""
Don't Starve Together (.ksh -> .glsl) 70-Shader Reverse-Engineering Extractor.
Parses all 70 decoded GLSL vertex+fragment shaders from extracted_assets/shaders/,
extracts exact uniforms, defines, samplers, numeric/color constants, and maps
core VFX/post-process/world/entity shaders to their Godot 4.7.2 runtime ports.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path

TEMPLATE_DIR = Path(__file__).resolve().parent.parent
SHADERS_DIR = TEMPLATE_DIR / "extracted_assets" / "shaders"
OUT_PATH = TEMPLATE_DIR / "data" / "dst_shaders_extracted.txt"

UNIFORM_RE = re.compile(r"^\s*uniform\s+([a-zA-Z0-9_]+)\s+([a-zA-Z0-9_\[\]]+)\s*;", re.MULTILINE)
DEFINE_RE = re.compile(r"^\s*#\s*define\s+([A-Z0-9_]+)(?:\s+([^\r\n/]+))?", re.MULTILINE)
CONST_RE = re.compile(r"^\s*const\s+(float|vec2|vec3|vec4)\s+([a-zA-Z0-9_]+)\s*=\s*([^;]+);", re.MULTILINE)

GODOT_PORT_MAP = {
    "postprocess_colourcube": "postprocess_master",
    "postprocess_colourcube_linedistort": "postprocess_master",
    "postprocess_distort": "postprocess_master",
    "postprocess_lunacy": "postprocess_master",
    "postprocess_moonpulse": "postprocess_master",
    "postprocess_moonpulsegrading": "postprocess_master",
    "postprocess_zoomblur": "postprocess_master",
    "postprocess_bloom": "postprocess_master",
    "combine_colour_cubes": "postprocess_master",
    "overheat": "postprocess_master",
    "moonstorm": "postprocess_master",
    "moonstorm_goggles": "postprocess_master",
    "moonstorm_fallback": "postprocess_master",
    "moonstorm_goggles_fallback": "postprocess_master",
    "ground": "ground_ocean_snow",
    "ground_overlay": "ground_ocean_snow",
    "ground_lights": "ground_ocean_snow",
    "ground_underground": "ground_ocean_snow",
    "ocean": "ground_ocean_snow",
    "ocean_combined": "ground_ocean_snow",
    "blendoceantexture": "ground_ocean_snow",
    "waves": "ground_ocean_snow",
    "creep": "ground_ocean_snow",
    "river": "ground_ocean_snow",
    "anim": "entity_anim_fx",
    "anim_skinned": "entity_anim_fx",
    "anim_bloom": "entity_anim_fx",
    "anim_bloom_skinned": "entity_anim_fx",
    "anim_bloom_ghost": "entity_ghost_bloom",
    "anim_haunted": "entity_haunted_plasma",
    "anim_bloom_haunted": "entity_haunted_plasma",
    "anim_fade_haunted": "entity_haunted_plasma",
    "anim_holo": "entity_holo_planar",
    "ui_anim_holo": "entity_holo_planar",
    "anim_fade": "entity_anim_fx",
    "vfx_particle": "vfx_particle_add",
    "vfx_particle_add": "vfx_particle_add",
    "vfx_particle_reveal": "vfx_particle_reveal",
    "vfx_particle_pixelated_reveal": "vfx_particle_reveal",
    "vfx_particle_reveal_withlight": "vfx_particle_reveal",
    "particle": "vfx_particle_add",
    "splat": "boss_telegraph_ring",
    "lighting": "ground_ocean_snow",
}


def classify_shader(name: str) -> str:
    if name.startswith("postprocess_") or name in (
        "combine_colour_cubes",
        "overheat",
        "moonstorm",
        "moonstorm_fallback",
        "moonstorm_goggles",
        "moonstorm_goggles_fallback",
        "blurh",
        "blurv",
    ):
        return "postprocess"
    if name.startswith("anim"):
        return "anim"
    if name.startswith("vfx_") or name == "particle":
        return "vfx_particle"
    if name.startswith(("ground", "ocean", "waves", "river", "road", "waterfall", "creep", "ceiling", "blendocean", "splat", "shade")):
        return "ground_ocean"
    if name.startswith("minimap"):
        return "minimap"
    if name.startswith(("ui", "font", "swipe_fade", "sprite", "texture")):
        return "ui_font"
    return "lighting_misc"


def parse_glsl_file(glsl_path: Path) -> dict:
    raw = glsl_path.read_text(encoding="utf-8", errors="replace")
    parts = raw.split("// --- STAGE ---")
    vs_src = parts[0] if len(parts) > 0 else ""
    fs_src = parts[1] if len(parts) > 1 else ""
    name = glsl_path.stem

    uniforms = []
    seen_u = set()
    for utype, uname in UNIFORM_RE.findall(raw):
        key = f"{utype} {uname}"
        if key not in seen_u:
            seen_u.add(key)
            uniforms.append({"type": utype, "name": uname})

    defines = {}
    for dname, dval in DEFINE_RE.findall(raw):
        if dname.endswith("_H"):
            continue
        defines[dname] = dval.strip() if dval else "1"

    constants = {}
    for ctype, cname, cval in CONST_RE.findall(raw):
        constants[cname] = f"{ctype}({cval.strip()})" if ctype != "float" else cval.strip()

    ksh_path = SHADERS_DIR / f"{name}.ksh"
    ksh_bytes = ksh_path.stat().st_size if ksh_path.exists() else len(raw.encode("utf-8"))

    return {
        "name": name,
        "file": f"shaders/{name}.ksh",
        "category": classify_shader(name),
        "bytes": ksh_bytes,
        "stages": len(parts),
        "vs_lines": len(vs_src.splitlines()),
        "fs_lines": len(fs_src.splitlines()),
        "uniform_count": len(uniforms),
        "uniforms": [u["name"] for u in uniforms],
        "defines": list(defines.keys())[:16],
        "constants": constants,
        "godot_port": GODOT_PORT_MAP.get(name, ""),
    }


def main() -> None:
    if not SHADERS_DIR.exists():
        raise SystemExit(f"Missing extracted shaders dir: {SHADERS_DIR}")

    glsl_files = sorted(SHADERS_DIR.glob("*.glsl"))
    shaders = [parse_glsl_file(p) for p in glsl_files]

    cat_counts: dict[str, int] = {}
    ported_count = 0
    port_groups: dict[str, list[str]] = {}
    for s in shaders:
        c = s["category"]
        cat_counts[c] = cat_counts.get(c, 0) + 1
        gp = s["godot_port"]
        if gp:
            ported_count += 1
            port_groups.setdefault(gp, []).append(s["name"])

    # Exact mathematical constants extracted verbatim from DST's .glsl shaders
    extracted_formulas = {
        "postprocess_distort": {
            "RANGE": 0.00625,
            "TIME_SCALE": 50.0,
            "offset_formula": "vec2(cos(TIME * 50.0 + 0.25), sin(TIME * 50.0)) * 0.00625",
            "fisheye_k": "k = (len/0.5)^4; k = 1.5 - k * 0.5",
        },
        "postprocess_moonpulse": {
            "proximity_threshold": 40.0,
            "glow_hardness_mult": 0.12,
            "glow_intensity_mult": 2.8,
            "wave_hardness_mult": 2.5,
            "wave_intensity_mult": 1.65,
            "wave_base_width": 0.5,
            "wave_arc_amplitude": [0.013, 0.076],
            "tint_rgb": [0.64, 0.9, 0.98],
        },
        "moonstorm": {
            "CENTER_COLOR": [0.1, 0.7, 0.7],
            "CORNER_COLOR": [0.36, 0.275, 0.55],
            "DUST_COLOR": [0.65, 0.89, 0.95],
            "CENTER_STROBE_FREQUENCY": 7.0,
            "CENTER_STROBE_DISTANCE": 0.02,
            "DUST_TEXTURE_SCROLL_SPEED": [1.45, 1.8],
        },
        "overheat": {
            "wave_formula": "deltaX = sin(FREQUENCY * uv.y - TIME * VELOCITY) * AMPLITUDE",
        },
        "postprocess_zoomblur": {
            "taps": [0.001875, 0.00375, 0.005625, 0.0075, 0.009375, 0.01125, 0.013125, 0.015],
            "weights": [0.08333333, 0.14285714, 0.17857143, 0.19047619, 0.17857143, 0.14285714, 0.08333333, 0.0],
        },
        "postprocess_colourcube": {
            "CUBE_DIMENSION": 32.0,
            "CUBE_WIDTH": 1024.0,
            "CUBE_HEIGHT": 32.0,
        },
        "anim_haunted": {
            "plasma_waves": 4,
            "rgb_boost": 3.0,
            "formula": "pix = 0.5 + 0.5 * sin(PI * (sin((x+t*7)*kx) + cos((y+t*1.5)*ky) + sin((x+y+3*t)/(16+0.3*sin(t/100))) + sin(length(vec2(x,y))*kr)) / 4.0)",
        },
        "anim_holo": {
            "film_skip_steps": 12.0,
            "film_skip_threshold": 0.78,
            "film_skip_amp": 0.4,
            "grain_fps": 10.0,
            "grade_rgb": [0.85, 0.68, 0.57],
        },
        "anim_bloom_ghost": {
            "BLOOM_STRENGTH": 0.4,
            "float_wave": "sin(world_x + world_z + TIME * 3.0) * 0.025",
        },
        "ocean_combined": {
            "noise_layers": 3,
            "encoding_factor": 2.0,
            "formula": "sin(n0 + n1 + n2) * 0.5 + 0.5",
        },
        "ground_overlay": {
            "alpha_discard": 0.105,
            "blend_layers": ["GROUND_COL0", "GROUND_COL1", "GROUND_COL2"],
        },
        "vfx_particle_reveal": {
            "reveal_formula": "clamp((mask_g - life) * 10000.0, 0.0, 1.0)",
        },
    }

    out = {
        "source_version": "763928",
        "shader_count": len(shaders),
        "ported_source_shader_count": ported_count,
        "godot_port_modules": sorted(port_groups.keys()),
        "godot_port_groups": port_groups,
        "categories": cat_counts,
        "extracted_formulas": extracted_formulas,
        "shaders": shaders,
    }

    OUT_PATH.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(
        f"Extracted {len(shaders)} DST shaders -> {OUT_PATH} "
        f"({OUT_PATH.stat().st_size:,} bytes, {ported_count} mapped to {len(port_groups)} Godot shader ports)"
    )


if __name__ == "__main__":
    main()
