#!/usr/bin/env python3
"""Reverse-engineering catalog extractor for all 149 original Cosmoteer HLSL .shader files.

Scans extracted_assets/Data/**/*.shader (or C:\\Temp\\Cosmoteer\\Data) to emit a compact
Git-tracked metadata catalog (data/shader_catalog.json) with SHA-256 hashes, HLSL includes,
uniform declarations, backbuffer usage, and links to our restored Godot 4.7.2 .gdshader ports.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_COSMOTEER = Path(os.environ.get("COSMOTEER_ROOT", r"C:\Temp\Cosmoteer"))
DEFAULT_CATALOG = ROOT / "data" / "shader_catalog.json"

RESTORED_PORTS: dict[str, dict[str, Any]] = {
    "assets/shaders/shield_arc.gdshader": {
        "sources": [
            "ships/terran/shield_gen_small/shield.shader",
            "ships/terran/shield_gen_small/shield_overload.shader",
        ],
        "effect": "Arc energy shield plasma wave, hex damage shimmer, power ramp & hit flash",
    },
    "assets/shaders/ion_beam.gdshader": {
        "sources": [
            "shots/ion_beam/ion_beam.shader",
            "shots/ion_beam/ion_beam_overclocked.shader",
            "shots/resonance_beam/resonance_beam_base.shader",
        ],
        "effect": "Dual-scrolling cylindrical plasma ion/resonance beam with pinched end caps",
    },
    "assets/shaders/thruster_plume.gdshader": {
        "sources": [
            "ships/terran/thruster_small/particles/thruster_plume.shader",
            "ships/terran/thruster_small/particles/thruster_plume_light.shader",
            "ships/terran/thruster_rocket_nozzle/particles/thruster_plume_rocket.shader",
            "ships/terran/thruster_rocket_nozzle/particles/thruster_plume_light_rocket.shader",
        ],
        "effect": "Turbulent hot/cold/core exhaust plume & nozzle light with engine-room overclock overdrive",
    },
    "assets/shaders/shockwave.gdshader": {
        "sources": [
            "ships/terran/reactor_small/particles/reactor_shockwave.shader",
            "shots/missile_emp/particles/missile_emp_shockwave.shader",
            "shots/missile_nuke/particles/missile_nuke_shockwave.shader",
            "shots/missile_thermal/particles/missile_thermal_shockwave.shader",
        ],
        "effect": "Expanding shockwave ring with HE/Nuke/Meltdown blast & EMP sinusoidal waves",
    },
    "assets/shaders/fire_effect.gdshader": {
        "sources": [
            "statuses/fire/particles/fire.shader",
        ],
        "effect": "Opposing dual-scroll fire noise mask with authentic Cosmoteer thermal color ramp",
    },
    "assets/shaders/tractor_beam.gdshader": {
        "sources": [
            "shots/tractor_beam/tractor_beam.shader",
            "shots/tractor_beam/tractor_beam_simple.shader",
            "crew/salvage_beam.shader",
        ],
        "effect": "Travelling displacement wave rings & harmonic bands along tractor/manipulator beams",
    },
    "assets/shaders/planet_halo.gdshader": {
        "sources": [
            "planets/halo.shader",
            "planets/planet.shader",
        ],
        "effect": "3D hemisphere-lit rotating atmospheric planetary corona halo",
    },
    "assets/shaders/nebula_shroud.gdshader": {
        "sources": [
            "nebulas/nebula_base.shader",
            "nebulas/electron/nebula_electron.shader",
            "nebulas/ion_storm/nebula_ion_storm_lightning.shader",
            "backgrounds/shroud.shader",
        ],
        "effect": "GPU space nebula clouds, Voronoi ion storm arcs, and circular sonar shroud sweep",
    },
    "assets/shaders/resonance_beam.gdshader": {
        "sources": [
            "shots/resonance_beam/resonance_beam.shader",
            "shots/resonance_beam/resonance_beam_hit.shader",
            "shots/resonance_beam/resonance_beam_light.shader",
            "shots/resonance_beam/resonance_beam_distortion.shader",
        ],
        "effect": "Thermal harmonic resonance wave beam with dilation ramp & polar hit shimmer (REA verified)",
    },
    "assets/shaders/electric_lightning.gdshader": {
        "sources": [
            "shots/disruptor_bolt/particles/particle_lightning.shader",
            "shots/missile_emp/particles/sprite_lightning.shader",
            "shots/disruptor_bolt/particles/drain.shader",
            "shots/ion_beam/particles/ion_storm.shader",
        ],
        "effect": "Forward/backward sawtooth electric lightning arcs & shield-drain sparks (REA verified)",
    },
    "assets/shaders/ftl_warp.gdshader": {
        "sources": [
            "ships/common/ftl_distortion.shader",
            "ships/common/ftl_light_speed.shader",
            "ships/terran/hyperdrive_beacon/hyperdrive_beacon.shader",
            "ships/terran/hyperdrive_beacon/hyperdrive_beacon_simple.shader",
        ],
        "effect": "FTL warp ring distortion, light-speed streak stretch & polar beacon harmonic rings (REA verified)",
    },
    "assets/shaders/heat_shimmer.gdshader": {
        "sources": [
            "statuses/heat/heat.shader",
            "statuses/heat/heat_simple.shader",
            "statuses/scorched/particles/scorched.shader",
            "statuses/fire_foam/particles/fire_foam.shader",
            "ships/terran/radiator/particles/radiator_heat_distortion.shader",
        ],
        "effect": "Dual-scroll ship-space thermal heat shimmer, scorched ember glow & fire-extinguisher foam (REA verified)",
    },
    "assets/shaders/railgun_ring.gdshader": {
        "sources": [
            "shots/bullet_railgun/particles/rings_distortion.shader",
            "shots/chaingun_shot/chaingun_bullet.shader",
            "shots/chaingun_shot/chaingun_distortion.shader",
        ],
        "effect": "Railgun electromagnetic radial shockwave distortion rings & Chaingun tracer stream (REA verified)",
    },
    "assets/shaders/mine_armed.gdshader": {
        "sources": [
            "shots/mine/particles/mine_armed.shader",
        ],
        "effect": "Polar-coordinate segmented proximity-armed mine sensor ring & danger pulse (REA verified)",
    },
    "assets/shaders/weapon_muzzle_flash.gdshader": {
        "sources": [
            "common_effects/fancy_light.shader",
            "common_effects/point_light.shader",
            "common_effects/particles/particle_light.shader",
            "common_effects/particles/particle_light_directional.shader",
            "common_effects/particles/particle_light_emissive.shader",
            "common_effects/particles/particle_dissolve.shader",
        ],
        "effect": "Directional muzzle blast cone, emissive fancy_light bloom & dissolve fade at animated barrel tip (REA verified)",
    },
    "assets/shaders/particle_distort.gdshader": {
        "sources": [
            "common_effects/particles/particle_distort.shader",
            "common_effects/particles/base_particle.shader",
            "common_effects/particles/particle_lit.shader",
            "common_effects/particles/particle_lit_additive.shader",
        ],
        "effect": "TwoColor noise-eroded plasma fireball & explosion blast distortion (REA TwoColorParticleQuadRenderer verified)",
    },
    "assets/shaders/beam_light_halo.gdshader": {
        "sources": [
            "common_effects/fancy_beam_light.shader",
            "common_effects/basic_beam.shader",
            "common_effects/base_beam.shader",
        ],
        "effect": "Capsule-segment beam light halo with reflective/additive/unlit falloff along ion/resonance/mining beams (REA BeamEffect verified)",
    },
    "assets/shaders/heat_absorb.gdshader": {
        "sources": [
            "ships/terran/heat_exchanger/particles/heat_absorb.shader",
            "ships/terran/radiator/radiator_line.shader",
            "statuses/scorched/particles/scorched_simple.shader",
            "statuses/fire/particles/fire_smoke.shader",
        ],
        "effect": "Sine-wave thermal/energy absorption stream, ion prism crystal refraction & scorched ember glow (REA ParticleEffect verified)",
    },
}

_INCLUDE_RE = re.compile(r'^\s*#include\s+"([^"]+)"', re.MULTILINE)
_UNIFORM_RE = re.compile(
    r'^\s*(?:float[234]?(?:x[234])?|int|bool)\s+(_[A-Za-z0-9_]+)\b',
    re.MULTILINE,
)
_TEXTURE_RE = re.compile(r'^\s*Texture2D\s+(_[A-Za-z0-9_]+)\b', re.MULTILINE)


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def extract_shader_catalog(data_root: Path, template_root: Path = ROOT) -> dict[str, Any]:
    shader_files = sorted(data_root.rglob("*.shader"))
    source_to_port: dict[str, str] = {}
    for port_path, info in RESTORED_PORTS.items():
        for src_rel in info["sources"]:
            source_to_port[src_rel] = port_path

    entries: list[dict[str, Any]] = []
    cat_counts: Counter[str] = Counter()
    for p in shader_files:
        rel = p.relative_to(data_root).as_posix()
        raw = p.read_bytes()
        txt = raw.decode("utf-8", errors="ignore")
        parts = rel.split("/")
        category = parts[0] if len(parts) > 1 else "root"
        cat_counts[category] += 1
        entries.append({
            "path": rel,
            "category": category,
            "bytes": len(raw),
            "sha256": sha256_bytes(raw),
            "includes": _INCLUDE_RE.findall(txt),
            "uniforms": sorted(set(_UNIFORM_RE.findall(txt))),
            "textures": sorted(set(_TEXTURE_RE.findall(txt))),
            "uses_backbuffer": "_capturedBackBuffer" in txt,
            **({"restored_port": source_to_port[rel]} if rel in source_to_port else {}),
        })

    ports_summary: list[dict[str, Any]] = []
    for port_rel, info in RESTORED_PORTS.items():
        port_file = template_root / port_rel
        port_bytes = port_file.read_bytes() if port_file.is_file() else b""
        ports_summary.append({
            "gdshader": port_rel,
            "exists": port_file.is_file(),
            "bytes": len(port_bytes),
            "sha256": sha256_bytes(port_bytes) if port_bytes else "",
            "sources": info["sources"],
            "effect": info["effect"],
        })

    return {
        "version": 1,
        "summary": {
            "total_original_shaders": len(entries),
            "restored_gdshaders": len(ports_summary),
            "covered_original_sources": len(source_to_port),
            "by_category": dict(sorted(cat_counts.items())),
        },
        "restored_ports": ports_summary,
        "shaders": entries,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract catalog of all Cosmoteer .shader files & restored .gdshader ports.")
    parser.add_argument("--cosmoteer-root", type=Path, default=DEFAULT_COSMOTEER)
    parser.add_argument("--out", type=Path, default=DEFAULT_CATALOG)
    args = parser.parse_args()

    data_root = ROOT / "extracted_assets" / "Data"
    if not data_root.is_dir():
        data_root = args.cosmoteer_root / "Data"
    if not data_root.is_dir():
        raise FileNotFoundError(f"Cosmoteer Data directory not found: {data_root}")

    catalog = extract_shader_catalog(data_root, ROOT)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(catalog, indent=2) + "\n", encoding="utf-8")
    s = catalog["summary"]
    print(
        f"Extracted {s['total_original_shaders']} original .shader files -> {args.out.name} "
        f"({s['restored_gdshaders']} restored .gdshader ports covering {s['covered_original_sources']} sources)"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
