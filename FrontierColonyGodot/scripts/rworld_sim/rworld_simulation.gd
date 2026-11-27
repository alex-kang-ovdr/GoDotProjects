class_name RWorldSimulation
extends RefCounted

## Unified Defs-driven Godot 4 simulation core reproducing R_world (RimWorld Core / Verse) logic.
## Connects all 10 subsystems + Wildlife/Hunting/Taming + Mini-Turrets/Spike Traps + Blood Filth + Medical Rest.

const WEAPON_STATS := {
	"Gun_BoltActionRifle": {"range": 17.0, "damage": 18.0, "ap": 0.27, "cooldown": 95, "damageDef": "Bullet", "melee": false},
	"Gun_AssaultRifle": {"range": 15.0, "damage": 11.0, "ap": 0.16, "cooldown": 45, "damageDef": "Bullet", "melee": false},
	"Gun_Autopistol": {"range": 12.0, "damage": 10.0, "ap": 0.15, "cooldown": 65, "damageDef": "Bullet", "melee": false},
	"MeleeWeapon_Club": {"range": 1.65, "damage": 13.0, "ap": 0.18, "cooldown": 75, "damageDef": "Blunt", "melee": true},
}
const ANIMAL_SPECIES := {
	"LabradorRetriever": {"label": "래브라도 리트리버", "hp": 55.0, "speed": 4.8, "meat": 24, "leather": 18, "wildness": 0.0, "predator": false, "sprite": "labrador/labrador"},
	"Muffalo": {"label": "머팔로", "hp": 110.0, "speed": 4.2, "meat": 65, "leather": 40, "wildness": 0.60, "predator": false, "sprite": "muffalo/muffalo"},
	"Deer": {"label": "사슴", "hp": 65.0, "speed": 5.2, "meat": 45, "leather": 28, "wildness": 0.65, "predator": false, "sprite": "deer/deermale"},
	"Hare": {"label": "산토끼", "hp": 24.0, "speed": 5.5, "meat": 16, "leather": 10, "wildness": 0.50, "predator": false, "sprite": "hare/hare"},
	"Turkey": {"label": "칠면조", "hp": 32.0, "speed": 3.8, "meat": 22, "leather": 12, "wildness": 0.55, "predator": false, "sprite": "turkey/turkeytom"},
	"Wolf_Timber": {"label": "회색 늑대", "hp": 72.0, "speed": 5.4, "meat": 35, "leather": 26, "wildness": 0.82, "predator": true, "sprite": "wolf_timber/wolf_timber"},
	"Boomalope": {"label": "폭탄사슴", "hp": 88.0, "speed": 4.3, "meat": 50, "leather": 30, "wildness": 0.70, "predator": false, "sprite": "boomalope/boomalope"},
}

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
var animals: Array = []
var effects: Array = []
var audio_events: Array = []
var auto_cook_enabled: bool = false
var meal_target_count: int = 16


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
	# 1. Generate natural TemperateForest biome (river, rich soil, granite/steel outcrops, oak forest, wild berries)
	_generate_temperate_landscape()

	env.compute_outdoor_temp(clock)
	map.update_glow_grid(clock.cur_sky_glow())

	# 2. Build 7x5 starter wooden cabin at (10..16, 10..14) with Door at (13, 14) and WoodPlankFloor inside
	for x in range(10, 17):
		for y in range(10, 15):
			var c := Vector2i(x, y)
			var ci := map.idx(c)
			map.plants.erase(ci)
			map.buildings.erase(ci)
			var on_edge := (x == 10 or x == 16 or y == 10 or y == 14)
			if not on_edge:
				map.terrain_grid[ci] = "WoodPlankFloor"
				continue
			var dn := "Door" if (x == 13 and y == 14) else "Wall"
			_spawn_building(c, dn, "WoodLog")

	# Interior furniture & stations (keeping (14, 13) clear for test compatibility)
	_spawn_building(Vector2i(11, 11), "Bed", "WoodLog")
	_spawn_building(Vector2i(13, 11), "Bed", "WoodLog")
	var med_bed := _spawn_building(Vector2i(15, 11), "Bed", "WoodLog")
	med_bed["medical"] = true
	_spawn_building(Vector2i(14, 11), "ElectricStove", "")
	_spawn_building(Vector2i(11, 13), "SimpleResearchBench", "WoodLog")
	var indoor_torch := _spawn_building(Vector2i(12, 13), "TorchLamp", "WoodLog")
	indoor_torch["fuel"] = 30.0
	_spawn_building(Vector2i(15, 13), "Heater", "")
	_spawn_building(Vector2i(16, 12), "Cooler", "", 1)

	# Exterior power network, defense (Mini-Turret, Sandbags, Spike Traps), light & recreation
	_spawn_building(Vector2i(17, 12), "PowerConduit", "Steel")
	_spawn_building(Vector2i(17, 11), "PowerConduit", "Steel")
	_spawn_building(Vector2i(18, 11), "PowerConduit", "Steel")
	_spawn_building(Vector2i(18, 12), "SolarGenerator", "")
	var bat := _spawn_building(Vector2i(17, 13), "Battery", "")
	bat["stored_energy"] = 140.0
	var porch_torch := _spawn_building(Vector2i(14, 15), "TorchLamp", "WoodLog")
	porch_torch["fuel"] = 30.0
	_spawn_building(Vector2i(8, 12), "HorseshoesPin", "WoodLog")
	_spawn_building(Vector2i(9, 15), "TableButcher", "WoodLog")
	for sb_cell in [Vector2i(19, 14), Vector2i(20, 14), Vector2i(21, 14), Vector2i(19, 15)]:
		if map.in_bounds(sb_cell):
			map.plants.erase(map.idx(sb_cell))
			_spawn_building(sb_cell, "Sandbags", "Cloth")
	# Mini-Turret behind sandbag defense line + 2 Steel Spike Traps in front of eastern approach
	var turret := _spawn_building(Vector2i(19, 13), "Turret_MiniTurret", "Steel")
	turret["aim_angle"] = 0.0
	turret["burst_cooldown"] = 0
	for trap_c in [Vector2i(20, 15), Vector2i(21, 15)]:
		if map.in_bounds(trap_c):
			map.plants.erase(map.idx(trap_c))
			var tr := _spawn_building(trap_c, "TrapSpike", "Steel")
			tr["armed"] = true

	# 3. Stockpile & growing zones (leaving (12..13, 16..17) open for AI sowing)
	for x in range(12, 15):
		map.zone_grid[map.idx(Vector2i(x, 12))] = "stockpile"
	for x in range(10, 14):
		for y in range(16, 18):
			var ci := map.idx(Vector2i(x, y))
			map.terrain_grid[ci] = "SoilRich"
			map.zone_grid[ci] = "growing"
			map.plants.erase(ci)
	map.plants[map.idx(Vector2i(10, 16))] = {"defName": "Plant_Rice", "growth": 0.72}
	map.plants[map.idx(Vector2i(11, 16))] = {"defName": "Plant_Rice", "growth": 0.58}
	map.plants[map.idx(Vector2i(10, 17))] = {"defName": "Plant_Rice", "growth": 0.84}
	map.plants[map.idx(Vector2i(11, 17))] = {"defName": "Plant_Rice", "growth": 0.46}

	# 4. Starting crashlanded supplies in stockpile + loose haulable drops outside
	map.add_item_at(Vector2i(12, 12), {"id": clock.next_id("itm"), "defName": "Silver", "count": 800, "rot_progress": 0.0})
	map.add_item_at(Vector2i(12, 12), {"id": clock.next_id("itm"), "defName": "WoodLog", "count": 200, "rot_progress": 0.0})
	map.add_item_at(Vector2i(13, 12), {"id": clock.next_id("itm"), "defName": "Steel", "count": 250, "rot_progress": 0.0})
	map.add_item_at(Vector2i(13, 12), {"id": clock.next_id("itm"), "defName": "ComponentIndustrial", "count": 30, "rot_progress": 0.0})
	map.add_item_at(Vector2i(14, 12), {"id": clock.next_id("itm"), "defName": "MealSurvivalPack", "count": 30, "rot_progress": 0.0})
	map.add_item_at(Vector2i(14, 12), {"id": clock.next_id("itm"), "defName": "MedicineIndustrial", "count": 15, "rot_progress": 0.0})
	map.add_item_at(Vector2i(13, 13), {"id": clock.next_id("itm"), "defName": "RawRice", "count": 60, "rot_progress": 0.0})
	map.add_item_at(Vector2i(18, 15), {"id": clock.next_id("itm"), "defName": "WoodLog", "count": 35, "rot_progress": 0.0})
	map.add_item_at(Vector2i(17, 15), {"id": clock.next_id("itm"), "defName": "Steel", "count": 25, "rot_progress": 0.0})

	env.rebuild_rooms(map)
	env.step_power_and_fuel(map, clock, 1)

	# 5. Create 3 distinct colonists with RimWorld appearance, skills, traits, equipment, body parts, needs
	colonists.clear()
	raiders.clear()
	animals.clear()
	effects.clear()
	audio_events.clear()
	colonists.append(_create_colonist(
		"서윤", Vector2(12.5, 13.5),
		{"Construction": 10, "Crafting": 9, "Shooting": 9, "Mining": 7, "Animals": 6},
		[{"defName": "Industriousness", "degree": 1}],
		{"gender": "female", "body_type": "female", "head_type": "female_average_normal", "hair_style": "bob", "hair_color": "#2f2421", "skin_color": "#f1cfb4", "apparel_color": "#6f8660", "apparel_type": "flakjacket", "role": "건설·사수"}
	))
	colonists.append(_create_colonist(
		"도현", Vector2(13.5, 13.5),
		{"Plants": 11, "Cooking": 10, "Social": 8, "Mining": 8, "Animals": 9},
		[{"defName": "GreatMemory", "degree": 0}],
		{"gender": "male", "body_type": "male", "head_type": "male_average_normal", "hair_style": "bravo", "hair_color": "#3d2c20", "skin_color": "#e6be9c", "apparel_color": "#b48a5a", "apparel_type": "duster", "role": "농사·조련"}
	))
	colonists.append(_create_colonist(
		"미나", Vector2(14.5, 13.5),
		{"Medicine": 12, "Intellectual": 11, "Shooting": 9, "Crafting": 6, "Animals": 5},
		[{"defName": "Sanguine", "degree": 0}],
		{"gender": "female", "body_type": "thin", "head_type": "female_narrow_normal", "hair_style": "braidbun", "hair_color": "#583024", "skin_color": "#f4d6be", "apparel_color": "#588086", "apparel_type": "flakvest", "role": "의료·연구"}
	))

	# 6. Spawn colony pet + wild TemperateForest wildlife (Muffalo, Deer, Hare, Turkey, Wolf, Boomalope)
	_spawn_initial_wildlife()


