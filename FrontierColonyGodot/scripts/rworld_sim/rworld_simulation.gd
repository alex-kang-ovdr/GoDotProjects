class_name RWorldSimulation
extends RefCounted

## Unified Defs-driven Godot 4 simulation core reproducing R_world (RimWorld Core / Verse) logic.
## Connects all 10 subsystems + DefsDatabase (6,394 Defs, 29 languages, Unity assets).

var db: DefsDatabase
var clock: RWorldClock
var stats: RWorldStats
var map: RWorldMap
var env: RWorldEnvPower
var mind: RWorldMind
var health: RWorldHealthCombat
var ecology: RWorldEcology
var production: RWorldProduction
var ai: RWorldAI
var story: RWorldStoryEconomy

var colonists: Array = []
var raiders: Array = []


func _init(seed_value: int = 314159, map_w: int = 32, map_h: int = 24, biome: String = "TemperateForest") -> void:
	db = DefsDatabase.new()
	clock = RWorldClock.new(seed_value)
	stats = RWorldStats.new(db)
	map = RWorldMap.new(db, map_w, map_h, biome)
	env = RWorldEnvPower.new()
	mind = RWorldMind.new(db, stats)
	health = RWorldHealthCombat.new(db, stats)
	ecology = RWorldEcology.new(db)
	production = RWorldProduction.new(db, stats)
	ai = RWorldAI.new()
	story = RWorldStoryEconomy.new(db, stats)


func setup_crashlanded_colony() -> void:
	# Generate starting shelter, stockpiles, crops, power, research bench, and 3 colonists using real ThingDefs
	env.compute_outdoor_temp(clock)
	map.update_glow_grid(clock.cur_sky_glow())

	# Build a 7x5 wooden shelter with a Door at (13, 14)
	for x in range(10, 17):
		for y in range(10, 15):
			var on_edge := (x == 10 or x == 16 or y == 10 or y == 14)
			if not on_edge:
				continue
			var dn := "Door" if (x == 13 and y == 14) else "Wall"
			_spawn_building(Vector2i(x, y), dn, "WoodLog")

	_spawn_building(Vector2i(11, 11), "Bed", "WoodLog")
	_spawn_building(Vector2i(13, 11), "Bed", "WoodLog")
	_spawn_building(Vector2i(15, 11), "Bed", "WoodLog")
	_spawn_building(Vector2i(11, 13), "SimpleResearchBench", "WoodLog")
	_spawn_building(Vector2i(15, 13), "Heater", "")
	_spawn_building(Vector2i(16, 12), "Cooler", "", 1)
	_spawn_building(Vector2i(17, 12), "PowerConduit", "Steel")
	_spawn_building(Vector2i(18, 12), "SolarGenerator", "")
	_spawn_building(Vector2i(17, 13), "Battery", "")
	_spawn_building(Vector2i(8, 12), "HorseshoesPin", "WoodLog")

	# Stockpile & growing zone
	for x in range(12, 15):
		map.zone_grid[map.idx(Vector2i(x, 12))] = "stockpile"
	for x in range(10, 14):
		for y in range(16, 18):
			map.zone_grid[map.idx(Vector2i(x, y))] = "growing"

	# Starting crashlanded supplies
	map.add_item_at(Vector2i(12, 12), {"id": clock.next_id("itm"), "defName": "Silver", "count": 800, "rot_progress": 0.0})
	map.add_item_at(Vector2i(12, 12), {"id": clock.next_id("itm"), "defName": "WoodLog", "count": 200, "rot_progress": 0.0})
	map.add_item_at(Vector2i(13, 12), {"id": clock.next_id("itm"), "defName": "Steel", "count": 250, "rot_progress": 0.0})
	map.add_item_at(Vector2i(13, 12), {"id": clock.next_id("itm"), "defName": "ComponentIndustrial", "count": 30, "rot_progress": 0.0})
	map.add_item_at(Vector2i(14, 12), {"id": clock.next_id("itm"), "defName": "MealSurvivalPack", "count": 30, "rot_progress": 0.0})
	map.add_item_at(Vector2i(14, 12), {"id": clock.next_id("itm"), "defName": "MedicineIndustrial", "count": 15, "rot_progress": 0.0})

	env.rebuild_rooms(map)

	# Create 3 colonists with real skills, traits, equipment, body parts, needs
	colonists.clear()
	colonists.append(_create_colonist("서윤", Vector2(12.5, 13.5), {"Construction": 10, "Crafting": 9, "Shooting": 8}, [{"defName": "Industriousness", "degree": 1}]))
	colonists.append(_create_colonist("도현", Vector2(13.5, 13.5), {"Plants": 11, "Cooking": 9, "Social": 8}, [{"defName": "GreatMemory", "degree": 0}]))
	colonists.append(_create_colonist("미나", Vector2(14.5, 13.5), {"Medicine": 12, "Intellectual": 11, "Shooting": 9}, [{"defName": "Sanguine", "degree": 0}]))


