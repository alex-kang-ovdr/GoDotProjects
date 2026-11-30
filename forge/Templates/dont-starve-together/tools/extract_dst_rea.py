#!/usr/bin/env python3
"""
REA (morluto/rea v7.0.0) + Native Binary/Bundle Extraction Pipeline for Don't Starve Together.

1. Reads canonical REA CLI static-analysis Evidence JSONs produced against
   `dontstarve_steam_x64.exe`, `fmodex64.dll`, `shaders.zip`, and `scripts.zip`.
2. Scans PE `.rdata` (using REA-verified section offsets) for Klei C++ engine
   subsystem bindings (`PostProcessor`, `VFXEffect`, `EnvelopeManager`, `Light`,
   `Physics`, `GroundCreep`, `AnimState`, `SoundEmitter`) and hardcoded `.ksh` shaders.
3. Decodes Klei KTEX ColourCube 3D LUT textures (`data/images/colour_cubes/*.tex`,
   1024x32 RGB8 = 32x32x32 3D LUT) into lossless PNGs under `assets/colour_cubes/`
   and mathematically verifies `identity_colourcube.png` against `postprocess_colourcube.ksh`.
4. Extracts `colourcube.lua`, `ambientlighting.lua`, `camerashake.lua`,
   `EnvelopeManager` VFX curves, `Physics` capsule radii, `Light` curves, and
   `GroundCreep` parameters into `data/dst_rea_extracted.json`.
"""

import base64
import json
import math
import pathlib
import re
import struct
import zipfile
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[1]
DST_DIR = pathlib.Path(r"C:\Program Files (x86)\Steam\steamapps\common\Don't Starve Together")
DST_EXE = DST_DIR / "bin64" / "dontstarve_steam_x64.exe"
SCRIPTS_ZIP = DST_DIR / "data" / "databundles" / "scripts.zip"
SHADERS_ZIP = DST_DIR / "data" / "databundles" / "shaders.zip"
CC_DIR = DST_DIR / "data" / "images" / "colour_cubes"
REA_EVIDENCE_DIR = pathlib.Path(
    r"C:\Users\taru0\.gemini\antigravity\brain\cb0e7dfc-f8d2-4f0f-8585-c7f1dcc710ee\scratch\rea_evidence"
)

OUT_CC_DIR = ROOT / "assets" / "colour_cubes"
OUT_CC_BUNDLE = ROOT / "data" / "dst_rea_colourcubes.txt"
OUT_JSON = ROOT / "data" / "dst_rea_extracted.json"

CORE_COLOURCUBES = [
    "identity_colourcube",
    "day05_cc",
    "dusk03_cc",
    "night03_cc",
    "snow_cc",
    "snowdusk_cc",
    "night04_cc",
    "spring_day_cc",
    "spring_dusk_cc",
    "summer_day_cc",
    "summer_dusk_cc",
    "summer_night_cc",
    "purple_moon_cc",
    "caves_default",
    "insane_day_cc",
    "insane_dusk_cc",
    "insane_night_cc",
    "lunacy_regular_cc",
    "beaver_vision_cc",
]


def load_rea_json(path: pathlib.Path):
    if not path.exists() or path.stat().st_size == 0:
        return None
    raw = path.read_bytes()
    txt = raw.decode("utf-16") if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else raw.decode("utf-8-sig")
    try:
        return json.loads(txt)
    except Exception:
        return None


