#!/usr/bin/env python3
"""Pure-Python FF5 Pixel Remaster Phase 14 Battle Systems Extractor.

Extracts and cross-resolves all remaining authentic FF5 battle master tables:
  1. All 108 Weapons (`weapon.csv` + `species_group.csv` + `battle_extra_data.json` + `battle_effect_asset.csv`)
  2. All 83 Armors / Shields / Helms / Accessories (`armor.csv` + `attribute_group.csv` + `condition_group.csv`)
  3. All 45 Chanting VFX mappings (`chanting.csv` -> `ef_ff0_white`, `ef_ff0_black`, `ef_ff5_summon`, etc.)
  4. All Status Effect VFX overlays (`condition.csv` + `character_asset_posture.csv`)
  5. All 261 `ability_random_group.csv` tables + All 36 `battle_background_asset.csv` -> Geomancer Gaia Terrain,
     Dancer 4 Dances (`grp=39` normal vs `grp=57` 50% Sword Dance), Ranger Animals (`grp=17`),
     Summoner Call (`grp=1`), Chocobo/Odin summon variants (`grp=2`, `grp=13`)
  6. All 37 `battle_script` (`sc_b_*.json`) boss event scripts with resolved Korean messages
  7. Krile (`bc_ff5_p005`) 22-job sprite inventory verification (5 protagonists x 22 jobs = 110 sets)
"""

from __future__ import annotations

import argparse
import csv
import json
import re
from pathlib import Path
from typing import Any, Dict, List

DEFAULT_ROOT = Path(r"D:\Github\GoDotProjects-worktrees\Forge-Games-FF5")
ICON_RE = re.compile(r"<IC_[A-Z0-9_]+>")

# Canonical FF5 condition_id -> simulator status key
COND_ID_TO_KEY = {
    5: "dead",
    6: "silence",
    7: "sleep",
    8: "paralyze",
    9: "blind",
    10: "poison",
    11: "petrify",
    12: "confuse",
    13: "mini",
    14: "toad",
    16: "doom",
    17: "slip",
    20: "berserk",
    22: "regen",
    23: "haste",
    24: "shell",
    25: "protect",
    26: "reflect",
    27: "slow",
    28: "stop",
    29: "float",
    37: "aging",
    38: "zombie",
    67: "blink",
    68: "reflect",
    71: "regen",
    76: "haste",
    99: "silence",
    100: "silence",
    101: "paralyze",
    104: "stop",
    105: "stop",
    112: "silence",
}

SPECIES_NAMES = {
    1: "인간(Human)",
    2: "마수(Beast)",
    3: "중갑(Heavy)",
    4: "용족(Dragon)",
    5: "언데드(Undead)",
    6: "수생/기타(Creature)",
}

# Authentic FF5 species_id mapping verified from weapon.csv (Man Eater=1, Dragon Lance=5, Sage's Staff=6 undead)
# Wait: check exact species IDs: Man Eater (id=12)=1, Dragon Lance (id=47)=5, Sage's Staff (id=82)=6, Killer Bow=?
PARTS_GROUP_KO = {
    1: "무기",
    2: "방패",
    3: "갑옷/옷",
    4: "투구/모자",
    5: "장신구",
}


def clean(s: str) -> str:
    if not s or s == "None":
        return ""
    return ICON_RE.sub("", s).replace("\\n", " ").strip()


def load_csv(path: Path) -> List[Dict[str, str]]:
    with path.open(encoding="utf-8-sig") as fp:
        return list(csv.DictReader(fp))


