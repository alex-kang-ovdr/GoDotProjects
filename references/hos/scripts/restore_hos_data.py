#!/usr/bin/env python3
"""
Full Heroes of the Storm (2.57.1.98785) 91-Hero Data & Asset-Graph Restoration Script.

Parses extracted XML catalogs (artifacts/hos-extracted/data/) and Korean localization
(artifacts/hos-extracted/l10n/ **/gamestrings.txt) to restore a unified, structured
91-hero catalog (artifacts/hos-extracted/hos_restored_catalog_91.json):
  - Localized Korean hero name & title (koKR gamestrings.txt)
  - Full unit combat stats (HP, Regen, Energy, Shields, Speed, Radius, Sight)
  - Restored weapon & AA DPS (DisplayEffect + recursive CEffect* chain resolution)
  - Hero abilities (Basic / Heroic / Trait) with cooldown, energy cost, range, damage, icon
  - Complete 7-tier Talent Tree (Tier 1..7 -> Level 1/4/7/10/13/16/20) with koKR names & icons
  - 3D Asset graph (.m3 model path + .m3a RequiredAnims path + .dds portrait/ability icons)

Usage:
  py references/hos/scripts/restore_hos_data.py
"""

import json
import re
import statistics
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
EXTRACTED_ROOT = REPO_ROOT / "artifacts" / "hos-extracted"
DATA_ROOT = EXTRACTED_ROOT / "data" / "mods"
L10N_ROOT = EXTRACTED_ROOT / "l10n"
OUT_JSON = EXTRACTED_ROOT / "hos_restored_catalog_91.json"

TIER_TO_LEVEL = {1: 1, 2: 4, 3: 7, 4: 10, 5: 13, 6: 16, 7: 20}


def parse_xml(p: Path) -> ET.Element | None:
    try:
        return ET.fromstring(p.read_bytes())
    except Exception:
        return None


def resolve_float(val: str | None, consts: dict[str, str]) -> float | None:
    if val is None:
        return None
    v = val.strip()
    if v.startswith("$") and v in consts:
        v = consts[v].strip()
    try:
        return float(v)
    except ValueError:
        return None


def load_kokr_strings() -> dict[str, str]:
    strings: dict[str, str] = {}
    if not L10N_ROOT.exists():
        return strings
    # Core/heroesdata first, then heromods overrides
    files = sorted(L10N_ROOT.rglob("gamestrings.txt"))
    files.sort(key=lambda p: (0 if "heroesdata" in str(p).lower() else 1, str(p).lower()))
    for fp in files:
        try:
            for line in fp.read_text(encoding="utf-8-sig", errors="replace").splitlines():
                if "=" in line:
                    k, v = line.split("=", 1)
                    k = k.strip()
                    if k and (k.startswith(("Hero/", "Button/Name/", "Abil/Name/", "Unit/Name/"))):
                        strings[k] = v.strip()
        except Exception:
            continue
    return strings


