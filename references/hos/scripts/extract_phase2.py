#!/usr/bin/env python3
"""Phase 2 extractor: analyzes Storm Data XML catalog types, inheritance, scaling, and hero skill chains."""

import sys
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from casc_extract import CASCStorage, MNDXRoot


def main():
    casc = CASCStorage()
    try:
        root = MNDXRoot(casc.read_root_raw())
        pmap = root.build_path_map()

        def read_xml(p: str) -> ET.Element:
            ck, _, _ = pmap[p.lower()]
            return ET.fromstring(casc.read_by_ckey(ck))

        # 1. Exact hero count in configdata.xml
        cfg = read_xml("mods/heroesdata.stormmod/base.stormdata/gamedata/configdata.xml")
        heroes = [el.attrib.get("value") for el in cfg.findall(".//HeroArray") if el.attrib.get("value")]
        print(f"ConfigData HeroArray count: {len(heroes)}")
        print("Sample heroes:", heroes[:15], "...", heroes[-10:])

        # 2. Scan all 92 root GameData/*.xml for <C*> tag frequency
        tag_counts: Counter[str] = Counter()
        parent_attr_count = 0
        default_attr_count = 0
        for p in pmap:
            if p.startswith("mods/heroesdata.stormmod/base.stormdata/gamedata/") and p.endswith(".xml"):
                rel = p.split("gamedata/", 1)[1]
                if "/" not in rel:
                    try:
                        el = read_xml(p)
                        for ch in el:
                            tag_counts[ch.tag] += 1
                            if "parent" in ch.attrib:
                                parent_attr_count += 1
                            if ch.attrib.get("default") == "1":
                                default_attr_count += 1
                    except Exception:
                        pass
        print(f"\nBase GameData/*.xml top 30 catalog tags (total elements={sum(tag_counts.values()):,}, with parent={parent_attr_count:,}, default=1={default_attr_count:,}):")
        for tag, cnt in tag_counts.most_common(30):
            print(f"  {tag:36s} {cnt:>6,}")

        # 3. Inspect a complete modern HeroMod XML (Guldan) for CHero, LevelScalingArray, TalentTreeArray, Ability chain
        guldan_path = "mods/heromods/guldan.stormmod/base.stormdata/gamedata/guldan.xml"
        # Find exact XMLs in guldan.stormmod
        guldan_xmls = sorted(p for p in pmap if p.startswith("mods/heromods/guldan.stormmod/base.stormdata/gamedata/") and p.endswith(".xml"))
        print(f"\nGuldan HeroMod GameData XMLs ({len(guldan_xmls)}):", guldan_xmls)
        for gp in guldan_xmls:
            el = read_xml(gp)
            c_tags = Counter(ch.tag for ch in el)
            print(f"  {gp}: {len(el)} entries -> {c_tags.most_common(12)}")
            # Inspect CHero
            chero = el.find("CHero")
            if chero is not None:
                print(f"\n  === <CHero id={chero.attrib.get('id')}> fields ===")
                for sub in chero:
                    if sub.tag in ("Role", "ExpandedRole", "Universe", "Difficulty", "Ratings", "Unit", "HeroAbilArray", "TalentTreeArray", "LevelScalingArray", "AttributeId", "Flags"):
                        print(f"    <{sub.tag} {sub.attrib}>")
                        if sub.tag == "LevelScalingArray":
                            for m in list(sub)[:8]:
                                print(f"      <{m.tag} {m.attrib}>")
                        elif sub.tag == "HeroAbilArray":
                            pass
                print(f"    (HeroAbilArray count={len(chero.findall('HeroAbilArray'))}, TalentTreeArray count={len(chero.findall('TalentTreeArray'))})")
                for t in chero.findall("TalentTreeArray")[:6]:
                    print(f"      Talent: {t.attrib}")

            # Inspect a sample CTalent with Quest/Modification
            for tal in el.findall("CTalent")[:5]:
                kids = [f"{k.tag}({k.attrib})" for k in tal]
                print(f"  <CTalent id={tal.attrib.get('id')}> -> {kids[:5]}")

            # Inspect a sample CAbilEffectTarget & CEffectDamage
            for ab in el.findall("CAbilEffectTarget")[:2]:
                eff = ab.find("Effect")
                rng = ab.find("Range")
                cost = ab.find("Cost")
                print(f"  <CAbilEffectTarget id={ab.attrib.get('id')}> Range={rng.attrib if rng is not None else None} Effect={eff.attrib if eff is not None else None}")
            for ef in el.findall("CEffectDamage")[:3]:
                amt = ef.find("Amount")
                kind = ef.find("Kind")
                print(f"  <CEffectDamage id={ef.attrib.get('id')} parent={ef.attrib.get('parent')}> Amount={amt.attrib if amt is not None else None} Kind={kind.attrib if kind is not None else None}")
    finally:
        casc.close()


if __name__ == "__main__":
    main()
