#!/usr/bin/env python3
"""Extract authentic Cosmoteer weapon data, REA motion controller evidence, and multi-frame motion sprite atlas.

Reads:
  - REA managed-members Evidence (Cosmoteer.Ships.Parts.Graphics.*, Logic.*, Weapons.*)
  - extracted_assets/Data/ships/terran/*/*.rules and original multi-frame weapon PNGs

Outputs:
  - data/weapon_motions.json (complete per-weapon .rules motion/rotation/recoil/timing SSOT + REA evidence)
  - assets/bundled/weapon_motions.json + assets/bundled/weapon_motions_00.txt (compact WebP sprite sheet)
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import os
import re
import sys
from pathlib import Path
from typing import Any

from PIL import Image, ImageChops, ImageOps

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_COSMOTEER = Path(os.environ.get("COSMOTEER_ROOT", r"C:\Temp\Cosmoteer"))
DEFAULT_DATA_OUT = ROOT / "data" / "weapon_motions.json"
DEFAULT_BUNDLED_DIR = ROOT / "assets" / "bundled"


def _decode_green_mask(img: Image.Image) -> Image.Image:
    rgba = img.convert("RGBA")
    w, h = rgba.size
    src = rgba.load()
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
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


def _open_rgba(path: Path, decode_mask: bool = False) -> Image.Image | None:
    if not path.is_file():
        return None
    im = Image.open(path).convert("RGBA")
    return _decode_green_mask(im) if decode_mask else im


def _paste_center(dst: Image.Image, src: Image.Image | None, cx: float, cy: float, additive: bool = False) -> Image.Image:
    if src is None:
        return dst
    ox = int(round(cx - src.width * 0.5))
    oy = int(round(cy - src.height * 0.5))
    tmp = Image.new("RGBA", dst.size, (0, 0, 0, 0))
    tmp.paste(src, (ox, oy))
    if additive:
        r1, g1, b1, a1 = dst.split()
        r2, g2, b2, a2 = tmp.split()
        r = ImageChops.add(r1, r2)
        g = ImageChops.add(g1, g2)
        b = ImageChops.add(b1, b2)
        a = ImageChops.lighter(a1, a2)
        return Image.merge("RGBA", (r, g, b, a))
    dst.alpha_composite(tmp)
    return dst


def _scale_64(img: Image.Image, cell_px: int) -> Image.Image:
    sw = max(1, int(round(img.width * cell_px / 64.0)))
    sh = max(1, int(round(img.height * cell_px / 64.0)))
    if (sw, sh) == img.size:
        return img
    return img.resize((sw, sh), Image.Resampling.LANCZOS)


def _extract_rules_float(txt: str, pat: str, default: float) -> float:
    m = re.search(pat, txt)
    if not m:
        return default
    raw = m.group(1).strip().rstrip("d")
    if "/" in raw:
        try:
            a, b = raw.split("/", 1)
            return float(a) / float(b)
        except Exception:
            return default
    try:
        return float(raw)
    except Exception:
        return default


def _build_motion_tiles_and_specs(data_root: Path, cell_px: int = 44) -> tuple[list[tuple[str, Image.Image]], dict[str, dict[str, Any]]]:
    terran = data_root / "ships" / "terran"
    tiles: list[tuple[str, Image.Image]] = []
    specs: dict[str, dict[str, Any]] = {}

    def _add(key: str, im64: Image.Image, target_cell_px: int = cell_px) -> None:
        tiles.append((key, _scale_64(im64, target_cell_px)))

    def _read_rules(short: str) -> str:
        p = terran / short / f"{short}.rules"
        return p.read_text(encoding="utf-8", errors="ignore") if p.is_file() else ""

    # 1) Medium Cannon: 7-frame barrel recoil (barrel3..8 -> barrel1) on 256x256 centered turret canvas
    pdir = terran / "cannon_med"
    rtxt = _read_rules("cannon_med")
    tf = _open_rgba(pdir / "turret_floor.png", True)
    con = _open_rgba(pdir / "console_on1.png")
    cm_frames: list[str] = []
    for idx, fn in enumerate(["barrel1.png", "barrel3.png", "barrel4.png", "barrel5.png", "barrel6.png", "barrel7.png", "barrel8.png"]):
        cv = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
        _paste_center(cv, _open_rgba(pdir / fn, True), 128, 96)
        _paste_center(cv, tf, 128, 128)
        _paste_center(cv, con, 128, 124)
        k = f"cannon_med_f{idx}"
        _add(k, cv)
        cm_frames.append(k)
    specs["cosmoteer.cannon_med"] = {
        "motion_mode": "barrel_recoil",
        "rotate_speed_deg": _extract_rules_float(rtxt, r"RotateSpeed\s*=\s*(\d+(?:\.\d+)?)d", 45.0),
        "firing_arc_deg": _extract_rules_float(rtxt, r"FiringArc\s*=\s*(\d+(?:\.\d+)?)d", 115.0),
        "fire_interval": _extract_rules_float(rtxt, r"FireInterval\s*=\s*(\.?\d+(?:\.\d+)?)", 0.9),
        "fire_delay": 0.0,
        "animation_interval": 0.0625,
        "clamp_animation": True,
        "rest_frame": cm_frames[0],
        "fire_sequence": cm_frames[1:] + [cm_frames[0]],
        "recoil_px": 0.0,
        "rea_controllers": ["PartGraphics", "TurretWeapon", "BulletEmitter"],
    }

    # 2) Large Cannon: 7-frame heavy barrel recoil (barrel3..8 -> barrel1) on 384x384 canvas
    pdir = terran / "cannon_large"
    rtxt = _read_rules("cannon_large")
    tf = _open_rgba(pdir / "turret_floor.png", True)
    con = _open_rgba(pdir / "console_on1.png")
    bul = _open_rgba(pdir / "bullets4.png")
    cl_frames: list[str] = []
    for idx, fn in enumerate(["barrel1.png", "barrel3.png", "barrel4.png", "barrel5.png", "barrel6.png", "barrel7.png", "barrel8.png"]):
        cv = Image.new("RGBA", (384, 384), (0, 0, 0, 0))
        _paste_center(cv, _open_rgba(pdir / fn, True), 192, 144)
        _paste_center(cv, tf, 192, 192)
        _paste_center(cv, con, 192, 186)
        _paste_center(cv, bul, 192, 176)
        k = f"cannon_large_f{idx}"
        _add(k, cv, 36)
        cl_frames.append(k)
    specs["cosmoteer.cannon_large"] = {
        "motion_mode": "barrel_recoil",
        "rotate_speed_deg": _extract_rules_float(rtxt, r"RotateSpeed\s*=\s*(\d+(?:\.\d+)?)d", 30.0),
        "firing_arc_deg": _extract_rules_float(rtxt, r"FiringArc\s*=\s*(\d+(?:\.\d+)?)d", 115.0),
        "fire_interval": _extract_rules_float(rtxt, r"FireInterval\s*=\s*(\.?\d+(?:\.\d+)?)", 1.35),
        "fire_delay": 0.0,
        "animation_interval": 0.0625,
        "clamp_animation": True,
        "rest_frame": cl_frames[0],
        "fire_sequence": cl_frames[1:] + [cl_frames[0]],
        "turret_scale_cells": [6.0, 6.0],
        "recoil_px": 0.0,
        "rea_controllers": ["PartGraphics", "TurretWeapon", "BulletEmitter"],
    }

    # 3) Deck Cannon: separated barrel-free turret housing + independent twin barrels (Emitter1Proxy / Emitter2Proxy)
    pdir = terran / "cannon_deck"
    rtxt = _read_rules("cannon_deck")
    cd_housing = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    _paste_center(cd_housing, _open_rgba(pdir / "turret_on.png", True), 128, 128)
    _add("cannon_deck_housing", cd_housing)
    cd_bframes: list[str] = []
    for idx, fn in enumerate(["barrel1.png", "barrel2.png", "barrel3.png", "barrel4.png", "barrel5.png", "barrel6.png", "barrel7.png", "barrel8.png"]):
        im = _open_rgba(pdir / fn, True)
        if im is not None:
            k = f"cannon_deck_b{idx}"
            _add(k, im)
            cd_bframes.append(k)
    specs["cosmoteer.cannon_deck"] = {
        "motion_mode": "twin_alternating_recoil",
        "rotate_speed_deg": _extract_rules_float(rtxt, r"RotateSpeed\s*=\s*(\d+(?:\.\d+)?)d", 20.0),
        "firing_arc_deg": _extract_rules_float(rtxt, r"FiringArc\s*=\s*(\d+(?:\.\d+)?)d", 270.0),
        "fire_interval": 1.15,
        "fire_delay": 0.0,
        "animation_interval": 0.0625,
        "clamp_animation": True,
        "housing_key": "cannon_deck_housing",
        "housing_size_cells": [4.0, 4.0],
        "barrel_size_cells": [2.0, 2.0],
        "barrel_offsets_cells": [[-0.50, -2.09375], [0.50, -2.09375]],
        "mirror_right_barrel": True,
        "barrels_behind_housing": True,
        "rest_frame": cd_bframes[0],
        "fire_sequence": cd_bframes[1:] + [cd_bframes[0]],
        "recoil_px": 0.0,
        "rea_controllers": ["PartGraphics", "TurretWeapon", "BulletEmitter", "PartTriggerProxy"],
    }

    # 4) Flak Battery: separated gun_doodads housing + independent alternating twin flak barrels
    pdir = terran / "flak_cannon_large"
    rtxt = _read_rules("flak_cannon_large")
    fl_housing = _open_rgba(pdir / "gun_doodads_on1.png", True)
    if fl_housing is not None:
        _add("flak_housing", fl_housing)
    fl_bframes: list[str] = []
    for idx, fn in enumerate(["barrel1.png", "barrel2.png", "barrel3.png", "barrel4.png", "barrel5.png", "barrel6.png", "barrel7.png", "barrel8.png"]):
        im = _open_rgba(pdir / fn, True)
        if im is not None:
            k = f"flak_b{idx}"
            _add(k, im)
            fl_bframes.append(k)
    specs["cosmoteer.flak_cannon_large"] = {
        "motion_mode": "twin_alternating_recoil",
        "rotate_speed_deg": _extract_rules_float(rtxt, r"RotateSpeed\s*=\s*(\d+(?:\.\d+)?)d", 120.0),
        "firing_arc_deg": _extract_rules_float(rtxt, r"FiringArc\s*=\s*(\d+(?:\.\d+)?)d", 50.0),
        "fire_interval": _extract_rules_float(rtxt, r"FireInterval\s*=\s*(\.?\d+(?:\.\d+)?)", 0.25),
        "fire_delay": 0.0,
        "animation_interval": 0.0625,
        "clamp_animation": True,
        "housing_key": "flak_housing",
        "housing_size_cells": [1.0, 2.0],
        "barrel_size_cells": [1.0, 4.0],
        "barrel_offsets_cells": [[-0.50, -1.0], [0.50, -1.0]],
        "mirror_right_barrel": True,
        "barrels_behind_housing": True,
        "rest_frame": fl_bframes[0],
        "fire_sequence": fl_bframes[1:] + [fl_bframes[0]],
        "recoil_px": 0.0,
        "rea_controllers": ["PartGraphics", "TurretWeapon", "BulletEmitter"],
    }

    # 5) Small Laser Blaster: 8 key frames of weapon1..15 charge/recoil/cooldown on 192x192 turret canvas
    pdir = terran / "laser_blaster_small"
    rtxt = _read_rules("laser_blaster_small")
    td = _open_rgba(pdir / "turret_doodads_on1.png", True)
    ls_frames: list[str] = []
    for idx, fn in enumerate(["weapon1.png", "weapon2.png", "weapon3.png", "weapon5.png", "weapon7.png", "weapon9.png", "weapon11.png", "weapon14.png"]):
        cv = Image.new("RGBA", (192, 192), (0, 0, 0, 0))
        _paste_center(cv, _open_rgba(pdir / fn, True), 96, 64)
        _paste_center(cv, td, 96, 92)
        k = f"laser_sm_f{idx}"
        _add(k, cv)
        ls_frames.append(k)
    specs["cosmoteer.laser_blaster_small"] = {
        "motion_mode": "barrel_recoil",
        "rotate_speed_deg": _extract_rules_float(rtxt, r"RotateSpeed\s*=\s*(\d+(?:\.\d+)?)d", 90.0),
        "firing_arc_deg": _extract_rules_float(rtxt, r"FiringArc\s*=\s*(\d+(?:\.\d+)?)d", 200.0),
        "fire_interval": 0.75,
        "fire_delay": 0.4,
        "animation_interval": 0.065,
        "clamp_animation": True,
        "rest_frame": ls_frames[0],
        "charge_sequence": ls_frames[:4],
        "fire_sequence": ls_frames[1:] + [ls_frames[0]],
        "recoil_px": 0.0,
        "rea_controllers": ["PartGraphics", "TurretWeapon", "BulletEmitter"],
    }

    # 6) Heavy Laser Blaster: separated turret housing + independent alternating left/right weapon1..15 barrels
    pdir = terran / "laser_blaster_large"
    rtxt = _read_rules("laser_blaster_large")
    ll_housing = _open_rgba(pdir / "turret_doodads_on1.png", True)
    if ll_housing is not None:
        _add("laser_lg_housing", ll_housing)
    ll_bframes: list[str] = []
    for idx, fn in enumerate(["weapon1.png", "weapon2.png", "weapon3.png", "weapon5.png", "weapon7.png", "weapon9.png", "weapon11.png", "weapon14.png"]):
        im = _open_rgba(pdir / fn, True)
        if im is not None:
            k = f"laser_lg_b{idx}"
            _add(k, im)
            ll_bframes.append(k)
    specs["cosmoteer.laser_blaster_large"] = {
        "motion_mode": "twin_alternating_recoil",
        "rotate_speed_deg": _extract_rules_float(rtxt, r"RotateSpeed\s*=\s*(\d+(?:\.\d+)?)d", 45.0),
        "firing_arc_deg": _extract_rules_float(rtxt, r"FiringArc\s*=\s*(\d+(?:\.\d+)?)d", 190.0),
        "fire_interval": 0.65,
        "fire_delay": 0.6,
        "animation_interval": 0.075,
        "clamp_animation": True,
        "housing_key": "laser_lg_housing",
        "housing_size_cells": [1.0, 2.0],
        "barrel_size_cells": [1.0, 3.0],
        "barrel_offsets_cells": [[-0.50, -0.50], [0.50, -0.50]],
        "mirror_right_barrel": True,
        "barrels_behind_housing": True,
        "rest_frame": ll_bframes[0],
        "charge_sequence": ll_bframes[:4],
        "fire_sequence": ll_bframes[1:] + [ll_bframes[0]],
        "recoil_px": 0.0,
        "rea_controllers": ["PartGraphics", "TurretWeapon", "BulletEmitter", "PartTriggerProxy"],
    }

    # 7) Disruptor: 4-frame pre-fire electrical charge arc (turret_holder1..7) + 8-frame discharge prongs recoil on 192x192 turret canvas
    pdir = terran / "disruptor"
    rtxt = _read_rules("disruptor")
    dtur = _open_rgba(pdir / "turret.png", True)
    dis_frames: list[str] = []
    for idx, fn in enumerate([f"weapon{i}.png" for i in range(1, 9)]):
        cv = Image.new("RGBA", (192, 192), (0, 0, 0, 0))
        _paste_center(cv, _open_rgba(pdir / fn, True), 96, 68)
        _paste_center(cv, dtur, 96, 84)
        k = f"disruptor_f{idx}"
        _add(k, cv)
        dis_frames.append(k)
    dis_chg: list[str] = []
    w1_dis = _open_rgba(pdir / "weapon1.png", True)
    for idx, fn in enumerate(["turret_holder1.png", "turret_holder3.png", "turret_holder5.png", "turret_holder7.png"]):
        cv = Image.new("RGBA", (192, 192), (0, 0, 0, 0))
        _paste_center(cv, w1_dis, 96, 68)
        _paste_center(cv, dtur, 96, 84)
        _paste_center(cv, _open_rgba(pdir / fn, True), 96, 96)
        k = f"disruptor_chg{idx}"
        _add(k, cv)
        dis_chg.append(k)
    specs["cosmoteer.disruptor"] = {
        "motion_mode": "barrel_recoil",
        "rotate_speed_deg": _extract_rules_float(rtxt, r"RotateSpeed\s*=\s*(\d+(?:\.\d+)?)d", 90.0),
        "firing_arc_deg": _extract_rules_float(rtxt, r"FiringArc\s*=\s*(\d+(?:\.\d+)?)d", 200.0),
        "fire_interval": _extract_rules_float(rtxt, r"FireInterval\s*=\s*(\.?\d+(?:\.\d+)?)", 0.5),
        "fire_delay": 0.3,
        "animation_interval": 0.05,
        "clamp_animation": True,
        "rest_frame": dis_frames[0],
        "charge_sequence": dis_chg,
        "fire_sequence": dis_frames[1:] + [dis_frames[0]],
        "recoil_px": 0.0,
        "rea_controllers": ["PartGraphics", "TurretWeapon", "BulletEmitter", "ParticleLightningRenderer"],
    }

    # 8) Chaingun: 6-frame opening/closing armored defensive_shell (ValueTween 0.6s/1.2s) + 5-frame rotary spinning blur barrel!
    pdir = terran / "chaingun"
    rtxt = _read_rules("chaingun")
    cg_tfloor = _open_rgba(pdir / "turret_floor.png", True)
    cg_tdood = _open_rgba(pdir / "turret_doodads_on1.png", True)
    cg_barrels: list[str] = []
    for idx, fn in enumerate(["turret_barrel1.png", "turret_barrel1_blur.png", "turret_barrel3_blur.png", "turret_barrel5_blur.png", "turret_barrel7_blur.png"]):
        cv = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
        _paste_center(cv, cg_tfloor, 128, 128)
        _paste_center(cv, _open_rgba(pdir / fn, True), 128, 72)
        _paste_center(cv, cg_tdood, 128, 112)
        k = f"chaingun_rot{idx}"
        _add(k, cv)
        cg_barrels.append(k)
    cg_shells: list[str] = []
    for idx, fn in enumerate(["defensive_shell1.png", "defensive_shell3.png", "defensive_shell5.png", "defensive_shell7.png", "defensive_shell9.png", "defensive_shell12.png"]):
        im = _open_rgba(pdir / fn, True)
        if im is not None:
            k = f"chaingun_shell{idx}"
            _add(k, im, 36)
            cg_shells.append(k)
    specs["cosmoteer.chaingun"] = {
        "motion_mode": "rotary_shell_spin",
        "rotate_speed_deg": 90.0,
        "firing_arc_deg": _extract_rules_float(rtxt, r"FiringArc\s*=\s*(\d+(?:\.\d+)?)d", 220.0),
        "fire_interval": 0.35,
        "fire_delay": 0.0,
        "animation_interval": 0.08,
        "on_tween_sec": 0.6,
        "off_tween_sec": 1.2,
        "max_rate_multiplier": 10.5,
        "ramp_up_sec": 10.0,
        "ramp_down_sec": 5.0,
        "clamp_animation": False,
        "rest_frame": cg_barrels[0],
        "fire_sequence": cg_barrels[1:],
        "shell_frames": cg_shells,
        "shell_offset_cells": [0.0, -1.0],
        "shell_size_cells": [3.0, 4.0],
        "recoil_px": 1.8,
        "rea_controllers": ["PartGraphics", "PartOpenCloseSprite", "PartValueTween", "PartValueAccumulator", "FixedWeapon"],
    }

    # 9) Point Defense: ultra-fast 1080d/s tracking + 2-frame weapon1->weapon0 flash recoil
    pdir = terran / "point_defense"
    rtxt = _read_rules("point_defense")
    pd_ton = _open_rgba(pdir / "turret_on.png", True)
    pd_frames: list[str] = []
    for idx, fn in enumerate(["weapon0.png", "weapon1.png"]):
        cv = Image.new("RGBA", (160, 160), (0, 0, 0, 0))
        _paste_center(cv, _open_rgba(pdir / fn, True), 80, 48)
        _paste_center(cv, pd_ton, 80, 80)
        k = f"pd_f{idx}"
        _add(k, cv)
        pd_frames.append(k)
    specs["cosmoteer.point_defense"] = {
        "motion_mode": "barrel_recoil",
        "rotate_speed_deg": _extract_rules_float(rtxt, r"RotateSpeed\s*=\s*(\d+(?:\.\d+)?)d", 1080.0),
        "firing_arc_deg": _extract_rules_float(rtxt, r"FiringArc\s*=\s*(\d+(?:\.\d+)?)d", 120.0),
        "fire_interval": 0.2,
        "fire_delay": 0.0,
        "animation_interval": 0.05,
        "clamp_animation": True,
        "rest_frame": pd_frames[0],
        "fire_sequence": [pd_frames[1], pd_frames[0]],
        "recoil_px": 1.2,
        "rea_controllers": ["PartGraphics", "TurretWeapon", "BulletEmitter"],
    }

    # 10) Resonance Beam Turret: thermal ramp-up (turret_heating1..7) + turret_firing1..7 + overclock overlay (30px/cell)
    pdir = terran / "resonance_beam_turret"
    rtxt = _read_rules("resonance_beam_turret")
    res_frames: list[str] = []
    res_idle = _open_rgba(pdir / "turret_idle1.png", True)
    for idx, fn in enumerate(["turret_idle1.png", "turret_firing1.png", "turret_firing3.png", "turret_firing5.png", "turret_firing7.png"]):
        cv = Image.new("RGBA", (448, 448), (0, 0, 0, 0))
        _paste_center(cv, _open_rgba(pdir / fn, True), 224, 160)
        k = f"resonance_f{idx}"
        _add(k, cv, 30)
        res_frames.append(k)
    res_chg: list[str] = []
    for idx, fn in enumerate(["turret_heating1.png", "turret_heating3.png", "turret_heating5.png", "turret_heating7.png"]):
        cv = Image.new("RGBA", (448, 448), (0, 0, 0, 0))
        _paste_center(cv, res_idle, 224, 160)
        _paste_center(cv, _open_rgba(pdir / fn, True), 224, 160)
        k = f"resonance_chg{idx}"
        _add(k, cv, 30)
        res_chg.append(k)
    specs["cosmoteer.resonance_beam_turret"] = {
        "motion_mode": "beam_loop",
        "rotate_speed_deg": _extract_rules_float(rtxt, r"RotateSpeed\s*=\s*(\d+(?:\.\d+)?)d", 30.0),
        "firing_arc_deg": _extract_rules_float(rtxt, r"FiringArc\s*=\s*(\d+(?:\.\d+)?)d", 270.0),
        "fire_interval": 0.2,
        "fire_delay": 0.0,
        "animation_interval": 0.075,
        "clamp_animation": False,
        "rest_frame": res_frames[0],
        "charge_sequence": res_chg,
        "fire_sequence": res_frames[1:],
        "turret_scale_cells": [7.0, 7.0],
        "recoil_px": 0.0,
        "rea_controllers": ["PartGraphics", "TurretWeapon", "BeamEmitter", "BeamRegulator", "BeamEffect"],
    }

    # 11) Mining Laser Small: 7-frame weapon_shooting1..7 twin beam firing loop on 192x192 turret canvas
    pdir = terran / "mining_laser_small"
    rtxt = _read_rules("mining_laser_small")
    rot_im = _open_rgba(pdir / "rotor.png", True)
    ml_frames: list[str] = []
    for idx, fn in enumerate(["weapon_on.png"] + [f"weapon_shooting{i}.png" for i in range(1, 8)]):
        cv = Image.new("RGBA", (192, 192), (0, 0, 0, 0))
        _paste_center(cv, rot_im, 96, 96)
        wm = _open_rgba(pdir / fn, True)
        if wm is not None:
            _paste_center(cv, wm.rotate(180), 96, 84)
        k = f"mining_f{idx}"
        _add(k, cv)
        ml_frames.append(k)
    specs["cosmoteer.mining_laser_small"] = {
        "motion_mode": "beam_loop",
        "rotate_speed_deg": _extract_rules_float(rtxt, r"RotateSpeed\s*=\s*(\d+(?:\.\d+)?)d", 20.0),
        "firing_arc_deg": _extract_rules_float(rtxt, r"FiringArc\s*=\s*(\d+(?:\.\d+)?)d", 270.0),
        "fire_interval": 0.2,
        "fire_delay": 0.0,
        "animation_interval": 0.09,
        "clamp_animation": False,
        "rest_frame": ml_frames[0],
        "fire_sequence": ml_frames[1:],
        "recoil_px": 0.0,
        "rea_controllers": ["PartGraphics", "TurretWeapon", "BeamEmitter"],
    }

    # 12) Tractor Beam Emitter: 4 key frames of rotating harmonic ring turret_on8,6,4,2
    pdir = terran / "tractor_beam_emitter"
    rtxt = _read_rules("tractor_beam_emitter")
    tint_im = _open_rgba(pdir / "turret_interior_on.png", True)
    tb_frames: list[str] = []
    for idx, fn in enumerate(["turret_on8.png", "turret_on6.png", "turret_on4.png", "turret_on2.png"]):
        cv = Image.new("RGBA", (320, 320), (0, 0, 0, 0))
        _paste_center(cv, _open_rgba(pdir / fn, True), 160, 160)
        _paste_center(cv, tint_im, 160, 160)
        k = f"tractor_f{idx}"
        _add(k, cv, 32)
        tb_frames.append(k)
    specs["cosmoteer.tractor_beam_emitter"] = {
        "motion_mode": "beam_loop",
        "rotate_speed_deg": _extract_rules_float(rtxt, r"RotateSpeed\s*=\s*(\d+(?:\.\d+)?)d", 120.0),
        "firing_arc_deg": 360.0,
        "fire_interval": 0.2,
        "fire_delay": 0.0,
        "animation_interval": 0.04,
        "clamp_animation": False,
        "rest_frame": tb_frames[0],
        "fire_sequence": tb_frames,
        "turret_scale_cells": [5.0, 5.0],
        "recoil_px": 0.0,
        "rea_controllers": ["PartGraphics", "TurretWeapon", "BeamEmitter"],
    }

    # 13) Ion Beam Emitter (fixed): 8-frame emitter_shooting_on1..8 crystal firing overlay!
    pdir = terran / "ion_beam_emitter"
    rtxt = _read_rules("ion_beam_emitter")
    ion_frames: list[str] = []
    for idx, fn in enumerate(["emitter_idle_on1.png"] + [f"emitter_shooting_on{i}.png" for i in range(1, 9)]):
        im = _open_rgba(pdir / fn, False)
        if im is not None:
            k = f"ion_emit_f{idx}"
            _add(k, im)
            ion_frames.append(k)
    specs["cosmoteer.ion_beam_emitter"] = {
        "motion_mode": "fixed_overlay_loop",
        "rotate_speed_deg": 0.0,
        "firing_arc_deg": 0.0,
        "fire_interval": 0.2,
        "fire_delay": 0.0,
        "animation_interval": 0.05,
        "clamp_animation": False,
        "overlay_offset_cells": [0.0, -1.5],
        "overlay_size_cells": [2.0, 2.0],
        "rest_frame": ion_frames[0],
        "fire_sequence": ion_frames[1:],
        "recoil_px": 0.0,
        "rea_controllers": ["PartGraphics", "FixedWeapon", "BeamEmitter", "BeamRegulator"],
    }

    # 14) Railgun Launcher (fixed): 6-frame sequential lights1..6 rail charge + sliding projectile_glow!
    pdir = terran / "railgun_launcher"
    rtxt = _read_rules("railgun_launcher")
    rg_lights: list[str] = []
    for idx, fn in enumerate([f"lights{i}.png" for i in range(1, 7)]):
        im = _open_rgba(pdir / fn, False)
        if im is not None:
            k = f"railgun_l{idx}"
            _add(k, im, 36)
            rg_lights.append(k)
    pglow = _open_rgba(pdir / "projectile_glow.png", False)
    if pglow is not None:
        _add("railgun_proj_glow", pglow, 36)
    specs["cosmoteer.railgun_launcher"] = {
        "motion_mode": "railgun_charge_slide",
        "rotate_speed_deg": 0.0,
        "firing_arc_deg": 0.0,
        "fire_interval": 4.0,
        "fire_delay": 0.0,
        "animation_interval": 0.1,
        "clamp_animation": False,
        "overlay_offset_cells": [0.0, -0.5],
        "overlay_size_cells": [2.0, 4.0],
        "rest_frame": rg_lights[0],
        "fire_sequence": rg_lights,
        "glow_key": "railgun_proj_glow",
        "glow_size_cells": [2.0, 3.0],
        "glow_slide_y_cells": [1.1, -1.85],
        "recoil_px": 0.0,
        "rea_controllers": ["PartGraphics", "FixedWeapon", "RailgunProjectile", "BulletEmitter"],
    }

    # 14b) Railgun Accelerator (fixed chain module): sequential lights1..6 + OClights1..7 + shared sliding projectile_glow!
    pdir_acc = terran / "railgun_accelerator"
    rga_lights: list[str] = []
    for idx, fn in enumerate([f"lights{i}.png" for i in range(1, 7)]):
        im = _open_rgba(pdir_acc / fn, False)
        if im is not None:
            k = f"rg_acc_l{idx}"
            _add(k, im, 36)
            rga_lights.append(k)
    rga_oc: list[str] = []
    for idx, fn in enumerate(["OClights1.png", "OClights3.png", "OClights5.png", "OClights7.png"]):
        im = _open_rgba(pdir_acc / fn, False)
        if im is not None:
            cv = Image.new("RGBA", (128, 192), (0, 0, 0, 0))
            _paste_center(cv, _open_rgba(pdir_acc / f"lights{min(6, idx + 2)}.png", False), 64, 96)
            _paste_center(cv, im, 64, 96)
            k = f"rg_acc_oc{idx}"
            _add(k, cv, 36)
            rga_oc.append(k)
    specs["cosmoteer.railgun_accelerator"] = {
        "motion_mode": "railgun_charge_slide",
        "rotate_speed_deg": 0.0,
        "firing_arc_deg": 0.0,
        "fire_interval": 4.0,
        "fire_delay": 0.0,
        "animation_interval": 0.1,
        "clamp_animation": False,
        "overlay_offset_cells": [0.0, 0.0],
        "overlay_size_cells": [2.0, 3.0],
        "rest_frame": rga_lights[0],
        "charge_sequence": rga_lights,
        "fire_sequence": rga_lights,
        "overclock_sequence": rga_oc,
        "glow_key": "railgun_proj_glow",
        "glow_size_cells": [2.0, 3.0],
        "glow_slide_y_cells": [1.3, -1.4],
        "recoil_px": 0.0,
        "rea_controllers": ["PartGraphics", "RailgunProjectile", "PartValueAccumulator"],
    }

    # 14c) Railgun Loader (fixed breech module): sequential lights1..6 + animated breech doodads + sliding projectile_glow!
    pdir_ldr = terran / "railgun_loader"
    rgl_lights: list[str] = []
    for idx in range(1, 7):
        cv = Image.new("RGBA", (128, 192), (0, 0, 0, 0))
        _paste_center(cv, _open_rgba(pdir_ldr / f"doodads_on{idx}.png", False), 64, 128)
        _paste_center(cv, _open_rgba(pdir_ldr / f"lights{idx}.png", False), 64, 96)
        k = f"rg_load_l{idx - 1}"
        _add(k, cv, 36)
        rgl_lights.append(k)
    specs["cosmoteer.railgun_loader"] = {
        "motion_mode": "railgun_charge_slide",
        "rotate_speed_deg": 0.0,
        "firing_arc_deg": 0.0,
        "fire_interval": 4.0,
        "fire_delay": 0.0,
        "animation_interval": 0.1,
        "clamp_animation": False,
        "overlay_offset_cells": [0.0, 0.0],
        "overlay_size_cells": [2.0, 3.0],
        "rest_frame": rgl_lights[0],
        "charge_sequence": rgl_lights,
        "fire_sequence": rgl_lights,
        "glow_key": "railgun_proj_glow",
        "glow_size_cells": [2.0, 2.5],
        "glow_slide_y_cells": [0.8, -1.4],
        "recoil_px": 0.0,
        "rea_controllers": ["PartGraphics", "RailgunProjectile", "PartBurstTrigger"],
    }

    # 15) Missile Launcher + 5 Warhead-Specific Silo Motions (HE dual bay, EMP plasma orb, Nuke bay, Mine carousel, Thermal rack)
    pdir = terran / "missile_launcher"
    ml_dood: list[str] = []
    for idx, fn in enumerate(["doodads_on1.png", "doodads_on3.png", "doodads_on5.png", "doodads_on7.png"]):
        im = _open_rgba(pdir / fn, False)
        if im is not None:
            k = f"missile_dood{idx}"
            _add(k, im)
            ml_dood.append(k)
    ml_he: list[str] = []
    for idx, n_m in enumerate([4, 3, 2, 1, 0]):
        im = _open_rgba(pdir / "he" / f"missile_{n_m}.png", False)
        if im is not None:
            cv = Image.new("RGBA", (128, 192), (0, 0, 0, 0))
            _paste_center(cv, im, 32, 96)
            _paste_center(cv, im.transpose(Image.FLIP_LEFT_RIGHT), 96, 96)
            k = f"ml_he{idx}"
            _add(k, cv, 36)
            ml_he.append(k)
    ml_emp: list[str] = []
    for idx, fn in enumerate(["emp_sphere_lights1.png", "emp_sphere_lights3.png", "emp_sphere_lights5.png", "emp_sphere_lights7.png"]):
        im = _open_rgba(pdir / "emp" / fn, False)
        if im is not None:
            k = f"ml_emp{idx}"
            _add(k, im, 36)
            ml_emp.append(k)
    ml_nuke: list[str] = []
    for idx, fn in enumerate(["nuke0.png", "nuke3.png", "nuke6.png", "nuke9.png", "nuke12.png"]):
        im = _open_rgba(pdir / "nuke" / fn, False)
        if im is not None:
            k = f"ml_nuke{idx}"
            _add(k, im, 34)
            ml_nuke.append(k)
    ml_mine: list[str] = []
    for idx, fn in enumerate(["mine0.png", "mine6.png", "mine12.png", "mine18.png", "mine24.png"]):
        im = _open_rgba(pdir / "mine" / fn, False)
        if im is not None:
            k = f"ml_mine{idx}"
            _add(k, im, 36)
            ml_mine.append(k)
    ml_therm: list[str] = []
    for idx, fn in enumerate(["rack_heat1.png", "rack_heat3.png", "rack_heat5.png", "rack_heat7.png"]):
        im = _open_rgba(pdir / "thermal" / fn, False)
        if im is not None:
            cv = Image.new("RGBA", (128, 64), (0, 0, 0, 0))
            _paste_center(cv, im, 32, 32)
            _paste_center(cv, im.transpose(Image.FLIP_LEFT_RIGHT), 96, 32)
            k = f"ml_therm{idx}"
            _add(k, cv, 36)
            ml_therm.append(k)

    specs["cosmoteer.missile_launcher"] = {
        "motion_mode": "silo_launch",
        "rotate_speed_deg": 0.0,
        "firing_arc_deg": 25.0,
        "fire_interval": 2.4,
        "fire_delay": 0.0,
        "animation_interval": 0.12,
        "clamp_animation": False,
        "overlay_offset_cells": [0.0, 1.5],
        "overlay_size_cells": [2.0, 1.0],
        "rest_frame": ml_dood[0],
        "fire_sequence": ml_dood,
        "recoil_px": 2.0,
        "rea_controllers": ["PartGraphics", "FixedWeapon", "BulletEmitter", "PartBurstTrigger", "BulletTargetHoming"],
    }
    for m_id, m_int, seq, off_c, sz_c, ctrls in [
        ("cosmoteer.missile_launcher_he", 2.4, ml_he, [0.0, -0.5], [2.0, 3.0], ["PartGraphics", "FixedWeapon", "PartValueSprites", "BulletTargetHoming", "BulletAcceleration"]),
        ("cosmoteer.missile_launcher_emp", 2.8, ml_emp, [0.0, -0.5], [2.0, 2.0], ["PartGraphics", "FixedWeapon", "BulletTargetHoming", "ParticleLightningRenderer"]),
        ("cosmoteer.missile_launcher_nuke", 5.2, ml_nuke, [0.0, -0.5], [2.0, 3.0], ["PartGraphics", "FixedWeapon", "PartOpenCloseSprite", "BulletVolumeHit", "TwoColorParticleQuadRenderer"]),
        ("cosmoteer.missile_launcher_mine", 3.4, ml_mine, [0.0, -1.0], [2.0, 1.0], ["PartGraphics", "FixedWeapon", "BulletDeathByEnemyProximity", "BulletProximityAcceleration"]),
        ("cosmoteer.missile_launcher_thermal", 2.6, ml_therm, [0.0, -0.5], [2.0, 1.0], ["PartGraphics", "FixedWeapon", "BulletTargetHoming", "BulletVolumeHit"]),
    ]:
        specs[m_id] = {
            "motion_mode": "silo_launch",
            "rotate_speed_deg": 0.0,
            "firing_arc_deg": 25.0,
            "fire_interval": m_int,
            "fire_delay": 0.0,
            "animation_interval": 0.14,
            "clamp_animation": False,
            "overlay_offset_cells": off_c,
            "overlay_size_cells": sz_c,
            "rest_frame": seq[0],
            "fire_sequence": seq,
            "recoil_px": 2.0,
            "rea_controllers": ctrls,
        }

    # 16) Ion Beam Prism (rotating crystal + pulsing energy1..4 refractive core) & Manipulator Beam (roof_glows1..4)
    pdir_pr = terran / "ion_beam_prism"
    prism_im = _open_rgba(pdir_pr / "prism.png", True)
    pr_frames: list[str] = []
    for idx in range(1, 5):
        cv = Image.new("RGBA", (192, 192), (0, 0, 0, 0))
        _paste_center(cv, prism_im, 96, 96)
        _paste_center(cv, _open_rgba(pdir_pr / f"energy{idx}.png", False), 96, 96)
        k = f"ion_prism_e{idx - 1}"
        _add(k, cv, 38)
        pr_frames.append(k)
    specs["cosmoteer.ion_beam_prism"] = {
        "motion_mode": "beam_loop",
        "rotate_speed_deg": 60.0,
        "firing_arc_deg": 360.0,
        "fire_interval": 0.2,
        "fire_delay": 0.0,
        "animation_interval": 0.08,
        "clamp_animation": False,
        "rest_frame": pr_frames[0],
        "fire_sequence": pr_frames,
        "turret_scale_cells": [3.0, 3.0],
        "recoil_px": 0.0,
        "rea_controllers": ["TurretWeapon", "BeamEmitter", "BeamEmitterProxy", "Oscillator", "BeamEffect"],
    }

    pdir_man = terran / "manipulator_beam_emitter"
    man_frames: list[str] = []
    for idx in range(1, 5):
        im = _open_rgba(pdir_man / f"roof_glows{idx}.png", False)
        if im is not None:
            k = f"manip_g{idx - 1}"
            _add(k, im, 40)
            man_frames.append(k)
    specs["cosmoteer.manipulator_beam_emitter"] = {
        "motion_mode": "fixed_overlay_loop",
        "rotate_speed_deg": 360.0,
        "firing_arc_deg": 360.0,
        "fire_interval": 0.2,
        "fire_delay": 0.0,
        "animation_interval": 0.09,
        "clamp_animation": False,
        "overlay_offset_cells": [0.0, 0.0],
        "overlay_size_cells": [2.0, 2.0],
        "rest_frame": man_frames[0],
        "fire_sequence": man_frames,
        "recoil_px": 0.0,
        "rea_controllers": ["TurretWeapon", "BeamEmitter", "BeamEffect"],
    }

    return tiles, specs


def _shelf_pack(tiles: list[tuple[str, Image.Image]], max_w: int = 1536) -> tuple[Image.Image, dict[str, list[int]]]:
    pad = 2
    ordered = sorted(tiles, key=lambda t: (-t[1].height, -t[1].width, t[0]))
    x = pad
    y = pad
    row_h = 0
    placed: list[tuple[str, int, int, int, int, Image.Image]] = []
    for key, im in ordered:
        if x + im.width + pad > max_w:
            x = pad
            y += row_h + pad
            row_h = 0
        placed.append((key, x, y, im.width, im.height, im))
        x += im.width + pad
        row_h = max(row_h, im.height)
    h = max(16, y + row_h + pad)
    sheet = Image.new("RGBA", (max_w, h), (0, 0, 0, 0))
    rects: dict[str, list[int]] = {}
    for key, px, py, pw, ph, im in placed:
        sheet.paste(im, (px, py))
        rects[key] = [px, py, pw, ph]
    return sheet, rects


def _summarize_rea_motion_evidence(evidence_paths: list[Path]) -> dict[str, Any]:
    valid_paths = [p for p in evidence_paths if p is not None and p.is_file()]
    if not valid_paths:
        return {
            "tool": "morluto/rea",
            "package": "rea-agents@7.0.0",
            "evidence_ids": [],
            "evidence_id": "",
            "types_inspected": 0,
            "methods_inspected": 0,
            "call_edges": 0,
            "motion_keywords": [],
            "controllers": [],
        }
    evidence_ids: list[str] = []
    all_lits: set[str] = set()
    controllers_by_name: dict[str, dict[str, Any]] = {}
    total_methods = 0
    total_edges = 0
    for ep in valid_paths:
        raw = json.loads(ep.read_text(encoding="utf-8"))
        rec = (raw.get("evidence") or raw.get("records") or [raw])[0]
        eid = str(rec.get("evidence_id", ""))
        if eid:
            evidence_ids.append(eid)
        nr = rec.get("normalized_result") or {}
        methods = nr.get("methods") or []
        total_methods += len(methods)
        total_edges += len(nr.get("call_edges") or [])
        by_t: dict[str, list[dict[str, Any]]] = {}
        for m in methods:
            dt = str(m.get("declaring_type", ""))
            b = m.get("body") or {}
            by_t.setdefault(dt, []).append({
                "name": str(m.get("name", "")),
                "il_instructions": int(b.get("instruction_count", 0)),
                "il_sha256": str(b.get("il_sha256", ""))[:16],
            })
        for x in (nr.get("user_strings") or {}).get("literals", []):
            val = x.get("value", "") if isinstance(x, dict) else str(x)
            if val:
                all_lits.add(val)
        for ty in nr.get("types") or []:
            fn = str(ty.get("full_name", ""))
            ms = sorted(by_t.get(fn, []), key=lambda x: (-x["il_instructions"], x["name"]))[:6]
            controllers_by_name[fn] = {
                "full_name": fn,
                "method_count": len(by_t.get(fn, [])),
                "key_methods": ms,
            }
    controllers = [controllers_by_name[k] for k in sorted(controllers_by_name.keys())]
    return {
        "tool": "morluto/rea",
        "package": "rea-agents@7.0.0",
        "evidence_id": evidence_ids[0] if evidence_ids else "",
        "evidence_ids": evidence_ids,
        "types_inspected": len(controllers),
        "methods_inspected": total_methods,
        "call_edges": total_edges,
        "motion_keywords": sorted(all_lits),
        "controllers": controllers,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract authentic Cosmoteer weapon motions & bundled WebP frame atlas.")
    parser.add_argument("--cosmoteer-root", type=Path, default=DEFAULT_COSMOTEER)
    parser.add_argument("--evidence", type=Path, action="append", default=[], help="Path(s) to REA evidence JSON bundle(s)")
    parser.add_argument("--data-out", type=Path, default=DEFAULT_DATA_OUT)
    parser.add_argument("--bundled-dir", type=Path, default=DEFAULT_BUNDLED_DIR)
    args = parser.parse_args()

    data_root = ROOT / "extracted_assets" / "Data"
    if not data_root.is_dir():
        data_root = args.cosmoteer_root / "Data"
    if not data_root.is_dir():
        raise FileNotFoundError(f"Cosmoteer Data directory not found: {data_root}")

    tiles, specs = _build_motion_tiles_and_specs(data_root, cell_px=44)
    sheet, rects = _shelf_pack(tiles, max_w=1536)

    buf = io.BytesIO()
    sheet.save(buf, format="WEBP", quality=84, method=6)
    raw_webp = buf.getvalue()
    b64 = base64.b64encode(raw_webp).decode("ascii")

    args.bundled_dir.mkdir(parents=True, exist_ok=True)
    # Chunk into <= 520KB slices for clean Git tracking & fast Godot Web loads
    chunk_size = 520000
    chunk_names: list[str] = []
    for ci in range(0, len(b64), chunk_size):
        cname = f"weapon_motions_{len(chunk_names):02d}.txt"
        (args.bundled_dir / cname).write_text(b64[ci:ci + chunk_size] + "\n", encoding="ascii")
        chunk_names.append(cname)

    atlas_meta = {
        "version": 1,
        "format": "webp",
        "cell_px": 44,
        "width": sheet.width,
        "height": sheet.height,
        "frame_count": len(rects),
        "chunks": chunk_names,
        "frames": rects,
    }
    (args.bundled_dir / "weapon_motions.json").write_text(json.dumps(atlas_meta, indent=2) + "\n", encoding="utf-8")

    rea_summary = _summarize_rea_motion_evidence(args.evidence)
    manifest = {
        "schema_version": 1,
        "rea_motion_evidence": rea_summary,
        "atlas": {
            "meta_path": "assets/bundled/weapon_motions.json",
            "width": sheet.width,
            "height": sheet.height,
            "frame_count": len(rects),
            "webp_bytes": len(raw_webp),
        },
        "weapons": specs,
    }
    args.data_out.parent.mkdir(parents=True, exist_ok=True)
    args.data_out.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(
        f"WEAPON_MOTIONS_OK weapons={len(specs)} frames={len(rects)} "
        f"atlas={sheet.width}x{sheet.height} webp={len(raw_webp)/1024:.1f}KB chunks={len(chunk_names)}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