func _spawn_initial_wildlife() -> void:
	animals.append(_create_animal("LabradorRetriever", Vector2(11.4, 15.3), true, "바둑이", "east"))
	var wildlife_plan: Array = [
		["Muffalo", Vector2(22.5, 8.5), "west"],
		["Muffalo", Vector2(24.2, 9.6), "south"],
		["Deer", Vector2(7.6, 17.8), "east"],
		["Deer", Vector2(23.2, 18.4), "west"],
		["Hare", Vector2(7.4, 14.5), "south"],
		["Turkey", Vector2(15.8, 18.5), "east"],
		["Boomalope", Vector2(25.5, 16.5), "west"],
		["Wolf_Timber", Vector2(26.5, 7.5), "south"],
	]
	for entry in wildlife_plan:
		var sp: String = entry[0]
		var pos: Vector2 = entry[1]
		var face: String = entry[2]
		var cell := Vector2i(clampi(int(pos.x), 6, map.width - 3), clampi(int(pos.y), 2, map.height - 3))
		if map.is_passable(cell, false):
			animals.append(_create_animal(sp, Vector2(cell) + Vector2(0.5, 0.5), false, "", face))


func _create_animal(species: String, pos: Vector2, tamed: bool = false, custom_name: String = "", facing: String = "south") -> Dictionary:
	var info: Dictionary = ANIMAL_SPECIES.get(species, ANIMAL_SPECIES["Deer"])
	var max_hp := float(info["hp"])
	var label := custom_name if not custom_name.is_empty() else str(info["label"])
	return {
		"id": clock.next_id("ani"),
		"species": species,
		"name": label,
		"x": pos.x,
		"y": pos.y,
		"facing": facing,
		"hp": max_hp,
		"maxHp": max_hp,
		"speed": float(info["speed"]),
		"tamed": tamed,
		"manhunter": false,
		"dead": false,
		"designated_hunt": false,
		"designated_tame": false,
		"wander_cooldown": clock.randi_range(90, 260),
		"combat_cooldown": 0,
		"path": [],
	}


