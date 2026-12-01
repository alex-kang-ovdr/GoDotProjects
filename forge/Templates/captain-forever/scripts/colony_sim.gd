class_name ColonySim
extends RefCounted

## 초초초초 대형 행성 내 콜로니 건설·생존·생산·채굴 시뮬레이션 모델 (최대 인구 50명).
## 빌드 모드와 동일한 셀 풋프린트·회전·대칭·덮어쓰기·실행취소·격벽/도어·통행 그래프 규칙을 제공한다.

const BalanceData = preload("res://scripts/balance.gd")
const ShipInteriorSimScript = preload("res://scripts/ship_interior_sim.gd")
const BlueprintLibraryScript = preload("res://scripts/blueprint_library.gd")
const CombatRuntimeScript = preload("res://scripts/combat_runtime.gd")

const CELL := 42.0
const GRID_W := 64
const GRID_H := 40
const SURFACE_Y := 20
const CENTER_X := 32
const CENTER_Y := 20
const MAX_POPULATION := 50
const MAX_FLOOR := 0
const MIN_FLOOR := -10
const DEPTH_METERS_PER_FLOOR := 10
const FLOOR_LEVELS: Array[int] = [0, -1, -2, -3, -4, -5, -6, -7, -8, -9, -10]
const SAVE_PATH := "user://colony_saves.json"
const CARDINAL_AXES: Array[Vector2i] = [Vector2i.LEFT, Vector2i.RIGHT, Vector2i.UP, Vector2i.DOWN]
const CATAPULT_SHAFT := Vector2i(CENTER_X + 14, CENTER_Y)
const MS_GRID_W := 3
const MS_GRID_H := 4

## 3차원 11단계 깊이 레이어 정의 (기존 1층 = 10m: 지표 0m · -10m ~ -100m)
const FLOOR_BANDS := [
	{"floor": 0,   "id": "surface", "label": "지표면 (0m)",         "short": "0m",    "color": Color("6ef2ff")},
	{"floor": -1,  "id": "sub1",    "label": "-10m (사암 표층)",    "short": "-10m",  "color": Color("78f5a8")},
	{"floor": -2,  "id": "sub2",    "label": "-20m (화강암 층)",    "short": "-20m",  "color": Color("8ce88c")},
	{"floor": -3,  "id": "sub3",    "label": "-30m (빙하 대수층)",  "short": "-30m",  "color": Color("6ee4ff")},
	{"floor": -4,  "id": "sub4",    "label": "-40m (생체 동굴층)",  "short": "-40m",  "color": Color("9af56c")},
	{"floor": -5,  "id": "sub5",    "label": "-50m (현무암 공업)",  "short": "-50m",  "color": Color("b4aeff")},
	{"floor": -6,  "id": "sub6",    "label": "-60m (심층 빙하구)",  "short": "-60m",  "color": Color("54c8ff")},
	{"floor": -7,  "id": "sub7",    "label": "-70m (어비설 균열)",  "short": "-70m",  "color": Color("c87eff")},
	{"floor": -8,  "id": "sub8",    "label": "-80m (우라늄 금광)",  "short": "-80m",  "color": Color("ffd45e")},
	{"floor": -9,  "id": "sub9",    "label": "-90m (흑요석 맨틀)",  "short": "-90m",  "color": Color("ff8b4d")},
	{"floor": -10, "id": "sub10",   "label": "-100m (마그마 코어)", "short": "-100m", "color": Color("ff4f52")},
]

## 3x4 타일 전용 모빌 슈트 / 소형 전투기 파츠 카탈로그 (ms_catapult_sprites.webp Row 4~5 직결)
const MS_PARTS := {
	"ms_head": {
		"name": "헤드 센서", "short": "헤드", "col": 0, "row": 4,
		"hp": 45.0, "damage": 4.0, "speed": 10.0, "shield": 5.0,
		"summary": "V-핀 광학 센서 · 명중/사거리 보정",
	},
	"ms_cockpit": {
		"name": "코어 콕핏", "short": "콕핏", "col": 1, "row": 4, "is_core": true,
		"hp": 130.0, "damage": 6.0, "speed": 15.0, "shield": 15.0,
		"summary": "필수 파일럿 코어 · 리니어 시트",
	},
	"ms_torso": {
		"name": "장갑 동체", "short": "동체", "col": 2, "row": 4,
		"hp": 160.0, "damage": 0.0, "speed": 5.0, "shield": 25.0,
		"summary": "고강도 건다리움 장갑·제네레이터",
	},
	"ms_arm_beam": {
		"name": "빔 라이플 암", "short": "빔암", "col": 3, "row": 4,
		"hp": 70.0, "damage": 24.0, "speed": 0.0, "shield": 0.0, "weapon": "beam",
		"summary": "고출력 빔 라이플 · 0m 공중전 주무장",
	},
	"ms_arm_shield": {
		"name": "빔 실드 암", "short": "실드", "col": 4, "row": 4,
		"hp": 120.0, "damage": 8.0, "speed": 0.0, "shield": 50.0,
		"summary": "대빔 방패 · 방어력 +50",
	},
	"ms_shoulder_pod": {
		"name": "미사일 포드", "short": "포드", "col": 5, "row": 4,
		"hp": 65.0, "damage": 28.0, "speed": -5.0, "shield": 0.0, "weapon": "missile",
		"summary": "어깨 4연장 마이크로 미사일",
	},
	"ms_leg_thruster": {
		"name": "버니어 각부", "short": "각부", "col": 6, "row": 4,
		"hp": 90.0, "damage": 0.0, "speed": 65.0, "shield": 10.0,
		"summary": "고추력 버니어 다리 · 기동력 +65",
	},
	"ms_wing_binder": {
		"name": "가변 윙 바인더", "short": "윙", "col": 7, "row": 4,
		"hp": 60.0, "damage": 10.0, "speed": 85.0, "shield": 5.0,
		"summary": "가변 에어로 윙 · 선회/속도 +85",
	},
	"ms_fighter_nose": {
		"name": "전투기 기수포", "short": "기수", "col": 0, "row": 5,
		"hp": 80.0, "damage": 28.0, "speed": 45.0, "shield": 10.0, "weapon": "beam",
		"summary": "소형 전투기 2연장 기관포 기수",
	},
	"ms_booster_pack": {
		"name": "카타펄트 부스터", "short": "부스터", "col": 1, "row": 5,
		"hp": 75.0, "damage": 0.0, "speed": 95.0, "shield": 10.0,
		"summary": "-100m 수직 사출 가속 부스터",
	},
}

## 3x4 타일 모빌 슈트 / 소형 전투기 기본 프리셋 3종
const MS_PRESETS := [
	{
		"id": "rx_vanguard",
		"name": "RX-78 뱅가드 MS",
		"craft_type": "mobile_suit",
		"desc": "균형형 모빌 슈트 (빔 라이플·실드·미사일·버니어)",
		"cells": {
			Vector2i(1, 0): "ms_head",
			Vector2i(0, 1): "ms_shoulder_pod", Vector2i(1, 1): "ms_cockpit", Vector2i(2, 1): "ms_booster_pack",
			Vector2i(0, 2): "ms_arm_beam",     Vector2i(1, 2): "ms_torso",   Vector2i(2, 2): "ms_arm_shield",
			Vector2i(0, 3): "ms_leg_thruster",                               Vector2i(2, 3): "ms_leg_thruster",
		},
	},
	{
		"id": "ms_heavy_gunner",
		"name": "헤비 거너 MS",
		"craft_type": "mobile_suit",
		"desc": "쌍포·쌍미사일 중화력 지원형 모빌 슈트",
		"cells": {
			Vector2i(0, 0): "ms_shoulder_pod", Vector2i(1, 0): "ms_head",    Vector2i(2, 0): "ms_shoulder_pod",
			Vector2i(0, 1): "ms_arm_beam",     Vector2i(1, 1): "ms_cockpit", Vector2i(2, 1): "ms_arm_beam",
			Vector2i(0, 2): "ms_arm_shield",   Vector2i(1, 2): "ms_torso",   Vector2i(2, 2): "ms_booster_pack",
			Vector2i(0, 3): "ms_leg_thruster",                               Vector2i(2, 3): "ms_leg_thruster",
		},
	},
	{
		"id": "sf_viper_wing",
		"name": "바이퍼 소형 전투기",
		"craft_type": "fighter",
		"desc": "고속 요격 델타윙 소형 전투기 (3×4)",
		"cells": {
			                                   Vector2i(1, 0): "ms_fighter_nose",
			Vector2i(0, 1): "ms_arm_beam",     Vector2i(1, 1): "ms_cockpit",      Vector2i(2, 1): "ms_arm_beam",
			Vector2i(0, 2): "ms_wing_binder",  Vector2i(1, 2): "ms_torso",        Vector2i(2, 2): "ms_wing_binder",
			Vector2i(0, 3): "ms_booster_pack", Vector2i(1, 3): "ms_booster_pack", Vector2i(2, 3): "ms_booster_pack",
		},
	},
]

## 일반 전투/빌드 모드 표준 무기 파트 (Balance.MODULES + Balance.WEAPONS 100% 공유 재사용)
const SHARED_WEAPON_KINDS := [
	"laser",
	"cosmo_heavy_laser",
	"cosmo_pd",
	"cosmo_cannon_med",
	"missile_launcher",
	"railgun",
]

## 콜로니 건물 → 게임 표준 파트(Balance.MODULES) SSOT 1:1 공유 매핑
## 여기에 등록된 건물은 빌드 모드와 100% 동일한 표준 풋프린트(타일 점유)·Cosmoteer 텍스처·스펙을 그대로 상속한다.
## 등록되지 않은 콜로니 전용 시설(농장·산소·정수·의무동·제련·공장·태양광·리프트·대형거주동)은 이미지 늘리기 없이 전용 더미 텍스처로 렌더링한다.
const STANDARD_PART_LINK := {
	"colony_corridor": "cosmo_corridor",
	"colony_conveyor": "cosmo_conveyor",
	"colony_airlock": "cosmo_airlock",
	"colony_foundation": "cosmo_armor",
	"colony_dome_glass": "cosmo_armor_2x1",
	"colony_hub": "cosmo_control_med",
	"colony_quarters": "cosmo_crew_quarters",
	"colony_drill": "cosmo_mining_laser",
	"colony_laser_miner": "cosmo_ion_beam",
	"colony_warehouse": "cosmo_storage",
	"colony_launchpad": "cosmo_hyperdrive",
	"colony_geothermal": "cosmo_engine_room",
	"colony_reactor": "cosmo_reactor_small",
	"colony_battery": "cosmo_power_storage",
	"colony_radiator": "cosmo_radiator",
	"colony_flak_turret": "cosmo_flak",
	"colony_shield_dome": "cosmo_shield_large",
	"colony_scanner": "cosmo_sensor_array",
	"colony_comm_tower": "cosmo_control_small",
}

static var _resolved_spec_cache: Dictionary = {}

const CATEGORIES := [
	{"id": "structure", "label": "구조", "icon": "cat_structure"},
	{"id": "habitat", "label": "거주·생존", "icon": "cat_utility"},
	{"id": "mining", "label": "채굴·생산", "icon": "cat_flight"},
	{"id": "power", "label": "동력·열", "icon": "cat_power"},
	{"id": "defense", "label": "무기·방어", "icon": "cat_weapon"},
	{"id": "hangar", "label": "격납·출격", "icon": "cat_flight"},
]

const VIEW_MODES := [
	{"id": "interior", "label": "기본 건설", "short": "건설", "title": "콜로니 건설", "color": Color("6ef2ff")},
	{"id": "crew_walk", "label": "동선·격벽", "short": "동선", "title": "거주민 동선 · 격벽", "color": Color("48f5a8")},
	{"id": "power", "label": "전력망", "short": "전력", "title": "전력망 오버레이", "color": Color("ffd466")},
	{"id": "thermal_o2", "label": "산소·온도", "short": "생존", "title": "산소 · 온도 분포", "color": Color("ff8c52")},
	{"id": "mineral", "label": "광맥 지도", "short": "광맥", "title": "지하 광맥 스캔", "color": Color("b88cff")},
]

## 28종 콜로니 건물 카탈로그 (Cosmoteer 고화질 단면 에셋 매핑 + 고유 멀티셀 풋프린트/스펙)
const BUILDINGS := {
	# 1. 구조 (6종)
	"colony_corridor": {
		"name": "통로 복도", "category": "structure", "cosmo_id": "cosmoteer.corridor",
		"footprint": [Vector2i(0, 0)], "cost": 8, "alloy": 2, "hp": 45.0,
		"walkable": true, "is_corridor": true, "speed_mult": 1.15, "fill": "264154", "stroke": "6ce6ff",
		"summary": "이동 통로 · 거주민 연결망",
	},
	"colony_ladder": {
		"name": "수직 리프트 (1×2)", "category": "structure", "cosmo_id": "", "dummy_tag": "LIFT",
		"footprint": [Vector2i(0, 0), Vector2i(0, 1)], "cost": 18, "alloy": 4, "hp": 60.0,
		"walkable": true, "is_corridor": true, "speed_mult": 1.45, "fill": "1f4d5e", "stroke": "78f5d8",
		"summary": "층간 고속 이동 승강기",
	},
	"colony_conveyor": {
		"name": "물류 컨베이어", "category": "structure", "cosmo_id": "cosmoteer.conveyor",
		"footprint": [Vector2i(0, 0)], "cost": 14, "alloy": 3, "hp": 40.0,
		"walkable": true, "is_corridor": true, "speed_mult": 1.65, "power": -0.5, "fill": "1d4c5c", "stroke": "66fff0",
		"summary": "이동·운반 속도 1.6×",
	},
	"colony_airlock": {
		"name": "기밀 에어록", "category": "structure", "cosmo_id": "cosmoteer.airlock",
		"footprint": [Vector2i(0, 0)], "cost": 22, "alloy": 5, "hp": 85.0,
		"walkable": true, "is_corridor": true, "airtight": true, "fill": "2a4a5e", "stroke": "8ee8ff",
		"summary": "산소 누출 차단 기밀문",
	},
	"colony_foundation": {
		"name": "강화 방호벽", "category": "structure", "cosmo_id": "cosmoteer.armor",
		"footprint": [Vector2i(0, 0)], "cost": 12, "alloy": 4, "hp": 180.0,
		"walkable": false, "solid": true, "fill": "3b4a5e", "stroke": "9db8d4",
		"summary": "고강도 내압 외벽·지반 보강",
	},
	"colony_dome_glass": {
		"name": "관측 유리 돔 (2×1)", "category": "structure", "cosmo_id": "cosmoteer.armor_2x1",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0)], "cost": 30, "alloy": 6, "hp": 90.0,
		"walkable": true, "is_corridor": true, "morale": 4.0, "fill": "204e68", "stroke": "8cf6ff",
		"summary": "지표 채광 · 사기 +4",
	},

	# 2. 거주·생존 (7종)
	"colony_hub": {
		"name": "콜로니 사령부 (3×3)", "category": "habitat", "cosmo_id": "cosmoteer.control_room_med",
		"footprint": [
			Vector2i(0, 0), Vector2i(1, 0), Vector2i(2, 0),
			Vector2i(0, 1), Vector2i(1, 1), Vector2i(2, 1),
			Vector2i(0, 2), Vector2i(1, 2), Vector2i(2, 2),
		],
		"cost": 260, "alloy": 40, "hp": 520.0, "is_core": true,
		"walkable": true, "is_corridor": true, "housing": 6, "power": 18.0, "o2": 12.0, "food": 4.0, "water": 4.0, "storage": 250,
		"fill": "1c4566", "stroke": "78efff",
		"summary": "코어 · 수용 +6 · 전력 +18 · O2 +12",
	},
	"colony_quarters": {
		"name": "표준 거주 숙소 (2×1)", "category": "habitat", "cosmo_id": "cosmoteer.crew_quarters_small",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0)],
		"cost": 55, "alloy": 12, "hp": 110.0,
		"walkable": true, "housing": 6, "power": -2.0, "morale": 4.0, "fill": "2a4a64", "stroke": "86d8ff",
		"summary": "인구 수용 +6 · 사기 +4",
	},
	"colony_arcology": {
		"name": "대형 거주동 (3×2)", "category": "habitat", "cosmo_id": "", "dummy_tag": "ARCO",
		"footprint": [
			Vector2i(0, 0), Vector2i(1, 0), Vector2i(2, 0),
			Vector2i(0, 1), Vector2i(1, 1), Vector2i(2, 1),
		],
		"cost": 120, "alloy": 28, "hp": 180.0,
		"walkable": true, "housing": 12, "power": -4.0, "morale": 8.0, "fill": "294f6e", "stroke": "9be4ff",
		"summary": "인구 수용 +12 · 사기 +8",
	},
	"colony_o2_gen": {
		"name": "산소 전해조 (2×2)", "category": "habitat", "cosmo_id": "", "dummy_tag": "O2",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 65, "alloy": 14, "hp": 100.0,
		"walkable": true, "power": -4.0, "water": -2.0, "o2": 18.0, "heat": 4.0, "fill": "195266", "stroke": "6cf6ff",
		"summary": "O2 +18/s · 물 -2 · 전력 -4",
	},
	"colony_hydroponics": {
		"name": "수경 재배 농장 (3×2)", "category": "habitat", "cosmo_id": "", "dummy_tag": "FARM",
		"footprint": [
			Vector2i(0, 0), Vector2i(1, 0), Vector2i(2, 0),
			Vector2i(0, 1), Vector2i(1, 1), Vector2i(2, 1),
		],
		"cost": 95, "alloy": 20, "hp": 115.0,
		"walkable": true, "power": -4.0, "water": -2.0, "food": 16.0, "o2": 4.0, "morale": 3.0, "fill": "1d5940", "stroke": "6af5a8",
		"summary": "식량 +16 · O2 +4 · 물 -2",
	},
	"colony_water_pump": {
		"name": "지하수 정제기 (2×2)", "category": "habitat", "cosmo_id": "", "dummy_tag": "H2O",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 70, "alloy": 14, "hp": 110.0,
		"walkable": true, "power": -3.0, "water": 14.0, "ice_bonus": 10.0, "fill": "18496a", "stroke": "5ed2ff",
		"summary": "물 +14 (빙하층 +24)",
	},
	"colony_medbay": {
		"name": "의무·격리 치료동 (2×2)", "category": "habitat", "cosmo_id": "", "dummy_tag": "MED",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 85, "alloy": 18, "hp": 120.0,
		"walkable": true, "power": -3.0, "morale": 14.0, "heal": 10.0, "cure_rate": 1.0, "fill": "20525c", "stroke": "7cf7d4",
		"summary": "질병 치료·면역 · 체력 회복 · 사기 +14",
	},

	# 3. 채굴·생산 (6종)
	"colony_drill": {
		"name": "자동 채굴 드릴 (2×1)", "category": "mining", "cosmo_id": "cosmoteer.mining_laser_small",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0)],
		"cost": 80, "alloy": 16, "hp": 145.0,
		"walkable": true, "power": -5.0, "mine_radius": 2, "mine_rate": 6.5, "heat": 8.0, "fill": "594222", "stroke": "ffc466",
		"summary": "반경 2칸 광석·얼음 자동 채굴",
	},
	"colony_laser_miner": {
		"name": "심층 레이저 채굴기 (2×1)", "category": "mining", "cosmo_id": "cosmoteer.ion_beam_emitter",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0)],
		"cost": 165, "alloy": 34, "hp": 195.0,
		"walkable": true, "power": -10.0, "mine_radius": 3, "mine_rate": 14.0, "heat": 14.0, "fill": "5a3420", "stroke": "ff9a4c",
		"summary": "반경 3칸 고속 심층 채굴",
	},
	"colony_smelter": {
		"name": "용광로 제련소 (2×2)", "category": "mining", "cosmo_id": "", "dummy_tag": "SMELT",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 100, "alloy": 20, "hp": 160.0,
		"walkable": true, "power": -6.0, "ore_in": 6.0, "alloy_out": 4.5, "heat": 14.0, "fill": "5e311d", "stroke": "ff8a48",
		"summary": "광석 6 → 합금 4.5 제련",
	},
	"colony_factory": {
		"name": "부품 조립 공장 (3×2)", "category": "mining", "cosmo_id": "", "dummy_tag": "FACT",
		"footprint": [
			Vector2i(0, 0), Vector2i(1, 0), Vector2i(2, 0),
			Vector2i(0, 1), Vector2i(1, 1), Vector2i(2, 1),
		],
		"cost": 150, "alloy": 32, "hp": 180.0,
		"walkable": true, "power": -8.0, "alloy_in": 3.0, "credit_out": 28.0, "heat": 10.0, "fill": "473c5e", "stroke": "c49eff",
		"summary": "합금 3 → +28 CR/s 생산",
	},
	"colony_warehouse": {
		"name": "대형 자원 창고 (2×2)", "category": "mining", "cosmo_id": "cosmoteer.storage_2x2",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 55, "alloy": 12, "hp": 140.0,
		"walkable": true, "storage": 450, "fill": "3d4959", "stroke": "9ec4e0",
		"summary": "자원 저장 한도 +450",
	},
	"colony_launchpad": {
		"name": "궤도 화물 발사대 (2×2)", "category": "mining", "cosmo_id": "cosmoteer.hyperdrive_small",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 220, "alloy": 45, "hp": 260.0, "surface_only": true,
		"walkable": true, "power": -8.0, "alloy_in": 4.0, "credit_out": 52.0, "recruit_bonus": 1, "fill": "2a4468", "stroke": "78e6ff",
		"summary": "지표 전용 · 궤도 수출 +52 CR/s",
	},

	# 4. 동력·열 (5종)
	"colony_solar": {
		"name": "태양광 어레이 (3×1)", "category": "power", "cosmo_id": "", "dummy_tag": "SOLAR",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(2, 0)],
		"cost": 55, "alloy": 10, "hp": 70.0, "surface_only": true,
		"walkable": false, "power": 16.0, "fill": "1c4266", "stroke": "76d8ff",
		"summary": "지표 전용 · 무연료 발전 +16",
	},
	"colony_geothermal": {
		"name": "지열 발전소 (2×2)", "category": "power", "cosmo_id": "cosmoteer.engine_room",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 125, "alloy": 26, "hp": 180.0,
		"walkable": true, "power": 12.0, "geo_bonus": 26.0, "heat": 10.0, "fill": "61301e", "stroke": "ff8b42",
		"summary": "발전 +12 (지열 마그마층 +38)",
	},
	"colony_reactor": {
		"name": "핵융합 원자로 (2×2)", "category": "power", "cosmo_id": "cosmoteer.reactor_small",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 185, "alloy": 36, "hp": 165.0,
		"walkable": true, "power": 48.0, "heat": 22.0, "fill": "255233", "stroke": "82ff78",
		"summary": "고출력 발전 +48 · 발열 +22",
	},
	"colony_battery": {
		"name": "대용량 축전지 (2×1)", "category": "power", "cosmo_id": "cosmoteer.power_storage",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0)],
		"cost": 65, "alloy": 14, "hp": 120.0,
		"walkable": true, "battery_cap": 120.0, "fill": "1c4d5e", "stroke": "6ef2ff",
		"summary": "전력 버퍼 +120 kWh",
	},
	"colony_radiator": {
		"name": "열교환 온도 제어탑 (2×1)", "category": "power", "cosmo_id": "cosmoteer.radiator",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0)],
		"cost": 48, "alloy": 10, "hp": 85.0,
		"walkable": true, "power": -2.0, "heat": -20.0, "thermal_ctrl": 16.0, "fill": "194a63", "stroke": "5ef0ff",
		"summary": "과열 냉각(-20)·한파 보온 온도 제어",
	},

	# 5. 무기·방어 (4종 + 표준 Balance.WEAPONS 6종 공유)
	"colony_flak_turret": {
		"name": "궤도·대지 방공 포탑 (2×1)", "category": "defense", "cosmo_id": "cosmoteer.flak_cannon_large",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0)],
		"cost": 115, "alloy": 24, "hp": 180.0, "surface_only": true,
		"walkable": true, "power": -5.0, "defense_rating": 22.0, "fill": "4d342a", "stroke": "ff9e5e",
		"summary": "지표 전용 · 운석·프리셋 외계함대·야생생물 요격",
	},
	"colony_shield_dome": {
		"name": "플라즈마 방어막 돔 (2×2)", "category": "defense", "cosmo_id": "cosmoteer.shield_gen_large",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 155, "alloy": 32, "hp": 210.0, "surface_only": true,
		"walkable": true, "power": -8.0, "defense_rating": 35.0, "fill": "1b4768", "stroke": "6cf2ff",
		"summary": "지표 전용 · 운석·외계함대 포격 피해 80% 흡수",
	},
	"colony_scanner": {
		"name": "지질 광맥 스캐너 (2×2)", "category": "defense", "cosmo_id": "cosmoteer.sensor_array",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 85, "alloy": 16, "hp": 110.0,
		"walkable": true, "power": -3.0, "mine_mult_bonus": 0.15, "fill": "2a3f66", "stroke": "8eb8ff",
		"summary": "전체 채굴 효율 +15% · 광맥 탐지",
	},
	"colony_comm_tower": {
		"name": "심우주 통신탑 (2×2)", "category": "defense", "cosmo_id": "cosmoteer.control_room_small",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 90, "alloy": 18, "hp": 115.0,
		"walkable": true, "power": -3.0, "morale": 8.0, "recruit_bonus": 2, "fill": "274463", "stroke": "7de4ff",
		"summary": "사기 +8 · 이주민 영입 가속",
	},

	# 6. 격납·수직 카타펄트 출격 (4종 · 전용 스프라이트 모션 내장)
	"colony_launch_door": {
		"name": "0m 출격 해치 도어 (2×2)", "category": "hangar", "cosmo_id": "", "dummy_tag": "DOOR",
		"sprite_motion_row": 0, "surface_only": true,
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 120, "alloy": 24, "hp": 260.0,
		"walkable": true, "is_corridor": true, "power": -2.0, "fill": "243c52", "stroke": "72f2ff",
		"summary": "0m 지표 전용 · MS·전투기 출격 시 자동 개폐 도어",
	},
	"colony_catapult_rail": {
		"name": "지하 카타펄트 선로 (2×2)", "category": "hangar", "cosmo_id": "", "dummy_tag": "RAIL",
		"sprite_motion_row": 1, "underground_only": true,
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 85, "alloy": 18, "hp": 200.0,
		"walkable": true, "is_corridor": true, "power": -3.0, "fill": "193246", "stroke": "5cecff",
		"summary": "-10m~-90m 지하 전용 · 전자기 수직 사출 가속 선로",
	},
	"colony_catapult_passage": {
		"name": "출격 정비 통로 (1×1)", "category": "hangar", "cosmo_id": "", "dummy_tag": "PASS",
		"sprite_motion_row": 2, "underground_only": true,
		"footprint": [Vector2i(0, 0)],
		"cost": 20, "alloy": 5, "hp": 95.0,
		"walkable": true, "is_corridor": true, "speed_mult": 1.55, "fill": "20364a", "stroke": "ffc857",
		"summary": "지하 선로 인접 정비·이동 통로 (가이드 점등 모션)",
	},
	"colony_ms_bay": {
		"name": "-100m MS 격납 도크 (3×4)", "category": "hangar", "cosmo_id": "", "dummy_tag": "MS-BAY",
		"sprite_motion_row": 3, "underground_only": true,
		"footprint": [
			Vector2i(0, 0), Vector2i(1, 0), Vector2i(2, 0),
			Vector2i(0, 1), Vector2i(1, 1), Vector2i(2, 1),
			Vector2i(0, 2), Vector2i(1, 2), Vector2i(2, 2),
			Vector2i(0, 3), Vector2i(1, 3), Vector2i(2, 3),
		],
		"cost": 240, "alloy": 48, "hp": 380.0,
		"walkable": true, "is_corridor": true, "power": -6.0, "fill": "1b344d", "stroke": "78f2ff",
		"summary": "3×4 모빌 슈트·소형 전투기 조립 & 수직 카타펄트 발사대",
	},
}

