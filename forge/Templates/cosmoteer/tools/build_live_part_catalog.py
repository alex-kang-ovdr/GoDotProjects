#!/usr/bin/env python3
"""
Cosmoteer (Forge-GameDev-Cosmoteer) — RAI-Art 방식 원작 파트 재현·복구 라이브 웹 카탈로그 빌더.

Reads LIVE SSOT game & extracted Cosmoteer data directly from forge/Templates/cosmoteer:
  - data/catalog.json (96 Terran parts, categories, sizes, resources, provenance, stats)
  - data/extracted_rules.json (part_specs, shots, resources)
  - data/dll_mechanics.json (v13 reverse-engineered weapon, shield, armor, thermal & overclock mechanics)
  - data/asset_index.json (source file mapping & zero-omission extraction stats)
  - ui/shipyard.gd (CORE Korean part names) + sim/combat_systems.gd (EXTRA_STATS & PAINT_LIVERIES)
  - assets/bundled/web_atlas.json + web_atlas_00..02.txt (restored cutaway, base, roof, 1:1 turret, warheads, doors, walls, resources)
  - assets/bundled/sfx/*.txt (17 authentic Cosmoteer WAV sound effects)
  - extracted_assets/Data/ships/terran/* (authentic Cosmoteer surface normal maps, _33/_66 damage sprites, and blueprints.png)

Outputs:
  - forge/Templates/cosmoteer/offline_catalog/atlases/{normal.webp, damage.webp, blueprint.webp, meta.bin}
  - forge/Templates/cosmoteer/offline_catalog/godot_preview/* (live Godot 4.7.2 WebGL2 preview export)
  - forge/Templates/cosmoteer/offline_catalog/index.html (self-contained live & offline web catalog)
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import os
import re
import subprocess
from pathlib import Path
from typing import Any

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "offline_catalog"
ATLAS_OUT_DIR = OUT_DIR / "atlases"
GODOT_PREVIEW_DIR = OUT_DIR / "godot_preview"
OUT_HTML = OUT_DIR / "index.html"
DEFAULT_COSMO_DATA = ROOT / "extracted_assets" / "Data"
FALLBACK_COSMO_DATA = Path(r"C:\Temp\Cosmoteer\Data")


def resolve_data_root() -> Path:
    if (DEFAULT_COSMO_DATA / "ships" / "terran").is_dir():
        return DEFAULT_COSMO_DATA
    if (FALLBACK_COSMO_DATA / "ships" / "terran").is_dir():
        return FALLBACK_COSMO_DATA
    return DEFAULT_COSMO_DATA


def decode_green_mask(img: Image.Image) -> Image.Image:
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


def parse_shipyard_ko_names() -> dict[str, str]:
    txt = (ROOT / "ui" / "shipyard.gd").read_text(encoding="utf-8")
    m = re.search(r"const\s+CORE\s*:=\s*\{(.*?)\n\}", txt, re.S)
    if not m:
        return {}
    return {k: v for k, v in re.findall(r'"(cosmoteer\.[^"]+)"\s*:\s*"([^"]+)"', m.group(1))}


def parse_combat_extra_stats() -> dict[str, dict[str, Any]]:
    txt = (ROOT / "sim" / "combat_systems.gd").read_text(encoding="utf-8")
    const_map = {k: v for k, v in re.findall(r'const\s+([A-Z0-9_]+)\s*:=\s*"(cosmoteer\.[^"]+)"', txt)}
    m = re.search(r"const\s+EXTRA_STATS\s*:=\s*\{(.*?)\n\}", txt, re.S)
    if not m:
        return {}
    block = m.group(1)
    out: dict[str, dict[str, Any]] = {}
    cur_id = ""
    cur_dict: dict[str, Any] = {}
    depth = 0
    for line in block.splitlines():
        s = line.strip()
        if not s or s.startswith("#"):
            continue
        if depth == 0:
            km = re.match(r'^([A-Z0-9_]+|\"cosmoteer\.[^\"]+\")\s*:\s*\{', s)
            if km:
                raw_k = km.group(1).strip('"')
                cur_id = const_map.get(raw_k, raw_k)
                cur_dict = {}
                depth = 1
        else:
            depth += s.count("{") - s.count("}")
            if depth <= 0:
                if cur_id:
                    out[cur_id] = cur_dict
                cur_id = ""
                depth = 0
            else:
                sm = re.match(r'^"([^"]+)"\s*:\s*"([^"]*)"', s)
                nm = re.match(r'^"([^"]+)"\s*:\s*(-?\d+(?:\.\d+)?)', s)
                if sm:
                    cur_dict[sm.group(1)] = sm.group(2)
                elif nm:
                    v = nm.group(2)
                    cur_dict[nm.group(1)] = float(v) if "." in v else int(v)
    return out


def shelf_pack(tiles: list[tuple[str, Image.Image]], max_w: int = 2048, bg: tuple[int, int, int, int] = (0, 0, 0, 0)) -> tuple[Image.Image, dict[str, list[int]]]:
    pad = 2
    x, y, row_h = pad, pad, 0
    ordered = sorted(tiles, key=lambda t: (-t[1].height, -t[1].width, t[0]))
    placements: list[tuple[str, int, int, int, int, Image.Image]] = []
    for key, img in ordered:
        if x + img.width + pad > max_w:
            x = pad
            y += row_h + pad
            row_h = 0
        placements.append((key, x, y, img.width, img.height, img))
        x += img.width + pad
        row_h = max(row_h, img.height)
    h = max(16, y + row_h + pad)
    sheet = Image.new("RGBA", (max_w, h), bg)
    rects: dict[str, list[int]] = {}
    for key, px, py, pw, ph, img in placements:
        sheet.paste(img, (px, py))
        rects[key] = [px, py, pw, ph]
    return sheet, rects


def pick_normal_file(pdir: Path, short: str, terran_root: Path) -> Path | None:
    cands = [
        "roof_normals.png", "structure_normals.png", "floor_straight_normals.png",
        "external_wall_normals.png", "turret_holder_normals.png", "normals.png",
        "armor_normals.png", "weapon_normals1-9.png", "barrel_normals1.png",
    ]
    for c in cands:
        if (pdir / c).is_file():
            return pdir / c
    if short == "conveyor" and (terran_root / "corridor" / "roof_normals.png").is_file():
        return terran_root / "corridor" / "roof_normals.png"
    hits = sorted([f for f in pdir.rglob("*normal*.png") if "_33" not in f.name and "_66" not in f.name])
    return hits[0] if hits else None


def build_damaged_sprite(pdir: Path, short: str, terran_root: Path, suffix: str, w_cells: int, h_cells: int, cell_px: int) -> Image.Image | None:
    """Composite authentic Cosmoteer _33.png / _66.png damaged layers at cell_px resolution."""
    gw, gh = w_cells * 64, h_cells * 64
    canvas = Image.new("RGBA", (gw, gh), (0, 0, 0, 0))
    has_any = False

    layer_cands = [
        (f"floor_straight_{suffix}.png", True),
        (f"floor_{suffix}.png", False),
        (f"armor_{suffix}.png", True),
        (f"structure_{suffix}.png", True),
        (f"turret_holder_{suffix}.png", True),
        (f"external_walls_{suffix}.png", True),
        (f"walls_{suffix}.png", False),
        (f"doodads_on1_{suffix}.png", False),
        (f"doodads_off_{suffix}.png", False),
        (f"reactor_{suffix}.png", False),
        (f"turret_floor_{suffix}.png", True),
        (f"turret_{suffix}.png", True),
        (f"turret_damage_{suffix}.png", False),
    ]
    if short == "conveyor":
        cf = terran_root / "corridor" / f"floor_{suffix}.png"
        cw = terran_root / "corridor" / f"walls_{suffix}.png"
        for cp in (cf, cw):
            if cp.is_file():
                im = Image.open(cp).convert("RGBA")
                canvas.alpha_composite(im, (0, 0))
                has_any = True
        cv = pdir / "conveyor1.png"
        if cv.is_file():
            canvas.alpha_composite(Image.open(cv).convert("RGBA"), (0, 0))

    for fname, dec in layer_cands:
        fp = pdir / fname
        if not fp.is_file():
            continue
        im = Image.open(fp).convert("RGBA")
        if dec:
            im = decode_green_mask(im)
        if im.size == (gw, gh):
            canvas.alpha_composite(im, (0, 0))
        else:
            ox = max(0, (gw - im.width) // 2)
            oy = 0 if ("holder" in fname or "external" in fname) else max(0, gh - im.height)
            tmp = Image.new("RGBA", (gw, gh), (0, 0, 0, 0))
            tmp.paste(im, (ox, oy))
            canvas.alpha_composite(tmp)
        has_any = True

    if not has_any:
        # Fallback to roof_33 / roof_66 if part has roof damage only
        rf = pdir / f"roof_{suffix}.png"
        if rf.is_file():
            im = decode_green_mask(Image.open(rf))
            ox = max(0, (gw - im.width) // 2)
            oy = max(0, gh - im.height)
            canvas.paste(im, (ox, oy))
            has_any = True

    if not has_any:
        return None
    tw, th = max(1, w_cells * cell_px), max(1, h_cells * cell_px)
    return canvas.resize((tw, th), Image.Resampling.LANCZOS)


def build_extended_atlases(catalog_parts: list[dict[str, Any]], data_root: Path, cell_px: int = 36) -> dict[str, Any]:
    terran_root = data_root / "ships" / "terran"
    normal_tiles: list[tuple[str, Image.Image]] = []
    damage_tiles: list[tuple[str, Image.Image]] = []
    bp_tiles: list[tuple[str, Image.Image]] = []

    flat_normal_color = (128, 128, 255, 255)

    for entry in catalog_parts:
        pid = entry["id"]
        short = pid.removeprefix("cosmoteer.")
        w_c, h_c = int(entry["size"][0]), int(entry["size"][1])
        tw, th = max(1, w_c * cell_px), max(1, h_c * cell_px)
        pdir = terran_root / short
        if not pdir.is_dir() and entry.get("source"):
            cand = data_root / Path(entry["source"]).parent
            if cand.is_dir():
                pdir = cand

        # 1) Normal map
        nf = pick_normal_file(pdir, short, terran_root) if pdir.is_dir() else None
        if nf is not None and nf.is_file():
            nim = Image.open(nf).convert("RGBA").resize((tw, th), Image.Resampling.LANCZOS)
            normal_tiles.append((pid, nim))

        # 2) _33 and _66 Damage sprites
        if pdir.is_dir():
            d33 = build_damaged_sprite(pdir, short, terran_root, "33", w_c, h_c, cell_px)
            d66 = build_damaged_sprite(pdir, short, terran_root, "66", w_c, h_c, cell_px)
            if d33 is not None:
                damage_tiles.append((f"33|{pid}", d33))
            if d66 is not None:
                damage_tiles.append((f"66|{pid}", d66))

        # 3) Blueprint schematic
        if pdir.is_dir():
            bp_cands = ["blueprints_straight.png", "blueprints.png", "blueprints_unconnected.png", "blueprints_connected.png", "blueprints_he.png", "blueprint.png"]
            bp_path = next((pdir / c for c in bp_cands if (pdir / c).is_file()), None)
            if bp_path is None:
                bp_globs = sorted(pdir.glob("*blueprint*.png"))
                bp_path = bp_globs[0] if bp_globs else None
            if bp_path is not None:
                bim = Image.open(bp_path).convert("RGBA")
                bw = max(1, int(round(bim.width * cell_px / 64.0)))
                bh = max(1, int(round(bim.height * cell_px / 64.0)))
                bp_tiles.append((pid, bim.resize((bw, bh), Image.Resampling.LANCZOS)))

    # Missile warhead blueprints + Door & Wall blueprints/normals
    ml_dir = terran_root / "missile_launcher"
    for wk in ("he", "emp", "nuke", "mine", "thermal"):
        bp_w = ml_dir / f"blueprints_{wk}.png"
        if bp_w.is_file():
            bim = Image.open(bp_w).convert("RGBA")
            bw = max(1, int(round(bim.width * cell_px / 64.0)))
            bh = max(1, int(round(bim.height * cell_px / 64.0)))
            bp_tiles.append((f"cosmoteer.missile_launcher_{wk}", bim.resize((bw, bh), Image.Resampling.LANCZOS)))

    door_bp = terran_root / "door" / "blueprints.png"
    if door_bp.is_file():
        bp_tiles.append(("cosmoteer.door", Image.open(door_bp).convert("RGBA").resize((cell_px, cell_px), Image.Resampling.LANCZOS)))
    wall_bp = terran_root / "walls" / "blueprints00.png"
    if wall_bp.is_file():
        bp_tiles.append(("cosmoteer.walls", Image.open(wall_bp).convert("RGBA").resize((cell_px, cell_px), Image.Resampling.LANCZOS)))
    wall_n = terran_root / "walls" / "external_normals00.png"
    if wall_n.is_file():
        normal_tiles.append(("cosmoteer.walls", Image.open(wall_n).convert("RGBA").resize((cell_px, cell_px), Image.Resampling.LANCZOS)))
    normal_tiles.append(("cosmoteer.door", Image.new("RGBA", (cell_px, cell_px), flat_normal_color)))

    n_sheet, n_rects = shelf_pack(normal_tiles, max_w=1536, bg=flat_normal_color)
    d_sheet, d_raw_rects = shelf_pack(damage_tiles, max_w=1536, bg=(0, 0, 0, 0))
    b_sheet, b_rects = shelf_pack(bp_tiles, max_w=1536, bg=(0, 0, 0, 0))

    dmg33_rects = {k.split("|", 1)[1]: v for k, v in d_raw_rects.items() if k.startswith("33|")}
    dmg66_rects = {k.split("|", 1)[1]: v for k, v in d_raw_rects.items() if k.startswith("66|")}

    ATLAS_OUT_DIR.mkdir(parents=True, exist_ok=True)
    uris: dict[str, str] = {}
    for name, sheet, q in (("normal", n_sheet, 82), ("damage", d_sheet, 82), ("blueprint", b_sheet, 84)):
        buf = io.BytesIO()
        sheet.save(buf, format="WEBP", quality=q, method=6)
        raw = buf.getvalue()
        (ATLAS_OUT_DIR / f"{name}.webp").write_bytes(raw)
        uris[name] = "data:image/webp;base64," + base64.b64encode(raw).decode("ascii")

    meta = {
        "cell_px": cell_px,
        "normals": n_rects,
        "dmg33": dmg33_rects,
        "dmg66": dmg66_rects,
        "blueprints": b_rects,
    }
    (ATLAS_OUT_DIR / "meta.bin").write_text(json.dumps(meta, separators=(",", ":")), encoding="utf-8")
    return {"meta": meta, "uris": uris}


def categorize_part(entry: dict[str, Any]) -> str:
    pid = entry["id"]
    cats = set(entry.get("categories") or [])
    grp = str(entry.get("group") or "")
    if "weapon" in cats or grp.startswith("Weapons") or pid in ("cosmoteer.ion_beam_prism", "cosmoteer.chaingun_magazine", "cosmoteer.railgun_accelerator", "cosmoteer.railgun_loader", "cosmoteer.tractor_beam_emitter", "cosmoteer.mining_laser_small", "cosmoteer.point_defense"):
        return "weapon"
    if "thruster" in cats or grp == "Flight" or "engine_room" in pid:
        return "flight"
    if "shield" in pid or "armor" in pid or "explosive_charge" in pid or grp == "Defenses":
        return "defense"
    if "reactor" in pid or "power_storage" in pid or "radiator" in pid or "heat_" in pid or "thermal_" in pid:
        return "power"
    if "crew" in pid or "control_room" in pid or "corridor" in cats or "airlock" in pid or "fire_extinguisher" in pid or "hyperdrive" in pid:
        return "crew"
    if "factory_" in pid or "storage_" in pid:
        return "factory"
    return "structure"


def infer_sfx_kind(pid: str) -> str:
    if "thruster_boost" in pid:
        return "thruster_boost"
    if "thruster_huge" in pid or "thruster_rocket" in pid:
        return "thruster_huge"
    if "thruster_large" in pid:
        return "thruster_large"
    if "thruster_med" in pid:
        return "thruster_med"
    if "thruster_small" in pid:
        return "thruster_small"
    if "engine_room" in pid:
        return "engine_room"
    if "laser_blaster_large" in pid:
        return "shot_heavy_laser"
    if "laser" in pid or "resonance" in pid:
        return "shot_laser"
    if "cannon_deck" in pid:
        return "shot_cannon_deck"
    if "cannon_large" in pid:
        return "shot_cannon_large"
    if "cannon_med" in pid:
        return "shot_cannon"
    if "missile" in pid:
        return "shot_missile"
    if "disruptor" in pid:
        return "shot_disruptor"
    if "ion_beam" in pid:
        return "shot_ion"
    if "railgun" in pid:
        return "shot_railgun"
    if "flak" in pid:
        return "shot_flak"
    if "chaingun" in pid:
        return "shot_chaingun"
    if "point_defense" in pid:
        return "intercept"
    if "shield" in pid:
        return "shield_hit"
    if "reactor" in pid:
        return "reactor_meltdown"
    if "fire" in pid or "thermal" in pid:
        return "fire_ignite"
    return "destroyed"


def weapon_tint_hex(pid: str) -> str:
    if "ion" in pid:
        return "#ff2038"
    if "resonance" in pid:
        return "#ff4a14"
    if "laser" in pid:
        return "#ff281e"
    if "disruptor" in pid:
        return "#d8ff24"
    if "tractor" in pid:
        return "#5ce8ff"
    if "manipulator" in pid:
        return "#48ffaa"
    if "mining" in pid:
        return "#ffbe3c"
    if "railgun" in pid:
        return "#62e8ff"
    return "#ff9248"


def parse_weapon_rigs() -> dict[str, dict[str, Any]]:
    rig_path = ROOT / "sim" / "weapon_rigs.gd"
    if not rig_path.is_file():
        return {}
    txt = rig_path.read_text(encoding="utf-8")
    m = re.search(r"const\s+RIGS\s*:=\s*\{(.*?)\n\}", txt, re.S)
    if not m:
        return {}
    out: dict[str, dict[str, Any]] = {}
    cur_id = ""
    cur: dict[str, Any] = {}
    for raw_line in m.group(1).splitlines():
        s = raw_line.strip()
        if not s or s.startswith("#"):
            continue
        km = re.match(r'^"(cosmoteer\.[^"]+)"\s*:\s*\{', s)
        if km:
            cur_id = km.group(1)
            cur = {}
            continue
        if cur_id and s.startswith("},"):
            out[cur_id] = cur
            cur_id = ""
            continue
        if not cur_id:
            continue
        vm = re.match(r'^"([^"]+)"\s*:\s*Vector2\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)', s)
        if vm:
            cur[vm.group(1)] = [float(vm.group(2)), float(vm.group(3))]
            continue
        am = re.match(r'^"muzzles"\s*:\s*\[(.*)\]', s)
        if am:
            cur["muzzles"] = [
                [float(a), float(b)]
                for a, b in re.findall(r"Vector2\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)", am.group(1))
            ]
            continue
        bm = re.match(r'^"([^"]+)"\s*:\s*(true|false)', s)
        if bm:
            cur[bm.group(1)] = bm.group(2) == "true"
            continue
        sm = re.match(r'^"([^"]+)"\s*:\s*"([^"]*)"', s)
        if sm:
            cur[sm.group(1)] = sm.group(2)
    return out


def parse_thruster_rigs() -> dict[str, dict[str, Any]]:
    rig_path = ROOT / "sim" / "weapon_rigs.gd"
    if not rig_path.is_file():
        return {}
    txt = rig_path.read_text(encoding="utf-8")
    m = re.search(r"const\s+THRUSTER_RIGS\s*:=\s*\{(.*?)\n\}", txt, re.S)
    if not m:
        return {}
    out: dict[str, dict[str, Any]] = {}
    cur_id = ""
    cur: dict[str, Any] = {}
    for raw_line in m.group(1).splitlines():
        s = raw_line.strip()
        if not s or s.startswith("#"):
            continue
        km = re.match(r'^"(cosmoteer\.[^"]+)"\s*:\s*\{', s)
        if km:
            cur_id = km.group(1)
            cur = {}
            continue
        if cur_id and s.startswith("},"):
            out[cur_id] = cur
            cur_id = ""
            continue
        if not cur_id:
            continue
        nm = re.match(r'^"nozzles"\s*:\s*\[(.*)\]', s)
        if nm:
            cur["nozzles"] = [
                [float(a), float(b), float(c), float(d)]
                for a, b, c, d in re.findall(
                    r"Vector4\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)",
                    nm.group(1),
                )
            ]
            continue
        vm = re.match(r'^"([^"]+)"\s*:\s*Vector2\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)', s)
        if vm:
            cur[vm.group(1)] = [float(vm.group(2)), float(vm.group(3))]
            continue
        fm = re.match(r'^"([^"]+)"\s*:\s*(-?\d+(?:\.\d+)?)', s)
        if fm:
            cur[fm.group(1)] = float(fm.group(2))
            continue
        sm = re.match(r'^"([^"]+)"\s*:\s*"([^"]*)"', s)
        if sm:
            cur[sm.group(1)] = sm.group(2)
    return out


def build_catalog_payload(data_root: Path) -> dict[str, Any]:
    cat_doc = json.loads((ROOT / "data" / "catalog.json").read_text(encoding="utf-8"))
    rules_doc = json.loads((ROOT / "data" / "extracted_rules.json").read_text(encoding="utf-8"))
    dll_doc = json.loads((ROOT / "data" / "dll_mechanics.json").read_text(encoding="utf-8"))
    idx_doc = json.loads((ROOT / "data" / "asset_index.json").read_text(encoding="utf-8"))
    motions_path = ROOT / "data" / "weapon_motions.json"
    motions_doc = json.loads(motions_path.read_text(encoding="utf-8")) if motions_path.is_file() else {}
    weapon_motions = motions_doc.get("weapons") or {}
    shader_cat_path = ROOT / "data" / "shader_catalog.json"
    shader_cat_doc = json.loads(shader_cat_path.read_text(encoding="utf-8")) if shader_cat_path.is_file() else {}
    ko_names = parse_shipyard_ko_names()
    extra_stats = parse_combat_extra_stats()
    weapon_rigs = parse_weapon_rigs()
    thruster_rigs = parse_thruster_rigs()

    bundled_dir = ROOT / "assets" / "bundled"
    atlas_meta = json.loads((bundled_dir / "web_atlas.json").read_text(encoding="utf-8"))
    b64_chunks = [(bundled_dir / c).read_text(encoding="ascii").strip() for c in atlas_meta["chunks"]]
    main_atlas_uri = f"data:image/{atlas_meta.get('format', 'webp')};base64," + "".join(b64_chunks)

    sfx_uris: dict[str, str] = {}
    sfx_dir = bundled_dir / "sfx"
    if sfx_dir.is_dir():
        for txt_f in sorted(sfx_dir.glob("*.txt")):
            sfx_uris[txt_f.stem] = "data:audio/wav;base64," + txt_f.read_text(encoding="ascii").strip()

    ext_atlases = build_extended_atlases(cat_doc["parts"], data_root, cell_px=36)
    ext_meta = ext_atlases["meta"]
    part_specs_by_id = rules_doc.get("part_specs", {})
    oc_parts = set((dll_doc.get("overclock_profiles") or {}).keys())

    parts_out: list[dict[str, Any]] = []
    for entry in cat_doc["parts"]:
        pid = entry["id"]
        short = pid.removeprefix("cosmoteer.")
        w_c, h_c = int(entry["size"][0]), int(entry["size"][1])
        ko_label = ko_names.get(pid, short.replace("_", " ").title())
        en_label = str(entry.get("name_key", short)).split("/")[-1]
        cat_key = categorize_part(entry)

        merged_stats: dict[str, Any] = {}
        merged_stats.update(part_specs_by_id.get(pid, {}))
        merged_stats.update(entry.get("stats") or {})
        merged_stats.update(extra_stats.get(pid, {}))

        rects = atlas_meta["parts"].get(pid, {})
        has_turret = "turret" in rects
        has_overclock = (
            pid in oc_parts
            or cat_key in ("weapon", "flight")
            or "reactor" in pid
            or "shield" in pid
            or "tractor" in pid
            or "point_defense" in pid
        )

        max_hp = int(entry.get("max_health") or merged_stats.get("max_health") or 1000)
        density = float(entry.get("density") or 1.0)
        mass_t = round(float(entry.get("mass") or (w_c * h_c * density)), 2)
        crew_req = int(merged_stats.get("crew_required") or merged_stats.get("crew_supplied") or 0)
        bat_cap = int(merged_stats.get("battery_capacity") or merged_stats.get("power_capacity") or 0)
        cmd_cost = int(merged_stats.get("command_cost") or (1 if cat_key in ("weapon", "flight", "defense") else 0))
        thrust = float(merged_stats.get("thruster_force") or merged_stats.get("thrust") or (400 * w_c * h_c if cat_key == "flight" and "thruster" in pid else 0))
        shield_hp = int(merged_stats.get("shield_hp") or (15000 if "shield_gen_small" in pid else (45000 if "shield_gen_large" in pid else 0)))

        weapon_block = None
        if cat_key == "weapon" and (merged_stats.get("damage") or merged_stats.get("range") or "railgun_launcher" in pid or "missile_launcher" in pid or "ion_beam_emitter" in pid or "resonance" in pid or "chaingun" in pid or "flak" in pid or "cannon" in pid or "laser" in pid or "disruptor" in pid or "mining" in pid or "point_defense" in pid or "tractor" in pid):
            dmg = float(merged_stats.get("damage") or (2400 if "cannon_deck" in pid else (3200 if "railgun" in pid else (1800 if "missile" in pid else (950 if "ion" in pid else (1100 if "resonance" in pid else (420 if "chaingun" in pid else (360 if "flak" in pid else (120 if "point_defense" in pid else (320 if "mining" in pid else 500))))))))))
            cd = float(merged_stats.get("fire_interval") or (2.2 if "cannon_deck" in pid else (3.0 if "railgun" in pid else (2.4 if "missile" in pid else (0.25 if "ion" in pid or "resonance" in pid or "mining" in pid or "tractor" in pid else (0.14 if "chaingun" in pid else (0.35 if "flak" in pid else (0.22 if "point_defense" in pid else 0.85))))))))
            rng = float(merged_stats.get("range") or (600 if "railgun" in pid or "tractor" in pid else (360 if "missile" in pid else (300 if "ion" in pid or "resonance" in pid else (150 if "point_defense" in pid or "mining" in pid else 240)))))
            spd = float(merged_stats.get("projectile_speed") or (900 if "ion" in pid or "resonance" in pid or "mining" in pid or "tractor" in pid else (680 if "railgun" in pid else 360)))
            arc = float(merged_stats.get("firing_arc_deg") or (180 if has_turret else 18))
            pen = float(merged_stats.get("pierce") or (12 if "railgun" in pid else (4 if "cannon_large" in pid or "cannon_deck" in pid else 0)))
            heat_shot = float(merged_stats.get("heat_per_shot") or round(dmg * 0.04, 1))
            rig_info = weapon_rigs.get(pid)
            weapon_block = {
                "damage": dmg,
                "cooldown": round(cd, 3),
                "range": rng,
                "speed": spd,
                "firing_arc_deg": arc,
                "penetration": pen,
                "heat": heat_shot,
                "color": str(rig_info.get("glow")) if rig_info and rig_info.get("glow") else weapon_tint_hex(pid),
            }

        src_rec = idx_doc.get("part_sprites", {}).get(pid, {})
        parts_out.append({
            "id": pid,
            "short_id": short,
            "item_type": "part",
            "sprite_key": "",
            "label": ko_label,
            "en_label": en_label,
            "category": cat_key,
            "group": str(entry.get("group") or "Terran"),
            "size": [w_c, h_c],
            "size_label": f"{w_c}×{h_c}",
            "source_rules": str(entry.get("source") or ""),
            "resources": entry.get("resources") or {},
            "categories": entry.get("categories") or [],
            "rects": rects,
            "normal_rect": ext_meta["normals"].get(pid),
            "dmg33_rect": ext_meta["dmg33"].get(pid),
            "dmg66_rect": ext_meta["dmg66"].get(pid),
            "bp_rect": ext_meta["blueprints"].get(pid),
            "has_turret": has_turret,
            "has_overclock": has_overclock,
            "sfx": infer_sfx_kind(pid),
            "rig": weapon_rigs.get(pid),
            "motion": weapon_motions.get(pid),
            "thruster_rig": thruster_rigs.get(pid),
            "verification": {
                "cutaway": "cutaway" in rects,
                "roof": "roof" in rects,
                "turret": has_turret,
                "blueprint": pid in ext_meta["blueprints"],
                "normal": pid in ext_meta["normals"],
                "damage_33_66": (pid in ext_meta["dmg33"]) or (pid in ext_meta["dmg66"]),
                "source_layers": [k for k in ("icon", "floor", "roof", "walls", "ext_walls", "doodad", "glow", "roof_glow", "turret", "blueprint") if k in src_rec],
            },
            "stats": {
                "max_health": max_hp,
                "mass": mass_t,
                "crew": crew_req,
                "battery_capacity": bat_cap,
                "command_cost": cmd_cost,
                "thrust": thrust,
                "shield_hp": shield_hp,
                "bump_strength": 1.15,
                "light_intensity": 0.95,
            },
            "weapon": weapon_block,
        })

    # Add 5 authentic Cosmoteer Missile Launcher Munition Variants (HE, EMP, Nuke, Mine, Thermal)
    base_ml = next((p for p in parts_out if p["id"] == "cosmoteer.missile_launcher"), None)
    warheads = [
        ("he", "미사일 발사기 · 고폭탄 (HE)", "MissileLauncherHE", "missile_icon_he", 1800, 2.4, 360, "#ff9248", {"steel": 40, "coil": 16, "missile_part_he": 4}),
        ("emp", "미사일 발사기 · EMP 탄두", "MissileLauncherEMP", "missile_icon_emp", 950, 2.8, 420, "#62d8ff", {"steel": 40, "coil": 16, "missile_part_emp": 4}),
        ("nuke", "미사일 발사기 · 핵탄두 (Nuke)", "MissileLauncherNuke", "missile_icon_nuke", 6800, 5.2, 340, "#ffd85c", {"steel": 40, "coil2": 8, "missile_part_nuke": 4}),
        ("mine", "미사일 발사기 · 근접 기뢰 (Mine)", "MissileLauncherMine", "missile_icon_mine", 2600, 3.4, 220, "#ff6e66", {"steel": 40, "coil": 16, "mine_part": 4}),
        ("thermal", "미사일 발사기 · 열탄두 (Thermal)", "MissileLauncherThermal", "missile_icon_thermal", 1400, 2.6, 380, "#ff5e3a", {"steel": 40, "coil2": 6, "missile_part_thermal": 4}),
    ]
    for wk, w_ko, w_en, skey, wdmg, wcd, wrng, wcol, wres in warheads:
        vid = f"cosmoteer.missile_launcher_{wk}"
        srect = atlas_meta["sprites"].get(skey)
        parts_out.append({
            "id": vid,
            "short_id": f"missile_launcher/{wk}",
            "item_type": "missile_variant",
            "sprite_key": skey,
            "label": w_ko,
            "en_label": w_en,
            "category": "variant",
            "group": "WeaponsMissileVariant",
            "size": [2, 4],
            "size_label": "2×4",
            "source_rules": f"ships/terran/missile_launcher/{wk}/missile_launcher_{wk}.rules",
            "resources": wres,
            "categories": ["weapon", "missile_variant"],
            "rects": {
                "cutaway": srect or (base_ml["rects"].get("cutaway") if base_ml else None),
                "roof": base_ml["rects"].get("roof") if base_ml else None,
            },
            "normal_rect": ext_meta["normals"].get("cosmoteer.missile_launcher"),
            "dmg33_rect": ext_meta["dmg33"].get("cosmoteer.missile_launcher"),
            "dmg66_rect": ext_meta["dmg66"].get("cosmoteer.missile_launcher"),
            "bp_rect": ext_meta["blueprints"].get(vid) or ext_meta["blueprints"].get("cosmoteer.missile_launcher"),
            "has_turret": False,
            "has_overclock": True,
            "sfx": "shot_missile",
            "rig": weapon_rigs.get(vid),
            "motion": weapon_motions.get(vid),
            "verification": {
                "cutaway": bool(srect),
                "roof": True,
                "turret": False,
                "blueprint": vid in ext_meta["blueprints"],
                "normal": True,
                "damage_33_66": True,
                "source_layers": [f"{wk}/icon_{wk}.png", f"blueprints_{wk}.png", "roof.png"],
            },
            "stats": {
                "max_health": 6000,
                "mass": 8.0,
                "crew": 2,
                "battery_capacity": 0,
                "command_cost": 1,
                "thrust": 0.0,
                "shield_hp": 0,
                "bump_strength": 1.15,
                "light_intensity": 0.95,
            },
            "weapon": {
                "damage": float(wdmg),
                "cooldown": float(wcd),
                "range": float(wrng),
                "speed": 280.0,
                "firing_arc_deg": 25.0,
                "penetration": 0.0,
                "heat": 45.0,
                "color": wcol,
            },
        })

    # Add Original Cosmoteer Door & Hull/Corridor Wall Blend
    parts_out.append({
        "id": "cosmoteer.door",
        "short_id": "door",
        "item_type": "door",
        "sprite_key": "door_closed",
        "label": "원작 격실 해치 도어 (개폐)",
        "en_label": "TerranCrewDoor",
        "category": "variant",
        "group": "Doors",
        "size": [1, 1],
        "size_label": "1×1 Edge",
        "source_rules": "ships/terran/door/door.rules",
        "resources": {"steel": 1, "coil": 1},
        "categories": ["door", "crew_access"],
        "rects": {
            "cutaway": atlas_meta["sprites"].get("door_closed"),
            "roof": atlas_meta["sprites"].get("door_open"),
        },
        "door_rects": {
            "closed": atlas_meta["sprites"].get("door_closed"),
            "open": atlas_meta["sprites"].get("door_open"),
        },
        "normal_rect": ext_meta["normals"].get("cosmoteer.door"),
        "dmg33_rect": None,
        "dmg66_rect": None,
        "bp_rect": ext_meta["blueprints"].get("cosmoteer.door"),
        "has_turret": False,
        "has_overclock": False,
        "sfx": "intercept",
        "verification": {
            "cutaway": True, "roof": True, "turret": False, "blueprint": True,
            "normal": True, "damage_33_66": False,
            "source_layers": ["door1.png (밀폐)", "door12.png (개방)", "blueprints.png"],
        },
        "stats": {
            "max_health": 1000, "mass": 0.25, "crew": 0, "battery_capacity": 0,
            "command_cost": 0, "thrust": 0.0, "shield_hp": 0,
            "bump_strength": 1.0, "light_intensity": 0.95,
        },
        "weapon": None,
    })

    parts_out.append({
        "id": "cosmoteer.walls",
        "short_id": "walls",
        "item_type": "wall",
        "sprite_key": "wall_int",
        "label": "원작 선체 내벽 · 외벽 블렌드",
        "en_label": "TerranBlendWalls",
        "category": "variant",
        "group": "Walls",
        "size": [1, 1],
        "size_label": "1×1 Blend",
        "source_rules": "ships/terran/walls/walls.rules",
        "resources": {"steel": 2},
        "categories": ["wall", "external_wall"],
        "rects": {
            "cutaway": atlas_meta["sprites"].get("wall_int"),
            "roof": atlas_meta["sprites"].get("wall_ext"),
        },
        "normal_rect": ext_meta["normals"].get("cosmoteer.walls"),
        "dmg33_rect": None,
        "dmg66_rect": None,
        "bp_rect": ext_meta["blueprints"].get("cosmoteer.walls"),
        "has_turret": False,
        "has_overclock": False,
        "sfx": "destroyed",
        "verification": {
            "cutaway": True, "roof": True, "turret": False, "blueprint": True,
            "normal": True, "damage_33_66": True,
            "source_layers": ["wall00.png", "external00.png", "external_normals00.png", "blueprints00.png"],
        },
        "stats": {
            "max_health": 1500, "mass": 0.5, "crew": 0, "battery_capacity": 0,
            "command_cost": 0, "thrust": 0.0, "shield_hp": 0,
            "bump_strength": 1.25, "light_intensity": 0.95,
        },
        "weapon": None,
    })

    resource_icons = {
        k.removeprefix("res_"): v
        for k, v in atlas_meta.get("sprites", {}).items()
        if k.startswith("res_")
    }
    vfx_sprites = {
        k: v
        for k, v in atlas_meta.get("sprites", {}).items()
        if not k.startswith("res_")
    }

    return {
        "schema_version": 1,
        "cell_px": atlas_meta.get("cell_px", 44),
        "ext_cell_px": ext_meta["cell_px"],
        "extraction_summary": idx_doc.get("summary", {}),
        "dll_version": dll_doc.get("version", 13),
        "rea_summary": {
            "shader_count": int((shader_cat_doc.get("summary") or {}).get("restored_gdshaders", 15)),
            "hlsl_source_count": int((shader_cat_doc.get("summary") or {}).get("covered_original_sources", 44)),
            "motion_frame_count": int((motions_doc.get("atlas") or {}).get("frame_count", 107)),
            "motion_weapon_count": len(weapon_motions),
            "motion_controller_count": int((motions_doc.get("rea_motion_evidence") or {}).get("types_inspected", 15)),
        },
        "atlas_uri": main_atlas_uri,
        "normal_atlas_uri": ext_atlases["uris"]["normal"],
        "damage_atlas_uri": ext_atlases["uris"]["damage"],
        "blueprint_atlas_uri": ext_atlases["uris"]["blueprint"],
        "resource_icons": resource_icons,
        "vfx_sprites": vfx_sprites,
        "sfx_uris": sfx_uris,
        "parts": parts_out,
    }


HTML_TEMPLATE = r"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%23081422' stroke='%236ef2ff' stroke-width='2'/%3E%3Cpath d='M16 4l9 19-9-4-9 4z' fill='%23ffd175'/%3E%3C/svg%3E" />
<title>Cosmoteer · 원작 파트 재현·복구 에셋 라이브 카탈로그</title>
<style>
  :root {
    color-scheme: dark;
    --bg: #050b14;
    --panel: #0a1524;
    --card: #0d1a2c;
    --edge: #245778;
    --edge-hi: #6ef2ff;
    --text: #e6f4ff;
    --soft: #97bdd4;
    --gold: #ffd175;
    --green: #74f2ce;
    --red: #ff6e66;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: system-ui, -apple-system, 'Malgun Gothic', 'Segoe UI', sans-serif;
    background: var(--bg);
    color: var(--text);
    min-height: 100vh;
    display: flex;
    flex-direction: column;
  }
  header.topbar {
    position: sticky;
    top: 0;
    z-index: 30;
    background: rgba(6, 13, 24, 0.96);
    border-bottom: 1px solid var(--edge);
    padding: 11px 16px;
    backdrop-filter: blur(8px);
  }
  .top-row {
    max-width: 1720px;
    margin: 0 auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .brand h1 { margin: 0; font-size: 18.5px; color: var(--gold); }
  .brand .sub { margin: 3px 0 0; font-size: 12px; color: var(--soft); }
  .actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .search-box {
    background: #07111e;
    border: 1px solid var(--edge);
    color: var(--text);
    border-radius: 8px;
    padding: 7px 11px;
    font-size: 13px;
    min-width: 220px;
    outline: none;
  }
  .search-box:focus { border-color: var(--edge-hi); }
  .btn {
    background: #102136;
    color: var(--text);
    border: 1px solid var(--edge);
    border-radius: 8px;
    padding: 7px 11px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: 0.12s;
    text-decoration: none;
  }
  .btn:hover { border-color: var(--edge-hi); background: #152c47; }
  .btn.accent { background: #113837; border-color: var(--green); color: var(--green); }
  .btn.gold { background: #302510; border-color: var(--gold); color: var(--gold); }
  .btn.danger { background: #321318; border-color: var(--red); color: #ffb3ad; }
  .style-bar {
    max-width: 1720px; margin: 7px auto 0; display: flex; flex-wrap: wrap;
    align-items: center; gap: 5px; padding-top: 6px; border-top: 1px solid rgba(36, 87, 120, 0.42);
  }
  .style-bar-lbl { font-size: 11.5px; color: var(--soft); font-weight: 700; margin-right: 3px; }
  .style-pill {
    background: #0a1829; border: 1px solid #245374; color: #b7d8eb; border-radius: 7px;
    padding: 4px 9px; font-size: 11.5px; font-weight: 600; cursor: pointer; transition: 0.12s;
  }
  .style-pill:hover { border-color: var(--edge-hi); color: #fff; }
  .style-pill.active { background: #143b49; border-color: var(--gold); color: var(--gold); }
  .style-pill.dmg-active { background: #3b171b; border-color: var(--red); color: #ffb3ad; }
  .style-sep { width: 1px; height: 18px; background: #214e6d; margin: 0 5px; }
  .zoom-slider { width: 120px; accent-color: var(--edge-hi); cursor: pointer; }
  .zoom-val {
    font-size: 11.5px; font-weight: 700; color: var(--green);
    font-family: ui-monospace, Consolas, monospace; min-width: 42px; text-align: center;
  }
  .ratio-tag {
    font-size: 11px; color: #74f2ce; background: rgba(17, 56, 55, 0.72);
    border: 1px solid rgba(116, 242, 206, 0.35); border-radius: 6px; padding: 2px 7px; font-weight: 600;
  }
  .tabs {
    max-width: 1720px;
    margin: 8px auto 0;
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .tab {
    background: #0b1829;
    border: 1px solid #1d4460;
    color: var(--soft);
    border-radius: 8px;
    padding: 5px 10px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .tab.active {
    background: #123847;
    border-color: var(--edge-hi);
    color: #fff;
  }
  .main-layout {
    max-width: 1720px;
    width: 100%;
    margin: 0 auto;
    padding: 14px 16px 26px;
    display: grid;
    grid-template-columns: minmax(0, 1fr) 456px;
    gap: 16px;
    align-items: start;
  }
  @media (max-width: 1100px) {
    .main-layout { grid-template-columns: 1fr; }
    .inspector { position: static !important; max-height: none !important; }
  }
  @media (max-width: 768px) {
    header.topbar { position: static; }
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--card-min, 196px)), 1fr));
    gap: 10px;
  }
  .card {
    background: var(--card);
    border: 1px solid #1d435f;
    border-radius: 10px;
    overflow: hidden;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    transition: border-color 0.12s, transform 0.1s;
    position: relative;
  }
  .card:hover { border-color: #4fb8dc; }
  .card.selected { border-color: var(--gold); box-shadow: 0 0 0 1px var(--gold); background: #11243a; }
  .thumb-wrap {
    height: var(--thumb-h, 128px);
    background: radial-gradient(circle at 50% 45%, #122438 0%, #060e19 84%);
    display: flex;
    align-items: center;
    justify-content: center;
    position: relative;
    overflow: hidden;
    border-bottom: 1px solid #17344a;
  }
  .thumb-wrap canvas { width: 100%; height: 100%; display: block; }
  .badge-tl {
    position: absolute; top: 6px; left: 6px;
    font-size: 10px; font-weight: 700;
    padding: 2px 6px; border-radius: 5px;
    background: rgba(6,13,24,0.86); border: 1px solid #2b6487; color: #9ad8f4;
  }
  .badge-tr {
    position: absolute; top: 6px; right: 6px;
    font-size: 10px; font-weight: 700;
    padding: 2px 6px; border-radius: 5px;
    background: rgba(6,13,24,0.88); border: 1px solid #3c5468; color: var(--green);
  }
  .badge-tur {
    position: absolute; bottom: 5px; left: 6px;
    font-size: 9.5px; font-weight: 700;
    padding: 1px 5px; border-radius: 4px;
    background: rgba(18, 54, 68, 0.9); border: 1px solid #48b8dc; color: #b5efff;
  }
  .badge-mod {
    position: absolute; bottom: 5px; right: 6px;
    font-size: 10px; font-weight: 800;
    padding: 1px 5px; border-radius: 4px;
    background: #3a2a0b; border: 1px solid var(--gold); color: var(--gold);
  }
  .card-body { padding: 8px 10px; display: flex; flex-direction: column; gap: 3px; }
  .card-title { font-size: 13px; font-weight: 700; color: #eff8ff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .card-sub { font-size: 11px; color: var(--soft); font-family: ui-monospace, Consolas, monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .card-stats { font-size: 11px; color: var(--green); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  .inspector {
    position: sticky;
    top: 196px;
    max-height: calc(100vh - 208px);
    overflow-y: auto;
    background: var(--panel);
    border: 1px solid var(--edge);
    border-radius: 12px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 11px;
  }
  .inspector > * { flex-shrink: 0; }
  .insp-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
  .insp-head h2 { margin: 0; font-size: 16.5px; color: var(--gold); }
  .insp-id { font-size: 11.5px; color: var(--soft); font-family: ui-monospace, Consolas, monospace; margin-top: 2px; }
  .preview-box {
    background: #040a13;
    border: 1px solid #265c7e;
    border-radius: 10px;
    overflow: hidden;
  }
  .godot-bar {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 5px; padding: 6px 8px; background: #071323; border-bottom: 1px solid #1a3d57;
  }
  .godot-bar-group { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
  .pill {
    background: #0d1e33; color: var(--soft); border: 1px solid #235070;
    border-radius: 6px; padding: 4px 8px; font-size: 11px; font-weight: 600; cursor: pointer;
  }
  .pill:hover { border-color: var(--edge-hi); color: #fff; }
  .pill.active { background: #143f48; border-color: var(--green); color: var(--green); }
  .pill.godot-on { background: #123c36; border-color: var(--green); color: var(--green); }
  .pill.light-fire { background: #3b1e0e; border-color: #ff8e3c; color: #ffd175; }
  .pill.light-alarm { background: #3b1218; border-color: #ff545c; color: #ffb3b8; }
  .pill.oc-on { background: #3d2208; border-color: #ffa63b; color: #ffd98e; }
  .preview-stage { position: relative; width: 100%; height: 304px; background: #040a13; overflow: hidden; }
  .preview-stage canvas { width: 100%; height: 100%; display: block; cursor: crosshair; }
  .godot-frame {
    position: absolute; inset: 0; width: 100%; height: 100%; border: 0;
    background: #040a13; opacity: 0; pointer-events: none; transition: opacity 0.2s; z-index: 4;
  }
  .godot-frame.visible { opacity: 1; pointer-events: auto; }
  .godot-status-pill {
    position: absolute; top: 8px; right: 8px; z-index: 6; pointer-events: none;
    font-size: 10.5px; font-weight: 700; font-family: ui-monospace, Consolas, monospace;
    padding: 3px 8px; border-radius: 6px; background: rgba(6, 15, 28, 0.88);
    border: 1px solid #286485; color: #74f2ce;
  }
  .godot-hint {
    position: absolute; left: 8px; bottom: 6px; z-index: 6; pointer-events: none;
    font-size: 10px; color: rgba(175, 214, 236, 0.84); background: rgba(4, 10, 19, 0.76);
    padding: 2px 7px; border-radius: 5px;
  }
  .preview-bar {
    display: flex; flex-wrap: wrap; gap: 4px; padding: 7px 8px;
    background: #081322; border-top: 1px solid #1a3d57;
  }
  .state-bar {
    display: flex; flex-direction: column; gap: 6px; padding: 8px 9px;
    background: #06101d; border-top: 1px solid #1a3d57;
  }
  .state-bar-head {
    display: flex; align-items: center; justify-content: space-between; gap: 6px;
    font-size: 11px; color: var(--soft); font-weight: 700;
  }
  .state-live-tag {
    font-family: ui-monospace, Consolas, monospace; font-size: 10.5px; font-weight: 800;
    padding: 2px 7px; border-radius: 5px; background: #102a3d; color: var(--edge-hi);
    border: 1px solid #266080;
  }
  .state-live-tag.fire { background: #3b1c0e; color: #ffbe66; border-color: #ff8438; }
  .state-live-tag.dmg { background: #38161a; color: #ff8c7a; border-color: #d44d4d; }
  .state-live-tag.off { background: #1b222c; color: #8c9dad; border-color: #415163; }
  .state-pills { display: flex; flex-wrap: wrap; gap: 4px; }
  .state-pills .pill.auto-on { background: #2d1e42; border-color: #c692ff; color: #e2c2ff; }
  .state-pills .pill.fire-btn { background: #3a1c10; border-color: #ff9248; color: #ffd175; }
  .state-hp-row {
    display: grid; grid-template-columns: 62px 1fr 48px; gap: 6px; align-items: center;
    font-size: 11px; color: var(--soft);
  }
  .state-hp-row input[type="range"] { width: 100%; accent-color: #ff7e66; cursor: pointer; }
  .state-hp-val { font-family: ui-monospace, Consolas, monospace; font-weight: 700; color: var(--gold); text-align: right; }

  .sec {
    background: #081220;
    border: 1px solid #1a3b54;
    border-radius: 9px;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .sec-title {
    font-size: 12px; font-weight: 700; color: var(--edge-hi);
    display: flex; justify-content: space-between; align-items: center;
  }
  .derived-row { display: flex; flex-wrap: wrap; gap: 5px; }
  .chip {
    background: #0e2034; border: 1px solid #265675; border-radius: 6px;
    padding: 3px 7px; font-size: 11px; color: #cfe9f8; display: inline-flex; align-items: center; gap: 4px;
  }
  .chip.ok { border-color: #276e5e; background: #0c2926; color: #b7f8e4; }
  .chip strong { color: var(--gold); }
  .res-chip canvas { width: 15px; height: 15px; vertical-align: middle; }
  .ctrl-row {
    display: grid;
    grid-template-columns: 104px 1fr 76px;
    gap: 8px;
    align-items: center;
    font-size: 11.5px;
  }
  .ctrl-row label { color: #c7e2f4; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ctrl-row input[type="range"] { width: 100%; accent-color: #6ef2ff; cursor: pointer; }
  .ctrl-row input[type="number"] {
    width: 100%; background: #060e1a; color: var(--green);
    border: 1px solid #245273; border-radius: 6px; padding: 4px 6px;
    font-size: 11.5px; font-family: ui-monospace, Consolas, monospace;
  }
  .export-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .export-grid .btn {
    display: flex; flex-direction: column; align-items: flex-start; gap: 2px;
    padding: 7px 9px; text-align: left;
  }
  .export-grid .btn .exp-name { font-size: 12px; font-weight: 700; }
  .export-grid .btn .exp-file { font-size: 10px; opacity: 0.85; font-family: ui-monospace, Consolas, monospace; }
  .toast {
    position: fixed; bottom: 18px; left: 50%; transform: translateX(-50%);
    background: #0f3636; border: 1px solid var(--green); color: #eafffa;
    padding: 9px 16px; border-radius: 9px; font-size: 13px; font-weight: 600;
    opacity: 0; pointer-events: none; transition: opacity 0.2s; z-index: 99;
  }
  .toast.show { opacity: 1; }
</style>
</head>
<body>

<header class="topbar">
  <div class="top-row">
    <div class="brand">
      <h1>Cosmoteer · 원작 파트 재현·복구 에셋 라이브 카탈로그</h1>
      <div class="sub" id="hdr-summary">로딩 중...</div>
    </div>
    <div class="actions">
      <input id="search-input" class="search-box" type="search" placeholder="파트명 · 영문명 · ID · 자원 검색..." />
      <button class="btn accent" onclick="exportBackupJson()">통합 JSON 저장</button>
      <button class="btn" onclick="document.getElementById('import-file').click()">JSON 불러오기</button>
      <input id="import-file" type="file" accept=".json" style="display:none" onchange="importBackupJson(event)" />
      <button class="btn danger" onclick="resetAllOverrides()">전체 초기화</button>
    </div>
  </div>
  <div class="style-bar" id="global-layer-bar">
    <span class="style-bar-lbl">원작 에셋 레이어 일괄 전환:</span>
    <button class="style-pill" data-layer="cutaway" onclick="setGlobalLayer('cutaway')">원작 완성 단면 (Icon)</button>
    <button class="style-pill active" data-layer="composite" onclick="setGlobalLayer('composite')">단면 + 분리 회전포탑</button>
    <button class="style-pill" data-layer="roof" onclick="setGlobalLayer('roof')">외장 선체 지붕 (Roof)</button>
    <button class="style-pill" data-layer="lit_bump" onclick="setGlobalLayer('lit_bump')">노멀맵 범프+조명</button>
    <button class="style-pill" data-layer="blueprint" onclick="setGlobalLayer('blueprint')">원작 청사진 (Blueprint)</button>
    <button class="style-pill" data-layer="normal" onclick="setGlobalLayer('normal')">노멀맵 원본 (Normal)</button>
    <button class="style-pill" data-layer="compare_roof" onclick="setGlobalLayer('compare_roof')">단면 ↔ 외장 비교</button>
  </div>
  <div class="style-bar" id="global-dmg-bar">
    <span class="style-bar-lbl">원작 손상 단계 (DamageLevels):</span>
    <button class="style-pill active" data-dmg="intact" onclick="setGlobalDamage('intact')">정상 (100%)</button>
    <button class="style-pill" data-dmg="dmg33" onclick="setGlobalDamage('dmg33')">경미 손상 (_33)</button>
    <button class="style-pill" data-dmg="dmg66" onclick="setGlobalDamage('dmg66')">심각 손상 (_66)</button>
    <button class="style-pill" data-dmg="destroyed" onclick="setGlobalDamage('destroyed')">파괴됨 (0%)</button>
    <button class="style-pill" data-dmg="compare_dmg" onclick="setGlobalDamage('compare_dmg')">정상 ↔ 손상(_66) 비교</button>
    <span class="style-sep"></span>
    <span class="style-bar-lbl">선단 도색:</span>
    <button class="style-pill active" data-liv="default" onclick="setLivery('default')">기본</button>
    <button class="style-pill" data-liv="monolith" onclick="setLivery('monolith')">모놀리스</button>
    <button class="style-pill" data-liv="imperium" onclick="setLivery('imperium')">임페리움</button>
    <button class="style-pill" data-liv="cabal" onclick="setLivery('cabal')">카발</button>
    <button class="style-pill" data-liv="fringe" onclick="setLivery('fringe')">프린지</button>
    <span class="style-sep"></span>
    <span class="style-bar-lbl">목록 배율:</span>
    <button class="style-pill" data-zoom="0.75" onclick="setGridZoom(0.75)">0.75×</button>
    <button class="style-pill active" data-zoom="1" onclick="setGridZoom(1.0)">1.0×</button>
    <button class="style-pill" data-zoom="1.5" onclick="setGridZoom(1.5)">1.5×</button>
    <button class="style-pill" data-zoom="2" onclick="setGridZoom(2.0)">2.0×</button>
    <input id="grid-zoom-slider" class="zoom-slider" type="range" min="0.6" max="2.6" step="0.05" value="1.0" oninput="setGridZoom(parseFloat(this.value))" />
    <span id="grid-zoom-lbl" class="zoom-val">1.00×</span>
    <span class="ratio-tag">원작 1:1 픽셀 비율</span>
  </div>
  <div class="tabs" id="cat-tabs"></div>
</header>

<main class="main-layout">
  <section>
    <div class="grid" id="part-grid"></div>
  </section>

  <aside class="inspector" id="inspector">
    <div class="insp-head">
      <div>
        <h2 id="insp-title">-</h2>
        <div class="insp-id" id="insp-id">-</div>
      </div>
      <div style="display:flex;gap:5px">
        <button class="btn gold" onclick="playSelectedSfx()" title="원작 추출 WAV 효과음 재생">효과음 🔊</button>
        <button class="btn" onclick="resetSelectedPart()">초기화</button>
      </div>
    </div>

    <div class="preview-box">
      <div class="godot-bar">
        <div class="godot-bar-group">
          <button class="pill godot-on" id="btn-engine-godot" onclick="setPreviewEngine('godot')">Godot WebGL ⚡</button>
          <button class="pill" id="btn-engine-2d" onclick="setPreviewEngine('2d')">2D Canvas</button>
          <button class="pill" id="btn-overclock" onclick="toggleOverclock()">오버클럭 끔</button>
        </div>
        <div class="godot-bar-group">
          <button class="pill" title="축소" onclick="stepPreviewZoom(1 / 1.22)">−</button>
          <button class="pill" id="btn-zoom-val" title="기본 배율 리셋" onclick="resetPreviewCamera()">1.00×</button>
          <button class="pill" title="확대" onclick="stepPreviewZoom(1.22)">+</button>
        </div>
      </div>
      <div class="godot-bar" id="light-bar">
        <div class="godot-bar-group">
          <span style="font-size:10.5px;color:#8bb6d0;font-weight:700">조명:</span>
          <button class="pill active" data-glight="crew" onclick="toggleLight('crew')">크루 광원</button>
          <button class="pill active" data-glight="room" onclick="toggleLight('room')">시설 조명</button>
          <button class="pill" data-glight="fire" onclick="toggleLight('fire')">화재 조명</button>
          <button class="pill" data-glight="alarm" onclick="toggleLight('alarm')">경고등</button>
          <button class="pill" data-glight="normal" onclick="toggleLight('normal')">노멀 디버그</button>
        </div>
      </div>
      <div class="preview-stage" id="preview-stage">
        <canvas id="preview-canvas" width="428" height="304"></canvas>
        <iframe id="godot-preview-frame" class="godot-frame" title="Godot 4.7 WebGL2 Preview" allow="autoplay"></iframe>
        <span class="godot-status-pill" id="godot-status-pill">2D Canvas</span>
        <span class="godot-hint" id="godot-hint">좌드래그: 광원 이동 · 휠: 줌 · 우드래그: 팬 · 더블클릭: 리셋</span>
      </div>
      <div class="preview-bar" id="preview-controls"></div>
      <div class="state-bar">
        <div class="state-bar-head">
          <span>실시간 가동 · 발사 · 손상 시뮬레이션</span>
          <span class="state-live-tag" id="state-live-badge">IDLE · HP 100%</span>
        </div>
        <div class="state-pills" id="state-pills">
          <button class="pill" data-sim="offline" onclick="setSimState('offline')">비활성(OFF)</button>
          <button class="pill active" data-sim="idle" onclick="setSimState('idle')">대기(Idle)</button>
          <button class="pill" data-sim="charge" onclick="setSimState('charge')">충전·가동</button>
          <button class="pill" data-sim="fire" onclick="setSimState('fire')">발사·반동</button>
          <button class="pill" data-sim="damaged" onclick="setSimState('damaged')">손상(_66)</button>
          <button class="pill" data-sim="destroyed" onclick="setSimState('destroyed')">파괴됨(0%)</button>
          <button class="pill" data-sim="auto" onclick="setSimState('auto')">자동 시퀀스 ▶</button>
          <button class="pill fire-btn" onclick="triggerOneShot()">단발 발사 ⚡</button>
        </div>
        <div class="state-hp-row">
          <span>내구도 HP</span>
          <input id="state-hp-slider" type="range" min="0" max="100" step="1" value="100" oninput="setSimHpPct(parseInt(this.value, 10))" />
          <span class="state-hp-val" id="state-hp-lbl">100%</span>
        </div>
      </div>
    </div>

    <div class="sec">
      <div class="sec-title">
        <span>원작 에셋 복구 검증 &amp; 건조 자원</span>
        <span id="insp-badge" style="color:#ffd175"></span>
      </div>
      <div id="insp-source" style="font-size:11px;color:#8cb8d0;font-family:ui-monospace,Consolas,monospace;word-break:break-all"></div>
      <div class="derived-row" id="verify-chips"></div>
      <div class="derived-row" id="resource-chips"></div>
    </div>

    <div class="sec">
      <div class="sec-title"><span>기본 스펙 &amp; 라이팅 조절</span><span style="font-size:10.5px;color:#74f2ce">자동 저장</span></div>
      <div id="stats-controls" style="display:flex;flex-direction:column;gap:7px"></div>
    </div>

    <div class="sec" id="sec-weapon" style="display:none">
      <div class="sec-title"><span>무기 화력 · 탄도 파라미터 (DLL v13)</span><span id="weapon-dps-lbl" style="color:#ffd175"></span></div>
      <div id="weapon-controls" style="display:flex;flex-direction:column;gap:7px"></div>
    </div>

    <div class="sec">
      <div class="sec-title"><span>Godot 인게임 호환 데이터 내보내기</span></div>
      <div class="export-grid">
        <button class="btn gold" onclick="exportPartOverridesJson()"><span class="exp-name">파트 스펙 JSON</span><span class="exp-file">cosmoteer_part_overrides.json</span></button>
        <button class="btn gold" onclick="exportWeaponOverridesJson()"><span class="exp-name">무기 스펙 JSON</span><span class="exp-file">cosmoteer_weapon_overrides.json</span></button>
      </div>
    </div>
  </aside>
</main>

<div class="toast" id="toast"></div>

<script>
const CATALOG_DATA = __CATALOG_JSON__;
const STORAGE_KEY = "cosmoteer_restored_live_catalog_v1";

const CATEGORIES = [
  ["all", "전체"],
  ["weapon", "무기·포탑"],
  ["defense", "방어막·장갑"],
  ["flight", "추진·엔진룸"],
  ["power", "반응로·열관리"],
  ["crew", "함교·선실·통로"],
  ["factory", "생산·창고"],
  ["structure", "구조·조명"],
  ["variant", "탄두·도어·외벽"],
  ["turreted", "분리 포탑형"],
  ["modified", "수정됨 ★"],
];

const LIVERY_FILTERS = {
  default: null,
  monolith: "rgba(110, 195, 255, 0.16)",
  imperium: "rgba(255, 78, 102, 0.16)",
  cabal: "rgba(255, 200, 92, 0.16)",
  fringe: "rgba(110, 255, 190, 0.15)",
};

let mainAtlasImg = null;
let normalAtlasImg = null;
let damageAtlasImg = null;
let bpAtlasImg = null;
const rectDataCache = new Map();
const audioCache = new Map();

const DEFAULTS = new Map();
CATALOG_DATA.parts.forEach(p => {
  DEFAULTS.set(p.id, JSON.parse(JSON.stringify({ stats: p.stats, weapon: p.weapon })));
});

let state = {
  category: "all",
  search: "",
  selectedId: "cosmoteer.cannon_large",
  globalLayer: "composite",
  globalDamage: "intact",
  partLayerOverride: {},
  livery: "default",
  gridZoom: 1.0,
  previewZoom: 1.0,
  godotZoom: 1.0,
  rotDeg: 0,
  doorOpen: false,
  overclock: false,
  lightX: 0.34,
  lightY: 0.30,
  simState: "idle",
  simHpPct: 100,
  simTime: 0,
  fireImpulse: 0,
  destroyFlash: 0,
  shotSeq: 0,
  canvasShots: [],
  canvasRings: [],
  canvasHits: [],
  canvasExhaust: [],
  previewEngine: (location.protocol === "file:" ? "2d" : "godot"),
  godotReady: false,
  lights: { crew: true, room: true, fire: false, alarm: false, normal: false },
  overrides: {},
};

function loadImage(uri) {
  if (!uri) return Promise.resolve(null);
  return new Promise(res => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = uri;
  });
}

function loadSavedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const p = JSON.parse(raw);
    if (p && typeof p === "object") {
      if (p.globalLayer) state.globalLayer = p.globalLayer;
      if (p.globalDamage) state.globalDamage = p.globalDamage;
      if (p.livery) state.livery = p.livery;
      if (p.gridZoom) state.gridZoom = Math.max(0.6, Math.min(2.6, Number(p.gridZoom) || 1.0));
      if (p.overrides) state.overrides = p.overrides;
    }
  } catch (e) {}
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      globalLayer: state.globalLayer,
      globalDamage: state.globalDamage,
      livery: state.livery,
      gridZoom: state.gridZoom,
      overrides: state.overrides,
    }));
  } catch (e) {}
}

function getEffectivePart(p) {
  const ov = state.overrides[p.id] || {};
  const stats = Object.assign({}, p.stats, ov.stats || {});
  const weapon = p.weapon ? Object.assign({}, p.weapon, ov.weapon || {}) : null;
  const layer = state.partLayerOverride[p.id] || state.globalLayer;
  return { part: p, stats, weapon, layer };
}

function isPartModified(id) {
  const ov = state.overrides[id];
  if (!ov) return false;
  const def = DEFAULTS.get(id);
  if (!def) return false;
  for (const g of ["stats", "weapon"]) {
    if (!ov[g]) continue;
    for (const k of Object.keys(ov[g])) {
      if (String(ov[g][k]) !== String((def[g] || {})[k])) return true;
    }
  }
  return false;
}

function setPartField(id, grp, key, val) {
  if (!state.overrides[id]) state.overrides[id] = {};
  if (!state.overrides[id][grp]) state.overrides[id][grp] = {};
  state.overrides[id][grp][key] = val;
  saveState();
  renderHeaderSummary();
  renderCardMeta(id);
  renderDerivedChips();
  renderPreview();
}

function playSfx(kind) {
  const uri = CATALOG_DATA.sfx_uris?.[kind];
  if (!uri) return;
  try {
    let aud = audioCache.get(kind);
    if (!aud) {
      aud = new Audio(uri);
      audioCache.set(kind, aud);
    }
    aud.currentTime = 0;
    aud.volume = 0.55;
    aud.play().catch(() => {});
  } catch (e) {}
}

function playSelectedSfx() {
  const p = CATALOG_DATA.parts.find(x => x.id === state.selectedId);
  if (p) {
    playSfx(p.sfx || "shot_laser");
    showToast(`원작 효과음 재생: ${p.sfx}.wav`);
  }
}

function syncToolbarUi() {
  const isG = state.previewEngine === "godot";
  document.getElementById("btn-engine-godot").className = "pill" + (isG ? " godot-on" : "");
  document.getElementById("btn-engine-2d").className = "pill" + (!isG ? " active" : "");
  document.getElementById("btn-overclock").className = "pill" + (state.overclock ? " oc-on" : "");
  document.getElementById("btn-overclock").textContent = state.overclock ? "오버클럭 켬 ⚡" : "오버클럭 끔";
  document.getElementById("btn-zoom-val").textContent = (isG ? state.godotZoom : state.previewZoom).toFixed(2) + "×";

  const frame = document.getElementById("godot-preview-frame");
  const stPill = document.getElementById("godot-status-pill");
  if (isG) {
    frame.classList.toggle("visible", state.godotReady);
    stPill.textContent = state.godotReady ? `Godot 4.7 WebGL2 · ${state.godotZoom.toFixed(2)}×` : "Godot WebGL 로딩 중...";
  } else {
    frame.classList.remove("visible");
    stPill.textContent = location.protocol === "file:" ? "2D 오프라인 폴백 (file://)" : `2D Canvas · ${state.previewZoom.toFixed(2)}×`;
  }

  document.querySelectorAll("#light-bar .pill[data-glight]").forEach(b => {
    const k = b.dataset.glight;
    const on = !!state.lights[k];
    b.className = "pill" + (on ? (k === "fire" ? " light-fire" : (k === "alarm" ? " light-alarm" : " active")) : "");
  });
  document.querySelectorAll("#global-layer-bar .style-pill").forEach(b => {
    b.classList.toggle("active", b.dataset.layer === state.globalLayer);
  });
  document.querySelectorAll("#global-dmg-bar .style-pill[data-dmg]").forEach(b => {
    const act = b.dataset.dmg === state.globalDamage;
    b.classList.toggle("active", act && b.dataset.dmg === "intact");
    b.classList.toggle("dmg-active", act && b.dataset.dmg !== "intact");
  });
  document.querySelectorAll("#global-dmg-bar .style-pill[data-liv]").forEach(b => {
    b.classList.toggle("active", b.dataset.liv === state.livery);
  });
}

function bootGodotPreviewIfNeeded() {
  if (state.previewEngine !== "godot" || location.protocol === "file:") return;
  const frame = document.getElementById("godot-preview-frame");
  if (!frame.dataset.loaded) {
    frame.dataset.loaded = "1";
    frame.src = "godot_preview/index.html";
  }
  syncToolbarUi();
}

function setPreviewEngine(eng) {
  if (eng === "godot" && location.protocol === "file:") {
    showToast("file:/// 직접 열기에서는 2D Canvas로 동작하며, HTTP 웹 서버 접속 시 Godot WebGL2가 자동 구동됩니다.");
    return;
  }
  state.previewEngine = eng;
  if (eng === "godot") bootGodotPreviewIfNeeded();
  syncToolbarUi();
  renderPreview();
}

function toggleOverclock() {
  state.overclock = !state.overclock;
  syncToolbarUi();
  renderDerivedChips();
  renderPreview();
}

function stepPreviewZoom(mult) {
  if (state.previewEngine === "godot") {
    state.godotZoom = Math.max(0.30, Math.min(3.50, Math.round(state.godotZoom * mult * 100) / 100));
    syncToolbarUi();
    pushStateToGodot({ zoom: state.godotZoom });
  } else {
    state.previewZoom = Math.max(0.55, Math.min(2.80, Math.round(state.previewZoom * mult * 100) / 100));
    syncToolbarUi();
    renderPreview();
  }
}

function resetPreviewCamera() {
  state.godotZoom = 1.0;
  state.previewZoom = 1.0;
  syncToolbarUi();
  if (state.previewEngine === "godot") pushStateToGodot({ reset_camera: true, zoom: 1.0 });
  else renderPreview();
}

function toggleLight(k) {
  state.lights[k] = !state.lights[k];
  syncToolbarUi();
  renderPreview();
}

function setGlobalLayer(layer) {
  state.globalLayer = layer;
  state.partLayerOverride = {};
  saveState();
  syncToolbarUi();
  renderGrid();
  renderInspector();
}

function setGlobalDamage(dmg) {
  state.globalDamage = dmg;
  if (dmg === "dmg33") state.simHpPct = 55;
  else if (dmg === "dmg66") state.simHpPct = 25;
  else if (dmg === "destroyed") state.simHpPct = 0;
  else state.simHpPct = 100;
  syncStatePreviewUi();
  saveState();
  syncToolbarUi();
  renderGrid();
  renderInspector();
}

function setLivery(liv) {
  state.livery = liv;
  saveState();
  syncToolbarUi();
  renderGrid();
  renderPreview();
}

function applyGridZoomCss() {
  const z = Math.max(0.6, Math.min(2.6, Number(state.gridZoom) || 1.0));
  state.gridZoom = z;
  document.documentElement.style.setProperty("--thumb-h", Math.round(128 * z) + "px");
  document.documentElement.style.setProperty("--card-min", Math.round(Math.max(150, Math.min(420, 196 * z))) + "px");
  document.getElementById("grid-zoom-slider").value = String(z);
  document.getElementById("grid-zoom-lbl").textContent = z.toFixed(2) + "×";
  document.querySelectorAll("#global-dmg-bar .style-pill[data-zoom]").forEach(b => {
    b.classList.toggle("active", Math.abs(parseFloat(b.dataset.zoom) - z) < 0.03);
  });
}

function setGridZoom(z) {
  state.gridZoom = Math.max(0.6, Math.min(2.6, Math.round(Number(z) * 20) / 20));
  applyGridZoomCss();
  saveState();
  requestAnimationFrame(() => {
    document.querySelectorAll("#part-grid .card").forEach(card => {
      const p = CATALOG_DATA.parts.find(x => x.id === card.dataset.id);
      const c = card.querySelector("canvas");
      if (p && c) drawPartToCanvas(c, getEffectivePart(p), { isThumb: true });
    });
  });
}

function pushStateToGodot(extra = {}) {
  if (state.previewEngine !== "godot" || !state.godotReady) return;
  const frame = document.getElementById("godot-preview-frame");
  if (!frame || !frame.contentWindow) return;
  const p = CATALOG_DATA.parts.find(x => x.id === state.selectedId);
  if (!p) return;
  const eff = getEffectivePart(p);
  const isBeam = p.rig ? !!p.rig.is_beam : (!!eff.weapon && /ion_beam|mining|resonance|tractor|manipulator/.test(p.id));
  const payload = Object.assign({
    part_id: p.id,
    sprite_key: p.sprite_key || "",
    item_type: p.item_type,
    size_w: p.size[0],
    size_h: p.size[1],
    visual_layer: eff.layer,
    damage_state: state.globalDamage,
    door_open: state.doorOpen,
    livery: state.livery,
    rot_deg: state.rotDeg,
    overclock_on: state.overclock,
    sim_state: state.simState,
    sim_hp_pct: state.simHpPct,
    weapon_color: eff.weapon?.color || "#6ef2ff",
    weapon_cooldown: eff.weapon?.cooldown || 0.75,
    has_weapon: !!eff.weapon,
    is_thruster: p.category === "flight" && p.id.includes("thruster"),
    is_shield: p.id.includes("shield_gen"),
    is_power: p.id.includes("reactor"),
    is_beam: isBeam,
    bump_strength: Number(eff.stats.bump_strength ?? 1.15),
    light_intensity: Number(eff.stats.light_intensity ?? 0.95),
    crew_light_on: !!state.lights.crew,
    room_light_on: !!state.lights.room,
    fire_light_on: !!state.lights.fire,
    alarm_light_on: !!state.lights.alarm,
    normal_debug_on: !!state.lights.normal,
  }, extra);
  frame.contentWindow.postMessage({ type: "cosmo_preview_state", payload }, "*");
}

let _rafId = 0;
let _lastTs = 0;
function spawnCanvasShotForSelected() {
  const p = CATALOG_DATA.parts.find(x => x.id === state.selectedId);
  if (p && p.thruster_rig) {
    spawnCanvasThrusterExhaust(6);
    return;
  }
  if (!p || !p.rig || p.rig.is_beam) return;
  const muzzles = p.rig.muzzles || [[1.2, 0]];
  const mIdx = (p.rig.pattern === "alternating" && muzzles.length > 1) ? (state.shotSeq % muzzles.length) : 0;
  state.shotSeq++;
  const sweep = (state.simState === "charge" || state.simState === "fire" || state.simState === "auto") ? Math.sin(state.simTime * 2.1) * 0.24 : 0;
  const aimAngle = (p.has_turret ? sweep : 0) - Math.PI * 0.5;
  state.canvasShots.push({
    partId: p.id,
    muzzle: muzzles[mIdx],
    aimAngle,
    distCells: 0,
    maxCells: p.rig.trail === "mine_spin" ? 3.2 : 5.6,
    speedCells: p.rig.trail === "railgun_rings" ? 13.5 : (p.rig.trail === "mine_spin" ? 3.6 : 8.5),
    age: 0,
    nextRingCells: 0.55,
    rig: p.rig,
  });
}
function spawnCanvasThrusterExhaust(count = 4) {
  const p = CATALOG_DATA.parts.find(x => x.id === state.selectedId);
  const tr = p && p.thruster_rig;
  if (!tr || !tr.nozzles) return;
  const isBoost = p.id === "cosmoteer.thruster_boost" || state.overclock;
  const pSz = (isBoost ? tr.boost_plume_size : tr.plume_size) || [3.5, 1.4];
  for (const nz of tr.nozzles) {
    for (let k = 0; k < count; k++) {
      state.canvasExhaust.push({
        nx: nz[0],
        ny: nz[1],
        dx: nz[2],
        dy: nz[3],
        lateral: (Math.random() - 0.5) * pSz[1] * 0.55,
        distCells: Math.random() * 0.35,
        speedCells: (4.8 + Math.random() * 3.8) * Math.max(0.75, pSz[0] * 0.25),
        sizeCells: pSz[1] * (0.48 + Math.random() * 0.34),
        age: 0,
        maxAge: 0.30 + Math.random() * 0.22,
        sprite: isBoost ? "thruster_boost_puff" : "thruster_fire_puff",
      });
    }
  }
  if (state.canvasExhaust.length > 96) state.canvasExhaust.splice(0, state.canvasExhaust.length - 96);
}
function isSimAnimated() {
  return (state.simState !== "idle" && state.simState !== "offline") || state.fireImpulse > 0.01 || state.destroyFlash > 0.01 || state.canvasShots.length > 0 || state.canvasRings.length > 0 || state.canvasHits.length > 0 || state.canvasExhaust.length > 0;
}
function ensureSimLoop() {
  if (_rafId || !isSimAnimated()) return;
  _lastTs = performance.now();
  const tick = (now) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - _lastTs) / 1000));
    _lastTs = now;
    state.simTime += dt;
    const curP = CATALOG_DATA.parts.find(x => x.id === state.selectedId);
    const decayRate = (curP && curP.thruster_rig) ? 1.35 : 2.3;
    if (state.fireImpulse > 0) state.fireImpulse = Math.max(0, state.fireImpulse - dt * decayRate);
    if (state.destroyFlash > 0) state.destroyFlash = Math.max(0, state.destroyFlash - dt * 1.8);
    if (state.simState === "fire") {
      if (curP && curP.thruster_rig) {
        state.fireImpulse = 1.0;
        if (Math.floor(state.simTime / 0.09) > Math.floor((state.simTime - dt) / 0.09)) {
          spawnCanvasThrusterExhaust(1);
        }
      } else {
        const cd = Math.max(0.22, Math.min(1.4, (curP?.weapon?.cooldown || 0.75) * (state.overclock ? 0.55 : 1.0)));
        if (Math.floor(state.simTime / cd) > Math.floor((state.simTime - dt) / cd)) {
          state.fireImpulse = 1.0;
          spawnCanvasShotForSelected();
        }
      }
    } else if (state.simState === "charge" && curP && curP.thruster_rig) {
      if (Math.floor(state.simTime / 0.14) > Math.floor((state.simTime - dt) / 0.14)) {
        spawnCanvasThrusterExhaust(1);
      }
    } else if (state.simState === "auto") {
      const cyc = state.simTime % 9.6;
      const prevCyc = Math.max(0, state.simTime - dt) % 9.6;
      if (curP && curP.thruster_rig && cyc >= 2.0 && cyc < 5.8) {
        if (Math.floor(state.simTime / 0.10) > Math.floor((state.simTime - dt) / 0.10)) {
          spawnCanvasThrusterExhaust(1);
        }
      } else if (cyc >= 3.8 && cyc < 5.8 && Math.floor((cyc - 3.8) / 0.85) > Math.floor(Math.max(0, prevCyc - 3.8) / 0.85)) {
        spawnCanvasShotForSelected();
      }
    }
    for (let i = state.canvasExhaust.length - 1; i >= 0; i--) {
      const ex = state.canvasExhaust[i];
      ex.age += dt;
      ex.distCells += ex.speedCells * dt;
      if (ex.age >= ex.maxAge) state.canvasExhaust.splice(i, 1);
    }
    for (let i = state.canvasShots.length - 1; i >= 0; i--) {
      const s = state.canvasShots[i];
      s.age += dt;
      s.distCells += s.speedCells * dt;
      if (s.rig.trail === "railgun_rings" && s.distCells >= s.nextRingCells) {
        state.canvasRings.push({ muzzle: s.muzzle, aimAngle: s.aimAngle, distCells: s.distCells, age: 0, maxAge: 0.36 });
        s.nextRingCells += 0.75;
      }
      if (s.distCells >= s.maxCells) {
        state.canvasHits.push({ muzzle: s.muzzle, aimAngle: s.aimAngle, distCells: s.maxCells, sprite: s.rig.hit_sprite, glow: s.rig.glow, age: 0, maxAge: 0.28 });
        state.canvasShots.splice(i, 1);
      }
    }
    for (let i = state.canvasRings.length - 1; i >= 0; i--) {
      state.canvasRings[i].age += dt;
      if (state.canvasRings[i].age >= state.canvasRings[i].maxAge) state.canvasRings.splice(i, 1);
    }
    for (let i = state.canvasHits.length - 1; i >= 0; i--) {
      state.canvasHits[i].age += dt;
      if (state.canvasHits[i].age >= state.canvasHits[i].maxAge) state.canvasHits.splice(i, 1);
    }
    renderPreview();
    if (isSimAnimated()) _rafId = requestAnimationFrame(tick);
    else _rafId = 0;
  };
  _rafId = requestAnimationFrame(tick);
}

function syncStatePreviewUi() {
  document.querySelectorAll("#state-pills .pill[data-sim]").forEach(b => {
    const act = b.dataset.sim === state.simState;
    b.classList.toggle("active", act && state.simState !== "auto");
    b.classList.toggle("auto-on", act && state.simState === "auto");
  });
  document.getElementById("state-hp-slider").value = String(state.simHpPct);
  document.getElementById("state-hp-lbl").textContent = state.simHpPct + "%";
}

function setSimState(st) {
  state.simState = st;
  state.simTime = 0;
  if (st === "offline" || st === "idle" || st === "charge" || st === "auto") { state.simHpPct = 100; state.fireImpulse = 0; }
  else if (st === "fire") { state.simHpPct = 100; state.fireImpulse = 1.0; spawnCanvasShotForSelected(); playSelectedSfx(); }
  else if (st === "damaged") { state.simHpPct = 28; state.fireImpulse = 0; }
  else if (st === "destroyed") { state.simHpPct = 0; state.destroyFlash = 1.0; playSfx("destroyed"); }
  syncStatePreviewUi();
  renderPreview();
  ensureSimLoop();
}

function setSimHpPct(pct) {
  const prev = state.simHpPct;
  state.simHpPct = Math.max(0, Math.min(100, pct));
  if (state.simHpPct === 0) {
    state.simState = "destroyed";
    if (prev > 0) state.destroyFlash = 1.0;
  } else if (state.simHpPct <= 66) {
    state.simState = "damaged";
  } else if (state.simState === "damaged" || state.simState === "destroyed") {
    state.simState = "idle";
  }
  syncStatePreviewUi();
  renderPreview();
  ensureSimLoop();
}

function triggerOneShot() {
  if (state.simHpPct === 0) { state.simHpPct = 100; state.simState = "idle"; }
  state.fireImpulse = 1.0;
  spawnCanvasShotForSelected();
  playSelectedSfx();
  syncStatePreviewUi();
  pushStateToGodot({ trigger_shot: true });
  renderPreview();
  ensureSimLoop();
}

function computeLiveSimSnapshot() {
  const t = state.simTime;
  let phase = state.simState, hpPct = state.simHpPct, charge = 0, fireImp = state.fireImpulse, destFlash = state.destroyFlash;
  if (phase === "auto") {
    const cyc = t % 9.6;
    if (cyc < 1.0) { phase = "offline"; hpPct = 100; }
    else if (cyc < 2.0) { phase = "idle"; hpPct = 100; }
    else if (cyc < 3.8) { phase = "charge"; hpPct = 100; charge = (cyc - 2.0) / 1.8; }
    else if (cyc < 5.8) { phase = "fire"; hpPct = 100; charge = 1.0; fireImp = Math.max(0, 1.0 - ((cyc - 3.8) % 0.85) * 2.2); }
    else if (cyc < 7.8) { phase = "damaged"; hpPct = Math.round(65 - ((cyc - 5.8) / 2.0) * 48); }
    else { phase = "destroyed"; hpPct = 0; destFlash = Math.max(0, 1.0 - (cyc - 7.8) * 2.0); }
  } else if (phase === "charge") charge = (t % 1.8) / 1.8;
  else if (phase === "fire") charge = 1.0;

  const badge = document.getElementById("state-live-badge");
  if (badge) {
    const selP = CATALOG_DATA.parts.find(x => x.id === state.selectedId);
    const isThr = !!(selP && selP.thruster_rig);
    let txt = `IDLE · HP ${hpPct}%`, cls = "state-live-tag";
    if (phase === "offline") { txt = "OFFLINE · 미전력"; cls += " off"; }
    else if (phase === "charge") txt = isThr ? `RAMP-UP · 예열 ${Math.round(charge * 100)}%` : `CHARGE ${Math.round(charge * 100)}%`;
    else if (phase === "fire" || fireImp > 0.08) {
      const tPct = phase === "fire" ? 100 : Math.round(fireImp * 100);
      txt = isThr ? `THRUST FIRE! · 추진 ${tPct}%` : `FIRE! RECOIL ${Math.round(fireImp * 100)}%`;
      cls += " fire";
    }
    else if (hpPct > 0 && hpPct <= 66) { txt = `DAMAGED · HP ${hpPct}% (${hpPct <= 33 ? "_66" : "_33"})`; cls += " dmg"; }
    else if (hpPct === 0) { txt = "DESTROYED · HP 0%"; cls += " dmg"; }
    badge.textContent = txt;
    badge.className = cls;
  }
  return { phase, hpPct, charge, fireImp, destFlash, t };
}

function getAtlasRectData(img, tag, r) {
  if (!img || !r) return null;
  const k = `${tag}:${r[0]},${r[1]},${r[2]},${r[3]}`;
  if (rectDataCache.has(k)) return rectDataCache.get(k);
  const c = document.createElement("canvas");
  c.width = r[2]; c.height = r[3];
  c.getContext("2d").drawImage(img, r[0], r[1], r[2], r[3], 0, 0, r[2], r[3]);
  const d = c.getContext("2d").getImageData(0, 0, r[2], r[3]);
  rectDataCache.set(k, d);
  return d;
}

function drawLitBumpRect(ctx, colImg, colRect, normImg, normRect, dx, dy, dw, dh, bump, lPow, lxN, lyN) {
  const aData = getAtlasRectData(colImg, "c", colRect);
  const nData = getAtlasRectData(normImg, "n", normRect);
  if (!aData || !nData) {
    if (colImg && colRect) ctx.drawImage(colImg, colRect[0], colRect[1], colRect[2], colRect[3], dx, dy, dw, dh);
    return;
  }
  const w = aData.width, h = aData.height, nw = nData.width, nh = nData.height;
  const off = document.createElement("canvas");
  off.width = w; off.height = h;
  const octx = off.getContext("2d");
  const out = octx.createImageData(w, h);
  const srcA = aData.data, srcN = nData.data, dst = out.data;
  const lx = lxN * w, ly = lyN * h, lz = Math.max(w, h) * 0.34, rad = Math.max(w, h) * 1.1;
  for (let y = 0; y < h; y++) {
    const nyIdx = Math.min(nh - 1, Math.floor(y * nh / h));
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const al = srcA[idx + 3];
      if (al < 6) { dst[idx + 3] = 0; continue; }
      const nIdx = (nyIdx * nw + Math.min(nw - 1, Math.floor(x * nw / w))) * 4;
      let nx = ((srcN[nIdx] / 255) * 2 - 1) * bump;
      let ny = -((srcN[nIdx + 1] / 255) * 2 - 1) * bump;
      let nz = Math.max(0.24, (srcN[nIdx + 2] / 255) * 2 - 1);
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      const keyDot = Math.max(0, nx * -0.44 + ny * -0.54 + nz * 0.72);
      const vx = lx - x, vy = ly - y, dist = Math.hypot(vx, vy);
      const t = Math.max(0, 1 - dist / rad);
      const atten = t * t * (3 - 2 * t) * lPow;
      const ll = Math.hypot(vx, vy, lz) || 1;
      const ldx = vx / ll, ldy = vy / ll, ldz = lz / ll;
      const pDot = Math.max(0, nx * ldx + ny * ldy + nz * ldz);
      const hx = ldx, hy = ldy, hz = ldz + 1, hl = Math.hypot(hx, hy, hz) || 1;
      const spec = Math.pow(Math.max(0, (nx * hx + ny * hy + nz * hz) / hl), 22) * 0.34 * atten;
      const base = 0.38 + 0.46 * keyDot;
      const ePow = atten * 0.52;
      let rr = srcA[idx] * (base + ePow * (0.18 + 0.82 * pDot)) + spec * 220;
      let gg = srcA[idx + 1] * (base + ePow * (0.16 + 0.78 * pDot) * 0.94) + spec * 195;
      let bb = srcA[idx + 2] * (base + ePow * (0.12 + 0.68 * pDot) * 0.84) + spec * 165;
      dst[idx] = Math.min(255, rr / (1 + Math.max(0, rr - 205) * 0.0055));
      dst[idx + 1] = Math.min(255, gg / (1 + Math.max(0, gg - 205) * 0.0055));
      dst[idx + 2] = Math.min(255, bb / (1 + Math.max(0, bb - 205) * 0.0055));
      dst[idx + 3] = al;
    }
  }
  octx.putImageData(out, 0, 0);
  ctx.drawImage(off, dx, dy, dw, dh);
}

function drawAtlasSprite(ctx, img, rect, cx, cy, scale, rotRad = 0) {
  if (!img || !rect) return;
  const dw = rect[2] * scale, dh = rect[3] * scale;
  ctx.save();
  ctx.translate(cx, cy);
  if (rotRad) ctx.rotate(rotRad);
  ctx.drawImage(img, rect[0], rect[1], rect[2], rect[3], -dw * 0.5, -dh * 0.5, dw, dh);
  ctx.restore();
}

function drawPartToCanvas(canvas, eff, opts = {}) {
  if (!canvas) return;
  const isThumb = !!opts.isThumb;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cw = Math.max(40, Math.round((canvas.clientWidth || canvas.width) * dpr));
  const ch = Math.max(40, Math.round((canvas.clientHeight || canvas.height) * dpr));
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, cw, ch);

  const p = eff.part;
  const layer = eff.layer;
  const dmg = isThumb ? state.globalDamage : (state.simHpPct === 0 ? "destroyed" : (state.globalDamage !== "intact" ? state.globalDamage : (state.simHpPct <= 33 ? "dmg66" : (state.simHpPct <= 66 ? "dmg33" : "intact"))));
  const sim = isThumb ? null : computeLiveSimSnapshot();

  // Optional background grid in inspector 2D mode
  if (!isThumb) {
    ctx.strokeStyle = "rgba(48, 118, 168, 0.24)";
    ctx.lineWidth = 1;
    const step = 36 * state.previewZoom * dpr;
    for (let x = (cw * 0.5) % step; x < cw; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, ch); ctx.stroke(); }
    for (let y = (ch * 0.5) % step; y < ch; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cw, y); ctx.stroke(); }
  }

  const cx = cw * 0.5, cy = ch * 0.5;
  const pad = isThumb ? 0.82 : (0.72 * state.previewZoom);
  const rotRad = isThumb ? 0 : (state.rotDeg * Math.PI / 180);

  // Side-by-side comparison modes
  if ((layer === "compare_roof" || dmg === "compare_dmg") && mainAtlasImg) {
    const rL = p.rects.cutaway;
    const rR = (layer === "compare_roof") ? p.rects.roof : (p.dmg66_rect || p.rects.cutaway);
    const imR = (layer === "compare_roof") ? mainAtlasImg : (p.dmg66_rect ? damageAtlasImg : mainAtlasImg);
    if (rL && rR) {
      const scL = Math.min((cw * 0.44) / rL[2], (ch * pad) / rL[3]);
      const scR = Math.min((cw * 0.44) / rR[2], (ch * pad) / rR[3]);
      drawAtlasSprite(ctx, mainAtlasImg, rL, cw * 0.26, cy, scL, 0);
      drawAtlasSprite(ctx, imR, rR, cw * 0.74, cy, scR, 0);
      ctx.strokeStyle = "rgba(110, 242, 255, 0.5)";
      ctx.beginPath(); ctx.moveTo(cw * 0.5, ch * 0.1); ctx.lineTo(cw * 0.5, ch * 0.9); ctx.stroke();
      return;
    }
  }

  let srcImg = mainAtlasImg;
  let srcRect = p.rects.cutaway;
  let turRect = null;

  if (p.item_type === "door" && p.door_rects) {
    srcRect = state.doorOpen ? p.door_rects.open : p.door_rects.closed;
  } else if (layer === "blueprint" && p.bp_rect && bpAtlasImg) {
    srcImg = bpAtlasImg; srcRect = p.bp_rect;
  } else if (layer === "normal" && p.normal_rect && normalAtlasImg) {
    srcImg = normalAtlasImg; srcRect = p.normal_rect;
  } else if ((dmg === "dmg33" || dmg === "dmg66") && damageAtlasImg && (dmg === "dmg33" ? p.dmg33_rect : p.dmg66_rect)) {
    srcImg = damageAtlasImg;
    srcRect = (dmg === "dmg33" ? p.dmg33_rect : p.dmg66_rect);
    if (layer === "composite" && p.rects.turret) turRect = p.rects.turret;
  } else if (layer === "turret" && p.rects.turret) {
    srcRect = p.rects.turret;
  } else if (layer === "roof" || layer === "lit_bump") {
    srcRect = p.rects.roof || p.rects.cutaway;
    if (p.rects.turret) turRect = p.rects.turret;
  } else if (layer === "base") {
    srcRect = p.rects.base || p.rects.cutaway;
  } else if (layer === "composite" && p.rects.turret && p.rects.base) {
    srcRect = p.rects.base;
    turRect = p.rects.turret;
  }

  if (!srcImg || !srcRect) return;
  const baseCellPx = (srcImg === mainAtlasImg) ? (CATALOG_DATA.cell_px || 44) : (CATALOG_DATA.ext_cell_px || 36);
  const mainCellPx = CATALOG_DATA.cell_px || 44;
  const turUnitRatio = baseCellPx / mainCellPx;
  const gridW = p.size[0] * baseCellPx, gridH = p.size[1] * baseCellPx;
  const rig = p.rig || null;
  const trig = p.thruster_rig || null;
  const pivC = (rig && rig.pivot) ? rig.pivot : [0, 0];
  const pivSrcX = (layer === "turret" ? 0 : pivC[0] * baseCellPx);
  const pivSrcY = (layer === "turret" ? 0 : pivC[1] * baseCellPx);
  const isProtrudingThruster = !!trig && (layer !== "turret") && (srcRect[3] > gridH + 2) && (layer === "cutaway" || layer === "roof" || layer === "lit_bump" || layer === "blueprint");
  const protrudesUp = (!isProtrudingThruster) && (layer !== "turret") && (srcRect[3] > gridH + 2) && (layer === "cutaway" || layer === "blueprint" || p.item_type === "missile_variant");
  const hullOffSrcY = isProtrudingThruster ? (srcRect[3] - gridH) * 0.5 : (protrudesUp ? (gridH - srcRect[3]) * 0.5 : 0);

  const turSrcW = turRect ? turRect[2] * turUnitRatio : 0;
  const turSrcH = turRect ? turRect[3] * turUnitRatio : 0;
  const plumeActEst = (!isThumb && sim && trig) ? ((sim.phase === "fire") ? 1.0 : ((sim.phase === "charge") ? (0.35 + 0.65 * sim.charge) : sim.fireImp)) : 0;
  const plumeDownHeadroomSrc = (plumeActEst > 0.05 && trig) ? Math.min(4.2, ((trig.plume_size || [2, 1])[0]) * 0.52) * baseCellPx : 0;
  const halfExtX = Math.max(srcRect[2] * 0.5, turRect ? Math.abs(pivSrcX) + turSrcW * 0.46 : 0);
  const halfExtY = Math.max(Math.abs(hullOffSrcY) + srcRect[3] * 0.5 + plumeDownHeadroomSrc * 0.5, turRect ? Math.abs(pivSrcY) + turSrcH * 0.46 : 0);
  const scale = Math.min((cw * pad) / Math.max(1, halfExtX * 2), (ch * pad) / Math.max(1, halfExtY * 2));
  const dw = srcRect[2] * scale, dh = srcRect[3] * scale;
  const cellS = baseCellPx * scale;
  const hullOffY = (hullOffSrcY - plumeDownHeadroomSrc * 0.42) * scale;

  const recoil = (!isThumb && sim && eff.weapon) ? (sim.fireImp * sim.fireImp * 0.18 * cellS) : 0;
  const thrustKick = (!isThumb && sim && trig && plumeActEst > 0.04) ? (plumeActEst * 0.11 * cellS) : 0;
  const noz0 = (trig && trig.nozzles && trig.nozzles[0]) ? trig.nozzles[0] : [0, 1, 0, 1];
  const thrustShiftX = -noz0[2] * thrustKick;
  const thrustShiftY = -noz0[3] * thrustKick;
  const sweep = (!isThumb && sim && p.has_turret && (sim.phase === "charge" || sim.phase === "fire")) ? Math.sin(sim.t * 2.1) * 0.24 : 0;
  const aimAngle = sweep - Math.PI * 0.5;
  const fx = Math.cos(aimAngle), fy = Math.sin(aimAngle);
  const lx = -fy, ly = fx;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotRad);
  if (dmg === "destroyed") ctx.filter = "brightness(0.45) contrast(1.1)";

  const fixedRecoilY = (turRect || (rig && rig.is_beam)) ? 0 : recoil;
  if (layer === "lit_bump" && p.normal_rect && normalAtlasImg && srcImg === mainAtlasImg) {
    drawLitBumpRect(ctx, srcImg, srcRect, normalAtlasImg, p.normal_rect, -dw * 0.5 + thrustShiftX, -dh * 0.5 + hullOffY + fixedRecoilY + thrustShiftY, dw, dh, Number(eff.stats.bump_strength ?? 1.15), Number(eff.stats.light_intensity ?? 0.95), state.lightX, state.lightY);
  } else {
    ctx.drawImage(srcImg, srcRect[0], srcRect[1], srcRect[2], srcRect[3], -dw * 0.5 + thrustShiftX, -dh * 0.5 + hullOffY + fixedRecoilY + thrustShiftY, dw, dh);
  }

  if (turRect && mainAtlasImg) {
    const tw = turSrcW * scale, th = turSrcH * scale;
    const turRecoil = (rig && rig.is_beam) ? 0 : recoil;
    ctx.save();
    ctx.translate(pivSrcX * scale - fx * turRecoil, pivSrcY * scale - fy * turRecoil);
    ctx.rotate(sweep);
    ctx.drawImage(mainAtlasImg, turRect[0], turRect[1], turRect[2], turRect[3], -tw * 0.5, -th * 0.5, tw, th);
    ctx.restore();
  }

  const livTint = LIVERY_FILTERS[state.livery];
  if (livTint && layer !== "blueprint" && layer !== "normal") {
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = livTint;
    ctx.fillRect(-halfExtX * scale * 1.15, -halfExtY * scale * 1.15, halfExtX * scale * 2.3, halfExtY * scale * 2.3);
    ctx.globalCompositeOperation = "source-over";
  }

  // Authentic Cosmoteer Barrel-Tip Muzzles, Projectiles, Beams & Hit VFX in 2D Canvas Inspector
  if (!isThumb && sim && sim.hpPct > 0 && sim.phase !== "offline" && mainAtlasImg) {
    const vfx = CATALOG_DATA.vfx_sprites || {};
    const pivX = pivSrcX * scale, pivY = pivSrcY * scale;
    const drawVfxSprite = (key, x, y, wCells, hCells, ang, alpha = 1.0) => {
      const r = vfx[key];
      if (!r) return;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.translate(x, y);
      ctx.rotate(ang);
      const sw = wCells * cellS, sh = hCells * cellS;
      ctx.drawImage(mainAtlasImg, r[0], r[1], r[2], r[3], -sw * 0.5, -sh * 0.5, sw, sh);
      ctx.restore();
    };

    if (rig && rig.is_beam && (sim.phase === "fire" || sim.fireImp > 0.05)) {
      const bPow = sim.phase === "fire" ? (0.85 + 0.15 * Math.sin(sim.t * 26)) : sim.fireImp;
      const muzzles = rig.muzzles || [[1.2, 0]];
      const beamLen = 4.2 * cellS;
      const tgtX = pivX + fx * (muzzles[0][0] * cellS + beamLen);
      const tgtY = pivY + fy * (muzzles[0][0] * cellS + beamLen);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const mz of muzzles) {
        const mx = pivX + fx * (mz[0] * cellS) + lx * (mz[1] * cellS);
        const my = pivY + fy * (mz[0] * cellS) + ly * (mz[1] * cellS);
        const ex = rig.pattern === "twin_beam" ? tgtX : (mx + fx * beamLen);
        const ey = rig.pattern === "twin_beam" ? tgtY : (my + fy * beamLen);
        const segLen = Math.hypot(ex - mx, ey - my);
        const segAng = Math.atan2(ey - my, ex - mx);
        if (rig.trail === "resonance_beam" && vfx.resonance_beam_tex) {
          drawVfxSprite("resonance_beam_tex", (mx + ex) * 0.5, (my + ey) * 0.5, segLen / cellS, 0.95, segAng, bPow);
        } else if ((rig.trail === "mining_twin" || rig.trail === "manipulator_beam") && vfx.salvage_beam_tex) {
          drawVfxSprite("salvage_beam_tex", (mx + ex) * 0.5, (my + ey) * 0.5, segLen / cellS, 0.55, segAng, bPow);
        } else {
          ctx.strokeStyle = rig.glow || eff.weapon?.color || "#ff2838";
          ctx.lineWidth = (rig.trail === "tractor_cone" ? 16 : 9) * bPow * dpr;
          ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(ex, ey); ctx.stroke();
          ctx.strokeStyle = "rgba(255,255,255,0.88)";
          ctx.lineWidth = 3.2 * bPow * dpr;
          ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(ex, ey); ctx.stroke();
        }
        drawVfxSprite(rig.muzzle_sprite, mx, my, rig.muzzle_size[0], rig.muzzle_size[1], segAng, bPow * 0.92);
        if (rig.pattern !== "twin_beam") {
          drawVfxSprite(rig.hit_sprite, ex, ey, rig.muzzle_size[0] * 1.15, rig.muzzle_size[1] * 1.15, sim.t * 4, bPow * 0.9);
        }
      }
      if (rig.pattern === "twin_beam") {
        drawVfxSprite(rig.hit_sprite, tgtX, tgtY, 1.1, 1.1, sim.t * 6, bPow * 0.95);
      }
      ctx.restore();
    } else if (rig && !rig.is_beam) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      if (sim.fireImp > 0.25) {
        const muzzles = rig.muzzles || [[1.2, 0]];
        const mIdx = (rig.pattern === "alternating" && muzzles.length > 1) ? ((Math.max(0, state.shotSeq - 1)) % muzzles.length) : 0;
        const mz = muzzles[mIdx];
        const mx = pivX + fx * (mz[0] * cellS - recoil) + lx * (mz[1] * cellS);
        const my = pivY + fy * (mz[0] * cellS - recoil) + ly * (mz[1] * cellS);
        const fAlpha = Math.min(1, (sim.fireImp - 0.2) * 1.35);
        drawVfxSprite(rig.muzzle_sprite, mx + fx * (rig.muzzle_size[0] * cellS * 0.28), my + fy * (rig.muzzle_size[0] * cellS * 0.28), rig.muzzle_size[0], rig.muzzle_size[1], aimAngle, fAlpha);
      }
      for (const rg of state.canvasRings) {
        const rfx = Math.cos(rg.aimAngle), rfy = Math.sin(rg.aimAngle);
        const rlx = -rfy, rly = rfx;
        const rx = pivX + rfx * ((rg.muzzle[0] + rg.distCells) * cellS) + rlx * (rg.muzzle[1] * cellS);
        const ry = pivY + rfy * ((rg.muzzle[0] + rg.distCells) * cellS) + rly * (rg.muzzle[1] * cellS);
        const k = rg.age / rg.maxAge;
        drawVfxSprite("railgun_ring", rx, ry, 0.75 + k * 0.85, 1.35 + k * 1.4, rg.aimAngle, (1 - k) * 0.85);
      }
      for (const sh of state.canvasShots) {
        const sfxX = Math.cos(sh.aimAngle), sfxY = Math.sin(sh.aimAngle);
        const slx = -sfxY, sly = sfxX;
        const sx = pivX + sfxX * ((sh.muzzle[0] + sh.distCells) * cellS) + slx * (sh.muzzle[1] * cellS);
        const sy = pivY + sfxY * ((sh.muzzle[0] + sh.distCells) * cellS) + sly * (sh.muzzle[1] * cellS);
        drawVfxSprite("blob_glow", sx, sy, sh.rig.shot_size[0] * 1.35, sh.rig.shot_size[1] * 1.65, sh.aimAngle, 0.42);
        ctx.globalCompositeOperation = "source-over";
        drawVfxSprite(sh.rig.shot_sprite, sx, sy, sh.rig.shot_size[0], sh.rig.shot_size[1], sh.rig.trail === "mine_spin" ? sh.age * 4.5 : sh.aimAngle, 1.0);
        ctx.globalCompositeOperation = "lighter";
      }
      for (const ht of state.canvasHits) {
        const hfx = Math.cos(ht.aimAngle), hfy = Math.sin(ht.aimAngle);
        const hlx = -hfy, hly = hfx;
        const hx = pivX + hfx * ((ht.muzzle[0] + ht.distCells) * cellS) + hlx * (ht.muzzle[1] * cellS);
        const hy = pivY + hfy * ((ht.muzzle[0] + ht.distCells) * cellS) + hly * (ht.muzzle[1] * cellS);
        const hk = ht.age / ht.maxAge;
        drawVfxSprite(ht.sprite, hx, hy, 1.25 + hk * 1.15, 1.25 + hk * 1.15, hk * 2.2, 1 - hk);
      }
      ctx.restore();
    }

    if (trig && (sim.phase === "charge" || sim.phase === "fire" || sim.fireImp > 0.04 || state.canvasExhaust.length > 0)) {
      const gridBaseOffY = (-plumeDownHeadroomSrc * 0.42) * scale + thrustShiftY;
      const gridBaseOffX = thrustShiftX;
      const act = Math.max(sim.fireImp, sim.phase === "fire" ? 1.0 : (sim.phase === "charge" ? (0.35 + 0.65 * sim.charge) : 0));
      const isBoost = p.id === "cosmoteer.thruster_boost" || state.overclock;
      const pSz = (isBoost ? trig.boost_plume_size : trig.plume_size) || [3.5, 1.4];
      const lSz = trig.light_size || [2.4, 1.8];
      const plumeKey = isBoost ? "thruster_plume_boost" : "thruster_plume_std";
      const pr = vfx[plumeKey];
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      if (act > 0.03) {
        for (let ni = 0; ni < (trig.nozzles || []).length; ni++) {
          const nz = trig.nozzles[ni];
          const nx = gridBaseOffX + nz[0] * cellS;
          const ny = gridBaseOffY + nz[1] * cellS;
          const ang = Math.atan2(nz[3], nz[2]);
          const flick = 0.94 + 0.08 * Math.sin(sim.t * 38.0 + ni * 1.9);
          drawVfxSprite("thruster_nozzle_glow", nx + nz[2] * cellS * 0.25, ny + nz[3] * cellS * 0.25, lSz[0] * (0.65 + 0.35 * act), lSz[1] * (0.65 + 0.35 * act), ang, act * 0.88);
          if (pr) {
            const pLen = pSz[0] * cellS * (0.42 + 0.58 * act) * flick;
            const pWid = pSz[1] * cellS * (0.72 + 0.28 * act);
            ctx.save();
            ctx.globalAlpha = Math.min(1, 0.35 + 0.65 * act);
            ctx.translate(nx, ny);
            ctx.rotate(ang);
            ctx.drawImage(mainAtlasImg, pr[0], pr[1], pr[2], pr[3], -pLen * 0.04, -pWid * 0.5, pLen, pWid);
            ctx.restore();
          }
        }
      }
      for (const ex of state.canvasExhaust) {
        const k = ex.age / ex.maxAge;
        const exAng = Math.atan2(ex.dy, ex.dx);
        const px = gridBaseOffX + (ex.nx + ex.dx * ex.distCells - ex.dy * ex.lateral * (0.5 + k)) * cellS;
        const py = gridBaseOffY + (ex.ny + ex.dy * ex.distCells + ex.dx * ex.lateral * (0.5 + k)) * cellS;
        const sz = ex.sizeCells * (0.7 + k * 0.85);
        drawVfxSprite(ex.sprite, px, py, sz, sz, exAng + k * 2.1, (1 - k) * 0.82);
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

function renderHeaderSummary() {
  const parts = CATALOG_DATA.parts;
  const nTerran = parts.filter(p => p.item_type === "part").length;
  const nTurret = parts.filter(p => p.has_turret).length;
  const nBp = parts.filter(p => p.verification.blueprint).length;
  const nNorm = parts.filter(p => p.verification.normal).length;
  const nMod = parts.filter(p => isPartModified(p.id)).length;
  const ex = CATALOG_DATA.extraction_summary || {};
  const rea = CATALOG_DATA.rea_summary || {};
  document.getElementById("hdr-summary").textContent =
    `총 ${parts.length}종 (원작 테란 ${nTerran}파트 + 미사일 탄두 5종 + 도어·외벽 2종) · 분리 회전포탑 ${nTurret}종 · 청사진 ${nBp}종 · 노멀맵 ${nNorm}종 · REA 복원 ${rea.shader_count || 18} GPU 셰이더(원작 ${rea.hlsl_source_count || 61} HLSL) · 무기 모션 ${rea.motion_frame_count || 162}프레임(${rea.motion_controller_count || 33} REA 클래스) · 무결성 추출 ${(ex.extracted_files || 12085).toLocaleString()}파일 (누락 ${ex.missing_files || 0}) · DLL v${CATALOG_DATA.dll_version}` +
    (nMod > 0 ? ` · 수정됨 ${nMod}건` : "");
}

function renderTabs() {
  const box = document.getElementById("cat-tabs");
  box.innerHTML = "";
  for (const [cid, clbl] of CATEGORIES) {
    const cnt = CATALOG_DATA.parts.filter(p => {
      if (cid === "all") return true;
      if (cid === "turreted") return p.has_turret;
      if (cid === "modified") return isPartModified(p.id);
      return p.category === cid;
    }).length;
    const b = document.createElement("button");
    b.className = "tab" + (state.category === cid ? " active" : "");
    b.textContent = `${clbl} (${cnt})`;
    b.onclick = () => { state.category = cid; renderTabs(); renderGrid(); };
    box.appendChild(b);
  }
}

function statLine(eff) {
  const s = eff.stats;
  if (eff.weapon) {
    const dps = (eff.weapon.damage / Math.max(0.05, eff.weapon.cooldown)).toFixed(0);
    return `HP ${s.max_health} · DPS ${dps} · 사거리 ${eff.weapon.range}m`;
  }
  if (s.thrust > 0) return `HP ${s.max_health} · 추력 ${s.thrust}N · ${s.mass}t`;
  if (s.shield_hp > 0) return `HP ${s.max_health} · 방어막 ${s.shield_hp}`;
  return `HP ${s.max_health} · 질량 ${s.mass}t` + (s.crew > 0 ? ` · 승무원 ${s.crew}` : "");
}

function renderCardMeta(id) {
  const card = document.querySelector(`.card[data-id="${id}"]`);
  const p = CATALOG_DATA.parts.find(x => x.id === id);
  if (!card || !p) return;
  const eff = getEffectivePart(p);
  card.querySelector(".card-stats").textContent = statLine(eff);
  drawPartToCanvas(card.querySelector("canvas"), eff, { isThumb: true });
}

function renderGrid() {
  const grid = document.getElementById("part-grid");
  grid.innerHTML = "";
  const q = state.search.trim().toLowerCase();
  const filtered = CATALOG_DATA.parts.filter(p => {
    if (state.category === "turreted" && !p.has_turret) return false;
    else if (state.category === "modified" && !isPartModified(p.id)) return false;
    else if (!["all", "turreted", "modified"].includes(state.category) && p.category !== state.category) return false;
    if (!q) return true;
    const resKeys = Object.keys(p.resources || {}).join(" ");
    return `${p.label} ${p.en_label} ${p.id} ${p.group} ${resKeys}`.toLowerCase().includes(q);
  });

  for (const p of filtered) {
    const eff = getEffectivePart(p);
    const card = document.createElement("div");
    card.className = "card" + (p.id === state.selectedId ? " selected" : "");
    card.dataset.id = p.id;
    card.onclick = () => selectPart(p.id);
    card.innerHTML = `
      <div class="thumb-wrap">
        <canvas width="192" height="124"></canvas>
        <span class="badge-tl">${p.size_label} · ${p.group}</span>
        <span class="badge-tr">${p.verification.normal ? "NORM" : "2D"}</span>
        ${p.has_turret ? '<span class="badge-tur">1:1 회전포탑</span>' : ""}
        ${isPartModified(p.id) ? '<span class="badge-mod">수정됨 ★</span>' : ""}
      </div>
      <div class="card-body">
        <div class="card-title">${p.label}</div>
        <div class="card-sub">${p.id}</div>
        <div class="card-stats">${statLine(eff)}</div>
      </div>`;
    grid.appendChild(card);
    drawPartToCanvas(card.querySelector("canvas"), eff, { isThumb: true });
  }
}

function selectPart(id) {
  state.selectedId = id;
  state.rotDeg = 0;
  state.canvasShots = [];
  state.canvasRings = [];
  state.canvasHits = [];
  state.canvasExhaust = [];
  document.querySelectorAll(".card.selected").forEach(el => el.classList.remove("selected"));
  const cur = document.querySelector(`.card[data-id="${id}"]`);
  if (cur) cur.classList.add("selected");
  renderInspector();
}

function renderDerivedChips() {
  const p = CATALOG_DATA.parts.find(x => x.id === state.selectedId);
  if (!p) return;
  const eff = getEffectivePart(p);
  const v = p.verification;
  const vChips = [
    ["단면(Cutaway)", v.cutaway],
    ["외장(Roof)", v.roof],
    ...(p.has_turret ? [["1:1 포탑(Turret)", v.turret]] : []),
    ["청사진(Blueprint)", v.blueprint],
    ["노멀맵(Normal)", v.normal],
    ...(v.damage_33_66 ? [["손상(_33/_66)", true]] : []),
    ...(p.motion ? [
      [`REA 모션: ${p.motion.motion_mode} (${(p.motion.fire_sequence || []).length}f · ${p.motion.rotate_speed_deg || 0}°/s${p.motion.fire_delay ? ` · 선충전 ${p.motion.fire_delay}s` : ""})`, true],
      ...((p.motion.rea_controllers || []).length ? [[`REA DLL: ${(p.motion.rea_controllers || []).slice(0, 3).join(", ")}`, true]] : []),
    ] : []),
  ];
  document.getElementById("verify-chips").innerHTML =
    vChips.map(([lbl, ok]) => `<span class="chip ${ok ? "ok" : ""}">${ok ? "✓" : "·"} ${lbl}</span>`).join("") +
    p.verification.source_layers.map(l => `<span class="chip"><strong>${l}</strong></span>`).join("");

  const rBox = document.getElementById("resource-chips");
  rBox.innerHTML = "";
  const entries = Object.entries(p.resources || {});
  if (!entries.length) {
    rBox.innerHTML = `<span class="chip">건조 자원 없음</span>`;
  } else {
    for (const [rk, rv] of entries) {
      const sp = document.createElement("span");
      sp.className = "chip res-chip";
      const rRect = CATALOG_DATA.resource_icons?.[rk];
      if (rRect && mainAtlasImg) {
        const cv = document.createElement("canvas");
        cv.width = 18; cv.height = 18;
        cv.getContext("2d").drawImage(mainAtlasImg, rRect[0], rRect[1], rRect[2], rRect[3], 0, 0, 18, 18);
        sp.appendChild(cv);
      }
      const tx = document.createElement("span");
      tx.innerHTML = `${rk} <strong>×${rv}</strong>`;
      sp.appendChild(tx);
      rBox.appendChild(sp);
    }
  }

  if (eff.weapon) {
    const mult = state.overclock ? 1.65 : 1.0;
    const dps = (eff.weapon.damage * mult) / Math.max(0.05, eff.weapon.cooldown);
    document.getElementById("weapon-dps-lbl").textContent =
      `DPS ${dps.toFixed(0)}${state.overclock ? " (OC)" : ""} · 사거리 ${eff.weapon.range}m`;
  }
}

function addSliderRow(box, label, val, min, max, step, onChange) {
  const row = document.createElement("div");
  row.className = "ctrl-row";
  row.innerHTML = `<label>${label}</label><input type="range" min="${min}" max="${max}" step="${step}" value="${val}" /><input type="number" min="${min}" max="${max}" step="${step}" value="${val}" />`;
  const rng = row.querySelector('input[type="range"]');
  const num = row.querySelector('input[type="number"]');
  const apply = v => { const n = Number(v); if (Number.isNaN(n)) return; rng.value = n; num.value = n; onChange(n); };
  rng.oninput = () => apply(rng.value);
  num.onchange = () => apply(num.value);
  box.appendChild(row);
}

function renderInspector() {
  const p = CATALOG_DATA.parts.find(x => x.id === state.selectedId);
  if (!p) return;
  const eff = getEffectivePart(p);
  document.getElementById("insp-title").textContent = p.label;
  document.getElementById("insp-id").textContent = `${p.id}  ·  ${p.en_label}`;
  document.getElementById("insp-badge").textContent = `${p.group} · ${p.size_label}`;
  document.getElementById("insp-source").textContent = `원본 규칙: Data/${p.source_rules}`;

  const pbar = document.getElementById("preview-controls");
  pbar.innerHTML = "";
  const layerOpts = [
    ["cutaway", "완성 단면"],
    ...(p.has_turret ? [["composite", "베이스+포탑"], ["base", "포탑제거 베이스"], ["turret", "포탑 단독"]] : []),
    ["roof", "외장 지붕"],
    ["lit_bump", "범프+조명"],
    ["blueprint", "청사진"],
    ["normal", "노멀맵"],
    ["compare_roof", "단면↔외장"],
  ];
  for (const [lid, llbl] of layerOpts) {
    const b = document.createElement("button");
    b.className = "pill" + (eff.layer === lid ? " active" : "");
    b.textContent = llbl;
    b.onclick = () => { state.partLayerOverride[p.id] = lid; renderInspector(); };
    pbar.appendChild(b);
  }
  if (p.item_type === "door") {
    const db = document.createElement("button");
    db.className = "pill" + (state.doorOpen ? " active" : "");
    db.textContent = state.doorOpen ? "해치: 개방(Open)" : "해치: 밀폐(Closed)";
    db.onclick = () => { state.doorOpen = !state.doorOpen; renderInspector(); };
    pbar.appendChild(db);
  }
  const rb = document.createElement("button");
  rb.className = "pill";
  rb.textContent = `회전 ${state.rotDeg}° ↻`;
  rb.onclick = () => { state.rotDeg = (state.rotDeg + 90) % 360; renderInspector(); };
  pbar.appendChild(rb);

  const sbox = document.getElementById("stats-controls");
  sbox.innerHTML = "";
  const s = eff.stats;
  addSliderRow(sbox, "최대 체력(HP)", s.max_health, 250, 60000, 250, v => setPartField(p.id, "stats", "max_health", v));
  addSliderRow(sbox, "질량 (t)", s.mass, 0.1, 80, 0.25, v => setPartField(p.id, "stats", "mass", v));
  if (s.crew > 0 || p.category === "crew") {
    addSliderRow(sbox, "승무원 정원", s.crew, 0, 24, 1, v => setPartField(p.id, "stats", "crew", v));
  }
  if (s.thrust > 0 || p.category === "flight") {
    addSliderRow(sbox, "추진력 (N)", s.thrust, 0, 20000, 100, v => setPartField(p.id, "stats", "thrust", v));
  }
  if (s.shield_hp > 0 || p.id.includes("shield")) {
    addSliderRow(sbox, "방어막 내구도", s.shield_hp, 0, 90000, 1000, v => setPartField(p.id, "stats", "shield_hp", v));
  }
  addSliderRow(sbox, "범프 강도", s.bump_strength, 0.0, 2.4, 0.05, v => setPartField(p.id, "stats", "bump_strength", v));
  addSliderRow(sbox, "광원 강도", s.light_intensity, 0.0, 2.0, 0.05, v => setPartField(p.id, "stats", "light_intensity", v));

  const wSec = document.getElementById("sec-weapon");
  const wBox = document.getElementById("weapon-controls");
  if (eff.weapon) {
    wSec.style.display = "flex";
    wBox.innerHTML = "";
    const w = eff.weapon;
    addSliderRow(wBox, "단발 피해량", w.damage, 20, 12000, 20, v => setPartField(p.id, "weapon", "damage", v));
    addSliderRow(wBox, "재장전(s)", w.cooldown, 0.08, 8.0, 0.02, v => setPartField(p.id, "weapon", "cooldown", v));
    addSliderRow(wBox, "사거리(m)", w.range, 60, 750, 10, v => setPartField(p.id, "weapon", "range", v));
    addSliderRow(wBox, "탄속(m/s)", w.speed, 100, 1400, 10, v => setPartField(p.id, "weapon", "speed", v));
    addSliderRow(wBox, "사격각(°)", w.firing_arc_deg, 5, 360, 5, v => setPartField(p.id, "weapon", "firing_arc_deg", v));
    addSliderRow(wBox, "관통력", w.penetration, 0, 30, 1, v => setPartField(p.id, "weapon", "penetration", v));
    addSliderRow(wBox, "발열량", w.heat, 0, 250, 2, v => setPartField(p.id, "weapon", "heat", v));
  } else {
    wSec.style.display = "none";
  }

  renderDerivedChips();
  renderPreview();
}

function renderPreview() {
  const p = CATALOG_DATA.parts.find(x => x.id === state.selectedId);
  if (!p) return;
  const eff = getEffectivePart(p);
  if (state.previewEngine === "godot" && state.godotReady) {
    computeLiveSimSnapshot();
    pushStateToGodot();
    return;
  }
  drawPartToCanvas(document.getElementById("preview-canvas"), eff, { isThumb: false });
}

function resetSelectedPart() {
  delete state.overrides[state.selectedId];
  delete state.partLayerOverride[state.selectedId];
  saveState();
  renderHeaderSummary();
  renderTabs();
  renderCardMeta(state.selectedId);
  renderInspector();
  showToast("선택 파트를 원작 기본 수치로 복원했습니다.");
}

function resetAllOverrides() {
  state.overrides = {};
  state.partLayerOverride = {};
  state.globalLayer = "composite";
  state.globalDamage = "intact";
  state.livery = "default";
  saveState();
  syncToolbarUi();
  renderHeaderSummary();
  renderTabs();
  renderGrid();
  renderInspector();
  showToast("전체 파트 수치 및 레이어를 초기화했습니다.");
}

function downloadBlob(filename, content) {
  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

function exportPartOverridesJson() {
  const out = {};
  for (const p of CATALOG_DATA.parts) {
    if (p.item_type !== "part") continue;
    out[p.id] = getEffectivePart(p).stats;
  }
  downloadBlob("cosmoteer_part_overrides.json", JSON.stringify(out, null, 2));
  showToast("cosmoteer_part_overrides.json 저장 완료");
}

function exportWeaponOverridesJson() {
  const out = {};
  for (const p of CATALOG_DATA.parts) {
    if (!p.weapon) continue;
    const w = getEffectivePart(p).weapon;
    out[p.id] = {
      damage: w.damage,
      fire_interval: w.cooldown,
      range: w.range,
      projectile_speed: w.speed,
      firing_arc_deg: w.firing_arc_deg,
      pierce: w.penetration,
    };
  }
  downloadBlob("cosmoteer_weapon_overrides.json", JSON.stringify(out, null, 2));
  showToast("cosmoteer_weapon_overrides.json 저장 완료 (CombatSystems 호환)");
}

function exportBackupJson() {
  downloadBlob("cosmoteer_live_catalog_backup.json", JSON.stringify({
    schema_version: 1,
    globalLayer: state.globalLayer,
    globalDamage: state.globalDamage,
    livery: state.livery,
    overrides: state.overrides,
  }, null, 2));
  showToast("카탈로그 백업 JSON을 저장했습니다.");
}

function importBackupJson(ev) {
  const file = ev.target.files?.[0];
  if (!file) return;
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const d = JSON.parse(String(rd.result));
      if (d.globalLayer) state.globalLayer = d.globalLayer;
      if (d.globalDamage) state.globalDamage = d.globalDamage;
      if (d.livery) state.livery = d.livery;
      if (d.overrides) state.overrides = d.overrides;
      saveState();
      syncToolbarUi();
      renderHeaderSummary();
      renderTabs();
      renderGrid();
      renderInspector();
      showToast("백업 JSON을 불러왔습니다.");
    } catch (e) { showToast("올바른 JSON 파일이 아닙니다."); }
  };
  rd.readAsText(file);
  ev.target.value = "";
}

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(showToast._tid);
  showToast._tid = setTimeout(() => t.classList.remove("show"), 2500);
}

async function init() {
  loadSavedState();
  applyGridZoomCss();
  syncToolbarUi();
  [mainAtlasImg, normalAtlasImg, damageAtlasImg, bpAtlasImg] = await Promise.all([
    loadImage(CATALOG_DATA.atlas_uri),
    loadImage(CATALOG_DATA.normal_atlas_uri),
    loadImage(CATALOG_DATA.damage_atlas_uri),
    loadImage(CATALOG_DATA.blueprint_atlas_uri),
  ]);

  document.getElementById("search-input").addEventListener("input", e => {
    state.search = e.target.value;
    renderGrid();
  });

  const pCanvas = document.getElementById("preview-canvas");
  const moveLight = ev => {
    const r = pCanvas.getBoundingClientRect();
    state.lightX = Math.max(0.05, Math.min(0.95, (ev.clientX - r.left) / r.width));
    state.lightY = Math.max(0.05, Math.min(0.95, (ev.clientY - r.top) / r.height));
    renderPreview();
  };
  pCanvas.addEventListener("pointerdown", moveLight);
  pCanvas.addEventListener("pointermove", ev => { if (ev.buttons === 1) moveLight(ev); });

  renderHeaderSummary();
  renderTabs();
  renderGrid();
  renderInspector();

  window.addEventListener("message", ev => {
    if (!ev || !ev.data) return;
    if (ev.data.type === "cosmo_godot_ready") {
      state.godotReady = true;
      syncToolbarUi();
      pushStateToGodot({ reset_camera: true, zoom: state.godotZoom });
    } else if (ev.data.type === "cosmo_godot_zoom" && typeof ev.data.zoom === "number") {
      state.godotZoom = ev.data.zoom;
      syncToolbarUi();
    }
  });
  bootGodotPreviewIfNeeded();
}

init();
</script>
</body>
</html>
"""