func step_ticks(count: int) -> void:
	for _i in range(count):
		clock.step_one_tick()
		var prev_hour := clock.hour_of_day()

		# Normal tick: pawn AI movement & work
		for p in colonists:
			ai.step_pawn_job(p, self, 1)

		# 150-tick interval: Needs, Mood, Health, Fire
		if clock.is_need_tick():
			for p in colonists:
				var caps := health.step_health_interval(p, clock, RWorldClock.NEED_INTERVAL)
				mind.step_needs_interval(p, clock, caps, bool(p.get("sleeping", false)), 1.0)
			ecology.step_fire_interval(map, env, clock, RWorldClock.NEED_INTERVAL)

		# 200-tick interval: Skill decay
		if clock.is_skill_decay_tick():
			for p in colonists:
				mind.step_skill_decay(p)

		# 250-tick Rare interval: Glow, Temp, Power/Fuel, Rotting, Weather
		if clock.is_rare_tick():
			map.update_glow_grid(clock.cur_sky_glow())
			env.step_power_and_fuel(map, clock, RWorldClock.TICK_RARE_INTERVAL)
			env.step_temperature_rare(map, clock)
			ecology.step_rotting_rare(map)
			ecology.step_weather_rare(map, clock)

		# 2000-tick Long interval: Plant growth, Storyteller/Caravans
		if clock.is_long_tick():
			ecology.step_plants_long(map, clock)
			story.step_storyteller_long(map, colonists, clock)

		# Midnight reset for daily skill XP saturation
		if clock.hour_of_day() == 0 and prev_hour != 0:
			for p in colonists:
				mind.reset_daily_skill_saturation(p)


func get_summary() -> Dictionary:
	var alive := 0
	for c in colonists:
		if not bool(c.get("dead", false)):
			alive += 1
	return {
		"ticks_game": clock.ticks_game,
		"date": clock.date_string(),
		"outdoor_temp": env.outdoor_temp,
		"weather": ecology.cur_weather,
		"sky_glow": clock.cur_sky_glow(),
		"rooms": env.rooms.size(),
		"power_nets": env.power_nets.size(),
		"alive_colonists": alive,
		"wealth": story.compute_colony_wealth(map, colonists),
		"threat_points": story.default_threat_points(map, colonists),
		"unlocked_research": production.unlocked_research.keys(),
		"active_fires": map.fire_grid.size(),
	}


func to_dict() -> Dictionary:
	var serialized_colonists: Array = []
	for p in colonists:
		serialized_colonists.append(_serialize_pawn(p))
	var serialized_raiders: Array = []
	for r in raiders:
		serialized_raiders.append(_serialize_pawn(r))
	return {
		"schema_version": 1,
		"format": "rworld-sim-save",
		"clock": clock.to_dict(),
		"map": map.to_dict(),
		"production": production.to_dict(),
		"story": story.to_dict(),
		"reservations": ai.reservations.duplicate(true),
		"weather": ecology.cur_weather,
		"weather_age_ticks": ecology.weather_age_ticks,
		"weather_duration_ticks": ecology.weather_duration_ticks,
		"colonists": serialized_colonists,
		"raiders": serialized_raiders,
	}


