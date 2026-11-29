#!/usr/bin/env python3
"""
Phase 4 extractor: analyzes battlegrounds, objectives, minions, structures, healing fountain,
mercenary camps, and Core mechanics from artifacts/hos-extracted/{data,logic}.
"""

import re
import xml.etree.ElementTree as ET
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DATA_ROOT = REPO_ROOT / "artifacts" / "hos-extracted" / "data" / "mods"
LOGIC_ROOT = REPO_ROOT / "artifacts" / "hos-extracted" / "logic" / "mods"


def parse_xml(p: Path) -> ET.Element | None:
    try:
        return ET.fromstring(p.read_bytes())
    except Exception:
        return None


def main():
    base_gd = DATA_ROOT / "heroesdata.stormmod" / "base.stormdata" / "gamedata"
    ud = parse_xml(base_gd / "unitdata.xml")
    wd = parse_xml(base_gd / "weapondata.xml")
    ed = parse_xml(base_gd / "effectdata.xml")
    bd = parse_xml(base_gd / "behaviordata.xml")
    ad = parse_xml(base_gd / "abildata.xml")

    units = {el.attrib["id"]: el for el in ud.findall("CUnit") if "id" in el.attrib}
    weapons = {el.attrib["id"]: el for el in wd.findall("CWeaponLegacy") if "id" in el.attrib} if wd is not None else {}
    effects = {el.attrib["id"]: el for el in ed if "id" in el.attrib}
    behaviors = {el.attrib["id"]: el for el in bd if "id" in el.attrib}

    def u_info(uid: str):
        el = units.get(uid)
        if el is None:
            return None
        d = {"id": uid, "parent": el.attrib.get("parent")}
        for tag in ("LifeMax", "ShieldsMax", "ShieldRegenRate", "ShieldRegenDelay", "Speed", "Radius", "Sight", "KillXP"):
            sub = el.find(tag)
            if sub is not None and "value" in sub.attrib:
                d[tag] = sub.attrib["value"]
        wa = el.find("WeaponArray")
        if wa is not None and "Link" in wa.attrib:
            w = wa.attrib["Link"]
            d["Weapon"] = w
            if w in weapons:
                wel = weapons[w]
                for wt in ("Period", "Range", "Effect"):
                    ws = wel.find(wt)
                    if ws is not None and "value" in ws.attrib:
                        d[f"W.{wt}"] = ws.attrib["value"]
                weff = d.get("W.Effect")
                if weff in effects:
                    amt = effects[weff].find("Amount")
                    if amt is not None:
                        d["W.Damage"] = amt.attrib.get("value")
        return d

    print("=== MINIONS, STRUCTURES, MERCENARIES, CORE (unitdata.xml) ===")
    target_prefixes = (
        "FootmanMinion", "RangedMinion", "WizardMinion", "CatapultMinion",
        "TownCannonTower", "TownMoonwell", "TownTownHallL2", "TownTownHallL3", "TownGate",
        "KingsCore", "JungleGraveGolem", "MercLaner", "MercDefender",
    )
    for uid in sorted(units):
        if any(uid.startswith(p) for p in target_prefixes):
            info = u_info(uid)
            if info:
                print(" ", info)

    # Healing Fountain (Moonwell) cooldown & heal percentages
    print("\n=== HEALING FOUNTAIN (Moonwell) ===")
    for bid in sorted(behaviors):
        if "moonwell" in bid.lower() or "fountain" in bid.lower():
            el = behaviors[bid]
            print(f"  <CBehavior id={bid}>", [(c.tag, c.attrib) for c in el if c.tag in ("Duration", "Period", "PeriodCount", "PeriodicEffect")])
    for eid in sorted(effects):
        if "moonwell" in eid.lower() or "fountain" in eid.lower():
            el = effects[eid]
            print(f"  <{el.tag} id={eid}>", [(c.tag, c.attrib) for c in el if "Vital" in c.tag or "Recharge" in c.tag or "Effect" in c.tag][:6])
    for a in ad:
        aid = a.attrib.get("id", "")
        if "moonwell" in aid.lower() or "fountain" in aid.lower():
            print(f"  <{a.tag} id={aid}>", ET.tostring(a, encoding="unicode")[:300])

    # Minion wave composition & merc camp timers from gamelib / mapmechanicslib
    print("\n=== MINION WAVE & MERC TIMERS (gamelib / mapmechanicslib) ===")
    for gal_name in ("gamelib_h.galaxy", "gamelib.galaxy", "mapmechanicslib_h.galaxy", "mapmechanicslib.galaxy"):
        gp = LOGIC_ROOT / "heroesdata.stormmod" / "base.stormdata" / "triggerlibs" / gal_name
        if not gp.exists():
            continue
        txt = gp.read_text(encoding="utf-8", errors="replace")
        for ln in txt.splitlines():
            s = ln.strip()
            if any(k in s.lower() for k in ("campfirstspawn", "camprespawn", "campinitial", "merccamp", "siegegiant", "bruiser", "boss", "catapult", "wavecomposition", "fountain", "moonwell")):
                if ("const " in s or "=" in s) and len(s) < 160 and not s.startswith("//"):
                    print(f"  [{gal_name}] {s}")

    # Battleground map mods & their Galaxy objective scripts!
    print("\n=== BATTLEGROUND MAP MODS & OBJECTIVE SCRIPTS ===")
    bg_logic_root = LOGIC_ROOT / "heroesmapmods" / "battlegroundmapmods"
    if bg_logic_root.exists():
        for gal in sorted(bg_logic_root.rglob("*.galaxy")):
            if gal.name.endswith("_h.galaxy"):
                continue
            txt = gal.read_text(encoding="utf-8", errors="replace")
            timers = []
            for ln in txt.splitlines():
                s = ln.strip()
                if ("const " in s or "Delay" in s or "Cooldown" in s or "Duration" in s or "Warning" in s or "First" in s) and "=" in s and any(ch.isdigit() for ch in s):
                    if len(s) < 140 and not s.startswith("//") and "auto" not in s:
                        timers.append(s)
            print(f"  BG SCRIPT: {gal.relative_to(bg_logic_root)} ({gal.stat().st_size:,} B) | timer/const lines={len(timers)}")
            for t in timers[:8]:
                print(f"    {t}")


if __name__ == "__main__":
    main()
