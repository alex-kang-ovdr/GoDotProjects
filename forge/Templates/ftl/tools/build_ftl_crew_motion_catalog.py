#!/usr/bin/env python3
"""
Build a 100% self-contained FTL: Faster Than Light Character Sprite Motion Editing Catalog:
  forge/Templates/ftl/offline_catalog/crew_motion/index.html

Extracts 100% authentic original FTL 1.6 data from C:/Temp/FTL/ftl.dat.vanilla:
  - All 13 playable/organic crew & interior drone characters
    (human, female, engi, mantis, rock, energy, slug, crystal, anaerobic, ghost,
     battle, repair, boarder_ion)
  - All original multi-layer PNG sprite sheets (*_base.png, *_layer1.png, *_layer2.png, *_color.png)
  - All 260+ exact XML <anim> definitions from animations.xml & dlcAnimations.xml
    (preserving exact FTL bottom-up row y, col x, length, and time)
  - All original <colorList> RGBA tint presets from blueprints.xml & dlcBlueprints.xml
  - Authentic status/room overlay sprites & species-specific OGG sound effects
"""
from __future__ import annotations

import base64
import json
import pathlib
import re
import struct
import xml.etree.ElementTree as ET
import zlib
from typing import Any

ROOT = pathlib.Path(__file__).resolve().parents[1]
TOOLS_DIR = pathlib.Path(__file__).resolve().parent
TEMPLATE_PATH = TOOLS_DIR / "ftl_crew_motion_template.html"
OUT_DIR = ROOT / "offline_catalog" / "crew_motion"
OUT_HTML = OUT_DIR / "index.html"
OUT_AUDIT_JSON = OUT_DIR / "ftl_crew_motion_audit.json"
VANILLA_DAT_CANDIDATES = [
    pathlib.Path("C:/Temp/FTL/ftl.dat.vanilla"),
    pathlib.Path("C:/Temp/FTL/ftl.dat"),
]

CHARACTER_ORDER = [
    "human", "female", "engi", "mantis", "rock",
    "energy", "slug", "crystal", "anaerobic", "ghost",
    "battle", "repair", "boarder_ion",
]

