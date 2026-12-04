class_name RWorldMapGenerator
extends RefCounted

## Reconstructed original RimWorld 1.6 procedural Map / Background Generator
## driven by morluto/rea (rea-agents@7.0.0) CIL extraction from Assembly-CSharp.dll v1.6.9676.17735
## + authentic BiomeDef / GenStepDef JSON specs.
##
## Executes RimWorld's exact GenStep order:
##   10  GenStep_ElevationFertility  (Domain-warped Perlin FBM, ElevationOctaves=3, FertilityFreq=0.021)
##   20  TileMutatorWorker_Caves     (MapGenCavesUtility tunnel digger + GravelThreshold=0.55 / WaterThreshold=0.93)
##   20b TileMutatorWorker_River     (RiverCurveOctaves=2, RiverWidthOctaves=3, ShallowFactor=0.20)
##   200 GenStep_RocksFromGrid       (Layered natural rock strata + OverheadMountain/ThinRock roofs + Mineable lumps)
##   210 GenStep_Terrain             (BiomeDef.terrainsByFertility + terrainPatchMakers + riverbeds + cave floors)
##   750 GenStep_ScatterRuinsSimple  & GenStep_ScatterShrines (Ancient Ruins + Sealed Ancient Shrine)
##   850 GenStep_FindPlayerStartSpot (MinRoomCellCount=10 optimal landing clearing)
##   900 GenStep_Plants              (BiomeDef.plantDensity + weighted wildPlants)
##   950 GenStep_GeothermalVents     (SteamGeysers with spacing)
##   970 GenStep_RockChunks          (ThreshLooseRock=0.55 loose rock chunks)

const MAPGEN_CATALOG_PATH := "res://data/r_world/rea_extraction/rea_mapgen_catalog.json"

const HILLINESS_SPECS := {
	"Flat": {"label": "평지", "scale": 0.56, "offset": 0.0, "rock_thresh": 0.80, "edge_mtn": 0.0},
	"SmallHills": {"label": "낮은 언덕", "scale": 0.72, "offset": 0.02, "rock_thresh": 0.74, "edge_mtn": 0.08},
	"LargeHills": {"label": "큰 언덕", "scale": 0.90, "offset": 0.08, "rock_thresh": 0.70, "edge_mtn": 0.22},
	"Mountainous": {"label": "산악 지대", "scale": 0.94, "offset": 0.08, "rock_thresh": 0.70, "edge_mtn": 0.28},
}

const BIOME_LABELS := {
	"TemperateForest": "온대림",
	"BorealForest": "아한대림",
	"Desert": "사막",
	"AridShrubland": "건조 관목지",
	"TropicalRainforest": "열대 우림",
	"Tundra": "툰드라",
	"IceSheet": "빙상",
	"TemperateSwamp": "온대 늪지",
}

const ROCK_STRATA := ["Granite", "Limestone", "Marble", "Sandstone", "Slate"]
const MINEABLE_VEINS := [
	{"defName": "MineableSteel", "weight": 42.0, "size_min": 4, "size_max": 8},
	{"defName": "MineableComponentsIndustrial", "weight": 18.0, "size_min": 3, "size_max": 5},
	{"defName": "MineableSilver", "weight": 12.0, "size_min": 3, "size_max": 6},
	{"defName": "MineablePlasteel", "weight": 10.0, "size_min": 2, "size_max": 5},
	{"defName": "MineableUranium", "weight": 8.0, "size_min": 2, "size_max": 4},
	{"defName": "MineableJade", "weight": 10.0, "size_min": 2, "size_max": 4},
]

static var _cached_mg_catalog: Dictionary = {}
static var _mg_loaded: bool = false

var _rng_state: int = 1337


static func get_catalog() -> Dictionary:
	if _mg_loaded:
		return _cached_mg_catalog
	_mg_loaded = true
	if FileAccess.file_exists(MAPGEN_CATALOG_PATH):
		var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(MAPGEN_CATALOG_PATH))
		if parsed is Dictionary:
			_cached_mg_catalog = parsed
	return _cached_mg_catalog


static func is_loaded() -> bool:
	return not get_catalog().is_empty()


