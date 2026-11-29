#!/usr/bin/env python3
"""Phase 1 extractor: reads gamedata.xml, behaviordata.xml, configdata.xml, gamelib.galaxy from CASC."""

import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from casc_extract import CASCStorage, MNDXRoot


def main():
    casc = CASCStorage()
    try:
        root = MNDXRoot(casc.read_root_raw())
        pmap = root.build_path_map()

        def read_file(rel: str) -> bytes:
            ck, _, _ = pmap[rel.lower()]
            return casc.read_by_ckey(ck)

        # 1. gamedata.xml
        gd_xml = read_file("mods/heroesdata.stormmod/base.stormdata/gamedata/gamedata.xml")
        gd = ET.fromstring(gd_xml)
        print("=== GAMEDATA.XML ===")
        for child in gd:
            print(f"<{child.tag} id={child.attrib.get('id')}>")
            for sub in child:
                if any(k in sub.tag.lower() for k in ("xp", "vet", "armor", "speed", "time", "death", "talent", "scale", "mount", "globe", "damage", "heal", "attack", "move", "tick", "rate", "level", "quest")):
                    print(f"  <{sub.tag} {sub.attrib}>")

        # 2. configdata.xml
        cfg_xml = read_file("mods/heroesdata.stormmod/base.stormdata/gamedata/configdata.xml")
        cfg = ET.fromstring(cfg_xml)
        print("\n=== CONFIGDATA.XML (top tags) ===")
        for child in cfg:
            print(f"<{child.tag} id={child.attrib.get('id')}> children={len(list(child))}")
            for sub in list(child)[:40]:
                if any(k in sub.tag.lower() for k in ("talent", "tier", "xp", "level", "death", "revive", "armor", "mount", "scale", "respawn", "globe", "brawl", "hero")):
                    print(f"  <{sub.tag} {sub.attrib}>")

        # 3. behaviordata.xml -> CBehaviorVeterancy & Armor / Mount / Regen
        beh_xml = read_file("mods/heroesdata.stormmod/base.stormdata/gamedata/behaviordata.xml")
        beh = ET.fromstring(beh_xml)
        print("\n=== BEHAVIORDATA.XML (CBehaviorVeterancy) ===")
        for child in beh:
            if child.tag == "CBehaviorVeterancy":
                print(f"<CBehaviorVeterancy id={child.attrib.get('id')}>")
                lvls = child.findall("VeterancyLevelArray")
                print(f"  VeterancyLevelArray count={len(lvls)}")
                for i, lv in enumerate(lvls):
                    min_xp = lv.attrib.get("MinVeterancyXP")
                    mod = lv.find("Modification")
                    mod_info = ""
                    if mod is not None:
                        mod_info = " ".join(f"{m.tag}={m.attrib}" for m in mod)[:100]
                    print(f"    Lv {i+1:2d}: MinVeterancyXP={min_xp} {mod_info}")

        # 4. gamelib.galaxy & gamelib_h.galaxy -> key constants (XP, Death Timer, Minion Wave, Passive XP, Scaling)
        gh = read_file("mods/heroesdata.stormmod/base.stormdata/triggerlibs/gamelib_h.galaxy").decode("utf-8", errors="replace")
        gl = read_file("mods/heroesdata.stormmod/base.stormdata/triggerlibs/gamelib.galaxy").decode("utf-8", errors="replace")

        print("\n=== GAMELIB_H.GALAXY (selected consts) ===")
        for ln in gh.splitlines():
            if "const " in ln and any(k in ln.lower() for k in ("xp", "death", "revive", "respawn", "minion", "wave", "catapult", "trickle", "level", "talent", "tier", "globe", "gate", "start", "scaling", "armor", "tower", "fort", "keep", "core", "fountain", "mount")):
                print(" ", ln.strip())

        print("\n=== GAMELIB.GALAXY (death timer / XP / wave functions) ===")
        for m in re.finditer(r"^\s*(?:fixed|int|void|bool)\s+(libGame_[A-Za-z0-9_]+)\s*\([^)]*\)", gl, re.MULTILINE):
            fn = m.group(1)
            if any(k in fn.lower() for k in ("deathtime", "revive", "xp", "experience", "minion", "wave", "catapult", "trickle", "talent", "scaling", "level")):
                print(" ", m.group(0).strip())

    finally:
        casc.close()


if __name__ == "__main__":
    main()
