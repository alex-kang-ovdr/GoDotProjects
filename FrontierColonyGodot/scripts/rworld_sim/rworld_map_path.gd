class_name RWorldMap
extends RefCounted

## Reproduces Verse.Map grids (Terrain, Edifice, Roof, Glow, Fog, Regions),
## RimWorld.Building_Door open ticks, and Verse.PathFinder 8-way A* (13 cardinal / 18 diagonal).

const DEFAULT_MOVE_TICKS_CARDINAL := 13
const DEFAULT_MOVE_TICKS_DIAGONAL := 18
const FRIENDLY_DOOR_AUTO_CLOSE_TICKS := 120

const DIRS_4: Array[Vector2i] = [Vector2i(0, -1), Vector2i(1, 0), Vector2i(0, 1), Vector2i(-1, 0)]
const DIRS_8: Array[Vector2i] = [
	Vector2i(0, -1), Vector2i(1, 0), Vector2i(0, 1), Vector2i(-1, 0),
	Vector2i(1, -1), Vector2i(1, 1), Vector2i(-1, 1), Vector2i(-1, -1),
]

var width: int = 48
var height: int = 32
var biome_def_name: String = "TemperateForest"
var db: DefsDatabase

var terrain_grid: PackedStringArray = PackedStringArray()
var roof_grid: PackedStringArray = PackedStringArray()   # "", "RoofConstructed", "RoofRockThin", "RoofRockThick"
var glow_grid: PackedFloat32Array = PackedFloat32Array()
var temp_grid: PackedFloat32Array = PackedFloat32Array()
var room_id_grid: PackedInt32Array = PackedInt32Array()
var zone_grid: PackedStringArray = PackedStringArray()   # "", "stockpile", "growing"
var fire_grid: Dictionary = {}                           # idx -> {size, ticks_since_spawn, fuel}
var buildings: Dictionary = {}                           # idx -> building dict
var blueprints: Dictionary = {}                          # idx -> blueprint/frame dict
var plants: Dictionary = {}                              # idx -> plant dict
var items_by_cell: Dictionary = {}                       # idx -> Array[Dictionary]
var designations: Dictionary = {}                        # idx -> String ("Mine","CutPlant","HarvestPlant","Haul","Deconstruct")
var filth_grid: Dictionary = {}                          # idx -> {kind, count, variant}

var _terrain_cache: Dictionary = {}


func _init(p_db: DefsDatabase, p_w: int = 48, p_h: int = 32, p_biome: String = "TemperateForest") -> void:
	db = p_db
	width = p_w
	height = p_h
	biome_def_name = p_biome
	var n := width * height
	terrain_grid.resize(n)
	roof_grid.resize(n)
	glow_grid.resize(n)
	temp_grid.resize(n)
	room_id_grid.resize(n)
	zone_grid.resize(n)
	for i in range(n):
		terrain_grid[i] = "Soil"
		roof_grid[i] = ""
		glow_grid[i] = 1.0
		temp_grid[i] = 21.0
		room_id_grid[i] = -1
		zone_grid[i] = ""


func in_bounds(c: Vector2i) -> bool:
	return c.x >= 0 and c.y >= 0 and c.x < width and c.y < height


func idx(c: Vector2i) -> int:
	return c.y * width + c.x


func cell_from_idx(i: int) -> Vector2i:
	return Vector2i(i % width, int(i / width))


func get_terrain_def(t_name: String) -> Dictionary:
	if not _terrain_cache.has(t_name):
		_terrain_cache[t_name] = db.get_def("TerrainDef", t_name)
	return _terrain_cache[t_name]


func fertility_at(c: Vector2i) -> float:
	if not in_bounds(c):
		return 0.0
	var ci := idx(c)
	if buildings.has(ci):
		var b: Dictionary = buildings[ci]
		if str(b.get("defName", "")) == "HydroponicsBasin":
			return 2.80 if bool(b.get("powered", false)) else 0.0
	var td := get_terrain_def(terrain_grid[ci])
	return float(td.get("fertility", 0.0))


func is_roofed(c: Vector2i) -> bool:
	return in_bounds(c) and not roof_grid[idx(c)].is_empty()