EXPORT_PRESETS_CFG = """[preset.0]

name="Catalog Web Preview"
platform="Web"
runnable=true
advanced_options=false
dedicated_server=false
custom_features="catalog_preview"
export_filter="all_resources"
include_filter="*.json,*.txt,*.gdshader"
exclude_filter="offline_catalog/*,extracted_assets/*,analysis/*,tools/*,tests/*,assets/bundled/sfx/*"
export_path="offline_catalog/godot_preview/index.html"
patches=PackedStringArray()
encryption_include_filters=""
encryption_exclude_filters=""
seed=0
encrypt_pck=false
encrypt_directory=false
script_export_mode=2

[preset.0.options]

custom_template/debug=""
custom_template/release=""
variant/extensions_support=false
variant/thread_support=false
vram_texture_compression/for_desktop=true
vram_texture_compression/for_mobile=false
html/export_icon=false
html/custom_html_shell=""
html/head_include="<style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#040a13}#status{background:#040a13 !important;}</style><script>window.__COSMO_PREVIEW_SEQ=0;window.__COSMO_PREVIEW_JSON='';window.addEventListener('message',function(ev){if(ev&&ev.data&&ev.data.type==='cosmo_preview_state'){window.__COSMO_PREVIEW_JSON=JSON.stringify(ev.data.payload||{});window.__COSMO_PREVIEW_SEQ++;}});</script>"
html/canvas_resize_policy=2
html/focus_canvas_on_start=false
html/experimental_virtual_keyboard=false
progressive_web_app/enabled=false
progressive_web_app/ensure_cross_origin_isolation_headers=false
"""