func from_dict(d: Dictionary) -> void:
	clock.from_dict(d.get("clock", {}))
	map.from_dict(d.get("map", {}))
	production.from_dict(d.get("production", {}))
	story.from_dict(d.get("story", {}))
	ai.reservations = d.get("reservations", {}).duplicate(true)
	ecology.cur_weather = str(d.get("weather", "Clear"))
	ecology.weather_age_ticks = int(d.get("weather_age_ticks", 0))
	ecology.weather_duration_ticks = int(d.get("weather_duration_ticks", 30000))
	colonists.clear()
	for p in d.get("colonists", []):
		colonists.append(_deserialize_pawn(p))
	raiders.clear()
	for r in d.get("raiders", []):
		raiders.append(_deserialize_pawn(r))
	env.compute_outdoor_temp(clock)
	env.rebuild_rooms(map)
	map.update_glow_grid(clock.cur_sky_glow())


func _serialize_pawn(p: Dictionary) -> Dictionary:
	var copy: Dictionary = p.duplicate(true)
	if copy.get("job") is Dictionary:
		var j: Dictionary = copy["job"]
		if j.get("target_cell") is Vector2i:
			var tc: Vector2i = j["target_cell"]
			j["target_cell"] = [tc.x, tc.y]
		if j.get("path") is Array:
			var p_arr: Array = []
			for pt in j["path"]:
				if pt is Vector2i:
					p_arr.append([pt.x, pt.y])
				else:
					p_arr.append(pt)
			j["path"] = p_arr
	return copy


func _deserialize_pawn(p: Dictionary) -> Dictionary:
	var copy: Dictionary = p.duplicate(true)
	if copy.get("job") is Dictionary:
		var j: Dictionary = copy["job"]
		var tc: Variant = j.get("target_cell")
		if tc is Array and tc.size() >= 2:
			j["target_cell"] = Vector2i(int(tc[0]), int(tc[1]))
		if j.get("path") is Array:
			var p_arr: Array[Vector2i] = []
			for pt in j["path"]:
				if pt is Array and pt.size() >= 2:
					p_arr.append(Vector2i(int(pt[0]), int(pt[1])))
				elif pt is Vector2i:
					p_arr.append(pt)
			j["path"] = p_arr
	return copy


func _spawn_building(cell: Vector2i, def_name: String, stuff: String = "", rot: int = 0) -> Dictionary:
	var max_hp := stats.get_thing_stat(def_name, "MaxHitPoints", stuff)
	var b := {
		"id": clock.next_id("bld"),
		"defName": def_name,
		"stuff": stuff,
		"quality": "Normal",
		"rotation": rot,
		"hp": max_hp,
		"maxHp": max_hp,
		"powered": false,
		"high_power": true,
		"target_temp": 21.0,
		"stored_energy": 0.0,
		"fuel": 0.0,
	}
	map.buildings[map.idx(cell)] = b
	return b


func _create_colonist(p_name: String, pos: Vector2, skill_overrides: Dictionary, traits: Array) -> Dictionary:
	var p := {
		"id": clock.next_id("pawn"),
		"name": p_name,
		"race": "Human",
		"x": pos.x,
		"y": pos.y,
		"traits": traits,
		"equipment": {
			"primary": {"defName": "Gun_BoltActionRifle", "stuff": "", "quality": "Normal", "hp": 100.0},
			"apparel": [{"defName": "Apparel_FlakVest", "stuff": "", "quality": "Normal", "hp": 200.0}],
		},
		"work_priorities": {
			"Firefighter": 1, "Doctor": 1, "Construction": 2, "Growing": 2,
			"Cooking": 2, "Crafting": 3, "Hauling": 3, "Research": 2,
		},
		"drafted": false,
		"sleeping": false,
		"job": null,
	}
	mind.init_pawn_mind(p)
	health.init_pawn_health(p)
	for sk in skill_overrides.keys():
		if p["skills"].has(sk):
			p["skills"][sk]["level"] = int(skill_overrides[sk])
			p["skills"][sk]["passion"] = "Minor"
	return p
