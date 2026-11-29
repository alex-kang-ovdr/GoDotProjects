#!/usr/bin/env python3
"""Zero-omission asset & resource extractor for C:\\Temp\\Cosmoteer\\.

Mirrors 100% of Data/, Standard Mods/, and datahash into extracted_assets/ with
SHA-256 verification, builds a composited 96-part Terran sprite atlas
(extracted_assets/web_atlas.png + web_atlas.json), and writes a compact
Git-tracked metadata index to data/asset_index.json.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import io
import json
import os
import shutil
import struct
import sys
import wave
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

try:
    from PIL import Image, ImageChops, ImageOps
except ImportError:
    Image = None
    ImageChops = None
    ImageOps = None

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SOURCE = Path(r"C:\Temp\Cosmoteer")
DEFAULT_OUT = ROOT / "extracted_assets"
DEFAULT_BUNDLED = ROOT / "assets" / "bundled"
DEFAULT_INDEX = ROOT / "data" / "asset_index.json"
CATALOG_PATH = ROOT / "data" / "catalog.json"

RESOURCE_SUBDIRS = ("Data", "Standard Mods")
ROOT_FILES = ("datahash",)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def collect_source_files(source_root: Path, include_bin: bool = False) -> list[Path]:
    files: list[Path] = []
    for name in ROOT_FILES:
        p = source_root / name
        if p.is_file():
            files.append(p)
    subdirs = list(RESOURCE_SUBDIRS) + (["Bin"] if include_bin else [])
    for sub in subdirs:
        base = source_root / sub
        if not base.exists():
            continue
        for dirpath, dirnames, filenames in os.walk(base):
            dirnames.sort()
            for fn in sorted(filenames):
                files.append(Path(dirpath) / fn)
    return files


def pick_best_png(folder: Path, patterns: list[str]) -> str | None:
    if not folder.is_dir():
        return None
    pngs = sorted([f.name for f in folder.iterdir() if f.is_file() and f.suffix.lower() == ".png"])
    lower_map = {name.lower(): name for name in pngs}
    for pat in patterns:
        if pat.lower() in lower_map:
            return lower_map[pat.lower()]
    for pat in patterns:
        prefix = pat.lower().replace(".png", "")
        for name in pngs:
            ln = name.lower()
            if ln.startswith(prefix) and "_33" not in ln and "_66" not in ln and "normal" not in ln and "emissive" not in ln:
                return name
    return None


def find_wav(data_root: Path, candidates: list[str], fallback_glob: str) -> str | None:
    for rel in candidates:
        if (data_root / rel).is_file():
            return rel.replace("\\", "/")
    hits = sorted(data_root.glob(fallback_glob))
    if hits:
        return hits[0].relative_to(data_root).as_posix()
    return None


def build_part_sprite_map(data_root: Path) -> dict[str, dict[str, Any]]:
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    terran_root = data_root / "ships" / "terran"
    part_map: dict[str, dict[str, Any]] = {}
    for entry in catalog["parts"]:
        pid: str = entry["id"]
        short = pid.removeprefix("cosmoteer.")
        pdir = terran_root / short
        # Some catalog parts use a directory matching their source rule file parent
        if not pdir.is_dir():
            src_rule = entry.get("source_file", "")
            if src_rule:
                cand = data_root / Path(src_rule).parent
                if cand.is_dir():
                    pdir = cand
        rel_dir = pdir.relative_to(data_root).as_posix() if pdir.is_dir() else ""
        icon = pick_best_png(pdir, ["icon.png"])
        floor = pick_best_png(pdir, ["floor_straight.png", "floor.png", "floor_on1.png", "floor_on.png", "armor.png", "structure.png"])
        roof = pick_best_png(pdir, ["roof.png", "roof_lights.png", "armor.png", "structure.png"])
        walls = pick_best_png(pdir, ["walls.png"])
        ext_walls = pick_best_png(pdir, ["external_walls.png"])
        doodad = pick_best_png(pdir, ["reactor.png", "doodads_on1.png", "doodads_on_a1.png", "doodads_on.png", "conveyor1.png", "doodad_external.png"])
        glow = pick_best_png(pdir, ["reactor_core_on.png", "lights1.png", "lights.png", "OClights.png"])
        roof_glow = pick_best_png(pdir, ["roof_glows.png", "roof_glows1.png", "doodad_external.png"])
        turret = pick_best_png(pdir, ["turret_on.png", "turret_on1.png", "turret.png", "barrel1.png", "barrel.png", "weapon1.png", "weapon_on.png", "weapon.png", "emitter.png", "nozzle.png"])
        blueprint = pick_best_png(pdir, ["blueprints_straight.png", "blueprints.png", "blueprints_he.png", "blueprint.png"])
        # Fallback to first non-normal PNG if still none
        if not any([floor, roof, blueprint]) and pdir.is_dir():
            any_png = [
                f.name for f in sorted(pdir.iterdir())
                if f.is_file() and f.suffix.lower() == ".png"
                and "normal" not in f.name.lower() and "_33" not in f.name.lower() and "_66" not in f.name.lower()
            ]
            if any_png:
                blueprint = any_png[0]
        rec: dict[str, Any] = {"size": entry["size"]}
        if rel_dir:
            if icon:
                rec["icon"] = f"{rel_dir}/{icon}"
            elif short == "missile_launcher" and (pdir / "he" / "icon_he.png").is_file():
                rec["icon"] = f"{rel_dir}/he/icon_he.png"
            if floor:
                rec["floor"] = f"{rel_dir}/{floor}"
            elif short == "conveyor" and (terran_root / "corridor" / "floor.png").is_file():
                rec["floor"] = "ships/terran/corridor/floor.png"
            if roof:
                rec["roof"] = f"{rel_dir}/{roof}"
            elif short == "conveyor" and (terran_root / "corridor" / "roof.png").is_file():
                rec["roof"] = "ships/terran/corridor/roof.png"
            if walls:
                rec["walls"] = f"{rel_dir}/{walls}"
            if ext_walls:
                rec["ext_walls"] = f"{rel_dir}/{ext_walls}"
            if doodad:
                rec["doodad"] = f"{rel_dir}/{doodad}"
            if glow:
                rec["glow"] = f"{rel_dir}/{glow}"
            if roof_glow:
                rec["roof_glow"] = f"{rel_dir}/{roof_glow}"
            if turret:
                rec["turret"] = f"{rel_dir}/{turret}"
            if blueprint:
                rec["blueprint"] = f"{rel_dir}/{blueprint}"
        part_map[pid] = rec
    return part_map


def build_audio_map(data_root: Path) -> dict[str, str]:
    specs = {
        "shot_laser": (
            ["ships/terran/laser_blaster_small/sounds/small_laser_shot_01.wav"],
            "ships/terran/laser_blaster_small/**/*.wav",
        ),
        "shot_heavy_laser": (
            ["ships/terran/laser_blaster_large/sounds/heavy_laser_shot_01.wav",
             "ships/terran/laser_blaster_large/sounds/heavy_laser_overclocked_shot_01.wav"],
            "ships/terran/laser_blaster_large/**/*.wav",
        ),
        "shot_cannon": (
            ["ships/terran/cannon_med/sounds/cannon_med_shot.wav"],
            "ships/terran/cannon_med/**/*.wav",
        ),
        "shot_cannon_large": (
            ["ships/terran/cannon_large/sounds/cannon_large_shot.wav",
             "ships/terran/cannon_large/sounds/cannon_large_shot_01.wav"],
            "ships/terran/cannon_large/**/*.wav",
        ),
        "shot_cannon_deck": (
            ["ships/terran/cannon_deck/sounds/cannon_deck_shot.wav",
             "ships/terran/cannon_deck/sounds/deck_cannon_shot_01.wav"],
            "ships/terran/cannon_deck/**/*.wav",
        ),
        "shot_missile": (
            ["ships/terran/missile_launcher/he/sounds/launcher_launch_he_01.wav",
             "ships/terran/missile_launcher/nuke/sounds/launcher_launch_nuke.wav"],
            "ships/terran/missile_launcher/**/*.wav",
        ),
        "shot_disruptor": (
            ["ships/terran/disruptor/sounds/disruptor_shot_01.wav",
             "ships/terran/disruptor/sounds/disruptor_overclocked_shot_01.wav"],
            "ships/terran/disruptor/**/*.wav",
        ),
        "shot_ion": (
            ["shots/ion_beam/sounds/ion_beam_loop.wav",
             "ships/terran/ion_beam_emitter/sounds/ion_beam_idle.wav"],
            "shots/ion_beam/**/*.wav",
        ),
        "shot_railgun": (
            ["ships/terran/railgun_loader/sounds/railgun_shot_01.wav",
             "ships/terran/railgun_launcher/sounds/rail.wav"],
            "ships/terran/railgun*/**/*.wav",
        ),
        "shot_flak": (
            ["ships/terran/flak_cannon_large/sounds/flak_cannon_shot_01.wav"],
            "ships/terran/flak_cannon_large/**/*.wav",
        ),
        "shot_chaingun": (
            ["ships/terran/chaingun/sounds/chain_gun_loop_start.wav",
             "ships/terran/chaingun/sounds/chain_gun_loop.wav"],
            "ships/terran/chaingun/**/*.wav",
        ),
        "shield_hit": (
            ["ships/terran/shield_gen_small/sounds/small_shield_hit_01.wav",
             "ships/terran/shield_gen_large/sounds/large_shield_hit_01.wav"],
            "ships/terran/shield_gen*/**/*.wav",
        ),
        "shield_down": (
            ["ships/terran/shield_gen_small/sounds/small_shield_power_down.wav",
             "ships/terran/shield_gen_large/sounds/large_shield_alarm.wav"],
            "ships/terran/shield_gen*/*power*.wav",
        ),
        "intercept": (
            ["ships/terran/point_defense/sounds/point_defense_shot_01.wav"],
            "ships/terran/point_defense/**/*.wav",
        ),
        "fire_ignite": (
            ["statuses/fire/fire.wav"],
            "statuses/fire/**/*.wav",
        ),
        "destroyed": (
            ["common_effects/sounds/explosion_01.wav",
             "ships/terran/ion_beam_prism/sounds/explosion_part_energy/explosion_part_energy_01.wav"],
            "common_effects/sounds/*.wav",
        ),
        "reactor_meltdown": (
            ["ships/terran/reactor_small/sounds/destroyed/reactor_destroyed_01.wav",
             "ships/terran/reactor_med/sounds/destroyed/reactor_destroyed_01.wav"],
            "ships/terran/reactor_*/**/reactor_destroyed*.wav",
        ),
        "thruster_small": (
            ["ships/terran/thruster_small/sounds/small_thruster_loop.wav",
             "ships/terran/thruster_small/sounds/small_thruster_start_01.wav"],
            "ships/terran/thruster_small/**/*.wav",
        ),
        "thruster_med": (
            ["ships/terran/thruster_med/sounds/standard_thruster_loop_01.wav",
             "ships/terran/thruster_med/sounds/standard_thruster_start_01.wav"],
            "ships/terran/thruster_med/**/*.wav",
        ),
        "thruster_large": (
            ["ships/terran/thruster_large/sounds/large_thruster_loop_01.wav",
             "ships/terran/thruster_large/sounds/large_thruster_start_01.wav"],
            "ships/terran/thruster_large/**/*.wav",
        ),
        "thruster_huge": (
            ["ships/terran/thruster_huge/sounds/huge_thruster_loop_01.wav",
             "ships/terran/thruster_huge/sounds/huge_thruster_start_01.wav"],
            "ships/terran/thruster_huge/**/*.wav",
        ),
        "thruster_boost": (
            ["ships/terran/thruster_boost/sounds/boost_thruster_loop.wav",
             "ships/terran/thruster_boost/sounds/boost_thruster_start.wav"],
            "ships/terran/thruster_boost/**/*.wav",
        ),
        "engine_room": (
            ["ships/terran/engine_room/sounds/engine_room_idle.wav",
             "common_effects/sounds/thruster_operating.wav"],
            "ships/terran/engine_room/**/*.wav",
        ),
    }
    audio: dict[str, str] = {}
    for key, (cands, pattern) in specs.items():
        found = find_wav(data_root, cands, pattern)
        if found:
            audio[key] = found
    return audio


def _collect_extra_sprites(data_root: Path) -> list[tuple[str, Any]]:
    """Load authentic Cosmoteer environment, asteroid, crew, cropped projectile, and animated VFX sprites."""
    # Tuple format: (key, rel_path, target_size, optional_grid=(cols, rows, frame_idx))
    specs: list[tuple[str, str, tuple[int, int], tuple[int, int, int] | None]] = [
        ("cloud_1", "backgrounds/cloud1.png", (256, 256), None),
        ("cloud_2", "backgrounds/cloud2.png", (256, 256), None),
        ("cloud_3", "backgrounds/cloud3.png", (256, 256), None),
        ("cloud_4", "backgrounds/cloud4.png", (256, 256), None),
        ("star", "backgrounds/star.png", (32, 32), None),
        ("ast_iron", "doodads/asteroids/iron/asteroid_iron_m.png", (96, 96), None),
        ("ast_copper", "doodads/asteroids/copper/asteroid_copper_m.png", (96, 96), None),
        ("ast_carbon", "doodads/asteroids/carbon/asteroid_carbon_m.png", (96, 96), None),
        ("ast_gold", "doodads/asteroids/gold/asteroid_gold_m.png", (96, 96), None),
        ("ast_tristeel", "doodads/asteroids/tritanium/asteroid_tritanium_m.png", (96, 96), None),
        ("ast_uranium", "doodads/asteroids/uranium/asteroid_uranium_m.png", (96, 96), None),
        ("ast_diamond", "doodads/asteroids/sulfur/asteroid_sulfur_m.png", (96, 96), None),
        ("ast_hyperium", "doodads/asteroids/hyperium/asteroid_hyperium_m.png", (96, 96), None),
        ("ast_plain", "doodads/asteroids/plain/asteroid_m.png", (96, 96), None),
        ("crew_walk", "crew/walk_a1.png", (48, 48), None),
        ("crew_walk_0", "crew/walk_a1.png", (48, 48), None),
        ("crew_walk_1", "crew/walk_a3.png", (48, 48), None),
        ("crew_walk_2", "crew/walk_a5.png", (48, 48), None),
        ("crew_carry", "crew/carry_a1.png", (48, 48), None),
        ("crew_carry_0", "crew/carry_a1.png", (48, 48), None),
        ("crew_carry_1", "crew/carry_a3.png", (48, 48), None),
        ("crew_carry_2", "crew/carry_a5.png", (48, 48), None),
        ("crew_idle", "crew/idle_a1.png", (48, 48), None),
        ("crew_operate", "crew/operate_a1.png", (48, 48), None),
        ("crew_operate_0", "crew/operate_a1.png", (48, 48), None),
        ("crew_operate_1", "crew/operate_a2.png", (48, 48), None),
        ("battery", "resources/battery/battery_large.png", (36, 36), None),
        # All 10 authentic Cosmoteer planets for parallax sector environments
        ("planet_alien", "doodads/planets/planet_alien.png", (128, 128), None),
        ("planet_gas", "doodads/planets/planet_gas.png", (128, 128), None),
        ("planet_gas_ringed", "doodads/planets/planet_gas_ringed.png", (128, 128), None),
        ("planet_lava", "doodads/planets/planet_lava.png", (128, 128), None),
        ("planet_mini_sun", "doodads/planets/planet_mini_sun.png", (128, 128), None),
        ("planet_rocky", "doodads/planets/planet_rocky.png", (128, 128), None),
        ("planet_sand", "doodads/planets/planet_sand.png", (128, 128), None),
        ("planet_sun", "doodads/planets/planet_sun.png", (128, 128), None),
        ("planet_terra", "doodads/planets/planet_terra.png", (128, 128), None),
        ("planet_water", "doodads/planets/planet_water.png", (128, 128), None),
        # Authentic Cosmoteer resource icons (for encyclopedia, mining & economy UI)
        ("res_steel", "resources/steel/icon.png", (36, 36), None),
        ("res_coil", "resources/coil/coil1.png", (36, 36), None),
        ("res_coil2", "resources/coil2/coil2_1.png", (36, 36), None),
        ("res_tristeel", "resources/tristeel/tristeel1.png", (36, 36), None),
        ("res_diamond", "resources/diamond/diamond.png", (36, 36), None),
        ("res_processor", "resources/processor/icon.png", (36, 36), None),
        ("res_enriched_uranium", "resources/enriched_uranium/enriched_uranium.png", (36, 36), None),
        ("res_iron", "resources/iron/icon.png", (36, 36), None),
        ("res_copper", "resources/copper/copper.png", (36, 36), None),
        ("res_carbon", "resources/carbon/carbon.png", (36, 36), None),
        ("res_gold", "resources/gold/gold.png", (36, 36), None),
        ("res_sulfur", "resources/sulfur/icon.png", (36, 36), None),
        ("res_tritanium", "resources/tritanium/icon.png", (36, 36), None),
        ("res_uranium", "resources/uranium/icon.png", (36, 36), None),
        ("res_hyperium", "resources/hyperium/hyperium1-1.png", (36, 36), None),
        ("res_battery", "resources/battery/icon.png", (36, 36), None),
        ("res_bullet", "resources/bullet/bullet1.png", (36, 36), None),
        ("res_mine_part", "resources/mine_part/icon.png", (36, 36), None),
        ("res_missile_part_he", "resources/missile_part_he/icon.png", (36, 36), None),
        ("res_missile_part_emp", "resources/missile_part_emp/icon.png", (36, 36), None),
        ("res_missile_part_nuke", "resources/missile_part_nuke/icon.png", (36, 36), None),
        ("res_missile_part_thermal", "resources/missile_part_thermal/icon.png", (36, 36), None),
        ("shot_disruptor", "shots/disruptor_bolt/particles/disruptor_bolt_hit_orb.png", (56, 56), None),
        ("ion_hit", "shots/ion_beam/particles/ion_beam_hit.png", (64, 64), (4, 6, 6)),
        # Properly cropped single-frame horizontal (+X) Cosmoteer projectile sprites
        ("shot_laser_small", "shots/laser_bolt_small/laser_bolt_small.png", (64, 64), (2, 4, 0)),
        ("shot_laser_small_1", "shots/laser_bolt_small/laser_bolt_small.png", (64, 64), (2, 4, 3)),
        ("shot_laser_large", "shots/laser_bolt_large/laser_bolt_large.png", (84, 56), (2, 4, 0)),
        ("shot_laser_large_1", "shots/laser_bolt_large/laser_bolt_large.png", (84, 56), (2, 4, 3)),
        ("shot_bullet_med", "shots/bullet_med/bullet_med.png", (48, 48), None),
        ("shot_bullet_large", "shots/bullet_large/bullet_large.png", (64, 64), (4, 4, 0)),
        ("shot_bullet_large_1", "shots/bullet_large/bullet_large.png", (64, 64), (4, 4, 5)),
        ("shot_railgun", "shots/bullet_railgun/bullet_railgun.png", (72, 72), (4, 4, 0)),
        ("shot_railgun_1", "shots/bullet_railgun/bullet_railgun.png", (72, 72), (4, 4, 6)),
        ("shot_chaingun", "shots/chaingun_shot/chaingun_trail.png", (64, 32), None),
        ("shot_missile_he", "shots/missile_he/missile_he.png", (64, 32), None),
        ("shot_missile_emp", "shots/missile_emp/missile_emp.png", (72, 38), None),
        ("shot_missile_nuke", "shots/missile_nuke/missile_nuke.png", (78, 40), None),
        ("shot_missile_thermal", "shots/missile_thermal/missile_thermal.png", (64, 32), None),
        ("shot_mine", "shots/mine/mine_armed.png", (48, 48), None),
        ("shot_pd", "shots/pd_shot/pd_shot.png", (64, 16), None),
        # Properly cropped animated explosion sequences (4x8 = 32-frame sheets)
        ("exp_small", "common_effects/particles/explosions/small_part_explode.png", (96, 96), (4, 8, 8)),
        ("exp_med", "common_effects/particles/explosions/med_part_explode.png", (112, 112), (4, 8, 9)),
        ("exp_med_0", "common_effects/particles/explosions/med_part_explode.png", (96, 96), (4, 8, 3)),
        ("exp_med_1", "common_effects/particles/explosions/med_part_explode.png", (96, 96), (4, 8, 9)),
        ("exp_med_2", "common_effects/particles/explosions/med_part_explode.png", (96, 96), (4, 8, 16)),
        ("exp_med_3", "common_effects/particles/explosions/med_part_explode.png", (96, 96), (4, 8, 23)),
        ("exp_big", "common_effects/particles/explosions/big_part_explode.png", (128, 128), (4, 8, 9)),
        ("exp_big_0", "common_effects/particles/explosions/big_part_explode.png", (128, 128), (4, 8, 3)),
        ("exp_big_1", "common_effects/particles/explosions/big_part_explode.png", (128, 128), (4, 8, 9)),
        ("exp_big_2", "common_effects/particles/explosions/big_part_explode.png", (128, 128), (4, 8, 16)),
        ("exp_big_3", "common_effects/particles/explosions/big_part_explode.png", (128, 128), (4, 8, 23)),
        ("exp_spark", "common_effects/particles/explode_spark.png", (56, 56), (4, 4, 0)),
        ("spark", "common_effects/particles/spark.png", (56, 56), None),
        ("shockwave", "common_effects/particles/shockwave.png", (96, 96), None),
        ("reactor_shockwave", "common_effects/particles/reactor_shockwave.png", (128, 128), None),
        ("fire_0", "statuses/fire/fire00.png", (64, 64), None),
        ("fire_1", "statuses/fire/fire04.png", (64, 64), None),
        ("fire_2", "statuses/fire/fire08.png", (64, 64), None),
        ("fire_3", "statuses/fire/fire12.png", (64, 64), None),
        ("debris", "common_effects/particles/debris.png", (48, 48), (2, 2, 0)),
        ("debris_0", "common_effects/particles/debris.png", (48, 48), (2, 2, 0)),
        ("debris_1", "common_effects/particles/debris.png", (48, 48), (2, 2, 1)),
        ("debris_2", "common_effects/particles/debris.png", (48, 48), (2, 2, 2)),
        ("debris_3", "common_effects/particles/debris.png", (48, 48), (2, 2, 3)),
        ("smoke", "common_effects/particles/smoke.png", (64, 64), (2, 4, 2)),
        ("flame", "common_effects/particles/flame.png", (64, 64), None),
        ("thruster_plume", "common_effects/particles/thruster.png", (64, 64), None),
        ("damage_cracks", "common_effects/particles/noise_cracks.png", (96, 96), None),
        ("shield_energy", "ships/terran/shield_gen_small/shield_energy.png", (96, 96), None),
        # Authentic Cosmoteer missile launcher warhead configurations + interior doors & walls
        ("missile_icon_he", "ships/terran/missile_launcher/he/icon_he.png", (88, 176), None),
        ("missile_icon_emp", "ships/terran/missile_launcher/emp/icon_emp.png", (88, 220), None),
        ("missile_icon_nuke", "ships/terran/missile_launcher/nuke/icon_nuke.png", (88, 220), None),
        ("missile_icon_mine", "ships/terran/missile_launcher/mine/icon_mine.png", (88, 220), None),
        ("missile_icon_thermal", "ships/terran/missile_launcher/thermal/icon_thermal.png", (88, 198), None),
        ("door_closed", "ships/terran/door/door1.png", (64, 64), None),
        ("door_open", "ships/terran/door/door12.png", (64, 64), None),
        ("wall_int", "ships/terran/walls/wall00.png", (64, 64), None),
        ("wall_ext", "ships/terran/walls/external00.png", (64, 64), None),
        # Authentic Cosmoteer weapon muzzle shoot flashes, beam textures, casings, shock rings & hit bursts
        ("muzzle_laser_small", "ships/terran/laser_blaster_small/particles/laser_blaster_small_shoot.png", (72, 72), (4, 4, 0)),
        ("muzzle_laser_large", "ships/terran/laser_blaster_large/particles/laser_blaster_large_shoot.png", (84, 84), (4, 4, 0)),
        ("muzzle_cannon", "ships/terran/cannon_large/particles/cannon_shoot_large.png", (96, 56), (4, 8, 6)),
        ("muzzle_chaingun", "ships/terran/chaingun/particles/chaingun_shoot.png", (76, 76), (4, 8, 24)),
        ("muzzle_pd", "ships/terran/point_defense/particles/point_defense_shoot.png", (84, 44), (2, 16, 4)),
        ("muzzle_missile", "ships/terran/missile_launcher/particles/missile_launcher_shoot.png", (84, 84), (4, 4, 4)),
        ("muzzle_railgun", "ships/terran/railgun_launcher/particles/railgun_shoot.png", (96, 96), (4, 4, 3)),
        ("railgun_ring", "shots/bullet_railgun/particles/railgun_ring.png", (48, 84), (4, 8, 0)),
        ("chaingun_casing", "ships/terran/chaingun/particles/chaingun_casing.png", (32, 20), (2, 2, 0)),
        ("resonance_beam_tex", "shots/resonance_beam/resonance_beam.png", (128, 64), None),
        ("resonance_hit_aura", "shots/resonance_beam/resonance_beam_hit_aura.png", (88, 88), None),
        ("salvage_beam_tex", "crew/salvage_beam.png", (96, 64), None),
        ("ion_spikes", "shots/ion_beam/particles/ion_beam_spikes.png", (72, 72), (2, 2, 1)),
        ("disruptor_lightning", "shots/disruptor_bolt/particles/disruptor_bolt_lightning.png", (80, 56), (2, 2, 0)),
        ("hit_laser_small", "shots/laser_bolt_small/particles/laser_bolt_small_hit.png", (72, 72), (4, 4, 9)),
        ("hit_laser_large", "shots/laser_bolt_large/particles/laser_bolt_large_hit.png", (84, 84), (4, 4, 5)),
        ("hit_cannon_med", "shots/bullet_med/particles/bullet_hit_med.png", (80, 80), (4, 4, 6)),
        ("hit_cannon_large", "shots/bullet_large/particles/bullet_hit_large.png", (96, 96), (4, 8, 12)),
        ("hit_railgun", "shots/bullet_railgun/particles/bullet_hit_railgun.png", (96, 96), (4, 4, 7)),
        ("hit_chaingun", "shots/chaingun_shot/particles/chaingun_hit.png", (76, 76), (4, 8, 26)),
        ("hit_missile_he", "shots/missile_he/particles/missile_he_hit.png", (96, 96), (4, 8, 3)),
        ("hit_missile_nuke", "shots/missile_nuke/particles/missile_nuke_hit.png", (112, 112), (4, 8, 14)),
        ("blob_glow", "common_effects/particles/blob.png", (48, 48), None),
        # Authentic Cosmoteer thruster plume masks, noise, nozzle lights & plasma exhaust puffs
        ("thruster_plume_mask", "ships/terran/thruster_small/particles/thruster_plume.png", (160, 128), None),
        ("thruster_noise", "common_effects/particles/noise_gradient.png", (128, 128), None),
        ("thruster_nozzle_glow", "ships/terran/thruster_small/particles/thruster_plume_light.png", (96, 96), None),
        ("thruster_fire_puff", "common_effects/particles/flame.png", (64, 64), None),
        ("thruster_boost_puff", "ships/terran/thruster_boost/particles/fire_boost.png", (80, 80), (2, 4, 0)),
    ]
    additive_black_keys = {
        "muzzle_chaingun", "muzzle_pd", "resonance_beam_tex", "resonance_hit_aura",
        "salvage_beam_tex", "ion_spikes", "disruptor_lightning", "shot_chaingun",
        "hit_laser_small", "hit_laser_large", "hit_cannon_med", "hit_cannon_large",
        "hit_railgun", "hit_chaingun", "hit_missile_he", "hit_missile_nuke",
    }
    out: list[tuple[str, Any]] = []
    for key, rel, target_size, grid in specs:
        p = data_root / rel
        if not p.is_file():
            continue
        try:
            img = Image.open(p).convert("RGBA")
            if grid is not None:
                cols, rows, fidx = grid
                cw, ch = img.width // cols, img.height // rows
                r, c = divmod(fidx, cols)
                img = img.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch))
            img.thumbnail(target_size, Image.Resampling.LANCZOS)
            if key == "chaingun_casing":
                # Apply Cosmoteer chaingun_casing.rules brass ColorRamp tint
                px = img.load()
                for y in range(img.height):
                    for x in range(img.width):
                        cr, cg, cb, ca = px[x, y]
                        if ca > 0:
                            px[x, y] = (min(255, int(cr * 1.35)), min(255, int(cg * 1.02)), int(cb * 0.48), ca)
            elif key == "thruster_nozzle_glow":
                # thruster_plume_light.png stores radial falloff in R/B channels on black; convert to warm Cosmoteer nozzle light RGBA
                px = img.load()
                for y in range(img.height):
                    for x in range(img.width):
                        cr, cg, cb, _ = px[x, y]
                        val = max(cr, cb) / 255.0
                        na = min(255, int((val ** 1.15) * 240.0))
                        px[x, y] = (255, min(255, int(144 + 75 * val)), min(255, int(28 + 90 * (val ** 2))), na)
            elif key == "thruster_fire_puff":
                # Apply thruster_trail_def.rules orange flame ColorRamp [255, 127, 0] with clean alpha
                px = img.load()
                for y in range(img.height):
                    for x in range(img.width):
                        cr, cg, cb, ca = px[x, y]
                        val = (max(cr, cg, cb) / 255.0) * (ca / 255.0)
                        na = min(255, int(val * 235.0))
                        px[x, y] = (255, min(255, int(128 + 92 * val)), min(255, int(48 * (val ** 2))), na)
            elif key in additive_black_keys:
                # Convert opaque-black additive particle sheets to luminance alpha so zero black boxes appear
                px = img.load()
                c0 = px[0, 0]
                if c0[3] > 235 and (c0[0] + c0[1] + c0[2]) < 24:
                    for y in range(img.height):
                        for x in range(img.width):
                            cr, cg, cb, ca = px[x, y]
                            lum = max(cr, cg, cb)
                            na = min(ca, min(255, int(lum * 1.25)))
                            px[x, y] = (cr, cg, cb, na)
            out.append((key, img))
        except Exception:
            continue

    # Bake pre-shaded Cosmoteer thruster_plume.shader sprites (standard orange-red & plasma boost yellow-white)
    plume_src = data_root / "ships/terran/thruster_small/particles/thruster_plume.png"
    if plume_src.is_file():
        try:
            pm = Image.open(plume_src).convert("RGBA").resize((160, 112), Image.Resampling.LANCZOS)
            pm_px = pm.load()
            for out_key, hot_c, cold_c, ctr_c in [
                ("thruster_plume_std", (1.0, 0.569, 0.110), (0.969, 0.114, 0.0), (0.969, 1.0, 0.627)),
                ("thruster_plume_boost", (1.0, 0.569, 0.110), (1.0, 1.0, 0.031), (1.0, 1.0, 1.0)),
            ]:
                baked = Image.new("RGBA", pm.size, (0, 0, 0, 0))
                b_px = baked.load()
                pw_i, ph_i = pm.size
                for y in range(ph_i):
                    for x in range(pw_i):
                        tr_i, _, _, ta_i = pm_px[x, y]
                        if ta_i <= 2:
                            continue
                        tex_r = tr_i / 255.0
                        tex_a = ta_i / 255.0
                        u = x / max(1, pw_i - 1)
                        x_grad = max(0.0, min(1.0, u - 0.15))
                        t_mix = max(0.0, min(1.0, 1.0 - (0.35 * x_grad * tex_a)))
                        edge_k = (1.0 - tex_r) ** 14.0
                        core_k = tex_r ** max(0.35, 1.0 - x_grad * 0.35)
                        rgb = [0, 0, 0]
                        for ci in range(3):
                            c1 = hot_c[ci] * (1.0 - t_mix) + cold_c[ci] * t_mix
                            c1 = c1 * (1.0 - edge_k) + cold_c[ci] * edge_k
                            c2 = cold_c[ci] * (1.0 - core_k) + ctr_c[ci] * core_k
                            c2 = max(0.0, min(1.0, c2)) ** 1.85
                            rgb[ci] = min(255, int(max(0.0, min(1.0, c1 + c2 * 0.92)) * 255.0))
                        b_px[x, y] = (rgb[0], rgb[1], rgb[2], min(255, int(tex_a * 242.0)))
                out.append((out_key, baked))
        except Exception:
            pass
    return out


def _decode_cosmoteer_roof_mask(img: Any) -> Any:
    """Convert Cosmoteer roof.png green-channel hull paint mask into neutral painted warship steel."""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    src = rgba.load()
    out = Image.new("RGBA", (w, h))
    dst = out.load()
    for py in range(h):
        for px in range(w):
            r, g, b, a = src[px, py]
            if a > 0 and g > r + 15 and g > b + 15:
                base = r if r > b else b
                mask = (g - base) / 255.0
                nr = min(255, int(r + mask * 194.0))
                ng = min(255, int(base + mask * 204.0))
                nb = min(255, int(b + mask * 216.0))
                dst[px, py] = (nr, ng, nb, a)
            else:
                dst[px, py] = (r, g, b, a)
    return out


def _additive_composite(base: Any, glow: Any) -> Any:
    """Additive emissive blend matching Cosmoteer's GPU glow pass (preserves base alpha & avoids blackening)."""
    g = glow.convert("RGBA")
    if base.size != g.size:
        g = g.resize(base.size, Image.Resampling.LANCZOS)
    # Premultiply glow RGB by its own alpha so transparent areas add zero
    br, bg, bb, ba = base.split()
    gr, gg, gb, ga = g.split()
    gr = ImageChops.multiply(gr, ga)
    gg = ImageChops.multiply(gg, ga)
    gb = ImageChops.multiply(gb, ga)
    return Image.merge("RGBA", (
        ImageChops.add(br, gr),
        ImageChops.add(bg, gg),
        ImageChops.add(bb, gb),
        ba,
    ))


