class_name ColonySim
extends RefCounted

## 초초초초 대형 행성 내 콜로니 건설·생존·생산·채굴 시뮬레이션 모델 (최대 인구 50명).
## 빌드 모드와 동일한 셀 풋프린트·회전·대칭·덮어쓰기·실행취소·격벽/도어·통행 그래프 규칙을 제공한다.

const BalanceData = preload("res://scripts/balance.gd")
const ShipInteriorSimScript = preload("res://scripts/ship_interior_sim.gd")

const CELL := 42.0
const GRID_W := 80
const GRID_H := 56
const SURFACE_Y := 12
const MAX_POPULATION := 50
const SAVE_PATH := "user://colony_saves.json"
const CARDINAL_AXES: Array[Vector2i] = [Vector2i.LEFT, Vector2i.RIGHT, Vector2i.UP, Vector2i.DOWN]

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

	func _init(p_uid: int, p_kind: String, p_cell: Vector2i, p_turn: int = 0) -> void:
		uid = p_uid
		kind = p_kind
		cell = p_cell
		quarter_turn = posmod(p_turn, 4)
		var sp: Dictionary = spec()
		max_hp = float(sp.get("hp", 100.0))
		hp = max_hp

	func spec() -> Dictionary:
		return BUILDINGS.get(kind, BUILDINGS["colony_corridor"])

	func cells() -> Array[Vector2i]:
		var raw: Array = spec().get("footprint", [Vector2i.ZERO])
		var out: Array[Vector2i] = []
		var t := posmod(quarter_turn, 4)
		for off_v in raw:
			var off: Vector2i = off_v
			var rot := off
			if t == 1:
				rot = Vector2i(-off.y, off.x)
			elif t == 2:
				rot = Vector2i(-off.x, -off.y)
			elif t == 3:
				rot = Vector2i(off.y, -off.x)
			out.append(cell + rot)
		return out

	func local_center_px() -> Vector2:
		var cs := cells()
		if cs.is_empty():
			return Vector2(cell) * CELL
		var min_v := Vector2(INF, INF)
		var max_v := Vector2(-INF, -INF)
		for c in cs:
			min_v.x = minf(min_v.x, float(c.x))
			min_v.y = minf(min_v.y, float(c.y))
			max_v.x = maxf(max_v.x, float(c.x))
			max_v.y = maxf(max_v.y, float(c.y))
		return ((min_v + max_v) * 0.5) * CELL

	func duplicate_building() -> Building:
		var b := Building.new(uid, kind, cell, quarter_turn)
		b.hp = hp
		b.max_hp = max_hp
		return b

# 행성 지형 및 광맥 상태
var planet_seed: int = 42077
var planet_name: String = "KEPLER-452B · 아레스 대분지"
var terrain: Dictionary = {}   # Vector2i -> String ("sky", "regolith", "basalt", "ice_aquifer", "crystal_deep", "magma_core", "excavated")
var minerals: Dictionary = {}  # Vector2i -> {"kind": "iron"|"titanium"|"ice"|"uranium"|"geothermal", "amount": float}
var buildings: Array[Building] = []
var _cell_to_bldg: Dictionary = {} # Vector2i -> Building
var _next_uid: int = 1
var revision: int = 0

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

static func building_spec(kind: String) -> Dictionary:
	return BUILDINGS.get(kind, BUILDINGS["colony_corridor"])