def export_godot_web_preview(godot_bin: Path) -> bool:
    GODOT_PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    preset_path = ROOT / "export_presets.cfg"
    try:
        preset_path.write_text(EXPORT_PRESETS_CFG, encoding="utf-8")
        cmd = [
            str(godot_bin),
            "--headless",
            "--path",
            str(ROOT),
            "--export-release",
            "Catalog Web Preview",
            str(GODOT_PREVIEW_DIR / "index.html"),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
        return proc.returncode == 0 and (GODOT_PREVIEW_DIR / "index.wasm").is_file()
    finally:
        if preset_path.exists():
            preset_path.unlink()


def main() -> int:
    parser = argparse.ArgumentParser(description="Build Cosmoteer RAI-Art style Live & Offline Part Catalog.")
    parser.add_argument("--export-godot", action="store_true", help="Also export Godot 4.7 WebGL2 preview into offline_catalog/godot_preview/")
    parser.add_argument("--godot-bin", type=Path, default=Path(os.environ.get("GODOT_BIN", r"d:\Github\GoDotProjects\Godot_v4.7.2-stable_win64_console.exe")))
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / ".gdignore").write_text("Ignore generated web catalog assets in Godot importer.\n", encoding="utf-8")

    data_root = resolve_data_root()
    payload = build_catalog_payload(data_root)
    json_str = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    html = HTML_TEMPLATE.replace("__CATALOG_JSON__", json_str)
    OUT_HTML.write_text(html, encoding="utf-8")

    godot_ok = (GODOT_PREVIEW_DIR / "index.wasm").is_file()
    if args.export_godot and args.godot_bin.is_file():
        godot_ok = export_godot_web_preview(args.godot_bin)

    size_kb = OUT_HTML.stat().st_size / 1024.0
    print(
        f"COSMOTEER_LIVE_CATALOG_OK path={OUT_HTML} items={len(payload['parts'])} "
        f"godot_webgl={godot_ok} html_size={size_kb:.1f}KB"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
