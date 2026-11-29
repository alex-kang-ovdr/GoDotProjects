class_name RWorldEnvPower
extends RefCounted

## Reproduces Verse.Room + Verse.RoomTempTracker + Verse.GenTemperature +
## RimWorld.Building_Cooler/Heater/Vent + RimWorld.PowerNet + CompPowerBattery/Solar/Refuelable.

const WALL_EQUALIZE_FACTOR := 0.00017
const THIN_ROOF_EQUALIZE_RATE := 5.0e-5
const NO_ROOF_EQUALIZE_RATE := 0.0007
const DEEP_EQUALIZE_RATE := 5.0e-5
const DEEP_ROCK_TEMP := 15.0

const COOLER_EFFICIENCY_LOSS_PER_DEG := 1.0 / 130.0
const COOLER_EXHAUST_HEAT_FACTOR := 1.25
const HEATER_FULL_EFF_TEMP := 20.0
const HEATER_ZERO_EFF_TEMP := 120.0
const RARE_TICK_SECONDS := 250.0 / 60.0

const WATTS_TO_WATT_DAYS_PER_TICK := 1.0 / 60000.0
const BATTERY_SELF_DISCHARGE_WATTS := 5.0
const BATTERY_MIN_STORED_TO_TURN_ON := 5.0

var base_tile_temp: float = 19.5
var seasonal_amplitude: float = 12.0
var outdoor_temp: float = 21.0
var wind_intensity: float = 0.85
var game_condition: String = "" # "", "Eclipse", "SolarFlare"
var rooms: Dictionary = {}      # room_id -> {id, cells, outdoor, temp, roof_thin, roof_thick, roof_none, role, impressiveness}
var power_nets: Array = []      # Array[{id, cells, generation_w, demand_w, stored_wd, max_wd}]


func compute_outdoor_temp(clock: RWorldClock, weather_temp_offset: float = 0.0) -> float:
	# RimWorld GenTemperature sun + seasonal cycles (Day 1 = Aprimay mild spring, midday peak ~21-24°C) + ColdSnap / HeatWave
	var sun_offset := -cos(TAU * (clock.day_percent() - 0.08)) * 6.5
	var spring_start := 0.25
	var season_offset := sin(TAU * (clock.year_percent() + spring_start - 0.25)) * seasonal_amplitude
	var cond_offset := -28.0 if game_condition == "ColdSnap" else (-11.0 if game_condition == "VolcanicWinter" else (20.0 if game_condition == "HeatWave" else 0.0))
	outdoor_temp = base_tile_temp + season_offset + sun_offset + weather_temp_offset + cond_offset
	return outdoor_temp


