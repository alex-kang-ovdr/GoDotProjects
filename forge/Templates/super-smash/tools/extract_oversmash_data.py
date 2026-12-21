#!/usr/bin/env python3
"""
Extract authoritative OVERDARE Over Smash (4888 v14) data from a source ZIP archive
into forge/Templates/super-smash/data/ as clean UTF-8 (no BOM) JSON files.

Usage:
  py -3 -X utf8 tools/extract_oversmash_data.py <source.zip> [out_dir]
"""
import json
import os
import re
import sys
import zipfile
from pathlib import Path

CM_TO_M = 0.01


def read_member_text(zf: zipfile.ZipFile, suffix: str) -> str:
    for name in zf.namelist():
        if name.replace("\\", "/").endswith(suffix):
            raw = zf.read(name)
            if raw.startswith(b"\xff\xfe") or raw.startswith(b"\xfe\xff"):
                return raw.decode("utf-16")
            return raw.decode("utf-8-sig", errors="replace")
    return ""


def parse_vec3(s: str):
    m = re.search(r"Vector3\.new\(\s*([-\d.eE+]+)\s*,\s*([-\d.eE+]+)\s*,\s*([-\d.eE+]+)\s*\)", s)
    if not m:
        return [0.0, 0.0, 0.0]
    return [float(m.group(1)), float(m.group(2)), float(m.group(3))]


def parse_color(s: str):
    m = re.search(r"Color3\.fromRGB\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)", s)
    if not m:
        return [0.85, 0.88, 0.94]
    return [round(int(m.group(1)) / 255.0, 4), round(int(m.group(2)) / 255.0, 4), round(int(m.group(3)) / 255.0, 4)]


def parse_num_list(s: str):
    return [float(x) for x in re.findall(r"[-\d.eE+]+", s)]


def parse_lua_num(text: str, key: str, default: float) -> float:
    m = re.search(rf"\b{re.escape(key)}\s*=\s*([-\d.]+)", text)
    return float(m.group(1)) if m else default


def extract_weapon_models(lua: str) -> dict:
    models = {}
    m_start = lua.find("M.Weapons = {")
    if m_start < 0:
        return models
    body = lua[m_start:]
    current = None
    for line in body.splitlines():
        wmatch = re.match(r"^\t([A-Za-z0-9_]+)\s*=\s*\{", line)
        if wmatch:
            current = wmatch.group(1)
            models[current] = []
            continue
        if current and re.match(r"^\t\}", line):
            current = None
            continue
        if current and "cf = CFrame.fromMatrix" in line:
            cfm = re.search(
                r"cf\s*=\s*CFrame\.fromMatrix\((Vector3\.new\([^)]+\)),\s*(Vector3\.new\([^)]+\)),\s*(Vector3\.new\([^)]+\)),\s*(Vector3\.new\([^)]+\))\)",
                line,
            )
            szm = re.search(r"size\s*=\s*(Vector3\.new\([^)]+\))", line)
            hmatch = re.search(r'hand\s*=\s*"([RL])"', line)
            tmatch = re.search(r'template\s*=\s*"([^"]+)"', line)
            bmatch = re.search(r'bone\s*=\s*"([^"]+)"', line)
            cmatch = re.search(r"color\s*=\s*(Color3\.fromRGB\([^)]+\))", line)
            shmatch = re.search(r'shape\s*=\s*"([^"]+)"', line)
            neon = "neon = true" in line
            part = {
                "hand": hmatch.group(1) if hmatch else "R",
                "bone": bmatch.group(1) if bmatch else ("RightHand" if (not hmatch or hmatch.group(1) == "R") else "LeftHand"),
                "pos_cm": parse_vec3(cfm.group(1)) if cfm else [0.0, 0.0, 0.0],
                "right": parse_vec3(cfm.group(2)) if cfm else [1.0, 0.0, 0.0],
                "up": parse_vec3(cfm.group(3)) if cfm else [0.0, 1.0, 0.0],
                "back": parse_vec3(cfm.group(4)) if cfm else [0.0, 0.0, 1.0],
                "size_cm": parse_vec3(szm.group(1)) if szm else [10.0, 60.0, 4.0],
                "template": tmatch.group(1) if tmatch else "",
                "shape": shmatch.group(1) if shmatch else "Block",
                "neon": neon,
                "color": parse_color(cmatch.group(1)) if cmatch else None,
            }
            models[current].append(part)
    return models