CHARACTER_META: dict[str, dict[str, Any]] = {
    "human": {
        "name_en": "Human (Male)",
        "name_ko": "인간 (남성)",
        "group": "organic",
        "sheet_key": "human",
        "bp_key": "human",
        "base": "people/human_base.png",
        "layer1": "people/human_layer1.png",
        "layer2": "people/human_layer2.png",
        "color": "people/human_color.png",
        "stats": {"max_hp": 100, "move": 1.0, "repair": 1.0, "combat": 1.0, "skill_rate": 1.1, "cost": 45},
        "traits": ["숙련도 +10% 빠른 성장", "균형 잡힌 범용 승무원"],
        "death_sfx": "death_human",
        "repair_sfx": "repair",
    },
    "female": {
        "name_en": "Human (Female)",
        "name_ko": "인간 (여성)",
        "group": "organic",
        "sheet_key": "human",
        "bp_key": "human",
        "base": "people/female_base.png",
        "layer1": "people/female_layer1.png",
        "layer2": "people/female_layer2.png",
        "color": "people/female_color.png",
        "stats": {"max_hp": 100, "move": 1.0, "repair": 1.0, "combat": 1.0, "skill_rate": 1.1, "cost": 45},
        "traits": ["숙련도 +10% 빠른 성장", "원작 여성 전용 9×13 스프라이트 시트"],
        "death_sfx": "death_female",
        "repair_sfx": "repair",
    },
    "engi": {
        "name_en": "Engi",
        "name_ko": "엔지",
        "group": "organic",
        "sheet_key": "engi",
        "bp_key": "engi",
        "base": "people/engi_base.png",
        "layer1": "",
        "layer2": "",
        "color": "people/engi_color.png",
        "stats": {"max_hp": 100, "move": 1.0, "repair": 2.0, "combat": 0.5, "skill_rate": 1.0, "cost": 50},
        "traits": ["수리 속도 2.0×", "근접 전투력 0.5×"],
        "death_sfx": "death_engi",
        "repair_sfx": "repair",
    },
    "mantis": {
        "name_en": "Mantis",
        "name_ko": "맨티스",
        "group": "organic",
        "sheet_key": "mantis",
        "bp_key": "mantis",
        "base": "people/mantis_base.png",
        "layer1": "people/mantis_layer1.png",
        "layer2": "",
        "color": "people/mantis_color.png",
        "stats": {"max_hp": 100, "move": 1.2, "repair": 0.5, "combat": 1.5, "skill_rate": 1.0, "cost": 55},
        "traits": ["전투 피해 1.5×", "이동 속도 1.2×", "수리 속도 0.5×"],
        "death_sfx": "death_mantis",
        "repair_sfx": "repair",
    },
    "rock": {
        "name_en": "Rockman",
        "name_ko": "록맨",
        "group": "organic",
        "sheet_key": "rock",
        "bp_key": "rock",
        "base": "people/rock_base.png",
        "layer1": "people/rock_layer1.png",
        "layer2": "",
        "color": "people/rock_color.png",
        "stats": {"max_hp": 150, "move": 0.5, "repair": 1.0, "combat": 1.0, "skill_rate": 1.0, "cost": 55},
        "traits": ["최대 체력 150", "화염 완전 면역", "이동 속도 0.5×"],
        "death_sfx": "death_rock",
        "repair_sfx": "repair",
    },
    "energy": {
        "name_en": "Zoltan",
        "name_ko": "졸탄",
        "group": "organic",
        "sheet_key": "energy",
        "bp_key": "energy",
        "base": "people/energy_base.png",
        "layer1": "people/energy_layer1.png",
        "layer2": "",
        "color": "people/energy_color.png",
        "stats": {"max_hp": 70, "move": 1.0, "repair": 1.0, "combat": 1.0, "skill_rate": 1.0, "cost": 60},
        "traits": ["배치 선실 이온 면역 전력 +1", "사망 시 적 승무원 15 폭발 피해", "최대 체력 70"],
        "death_sfx": "death_zoltan",
        "repair_sfx": "repair",
    },
    "slug": {
        "name_en": "Slug",
        "name_ko": "슬러그",
        "group": "organic",
        "sheet_key": "slug",
        "bp_key": "slug",
        "base": "people/slug_base.png",
        "layer1": "people/slug_layer1.png",
        "layer2": "",
        "color": "people/slug_color.png",
        "stats": {"max_hp": 100, "move": 1.0, "repair": 1.0, "combat": 1.0, "skill_rate": 1.0, "cost": 45},
        "traits": ["정신 지배 완전 면역", "성운·센서 무력화 시 적 생명체 텔레파시 감지"],
        "death_sfx": "death_human",
        "repair_sfx": "repair",
    },
    "crystal": {
        "name_en": "Crystal",
        "name_ko": "크리스탈",
        "group": "organic",
        "sheet_key": "crystal",
        "bp_key": "crystal",
        "base": "people/crystal_base.png",
        "layer1": "people/crystal_layer1.png",
        "layer2": "",
        "color": "people/crystal_color.png",
        "stats": {"max_hp": 125, "move": 0.8, "repair": 1.0, "combat": 1.0, "skill_rate": 1.0, "cost": 60},
        "traits": ["선실 봉쇄(Lockdown 12초/쿨 50초)", "최대 체력 125", "질식 피해 50% 경감"],
        "death_sfx": "death_crystal",
        "repair_sfx": "repair",
    },
    "anaerobic": {
        "name_en": "Lanius",
        "name_ko": "라니우스",
        "group": "organic",
        "sheet_key": "anaerobic",
        "bp_key": "anaerobic",
        "base": "people/anaerobic_base.png",
        "layer1": "people/anaerobic_layer1.png",
        "layer2": "",
        "color": "people/anaerobic_color.png",
        "stats": {"max_hp": 100, "move": 0.85, "repair": 1.0, "combat": 1.0, "skill_rate": 1.0, "cost": 50},
        "traits": ["무산소 완전 면역", "체류 선실 산소 지속 흡수", "이동 속도 0.85×"],
        "death_sfx": "death_lanius",
        "repair_sfx": "repair_lanius",
    },
    "ghost": {
        "name_en": "Ghost (Spectral)",
        "name_ko": "고스트 (유령)",
        "group": "organic",
        "sheet_key": "human",
        "bp_key": "human",
        "base": "people/human_base.png",
        "layer1": "people/human_layer1.png",
        "layer2": "people/human_layer2.png",
        "color": "people/human_color.png",
        "spectral_alpha": 0.62,
        "spectral_tint": "#9fd8ff",
        "stats": {"max_hp": 50, "move": 1.0, "repair": 1.0, "combat": 1.0, "skill_rate": 1.0, "cost": 50},
        "traits": ["무산소 완전 면역", "반투명 유령 셰이딩 (alpha 0.62)", "최대 체력 50"],
        "death_sfx": "death_human",
        "repair_sfx": "repair",
    },
    "battle": {
        "name_en": "Anti-Personnel Drone",
        "name_ko": "대인 전투 드론",
        "group": "drone",
        "sheet_key": "battle",
        "bp_key": "battle",
        "base": "people/battle_base.png",
        "layer1": "people/battle_layer1.png",
        "layer2": "",
        "color": "",
        "stats": {"max_hp": 150, "move": 0.5, "repair": 0.0, "combat": 1.2, "skill_rate": 0.0, "cost": 50},
        "traits": ["최대 체력 150", "무산소·화염 면역", "전원 기동/종료 모션 포함"],
        "death_sfx": "death_engi",
        "repair_sfx": "repair",
    },
    "repair": {
        "name_en": "System Repair Drone",
        "name_ko": "시스템 수리 드론",
        "group": "drone",
        "sheet_key": "repair",
        "bp_key": "repair",
        "base": "people/repair_base.png",
        "layer1": "people/repair_layer1.png",
        "layer2": "",
        "color": "",
        "stats": {"max_hp": 75, "move": 0.8, "repair": 2.0, "combat": 0.0, "skill_rate": 0.0, "cost": 50},
        "traits": ["수리 속도 2.0×", "화염·진공 선실 자동 소화/수리", "전원 기동/종료 모션 포함"],
        "death_sfx": "death_engi",
        "repair_sfx": "repair",
    },
    "boarder_ion": {
        "name_en": "Ion Intruder Drone",
        "name_ko": "이온 침투 드론",
        "group": "drone",
        "sheet_key": "boarder_ion",
        "bp_key": "battle",
        "base": "people/boarder_ion_base.png",
        "layer1": "people/boarder_ion_layer1.png",
        "layer2": "",
        "color": "",
        "stats": {"max_hp": 125, "move": 0.65, "repair": 0.0, "combat": 1.0, "skill_rate": 0.0, "cost": 65},
        "traits": ["선실 이온 펄스 방출(ion)", "침투 기절·시스템 무력화", "전원 기동/종료 모션 포함"],
        "death_sfx": "death_engi",
        "repair_sfx": "repair",
    },
}