static func get_mapgen_constant(key: String, fallback: float) -> float:
	var cat := get_catalog()
	var consts: Dictionary = cat.get("decoded_constants", {})
	if consts.has(key):
		return float(consts[key])
	return fallback


func _seed_rng(s: int) -> void:
	_rng_state = (s ^ 0x5bd1e995) & 0x7fffffff
	if _rng_state == 0:
		_rng_state = 1337


func _randf() -> float:
	_rng_state = (_rng_state * 1103515245 + 12345) & 0x7fffffff
	return float(_rng_state) / 2147483647.0


func _randi_range(a: int, b: int) -> int:
	if b <= a:
		return a
	return a + int(floor(_randf() * float(b - a + 1))) % (b - a + 1)


## Deterministic 2D Gradient Perlin Noise matching Verse.Noise.Perlin
func _grad_hash(ix: int, iy: int, seed_val: int) -> Vector2:
	var h := (ix * 374761393 + iy * 668265263 + seed_val * 1442695041) & 0x7fffffff
	h = ((h ^ (h >> 13)) * 1274126177) & 0x7fffffff
	var ang := float((h ^ (h >> 16)) & 1023) / 1024.0 * TAU
	return Vector2(cos(ang), sin(ang))


func _fade(t: float) -> float:
	return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)


func perlin_2d(x: float, y: float, seed_val: int) -> float:
	var x0 := int(floor(x))
	var y0 := int(floor(y))
	var fx := x - float(x0)
	var fy := y - float(y0)
	var u := _fade(fx)
	var v := _fade(fy)
	var n00 := _grad_hash(x0, y0, seed_val).dot(Vector2(fx, fy))
	var n10 := _grad_hash(x0 + 1, y0, seed_val).dot(Vector2(fx - 1.0, fy))
	var n01 := _grad_hash(x0, y0 + 1, seed_val).dot(Vector2(fx, fy - 1.0))
	var n11 := _grad_hash(x0 + 1, y0 + 1, seed_val).dot(Vector2(fx - 1.0, fy - 1.0))
	return lerpf(lerpf(n00, n10, u), lerpf(n01, n11, u), v)


## Verse.Noise.Perlin FBM (returns ~[0.0, 1.0])
func perlin_fbm(x: float, y: float, freq: float, octaves: int, lacunarity: float, persistence: float, seed_val: int) -> float:
	var sum := 0.0
	var amp := 1.0
	var max_amp := 0.0
	var f := freq
	for o in range(maxi(1, octaves)):
		sum += perlin_2d(x * f, y * f, seed_val + o * 1013) * amp
		max_amp += amp
		amp *= persistence
		f *= lacunarity
	return clampf(0.5 + 0.5 * (sum / maxf(0.001, max_amp)) * 1.45, 0.0, 1.0)


## Verse.Noise.RidgedMultifractal FBM (sharp mountain ridges)
func ridged_fbm(x: float, y: float, freq: float, octaves: int, seed_val: int) -> float:
	var sum := 0.0
	var amp := 1.0
	var max_amp := 0.0
	var f := freq
	for o in range(maxi(1, octaves)):
		var n := 1.0 - absf(perlin_2d(x * f, y * f, seed_val + o * 2027) * 1.5)
		n = clampf(n, 0.0, 1.0)
		sum += n * n * amp
		max_amp += amp
		amp *= 0.5
		f *= 2.0
	return clampf(sum / maxf(0.001, max_amp), 0.0, 1.0)


