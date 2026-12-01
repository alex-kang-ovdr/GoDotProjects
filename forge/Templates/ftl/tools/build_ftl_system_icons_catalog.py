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
    {
        "id": "base", "labelKo": "기준", "labelEn": "Base", "group": "core",
        "cond": "기본 기준 심볼 (48×48)",
        "usage": "상점 시스템 구매 슬롯, 업그레이드 화면, 툴팁·도감 헤더 등 중립 대표 아이콘으로 활용",
        "logic": "실시간 전력·손상·이온 상태와 무관한 정적 심볼. 상점(SystemStoreBox)에서 미설치 시스템 판매 카드나 함선 설계창의 시스템 목록 아이콘으로 출력됨.",
    },
    {
        "id": "green1", "labelKo": "가동 ON", "labelEn": "Green 1", "group": "core",
        "cond": "전력 인가 · 정상 가동",
        "usage": "하단 HUD 시스템바 및 선실 아이콘의 기본 정상 가동 상태 표시",
        "logic": "판정 우선순위 최하위(정상): ion_level == 0 && damage == 0 && (power > 0 || 서브시스템). 시스템 기능이 정상 작동하며 전력바가 초록색으로 채워짐.",
    },
    {
        "id": "green2", "labelKo": "가동·강조", "labelEn": "Green 2", "group": "hover",
        "cond": "정상 가동 호버 / 활성 강조",
        "usage": "정상 가동 아이콘에 마우스 커서를 올리거나 전력 조절·발동 포커스 시 하이라이트로 활용",
        "logic": "green1 상태에서 마우스 호버(hover) 또는 클릭 대기 포커스 시 교체 렌더링되어 상호작용 가능(좌클릭 전력+, 우클릭 전력-)임을 즉각 피드백함.",
    },
    {
        "id": "grey1", "labelKo": "미전력 OFF", "labelEn": "Grey 1", "group": "core",
        "cond": "전력 0 (비활성 대기)",
        "usage": "반응로 전력이 배분되지 않아 정지된 주 시스템의 기본 HUD/선실 아이콘으로 활용",
        "logic": "ion_level == 0 && damage == 0 && power == 0인 주 시스템. 기능이 중지되며 무기 충전은 -6.0s/s로 역배수되고(0x40ddcf) 방어막 층은 즉시 해제됨.",
    },
    {
        "id": "grey2", "labelKo": "미전력·강조", "labelEn": "Grey 2", "group": "hover",
        "cond": "미전력 호버 / 포커스",
        "usage": "전력이 꺼진 시스템 아이콘에 마우스를 올렸을 때 전력 인가 가능 상태를 안내하는 하이라이트",
        "logic": "grey1 상태에서 호버 시 점등. 좌클릭하면 가용 반응로 전력을 즉시 배분하여 green1 가동 상태로 전환됨.",
    },
    {
        "id": "orange1", "labelKo": "부분 파손", "labelEn": "Orange 1", "group": "core",
        "cond": "0 < damage < level (일부 손상)",
        "usage": "포격·화재·침투 파괴로 일부 바가 손상되었으나 잔여 레벨이 남아 가동 가능한 상태 표시",
        "logic": "0 < damage < level. 최대 가용 전력이 (level - damage)로 제한되며 승무원이 0.08 bar/s(12.5초/칸, 무인함 1/3속도, 해킹 중 0.5배)로 수리 가능(0x63af10).",
    },
    {
        "id": "orange2", "labelKo": "파손·강조", "labelEn": "Orange 2", "group": "hover",
        "cond": "부분 파손 호버 / 경고 강조",
        "usage": "부분 파손 시스템 호버 또는 수리 필요 경고 점멸 연출에 활용",
        "logic": "orange1 상태에서 마우스 호버 또는 손상 알림 강조 시 교체 출력되어 수리 우선순위 선실임을 시각적으로 부각함.",
    },
    {
        "id": "red1", "labelKo": "완전 파괴", "labelEn": "Red 1", "group": "core",
        "cond": "damage >= level (가동 불가)",
        "usage": "모든 시스템 바가 파괴되어 완전히 마비된 위험 상태의 HUD/선실 아이콘으로 활용",
        "logic": "damage >= level (ion 없을 때 최우선 경고). 전력 배분·기능 전면 정지, 마지막 바 파괴 시 선체 피해 -1 추가(화재·침투 포함). 1바 수리 완료 전까지 재가동 불가.",
    },
    {
        "id": "red2", "labelKo": "파괴·강조", "labelEn": "Red 2", "group": "hover",
        "cond": "완전 파괴 호버 / 위험 강조",
        "usage": "완전 파괴 시스템의 호버 및 긴급 경고 점멸(red1 ↔ red2 교차)에 활용",
        "logic": "red1 상태에서 호버 또는 위험 점멸 타이머에 맞춰 강조 표시되어 즉각 승무원 수리 투입이 필요함을 경고함.",
    },
    {
        "id": "blue1", "labelKo": "이온 잠금", "labelEn": "Blue 1", "group": "core",
        "cond": "ion_level > 0 (이온·펄사 잠금)",
        "usage": "이온 무기·펄사 EMP·특수 시스템 쿨다운 잠금으로 전력 조작이 봉인된 상태 표시",
        "logic": "최상위 시각 우선순위(ion_level > 0 또는 쿨다운 잠금). 이온 1당 5.0초(최대 25.0초 캡) 동안 시스템이 파란색으로 잠기며(0x631cb0), 졸탄 승무원 전력은 이온 면역 유지.",
    },
    {
        "id": "overlay", "labelKo": "선실 데칼", "labelEn": "Overlay", "group": "overlay",
        "cond": "선실 중앙 반투명 표시 (32×32)",
        "usage": "전투 화면 함선 내부 선실 바닥 중앙에 반투명 흰색 워터마크 형태로 고정 출력",
        "logic": "선실(Room) 렌더링 시 바닥 인테리어 PNG 위에 덧그려 어느 방에 어떤 시스템이 배치되어 있는지 즉시 식별하게 함. 상태 색상은 뒤쪽 배경/아이콘과 결합됨.",
    },
    {
        "id": "overlay2", "labelKo": "선실 보조", "labelEn": "Overlay 2", "group": "overlay",
        "cond": "선실 강조·보조 데칼 (32×32)",
        "usage": "무기 조준 대상 지정, 승무원 이동 목표, 해킹/텔레포트 타깃 선택 시 선실 강조 외곽 데칼로 활용",
        "logic": "overlay의 두꺼운 외곽선/보조 변형. 적 함선 선실 조준이나 아군 시스템 방 선택 시 시인성을 높이기 위해 합성 출력됨.",
    },
]