func rebuild_rooms(map: RWorldMap) -> void:
	var n := map.width * map.height
	var old_temps := map.temp_grid.duplicate()
	map.room_id_grid.fill(-1)
	rooms.clear()
	var visited := PackedByteArray()
	visited.resize(n)
	var next_room_id := 0

	for i in range(n):
		if visited[i] == 1 or _is_room_boundary(map, i):
			continue
		var queue: Array[int] = [i]
		visited[i] = 1
		var cells: Array[int] = []
		var touches_edge := false
		var temp_sum := 0.0
		var q_head := 0
		while q_head < queue.size():
			var cur := queue[q_head]
			q_head += 1
			cells.append(cur)
			temp_sum += old_temps[cur]
			var cc := map.cell_from_idx(cur)
			if cc.x == 0 or cc.y == 0 or cc.x == map.width - 1 or cc.y == map.height - 1:
				touches_edge = true
			for d in RWorldMap.DIRS_4:
				var nb: Vector2i = cc + d
				if not map.in_bounds(nb):
					continue
				var ni := map.idx(nb)
				if visited[ni] == 0 and not _is_room_boundary(map, ni):
					visited[ni] = 1
					queue.append(ni)

		var is_outdoor := touches_edge or cells.size() > 250
		var thin := 0
		var thick := 0
		var unroofed := 0
		for ci in cells:
			map.room_id_grid[ci] = next_room_id
			if not is_outdoor and map.roof_grid[ci].is_empty():
				map.roof_grid[ci] = "RoofConstructed"
			var rf := map.roof_grid[ci]
			if rf == "RoofRockThick":
				thick += 1
			elif rf.is_empty():
				unroofed += 1
			else:
				thin += 1

		var room_temp := outdoor_temp if is_outdoor else (temp_sum / maxf(float(cells.size()), 1.0))
		var r_stats := _compute_room_impressiveness(map, cells, is_outdoor)
		rooms[next_room_id] = {
			"id": next_room_id,
			"cells": cells,
			"outdoor": is_outdoor,
			"temp": room_temp,
			"thin_roof_pct": float(thin) / maxf(float(cells.size()), 1.0),
			"thick_roof_pct": float(thick) / maxf(float(cells.size()), 1.0),
			"no_roof_pct": float(unroofed) / maxf(float(cells.size()), 1.0),
			"role": _classify_room_role(map, cells, is_outdoor),
			"beauty": float(r_stats["beauty"]),
			"wealth": float(r_stats["wealth"]),
			"cleanliness": float(r_stats["cleanliness"]),
			"impressiveness": float(r_stats["impressiveness"]),
			"impressiveness_label": str(r_stats["label"]),
		}
		for ci in cells:
			map.temp_grid[ci] = room_temp
		next_room_id += 1


func step_temperature_rare(map: RWorldMap, clock: RWorldClock, weather_temp_offset: float = 0.0) -> void:
	compute_outdoor_temp(clock, weather_temp_offset)

	# 1. RoomTempTracker equalization (thin roof, unroofed, thick rock, adjacent walls)
	for rid in rooms.keys():
		var r: Dictionary = rooms[rid]
		if bool(r["outdoor"]):
			r["temp"] = outdoor_temp
			continue
		var t: float = float(r["temp"])
		var dt_ticks := float(RWorldClock.TICK_RARE_INTERVAL)
		t += (outdoor_temp - t) * float(r["thin_roof_pct"]) * THIN_ROOF_EQUALIZE_RATE * dt_ticks
		t += (outdoor_temp - t) * float(r["no_roof_pct"]) * NO_ROOF_EQUALIZE_RATE * dt_ticks
		t += (DEEP_ROCK_TEMP - t) * float(r["thick_roof_pct"]) * DEEP_EQUALIZE_RATE * dt_ticks
		# Wall equalization approximation against outdoor/adjacent cells
		var wall_eq := (outdoor_temp - t) * WALL_EQUALIZE_FACTOR * dt_ticks * 0.4
		t += wall_eq
		r["temp"] = clampf(t, -270.0, 2000.0)

	# 2. Cooler, Heater, Vent, and CompHeatPusher buildings
	for bi in map.buildings.keys():
		var b: Dictionary = map.buildings[bi]
		var def_name := str(b.get("defName", ""))
		var bdef := map.db.get_def("ThingDef", def_name)
		var cell := map.cell_from_idx(int(bi))

		if def_name == "Cooler" and bool(b.get("powered", false)):
			_tick_cooler(map, b, bdef, cell)
		elif def_name == "Heater" and bool(b.get("powered", false)):
			_tick_heater(map, b, bdef, cell)
		elif def_name == "PassiveCooler" and float(b.get("fuel", 0.0)) > 0.0:
			var pc_dt := _control_temp_change(map, cell, -12.0 * RARE_TICK_SECONDS, 17.0)
			if not is_zero_approx(pc_dt):
				var prid := map.room_id_grid[map.idx(cell)]
				if rooms.has(prid) and not bool(rooms[prid]["outdoor"]):
					rooms[prid]["temp"] = float(rooms[prid]["temp"]) + pc_dt
		elif def_name == "Vent":
			_tick_vent(map, b, cell)
		else:
			_tick_heat_pusher(map, b, bdef, cell)

	# 3. Sync room temps back to cell temp_grid
	for rid in rooms.keys():
		var r: Dictionary = rooms[rid]
		var rt := float(r["temp"])
		for ci in r["cells"]:
			map.temp_grid[ci] = rt


