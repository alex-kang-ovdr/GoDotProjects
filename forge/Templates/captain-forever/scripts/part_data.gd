class_name PartData
extends RefCounted

const BalanceData = preload("res://scripts/balance.gd")

const SOLID_HULL_KINDS := [
	"armor", "cosmo_armor", "cosmo_armor_2x1", "cosmo_armor_wedge", "cosmo_structure",
	"wedge", "wedge_long", "block", "beam2", "beam3", "beam4", "plate4", "scrap",
]

## 멀티셀 파트 내부의 승조원 이동 불가 서브셀(로컬 무회전 footprint 기준, +X = 정면/함수)
## - 2x1/2x2 무장: 전방 포신·발사체 사출부(+X)는 이동 불가, 후방 장전·조종부(0,y)만 이동 가능
## - 2x1/2x2 추진기: 후방 배기 노즐(0,y)은 이동 불가, 전방 구동부(+X)만 이동 가능
## - 방어막/방열기: 전방 투사기·방열판(+X)은 이동 불가, 후방 제어부(0,y)만 이동 가능
const PART_BLOCKED_LOCAL_CELLS := {
	"cosmo_heavy_laser": [Vector2i(1, 0)],
	"cosmo_disruptor": [Vector2i(1, 0)],
	"cosmo_ion_beam": [Vector2i(1, 0)],
	"cosmo_cannon_med": [Vector2i(1, 0)],
	"machine_gun": [Vector2i(1, 0)],
	"cosmo_chaingun": [Vector2i(1, 0)],
	"cosmo_flak": [Vector2i(1, 0)],
	"cosmo_mining_laser": [Vector2i(1, 0)],
	"mini_missile_launcher": [Vector2i(1, 0)],
	"missile_launcher": [Vector2i(1, 0), Vector2i(1, 1)],
	"railgun": [Vector2i(1, 0), Vector2i(1, 1)],
	"cosmo_railgun_accelerator": [Vector2i(1, 0), Vector2i(1, 1)],
	"cosmo_railgun_loader": [Vector2i(1, 0), Vector2i(1, 1)],
	"cosmo_cannon_large": [Vector2i(1, 0), Vector2i(1, 1)],
	"cosmo_cannon_deck": [Vector2i(1, 0), Vector2i(1, 1)],
	"cosmo_resonance_turret": [Vector2i(1, 0), Vector2i(1, 1)],
	"cosmo_tractor_beam": [Vector2i(1, 0), Vector2i(1, 1)],
	"cosmo_thruster_med": [Vector2i(0, 0)],
	"cosmo_thruster_boost": [Vector2i(0, 0)],
	"cosmo_thruster_large": [Vector2i(0, 0), Vector2i(0, 1)],
	"cosmo_shield_small": [Vector2i(1, 0)],
	"cosmo_shield_large": [Vector2i(1, 0), Vector2i(1, 1)],
	"cosmo_radiator": [Vector2i(1, 0)],
}

var uid: int
var kind: String:
	set(value):
		var norm := BalanceData.normalize_kind(value)
		if kind != norm:
			kind = norm
			_spec_cached = false
			_geom_dirty = true
var cell: Vector2i:
	set(value):
		if cell != value:
			cell = value
			_geom_dirty = true
var quarter_turn: int = 0:
	set(value):
		var norm := posmod(value, 4)
		if quarter_turn != norm:
			quarter_turn = norm
			_geom_dirty = true
var hp: float
var max_hp: float
var ammo: int = 0
var capacity: int = 0

var _spec_cache: Dictionary = {}
var _spec_cached := false
var actuator_kind: String = ""
var nominal_force: float = 0.0
var _geom_dirty := true
var _cells_cache: Array[Vector2i] = []
var _blocked_cells_cache: Array[Vector2i] = []
var _blocked_cells_set: Dictionary = {}
var _local_center_px := Vector2.ZERO
var _cell_bounds_rect := Rect2()