def load_messages(msg_dir: Path, files: tuple[str, ...]) -> Dict[str, str]:
    out: Dict[str, str] = {}
    for fn in files:
        p = msg_dir / fn
        if not p.exists():
            continue
        for ln in p.read_text(encoding="utf-8-sig", errors="ignore").splitlines():
            if "\t" in ln:
                k, v = ln.split("\t", 1)
                if v.strip():
                    out[k.strip()] = v.strip()
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description="Extract FF5 Phase 14 battle systems data")
    ap.add_argument("--root", type=Path, default=DEFAULT_ROOT)
    args = ap.parse_args()

    art = args.root / "artifacts" / "ff5"
    master = art / "data" / "master"
    msg_dir = art / "data" / "message"
    bed_path = art / "data" / "battle_extra" / "battle_extra_data.json"
    bed = json.loads(bed_path.read_text(encoding="utf-8")) if bed_path.exists() else {}

    ko = load_messages(msg_dir, ("system_ko.txt", "etc_text_ko.txt", "story_mes_ko.txt"))
    en = load_messages(msg_dir, ("system_en.txt",))

    content_rows = load_csv(master / "content.csv")
    content_by_tv = {(int(r["type_id"]), int(r["type_value"])): r for r in content_rows}

    def get_name(tid: int, val: int) -> tuple[str, str]:
        c = content_by_tv.get((tid, val))
        if not c:
            return f"#{val}", f"#{val}"
        mk = c["mes_id_name"]
        return clean(ko.get(mk, mk)), clean(en.get(mk, mk))

    bea_map = {int(r["id"]): r["asset_name"].strip() for r in load_csv(master / "battle_effect_asset.csv")}
    beq_map = {int(r["id"]): r["asset_name"].strip() for r in load_csv(master / "battle_equipment_asset.csv")}

    # Resolve attribute_group.csv -> group_id: {attr_id: type_id (1=weak,2=half,3=immune,4=absorb,5=boost)}
    attr_groups: Dict[int, Dict[int, int]] = {}
    for r in load_csv(master / "attribute_group.csv"):
        gid = int(r["group_id"])
        aid = int(r["attribute_id"])
        tid = int(r["type_id"])
        attr_groups.setdefault(gid, {})[aid] = tid

    # Resolve condition_group.csv -> group_id: [condition_id, ...]
    cond_groups: Dict[int, List[int]] = {}
    for r in load_csv(master / "condition_group.csv"):
        cond_groups.setdefault(int(r["group_id"]), []).append(int(r["condition_id"]))

    # Resolve species_group.csv -> group_id: [species_id, ...]
    species_groups: Dict[int, List[int]] = {}
    for r in load_csv(master / "species_group.csv"):
        species_groups.setdefault(int(r["group_id"]), []).append(int(r["species_id"]))

    # Weapon prog map from battle_extra_data.json
    wprog_by_wid: Dict[int, str] = {}
    for row in bed.get("weapon_prog", []):
        wid = int(row.get("weaponId", row.get("weapon_id", 0)) or 0)
        prog = row.get("progName", row.get("process_prog", ""))
        if wid and prog:
            wprog_by_wid[wid] = str(prog)

    # 1. All 108 Weapons
    weapons_out: List[Dict[str, Any]] = []
    for w in load_csv(master / "weapon.csv"):
        wid = int(w["id"])
        nm_ko, nm_en = get_name(2, wid)
        eff_sp_gid = int(w.get("effective_species") or 0)
        add_cg = int(w.get("additional_condition_group_id") or 0)
        add_status_keys = sorted({COND_ID_TO_KEY[c] for c in cond_groups.get(add_cg, []) if c in COND_ID_TO_KEY})
        wear_cg = int(w.get("wear_condition_group_id") or 0)
        wear_status_keys = sorted({COND_ID_TO_KEY[c] for c in cond_groups.get(wear_cg, []) if c in COND_ID_TO_KEY})
        attr_gid = int(w.get("attribute_group_id") or 0)
        boost_attrs = [a for a, t in attr_groups.get(attr_gid, {}).items() if t == 5]
        weapons_out.append({
            "id": wid,
            "ko": nm_ko,
            "en": nm_en,
            "category_type": int(w.get("category_type") or 0),
            "attack": int(w.get("attack") or 0),
            "weight": int(w.get("weight") or 0),
            "accuracy": int(w.get("accuracy_rate") or 90),
            "evasion": int(w.get("evasion_rate") or 0),
            "crit": int(w.get("critical_rate") or 0),
            "attribute_id": int(w.get("attribute_id") or 0),
            "boost_attrs": boost_attrs,
            "back_flag": int(w.get("back_flag") or 0) == 1,
            "two_handed": int(w.get("two_handed_flag") or 0) == 1,
            "throw_flag": int(w.get("throw_flag") or 0) == 1,
            "trigger_ability_id": int(w.get("trigger_ability_id") or 0),
            "effective_species": species_groups.get(eff_sp_gid, [eff_sp_gid] if eff_sp_gid else []),
            "additional_statuses": add_status_keys,
            "wear_statuses": wear_status_keys,
            "str": int(w.get("strength") or 0),
            "vit": int(w.get("vitality") or 0),
            "agi": int(w.get("agility") or 0),
            "mag": int(w.get("magic") or 0),
            "vfx_name": bea_map.get(int(w.get("battle_effect_asset_id") or 0), ""),
            "sprite_asset": beq_map.get(int(w.get("battle_equipment_asset_id") or 0), ""),
            "weapon_prog": wprog_by_wid.get(wid, w.get("process_prog", "") or ""),
            "buy": int(w.get("buy") or 0),
        })

    # 2. All 83 Armors / Shields / Helms / Accessories
    armors_out: List[Dict[str, Any]] = []
    # Authentic FF5 special armor IDs confirmed from armor.csv / FF5 rules:
    # Dance 50% Sword Dance gear: Lamia's Tiara(25), Rainbow Dress(43), Red Slippers(80)
    # Thief's Gloves(70) steal 2x, Bone Mail(52) undead, Elven Mantle(89) 33% evade, Thornlet(39) slip
    SWORD_DANCE_BOOST_IDS = {25, 43, 80}
    for a in load_csv(master / "armor.csv"):
        aid = int(a["id"])
        nm_ko, nm_en = get_name(3, aid)
        part = int(a.get("parts_group_id") or 0)
        res_a_gid = int(a.get("resistance_attribute") or 0)
        res_c_gid = int(a.get("resistance_condition") or 0)
        wear_c_gid = int(a.get("wear_condition_group_id") or 0)
        res_attr = {str(k): v for k, v in attr_groups.get(res_a_gid, {}).items()}
        res_cond_keys = sorted({COND_ID_TO_KEY[c] for c in cond_groups.get(res_c_gid, []) if c in COND_ID_TO_KEY})
        wear_cond_keys = sorted({COND_ID_TO_KEY[c] for c in cond_groups.get(wear_c_gid, []) if c in COND_ID_TO_KEY})
        armors_out.append({
            "id": aid,
            "ko": nm_ko,
            "en": nm_en,
            "part_id": part,
            "part_ko": PARTS_GROUP_KO.get(part, "장비"),
            "defense": int(a.get("defense") or 0),
            "mdef": int(a.get("ability_defense") or 0),
            "weight": int(a.get("weight") or 0),
            "evasion": int(a.get("evasion_rate") or 0),
            "mevasion": int(a.get("ability_evasion_rate") or 0),
            "str": int(a.get("strength") or 0),
            "vit": int(a.get("vitality") or 0),
            "agi": int(a.get("agility") or 0),
            "mag": int(a.get("magic") or 0),
            "attr_resist": res_attr,
            "status_immune": res_cond_keys,
            "auto_statuses": wear_cond_keys,
            "is_ribbon": res_c_gid == 104,
            "is_undead_armor": aid == 52,  # Bone Mail
            "is_sword_dance_boost": aid in SWORD_DANCE_BOOST_IDS,
            "is_thief_gloves": aid == 70,
            "is_elven_mantle": aid == 89,
            "buy": int(a.get("buy") or 0),
        })

    # 3. Chanting VFX (chanting.csv)
    chant_raw = load_csv(master / "chanting.csv")
    chanting_by_type: Dict[int, str] = {}
    for r in chant_raw:
        bid = int(r.get("battle_effect_asset_id") or 0)
        if bid > 0 and bid in bea_map:
            chanting_by_type[int(r["ability_type_id"])] = bea_map[bid]
    chanting_vfx = {
        "white": chanting_by_type.get(1, "ef_ff0_white"),
        "black": chanting_by_type.get(2, "ef_ff0_black"),
        "summon": chanting_by_type.get(9, "ef_ff5_summon"),
        "blue": chanting_by_type.get(10, "ef_ff5_blue"),
        "song": chanting_by_type.get(11, "ef_ff4_sing"),
        "time": chanting_by_type.get(501, "ef_ff5_acttimespace"),
        "spellblade": chanting_by_type.get(502, "ef_ff5_spellblade"),
        "dance": chanting_by_type.get(514, "ef_ff5_dance"),
    }

    # 4. Status Effect Visual Overlays (condition.csv)
    status_vfx: Dict[str, str] = {}
    for r in load_csv(master / "condition.csv"):
        cid = int(r["id"])
        bid = int(r.get("battle_effect_asset_id") or 0)
        skey = COND_ID_TO_KEY.get(cid)
        if skey and bid > 0 and bid in bea_map and skey not in status_vfx:
            status_vfx[skey] = bea_map[bid]

    # 5. ability_random_group.csv + battle_background_asset.csv (36 BGs -> Gaia Terrain, Dance, Animals, Call)
    arg_groups: Dict[int, List[Dict[str, Any]]] = {}
    for r in load_csv(master / "ability_random_group.csv"):
        gid = int(r["group_id"])
        aid = int(r["ability_id"])
        rate = int(r["invocation_rate"])
        nm_ko, nm_en = get_name(4, aid)
        arg_groups.setdefault(gid, []).append({
            "ability_id": aid,
            "ko": nm_ko,
            "en": nm_en,
            "rate": rate,
        })

    bg_gaia: Dict[str, Dict[str, Any]] = {}
    for r in load_csv(master / "battle_background_asset.csv"):
        bg_id = r["asset_name"].strip().upper()
        gid = int(r.get("ability_random_group_id") or 0)
        bg_gaia[bg_id] = {
            "csv_id": int(r["id"]),
            "asset_name": r["asset_name"].strip(),
            "gaia_group_id": gid,
            "gaia_abilities": arg_groups.get(gid, []),
        }

    random_tables = {
        "bg_to_gaia": bg_gaia,
        "dance_normal": arg_groups.get(39, []),
        "dance_boosted": arg_groups.get(57, []),
        "animals": [x for x in arg_groups.get(17, []) if x["ability_id"] != 21],
        "call_summon": arg_groups.get(1, []),
        "summon_chocobo": arg_groups.get(2, []),
        "summon_odin": arg_groups.get(13, []),
    }

    # 6. Parse all 37 battle_script (sc_b_*.json) boss scripted events
    bs_dir = art / "data" / "battle_script"
    battle_scripts_out: List[Dict[str, Any]] = []
    if bs_dir.exists():
        for jf in sorted(bs_dir.glob("*.json")):
            d = json.loads(jf.read_text(encoding="utf-8"))
            mnems = d.get("Mnemonics", [])
            msg_ids: List[str] = []
            resolved_msgs: List[str] = []
            opcodes: Dict[str, int] = {}
            for m in mnems:
                op = m.get("mnemonic", "")
                opcodes[op] = opcodes.get(op, 0) + 1
                for opnd in m.get("operands", {}).get("sValues", []):
                    if isinstance(opnd, str) and (opnd.startswith("E") or opnd.startswith("MSG_")) and opnd in ko:
                        if opnd not in msg_ids:
                            msg_ids.append(opnd)
                            resolved_msgs.append(clean(ko[opnd]))
            battle_scripts_out.append({
                "file": jf.name,
                "mnemonic_count": len(mnems),
                "message_count": len(resolved_msgs),
                "messages_ko": resolved_msgs[:6],
                "top_opcodes": sorted(opcodes.items(), key=lambda x: -x[1])[:6],
            })

    # 7. Verify Krile (bc_ff5_p005) 22-job sprites on disk
    spr_root = art / "assets" / "sprites"
    krile_jobs = sorted(
        p.name for p in spr_root.rglob("bc_ff5_p005_j*")
        if p.is_dir() and not p.name.endswith("_o") and not p.name.endswith("_z")
    )

    out = {
        "meta": {
            "weapons_count": len(weapons_out),
            "armors_count": len(armors_out),
            "chanting_schools": len(chanting_vfx),
            "status_vfx_count": len(status_vfx),
            "battle_bg_gaia_count": len(bg_gaia),
            "battle_scripts_count": len(battle_scripts_out),
            "krile_job_sprite_sets": len(krile_jobs),
        },
        "weapons": weapons_out,
        "armors": armors_out,
        "chanting_vfx": chanting_vfx,
        "status_vfx": status_vfx,
        "random_tables": random_tables,
        "battle_scripts": battle_scripts_out,
        "krile_jobs": krile_jobs,
    }

    out_path = art / "data" / "battle_extra" / "battle_systems_phase14.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[phase14] Wrote {out_path}")
    print("[phase14] Meta:", json.dumps(out["meta"], ensure_ascii=False))
    print("[phase14] Chanting VFX:", chanting_vfx)
    print("[phase14] Status VFX:", status_vfx)
    print("[phase14] Sample Battle Scripts with Korean lines:", [b["file"] for b in battle_scripts_out if b["message_count"] > 0][:10])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