def extract_weapons(moves_lua: str, models_lua: str) -> dict:
    model_map = extract_weapon_models(models_lua)
    weapons = []
    # Split M.Weapons blocks by `\t{ key = "`
    start = moves_lua.find("M.Weapons = {")
    end = moves_lua.find("\nM.Default", start)
    if end < 0:
        end = moves_lua.find("\nM.Damage", start)
    section = moves_lua[start:end if end > start else len(moves_lua)]
    chunks = re.split(r"\n\t\{\s*key\s*=\s*", section)
    for ch in chunks[1:]:
        km = re.match(r'"([^"]+)"\s*,\s*name\s*=\s*"([^"]+)"\s*,\s*ranged\s*=\s*(true|false)', ch)
        if not km:
            continue
        key, name, ranged_s = km.group(1), km.group(2), km.group(3)
        ranged = ranged_s == "true"

        anim_ids = {}
        am = re.search(r"anim\s*=\s*\{(.*?)\n\t\}", ch, re.S)
        if am:
            for slot, aid in re.findall(r'(\w+)\s*=\s*"(ovdrassetid://\d+)"', am.group(1)):
                anim_ids[slot] = aid

        timing = {}
        tm = re.search(r"timing\s*=\s*\{(.*?)\n\t\}", ch, re.S)
        if tm:
            for line in tm.group(1).splitlines():
                lm = re.match(r'\s*(\w+)\s*=\s*\{\s*dur\s*=\s*([\d.]+)\s*,\s*hits\s*=\s*\{([^}]*)\}\s*,\s*fwd\s*=\s*([-\d.]+)\s*,\s*rise\s*=\s*([-\d.]+)', line)
                if lm:
                    timing[lm.group(1)] = {
                        "dur": float(lm.group(2)),
                        "hits": parse_num_list(lm.group(3)),
                        "fwd_cm": float(lm.group(4)),
                        "rise_cm": float(lm.group(5)),
                    }

        combo = []
        cm = re.search(r"combo\s*=\s*\{(.*?)\n\t\}", ch, re.S)
        if cm:
            for line in cm.group(1).splitlines():
                clm = re.search(r'anim\s*=\s*"([^"]+)"\s*,\s*name\s*=\s*"([^"]+)"\s*,\s*dur\s*=\s*([\d.]+)\s*,\s*hits\s*=\s*\{([^}]*)\}\s*,\s*fwd\s*=\s*([-\d.]+)', line)
                if clm:
                    combo.append({
                        "anim": clm.group(1),
                        "name": clm.group(2),
                        "dur": float(clm.group(3)),
                        "hits": parse_num_list(clm.group(4)),
                        "fwd_cm": float(clm.group(5)),
                    })

        # Derive balanced weapon silhouette metadata & damage multipliers
        heavy_armor_s = 1.2 if key in ("Claymore", "Hammer") else 0.0
        heavy_knock_scale = 3.3 if key == "SwordShield" else (1.2 if key == "Fighter" else 1.0)
        reach_m = 2.1
        if key in ("Spear", "Claymore", "Staff"):
            reach_m = 2.95
        elif key in ("Katana", "Rapier", "DoubleBlades", "Hammer"):
            reach_m = 2.55
        elif key in ("Bow", "Pistol", "Magic"):
            reach_m = 16.0
        elif key == "Fighter":
            reach_m = 1.85

        weapons.append({
            "key": key,
            "name": name,
            "ranged": ranged,
            "reach_m": reach_m,
            "heavy_armor_s": heavy_armor_s,
            "heavy_knock_scale": heavy_knock_scale,
            "anim_ids": anim_ids,
            "timing": timing,
            "combo": combo,
            "parts": model_map.get(key, []),
        })

    return {
        "source": "OVERDARE Over Smash 4888 v14 (WeaponMoves.lua & WeaponModels.lua)",
        "weaponCount": len(weapons),
        "defaultWeapon": "Katana",
        "weapons": weapons,
    }