func _generate_temperate_landscape() -> void:
	var w := map.width
	var h := map.height
	for y in range(h):
		var river_cx := 3.2 + sin(float(y) * 0.24) * 1.35
		for x in range(w):
			var c := Vector2i(x, y)
			var ci := map.idx(c)
			var n := _cell_hash(x, y, 7)
			var in_clearing := (x >= 7 and x <= 21 and y >= 9 and y <= 19)

			var dist_river := absf(float(x) - river_cx)
			if dist_river <= 1.15 and not in_clearing:
				map.terrain_grid[ci] = "WaterShallow"
				continue
			elif dist_river <= 2.3 and not in_clearing:
				map.terrain_grid[ci] = "Sand" if n > 0.45 else "SoilRich"
				continue

			var patch := sin(float(x) * 0.27 + float(y) * 0.19) + cos(float(y) * 0.31 - float(x) * 0.15)
			if patch > 0.72:
				map.terrain_grid[ci] = "SoilRich"
			elif patch < -1.05 and not in_clearing:
				map.terrain_grid[ci] = "MossyTerrain"
			else:
				map.terrain_grid[ci] = "Soil"

			if in_clearing:
				continue

			var ne_dist := Vector2(float(x - (w - 4)), float(y - 3)).length()
			var nw_dist := Vector2(float(x - 10), float(y - 2)).length()
			var se_dist := Vector2(float(x - (w - 5)), float(y - (h - 4))).length()
			if ne_dist < 4.6 + n * 1.4 or nw_dist < 2.8 + n * 1.0 or (w >= 38 and se_dist < 4.2 + n * 1.2):
				map.terrain_grid[ci] = "Gravel"
				if ne_dist < 3.6 + n * 1.1 or nw_dist < 2.1 + n * 0.8 or (w >= 38 and se_dist < 3.2 + n * 1.0):
					var rock_def := "Granite"
					if n > 0.86:
						rock_def = "MineableComponentsIndustrial"
					elif n > 0.64:
						rock_def = "MineableSteel"
					_spawn_building(c, rock_def, "")
					continue

			if x >= 1 and x < w - 1 and y >= 1 and y < h - 1:
				if n > 0.875:
					map.plants[ci] = {"defName": "Plant_TreeOak", "growth": 0.68 + _cell_hash(x, y, 23) * 0.32}
				elif n < 0.042:
					map.plants[ci] = {"defName": "Plant_Berry", "growth": 0.75 + _cell_hash(x, y, 31) * 0.25}


func _cell_hash(x: int, y: int, salt: int) -> float:
	var h := (x * 374761393 + y * 668265263 + salt * 2147483647) & 0x7FFFFFFF
	h = ((h ^ (h >> 13)) * 1274126177) & 0x7FFFFFFF
	return float((h ^ (h >> 16)) & 0xFFFF) / 65535.0


func push_effect(kind: String, x: float, y: float, color: String = "#f2d49a", text: String = "", life: float = 0.75, tx: float = 0.0, ty: float = 0.0) -> void:
	effects.append({
		"kind": kind,
		"x": x,
		"y": y,
		"tx": tx,
		"ty": ty,
		"color": color,
		"text": text,
		"age": 0.0,
		"life": maxf(life, 0.1),
	})
	if effects.size() > 64:
		effects.pop_front()


func push_audio(ev: String) -> void:
	if not ev.is_empty():
		audio_events.append(ev)
		if audio_events.size() > 24:
			audio_events.pop_front()


func drain_audio_events() -> Array:
	var out := audio_events.duplicate()
	audio_events.clear()
	return out


