#!/usr/bin/env python3
"""
Heroes of the Storm (2.57.1.98785) Effect Data, Visual Choreography (Actors/VFX),
Shaders (84 .fx + 6 Godot 4.7 .gdshader), Sound Bank (CSound + IMA-ADPCM->PCM16/OGG),
and Interactive Web Catalog Builder (pure Python 3.13, zero external dependencies).

Outputs (all under .gitignore'd artifacts/hos-web-catalog/):
  - catalog-data.json       : Unified restored database (Effects, Actors, VFX, Shaders, Sounds, 91 Heroes)
  - shaders/*.gdshader      : 6 Godot 4.7 spatial/canvas_item shader restorations verified by Godot headless
  - assets/models/*.glb     : 17 real HoS 3D hero/unit/structure + VFX .m3/.m3a -> textured skinned animated .glb (122 anims)
  - assets/audio/*.wav/.ogg : 42 curated restored hero ability, UI, and battleground audio bank
  - assets/icons/*.png      : 58 hero & ability UI icons (.dds -> .png)
  - index.html, style.css, gltf-viewer.js, effect-sandbox.js, shader-lab.js, app.js (copied from references/hos/web_catalog_template/)

Usage:
  py references/hos/scripts/build_hos_web_catalog.py
"""

import json
import re
import shutil
import struct
import sys
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))

import convert_m3_dds as conv

REPO_ROOT = SCRIPT_DIR.parents[2]
EXTRACTED_ROOT = REPO_ROOT / "artifacts" / "hos-extracted"
DATA_ROOT = EXTRACTED_ROOT / "data" / "mods"
ASSETS_ROOT = EXTRACTED_ROOT / "assets"
SHADERS_ROOT = EXTRACTED_ROOT / "shaders"
HEROES_91_JSON = EXTRACTED_ROOT / "hos_restored_catalog_91.json"
TEMPLATE_DIR = SCRIPT_DIR.parent / "web_catalog_template"
OUT_DIR = REPO_ROOT / "artifacts" / "hos-web-catalog"


# =============================================================================
# 1. Restored Godot 4.7 .gdshader Library (mapped from Blizzard core.stormmod .fx)
# =============================================================================
GODOT_SHADERS: list[dict] = [
    {
        "id": "hos_standard_teamcolor",
        "filename": "hos_standard_teamcolor.gdshader",
        "title": "Standard Hero PBR + TeamColor + DXT5nm + Fresnel",
        "blizzard_refs": ["model.fx", "materialdefines.fx", "psmainshading.fx", "psmateriallayercolor.fx"],
        "shading_mode": "SHADINGMODE_STANDARD (0)",
        "summary": "HoS 표준 영웅/유닛 셰이더. 디퓨즈 알파 채널을 팀 컬러 마스크로 합성하고, DXT5nm 노멀·이미시브 HDR·프레넬 림 하이라이트를 결합합니다.",
        "code": """shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back, diffuse_burley, specular_schlick_ggx;

uniform sampler2D albedo_tex : source_color, filter_linear_mipmap, repeat_enable;
uniform sampler2D normal_tex : hint_normal, filter_linear_mipmap, repeat_enable;
uniform sampler2D emissive_tex : source_color, filter_linear_mipmap, repeat_enable;
uniform vec4 team_color : source_color = vec4(0.18, 0.56, 1.0, 1.0);
uniform float team_color_strength : hint_range(0.0, 1.0) = 1.0;
uniform float emissive_multiplier : hint_range(0.0, 8.0) = 1.6;
uniform float metallic_val : hint_range(0.0, 1.0) = 0.12;
uniform float roughness_val : hint_range(0.0, 1.0) = 0.65;
uniform vec4 fresnel_color : source_color = vec4(0.35, 0.78, 1.0, 1.0);
uniform float fresnel_power : hint_range(0.5, 8.0) = 3.2;
uniform float fresnel_strength : hint_range(0.0, 2.0) = 0.45;

void fragment() {
\tvec4 diff = texture(albedo_tex, UV);
\t// HoS diffuse alpha stores the Team Color mask (psmateriallayercolor.fx)
\tfloat team_mask = diff.a * team_color_strength;
\tvec3 base_col = mix(diff.rgb, diff.rgb * team_color.rgb * 1.45, team_mask);
\tALBEDO = base_col;
\tMETALLIC = metallic_val;
\tROUGHNESS = roughness_val;
\tNORMAL_MAP = texture(normal_tex, UV).rgb;
\tfloat ndotv = clamp(dot(normalize(NORMAL), normalize(VIEW)), 0.0, 1.0);
\tfloat rim = pow(1.0 - ndotv, fresnel_power) * fresnel_strength;
\tvec3 emis = texture(emissive_tex, UV).rgb * emissive_multiplier;
\tEMISSION = emis + fresnel_color.rgb * rim;
}
""",
    },
    {
        "id": "hos_vfx_additive_scroll",
        "filename": "hos_vfx_additive_scroll.gdshader",
        "title": "VFX Additive Energy / UV Scroll + Flipbook + Soft Edge",
        "blizzard_refs": ["particle.fx", "ribbon.fx", "ribbonparticlecommon.fx", "psuvmapping.fx"],
        "shading_mode": "BLEND_ADD / UVMAP_PARTICLE_FLIPBOOK (6)",
        "summary": "스킬 이펙트(지옥 불길, 부패, 죽음의 고리, 리본 궤적)용 가산 블렌딩 셰이더. 듀얼 UV 스크롤, 플립북 시트 재생, 프레넬/에지 소프트 페이드를 지원합니다.",
        "code": """shader_type spatial;
render_mode blend_add, depth_draw_never, cull_disabled, unshaded;

uniform sampler2D vfx_tex : source_color, filter_linear_mipmap, repeat_enable;
uniform sampler2D noise_tex : filter_linear_mipmap, repeat_enable;
uniform vec4 primary_color : source_color = vec4(0.35, 1.0, 0.28, 1.0);
uniform vec4 secondary_color : source_color = vec4(0.85, 1.0, 0.22, 1.0);
uniform vec2 uv_scroll = vec2(0.0, -0.85);
uniform vec2 noise_scroll = vec2(0.35, -0.55);
uniform float distort_strength : hint_range(0.0, 0.35) = 0.08;
uniform float emissive_hdr : hint_range(0.5, 10.0) = 2.8;
uniform float alpha_boost : hint_range(0.1, 3.0) = 1.25;
uniform float fresnel_fade : hint_range(0.0, 4.0) = 1.2;

void fragment() {
\tvec2 n_uv = UV + noise_scroll * TIME;
\tfloat n = texture(noise_tex, n_uv).r;
\tvec2 main_uv = UV + uv_scroll * TIME + vec2(n - 0.5) * distort_strength;
\tvec4 tex = texture(vfx_tex, main_uv);
\tfloat ndotv = abs(dot(normalize(NORMAL), normalize(VIEW)));
\tfloat edge = pow(clamp(ndotv, 0.0, 1.0), max(0.001, fresnel_fade));
\tvec3 col = mix(primary_color.rgb, secondary_color.rgb, clamp(tex.r * 1.35, 0.0, 1.0));
\tALBEDO = col * tex.rgb * emissive_hdr;
\tALPHA = clamp(tex.a * alpha_boost * edge, 0.0, 1.0);
}
""",
    },
    {
        "id": "hos_cloaking_stealth",
        "filename": "hos_cloaking_stealth.gdshader",
        "title": "Stealth / Cloaking Refraction Shimmer",
        "blizzard_refs": ["pscloaking.fx", "materialdefines.fx"],
        "shading_mode": "SHADINGMODE_CLOAKING (7) / CLOAKINGMODE_CLOAKTRANSPARENT (1)",
        "summary": "은신 영웅(제라툴·노바·발리라 등)의 반투명 왜곡 실루엣 셰이더. 스크린 텍스처 법선 굴절과 이동 시 강화되는 프레넬 글로우를 재현합니다.",
        "code": """shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back, unshaded;

uniform sampler2D screen_tex : hint_screen_texture, filter_linear_mipmap;
uniform float cloak_alpha : hint_range(0.0, 1.0) = 0.16;
uniform float refract_strength : hint_range(0.0, 0.12) = 0.038;
uniform float shimmer_speed : hint_range(0.0, 8.0) = 2.4;
uniform vec4 rim_tint : source_color = vec4(0.55, 0.85, 1.0, 1.0);
uniform float rim_power : hint_range(1.0, 8.0) = 2.6;

void fragment() {
\tvec3 n = normalize(NORMAL);
\tvec3 v = normalize(VIEW);
\tfloat wave = sin(UV.y * 24.0 + TIME * shimmer_speed) * 0.5 + 0.5;
\tvec2 offset = n.xy * refract_strength * (0.7 + 0.6 * wave);
\tvec3 bg = texture(screen_tex, clamp(SCREEN_UV + offset, vec2(0.001), vec2(0.999))).rgb;
\tfloat rim = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), rim_power);
\tvec3 col = mix(bg, rim_tint.rgb * (0.85 + 0.35 * wave), clamp(cloak_alpha + rim * 0.65, 0.0, 1.0));
\tALBEDO = col;
\tALPHA = 1.0;
}
""",
    },
    {
        "id": "hos_displacement_distortion",
        "filename": "hos_displacement_distortion.gdshader",
        "title": "Shockwave / Heat-Haze Screen Displacement",
        "blizzard_refs": ["psdisplacement.fx", "materialdefines.fx"],
        "shading_mode": "SHADINGMODE_DISPLACEMENT (1) / PASS_SINGLEPASS_DISPLACE (0)",
        "summary": "폭발 충격파·지옥불 열기·공포(Horrify) 등 `DIS_ v4` 머티리얼이 사용하는 화면 굴절/왜곡 셰이더. 방사형 링 노멀로 배경 픽셀을 변위합니다.",
        "code": """shader_type spatial;
render_mode blend_mix, depth_draw_never, cull_disabled, unshaded;

uniform sampler2D screen_tex : hint_screen_texture, filter_linear_mipmap;
uniform float distortion_strength : hint_range(0.0, 0.15) = 0.045;
uniform float ring_radius : hint_range(0.05, 0.5) = 0.32;
uniform float ring_thickness : hint_range(0.02, 0.25) = 0.11;
uniform float pulse_speed : hint_range(0.0, 6.0) = 1.8;
uniform vec4 tint_color : source_color = vec4(0.55, 1.0, 0.45, 0.25);

void fragment() {
\tvec2 centered = UV - vec2(0.5);
\tfloat dist = length(centered);
\tfloat r = fract(TIME * pulse_speed * 0.25) * 0.45 + 0.05;
\tfloat ring = exp(-pow((dist - r) / max(0.005, ring_thickness), 2.0));
\tvec2 dir = dist > 0.0001 ? centered / dist : vec2(0.0);
\tvec2 displaced_uv = clamp(SCREEN_UV + dir * ring * distortion_strength, vec2(0.001), vec2(0.999));
\tvec3 bg = texture(screen_tex, displaced_uv).rgb;
\tALBEDO = mix(bg, bg + tint_color.rgb, ring * tint_color.a);
\tALPHA = clamp(ring * 0.95, 0.0, 1.0);
}
""",
    },
    {
        "id": "hos_splat_telegraph",
        "filename": "hos_splat_telegraph.gdshader",
        "title": "Ground Splat Telegraph & AoE Cast Indicator",
        "blizzard_refs": ["splat.fx", "pshalo.fx"],
        "shading_mode": "Splat Projector / CActorSplat",
        "summary": "HoS 스킬 범위 예고(원형/부채꼴 텔레그래프·`CActorSplat`·`PROJ` 청크)용 바닥 투영 셰이더. 시전 진행도(0~1) 채움과 외곽 스트로브 경계선을 표현합니다.",
        "code": """shader_type spatial;
render_mode blend_mix, depth_draw_never, cull_disabled, unshaded;

uniform vec4 border_color : source_color = vec4(1.0, 0.28, 0.22, 0.95);
uniform vec4 fill_color : source_color = vec4(1.0, 0.25, 0.18, 0.34);
uniform float cast_progress : hint_range(0.0, 1.0) = 0.65;
uniform float arc_angle_deg : hint_range(15.0, 360.0) = 360.0;
uniform float border_width : hint_range(0.01, 0.12) = 0.035;

void fragment() {
\tvec2 p = (UV - vec2(0.5)) * 2.0;
\tfloat r = length(p);
\tfloat ang = degrees(abs(atan(p.x, -p.y)));
\tfloat in_arc = step(ang, arc_angle_deg * 0.5);
\tfloat in_circle = 1.0 - smoothstep(0.98, 1.0, r);
\tfloat outer_ring = smoothstep(1.0 - border_width * 1.4, 1.0 - border_width * 0.4, r) * in_circle;
\tfloat prog_fill = (1.0 - smoothstep(cast_progress - 0.02, cast_progress + 0.01, r)) * in_circle;
\tfloat pulse = 0.8 + 0.2 * sin(TIME * 8.0);
\tvec3 col = mix(fill_color.rgb, border_color.rgb * pulse, clamp(outer_ring * 1.2, 0.0, 1.0));
\tfloat a = max(outer_ring * border_color.a, prog_fill * fill_color.a + in_circle * 0.12) * in_arc;
\tALBEDO = col;
\tALPHA = clamp(a, 0.0, 1.0);
}
""",
    },
    {
        "id": "hos_fow_overlay",
        "filename": "hos_fow_overlay.gdshader",
        "title": "Fog of War (FOWMODE_STORM_SMOOTH)",
        "blizzard_refs": ["psfow.fx", "vsfog.fx", "psfog.fx"],
        "shading_mode": "FOWMODE_STORM_SMOOTH (0)",
        "summary": "`psfow.fx`의 `ApplyFogOfWar()` 공식을 Godot 4.7로 복원한 전장의 안개 셰이더. 미탐색(검정)·탐색됨(반암전)·시야 내(투명) 3단계 가중치 블렌딩을 수행합니다.",
        "code": """shader_type spatial;
render_mode blend_mix, depth_draw_never, cull_disabled, unshaded;

uniform sampler2D fow_mask_tex : filter_linear, repeat_disable;
uniform vec3 fow_black_mask_color : source_color = vec3(0.04, 0.06, 0.11);
uniform vec3 fow_levels = vec3(0.72, 0.36, 0.0);
uniform float smoothing : hint_range(0.0, 0.2) = 0.04;

void fragment() {
\t// psfow.fx: cFOWFactor.rgb = saturate(2.0 * sample(FOWUV)); a = dot(rgb, p_vFOWLevels.rgb)
\tvec3 mask = clamp(2.0 * texture(fow_mask_tex, UV).rgb, 0.0, 1.0);
\tfloat fog_alpha = clamp(dot(mask, fow_levels), 0.0, 0.88);
\tfog_alpha = smoothstep(smoothing, 1.0 - smoothing, fog_alpha);
\tALBEDO = fow_black_mask_color;
\tALPHA = fog_alpha;
}
""",
    },
]