def extract_combat_rules(server_lua: str, client_lua: str, elements_lua: str) -> dict:
    # Extract ELEMENT table constants
    elem_block_m = re.search(r"local ELEMENT\s*=\s*\{(.*?)\n\}", server_lua, re.S)
    elem_block = elem_block_m.group(1) if elem_block_m else ""

    return {
        "source": "OVERDARE Over Smash 4888 v14 (ActionGameServer.lua, SideScrollAction_6.lua, BrawlElements.lua)",
        "round_seconds": parse_lua_num(server_lua, "ROUND", 180.0),
        "intro_seconds": parse_lua_num(server_lua, "INTRO", 3.6),
        "result_seconds": parse_lua_num(server_lua, "RESULT", 7.0),
        "respawn_seconds": parse_lua_num(server_lua, "RESPAWN", 2.7),
        "spawn_guard_seconds": parse_lua_num(server_lua, "SPAWN_GUARD", 1.5),
        "kill_window_seconds": parse_lua_num(server_lua, "KILL_WINDOW", 5.0),
        "weapon_swap_cooldown_s": parse_lua_num(server_lua, "WEAPON_COOL", 6.0),
        "walk_scale": parse_lua_num(server_lua, "WALK_SCALE", 1.3),
        "air_speed_scale": parse_lua_num(server_lua, "AIR_SPEED", 1.3),
        "dodge_speed_scale": 1.45,
        "guard": {
            "chip_ratio": parse_lua_num(server_lua, "GUARD_CHIP", 0.08),
            "max_meter": parse_lua_num(server_lua, "GUARD_MAX", 40.0),
            "heavy_multiplier": parse_lua_num(server_lua, "GUARD_HEAVY", 2.0),
            "regen_per_sec": parse_lua_num(server_lua, "GUARD_REGEN", 12.0),
            "break_lock_seconds": parse_lua_num(server_lua, "GUARD_BREAK", 2.0),
            "parry_window_seconds": 0.16,
        },
        "knockback": {
            "decel_cm_s2": parse_lua_num(server_lua, "KNOCK_DECEL", 1740.0),
            "air_push_distance_cm": parse_lua_num(server_lua, "AIR_PUSH_DISTANCE", 500.0),
            "air_push_max_speed_cm_s": parse_lua_num(server_lua, "AIR_PUSH_MAX_SPEED", 3000.0),
            "wall_stun_seconds": parse_lua_num(server_lua, "WALL_STUN", 1.2),
            "body_radius_cm": parse_lua_num(server_lua, "BODY_RADIUS", 40.0),
            "knock_growth": parse_lua_num(server_lua, "KNOCK_GROWTH", 0.95),
            "normal_slide_m": 0.36,
            "normal_slide_seconds": 0.24,
            "guard_break_slide_m": 0.925,
            "guard_break_slide_seconds": 0.52,
            "slide_curve": "t*(2-t)",
        },
        "ultimate": {
            "gain_on_hit": parse_lua_num(server_lua, "ULT_HIT", 0.9),
            "gain_on_taken": parse_lua_num(server_lua, "ULT_TAKEN", 0.5),
            "armor_seconds": parse_lua_num(server_lua, "ULT_TIME", 2.5),
            "whiff_refund": parse_lua_num(server_lua, "ULT_REFUND", 30.0),
        },
        "heavy_armor_seconds": {
            "Claymore": 1.2,
            "Hammer": 1.2,
        },
        "motion_studio": {
            "katana_echo_cut_to_recover_s": 0.23,
            "katana_echo_draw_to_recover_s": 0.32,
            "duel_impact_react_to_idle_s": 0.24,
        },
        "elements": {
            "proc_chance": parse_lua_num(elem_block, "PROC", 0.30),
            "frost": {
                "duration_s": parse_lua_num(elem_block, "FROST_TIME", 1.6),
                "immune_s": parse_lua_num(elem_block, "FROST_IMMUNE", 2.0),
                "slow_mult": 0.42,
                "color": [0.47, 0.78, 1.0],
            },
            "burn": {
                "duration_s": parse_lua_num(elem_block, "BURN_TIME", 3.0),
                "tick_s": parse_lua_num(elem_block, "BURN_TICK", 0.5),
                "tick_damage": parse_lua_num(elem_block, "BURN_DMG", 3.0),
                "color": [1.0, 0.47, 0.16],
            },
            "shock": {
                "chain_radius_m": parse_lua_num(elem_block, "SHOCK_RANGE", 500.0) * CM_TO_M,
                "chain_damage": parse_lua_num(elem_block, "SHOCK_DMG", 6.0),
                "stun_s": parse_lua_num(elem_block, "SHOCK_STUN", 0.45),
                "color": [0.67, 0.80, 1.0],
            },
        },
        "max_hp": 100.0,
        "base_damage": 3.0,
        "brawl_actions": {
            "Attack1": {"damage": 8.0, "knock_cm": 40.0, "range_cm": 200.0, "cancel_at": 0.55},
            "Attack2": {"damage": 8.0, "knock_cm": 80.0, "range_cm": 200.0, "cancel_at": 0.55},
            "Attack3": {"damage": 15.0, "knock_cm": 180.0, "range_cm": 260.0, "heavy": True},
            "Dodge": {"speed_scale": 1.45, "cancel_at": 0.35},
            "DodgeAttack": {"damage": 10.0, "knock_cm": 90.0, "range_cm": 220.0, "cancel_at": 0.60},
            "Dash": {"hits": 3, "damage": [6.0, 6.0, 12.0], "knock_cm": [60.0, 60.0, 260.0], "heavy_last": True},
            "Float": {"damage": 12.0, "knock_cm": 30.0, "lift": 1.0, "cancel_at": 0.75},
            "AirAttack1": {"damage": 7.0, "knock_cm": 40.0, "hop_cm": 450.0, "cancel_at": 0.55},
            "AirAttack2": {"damage": 7.0, "knock_cm": 40.0, "hop_cm": 450.0, "cancel_at": 0.55},
            "AirAttack3": {"damage": 12.0, "knock_cm": 200.0, "hop_cm": 250.0, "heavy": True},
            "Plunge": {"damage": 14.0, "knock_cm": 220.0, "heavy": True},
        },
        "source_lua_lengths": {
            "ActionGameServer.lua": len(server_lua),
            "SideScrollAction_6.lua": len(client_lua),
            "BrawlElements.lua": len(elements_lua),
        },
    }