func is_passable(c: Vector2i, allow_doors: bool = true) -> bool:
	if not in_bounds(c):
		return false
	var i := idx(c)
	var t_name := terrain_grid[i]
	if t_name != "Bridge":
		var td := get_terrain_def(t_name)
		if str(td.get("passability", "")) == "Impassable":
			return false
	if buildings.has(i):
		var b: Dictionary = buildings[i]
		var bdef := db.get_def("ThingDef", str(b.get("defName", "")))
		var b_props: Dictionary = bdef.get("building", {}) if bdef.get("building") is Dictionary else {}
		if str(bdef.get("thingClass", "")).contains("Door") or b_props.get("isDoor", false) or str(b.get("defName", "")).contains("Door"):
			return allow_doors or bool(b.get("open", false))
		if str(bdef.get("passability", "")) == "Impassable":
			return false
	return true


func cell_path_cost(c: Vector2i, avoid_fire: bool = true) -> int:
	var i := idx(c)
	var t_name := terrain_grid[i]
	var cost := 0 if t_name == "Bridge" else int(get_terrain_def(t_name).get("pathCost", 0))
	if buildings.has(i):
		var b: Dictionary = buildings[i]
		var bdef := db.get_def("ThingDef", str(b.get("defName", "")))
		cost += int(bdef.get("pathCost", 0))
		if str(b.get("defName", "")).contains("Door") and not bool(b.get("open", false)):
			cost += door_ticks_to_open(b)
	if avoid_fire and fire_grid.has(i):
		cost += 1000
	return cost


func door_ticks_to_open(door: Dictionary) -> int:
	# Exact formula from RimWorld.Building_Door.TicksToOpenNow
	var bdef := db.get_def("ThingDef", str(door.get("defName", "Door")))
	var b_props: Dictionary = bdef.get("building", {}) if bdef.get("building") is Dictionary else {}
	var stats := RWorldStats.new(db)
	var open_speed := maxf(stats.get_thing_stat(str(door.get("defName", "Door")), "DoorOpenSpeed", str(door.get("stuff", "WoodLog"))), 0.1)
	var base_ticks := 45.0 / open_speed
	if bool(door.get("powered", false)):
		return int(round(base_ticks * 0.25 * float(b_props.get("poweredDoorOpenSpeedFactor", 1.0))))
	return int(round(base_ticks * float(b_props.get("unpoweredDoorOpenSpeedFactor", 1.0))))


func update_glow_grid(sky_glow: float) -> void:
	var n := width * height
	for i in range(n):
		glow_grid[i] = 0.0 if not roof_grid[i].is_empty() else sky_glow
	# Add artificial light from powered/fueled glower buildings (CompProperties_Glower + SunLamp 100% overlight + GlowPod bioluminescence)
	for bi in buildings.keys():
		var b: Dictionary = buildings[bi]
		var bdn := str(b.get("defName", ""))
		var active := bool(b.get("powered", false)) or float(b.get("fuel", 0.0)) > 0.0 or bdn == "GlowPod" or bdn == "Hive"
		if not active:
			continue
		var bdef := db.get_def("ThingDef", bdn)
		var radius := 5.8 if bdn == "SunLamp" else (4.5 if (bdn == "GlowPod" or bdn == "Hive") else _glower_radius(bdef))
		if radius <= 0.0:
			continue
		var origin := cell_from_idx(int(bi))
		var r_int := int(ceil(radius))
		for dy in range(-r_int, r_int + 1):
			for dx in range(-r_int, r_int + 1):
				var cc := Vector2i(origin.x + dx, origin.y + dy)
				if not in_bounds(cc):
					continue
				var d := Vector2(dx, dy).length()
				if d <= radius:
					var g := 1.0 if (bdn == "SunLamp" and d <= 5.4) else clampf((1.0 - d / radius) * 0.50, 0.0, 0.50)
					var ci := idx(cc)
					if g > glow_grid[ci]:
						glow_grid[ci] = g


func _glower_radius(bdef: Dictionary) -> float:
	var comps: Variant = bdef.get("comps")
	if comps is Array:
		for c in comps:
			if c is Dictionary and "Glower" in str(c.get("_class", "")):
				return float(c.get("glowRadius", 0.0))
	return 0.0