static func entries_for_category(cat_id: String) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	for k in BUILDINGS.keys():
		var sp: Dictionary = BUILDINGS[k]
		if cat_id.is_empty() or str(sp.get("category", "")) == cat_id:
			var row := sp.duplicate(true)
			row["kind"] = str(k)
			out.append(row)
	return out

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
			# 완만한 행성 지형 기복 (중앙 착륙 구역 x=32..48은 평탄하게 유지)
			var hill := 0
			if x < 30 or x > 50:
				hill = int(round(sin(float(x) * 0.22 + 0.7) * 1.4 + cos(float(x) * 0.09) * 0.8))
			var surf := SURFACE_Y + hill
			if y < surf:
				terrain[c] = "sky"
			elif y < surf + 6:
				terrain[c] = "regolith"
			elif y < 32:
				terrain[c] = "basalt"
			elif y < 46:
				terrain[c] = "crystal_deep"
			else:
				terrain[c] = "magma_core"

	# 얼음 대수층 · 철/티타늄 광맥 · 우라늄 크리스탈 · 지열 간헐천 클러스터 배치
	var vein_defs := [
		# 초기 착륙지 주변 보증 광맥 (즉시 채굴 가능)
		{"cx": 33, "cy": 18, "r": 3.2, "kind": "iron", "amt": 2600.0},
		{"cx": 46, "cy": 18, "r": 3.2, "kind": "ice", "amt": 2400.0},
		{"cx": 39, "cy": 24, "r": 3.5, "kind": "titanium", "amt": 3200.0},
		{"cx": 34, "cy": 33, "r": 3.4, "kind": "uranium", "amt": 2800.0},
		{"cx": 45, "cy": 34, "r": 3.4, "kind": "ice", "amt": 3000.0},
		{"cx": 40, "cy": 47, "r": 4.2, "kind": "geothermal", "amt": 99999.0},
	]
	for _i in 36:
		var rx := rng.randi_range(4, GRID_W - 5)
		var ry := rng.randi_range(SURFACE_Y + 3, GRID_H - 3)
		var mk := "iron"
		if ry >= 46:
			mk = "geothermal"
		elif ry >= 32:
			mk = "uranium" if rng.randf() < 0.55 else "titanium"
		elif ry >= 21:
			mk = "ice" if rng.randf() < 0.42 else ("titanium" if rng.randf() < 0.5 else "iron")
		vein_defs.append({
			"cx": rx, "cy": ry, "r": rng.randf_range(2.2, 4.0), "kind": mk,
			"amt": 99999.0 if mk == "geothermal" else rng.randf_range(1600.0, 3800.0),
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
				if Vector2(dx, dy).length() <= rad + rng.randf_range(-0.35, 0.35):
					minerals[p] = {"kind": str(vd.kind), "amount": float(vd.amt)}
					if str(vd.kind) == "ice" and str(terrain[p]) != "magma_core":
						terrain[p] = "ice_aquifer"

func is_in_bounds(c: Vector2i) -> bool:
	return c.x >= 0 and c.x < GRID_W and c.y >= 0 and c.y < GRID_H

func building_at(c: Vector2i) -> Building:
	return _cell_to_bldg.get(c, null)

func building_by_uid(uid: int) -> Building:
	for b in buildings:
		if b.uid == uid:
			return b
	return null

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
	if not BUILDINGS.has(kind):
		return false
	var probe := Building.new(0, kind, anchor, turn)
	var pcells := probe.cells()
	var sp := probe.spec()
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
			# 지표면 착륙층(SURFACE_Y - 1 .. SURFACE_Y + 1)은 독립 지표 설치도 허용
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
	var probe := Building.new(_next_uid, kind, anchor, turn)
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
	for c in pcells:
		_cell_to_bldg[c] = probe
		var t_kind := str(terrain.get(c, "sky"))
		if t_kind != "sky":
			# 지하/운석암 굴착 시 돌 + 광석/얼음 즉시 채굴 보너스!
			if not free_cost:
				stone_stock = minf(storage_cap, stone_stock + (24.0 if t_kind == "meteor_rock" else 8.0))
			if minerals.has(c) and not free_cost:
				var m: Dictionary = minerals[c]
				var bonus := 28.0 if t_kind == "meteor_rock" else 15.0
				if str(m.kind) == "ice":
					water_stock = minf(storage_cap, water_stock + bonus)
				else:
					ore_stock = minf(storage_cap, ore_stock + bonus)
			terrain[c] = "excavated"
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
	buildings.erase(target)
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

func _recompute_economy_rates() -> void:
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

	for b in buildings:
		var sp := b.spec()
		mine_mult += float(sp.get("mine_mult_bonus", 0.0))

	for b in buildings:
		var sp := b.spec()
		var pw := float(sp.get("power", 0.0))
		if pw > 0.0:
			p_sup += pw
		elif pw < 0.0:
			p_dem += -pw
		# 지열 보너스 (심층 마그마 인접)
		if float(sp.get("geo_bonus", 0.0)) > 0.0:
			var near_geo := false
			for bc in b.cells():
				if bc.y >= 44 or (minerals.has(bc) and str(minerals[bc].kind) == "geothermal"):
					near_geo = true
					break
				for d in CARDINAL_AXES:
					var nb := bc + d
					if nb.y >= 45 or (minerals.has(nb) and str(minerals[nb].kind) == "geothermal"):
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
		var start_x := float(39 + (-14 if i % 2 == 0 else 14) + _hazard_rng.randi_range(-4, 4)) * CELL
		var orbit_y := float(SURFACE_Y - 5 - (i % 3)) * CELL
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
	for b in buildings:
		if b.kind == "colony_shield_dome" and power_efficiency >= 0.4:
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

	# 2) 방공 포탑 / 방어막 돔 자동 요격 (운석 → 외계 함대 → 야생 외계 생명체)
	_turret_fire_cd = maxf(0.0, _turret_fire_cd - dt)
	if _turret_fire_cd <= 0.0 and power_efficiency >= 0.35:
		var fired := false
		for b in buildings:
			if b.kind != "colony_flak_turret" and b.kind != "colony_shield_dome":
				continue
			var fp := b.local_center_px()
			var beam_col := Color("ffae52") if b.kind == "colony_flak_turret" else Color("6cf2ff")
			var dmg := 34.0 if b.kind == "colony_flak_turret" else 18.0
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
		if sp_pos.x < 14.0 * CELL:
			ship.vx = absf(float(ship.vx))
		elif sp_pos.x > float(GRID_W - 14) * CELL:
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

	# 6) 질병 진행·전파 및 의무동 자동 치료
	var medbays: Array[Building] = []
	for b in buildings:
		if b.kind == "colony_medbay" and power_efficiency >= 0.35:
			medbays.append(b)
	_medbay_cure_cd = maxf(0.0, _medbay_cure_cd - dt)
	var can_cure := not medbays.is_empty() and _medbay_cure_cd <= 0.0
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
				active_beams.append({"from": medbays[0].local_center_px(), "to": c_dict.pos as Vector2, "color": Color("5effb8"), "ttl": 0.35})
				cured_this_tick = true
				if float(c_dict.disease_progress) <= 0.0:
					c_dict.infected = false
					c_dict.disease_name = ""
					c_dict.disease_progress = 0.0
					c_dict.immune_timer = 45.0
					diseases_cured += 1
					_push_hazard_log("disease", "%s 질병 완치! (의무동 치료)" % str(c_dict.name), Color("66ffbc"))
		else:
			# 건강 시 의무동/정상 상태면 체력 회복
			var heal_rate := 2.5 if not medbays.is_empty() else 0.8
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

	# 2) 거주민(최대 50명) 자율 이동 및 작업 시뮬레이션
	var work_targets: Array[Vector2i] = []
	var walk := compute_walkability()
	for rc in (walk.reachable_room_cells as Array):
		work_targets.append(rc as Vector2i)
	for cc in (walk.corridor_cells as Array):
		work_targets.append(cc as Vector2i)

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
		for b in buildings:
			if b.kind == "colony_launchpad" and power_efficiency > 0.4:
				active_rockets.append({"pos": b.local_center_px() + Vector2(0.0, -24.0), "vel": Vector2(0.0, -90.0), "ttl": 2.4})
				break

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
	colonists.clear()
	clear_hazards()
	_next_uid = 1
	_next_colonist_id = 1
	for row_v in (snap.get("buildings", []) as Array):
		var row: Dictionary = row_v
		var b := Building.new(_next_uid, str(row.kind), Vector2i(int(row.x), int(row.y)), int(row.get("turn", 0)))
		_next_uid += 1
		buildings.append(b)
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
	_on_topology_changed()
	var want_pop := mini(MAX_POPULATION, int(snap.get("population", 8)))
	recruit_colonist(want_pop, true)

## 3종 대형 콜로니 프리셋 (초기 전초기지 10명 / 심층 채굴 메가시티 32명 / 완전 자급 바이오돔 50명)
static func get_presets() -> Array[Dictionary]:
	return [
		{
			"id": "outpost_alpha",
			"name": "초기 착륙 전초기지 (10명)",
			"desc": "지표 태양광·사령부·수직 리프트·초기 철/빙하 채굴망",
			"population": 10,
		},
		{
			"id": "subterranean_megacity",
			"name": "심층 채굴 메가시티 (32명)",
			"desc": "지표 발사대부터 40층 심층 지열·레이저 채굴까지 다층 거대 콜로니",
			"population": 32,
		},
		{
			"id": "biosphere_50",
			"name": "완전 자급 바이오돔 (50명 MAX)",
			"desc": "최대 인구 50명 수용 · 식량/산소/전력 흑자 · 궤도 방공망 완비",
			"population": 50,
		},
	]

func load_preset(preset_id: String) -> bool:
	generate_planet(planet_seed)
	buildings.clear()
	_cell_to_bldg.clear()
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

	var cx := 39
	var sy := SURFACE_Y

	# 공통 핵심 사령부 & 지표 태양광/에어록
	_force_add("colony_hub", Vector2i(cx - 1, sy), 0)
	_force_add("colony_solar", Vector2i(cx - 5, sy - 1), 0)
	_force_add("colony_solar", Vector2i(cx + 3, sy - 1), 0)
	_force_add("colony_airlock", Vector2i(cx - 2, sy + 1), 0)
	_force_add("colony_airlock", Vector2i(cx + 2, sy + 1), 0)

	# 1층 거주·생존 윙 (y = sy+1..sy+2)
	for dx in [-6, -5, -4, -3, 3, 4, 5, 6]:
		_force_add("colony_corridor", Vector2i(cx + dx, sy + 1), 0)
	_force_add("colony_quarters", Vector2i(cx - 6, sy + 2), 0)
	_force_add("colony_o2_gen", Vector2i(cx - 4, sy + 2), 0)
	_force_add("colony_hydroponics", Vector2i(cx + 3, sy + 2), 0)
	_force_add("colony_water_pump", Vector2i(cx + 6, sy + 2), 0)

	# 중앙 수직 리프트 갱도 (지하 1~2층)
	for dy in range(3, 9, 2):
		_force_add("colony_ladder", Vector2i(cx, sy + dy), 0)
	for dx in range(-6, 8):
		if dx != 0:
			_force_add("colony_corridor", Vector2i(cx + dx, sy + 6), 0)
	_force_add("colony_drill", Vector2i(cx - 6, sy + 7), 0)
	_force_add("colony_smelter", Vector2i(cx - 3, sy + 7), 0)
	_force_add("colony_warehouse", Vector2i(cx + 2, sy + 7), 0)
	_force_add("colony_drill", Vector2i(cx + 5, sy + 7), 0)

	var target_pop := 10
	if preset_id == "subterranean_megacity" or preset_id == "biosphere_50":
		target_pop = 32
		# 지표 방공 포탑 · 궤도 화물 발사대 · 관측 돔 · 통신탑
		_force_add("colony_launchpad", Vector2i(cx - 9, sy - 2), 0)
		_force_add("colony_flak_turret", Vector2i(cx + 7, sy - 1), 0)
		_force_add("colony_shield_dome", Vector2i(cx - 11, sy - 1), 0)
		_force_add("colony_comm_tower", Vector2i(cx + 9, sy - 1), 0)
		_force_add("colony_dome_glass", Vector2i(cx - 4, sy), 0)
		_force_add("colony_dome_glass", Vector2i(cx + 3, sy), 0)

		# 좌우 확장 거주동 & 의무실 & 배터리
		for dx in [-10, -9, -8, -7, 7, 8, 9, 10]:
			_force_add("colony_corridor", Vector2i(cx + dx, sy + 1), 0)
		_force_add("colony_arcology", Vector2i(cx - 10, sy + 2), 0)
		_force_add("colony_medbay", Vector2i(cx + 8, sy + 2), 0)
		_force_add("colony_radiator", Vector2i(cx - 12, sy + 1), 0)
		_force_add("colony_radiator", Vector2i(cx + 11, sy + 1), 0)

		# 3층 생산·수경·원자로 덱 (y = sy+11)
		for dy in range(9, 17, 2):
			_force_add("colony_ladder", Vector2i(cx, sy + dy), 0)
		for dx in range(-10, 11):
			if dx != 0:
				_force_add("colony_conveyor", Vector2i(cx + dx, sy + 12), 0)
		_force_add("colony_factory", Vector2i(cx - 9, sy + 13), 0)
		_force_add("colony_hydroponics", Vector2i(cx - 5, sy + 13), 0)
		_force_add("colony_reactor", Vector2i(cx + 2, sy + 13), 0)
		_force_add("colony_battery", Vector2i(cx + 5, sy + 13), 0)
		_force_add("colony_arcology", Vector2i(cx + 8, sy + 13), 0)

		# 4층 심층 채굴 덱 (y = sy+18)
		for dy in range(17, 25, 2):
			_force_add("colony_ladder", Vector2i(cx, sy + dy), 0)
		for dx in range(-8, 9):
			if dx != 0:
				_force_add("colony_corridor", Vector2i(cx + dx, sy + 19), 0)
		_force_add("colony_laser_miner", Vector2i(cx - 7, sy + 20), 0)
		_force_add("colony_scanner", Vector2i(cx - 3, sy + 20), 0)
		_force_add("colony_o2_gen", Vector2i(cx + 2, sy + 20), 0)
		_force_add("colony_laser_miner", Vector2i(cx + 5, sy + 20), 0)

		# 최심층 지열 발전 샤프트 (y = sy+25..34 -> 마그마층 직결!)
		for dy in range(25, 35, 2):
			_force_add("colony_ladder", Vector2i(cx, sy + dy), 0)
		for dx in [-4, -3, -2, -1, 1, 2, 3, 4]:
			_force_add("colony_corridor", Vector2i(cx + dx, sy + 34), 0)
		_force_add("colony_geothermal", Vector2i(cx - 4, sy + 35), 0)
		_force_add("colony_geothermal", Vector2i(cx + 2, sy + 35), 0)

	if preset_id == "biosphere_50":
		target_pop = MAX_POPULATION
		# 50명 완전 수용을 위한 추가 거주동·농장·산소·방공 확장
		for dx in [-14, -13, -12, -11, 11, 12, 13, 14]:
			_force_add("colony_corridor", Vector2i(cx + dx, sy + 6), 0)
		_force_add("colony_arcology", Vector2i(cx - 14, sy + 7), 0)
		_force_add("colony_arcology", Vector2i(cx + 11, sy + 7), 0)
		_force_add("colony_hydroponics", Vector2i(cx - 10, sy + 7), 0)
		_force_add("colony_o2_gen", Vector2i(cx + 8, sy + 7), 0)
		_force_add("colony_launchpad", Vector2i(cx + 12, sy - 2), 0)
		_force_add("colony_flak_turret", Vector2i(cx - 14, sy - 1), 0)
		_force_add("colony_reactor", Vector2i(cx - 13, sy + 13), 0)
		_force_add("colony_radiator", Vector2i(cx - 10, sy + 11), 0)
		_force_add("colony_radiator", Vector2i(cx + 9, sy + 11), 0)

	_on_topology_changed()
	recruit_colonist(target_pop, true)
	return true

func _force_add(kind: String, anchor: Vector2i, turn: int) -> void:
	var b := Building.new(_next_uid, kind, anchor, turn)
	for c in b.cells():
		if not is_in_bounds(c) or _cell_to_bldg.has(c):
			return
	_next_uid += 1
	buildings.append(b)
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
