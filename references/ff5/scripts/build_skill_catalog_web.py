#!/usr/bin/env python3
"""Build a static JavaScript web preview for FF5 Pixel Remaster Magic, Skills & Job Abilities.

Reads extracted local data from artifacts/ff5/{data,assets}/ and outputs a self-contained
static site into artifacts/ff5/skill-preview/ (ignored by git) using frontend templates from
docs/game-research/ff5/skill-preview/.
"""

from __future__ import annotations

import argparse
import collections
import csv
import json
import re
import shutil
from pathlib import Path
from typing import Dict, List, Set, Tuple

ATTR_META = {
    0: {"id": 0, "ko": "무속성", "en": "None", "code": "none"},
    1: {"id": 1, "ko": "화염", "en": "Fire", "code": "fire"},
    2: {"id": 2, "ko": "냉기", "en": "Ice", "code": "ice"},
    3: {"id": 3, "ko": "번개", "en": "Lightning", "code": "thunder"},
    4: {"id": 4, "ko": "대지", "en": "Earth", "code": "earth"},
    5: {"id": 5, "ko": "수", "en": "Water", "code": "water"},
    6: {"id": 6, "ko": "독", "en": "Poison", "code": "poison"},
    7: {"id": 7, "ko": "성", "en": "Holy", "code": "holy"},
    8: {"id": 8, "ko": "바람", "en": "Wind", "code": "wind"},
}

RANGE_META = {
    0: ("없음", "None"),
    1: ("단일", "Single"),
    2: ("전체", "All"),
    3: ("적 단일", "One Enemy"),
    4: ("적 전체", "All Enemies"),
    5: ("적 단일/전체", "Enemy 1/All"),
    6: ("아군 단일", "One Ally"),
    7: ("아군 단일/전체", "Ally 1/All"),
    8: ("아군 전체", "All Allies"),
    9: ("자신", "Self"),
    10: ("피아 전체", "Everyone"),
    11: ("랜덤", "Random"),
}

ICON_TAG_RE = re.compile(r"<IC_[A-Z0-9_]+>")


def clean_text(s: str) -> str:
    if not s or s == "None":
        return ""
    return ICON_TAG_RE.sub("", s).replace("\\n", " ").strip()


def load_messages(path: Path) -> Dict[str, str]:
    out: Dict[str, str] = {}
    if not path.exists():
        return out
    for ln in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        if "\t" in ln:
            k, v = ln.split("\t", 1)
            out[k.strip()] = v.strip()
    return out


def load_csv(path: Path) -> List[Dict[str, str]]:
    with path.open(encoding="utf-8") as fp:
        return list(csv.DictReader(fp))