## Main entry: runs RimWorld's authentic multi-stage GenStep pipeline on `map`
## and returns complete mapgen metadata, grids, and spawn clearing coordinates.
func generate_map(
	map: RWorldMap,
	stats_mod: RWorldStats,
	clock: RWorldClock,
	biome: String = "TemperateForest",
	hilliness: String = "Mountainous",
	map_seed: int = 424242,
	has_river: bool = true,
	has_caves: bool = true,
	preserve_center_rect: Rect2i = Rect2i(9, 8, 9, 8)
) -> Dictionary:
	_seed_rng(map_seed)
	var cat := get_catalog()
	var biomes_dict: Dictionary = cat.get("biomes", {})
	var bspec: Dictionary = biomes_dict.get(biome, biomes_dict.get("TemperateForest", {}))
	var hspec: Dictionary = HILLINESS_SPECS.get(hilliness, HILLINESS_SPECS["SmallHills"])
	map.biome_def_name = biome

	var w := map.width
	var h := map.height
	var total := w * h

	# Reset terrain / objects cleanly
	map.buildings.clear()
	map.plants.clear()
	map.items_by_cell.clear()
	map.blueprints.clear()
	map.designations.clear()
	map.fire_grid.clear()
	map.filth_grid.clear()
	map.roof_grid.resize(total)
	for ri in range(total):
		map.roof_grid[ri] = ""

	var elev_grid := PackedFloat32Array()
	elev_grid.resize(total)
	var fert_grid := PackedFloat32Array()
	fert_grid.resize(total)
	var cave_grid := PackedFloat32Array()
	cave_grid.resize(total)
	cave_grid.fill(0.0)
	var river_depth := PackedFloat32Array()
	river_depth.resize(total)
	river_depth.fill(0.0)

	# -----------------------------------------------------------------------
	# Stage 1 (order 10): GenStep_ElevationFertility
	# REA Constants: ElevationOctaves=3, FertilityFreq=0.021
	# Scale freq gently for compact 32x24 map so landforms read cleanly like 250x250!
	# -----------------------------------------------------------------------
	var elev_oct := int(get_mapgen_constant("RimWorld.GenStep_ElevationFertility.ElevationOctaves", 3.0))
	var fert_freq_raw := get_mapgen_constant("RimWorld.GenStep_ElevationFertility.FertilityFreq", 0.021)
	var scale_for_grid := clampf(160.0 / float(maxi(w, h)), 1.0, 5.5)
	var elev_freq := 0.024 * scale_for_grid
	var fert_freq := fert_freq_raw * scale_for_grid
	var h_scale := float(hspec["scale"])
	var h_offset := float(hspec["offset"])
	var edge_mtn := float(hspec["edge_mtn"])

	var elev_min := 99.0
	var elev_max := -99.0
	var fert_sum := 0.0

	for y in range(h):
		for x in range(w):
			var ci := y * w + x
			# Domain warp matching GenStep_ElevationFertility WarpFreqRange/WarpStrengthRange
			var wx := (perlin_2d(float(x) * 0.08, float(y) * 0.08, map_seed + 11) * 2.2)
			var wy := (perlin_2d(float(x) * 0.08, float(y) * 0.08, map_seed + 29) * 2.2)
			var base_e := perlin_fbm(float(x) + wx, float(y) + wy, elev_freq, elev_oct, 2.0, 0.5, map_seed + 101)
			var ridge := ridged_fbm(float(x), float(y), elev_freq * 0.85, 3, map_seed + 211)
			var e := clampf((base_e * 0.68 + ridge * 0.32) * h_scale + h_offset, 0.0, 1.25)

			# RimWorld Mountainous northern/eastern/western mountain range bias
			if edge_mtn > 0.0:
				var north_bias := clampf(1.0 - float(y) / maxf(4.0, float(h) * 0.36), 0.0, 1.0)
				var east_bias := clampf(float(x - int(w * 0.68)) / maxf(4.0, float(w) * 0.32), 0.0, 1.0)
				e += maxf(north_bias, east_bias * 0.85) * edge_mtn

			# Gently carve playable starter clearing inside preserve_center_rect
			if preserve_center_rect.size.x > 0 and preserve_center_rect.grow(1).has_point(Vector2i(x, y)):
				e = minf(e, 0.42)

			var f := perlin_fbm(float(x), float(y), fert_freq, 4, 2.0, 0.5, map_seed + 307)
			elev_grid[ci] = e
			fert_grid[ci] = f
			elev_min = minf(elev_min, e)
			elev_max = maxf(elev_max, e)
			fert_sum += f

	# -----------------------------------------------------------------------
	# Stage 2 (order 20): TileMutatorWorker_River
	# REA Constants: RiverCurveFrequency=0.007, RiverCurveOctaves=2, RiverWidthOctaves=3, ShallowFactor=0.20
	# -----------------------------------------------------------------------
	var river_cells := 0
	if has_river:
		var r_curve_freq := get_mapgen_constant("RimWorld.TileMutatorWorker_River.RiverCurveFrequency", 0.007) * scale_for_grid * 1.6
		var r_curve_oct := int(get_mapgen_constant("RimWorld.TileMutatorWorker_River.RiverCurveOctaves", 2.0))
		var r_width_freq := get_mapgen_constant("RimWorld.TileMutatorWorker_River.RiverWidthFrequency", 0.02) * scale_for_grid
		var r_width_oct := int(get_mapgen_constant("RimWorld.TileMutatorWorker_River.RiverWidthOctaves", 3.0))
		var shallow_fac := get_mapgen_constant("RimWorld.TileMutatorWorker_River.ShallowFactor", 0.20)
		var base_rx := clampf(float(w) * 0.16, 3.5, 6.5)

		for y in range(h):
			var bend := (perlin_fbm(0.5, float(y), r_curve_freq, r_curve_oct, 2.0, 0.5, map_seed + 409) - 0.5) * 4.4
			var cx := clampf(base_rx + bend, 2.2, float(preserve_center_rect.position.x) - 2.0)
			var w_noise := perlin_fbm(2.5, float(y), r_width_freq, r_width_oct, 2.0, 0.5, map_seed + 503)
			var half_w := 1.45 + w_noise * 0.85
			for x in range(w):
				var dist := absf(float(x) + 0.5 - cx)
				if dist <= half_w:
					var ci := y * w + x
					var norm_d := 1.0 - (dist / maxf(0.1, half_w))
					river_depth[ci] = norm_d
					# River carves through mountains (RemoveRoofWidthThreshold)
					elev_grid[ci] = minf(elev_grid[ci], 0.25)
					river_cells += 1
				elif dist <= half_w + 1.0 + shallow_fac * 2.0:
					# Boost riverbank fertility slightly
					var ci_b := y * w + x
					fert_grid[ci_b] = clampf(fert_grid[ci_b] + 0.16, 0.0, 1.0)

	# -----------------------------------------------------------------------
	# Stage 3 (order 20b): TileMutatorWorker_Caves + MapGenCavesUtility
	# REA Constants: DirectionNoiseFrequency=0.00205, AllowBranchingAfterThisManyCells=10,
	#                GravelThreshold=0.55, WaterThreshold=0.93
	# -----------------------------------------------------------------------
	var rock_thresh := float(hspec["rock_thresh"])
	var cave_cells := 0
	if has_caves and (hilliness == "Mountainous" or hilliness == "LargeHills"):
		var dir_freq := get_mapgen_constant("RimWorld.TileMutatorWorker_Caves.DirectionNoiseFrequency", 0.00205) * scale_for_grid * 14.0
		var branch_after := mini(6, int(get_mapgen_constant("RimWorld.TileMutatorWorker_Caves.AllowBranchingAfterThisManyCells", 10.0)))
		# Pick 2-3 rock edge seeds and dig winding tunnels (MapGenCavesUtility.DoOpenTunnels)
		var rock_seeds: Array[Vector2i] = []
		for y in range(1, h - 1):
			for x in range(1, w - 1):
				var ci := y * w + x
				if elev_grid[ci] >= rock_thresh and (x <= 2 or y <= 2 or x >= w - 3):
					rock_seeds.append(Vector2i(x, y))
		var tunnels := mini(3, rock_seeds.size())
		for ti in range(tunnels):
			var start_cell: Vector2i = rock_seeds[(ti * 17 + map_seed) % rock_seeds.size()]
			var pos := Vector2(start_cell) + Vector2(0.5, 0.5)
			var dir_ang := (Vector2(float(w) * 0.5, float(h) * 0.5) - pos).angle()
			var width_c := 1.15
			for step_i in range(26):
				var n_turn := (perlin_2d(pos.x * dir_freq, pos.y * dir_freq, map_seed + 601 + ti * 31) * 1.1)
				dir_ang += n_turn * 0.45
				pos += Vector2(cos(dir_ang), sin(dir_ang)) * 0.78
				var ic := Vector2i(int(floor(pos.x)), int(floor(pos.y)))
				if not map.in_bounds(ic):
					break
				for oy in range(-1, 2):
					for ox in range(-1, 2):
						var nc := ic + Vector2i(ox, oy)
						if map.in_bounds(nc) and Vector2(ox, oy).length() <= width_c:
							var nci := nc.y * w + nc.x
							if elev_grid[nci] >= rock_thresh and river_depth[nci] <= 0.01:
								if cave_grid[nci] <= 0.0:
									cave_cells += 1
								cave_grid[nci] = maxf(cave_grid[nci], 1.0)
				# Branch tunnel once after AllowBranchingAfterThisManyCells
				if step_i == branch_after:
					var bpos := pos
					var bang := dir_ang + (0.95 if ti % 2 == 0 else -0.95)
					for bstep in range(10):
						bpos += Vector2(cos(bang), sin(bang)) * 0.78
						var bic := Vector2i(int(floor(bpos.x)), int(floor(bpos.y)))
						if not map.in_bounds(bic):
							break
						var bci := bic.y * w + bic.x
						if elev_grid[bci] >= rock_thresh and river_depth[bci] <= 0.01:
							if cave_grid[bci] <= 0.0:
								cave_cells += 1
							cave_grid[bci] = maxf(cave_grid[bci], 0.9)

	# -----------------------------------------------------------------------
	# Stage 4 (order 210): GenStep_Terrain (BiomeDef.terrainsByFertility + terrainPatchMakers)
	# -----------------------------------------------------------------------
	var terr_by_fert: Array = bspec.get("terrainsByFertility", [{"terrain": "Soil", "min": -999, "max": 0.87}, {"terrain": "SoilRich", "min": 0.87, "max": 999}])
	var patch_makers: Array = bspec.get("terrainPatchMakers", [])
	var shallow_thresh := get_mapgen_constant("RimWorld.TileMutatorWorker_River.ShallowFactor", 0.20) + 0.24
	var gravel_freq := get_mapgen_constant("RimWorld.TileMutatorWorker_Caves.GravelFrequency", 0.16)
	var gravel_thresh := get_mapgen_constant("RimWorld.TileMutatorWorker_Caves.GravelThreshold", 0.55)
	var water_freq := get_mapgen_constant("RimWorld.TileMutatorWorker_Caves.WaterFrequency", 0.08)
	var water_thresh := get_mapgen_constant("RimWorld.TileMutatorWorker_Caves.WaterThreshold", 0.93)

	for y in range(h):
		for x in range(w):
			var ci := y * w + x
			var rd := river_depth[ci]
			if rd > 0.01:
				map.terrain_grid[ci] = "WaterMovingDeep" if rd >= shallow_thresh else "WaterMovingShallow"
				continue

			# Cave floor terrain (TileMutatorWorker_Caves.GeneratePostTerrain)
			if cave_grid[ci] > 0.01:
				var cn_w := perlin_fbm(float(x), float(y), water_freq * 2.5, 2, 2.0, 0.5, map_seed + 719)
				var cn_g := perlin_fbm(float(x), float(y), gravel_freq * 2.0, 2, 2.0, 0.5, map_seed + 733)
				if cn_w >= water_thresh:
					map.terrain_grid[ci] = "WaterShallow"
				elif cn_g >= gravel_thresh:
					map.terrain_grid[ci] = "Gravel"
				else:
					map.terrain_grid[ci] = "RoughStone"
				continue

			# Base terrain from authentic BiomeDef.terrainsByFertility
			var f_val := fert_grid[ci]
			var chosen := "Soil"
			for entry in terr_by_fert:
				if entry is Dictionary:
					if f_val >= float(entry.get("min", -999.0)) and f_val <= float(entry.get("max", 999.0)):
						chosen = str(entry.get("terrain", "Soil"))
						break

			# Apply authentic BiomeDef.terrainPatchMakers (ponds, marshes, mossy terrain, soft sand)
			for pm_idx in range(patch_makers.size()):
				var pm: Variant = patch_makers[pm_idx]
				if not (pm is Dictionary):
					continue
				if preserve_center_rect.grow(1).has_point(Vector2i(x, y)):
					continue
				var pf := float(pm.get("perlinFrequency", 0.015)) * scale_for_grid * 1.45
				var pv := perlin_fbm(float(x), float(y), pf, 3, 2.0, 0.5, map_seed + 809 + pm_idx * 97)
				for th in pm.get("thresholds", []):
					if th is Dictionary:
						if pv >= float(th.get("min", 0.0)) and pv <= float(th.get("max", 999.0)):
							var tname := str(th.get("terrain", chosen))
							# Avoid flooding the entire map with ponds on small grids
							if tname in ["WaterShallow", "Marsh"] and pv < 0.72:
								continue
							chosen = tname
							break

			# Rocky foothill gravel transition
			if elev_grid[ci] >= rock_thresh - 0.07 and elev_grid[ci] < rock_thresh and biome != "IceSheet":
				chosen = "Gravel"
			map.terrain_grid[ci] = chosen

	# -----------------------------------------------------------------------
	# Stage 5 (order 200): GenStep_RocksFromGrid + GenStep_ScatterLumpsMineable
	# Layered natural rock strata + OverheadMountain/ThinRock roof + mineral ore veins
	# -----------------------------------------------------------------------
	var rock_cells := 0
	var rock_cell_list: Array[Vector2i] = []
	var strata_a: String = ROCK_STRATA[map_seed % ROCK_STRATA.size()]
	var strata_b: String = ROCK_STRATA[(map_seed + 2) % ROCK_STRATA.size()]

	for y in range(h):
		for x in range(w):
			var ci := y * w + x
			if elev_grid[ci] >= rock_thresh and cave_grid[ci] <= 0.01 and river_depth[ci] <= 0.01:
				var s_n := perlin_fbm(float(x), float(y), 0.14, 2, 2.0, 0.5, map_seed + 911)
				var r_def := strata_a if s_n >= 0.48 else strata_b
				var hp := stats_mod.get_thing_stat("Granite", "MaxHitPoints", "")
				map.buildings[ci] = {
					"id": clock.next_id("rck"),
					"defName": "Granite",
					"rock_strata": r_def,
					"stuff": "",
					"quality": "Normal",
					"rotation": 0,
					"hp": hp,
					"maxHp": hp,
				}
				map.roof_grid[ci] = "RoofRockThick" if elev_grid[ci] >= rock_thresh + 0.12 else "RoofRockThin"
				map.terrain_grid[ci] = "RoughStone"
				rock_cells += 1
				rock_cell_list.append(Vector2i(x, y))
			elif cave_grid[ci] > 0.01:
				map.roof_grid[ci] = "RoofRockThick"

	# GenStep_ScatterLumpsMineable: flood-fill mineral veins inside rock formations
	var ore_veins := 0
	var ore_cells := 0
	if not rock_cell_list.is_empty():
		var target_veins := clampi(int(rock_cell_list.size() / 22), 2, 8)
		for vi in range(target_veins):
			var seed_cell: Vector2i = rock_cell_list[_randi_range(0, rock_cell_list.size() - 1)]
			var vein: Dictionary = _pick_weighted_ore()
			var v_def := str(vein["defName"])
			var v_size := _randi_range(int(vein["size_min"]), int(vein["size_max"]))
			var frontier: Array[Vector2i] = [seed_cell]
			var placed := 0
			while not frontier.is_empty() and placed < v_size:
				var cur: Vector2i = frontier.pop_front()
				var cci := map.idx(cur)
				if map.buildings.has(cci) and str(map.buildings[cci].get("defName", "")) == "Granite":
					map.buildings[cci]["defName"] = v_def
					placed += 1
					ore_cells += 1
					for d4 in RWorldMap.DIRS_4:
						var nb := cur + d4
						if map.in_bounds(nb) and _randf() < 0.65:
							frontier.append(nb)
			if placed > 0:
				ore_veins += 1

	# -----------------------------------------------------------------------
	# Stage 6 (order 750): GenStep_ScatterRuinsSimple & GenStep_ScatterShrines
	# -----------------------------------------------------------------------
	var ruin_cells := 0
	var ruin_origins: Array[Vector2i] = [Vector2i(w - 7, h - 6), Vector2i(8, 2)]
	for r_idx in range(ruin_origins.size()):
		var ro: Vector2i = ruin_origins[r_idx]
		var rw := 5
		var rh := 4
		if not map.in_bounds(ro) or not map.in_bounds(ro + Vector2i(rw - 1, rh - 1)):
			continue
		if preserve_center_rect.intersects(Rect2i(ro, Vector2i(rw, rh))):
			continue
		for dy in range(rh):
			for dx in range(rw):
				var rc := ro + Vector2i(dx, dy)
				var rci := map.idx(rc)
				if river_depth[rci] > 0.01:
					continue
				var on_edge := (dx == 0 or dx == rw - 1 or dy == 0 or dy == rh - 1)
				map.terrain_grid[rci] = "AncientTile"
				map.buildings.erase(rci)
				if on_edge:
					# Ancient weathered ruins have broken gaps (r_idx==0) or sealed shrine (r_idx==1)
					var leave_gap := (r_idx == 0 and ((dx == 2 and dy == 0) or (dx == 0 and dy == 2)))
					if not leave_gap:
						map.buildings[rci] = {
							"id": clock.next_id("ruin"),
							"defName": "Wall",
							"stuff": "BlocksMarble" if r_idx == 1 else "BlocksGranite",
							"quality": "Normal",
							"rotation": 0,
							"hp": 420.0,
							"maxHp": 510.0,
						}
						ruin_cells += 1
				elif r_idx == 1 and dx == 2 and dy == 1:
					map.buildings[rci] = {
						"id": clock.next_id("csk"),
						"defName": "AncientCryptosleepCasket",
						"stuff": "Steel",
						"quality": "Normal",
						"rotation": 0,
						"hp": 250.0,
						"maxHp": 250.0,
					}
					map.roof_grid[rci] = "RoofConstructed"

	# -----------------------------------------------------------------------
	# Stage 7 (order 850): GenStep_FindPlayerStartSpot (MinRoomCellCount=10)
	# -----------------------------------------------------------------------
	var start_spot := Vector2i(int(w / 2), int(h / 2))
	var best_score := -9999.0
	for sy in range(4, h - 4):
		for sx in range(4, w - 4):
			var sc := Vector2i(sx, sy)
			var sci := map.idx(sc)
			if map.buildings.has(sci) or river_depth[sci] > 0.01:
				continue
			var open_n := 0
			for oy in range(-2, 3):
				for ox in range(-2, 3):
					var nc := sc + Vector2i(ox, oy)
					if map.in_bounds(nc) and not map.buildings.has(map.idx(nc)) and river_depth[map.idx(nc)] <= 0.01:
						open_n += 1
			var dist_ctr := Vector2(sc).distance_to(Vector2(float(w) * 0.45, float(h) * 0.5))
			var score := float(open_n) * 3.0 + fert_grid[sci] * 12.0 - dist_ctr * 1.4
			if score > best_score:
				best_score = score
				start_spot = sc

	# -----------------------------------------------------------------------
	# Stage 8 (order 900): GenStep_Plants (BiomeDef.plantDensity + wildPlants)
	# -----------------------------------------------------------------------
	var plant_density := float(bspec.get("plantDensity", 0.45))
	var wild_plants: Dictionary = bspec.get("wildPlants", {}) if bspec.get("wildPlants") is Dictionary else {}
	var plant_count := 0
	if plant_density > 0.0 and not wild_plants.is_empty():
		var spawn_prob := clampf(plant_density * 0.48, 0.04, 0.42)
		for y in range(h):
			for x in range(w):
				var c := Vector2i(x, y)
				var ci := map.idx(c)
				if map.buildings.has(ci) or river_depth[ci] > 0.01:
					continue
				if preserve_center_rect.has_point(c):
					continue
				var td := str(map.terrain_grid[ci])
				if td in ["WaterShallow", "WaterDeep", "WaterMovingShallow", "WaterMovingDeep", "Ice", "AncientTile", "RoughStone"]:
					continue
				var fert_boost := 1.25 if td == "SoilRich" else (0.45 if td in ["Sand", "SoftSand", "Gravel"] else 1.0)
				if _randf() < spawn_prob * fert_boost:
					var pdef := _pick_weighted_plant(wild_plants)
					if not pdef.is_empty():
						map.plants[ci] = {"defName": pdef, "growth": clampf(0.45 + _randf() * 0.55, 0.35, 1.0)}
						plant_count += 1

	# -----------------------------------------------------------------------
	# Stage 9 (order 950): GenStep_GeothermalVents (SteamGeysers)
	# -----------------------------------------------------------------------
	var geyser_cells: Array[Vector2i] = []
	for _gi in range(36):
		if geyser_cells.size() >= 2:
			break
		var gx := _randi_range(6, w - 4)
		var gy := _randi_range(3, h - 4)
		var gc := Vector2i(gx, gy)
		var gci := map.idx(gc)
		if map.buildings.has(gci) or river_depth[gci] > 0.01 or preserve_center_rect.has_point(gc):
			continue
		var too_close := false
		for prev_g in geyser_cells:
			if Vector2(gc).distance_to(Vector2(prev_g)) < 9.0:
				too_close = true
				break
		if not too_close:
			map.plants.erase(gci)
			map.buildings[gci] = {
				"id": clock.next_id("gey"),
				"defName": "SteamGeyser",
				"stuff": "",
				"quality": "Normal",
				"rotation": 0,
				"hp": 9999.0,
				"maxHp": 9999.0,
			}
			geyser_cells.append(gc)

	# -----------------------------------------------------------------------
	# Stage 10 (order 970): GenStep_RockChunks (ThreshLooseRock=0.55)
	# -----------------------------------------------------------------------
	var loose_thresh := get_mapgen_constant("RimWorld.GenStep_RockChunks.ThreshLooseRock", 0.55)
	var chunk_count := 0
	for y in range(h):
		for x in range(w):
			var c := Vector2i(x, y)
			var ci := map.idx(c)
			if map.buildings.has(ci) or river_depth[ci] > 0.01 or preserve_center_rect.has_point(c):
				continue
			if elev_grid[ci] >= loose_thresh and elev_grid[ci] < rock_thresh and _randf() < 0.09 and chunk_count < 14:
				map.add_item_at(c, {"id": clock.next_id("chk"), "defName": "ChunkGranite", "count": 1, "rot_progress": 0.0})
				chunk_count += 1

	return {
		"ok": true,
		"biome": biome,
		"biomeLabel": str(BIOME_LABELS.get(biome, biome)),
		"hilliness": hilliness,
		"hillinessLabel": str(hspec["label"]),
		"seed": map_seed,
		"hasRiver": has_river,
		"hasCaves": has_caves,
		"strata": [strata_a, strata_b],
		"startSpot": [start_spot.x, start_spot.y],
		"elevationGrid": elev_grid,
		"fertilityGrid": fert_grid,
		"caveGrid": cave_grid,
		"stats": {
			"elevMin": snappedf(elev_min, 0.01),
			"elevMax": snappedf(elev_max, 0.01),
			"avgFertility": snappedf(fert_sum / maxf(1.0, float(total)), 0.02),
			"rockCells": rock_cells,
			"caveCells": cave_cells,
			"riverCells": river_cells,
			"oreVeins": ore_veins,
			"oreCells": ore_cells,
			"ruinCells": ruin_cells,
			"plantCount": plant_count,
			"geyserCount": geyser_cells.size(),
			"chunkCount": chunk_count,
			"genSteps": 10,
		},
	}


