#!/usr/bin/env python3
"""
Scrap to Starship (Forge-GameDev-Rai-art) — 100% Offline Self-Contained Part Asset & Data Catalog Builder.

Reads LIVE SSOT game data directly from forge/Templates/captain-forever:
  - scripts/part_catalog.gd (57 buildable catalog entries)
  - scripts/balance.gd (61 MODULES + 17 WEAPONS + CELL=42)
  - data/part_tuning_runtime.txt (CSV tuning metadata & themes)
  - scripts/cosmoteer_assets.gd + assets/cosmoteer/web_atlas.json + web_atlas_*.txt (WebP atlas base64)
  - scripts/cosmoteer_weapon_data.gd (EXTRA_STATS + ROSTER_ITEMS)
  - scripts/ship_interior_sim.gd (part_gen_watts / part_load_watts)
  - assets/bulkhead_sprites/manifest.json + 80 baked Bulkhead(B01~B10) & Door(D01~D10) albedo + normal maps

Outputs a single zero-dependency offline HTML application:
  - forge/Templates/captain-forever/offline_catalog/index.html
"""

import base64
import csv
import json
import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "offline_catalog"
OUT_HTML = OUT_DIR / "index.html"


def read_text(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8")


def parse_gd_dict_entries(block: str) -> dict:
    """Parse single-line GDScript const Dictionary entries like `"key": {...},` into Python dicts."""
    result = {}
    for line in block.splitlines():
        s = line.strip()
        if not s or s.startswith("#"):
            continue
        m = re.match(r'^"([^"]+)"\s*:\s*\{(.*)\}\s*,?\s*(#.*)?$', s)
        if not m:
            continue
        key = m.group(1)
        inner = m.group(2)
        entry = {}
        # Extract footprint Vector2i array if present
        fp_m = re.search(r'"footprint"\s*:\s*\[([^\]]*)\]', inner)
        if fp_m:
            pts = [[int(a), int(b)] for a, b in re.findall(r'Vector2i\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)', fp_m.group(1))]
            entry["footprint"] = pts
            inner = inner[:fp_m.start()] + inner[fp_m.end():]
        else:
            entry["footprint"] = [[0, 0]]
        # Extract string fields
        for k, v in re.findall(r'"([^"]+)"\s*:\s*"([^"]*)"', inner):
            entry[k] = v
        # Extract numeric & bool fields
        for k, v in re.findall(r'"([^"]+)"\s*:\s*(-?\d+(?:\.\d+)?|true|false)\b', inner):
            if v == "true":
                entry[k] = True
            elif v == "false":
                entry[k] = False
            elif "." in v:
                entry[k] = float(v)
            else:
                entry[k] = int(v)
        result[key] = entry
    return result


def extract_const_block(text: str, const_name: str, open_ch: str = "{", close_ch: str = "}") -> str:
    m = re.search(rf'const\s+{re.escape(const_name)}\s*:=\s*\{open_ch}', text)
    if not m:
        return ""
    start = m.end()
    depth = 1
    i = start
    while i < len(text) and depth > 0:
        ch = text[i]
        if ch == open_ch:
            depth += 1
        elif ch == close_ch:
            depth -= 1
        i += 1
    return text[start : i - 1]


def parse_part_catalog_entries(text: str) -> list:
    block = extract_const_block(text, "ENTRIES", "[", "]")
    entries = []
    for line in block.splitlines():
        s = line.strip()
        if not s or s.startswith("#") or not s.startswith("{"):
            continue
        item = {}
        for k, v in re.findall(r'"([^"]+)"\s*:\s*"([^"]*)"', s):
            item[k] = v
        for k, v in re.findall(r'"([^"]+)"\s*:\s*(true|false)', s):
            item[k] = (v == "true")
        if "kind" in item:
            entries.append(item)
    return entries


def parse_module_to_cosmo(text: str) -> dict:
    block = extract_const_block(text, "MODULE_TO_COSMO", "{", "}")
    out = {}
    for k, v in re.findall(r'"([^"]+)"\s*:\s*"([^"]+)"', block):
        out[k] = v
    return out


def parse_watts_fn(text: str, fn_name: str) -> dict:
    m = re.search(rf'static func {re.escape(fn_name)}\(kind: String\) -> float:(.*?)\nstatic func |\Z', text, re.S)
    if not m:
        return {}
    body = m.group(1)
    out = {}
    for line in body.splitlines():
        s = line.strip()
        if "return" not in s or not s.startswith('"'):
            continue
        rm = re.search(r'return\s+(-?\d+(?:\.\d+)?)', s)
        if not rm:
            continue
        val = float(rm.group(1))
        for k in re.findall(r'"([^"]+)"', s.split("return")[0]):
            out[k] = val
    return out


def load_part_tuning_csv() -> dict:
    rows = {}
    csv_path = ROOT / "data" / "part_tuning_runtime.txt"
    if not csv_path.exists():
        return rows
    with csv_path.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            pid = (row.get("id") or "").strip()
            if pid:
                rows[pid] = {k: (v.strip() if isinstance(v, str) else v) for k, v in row.items()}
    return rows


def file_to_data_uri(path: Path, mime: str = "image/png") -> str:
    if not path.exists():
        return ""
    raw = path.read_bytes()
    return f"data:{mime};base64," + base64.b64encode(raw).decode("ascii")


def build_data_payload() -> dict:
    balance_gd = read_text("scripts/balance.gd")
    catalog_gd = read_text("scripts/part_catalog.gd")
    cosmo_assets_gd = read_text("scripts/cosmoteer_assets.gd")
    weapon_data_gd = read_text("scripts/cosmoteer_weapon_data.gd")
    sim_gd = read_text("scripts/ship_interior_sim.gd")

    modules = parse_gd_dict_entries(extract_const_block(balance_gd, "MODULES"))
    weapons = parse_gd_dict_entries(extract_const_block(balance_gd, "WEAPONS"))
    extra_weapon_stats = parse_gd_dict_entries(extract_const_block(weapon_data_gd, "EXTRA_STATS"))
    catalog_entries = parse_part_catalog_entries(catalog_gd)
    module_to_cosmo = parse_module_to_cosmo(cosmo_assets_gd)
    tuning_csv = load_part_tuning_csv()
    gen_watts = parse_watts_fn(sim_gd, "part_gen_watts")
    load_watts = parse_watts_fn(sim_gd, "part_load_watts")

    # Load Cosmoteer WebP atlas inline
    atlas_dir = ROOT / "assets" / "cosmoteer"
    atlas_meta = json.loads((atlas_dir / "web_atlas.json").read_text(encoding="utf-8"))
    b64_chunks = []
    for cname in atlas_meta.get("chunks", []):
        b64_chunks.append((atlas_dir / cname).read_text(encoding="utf-8").strip())
    atlas_fmt = str(atlas_meta.get("format", "webp")).lower()
    atlas_data_uri = f"data:image/{atlas_fmt};base64," + "".join(b64_chunks)
    atlas_parts = atlas_meta.get("parts", {})

    # Load ShipParts_AC (Style A Industrial Metal & Style C Stylized — intact + destroyed color & OpenGL normal atlases)
    ac_dir = ROOT / "assets" / "ship_parts_ac"
    ac_kind_map = {}
    ac_entries = {}
    ac_atlases = {}
    ac_damage_intent = {}
    if (ac_dir / "kind_to_ac.json").exists() and (ac_dir / "atlas_layout.json").exists():
        ac_kind_map = json.loads((ac_dir / "kind_to_ac.json").read_text(encoding="utf-8"))
        ac_layout = json.loads((ac_dir / "atlas_layout.json").read_text(encoding="utf-8"))
        ac_entries = ac_layout.get("entries", {})
        for kname, fname in (
            ("A_color", "A_color.webp"),
            ("A_normal_gl", "A_normal_gl.webp"),
            ("C_color", "C_color.webp"),
            ("C_normal_gl", "C_normal_gl.webp"),
            ("A_destroyed_color", "A_destroyed_color.webp"),
            ("A_destroyed_normal_gl", "A_destroyed_normal_gl.webp"),
            ("C_destroyed_color", "C_destroyed_color.webp"),
            ("C_destroyed_normal_gl", "C_destroyed_normal_gl.webp"),
        ):
            p_webp = ac_dir / fname
            if p_webp.exists():
                ac_atlases[kname] = file_to_data_uri(p_webp, "image/webp")
        dp_path = ac_dir / "destruction_plan.json"
        if dp_path.exists():
            dp_doc = json.loads(dp_path.read_text(encoding="utf-8"))
            for rec in dp_doc.get("records", []):
                pid = str(rec.get("part_id", ""))
                if pid:
                    ac_damage_intent[pid] = str(rec.get("damage_intent_ko", ""))

    # Assemble complete module list (all 57 PartCatalog entries + extra base modules like core/beam4/wedge_long/scrap)
    cat_by_kind = {e["kind"]: e for e in catalog_entries}
    extra_meta = {
        "core": {"label": "지휘 코어 (CORE)", "category": "utility", "source": "기본", "default_enabled": True},
        "beam4": {"label": "4칸 빔 (BEAM-4)", "category": "defense", "source": "기본", "default_enabled": False},
        "wedge_long": {"label": "긴 쐐기 장갑 (LONG WEDGE)", "category": "defense", "source": "기본", "default_enabled": False},
        "scrap": {"label": "고철 잔해 (SCRAP)", "category": "utility", "source": "기본", "default_enabled": False},
    }
    ordered_kinds = [e["kind"] for e in catalog_entries]
    for k in extra_meta:
        if k not in cat_by_kind and k in modules:
            ordered_kinds.append(k)
    for k in modules:
        if k not in ordered_kinds:
            ordered_kinds.append(k)

    parts_out = []
    for kind in ordered_kinds:
        spec = modules.get(kind, {})
        cinfo = cat_by_kind.get(kind, extra_meta.get(kind, {"label": spec.get("label", kind), "category": "utility", "source": "기본", "default_enabled": True}))
        trow = tuning_csv.get(kind, {})
        cosmo_id = module_to_cosmo.get(kind, spec.get("cosmo_id", ""))
        atlas_rects = atlas_parts.get(cosmo_id, {}) if cosmo_id else {}
        ac_part_id = ac_kind_map.get(kind, "")
        ac_rect = ac_entries.get(ac_part_id, {}).get("rect") if ac_part_id else None

        # Weapon spec linkage
        w_key = "missile" if kind == "missile_launcher" else ("mini_missile" if kind == "mini_missile_launcher" else kind)
        wspec = weapons.get(w_key, {})
        ex_w = extra_weapon_stats.get(cosmo_id, {}) if cosmo_id else {}

        base_hull = float(trow.get("hull", spec.get("hp", 20.0)) or spec.get("hp", 20.0))
        hp_effective = round(base_hull * 2.0, 2) # Balance.DURABILITY_MULTIPLIER = 2.0
        mass = float(trow.get("mass", spec.get("mass", 1.0)) or spec.get("mass", 1.0))
        power = float(trow.get("power", spec.get("power", 0.0)) or spec.get("power", 0.0))
        shield = int(float(trow.get("shield", spec.get("shield", 0)) or spec.get("shield", 0)))
        coverage_mass = float(trow.get("coverage_mass", spec.get("coverage_mass", 0.0)) or spec.get("coverage_mass", 0.0))
        actuator = str(spec.get("actuator", ""))
        force = float(spec.get("force", 0.0))
        if actuator == "forward" and trow.get("thrust"):
            force = float(trow["thrust"])
        elif actuator == "reverse" and trow.get("reverse_thrust"):
            force = float(trow["reverse_thrust"])
        elif actuator == "turn" and trow.get("rcs_thrust"):
            force = float(trow["rcs_thrust"])

        fp = spec.get("footprint", [[0, 0]])
        min_x = min((p[0] for p in fp), default=0)
        max_x = max((p[0] for p in fp), default=0)
        min_y = min((p[1] for p in fp), default=0)
        max_y = max((p[1] for p in fp), default=0)
        w_cells = max_x - min_x + 1
        h_cells = max_y - min_y + 1

        weapon_block = None
        if wspec:
            weapon_block = {
                "weapon_key": w_key,
                "damage": float(wspec.get("damage", 10.0)),
                "cooldown": float(wspec.get("cooldown", 0.5)),
                "speed": float(wspec.get("speed", 680.0)),
                "range": float(wspec.get("range", ex_w.get("range", 260.0))),
                "heat": float(wspec.get("heat", 8.0)),
                "ammo_cost": int(wspec.get("ammo_cost", 0)),
                "firing_arc_deg": float(wspec.get("firing_arc_deg", ex_w.get("firing_arc_deg", 120.0))),
                "penetration": float(wspec.get("penetration", 0.0)),
                "aoe_radius": float(ex_w.get("aoe_radius", 0.0)),
                "shield_mult": float(wspec.get("shield_mult", ex_w.get("shield_damage_mult", 1.0))),
                "ignite": float(ex_w.get("ignite_intensity", 0.0)),
                "color": "#" + str(wspec.get("color", "6ef2ff")).lstrip("#"),
            }

        parts_out.append({
            "kind": kind,
            "item_type": "module",
            "label": str(cinfo.get("label", spec.get("label", kind))),
            "en_label": str(spec.get("label", kind)),
            "description": str(trow.get("description", f"{cinfo.get('source', '기본')} 설치용 함선 모듈 ({w_cells}x{h_cells})")),
            "category": str(cinfo.get("category", "utility")),
            "source": str(cinfo.get("source", "기본")),
            "default_enabled": bool(cinfo.get("default_enabled", True)),
            "in_build_catalog": kind in cat_by_kind,
            "cosmo_id": cosmo_id,
            "atlas_rects": atlas_rects,
            "ac_part_id": ac_part_id,
            "ac_rect": ac_rect,
            "damage_intent_ko": ac_damage_intent.get(ac_part_id, "") if ac_part_id else "",
            "footprint": fp,
            "size_label": f"{w_cells}x{h_cells}",
            "shape": str(spec.get("shape", "rect")),
            "fill": "#" + str(spec.get("fill", "334661")).lstrip("#"),
            "stroke": "#" + str(spec.get("stroke", "a9bed9")).lstrip("#"),
            "actuator": actuator,
            "stats": {
                "hull": base_hull,
                "hp": hp_effective,
                "mass": mass,
                "power": power,
                "gen_watts": float(gen_watts.get(kind, 0.0)),
                "load_watts": float(load_watts.get(kind, 0.0)),
                "shield": shield,
                "coverage_mass": coverage_mass,
                "force": force,
                "ammo": int(float(trow.get("ammo", spec.get("ammo", 0)) or 0)),
                "capacity": int(float(trow.get("capacity", spec.get("capacity", 0)) or 0)),
                "ammo_type": str(trow.get("ammo_type", spec.get("ammo_type", ""))),
                "bump_strength": 1.15,
                "light_intensity": 0.85,
            },
            "meta": {
                "material": str(trow.get("material", "standard")),
                "grade": str(trow.get("grade", "common")),
                "design_theme": str(trow.get("design_theme", "terran_human")),
                "theme_code": str(trow.get("theme_code", "TH")),
                "themed_name": str(trow.get("themed_name", spec.get("label", kind))),
                "visual_layer": "composite" if ("cutaway" in atlas_rects and "turret" in atlas_rects) else ("cutaway" if "cutaway" in atlas_rects else "vector"),
                "art_style": "inherit",
                "ac_view": "lit_bump",
                "damage_state": "inherit",
            },
            "weapon": weapon_block,
        })

    # Load Bulkhead (Rai B01~B10 + 12-Tier BH_01~BH_12) & Door (D01~D10) baked sprites + normal maps inline!
    bh_manifest = json.loads((ROOT / "assets" / "bulkhead_sprites" / "manifest.json").read_text(encoding="utf-8"))
    bh12_tiers_by_id = {}
    bh12_json_path = ROOT / "assets" / "bulkhead_12tier" / "bulkhead_tiers.json"
    if bh12_json_path.exists():
        for t in json.loads(bh12_json_path.read_text(encoding="utf-8")).get("tiers", []):
            bh12_tiers_by_id[t["id"]] = t
    bh12_tiles_dir = ROOT / "assets" / "bulkhead_12tier" / "tiles"

    for idx, bm in enumerate(bh_manifest.get("bulkheads", [])):
        bid = bm["id"]
        bdir = ROOT / "assets" / "bulkhead_sprites" / "bulkheads"
        if bid.startswith("BH_") and bid in bh12_tiers_by_id:
            t = bh12_tiers_by_id[bid]
            tiles_uris = {}
            for tn in ("straight_ns", "corner_ne", "tee_nes", "cross_nesw", "end_n", "isolated"):
                tp = bh12_tiles_dir / f"{bid}_{tn}.webp"
                if tp.exists():
                    tiles_uris[tn] = file_to_data_uri(tp, "image/webp")
            tnum = int(t["tier"])
            parts_out.append({
                "kind": f"bulkhead_{bid}",
                "art_id": bid,
                "item_type": "bulkhead_12tier",
                "label": f"{bid} · T{tnum:02d} {t['name_ko']}",
                "en_label": f"BULKHEAD TIER {tnum:02d}",
                "description": f"[{t['tech_band']}] {t['visual_description']} · {t['role']} ({t['tradeoff']})",
                "category": "bulkhead_12tier",
                "source": "12-Tier",
                "default_enabled": False,
                "in_build_catalog": True,
                "footprint": [[0, 0]],
                "size_label": "42px",
                "fill": "#485f76",
                "stroke": "#74f2ce",
                "tier": f"T{tnum:02d} {t['tech_band']}",
                "tier_num": tnum,
                "sprites": {
                    "seg_albedo": file_to_data_uri(bdir / f"{bid}_seg.png", "image/png"),
                    "seg_normal": file_to_data_uri(bdir / f"{bid}_seg_n.png", "image/png"),
                    "hub_albedo": file_to_data_uri(bdir / f"{bid}_hub.png", "image/png"),
                    "hub_normal": file_to_data_uri(bdir / f"{bid}_hub_n.png", "image/png"),
                },
                "autotiles": tiles_uris,
                "stats": {
                    "max_hp": float(t["max_hp"]),
                    "mass_kg": float(t["mass_kg"]),
                    "build_credit": float(t["build_credit"]),
                    "kinetic_resist_pct": float(t["kinetic_resist_pct"]),
                    "blast_resist_pct": float(t["blast_resist_pct"]),
                    "thermal_resist_pct": float(t["thermal_resist_pct"]),
                    "conductance_w_per_k": float(t["conductance_w_per_k"]),
                    "max_operating_c": float(t["max_operating_c"]),
                    "pressure_limit_kpa": float(t["pressure_limit_kpa"]),
                    "leak_lps_at_100kpa": float(t["leak_lps_at_100kpa"]),
                    "standby_w": float(t["standby_w"]),
                    "active_w": float(t["active_w"]),
                    "bump_strength": 1.15,
                    "light_intensity": 0.85,
                },
                "meta": {
                    "grade": "common" if tnum <= 3 else ("uncommon" if tnum <= 6 else ("rare" if tnum <= 9 else ("epic" if tnum <= 11 else "legendary"))),
                    "design_theme": "terran_human",
                    "visual_layer": "lit_bump",
                    "autotile_shape": "seg_hub",
                },
                "weapon": None,
            })
            continue

        parts_out.append({
            "kind": f"bulkhead_{bid}",
            "art_id": bid,
            "item_type": "bulkhead",
            "label": f"{bid} · {bm['name']}",
            "en_label": f"BULKHEAD {bid}",
            "description": bm["desc"],
            "category": "bulkhead",
            "source": "Rai-Art",
            "default_enabled": (bid == "B01"),
            "in_build_catalog": True,
            "footprint": [[0, 0]],
            "size_label": "Edge 42px",
            "fill": "#485f76",
            "stroke": "#bddcff",
            "tier": bm["tier"],
            "sprites": {
                "seg_albedo": file_to_data_uri(bdir / f"{bid}_seg_albedo.png", "image/png"),
                "seg_normal": file_to_data_uri(bdir / f"{bid}_seg_normal.png", "image/png"),
                "hub_albedo": file_to_data_uri(bdir / f"{bid}_hub_albedo.png", "image/png"),
                "hub_normal": file_to_data_uri(bdir / f"{bid}_hub_normal.png", "image/png"),
            },
            "stats": {
                "lv1_hp": 140.0,
                "lv2_hp": 260.0,
                "lv3_hp": 420.0,
                "blast_mult": 0.32,
                "gas_seal": 1,
                "bump_strength": 1.10,
                "light_intensity": 0.85,
            },
            "meta": {
                "grade": "common" if idx == 0 else ("uncommon" if idx in (1, 3, 7) else ("rare" if idx in (4, 5, 6, 8) else "epic")),
                "design_theme": "terran_human",
                "visual_layer": "lit_bump",
            },
            "weapon": None,
        })

    for idx, dm in enumerate(bh_manifest.get("doors", [])):
        did = dm["id"]
        ddir = ROOT / "assets" / "bulkhead_sprites" / "doors"
        parts_out.append({
            "kind": f"door_{did}",
            "art_id": did,
            "item_type": "door",
            "label": f"{did} · {dm['name']}",
            "en_label": f"DOOR {did}",
            "description": dm["desc"],
            "category": "door",
            "source": "Rai-Art",
            "default_enabled": (did == "D01"),
            "in_build_catalog": True,
            "footprint": [[0, 0]],
            "size_label": "Edge 42px",
            "fill": "#445466",
            "stroke": "#ff9638",
            "tier": dm["tier"],
            "sprites": {
                "closed_albedo": file_to_data_uri(ddir / f"{did}_closed_albedo.png", "image/png"),
                "closed_normal": file_to_data_uri(ddir / f"{did}_closed_normal.png", "image/png"),
                "open_albedo": file_to_data_uri(ddir / f"{did}_open_albedo.png", "image/png"),
                "open_normal": file_to_data_uri(ddir / f"{did}_open_normal.png", "image/png"),
            },
            "stats": {
                "lv1_hp": 90.0,
                "lv2_hp": 180.0,
                "lv3_hp": 300.0,
                "auto_close_s": 0.40,
                "blast_mult": 0.62,
                "gas_seal": 1,
                "bump_strength": 1.10,
                "light_intensity": 0.85,
            },
            "meta": {
                "grade": "common" if idx == 0 else ("uncommon" if idx in (1, 3, 6, 7) else ("rare" if idx in (4, 5, 8) else "epic")),
                "design_theme": "terran_human",
                "visual_layer": "lit_bump",
            },
            "weapon": None,
        })

    return {
        "schema_version": 2,
        "game_title": "Scrap to Starship (Forge-GameDev-Rai-art)",
        "cell_px": 42.0,
        "durability_multiplier": 2.0,
        "atlas_data_uri": atlas_data_uri,
        "atlas_width": atlas_meta.get("width", 2048),
        "atlas_height": atlas_meta.get("height", 2064),
        "ac_atlases": ac_atlases,
        "ac_mapped_count": len(ac_kind_map),
        "parts": parts_out,
    }


HTML_TEMPLATE = r"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%230a1524' stroke='%236ef2ff' stroke-width='2'/%3E%3Cpath d='M16 5l9 18-9-4-9 4z' fill='%23ffd175'/%3E%3C/svg%3E" />
<title>Scrap to Starship · 오프라인 설치 파트 에셋 &amp; 데이터 카탈로그</title>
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
    padding: 12px 16px;
    backdrop-filter: blur(8px);
  }
  .top-row {
    max-width: 1680px;
    margin: 0 auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .brand h1 { margin: 0; font-size: 19px; color: var(--gold); }
  .brand .sub { margin: 3px 0 0; font-size: 12.5px; color: var(--soft); }
  .actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .search-box {
    background: #07111e;
    border: 1px solid var(--edge);
    color: var(--text);
    border-radius: 8px;
    padding: 7px 11px;
    font-size: 13px;
    min-width: 210px;
    outline: none;
  }
  .search-box:focus { border-color: var(--edge-hi); }
  .btn {
    background: #102136;
    color: var(--text);
    border: 1px solid var(--edge);
    border-radius: 8px;
    padding: 7px 11px;
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
    transition: 0.12s;
  }
  .btn:hover { border-color: var(--edge-hi); background: #152c47; }
  .btn.accent { background: #113837; border-color: var(--green); color: var(--green); }
  .btn.gold { background: #302510; border-color: var(--gold); color: var(--gold); }
  .btn.danger { background: #321318; border-color: var(--red); color: #ffb3ad; }
  .tabs {
    max-width: 1680px;
    margin: 10px auto 0;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .tab {
    background: #0b1829;
    border: 1px solid #1d4460;
    color: var(--soft);
    border-radius: 8px;
    padding: 6px 11px;
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
  }
  .tab.active {
    background: #123847;
    border-color: var(--edge-hi);
    color: #fff;
  }
  .main-layout {
    max-width: 1680px;
    width: 100%;
    margin: 0 auto;
    padding: 14px 16px 24px;
    display: grid;
    grid-template-columns: minmax(0, 1fr) 440px;
    gap: 16px;
    align-items: start;
  }
  @media (max-width: 1080px) {
    .main-layout { grid-template-columns: 1fr; }
    .inspector { position: static !important; max-height: none !important; }
  }
  @media (max-width: 768px) {
    header.topbar { position: static; }
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--card-min, 195px)), 1fr));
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
  .card.disabled { opacity: 0.56; }
  .thumb-wrap {
    height: var(--thumb-h, 116px);
    background: radial-gradient(circle at 50% 45%, #122438 0%, #07101c 82%);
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
    font-size: 10.5px; font-weight: 700;
    padding: 2px 6px; border-radius: 5px;
    background: rgba(6,13,24,0.86); border: 1px solid #2b6487; color: #9ad8f4;
  }
  .badge-tr {
    position: absolute; top: 6px; right: 6px;
    font-size: 10.5px; font-weight: 700;
    padding: 2px 6px; border-radius: 5px;
    background: rgba(6,13,24,0.88); border: 1px solid #3c5468; color: var(--green);
  }
  .badge-mod {
    position: absolute; bottom: 5px; right: 6px;
    font-size: 10px; font-weight: 800;
    padding: 1px 5px; border-radius: 4px;
    background: #3a2a0b; border: 1px solid var(--gold); color: var(--gold);
  }
  .card-body { padding: 8px 10px; display: flex; flex-direction: column; gap: 4px; }
  .card-title { font-size: 13px; font-weight: 700; color: #eff8ff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .card-sub { font-size: 11px; color: var(--soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .card-stats { font-size: 11px; color: var(--green); font-weight: 600; }

  .inspector {
    position: sticky;
    top: 184px;
    max-height: calc(100vh - 196px);
    overflow-y: auto;
    background: var(--panel);
    border: 1px solid var(--edge);
    border-radius: 12px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .inspector > * { flex-shrink: 0; }
  .insp-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
  .insp-head h2 { margin: 0; font-size: 17px; color: var(--gold); }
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
  .godot-bar .pill { padding: 3px 7px; font-size: 11px; }
  .godot-bar .pill.godot-on { background: #123c36; border-color: var(--green); color: var(--green); }
  .godot-bar .pill.light-fire { background: #3b1e0e; border-color: #ff8e3c; color: #ffd175; }
  .godot-bar .pill.light-alarm { background: #3b1218; border-color: #ff545c; color: #ffb3b8; }
  .preview-stage { position: relative; width: 100%; height: 292px; background: #040a13; overflow: hidden; }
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
    font-size: 10px; color: rgba(175, 214, 236, 0.82); background: rgba(4, 10, 19, 0.72);
    padding: 2px 7px; border-radius: 5px; display: none;
  }
  .godot-hint.visible { display: block; }
  .preview-bar {
    display: flex; flex-wrap: wrap; gap: 5px; padding: 7px 8px;
    background: #081322; border-top: 1px solid #1a3d57;
  }
  .pill {
    background: #0d1e33; color: var(--soft); border: 1px solid #235070;
    border-radius: 6px; padding: 4px 8px; font-size: 11.5px; font-weight: 600; cursor: pointer;
  }
  .pill.active { background: #143f48; border-color: var(--green); color: var(--green); }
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
    font-size: 12.5px; font-weight: 700; color: var(--edge-hi);
    display: flex; justify-content: space-between; align-items: center;
  }
  .derived-row {
    display: flex; flex-wrap: wrap; gap: 6px;
  }
  .chip {
    background: #0e2034; border: 1px solid #265675; border-radius: 6px;
    padding: 3px 7px; font-size: 11.5px; color: #cfe9f8;
  }
  .chip strong { color: var(--gold); }
  .ctrl-row {
    display: grid;
    grid-template-columns: 98px 1fr 74px;
    gap: 8px;
    align-items: center;
    font-size: 12px;
  }
  .ctrl-row label { color: #c7e2f4; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ctrl-row input[type="range"] { width: 100%; accent-color: #6ef2ff; cursor: pointer; }
  .ctrl-row input[type="number"], .ctrl-row select, .ctrl-row input[type="text"] {
    width: 100%;
    background: #060e1a;
    color: var(--green);
    border: 1px solid #245273;
    border-radius: 6px;
    padding: 4px 6px;
    font-size: 12px;
    font-family: ui-monospace, Consolas, monospace;
  }
  .meta-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 7px;
  }
  .meta-field label { display: block; font-size: 11px; color: var(--soft); margin-bottom: 3px; }
  .meta-field select, .meta-field input {
    width: 100%; background: #060e1a; color: var(--text);
    border: 1px solid #245273; border-radius: 6px; padding: 5px 7px; font-size: 12px;
  }
  .export-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .export-grid .btn {
    display: flex; flex-direction: column; align-items: flex-start; gap: 2px;
    padding: 7px 9px; min-width: 0; text-align: left;
  }
  .export-grid .btn .exp-name { font-size: 12px; font-weight: 700; line-height: 1.2; }
  .export-grid .btn .exp-file {
    font-size: 10px; font-weight: 500; opacity: 0.85; font-family: ui-monospace, Consolas, monospace;
    width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .style-bar {
    max-width: 1680px; margin: 8px auto 0; display: flex; flex-wrap: wrap;
    align-items: center; gap: 6px; padding-top: 7px; border-top: 1px solid rgba(36, 87, 120, 0.45);
  }
  .style-bar-lbl { font-size: 12px; color: var(--soft); font-weight: 600; margin-right: 4px; }
  .style-pill {
    background: #0a1829; border: 1px solid #245374; color: #b7d8eb; border-radius: 7px;
    padding: 4px 10px; font-size: 12px; font-weight: 600; cursor: pointer; transition: 0.12s;
  }
  .style-pill:hover { border-color: var(--edge-hi); color: #fff; }
  .style-pill.active { background: #143b49; border-color: var(--gold); color: var(--gold); }
  .style-pill.dmg-active { background: #3b171b; border-color: var(--red); color: #ffb3ad; }
  .style-sep { width: 1px; height: 18px; background: #214e6d; margin: 0 6px; }
  .zoom-slider { width: 130px; accent-color: var(--edge-hi); cursor: pointer; }
  .zoom-val {
    font-size: 12px; font-weight: 700; color: var(--green);
    font-family: ui-monospace, Consolas, monospace; min-width: 42px; text-align: center;
  }
  .ratio-tag {
    font-size: 11px; color: #74f2ce; background: rgba(17, 56, 55, 0.72);
    border: 1px solid rgba(116, 242, 206, 0.35); border-radius: 6px; padding: 2px 7px; font-weight: 600;
  }
  .dmg-intent-box {
    display: none; background: rgba(62, 22, 24, 0.72); border: 1px solid #8c373a;
    border-radius: 7px; padding: 7px 9px; font-size: 11.5px; color: #ffd4ce; line-height: 1.45;
  }
  .dmg-intent-box strong { color: #ff8c7a; }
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
  .state-pills .pill { padding: 3px 7px; font-size: 11px; }
  .state-pills .pill.auto-on { background: #2d1e42; border-color: #c692ff; color: #e2c2ff; }
  .state-pills .pill.fire-btn { background: #3a1c10; border-color: #ff9248; color: #ffd175; }
  .state-hp-row {
    display: grid; grid-template-columns: 62px 1fr 48px; gap: 6px; align-items: center;
    font-size: 11px; color: var(--soft);
  }
  .state-hp-row input[type="range"] { width: 100%; accent-color: #ff7e66; cursor: pointer; }
  .state-hp-val { font-family: ui-monospace, Consolas, monospace; font-weight: 700; color: var(--gold); text-align: right; }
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
      <h1>Scrap to Starship · 오프라인 설치 파트 에셋 &amp; 데이터 카탈로그</h1>
      <div class="sub" id="hdr-summary">로딩 중...</div>
    </div>
    <div class="actions">
      <input id="search-input" class="search-box" type="search" placeholder="파트명 · ID · 테마 검색..." />
      <button class="btn accent" onclick="exportAllJson()">통합 JSON 저장</button>
      <button class="btn" onclick="document.getElementById('import-file').click()">JSON 불러오기</button>
      <input id="import-file" type="file" accept=".json" style="display:none" onchange="importAllJson(event)" />
      <button class="btn danger" onclick="resetAllOverrides()">전체 초기화</button>
    </div>
  </div>
  <div class="style-bar" id="global-style-bar">
    <span class="style-bar-lbl">모듈 시안 일괄 전환 (55종):</span>
    <button class="style-pill active" data-style="default" onclick="setGlobalArtStyle('default')">기본 (Cosmoteer)</button>
    <button class="style-pill" data-style="A" onclick="setGlobalArtStyle('A')">A안 · 산업 금속 (노멀맵)</button>
    <button class="style-pill" data-style="C" onclick="setGlobalArtStyle('C')">C안 · 스타일라이즈 (노멀맵)</button>
    <span class="style-sep"></span>
    <span class="style-bar-lbl">파손 상태 일괄:</span>
    <button class="style-pill active" data-dmg="intact" onclick="setGlobalDamageState('intact')">정상 (Intact)</button>
    <button class="style-pill" data-dmg="destroyed" onclick="setGlobalDamageState('destroyed')">파괴됨 (Destroyed)</button>
    <button class="style-pill" data-dmg="compare" onclick="setGlobalDamageState('compare')">정상↔파괴 비교</button>
  </div>
  <div class="style-bar" id="zoom-bar">
    <span class="style-bar-lbl">목록 미리보기 배율:</span>
    <button class="style-pill" data-zoom="0.75" onclick="setGridZoom(0.75)">0.75×</button>
    <button class="style-pill active" data-zoom="1" onclick="setGridZoom(1.0)">1.0×</button>
    <button class="style-pill" data-zoom="1.5" onclick="setGridZoom(1.5)">1.5×</button>
    <button class="style-pill" data-zoom="2" onclick="setGridZoom(2.0)">2.0×</button>
    <button class="style-pill" data-zoom="2.5" onclick="setGridZoom(2.5)">2.5×</button>
    <input id="grid-zoom-slider" class="zoom-slider" type="range" min="0.6" max="3.0" step="0.05" value="1.0" oninput="setGridZoom(parseFloat(this.value))" />
    <span id="grid-zoom-lbl" class="zoom-val">1.00×</span>
    <span class="ratio-tag">원본 1:1 비율 유지</span>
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
      <button class="btn" id="btn-reset-part" onclick="resetSelectedPart()">이 파트 초기화</button>
    </div>

    <div class="preview-box">
      <div class="godot-bar" id="godot-bar">
        <div class="godot-bar-group">
          <button class="pill godot-on" id="btn-engine-godot" onclick="setPreviewEngine('godot')">Godot WebGL ⚡</button>
          <button class="pill" id="btn-engine-2d" onclick="setPreviewEngine('2d')">2D Canvas</button>
        </div>
        <div class="godot-bar-group" id="godot-zoom-group">
          <button class="pill" title="축소" onclick="stepGodotZoom(1 / 1.25)">−</button>
          <button class="pill" id="btn-godot-zoom-val" title="기본 배율 리셋" onclick="resetGodotCamera()">1.55×</button>
          <button class="pill" title="확대" onclick="stepGodotZoom(1.25)">+</button>
        </div>
      </div>
      <div class="godot-bar" id="godot-light-bar">
        <div class="godot-bar-group">
          <span style="font-size:10.5px;color:#8bb6d0;font-weight:700">조명:</span>
          <button class="pill active" data-glight="crew" onclick="toggleGodotLight('crew')">크루 광원</button>
          <button class="pill active" data-glight="room" onclick="toggleGodotLight('room')">시설 조명</button>
          <button class="pill" data-glight="fire" onclick="toggleGodotLight('fire')">화재 조명</button>
          <button class="pill" data-glight="alarm" onclick="toggleGodotLight('alarm')">붉은 경고등</button>
          <button class="pill" data-glight="normal" onclick="toggleGodotLight('normal')">노멀 디버그</button>
        </div>
      </div>
      <div class="preview-stage" id="preview-stage">
        <canvas id="preview-canvas" width="412" height="292"></canvas>
        <iframe id="godot-preview-frame" class="godot-frame" title="Godot 4.7 WebGL2 Preview" allow="autoplay"></iframe>
        <span class="godot-status-pill" id="godot-status-pill">2D Canvas</span>
        <span class="godot-hint" id="godot-hint">좌드래그: 광원 이동 · 휠: 확대/축소 · 우드래그: 이동 · 더블클릭: 리셋</span>
      </div>
      <div class="preview-bar" id="preview-controls"></div>
      <div class="state-bar" id="state-preview-bar">
        <div class="state-bar-head">
          <span>상태 변화 미리보기 (Cosmoteer + FTL)</span>
          <span class="state-live-tag" id="state-live-badge">IDLE · HP 100%</span>
        </div>
        <div class="state-pills" id="state-pills">
          <button class="pill" data-sim="offline" onclick="setSimState('offline')">비활성(OFF)</button>
          <button class="pill active" data-sim="idle" onclick="setSimState('idle')">대기(Idle)</button>
          <button class="pill" data-sim="charge" onclick="setSimState('charge')">충전·가동</button>
          <button class="pill" data-sim="fire" onclick="setSimState('fire')">발사·반동</button>
          <button class="pill" data-sim="damaged" onclick="setSimState('damaged')">손상(33%)</button>
          <button class="pill" data-sim="destroyed" onclick="setSimState('destroyed')">파괴됨(0%)</button>
          <button class="pill" data-sim="auto" onclick="setSimState('auto')">자동 시퀀스 ▶</button>
          <button class="pill fire-btn" id="btn-trigger-shot" onclick="triggerOneShot()">단발 발사 ⚡</button>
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
        <span>시안 · 외형 · 활성화 선택</span>
        <span id="insp-badge" style="color:#ffd175"></span>
      </div>
      <div id="insp-desc" style="font-size:12px;color:#9ec4da;line-height:1.45"></div>
      <div id="insp-dmg-intent" class="dmg-intent-box"></div>
      <div class="meta-grid" id="meta-controls"></div>
      <div class="derived-row" id="derived-chips"></div>
    </div>

    <div class="sec" id="sec-stats">
      <div class="sec-title"><span>기본 스펙 수치 조절</span><span style="font-size:11px;color:#74f2ce">실시간 자동 저장</span></div>
      <div id="stats-controls" style="display:flex;flex-direction:column;gap:7px"></div>
    </div>

    <div class="sec" id="sec-weapon" style="display:none">
      <div class="sec-title"><span>무기 화력 · 탄도 파라미터</span><span id="weapon-dps-lbl" style="color:#ffd175"></span></div>
      <div id="weapon-controls" style="display:flex;flex-direction:column;gap:7px"></div>
    </div>

    <div class="sec">
      <div class="sec-title"><span>Godot 인게임 직결 내보내기 (오프라인 파일)</span></div>
      <div class="export-grid">
        <button class="btn gold" title="Godot user://part_tuning_overrides.csv" onclick="exportPartTuningCsv()"><span class="exp-name">파츠 튜닝 CSV</span><span class="exp-file">part_tuning_overrides.csv</span></button>
        <button class="btn gold" title="Godot user://cosmoteer_weapon_overrides.json" onclick="exportWeaponOverridesJson()"><span class="exp-name">무기 스펙 JSON</span><span class="exp-file">cosmoteer_weapon_overrides.json</span></button>
        <button class="btn gold" title="Godot user://part_art_style_selection.json" onclick="exportPartArtStylesJson()"><span class="exp-name">파트 시안(A/C) JSON</span><span class="exp-file">part_art_style_selection.json</span></button>
        <button class="btn accent" title="Godot user://build_part_catalog_enabled.json" onclick="exportCatalogEnabledJson()"><span class="exp-name">빌드 팔레트 JSON</span><span class="exp-file">build_part_catalog_enabled.json</span></button>
        <button class="btn accent" title="Godot user://bulkhead_art_selection.json" onclick="exportBulkheadArtJson()"><span class="exp-name">격벽·도어 시안 JSON</span><span class="exp-file">bulkhead_art_selection.json</span></button>
        <button class="btn accent" title="Godot user://bulkhead_12tier_overrides.json" onclick="exportBulkhead12TierJson()"><span class="exp-name">12티어 격벽 JSON</span><span class="exp-file">bulkhead_12tier_overrides.json</span></button>
      </div>
    </div>
  </aside>
</main>

<div class="toast" id="toast"></div>

<script>
const CATALOG_DATA = __CATALOG_JSON__;
const STORAGE_KEY = "sts_rai_art_offline_catalog_v1";

const CATEGORIES = [
  ["all", "전체"],
  ["weapon", "무기"],
  ["defense", "장갑·방어"],
  ["flight", "추진"],
  ["power", "전력·열"],
  ["utility", "지원·제어"],
  ["bulkhead", "격벽 Rai B01~B10"],
  ["bulkhead_12tier", "격벽 12티어 BH"],
  ["door", "도어 D01~D10"],
  ["modified", "수정됨 ★"],
];

const BH12_SHAPES = [
  ["seg_hub", "42px 세그먼트+허브"],
  ["straight_ns", "직선(I)"],
  ["corner_ne", "코너(L)"],
  ["tee_nes", "T자(T)"],
  ["cross_nesw", "십자(+)"],
  ["end_n", "끝단(End)"],
  ["isolated", "독립 기둥"],
];

const THEMES = [
  ["terran_human", "TH · 테란 산업", null],
  ["protoss_hitec", "PR · 하이테크", "rgba(90,210,255,0.18)"],
  ["salvage_scrap", "SC · 스크랩 고철", "rgba(215,125,58,0.20)"],
  ["bio_hermetic", "BH · 바이오 방독", "rgba(70,225,130,0.18)"],
  ["zerg_biological", "ZG · 생체 장갑", "rgba(185,95,235,0.18)"],
];

const GRADES = [
  ["common", "일반 (Common)", "#9fb3c4"],
  ["uncommon", "고급 (Uncommon)", "#74f2ce"],
  ["rare", "희귀 (Rare)", "#62c4ff"],
  ["epic", "영웅 (Epic)", "#c692ff"],
  ["legendary", "전설 (Legendary)", "#ffd175"],
];

let atlasImg = null;
const acImgs = {
  A_color: null, A_normal_gl: null, C_color: null, C_normal_gl: null,
  A_destroyed_color: null, A_destroyed_normal_gl: null, C_destroyed_color: null, C_destroyed_normal_gl: null,
};
const imgCache = new Map();
const normalDataCache = new Map();
const atlasRectDataCache = new Map();

// Deep clone defaults for diff & reset
const DEFAULTS_BY_KIND = new Map();
CATALOG_DATA.parts.forEach(p => {
  DEFAULTS_BY_KIND.set(p.kind, JSON.parse(JSON.stringify({
    enabled: p.default_enabled,
    stats: p.stats,
    meta: p.meta,
    weapon: p.weapon,
  })));
});

let state = {
  category: "all",
  search: "",
  selectedKind: CATALOG_DATA.parts[0]?.kind || "",
  globalArtStyle: "default", // "default" | "A" | "C"
  globalDamageState: "intact", // "intact" | "destroyed" | "compare"
  gridZoom: 1.0, // 0.6 ~ 3.0 list preview magnification
  previewZoom: 1.0, // 0.75 ~ 2.0 inspector preview magnification
  activeBulkheadId: "B01",
  activeDoorId: "D01",
  previewRot: 0,
  previewDoorOpen: false,
  previewLightX: 0.34,
  previewLightY: 0.32,
  simState: "idle", // "offline" | "idle" | "charge" | "fire" | "damaged" | "destroyed" | "auto"
  simHpPct: 100,    // 0..100 (Cosmoteer DamageLevels: >66 intact, 34..66 dmg33, 1..33 dmg66, 0 destroyed)
  simTime: 0,
  fireImpulse: 0,   // 0..1 damped recoil & muzzle flash impulse
  destroyFlash: 0,  // 0..1 detonation shockwave on entering destroyed
  previewEngine: (location.protocol === "file:" ? "2d" : "godot"), // "godot" | "2d"
  godotReady: false,
  godotZoom: 1.00,
  godotLights: { crew: true, room: true, fire: false, alarm: false, normal: false },
  overrides: {}, // kind -> { enabled, stats, meta, weapon }
};

function syncGodotToolbarUi() {
  const isG = state.previewEngine === "godot";
  const bG = document.getElementById("btn-engine-godot");
  const b2 = document.getElementById("btn-engine-2d");
  if (bG) bG.className = "pill" + (isG ? " godot-on" : "");
  if (b2) b2.className = "pill" + (!isG ? " active" : "");
  const zBtn = document.getElementById("btn-godot-zoom-val");
  if (zBtn) zBtn.textContent = (isG ? state.godotZoom : state.previewZoom).toFixed(2) + "×";
  const stPill = document.getElementById("godot-status-pill");
  const frame = document.getElementById("godot-preview-frame");
  const hint = document.getElementById("godot-hint");
  if (isG) {
    if (frame) frame.classList.toggle("visible", state.godotReady);
    if (hint) hint.classList.toggle("visible", state.godotReady);
    if (stPill) stPill.textContent = state.godotReady ? `Godot 4.7 WebGL2 · ${state.godotZoom.toFixed(2)}×` : "Godot WebGL 로딩 중...";
  } else {
    if (frame) frame.classList.remove("visible");
    if (hint) hint.classList.remove("visible");
    if (stPill) stPill.textContent = location.protocol === "file:" ? "2D 오프라인 폴백 (file://)" : "2D Canvas";
  }
  document.querySelectorAll("#godot-light-bar .pill[data-glight]").forEach(b => {
    const k = b.dataset.glight;
    const on = !!state.godotLights[k];
    b.className = "pill" + (on ? (k === "fire" ? " light-fire" : (k === "alarm" ? " light-alarm" : " active")) : "");
  });
}

function bootGodotPreviewIfNeeded() {
  if (state.previewEngine !== "godot" || location.protocol === "file:") return;
  const frame = document.getElementById("godot-preview-frame");
  if (!frame) return;
  if (!frame.dataset.loaded) {
    frame.dataset.loaded = "1";
    frame.src = "godot_preview/index.html";
  }
  syncGodotToolbarUi();
}

function setPreviewEngine(eng) {
  if (eng === "godot" && location.protocol === "file:") {
    showToast("file:/// 로컬 파일에서는 브라우저 보안상 WebGL WASM이 차단됩니다. HTTP 서버로 열면 Godot WebGL이 자동 구동됩니다.");
    return;
  }
  state.previewEngine = eng;
  if (eng === "godot") bootGodotPreviewIfNeeded();
  syncGodotToolbarUi();
  renderPreview();
}

function stepGodotZoom(mult) {
  if (state.previewEngine === "godot") {
    state.godotZoom = Math.max(0.30, Math.min(3.30, Math.round(state.godotZoom * mult * 100) / 100));
    syncGodotToolbarUi();
    pushStateToGodot({ zoom: state.godotZoom });
  } else {
    state.previewZoom = Math.max(0.6, Math.min(2.6, Math.round(state.previewZoom * mult * 100) / 100));
    syncGodotToolbarUi();
    renderPreview();
  }
}

function resetGodotCamera() {
  state.godotZoom = 1.00;
  state.previewZoom = 1.0;
  syncGodotToolbarUi();
  if (state.previewEngine === "godot") {
    pushStateToGodot({ reset_camera: true, zoom: 1.00 });
  } else {
    renderPreview();
  }
}

function toggleGodotLight(key) {
  state.godotLights[key] = !state.godotLights[key];
  syncGodotToolbarUi();
  pushStateToGodot();
}

function pushStateToGodot(extra = {}) {
  if (state.previewEngine !== "godot" || !state.godotReady) return;
  const frame = document.getElementById("godot-preview-frame");
  if (!frame || !frame.contentWindow) return;
  const p = CATALOG_DATA.parts.find(x => x.kind === state.selectedKind);
  if (!p) return;
  const eff = getEffectivePart(p);
  const modStyle = p.item_type === "module" ? resolveModuleStyle(eff) : "default";
  const dmgState = p.item_type === "module" ? resolveModuleDamageState(eff) : "intact";
  const isBeam = !!eff.weapon && /laser|ion|mining|resonance|tractor|disruptor/.test(p.kind);
  const payload = Object.assign({
    kind: p.kind,
    item_type: p.item_type,
    art_id: p.art_id || "",
    art_style: modStyle,
    damage_state: dmgState,
    visual_layer: eff.meta.visual_layer || "composite",
    ac_view: eff.meta.ac_view || "lit_bump",
    autotile_shape: eff.meta.autotile_shape || "seg_hub",
    door_open: !!state.previewDoorOpen,
    design_theme: eff.meta.design_theme || "terran_human",
    rot_deg: state.previewRot,
    sim_state: state.simState,
    sim_hp_pct: state.simHpPct,
    weapon_color: eff.weapon?.color || "#6ef2ff",
    weapon_cooldown: eff.weapon?.cooldown || 0.72,
    has_weapon: !!eff.weapon,
    is_thruster: !!p.actuator || p.category === "flight",
    is_shield: (eff.stats.shield || 0) > 0 || p.kind.includes("shield"),
    is_power: (eff.stats.gen_watts || 0) > 0 || p.category === "power",
    is_beam: isBeam,
    bump_strength: Number(eff.stats.bump_strength ?? 1.15),
    light_intensity: Number(eff.stats.light_intensity ?? 0.90),
    crew_light_on: !!state.godotLights.crew,
    room_light_on: !!state.godotLights.room,
    fire_light_on: !!state.godotLights.fire,
    alarm_light_on: !!state.godotLights.alarm,
    normal_debug_on: !!state.godotLights.normal,
    zoom: state.godotZoom,
  }, extra);
  frame.contentWindow.postMessage({ type: "sts_preview_state", payload }, "*");
}

let _animRafId = 0;
let _animLastTs = 0;

function isSimAnimated() {
  return (state.simState !== "idle" && state.simState !== "offline") || state.fireImpulse > 0.01 || state.destroyFlash > 0.01;
}

function ensureSimLoop() {
  if (_animRafId) return;
  if (!isSimAnimated()) return;
  _animLastTs = performance.now();
  const tick = (now) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - _animLastTs) / 1000));
    _animLastTs = now;
    state.simTime += dt;
    if (state.fireImpulse > 0) state.fireImpulse = Math.max(0, state.fireImpulse - dt * 2.4);
    if (state.destroyFlash > 0) state.destroyFlash = Math.max(0, state.destroyFlash - dt * 1.9);
    // Periodic auto-fire pulse in "fire" mode
    if (state.simState === "fire") {
      const p = CATALOG_DATA.parts.find(x => x.kind === state.selectedKind);
      const cd = Math.max(0.32, Math.min(1.25, p?.weapon?.cooldown || 0.72));
      const prevCyc = Math.floor((state.simTime - dt) / cd);
      const curCyc = Math.floor(state.simTime / cd);
      if (curCyc > prevCyc) state.fireImpulse = 1.0;
    }
    renderPreview();
    if (isSimAnimated()) {
      _animRafId = requestAnimationFrame(tick);
    } else {
      _animRafId = 0;
    }
  };
  _animRafId = requestAnimationFrame(tick);
}

function syncStatePreviewUi() {
  document.querySelectorAll("#state-pills .pill[data-sim]").forEach(b => {
    const isAct = b.dataset.sim === state.simState;
    b.classList.toggle("active", isAct && state.simState !== "auto");
    b.classList.toggle("auto-on", isAct && state.simState === "auto");
  });
  const sl = document.getElementById("state-hp-slider");
  if (sl) sl.value = String(state.simHpPct);
  const lbl = document.getElementById("state-hp-lbl");
  if (lbl) lbl.textContent = state.simHpPct + "%";
}

function setSimState(st) {
  state.simState = st;
  state.simTime = 0;
  if (st === "offline") { state.simHpPct = 100; state.fireImpulse = 0; }
  else if (st === "idle") { state.simHpPct = 100; state.fireImpulse = 0; }
  else if (st === "charge") { state.simHpPct = 100; state.fireImpulse = 0; }
  else if (st === "fire") { state.simHpPct = 100; state.fireImpulse = 1.0; }
  else if (st === "damaged") { state.simHpPct = 30; state.fireImpulse = 0; }
  else if (st === "destroyed") { state.simHpPct = 0; state.destroyFlash = 1.0; state.fireImpulse = 0; }
  else if (st === "auto") { state.simHpPct = 100; state.fireImpulse = 0; }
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
  if (state.simState === "destroyed" || state.simHpPct === 0) {
    state.simHpPct = 100;
    state.simState = "idle";
  }
  state.fireImpulse = 1.0;
  syncStatePreviewUi();
  pushStateToGodot({ trigger_shot: true });
  renderPreview();
  ensureSimLoop();
}

function computeLiveSimSnapshot(eff) {
  const t = state.simTime;
  let phase = state.simState;
  let hpPct = state.simHpPct;
  let charge = 0;
  let fireImp = state.fireImpulse;
  let destFlash = state.destroyFlash;

  if (phase === "auto") {
    const cyc = t % 9.2;
    if (cyc < 1.0) { phase = "offline"; hpPct = 100; charge = 0; }
    else if (cyc < 2.0) { phase = "idle"; hpPct = 100; charge = 0; }
    else if (cyc < 3.8) { phase = "charge"; hpPct = 100; charge = (cyc - 2.0) / 1.8; }
    else if (cyc < 5.6) {
      phase = "fire"; hpPct = 100; charge = 1.0;
      const ft = (cyc - 3.8) % 0.85;
      fireImp = Math.max(0, 1.0 - ft * 2.2);
    } else if (cyc < 7.4) {
      phase = "damaged";
      hpPct = Math.round(64 - ((cyc - 5.6) / 1.8) * 44);
    } else {
      phase = "destroyed";
      hpPct = 0;
      destFlash = Math.max(0, 1.0 - (cyc - 7.4) * 2.1);
    }
  } else if (phase === "charge") {
    charge = (t % 1.8) / 1.8;
  } else if (phase === "fire") {
    charge = 1.0;
  } else if (phase === "damaged" && hpPct > 66) {
    hpPct = 33;
  } else if (phase === "destroyed") {
    hpPct = 0;
  }

  // Update live badge text cleanly
  const badge = document.getElementById("state-live-badge");
  if (badge) {
    let txt = `IDLE · HP ${hpPct}%`;
    let cls = "state-live-tag";
    if (phase === "offline") { txt = "OFFLINE · 미전력"; cls += " off"; }
    else if (phase === "charge") { txt = `CHARGE ${Math.round(charge * 100)}%`; }
    else if (phase === "fire" || fireImp > 0.08) { txt = `FIRE! RECOIL ${Math.round(fireImp * 100)}%`; cls += " fire"; }
    else if (phase === "damaged" || (hpPct > 0 && hpPct <= 66)) { txt = `DAMAGED · HP ${hpPct}% (${hpPct <= 33 ? "_66" : "_33"})`; cls += " dmg"; }
    else if (phase === "destroyed" || hpPct === 0) { txt = "DESTROYED · HP 0%"; cls += " dmg"; }
    badge.textContent = txt;
    badge.className = cls;
  }
  return { phase, hpPct, charge, fireImp, destFlash, t };
}

function applyGridZoomCss() {
  const z = Math.max(0.6, Math.min(3.0, Number(state.gridZoom) || 1.0));
  state.gridZoom = z;
  const thumbH = Math.round(116 * z);
  const cardMin = Math.round(Math.max(152, Math.min(440, 195 * z)));
  document.documentElement.style.setProperty("--thumb-h", thumbH + "px");
  document.documentElement.style.setProperty("--card-min", cardMin + "px");
  const sl = document.getElementById("grid-zoom-slider");
  if (sl) sl.value = String(z);
  const lbl = document.getElementById("grid-zoom-lbl");
  if (lbl) lbl.textContent = z.toFixed(2) + "×";
  document.querySelectorAll("#zoom-bar .style-pill[data-zoom]").forEach(b => {
    const bz = parseFloat(b.dataset.zoom);
    b.classList.toggle("active", Math.abs(bz - z) < 0.03);
  });
}

let _redrawRaf = 0;
function redrawAllCanvases() {
  cancelAnimationFrame(_redrawRaf);
  _redrawRaf = requestAnimationFrame(() => {
    document.querySelectorAll("#part-grid .card").forEach(card => {
      const p = CATALOG_DATA.parts.find(x => x.kind === card.dataset.kind);
      const c = card.querySelector("canvas");
      if (p && c) drawPartToCanvas(c, getEffectivePart(p), { showGrid: false });
    });
    renderPreview();
  });
}

function setGridZoom(z) {
  state.gridZoom = Math.max(0.6, Math.min(3.0, Math.round(Number(z) * 20) / 20));
  applyGridZoomCss();
  saveState();
  redrawAllCanvases();
}

function resolveModuleStyle(eff) {
  if (!eff || eff.part.item_type !== "module" || !eff.part.ac_rect) return "default";
  const st = eff.meta.art_style || "inherit";
  return st === "inherit" ? state.globalArtStyle : st;
}

function resolveModuleDamageState(eff) {
  if (!eff || eff.part.item_type !== "module" || !eff.part.ac_rect) return "intact";
  const ds = eff.meta.damage_state || "inherit";
  return ds === "inherit" ? state.globalDamageState : ds;
}

function syncGlobalStyleBar() {
  document.querySelectorAll("#global-style-bar .style-pill[data-style]").forEach(b => {
    b.classList.toggle("active", b.dataset.style === state.globalArtStyle);
  });
  document.querySelectorAll("#global-style-bar .style-pill[data-dmg]").forEach(b => {
    const isAct = b.dataset.dmg === state.globalDamageState;
    b.classList.toggle("active", isAct && b.dataset.dmg === "intact");
    b.classList.toggle("dmg-active", isAct && b.dataset.dmg !== "intact");
  });
}

function setGlobalArtStyle(st) {
  state.globalArtStyle = st;
  if (st === "default" && state.globalDamageState !== "intact") {
    state.globalDamageState = "intact";
  }
  saveState();
  syncGlobalStyleBar();
  renderSummary();
  renderGrid();
  renderInspector();
  const names = { default: "기본 (Cosmoteer)", A: "A안 · 산업 금속", C: "C안 · 스타일라이즈" };
  showToast(`전체 모듈 시안을 [${names[st] || st}]으로 일괄 전환했습니다.`);
}

function setGlobalDamageState(ds) {
  state.globalDamageState = ds;
  let autoSwitched = false;
  if (ds !== "intact" && state.globalArtStyle === "default") {
    state.globalArtStyle = "A";
    autoSwitched = true;
  }
  saveState();
  syncGlobalStyleBar();
  renderSummary();
  renderGrid();
  renderInspector();
  const dNames = { intact: "정상 (Intact)", destroyed: "파괴됨 (Destroyed)", compare: "정상↔파괴 비교" };
  showToast(autoSwitched
    ? `파괴 시안(A/C) 표시를 위해 [A안 · 산업 금속 · ${dNames[ds]}]으로 전환했습니다.`
    : `전체 모듈 파손 상태를 [${dNames[ds]}]으로 전환했습니다.`);
}

function loadSavedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      if (parsed.globalArtStyle) state.globalArtStyle = parsed.globalArtStyle;
      if (parsed.globalDamageState) state.globalDamageState = parsed.globalDamageState;
      if (parsed.gridZoom) state.gridZoom = Math.max(0.6, Math.min(3.0, Number(parsed.gridZoom) || 1.0));
      if (parsed.previewZoom) state.previewZoom = Math.max(0.75, Math.min(2.0, Number(parsed.previewZoom) || 1.0));
      if (parsed.activeBulkheadId) state.activeBulkheadId = parsed.activeBulkheadId;
      if (parsed.activeDoorId) state.activeDoorId = parsed.activeDoorId;
      if (parsed.overrides && typeof parsed.overrides === "object") state.overrides = parsed.overrides;
    }
  } catch (e) {}
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      globalArtStyle: state.globalArtStyle,
      globalDamageState: state.globalDamageState,
      gridZoom: state.gridZoom,
      previewZoom: state.previewZoom,
      activeBulkheadId: state.activeBulkheadId,
      activeDoorId: state.activeDoorId,
      overrides: state.overrides,
    }));
  } catch (e) {}
}

function getEffectivePart(part) {
  const ov = state.overrides[part.kind] || {};
  const enabled = (ov.enabled !== undefined) ? ov.enabled : part.default_enabled;
  const stats = Object.assign({}, part.stats, ov.stats || {});
  const meta = Object.assign({}, part.meta, ov.meta || {});
  const weapon = part.weapon ? Object.assign({}, part.weapon, ov.weapon || {}) : null;
  return { part, enabled, stats, meta, weapon };
}

function isPartModified(kind) {
  const ov = state.overrides[kind];
  if (!ov) return false;
  const def = DEFAULTS_BY_KIND.get(kind);
  if (!def) return false;
  if (ov.enabled !== undefined && ov.enabled !== def.enabled) return true;
  for (const grp of ["stats", "meta", "weapon"]) {
    if (!ov[grp]) continue;
    const baseGrp = def[grp] || {};
    for (const k of Object.keys(ov[grp])) {
      if (String(ov[grp][k]) !== String(baseGrp[k])) return true;
    }
  }
  return false;
}

function setPartField(kind, grp, key, val) {
  if (!state.overrides[kind]) state.overrides[kind] = {};
  if (grp === "enabled") {
    state.overrides[kind].enabled = !!val;
  } else {
    if (!state.overrides[kind][grp]) state.overrides[kind][grp] = {};
    state.overrides[kind][grp][key] = val;
  }
  saveState();
  renderSummary();
  renderGridCardMeta(kind);
  renderPreview();
  renderDerivedChips();
}

function loadImage(dataUri) {
  if (!dataUri) return Promise.resolve(null);
  if (imgCache.has(dataUri)) return Promise.resolve(imgCache.get(dataUri));
  return new Promise(resolve => {
    const im = new Image();
    im.onload = () => { imgCache.set(dataUri, im); resolve(im); };
    im.onerror = () => resolve(null);
    im.src = dataUri;
  });
}

function getImageDataSync(im) {
  if (!im) return null;
  if (normalDataCache.has(im)) return normalDataCache.get(im);
  const c = document.createElement("canvas");
  c.width = im.naturalWidth || im.width;
  c.height = im.naturalHeight || im.height;
  const ctx = c.getContext("2d");
  ctx.drawImage(im, 0, 0);
  const idata = ctx.getImageData(0, 0, c.width, c.height);
  normalDataCache.set(im, idata);
  return idata;
}

function drawLitBumpSprite(ctx, albedoImg, normalImg, dx, dy, dw, dh, bumpStrength, lightPower, lxNorm, lyNorm) {
  const aData = getImageDataSync(albedoImg);
  const nData = getImageDataSync(normalImg);
  if (!aData || !nData) {
    if (albedoImg) ctx.drawImage(albedoImg, dx, dy, dw, dh);
    return;
  }
  const w = aData.width, h = aData.height;
  const off = document.createElement("canvas");
  off.width = w; off.height = h;
  const octx = off.getContext("2d");
  const out = octx.createImageData(w, h);
  const srcA = aData.data, srcN = nData.data, dst = out.data;
  const lx = lxNorm * w, ly = lyNorm * h, lz = Math.max(w, h) * 0.28;
  const rad = Math.max(w, h) * 0.92;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const al = srcA[idx + 3];
      if (al < 6) { dst[idx + 3] = 0; continue; }
      let nx = ((srcN[idx] / 255) * 2 - 1) * bumpStrength;
      let ny = ((srcN[idx + 1] / 255) * 2 - 1) * bumpStrength;
      let nz = Math.max(0.24, (srcN[idx + 2] / 255) * 2 - 1);
      const nlen = Math.hypot(nx, ny, nz) || 1;
      nx /= nlen; ny /= nlen; nz /= nlen;

      // Overhead key light
      const keyDot = Math.max(0, nx * -0.45 + ny * -0.55 + nz * 0.70);
      // Local dynamic point light (warm amber + subtle red rim)
      const vx = lx - x, vy = ly - y;
      const dist = Math.hypot(vx, vy);
      const t = Math.max(0, 1 - dist / rad);
      const atten = t * t * (3 - 2 * t) * lightPower;
      const llen = Math.hypot(vx, vy, lz) || 1;
      const ldx = vx / llen, ldy = vy / llen, ldz = lz / llen;
      const pDot = Math.max(0, nx * ldx + ny * ldy + nz * ldz);
      const hx = ldx, hy = ldy, hz = ldz + 1;
      const hlen = Math.hypot(hx, hy, hz) || 1;
      const spec = Math.pow(Math.max(0, (nx * hx + ny * hy + nz * hz) / hlen), 18) * 0.55 * atten;

      const base = 0.44 + 0.52 * keyDot;
      const r = srcA[idx] * (base * 0.95 + atten * (0.20 + 0.95 * pDot) * 1.05) + spec * 255;
      const g = srcA[idx + 1] * (base * 0.99 + atten * (0.16 + 0.85 * pDot) * 0.78) + spec * 205;
      const b = srcA[idx + 2] * (base * 1.04 + atten * (0.10 + 0.55 * pDot) * 0.46) + spec * 145;
      dst[idx] = Math.min(255, r);
      dst[idx + 1] = Math.min(255, g);
      dst[idx + 2] = Math.min(255, b);
      dst[idx + 3] = al;
    }
  }
  octx.putImageData(out, 0, 0);
  ctx.drawImage(off, dx, dy, dw, dh);
}

function getAtlasRectImageData(atlas, keyTag, sx, sy, sw, sh) {
  if (!atlas) return null;
  const ck = `${keyTag}:${sx},${sy},${sw},${sh}`;
  if (atlasRectDataCache.has(ck)) return atlasRectDataCache.get(ck);
  const c = document.createElement("canvas");
  c.width = sw; c.height = sh;
  const ctx = c.getContext("2d");
  ctx.drawImage(atlas, sx, sy, sw, sh, 0, 0, sw, sh);
  const idata = ctx.getImageData(0, 0, sw, sh);
  atlasRectDataCache.set(ck, idata);
  return idata;
}

function drawLitBumpAtlasRect(ctx, colorAtlas, normalAtlas, styleKey, sx, sy, sw, sh, dx, dy, dw, dh, bumpStrength, lightPower, lxNorm, lyNorm) {
  const aData = getAtlasRectImageData(colorAtlas, styleKey + "_c", sx, sy, sw, sh);
  const nData = getAtlasRectImageData(normalAtlas, styleKey + "_n", sx, sy, sw, sh);
  if (!aData || !nData) {
    if (colorAtlas) ctx.drawImage(colorAtlas, sx, sy, sw, sh, dx, dy, dw, dh);
    return;
  }
  const w = sw, h = sh;
  const off = document.createElement("canvas");
  off.width = w; off.height = h;
  const octx = off.getContext("2d");
  const out = octx.createImageData(w, h);
  const srcA = aData.data, srcN = nData.data, dst = out.data;
  const lx = lxNorm * w, ly = lyNorm * h, lz = Math.max(w, h) * 0.34;
  const rad = Math.max(w, h) * 1.05;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const al = srcA[idx + 3];
      if (al < 6) { dst[idx + 3] = 0; continue; }
      let nx = ((srcN[idx] / 255) * 2 - 1) * bumpStrength;
      // OpenGL normal_gl has +Y up; invert Y for screen-space top-down light coords
      let ny = -((srcN[idx + 1] / 255) * 2 - 1) * bumpStrength;
      let nz = Math.max(0.24, (srcN[idx + 2] / 255) * 2 - 1);
      const nlen = Math.hypot(nx, ny, nz) || 1;
      nx /= nlen; ny /= nlen; nz /= nlen;

      const keyDot = Math.max(0, nx * -0.42 + ny * -0.52 + nz * 0.74);
      const vx = lx - x, vy = ly - y;
      const dist = Math.hypot(vx, vy);
      const t = Math.max(0, 1 - dist / rad);
      const atten = t * t * (3 - 2 * t) * lightPower;
      const llen = Math.hypot(vx, vy, lz) || 1;
      const ldx = vx / llen, ldy = vy / llen, ldz = lz / llen;
      const pDot = Math.max(0, nx * ldx + ny * ldy + nz * ldz);
      const hx = ldx, hy = ldy, hz = ldz + 1;
      const hlen = Math.hypot(hx, hy, hz) || 1;
      const spec = Math.pow(Math.max(0, (nx * hx + ny * hy + nz * hz) / hlen), 20) * 0.52 * atten;

      const base = 0.48 + 0.50 * keyDot;
      dst[idx] = Math.min(255, srcA[idx] * (base * 0.96 + atten * (0.18 + 0.90 * pDot) * 1.04) + spec * 255);
      dst[idx + 1] = Math.min(255, srcA[idx + 1] * (base * 0.99 + atten * (0.15 + 0.84 * pDot) * 0.86) + spec * 215);
      dst[idx + 2] = Math.min(255, srcA[idx + 2] * (base * 1.03 + atten * (0.10 + 0.62 * pDot) * 0.64) + spec * 165);
      dst[idx + 3] = al;
    }
  }
  octx.putImageData(out, 0, 0);
  ctx.drawImage(off, dx, dy, dw, dh);
}

function drawVectorModule(ctx, part, cx, cy, cellPx, rotRad) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotRad);
  const fp = part.footprint || [[0, 0]];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of fp) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  const mx = (minX + maxX) * 0.5, my = (minY + maxY) * 0.5;
  for (const [x, y] of fp) {
    const px = (x - mx) * cellPx;
    const py = (y - my) * cellPx;
    const half = cellPx * 0.46;
    ctx.fillStyle = part.fill;
    ctx.strokeStyle = part.stroke;
    ctx.lineWidth = 2;
    if (part.shape === "triangle" || part.shape === "triangle-long") {
      ctx.beginPath();
      ctx.moveTo(px + half, py);
      ctx.lineTo(px - half, py - half);
      ctx.lineTo(px - half, py + half);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else {
      ctx.fillRect(px - half, py - half, half * 2, half * 2);
      ctx.strokeRect(px - half, py - half, half * 2, half * 2);
    }
  }
  ctx.restore();
}

function drawStateEffectsOverlay(ctx, eff, sim, cx, cy, dw, dh, rotRad) {
  if (!sim) return;
  const part = eff.part;
  const { phase, hpPct, charge, fireImp, destFlash, t } = sim;
  const isWeapon = !!eff.weapon;
  const isThruster = !!part.actuator || part.category === "flight";
  const isShield = (eff.stats.shield || 0) > 0 || part.kind.includes("shield");
  const isPower = (eff.stats.gen_watts || 0) > 0 || part.category === "power";
  const isBeam = isWeapon && /laser|ion|mining|resonance|tractor|disruptor/.test(part.kind);
  const wCol = eff.weapon?.color || "#6ef2ff";

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotRad);

  // 1) FTL-style Offline / Unpowered dimming + indicator
  if (phase === "offline") {
    ctx.fillStyle = "rgba(6, 13, 24, 0.56)";
    ctx.fillRect(-dw * 0.52, -dh * 0.52, dw * 1.04, dh * 1.04);
    ctx.fillStyle = "#8ca2b8";
    ctx.font = "700 10px ui-monospace, Consolas, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("UNPOWERED", 0, dh * 0.5 + 14);
    ctx.restore();
    return;
  }

  // 2) Active / Charge / Fire effects by part archetype
  if (hpPct > 0) {
    // 2a) Weapons: FTL charge bar + muzzle energy + Cosmoteer fire/beam/shell/smoke
    if (isWeapon) {
      const muzzleY = -dh * 0.44;
      if (charge > 0.02 && (phase === "charge" || phase === "fire")) {
        // Muzzle charge glow
        const gRad = (10 + charge * 18);
        const grd = ctx.createRadialGradient(0, muzzleY, 1, 0, muzzleY, gRad);
        grd.addColorStop(0, "rgba(255,255,255,0.92)");
        grd.addColorStop(0.4, wCol);
        grd.addColorStop(1, "rgba(0,0,0,0)");
        ctx.globalAlpha = 0.25 + charge * 0.72;
        ctx.fillStyle = grd;
        ctx.beginPath(); ctx.arc(0, muzzleY, gRad, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1.0;

        // FTL-style charge bar underneath part
        const bw = Math.min(dw * 0.9, 108), bh = 6;
        const by = dh * 0.5 + 9;
        ctx.fillStyle = "rgba(5, 12, 22, 0.88)";
        ctx.fillRect(-bw * 0.5, by, bw, bh);
        ctx.fillStyle = charge >= 0.98 ? "#ffd175" : wCol;
        ctx.fillRect(-bw * 0.5 + 1, by + 1, (bw - 2) * Math.min(1, charge), bh - 2);
        ctx.strokeStyle = "#3b7699"; ctx.lineWidth = 1;
        ctx.strokeRect(-bw * 0.5, by, bw, bh);
      }

      if (fireImp > 0.04) {
        if (isBeam) {
          // Continuous / pulsed energy beam
          const beamLen = Math.max(96, dh * 1.15);
          const beamW = (4 + fireImp * 10);
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.strokeStyle = wCol;
          ctx.globalAlpha = 0.55 * fireImp;
          ctx.lineWidth = beamW * 1.9;
          ctx.beginPath(); ctx.moveTo(0, muzzleY); ctx.lineTo(0, muzzleY - beamLen); ctx.stroke();
          ctx.strokeStyle = "#ffffff";
          ctx.globalAlpha = 0.95 * fireImp;
          ctx.lineWidth = beamW * 0.55;
          ctx.beginPath(); ctx.moveTo(0, muzzleY); ctx.lineTo(0, muzzleY - beamLen); ctx.stroke();
          // Muzzle starburst
          const fRad = 14 + fireImp * 20;
          const fg = ctx.createRadialGradient(0, muzzleY, 1, 0, muzzleY, fRad);
          fg.addColorStop(0, "#ffffff");
          fg.addColorStop(0.38, wCol);
          fg.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = fg;
          ctx.beginPath(); ctx.arc(0, muzzleY, fRad, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        } else {
          // Ballistic / Missile muzzle flash + shell streak + smoke puff
          const travel = (1.0 - fireImp) * 110;
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const fRad = 12 + fireImp * 24;
          const fg = ctx.createRadialGradient(0, muzzleY - 4, 1, 0, muzzleY - 4, fRad);
          fg.addColorStop(0, "#ffffff");
          fg.addColorStop(0.35, "#ffbe55");
          fg.addColorStop(0.75, "rgba(255, 92, 36, 0.45)");
          fg.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = fg;
          ctx.beginPath(); ctx.arc(0, muzzleY - 4, fRad, 0, Math.PI * 2); ctx.fill();
          // Tracer projectile
          ctx.strokeStyle = "#ffe59e";
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(0, muzzleY - travel);
          ctx.lineTo(0, muzzleY - travel - 20);
          ctx.stroke();
          ctx.restore();
          // Recoil smoke rings
          ctx.fillStyle = `rgba(180, 195, 210, ${(fireImp * 0.36).toFixed(2)})`;
          ctx.beginPath(); ctx.arc(-10 - travel * 0.14, muzzleY - 6 - travel * 0.12, 5 + (1 - fireImp) * 10, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(10 + travel * 0.14, muzzleY - 6 - travel * 0.12, 5 + (1 - fireImp) * 10, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    // 2b) Thrusters: Cosmoteer 3-layer plasma exhaust plume
    if (isThruster && (phase === "charge" || phase === "fire" || fireImp > 0.05)) {
      const boost = (phase === "fire" || fireImp > 0.1) ? (1.35 + 0.35 * fireImp) : (0.55 + 0.55 * charge);
      const flick = 0.88 + 0.22 * Math.sin(t * 36);
      const plen = (30 + dh * 0.42) * boost * flick;
      const pw = Math.max(12, dw * 0.30);
      const ny = dh * 0.44;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      // Outer cyan plume
      const pg = ctx.createLinearGradient(0, ny, 0, ny + plen);
      pg.addColorStop(0, "rgba(120, 235, 255, 0.92)");
      pg.addColorStop(0.45, "rgba(50, 175, 255, 0.62)");
      pg.addColorStop(1, "rgba(20, 90, 255, 0)");
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.moveTo(-pw * 0.5, ny); ctx.lineTo(pw * 0.5, ny); ctx.lineTo(0, ny + plen); ctx.closePath();
      ctx.fill();
      // White hot inner core
      ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
      ctx.beginPath();
      ctx.moveTo(-pw * 0.24, ny); ctx.lineTo(pw * 0.24, ny); ctx.lineTo(0, ny + plen * 0.56); ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 2c) Shields: Cosmoteer glowing protective arc + impact ripple
    if (isShield && (phase === "charge" || phase === "fire" || fireImp > 0.05)) {
      const sPow = phase === "fire" ? 1.0 : Math.max(0.25, charge);
      const rad = Math.max(dw, dh) * 0.68;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = `rgba(92, 224, 255, ${(0.35 + 0.55 * sPow).toFixed(2)})`;
      ctx.lineWidth = 5 + fireImp * 5;
      ctx.beginPath(); ctx.arc(0, 0, rad, -Math.PI * 0.82, -Math.PI * 0.18); ctx.stroke();
      ctx.strokeStyle = `rgba(225, 250, 255, ${(0.55 * sPow).toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, rad - 2, -Math.PI * 0.78, -Math.PI * 0.22); ctx.stroke();
      if (fireImp > 0.1) {
        ctx.fillStyle = `rgba(255, 240, 180, ${(fireImp * 0.65).toFixed(2)})`;
        ctx.beginPath(); ctx.arc(0, -rad, 8 + (1 - fireImp) * 18, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    // 2d) Reactors / Power: Core energy breathing pulse
    if (isPower && (phase === "charge" || phase === "fire" || fireImp > 0.05)) {
      const pulse = 0.4 + 0.45 * (0.5 + 0.5 * Math.sin(t * 7)) + fireImp * 0.4;
      const rad = Math.min(dw, dh) * 0.55;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const rg = ctx.createRadialGradient(0, 0, 2, 0, 0, rad);
      rg.addColorStop(0, `rgba(170, 255, 130, ${(0.55 * pulse).toFixed(2)})`);
      rg.addColorStop(0.6, `rgba(70, 235, 175, ${(0.22 * pulse).toFixed(2)})`);
      rg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  // 3) Cosmoteer DamageLevels (_33 at <=66%, _66 heavy cracks + scorch + sparks/fire at <=33%)
  if (hpPct > 0 && hpPct <= 66) {
    const heavy = hpPct <= 33;
    // Scorch overlay
    ctx.fillStyle = heavy ? "rgba(18, 10, 6, 0.34)" : "rgba(14, 10, 8, 0.16)";
    ctx.fillRect(-dw * 0.46, -dh * 0.46, dw * 0.92, dh * 0.92);
    // Deterministic branching cracks
    ctx.strokeStyle = "rgba(8, 6, 6, 0.92)";
    ctx.lineWidth = heavy ? 2.2 : 1.5;
    ctx.beginPath();
    ctx.moveTo(-dw * 0.28, -dh * 0.22); ctx.lineTo(-dw * 0.06, -dh * 0.04); ctx.lineTo(dw * 0.14, dh * 0.18);
    ctx.moveTo(-dw * 0.06, -dh * 0.04); ctx.lineTo(-dw * 0.18, dh * 0.20);
    if (heavy) {
      ctx.moveTo(dw * 0.26, -dh * 0.24); ctx.lineTo(dw * 0.08, -dh * 0.02); ctx.lineTo(dw * 0.24, dh * 0.16);
      ctx.moveTo(dw * 0.08, -dh * 0.02); ctx.lineTo(-dw * 0.04, dh * 0.28);
    }
    ctx.stroke();
    // Hot ember & flickering electric spark when heavy damaged
    if (heavy) {
      const fl = 0.55 + 0.45 * Math.sin(t * 17);
      const fg = ctx.createRadialGradient(-dw * 0.06, -dh * 0.04, 1, -dw * 0.06, -dh * 0.04, 18 * fl + 8);
      fg.addColorStop(0, "rgba(255, 225, 120, 0.85)");
      fg.addColorStop(0.5, "rgba(255, 96, 24, 0.45)");
      fg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = fg;
      ctx.beginPath(); ctx.arc(-dw * 0.06, -dh * 0.04, 24, 0, Math.PI * 2); ctx.fill();
      if (Math.sin(t * 23) > 0.35) {
        ctx.strokeStyle = "#88ecff";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(dw * 0.12, -dh * 0.06);
        ctx.lineTo(dw * 0.20, -dh * 0.16);
        ctx.lineTo(dw * 0.28, -dh * 0.08);
        ctx.stroke();
      }
    }
  }

  // 4) Destroyed detonation shockwave + lingering smoke & short-circuit sparks
  if (hpPct === 0) {
    if (destFlash > 0.02) {
      const r = (1.0 - destFlash) * Math.max(dw, dh) * 0.95 + 12;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = `rgba(255, 180, 82, ${(destFlash * 0.9).toFixed(2)})`;
      ctx.lineWidth = 4 * destFlash + 1;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = `rgba(255, 230, 170, ${(destFlash * 0.45).toFixed(2)})`;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    // Lingering drifting smoke wisps
    for (let i = 0; i < 3; i++) {
      const p = ((t * 0.55 + i * 0.33) % 1.0);
      const sx = Math.sin(t * 1.6 + i * 2.1) * (dw * 0.16);
      const sy = -p * (dh * 0.45);
      ctx.fillStyle = `rgba(110, 122, 138, ${((1 - p) * 0.34).toFixed(2)})`;
      ctx.beginPath(); ctx.arc(sx, sy, 6 + p * 14, 0, Math.PI * 2); ctx.fill();
    }
    if (Math.sin(t * 19) > 0.55) {
      ctx.strokeStyle = "#ffd175";
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-6, 4); ctx.lineTo(6, -8); ctx.lineTo(14, -2); ctx.stroke();
    }
  }

  ctx.restore();
}

function drawPartToCanvas(canvas, eff, opts = {}) {
  // Sync backing store to exact CSS layout pixels * DPR so 1:1 original aspect ratio is ALWAYS preserved (zero horizontal/vertical stretch)
  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(40, Math.round(rect.width || canvas.clientWidth || 190));
  const cssH = Math.max(40, Math.round(rect.height || canvas.clientHeight || 116));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.round(cssW * dpr);
  const targetH = Math.round(cssH * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const W = cssW, H = cssH;
  ctx.clearRect(0, 0, W, H);
  const part = eff.part;
  const showGrid = !!opts.showGrid;
  const rotRad = (opts.rotDeg || 0) * Math.PI / 180;
  const pZoom = showGrid ? (opts.previewZoom || state.previewZoom || 1.0) : 1.0;
  const sim = showGrid ? computeLiveSimSnapshot(eff) : null;
  const recoilPx = (sim && eff.weapon && sim.fireImp > 0.01) ? (sim.fireImp * sim.fireImp * 11 * pZoom) : 0;
  const shakeX = (sim && (sim.fireImp > 0.15 || sim.destFlash > 0.1)) ? (Math.sin(sim.t * 95) * (sim.fireImp * 1.8 + sim.destFlash * 3.5)) : 0;
  const shakeY = (sim && (sim.fireImp > 0.15 || sim.destFlash > 0.1)) ? (Math.cos(sim.t * 83) * (sim.fireImp * 1.4 + sim.destFlash * 3.0)) : 0;

  if (showGrid) {
    ctx.fillStyle = "#040a13";
    ctx.fillRect(0, 0, W, H);
    const step = 42 * pZoom;
    const ox = (W * 0.5) % step, oy = (H * 0.5) % step;
    ctx.strokeStyle = "rgba(52, 118, 162, 0.28)";
    ctx.lineWidth = 1;
    for (let x = ox; x < W; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = oy; y < H; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    // 1 CELL = 42px ruler (scales with inspector zoom)
    const rLen = Math.round(42 * pZoom);
    ctx.strokeStyle = "#6ef2ff";
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(14, 18); ctx.lineTo(14 + rLen, 18); ctx.moveTo(14, 14); ctx.lineTo(14, 22); ctx.moveTo(14 + rLen, 14); ctx.lineTo(14 + rLen, 22); ctx.stroke();
    ctx.fillStyle = "#6ef2ff";
    ctx.font = "600 11px ui-monospace, Consolas, sans-serif";
    ctx.fillText(`1 CELL = 42px (${pZoom.toFixed(2)}×)`, 20 + rLen, 22);
  }

  if (part.item_type === "bulkhead" || part.item_type === "bulkhead_12tier") {
    const mode = eff.meta.visual_layer || "lit_bump";
    const shapeKey = (part.item_type === "bulkhead_12tier") ? (eff.meta.autotile_shape || "seg_hub") : "seg_hub";
    const segA = imgCache.get(part.sprites.seg_albedo);
    const segN = imgCache.get(part.sprites.seg_normal);
    const hubA = imgCache.get(part.sprites.hub_albedo);
    const hubN = imgCache.get(part.sprites.hub_normal);
    if (!segA) return;
    const sNatW = segA.naturalWidth || segA.width || 256;
    const sNatH = segA.naturalHeight || segA.height || 96;
    if (showGrid) {
      if (shapeKey !== "seg_hub" && part.autotiles && part.autotiles[shapeKey]) {
        const tImg = imgCache.get(part.autotiles[shapeKey]);
        if (tImg) {
          const tw = tImg.naturalWidth || 128, th = tImg.naturalHeight || 128;
          const sc = Math.min((W * 0.72) / tw, (H * 0.72) / th) * pZoom;
          const dw = tw * sc, dh = th * sc;
          ctx.drawImage(tImg, (W - dw) * 0.5, (H - dh) * 0.5 + 10, dw, dh);
        }
        return;
      }
      const baseSc = Math.min((W * 0.60) / sNatW, (H * 0.42) / sNatH) * pZoom;
      const dw = sNatW * baseSc, dh = sNatH * baseSc;
      const hNatW = hubA ? (hubA.naturalWidth || 128) : 128;
      const hNatH = hubA ? (hubA.naturalHeight || 128) : 128;
      const hubSc = Math.min(dh / hNatH, (W * 0.22) / hNatW);
      const hw = hNatW * hubSc, hh = hNatH * hubSc;
      const gap = 12 * pZoom;
      const totalW = dw + (hubA ? gap + hw : 0);
      const sx = (W - totalW) * 0.5, sy = H * 0.5 - dh * 0.5 + 8;
      const hx = sx + dw + gap, hy = H * 0.5 - hh * 0.5 + 8;
      if (mode === "normal") {
        if (segN) ctx.drawImage(segN, sx, sy, dw, dh);
        if (hubN) ctx.drawImage(hubN, hx, hy, hw, hh);
      } else if (mode === "lit_bump") {
        drawLitBumpSprite(ctx, segA, segN, sx, sy, dw, dh, eff.stats.bump_strength || 1.1, eff.stats.light_intensity || 0.85, state.previewLightX, state.previewLightY);
        if (hubA) drawLitBumpSprite(ctx, hubA, hubN, hx, hy, hw, hh, eff.stats.bump_strength || 1.1, eff.stats.light_intensity || 0.85, 0.25, 0.35);
      } else {
        ctx.drawImage(segA, sx, sy, dw, dh);
        if (hubA) ctx.drawImage(hubA, hx, hy, hw, hh);
      }
      if (mode === "lit_bump") {
        const lx = sx + state.previewLightX * dw, ly = sy + state.previewLightY * dh;
        ctx.beginPath(); ctx.arc(lx, ly, 6, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255, 195, 95, 0.9)"; ctx.fill();
        ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.4; ctx.stroke();
      }
      drawStateEffectsOverlay(ctx, eff, sim, sx + dw * 0.5, sy + dh * 0.5, dw, dh, 0);
    } else {
      const sc = Math.min((W * 0.86) / sNatW, (H * 0.72) / sNatH);
      const dw = sNatW * sc, dh = sNatH * sc;
      ctx.drawImage(segA, (W - dw) * 0.5, (H - dh) * 0.5, dw, dh);
    }
    return;
  }

  if (part.item_type === "door") {
    const mode = eff.meta.visual_layer || "lit_bump";
    const autoOpen = (sim && (sim.phase === "charge" || sim.phase === "fire")) ? (Math.sin(sim.t * 3.0) > 0) : false;
    const isOpen = showGrid ? (state.previewDoorOpen || autoOpen) : false;
    const alImg = imgCache.get(isOpen ? part.sprites.open_albedo : part.sprites.closed_albedo);
    const nmImg = imgCache.get(isOpen ? part.sprites.open_normal : part.sprites.closed_normal);
    if (!alImg) return;
    const dNatW = alImg.naturalWidth || alImg.width || 256;
    const dNatH = alImg.naturalHeight || alImg.height || 100;
    if (showGrid) {
      const sc = Math.min((W * 0.72) / dNatW, (H * 0.56) / dNatH) * pZoom;
      const dw = dNatW * sc, dh = dNatH * sc;
      const sx = (W - dw) * 0.5 + shakeX, sy = (H - dh) * 0.5 + 8 + shakeY;
      if (mode === "normal") {
        if (nmImg) ctx.drawImage(nmImg, sx, sy, dw, dh);
      } else if (mode === "lit_bump") {
        drawLitBumpSprite(ctx, alImg, nmImg, sx, sy, dw, dh, eff.stats.bump_strength || 1.1, eff.stats.light_intensity || 0.85, state.previewLightX, state.previewLightY);
        const lx = sx + state.previewLightX * dw, ly = sy + state.previewLightY * dh;
        ctx.beginPath(); ctx.arc(lx, ly, 6, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255, 195, 95, 0.9)"; ctx.fill();
        ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.4; ctx.stroke();
      } else {
        ctx.drawImage(alImg, sx, sy, dw, dh);
      }
      drawStateEffectsOverlay(ctx, eff, sim, sx + dw * 0.5, sy + dh * 0.5, dw, dh, 0);
    } else {
      const sc = Math.min((W * 0.84) / dNatW, (H * 0.76) / dNatH);
      const dw = dNatW * sc, dh = dNatH * sc;
      ctx.drawImage(alImg, (W - dw) * 0.5, (H - dh) * 0.5, dw, dh);
    }
    return;
  }

  // Ship Module (Style A/C OpenGL Bump Atlas — Intact / Destroyed / Compare OR Cosmoteer Atlas OR Vector)
  const modStyle = resolveModuleStyle(eff);
  const dmgState = resolveModuleDamageState(eff);
  const themeDef = THEMES.find(t => t[0] === eff.meta.design_theme);
  const tint = themeDef ? themeDef[2] : null;
  if ((modStyle === "A" || modStyle === "C") && part.ac_rect) {
    const cIntact = acImgs[modStyle + "_color"];
    const nIntact = acImgs[modStyle + "_normal_gl"];
    const cDest = acImgs[modStyle + "_destroyed_color"];
    const nDest = acImgs[modStyle + "_destroyed_normal_gl"];
    const [sx, sy, sw, sh] = part.ac_rect;
    const acView = showGrid ? (eff.meta.ac_view || "lit_bump") : "albedo";

    const drawOneAC = (cAtl, nAtl, keyTag, cx, cy, maxW, maxH, applyRecoil = false) => {
      if (!cAtl) return null;
      const scale = Math.min(maxW / sw, maxH / sh) * pZoom;
      const dw = sw * scale, dh = sh * scale;
      ctx.save();
      ctx.translate(cx + (applyRecoil ? shakeX : 0), cy + (applyRecoil ? shakeY : 0));
      ctx.rotate(rotRad);
      if (applyRecoil && recoilPx > 0) ctx.translate(0, recoilPx);
      if (acView === "normal" && nAtl) {
        ctx.drawImage(nAtl, sx, sy, sw, sh, -dw * 0.5, -dh * 0.5, dw, dh);
      } else if (acView === "lit_bump" && nAtl) {
        drawLitBumpAtlasRect(ctx, cAtl, nAtl, keyTag, sx, sy, sw, sh, -dw * 0.5, -dh * 0.5, dw, dh, eff.stats.bump_strength || 1.15, eff.stats.light_intensity || 0.85, state.previewLightX, state.previewLightY);
      } else {
        ctx.drawImage(cAtl, sx, sy, sw, sh, -dw * 0.5, -dh * 0.5, dw, dh);
      }
      if (tint && acView !== "normal") {
        ctx.globalCompositeOperation = "source-atop";
        ctx.fillStyle = tint;
        ctx.fillRect(-dw * 0.5, -dh * 0.5, dw, dh);
      }
      ctx.restore();
      return { cx, cy, dw, dh };
    };

    if (dmgState === "compare" && cIntact && cDest && (!sim || (sim.phase === "idle" && sim.hpPct === 100 && sim.fireImp <= 0.01))) {
      if (showGrid) {
        const leftBox = drawOneAC(cIntact, nIntact, modStyle + "_intact", W * 0.27, H * 0.54, W * 0.42, H * 0.62);
        const rightBox = drawOneAC(cDest, nDest, modStyle + "_dest", W * 0.73, H * 0.54, W * 0.42, H * 0.62);
        ctx.strokeStyle = "rgba(110, 242, 255, 0.42)";
        ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(W * 0.5, 32); ctx.lineTo(W * 0.5, H - 8); ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = "700 11px system-ui, 'Malgun Gothic', sans-serif";
        ctx.fillStyle = "#74f2ce";
        ctx.fillText("정상 (Intact)", 16, H - 10);
        ctx.fillStyle = "#ff8c7a";
        ctx.fillText("파괴됨 (Destroyed)", W * 0.5 + 14, H - 10);
        if (acView === "lit_bump" && rightBox) {
          const lx = (rightBox.cx - rightBox.dw * 0.5) + state.previewLightX * rightBox.dw;
          const ly = (rightBox.cy - rightBox.dh * 0.5) + state.previewLightY * rightBox.dh;
          ctx.beginPath(); ctx.arc(lx, ly, 5.5, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255, 200, 105, 0.9)"; ctx.fill();
          ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.3; ctx.stroke();
        }
        return;
      } else {
        // Card thumbnail split intact (left) / destroyed (right)
        const scale = Math.min((W * 0.78) / sw, (H * 0.82) / sh);
        const dw = sw * scale, dh = sh * scale;
        const dx = (W - dw) * 0.5, dy = (H - dh) * 0.5;
        ctx.save();
        ctx.beginPath(); ctx.rect(0, 0, W * 0.5, H); ctx.clip();
        ctx.drawImage(cIntact, sx, sy, sw, sh, dx, dy, dw, dh);
        ctx.restore();
        ctx.save();
        ctx.beginPath(); ctx.rect(W * 0.5, 0, W * 0.5, H); ctx.clip();
        ctx.drawImage(cDest, sx, sy, sw, sh, dx, dy, dw, dh);
        ctx.restore();
        ctx.strokeStyle = "rgba(255, 130, 115, 0.75)";
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(W * 0.5, 8); ctx.lineTo(W * 0.5, H - 8); ctx.stroke();
        return;
      }
    }

    const simForcesDest = (sim && (sim.phase === "destroyed" || sim.hpPct === 0));
    const useDest = ((dmgState === "destroyed" || simForcesDest) && cDest);
    const cAtlas = useDest ? cDest : cIntact;
    const nAtlas = useDest ? nDest : nIntact;
    if (cAtlas) {
      const box = drawOneAC(cAtlas, nAtlas, modStyle + (useDest ? "_dest" : "_intact"), W * 0.5, H * 0.5 + (showGrid ? 8 : 0), showGrid ? W * 0.68 : W * 0.78, showGrid ? H * 0.72 : H * 0.82, showGrid);
      if (showGrid && box) {
        drawStateEffectsOverlay(ctx, eff, sim, box.cx + shakeX, box.cy + shakeY, box.dw, box.dh, rotRad);
        if (acView === "lit_bump") {
          const lx = (box.cx - box.dw * 0.5) + state.previewLightX * box.dw;
          const ly = (box.cy - box.dh * 0.5) + state.previewLightY * box.dh;
          ctx.beginPath(); ctx.arc(lx, ly, 6, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255, 200, 105, 0.9)"; ctx.fill();
          ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.4; ctx.stroke();
        }
      }
      return;
    }
  }

  const rects = part.atlas_rects || {};
  const layer = eff.meta.visual_layer || "composite";
  const baseRect = (layer === "roof" && rects.roof) ? rects.roof : (layer === "turret" && rects.turret ? rects.turret : (rects.cutaway || rects.roof || rects.turret));

  if (atlasImg && baseRect) {
    const [sx, sy, sw, sh] = baseRect;
    const maxW = showGrid ? W * 0.62 : W * 0.78;
    const maxH = showGrid ? H * 0.68 : H * 0.78;
    const scale = Math.min(maxW / sw, maxH / sh) * pZoom;
    const dw = sw * scale, dh = sh * scale;
    const cx = W * 0.5 + (showGrid ? shakeX : 0);
    const cy = H * 0.5 + (showGrid ? 8 + shakeY : 0);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotRad);
    ctx.drawImage(atlasImg, sx, sy, sw, sh, -dw * 0.5, -dh * 0.5, dw, dh);
    if (layer === "composite" && rects.turret && baseRect !== rects.turret) {
      const [tx, ty, tw, th] = rects.turret;
      ctx.save();
      // Authentic Cosmoteer ChainedTo=Turret independent aim sweep + recoil kickback!
      const sweep = (sim && (sim.phase === "charge" || sim.phase === "fire")) ? Math.sin(sim.t * 2.2) * 0.16 : 0;
      ctx.rotate(sweep);
      if (recoilPx > 0) ctx.translate(0, recoilPx);
      ctx.drawImage(atlasImg, tx, ty, tw, th, -dw * 0.5, -dh * 0.5, dw, dh);
      ctx.restore();
    }
    if (tint) {
      ctx.globalCompositeOperation = "source-atop";
      ctx.fillStyle = tint;
      ctx.fillRect(-dw * 0.5, -dh * 0.5, dw, dh);
    }
    ctx.restore();
    if (showGrid) {
      if (sim && (sim.phase === "destroyed" || sim.hpPct === 0)) {
        ctx.fillStyle = "rgba(10, 8, 8, 0.48)";
        ctx.fillRect(cx - dw * 0.48, cy - dh * 0.48, dw * 0.96, dh * 0.96);
      }
      drawStateEffectsOverlay(ctx, eff, sim, cx, cy, dw, dh, rotRad);
    }
  } else {
    const cellPx = showGrid ? (42 * pZoom) : Math.max(20, Math.min(H * 0.36, 28 * state.gridZoom));
    drawVectorModule(ctx, part, W * 0.5, H * 0.5 + (showGrid ? 8 : 0), cellPx, rotRad);
    if (showGrid) drawStateEffectsOverlay(ctx, eff, sim, W * 0.5, H * 0.5 + 8, cellPx * 1.4, cellPx * 1.4, rotRad);
  }
}

function statSummaryText(eff) {
  const p = eff.part, s = eff.stats;
  if (p.item_type === "bulkhead_12tier") return `HP ${s.max_hp} · ${s.mass_kg}kg · Cr ${s.build_credit}`;
  if (p.item_type === "bulkhead") return `Lv1 ${s.lv1_hp} · Lv2 ${s.lv2_hp} · Lv3 ${s.lv3_hp} HP`;
  if (p.item_type === "door") return `Lv1 ${s.lv1_hp} · Lv2 ${s.lv2_hp} · Lv3 ${s.lv3_hp} HP`;
  if (eff.weapon) return `DMG ${eff.weapon.damage} · ${eff.weapon.firing_arc_deg}° · HP ${s.hp}`;
  if (p.actuator) return `추력 ${s.force}N · HP ${s.hp}`;
  if (s.shield > 0) return `방어막 +${s.shield}층 · HP ${s.hp}`;
  if (s.gen_watts > 0) return `발전 +${s.gen_watts}W · HP ${s.hp}`;
  return `HP ${s.hp} · 질량 ${s.mass}t`;
}

function renderTabs() {
  const el = document.getElementById("cat-tabs");
  for (const [id, label] of CATEGORIES) {
    let cnt = 0;
    if (id === "all") cnt = CATALOG_DATA.parts.length;
    else if (id === "modified") cnt = CATALOG_DATA.parts.filter(p => isPartModified(p.kind)).length;
    else cnt = CATALOG_DATA.parts.filter(p => p.category === id).length;
    let b = el.querySelector(`button[data-cat="${id}"]`);
    if (!b) {
      b = document.createElement("button");
      b.dataset.cat = id;
      b.onclick = () => { state.category = id; renderTabs(); renderGrid(); };
      el.appendChild(b);
    }
    b.className = "tab" + (state.category === id ? " active" : "");
    b.textContent = `${label} (${cnt})`;
  }
}

function renderSummary() {
  const total = CATALOG_DATA.parts.length;
  const modCount = CATALOG_DATA.parts.filter(p => isPartModified(p.kind)).length;
  const enabledMods = CATALOG_DATA.parts.filter(p => p.item_type === "module" && getEffectivePart(p).enabled).length;
  const stNames = { default: "기본", A: "A안·산업금속", C: "C안·스타일라이즈" };
  const dmgNames = { intact: "정상", destroyed: "파괴됨", compare: "정상↔파괴" };
  document.getElementById("hdr-summary").textContent =
    `100% 오프라인 단일 HTML · 전체 ${total}종 (활성 모듈 ${enabledMods} · 시안 ${stNames[state.globalArtStyle] || state.globalArtStyle}/${dmgNames[state.globalDamageState] || "정상"} · 격벽 ${state.activeBulkheadId} · 도어 ${state.activeDoorId} · 수정됨 ${modCount}건) · 빌드 1칸=42px`;
  renderTabs();
}

function getFilteredParts() {
  const q = state.search.trim().toLowerCase();
  return CATALOG_DATA.parts.filter(p => {
    if (state.category === "modified" && !isPartModified(p.kind)) return false;
    else if (state.category !== "all" && state.category !== "modified" && p.category !== state.category) return false;
    if (!q) return true;
    const eff = getEffectivePart(p);
    return (
      p.kind.toLowerCase().includes(q) ||
      p.label.toLowerCase().includes(q) ||
      p.en_label.toLowerCase().includes(q) ||
      (p.cosmo_id || "").toLowerCase().includes(q) ||
      (eff.meta.design_theme || "").toLowerCase().includes(q)
    );
  });
}

function renderGridCardMeta(kind) {
  const card = document.querySelector(`.card[data-kind="${kind}"]`);
  if (!card) return;
  const p = CATALOG_DATA.parts.find(x => x.kind === kind);
  if (!p) return;
  const eff = getEffectivePart(p);
  card.classList.toggle("disabled", p.item_type === "module" && !eff.enabled);
  const stEl = card.querySelector(".card-stats");
  if (stEl) stEl.textContent = statSummaryText(eff);
  const tlEl = card.querySelector(".badge-tl");
  if (tlEl && p.item_type === "module") {
    const ms = resolveModuleStyle(eff);
    const ds = resolveModuleDamageState(eff);
    const stTag = ms === "A" ? "A안" : (ms === "C" ? "C안" : p.source);
    const dTag = (ms !== "default" && ds === "destroyed") ? "·파괴" : ((ms !== "default" && ds === "compare") ? "·비교" : "");
    tlEl.textContent = `${p.size_label} · ${stTag}${dTag}`;
  }
  const trEl = card.querySelector(".badge-tr");
  if (trEl) {
    if (p.item_type === "bulkhead" || p.item_type === "bulkhead_12tier") trEl.textContent = (p.art_id === state.activeBulkheadId) ? "채택 ★" : p.tier;
    else if (p.item_type === "door") trEl.textContent = (p.art_id === state.activeDoorId) ? "채택 ★" : p.tier;
    else trEl.textContent = eff.enabled ? "ON" : "OFF";
  }
  let modEl = card.querySelector(".badge-mod");
  if (isPartModified(kind)) {
    if (!modEl) {
      modEl = document.createElement("span");
      modEl.className = "badge-mod";
      modEl.textContent = "수정됨 ★";
      card.querySelector(".thumb-wrap").appendChild(modEl);
    }
  } else if (modEl) {
    modEl.remove();
  }
  const c = card.querySelector("canvas");
  if (c) drawPartToCanvas(c, eff, { showGrid: false });
}

function renderGrid() {
  const grid = document.getElementById("part-grid");
  grid.innerHTML = "";
  const list = getFilteredParts();
  for (const p of list) {
    const eff = getEffectivePart(p);
    const card = document.createElement("article");
    card.className = "card" + (p.kind === state.selectedKind ? " selected" : "") + (p.item_type === "module" && !eff.enabled ? " disabled" : "");
    card.dataset.kind = p.kind;
    card.onclick = () => selectPart(p.kind);

    const isBh = (p.item_type === "bulkhead" || p.item_type === "bulkhead_12tier");
    const isAdopted = (isBh && p.art_id === state.activeBulkheadId) || (p.item_type === "door" && p.art_id === state.activeDoorId);
    const trText = (isBh || p.item_type === "door") ? (isAdopted ? "채택 ★" : p.tier) : (eff.enabled ? "ON" : "OFF");
    const ms = p.item_type === "module" ? resolveModuleStyle(eff) : "default";
    const ds = p.item_type === "module" ? resolveModuleDamageState(eff) : "intact";
    const dTag = (ms !== "default" && ds === "destroyed") ? "·파괴" : ((ms !== "default" && ds === "compare") ? "·비교" : "");
    const tlSource = (ms === "A" ? "A안" : (ms === "C" ? "C안" : p.source)) + dTag;

    card.innerHTML = `
      <div class="thumb-wrap">
        <canvas width="190" height="104"></canvas>
        <span class="badge-tl">${p.size_label} · ${tlSource}</span>
        <span class="badge-tr">${trText}</span>
        ${isPartModified(p.kind) ? '<span class="badge-mod">수정됨 ★</span>' : ""}
      </div>
      <div class="card-body">
        <div class="card-title">${p.label}</div>
        <div class="card-sub">${p.kind}</div>
        <div class="card-stats">${statSummaryText(eff)}</div>
      </div>`;
    grid.appendChild(card);
    drawPartToCanvas(card.querySelector("canvas"), eff, { showGrid: false });
  }
}

function selectPart(kind) {
  state.selectedKind = kind;
  state.previewRot = 0;
  document.querySelectorAll(".card.selected").forEach(el => el.classList.remove("selected"));
  const cur = document.querySelector(`.card[data-kind="${kind}"]`);
  if (cur) cur.classList.add("selected");
  renderInspector();
}

function renderPreview() {
  const p = CATALOG_DATA.parts.find(x => x.kind === state.selectedKind);
  if (!p) return;
  const eff = getEffectivePart(p);
  if (state.previewEngine === "godot" && state.godotReady) {
    computeLiveSimSnapshot(eff);
    pushStateToGodot();
    return;
  }
  drawPartToCanvas(document.getElementById("preview-canvas"), eff, { showGrid: true, rotDeg: state.previewRot });
}

function renderDerivedChips() {
  const p = CATALOG_DATA.parts.find(x => x.kind === state.selectedKind);
  if (!p) return;
  const eff = getEffectivePart(p);
  const s = eff.stats;
  const chips = [];
  if (p.item_type === "module") {
    const ms = resolveModuleStyle(eff);
    const msLbl = ms === "A" ? "A안 산업 금속" : (ms === "C" ? "C안 스타일라이즈" : "기본 Cosmoteer");
    chips.push(`시안 <strong>${msLbl}</strong>`);
    chips.push(`규격 <strong>${p.size_label} (${p.footprint.length}칸)</strong>`);
    chips.push(`HP/질량 <strong>${(s.hp / Math.max(0.1, s.mass)).toFixed(1)}</strong>`);
    if (s.gen_watts > 0) chips.push(`발전 <strong>+${s.gen_watts}W</strong>`);
    if (s.load_watts > 0) chips.push(`소비 <strong>-${s.load_watts}W</strong>`);
    if (s.force > 0) chips.push(`추력비 <strong>${Math.round(s.force / Math.max(0.1, s.mass))} N/t</strong>`);
    if (eff.weapon) {
      const dps = eff.weapon.damage / Math.max(0.05, eff.weapon.cooldown);
      chips.push(`실전 DPS <strong>${dps.toFixed(1)}</strong>`);
      const wLbl = document.getElementById("weapon-dps-lbl");
      if (wLbl) wLbl.textContent = `DPS ${dps.toFixed(1)} · 사거리 ${eff.weapon.range}m`;
    }
  } else if (p.item_type === "bulkhead_12tier") {
    chips.push(`내성 <strong>물리 ${s.kinetic_resist_pct}% · 폭발 ${s.blast_resist_pct}% · 열 ${s.thermal_resist_pct}%</strong>`);
    chips.push(`압력 한계 <strong>${s.pressure_limit_kpa} kPa</strong>`);
    chips.push(`누출 <strong>${s.leak_lps_at_100kpa} L/s</strong>`);
    if (s.standby_w > 0 || s.active_w > 0) chips.push(`전력 <strong>${s.standby_w}W / ${s.active_w}W</strong>`);
  } else {
    chips.push(`빌드 규격 <strong>Edge 42px</strong>`);
    chips.push(`기체 차단 <strong>${s.gas_seal ? "완전 밀폐" : "비밀폐"}</strong>`);
    chips.push(`폭발 감쇠 <strong>×${Number(s.blast_mult).toFixed(2)}</strong>`);
  }
  document.getElementById("derived-chips").innerHTML = chips.map(c => `<span class="chip">${c}</span>`).join("");
}

function addSliderRow(container, label, val, min, max, step, onChange) {
  const row = document.createElement("div");
  row.className = "ctrl-row";
  row.innerHTML = `<label title="${label}">${label}</label><input type="range" min="${min}" max="${max}" step="${step}" value="${val}" /><input type="number" min="${min}" max="${max}" step="${step}" value="${val}" />`;
  const rng = row.querySelector('input[type="range"]');
  const num = row.querySelector('input[type="number"]');
  const apply = (v) => {
    const n = Number(v);
    if (Number.isNaN(n)) return;
    rng.value = n; num.value = n;
    onChange(n);
  };
  rng.oninput = () => apply(rng.value);
  num.onchange = () => apply(num.value);
  container.appendChild(row);
}

function renderInspector() {
  const p = CATALOG_DATA.parts.find(x => x.kind === state.selectedKind);
  if (!p) return;
  const eff = getEffectivePart(p);
  document.getElementById("insp-title").textContent = p.label;
  document.getElementById("insp-id").textContent = p.cosmo_id ? `${p.kind}  ·  ${p.cosmo_id}` : p.kind;
  document.getElementById("insp-desc").textContent = p.description;
  const dmgBox = document.getElementById("insp-dmg-intent");
  if (dmgBox) {
    const msCur = p.item_type === "module" ? resolveModuleStyle(eff) : "default";
    const dsCur = p.item_type === "module" ? resolveModuleDamageState(eff) : "intact";
    if (p.damage_intent_ko && msCur !== "default" && dsCur !== "intact") {
      dmgBox.innerHTML = `<strong>파괴됨 시안 의도 (${msCur}안):</strong> ${p.damage_intent_ko}`;
      dmgBox.style.display = "block";
    } else {
      dmgBox.style.display = "none";
    }
  }
  document.getElementById("insp-badge").textContent = `${p.source} · ${p.size_label}`;

  // Preview mode buttons
  const pbar = document.getElementById("preview-controls");
  pbar.innerHTML = "";
  if (p.item_type === "bulkhead" || p.item_type === "bulkhead_12tier" || p.item_type === "door") {
    for (const [mId, mLbl] of [["lit_bump", "범프+라이트"], ["albedo", "알베도 원본"], ["normal", "범프맵(Normal)"]]) {
      const b = document.createElement("button");
      b.className = "pill" + (eff.meta.visual_layer === mId ? " active" : "");
      b.textContent = mLbl;
      b.onclick = () => {
        setPartField(p.kind, "meta", "visual_layer", mId);
        if (p.item_type === "bulkhead_12tier") setPartField(p.kind, "meta", "autotile_shape", "seg_hub");
        renderInspector();
      };
      pbar.appendChild(b);
    }
    if (p.item_type === "door") {
      const ob = document.createElement("button");
      ob.className = "pill" + (state.previewDoorOpen ? " active" : "");
      ob.textContent = state.previewDoorOpen ? "상태: 개방(Open)" : "상태: 밀폐(Closed)";
      ob.onclick = () => { state.previewDoorOpen = !state.previewDoorOpen; renderInspector(); };
      pbar.appendChild(ob);
    }
    const adoptBtn = document.createElement("button");
    const isBhType = (p.item_type === "bulkhead" || p.item_type === "bulkhead_12tier");
    const isAct = (isBhType ? state.activeBulkheadId : state.activeDoorId) === p.art_id;
    adoptBtn.className = "pill" + (isAct ? " active" : "");
    adoptBtn.textContent = isAct ? "인게임 활성 시안 ★" : "이 시안 채택하기";
    adoptBtn.onclick = () => {
      if (isBhType) state.activeBulkheadId = p.art_id;
      else state.activeDoorId = p.art_id;
      saveState();
      renderSummary();
      renderGrid();
      renderInspector();
      showToast(`${p.art_id} 시안을 인게임 활성 아트 시안으로 채택했습니다.`);
    };
    pbar.appendChild(adoptBtn);

    if (p.item_type === "bulkhead_12tier" && p.autotiles) {
      const curShape = eff.meta.autotile_shape || "seg_hub";
      for (const [sk, slbl] of BH12_SHAPES) {
        const sb = document.createElement("button");
        sb.className = "pill" + (curShape === sk ? " active" : "");
        sb.textContent = slbl;
        sb.onclick = () => { setPartField(p.kind, "meta", "autotile_shape", sk); renderInspector(); };
        pbar.appendChild(sb);
      }
    }
  } else {
    const modStyle = resolveModuleStyle(eff);
    if (p.ac_rect) {
      for (const [sid, slbl] of [["default", "기본 Cosmoteer"], ["A", "A안 · 산업금속"], ["C", "C안 · 스타일라이즈"]]) {
        const b = document.createElement("button");
        b.className = "pill" + (modStyle === sid ? " active" : "");
        b.dataset.modStyle = sid;
        b.textContent = slbl;
        b.onclick = () => {
          setPartField(p.kind, "meta", "art_style", sid);
          renderInspector();
        };
        pbar.appendChild(b);
      }
    }
    if ((modStyle === "A" || modStyle === "C") && p.ac_rect) {
      const dmgSt = resolveModuleDamageState(eff);
      for (const [did, dlbl] of [["intact", "정상"], ["destroyed", "파괴됨"], ["compare", "정상↔파괴 비교"]]) {
        const db = document.createElement("button");
        db.className = "pill" + (dmgSt === did ? " active" : "");
        db.dataset.modDmg = did;
        db.textContent = dlbl;
        db.onclick = () => { setPartField(p.kind, "meta", "damage_state", did); renderInspector(); };
        pbar.appendChild(db);
      }
      const acv = eff.meta.ac_view || "lit_bump";
      for (const [vid, vlbl] of [["lit_bump", "범프+라이트"], ["albedo", "알베도"], ["normal", "노멀맵(GL)"]]) {
        const vb = document.createElement("button");
        vb.className = "pill" + (acv === vid ? " active" : "");
        vb.textContent = vlbl;
        vb.onclick = () => { setPartField(p.kind, "meta", "ac_view", vid); renderInspector(); };
        pbar.appendChild(vb);
      }
    } else {
      const layers = [];
      if (p.atlas_rects?.cutaway && p.atlas_rects?.turret) layers.push(["composite", "단면+포탑"]);
      if (p.atlas_rects?.cutaway) layers.push(["cutaway", "내부 단면"]);
      if (p.atlas_rects?.roof) layers.push(["roof", "외장 선체"]);
      if (p.atlas_rects?.turret) layers.push(["turret", "포탑 단독"]);
      if (!layers.length) layers.push(["vector", "벡터 실루엣"]);
      for (const [lid, llbl] of layers) {
        const b = document.createElement("button");
        b.className = "pill" + (eff.meta.visual_layer === lid ? " active" : "");
        b.textContent = llbl;
        b.onclick = () => { setPartField(p.kind, "meta", "visual_layer", lid); renderInspector(); };
        pbar.appendChild(b);
      }
    }
    const rb = document.createElement("button");
    rb.className = "pill";
    rb.textContent = `회전 ${state.previewRot}° ↻`;
    rb.onclick = () => { state.previewRot = (state.previewRot + 90) % 360; renderInspector(); };
    pbar.appendChild(rb);
  }
  const zb = document.createElement("button");
  zb.className = "pill" + (state.previewZoom !== 1.0 ? " active" : "");
  zb.textContent = `프리뷰 ${state.previewZoom.toFixed(2)}× 🔍`;
  zb.onclick = () => {
    const steps = [1.0, 1.4, 1.8, 0.75];
    const idx = steps.findIndex(v => Math.abs(v - state.previewZoom) < 0.05);
    state.previewZoom = steps[(idx + 1) % steps.length];
    saveState();
    renderInspector();
  };
  pbar.appendChild(zb);

  // Meta & Art Theme controls
  const mbox = document.getElementById("meta-controls");
  mbox.innerHTML = "";
  if (p.item_type === "module") {
    mbox.innerHTML = `
      <div class="meta-field">
        <label>디자인 테마 (시안 톤)</label>
        <select id="sel-theme">${THEMES.map(([id, lbl]) => `<option value="${id}" ${eff.meta.design_theme === id ? "selected" : ""}>${lbl}</option>`).join("")}</select>
      </div>
      <div class="meta-field">
        <label>등급 (Grade)</label>
        <select id="sel-grade">${GRADES.map(([id, lbl]) => `<option value="${id}" ${eff.meta.grade === id ? "selected" : ""}>${lbl}</option>`).join("")}</select>
      </div>
      <div class="meta-field">
        <label>빌드 모드 팔레트 노출</label>
        <select id="sel-enabled">
          <option value="true" ${eff.enabled ? "selected" : ""}>활성화 (ON)</option>
          <option value="false" ${!eff.enabled ? "selected" : ""}>숨김 (OFF)</option>
        </select>
      </div>
      <div class="meta-field">
        <label>재질 (Material)</label>
        <input id="inp-material" value="${eff.meta.material || "standard"}" />
      </div>`;
    document.getElementById("sel-theme").onchange = (e) => {
      const th = e.target.value;
      const code = (THEMES.find(t => t[0] === th)?.[1] || "TH").slice(0, 2);
      setPartField(p.kind, "meta", "design_theme", th);
      setPartField(p.kind, "meta", "theme_code", code);
    };
    document.getElementById("sel-grade").onchange = (e) => setPartField(p.kind, "meta", "grade", e.target.value);
    document.getElementById("sel-enabled").onchange = (e) => setPartField(p.kind, "enabled", null, e.target.value === "true");
    document.getElementById("inp-material").onchange = (e) => setPartField(p.kind, "meta", "material", e.target.value.trim() || "standard");
  }

  // Base Stats Sliders
  const sbox = document.getElementById("stats-controls");
  sbox.innerHTML = "";
  const s = eff.stats;
  if (p.item_type === "bulkhead") {
    addSliderRow(sbox, "Lv.1 HP", s.lv1_hp, 40, 400, 10, v => setPartField(p.kind, "stats", "lv1_hp", v));
    addSliderRow(sbox, "Lv.2 HP", s.lv2_hp, 80, 700, 10, v => setPartField(p.kind, "stats", "lv2_hp", v));
    addSliderRow(sbox, "Lv.3 HP", s.lv3_hp, 120, 1000, 10, v => setPartField(p.kind, "stats", "lv3_hp", v));
    addSliderRow(sbox, "폭발 감쇠율", s.blast_mult, 0.05, 1.0, 0.01, v => setPartField(p.kind, "stats", "blast_mult", v));
    addSliderRow(sbox, "범프 강도", s.bump_strength, 0.0, 2.2, 0.05, v => setPartField(p.kind, "stats", "bump_strength", v));
    addSliderRow(sbox, "포인트 라이트", s.light_intensity, 0.0, 1.6, 0.05, v => setPartField(p.kind, "stats", "light_intensity", v));
  } else if (p.item_type === "bulkhead_12tier") {
    addSliderRow(sbox, "최대 HP", s.max_hp, 50, 2000, 10, v => setPartField(p.kind, "stats", "max_hp", v));
    addSliderRow(sbox, "질량 (kg)", s.mass_kg, 5, 250, 1, v => setPartField(p.kind, "stats", "mass_kg", v));
    addSliderRow(sbox, "건조 크레딧", s.build_credit, 10, 6000, 10, v => setPartField(p.kind, "stats", "build_credit", v));
    addSliderRow(sbox, "물리 내성(%)", s.kinetic_resist_pct, 0, 80, 1, v => setPartField(p.kind, "stats", "kinetic_resist_pct", v));
    addSliderRow(sbox, "폭발 내성(%)", s.blast_resist_pct, 0, 80, 1, v => setPartField(p.kind, "stats", "blast_resist_pct", v));
    addSliderRow(sbox, "열 내성(%)", s.thermal_resist_pct, 0, 80, 1, v => setPartField(p.kind, "stats", "thermal_resist_pct", v));
    addSliderRow(sbox, "열전도(W/K)", s.conductance_w_per_k, 0.5, 40, 0.5, v => setPartField(p.kind, "stats", "conductance_w_per_k", v));
    addSliderRow(sbox, "압력 한계(kPa)", s.pressure_limit_kpa, 80, 1200, 10, v => setPartField(p.kind, "stats", "pressure_limit_kpa", v));
    addSliderRow(sbox, "누출률(L/s)", s.leak_lps_at_100kpa, 0.0, 1.0, 0.01, v => setPartField(p.kind, "stats", "leak_lps_at_100kpa", v));
    addSliderRow(sbox, "대기 전력(W)", s.standby_w, 0, 200, 5, v => setPartField(p.kind, "stats", "standby_w", v));
    addSliderRow(sbox, "활성 전력(W)", s.active_w, 0, 600, 10, v => setPartField(p.kind, "stats", "active_w", v));
    addSliderRow(sbox, "범프 강도", s.bump_strength, 0.0, 2.2, 0.05, v => setPartField(p.kind, "stats", "bump_strength", v));
    addSliderRow(sbox, "포인트 라이트", s.light_intensity, 0.0, 1.6, 0.05, v => setPartField(p.kind, "stats", "light_intensity", v));
  } else if (p.item_type === "door") {
    addSliderRow(sbox, "Lv.1 HP", s.lv1_hp, 30, 300, 10, v => setPartField(p.kind, "stats", "lv1_hp", v));
    addSliderRow(sbox, "Lv.2 HP", s.lv2_hp, 60, 500, 10, v => setPartField(p.kind, "stats", "lv2_hp", v));
    addSliderRow(sbox, "Lv.3 HP", s.lv3_hp, 100, 800, 10, v => setPartField(p.kind, "stats", "lv3_hp", v));
    addSliderRow(sbox, "자동 닫힘(s)", s.auto_close_s, 0.1, 2.0, 0.05, v => setPartField(p.kind, "stats", "auto_close_s", v));
    addSliderRow(sbox, "폭발 감쇠율", s.blast_mult, 0.1, 1.0, 0.02, v => setPartField(p.kind, "stats", "blast_mult", v));
    addSliderRow(sbox, "범프 강도", s.bump_strength, 0.0, 2.2, 0.05, v => setPartField(p.kind, "stats", "bump_strength", v));
    addSliderRow(sbox, "포인트 라이트", s.light_intensity, 0.0, 1.6, 0.05, v => setPartField(p.kind, "stats", "light_intensity", v));
  } else {
    addSliderRow(sbox, "기본 선체(Hull)", s.hull, 1, 250, 1, v => {
      setPartField(p.kind, "stats", "hull", v);
      setPartField(p.kind, "stats", "hp", Math.round(v * CATALOG_DATA.durability_multiplier * 10) / 10);
    });
    addSliderRow(sbox, "질량 (Mass)", s.mass, 0.1, 15.0, 0.05, v => setPartField(p.kind, "stats", "mass", v));
    addSliderRow(sbox, "전력 수지", s.power, -10, 40, 0.5, v => setPartField(p.kind, "stats", "power", v));
    if (s.gen_watts > 0 || p.category === "power") {
      addSliderRow(sbox, "발전 와트(W)", s.gen_watts, 0, 8000, 50, v => setPartField(p.kind, "stats", "gen_watts", v));
    }
    if (s.load_watts > 0 || p.category === "weapon" || p.category === "flight" || p.category === "defense") {
      addSliderRow(sbox, "소비 와트(W)", s.load_watts, 0, 2000, 20, v => setPartField(p.kind, "stats", "load_watts", v));
    }
    if (s.shield > 0 || p.category === "defense") {
      addSliderRow(sbox, "방어막 층", s.shield, 0, 5, 1, v => setPartField(p.kind, "stats", "shield", v));
      addSliderRow(sbox, "커버 질량", s.coverage_mass, 0, 100, 1, v => setPartField(p.kind, "stats", "coverage_mass", v));
    }
    if (p.actuator || s.force > 0) {
      addSliderRow(sbox, "추력 (N)", s.force, 0, 24000, 100, v => setPartField(p.kind, "stats", "force", v));
    }
    if (s.capacity > 0 || p.kind.includes("ammo") || p.kind.includes("bullet") || p.kind.includes("storage")) {
      addSliderRow(sbox, "탄약 용량", s.capacity, 0, 120, 1, v => {
        setPartField(p.kind, "stats", "capacity", v);
        setPartField(p.kind, "stats", "ammo", v);
      });
    }
    const ms = resolveModuleStyle(eff);
    if ((ms === "A" || ms === "C") && p.ac_rect) {
      addSliderRow(sbox, "범프 강도 (A/C)", s.bump_strength ?? 1.15, 0.0, 2.2, 0.05, v => setPartField(p.kind, "stats", "bump_strength", v));
      addSliderRow(sbox, "포인트 라이트", s.light_intensity ?? 0.85, 0.0, 1.6, 0.05, v => setPartField(p.kind, "stats", "light_intensity", v));
    }
  }

  // Weapon Sliders
  const wSec = document.getElementById("sec-weapon");
  const wBox = document.getElementById("weapon-controls");
  if (eff.weapon) {
    wSec.style.display = "flex";
    wBox.innerHTML = "";
    const w = eff.weapon;
    addSliderRow(wBox, "데미지(DMG)", w.damage, 1, 150, 1, v => setPartField(p.kind, "weapon", "damage", v));
    addSliderRow(wBox, "연사 쿨타임(s)", w.cooldown, 0.08, 4.0, 0.02, v => setPartField(p.kind, "weapon", "cooldown", v));
    addSliderRow(wBox, "투사체 속도", w.speed, 150, 1600, 10, v => setPartField(p.kind, "weapon", "speed", v));
    addSliderRow(wBox, "사거리 (m)", w.range, 60, 600, 10, v => setPartField(p.kind, "weapon", "range", v));
    addSliderRow(wBox, "사격각 (°)", w.firing_arc_deg, 15, 360, 5, v => setPartField(p.kind, "weapon", "firing_arc_deg", v));
    addSliderRow(wBox, "관통 (Pen)", w.penetration, 0, 25, 0.5, v => setPartField(p.kind, "weapon", "penetration", v));
    addSliderRow(wBox, "발열 (Heat)", w.heat, 0, 40, 0.5, v => setPartField(p.kind, "weapon", "heat", v));
    addSliderRow(wBox, "탄약 소모", w.ammo_cost, 0, 8, 1, v => setPartField(p.kind, "weapon", "ammo_cost", v));
    addSliderRow(wBox, "방어막 배율", w.shield_mult, 0.5, 5.0, 0.1, v => setPartField(p.kind, "weapon", "shield_mult", v));
    addSliderRow(wBox, "화재 점화", w.ignite, 0.0, 1.0, 0.05, v => setPartField(p.kind, "weapon", "ignite", v));
  } else {
    wSec.style.display = "none";
  }

  renderDerivedChips();
  renderPreview();
}

function resetSelectedPart() {
  delete state.overrides[state.selectedKind];
  saveState();
  renderSummary();
  renderGridCardMeta(state.selectedKind);
  renderInspector();
  showToast("선택 파트를 기본 수치로 복원했습니다.");
}

function resetAllOverrides() {
  state.overrides = {};
  state.globalArtStyle = "default";
  state.globalDamageState = "intact";
  state.activeBulkheadId = "B01";
  state.activeDoorId = "D01";
  saveState();
  syncGlobalStyleBar();
  renderSummary();
  renderGrid();
  renderInspector();
  showToast("전체 카탈로그 수치 및 시안을 기본값으로 초기화했습니다.");
}

function downloadBlob(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(showToast._tid);
  showToast._tid = setTimeout(() => t.classList.remove("show"), 2600);
}

function exportPartTuningCsv() {
  const headers = ["id","display_name","description","hull","shield","power","weapon_type","thrust","reverse_thrust","rcs_thrust","ammo_type","ammo","capacity","coverage_mass","weapon_display_name","weapon_display_desc","mass","material","grade","grade_color","design_theme","theme_code","themed_name"];
  const esc = v => { const s = String(v ?? ""); return (s.includes(",") || s.includes('"')) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines = [headers.join(",")];
  for (const p of CATALOG_DATA.parts) {
    if (p.item_type !== "module") continue;
    const eff = getEffectivePart(p);
    const s = eff.stats, m = eff.meta;
    const row = [
      p.kind, p.en_label, p.description, s.hull, s.shield, s.power,
      eff.weapon ? eff.weapon.weapon_key : "none",
      p.actuator === "forward" ? s.force : 0,
      p.actuator === "reverse" ? s.force : 0,
      p.actuator === "turn" ? s.force : 0,
      s.ammo_type || "", s.ammo || 0, s.capacity || 0, s.coverage_mass || 0,
      eff.weapon ? p.en_label : "", eff.weapon ? p.description : "",
      s.mass, m.material || "standard", m.grade || "common",
      (GRADES.find(g => g[0] === m.grade)?.[2] || "gray"),
      m.design_theme || "terran_human", m.theme_code || "TH", m.themed_name || p.en_label
    ];
    lines.push(row.map(esc).join(","));
  }
  downloadBlob("part_tuning_overrides.csv", lines.join("\n"), "text/csv;charset=utf-8");
  showToast("part_tuning_overrides.csv 내보내기 완료 (Godot user://part_tuning_overrides.csv 호환)");
}

function exportWeaponOverridesJson() {
  const out = {};
  for (const p of CATALOG_DATA.parts) {
    if (!p.weapon) continue;
    const eff = getEffectivePart(p);
    out[eff.weapon.weapon_key] = eff.weapon;
  }
  downloadBlob("cosmoteer_weapon_overrides.json", JSON.stringify(out, null, 2), "application/json");
  showToast("cosmoteer_weapon_overrides.json 내보내기 완료");
}

function exportCatalogEnabledJson() {
  const out = {};
  for (const p of CATALOG_DATA.parts) {
    if (p.item_type !== "module" || !p.in_build_catalog) continue;
    out[p.kind] = getEffectivePart(p).enabled;
  }
  downloadBlob("build_part_catalog_enabled.json", JSON.stringify(out, null, 2), "application/json");
  showToast("build_part_catalog_enabled.json 내보내기 완료");
}

function exportBulkheadArtJson() {
  const bPart = CATALOG_DATA.parts.find(p => p.kind === "bulkhead_" + state.activeBulkheadId);
  const dPart = CATALOG_DATA.parts.find(p => p.kind === "door_" + state.activeDoorId);
  const bStats = bPart ? getEffectivePart(bPart).stats : {};
  const dStats = dPart ? getEffectivePart(dPart).stats : {};
  const out = {
    schema_version: 3,
    bulkhead_id: state.activeBulkheadId,
    door_id: state.activeDoorId,
    shader_params: {
      bump_strength: Number(bStats.bump_strength ?? 1.1),
      crew_light_intensity: Number(bStats.light_intensity ?? 0.85),
    },
    bulkhead_stats: bStats,
    door_stats: dStats,
  };
  downloadBlob("bulkhead_art_selection.json", JSON.stringify(out, null, 2), "application/json");
  showToast(`bulkhead_art_selection.json 내보내기 완료 (${state.activeBulkheadId} / ${state.activeDoorId})`);
}

function exportPartArtStylesJson() {
  const perPart = {};
  for (const p of CATALOG_DATA.parts) {
    if (p.item_type !== "module" || !p.ac_rect) continue;
    const eff = getEffectivePart(p);
    perPart[p.kind] = {
      style: resolveModuleStyle(eff),
      ac_part_id: p.ac_part_id,
      damage_preview_state: resolveModuleDamageState(eff),
      has_destroyed_art: true,
      bump_strength: Number(eff.stats.bump_strength ?? 1.15),
    };
  }
  downloadBlob("part_art_style_selection.json", JSON.stringify({
    schema_version: 2,
    global_style: state.globalArtStyle,
    global_damage_state: state.globalDamageState,
    has_destroyed_assets: true,
    parts: perPart,
  }, null, 2), "application/json");
  showToast("part_art_style_selection.json 내보내기 완료 (A/C안 정상+파괴 시안 선택)");
}

function exportBulkhead12TierJson() {
  const tiers = [];
  for (const p of CATALOG_DATA.parts) {
    if (p.item_type !== "bulkhead_12tier") continue;
    const eff = getEffectivePart(p);
    tiers.push({
      id: p.art_id,
      tier: p.tier_num,
      label: p.label,
      adopted: state.activeBulkheadId === p.art_id,
      stats: eff.stats,
    });
  }
  downloadBlob("bulkhead_12tier_overrides.json", JSON.stringify({
    schema_version: 1,
    active_bulkhead_id: state.activeBulkheadId,
    tiers,
  }, null, 2), "application/json");
  showToast("bulkhead_12tier_overrides.json 내보내기 완료 (12티어 격벽 스펙)");
}

function exportAllJson() {
  downloadBlob("scrap_to_starship_offline_catalog_backup.json", JSON.stringify({
    schema_version: 3,
    globalArtStyle: state.globalArtStyle,
    globalDamageState: state.globalDamageState,
    activeBulkheadId: state.activeBulkheadId,
    activeDoorId: state.activeDoorId,
    overrides: state.overrides,
  }, null, 2), "application/json");
  showToast("통합 카탈로그 백업 JSON을 저장했습니다.");
}

function importAllJson(ev) {
  const file = ev.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      if (parsed.globalArtStyle) state.globalArtStyle = parsed.globalArtStyle;
      if (parsed.globalDamageState) state.globalDamageState = parsed.globalDamageState;
      if (parsed.activeBulkheadId) state.activeBulkheadId = parsed.activeBulkheadId;
      if (parsed.activeDoorId) state.activeDoorId = parsed.activeDoorId;
      if (parsed.overrides) state.overrides = parsed.overrides;
      saveState();
      syncGlobalStyleBar();
      renderSummary();
      renderGrid();
      renderInspector();
      showToast("백업 JSON을 성공적으로 불러왔습니다.");
    } catch (e) {
      showToast("JSON 파싱 오류: 올바른 카탈로그 파일이 아닙니다.");
    }
  };
  reader.readAsText(file);
  ev.target.value = "";
}

async function init() {
  loadSavedState();
  applyGridZoomCss();
  syncGlobalStyleBar();
  // Preload inline WebP atlases (Cosmoteer + Style A/C color & normal) + all bulkhead/door sprites & autotiles
  const promises = [loadImage(CATALOG_DATA.atlas_data_uri).then(im => { atlasImg = im; })];
  const acMap = CATALOG_DATA.ac_atlases || {};
  for (const k of Object.keys(acMap)) {
    promises.push(loadImage(acMap[k]).then(im => { acImgs[k] = im; }));
  }
  for (const p of CATALOG_DATA.parts) {
    if (p.sprites) {
      for (const uri of Object.values(p.sprites)) promises.push(loadImage(uri));
    }
    if (p.autotiles) {
      for (const uri of Object.values(p.autotiles)) promises.push(loadImage(uri));
    }
  }
  await Promise.all(promises);

  document.getElementById("search-input").addEventListener("input", (e) => {
    state.search = e.target.value;
    renderGrid();
  });

  // Interactive point-light move on bulkhead/door/12-tier/A-C module bump canvas!
  const pCanvas = document.getElementById("preview-canvas");
  const updateLightFromEvent = (ev) => {
    const p = CATALOG_DATA.parts.find(x => x.kind === state.selectedKind);
    if (!p) return;
    const eff = getEffectivePart(p);
    const canLight = (p.item_type === "bulkhead" || p.item_type === "bulkhead_12tier" || p.item_type === "door" || (p.item_type === "module" && resolveModuleStyle(eff) !== "default"));
    if (!canLight) return;
    const rect = pCanvas.getBoundingClientRect();
    state.previewLightX = Math.max(0.05, Math.min(0.95, (ev.clientX - rect.left) / rect.width));
    state.previewLightY = Math.max(0.05, Math.min(0.95, (ev.clientY - rect.top) / rect.height));
    renderPreview();
  };
  pCanvas.addEventListener("pointerdown", updateLightFromEvent);
  pCanvas.addEventListener("pointermove", (ev) => { if (ev.buttons === 1) updateLightFromEvent(ev); });

  renderSummary();
  renderGrid();
  renderInspector();
  syncGodotToolbarUi();
  window.addEventListener("message", (ev) => {
    if (!ev || !ev.data) return;
    if (ev.data.type === "sts_godot_ready") {
      state.godotReady = true;
      syncGodotToolbarUi();
      pushStateToGodot({ reset_camera: true, zoom: state.godotZoom });
    } else if (ev.data.type === "sts_godot_zoom" && typeof ev.data.zoom === "number") {
      state.godotZoom = ev.data.zoom;
      syncGodotToolbarUi();
    }
  });
  bootGodotPreviewIfNeeded();
  window.addEventListener("resize", redrawAllCanvases);
}

init();
</script>
</body>
</html>
"""


def main() -> None:
    payload = build_data_payload()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    # Escape </script> defensively in JSON
    json_str = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    html = HTML_TEMPLATE.replace("__CATALOG_JSON__", json_str)
    OUT_HTML.write_text(html, encoding="utf-8")
    size_kb = OUT_HTML.stat().st_size / 1024.0
    n_mod = sum(1 for p in payload["parts"] if p["item_type"] == "module")
    n_bh = sum(1 for p in payload["parts"] if p["item_type"] == "bulkhead")
    n_bh12 = sum(1 for p in payload["parts"] if p["item_type"] == "bulkhead_12tier")
    n_dr = sum(1 for p in payload["parts"] if p["item_type"] == "door")
    print(f"OFFLINE_CATALOG_OK path={OUT_HTML} total={len(payload['parts'])} modules={n_mod} ac_mapped={payload.get('ac_mapped_count',0)} bulkheads_rai={n_bh} bulkheads_12tier={n_bh12} doors={n_dr} size={size_kb:.1f}KB")


if __name__ == "__main__":
    main()