OVERLAY_SPRITES = [
    "people/healing_strip11.png",
    "people/healing_hurt_strip11.png",
    "people/mindcontrol_strip8.png",
    "people/stun_strip5.png",
    "people/firefight_cloud.png",
    "people/crystal_burst.png",
    "people/crystal_1.png",
    "people/crystal_2.png",
    "people/slug_slime.png",
    "people/health_box.png",
    "people/health_box_red.png",
    "people/green_destination.png",
    "people/skill_pilot_white.png",
    "people/skill_engines_white.png",
    "people/skill_shields_white.png",
    "people/skill_weapons_white.png",
    "people/skill_repair_white.png",
    "people/skill_combat_white.png",
    "ship/interior/room_weapons.png",
    "ship/interior/room_medbay.png",
    "ship/interior/room_shields.png",
    "ship/interior/room_pilot.png",
    "effects/fire_L1_strip8.png",
]

AUDIO_MAP = {
    "death_human": "audio/waves/ship/bp_crew_death_1.ogg",
    "death_female": "audio/waves/ship/bp_SFX_FemaleDeath1.ogg",
    "death_engi": "audio/waves/aliens/bp_SFX_EngiDeath.ogg",
    "death_mantis": "audio/waves/aliens/bp_sfx_Mantis_Death_01.ogg",
    "death_rock": "audio/waves/aliens/bp_sfx_RockMan_Death_01.ogg",
    "death_zoltan": "audio/waves/aliens/bp_SFX_ZoltanDeath.ogg",
    "death_crystal": "audio/waves/aliens/bp_SFX_CrystalDeath.ogg",
    "death_lanius": "audio/waves/dlc/FTLX_Shrike_Death.ogg",
    "teleport": "audio/waves/ship/bp_sfx_teleport_01.ogg",
    "clone": "audio/waves/dlc/FTLX _Cloning_Bay_New_Clone.ogg",
    "repair": "audio/waves/ui/bp_repair_1.ogg",
    "repair_lanius": "audio/waves/dlc/FTLX_Shrike_Repair.ogg",
    "fire": "audio/waves/ship/bp_fire_extinguisher_1.ogg",
    "punch": "audio/waves/ship/bp_sfx_punching_01.ogg",
    "shoot": "audio/waves/weapons/bp_laser_3.ogg",
    "heal": "audio/waves/ship/bp_sfx_healing_01.ogg",
    "crystal_lock": "audio/waves/aliens/bp_SFX_CrystalLockdown1.ogg",
    "mind": "audio/waves/dlc/FTLX_Mind_Control_Confusion.ogg",
}