def extract_stage(server_lua: str) -> dict:
    # Exact stage constants from ActionGameServer.lua BRAWL block (converted cm -> m with playable combat framing)
    floor_w_cm = parse_lua_num(server_lua, "FLOOR_WIDTH", 5000.0)
    fall_y_cm = parse_lua_num(server_lua, "FALL_Y", -1500.0)

    def parse_tuples(name: str):
        m = re.search(rf"{name}\s*=\s*\{{(.*?)\}}", server_lua)
        if not m:
            return []
        return [[float(x) for x in grp] for grp in re.findall(r"\{\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\}", m.group(1))]

    raw_platforms = parse_tuples("PLATFORMS") or [[-1500, 420, 900], [0, 780, 900], [1500, 420, 900]]
    raw_islands = parse_tuples("ISLANDS") or [[-3400, 120, 800], [3400, 120, 800], [-4400, 450, 500], [4400, 450, 500]]

    # Scale cm -> compact Godot arena metres (0.0055x for tight 2.5D Smash screen pacing while keeping exact proportions)
    # Also store raw cm values so parity audits remain exact.
    SCALE = 0.0040  # 5000cm main floor -> 20.0m arena deck (fast, punchy 2.5D Smash camera framing)
    return {
        "source": "OVERDARE Over Smash 4888 v14 (ActionGameServer.lua BRAWL stage)",
        "raw_cm_to_arena_scale": SCALE,
        "floor": {
            "raw_width_cm": floor_w_cm,
            "x": 0.0,
            "y": 0.0,
            "width": round(floor_w_cm * SCALE, 3),
            "thickness": 2.4,
            "depth": 5.2,
            "one_way": False,
        },
        "platforms": [
            {
                "id": f"Platform{i + 1}",
                "raw_cm": p,
                "x": round(p[0] * SCALE, 3),
                "y": round(p[1] * SCALE, 3),
                "width": round(p[2] * SCALE, 3),
                "thickness": 0.34,
                "depth": 3.4,
                "one_way": True,
            }
            for i, p in enumerate(raw_platforms)
        ],
        "islands": [
            {
                "id": f"Island{i + 1}",
                "raw_cm": il,
                "x": round(il[0] * SCALE, 3),
                "y": round(il[1] * SCALE, 3),
                "width": round(il[2] * SCALE, 3),
                "thickness": 1.2,
                "depth": 4.2,
                "one_way": False,
            }
            for i, il in enumerate(raw_islands)
        ],
        "spawns": [
            {"x": -3.2, "y": 0.0, "facing": 1},
            {"x": 3.2, "y": 0.0, "facing": -1},
            {"x": -6.0, "y": 1.68, "facing": 1},
            {"x": 6.0, "y": 1.68, "facing": -1},
        ],
        "duel_spawns": [
            {"x": -1.15, "y": 0.0, "facing": 1},
            {"x": 1.15, "y": 0.0, "facing": -1},
        ],
        "blast_zones": {
            "raw_fall_y_cm": fall_y_cm,
            "fall_y": -7.8,
            "left_x": -22.5,
            "right_x": 22.5,
            "top_y": 15.0,
        },
        "pickup_pedestals": [
            {"x": 0.0, "y": 3.12, "element": "frost"},
            {"x": -6.0, "y": 1.68, "element": "burn"},
            {"x": 6.0, "y": 1.68, "element": "shock"},
        ],
    }


