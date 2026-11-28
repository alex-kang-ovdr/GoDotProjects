class_name RWorldEcology
extends RefCounted

## Reproduces RimWorld.Plant + PlantUtility (Fertility * Temperature * Light),
## Verse.GenTemperature.RotRateAtTemperature (0..10°C refrigeration/freezing),
## RimWorld.Fire (0.1..1.75 size, 0.00055/tick, sparks, heat push, rain extinguish),
## and RimWorld.WeatherManager / WeatherDecider.

const FIRE_MIN_SIZE := 0.1
const FIRE_MAX_SIZE := 1.75
const FIRE_BASE_GROWTH_PER_TICK := 0.00055
const FIRE_MIN_SIZE_FOR_SPARK := 1.0
const FIRE_HEAT_PER_SIZE_PER_150 := 160.0
const FIRE_RAIN_EXTINGUISH_CHANCE := 0.04
const FIRE_RAIN_EXTINGUISH_DAMAGE := 10.0

var db: DefsDatabase
var cur_weather: String = "Clear"
var weather_age_ticks: int = 0
var weather_duration_ticks: int = 30000


func _init(p_db: DefsDatabase) -> void:
	db = p_db


func rot_rate_at_temperature(temp_c: float) -> float:
	# Exact Verse.GenTemperature.RotRateAtTemperature
	if temp_c < 0.0:
		return 0.0
	if temp_c >= 10.0:
		return 1.0
	return temp_c / 10.0


func plant_growth_rate(plant_def_name: String, cell_fertility: float, cell_temp: float, cell_glow: float) -> float:
	# Exact RimWorld.PlantUtility growth rate product
	var td := db.get_def("ThingDef", plant_def_name)
	var p: Dictionary = td.get("plant", {}) if td.get("plant") is Dictionary else {}
	if p.is_empty():
		return 0.0

	var fert_fac := 1.0
	if not bool(p.get("completelyIgnoreFertility", false)):
		var sens := float(p.get("fertilitySensitivity", 1.0))
		fert_fac = maxf(0.0, cell_fertility * sens + (1.0 - sens))

	var min_g := float(p.get("growMinGlow", 0.51))
	var opt_g := float(p.get("growOptimalGlow", 1.0))
	var light_fac := 1.0 if (is_equal_approx(min_g, opt_g) and is_equal_approx(cell_glow, opt_g)) else clampf(inverse_lerp(min_g, opt_g, cell_glow), 0.0, 1.0)

	var min_t := float(p.get("minGrowthTemperature", 0.0))
	var min_opt_t := float(p.get("minOptimalGrowthTemperature", 10.0))
	var max_opt_t := float(p.get("maxOptimalGrowthTemperature", 42.0))
	var max_t := float(p.get("maxGrowthTemperature", 58.0))
	var temp_fac := 1.0
	if cell_temp < min_opt_t:
		temp_fac = clampf(inverse_lerp(min_t, min_opt_t, cell_temp), 0.0, 1.0)
	elif cell_temp > max_opt_t:
		temp_fac = clampf(inverse_lerp(max_t, max_opt_t, cell_temp), 0.0, 1.0)

	return fert_fac * light_fac * temp_fac


func step_plants_long(map: RWorldMap, clock: RWorldClock) -> void:
	# TickLong = 2000 ticks
	var is_resting := clock.day_percent() < 0.25 or clock.day_percent() > 0.8
	for ci in map.plants.keys():
		var pl: Dictionary = map.plants[ci]
		var dn := str(pl.get("defName", "Plant_Rice"))
		var td := db.get_def("ThingDef", dn)
		var p: Dictionary = td.get("plant", {}) if td.get("plant") is Dictionary else {}
		var grow_days := maxf(float(p.get("growDays", 3.0)), 0.1)
		if is_resting and not bool(p.get("neverBlightable", false)):
			continue
		var cell := map.cell_from_idx(int(ci))
		var rate := plant_growth_rate(dn, map.fertility_at(cell), map.temp_grid[int(ci)], map.glow_grid[int(ci)])
		# RimWorld plants grow ~54% of day (active sunlight window)
		var delta := (rate * float(RWorldClock.TICK_LONG_INTERVAL)) / (grow_days * float(RWorldClock.TICKS_PER_DAY) * 0.54)
		pl["growth"] = clampf(float(pl.get("growth", 0.05)) + delta, 0.0, 1.0)


func step_rotting_rare(map: RWorldMap) -> int:
	# TickRare = 250 ticks for items with CompProperties_Rottable
	var rotted_count := 0
	for ci in map.items_by_cell.keys():
		var arr: Array = map.items_by_cell[ci]
		var temp := map.temp_grid[int(ci)]
		var rot_rate := rot_rate_at_temperature(temp)
		if rot_rate <= 0.0:
			continue
		for i in range(arr.size() - 1, -1, -1):
			var it: Dictionary = arr[i]
			var td := db.get_def("ThingDef", str(it.get("defName", "")))
			var rc := _find_comp(td, "CompProperties_Rottable")
			if rc.is_empty():
				continue
			var days_to_rot := maxf(float(rc.get("daysToRotStart", 4.0)), 0.1)
			var rot_prog := float(it.get("rot_progress", 0.0)) + rot_rate * float(RWorldClock.TICK_RARE_INTERVAL)
			it["rot_progress"] = rot_prog
			if rot_prog >= days_to_rot * float(RWorldClock.TICKS_PER_DAY):
				rotted_count += int(it.get("count", 1))
				arr.remove_at(i)
	return rotted_count