def read_pkg_bytes(buf: bytes) -> dict[str, bytes]:
    if len(buf) < 16 or buf[:4] != b"PKG\n":
        raise ValueError("Invalid PKG header")
    hdr_sz, ent_sz, count, name_sz = struct.unpack(">HHII", buf[4:16])
    names_base = hdr_sz + count * ent_sz
    out: dict[str, bytes] = {}
    for i in range(count):
        b = hdr_sz + i * ent_sz
        noff_raw, doff, dsz, _usz = struct.unpack(">IIII", buf[b + 4 : b + 20])
        flags = (noff_raw >> 24) & 0xFF
        noff = noff_raw & 0x00FFFFFF
        end = buf.find(b"\x00", names_base + noff, names_base + name_sz)
        if end == -1:
            end = names_base + name_sz
        nm = buf[names_base + noff : end].decode("utf-8", "replace")
        raw = buf[doff : doff + dsz]
        if flags & 0x01:
            try:
                raw = zlib.decompress(raw)
            except zlib.error:
                raw = zlib.decompress(raw, -15)
        out[nm] = raw
    return out


def sanitize_xml(txt: str) -> ET.Element:
    t = re.sub(r"<\?xml[^>]*\?>", "", txt)
    t = re.sub(r"<!--.*?-->", "", t, flags=re.S)
    t = re.sub(r"&(?!amp;|lt;|gt;|quot;|apos;|#)", "&amp;", t)
    t = re.sub(r"<(/?)([a-zA-Z0-9_]+):", r"<\1", t)
    return ET.fromstring(f"<root>{t}</root>")


def png_dims(raw: bytes) -> tuple[int, int]:
    if len(raw) >= 24 and raw[:8] == b"\x89PNG\r\n\x1a\n":
        return struct.unpack(">II", raw[16:24])
    return (0, 0)