const COLONIST_NAMES := [
	"김하늘", "이서준", "박지민", "최도윤", "정수아", "강민재", "조유진", "윤태양", "장하은", "임시우",
	"한예린", "오현우", "서지우", "신건우", "권채원", "황민서", "안지호", "송다은", "유준서", "홍서연",
	"전우진", "고아린", "문선우", "양소율", "손은우", "배지안", "백시현", "허윤서", "남주원", "심지유",
	"노하준", "하린아", "곽도현", "성예준", "차수빈", "주지훈", "우나연", "구태민", "민채아", "류지혁",
	"나예서", "진승현", "엄서아", "채민호", "원하율", "천은서", "방정우", "공서윤", "현시윤", "변가은",
]
const COLONIST_SPECIES := ["human", "engi", "rock", "zoltan", "slug", "mantis"]

class Building:
	var uid: int
	var kind: String
	var cell: Vector2i
	var floor_z: int
	var quarter_turn: int
	var hp: float
	var max_hp: float
	var _cached_spec: Dictionary
	var _cached_cells: Array[Vector2i]
	var _cached_center_px: Vector2

	func _init(p_uid: int, p_kind: String, p_cell: Vector2i, p_turn: int = 0, p_spec: Dictionary = {}, p_floor_z: int = 0) -> void:
		uid = p_uid
		kind = p_kind
		cell = p_cell
		floor_z = p_floor_z
		quarter_turn = posmod(p_turn, 4)
		if not p_spec.is_empty():
			_cached_spec = p_spec
		elif BUILDINGS.has(kind):
			_cached_spec = BUILDINGS[kind]
		else:
			_cached_spec = BalanceData.module_spec(kind)
		max_hp = float(_cached_spec.get("hp", 100.0))
		hp = max_hp
		var raw: Array = _cached_spec.get("footprint", [Vector2i.ZERO])
		_cached_cells = []
		var min_v := Vector2(INF, INF)
		var max_v := Vector2(-INF, -INF)
		for off_v in raw:
			var off: Vector2i = off_v
			var rot := off
			if quarter_turn == 1:
				rot = Vector2i(-off.y, off.x)
			elif quarter_turn == 2:
				rot = Vector2i(-off.x, -off.y)
			elif quarter_turn == 3:
				rot = Vector2i(off.y, -off.x)
			var c := cell + rot
			_cached_cells.append(c)
			min_v.x = minf(min_v.x, float(c.x))
			min_v.y = minf(min_v.y, float(c.y))
			max_v.x = maxf(max_v.x, float(c.x))
			max_v.y = maxf(max_v.y, float(c.y))
		_cached_center_px = (Vector2(cell) * CELL) if _cached_cells.is_empty() else (((min_v + max_v) * 0.5) * CELL)

	func spec() -> Dictionary:
		return _cached_spec

	func cells() -> Array[Vector2i]:
		return _cached_cells

	func local_center_px() -> Vector2:
		return _cached_center_px

	func duplicate_building() -> Building:
		var b := Building.new(uid, kind, cell, quarter_turn, _cached_spec, floor_z)
		b.hp = hp
		b.max_hp = max_hp
		return b

# 3차원 복층 행성 지형 · 광맥 · ONI 시야 안개 · 마인크래프트 던전 지하 구조
var planet_seed: int = 42077
var planet_name: String = "KEPLER-452B · 3층 복층 콜로니"
var active_floor: int = 0       # 0=지상층, -1=지하 1층, -2=지하 2층
var floor_terrains: Dictionary = {}  # int z -> Dictionary[Vector2i, String]
var floor_minerals: Dictionary = {}  # int z -> Dictionary[Vector2i, Dictionary]
var floor_explored: Dictionary = {}  # int z -> PackedByteArray
var floor_rooms: Dictionary = {}     # int z -> Array[Rect2i]
var vertical_shafts: Array[Vector2i] = [] # 0층↔-1층↔-2층 3차원 연속 수직 갱도 좌표
var terrain: Dictionary = {}         # 현재 active_floor 지형 참조
var minerals: Dictionary = {}        # 현재 active_floor 광맥 참조
var explored: PackedByteArray = PackedByteArray() # 현재 active_floor 시야 참조
var fog_enabled: bool = true
var terrain_revision: int = 0
var fog_revision: int = 0
var buildings: Array[Building] = []
var _cell_to_bldg: Dictionary = {}   # Vector3i(x, y, z) -> Building
var _uid_to_bldg: Dictionary = {}    # int -> Building (O(1) 조회)
var _next_uid: int = 1
var revision: int = 0

# 성능 최적화 캐시 (토폴로지·지형 변경 시에만 재계산!)
var _econ_cache_rev: int = -1
var _econ_cache_terrain_rev: int = -1
var _cached_p_sup: float = 0.0
var _cached_p_dem: float = 0.0
var _cached_o2_prod: float = 0.0
var _cached_food_prod: float = 0.0
var _cached_water_prod: float = 0.0
var _cached_ore_prod: float = 0.0
var _cached_ore_in: float = 0.0
var _cached_alloy_out: float = 0.0
var _cached_alloy_in: float = 0.0
var _cached_cred_prod: float = 0.0
var _cached_heat_sum: float = 0.0
var _cached_house_sum: int = 0
var _cached_stor_sum: float = 400.0
var _cached_bat_sum: float = 60.0
var _cached_def_sum: float = 0.0
var _cached_morale_bonus: float = 0.0
var _cached_thermal_ctrl: float = 0.0
var _turrets_cache: Array[Building] = []
var _shield_domes_cache: Array[Building] = []
var _medbays_cache: Array[Building] = []
var _launchpads_cache: Array[Building] = []
var _work_targets_cache: Array[Vector2i] = []
var _work_targets_rev: int = -1
var _installable_slots_cache: Array[Vector2i] = []
var _installable_slots_rev: int = -1
var _installable_slots_terrain_rev: int = -1
var _installable_slots_fog_rev: int = -1
var _light_buf_r: PackedFloat32Array = PackedFloat32Array()
var _light_buf_g: PackedFloat32Array = PackedFloat32Array()
var _light_buf_b: PackedFloat32Array = PackedFloat32Array()

# 자동 격벽 및 도어 (Edge Key -> Dictionary)
var bulkheads: Dictionary = {}
var _walkability_cache: Dictionary = {}
var _walkability_rev: int = -1

# 콜로니 거주민 (최대 50명!)
var colonists: Array[Dictionary] = []
var _next_colonist_id: int = 1

# 실시간 자원 · 생존 · 전력 · 열 시뮬레이션 상태
var sim_time: float = 0.0
var sim_speed: float = 1.0 # 0.0=일시정지, 1.0, 2.0, 4.0
var credits: float = 2400.0
var ore_stock: float = 280.0
var stone_stock: float = 160.0
var alloy_stock: float = 220.0
var food_stock: float = 180.0
var water_stock: float = 180.0
var oxygen_pct: float = 98.0
var morale_pct: float = 84.0
var avg_temp_c: float = 22.0
var battery_stored: float = 100.0
var battery_cap: float = 120.0
var storage_cap: float = 800.0

# 초당 수지 (텔레메트리 표시용)
var power_supply: float = 0.0
var power_demand: float = 0.0
var power_efficiency: float = 1.0
var o2_net_rate: float = 0.0
var food_net_rate: float = 0.0
var water_net_rate: float = 0.0
var ore_net_rate: float = 0.0
var alloy_net_rate: float = 0.0
var credit_net_rate: float = 0.0
var heat_net_rate: float = 0.0
var thermal_ctrl_rating: float = 0.0
var housing_capacity: int = 0
var defense_rating: float = 0.0

# 7대 행성 위험요소 상태 (운석낙하·야생외계생물·지성외계함대·질병·자원부족·온도관리·식량부족)
var auto_hazards_enabled: bool = true
var external_combat_managed: bool = false  # ColonyMode 실전 전투(EnemyShip+Projectile+TargetTracking) 위임 플래그
var pending_fleet_spawns: int = 0          # ColonyMode가 스폰해야 할 프리셋 적 함선 대기 수
var active_meteors: Array[Dictionary] = []  # 낙하 운석 (랜덤 광물 자원 + 돌 낙하 · 0F)
var wild_aliens: Array[Dictionary] = []     # 야생 외계 생명체 (floor_z별 습격)
var alien_fleet: Array[Dictionary] = []     # 지성 외계 함대 (0F 상공 침공 · ColonyMode 실전 EnemyShip 동기화)
var active_impacts: Array[Dictionary] = []  # 폭발·충돌 링 연출 (floor_z 포함)
var hazard_log: Array[Dictionary] = []      # 최근 위험 알림 로그
var thermal_event: String = "none"          # "none" | "heatwave" | "coldsnap"
var thermal_event_timer: float = 0.0
var thermal_state: String = "normal"        # "normal" | "overheat" | "freezing"
var starvation_active: bool = false
var shortage_flags: Dictionary = {
	"power": false, "ore": false, "alloy": false,
	"water": false, "oxygen": false, "food": false,
}
var infected_count: int = 0
var meteors_intercepted: int = 0
var meteors_landed: int = 0
var wild_aliens_defeated: int = 0
var alien_ships_defeated: int = 0

# -100m 3x4 모빌 슈트 / 소형 전투기 빌드 & 수직 카타펄트 사출 상태
var ms_blueprint_id: String = "rx_vanguard"
var ms_blueprint_name: String = "RX-78 뱅가드 MS"
var ms_craft_type: String = "mobile_suit"
var ms_blueprint_grid: Dictionary = {}        # Vector2i(0..2, 0..3) -> ms_part_kind
var active_launches: Array[Dictionary] = []   # -100m -> 0m 수직 카타펄트 사출 중인 기체 목록
var active_sorties: Array[Dictionary] = []    # 0m 지상 출격 완료하여 전투/초계 중인 MS·소형 전투기
var launch_door_open: float = 0.0             # 0m 출격 해치 도어 개폐도 (0.0=닫힘 ~ 1.0=완전개방)
var total_ms_launches: int = 0
var _next_launch_id: int = 1
var diseases_cured: int = 0
var _next_hazard_id: int = 1
var _hazard_rng := RandomNumberGenerator.new()

# 운석 요격 & 채굴 시각 이벤트 (ColonyMode가 렌더)
var active_beams: Array[Dictionary] = []   # {"from": Vector2, "to": Vector2, "color": Color, "ttl": float}
var active_rockets: Array[Dictionary] = [] # {"pos": Vector2, "vel": Vector2, "ttl": float}
var _meteor_timer: float = 12.0
var _wild_alien_timer: float = 24.0
var _alien_fleet_timer: float = 34.0
var _disease_timer: float = 28.0
var _weather_timer: float = 42.0
var _turret_fire_cd: float = 0.0
var _medbay_cure_cd: float = 0.0
var _rocket_timer: float = 5.0
var _repath_accum: float = 0.0

const DISEASE_NAMES := ["규소 폐렴", "포자 열병", "방사선 감염"]
const WILD_ALIEN_SPECIES := ["크롤러", "스파인 비스트", "심연 포식자"]
const ALIEN_SHIP_CLASSES := ["레이더 초계정", "플라즈마 구축함", "궤도 폭격선"]
const METEOR_RESOURCES := ["iron", "titanium", "ice", "uranium"]

