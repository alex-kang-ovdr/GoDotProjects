#!/usr/bin/env python3
"""
Phase 5 extractor: inspects Camera geometry, .StormLayout HUD architecture,
ping/hotkey/smart-cast configs, and ailib.galaxy AI architecture from artifacts/hos-extracted.
"""

import re
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
EXT_ROOT = REPO_ROOT / "artifacts" / "hos-extracted"
DATA_ROOT = EXT_ROOT / "data" / "mods"
UI_ROOT = EXT_ROOT / "ui" / "mods"
LOGIC_ROOT = EXT_ROOT / "logic" / "mods"


def main():
    # 1. Camera geometry from core/heroesdata cameradata.xml & gamedata.xml
    print("=== CAMERA GEOMETRY ===")
    for p in sorted(DATA_ROOT.rglob("*camera*.xml")):
        low = str(p).lower()
        if "heromods" in low or "brawl" in low or "testmods" in low:
            continue
        try:
            el = ET.fromstring(p.read_bytes())
        except Exception:
            continue
        cams = el.findall("CCamera")
        if cams:
            print(f"  FILE: {p.relative_to(DATA_ROOT)} ({len(cams)} CCamera)")
            for c in cams[:4]:
                cid = c.attrib.get("id")
                vals = []
                for sub in c:
                    if sub.tag in ("ParamInitial", "ZoomTable", "TargetSmooth", "ScrollAccelerationPeriod"):
                        vals.append(f"{sub.tag}{sub.attrib}")
                print(f"    <CCamera id={cid}> -> {vals[:12]}")
                # Print detailed ZoomTable[0] params if present
                zt = c.find("ZoomTable")
                if zt is not None:
                    for ps in zt.findall("Param")[:10]:
                        print(f"      ZoomTable.Param {ps.attrib}")

    # 2. .StormLayout UI architecture breakdown
    print("\n=== .STORMLAYOUT UI INVENTORY ===")
    ui_files = sorted(UI_ROOT.rglob("*.stormlayout"))
    by_mod = Counter()
    frame_types = Counter()
    hud_files = []
    for f in ui_files:
        rel = f.relative_to(UI_ROOT).as_posix()
        by_mod[rel.split("/")[0]] += 1
        name_low = f.name.lower()
        if any(k in name_low for k in ("hud", "commandpanel", "minimap", "talent", "partyframe", "deathrecap", "targetinfo", "observer", "gameui", "toppanel", "killfeed", "ping")):
            hud_files.append((f.name, f.stat().st_size, rel))
        try:
            root = ET.fromstring(f.read_bytes())
            for fr in root.iter("Frame"):
                ft = fr.attrib.get("type")
                if ft:
                    frame_types[ft] += 1
        except Exception:
            pass
    print(f"Total .StormLayout files: {len(ui_files)} | by mod: {by_mod.most_common()}")
    print("Top 20 UI Frame types:", frame_types.most_common(20))
    print(f"Key HUD/Observer layout files ({len(hud_files)}):")
    for fn, sz, rel in sorted(hud_files, key=lambda x: -x[1])[:25]:
        print(f"  {fn:45s} {sz:>9,} B  ({rel})")

    # 3. Ping system & Hotkeys / Smart-cast in gamelib / ailib / tacticaldata
    print("\n=== PING & HUD CONSTANTS (gamelib_h.galaxy) ===")
    gh = (LOGIC_ROOT / "heroesdata.stormmod/base.stormdata/triggerlibs/gamelib_h.galaxy").read_text(encoding="utf-8", errors="replace")
    for ln in gh.splitlines():
        s = ln.strip()
        if s.startswith("const ") and any(k in s.lower() for k in ("ping", "camera", "hotkey", "smartcast", "hud", "minimap", "quickcast")):
            print(" ", s)

    # 4. AI architecture from ailib_h.galaxy & ailib.galaxy & tacticaldata / aibuild
    print("\n=== AI ARCHITECTURE (ailib_h.galaxy & ailib.galaxy) ===")
    ah = (LOGIC_ROOT / "heroesdata.stormmod/base.stormdata/triggerlibs/ailib_h.galaxy").read_text(encoding="utf-8", errors="replace")
    al = (LOGIC_ROOT / "heroesdata.stormmod/base.stormdata/triggerlibs/ailib.galaxy").read_text(encoding="utf-8", errors="replace")
    print(f"  ailib_h.galaxy: {len(ah.splitlines())} lines | ailib.galaxy: {len(al.splitlines())} lines")
    for ln in ah.splitlines():
        s = ln.strip()
        if s.startswith("const ") and any(k in s.lower() for k in ("goal", "tactical", "diff", "leash", "retreat", "follow", "ping", "lane", "hero", "threat", "max", "delay", "time")):
            print(" ", s)
    ai_fns = re.findall(r"^\s*(?:void|bool|int|fixed|unit|point)\s+(libAIAI_[A-Za-z0-9_]+)\s*\(", al, re.MULTILINE)
    print(f"  libAIAI_* functions: {len(ai_fns)} -> sample: {ai_fns[:25]}")

    # 5. Check AI tactical XMLs (aidata / goaldata / tacticaldata)
    print("\n=== AI BEHAVIOR TREE / GOAL XMLS ===")
    for p in sorted((DATA_ROOT / "heroesdata.stormmod/base.stormdata/gamedata").glob("*ai*.xml")) + sorted((DATA_ROOT / "heroesdata.stormmod/base.stormdata/gamedata").glob("*goal*.xml")) + sorted((DATA_ROOT / "heroesdata.stormmod/base.stormdata/gamedata").glob("*tactical*.xml")):
        el = ET.fromstring(p.read_bytes())
        tags = Counter(ch.tag for ch in el)
        print(f"  {p.name:30s} {p.stat().st_size:>10,} B -> {tags.most_common(10)}")


if __name__ == "__main__":
    main()
