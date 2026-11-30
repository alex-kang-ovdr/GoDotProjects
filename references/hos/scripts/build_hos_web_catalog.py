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


def inspect_m3_vfx_chunks(
    m3_path: Path,
    *,
    resolver: conv.TextureResolver | None = None,
    vfx_tex_dir: Path | None = None,
    vfx_tex_cache: dict | None = None,
) -> dict:
    b = m3_path.read_bytes()
    entries, idx_off = conv._parse_md34(b, str(m3_path))
    idx_cnt = len(entries)
    counts: dict[str, int] = {}
    textures: list[str] = []
    mat_blend_modes: list[dict] = []
    seq_names: list[str] = []
    par_emitters: list[dict] = []
    rib_emitters: list[dict] = []
    proj_decals: list[dict] = []
    lights: list[dict] = []
    vfx_textures: list[dict] = []
    seen_vfx_tex: set[str] = set()

    blend_labels = {0: "Opaque", 1: "AlphaBlend", 2: "Add", 3: "AlphaAdd", 4: "Mod", 5: "Mod2x"}

    def read_layr_tex(mat_base: int, field_off: int) -> str:
        if mat_base + field_off + 12 > len(b):
            return ""
        c, ref, _ = struct.unpack_from("<III", b, mat_base + field_off)
        if c >= 1 and 0 < ref < idx_cnt and entries[ref][0] == "LAYR":
            lo = entries[ref][1]
            lc, lref, _ = struct.unpack_from("<III", b, lo + 4)
            if lc > 1:
                return conv._md34_char(b, entries, lref)
        return ""

    # Pass 1: MATM & MAT_ v19 (exact_stride = 340) so PAR_/RIB_/PROJ can resolve real textures!
    matm_table: list[tuple[int, int]] = []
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
        elif tag == "MATM":
            for k in range(cnt):
                matm_table.append(struct.unpack_from("<II", b, off + k * 8))
        elif tag == "MAT_":
            stride = 340 if ver == 19 else (conv._md34_span(entries, idx_off, i) // max(cnt, 1))
            for k in range(cnt):
                base = off + k * stride
                if base + 24 <= len(b):
                    nref = struct.unpack_from("<I", b, base + 4)[0]
                    mname = conv._md34_char(b, entries, nref) or f"mat_{k}"
                    flags, blend = struct.unpack_from("<II", b, base + 16)
                    mat_blend_modes.append(
                        {
                            "index": k,
                            "name": mname,
                            "flags": hex(flags),
                            "blend_raw": blend,
                            "blend": blend_labels.get(blend, f"Mode_{blend}"),
                            "diff": read_layr_tex(base, 52),
                            "emis": read_layr_tex(base, 100),
                            "alpha1": read_layr_tex(base, 148),
                            "alpha2": read_layr_tex(base, 160),
                        }
                    )

    def resolve_matm(matm_i: int) -> dict | None:
        if 0 <= matm_i < len(matm_table):
            m_type, m_sub = matm_table[matm_i]
            if m_type == 1 and 0 <= m_sub < len(mat_blend_modes):
                return mat_blend_modes[m_sub]
        if 0 <= matm_i < len(mat_blend_modes):
            return mat_blend_modes[matm_i]
        return None

    def export_mat_png(mat_info: dict | None, role: str, flipbook: list[int] | None = None) -> tuple[str, str, int, int]:
        if not mat_info or resolver is None or vfx_tex_dir is None:
            return "", "", 0, 0
        color_rel = mat_info.get("emis") or mat_info.get("diff") or ""
        alpha_rel = mat_info.get("alpha1") or mat_info.get("alpha2") or ""
        c_path = resolver.resolve(color_rel, m3_path) if color_rel else None
        a_path = resolver.resolve(alpha_rel, m3_path) if alpha_rel else None
        if c_path is None and a_path is None:
            return "", "", 0, 0
        blend_raw = int(mat_info.get("blend_raw", 1))
        slug_parts = [c_path.stem.lower() if c_path else "mask"]
        if a_path and a_path != c_path:
            slug_parts.append(a_path.stem.lower()[:22])
        slug_parts.append(f"b{blend_raw}")
        out_name = re.sub(r"[^a-z0-9_]+", "_", "_".join(slug_parts))[:76] + ".png"
        rel_url = f"assets/vfx_tex/{out_name}"
        src_dds = (c_path or a_path).name

        cache = vfx_tex_cache if vfx_tex_cache is not None else {}
        if out_name in cache:
            w, h = cache[out_name]
        else:
            try:
                png_bytes, meta = conv.compose_vfx_rgba_png(c_path, a_path, blend_mode=blend_raw, max_dim=256)
                (vfx_tex_dir / out_name).write_bytes(png_bytes)
                w, h = meta["width"], meta["height"]
                cache[out_name] = (w, h)
            except Exception:
                return "", src_dds, 0, 0

        if rel_url not in seen_vfx_tex:
            seen_vfx_tex.add(rel_url)
            vfx_textures.append(
                {
                    "url": rel_url,
                    "role": role,
                    "mat": mat_info.get("name", ""),
                    "blend": mat_info.get("blend", "AlphaBlend"),
                    "src_dds": src_dds,
                    "alpha_dds": a_path.name if (a_path and a_path != c_path) else "",
                    "flipbook": flipbook or [1, 1],
                    "width": w,
                    "height": h,
                }
            )
        return rel_url, src_dds, w, h

    # Pass 2: Extract SD2V/SDR3 VFX animation curves + PAR_ v24 (flipbook + rate_curve + sprite PNG), RIB_ v9, PROJ v5, LITE v7
    sd2v_tracks, sdr3_tracks = conv.extract_md34_vfx_tracks(b, entries, idx_off)
    if sd2v_tracks:
        counts["SD2V"] = len(sd2v_tracks)
    if sdr3_tracks:
        counts["SDR3"] = len(sdr3_tracks)

    for i, (tag, off, cnt, ver) in enumerate(entries):
        if tag == "PAR_":
            stride = 1496 if ver == 24 else (conv._md34_span(entries, idx_off, i) // max(cnt, 1))
            for k in range(min(cnt, 10)):
                base = off + k * stride
                if base + 540 > len(b):
                    continue
                bone_i, matm_i = struct.unpack_from("<II", b, base)
                spd1 = _safe_f32(b, base + 20, 0.0, 200.0, 1.0)
                spd2 = _safe_f32(b, base + 40, 0.0, 200.0, spd1)
                life1 = _safe_f32(b, base + 140, 0.05, 30.0, 0.6)
                life2 = _safe_f32(b, base + 160, 0.05, 30.0, life1)
                c1 = b[base + 300 : base + 304]
                c2 = b[base + 320 : base + 324]
                c3 = b[base + 340 : base + 344]
                rate = _safe_f32(b, base + 412, 0.0, 500.0, 20.0)
                # Verified SDR3 emission-rate keyframe animId at PAR_ v24 +408 or +404
                rate_curve = None
                for r_off in (408, 404):
                    if base + r_off + 4 <= len(b):
                        r_aid = struct.unpack_from("<I", b, base + r_off)[0]
                        if r_aid in sdr3_tracks:
                            rate_curve = sdr3_tracks[r_aid]
                            break
                peak_rate = max([rate] + (rate_curve["vals"] if rate_curve else []))
                sz1 = _safe_f32(b, base + 508, 0.01, 20.0, 0.2)
                sz2 = _safe_f32(b, base + 528, 0.01, 20.0, sz1)
                # Verified flipbook cols x rows at PAR_ v24 +728
                fb_cols, fb_rows = 1, 1
                if base + 732 <= len(b):
                    fc, fr = struct.unpack_from("<HH", b, base + 728)
                    if 1 <= fc <= 16 and 1 <= fr <= 16 and fc * fr <= 64:
                        fb_cols, fb_rows = fc, fr
                minfo = resolve_matm(matm_i)
                tex_url, src_dds, tw, th = export_mat_png(minfo, "PAR_", [fb_cols, fb_rows])
                em_rec = {
                    "index": k,
                    "bone": bone_i,
                    "matm": matm_i,
                    "mat_name": minfo["name"] if minfo else f"matm_{matm_i}",
                    "blend": minfo["blend"] if minfo else "AlphaBlend",
                    "texture": tex_url,
                    "src_dds": src_dds,
                    "flipbook": [fb_cols, fb_rows],
                    "speed": [spd1, spd2],
                    "lifespan": [life1, life2],
                    "rate": rate,
                    "peak_rate": round(peak_rate, 2),
                    "size": [sz1, sz2],
                    "color_start": _bgra_to_hex(c1[0], c1[1], c1[2]),
                    "color_mid": _bgra_to_hex(c2[0], c2[1], c2[2]),
                    "color_end": _bgra_to_hex(c3[0], c3[1], c3[2]),
                    "alpha_start": round(c1[3] / 255.0, 2),
                    "alpha_mid": round(c2[3] / 255.0, 2),
                    "alpha_end": round(c3[3] / 255.0, 2),
                }
                if rate_curve:
                    em_rec["rate_curve"] = rate_curve
                par_emitters.append(em_rec)
        elif tag == "RIB_":
            stride = 760 if ver == 9 else (conv._md34_span(entries, idx_off, i) // max(cnt, 1))
            for k in range(min(cnt, 8)):
                base = off + k * stride
                if base + 8 > len(b):
                    continue
                bone_i, matm_i = struct.unpack_from("<II", b, base)
                minfo = resolve_matm(matm_i)
                tex_url, src_dds, _, _ = export_mat_png(minfo, "RIB_")
                rib_emitters.append(
                    {
                        "index": k,
                        "bone": bone_i,
                        "matm": matm_i,
                        "mat_name": minfo["name"] if minfo else f"rib_{k}",
                        "blend": minfo["blend"] if minfo else "Add",
                        "texture": tex_url,
                        "src_dds": src_dds,
                    }
                )
        elif tag == "PROJ":
            stride = conv._md34_span(entries, idx_off, i) // max(cnt, 1)
            for k in range(min(cnt, 6)):
                base = off + k * stride
                if base + 12 > len(b):
                    continue
                p_type, bone_i, matm_i = struct.unpack_from("<III", b, base)
                minfo = resolve_matm(matm_i)
                tex_url, src_dds, _, _ = export_mat_png(minfo, "PROJ")
                proj_decals.append(
                    {
                        "index": k,
                        "type": p_type,
                        "bone": bone_i,
                        "matm": matm_i,
                        "mat_name": minfo["name"] if minfo else f"proj_{k}",
                        "blend": minfo["blend"] if minfo else "AlphaBlend",
                        "texture": tex_url,
                        "src_dds": src_dds,
                    }
                )
        elif tag == "LITE":
            stride = 224 if ver == 7 else (conv._md34_span(entries, idx_off, i) // max(cnt, 1))
            for k in range(min(cnt, 4)):
                base = off + k * stride
                if base + 40 > len(b):
                    continue
                l_type, bone_i = struct.unpack_from("<HH", b, base)
                lr = _safe_f32(b, base + 24, 0.0, 4.0, 0.4)
                lg = _safe_f32(b, base + 28, 0.0, 4.0, 0.7)
                lb = _safe_f32(b, base + 32, 0.0, 4.0, 1.0)
                hx = f"#{min(255, int(lr * 255)):02x}{min(255, int(lg * 255)):02x}{min(255, int(lb * 255)):02x}"
                lights.append({"index": k, "type": l_type, "bone": bone_i, "rgb": [lr, lg, lb], "color": hx})

    # Export up to 2 primary MAT_ textures too if vfx_textures is sparse
    for mi in mat_blend_modes[:4]:
        if len(vfx_textures) >= 8:
            break
        if mi.get("emis") or mi.get("alpha1"):
            export_mat_png(mi, "MAT_")

    return {
        "src": m3_path.name,
        "bytes": len(b),
        "chunks": counts,
        "sequences": seq_names[:16],
        "materials": [{"name": m["name"], "flags": m["flags"], "blend_raw": m["blend_raw"], "blend": m["blend"]} for m in mat_blend_modes[:12]],
        "textures": textures[:16],
        "par_emitters": par_emitters,
        "rib_emitters": rib_emitters,
        "proj_decals": proj_decals,
        "lights": lights,
        "vfx_textures": vfx_textures,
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
            "vfx_glb": "assets/models/storm_effect_muradin_base_stormbolt_missile.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_muradin_stormbolt.png",
            "summary_ko": "직선 관통 망치 투사체(`CEffectLaunchMissile` + `RIB_:1` 궤적 + `PAR_:2` 번개 파티클 + 1.25초 기절).",
        },
        {
            "abil": "MalfurionMoonfire",
            "hero_id": "Malfurion",
            "hero_ko": "말퓨리온",
            "name_ko": "달빛 섬광 (W)",
            "slot": "W",
            "visual_archetype": "orbital_strike",
            "palette": ["#93c5fd", "#f0abfc", "#1a1438"],
            "vfx_glb": "assets/models/storm_effect_malfurion_base_moonfire.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_malfurion_moonfire.png",
            "summary_ko": "즉발 원형 달빛 낙하(`REGN:6`, `PAR_:4`, `PROJ:1` 바닥 문양 + 시야 노출 + 재생 연계 치유).",
        },
        {
            "abil": "MalfurionEntanglingRoots",
            "hero_id": "Malfurion",
            "hero_ko": "말퓨리온",
            "name_ko": "휘감는 뿌리 (E)",
            "slot": "E",
            "visual_archetype": "expanding_roots",
            "palette": ["#4ade80", "#a3e635", "#132a17"],
            "vfx_glb": "assets/models/storm_effect_malfurion_base_entanglingroots_impact.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_malfurion_entanglingroots.png",
            "summary_ko": "지속 확장되는 자연 뿌리 장판(`CEffectCreatePersistent` 반경 확장 + `LITE:1` + `PAR_:2` + 1.25초 속박).",
        },
        {
            "abil": "MalfurionTranquility",
            "hero_id": "Malfurion",
            "hero_ko": "말퓨리온",
            "name_ko": "평온 (R1)",
            "slot": "R1",
            "visual_archetype": "expanding_roots",
            "palette": ["#34d399", "#fef08a", "#0d2b1d"],
            "vfx_glb": "assets/models/storm_effect_malfurion_base_tranquility.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_malfurion_tranquility.png",
            "summary_ko": "광역 지속 치유 오라(`LITE:1` + `PAR_:4` 치유 잎사귀 파티클 + `PROJ:1` 자연 마법진 스플랫).",
        },
        {
            "abil": "MuradinDwarfToss",
            "hero_id": "Muradin",
            "hero_ko": "무라딘",
            "name_ko": "드워프 도약 (E)",
            "slot": "E",
            "visual_archetype": "leap_slam",
            "palette": ["#f59e0b", "#fef08a", "#2e1f09"],
            "vfx_glb": "assets/models/storm_effect_muradin_base_dwarftoss.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_muradin_dwarftoss.png",
            "summary_ko": "포물선 도약 이동 + 착지 충격파(`DIS_:1` 굴절 + `PAR_:5` 파편 + `PROJ:1` 지면 균열 스플랫).",
        },
        {
            "abil": "ArthasSummonSindragosa",
            "hero_id": "Arthas",
            "hero_ko": "아서스",
            "name_ko": "신드라고사 소환 (R2)",
            "slot": "R2",
            "visual_archetype": "cone_wave",
            "palette": ["#38bdf8", "#e0f2fe", "#081c36"],
            "vfx_glb": "assets/models/storm_effect_arthas_base_sindragosa.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_arthas_summonsindragosa.png",
            "summary_ko": "거대 서리고룡 활공 브레스(`REGN:3`, `MAT_:8`, `PAR_:7` 빙결 폭풍 이미터 + 포탑/돌격병 20초 빙결).",
        },
        {
            "abil": "JainaFrostbolt",
            "hero_id": "Jaina",
            "hero_ko": "제이나",
            "name_ko": "얼음 화살 (Q)",
            "slot": "Q",
            "visual_archetype": "linear_skillshot",
            "palette": ["#38bdf8", "#e0f2fe", "#08203e"],
            "vfx_glb": "assets/models/storm_effect_jaina_base_frostbolt_missile.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_jaina_frostbolt.png",
            "summary_ko": "고속 빙결 창 투사체(`SEQS:4`, `PAR_:3` 눈결정·냉기 안개 이미터 + 동상 부여).",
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
            "summary_ko": "3연속 빙결 파동 낙하(`PAR_:5` 눈송이 4x4·폭발 8x8·수정 3x3 플립북 + `PROJ:1` 빙결 스플랫).",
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
            "summary_ko": "전방 광역 냉기 부채꼴 분사(`26본`, `REGN:3`, `PROJ:1` 바닥 빙결 + 즉시 동상 25% 감속).",
        },
        {
            "abil": "JainaRingOfFrost",
            "hero_id": "Jaina",
            "hero_ko": "제이나",
            "name_ko": "서리 고리 (R1)",
            "slot": "R1",
            "visual_archetype": "frost_root_splat",
            "palette": ["#38bdf8", "#bae6fd", "#061b34"],
            "vfx_glb": "assets/models/storm_fx_jaina_base_ringoffrost.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_jaina_ringoffrost.png",
            "summary_ko": "1.5초 예고 후 도넛형 고리 빙결 폭발(`REGN:3`, `LITE:1`, `MAT_:10`, `PAR_:4`, `PROJ:1` + 3초 이동불가).",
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
            "summary_ko": "1초 바닥 경고 스플랫 후 수직 화염 기둥 폭발(`LITE:1` + `PAR_:2` 화염/불티 이미터).",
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
            "summary_ko": "전장 전체 적 발밑 악마 룬 생성(`PAR_:6`, `PROJ:3` 지옥 룬 스플랫 -> 화염 기둥 + 1.75초 기절).",
        },
        {
            "abil": "DiabloLightningBreath",
            "hero_id": "Diablo",
            "hero_ko": "디아블로",
            "name_ko": "번개 숨결 (R2)",
            "slot": "R2",
            "visual_archetype": "cone_wave",
            "palette": ["#f43f5e", "#fde047", "#350812"],
            "vfx_glb": "assets/models/storm_fx_diablo_base_lightningbreath.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_diablo_lightningbreath.png",
            "summary_ko": "저지불가 지속 번개 화염 방사(`REGN:2`, `MAT_:8`, `PAR_:9` 9중 번개·화염 이미터).",
        },
        {
            "abil": "NovaSnipe",
            "hero_id": "Nova",
            "hero_ko": "노바",
            "name_ko": "저격 (Q)",
            "slot": "Q",
            "visual_archetype": "linear_skillshot",
            "palette": ["#38bdf8", "#fef08a", "#0c1c36"],
            "vfx_glb": "assets/models/storm_effect_nova_base_snipe_cast.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_nova_snipe.png",
            "summary_ko": "초고속 직선 저격탄(`LITE:1`, `DIS_:1` 총구 굴절 충격파 + `PAR_:6` 화약·플라즈마 스파크).",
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
            "summary_ko": "글로벌 궤도 레이저 폭격(`43본`, `REGN:11`, `DIS_:2`, `RIB_:2`, `PROJ:10` 지면 균열 데칼, `LITE:1`).",
        },
        {
            "abil": "DemonHunterHungeringArrow",
            "hero_id": "DemonHunter",
            "hero_ko": "발라",
            "name_ko": "굶주린 화살 (Q)",
            "slot": "Q",
            "visual_archetype": "homing_missile",
            "palette": ["#e879f9", "#fde047", "#2b0d38"],
            "vfx_glb": "assets/models/storm_effect_demonhunter_base_hungeringarrow_missile.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_valla_hungeringarrow.png",
            "summary_ko": "직선 발사 후 최대 2회 추적 반사(`SEQS:3`, `MAT_:3`, `PAR_:2` 보라빛 화살 궤적).",
        },
        {
            "abil": "DemonHunterMultishot",
            "hero_id": "DemonHunter",
            "hero_ko": "발라",
            "name_ko": "다발 사격 (W)",
            "slot": "W",
            "visual_archetype": "cone_wave",
            "palette": ["#f59e0b", "#fef08a", "#2d1a07"],
            "vfx_glb": "assets/models/storm_effect_demonhunter_base_multishot.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_valla_multishot.png",
            "summary_ko": "전방 부채꼴 화살 일제 사격(`MAT_:6`, `PAR_:5` 다발 화살 궤적·파편 이미터).",
        },
        {
            "abil": "IllidanMetamorphosis",
            "hero_id": "Illidan",
            "hero_ko": "일리단",
            "name_ko": "탈태 (R1)",
            "slot": "R1",
            "visual_archetype": "aoe_fear_ring",
            "palette": ["#a855f7", "#22ff66", "#1d0933"],
            "vfx_glb": "assets/models/storm_effect_illidan_base_metamorphosis_in.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_illidan_metamorphosis.png",
            "summary_ko": "악마 형상 강림 폭발(`REGN:5`, `MAT_:12`, `PAR_:8` 8중 지옥마력 이미터 + `PROJ:2` 악마 각인 스플랫).",
        },
        {
            "abil": "ThrallChainLightning",
            "hero_id": "Thrall",
            "hero_ko": "스랄",
            "name_ko": "연쇄 번개 (Q)",
            "slot": "Q",
            "visual_archetype": "channel_beam",
            "palette": ["#38bdf8", "#f0f9ff", "#0b223d"],
            "vfx_glb": "assets/models/storm_fx_thrall_base_chainlightning_ta.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_thrall_chainlightning.png",
            "summary_ko": "대상 및 주변 적 3회 연쇄 전격(`SEQS:3`, `LITE:1`, `PAR_:3` 전류 방전 스파크).",
        },
        {
            "abil": "KerriganMaelstrom",
            "hero_id": "Kerrigan",
            "hero_ko": "케리건",
            "name_ko": "혼돈의 폭풍 (R1)",
            "slot": "R1",
            "visual_archetype": "aoe_fear_ring",
            "palette": ["#c026d3", "#fb7185", "#29072e"],
            "vfx_glb": "assets/models/storm_effect_kerrigan_base_maelstrom_.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_kerrigan_maelstrom.png",
            "summary_ko": "시전자 주변 7초 사이오닉 폭풍(`LITE:1`, `DIS_:1` 왜곡, `PAR_:7` 에너지 번개, `PROJ:1` 바닥 오라).",
        },
        {
            "abil": "WizardArcaneOrb",
            "hero_id": "Wizard",
            "hero_ko": "리밍",
            "name_ko": "비전 보주 (W)",
            "slot": "W",
            "visual_archetype": "homing_missile",
            "palette": ["#c084fc", "#f0abfc", "#230b3d"],
            "vfx_glb": "assets/models/storm_fx_d3wizardf_base_arcaneorb_aoe.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_wizard_arcaneorb.png",
            "summary_ko": "비행 거리에 비례해 팽창·강화되는 비전 구체 폭발(`LITE:1`, `PAR_:3`, `PROJ:1` 비전 충격파).",
        },
        {
            "abil": "WizardDisintegrate",
            "hero_id": "Wizard",
            "hero_ko": "리밍",
            "name_ko": "파열 (R1)",
            "slot": "R1",
            "visual_archetype": "channel_beam",
            "palette": ["#e879f9", "#38bdf8", "#220a3a"],
            "vfx_glb": "assets/models/storm_fx_d3wizardf_base_disintegrate.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_wizard_disintegrate.png",
            "summary_ko": "2.5초 관통 비전 레이저(`LITE:2`, `PAR_:7` 7중 플라즈마 파티클 + `RIB_:2` 듀얼 광선 리본).",
        },
        {
            "abil": "AzmodanAllShallBurn",
            "hero_id": "Azmodan",
            "hero_ko": "아즈모단",
            "name_ko": "모두 불타리라 (E)",
            "slot": "E",
            "visual_archetype": "channel_beam",
            "palette": ["#f97316", "#fde047", "#360e05"],
            "vfx_glb": "assets/models/storm_fx_azmodan_base_allshallburn.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_azmodan_allshallburn.png",
            "summary_ko": "지속 화염 광선 + 완료 시 광역 폭발(`LITE:1`, `PAR_:3`, `RIB_:2` 불꽃 빔 리본).",
        },
        {
            "abil": "ZeratulVoidPrison",
            "hero_id": "Zeratul",
            "hero_ko": "제라툴",
            "name_ko": "공허의 감옥 (R2)",
            "slot": "R2",
            "visual_archetype": "aoe_fear_ring",
            "palette": ["#22d3ee", "#818cf8", "#071f2e"],
            "vfx_glb": "assets/models/storm_effect_zeratul_base_voidprison.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_zeratul_voidprison.png",
            "summary_ko": "5초간 범위 내 시간 정지 구체(`REGN:8` 다중 돔 메시, `MAT_:9`, `DIS_:2` 시공 굴절, `PAR_:3`).",
        },
        {
            "abil": "FalstadHammerang",
            "hero_id": "Falstad",
            "hero_ko": "폴스타트",
            "name_ko": "부메랑 망치 (Q)",
            "slot": "Q",
            "visual_archetype": "linear_skillshot",
            "palette": ["#38bdf8", "#fbbf24", "#0d2238"],
            "vfx_glb": "assets/models/storm_effect_falstad_base_hammerang.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_falstad_hammerang.png",
            "summary_ko": "왕복 회전 번개 망치(`SEQS:4`, `LITE:1`, `PAR_:3` 전격 불꽃 + `RIB_:1` 회전 궤적 리본).",
        },
        {
            "abil": "TyraelSanctification",
            "hero_id": "Tyrael",
            "hero_ko": "티리엘",
            "name_ko": "축성 (R2)",
            "slot": "R2",
            "visual_archetype": "expanding_roots",
            "palette": ["#fbbf24", "#fef9c3", "#2b2007"],
            "vfx_glb": "assets/models/storm_effect_tyrael_base_sanctification.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_tyrael_sanctification.png",
            "summary_ko": "아군 무적 신성 성역 전개(`REGN:7`, `MAT_:13`, `DIS_:1`, `PAR_:7` 성광 파티클 + `PROJ:1` 성역 룬).",
        },
        {
            "abil": "UtherDivineStorm",
            "hero_id": "Uther",
            "hero_ko": "우서",
            "name_ko": "천상의 폭풍 (R2)",
            "slot": "R2",
            "visual_archetype": "aoe_fear_ring",
            "palette": ["#facc15", "#ffffff", "#302506"],
            "vfx_glb": "assets/models/storm_effect_uther_base_divinestorm.glb",
            "sfx_launch": "",
            "sfx_impact": "",
            "icon_png": "assets/icons/storm_ui_icon_uther_divinestorm.png",
            "summary_ko": "주변 즉발 광역 성광 폭발(`REGN:3`, `LITE:1`, `MAT_:11`, `PAR_:7` 성광 폭풍 + `PROJ:1` + 1.75초 기절).",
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
        "build_choreo_fn": build_ability_choreography,
    }


# =============================================================================
# 5. Main Builder Pipeline
# =============================================================================
def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    models_dir = OUT_DIR / "assets" / "models"
    icons_dir = OUT_DIR / "assets" / "icons"
    audio_dir = OUT_DIR / "assets" / "audio"
    vfx_tex_dir = OUT_DIR / "assets" / "vfx_tex"
    shaders_out = OUT_DIR / "shaders"
    for d in (models_dir, icons_dir, audio_dir, vfx_tex_dir, shaders_out):
        d.mkdir(parents=True, exist_ok=True)

    print("[1/6] Parsing 84 native Blizzard .fx shaders & emitting 6 Godot 4.7 .gdshader restorations...")
    blizz_shaders = parse_blizzard_shaders()
    for gs in GODOT_SHADERS:
        (shaders_out / gs["filename"]).write_text(gs["code"], encoding="utf-8")
    print(f"      -> {len(blizz_shaders)} Blizzard .fx parsed, {len(GODOT_SHADERS)} Godot .gdshader written.")

    print("[2/6] Extracting global Effects (CEffect*), Visual Choreography (CActor*), and Sounds (CSound)...")
    xml_bundle = extract_effects_actors_sounds()
    all_sounds_idx = xml_bundle.pop("all_sounds_index")
    build_choreo_fn = xml_bundle.pop("build_choreo_fn")
    tots = xml_bundle["totals"]
    print(f"      -> Effects={tots['effects_total']:,}, Actors={tots['actors_total']:,}, Sounds={tots['sounds_total']:,}, Flagship blueprints={len(xml_bundle['choreographies'])}")

    print("[3/6] Indexing M3/WAV assets & auto-restoring ALL 91 Heroes Multi-Phase VFX (.m3 -> SD2V/SDR3 alpha .glb + PAR_/RIB_/PROJ PNGs)...")
    base_assets = ASSETS_ROOT / "mods" / "heroes.stormmod" / "base.stormassets" / "assets"
    resolver = conv.TextureResolver()
    m3_index: dict[str, Path] = {}
    for mp in ASSETS_ROOT.rglob("*.m3"):
        kl = mp.name.lower()
        if kl not in m3_index:
            m3_index[kl] = mp
    audio_index: dict[str, Path] = {}
    for sp in ASSETS_ROOT.rglob("*.wav"):
        kl = sp.name.lower()
        if kl not in audio_index:
            audio_index[kl] = sp
    vfx_tex_cache: dict[str, tuple[int, int]] = {}
    heroes_91_data = json.loads(HEROES_91_JSON.read_text(encoding="utf-8")) if HEROES_91_JSON.exists() else {"heroCount": 0, "heroes": []}

    model_specs = [
        ("Hero", "굴단 (Gul'dan)", "storm_hero_guldan_base.m3", [base_assets / "units/heroes/storm_hero_guldan_requiredanims/storm_hero_guldan_requiredanims.m3a"]),
        ("Hero", "아서스 (Arthas)", "storm_hero_arthas_base_v15.m3", [base_assets / "units/heroes/storm_hero_arthas_requiredanims/storm_hero_arthas_requiredanims_v15.m3a"]),
        ("Minion", "룩소리아 메가 돌격병", "storm_luxcrypt_minionmega_base.m3", [base_assets / "units/minions/storm_luxoria_minionmega_requiredanims/storm_luxoria_minionmega_requiredanims.m3a"]),
        ("Structure", "강화 포탑 (Fortified Tower)", "storm_building_arenadocks_fortifiedtower.m3", []),
        ("Pickup/VFX", "재생의 구슬 (Regen Globe)", "storm_effect_regenglobe.m3", []),
        ("VFX", "굴단 Q · 지옥 불길 (Fel Flame)", "storm_fx_guldan_base_felflame.m3", []),
        ("VFX", "굴단 W · 생명력 흡수 빔 (Drain Life)", "storm_fx_guldan_base_drainlife_beam.m3", []),
        ("VFX", "굴단 E · 부패 (Corruption)", "storm_fx_guldan_base_corruption.m3", []),
        ("VFX", "굴단 R1 · 공포 (Horrify)", "storm_fx_guldan_base_horrify.m3", []),
        ("VFX", "굴단 20 · 악마의 마법진 (Demonic Circle)", "storm_fx_guldan_base_demoniccircle.m3", []),
        ("VFX", "아서스 Q · 죽음의 고리 투사체", "storm_effect_arthas_base_deathcoil_missile.m3", []),
        ("VFX", "아서스 W · 울부짖는 한파 (Howling Blast)", "storm_effect_arthas_base_howlingblast.m3", []),
        ("VFX", "아서스 R2 · 신드라고사 소환 (Sindragosa)", "storm_effect_arthas_base_sindragosa.m3", []),
        ("VFX", "무라딘 Q · 폭풍 망치 (Storm Bolt)", "storm_effect_muradin_base_stormbolt_missile.m3", []),
        ("VFX", "무라딘 E · 드워프 도약 (Dwarf Toss)", "storm_effect_muradin_base_dwarftoss.m3", []),
        ("VFX", "말퓨리온 W · 달빛 섬광 (Moonfire)", "storm_effect_malfurion_base_moonfire.m3", []),
        ("VFX", "말퓨리온 E · 휘감는 뿌리 (Entangling Roots)", "storm_effect_malfurion_base_entanglingroots_impact.m3", []),
        ("VFX", "말퓨리온 R1 · 평온 (Tranquility)", "storm_effect_malfurion_base_tranquility.m3", []),
        ("VFX", "제이나 Q · 얼음 화살 (Frostbolt)", "storm_effect_jaina_base_frostbolt_missile.m3", []),
        ("VFX", "제이나 W · 눈보라 (Blizzard)", "storm_effect_jaina_base_blizzard.m3", []),
        ("VFX", "제이나 E · 냉기 돌풍 (Cone of Cold)", "storm_effect_jaina_base_coneofcold.m3", []),
        ("VFX", "제이나 R1 · 서리 고리 (Ring of Frost)", "storm_fx_jaina_base_ringoffrost.m3", []),
        ("VFX", "캘타스 Q · 불기둥 (Flamestrike)", "storm_fx_kaelthas_base_flamestrike_ground.m3", []),
        ("VFX", "디아블로 R1 · 종말 (Apocalypse)", "storm_effect_diablo_base_apocalypse.m3", []),
        ("VFX", "디아블로 R2 · 번개 숨결 (Lightning Breath)", "storm_fx_diablo_base_lightningbreath.m3", []),
        ("VFX", "노바 Q · 저격 (Snipe)", "storm_effect_nova_base_snipe_cast.m3", []),
        ("VFX", "노바 R2 · 정밀 타격 (Precision Strike)", "storm_effect_nova_base_orbitalbombardment.m3", []),
        ("VFX", "발라 Q · 굶주린 화살 (Hungering Arrow)", "storm_effect_demonhunter_base_hungeringarrow_missile.m3", []),
        ("VFX", "발라 W · 다발 사격 (Multishot)", "storm_effect_demonhunter_base_multishot.m3", []),
        ("VFX", "일리단 R1 · 탈태 (Metamorphosis)", "storm_effect_illidan_base_metamorphosis_in.m3", []),
        ("VFX", "스랄 Q · 연쇄 번개 (Chain Lightning)", "storm_fx_thrall_base_chainlightning_ta.m3", []),
        ("VFX", "케리건 R1 · 혼돈의 폭풍 (Maelstrom)", "storm_effect_kerrigan_base_maelstrom_.m3", []),
        ("VFX", "리밍 W · 비전 보주 (Arcane Orb)", "storm_fx_d3wizardf_base_arcaneorb_aoe.m3", []),
        ("VFX", "리밍 R1 · 파열 (Disintegrate)", "storm_fx_d3wizardf_base_disintegrate.m3", []),
        ("VFX", "아즈모단 E · 모두 불타리라 (All Shall Burn)", "storm_fx_azmodan_base_allshallburn.m3", []),
        ("VFX", "제라툴 R2 · 공허의 감옥 (Void Prison)", "storm_effect_zeratul_base_voidprison.m3", []),
        ("VFX", "폴스타트 Q · 부메랑 망치 (Hammerang)", "storm_effect_falstad_base_hammerang.m3", []),
        ("VFX", "티리엘 R2 · 축성 (Sanctification)", "storm_effect_tyrael_base_sanctification.m3", []),
        ("VFX", "우서 R2 · 천상의 폭풍 (Divine Storm)", "storm_effect_uther_base_divinestorm.m3", []),
    ]

    restored_models: list[dict] = []
    vfx_meta_by_stem: dict[str, dict] = {}
    converted_stems: set[str] = set()

    def ensure_m3_restored(cat: str, label: str, m3_p: Path, m3a_list: list[Path] | None = None, *, add_to_model_list: bool = True, max_bytes: int = 12_000_000) -> tuple[str, dict | None]:
        stem_l = m3_p.stem.lower()
        if stem_l in vfx_meta_by_stem:
            glb_u = f"assets/models/{m3_p.stem}.glb" if stem_l in converted_stems else ""
            return glb_u, vfx_meta_by_stem[stem_l]
        if m3_p.stat().st_size > max_bytes:
            return "", None
        try:
            vfx_meta = inspect_m3_vfx_chunks(
                m3_p,
                resolver=resolver,
                vfx_tex_dir=vfx_tex_dir,
                vfx_tex_cache=vfx_tex_cache,
            )
        except Exception:
            return "", None
        vfx_meta_by_stem[stem_l] = vfx_meta
        if vfx_meta["chunks"].get("REGN", 0) == 0:
            return "", vfx_meta
        out_glb = models_dir / f"{m3_p.stem}.glb"
        try:
            res = conv.convert_m3_to_glb(
                m3_p,
                out_glb,
                m3a_paths=[p for p in (m3a_list or []) if p.exists()],
                embed_textures=True,
                embed_skin=True,
                embed_anims=True,
                resolver=resolver,
            )
            converted_stems.add(stem_l)
            glb_url = f"assets/models/{out_glb.name}"
            if add_to_model_list:
                restored_models.append(
                    {
                        "id": m3_p.stem,
                        "category": cat,
                        "label": label,
                        "glb_url": glb_url,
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
                        "rib_emitters": vfx_meta["rib_emitters"],
                        "proj_decals": vfx_meta["proj_decals"],
                        "lights": vfx_meta["lights"],
                        "vfx_textures": vfx_meta["vfx_textures"],
                    }
                )
            return glb_url, vfx_meta
        except Exception as e:
            print(f"      [ERR] {m3_p.name}: {e}")
            return "", vfx_meta

    for cat, label, m3_fname, m3a_list in model_specs:
        m3_p = m3_index.get(m3_fname.lower())
        if m3_p is None:
            continue
        glb_u, vm = ensure_m3_restored(cat, label, m3_p, m3a_list, add_to_model_list=True)
        if vm:
            tag_s = "GLB" if glb_u else "PAR-ONLY"
            print(f"      [{tag_s:8s}] {label:38s} par={len(vm['par_emitters'])} rib={len(vm['rib_emitters'])} proj={len(vm['proj_decals'])} sd2v={vm['chunks'].get('SD2V',0)} sdr3={vm['chunks'].get('SDR3',0)}")

    def classify_m3_phase(m3_name: str) -> tuple[str, str]:
        nl = m3_name.lower()
        if any(k in nl for k in ("cast", "reticle", "warning", "cursor", "target", "telegraph", "pre")):
            return "cast", "Phase 1 · 시전/예고"
        if any(k in nl for k in ("impact", "hit", "explode", "death", "detonat")):
            return "impact", "Phase 3 · 임팩트/폭발"
        if any(k in nl for k in ("missile", "beam", "trail", "breath")):
            return "missile", "Phase 2 · 투사/빔"
        return "main", "Phase 2 · 메인 연출"

    def infer_archetype_from_dag(dag: dict, actors: list[dict], abil_id: str) -> str:
        types = " ".join(n.get("type", "") for n in dag.get("nodes", [])) + " " + " ".join(a.get("type", "") for a in actors)
        low = (types + " " + abil_id).lower()
        if "beam" in low or "drain" in low or "disintegrate" in low or "lightning" in low:
            return "channel_beam"
        if "missile" in low or "bolt" in low or "arrow" in low or "orb" in low or "spear" in low or "hammer" in low:
            return "homing_missile"
        if "cone" in low or "breath" in low or "flame" in low or "slash" in low or "cleave" in low or "wave" in low:
            return "cone_wave"
        if "leap" in low or "toss" in low or "charge" in low or "dive" in low or "jump" in low:
            return "leap_slam"
        if "orbital" in low or "strike" in low or "moonfire" in low or "meteor" in low or "starfall" in low:
            return "orbital_strike"
        if "root" in low or "sanctif" in low or "tranquil" in low or "heal" in low or "totem" in low:
            return "expanding_roots"
        if "blizzard" in low or "rain" in low or "barrage" in low:
            return "triple_meteor_rain"
        if "apoc" in low or "rune" in low or "ring" in low:
            return "rune_detonation"
        if "persistent" in low:
            return "triple_blast"
        return "aoe_fear_ring"

    def palette_from_vfx(vm: dict | None) -> list[str]:
        if vm:
            for e in vm.get("par_emitters", []):
                c1, c2 = e.get("color_start", "#000000"), e.get("color_mid", "#000000")
                if c1 not in ("#000000", "#ffffff") or c2 not in ("#000000", "#ffffff"):
                    p1 = c1 if c1 != "#000000" else c2
                    p2 = c2 if c2 not in ("#000000", p1) else "#e0f2fe"
                    return [p1, p2, "#101b33"]
            for lt in vm.get("lights", []):
                if lt.get("color") and lt["color"] != "#000000":
                    return [lt["color"], "#f0f9ff", "#0e1a30"]
        return ["#38bdf8", "#a5f3fc", "#0c253a"]

    # Auto-discover real VFX choreographies for ALL remaining heroes across all 91 heroes!
    existing_abils = {c["id"] for c in xml_bundle["choreographies"]}
    existing_heroes = {c["hero_id"] for c in xml_bundle["choreographies"]}
    skin_junk = ("skin", "mech", "cyber", "lunar", "winter", "angel", "kandy", "pirate", "star", "neon", "candy", "beach", "craft", "var", "alt", "claus", "summer", "spider", "toon", "master", "count", "guanyu")

    def find_hero_abil_m3s(hero_id: str, abil_id: str, actors: list[dict]) -> list[Path]:
        found: list[Path] = []
        seen_fn: set[str] = set()
        # 1. Direct CActor -> CModel .m3 links
        for act in actors:
            mp = act.get("model_m3", "")
            if not mp:
                continue
            bn = Path(mp).name.lower()
            if bn in seen_fn or "invisible" in bn or "cursor" in bn or "placement" in bn:
                continue
            p = m3_index.get(bn)
            if p and p.stat().st_size <= 2_500_000:
                seen_fn.add(bn)
                found.append(p)
        # 2. Fallback: filename match storm_(fx|effect)_<hero>_base_<skill>*.m3
        if not found:
            hl = hero_id.lower()
            # strip hero prefix from abil_id to get skill stem
            sk = abil_id.lower()
            if sk.startswith(hl):
                sk = sk[len(hl):]
            sk = re.sub(r"^(ability|heroic|trait)", "", sk)
            if len(sk) >= 4:
                cands = [
                    p for fn, p in m3_index.items()
                    if hl in fn and sk[:6] in fn and ("_fx_" in fn or "_effect_" in fn)
                    and not any(j in fn for j in skin_junk) and p.stat().st_size <= 2_500_000
                ]
                cands.sort(key=lambda p: (0 if "_base_" in p.name.lower() else 1, len(p.name)))
                for p in cands[:3]:
                    if p.name.lower() not in seen_fn:
                        seen_fn.add(p.name.lower())
                        found.append(p)
        return found[:4]

    auto_added = 0
    for h in heroes_91_data.get("heroes", []):
        hid = h["id"]
        hko = h["name_ko"]
        # Pick up to 2 best VFX-backed abilities for every hero not already heavily covered
        target_slots = 1 if hid in existing_heroes else 2
        picked_for_hero = 0
        slot_counters = {"Basic": 0, "Heroic": 0, "Trait": 0}
        basic_labels = ["Q", "W", "E", "D"]
        for ab in h.get("abilities", []):
            if picked_for_hero >= target_slots:
                break
            skind = ab.get("slot_kind", "")
            if skind not in ("Basic", "Heroic"):
                continue
            aid = ab.get("abil") or ""
            if not aid or aid in existing_abils:
                continue
            slot_lbl = basic_labels[min(slot_counters["Basic"], 3)] if skind == "Basic" else f"R{slot_counters['Heroic'] + 1}"
            slot_counters[skind] += 1
            spec_tmp = {
                "abil": aid,
                "hero_id": hid,
                "hero_ko": hko,
                "name_ko": f"{ab.get('name_ko') or aid} ({slot_lbl})",
                "slot": slot_lbl,
                "visual_archetype": "aoe_fear_ring",
                "palette": ["#38bdf8", "#a5f3fc", "#0c253a"],
                "vfx_glb": "",
                "sfx_launch": "",
                "sfx_impact": "",
                "icon_png": f"assets/icons/{Path(ab.get('icon_dds', '')).stem.lower()}.png" if ab.get("icon_dds") else "",
                "summary_ko": f"[91영웅 자동 복원] {hko} {ab.get('name_ko') or aid} — CAbil→CEffect DAG + CActor→CModel 실제 M3 VFX/파티클/사운드 추출.",
            }
            ch_rec = build_choreo_fn(spec_tmp)
            m3_hits = find_hero_abil_m3s(hid, aid, ch_rec["actors"])
            if not m3_hits:
                continue
            # Prefer a rich VFX m3 (with REGN or PAR_) as main
            best_glb, best_vm, best_m3 = "", None, None
            for mp in m3_hits:
                glb_u, vm = ensure_m3_restored("VFX", f"{hko} {slot_lbl} · {ab.get('name_ko') or aid}", mp, add_to_model_list=True, max_bytes=2_500_000)
                if vm is None:
                    continue
                score_new = (20 if glb_u else 0) + len(vm["par_emitters"]) * 3 + len(vm["proj_decals"]) * 3 + len(vm["rib_emitters"]) * 2
                score_cur = ((20 if best_glb else 0) + len(best_vm["par_emitters"]) * 3 + len(best_vm["proj_decals"]) * 3 + len(best_vm["rib_emitters"]) * 2) if best_vm else -1
                if score_new > score_cur:
                    best_glb, best_vm, best_m3 = glb_u, vm, mp
            if best_vm is None:
                continue
            ch_rec["vfx_glb"] = best_glb
            ch_rec["vfx_m3_src"] = best_m3.name if best_m3 else ""
            ch_rec["visual_archetype"] = infer_archetype_from_dag(ch_rec["effect_dag"], ch_rec["actors"], aid)
            ch_rec["palette"] = palette_from_vfx(best_vm)
            ch_rec["par_emitters"] = best_vm["par_emitters"]
            ch_rec["rib_emitters"] = best_vm["rib_emitters"]
            ch_rec["proj_decals"] = best_vm["proj_decals"]
            ch_rec["lights"] = best_vm["lights"]
            ch_rec["vfx_textures"] = best_vm["vfx_textures"]
            ch_rec["vfx_chunks"] = best_vm["chunks"]
            ch_rec["vfx_materials"] = best_vm["materials"]
            xml_bundle["choreographies"].append(ch_rec)
            existing_abils.add(aid)
            picked_for_hero += 1
            auto_added += 1

    print(f"      -> Auto-discovered {auto_added} additional real VFX abilities across 91 heroes (total choreographies={len(xml_bundle['choreographies'])})!")

    # Attach extracted PAR_/RIB_/PROJ/LITE/vfx_textures + Multi-Phase (Cast/Main/Impact) M3 chains to ALL choreographies
    for ch_item in xml_bundle["choreographies"]:
        g_url = ch_item.get("vfx_glb", "")
        if g_url:
            stem = Path(g_url).stem.lower()
            vm = vfx_meta_by_stem.get(stem)
            if vm:
                ch_item["par_emitters"] = vm.get("par_emitters", [])
                ch_item["rib_emitters"] = vm.get("rib_emitters", [])
                ch_item["proj_decals"] = vm.get("proj_decals", [])
                ch_item["lights"] = vm.get("lights", [])
                ch_item["vfx_textures"] = vm.get("vfx_textures", [])
                ch_item["vfx_chunks"] = vm.get("chunks", {})
                ch_item["vfx_materials"] = vm.get("materials", [])
            if stem not in converted_stems:
                ch_item["vfx_glb"] = ""
        ch_item.setdefault("par_emitters", [])
        ch_item.setdefault("rib_emitters", [])
        ch_item.setdefault("proj_decals", [])
        ch_item.setdefault("lights", [])
        ch_item.setdefault("vfx_textures", [])
        ch_item.setdefault("vfx_chunks", {})
        ch_item.setdefault("vfx_materials", [])

        # Discover multi-phase sub-M3s (cast/reticle, missile/main, impact) for this ability
        phase_map: dict[str, dict] = {}
        main_stem = Path(ch_item["vfx_glb"]).stem.lower() if ch_item["vfx_glb"] else ""
        if main_stem or ch_item["par_emitters"] or ch_item["proj_decals"]:
            phase_map["main"] = {
                "phase": "main",
                "label": "Phase 2 · 메인 연출",
                "m3": (main_stem + ".m3") if main_stem else ch_item.get("vfx_m3_src", ""),
                "glb_url": ch_item["vfx_glb"],
                "par_emitters": ch_item["par_emitters"],
                "rib_emitters": ch_item["rib_emitters"],
                "proj_decals": ch_item["proj_decals"],
                "lights": ch_item["lights"],
                "vfx_textures": ch_item["vfx_textures"],
                "vfx_chunks": ch_item["vfx_chunks"],
            }
        # Scan sibling _cast / _reticle / _target / _missile / _impact .m3 files for flagship skills
        if main_stem:
            base_prefix = re.sub(r"_(missile|ground|beam|impact|in|ta)$", "", main_stem)
            for suf, pkey, plbl in [
                ("_cast.m3", "cast", "Phase 1 · 시전"),
                ("_reticle.m3", "cast", "Phase 1 · 조준 예고"),
                ("_target.m3", "cast", "Phase 1 · 범위 예고"),
                ("_missile.m3", "missile", "Phase 2 · 투사체"),
                ("_impact.m3", "impact", "Phase 3 · 임팩트"),
            ]:
                if pkey in phase_map:
                    continue
                cand_p = m3_index.get(base_prefix + suf)
                if cand_p and cand_p.stem.lower() != main_stem:
                    p_glb, p_vm = ensure_m3_restored("VFX", f"{ch_item['hero_ko']} · {ch_item['name_ko']} ({pkey})", cand_p, add_to_model_list=False, max_bytes=1_500_000)
                    if p_vm and (p_glb or p_vm["par_emitters"] or p_vm["proj_decals"]):
                        phase_map[pkey] = {
                            "phase": pkey,
                            "label": plbl,
                            "m3": cand_p.name,
                            "glb_url": p_glb,
                            "par_emitters": p_vm["par_emitters"],
                            "rib_emitters": p_vm["rib_emitters"],
                            "proj_decals": p_vm["proj_decals"],
                            "lights": p_vm["lights"],
                            "vfx_textures": p_vm["vfx_textures"],
                            "vfx_chunks": p_vm["chunks"],
                        }
        order_k = ["cast", "missile", "main", "impact"]
        ch_item["phases"] = [phase_map[k] for k in order_k if k in phase_map]

    # Also capture pure-particle/ribbon VFX chunk breakdowns (no mesh REGN) for VFX Inspector
    pure_vfx_refs = []
    for fname in (
        "storm_fx_guldan_base_weapon_missile.m3",
        "storm_effect_arthas_base_howlingblast_missile.m3",
        "storm_effect_kingscrest_core_attackbeam.m3",
        "storm_effect_arthas_base_deathcoil_impact.m3",
    ):
        p = m3_index.get(fname)
        if p:
            pure_vfx_refs.append(inspect_m3_vfx_chunks(p, resolver=resolver, vfx_tex_dir=vfx_tex_dir, vfx_tex_cache=vfx_tex_cache))

    print(f"      -> {len(restored_models)} catalog GLBs ({len(converted_stems)} total incl. multi-phase), {len(vfx_tex_cache)} VFX PNG textures restored.")

    print("[4/6] Restoring Audio Bank (All-Hero Ability SFX + UI + Battleground Ambience)...")
    snd_root = base_assets / "sounds"
    audio_entries: list[dict] = []
    added_audio: set[str] = set()

    def add_audio_file(src_path: Path, category: str, hero: str, label: str) -> str:
        if not src_path.exists():
            return ""
        out_name = re.sub(r"\s+", "_", src_path.name.lower())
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
            csound_id = ""
            csound_parent = ""
            raw_nm = src_path.name.lower()
            for cid, crec in all_sounds_idx.items():
                if any(f.lower().endswith("/" + raw_nm) or f.lower() == raw_nm for f in crec["files"]):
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

    def find_wav_global(keywords: list[str]) -> Path | None:
        for pat in keywords:
            regex = re.compile("^" + re.escape(pat).replace(r"\*", ".*") + "$")
            cands = sorted(k for k in audio_index if regex.match(k))
            if cands:
                return audio_index[cands[0]]
        return None

    hero_sfx_picks = [
        ("Ability SFX", "굴단", "굴단 Q · 지옥 불길 시전", ["*guldan*felflame*launch*.wav", "*guldan*felflame*.wav"]),
        ("Ability SFX", "굴단", "굴단 Q · 지옥 불길 적중", ["*guldan*felflame*impact*.wav"]),
        ("Ability SFX", "굴단", "굴단 W · 생명력 흡수 시전", ["*guldan*drainlife*launch*.wav", "*guldan*drainlife*loop*.wav"]),
        ("Ability SFX", "굴단", "굴단 W · 생명력 흡수 종료", ["*guldan*drainlife*end*.wav", "*guldan*drainlife*impact*.wav"]),
        ("Ability SFX", "굴단", "굴단 E · 부패 시전", ["*guldan*corruption*launch*.wav"]),
        ("Ability SFX", "굴단", "굴단 E · 부패 폭발", ["*guldan*corruption*impact*.wav"]),
        ("Ability SFX", "굴단", "굴단 R1 · 공포 시전", ["*guldan*horrify*launch*.wav", "*guldan*horrify*.wav"]),
        ("Ability SFX", "굴단", "굴단 R1 · 공포 적중", ["*guldan*horrify*impact*.wav"]),
        ("Ability SFX", "굴단", "굴단 D · 생명력 전환", ["*guldan*lifetap*launch*.wav", "*guldan*lifetap*.wav"]),
        ("Ability SFX", "굴단", "굴단 20 · 악마의 마법진", ["*guldan*demoniccircle*launch*.wav", "*guldan*demoniccircle*.wav"]),
        ("Ability SFX", "아서스", "아서스 Q · 죽음의 고리 발사", ["*arthas*deathcoil*launch*.wav", "*arthas*deathcoil*.wav"]),
        ("Ability SFX", "아서스", "아서스 Q · 죽음의 고리 적중", ["*arthas*deathcoil*impact*.wav"]),
        ("Ability SFX", "아서스", "아서스 W · 울부짖는 한파 발사", ["*arthas*howlingblast*launch*.wav", "*arthas*howlingblast*.wav"]),
        ("Ability SFX", "아서스", "아서스 W · 울부짖는 한파 빙결", ["*arthas*howlingblast*impact*.wav"]),
        ("Ability SFX", "아서스", "아서스 R2 · 신드라고사 소환", ["arthas_sindragosa_start.wav", "arthas_sindragosa_cast01.wav"]),
        ("Ability SFX", "아서스", "아서스 R2 · 신드라고사 브레스", ["arthas_sindragosa_cast01.wav", "*arthas*sindragosa*.wav"]),
        ("Ability SFX", "무라딘", "무라딘 Q · 폭풍 망치 발사", ["*muradin*stormbolt*launch*.wav", "*muradin*stormbolt*cast*.wav", "*muradin*stormbolt*.wav"]),
        ("Ability SFX", "무라딘", "무라딘 Q · 폭풍 망치 적중", ["*muradin*stormbolt*impact*.wav", "*muradin*dwarftoss*impact*.wav"]),
        ("Ability SFX", "무라딘", "무라딘 E · 드워프 도약 발사", ["*muradin*dwarftoss*launch*.wav", "*muradin*dwarftoss*.wav"]),
        ("Ability SFX", "무라딘", "무라딘 E · 드워프 도약 착지", ["*muradin*dwarftoss*impact*.wav"]),
        ("Ability SFX", "말퓨리온", "말퓨리온 W · 달빛 섬광 시전", ["malfurion_moonfire_cast01.wav", "*malfurion*moonfire*.wav"]),
        ("Ability SFX", "말퓨리온", "말퓨리온 W · 달빛 섬광 적중", ["*malfurion*moonfire*impact*.wav", "malfurion_moonfire_cast02.wav"]),
        ("Ability SFX", "말퓨리온", "말퓨리온 E · 휘감는 뿌리 시전", ["*malfurion*entangling*.wav", "*malfurion*roots*.wav", "malfurion_tranquility_cast.wav"]),
        ("Ability SFX", "말퓨리온", "말퓨리온 R1 · 평온 시전", ["malfurion_tranquility_cast.wav", "malfurion_tranquility_loop01.wav"]),
        ("Ability SFX", "제이나", "제이나 Q · 얼음 화살 발사", ["jaina_frostbolt_launch01.wav"]),
        ("Ability SFX", "제이나", "제이나 Q · 얼음 화살 적중", ["jaina_frostbolt_impact01.wav"]),
        ("Ability SFX", "제이나", "제이나 W · 눈보라 시전", ["*jaina*blizzard*launch*.wav", "*jaina*blizzard*.wav"]),
        ("Ability SFX", "제이나", "제이나 W · 눈보라 충격", ["*jaina*blizzard*impact*.wav", "*jaina*blizzard*wave*.wav"]),
        ("Ability SFX", "제이나", "제이나 E · 냉기 돌풍", ["*jaina*coneofcold*.wav"]),
        ("Ability SFX", "제이나", "제이나 R1 · 서리 고리 시전", ["jaina_ringoffrost_launch01.wav"]),
        ("Ability SFX", "제이나", "제이나 R1 · 서리 고리 루프", ["jaina_ringoffrost_loop01.wav"]),
        ("Ability SFX", "캘타스", "캘타스 Q · 불기둥 시전", ["*kaelthas*flamestrike*launch*.wav", "*kaelthas*flamestrike*.wav"]),
        ("Ability SFX", "캘타스", "캘타스 Q · 불기둥 폭발", ["*kaelthas*flamestrike*impact*.wav", "*kaelthas*pyroblast*impact*.wav"]),
        ("Ability SFX", "디아블로", "디아블로 R1 · 종말 시전", ["*diablo*apocalypse*launch*.wav", "*diablo*apocalypse*.wav"]),
        ("Ability SFX", "디아블로", "디아블로 R1 · 종말 폭발", ["*diablo*apocalypse*impact*.wav", "*diablo*firestomp*.wav"]),
        ("Ability SFX", "디아블로", "디아블로 R2 · 번개 숨결 시전", ["diablo_lightningbreath_launch01.wav"]),
        ("Ability SFX", "디아블로", "디아블로 R2 · 번개 숨결 지속", ["diablo_lightningbreath_loop01.wav"]),
        ("Ability SFX", "노바", "노바 Q · 저격 적중", ["nova_snipe_impact01.wav"]),
        ("Ability SFX", "노바", "노바 R2 · 정밀 타격 조준", ["*nova*orbital*launch*.wav", "*nova*orbital*.wav"]),
        ("Ability SFX", "노바", "노바 R2 · 정밀 타격 폭발", ["*nova*orbital*impact*.wav", "nova_snipe_impact01.wav"]),
        ("Ability SFX", "발라", "발라 Q · 굶주린 화살 발사", ["dh_hungeringarrow_impact01.wav", "*hungeringarrow*.wav"]),
        ("Ability SFX", "발라", "발라 W · 다발 사격 발사", ["dh_multishot_launch01.wav"]),
        ("Ability SFX", "일리단", "일리단 R1 · 탈태 발동", ["illidan_metamorphosis _launch01.wav", "*illidan*metamorphosis*.wav"]),
        ("Ability SFX", "스랄", "스랄 Q · 연쇄 번개 적중", ["thrall_chainlightning_impact01.wav"]),
        ("Ability SFX", "케리건", "케리건 R1 · 혼돈의 폭풍 지속", ["kerrigan_maelstrom_loop01.wav"]),
        ("Ability SFX", "케리건", "케리건 R1 · 혼돈의 폭풍 충격", ["kerrigan_maelstrom_impact01.wav"]),
        ("Ability SFX", "리밍", "리밍 W · 비전 보주 비행", ["wizard_arcaneorb_loop_02.wav"]),
        ("Ability SFX", "리밍", "리밍 W · 비전 보주 폭발", ["wizard_arcaneorb_impact01.wav"]),
        ("Ability SFX", "리밍", "리밍 R1 · 파열 개시", ["wizard_disintegrate_start_01.wav"]),
        ("Ability SFX", "리밍", "리밍 R1 · 파열 적중", ["wizard_disintegrate_impact_01.wav"]),
        ("Ability SFX", "아즈모단", "아즈모단 E · 모두 불타리라 시전", ["azmodan_allshallburn_cast01.wav"]),
        ("Ability SFX", "아즈모단", "아즈모단 E · 모두 불타리라 지속", ["azmodan_allshallburn_v2_loop01.wav"]),
        ("Ability SFX", "제라툴", "제라툴 R2 · 공허의 감옥 전개", ["zeratul_voidprison_launch01.wav"]),
        ("Ability SFX", "제라툴", "제라툴 R2 · 공허의 감옥 지속", ["zeratul_voidprison_loop01.wav"]),
        ("Ability SFX", "폴스타트", "폴스타트 Q · 부메랑 망치 투척", ["falstad_hammerang_cast01.wav"]),
        ("Ability SFX", "티리엘", "티리엘 R2 · 축성 성역", ["tyrael_sanctification_loop01.wav"]),
        ("Ability SFX", "우서", "우서 R2 · 천상의 폭풍 시전", ["uther_divinestorm_cast_plr01.wav"]),
        ("Ability SFX", "우서", "우서 R2 · 천상의 폭풍 지속", ["uther_divinestorm_loop.wav"]),
    ]

    picked_sfx_map: dict[str, str] = {}
    for cat, hero, label, pats in hero_sfx_picks:
        hit = find_wav_global(pats)
        if hit:
            url = add_audio_file(hit, cat, hero, label)
            picked_sfx_map[label] = url

    choreo_sfx_bind = {
        "GuldanFelFlame": ("굴단 Q · 지옥 불길 시전", "굴단 Q · 지옥 불길 적중"),
        "GuldanDrainLife": ("굴단 W · 생명력 흡수 시전", "굴단 W · 생명력 흡수 종료"),
        "GuldanCorruption": ("굴단 E · 부패 시전", "굴단 E · 부패 폭발"),
        "GuldanHorrify": ("굴단 R1 · 공포 시전", "굴단 R1 · 공포 적중"),
        "ArthasDeathCoil": ("아서스 Q · 죽음의 고리 발사", "아서스 Q · 죽음의 고리 적중"),
        "ArthasHowlingBlast": ("아서스 W · 울부짖는 한파 발사", "아서스 W · 울부짖는 한파 빙결"),
        "ArthasSummonSindragosa": ("아서스 R2 · 신드라고사 소환", "아서스 R2 · 신드라고사 브레스"),
        "MuradinStormBolt": ("무라딘 Q · 폭풍 망치 발사", "무라딘 Q · 폭풍 망치 적중"),
        "MuradinDwarfToss": ("무라딘 E · 드워프 도약 발사", "무라딘 E · 드워프 도약 착지"),
        "MalfurionMoonfire": ("말퓨리온 W · 달빛 섬광 시전", "말퓨리온 W · 달빛 섬광 적중"),
        "MalfurionEntanglingRoots": ("말퓨리온 E · 휘감는 뿌리 시전", "말퓨리온 W · 달빛 섬광 적중"),
        "MalfurionTranquility": ("말퓨리온 R1 · 평온 시전", "말퓨리온 R1 · 평온 시전"),
        "JainaFrostbolt": ("제이나 Q · 얼음 화살 발사", "제이나 Q · 얼음 화살 적중"),
        "JainaBlizzard": ("제이나 W · 눈보라 시전", "제이나 W · 눈보라 충격"),
        "JainaConeOfCold": ("제이나 E · 냉기 돌풍", "제이나 E · 냉기 돌풍"),
        "JainaRingOfFrost": ("제이나 R1 · 서리 고리 시전", "제이나 R1 · 서리 고리 루프"),
        "KaelthasFlamestrike": ("캘타스 Q · 불기둥 시전", "캘타스 Q · 불기둥 폭발"),
        "DiabloApocalypse": ("디아블로 R1 · 종말 시전", "디아블로 R1 · 종말 폭발"),
        "DiabloLightningBreath": ("디아블로 R2 · 번개 숨결 시전", "디아블로 R2 · 번개 숨결 지속"),
        "NovaSnipe": ("노바 Q · 저격 적중", "노바 Q · 저격 적중"),
        "NovaPrecisionStrike": ("노바 R2 · 정밀 타격 조준", "노바 R2 · 정밀 타격 폭발"),
        "DemonHunterHungeringArrow": ("발라 Q · 굶주린 화살 발사", "발라 Q · 굶주린 화살 발사"),
        "DemonHunterMultishot": ("발라 W · 다발 사격 발사", "발라 W · 다발 사격 발사"),
        "IllidanMetamorphosis": ("일리단 R1 · 탈태 발동", "일리단 R1 · 탈태 발동"),
        "ThrallChainLightning": ("스랄 Q · 연쇄 번개 적중", "스랄 Q · 연쇄 번개 적중"),
        "KerriganMaelstrom": ("케리건 R1 · 혼돈의 폭풍 지속", "케리건 R1 · 혼돈의 폭풍 충격"),
        "WizardArcaneOrb": ("리밍 W · 비전 보주 비행", "리밍 W · 비전 보주 폭발"),
        "WizardDisintegrate": ("리밍 R1 · 파열 개시", "리밍 R1 · 파열 적중"),
        "AzmodanAllShallBurn": ("아즈모단 E · 모두 불타리라 시전", "아즈모단 E · 모두 불타리라 지속"),
        "ZeratulVoidPrison": ("제라툴 R2 · 공허의 감옥 전개", "제라툴 R2 · 공허의 감옥 지속"),
        "FalstadHammerang": ("폴스타트 Q · 부메랑 망치 투척", "폴스타트 Q · 부메랑 망치 투척"),
        "TyraelSanctification": ("티리엘 R2 · 축성 성역", "티리엘 R2 · 축성 성역"),
        "UtherDivineStorm": ("우서 R2 · 천상의 폭풍 시전", "우서 R2 · 천상의 폭풍 지속"),
    }
    for ch_item in xml_bundle["choreographies"]:
        lk, ik = choreo_sfx_bind.get(ch_item["id"], ("", ""))
        ch_item["sfx_launch"] = picked_sfx_map.get(lk, "")
        ch_item["sfx_impact"] = picked_sfx_map.get(ik, ch_item["sfx_launch"])
        if not ch_item["sfx_launch"]:
            # Auto-resolve real .wav from CActor sound_files or hero+skill stem!
            launch_p = None
            impact_p = None
            for act in ch_item.get("actors", []):
                for sf in act.get("sound_files", []):
                    bn = Path(sf).name.lower()
                    if bn in audio_index:
                        if ("impact" in bn or "hit" in bn or "explod" in bn) and impact_p is None:
                            impact_p = audio_index[bn]
                        elif launch_p is None:
                            launch_p = audio_index[bn]
            if launch_p is None and impact_p is None:
                hl = ch_item["hero_id"].lower()
                sk = ch_item["id"].lower()
                if sk.startswith(hl):
                    sk = sk[len(hl):]
                sk = re.sub(r"^(ability|heroic|trait)", "", sk)
                if len(sk) >= 4:
                    launch_p = find_wav_global([f"*{hl}*{sk[:6]}*launch*.wav", f"*{hl}*{sk[:6]}*cast*.wav", f"*{hl}*{sk[:6]}*.wav"])
                    impact_p = find_wav_global([f"*{hl}*{sk[:6]}*impact*.wav", f"*{hl}*{sk[:6]}*hit*.wav"])
            if launch_p:
                ch_item["sfx_launch"] = add_audio_file(launch_p, "Ability SFX", ch_item["hero_ko"], f"{ch_item['hero_ko']} · {ch_item['name_ko']} 시전")
            if impact_p and impact_p != launch_p:
                ch_item["sfx_impact"] = add_audio_file(impact_p, "Ability SFX", ch_item["hero_ko"], f"{ch_item['hero_ko']} · {ch_item['name_ko']} 적중")
            elif ch_item["sfx_launch"]:
                ch_item["sfx_impact"] = ch_item["sfx_launch"]
            elif impact_p:
                u = add_audio_file(impact_p, "Ability SFX", ch_item["hero_ko"], f"{ch_item['hero_ko']} · {ch_item['name_ko']}")
                ch_item["sfx_launch"] = u
                ch_item["sfx_impact"] = u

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
            ("일리단", "*storm_ui_icon_illidan*.dds"),
            ("스랄", "*storm_ui_icon_thrall*.dds"),
            ("케리건", "*storm_ui_icon_kerrigan*.dds"),
            ("리밍", "*storm_ui_icon_wizard*.dds"),
            ("아즈모단", "*storm_ui_icon_azmodan*.dds"),
            ("제라툴", "*storm_ui_icon_zeratul*.dds"),
            ("폴스타트", "*storm_ui_icon_falstad*.dds"),
            ("티리엘", "*storm_ui_icon_tyrael*.dds"),
            ("우서", "*storm_ui_icon_uther*.dds"),
        ]:
            for dp in sorted(tex_dir.glob(pat))[:4]:
                ensure_icon_png(dp, grp)

    # Fix choreography icon URLs if icon exists (search tex_dir + resolver)
    for ch_item in xml_bundle["choreographies"]:
        cand_fn = Path(ch_item["icon_png"]).name.lower() if ch_item["icon_png"] else ""
        if cand_fn and cand_fn not in icon_added:
            dds_c = tex_dir / cand_fn.replace(".png", ".dds")
            if not dds_c.exists():
                dds_c = resolver.resolve("assets/textures/" + cand_fn.replace(".png", ".dds"))
            if dds_c and dds_c.exists():
                ch_item["icon_png"] = ensure_icon_png(dds_c, ch_item["hero_ko"])
            else:
                ch_item["icon_png"] = ""

    print(f"      -> {len(icon_entries)} PNG icons converted.")

    print("[6/6] Assembling catalog-data.json & copying Web Catalog frontend...")
    heroes_91 = json.loads(HEROES_91_JSON.read_text(encoding="utf-8")) if HEROES_91_JSON.exists() else {"heroCount": 0, "heroes": []}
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
                "vfx_textures_png": len(vfx_tex_cache),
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