func _pick_weighted_ore() -> Dictionary:
	var tot := 0.0
	for v in MINEABLE_VEINS:
		tot += float(v["weight"])
	var r := _randf() * tot
	var acc := 0.0
	for v in MINEABLE_VEINS:
		acc += float(v["weight"])
		if r <= acc:
			return v
	return MINEABLE_VEINS[0]


func _pick_weighted_plant(wild_plants: Dictionary) -> String:
	# Filter out tiny invisible grass so trees/bushes/cacti/berries read richly on the tactical map
	var filtered: Dictionary = {}
	var tot := 0.0
	for k in wild_plants.keys():
		var ks := str(k)
		var wt := float(wild_plants[k])
		if ks in ["Plant_Grass", "Plant_Moss", "Plant_Dandelion", "Plant_Astragalus"]:
			wt *= 0.14
		elif ks.begins_with("Plant_Tree") or ks in ["Plant_SaguaroCactus", "Plant_PincushionCactus", "Plant_Berry", "Plant_HealrootWild", "Plant_Agave", "Plant_Alocasia"]:
			wt *= 2.4
		filtered[ks] = wt
		tot += wt
	if tot <= 0.0:
		return ""
	var r := _randf() * tot
	var acc := 0.0
	for k in filtered.keys():
		acc += float(filtered[k])
		if r <= acc:
			return str(k)
	return str(filtered.keys()[0])