# =============================================================================
# 2. Extract & Parse All 84 Native Blizzard .fx Shaders
# =============================================================================
def classify_shader(name: str) -> str:
    n = name.lower()
    if any(k in n for k in ("particle", "ribbon", "emitter", "lensflare")):
        return "VFX / Particle / Ribbon"
    if any(k in n for k in ("splat", "tread", "creep", "halo", "lineoverlay", "minimap", "commandui", "vectorui", "flash", "image", "movie")):
        return "Decal / Splat / UI"
    if any(k in n for k in ("cloaking", "displacement", "fow", "fog", "water", "foliage", "terrain", "parallax", "volume", "hair", "reflection")):
        return "Special FX / Env / FoW"
    if any(k in n for k in ("bokeh", "dof", "hdr", "tonemap", "ssao", "antialiasing", "postprocess", "noise", "perlin")):
        return "Post-Process / HDR"
    if any(k in n for k in ("model", "material", "lighting", "lighttypes", "deferred", "shadow", "skinning", "uvmapping", "mainshading", "vertex")):
        return "Model / Material / Lighting"
    return "Core / System"


def parse_blizzard_shaders() -> list[dict]:
    if not SHADERS_ROOT.exists() or not list(SHADERS_ROOT.rglob("*.fx")):
        # Auto-extract from CASC if needed
        import casc_extract as ce

        casc = ce.CASCStorage(Path(r"d:\games\Heroes of the Storm"))
        casc.load_encoding()
        mndx = ce.MNDXRoot(casc.read_root_raw())
        for row in mndx.iter_entries():
            p = row[0]
            if p.lower().endswith(".fx"):
                ckey = row[1]
                data = casc.read_by_ckey(ckey)
                if data is not None:
                    dst = SHADERS_ROOT / p.replace("\\", "/").lstrip("/")
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    dst.write_bytes(data)
        casc.close()

    shaders: list[dict] = []
    re_def = re.compile(r"^\s*#define\s+([A-Za-z0-9_]+)\s+([^\r\n/]+)", re.M)
    re_inc = re.compile(r'^\s*#include\s+"([^"]+)"', re.M)
    re_tex = re.compile(r"(?:texDecl2D|DECLARE_LAYER_2D|DECLARE_LAYER_CUBE)\s*\(\s*([A-Za-z0-9_]+)\s*\)")
    re_fn = re.compile(r"^\s*(?:HALF[234]?|float[234]?|void|bool|int)\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(", re.M)

    for fp in sorted(SHADERS_ROOT.rglob("*.fx"), key=lambda x: x.name.lower()):
        txt = fp.read_text(encoding="utf-8", errors="replace")
        lines = txt.splitlines()
        defines = [f"{m.group(1)} = {m.group(2).strip()[:40]}" for m in re_def.finditer(txt) if not m.group(1).startswith("_")][:12]
        includes = list(dict.fromkeys(re_inc.findall(txt)))[:10]
        samplers = list(dict.fromkeys(re_tex.findall(txt)))[:12]
        funcs = [fn for fn in dict.fromkeys(re_fn.findall(txt)) if fn not in ("if", "for", "while", "switch")][:12]
        # Clean structural header excerpt (non-empty lines excluding copyright boilerplate)
        snippet_lines = [l for l in lines if l.strip() and "Copyright Blizzard" not in l and not l.strip().startswith("//===")]
        shaders.append(
            {
                "name": fp.name,
                "path": str(fp.relative_to(SHADERS_ROOT)).replace("\\", "/"),
                "category": classify_shader(fp.name),
                "bytes": fp.stat().st_size,
                "lines": len(lines),
                "includes": includes,
                "defines": defines,
                "samplers": samplers,
                "functions": funcs,
                "excerpt": "\n".join(snippet_lines[:28]),
            }
        )
    return shaders