func spawn_raid(points: float = -1.0) -> Array:
	var pts := points if points > 0.0 else story.default_threat_points(map, colonists)
	var count := clampi(int(round(pts / 45.0)), 2, 4)
	var names: Array[String] = ["강철 이빨", "붉은 까마귀", "모래 늑대", "화약 잭", "잿빛 송곳니"]
	var weapons: Array[String] = ["Gun_Autopistol", "Gun_BoltActionRifle", "MeleeWeapon_Club", "Gun_Autopistol"]
	var hairs: Array[String] = ["afro", "bowlcut", "curly", "bravo"]
	var spawned: Array = []

	for i in range(count):
		var spawn_cell := _find_edge_spawn(i)
		var rname: String = names[(raiders.size() + i) % names.size()]
		var wdef: String = weapons[i % weapons.size()]
		var r := {
			"id": clock.next_id("raid"),
			"name": rname,
			"race": "Human",
			"hostile": true,
			"x": float(spawn_cell.x) + 0.5,
			"y": float(spawn_cell.y) + 0.5,
			"facing": "west",
			"traits": [{"defName": "Bloodlust", "degree": 0}],
			"equipment": {
				"primary": {"defName": wdef, "stuff": "", "quality": "Normal", "hp": 100.0},
				"apparel": [{"defName": "Apparel_FlakVest", "stuff": "", "quality": "Poor", "hp": 150.0}],
			},
			"appearance": {
				"gender": "male",
				"body_type": "male" if i % 2 == 0 else "hulk",
				"head_type": "male_heavyjaw_normal",
				"hair_style": hairs[i % hairs.size()],
				"hair_color": "#261b18",
				"skin_color": "#d9b092",
				"apparel_color": "#9b3d35",
				"apparel_type": "duster",
				"role": "해적 습격자",
			},
			"work_priorities": {},
			"drafted": false,
			"sleeping": false,
			"job": null,
			"carry": null,
			"combat_cooldown": 15 + i * 10,
			"attack_target_id": "",
		}
		mind.init_pawn_mind(r)
		health.init_pawn_health(r)
		r["skills"]["Shooting"]["level"] = 6 + (i % 4)
		r["skills"]["Melee"]["level"] = 7 + (i % 3)
		raiders.append(r)
		spawned.append(r)
	push_audio("raid")
	return spawned


func _find_edge_spawn(slot: int) -> Vector2i:
	var base_x := clampi(map.width - 3, 22, map.width - 2)
	var base_y := clampi(11 + slot * 2, 2, map.height - 3)
	for offset in range(0, 10):
		for dy in [0, -offset, offset]:
			var c := Vector2i(base_x, clampi(base_y + dy, 2, map.height - 3))
			if map.is_passable(c, false):
				return c
	return Vector2i(clampi(map.width - 2, 1, map.width - 2), clampi(12 + slot, 1, map.height - 2))


func damage_animal(animal: Dictionary, raw_damage: float, attacker: Dictionary = {}) -> Dictionary:
	if bool(animal.get("dead", false)):
		return {"killed": false}
	animal["hp"] = maxf(0.0, float(animal.get("hp", 50.0)) - raw_damage)
	var ax := float(animal["x"])
	var ay := float(animal["y"])
	map.add_filth(Vector2i(int(floor(ax)), int(floor(ay))), "blood")
	push_effect("hit", ax, ay, "#f07c62", "-%d" % int(round(raw_damage)), 0.75)
	push_audio("hit")
	if float(animal["hp"]) <= 0.0:
		animal["dead"] = true
		animal["designated_hunt"] = false
		animal["designated_tame"] = false
		var sp := str(animal.get("species", "Deer"))
		var info: Dictionary = ANIMAL_SPECIES.get(sp, ANIMAL_SPECIES["Deer"])
		var drop_c := Vector2i(int(floor(ax)), int(floor(ay)))
		map.add_item_at(drop_c, {"id": clock.next_id("itm"), "defName": "Meat_Big", "count": int(info["meat"]), "rot_progress": 0.0})
		map.add_item_at(drop_c, {"id": clock.next_id("itm"), "defName": "Leather_Plain", "count": int(info["leather"]), "rot_progress": 0.0})
		if sp == "Boomalope":
			# RimWorld iconic Boomalope death fire burst!
			ecology.ignite_cell(map, drop_c, 0.9)
			push_effect("hit", ax, ay, "#ff9944", "폭발!", 1.1)
			push_audio("explosion")
		else:
			push_effect("hit", ax, ay - 0.2, "#e8c488", "사냥 완료 +%d고기" % int(info["meat"]), 1.0)
		return {"killed": true, "meat": int(info["meat"]), "leather": int(info["leather"])}
	# RimWorld manhunter revenge roll when wild animal is shot
	if not bool(animal.get("tamed", false)) and not attacker.is_empty():
		var revenge_chance := 0.25 if str(animal.get("species", "")) == "Wolf_Timber" else 0.08
		if clock.randf() < revenge_chance:
			animal["manhunter"] = true
			push_effect("hit", ax, ay - 0.3, "#ff6050", "반격!", 1.0)
	return {"killed": false}