func ignite_cell(map: RWorldMap, cell: Vector2i, size: float = 0.25) -> bool:
	if not map.in_bounds(cell):
		return false
	var ci := map.idx(cell)
	if map.fire_grid.has(ci):
		return false
	if map.filth_grid.has(ci) and str(map.filth_grid[ci].get("kind", "")) == "firefoam":
		return false
	var flam := _cell_flammability(map, ci)
	if flam <= 0.0:
		return false
	map.fire_grid[ci] = {
		"size": clampf(size, FIRE_MIN_SIZE, FIRE_MAX_SIZE),
		"ticks_since_spawn": 0,
		"ticks_until_spark": 150,
		"flammability": flam,
	}
	return true


func step_fire_interval(map: RWorldMap, env: RWorldEnvPower, clock: RWorldClock, ticks: int = 150) -> void:
	var wdef := db.get_def("WeatherDef", cur_weather)
	var rain_rate := float(wdef.get("rainRate", 0.0))
	var to_remove: Array[int] = []
	var spark_targets: Array[Vector2i] = []

	for ci in map.fire_grid.keys():
		var f: Dictionary = map.fire_grid[ci]
		var cell := map.cell_from_idx(int(ci))
		var flam := _cell_flammability(map, int(ci))
		if flam <= 0.0:
			to_remove.append(int(ci))
			continue

		var sz := float(f["size"])
		sz = clampf(sz + FIRE_BASE_GROWTH_PER_TICK * flam * float(ticks), FIRE_MIN_SIZE, FIRE_MAX_SIZE)
		env.push_heat_at(map, cell, FIRE_HEAT_PER_SIZE_PER_150 * sz * (float(ticks) / 150.0))

		# Rain extinguishes unroofed fire
		if rain_rate > 0.01 and not map.is_roofed(cell):
			if clock.randf() < FIRE_RAIN_EXTINGUISH_CHANCE * rain_rate * (float(ticks) / 15.0):
				sz -= FIRE_RAIN_EXTINGUISH_DAMAGE * 0.02
				if sz <= FIRE_MIN_SIZE:
					to_remove.append(int(ci))
					continue

		# Damage building / plant on cell
		var dmg := sz * 3.0 * (float(ticks) / 150.0)
		if map.buildings.has(ci):
			var b: Dictionary = map.buildings[ci]
			b["hp"] = maxf(0.0, float(b.get("hp", 100.0)) - dmg)
			if float(b["hp"]) <= 0.0:
				map.buildings.erase(ci)
		if map.plants.has(ci):
			map.plants.erase(ci)

		# Spark spread when size >= 1.0
		if sz >= FIRE_MIN_SIZE_FOR_SPARK:
			f["ticks_until_spark"] = int(f.get("ticks_until_spark", 150)) - ticks
			if int(f["ticks_until_spark"]) <= 0:
				f["ticks_until_spark"] = int(maxf(75.0, 150.0 - 40.0 * sz))
				var dx := clock.randi_range(-2, 2)
				var dy := clock.randi_range(-2, 2)
				if dx != 0 or dy != 0:
					spark_targets.append(cell + Vector2i(dx, dy))

		f["size"] = sz
		f["ticks_since_spawn"] = int(f.get("ticks_since_spawn", 0)) + ticks

	for ci in to_remove:
		map.fire_grid.erase(ci)
	for st in spark_targets:
		ignite_cell(map, st, 0.15)


func step_weather_rare(map: RWorldMap, clock: RWorldClock) -> void:
	weather_age_ticks += RWorldClock.TICK_RARE_INTERVAL
	if weather_age_ticks < weather_duration_ticks:
		return
	var bdef := db.get_def("BiomeDef", map.biome_def_name)
	var weights: Dictionary = bdef.get("baseWeatherCommonalities", {"Clear": 18.0, "Rain": 2.0})
	var total := 0.0
	for w in weights.values():
		total += maxf(float(w), 0.0)
	if total <= 0.0:
		return
	var r := clock.randf() * total
	for wn in weights.keys():
		r -= maxf(float(weights[wn]), 0.0)
		if r <= 0.0:
			cur_weather = str(wn)
			break
	weather_age_ticks = 0
	weather_duration_ticks = clock.randi_range(15000, 45000)


func weather_accuracy_multiplier() -> float:
	var wdef := db.get_def("WeatherDef", cur_weather)
	return float(wdef.get("accuracyMultiplier", 1.0))


func _cell_flammability(map: RWorldMap, ci: int) -> float:
	var best := 0.0
	if map.buildings.has(ci):
		var b: Dictionary = map.buildings[ci]
		var s := RWorldStats.new(db)
		best = maxf(best, s.get_thing_stat(str(b.get("defName", "")), "Flammability", str(b.get("stuff", ""))))
	if map.plants.has(ci):
		best = maxf(best, 1.0)
	if map.items_by_cell.has(ci):
		for it in map.items_by_cell[ci]:
			var s := RWorldStats.new(db)
			best = maxf(best, s.get_thing_stat(str(it.get("defName", "")), "Flammability", str(it.get("stuff", ""))))
	return best


func _find_comp(td: Dictionary, cls_sub: String) -> Dictionary:
	var comps: Variant = td.get("comps")
	if comps is Array:
		for c in comps:
			if c is Dictionary and cls_sub in str(c.get("_class", "")):
				return c
	return {}