func push_heat_at(map: RWorldMap, cell: Vector2i, energy: float) -> void:
	if not map.in_bounds(cell):
		return
	var rid := map.room_id_grid[map.idx(cell)]
	if not rooms.has(rid):
		return
	var r: Dictionary = rooms[rid]
	if bool(r["outdoor"]):
		return
	var cell_count := maxf(float(r["cells"].size()), 1.0)
	r["temp"] = clampf(float(r["temp"]) + (energy / cell_count) / 4.1666665, -270.0, 2000.0)


func _tick_cooler(map: RWorldMap, b: Dictionary, bdef: Dictionary, cell: Vector2i) -> void:
	# Exact RimWorld.Building_Cooler.TickRare formula
	var rot := int(b.get("rotation", 0))
	var cold_cell := cell + _rot_offset(Vector2i(0, 1), rot)
	var hot_cell := cell + _rot_offset(Vector2i(0, -1), rot)
	if not map.in_bounds(cold_cell) or not map.in_bounds(hot_cell):
		return
	var cold_temp := map.temp_grid[map.idx(cold_cell)]
	var hot_temp := map.temp_grid[map.idx(hot_cell)]
	var target := float(b.get("target_temp", 21.0))
	var diff := maxf(hot_temp - cold_temp, hot_temp - 40.0)
	var eff := maxf(0.0, 1.0 - diff * COOLER_EFFICIENCY_LOSS_PER_DEG)
	var tc_comp := _find_comp(bdef, "CompProperties_TempControl")
	var energy_per_sec := float(tc_comp.get("energyPerSecond", -21.0))
	var energy_limit := energy_per_sec * eff * RARE_TICK_SECONDS
	var delta_t := _control_temp_change(map, cold_cell, energy_limit, target)
	var active := not is_zero_approx(delta_t)
	if active:
		var cold_rid := map.room_id_grid[map.idx(cold_cell)]
		if rooms.has(cold_rid) and not bool(rooms[cold_rid]["outdoor"]):
			rooms[cold_rid]["temp"] = float(rooms[cold_rid]["temp"]) + delta_t
		push_heat_at(map, hot_cell, (-energy_limit) * COOLER_EXHAUST_HEAT_FACTOR)
	b["high_power"] = active


func _tick_heater(map: RWorldMap, b: Dictionary, bdef: Dictionary, cell: Vector2i) -> void:
	# Exact RimWorld.Building_Heater.TickRare formula
	var amb := map.temp_grid[map.idx(cell)]
	var eff := 1.0 if amb < HEATER_FULL_EFF_TEMP else (0.0 if amb > HEATER_ZERO_EFF_TEMP else inverse_lerp(HEATER_ZERO_EFF_TEMP, HEATER_FULL_EFF_TEMP, amb))
	var tc_comp := _find_comp(bdef, "CompProperties_TempControl")
	var energy_per_sec := float(tc_comp.get("energyPerSecond", 21.0))
	var target := float(b.get("target_temp", 21.0))
	var energy_limit := energy_per_sec * eff * RARE_TICK_SECONDS
	var delta_t := _control_temp_change(map, cell, energy_limit, target)
	var active := not is_zero_approx(delta_t)
	if active:
		var rid := map.room_id_grid[map.idx(cell)]
		if rooms.has(rid) and not bool(rooms[rid]["outdoor"]):
			rooms[rid]["temp"] = float(rooms[rid]["temp"]) + delta_t
	b["high_power"] = active