func trigger_disease(pawn_id: String, def_name: String = "Flu") -> bool:
	for p in colonists:
		if str(p.get("id", "")) == pawn_id and not bool(p.get("dead", false)):
			for h in p.get("hediffs", []):
				if str(h.get("defName", "")) == def_name:
					return false
			p["hediffs"].append({
				"defName": def_name,
				"part": "WholeBody",
				"severity": 0.14,
				"bleedRate": 0.0,
				"injury": false,
				"tended": false,
				"tendQuality": 0.0,
				"immunity": 0.05,
				"seed": clock.randi_range(1, 99999),
			})
			push_effect("hit", float(p["x"]), float(p["y"]), "#d2a8e6", "질병 발병!", 1.0)
			return true
	return false


func step_ticks(count: int) -> void:
	for _i in range(count):
		clock.step_one_tick()
		var prev_hour := clock.hour_of_day()

		# Normal tick: pawn AI, wildlife AI, turrets/traps, and combat
		for p in colonists:
			ai.step_pawn_job(p, self, 1)
		_step_animals_tick()
		_step_defenses_tick()
		_step_combat_tick()

		# 150-tick interval: Needs, Mood, Health, Fire
		if clock.is_need_tick():
			for p in colonists:
				var caps := health.step_health_interval(p, clock, RWorldClock.NEED_INTERVAL)
				mind.step_needs_interval(p, clock, caps, bool(p.get("sleeping", false)), 1.0)
			for r in raiders:
				if not bool(r.get("dead", false)):
					health.step_health_interval(r, clock, RWorldClock.NEED_INTERVAL)
			ecology.step_fire_interval(map, env, clock, RWorldClock.NEED_INTERVAL)

		# 200-tick interval: Skill decay
		if clock.is_skill_decay_tick():
			for p in colonists:
				mind.step_skill_decay(p)

		# 250-tick Rare interval: Glow, Temp, Power/Fuel, Rotting, Weather, AutoCook
		if clock.is_rare_tick():
			map.update_glow_grid(clock.cur_sky_glow())
			env.step_power_and_fuel(map, clock, RWorldClock.TICK_RARE_INTERVAL)
			env.step_temperature_rare(map, clock)
			ecology.step_rotting_rare(map)
			ecology.step_weather_rare(map, clock)
			if auto_cook_enabled:
				_sync_auto_cook_bill()

		# 2000-tick Long interval: Plant growth, Storyteller/Caravans
		if clock.is_long_tick():
			ecology.step_plants_long(map, clock)
			var ev := story.step_storyteller_long(map, colonists, clock)
			if str(ev.get("incident", "")) == "RaidEnemy":
				spawn_raid(float(ev.get("threatPoints", 60.0)))
			elif str(ev.get("incident", "")) == "TraderCaravanArrival":
				push_audio("trader")

		# Midnight reset for daily skill XP saturation
		if clock.hour_of_day() == 0 and prev_hour != 0:
			for p in colonists:
				mind.reset_daily_skill_saturation(p)


func _sync_auto_cook_bill() -> void:
	for b in map.buildings.values():
		var dn := str(b.get("defName", ""))
		if dn == "ElectricStove" or dn == "FueledStove":
			var bid := str(b["id"])
			var bills: Array = production.bills_by_bench.get(bid, [])
			for bill in bills:
				if str(bill.get("recipeId", "")) == "CookMealSimple":
					bill["targetCount"] = meal_target_count
					return
			production.add_bill(bid, "CookMealSimple", "DoUntilYouHaveX", meal_target_count)
			return


func _step_animals_tick() -> void:
	for a in animals:
		if bool(a.get("dead", false)):
			continue
		a["combat_cooldown"] = maxi(0, int(a.get("combat_cooldown", 0)) - 1)
		if bool(a.get("manhunter", false)):
			var tgt := _nearest_standing(Vector2(float(a["x"]), float(a["y"])), colonists)
			if not tgt.is_empty():
				var apos := Vector2(float(a["x"]), float(a["y"]))
				var tpos := Vector2(float(tgt["x"]), float(tgt["y"]))
				var d := apos.distance_to(tpos)
				a["facing"] = _facing_from_vec(tpos - apos)
				if d <= 1.55 and int(a["combat_cooldown"]) <= 0:
					a["combat_cooldown"] = 85
					var dmg_res := health.apply_damage_to_pawn(tgt, 9.0, "Scratch", 0.1, clock)
					if float(dmg_res.get("applied", 0.0)) > 0.0:
						map.add_filth(Vector2i(int(floor(tpos.x)), int(floor(tpos.y))), "blood")
						push_effect("hit", tpos.x, tpos.y, "#f2785c", "-%d" % int(round(float(dmg_res["applied"]))), 0.75)
						push_audio("hit")
				elif d > 1.55:
					var dir := (tpos - apos) / d
					var step := float(a.get("speed", 4.0)) * 0.65 / float(RWorldClock.TICKS_PER_REAL_SECOND)
					var nx := apos.x + dir.x * step
					var ny := apos.y + dir.y * step
					if map.is_passable(Vector2i(int(floor(nx)), int(floor(ny))), false):
						a["x"] = nx
						a["y"] = ny
				continue

		var path: Array = a.get("path", [])
		if not path.is_empty():
			var next_c: Vector2i = path[0]
			var tv := Vector2(next_c) + Vector2(0.5, 0.5)
			var cv := Vector2(float(a["x"]), float(a["y"]))
			var d := cv.distance_to(tv)
			var step := float(a.get("speed", 4.0)) * 0.45 / float(RWorldClock.TICKS_PER_REAL_SECOND)
			if d > 1e-4:
				a["facing"] = _facing_from_vec(tv - cv)
			if d <= step + 1e-4:
				a["x"] = tv.x
				a["y"] = tv.y
				path.remove_at(0)
			else:
				var dir := (tv - cv) / d
				a["x"] = cv.x + dir.x * step
				a["y"] = cv.y + dir.y * step
		else:
			a["wander_cooldown"] = int(a.get("wander_cooldown", 120)) - 1
			if int(a["wander_cooldown"]) <= 0:
				a["wander_cooldown"] = clock.randi_range(160, 380)
				var start := Vector2i(int(floor(float(a["x"]))), int(floor(float(a["y"]))))
				var dest := start + Vector2i(clock.randi_range(-3, 3), clock.randi_range(-3, 3))
				if bool(a.get("tamed", false)):
					# Keep tamed pets near the colony yard
					dest.x = clampi(dest.x, 8, 19)
					dest.y = clampi(dest.y, 14, 19)
				if map.is_passable(dest, false):
					a["path"] = map.find_path(start, dest, false, false, true)


