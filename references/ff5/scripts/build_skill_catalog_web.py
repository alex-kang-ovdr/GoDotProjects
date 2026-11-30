#!/usr/bin/env python3
"""Build a static JavaScript web preview for FF5 Pixel Remaster Magic, Skills & Job Abilities.

Reads extracted local data from artifacts/ff5/{data,assets}/ and outputs a self-contained
static site into artifacts/ff5/skill-preview/ (ignored by git) using frontend templates from
docs/game-research/ff5/skill-preview/.

Phase 10 Authentic Battle Simulator Bundler:
  - 604 Magic / Skill / Job Ability entries + 22 Jobs
  - 4-Party (Bartz, Lenna, Galuf, Faris) x 22-Job battle sprites (bc_ff5_p001..p004)
  - 12 Representative Weapons with real weapon.csv stats, battle_extra_data.json weapon_prog,
    elemental boosts, on-hit procs, and wp_ff5_* PNG sprites
  - 15 Iconic FF5 Encounters (including Neo Exdeath 4-part, Necrophobe + 4 Barriers,
    Castle Bal Objet d'Art x5, Liquid Flame 3-form, Gilgamesh Big Bridge & Excalipoor,
    Omega, Shinryu, Exdeath, Byblos, Atomos, Gogo, Twintania, Magic Pot, Goblin x3)
  - Real sc_ai_*.json scripts, resolved Korean boss battle messages (*_ko.txt), and
    all enemy abilities referenced by bundled AI scripts
"""

from __future__ import annotations

import argparse
import array
import collections
import csv
import json
import re
import shutil
import wave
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
    for ln in path.read_text(encoding="utf-8-sig", errors="ignore").splitlines():
        if "\t" in ln:
            k, v = ln.split("\t", 1)
            out[k.strip()] = v.strip()
    return out


def load_all_ko_messages(msg_dir: Path) -> Dict[str, str]:
    out: Dict[str, str] = {}
    # Note: exclude story_cha_ko.txt (speaker name table) so dialogue lines in story_mes_ko.txt are never overwritten!
    for fn in ("system_ko.txt", "etc_text_ko.txt", "story_mes_ko.txt"):
        for k, v in load_messages(msg_dir / fn).items():
            if v:
                out[k] = v
    return out


def load_csv(path: Path) -> List[Dict[str, str]]:
    with path.open(encoding="utf-8-sig") as fp:
        return list(csv.DictReader(fp))


def export_web_wav(src_wav: Path, dst_wav: Path, *, downsample_2x: bool = True, to_mono: bool = True) -> int:
    """Convert a 44.1kHz PCM16 WAV to compact 22.05kHz mono PCM16 WAV for fast web/LTE streaming."""
    if dst_wav.exists() and dst_wav.stat().st_mtime >= src_wav.stat().st_mtime and dst_wav.stat().st_size > 44:
        return dst_wav.stat().st_size
    dst_wav.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(src_wav), "rb") as rf:
        ch = rf.getnchannels()
        sw = rf.getsampwidth()
        sr = rf.getframerate()
        raw = rf.readframes(rf.getnframes())
    if sw != 2:
        shutil.copy2(src_wav, dst_wav)
        return dst_wav.stat().st_size
    samples = array.array("h")
    samples.frombytes(raw)
    if to_mono and ch == 2:
        n = len(samples) >> 1
        samples = array.array("h", ((samples[i << 1] + samples[(i << 1) + 1]) >> 1 for i in range(n)))
        ch = 1
    out_sr = sr
    if downsample_2x and sr >= 32000 and ch == 1:
        m = len(samples) >> 1
        samples = array.array("h", ((samples[i << 1] + samples[(i << 1) + 1]) >> 1 for i in range(m)))
        out_sr = sr >> 1
    with wave.open(str(dst_wav), "wb") as wf:
        wf.setnchannels(ch)
        wf.setsampwidth(2)
        wf.setframerate(out_sr)
        wf.writeframes(samples.tobytes())
    return dst_wav.stat().st_size