## 표준 파트 데이터(Balance.MODULES + part_tuning_runtime.txt) 공유 해석기 (SSOT)
static func _resolve_spec_internal(kind: String) -> Dictionary:
	if _resolved_spec_cache.has(kind):
		return _resolved_spec_cache[kind] as Dictionary
	var out: Dictionary = {}
	if BUILDINGS.has(kind):
		out = (BUILDINGS[kind] as Dictionary).duplicate(true)
		var std_kind := str(STANDARD_PART_LINK.get(kind, ""))
		if not std_kind.is_empty() and BalanceData.MODULES.has(std_kind):
			var std_sp: Dictionary = BalanceData.module_spec(std_kind)
			out["std_kind"] = std_kind
			# 빌드 모드 표준 파트 타일 점유(footprint)와 텍스처(cosmo_id) 100% 그대로 상속 (이미지 늘리기 원천 금지!)
			out["footprint"] = std_sp.get("footprint", [Vector2i.ZERO])
			out["cosmo_id"] = str(std_sp.get("cosmo_id", ""))
			out["mass"] = float(std_sp.get("mass", 1.5))
			out["grade"] = str(std_sp.get("grade", "common"))
			out["material"] = str(std_sp.get("material", "standard"))
			out["design_theme"] = str(std_sp.get("design_theme", "terran_human"))
			out["shared_display_name"] = str(std_sp.get("display_name", std_kind))
			var std_hp := float(std_sp.get("hp", 40.0))
			if std_hp > 0.0:
				out["hp"] = maxf(std_hp, float(out.get("hp", std_hp)))
		else:
			out["use_dummy_texture"] = true
	elif BalanceData.MODULES.has(BalanceData.normalize_kind(kind)):
		# 표준 Balance.MODULES 파트를 콜로니에 직접 배치할 때도 100% 공유 지원!
		var norm := BalanceData.normalize_kind(kind)
		var std_sp: Dictionary = BalanceData.module_spec(norm)
		out = std_sp.duplicate(true)
		out["std_kind"] = norm
		out["name"] = str(std_sp.get("display_name", std_sp.get("label", norm)))
		out["cost"] = BalanceData.part_credit_cost(norm)
		out["footprint"] = std_sp.get("footprint", [Vector2i.ZERO])
		out["walkable"] = (norm != "cosmo_armor" and norm != "cosmo_armor_2x1" and norm != "armor" and norm != "block")
		out["is_corridor"] = (norm == "cosmo_corridor" or norm == "cosmo_conveyor" or norm == "cosmo_airlock" or bool(std_sp.get("is_core", false)))
		if norm == "oni_cooler" or norm == "cosmo_radiator":
			out["category"] = "power"
			out["heat"] = -22.0
			out["thermal_ctrl"] = 18.0
			out["summary"] = "표준 공유 파트 · 열교환/냉각 제어"
		elif norm == "cosmo_reactor_small" or norm == "cosmo_reactor_med" or norm == "cosmo_reactor_large":
			out["category"] = "power"
			out["power"] = 36.0 if norm == "cosmo_reactor_small" else (64.0 if norm == "cosmo_reactor_med" else 110.0)
			out["heat"] = 12.0 if norm == "cosmo_reactor_small" else 20.0
			out["summary"] = "표준 공유 원자로 · 대용량 전력 공급"
		elif norm == "battery" or norm == "cosmo_power_storage":
			out["category"] = "power"
			out["battery_cap"] = 120.0
			out["summary"] = "표준 공유 축전지 · 전력 버퍼"
		elif norm == "cosmo_cockpit" or norm == "core" or norm == "cosmo_control_med" or norm == "cosmo_control_small":
			out["category"] = "habitat"
			out["is_core"] = (norm == "cosmo_cockpit" or norm == "core" or norm == "cosmo_control_med")
			out["housing"] = 6
			out["power"] = 24.0
			out["o2"] = 14.0
			out["food"] = 6.0
			out["water"] = 6.0
			out["storage"] = 300.0
			out["summary"] = "표준 공유 사령부 · 코어/생존 지원"
		elif norm == "cosmo_flak" or norm == "cosmo_pd" or norm == "missile_launcher" or norm == "mini_missile_launcher" or (not str(std_sp.get("weapon_type", "none")).is_empty() and str(std_sp.get("weapon_type", "none")) != "none"):
			out["category"] = "defense"
			out["surface_only"] = true
			out["defense_rating"] = 18.0
			out["summary"] = "지표 전용 · 표준 공유 무기 포탑 (실전 발사체)"
		elif int(std_sp.get("shield", 0)) > 0 or "shield" in norm:
			out["category"] = "defense"
			out["surface_only"] = true
			out["defense_rating"] = 30.0
			out["summary"] = "표준 공유 방어막 생성기"
		elif norm == "cosmo_sensor_array":
			out["category"] = "defense"
			out["mine_mult_bonus"] = 0.15
			out["summary"] = "표준 공유 센서 · 시야 안개 탐사 반경 +15"
		elif norm == "cosmo_crew_quarters" or norm == "cosmo_crew_bunk":
			out["category"] = "habitat"
			out["housing"] = 6
			out["summary"] = "표준 공유 숙소 · 수용 +6"
		else:
			out["category"] = "structure"
			out["summary"] = "표준 공유 함선·콜로니 파트"
	else:
		return _resolve_spec_internal("colony_corridor")
	_resolved_spec_cache[kind] = out
	return out

static func building_spec(kind: String) -> Dictionary:
	return _resolve_spec_internal(kind)

static func entries_for_category(cat_id: String) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	for k in BUILDINGS.keys():
		var sp: Dictionary = _resolve_spec_internal(str(k))
		if cat_id.is_empty() or str(sp.get("category", "")) == cat_id:
			var row := sp.duplicate(true)
			row["kind"] = str(k)
			out.append(row)
	if cat_id.is_empty() or cat_id == "defense":
		for wk in SHARED_WEAPON_KINDS:
			var wsp: Dictionary = _resolve_spec_internal(wk)
			var wrow := wsp.duplicate(true)
			wrow["kind"] = wk
			out.append(wrow)
	return out

## 콜로니 건물 → Balance.WEAPONS 표준 무기 키 매핑 (일반 전투/빌드 모드 무기 로직 100% 공유!)
static func weapon_kind_for_building(b: Building) -> String:
	if b == null:
		return ""
	match b.kind:
		"colony_flak_turret":
			return "cosmo_flak"
		"missile_launcher":
			return "missile"
		"mini_missile_launcher":
			return "mini_missile"
	var sp := b.spec()
	var std_k := str(sp.get("std_kind", b.kind))
	if std_k == "missile_launcher":
		return "missile"
	if std_k == "mini_missile_launcher":
		return "mini_missile"
	if BalanceData.WEAPONS.has(std_k):
		return std_k
	return ""

func get_weapon_buildings(z: int = 0) -> Array[Building]:
	var out: Array[Building] = []
	for b in buildings:
		if b.floor_z == z and not weapon_kind_for_building(b).is_empty():
			out.append(b)
	return out

static func floor_depth_meters(z: int) -> int:
	return z * DEPTH_METERS_PER_FLOOR

static func floor_depth_short(z: int) -> String:
	return "0m" if z == 0 else ("%dm" % (z * DEPTH_METERS_PER_FLOOR))

static func floor_label(z: int) -> String:
	for fb in FLOOR_BANDS:
		if int(fb.floor) == z:
			return str(fb.label)
	return "%dm" % (z * DEPTH_METERS_PER_FLOOR)

static func floor_band_color(z: int) -> Color:
	for fb in FLOOR_BANDS:
		if int(fb.floor) == z:
			return fb.color as Color
	return Color("6ef2ff")

static func rotate_offset(off: Vector2i, turn: int) -> Vector2i:
	var t := posmod(turn, 4)
	match t:
		1: return Vector2i(-off.y, off.x)
		2: return Vector2i(-off.x, -off.y)
		3: return Vector2i(off.y, -off.x)
	return off

static func edge_key(a: Vector2i, b: Vector2i) -> String:
	return ShipInteriorSimScript.edge_key(a, b)

func _init() -> void:
	_hazard_rng.seed = planet_seed + 911
	load_ms_preset("rx_vanguard")
	generate_planet(planet_seed)

func set_active_floor(z: int) -> void:
	var target_z := clampi(z, MIN_FLOOR, MAX_FLOOR)
	if not floor_terrains.has(target_z):
		return
	active_floor = target_z
	terrain = floor_terrains[active_floor] as Dictionary
	minerals = floor_minerals[active_floor] as Dictionary
	explored = floor_explored[active_floor] as PackedByteArray
	_installable_slots_rev = -1
	_walkability_rev = -1
	_rebuild_bulkheads_and_doors()

func buildings_on_floor(z: int) -> Array[Building]:
	var out: Array[Building] = []
	for b in buildings:
		if b.floor_z == z:
			out.append(b)
	return out

## 3차원 연속 지질(0층 지표 / -1층·-2층 ONI 지질) + 마인크래프트 던전 스타일 지하 동굴·방·수직 갱도 생성
func generate_planet(seed_val: int = 42077) -> void:
	planet_seed = seed_val
	floor_terrains.clear()
	floor_minerals.clear()
	floor_explored.clear()
	floor_rooms.clear()
	vertical_shafts = [
		Vector2i(CENTER_X, CENTER_Y),       # 중앙 메인 수직 리프트 갱도 (0층↔-1층↔-2층)
		Vector2i(CENTER_X - 14, CENTER_Y),  # 서측 광산 수직 갱도
		Vector2i(CENTER_X + 14, CENTER_Y),  # 동측 광산 수직 갱도
	]
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_val

	for z in FLOOR_LEVELS:
		var t_map: Dictionary = {}
		var m_map: Dictionary = {}
		var exp_arr := PackedByteArray()
		exp_arr.resize(GRID_W * GRID_H)
		exp_arr.fill(255 if z == 0 else 0) # 지상층(0F)은 태양광 전 구역 개방, 지하(-1F/-2F)는 ONI 시야 안개 적용
		floor_terrains[z] = t_map
		floor_minerals[z] = m_map
		floor_explored[z] = exp_arr
		floor_rooms[z] = [] as Array[Rect2i]

	# 1) 3차원 연속 지질 필드: 동일 (x, y) 컬럼이 z=0 -> -1 .. -10 (B10F 마그마 코어)까지 자연스럽게 심화 연결!
	var ph_x := rng.randf_range(0.0, TAU)
	var ph_y := rng.randf_range(0.0, TAU)
	for y in range(GRID_H):
		for x in range(GRID_W):
			var c := Vector2i(x, y)
			var nx := float(x) * 0.22 + ph_x
			var ny := float(y) * 0.24 + ph_y
			for z in FLOOR_LEVELS:
				var nz := float(z) * 0.42
				var bio_v := sin(nx + nz) * cos(ny - nz * 0.6) + 0.45 * sin((nx + ny) * 0.7 + nz * 1.1)
				var ore_v := sin(nx * 1.85 + nz * 0.8 + 2.1) * cos(ny * 1.75 - nz * 0.7 + 1.3)
				var t_map: Dictionary = floor_terrains[z]
				var m_map: Dictionary = floor_minerals[z]
				var depth := absi(z)
				if z == 0:
					# 0F 지표면: 사암/표토, 고원 암반, 서리 패치
					if bio_v > 0.52:
						t_map[c] = "ice_aquifer"
					elif bio_v < -0.45:
						t_map[c] = "basalt"
					else:
						t_map[c] = "regolith"
					if ore_v > 0.78 and c.distance_to(Vector2i(CENTER_X, CENTER_Y)) > 5.5:
						m_map[c] = {"kind": "ice" if bio_v > 0.52 else "iron", "amount": 1600.0}
				elif depth <= 2:
					# B1F~B2F: 사암·화강암·초기 빙하 대수층
					if bio_v > 0.44:
						t_map[c] = "ice_aquifer"
					elif bio_v < (-0.15 if depth == 1 else 0.15):
						t_map[c] = "basalt"
					else:
						t_map[c] = "regolith"
					if ore_v > 0.54:
						var mk1 := "ice" if t_map[c] == "ice_aquifer" else ("titanium" if depth == 2 or bio_v < -0.25 else "iron")
						m_map[c] = {"kind": mk1, "amount": 2600.0 + float(depth) * 400.0}
				elif depth == 3 or depth == 6:
					# B3F / B6F: 빙하 대수층·심층 빙하구 (옥실라이트·얼음·티타늄)
					if bio_v > -0.18:
						t_map[c] = "ice_aquifer"
					elif depth == 6 and bio_v < -0.48:
						t_map[c] = "crystal_deep"
					else:
						t_map[c] = "basalt"
					if ore_v > 0.48:
						var mk3 := "ice" if t_map[c] == "ice_aquifer" else ("uranium" if t_map[c] == "crystal_deep" else "titanium")
						m_map[c] = {"kind": mk3, "amount": 3200.0 + float(depth) * 450.0}
				elif depth == 4 or depth == 5:
					# B4F 생체 동굴층 / B5F 현무암 공업층 (바이오·우라늄·철·티타늄 풍부)
					if bio_v > 0.50:
						t_map[c] = "ice_aquifer"
					elif depth == 5 and bio_v < -0.35:
						t_map[c] = "crystal_deep"
					elif bio_v < 0.15:
						t_map[c] = "basalt"
					else:
						t_map[c] = "regolith"
					if ore_v > 0.46:
						var mk4 := "uranium" if (depth == 4 and bio_v > -0.15) else ("titanium" if depth == 5 else "iron")
						m_map[c] = {"kind": mk4, "amount": 3600.0 + float(depth) * 500.0}
				elif depth == 7 or depth == 8:
					# B7F 어비설 균열 / B8F 우라늄 금광층 (Katairite 어비설라이트 + 우라늄 + 금아말감/지열)
					if bio_v < -0.45:
						t_map[c] = "magma_core"
					elif bio_v < 0.42:
						t_map[c] = "crystal_deep"
					else:
						t_map[c] = "basalt"
					if t_map[c] == "magma_core" and ore_v > 0.25:
						m_map[c] = {"kind": "geothermal", "amount": 99999.0}
					elif ore_v > 0.42:
						var mk7 := "geothermal" if (depth == 8 and bio_v < 0.05) else ("uranium" if t_map[c] == "crystal_deep" else "titanium")
						m_map[c] = {"kind": mk7, "amount": 4800.0 + float(depth) * 600.0}
				else:
					# B9F 흑요석 맨틀 / B10F 최심층 마그마 코어 (Obsidian + 초고밀도 마그마/금아말감/우라늄)
					if bio_v < (0.08 if depth == 9 else 0.35):
						t_map[c] = "magma_core"
					elif bio_v < 0.65:
						t_map[c] = "crystal_deep"
					else:
						t_map[c] = "basalt"
					if t_map[c] == "magma_core" and ore_v > (0.20 if depth == 9 else 0.12):
						m_map[c] = {"kind": "geothermal", "amount": 99999.0}
					elif ore_v > 0.38:
						m_map[c] = {"kind": "uranium" if t_map[c] == "crystal_deep" else "titanium", "amount": 6500.0 + float(depth) * 700.0}

	# 2) 마인크래프트 던전 생성기(DungeonGenerator + CaveNetwork) 스타일로 B1F ~ B10F 전 10개 지하층 동굴·방 조각!
	for z in FLOOR_LEVELS:
		if z < 0:
			_carve_dungeon_floor(z, rng)

	# 3) 0F ↔ B1F ~ B10F 수직 갱도(Vertical Shafts) 전 11층 3D 정렬 연결 표시
	for sc in vertical_shafts:
		for z in FLOOR_LEVELS:
			(floor_terrains[z] as Dictionary)[sc] = "shaft"
			(floor_minerals[z] as Dictionary).erase(sc)

	set_active_floor(active_floor)
	terrain_revision += 1
	fog_revision += 1

## MinecraftDungeonGodot의 DungeonGenerator(비겹침 방 + 3칸 L-통로) & CaveNetwork(모따기 동굴 방) 참고 3D 지하 생성기
func _carve_dungeon_floor(z: int, rng: RandomNumberGenerator) -> void:
	var t_map: Dictionary = floor_terrains[z]
	var m_map: Dictionary = floor_minerals[z]
	var rooms: Array[Rect2i] = []

	# 1) 모든 수직 갱도 좌표(vertical_shafts)에 모따기 중앙/광산 허브 방(CaveNetwork 스타일)을 먼저 보장 -> 3D 층간 완벽 정렬!
	for idx in range(vertical_shafts.size()):
		var sc: Vector2i = vertical_shafts[idx]
		var rw := 7 if idx == 0 else 5
		var rh := 5 if idx == 0 else 5
		var r := Rect2i(sc.x - int(rw / 2), sc.y - int(rh / 2), rw, rh)
		rooms.append(r)
		_carve_chamfered_room(t_map, m_map, r)

	# 2) 추가 지하 동굴 포켓 시도 배치 (지하층의 ~75-85%는 빽빽한 ONI 암석으로 채우고, 3D 연결 자연 동굴만 조각!)
	var attempts := 14 if z == -1 else 16
	for _a in range(attempts):
		var rw := rng.randi_range(4, 6)
		var rh := rng.randi_range(3, 5)
		var rx := rng.randi_range(3, GRID_W - rw - 4)
		var ry := rng.randi_range(3, GRID_H - rh - 4)
		var room := Rect2i(rx, ry, rw, rh)
		var overlaps := false
		for other in rooms:
			if room.grow(2).intersects(other):
				overlaps = true
				break
		if overlaps:
			continue
		_carve_chamfered_room(t_map, m_map, room)
		var nearest := rooms[0].get_center()
		var best_d := nearest.distance_squared_to(room.get_center())
		for other in rooms:
			var d := other.get_center().distance_squared_to(room.get_center())
			if d < best_d:
				best_d = d
				nearest = other.get_center()
		_carve_l_corridor(t_map, m_map, room.get_center(), nearest, rng.randi_range(0, 1) == 0)
		rooms.append(room)

	# 3) 수직 갱도 3개 허브를 좁은 갱도 통로로 상호 연결 (항상 완전 연결 그래프 보장, 암석 밀도 유지!)
	for i in range(1, mini(3, rooms.size())):
		_carve_l_corridor(t_map, m_map, rooms[0].get_center(), rooms[i].get_center(), true)

	floor_rooms[z] = rooms

func _carve_chamfered_room(t_map: Dictionary, m_map: Dictionary, r: Rect2i) -> void:
	for y in range(r.position.y, r.end.y):
		for x in range(r.position.x, r.end.x):
			var is_corner := (x == r.position.x or x == r.end.x - 1) and (y == r.position.y or y == r.end.y - 1)
			if is_corner and r.size.x >= 4 and r.size.y >= 4:
				continue # CaveNetwork 모따기(chamfered) 자연 동굴 모서리
			var c := Vector2i(x, y)
			if is_in_bounds(c):
				t_map[c] = "excavated"
				m_map.erase(c)

func _carve_l_corridor(t_map: Dictionary, m_map: Dictionary, a: Vector2i, b: Vector2i, x_first: bool) -> void:
	var cur := a
	while cur != b:
		# 1~2칸 폭의 좁은 암반 굴착 갱도 (주변은 빽빽한 ONI 암석 유지!)
		if is_in_bounds(cur):
			t_map[cur] = "excavated"
			m_map.erase(cur)
		if (x_first and cur.x != b.x) or cur.y == b.y:
			cur.x += signi(b.x - cur.x)
		else:
			cur.y += signi(b.y - cur.y)