def _open_rgba(path: Path, decode_mask: bool = False) -> Any:
    if not path.is_file():
        return None
    img = Image.open(path).convert("RGBA")
    return _decode_cosmoteer_roof_mask(img) if decode_mask else img


def _paste_center(dst: Any, src: Any, cx: float, cy: float, additive: bool = False) -> Any:
    if src is None:
        return dst
    px = int(round(cx - src.width * 0.5))
    py = int(round(cy - src.height * 0.5))
    tmp = Image.new("RGBA", dst.size, (0, 0, 0, 0))
    tmp.paste(src.convert("RGBA"), (px, py))
    if additive:
        br, bg, bb, ba = dst.split()
        gr, gg, gb, ga = tmp.split()
        gr = ImageChops.multiply(gr, ga)
        gg = ImageChops.multiply(gg, ga)
        gb = ImageChops.multiply(gb, ga)
        return Image.merge("RGBA", (
            ImageChops.add(br, gr),
            ImageChops.add(bg, gg),
            ImageChops.add(bb, gb),
            ba,
        ))
    dst.alpha_composite(tmp)
    return dst


def _scale_64_to_cell(img: Any, cell_px: int) -> Any:
    if img is None:
        return None
    sw = max(1, int(round(img.width * cell_px / 64.0)))
    sh = max(1, int(round(img.height * cell_px / 64.0)))
    if (sw, sh) == img.size:
        return img
    return img.resize((sw, sh), Image.Resampling.LANCZOS)


