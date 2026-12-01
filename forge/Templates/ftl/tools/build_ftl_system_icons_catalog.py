#!/usr/bin/env python3
"""
Build a 100% self-contained FTL: Faster Than Light Original System Icons State Matrix Web Page:
  forge/Templates/ftl/offline_catalog/system_icons/index.html

Extracts ALL 234 original PNG icons under img/icons/ from C:/Temp/FTL/ftl.dat.vanilla:
  - All 16 official FTL ship systems (12 Main + 4 Subsystems) x 12 states
    (base, green1, green2, grey1, grey2, orange1, orange2, red1, red2, blue1, overlay, overlay2)
  - Legacy weapons2 variant (8 states)
  - All 48 special status, hacking, fire, sabotage, glow, and locking ring/octa overlays
"""
from __future__ import annotations

import base64
import json
import pathlib
import struct
import zlib
from typing import Any

ROOT = pathlib.Path(__file__).resolve().parents[1]
TOOLS_DIR = pathlib.Path(__file__).resolve().parent
TEMPLATE_PATH = TOOLS_DIR / "ftl_system_icons_template.html"
OUT_DIR = ROOT / "offline_catalog" / "system_icons"
OUT_HTML = OUT_DIR / "index.html"
OUT_AUDIT_JSON = OUT_DIR / "ftl_system_icons_audit.json"
VANILLA_DAT_CANDIDATES = [
    pathlib.Path("C:/Temp/FTL/ftl.dat.vanilla"),
    pathlib.Path("C:/Temp/FTL/ftl.dat"),
]

STATE_COLUMNS = [
    {"id": "base",     "labelKo": "기준",       "labelEn": "Base",      "group": "core",    "cond": "기본 기준 심볼 (48×48)"},
    {"id": "green1",   "labelKo": "가동 ON",    "labelEn": "Green 1",   "group": "core",    "cond": "전력 인가 · 정상 가동"},
    {"id": "green2",   "labelKo": "가동·강조",  "labelEn": "Green 2",   "group": "hover",   "cond": "정상 가동 호버 / 활성 강조"},
    {"id": "grey1",    "labelKo": "미전력 OFF", "labelEn": "Grey 1",    "group": "core",    "cond": "전력 0 (비활성 대기)"},
    {"id": "grey2",    "labelKo": "미전력·강조","labelEn": "Grey 2",    "group": "hover",   "cond": "미전력 호버 / 포커스"},
    {"id": "orange1",  "labelKo": "부분 파손",  "labelEn": "Orange 1",  "group": "core",    "cond": "0 < damage < level (일부 손상)"},
    {"id": "orange2",  "labelKo": "파손·강조",  "labelEn": "Orange 2",  "group": "hover",   "cond": "부분 파손 호버 / 경고 강조"},
    {"id": "red1",     "labelKo": "완전 파괴",  "labelEn": "Red 1",     "group": "core",    "cond": "damage >= level (가동 불가)"},
    {"id": "red2",     "labelKo": "파괴·강조",  "labelEn": "Red 2",     "group": "hover",   "cond": "완전 파괴 호버 / 위험 강조"},
    {"id": "blue1",    "labelKo": "이온 잠금",  "labelEn": "Blue 1",    "group": "core",    "cond": "ion_level > 0 (이온·펄사 잠금)"},
    {"id": "overlay",  "labelKo": "선실 데칼",  "labelEn": "Overlay",   "group": "overlay", "cond": "선실 중앙 반투명 표시 (32×32)"},
    {"id": "overlay2", "labelKo": "선실 보조",  "labelEn": "Overlay 2", "group": "overlay", "cond": "선실 강조·보조 데칼 (32×32)"},
]