## GPU 셰이더용 64x40 데이터 · 시야 안개 · 동적 2D 컬러 조명 라이트맵 · ONI 표면 광택/열/빙하 마스크 고속 갱신 (Bounding-Box O(sum(r^2)))
func fill_gpu_floor_images(z: int, data_img: Image, fog_img: Image, light_img: Image, sheen_img: Image = null) -> void:
	if data_img == null or fog_img == null or light_img == null:
		return
	var t_map: Dictionary = floor_terrains.get(z, terrain)
	var m_map: Dictionary = floor_minerals.get(z, minerals)
	var exp_arr: PackedByteArray = floor_explored.get(z, explored)
	var t_ids := {
		"sky": 0, "regolith": 1, "basalt": 2, "ice_aquifer": 3,
		"crystal_deep": 4, "magma_core": 5, "meteor_rock": 6, "excavated": 7, "shaft": 8,
	}
	var m_ids := {"iron": 1, "titanium": 2, "ice": 3, "uranium": 4, "geothermal": 5}

	# 1) 동적 광원 목록 수집 + Bounding-Box 평면 버퍼 누적 (전수 64*40*60 루프 제거 -> 최대 10x 고속화!)
	var total_cells := GRID_W * GRID_H
	if _light_buf_r.size() != total_cells:
		_light_buf_r.resize(total_cells)
		_light_buf_g.resize(total_cells)
		_light_buf_b.resize(total_cells)
	_light_buf_r.fill(0.0)
	_light_buf_g.fill(0.0)
	_light_buf_b.fill(0.0)

	var lights: Array[Dictionary] = []
	for sc in vertical_shafts:
		lights.append({"pos": Vector2(sc), "r": 5.5, "col": Color(0.55, 0.90, 1.0), "pwr": 0.95})
	var pwr_scale := 0.85 if power_efficiency >= 0.35 else 0.30
	for b in buildings:
		if b.floor_z != z:
			continue
		var l_col := Color(0.95, 0.80, 0.56)
		var l_rad := 4.4
		var l_pwr := pwr_scale
		match b.kind:
			"colony_hub":
				l_col = Color(0.60, 0.94, 1.0); l_rad = 7.5; l_pwr = 1.25
			"colony_reactor":
				l_col = Color(0.52, 1.0, 0.62); l_rad = 6.5; l_pwr = 1.20
			"colony_smelter", "colony_geothermal":
				l_col = Color(1.0, 0.56, 0.24); l_rad = 6.0; l_pwr = 1.15
			"colony_hydroponics":
				l_col = Color(0.54, 1.0, 0.70); l_rad = 5.5; l_pwr = 1.0
			"colony_medbay", "colony_shield_dome", "colony_scanner":
				l_col = Color(0.46, 0.92, 1.0); l_rad = 5.8; l_pwr = 1.05
			"colony_corridor", "colony_conveyor", "colony_ladder", "colony_airlock":
				l_col = Color(0.96, 0.82, 0.58); l_rad = 3.8; l_pwr = 0.68
		lights.append({"pos": Vector2(b.cell), "r": l_rad, "col": l_col, "pwr": l_pwr})

	for lt in lights:
		var lp: Vector2 = lt.pos
		var rad: float = float(lt.r)
		var rad2: float = rad * rad
		var inv_rad: float = 1.0 / maxf(rad, 0.001)
		var pwr: float = float(lt.pwr)
		var lc: Color = lt.col
		var min_x := maxi(0, int(floor(lp.x - rad)))
		var max_x := mini(GRID_W - 1, int(ceil(lp.x + rad)))
		var min_y := maxi(0, int(floor(lp.y - rad)))
		var max_y := mini(GRID_H - 1, int(ceil(lp.y + rad)))
		for ly in range(min_y, max_y + 1):
			var dy := float(ly) - lp.y
			var dy2 := dy * dy
			var roff := ly * GRID_W
			for lx in range(min_x, max_x + 1):
				var dx := float(lx) - lp.x
				var d2 := dx * dx + dy2
				if d2 < rad2:
					var att := 1.0 - sqrt(d2) * inv_rad
					att = att * att * pwr
					var idx := roff + lx
					_light_buf_r[idx] += lc.r * att
					_light_buf_g[idx] += lc.g * att
					_light_buf_b[idx] += lc.b * att

	var use_exp_arr := (z != 0 and fog_enabled and exp_arr.size() == total_cells)
	var has_sheen := (sheen_img != null)
	for y in range(GRID_H):
		var row_off := y * GRID_W
		for x in range(GRID_W):
			var c := Vector2i(x, y)
			var tk := str(t_map.get(c, "regolith"))
			var tid: int = int(t_ids.get(tk, 1))
			var mid: int = 0
			var has_b_bool := _cell_to_bldg.has(Vector3i(x, y, z))
			if m_map.has(c) and not has_b_bool:
				mid = int(m_ids.get(str((m_map[c] as Dictionary).get("kind", "")), 0))
			var has_b: int = 255 if has_b_bool else 0
			var idx := row_off + x
			var is_exp := (not use_exp_arr) or (exp_arr[idx] > 0)
			var exp_b: int = 255 if is_exp else 0
			data_img.set_pixel(x, y, Color8(tid, mid, has_b, exp_b))
			fog_img.set_pixel(x, y, Color8(exp_b, 0, 0, 255))

			var lr: float = _light_buf_r[idx]
			var lg: float = _light_buf_g[idx]
			var lb: float = _light_buf_b[idx]
			if tk == "magma_core" or mid == 5:
				lr += 0.65; lg += 0.22; lb += 0.05
			elif mid == 4: # uranium bioluminescence
				lr += 0.14; lg += 0.45; lb += 0.12
			light_img.set_pixel(x, y, Color(clampf(lr, 0.0, 1.0), clampf(lg, 0.0, 1.0), clampf(lb, 0.0, 1.0), 1.0))

			# ONI Klei/BatchedAnimationShine & Temperature 마스크 (R=금속 광맥 광택, G=마그마/지열 발광, B=빙하/어비설 결정 반짝임, A=영하 서리)
			if has_sheen:
				if not is_exp or z == 0 or tid == 7 or tid == 8:
					sheen_img.set_pixel(x, y, Color8(0, 0, 0, 0))
				else:
					var sr := 0
					var sg := 0
					var sb := 0
					var sa := 0
					if mid == 1 or mid == 2 or mid == 5:
						sr = 220
					if tk == "magma_core" or mid == 5:
						sg = 210
					if tk == "ice_aquifer" or tk == "crystal_deep" or mid == 3:
						sb = 215
					if tk == "ice_aquifer" or mid == 3:
						sa = 165
					sheen_img.set_pixel(x, y, Color8(sr, sg, sb, sa))

func fill_gpu_data_images(data_img: Image, fog_img: Image) -> void:
	var dummy_light := Image.create(GRID_W, GRID_H, false, Image.FORMAT_RGB8)
	fill_gpu_floor_images(active_floor, data_img, fog_img, dummy_light)

func is_explored(c: Vector2i, z: int = 999) -> bool:
	var fz := active_floor if z == 999 else z
	if fz == 0 or not fog_enabled:
		return true
	if not is_in_bounds(c):
		return false
	var exp_arr: PackedByteArray = floor_explored.get(fz, explored)
	if exp_arr.size() != GRID_W * GRID_H:
		return true
	return exp_arr[c.y * GRID_W + c.x] > 0

func reveal_circle(center: Vector2i, radius: int, z: int = 999) -> bool:
	var fz := active_floor if z == 999 else z
	var exp_arr: PackedByteArray = floor_explored.get(fz, explored)
	if exp_arr.size() != GRID_W * GRID_H:
		return false
	var changed := false
	var r2 := radius * radius
	var min_y := maxi(0, center.y - radius)
	var max_y := mini(GRID_H - 1, center.y + radius)
	var min_x := maxi(0, center.x - radius)
	var max_x := mini(GRID_W - 1, center.x + radius)
	for y in range(min_y, max_y + 1):
		var dy := y - center.y
		var dy2 := dy * dy
		var row_off := y * GRID_W
		for x in range(min_x, max_x + 1):
			var dx := x - center.x
			if dx * dx + dy2 <= r2:
				var idx := row_off + x
				if exp_arr[idx] == 0:
					exp_arr[idx] = 255
					changed = true
	if changed:
		floor_explored[fz] = exp_arr
		if fz == active_floor:
			explored = exp_arr
		fog_revision += 1
	return changed

func rebuild_fog_visibility(reset_all: bool = false) -> void:
	for z in FLOOR_LEVELS:
		var exp_arr: PackedByteArray = floor_explored.get(z, PackedByteArray())
		if reset_all or exp_arr.size() != GRID_W * GRID_H:
			exp_arr.resize(GRID_W * GRID_H)
			exp_arr.fill(255 if z == 0 else 0)
			floor_explored[z] = exp_arr
		if z < 0:
			for sc in vertical_shafts:
				reveal_circle(sc, 4, z)
	for b in buildings:
		var rad := 5
		if b.kind == "colony_scanner" or b.kind == "cosmo_sensor_array":
			rad = 13
		elif b.kind == "colony_hub":
			rad = 8
		elif b.kind == "colony_laser_miner" or b.kind == "colony_drill":
			rad = 6
		reveal_circle(b.cell, rad, b.floor_z)
	for c_dict in colonists:
		reveal_circle(c_dict.cell as Vector2i, 4, int(c_dict.get("floor_z", 0)))
	explored = floor_explored[active_floor] as PackedByteArray
	fog_revision += 1

func get_explored_ratio(z: int = 999) -> float:
	var fz := active_floor if z == 999 else z
	var exp_arr: PackedByteArray = floor_explored.get(fz, explored)
	if exp_arr.is_empty():
		return 1.0
	var cnt := 0
	for v in exp_arr:
		if v > 0:
			cnt += 1
	return float(cnt) / float(exp_arr.size())

## SSOT 설치 가능 타일 판정:
## - 탐색 안 된(미탐사 Fog) 위치에는 설치 절대 불가
## - 지하층(B1F/B2F): 굴착된 동굴 바닥(excavated) 또는 수직 갱도(shaft) 타일에만 설치 가능 (고체 암석 타일 직접 설치 불가)
## - 지표면(0F): 마그마/미정리 운석암 제외, 일반 지표 타일에만 설치 가능
func is_cell_buildable(c: Vector2i, z: int = 999) -> bool:
	var fz := active_floor if z == 999 else z
	if not is_in_bounds(c):
		return false
	if not is_explored(c, fz):
		return false
	var t_map: Dictionary = floor_terrains.get(fz, terrain)
	var tk := str(t_map.get(c, "regolith"))
	if fz < 0:
		return tk == "excavated" or tk == "shaft"
	return tk != "magma_core" and tk != "meteor_rock"

## 지하층 암석 굴착 가능 판정 (탐색된 고체 암석 중 이미 굴착된 타일/갱도와 4방향 인접한 셀만 굴착 가능)
func can_excavate_cell(c: Vector2i, z: int = 999) -> bool:
	var fz := active_floor if z == 999 else z
	if fz >= 0 or not is_in_bounds(c):
		return false
	if not is_explored(c, fz):
		return false
	if _cell_to_bldg.has(Vector3i(c.x, c.y, fz)):
		return false
	var t_map: Dictionary = floor_terrains.get(fz, terrain)
	var tk := str(t_map.get(c, "regolith"))
	if tk == "excavated" or tk == "shaft":
		return false
	for ax in CARDINAL_AXES:
		var nb := c + ax
		if not is_in_bounds(nb):
			continue
		var ntk := str(t_map.get(nb, ""))
		if ntk == "excavated" or ntk == "shaft" or _cell_to_bldg.has(Vector3i(nb.x, nb.y, fz)):
			return true
	return false

## 지하 고체 암석 1셀 굴착 -> 설치 가능 타일(excavated)로 전환 + 자원 채굴 + 시야 안개 확장
func excavate_cell(c: Vector2i, z: int = 999) -> Dictionary:
	var fz := active_floor if z == 999 else z
	if not can_excavate_cell(c, fz):
		return {"ok": false}
	var t_map: Dictionary = floor_terrains.get(fz, terrain)
	var m_map: Dictionary = floor_minerals.get(fz, minerals)
	var tk := str(t_map.get(c, "regolith"))
	var gained_stone := 24.0 if tk == "meteor_rock" else 10.0
	var gained_ore := 0.0
	var gained_water := 0.0
	var mineral_kind := ""
	stone_stock = minf(storage_cap, stone_stock + gained_stone)
	if m_map.has(c):
		var m: Dictionary = m_map[c]
		mineral_kind = str(m.get("kind", ""))
		var bonus := 26.0 if tk == "meteor_rock" else 18.0
		if mineral_kind == "ice":
			gained_water = bonus
			water_stock = minf(storage_cap, water_stock + bonus)
		else:
			gained_ore = bonus
			ore_stock = minf(storage_cap, ore_stock + bonus)
		m_map.erase(c)
	t_map[c] = "excavated"
	terrain_revision += 1
	reveal_circle(c, 4, fz)
	_installable_slots_rev = -1
	return {
		"ok": true,
		"terrain": tk,
		"mineral": mineral_kind,
		"stone": gained_stone,
		"ore": gained_ore,
		"water": gained_water,
	}

func get_installable_slots(z: int = 999) -> Array[Vector2i]:
	var fz := active_floor if z == 999 else z
	if fz == active_floor and _installable_slots_rev == revision and _installable_slots_terrain_rev == terrain_revision and _installable_slots_fog_rev == fog_revision:
		return _installable_slots_cache
	var out: Array[Vector2i] = []
	var seen: Dictionary = {}
	if fz < 0:
		# 지하층(B1F/B2F): 탐색 완료 + 굴착된 설치 가능 타일(excavated/shaft) 중 미점유 셀만 하이라이트!
		var t_map: Dictionary = floor_terrains.get(fz, terrain)
		for c_v in t_map.keys():
			var c: Vector2i = c_v
			var tk := str(t_map[c])
			if (tk == "excavated" or tk == "shaft") and not _cell_to_bldg.has(Vector3i(c.x, c.y, fz)) and is_explored(c, fz):
				out.append(c)
	else:
		# 지표면(0F): 기존 요새 인접 설치 가능 타일 (빌드 모드 UX 동일)
		for b in buildings:
			if b.floor_z != fz:
				continue
			for c in b.cells():
				for ax in CARDINAL_AXES:
					var nb: Vector2i = c + ax
					if seen.has(nb) or _cell_to_bldg.has(Vector3i(nb.x, nb.y, fz)):
						continue
					if not is_cell_buildable(nb, fz):
						continue
					seen[nb] = true
					out.append(nb)
	if fz == active_floor:
		_installable_slots_cache = out
		_installable_slots_rev = revision
		_installable_slots_terrain_rev = terrain_revision
		_installable_slots_fog_rev = fog_revision
	return out

func is_in_bounds(c: Vector2i) -> bool:
	return c.x >= 0 and c.x < GRID_W and c.y >= 0 and c.y < GRID_H

func building_at(c: Vector2i, z: int = 999) -> Building:
	var fz := active_floor if z == 999 else z
	return _cell_to_bldg.get(Vector3i(c.x, c.y, fz), null)

func building_by_uid(uid: int) -> Building:
	return _uid_to_bldg.get(uid, null)

func hub_count() -> int:
	var n := 0
	for b in buildings:
		if bool(b.spec().get("is_core", false)):
			n += 1
	return n

func can_remove_building(b: Building) -> bool:
	if b == null:
		return false
	if bool(b.spec().get("is_core", false)) and hub_count() <= 1:
		return false
	return true

## SSOT 설치 불가 사유 반환 ("" = 설치 가능)
func get_placement_block_reason(kind: String, anchor: Vector2i, turn: int = 0, overwrite: bool = false, z: int = 999) -> String:
	var fz := active_floor if z == 999 else z
	if CombatRuntimeScript.is_engine_or_thruster_kind(kind):
		return "engine_forbidden"
	if not BUILDINGS.has(kind) and not BalanceData.MODULES.has(BalanceData.normalize_kind(kind)):
		return "unknown_kind"
	var sp := building_spec(kind)
	if bool(sp.get("surface_only", false)) and fz != 0:
		return "surface_only"
	if bool(sp.get("underground_only", false)) and fz >= 0:
		return "underground_only"
	var probe := Building.new(0, kind, anchor, turn, sp, fz)
	var pcells := probe.cells()
	for c in pcells:
		if not is_in_bounds(c):
			return "out_of_bounds"
		if not is_explored(c, fz):
			return "unexplored"
		if not is_cell_buildable(c, fz):
			return "not_buildable_tile"
		var ex := building_at(c, fz)
		if ex != null:
			if not overwrite:
				return "occupied"
			if not can_remove_building(ex) and not bool(sp.get("is_core", false)):
				return "protected_core"
	return ""

func can_place(kind: String, anchor: Vector2i, turn: int = 0, overwrite: bool = false, z: int = 999) -> bool:
	return get_placement_block_reason(kind, anchor, turn, overwrite, z).is_empty()

func place_building(kind: String, anchor: Vector2i, turn: int = 0, overwrite: bool = false, free_cost: bool = false, z: int = 999) -> Building:
	var fz := active_floor if z == 999 else z
	if not can_place(kind, anchor, turn, overwrite, fz):
		return null
	var sp := building_spec(kind)
	var c_cost := float(sp.get("cost", 20))
	if not free_cost and credits < c_cost:
		return null
	var probe := Building.new(_next_uid, kind, anchor, turn, sp, fz)
	var pcells := probe.cells()
	if overwrite:
		var to_rm: Dictionary = {}
		for c in pcells:
			var ex := building_at(c, fz)
			if ex != null:
				to_rm[ex.uid] = ex
		for uid_v in to_rm.keys():
			remove_building(int(uid_v), not free_cost)
	_next_uid += 1
	if not free_cost:
		credits = maxf(0.0, credits - c_cost)
	buildings.append(probe)
	_uid_to_bldg[probe.uid] = probe
	var t_map: Dictionary = floor_terrains.get(fz, terrain)
	var m_map: Dictionary = floor_minerals.get(fz, minerals)
	var terrain_dirty := false
	for c in pcells:
		_cell_to_bldg[Vector3i(c.x, c.y, fz)] = probe
		var t_kind := str(t_map.get(c, "regolith"))
		if fz < 0 and t_kind != "excavated" and t_kind != "shaft":
			if not free_cost:
				stone_stock = minf(storage_cap, stone_stock + (24.0 if t_kind == "meteor_rock" else 8.0))
			if m_map.has(c) and not free_cost:
				var m: Dictionary = m_map[c]
				var bonus := 28.0 if t_kind == "meteor_rock" else 15.0
				if str(m.kind) == "ice":
					water_stock = minf(storage_cap, water_stock + bonus)
				else:
					ore_stock = minf(storage_cap, ore_stock + bonus)
			t_map[c] = "excavated"
			m_map.erase(c)
			terrain_dirty = true
	if terrain_dirty:
		terrain_revision += 1
	var vis_r := 13 if (kind == "colony_scanner" or kind == "cosmo_sensor_array") else (8 if bool(sp.get("is_core", false)) else 5)
	reveal_circle(anchor, vis_r, fz)
	_on_topology_changed()
	return probe

func remove_building(uid: int, refund: bool = true) -> bool:
	var target := building_by_uid(uid)
	if target == null or not can_remove_building(target):
		return false
	if refund:
		credits += float(target.spec().get("cost", 0)) * 0.85
	for c in target.cells():
		var k3 := Vector3i(c.x, c.y, target.floor_z)
		if _cell_to_bldg.get(k3, null) == target:
			_cell_to_bldg.erase(k3)
	_uid_to_bldg.erase(target.uid)
	buildings.erase(target)
	terrain_revision += 1
	_on_topology_changed()
	return true

func _on_topology_changed() -> void:
	revision += 1
	_walkability_rev = -1
	_rebuild_bulkheads_and_doors()
	_recompute_economy_rates()

## 현재 active_floor 기준 콜로니 건물 간 격벽(도어 없음=차단) 및 도어 자동 동기화
func _rebuild_bulkheads_and_doors() -> void:
	bulkheads.clear()
	var fz := active_floor
	for b in buildings:
		if b.floor_z != fz:
			continue
		var sp := b.spec()
		var walk_a := bool(sp.get("walkable", false))
		var cor_a := bool(sp.get("is_corridor", false))
		for c in b.cells():
			for dir in CARDINAL_AXES:
				var nb: Vector2i = c + dir
				var nb_b := building_at(nb, fz)
				if nb_b == b:
					continue
				var ek := edge_key(c, nb)
				if bulkheads.has(ek):
					continue
				if nb_b == null:
					var kind_ext := "door" if b.kind == "colony_airlock" else "firewall"
					bulkheads[ek] = {"a": c, "b": nb, "kind": kind_ext, "hp": 140.0, "max_hp": 140.0, "level": 1, "open": false, "locked": false}
				else:
					var sp_b := nb_b.spec()
					var walk_b := bool(sp_b.get("walkable", false))
					var cor_b := bool(sp_b.get("is_corridor", false))
					if walk_a and walk_b:
						if cor_a and cor_b:
							continue
						if cor_a or cor_b:
							bulkheads[ek] = {"a": c, "b": nb, "kind": "door", "hp": 110.0, "max_hp": 110.0, "level": 1, "open": true, "locked": false}
						else:
							bulkheads[ek] = {"a": c, "b": nb, "kind": "firewall", "hp": 140.0, "max_hp": 140.0, "level": 1, "open": false, "locked": false}
					else:
						bulkheads[ek] = {"a": c, "b": nb, "kind": "firewall", "hp": 140.0, "max_hp": 140.0, "level": 1, "open": false, "locked": false}