func _step_defenses_tick() -> void:
	# 1. Spike Traps spring when hostile raiders step onto them
	var sprung_traps: Array[int] = []
	for bi in map.buildings.keys():
		var b: Dictionary = map.buildings[bi]
		var dn := str(b.get("defName", ""))
		if dn == "TrapSpike" and bool(b.get("armed", true)):
			var tc := map.cell_from_idx(int(bi))
			var tpos := Vector2(tc) + Vector2(0.5, 0.5)
			for r in raiders:
				if bool(r.get("dead", false)) or bool(r.get("downed", false)):
					continue
				if Vector2(float(r["x"]), float(r["y"])).distance_to(tpos) <= 0.68:
					var res := health.apply_damage_to_pawn(r, 42.0, "Stab", 0.25, clock)
					var dmg := float(res.get("applied", 0.0))
					map.add_filth(tc, "blood")
					push_effect("hit", float(r["x"]), float(r["y"]), "#ff7b5c", "함정! -%d" % int(round(dmg)), 1.0)
					push_audio("trap")
					sprung_traps.append(int(bi))
					break
		elif dn == "Turret_MiniTurret" and bool(b.get("powered", false)):
			b["burst_cooldown"] = maxi(0, int(b.get("burst_cooldown", 0)) - 1)
			var tc := map.cell_from_idx(int(bi))
			var tpos := Vector2(tc) + Vector2(0.5, 0.5)
			var tgt := _nearest_standing(tpos, raiders)
			if tgt.is_empty():
				# Also target manhunter animals
				for a in animals:
					if not bool(a.get("dead", false)) and bool(a.get("manhunter", false)):
						if tpos.distance_to(Vector2(float(a["x"]), float(a["y"]))) <= 15.5:
							tgt = a
							break
			if not tgt.is_empty():
				var gpos := Vector2(float(tgt["x"]), float(tgt["y"]))
				var dist := tpos.distance_to(gpos)
				if dist <= 15.5:
					b["aim_angle"] = (gpos - tpos).angle()
					if int(b["burst_cooldown"]) <= 0:
						b["burst_cooldown"] = 48
						push_effect("shot", tpos.x, tpos.y - 0.1, "#ffe47a", "", 0.30, gpos.x, gpos.y - 0.1)
						push_audio("turret_shot")
						var cover := health.compute_cover_block_chance(tc, Vector2i(int(floor(gpos.x)), int(floor(gpos.y))), map)
						var hit_p := clampf((0.72 - dist * 0.02) * (1.0 - cover), 0.12, 0.85)
						if clock.randf() <= hit_p:
							if tgt.has("species"):
								damage_animal(tgt, 11.0)
							else:
								var dres := health.apply_damage_to_pawn(tgt, 11.0, "Bullet", 0.16, clock)
								var app := float(dres.get("applied", 0.0))
								if app > 0.0:
									map.add_filth(Vector2i(int(floor(gpos.x)), int(floor(gpos.y))), "blood")
									push_effect("hit", gpos.x, gpos.y, "#ff9366", "포탑 -%d" % int(round(app)), 0.8)
								else:
									push_effect("hit", gpos.x, gpos.y, "#9cc9e8", "방어!", 0.65)
						else:
							push_effect("hit", gpos.x + (clock.randf() - 0.5) * 0.4, gpos.y, "#b8c0b4", "빗나감", 0.45)

	for bi in sprung_traps:
		var tc := map.cell_from_idx(bi)
		map.buildings.erase(bi)
		production.place_blueprint(map, tc, "TrapSpike", "Steel")