SYSTEM_ORDER = [
    {"id": "shields",    "nameKo": "방어막",       "nameEn": "Shields",         "kind": "main", "maxLvl": 8, "desc": "에너지 방어막 보호층 생성 (2전력당 1층, 최대 4층)"},
    {"id": "engines",    "nameKo": "엔진",         "nameEn": "Engines",         "kind": "main", "maxLvl": 8, "desc": "함선 회피율 및 FTL 점프 충전 속도 결정"},
    {"id": "oxygen",     "nameKo": "산소 공급",    "nameEn": "Oxygen (O2)",     "kind": "main", "maxLvl": 3, "desc": "전 선실 산소 유지 및 화재/파열 회복"},
    {"id": "weapons",    "nameKo": "무기 관제",    "nameEn": "Weapon Control",  "kind": "main", "maxLvl": 8, "desc": "장착 무기 전력 분배 및 충전 가동"},
    {"id": "drones",     "nameKo": "드론 관제",    "nameEn": "Drone Control",   "kind": "main", "maxLvl": 8, "desc": "공격·방어·수리·선실 드론 배치 및 운용"},
    {"id": "medbay",     "nameKo": "의무실",       "nameEn": "Medbay",          "kind": "main", "maxLvl": 3, "desc": "선실 내 아군 승무원 고속 치료 (6.4/9.6/19.2 HP/s)"},
    {"id": "clonebay",   "nameKo": "클론베이",     "nameEn": "Clone Bay",       "kind": "main", "maxLvl": 3, "desc": "사망 승무원 자동 복제 (12/9/7s) 및 점프 회복"},
    {"id": "teleporter", "nameKo": "텔레포터",     "nameEn": "Crew Teleporter", "kind": "main", "maxLvl": 3, "desc": "아군 승무원 적함 침투 전송 및 긴급 회수"},
    {"id": "cloaking",   "nameKo": "은폐 장치",    "nameEn": "Cloaking",        "kind": "main", "maxLvl": 3, "desc": "회피 +60% & 적 무기 충전 정지 (5/10/15s)"},
    {"id": "artillery",  "nameKo": "주포 (아틸러리)","nameEn": "Artillery",      "kind": "main", "maxLvl": 4, "desc": "실드 관통 특수 함포 자동 충전 발사"},
    {"id": "hacking",    "nameKo": "해킹",         "nameEn": "Hacking",         "kind": "main", "maxLvl": 3, "desc": "적 선실 문 봉쇄 및 대상 시스템 무력화·역류"},
    {"id": "mind",       "nameKo": "정신 지배",    "nameEn": "Mind Control",    "kind": "main", "maxLvl": 3, "desc": "적 승무원 일시 아군화 및 공격력/체력 증폭"},
    {"id": "pilot",      "nameKo": "조종실",       "nameEn": "Piloting",        "kind": "sub",  "maxLvl": 3, "desc": "서브시스템 · FTL 점프 가능 및 무인 자동 회피"},
    {"id": "sensors",    "nameKo": "센서",         "nameEn": "Sensors",         "kind": "sub",  "maxLvl": 3, "desc": "서브시스템 · 아군/적 선실 시야·무기 충전·전력 탐지"},
    {"id": "doors",      "nameKo": "격벽 문",      "nameEn": "Door System",     "kind": "sub",  "maxLvl": 3, "desc": "서브시스템 · 원격 에어락 개폐 및 강화 격벽 방어"},
    {"id": "battery",    "nameKo": "보조 배터리",  "nameEn": "Backup Battery",  "kind": "sub",  "maxLvl": 2, "desc": "서브시스템 · 30초간 임시 반응로 +2/+4 전력 공급"},
    {"id": "weapons2",   "nameKo": "무기 (구형 대체)","nameEn": "Weapons (Alt)", "kind": "alt",  "maxLvl": 8, "desc": "원작 아카이브 내장 대체 무기 아이콘 세트 (8상태)"},
]

SPECIAL_GROUPS = [
    {
        "id": "status_overlays",
        "titleKo": "상태 · 해킹 · 화재 · 침투 오버레이",
        "items": [
            ("icons/s_hacked.png", "해킹 기본 (Hacked)"),
            ("icons/s_hacked1.png", "해킹 펄스 1"),
            ("icons/s_hacked2.png", "해킹 펄스 2"),
            ("icons/s_hacked3.png", "해킹 펄스 3"),
            ("icons/s_fire2.png", "선실 화재 경고"),
            ("icons/s_sabatoge.png", "적 침투 파괴 경고"),
            ("icons/s_combat_overlay.png", "전투 스킬 오버레이"),
            ("icons/s_repair_overlay.png", "수리 스킬 오버레이"),
            ("icons/arrow.png", "UI 방향 화살표"),
            ("icons/bar_backgroundglow.png", "전력바 기본 글로우"),
            ("icons/bar_backgroundglow_blue.png", "전력바 이온 글로우"),
            ("icons/bar_backgroundglow_red.png", "전력바 파괴 글로우"),
        ],
    },
    {
        "id": "locking_ring",
        "titleKo": "원형 이온 잠금 링 (Ion Lock Ring 1~9)",
        "items": [
            ("icons/locking/s_lock.png", "잠금 자물쇠 (기본)"),
            ("icons/locking/s_ring_timer.png", "원형 타이머 마스크"),
            *[(f"icons/locking/s_ring_{i}_base.png", f"이온 링 Lv.{i}") for i in range(1, 10)],
        ],
    },
    {
        "id": "locking_octa",
        "titleKo": "팔각 쿨다운 잠금 링 (Cooldown Octa 1~9)",
        "items": [
            ("icons/locking/s_lock_white.png", "잠금 자물쇠 (화이트)"),
            ("icons/locking/s_octa_timer.png", "팔각 타이머 마스크"),
            *[(f"icons/locking/s_octa_{i}_base.png", f"팔각 링 Lv.{i}") for i in range(1, 10)],
        ],
    },
]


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