## 현재 층(active_floor)의 사령부·수직 리프트 기점 BFS 통행 가능 영역 계산
func compute_walkability() -> Dictionary:
	if _walkability_rev == revision and not _walkability_cache.is_empty():
		return _walkability_cache
	var fz := active_floor
	var core_cells: Array[Vector2i] = []
	for b in buildings:
		if b.floor_z != fz:
			continue
		if bool(b.spec().get("is_core", false)) or b.kind == "colony_ladder":
			for c in b.cells():
				core_cells.append(c)
	if core_cells.is_empty():
		for b in buildings:
			if b.floor_z == fz and bool(b.spec().get("is_corridor", false)):
				core_cells.append(b.cell)
				break
	var reachable_cor: Dictionary = {}
	var queue: Array[Vector2i] = []
	for cc in core_cells:
		reachable_cor[cc] = true
		queue.append(cc)
	var head := 0
	while head < queue.size():
		var cur: Vector2i = queue[head]
		head += 1
		for d in CARDINAL_AXES:
			var nxt: Vector2i = cur + d
			if reachable_cor.has(nxt):
				continue
			var nb := building_at(nxt, fz)
			if nb == null or not bool(nb.spec().get("is_corridor", false)):
				continue
			var bh: Variant = bulkheads.get(edge_key(cur, nxt), null)
			if bh is Dictionary and str((bh as Dictionary).get("kind", "")) != "door":
				continue
			reachable_cor[nxt] = true
			queue.append(nxt)

	var reachable_rooms: Dictionary = {}
	for rc_v in reachable_cor.keys():
		var rc: Vector2i = rc_v
		for d in CARDINAL_AXES:
			var nxt: Vector2i = rc + d
			var nb := building_at(nxt, fz)
			if nb == null or bool(nb.spec().get("is_corridor", false)) or not bool(nb.spec().get("walkable", false)):
				continue
			var bh: Variant = bulkheads.get(edge_key(rc, nxt), null)
			if bh is Dictionary and str((bh as Dictionary).get("kind", "")) != "door":
				continue
			for nc in nb.cells():
				reachable_rooms[nc] = true

	var corridor_cells: Array[Vector2i] = []
	var reachable_room_cells: Array[Vector2i] = []
	var unreachable_cells: Array[Vector2i] = []
	var solid_cells: Array[Vector2i] = []
	for b in buildings:
		if b.floor_z != fz:
			continue
		var sp := b.spec()
		var walk := bool(sp.get("walkable", false))
		var is_cor := bool(sp.get("is_corridor", false))
		for c in b.cells():
			if not walk:
				solid_cells.append(c)
			elif is_cor:
				if reachable_cor.has(c):
					corridor_cells.append(c)
				else:
					unreachable_cells.append(c)
			else:
				if reachable_rooms.has(c):
					reachable_room_cells.append(c)
				else:
					unreachable_cells.append(c)

	_walkability_cache = {
		"corridor_cells": corridor_cells,
		"reachable_room_cells": reachable_room_cells,
		"unreachable_cells": unreachable_cells,
		"solid_cells": solid_cells,
		"reachable_set": reachable_cor,
		"reachable_room_set": reachable_rooms,
		"walkable_count": corridor_cells.size() + reachable_room_cells.size(),
		"unreachable_count": unreachable_cells.size(),
	}
	_walkability_rev = revision
	return _walkability_cache

func find_colonist_path(origin: Vector2i, goal: Vector2i) -> Array[Vector2i]:
	var fz := active_floor
	if origin == goal or building_at(origin, fz) == null or building_at(goal, fz) == null:
		return []
	var b_start := building_at(origin, fz)
	var b_goal := building_at(goal, fz)
	var queue: Array[Vector2i] = [origin]
	var prev: Dictionary = {origin: origin}
	var head := 0
	var max_steps := 480
	while head < queue.size() and head < max_steps:
		var cur: Vector2i = queue[head]
		head += 1
		var b_cur := building_at(cur, fz)
		for d in CARDINAL_AXES:
			var nxt: Vector2i = cur + d
			if prev.has(nxt):
				continue
			var b_nxt := building_at(nxt, fz)
			if b_nxt == null or not bool(b_nxt.spec().get("walkable", false)):
				continue
			if b_nxt != b_cur:
				var bh: Variant = bulkheads.get(edge_key(cur, nxt), null)
				if bh is Dictionary and str((bh as Dictionary).get("kind", "")) != "door":
					continue
				var nxt_cor := bool(b_nxt.spec().get("is_corridor", false))
				if b_nxt != b_start and b_nxt != b_goal and not nxt_cor:
					continue
			prev[nxt] = cur
			if nxt == goal:
				var route: Array[Vector2i] = []
				var sc := nxt
				while sc != origin:
					route.append(sc)
					sc = prev[sc]
				route.reverse()
				return route
			queue.append(nxt)
	return []

## 거주민 영입 (최대 50명 엄격 제한 · 0층/-1층/-2층 복층 자동 분산 배치!)
func recruit_colonist(count: int = 1, ignore_housing: bool = false) -> int:
	var added := 0
	var spawn_pool: Array[Dictionary] = []
	for b in buildings:
		if bool(b.spec().get("walkable", false)):
			spawn_pool.append({"cell": b.cell, "z": b.floor_z})
	if spawn_pool.is_empty():
		return 0
	var roles := ["miner", "engineer", "farmer", "hauler", "medic"]
	for _i in range(count):
		if colonists.size() >= MAX_POPULATION:
			break
		if not ignore_housing and colonists.size() >= housing_capacity:
			break
		var cid := _next_colonist_id
		_next_colonist_id += 1
		var pick: Dictionary = spawn_pool[(cid - 1) % spawn_pool.size()]
		var sp_cell: Vector2i = pick.cell
		var sp_z: int = int(pick.z)
		colonists.append({
			"id": cid,
			"name": COLONIST_NAMES[(cid - 1) % COLONIST_NAMES.size()],
			"species": COLONIST_SPECIES[(cid - 1) % COLONIST_SPECIES.size()],
			"role": roles[(cid - 1) % roles.size()],
			"floor_z": sp_z,
			"cell": sp_cell,
			"pos": Vector2(sp_cell) * CELL,
			"path": [] as Array[Vector2i],
			"state": "idle",
			"facing": Vector2.RIGHT,
			"anim_t": float(cid) * 0.37,
			"hp": 100.0,
			"max_hp": 100.0,
			"morale": 85.0,
			"work_timer": 0.0,
			"infected": false,
			"disease_name": "",
			"disease_progress": 0.0,
			"immune_timer": 0.0,
		})
		added += 1
	if added > 0:
		_recompute_economy_rates()
	return added

func _rebuild_static_economy_cache() -> void:
	_econ_cache_rev = revision
	_econ_cache_terrain_rev = terrain_revision
	var p_sup := 0.0
	var p_dem := 0.0
	var o2_prod := 0.0
	var food_prod := 0.0
	var water_prod := 0.0
	var ore_prod := 0.0
	var alloy_in_sum := 0.0
	var alloy_out_sum := 0.0
	var ore_in_sum := 0.0
	var cred_prod := 0.0
	var heat_sum := 0.0
	var house_sum := 0
	var stor_sum := 400.0
	var bat_sum := 60.0
	var def_sum := 0.0
	var morale_bonus := 0.0
	var mine_mult := 1.0
	var thermal_ctrl := 0.0

	_turrets_cache.clear()
	_shield_domes_cache.clear()
	_medbays_cache.clear()
	_launchpads_cache.clear()

	for b in buildings:
		var sp := b.spec()
		mine_mult += float(sp.get("mine_mult_bonus", 0.0))
		if not weapon_kind_for_building(b).is_empty():
			_turrets_cache.append(b)
		elif b.kind == "colony_shield_dome" or b.kind == "cosmo_shield_large" or b.kind == "cosmo_shield_small":
			_shield_domes_cache.append(b)
			_turrets_cache.append(b)
		elif b.kind == "colony_medbay":
			_medbays_cache.append(b)
		elif b.kind == "colony_launchpad":
			_launchpads_cache.append(b)

	for b in buildings:
		var sp := b.spec()
		var pw := float(sp.get("power", 0.0))
		if pw > 0.0:
			p_sup += pw
		elif pw < 0.0:
			p_dem += -pw
		var m_map: Dictionary = floor_minerals.get(b.floor_z, minerals)
		# -2층(심층 코어) 지열 보너스
		if float(sp.get("geo_bonus", 0.0)) > 0.0:
			var near_geo := (b.floor_z <= -2)
			if not near_geo:
				for bc in b.cells():
					if m_map.has(bc) and str(m_map[bc].kind) == "geothermal":
						near_geo = true
						break
			if near_geo:
				p_sup += float(sp.get("geo_bonus", 0.0))
		o2_prod += float(sp.get("o2", 0.0))
		food_prod += float(sp.get("food", 0.0))
		var w_val := float(sp.get("water", 0.0))
		if w_val > 0.0 and float(sp.get("ice_bonus", 0.0)) > 0.0:
			var near_ice := false
			for bc in b.cells():
				for dy in range(-2, 3):
					for dx in range(-2, 3):
						var chk := bc + Vector2i(dx, dy)
						if m_map.has(chk) and str(m_map[chk].kind) == "ice":
							near_ice = true
							break
					if near_ice:
						break
			if near_ice:
				w_val += float(sp.get("ice_bonus", 0.0))
		water_prod += w_val
		house_sum += int(sp.get("housing", 0))
		stor_sum += float(sp.get("storage", 0.0))
		bat_sum += float(sp.get("battery_cap", 0.0))
		def_sum += float(sp.get("defense_rating", 0.0))
		morale_bonus += float(sp.get("morale", 0.0))
		heat_sum += float(sp.get("heat", 0.0))
		thermal_ctrl += float(sp.get("thermal_ctrl", 0.0))
		ore_in_sum += float(sp.get("ore_in", 0.0))
		alloy_out_sum += float(sp.get("alloy_out", 0.0))
		alloy_in_sum += float(sp.get("alloy_in", 0.0))
		cred_prod += float(sp.get("credit_out", 0.0))

		var mrad := int(sp.get("mine_radius", 0))
		if mrad > 0:
			var veins_hit := 0
			var ice_hit := 0
			var seen_m: Dictionary = {}
			for bc in b.cells():
				for dy in range(-mrad, mrad + 1):
					for dx in range(-mrad, mrad + 1):
						var mc := bc + Vector2i(dx, dy)
						if seen_m.has(mc) or not m_map.has(mc):
							continue
						seen_m[mc] = true
						if str(m_map[mc].kind) == "ice":
							ice_hit += 1
						else:
							veins_hit += 1
			var base_r := float(sp.get("mine_rate", 4.0)) * mine_mult
			ore_prod += base_r * (0.45 + minf(2.2, float(veins_hit) * 0.22))
			if ice_hit > 0:
				water_prod += minf(12.0, float(ice_hit) * 1.4)

	_cached_p_sup = p_sup
	_cached_p_dem = p_dem
	_cached_o2_prod = o2_prod
	_cached_food_prod = food_prod
	_cached_water_prod = water_prod
	_cached_ore_prod = ore_prod
	_cached_ore_in = ore_in_sum
	_cached_alloy_out = alloy_out_sum
	_cached_alloy_in = alloy_in_sum
	_cached_cred_prod = cred_prod
	_cached_heat_sum = heat_sum
	_cached_house_sum = house_sum
	_cached_stor_sum = stor_sum
	_cached_bat_sum = bat_sum
	_cached_def_sum = def_sum
	_cached_morale_bonus = morale_bonus
	_cached_thermal_ctrl = thermal_ctrl

func _recompute_economy_rates() -> void:
	if _econ_cache_rev != revision or _econ_cache_terrain_rev != terrain_revision:
		_rebuild_static_economy_cache()
	var p_sup := _cached_p_sup
	var p_dem := _cached_p_dem
	var o2_prod := _cached_o2_prod
	var food_prod := _cached_food_prod
	var water_prod := _cached_water_prod
	var ore_prod := _cached_ore_prod
	var ore_in_sum := _cached_ore_in
	var alloy_out_sum := _cached_alloy_out
	var alloy_in_sum := _cached_alloy_in
	var cred_prod := _cached_cred_prod
	var heat_sum := _cached_heat_sum
	var house_sum := _cached_house_sum
	var stor_sum := _cached_stor_sum
	var bat_sum := _cached_bat_sum
	var def_sum := _cached_def_sum
	var morale_bonus := _cached_morale_bonus
	var thermal_ctrl := _cached_thermal_ctrl

	var pop_f := float(colonists.size())
	var sick_n := 0
	for c_dict in colonists:
		if bool(c_dict.get("infected", false)):
			sick_n += 1
	infected_count = sick_n
	var healthy_ratio := 1.0 if colonists.is_empty() else clampf(1.0 - (float(sick_n) / maxf(1.0, pop_f)) * 0.55, 0.45, 1.0)
	var crew_work_mult := clampf(0.45 + pop_f * 0.035, 0.45, 1.40) * healthy_ratio
	if starvation_active:
		crew_work_mult *= 0.60
	if thermal_state != "normal":
		crew_work_mult *= 0.75

	power_supply = p_sup
	power_demand = p_dem
	power_efficiency = 1.0 if (p_dem <= 0.01 or p_sup >= p_dem) else clampf(p_sup / maxf(0.1, p_dem), 0.20, 1.0)
	housing_capacity = mini(MAX_POPULATION, house_sum)
	storage_cap = stor_sum
	battery_cap = bat_sum
	defense_rating = def_sum
	thermal_ctrl_rating = thermal_ctrl

	var water_mult := 0.35 if water_stock <= 0.5 else 1.0
	var ore_mult := 0.15 if ore_stock <= 0.5 else 1.0
	var alloy_mult := 0.15 if alloy_stock <= 0.5 else 1.0

	o2_net_rate = o2_prod * power_efficiency * water_mult - pop_f * 0.48
	food_net_rate = food_prod * power_efficiency * water_mult * crew_work_mult - pop_f * 0.36
	water_net_rate = water_prod * power_efficiency - pop_f * 0.25
	ore_net_rate = ore_prod * power_efficiency * crew_work_mult - ore_in_sum * power_efficiency * ore_mult
	alloy_net_rate = alloy_out_sum * power_efficiency * crew_work_mult * ore_mult - alloy_in_sum * power_efficiency * alloy_mult
	credit_net_rate = cred_prod * power_efficiency * crew_work_mult * alloy_mult
	heat_net_rate = heat_sum

	# 7대 위험요소 상태 플래그 갱신 (자원 부족 · 식량 부족 · 온도 관리)
	starvation_active = (food_stock <= 0.8 and colonists.size() > 0)
	shortage_flags["power"] = (p_dem > 0.01 and power_efficiency < 0.85 and battery_stored <= 2.0)
	shortage_flags["ore"] = (ore_stock < 15.0) or (ore_stock < 25.0 and ore_net_rate <= 0.0)
	shortage_flags["alloy"] = (alloy_stock < 12.0) or (alloy_stock < 20.0 and alloy_net_rate <= 0.0)
	shortage_flags["water"] = (water_stock < 15.0) or (water_stock < 25.0 and water_net_rate <= 0.0)
	shortage_flags["oxygen"] = (oxygen_pct < 55.0 or (oxygen_pct < 75.0 and o2_net_rate < -0.5))
	shortage_flags["food"] = starvation_active or (food_stock < 25.0 and food_net_rate < 0.0)
	if avg_temp_c >= 38.0:
		thermal_state = "overheat"
	elif avg_temp_c <= 8.0:
		thermal_state = "freezing"
	else:
		thermal_state = "normal"

	var hazard_morale_pen := 0.0
	if starvation_active:
		hazard_morale_pen += 22.0
	if thermal_state != "normal":
		hazard_morale_pen += 12.0
	if sick_n > 0:
		hazard_morale_pen += minf(18.0, float(sick_n) * 3.5)
	if not wild_aliens.is_empty() or not alien_fleet.is_empty():
		hazard_morale_pen += 10.0
	var target_morale := clampf(62.0 + morale_bonus * 0.85 - (14.0 if o2_net_rate < -1.0 else 0.0) - (12.0 if food_net_rate < -1.0 else 0.0) - hazard_morale_pen, 12.0, 100.0)
	morale_pct = lerpf(morale_pct, target_morale, 0.25)

func _push_hazard_log(kind: String, text: String, col: Color) -> void:
	hazard_log.push_front({"kind": kind, "text": text, "color": col, "time": sim_time})
	if hazard_log.size() > 8:
		hazard_log.resize(8)

func clear_hazards() -> void:
	active_meteors.clear()
	wild_aliens.clear()
	alien_fleet.clear()
	pending_fleet_spawns = 0
	active_impacts.clear()
	active_beams.clear()
	thermal_event = "none"
	thermal_event_timer = 0.0
	avg_temp_c = 22.0
	thermal_state = "normal"
	for c_dict in colonists:
		c_dict.infected = false
		c_dict.disease_name = ""
		c_dict.disease_progress = 0.0
		c_dict.hp = float(c_dict.get("max_hp", 100.0))
	_recompute_economy_rates()

func _pick_surface_target_cell() -> Vector2i:
	var candidates: Array[Vector2i] = []
	for b in buildings:
		if b.floor_z == 0:
			candidates.append(b.cell)
	if not candidates.is_empty() and _hazard_rng.randf() < 0.72:
		var pick: Vector2i = candidates[_hazard_rng.randi_range(0, candidates.size() - 1)]
		return Vector2i(clampi(pick.x + _hazard_rng.randi_range(-3, 3), 3, GRID_W - 4), clampi(pick.y + _hazard_rng.randi_range(-3, 3), 3, GRID_H - 4))
	return Vector2i(_hazard_rng.randi_range(5, GRID_W - 6), _hazard_rng.randi_range(4, GRID_H - 5))

func _spawn_meteor(count: int = 1) -> String:
	var last_res := "iron"
	for _i in range(maxi(1, count)):
		var tgt := _pick_surface_target_cell()
		var res_kind: String = METEOR_RESOURCES[_hazard_rng.randi_range(0, METEOR_RESOURCES.size() - 1)]
		last_res = res_kind
		var target_px := Vector2(tgt) * CELL
		var start_x := target_px.x + _hazard_rng.randf_range(-320.0, 320.0)
		var start_y := -140.0 - _hazard_rng.randf_range(0.0, 120.0)
		var dir := (target_px - Vector2(start_x, start_y)).normalized()
		var spd := _hazard_rng.randf_range(165.0, 225.0)
		var mid := _next_hazard_id
		_next_hazard_id += 1
		active_meteors.append({
			"id": mid,
			"floor_z": 0,
			"pos": Vector2(start_x, start_y),
			"vel": dir * spd,
			"target_cell": tgt,
			"hp": 45.0,
			"max_hp": 45.0,
			"radius": _hazard_rng.randf_range(12.0, 17.0),
			"payload_kind": res_kind,
			"payload_amt": _hazard_rng.randf_range(120.0, 260.0),
			"stone_amt": _hazard_rng.randf_range(35.0, 75.0),
		})
	var res_label := _resource_kr(last_res)
	var msg := "운석 낙하 경보! (0F 지표 · %s + 돌 매장 예상)" % res_label
	_push_hazard_log("meteor", msg, Color("ff9e52"))
	return msg

func _spawn_wild_alien(count: int = 1) -> String:
	# 콜로니 전투는 오직 지표면(0F)에서만 발생한다! (지하층은 암석으로 가득차 전투 없음)
	var surf_pool := buildings_on_floor(0)
	if surf_pool.is_empty():
		return ""
	var last_sp := WILD_ALIEN_SPECIES[0]
	for _i in range(maxi(1, count)):
		var b_ref: Building = surf_pool[_hazard_rng.randi_range(0, surf_pool.size() - 1)]
		var side_x := -1 if _hazard_rng.randf() < 0.5 else 1
		var side_y := -1 if _hazard_rng.randf() < 0.5 else 1
		var spawn_c := Vector2i(
			clampi(b_ref.cell.x + side_x * _hazard_rng.randi_range(5, 8), 2, GRID_W - 3),
			clampi(b_ref.cell.y + side_y * _hazard_rng.randi_range(2, 5), 2, GRID_H - 3)
		)
		var sp_name: String = WILD_ALIEN_SPECIES[_hazard_rng.randi_range(0, WILD_ALIEN_SPECIES.size() - 1)]
		last_sp = sp_name
		var wid := _next_hazard_id
		_next_hazard_id += 1
		wild_aliens.append({
			"id": wid,
			"floor_z": 0,
			"species": sp_name,
			"cell": spawn_c,
			"pos": Vector2(spawn_c) * CELL,
			"hp": 65.0,
			"max_hp": 65.0,
			"dmg": 8.0,
			"speed": 46.0,
			"attack_cd": 0.0,
			"target_uid": b_ref.uid,
			"anim_t": float(wid) * 0.4,
		})
	var msg := "지표면(0F) 야생 외계 생명체 출현! (%s ×%d)" % [last_sp, maxi(1, count)]
	_push_hazard_log("wild_alien", msg, Color("a6ff5e"))
	return msg

func _spawn_alien_fleet(count: int = 1) -> String:
	var last_cls := ALIEN_SHIP_CLASSES[0]
	var n := maxi(1, count)
	if external_combat_managed:
		# ColonyMode가 BlueprintLibrary 프리셋 기반 실전 EnemyShip으로 스폰 및 전투 처리!
		pending_fleet_spawns += n
		var msg_ext := "지성 외계 프리셋 함대 0F 상공 침공! (×%d · 클릭해 타겟 지정)" % n
		_push_hazard_log("alien_fleet", msg_ext, Color("d878ff"))
		return msg_ext
	for i in range(n):
		var cls_name: String = ALIEN_SHIP_CLASSES[_hazard_rng.randi_range(0, ALIEN_SHIP_CLASSES.size() - 1)]
		last_cls = cls_name
		var aid := _next_hazard_id
		_next_hazard_id += 1
		var start_x := float(CENTER_X + (-10 if i % 2 == 0 else 10) + _hazard_rng.randi_range(-3, 3)) * CELL
		var orbit_y := float(4 + (i % 3) * 3) * CELL
		alien_fleet.append({
			"id": aid,
			"floor_z": 0,
			"name": cls_name,
			"pos": Vector2(start_x, orbit_y),
			"vx": 58.0 if (i % 2 == 0) else -58.0,
			"hp": 110.0,
			"max_hp": 110.0,
			"shield": 35.0,
			"fire_cd": 1.6 + float(i) * 0.7,
			"anim_t": float(aid) * 0.5,
		})
	var msg := "지성 외계 함대 상공 진입! (%s ×%d)" % [last_cls, n]
	_push_hazard_log("alien_fleet", msg, Color("d878ff"))
	return msg