func _tick_vent(map: RWorldMap, b: Dictionary, cell: Vector2i) -> void:
	if bool(b.get("closed", false)):
		return
	var rot := int(b.get("rotation", 0))
	var a := cell + _rot_offset(Vector2i(0, 1), rot)
	var c := cell + _rot_offset(Vector2i(0, -1), rot)
	if not map.in_bounds(a) or not map.in_bounds(c):
		return
	var ra := map.room_id_grid[map.idx(a)]
	var rc := map.room_id_grid[map.idx(c)]
	if ra == rc or not rooms.has(ra) or not rooms.has(rc):
		return
	var ta := float(rooms[ra]["temp"])
	var tc := float(rooms[rc]["temp"])
	var avg := (ta + tc) * 0.5
	if not bool(rooms[ra]["outdoor"]):
		rooms[ra]["temp"] = lerpf(ta, avg, 0.35)
	if not bool(rooms[rc]["outdoor"]):
		rooms[rc]["temp"] = lerpf(tc, avg, 0.35)


func _tick_heat_pusher(map: RWorldMap, b: Dictionary, bdef: Dictionary, cell: Vector2i) -> void:
	var hp_comp := _find_comp(bdef, "CompProperties_HeatPusher")
	if hp_comp.is_empty():
		return
	var needs_power := not _find_comp(bdef, "CompProperties_Power").is_empty()
	var needs_fuel := not _find_comp(bdef, "CompProperties_Refuelable").is_empty()
	if needs_power and not bool(b.get("powered", false)):
		return
	if needs_fuel and float(b.get("fuel", 0.0)) <= 0.0:
		return
	var max_t := float(hp_comp.get("heatPushMaxTemperature", 9999.0))
	var min_t := float(hp_comp.get("heatPushMinTemperature", -9999.0))
	var cur_t := map.temp_grid[map.idx(cell)]
	if cur_t >= min_t and cur_t <= max_t:
		push_heat_at(map, cell, float(hp_comp.get("heatPerSecond", 0.0)) * RARE_TICK_SECONDS)


func _control_temp_change(map: RWorldMap, cell: Vector2i, energy_limit: float, target_temp: float) -> float:
	var rid := map.room_id_grid[map.idx(cell)]
	if not rooms.has(rid) or bool(rooms[rid]["outdoor"]):
		return 0.0
	var r: Dictionary = rooms[rid]
	var cur_t := float(r["temp"])
	var cell_count := maxf(float(r["cells"].size()), 1.0)
	var max_delta := energy_limit / (cell_count * 4.1666665)
	if energy_limit > 0.0:
		if cur_t >= target_temp:
			return 0.0
		return minf(max_delta, target_temp - cur_t)
	elif energy_limit < 0.0:
		if cur_t <= target_temp:
			return 0.0
		return maxf(max_delta, target_temp - cur_t)
	return 0.0