def png_dims(raw: bytes) -> list[int]:
    if len(raw) >= 24 and raw[:8] == b"\x89PNG\r\n\x1a\n":
        w, h = struct.unpack(">II", raw[16:24])
        return [w, h]
    return [0, 0]


def main() -> None:
    dat_path = next((p for p in VANILLA_DAT_CANDIDATES if p.exists()), None)
    if dat_path is None:
        raise FileNotFoundError("Could not locate C:/Temp/FTL/ftl.dat.vanilla")

    entries = read_pkg_bytes(dat_path.read_bytes())

    icon_bank: dict[str, str] = {}
    icon_dims: dict[str, list[int]] = {}
    missing: list[str] = []

    def load_icon(rel: str) -> bool:
        if rel in icon_bank:
            return True
        full = "img/" + rel
        if full not in entries:
            return False
        raw = entries[full]
        icon_bank[rel] = "data:image/png;base64," + base64.b64encode(raw).decode("ascii")
        icon_dims[rel] = png_dims(raw)
        return True

    # Load ALL img/icons/**/*.png so 100% of original icons are verified & embedded
    all_pkg_icons = sorted(k[len("img/"):] for k in entries if k.startswith("img/icons/") and k.endswith(".png"))
    for rel in all_pkg_icons:
        load_icon(rel)

    systems_out: list[dict[str, Any]] = []
    total_cells_present = 0

    for s in SYSTEM_ORDER:
        sid = s["id"]
        states_map: dict[str, dict[str, Any] | None] = {}
        for col in STATE_COLUMNS:
            st = col["id"]
            rel = f"icons/s_{sid}.png" if st == "base" else f"icons/s_{sid}_{st}.png"
            if rel in icon_bank:
                states_map[st] = {
                    "path": rel,
                    "fullPath": "img/" + rel,
                    "dims": icon_dims[rel],
                }
                total_cells_present += 1
            else:
                states_map[st] = None
                if s["kind"] != "alt":
                    missing.append(rel)

        systems_out.append({
            **s,
            "states": states_map,
        })

    specials_out: list[dict[str, Any]] = []
    special_count = 0
    for grp in SPECIAL_GROUPS:
        g_items = []
        for rel, label in grp["items"]:
            if rel in icon_bank:
                g_items.append({
                    "path": rel,
                    "fullPath": "img/" + rel,
                    "label": label,
                    "dims": icon_dims[rel],
                })
                special_count += 1
            else:
                missing.append(rel)
        specials_out.append({
            "id": grp["id"],
            "titleKo": grp["titleKo"],
            "items": g_items,
        })

    audit = {
        "ok": len(missing) == 0,
        "sourceArchive": dat_path.name,
        "totalPkgIcons": len(all_pkg_icons),
        "embeddedIconCount": len(icon_bank),
        "officialSystemsCount": sum(1 for s in SYSTEM_ORDER if s["kind"] != "alt"),
        "totalSystemRows": len(systems_out),
        "stateColumnCount": len(STATE_COLUMNS),
        "systemStateIconsPresent": total_cells_present,
        "specialIconsCount": special_count,
        "missingIcons": missing,
    }

    payload = {
        "schemaVersion": 1,
        "audit": audit,
        "stateColumns": STATE_COLUMNS,
        "systems": systems_out,
        "specialGroups": specials_out,
        "iconBank": icon_bank,
    }

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    OUT_AUDIT_JSON.write_text(json.dumps(audit, ensure_ascii=False, indent=2), encoding="utf-8")

    template = TEMPLATE_PATH.read_text(encoding="utf-8")
    out_html = template.replace("__FTL_SYSTEM_ICONS_DATA_JSON__", json.dumps(payload, ensure_ascii=False, separators=(",", ":")))
    OUT_HTML.write_text(out_html, encoding="utf-8")
    size_kib = OUT_HTML.stat().st_size / 1024.0
    print(
        f"FTL_SYSTEM_ICONS_OK path={OUT_HTML} size={size_kib:.1f}KiB "
        f"pkg_icons={len(all_pkg_icons)} systems={len(systems_out)} "
        f"state_cells={total_cells_present} specials={special_count} missing={len(missing)}"
    )


if __name__ == "__main__":
    main()