func find_path(start: Vector2i, goal: Vector2i, adjacent: bool = false, allow_doors: bool = true, avoid_fire: bool = true) -> Array[Vector2i]:
	# 8-way A* reproducing Verse.PathFinder cardinal=13, diagonal=18 + corner-cutting prevention
	if not in_bounds(start) or not in_bounds(goal):
		return []
	var goals: Dictionary = {}
	if adjacent:
		for d in DIRS_4:
			var nb: Vector2i = goal + d
			if is_passable(nb, allow_doors):
				goals[idx(nb)] = true
	else:
		if is_passable(goal, allow_doors):
			goals[idx(goal)] = true
	if goals.is_empty():
		return []
	var start_i := idx(start)
	if goals.has(start_i):
		return []

	var n := width * height
	var g_score := PackedInt32Array()
	var parent := PackedInt32Array()
	var closed := PackedByteArray()
	g_score.resize(n)
	parent.resize(n)
	closed.resize(n)
	g_score.fill(0x3FFFFFFF)
	parent.fill(-1)
	g_score[start_i] = 0

	# Simple binary min-heap of [f_score, cell_idx]
	var heap: Array = [[_heuristic(start, goal), start_i]]
	var found := -1

	while not heap.is_empty():
		var top: Array = _heap_pop(heap)
		var cur_i: int = top[1]
		if closed[cur_i] == 1:
			continue
		closed[cur_i] = 1
		if goals.has(cur_i):
			found = cur_i
			break
		var cur := cell_from_idx(cur_i)
		var cur_g := g_score[cur_i]

		for d: Vector2i in DIRS_8:
			var nx: int = cur.x + d.x
			var ny: int = cur.y + d.y
			var nb := Vector2i(nx, ny)
			if not is_passable(nb, allow_doors):
				continue
			var is_diag: bool = (d.x != 0 and d.y != 0)
			if is_diag:
				# Prevent diagonal corner cutting past impassable walls
				if not is_passable(Vector2i(cur.x + d.x, cur.y), allow_doors) or not is_passable(Vector2i(cur.x, cur.y + d.y), allow_doors):
					continue
			var nb_i: int = ny * width + nx
			if closed[nb_i] == 1:
				continue
			var move_ticks := DEFAULT_MOVE_TICKS_DIAGONAL if is_diag else DEFAULT_MOVE_TICKS_CARDINAL
			var tentative := cur_g + move_ticks + cell_path_cost(nb, avoid_fire)
			if tentative < g_score[nb_i]:
				g_score[nb_i] = tentative
				parent[nb_i] = cur_i
				_heap_push(heap, [tentative + _heuristic(nb, goal), nb_i])

	if found == -1:
		return []
	var rev: Array[Vector2i] = []
	var k := found
	while k != -1 and k != start_i:
		rev.append(cell_from_idx(k))
		k = parent[k]
	rev.reverse()
	return rev


func _heuristic(a: Vector2i, b: Vector2i) -> int:
	var dx := absi(a.x - b.x)
	var dy := absi(a.y - b.y)
	var diag := mini(dx, dy)
	var straight := maxi(dx, dy) - diag
	return diag * DEFAULT_MOVE_TICKS_DIAGONAL + straight * DEFAULT_MOVE_TICKS_CARDINAL


func _heap_push(heap: Array, item: Array) -> void:
	heap.append(item)
	var i := heap.size() - 1
	while i > 0:
		var p := int((i - 1) / 2)
		if heap[i][0] < heap[p][0]:
			var tmp = heap[p]
			heap[p] = heap[i]
			heap[i] = tmp
			i = p
		else:
			break


func _heap_pop(heap: Array) -> Array:
	var top: Array = heap[0]
	var last: Array = heap.pop_back()
	if not heap.is_empty():
		heap[0] = last
		var i := 0
		var sz := heap.size()
		while true:
			var l := 2 * i + 1
			var r := 2 * i + 2
			var smallest := i
			if l < sz and heap[l][0] < heap[smallest][0]:
				smallest = l
			if r < sz and heap[r][0] < heap[smallest][0]:
				smallest = r
			if smallest != i:
				var tmp = heap[i]
				heap[i] = heap[smallest]
				heap[smallest] = tmp
				i = smallest
			else:
				break
	return top