def build_catalog(data_root: Path, assets_root: Path, frontend_src: Path, out_dir: Path) -> Dict[str, int]:
    master = data_root / "master"
    msg = data_root / "message"
    ai_dir = data_root / "monster_ai"

    ko = load_messages(msg / "system_ko.txt")
    en = load_messages(msg / "system_en.txt")

    jobs_csv = load_csv(master / "job.csv")
    exp_csv = load_csv(master / "exp_table.csv")
    learn_csv = load_csv(master / "learning.csv")
    content_csv = load_csv(master / "content.csv")
    cmd_csv = load_csv(master / "command.csv")
    abil_csv = load_csv(master / "ability.csv")
    cond_csv = load_csv(master / "condition.csv")
    cond_grp_csv = load_csv(master / "condition_group.csv")
    attr_grp_csv = load_csv(master / "attribute_group.csv")
    char_asset_csv = load_csv(master / "character_asset.csv")
    mon_csv = load_csv(master / "monster.csv")
    mon_asset_csv = load_csv(master / "monster_asset.csv")
    mon_ai_csv = load_csv(master / "monster_ai_script.csv")
    mon_party_csv = load_csv(master / "monster_party.csv")

    content_by_id = {r["id"]: r for r in content_csv}
    content_by_ab = {r["type_value"]: r for r in content_csv if r["type_id"] == "4"}
    cmd_by_id = {r["id"]: r for r in cmd_csv}
    abil_by_id = {r["id"]: r for r in abil_csv}

    # Condition lookup
    cond_name_by_id: Dict[str, Tuple[str, str]] = {}
    for c in cond_csv:
        mk = c.get("mes_id_name", "")
        nk = clean_text(ko.get(mk, ""))
        ne = clean_text(en.get(mk, ""))
        if nk:
            cond_name_by_id[c["id"]] = (nk, ne)

    conds_by_group: Dict[str, List[Dict[str, str]]] = collections.defaultdict(list)
    for cg in cond_grp_csv:
        cid = cg["condition_id"]
        if cid in cond_name_by_id:
            nk, ne = cond_name_by_id[cid]
            item = {"id": int(cid), "ko": nk, "en": ne}
            if item not in conds_by_group[cg["group_id"]]:
                conds_by_group[cg["group_id"]].append(item)

    # Cross-join monster AI scripts -> ability_id -> list of monster names (for Blue Magic & enemy skills)
    ai_script_by_id = {r["id"]: r["script_name"] for r in mon_ai_csv}
    script_to_monsters: Dict[str, List[Tuple[str, str]]] = collections.defaultdict(list)
    for mr in mon_csv:
        sname = ai_script_by_id.get(mr["script_id"])
        if not sname:
            continue
        nk = clean_text(ko.get(mr["mes_id_name"], ""))
        ne = clean_text(en.get(mr["mes_id_name"], ""))
        if nk and (nk, ne) not in script_to_monsters[sname]:
            script_to_monsters[sname].append((nk, ne))

    ability_to_monsters: Dict[int, List[Dict[str, str]]] = collections.defaultdict(list)
    seen_ab_mon: Set[Tuple[int, str]] = set()
    if ai_dir.exists():
        for jf in sorted(ai_dir.glob("*.json")):
            sname = jf.stem
            mons = script_to_monsters.get(sname)
            if not mons:
                continue
            try:
                jd = json.loads(jf.read_text(encoding="utf-8", errors="ignore"))
            except Exception:
                continue
            used_ab_ids: Set[int] = set()
            for ins in jd.get("Mnemonics", []):
                mn = ins.get("mnemonic", "")
                if any(k in mn for k in ("Act", "Counter", "FinalAttack")):
                    for v in ins.get("operands", {}).get("iValues", []):
                        if isinstance(v, int) and str(v) in abil_by_id:
                            used_ab_ids.add(v)
            for aid in used_ab_ids:
                for nk, ne in mons[:4]:
                    if (aid, nk) not in seen_ab_mon and len(ability_to_monsters[aid]) < 12:
                        seen_ab_mon.add((aid, nk))
                        ability_to_monsters[aid].append({"ko": nk, "en": ne})

    # Copy Bartz (character_id=1) 22 job sprites (Default_00, SkillReady_00, SkillReady_01, Win_00)
    sprites_out = out_dir / "sprites" / "jobs"
    sprites_out.mkdir(parents=True, exist_ok=True)
    job_sprite_asset: Dict[str, str] = {}
    for r in char_asset_csv:
        if r["character_id"] == "1" and r["asset_type"] == "1":
            job_sprite_asset[r["job_id"]] = r["asset_name"]

    bc_root = assets_root / "sprites" / "battle_char"
    abp_by_job: Dict[str, List[Tuple[int, int]]] = collections.defaultdict(list)
    for r in exp_csv:
        if r["type_id"] == "101":
            abp_by_job[r["group_id"]].append((int(r["lv"]), int(r["total_exp"])))
    for jid in abp_by_job:
        abp_by_job[jid].sort()

    # Build jobs list
    jobs_out = []
    job_name_map: Dict[int, Dict[str, str]] = {}
    job_sprites_copied = 0
    for j in jobs_csv:
        jid = int(j["id"])
        j_ko = clean_text(ko.get(j["mes_id_name"], j["mes_id_name"]))
        j_en = clean_text(en.get(j["mes_id_name"], j["mes_id_name"]))
        j_desc_ko = clean_text(ko.get(j["mes_id_description"], ""))
        j_desc_en = clean_text(en.get(j["mes_id_description"], ""))
        asset_name = job_sprite_asset.get(j["id"], "")
        sprite_paths: Dict[str, str] = {}
        if asset_name and (bc_root / asset_name).exists():
            for pose in ("Default_00", "Ready_00", "SkillReady_00", "SkillReady_01", "LeftAttack_00", "LeftAttack_01", "Damage_00", "Win_00"):
                src = bc_root / asset_name / f"{pose}.png"
                if src.exists():
                    dst_name = f"j{jid:02d}_{pose}.png"
                    shutil.copy2(src, sprites_out / dst_name)
                    sprite_paths[pose] = f"sprites/jobs/{dst_name}"
                    job_sprites_copied += 1

        abps = abp_by_job.get(j["id"], [])
        max_abp = abps[-1][1] if abps else 0
        cmds = []
        for k in range(1, 6):
            cid = j[f"change_command_{k}"]
            if cid != "0" and cid in cmd_by_id:
                cmk = cmd_by_id[cid]["mes_id_name"]
                cmds.append({"id": int(cid), "ko": clean_text(ko.get(cmk, cid)), "en": clean_text(en.get(cmk, cid))})
        job_name_map[jid] = {"ko": j_ko, "en": j_en, "sprite": sprite_paths.get("Default_00", "")}
        jobs_out.append(
            {
                "id": jid,
                "ko": j_ko,
                "en": j_en,
                "desc_ko": j_desc_ko,
                "desc_en": j_desc_en,
                "str": int(j["strength"]),
                "vit": int(j["vitality"]),
                "agi": int(j["agility"]),
                "mag": int(j["magic"]),
                "max_abp": max_abp,
                "commands": cmds,
                "sprites": sprite_paths,
            }
        )

    # Category classification for abilities
    def classify_ability(a: Dict[str, str]) -> Tuple[str, str, int]:
        aid = int(a["id"])
        tid = int(a["type_id"])
        if 90 <= aid <= 107 and tid == 502:
            return ("spellblade", "마법검", 20)
        if 108 <= aid <= 125 and tid == 1:
            return ("white", "백마법", 5)
        if 126 <= aid <= 143 and tid == 2:
            return ("black", "흑마법", 6)
        if 144 <= aid <= 161 and tid == 501:
            return ("time", "시공마법", 16)
        if 162 <= aid <= 176 and tid == 9:
            return ("summon", "소환마법", 13)
        if 177 <= aid <= 194 and tid == 9:
            return ("summon_act", "소환 발동기", 13)
        if 195 <= aid <= 202 and tid == 11:
            return ("song", "노래", 12)
        if 552 <= aid <= 556 and tid == 514:
            return ("dance", "춤추기", 18)
        if 214 <= aid <= 272 and tid == 505:
            return ("mix", "조합", 17)
        if 383 <= aid <= 412 and tid == 504:
            return ("blue", "청마법", 19)
        if aid <= 89:
            return ("job_tech", "특기·패시브", 0)
        return ("enemy", "적·특수 기술", 0)

    # Summon spell (162..176) -> linked execution ability info (177..194)
    entries: List[Dict[str, object]] = []
    seen_player_keys: Set[Tuple[str, str]] = set()

    # 1. All named abilities from ability.csv (excluding duplicate enemy copies of player spells)
    for a in abil_csv:
        aid = int(a["id"])
        c = content_by_ab.get(a["id"])
        if not c:
            continue
        n_ko = clean_text(ko.get(c["mes_id_name"], ""))
        n_en = clean_text(en.get(c["mes_id_name"], ""))
        if not n_ko:
            continue
        d_ko = clean_text(ko.get(c["mes_id_description"], ""))
        d_en = clean_text(en.get(c["mes_id_description"], ""))
        cat_code, cat_ko, default_job_id = classify_ability(a)
        if cat_code == "job_tech":
            # Job abilities are added with exact ABP / Job level metadata below
            continue
        if cat_code == "enemy":
            # Deduplicate identical enemy variants by (name_ko, mp, power, attr)
            dedup_key = (n_ko, f"{a['use_value']}:{a['standard_value']}:{a['attribute_id']}")
            if dedup_key in seen_player_keys:
                continue
            seen_player_keys.add(dedup_key)

        attr_id = int(a["attribute_id"])
        rng_id = int(a["battle_renge_id"] or a["renge_id"] or 0)
        rng_ko, rng_en = RANGE_META.get(rng_id, (f"범위#{rng_id}", f"Range#{rng_id}"))
        entry = {
            "uid": f"ab_{aid}",
            "id": aid,
            "kind": "ability",
            "category": cat_code,
            "category_ko": cat_ko,
            "ko": n_ko,
            "en": n_en or n_ko,
            "desc_ko": d_ko,
            "desc_en": d_en,
            "lv": int(a["ability_lv"]),
            "mp": int(a["use_value"]),
            "power": int(a["standard_value"]),
            "accuracy": int(a["accuracy_rate"]),
            "hits": int(a["attack_count"]),
            "wait": int(a["ability_wait"]),
            "buy": int(a["buy"]),
            "attr": ATTR_META.get(attr_id, ATTR_META[0]),
            "range_ko": rng_ko,
            "range_en": rng_en,
            "pierce_reflect": a["invalid_reflection"] == "1",
            "boss_immune": a["invalid_boss"] == "1",
            "system_id": int(a["system_id"]),
            "type_id": int(a["type_id"]),
            "process_prog": a.get("process_prog", "None"),
            "data_a": int(a.get("data_a") or 0),
            "data_b": int(a.get("data_b") or 0),
            "data_c": int(a.get("data_c") or 0),
            "job_id": default_job_id,
            "abp": 0,
            "abp_total": 0,
            "is_passive": False,
            "conditions": conds_by_group.get(a["condition_group_id"], []),
            "monsters": ability_to_monsters.get(aid, []),
        }
        entries.append(entry)

    # 2. All 100 Job-Learned Abilities (learning.csv x exp_table.csv x content.csv)
    learn_by_job: Dict[str, List[Dict[str, str]]] = collections.defaultdict(list)
    for lr in learn_csv:
        learn_by_job[lr["job_id"]].append(lr)

    for j in jobs_csv:
        jid_s = j["id"]
        jid = int(jid_s)
        abp_map = {lv: tot for lv, tot in abp_by_job.get(jid_s, [])}
        prev_tot = 0
        for lr in sorted(learn_by_job.get(jid_s, []), key=lambda x: int(x["value1"])):
            jlv = int(lr["value1"])
            tot_abp = abp_map.get(jlv, 0)
            step_abp = tot_abp - prev_tot
            prev_tot = tot_abp
            cid = lr["content_id"]
            crow = content_by_id.get(cid, {})
            ctype = crow.get("type_id", "")
            tval = crow.get("type_value", "")
            n_ko = clean_text(ko.get(crow.get("mes_id_name", ""), cid))
            n_en = clean_text(en.get(crow.get("mes_id_name", ""), cid))
            d_ko = clean_text(ko.get(crow.get("mes_id_description", ""), ""))
            d_en = clean_text(en.get(crow.get("mes_id_description", ""), ""))
            is_passive = ctype == "4"
            # Check linked ability/command stats
            linked_ab = None
            if ctype == "4" and tval in abil_by_id:
                linked_ab = abil_by_id[tval]
            elif ctype == "7" and tval in cmd_by_id:
                ab_ref = cmd_by_id[tval].get("ability_id", "0")
                if ab_ref != "0" and ab_ref in abil_by_id:
                    linked_ab = abil_by_id[ab_ref]
                if not d_ko:
                    d_ko = clean_text(ko.get(cmd_by_id[tval].get("mes_id_description", ""), ""))
                    d_en = clean_text(en.get(cmd_by_id[tval].get("mes_id_description", ""), ""))

            attr_id = int(linked_ab["attribute_id"]) if linked_ab else 0
            entries.append(
                {
                    "uid": f"job_{jid}_lv{jlv}",
                    "id": int(cid),
                    "kind": "job_ability",
                    "category": "job_ability",
                    "category_ko": "패시브 어빌리티" if is_passive else "커맨드 어빌리티",
                    "ko": n_ko,
                    "en": n_en or n_ko,
                    "desc_ko": d_ko,
                    "desc_en": d_en,
                    "lv": jlv,
                    "mp": int(linked_ab["use_value"]) if linked_ab else 0,
                    "power": int(linked_ab["standard_value"]) if linked_ab else 0,
                    "accuracy": int(linked_ab["accuracy_rate"]) if linked_ab else 0,
                    "hits": int(linked_ab["attack_count"]) if linked_ab else 0,
                    "wait": int(linked_ab["ability_wait"]) if linked_ab else 0,
                    "buy": 0,
                    "attr": ATTR_META.get(attr_id, ATTR_META[0]),
                    "range_ko": "상시/패시브" if is_passive else "커맨드",
                    "range_en": "Passive" if is_passive else "Command",
                    "pierce_reflect": (linked_ab["invalid_reflection"] == "1") if linked_ab else False,
                    "boss_immune": (linked_ab["invalid_boss"] == "1") if linked_ab else False,
                    "system_id": int(linked_ab["system_id"]) if linked_ab else 0,
                    "type_id": int(linked_ab["type_id"]) if linked_ab else 0,
                    "process_prog": linked_ab.get("process_prog", "None") if linked_ab else "None",
                    "data_a": int(linked_ab.get("data_a") or 0) if linked_ab else 0,
                    "data_b": int(linked_ab.get("data_b") or 0) if linked_ab else 0,
                    "data_c": int(linked_ab.get("data_c") or 0) if linked_ab else 0,
                    "job_id": jid,
                    "abp": step_abp,
                    "abp_total": tot_abp,
                    "is_passive": is_passive,
                    "conditions": conds_by_group.get(linked_ab["condition_group_id"], []) if linked_ab else [],
                    "monsters": [],
                }
            )

    # Bundle battle simulation sprites (backgrounds, iconic monsters, party members, weapon)
    bg_out = out_dir / "sprites" / "bg"
    bg_out.mkdir(parents=True, exist_ok=True)
    sim_bgs = []
    bg_presets = [
        ("BG_FF5_01.png", "초원 (Plains)"),
        ("BG_FF5_03.png", "사막 (Desert)"),
        ("BG_FF5_05.png", "동굴/던전 (Cavern)"),
        ("BG_FF5_15.png", "성채/탑 (Castle)"),
        ("BG_FF5_21.png", "빅 브릿지 (Big Bridge)"),
        ("BG_FF5_31.png", "차원의 틈 (Interdimensional Rift)"),
    ]
    for fname, label in bg_presets:
        src = assets_root / "battle_bg" / fname
        if src.exists():
            shutil.copy2(src, bg_out / fname)
            sim_bgs.append({"id": fname.replace(".png", ""), "label": label, "src": f"sprites/bg/{fname}"})

    # Copy party companion poses (p002 Lenna WhiteMage j05, p003 Galuf Knight j07, p004 Faris BlackMage j06)
    party_out = out_dir / "sprites" / "party"
    party_out.mkdir(parents=True, exist_ok=True)
    sim_party = []
    party_presets = [
        ("p001", "바츠", "j00"),
        ("p002", "레나", "j05"),
        ("p003", "가라프", "j07"),
        ("p004", "파리스", "j06"),
    ]
    for pid, pname, jcode in party_presets:
        pdir = bc_root / f"bc_ff5_{pid}_{jcode}"
        if not pdir.exists():
            pdir = bc_root / f"bc_ff5_{pid}_j00"
        poses: Dict[str, str] = {}
        if pdir.exists():
            for pose in ("Default_00", "Ready_00", "SkillReady_00", "SkillReady_01", "LeftAttack_00", "LeftAttack_01", "Damage_00", "Win_00"):
                src = pdir / f"{pose}.png"
                if src.exists():
                    dst_nm = f"{pid}_{pose}.png"
                    shutil.copy2(src, party_out / dst_nm)
                    poses[pose] = f"sprites/party/{dst_nm}"
        sim_party.append({"id": pid, "name": pname, "poses": poses})

    # Copy iconic monsters with real attribute resistances, stats, ABP, and sc_ai_*.json scripts
    attr_resist_by_grp: Dict[str, Dict[int, int]] = collections.defaultdict(dict)
    for r in attr_grp_csv:
        attr_resist_by_grp[r["group_id"]][int(r["attribute_id"])] = int(r["type_id"])

    abp_by_mon: Dict[int, int] = {}
    for mp in mon_party_csv:
        ap = int(mp.get("get_ap") or 0)
        m1 = int(mp.get("monster1") or 0)
        if m1 and (m1 not in abp_by_mon or ap > abp_by_mon[m1]):
            abp_by_mon[m1] = ap

    mon_out = out_dir / "sprites" / "monsters"
    mon_out.mkdir(parents=True, exist_ok=True)
    mon_asset_map = {r["id"]: f"{r['group_name']}_{r['asset_name']}".lower() for r in mon_asset_csv}
    mn_dir = assets_root / "sprites" / "monster_battle"
    if not mn_dir.exists():
        mn_dir = assets_root / "minimap"
    mn_png_index = {f.stem.lower(): f for f in mn_dir.glob("*.png")}
    mt_png_index = {f.stem.lower(): f for f in (assets_root / "sprites" / "monster").glob("*.png")}
    mon_by_id = {int(r["id"]): r for r in mon_csv}
    sim_monsters = []
    for mid, count, default_bg in [
        (1, 3, "BG_FF5_01"),
        (217, 1, "BG_FF5_21"),
        (357, 1, "BG_FF5_15"),
        (254, 1, "BG_FF5_31"),
        (385, 1, "BG_FF5_31"),
        (12, 1, "BG_FF5_05"),
    ]:
        mr = mon_by_id.get(mid)
        if not mr:
            continue
        key = mon_asset_map.get(mr["monster_asset_id"], "")
        src_file = mn_png_index.get(key) or mt_png_index.get(key.replace("mn_", "mt_") + "_thumbnail")
        src_rel = ""
        if src_file and src_file.exists():
            dst_nm = f"mon_{mid}_{src_file.name}"
            shutil.copy2(src_file, mon_out / dst_nm)
            src_rel = f"sprites/monsters/{dst_nm}"
        ai_name = ai_script_by_id.get(mr["script_id"], "")
        ai_json = None
        if ai_name and (ai_dir / f"{ai_name}.json").exists():
            try:
                ai_json = json.loads((ai_dir / f"{ai_name}.json").read_text(encoding="utf-8", errors="ignore"))
            except Exception:
                ai_json = None
        sim_monsters.append(
            {
                "id": mid,
                "ko": clean_text(ko.get(mr["mes_id_name"], str(mid))),
                "en": clean_text(en.get(mr["mes_id_name"], str(mid))),
                "lv": int(mr["lv"]),
                "hp": int(mr["hp"]),
                "mp": int(mr["mp"]),
                "exp": int(mr["exp"]),
                "abp": abp_by_mon.get(mid, 5),
                "str": int(mr["strength"] or 30),
                "agi": int(mr["agility"] or 25),
                "mag": int(mr["magic"] or 25),
                "weight": int(mr["weight"] or 0),
                "defense": int(mr["defense"]),
                "mdef": int(mr["ability_defense"]),
                "is_boss": mr["boss"] == "1" or int(mr["hp"]) >= 10000,
                "attr_resist": attr_resist_by_grp.get(mr["resistance_attribute"], {}),
                "count": count,
                "default_bg": default_bg,
                "src": src_rel,
                "ai_name": ai_name,
                "ai_script": ai_json,
            }
        )

    # Copy real FF5 effect textures (PNGs from effects_textures) for authentic additive FX rendering
    fx_out = out_dir / "sprites" / "fx"
    fx_out.mkdir(parents=True, exist_ok=True)
    ef_tex_dir = assets_root / "effects" / "effects_textures"
    fx_presets = {
        "fire": "EF_Fire01_SA.png",
        "explosion": "EF_Explosion02_SA.png",
        "ice": "EF_Crystal00_KA.png",
        "thunder": "EF_Thunder00_ST.png",
        "holy": "EF_Light07_SA.png",
        "flash": "EF_Flash01_SA.png",
        "slash": "EF_Slash00_ST.png",
        "star": "EF_Star00_ST.png",
        "ring": "EF_Ring00_ST.png",
        "water": "EF_Water01_SA.png",
        "bubble": "EF_Bubble03_AK.png",
        "wind": "EF_Wind00_KN.png",
        "crack": "EF_Crack01_SA.png",
    }
    sim_fx: Dict[str, str] = {}
    for fk, fname in fx_presets.items():
        src = ef_tex_dir / fname
        if src.exists():
            shutil.copy2(src, fx_out / fname)
            sim_fx[fk] = f"sprites/fx/{fname}"

    # Copy sword weapon sprite
    sword_rel = ""
    sword_src = assets_root / "sprites" / "weapon" / "wp_ff5_sw00_c00" / "Default_00.png"
    if sword_src.exists():
        shutil.copy2(sword_src, out_dir / "sprites" / "weapon_sword.png")
        sword_rel = "sprites/weapon_sword.png"

    # Category summary counts
    cat_counts = collections.Counter(e["category"] for e in entries)

    catalog = {
        "meta": {
            "title": "FINAL FANTASY V Pixel Remaster — 마법·스킬·어빌리티 실측 일람표",
            "source": "FINAL-FANTASY-V-PIXEL-REMASTER-APK-1.0.2 (Unity 2019.4 / master_assets_all)",
            "total_entries": len(entries),
            "total_jobs": len(jobs_out),
            "category_counts": dict(cat_counts),
        },
        "battle_sim": {
            "backgrounds": sim_bgs,
            "party": sim_party,
            "monsters": sim_monsters,
            "fx_sprites": sim_fx,
            "sword_sprite": sword_rel,
        },
        "attributes": list(ATTR_META.values()),
        "jobs": jobs_out,
        "entries": entries,
    }

    data_out = out_dir / "data"
    data_out.mkdir(parents=True, exist_ok=True)
    (data_out / "catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Copy frontend static files
    for fname in ("index.html", "styles.css", "app.js", "ff5-battle-engine.js", "battle-sim.js"):
        src = frontend_src / fname
        if src.exists():
            shutil.copy2(src, out_dir / fname)

    return {
        "entries": len(entries),
        "jobs": len(jobs_out),
        "job_sprites": job_sprites_copied,
        "sim_bgs": len(sim_bgs),
        "sim_monsters": len(sim_monsters),
        "sim_fx": len(sim_fx),
        "categories": dict(cat_counts),
    }


def main() -> None:
    repo_root = Path(__file__).resolve().parents[3]
    parser = argparse.ArgumentParser(description="Build FF5 Magic & Skill Catalog web preview")
    parser.add_argument("--data", default=str(repo_root / "artifacts" / "ff5" / "data"))
    parser.add_argument("--assets", default=str(repo_root / "artifacts" / "ff5" / "assets"))
    parser.add_argument("--frontend", default=str(repo_root / "docs" / "game-research" / "ff5" / "skill-preview"))
    parser.add_argument("--out", default=str(repo_root / "artifacts" / "ff5" / "skill-preview"))
    args = parser.parse_args()

    stats = build_catalog(Path(args.data), Path(args.assets), Path(args.frontend), Path(args.out))
    print("[web-build] Built FF5 skill catalog preview:", json.dumps(stats, ensure_ascii=False))


if __name__ == "__main__":
    main()