func _trigger_disease_outbreak(count: int = 2) -> String:
	var candidates: Array[Dictionary] = []
	for c_dict in colonists:
		if not bool(c_dict.get("infected", false)) and float(c_dict.get("immune_timer", 0.0)) <= 0.0:
			candidates.append(c_dict)
	if candidates.is_empty():
		return "감염 가능 거주민 없음"
	var d_name: String = DISEASE_NAMES[_hazard_rng.randi_range(0, DISEASE_NAMES.size() - 1)]
	var infected_now := 0
	for i in range(mini(maxi(1, count), candidates.size())):
		var idx := _hazard_rng.randi_range(0, candidates.size() - 1)
		var target_c: Dictionary = candidates[idx]
		candidates.remove_at(idx)
		target_c.infected = true
		target_c.disease_name = d_name
		target_c.disease_progress = 15.0
		infected_now += 1
	_recompute_economy_rates()
	var msg := "질병 발발! %s (%d명 감염 · 의무동 필요)" % [d_name, infected_now]
	_push_hazard_log("disease", msg, Color("66ff9e"))
	return msg

func trigger_hazard(kind: String) -> String:
	match kind:
		"meteor":
			return _spawn_meteor(2)
		"wild_alien":
			return _spawn_wild_alien(2)
		"alien_fleet":
			return _spawn_alien_fleet(2)
		"disease":
			return _trigger_disease_outbreak(3)
		"heatwave":
			thermal_event = "heatwave"
			thermal_event_timer = 26.0
			avg_temp_c = maxf(avg_temp_c, 45.0)
			_recompute_economy_rates()
			var mh := "행성 지열 폭염 경보! (%.0f°C · 방열탑 가동 필요)" % avg_temp_c
			_push_hazard_log("thermal", mh, Color("ff6e42"))
			return mh
		"coldsnap":
			thermal_event = "coldsnap"
			thermal_event_timer = 26.0
			avg_temp_c = minf(avg_temp_c, 3.0)
			_recompute_economy_rates()
			var mc := "극저온 한파 경보! (%.0f°C · 보온/전력 확보 필요)" % avg_temp_c
			_push_hazard_log("thermal", mc, Color("6ce6ff"))
			return mc
		"food_shortage":
			food_stock = 0.0
			_recompute_economy_rates()
			var mf := "식량 창고 고갈! 수경 재배 농장 증설 시급"
			_push_hazard_log("food", mf, Color("ff5c6c"))
			return mf
		"resource_shortage":
			ore_stock = 4.0
			alloy_stock = 3.0
			water_stock = 5.0
			_recompute_economy_rates()
			var mr := "핵심 자원(광석·합금·물) 부족 경보!"
			_push_hazard_log("shortage", mr, Color("ffd24a"))
			return mr
		"all_demo":
			_spawn_meteor(2)
			_spawn_wild_alien(2)
			_spawn_alien_fleet(2)
			_trigger_disease_outbreak(3)
			return "복합 행성 위험 시나리오 가동!"
	return ""

static func _resource_kr(kind: String) -> String:
	match kind:
		"iron": return "철광석"
		"titanium": return "티타늄"
		"ice": return "얼음 광맥"
		"uranium": return "우라늄"
		"geothermal": return "지열"
	return "광물"

func get_active_hazard_alerts() -> Array[Dictionary]:
	var alerts: Array[Dictionary] = []
	if not active_meteors.is_empty():
		alerts.append({"kind": "meteor", "label": "운석 낙하 %d" % active_meteors.size(), "color": Color("ff9e52"), "severity": 2})
	if not wild_aliens.is_empty():
		alerts.append({"kind": "wild_alien", "label": "야생 외계생물 %d" % wild_aliens.size(), "color": Color("9dff5e"), "severity": 2})
	if not alien_fleet.is_empty():
		alerts.append({"kind": "alien_fleet", "label": "외계 함대 %d척" % alien_fleet.size(), "color": Color("dc78ff"), "severity": 3})
	if infected_count > 0:
		alerts.append({"kind": "disease", "label": "질병 감염 %d명" % infected_count, "color": Color("5effa2"), "severity": 2})
	if starvation_active or bool(shortage_flags.get("food", false)):
		alerts.append({"kind": "food", "label": "식량 부족(기아)" if starvation_active else "식량 주의", "color": Color("ff5768"), "severity": 3 if starvation_active else 1})
	if thermal_state == "overheat":
		alerts.append({"kind": "thermal", "label": "과열 %.0f°C" % avg_temp_c, "color": Color("ff6c42"), "severity": 2})
	elif thermal_state == "freezing":
		alerts.append({"kind": "thermal", "label": "혹한 %.0f°C" % avg_temp_c, "color": Color("6ce8ff"), "severity": 2})
	var low_res: PackedStringArray = []
	if bool(shortage_flags.get("power", false)):
		low_res.append("전력")
	if bool(shortage_flags.get("oxygen", false)):
		low_res.append("산소")
	if bool(shortage_flags.get("ore", false)):
		low_res.append("광석")
	if bool(shortage_flags.get("alloy", false)):
		low_res.append("합금")
	if bool(shortage_flags.get("water", false)):
		low_res.append("물")
	if not low_res.is_empty():
		alerts.append({"kind": "shortage", "label": "자원 부족: %s" % "/".join(low_res), "color": Color("ffd45a"), "severity": 2})
	return alerts

func _shield_damage_mult() -> float:
	if not _shield_domes_cache.is_empty() and power_efficiency >= 0.4:
		return 0.20
	return 1.0

func _damage_building(b: Building, raw_dmg: float) -> void:
	if b == null:
		return
	var dmg := raw_dmg * _shield_damage_mult()
	b.hp = maxf(10.0, b.hp - dmg) if bool(b.spec().get("is_core", false)) else maxf(0.0, b.hp - dmg)
	if b.hp <= 0.0 and can_remove_building(b):
		active_impacts.append({"pos": b.local_center_px(), "floor_z": b.floor_z, "radius": 34.0, "color": Color("ff6e42"), "ttl": 0.65, "max_ttl": 0.65})
		remove_building(b.uid, false)

func damage_building_public(b: Building, raw_dmg: float) -> bool:
	var shield_absorbed := (_shield_damage_mult() < 0.9)
	_damage_building(b, raw_dmg)
	return shield_absorbed

func record_enemy_ship_killed(pos: Vector2, ship_name: String) -> void:
	alien_ships_defeated += 1
	credits += 140.0
	alloy_stock = minf(storage_cap, alloy_stock + 24.0)
	active_impacts.append({"pos": pos, "floor_z": 0, "radius": 48.0, "color": Color("e078ff"), "ttl": 0.78, "max_ttl": 0.78})
	_push_hazard_log("alien_fleet", "%s 격추! +140 CR · 합금 +24" % ship_name, Color("80f5ff"))

func _resolve_meteor_impact(m: Dictionary) -> void:
	meteors_landed += 1
	var tgt: Vector2i = m.target_cell
	var pos: Vector2 = m.pos
	var res_kind: String = str(m.get("payload_kind", "iron"))
	var res_amt: float = float(m.get("payload_amt", 160.0))
	var st_amt: float = float(m.get("stone_amt", 45.0))
	active_impacts.append({"pos": pos, "floor_z": 0, "radius": 46.0, "color": Color("ff9a42"), "ttl": 0.85, "max_ttl": 0.85})
	# 충격 범위 내 지상층(0F) 구조물 손상 (방어막 돔 있으면 80% 흡수)
	var hit_b := building_at(tgt, 0)
	if hit_b != null:
		_damage_building(hit_b, 55.0)
	# 0층 지표 충돌 지점에 운석암(돌) + 랜덤 광물 자원 매장!
	var surf_t: Dictionary = floor_terrains.get(0, terrain)
	var surf_m: Dictionary = floor_minerals.get(0, minerals)
	for off in [Vector2i.ZERO, Vector2i.LEFT, Vector2i.RIGHT, Vector2i.DOWN]:
		var c: Vector2i = tgt + off
		if not is_in_bounds(c) or building_at(c, 0) != null:
			continue
		if str(surf_t.get(c, "")) != "shaft":
			surf_t[c] = "meteor_rock"
			surf_m[c] = {"kind": res_kind, "amount": res_amt}
	terrain_revision += 1
	reveal_circle(tgt, 4, 0)
	# 지표에 떨어진 파편 일부는 즉시 회수 가능한 돌 + 랜덤 자원 보너스!
	stone_stock = minf(storage_cap, stone_stock + st_amt * 0.5)
	if res_kind == "ice":
		water_stock = minf(storage_cap, water_stock + 24.0)
	else:
		ore_stock = minf(storage_cap, ore_stock + 28.0)
	_push_hazard_log("meteor", "운석 충돌! 돌 +%.0f · %s 광맥 생성" % [st_amt * 0.5, _resource_kr(res_kind)], Color("ffb25c"))

func _step_hazards(dt: float) -> void:
	# 0) 폭발 링 연출 갱신
	for ii in range(active_impacts.size() - 1, -1, -1):
		active_impacts[ii].ttl = float(active_impacts[ii].ttl) - dt
		if float(active_impacts[ii].ttl) <= 0.0:
			active_impacts.remove_at(ii)

	# 1) 자동 주기적 위험 발생 (과도한 동시 스폰 방지)
	if auto_hazards_enabled:
		_meteor_timer -= dt
		if _meteor_timer <= 0.0:
			_meteor_timer = _hazard_rng.randf_range(16.0, 26.0)
			if active_meteors.size() < 3:
				_spawn_meteor(1)
		_wild_alien_timer -= dt
		if _wild_alien_timer <= 0.0:
			_wild_alien_timer = _hazard_rng.randf_range(28.0, 44.0)
			if wild_aliens.size() < 3 and buildings.size() >= 6:
				_spawn_wild_alien(1)
		_alien_fleet_timer -= dt
		if _alien_fleet_timer <= 0.0:
			_alien_fleet_timer = _hazard_rng.randf_range(38.0, 56.0)
			if alien_fleet.size() < 2 and buildings.size() >= 10:
				_spawn_alien_fleet(1)
		_disease_timer -= dt
		if _disease_timer <= 0.0:
			_disease_timer = _hazard_rng.randf_range(34.0, 52.0)
			if infected_count == 0 and colonists.size() >= 6:
				_trigger_disease_outbreak(1)
		_weather_timer -= dt
		if _weather_timer <= 0.0:
			_weather_timer = _hazard_rng.randf_range(46.0, 68.0)
			if thermal_event == "none":
				trigger_hazard("heatwave" if _hazard_rng.randf() < 0.5 else "coldsnap")

	# 2) 방공 포탑 / 방어막 돔 자동 요격 (ColonyMode 실전 전투 위임 시에는 실전 Projectile이 직접 처리!)
	_turret_fire_cd = maxf(0.0, _turret_fire_cd - dt)
	if not external_combat_managed and _turret_fire_cd <= 0.0 and power_efficiency >= 0.35 and not _turrets_cache.is_empty():
		var fired := false
		for b in _turrets_cache:
			var is_flak := not weapon_kind_for_building(b).is_empty()
			var fp := b.local_center_px()
			var beam_col := Color("ffae52") if is_flak else Color("6cf2ff")
			var dmg := 34.0 if is_flak else 18.0
			# 우선순위 1: 낙하 운석 (0F)
			if b.floor_z == 0 and not active_meteors.is_empty():
				var m: Dictionary = active_meteors[0]
				m.hp = float(m.hp) - dmg
				active_beams.append({"from": fp, "to": m.pos as Vector2, "floor_z": 0, "color": beam_col, "ttl": 0.32})
				fired = true
				if float(m.hp) <= 0.0:
					meteors_intercepted += 1
					stone_stock = minf(storage_cap, stone_stock + float(m.get("stone_amt", 35.0)) * 0.6)
					if str(m.get("payload_kind", "iron")) == "ice":
						water_stock = minf(storage_cap, water_stock + 26.0)
					else:
						ore_stock = minf(storage_cap, ore_stock + 32.0)
					active_impacts.append({"pos": m.pos as Vector2, "floor_z": 0, "radius": 32.0, "color": Color("ffd264"), "ttl": 0.55, "max_ttl": 0.55})
					active_meteors.remove_at(0)
				continue
			# 우선순위 2: 지성 외계 함대 (0F)
			if b.floor_z == 0 and not alien_fleet.is_empty():
				var ship: Dictionary = alien_fleet[0]
				var rem_dmg := dmg
				var sh := float(ship.get("shield", 0.0))
				if sh > 0.0:
					var abs_d := minf(sh, rem_dmg)
					ship.shield = sh - abs_d
					rem_dmg -= abs_d
				ship.hp = float(ship.hp) - rem_dmg
				active_beams.append({"from": fp, "to": ship.pos as Vector2, "floor_z": 0, "color": beam_col, "ttl": 0.34})
				fired = true
				if float(ship.hp) <= 0.0:
					record_enemy_ship_killed(ship.pos as Vector2, str(ship.get("name", "외계 함선")))
					alien_fleet.remove_at(0)
				continue
			# 우선순위 3: 같은 층 야생 외계 생명체
			if not wild_aliens.is_empty() and is_flak:
				for wi_t in range(wild_aliens.size()):
					var wa: Dictionary = wild_aliens[wi_t]
					if int(wa.get("floor_z", 0)) != b.floor_z:
						continue
					wa.hp = float(wa.hp) - dmg * 0.85
					active_beams.append({"from": fp, "to": wa.pos as Vector2, "floor_z": b.floor_z, "color": Color("ff9e52"), "ttl": 0.28})
					fired = true
					if float(wa.hp) <= 0.0:
						wild_aliens_defeated += 1
						credits += 55.0
						ore_stock = minf(storage_cap, ore_stock + 14.0)
						active_impacts.append({"pos": wa.pos as Vector2, "floor_z": b.floor_z, "radius": 24.0, "color": Color("9dff5e"), "ttl": 0.5, "max_ttl": 0.5})
						wild_aliens.remove_at(wi_t)
					break
		if fired:
			_turret_fire_cd = 0.65

	# 3) 낙하 운석 이동 및 0F 지표 충돌 처리
	for mi in range(active_meteors.size() - 1, -1, -1):
		var m: Dictionary = active_meteors[mi]
		var prev_pos: Vector2 = m.pos
		var next_pos: Vector2 = prev_pos + (m.vel as Vector2) * dt
		m.pos = next_pos
		var tgt_px := Vector2(m.target_cell as Vector2i) * CELL
		if next_pos.distance_to(tgt_px) <= 18.0 or next_pos.y >= tgt_px.y + 8.0:
			_resolve_meteor_impact(m)
			active_meteors.remove_at(mi)

	# 4) 야생 외계 생명체 접근 및 지표면(0F) 구조물/거주민 습격 (전투는 지표면 전용!)
	for wi in range(wild_aliens.size() - 1, -1, -1):
		var wa: Dictionary = wild_aliens[wi]
		wa.floor_z = 0
		wa.anim_t = float(wa.anim_t) + dt
		wa.attack_cd = maxf(0.0, float(wa.attack_cd) - dt)
		var tgt_b := building_by_uid(int(wa.get("target_uid", -1)))
		if (tgt_b == null or tgt_b.floor_z != 0) and not buildings.is_empty():
			var best_b: Building = null
			var best_d := INF
			for b in buildings:
				if b.floor_z != 0:
					continue
				var d := (b.local_center_px() - (wa.pos as Vector2)).length()
				if d < best_d:
					best_d = d
					best_b = b
			tgt_b = best_b
			if best_b != null:
				wa.target_uid = best_b.uid
		if tgt_b != null:
			var tpos := tgt_b.local_center_px()
			var diff := tpos - (wa.pos as Vector2)
			var dist := diff.length()
			if dist > CELL * 1.1:
				wa.pos = (wa.pos as Vector2) + (diff / dist) * float(wa.speed) * dt
				wa.cell = Vector2i(int(round((wa.pos as Vector2).x / CELL)), int(round((wa.pos as Vector2).y / CELL)))
			elif float(wa.attack_cd) <= 0.0:
				wa.attack_cd = 1.4
				_damage_building(tgt_b, float(wa.dmg))
				active_beams.append({"from": wa.pos as Vector2, "to": tpos, "floor_z": 0, "color": Color("9dff5e"), "ttl": 0.22})
				for c_dict in colonists:
					if int(c_dict.get("floor_z", 0)) == 0 and ((c_dict.pos as Vector2) - (wa.pos as Vector2)).length() < CELL * 2.5:
						wa.hp = float(wa.hp) - 9.0
						c_dict.hp = maxf(15.0, float(c_dict.hp) - 4.0)
						break
		if float(wa.hp) <= 0.0:
			wild_aliens_defeated += 1
			credits += 55.0
			active_impacts.append({"pos": wa.pos as Vector2, "floor_z": 0, "radius": 24.0, "color": Color("9dff5e"), "ttl": 0.5, "max_ttl": 0.5})
			wild_aliens.remove_at(wi)

	# 5) 지성 외계 함대 (standalone 테스트용 폴백 — ColonyMode 실행 중에는 실전 EnemyShip이 직접 전투)
	if not external_combat_managed:
		for si in range(alien_fleet.size() - 1, -1, -1):
			var ship: Dictionary = alien_fleet[si]
			ship.anim_t = float(ship.anim_t) + dt
			var sp_pos: Vector2 = ship.pos
			sp_pos.x += float(ship.vx) * dt
			if sp_pos.x < 6.0 * CELL:
				ship.vx = absf(float(ship.vx))
			elif sp_pos.x > float(GRID_W - 6) * CELL:
				ship.vx = -absf(float(ship.vx))
			ship.pos = sp_pos
			ship.fire_cd = maxf(0.0, float(ship.fire_cd) - dt)
			if float(ship.fire_cd) <= 0.0:
				var surf_bldgs := buildings_on_floor(0)
				if not surf_bldgs.is_empty():
					ship.fire_cd = 2.4
					var target_b: Building = surf_bldgs[si % surf_bldgs.size()]
					_damage_building(target_b, 20.0)
					active_beams.append({"from": sp_pos + Vector2(0.0, 12.0), "to": target_b.local_center_px(), "floor_z": 0, "color": Color("e066ff"), "ttl": 0.42})
					active_impacts.append({"pos": target_b.local_center_px(), "floor_z": 0, "radius": 20.0, "color": Color("e066ff"), "ttl": 0.4, "max_ttl": 0.4})

	# 6) 질병 진행·전파 및 의무동 자동 치료 (캐시된 의무동 목록 사용)
	var has_medbay := not _medbays_cache.is_empty() and power_efficiency >= 0.35
	_medbay_cure_cd = maxf(0.0, _medbay_cure_cd - dt)
	var can_cure := has_medbay and _medbay_cure_cd <= 0.0
	var cured_this_tick := false

	for c_dict in colonists:
		c_dict.immune_timer = maxf(0.0, float(c_dict.get("immune_timer", 0.0)) - dt)
		var is_sick := bool(c_dict.get("infected", false))
		if is_sick:
			c_dict.hp = maxf(18.0, float(c_dict.hp) - 1.8 * dt)
			c_dict.disease_progress = clampf(float(c_dict.get("disease_progress", 0.0)) + 4.5 * dt, 0.0, 100.0)
			if can_cure and not cured_this_tick:
				c_dict.disease_progress = float(c_dict.disease_progress) - 28.0
				c_dict.hp = minf(float(c_dict.max_hp), float(c_dict.hp) + 18.0)
				active_beams.append({"from": _medbays_cache[0].local_center_px(), "to": c_dict.pos as Vector2, "floor_z": int(c_dict.get("floor_z", 0)), "color": Color("5effb8"), "ttl": 0.35})
				cured_this_tick = true
				if float(c_dict.disease_progress) <= 0.0:
					c_dict.infected = false
					c_dict.disease_name = ""
					c_dict.disease_progress = 0.0
					c_dict.immune_timer = 45.0
					diseases_cured += 1
					_push_hazard_log("disease", "%s 질병 완치! (의무동 치료)" % str(c_dict.name), Color("66ffbc"))
		else:
			var heal_rate := 2.5 if has_medbay else 0.8
			if starvation_active:
				c_dict.hp = maxf(15.0, float(c_dict.hp) - 2.6 * dt)
			elif thermal_state != "normal":
				c_dict.hp = maxf(20.0, float(c_dict.hp) - 1.4 * dt)
			else:
				c_dict.hp = minf(float(c_dict.max_hp), float(c_dict.hp) + heal_rate * dt)
	if cured_this_tick:
		_medbay_cure_cd = 1.25

	# 7) 건물 자가 수리 (인구 & 합금 있을 때 서서히 복구)
	if not colonists.is_empty() and alloy_stock > 2.0:
		for b in buildings:
			if b.hp < b.max_hp:
				b.hp = minf(b.max_hp, b.hp + 2.5 * dt)