func add_item_at(c: Vector2i, item: Dictionary) -> void:
	if not in_bounds(c):
		return
	var ci := idx(c)
	if not items_by_cell.has(ci):
		items_by_cell[ci] = []
	var stack_limit := int(db.get_def("ThingDef", str(item.get("defName", ""))).get("stackLimit", 75))
	for existing in items_by_cell[ci]:
		if existing.get("defName") == item.get("defName") and existing.get("stuff", "") == item.get("stuff", "") and existing.get("quality", "Normal") == item.get("quality", "Normal"):
			var can_add := mini(int(item.get("count", 1)), stack_limit - int(existing.get("count", 0)))
			if can_add > 0:
				existing["count"] = int(existing["count"]) + can_add
				item["count"] = int(item.get("count", 1)) - can_add
				if item["count"] <= 0:
					return
	if int(item.get("count", 0)) > 0:
		items_by_cell[ci].append(item)


func count_item_everywhere(def_name: String) -> int:
	var total := 0
	for arr in items_by_cell.values():
		for it in arr:
			if it.get("defName") == def_name:
				total += int(it.get("count", 0))
	return total


func consume_items(def_name: String, amount: int) -> int:
	var remaining := amount
	for ci in items_by_cell.keys():
		var arr: Array = items_by_cell[ci]
		var i := arr.size() - 1
		while i >= 0 and remaining > 0:
			var it: Dictionary = arr[i]
			if it.get("defName") == def_name:
				var take := mini(int(it.get("count", 0)), remaining)
				it["count"] = int(it["count"]) - take
				remaining -= take
				if int(it["count"]) <= 0:
					arr.remove_at(i)
			i -= 1
		if arr.is_empty():
			items_by_cell.erase(ci)
		if remaining <= 0:
			break
	return amount - remaining


func add_filth(c: Vector2i, kind: String = "blood") -> void:
	if not in_bounds(c):
		return
	var ci := idx(c)
	if filth_grid.has(ci):
		filth_grid[ci]["count"] = mini(5, int(filth_grid[ci].get("count", 1)) + 1)
	else:
		filth_grid[ci] = {"kind": kind, "count": 1, "variant": (c.x * 31 + c.y * 17) % 3}


func to_dict() -> Dictionary:
	return {
		"width": width,
		"height": height,
		"biome": biome_def_name,
		"terrain": Array(terrain_grid),
		"roof": Array(roof_grid),
		"temp": Array(temp_grid),
		"zone": Array(zone_grid),
		"fire": fire_grid.duplicate(true),
		"buildings": buildings.duplicate(true),
		"blueprints": blueprints.duplicate(true),
		"plants": plants.duplicate(true),
		"items_by_cell": items_by_cell.duplicate(true),
		"designations": designations.duplicate(true),
		"filth": filth_grid.duplicate(true),
	}


func from_dict(d: Dictionary) -> void:
	width = int(d.get("width", width))
	height = int(d.get("height", height))
	biome_def_name = str(d.get("biome", biome_def_name))
	terrain_grid = PackedStringArray(d.get("terrain", []))
	roof_grid = PackedStringArray(d.get("roof", []))
	var t_arr: Array = d.get("temp", [])
	temp_grid.resize(t_arr.size())
	for i in range(t_arr.size()):
		temp_grid[i] = float(t_arr[i])
	zone_grid = PackedStringArray(d.get("zone", []))
	fire_grid = _restore_int_key_dict(d.get("fire", {}))
	buildings = _restore_int_key_dict(d.get("buildings", {}))
	blueprints = _restore_int_key_dict(d.get("blueprints", {}))
	plants = _restore_int_key_dict(d.get("plants", {}))
	items_by_cell = _restore_int_key_dict(d.get("items_by_cell", {}))
	designations = _restore_int_key_dict(d.get("designations", {}))
	filth_grid = _restore_int_key_dict(d.get("filth", {}))
	glow_grid.resize(width * height)
	room_id_grid.resize(width * height)
	room_id_grid.fill(-1)


func _restore_int_key_dict(raw: Variant) -> Dictionary:
	var out: Dictionary = {}
	if raw is Dictionary:
		for k in raw.keys():
			out[int(k)] = raw[k].duplicate(true) if (raw[k] is Dictionary or raw[k] is Array) else raw[k]
	return out
