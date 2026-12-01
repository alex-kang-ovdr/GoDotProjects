class_name ColonySim
extends RefCounted

## 초초초초 대형 행성 내 콜로니 건설·생존·생산·채굴 시뮬레이션 모델 (최대 인구 50명).
## 빌드 모드와 동일한 셀 풋프린트·회전·대칭·덮어쓰기·실행취소·격벽/도어·통행 그래프 규칙을 제공한다.

const BalanceData = preload("res://scripts/balance.gd")
const ShipInteriorSimScript = preload("res://scripts/ship_interior_sim.gd")

const CELL := 42.0
const GRID_W := 48
const GRID_H := 30
const SURFACE_Y := 8
const CENTER_X := 24
const MAX_POPULATION := 50
const SAVE_PATH := "user://colony_saves.json"
const CARDINAL_AXES: Array[Vector2i] = [Vector2i.LEFT, Vector2i.RIGHT, Vector2i.UP, Vector2i.DOWN]

## 복층 구조 3개 층 대역 정의 (1층 심층 코어 · 2층 지하 중층 · 3층 지표면)
const FLOOR_BANDS := [
	{"floor": 3, "id": "surface", "label": "3층 (지표면)", "y_min": 6, "y_max": 11, "deck_y": 8, "color": Color("6ef2ff")},
	{"floor": 2, "id": "mid", "label": "2층 (지하 중층)", "y_min": 12, "y_max": 19, "deck_y": 14, "color": Color("78f5a8")},
	{"floor": 1, "id": "core", "label": "1층 (심층 코어)", "y_min": 20, "y_max": 29, "deck_y": 21, "color": Color("ff9e52")},
]

## 콜로니 건물 → 게임 표준 파트(Balance.MODULES) SSOT 공유 매핑
const STANDARD_PART_LINK := {
	"colony_corridor": "cosmo_corridor",
	"colony_ladder": "cosmo_conveyor",
	"colony_conveyor": "cosmo_conveyor",
	"colony_airlock": "cosmo_airlock",
	"colony_foundation": "cosmo_armor",
	"colony_dome_glass": "cosmo_armor_2x1",
	"colony_hub": "cosmo_control_med",
	"colony_quarters": "cosmo_crew_quarters",
	"colony_arcology": "cosmo_crew_quarters",
	"colony_o2_gen": "cosmo_power_storage",
	"colony_hydroponics": "cosmo_storage",
	"colony_water_pump": "cosmo_storage",
	"colony_medbay": "cosmo_control_small",
	"colony_drill": "cosmo_mining_laser",
	"colony_laser_miner": "cosmo_ion_beam",
	"colony_smelter": "cosmo_storage",
	"colony_factory": "cosmo_storage",
	"colony_warehouse": "cosmo_storage",
	"colony_launchpad": "cosmo_hyperdrive",
	"colony_solar": "cosmo_radiator",
	"colony_geothermal": "cosmo_engine_room",
	"colony_reactor": "cosmo_reactor_small",
	"colony_battery": "cosmo_power_storage",
	"colony_radiator": "oni_cooler",
	"colony_flak_turret": "cosmo_flak",
	"colony_shield_dome": "cosmo_shield_large",
	"colony_scanner": "cosmo_sensor_array",
	"colony_comm_tower": "cosmo_control_small",
}

static var _resolved_spec_cache: Dictionary = {}