def _build_turret_and_base_64(short: str, pdir: Path, w_cells: int, h_cells: int) -> tuple[Any, Any]:
    """Build pixel-accurate 64px/cell turret-free base (gw x gh) and centered 1:1 rotating turret assembly."""
    gw, gh = w_cells * 64, h_cells * 64
    base = Image.new("RGBA", (gw, gh), (0, 0, 0, 0))
    tur = None

    if short == "laser_blaster_small":
        _paste_center(base, _open_rgba(pdir / "turret_holder.png", True), 32, 32)
        for fn in ("floor.png", "walls.png", "doodads_on1.png", "batteries4.png"):
            _paste_center(base, _open_rgba(pdir / fn), 32, 128)
        base = _paste_center(base, _open_rgba(pdir / "lights.png"), 32, 128, additive=True)
        tur = Image.new("RGBA", (192, 192), (0, 0, 0, 0))
        _paste_center(tur, _open_rgba(pdir / "weapon1.png", True), 96, 64)
        _paste_center(tur, _open_rgba(pdir / "turret_doodads_on1.png", True), 96, 92)
    elif short == "laser_blaster_large":
        _paste_center(base, _open_rgba(pdir / "turret_holder.png", True), 64, 96)
        for fn in ("floor.png", "walls.png", "doodads_on1.png", "batteries10.png"):
            im = _open_rgba(pdir / fn)
            if im:
                _paste_center(base, im, 64, 224 if im.height == 192 else 200)
        base = _paste_center(base, _open_rgba(pdir / "lights.png"), 64, 224, additive=True)
        tur = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
        wl = _open_rgba(pdir / "weapon1.png", True)
        if wl is not None:
            wr = ImageOps.mirror(wl)
            _paste_center(tur, wl, 96, 96)
            _paste_center(tur, wr, 160, 96)
        _paste_center(tur, _open_rgba(pdir / "turret_doodads_on1.png", True), 128, 128)
    elif short == "disruptor":
        _paste_center(base, _open_rgba(pdir / "turret_holder.png", True), 32, 32)
        for fn in ("floor.png", "walls.png", "doodads_on1.png", "batteries6.png"):
            _paste_center(base, _open_rgba(pdir / fn), 32, 160)
        base = _paste_center(base, _open_rgba(pdir / "lights.png"), 32, 160, additive=True)
        tur = Image.new("RGBA", (192, 192), (0, 0, 0, 0))
        _paste_center(tur, _open_rgba(pdir / "weapon1.png", True), 96, 68)
        _paste_center(tur, _open_rgba(pdir / "turret.png", True), 96, 84)
    elif short == "ion_beam_prism":
        _paste_center(base, _open_rgba(pdir / "structure.png", True), 64, 64)
        tur = Image.new("RGBA", (192, 192), (0, 0, 0, 0))
        _paste_center(tur, _open_rgba(pdir / "prism.png", True), 96, 80)
        tur = _paste_center(tur, _open_rgba(pdir / "energy1.png"), 96, 80, additive=True)
    elif short == "resonance_beam_turret":
        for fn in ("floor.png", "walls.png", "doodads_on1.png"):
            _paste_center(base, _open_rgba(pdir / fn, True), 128, 128)
        base = _paste_center(base, _open_rgba(pdir / "lights.png"), 128, 128, additive=True)
        tur = Image.new("RGBA", (448, 448), (0, 0, 0, 0))
        _paste_center(tur, _open_rgba(pdir / "turret_firing1.png", True), 224, 160)
    elif short == "cannon_med":
        _paste_center(base, _open_rgba(pdir / "external_walls.png", True), 64, 32)
        for fn in ("floor.png", "walls.png"):
            _paste_center(base, _open_rgba(pdir / fn, True), 64, 64)
        base = _paste_center(base, _open_rgba(pdir / "lights.png"), 64, 64, additive=True)
        tur = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
        _paste_center(tur, _open_rgba(pdir / "barrel1.png", True), 128, 96)
        _paste_center(tur, _open_rgba(pdir / "turret_floor.png", True), 128, 128)
        _paste_center(tur, _open_rgba(pdir / "console_on1.png"), 128, 124)
    elif short == "cannon_large":
        _paste_center(base, _open_rgba(pdir / "external_walls.png", True), 96, 64)
        for fn in ("floor.png", "walls.png"):
            im = _open_rgba(pdir / fn, True)
            if im:
                _paste_center(base, im, 96, 64 if im.height == 256 else 96)
        base = _paste_center(base, _open_rgba(pdir / "lights.png"), 96, 64, additive=True)
        tur = Image.new("RGBA", (384, 384), (0, 0, 0, 0))
        _paste_center(tur, _open_rgba(pdir / "barrel1.png", True), 192, 144)
        _paste_center(tur, _open_rgba(pdir / "turret_floor.png", True), 192, 192)
        _paste_center(tur, _open_rgba(pdir / "console_on1.png"), 192, 186)
        _paste_center(tur, _open_rgba(pdir / "bullets4.png"), 192, 176)
    elif short == "cannon_deck":
        for fn in ("floor.png", "walls.png"):
            _paste_center(base, _open_rgba(pdir / fn, True), 128, 160)
        _paste_center(base, _open_rgba(pdir / "doodads_on1.png"), 128, 288)
        base = _paste_center(base, _open_rgba(pdir / "lights.png"), 128, 160, additive=True)
        tur = Image.new("RGBA", (448, 448), (0, 0, 0, 0))
        bl = _open_rgba(pdir / "barrel1.png", True)
        if bl is not None:
            br = ImageOps.mirror(bl)
            _paste_center(tur, bl, 192, 90)
            _paste_center(tur, br, 256, 90)
        _paste_center(tur, _open_rgba(pdir / "turret_on.png", True), 224, 224)
    elif short == "chaingun":
        _paste_center(base, _open_rgba(pdir / "external_walls.png", True), 96, 32)
        for fn in ("floor.png", "walls.png"):
            _paste_center(base, _open_rgba(pdir / fn, True), 96, 256)
        _paste_center(base, _open_rgba(pdir / "internal_defensive_shell1.png", True), 96, 128)
        _paste_center(base, _open_rgba(pdir / "doodads_on1.png"), 96, 352)
        base = _paste_center(base, _open_rgba(pdir / "lights.png"), 96, 256, additive=True)
        tur = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
        _paste_center(tur, _open_rgba(pdir / "turret_floor.png", True), 128, 128)
        _paste_center(tur, _open_rgba(pdir / "turret_barrel1.png", True), 128, 72)
        _paste_center(tur, _open_rgba(pdir / "turret_doodads_on1.png", True), 128, 112)
    elif short == "flak_cannon_large":
        _paste_center(base, _open_rgba(pdir / "external_walls.png", True), 96, 64)
        for fn in ("floor.png", "walls.png"):
            _paste_center(base, _open_rgba(pdir / fn, True), 96, 224)
        _paste_center(base, _open_rgba(pdir / "rear_doodads_on1.png"), 96, 352)
        base = _paste_center(base, _open_rgba(pdir / "lights.png"), 96, 224, additive=True)
        tur = Image.new("RGBA", (384, 384), (0, 0, 0, 0))
        bl = _open_rgba(pdir / "barrel1.png", True)
        if bl is not None:
            br = ImageOps.mirror(bl)
            _paste_center(tur, bl, 160, 128)
            _paste_center(tur, br, 224, 128)
        _paste_center(tur, _open_rgba(pdir / "gun_doodads_on1.png", True), 192, 192)
    elif short == "point_defense":
        _paste_center(base, _open_rgba(pdir / "turret_holder.png", True), 32, 32)
        for fn in ("floor.png", "walls.png", "doodads.png"):
            _paste_center(base, _open_rgba(pdir / fn, True), 32, 96)
        base = _paste_center(base, _open_rgba(pdir / "lights.png"), 32, 96, additive=True)
        tur = Image.new("RGBA", (160, 160), (0, 0, 0, 0))
        _paste_center(tur, _open_rgba(pdir / "weapon1.png", True), 80, 48)
        _paste_center(tur, _open_rgba(pdir / "turret_on.png", True), 80, 80)
    elif short == "mining_laser_small":
        for fn in ("floor.png", "walls.png", "doodads_on1.png"):
            _paste_center(base, _open_rgba(pdir / fn, True), 64, 96)
        base = _paste_center(base, _open_rgba(pdir / "lights.png"), 64, 96, additive=True)
        tur = Image.new("RGBA", (192, 192), (0, 0, 0, 0))
        _paste_center(tur, _open_rgba(pdir / "rotor.png", True), 96, 96)
        wm = _open_rgba(pdir / "weapon_on.png", True)
        if wm is not None:
            _paste_center(tur, wm.rotate(180), 96, 84)
    elif short == "manipulator_beam_emitter":
        for fn in ("floor.png", "walls.png", "doodads_on.png"):
            _paste_center(base, _open_rgba(pdir / fn, True), 64, 64)
        base = _paste_center(base, _open_rgba(pdir / "lights.png"), 64, 64, additive=True)
        tur = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
        _paste_center(tur, _open_rgba(pdir / "turret_beam.png", True), 64, 64)
    elif short == "tractor_beam_emitter":
        for fn in ("floor.png", "walls.png", "doodads_on1.png"):
            _paste_center(base, _open_rgba(pdir / fn, True), 160, 160)
        base = _paste_center(base, _open_rgba(pdir / "lights.png"), 160, 160, additive=True)
        tur = Image.new("RGBA", (320, 320), (0, 0, 0, 0))
        _paste_center(tur, _open_rgba(pdir / "turret_on1.png", True), 160, 160)
        _paste_center(tur, _open_rgba(pdir / "turret_interior_on.png", True), 160, 160)
    return base, tur