func step(delta: float) -> void:
	if delta <= 0.0 or sim_speed <= 0.0:
		return
	var dt := minf(delta, 0.08) * sim_speed
	sim_time += dt
	_recompute_economy_rates()

	# 1) 자원·생존·전력·온도 갱신
	var p_delta := (power_supply - power_demand) * dt * 0.6
	battery_stored = clampf(battery_stored + p_delta, 0.0, battery_cap)
	ore_stock = clampf(ore_stock + ore_net_rate * dt, 0.0, storage_cap)
	if ore_stock > 0.5 or alloy_net_rate >= 0.0:
		alloy_stock = clampf(alloy_stock + alloy_net_rate * dt, 0.0, storage_cap)
	if alloy_stock > 0.5:
		credits = maxf(0.0, credits + credit_net_rate * dt)
	food_stock = clampf(food_stock + food_net_rate * dt, 0.0, storage_cap)
	water_stock = clampf(water_stock + water_net_rate * dt, 0.0, storage_cap)
	oxygen_pct = clampf(oxygen_pct + o2_net_rate * dt * 0.35, 10.0, 100.0)
	if thermal_event_timer > 0.0:
		thermal_event_timer = maxf(0.0, thermal_event_timer - dt)
		if thermal_event_timer <= 0.0:
			thermal_event = "none"
	var ambient_bias := 0.0
	if thermal_event == "heatwave":
		ambient_bias = 24.0
	elif thermal_event == "coldsnap":
		ambient_bias = -24.0
	var raw_target_temp := 21.0 + heat_net_rate * 0.32 + ambient_bias
	# 열교환 온도 제어탑(thermal_ctrl_rating)은 과열 시 냉각, 한파 시 보온으로 21°C로 복원!
	if thermal_ctrl_rating > 0.0 and power_efficiency >= 0.35:
		var ctrl_pull := thermal_ctrl_rating * 0.42 * power_efficiency
		if raw_target_temp > 21.0:
			raw_target_temp = maxf(21.0, raw_target_temp - ctrl_pull)
		elif raw_target_temp < 21.0:
			raw_target_temp = minf(21.0, raw_target_temp + ctrl_pull)
	var target_temp := clampf(raw_target_temp, -12.0, 68.0)
	avg_temp_c = lerpf(avg_temp_c, target_temp, clampf(dt * 0.35, 0.0, 1.0))

	# 2) 거주민(최대 50명) 자율 이동 및 작업 시뮬레이션 (캐시된 work_targets 사용)
	if _work_targets_rev != revision:
		_work_targets_cache.clear()
		var walk := compute_walkability()
		for rc in (walk.reachable_room_cells as Array):
			_work_targets_cache.append(rc as Vector2i)
		for cc in (walk.corridor_cells as Array):
			_work_targets_cache.append(cc as Vector2i)
		_work_targets_rev = revision
	var work_targets := _work_targets_cache

	_repath_accum += dt
	var allow_repath := _repath_accum >= 0.35
	if allow_repath:
		_repath_accum = 0.0
	var repaths_this_tick := 0

	for c_dict in colonists:
		c_dict.anim_t = float(c_dict.anim_t) + dt
		var cz: int = int(c_dict.get("floor_z", 0))
		var cur_b := building_at(c_dict.cell as Vector2i, cz)
		if cur_b == null:
			var fb := buildings_on_floor(cz)
			if not fb.is_empty():
				var snap_b: Building = fb[int(c_dict.id) % fb.size()]
				c_dict.cell = snap_b.cell
				c_dict.pos = Vector2(snap_b.cell) * CELL
			(c_dict.path as Array).clear()
			continue
		if cz != active_floor:
			# 비활성 층 거주민은 초경량 심박 업데이트만 수행 (성능 최적화)
			continue
		var path_arr: Array = c_dict.path
		if not path_arr.is_empty():
			var nxt_c: Vector2i = path_arr[0]
			var target_px := Vector2(nxt_c) * CELL
			var cur_px: Vector2 = c_dict.pos
			var spd_m := float(cur_b.spec().get("speed_mult", 1.0)) if cur_b != null else 1.0
			if bool(c_dict.get("infected", false)):
				spd_m *= 0.45
			if thermal_state == "freezing":
				spd_m *= 0.65
			if starvation_active:
				spd_m *= 0.65
			var step_px := 54.0 * spd_m * dt
			var diff := target_px - cur_px
			var dist := diff.length()
			if dist <= step_px + 0.5:
				c_dict.pos = target_px
				c_dict.cell = nxt_c
				path_arr.pop_front()
				c_dict.state = "walk" if not path_arr.is_empty() else "man"
				if path_arr.is_empty():
					c_dict.work_timer = 2.0 + fmod(float(c_dict.id) * 0.73, 3.5)
			else:
				var dir_n := diff / dist
				c_dict.pos = cur_px + dir_n * step_px
				c_dict.facing = dir_n
				c_dict.state = "walk"
		else:
			c_dict.work_timer = maxf(0.0, float(c_dict.work_timer) - dt)
			c_dict.state = "man"
			if float(c_dict.work_timer) <= 0.0 and allow_repath and repaths_this_tick < 4 and work_targets.size() >= 2:
				var pick_idx := posmod(int(c_dict.id) * 17 + int(sim_time * 3.0), work_targets.size())
				var dest: Vector2i = work_targets[pick_idx]
				if dest != (c_dict.cell as Vector2i):
					var rt := find_colonist_path(c_dict.cell as Vector2i, dest)
					if not rt.is_empty():
						c_dict.path = rt
						c_dict.state = "walk"
						repaths_this_tick += 1
					else:
						c_dict.work_timer = 2.0

	# 3) 빔 · 로켓 · 7대 행성 위험요소 시뮬레이션 갱신
	for bi in range(active_beams.size() - 1, -1, -1):
		active_beams[bi].ttl = float(active_beams[bi].ttl) - dt
		if float(active_beams[bi].ttl) <= 0.0:
			active_beams.remove_at(bi)
	for ri in range(active_rockets.size() - 1, -1, -1):
		var rk: Dictionary = active_rockets[ri]
		rk.pos = (rk.pos as Vector2) + (rk.vel as Vector2) * dt
		rk.vel = (rk.vel as Vector2) + Vector2(0.0, -240.0) * dt
		rk.ttl = float(rk.ttl) - dt
		if float(rk.ttl) <= 0.0:
			active_rockets.remove_at(ri)

	_step_hazards(dt)
	_step_catapult_launches(dt)

	_rocket_timer -= dt
	if _rocket_timer <= 0.0:
		_rocket_timer = 6.5
		if not _launchpads_cache.is_empty() and power_efficiency > 0.4:
			active_rockets.append({"pos": _launchpads_cache[0].local_center_px() + Vector2(0.0, -24.0), "vel": Vector2(0.0, -90.0), "ttl": 2.4})

func export_snapshot() -> Dictionary:
	var b_list: Array[Dictionary] = []
	for b in buildings:
		b_list.append({"kind": b.kind, "x": b.cell.x, "y": b.cell.y, "z": b.floor_z, "turn": b.quarter_turn})
	return {
		"planet_seed": planet_seed,
		"active_floor": active_floor,
		"credits": credits,
		"ore_stock": ore_stock,
		"stone_stock": stone_stock,
		"alloy_stock": alloy_stock,
		"food_stock": food_stock,
		"water_stock": water_stock,
		"population": colonists.size(),
		"buildings": b_list,
	}

func restore_snapshot(snap: Dictionary, keep_planet: bool = true) -> void:
	if not keep_planet and snap.has("planet_seed"):
		generate_planet(int(snap.planet_seed))
	buildings.clear()
	_cell_to_bldg.clear()
	_uid_to_bldg.clear()
	colonists.clear()
	clear_hazards()
	_next_uid = 1
	_next_colonist_id = 1
	for row_v in (snap.get("buildings", []) as Array):
		var row: Dictionary = row_v
		var k := str(row.kind)
		var fz := int(row.get("z", 0))
		var b := Building.new(_next_uid, k, Vector2i(int(row.x), int(row.y)), int(row.get("turn", 0)), building_spec(k), fz)
		_next_uid += 1
		buildings.append(b)
		_uid_to_bldg[b.uid] = b
		var t_map: Dictionary = floor_terrains.get(fz, terrain)
		for c in b.cells():
			_cell_to_bldg[Vector3i(c.x, c.y, fz)] = b
			if fz < 0 and str(t_map.get(c, "")) != "shaft":
				t_map[c] = "excavated"
	credits = float(snap.get("credits", 2400.0))
	ore_stock = float(snap.get("ore_stock", 280.0))
	stone_stock = float(snap.get("stone_stock", 160.0))
	alloy_stock = float(snap.get("alloy_stock", 220.0))
	food_stock = float(snap.get("food_stock", 180.0))
	water_stock = float(snap.get("water_stock", 180.0))
	set_active_floor(int(snap.get("active_floor", active_floor)))
	terrain_revision += 1
	_on_topology_changed()
	var want_pop := mini(MAX_POPULATION, int(snap.get("population", 8)))
	recruit_colonist(want_pop, true)
	rebuild_fog_visibility(true)

## 3x4 타일 모빌 슈트 / 소형 전투기 전용 빌더 및 -100m → 0m 수직 카타펄트 사출 시스템
func load_ms_preset(preset_id: String) -> bool:
	for p in MS_PRESETS:
		if str(p.id) == preset_id:
			ms_blueprint_id = preset_id
			ms_blueprint_name = str(p.name)
			ms_craft_type = str(p.craft_type)
			ms_blueprint_grid.clear()
			var cells_d: Dictionary = p.cells
			for c_v in cells_d.keys():
				var c: Vector2i = c_v
				if c.x >= 0 and c.x < MS_GRID_W and c.y >= 0 and c.y < MS_GRID_H:
					ms_blueprint_grid[c] = str(cells_d[c])
			return true
	return false

func set_ms_part(cell: Vector2i, part_kind: String) -> bool:
	if cell.x < 0 or cell.x >= MS_GRID_W or cell.y < 0 or cell.y >= MS_GRID_H:
		return false
	if part_kind.is_empty():
		ms_blueprint_grid.erase(cell)
		return true
	if not MS_PARTS.has(part_kind):
		return false
	ms_blueprint_grid[cell] = part_kind
	ms_blueprint_id = "custom"
	if part_kind == "ms_fighter_nose" or part_kind == "ms_wing_binder":
		ms_craft_type = "fighter"
	elif part_kind == "ms_head" or part_kind == "ms_leg_thruster":
		ms_craft_type = "mobile_suit"
	return true

func clear_ms_part(cell: Vector2i) -> bool:
	if not ms_blueprint_grid.has(cell):
		return false
	ms_blueprint_grid.erase(cell)
	return true

func get_ms_blueprint_stats(grid_override: Dictionary = {}) -> Dictionary:
	var g: Dictionary = ms_blueprint_grid if grid_override.is_empty() else grid_override
	var hp := 80.0
	var shield := 0.0
	var damage := 0.0
	var speed := 140.0
	var has_core := false
	var has_missile := false
	var weapon_cnt := 0
	for c_v in g.keys():
		var pk := str(g[c_v])
		if not MS_PARTS.has(pk):
			continue
		var sp: Dictionary = MS_PARTS[pk]
		hp += float(sp.get("hp", 0.0))
		shield += float(sp.get("shield", 0.0))
		damage += float(sp.get("damage", 0.0))
		speed += float(sp.get("speed", 0.0))
		if bool(sp.get("is_core", false)):
			has_core = true
		var w := str(sp.get("weapon", ""))
		if not w.is_empty():
			weapon_cnt += 1
			if w == "missile":
				has_missile = true
	return {
		"part_count": g.size(),
		"has_core": has_core,
		"valid": has_core and g.size() >= 2 and g.size() <= MS_GRID_W * MS_GRID_H,
		"hp": hp,
		"shield": shield,
		"damage": maxf(14.0, damage),
		"speed": clampf(speed, 160.0, 520.0),
		"has_missile": has_missile,
		"weapon_count": weapon_cnt,
	}

func has_catapult_infrastructure() -> Dictionary:
	var bay_b: Building = null
	var door_b: Building = null
	var rail_floors: Dictionary = {}
	var passage_cnt := 0
	for b in buildings:
		if b.kind == "colony_ms_bay":
			if bay_b == null or b.floor_z < bay_b.floor_z:
				bay_b = b
		elif b.kind == "colony_launch_door" and b.floor_z == 0:
			door_b = b
		elif b.kind == "colony_catapult_rail" and b.floor_z < 0:
			rail_floors[b.floor_z] = b
		elif b.kind == "colony_catapult_passage" and b.floor_z < 0:
			passage_cnt += 1
	var bay_z := bay_b.floor_z if bay_b != null else -10
	var shaft_c := door_b.cell if door_b != null else (bay_b.cell if bay_b != null else CATAPULT_SHAFT)
	return {
		"ready": bay_b != null and door_b != null and not rail_floors.is_empty(),
		"has_bay": bay_b != null,
		"has_door": door_b != null,
		"rail_count": rail_floors.size(),
		"passage_count": passage_cnt,
		"bay_floor_z": bay_z,
		"bay_depth_m": floor_depth_meters(bay_z),
		"shaft_cell": shaft_c,
		"door_pos": door_b.local_center_px() if door_b != null else (Vector2(CATAPULT_SHAFT) * CELL),
		"bay_pos": bay_b.local_center_px() if bay_b != null else (Vector2(CATAPULT_SHAFT) * CELL),
	}

func launch_mobile_suit(preset_override: String = "") -> Dictionary:
	if not preset_override.is_empty():
		load_ms_preset(preset_override)
	var infra := has_catapult_infrastructure()
	if not bool(infra.get("ready", false)):
		return {"ok": false, "reason": "missing_catapult", "infra": infra}
	var stats := get_ms_blueprint_stats()
	if not bool(stats.get("valid", false)):
		return {"ok": false, "reason": "invalid_blueprint", "stats": stats}
	var start_depth := float(infra.get("bay_depth_m", -100))
	var launch_rec := {
		"id": _next_launch_id,
		"name": ms_blueprint_name,
		"craft_type": ms_craft_type,
		"grid": ms_blueprint_grid.duplicate(true),
		"stats": stats,
		"phase": "clamp_release",
		"elapsed": 0.0,
		"start_depth_m": start_depth,
		"current_depth_m": start_depth,
		"shaft_cell": infra.shaft_cell,
		"door_pos": infra.door_pos,
		"bay_pos": infra.bay_pos,
		"eject_offset_y": 0.0,
		"launch_speed_mps": 62.0,
	}
	_next_launch_id += 1
	active_launches.append(launch_rec)
	total_ms_launches += 1
	_push_hazard_log("launch", "%s · %dm 수직 카타펄트 발사 시퀀스 가동!" % [ms_blueprint_name, int(start_depth)], Color("6ef2ff"))
	return {"ok": true, "launch": launch_rec}

func _step_catapult_launches(dt: float) -> void:
	if dt <= 0.0:
		return
	var want_door_open := false
	for li in range(active_launches.size() - 1, -1, -1):
		var L: Dictionary = active_launches[li]
		L.elapsed = float(L.elapsed) + dt
		var ph := str(L.phase)
		if ph == "clamp_release":
			if float(L.elapsed) >= 0.45:
				L.phase = "ascending"
				active_impacts.append({"pos": L.bay_pos, "floor_z": int(round(float(L.start_depth_m) / float(DEPTH_METERS_PER_FLOOR))), "radius": 44.0, "color": Color("6ef2ff"), "ttl": 0.55, "max_ttl": 0.55})
		elif ph == "ascending":
			var spd := float(L.get("launch_speed_mps", 62.0))
			var cur_d := minf(0.0, float(L.current_depth_m) + spd * dt)
			L.current_depth_m = cur_d
			if cur_d >= -45.0:
				want_door_open = true
			if cur_d >= 0.0:
				L.phase = "ejecting"
				L.eject_offset_y = 0.0
				want_door_open = true
				active_impacts.append({"pos": L.door_pos, "floor_z": 0, "radius": 58.0, "color": Color("8cf8ff"), "ttl": 0.65, "max_ttl": 0.65})
		elif ph == "ejecting":
			want_door_open = true
			L.eject_offset_y = float(L.eject_offset_y) - 340.0 * dt
			if float(L.eject_offset_y) <= -165.0:
				# 0m 지상 출격 완료 -> 자율 전투/초계 유닛으로 편입!
				var st: Dictionary = L.stats
				var spawn_pos: Vector2 = (L.door_pos as Vector2) + Vector2(0.0, float(L.eject_offset_y))
				var sortie := {
					"id": int(L.id),
					"name": str(L.name),
					"craft_type": str(L.craft_type),
					"grid": (L.grid as Dictionary).duplicate(true),
					"stats": st,
					"pos": spawn_pos,
					"vel": Vector2(0.0, -240.0),
					"rot": -PI * 0.5,
					"hp": float(st.get("hp", 350.0)) + float(st.get("shield", 0.0)),
					"max_hp": float(st.get("hp", 350.0)) + float(st.get("shield", 0.0)),
					"fire_cd": 0.2,
					"missile_cd": 1.2,
					"orbit_angle": float(int(L.id) % 6) * (TAU / 6.0),
					"ttl": 90.0,
				}
				active_sorties.append(sortie)
				if active_sorties.size() > 6:
					active_sorties.remove_at(0)
				active_launches.remove_at(li)

	if want_door_open:
		launch_door_open = minf(1.0, launch_door_open + dt * 2.8)
	else:
		launch_door_open = maxf(0.0, launch_door_open - dt * 1.4)

	# 0m 출격 완료된 모빌 슈트 / 소형 전투기 기본 비행(외부 전투 미관리 시 자체 초계)
	for si in range(active_sorties.size() - 1, -1, -1):
		var u: Dictionary = active_sorties[si]
		u.ttl = float(u.ttl) - dt
		u.fire_cd = maxf(0.0, float(u.fire_cd) - dt)
		u.missile_cd = maxf(0.0, float(u.missile_cd) - dt)
		if float(u.ttl) <= 0.0 or float(u.hp) <= 0.0:
			active_sorties.remove_at(si)

## 4종 3차원 11단계 깊이(0m 지표면 ~ -100m 마그마 코어) 콜로니 프리셋 (64×40)
static func get_presets() -> Array[Dictionary]:
	return [
		{
			"id": "outpost_alpha",
			"name": "지상·지하 전초기지 (10명 · 0m~-100m)",
			"desc": "0m 초거대 요새·출격 도어 + -10m 기지 + -100m 3×4 MS 격납 도크 & 수직 카타펄트",
			"population": 10,
		},
		{
			"id": "subterranean_megacity",
			"name": "3D 심층 메가시티 (32명 · 0m~-100m 완비)",
			"desc": "0m 드레드노트·출격 도어 · -10m~-100m 지층별 특화 기지 · -100m MS 카타펄트",
			"population": 32,
		},
		{
			"id": "biosphere_50",
			"name": "완전 자급 3D 바이오돔 (50명 MAX · -100m)",
			"desc": "최대 인구 50명 · 0m~-100m 전 지층 완전 자급 생태계 · ONI 자원 타일 & MS 출격",
			"population": 50,
		},
		{
			"id": "deep_citadel_b10f",
			"name": "-100m 초심층 마그마 시타델 (50명 · 전층 풀)",
			"desc": "0m 슈퍼 베히모스·출격 해치 + -10m~-100m 3갱도 풀 시타델 & -100m MS 격납·사출 기지",
			"population": 50,
		},
	]