const CATEGORIES := [
	{"id": "structure", "label": "구조", "icon": "cat_structure"},
	{"id": "habitat", "label": "거주·생존", "icon": "cat_utility"},
	{"id": "mining", "label": "채굴·생산", "icon": "cat_weapon"},
	{"id": "power", "label": "동력·열", "icon": "cat_power"},
	{"id": "defense", "label": "방어·인프라", "icon": "cat_flight"},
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
		"name": "수직 리프트 (1×2)", "category": "structure", "cosmo_id": "cosmoteer.conveyor",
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
		"name": "콜로니 사령부 (3×3)", "category": "habitat", "cosmo_id": "cosmoteer.control_room_large",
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
		"name": "표준 거주 숙소 (2×2)", "category": "habitat", "cosmo_id": "cosmoteer.crew_quarters_small",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 55, "alloy": 12, "hp": 110.0,
		"walkable": true, "housing": 6, "power": -2.0, "morale": 4.0, "fill": "2a4a64", "stroke": "86d8ff",
		"summary": "인구 수용 +6 · 사기 +4",
	},
	"colony_arcology": {
		"name": "대형 거주동 (3×2)", "category": "habitat", "cosmo_id": "cosmoteer.crew_quarters_med",
		"footprint": [
			Vector2i(0, 0), Vector2i(1, 0), Vector2i(2, 0),
			Vector2i(0, 1), Vector2i(1, 1), Vector2i(2, 1),
		],
		"cost": 120, "alloy": 28, "hp": 180.0,
		"walkable": true, "housing": 12, "power": -4.0, "morale": 8.0, "fill": "294f6e", "stroke": "9be4ff",
		"summary": "인구 수용 +12 · 사기 +8",
	},
	"colony_o2_gen": {
		"name": "산소 전해조 (2×2)", "category": "habitat", "cosmo_id": "cosmoteer.power_storage",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 65, "alloy": 14, "hp": 100.0,
		"walkable": true, "power": -4.0, "water": -2.0, "o2": 18.0, "heat": 4.0, "fill": "195266", "stroke": "6cf6ff",
		"summary": "O2 +18/s · 물 -2 · 전력 -4",
	},
	"colony_hydroponics": {
		"name": "수경 재배 농장 (3×2)", "category": "habitat", "cosmo_id": "cosmoteer.storage_3x2",
		"footprint": [
			Vector2i(0, 0), Vector2i(1, 0), Vector2i(2, 0),
			Vector2i(0, 1), Vector2i(1, 1), Vector2i(2, 1),
		],
		"cost": 95, "alloy": 20, "hp": 115.0,
		"walkable": true, "power": -4.0, "water": -2.0, "food": 16.0, "o2": 4.0, "morale": 3.0, "fill": "1d5940", "stroke": "6af5a8",
		"summary": "식량 +16 · O2 +4 · 물 -2",
	},
	"colony_water_pump": {
		"name": "지하수 정제기 (2×2)", "category": "habitat", "cosmo_id": "cosmoteer.factory_ammo",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 70, "alloy": 14, "hp": 110.0,
		"walkable": true, "power": -3.0, "water": 14.0, "ice_bonus": 10.0, "fill": "18496a", "stroke": "5ed2ff",
		"summary": "물 +14 (빙하층 +24)",
	},
	"colony_medbay": {
		"name": "의무·격리 치료동 (2×2)", "category": "habitat", "cosmo_id": "cosmoteer.control_room_med",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 85, "alloy": 18, "hp": 120.0,
		"walkable": true, "power": -3.0, "morale": 14.0, "heal": 10.0, "cure_rate": 1.0, "fill": "20525c", "stroke": "7cf7d4",
		"summary": "질병 치료·면역 · 체력 회복 · 사기 +14",
	},

	# 3. 채굴·생산 (6종)
	"colony_drill": {
		"name": "자동 채굴 드릴 (2×2)", "category": "mining", "cosmo_id": "cosmoteer.mining_laser_small",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 80, "alloy": 16, "hp": 145.0,
		"walkable": true, "power": -5.0, "mine_radius": 2, "mine_rate": 6.5, "heat": 8.0, "fill": "594222", "stroke": "ffc466",
		"summary": "반경 2칸 광석·얼음 자동 채굴",
	},
	"colony_laser_miner": {
		"name": "심층 레이저 채굴기 (3×2)", "category": "mining", "cosmo_id": "cosmoteer.ion_beam_emitter",
		"footprint": [
			Vector2i(0, 0), Vector2i(1, 0), Vector2i(2, 0),
			Vector2i(0, 1), Vector2i(1, 1), Vector2i(2, 1),
		],
		"cost": 165, "alloy": 34, "hp": 195.0,
		"walkable": true, "power": -10.0, "mine_radius": 3, "mine_rate": 14.0, "heat": 14.0, "fill": "5a3420", "stroke": "ff9a4c",
		"summary": "반경 3칸 고속 심층 채굴",
	},
	"colony_smelter": {
		"name": "용광로 제련소 (2×2)", "category": "mining", "cosmo_id": "cosmoteer.factory_steel",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 100, "alloy": 20, "hp": 160.0,
		"walkable": true, "power": -6.0, "ore_in": 6.0, "alloy_out": 4.5, "heat": 14.0, "fill": "5e311d", "stroke": "ff8a48",
		"summary": "광석 6 → 합금 4.5 제련",
	},
	"colony_factory": {
		"name": "부품 조립 공장 (3×2)", "category": "mining", "cosmo_id": "cosmoteer.factory_he",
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
		"name": "궤도 화물 발사대 (3×3)", "category": "mining", "cosmo_id": "cosmoteer.hyperdrive_med",
		"footprint": [
			Vector2i(0, 0), Vector2i(1, 0), Vector2i(2, 0),
			Vector2i(0, 1), Vector2i(1, 1), Vector2i(2, 1),
			Vector2i(0, 2), Vector2i(1, 2), Vector2i(2, 2),
		],
		"cost": 220, "alloy": 45, "hp": 260.0, "surface_only": true,
		"walkable": true, "power": -8.0, "alloy_in": 4.0, "credit_out": 52.0, "recruit_bonus": 1, "fill": "2a4468", "stroke": "78e6ff",
		"summary": "지표 전용 · 궤도 수출 +52 CR/s",
	},

	# 4. 동력·열 (5종)
	"colony_solar": {
		"name": "태양광 어레이 (3×1)", "category": "power", "cosmo_id": "cosmoteer.radiator",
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
		"name": "대용량 축전지 (2×2)", "category": "power", "cosmo_id": "cosmoteer.power_storage",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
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

	# 5. 방어·인프라 (4종)
	"colony_flak_turret": {
		"name": "궤도·대지 방공 포탑 (2×2)", "category": "defense", "cosmo_id": "cosmoteer.flak_cannon_large",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 115, "alloy": 24, "hp": 180.0,
		"walkable": true, "power": -5.0, "defense_rating": 22.0, "fill": "4d342a", "stroke": "ff9e5e",
		"summary": "운석·외계함대·야생생물 자동 요격",
	},
	"colony_shield_dome": {
		"name": "플라즈마 방어막 돔 (2×2)", "category": "defense", "cosmo_id": "cosmoteer.shield_gen_large",
		"footprint": [Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(1, 1)],
		"cost": 155, "alloy": 32, "hp": 210.0,
		"walkable": true, "power": -8.0, "defense_rating": 35.0, "fill": "1b4768", "stroke": "6cf2ff",
		"summary": "운석·외계함대 포격 피해 80% 흡수",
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
	var quarter_turn: int
	var hp: float
	var max_hp: float
	var _cached_spec: Dictionary
	var _cached_cells: Array[Vector2i]
	var _cached_center_px: Vector2

	func _init(p_uid: int, p_kind: String, p_cell: Vector2i, p_turn: int = 0, p_spec: Dictionary = {}) -> void:
		uid = p_uid
		kind = p_kind
		cell = p_cell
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
		var b := Building.new(uid, kind, cell, quarter_turn)
		b.hp = hp
		b.max_hp = max_hp
		return b

# 행성 지형 · 광맥 · ONI 시야 안개(Fog of War) 상태
var planet_seed: int = 42077
var planet_name: String = "KEPLER-452B · 아레스 대분지"
var terrain: Dictionary = {}   # Vector2i -> String ("sky", "regolith", "basalt", "ice_aquifer", "crystal_deep", "magma_core", "meteor_rock", "excavated")
var minerals: Dictionary = {}  # Vector2i -> {"kind": "iron"|"titanium"|"ice"|"uranium"|"geothermal", "amount": float}
var explored: PackedByteArray = PackedByteArray() # GRID_W * GRID_H: 0=미탐사 ONI 안개, 255=탐사 완료
var fog_enabled: bool = true
var terrain_revision: int = 0
var fog_revision: int = 0
var buildings: Array[Building] = []
var _cell_to_bldg: Dictionary = {} # Vector2i -> Building
var _uid_to_bldg: Dictionary = {}  # int -> Building (O(1) 조회)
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
var active_meteors: Array[Dictionary] = []  # 낙하 운석 (랜덤 광물 자원 + 돌 낙하)
var wild_aliens: Array[Dictionary] = []     # 야생 외계 생명체 (지표/지하 습격)
var alien_fleet: Array[Dictionary] = []     # 지성 외계 함대 (상공 궤도 폭격)
var active_impacts: Array[Dictionary] = []  # 폭발·충돌 링 연출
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
			out["mass"] = float(std_sp.get("mass", 1.5))
			out["grade"] = str(std_sp.get("grade", "common"))
			out["material"] = str(std_sp.get("material", "standard"))
			out["design_theme"] = str(std_sp.get("design_theme", "terran_human"))
			out["shared_display_name"] = str(std_sp.get("display_name", std_kind))
			# 표준 파트의 내구도·크레딧 기준 공유 (대형 멀티셀은 셀 수 비례 보정)
			var std_hp := float(std_sp.get("hp", 40.0))
			if std_hp > 0.0:
				out["hp"] = maxf(std_hp, float(out.get("hp", std_hp)))
			if not out.has("cosmo_id") or str(out.get("cosmo_id", "")).is_empty():
				out["cosmo_id"] = str(std_sp.get("cosmo_id", ""))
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
		elif norm == "cosmo_flak" or norm == "cosmo_pd" or not str(std_sp.get("weapon_type", "none")).is_empty() and str(std_sp.get("weapon_type", "none")) != "none":
			out["category"] = "defense"
			out["defense_rating"] = 18.0
			out["summary"] = "표준 공유 방어 포탑 · 자동 요격"
		elif int(std_sp.get("shield", 0)) > 0:
			out["category"] = "defense"
			out["defense_rating"] = 30.0
			out["summary"] = "표준 공유 방어막 생성기"
		elif norm == "cosmo_sensor_array":
			out["category"] = "defense"
			out["mine_mult_bonus"] = 0.15
			out["summary"] = "표준 공유 센서 · 시야 안개 탐사 반경 +15"
		elif norm == "cosmo_crew_quarters":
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
	return out

static func floor_number_for_y(y: int) -> int:
	if y <= 11:
		return 3
	if y <= 19:
		return 2
	return 1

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
	generate_planet(planet_seed)

func generate_planet(seed_val: int = 42077) -> void:
	planet_seed = seed_val
	terrain.clear()
	minerals.clear()
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_val
	for y in range(GRID_H):
		for x in range(GRID_W):
			var c := Vector2i(x, y)
			# 3층(지표면) 중앙 착륙 구역(x=14..34)은 평탄하게 유지, 양쪽 외곽만 완만한 언덕
			var hill := 0
			if x < 13 or x > 35:
				hill = int(round(sin(float(x) * 0.30 + 0.7) * 1.1))
			var surf := SURFACE_Y + hill
			if y < surf:
				terrain[c] = "sky"
			elif y <= 13:
				terrain[c] = "regolith" # 3층 지표 ~ 2층 상단 (ONI 사암·표토)
			elif y <= 19:
				terrain[c] = "basalt"   # 2층 지하 중층 (ONI 현무암·화강암)
			elif y <= 25:
				terrain[c] = "crystal_deep" # 1층 상단 (ONI 어비설라이트·크리스탈)
			else:
				terrain[c] = "magma_core"   # 1층 최심층 (ONI 기반암·마그마 코어)

	# 2층(중층) · 1층(심층 코어) 보증 광맥 및 절차적 클러스터 (48x30 밀도 최적화)
	var vein_defs := [
		{"cx": 18, "cy": 13, "r": 2.6, "kind": "iron", "amt": 2600.0},
		{"cx": 30, "cy": 13, "r": 2.6, "kind": "ice", "amt": 2400.0},
		{"cx": 24, "cy": 18, "r": 2.8, "kind": "titanium", "amt": 3200.0},
		{"cx": 16, "cy": 22, "r": 2.8, "kind": "uranium", "amt": 2800.0},
		{"cx": 32, "cy": 22, "r": 2.8, "kind": "ice", "amt": 2800.0},
		{"cx": 24, "cy": 27, "r": 3.4, "kind": "geothermal", "amt": 99999.0},
	]
	for _i in 18:
		var rx := rng.randi_range(3, GRID_W - 4)
		var ry := rng.randi_range(SURFACE_Y + 3, GRID_H - 2)
		var mk := "iron"
		if ry >= 26:
			mk = "geothermal"
		elif ry >= 20:
			mk = "uranium" if rng.randf() < 0.52 else "titanium"
		elif ry >= 14:
			mk = "ice" if rng.randf() < 0.44 else ("titanium" if rng.randf() < 0.45 else "iron")
		vein_defs.append({
			"cx": rx, "cy": ry, "r": rng.randf_range(1.8, 3.0), "kind": mk,
			"amt": 99999.0 if mk == "geothermal" else rng.randf_range(1500.0, 3400.0),
		})
	for vd in vein_defs:
		var cx := int(vd.cx)
		var cy := int(vd.cy)
		var rad := float(vd.r)
		var ri := int(ceil(rad))
		for dy in range(-ri, ri + 1):
			for dx in range(-ri, ri + 1):
				var p := Vector2i(cx + dx, cy + dy)
				if p.x < 0 or p.x >= GRID_W or p.y < 0 or p.y >= GRID_H:
					continue
				if str(terrain.get(p, "sky")) == "sky":
					continue
				if Vector2(dx, dy).length() <= rad + rng.randf_range(-0.32, 0.32):
					minerals[p] = {"kind": str(vd.kind), "amount": float(vd.amt)}
					if str(vd.kind) == "ice" and str(terrain[p]) != "magma_core":
						terrain[p] = "ice_aquifer"
	explored.resize(GRID_W * GRID_H)
	explored.fill(0)
	_reveal_sky_and_surface()
	terrain_revision += 1
	fog_revision += 1

## ONI GPU 셰이더용 48x30 데이터·안개 텍스처 고속 갱신 (<0.1ms)
func fill_gpu_data_images(data_img: Image, fog_img: Image) -> void:
	if data_img == null or fog_img == null:
		return
	var t_ids := {
		"sky": 0, "regolith": 1, "basalt": 2, "ice_aquifer": 3,
		"crystal_deep": 4, "magma_core": 5, "meteor_rock": 6, "excavated": 7,
	}
	var m_ids := {"iron": 1, "titanium": 2, "ice": 3, "uranium": 4, "geothermal": 5}
	for y in range(GRID_H):
		var row_off := y * GRID_W
		for x in range(GRID_W):
			var c := Vector2i(x, y)
			var tid: int = int(t_ids.get(str(terrain.get(c, "sky")), 1))
			var mid: int = 0
			if minerals.has(c) and not _cell_to_bldg.has(c):
				mid = int(m_ids.get(str((minerals[c] as Dictionary).get("kind", "")), 0))
			var has_b: int = 255 if _cell_to_bldg.has(c) else 0
			var exp_b: int = 255 if (not fog_enabled or explored.size() != GRID_W * GRID_H or explored[row_off + x] > 0) else 0
			data_img.set_pixel(x, y, Color8(tid, mid, has_b, exp_b))
			fog_img.set_pixel(x, y, Color8(exp_b, 0, 0, 255))

func _reveal_sky_and_surface() -> void:
	if explored.size() != GRID_W * GRID_H:
		explored.resize(GRID_W * GRID_H)
		explored.fill(0)
	for y in range(mini(GRID_H, SURFACE_Y + 3)):
		var row_off := y * GRID_W
		for x in range(GRID_W):
			explored[row_off + x] = 255

func is_explored(c: Vector2i) -> bool:
	if not fog_enabled:
		return true
	if c.x < 0 or c.x >= GRID_W or c.y < 0 or c.y >= GRID_H:
		return false
	if explored.size() != GRID_W * GRID_H:
		return true
	return explored[c.y * GRID_W + c.x] > 0

func reveal_circle(center: Vector2i, radius: int) -> bool:
	if explored.size() != GRID_W * GRID_H:
		explored.resize(GRID_W * GRID_H)
		explored.fill(0)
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
				if explored[idx] == 0:
					explored[idx] = 255
					changed = true
	if changed:
		fog_revision += 1
	return changed

func rebuild_fog_visibility(reset_all: bool = false) -> void:
	if reset_all:
		explored.resize(GRID_W * GRID_H)
		explored.fill(0)
	_reveal_sky_and_surface()
	for b in buildings:
		var rad := 5
		if b.kind == "colony_scanner":
			rad = 15
		elif b.kind == "colony_hub":
			rad = 9
		elif b.kind == "colony_laser_miner" or b.kind == "colony_drill":
			rad = 7
		reveal_circle(b.cell, rad)
	for c_dict in colonists:
		reveal_circle(c_dict.cell as Vector2i, 4)
	fog_revision += 1

func get_explored_ratio() -> float:
	if explored.is_empty():
		return 1.0
	var cnt := 0
	for v in explored:
		if v > 0:
			cnt += 1
	return float(cnt) / float(explored.size())

func get_installable_slots() -> Array[Vector2i]:
	if _installable_slots_rev == revision:
		return _installable_slots_cache
	_installable_slots_cache.clear()
	var seen: Dictionary = {}
	for b in buildings:
		for c in b.cells():
			for ax in CARDINAL_AXES:
				var nb: Vector2i = c + ax
				if seen.has(nb) or not is_in_bounds(nb) or _cell_to_bldg.has(nb):
					continue
				seen[nb] = true
				_installable_slots_cache.append(nb)
	_installable_slots_rev = revision
	return _installable_slots_cache

func is_in_bounds(c: Vector2i) -> bool:
	return c.x >= 0 and c.x < GRID_W and c.y >= 0 and c.y < GRID_H

func building_at(c: Vector2i) -> Building:
	return _cell_to_bldg.get(c, null)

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

func can_place(kind: String, anchor: Vector2i, turn: int = 0, overwrite: bool = false) -> bool:
	if not BUILDINGS.has(kind) and not BalanceData.MODULES.has(BalanceData.normalize_kind(kind)):
		return false
	var sp := building_spec(kind)
	var probe := Building.new(0, kind, anchor, turn, sp)
	var pcells := probe.cells()
	var surface_only := bool(sp.get("surface_only", false))
	var touches_existing := buildings.is_empty()
	for c in pcells:
		if not is_in_bounds(c):
			return false
		if surface_only and c.y > SURFACE_Y + 2:
			return false
		var ex := building_at(c)
		if ex != null:
			if not overwrite:
				return false
			if not can_remove_building(ex) and not bool(sp.get("is_core", false)):
				return false
		if not touches_existing:
			for ax in CARDINAL_AXES:
				if _cell_to_bldg.has(c + ax):
					touches_existing = true
					break
			# 3층(지표면) 착륙 구역은 독립 지표 설치도 허용
			if not touches_existing and c.y >= SURFACE_Y - 1 and c.y <= SURFACE_Y + 1 and str(terrain.get(c + Vector2i.DOWN, "sky")) != "sky":
				touches_existing = true
	return touches_existing or overwrite

func place_building(kind: String, anchor: Vector2i, turn: int = 0, overwrite: bool = false, free_cost: bool = false) -> Building:
	if not can_place(kind, anchor, turn, overwrite):
		return null
	var sp := building_spec(kind)
	var c_cost := float(sp.get("cost", 20))
	if not free_cost and credits < c_cost:
		return null
	var probe := Building.new(_next_uid, kind, anchor, turn, sp)
	var pcells := probe.cells()
	if overwrite:
		var to_rm: Dictionary = {}
		for c in pcells:
			var ex := building_at(c)
			if ex != null:
				to_rm[ex.uid] = ex
		for uid_v in to_rm.keys():
			remove_building(int(uid_v), not free_cost)
	_next_uid += 1
	if not free_cost:
		credits = maxf(0.0, credits - c_cost)
	buildings.append(probe)
	_uid_to_bldg[probe.uid] = probe
	var terrain_dirty := false
	for c in pcells:
		_cell_to_bldg[c] = probe
		var t_kind := str(terrain.get(c, "sky"))
		if t_kind != "sky":
			if not free_cost:
				stone_stock = minf(storage_cap, stone_stock + (24.0 if t_kind == "meteor_rock" else 8.0))
			if minerals.has(c) and not free_cost:
				var m: Dictionary = minerals[c]
				var bonus := 28.0 if t_kind == "meteor_rock" else 15.0
				if str(m.kind) == "ice":
					water_stock = minf(storage_cap, water_stock + bonus)
				else:
					ore_stock = minf(storage_cap, ore_stock + bonus)
			if t_kind != "excavated":
				terrain[c] = "excavated"
				terrain_dirty = true
	if terrain_dirty:
		terrain_revision += 1
	var vis_r := 15 if (kind == "colony_scanner" or kind == "cosmo_sensor_array") else (9 if bool(sp.get("is_core", false)) else 5)
	reveal_circle(anchor, vis_r)
	_on_topology_changed()
	return probe

func remove_building(uid: int, refund: bool = true) -> bool:
	var target := building_by_uid(uid)
	if target == null or not can_remove_building(target):
		return false
	if refund:
		credits += float(target.spec().get("cost", 0)) * 0.85
	for c in target.cells():
		if _cell_to_bldg.get(c, null) == target:
			_cell_to_bldg.erase(c)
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

## 콜로니 건물 간 격벽(도어 없음=차단) 및 도어(통로↔구획 연결) 자동 동기화
func _rebuild_bulkheads_and_doors() -> void:
	bulkheads.clear()
	for b in buildings:
		var sp := b.spec()
		var walk_a := bool(sp.get("walkable", false))
		var cor_a := bool(sp.get("is_corridor", false))
		for c in b.cells():
			for dir in CARDINAL_AXES:
				var nb: Vector2i = c + dir
				var nb_b := building_at(nb)
				if nb_b == b:
					continue
				var ek := edge_key(c, nb)
				if bulkheads.has(ek):
					continue
				if nb_b == null:
					# 외부 노출 경계: 기밀 외곽 격벽 (에어록은 도어)
					var kind_ext := "door" if b.kind == "colony_airlock" else "firewall"
					bulkheads[ek] = {"a": c, "b": nb, "kind": kind_ext, "hp": 140.0, "max_hp": 140.0, "level": 1, "open": false, "locked": false}
				else:
					var sp_b := nb_b.spec()
					var walk_b := bool(sp_b.get("walkable", false))
					var cor_b := bool(sp_b.get("is_corridor", false))
					if walk_a and walk_b:
						if cor_a and cor_b:
							# 복도↔복도는 개방 통로 (격벽 없음!)
							continue
						if cor_a or cor_b:
							# 복도↔기능 구획은 자동 도어!
							bulkheads[ek] = {"a": c, "b": nb, "kind": "door", "hp": 110.0, "max_hp": 110.0, "level": 1, "open": true, "locked": false}
						else:
							# 기능 구획↔기능 구획 직접 경계는 도어 없는 격벽(차단)
							bulkheads[ek] = {"a": c, "b": nb, "kind": "firewall", "hp": 140.0, "max_hp": 140.0, "level": 1, "open": false, "locked": false}
					else:
						# 비통행 구조물 인접면은 도어 없는 격벽
						bulkheads[ek] = {"a": c, "b": nb, "kind": "firewall", "hp": 140.0, "max_hp": 140.0, "level": 1, "open": false, "locked": false}

## 사령부 허브 기점 BFS로 이동 가능 통로 / 접근 가능 구획 / 고립 구획 분류
func compute_walkability() -> Dictionary:
	if _walkability_rev == revision and not _walkability_cache.is_empty():
		return _walkability_cache
	var core_cells: Array[Vector2i] = []
	for b in buildings:
		if bool(b.spec().get("is_core", false)):
			for c in b.cells():
				core_cells.append(c)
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
			var nb := building_at(nxt)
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
			var nb := building_at(nxt)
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
	if origin == goal or building_at(origin) == null or building_at(goal) == null:
		return []
	var b_start := building_at(origin)
	var b_goal := building_at(goal)
	var queue: Array[Vector2i] = [origin]
	var prev: Dictionary = {origin: origin}
	var head := 0
	var max_steps := 480
	while head < queue.size() and head < max_steps:
		var cur: Vector2i = queue[head]
		head += 1
		var b_cur := building_at(cur)
		for d in CARDINAL_AXES:
			var nxt: Vector2i = cur + d
			if prev.has(nxt):
				continue
			var b_nxt := building_at(nxt)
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

## 거주민 영입 (최대 50명 엄격 제한!)
func recruit_colonist(count: int = 1, ignore_housing: bool = false) -> int:
	var added := 0
	var walk := compute_walkability()
	var spawn_pool: Array[Vector2i] = []
	for c in (walk.corridor_cells as Array):
		spawn_pool.append(c as Vector2i)
	if spawn_pool.is_empty():
		for b in buildings:
			if bool(b.spec().get("walkable", false)):
				spawn_pool.append(b.cell)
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
		var sp_cell: Vector2i = spawn_pool[(cid - 1) % spawn_pool.size()]
		colonists.append({
			"id": cid,
			"name": COLONIST_NAMES[(cid - 1) % COLONIST_NAMES.size()],
			"species": COLONIST_SPECIES[(cid - 1) % COLONIST_SPECIES.size()],
			"role": roles[(cid - 1) % roles.size()],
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
		if b.kind == "colony_flak_turret" or b.kind == "cosmo_flak" or b.kind == "cosmo_pd":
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
		# 1층 최심층(y >= 24) 지열 보너스
		if float(sp.get("geo_bonus", 0.0)) > 0.0:
			var near_geo := false
			for bc in b.cells():
				if bc.y >= 24 or (minerals.has(bc) and str(minerals[bc].kind) == "geothermal"):
					near_geo = true
					break
				for d in CARDINAL_AXES:
					var nb := bc + d
					if nb.y >= 25 or (minerals.has(nb) and str(minerals[nb].kind) == "geothermal"):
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
						if minerals.has(chk) and str(minerals[chk].kind) == "ice":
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
						if seen_m.has(mc) or not minerals.has(mc):
							continue
						seen_m[mc] = true
						if str(minerals[mc].kind) == "ice":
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
	shortage_flags["ore"] = (ore_stock < 20.0 and ore_net_rate <= 0.0)
	shortage_flags["alloy"] = (alloy_stock < 15.0 and alloy_net_rate <= 0.0)
	shortage_flags["water"] = (water_stock < 20.0 and water_net_rate <= 0.0)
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
		if b.cell.y <= SURFACE_Y + 4:
			candidates.append(b.cell)
	if not candidates.is_empty() and _hazard_rng.randf() < 0.65:
		var pick: Vector2i = candidates[_hazard_rng.randi_range(0, candidates.size() - 1)]
		return Vector2i(clampi(pick.x + _hazard_rng.randi_range(-3, 3), 4, GRID_W - 5), SURFACE_Y)
	return Vector2i(_hazard_rng.randi_range(12, GRID_W - 13), SURFACE_Y)

func _spawn_meteor(count: int = 1) -> String:
	var last_res := "iron"
	for _i in range(maxi(1, count)):
		var tgt := _pick_surface_target_cell()
		var surf_y := SURFACE_Y
		for y in range(SURFACE_Y - 2, SURFACE_Y + 6):
			var p := Vector2i(tgt.x, y)
			if str(terrain.get(p, "sky")) != "sky" or building_at(p) != null:
				surf_y = y
				break
		tgt = Vector2i(tgt.x, surf_y)
		var res_kind: String = METEOR_RESOURCES[_hazard_rng.randi_range(0, METEOR_RESOURCES.size() - 1)]
		last_res = res_kind
		var start_x := float(tgt.x) * CELL + _hazard_rng.randf_range(-260.0, 260.0)
		var start_y := -160.0 - _hazard_rng.randf_range(0.0, 140.0)
		var target_px := Vector2(tgt) * CELL
		var dir := (target_px - Vector2(start_x, start_y)).normalized()
		var spd := _hazard_rng.randf_range(145.0, 210.0)
		var mid := _next_hazard_id
		_next_hazard_id += 1
		active_meteors.append({
			"id": mid,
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
	var msg := "운석 낙하 경보! (%s + 돌 매장 예상)" % res_label
	_push_hazard_log("meteor", msg, Color("ff9e52"))
	return msg

func _spawn_wild_alien(count: int = 1) -> String:
	if buildings.is_empty():
		return ""
	var last_sp := WILD_ALIEN_SPECIES[0]
	for _i in range(maxi(1, count)):
		var b_ref: Building = buildings[_hazard_rng.randi_range(0, buildings.size() - 1)]
		var side := -1 if _hazard_rng.randf() < 0.5 else 1
		var spawn_c := Vector2i(clampi(b_ref.cell.x + side * _hazard_rng.randi_range(5, 9), 2, GRID_W - 3), clampi(b_ref.cell.y, SURFACE_Y, GRID_H - 4))
		var sp_name: String = WILD_ALIEN_SPECIES[_hazard_rng.randi_range(0, WILD_ALIEN_SPECIES.size() - 1)]
		last_sp = sp_name
		var wid := _next_hazard_id
		_next_hazard_id += 1
		wild_aliens.append({
			"id": wid,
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
	var msg := "야생 외계 생명체 출현! (%s ×%d)" % [last_sp, maxi(1, count)]
	_push_hazard_log("wild_alien", msg, Color("a6ff5e"))
	return msg

func _spawn_alien_fleet(count: int = 1) -> String:
	var last_cls := ALIEN_SHIP_CLASSES[0]
	for i in range(maxi(1, count)):
		var cls_name: String = ALIEN_SHIP_CLASSES[_hazard_rng.randi_range(0, ALIEN_SHIP_CLASSES.size() - 1)]
		last_cls = cls_name
		var aid := _next_hazard_id
		_next_hazard_id += 1
		var start_x := float(CENTER_X + (-10 if i % 2 == 0 else 10) + _hazard_rng.randi_range(-3, 3)) * CELL
		var orbit_y := float(SURFACE_Y - 4 - (i % 2)) * CELL
		alien_fleet.append({
			"id": aid,
			"name": cls_name,
			"pos": Vector2(start_x, orbit_y),
			"vx": 58.0 if (i % 2 == 0) else -58.0,
			"hp": 110.0,
			"max_hp": 110.0,
			"shield": 35.0,
			"fire_cd": 1.6 + float(i) * 0.7,
			"anim_t": float(aid) * 0.5,
		})
	var msg := "지성 외계 함대 상공 진입! (%s ×%d)" % [last_cls, maxi(1, count)]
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
		active_impacts.append({"pos": b.local_center_px(), "radius": 34.0, "color": Color("ff6e42"), "ttl": 0.65, "max_ttl": 0.65})
		remove_building(b.uid, false)

func _resolve_meteor_impact(m: Dictionary) -> void:
	meteors_landed += 1
	var tgt: Vector2i = m.target_cell
	var pos: Vector2 = m.pos
	var res_kind: String = str(m.get("payload_kind", "iron"))
	var res_amt: float = float(m.get("payload_amt", 160.0))
	var st_amt: float = float(m.get("stone_amt", 45.0))
	active_impacts.append({"pos": pos, "radius": 46.0, "color": Color("ff9a42"), "ttl": 0.85, "max_ttl": 0.85})
	# 충격 범위 내 구조물 손상 (방어막 돔 있으면 80% 흡수)
	var hit_b := building_at(tgt)
	if hit_b != null:
		_damage_building(hit_b, 55.0)
	# 지표·충돌 지점에 운석암(돌) + 랜덤 광물 자원 매장!
	for off in [Vector2i.ZERO, Vector2i.LEFT, Vector2i.RIGHT, Vector2i.DOWN]:
		var c: Vector2i = tgt + off
		if not is_in_bounds(c) or building_at(c) != null:
			continue
		if off == Vector2i.ZERO or str(terrain.get(c, "sky")) != "sky":
			terrain[c] = "meteor_rock"
			minerals[c] = {"kind": res_kind, "amount": res_amt}
	terrain_revision += 1
	reveal_circle(tgt, 4)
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

	# 2) 방공 포탑 / 방어막 돔 자동 요격 (캐시된 포탑 목록만 순회!)
	_turret_fire_cd = maxf(0.0, _turret_fire_cd - dt)
	if _turret_fire_cd <= 0.0 and power_efficiency >= 0.35 and not _turrets_cache.is_empty():
		var fired := false
		for b in _turrets_cache:
			var is_flak := (b.kind == "colony_flak_turret" or b.kind == "cosmo_flak" or b.kind == "cosmo_pd")
			var fp := b.local_center_px()
			var beam_col := Color("ffae52") if is_flak else Color("6cf2ff")
			var dmg := 34.0 if is_flak else 18.0
			# 우선순위 1: 낙하 운석
			if not active_meteors.is_empty():
				var m: Dictionary = active_meteors[0]
				m.hp = float(m.hp) - dmg
				active_beams.append({"from": fp, "to": m.pos as Vector2, "color": beam_col, "ttl": 0.32})
				fired = true
				if float(m.hp) <= 0.0:
					meteors_intercepted += 1
					stone_stock = minf(storage_cap, stone_stock + float(m.get("stone_amt", 35.0)) * 0.6)
					if str(m.get("payload_kind", "iron")) == "ice":
						water_stock = minf(storage_cap, water_stock + 26.0)
					else:
						ore_stock = minf(storage_cap, ore_stock + 32.0)
					active_impacts.append({"pos": m.pos as Vector2, "radius": 32.0, "color": Color("ffd264"), "ttl": 0.55, "max_ttl": 0.55})
					active_meteors.remove_at(0)
				continue
			# 우선순위 2: 지성 외계 함대
			if not alien_fleet.is_empty():
				var ship: Dictionary = alien_fleet[0]
				var rem_dmg := dmg
				var sh := float(ship.get("shield", 0.0))
				if sh > 0.0:
					var abs_d := minf(sh, rem_dmg)
					ship.shield = sh - abs_d
					rem_dmg -= abs_d
				ship.hp = float(ship.hp) - rem_dmg
				active_beams.append({"from": fp, "to": ship.pos as Vector2, "color": beam_col, "ttl": 0.34})
				fired = true
				if float(ship.hp) <= 0.0:
					alien_ships_defeated += 1
					credits += 140.0
					alloy_stock = minf(storage_cap, alloy_stock + 24.0)
					active_impacts.append({"pos": ship.pos as Vector2, "radius": 44.0, "color": Color("e078ff"), "ttl": 0.75, "max_ttl": 0.75})
					_push_hazard_log("alien_fleet", "외계 함선 격추! +140 CR · 합금 +24", Color("80f5ff"))
					alien_fleet.remove_at(0)
				continue
			# 우선순위 3: 야생 외계 생명체
			if not wild_aliens.is_empty() and b.kind == "colony_flak_turret":
				var wa: Dictionary = wild_aliens[0]
				wa.hp = float(wa.hp) - dmg * 0.85
				active_beams.append({"from": fp, "to": wa.pos as Vector2, "color": Color("ff9e52"), "ttl": 0.28})
				fired = true
				if float(wa.hp) <= 0.0:
					wild_aliens_defeated += 1
					credits += 55.0
					ore_stock = minf(storage_cap, ore_stock + 14.0)
					active_impacts.append({"pos": wa.pos as Vector2, "radius": 24.0, "color": Color("9dff5e"), "ttl": 0.5, "max_ttl": 0.5})
					wild_aliens.remove_at(0)
		if fired:
			_turret_fire_cd = 0.65

	# 3) 낙하 운석 이동 및 지표 충돌 처리
	for mi in range(active_meteors.size() - 1, -1, -1):
		var m: Dictionary = active_meteors[mi]
		var next_pos: Vector2 = (m.pos as Vector2) + (m.vel as Vector2) * dt
		m.pos = next_pos
		var tgt_px := Vector2(m.target_cell as Vector2i) * CELL
		if next_pos.y >= tgt_px.y - 6.0:
			_resolve_meteor_impact(m)
			active_meteors.remove_at(mi)

	# 4) 야생 외계 생명체 접근 및 구조물/거주민 습격
	for wi in range(wild_aliens.size() - 1, -1, -1):
		var wa: Dictionary = wild_aliens[wi]
		wa.anim_t = float(wa.anim_t) + dt
		wa.attack_cd = maxf(0.0, float(wa.attack_cd) - dt)
		var tgt_b := building_by_uid(int(wa.get("target_uid", -1)))
		if tgt_b == null and not buildings.is_empty():
			var best_b: Building = buildings[0]
			var best_d := INF
			for b in buildings:
				var d := (b.local_center_px() - (wa.pos as Vector2)).length()
				if d < best_d:
					best_d = d
					best_b = b
			tgt_b = best_b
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
				active_beams.append({"from": wa.pos as Vector2, "to": tpos, "color": Color("9dff5e"), "ttl": 0.22})
				# 근접 거주민의 자위 반격
				for c_dict in colonists:
					if ((c_dict.pos as Vector2) - (wa.pos as Vector2)).length() < CELL * 2.5:
						wa.hp = float(wa.hp) - 9.0
						c_dict.hp = maxf(15.0, float(c_dict.hp) - 4.0)
						break
		if float(wa.hp) <= 0.0:
			wild_aliens_defeated += 1
			credits += 55.0
			active_impacts.append({"pos": wa.pos as Vector2, "radius": 24.0, "color": Color("9dff5e"), "ttl": 0.5, "max_ttl": 0.5})
			wild_aliens.remove_at(wi)

	# 5) 지성 외계 함대 상공 기동 및 궤도 포격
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
		if float(ship.fire_cd) <= 0.0 and not buildings.is_empty():
			ship.fire_cd = 2.4
			var target_b: Building = buildings[0]
			var best_y := 999
			for b in buildings:
				if b.cell.y < best_y:
					best_y = b.cell.y
					target_b = b
			_damage_building(target_b, 20.0)
			active_beams.append({"from": sp_pos + Vector2(0.0, 12.0), "to": target_b.local_center_px(), "color": Color("e066ff"), "ttl": 0.42})
			active_impacts.append({"pos": target_b.local_center_px(), "radius": 20.0, "color": Color("e066ff"), "ttl": 0.4, "max_ttl": 0.4})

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
				active_beams.append({"from": _medbays_cache[0].local_center_px(), "to": c_dict.pos as Vector2, "color": Color("5effb8"), "ttl": 0.35})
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
		var cur_b := building_at(c_dict.cell as Vector2i)
		if cur_b == null and not work_targets.is_empty():
			var snap_c: Vector2i = work_targets[int(c_dict.id) % work_targets.size()]
			c_dict.cell = snap_c
			c_dict.pos = Vector2(snap_c) * CELL
			(c_dict.path as Array).clear()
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

	_rocket_timer -= dt
	if _rocket_timer <= 0.0:
		_rocket_timer = 6.5
		if not _launchpads_cache.is_empty() and power_efficiency > 0.4:
			active_rockets.append({"pos": _launchpads_cache[0].local_center_px() + Vector2(0.0, -24.0), "vel": Vector2(0.0, -90.0), "ttl": 2.4})

func export_snapshot() -> Dictionary:
	var b_list: Array[Dictionary] = []
	for b in buildings:
		b_list.append({"kind": b.kind, "x": b.cell.x, "y": b.cell.y, "turn": b.quarter_turn})
	return {
		"planet_seed": planet_seed,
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
		var b := Building.new(_next_uid, k, Vector2i(int(row.x), int(row.y)), int(row.get("turn", 0)), building_spec(k))
		_next_uid += 1
		buildings.append(b)
		_uid_to_bldg[b.uid] = b
		for c in b.cells():
			_cell_to_bldg[c] = b
			if str(terrain.get(c, "sky")) != "sky":
				terrain[c] = "excavated"
	credits = float(snap.get("credits", 2400.0))
	ore_stock = float(snap.get("ore_stock", 280.0))
	stone_stock = float(snap.get("stone_stock", 160.0))
	alloy_stock = float(snap.get("alloy_stock", 220.0))
	food_stock = float(snap.get("food_stock", 180.0))
	water_stock = float(snap.get("water_stock", 180.0))
	terrain_revision += 1
	_on_topology_changed()
	var want_pop := mini(MAX_POPULATION, int(snap.get("population", 8)))
	recruit_colonist(want_pop, true)
	rebuild_fog_visibility(true)

## 3종 복층(1층·2층·3층 지표면) 콜로니 프리셋 (48×30 고밀도 행성)
static func get_presets() -> Array[Dictionary]:
	return [
		{
			"id": "outpost_alpha",
			"name": "3층 지표 전초기지 (10명)",
			"desc": "3층 지표 태양광·사령부 + 2층 거주·초기 채굴 복층 구조",
			"population": 10,
		},
		{
			"id": "subterranean_megacity",
			"name": "3층 복층 메가시티 (32명)",
			"desc": "3층 지표 방공/발사대 · 2층 거주/생산 · 1층 심층 채굴/지열 완비",
			"population": 32,
		},
		{
			"id": "biosphere_50",
			"name": "완전 자급 3층 바이오돔 (50명 MAX)",
			"desc": "최대 인구 50명 수용 · 1~3층 완전 자급 · ONI 심층 광맥 탐사망",
			"population": 50,
		},
	]

func load_preset(preset_id: String) -> bool:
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

	var cx := CENTER_X  # 24
	var sy := SURFACE_Y # 8 (3층 지표면 기준)

	# === 3층 (지표면: y = 6..11) ===
	_force_add("colony_hub", Vector2i(cx - 1, sy), 0)       # 3x3 (y=8..10)
	_force_add("colony_solar", Vector2i(cx - 5, sy - 1), 0) # y=7
	_force_add("colony_solar", Vector2i(cx + 3, sy - 1), 0) # y=7
	_force_add("colony_airlock", Vector2i(cx - 2, sy + 1), 0) # y=9
	_force_add("colony_airlock", Vector2i(cx + 2, sy + 1), 0) # y=9
	for dx in [-6, -5, -4, -3, 3, 4, 5, 6]:
		_force_add("colony_corridor", Vector2i(cx + dx, sy + 1), 0) # y=9
	_force_add("colony_quarters", Vector2i(cx - 6, sy + 2), 0)    # y=10..11
	_force_add("colony_o2_gen", Vector2i(cx - 4, sy + 2), 0)      # y=10..11
	_force_add("colony_hydroponics", Vector2i(cx + 3, sy + 2), 0) # y=10..11
	_force_add("colony_water_pump", Vector2i(cx + 6, sy + 2), 0)  # y=10..11

	# === 2층 (지하 중층: y = 12..19) ===
	_force_add("colony_ladder", Vector2i(cx, sy + 3), 0) # y=11..12
	_force_add("colony_ladder", Vector2i(cx, sy + 5), 0) # y=13..14
	for dx in range(-6, 8):
		if dx != 0:
			_force_add("colony_corridor", Vector2i(cx + dx, sy + 6), 0) # y=14
	_force_add("colony_drill", Vector2i(cx - 6, sy + 7), 0)     # y=15..16
	_force_add("colony_smelter", Vector2i(cx - 3, sy + 7), 0)   # y=15..16
	_force_add("colony_warehouse", Vector2i(cx + 2, sy + 7), 0) # y=15..16
	_force_add("colony_drill", Vector2i(cx + 5, sy + 7), 0)     # y=15..16

	var target_pop := 10
	if preset_id == "subterranean_megacity" or preset_id == "biosphere_50":
		target_pop = 32
		# 3층(지표면) 확장: 궤도 발사대 · 방공 포탑 · 방어막 돔 · 통신탑 · 관측 유리 돔
		_force_add("colony_launchpad", Vector2i(cx - 9, sy - 2), 0)   # y=6..8
		_force_add("colony_flak_turret", Vector2i(cx + 7, sy - 1), 0) # y=7..8
		_force_add("colony_shield_dome", Vector2i(cx - 11, sy - 1), 0)# y=7..8
		_force_add("colony_comm_tower", Vector2i(cx + 9, sy - 1), 0)  # y=7..8
		_force_add("colony_dome_glass", Vector2i(cx - 4, sy), 0)      # y=8
		_force_add("colony_dome_glass", Vector2i(cx + 3, sy), 0)      # y=8
		for dx in [-10, -9, -8, -7, 7, 8, 9, 10]:
			_force_add("colony_corridor", Vector2i(cx + dx, sy + 1), 0) # y=9
		_force_add("colony_arcology", Vector2i(cx - 10, sy + 2), 0)     # y=10..11
		_force_add("colony_medbay", Vector2i(cx + 8, sy + 2), 0)        # y=10..11
		_force_add("colony_radiator", Vector2i(cx - 12, sy + 1), 0)     # y=9
		_force_add("colony_radiator", Vector2i(cx + 11, sy + 1), 0)     # y=9

		# 2층(지하 중층) 좌우 확장: 조립 공장 · 추가 수경농장 · 거주동 · 축전지
		for dx in [-11, -10, -9, -8, -7, 8, 9, 10, 11]:
			_force_add("colony_conveyor", Vector2i(cx + dx, sy + 6), 0) # y=14
		_force_add("colony_factory", Vector2i(cx - 11, sy + 7), 0)      # y=15..16
		_force_add("colony_arcology", Vector2i(cx + 8, sy + 7), 0)      # y=15..16
		_force_add("colony_battery", Vector2i(cx - 8, sy + 7), 0)       # y=15..16

		# === 1층 (심층 코어: y = 20..29) ===
		_force_add("colony_ladder", Vector2i(cx, sy + 7), 0)  # y=15..16
		_force_add("colony_ladder", Vector2i(cx, sy + 9), 0)  # y=17..18
		_force_add("colony_ladder", Vector2i(cx, sy + 11), 0) # y=19..20
		for dx in range(-10, 11):
			if dx != 0:
				_force_add("colony_conveyor", Vector2i(cx + dx, sy + 12), 0) # y=20 (1층 메인 데크)
		_force_add("colony_laser_miner", Vector2i(cx - 9, sy + 13), 0) # y=21..22
		_force_add("colony_reactor", Vector2i(cx - 5, sy + 13), 0)     # y=21..22
		_force_add("colony_scanner", Vector2i(cx - 3, sy + 13), 0)     # y=21..22
		_force_add("colony_o2_gen", Vector2i(cx + 2, sy + 13), 0)      # y=21..22
		_force_add("colony_hydroponics", Vector2i(cx + 5, sy + 13), 0) # y=21..22
		_force_add("colony_laser_miner", Vector2i(cx + 8, sy + 13), 0) # y=21..22

		# 1층 최심층 마그마 지열 발전 데크 (y=24..26)
		_force_add("colony_ladder", Vector2i(cx, sy + 13), 0) # y=21..22
		_force_add("colony_ladder", Vector2i(cx, sy + 15), 0) # y=23..24
		for dx in [-4, -3, -2, -1, 1, 2, 3, 4]:
			_force_add("colony_corridor", Vector2i(cx + dx, sy + 16), 0) # y=24
		_force_add("colony_geothermal", Vector2i(cx - 4, sy + 17), 0)    # y=25..26
		_force_add("colony_geothermal", Vector2i(cx + 2, sy + 17), 0)    # y=25..26

	if preset_id == "biosphere_50":
		target_pop = MAX_POPULATION
		# 50명 MAX 완전 수용을 위한 3층·2층·1층 양측 윙 확장
		for dx in [-14, -13, -12, -11, 11, 12, 13, 14]:
			_force_add("colony_corridor", Vector2i(cx + dx, sy + 1), 0) # 3층 y=9
		_force_add("colony_arcology", Vector2i(cx - 14, sy + 2), 0)     # 수용 +12
		_force_add("colony_arcology", Vector2i(cx + 11, sy + 2), 0)     # 수용 +12
		_force_add("colony_launchpad", Vector2i(cx + 12, sy - 2), 0)    # 3층 동측 발사대
		_force_add("colony_flak_turret", Vector2i(cx - 14, sy - 1), 0)  # 3층 서측 방공포탑
		for dx in [-14, -13, -12, 12, 13, 14]:
			_force_add("colony_corridor", Vector2i(cx + dx, sy + 6), 0) # 2층 y=14
		_force_add("colony_hydroponics", Vector2i(cx - 14, sy + 7), 0)
		_force_add("colony_o2_gen", Vector2i(cx + 12, sy + 7), 0)
		_force_add("colony_radiator", Vector2i(cx - 10, sy + 11), 0)    # 1층 상단 냉각
		_force_add("colony_radiator", Vector2i(cx + 9, sy + 11), 0)

	terrain_revision += 1
	_on_topology_changed()
	recruit_colonist(target_pop, true)
	rebuild_fog_visibility(true)
	return true

func _force_add(kind: String, anchor: Vector2i, turn: int) -> void:
	var b := Building.new(_next_uid, kind, anchor, turn, building_spec(kind))
	for c in b.cells():
		if not is_in_bounds(c) or _cell_to_bldg.has(c):
			return
	_next_uid += 1
	buildings.append(b)
	_uid_to_bldg[b.uid] = b
	for c in b.cells():
		_cell_to_bldg[c] = b
		if str(terrain.get(c, "sky")) != "sky":
			terrain[c] = "excavated"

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