func _step_combat_tick() -> void:
	# Age & prune visual combat/action effects
	var dt := 1.0 / float(RWorldClock.TICKS_PER_REAL_SECOND)
	for i in range(effects.size() - 1, -1, -1):
		var ef: Dictionary = effects[i]
		ef["age"] = float(ef.get("age", 0.0)) + dt
		if float(ef["age"]) >= float(ef.get("life", 0.75)):
			effects.remove_at(i)

	if raiders.is_empty():
		return

	# Step raiders: pursue and engage standing colonists
	for r in raiders:
		if bool(r.get("dead", false)) or bool(r.get("downed", false)):
			continue
		r["combat_cooldown"] = maxi(0, int(r.get("combat_cooldown", 0)) - 1)
		var target := _nearest_standing(Vector2(float(r["x"]), float(r["y"])), colonists)
		if target.is_empty():
			continue
		var wdef := _primary_weapon_def(r)
		var ws: Dictionary = WEAPON_STATS.get(wdef, WEAPON_STATS["Gun_Autopistol"])
		var rpos := Vector2(float(r["x"]), float(r["y"]))
		var tpos := Vector2(float(target["x"]), float(target["y"]))
		var dist := rpos.distance_to(tpos)
		if dist <= float(ws["range"]):
			r["job"] = null
			r["facing"] = _facing_from_vec(tpos - rpos)
			if int(r["combat_cooldown"]) <= 0:
				_perform_attack(r, target, wdef, ws)
		else:
			_move_raider_toward(r, Vector2i(int(floor(tpos.x)), int(floor(tpos.y))))

	# Step drafted colonists: engage attack_target_id or nearest standing raider in range
	for c in colonists:
		if bool(c.get("dead", false)) or bool(c.get("downed", false)):
			continue
		c["combat_cooldown"] = maxi(0, int(c.get("combat_cooldown", 0)) - 1)
		if not bool(c.get("drafted", false)):
			continue
		if int(c["combat_cooldown"]) > 0:
			continue
		var target := _find_standing_by_id(raiders, str(c.get("attack_target_id", "")))
		if target.is_empty():
			target = _nearest_standing(Vector2(float(c["x"]), float(c["y"])), raiders)
		if target.is_empty():
			continue
		var wdef := _primary_weapon_def(c)
		var ws: Dictionary = WEAPON_STATS.get(wdef, WEAPON_STATS["Gun_BoltActionRifle"])
		var cpos := Vector2(float(c["x"]), float(c["y"]))
		var tpos := Vector2(float(target["x"]), float(target["y"]))
		var dist := cpos.distance_to(tpos)
		if dist <= float(ws["range"]):
			c["facing"] = _facing_from_vec(tpos - cpos)
			_perform_attack(c, target, wdef, ws)


func _move_raider_toward(raider: Dictionary, goal_cell: Vector2i) -> void:
	var job: Variant = raider.get("job")
	var need_repath: bool = true
	if job is Dictionary:
		var jp: Array = job.get("path", [])
		need_repath = jp.is_empty() or (clock.ticks_game % 90 == 0)
	if need_repath:
		var start := Vector2i(int(floor(float(raider["x"]))), int(floor(float(raider["y"]))))
		var path := map.find_path(start, goal_cell, true, true, true)
		if path.is_empty():
			path = map.find_path(start, Vector2i(13, 14), true, true, false)
		raider["job"] = {"type": "Assault", "stage": "goto", "target_cell": goal_cell, "path": path, "progress": 0.0, "total": 1.0}
	var path: Array = raider["job"].get("path", [])
	if path.is_empty():
		return
	var caps := health.evaluate_capacities(raider)
	var move_speed := maxf(stats.get_pawn_stat(raider, "MoveSpeed", caps) * 0.78, 0.5)
	var travel := move_speed / float(RWorldClock.TICKS_PER_REAL_SECOND)
	var next_c: Vector2i = path[0]
	var target_v := Vector2(next_c) + Vector2(0.5, 0.5)
	var cur_v := Vector2(float(raider["x"]), float(raider["y"]))
	var d := cur_v.distance_to(target_v)
	if d > 1e-4:
		raider["facing"] = _facing_from_vec(target_v - cur_v)
	if d <= travel + 1e-4:
		raider["x"] = target_v.x
		raider["y"] = target_v.y
		path.remove_at(0)
	else:
		var dir := (target_v - cur_v) / d
		raider["x"] = cur_v.x + dir.x * travel
		raider["y"] = cur_v.y + dir.y * travel


func _perform_attack(attacker: Dictionary, target: Dictionary, weapon_def: String, ws: Dictionary) -> void:
	attacker["combat_cooldown"] = int(ws.get("cooldown", 75))
	var ax := float(attacker["x"])
	var ay := float(attacker["y"])
	var tx := float(target["x"])
	var ty := float(target["y"])
	var is_melee := bool(ws.get("melee", false))
	var hit_chance := 0.75
	if not is_melee:
		var t_cell := Vector2i(int(floor(tx)), int(floor(ty)))
		var report := health.compute_shot_report(attacker, t_cell, weapon_def, map, ecology.weather_accuracy_multiplier(), 1.0, bool(target.get("downed", false)))
		hit_chance = float(report["totalHitChance"])
		var tracer_col := "#ff9472" if bool(attacker.get("hostile", false)) else "#f8e29b"
		push_effect("shot", ax, ay - 0.1, tracer_col, "", 0.35, tx, ty - 0.1)
		push_audio("shot")
		mind.learn_skill(attacker, "Shooting", 45.0)
	else:
		var m_skill := int(attacker.get("skills", {}).get("Melee", {}).get("level", 5))
		hit_chance = clampf(0.55 + float(m_skill) * 0.025, 0.35, 0.92)
		mind.learn_skill(attacker, "Melee", 45.0)

	if clock.randf() <= hit_chance:
		var dmg_res := health.apply_damage_to_pawn(target, float(ws["damage"]), str(ws["damageDef"]), float(ws["ap"]), clock)
		var applied := float(dmg_res.get("applied", 0.0))
		if applied <= 0.0:
			push_effect("hit", tx, ty, "#9cc9e8", "방어!", 0.7)
		else:
			if applied >= 3.0:
				map.add_filth(Vector2i(int(floor(tx)), int(floor(ty))), "blood")
			push_effect("hit", tx, ty, "#f2785c", "-%d" % int(round(applied)), 0.8)
			push_audio("hit")
			if bool(dmg_res.get("killed", false)):
				push_effect("hit", tx, ty - 0.2, "#ff5544", "사망", 1.1)
	else:
		push_effect("hit", tx + (clock.randf() - 0.5) * 0.4, ty + (clock.randf() - 0.5) * 0.4, "#b8c0b4", "빗나감", 0.55)


