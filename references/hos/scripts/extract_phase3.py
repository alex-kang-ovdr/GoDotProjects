#!/usr/bin/env python3
"""
Phase 3 extractor: parses all 91 heroes and global combat mechanics directly from
artifacts/hos-extracted/data/ (fast local XML scan).
"""

import json
import statistics
import sys
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DATA_ROOT = REPO_ROOT / "artifacts" / "hos-extracted" / "data" / "mods"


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


def main():
    base_gd = DATA_ROOT / "heroesdata.stormmod" / "base.stormdata" / "gamedata"
    core_gd = DATA_ROOT / "core.stormmod" / "base.stormdata" / "gamedata"

    # 1. Load HeroArray from configdata.xml
    cfg = parse_xml(base_gd / "configdata.xml")
    hero_ids = [el.attrib["value"] for el in cfg.findall(".//HeroArray") if "value" in el.attrib]
    hero_id_set = set(hero_ids)

    # 2. Collect all relevant gameplay XMLs (skip skin/sound/vo XMLs for speed)
    xml_files: list[Path] = []
    # Core defaults first, then heroesdata base, then heroes/*data, then heromods
    for p in sorted(core_gd.glob("*.xml")):
        xml_files.append(p)
    for p in sorted(base_gd.glob("*.xml")):
        xml_files.append(p)
    for p in sorted((base_gd / "heroes").rglob("*.xml")):
        low = str(p).lower()
        if "skindata" in low or "sounddata" in low or "vodata" in low:
            continue
        xml_files.append(p)
    for p in sorted((DATA_ROOT / "heromods").rglob("*.xml")):
        low = str(p).lower()
        if "/gamedata/" not in low.replace("\\", "/") or "skindata" in low or "sounddata" in low or "vodata" in low:
            continue
        xml_files.append(p)

    # Merge catalog definitions (last-wins / overlay merge)
    consts: dict[str, str] = {}
    heroes: dict[str, dict] = {}
    units: dict[str, dict] = {}
    weapons: dict[str, dict] = {}
    damages: dict[str, dict] = {}
    behaviors: dict[str, ET.Element] = {}
    abils: dict[str, ET.Element] = {}
    effects: dict[str, ET.Element] = {}

    for xp in xml_files:
        root = parse_xml(xp)
        if root is None:
            continue
        for el in root:
            tag = el.tag
            eid = el.attrib.get("id")
            if tag == "const" and eid and "value" in el.attrib:
                consts[eid] = el.attrib["value"]
            elif tag == "CHero" and eid:
                rec = heroes.setdefault(eid, {"id": eid, "scaling": [], "talents": 0, "abils": []})
                if el.attrib.get("parent"):
                    rec["parent"] = el.attrib["parent"]
                for sub in el:
                    if sub.tag in ("Role", "ExpandedRole", "Universe", "Difficulty", "Unit", "AttributeId"):
                        if "value" in sub.attrib:
                            rec[sub.tag] = sub.attrib["value"]
                    elif sub.tag == "TalentTreeArray":
                        rec["talents"] += 1
                    elif sub.tag == "HeroAbilArray":
                        rec["abils"].append(sub.attrib.get("Abil", ""))
                    elif sub.tag == "LevelScalingArray":
                        for mod in sub.findall("Modifications"):
                            cat = mod.find("Catalog")
                            ent = mod.find("Entry")
                            fld = mod.find("Field")
                            val = mod.find("Value")
                            v = val.attrib.get("value") if val is not None else mod.attrib.get("Value")
                            f = fld.attrib.get("value") if fld is not None else mod.attrib.get("Field")
                            c = cat.attrib.get("value") if cat is not None else mod.attrib.get("Catalog")
                            e = ent.attrib.get("value") if ent is not None else mod.attrib.get("Entry")
                            if v is not None:
                                rec["scaling"].append((c, e, f, v))
            elif tag == "CUnit" and eid:
                rec = units.setdefault(eid, {"id": eid})
                if el.attrib.get("parent"):
                    rec["parent"] = el.attrib["parent"]
                for sub in el:
                    if sub.tag in ("LifeMax", "LifeStart", "LifeRegenRate", "EnergyMax", "EnergyRegenRate", "Speed", "Radius", "Sight", "ShieldsMax"):
                        if "value" in sub.attrib:
                            rec[sub.tag] = sub.attrib["value"]
                    elif sub.tag == "WeaponArray":
                        lnk = sub.attrib.get("Link")
                        if lnk and "Weapon" not in rec:
                            rec["Weapon"] = lnk
            elif tag == "CWeaponLegacy" and eid:
                rec = weapons.setdefault(eid, {"id": eid})
                if el.attrib.get("parent"):
                    rec["parent"] = el.attrib["parent"]
                for sub in el:
                    if sub.tag in ("Period", "Range", "Effect", "DamagePoint"):
                        if "value" in sub.attrib:
                            rec[sub.tag] = sub.attrib["value"]
            elif tag == "CEffectDamage" and eid:
                rec = damages.setdefault(eid, {"id": eid})
                if el.attrib.get("parent"):
                    rec["parent"] = el.attrib["parent"]
                amt = el.find("Amount")
                if amt is not None and "value" in amt.attrib:
                    rec["Amount"] = amt.attrib["value"]
            elif tag == "CBehaviorBuff" and eid:
                behaviors[eid] = el
            elif tag.startswith("CAbil") and eid:
                abils[eid] = el
            elif tag.startswith("CEffect") and eid:
                effects[eid] = el

    # Resolve parent inheritance for units & weapons
    def get_unit_field(uid: str, field: str, depth: int = 0) -> str | None:
        if depth > 6 or uid not in units:
            return None
        u = units[uid]
        if field in u:
            return u[field]
        p = u.get("parent")
        return get_unit_field(p, field, depth + 1) if p else None

    def get_weapon_field(wid: str, field: str, depth: int = 0) -> str | None:
        if depth > 6 or wid not in weapons:
            return None
        w = weapons[wid]
        if field in w:
            return w[field]
        p = w.get("parent")
        return get_weapon_field(p, field, depth + 1) if p else None

    # Default StormHero stats
    print("=== DEFAULT StormHero BASE UNIT ===")
    for fld in ("Speed", "Radius", "Sight", "LifeMax", "EnergyMax", "EnergyRegenRate"):
        print(f"  StormHero.{fld} = {get_unit_field('StormHero', fld)}")

    # Aggregate 91 heroes
    role_cnt: Counter[str] = Counter()
    univ_cnt: Counter[str] = Counter()
    by_role_hp: dict[str, list[tuple[float, str]]] = defaultdict(list)
    by_role_dps: dict[str, list[tuple[float, str]]] = defaultdict(list)
    by_role_rng: dict[str, list[tuple[float, str]]] = defaultdict(list)
    non_4pct_scaling: list[tuple[str, str, str]] = []
    hero_rows: list[dict] = []

    for hid in hero_ids:
        h = heroes.get(hid, {})
        role = h.get("ExpandedRole") or h.get("Role") or "Unknown"
        univ = h.get("Universe", "Unknown")
        role_cnt[role] += 1
        univ_cnt[univ] += 1

        uid = h.get("Unit") or f"Hero{hid}"
        if uid not in units:
            # Try common naming variants
            for cand in (f"Hero{hid}", hid, f"Hero{hid}Base"):
                if cand in units:
                    uid = cand
                    break

        hp = resolve_float(get_unit_field(uid, "LifeMax"), consts)
        spd = resolve_float(get_unit_field(uid, "Speed"), consts)
        rad = resolve_float(get_unit_field(uid, "Radius"), consts)
        ene = resolve_float(get_unit_field(uid, "EnergyMax"), consts)
        wid = get_unit_field(uid, "Weapon")
        w_per = resolve_float(get_weapon_field(wid, "Period"), consts) if wid else None
        w_rng = resolve_float(get_weapon_field(wid, "Range"), consts) if wid else None
        w_eff = get_weapon_field(wid, "Effect") if wid else None
        w_dmg = resolve_float(damages.get(w_eff, {}).get("Amount"), consts) if w_eff else None
        dps = (w_dmg / w_per) if (w_dmg and w_per and w_per > 0) else None

        if hp:
            by_role_hp[role].append((hp, hid))
        if dps:
            by_role_dps[role].append((dps, hid))
        if w_rng:
            by_role_rng[role].append((w_rng, hid))

        # Check non-4% LifeMax / WeaponDamage scaling
        for c, e, f, v in h.get("scaling", []):
            fv = resolve_float(v, consts)
            if fv is not None and f in ("LifeMax", "Amount") and abs(fv - 0.04) > 0.0005 and 0.005 < fv < 0.15:
                non_4pct_scaling.append((hid, f"{e}.{f}", f"{fv*100:.2f}%"))

        hero_rows.append(
            {
                "id": hid,
                "role": role,
                "universe": univ,
                "unit": uid,
                "hp": hp,
                "energy": ene,
                "speed": spd,
                "radius": rad,
                "weapon_range": w_rng,
                "weapon_period": w_per,
                "weapon_dmg": w_dmg,
                "aa_dps": round(dps, 1) if dps else None,
                "talents": h.get("talents", 0),
            }
        )

    print(f"\n=== 91 HEROES BY EXPANDED ROLE (total={len(hero_ids)}) ===")
    for r, cnt in role_cnt.most_common():
        hps = sorted(by_role_hp[r])
        dpss = sorted(by_role_dps[r])
        rngs = sorted(by_role_rng[r])
        hp_med = statistics.median([x[0] for x in hps]) if hps else 0
        dps_med = statistics.median([x[0] for x in dpss]) if dpss else 0
        rng_med = statistics.median([x[0] for x in rngs]) if rngs else 0
        hp_str = f"min={hps[0][0]:.0f}({hps[0][1]}), med={hp_med:.0f}, max={hps[-1][0]:.0f}({hps[-1][1]})" if hps else "-"
        dps_str = f"med={dps_med:.1f}, max={dpss[-1][0]:.1f}({dpss[-1][1]})" if dpss else "-"
        print(f"  {r:16s} ({cnt:2d}) | HP: {hp_str} | AA DPS: {dps_str} | Range med={rng_med:.2f}")

    print("\n=== BY UNIVERSE ===")
    for u, cnt in univ_cnt.most_common():
        print(f"  {u:16s}: {cnt}")

    print(f"\n=== NON-4% SCALING EXCEPTIONS (sample of {len(non_4pct_scaling)}) ===")
    seen_ex = set()
    for hid, fld, pct in non_4pct_scaling:
        k = (hid, fld, pct)
        if k not in seen_ex:
            seen_ex.add(k)
            if len(seen_ex) <= 25:
                print(f"  {hid:18s} {fld:40s} {pct}")

    # 3. Inspect Mount, Hearthstone, Regen Globe, Armor caps, CC behaviors
    print("\n=== GLOBAL COMBAT MECHANICS (XML) ===")
    for bid in ("Mounted", "HearthstoneChannel", "StormUnstoppable", "StormInvulnerable", "StormStasis", "TimeStop", "RegenGlobePickup"):
        if bid in behaviors:
            b = behaviors[bid]
            print(f"  <CBehaviorBuff id={bid}>")
            for sub in b:
                if sub.tag in ("Duration", "Modification", "BehaviorCategories", "Period", "PeriodCount"):
                    print(f"    {ET.tostring(sub, encoding='unicode').strip()[:200]}")
    for aid in ("Mount", "Hearthstone"):
        if aid in abils:
            a = abils[aid]
            print(f"  <{a.tag} id={aid}>")
            for sub in a:
                if sub.tag in ("CastIntroTime", "FinishTime", "Cost", "PrepTime", "Effect"):
                    print(f"    {ET.tostring(sub, encoding='unicode').strip()[:200]}")

    # Check Armor cap in core/heroesdata gamedata.xml
    for gp in (core_gd / "gamedata.xml", base_gd / "gamedata.xml"):
        g = parse_xml(gp)
        if g is not None:
            for sub in g.iter():
                if any(k in sub.tag.lower() for k in ("armor", "mount", "speed", "cc", "regen", "globe")):
                    print(f"  [{gp.parent.parent.parent.name}/gamedata.xml] <{sub.tag} {sub.attrib}>")

    # Check Regen Globe healer effect
    for eid in ("RegenGlobePickupPercentModifyCreateHealer", "RegenGlobePickupCreateHealer", "RegenGlobePickupManaCreateHealer"):
        if eid in effects:
            print(f"  <CEffect id={eid}> {ET.tostring(effects[eid], encoding='unicode').strip()[:260]}")

    # Save structured 91-hero JSON table for future Godot prototyping
    out_json = REPO_ROOT / "artifacts" / "hos-extracted" / "heroes_summary_91.json"
    out_json.write_text(json.dumps(hero_rows, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\nSaved 91-hero JSON table -> {out_json}")


if __name__ == "__main__":
    main()