func step_power_and_fuel(map: RWorldMap, clock: RWorldClock, ticks: int = 1) -> void:
	# Reproduces PowerNet + CompPowerBattery (5W self-discharge, efficiency) + Solar + Wind + Geothermal + SolarFlare EMP
	var sky_glow := 0.06 if game_condition == "Eclipse" else (clock.cur_sky_glow() * 0.48 if game_condition == "VolcanicWinter" else (clock.cur_sky_glow() * 0.62 if game_condition == "ToxicFallout" else clock.cur_sky_glow()))
	var flare_emp := (game_condition == "SolarFlare")
	var conductors: Array[int] = []
	var consumers: Array[int] = []

	for bi in map.buildings.keys():
		var b: Dictionary = map.buildings[bi]
		var dn_b := str(b.get("defName", ""))
		var bdef := map.db.get_def("ThingDef", dn_b)
		var refuel := _find_comp(bdef, "CompProperties_Refuelable")
		if not refuel.is_empty():
			var rate_per_day := float(refuel.get("fuelConsumptionRate", 0.0))
			if rate_per_day > 0.0 and float(b.get("fuel", 0.0)) > 0.0:
				b["fuel"] = maxf(0.0, float(b["fuel"]) - rate_per_day * float(ticks) / float(RWorldClock.TICKS_PER_DAY))
		var pcomp := _find_comp(bdef, "CompProperties_Power")
		var bat_comp := _find_comp(bdef, "CompProperties_Battery")
		var custom_pow := dn_b in ["WindTurbine", "WatermillGenerator", "VanometricPowerCell", "PsychicEmanator", "Turret_Autocannon", "Turret_Sniper", "Turret_RocketswarmLauncher", "DeepDrill", "GroundPenetratingScanner", "LongRangeMineralScanner", "NutrientPasteDispenser", "VitalsMonitor", "GeothermalGenerator", "Ship_Reactor", "HiTechResearchBench", "MultiAnalyzer", "FabricationBench", "ChemfuelPoweredGenerator", "WoodFiredGenerator", "BiofuelRefinery"]
		if pcomp.is_empty() and bat_comp.is_empty() and not custom_pow:
			continue
		if bool(pcomp.get("transmitsPower", false)) or bool(bat_comp.get("transmitsPower", false)) or dn_b in ["GeothermalGenerator", "Ship_Reactor", "WindTurbine", "WatermillGenerator", "VanometricPowerCell", "ChemfuelPoweredGenerator", "WoodFiredGenerator"]:
			conductors.append(int(bi))
		else:
			consumers.append(int(bi))

	# Flood-fill connected conductor components
	var cond_set: Dictionary = {}
	for ci in conductors:
		cond_set[ci] = true
	var visited: Dictionary = {}
	power_nets.clear()
	var net_id := 0
	var cell_to_net: Dictionary = {}

	for ci in conductors:
		if visited.has(ci):
			continue
		var comp_cells: Array[int] = []
		var q: Array[int] = [ci]
		visited[ci] = true
		var head := 0
		while head < q.size():
			var cur := q[head]
			head += 1
			comp_cells.append(cur)
			cell_to_net[cur] = net_id
			var cc := map.cell_from_idx(cur)
			for d in RWorldMap.DIRS_4:
				var nb: Vector2i = cc + d
				if map.in_bounds(nb):
					var ni := map.idx(nb)
					if cond_set.has(ni) and not visited.has(ni):
						visited[ni] = true
						q.append(ni)
		power_nets.append({"id": net_id, "cells": comp_cells, "members": comp_cells.duplicate(), "generation_w": 0.0, "demand_w": 0.0, "stored_wd": 0.0, "max_wd": 0.0})
		net_id += 1

	# Attach non-transmitting consumers within 6-tile conduit wire radius
	for ci in consumers:
		var cc := map.cell_from_idx(ci)
		var best_net := -1
		var best_dist := 999.0
		for cond_i in conductors:
			var dist := Vector2(cc - map.cell_from_idx(cond_i)).length()
			if dist <= 6.0 and dist < best_dist:
				best_dist = dist
				best_net = int(cell_to_net[cond_i])
		if best_net >= 0:
			power_nets[best_net]["members"].append(ci)
		else:
			map.buildings[ci]["powered"] = false

	# Evaluate each PowerNet
	for net in power_nets:
		var gen_w := 0.0
		var demand_w := 0.0
		var bats: Array = []
		var traders: Array = []
		for mi in net["members"]:
			var b: Dictionary = map.buildings[mi]
			var def_name := str(b.get("defName", ""))
			var bdef := map.db.get_def("ThingDef", def_name)
			var pcomp := _find_comp(bdef, "CompProperties_Power")
			var bat_comp := _find_comp(bdef, "CompProperties_Battery")
			if not bat_comp.is_empty():
				var max_e := float(bat_comp.get("storedEnergyMax", 600.0))
				var eff := float(bat_comp.get("efficiency", 0.5))
				var cur_e := float(b.get("stored_energy", 0.0))
				# 5W self-discharge per CompPowerBattery
				cur_e = maxf(0.0, cur_e - BATTERY_SELF_DISCHARGE_WATTS * WATTS_TO_WATT_DAYS_PER_TICK * float(ticks))
				b["stored_energy"] = cur_e
				bats.append({"b": b, "max": max_e, "eff": eff})
				continue
			var custom_pow := def_name in ["WindTurbine", "WatermillGenerator", "VanometricPowerCell", "PsychicEmanator", "Turret_Autocannon", "Turret_Sniper", "Turret_RocketswarmLauncher", "DeepDrill", "GroundPenetratingScanner", "LongRangeMineralScanner", "NutrientPasteDispenser", "VitalsMonitor", "GeothermalGenerator", "Ship_Reactor", "HiTechResearchBench", "MultiAnalyzer", "FabricationBench", "ChemfuelPoweredGenerator", "WoodFiredGenerator", "BiofuelRefinery"]
			if (pcomp.is_empty() and not custom_pow) or bool(b.get("broken_down", false)):
				b["powered"] = false
				continue
			var base_p := float(pcomp.get("basePowerConsumption", 0.0))
			if def_name == "WindTurbine":
				base_p = -2300.0
			elif def_name == "WatermillGenerator":
				base_p = -1100.0
			elif def_name == "VanometricPowerCell":
				base_p = -1000.0
			elif def_name == "PsychicEmanator":
				base_p = 200.0
			elif def_name == "ChemfuelPoweredGenerator" or def_name == "WoodFiredGenerator":
				base_p = -1000.0
			elif def_name == "BiofuelRefinery":
				base_p = 170.0
			elif def_name == "Turret_Autocannon" or def_name == "Turret_RocketswarmLauncher":
				base_p = 150.0
			elif def_name == "Turret_Sniper":
				base_p = 200.0
			elif def_name == "DeepDrill":
				base_p = 200.0
			elif def_name == "GroundPenetratingScanner" or def_name == "LongRangeMineralScanner":
				base_p = 700.0
			elif def_name == "NutrientPasteDispenser":
				base_p = 300.0
			elif def_name == "VitalsMonitor":
				base_p = 80.0
			elif def_name == "HiTechResearchBench" or def_name == "FabricationBench":
				base_p = 250.0
			elif def_name == "MultiAnalyzer":
				base_p = 200.0
			if flare_emp:
				b["powered"] = false
				continue
			if base_p < 0.0:
				# Generator
				var out_w := -base_p
				if def_name == "SolarGenerator":
					var roof_fac := 0.0 if map.is_roofed(map.cell_from_idx(mi)) else 1.0
					out_w = lerpf(0.0, out_w, sky_glow) * roof_fac
				elif def_name == "WindTurbine":
					out_w = out_w * clampf(wind_intensity, 0.15, 1.25)
				elif def_name in ["ChemfuelPoweredGenerator", "WoodFiredGenerator"] or not _find_comp(bdef, "CompProperties_Refuelable").is_empty():
					if float(b.get("fuel", 0.0)) <= 0.0:
						out_w = 0.0
				gen_w += out_w
				b["powered"] = out_w > 0.0
			elif base_p > 0.0:
				var eff_p := base_p
				if not bool(b.get("high_power", true)):
					var tc := _find_comp(bdef, "CompProperties_TempControl")
					if not tc.is_empty():
						eff_p *= float(tc.get("lowPowerConsumptionFactor", 0.1))
				demand_w += eff_p
				traders.append({"b": b, "w": eff_p})

		var net_w := gen_w - demand_w
		var delta_wd := net_w * WATTS_TO_WATT_DAYS_PER_TICK * float(ticks)
		var stored_total := 0.0
		var max_total := 0.0
		for bt in bats:
			stored_total += float(bt["b"]["stored_energy"])
			max_total += float(bt["max"])

		var has_power := net_w >= 0.0 or (stored_total + delta_wd) >= 0.0
		if net_w > 0.0 and not bats.is_empty():
			var per_bat := delta_wd / float(bats.size())
			for bt in bats:
				bt["b"]["stored_energy"] = minf(float(bt["max"]), float(bt["b"]["stored_energy"]) + per_bat * float(bt["eff"]))
		elif net_w < 0.0 and has_power and not bats.is_empty():
			var need_wd := -delta_wd
			for bt in bats:
				var take := minf(float(bt["b"]["stored_energy"]), need_wd)
				bt["b"]["stored_energy"] = float(bt["b"]["stored_energy"]) - take
				need_wd -= take
				if need_wd <= 1e-9:
					break

		for tr in traders:
			tr["b"]["powered"] = has_power

		stored_total = 0.0
		for bt in bats:
			stored_total += float(bt["b"]["stored_energy"])
		net["generation_w"] = gen_w
		net["demand_w"] = demand_w
		net["stored_wd"] = stored_total
		net["max_wd"] = max_total