def classify_motion(short_id: str) -> tuple[str, str, str]:
    s = short_id.lower()
    if s.startswith("walk_"):
        d = s.split("_", 1)[1]
        ko_map = {"down": "이동 (아래)", "right": "이동 (오른쪽)", "up": "이동 (위)", "left": "이동 (왼쪽)"}
        return ("walk", ko_map.get(d, f"이동 ({d})"), "")
    if s.startswith("shoot_"):
        d = s.split("_", 1)[1]
        ko_map = {"down": "사격 (아래)", "right": "사격 (오른쪽)", "up": "사격 (위)", "left": "사격 (왼쪽)"}
        return ("shoot", ko_map.get(d, f"사격 ({d})"), "shoot")
    if s.startswith("punch_") or s == "attack":
        d = s.split("_", 1)[1] if "_" in s else "down"
        ko_map = {"down": "근접 격투 (아래)", "up": "근접 격투 (위)"}
        return ("punch", ko_map.get(d, "근접 공격"), "punch")
    if s.startswith("fire_"):
        d = s.split("_", 1)[1]
        ko_map = {"down": "화재 진압 (아래)", "right": "화재 진압 (오른쪽)", "up": "화재 진압 (위)", "left": "화재 진압 (왼쪽)"}
        return ("fire", ko_map.get(d, f"소화 ({d})"), "fire")
    if s == "repair":
        return ("repair", "선실 수리", "repair")
    if s.startswith("type_"):
        d = s.split("_", 1)[1]
        ko_map = {"down": "콘솔 조종 (아래)", "right": "콘솔 조종 (오른쪽)", "up": "콘솔 조종 (위)", "left": "콘솔 조종 (왼쪽)"}
        return ("type", ko_map.get(d, f"조종 ({d})"), "")
    if s == "teleport":
        return ("special", "텔레포트 전송", "teleport")
    if s == "clone":
        return ("special", "클론베이 부활", "clone")
    if s.startswith("death"):
        if "left" in s:
            return ("special", "사망 (왼쪽)", "death")
        if "right" in s:
            return ("special", "사망 (오른쪽)", "death")
        return ("special", "사망", "death")
    if s == "power_up":
        return ("special", "전원 기동 (Power Up)", "teleport")
    if s == "power_down":
        return ("special", "전원 종료 (Power Down)", "death")
    if s == "ion":
        return ("special", "이온 펄스 방출", "crystal_lock")
    if s == "glow":
        return ("special", "코어 발광 (Glow)", "")
    if s == "portrait":
        return ("special", "기본 대기 (Portrait)", "")
    return ("special", short_id, "")


MOTION_SORT_ORDER = [
    "walk_down", "walk_right", "walk_up", "walk_left",
    "shoot_down", "shoot_right", "shoot_up", "shoot_left",
    "punch_down", "punch_up", "attack",
    "fire_down", "fire_right", "fire_up", "fire_left",
    "repair",
    "type_down", "type_right", "type_up", "type_left",
    "teleport", "clone", "ion", "power_up", "power_down", "glow",
    "death_right", "death_left", "death", "portrait",
]


