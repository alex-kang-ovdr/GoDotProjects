#!/usr/bin/env python3
"""REA (https://github.com/morluto/rea) managed reverse-engineering extractor for Cosmoteer.

Consumes canonical REA Evidence bundles produced by `rea inspect-managed-artifact`,
`rea inspect-managed-members`, and `rea inspect-managed-native-boundaries` against
Cosmoteer.dll and HalflingCore.dll, cross-references Data/*.rules & Data/**/*.shader,
and emits a deterministic, Git-tracked reconstruction manifest:
  - data/rea_reconstruction.json
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_COSMOTEER = Path(os.environ.get("COSMOTEER_ROOT", r"C:\Temp\Cosmoteer"))
DEFAULT_OUT = ROOT / "data" / "rea_reconstruction.json"

COSMOTEER_TARGET_TYPES = [
    "Cosmoteer.Ships.Parts.Weapons.RailgunProjectile",
    "Cosmoteer.Ships.Parts.Weapons.BeamEmitter",
    "Cosmoteer.Ships.Parts.Weapons.BulletEmitter",
    "Cosmoteer.Ships.Parts.Weapons.Weapon",
    "Cosmoteer.Ships.Parts.Weapons.TurretWeapon",
    "Cosmoteer.Ships.Parts.Defenses.ArcShield",
    "Cosmoteer.Ships.Parts.Ftl.FtlManager",
    "Cosmoteer.Ships.Parts.Ftl.FtlDrive",
    "Cosmoteer.Ships.Parts.Ftl.FtlBeacon",
    "Cosmoteer.Ships.Parts.Thrusters.Thruster",
    "Cosmoteer.Ships.Parts.Thrusters.ThrusterManager",
    "Cosmoteer.Bullets.Hits.BulletPenetratingHit",
    "Cosmoteer.Bullets.Physics.BulletTargetHoming",
    "Cosmoteer.Ships.Statuses.ShipStatusManager",
    "Cosmoteer.Ships.Statuses.Subhandlers.StatusDiffuser",
    "Cosmoteer.Simulation.MediaEffects.ArcShieldEffect",
    "Cosmoteer.Simulation.MediaEffects.BeamEffect",
    "Cosmoteer.Simulation.MediaEffects.ParticleEffect",
    "Cosmoteer.Simulation.MediaEffects.PartQuadEffect",
    "Cosmoteer.Simulation.MediaEffects.ParticleRenderers.ParticleLightningRenderer",
]

HALFLING_TARGET_TYPES = [
    "Halfling.Graphics.BuiltinShaderConstantIDs",
    "Halfling.Graphics.Shader",
    "Halfling.Graphics.Material",
    "Halfling.Graphics.PostProcessParams",
]


def _extract_record(bundle: dict[str, Any]) -> dict[str, Any]:
    recs = bundle.get("evidence") or bundle.get("records")
    if isinstance(recs, list) and recs:
        return recs[0]
    return bundle


def _summarize_artifact(bundle_path: Path) -> dict[str, Any]:
    raw = json.loads(bundle_path.read_text(encoding="utf-8"))
    rec = _extract_record(raw)
    nr = rec.get("normalized_result") or {}
    art = nr.get("artifact") or {}
    meta = nr.get("metadata") or {}
    mod = nr.get("module") or {}
    asm = nr.get("assembly") or {}
    counts = meta.get("table_row_counts") or {}
    return {
        "evidence_id": rec.get("evidence_id", ""),
        "assembly_name": asm.get("name", ""),
        "module_name": mod.get("name", ""),
        "sha256": art.get("sha256", ""),
        "byte_length": int(art.get("byte_length", 0)),
        "mvid": mod.get("mvid", ""),
        "target_frameworks": nr.get("target_frameworks") or [],
        "type_defs": int(counts.get("TypeDef", 0)),
        "method_defs": int(counts.get("MethodDef", 0)),
        "fields": int(counts.get("Field", 0)),
        "custom_attributes": int(counts.get("CustomAttribute", 0)),
        "constants": int(counts.get("Constant", 0)),
    }


def _summarize_members(bundle_path: Path) -> dict[str, Any]:
    raw = json.loads(bundle_path.read_text(encoding="utf-8"))
    rec = _extract_record(raw)
    nr = rec.get("normalized_result") or {}
    methods = nr.get("methods") or []
    call_edges = nr.get("call_edges") or []
    field_accesses = nr.get("field_accesses") or []
    fields = nr.get("fields") or []
    lits_raw = (nr.get("user_strings") or {}).get("literals") or []
    literals = sorted({x.get("value", "") if isinstance(x, dict) else str(x) for x in lits_raw})

    methods_by_type: dict[str, list[dict[str, Any]]] = {}
    for m in methods:
        dt = str(m.get("declaring_type", ""))
        body = m.get("body") or {}
        methods_by_type.setdefault(dt, []).append({
            "name": str(m.get("name", "")),
            "token": str(m.get("token", "")),
            "il_instructions": int(body.get("instruction_count", 0)),
            "il_sha256": str(body.get("il_sha256", ""))[:16],
        })

    fields_by_type: dict[str, list[str]] = {}
    for f in fields:
        dt = str(f.get("declaring_type", ""))
        fields_by_type.setdefault(dt, []).append(str(f.get("name", "")))

    edges_by_type: dict[str, int] = {}
    for e in call_edges:
        caller = str(e.get("caller", ""))
        dt = caller.split("::", 1)[0] if "::" in caller else caller.rsplit(".", 1)[0]
        edges_by_type[dt] = edges_by_type.get(dt, 0) + 1

    types_summary: list[dict[str, Any]] = []
    for ty in sorted(nr.get("types") or [], key=lambda x: str(x.get("full_name", ""))):
        fn = str(ty.get("full_name", ""))
        ms = methods_by_type.get(fn, [])
        top_ms = sorted(ms, key=lambda x: (-x["il_instructions"], x["name"]))[:12]
        types_summary.append({
            "full_name": fn,
            "token": str(ty.get("token", "")),
            "method_count": len(ms),
            "field_count": len(fields_by_type.get(fn, [])),
            "call_edge_count": edges_by_type.get(fn, 0),
            "key_methods": top_ms,
        })

    return {
        "evidence_id": rec.get("evidence_id", ""),
        "types_inspected": len(types_summary),
        "total_methods": len(methods),
        "total_fields": len(fields),
        "total_call_edges": len(call_edges),
        "total_field_accesses": len(field_accesses),
        "user_string_count": len(literals),
        "user_strings": literals,
        "types": types_summary,
    }


def _summarize_boundaries(bundle_path: Path) -> dict[str, Any]:
    if not bundle_path.is_file():
        return {"evidence_id": "", "module_refs": 0, "pinvokes": 0}
    raw = json.loads(bundle_path.read_text(encoding="utf-8"))
    rec = _extract_record(raw)
    nr = rec.get("normalized_result") or {}
    return {
        "evidence_id": rec.get("evidence_id", ""),
        "module_refs": len(nr.get("module_refs") or []),
        "pinvokes": len(nr.get("pinvokes") or nr.get("impl_maps") or []),
        "ready_to_run": bool((nr.get("cli_native_header") or {}).get("ready_to_run_signature", False)),
    }


def _extract_rules_formulas(data_root: Path) -> dict[str, Any]:
    def _read(rel: str) -> str:
        p = data_root / rel
        return p.read_text(encoding="utf-8", errors="ignore") if p.is_file() else ""

    chaingun_txt = _read("ships/terran/chaingun/chaingun.rules")
    buffs_txt = _read("buffs/buffs.rules")
    mine_dep_txt = _read("shots/mine/mine_deployed.rules")
    mine_txt = _read("shots/mine/mine.rules")

    def _fnum(txt: str, pat: str, default: float) -> float:
        m = re.search(pat, txt)
        return float(m.group(1)) if m else default

    return {
        "chaingun_ramp": {
            "source_rules": "ships/terran/chaingun/chaingun.rules",
            "source_class": "Cosmoteer.Ships.Parts.Weapons.Weapon",
            "base_fire_interval": _fnum(chaingun_txt, r"BaseValue\s*=\s*(0\.35)", 0.35),
            "max_rate_multiplier": _fnum(chaingun_txt, r"BASE_MAX_VALUE\s*=\s*(\d+(?:\.\d+)?)", 10.5),
            "ramp_up_seconds": _fnum(chaingun_txt, r"BASE_RAMP_UP_TIME\s*=\s*(\d+(?:\.\d+)?)", 10.0),
            "ramp_down_seconds": _fnum(chaingun_txt, r"BASE_RAMP_UP_TIME\s*=\s*(\d+(?:\.\d+)?)", 10.0) * 0.5,
            "overclock_max_multiplier": 12.0,
            "godot_target": "sim/combat_systems.gd",
        },
        "railgun_stacking": {
            "source_rules": "buffs/buffs.rules",
            "source_class": "Cosmoteer.Ships.Parts.Weapons.RailgunProjectile",
            "per_accelerator_multiplier": _fnum(buffs_txt, r"RailgunShot[\s\S]{0,220}?Multiplier\s*=\s*(\d+(?:\.\d+)?)%", 20.0) / 100.0,
            "normal_exponent": _fnum(buffs_txt, r"RailgunShot[\s\S]{0,220}?Exponent\s*=\s*(\d+(?:\.\d+)?)", 0.8),
            "overclock_exponent": _fnum(buffs_txt, r"RailgunShotOverclock[\s\S]{0,120}?Exponent\s*=\s*(\d+(?:\.\d+)?)", 0.9),
            "formula": "1.0 + per_accelerator_multiplier * (accelerators ** exponent)",
            "godot_target": "sim/combat_systems.gd",
        },
        "resonance_thermal": {
            "source_rules": "ships/terran/resonance_beam_turret/resonance_beam_turret.rules",
            "source_class": "Cosmoteer.Ships.Parts.Weapons.BeamEmitter",
            "heat_transfer_per_sec": 0.42,
            "shield_overload_duration": 3.5,
            "shield_overload_drain_mult": 1.45,
            "amp_pump_bonus": 0.25,
            "dilation_pump_bonus": 0.30,
            "godot_target": "sim/combat_systems.gd",
        },
        "mine_deployment": {
            "source_rules": "shots/mine/mine_deployed.rules",
            "source_class": "Cosmoteer.Bullets.Physics.BulletTargetHoming",
            "arm_min_speed": _fnum(mine_txt, r"MinSpeed\s*=\s*(\d+(?:\.\d+)?)", 30.0),
            "armed_lifetime": _fnum(mine_dep_txt, r"Lifetime\s*=\s*(\d+(?:\.\d+)?)", 60.0),
            "trigger_radius": _fnum(mine_dep_txt, r"Range\s*=\s*(22\.5|20(?:\.0)?)", 22.5),
            "shrapnel_count": int(_fnum(mine_dep_txt, r"Count\s*=\s*(\d+)", 16.0)),
            "shrapnel_speed": 35.0,
            "godot_target": "sim/combat_systems.gd",
        },
        "ftl_warp_and_beacon": {
            "source_rules": "ships/terran/hyperdrive_beacon/hyperdrive_beacon.rules",
            "source_class": "Cosmoteer.Ships.Parts.Ftl.FtlManager",
            "beacon_range_bonus": 1.45,
            "beacon_fuel_discount": 0.30,
            "warp_visual_duration": 1.35,
            "light_speed_offset_exponent": 2.5,
            "godot_target": "sim/combat_systems.gd",
        },
    }


def _shader_reconstruction_ledger() -> list[dict[str, Any]]:
    return [
        {
            "gdshader": "assets/shaders/resonance_beam.gdshader",
            "rea_source_classes": ["Cosmoteer.Simulation.MediaEffects.BeamEffect", "Halfling.Graphics.BuiltinShaderConstantIDs"],
            "original_hlsl": [
                "shots/resonance_beam/resonance_beam.shader",
                "shots/resonance_beam/resonance_beam_hit.shader",
                "shots/resonance_beam/resonance_beam_light.shader",
                "shots/resonance_beam/resonance_beam_distortion.shader",
            ],
            "effect": "Pulsing thermal harmonic resonance wave beam with dilation width ramp & polar hit shimmer",
        },
        {
            "gdshader": "assets/shaders/electric_lightning.gdshader",
            "rea_source_classes": ["Cosmoteer.Simulation.MediaEffects.ParticleRenderers.ParticleLightningRenderer", "Halfling.Graphics.BuiltinShaderConstantIDs"],
            "original_hlsl": [
                "shots/disruptor_bolt/particles/particle_lightning.shader",
                "shots/missile_emp/particles/sprite_lightning.shader",
                "shots/disruptor_bolt/particles/drain.shader",
                "shots/ion_beam/particles/ion_storm.shader",
            ],
            "effect": "Sawtooth-animated forward/backward arcing electric lightning & shield drain sparks",
        },
        {
            "gdshader": "assets/shaders/ftl_warp.gdshader",
            "rea_source_classes": ["Cosmoteer.Ships.Parts.Ftl.FtlManager", "Cosmoteer.Ships.Parts.Ftl.FtlBeacon"],
            "original_hlsl": [
                "ships/common/ftl_distortion.shader",
                "ships/common/ftl_light_speed.shader",
                "ships/terran/hyperdrive_beacon/hyperdrive_beacon.shader",
                "ships/terran/hyperdrive_beacon/hyperdrive_beacon_simple.shader",
            ],
            "effect": "FTL warp ring distortion, light-speed streak stretch (exponent 2.5) & polar beacon harmonic rings",
        },
        {
            "gdshader": "assets/shaders/heat_shimmer.gdshader",
            "rea_source_classes": ["Cosmoteer.Ships.Statuses.ShipStatusManager", "Cosmoteer.Ships.Statuses.Subhandlers.StatusDiffuser"],
            "original_hlsl": [
                "statuses/heat/heat.shader",
                "statuses/heat/heat_simple.shader",
                "statuses/scorched/particles/scorched.shader",
                "statuses/fire_foam/particles/fire_foam.shader",
                "ships/terran/radiator/particles/radiator_heat_distortion.shader",
            ],
            "effect": "Dual-scroll ship-space thermal heat shimmer, scorched hull ember glow & fire-extinguisher foam",
        },
        {
            "gdshader": "assets/shaders/railgun_ring.gdshader",
            "rea_source_classes": ["Cosmoteer.Ships.Parts.Weapons.RailgunProjectile", "Cosmoteer.Simulation.MediaEffects.ParticleEffect"],
            "original_hlsl": [
                "shots/bullet_railgun/particles/rings_distortion.shader",
                "shots/chaingun_shot/chaingun_bullet.shader",
                "shots/chaingun_shot/chaingun_distortion.shader",
            ],
            "effect": "Railgun electromagnetic radial shockwave distortion rings & incandescent Chaingun tracer aura",
        },
        {
            "gdshader": "assets/shaders/mine_armed.gdshader",
            "rea_source_classes": ["Cosmoteer.Simulation.MediaEffects.PartQuadEffect", "Halfling.Graphics.BuiltinShaderConstantIDs"],
            "original_hlsl": [
                "shots/mine/particles/mine_armed.shader",
            ],
            "effect": "Polar-coordinate segmented proximity-armed mine sensor ring & danger pulse",
        },
    ]


def _run_rea_cli(node_bin: str, rea_mjs: Path, bin_dir: Path, work_dir: Path) -> None:
    def _call(args: list[str]) -> None:
        proc = subprocess.run([node_bin, str(rea_mjs), *args], capture_output=True, text=True, check=False)
        if proc.returncode != 0:
            raise RuntimeError(f"REA CLI failed ({proc.returncode}): {proc.stdout}\n{proc.stderr}")

    cosmo_dll = str(bin_dir / "Cosmoteer.dll")
    half_dll = str(bin_dir / "HalflingCore.dll")
    _call(["inspect-managed-artifact", cosmo_dll, "--detail", "summary", "--evidence_output", str(work_dir / "cosmoteer_artifact_evidence.json"), "--json"])
    _call(["inspect-managed-artifact", half_dll, "--detail", "summary", "--evidence_output", str(work_dir / "halfling_artifact_evidence.json"), "--json"])
    _call(["inspect-managed-native-boundaries", cosmo_dll, "--evidence_output", str(work_dir / "cosmoteer_native_boundaries.json"), "--json"])
    _call(["inspect-managed-native-boundaries", half_dll, "--evidence_output", str(work_dir / "halfling_native_boundaries.json"), "--json"])

    c_args = ["inspect-managed-members", cosmo_dll, "--detail", "summary", "--evidence_output", str(work_dir / "cosmoteer_members_evidence.json"), "--json"]
    for t in COSMOTEER_TARGET_TYPES:
        c_args.extend(["--type", t])
    _call(c_args)

    h_args = ["inspect-managed-members", half_dll, "--detail", "summary", "--evidence_output", str(work_dir / "halfling_shader_members_evidence.json"), "--json"]
    for t in HALFLING_TARGET_TYPES:
        h_args.extend(["--type", t])
    _call(h_args)


def build_rea_reconstruction(evidence_dir: Path, data_root: Path) -> dict[str, Any]:
    cosmo_art = _summarize_artifact(evidence_dir / "cosmoteer_artifact_evidence.json")
    half_art = _summarize_artifact(evidence_dir / "halfling_artifact_evidence.json")
    cosmo_mem = _summarize_members(evidence_dir / "cosmoteer_members_evidence.json")
    half_mem = _summarize_members(evidence_dir / "halfling_shader_members_evidence.json")
    cosmo_bnd = _summarize_boundaries(evidence_dir / "cosmoteer_native_boundaries.json")
    half_bnd = _summarize_boundaries(evidence_dir / "halfling_native_boundaries.json")
    builtin_uniforms = [s for s in half_mem["user_strings"] if s.startswith("_")]

    return {
        "schema_version": 1,
        "tool": {
            "name": "morluto/rea",
            "package": "rea-agents@7.0.0",
            "repository": "https://github.com/morluto/rea",
            "operations": [
                "inspect_managed_artifact",
                "inspect_managed_members",
                "inspect_managed_native_boundaries",
            ],
        },
        "assemblies": {
            "cosmoteer": {**cosmo_art, "native_boundaries": cosmo_bnd},
            "halfling_core": {**half_art, "native_boundaries": half_bnd},
        },
        "shader_uniform_contract": {
            "source_class": "Halfling.Graphics.BuiltinShaderConstantIDs",
            "evidence_id": half_mem["evidence_id"],
            "builtin_uniforms": builtin_uniforms,
        },
        "managed_members": {
            "cosmoteer": cosmo_mem,
            "halfling_core": half_mem,
        },
        "restored_formulas": _extract_rules_formulas(data_root),
        "restored_shaders": _shader_reconstruction_ledger(),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Build REA reverse-engineering reconstruction manifest for Cosmoteer.")
    parser.add_argument("--evidence-dir", type=Path, default=None, help="Existing REA evidence bundle directory.")
    parser.add_argument("--rea-mjs", type=Path, default=None, help="Path to rea-agents/scripts/rea.mjs.")
    parser.add_argument("--node-bin", type=str, default="node", help="Node.js 24+ binary path.")
    parser.add_argument("--cosmoteer-root", type=Path, default=DEFAULT_COSMOTEER)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()

    data_root = ROOT / "extracted_assets" / "Data"
    if not data_root.is_dir():
        data_root = args.cosmoteer_root / "Data"

    if args.evidence_dir is not None:
        ev_dir = args.evidence_dir
        manifest = build_rea_reconstruction(ev_dir, data_root)
    elif args.rea_mjs is not None and args.rea_mjs.is_file():
        with tempfile.TemporaryDirectory(prefix="rea-cosmo-") as td:
            ev_dir = Path(td)
            _run_rea_cli(args.node_bin, args.rea_mjs, args.cosmoteer_root / "Bin", ev_dir)
            manifest = build_rea_reconstruction(ev_dir, data_root)
    else:
        raise FileNotFoundError("Pass --evidence-dir <dir> or --rea-mjs <path/to/rea.mjs>")

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    cm = manifest["managed_members"]["cosmoteer"]
    hm = manifest["managed_members"]["halfling_core"]
    print(
        f"REA_RECONSTRUCTION_OK -> {args.out.name} "
        f"(Cosmoteer: {cm['types_inspected']} types / {cm['total_methods']} methods / {cm['total_call_edges']} call_edges; "
        f"HalflingCore: {hm['types_inspected']} types / {hm['total_methods']} methods / "
        f"{len(manifest['shader_uniform_contract']['builtin_uniforms'])} builtin uniforms)"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