func _is_room_boundary(map: RWorldMap, cell_i: int) -> bool:
	if not map.buildings.has(cell_i):
		return false
	var b: Dictionary = map.buildings[cell_i]
	var def_name := str(b.get("defName", ""))
	var bdef := map.db.get_def("ThingDef", def_name)
	var bprops: Dictionary = bdef.get("building", {}) if bdef.get("building") is Dictionary else {}
	if bool(bprops.get("isWall", false)) or def_name == "Wall" or def_name == "Cooler" or def_name == "Vent" or def_name.contains("Door"):
		return true
	return str(bdef.get("passability", "")) == "Impassable" and float(bdef.get("fillPercent", 0.0)) >= 0.99


func _classify_room_role(map: RWorldMap, cells: Array[int], is_outdoor: bool) -> String:
	if is_outdoor:
		return "None"
	var beds := 0
	var med_beds := 0
	var pris_beds := 0
	var research := 0
	var stoves := 0
	var benches := 0
	var dining := 0
	var art := 0
	var ancient := 0
	for ci in cells:
		if not map.buildings.has(ci):
			continue
		var b: Dictionary = map.buildings[ci]
		var dn := str(b.get("defName", ""))
		if "AncientCryptosleep" in dn:
			ancient += 1
		elif "Bed" in dn:
			beds += 1
			if bool(b.get("medical", false)) or dn == "HospitalBed":
				med_beds += 1
			if bool(b.get("prisoner", false)):
				pris_beds += 1
		elif dn == "Table2x2c" or dn == "DiningChair":
			dining += 1
		elif "Sculpture" in dn:
			art += 1
		elif "ResearchBench" in dn:
			research += 1
		elif "Stove" in dn:
			stoves += 1
		elif "Table" in dn:
			benches += 1
	if ancient > 0:
		return "AncientShrine"
	if pris_beds > 0:
		return "PrisonCell"
	if dining >= 2 and art >= 1:
		return "DiningRoom"
	if med_beds > 0 and beds == med_beds:
		return "Hospital"
	if beds == 1:
		return "Bedroom"
	if beds > 1:
		return "Barracks"
	if dining > 0 or art > 0:
		return "RecRoom"
	if research > 0:
		return "Laboratory"
	if stoves > 0:
		return "Kitchen"
	if benches > 0:
		return "Workshop"
	return "Room"