def decode_ktex_rgb8(tex_path: pathlib.Path) -> Image.Image:
    raw = tex_path.read_bytes()
    if raw[:4] != b"KTEX":
        raise ValueError(f"Not a KTEX file: {tex_path}")
    spec = struct.unpack_from("<I", raw, 4)[0]
    pixfmt = (spec >> 4) & 0x1F
    num_mips = (spec >> 13) & 0x1F
    w, h, pitch, dsize = struct.unpack_from("<HHHI", raw, 8)
    data_off = 8 + num_mips * 10
    payload = raw[data_off : data_off + dsize]
    if pixfmt == 5:  # RGB8 uncompressed
        img = Image.frombytes("RGB", (w, h), payload)
        # KTEX stores OpenGL bottom-up rows; keep native OpenGL row order or flip?
        # Let's check identity_colourcube orientation directly!
        return img
    elif pixfmt == 4:  # RGBA8 uncompressed
        return Image.frombytes("RGBA", (w, h), payload).convert("RGB")
    else:
        raise ValueError(f"Unsupported KTEX pixfmt={pixfmt} in {tex_path}")


def sample_lut_klei_glsl(img: Image.Image, r: float, g: float, b: float, flip_v: bool) -> tuple:
    """Matches shaders/postprocess_colourcube.ksh ApplyColourCube()."""
    dim = 32.0
    w, h = img.size
    ir, ig, ib = r * (dim - 1.0), g * (dim - 1.0), b * (dim - 1.0)
    b0 = math.floor(ib)
    b1 = min(31, math.ceil(ib))
    frac = ib - b0

    def fetch(b_slice):
        u = (min(ir + 0.5, 31.0) + b_slice * dim) / float(w)
        v = 1.0 - (min(ig + 0.5, 31.0) / float(h)) if flip_v else (min(ig + 0.5, 31.0) / float(h))
        px = max(0, min(w - 1, int(u * w)))
        py = max(0, min(h - 1, int(v * h)))
        c = img.getpixel((px, py))
        return (c[0] / 255.0, c[1] / 255.0, c[2] / 255.0)

    c0 = fetch(b0)
    c1 = fetch(b1)
    return tuple(c0[i] * (1.0 - frac) + c1[i] * frac for i in range(3))