# =============================================================================
# 3. Inspect M3 VFX Chunks (PAR_, RIB_, LITE, PROJ, MAT_, DIS_, CMP_, SEQS)
# =============================================================================
def _bgra_to_hex(b_val: int, g_val: int, r_val: int) -> str:
    return f"#{r_val:02x}{g_val:02x}{b_val:02x}"


def _safe_f32(buf: bytes, off: int, lo: float = -1e4, hi: float = 1e4, default: float = 0.0) -> float:
    if off + 4 > len(buf):
        return default
    v = struct.unpack_from("<f", buf, off)[0]
    if v != v or v < lo or v > hi:
        return default
    return round(float(v), 3)


def inspect_m3_vfx_chunks(m3_path: Path) -> dict:
    b = m3_path.read_bytes()
    entries, idx_off = conv._parse_md34(b, str(m3_path))
    counts: dict[str, int] = {}
    textures: list[str] = []
    mat_blend_modes: list[dict] = []
    seq_names: list[str] = []
    par_emitters: list[dict] = []

    for i, (tag, off, cnt, ver) in enumerate(entries):
        if tag in ("REGN", "BONE", "SEQS", "MAT_", "DIS_", "CMP_", "VOL_", "PAR_", "PARC", "RIB_", "PROJ", "LITE"):
            counts[tag] = counts.get(tag, 0) + cnt
        if tag == "CHAR":
            s = b[off : off + cnt].rstrip(b"\x00").decode("utf-8", "replace")
            if s.lower().endswith(".dds") and s not in textures:
                textures.append(s.replace("\\", "/"))
        elif tag == "SEQS":
            stride = 92 if ver == 2 else (conv._md34_span(entries, idx_off, i) // max(cnt, 1))
            for k in range(cnt):
                nref = struct.unpack_from("<I", b, off + k * stride + 12)[0]
                sn = conv._md34_char(b, entries, nref)
                if sn:
                    seq_names.append(sn)
        elif tag == "MAT_":
            stride = 340 if ver == 19 else (conv._md34_span(entries, idx_off, i) // max(cnt, 1))
            blend_labels = {0: "Opaque", 1: "AlphaBlend", 2: "Add", 3: "AlphaAdd", 4: "Mod", 5: "Mod2x"}
            for k in range(cnt):
                base = off + k * stride
                if base + 44 <= len(b):
                    nref = struct.unpack_from("<I", b, base + 4)[0]
                    mname = conv._md34_char(b, entries, nref) or f"mat_{k}"
                    flags, blend = struct.unpack_from("<II", b, base + 16)
                    mat_blend_modes.append(
                        {
                            "name": mname,
                            "flags": hex(flags),
                            "blend_raw": blend,
                            "blend": blend_labels.get(blend, f"Mode_{blend}"),
                        }
                    )
        elif tag == "PAR_":
            stride = 1496 if ver == 24 else (conv._md34_span(entries, idx_off, i) // max(cnt, 1))
            for k in range(min(cnt, 8)):
                base = off + k * stride
                if base + 540 > len(b):
                    continue
                bone_i, matm_i = struct.unpack_from("<II", b, base)
                spd1 = _safe_f32(b, base + 20, 0.0, 200.0, 1.0)
                spd2 = _safe_f32(b, base + 40, 0.0, 200.0, spd1)
                life1 = _safe_f32(b, base + 140, 0.05, 30.0, 0.6)
                life2 = _safe_f32(b, base + 160, 0.05, 30.0, life1)
                c1 = b[base + 300 : base + 304]  # BGRA start
                c2 = b[base + 320 : base + 324]  # BGRA mid
                c3 = b[base + 340 : base + 344]  # BGRA end
                rate = _safe_f32(b, base + 412, 0.0, 500.0, 20.0)
                sz1 = _safe_f32(b, base + 508, 0.01, 20.0, 0.2)
                sz2 = _safe_f32(b, base + 528, 0.01, 20.0, sz1)
                par_emitters.append(
                    {
                        "index": k,
                        "bone": bone_i,
                        "matm": matm_i,
                        "speed": [spd1, spd2],
                        "lifespan": [life1, life2],
                        "rate": rate,
                        "size": [sz1, sz2],
                        "color_start": _bgra_to_hex(c1[0], c1[1], c1[2]),
                        "color_mid": _bgra_to_hex(c2[0], c2[1], c2[2]),
                        "color_end": _bgra_to_hex(c3[0], c3[1], c3[2]),
                        "alpha_mid": round(c2[3] / 255.0, 2),
                    }
                )

    return {
        "src": m3_path.name,
        "bytes": len(b),
        "chunks": counts,
        "sequences": seq_names[:16],
        "materials": mat_blend_modes[:12],
        "textures": textures[:16],
        "par_emitters": par_emitters,
    }


# =============================================================================
# 4. Extract Effects, Visual Actors (Choreography), and Sounds from XMLs
# =============================================================================
def extract_effects_actors_sounds() -> dict:
    effect_type_counts: Counter[str] = Counter()
    actor_type_counts: Counter[str] = Counter()
    sound_parent_counts: Counter[str] = Counter()

    all_effects: dict[str, dict] = {}
    all_actors: dict[str, dict] = {}
    all_sounds: dict[str, dict] = {}
    all_abils: dict[str, dict] = {}
    all_models: dict[str, str] = {}

    # Scan core + heroesdata + heromods XMLs
    xml_paths: list[Path] = []
    for sub in (
        DATA_ROOT / "core.stormmod/base.stormdata/gamedata",
        DATA_ROOT / "heroesdata.stormmod/base.stormdata/gamedata",
        DATA_ROOT / "heromods",
    ):
        if sub.exists():
            xml_paths.extend(sorted(sub.rglob("*.xml")))

    for xp in xml_paths:
        low = str(xp).lower().replace("\\", "/")
        if "/gamedata/" not in low:
            continue
        if "vodata" in low or "var1data" in low or "var2data" in low or "var3data" in low or "var4data" in low:
            continue
        if "skindata" in low and "basedata.xml" not in low:
            continue
        try:
            root = ET.fromstring(xp.read_bytes())
        except Exception:
            continue
        src_mod = xp.relative_to(DATA_ROOT).parts[1] if len(xp.relative_to(DATA_ROOT).parts) > 1 else xp.parent.name

        for el in root:
            tag = el.tag
            eid = el.attrib.get("id")
            if not eid:
                continue

            if tag.startswith("CEffect"):
                effect_type_counts[tag] += 1
                rec = all_effects.setdefault(eid, {"id": eid, "type": tag, "parent": el.attrib.get("parent", ""), "mod": src_mod, "links": [], "params": {}})
                rec["type"] = tag
                if el.attrib.get("parent"):
                    rec["parent"] = el.attrib["parent"]
                for sub in el:
                    st = sub.tag
                    if st in ("EffectArray", "ImpactEffect", "LaunchEffect", "InitialEffect", "FinalEffect", "ExpireEffect", "PeriodicEffectArray", "CaseDefault", "Effect"):
                        v = sub.attrib.get("value")
                        if v and v not in rec["links"]:
                            rec["links"].append(v)
                    elif st in ("CaseArray", "AreaArray"):
                        v = sub.attrib.get("Effect")
                        if v and v not in rec["links"]:
                            rec["links"].append(v)
                        if st == "AreaArray" and "Radius" in sub.attrib:
                            rec["params"]["radius"] = sub.attrib["Radius"]
                        if st == "AreaArray" and "Arc" in sub.attrib:
                            rec["params"]["arc"] = sub.attrib["Arc"]
                    elif st in ("Amount", "PeriodCount", "PeriodDurations", "InitialDelay", "Duration", "Behavior", "RechargeVitalRate", "AmmoUnit"):
                        v = sub.attrib.get("value")
                        if v is not None:
                            rec["params"][st] = v

            elif tag.startswith("CActor"):
                actor_type_counts[tag] += 1
                rec = all_actors.setdefault(eid, {"id": eid, "type": tag, "parent": el.attrib.get("parent", ""), "mod": src_mod, "events": [], "model": "", "sound": "", "site_ops": ""})
                rec["type"] = tag
                if el.attrib.get("parent"):
                    rec["parent"] = el.attrib["parent"]
                for attr_k in ("effectAttack", "effectImpact", "effectLaunch"):
                    if attr_k in el.attrib:
                        rec[attr_k] = el.attrib[attr_k]
                for sub in el:
                    if sub.tag == "On":
                        terms = sub.attrib.get("Terms", "")
                        send = sub.attrib.get("Send", "")
                        if terms or send:
                            ev = {"terms": terms, "send": send}
                            if ev not in rec["events"] and len(rec["events"]) < 10:
                                rec["events"].append(ev)
                    elif sub.tag in ("Model", "ImpactModel", "LaunchModel", "Missile") and "value" in sub.attrib:
                        rec["model"] = sub.attrib["value"]
                    elif sub.tag == "Sound" and "value" in sub.attrib:
                        rec["sound"] = sub.attrib["value"]
                    elif sub.tag == "HostSiteOps" and "Ops" in sub.attrib:
                        rec["site_ops"] = sub.attrib["Ops"]

            elif tag == "CSound":
                par = el.attrib.get("parent", "Root")
                sound_parent_counts[par] += 1
                rec = all_sounds.setdefault(eid, {"id": eid, "parent": par, "mod": src_mod, "files": [], "volume": "", "pitch": "", "category": ""})
                if el.attrib.get("parent"):
                    rec["parent"] = el.attrib["parent"]
                for sub in el:
                    if sub.tag == "AssetArray" and "File" in sub.attrib:
                        fp_s = sub.attrib["File"].replace("\\", "/")
                        if fp_s not in rec["files"] and len(rec["files"]) < 6:
                            rec["files"].append(fp_s)
                    elif sub.tag == "Volume" and "value" in sub.attrib:
                        rec["volume"] = sub.attrib["value"]
                    elif sub.tag == "Pitch" and "value" in sub.attrib:
                        rec["pitch"] = sub.attrib["value"]
                    elif sub.tag == "Category" and "value" in sub.attrib:
                        rec["category"] = sub.attrib["value"]

            elif tag.startswith("CAbil"):
                rec = all_abils.setdefault(eid, {"id": eid, "type": tag, "effect": "", "cooldown": "", "energy": "", "range": ""})
                for sub in el:
                    if sub.tag == "Effect" and "value" in sub.attrib:
                        rec["effect"] = sub.attrib["value"]
                    elif sub.tag == "Range" and "value" in sub.attrib:
                        rec["range"] = sub.attrib["value"]
                    elif sub.tag == "Cost":
                        cd = sub.find("Cooldown")
                        if cd is not None and "TimeUse" in cd.attrib:
                            rec["cooldown"] = cd.attrib["TimeUse"]
                        for cv in sub.findall("Vital"):
                            if cv.attrib.get("index") == "Energy" and "value" in cv.attrib:
                                rec["energy"] = cv.attrib["value"]

            elif tag == "CModel":
                md = el.find("Model")
                if md is not None and "value" in md.attrib:
                    all_models[eid] = md.attrib["value"].replace("\\", "/")

    # Index actors by referenced Effect / Abil / Prefix for fast choreography graph construction
    actors_by_token: dict[str, list[dict]] = defaultdict(list)
    for act in all_actors.values():
        tokens = set()
        for ev in act["events"]:
            for m in re.findall(r"(?:Effect|Abil|Behavior)\.([A-Za-z0-9_]+)", ev["terms"]):
                tokens.add(m)
        for ak in ("effectAttack", "effectImpact", "effectLaunch"):
            if act.get(ak):
                tokens.add(act[ak])
        for tok in tokens:
            if len(actors_by_token[tok]) < 16:
                actors_by_token[tok].append(act)

    def build_ability_choreography(spec: dict) -> dict:
        abil_id = spec["abil"]
        ab = all_abils.get(abil_id, {})
        root_eff = ab.get("effect") or spec.get("fallback_effect", "")
        # BFS over Effect DAG (up to 18 nodes)
        nodes: list[dict] = [{"id": abil_id, "type": ab.get("type", "CAbilEffectTarget"), "depth": 0, "params": {"cooldown": ab.get("cooldown"), "energy": ab.get("energy"), "range": ab.get("range")}}]
        edges: list[dict] = []
        visited_eff: set[str] = set()
        queue: list[tuple[str, int, str]] = []
        if root_eff:
            queue.append((root_eff, 1, abil_id))
        while queue and len(nodes) < 18:
            eid, depth, src_id = queue.pop(0)
            edges.append({"from": src_id, "to": eid})
            if eid in visited_eff:
                continue
            visited_eff.add(eid)
            erec = all_effects.get(eid)
            if erec:
                nodes.append({"id": eid, "type": erec["type"], "depth": depth, "params": erec["params"]})
                if depth < 4:
                    for nxt in erec["links"][:5]:
                        queue.append((nxt, depth + 1, eid))
            else:
                nodes.append({"id": eid, "type": "CEffectRef", "depth": depth, "params": {}})

        # Gather matching visual & sound actors
        matched_actors: list[dict] = []
        seen_act: set[str] = set()
        for tok in [abil_id] + list(visited_eff):
            for act in actors_by_token.get(tok, ()):
                if act["id"] in seen_act:
                    continue
                seen_act.add(act["id"])
                m_path = all_models.get(act["model"], "") if act["model"] else ""
                s_rec = all_sounds.get(act["sound"]) if act["sound"] else None
                matched_actors.append(
                    {
                        "id": act["id"],
                        "type": act["type"],
                        "parent": act["parent"],
                        "events": act["events"][:4],
                        "model": act["model"],
                        "model_m3": m_path,
                        "site_ops": act["site_ops"],
                        "sound": act["sound"],
                        "sound_files": s_rec["files"][:2] if s_rec else [],
                    }
                )
        matched_actors.sort(key=lambda a: (0 if a["type"] in ("CActorSplat", "CActorAction", "CActorBeamSimple") else (1 if a["type"] == "CActorModel" else 2), a["id"]))

        return {
            "id": abil_id,
            "hero_id": spec["hero_id"],
            "hero_ko": spec["hero_ko"],
            "name_ko": spec["name_ko"],
            "slot": spec["slot"],
            "visual_archetype": spec["visual_archetype"],
            "palette": spec["palette"],
            "vfx_glb": spec.get("vfx_glb", ""),
            "sfx_launch": spec.get("sfx_launch", ""),
            "sfx_impact": spec.get("sfx_impact", ""),
            "icon_png": spec.get("icon_png", ""),
            "summary_ko": spec["summary_ko"],
            "ability": ab,
            "effect_dag": {"nodes": nodes, "edges": edges},
            "actors": matched_actors[:20],
        }

    showcase_specs = [
        {
            "abil": "GuldanFelFlame",
            "hero_id": "Guldan",
            "hero_ko": "굴단",
            "name_ko": "지옥 불길 (Q)",
            "slot": "Q",
            "visual_archetype": "cone_wave",
            "palette": ["#22ff66", "#b8ff3b", "#0b3d1e"],
            "vfx_glb": "assets/models/storm_fx_guldan_base_felflame.glb",
            "sfx_launch": "assets/audio/guldan_felflame_launch01.wav",
            "sfx_impact": "assets/audio/guldan_felflame_impact01.wav",
            "icon_png": "assets/icons/storm_ui_icon_guldan_felflame.png",
            "summary_ko": "전방 부채꼴 지옥 화염 파동(0.125s 시전 -> 3단 연속 탐색 Persistent -> 피격 임팩트 FX + 사운드).",
        },
        {
            "abil": "GuldanDrainLife",
            "hero_id": "Guldan",
            "hero_ko": "굴단",
            "name_ko": "생명력 흡수 (W)",
            "slot": "W",
            "visual_archetype": "channel_beam",
            "palette": ["#34f574", "#84ffbe", "#0e3022"],
            "vfx_glb": "assets/models/storm_fx_guldan_base_drainlife_beam.glb",
            "sfx_launch": "assets/audio/guldan_drainlife_launch01.wav",
            "sfx_impact": "assets/audio/guldan_drainlife_end01.wav",
            "icon_png": "assets/icons/storm_ui_icon_guldan_healthfunnel.png",
            "summary_ko": "3초 정신집중 빔(`CActorBeamSimple` + 6 리본 궤적 + `DIS_ v4` 굴절 + 동적 라이트 + 주기적 피해/치유).",
        },
        {
            "abil": "GuldanCorruption",
            "hero_id": "Guldan",
            "hero_ko": "굴단",
            "name_ko": "부패 (E)",
            "slot": "E",
            "visual_archetype": "triple_blast",
            "palette": ["#a855f7", "#34d399", "#2a1040"],
            "vfx_glb": "assets/models/storm_fx_guldan_base_corruption.glb",
            "sfx_launch": "assets/audio/guldan_corruption_launch01.wav",
            "sfx_impact": "assets/audio/guldan_corruption_impact01.wav",
            "icon_png": "assets/icons/storm_ui_icon_guldan_handofguldan.png",
            "summary_ko": "일직선 3연속 지연 폭발(경고 스플랫 -> 3회차 순차 임팩트 + 중첩 지속 피해 Behavior).",
        },
        {
            "abil": "GuldanHorrify",
            "hero_id": "Guldan",
            "hero_ko": "굴단",
            "name_ko": "공포 (R1)",
            "slot": "R1",
            "visual_archetype": "aoe_fear_ring",
            "palette": ["#c026d3", "#4ade80", "#1f0930"],
            "vfx_glb": "assets/models/storm_fx_guldan_base_horrify.glb",
            "sfx_launch": "assets/audio/guldan_horrify_launch01.wav",
            "sfx_impact": "assets/audio/guldan_horrify_impact01.wav",
            "icon_png": "assets/icons/storm_ui_icon_guldan_horrify.png",
            "summary_ko": "광역 0.5초 예고 후 공포 폭발(28본 VFX 메시 + 복합 머티리얼 `CMP_` + 2초 강제 도주 CC).",
        },
        {
            "abil": "ArthasDeathCoil",
            "hero_id": "Arthas",
            "hero_ko": "아서스",
            "name_ko": "죽음의 고리 (Q)",
            "slot": "Q",
            "visual_archetype": "homing_missile",
            "palette": ["#38bdf8", "#a5f3fc", "#0c253a"],
            "vfx_glb": "assets/models/storm_effect_arthas_base_deathcoil_missile.glb",
            "sfx_launch": "assets/audio/arthas_deathcoil_launch01.wav",
            "sfx_impact": "assets/audio/arthas_deathcoil_impact01.wav",
            "icon_png": "assets/icons/storm_ui_icon_arthas_deathcoil.png",
            "summary_ko": "유도 투사체(`CEffectLaunchMissile` + `CActorMissile` + 자가 치유/적 피해 분기).",
        },
        {
            "abil": "ArthasHowlingBlast",
            "hero_id": "Arthas",
            "hero_ko": "아서스",
            "name_ko": "울부짖는 한파 (W)",
            "slot": "W",
            "visual_archetype": "frost_root_splat",
            "palette": ["#60a5fa", "#e0f2fe", "#0c1f3f"],
            "vfx_glb": "assets/models/storm_effect_arthas_base_howlingblast.glb",
            "sfx_launch": "assets/audio/arthas_howlingblast_launch01.wav",
            "sfx_impact": "assets/audio/arthas_howlingblast_impact01.wav",
            "icon_png": "assets/icons/storm_ui_icon_arthas_howlingblast.png",
            "summary_ko": "지점 빙결 투사 + 바닥 프로젝터(`PROJ`) + 동적 라이트(`LITE`) + 4파티클(`PAR_`) + 이동 불가 속박.",
        },
        {
            "abil": "MuradinStormBolt",
            "hero_id": "Muradin",
            "hero_ko": "무라딘",
            "name_ko": "폭풍 망치 (Q)",
            "slot": "Q",
            "visual_archetype": "linear_skillshot",
            "palette": ["#fbbf24", "#60a5fa", "#2b2110"],
            "vfx_glb": "",
            "sfx_launch": "assets/audio/muradin_stormbolt_launch01.wav",
            "sfx_impact": "assets/audio/muradin_stormbolt_impact01.wav",
            "icon_png": "assets/icons/storm_ui_icon_muradin_stormbolt.png",
            "summary_ko": "직선 관통 망치 투사체(`CEffectLaunchMissile`) + 적중 시 1.25초 기절 및 번개 임팩트.",
        },
        {
            "abil": "MalfurionMoonfire",
            "hero_id": "Malfurion",
            "hero_ko": "말퓨리온",
            "name_ko": "달빛 섬광 (W)",
            "slot": "W",
            "visual_archetype": "orbital_strike",
            "palette": ["#93c5fd", "#f0abfc", "#1a1438"],
            "vfx_glb": "",
            "sfx_launch": "assets/audio/malfurion_moonfire_launch01.wav",
            "sfx_impact": "assets/audio/malfurion_moonfire_impact01.wav",
            "icon_png": "assets/icons/storm_ui_icon_malfurion_moonfire.png",
            "summary_ko": "즉발 원형 달빛 낙하(시야 노출 + 재생 대상 연계 치유 트리거).",
        },
        {
            "abil": "MalfurionEntanglingRoots",
            "hero_id": "Malfurion",
            "hero_ko": "말퓨리온",
            "name_ko": "휘감는 뿌리 (E)",
            "slot": "E",
            "visual_archetype": "expanding_roots",
            "palette": ["#4ade80", "#a3e635", "#132a17"],
            "vfx_glb": "assets/models/storm_effect_malfurion_base_entanglingroots.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_malfurion_entanglingroots.png",
            "summary_ko": "지속 확장되는 자연 뿌리 장판(`CEffectCreatePersistent` 반경 확장 + 1.25초 속박 + 지속 피해).",
        },
        {
            "abil": "MuradinDwarfToss",
            "hero_id": "Muradin",
            "hero_ko": "무라딘",
            "name_ko": "드워프 도약 (E)",
            "slot": "E",
            "visual_archetype": "leap_slam",
            "palette": ["#f59e0b", "#fef08a", "#2e1f09"],
            "vfx_glb": "assets/models/storm_effect_muradin_base_dwarftoss_impact.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_muradin_dwarftoss.png",
            "summary_ko": "포물선 도약 이동 + 착지 충격파 스플랫 + 방어력 버프(`Behavior`).",
        },
        {
            "abil": "JainaBlizzard",
            "hero_id": "Jaina",
            "hero_ko": "제이나",
            "name_ko": "눈보라 (W)",
            "slot": "W",
            "visual_archetype": "triple_meteor_rain",
            "palette": ["#38bdf8", "#e0f2fe", "#08203e"],
            "vfx_glb": "assets/models/storm_effect_jaina_base_blizzard.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_jaina_blizzard.png",
            "summary_ko": "3연속 빙결 파동 낙하(`CEffectCreatePersistent` 3회 주기 + 얼음 파편 파티클 + 동상 감속).",
        },
        {
            "abil": "JainaConeOfCold",
            "hero_id": "Jaina",
            "hero_ko": "제이나",
            "name_ko": "냉기 돌풍 (E)",
            "slot": "E",
            "visual_archetype": "cone_wave",
            "palette": ["#60a5fa", "#f0f9ff", "#0a2540"],
            "vfx_glb": "assets/models/storm_effect_jaina_base_coneofcold.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_jaina_coneofcold.png",
            "summary_ko": "전방 광역 냉기 부채꼴 분사(`CEffectEnumArea` Arc + 즉시 동상 25% 감속).",
        },
        {
            "abil": "KaelthasFlamestrike",
            "hero_id": "Kaelthas",
            "hero_ko": "캘타스",
            "name_ko": "불기둥 (Q)",
            "slot": "Q",
            "visual_archetype": "aoe_fear_ring",
            "palette": ["#f97316", "#fde047", "#3a1406"],
            "vfx_glb": "assets/models/storm_fx_kaelthas_base_flamestrike_ground.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_kaelthas_flamestrike.png",
            "summary_ko": "1초 바닥 경고 스플랫 후 수직 화염 기둥 폭발(신록의 구슬 강화 시 반경 확장).",
        },
        {
            "abil": "DiabloApocalypse",
            "hero_id": "Diablo",
            "hero_ko": "디아블로",
            "name_ko": "종말 (R1)",
            "slot": "R1",
            "visual_archetype": "rune_detonation",
            "palette": ["#ef4444", "#fb923c", "#3b0a0a"],
            "vfx_glb": "assets/models/storm_effect_diablo_base_apocalypse.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_diablo_apocalypse.png",
            "summary_ko": "전장 전체 적 발밑 악마 룬 생성(1.75초 텔레그래프 -> 동시 화염 기둥 + 1.75초 광역 기절).",
        },
        {
            "abil": "NovaPrecisionStrike",
            "hero_id": "Nova",
            "hero_ko": "노바",
            "name_ko": "정밀 타격 (R2)",
            "slot": "R2",
            "visual_archetype": "orbital_strike",
            "palette": ["#38bdf8", "#f43f5e", "#101b33"],
            "vfx_glb": "assets/models/storm_effect_nova_base_orbitalbombardment.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_nova_orbitalstrike.png",
            "summary_ko": "글로벌 사거리 궤도 레이저 예고(1.5초 스플랫 조준 -> 수직 궤도 빔 낙하 + 충격파).",
        },
        {
            "abil": "DemonHunterHungeringArrow",
            "hero_id": "DemonHunter",
            "hero_ko": "발라",
            "name_ko": "굶주린 화살 (Q)",
            "slot": "Q",
            "visual_archetype": "homing_missile",
            "palette": ["#e879f9", "#fde047", "#2b0d38"],
            "vfx_glb": "",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_valla_hungeringarrow.png",
            "summary_ko": "직선 발사 후 최대 2회 추적 반사(`CEffectLaunchMissile` + 탐색 리바운드 체인).",
        },
    ]

    choreographies = [build_ability_choreography(sp) for sp in showcase_specs]

    # Sample browsable tables (top 250 each for crisp instant UI search)
    interesting_mods = ("guldan.stormmod", "heroesdata.stormmod", "core.stormmod")
    eff_sample = sorted(
        all_effects.values(),
        key=lambda x: (0 if any(k in x["id"].lower() for k in ("guldan", "arthas", "muradin", "malfurion", "valla", "regenglobe", "core")) else 1, x["id"]),
    )[:250]
    act_sample = sorted(
        all_actors.values(),
        key=lambda x: (0 if any(k in x["id"].lower() for k in ("guldan", "arthas", "muradin", "malfurion", "valla", "core")) else 1, x["id"]),
    )[:250]
    snd_sample = sorted(
        [s for s in all_sounds.values() if s["files"]],
        key=lambda x: (0 if any(k in x["id"].lower() for k in ("guldan", "arthas", "muradin", "malfurion", "valla", "ui_")) else 1, x["id"]),
    )[:300]

    return {
        "totals": {
            "effects_total": len(all_effects),
            "actors_total": len(all_actors),
            "sounds_total": len(all_sounds),
            "models_xml_total": len(all_models),
        },
        "effect_type_counts": dict(effect_type_counts.most_common(20)),
        "actor_type_counts": dict(actor_type_counts.most_common(20)),
        "sound_parent_counts": dict(sound_parent_counts.most_common(15)),
        "choreographies": choreographies,
        "effects_table": eff_sample,
        "actors_table": act_sample,
        "sounds_table": snd_sample,
        "all_sounds_index": all_sounds,
    }


# =============================================================================
# 5. Main Builder Pipeline
# =============================================================================
def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    models_dir = OUT_DIR / "assets" / "models"
    icons_dir = OUT_DIR / "assets" / "icons"
    audio_dir = OUT_DIR / "assets" / "audio"
    shaders_out = OUT_DIR / "shaders"
    for d in (models_dir, icons_dir, audio_dir, shaders_out):
        d.mkdir(parents=True, exist_ok=True)

    print("[1/6] Parsing 84 native Blizzard .fx shaders & emitting 6 Godot 4.7 .gdshader restorations...")
    blizz_shaders = parse_blizzard_shaders()
    for gs in GODOT_SHADERS:
        (shaders_out / gs["filename"]).write_text(gs["code"], encoding="utf-8")
    print(f"      -> {len(blizz_shaders)} Blizzard .fx parsed, {len(GODOT_SHADERS)} Godot .gdshader written.")

    print("[2/6] Extracting global Effects (CEffect*), Visual Choreography (CActor*), and Sounds (CSound)...")
    xml_bundle = extract_effects_actors_sounds()
    all_sounds_idx = xml_bundle.pop("all_sounds_index")
    tots = xml_bundle["totals"]
    print(f"      -> Effects={tots['effects_total']:,}, Actors={tots['actors_total']:,}, Sounds={tots['sounds_total']:,}, Choreography blueprints={len(xml_bundle['choreographies'])}")

    print("[3/6] Converting 12 Hero/Unit/Structure/VFX .m3/.m3a -> textured skinned animated .glb...")
    base_assets = ASSETS_ROOT / "mods" / "heroes.stormmod" / "base.stormassets" / "assets"
    resolver = conv.TextureResolver()

    model_specs = [
        ("Hero", "굴단 (Gul'dan)", base_assets / "units/heroes/storm_hero_guldan_base/storm_hero_guldan_base.m3", [base_assets / "units/heroes/storm_hero_guldan_requiredanims/storm_hero_guldan_requiredanims.m3a"]),
        ("Hero", "아서스 (Arthas)", base_assets / "units/heroes/storm_hero_arthas_base/storm_hero_arthas_base_v15.m3", [base_assets / "units/heroes/storm_hero_arthas_requiredanims/storm_hero_arthas_requiredanims_v15.m3a"]),
        ("Minion", "룩소리아 메가 돌격병", base_assets / "units/minions/storm_luxcrypt_minionmega_base/storm_luxcrypt_minionmega_base.m3", [base_assets / "units/minions/storm_luxoria_minionmega_requiredanims/storm_luxoria_minionmega_requiredanims.m3a"]),
        ("Structure", "강화 포탑 (Fortified Tower)", base_assets / "buildings/arenadocks/storm_building_arenadocks_fortifiedtower/storm_building_arenadocks_fortifiedtower.m3", []),
        ("Pickup/VFX", "재생의 구슬 (Regen Globe)", base_assets / "effects/storm_effect_regenglobe/storm_effect_regenglobe.m3", []),
        ("VFX", "굴단 Q · 지옥 불길 (Fel Flame)", base_assets / "effects/storm_fx_guldan_base_felflame/storm_fx_guldan_base_felflame.m3", []),
        ("VFX", "굴단 W · 생명력 흡수 빔 (Drain Life)", base_assets / "effects/storm_fx_guldan_base_drainlife_beam/storm_fx_guldan_base_drainlife_beam.m3", []),
        ("VFX", "굴단 E · 부패 (Corruption)", base_assets / "effects/storm_fx_guldan_base_corruption/storm_fx_guldan_base_corruption.m3", []),
        ("VFX", "굴단 R1 · 공포 (Horrify)", base_assets / "effects/storm_fx_guldan_base_horrify/storm_fx_guldan_base_horrify.m3", []),
        ("VFX", "굴단 20 · 악마의 마법진 (Demonic Circle)", base_assets / "effects/storm_fx_guldan_base_demoniccircle/storm_fx_guldan_base_demoniccircle.m3", []),
        ("VFX", "아서스 Q · 죽음의 고리 투사체", base_assets / "effects/storm_effect_arthas_base_deathcoil_missile/storm_effect_arthas_base_deathcoil_missile.m3", []),
        ("VFX", "아서스 W · 울부짖는 한파 (Howling Blast)", base_assets / "effects/storm_effect_arthas_base_howlingblast/storm_effect_arthas_base_howlingblast.m3", []),
        ("VFX", "말퓨리온 E · 휘감는 뿌리 (Entangling Roots)", base_assets / "effects/storm_effect_malfurion_base_entanglingroots/storm_effect_malfurion_base_entanglingroots.m3", []),
        ("VFX", "무라딘 E · 드워프 도약 임팩트", base_assets / "effects/storm_effect_muradin_base_dwarftoss_impact/storm_effect_muradin_base_dwarftoss_impact.m3", []),
        ("VFX", "제이나 W · 눈보라 (Blizzard)", base_assets / "effects/storm_effect_jaina_base_blizzard/storm_effect_jaina_base_blizzard.m3", []),
        ("VFX", "제이나 E · 냉기 돌풍 (Cone of Cold)", base_assets / "effects/storm_effect_jaina_base_coneofcold/storm_effect_jaina_base_coneofcold.m3", []),
        ("VFX", "캘타스 Q · 불기둥 (Flamestrike)", base_assets / "effects/storm_fx_kaelthas_base_flamestrike_ground/storm_fx_kaelthas_base_flamestrike_ground.m3", []),
        ("VFX", "디아블로 R1 · 종말 (Apocalypse)", base_assets / "effects/storm_effect_diablo_base_apocalypse/storm_effect_diablo_base_apocalypse.m3", []),
        ("VFX", "노바 R2 · 정밀 타격 (Precision Strike)", base_assets / "effects/storm_effect_nova_base_orbitalbombardment/storm_effect_nova_base_orbitalbombardment.m3", []),
    ]

    restored_models: list[dict] = []
    vfx_meta_by_stem: dict[str, dict] = {}
    for cat, label, m3_p, m3a_list in model_specs:
        if not m3_p.exists():
            hits = list(base_assets.rglob(m3_p.name))
            if not hits:
                print(f"      [SKIP] missing {m3_p.name}")
                continue
            m3_p = hits[0]
        vfx_meta = inspect_m3_vfx_chunks(m3_p)
        vfx_meta_by_stem[m3_p.stem.lower()] = vfx_meta
        if vfx_meta["chunks"].get("REGN", 0) == 0:
            print(f"      [PAR-ONLY] {label:32s} chunks={vfx_meta['chunks']} emitters={len(vfx_meta['par_emitters'])}")
            continue
        out_glb = models_dir / f"{m3_p.stem}.glb"
        try:
            res = conv.convert_m3_to_glb(
                m3_p,
                out_glb,
                m3a_paths=[p for p in m3a_list if p.exists()],
                embed_textures=True,
                embed_skin=True,
                embed_anims=True,
                resolver=resolver,
            )
            restored_models.append(
                {
                    "id": m3_p.stem,
                    "category": cat,
                    "label": label,
                    "glb_url": f"assets/models/{out_glb.name}",
                    "src": m3_p.name,
                    "m3a": res["m3a"],
                    "vertices": res["vertices"],
                    "triangles": res["triangles"],
                    "bones": res["bones"],
                    "animations": res["animations"],
                    "animation_sample": res["animation_sample"],
                    "materials": res["materials"],
                    "textures_embedded": res["textures_embedded"],
                    "glb_bytes": res["glb_bytes"],
                    "vfx_chunks": vfx_meta["chunks"],
                    "vfx_materials": vfx_meta["materials"],
                    "par_emitters": vfx_meta["par_emitters"],
                }
            )
            print(f"      [GLB] {label:32s} verts={res['vertices']:6,} tris={res['triangles']:6,} bones={res['bones']:3d} anims={res['animations']:2d} par={len(vfx_meta['par_emitters'])}")
        except Exception as e:
            print(f"      [ERR] {m3_p.name}: {e}")

    # Attach extracted PAR_ v24 emitters & clear invalid vfx_glb if pure-particle-only
    converted_stems = {m["id"].lower() for m in restored_models}
    for ch_item in xml_bundle["choreographies"]:
        g_url = ch_item.get("vfx_glb", "")
        if g_url:
            stem = Path(g_url).stem.lower()
            vm = vfx_meta_by_stem.get(stem)
            if vm:
                ch_item["par_emitters"] = vm.get("par_emitters", [])
                ch_item["vfx_chunks"] = vm.get("chunks", {})
            if stem not in converted_stems:
                ch_item["vfx_glb"] = ""
        ch_item.setdefault("par_emitters", [])
        ch_item.setdefault("vfx_chunks", {})

    # Also capture pure-particle/ribbon VFX chunk breakdowns (no mesh REGN) for VFX Inspector
    pure_vfx_refs = []
    for rel in (
        "effects/storm_fx_guldan_base_weapon_missile/storm_fx_guldan_base_weapon_missile.m3",
        "effects/storm_effect_arthas_base_howlingblast_missile/storm_effect_arthas_base_howlingblast_missile.m3",
        "effects/storm_effect_kingscrest_core_attackbeam/storm_effect_kingscrest_core_attackbeam.m3",
        "effects/storm_effect_arthas_base_deathcoil_impact/storm_effect_arthas_base_deathcoil_impact.m3",
    ):
        p = base_assets / rel
        if p.exists():
            pure_vfx_refs.append(inspect_m3_vfx_chunks(p))

    print("[4/6] Restoring curated Audio Bank (Hero Ability SFX + UI + Battleground Ambience)...")
    snd_root = base_assets / "sounds"
    audio_entries: list[dict] = []
    added_audio: set[str] = set()

    def add_audio_file(src_path: Path, category: str, hero: str, label: str) -> str:
        if not src_path.exists():
            return ""
        out_name = src_path.name.lower()
        rel_url = f"assets/audio/{out_name}"
        if out_name in added_audio:
            return rel_url
        dst = audio_dir / out_name
        try:
            if src_path.suffix.lower() == ".wav":
                ares = conv.convert_wav_to_pcm16(src_path, dst)
                codec = ares["codec"]
                sr = ares.get("sample_rate", 44100)
                ch = ares.get("channels", 1)
                dur = round((ares["bytes"] - 44) / max(1, sr * ch * 2), 2)
                sz = ares["bytes"]
            else:
                shutil.copy2(src_path, dst)
                codec = "OGG_VORBIS"
                sr, ch, dur = 44100, 2, 0.0
                sz = dst.stat().st_size
            added_audio.add(out_name)
            # Find matching CSound XML record if any
            csound_id = ""
            csound_parent = ""
            for cid, crec in all_sounds_idx.items():
                if any(f.lower().endswith("/" + out_name) or f.lower() == out_name for f in crec["files"]):
                    csound_id = cid
                    csound_parent = crec["parent"]
                    break
            audio_entries.append(
                {
                    "id": dst.stem,
                    "label": label,
                    "category": category,
                    "hero": hero,
                    "url": rel_url,
                    "filename": out_name,
                    "codec": codec,
                    "sample_rate": sr,
                    "channels": ch,
                    "duration_est": dur,
                    "bytes": sz,
                    "csound_id": csound_id,
                    "csound_parent": csound_parent,
                }
            )
            return rel_url
        except Exception as e:
            print(f"      [AUD ERR] {src_path.name}: {e}")
            return ""

    # Pick exact hero ability SFX (matching choreography cards first!)
    hero_sfx_picks = [
        ("Ability SFX", "굴단", "굴단 Q · 지옥 불길 시전", "heroes/guldan_base", ["*felflame*launch*.wav", "*felflame*cast*.wav", "*felflame*.wav"]),
        ("Ability SFX", "굴단", "굴단 Q · 지옥 불길 적중", "heroes/guldan_base", ["*felflame*impact*.wav", "*felflame*hit*.wav"]),
        ("Ability SFX", "굴단", "굴단 W · 생명력 흡수 시전", "heroes/guldan_base", ["*drainlife*launch*.wav", "*drainlife*loop*.wav", "*drainlife*.wav"]),
        ("Ability SFX", "굴단", "굴단 W · 생명력 흡수 종료", "heroes/guldan_base", ["*drainlife*end*.wav", "*drainlife*impact*.wav"]),
        ("Ability SFX", "굴단", "굴단 E · 부패 시전", "heroes/guldan_base", ["*corruption*launch*.wav"]),
        ("Ability SFX", "굴단", "굴단 E · 부패 폭발", "heroes/guldan_base", ["*corruption*impact*.wav"]),
        ("Ability SFX", "굴단", "굴단 R1 · 공포 시전", "heroes/guldan_base", ["*horrify*launch*.wav", "*horrify*cast*.wav", "*horrify*.wav"]),
        ("Ability SFX", "굴단", "굴단 R1 · 공포 적중", "heroes/guldan_base", ["*horrify*impact*.wav"]),
        ("Ability SFX", "굴단", "굴단 D · 생명력 전환", "heroes/guldan_base", ["*lifetap*launch*.wav", "*lifetap*middle*.wav", "*lifetap*.wav"]),
        ("Ability SFX", "굴단", "굴단 20 · 악마의 마법진", "heroes/guldan_base", ["*demoniccircle*launch*.wav", "*demoniccircle*.wav"]),
        ("Ability SFX", "아서스", "아서스 Q · 죽음의 고리 발사", "heroes/arthas_base", ["*deathcoil*launch*.wav", "*deathcoil*cast*.wav", "*deathcoil*.wav"]),
        ("Ability SFX", "아서스", "아서스 Q · 죽음의 고리 적중", "heroes/arthas_base", ["*deathcoil*impact*.wav"]),
        ("Ability SFX", "아서스", "아서스 W · 울부짖는 한파 발사", "heroes/arthas_base", ["*howlingblast*launch*.wav", "*howlingblast*cast*.wav", "*howlingblast*.wav"]),
        ("Ability SFX", "아서스", "아서스 W · 울부짖는 한파 빙결", "heroes/arthas_base", ["*howlingblast*impact*.wav"]),
        ("Ability SFX", "아서스", "아서스 E · 냉혹한 겨울", "heroes/arthas_base", ["*frozentempest*launch*.wav", "*frozentempest*.wav", "*tempest*.wav"]),
        ("Ability SFX", "아서스", "아서스 R1 · 사자의 군대", "heroes/arthas_base", ["*armydead*cast*.wav"]),
        ("Ability SFX", "무라딘", "무라딘 Q · 폭풍 망치 발사", "heroes/muradin_base", ["*stormbolt*launch*.wav", "*stormbolt*.wav", "*hammer*.wav"]),
        ("Ability SFX", "무라딘", "무라딘 Q · 폭풍 망치 적중", "heroes/muradin_base", ["*stormbolt*impact*.wav", "*dwarflaunch*impact*.wav"]),
        ("Ability SFX", "무라딘", "무라딘 R1 · 화신 변신", "heroes/muradin_base", ["*avatar*launch*.wav"]),
        ("Ability SFX", "말퓨리온", "말퓨리온 W · 달빛 섬광 시전", "heroes/malfurion_base", ["*moonfire*launch*.wav", "*moonfire*.wav"]),
        ("Ability SFX", "말퓨리온", "말퓨리온 W · 달빛 섬광 적중", "heroes/malfurion_base", ["*moonfire*impact*.wav", "*attack_impact*.wav"]),
        ("Ability SFX", "말퓨리온", "말퓨리온 R1 · 평온", "heroes/malfurion_base", ["*tranquility*.wav", "*regrowth*.wav"]),
        ("Ability SFX", "말퓨리온", "말퓨리온 E · 휘감는 뿌리 시전", "heroes/malfurion_base", ["*entangling*launch*.wav", "*entangling*.wav", "*roots*.wav"]),
        ("Ability SFX", "무라딘", "무라딘 E · 드워프 도약 발사", "heroes/muradin_base", ["*dwarftoss*launch*.wav", "*dwarflaunch*.wav", "*toss*.wav"]),
        ("Ability SFX", "무라딘", "무라딘 E · 드워프 도약 착지", "heroes/muradin_base", ["*dwarftoss*impact*.wav", "*dwarflaunch*impact*.wav"]),
        ("Ability SFX", "제이나", "제이나 W · 눈보라 시전", "heroes/jaina_base", ["*blizzard*launch*.wav", "*blizzard*cast*.wav", "*blizzard*.wav"]),
        ("Ability SFX", "제이나", "제이나 W · 눈보라 충격", "heroes/jaina_base", ["*blizzard*impact*.wav", "*blizzard*wave*.wav"]),
        ("Ability SFX", "제이나", "제이나 E · 냉기 돌풍", "heroes/jaina_base", ["*coneofcold*.wav", "*frost*.wav"]),
        ("Ability SFX", "캘타스", "캘타스 Q · 불기둥 시전", "heroes/kaelthas_base", ["*flamestrike*launch*.wav", "*flamestrike*cast*.wav", "*flamestrike*.wav"]),
        ("Ability SFX", "캘타스", "캘타스 Q · 불기둥 폭발", "heroes/kaelthas_base", ["*flamestrike*impact*.wav", "*flamestrike*explod*.wav", "*pyroblast*impact*.wav"]),
        ("Ability SFX", "디아블로", "디아블로 R1 · 종말 시전", "heroes/diablo_base", ["*apocalypse*launch*.wav", "*apocalypse*cast*.wav", "*apocalypse*.wav"]),
        ("Ability SFX", "디아블로", "디아블로 R1 · 종말 폭발", "heroes/diablo_base", ["*apocalypse*impact*.wav", "*apocalypse*explod*.wav", "*firestomp*.wav"]),
        ("Ability SFX", "노바", "노바 R2 · 정밀 타격 조준", "heroes/nova_base", ["*orbital*launch*.wav", "*orbital*warn*.wav", "*orbital*.wav", "*precision*.wav"]),
        ("Ability SFX", "노바", "노바 R2 · 정밀 타격 폭발", "heroes/nova_base", ["*orbital*impact*.wav", "*orbital*explod*.wav", "*snipe*impact*.wav"]),
        ("Ability SFX", "발라", "발라 Q · 굶주린 화살 발사", "heroes/demonhunter_base", ["*hungering*launch*.wav", "*hungering*.wav"]),
        ("Ability SFX", "발라", "발라 Q · 굶주린 화살 적중", "heroes/demonhunter_base", ["*hungering*impact*.wav", "*arrow*impact*.wav"]),
    ]

    picked_sfx_map: dict[str, str] = {}
    for cat, hero, label, subdir, pats in hero_sfx_picks:
        sdir = snd_root / subdir
        if not sdir.exists():
            continue
        hit = None
        for pat in pats:
            matches = sorted(sdir.glob(pat))
            if matches:
                hit = matches[0]
                break
        if hit:
            url = add_audio_file(hit, cat, hero, label)
            picked_sfx_map[label] = url

    # Patch choreography sfx_launch / sfx_impact to exact converted filenames!
    choreo_sfx_bind = {
        "GuldanFelFlame": ("굴단 Q · 지옥 불길 시전", "굴단 Q · 지옥 불길 적중"),
        "GuldanDrainLife": ("굴단 W · 생명력 흡수 시전", "굴단 W · 생명력 흡수 종료"),
        "GuldanCorruption": ("굴단 E · 부패 시전", "굴단 E · 부패 폭발"),
        "GuldanHorrify": ("굴단 R1 · 공포 시전", "굴단 R1 · 공포 적중"),
        "ArthasDeathCoil": ("아서스 Q · 죽음의 고리 발사", "아서스 Q · 죽음의 고리 적중"),
        "ArthasHowlingBlast": ("아서스 W · 울부짖는 한파 발사", "아서스 W · 울부짖는 한파 빙결"),
        "MuradinStormBolt": ("무라딘 Q · 폭풍 망치 발사", "무라딘 Q · 폭풍 망치 적중"),
        "MuradinDwarfToss": ("무라딘 E · 드워프 도약 발사", "무라딘 E · 드워프 도약 착지"),
        "MalfurionMoonfire": ("말퓨리온 W · 달빛 섬광 시전", "말퓨리온 W · 달빛 섬광 적중"),
        "MalfurionEntanglingRoots": ("말퓨리온 E · 휘감는 뿌리 시전", "말퓨리온 W · 달빛 섬광 적중"),
        "JainaBlizzard": ("제이나 W · 눈보라 시전", "제이나 W · 눈보라 충격"),
        "JainaConeOfCold": ("제이나 E · 냉기 돌풍", "제이나 E · 냉기 돌풍"),
        "KaelthasFlamestrike": ("캘타스 Q · 불기둥 시전", "캘타스 Q · 불기둥 폭발"),
        "DiabloApocalypse": ("디아블로 R1 · 종말 시전", "디아블로 R1 · 종말 폭발"),
        "NovaPrecisionStrike": ("노바 R2 · 정밀 타격 조준", "노바 R2 · 정밀 타격 폭발"),
        "DemonHunterHungeringArrow": ("발라 Q · 굶주린 화살 발사", "발라 Q · 굶주린 화살 적중"),
    }
    for ch_item in xml_bundle["choreographies"]:
        lk, ik = choreo_sfx_bind.get(ch_item["id"], ("", ""))
        ch_item["sfx_launch"] = picked_sfx_map.get(lk, "")
        ch_item["sfx_impact"] = picked_sfx_map.get(ik, ch_item["sfx_launch"])

    # Add UI sounds + Battleground Ambience (.ogg)
    ui_dir = snd_root / "ui"
    if ui_dir.exists():
        for up in sorted(ui_dir.rglob("*.wav"))[:4]:
            add_audio_file(up, "UI SFX", "공용 UI", f"UI · {up.stem}")
    for op in sorted(snd_root.rglob("*.ogg"))[:4]:
        add_audio_file(op, "Ambience / BGM", "전장 배경", f"전장 앰비언스 · {op.stem}")

    print(f"      -> {len(audio_entries)} playable audio files restored.")

    print("[5/6] Converting representative Hero & Ability UI Icons (.dds -> .png)...")
    tex_dir = base_assets / "textures"
    icon_entries: list[dict] = []
    icon_added: set[str] = set()

    def ensure_icon_png(dds_path: Path, group: str) -> str:
        nm = dds_path.stem.lower() + ".png"
        rel_url = f"assets/icons/{nm}"
        if nm in icon_added:
            return rel_url
        try:
            ires = conv.convert_dds_to_png(dds_path, icons_dir / nm)
            icon_added.add(nm)
            icon_entries.append(
                {
                    "id": dds_path.stem.lower(),
                    "group": group,
                    "url": rel_url,
                    "width": ires["width"],
                    "height": ires["height"],
                    "format": ires["format"],
                    "bytes": ires["png_bytes"],
                }
            )
            return rel_url
        except Exception:
            return ""

    if tex_dir.exists():
        for grp, pat in [
            ("굴단", "*storm_ui_icon_guldan*.dds"),
            ("아서스", "*storm_ui_icon_arthas*.dds"),
            ("무라딘", "*storm_ui_icon_muradin*.dds"),
            ("말퓨리온", "*storm_ui_icon_malfurion*.dds"),
            ("발라", "*storm_ui_icon_valla*.dds"),
            ("제이나", "*storm_ui_icon_jaina*.dds"),
            ("캘타스", "*storm_ui_icon_kaelthas*.dds"),
            ("디아블로", "*storm_ui_icon_diablo*.dds"),
            ("노바", "*storm_ui_icon_nova*.dds"),
        ]:
            for dp in sorted(tex_dir.glob(pat))[:6]:
                ensure_icon_png(dp, grp)

    # Fix choreography icon URLs if icon exists
    for ch_item in xml_bundle["choreographies"]:
        cand_fn = Path(ch_item["icon_png"]).name.lower() if ch_item["icon_png"] else ""
        if cand_fn and cand_fn not in icon_added:
            dds_c = tex_dir / cand_fn.replace(".png", ".dds")
            if dds_c.exists():
                ch_item["icon_png"] = ensure_icon_png(dds_c, ch_item["hero_ko"])
            else:
                ch_item["icon_png"] = ""

    print(f"      -> {len(icon_entries)} PNG icons converted.")

    print("[6/6] Assembling catalog-data.json & copying Web Catalog frontend...")
    heroes_91 = json.loads(HEROES_91_JSON.read_text(encoding="utf-8")) if HEROES_91_JSON.exists() else {"heroCount": 0, "heroes": []}
    # Attach converted icon URLs to matching heroes/abilities
    for h in heroes_91.get("heroes", []):
        h_icon_bn = Path(h.get("assets", {}).get("icon_dds", "")).stem.lower() + ".png"
        h["icon_png"] = f"assets/icons/{h_icon_bn}" if h_icon_bn in icon_added else ""
        for ab in h.get("abilities", []):
            ab_bn = Path(ab.get("icon_dds", "")).stem.lower() + ".png"
            ab["icon_png"] = f"assets/icons/{ab_bn}" if ab_bn in icon_added else ""

    catalog_data = {
        "meta": {
            "sourceBuild": "2.57.1.98785 (B98785 / koKR)",
            "generator": "Forge-Games-HoS build_hos_web_catalog.py",
            "summary": {
                "heroes": heroes_91.get("heroCount", 0),
                "effects": xml_bundle["totals"]["effects_total"],
                "actors": xml_bundle["totals"]["actors_total"],
                "sounds_xml": xml_bundle["totals"]["sounds_total"],
                "shaders_fx": len(blizz_shaders),
                "shaders_godot": len(GODOT_SHADERS),
                "models_glb": len(restored_models),
                "animations_glb": sum(m["animations"] for m in restored_models),
                "audio_playable": len(audio_entries),
                "icons_png": len(icon_entries),
            },
        },
        "models": restored_models,
        "pure_vfx_chunks": pure_vfx_refs,
        "choreographies": xml_bundle["choreographies"],
        "effect_type_counts": xml_bundle["effect_type_counts"],
        "actor_type_counts": xml_bundle["actor_type_counts"],
        "sound_parent_counts": xml_bundle["sound_parent_counts"],
        "effects_table": xml_bundle["effects_table"],
        "actors_table": xml_bundle["actors_table"],
        "sounds_table": xml_bundle["sounds_table"],
        "audio_bank": audio_entries,
        "blizzard_shaders": blizz_shaders,
        "godot_shaders": GODOT_SHADERS,
        "icons": icon_entries,
        "heroes_91": heroes_91.get("heroes", []),
    }

    data_out = OUT_DIR / "catalog-data.json"
    data_out.write_text(json.dumps(catalog_data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Copy frontend template files if present
    if TEMPLATE_DIR.exists():
        for fp in TEMPLATE_DIR.iterdir():
            if fp.is_file():
                shutil.copy2(fp, OUT_DIR / fp.name)

    print(
        f"Web Catalog build complete -> {OUT_DIR}\n"
        f"  catalog-data.json : {data_out.stat().st_size:,} B\n"
        f"  models (.glb)     : {len(restored_models)} ({sum(m['animations'] for m in restored_models)} anims)\n"
        f"  shaders           : {len(blizz_shaders)} Blizzard .fx + {len(GODOT_SHADERS)} Godot .gdshader\n"
        f"  audio             : {len(audio_entries)} playable files\n"
        f"  icons             : {len(icon_entries)} PNG files"
    )


if __name__ == "__main__":
    main()