func _compute_room_impressiveness(map: RWorldMap, cells: Array[int], is_outdoor: bool) -> Dictionary:
	if is_outdoor or cells.is_empty():
		return {"beauty": 0.0, "wealth": 0.0, "cleanliness": 0.0, "impressiveness": 0.0, "label": "실외"}
	var q_mult := {"Awful": 0.5, "Poor": 0.75, "Normal": 1.0, "Good": 1.25, "Excellent": 1.5, "Masterwork": 2.0, "Legendary": 3.0}
	var beauty_sum := 0.0
	var wealth_sum := 0.0
	var filth_penalty := 0.0
	var sterile_sum := 0.0
	for ci in cells:
		var tdef := map.terrain_grid[ci]
		if tdef == "CarpetRed":
			beauty_sum += 2.5
			wealth_sum += 28.0
		elif tdef == "SterileTile":
			beauty_sum += 0.6
			wealth_sum += 38.0
			sterile_sum += 0.60
		elif tdef == "TileMarble":
			beauty_sum += 1.8
			wealth_sum += 24.0
		elif tdef == "AncientTile" or tdef == "PavedTile":
			beauty_sum += 0.6
			wealth_sum += 14.0
		elif tdef == "WoodPlankFloor":
			beauty_sum += 0.3
			wealth_sum += 10.0
		else:
			beauty_sum -= 0.8
		if map.filth_grid.has(ci):
			var fl_cnt := int(map.filth_grid[ci].get("count", 1))
			beauty_sum -= 6.0 * float(fl_cnt)
			filth_penalty += 0.4 * float(fl_cnt)
		if map.buildings.has(ci):
			var b: Dictionary = map.buildings[ci]
			var dn := str(b.get("defName", ""))
			var qm := float(q_mult.get(str(b.get("quality", "Normal")), 1.0))
			if dn == "SculptureGrand":
				beauty_sum += 240.0 * qm
				wealth_sum += 950.0 * qm
			elif dn == "SculptureSmall":
				beauty_sum += 65.0 * qm
				wealth_sum += 240.0 * qm
			elif dn == "PlantPot":
				beauty_sum += 16.0
				wealth_sum += 45.0
			elif dn == "Table2x2c" or dn == "DiningChair" or dn == "Armchair":
				beauty_sum += 8.0 * qm
				wealth_sum += 110.0 * qm
			else:
				beauty_sum += 1.5 * qm
				wealth_sum += 85.0 * qm
	var avg_beauty := beauty_sum / float(cells.size())
	var sterile_avg := sterile_sum / float(cells.size())
	var clean := clampf(1.0 + sterile_avg - filth_penalty / maxf(float(cells.size()) * 0.25, 1.0), -2.0, 1.60)
	var space_score := clampf(float(cells.size()) * 1.8, 5.0, 90.0)
	var beauty_score := clampf(25.0 + avg_beauty * 5.2, 0.0, 180.0)
	var wealth_score := clampf(wealth_sum * 0.045, 5.0, 160.0)
	var clean_fac := clampf(0.85 + clean * 0.20, 0.45, 1.15)
	var imp := clampf((space_score * 0.25 + beauty_score * 0.45 + wealth_score * 0.30) * clean_fac, 0.0, 200.0)
	var lbl := "초라함"
	if imp >= 130.0:
		lbl = "경이로움"
	elif imp >= 90.0:
		lbl = "매우 인상적"
	elif imp >= 65.0:
		lbl = "인상적"
	elif imp >= 40.0:
		lbl = "쾌적함"
	elif imp >= 22.0:
		lbl = "무난함"
	return {"beauty": avg_beauty, "wealth": wealth_sum, "cleanliness": clean, "impressiveness": imp, "label": lbl}


func _find_comp(bdef: Dictionary, class_substr: String) -> Dictionary:
	var comps: Variant = bdef.get("comps")
	if comps is Array:
		for c in comps:
			if c is Dictionary and class_substr in str(c.get("_class", "")):
				return c
	return {}


func _rot_offset(v: Vector2i, rot: int) -> Vector2i:
	match rot % 4:
		1:
			return Vector2i(-v.y, v.x)
		2:
			return Vector2i(-v.x, -v.y)
		3:
			return Vector2i(v.y, -v.x)
		_:
			return v