## 0m 출격 도어 + -10m~-90m 수직 카타펄트 선로/정비 통로 + -100m 3x4 MS 격납 도크 일괄 설치
func _install_vertical_catapult_complex() -> void:
	var sx := CATAPULT_SHAFT.x
	var sy := CATAPULT_SHAFT.y
	# 0m 지표 출격 해치 도어 (2x2)
	_force_add("colony_launch_door", Vector2i(sx - 1, sy - 1), 0, 0)
	# -10m ~ -90m: 수직 카타펄트 선로 (2x2) + 좌우 출격 정비 통로 (1x1)
	for fz in range(-1, MIN_FLOOR, -1):
		_force_add("colony_catapult_rail", Vector2i(sx - 1, sy - 1), 0, fz)
		_force_add("colony_catapult_passage", Vector2i(sx - 2, sy - 1), 0, fz)
		_force_add("colony_catapult_passage", Vector2i(sx - 2, sy), 0, fz)
		_force_add("colony_catapult_passage", Vector2i(sx + 1, sy - 1), 0, fz)
		_force_add("colony_catapult_passage", Vector2i(sx + 1, sy), 0, fz)
	# -100m 최심층: 3x4 모빌 슈트 격납 도크 + 좌우 정비 통로 & 연결 컨베이어
	_force_add("colony_ms_bay", Vector2i(sx - 1, sy - 1), 0, MIN_FLOOR)
	for dy in range(-1, 3):
		_force_add("colony_catapult_passage", Vector2i(sx - 2, sy + dy), 0, MIN_FLOOR)
		_force_add("colony_catapult_passage", Vector2i(sx + 2, sy + dy), 0, MIN_FLOOR)
	for mx in range(CENTER_X + 9, sx - 2):
		_force_add("colony_conveyor", Vector2i(mx, sy), 0, MIN_FLOOR)

## 각 지하층(B3F ~ B10F) 지질 테마별 표준 기지 모듈 배치 헬퍼 (SSOT)
func _build_themed_underground_floor(fz: int, cx: int, cy: int, full_scale: bool) -> void:
	_force_add("colony_ladder", Vector2i(cx, cy), 0, fz)
	var span := 10 if full_scale else 8
	for dx in range(-span, span + 1):
		if dx != 0:
			var ck := "colony_conveyor" if (absi(dx) >= 4) else "colony_corridor"
			_force_add(ck, Vector2i(cx + dx, cy), 0, fz)

	match fz:
		-3:
			# B3F 빙하 대수층: 대형 정수·산소·축전지 단지
			_force_add("colony_water_pump", Vector2i(cx - 6, cy - 2), 0, fz)
			_force_add("colony_o2_gen", Vector2i(cx - 3, cy - 2), 0, fz)
			_force_add("colony_water_pump", Vector2i(cx + 2, cy - 2), 0, fz)
			_force_add("colony_hydroponics", Vector2i(cx + 5, cy - 2), 0, fz)
			_force_add("colony_battery", Vector2i(cx - 6, cy + 1), 0, fz)
			_force_add("colony_drill", Vector2i(cx - 3, cy + 1), 0, fz)
			_force_add("colony_warehouse", Vector2i(cx + 2, cy + 1), 0, fz)
			_force_add("colony_drill", Vector2i(cx + 5, cy + 1), 0, fz)
		-4:
			# B4F 생체 동굴층: 대형 수경 재배 농장·의무동·거주동
			_force_add("colony_hydroponics", Vector2i(cx - 7, cy - 2), 0, fz)
			_force_add("colony_o2_gen", Vector2i(cx - 3, cy - 2), 0, fz)
			_force_add("colony_hydroponics", Vector2i(cx + 2, cy - 2), 0, fz)
			_force_add("colony_medbay", Vector2i(cx + 6, cy - 2), 0, fz)
			_force_add("colony_arcology", Vector2i(cx - 7, cy + 1), 0, fz)
			_force_add("colony_medbay", Vector2i(cx - 3, cy + 1), 0, fz)
			_force_add("colony_arcology", Vector2i(cx + 2, cy + 1), 0, fz)
			_force_add("colony_scanner", Vector2i(cx + 6, cy + 1), 0, fz)
		-5:
			# B5F 현무암 공업층: 제련소·조립 공장·채굴 드릴·물류 창고
			_force_add("colony_smelter", Vector2i(cx - 7, cy - 2), 0, fz)
			_force_add("colony_factory", Vector2i(cx - 4, cy - 2), 0, fz)
			_force_add("colony_smelter", Vector2i(cx + 2, cy - 2), 0, fz)
			_force_add("colony_factory", Vector2i(cx + 5, cy - 2), 0, fz)
			_force_add("colony_drill", Vector2i(cx - 7, cy + 1), 0, fz)
			_force_add("colony_warehouse", Vector2i(cx - 4, cy + 1), 0, fz)
			_force_add("colony_battery", Vector2i(cx + 2, cy + 1), 0, fz)
			_force_add("colony_drill", Vector2i(cx + 5, cy + 1), 0, fz)
		-6:
			# B6F 심층 빙하구: 초저온 정수·열교환 냉각탑·대용량 축전지
			_force_add("colony_water_pump", Vector2i(cx - 7, cy - 2), 0, fz)
			_force_add("colony_radiator", Vector2i(cx - 4, cy - 1), 0, fz)
			_force_add("colony_battery", Vector2i(cx + 2, cy - 1), 0, fz)
			_force_add("colony_water_pump", Vector2i(cx + 5, cy - 2), 0, fz)
			_force_add("colony_o2_gen", Vector2i(cx - 6, cy + 1), 0, fz)
			_force_add("colony_radiator", Vector2i(cx - 3, cy + 1), 0, fz)
			_force_add("colony_battery", Vector2i(cx + 2, cy + 1), 0, fz)
			_force_add("colony_warehouse", Vector2i(cx + 5, cy + 1), 0, fz)
		-7:
			# B7F 어비설 균열: 광맥 스캐너·심층 레이저 채굴기·제련 허브
			_force_add("colony_laser_miner", Vector2i(cx - 8, cy - 1), 0, fz)
			_force_add("colony_scanner", Vector2i(cx - 4, cy - 2), 0, fz)
			_force_add("colony_smelter", Vector2i(cx + 2, cy - 2), 0, fz)
			_force_add("colony_laser_miner", Vector2i(cx + 6, cy - 1), 0, fz)
			_force_add("colony_battery", Vector2i(cx - 7, cy + 1), 0, fz)
			_force_add("colony_warehouse", Vector2i(cx - 4, cy + 1), 0, fz)
			_force_add("colony_o2_gen", Vector2i(cx + 2, cy + 1), 0, fz)
			_force_add("colony_medbay", Vector2i(cx + 5, cy + 1), 0, fz)
		-8:
			# B8F 우라늄 금광층: 핵융합 원자로·심층 레이저 채굴·냉각 제어탑
			_force_add("colony_reactor", Vector2i(cx - 7, cy - 2), 0, fz)
			_force_add("colony_radiator", Vector2i(cx - 4, cy - 1), 0, fz)
			_force_add("colony_reactor", Vector2i(cx + 2, cy - 2), 0, fz)
			_force_add("colony_laser_miner", Vector2i(cx + 5, cy - 1), 0, fz)
			_force_add("colony_laser_miner", Vector2i(cx - 7, cy + 1), 0, fz)
			_force_add("colony_scanner", Vector2i(cx - 4, cy + 1), 0, fz)
			_force_add("colony_smelter", Vector2i(cx + 2, cy + 1), 0, fz)
			_force_add("colony_radiator", Vector2i(cx + 5, cy + 1), 0, fz)
		-9:
			# B9F 흑요석 맨틀: 고온 지열 발전·냉각탑·중공업 공장
			_force_add("colony_geothermal", Vector2i(cx - 7, cy - 2), 0, fz)
			_force_add("colony_radiator", Vector2i(cx - 4, cy - 1), 0, fz)
			_force_add("colony_geothermal", Vector2i(cx + 2, cy - 2), 0, fz)
			_force_add("colony_radiator", Vector2i(cx + 5, cy - 1), 0, fz)
			_force_add("colony_factory", Vector2i(cx - 7, cy + 1), 0, fz)
			_force_add("colony_battery", Vector2i(cx - 4, cy + 1), 0, fz)
			_force_add("colony_radiator", Vector2i(cx + 2, cy + 1), 0, fz)
			_force_add("colony_laser_miner", Vector2i(cx + 5, cy + 1), 0, fz)
		-10:
			# B10F 최심층 마그마 코어 시타델: 초대형 지열+핵융합 발전 + 집중 냉각 + 심층 레이저 + 광맥 스캐너!
			_force_add("colony_geothermal", Vector2i(cx - 8, cy - 2), 0, fz)
			_force_add("colony_reactor", Vector2i(cx - 5, cy - 2), 0, fz)
			_force_add("colony_scanner", Vector2i(cx - 3, cy - 2), 0, fz)
			_force_add("colony_geothermal", Vector2i(cx + 2, cy - 2), 0, fz)
			_force_add("colony_geothermal", Vector2i(cx + 5, cy - 2), 0, fz)
			_force_add("colony_laser_miner", Vector2i(cx - 8, cy + 1), 0, fz)
			_force_add("colony_radiator", Vector2i(cx - 5, cy + 1), 0, fz)
			_force_add("colony_battery", Vector2i(cx - 3, cy + 1), 0, fz)
			_force_add("colony_radiator", Vector2i(cx + 2, cy + 1), 0, fz)
			_force_add("colony_laser_miner", Vector2i(cx + 5, cy + 1), 0, fz)

	if full_scale:
		# 서측/동측 광산 수직 갱도까지 컨베이어 확장 연결 (3개 수직 갱도 전층 관통!)
		for sx_v in [cx - 14, cx + 14]:
			var sx: int = int(sx_v)
			_force_add("colony_ladder", Vector2i(sx, cy), 0, fz)
			var step_dir: int = 1 if sx < cx else -1
			var cur_x: int = sx + step_dir
			while cur_x != cx - span * step_dir and absi(cur_x - cx) > span:
				_force_add("colony_conveyor", Vector2i(cur_x, cy), 0, fz)
				cur_x += step_dir
			if fz <= -7:
				_force_add("colony_geothermal" if fz == -10 else "colony_laser_miner", Vector2i(sx - 1, cy - 2), 0, fz)
				_force_add("colony_radiator", Vector2i(sx - 1, cy + 2), 0, fz)
			else:
				_force_add("colony_drill", Vector2i(sx - 1, cy - 1), 0, fz)
				_force_add("colony_battery", Vector2i(sx - 1, cy + 2), 0, fz)

func load_preset(preset_id: String) -> bool:
	active_floor = 0
	generate_planet(planet_seed)
	buildings.clear()
	_cell_to_bldg.clear()
	_uid_to_bldg.clear()
	colonists.clear()
	clear_hazards()
	hazard_log.clear()
	_next_uid = 1
	_next_colonist_id = 1
	credits = 3600.0
	ore_stock = 350.0
	stone_stock = 180.0
	alloy_stock = 320.0
	food_stock = 260.0
	water_stock = 260.0
	oxygen_pct = 99.0

	var cx := CENTER_X
	var cy := CENTER_Y

	# =========================================================================
	# 0층 (지표면): BlueprintLibrary 초거대 함선 프리셋 그대로 사용 (엔진·추진기만 제거!)
	# =========================================================================
	var ship_preset_id := "colossal_dreadnought"
	if preset_id == "outpost_alpha":
		ship_preset_id = "colossal_carrier_bastion"
	elif preset_id == "biosphere_50" or preset_id == "deep_citadel_b10f":
		ship_preset_id = "super_behemoth_15x"
	var ship_preset: Dictionary = BlueprintLibraryScript.get_preset_by_id(ship_preset_id)
	if not ship_preset.is_empty():
		var raw_parts: Array = ship_preset.get("parts", [])
		for p_v in raw_parts:
			var pd: Dictionary = p_v
			var pk := str(pd.get("kind", "cosmo_armor"))
			if CombatRuntimeScript.is_engine_or_thruster_kind(pk):
				continue
			var anchor := Vector2i(cx + int(pd.get("x", 0)), cy + int(pd.get("y", 0)))
			_force_add(pk, anchor, int(pd.get("turn", 0)), 0)
	if buildings_on_floor(0).is_empty():
		_force_add("colony_hub", Vector2i(cx - 1, cy - 1), 0, 0)

	# 0m 출격 도어 + -10m~-90m 수직 카타펄트 선로/정비 통로 + -100m 3x4 MS 격납 도크 최우선 배치!
	_install_vertical_catapult_complex()

	# =========================================================================
	# B1F (지하 1층 · ONI 사암 표층): 거주·생존·제련·채굴
	# =========================================================================
	_force_add("colony_ladder", Vector2i(cx, cy), 0, -1)
	for dx in range(-6, 7):
		if dx != 0:
			_force_add("colony_corridor", Vector2i(cx + dx, cy), 0, -1)
	_force_add("colony_quarters", Vector2i(cx - 6, cy - 1), 0, -1)
	_force_add("colony_o2_gen", Vector2i(cx - 4, cy - 2), 0, -1)
	_force_add("colony_hydroponics", Vector2i(cx + 2, cy - 2), 0, -1)
	_force_add("colony_water_pump", Vector2i(cx + 5, cy - 2), 0, -1)
	_force_add("colony_drill", Vector2i(cx - 6, cy + 1), 0, -1)
	_force_add("colony_smelter", Vector2i(cx - 3, cy + 1), 0, -1)
	_force_add("colony_medbay", Vector2i(cx + 2, cy + 1), 0, -1)
	_force_add("colony_drill", Vector2i(cx + 5, cy + 1), 0, -1)

	# =========================================================================
	# B2F (지하 2층 · ONI 화강암 층): 수직 갱도 진입점
	# =========================================================================
	_force_add("colony_ladder", Vector2i(cx, cy), 0, -2)
	for dx in [-3, -2, -1, 1, 2, 3]:
		_force_add("colony_corridor", Vector2i(cx + dx, cy), 0, -2)

	var target_pop := 10
	if preset_id == "outpost_alpha":
		# 전초기지: B3F ~ B10F 모든 층에 수직 리프트 + 전초 탐색 복도 설치
		for fz in range(-3, MIN_FLOOR - 1, -1):
			_force_add("colony_ladder", Vector2i(cx, cy), 0, fz)
			for dx in [-2, -1, 1, 2]:
				_force_add("colony_corridor", Vector2i(cx + dx, cy), 0, fz)
			if fz == -10:
				_force_add("colony_geothermal", Vector2i(cx + 2, cy - 2), 0, fz)
				_force_add("colony_scanner", Vector2i(cx - 3, cy - 2), 0, fz)

	if preset_id in ["subterranean_megacity", "biosphere_50", "deep_citadel_b10f"]:
		target_pop = 32
		# B1F 대형 거주동·공장·배터리 확장
		for dx in [-9, -8, -7, 7, 8, 9]:
			_force_add("colony_conveyor", Vector2i(cx + dx, cy), 0, -1)
		_force_add("colony_arcology", Vector2i(cx - 9, cy - 2), 0, -1)
		_force_add("colony_factory", Vector2i(cx - 9, cy + 1), 0, -1)
		_force_add("colony_arcology", Vector2i(cx + 7, cy - 2), 0, -1)
		_force_add("colony_battery", Vector2i(cx + 7, cy + 1), 0, -1)

		# B2F 심층 레이저 채굴·핵융합 원자로·광맥 스캐너·지열
		for dx in [-8, -7, -6, -5, -4, 4, 5, 6, 7, 8]:
			_force_add("colony_conveyor", Vector2i(cx + dx, cy), 0, -2)
		_force_add("colony_laser_miner", Vector2i(cx - 8, cy - 1), 0, -2)
		_force_add("colony_reactor", Vector2i(cx - 5, cy - 2), 0, -2)
		_force_add("colony_scanner", Vector2i(cx - 3, cy - 2), 0, -2)
		_force_add("colony_geothermal", Vector2i(cx + 2, cy - 2), 0, -2)
		_force_add("colony_geothermal", Vector2i(cx + 5, cy - 2), 0, -2)
		_force_add("colony_laser_miner", Vector2i(cx + 7, cy + 1), 0, -2)
		_force_add("colony_o2_gen", Vector2i(cx - 5, cy + 1), 0, -2)
		_force_add("colony_hydroponics", Vector2i(cx + 2, cy + 1), 0, -2)

		# B3F ~ B10F 전 지층 테마별 심층 콜로니 기지 완비!
		var full_scale := (preset_id == "deep_citadel_b10f")
		for fz in range(-3, MIN_FLOOR - 1, -1):
			_build_themed_underground_floor(fz, cx, cy, full_scale)

	if preset_id == "biosphere_50" or preset_id == "deep_citadel_b10f":
		target_pop = MAX_POPULATION
		_force_add("colony_arcology", Vector2i(cx - 9, cy + 4), 0, -1)
		_force_add("colony_arcology", Vector2i(cx + 6, cy + 4), 0, -1)
		_force_add("colony_hydroponics", Vector2i(cx - 3, cy + 4), 0, -1)
		_force_add("colony_o2_gen", Vector2i(cx + 2, cy + 4), 0, -1)
		for dy in [1, 2, 3]:
			_force_add("colony_corridor", Vector2i(cx, cy + dy), 0, -1)
		for dx in range(-6, 7):
			_force_add("colony_corridor", Vector2i(cx + dx, cy + 3), 0, -1)
		_force_add("colony_reactor", Vector2i(cx - 8, cy + 1), 0, -2)
		_force_add("colony_radiator", Vector2i(cx - 3, cy + 1), 0, -2)
		_force_add("colony_radiator", Vector2i(cx + 5, cy + 1), 0, -2)

	if preset_id == "deep_citadel_b10f":
		credits = 9800.0
		ore_stock = 900.0
		alloy_stock = 850.0
		stone_stock = 600.0
		# B1F/B2F도 3갱도 확장 연결
		for fz in [-1, -2]:
			for sx_v in [cx - 14, cx + 14]:
				var sx: int = int(sx_v)
				_force_add("colony_ladder", Vector2i(sx, cy), 0, fz)
				var step_dir: int = 1 if sx < cx else -1
				var cur_x: int = sx + step_dir
				while absi(cur_x - cx) > 9:
					_force_add("colony_conveyor", Vector2i(cur_x, cy), 0, fz)
					cur_x += step_dir

	active_launches.clear()
	active_sorties.clear()
	launch_door_open = 0.0

	set_active_floor(0)
	terrain_revision += 1
	_on_topology_changed()
	recruit_colonist(target_pop, true)
	rebuild_fog_visibility(true)
	return true

func _force_add(kind: String, anchor: Vector2i, turn: int, fz: int = 0) -> void:
	var b := Building.new(_next_uid, kind, anchor, turn, building_spec(kind), fz)
	for c in b.cells():
		if not is_in_bounds(c) or _cell_to_bldg.has(Vector3i(c.x, c.y, fz)):
			return
	_next_uid += 1
	buildings.append(b)
	_uid_to_bldg[b.uid] = b
	var t_map: Dictionary = floor_terrains.get(fz, terrain)
	var m_map: Dictionary = floor_minerals.get(fz, minerals)
	for c in b.cells():
		_cell_to_bldg[Vector3i(c.x, c.y, fz)] = b
		if fz < 0 and str(t_map.get(c, "")) != "shaft":
			t_map[c] = "excavated"
			m_map.erase(c)

## 사용자 콜로니 슬롯 저장/불러오기 (빌드 모드 프리셋 모달과 동일한 상단 우선 정렬)
static func load_user_slots() -> Dictionary:
	if not FileAccess.file_exists(SAVE_PATH):
		return {}
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(SAVE_PATH))
	return parsed if parsed is Dictionary else {}

static func save_user_slot(slot_idx: int, slot_name: String, snap: Dictionary) -> void:
	var all := load_user_slots()
	var entry := snap.duplicate(true)
	entry["name"] = slot_name if not slot_name.is_empty() else ("내 콜로니 #%d" % slot_idx)
	entry["saved_at"] = Time.get_datetime_string_from_system()
	all[str(slot_idx)] = entry
	var f := FileAccess.open(SAVE_PATH, FileAccess.WRITE)
	if f != null:
		f.store_string(JSON.stringify(all))

static func delete_user_slot(slot_idx: int) -> void:
	var all := load_user_slots()
	all.erase(str(slot_idx))
	var f := FileAccess.open(SAVE_PATH, FileAccess.WRITE)
	if f != null:
		f.store_string(JSON.stringify(all))