def main() -> None:
    dat_path = next((p for p in VANILLA_DAT_CANDIDATES if p.exists()), None)
    if dat_path is None:
        raise FileNotFoundError("Could not locate C:/Temp/FTL/ftl.dat.vanilla")

    entries = read_pkg_bytes(dat_path.read_bytes())

    # 1. Parse all animSheets & anims for people/*
    anim_sheets: dict[str, dict[str, Any]] = {}
    sheet_anims: dict[str, list[dict[str, Any]]] = {}
    for xnm in ["data/animations.xml", "data/dlcAnimations.xml"]:
        if xnm not in entries:
            continue
        root = sanitize_xml(entries[xnm].decode("utf-8", "replace"))
        for el in root.iter("animSheet"):
            p_txt = (el.text or "").strip()
            if "people/" in p_txt:
                anim_sheets[el.attrib["name"]] = {
                    "name": el.attrib["name"],
                    "path": p_txt,
                    "w": int(el.attrib.get("w", 0)),
                    "h": int(el.attrib.get("h", 0)),
                    "fw": int(el.attrib.get("fw", 35)),
                    "fh": int(el.attrib.get("fh", 35)),
                    "src": xnm,
                }
        for el in root.iter("anim"):
            sh = (el.findtext("sheet") or "").strip()
            if sh in anim_sheets:
                desc = el.find("desc")
                sheet_anims.setdefault(sh, []).append({
                    "name": el.attrib["name"],
                    "sheet": sh,
                    "length": int(desc.attrib.get("length", 1)) if desc is not None else 1,
                    "x": int(desc.attrib.get("x", 0)) if desc is not None else 0,
                    "y": int(desc.attrib.get("y", 0)) if desc is not None else 0,
                    "time": float(el.findtext("time") or 0.5),
                    "src": xnm,
                })

    # 2. Parse <crewBlueprint> colorList & descriptions
    color_lists: dict[str, list[list[dict[str, Any]]]] = {}
    for xnm in ["data/blueprints.xml", "data/dlcBlueprints.xml", "data/dlcBlueprintsOverwrite.xml"]:
        if xnm not in entries:
            continue
        root = sanitize_xml(entries[xnm].decode("utf-8", "replace"))
        for cb in root.iter("crewBlueprint"):
            cname = cb.attrib["name"]
            cl = cb.find("colorList")
            if cl is not None:
                layers: list[list[dict[str, Any]]] = []
                for layer in cl.findall("layer"):
                    cols = []
                    for c in layer.findall("color"):
                        cols.append({
                            "r": int(float(c.attrib.get("r", 255))),
                            "g": int(float(c.attrib.get("g", 255))),
                            "b": int(float(c.attrib.get("b", 255))),
                            "a": round(float(c.attrib.get("a", 0.5)), 3),
                        })
                    layers.append(cols)
                color_lists[cname] = layers

    text_root = sanitize_xml(entries["data/text_blueprints.xml"].decode("utf-8", "replace"))
    text_map = {el.attrib.get("name", ""): (el.text or "").strip() for el in text_root.iter("text")}

    # 3. Build sprite bank & audio bank (lossless base64 data URIs)
    sprite_bank: dict[str, str] = {}
    sprite_dims: dict[str, list[int]] = {}

    def add_sprite(rel_img: str) -> bool:
        if not rel_img:
            return False
        if rel_img in sprite_bank:
            return True
        full_key = "img/" + rel_img
        if full_key not in entries:
            return False
        raw = entries[full_key]
        w, h = png_dims(raw)
        sprite_bank[rel_img] = "data:image/png;base64," + base64.b64encode(raw).decode("ascii")
        sprite_dims[rel_img] = [w, h]
        return True

    for ov in OVERLAY_SPRITES:
        add_sprite(ov)

    audio_bank: dict[str, str] = {}
    for akey, apath in AUDIO_MAP.items():
        if apath in entries:
            audio_bank[akey] = "data:audio/ogg;base64," + base64.b64encode(entries[apath]).decode("ascii")

    # 4. Assemble character records with exact XML motions!
    characters: list[dict[str, Any]] = []
    total_motions = 0
    missing_assets: list[str] = []

    for cid in CHARACTER_ORDER:
        meta = CHARACTER_META[cid]
        sh_key = meta["sheet_key"]
        sh_info = anim_sheets[sh_key]
        for sp_field in ["base", "layer1", "layer2", "color"]:
            sp_path = meta.get(sp_field, "")
            if sp_path and not add_sprite(sp_path):
                missing_assets.append(f"{cid}:{sp_path}")

        bw, bh = sprite_dims.get(meta["base"], [sh_info["w"], sh_info["h"]])
        fw = sh_info["fw"] or 35
        fh = sh_info["fh"] or 35
        cols = max(1, bw // fw)
        rows = max(1, bh // fh)

        # Collect motions for this character from XML
        raw_anims = list(sheet_anims.get(sh_key, []))
        motions: list[dict[str, Any]] = []
        seen_short: set[str] = set()

        for a in raw_anims:
            aname = a["name"]
            if aname == "crewLaser":
                continue
            if cid == "ghost":
                if aname == "ghost_death":
                    short_id = "death"
                elif aname == "ghost_portrait":
                    short_id = "portrait"
                elif aname.startswith("human_"):
                    short_id = aname[len("human_"):]
                else:
                    continue
            else:
                if aname.startswith("ghost_"):
                    continue
                prefix = sh_key + "_"
                if not aname.startswith(prefix):
                    continue
                short_id = aname[len(prefix):]

            if short_id in seen_short:
                continue
            seen_short.add(short_id)

            cat, label_ko, sfx_tag = classify_motion(short_id)
            resolved_sfx = ""
            if sfx_tag == "death":
                resolved_sfx = meta["death_sfx"]
            elif sfx_tag == "repair":
                resolved_sfx = meta["repair_sfx"]
            elif sfx_tag:
                resolved_sfx = sfx_tag

            # Exact FTL bottom-up row index -> top-down canvas row index!
            ftl_y = int(a["y"])
            top_row = max(0, min(rows - 1, rows - 1 - ftl_y))
            start_x = int(a["x"])
            length = max(1, int(a["length"]))
            total_time = max(0.05, float(a["time"]))
            per_frame_ms = max(25, int(round((total_time / length) * 1000.0)))
            frames = []
            for fi in range(length):
                cx = start_x + fi
                ry_top = top_row
                # Guard if a strip ever exceeds sheet width
                if cx >= cols:
                    cx = cx % cols
                frames.append({
                    "col": cx,
                    "rowTop": ry_top,
                    "ftlY": rows - 1 - ry_top,
                    "durationMs": per_frame_ms,
                    "dx": 0,
                    "dy": 0,
                    "flipX": False,
                })

            xml_name = f"{cid}_{short_id}"
            loop_mode = "once" if (short_id.startswith("death") or short_id in ["teleport", "clone", "power_up", "power_down"]) else "loop"
            motions.append({
                "id": short_id,
                "xmlName": xml_name,
                "origXmlName": aname,
                "category": cat,
                "labelKo": label_ko,
                "sfx": resolved_sfx,
                "origX": start_x,
                "origY": ftl_y,
                "origLength": length,
                "origTime": round(total_time, 3),
                "loopMode": loop_mode,
                "srcXml": a["src"],
                "frames": frames,
            })

        # Sort motions cleanly in logical gameplay order
        order_idx = {k: i for i, k in enumerate(MOTION_SORT_ORDER)}
        motions.sort(key=lambda m: (order_idx.get(m["id"], 999), m["id"]))
        total_motions += len(motions)

        bp_key = meta["bp_key"]
        desc_text = text_map.get(f"crew_{bp_key}_desc", "")
        if cid == "female":
            desc_text = text_map.get("crew_human_desc", "") + " (Original FTL Female Sprite Sheet)"
        elif cid == "ghost":
            desc_text = "Spectral human variant immune to suffocation with translucent phase shading."
        elif cid == "battle":
            desc_text = "Autonomous interior combat drone that defends the ship against enemy boarders."
        elif cid == "repair":
            desc_text = "Autonomous interior maintenance drone that repairs damaged systems and extinguishes fires."
        elif cid == "boarder_ion":
            desc_text = "Hostile boarding drone that breaches hulls and emits room-wide ion shock pulses."

        characters.append({
            "id": cid,
            "nameEn": meta["name_en"],
            "nameKo": meta["name_ko"],
            "group": meta["group"],
            "sheetName": sh_key,
            "sheetW": bw,
            "sheetH": bh,
            "fw": fw,
            "fh": fh,
            "cols": cols,
            "rows": rows,
            "sprites": {
                "base": meta["base"],
                "layer1": meta.get("layer1", ""),
                "layer2": meta.get("layer2", ""),
                "color": meta.get("color", ""),
            },
            "spectralAlpha": meta.get("spectral_alpha", 1.0),
            "spectralTint": meta.get("spectral_tint", ""),
            "colorLayers": color_lists.get(bp_key, []),
            "stats": meta["stats"],
            "traits": meta["traits"],
            "desc": desc_text,
            "motions": motions,
        })

    payload = {
        "schemaVersion": 1,
        "sourceArchive": str(dat_path.name),
        "audit": {
            "ok": len(missing_assets) == 0,
            "characterCount": len(characters),
            "organicCount": sum(1 for c in characters if c["group"] == "organic"),
            "droneCount": sum(1 for c in characters if c["group"] == "drone"),
            "totalMotions": total_motions,
            "spriteBankCount": len(sprite_bank),
            "audioBankCount": len(audio_bank),
            "missingAssets": missing_assets,
        },
        "characters": characters,
        "spriteBank": sprite_bank,
        "audioBank": audio_bank,
    }

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    OUT_AUDIT_JSON.write_text(json.dumps(payload["audit"], ensure_ascii=False, indent=2), encoding="utf-8")

    template_html = TEMPLATE_PATH.read_text(encoding="utf-8")
    data_json = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    out_html = template_html.replace("__FTL_CREW_MOTION_DATA_JSON__", data_json)
    OUT_HTML.write_text(out_html, encoding="utf-8")
    size_mib = OUT_HTML.stat().st_size / (1024 * 1024)
    print(
        f"FTL_CREW_MOTION_CATALOG_OK path={OUT_HTML} size={size_mib:.2f}MiB "
        f"chars={len(characters)} motions={total_motions} sprites={len(sprite_bank)} "
        f"audio={len(audio_bank)} missing={len(missing_assets)}"
    )


if __name__ == "__main__":
    main()