def main() -> None:
    base_gd = DATA_ROOT / "heroesdata.stormmod" / "base.stormdata" / "gamedata"
    core_gd = DATA_ROOT / "core.stormmod" / "base.stormdata" / "gamedata"

    cfg = parse_xml(base_gd / "configdata.xml")
    if cfg is None:
        raise FileNotFoundError(f"Missing configdata.xml under {base_gd}")
    hero_ids = [el.attrib["value"] for el in cfg.findall(".//HeroArray") if "value" in el.attrib]

    # Collect XML files (core -> heroesdata -> heroes/* -> heromods/*, including base skindata for CModel paths)
    xml_files: list[Path] = []
    xml_files.extend(sorted(core_gd.glob("*.xml")))
    xml_files.extend(sorted(base_gd.glob("*.xml")))
    for p in sorted((base_gd / "heroes").rglob("*.xml")):
        low = str(p).lower().replace("\\", "/")
        if "sounddata" in low or "vodata" in low:
            continue
        if "skindata" in low and "basedata.xml" not in low:
            continue
        xml_files.append(p)
    for p in sorted((DATA_ROOT / "heromods").rglob("*.xml")):
        low = str(p).lower().replace("\\", "/")
        if "/gamedata/" not in low or "sounddata" in low or "vodata" in low:
            continue
        if "skindata" in low and "basedata.xml" not in low:
            continue
        xml_files.append(p)

    consts: dict[str, str] = {}
    heroes: dict[str, dict] = {}
    units: dict[str, dict] = {}
    weapons: dict[str, dict] = {}
    damages: dict[str, dict] = {}
    effect_links: dict[str, list[str]] = defaultdict(list)
    abils: dict[str, dict] = {}
    talents: dict[str, dict] = {}
    buttons: dict[str, dict] = {}
    models: dict[str, dict] = {}

    for xp in xml_files:
        root = parse_xml(xp)
        if root is None:
            continue
        for el in root:
            tag = el.tag
            eid = el.attrib.get("id")
            if not eid:
                continue
            if tag == "const" and "value" in el.attrib:
                consts[eid] = el.attrib["value"]

            elif tag == "CHero":
                rec = heroes.setdefault(eid, {"id": eid, "abils": [], "talents": []})
                if el.attrib.get("parent"):
                    rec["parent"] = el.attrib["parent"]
                for sub in el:
                    if sub.tag in ("Role", "ExpandedRole", "Universe", "Difficulty", "Unit", "AttributeId", "Portrait", "SelectScreenButtonImage", "LeaderboardImage"):
                        if "value" in sub.attrib:
                            rec[sub.tag] = sub.attrib["value"]
                    elif sub.tag == "HeroAbilArray":
                        ab = sub.attrib.get("Abil", "")
                        btn = sub.attrib.get("Button", "")
                        flags = {f.attrib.get("index", ""): f.attrib.get("value", "0") for f in sub.findall("Flags")}
                        rec["abils"].append({"abil": ab, "button": btn, "flags": flags})
                    elif sub.tag == "TalentTreeArray":
                        tid = sub.attrib.get("Talent")
                        if tid:
                            rec["talents"].append(
                                {
                                    "talent": tid,
                                    "tier": int(sub.attrib.get("Tier", 0) or 0),
                                    "column": int(sub.attrib.get("Column", 0) or 0),
                                }
                            )

            elif tag == "CUnit":
                rec = units.setdefault(eid, {"id": eid})
                if el.attrib.get("parent"):
                    rec["parent"] = el.attrib["parent"]
                for sub in el:
                    if sub.tag in ("LifeMax", "LifeStart", "LifeRegenRate", "EnergyMax", "EnergyRegenRate", "ShieldsMax", "Speed", "Radius", "Sight"):
                        if "value" in sub.attrib:
                            rec[sub.tag] = sub.attrib["value"]
                    elif sub.tag == "WeaponArray":
                        lnk = sub.attrib.get("Link")
                        if lnk and "Weapon" not in rec:
                            rec["Weapon"] = lnk

            elif tag == "CWeaponLegacy":
                rec = weapons.setdefault(eid, {"id": eid})
                if el.attrib.get("parent"):
                    rec["parent"] = el.attrib["parent"]
                for sub in el:
                    if sub.tag in ("Period", "Range", "Effect", "DisplayEffect", "DamagePoint"):
                        if "value" in sub.attrib:
                            rec[sub.tag] = sub.attrib["value"]

            elif tag == "CEffectDamage":
                rec = damages.setdefault(eid, {"id": eid})
                if el.attrib.get("parent"):
                    rec["parent"] = el.attrib["parent"]
                amt = el.find("Amount")
                if amt is not None and "value" in amt.attrib:
                    rec["Amount"] = amt.attrib["value"]

            elif tag.startswith("CEffect"):
                # Capture outgoing effect references for recursive damage resolution
                for sub in el:
                    if sub.tag in ("EffectArray", "ImpactEffect", "LaunchEffect", "InitialEffect", "FinalEffect", "ExpireEffect", "PeriodicEffectArray", "CaseDefault", "Effect"):
                        v = sub.attrib.get("value")
                        if v:
                            effect_links[eid].append(v)
                    elif sub.tag in ("CaseArray", "AreaArray"):
                        v = sub.attrib.get("Effect")
                        if v:
                            effect_links[eid].append(v)
                    elif sub.tag == "Behavior":
                        v = sub.attrib.get("value")
                        if v:
                            effect_links[eid].append(f"__beh__{v}")

            elif tag == "CBehaviorBuff":
                for sub in el:
                    if sub.tag in ("PeriodicEffect", "InitialEffect", "FinalEffect", "ExpireEffect"):
                        v = sub.attrib.get("value")
                        if v:
                            effect_links[f"__beh__{eid}"].append(v)

            elif tag.startswith("CAbil"):
                rec = abils.setdefault(eid, {"id": eid, "kind": tag})
                if el.attrib.get("parent"):
                    rec["parent"] = el.attrib["parent"]
                for sub in el:
                    if sub.tag in ("Range", "CastIntroTime", "Effect"):
                        if "value" in sub.attrib:
                            rec[sub.tag] = sub.attrib["value"]
                    elif sub.tag == "Cost":
                        for cv in sub.findall("Vital"):
                            if cv.attrib.get("index") == "Energy" and "value" in cv.attrib:
                                rec["EnergyCost"] = cv.attrib["value"]
                        cd = sub.find("Cooldown")
                        if cd is not None and "TimeUse" in cd.attrib:
                            rec["Cooldown"] = cd.attrib["TimeUse"]

            elif tag == "CTalent":
                rec = talents.setdefault(eid, {"id": eid})
                if el.attrib.get("parent"):
                    rec["parent"] = el.attrib["parent"]
                for sub in el:
                    if sub.tag == "Face" and "value" in sub.attrib:
                        rec["Face"] = sub.attrib["value"]

            elif tag == "CButton":
                rec = buttons.setdefault(eid, {"id": eid})
                for sub in el:
                    if sub.tag in ("Icon", "Name"):
                        if "value" in sub.attrib:
                            rec[sub.tag] = sub.attrib["value"]

            elif tag == "CModel":
                rec = models.setdefault(eid, {"id": eid, "required_anims": []})
                if el.attrib.get("parent"):
                    rec["parent"] = el.attrib["parent"]
                for sub in el:
                    if sub.tag == "Model" and "value" in sub.attrib:
                        rec["Model"] = sub.attrib["value"]
                    elif sub.tag == "RequiredAnims" and "value" in sub.attrib:
                        v = sub.attrib["value"]
                        if v not in rec["required_anims"]:
                            rec["required_anims"].append(v)

    def get_inherited(table: dict[str, dict], eid: str | None, field: str, depth: int = 0) -> str | None:
        if not eid or depth > 8 or eid not in table:
            return None
        rec = table[eid]
        if field in rec:
            return rec[field]
        return get_inherited(table, rec.get("parent"), field, depth + 1)

    def resolve_damage(eff_id: str | None, depth: int = 0, visited: set[str] | None = None) -> float | None:
        if not eff_id or depth > 6:
            return None
        if visited is None:
            visited = set()
        if eff_id in visited:
            return None
        visited.add(eff_id)
        if eff_id in damages:
            val = resolve_float(get_inherited(damages, eff_id, "Amount"), consts)
            if val is not None and val > 0:
                return val
        for nxt in effect_links.get(eff_id, ()):
            res = resolve_damage(nxt, depth + 1, visited)
            if res is not None:
                return res
        return None

    kokr = load_kokr_strings()

    restored_heroes: list[dict] = []
    cov = Counter()

    for hid in hero_ids:
        h = heroes.get(hid, {})
        role = h.get("ExpandedRole") or h.get("Role") or "Unknown"
        univ = h.get("Universe", "Unknown")
        diff = h.get("Difficulty", "Medium")
        attr_id = h.get("AttributeId", "")

        uid = h.get("Unit") or f"Hero{hid}"
        if uid not in units:
            for cand in (f"Hero{hid}", hid, f"Hero{hid}Base"):
                if cand in units:
                    uid = cand
                    break

        name_ko = kokr.get(f"Hero/Name/{hid}") or kokr.get(f"Unit/Name/{uid}") or hid
        title_ko = kokr.get(f"Hero/Title/{hid}", "")

        hp = resolve_float(get_inherited(units, uid, "LifeMax"), consts)
        hp_regen = resolve_float(get_inherited(units, uid, "LifeRegenRate"), consts)
        ene = resolve_float(get_inherited(units, uid, "EnergyMax"), consts)
        ene_regen = resolve_float(get_inherited(units, uid, "EnergyRegenRate"), consts)
        shd = resolve_float(get_inherited(units, uid, "ShieldsMax"), consts)
        spd = resolve_float(get_inherited(units, uid, "Speed"), consts)
        rad = resolve_float(get_inherited(units, uid, "Radius"), consts)
        sight = resolve_float(get_inherited(units, uid, "Sight"), consts)

        wid = get_inherited(units, uid, "Weapon")
        w_per = resolve_float(get_inherited(weapons, wid, "Period"), consts) if wid else None
        w_rng = resolve_float(get_inherited(weapons, wid, "Range"), consts) if wid else None
        w_disp = get_inherited(weapons, wid, "DisplayEffect") if wid else None
        w_eff = get_inherited(weapons, wid, "Effect") if wid else None
        w_dmg = resolve_damage(w_disp) or resolve_damage(w_eff)
        if w_dmg is None and wid:
            # Fallback common weapon damage naming patterns
            for cand in (f"{hid}WeaponDamage", f"{wid}Damage", f"{hid}BasicAttackDamage"):
                w_dmg = resolve_damage(cand)
                if w_dmg is not None:
                    break
        aa_dps = round(w_dmg / w_per, 2) if (w_dmg and w_per and w_per > 0) else None

        # Abilities (deduplicated, preserving Q/W/E/R/D display order)
        restored_abils: list[dict] = []
        seen_ab: set[tuple[str, str]] = set()
        for ab_item in h.get("abils", []):
            ab_id = ab_item["abil"]
            btn_id = ab_item["button"]
            fl = ab_item["flags"]
            if fl.get("ShowInHeroSelect") != "1" and fl.get("Heroic") != "1" and fl.get("Trait") != "1":
                continue
            if (ab_id, btn_id) in seen_ab:
                continue
            seen_ab.add((ab_id, btn_id))
            slot_kind = "Heroic" if fl.get("Heroic") == "1" else ("Trait" if fl.get("Trait") == "1" else "Basic")
            cd = resolve_float(get_inherited(abils, ab_id, "Cooldown"), consts)
            ecost = resolve_float(get_inherited(abils, ab_id, "EnergyCost"), consts)
            arng = resolve_float(get_inherited(abils, ab_id, "Range"), consts)
            aeff = get_inherited(abils, ab_id, "Effect")
            admg = resolve_damage(aeff)
            btn_rec = buttons.get(btn_id, {})
            ab_name_ko = kokr.get(f"Button/Name/{btn_id}") or kokr.get(f"Abil/Name/{ab_id}") or btn_id or ab_id
            restored_abils.append(
                {
                    "abil": ab_id,
                    "button": btn_id,
                    "name_ko": ab_name_ko,
                    "slot_kind": slot_kind,
                    "cooldown": cd,
                    "energy_cost": ecost,
                    "range": arng,
                    "damage": admg,
                    "icon_dds": btn_rec.get("Icon", "").replace("\\", "/"),
                }
            )

        # 7-tier Talent Tree
        restored_talents: list[dict] = []
        seen_t: set[str] = set()
        for t_item in sorted(h.get("talents", []), key=lambda x: (x["tier"], x["column"])):
            tid = t_item["talent"]
            if tid in seen_t:
                continue
            seen_t.add(tid)
            face = get_inherited(talents, tid, "Face") or tid
            btn_rec = buttons.get(face, {})
            t_name_ko = kokr.get(f"Button/Name/{face}") or kokr.get(f"Button/Name/{tid}") or face
            restored_talents.append(
                {
                    "tier": t_item["tier"],
                    "level": TIER_TO_LEVEL.get(t_item["tier"], 0),
                    "column": t_item["column"],
                    "talent_id": tid,
                    "name_ko": t_name_ko,
                    "icon_dds": btn_rec.get("Icon", "").replace("\\", "/"),
                }
            )

        # Model & RequiredAnims lookup
        model_id = next((c for c in (uid, f"Hero{hid}", hid, f"{uid}Base") if c in models and get_inherited(models, c, "Model")), None)
        model_m3 = (get_inherited(models, model_id, "Model") or "").replace("\\", "/") if model_id else ""
        req_anims: list[str] = []
        if model_id:
            cur = model_id
            for _ in range(5):
                if cur in models:
                    for ra in models[cur].get("required_anims", []):
                        rn = ra.replace("\\", "/")
                        if rn not in req_anims:
                            req_anims.append(rn)
                    cur = models[cur].get("parent", "")
                else:
                    break

        hero_icon = (h.get("SelectScreenButtonImage") or h.get("LeaderboardImage") or h.get("Portrait") or "").replace("\\", "/")

        if name_ko != hid: cov["name_ko"] += 1
        if hp is not None: cov["hp"] += 1
        if w_dmg is not None: cov["weapon_dmg"] += 1
        if aa_dps is not None: cov["aa_dps"] += 1
        if restored_abils: cov["abilities"] += 1
        if restored_talents: cov["talents"] += 1
        if model_m3: cov["model_m3"] += 1
        if req_anims: cov["req_anims"] += 1

        restored_heroes.append(
            {
                "id": hid,
                "name_ko": name_ko,
                "title_ko": title_ko,
                "role": role,
                "universe": univ,
                "difficulty": diff,
                "attribute_id": attr_id,
                "unit": uid,
                "stats": {
                    "hp": hp,
                    "hp_regen": hp_regen,
                    "energy": ene,
                    "energy_regen": ene_regen,
                    "shields": shd,
                    "speed": spd,
                    "radius": rad,
                    "sight": sight,
                },
                "weapon": {
                    "id": wid,
                    "range": w_rng,
                    "period": w_per,
                    "damage": w_dmg,
                    "aa_dps": aa_dps,
                },
                "abilities": restored_abils,
                "talents": restored_talents,
                "assets": {
                    "model_m3": model_m3,
                    "required_anims_m3a": req_anims,
                    "icon_dds": hero_icon,
                },
            }
        )

    out_doc = {
        "sourceBuild": "2.57.1.98785",
        "locale": "koKR",
        "heroCount": len(restored_heroes),
        "coverage": dict(cov),
        "heroes": restored_heroes,
    }
    OUT_JSON.write_text(json.dumps(out_doc, indent=2, ensure_ascii=False), encoding="utf-8")

    print(f"Restored {len(restored_heroes)} heroes -> {OUT_JSON} ({OUT_JSON.stat().st_size:,} B)")
    print("Coverage out of", len(restored_heroes), ":")
    for k in ("name_ko", "hp", "weapon_dmg", "aa_dps", "abilities", "talents", "model_m3", "req_anims"):
        print(f"  {k:12s}: {cov[k]:2d}/{len(restored_heroes)}")

    # Print 5 sample restored heroes
    print("\nSample restored heroes:")
    for sample_id in ("Guldan", "Arthas", "Valla", "Muradin", "Malfurion"):
        h = next((x for x in restored_heroes if x["id"] == sample_id), None)
        if h:
            print(
                f"  {h['id']:10s} ({h['name_ko']:6s} | {h['role']:14s}) HP={h['stats']['hp']} "
                f"AA={h['weapon']['damage']}/{h['weapon']['period']}s (DPS={h['weapon']['aa_dps']}) "
                f"abils={len(h['abilities'])} talents={len(h['talents'])} m3={Path(h['assets']['model_m3']).name if h['assets']['model_m3'] else '-'}"
            )


if __name__ == "__main__":
    main()