def _build_part_cutaway_and_roof_64(
    pid: str,
    rec: dict[str, Any],
    data_root: Path,
    turreted_parts: set[str],
    base_64: Any = None,
) -> tuple[Any, Any]:
    """Restore 100% authentic 64px/cell cutaway & exterior roof without stretching sub-layers."""
    short = pid.removeprefix("cosmoteer.")
    w_cells, h_cells = int(rec["size"][0]), int(rec["size"][1])
    gw, gh = w_cells * 64, h_cells * 64

    # 1) Authentic pre-composited Cutaway (Walt Destler's official 64px/cell icon.png or decoded structure.png)
    cutaway_64 = None
    if rec.get("icon"):
        cutaway_64 = _open_rgba(data_root / rec["icon"], decode_mask=False)
    if cutaway_64 is None and rec.get("floor"):
        cutaway_64 = _open_rgba(data_root / rec["floor"], decode_mask=True)
    if cutaway_64 is None and rec.get("blueprint"):
        cutaway_64 = _open_rgba(data_root / rec["blueprint"], decode_mask=False)
    if cutaway_64 is None:
        cutaway_64 = Image.new("RGBA", (gw, gh), (0, 0, 0, 0))

    # Build grid-aligned backdrop (gw x gh, or full height for downward-protruding thruster bells)
    out_h = max(gh, cutaway_64.height) if short.startswith("thruster_") else gh
    grid_backdrop = Image.new("RGBA", (gw, out_h), (0, 0, 0, 0))
    if pid in turreted_parts and base_64 is not None:
        grid_backdrop.alpha_composite(base_64)
    elif cutaway_64.size == (gw, out_h):
        grid_backdrop.alpha_composite(cutaway_64)
    elif short.startswith("thruster_"):
        crop_box = (0, 0, min(gw, cutaway_64.width), min(out_h, cutaway_64.height))
        grid_backdrop.paste(cutaway_64.crop(crop_box), (0, 0))
    elif short == "radiator":
        # Radiator fins start at bottom of mounting collar
        oy = max(0, gh - cutaway_64.height)
        grid_backdrop.paste(cutaway_64, (0, oy))
    else:
        # Protruding weapon barrel extends above row 0 (-Y); bottom gw x gh is the grid body
        oy = max(0, cutaway_64.height - gh)
        crop_box = (0, oy, min(gw, cutaway_64.width), min(cutaway_64.height, oy + gh))
        grid_backdrop.paste(cutaway_64.crop(crop_box), (0, 0))

    # 2) Authentic Exterior Roof (96/96 parts, zero green mask stripes, .rules-aligned placement)
    roof_64 = grid_backdrop.copy()
    if rec.get("roof"):
        r_img = _open_rgba(data_root / rec["roof"], decode_mask=True)
        if r_img is not None:
            rx, ry = 0, 0
            if r_img.size == (gw, gh):
                rx, ry = 0, 0
            elif short == "thruster_small_2way":
                rx, ry = 0, 0
            elif short == "thruster_small_3way":
                rx, ry = 64, 0
            elif short.startswith("thruster_"):
                rx, ry = 0, 0
            elif short == "cannon_large":
                # cannon_large roof.png is 192x256 centered at [1.5, 1] -> y = -64..192
                r_img = r_img.crop((0, max(0, r_img.height - gh), gw, r_img.height))
                rx, ry = 0, 0
            elif short == "radiator":
                rx, ry = 0, 0
            else:
                # Turret-bay weapons & large shield: enclosed roof sits at bottom of grid footprint
                rx = max(0, (gw - r_img.width) // 2)
                ry = max(0, gh - r_img.height)
            tmp_r = Image.new("RGBA", grid_backdrop.size, (0, 0, 0, 0))
            tmp_r.paste(r_img, (rx, ry))
            roof_64.alpha_composite(tmp_r)
            if rec.get("roof_glow"):
                rg_img = _open_rgba(data_root / rec["roof_glow"], decode_mask=False)
                if rg_img is not None:
                    gx = rx + (r_img.width - rg_img.width) // 2
                    gy = ry + (r_img.height - rg_img.height) // 2
                    roof_64 = _paste_center(
                        roof_64,
                        rg_img,
                        gx + rg_img.width * 0.5,
                        gy + rg_img.height * 0.5,
                        additive=True,
                    )
    return cutaway_64, roof_64


def build_web_atlas(data_root: Path, part_map: dict[str, dict[str, Any]], out_dir: Path, cell_px: int = 44) -> dict[str, Any]:
    """Build a composited HD RGBA sprite atlas (96 Terran parts + turret-free bases + 1:1 turrets + roofs + VFX)."""
    if Image is None:
        return {"generated": False, "reason": "Pillow not installed"}

    TURRETED_PARTS = {
        "cosmoteer.laser_blaster_small", "cosmoteer.laser_blaster_large",
        "cosmoteer.cannon_med", "cosmoteer.cannon_large", "cosmoteer.cannon_deck",
        "cosmoteer.disruptor", "cosmoteer.flak_cannon_large", "cosmoteer.chaingun",
        "cosmoteer.point_defense", "cosmoteer.resonance_beam_turret",
        "cosmoteer.mining_laser_small", "cosmoteer.ion_beam_prism",
        "cosmoteer.tractor_beam_emitter", "cosmoteer.manipulator_beam_emitter",
    }

    tiles: list[tuple[str, str, Any]] = []
    terran_root = data_root / "ships" / "terran"
    for pid, rec in sorted(part_map.items()):
        short = pid.removeprefix("cosmoteer.")
        w_cells, h_cells = int(rec["size"][0]), int(rec["size"][1])
        pdir = terran_root / short

        base_64 = None
        tur_64 = None
        if pid in TURRETED_PARTS and pdir.is_dir():
            base_64, tur_64 = _build_turret_and_base_64(short, pdir, w_cells, h_cells)

        cutaway_64, roof_64 = _build_part_cutaway_and_roof_64(pid, rec, data_root, TURRETED_PARTS, base_64)

        tiles.append(("part", f"{pid}|cutaway", _scale_64_to_cell(cutaway_64, cell_px)))
        tiles.append(("part", f"{pid}|roof", _scale_64_to_cell(roof_64, cell_px)))
        if base_64 is not None:
            tiles.append(("part", f"{pid}|base", _scale_64_to_cell(base_64, cell_px)))
        if tur_64 is not None:
            tiles.append(("part", f"{pid}|turret", _scale_64_to_cell(tur_64, cell_px)))

    # Add environment, asteroid, crew, projectile, warhead, door, wall, and explosion sprites
    for skey, simg in _collect_extra_sprites(data_root):
        if skey == "wall_ext":
            simg = _decode_cosmoteer_roof_mask(simg)
        tiles.append(("sprite", skey, simg))

    # Shelf-pack into a compact atlas (max width 2048)
    atlas_w = 2048
    pad = 2
    x = pad
    y = pad
    row_h = 0
    placements: list[tuple[str, str, int, int, int, int, Any]] = []
    tiles.sort(key=lambda item: (-item[2].height, -item[2].width, item[0], item[1]))
    for kind, ident, img in tiles:
        if x + img.width + pad > atlas_w:
            x = pad
            y += row_h + pad
            row_h = 0
        placements.append((kind, ident, x, y, img.width, img.height, img))
        x += img.width + pad
        row_h = max(row_h, img.height)
    atlas_h = y + row_h + pad

    sheet = Image.new("RGBA", (atlas_w, atlas_h), (0, 0, 0, 0))
    rects: dict[str, dict[str, list[int]]] = {}
    sprite_rects: dict[str, list[int]] = {}
    for kind, ident, px, py, pw, ph, img in placements:
        sheet.paste(img, (px, py))
        if kind == "part":
            pid, variant = ident.split("|", 1)
            rects.setdefault(pid, {})[variant] = [px, py, pw, ph]
        else:
            sprite_rects[ident] = [px, py, pw, ph]

    atlas_png = out_dir / "web_atlas.png"
    atlas_json = out_dir / "web_atlas.json"
    sheet.save(atlas_png, format="PNG", optimize=True)
    meta = {
        "version": 3,
        "cell_px": cell_px,
        "width": atlas_w,
        "height": atlas_h,
        "part_count": len(rects),
        "sprite_count": len(sprite_rects),
        "tile_count": len(placements),
        "parts": rects,
        "sprites": sprite_rects,
    }
    atlas_json.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    return {
        "generated": True,
        "atlas_png": "web_atlas.png",
        "atlas_json": "web_atlas.json",
        "width": atlas_w,
        "height": atlas_h,
        "png_bytes": atlas_png.stat().st_size,
        "part_count": len(rects),
        "sprite_count": len(sprite_rects),
        "tile_count": len(placements),
    }


def _read_wav_mono_resampled(src: Path, target_rate: int, max_sec: float) -> list[int]:
    with wave.open(str(src), "rb") as w:
        nch = w.getnchannels()
        sw = w.getsampwidth()
        rate = w.getframerate()
        nframes = min(w.getnframes(), int(rate * max_sec))
        raw = w.readframes(nframes)
    if sw not in (2, 3) or nframes <= 0:
        return []
    if sw == 2:
        samples = struct.unpack(f"<{len(raw) // 2}h", raw)
    else:
        samples = [struct.unpack("<h", raw[i + 1:i + 3])[0] for i in range(0, len(raw) - 2, 3)]
    if nch >= 2:
        mono = [int((samples[i] + samples[i + 1]) * 0.5) for i in range(0, len(samples) - 1, nch)]
    else:
        mono = list(samples)
    if rate != target_rate and len(mono) > 1:
        out_len = max(1, int(len(mono) * target_rate / rate))
        step = (len(mono) - 1) / max(1, out_len - 1)
        resampled = []
        for idx in range(out_len):
            pos = idx * step
            i0 = int(pos)
            frac = pos - i0
            i1 = min(len(mono) - 1, i0 + 1)
            resampled.append(int(mono[i0] * (1.0 - frac) + mono[i1] * frac))
        mono = resampled
    return mono


def build_web_sfx(data_root: Path, audio_map: dict[str, str], out_dir: Path, target_rate: int = 22050, max_sec: float = 1.2) -> dict[str, Any]:
    """Export compact 16-bit mono 22050Hz WAVs for Web Godot (WASM) HTTP audio streaming."""
    sfx_dir = out_dir / "web_sfx"
    sfx_dir.mkdir(parents=True, exist_ok=True)
    exported: dict[str, int] = {}
    start_companions = {
        "thruster_small": "ships/terran/thruster_small/sounds/small_thruster_start_01.wav",
        "thruster_med": "ships/terran/thruster_med/sounds/standard_thruster_start_01.wav",
        "thruster_large": "ships/terran/thruster_large/sounds/large_thruster_start_01.wav",
        "thruster_huge": "ships/terran/thruster_huge/sounds/huge_thruster_start_01.wav",
        "thruster_boost": "ships/terran/thruster_boost/sounds/boost_thruster_start.wav",
    }
    for kind, rel in sorted(audio_map.items()):
        src = data_root / rel
        if not src.is_file():
            continue
        try:
            mono = _read_wav_mono_resampled(src, target_rate, max_sec)
            if not mono:
                continue
            comp_rel = start_companions.get(kind)
            if comp_rel and (data_root / comp_rel).is_file():
                start_pcm = _read_wav_mono_resampled(data_root / comp_rel, target_rate, 0.55)
                for idx in range(min(len(mono), len(start_pcm))):
                    fade = max(0.0, 1.0 - idx / max(1, len(start_pcm)))
                    mixed = int(mono[idx] * 0.72 + start_pcm[idx] * 0.65 * fade)
                    mono[idx] = max(-32767, min(32767, mixed))
            if kind.startswith("thruster_") or kind == "engine_room":
                fade_n = min(len(mono) // 4, int(target_rate * 0.09))
                for k in range(fade_n):
                    mono[-1 - k] = int(mono[-1 - k] * (k / max(1, fade_n)))
            dst = sfx_dir / f"{kind}.wav"
            with wave.open(str(dst), "wb") as ow:
                ow.setnchannels(1)
                ow.setsampwidth(2)
                ow.setframerate(target_rate)
                ow.writeframes(struct.pack(f"<{len(mono)}h", *mono))
            exported[kind] = dst.stat().st_size
        except Exception:
            continue
    return {"count": len(exported), "total_bytes": sum(exported.values()), "files": exported}


def build_bundled_assets(
    out_dir: Path,
    bundled_dir: Path = DEFAULT_BUNDLED,
    webp_quality: int = 90,
    chunk_chars: int = 660000,
) -> dict[str, Any]:
    """Internalize restored HD visual atlas (WebP) & compact SFX (WAV) as Godot res:// text bundles.

    Every chunk is kept well under PlayForge's 1 MB per-file text limit so exported
    Godot Web (WASM), desktop, and PlayHub standalone builds load all 305 sprites and
    17 combat SFX directly out of res://assets/bundled/ with zero external HTTP calls.
    """
    if Image is None:
        return {"generated": False, "reason": "Pillow not installed"}
    atlas_png = out_dir / "web_atlas.png"
    atlas_json = out_dir / "web_atlas.json"
    if not atlas_png.is_file() or not atlas_json.is_file():
        return {"generated": False, "reason": "extracted web_atlas missing"}

    bundled_dir.mkdir(parents=True, exist_ok=True)
    for old_chunk in bundled_dir.glob("web_atlas_*.txt"):
        old_chunk.unlink()

    img = Image.open(atlas_png).convert("RGBA")
    buf = io.BytesIO()
    img.save(buf, format="WEBP", quality=webp_quality, method=6)
    webp_bytes = buf.getvalue()
    webp_sha = hashlib.sha256(webp_bytes).hexdigest()
    b64_text = base64.b64encode(webp_bytes).decode("ascii")

    chunk_names: list[str] = []
    for idx, start in enumerate(range(0, len(b64_text), chunk_chars)):
        cname = f"web_atlas_{idx:02d}.txt"
        (bundled_dir / cname).write_text(b64_text[start : start + chunk_chars], encoding="ascii")
        chunk_names.append(cname)

    meta = json.loads(atlas_json.read_text(encoding="utf-8"))
    meta["format"] = "webp"
    meta["webp_quality"] = webp_quality
    meta["webp_bytes"] = len(webp_bytes)
    meta["webp_sha256"] = webp_sha
    meta["chunks"] = chunk_names
    (bundled_dir / "web_atlas.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")

    sfx_src_dir = out_dir / "web_sfx"
    sfx_dst_dir = bundled_dir / "sfx"
    sfx_dst_dir.mkdir(parents=True, exist_ok=True)
    for old_sfx in sfx_dst_dir.glob("*.txt"):
        old_sfx.unlink()
    sfx_manifest: dict[str, dict[str, Any]] = {}
    if sfx_src_dir.is_dir():
        for wav_path in sorted(sfx_src_dir.glob("*.wav")):
            raw_wav = wav_path.read_bytes()
            kind = wav_path.stem
            dst_txt = sfx_dst_dir / f"{kind}.txt"
            encoded = base64.b64encode(raw_wav).decode("ascii")
            dst_txt.write_text(encoded, encoding="ascii")
            sfx_manifest[kind] = {
                "file": f"{kind}.txt",
                "wav_bytes": len(raw_wav),
                "sha256": hashlib.sha256(raw_wav).hexdigest(),
            }
    (sfx_dst_dir / "manifest.json").write_text(
        json.dumps({"count": len(sfx_manifest), "files": sfx_manifest}, indent=2) + "\n",
        encoding="utf-8",
    )
    return {
        "generated": True,
        "format": "webp",
        "webp_bytes": len(webp_bytes),
        "webp_sha256": webp_sha,
        "chunks": chunk_names,
        "sfx_count": len(sfx_manifest),
        "sfx_total_b64_bytes": sum((sfx_dst_dir / v["file"]).stat().st_size for v in sfx_manifest.values()),
    }


def extract_all(
    source_root: Path,
    out_dir: Path,
    index_path: Path,
    include_bin: bool = False,
    force: bool = False,
    verify_hash: bool = True,
) -> dict[str, Any]:
    if not source_root.is_dir():
        raise FileNotFoundError(f"Source directory not found: {source_root}")

    src_files = collect_source_files(source_root, include_bin=include_bin)
    out_dir.mkdir(parents=True, exist_ok=True)
    # Keep Godot's importer from scanning 12,000+ raw extracted files directly
    (out_dir / ".gdignore").write_text("Ignore raw extracted external assets from Godot editor import.\n", encoding="utf-8")

    ext_counts: Counter[str] = Counter()
    ext_bytes: defaultdict[str, int] = defaultdict(int)
    cat_counts: Counter[str] = Counter()
    cat_bytes: defaultdict[str, int] = defaultdict(int)

    manifest_entries: list[dict[str, Any]] = []
    copied = 0
    reused = 0
    missing = 0
    mismatched = 0
    total_bytes = 0

    for src in src_files:
        rel = src.relative_to(source_root)
        rel_posix = rel.as_posix()
        dst = out_dir / rel
        dst.parent.mkdir(parents=True, exist_ok=True)

        src_stat = src.stat()
        need_copy = force or not dst.is_file()
        if not need_copy:
            dst_stat = dst.stat()
            if dst_stat.st_size != src_stat.st_size or int(dst_stat.st_mtime) != int(src_stat.st_mtime):
                need_copy = True

        if need_copy:
            shutil.copy2(src, dst)
            copied += 1
        else:
            reused += 1

        if not dst.is_file():
            missing += 1
            continue

        dst_size = dst.stat().st_size
        src_hash = sha256_file(src) if verify_hash else ""
        dst_hash = sha256_file(dst) if verify_hash else ""
        if dst_size != src_stat.st_size or (verify_hash and src_hash != dst_hash):
            mismatched += 1

        parts = rel.parts
        category = "/".join(parts[:2]) if len(parts) >= 2 else parts[0]
        ext = src.suffix.lower() or "(none)"

        ext_counts[ext] += 1
        ext_bytes[ext] += dst_size
        cat_counts[category] += 1
        cat_bytes[category] += dst_size
        total_bytes += dst_size

        manifest_entries.append({
            "path": rel_posix,
            "size": dst_size,
            "ext": ext,
            "category": category,
            **({"sha256": dst_hash} if verify_hash else {}),
        })

    data_out = out_dir / "Data"
    part_sprites = build_part_sprite_map(data_out)
    audio_map = build_audio_map(data_out)
    atlas_info = build_web_atlas(data_out, part_sprites, out_dir)
    web_sfx_info = build_web_sfx(data_out, audio_map, out_dir)
    bundled_info = build_bundled_assets(out_dir, DEFAULT_BUNDLED)

    summary = {
        "source_root": str(source_root),
        "include_bin": include_bin,
        "source_files": len(src_files),
        "extracted_files": len(manifest_entries),
        "copied": copied,
        "reused": reused,
        "missing_files": missing,
        "mismatched_files": mismatched,
        "total_bytes": total_bytes,
        "by_extension": {k: {"files": ext_counts[k], "bytes": ext_bytes[k]} for k in sorted(ext_counts)},
        "by_category": {k: {"files": cat_counts[k], "bytes": cat_bytes[k]} for k in sorted(cat_counts)},
        "atlas": atlas_info,
        "web_sfx": web_sfx_info,
    }

    full_manifest_path = out_dir / "full_manifest.json"
    full_manifest_path.write_text(
        json.dumps({"summary": summary, "files": manifest_entries}, indent=2) + "\n",
        encoding="utf-8",
    )

    # Compact Git-tracked metadata index (zero commercial binary payloads)
    index_payload = {
        "version": 1,
        "summary": {
            "source_files": summary["source_files"],
            "extracted_files": summary["extracted_files"],
            "missing_files": summary["missing_files"],
            "mismatched_files": summary["mismatched_files"],
            "total_bytes": summary["total_bytes"],
            "by_extension": summary["by_extension"],
            "by_category": summary["by_category"],
            "terran_parts_mapped": len(part_sprites),
            "audio_sfx_mapped": len(audio_map),
        },
        "part_sprites": part_sprites,
        "audio_sfx": audio_map,
        "web_sfx": web_sfx_info,
    }
    index_path.parent.mkdir(parents=True, exist_ok=True)
    index_path.write_text(json.dumps(index_payload, indent=2) + "\n", encoding="utf-8")
    return summary


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract 100% of Cosmoteer assets & resources without omissions.")
    parser.add_argument("--source", type=Path, default=Path(os.environ.get("COSMOTEER_ROOT", str(DEFAULT_SOURCE))))
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--index", type=Path, default=DEFAULT_INDEX)
    parser.add_argument("--include-bin", action="store_true", help="Also mirror Bin/ binaries")
    parser.add_argument("--force", action="store_true", help="Re-copy all files even if size & mtime match")
    parser.add_argument("--skip-hash", action="store_true", help="Skip SHA-256 verification")
    parser.add_argument("--bundle-only", action="store_true", help="Rebuild res://assets/bundled/ from extracted_assets/")
    parser.add_argument("--atlas-only", action="store_true", help="Rebuild part sprite map, web_atlas, and bundled WebP from Data/")
    args = parser.parse_args()

    if args.atlas_only:
        data_dir = (args.out / "Data") if (args.out / "Data").is_dir() else (args.source / "Data")
        args.out.mkdir(parents=True, exist_ok=True)
        part_sprites = build_part_sprite_map(data_dir)
        audio_map = build_audio_map(data_dir)
        atlas_info = build_web_atlas(data_dir, part_sprites, args.out)
        web_sfx_info = build_web_sfx(data_dir, audio_map, args.out)
        if args.index.is_file():
            idx_doc = json.loads(args.index.read_text(encoding="utf-8"))
            idx_doc["part_sprites"] = part_sprites
            idx_doc["audio_sfx"] = audio_map
            idx_doc["web_sfx"] = web_sfx_info
            idx_doc["summary"]["terran_parts_mapped"] = len(part_sprites)
            idx_doc["summary"]["audio_sfx_mapped"] = len(audio_map)
            args.index.write_text(json.dumps(idx_doc, indent=2) + "\n", encoding="utf-8")
        b = build_bundled_assets(args.out, DEFAULT_BUNDLED)
        print(
            f"Built Restored Atlas: {atlas_info['width']}x{atlas_info['height']} "
            f"({atlas_info['part_count']} parts, {atlas_info['sprite_count']} sprites, {atlas_info['tile_count']} tiles) | "
            f"Bundled WebP: {b['webp_bytes'] / 1024:.1f} KB ({len(b['chunks'])} chunks) + {b['sfx_count']} SFX"
        )
        return 0

    if args.bundle_only:
        b = build_bundled_assets(args.out, DEFAULT_BUNDLED)
        if not b.get("generated"):
            print(f"Failed to build bundled assets: {b}")
            return 1
        print(
            f"Built bundled res://assets/bundled/: WebP {b['webp_bytes'] / 1024:.1f} KB "
            f"({len(b['chunks'])} chunks) + {b['sfx_count']} SFX ({b['sfx_total_b64_bytes'] / 1024:.1f} KB b64)"
        )
        return 0

    summary = extract_all(
        args.source,
        args.out,
        args.index,
        include_bin=args.include_bin,
        force=args.force,
        verify_hash=not args.skip_hash,
    )
    print(
        f"Extracted {summary['extracted_files']}/{summary['source_files']} files "
        f"({summary['total_bytes'] / (1024 * 1024):.1f} MB) | "
        f"copied={summary['copied']} reused={summary['reused']} "
        f"missing={summary['missing_files']} mismatched={summary['mismatched_files']}"
    )
    if summary["atlas"].get("generated"):
        a = summary["atlas"]
        print(
            f"Built Web Atlas: {a['width']}x{a['height']} "
            f"({a['png_bytes'] / 1024:.1f} KB, {a['part_count']} parts, {a['tile_count']} tiles)"
        )
    if summary["missing_files"] or summary["mismatched_files"]:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