func _init(next_uid: int, type: String, at: Vector2i, turns: int = 0) -> void:
	uid = next_uid
	kind = type
	cell = at
	quarter_turn = posmod(turns, 4)
	_geom_dirty = true
	var module_data := spec()
	hp = float(module_data.hp)
	max_hp = hp
	ammo = int(module_data.get("ammo", 0))
	capacity = int(module_data.get("capacity", 0))

func spec() -> Dictionary:
	if not _spec_cached:
		_spec_cache = BalanceData.module_spec(kind)
		actuator_kind = str(_spec_cache.get("actuator", ""))
		nominal_force = maxf(float(_spec_cache.get("force", 0.0)), 0.0)
		_spec_cached = true
	return _spec_cache

func _ensure_geom() -> void:
	if not _geom_dirty:
		return
	_geom_dirty = false
	_cells_cache.clear()
	_blocked_cells_cache.clear()
	_blocked_cells_set.clear()
	var footprint: Array = spec().get("footprint", [Vector2i.ZERO])
	var sum_px := Vector2.ZERO
	var min_x := 999999
	var max_x := -999999
	var min_y := 999999
	var max_y := -999999
	for source: Vector2i in footprint:
		var p := source
		for _ignored in quarter_turn:
			p = Vector2i(-p.y, p.x)
		var world_c: Vector2i = cell + p
		_cells_cache.append(world_c)
		sum_px += Vector2(world_c) * BalanceData.CELL
		min_x = mini(min_x, world_c.x)
		max_x = maxi(max_x, world_c.x)
		min_y = mini(min_y, world_c.y)
		max_y = maxi(max_y, world_c.y)
	if kind in SOLID_HULL_KINDS:
		for wc in _cells_cache:
			_blocked_cells_cache.append(wc)
			_blocked_cells_set[wc] = true
	elif PART_BLOCKED_LOCAL_CELLS.has(kind):
		var local_blocked: Array = PART_BLOCKED_LOCAL_CELLS[kind]
		for bsrc_v in local_blocked:
			var bp: Vector2i = bsrc_v
			for _ignored_b in quarter_turn:
				bp = Vector2i(-bp.y, bp.x)
			var bwc: Vector2i = cell + bp
			if not _blocked_cells_set.has(bwc):
				_blocked_cells_cache.append(bwc)
				_blocked_cells_set[bwc] = true
	_local_center_px = sum_px / maxf(float(_cells_cache.size()), 1.0)
	if _cells_cache.is_empty():
		_cell_bounds_rect = Rect2(Vector2(float(cell.x) - 0.5, float(cell.y) - 0.5) * BalanceData.CELL, Vector2.ONE * BalanceData.CELL)
	else:
		_cell_bounds_rect = Rect2(
			Vector2(float(min_x) - 0.5, float(min_y) - 0.5) * BalanceData.CELL,
			Vector2(float(max_x - min_x + 1), float(max_y - min_y + 1)) * BalanceData.CELL
		)

func cells() -> Array[Vector2i]:
	_ensure_geom()
	return _cells_cache

func blocked_cells() -> Array[Vector2i]:
	_ensure_geom()
	return _blocked_cells_cache

func is_cell_walkable(at_cell: Vector2i) -> bool:
	_ensure_geom()
	return not _blocked_cells_set.has(at_cell)

func has_internal_blocked_cells() -> bool:
	_ensure_geom()
	return not _blocked_cells_cache.is_empty() and _blocked_cells_cache.size() < _cells_cache.size()

func local_center_px() -> Vector2:
	_ensure_geom()
	return _local_center_px

func cell_bounds_rect() -> Rect2:
	_ensure_geom()
	return _cell_bounds_rect

func is_destroyed() -> bool:
	return hp <= 0.0

func duplicate_part() -> PartData:
	var copy := PartData.new(uid, kind, cell, quarter_turn)
	copy.hp = hp
	copy.max_hp = max_hp
	copy.ammo = ammo
	copy.capacity = capacity
	return copy