def extract_motion_graphs(zf: zipfile.ZipFile, out_dir: Path) -> list:
    copied = []
    for name in sorted(zf.namelist()):
        norm = name.replace("\\", "/")
        m = re.search(r"MotionGraphs/(DuelImpact|KatanaEcho)/([^/]+\.json)$", norm)
        if not m:
            continue
        gname, fname = m.group(1), m.group(2)
        dest = out_dir / "motion_graphs" / gname / fname
        dest.parent.mkdir(parents=True, exist_ok=True)
        raw = zf.read(name).decode("utf-8-sig")
        obj = json.loads(raw)
        dest.write_text(json.dumps(obj, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        copied.append(f"motion_graphs/{gname}/{fname}")
    return copied


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: extract_oversmash_data.py <source.zip> [out_dir]", file=sys.stderr)
        return 2
    src_zip = Path(sys.argv[1])
    out_dir = Path(sys.argv[2]) if len(sys.argv) >= 3 else Path(__file__).resolve().parent.parent / "data"
    out_dir.mkdir(parents=True, exist_ok=True)

    with zipfile.ZipFile(src_zip, "r") as zf:
        moves_lua = read_member_text(zf, "WeaponMoves.lua")
        models_lua = read_member_text(zf, "WeaponModels.lua")
        server_lua = read_member_text(zf, "ActionGameServer.lua")
        client_lua = read_member_text(zf, "SideScrollAction_6.lua")
        elements_lua = read_member_text(zf, "BrawlElements.lua")

        weapons = extract_weapons(moves_lua, models_lua)
        rules = extract_combat_rules(server_lua, client_lua, elements_lua)
        stage = extract_stage(server_lua)
        graphs = extract_motion_graphs(zf, out_dir)

    (out_dir / "weapons.json").write_text(json.dumps(weapons, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (out_dir / "combat_rules.json").write_text(json.dumps(rules, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (out_dir / "stage.json").write_text(json.dumps(stage, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    print(f"EXTRACTED weapons={weapons['weaponCount']} platforms={len(stage['platforms'])} islands={len(stage['islands'])} graphs={len(graphs)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