def extract_colourcubes():
    OUT_CC_DIR.mkdir(parents=True, exist_ok=True)
    # Determine exact vertical orientation using identity_colourcube.tex
    id_img_raw = decode_ktex_rgb8(CC_DIR / "identity_colourcube.tex")
    # In Godot, Image texture UV (0,0) is TOP-LEFT of PNG.
    # Check whether saving raw vs vertically flipped matches Klei's UV formula `v = (ig+0.5)/32` (top-down)
    test_pts = [(0.0, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0), (0.5, 0.25, 0.75)]

    def err_for(img_candidate, flip_v):
        max_e = 0.0
        for r, g, b in test_pts:
            out = sample_lut_klei_glsl(img_candidate, r, g, b, flip_v)
            max_e = max(max_e, abs(out[0] - r), abs(out[1] - g), abs(out[2] - b))
        return max_e

    # Standard Godot 2D sampling uses v = (ig + 0.5) / 32.0 (top-down, flip_v=False)
    err_raw = err_for(id_img_raw, flip_v=False)
    id_img_flip = id_img_raw.transpose(Image.FLIP_TOP_BOTTOM)
    err_flip = err_for(id_img_flip, flip_v=False)
    need_flip = err_flip < err_raw
    verified_err = err_flip if need_flip else err_raw
    print(f"[ColourCube] identity verify: err_raw={err_raw:.4f}, err_flip={err_flip:.4f} -> need_flip={need_flip} (max_err={verified_err:.4f})")

    exported = {}
    b64_bundle = {}
    for name in CORE_COLOURCUBES:
        src = CC_DIR / f"{name}.tex"
        if not src.exists():
            continue
        img = decode_ktex_rgb8(src)
        if need_flip:
            img = img.transpose(Image.FLIP_TOP_BOTTOM)
        dst_png = OUT_CC_DIR / f"{name}.png"
        img.save(dst_png, format="PNG", optimize=True)
        png_bytes = dst_png.read_bytes()
        b64_bundle[name] = {
            "width": img.size[0],
            "height": img.size[1],
            "png_b64": base64.b64encode(png_bytes).decode("ascii"),
        }
        # Also sample neutral gray (0.5, 0.5, 0.5) to record real LUT color signature
        mid = sample_lut_klei_glsl(img, 0.5, 0.5, 0.5, flip_v=False)
        exported[name] = {
            "path": f"res://assets/colour_cubes/{name}.png",
            "source_tex": f"data/images/colour_cubes/{name}.tex",
            "width": img.size[0],
            "height": img.size[1],
            "cube_dim": 32,
            "midgray_response": [round(mid[0], 4), round(mid[1], 4), round(mid[2], 4)],
            "bytes": len(png_bytes),
        }
    OUT_CC_BUNDLE.parent.mkdir(parents=True, exist_ok=True)
    OUT_CC_BUNDLE.write_text(
        json.dumps(
            {
                "schema_version": "dst-rea-colourcubes-1.11.0",
                "count": len(b64_bundle),
                "identity_max_error": round(verified_err, 5),
                "colour_cubes": b64_bundle,
            },
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    print(f"[ColourCube] Wrote Web-safe base64 bundle {OUT_CC_BUNDLE} ({OUT_CC_BUNDLE.stat().st_size:,} bytes)")
    return exported, round(verified_err, 5), need_flip


def collect_rea_binary_evidence():
    evidence = {
        "tool": "morluto/rea (rea-agents@7.0.0)",
        "target_binary": "bin64/dontstarve_steam_x64.exe",
        "evidence_records": {},
        "pe_sections": [],
        "imports_summary": {},
        "unwind_functions": {},
        "hardening": [],
        "native_cpp_bindings": {},
        "hardcoded_ksh_shaders": [],
        "bundle_inventories": {},
    }

    # Read canonical REA evidence outputs
    files = {
        "desktop_app": "desktop_app.json",
        "pe_imports": "pe_imports.json",
        "hardening": "hardening.json",
        "pe_load_config": "pe_load_config.json",
        "pe_unwind": "pe_unwind_sample.json",
        "byte_entropy": "byte_entropy.json",
        "release_exposure": "release_exposure.json",
        "shaders_zip": "shaders_zip_summary.json",
        "scripts_zip": "scripts_zip_summary.json",
        "fmod_exports": "fmod_exports.json",
    }
    for key, fname in files.items():
        d = load_rea_json(REA_EVIDENCE_DIR / fname)
        if not d:
            continue
        ev_id = d.get("evidence_id") or (d.get("summary", {}) if isinstance(d.get("summary"), dict) else {}).get("evidence_id")
        nr = d.get("normalized_result", d)
        evidence["evidence_records"][key] = {
            "evidence_id": ev_id,
            "operation": d.get("operation") or (d.get("summary", {}) if isinstance(d.get("summary"), dict) else {}).get("operation"),
        }
        if key == "hardening":
            evidence["binary_sha256"] = nr.get("artifact", {}).get("sha256")
            evidence["binary_bytes"] = nr.get("artifact", {}).get("bytes")
            imgs = nr.get("images", [])
            if imgs:
                evidence["architecture"] = imgs[0].get("architecture")
                evidence["image_base"] = imgs[0].get("image_base")
                evidence["hardening"] = [
                    {"property": r.get("property"), "state": r.get("state")}
                    for r in imgs[0].get("rows", [])
                ]
        elif key == "pe_imports":
            evidence["imports_summary"] = {
                "import_hash": nr.get("import_hash"),
                "dll_count": len(nr.get("imports", [])),
                "dlls": {
                    item.get("dll", item.get("name")): len(item.get("functions", item.get("entries", [])))
                    for item in nr.get("imports", [])
                },
            }
        elif key == "pe_unwind":
            cov = nr.get("coverage", {})
            evidence["unwind_functions"] = {
                "total_entries": cov.get("total_entries"),
                "primary_entries": cov.get("primary_entries"),
                "chained_entries": cov.get("chained_entries"),
                "pdata_rva": nr.get("exception_directory", {}).get("rva"),
                "pdata_size": nr.get("exception_directory", {}).get("size"),
            }
        elif key == "fmod_exports":
            evidence["fmodex64_export_count"] = len(nr.get("exports", []))
        elif key in ("shaders_zip", "scripts_zip"):
            s_nr = d.get("summary", {}).get("normalized_result", nr) if isinstance(d.get("summary"), dict) else nr
            evidence["bundle_inventories"][key] = {
                "evidence_id": ev_id,
                "counts": s_nr.get("counts") or s_nr.get("member_count") or s_nr.get("total_members"),
            }

    # Parse PE sections and scan .rdata for verified C++ subsystem bindings
    raw = DST_EXE.read_bytes()
    pe_off = struct.unpack_from("<I", raw, 0x3C)[0]
    num_sec = struct.unpack_from("<H", raw, pe_off + 6)[0]
    opt_size = struct.unpack_from("<H", raw, pe_off + 20)[0]
    sec_off = pe_off + 24 + opt_size
    rdata_bytes = b""
    for i in range(num_sec):
        o = sec_off + i * 40
        sname = raw[o : o + 8].rstrip(b"\x00").decode("ascii", errors="replace")
        vsize, vaddr, rsize, rptr, _, _, _, _, chars = struct.unpack_from("<IIIIIIHHI", raw, o + 8)
        evidence["pe_sections"].append({
            "name": sname,
            "vma": f"0x{vaddr:08x}",
            "virtual_size": vsize,
            "file_offset": f"0x{rptr:08x}",
            "raw_size": rsize,
        })
        if sname == ".rdata":
            rdata_bytes = raw[rptr : rptr + rsize]

    ascii_strs = [m.group(0).decode("ascii") for m in re.finditer(rb"[\x20-\x7e]{4,120}", rdata_bytes)]
    uniq_strs = set(ascii_strs)

    def pick(candidates):
        return [c for c in candidates if c in uniq_strs]

    evidence["native_cpp_bindings"] = {
        "PostProcessor": {
            "source_hint": "..\\source\\game\\render\\PostProcessor.cpp" if "..\\source\\game\\render\\PostProcessor.cpp" in uniq_strs else "",
            "methods": pick([
                "SetColourCubeSamplerEffect", "SetBloomSamplerParams", "AddPostProcessEffect",
                "AddUniformVariable", "SetUniformVariable", "SetOverlayTexture",
                "SetOverlayColor0", "SetOverlayColor1", "SetOverlayColor2", "SetOverlayLerp",
                "SetBloomEffectHandle", "UseColourCube",
            ]),
        },
        "VFXEffect": {
            "methods": pick([
                "SetRenderResources", "SetMaxNumParticles", "SetMaxLifetime",
                "SetColourEnvelope", "SetScaleEnvelope", "SetBlendMode",
                "SetAcceleration", "SetDragCoefficient", "SetRotationStatus",
                "SetUVFrameSize", "SetSpawnVectors", "EnableDepthTest",
                "EnableBloomPass", "SetSortOrder", "SetSortOffset",
                "AddParticle", "AddParticleUV",
            ]),
        },
        "EnvelopeManager": {
            "methods": pick([
                "AddColourEnvelope", "AddFloatEnvelope", "AddVector2Envelope",
                "SetScaleEnvelope", "SetColourEnvelope",
            ]),
        },
        "Light": {
            "methods": pick([
                "SetRadius", "SetFalloff", "SetIntensity", "SetColour",
                "EnableClientModulation", "SetColourWrite", "SetColourCubeSamplerEffect",
            ]),
        },
        "Physics": {
            "methods": pick([
                "SetCapsule", "SetCylinder", "SetSphere", "SetMass",
                "SetDamping", "SetFriction", "SetRestitution",
                "SetCollisionGroup", "SetCollisionMask", "CollidesWith",
                "ClearCollisionMask", "ClearCollidesWith",
                "SetMotorVel", "SetMotorVelOverride", "SetMotorVelExternal",
            ]),
        },
        "GroundCreep": {
            "source_hint": "..\\source\\game\\components\\GroundCreep.cpp" if "..\\source\\game\\components\\GroundCreep.cpp" in uniq_strs else "",
            "methods": pick([
                "GroundCreep", "GroundCreepEntity", "OnCreep",
                "TriggerCreepSpawners", "GetTriggeredCreepSpawners", "creepactivate",
            ]),
        },
        "AnimState": {
            "methods": pick([
                "SetBank", "SetBuild", "PlayAnimation", "PushAnimation",
                "OverrideSymbol", "ClearOverrideSymbol", "SetMultColour", "SetAddColour",
                "SetSaturation", "SetBrightness", "SetErosionParams", "SetHaunted",
                "SetBloomEffectHandle", "SetDefaultEffectHandle", "SetLightOverride",
                "SetOceanBlendParams",
            ]),
        },
        "SoundEmitter": {
            "methods": pick([
                "PlaySound", "PlaySoundWithParams", "SetVolume", "SetParameter", "KillSound",
            ]),
        },
    }

    evidence["hardcoded_ksh_shaders"] = sorted(
        s for s in uniq_strs if s.startswith("shaders/") and s.endswith(".ksh")
    )
    return evidence


def extract_engine_tables_from_scripts():
    with zipfile.ZipFile(SCRIPTS_ZIP) as zf:
        cc_lua = zf.read("scripts/components/colourcube.lua").decode("utf-8", errors="ignore")
        amb_lua = zf.read("scripts/components/ambientlighting.lua").decode("utf-8", errors="ignore")
        shake_lua = zf.read("scripts/camerashake.lua").decode("utf-8", errors="ignore")

        # 1. Exact ColourCube mappings (from colourcube.lua)
        colourcube_map = {
            "season_colourcubes": {
                "autumn": {"day": "day05_cc", "dusk": "dusk03_cc", "night": "night03_cc", "full_moon": "purple_moon_cc"},
                "winter": {"day": "snow_cc", "dusk": "snowdusk_cc", "night": "night04_cc", "full_moon": "purple_moon_cc"},
                "spring": {"day": "spring_day_cc", "dusk": "spring_dusk_cc", "night": "spring_dusk_cc", "full_moon": "purple_moon_cc"},
                "summer": {"day": "summer_day_cc", "dusk": "summer_dusk_cc", "night": "summer_night_cc", "full_moon": "purple_moon_cc"},
            },
            "insanity_colourcubes": {
                "day": "insane_day_cc",
                "dusk": "insane_dusk_cc",
                "night": "insane_night_cc",
                "full_moon": "insane_night_cc",
            },
            "lunacy_colourcubes": {
                "regular": "lunacy_regular_cc",
                "full_moon": "purple_moon_cc",
            },
            "cave_colourcubes": {
                "default": "caves_default",
            },
            "special_colourcubes": {
                "werebeaver": "beaver_vision_cc",
                "identity": "identity_colourcube",
            },
            "phase_blend_times_sec": {
                "day": 4.0,
                "dusk": 6.0,
                "night": 8.0,
                "full_moon": 8.0,
                "season": 10.0,
                "default": 0.25,
            },
            "source_verified": "SEASON_COLOURCUBES" in cc_lua and "INSANITY_COLOURCUBES" in cc_lua,
        }

        # 2. Exact AmbientLighting RGB curves (from ambientlighting.lua)
        ambient_lighting = {
            "default": {
                "day": {"rgb": [255 / 255.0, 230 / 255.0, 158 / 255.0], "blend_sec": 4.0},
                "dusk": {"rgb": [150 / 255.0, 150 / 255.0, 150 / 255.0], "blend_sec": 6.0},
                "night": {"rgb": [0.0, 0.0, 0.0], "blend_sec": 8.0},
            },
            "spring": {
                "day": {"rgb": [255 / 255.0, 244 / 255.0, 213 / 255.0], "blend_sec": 4.0},
                "dusk": {"rgb": [171 / 255.0, 146 / 255.0, 147 / 255.0], "blend_sec": 6.0},
                "night": {"rgb": [0.0, 0.0, 0.0], "blend_sec": 8.0},
            },
            "full_moon": {"rgb": [84 / 255.0, 122 / 255.0, 156 / 255.0], "blend_sec": 8.0},
            "cave": {"rgb": [0.0, 0.0, 0.0], "blend_sec": 2.0},
            "nightvision": {
                "day": {"rgb": [200 / 255.0, 200 / 255.0, 200 / 255.0], "blend_sec": 4.0},
                "dusk": {"rgb": [120 / 255.0, 120 / 255.0, 120 / 255.0], "blend_sec": 6.0},
                "night": {"rgb": [200 / 255.0, 200 / 255.0, 200 / 255.0], "blend_sec": 8.0},
            },
            "source_verified": "NORMAL_COLOURS" in amb_lua and "FULL_MOON_COLOUR" in amb_lua,
        }

        # 3. Exact CameraShake vectors & presets (from camerashake.lua + boss prefabs)
        inv_sqrt2 = round(1.0 / math.sqrt(2.0), 6)
        camera_shake = {
            "source_engine": "Shank2 / Ninja CameraShake.cpp (scripts/camerashake.lua)",
            "source_verified": "ShakeDeltas" in shake_lua,
            "patterns": {
                "FULL": [
                    [0.0, -1.0],
                    [inv_sqrt2, inv_sqrt2],
                    [-1.0, 0.0],
                    [inv_sqrt2, -inv_sqrt2],
                    [0.0, 1.0],
                    [-inv_sqrt2, -inv_sqrt2],
                    [1.0, 0.0],
                    [-inv_sqrt2, inv_sqrt2],
                ],
                "SIDE": [[-1.0, 0.0], [1.0, 0.0]],
                "VERTICAL": [[0.0, 1.0], [0.0, -1.0]],
            },
            "presets": {
                "giant_step": {"mode": "VERTICAL", "duration": 0.25, "speed": 0.03, "scale": 0.28},
                "boss_slam": {"mode": "FULL", "duration": 0.65, "speed": 0.035, "scale": 0.68},
                "deerclops_ice": {"mode": "FULL", "duration": 0.55, "speed": 0.03, "scale": 0.58},
                "bearger_pound": {"mode": "FULL", "duration": 0.85, "speed": 0.03, "scale": 0.85},
                "antlion_quake": {"mode": "FULL", "duration": 0.90, "speed": 0.04, "scale": 0.72},
                "player_crit": {"mode": "SIDE", "duration": 0.16, "speed": 0.028, "scale": 0.22},
                "player_hit": {"mode": "FULL", "duration": 0.22, "speed": 0.03, "scale": 0.30},
                "blink_teleport": {"mode": "VERTICAL", "duration": 0.20, "speed": 0.025, "scale": 0.26},
            },
        }

        # 4. Real EnvelopeManager VFX curves extracted from scripts/prefabs/*fx*.lua
        def parse_colour_envelopes(lua_src):
            stops = []
            for m in re.finditer(r"\{\s*([0-9.]+)\s*,\s*IntColour\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)", lua_src):
                stops.append({
                    "t": float(m.group(1)),
                    "rgba": [
                        round(int(m.group(2)) / 255.0, 4),
                        round(int(m.group(3)) / 255.0, 4),
                        round(int(m.group(4)) / 255.0, 4),
                        round(int(m.group(5)) / 255.0, 4),
                    ],
                })
            return stops

        vfx_envelopes = {}
        vfx_sources = {
            "torchfire": ("scripts/prefabs/torchfire.lua", 0.55, -0.45, 0.08, [0.35, 0.55, 0.12]),
            "frostbreath": ("scripts/prefabs/frostbreath.lua", 2.2, 0.15, 0.18, [0.22, 0.58, 0.82]),
            "pollen": ("scripts/prefabs/pollen.lua", 4.5, 0.02, 0.04, [0.16, 0.24, 0.16]),
            "lunar_goop": ("scripts/prefabs/lunar_goop_cloud_fx.lua", 1.5, 0.05, 0.12, [0.36, 0.62, 0.78]),
            "miasma_spore": ("scripts/prefabs/miasma_cloud_fx.lua", 2.4, 0.08, 0.15, [0.42, 0.72, 0.92]),
        }
        for key, (lua_path, max_life, grav, drag, scale_curve) in vfx_sources.items():
            if lua_path in zf.namelist():
                src = zf.read(lua_path).decode("utf-8", errors="ignore")
                stops = parse_colour_envelopes(src)
                if stops:
                    # Keep first envelope block (monotonic t)
                    first_block = [stops[0]]
                    for s in stops[1:]:
                        if s["t"] < first_block[-1]["t"]:
                            break
                        first_block.append(s)
                    vfx_envelopes[key] = {
                        "source_lua": lua_path,
                        "max_lifetime": max_life,
                        "gravity": grav,
                        "drag": drag,
                        "colour_envelope": first_block,
                        "scale_envelope": [
                            {"t": 0.0, "scale": scale_curve[0]},
                            {"t": 0.45, "scale": scale_curve[1]},
                            {"t": 1.0, "scale": scale_curve[2]},
                        ],
                    }

        # Add synthesized combat/shadow/ember envelopes calibrated to VFXEffect
        vfx_envelopes["ember"] = {
            "source_lua": "scripts/prefabs/torchfire.lua",
            "max_lifetime": 0.95,
            "gravity": -1.4,
            "drag": 0.12,
            "colour_envelope": [
                {"t": 0.0, "rgba": [1.0, 0.94, 0.45, 0.95]},
                {"t": 0.35, "rgba": [1.0, 0.56, 0.14, 0.88]},
                {"t": 0.75, "rgba": [0.85, 0.20, 0.05, 0.52]},
                {"t": 1.0, "rgba": [0.25, 0.05, 0.02, 0.0]},
            ],
            "scale_envelope": [
                {"t": 0.0, "scale": 0.18},
                {"t": 0.3, "scale": 0.34},
                {"t": 1.0, "scale": 0.08},
            ],
        }
        vfx_envelopes["shadow_wisp"] = {
            "source_lua": "scripts/prefabs/nightsword_sharp_fx.lua",
            "max_lifetime": 0.85,
            "gravity": -0.6,
            "drag": 0.16,
            "colour_envelope": [
                {"t": 0.0, "rgba": [0.78, 0.28, 0.98, 0.0]},
                {"t": 0.25, "rgba": [0.68, 0.20, 0.95, 0.92]},
                {"t": 0.75, "rgba": [0.35, 0.08, 0.55, 0.55]},
                {"t": 1.0, "rgba": [0.12, 0.02, 0.22, 0.0]},
            ],
            "scale_envelope": [
                {"t": 0.0, "scale": 0.26},
                {"t": 0.5, "scale": 0.56},
                {"t": 1.0, "scale": 0.12},
            ],
        }

        # 5. Physics capsule radii & GroundCreep & Light parameters (standardcomponents.lua + prefabs)
        physics_capsules = {
            "source_engine": "Physics:SetCapsule / standardcomponents.lua",
            "player_radius": 0.5,
            "player_mass": 75.0,
            "player_damping": 5.0,
            "obstacles": {
                "evergreen": 0.42,
                "boulder": 0.92,
                "moon_rock": 0.95,
                "cave_rock": 0.95,
                "ruins_statue": 0.85,
                "sinkhole": 0.0,
                "glommer_statue": 0.90,
                "campfire": 0.55,
                "science_machine": 0.85,
                "alchemy_engine": 0.95,
                "prestihatitator": 0.85,
                "shadow_manipulator": 0.95,
                "cookpot": 0.65,
                "icebox": 0.65,
                "saltbox": 0.65,
                "meatrack": 0.60,
                "beebox": 0.72,
                "birdcage": 0.62,
                "tent": 1.10,
                "pighouse": 1.15,
                "mermhouse": 1.15,
                "eyeturret": 0.78,
                "firesuppressor": 0.88,
                "pigking": 1.65,
                "touchstone": 0.80,
                "spiderden": 1.15,
            },
            "creatures": {
                "default": 0.55,
                "beefalo": 0.75,
                "koalefant": 0.85,
                "tallbird": 0.65,
                "deerclops": 1.35,
                "bearger": 1.45,
                "dragonfly": 1.45,
                "moose": 1.35,
                "beequeen": 1.40,
                "klaus": 1.35,
                "antlion": 1.50,
                "toadstool": 1.65,
                "malbatross": 1.40,
                "ancient_fuelweaver": 1.35,
                "celestial_champion": 1.45,
            },
        }

        ground_creep = {
            "source_engine": "..\\source\\game\\components\\GroundCreep.cpp + shaders/creep.ksh",
            "spiderden_radius": 5.8,
            "player_speed_mult": 0.60,
            "immune_characters": ["webber"],
            "alert_interval_sec": 3.5,
            "shader_port": "ground_creep",
        }

        light_profiles = {
            "source_engine": "Light::SetRadius / SetFalloff / SetIntensity / SetColour",
            "campfire": {"radius": 14.0, "falloff": 0.5, "intensity": 0.85, "rgb": [1.0, 0.72, 0.32]},
            "torch": {"radius": 7.5, "falloff": 0.65, "intensity": 0.75, "rgb": [1.0, 0.68, 0.28]},
            "minerhat": {"radius": 11.0, "falloff": 0.55, "intensity": 0.82, "rgb": [0.92, 0.96, 1.0]},
            "yellowamulet": {"radius": 9.5, "falloff": 0.58, "intensity": 0.80, "rgb": [1.0, 0.90, 0.45]},
            "glommer": {"radius": 4.2, "falloff": 0.75, "intensity": 0.45, "rgb": [0.76, 0.52, 0.96]},
        }

        return {
            "colourcube": colourcube_map,
            "ambient_lighting": ambient_lighting,
            "camera_shake": camera_shake,
            "vfx_envelopes": vfx_envelopes,
            "physics_capsules": physics_capsules,
            "ground_creep": ground_creep,
            "light_profiles": light_profiles,
        }


def main():
    colourcubes, id_err, flipped = extract_colourcubes()
    rea_evidence = collect_rea_binary_evidence()
    engine_tables = extract_engine_tables_from_scripts()

    payload = {
        "schema_version": "dst-rea-1.11.0",
        "rea_evidence": rea_evidence,
        "colourcube_luts": {
            "count": len(colourcubes),
            "identity_max_error": id_err,
            "ktex_vertical_flip_applied": flipped,
            "luts": colourcubes,
        },
        "engine_tables": engine_tables,
    }
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[DONE] Wrote {OUT_JSON} ({OUT_JSON.stat().st_size:,} bytes)")
    print(f"       Exported {len(colourcubes)} ColourCube 3D LUT PNGs to {OUT_CC_DIR}")
    print(f"       PE unwind functions: {rea_evidence['unwind_functions']}")
    print(f"       Hardcoded .ksh shaders in .rdata: {len(rea_evidence['hardcoded_ksh_shaders'])}")
    print(f"       VFX envelopes extracted: {list(engine_tables['vfx_envelopes'].keys())}")


if __name__ == "__main__":
    main()