static func _facing_from_vec(v: Vector2) -> String:
	if absf(v.x) > absf(v.y):
		return "east" if v.x >= 0.0 else "west"
	return "south" if v.y >= 0.0 else "north"


func _primary_weapon_def(pawn: Dictionary) -> String:
	var pri: Variant = pawn.get("equipment", {}).get("primary")
	if pri is Dictionary:
		return str(pri.get("defName", "Gun_Autopistol"))
	return "MeleeWeapon_Club"


func _nearest_standing(from_pos: Vector2, group: Array) -> Dictionary:
	var best: Dictionary = {}
	var best_d := 999999.0
	for p in group:
		if bool(p.get("dead", false)) or bool(p.get("downed", false)):
			continue
		var d := from_pos.distance_to(Vector2(float(p["x"]), float(p["y"])))
		if d < best_d:
			best_d = d
			best = p
	return best


func _find_standing_by_id(group: Array, pid: String) -> Dictionary:
	if pid.is_empty():
		return {}
	for p in group:
		if str(p.get("id", "")) == pid and not bool(p.get("dead", false)) and not bool(p.get("downed", false)):
			return p
	return {}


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
		"animals_count": animals.size(),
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
	var serialized_animals: Array = []
	for a in animals:
		var acopy: Dictionary = a.duplicate(true)
		if acopy.get("path") is Array:
			var parr: Array = []
			for pt in acopy["path"]:
				parr.append([pt.x, pt.y] if pt is Vector2i else pt)
			acopy["path"] = parr
		serialized_animals.append(acopy)
	return {
		"schema_version": 3,
		"format": "rworld-sim-save",
		"clock": clock.to_dict(),
		"map": map.to_dict(),
		"production": production.to_dict(),
		"story": story.to_dict(),
		"reservations": ai.reservations.duplicate(true),
		"weather": ecology.cur_weather,
		"weather_age_ticks": ecology.weather_age_ticks,
		"weather_duration_ticks": ecology.weather_duration_ticks,
		"auto_cook_enabled": auto_cook_enabled,
		"meal_target_count": meal_target_count,
		"colonists": serialized_colonists,
		"raiders": serialized_raiders,
		"animals": serialized_animals,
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
	auto_cook_enabled = bool(d.get("auto_cook_enabled", false))
	meal_target_count = int(d.get("meal_target_count", 16))
	colonists.clear()
	for p in d.get("colonists", []):
		colonists.append(_deserialize_pawn(p))
	raiders.clear()
	for r in d.get("raiders", []):
		raiders.append(_deserialize_pawn(r))
	animals.clear()
	for a in d.get("animals", []):
		var ac: Dictionary = a.duplicate(true)
		if ac.get("path") is Array:
			var parr: Array[Vector2i] = []
			for pt in ac["path"]:
				if pt is Array and pt.size() >= 2:
					parr.append(Vector2i(int(pt[0]), int(pt[1])))
				elif pt is Vector2i:
					parr.append(pt)
			ac["path"] = parr
		animals.append(ac)
	effects.clear()
	audio_events.clear()
	env.compute_outdoor_temp(clock)
	env.rebuild_rooms(map)
	env.step_power_and_fuel(map, clock, 1)
	map.update_glow_grid(clock.cur_sky_glow())


func _serialize_pawn(p: Dictionary) -> Dictionary:
	var copy: Dictionary = p.duplicate(true)
	if copy.get("job") is Dictionary:
		var j: Dictionary = copy["job"]
		for cell_key in ["target_cell", "dest_cell"]:
			if j.get(cell_key) is Vector2i:
				var tc: Vector2i = j[cell_key]
				j[cell_key] = [tc.x, tc.y]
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
		for cell_key in ["target_cell", "dest_cell"]:
			var tc: Variant = j.get(cell_key)
			if tc is Array and tc.size() >= 2:
				j[cell_key] = Vector2i(int(tc[0]), int(tc[1]))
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


func _create_colonist(p_name: String, pos: Vector2, skill_overrides: Dictionary, traits: Array, appearance: Dictionary = {}) -> Dictionary:
	var p := {
		"id": clock.next_id("pawn"),
		"name": p_name,
		"race": "Human",
		"hostile": false,
		"x": pos.x,
		"y": pos.y,
		"facing": "south",
		"traits": traits,
		"appearance": appearance,
		"equipment": {
			"primary": {"defName": "Gun_BoltActionRifle", "stuff": "", "quality": "Normal", "hp": 100.0},
			"apparel": [{"defName": "Apparel_FlakVest", "stuff": "", "quality": "Normal", "hp": 200.0}],
		},
		"work_priorities": {
			"Firefighter": 1, "Doctor": 1, "Construction": 2, "Growing": 2,
			"Mining": 2, "PlantCutting": 2, "Hunting": 2, "Handling": 2,
			"Cooking": 2, "Crafting": 3, "Hauling": 3, "Research": 2,
		},
		"drafted": false,
		"sleeping": false,
		"job": null,
		"carry": null,
		"combat_cooldown": 0,
		"attack_target_id": "",
	}
	mind.init_pawn_mind(p)
	health.init_pawn_health(p)
	for sk in skill_overrides.keys():
		if p["skills"].has(sk):
			p["skills"][sk]["level"] = int(skill_overrides[sk])
			p["skills"][sk]["passion"] = "Major" if int(skill_overrides[sk]) >= 10 else "Minor"
	return p