SYSTEM_ORDER = [
    {"id": "shields",    "nameKo": "방어막",       "nameEn": "Shields",         "kind": "main", "maxLvl": 8, "desc": "에너지 방어막 보호층 생성 (2전력당 1층, 최대 4층)",
     "logic": "2전력당 방어막 1층 생성(최대 4층). 충전속도 = (1 + max(0, layers-1)/6) × 숙련(1.1/1.2/1.3배) / 2.0s (0x6342b0). 레이저·빔·이온을 차단하며 미사일·폭탄은 관통."},
    {"id": "engines",    "nameKo": "엔진",         "nameEn": "Engines",         "kind": "main", "maxLvl": 8, "desc": "함선 회피율 및 FTL 점프 충전 속도 결정",
     "logic": "Lv1~8 기본 회피 [5,10,15,20,25,28,31,35]% (0x885ee0) + 숙련 +5/7/10%. FTL 충전속도 1.25 + 0.35×(lv-1) (0x63f5a9). 조종실 무인/파괴 시 회피율 0% 또는 자동조종 배율 적용."},
    {"id": "oxygen",     "nameKo": "산소 공급",    "nameEn": "Oxygen (O2)",     "kind": "main", "maxLvl": 3, "desc": "전 선실 산소 유지 및 화재/파열 회복",
     "logic": "전력 Lv1(+1.2%/s)로 자연 소모 상쇄, Lv2(+4%/s) 소규모 파열 대응, Lv3(+7%/s) 다중 파열 방어. 산소 5% 미만 시 승무원 질식 피해 6.4 HP/s (0x47c380), 10% 미만 시 화재 소화."},
    {"id": "weapons",    "nameKo": "무기 관제",    "nameEn": "Weapon Control",  "kind": "main", "maxLvl": 8, "desc": "장착 무기 전력 분배 및 충전 가동",
     "logic": "숙련 0/1/2★ 시 쿨다운 0.90/0.85/0.80배 단축 (0x603b6c). 전력 차단·파손 시 왼쪽 슬롯 우선 유지, 차단된 무기는 -6.0s/s 역배수(0x40ddcf) 및 0.25s 포신 수납(0x460600)."},
    {"id": "drones",     "nameKo": "드론 관제",    "nameEn": "Drone Control",   "kind": "main", "maxLvl": 8, "desc": "공격·방어·수리·선실 드론 배치 및 운용",
     "logic": "드론 부품 1개를 소모해 전투·방어(Mk1 미사일 요격 / Mk2 레이저+미사일 요격)·수리·선실 드론 가동. 해킹 시 활성 드론이 기절하며 일정 확률로 자폭 파괴됨."},
    {"id": "medbay",     "nameKo": "의무실",       "nameEn": "Medbay",          "kind": "main", "maxLvl": 3, "desc": "선실 내 아군 승무원 고속 치료 (6.4/9.6/19.2 HP/s)",
     "logic": "선실 내 아군 승무원을 Lv1=6.4, Lv2=9.6, Lv3=19.2 HP/s 회복. 나노봇(NANO_MEDBAY) 장착 시 전 함선 25% 원격 회복. 해킹 시 회복이 역류하여 선실 내 승무원 지속 피해!"},
    {"id": "clonebay",   "nameKo": "클론베이",     "nameEn": "Clone Bay",       "kind": "main", "maxLvl": 3, "desc": "사망 승무원 자동 복제 (12/9/7s) 및 점프 회복",
     "logic": "사망 승무원을 Lv1/2/3 = 12/9/7초 만에 복제(0x8861fc), 점프마다 전 승무원 +8/16/25 HP 회복(0x8861ec). 파괴·미전력 시 3초 후 대기열 영구 소멸(백업 DNA 뱅크 예외)."},
    {"id": "teleporter", "nameKo": "텔레포터",     "nameEn": "Crew Teleporter", "kind": "main", "maxLvl": 3, "desc": "아군 승무원 적함 침투 전송 및 긴급 회수",
     "logic": "Lv1/2/3 쿨다운 20/15/10초 동안 팔각 잠금 링 표시. 졸탄 초방어막은 전송 차단(Zoltan Bypass 예외). 해킹 발동 시 침투한 적 승무원을 강제 본함 송환(Eviction)."},
    {"id": "cloaking",   "nameKo": "은폐 장치",    "nameEn": "Cloaking",        "kind": "main", "maxLvl": 3, "desc": "회피 +60% & 적 무기 충전 정지 (5/10/15s)",
     "logic": "발동 즉시 회피율 +60% 및 적 무기·드론 충전 정지(0x62f280). Lv1/2/3 지속 5/10/15초 후 20초 쿨다운 잠금. 은폐 중 무기 발사 시 잔여 은폐 시간 -20% 단축(Stealth Weapons 예외)."},
    {"id": "artillery",  "nameKo": "주포 (아틸러리)","nameEn": "Artillery",      "kind": "main", "maxLvl": 4, "desc": "실드 관통 특수 함포 자동 충전 발사",
     "logic": "별도 조준 없이 자동 충전되어 방어막을 관통하는 특수 빔/플랙 발사(Lv1~4 쿨다운 50/40/30/20s). 반란군 기함은 독립 주포실 4/3/2개를 개별 운용(0x634f20)."},
    {"id": "hacking",    "nameKo": "해킹",         "nameEn": "Hacking",         "kind": "main", "maxLvl": 3, "desc": "적 선실 문 봉쇄 및 대상 시스템 무력화·역류",
     "logic": "해킹 드론 부착 시 대상 선실 문 보라색 봉쇄. 발동 시 Lv1/2/3 = 4/7/10초(0x88518c) 동안 방어막 급속 배수·무기 역충전(-1s/s)·산소 -6%/s·조종 회피 0% 등 16개 시스템별 역효과 실행."},
    {"id": "mind",       "nameKo": "정신 지배",    "nameEn": "Mind Control",    "kind": "main", "maxLvl": 3, "desc": "적 승무원 일시 아군화 및 공격력/체력 증폭",
     "logic": "Lv1/2/3 지속 14/20/28s, 보너스 체력 +0/15/30, 전투력 1.0/1.25/2.0배(0x885220~0x885260). 슬러그 완전 면역, 아군 정신지배 해제(Counter-MC) 가능, 해킹 시 무작위 아군 역지배."},
    {"id": "pilot",      "nameKo": "조종실",       "nameEn": "Piloting",        "kind": "sub",  "maxLvl": 3, "desc": "서브시스템 · FTL 점프 가능 및 무인 자동 회피",
     "logic": "반응로 전력 불필요(서브시스템). 유인 시 엔진 회피율 100% + 조종사 숙련(+5/7/10%) 적용. 무인 시 Lv1=0%, Lv2=50%, Lv3=80% 자동 회피 유지. 파괴·해킹 시 회피 0% & 점프 불가."},
    {"id": "sensors",    "nameKo": "센서",         "nameEn": "Sensors",         "kind": "sub",  "maxLvl": 3, "desc": "서브시스템 · 아군/적 선실 시야·무기 충전·전력 탐지",
     "logic": "유인 배치 시 유효 레벨 +1(최대 Lv4). Lv1 아군 내부, Lv2 적 내부/승무원, Lv3 적 무기 충전바, Lv4 적 시스템 전력량 표시. 성운·해킹 시 Lv0 강제 차단(슬러그 텔레파시 예외)."},
    {"id": "doors",      "nameKo": "격벽 문",      "nameEn": "Door System",     "kind": "sub",  "maxLvl": 3, "desc": "서브시스템 · 원격 에어락 개폐 및 강화 격벽 방어",
     "logic": "유인 배치 시 유효 레벨 +1(최대 Lv4). Lv1~4 격벽 내구도 [30,60,120,240] HP 및 타격 횟수(0x471620), 화재 확산 억제(Lv3+ 0.12배). 파괴·이온 시 원격 문 제어 및 에어락 환기 불가."},
    {"id": "battery",    "nameKo": "보조 배터리",  "nameEn": "Backup Battery",  "kind": "sub",  "maxLvl": 2, "desc": "서브시스템 · 30초간 임시 반응로 +2/+4 전력 공급",
     "logic": "발동 시 30초간 Lv1=+2, Lv2=+4 임시 반응로 전력 공급 후 20초 쿨다운(Battery Charger 증강 시 10초). 해킹 발동 시 즉시 -2 전력 패널티 및 보너스 강제 종료(0x62e787)."},
    {"id": "weapons2",   "nameKo": "무기 (구형 대체)","nameEn": "Weapons (Alt)", "kind": "alt",  "maxLvl": 8, "desc": "원작 아카이브 내장 대체 무기 아이콘 세트 (8상태)",
     "logic": "원작 FTL 아카이브에 포함된 구버전 무기 HUD 아이콘 8종 세트. 정식 무기 관제(weapons)와 동일한 상태 전이 규칙(green/grey/orange/red 1·2)을 따르며 모드·레거시 참조용으로 보존됨."},
]