def build_catalog(data_root: Path, assets_root: Path, frontend_src: Path, out_dir: Path) -> Dict[str, int]:
    master = data_root / "master"
    msg = data_root / "message"
    ai_dir = data_root / "monster_ai"

    ko = load_messages(msg / "system_ko.txt")
    ko_all = load_all_ko_messages(msg)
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
    weapon_csv = load_csv(master / "weapon.csv")
    beq_asset_csv = load_csv(master / "battle_equipment_asset.csv")

    # Load battle_extra_data.json (weapon_prog, elem boosts, on-hit procs, Mix recipes)
    bed_path = data_root / "battle_extra" / "battle_extra_data.json"
    if not bed_path.exists():
        bed_path = data_root / "battle_extra" / "battle_extra_data.txt"
    battle_extra = json.loads(bed_path.read_text(encoding="utf-8-sig")) if bed_path.exists() else {}

    # Load extracted Phase 12 VFX catalog (339 unique battle effects from battle_effect_asset.csv)
    vfx_root = data_root.parent / "vfx"
    vfx_cat_path = vfx_root / "vfx_catalog.json"
    vfx_catalog = json.loads(vfx_cat_path.read_text(encoding="utf-8")) if vfx_cat_path.exists() else {}
    vfx_id_to_asset: Dict[str, str] = {
        str(k): v["asset_name"] for k, v in vfx_catalog.get("id_to_asset", {}).items()
    }
    # Direct 1-to-1 FF5 Summon menu (162..176), Call Summon (640..654), Phoenix act (189), Arise (1088) -> authentic VFX bundle mapping
    SUMMON_MENU_VFX = {
        162: "ef_ff5_chocobo",
        163: "ef_ff5_sylph",
        164: "ef_ff5_remora",
        165: "ef_ff5_shiva",
        166: "ef_ff5_ramuh",
        167: "ef_ff5_ifrit",
        168: "ef_ff5_titan",
        169: "ef_ff5_golem",
        170: "ef_ff5_catoblepas",
        171: "ef_ff5_carbuncle",
        172: "ef_ff5_syldra",
        173: "ef_ff5_odin",
        174: "ef_ff5_phoenix",
        175: "ef_ff5_leviathan",
        176: "ef_ff5_bahamut",
        189: "ef_ff5_phoenix",     # 윤회의 불꽃 (Flames of Rebirth)
        640: "ef_ff5_chocobo",     # 불러내기: 초코보
        641: "ef_ff5_sylph",       # 불러내기: 실프
        642: "ef_ff5_remora",      # 불러내기: 레모라
        643: "ef_ff5_shiva",       # 불러내기: 시바
        644: "ef_ff5_ramuh",       # 불러내기: 라무
        645: "ef_ff5_ifrit",       # 불러내기: 이프리트
        646: "ef_ff5_titan",       # 불러내기: 타이탄
        647: "ef_ff5_golem",       # 불러내기: 골렘
        648: "ef_ff5_catoblepas",  # 불러내기: 카토블레파스
        649: "ef_ff5_carbuncle",   # 불러내기: 카벙클
        650: "ef_ff5_syldra",      # 불러내기: 실드라
        651: "ef_ff5_odin",        # 불러내기: 오딘
        652: "ef_ff5_phoenix",     # 불러내기: 피닉스
        653: "ef_ff5_leviathan",   # 불러내기: 리바이어선
        654: "ef_ff5_bahamut",     # 불러내기: 바하무트
        1088: "ef_ff0_arise",      # 아레이즈 (Arise)
    }

    content_by_id = {r["id"]: r for r in content_csv}
    content_by_ab = {r["type_value"]: r for r in content_csv if r["type_id"] == "4"}
    content_by_wp = {r["type_value"]: r for r in content_csv if r["type_id"] == "2"}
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

    conds_by_group: Dict[str, List[Dict[str, object]]] = collections.defaultdict(list)
    for cg in cond_grp_csv:
        cid = cg["condition_id"]
        if cid in cond_name_by_id:
            nk, ne = cond_name_by_id[cid]
            item = {"id": int(cid), "ko": nk, "en": ne}
            if item not in conds_by_group[cg["group_id"]]:
                conds_by_group[cg["group_id"]].append(item)

    # Cross-join monster AI scripts -> ability_id -> list of monster names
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

    # Copy Bartz (character_id=1) 22 job sprites + 4-party (character_id=1..4) x 22-job sprites!
    sprites_out = out_dir / "sprites" / "jobs"
    sprites_out.mkdir(parents=True, exist_ok=True)
    party_jobs_out = out_dir / "sprites" / "party_jobs"
    party_jobs_out.mkdir(parents=True, exist_ok=True)

    char_job_asset: Dict[Tuple[int, int], str] = {}
    for r in char_asset_csv:
        if r["asset_type"] == "1":
            char_job_asset[(int(r["character_id"]), int(r["job_id"]))] = r["asset_name"]

    bc_root = assets_root / "sprites" / "battle_char"
    abp_by_job: Dict[str, List[Tuple[int, int]]] = collections.defaultdict(list)
    for r in exp_csv:
        if r["type_id"] == "101":
            abp_by_job[r["group_id"]].append((int(r["lv"]), int(r["total_exp"])))
    for jid in abp_by_job:
        abp_by_job[jid].sort()

    POSES_CORE = (
        "Default_00", "Ready_00", "SkillReady_00", "SkillReady_01",
        "LeftAttack_00", "LeftAttack_01", "RightAttack_00", "RightAttack_01",
        "Damage_00", "Dying_00", "Down_00", "Win_00",
    )

    jobs_out = []
    job_sprites_copied = 0
    for j in jobs_csv:
        jid = int(j["id"])
        j_ko = clean_text(ko.get(j["mes_id_name"], j["mes_id_name"]))
        j_en = clean_text(en.get(j["mes_id_name"], j["mes_id_name"]))
        j_desc_ko = clean_text(ko.get(j["mes_id_description"], ""))
        j_desc_en = clean_text(en.get(j["mes_id_description"], ""))
        asset_name = char_job_asset.get((1, jid), "")
        sprite_paths: Dict[str, str] = {}
        if asset_name and (bc_root / asset_name).exists():
            for pose in POSES_CORE:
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

    # Load Phase 14 extracted battle systems (weapons 108, armors 83, chanting VFX, status VFX, Gaia/Dance/Animals)
    p14_path = data_root / "battle_extra" / "battle_systems_phase14.json"
    p14 = json.loads(p14_path.read_text(encoding="utf-8")) if p14_path.exists() else {}
    species_grp_csv = load_csv(master / "species_group.csv")
    species_by_grp: Dict[int, List[int]] = collections.defaultdict(list)
    for r in species_grp_csv:
        species_by_grp[int(r["group_id"])].append(int(r["species_id"]))

    # Copy 5-protagonist (p001 Bartz..p004 Faris + p005 Krile!) x 22-job sprites!
    party_defs = [
        (1, "p001", "바츠", "Bartz", 1, "front", "excalibur", "rapid_fire", 67, 79, 4, 3, 1, 1),
        (2, "p002", "레나", "Lenna", 5, "back", "sages_staff", "dualcast", 30, 84, 1, 1, 2, 4),
        (3, "p003", "가라프", "Galuf", 7, "front", "ragnarok", "dual_wield", 12, 82, 3, 4, 0, 0),
        (4, "p004", "파리스", "Faris", 20, "front", "chicken_knife", "spellblade", 42, 80, 3, 2, 3, 2),
    ]
    party_job_sprites: Dict[str, Dict[str, Dict[str, str]]] = {}
    party_job_sprites_copied = 0
    sim_party = []
    for char_id, pid, pname, pen, def_job, def_row, def_weap, def_sub, def_armor, def_acc, b_str, b_vit, b_agi, b_mag in party_defs:
        party_job_sprites[pid] = {}
        for j in jobs_out:
            jid = j["id"]
            if char_id == 1:
                party_job_sprites[pid][str(jid)] = j["sprites"]
                continue
            aname = char_job_asset.get((char_id, jid)) or char_job_asset.get((char_id, 1), "")
            pdir = bc_root / aname if aname else None
            if not pdir or not pdir.exists():
                pdir = bc_root / f"bc_ff5_{pid}_j00"
            jposes: Dict[str, str] = {}
            if pdir.exists():
                for pose in POSES_CORE:
                    src = pdir / f"{pose}.png"
                    if src.exists():
                        dst_nm = f"{pid}_j{jid:02d}_{pose}.png"
                        shutil.copy2(src, party_jobs_out / dst_nm)
                        jposes[pose] = f"sprites/party_jobs/{dst_nm}"
                        party_job_sprites_copied += 1
            party_job_sprites[pid][str(jid)] = jposes
        sim_party.append(
            {
                "id": pid,
                "char_id": char_id,
                "name": pname,
                "en": pen,
                "default_job": def_job,
                "default_row": def_row,
                "default_weapon": def_weap,
                "default_sub": def_sub,
                "default_armor": def_armor,
                "default_acc": def_acc,
                "bonus": {"str": b_str, "vit": b_vit, "agi": b_agi, "mag": b_mag},
                "poses": party_job_sprites[pid].get(str(def_job), {}),
            }
        )
    # Bundle Krile (p005) 22-job sprites for Galuf <-> Krile World 2->3 swap!
    party_job_sprites["p005"] = {}
    for j in jobs_out:
        jid = j["id"]
        aname = char_job_asset.get((5, jid)) or char_job_asset.get((5, 1), "")
        pdir = bc_root / aname if aname else None
        if not pdir or not pdir.exists():
            pdir = bc_root / "bc_ff5_p005_j00"
        jposes = {}
        if pdir.exists():
            for pose in POSES_CORE:
                src = pdir / f"{pose}.png"
                if src.exists():
                    dst_nm = f"p005_j{jid:02d}_{pose}.png"
                    shutil.copy2(src, party_jobs_out / dst_nm)
                    jposes[pose] = f"sprites/party_jobs/{dst_nm}"
                    party_job_sprites_copied += 1
        party_job_sprites["p005"][str(jid)] = jposes

    # Phase 17: Bundle authentic Toad (bc_ff5_p001_t..p005_t) & Mini (bc_ff5_p001_m..p005_m) status sprites!
    party_status_sprites: Dict[str, Dict[str, Dict[str, str]]] = {}
    for pid in ("p001", "p002", "p003", "p004", "p005"):
        party_status_sprites[pid] = {}
        for skey, suf in (("toad", "t"), ("mini", "m")):
            sdir = bc_root / f"bc_ff5_{pid}_{suf}"
            sposes: Dict[str, str] = {}
            if sdir.exists():
                for pose in ("Default_00", "Damage_00", "Down_00", "LeftAttack_00", "Win_00"):
                    src = sdir / f"{pose}.png"
                    if src.exists():
                        dst_nm = f"{pid}_{skey}_{pose}.png"
                        shutil.copy2(src, party_jobs_out / dst_nm)
                        sposes[pose] = f"sprites/party_jobs/{dst_nm}"
            party_status_sprites[pid][skey] = sposes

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

    def make_ability_entry(a: Dict[str, str], forced_cat: str | None = None) -> Dict[str, object]:
        aid = int(a["id"])
        c = content_by_ab.get(a["id"], {})
        n_ko = clean_text(ko.get(c.get("mes_id_name", ""), "")) or f"특수기 #{aid}"
        n_en = clean_text(en.get(c.get("mes_id_name", ""), "")) or n_ko
        d_ko = clean_text(ko.get(c.get("mes_id_description", ""), ""))
        d_en = clean_text(en.get(c.get("mes_id_description", ""), ""))
        cat_code, cat_ko, default_job_id = classify_ability(a)
        if forced_cat:
            cat_code = forced_cat
        attr_id = int(a["attribute_id"])
        rng_id = int(a["battle_renge_id"] or a["renge_id"] or 0)
        rng_ko, rng_en = RANGE_META.get(rng_id, (f"범위#{rng_id}", f"Range#{rng_id}"))
        beid = str(a.get("battle_effect_asset_id") or "0")
        vfx_name = vfx_id_to_asset.get(beid, "") or SUMMON_MENU_VFX.get(aid, "")
        return {
            "uid": f"ab_{aid}",
            "id": aid,
            "kind": "ability",
            "category": cat_code,
            "category_ko": cat_ko,
            "ko": n_ko,
            "en": n_en,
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
            "range_id": rng_id,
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
            "battle_effect_id": int(beid) if beid.isdigit() else 0,
            "vfx_name": vfx_name,
            "job_id": default_job_id,
            "abp": 0,
            "abp_total": 0,
            "is_passive": False,
            "conditions": conds_by_group.get(a["condition_group_id"], []),
            "monsters": ability_to_monsters.get(aid, []),
        }

    entries: List[Dict[str, object]] = []
    seen_player_keys: Set[Tuple[str, str]] = set()
    for a in abil_csv:
        c = content_by_ab.get(a["id"])
        if not c:
            continue
        n_ko = clean_text(ko.get(c["mes_id_name"], ""))
        if not n_ko:
            continue
        cat_code, _, _ = classify_ability(a)
        if cat_code == "job_tech":
            continue
        if cat_code == "enemy":
            dedup_key = (n_ko, f"{a['use_value']}:{a['standard_value']}:{a['attribute_id']}")
            if dedup_key in seen_player_keys:
                continue
            seen_player_keys.add(dedup_key)
        entries.append(make_ability_entry(a))

    # 2. All 100 Job-Learned Abilities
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
                    "range_id": int(linked_ab["battle_renge_id"] or 0) if linked_ab else 0,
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
                    "battle_effect_id": int(linked_ab.get("battle_effect_asset_id") or 0) if linked_ab else 0,
                    "vfx_name": vfx_id_to_asset.get(str(linked_ab.get("battle_effect_asset_id") or "0"), "") if linked_ab else "",
                    "job_id": jid,
                    "abp": step_abp,
                    "abp_total": tot_abp,
                    "is_passive": is_passive,
                    "conditions": conds_by_group.get(linked_ab["condition_group_id"], []) if linked_ab else [],
                    "monsters": [],
                }
            )

    # Bundle ALL 36 authentic FF5 Battle Backgrounds (with exact Gaia terrain labels!)
    bg_out = out_dir / "sprites" / "bg"
    bg_out.mkdir(parents=True, exist_ok=True)
    bg_label_map = {
        "BG_FF5_01": "초원 (Plains)",
        "BG_FF5_02": "숲 (Forest)",
        "BG_FF5_03": "사막 (Desert)",
        "BG_FF5_04": "늪지 (Swamp)",
        "BG_FF5_05": "동굴/던전 (Cavern)",
        "BG_FF5_06": "마을/성내 (Town/Castle)",
        "BG_FF5_07": "차원의 틈 폭포 (Omega Cave)",
        "BG_FF5_08": "해저/수중 동굴 (Underwater)",
        "BG_FF5_09": "산악/북쪽 산 (Mountain)",
        "BG_FF5_10": "배리어 타워 (Barrier Tower)",
        "BG_FF5_11": "발 성 지하 (Castle Bal)",
        "BG_FF5_12": "성채 내부 (Fortress)",
        "BG_FF5_13": "론카 유적 (Ronka Ruins)",
        "BG_FF5_14": "피라미드 (Pyramid)",
        "BG_FF5_15": "고대 도서관 (Ancient Library)",
        "BG_FF5_16": "화산/용암 지대 (Volcano)",
        "BG_FF5_17": "고대 사원 (Shrine)",
        "BG_FF5_18": "바람의 신전 (Wind Shrine)",
        "BG_FF5_19": "엑스데스 결전 (Exdeath)",
        "BG_FF5_20": "엑스데스 성 (Exdeath Castle)",
        "BG_FF5_21": "빅 브리지 (Big Bridge)",
        "BG_FF5_22": "화력선 (Fire-Powered Ship)",
        "BG_FF5_23": "차원의 틈 최심부 (Rift Deep)",
        "BG_FF5_24": "운석/유적 내부 (Meteor/Ruins)",
        "BG_FF5_25": "바다/해적선 (Sea/Ship)",
        "BG_FF5_26": "비공정 갑판 (Airship)",
        "BG_FF5_27": "설원/빙하 (Snowfield)",
        "BG_FF5_28": "무의 세계 최종전 (The Void)",
        "BG_FF5_29": "가라앉은 월스의 탑 (Walse Tower)",
        "BG_FF5_30": "차원의 틈 숲 (Rift Forest)",
        "BG_FF5_32": "차원의 틈 사막 (Rift Desert)",
        "BG_FF5_33": "차원의 틈 동굴 (Rift Cave)",
        "BG_FF5_34": "차원의 틈 성 (Rift Castle)",
        "BG_FF5_35": "차원의 틈 차원성 (Dimensional)",
        "BG_FF5_36": "차원의 틈 심연 (Abyss)",
        "BG_FF5_37": "크리스탈 룸 (Crystal Room)",
    }
    bg_gaia_map = p14.get("random_tables", {}).get("bg_to_gaia", {})
    sim_bgs = []
    for bg_png in sorted((assets_root / "battle_bg").glob("BG_FF5_*.png")):
        bg_id = bg_png.stem.upper()
        if not re.match(r"^BG_FF5_\d{2}$", bg_id):
            continue
        shutil.copy2(bg_png, bg_out / bg_png.name)
        g_list = [g["ko"] for g in bg_gaia_map.get(bg_id, {}).get("gaia_abilities", [])]
        g_uniq = list(dict.fromkeys(g_list))
        base_lbl = bg_label_map.get(bg_id, bg_id)
        gaia_hint = f" [지형: {'·'.join(g_uniq[:2])}]" if g_uniq else ""
        sim_bgs.append({"id": bg_id, "label": f"{base_lbl}{gaia_hint}", "src": f"sprites/bg/{bg_png.name}"})

    # Bundle 24 Iconic FF5 Weapons from weapon.csv + battle_extra_data.json + Phase 14 species/procs
    wp_out = out_dir / "sprites" / "weapons"
    wp_out.mkdir(parents=True, exist_ok=True)
    weapon_by_id = {int(w["id"]): w for w in weapon_csv}
    p14_weap_by_id = {int(w["id"]): w for w in p14.get("weapons", [])}
    beq_by_id = {int(b["id"]): b["asset_name"] for b in beq_asset_csv}
    beq_row_by_id = {int(b["id"]): b for b in beq_asset_csv}
    wprog_by_wid = {r["weapon_id"]: r for r in battle_extra.get("weapon_prog_list", [])}
    enh_by_cid = {r["content_id"]: r["attribute_ids"] for r in battle_extra.get("attribute_enhancement_weapon", [])}
    add_ab_by_wid = {r["weapon_id"]: r for r in battle_extra.get("add_ability_weapon", [])}
    add_cond_by_cid = {r["content_id"]: r for r in battle_extra.get("add_condition_weapon", [])}
    chg_ab_by_cid = {r["content_id"]: r for r in battle_extra.get("change_ability_by_weapon", [])}

    wp_sprite_root = assets_root / "sprites" / "weapon"
    weapon_presets_spec = [
        ("excalibur", 34, "wp_ff5_sw04_c00"),
        ("ragnarok", 35, "wp_ff5_sw07_c00"),
        ("brave_blade", 37, "wp_ff5_sw00_c00"),
        ("chicken_knife", 14, "wp_ff5_kn00_c00"),
        ("masamune", 66, "wp_ff5_ka01_c00"),
        ("dragon_lance", 47, "wp_ff5_sp01_c00"),
        ("rune_axe", 56, "wp_ff5_ax03_c00"),
        ("yoichi_bow", 97, "wp_ff5_bw01_c00"),
        ("wizard_rod", 75, "wp_ff5_ro00_c05"),
        ("sages_staff", 82, "wp_ff5_st00_c03"),
        ("air_knife", 8, "wp_ff5_kn00_c03"),
        ("dragon_whisker", 109, "wp_ff5_wi00_c04"),
        ("apollo_harp", 103, "wp_ff5_ha00_c02"),
        ("defender", 33, "wp_ff5_sw04_c00"),
        ("man_eater", 12, "wp_ff5_kn00_c00"),
        ("dancing_dagger", 11, "wp_ff5_kn00_c03"),
        ("assassin_dagger", 13, "wp_ff5_kn00_c00"),
        ("blood_sword", 29, "wp_ff5_sw04_c00"),
        ("flame_tongue", 27, "wp_ff5_sw04_c00"),
        ("ice_brand", 28, "wp_ff5_sw04_c00"),
        ("thor_hammer", 57, "wp_ff5_ax03_c00"),
        ("healing_staff", 79, "wp_ff5_st00_c03"),
        ("wonder_wand", 76, "wp_ff5_ro00_c05"),
        ("fire_rod", 70, "wp_ff5_ro00_c05"),
    ]
    sim_weapons = []
    for wkey, wid, fallback_dir in weapon_presets_spec:
        w = weapon_by_id.get(wid)
        if not w:
            continue
        p14w = p14_weap_by_id.get(wid, {})
        crow = content_by_wp.get(str(wid), {})
        cid = int(crow["id"]) if crow else 0
        w_ko = clean_text(ko.get(crow.get("mes_id_name", ""), f"wp_{wid}"))
        w_en = clean_text(en.get(crow.get("mes_id_name", ""), w_ko))
        wp_info = wprog_by_wid.get(wid, {})
        beq_id = int(w.get("battle_equipment_asset_id") or 0)
        beq_row = beq_row_by_id.get(beq_id, {})
        aname = beq_by_id.get(beq_id, fallback_dir)
        sdir = wp_sprite_root / aname
        if not (sdir / "Default_00.png").exists():
            sdir = wp_sprite_root / fallback_dir
        spr_rel = ""
        if (sdir / "Default_00.png").exists():
            dst = f"{wkey}.png"
            shutil.copy2(sdir / "Default_00.png", wp_out / dst)
            spr_rel = f"sprites/weapons/{dst}"
        atk_val = 127 if wid == 14 else int(w["attack"])
        sim_weapons.append(
            {
                "key": wkey,
                "id": wid,
                "ko": w_ko,
                "en": w_en,
                "attack": atk_val,
                "accuracy": int(w["accuracy_rate"]),
                "weight": int(w["weight"]),
                "attr_id": int(w["attribute_id"]),
                "back_ok": w["back_flag"] == "1" or wp_info.get("weapon_prog") in ("BOW1", "BOW2", "SP_BOW", "WHIP", "ROD", "GRAVITON", "AQ_BREATH"),
                "back_flag": w["back_flag"] == "1",
                "two_handed": w.get("two_handed_flag") == "1",
                "effective_species": p14w.get("effective_species", []),
                "trigger_ability_id": p14w.get("trigger_ability_id", 0),
                "boost_attrs": p14w.get("boost_attrs", []),
                "vfx_name": p14w.get("vfx_name", "") or vfx_id_to_asset.get(str(w.get("battle_effect_asset_id") or "0"), ""),
                "motion_type": int(beq_row.get("motion_type") or 1),
                "equip_type_id": int(beq_row.get("type_id") or 1),
                "weapon_prog": wp_info.get("weapon_prog", "SWORD"),
                "data_a": wp_info.get("data_a", 0),
                "data_b": wp_info.get("data_b", 0),
                "data_c": wp_info.get("data_c", 0),
                "elem_boost": enh_by_cid.get(cid, [7] if wid == 34 else []),
                "add_ability": add_ab_by_wid.get(wid),
                "add_condition": add_cond_by_cid.get(cid),
                "change_ability": chg_ab_by_cid.get(cid),
                "sprite": spr_rel,
            }
        )

    # Bundle 24 Iconic FF5 Armors (Shield/Helm/Body) & Accessories (Rings/Shoes/Gloves/Mantle) from Phase 14!
    ICONIC_ARMOR_IDS = (
        # Armor/Shield/Helm slot (parts 2,3,4)
        30, 67, 15, 12, 13, 10, 42, 52, 43, 58, 59, 41, 25, 39, 66,
        # Accessory slot (part 5)
        79, 84, 82, 83, 85, 80, 89, 70, 87, 72, 81, 86,
    )
    p14_armors_by_id = {int(a["id"]): a for a in p14.get("armors", [])}
    sim_armors = [p14_armors_by_id[aid] for aid in ICONIC_ARMOR_IDS if aid in p14_armors_by_id]

    # Copy sword fallback
    sword_rel = sim_weapons[0]["sprite"] if sim_weapons else ""

    # Copy iconic encounters (15 authentic FF5 encounters with real AI scripts, resistances, Korean dialogue!)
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

    copied_mon_sprites: Dict[int, str] = {}

    def ensure_mon_sprite(mid: int) -> str:
        if mid in copied_mon_sprites:
            return copied_mon_sprites[mid]
        mr = mon_by_id.get(mid)
        if not mr:
            return ""
        key = mon_asset_map.get(mr["monster_asset_id"], "")
        if key == "mn_ff5_999_c00":
            copied_mon_sprites[mid] = ""
            return ""
        src_file = mn_png_index.get(key) or mt_png_index.get(key.replace("mn_", "mt_") + "_thumbnail")
        if src_file and src_file.exists():
            dst_nm = f"mon_{mid}_{src_file.name}"
            shutil.copy2(src_file, mon_out / dst_nm)
            copied_mon_sprites[mid] = f"sprites/monsters/{dst_nm}"
            return copied_mon_sprites[mid]
        copied_mon_sprites[mid] = ""
        return ""

    referenced_ai_ability_ids: Set[int] = set()
    boss_messages: Dict[str, str] = {}

    def load_ai_for_monster(mr: Dict[str, str]) -> Tuple[str, dict | None]:
        ai_name = ai_script_by_id.get(mr["script_id"], "")
        if not ai_name:
            return "", None
        jf = ai_dir / f"{ai_name}.json"
        if not jf.exists():
            # Handle apostrophe sanitized filename (e.g. Objetd'Art -> Objetd_Art)
            safe_name = ai_name.replace("'", "_")
            jf = ai_dir / f"{safe_name}.json"
        if not jf.exists():
            return ai_name, None
        try:
            ai_json = json.loads(jf.read_text(encoding="utf-8", errors="ignore"))
        except Exception:
            return ai_name, None
        for ins in ai_json.get("Mnemonics", []):
            mn = ins.get("mnemonic", "")
            op = ins.get("operands") or {}
            for s in op.get("sValues", []):
                if s and s in ko_all and ko_all[s]:
                    boss_messages[s] = clean_text(ko_all[s])
            if any(k in mn for k in ("Act", "Counter", "FinalAttack", "RecevieAbility")):
                for v in op.get("iValues", []):
                    if isinstance(v, int) and str(v) in abil_by_id:
                        referenced_ai_ability_ids.add(v)
        return ai_name, ai_json

    def build_unit_spec(mid: int, custom_name: str = "", x: int = 126, y: int = 124, slot_id: int = 0, hidden_sprite: bool = False, extra_sprites: Dict[str, str] | None = None) -> Dict[str, object]:
        mr = mon_by_id[mid]
        ai_name, ai_json = load_ai_for_monster(mr)
        spr = "" if hidden_sprite else ensure_mon_sprite(mid)
        steals = []
        for si in range(1, 5):
            scid = mr.get(f"steal_content_id{si}", "0")
            if scid and scid != "0" and scid in content_by_id:
                sname = clean_text(ko.get(content_by_id[scid].get("mes_id_name", ""), scid))
                if sname:
                    steals.append(sname)
        drops = []
        for di in range(1, 9):
            dcid = mr.get(f"drop_content_id{di}", "0")
            if dcid and dcid != "0" and dcid in content_by_id:
                dname = clean_text(ko.get(content_by_id[dcid].get("mes_id_name", ""), dcid))
                if dname and dname not in drops:
                    drops.append(dname)
        return {
            "id": mid,
            "slot": slot_id,
            "ko": custom_name or clean_text(ko.get(mr["mes_id_name"], str(mid))),
            "en": clean_text(en.get(mr["mes_id_name"], str(mid))),
            "lv": int(mr["lv"]),
            "hp": int(mr["hp"]),
            "mp": int(mr["mp"]),
            "exp": int(mr["exp"]),
            "abp": abp_by_mon.get(mid, 5),
            "str": int(mr["strength"] or 30),
            "attack": int(mr["attack"] or 30),
            "agi": int(mr["agility"] or 25),
            "mag": int(mr["magic"] or 25),
            "weight": int(mr["weight"] or 0),
            "defense": int(mr["defense"]),
            "mdef": int(mr["ability_defense"]),
            "evasion": int(mr["evasion_rate"] or 0),
            "is_boss": mr["boss"] == "1" or int(mr["hp"]) >= 10000,
            "is_undead": 6 in species_by_grp.get(int(mr.get("species") or 0), []) or mr["species"] == "6",
            "disappear_type": int(mr.get("disappear_type_id") or 1),
            "in_type": int(mr.get("in_type_id") or 2),
            "species": species_by_grp.get(int(mr.get("species") or 0), [int(mr["species"])] if int(mr.get("species") or 0) else []),
            "attr_resist": attr_resist_by_grp.get(mr["resistance_attribute"], {}),
            "steal_items": steals,
            "drop_items": drops,
            "drop_rate": int(mr.get("drop_rate") or 0),
            "x": x,
            "y": y,
            "src": spr,
            "alt_sprites": extra_sprites or {},
            "ai_name": ai_name,
            "ai_script": ai_json,
        }

    # Pre-register extra iconic Korean lines that appear in battle_script/AI
    for extra_k in ("M182_01", "M244_01", "M244_02", "E0088_00_322_b_01_02", "E0088_00_322_b_01_03", "E0088_00_322_b_01_04", "E0088_00_322_b_01_05", "E0088_00_322_b_02_01", "E0352_00_569_b_17_01", "E0352_00_569_b_17_02", "E0352_00_569_b_01_01", "E0124_00_403_b_08", "E0124_00_403_b_09_01", "E0124_00_403_b_09_02", "M205_01_01"):
        if extra_k in ko_all and ko_all[extra_k]:
            boss_messages[extra_k] = clean_text(ko_all[extra_k])

    lf_alts = {
        "human": ensure_mon_sprite(290),
        "hand": ensure_mon_sprite(291),
        "tornado": ensure_mon_sprite(292),
    }

    encounters_spec = [
        {
            "id": 1,
            "key": "goblin3",
            "ko": "고블린 ×3",
            "en": "Goblin x3",
            "subtitle": "초반 연습전 · Lv.6 HP 16 ×3",
            "default_bg": "BG_FF5_01",
            "units": [
                build_unit_spec(1, "고블린 A", 88, 92, 1),
                build_unit_spec(1, "고블린 B", 148, 126, 2),
                build_unit_spec(1, "고블린 C", 92, 162, 3),
            ],
        },
        {
            "id": 170,
            "key": "statues5",
            "ko": "발 성 석상 ×5 (ABP 성지!)",
            "en": "Objet d'Art x5",
            "subtitle": "Lv.45 HP 3,300 ×5 · 금침/레벨5 데스 명소 · ABP +8",
            "default_bg": "BG_FF5_11",
            "units": [
                build_unit_spec(170, "석상 A", 76, 86, 1),
                build_unit_spec(170, "석상 B", 144, 88, 2),
                build_unit_spec(170, "석상 C", 110, 124, 3),
                build_unit_spec(170, "석상 D", 76, 162, 4),
                build_unit_spec(170, "석상 E", 144, 164, 5),
            ],
        },
        {
            "id": 290,
            "key": "liquid_flame",
            "ko": "리퀴드 플레임 (3형태 변신)",
            "en": "Liquid Flame",
            "subtitle": "Lv.19 HP 3,000 · 피격 시 인간↔손↔회오리 변신",
            "default_bg": "BG_FF5_22",
            "gimmick": "liquid_flame",
            "units": [build_unit_spec(290, "리퀴드 플레임", 124, 126, 1, extra_sprites=lf_alts)],
        },
        {
            "id": 33,
            "key": "byblos",
            "ko": "비블로스 (고대 도서관)",
            "en": "Byblos",
            "subtitle": "Lv.24 HP 3,600 · 화염 약점 · 이프리트 반응 대사",
            "default_bg": "BG_FF5_15",
            "units": [build_unit_spec(33, "비블로스", 124, 124, 1)],
        },
        {
            "id": 327,
            "key": "atomos",
            "ko": "아토모스 (배리어 타워)",
            "en": "Atomos",
            "subtitle": "Lv.41 HP 19,997 · 코메트 2연타 + 웜홀",
            "default_bg": "BG_FF5_10",
            "units": [build_unit_spec(327, "아토모스", 120, 126, 1)],
        },
        {
            "id": 315,
            "key": "gilgamesh_bridge",
            "ko": "길가메시 (빅 브리지의 사투)",
            "en": "Gilgamesh (Big Bridge)",
            "subtitle": "Lv.28 HP 6,500 · HP 2,500 이하 명대사+프로테스/쉘/헤이스트!",
            "default_bg": "BG_FF5_21",
            "gimmick": "gilgamesh_bridge",
            "units": [build_unit_spec(315, "길가메시", 126, 124, 1)],
        },
        {
            "id": 334,
            "key": "gilgamesh_excalipoor",
            "ko": "길가메시 (엑스칼리퍼 4차전)",
            "en": "Gilgamesh (Excalipoor)",
            "subtitle": "Lv.67 HP 60,000 · '최강의 검이라며!' 원작 대사",
            "default_bg": "BG_FF5_20",
            "units": [build_unit_spec(334, "길가메시(변신)", 126, 122, 1)],
        },
        {
            "id": 357,
            "key": "exdeath",
            "ko": "엑스데스",
            "en": "Exdeath",
            "subtitle": "Lv.63 HP 50,000 · 진공파·플레어·메테오·화이트홀",
            "default_bg": "BG_FF5_19",
            "units": [build_unit_spec(357, "엑스데스", 128, 122, 1)],
        },
        {
            "id": 369,
            "key": "necrophobe",
            "ko": "네크로포비아 + 배리어 ×4",
            "en": "Necrophobe & Barriers",
            "subtitle": "Lv.66 HP 44,044 · 배리어 4기 파괴 전 무적 + 원작 대사!",
            "default_bg": "BG_FF5_23",
            "gimmick": "necrophobe",
            "intro_msg": "E0352_00_569_b_17_01",
            "units": [
                build_unit_spec(369, "네크로포비아", 104, 124, 5),
                build_unit_spec(386, "배리어 A", 168, 76, 1),
                build_unit_spec(386, "배리어 B", 184, 108, 3),
                build_unit_spec(386, "배리어 C", 184, 142, 7),
                build_unit_spec(386, "배리어 D", 168, 174, 9),
            ],
        },
        {
            "id": 388,
            "key": "neo_exdeath",
            "ko": "네오 엑스데스 (최종보스 4파츠!)",
            "en": "Neo Exdeath (4 Parts)",
            "subtitle": "4부위 각 HP 50,000~60,000 · 그랜드크로스·알마게스트·메테오",
            "default_bg": "BG_FF5_28",
            "gimmick": "neo_exdeath",
            "backdrop_sprite": ensure_mon_sprite(388),
            "units": [
                build_unit_spec(387, "네오 엑스데스 [알마게스트]", 110, 158, 5, hidden_sprite=True),
                build_unit_spec(388, "네오 엑스데스 [배큐엄]", 142, 134, 2, hidden_sprite=True),
                build_unit_spec(389, "네오 엑스데스 [그랜드크로스]", 152, 86, 1, hidden_sprite=True),
                build_unit_spec(390, "네오 엑스데스 [메테오]", 86, 98, 9, hidden_sprite=True),
            ],
        },
        {
            "id": 254,
            "key": "omega",
            "ko": "오메가 (숨겨진 최강 보스)",
            "en": "Omega",
            "subtitle": "Lv.119 HP 55,530 · 번개 약점 / 7속성 흡수 · 피격 반격!",
            "default_bg": "BG_FF5_07",
            "units": [build_unit_spec(254, "오메가", 124, 128, 1)],
        },
        {
            "id": 385,
            "key": "shinryu",
            "ko": "신룡 (숨겨진 최강 보스)",
            "en": "Shinryu",
            "subtitle": "Lv.97 HP 55,500 · 개막 타이드 웨이브 + 마이티 가드!",
            "default_bg": "BG_FF5_23",
            "units": [build_unit_spec(385, "신룡", 124, 120, 1)],
        },
        {
            "id": 353,
            "key": "gogo",
            "ko": "흉내쟁이 고고",
            "en": "Famed Mimic Gogo",
            "subtitle": "Lv.77 HP 47,714 · 가라앉은 월스의 탑",
            "default_bg": "BG_FF5_29",
            "units": [build_unit_spec(353, "흉내쟁이 고고", 124, 124, 1)],
        },
        {
            "id": 284,
            "key": "twintania",
            "ko": "트윈타니아 (기가플레어)",
            "en": "Twintania",
            "subtitle": "Lv.30 HP 50,000 · 기가플레어 차징 시 즉사 취약!",
            "default_bg": "BG_FF5_23",
            "units": [build_unit_spec(284, "트윈타니아", 124, 122, 1)],
        },
        {
            "id": 12,
            "key": "magic_pot",
            "ko": "매직 포트 ('엘릭서 주세요!')",
            "en": "Magic Pot",
            "subtitle": "Lv.91 HP 65,255 · 방어 255 / 마방 255 · ABP +100",
            "default_bg": "BG_FF5_05",
            "gimmick": "magic_pot",
            "intro_msg": "M244_01",
            "units": [build_unit_spec(12, "매직 포트", 124, 134, 1)],
        },
        {
            "id": 281,
            "key": "wing_raptor",
            "ko": "윙 랩터 (바람의 신전 첫 보스)",
            "en": "Wing Raptor",
            "subtitle": "Lv.1 HP 250 · 날개 접기 카운터 기믹",
            "default_bg": "BG_FF5_18",
            "units": [build_unit_spec(281, "윙 랩터", 124, 122, 1)],
        },
        {
            "id": 285,
            "key": "siren",
            "ko": "세이렌 (배의 묘지 · 언데드 변신!)",
            "en": "Siren",
            "subtitle": "Lv.2 HP 900 · 통상↔언데드 변신 · 화염 약점",
            "default_bg": "BG_FF5_07",
            "units": [build_unit_spec(285, "세이렌", 124, 122, 1, extra_sprites={"undead": ensure_mon_sprite(286)})],
        },
        {
            "id": 301,
            "key": "archeoaevis",
            "ko": "아르키오에이비스 (론카 유적 5형태)",
            "en": "Archeoaevis",
            "subtitle": "Lv.21 HP 1,600 · 속성 배리어 전환 보스",
            "default_bg": "BG_FF5_13",
            "units": [build_unit_spec(301, "아르키오에이비스", 122, 122, 1)],
        },
        {
            "id": 308,
            "key": "purobolos4",
            "ko": "퓨로볼로스 ×4 (아레이즈 연쇄 부활)",
            "en": "Purobolos x4",
            "subtitle": "Lv.22 HP 1,500 ×4 · 전원 동시 격파 필요!",
            "default_bg": "BG_FF5_24",
            "units": [
                build_unit_spec(308, "퓨로볼로스 A", 82, 90, 1),
                build_unit_spec(308, "퓨로볼로스 B", 150, 96, 2),
                build_unit_spec(308, "퓨로볼로스 C", 84, 152, 3),
                build_unit_spec(308, "퓨로볼로스 D", 152, 158, 4),
            ],
        },
        {
            "id": 325,
            "key": "gilgamesh_enkidu",
            "ko": "길가메시 & 엔키두 (배리어 타워 2차전!)",
            "en": "Gilgamesh & Enkidu",
            "subtitle": "HP 8,888 + 엔키두 HP 4,000 · 화이트윈드·에어로가!",
            "default_bg": "BG_FF5_21",
            "units": [
                build_unit_spec(325, "길가메시", 104, 118, 1),
                build_unit_spec(326, "엔키두", 162, 148, 2),
            ],
        },
        {
            "id": 349,
            "key": "omniscient",
            "ko": "모든 것을 아는 자 (포크 타워 마법전)",
            "en": "Omniscient",
            "subtitle": "Lv.53 HP 16,999 · 물리 반격 시 리턴! 마법으로 공략",
            "default_bg": "BG_FF5_10",
            "units": [build_unit_spec(349, "모든 것을 아는 자", 124, 122, 1)],
        },
        {
            "id": 350,
            "key": "minotaur",
            "ko": "미노타우로스 (포크 타워 물리 혈투)",
            "en": "Minotaur",
            "subtitle": "Lv.37 HP 19,850 · 최후의 반격 홀리 · 물리 정면 승부",
            "default_bg": "BG_FF5_09",
            "units": [build_unit_spec(350, "미노타우로스", 124, 122, 1)],
        },
        {
            "id": 344,
            "key": "odin_boss",
            "ko": "오딘 (발 성 지하 · 참철검!)",
            "en": "Odin",
            "subtitle": "Lv.2 HP 17,000 · 1분 타임어택 소환수 보스전",
            "default_bg": "BG_FF5_11",
            "units": [build_unit_spec(344, "오딘", 124, 122, 1)],
        },
        {
            "id": 351,
            "key": "leviathan_boss",
            "ko": "리바이어선 (이스트리의 폭포 · 대해일)",
            "en": "Leviathan",
            "subtitle": "Lv.37 HP 40,000 · 번개 약점 · 산호 반지 수속성 흡수!",
            "default_bg": "BG_FF5_08",
            "units": [build_unit_spec(351, "리바이어선", 124, 122, 1)],
        },
        {
            "id": 354,
            "key": "bahamut_boss",
            "ko": "바하무트 (북쪽 산 · 메가플레어!)",
            "en": "Bahamut",
            "subtitle": "Lv.99 HP 40,000 · 카운트다운 메가플레어 · 리플렉트 링!",
            "default_bg": "BG_FF5_09",
            "units": [build_unit_spec(354, "바하무트", 124, 120, 1)],
        },
        {
            "id": 54,
            "key": "ifrit_library",
            "ko": "이프리트 (고대 도서관 · 책 속 마수)",
            "en": "Ifrit (Library)",
            "subtitle": "Lv.22 HP 3,000 · 냉기 약점 · 책 속 워프 등장(in=7)!",
            "default_bg": "BG_FF5_15",
            "units": [build_unit_spec(54, "이프리트", 124, 122, 1)],
        },
        {
            "id": 366,
            "key": "calofisteri",
            "ko": "칼로피스테리 (차원의 틈 숲)",
            "en": "Calofisteri",
            "subtitle": "Lv.68 HP 18,000 · 리플렉 반사 전술 보스",
            "default_bg": "BG_FF5_31",
            "units": [build_unit_spec(366, "칼로피스테리", 124, 122, 1)],
        },
        {
            "id": 368,
            "key": "catastrophe",
            "ko": "카타스트로피 (100G · 어스셰이커)",
            "en": "Catastrophe",
            "subtitle": "Lv.71 HP 19,997 · 레비테트(부유) vs 중력100 공방!",
            "default_bg": "BG_FF5_31",
            "units": [build_unit_spec(368, "카타스트로피", 124, 122, 1)],
        },
        {
            "id": 356,
            "key": "halicarnassus",
            "ko": "할리카르나소스 (쿠루루루! 개구리 변신)",
            "en": "Halicarnassus",
            "subtitle": "Lv.97 HP 33,333 · 개구리 상태 변신 & 홀리 보스!",
            "default_bg": "BG_FF5_23",
            "units": [build_unit_spec(356, "할리카르나소스", 124, 122, 1)],
        },
        {
            "id": 373,
            "key": "gilgamesh_void",
            "ko": "길가메시 (차원의 틈 최후의 재회)",
            "en": "Gilgamesh (The Rift)",
            "subtitle": "Lv.53 HP 55,000 · 특수 퇴장(dis=4) · 겐지 방패!",
            "default_bg": "BG_FF5_23",
            "units": [build_unit_spec(373, "길가메시", 124, 122, 1)],
        },
    ]

    # Bundle 78 official Chemist Mix recipes & 12 ingredients from battle_extra_data.json
    item_name_by_id = {
        int(c["type_value"]): clean_text(ko.get(c["mes_id_name"], c["mes_id_name"]))
        for c in content_csv
        if c["type_id"] == "1"
    }
    mix_raw = battle_extra.get("formulation_combination", [])
    mix_ing_ids = sorted(set([r["itemId_1"] for r in mix_raw] + [r["itemId_2"] for r in mix_raw]))
    mix_ingredients = [{"id": iid, "ko": item_name_by_id.get(iid, f"아이템#{iid}")} for iid in mix_ing_ids]
    mix_recipes: Dict[str, int] = {}
    for r in mix_raw:
        a, b = sorted((int(r["itemId_1"]), int(r["itemId_2"])))
        mix_recipes[f"{a}_{b}"] = int(r["ability_id"])
        if str(r["ability_id"]) in abil_by_id:
            referenced_ai_ability_ids.add(int(r["ability_id"]))

    # Tag BGM theme & authentic encount_effect.csv transition type per encounter
    bgm_by_key = {
        "goblin3": "normal",
        "statues5": "normal",
        "magic_pot": "normal",
        "gilgamesh_bridge": "bridge",
        "gilgamesh_excalipoor": "bridge",
        "gilgamesh_enkidu": "bridge",
        "gilgamesh_void": "bridge",
        "neo_exdeath": "final",
        "exdeath": "exdeath",
        "omega": "final",
        "shinryu": "final",
        "calofisteri": "void",
        "catastrophe": "void",
        "halicarnassus": "void",
        "necrophobe": "evil_exdeath",
        "twintania": "void",
    }
    encount_by_key = {
        "goblin3": "screenscale",
        "statues5": "screenscale",
        "magic_pot": "screenscale",
        "neo_exdeath": "bossec",
        "exdeath": "bossec",
        "omega": "bossec",
        "shinryu": "bossec",
    }
    for enc in encounters_spec:
        enc["bgm_theme"] = bgm_by_key.get(enc["key"], "boss")
        enc["encount_type"] = encount_by_key.get(enc["key"], "boss")

    # Bundle ALL enemy/AI abilities + Phase 14 Gaia(282..305), Animals(273..281), Dance(552..556), Summon(177..193)
    extra_phase14_aids = list(range(177, 194)) + list(range(273, 306)) + [552, 553, 554, 556]
    for must_aid in (1, 7, 20, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 107, 111, 114, 115, 117, 118, 119, 120, 121, 124, 125, 139, 140, 141, 143, 148, 151, 152, 155, 157, 159, 160, 161, 171, 172, 174, 175, 176, 189, 193, 217, 224, 236, 239, 268, 269, 381, 383, 391, 396, 399, 404, 405, 415, 419, 420, 431, 451, 452, 455, 462, 474, 479, 608, 632, 633, 634, 691, 898, 899, 900, 901, 909, *extra_phase14_aids):
        if str(must_aid) in abil_by_id:
            referenced_ai_ability_ids.add(must_aid)

    ai_abilities: Dict[str, Dict[str, object]] = {}
    for aid in sorted(referenced_ai_ability_ids):
        arow = abil_by_id.get(str(aid))
        if arow:
            ai_abilities[str(aid)] = make_ability_entry(arow)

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

    # Bundle Phase 12 + Phase 15 Authentic FF5 VFX Choreographies (339 Battle + 133 Event/Field = 472/472) + decoded PNGs
    vfx_png_src = assets_root / "effects" / "effects_textures_png"
    vfx_png_out = out_dir / "sprites" / "vfx"
    vfx_png_out.mkdir(parents=True, exist_ok=True)
    vfx_effects_dir = vfx_root / "effects"
    vfx_extra_dir = vfx_root / "effects_extra"
    vfx_bundle: Dict[str, dict] = {}
    vfx_extra_keys: Set[str] = set()
    vfx_textures_copied: Set[str] = set()
    vfx_showcase = [
        ("ef_ff5_bahamut", "🐉 바하무트 — 메가플레어 (소환수·카메라진동)"),
        ("ef_ff5_odin", "⚔ 오딘 — 참철검 (6레이어 잔상·적 수평절단!)"),
        ("ef_ff5_ifrit", "🔥 이프리트 — 지옥의 화염 (SNES 열기 라스터!)"),
        ("ef_ff5_shiva", "❄ 시바 — 다이아몬드 더스트 (25레이어)"),
        ("ef_ff5_ramuh", "⚡ 라무 — 심판의 번개"),
        ("ef_ff5_leviathan", "🌊 리바이어선 — 대회오리"),
        ("ef_ff5_phoenix", "🕊 피닉스 — 전생의 불꽃 (32레이어·라스터)"),
        ("ef_ff5_titan", "⛰ 타이탄 — 대지의 분노 (최대 지진 진동)"),
        ("ef_ff5_carbuncle", "💎 카벙클 — 루비의 빛"),
        ("ef_ff5_syldra", "⛈ 실드라 — 썬더스톰"),
        ("ef_ff5_golem", "🗿 골렘 — 어스 월 (26레이어)"),
        ("ef_ff5_catoblepas", "👁 카토블레파스 — 악마의 눈동자"),
        ("ef_ff5_fatchocobo", "🐥 뚱보 초코보"),
        ("ef_ff5_sylph", "🧚 실프 — 속삭이는 바람"),
        ("ef_ff5_remora", "🐟 레모라 — 달라붙기"),
        ("ef_ff0_meteor", "☄ 메테오 (시공 Lv.6)"),
        ("ef_ff0_flare", "💥 플레어 (흑마법 Lv.6)"),
        ("ef_ff0_holy", "✨ 홀리 (백마법 Lv.6 · 46레이어!)"),
        ("ef_ff0_firaga", "🔥 파이가 (흑마법 Lv.5)"),
        ("ef_ff0_blizzaga", "❄ 블리자가 (흑마법 Lv.5)"),
        ("ef_ff5_sbthundaga", "⚡ 마법검 선더가"),
        ("ef_ff5_atomicray", "☢ 아토믹 레이 (청마법/오메가)"),
        ("ef_ff5_mightyguard", "🛡 마이티 가드 (청마법 · 30레이어)"),
        ("ef_ff5_zeninage", "🪙 동전 던지기 (사무라이)"),
        ("ef_ff0_curaga", "💚 케알가 (백마법)"),
        ("ef_ff0_fire", "🔥 파이어 (흑마법 Lv.1)"),
        ("ef_ff5_graviga", "🌀 그라비가 (시공 · 극좌표 POLAR_ON 소용돌이)"),
        ("ef_ff5_lastbossend", "🌌 네오 엑스데스 소멸 (최종보스 디졸브)"),
        ("encount_bossec", "⚡ 차원의 틈 보스 인카운터 (실제 Unity VFX)"),
        ("encount_dungeon", "💎 던전 파편 인카운터 (3D 7메쉬 파쇄)"),
    ]
    # Load Phase 13 + Phase 15 Authentic VFX Audio & Battle BGM manifest (artifacts/ff5/vfx/vfx_audio_manifest.json)
    vfx_audio_manifest_path = vfx_root / "vfx_audio_manifest.json"
    vfx_audio_manifest = (
        json.loads(vfx_audio_manifest_path.read_text(encoding="utf-8"))
        if vfx_audio_manifest_path.exists()
        else {}
    )
    vfx_audio_by_an = vfx_audio_manifest.get("vfx_audio", {})
    se_by_id = vfx_audio_manifest.get("se_by_id", {})
    wav_se_src_dir = assets_root / "audio_wav" / "se"
    wav_bgm_src_dir = assets_root / "audio_wav" / "bgm"
    web_se_out_dir = out_dir / "audio" / "se"
    web_bgm_out_dir = out_dir / "audio" / "bgm"
    web_se_bundled: Set[str] = set()
    web_se_bytes = 0
    web_bgm_bytes = 0

    def _bundle_se_wav(wav_name: str) -> bool:
        nonlocal web_se_bytes
        if not wav_name:
            return False
        if wav_name in web_se_bundled:
            return True
        sp = wav_se_src_dir / wav_name
        if not sp.exists():
            return False
        sz = export_web_wav(sp, web_se_out_dir / wav_name, downsample_2x=True, to_mono=True)
        web_se_bundled.add(wav_name)
        web_se_bytes += sz
        return True

    def _compact_vfx(vd: dict, is_extra: bool = False) -> dict:
        an = vd["asset_name"]
        for tname in vd.get("textures", []):
            if tname and tname not in vfx_textures_copied:
                sp = vfx_png_src / tname
                if sp.exists():
                    dst = vfx_png_out / tname
                    if not dst.exists() or dst.stat().st_size != sp.stat().st_size:
                        shutil.copy2(sp, dst)
                    vfx_textures_copied.add(tname)

        # Phase 16: Keep layers that start inactive IF an AnimationClip activates them or an ancestor!
        nodes_raw = vd.get("nodes", [])
        node_by_id = {nd["id"]: nd for nd in nodes_raw}
        clips_raw = vd.get("anim_clips", [])
        active_anim_nids: Set[int] = set()
        for ac in clips_raw:
            for tr in ac.get("tracks", []):
                if tr.get("prop") == "active":
                    active_anim_nids.add(int(tr["nid"]))

        def _is_layer_reachable(layer: dict) -> bool:
            if layer.get("active", True) or layer.get("is_sub_target", False):
                return True
            cur = layer.get("nid", -1)
            while cur >= 0:
                if cur in active_anim_nids:
                    return True
                nd = node_by_id.get(cur)
                if not nd:
                    break
                cur = nd.get("p", -1)
            return False

        comp_ps = []
        for pl in vd.get("particle_layers", []):
            if not _is_layer_reachable(pl):
                continue
            m = pl.get("material", {})
            m_out: Dict[str, object] = {
                "t": m.get("texture", ""),
                "tw": m.get("tex_w", 0),
                "th": m.get("tex_h", 0),
                "b": m.get("blend", "additive"),
                "b2a": 1 if m.get("base_to_alpha") else 0,
                "gr": 1 if m.get("use_gradient") else 0,
                "c": m.get("colors", {}),
            }
            sc_uv = m.get("scroll", [0.0, 0.0])
            if sc_uv and (abs(sc_uv[0]) > 1e-4 or abs(sc_uv[1]) > 1e-4):
                m_out["sc"] = sc_uv
            if m.get("premul_alpha"):
                m_out["pm"] = 1
            if m.get("dissolve"):
                m_out["dis"] = 1
            if m.get("use_mask") and m.get("mask_texture"):
                mt_name = m["mask_texture"]
                m_out["mt"] = mt_name
                if mt_name not in vfx_textures_copied:
                    sp_m = vfx_png_src / mt_name
                    if sp_m.exists():
                        dst_m = vfx_png_out / mt_name
                        if not dst_m.exists() or dst_m.stat().st_size != sp_m.stat().st_size:
                            shutil.copy2(sp_m, dst_m)
                        vfx_textures_copied.add(mt_name)
                msc = m.get("mask_scroll", [0.0, 0.0])
                if msc and (abs(msc[0]) > 1e-4 or abs(msc[1]) > 1e-4):
                    m_out["msc"] = msc
            if m.get("use_noise") and m.get("noise_texture"):
                nt_name = m["noise_texture"]
                m_out["nt"] = nt_name
                if nt_name not in vfx_textures_copied:
                    sp_n = vfx_png_src / nt_name
                    if sp_n.exists():
                        dst_n = vfx_png_out / nt_name
                        if not dst_n.exists() or dst_n.stat().st_size != sp_n.stat().st_size:
                            shutil.copy2(sp_n, dst_n)
                        vfx_textures_copied.add(nt_name)
                if m.get("noise_scale", 0.0) > 0:
                    m_out["nsc"] = m["noise_scale"]
                nscr = m.get("noise_scroll", [0.0, 0.0])
                if nscr and (abs(nscr[0]) > 1e-4 or abs(nscr[1]) > 1e-4):
                    m_out["nscr"] = nscr
            if m.get("polar"):
                m_out["pol"] = 1
            if m.get("alpha_reduction"):
                m_out["ar"] = 1
            if m.get("scale_with_alpha"):
                m_out["swa"] = 1
            if m.get("alpha_edge"):
                m_out["ae"] = 1
                if m.get("edge_width", 0.0) > 0:
                    m_out["aew"] = m["edge_width"]
            if m.get("cutoff"):
                m_out["co"] = 1
            if m.get("pixelate"):
                m_out["px"] = 1
            if m.get("color_reduction"):
                m_out["cr"] = 1
            tl_uv = m.get("tile", [1.0, 1.0])
            if tl_uv and (abs(tl_uv[0] - 1.0) > 1e-2 or abs(tl_uv[1] - 1.0) > 1e-2):
                m_out["tl"] = tl_uv
            if m.get("emission", 0.0) and abs(float(m.get("emission", 0.0))) > 1e-3:
                m_out["em"] = m.get("emission", 0.0)

            ps_item: Dict[str, object] = {
                "nid": pl.get("nid", -1),
                "n": pl["name"],
                "a": 1 if pl.get("active", True) else 0,
                "u": pl.get("usage_type", 0),
                "dv": pl.get("delay_view", 0.0),
                "cam": pl.get("camera_type", 0),
                "p": pl.get("pos", [0, 0, 0])[:2],
                "sc": pl.get("scale", [1, 1, 1])[:2],
                "rz": pl.get("rot_z", 0),
                "ord": pl.get("sorting_order", 0),
                "rm": pl.get("render_mode", 0),
                "dur": pl.get("duration", 1.0),
                "loop": 1 if pl.get("looping") else 0,
                "ss": pl.get("sim_speed", 1.0),
                "del": pl.get("delay", {"mode": 0, "min": 0, "max": 0}),
                "life": pl.get("lifetime", {"mode": 0, "min": 0.5, "max": 0.5}),
                "spd": pl.get("speed", {"mode": 0, "min": 0, "max": 0}),
                "sz": pl.get("size", {"mode": 0, "min": 1, "max": 1}),
                "rot": pl.get("rotation", {"mode": 0, "min": 0, "max": 0}),
                "grav": pl.get("gravity", {"mode": 0, "min": 0, "max": 0}),
                "scol": pl.get("start_color"),
                "col": pl.get("color_over_life"),
                "sol": pl.get("size_over_life"),
                "rol": pl.get("rot_over_life"),
                "vol": pl.get("vel_over_life"),
                "em": 1 if pl.get("emission_enabled", True) else 0,
                "rate": pl.get("rate", {"mode": 0, "min": 0, "max": 0}),
                "bst": pl.get("bursts", []),
                "shp": pl.get("shape", {"enabled": False}),
                "uv": pl.get("uv", {"enabled": False}),
                "m": m_out,
            }
            if pl.get("size3d") and pl.get("size_y"):
                ps_item["szy"] = pl["size_y"]
            if pl.get("render_mode") == 1:
                ps_item["lsc"] = pl.get("length_scale", 2.0)
                ps_item["vsc"] = pl.get("velocity_scale", 0.0)
            if pl.get("render_mode") == 4 and pl.get("mesh_arch"):
                ps_item["mesh"] = pl["mesh_arch"]
                if pl.get("mesh_name"):
                    ps_item["mn"] = pl["mesh_name"]
            if pl.get("world_space"):
                ps_item["wsp"] = 1
            if pl.get("clamp_vel"):
                ps_item["cv"] = pl["clamp_vel"]
            if pl.get("noise"):
                ps_item["ns"] = pl["noise"]
            if pl.get("p_trail"):
                ps_item["ptl"] = pl["p_trail"]
            if pl.get("force"):
                ps_item["frc"] = pl["force"]
            if pl.get("sub_emitters"):
                ps_item["subs"] = pl["sub_emitters"]
            if pl.get("is_sub_target"):
                ps_item["subt"] = 1
            comp_ps.append(ps_item)

        comp_spr = []
        for sl in vd.get("sprite_layers", []):
            if not _is_layer_reachable(sl):
                continue
            sp_meta = sl.get("sprite") or {}
            comp_spr.append({
                "nid": sl.get("nid", -1),
                "n": sl["name"],
                "a": 1 if sl.get("active", True) else 0,
                "u": sl.get("usage_type", 0),
                "dv": sl.get("delay_view", 0.0),
                "p": sl.get("pos", [0, 0, 0])[:2],
                "sc": sl.get("scale", [1, 1, 1])[:2],
                "rz": sl.get("rot_z", 0),
                "ord": sl.get("sorting_order", 0),
                "col": sl.get("color", [1, 1, 1, 1]),
                "fx": 1 if sl.get("flip_x") else 0,
                "t": sl.get("texture", ""),
                "b": sl.get("blend", "alpha"),
                "tw": sp_meta.get("tex_w", 0),
                "th": sp_meta.get("tex_h", 0),
                "r": sp_meta.get("rect", [0, 0, 0, 0]),
            })

        comp_trails = []
        for tl in vd.get("trail_layers", []):
            if not _is_layer_reachable(tl):
                continue
            tm = tl.get("material", {})
            comp_trails.append({
                "nid": tl.get("nid", -1),
                "n": tl["name"],
                "a": 1 if tl.get("active", True) else 0,
                "u": tl.get("usage_type", 0),
                "dv": tl.get("delay_view", 0.0),
                "p": tl.get("pos", [0, 0, 0])[:2],
                "ord": tl.get("sorting_order", 0),
                "t": tl.get("time", 0.4),
                "w": tl.get("width", 4.0),
                "wc": tl.get("width_curve", []),
                "cg": tl.get("color_gradient"),
                "m": {
                    "t": tm.get("texture", ""),
                    "b": tm.get("blend", "additive"),
                    "c": tm.get("colors", {}),
                },
            })

        comp_clips = []
        total_tracks = 0
        for ac in clips_raw:
            trks = ac.get("tracks", [])
            total_tracks += len(trks)
            ce: Dict[str, object] = {
                "n": ac.get("name", ""),
                "rn": ac.get("root_nid", -1),
                "dv": ac.get("delay_view", 0.0),
                "st": ac.get("stop_time", 0.0),
                "tr": trks,
            }
            if ac.get("sprites"):
                ce["spr"] = ac["sprites"]
            comp_clips.append(ce)

        # Compact scene graph nodes [id, parent_id, lx, ly, sx, sy, lrz, local_active, usage, delay_view]
        # Only serialize nodes when AnimationClips or TrailRenderers actually use hierarchical evaluation
        comp_nodes = []
        if total_tracks > 0 or comp_trails:
            for nd in nodes_raw:
                lp = nd.get("lp", [0, 0, 0])
                ls = nd.get("ls", [1, 1, 1])
                comp_nodes.append([
                    nd["id"], nd["p"],
                    lp[0], lp[1], ls[0], ls[1],
                    nd.get("lrz", 0), nd.get("a", 1),
                    nd.get("u", 0), nd.get("dv", 0.0),
                ])

        # Phase 13 + 15: Attach authentic FF5 timed SE cues + SEAD sabf_vol + 48-bar waveform!
        va = vfx_audio_by_an.get(an, {}) if not is_extra else {}
        cues_out = []
        for cue in va.get("cues", []):
            wf_name = cue.get("wav", "")
            sid = int(cue.get("se_id", 0))
            smeta = se_by_id.get(str(sid), {})
            if _bundle_se_wav(wf_name):
                cues_out.append({
                    "t": round(float(cue.get("delay", 0.0)), 3),
                    "id": sid,
                    "f": wf_name,
                    "d": round(float(cue.get("duration", 0.0)), 3),
                    "vol": round(float(smeta.get("sead_vol", 1.0)), 3),
                    "wf": smeta.get("waveform", []),
                })
        cse_out = None
        cmeta = va.get("critical_se")
        if cmeta and _bundle_se_wav(cmeta.get("wav", "")):
            csid = int(cmeta["se_id"])
            csmeta = se_by_id.get(str(csid), {})
            cse_out = {
                "id": csid,
                "f": cmeta["wav"],
                "d": round(float(csmeta.get("duration_sec", 0.0)), 3),
                "vol": round(float(csmeta.get("sead_vol", 1.0)), 3),
                "wf": csmeta.get("waveform", []),
            }
        out_entry = {
            "an": an,
            "pt": vd.get("position_type", 0),
            "dt": vd.get("display_type", 0),
            "se": vd.get("se_asset_id", 0),
            "cues": cues_out,
            "cse": cse_out,
            "dur": vd.get("duration", 1.2),
            "sfx": vd.get("screen_fx", []),
            "clips": comp_clips,
            "nodes": comp_nodes,
            "trails": comp_trails,
            "spr": comp_spr,
            "ps": comp_ps,
        }
        if is_extra:
            out_entry["ex"] = 1
        return out_entry

    if vfx_effects_dir.exists():
        for jf in sorted(vfx_effects_dir.glob("*.json")):
            vd = json.loads(jf.read_text(encoding="utf-8"))
            vfx_bundle[vd["asset_name"]] = _compact_vfx(vd, is_extra=False)

    if vfx_extra_dir.exists():
        for jf in sorted(vfx_extra_dir.glob("*.json")):
            vd = json.loads(jf.read_text(encoding="utf-8"))
            an = vd["asset_name"]
            if an not in vfx_bundle:
                vfx_bundle[an] = _compact_vfx(vd, is_extra=True)
                vfx_extra_keys.add(an)

    # Phase 19: Also bundle ALL 6 authentic encount_*.bundle Unity VFXs (472 + 6 = 478/478!)
    vfx_encount_dir = vfx_root / "effects_encount"
    vfx_encount_keys: Set[str] = set()
    if vfx_encount_dir.exists():
        for jf in sorted(vfx_encount_dir.glob("*.json")):
            vd = json.loads(jf.read_text(encoding="utf-8"))
            an = vd["asset_name"]
            if an not in vfx_bundle:
                vfx_bundle[an] = _compact_vfx(vd, is_extra=True)
                vfx_extra_keys.add(an)
                vfx_encount_keys.add(an)

    # Phase 19: Bundle authentic condition_effect_assets_all Status Sprites (Blind, Poison, Venom)!
    condition_sprites: Dict[str, str] = {}
    for skey, fname in (
        ("blind", "Common_Conditon_Effect_Blind.png"),
        ("poison", "Common_Conditon_Effect_Poison.png"),
        ("venom", "Common_Conditon_Effect_Venom.png"),
    ):
        sp_c = vfx_png_src / fname
        if sp_c.exists():
            dst_c = vfx_png_out / fname
            if not dst_c.exists() or dst_c.stat().st_size != sp_c.stat().st_size:
                shutil.copy2(sp_c, dst_c)
            vfx_textures_copied.add(fname)
            condition_sprites[skey] = f"sprites/vfx/{fname}"

    # Phase 15: Bundle ALL audible SEs (527/536 non-silent WAVs) for the full VFX & Sound Studio!
    se_group_counts: collections.Counter = collections.Counter()
    se_catalog_list: List[dict] = []
    for sid_str, smeta in sorted(se_by_id.items(), key=lambda kv: int(kv[0])):
        wf_name = smeta.get("wav_name", "")
        is_sil = bool(smeta.get("is_silent", False))
        grp = smeta.get("bundle_group", smeta.get("se_name", "unknown"))
        se_group_counts[grp] += 1
        bundled_ok = False if is_sil else _bundle_se_wav(wf_name)
        se_catalog_list.append({
            "id": int(smeta.get("id", sid_str)),
            "grp": grp,
            "f": wf_name,
            "stem": smeta.get("stem", wf_name.replace(".wav", "")),
            "d": round(float(smeta.get("duration_sec", 0.0)), 3),
            "vol": round(float(smeta.get("sead_vol", 1.0)), 3),
            "pk": round(float(smeta.get("peak", 0.0)), 3),
            "rms": round(float(smeta.get("rms", 0.0)), 3),
            "loop": 1 if smeta.get("has_loop") else 0,
            "silent": 1 if is_sil else 0,
            "ok": 1 if bundled_ok else 0,
            "wf": smeta.get("waveform", []),
        })

    # Bundle resident/system UI battle SEs (now mapped to REAL audible chanting SEs!) & ALL 12 iconic FF5 BGMs
    ui_se_web: Dict[str, dict] = {}
    for uk, umeta in vfx_audio_manifest.get("ui_battle_se", {}).items():
        wf_name = umeta.get("wav", "")
        sid = int(umeta["se_id"])
        smeta = se_by_id.get(str(sid), {})
        if _bundle_se_wav(wf_name):
            ui_se_web[uk] = {
                "id": sid,
                "f": wf_name,
                "d": round(float(umeta.get("duration", 0.0)), 3),
                "vol": round(float(smeta.get("sead_vol", 1.0)), 3),
            }

    bgms_web: Dict[str, dict] = {}
    bgms_studio: Dict[str, dict] = {}
    for bkey, bmeta in vfx_audio_manifest.get("battle_bgms", {}).items():
        src_bgm = wav_bgm_src_dir / bmeta["wav_name"]
        if src_bgm.exists():
            web_name = f"{bkey}.wav"
            sz = export_web_wav(src_bgm, web_bgm_out_dir / web_name, downsample_2x=True, to_mono=True)
            web_bgm_bytes += sz
            b_entry = {
                "f": web_name,
                "orig": bmeta["wav_name"],
                "title": bmeta["title"],
                "desc": bmeta["desc"],
                "dur": bmeta["duration_sec"],
                "ls": bmeta.get("loop_start_sec"),
                "le": bmeta.get("loop_end_sec"),
                "vol": round(float(bmeta.get("mabf_vol", 0.60)), 3),
            }
            bgms_web[bkey] = b_entry
            bgms_studio[bkey] = {**b_entry, "wf": bmeta.get("waveform", [])}

    vfx_index = [
        {
            "an": an,
            "dur": vd["dur"],
            "ps": len(vd["ps"]),
            "spr": len(vd["spr"]),
            "tr": len(vd.get("trails", [])),
            "ac": sum(len(c.get("tr", [])) for c in vd.get("clips", [])),
            "sfx": len(vd["sfx"]),
            "se": len(vd.get("cues", [])),
        }
        for an, vd in sorted(vfx_bundle.items())
        if an not in vfx_extra_keys
    ]
    vfx_extra_index = [
        {
            "an": an,
            "dur": vd["dur"],
            "ps": len(vd["ps"]),
            "spr": len(vd["spr"]),
            "tr": len(vd.get("trails", [])),
            "ac": sum(len(c.get("tr", [])) for c in vd.get("clips", [])),
            "sfx": len(vd["sfx"]),
            "se": 0,
            "ex": 1,
        }
        for an, vd in sorted(vfx_bundle.items())
        if an in vfx_extra_keys
    ]

    cat_counts = collections.Counter(e["category"] for e in entries)

    catalog = {
        "meta": {
            "title": "FINAL FANTASY V Pixel Remaster — 마법·스킬·어빌리티 실측 일람표 & 원작 전투 시뮬레이터",
            "source": "FINAL-FANTASY-V-PIXEL-REMASTER-APK-1.0.2 (Unity 2019.4 / master_assets_all / battle_extra_data / ef_*.bundle / libsead.so HCA v2.0 / libil2cpp.so)",
            "total_entries": len(entries),
            "total_jobs": len(jobs_out),
            "total_vfx": len(vfx_index),
            "total_extra_vfx": len(vfx_extra_index),
            "total_vfx_all": len(vfx_bundle),
            "total_se_wavs": len(web_se_bundled),
            "total_battle_bgms": len(bgms_web),
            "category_counts": dict(cat_counts),
        },
        "battle_sim": {
            "backgrounds": sim_bgs,
            "party": sim_party,
            "party_job_sprites": party_job_sprites,
            "party_status_sprites": party_status_sprites,
            "weapons": sim_weapons,
            "armors": sim_armors,
            "chanting_vfx": p14.get("chanting_vfx", {}),
            "status_vfx": p14.get("status_vfx", {}),
            "condition_sprites": condition_sprites,
            "random_tables": p14.get("random_tables", {}),
            "encounters": encounters_spec,
            "monsters": encounters_spec,  # backward-compatible alias
            "ai_abilities": ai_abilities,
            "boss_messages": boss_messages,
            "mix_ingredients": mix_ingredients,
            "mix_recipes": mix_recipes,
            "fx_sprites": sim_fx,
            "sword_sprite": sword_rel,
            "vfx_showcase": [{"an": an, "label": lbl} for an, lbl in vfx_showcase if an in vfx_bundle],
            "vfx_index": vfx_index,
            "vfx_extra_index": vfx_extra_index,
            "audio": {
                "se_base": "audio/se/",
                "bgm_base": "audio/bgm/",
                "ui_se": ui_se_web,
                "bgms": bgms_web,
                "total_se_bundled": len(web_se_bundled),
                "total_se_catalog": len(se_catalog_list),
            },
        },
        "attributes": list(ATTR_META.values()),
        "jobs": jobs_out,
        "entries": entries,
    }

    audio_catalog = {
        "meta": {
            "total_se": len(se_catalog_list),
            "audible_se": sum(1 for x in se_catalog_list if not x["silent"]),
            "silent_dummies": sum(1 for x in se_catalog_list if x["silent"]),
            "clipped_se": int(vfx_audio_manifest.get("meta", {}).get("se_clipped_count", 0)),
            "total_bgms": len(bgms_studio),
            "battle_vfx": len(vfx_index),
            "extra_event_vfx": len(vfx_extra_index),
            "total_ef_bundles": len(vfx_bundle),
        },
        "groups": [{"name": g, "count": cnt} for g, cnt in se_group_counts.most_common()],
        "se_list": se_catalog_list,
        "bgms": bgms_studio,
        "extra_vfx": vfx_extra_index,
    }

    data_out = out_dir / "data"
    data_out.mkdir(parents=True, exist_ok=True)
    (data_out / "catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    if vfx_bundle:
        (data_out / "vfx.json").write_text(json.dumps(vfx_bundle, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (data_out / "audio_catalog.json").write_text(json.dumps(audio_catalog, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    for fname in ("index.html", "styles.css", "app.js", "ff5-battle-engine.js", "ff5-vfx-player.js", "ff5-audio-player.js", "battle-sim.js"):
        src = frontend_src / fname
        if src.exists():
            shutil.copy2(src, out_dir / fname)

    return {
        "entries": len(entries),
        "jobs": len(jobs_out),
        "job_sprites": job_sprites_copied,
        "party_job_sprites": party_job_sprites_copied,
        "sim_weapons": len(sim_weapons),
        "sim_armors": len(sim_armors),
        "sim_bgs": len(sim_bgs),
        "sim_encounters": len(encounters_spec),
        "ai_abilities": len(ai_abilities),
        "boss_messages": len(boss_messages),
        "sim_fx": len(sim_fx),
        "vfx_bundled": len(vfx_index),
        "vfx_extra_bundled": len(vfx_extra_index),
        "vfx_total_bundled": len(vfx_bundle),
        "vfx_pngs": len(vfx_textures_copied),
        "web_se_wavs": len(web_se_bundled),
        "web_se_mb": round(web_se_bytes / 1e6, 2),
        "web_bgm_wavs": len(bgms_web),
        "web_bgm_mb": round(web_bgm_bytes / 1e6, 2),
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