SPECIAL_GROUPS = [
    {
        "id": "status_overlays",
        "titleKo": "상태 · 해킹 · 화재 · 침투 오버레이",
        "items": [
            ("icons/s_hacked.png", "해킹 기본 (Hacked)", "해킹 드론이 선실에 부착되어 대기(문 보라색 봉쇄) 중일 때 시스템 아이콘 위에 표시되는 기본 해킹 표식"),
            ("icons/s_hacked1.png", "해킹 펄스 1", "해킹 능동 발동(Lv1~3: 4/7/10초) 시 s_hacked1→2→3 3프레임 보라색 전류 펄스 애니메이션 1단계"),
            ("icons/s_hacked2.png", "해킹 펄스 2", "해킹 능동 발동 중 시스템 역류(방어막 배수·무기 역충전·의무실 독가스 등) 진행을 알리는 펄스 2단계"),
            ("icons/s_hacked3.png", "해킹 펄스 3", "해킹 능동 발동 중 최대 전류 방출 피크 프레임(s_hacked1..3 순환 재생)"),
            ("icons/s_fire2.png", "선실 화재 경고", "해당 시스템 선실에 화재(fires > 0)가 발생했을 때 HUD 시스템 아이콘 좌상단에 경고 표시. 화재는 산소 10% 이상에서 확산하며 시스템 완파 시 선체 피해 -1 유발."),
            ("icons/s_sabatoge.png", "적 침투 파괴 경고", "적 보더 또는 정신지배 승무원이 시스템 파괴(0.16/s × 전투배율)를 진행 중일 때 아이콘 우상단에 점멸 경고 표시."),
            ("icons/s_combat_overlay.png", "전투 스킬 오버레이", "승무원/선실 UI에서 근접 전투(Combat) 숙련 보너스(+10%/+20%, 0x603be0) 및 교전 상태를 표기하는 26×26 보조 아이콘."),
            ("icons/s_repair_overlay.png", "수리 스킬 오버레이", "승무원/선실 UI에서 시스템 수리(Repair) 숙련 보너스(+10%/+20%, 0x603ba0) 및 수리 진행 상태를 표기하는 26×26 보조 아이콘."),
            ("icons/arrow.png", "UI 방향 화살표", "시스템 업그레이드·전력 배분·메뉴 목록에서 증감 또는 선택 지점을 가리키는 9×13 UI 포인터 화살표."),
            ("icons/bar_backgroundglow.png", "전력바 기본 글로우", "정상 가동 중인 HUD 시스템 전력바 뒤에 부드러운 발광 배경을 깔아 가독성을 높이는 기본 글로우."),
            ("icons/bar_backgroundglow_blue.png", "전력바 이온 글로우", "시스템이 이온화(ion_level > 0)되거나 쿨다운 잠금 상태일 때 전력바 뒤를 파란빛으로 강조하는 글로우."),
            ("icons/bar_backgroundglow_red.png", "전력바 파괴 글로우", "시스템이 파손/완전 파괴(damage > 0)되거나 위험 경고 상태일 때 전력바 뒤를 붉게 점멸 강조하는 글로우."),
        ],
    },
    {
        "id": "locking_ring",
        "titleKo": "원형 이온 잠금 링 (Ion Lock Ring 1~9)",
        "items": [
            ("icons/locking/s_lock.png", "잠금 자물쇠 (기본)", "이온 피해(ion_timer > 0)로 시스템 전력 조작이 봉인되었을 때 이온 링 우하단에 덧그려지는 잠금 자물쇠 아이콘."),
            ("icons/locking/s_ring_timer.png", "원형 타이머 마스크", "이온 잠금 잔여 시간(5초/스택, 최대 25초)을 시계방향 부채꼴 스텐실로 줄여 표시하는 원형 타이머 마스크."),
            *[(f"icons/locking/s_ring_{i}_base.png", f"이온 링 Lv.{i}", f"이온 잠금 잔여 스택/단계 {i} 표시용 64×64 원형 링 베이스. 이온 피해 1당 5.0초 누적되며(최대 25초), 잔여 타이머에 맞춰 단계 숫자가 내려감.") for i in range(1, 10)],
        ],
    },
    {
        "id": "locking_octa",
        "titleKo": "팔각 쿨다운 잠금 링 (Cooldown Octa 1~9)",
        "items": [
            ("icons/locking/s_lock_white.png", "잠금 자물쇠 (화이트)", "은폐·해킹·정신지배·텔레포터·보조배터리 발동 후 쿨다운 잠금 기간 동안 팔각 링에 표시되는 흰색 자물쇠 아이콘."),
            ("icons/locking/s_octa_timer.png", "팔각 타이머 마스크", "특수 시스템 쿨다운 잔여 시간을 시계방향으로 표시하는 팔각형 타이머 마스크."),
            *[(f"icons/locking/s_octa_{i}_base.png", f"팔각 링 Lv.{i}", f"특수 시스템 쿨다운 잠금 {i}단계 표시용 64×64 팔각 링 베이스. 쿨다운 종료(0)까지 투입 전력을 회수할 수 없도록 잠금 상태를 시각화함.") for i in range(1, 10)],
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
        for rel, label, logic_txt in grp["items"]:
            if rel in icon_bank:
                g_items.append({
                    "path": rel,
                    "fullPath": "img/" + rel,
                    "label": label,
                    "logic": logic_txt,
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
