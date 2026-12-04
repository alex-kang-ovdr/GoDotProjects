class_name RWorldSimulation
extends RefCounted

## Unified Defs-driven Godot 4 simulation core reproducing R_world (RimWorld Core / Verse) logic.
## Phase 8: Deep Drill & Ground-Penetrating Scanner + Wind Turbine & Space Weather (Eclipse/SolarFlare)
## + Rare Thrumbo & Thrumbo Horn + Heavy Autocannon & Uranium Slug Sniper Turret Battery.

const WEAPON_STATS := {
	"Gun_BoltActionRifle": {"range": 17.0, "damage": 18.0, "ap": 0.27, "cooldown": 95, "damageDef": "Bullet", "melee": false, "tracer": "#f8e29b"},
	"Gun_AssaultRifle": {"range": 15.0, "damage": 11.0, "ap": 0.16, "cooldown": 45, "damageDef": "Bullet", "melee": false, "tracer": "#f8e29b"},
	"Gun_ChargeRifle": {"range": 16.5, "damage": 16.0, "ap": 0.38, "cooldown": 36, "damageDef": "Bullet", "melee": false, "tracer": "#68f0ff"},
	"Gun_Autopistol": {"range": 12.0, "damage": 10.0, "ap": 0.15, "cooldown": 65, "damageDef": "Bullet", "melee": false, "tracer": "#ff9472"},
	"MeleeWeapon_Club": {"range": 1.65, "damage": 13.0, "ap": 0.18, "cooldown": 75, "damageDef": "Blunt", "melee": true, "tracer": "#ff9472"},
	"Insect_Mandibles": {"range": 1.65, "damage": 15.0, "ap": 0.26, "cooldown": 58, "damageDef": "Cut", "melee": true, "tracer": "#95e86b"},
	"Mech_ScytherBlade": {"range": 1.75, "damage": 20.0, "ap": 0.35, "cooldown": 55, "damageDef": "Cut", "melee": true, "tracer": "#7be8ff"},
	"Gun_ChargeLance": {"range": 20.0, "damage": 26.0, "ap": 0.45, "cooldown": 105, "damageDef": "Bullet", "melee": false, "tracer": "#64e8ff"},
	"Gun_HeavyChargeBlaster": {"range": 16.5, "damage": 16.0, "ap": 0.28, "cooldown": 42, "damageDef": "Bullet", "melee": false, "tracer": "#5cd4ff"},
	"Gun_ThumpCannon": {"range": 13.5, "damage": 24.0, "ap": 0.50, "cooldown": 75, "damageDef": "Bomb", "melee": false, "tracer": "#94f2ff"},
	"Weapon_GrenadeFrag": {"range": 10.5, "damage": 28.0, "ap": 0.32, "cooldown": 80, "damageDef": "Bomb", "melee": false, "tracer": "#ffbc6e"},
	"Gun_DoomsdayRocket": {"range": 26.0, "damage": 98.0, "ap": 0.85, "cooldown": 180, "damageDef": "Bomb", "melee": false, "tracer": "#ff6a3d"},
	"Gun_TripleRocket": {"range": 24.0, "damage": 58.0, "ap": 0.65, "cooldown": 150, "damageDef": "Bomb", "melee": false, "tracer": "#ff9248"},
	"Weapon_GrenadeEMP": {"range": 10.5, "damage": 0.0, "ap": 1.0, "cooldown": 80, "damageDef": "EMP", "melee": false, "tracer": "#5ed8ff"},
	"MeleeWeapon_LongSword": {"range": 1.85, "damage": 28.0, "ap": 0.44, "cooldown": 46, "damageDef": "Cut", "melee": true, "tracer": "#9ee8ff"},
	"MeleeWeapon_Mace": {"range": 1.75, "damage": 22.0, "ap": 0.50, "cooldown": 52, "damageDef": "Blunt", "melee": true, "tracer": "#ffe082"},
	"Gun_SmokeLauncher": {"range": 18.0, "damage": 0.0, "ap": 0.0, "cooldown": 85, "damageDef": "Smoke", "melee": false, "tracer": "#d8dce0"},
	"Gun_IncendiaryLauncher": {"range": 19.5, "damage": 18.0, "ap": 0.25, "cooldown": 68, "damageDef": "Flame", "melee": false, "tracer": "#ff7830", "incendiary_burst": true},
	"Gun_Minigun": {"range": 22.9, "damage": 11.0, "ap": 0.18, "cooldown": 42, "damageDef": "Bullet", "melee": false, "tracer": "#ffd966", "minigun_volley": true},
	"Gun_SniperRifle": {"range": 31.5, "damage": 40.0, "ap": 0.38, "cooldown": 62, "damageDef": "Bullet", "melee": false, "tracer": "#fff4b8", "sniper_shot": true},
	"Gun_ChainShotgun": {"range": 13.0, "damage": 18.0, "ap": 0.16, "cooldown": 46, "damageDef": "Bullet", "melee": false, "tracer": "#ffcf66", "shotgun_burst": true},
	"Gun_HeavySMG": {"range": 22.5, "damage": 12.0, "ap": 0.18, "cooldown": 40, "damageDef": "Bullet", "melee": false, "tracer": "#ffe088", "smg_burst": true},
	"Weapon_GrenadeMolotov": {"range": 12.5, "damage": 10.0, "ap": 0.10, "cooldown": 74, "damageDef": "Flame", "melee": false, "tracer": "#ff6a28", "molotov_throw": true},
	"Bow_Great": {"range": 24.0, "damage": 17.0, "ap": 0.15, "cooldown": 64, "damageDef": "Arrow", "melee": false, "tracer": "#d6b888", "bow_shot": true},
	"Bow_Recurve": {"range": 21.0, "damage": 14.0, "ap": 0.12, "cooldown": 56, "damageDef": "Arrow", "melee": false, "tracer": "#d6b888", "bow_shot": true},
	"MeleeWeapon_Spear": {"range": 1.85, "damage": 23.0, "ap": 0.34, "cooldown": 54, "damageDef": "Stab", "melee": true, "tracer": "#e0cca0"},
	"MeleeWeapon_Ikwa": {"range": 1.65, "damage": 18.0, "ap": 0.28, "cooldown": 44, "damageDef": "Stab", "melee": true, "tracer": "#e0cca0"},
}
const ANIMAL_SPECIES := {
	"LabradorRetriever": {"label": "래브라도 리트리버", "hp": 55.0, "speed": 4.8, "meat": 24, "leather": 18, "wildness": 0.0, "predator": false, "sprite": "labrador/labrador"},
	"Muffalo": {"label": "머팔로", "hp": 110.0, "speed": 4.2, "meat": 65, "leather": 40, "wildness": 0.60, "predator": false, "sprite": "muffalo/muffalo"},
	"Deer": {"label": "사슴", "hp": 65.0, "speed": 5.2, "meat": 45, "leather": 28, "wildness": 0.65, "predator": false, "sprite": "deer/deermale"},
	"Hare": {"label": "산토끼", "hp": 24.0, "speed": 5.5, "meat": 16, "leather": 10, "wildness": 0.50, "predator": false, "sprite": "hare/hare"},
	"Turkey": {"label": "칠면조", "hp": 32.0, "speed": 3.8, "meat": 22, "leather": 12, "wildness": 0.55, "predator": false, "sprite": "turkey/turkeytom"},
	"Wolf_Timber": {"label": "회색 늑대", "hp": 72.0, "speed": 5.4, "meat": 35, "leather": 26, "wildness": 0.82, "predator": true, "sprite": "wolf_timber/wolf_timber", "damage": 11.0},
	"Warg": {"label": "워그", "hp": 95.0, "speed": 5.2, "meat": 42, "leather": 28, "wildness": 0.90, "predator": true, "sprite": "warg/warg", "damage": 15.0},
	"Bear_Grizzly": {"label": "회색불곰", "hp": 210.0, "speed": 4.6, "meat": 110, "leather": 55, "wildness": 0.80, "predator": true, "sprite": "bear/bear", "damage": 18.0},
	"Boomalope": {"label": "폭탄사슴", "hp": 88.0, "speed": 4.3, "meat": 50, "leather": 30, "wildness": 0.70, "predator": false, "sprite": "boomalope/boomalope"},
	"Alphabeaver": {"label": "알파 비버", "hp": 58.0, "speed": 4.5, "meat": 34, "leather": 22, "wildness": 0.72, "predator": false, "sprite": "beaver/beaver", "damage": 10.0},
	"Thrumbo": {"label": "트럼보", "hp": 400.0, "speed": 5.0, "meat": 140, "leather": 80, "wildness": 0.98, "predator": false, "sprite": "thrumbo/thrumbo", "damage": 24.0},
}
const MECH_SPECS := {
	"Mech_Scyther": {"name": "사이더", "sprite": "scyther", "weapon": "Mech_ScytherBlade", "speed": 5.0, "armor": 0.55, "hp_scale": 1.15},
	"Mech_Lancer": {"name": "랜서", "sprite": "lancer", "weapon": "Gun_ChargeLance", "speed": 4.4, "armor": 0.60, "hp_scale": 1.10},
	"Mech_CentipedeBlaster": {"name": "센티피드", "sprite": "centipedegunner", "weapon": "Gun_HeavyChargeBlaster", "speed": 2.4, "armor": 0.78, "hp_scale": 2.40},
	"Mech_CentipedeBurner": {"name": "인페르노 센티피드", "sprite": "centipedeburner", "weapon": "Gun_IncendiaryLauncher", "speed": 2.4, "armor": 0.78, "hp_scale": 2.45},
	"Mech_Termite": {"name": "터마이트 파쇄기", "sprite": "termite", "weapon": "Gun_ThumpCannon", "speed": 2.9, "armor": 0.68, "hp_scale": 1.85},
	"Mech_Pikeman": {"name": "파이크맨 포병", "sprite": "pikeman", "weapon": "Gun_ChargeLance", "speed": 3.2, "armor": 0.50, "hp_scale": 1.05},
}
const INSECT_SPECS := {
	"Megaspider": {"name": "메가스파이더", "sprite": "megaspider/megaspider", "speed": 4.5, "armor": 0.36, "hp_scale": 1.45},
	"Spelopede": {"name": "스펠로피드", "sprite": "spelopede/spelopede", "speed": 4.7, "armor": 0.22, "hp_scale": 0.95},
	"Megascarab": {"name": "메가스카라브", "sprite": "megascarab/megascarab", "speed": 4.9, "armor": 0.28, "hp_scale": 0.55},
}
const BIOME_SPECS := {
	"TemperateForest": {"label": "온대림", "base_temp": 19.5, "season_amp": 12.0},
	"Desert": {"label": "사막", "base_temp": 31.0, "season_amp": 10.0},
	"AridShrubland": {"label": "건조 관목지", "base_temp": 26.5, "season_amp": 11.0},
	"BorealForest": {"label": "아한대림", "base_temp": 4.0, "season_amp": 14.0},
	"TropicalRainforest": {"label": "열대 우림", "base_temp": 27.5, "season_amp": 5.5},
	"TemperateSwamp": {"label": "온대 늪지", "base_temp": 17.0, "season_amp": 11.0},
	"Tundra": {"label": "툰드라", "base_temp": -3.0, "season_amp": 15.0},
	"IceSheet": {"label": "빙상", "base_temp": -16.0, "season_amp": 14.0},
}

var db: DefsDatabase
var clock: RWorldClock
var stats: RWorldStats
var map: RWorldMap
var mapgen: RWorldMapGenerator
var mapgen_info: Dictionary = {}
var env: RWorldEnvPower
var mind: RWorldMind
var health: RWorldHealthCombat
var ecology: RWorldEcology
var production: RWorldProduction
var ai: RWorldAI
var story: RWorldStoryEconomy

var colonists: Array = []
var raiders: Array = []
var allies: Array = []
var prisoners: Array = []
var refugees: Array = []
var animals: Array = []
var projectiles: Array = []
var effects: Array = []
var flecks: Array = []
var _vfx_rng: int = 987654321
var rea_shader_enabled: bool = true
var letters: Array = []
var audio_events: Array = []
var world_nodes: Array = []
var ship_reactor_state: String = "none" # "none", "idle", "charging", "ready", "launched"
var ship_charge_progress: float = 0.0
var ancient_danger_state: String = "none" # "none", "sealed", "opened"
var ancient_danger_rect: Array = [] # [x0, y0, w, h]
var social_relations: Dictionary = {} # "idA|idB" -> {opinion: int, relation: String}
var orbital_ship: Dictionary = {} # {name, kind, silver}
var drop_pods: Array = [] # Array[{id, x, y, z, ascending, cargo, progress, mechanoid}]
var psychic_ship_cell: Array = [] # [x, y] when active
var defoliator_ship_cell: Array = [] # [x, y] when active
var defoliator_radius: float = 0.0
var deep_ore_grid: Dictionary = {} # cell_idx -> {defName, count}
var smoke_clouds: Array = [] # Array[{id, x, y, radius, ticks_left}]
var victory: bool = false
var auto_cook_enabled: bool = false
var meal_target_count: int = 16


func _init(seed_value: int = 314159, map_w: int = 32, map_h: int = 24, biome: String = "TemperateForest") -> void:
	db = DefsDatabase.new()
	clock = RWorldClock.new(seed_value)
	stats = RWorldStats.new(db)
	map = RWorldMap.new(db, map_w, map_h, biome)
	mapgen = RWorldMapGenerator.new()
	env = RWorldEnvPower.new()
	mind = RWorldMind.new(db, stats)
	health = RWorldHealthCombat.new(db, stats)
	ecology = RWorldEcology.new(db)
	production = RWorldProduction.new(db, stats)
	ai = RWorldAI.new()
	story = RWorldStoryEconomy.new(db, stats)


func setup_crashlanded_colony() -> void:
	# 1. Generate biome landscape & climate
	var bspec: Dictionary = BIOME_SPECS.get(map.biome_def_name, BIOME_SPECS["TemperateForest"])
	env.base_tile_temp = float(bspec["base_temp"])
	env.seasonal_amplitude = float(bspec["season_amp"])
	_generate_biome_landscape(map.biome_def_name)

	env.compute_outdoor_temp(clock)
	map.update_glow_grid(clock.cur_sky_glow())

	# 2. Build 7x5 starter wooden cabin at (10..16, 10..14) with Door at (13, 14)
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

	# 2b. Dedicated 5x3 Prison Cell right north of cabin at (11..15, 6..8) with Door at (13, 8) and Prisoner Bed at (13, 7)
	for x in range(11, 16):
		for y in range(6, 9):
			var pc := Vector2i(x, y)
			var pci := map.idx(pc)
			map.plants.erase(pci)
			map.buildings.erase(pci)
			var on_edge := (x == 11 or x == 15 or y == 6 or y == 8)
			if not on_edge:
				map.terrain_grid[pci] = "WoodPlankFloor"
				continue
			var pdn := "Door" if (x == 13 and y == 8) else "Wall"
			_spawn_building(pc, pdn, "WoodLog")
	var pbed := _spawn_building(Vector2i(13, 7), "Bed", "WoodLog")
	pbed["prisoner"] = true
	var ptorch := _spawn_building(Vector2i(12, 7), "TorchLamp", "WoodLog")
	ptorch["fuel"] = 30.0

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

	# Exterior power network, defense (Mini-Turret, Mortar, Sandbags, Spike Traps), light & recreation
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
	# Mini-Turret + Mortar Artillery + 2 Steel Spike Traps
	var turret := _spawn_building(Vector2i(19, 13), "Turret_MiniTurret", "Steel")
	turret["aim_angle"] = 0.0
	turret["burst_cooldown"] = 0
	var mortar := _spawn_building(Vector2i(17, 9), "Turret_Mortar", "Steel")
	mortar["aim_angle"] = 0.0
	mortar["reload_cooldown"] = 0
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

	# 4. Starting crashlanded supplies + High-Explosive Mortar Shells
	map.add_item_at(Vector2i(12, 12), {"id": clock.next_id("itm"), "defName": "Silver", "count": 800, "rot_progress": 0.0})
	map.add_item_at(Vector2i(12, 12), {"id": clock.next_id("itm"), "defName": "WoodLog", "count": 200, "rot_progress": 0.0})
	map.add_item_at(Vector2i(13, 12), {"id": clock.next_id("itm"), "defName": "Steel", "count": 250, "rot_progress": 0.0})
	map.add_item_at(Vector2i(13, 12), {"id": clock.next_id("itm"), "defName": "ComponentIndustrial", "count": 30, "rot_progress": 0.0})
	map.add_item_at(Vector2i(14, 12), {"id": clock.next_id("itm"), "defName": "MealSurvivalPack", "count": 30, "rot_progress": 0.0})
	map.add_item_at(Vector2i(14, 12), {"id": clock.next_id("itm"), "defName": "MedicineIndustrial", "count": 15, "rot_progress": 0.0})
	map.add_item_at(Vector2i(14, 12), {"id": clock.next_id("itm"), "defName": "Shell_HighExplosive", "count": 8, "rot_progress": 0.0})
	map.add_item_at(Vector2i(14, 12), {"id": clock.next_id("itm"), "defName": "BionicArm", "count": 1, "rot_progress": 0.0})
	map.add_item_at(Vector2i(14, 12), {"id": clock.next_id("itm"), "defName": "BionicLeg", "count": 1, "rot_progress": 0.0})
	map.add_item_at(Vector2i(14, 12), {"id": clock.next_id("itm"), "defName": "BionicEye", "count": 1, "rot_progress": 0.0})
	map.add_item_at(Vector2i(13, 13), {"id": clock.next_id("itm"), "defName": "RawRice", "count": 60, "rot_progress": 0.0})
	map.add_item_at(Vector2i(18, 15), {"id": clock.next_id("itm"), "defName": "WoodLog", "count": 35, "rot_progress": 0.0})
	map.add_item_at(Vector2i(17, 15), {"id": clock.next_id("itm"), "defName": "Steel", "count": 25, "rot_progress": 0.0})

	env.rebuild_rooms(map)
	env.step_power_and_fuel(map, clock, 1)

	# 5. Create 3 distinct colonists
	colonists.clear()
	raiders.clear()
	allies.clear()
	prisoners.clear()
	animals.clear()
	projectiles.clear()
	effects.clear()
	letters.clear()
	audio_events.clear()
	ship_reactor_state = "none"
	ship_charge_progress = 0.0
	ancient_danger_state = "none"
	ancient_danger_rect = []
	orbital_ship = {}
	drop_pods.clear()
	psychic_ship_cell = []
	defoliator_ship_cell = []
	defoliator_radius = 0.0
	deep_ore_grid.clear()
	smoke_clouds.clear()
	env.game_condition = ""
	env.wind_intensity = 0.85
	victory = false
	_init_world_nodes()
	if map.width >= 40 and map.height >= 28:
		spawn_ancient_danger(Vector2i(32, 18))
		var geyser_c := Vector2i(20, 7)
		if map.in_bounds(geyser_c):
			map.plants.erase(map.idx(geyser_c))
			_spawn_building(geyser_c, "SteamGeyser", "")
	colonists.append(_create_colonist(
		"서윤", Vector2(12.5, 13.5),
		{"Construction": 10, "Crafting": 9, "Shooting": 9, "Mining": 7, "Animals": 6},
		[{"defName": "Industriousness", "degree": 1}],
		{"gender": "female", "body_type": "female", "head_type": "female_average_normal", "hair_style": "bob", "hair_color": "#2f2421", "skin_color": "#f1cfb4", "apparel_color": "#6f8660", "apparel_type": "flakjacket", "role": "건설·사수"}
	))
	colonists.append(_create_colonist(
		"도현", Vector2(13.5, 13.5),
		{"Plants": 11, "Cooking": 10, "Social": 11, "Mining": 8, "Animals": 9},
		[{"defName": "GreatMemory", "degree": 0}],
		{"gender": "male", "body_type": "male", "head_type": "male_average_normal", "hair_style": "bravo", "hair_color": "#3d2c20", "skin_color": "#e6be9c", "apparel_color": "#b48a5a", "apparel_type": "duster", "role": "농사·간수"}
	))
	colonists.append(_create_colonist(
		"미나", Vector2(14.5, 13.5),
		{"Medicine": 12, "Intellectual": 11, "Shooting": 9, "Crafting": 6, "Animals": 5},
		[{"defName": "Sanguine", "degree": 0}],
		{"gender": "female", "body_type": "thin", "head_type": "female_narrow_normal", "hair_style": "braidbun", "hair_color": "#583024", "skin_color": "#f4d6be", "apparel_color": "#588086", "apparel_type": "flakvest", "role": "의료·연구"}
	))

	_spawn_initial_wildlife()
	_init_social_relations()
	var biome_ko := str(BIOME_SPECS.get(map.biome_def_name, {}).get("label", map.biome_def_name))
	push_letter("info", "정착지 착륙", "변방 행성 착륙 (%s)" % biome_ko, "3명의 정착민과 반려견 바둑이가 %s 지대에 착륙했습니다. 정착지를 키워 탈출 우주선을 완성하세요." % biome_ko)


func _init_social_relations() -> void:
	social_relations.clear()
	if colonists.size() >= 3:
		set_social_relation(str(colonists[0]["id"]), str(colonists[1]["id"]), 48, "연인")
		set_social_relation(str(colonists[0]["id"]), str(colonists[2]["id"]), 36, "단짝 친구")
		set_social_relation(str(colonists[1]["id"]), str(colonists[2]["id"]), 28, "동료")


func _rel_key(a_id: String, b_id: String) -> String:
	return ("%s|%s" % [a_id, b_id]) if a_id < b_id else ("%s|%s" % [b_id, a_id])


func set_social_relation(a_id: String, b_id: String, opinion: int, relation: String = "동료") -> void:
	if a_id == b_id or a_id.is_empty() or b_id.is_empty():
		return
	social_relations[_rel_key(a_id, b_id)] = {"opinion": clampi(opinion, -100, 100), "relation": relation}


func get_social_relation(a_id: String, b_id: String) -> Dictionary:
	return social_relations.get(_rel_key(a_id, b_id), {"opinion": 15, "relation": "동료"})


func _init_world_nodes() -> void:
	world_nodes = [
		{"id": "colony", "name": "변방 정착지 (아군)", "biome": map.biome_def_name, "faction": "Player", "icon": "current", "nx": 0.44, "ny": 0.48},
		{"id": "outlander", "name": "외지인 시민 정착지", "biome": "TemperateForest", "faction": "OutlanderCivil", "icon": "settlement", "nx": 0.74, "ny": 0.36},
		{"id": "tribe", "name": "평화로운 부족 마을", "biome": "AridShrubland", "faction": "TribeCivil", "icon": "tribal", "nx": 0.19, "ny": 0.60},
		{"id": "desert_outpost", "name": "사막 오아시스 기지", "biome": "Desert", "faction": "OutlanderRough", "icon": "settlement", "nx": 0.56, "ny": 0.80},
		{"id": "pirate", "name": "붉은 해적 요새", "biome": "AridShrubland", "faction": "Pirate", "icon": "settlement", "nx": 0.82, "ny": 0.62},
		{"id": "ice_beacon", "name": "극지 빙상 구조선 신호지", "biome": "IceSheet", "faction": "Mechanoid", "icon": "settlement", "nx": 0.54, "ny": 0.14},
		{"id": "boreal_camp", "name": "아한대 사냥 캠프", "biome": "BorealForest", "faction": "TribeCivil", "icon": "tribal", "nx": 0.22, "ny": 0.27},
	]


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
	if map.biome_def_name == "Desert" or map.biome_def_name == "AridShrubland":
		wildlife_plan = [
			["Boomalope", Vector2(23.4, 15.5), "west"],
			["Boomalope", Vector2(25.6, 11.4), "south"],
			["Muffalo", Vector2(22.2, 8.6), "west"],
			["Hare", Vector2(8.4, 16.5), "east"],
			["Turkey", Vector2(16.2, 18.2), "west"],
			["Wolf_Timber", Vector2(26.8, 17.6), "west"],
		]
	elif map.biome_def_name == "IceSheet" or map.biome_def_name == "Tundra" or map.biome_def_name == "BorealForest":
		wildlife_plan = [
			["Muffalo", Vector2(22.4, 8.8), "west"],
			["Muffalo", Vector2(24.4, 10.2), "south"],
			["Wolf_Timber", Vector2(25.5, 16.4), "west"],
			["Wolf_Timber", Vector2(7.8, 17.4), "east"],
			["Hare", Vector2(8.2, 14.2), "east"],
			["Deer", Vector2(23.0, 18.0), "west"],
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


func _generate_biome_landscape(biome: String) -> void:
	if biome == "Desert" or biome == "AridShrubland":
		_generate_desert_landscape(biome == "AridShrubland")
	elif biome == "IceSheet" or biome == "Tundra" or biome == "BorealForest":
		_generate_cold_landscape(biome)
	else:
		_generate_temperate_landscape()


func _generate_desert_landscape(is_arid: bool = false) -> void:
	var w := map.width
	var h := map.height
	var oasis := Vector2(5.2, 13.0)
	for y in range(h):
		for x in range(w):
			var c := Vector2i(x, y)
			var ci := map.idx(c)
			var n := _cell_hash(x, y, 13)
			var in_clearing := (x >= 7 and x <= 21 and y >= 6 and y <= 19)
			var d_oasis := Vector2(float(x), float(y)).distance_to(oasis)
			if d_oasis < 2.25 and not in_clearing:
				map.terrain_grid[ci] = "WaterShallow"
				continue
			elif d_oasis < 3.6 and not in_clearing:
				map.terrain_grid[ci] = "SoilRich"
				if n > 0.72:
					map.plants[ci] = {"defName": "Plant_Berry", "growth": 0.78 + n * 0.2}
				continue
			var dune := sin(float(x) * 0.24 + float(y) * 0.16) + cos(float(y) * 0.28 - float(x) * 0.12)
			if dune > 0.55:
				map.terrain_grid[ci] = "SoftSand"
			elif is_arid and dune < -0.55:
				map.terrain_grid[ci] = "Soil"
			else:
				map.terrain_grid[ci] = "Sand"
			if in_clearing:
				continue
			var ne_dist := Vector2(float(x - (w - 4)), float(y - 3)).length()
			var se_dist := Vector2(float(x - (w - 5)), float(y - (h - 4))).length()
			if ne_dist < 4.5 + n * 1.4 or (w >= 36 and se_dist < 4.0 + n * 1.2):
				map.terrain_grid[ci] = "Gravel"
				if ne_dist < 3.4 + n * 1.1 or (w >= 36 and se_dist < 3.0 + n * 0.9):
					var rock_def := "Granite"
					if n > 0.85:
						rock_def = "MineableComponentsIndustrial"
					elif n > 0.62:
						rock_def = "MineableSteel"
					_spawn_building(c, rock_def, "")
					continue
			if x >= 1 and x < w - 1 and y >= 1 and y < h - 1:
				if n > (0.94 if is_arid else 0.975):
					map.plants[ci] = {"defName": "Plant_TreeOak", "growth": 0.62 + n * 0.3}
				elif n < (0.045 if is_arid else 0.025):
					map.plants[ci] = {"defName": "Plant_Berry", "growth": 0.70 + n * 0.25}


func _generate_cold_landscape(biome: String) -> void:
	var w := map.width
	var h := map.height
	var is_ice := (biome == "IceSheet")
	var is_boreal := (biome == "BorealForest")
	for y in range(h):
		var river_cx := 3.4 + sin(float(y) * 0.22) * 1.25
		for x in range(w):
			var c := Vector2i(x, y)
			var ci := map.idx(c)
			var n := _cell_hash(x, y, 19)
			var in_clearing := (x >= 7 and x <= 21 and y >= 6 and y <= 19)
			var dist_river := absf(float(x) - river_cx)
			if dist_river <= 1.2 and not in_clearing:
				map.terrain_grid[ci] = "Ice" if is_ice else "WaterShallow"
				continue
			var patch := sin(float(x) * 0.26 + float(y) * 0.21) + cos(float(y) * 0.29 - float(x) * 0.14)
			if is_ice:
				map.terrain_grid[ci] = "Gravel" if patch < -0.85 else "Ice"
			elif is_boreal:
				map.terrain_grid[ci] = "MossyTerrain" if patch > 0.4 else ("Ice" if patch < -0.75 else "Soil")
			else:
				map.terrain_grid[ci] = "Ice" if patch > 0.2 else ("Gravel" if patch < -0.6 else "MossyTerrain")
			if in_clearing:
				continue
			var ne_dist := Vector2(float(x - (w - 4)), float(y - 3)).length()
			var nw_dist := Vector2(float(x - 10), float(y - 2)).length()
			if ne_dist < 4.6 + n * 1.4 or nw_dist < 2.8 + n * 1.0:
				map.terrain_grid[ci] = "Gravel"
				if ne_dist < 3.6 + n * 1.1 or nw_dist < 2.1 + n * 0.8:
					var rock_def := "Granite"
					if n > 0.85:
						rock_def = "MineableComponentsIndustrial"
					elif n > 0.62:
						rock_def = "MineableSteel"
					_spawn_building(c, rock_def, "")
					continue
			if x >= 1 and x < w - 1 and y >= 1 and y < h - 1 and not is_ice:
				if n > (0.85 if is_boreal else 0.94):
					map.plants[ci] = {"defName": "Plant_TreeOak", "growth": 0.66 + n * 0.3}
				elif n < 0.03:
					map.plants[ci] = {"defName": "Plant_Berry", "growth": 0.72 + n * 0.25}


func _generate_temperate_landscape() -> void:
	var w := map.width
	var h := map.height
	for y in range(h):
		var river_cx := 3.2 + sin(float(y) * 0.24) * 1.35
		for x in range(w):
			var c := Vector2i(x, y)
			var ci := map.idx(c)
			var n := _cell_hash(x, y, 7)
			var in_clearing := (x >= 7 and x <= 21 and y >= 6 and y <= 19)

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


func push_letter(kind: String, label: String, title: String, text: String) -> void:
	letters.push_front({
		"id": clock.next_id("ltr"),
		"kind": kind,  # "threat", "warning", "positive", "info"
		"label": label,
		"title": title,
		"text": text,
		"tick": clock.ticks_game,
	})
	if letters.size() > 6:
		letters.resize(6)


func dismiss_letter(letter_id: String) -> bool:
	for i in range(letters.size()):
		if str(letters[i].get("id", "")) == letter_id:
			letters.remove_at(i)
			return true
	return false


func push_effect(kind: String, x: float, y: float, color: String = "#f2d49a", text: String = "", life: float = 0.75, tx: float = 0.0, ty: float = 0.0, radius: float = 0.5) -> void:
	effects.append({
		"kind": kind,
		"x": x,
		"y": y,
		"tx": tx,
		"ty": ty,
		"color": color,
		"text": text,
		"radius": radius,
		"age": 0.0,
		"life": maxf(life, 0.1),
	})
	if effects.size() > 72:
		effects.pop_front()
	# Emit REA-reconstructed RimWorld.FleckMaker particles automatically on key combat/VFX events
	match kind:
		"explosion":
			spawn_fleck("ExplosionFlash", x, y, 0.0, 0.0, clampf(radius * 0.45, 0.9, 2.2))
			spawn_fleck_burst("Smoke", x, y, 5, 1.35, 0.45, 1.15)
			spawn_fleck_burst("MicroSparks", x, y, 6, 2.2, 0.35, 1.0)
			spawn_fleck_burst("FireGlow", x, y, 3, 0.85, 0.4, 1.05)
		"antigrain_blast":
			spawn_fleck("ExplosionFlash", x, y, 0.0, 0.0, 2.6)
			spawn_fleck("CircleFlash", x, y, 0.0, 0.0, 2.4)
			spawn_fleck_burst("FireGlow", x, y, 6, 1.6, 0.8, 1.55)
			spawn_fleck_burst("Smoke", x, y, 7, 1.5, 0.9, 1.45)
			spawn_fleck_burst("MicroSparks", x, y, 8, 2.8, 0.6, 1.25)
		"orbital_beam":
			spawn_fleck("BeamGlow", x, y, 0.0, -0.3, 1.75)
			spawn_fleck("ExplosionFlash", x, y, 0.0, 0.0, 1.85)
			spawn_fleck_burst("FireGlow", x, y, 5, 1.25, 0.75, 1.35)
			spawn_fleck_burst("MicroSparks", x, y, 6, 2.4, 0.55, 1.2)
		"emp_blast":
			spawn_fleck("BlastEMP", x, y, 0.0, 0.0, 1.65)
			spawn_fleck("CircleFlash", x, y, 0.0, 0.0, 1.45)
			spawn_fleck_burst("ArcLargeEMP", x, y, 6, 1.9, 0.6, 1.15)
		"lightning_strike":
			spawn_fleck("ExplosionFlash", x, y, 0.0, 0.0, 1.45)
			spawn_fleck_burst("ArcLargeEMP", x, y, 4, 1.6, 0.35, 1.1)
			spawn_fleck_burst("MicroSparks", x, y, 5, 2.1, 0.3, 1.0)
		"firefoam_burst":
			spawn_fleck_burst("FirefoamBurst", x, y, 5, 1.2, 0.5, 1.15)
		"smoke_burst":
			spawn_fleck_burst("Smoke", x, y, 6, 1.1, 0.6, 1.45)


func _vfx_randf() -> float:
	_vfx_rng = (_vfx_rng * 1103515245 + 12345) & 0x7fffffff
	return float(_vfx_rng) / 2147483647.0


func spawn_fleck(def_name: String, x: float, y: float, vx: float = 0.0, vy: float = 0.0, scale_mult: float = 1.0, rot: float = 0.0) -> Dictionary:
	var spec: Dictionary = RWorldReaVfxData.FLECK_SPECS.get(def_name, RWorldReaVfxData.FLECK_SPECS["Smoke"])
	var fade_in := float(spec.get("fade_in", 0.05))
	var solid := float(spec.get("solid", 0.2))
	var fade_out := float(spec.get("fade_out", 0.5))
	var total_life := maxf(0.15, fade_in + solid + fade_out)
	var col: Color = spec.get("color", Color.WHITE)
	var fl := {
		"id": "flk_%d" % _vfx_rng,
		"def": def_name,
		"texture": str(spec.get("texture", "things/mote/airpuff.png")),
		"shader": str(spec.get("shader", "alpha")),
		"x": x,
		"y": y,
		"vx": vx,
		"vy": vy,
		"age": 0.0,
		"life": total_life,
		"fade_in": fade_in,
		"solid": solid,
		"fade_out": fade_out,
		"scale": float(spec.get("scale", 1.0)) * scale_mult,
		"growth": float(spec.get("growth", 0.3)) * scale_mult,
		"rot": rot,
		"rot_vel": (_vfx_randf() - 0.5) * 2.4,
		"color": "#%s" % col.to_html(true),
	}
	flecks.append(fl)
	if flecks.size() > 140:
		flecks.pop_front()
	return fl


func spawn_fleck_burst(def_name: String, x: float, y: float, count: int = 4, speed: float = 1.4, spread: float = 0.45, scale_mult: float = 1.0) -> void:
	var min_spd := RWorldReaVfxData.get_constant("Verse.FleckThrown.MinSpeed", 0.02)
	for i in range(count):
		var ang := (TAU * float(i) / maxf(1.0, float(count))) + (_vfx_randf() - 0.5) * 0.85
		var spd := maxf(min_spd, speed * (0.45 + _vfx_randf() * 0.85))
		var ox := (_vfx_randf() - 0.5) * spread * 2.0
		var oy := (_vfx_randf() - 0.5) * spread * 2.0
		spawn_fleck(def_name, x + ox, y + oy, cos(ang) * spd, sin(ang) * spd - 0.35, scale_mult * (0.8 + _vfx_randf() * 0.45), _vfx_randf() * TAU)


func _step_flecks_tick() -> void:
	var dt := 1.0 / float(RWorldClock.TICKS_PER_REAL_SECOND)
	for i in range(flecks.size() - 1, -1, -1):
		var fl: Dictionary = flecks[i]
		var age := float(fl.get("age", 0.0)) + dt
		var life := maxf(0.1, float(fl.get("life", 0.8)))
		if age >= life:
			flecks.remove_at(i)
			continue
		fl["age"] = age
		fl["x"] = float(fl.get("x", 0.0)) + float(fl.get("vx", 0.0)) * dt
		fl["y"] = float(fl.get("y", 0.0)) + float(fl.get("vy", 0.0)) * dt
		fl["vx"] = float(fl.get("vx", 0.0)) * 0.965
		fl["vy"] = float(fl.get("vy", 0.0)) * 0.965 - 0.008
		fl["rot"] = float(fl.get("rot", 0.0)) + float(fl.get("rot_vel", 0.0)) * dt

	# Ambient REA Fleck emitters (Fire smoke/sparks + River churning water) every 18 ticks
	if clock.ticks_game % 18 == 0:
		var emitted_fire := 0
		var max_fire_fx := int(RWorldReaVfxData.get_constant("RimWorld.Fire.FireCountParticlesOff", 15.0))
		for fi_idx in map.fire_grid.keys():
			if emitted_fire >= mini(5, max_fire_fx):
				break
			var fc := map.cell_from_idx(int(fi_idx))
			var f_ent: Dictionary = map.fire_grid[fi_idx]
			var fsz := float(f_ent.get("size", 0.5))
			if _vfx_randf() < 0.65:
				spawn_fleck("Smoke", float(fc.x) + 0.5 + (_vfx_randf() - 0.5) * 0.3, float(fc.y) + 0.35, (_vfx_randf() - 0.5) * 0.35, -0.85, 0.72 + fsz * 0.35, _vfx_randf() * TAU)
			if fsz >= RWorldReaVfxData.get_constant("RimWorld.Fire.MinSizeForSpark", 1.0) * 0.5 and _vfx_randf() < 0.55:
				spawn_fleck("MicroSparks", float(fc.x) + 0.5, float(fc.y) + 0.45, (_vfx_randf() - 0.5) * 1.4, -1.35, 0.82, _vfx_randf() * TAU)
			emitted_fire += 1
		if env.game_condition == "HeatWave":
			spawn_fleck("HeatShimmer", 11.0 + _vfx_randf() * 12.0, 9.0 + _vfx_randf() * 8.0, 0.15, -0.55, 1.35, 0.0)


func _clear_rea_showcase_stage() -> void:
	effects.clear()
	flecks.clear()
	map.fire_grid.clear()
	smoke_clouds.clear()
	ecology.cur_weather = "Clear"
	for bi in map.buildings.keys().duplicate():
		var b: Dictionary = map.buildings[bi]
		var dn := str(b.get("defName", ""))
		if bool(b.get("rea_showcase", false)) or (bool(b.get("hostile_mech", false)) and dn in ["ShieldGeneratorBullets", "ShieldGeneratorMortar"]):
			map.buildings.erase(bi)


func _set_clock_hour_of_day(target_hour: float) -> void:
	# RWorldClock starts at 06:00 on tick 0, so offset by -6h
	var cur_day := int(floor(float(clock.ticks_game) / float(RWorldClock.TICKS_PER_DAY)))
	var rel_h := fposmod(target_hour - 6.0, 24.0)
	clock.ticks_game = cur_day * RWorldClock.TICKS_PER_DAY + int(round(rel_h / 24.0 * float(RWorldClock.TICKS_PER_DAY)))


func trigger_rea_shader_showcase(preset: String) -> Dictionary:
	rea_shader_enabled = true
	match preset:
		"aurora_water":
			_clear_rea_showcase_stage()
			# Night sky (22:30) + REA GameCondition_Aurora + animated river water ripple GPU shader
			_set_clock_hour_of_day(22.5)
			env.game_condition = "Aurora"
			map.update_glow_grid(RWorldReaVfxData.get_constant("RimWorld.GameCondition_Aurora.Glow", 0.25))
			# Emit churning water flecks along the river cells
			var river_fx := 0
			for y in range(2, map.height - 2, 2):
				for x in range(1, map.width - 1):
					var td := str(map.terrain_grid[map.idx(Vector2i(x, y))])
					if td.begins_with("Water") and river_fx < 12:
						spawn_fleck("WaterSplash", float(x) + 0.5, float(y) + 0.5, 0.05, 0.35, 0.95, _vfx_randf() * TAU)
						river_fx += 1
						break
			push_letter("positive", "REA 오로라·수면 셰이더", "REA 복원 SkyColorSet 오로라 + 수면 셰이더 가동!", "morluto/rea로 Assembly-CSharp.dll(1.6.9676.17735)에서 추출한 Verse.SkyManager(NightMaxCelGlow=0.10), GameCondition_Aurora(Glow=0.25, BaseBrightness=0.73), Custom/Terrain water.shader를 GPU 셰이더로 실시간 렌더링합니다.")
			push_audio("trader")
			return {"ok": true, "preset": preset, "condition": env.game_condition, "hour": clock.hour_of_day(), "flecks": flecks.size(), "message": "REA 오로라 커튼 + 수면 리플 GPU 셰이더 시연을 활성화했습니다!"}
		"shield_orbital_beam":
			_clear_rea_showcase_stage()
			# Midday showcase (13:30): Shield Belts (CompShield) + Mech Shield Domes + Orbital PowerBeam plasma shaft & shockwave GPU shaders
			_set_clock_hour_of_day(13.5)
			env.game_condition = ""
			map.update_glow_grid(clock.cur_sky_glow())
			# Equip first 3 colonists with active Shield Belts near the east firing line
			var shield_cells := [Vector2(17.5, 11.4), Vector2(17.5, 13.4), Vector2(18.6, 12.4)]
			for i in range(mini(3, colonists.size())):
				var c: Dictionary = colonists[i]
				if not bool(c.get("dead", false)):
					c["x"] = shield_cells[i].x
					c["y"] = shield_cells[i].y
					c["drafted"] = true
					c["facing"] = "east"
					c["shield_energy"] = 110.0
					c["shield_max"] = 110.0
			# Ensure Mech High & Low Shield Domes exist east of the colony
			var dome1 := Vector2i(24, 10)
			var dome2 := Vector2i(25, 14)
			var b1 := _spawn_building(dome1, "ShieldGeneratorBullets", "Steel")
			b1["hostile_mech"] = true
			b1["rea_showcase"] = true
			b1["shield_radius"] = 3.4
			b1["emp_disabled_ticks"] = 0
			var b2 := _spawn_building(dome2, "ShieldGeneratorMortar", "Steel")
			b2["hostile_mech"] = true
			b2["rea_showcase"] = true
			b2["shield_radius"] = 3.8
			b2["emp_disabled_ticks"] = 0
			# Trigger Orbital PowerBeam GPU plasma shader + EMP shockwave + REA flecks
			var beam_pos := Vector2(21.5, 12.5)
			push_effect("orbital_beam", beam_pos.x, beam_pos.y, "#ffdf78", "★ REA 궤도 파워빔 (PowerBeam.Radius=15) ★", 2.4, 0.0, 0.0, 4.4)
			push_effect("emp_blast", 24.5, 10.5, "#60e8ff", "⚡ REA 쉴드/EMP 굴절파", 2.0, 0.0, 0.0, 3.6)
			spawn_fleck_burst("BeamGlow", beam_pos.x, beam_pos.y, 4, 0.6, 0.6, 1.55)
			spawn_fleck_burst("CircleFlash", 24.5, 10.5, 3, 0.5, 0.4, 1.45)
			spawn_fleck_burst("ArcLargeEMP", 25.5, 14.5, 5, 1.4, 0.8, 1.15)
			push_letter("positive", "REA 쉴드·파워빔 셰이더", "REA 복원 헥스 쉴드 돔 + 궤도 파워빔 GPU 셰이더!", "RimWorld.CompShield(Jitter=8t) · Custom/Mote Psychic Skip Ring · Custom/Mote glow beam · RimWorld.PowerBeam(Radius=15, Fires/tick=4)을 실시간 GPU 셰이더와 Fleck 파티클로 복원했습니다.")
			push_audio("orbital_beam")
			return {"ok": true, "preset": preset, "flecks": flecks.size(), "effects": effects.size(), "message": "REA 에너지 쉴드 돔 + 궤도 파워빔 GPU 셰이더 시연을 발동했습니다!"}
		"fire_glow_heatwave":
			_clear_rea_showcase_stage()
			# Afternoon HeatWave (15:00) UV thermal shimmer + additive turbulent GPU Fire Glow shader + Molotov & REA Fleck burst
			_set_clock_hour_of_day(15.0)
			env.game_condition = "HeatWave"
			env.compute_outdoor_temp(clock)
			map.update_glow_grid(clock.cur_sky_glow())
			var fire_cells := [
				Vector2i(19, 10), Vector2i(20, 10), Vector2i(21, 10),
				Vector2i(18, 11), Vector2i(19, 11), Vector2i(20, 11), Vector2i(21, 11), Vector2i(22, 11),
				Vector2i(19, 12), Vector2i(20, 12), Vector2i(21, 12), Vector2i(22, 12),
				Vector2i(20, 13), Vector2i(21, 13),
			]
			for fc in fire_cells:
				if map.in_bounds(fc):
					var fci := map.idx(fc)
					map.fire_grid[fci] = {"size": 1.45, "ticks_since_spark": 0}
					spawn_fleck("FireGlow", float(fc.x) + 0.5, float(fc.y) + 0.45, (_vfx_randf() - 0.5) * 0.5, -0.95, 1.25, _vfx_randf() * TAU)
					spawn_fleck("Smoke", float(fc.x) + 0.5, float(fc.y) + 0.25, (_vfx_randf() - 0.5) * 0.4, -1.15, 1.15, _vfx_randf() * TAU)
					spawn_fleck("MicroSparks", float(fc.x) + 0.5, float(fc.y) + 0.45, (_vfx_randf() - 0.5) * 1.8, -1.65, 1.05, _vfx_randf() * TAU)
			push_effect("explosion", 20.5, 11.8, "#ff7828", "🔥 REA 가산 화염 셰이더 & 열파 아지랑이!", 2.2, 0.0, 0.0, 3.8)
			spawn_fleck_burst("HeatShimmer", 20.5, 11.8, 6, 0.9, 1.8, 1.65)
			push_letter("warning", "REA 화염·열파 셰이더", "REA 복원 가산 화염 셰이더 + 열파(+17°C) 아지랑이!", "Custom/Mote glow distorted + Custom/MoteHeatDistortion + RimWorld.Fire(MaxFireSize=1.75, Growth=0.00055/t) + GameCondition_HeatWave(+17°C) GPU 셰이더와 FleckMaker 파티클을 실시간 실행 중입니다.")
			push_audio("explosion")
			return {"ok": true, "preset": preset, "condition": env.game_condition, "fires": map.fire_grid.size(), "flecks": flecks.size(), "message": "REA 가산 화염 + 열파 아지랑이 GPU 셰이더 시연을 발동했습니다!"}
		"solarflare_emp_inspector":
			_clear_rea_showcase_stage()
			# Dusk SolarFlare (17:30) EMP scanline/chromatic distortion GPU shader + REA telemetry showcase
			_set_clock_hour_of_day(17.5)
			env.game_condition = "SolarFlare"
			map.update_glow_grid(clock.cur_sky_glow())
			push_effect("emp_blast", 16.5, 12.2, "#5ce8ff", "⚡ REA 태양풍 EMP 스캔라인·색수차 간섭!", 2.4, 0.0, 0.0, 4.8)
			spawn_fleck_burst("BlastEMP", 16.5, 12.2, 5, 1.1, 1.6, 1.45)
			spawn_fleck_burst("ArcLargeEMP", 16.5, 12.2, 10, 1.8, 2.5, 1.35)
			push_letter("threat", "REA 태양풍 EMP 셰이더", "REA 복원 태양풍 EMP 스캔라인·색수차 셰이더!", "morluto/rea로 추출한 Assembly-CSharp.dll 65종 타입 · 158종 CIL 상수 · 70종 ShaderPropertyIDs · 218종 Unity 셰이더 분석 데이터로 EMP 간섭 효과를 GPU에서 렌더링합니다.")
			push_audio("emp_blast")
			return {"ok": true, "preset": preset, "condition": env.game_condition, "flecks": flecks.size(), "message": "REA 태양풍 EMP 스캔라인 셰이더 + 역공학 데이터 인스펙터를 활성화했습니다!"}
		"weather_fog_gas":
			_clear_rea_showcase_stage()
			# Stormy Rain + Fog + Swirling Gas GPU rworld_weather_overlay.gdshader + Forked Lightning
			_set_clock_hour_of_day(14.0)
			env.game_condition = ""
			ecology.cur_weather = "RainyThunderstorm"
			map.update_glow_grid(clock.cur_sky_glow() * 0.72)
			smoke_clouds.append({"id": "smk_rea_1", "x": 19.5, "y": 13.0, "radius": 3.4, "ticks_left": 1800})
			push_effect("lightning_strike", 21.5, 11.8, "#d4b4ff", "⚡ REA 폭풍우·안개·회전가스 GPU 셰이더!", 2.2, 0.0, 0.0, 2.4)
			spawn_fleck_burst("ArcLargeEMP", 21.5, 11.8, 6, 1.6, 1.2, 1.2)
			spawn_fleck_burst("Smoke", 19.5, 13.0, 8, 0.85, 1.8, 1.35)
			push_letter("warning", "REA 기상·가스 셰이더", "REA 복원 Custom/Rain·Fog·Gas rotating GPU 셰이더!", "morluto/rea로 추출한 WeatherOverlay_Rain·WeatherOverlay_Fog·Verse.GasGrid(MaxGas=255, Diffuse=0.03125)와 Unity Custom/Rain·Fog·Gas rotating 셰이더를 실시간 실행 중입니다.")
			push_audio("lightning")
			return {"ok": true, "preset": preset, "weather": ecology.cur_weather, "flecks": flecks.size(), "message": "REA 폭풍우·안개·회전가스 GPU 셰이더 시연을 활성화했습니다!"}
		"psychic_sun_shadow":
			_clear_rea_showcase_stage()
			# Golden-hour dusk (17:45) GenCelestial directional sunbeam & shadow shader + Psychic Emanator & Starship Reactor harmonic wave GPU shader
			_set_clock_hour_of_day(17.75)
			env.game_condition = ""
			map.update_glow_grid(clock.cur_sky_glow())
			var b_psy := _spawn_building(Vector2i(18, 11), "PsychicEmanator", "Steel")
			b_psy["rea_showcase"] = true
			var b_rct := _spawn_building(Vector2i(22, 13), "Ship_Reactor", "Plasteel")
			b_rct["rea_showcase"] = true
			var b_sh := _spawn_building(Vector2i(25, 10), "CrashedPsychicShipPart", "Steel")
			b_sh["rea_showcase"] = true
			b_sh["hostile_mech"] = true
			spawn_fleck_burst("CircleFlash", 18.5, 11.5, 4, 0.6, 0.8, 1.25)
			spawn_fleck_burst("BeamGlow", 22.5, 13.5, 4, 0.5, 0.6, 1.35)
			push_effect("hit", 22.5, 10.6, "#b4e8ff", "✦ REA 정신파·원자로 공명파 + 황혼 태양광 셰이더!", 2.2)
			push_letter("positive", "REA 정신파·태양광 셰이더", "REA 복원 Psychic Pulse + GenCelestial 태양광 셰이더!", "Custom/Mote psychic condition causer · Custom/Mote glow pulse · Custom/Sun shadow · RimWorld.GenCelestial(ShadowThreshold=0.60)을 실시간 GPU 셰이더로 렌더링합니다.")
			push_audio("trader")
			return {"ok": true, "preset": preset, "hour": clock.hour_of_day(), "flecks": flecks.size(), "message": "REA 정신파·원자로 공명파 + 황혼 태양광 그림자 GPU 셰이더를 활성화했습니다!"}
		"volcanic_toxic":
			_clear_rea_showcase_stage()
			# ToxicFallout + Rotating Toxic Gas + Defoliator Ship toxic green harmonic pulse
			_set_clock_hour_of_day(16.5)
			env.game_condition = "ToxicFallout"
			ecology.cur_weather = "Fog"
			map.update_glow_grid(RWorldReaVfxData.get_constant("RimWorld.GameCondition_ToxicFallout.SkyGlow", 0.85) * 0.65)
			var b_def := _spawn_building(Vector2i(22, 12), "DefoliatorShipPart", "Steel")
			b_def["rea_showcase"] = true
			b_def["hostile_mech"] = true
			spawn_fleck_burst("Smoke", 22.5, 12.5, 9, 0.75, 2.2, 1.4)
			push_effect("hit", 22.5, 10.8, "#b2f27a", "☣ REA 독성 낙진 + 회전 독가스 + 고엽파 셰이더!", 2.2)
			push_letter("threat", "REA 독성낙진·가스 셰이더", "REA 복원 독성 낙진 + 회전 독가스 GPU 셰이더!", "RimWorld.GameCondition_ToxicFallout(MaxSkyLerp=0.50, SkyGlow=0.85) · Verse.GasGrid(ToxGas Dissipation=3) · Custom/Gas rotating GPU 셰이더를 실행 중입니다.")
			push_audio("raid")
			return {"ok": true, "preset": preset, "condition": env.game_condition, "flecks": flecks.size(), "message": "REA 독성 낙진 + 회전 독가스 + 고엽파 GPU 셰이더를 활성화했습니다!"}
		"parity_audit":
			_clear_rea_showcase_stage()
			# Final completion showcase: Midday clear + Shield + Reactor + Fire + Water + 20/20 (100%) CIL Parity Audit!
			_set_clock_hour_of_day(17.2)
			env.game_condition = ""
			ecology.cur_weather = "Clear"
			map.update_glow_grid(clock.cur_sky_glow())
			var audit := RWorldReaVfxData.run_logic_parity_audit()
			var b_psy2 := _spawn_building(Vector2i(18, 12), "PsychicEmanator", "Steel")
			b_psy2["rea_showcase"] = true
			var b_sh2 := _spawn_building(Vector2i(23, 12), "ShieldGeneratorBullets", "Steel")
			b_sh2["rea_showcase"] = true
			b_sh2["hostile_mech"] = true
			b_sh2["shield_radius"] = 3.0
			b_sh2["emp_disabled_ticks"] = 0
			map.fire_grid[map.idx(Vector2i(20, 14))] = {"size": 1.35, "ticks_since_spark": 0}
			map.fire_grid[map.idx(Vector2i(21, 14))] = {"size": 1.25, "ticks_since_spark": 0}
			spawn_fleck_burst("FireGlow", 20.5, 14.2, 4, 0.5, 0.5, 1.15)
			spawn_fleck_burst("CircleFlash", 18.5, 12.5, 3, 0.5, 0.5, 1.2)
			push_effect("hit", 20.5, 10.6, "#ffe999", "★ morluto/rea 역공학 완료: 8/8 GPU 셰이더 · CIL 패리티 %d/%d (%d%%) ★" % [int(audit["passed"]), int(audit["total"]), int(audit["percent"])], 2.5)
			push_letter("positive", "REA 역공학 최종 완료!", "morluto/rea 역공학·복원 100% 마무리 완료!", "Assembly-CSharp.dll v1.6.9676.17735 65종 핵심 타입 · 158종 CIL 상수 · 70종 셰이더 유니폼 · 8종 Godot GPU 셰이더 · CIL 패리티 감사 %d/%d (%d%%) 검증을 완료했습니다." % [int(audit["passed"]), int(audit["total"]), int(audit["percent"])])
			push_audio("trader")
			return {"ok": true, "preset": preset, "audit": audit, "message": "REA 역공학 최종 패리티 감사 완료: %d/%d (%d%%) 일치!" % [int(audit["passed"]), int(audit["total"]), int(audit["percent"])]}
		_:
			_clear_rea_showcase_stage()
			env.game_condition = ""
			return {"ok": true, "preset": "clear", "message": "REA 셰이더 프리셋을 기본 상태로 복원했습니다."}


func generate_authentic_background(biome: String = "TemperateForest", hilliness: String = "Mountainous", map_seed: int = 424242, has_river: bool = true, has_caves: bool = true) -> Dictionary:
	if mapgen == null:
		mapgen = RWorldMapGenerator.new()
	_clear_rea_showcase_stage()
	env.game_condition = ""
	ecology.cur_weather = "Clear"
	_set_clock_hour_of_day(12.5)

	var bspec: Dictionary = BIOME_SPECS.get(biome, BIOME_SPECS["TemperateForest"])
	env.base_tile_temp = float(bspec["base_temp"])
	env.seasonal_amplitude = float(bspec["season_amp"])

	var gen_res := mapgen.generate_map(map, stats, clock, biome, hilliness, map_seed, has_river, has_caves, Rect2i(9, 9, 9, 7))
	mapgen_info = gen_res

	# Build starter 7x5 wooden cabin inside the GenStep_FindPlayerStartSpot clearing at (10..16, 10..14)
	for x in range(10, 17):
		for y in range(10, 15):
			var c := Vector2i(x, y)
			var ci := map.idx(c)
			map.plants.erase(ci)
			map.buildings.erase(ci)
			var on_edge := (x == 10 or x == 16 or y == 10 or y == 14)
			if not on_edge:
				map.terrain_grid[ci] = "WoodPlankFloor"
				map.roof_grid[ci] = "RoofConstructed"
				continue
			var dn := "Door" if (x == 13 and y == 14) else "Wall"
			_spawn_building(c, dn, "WoodLog")
			map.roof_grid[ci] = "RoofConstructed"

	_spawn_building(Vector2i(11, 11), "Bed", "WoodLog")
	_spawn_building(Vector2i(13, 11), "Bed", "WoodLog")
	_spawn_building(Vector2i(15, 11), "Bed", "WoodLog")
	_spawn_building(Vector2i(11, 13), "ElectricStove", "Steel")
	_spawn_building(Vector2i(15, 13), "SimpleResearchBench", "WoodLog")
	_spawn_building(Vector2i(18, 12), "SolarGenerator", "Steel")
	_spawn_building(Vector2i(18, 13), "Battery", "Steel")
	_spawn_building(Vector2i(17, 12), "PowerConduit", "Steel")
	_spawn_building(Vector2i(17, 13), "PowerConduit", "Steel")
	_spawn_building(Vector2i(19, 14), "Sandbags", "Cloth")
	_spawn_building(Vector2i(20, 14), "Sandbags", "Cloth")

	# Stock starter supplies & position colonists cleanly in the new clearing
	map.add_item_at(Vector2i(12, 12), {"id": clock.next_id("itm"), "defName": "WoodLog", "count": 200, "rot_progress": 0.0})
	map.add_item_at(Vector2i(13, 12), {"id": clock.next_id("itm"), "defName": "Steel", "count": 250, "rot_progress": 0.0})
	map.add_item_at(Vector2i(14, 12), {"id": clock.next_id("itm"), "defName": "MealSurvivalPack", "count": 24, "rot_progress": 0.0})
	map.add_item_at(Vector2i(12, 13), {"id": clock.next_id("itm"), "defName": "MedicineIndustrial", "count": 15, "rot_progress": 0.0})
	map.add_item_at(Vector2i(14, 13), {"id": clock.next_id("itm"), "defName": "Silver", "count": 800, "rot_progress": 0.0})

	var slots := [Vector2(12.4, 13.6), Vector2(13.5, 13.6), Vector2(14.6, 13.6)]
	for i in range(colonists.size()):
		var p: Dictionary = colonists[i]
		if not bool(p.get("dead", false)):
			var sp: Vector2 = slots[i % slots.size()]
			p["x"] = sp.x
			p["y"] = sp.y
			p["drafted"] = false
			p["job"] = null
			p["facing"] = "south"

	animals.clear()
	_spawn_initial_wildlife()
	env.compute_outdoor_temp(clock)
	env.rebuild_rooms(map)
	env.step_power_and_fuel(map, clock, 0)
	map.update_glow_grid(clock.cur_sky_glow())

	var st: Dictionary = gen_res.get("stats", {})
	var b_lbl := str(gen_res.get("biomeLabel", biome))
	var h_lbl := str(gen_res.get("hillinessLabel", hilliness))
	push_letter("positive", "원작 MapGenerator 생성!", "%s (%s) 원작 GenStep 배경 생성 완료!" % [b_lbl, h_lbl], "morluto/rea로 추출한 10단계 RimWorld GenStep(ElevationFertility·River·Caves·RocksFromGrid·Terrain·Ruins·Plants·SteamGeysers·RockChunks)을 실행했습니다. 암반 %d칸 · 동굴 %d칸 · 강 %d칸 · 광맥 %d개 · 식생 %d그루 · 간헐천 %d개 (시드 %d)." % [int(st.get("rockCells", 0)), int(st.get("caveCells", 0)), int(st.get("riverCells", 0)), int(st.get("oreVeins", 0)), int(st.get("plantCount", 0)), int(st.get("geyserCount", 0)), map_seed])
	push_audio("trader")
	return {
		"ok": true,
		"biome": biome,
		"biomeLabel": b_lbl,
		"hilliness": hilliness,
		"hillinessLabel": h_lbl,
		"seed": map_seed,
		"stats": st,
		"message": "원작 MapGenerator로 %s(%s · 시드 %d) 배경을 생성했습니다!" % [b_lbl, h_lbl, map_seed],
	}


func get_rea_telemetry() -> Dictionary:
	var prov := RWorldReaVfxData.get_provenance_summary()
	var sky := RWorldReaVfxData.sample_sky_color_set(clock.hour_of_day(), env.game_condition, ecology.cur_weather)
	var audit := RWorldReaVfxData.run_logic_parity_audit()
	return {
		"loaded": RWorldReaVfxData.is_loaded(),
		"shaderEnabled": rea_shader_enabled,
		"provenance": prov,
		"parityAudit": {"passed": int(audit["passed"]), "total": int(audit["total"]), "percent": int(audit["percent"]), "shaders": int(audit["shaders"])},
		"activeFlecks": flecks.size(),
		"activeFires": map.fire_grid.size(),
		"condition": env.game_condition,
		"weather": ecology.cur_weather,
		"hour": clock.hour_of_day(),
		"skySample": {
			"sunGlow": float(sky["sun_glow"]),
			"saturation": float(sky["saturation"]),
			"auroraStrength": float(sky["aurora_strength"]),
			"toxicStrength": float(sky["toxic_strength"]),
			"empStrength": float(sky["emp_strength"]),
			"heatShimmer": float(sky["heat_shimmer"]),
			"volcanicStrength": float(sky["volcanic_strength"]),
		},
		"verifiedConstants": {
			"NightMaxCelGlow": RWorldReaVfxData.get_constant("Verse.SkyManager.NightMaxCelGlow", 0.1),
			"DuskMaxCelGlow": RWorldReaVfxData.get_constant("Verse.SkyManager.DuskMaxCelGlow", 0.6),
			"AuroraGlow": RWorldReaVfxData.get_constant("RimWorld.GameCondition_Aurora.Glow", 0.25),
			"AuroraBaseBrightness": RWorldReaVfxData.get_constant("RimWorld.GameCondition_Aurora.BaseBrightness", 0.73),
			"HeatWaveMaxTempOffset": RWorldReaVfxData.get_constant("RimWorld.GameCondition_HeatWave.MaxTempOffset", 17.0),
			"VolcanicMaxTempOffset": RWorldReaVfxData.get_constant("RimWorld.GameCondition_VolcanicWinter.MaxTempOffset", -7.0),
			"PowerBeamRadius": RWorldReaVfxData.get_constant("RimWorld.PowerBeam.Radius", 15.0),
			"CompShieldJitterTicks": RWorldReaVfxData.get_constant("RimWorld.CompShield.JitterDurationTicks", 8.0),
			"FireMaxSize": RWorldReaVfxData.get_constant("RimWorld.Fire.MaxFireSize", 1.75),
			"ExplosionDamageEdge": RWorldReaVfxData.get_constant("Verse.Explosion.DamageFactorAtEdge", 0.2),
			"ArmorMaxRating": RWorldReaVfxData.get_constant("Verse.ArmorUtility.MaxArmorRating", 2.0),
			"ArmorDeflectFactor": RWorldReaVfxData.get_constant("Verse.ArmorUtility.DeflectThresholdFactor", 0.5),
			"TendNoDoctorQuality": RWorldReaVfxData.get_constant("RimWorld.TendUtility.NoDoctorTendQuality", 0.75),
			"StorytellerGlobalMax": RWorldReaVfxData.get_constant("RimWorld.StorytellerUtility.GlobalPointsMax", 10000.0),
		},
	}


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
			"is_mechanoid": false,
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
	push_letter("threat", "해적 습격", "해적 습격 경보!", "동쪽 경계에서 해적 %d명이 침입했습니다. 방어선과 포탑을 가동하세요." % spawned.size())
	push_audio("raid")
	return spawned


func spawn_mechanoid_raid(points: float = 200.0) -> Array:
	var roster: Array[String] = ["Mech_Scyther", "Mech_Lancer", "Mech_CentipedeBlaster"]
	if points >= 300.0:
		roster.append("Mech_Lancer")
	var spawned: Array = []
	for i in range(roster.size()):
		var mdef: String = roster[i]
		var spec: Dictionary = MECH_SPECS[mdef]
		var spawn_cell := _find_edge_spawn(i)
		var m := {
			"id": clock.next_id("mech"),
			"name": str(spec["name"]),
			"race": "Human",
			"hostile": true,
			"is_mechanoid": true,
			"mech_def": mdef,
			"mech_sprite": str(spec["sprite"]),
			"mech_armor": float(spec["armor"]),
			"mech_speed": float(spec["speed"]),
			"x": float(spawn_cell.x) + 0.5,
			"y": float(spawn_cell.y) + 0.5,
			"facing": "west",
			"traits": [],
			"equipment": {
				"primary": {"defName": str(spec["weapon"]), "stuff": "", "quality": "Normal", "hp": 200.0},
				"apparel": [],
			},
			"appearance": {"role": "메카노이드"},
			"work_priorities": {},
			"drafted": false,
			"sleeping": false,
			"job": null,
			"carry": null,
			"combat_cooldown": 12 + i * 10,
			"attack_target_id": "",
		}
		mind.init_pawn_mind(m)
		health.init_pawn_health(m)
		var scale_hp := float(spec["hp_scale"])
		for bp in m["body_parts"]:
			bp["maxHp"] = float(bp["maxHp"]) * scale_hp
			bp["hp"] = float(bp["maxHp"])
		m["skills"]["Shooting"]["level"] = 10
		m["skills"]["Melee"]["level"] = 12
		raiders.append(m)
		spawned.append(m)
	push_letter("threat", "메카노이드!", "메카노이드 군집 습격!", "사이더·랜서·센티피드 %d기가 정착지로 진격합니다. 박격포 포격으로 저지하세요!" % spawned.size())
	push_audio("raid_big")
	return spawned


func capture_raider(raider_id: String = "") -> Dictionary:
	var target_idx := -1
	for i in range(raiders.size()):
		var r: Dictionary = raiders[i]
		if bool(r.get("dead", false)) or bool(r.get("is_mechanoid", false)):
			continue
		if raider_id.is_empty() or str(r.get("id", "")) == raider_id:
			target_idx = i
			break
	if target_idx < 0:
		return {"ok": false, "message": "생포 가능한 인간 습격자가 없습니다."}
	var bed_cell := _find_prisoner_bed()
	if bed_cell.x < 0:
		return {"ok": false, "message": "수용할 포로 침대가 없습니다."}
	var r: Dictionary = raiders[target_idx]
	raiders.remove_at(target_idx)
	r["hostile"] = false
	r["prisoner"] = true
	r["downed"] = false
	r["sleeping"] = false
	r["job"] = null
	r["x"] = float(bed_cell.x) + 0.5
	r["y"] = float(bed_cell.y) + 0.5
	r["facing"] = "south"
	r["bed_cell"] = [bed_cell.x, bed_cell.y]
	r["resistance"] = 6.0
	r["recruit_mode"] = "recruit"
	r["appearance"]["apparel_color"] = "#d4843b"
	r["appearance"]["role"] = "포로 (저항 6.0)"
	prisoners.append(r)
	push_letter("info", "포로 생포", "포로 수용 완료", "%s을(를) 감방 침대에 수용했습니다. 간수(사교)가 저항을 낮춰 정착민으로 포섭할 수 있습니다." % str(r["name"]))
	push_audio("click")
	return {"ok": true, "prisoner": r, "message": "%s을(를) 생포하여 감방에 수용했습니다." % str(r["name"])}


func warden_chat(warden: Dictionary, prisoner: Dictionary) -> Dictionary:
	var social := int(warden.get("skills", {}).get("Social", {}).get("level", 5))
	var red := 1.4 + float(social) * 0.25
	var prev_res := float(prisoner.get("resistance", 6.0))
	var next_res := maxf(0.0, prev_res - red)
	prisoner["resistance"] = next_res
	prisoner["appearance"]["role"] = "포로 (저항 %.1f)" % next_res
	mind.learn_skill(warden, "Social", 160.0)
	if next_res <= 0.0:
		return recruit_prisoner(str(prisoner["id"]))
	push_effect("hit", float(prisoner["x"]), float(prisoner["y"]), "#f0c878", "저항 -%.1f" % red, 0.9)
	return {"ok": true, "recruited": false, "resistance": next_res, "message": "%s 저항 감소 (잔여 %.1f)" % [str(prisoner["name"]), next_res]}


func recruit_prisoner(prisoner_id: String) -> Dictionary:
	for i in range(prisoners.size()):
		var pr: Dictionary = prisoners[i]
		if str(pr.get("id", "")) == prisoner_id:
			prisoners.remove_at(i)
			pr["prisoner"] = false
			pr["hostile"] = false
			pr["resistance"] = 0.0
			pr["appearance"]["apparel_color"] = "#629482"
			pr["appearance"]["role"] = "전직 해적 · 합류"
			pr["work_priorities"] = {
				"Firefighter": 1, "Doctor": 2, "Warden": 3, "Construction": 2, "Growing": 2,
				"Mining": 2, "PlantCutting": 2, "Hunting": 2, "Handling": 3,
				"Cooking": 3, "Crafting": 2, "Hauling": 2, "Cleaning": 3, "Research": 3,
			}
			pr["job"] = null
			colonists.append(pr)
			push_effect("hit", float(pr["x"]), float(pr["y"]) - 0.2, "#7ee6a6", "포섭 성공!", 1.3)
			push_letter("positive", "포섭 성공!", "새 정착민 합류!", "포로 %s이(가) 설득되어 정착지의 정식 주민으로 합류했습니다!" % str(pr["name"]))
			push_audio("tame")
			return {"ok": true, "recruited": true, "colonist": pr, "message": "%s이(가) 정착민으로 합류했습니다!" % str(pr["name"])}
	return {"ok": false, "message": "포로를 찾을 수 없습니다."}


func _find_prisoner_bed() -> Vector2i:
	for bi in map.buildings.keys():
		var b: Dictionary = map.buildings[bi]
		if "Bed" in str(b.get("defName", "")) and bool(b.get("prisoner", false)):
			return map.cell_from_idx(int(bi))
	return Vector2i(-1, -1)


func fire_mortar(target_cell: Vector2i, shell_type: String = "Shell_HighExplosive") -> Dictionary:
	var mortar_cell := Vector2i(-1, -1)
	var mortar_b: Dictionary = {}
	for bi in map.buildings.keys():
		var mb_cand: Dictionary = map.buildings[bi]
		if str(mb_cand.get("defName", "")) == "Turret_Mortar" and not bool(mb_cand.get("hostile_siege", false)):
			mortar_cell = map.cell_from_idx(int(bi))
			mortar_b = mb_cand
			break
	if mortar_cell.x < 0:
		return {"ok": false, "message": "배치된 박격포(Turret_Mortar)가 없습니다."}
	if shell_type == "Shell_HighExplosive":
		if map.count_item_everywhere("Shell_HighExplosive") < 1:
			return {"ok": false, "message": "고폭 포탄(Shell_HighExplosive)이 부족합니다."}
		map.consume_items("Shell_HighExplosive", 1)
	elif map.count_item_everywhere(shell_type) > 0:
		map.consume_items(shell_type, 1)
	var sx := float(mortar_cell.x) + 0.5
	var sy := float(mortar_cell.y) + 0.5
	var tx := clampf(float(target_cell.x) + 0.5, 1.0, float(map.width - 2))
	var ty := clampf(float(target_cell.y) + 0.5, 1.0, float(map.height - 2))
	mortar_b["aim_angle"] = (Vector2(tx, ty) - Vector2(sx, sy)).angle()
	mortar_b["reload_cooldown"] = 240
	var rad := 6.2 if shell_type == "Shell_AntigrainWarhead" else (5.9 if shell_type == "Shell_EMP" else (3.4 if shell_type == "Shell_Incendiary" else 3.4))
	var dmg := 420.0 if shell_type == "Shell_AntigrainWarhead" else (0.0 if shell_type == "Shell_EMP" else (24.0 if shell_type == "Shell_Incendiary" else 56.0))
	var proj := {
		"id": clock.next_id("shl"),
		"kind": shell_type,
		"start_x": sx,
		"start_y": sy,
		"tx": tx,
		"ty": ty,
		"x": sx,
		"y": sy,
		"z": 0.2,
		"progress": 0.0,
		"duration": 1.15,
		"radius": rad,
		"damage": dmg,
	}
	projectiles.append(proj)
	var sh_lbl := "반물질 탄두 발사!" if shell_type == "Shell_AntigrainWarhead" else ("EMP 박격포 발사!" if shell_type == "Shell_EMP" else ("소이 박격포 발사!" if shell_type == "Shell_Incendiary" else "박격포 발사!"))
	var sh_col := "#fff2a6" if shell_type == "Shell_AntigrainWarhead" else ("#66dcff" if shell_type == "Shell_EMP" else ("#ff9248" if shell_type == "Shell_Incendiary" else "#e6d8b5"))
	push_effect("hit", sx, sy, sh_col, sh_lbl, 0.75)
	push_audio("mortar")
	return {"ok": true, "projectile": proj, "shellType": shell_type, "message": "(%d, %d) 지점으로 %s을(를) 발사했습니다!" % [target_cell.x, target_cell.y, sh_lbl.trim_suffix(" 발사!")]}


func detonate_explosion(center: Vector2, radius: float = 3.4, damage: float = 56.0) -> Dictionary:
	push_effect("explosion", center.x, center.y, "#ff9e42", "폭발!", 0.95, 0.0, 0.0, radius)
	push_audio("explosion")
	var hits := 0
	var all_groups: Array = [raiders, colonists]
	for grp in all_groups:
		for p in grp:
			if bool(p.get("dead", false)):
				continue
			var ppos := Vector2(float(p["x"]), float(p["y"]))
			var d := ppos.distance_to(center)
			if d <= radius:
				var falloff := clampf(1.0 - (d / (radius * 1.15)), 0.35, 1.0)
				var raw := damage * falloff
				var dres := _apply_damage_with_mech_armor(p, raw, "Bomb", 0.38)
				var applied := float(dres.get("applied", 0.0))
				if applied > 0.0:
					hits += 1
					map.add_filth(Vector2i(int(floor(ppos.x)), int(floor(ppos.y))), "rubble" if bool(p.get("is_mechanoid", false)) else "blood")
					push_effect("hit", ppos.x, ppos.y, "#ff7842", "-%d" % int(round(applied)), 0.95)
					if bool(dres.get("killed", false)) and bool(p.get("is_mechanoid", false)):
						_drop_mech_salvage(p)
	for a in animals:
		if bool(a.get("dead", false)):
			continue
		var apos := Vector2(float(a["x"]), float(a["y"]))
		if apos.distance_to(center) <= radius:
			damage_animal(a, damage * 0.7)
	# Damage hostile siege / mechanoid structures within blast radius (counter-battery artillery!)
	var destroyed_hostile: Array[int] = []
	for bi_h in map.buildings.keys():
		var bh: Dictionary = map.buildings[bi_h]
		if not bool(bh.get("hostile_siege", false)) and not bool(bh.get("hostile_mech", false)):
			continue
		var bh_c := map.cell_from_idx(int(bi_h))
		var bh_d := (Vector2(bh_c) + Vector2(0.5, 0.5)).distance_to(center)
		if bh_d <= radius + 0.35:
			var b_dmg := damage * 4.5 * clampf(1.0 - bh_d / (radius * 1.25), 0.45, 1.0)
			bh["hp"] = float(bh.get("hp", 180.0)) - b_dmg
			hits += 1
			if float(bh["hp"]) <= 0.0:
				destroyed_hostile.append(int(bi_h))
	for dbi in destroyed_hostile:
		var dbc := map.cell_from_idx(dbi)
		var db_dn := str(map.buildings[dbi].get("defName", ""))
		map.buildings.erase(dbi)
		map.add_filth(dbc, "rubble")
		if db_dn == "Turret_Mortar":
			map.add_item_at(dbc, {"id": clock.next_id("itm"), "defName": "Steel", "count": 30, "rot_progress": 0.0})
			map.add_item_at(dbc, {"id": clock.next_id("itm"), "defName": "Shell_HighExplosive", "count": 2, "rot_progress": 0.0})
			push_effect("hit", float(dbc.x) + 0.5, float(dbc.y) - 0.2, "#ffd268", "적 박격포 완파!", 1.35)
	# Scorch rubble & spark fire near impact
	var cc := Vector2i(int(floor(center.x)), int(floor(center.y)))
	map.add_filth(cc, "rubble")
	for d4 in RWorldMap.DIRS_4:
		var nb := cc + d4
		if map.in_bounds(nb):
			map.add_filth(nb, "rubble")
			ecology.ignite_cell(map, nb, 0.65)
	return {"hits": hits}


func _drop_mech_salvage(mech: Dictionary) -> void:
	var c := Vector2i(int(floor(float(mech["x"]))), int(floor(float(mech["y"]))))
	map.add_item_at(c, {"id": clock.next_id("itm"), "defName": "Steel", "count": 25, "rot_progress": 0.0})
	map.add_item_at(c, {"id": clock.next_id("itm"), "defName": "ComponentIndustrial", "count": 2, "rot_progress": 0.0})
	push_effect("hit", float(mech["x"]), float(mech["y"]) - 0.2, "#8ee0ff", "메카 파괴!", 1.1)


func _apply_damage_with_mech_armor(target: Dictionary, raw_damage: float, dmg_def: String, ap: float) -> Dictionary:
	var dmg := raw_damage
	if bool(target.get("is_mechanoid", false)) or bool(target.get("is_insectoid", false)):
		var m_arm := float(target.get("mech_armor", 0.35))
		var ar := health.apply_armor(dmg, ap, m_arm, dmg_def, clock)
		dmg = float(ar["damage"])
		if dmg <= 0.0:
			return {"applied": 0.0, "armorOutcome": "deflected", "killed": false}
	return health.apply_damage_to_pawn(target, dmg, dmg_def, ap, clock)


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
		if sp == "Thrumbo":
			map.add_item_at(drop_c, {"id": clock.next_id("itm"), "defName": "ThrumboHorn", "count": 1, "rot_progress": 0.0})
			push_effect("hit", ax, ay - 0.25, "#fff0a8", "트럼보 뿔 획득!", 1.3)
		elif sp == "Boomalope":
			detonate_explosion(Vector2(ax, ay), 2.8, 35.0)
		else:
			push_effect("hit", ax, ay - 0.2, "#e8c488", "사냥 완료 +%d고기" % int(info["meat"]), 1.0)
		return {"killed": true, "meat": int(info["meat"]), "leather": int(info["leather"])}
	if not bool(animal.get("tamed", false)) and not attacker.is_empty():
		var revenge_chance := 0.25 if str(animal.get("species", "")) == "Wolf_Timber" else 0.08
		if clock.randf() < revenge_chance:
			animal["manhunter"] = true
			push_effect("hit", ax, ay - 0.3, "#ff6050", "반격!", 1.0)
	return {"killed": false}


func trigger_disease(pawn_id: String, def_name: String = "Flu") -> bool:
	for p in colonists:
		if str(p.get("id", "")) == pawn_id and not bool(p.get("dead", false)):
			if def_name in ["Flu", "Plague", "Malaria"] and health._get_hediff_severity(p, "PenoxycylineHigh") > 0.0:
				push_effect("hit", float(p["x"]), float(p["y"]) - 0.2, "#7cf5b8", "페녹시실린 감염 완벽 차단!", 1.15)
				return false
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
			push_letter("warning", "질병: 독감", "독감(Flu) 발병", "%s에게 독감이 발병했습니다. 의료 침상 휴양과 의사의 처치가 필요합니다." % str(p["name"]))
			return true
	return false


func perform_bionic_surgery(doctor: Dictionary, patient: Dictionary, bionic_def: String) -> Dictionary:
	if not RWorldHealthCombat.BIONIC_SPECS.has(bionic_def):
		return {"ok": false, "message": "지원하지 않는 바이오닉 시술입니다: %s" % bionic_def}
	if patient.is_empty() or bool(patient.get("dead", false)):
		return {"ok": false, "message": "수술 대상 주민을 찾을 수 없습니다."}
	var spec: Dictionary = RWorldHealthCombat.BIONIC_SPECS[bionic_def]
	var installed := 0
	for h in patient.get("hediffs", []):
		if str(h.get("defName", "")) == bionic_def:
			installed += 1
	if installed >= 2:
		return {"ok": false, "message": "%s은(는) 이미 %s을(를) 양쪽 모두 이식했습니다." % [str(patient["name"]), str(spec["label"])]}
	if bionic_def != "PegLeg":
		if map.count_item_everywhere(bionic_def) < 1:
			return {"ok": false, "message": "창고에 %s 부품이 없습니다. 교역 상단에서 구매하세요." % str(spec["label"])}
		map.consume_items(bionic_def, 1)
	if map.count_item_everywhere("MedicineIndustrial") > 0:
		map.consume_items("MedicineIndustrial", 1)
	patient["hediffs"].append({
		"defName": bionic_def,
		"part": str(spec["part"]),
		"severity": 1.0,
		"bleedRate": 0.0,
		"injury": false,
		"bionic": true,
		"tended": true,
		"tendQuality": 1.0,
		"immunity": 0.0,
	})
	if not doctor.is_empty():
		mind.learn_skill(doctor, "Medicine", 320.0)
	var caps := health.evaluate_capacities(patient)
	var cap_name := str(spec["capacity"])
	var pct := int(round(float(caps.get(cap_name, 1.0)) * 100.0))
	var cap_ko := str({"Manipulation": "조작", "Moving": "이동", "Sight": "시야"}.get(cap_name, cap_name))
	push_effect("hit", float(patient["x"]), float(patient["y"]) - 0.2, "#7ee8d8", "이식 성공! %s %d%%" % [cap_ko, pct], 1.25)
	push_letter("positive", "바이오닉 이식", "%s 시술 성공!" % str(spec["label"]), "%s에게 %s 이식 수술을 완료했습니다. %s 능력이 %d%%로 향상되었습니다!" % [str(patient["name"]), str(spec["label"]), cap_ko, pct])
	push_audio("surgery")
	return {"ok": true, "capacity": cap_name, "percent": pct, "message": "%s에게 %s 이식 완료 (%s %d%%)" % [str(patient["name"]), str(spec["label"]), cap_ko, pct]}


func count_ship_parts() -> Dictionary:
	var counts := {"reactor": 0, "engine": 0, "core": 0, "casket": 0, "beam": 0}
	for b in map.buildings.values():
		match str(b.get("defName", "")):
			"Ship_Reactor": counts["reactor"] += 1
			"Ship_Engine": counts["engine"] += 1
			"Ship_ComputerCore": counts["core"] += 1
			"Ship_CryptosleepCasket": counts["casket"] += 1
			"Ship_Beam": counts["beam"] += 1
	return counts


func assemble_starship(anchor: Vector2i = Vector2i(24, 10)) -> Dictionary:
	var ax := clampi(anchor.x, 4, map.width - 5)
	var ay := clampi(anchor.y, 4, map.height - 5)
	# Clear & pave concrete/steel launchpad 7x7 around anchor
	for dy in range(-3, 4):
		for dx in range(-2, 3):
			var c := Vector2i(ax + dx, ay + dy)
			if not map.in_bounds(c):
				continue
			var ci := map.idx(c)
			map.plants.erase(ci)
			map.buildings.erase(ci)
			map.blueprints.erase(ci)
			map.terrain_grid[ci] = "PavedTile"
	# Assemble RimWorld Starship along north-facing hull spine
	_spawn_building(Vector2i(ax, ay - 3), "Ship_ComputerCore", "Steel")
	_spawn_building(Vector2i(ax, ay - 2), "Ship_Beam", "Steel")
	_spawn_building(Vector2i(ax - 1, ay - 2), "Ship_CryptosleepCasket", "Steel")
	_spawn_building(Vector2i(ax + 1, ay - 2), "Ship_CryptosleepCasket", "Steel")
	_spawn_building(Vector2i(ax - 1, ay), "Ship_CryptosleepCasket", "Steel")
	_spawn_building(Vector2i(ax + 1, ay), "Ship_CryptosleepCasket", "Steel")
	_spawn_building(Vector2i(ax, ay), "Ship_Reactor", "Steel")
	_spawn_building(Vector2i(ax - 1, ay + 2), "Ship_Engine", "Steel")
	_spawn_building(Vector2i(ax + 1, ay + 2), "Ship_Engine", "Steel")
	ship_reactor_state = "idle"
	ship_charge_progress = 0.0
	victory = false
	env.rebuild_rooms(map)
	env.step_power_and_fuel(map, clock, 1)
	push_effect("hit", float(ax) + 0.5, float(ay) + 0.5, "#8ce8ff", "우주선 조립 완료!", 1.3)
	push_letter("positive", "우주선 조립", "탈출 우주선 조립 완료!", "발사대 (%d, %d)에 우주선 반응로·추진 엔진·AI 코어·동면관 4기를 조립했습니다. 반응로를 가동해 탈출을 준비하세요!" % [ax, ay])
	push_audio("build")
	return {"ok": true, "anchor": [ax, ay], "message": "탈출 우주선 조립이 완료되었습니다!"}


func start_ship_reactor() -> Dictionary:
	var parts := count_ship_parts()
	if int(parts["reactor"]) < 1 or int(parts["engine"]) < 1 or int(parts["core"]) < 1 or int(parts["casket"]) < 1:
		return {"ok": false, "message": "우주선 부품(반응로·엔진·AI 코어·동면관)을 먼저 조립하세요."}
	if ship_reactor_state == "launched":
		return {"ok": false, "message": "우주선이 이미 발사되었습니다!"}
	ship_reactor_state = "charging"
	ship_charge_progress = maxf(ship_charge_progress, 0.12)
	push_letter("warning", "반응로 가동!", "우주선 반응로 시동 시퀀스!", "우주선 반응로 예열이 시작되었습니다! 100% 도달 시 행성 탈출 발사가 가능합니다.")
	push_audio("ship_reactor")
	return {"ok": true, "state": ship_reactor_state, "progress": ship_charge_progress, "message": "우주선 반응로 가동을 시작했습니다!"}


func launch_starship(force_ready: bool = false) -> Dictionary:
	var parts := count_ship_parts()
	if int(parts["reactor"]) < 1 or int(parts["engine"]) < 1:
		return {"ok": false, "message": "발사할 우주선이 조립되어 있지 않습니다."}
	if not force_ready and ship_reactor_state != "ready":
		if ship_reactor_state == "charging" and ship_charge_progress >= 0.99:
			ship_reactor_state = "ready"
		else:
			return {"ok": false, "message": "반응로 예열이 완료되지 않았습니다 (현재 %d%%)." % int(round(ship_charge_progress * 100.0))}
	ship_reactor_state = "launched"
	ship_charge_progress = 1.0
	victory = true
	for bi in map.buildings.keys():
		var b: Dictionary = map.buildings[bi]
		var dn := str(b.get("defName", ""))
		if dn == "Ship_Engine" or dn == "Ship_Reactor":
			var bc := map.cell_from_idx(int(bi))
			push_effect("ship_launch", float(bc.x) + 0.5, float(bc.y) + 0.85, "#ffcf66", "점화!" if dn == "Ship_Engine" else "탈출 발사!", 1.6, 0.0, 0.0, 3.6)
	push_letter("positive", "탈출 성공!", "우주선 발사 성공 · 행성 탈출!", "정착민 전원이 동면관에 탑승하여 변방 행성의 궤도를 돌파했습니다! RimWorld 우주선 탈출 엔딩을 달성했습니다.")
	push_audio("ship_reactor")
	return {"ok": true, "victory": true, "message": "우주선 발사 성공! 변방 행성을 탈출했습니다!"}


func spawn_ancient_danger(origin: Vector2i = Vector2i(32, 18)) -> Dictionary:
	var w := 7
	var h := 6
	var ox := clampi(origin.x, 2, map.width - w - 2)
	var oy := clampi(origin.y, 2, map.height - h - 2)
	for dy in range(h):
		for dx in range(w):
			var c := Vector2i(ox + dx, oy + dy)
			var ci := map.idx(c)
			map.plants.erase(ci)
			map.buildings.erase(ci)
			map.blueprints.erase(ci)
			var on_edge := (dx == 0 or dx == w - 1 or dy == 0 or dy == h - 1)
			map.terrain_grid[ci] = "AncientTile"
			if on_edge:
				_spawn_building(c, "Wall", "BlocksGranite")
	# Interior ancient cryptosleep caskets, masterwork art & spacer treasure
	var pod1 := _spawn_building(Vector2i(ox + 2, oy + 2), "AncientCryptosleepCasket", "Steel")
	pod1["opened"] = false
	var pod2 := _spawn_building(Vector2i(ox + 4, oy + 2), "AncientCryptosleepCasket", "Steel")
	pod2["opened"] = false
	var art := _spawn_building(Vector2i(ox + 3, oy + 4), "SculptureSmall", "Gold")
	art["quality"] = "Masterwork"
	var torch := _spawn_building(Vector2i(ox + 1, oy + 4), "TorchLamp", "Steel")
	torch["fuel"] = 40.0
	map.add_item_at(Vector2i(ox + 5, oy + 4), {"id": clock.next_id("itm"), "defName": "Apparel_PowerArmor", "quality": "Legendary", "count": 1, "rot_progress": 0.0})
	map.add_item_at(Vector2i(ox + 5, oy + 3), {"id": clock.next_id("itm"), "defName": "Gun_ChargeRifle", "quality": "Masterwork", "count": 1, "rot_progress": 0.0})
	map.add_item_at(Vector2i(ox + 2, oy + 4), {"id": clock.next_id("itm"), "defName": "Gold", "count": 85, "rot_progress": 0.0})
	map.add_item_at(Vector2i(ox + 4, oy + 4), {"id": clock.next_id("itm"), "defName": "Plasteel", "count": 50, "rot_progress": 0.0})
	ancient_danger_state = "sealed"
	ancient_danger_rect = [ox, oy, w, h]
	env.rebuild_rooms(map)
	return {"ok": true, "rect": ancient_danger_rect}


func breach_ancient_danger() -> Dictionary:
	if ancient_danger_state == "none" or ancient_danger_rect.size() < 4:
		spawn_ancient_danger(Vector2i(maxi(2, map.width - 11), maxi(2, map.height - 9)))
	if ancient_danger_state == "opened":
		return {"ok": false, "message": "고대 위험 유적이 이미 개봉되었습니다."}
	var ox := int(ancient_danger_rect[0])
	var oy := int(ancient_danger_rect[1])
	var h := int(ancient_danger_rect[3])
	# Breach the western granite wall (2 tiles) & open cryptosleep pods
	for by in [oy + int(h / 2) - 1, oy + int(h / 2)]:
		var bc := Vector2i(ox, by)
		var bci := map.idx(bc)
		map.buildings.erase(bci)
		map.add_filth(bc, "rubble")
	for bi in map.buildings.keys():
		var b: Dictionary = map.buildings[bi]
		if str(b.get("defName", "")) == "AncientCryptosleepCasket":
			b["opened"] = true
	ancient_danger_state = "opened"
	env.rebuild_rooms(map)
	# Awaken 2 Ancient Guardian Mechanoids inside the shrine
	var g_defs: Array[String] = ["Mech_Scyther", "Mech_Lancer"]
	for i in range(g_defs.size()):
		var mdef: String = g_defs[i]
		var spec: Dictionary = MECH_SPECS[mdef]
		var m := {
			"id": clock.next_id("mech"),
			"name": "고대 수호 " + str(spec["name"]),
			"race": "Human",
			"hostile": true,
			"is_mechanoid": true,
			"mech_def": mdef,
			"mech_sprite": str(spec["sprite"]),
			"mech_armor": float(spec["armor"]),
			"mech_speed": float(spec["speed"]),
			"x": float(ox + 2 + i * 2) + 0.5,
			"y": float(oy + 3) + 0.5,
			"facing": "west",
			"traits": [],
			"equipment": {"primary": {"defName": str(spec["weapon"]), "stuff": "", "quality": "Excellent", "hp": 200.0}, "apparel": []},
			"appearance": {"role": "고대 유적 수호기"},
			"work_priorities": {},
			"drafted": false,
			"sleeping": false,
			"job": null,
			"carry": null,
			"combat_cooldown": 18 + i * 10,
			"attack_target_id": "",
		}
		mind.init_pawn_mind(m)
		health.init_pawn_health(m)
		m["skills"]["Shooting"]["level"] = 10
		m["skills"]["Melee"]["level"] = 11
		raiders.append(m)
	push_effect("explosion", float(ox) + 0.5, float(oy + int(h / 2)), "#c78cff", "고대 봉인 해제!", 1.2, 0.0, 0.0, 2.4)
	push_letter("threat", "고대 위험!", "고대 위험 유적 개봉!", "봉인된 화강암 석실이 열리며 고대 동면관과 수호 메카노이드 2기가 깨어났습니다! 제압 후 전설급 해병대 강화복·전자기소총·황금을 회수하세요!")
	push_audio("raid_big")
	return {"ok": true, "rect": ancient_danger_rect, "message": "고대 위험 유적을 개봉했습니다! 수호 메카노이드가 깨어났습니다!"}


func furnish_luxury_room() -> Dictionary:
	# Upgrades cabin interior (11..15, 11..13) with royal red carpet, Legendary Grand Sculpture, dining table & chair, and grants RimWorld room mood thoughts!
	for x in range(11, 16):
		for y in range(11, 14):
			var c := Vector2i(x, y)
			if map.in_bounds(c):
				map.terrain_grid[map.idx(c)] = "CarpetRed"
	var art_cell := Vector2i(13, 13)
	if map.in_bounds(art_cell):
		map.buildings.erase(map.idx(art_cell))
		var sc := _spawn_building(art_cell, "SculptureGrand", "Gold")
		sc["quality"] = "Legendary"
	var tbl_cell := Vector2i(14, 13)
	if map.in_bounds(tbl_cell) and not map.buildings.has(map.idx(tbl_cell)):
		var tb := _spawn_building(tbl_cell, "Table2x2c", "WoodLog")
		tb["quality"] = "Masterwork"
	var pot_cell := Vector2i(12, 11)
	if map.in_bounds(pot_cell) and not map.buildings.has(map.idx(pot_cell)):
		_spawn_building(pot_cell, "PlantPot", "WoodLog")
	env.rebuild_rooms(map)
	var rid := map.room_id_grid[map.idx(Vector2i(13, 12))]
	var imp := float(env.rooms.get(rid, {}).get("impressiveness", 0.0))
	var imp_lbl := str(env.rooms.get(rid, {}).get("impressiveness_label", "경이로움"))
	for p in colonists:
		if not bool(p.get("dead", false)):
			p["thoughts"].append({"defName": "AteInImpressiveDiningRoom", "label": "경이로운 식당·휴게실 (+8)", "stage": 5, "moodOffset": 8.0, "expiresTick": clock.ticks_game + RWorldClock.TICKS_PER_DAY * 3})
			p["needs"]["mood"] = clampf(float(p["needs"].get("mood", 0.7)) + 0.10, 0.0, 1.0)
	push_effect("hit", 13.5, 12.5, "#ffd97d", "방 등급: %s (%.0f)" % [imp_lbl, imp], 1.3)
	push_letter("positive", "호화 거처!", "경이로운 방 완성 (%.0f점)" % imp, "붉은 융단·전설급 황금 조각상·명품 식탁으로 실내 인상도가 %.0f점(%s)으로 상승해 정착민 전원에게 기분 +8 버프가 부여되었습니다!" % [imp, imp_lbl])
	push_audio("build")
	return {"ok": true, "impressiveness": imp, "label": imp_lbl, "message": "실내를 호화롭게 단장했습니다! (인상도 %.0f · %s)" % [imp, imp_lbl]}


func equip_spacer_gear(pawn: Dictionary, quality: String = "Legendary") -> Dictionary:
	if pawn.is_empty() or bool(pawn.get("dead", false)):
		return {"ok": false, "message": "장비를 착용할 주민을 찾을 수 없습니다."}
	pawn["equipment"]["primary"] = {"defName": "Gun_ChargeRifle", "stuff": "", "quality": "Masterwork", "hp": 150.0}
	pawn["equipment"]["apparel"] = [
		{"defName": "Apparel_PowerArmor", "stuff": "", "quality": quality, "hp": 380.0},
		{"defName": "Apparel_PowerArmorHelmet", "stuff": "", "quality": quality, "hp": 220.0},
	]
	pawn["appearance"]["apparel_type"] = "powerarmor"
	pawn["appearance"]["apparel_color"] = "#dce4ea"
	pawn["appearance"]["helmet_type"] = "powerarmorhelmet"
	push_effect("hit", float(pawn["x"]), float(pawn["y"]) - 0.25, "#8cecff", "전설 강화복·전자기소총!", 1.25)
	push_letter("positive", "전설 무장!", "%s 해병대 강화복 장착" % str(pawn["name"]), "%s이(가) %s 해병대 강화복(Power Armor)과 명품 전자기소총(Charge Rifle)으로 완전 무장했습니다!" % [str(pawn["name"]), quality])
	push_audio("click")
	return {"ok": true, "quality": quality, "message": "%s에게 %s 해병대 강화복·전자기소총을 장착했습니다!" % [str(pawn["name"]), quality]}


func build_hydroponics_greenhouse(origin: Vector2i = Vector2i(21, 17)) -> Dictionary:
	var w := 7
	var h := 5
	var ox := clampi(origin.x, 2, map.width - w - 2)
	var oy := clampi(origin.y, 2, map.height - h - 2)
	for dy in range(h):
		for dx in range(w):
			var c := Vector2i(ox + dx, oy + dy)
			var ci := map.idx(c)
			map.plants.erase(ci)
			map.buildings.erase(ci)
			map.blueprints.erase(ci)
			var on_edge := (dx == 0 or dx == w - 1 or dy == 0 or dy == h - 1)
			map.terrain_grid[ci] = "PavedTile"
			if on_edge:
				var dn := "Autodoor" if (dx == 0 and dy == int(h / 2)) else "Wall"
				_spawn_building(c, dn, "Steel")
	# Central SunLamp + Heater + 4 Hydroponics Basins with thriving 280% fertility Rice!
	var sl := _spawn_building(Vector2i(ox + 3, oy + 2), "SunLamp", "Steel")
	sl["powered"] = true
	var ht := _spawn_building(Vector2i(ox + 1, oy + 1), "Heater", "Steel")
	ht["powered"] = true
	ht["target_temp"] = 22.0
	var basin_offsets: Array[Vector2i] = [Vector2i(2, 1), Vector2i(4, 1), Vector2i(2, 3), Vector2i(4, 3), Vector2i(5, 2)]
	for bo in basin_offsets:
		var bc := Vector2i(ox + bo.x, oy + bo.y)
		var bci := map.idx(bc)
		var hb := _spawn_building(bc, "HydroponicsBasin", "Steel")
		hb["powered"] = true
		map.plants[bci] = {"defName": "Plant_Rice", "growth": 0.78}
	# Connect greenhouse to main PowerNet via conduits toward (18, 12)
	for cx in range(18, ox + 1):
		var cc := Vector2i(cx, mini(oy + 2, map.height - 2))
		if map.in_bounds(cc) and not map.buildings.has(map.idx(cc)):
			_spawn_building(cc, "PowerConduit", "Steel")
	for cy in range(12, oy + 3):
		var cc2 := Vector2i(18, cy)
		if map.in_bounds(cc2) and not map.buildings.has(map.idx(cc2)):
			_spawn_building(cc2, "PowerConduit", "Steel")
	env.rebuild_rooms(map)
	env.step_power_and_fuel(map, clock, 1)
	map.update_glow_grid(clock.cur_sky_glow())
	push_effect("hit", float(ox + 3) + 0.5, float(oy + 2) + 0.5, "#ffe87c", "수경재배 온실 가동! (비옥도 280%)", 1.3)
	push_letter("positive", "수경재배 온실!", "태양등·수경재배 온실 완공!", "실내 전열기와 태양등(100% 광량), 수경재배기(비옥도 280%)가 연결되어 혹한·야간에도 연중 고속 작물 재배가 가능합니다!")
	push_audio("build")
	return {"ok": true, "fertility": map.fertility_at(Vector2i(ox + 2, oy + 1)), "glow": map.glow_grid[map.idx(Vector2i(ox + 2, oy + 1))], "message": "태양등·수경재배 온실을 완공했습니다! (비옥도 280%)"}


func harness_geothermal(cell: Vector2i = Vector2i(-1, -1)) -> Dictionary:
	var target_c := cell
	if target_c.x < 0:
		for bi in map.buildings.keys():
			if str(map.buildings[bi].get("defName", "")) == "SteamGeyser":
				target_c = map.cell_from_idx(int(bi))
				break
	if target_c.x < 0:
		target_c = Vector2i(clampi(20, 2, map.width - 3), clampi(7, 2, map.height - 3))
	map.plants.erase(map.idx(target_c))
	var geo := _spawn_building(target_c, "GeothermalGenerator", "Steel")
	geo["powered"] = true
	# Link conduit down to (18, 11) main power grid
	for cy in range(mini(target_c.y, 11), maxi(target_c.y, 11) + 1):
		var cc := Vector2i(target_c.x, cy)
		if map.in_bounds(cc) and not map.buildings.has(map.idx(cc)):
			_spawn_building(cc, "PowerConduit", "Steel")
	for cx in range(mini(target_c.x, 18), maxi(target_c.x, 18) + 1):
		var cc2 := Vector2i(cx, 11)
		if map.in_bounds(cc2) and not map.buildings.has(map.idx(cc2)):
			_spawn_building(cc2, "PowerConduit", "Steel")
	env.rebuild_rooms(map)
	env.step_power_and_fuel(map, clock, 250)
	map.update_glow_grid(clock.cur_sky_glow())
	push_effect("hit", float(target_c.x) + 0.5, float(target_c.y) + 0.5, "#9cf0b4", "지열 발전 +3,600W!", 1.35)
	push_letter("positive", "지열 발전!", "지열 발전기 가동 (+3,600W)", "증기 간헐천 위에 지열 발전기를 건설하여 주야간 상시 3,600W 전력을 공급합니다! 태양등·포탑·전열기를 안정적으로 가동할 수 있습니다.")
	push_audio("geothermal")
	return {"ok": true, "cell": [target_c.x, target_c.y], "message": "지열 발전기 가동 시작! (+3,600W 상시 발전)"}


func spawn_infestation(origin: Vector2i = Vector2i(26, 8)) -> Dictionary:
	var ox := clampi(origin.x, 3, map.width - 5)
	var oy := clampi(origin.y, 3, map.height - 5)
	for dy in range(-1, 3):
		for dx in range(-1, 3):
			var c := Vector2i(ox + dx, oy + dy)
			if map.in_bounds(c):
				var ci := map.idx(c)
				map.plants.erase(ci)
				map.add_filth(c, "rubble")
	var h1 := _spawn_building(Vector2i(ox, oy), "Hive", "")
	h1["variant"] = 0
	var h2 := _spawn_building(Vector2i(ox + 2, oy + 1), "Hive", "")
	h2["variant"] = 1
	_spawn_building(Vector2i(ox - 1, oy + 1), "GlowPod", "")
	_spawn_building(Vector2i(ox + 2, oy - 1), "GlowPod", "")
	map.add_item_at(Vector2i(ox + 1, oy), {"id": clock.next_id("itm"), "defName": "InsectJelly", "count": 35, "rot_progress": 0.0})
	env.rebuild_rooms(map)
	map.update_glow_grid(clock.cur_sky_glow())

	var bugs_roster: Array[String] = ["Megaspider", "Spelopede", "Megascarab"]
	var spawned: Array = []
	for i in range(bugs_roster.size()):
		var bdef_n: String = bugs_roster[i]
		var spec: Dictionary = INSECT_SPECS[bdef_n]
		var bug := {
			"id": clock.next_id("bug"),
			"name": str(spec["name"]),
			"race": "Human",
			"hostile": true,
			"is_mechanoid": false,
			"is_insectoid": true,
			"insect_def": bdef_n,
			"insect_sprite": str(spec["sprite"]),
			"mech_armor": float(spec["armor"]),
			"mech_speed": float(spec["speed"]),
			"x": float(ox + (i % 2) * 2) + 0.5,
			"y": float(oy + 1 + int(i / 2)) + 0.5,
			"facing": "west",
			"traits": [],
			"equipment": {"primary": {"defName": "Insect_Mandibles", "stuff": "", "quality": "Normal", "hp": 150.0}, "apparel": []},
			"appearance": {"role": "군락 곤충"},
			"work_priorities": {},
			"drafted": false,
			"sleeping": false,
			"job": null,
			"carry": null,
			"combat_cooldown": 12 + i * 8,
			"attack_target_id": "",
		}
		mind.init_pawn_mind(bug)
		health.init_pawn_health(bug)
		for bp in bug["body_parts"]:
			bp["maxHp"] = float(bp["maxHp"]) * float(spec["hp_scale"])
			bp["hp"] = float(bp["maxHp"])
		bug["skills"]["Melee"]["level"] = 10
		raiders.append(bug)
		spawned.append(bug)
	push_effect("explosion", float(ox + 1), float(oy + 0.5), "#90ee68", "곤충 군락 출현!", 1.25, 0.0, 0.0, 2.5)
	push_letter("threat", "곤충 군락!", "지하 곤충 군락(Infestation) 출현!", "지면을 뚫고 군락 둥지(Hive) 2개와 발광 포자(GlowPod), 메가스파이더·스펠로피드·메가스카라브 %d마리가 출현했습니다! 군락을 소탕하고 곤충 젤리를 확보하세요!" % spawned.size())
	push_audio("hive_spawn")
	return {"ok": true, "count": spawned.size(), "message": "곤충 군락 둥지 2개와 대형 곤충 %d마리가 출현했습니다!" % spawned.size()}


func hold_marriage_ceremony() -> Dictionary:
	if colonists.size() < 2:
		return {"ok": false, "message": "결혼식을 올릴 주민 2명이 필요합니다."}
	var p_a: Dictionary = colonists[0]
	var p_b: Dictionary = colonists[1]
	var spot_c := Vector2i(13, 12)
	if map.in_bounds(spot_c) and not map.buildings.has(map.idx(spot_c)):
		_spawn_building(spot_c, "MarriageSpot", "")
	p_a["x"] = 12.7
	p_a["y"] = 12.5
	p_a["facing"] = "east"
	p_b["x"] = 13.9
	p_b["y"] = 12.5
	p_b["facing"] = "west"
	set_social_relation(str(p_a["id"]), str(p_b["id"]), 96, "배우자 (Spouse)")
	p_a["social_mote"] = {"icon": "heart", "expires": clock.ticks_game + 600}
	p_b["social_mote"] = {"icon": "marriageproposal", "expires": clock.ticks_game + 600}
	for idx_c in range(colonists.size()):
		var col_p: Dictionary = colonists[idx_c]
		if bool(col_p.get("dead", false)):
			continue
		ai.release_all_for(str(col_p["id"]))
		col_p["job"] = null
		if idx_c == 0 or idx_c == 1:
			col_p["thoughts"].append({"defName": "GotMarried", "label": "%s와(과) 결혼함! (+40)" % str(p_b["name"] if idx_c == 0 else p_a["name"]), "stage": 0, "moodOffset": 40.0, "expiresTick": clock.ticks_game + RWorldClock.TICKS_PER_DAY * 30})
			col_p["needs"]["mood"] = 1.0
		else:
			col_p["x"] = 13.3
			col_p["y"] = 13.5
			col_p["facing"] = "north"
			col_p["social_mote"] = {"icon": "deeptalk", "expires": clock.ticks_game + 600}
			col_p["thoughts"].append({"defName": "AttendedWedding", "label": "결혼식 하객 참석 (+15)", "stage": 0, "moodOffset": 15.0, "expiresTick": clock.ticks_game + RWorldClock.TICKS_PER_DAY * 10})
			col_p["needs"]["mood"] = clampf(float(col_p["needs"].get("mood", 0.7)) + 0.18, 0.0, 1.0)
	push_effect("hit", 13.3, 12.1, "#ff9ec6", "♥ 결혼식 성사! 기분 +40 ♥", 1.5)
	push_letter("positive", "결혼식 성사!", "%s ♥ %s 결혼식!" % [str(p_a["name"]), str(p_b["name"])], "정착민들이 모인 가운데 %s와(과) %s이(가) 부부의 연을 맺었습니다! 신혼부부에게 기분 +40, 하객에게 +15 버프가 부여되었습니다!" % [str(p_a["name"]), str(p_b["name"])])
	push_audio("trader")
	return {"ok": true, "spouses": [str(p_a["name"]), str(p_b["name"])], "message": "%s ♥ %s 결혼식이 성사되었습니다! (기분 +40)" % [str(p_a["name"]), str(p_b["name"])]}


func setup_orbital_and_pod_hub() -> Dictionary:
	# Places CommsConsole, OrbitalTradeBeacon, and fueled PodLauncher + Chemfuel stockpile
	var comms_c := Vector2i(16, 15)
	if map.in_bounds(comms_c):
		map.plants.erase(map.idx(comms_c))
		var cm := _spawn_building(comms_c, "CommsConsole", "Steel")
		cm["powered"] = true
	var beacon_c := Vector2i(15, 15)
	if map.in_bounds(beacon_c):
		map.plants.erase(map.idx(beacon_c))
		var bc := _spawn_building(beacon_c, "OrbitalTradeBeacon", "Steel")
		bc["powered"] = true
	var pod_c := Vector2i(19, 8)
	if map.in_bounds(pod_c):
		map.plants.erase(map.idx(pod_c))
		var pl := _spawn_building(pod_c, "PodLauncher", "Steel")
		pl["fuel"] = 150.0
		pl["has_pod"] = true
	map.add_item_at(Vector2i(20, 8), {"id": clock.next_id("itm"), "defName": "Chemfuel", "count": 90, "rot_progress": 0.0})
	for cx in range(16, 19):
		var cond_c := Vector2i(cx, 14)
		if map.in_bounds(cond_c) and not map.buildings.has(map.idx(cond_c)):
			_spawn_building(cond_c, "PowerConduit", "Steel")
	env.rebuild_rooms(map)
	env.step_power_and_fuel(map, clock, 0)
	map.update_glow_grid(clock.cur_sky_glow())
	push_audio("build")
	return {"ok": true, "message": "무역 통신기·궤도 무역 송신기·수송 포드 발사대를 설치했습니다!"}


func hail_orbital_trader() -> Dictionary:
	var has_comms := false
	for b in map.buildings.values():
		if str(b.get("defName", "")) == "CommsConsole":
			has_comms = true
			break
	if not has_comms:
		setup_orbital_and_pod_hub()
	orbital_ship = {"id": clock.next_id("orb"), "name": "궤도 희귀품 무역선 (스타라이트 호)", "kind": "Orbital_Exotic", "silver": 3200}
	if map.count_item_everywhere("Silver") >= 120:
		map.consume_items("Silver", 120)
	var drop_spots: Array[Vector2i] = [Vector2i(16, 16), Vector2i(17, 17), Vector2i(18, 16)]
	var cargos: Array = [
		[{"defName": "Beer", "count": 18}, {"defName": "Ambrosia", "count": 12}],
		[{"defName": "Chemfuel", "count": 75}, {"defName": "ComponentIndustrial", "count": 8}],
		[{"defName": "Plasteel", "count": 35}, {"defName": "Gold", "count": 40}],
	]
	for i in range(drop_spots.size()):
		var dc: Vector2i = drop_spots[i]
		drop_pods.append({
			"id": clock.next_id("pod"),
			"x": float(dc.x) + 0.5,
			"y": float(dc.y) + 0.5,
			"z": 7.5 + float(i) * 1.4,
			"ascending": false,
			"mechanoid": false,
			"cargo": cargos[i],
		})
	push_letter("positive", "궤도 보급!", "궤도 무역선 교신 · 드랍포드 투하!", "%s와(과) 교신하여 궤도 보급 드랍포드 3기가 무역 송신기 인근으로 강하 중입니다!" % str(orbital_ship["name"]))
	push_audio("comms_open")
	push_audio("pod_fall")
	return {"ok": true, "pods": drop_pods.size(), "ship": orbital_ship["name"], "message": "궤도 무역선과 교신 완료! 드랍포드 3기가 지상으로 강하합니다!"}


func launch_transport_pod(dest_node_id: String = "outlander", dest_name: String = "외지인 시민 정착지") -> Dictionary:
	var launcher_cell := Vector2i(-1, -1)
	var launcher_b: Dictionary = {}
	for bi in map.buildings.keys():
		if str(map.buildings[bi].get("defName", "")) == "PodLauncher":
			launcher_cell = map.cell_from_idx(int(bi))
			launcher_b = map.buildings[bi]
			break
	if launcher_cell.x < 0:
		setup_orbital_and_pod_hub()
		launcher_cell = Vector2i(19, 8)
		launcher_b = map.buildings.get(map.idx(launcher_cell), {})
	if float(launcher_b.get("fuel", 0.0)) < 50.0:
		if map.count_item_everywhere("Chemfuel") >= 50:
			map.consume_items("Chemfuel", 50)
			launcher_b["fuel"] = float(launcher_b.get("fuel", 0.0)) + 75.0
		else:
			return {"ok": false, "message": "수송 포드 연료(Chemfuel 50)가 부족합니다."}
	launcher_b["fuel"] = maxf(0.0, float(launcher_b.get("fuel", 75.0)) - 50.0)
	drop_pods.append({
		"id": clock.next_id("tpod"),
		"x": float(launcher_cell.x) + 0.5,
		"y": float(launcher_cell.y) + 0.5,
		"z": 0.4,
		"ascending": true,
		"mechanoid": false,
		"cargo": [],
	})
	var cv := story.form_caravan(100, 108, 2.5, [], {"Silver": 100}, clock)
	cv["destName"] = dest_name
	cv["destNodeId"] = dest_node_id
	cv["isTransportPod"] = true
	cv["progress"] = 0.45
	var f_after := story.adjust_goodwill("OutlanderCivil", 25)
	push_effect("ship_launch", float(launcher_cell.x) + 0.5, float(launcher_cell.y) + 0.8, "#ffbe64", "수송 포드 발사!", 1.25, 0.0, 0.0, 2.2)
	push_letter("positive", "포드 발사!", "수송 포드 궤도 발사 성공!", "%s 방면으로 화학연료 수송 포드를 발사했습니다! 외지인 우호도가 %+d(%s)로 상승했습니다." % [dest_name, int(f_after.get("goodwill", 0)), str(f_after.get("relation", "Ally"))])
	push_audio("pod_launch")
	return {"ok": true, "goodwill": int(f_after.get("goodwill", 0)), "message": "%s 방면으로 수송 포드를 발사했습니다! (우호도 +25)" % dest_name}


func spawn_crashed_ship_part(origin: Vector2i = Vector2i(26, 9)) -> Dictionary:
	var ox := clampi(origin.x, 4, map.width - 5)
	var oy := clampi(origin.y, 4, map.height - 5)
	for dy in range(-2, 3):
		for dx in range(-2, 3):
			var c := Vector2i(ox + dx, oy + dy)
			if map.in_bounds(c):
				var ci := map.idx(c)
				if Vector2(dx, dy).length() <= 3.2:
					map.plants.erase(ci) # Defoliation / scorch ring!
				if Vector2(dx, dy).length() <= 1.8:
					map.add_filth(c, "rubble")
	var sp := _spawn_building(Vector2i(ox, oy), "CrashedPsychicShipPart", "Plasteel")
	sp["hp"] = 600.0
	sp["maxHp"] = 600.0
	psychic_ship_cell = [ox, oy]
	# Apply RimWorld PsychicDroneMedium (-15) to colonists while active
	for col_p in colonists:
		if not bool(col_p.get("dead", false)):
			col_p["thoughts"].append({"defName": "PsychicDroneMedium", "label": "정신파 함선 파동 (-15)", "stage": 1, "moodOffset": -15.0, "expiresTick": clock.ticks_game + RWorldClock.TICKS_PER_DAY * 5})
	# Spawn 2 defending Mechanoids beside the crashed hull
	var guards: Array[String] = ["Mech_Lancer", "Mech_Scyther"]
	for i in range(guards.size()):
		var mdef: String = guards[i]
		var spec: Dictionary = MECH_SPECS[mdef]
		var m := {
			"id": clock.next_id("mech"),
			"name": "함선 호위 " + str(spec["name"]),
			"race": "Human",
			"hostile": true,
			"is_mechanoid": true,
			"mech_def": mdef,
			"mech_sprite": str(spec["sprite"]),
			"mech_armor": float(spec["armor"]),
			"mech_speed": float(spec["speed"]),
			"x": float(ox - 1 + i * 2) + 0.5,
			"y": float(oy + 1) + 0.5,
			"facing": "west",
			"traits": [],
			"equipment": {"primary": {"defName": str(spec["weapon"]), "stuff": "", "quality": "Normal", "hp": 200.0}, "apparel": []},
			"appearance": {"role": "정신파 함선 수호기"},
			"work_priorities": {},
			"drafted": false,
			"sleeping": false,
			"job": null,
			"carry": null,
			"combat_cooldown": 15 + i * 8,
			"attack_target_id": "",
		}
		mind.init_pawn_mind(m)
		health.init_pawn_health(m)
		m["skills"]["Shooting"]["level"] = 10
		m["skills"]["Melee"]["level"] = 11
		raiders.append(m)
	env.rebuild_rooms(map)
	push_effect("explosion", float(ox) + 0.5, float(oy) + 0.5, "#d86bff", "정신파 함선 추락!", 1.35, 0.0, 0.0, 2.8)
	push_letter("threat", "정신파 함선!", "추락한 고대 정신파 함선!", "메카노이드 정신파 함선 부위가 (%d, %d)에 추락하여 주변 식생을 고사시키고 정착민에게 두통(-15 기분)을 유발합니다! 파괴하면 AI 페르소나 코어를 획득합니다!" % [ox, oy])
	push_audio("psychic_pulse")
	return {"ok": true, "cell": [ox, oy], "message": "정신파 함선 부위가 추락했습니다! 파괴 시 AI 페르소나 코어를 획득합니다!"}


func destroy_crashed_ship_part() -> Dictionary:
	if psychic_ship_cell.size() < 2:
		return {"ok": false, "message": "활성 정신파 함선 부위가 없습니다."}
	var sc := Vector2i(int(psychic_ship_cell[0]), int(psychic_ship_cell[1]))
	map.buildings.erase(map.idx(sc))
	psychic_ship_cell = []
	for col_p in colonists:
		var th_arr: Array = col_p.get("thoughts", [])
		for ti in range(th_arr.size() - 1, -1, -1):
			if str(th_arr[ti].get("defName", "")) == "PsychicDroneMedium":
				th_arr.remove_at(ti)
	map.add_item_at(sc, {"id": clock.next_id("itm"), "defName": "AIPersonaCore", "count": 1, "rot_progress": 0.0})
	map.add_item_at(sc, {"id": clock.next_id("itm"), "defName": "Plasteel", "count": 40, "rot_progress": 0.0})
	env.rebuild_rooms(map)
	push_effect("explosion", float(sc.x) + 0.5, float(sc.y) + 0.5, "#88f2ff", "함선 파괴! +AI 코어", 1.3, 0.0, 0.0, 2.6)
	push_letter("positive", "함선 격파!", "정신파 함선 파괴 · AI 코어 회수!", "정신파 파동이 소멸하고 잔해에서 귀중한 AI 페르소나 코어(AIPersonaCore)와 플라스틸 40개를 획득했습니다!")
	push_audio("explosion")
	return {"ok": true, "message": "정신파 함선을 격파하고 AI 페르소나 코어를 회수했습니다!"}


func setup_brewery_and_memorial() -> Dictionary:
	# Builds Craft Brewery + 3 Fermenting Barrels + Ambrosia patch + Dignified Sarcophagus & Grand Stele Sanctuary
	var brew_c := Vector2i(9, 13)
	if map.in_bounds(brew_c):
		map.plants.erase(map.idx(brew_c))
		_spawn_building(brew_c, "Brewery", "WoodLog")
	var barrel_cells: Array[Vector2i] = [Vector2i(8, 14), Vector2i(9, 14), Vector2i(8, 15)]
	for bc in barrel_cells:
		if map.in_bounds(bc):
			map.plants.erase(map.idx(bc))
			var fb := _spawn_building(bc, "FermentingBarrel", "WoodLog")
			fb["ferment_progress"] = 0.78
	map.add_item_at(Vector2i(10, 15), {"id": clock.next_id("itm"), "defName": "Beer", "count": 24, "rot_progress": 0.0})
	map.add_item_at(Vector2i(11, 15), {"id": clock.next_id("itm"), "defName": "Ambrosia", "count": 16, "rot_progress": 0.0})
	# Wild Ambrosia sprout near river bank
	for amb_c in [Vector2i(6, 11), Vector2i(6, 12), Vector2i(7, 11)]:
		if map.in_bounds(amb_c) and not map.buildings.has(map.idx(amb_c)):
			map.plants[map.idx(amb_c)] = {"defName": "Plant_Ambrosia", "growth": 0.92}
	# Dignified Memorial Sanctuary north-west of prison at (7..9, 7..9)
	for mx in range(7, 10):
		for my in range(7, 10):
			var mc := Vector2i(mx, my)
			if map.in_bounds(mc):
				map.plants.erase(map.idx(mc))
				map.terrain_grid[map.idx(mc)] = "PavedTile"
	var sarc := _spawn_building(Vector2i(8, 8), "Sarcophagus", "BlocksGranite")
	sarc["full"] = true
	sarc["honored_name"] = "선대 개척자 카이"
	var stele := _spawn_building(Vector2i(7, 8), "SteleGrand", "Gold")
	stele["quality"] = "Masterwork"
	env.rebuild_rooms(map)
	push_audio("build")
	push_letter("positive", "양조장·기념비", "맥주 양조장 & 추모 기념비 완공", "발효통 3기를 갖춘 양조장과 선대 개척자를 기리는 화강암 석관·대형 기념비(Stele)가 완공되었습니다.")
	return {"ok": true, "message": "맥주 양조장·발효통 3기 및 추모 석관·기념비를 완공했습니다!"}


func hold_beer_social_toast() -> Dictionary:
	if map.count_item_everywhere("Beer") < 1:
		setup_brewery_and_memorial()
	map.consume_items("Beer", mini(3, map.count_item_everywhere("Beer")))
	if map.count_item_everywhere("Ambrosia") > 0:
		map.consume_items("Ambrosia", 1)
	for i in range(colonists.size()):
		var col_p: Dictionary = colonists[i]
		if bool(col_p.get("dead", false)):
			continue
		col_p["needs"]["joy"] = clampf(float(col_p["needs"].get("joy", 0.7)) + 0.30, 0.0, 1.0)
		col_p["thoughts"].append({"defName": "Inebriated_Warm", "label": "시원한 수제 맥주와 암브로시아 (+18)", "stage": 0, "moodOffset": 18.0, "expiresTick": clock.ticks_game + RWorldClock.TICKS_PER_DAY * 2})
		col_p["needs"]["mood"] = clampf(float(col_p["needs"].get("mood", 0.75)) + 0.18, 0.0, 1.0)
		col_p["social_mote"] = {"icon": "kindwords" if i % 2 == 0 else "chitchat", "expires": clock.ticks_game + 500}
	push_effect("hit", 9.5, 14.2, "#ffd66b", "건배! 맥주·암브로시아 연회 (+18)", 1.35)
	push_letter("positive", "맥주 연회!", "수제 맥주 & 암브로시아 건배!", "정착민들이 양조된 시원한 맥주와 암브로시아를 나누며 여가(+30%)와 기분(+18)을 크게 회복했습니다!")
	push_audio("drink_beer")
	return {"ok": true, "message": "정착민 전원이 수제 맥주·암브로시아 건배로 기분 +18을 얻었습니다!"}


func setup_deep_mining_rig() -> Dictionary:
	# Places Ground-Penetrating Scanner + reveals 3 underground mineral lodes + installs 2 DeepDrills
	var scan_c := Vector2i(16, 17)
	if map.in_bounds(scan_c):
		map.plants.erase(map.idx(scan_c))
		var sc := _spawn_building(scan_c, "GroundPenetratingScanner", "Steel")
		sc["powered"] = true
	var lodes: Array = [
		{"origin": Vector2i(18, 17), "defName": "Plasteel", "count": 150},
		{"origin": Vector2i(21, 17), "defName": "Uranium", "count": 120},
		{"origin": Vector2i(15, 19), "defName": "Jade", "count": 90},
	]
	for ld in lodes:
		var lo: Vector2i = ld["origin"]
		for dy in range(2):
			for dx in range(2):
				var lc := Vector2i(lo.x + dx, lo.y + dy)
				if map.in_bounds(lc):
					deep_ore_grid[map.idx(lc)] = {"defName": str(ld["defName"]), "count": int(ld["count"])}
	for drill_c in [Vector2i(18, 17), Vector2i(21, 17)]:
		if map.in_bounds(drill_c):
			map.plants.erase(map.idx(drill_c))
			var dd := _spawn_building(drill_c, "DeepDrill", "Steel")
			dd["powered"] = true
			dd["drill_progress"] = 0.65
	for cx in range(16, 22):
		var cc := Vector2i(cx, 16)
		if map.in_bounds(cc) and not map.buildings.has(map.idx(cc)):
			_spawn_building(cc, "PowerConduit", "Steel")
	for cy in range(13, 17):
		var cc2 := Vector2i(17, cy)
		if map.in_bounds(cc2) and not map.buildings.has(map.idx(cc2)):
			_spawn_building(cc2, "PowerConduit", "Steel")
	env.rebuild_rooms(map)
	env.step_power_and_fuel(map, clock, 0)
	push_effect("hit", 18.5, 17.5, "#7ef5b8", "심층 광맥 탐지 완료!", 1.3)
	push_letter("positive", "심층 광맥!", "지면 투과 스캐너 탐지 완료!", "지하 깊은 곳에서 플라스틸·우라늄·비취(Jade) 심층 광맥 3곳을 발견하고 심층 시추기(DeepDrill) 2기를 가동했습니다!")
	push_audio("build")
	return {"ok": true, "lodes": deep_ore_grid.size(), "message": "플라스틸·우라늄·비취 지하 광맥 3곳 탐지 및 심층 시추기 가동 완료!"}


func extract_deep_drill_once() -> Dictionary:
	var extracted := 0
	for bi in map.buildings.keys():
		var b: Dictionary = map.buildings[bi]
		if str(b.get("defName", "")) == "DeepDrill" and bool(b.get("powered", false)):
			var ci := int(bi)
			if deep_ore_grid.has(ci):
				var ore: Dictionary = deep_ore_grid[ci]
				var odn := str(ore.get("defName", "Plasteel"))
				var take := mini(25, int(ore.get("count", 25)))
				ore["count"] = int(ore["count"]) - take
				if int(ore["count"]) <= 0:
					deep_ore_grid.erase(ci)
				var dc := map.cell_from_idx(ci)
				map.add_item_at(dc, {"id": clock.next_id("itm"), "defName": odn, "count": take, "rot_progress": 0.0})
				push_effect("hit", float(dc.x) + 0.5, float(dc.y) + 0.3, "#8cf2c0", "+%d %s 시추!" % [take, odn], 1.1)
				extracted += take
	if extracted > 0:
		push_audio("mine")
	return {"ok": extracted > 0, "extracted": extracted, "message": "심층 시추기로 지하 광물 %d개를 채굴했습니다!" % extracted if extracted > 0 else "가동 중인 심층 시추기가 없습니다."}


func setup_wind_turbine(cell: Vector2i = Vector2i(18, 8)) -> Dictionary:
	var wc := Vector2i(clampi(cell.x, 3, map.width - 4), clampi(cell.y, 3, map.height - 4))
	for dy in range(-1, 2):
		for dx in range(-2, 3):
			var cc := Vector2i(wc.x + dx, wc.y + dy)
			if map.in_bounds(cc):
				map.plants.erase(map.idx(cc))
	var wt := _spawn_building(wc, "WindTurbine", "Steel")
	wt["powered"] = true
	for cy in range(wc.y, 12):
		var pc := Vector2i(wc.x, cy)
		if map.in_bounds(pc) and not map.buildings.has(map.idx(pc)):
			_spawn_building(pc, "PowerConduit", "Steel")
	env.rebuild_rooms(map)
	env.step_power_and_fuel(map, clock, 0)
	push_effect("hit", float(wc.x) + 0.5, float(wc.y) + 0.5, "#a8f2ff", "풍력 발전기 가동! (+1,955W)", 1.25)
	push_letter("positive", "풍력 발전!", "풍력 발전기(WindTurbine) 완공", "일식이나 야간에도 바람으로 최대 2,300W 전력을 생산하는 풍력 발전기가 전력망에 연결되었습니다!")
	push_audio("wind")
	return {"ok": true, "cell": [wc.x, wc.y], "message": "풍력 발전기(WindTurbine)를 건설하고 전력망에 연결했습니다!"}


func set_space_condition(cond: String) -> Dictionary:
	# "", "Eclipse", "SolarFlare", "ToxicFallout", "ColdSnap", "HeatWave", "VolcanicWinter"
	env.game_condition = cond
	var cur_glow := 0.06 if cond == "Eclipse" else (clock.cur_sky_glow() * 0.48 if cond == "VolcanicWinter" else (clock.cur_sky_glow() * 0.62 if cond == "ToxicFallout" else clock.cur_sky_glow()))
	env.compute_outdoor_temp(clock)
	env.step_power_and_fuel(map, clock, 0)
	env.step_temperature_rare(map, clock)
	map.update_glow_grid(cur_glow)
	if cond == "Eclipse":
		push_letter("warning", "일식 발생!", "개기 일식(Eclipse) 시작!", "달이 항성을 가려 주간 태양광이 차단되었습니다! 풍력·지열·화학연료 발전기와 축전지로 전력을 유지하세요.")
		push_audio("raid")
		return {"ok": true, "condition": cond, "message": "개기 일식(Eclipse)이 발생했습니다! 태양광이 차단됩니다."}
	elif cond == "SolarFlare":
		push_letter("threat", "흑점 폭발!", "태양 흑점 폭발(Solar Flare) EMP!", "강력한 전자기 폭풍이 행성을 강타해 모든 전기 설비와 포탑이 일시 마비되었습니다! 수동 냉각기와 소총으로 대비하세요.")
		push_audio("raid_big")
		return {"ok": true, "condition": cond, "message": "태양 흑점 폭발(Solar Flare) 발생! 전기 설비가 일시 정지됩니다!"}
	elif cond == "ToxicFallout":
		push_letter("threat", "독성 낙진!", "독성 낙진(Toxic Fallout) 경보!", "유독성 녹황색 재가 대기 전체를 뒤덮었습니다! 지붕 없는 야외에 노출된 생명체에게 독성 축적(ToxicBuildup)이 진행됩니다. 지붕 아래로 대피하세요!")
		push_audio("raid_big")
		return {"ok": true, "condition": cond, "message": "독성 낙진(Toxic Fallout)이 시작되었습니다! 실내·지붕 아래로 대피하세요!"}
	elif cond == "ColdSnap":
		push_letter("warning", "한파 내습!", "기습 한파(Cold Snap · -22°C) 경보!", "혹독한 한파가 정착지를 덮쳐 기온이 %.1f°C까지 급강하했습니다! 야외 노지 작물이 냉해를 입으니 실내 전열기와 온실을 가동하세요!" % env.outdoor_temp)
		push_audio("raid")
		return {"ok": true, "condition": cond, "outdoorTemp": env.outdoor_temp, "message": "기습 한파(Cold Snap · %.0f°C)가 발생했습니다! 전열기와 실내 온실을 확인하세요." % env.outdoor_temp}
	elif cond == "HeatWave":
		push_letter("threat", "폭염 경보!", "극심한 폭염(Heat Wave · +20°C) 경보!", "살인적인 열파로 실외 기온이 %.1f°C까지 치솟았습니다! 냉방기(Cooler)와 목재 수동 냉각기(PassiveCooler)로 열사병(Heatstroke)을 예방하세요!" % env.outdoor_temp)
		push_audio("raid_big")
		return {"ok": true, "condition": cond, "outdoorTemp": env.outdoor_temp, "message": "극심한 폭염(Heat Wave · %.0f°C)이 시작되었습니다! 냉방기와 수동 냉각기를 가동하세요." % env.outdoor_temp}
	elif cond == "VolcanicWinter":
		push_letter("warning", "화산 겨울!", "화산 겨울(Volcanic Winter · -11°C) 화산재 구름!", "대규모 화산 분출로 성층권이 화산재로 뒤덮여 일조량이 48%%로 감소하고 실외 기온이 %.1f°C로 하락했습니다! 수차·풍력 발전과 온실을 가동하세요." % env.outdoor_temp)
		push_audio("raid")
		return {"ok": true, "condition": cond, "outdoorTemp": env.outdoor_temp, "message": "화산 겨울(Volcanic Winter · %.0f°C)이 시작되어 화산재가 태양광을 가립니다!" % env.outdoor_temp}
	elif cond == "Aurora":
		if clock.cur_sky_glow() > 0.55:
			clock.ticks_abs_offset = 22 * RWorldClock.TICKS_PER_HOUR - (clock.ticks_game % RWorldClock.TICKS_PER_DAY)
			env.compute_outdoor_temp(clock)
		map.update_glow_grid(0.38)
		var aurora_cnt := _apply_aurora_or_drone_thoughts()
		push_letter("positive", "극광(Aurora)!", "밤하늘의 신비한 극광(Aurora) 출현! (+14 기분)", "에메랄드와 보랏빛 오로라 커튼이 변방 행성의 밤하늘을 찬란하게 수놓아 정착민 %d명에게 기분 +14 경탄 버프가 부여되었습니다!" % aurora_cnt)
		push_audio("trader")
		return {"ok": true, "condition": cond, "buffed": aurora_cnt, "message": "밤하늘에 찬란한 극광(Aurora)이 펼쳐져 정착민 기분이 +14 상승했습니다!"}
	elif cond == "PsychicDroneHigh":
		var affected_cnt := _apply_aurora_or_drone_thoughts()
		push_letter("threat", "고강도 정신 드론!", "고강도 정신 드론(Psychic Drone High · -22 기분)!", "미지의 초월 지성체가 내뿜는 끔찍한 정신 파동이 정착민 %d명의 뇌리를 강타합니다(-22 기분)! 정신 은박 투구(Psychic Foil Helmet)를 착용해 정신 감응도를 90%% 차폐하세요!" % affected_cnt)
		push_audio("psychic_pulse")
		return {"ok": true, "condition": cond, "affected": affected_cnt, "message": "고강도 정신 드론(-22 기분)이 시작되었습니다! 정신 은박 투구로 차폐하세요!"}
	return {"ok": true, "condition": "", "outdoorTemp": env.outdoor_temp, "message": "우주·대기 이상 기상이 해제되어 정착지가 정상 복구되었습니다."}


func spawn_rare_thrumbo(pos: Vector2 = Vector2(23.5, 9.5)) -> Dictionary:
	var tc := Vector2i(clampi(int(pos.x), 4, map.width - 4), clampi(int(pos.y), 3, map.height - 4))
	var th := _create_animal("Thrumbo", Vector2(tc) + Vector2(0.5, 0.5), false, "희귀 트럼보", "west")
	animals.append(th)
	push_effect("hit", float(tc.x) + 0.5, float(tc.y), "#fff2b5", "★ 희귀 영물 트럼보 출현! ★", 1.45)
	push_letter("positive", "희귀 트럼보!", "신비한 영물 트럼보 방문!", "거대하고 지혜로운 영물 트럼보(체력 400)가 정착지 인근 숲에 나타났습니다! 고숙련 조련사가 길들이거나 사냥해 전설적인 트럼보 뿔을 얻을 수 있습니다.")
	push_audio("thrumbo")
	return {"ok": true, "animal": th, "message": "희귀 영물 트럼보(Thrumbo)가 정착지 인근에 나타났습니다!"}


func setup_heavy_turret_battery() -> Dictionary:
	# Deploys Autocannon Turret + Uranium Slug Sniper Turret + Uranium ammo stock
	var ac_cell := Vector2i(20, 12)
	var sn_cell := Vector2i(20, 16)
	for hc in [ac_cell, sn_cell]:
		if map.in_bounds(hc):
			map.plants.erase(map.idx(hc))
			map.buildings.erase(map.idx(hc))
	var ac := _spawn_building(ac_cell, "Turret_Autocannon", "Steel")
	ac["powered"] = true
	ac["aim_angle"] = 0.0
	ac["burst_cooldown"] = 0
	var sn := _spawn_building(sn_cell, "Turret_Sniper", "Plasteel")
	sn["powered"] = true
	sn["aim_angle"] = 0.0
	sn["burst_cooldown"] = 0
	for cy in range(12, 17):
		var cc := Vector2i(19, cy)
		if map.in_bounds(cc) and not map.buildings.has(map.idx(cc)):
			_spawn_building(cc, "PowerConduit", "Steel")
	map.add_item_at(Vector2i(18, 16), {"id": clock.next_id("itm"), "defName": "Uranium", "count": 60, "rot_progress": 0.0})
	env.rebuild_rooms(map)
	env.step_power_and_fuel(map, clock, 0)
	push_effect("hit", 20.5, 14.0, "#ffd875", "오토캐논·우라늄 슬러그 중포탑 가동!", 1.35)
	push_letter("positive", "중포탑 방어선!", "오토캐논 & 우라늄 슬러그 중포탑 배치!", "대구경 연사 오토캐논 포탑과 초장거리 장갑관통(AP 75%) 우라늄 슬러그 저격 포탑이 방어선에 배치되었습니다!")
	push_audio("build")
	return {"ok": true, "message": "오토캐논 중포탑·우라늄 슬러그 저격 포탑 방어선을 구축했습니다!"}


func setup_boomalope_and_firefoam() -> Dictionary:
	# Tames/spawns a Chemfuel-producing Boomalope + installs automatic FirefoamPoppers protecting cabin & fuel yard
	var tamed_booms := 0
	for a in animals:
		if not bool(a.get("dead", false)) and str(a.get("species", "")) == "Boomalope":
			a["tamed"] = true
			a["name"] = "가축 폭탄사슴"
			a["x"] = 16.5
			a["y"] = 15.5
			a["chemfuel_fullness"] = 1.0
			tamed_booms += 1
			break
	if tamed_booms == 0:
		var nb := _create_animal("Boomalope", Vector2(16.5, 15.5), true, "가축 폭탄사슴", "south")
		nb["chemfuel_fullness"] = 1.0
		animals.append(nb)
	for pop_c in [Vector2i(15, 13), Vector2i(17, 15)]:
		if map.in_bounds(pop_c):
			map.plants.erase(map.idx(pop_c))
			var fp := _spawn_building(pop_c, "FirefoamPopper", "Steel")
			fp["armed"] = true
	var milk_res := milk_boomalopes()
	env.rebuild_rooms(map)
	push_audio("build")
	push_letter("positive", "방화수·거품기!", "폭탄사슴 화학연료 착유 & 자동 소방 거품기 설치!", "가축 폭탄사슴에서 화학연료(%d)를 착유하고, 폭발 화재 시 반경 3.8칸 불길을 즉시 진화하는 소방 거품기(FirefoamPopper) 2기를 배치했습니다!" % int(milk_res.get("yield", 22)))
	return {"ok": true, "yield": int(milk_res.get("yield", 22)), "message": "폭탄사슴 화학연료 착유(+%d) 및 자동 소방 거품기 2기 배치 완료!" % int(milk_res.get("yield", 22))}


func milk_boomalopes() -> Dictionary:
	var total_fuel := 0
	for a in animals:
		if not bool(a.get("dead", false)) and str(a.get("species", "")) == "Boomalope" and bool(a.get("tamed", false)):
			var amt := 22
			a["chemfuel_fullness"] = 0.25
			var dc := Vector2i(clampi(int(floor(float(a["x"]))), 1, map.width - 2), clampi(int(floor(float(a["y"]))), 1, map.height - 2))
			map.add_item_at(dc, {"id": clock.next_id("itm"), "defName": "Chemfuel", "count": amt, "rot_progress": 0.0})
			push_effect("hit", float(a["x"]), float(a["y"]) - 0.2, "#ffd06b", "+%d 화학연료 착유!" % amt, 1.15)
			total_fuel += amt
	if total_fuel > 0:
		push_audio("tame")
		return {"ok": true, "yield": total_fuel, "message": "폭탄사슴에서 화학연료 %d개를 착유했습니다!" % total_fuel}
	return {"ok": false, "yield": 0, "message": "착유 가능한 가축 폭탄사슴이 없습니다."}


func trigger_firefoam_popper(cell: Vector2i = Vector2i(-1, -1)) -> Dictionary:
	var pop_ci := -1
	if cell.x >= 0 and map.in_bounds(cell):
		var ci0 := map.idx(cell)
		if map.buildings.has(ci0) and str(map.buildings[ci0].get("defName", "")) == "FirefoamPopper":
			pop_ci = ci0
	if pop_ci < 0:
		for bi in map.buildings.keys():
			if str(map.buildings[bi].get("defName", "")) == "FirefoamPopper":
				pop_ci = int(bi)
				break
	if pop_ci < 0:
		return {"ok": false, "extinguished": 0, "message": "작동 가능한 소방 거품기(FirefoamPopper)가 없습니다."}
	var pc := map.cell_from_idx(pop_ci)
	var center := Vector2(pc) + Vector2(0.5, 0.5)
	var extinguished := 0
	for dy in range(-4, 5):
		for dx in range(-4, 5):
			var fc := Vector2i(pc.x + dx, pc.y + dy)
			if not map.in_bounds(fc):
				continue
			var d := (Vector2(fc) + Vector2(0.5, 0.5)).distance_to(center)
			if d <= 3.8:
				var fci := map.idx(fc)
				if map.fire_grid.has(fci):
					map.fire_grid.erase(fci)
					extinguished += 1
				if d <= 3.2:
					map.add_filth(fc, "firefoam")
	map.buildings.erase(pop_ci)
	production.place_blueprint(map, pc, "FirefoamPopper", "Steel")
	push_effect("firefoam_burst", center.x, center.y, "#f7e8ef", "소방 거품 분사!", 1.25, 0.0, 0.0, 3.6)
	push_audio("firefoam_pop")
	return {"ok": true, "extinguished": extinguished, "cell": [pc.x, pc.y], "message": "소방 거품기가 작동해 화염 %d칸을 즉시 진화하고 방화 거품을 살포했습니다!" % extinguished}


func equip_shield_belt(pawn: Dictionary, quality: String = "Masterwork") -> Dictionary:
	if pawn.is_empty() or bool(pawn.get("dead", false)):
		return {"ok": false, "message": "방어막 벨트를 장착할 주민을 찾을 수 없습니다."}
	var ap_arr: Array = pawn["equipment"]["apparel"]
	var found := false
	for ap in ap_arr:
		if ap is Dictionary and str(ap.get("defName", "")) == "Apparel_ShieldBelt":
			ap["quality"] = quality
			found = true
			break
	if not found:
		ap_arr.append({"defName": "Apparel_ShieldBelt", "stuff": "", "quality": quality, "hp": 160.0})
	var q_mult := 1.45 if quality == "Legendary" else (1.25 if quality == "Masterwork" else 1.0)
	var max_sh := 1.40 * q_mult
	pawn["shield_max"] = max_sh
	pawn["shield_energy"] = max_sh
	pawn["shield_recharge_ticks"] = 0
	push_effect("hit", float(pawn["x"]), float(pawn["y"]) - 0.25, "#72f0ff", "에너지 방어막 가동!", 1.2)
	push_letter("positive", "방어막 벨트!", "%s 에너지 방어막 벨트 장착" % str(pawn["name"]), "%s에게 %s 에너지 방어막 벨트(Shield Belt)를 장착했습니다! 적의 모든 원거리 총탄·에너지탄을 구체 보호막이 흡수합니다." % [str(pawn["name"]), quality])
	push_audio("shield_reset")
	return {"ok": true, "shieldMax": max_sh, "message": "%s에게 에너지 방어막 벨트(%s)를 장착했습니다!" % [str(pawn["name"]), quality]}


func _try_absorb_ranged_with_shield(target: Dictionary, raw_damage: float) -> bool:
	var sh_cur := float(target.get("shield_energy", 0.0))
	if sh_cur <= 0.0:
		return false
	var tx := float(target.get("x", 0.0))
	var ty := float(target.get("y", 0.0))
	var sh_max := maxf(0.1, float(target.get("shield_max", 1.4)))
	sh_cur -= raw_damage * 0.011
	if sh_cur > 0.0:
		target["shield_energy"] = sh_cur
		var pct := int(round((sh_cur / sh_max) * 100.0))
		push_effect("hit", tx, ty - 0.15, "#6ef0ff", "보호막 흡수! (%d%%)" % pct, 0.72)
		push_audio("shield_absorb")
	else:
		target["shield_energy"] = 0.0
		target["shield_recharge_ticks"] = 300
		push_effect("explosion", tx, ty, "#7cefff", "보호막 파쇄!", 0.95, 0.0, 0.0, 1.5)
		push_audio("shield_broken")
	return true


func setup_hitech_fabrication_lab(origin: Vector2i = Vector2i(9, 19)) -> Dictionary:
	var w := 7
	var h := 4
	var ox := clampi(origin.x, 2, map.width - w - 2)
	var oy := clampi(origin.y, 2, map.height - h - 1)
	for dy in range(h):
		for dx in range(w):
			var c := Vector2i(ox + dx, oy + dy)
			var ci := map.idx(c)
			map.plants.erase(ci)
			map.buildings.erase(ci)
			map.blueprints.erase(ci)
			map.terrain_grid[ci] = "PavedTile"
			var on_edge := (dx == 0 or dx == w - 1 or dy == 0 or dy == h - 1)
			if on_edge:
				var dn := "Autodoor" if (dy == 0 and dx == 3) else "Wall"
				_spawn_building(c, dn, "Steel")
	var hb := _spawn_building(Vector2i(ox + 2, oy + 1), "HiTechResearchBench", "Steel")
	hb["powered"] = true
	var ma := _spawn_building(Vector2i(ox + 1, oy + 2), "MultiAnalyzer", "Plasteel")
	ma["powered"] = true
	var fb := _spawn_building(Vector2i(ox + 4, oy + 1), "FabricationBench", "Steel")
	fb["powered"] = true
	var fp := _spawn_building(Vector2i(ox + 5, oy + 2), "FirefoamPopper", "Steel")
	fp["armed"] = true
	for cy in range(13, oy + 1):
		var pc := Vector2i(ox + 5, cy)
		if map.in_bounds(pc) and not map.buildings.has(map.idx(pc)):
			_spawn_building(pc, "PowerConduit", "Steel")
	for cx in range(ox + 5, 19):
		var pc2 := Vector2i(cx, 13)
		if map.in_bounds(pc2) and not map.buildings.has(map.idx(pc2)):
			_spawn_building(pc2, "PowerConduit", "Steel")
	map.add_item_at(Vector2i(ox + 3, oy + 2), {"id": clock.next_id("itm"), "defName": "ComponentSpacer", "count": 4, "rot_progress": 0.0})
	env.rebuild_rooms(map)
	env.step_power_and_fuel(map, clock, 0)
	push_effect("hit", float(ox + 3) + 0.5, float(oy + 1) + 0.5, "#8cf2ff", "고급 연구·정밀 조립실 완공!", 1.3)
	push_letter("positive", "첨단 공방!", "고급 연구대·멀티 분석기 & 정밀 조립실 완공!", "멀티 분석기 연동 고급 연구대(연구 속도 165%)와 고급 부품·바이오닉 의수·방어막 벨트를 자체 생산하는 정밀 조립 작업대(FabricationBench)가 가동되었습니다!")
	push_audio("build")
	return {"ok": true, "researchSpeed": get_research_speed_factor(), "message": "고급 연구대·멀티 분석기(165%) 및 정밀 조립 작업대 공방을 완공했습니다!"}


func get_research_speed_factor() -> float:
	var has_hitech := false
	var hitech_c := Vector2i(-1, -1)
	var has_multi := false
	for bi in map.buildings.keys():
		var b: Dictionary = map.buildings[bi]
		var dn := str(b.get("defName", ""))
		if dn == "HiTechResearchBench" and bool(b.get("powered", false)):
			has_hitech = true
			hitech_c = map.cell_from_idx(int(bi))
	if has_hitech:
		for bi2 in map.buildings.keys():
			var b2: Dictionary = map.buildings[bi2]
			if str(b2.get("defName", "")) == "MultiAnalyzer" and bool(b2.get("powered", false)):
				if map.cell_from_idx(int(bi2)).distance_to(hitech_c) <= 5.5:
					has_multi = true
					break
	return 1.65 if (has_hitech and has_multi) else (1.25 if has_hitech else 1.0)


func fabricate_spacer_item(item_def: String = "ComponentSpacer") -> Dictionary:
	var bench_c := Vector2i(-1, -1)
	for bi in map.buildings.keys():
		var b: Dictionary = map.buildings[bi]
		if str(b.get("defName", "")) == "FabricationBench":
			bench_c = map.cell_from_idx(int(bi))
			break
	if bench_c.x < 0:
		setup_hitech_fabrication_lab()
		bench_c = Vector2i(13, 20)
	var out_cnt := 2 if item_def == "ComponentSpacer" else 1
	var drop_c := Vector2i(clampi(bench_c.x, 1, map.width - 2), clampi(bench_c.y + 1, 1, map.height - 2))
	var out_quality := "Masterwork"
	for col_i in colonists:
		if not bool(col_i.get("dead", false)) and str(col_i.get("inspiration", "")) == "Inspired_Creativity":
			out_quality = "Legendary"
			col_i["inspiration"] = ""
			col_i["inspiration_label"] = ""
			push_effect("hit", float(col_i["x"]), float(col_i["y"]) - 0.3, "#ffe66b", "★ 창작 영감 발현! 전설(Legendary) 완성!", 1.4)
			break
	map.add_item_at(drop_c, {"id": clock.next_id("itm"), "defName": item_def, "quality": out_quality, "count": out_cnt, "rot_progress": 0.0})
	if not colonists.is_empty():
		mind.learn_skill(colonists[0], "Crafting", 260.0)
	var lbl_map := {"ComponentSpacer": "고급 부품", "BionicArm": "바이오닉 팔", "BionicEye": "바이오닉 눈", "Apparel_ShieldBelt": "에너지 방어막 벨트"}
	var ko_lbl := str(lbl_map.get(item_def, item_def))
	push_effect("hit", float(bench_c.x) + 0.5, float(bench_c.y) + 0.3, "#9ef5ff", "+%d %s 제작!" % [out_cnt, ko_lbl], 1.2)
	push_audio("build")
	return {"ok": true, "defName": item_def, "count": out_cnt, "message": "정밀 조립 작업대에서 %s %d개를 제작했습니다!" % [ko_lbl, out_cnt]}


func spawn_refugee_pod_crash(cell: Vector2i = Vector2i(24, 15)) -> Dictionary:
	var rc := Vector2i(clampi(cell.x, 4, map.width - 4), clampi(cell.y, 4, map.height - 4))
	map.plants.erase(map.idx(rc))
	map.add_filth(rc, "rubble")
	drop_pods.append({
		"id": clock.next_id("rpod"),
		"x": float(rc.x) + 0.5,
		"y": float(rc.y) + 0.5,
		"z": 5.2,
		"ascending": false,
		"mechanoid": false,
		"cargo": [{"defName": "MealSurvivalPack", "count": 4}],
	})
	var ref_names := ["지수", "한결", "유진", "하준"]
	var rname: String = ref_names[refugees.size() % ref_names.size()]
	var ref := _create_colonist(rname, Vector2(rc) + Vector2(0.5, 0.5), {"Intellectual": 11, "Medicine": 9, "Shooting": 8}, [{"defName": "FastLearner"}, {"defName": "Optimist"}], {
		"gender": "female", "body_type": "female", "head_type": "female_average_normal", "hair_style": "flowy",
		"skin_color": "#f1cfb3", "hair_color": "#452d22", "apparel_type": "duster", "apparel_color": "#5d88b8", "role": "추락 탈출포드 생존자",
	})
	ref["downed"] = true
	ref["hediffs"].append({
		"defName": "Crush",
		"part": "Leg",
		"severity": 11.0,
		"bleedRate": 0.14,
		"injury": true,
		"tended": false,
		"tendQuality": 0.0,
	})
	refugees.append(ref)
	push_effect("explosion", float(rc.x) + 0.5, float(rc.y) + 0.5, "#ffba66", "구조 포드 추락!", 1.25, 0.0, 0.0, 1.8)
	push_letter("warning", "구원 포드 추락!", "부상당한 탈출 포드 난민 추락!", "우주선 잔해에서 사출된 구명 포드가 (%d, %d)에 불시착했습니다! 출혈 중인 생존자 %s을(를) 긴급 구조·치료하면 정착민으로 합류합니다!" % [rc.x, rc.y, rname])
	push_audio("pod_fall")
	return {"ok": true, "refugee": ref, "cell": [rc.x, rc.y], "message": "(%d, %d)에 부상 난민 %s의 구명 포드가 추락했습니다! 구조해 치료하세요." % [rc.x, rc.y, rname]}


func rescue_crashed_refugee() -> Dictionary:
	if refugees.is_empty():
		return {"ok": false, "message": "현재 구조 대기 중인 추락 난민이 없습니다."}
	var ref: Dictionary = refugees.pop_front()
	if bool(ref.get("dead", false)):
		return {"ok": false, "message": "난민이 이미 사망했습니다."}
	var bed_c := Vector2i(14, 11)
	for bi in map.buildings.keys():
		var b: Dictionary = map.buildings[bi]
		if str(b.get("defName", "")) == "Bed" and not bool(b.get("prisoner", false)):
			bed_c = map.cell_from_idx(int(bi))
			break
	ref["x"] = float(bed_c.x) + 0.5
	ref["y"] = float(bed_c.y) + 0.5
	ref["facing"] = "south"
	var doc: Dictionary = colonists[0] if not colonists.is_empty() else {}
	var med := "MedicineIndustrial" if map.count_item_everywhere("MedicineIndustrial") > 0 else ""
	if not med.is_empty():
		map.consume_items("MedicineIndustrial", 1)
	health.tend_pawn(doc, ref, med, 0.10)
	for h in ref.get("hediffs", []):
		h["severity"] = minf(float(h.get("severity", 0.0)), 2.5)
	ref["downed"] = false
	ref["appearance"]["role"] = "구조된 과학자 · 합류"
	ref["thoughts"].append({"defName": "RescuedJoined", "label": "생명의 은인 정착지 합류 (+15)", "stage": 0, "moodOffset": 15.0, "expiresTick": clock.ticks_game + RWorldClock.TICKS_PER_DAY * 6})
	ref["needs"]["mood"] = 0.92
	colonists.append(ref)
	push_effect("hit", float(ref["x"]), float(ref["y"]) - 0.2, "#86f5b0", "긴급 구조 · 정착지 합류!", 1.35)
	push_letter("positive", "난민 합류!", "%s 치료 완료 & 정착지 합류!" % str(ref["name"]), "추락 난민 %s의 출혈 부상을 치료하여 정착지의 새 주민(총 %d명)으로 합류했습니다!" % [str(ref["name"]), colonists.size()])
	push_audio("surgery")
	push_audio("tame")
	return {"ok": true, "colonist": ref, "totalColonists": colonists.size(), "message": "%s을(를) 구조·치료하여 새 정착민으로 맞이했습니다! (주민 %d명)" % [str(ref["name"]), colonists.size()]}


func setup_biofuel_power_plant() -> Dictionary:
	# Builds Biofuel Refinery + Chemfuel Powered Generator (+1000W) + Wood-Fired Generator (+1000W)
	var ref_c := Vector2i(16, 9)
	var cg_c := Vector2i(18, 10)
	var wg_c := Vector2i(19, 10)
	for c10 in [ref_c, cg_c, wg_c]:
		if map.in_bounds(c10):
			map.plants.erase(map.idx(c10))
			map.buildings.erase(map.idx(c10))
	var ref_b := _spawn_building(ref_c, "BiofuelRefinery", "Steel")
	ref_b["powered"] = true
	var cg := _spawn_building(cg_c, "ChemfuelPoweredGenerator", "Steel")
	cg["fuel"] = 75.0
	cg["powered"] = true
	var wg := _spawn_building(wg_c, "WoodFiredGenerator", "Steel")
	wg["fuel"] = 75.0
	wg["powered"] = true
	for cx in range(16, 20):
		var pc := Vector2i(cx, 11)
		if map.in_bounds(pc) and not map.buildings.has(map.idx(pc)):
			_spawn_building(pc, "PowerConduit", "Steel")
	var r_out := refine_biofuel()
	env.rebuild_rooms(map)
	env.step_power_and_fuel(map, clock, 0)
	push_effect("hit", 18.0, 10.2, "#ffd06b", "바이오연료 정제·화학연료 발전 가동! (+2,000W)", 1.3)
	push_letter("positive", "화학연료 발전!", "바이오연료 정제기 & 화학연료·화력 발전소 가동!", "유기물을 정제해 화학연료(+%d)를 생산하는 바이오연료 정제기와 일식·무풍에도 전천후 가동되는 발전기 2기(+2,000W)가 완공되었습니다!" % int(r_out.get("yield", 35)))
	push_audio("chemfuel_gen")
	return {"ok": true, "yield": int(r_out.get("yield", 35)), "message": "바이오연료 정제기(+35 화학연료) 및 화학연료·화력 발전기(+2,000W) 가동 완료!"}


func refine_biofuel() -> Dictionary:
	var ref_c := Vector2i(-1, -1)
	for bi in map.buildings.keys():
		if str(map.buildings[bi].get("defName", "")) == "BiofuelRefinery":
			ref_c = map.cell_from_idx(int(bi))
			break
	if ref_c.x < 0:
		return {"ok": false, "yield": 0, "message": "가동 중인 바이오연료 정제기(BiofuelRefinery)가 없습니다."}
	if map.count_item_everywhere("WoodLog") >= 35:
		map.consume_items("WoodLog", 35)
	var out_c := Vector2i(clampi(ref_c.x, 1, map.width - 2), clampi(ref_c.y + 1, 1, map.height - 2))
	map.add_item_at(out_c, {"id": clock.next_id("itm"), "defName": "Chemfuel", "count": 35, "rot_progress": 0.0})
	push_effect("hit", float(ref_c.x) + 0.5, float(ref_c.y) + 0.3, "#ffc862", "+35 바이오 화학연료 정제!", 1.1)
	push_audio("build")
	return {"ok": true, "yield": 35, "message": "바이오연료 정제기에서 화학연료 35개를 정제했습니다!"}


func deploy_passive_coolers() -> Dictionary:
	var placed := 0
	for y in range(11, 14):
		for x in range(11, 16):
			var pc_cell := Vector2i(x, y)
			if not map.in_bounds(pc_cell):
				continue
			var pci := map.idx(pc_cell)
			if not map.buildings.has(pci):
				var pcb := _spawn_building(pc_cell, "PassiveCooler", "WoodLog")
				pcb["fuel"] = 50.0
				placed += 1
				break
			elif str(map.buildings[pci].get("defName", "")) == "PassiveCooler":
				map.buildings[pci]["fuel"] = 50.0
				placed += 1
				break
		if placed >= 2:
			break
	env.step_temperature_rare(map, clock)
	push_effect("hit", 12.5, 12.5, "#7ce2ff", "수동 냉각기 가동! (무전력 냉방)", 1.2)
	push_audio("build")
	return {"ok": placed > 0, "placed": placed, "message": "실내에 무전력 목재 수동 냉각기(PassiveCooler) %d기를 설치해 폭염 냉방을 가동했습니다!" % placed}


func spawn_mech_cluster(origin: Vector2i = Vector2i(26, 12)) -> Dictionary:
	var ox := clampi(origin.x, 6, map.width - 6)
	var oy := clampi(origin.y, 4, map.height - 6)
	for dy in range(-2, 3):
		for dx in range(-2, 3):
			var cc := Vector2i(ox + dx, oy + dy)
			if map.in_bounds(cc):
				var ci := map.idx(cc)
				map.plants.erase(ci)
				map.buildings.erase(ci)
				map.blueprints.erase(ci)
				map.terrain_grid[ci] = "AncientTile"
	# Mortar High-Shield Generator + Bullet Low-Shield Generator + 2 Hostile Auto-MiniTurrets + Gloomlight
	var ms := _spawn_building(Vector2i(ox, oy), "ShieldGeneratorMortar", "Plasteel")
	ms["hostile_mech"] = true
	ms["shield_radius"] = 4.6
	ms["hp"] = 350.0
	ms["maxHp"] = 350.0
	var bs := _spawn_building(Vector2i(ox + 1, oy + 1), "ShieldGeneratorBullets", "Plasteel")
	bs["hostile_mech"] = true
	bs["shield_radius"] = 3.4
	bs["hp"] = 320.0
	bs["maxHp"] = 320.0
	for t_off in [Vector2i(-2, -1), Vector2i(-2, 1)]:
		var mt := _spawn_building(Vector2i(ox + t_off.x, oy + t_off.y), "Turret_AutoMiniTurret", "Plasteel")
		mt["hostile_mech"] = true
		mt["powered"] = true
		mt["aim_angle"] = PI
		mt["burst_cooldown"] = 18
		mt["hp"] = 240.0
		mt["maxHp"] = 240.0
	var gl := _spawn_building(Vector2i(ox + 2, oy - 1), "Gloomlight", "Plasteel")
	gl["hostile_mech"] = true
	for c_off in [Vector2i(-2, -2), Vector2i(-2, 2), Vector2i(2, -2), Vector2i(2, 2)]:
		var bw := _spawn_building(Vector2i(ox + c_off.x, oy + c_off.y), "Sandbags", "Plasteel")
		bw["hostile_mech"] = true
	# Spawn 2 defending Mechanoids inside the cluster
	var gdefs: Array[String] = ["Mech_CentipedeBlaster", "Mech_Lancer"]
	for i in range(gdefs.size()):
		var mdef: String = gdefs[i]
		var spec: Dictionary = MECH_SPECS[mdef]
		var m := {
			"id": clock.next_id("mech"),
			"name": "전초기지 " + str(spec["name"]),
			"race": "Human",
			"hostile": true,
			"is_mechanoid": true,
			"mech_def": mdef,
			"mech_sprite": str(spec["sprite"]),
			"mech_armor": float(spec["armor"]),
			"mech_speed": float(spec["speed"]),
			"x": float(ox - 1 + i * 2) + 0.5,
			"y": float(oy + (2 if i == 0 else -2)) + 0.5,
			"facing": "west",
			"traits": [],
			"equipment": {"primary": {"defName": str(spec["weapon"]), "stuff": "", "quality": "Excellent", "hp": 200.0}, "apparel": []},
			"appearance": {"role": "메카 전초기지 수비기"},
			"work_priorities": {},
			"drafted": false,
			"sleeping": false,
			"job": null,
			"carry": null,
			"combat_cooldown": 14 + i * 10,
			"attack_target_id": "",
		}
		mind.init_pawn_mind(m)
		health.init_pawn_health(m)
		var sc_hp := float(spec["hp_scale"])
		for bp in m["body_parts"]:
			bp["maxHp"] = float(bp["maxHp"]) * sc_hp
			bp["hp"] = float(bp["maxHp"])
		m["skills"]["Shooting"]["level"] = 10
		m["skills"]["Melee"]["level"] = 11
		raiders.append(m)
	# Ensure player has Orbital Power Beam Targeter & Psychic Lances available for tactical counter-play
	if map.count_item_everywhere("OrbitalTargeterPowerBeam") < 1:
		map.add_item_at(Vector2i(12, 12), {"id": clock.next_id("itm"), "defName": "OrbitalTargeterPowerBeam", "count": 2, "rot_progress": 0.0})
	if map.count_item_everywhere("PsychicShockLance") < 1:
		map.add_item_at(Vector2i(12, 13), {"id": clock.next_id("itm"), "defName": "PsychicShockLance", "count": 2, "rot_progress": 0.0})
	env.rebuild_rooms(map)
	push_effect("explosion", float(ox) + 0.5, float(oy) + 0.5, "#7ce8ff", "메카노이드 전초기지 강하!", 1.35, 0.0, 0.0, 3.2)
	push_letter("threat", "메카 전초기지!", "메카노이드 전초기지(MechCluster) 강하!", "(%d, %d)에 박격포 요격 방어막·자동 포탑 2기·수비 메카노이드를 갖춘 전초기지가 구축되었습니다! 궤도 파워빔(Orbital Power Beam)이나 정신 충격창으로 돌파하세요!" % [ox, oy])
	push_audio("raid_big")
	return {"ok": true, "center": [ox, oy], "message": "메카노이드 전초기지(박격포 방어막 구체 + 메카 포탑 2기)가 강하했습니다!"}


func fire_orbital_power_beam(target_cell: Vector2i) -> Dictionary:
	var tx := clampf(float(target_cell.x) + 0.5, 1.5, float(map.width - 1.5))
	var ty := clampf(float(target_cell.y) + 0.5, 1.5, float(map.height - 1.5))
	var center := Vector2(tx, ty)
	var radius := 4.2
	if map.count_item_everywhere("OrbitalTargeterPowerBeam") > 0:
		map.consume_items("OrbitalTargeterPowerBeam", 1)
	var destroyed_blds := 0
	var to_erase: Array[int] = []
	for bi in map.buildings.keys():
		var b: Dictionary = map.buildings[bi]
		if not bool(b.get("hostile_mech", false)):
			continue
		var bc := map.cell_from_idx(int(bi))
		if (Vector2(bc) + Vector2(0.5, 0.5)).distance_to(center) <= radius + 0.5:
			to_erase.append(int(bi))
	for bi2 in to_erase:
		var bc2 := map.cell_from_idx(bi2)
		var bdn2 := str(map.buildings[bi2].get("defName", ""))
		map.buildings.erase(bi2)
		map.add_filth(bc2, "rubble")
		destroyed_blds += 1
		if "ShieldGenerator" in bdn2:
			map.add_item_at(bc2, {"id": clock.next_id("itm"), "defName": "ComponentSpacer", "count": 2, "rot_progress": 0.0})
			map.add_item_at(bc2, {"id": clock.next_id("itm"), "defName": "Plasteel", "count": 30, "rot_progress": 0.0})
	var hit_enemies := 0
	for r in raiders:
		if bool(r.get("dead", false)):
			continue
		var rpos := Vector2(float(r["x"]), float(r["y"]))
		if rpos.distance_to(center) <= radius:
			var dres := _apply_damage_with_mech_armor(r, 85.0, "Flame", 0.85)
			if float(dres.get("applied", 0.0)) > 0.0:
				hit_enemies += 1
				push_effect("hit", rpos.x, rpos.y, "#ffe066", "궤도 열선 -%d!" % int(round(float(dres["applied"]))), 1.1)
				if bool(dres.get("killed", false)) and bool(r.get("is_mechanoid", false)):
					_drop_mech_salvage(r)
	for dy in range(-2, 3):
		for dx in range(-2, 3):
			var fc := Vector2i(int(floor(tx)) + dx, int(floor(ty)) + dy)
			if map.in_bounds(fc) and Vector2(dx, dy).length() <= 2.4:
				map.add_filth(fc, "rubble")
				ecology.ignite_cell(map, fc, 0.70)
	env.rebuild_rooms(map)
	push_effect("orbital_beam", tx, ty, "#fff29e", "★ 궤도 파워빔 타격! ★", 1.75, 0.0, 0.0, radius)
	push_letter("positive", "궤도 파워빔!", "궤도 파워빔(Power Beam) 초토화 타격!", "(%d, %d) 상공 위성에서 초고열 플라즈마 열선이 내리꽂혀 적 설비 %d기와 적군 %d기를 소각했습니다!" % [int(tx), int(ty), destroyed_blds, hit_enemies])
	push_audio("orbital_aim")
	push_audio("orbital_beam")
	return {"ok": true, "destroyedBuildings": destroyed_blds, "hitEnemies": hit_enemies, "message": "궤도 파워빔 타격! 적 전초 설비 %d기 파괴 · 적군 %d기 타격!" % [destroyed_blds, hit_enemies]}


func use_psychic_lance(mode: String = "shock", target_id: String = "") -> Dictionary:
	var tgt: Dictionary = {}
	for r in raiders:
		if bool(r.get("dead", false)) or bool(r.get("downed", false)):
			continue
		if not target_id.is_empty() and str(r.get("id", "")) == target_id:
			tgt = r
			break
		if tgt.is_empty():
			tgt = r
	if tgt.is_empty():
		return {"ok": false, "message": "정신 창을 겨눌 적군(습격자·메카노이드)이 없습니다."}
	var caster_pos := Vector2(float(colonists[0]["x"]), float(colonists[0]["y"])) if not colonists.is_empty() else Vector2(14.5, 13.5)
	var tpos := Vector2(float(tgt["x"]), float(tgt["y"]))
	push_effect("shot", caster_pos.x, caster_pos.y - 0.15, "#e86bff", "", 0.55, tpos.x, tpos.y - 0.15)
	if mode == "insanity":
		tgt["berserk_hostile"] = true
		push_effect("hit", tpos.x, tpos.y - 0.25, "#ff68d8", "광란 유발! (적끼리 교전)", 1.35)
		push_letter("positive", "광란 유발창!", "%s 정신 광란 발동!" % str(tgt["name"]), "고대 유물 광란 유발창(Psychic Insanity Lance)으로 %s을(를) 광란에 빠뜨려 적군끼리 자멸하도록 만들었습니다!" % str(tgt["name"]))
		push_audio("psychic_insanity")
		return {"ok": true, "mode": mode, "target": str(tgt["name"]), "message": "%s에게 광란 유발창을 발사해 적군끼리 공격하게 만들었습니다!" % str(tgt["name"])}
	else:
		if map.count_item_everywhere("PsychicShockLance") > 0:
			map.consume_items("PsychicShockLance", 1)
		tgt["downed"] = true
		tgt["hediffs"].append({"defName": "PsychicShock", "part": "Brain", "severity": 0.85, "bleedRate": 0.0, "injury": false, "tended": true, "tendQuality": 1.0, "immunity": 0.0})
		push_effect("explosion", tpos.x, tpos.y, "#df78ff", "⚡ 정신 충격 무력화!", 1.2, 0.0, 0.0, 1.4)
		push_letter("positive", "정신 충격창!", "%s 즉시 제압 완료!" % str(tgt["name"]), "고대 유물 정신 충격창(Psychic Shock Lance)으로 %s을(를) 외상 없이 즉시 의식불명 제압했습니다!" % str(tgt["name"]))
		push_audio("psychic_shock")
		return {"ok": true, "mode": "shock", "target": str(tgt["name"]), "message": "정신 충격창으로 %s을(를) 즉시 무력화했습니다!" % str(tgt["name"])}


func build_wooden_bridge(cell: Vector2i) -> Dictionary:
	if not map.in_bounds(cell):
		return {"ok": false, "message": "지도 밖 좌표입니다."}
	var ci := map.idx(cell)
	if map.terrain_grid[ci] == "Bridge":
		return {"ok": false, "message": "이미 목재 교량(Bridge)이 설치된 칸입니다."}
	if map.count_item_everywhere("WoodLog") >= 12:
		map.consume_items("WoodLog", 12)
	map.plants.erase(ci)
	map.terrain_grid[ci] = "Bridge"
	push_audio("build")
	return {"ok": true, "cell": [cell.x, cell.y], "message": "(%d, %d) 수면 위에 목재 교량(Bridge)을 건설했습니다!" % [cell.x, cell.y]}


func setup_watermill_and_bridge() -> Dictionary:
	# Ensures a flowing N-S river strip at x=3..4 if biome lacks river at y=8..16, spans a 2-wide wooden Bridge at y=11..12,
	# and installs 2 WatermillGenerators (+2,200W continuous 24/7 hydropower) on the east river bank connected to the main PowerNet!
	for ry in range(7, mini(18, map.height - 2)):
		var has_water := false
		for rx in range(1, 7):
			if map.in_bounds(Vector2i(rx, ry)) and map.terrain_grid[map.idx(Vector2i(rx, ry))] == "WaterShallow":
				has_water = true
				break
		if not has_water:
			for wx in [3, 4]:
				var wc := Vector2i(wx, ry)
				if map.in_bounds(wc):
					var wci := map.idx(wc)
					map.plants.erase(wci)
					map.buildings.erase(wci)
					map.terrain_grid[wci] = "WaterShallow"

	var bridge_tiles := 0
	for by in [11, 12]:
		for bx in range(2, 6):
			var bc := Vector2i(bx, by)
			if map.in_bounds(bc):
				var bci := map.idx(bc)
				map.plants.erase(bci)
				map.buildings.erase(bci)
				map.terrain_grid[bci] = "Bridge"
				bridge_tiles += 1
	for torch_x in [2, 5]:
		var tc_b := Vector2i(torch_x, 11)
		if map.in_bounds(tc_b) and not map.buildings.has(map.idx(tc_b)):
			var bt := _spawn_building(tc_b, "TorchLamp", "WoodLog")
			bt["fuel"] = 35.0

	var mill_cells: Array[Vector2i] = []
	for my in [9, 14]:
		var east_bank_x := 5
		for scan_x in range(6, 1, -1):
			var sc_w := Vector2i(scan_x - 1, my)
			if map.in_bounds(sc_w) and map.terrain_grid[map.idx(sc_w)] == "WaterShallow":
				east_bank_x = scan_x
				break
		var mc := Vector2i(east_bank_x, my)
		if map.in_bounds(mc):
			var mci := map.idx(mc)
			map.plants.erase(mci)
			map.buildings.erase(mci)
			if map.terrain_grid[mci] == "WaterShallow":
				map.terrain_grid[mci] = "Bridge"
			var wm := _spawn_building(mc, "WatermillGenerator", "WoodLog", 0)
			wm["powered"] = true
			mill_cells.append(mc)
			# Ensure adjacent West tile is flowing WaterShallow so paddlewheel dips in water
			var west_w := Vector2i(maxi(1, mc.x - 1), my)
			if map.in_bounds(west_w) and not map.buildings.has(map.idx(west_w)):
				map.plants.erase(map.idx(west_w))
				map.terrain_grid[map.idx(west_w)] = "WaterShallow"

	# Connect both watermills cleanly into the main cabin PowerNet along y=9 -> (18, 11)
	if mill_cells.size() >= 2:
		var m_top: Vector2i = mill_cells[0]
		var m_bot: Vector2i = mill_cells[1]
		var link_x := maxi(m_top.x, m_bot.x) + 1
		for cy in range(m_top.y, m_bot.y + 1):
			var vc := Vector2i(link_x, cy)
			if map.in_bounds(vc) and not map.buildings.has(map.idx(vc)):
				map.plants.erase(map.idx(vc))
				if map.terrain_grid[map.idx(vc)] == "WaterShallow":
					map.terrain_grid[map.idx(vc)] = "Bridge"
				_spawn_building(vc, "PowerConduit", "Steel")
		for hx in range(m_top.x, link_x + 1):
			var hc1 := Vector2i(hx, m_top.y)
			if map.in_bounds(hc1) and not map.buildings.has(map.idx(hc1)):
				_spawn_building(hc1, "PowerConduit", "Steel")
		for hx2 in range(m_bot.x, link_x + 1):
			var hc2 := Vector2i(hx2, m_bot.y)
			if map.in_bounds(hc2) and not map.buildings.has(map.idx(hc2)):
				_spawn_building(hc2, "PowerConduit", "Steel")
		for rx2 in range(link_x, 17):
			var rc9 := Vector2i(rx2, 9)
			if map.in_bounds(rc9) and not map.buildings.has(map.idx(rc9)):
				map.plants.erase(map.idx(rc9))
				_spawn_building(rc9, "PowerConduit", "Steel")
		for bridge_p in [Vector2i(16, 8), Vector2i(17, 8), Vector2i(18, 8), Vector2i(18, 9), Vector2i(18, 10)]:
			if map.in_bounds(bridge_p) and not map.buildings.has(map.idx(bridge_p)):
				map.plants.erase(map.idx(bridge_p))
				_spawn_building(bridge_p, "PowerConduit", "Steel")

	env.rebuild_rooms(map)
	env.step_power_and_fuel(map, clock, 0)
	map.update_glow_grid(clock.cur_sky_glow())
	push_effect("hit", 4.5, 11.5, "#8ce8ff", "수차 발전 +2,200W & 목재 교량 완공!", 1.4)
	push_letter("positive", "수차 발전·교량!", "강물 수차 발전기 2기(+2,200W) & 목재 교량 완공!", "강물 유속으로 주야간·일식·무풍에도 24시간 상시 2,200W 전력을 생산하는 수차 발전기(WatermillGenerator) 2기와 강을 가로지르는 목재 교량(Bridge)이 완공되었습니다!")
	push_audio("watermill")
	push_audio("build")
	return {"ok": true, "watermills": mill_cells.size(), "bridgeTiles": bridge_tiles, "message": "수차 발전기 %d기(+2,200W 상시 수력) 및 강변 목재 교량(%d칸)을 완공했습니다!" % [mill_cells.size(), bridge_tiles]}


func spawn_pirate_siege(origin: Vector2i = Vector2i(28, 9)) -> Dictionary:
	var ox := clampi(origin.x, 22, map.width - 4)
	var oy := clampi(origin.y, 4, map.height - 5)
	for dy in range(-2, 3):
		for dx in range(-2, 3):
			var cc := Vector2i(ox + dx, oy + dy)
			if map.in_bounds(cc):
				var ci := map.idx(cc)
				map.plants.erase(ci)
				map.buildings.erase(ci)
				map.blueprints.erase(ci)
				map.terrain_grid[ci] = "PavedTile" if (absi(dx) <= 1 and absi(dy) <= 1) else "Gravel"
	var sb_offsets: Array[Vector2i] = [
		Vector2i(-2, -1), Vector2i(-2, 0), Vector2i(-2, 1),
		Vector2i(-1, -2), Vector2i(0, -2), Vector2i(-1, 2), Vector2i(0, 2),
	]
	for sbo in sb_offsets:
		var sbc := Vector2i(ox + sbo.x, oy + sbo.y)
		if map.in_bounds(sbc):
			var sb := _spawn_building(sbc, "Sandbags", "Cloth")
			sb["hostile_siege"] = true
	var sm := _spawn_building(Vector2i(ox, oy), "Turret_Mortar", "Steel")
	sm["hostile_siege"] = true
	sm["aim_angle"] = PI
	sm["reload_cooldown"] = 20
	sm["siege_shells"] = 8
	sm["hp"] = 200.0
	sm["maxHp"] = 200.0
	map.add_item_at(Vector2i(ox + 1, oy), {"id": clock.next_id("itm"), "defName": "Shell_HighExplosive", "count": 8, "rot_progress": 0.0})
	map.add_item_at(Vector2i(ox + 1, oy - 1), {"id": clock.next_id("itm"), "defName": "MealSurvivalPack", "count": 10, "rot_progress": 0.0})
	drop_pods.append({
		"id": clock.next_id("spod"),
		"x": float(ox + 1) + 0.5,
		"y": float(oy + 1) + 0.5,
		"z": 4.8,
		"ascending": false,
		"mechanoid": false,
		"cargo": [{"defName": "Shell_HighExplosive", "count": 4}],
	})

	var crew_specs: Array = [
		{"name": "해적 포병대장 볼트", "weapon": "Gun_AssaultRifle", "dx": -1, "dy": 0},
		{"name": "공성 탄약수 크로우", "weapon": "Gun_BoltActionRifle", "dx": 0, "dy": 1},
		{"name": "공성 저격수 바이퍼", "weapon": "Gun_BoltActionRifle", "dx": -1, "dy": -1},
	]
	var spawned: Array = []
	for i in range(crew_specs.size()):
		var cs: Dictionary = crew_specs[i]
		var r := {
			"id": clock.next_id("raid"),
			"name": str(cs["name"]),
			"race": "Human",
			"hostile": true,
			"is_mechanoid": false,
			"siege_guard": true,
			"x": float(ox + int(cs["dx"])) + 0.5,
			"y": float(oy + int(cs["dy"])) + 0.5,
			"facing": "west",
			"traits": [{"defName": "Bloodlust", "degree": 0}],
			"equipment": {
				"primary": {"defName": str(cs["weapon"]), "stuff": "", "quality": "Good", "hp": 120.0},
				"apparel": [{"defName": "Apparel_FlakVest", "stuff": "", "quality": "Normal", "hp": 180.0}],
			},
			"appearance": {
				"gender": "male",
				"body_type": "hulk" if i == 0 else "male",
				"head_type": "male_heavyjaw_normal",
				"hair_style": "bravo" if i == 0 else "afro",
				"hair_color": "#261b18",
				"skin_color": "#d9b092",
				"apparel_color": "#a8322d",
				"apparel_type": "flakjacket",
				"role": "해적 박격포 공성단",
			},
			"work_priorities": {},
			"drafted": false,
			"sleeping": false,
			"job": null,
			"carry": null,
			"combat_cooldown": 15 + i * 8,
			"attack_target_id": "",
		}
		mind.init_pawn_mind(r)
		health.init_pawn_health(r)
		r["skills"]["Shooting"]["level"] = 8 + i
		r["skills"]["Melee"]["level"] = 7
		raiders.append(r)
		spawned.append(r)
	if map.count_item_everywhere("Shell_HighExplosive") < 6:
		map.add_item_at(Vector2i(14, 12), {"id": clock.next_id("itm"), "defName": "Shell_HighExplosive", "count": 6, "rot_progress": 0.0})
	env.rebuild_rooms(map)
	push_effect("explosion", float(ox) + 0.5, float(oy) + 0.5, "#ff8c4a", "💣 해적 박격포 공성진 구축!", 1.4, 0.0, 0.0, 2.6)
	push_letter("threat", "해적 공성전!", "해적 박격포 공성진(Siege) 구축!", "해적 공성단 %d명이 (%d, %d)에 모래주머니 진지와 야전 박격포를 설치하고 정착지 포격을 개시합니다! 아군 박격포 대포병 사격이나 궤도 타격으로 적 포대를 분쇄하세요!" % [spawned.size(), ox, oy])
	push_audio("raid_big")
	return {"ok": true, "center": [ox, oy], "crew": spawned.size(), "message": "(%d, %d)에 해적 박격포 공성진(적 박격포 + 포병 %d명)이 구축되었습니다! 대포병 사격으로 격파하세요!" % [ox, oy, spawned.size()]}


func _has_active_siege_mortar() -> bool:
	for b in map.buildings.values():
		if str(b.get("defName", "")) == "Turret_Mortar" and bool(b.get("hostile_siege", false)):
			return true
	return false


func supply_archotech_serums() -> Dictionary:
	map.add_item_at(Vector2i(15, 12), {"id": clock.next_id("itm"), "defName": "MechSerumResurrector", "count": 2, "rot_progress": 0.0})
	map.add_item_at(Vector2i(14, 13), {"id": clock.next_id("itm"), "defName": "MechSerumHealer", "count": 2, "rot_progress": 0.0})
	map.add_item_at(Vector2i(15, 12), {"id": clock.next_id("itm"), "defName": "Luciferium", "count": 6, "rot_progress": 0.0})
	push_effect("hit", 15.0, 12.2, "#ffe896", "고대 메카 혈청·루시페륨 확보!", 1.25)
	push_audio("trader")
	return {"ok": true, "message": "부활 메카 혈청 2개 · 치유 메카 혈청 2개 · 루시페륨 6개를 확보했습니다!"}


func use_mech_serum(kind: String = "healer", target_id: String = "") -> Dictionary:
	if kind == "resurrector":
		var dead_pawn: Dictionary = {}
		for grp in [colonists, prisoners, refugees]:
			for p in grp:
				if not bool(p.get("dead", false)):
					continue
				if not target_id.is_empty() and str(p.get("id", "")) == target_id:
					dead_pawn = p
					break
				if dead_pawn.is_empty():
					dead_pawn = p
			if not dead_pawn.is_empty():
				break
		if dead_pawn.is_empty():
			return {"ok": false, "message": "소생시킬 사망한 주민이 없습니다."}
		if map.count_item_everywhere("MechSerumResurrector") > 0:
			map.consume_items("MechSerumResurrector", 1)
		dead_pawn["dead"] = false
		dead_pawn["downed"] = false
		dead_pawn["sleeping"] = false
		for bp in dead_pawn.get("body_parts", []):
			bp["destroyed"] = false
			bp["hp"] = float(bp.get("maxHp", 20.0))
		var kept_hediffs: Array = []
		for h in dead_pawn.get("hediffs", []):
			var hdn := str(h.get("defName", ""))
			if bool(h.get("bionic", false)) or RWorldHealthCombat.BIONIC_SPECS.has(hdn) or hdn == "LuciferiumHigh":
				kept_hediffs.append(h)
		dead_pawn["hediffs"] = kept_hediffs
		dead_pawn["needs"]["food"] = maxf(0.75, float(dead_pawn.get("needs", {}).get("food", 0.75)))
		dead_pawn["needs"]["rest"] = maxf(0.75, float(dead_pawn.get("needs", {}).get("rest", 0.75)))
		dead_pawn["needs"]["mood"] = 0.92
		dead_pawn["thoughts"].append({"defName": "ResurrectedByMechSerum", "label": "부활 메카 혈청으로 기적의 소생 (+12)", "stage": 0, "moodOffset": 12.0, "expiresTick": clock.ticks_game + RWorldClock.TICKS_PER_DAY * 6})
		var rx := float(dead_pawn["x"])
		var ry := float(dead_pawn["y"])
		push_effect("mech_serum", rx, ry, "#fff3a6", "✦ 부활 메카 혈청 소생! ✦", 1.65, 0.0, 0.0, 2.2)
		push_letter("positive", "기적의 부활!", "%s 부활 메카 혈청 소생 성공!" % str(dead_pawn["name"]), "초월공학 나노머신 부활 메카 혈청(Resurrector Mech Serum)이 파괴된 장기와 신경계를 재구축하여 사망했던 %s을(를) 완벽하게 되살렸습니다!" % str(dead_pawn["name"]))
		push_audio("mech_serum")
		return {"ok": true, "kind": "resurrector", "pawn": str(dead_pawn["name"]), "message": "부활 메카 혈청으로 사망했던 %s을(를) 기적적으로 소생시켰습니다!" % str(dead_pawn["name"])}

	var pat := _find_standing_or_downed_colonist(target_id, kind == "healer")
	if pat.is_empty():
		return {"ok": false, "message": "투여할 생존 정착민이 없습니다."}

	if kind == "luciferium":
		if map.count_item_everywhere("Luciferium") > 0:
			map.consume_items("Luciferium", 1)
		var already := false
		for h in pat.get("hediffs", []):
			if str(h.get("defName", "")) == "LuciferiumHigh":
				h["severity"] = 1.0
				already = true
				break
		if not already:
			pat["hediffs"].append({
				"defName": "LuciferiumHigh",
				"part": "WholeBody",
				"severity": 1.0,
				"bleedRate": 0.0,
				"injury": false,
				"bionic": true,
				"tended": true,
				"tendQuality": 1.0,
				"immunity": 0.0,
			})
		pat["thoughts"].append({"defName": "Luciferium Euphoria", "label": "루시페륨 초인 나노봇 활성 (+10)", "stage": 0, "moodOffset": 10.0, "expiresTick": clock.ticks_game + RWorldClock.TICKS_PER_DAY * 5})
		pat["needs"]["mood"] = clampf(float(pat["needs"].get("mood", 0.75)) + 0.12, 0.0, 1.0)
		var caps_l := health.evaluate_capacities(pat)
		var con_pct := int(round(float(caps_l.get("Consciousness", 1.15)) * 100.0))
		push_effect("mech_serum", float(pat["x"]), float(pat["y"]), "#ff5c70", "★ 루시페륨 각성! 의식 %d%% ★" % con_pct, 1.5, 0.0, 0.0, 1.8)
		push_letter("positive", "루시페륨 각성!", "%s 루시페륨 초인 강화 (+15%%)" % str(pat["name"]), "%s에게 진홍빛 메카 나노봇 약물 루시페륨(Luciferium)을 투여했습니다! 의식·이동·조작·시야·혈액여과 능력이 초인 수준(%d%%)으로 상승하고 상처 치유가 가속됩니다!" % [str(pat["name"]), con_pct])
		push_audio("mech_serum")
		return {"ok": true, "kind": "luciferium", "pawn": str(pat["name"]), "consciousnessPct": con_pct, "message": "%s에게 루시페륨을 투여해 전신 능력이 %d%%로 강화되었습니다!" % [str(pat["name"]), con_pct]}

	# Default: Healer Mech Serum ("healer")
	if map.count_item_everywhere("MechSerumHealer") > 0:
		map.consume_items("MechSerumHealer", 1)
	var hediffs_arr: Array = pat.get("hediffs", [])
	var worst_idx := -1
	var worst_score := -1.0
	for hi in range(hediffs_arr.size()):
		var hh: Dictionary = hediffs_arr[hi]
		var hdn2 := str(hh.get("defName", ""))
		if bool(hh.get("bionic", false)) or RWorldHealthCombat.BIONIC_SPECS.has(hdn2) or hdn2 == "LuciferiumHigh":
			continue
		var score := float(hh.get("severity", 0.1)) + (20.0 if not bool(hh.get("injury", false)) else 0.0) + float(hh.get("bleedRate", 0.0)) * 30.0
		if score > worst_score:
			worst_score = score
			worst_idx = hi
	var cured_label := "전신 손상"
	if worst_idx >= 0:
		cured_label = str(hediffs_arr[worst_idx].get("defName", "부상"))
		hediffs_arr.remove_at(worst_idx)
	for bp2 in pat.get("body_parts", []):
		if bool(bp2.get("destroyed", false)) or float(bp2.get("hp", 20.0)) < float(bp2.get("maxHp", 20.0)):
			bp2["destroyed"] = false
			bp2["hp"] = float(bp2.get("maxHp", 20.0))
			break
	var caps_h := health.evaluate_capacities(pat)
	if float(caps_h["Consciousness"]) > 0.3 and float(caps_h["Moving"]) > 0.15 and float(caps_h["_pain"]) < 0.8:
		pat["downed"] = false
	pat["thoughts"].append({"defName": "HealedByMechSerum", "label": "치유 메카 혈청으로 난치병·중상 완치 (+8)", "stage": 0, "moodOffset": 8.0, "expiresTick": clock.ticks_game + RWorldClock.TICKS_PER_DAY * 4})
	push_effect("mech_serum", float(pat["x"]), float(pat["y"]), "#82ffd2", "✦ 치유 메카 혈청 완치! ✦", 1.5, 0.0, 0.0, 1.9)
	push_letter("positive", "치유 메카 혈청!", "%s 중상·질병 즉시 완치!" % str(pat["name"]), "초월공학 치유 메카 혈청(Healer Mech Serum)이 %s의 가장 심각한 질환·손상(%s)을 흔적도 없이 완치했습니다!" % [str(pat["name"]), cured_label])
	push_audio("mech_serum")
	return {"ok": true, "kind": "healer", "pawn": str(pat["name"]), "cured": cured_label, "message": "치유 메카 혈청으로 %s의 %s을(를) 즉시 완치했습니다!" % [str(pat["name"]), cured_label]}


func _find_standing_or_downed_colonist(target_id: String, prefer_injured: bool = false) -> Dictionary:
	if not target_id.is_empty():
		for p in colonists:
			if str(p.get("id", "")) == target_id and not bool(p.get("dead", false)):
				return p
	if prefer_injured:
		for p in colonists:
			if bool(p.get("dead", false)):
				continue
			for h in p.get("hediffs", []):
				var hdn := str(h.get("defName", ""))
				if not bool(h.get("bionic", false)) and not RWorldHealthCombat.BIONIC_SPECS.has(hdn) and hdn != "LuciferiumHigh":
					return p
	for p in colonists:
		if not bool(p.get("dead", false)):
			return p
	return {}


func spawn_manhunter_pack(species: String = "Warg", count: int = 4) -> Dictionary:
	var n := clampi(count, 2, 7)
	var spawned: Array = []
	for i in range(n):
		var sp := species
		if species == "Warg" and n >= 3 and i == n - 1:
			sp = "Bear_Grizzly"
		elif species == "Bear_Grizzly" and n >= 3 and i >= 2:
			sp = "Warg"
		if not ANIMAL_SPECIES.has(sp):
			sp = "Warg"
		var sc := _find_edge_spawn(i)
		var lbl := "식인 회색불곰" if sp == "Bear_Grizzly" else ("식인 워그" if sp == "Warg" else "식인 맹수")
		var ani := _create_animal(sp, Vector2(sc) + Vector2(0.5, 0.5), false, lbl, "west")
		ani["manhunter"] = true
		animals.append(ani)
		spawned.append(ani)
	var ec := Vector2(float(spawned[0]["x"]), float(spawned[0]["y"])) if not spawned.is_empty() else Vector2(28.5, 13.5)
	push_effect("explosion", ec.x, ec.y, "#ff5c4d", "🐺 식인 워그·불곰 무리 습격!", 1.35, 0.0, 0.0, 2.2)
	push_letter("threat", "식인 맹수 무리!", "식인 워그·회색불곰 무리(Manhunter Pack) 습격!", "피에 굶주린 식인 워그와 거대한 회색불곰 %d마리가 광란 상태로 정착지를 향해 돌진합니다! 포탑 화망(Killbox) 뒤로 주민을 대피시키고 집중 사격하세요!" % spawned.size())
	push_audio("warg_roar")
	push_audio("bear_roar")
	push_audio("raid_big")
	return {"ok": true, "count": spawned.size(), "animals": spawned, "message": "식인 워그·회색불곰 무리 %d마리가 정착지로 돌진합니다! 방어선 화망을 가동하세요!" % spawned.size()}


func spawn_breacher_raid(origin: Vector2i = Vector2i(26, 9)) -> Dictionary:
	var ox := clampi(origin.x, 22, map.width - 3)
	var oy := clampi(origin.y, 4, map.height - 5)
	# Erect a fortified Granite bastion wall at x = ox - 4 (if open) so Termite & Sappers visibly blast a breach right through stone walls!
	var wall_x := maxi(21, ox - 4)
	var built_bastion := 0
	for wy in range(oy - 1, oy + 3):
		var wc := Vector2i(wall_x, wy)
		if map.in_bounds(wc) and not map.buildings.has(map.idx(wc)):
			map.plants.erase(map.idx(wc))
			var wb := _spawn_building(wc, "Wall", "BlocksGranite")
			wb["hp"] = 220.0
			wb["maxHp"] = 510.0
			wb["breach_target"] = true
			built_bastion += 1

	var spawned: Array = []
	var mech_defs: Array[String] = ["Mech_Termite", "Mech_Pikeman"]
	for i in range(mech_defs.size()):
		var mdef: String = mech_defs[i]
		var spec: Dictionary = MECH_SPECS[mdef]
		var m := {
			"id": clock.next_id("mech"),
			"name": str(spec["name"]),
			"race": "Human",
			"hostile": true,
			"is_mechanoid": true,
			"is_breacher": (mdef == "Mech_Termite"),
			"mech_def": mdef,
			"mech_sprite": str(spec["sprite"]),
			"mech_armor": float(spec["armor"]),
			"mech_speed": float(spec["speed"]),
			"x": float(ox + i) + 0.5,
			"y": float(oy + i) + 0.5,
			"facing": "west",
			"traits": [],
			"equipment": {"primary": {"defName": str(spec["weapon"]), "stuff": "", "quality": "Excellent", "hp": 200.0}, "apparel": []},
			"appearance": {"role": "성벽 파쇄 메카노이드" if mdef == "Mech_Termite" else "장거리 엄호 포병"},
			"work_priorities": {},
			"drafted": false,
			"sleeping": false,
			"job": null,
			"carry": null,
			"combat_cooldown": 8 + i * 10,
			"attack_target_id": "",
		}
		mind.init_pawn_mind(m)
		health.init_pawn_health(m)
		var sc_hp := float(spec["hp_scale"])
		for bp in m["body_parts"]:
			bp["maxHp"] = float(bp["maxHp"]) * sc_hp
			bp["hp"] = float(bp["maxHp"])
		m["skills"]["Shooting"]["level"] = 11
		m["skills"]["Melee"]["level"] = 10
		raiders.append(m)
		spawned.append(m)

	var sapper_names: Array[String] = ["폭파공병 다이너마이트", "돌파공병 퓨즈"]
	for s_i in range(sapper_names.size()):
		var sr := {
			"id": clock.next_id("raid"),
			"name": sapper_names[s_i],
			"race": "Human",
			"hostile": true,
			"is_mechanoid": false,
			"is_breacher": true,
			"x": float(ox) + 0.5,
			"y": float(oy - 1 + s_i * 3) + 0.5,
			"facing": "west",
			"traits": [{"defName": "Tough", "degree": 0}],
			"equipment": {
				"primary": {"defName": "Weapon_GrenadeFrag", "stuff": "", "quality": "Normal", "hp": 120.0},
				"apparel": [{"defName": "Apparel_FlakVest", "stuff": "", "quality": "Good", "hp": 180.0}],
			},
			"appearance": {
				"gender": "male",
				"body_type": "hulk" if s_i == 0 else "male",
				"head_type": "male_heavyjaw_normal",
				"hair_style": "bravo",
				"hair_color": "#2b1d18",
				"skin_color": "#ddb496",
				"apparel_color": "#c45b28",
				"apparel_type": "flakjacket",
				"role": "해적 폭파 공병(Sapper)",
			},
			"work_priorities": {},
			"drafted": false,
			"sleeping": false,
			"job": null,
			"carry": null,
			"combat_cooldown": 14 + s_i * 8,
			"attack_target_id": "",
		}
		mind.init_pawn_mind(sr)
		health.init_pawn_health(sr)
		sr["skills"]["Shooting"]["level"] = 9
		raiders.append(sr)
		spawned.append(sr)

	env.rebuild_rooms(map)
	push_effect("explosion", float(ox) + 0.5, float(oy) + 0.5, "#7cecff", "💥 터마이트·폭파공병 돌파 습격!", 1.4, 0.0, 0.0, 2.4)
	push_letter("threat", "공병 돌파 습격!", "터마이트 파쇄기 & 해적 폭파공병(Breacher) 침입!", "충격포(Thump Cannon)로 성벽을 단숨에 분쇄하는 메카노이드 터마이트와 세열 수류탄 공병 등 %d기가 (%d, %d)에서 방벽을 뚫고 진입합니다! 둠스데이 로켓이나 궤도 폭격으로 저지하세요!" % [spawned.size(), ox, oy])
	push_audio("termite_call")
	push_audio("raid_big")
	return {"ok": true, "count": spawned.size(), "wallX": wall_x, "builtBastion": built_bastion, "message": "터마이트 파쇄기·해적 폭파공병 %d기가 성벽 돌파를 시작했습니다!" % spawned.size()}


func _find_breach_wall_target(from_pos: Vector2) -> Vector2i:
	var best_cell := Vector2i(-1, -1)
	var best_score := 999999.0
	for bi in map.buildings.keys():
		var b: Dictionary = map.buildings[bi]
		if str(b.get("defName", "")) != "Wall":
			continue
		if bool(b.get("hostile_mech", false)) or bool(b.get("hostile_siege", false)):
			continue
		var wc := map.cell_from_idx(int(bi))
		if wc.x < 10 or wc.y < 5:
			continue
		var d := from_pos.distance_to(Vector2(wc) + Vector2(0.5, 0.5))
		if d > 13.5:
			continue
		var priority_bonus := -25.0 if bool(b.get("breach_target", false)) else 0.0
		if d + priority_bonus < best_score:
			best_score = d + priority_bonus
			best_cell = wc
	return best_cell


func _perform_breach_attack(attacker: Dictionary, wall_cell: Vector2i) -> void:
	var is_termite := (str(attacker.get("mech_def", "")) == "Mech_Termite")
	attacker["combat_cooldown"] = 48 if is_termite else 65
	var ax := float(attacker["x"])
	var ay := float(attacker["y"])
	var wx := float(wall_cell.x) + 0.5
	var wy := float(wall_cell.y) + 0.5
	attacker["facing"] = _facing_from_vec(Vector2(wx - ax, wy - ay))
	push_effect("shot", ax, ay - 0.1, "#8cf2ff" if is_termite else "#ffbe68", "", 0.38, wx, wy)
	push_audio("thump_cannon" if is_termite else "grenade_pin")
	var destroyed := 0
	for dy in range(-1, 2):
		for dx in range(-1, 2):
			var nc := Vector2i(wall_cell.x + dx, wall_cell.y + dy)
			if not map.in_bounds(nc):
				continue
			var nci := map.idx(nc)
			if not map.buildings.has(nci):
				continue
			var nb: Dictionary = map.buildings[nci]
			if str(nb.get("defName", "")) != "Wall":
				continue
			var s_dmg := (240.0 if (dx == 0 and dy == 0) else 95.0) if is_termite else (160.0 if (dx == 0 and dy == 0) else 55.0)
			nb["hp"] = float(nb.get("hp", 200.0)) - s_dmg
			if float(nb["hp"]) <= 0.0:
				map.buildings.erase(nci)
				map.add_filth(nc, "rubble")
				destroyed += 1
	if destroyed > 0:
		env.rebuild_rooms(map)
	push_effect("explosion", wx, wy, "#7cecff" if is_termite else "#ff9b4a", "성벽 파쇄!" if destroyed > 0 else "충격포 강타!", 0.95, 0.0, 0.0, 1.85)
	push_audio("thump_impact")


func equip_heavy_rockets() -> Dictionary:
	if not colonists.is_empty() and not bool(colonists[0].get("dead", false)):
		colonists[0]["equipment"]["primary"] = {"defName": "Gun_DoomsdayRocket", "stuff": "", "quality": "Masterwork", "hp": 150.0}
	if colonists.size() > 2 and not bool(colonists[2].get("dead", false)):
		colonists[2]["equipment"]["primary"] = {"defName": "Gun_TripleRocket", "stuff": "", "quality": "Masterwork", "hp": 150.0}
	map.add_item_at(Vector2i(13, 12), {"id": clock.next_id("itm"), "defName": "OrbitalTargeterBombardment", "count": 2, "rot_progress": 0.0})
	map.add_item_at(Vector2i(12, 12), {"id": clock.next_id("itm"), "defName": "Gun_DoomsdayRocket", "count": 1, "rot_progress": 0.0})
	map.add_item_at(Vector2i(12, 13), {"id": clock.next_id("itm"), "defName": "Gun_TripleRocket", "count": 1, "rot_progress": 0.0})
	push_effect("hit", 13.5, 12.2, "#ffb468", "둠스데이·3연장 로켓 & 궤도폭격기 무장!", 1.3)
	push_audio("click")
	return {"ok": true, "message": "둠스데이 로켓 발사기·3연장 로켓 발사기 및 궤도 폭격 조준기를 보급·장착했습니다!"}


func fire_heavy_rocket(mode: String = "doomsday", target_cell: Vector2i = Vector2i(26, 10)) -> Dictionary:
	var shooter: Dictionary = colonists[0] if not colonists.is_empty() else {}
	var sx := float(shooter.get("x", 18.5))
	var sy := float(shooter.get("y", 13.5))
	var tx := clampf(float(target_cell.x) + 0.5, 1.5, float(map.width - 1.5))
	var ty := clampf(float(target_cell.y) + 0.5, 1.5, float(map.height - 1.5))
	if not shooter.is_empty():
		shooter["facing"] = _facing_from_vec(Vector2(tx - sx, ty - sy))
	if mode == "triple":
		var offsets: Array[Vector2] = [Vector2(0.0, 0.0), Vector2(-1.1, -0.85), Vector2(1.1, 0.90)]
		for i in range(offsets.size()):
			var off: Vector2 = offsets[i]
			projectiles.append({
				"id": clock.next_id("rkt"),
				"kind": "Rocket_Swarm",
				"is_rocket": true,
				"start_x": sx,
				"start_y": sy,
				"tx": clampf(tx + off.x, 1.5, float(map.width - 1.5)),
				"ty": clampf(ty + off.y, 1.5, float(map.height - 1.5)),
				"x": sx,
				"y": sy,
				"z": 0.35,
				"progress": 0.0,
				"duration": 0.58 + float(i) * 0.08,
				"radius": 2.9,
				"damage": 58.0,
			})
		push_effect("hit", sx, sy - 0.2, "#ff9e52", "🚀 3연장 로켓 일제 발사!", 0.95)
		push_audio("rocket_launch")
		return {"ok": true, "mode": "triple", "rockets": 3, "message": "(%d, %d) 지점으로 3연장 로켓 탄두 3발을 연속 발사했습니다!" % [target_cell.x, target_cell.y]}
	else:
		projectiles.append({
			"id": clock.next_id("rkt"),
			"kind": "Rocket_Doomsday",
			"is_rocket": true,
			"start_x": sx,
			"start_y": sy,
			"tx": tx,
			"ty": ty,
			"x": sx,
			"y": sy,
			"z": 0.4,
			"progress": 0.0,
			"duration": 0.65,
			"radius": 4.8,
			"damage": 98.0,
		})
		push_effect("hit", sx, sy - 0.2, "#ff6b3d", "🚀 둠스데이 대구경 로켓 발사!", 1.1)
		push_letter("positive", "둠스데이 발사!", "둠스데이 로켓(Doomsday Rocket) 발사!", "(%d, %d) 적 밀집 진형을 향해 반경 4.8칸 초광역 둠스데이 탄두를 발사했습니다!" % [target_cell.x, target_cell.y])
		push_audio("rocket_launch")
		return {"ok": true, "mode": "doomsday", "rockets": 1, "message": "(%d, %d) 지점으로 둠스데이 초광역 로켓을 발사했습니다!" % [target_cell.x, target_cell.y]}


func fire_orbital_bombardment(target_cell: Vector2i = Vector2i(26, 10)) -> Dictionary:
	if map.count_item_everywhere("OrbitalTargeterBombardment") > 0:
		map.consume_items("OrbitalTargeterBombardment", 1)
	var tx := clampf(float(target_cell.x) + 0.5, 2.0, float(map.width - 2.0))
	var ty := clampf(float(target_cell.y) + 0.5, 2.0, float(map.height - 2.0))
	var pattern: Array[Vector2] = [
		Vector2(0.0, 0.0), Vector2(-1.8, -1.2), Vector2(1.7, -1.0), Vector2(-1.4, 1.5), Vector2(1.6, 1.4),
	]
	for i in range(pattern.size()):
		var pt: Vector2 = pattern[i]
		var itx := clampf(tx + pt.x, 1.5, float(map.width - 1.5))
		var ity := clampf(ty + pt.y, 1.5, float(map.height - 1.5))
		projectiles.append({
			"id": clock.next_id("orbsh"),
			"kind": "Bombardment_Shell",
			"is_orbital_shell": true,
			"start_x": itx + 1.4,
			"start_y": maxf(0.5, ity - 9.5),
			"tx": itx,
			"ty": ity,
			"x": itx + 1.4,
			"y": maxf(0.5, ity - 9.5),
			"z": 6.5,
			"progress": 0.0,
			"duration": 0.52 + float(i) * 0.11,
			"radius": 3.3,
			"damage": 76.0,
		})
	push_effect("hit", tx, ty - 0.5, "#ff7847", "🎯 궤도 폭격 조준 완료 (5연발 포격!)", 1.35)
	push_letter("positive", "궤도 집중폭격!", "궤도 폭격 조준기(Orbital Bombardment) 5연발 타격!", "상공 전투 위성에서 (%d, %d) 일대로 대구경 궤도 포탄 5발이 연속 낙하합니다!" % [target_cell.x, target_cell.y])
	push_audio("orbital_aim")
	push_audio("mortar")
	return {"ok": true, "shells": pattern.size(), "message": "(%d, %d) 일대에 궤도 집중폭격 5연발을 호출했습니다!" % [target_cell.x, target_cell.y]}


func setup_archotech_relics() -> Dictionary:
	var vano_c := Vector2i(17, 10)
	if map.in_bounds(vano_c):
		map.plants.erase(map.idx(vano_c))
		map.buildings.erase(map.idx(vano_c))
		var vp := _spawn_building(vano_c, "VanometricPowerCell", "Plasteel")
		vp["powered"] = true
	var eman_c := Vector2i(14, 13)
	for cy in range(11, 14):
		var placed_e := false
		for cx in range(11, 16):
			var cand := Vector2i(cx, cy)
			if map.in_bounds(cand) and not map.buildings.has(map.idx(cand)):
				eman_c = cand
				placed_e = true
				break
		if placed_e:
			break
	if map.in_bounds(eman_c):
		var em := _spawn_building(eman_c, "PsychicEmanator", "Plasteel")
		em["powered"] = true
	env.rebuild_rooms(map)
	env.step_power_and_fuel(map, clock, 0)
	var buffed := _apply_psychic_emanator_aura()
	push_effect("mech_serum", float(eman_c.x) + 0.5, float(eman_c.y) + 0.5, "#7cf2ff", "✦ 정신 파동기 평온 오라 (+6) & 배니오메트릭 +1,000W ✦", 1.5, 0.0, 0.0, 2.4)
	push_letter("positive", "초월공학 유물!", "배니오메트릭 발전기(+1,000W 영구 발전) & 정신 파동기 가동!", "연료나 태양광 없이도 영구히 1,000W 전력을 생산하는 배니오메트릭 발전기(VanometricPowerCell)와 반경 9칸 주민에게 기분 +6 평온 파동을 주는 정신 파동기(PsychicEmanator)가 설치되었습니다!")
	push_audio("mech_serum")
	return {"ok": true, "vanometricCell": [vano_c.x, vano_c.y], "emanatorCell": [eman_c.x, eman_c.y], "buffedColonists": buffed, "message": "배니오메트릭 영구 발전기(+1,000W) 및 정신 파동기(기분 +6 오라)를 설치했습니다!"}


func _apply_psychic_emanator_aura() -> int:
	var eman_centers: Array[Vector2] = []
	for bi in map.buildings.keys():
		var b: Dictionary = map.buildings[bi]
		if str(b.get("defName", "")) == "PsychicEmanator" and bool(b.get("powered", false)):
			eman_centers.append(Vector2(map.cell_from_idx(int(bi))) + Vector2(0.5, 0.5))
	if eman_centers.is_empty():
		return 0
	var count := 0
	for p in colonists:
		if bool(p.get("dead", false)):
			continue
		var ppos := Vector2(float(p["x"]), float(p["y"]))
		var in_aura := false
		for ec in eman_centers:
			if ppos.distance_to(ec) <= 15.0:
				in_aura = true
				break
		if in_aura:
			count += 1
			var exists := false
			for th in p.get("thoughts", []):
				if str(th.get("defName", "")) == "PsychicEmanatorSoothe":
					th["expiresTick"] = clock.ticks_game + RWorldClock.TICKS_PER_DAY * 2
					exists = true
					break
			if not exists:
				p["thoughts"].append({"defName": "PsychicEmanatorSoothe", "label": "초월공학 정신 파동기 평온 (+6)", "stage": 0, "moodOffset": 6.0, "expiresTick": clock.ticks_game + RWorldClock.TICKS_PER_DAY * 2})
				p["needs"]["mood"] = clampf(float(p["needs"].get("mood", 0.72)) + 0.06, 0.0, 1.0)
	return count


func trigger_flashstorm(center: Vector2i = Vector2i(23, 15), strikes: int = 4) -> Dictionary:
	ecology.cur_weather = "DryThunderstorm"
	ecology.weather_age_ticks = 0
	var n := clampi(strikes, 2, 6)
	var cx0 := clampi(center.x, 19, map.width - 3)
	var cy0 := clampi(center.y, 4, map.height - 4)
	var offsets: Array[Vector2i] = [
		Vector2i(0, 0), Vector2i(2, -2), Vector2i(-2, 2), Vector2i(3, 1), Vector2i(-1, -3), Vector2i(1, 3),
	]
	var ignited := 0
	var hit_actors := 0
	for i in range(n):
		var off: Vector2i = offsets[i % offsets.size()]
		var sc := Vector2i(clampi(cx0 + off.x, 2, map.width - 3), clampi(cy0 + off.y, 2, map.height - 3))
		var sci := map.idx(sc)
		var sx := float(sc.x) + 0.5
		var sy := float(sc.y) + 0.5
		push_effect("lightning_strike", sx, sy, "#d4b2ff", "⚡ 낙뢰 강타!" if i == 0 else "", 1.45, 0.0, 0.0, 1.9)
		map.add_filth(sc, "rubble")
		var has_foam := map.filth_grid.has(sci) and str(map.filth_grid[sci].get("kind", "")) == "firefoam"
		if not has_foam and map.terrain_grid[sci] not in ["WaterShallow", "Ice", "Bridge"]:
			if not map.plants.has(sci) and not map.buildings.has(sci):
				map.plants[sci] = {"defName": "Plant_Berry", "growth": 0.45}
			if ecology.ignite_cell(map, sc, 0.85):
				ignited += 1
		for r in raiders:
			if not bool(r.get("dead", false)) and Vector2(float(r["x"]), float(r["y"])).distance_to(Vector2(sx, sy)) <= 1.9:
				_apply_damage_with_mech_armor(r, 42.0, "Flame", 0.45)
				hit_actors += 1
	push_letter("threat", "화염 폭풍!", "건조 뇌우 & 화염 폭풍(Flashstorm) 연속 낙뢰!", "(%d, %d) 일대에 비 없는 건조 뇌우와 %d연발 집중 낙뢰가 내리쳐 들불(%d칸)이 번지고 있습니다! 소방 거품기와 진화 인력을 배치하세요!" % [cx0, cy0, n, ignited])
	push_audio("lightning")
	push_audio("thunder")
	return {"ok": true, "strikes": n, "ignited": ignited, "hitActors": hit_actors, "weather": ecology.cur_weather, "message": "(%d, %d) 일대에 화염 폭풍 %d연발 낙뢰가 내리쳐 화재 %d곳이 발생했습니다!" % [cx0, cy0, n, ignited]}


func setup_rocketswarm_battery() -> Dictionary:
	var rs_cells: Array[Vector2i] = [Vector2i(20, 9), Vector2i(20, 18)]
	var placed := 0
	for rc in rs_cells:
		var clamped_c := Vector2i(clampi(rc.x, 4, map.width - 4), clampi(rc.y, 3, map.height - 3))
		map.plants.erase(map.idx(clamped_c))
		map.buildings.erase(map.idx(clamped_c))
		var rt := _spawn_building(clamped_c, "Turret_RocketswarmLauncher", "Plasteel")
		rt["powered"] = true
		rt["loaded"] = true
		rt["aim_angle"] = 0.0
		rt["burst_cooldown"] = 0
		placed += 1
	for cy in range(9, mini(19, map.height - 2)):
		var cc := Vector2i(19, cy)
		if map.in_bounds(cc) and not map.buildings.has(map.idx(cc)):
			_spawn_building(cc, "PowerConduit", "Steel")
	env.rebuild_rooms(map)
	env.step_power_and_fuel(map, clock, 0)
	push_effect("hit", 20.5, 13.5, "#ff9e52", "다연장 스웜 로켓 포탑 2기 배치!", 1.35)
	push_letter("positive", "스웜 로켓 포탑!", "다연장 스웜 로켓 포탑(Rocketswarm Turret) 배치!", "접근하는 강하 습격대나 적 밀집 진형에 6연발 스웜 로켓 포화를 퍼붓는 다연장 로켓 포탑 %d기가 방어선에 배치되었습니다!" % placed)
	push_audio("build")
	return {"ok": true, "placed": placed, "message": "다연장 스웜 로켓 포탑 %d기를 전력망에 연결해 장전 완료했습니다!" % placed}


func fire_rocketswarm_turrets(target_cell: Vector2i = Vector2i(23, 13), auto_reload: bool = true) -> Dictionary:
	var total_rockets := 0
	var tx0 := clampf(float(target_cell.x) + 0.5, 1.5, float(map.width - 1.5))
	var ty0 := clampf(float(target_cell.y) + 0.5, 1.5, float(map.height - 1.5))
	for bi in map.buildings.keys():
		var b: Dictionary = map.buildings[bi]
		if str(b.get("defName", "")) != "Turret_RocketswarmLauncher":
			continue
		if not bool(b.get("loaded", true)) and auto_reload:
			b["loaded"] = true
		if not bool(b.get("loaded", false)) or env.game_condition == "SolarFlare":
			continue
		var tc := map.cell_from_idx(int(bi))
		var sx := float(tc.x) + 0.5
		var sy := float(tc.y) + 0.5
		b["aim_angle"] = (Vector2(tx0, ty0) - Vector2(sx, sy)).angle()
		b["loaded"] = false
		var spread: Array[Vector2] = [
			Vector2(0.0, 0.0), Vector2(-1.4, -1.0), Vector2(1.3, -0.8),
			Vector2(-1.1, 1.2), Vector2(1.4, 1.1), Vector2(0.2, -1.5),
		]
		for si in range(spread.size()):
			var sp_v: Vector2 = spread[si]
			projectiles.append({
				"id": clock.next_id("swm"),
				"kind": "Rocket_Swarm",
				"is_rocket": true,
				"start_x": sx,
				"start_y": sy,
				"tx": clampf(tx0 + sp_v.x, 1.5, float(map.width - 1.5)),
				"ty": clampf(ty0 + sp_v.y, 1.5, float(map.height - 1.5)),
				"x": sx,
				"y": sy,
				"z": 0.35,
				"progress": 0.0,
				"duration": 0.50 + float(si) * 0.06,
				"radius": 2.7,
				"damage": 52.0,
			})
			total_rockets += 1
		push_effect("hit", sx, sy - 0.2, "#ff8c42", "🚀 스웜 로켓 6연발 일제사격!", 1.05)
	if total_rockets > 0:
		push_audio("rocket_launch")
		return {"ok": true, "rockets": total_rockets, "message": "스웜 로켓 포탑에서 로켓 %d발을 목표 지점으로 일제 발사했습니다!" % total_rockets}
	return {"ok": false, "rockets": 0, "message": "사격 가능한 다연장 스웜 로켓 포탑이 없습니다."}


func spawn_center_drop_raid(center: Vector2i = Vector2i(23, 13)) -> Dictionary:
	var cx := clampi(center.x, 18, map.width - 4)
	var cy := clampi(center.y, 5, map.height - 5)
	var spots: Array = [
		{"dx": 0, "dy": 0, "mech": false, "name": "강하 특공대장 레이븐", "weapon": "Gun_ChargeRifle"},
		{"dx": 2, "dy": -1, "mech": false, "name": "강하 돌격병 스틸", "weapon": "Gun_AssaultRifle"},
		{"dx": 1, "dy": 2, "mech": true, "mdef": "Mech_Scyther"},
		{"dx": 3, "dy": 1, "mech": true, "mdef": "Mech_Lancer"},
	]
	for i in range(spots.size()):
		var st: Dictionary = spots[i]
		var px := clampi(cx + int(st["dx"]), 2, map.width - 3)
		var py := clampi(cy + int(st["dy"]), 2, map.height - 3)
		drop_pods.append({
			"id": clock.next_id("rpod"),
			"x": float(px) + 0.5,
			"y": float(py) + 0.5,
			"z": 4.2 + float(i) * 0.9,
			"ascending": false,
			"mechanoid": bool(st["mech"]),
			"is_raid_pod": true,
			"raid_spec": st,
			"cargo": [],
		})
	push_letter("threat", "중앙 강하 급습!", "적 드랍포드 정착지 마당 강하 급습(Center Drop Raid)!", "외곽 방어선을 우회한 적 강하 특공대와 메카노이드 드랍포드 %d기가 (%d, %d) 마당 상공에서 직접 낙하하고 있습니다! 스웜 로켓 포탑과 징집 분대로 착륙 즉시 섬멸하세요!" % [spots.size(), cx, cy])
	push_audio("pod_fall")
	push_audio("raid_big")
	return {"ok": true, "pods": spots.size(), "center": [cx, cy], "message": "(%d, %d) 상공에서 적 강하 드랍포드 %d기가 기습 낙하합니다!" % [cx, cy, spots.size()]}


func _spawn_raider_from_pod(px: float, py: float, spec: Dictionary) -> void:
	if bool(spec.get("mech", false)):
		var mdef := str(spec.get("mdef", "Mech_Scyther"))
		var ms: Dictionary = MECH_SPECS.get(mdef, MECH_SPECS["Mech_Scyther"])
		var m := {
			"id": clock.next_id("mech"),
			"name": "강하 " + str(ms["name"]),
			"race": "Human",
			"hostile": true,
			"is_mechanoid": true,
			"mech_def": mdef,
			"mech_sprite": str(ms["sprite"]),
			"mech_armor": float(ms["armor"]),
			"mech_speed": float(ms["speed"]),
			"x": px,
			"y": py,
			"facing": "west",
			"traits": [],
			"equipment": {"primary": {"defName": str(ms["weapon"]), "stuff": "", "quality": "Excellent", "hp": 200.0}, "apparel": []},
			"appearance": {"role": "궤도 강하 메카노이드"},
			"work_priorities": {},
			"drafted": false,
			"sleeping": false,
			"job": null,
			"carry": null,
			"combat_cooldown": 12,
			"attack_target_id": "",
		}
		mind.init_pawn_mind(m)
		health.init_pawn_health(m)
		var sc_hp := float(ms["hp_scale"])
		for bp in m["body_parts"]:
			bp["maxHp"] = float(bp["maxHp"]) * sc_hp
			bp["hp"] = float(bp["maxHp"])
		m["skills"]["Shooting"]["level"] = 10
		m["skills"]["Melee"]["level"] = 11
		raiders.append(m)
	else:
		var r := {
			"id": clock.next_id("raid"),
			"name": str(spec.get("name", "강하 특공대원")),
			"race": "Human",
			"hostile": true,
			"is_mechanoid": false,
			"x": px,
			"y": py,
			"facing": "west",
			"traits": [{"defName": "Tough", "degree": 0}],
			"equipment": {
				"primary": {"defName": str(spec.get("weapon", "Gun_AssaultRifle")), "stuff": "", "quality": "Excellent", "hp": 140.0},
				"apparel": [{"defName": "Apparel_PowerArmor", "stuff": "", "quality": "Good", "hp": 300.0}],
			},
			"appearance": {
				"gender": "male",
				"body_type": "male",
				"head_type": "male_heavyjaw_normal",
				"hair_style": "bravo",
				"hair_color": "#241a16",
				"skin_color": "#dcb294",
				"apparel_color": "#b83a34",
				"apparel_type": "powerarmor",
				"helmet_type": "powerarmorhelmet",
				"role": "해적 궤도 강하 특공대",
			},
			"work_priorities": {},
			"drafted": false,
			"sleeping": false,
			"job": null,
			"carry": null,
			"combat_cooldown": 14,
			"attack_target_id": "",
		}
		mind.init_pawn_mind(r)
		health.init_pawn_health(r)
		r["skills"]["Shooting"]["level"] = 10
		raiders.append(r)


func supply_tactical_shells() -> Dictionary:
	map.add_item_at(Vector2i(16, 9), {"id": clock.next_id("itm"), "defName": "Shell_EMP", "count": 6, "rot_progress": 0.0})
	map.add_item_at(Vector2i(16, 10), {"id": clock.next_id("itm"), "defName": "Shell_Incendiary", "count": 6, "rot_progress": 0.0})
	map.add_item_at(Vector2i(15, 12), {"id": clock.next_id("itm"), "defName": "Weapon_GrenadeEMP", "count": 2, "rot_progress": 0.0})
	map.add_item_at(Vector2i(14, 12), {"id": clock.next_id("itm"), "defName": "MechSerumNeurotrainer", "count": 3, "rot_progress": 0.0})
	push_effect("hit", 16.5, 9.5, "#6ee8ff", "EMP·소이 포탄 & 신경훈련기 보급!", 1.2)
	push_audio("trader")
	return {"ok": true, "message": "EMP 박격포탄 6발 · 소이 박격포탄 6발 · EMP 수류탄 · 신경 훈련기 3개를 보급했습니다!"}


func detonate_emp_blast(center: Vector2, radius: float = 4.5) -> Dictionary:
	var stunned_mechs := 0
	var disabled_shields := 0
	for bi in map.buildings.keys():
		var b: Dictionary = map.buildings[bi]
		var bdn := str(b.get("defName", ""))
		var bc := Vector2(map.cell_from_idx(int(bi))) + Vector2(0.5, 0.5)
		if bc.distance_to(center) <= radius + 1.4:
			if bdn in ["ShieldGeneratorMortar", "ShieldGeneratorBullets"]:
				b["emp_disabled_ticks"] = 600
				disabled_shields += 1
				push_effect("hit", bc.x, bc.y - 0.3, "#62e8ff", "⚡ 방어막 EMP 과부하 해제!", 1.35)
			elif bdn in ["Turret_AutoMiniTurret", "Turret_AutoChargeBlaster"] and bool(b.get("hostile_mech", false)):
				b["emp_stun_ticks"] = 420
				disabled_shields += 1
				push_effect("hit", bc.x, bc.y - 0.2, "#62e8ff", "⚡ 포탑 마비!", 1.2)
	for grp in [raiders, colonists]:
		for p in grp:
			if bool(p.get("dead", false)):
				continue
			var ppos := Vector2(float(p["x"]), float(p["y"]))
			if ppos.distance_to(center) <= radius:
				if float(p.get("shield_energy", 0.0)) > 0.0:
					p["shield_energy"] = 0.0
					p["shield_recharge_ticks"] = 360
					disabled_shields += 1
				if bool(p.get("is_mechanoid", false)):
					p["emp_stun_ticks"] = 420
					stunned_mechs += 1
					push_effect("hit", ppos.x, ppos.y - 0.25, "#6ee8ff", "⚡ EMP 기절!", 1.35)
	push_effect("emp_blast", center.x, center.y, "#5cd8ff", "⚡ EMP 전자기 폭발!", 1.35, 0.0, 0.0, radius)
	push_audio("emp_blast")
	if stunned_mechs > 0 or disabled_shields > 0:
		push_audio("emp_disabled")
	return {"stunnedMechs": stunned_mechs, "disabledShields": disabled_shields}


func detonate_incendiary_blast(center: Vector2, radius: float = 3.4) -> Dictionary:
	var ignited := 0
	var cx := int(floor(center.x))
	var cy := int(floor(center.y))
	for dy in range(-2, 3):
		for dx in range(-2, 3):
			var fc := Vector2i(cx + dx, cy + dy)
			if not map.in_bounds(fc) or Vector2(dx, dy).length() > 2.4:
				continue
			var fci := map.idx(fc)
			var has_foam := map.filth_grid.has(fci) and str(map.filth_grid[fci].get("kind", "")) == "firefoam"
			if not has_foam and map.terrain_grid[fci] not in ["WaterShallow", "Ice", "Bridge"]:
				if not map.plants.has(fci) and not map.buildings.has(fci):
					map.plants[fci] = {"defName": "Plant_Berry", "growth": 0.4}
				if ecology.ignite_cell(map, fc, 0.90):
					ignited += 1
	for r in raiders:
		if not bool(r.get("dead", false)):
			var rpos := Vector2(float(r["x"]), float(r["y"]))
			if rpos.distance_to(center) <= radius:
				_apply_damage_with_mech_armor(r, 24.0, "Flame", 0.35)
	push_effect("explosion", center.x, center.y, "#ff7830", "🔥 소이탄 화염 지대!", 1.15, 0.0, 0.0, radius)
	push_audio("incendiary_explode")
	return {"ignited": ignited}


func use_neurotrainer(target_id: String = "", skill_id: String = "Crafting") -> Dictionary:
	var pat := _find_standing_or_downed_colonist(target_id, false)
	if pat.is_empty():
		return {"ok": false, "message": "신경 훈련기를 사용할 정착민이 없습니다."}
	if map.count_item_everywhere("MechSerumNeurotrainer") > 0:
		map.consume_items("MechSerumNeurotrainer", 1)
	var sk_key := skill_id if pat.get("skills", {}).has(skill_id) else "Crafting"
	var prev_lv := int(pat["skills"][sk_key].get("level", 6))
	var next_lv := clampi(prev_lv + 6, 1, 20)
	pat["skills"][sk_key]["level"] = next_lv
	pat["skills"][sk_key]["passion"] = "Major"
	var is_craft := sk_key in ["Crafting", "Construction", "Intellectual", "Artistic"]
	var insp_id := "Inspired_Creativity" if is_craft else "Frenzy_Shoot"
	var insp_lbl := "창작 영감 ★ (다음 제작 전설 등급!)" if is_craft else "사격 광란 ★ (연사 속도 2배!)"
	pat["inspiration"] = insp_id
	pat["inspiration_label"] = insp_lbl
	pat["thoughts"].append({"defName": "NeurotrainedInspired", "label": "고대 신경 훈련기 각성 & 영감 발현 (+10)", "stage": 0, "moodOffset": 10.0, "expiresTick": clock.ticks_game + RWorldClock.TICKS_PER_DAY * 5})
	pat["needs"]["mood"] = clampf(float(pat["needs"].get("mood", 0.75)) + 0.12, 0.0, 1.0)
	push_effect("mech_serum", float(pat["x"]), float(pat["y"]), "#ffe868", "★ 신경 훈련! %s %d->%d & %s" % [sk_key, prev_lv, next_lv, "창작 영감!" if is_craft else "사격 광란!"], 1.55, 0.0, 0.0, 2.0)
	push_letter("positive", "신경 훈련·영감!", "%s 초월 신경 훈련 완료 (%s Lv.%d ★★)!" % [str(pat["name"]), sk_key, next_lv], "메카 신경 훈련기(MechSerumNeurotrainer)로 %s의 %s 지식이 즉시 Lv.%d(열정 ★★)로 도약하고 [%s] 상태가 발현되었습니다!" % [str(pat["name"]), sk_key, next_lv, insp_lbl])
	push_audio("mech_serum")
	return {"ok": true, "pawn": str(pat["name"]), "skill": sk_key, "prevLevel": prev_lv, "newLevel": next_lv, "inspiration": insp_id, "message": "%s 신경 훈련 완료! %s Lv.%d ★★ 및 [%s] 발현!" % [str(pat["name"]), sk_key, next_lv, insp_lbl]}


func spawn_alphabeavers(count: int = 5) -> Dictionary:
	var n := clampi(count, 2, 8)
	var spawned: Array = []
	for i in range(n):
		var bx := clampi(24 + (i % 3) * 2, 6, map.width - 3)
		var by := clampi(16 + int(i / 2) * 2, 3, map.height - 3)
		var bc := Vector2i(bx, by)
		if not map.is_passable(bc, false):
			bc = _find_edge_spawn(i)
		var ab := _create_animal("Alphabeaver", Vector2(bc) + Vector2(0.5, 0.5), false, "굶주린 알파 비버", "west")
		ab["voracious_trees"] = true
		animals.append(ab)
		spawned.append(ab)
		# Ensure tasty oak trees nearby so Alphabeavers visibly gnaw timber!
		var tree_c := Vector2i(clampi(bc.x - 1, 2, map.width - 3), bc.y)
		var tci := map.idx(tree_c)
		if map.in_bounds(tree_c) and not map.buildings.has(tci) and map.terrain_grid[tci] not in ["WaterShallow", "Bridge", "Ice"]:
			map.plants[tci] = {"defName": "Plant_TreeOak", "growth": 0.88}
	push_effect("hit", float(spawned[0]["x"]), float(spawned[0]["y"]) - 0.25, "#e8b468", "🦫 알파 비버 무리 출현! (삼림 벌채)", 1.35)
	push_letter("warning", "알파 비버 출현!", "굶주린 알파 비버(Alphabeavers) 무리 이동!", "나무를 닥치는 대로 갉아먹는 유전자 조작 알파 비버 %d마리가 정착지 숲에 나타났습니다! 모든 참나무가 고갈되기 전에 사냥하거나 포획하세요." % spawned.size())
	push_audio("alphabeaver")
	return {"ok": true, "count": spawned.size(), "animals": spawned, "message": "알파 비버 %d마리가 출현해 주변 참나무를 갉아먹기 시작했습니다!" % spawned.size()}


func equip_melee_smokepop_squad() -> Dictionary:
	var equipped := 0
	for idx_m in range(colonists.size()):
		var p: Dictionary = colonists[idx_m]
		if bool(p.get("dead", false)):
			continue
		if idx_m == 0:
			p["equipment"]["primary"] = {"defName": "MeleeWeapon_LongSword", "stuff": "Plasteel", "quality": "Legendary", "hp": 180.0}
			equip_shield_belt(p, "Legendary")
		elif idx_m == 2:
			p["equipment"]["primary"] = {"defName": "MeleeWeapon_Mace", "stuff": "Uranium", "quality": "Masterwork", "hp": 180.0}
			equip_shield_belt(p, "Masterwork")
		else:
			p["equipment"]["primary"] = {"defName": "Gun_SmokeLauncher", "stuff": "", "quality": "Excellent", "hp": 140.0}
		var ap_arr: Array = p["equipment"]["apparel"]
		var has_smoke_belt := false
		for ap_i in ap_arr:
			if ap_i is Dictionary and str(ap_i.get("defName", "")) == "Apparel_SmokepopBelt":
				has_smoke_belt = true
				break
		if not has_smoke_belt:
			ap_arr.append({"defName": "Apparel_SmokepopBelt", "stuff": "", "quality": "Masterwork", "hp": 140.0})
		p["smokepop_ready"] = true
		p["smokepop_recharge_ticks"] = 0
		p["melee_charge"] = (idx_m == 0 or idx_m == 2)
		p["skills"]["Melee"]["level"] = maxi(14, int(p["skills"]["Melee"].get("level", 8)))
		p["skills"]["Melee"]["passion"] = "Major"
		equipped += 1
	map.add_item_at(Vector2i(14, 12), {"id": clock.next_id("itm"), "defName": "Apparel_SmokepopBelt", "count": 2, "rot_progress": 0.0})
	map.add_item_at(Vector2i(15, 12), {"id": clock.next_id("itm"), "defName": "MeleeWeapon_LongSword", "count": 1, "rot_progress": 0.0})
	push_effect("hit", 14.5, 13.0, "#a8f2ff", "⚔ 플라스틸 장검·우라늄 철퇴 & 연막 벨트 무장!", 1.35)
	push_letter("positive", "근접·연막 돌격대!", "전설 플라스틸 장검 · 우라늄 철퇴 & 연막 벨트(Smokepop) 무장!", "피격 즉시 고밀도 연막 구름을 분사해 적 포탑 조준을 원천 차단하고 원거리 명중률을 70%% 깎는 연막 벨트(Apparel_SmokepopBelt)와 전설 플라스틸 장검·우라늄 철퇴 근접 돌격대가 편성되었습니다!")
	push_audio("sword_slash")
	return {"ok": true, "equipped": equipped, "message": "전설 플라스틸 장검·우라늄 철퇴 및 연막 벨트(Smokepop Belt) 돌격대 %d명을 편성했습니다!" % equipped}


func pop_smoke_cloud(center: Vector2, radius: float = 3.6, duration_ticks: int = 720) -> Dictionary:
	var cx := clampf(center.x, 1.5, float(map.width - 1.5))
	var cy := clampf(center.y, 1.5, float(map.height - 1.5))
	var sc_entry := {
		"id": clock.next_id("smk"),
		"x": cx,
		"y": cy,
		"radius": radius,
		"ticks_left": duration_ticks,
	}
	smoke_clouds.append(sc_entry)
	push_effect("smoke_burst", cx, cy, "#dce4ea", "💨 연막탄 분사! (포탑 조준 차단)", 1.35, 0.0, 0.0, radius)
	push_audio("smoke_pop")
	return {"ok": true, "cloud": sc_entry, "message": "(%.0f, %.0f) 일대에 고밀도 연막 구름(반경 %.1f칸 · 포탑 조준 차단)을 전개했습니다!" % [cx, cy, radius]}


func is_line_obscured_by_smoke(a: Vector2, b: Vector2) -> bool:
	if smoke_clouds.is_empty():
		return false
	var ab := b - a
	var len_sq := ab.length_squared()
	for sc in smoke_clouds:
		if int(sc.get("ticks_left", 0)) <= 0:
			continue
		var cpos := Vector2(float(sc.get("x", 0.0)), float(sc.get("y", 0.0)))
		var r := float(sc.get("radius", 3.5))
		var t := clampf((cpos - a).dot(ab) / maxf(len_sq, 1e-5), 0.0, 1.0)
		var closest := a + ab * t
		if closest.distance_to(cpos) <= r:
			return true
	return false


func deploy_ied_minefield(origin: Vector2i = Vector2i(23, 12)) -> Dictionary:
	production.unlocked_research["IEDs"] = true
	var ox := clampi(origin.x, 19, map.width - 5)
	var oy := clampi(origin.y, 5, map.height - 6)
	var layout: Array = [
		{"dx": 0, "dy": -2, "def": "TrapIED_HighExplosive"},
		{"dx": 0, "dy": 0, "def": "TrapIED_EMP"},
		{"dx": 0, "dy": 2, "def": "TrapIED_Incendiary"},
		{"dx": 2, "dy": 0, "def": "TrapIED_AntigrainWarhead"},
	]
	var placed := 0
	for item_l in layout:
		var spec_d: Dictionary = item_l
		var mc := Vector2i(clampi(ox + int(spec_d["dx"]), 3, map.width - 3), clampi(oy + int(spec_d["dy"]), 3, map.height - 3))
		var mci := map.idx(mc)
		map.plants.erase(mci)
		map.buildings.erase(mci)
		var mb := _spawn_building(mc, str(spec_d["def"]), "Steel")
		mb["armed"] = true
		placed += 1
	map.add_item_at(Vector2i(16, 8), {"id": clock.next_id("itm"), "defName": "Shell_AntigrainWarhead", "count": 3, "rot_progress": 0.0})
	env.rebuild_rooms(map)
	push_effect("hit", float(ox + 1), float(oy), "#ffe47a", "💣 급조 지뢰밭 4종(고폭·EMP·소이·반물질) 매설!", 1.35)
	push_letter("positive", "IED 지뢰밭·반물질탄!", "급조 폭발물 지뢰밭(IED 4종) & 반물질 탄두(Antigrain) 배치!", "(%d, %d) 전방 길목에 고폭·EMP·소이·반물질 급조 지뢰(TrapIED) %d기를 매설하고 박격포용 반물질 탄두(Shell_AntigrainWarhead) 3발을 확보했습니다!" % [ox, oy, placed])
	push_audio("build")
	return {"ok": true, "placed": placed, "origin": [ox, oy], "message": "급조 폭발물 지뢰(고폭·EMP·소이·반물질) %d기 매설 및 반물질 탄두 3발 확보 완료!" % placed}


func detonate_antigrain_warhead(center: Vector2, radius: float = 6.2) -> Dictionary:
	var hits := 0
	var vaporized_mechs := 0
	for r in raiders:
		if bool(r.get("dead", false)):
			continue
		var rpos := Vector2(float(r["x"]), float(r["y"]))
		var d := rpos.distance_to(center)
		if d <= radius:
			var dres := _apply_damage_with_mech_armor(r, 420.0, "Bomb", 0.98)
			hits += 1
			map.add_filth(Vector2i(int(floor(rpos.x)), int(floor(rpos.y))), "rubble" if bool(r.get("is_mechanoid", false)) else "blood")
			push_effect("hit", rpos.x, rpos.y, "#fff6b8", "반물질 소멸! -%d" % maxi(180, int(round(float(dres.get("applied", 220.0))))), 1.25)
			if bool(dres.get("killed", false)) or bool(r.get("dead", false)):
				vaporized_mechs += 1
				if bool(r.get("is_mechanoid", false)):
					_drop_mech_salvage(r)
	var doomed_blds: Array[int] = []
	for bi_h in map.buildings.keys():
		var bh: Dictionary = map.buildings[bi_h]
		if not bool(bh.get("hostile_mech", false)) and not bool(bh.get("hostile_siege", false)):
			continue
		var bc_h := map.cell_from_idx(int(bi_h))
		if (Vector2(bc_h) + Vector2(0.5, 0.5)).distance_to(center) <= radius + 0.6:
			doomed_blds.append(int(bi_h))
	for dbi in doomed_blds:
		var dbc := map.cell_from_idx(dbi)
		map.buildings.erase(dbi)
		map.add_filth(dbc, "rubble")
		hits += 1
	var cx := int(floor(center.x))
	var cy := int(floor(center.y))
	for dy in range(-3, 4):
		for dx in range(-3, 4):
			var sc := Vector2i(cx + dx, cy + dy)
			if map.in_bounds(sc) and Vector2(dx, dy).length() <= 3.4:
				var sci := map.idx(sc)
				if not map.buildings.has(sci):
					map.plants.erase(sci)
				map.add_filth(sc, "rubble")
	env.rebuild_rooms(map)
	push_effect("antigrain_blast", center.x, center.y, "#fff5bd", "☢ 반물질 탄두 대폭발! (Antigrain)", 1.85, 0.0, 0.0, radius)
	push_letter("positive", "반물질 대폭발!", "반물질 탄두(Antigrain Warhead) 초광역 섬멸!", "(%.0f, %.0f)에서 초월공학 반물질 탄두가 기폭되어 적 병력·전초 설비 %d기를 단숨에 증발시켰습니다!" % [center.x, center.y, hits])
	push_audio("antigrain_blast")
	return {"ok": true, "hits": hits, "vaporized": vaporized_mechs}


func tame_and_train_war_beasts() -> Dictionary:
	var handler: Dictionary = colonists[1] if colonists.size() > 1 else (colonists[0] if not colonists.is_empty() else {})
	var master_id := str(handler.get("id", ""))
	var has_bear := false
	var has_warg := false
	for a in animals:
		if bool(a.get("dead", false)):
			continue
		var sp := str(a.get("species", ""))
		if sp == "Bear_Grizzly" and not has_bear:
			a["tamed"] = true
			a["manhunter"] = false
			a["trained_guard"] = true
			a["master_id"] = master_id
			a["name"] = "전투 회색불곰 우르사"
			a["hp"] = float(a.get("maxHp", 210.0))
			a["x"] = 17.5
			a["y"] = 15.6
			has_bear = true
		elif sp == "Warg" and not has_warg:
			a["tamed"] = true
			a["manhunter"] = false
			a["trained_guard"] = true
			a["master_id"] = master_id
			a["name"] = "전투 워그 펜리르"
			a["hp"] = float(a.get("maxHp", 95.0))
			a["x"] = 18.5
			a["y"] = 16.4
			has_warg = true
	if not has_bear:
		var bear := _create_animal("Bear_Grizzly", Vector2(17.5, 15.6), true, "전투 회색불곰 우르사", "east")
		bear["trained_guard"] = true
		bear["master_id"] = master_id
		animals.append(bear)
	if not has_warg:
		var warg := _create_animal("Warg", Vector2(18.5, 16.4), true, "전투 워그 펜리르", "east")
		warg["trained_guard"] = true
		warg["master_id"] = master_id
		animals.append(warg)
	if not handler.is_empty():
		mind.learn_skill(handler, "Animals", 360.0)
	push_effect("hit", 18.0, 15.8, "#98f5b8", "🐾 전투 회색불곰·전투 워그 조련 & 호위 출격 완료!", 1.35)
	push_letter("positive", "전투 맹수 조련!", "전투 회색불곰 & 전투 워그 복종·공격 훈련(Obedience/Attack) 완료!", "맹수 조련에 성공하여 주인을 호위하고 침입한 적군을 물어뜯는 전투 회색불곰 '우르사'와 전투 워그 '펜리르'가 아군 전력에 합류했습니다!")
	push_audio("tame")
	push_audio("bear_roar")
	return {"ok": true, "beasts": 2, "message": "전투 회색불곰 '우르사' · 전투 워그 '펜리르' 조련 및 호위 출격 훈련을 완료했습니다!"}


func spawn_muffalo_trader_caravan() -> Dictionary:
	var tr := story.spawn_trader("Caravan_Outlander_BulkGoods", clock)
	tr["x"] = 14.6
	tr["y"] = 18.2
	tr["pack_muffalo_count"] = 2
	tr["guards"] = [
		{"name": "상단 호위병 마커스", "x": 13.4, "y": 18.6, "facing": "east"},
		{"name": "상단 호위병 엘레나", "x": 18.2, "y": 18.5, "facing": "west"},
	]
	map.add_item_at(Vector2i(15, 18), {"id": clock.next_id("itm"), "defName": "Apparel_PsychicFoilHelmet", "count": 3, "rot_progress": 0.0})
	map.add_item_at(Vector2i(16, 18), {"id": clock.next_id("itm"), "defName": "Shell_AntigrainWarhead", "count": 1, "rot_progress": 0.0})
	push_effect("hit", 15.8, 18.0, "#9be8b4", "🐪 외지인 유랑 머팔로 상단 도착! (짐꾼 머팔로 2두 + 호위병)", 1.35)
	push_letter("positive", "머팔로 유랑 상단!", "외지인 대규모 유랑 머팔로 상단(Trader Caravan) 방문!", "짐꾼 머팔로 2두에 희귀 물자(정신 은박 투구·반물질 탄두·약품·강철)를 가득 실은 외지인 상단과 무장 호위병이 정착지에 도착했습니다!")
	push_audio("trader")
	push_audio("muffalo_call")
	return {"ok": true, "silver": int(tr.get("silver", 1200)), "packMuffalos": 2, "message": "외지인 유랑 상단(짐꾼 머팔로 2두 · 호위병 2명)이 도착했습니다!"}


func equip_psychic_foil_helmets() -> Dictionary:
	if map.count_item_everywhere("Apparel_PsychicFoilHelmet") > 0:
		map.consume_items("Apparel_PsychicFoilHelmet", mini(colonists.size(), map.count_item_everywhere("Apparel_PsychicFoilHelmet")))
	var shielded := 0
	for p in colonists:
		if bool(p.get("dead", false)):
			continue
		var ap_arr: Array = p["equipment"]["apparel"]
		var filtered: Array = []
		for ap_i in ap_arr:
			if ap_i is Dictionary and str(ap_i.get("defName", "")) not in ["Apparel_PowerArmorHelmet", "Apparel_PsychicFoilHelmet"]:
				filtered.append(ap_i)
		filtered.append({"defName": "Apparel_PsychicFoilHelmet", "stuff": "", "quality": "Excellent", "hp": 120.0})
		p["equipment"]["apparel"] = filtered
		p["appearance"]["helmet_type"] = "psychicfoilhelmet"
		shielded += 1
		push_effect("hit", float(p["x"]), float(p["y"]) - 0.3, "#d8ecff", "🛡 은박 투구 장착! (정신 감응 -90%)", 1.25)
	if env.game_condition == "PsychicDroneHigh":
		_apply_aurora_or_drone_thoughts()
	push_letter("positive", "은박 투구 차폐!", "정신 은박 투구(Psychic Foil Helmet) 전원 착용! (-90% 차폐)", "정착민 %d명이 정신 은박 투구를 착용해 고강도 정신 드론과 정신파 함선 파동의 고통을 90%% 차폐했습니다!" % shielded)
	push_audio("click")
	return {"ok": true, "shielded": shielded, "message": "정착민 %d명에게 정신 은박 투구(정신 감응 -90%% 차폐)를 착용시켰습니다!" % shielded}


func _has_psychic_foil_helmet(p: Dictionary) -> bool:
	if str(p.get("appearance", {}).get("helmet_type", "")) == "psychicfoilhelmet":
		return true
	for ap_i in p.get("equipment", {}).get("apparel", []):
		if ap_i is Dictionary and str(ap_i.get("defName", "")) == "Apparel_PsychicFoilHelmet":
			return true
	return false


func _apply_aurora_or_drone_thoughts() -> int:
	var cond := env.game_condition
	var count := 0
	for p in colonists:
		if bool(p.get("dead", false)):
			continue
		var th_arr: Array = p.get("thoughts", [])
		for ti in range(th_arr.size() - 1, -1, -1):
			var tdn := str(th_arr[ti].get("defName", ""))
			if tdn in ["ObservedAurora", "PsychicDroneHigh", "PsychicDroneShielded"]:
				th_arr.remove_at(ti)
		if cond == "Aurora":
			th_arr.append({"defName": "ObservedAurora", "label": "아름다운 밤하늘 극광(Aurora) 감상 (+14)", "stage": 0, "moodOffset": 14.0, "expiresTick": clock.ticks_game + RWorldClock.TICKS_PER_DAY * 2})
			p["needs"]["mood"] = clampf(float(p["needs"].get("mood", 0.75)) + 0.16, 0.0, 1.0)
			count += 1
		elif cond == "PsychicDroneHigh":
			if _has_psychic_foil_helmet(p):
				th_arr.append({"defName": "PsychicDroneShielded", "label": "은박 투구로 정신 드론 90% 차폐 (-2)", "stage": 0, "moodOffset": -2.0, "expiresTick": clock.ticks_game + RWorldClock.TICKS_PER_DAY * 2})
				p["needs"]["mood"] = maxf(float(p["needs"].get("mood", 0.72)), 0.76)
			else:
				th_arr.append({"defName": "PsychicDroneHigh", "label": "고강도 정신 드론 두통 (-22)", "stage": 2, "moodOffset": -22.0, "expiresTick": clock.ticks_game + RWorldClock.TICKS_PER_DAY * 2})
				p["needs"]["mood"] = clampf(float(p["needs"].get("mood", 0.72)) - 0.22, 0.05, 1.0)
			count += 1
	return count


func setup_long_range_mineral_scanner(target_mineral: String = "Gold") -> Dictionary:
	var scan_c := Vector2i(15, 17)
	if map.in_bounds(scan_c):
		var sci := map.idx(scan_c)
		map.plants.erase(sci)
		map.buildings.erase(sci)
		var lrs := _spawn_building(scan_c, "LongRangeMineralScanner", "Steel")
		lrs["powered"] = true
		lrs["target_mineral"] = target_mineral
		lrs["scan_progress"] = 1.0
	for cx in range(15, 18):
		var cc := Vector2i(cx, 16)
		if map.in_bounds(cc) and not map.buildings.has(map.idx(cc)):
			_spawn_building(cc, "PowerConduit", "Steel")
	for cy in range(13, 17):
		var cc2 := Vector2i(17, cy)
		if map.in_bounds(cc2) and not map.buildings.has(map.idx(cc2)):
			_spawn_building(cc2, "PowerConduit", "Steel")
	env.rebuild_rooms(map)
	env.step_power_and_fuel(map, clock, 0)
	var min_ko := "황금(Gold)" if target_mineral == "Gold" else ("플라스틸(Plasteel)" if target_mineral == "Plasteel" else "고급 부품")
	var yield_amt := 160 if target_mineral == "Gold" else (140 if target_mineral == "Plasteel" else 14)
	var node_id := "precious_lump_" + target_mineral.to_lower()
	var exists_n := false
	for wn in world_nodes:
		if str(wn.get("id", "")) == node_id:
			exists_n = true
			break
	if not exists_n:
		world_nodes.append({
			"id": node_id,
			"name": "희귀 %s 노천 광맥 (+%d)" % [min_ko.split("(")[0], yield_amt],
			"biome": "AridShrubland" if target_mineral == "Gold" else "BorealForest",
			"faction": "MineralSite",
			"icon": "precious_lump",
			"mineralDef": target_mineral,
			"yieldCount": yield_amt,
			"nx": 0.66 if target_mineral == "Gold" else 0.34,
			"ny": 0.24 if target_mineral == "Gold" else 0.34,
		})
	push_effect("hit", float(scan_c.x) + 0.5, float(scan_c.y) - 0.2, "#ffd966", "📡 원거리 %s 광맥 탐지 성공!" % min_ko, 1.4)
	push_letter("positive", "원거리 광맥 발견!", "장거리 광물 스캐너: %s 노천 광맥 포착!" % min_ko, "장거리 광물 스캐너(Long-Range Mineral Scanner · 700W)가 행성 너머에서 대량의 %s 노천 광맥(+%d) 좌표를 포착해 월드맵에 표시했습니다! 원정 채굴단을 파견하세요!" % [min_ko, yield_amt])
	push_audio("mineral_scanner")
	return {"ok": true, "scannerCell": [scan_c.x, scan_c.y], "nodeId": node_id, "mineral": target_mineral, "yield": yield_amt, "message": "장거리 광물 스캐너 가동! 월드맵에 희귀 %s 광맥(+%d) 좌표를 포착했습니다!" % [min_ko, yield_amt]}


func dispatch_mineral_expedition(mineral_def: String = "Gold") -> Dictionary:
	var node_id := "precious_lump_" + mineral_def.to_lower()
	var found_node := false
	for wn in world_nodes:
		if str(wn.get("id", "")) == node_id:
			found_node = true
			break
	if not found_node:
		setup_long_range_mineral_scanner(mineral_def)
	var yield_amt := 160 if mineral_def == "Gold" else (140 if mineral_def == "Plasteel" else 14)
	var min_ko := "황금" if mineral_def == "Gold" else ("플라스틸" if mineral_def == "Plasteel" else "고급 부품")
	var cv := story.form_caravan(100, 112, 2.2, [str(colonists[1]["id"])] if colonists.size() > 1 else [], {"MealSurvivalPack": 4}, clock)
	cv["destName"] = "희귀 %s 노천 광맥" % min_ko
	cv["destNodeId"] = node_id
	cv["isTransportPod"] = false
	cv["progress"] = 0.62
	drop_pods.append({
		"id": clock.next_id("mpod"),
		"x": 16.5,
		"y": 15.5,
		"z": 4.8,
		"ascending": false,
		"mechanoid": false,
		"cargo": [
			{"defName": mineral_def, "count": yield_amt},
			{"defName": "Plasteel" if mineral_def == "Gold" else "Gold", "count": 75},
			{"defName": "ComponentSpacer", "count": 5},
		],
	})
	push_effect("hit", 16.5, 15.2, "#ffe275", "⛏ 원정 광맥 채굴 화물 포드 귀환! (+%d %s)" % [yield_amt, min_ko], 1.35)
	push_letter("positive", "광맥 원정 채굴!", "원거리 %s 노천 광맥 채굴 & 수송 포드 송환!" % min_ko, "원정 채굴단이 노천 광맥에서 채굴한 %s %d개·플라스틸·고급 부품을 화물 수송 포드에 실어 정착지 마당으로 투하했습니다!" % [min_ko, yield_amt])
	push_audio("pod_fall")
	push_audio("trader")
	return {"ok": true, "nodeId": node_id, "mineral": mineral_def, "yield": yield_amt, "message": "원거리 %s 광맥 원정 채굴 성공! 화물 포드로 %s %d개 + 희귀 자원이 투하됩니다!" % [min_ko, min_ko, yield_amt]}


func setup_drug_lab_and_synthesize() -> Dictionary:
	var lab_c := Vector2i(9, 17)
	if map.in_bounds(lab_c):
		var lci := map.idx(lab_c)
		map.plants.erase(lci)
		map.buildings.erase(lci)
		_spawn_building(lab_c, "DrugLab", "Steel")
	map.add_item_at(Vector2i(10, 17), {"id": clock.next_id("itm"), "defName": "Neutroamine", "count": 18, "rot_progress": 0.0})
	map.add_item_at(Vector2i(9, 18), {"id": clock.next_id("itm"), "defName": "GoJuice", "count": 5, "rot_progress": 0.0})
	map.add_item_at(Vector2i(10, 18), {"id": clock.next_id("itm"), "defName": "WakeUp", "count": 5, "rot_progress": 0.0})
	map.add_item_at(Vector2i(11, 18), {"id": clock.next_id("itm"), "defName": "Penoxycyline", "count": 5, "rot_progress": 0.0})
	env.rebuild_rooms(map)
	push_effect("hit", float(lab_c.x) + 0.5, float(lab_c.y) - 0.2, "#7ef5d8", "🧪 약물 연구실 완공! 고주스·웨이크업·페녹시실린 합성!", 1.4)
	push_letter("positive", "약물 합성 연구실!", "화학 약물 연구실(Drug Lab) 완공 & 3종 전투·의약 각성제 합성!", "뉴트로아민(Neutroamine)을 원료로 초인 전투 각성제 고주스(Go-Juice 5개), 수면 회복 각성제 웨이크업(Wake-Up 5개), 전염병 예방약 페녹시실린(Penoxycyline 5개)을 합성했습니다!")
	push_audio("build")
	return {"ok": true, "labCell": [lab_c.x, lab_c.y], "goJuice": 5, "wakeUp": 5, "penoxycyline": 5, "message": "약물 연구실(DrugLab) 완공 및 고주스·웨이크업·페녹시실린 각 5개 합성 완료!"}


func administer_combat_drug(drug_def: String = "GoJuice", target_id: String = "") -> Dictionary:
	var pat := _find_standing_or_downed_colonist(target_id, false)
	if pat.is_empty():
		return {"ok": false, "message": "약물을 투여할 정착민이 없습니다."}
	if map.count_item_everywhere(drug_def) > 0:
		map.consume_items(drug_def, 1)
	var hediffs_arr: Array = pat.get("hediffs", [])
	if drug_def == "GoJuice":
		var has_gj := false
		for h in hediffs_arr:
			if str(h.get("defName", "")) == "GoJuiceHigh":
				h["severity"] = 1.0
				has_gj = true
				break
		if not has_gj:
			hediffs_arr.append({"defName": "GoJuiceHigh", "part": "WholeBody", "severity": 1.0, "bleedRate": 0.0, "injury": false, "bionic": true, "tended": true, "tendQuality": 1.0, "immunity": 0.0})
		pat["needs"]["joy"] = minf(1.0, float(pat["needs"].get("joy", 0.7)) + 0.40)
		pat["thoughts"].append({"defName": "GoJuiceHighThought", "label": "고주스 전투 초인 각성 (+5)", "stage": 0, "moodOffset": 5.0, "expiresTick": clock.ticks_game + RWorldClock.TICKS_PER_DAY})
		var caps_gj := health.evaluate_capacities(pat)
		if float(caps_gj["Consciousness"]) > 0.3 and float(caps_gj["Moving"]) > 0.15 and float(caps_gj["_pain"]) < 0.8:
			pat["downed"] = false
		var mov_pct := int(round(float(caps_gj["Moving"]) * 100.0))
		var con_pct := int(round(float(caps_gj["Consciousness"]) * 100.0))
		push_effect("mech_serum", float(pat["x"]), float(pat["y"]), "#62ff9e", "💉 고주스 투여! 의식 %d%% · 이동 %d%% · 통증 90%% 차단!" % [con_pct, mov_pct], 1.45, 0.0, 0.0, 1.8)
		push_audio("drug_pills")
		return {"ok": true, "drug": drug_def, "pawn": str(pat["name"]), "consciousnessPct": con_pct, "movingPct": mov_pct, "pain": float(caps_gj["_pain"]), "message": "%s에게 고주스(Go-Juice) 투여! 의식 %d%% · 이동 %d%% · 무통 각성!" % [str(pat["name"]), con_pct, mov_pct]}
	elif drug_def == "WakeUp":
		var has_wu := false
		for h in hediffs_arr:
			if str(h.get("defName", "")) == "WakeUpHigh":
				h["severity"] = 1.0
				has_wu = true
				break
		if not has_wu:
			hediffs_arr.append({"defName": "WakeUpHigh", "part": "WholeBody", "severity": 1.0, "bleedRate": 0.0, "injury": false, "bionic": true, "tended": true, "tendQuality": 1.0, "immunity": 0.0})
		pat["needs"]["rest"] = 1.0
		pat["sleeping"] = false
		pat["wakeup_work_boost"] = 1.5
		push_effect("hit", float(pat["x"]), float(pat["y"]) - 0.25, "#78e8ff", "💊 웨이크업! 수면 100% 회복 · 작업속도 +50%!", 1.35)
		push_audio("drug_pills")
		return {"ok": true, "drug": drug_def, "pawn": str(pat["name"]), "rest": 1.0, "message": "%s에게 웨이크업(Wake-Up) 복용! 피로 즉시 해소(휴식 100%%) 및 작업속도 +50%%!" % str(pat["name"])}
	else:
		var has_px := false
		for h in hediffs_arr:
			if str(h.get("defName", "")) == "PenoxycylineHigh":
				h["severity"] = 1.0
				has_px = true
				break
		if not has_px:
			hediffs_arr.append({"defName": "PenoxycylineHigh", "part": "WholeBody", "severity": 1.0, "bleedRate": 0.0, "injury": false, "bionic": true, "tended": true, "tendQuality": 1.0, "immunity": 1.0})
		push_effect("hit", float(pat["x"]), float(pat["y"]) - 0.25, "#a6f7b8", "🛡 페녹시실린 복용! (독감·역병·말라리아 면역)", 1.35)
		push_audio("drug_pills")
		return {"ok": true, "drug": "Penoxycyline", "pawn": str(pat["name"]), "message": "%s에게 페녹시실린(Penoxycyline) 복용 완료! 감염성 질병이 원천 차단됩니다!" % str(pat["name"])}


func equip_firefoam_pop_packs() -> Dictionary:
	var equipped := 0
	for p in colonists:
		if bool(p.get("dead", false)):
			continue
		var ap_arr: Array = p["equipment"]["apparel"]
		var found_fp := false
		for ap_i in ap_arr:
			if ap_i is Dictionary and str(ap_i.get("defName", "")) == "Apparel_FirefoamPopPack":
				found_fp = true
				break
		if not found_fp:
			ap_arr.append({"defName": "Apparel_FirefoamPopPack", "stuff": "", "quality": "Masterwork", "hp": 140.0})
		p["firefoam_pack_ready"] = true
		equipped += 1
	map.add_item_at(Vector2i(14, 13), {"id": clock.next_id("itm"), "defName": "Apparel_FirefoamPopPack", "count": 2, "rot_progress": 0.0})
	push_effect("hit", 14.5, 13.5, "#ffd2e8", "🧯 소방 거품 배낭(Firefoam Pop Pack) 전원 장착!", 1.3)
	push_letter("positive", "소방 거품 배낭!", "기동형 소방 거품 배낭(Firefoam Pop Pack) 전원 무장!", "정착민 %d명이 소이탄·인페르노 캐논 화염에 포위될 경우 반경 3.8칸에 즉시 방화 거품을 분사해 불길을 진압하는 소방 거품 배낭을 장착했습니다!" % equipped)
	push_audio("click")
	return {"ok": true, "equipped": equipped, "message": "정착민 %d명에게 기동형 소방 거품 배낭(Firefoam Pop Pack)을 장착했습니다!" % equipped}


func pop_firefoam_pack(pawn_id: String = "") -> Dictionary:
	var wearer: Dictionary = _find_standing_or_downed_colonist(pawn_id, false)
	if wearer.is_empty():
		return {"ok": false, "extinguished": 0, "message": "소방 거품 배낭을 분사할 정착민이 없습니다."}
	wearer["firefoam_pack_ready"] = false
	var center := Vector2(float(wearer["x"]), float(wearer["y"]))
	var pc := Vector2i(int(floor(center.x)), int(floor(center.y)))
	var extinguished := 0
	for dy in range(-4, 5):
		for dx in range(-4, 5):
			var fc := Vector2i(pc.x + dx, pc.y + dy)
			if not map.in_bounds(fc):
				continue
			var d := (Vector2(fc) + Vector2(0.5, 0.5)).distance_to(center)
			if d <= 3.8:
				var fci := map.idx(fc)
				if map.fire_grid.has(fci):
					map.fire_grid.erase(fci)
					extinguished += 1
				if d <= 3.2:
					map.add_filth(fc, "firefoam")
	push_effect("firefoam_burst", center.x, center.y, "#ffe8f4", "🧯 거품 배낭 긴급 분사! (화염 %d칸 진압)" % extinguished, 1.35, 0.0, 0.0, 3.8)
	push_audio("firefoam_pop")
	return {"ok": true, "pawn": str(wearer["name"]), "extinguished": extinguished, "message": "%s의 소방 거품 배낭이 분사되어 주변 화염 %d칸을 즉시 진압했습니다!" % [str(wearer["name"]), extinguished]}


func spawn_inferno_centipede_raid(origin: Vector2i = Vector2i(26, 13)) -> Dictionary:
	var ox := clampi(origin.x, 20, map.width - 4)
	var oy := clampi(origin.y, 4, map.height - 5)
	var roster: Array[String] = ["Mech_CentipedeBurner", "Mech_CentipedeBurner", "Mech_Scyther"]
	var spawned: Array = []
	for i in range(roster.size()):
		var mdef: String = roster[i]
		var spec: Dictionary = MECH_SPECS[mdef]
		var m := {
			"id": clock.next_id("mech"),
			"name": str(spec["name"]) + (" #%d" % (i + 1) if mdef == "Mech_CentipedeBurner" else ""),
			"race": "Human",
			"hostile": true,
			"is_mechanoid": true,
			"mech_def": mdef,
			"mech_sprite": str(spec["sprite"]),
			"mech_armor": float(spec["armor"]),
			"mech_speed": float(spec["speed"]),
			"x": float(ox + (i % 2) * 2) + 0.5,
			"y": float(oy - 1 + i * 2) + 0.5,
			"facing": "west",
			"traits": [],
			"equipment": {"primary": {"defName": str(spec["weapon"]), "stuff": "", "quality": "Excellent", "hp": 220.0}, "apparel": []},
			"appearance": {"role": "중장갑 소이 화염 메카노이드"},
			"work_priorities": {},
			"drafted": false,
			"sleeping": false,
			"job": null,
			"carry": null,
			"combat_cooldown": 6 + i * 8,
			"attack_target_id": "",
		}
		mind.init_pawn_mind(m)
		health.init_pawn_health(m)
		var sc_hp := float(spec["hp_scale"])
		for bp in m["body_parts"]:
			bp["maxHp"] = float(bp["maxHp"]) * sc_hp
			bp["hp"] = float(bp["maxHp"])
		m["skills"]["Shooting"]["level"] = 11
		m["skills"]["Melee"]["level"] = 11
		raiders.append(m)
		spawned.append(m)
	push_effect("explosion", float(ox) + 0.5, float(oy) + 0.5, "#ff7832", "🔥 인페르노 캐논 화염 센티피드 진격!", 1.35, 0.0, 0.0, 2.5)
	push_letter("threat", "인페르노 센티피드!", "중장갑 인페르노 캐논 센티피드(Centipede Burner) 습격!", "소이 화염탄을 발사하는 인페르노 센티피드 2기와 호위 사이더가 (%d, %d)에서 진격합니다! 소방 거품 배낭과 동맹 지원군으로 대응하세요!" % [ox, oy])
	push_audio("raid_big")
	return {"ok": true, "count": spawned.size(), "raiders": spawned, "message": "인페르노 캐논 화염 센티피드 부대(%d기)가 침입했습니다!" % spawned.size()}


func request_allied_military_aid(drop_center: Vector2i = Vector2i(22, 13)) -> Dictionary:
	var has_comms := false
	for b in map.buildings.values():
		if str(b.get("defName", "")) == "CommsConsole":
			has_comms = true
			break
	if not has_comms:
		setup_orbital_and_pod_hub()
	if story.factions.has("OutlanderCivil"):
		var cur_gw := int(story.factions["OutlanderCivil"].get("goodwill", 0))
		if cur_gw < 40:
			story.adjust_goodwill("OutlanderCivil", 80 - cur_gw)
		story.adjust_goodwill("OutlanderCivil", -25)
	var cx := clampi(drop_center.x, 16, map.width - 5)
	var cy := clampi(drop_center.y, 4, map.height - 5)
	var squad_specs: Array = [
		{"dx": 0, "dy": -1, "name": "동맹 강하대장 발키리", "weapon": "Gun_ChargeRifle", "armor": "powerarmor", "helmet": "powerarmorhelmet", "color": "#52a8d8", "gender": "female", "body": "female"},
		{"dx": 1, "dy": 0, "name": "동맹 정찰병 호크", "weapon": "Gun_ChargeRifle", "armor": "reconarmor", "helmet": "reconhelmet", "color": "#64c89b", "gender": "male", "body": "male"},
		{"dx": 0, "dy": 1, "name": "동맹 정찰병 스카이", "weapon": "Gun_AssaultRifle", "armor": "reconarmor", "helmet": "reconhelmet", "color": "#64c89b", "gender": "female", "body": "thin"},
		{"dx": -1, "dy": 0, "name": "동맹 중화기병 타이탄", "weapon": "Gun_ChargeRifle", "armor": "powerarmor", "helmet": "powerarmorhelmet", "color": "#52a8d8", "gender": "male", "body": "hulk"},
	]
	for i in range(squad_specs.size()):
		var sq: Dictionary = squad_specs[i]
		var px := clampi(cx + int(sq["dx"]), 2, map.width - 3)
		var py := clampi(cy + int(sq["dy"]), 2, map.height - 3)
		drop_pods.append({
			"id": clock.next_id("apod"),
			"x": float(px) + 0.5,
			"y": float(py) + 0.5,
			"z": 3.6 + float(i) * 0.7,
			"ascending": false,
			"mechanoid": false,
			"is_ally_pod": true,
			"ally_spec": sq,
			"cargo": [],
		})
	push_letter("positive", "동맹 군사 지원!", "외지인 시민 연합 긴급 강하 지원군(4명) 출동!", "무역 통신기로 호출한 외지인 시민 연합의 강화복·정찰갑옷 정예 강하 특공대 %d명이 (%d, %d) 전장으로 직강하하여 아군을 엄호합니다!" % [squad_specs.size(), cx, cy])
	push_audio("comms_open")
	push_audio("pod_fall")
	return {"ok": true, "pods": squad_specs.size(), "center": [cx, cy], "message": "외지인 동맹 정예 강하 특공대 %d명이 드랍포드로 전장에 긴급 투입됩니다!" % squad_specs.size()}


func _spawn_ally_from_pod(px: float, py: float, spec: Dictionary) -> void:
	var arm_type := str(spec.get("armor", "reconarmor"))
	var helm_type := str(spec.get("helmet", "reconhelmet"))
	var arm_def := "Apparel_PowerArmor" if arm_type == "powerarmor" else "Apparel_ReconArmor"
	var gender_s := str(spec.get("gender", "male"))
	var ally := {
		"id": clock.next_id("ally"),
		"name": str(spec.get("name", "동맹 강하병")),
		"race": "Human",
		"hostile": false,
		"is_ally": true,
		"x": px,
		"y": py,
		"facing": "east",
		"traits": [{"defName": "Tough", "degree": 0}],
		"equipment": {
			"primary": {"defName": str(spec.get("weapon", "Gun_ChargeRifle")), "stuff": "", "quality": "Masterwork", "hp": 160.0},
			"apparel": [{"defName": arm_def, "stuff": "", "quality": "Excellent", "hp": 320.0}],
		},
		"appearance": {
			"gender": gender_s,
			"body_type": str(spec.get("body", "male")),
			"head_type": "female_average_normal" if gender_s == "female" else "male_average_normal",
			"hair_style": "bob" if gender_s == "female" else "bravo",
			"hair_color": "#2f2420",
			"skin_color": "#ecc6a8",
			"apparel_color": str(spec.get("color", "#52a8d8")),
			"apparel_type": arm_type,
			"helmet_type": helm_type,
			"role": "외지인 동맹 강하 특공대",
		},
		"work_priorities": {},
		"drafted": true,
		"sleeping": false,
		"job": null,
		"carry": null,
		"combat_cooldown": 8,
		"attack_target_id": "",
	}
	mind.init_pawn_mind(ally)
	health.init_pawn_health(ally)
	ally["skills"]["Shooting"]["level"] = 13
	ally["skills"]["Melee"]["level"] = 11
	allies.append(ally)


func trigger_meteorite_and_shipchunk_fall(center: Vector2i = Vector2i(24, 15), ore_def: String = "MineableSilver") -> Dictionary:
	var cx := clampi(center.x, 18, map.width - 4)
	var cy := clampi(center.y, 4, map.height - 4)
	var ore_ko_map := {
		"MineableSilver": "순은(Silver)",
		"MineableUranium": "농축 우라늄(Uranium)",
		"MineableJade": "비취(Jade)",
		"MineablePlasteel": "플라스틸(Plasteel)",
	}
	var ore_ko := str(ore_ko_map.get(ore_def, "순은(Silver)"))
	drop_pods.append({
		"id": clock.next_id("met"),
		"x": float(cx) + 0.5,
		"y": float(cy) + 0.5,
		"z": 5.4,
		"ascending": false,
		"mechanoid": false,
		"is_meteorite": true,
		"ore_def": ore_def,
		"cargo": [],
	})
	var sc_x := clampi(cx - 3, 16, map.width - 4)
	var sc_y := clampi(cy - 2, 3, map.height - 4)
	drop_pods.append({
		"id": clock.next_id("schk"),
		"x": float(sc_x) + 0.5,
		"y": float(sc_y) + 0.5,
		"z": 4.2,
		"ascending": false,
		"mechanoid": false,
		"is_ship_chunk": true,
		"cargo": [],
	})
	push_letter("positive", "운석·잔해 낙하!", "거대 %s 운석 & 우주선 잔해 낙하!" % ore_ko.split("(")[0], "대기권을 돌파한 %s 거대 운석이 (%d, %d)에, 고대 궤도 우주선 잔해(Ship Chunk)가 (%d, %d)에 낙하합니다! 채광 및 해체하여 귀금속·우라늄·부품을 대량 확보하세요!" % [ore_ko, cx, cy, sc_x, sc_y])
	push_audio("pod_fall")
	return {"ok": true, "center": [cx, cy], "shipChunkCell": [sc_x, sc_y], "oreDef": ore_def, "message": "(%d, %d) 일대에 %s 거대 운석과 우주선 잔해가 낙하합니다!" % [cx, cy, ore_ko]}


func _impact_meteorite_crater(center_cell: Vector2i, ore_def: String) -> void:
	var lump_offsets: Array[Vector2i] = [
		Vector2i(0, 0), Vector2i(1, 0), Vector2i(0, 1), Vector2i(-1, 0), Vector2i(0, -1), Vector2i(1, 1),
	]
	for off in lump_offsets:
		var oc := Vector2i(clampi(center_cell.x + off.x, 1, map.width - 2), clampi(center_cell.y + off.y, 1, map.height - 2))
		var oci := map.idx(oc)
		if map.terrain_grid[oci] in ["WaterShallow", "Bridge"]:
			continue
		map.plants.erase(oci)
		map.buildings.erase(oci)
		map.add_filth(oc, "rubble")
		var mb := _spawn_building(oc, ore_def, "")
		mb["hp"] = 360.0
		mb["maxHp"] = 360.0
	push_effect("explosion", float(center_cell.x) + 0.5, float(center_cell.y) + 0.5, "#ffd478", "☄ 거대 광물 운석 충돌!", 1.45, 0.0, 0.0, 2.8)
	push_audio("meteor_impact")


func _impact_ship_chunks(center_cell: Vector2i) -> void:
	var chunk_cells: Array[Vector2i] = [center_cell, Vector2i(clampi(center_cell.x + 2, 1, map.width - 2), clampi(center_cell.y + 1, 1, map.height - 2))]
	for idx_s in range(chunk_cells.size()):
		var sc: Vector2i = chunk_cells[idx_s]
		var sci := map.idx(sc)
		if map.terrain_grid[sci] in ["WaterShallow", "Bridge"]:
			continue
		map.plants.erase(sci)
		map.buildings.erase(sci)
		map.add_filth(sc, "rubble")
		var sb := _spawn_building(sc, "ShipChunk", "Steel")
		sb["variant"] = idx_s % 3
		sb["hp"] = 300.0
		sb["maxHp"] = 300.0
	push_effect("explosion", float(center_cell.x) + 0.5, float(center_cell.y) + 0.5, "#9ee2ff", "🛰 우주선 잔해(Ship Chunk) 추락!", 1.25, 0.0, 0.0, 2.0)
	push_audio("meteor_impact")


func mine_meteorite_and_deconstruct_chunks() -> Dictionary:
	var mined_tiles := 0
	var chunks_salvaged := 0
	var silver_gain := 0
	var uranium_gain := 0
	var jade_gain := 0
	var steel_gain := 0
	var comp_gain := 0
	var to_erase: Array[int] = []
	for bi in map.buildings.keys():
		var b: Dictionary = map.buildings[bi]
		var dn := str(b.get("defName", ""))
		var bc := map.cell_from_idx(int(bi))
		if dn in ["MineableSilver", "MineableUranium", "MineableJade", "MineablePlasteel"]:
			to_erase.append(int(bi))
			mined_tiles += 1
			if dn == "MineableSilver":
				map.add_item_at(bc, {"id": clock.next_id("itm"), "defName": "Silver", "count": 40, "rot_progress": 0.0})
				silver_gain += 40
			elif dn == "MineableUranium":
				map.add_item_at(bc, {"id": clock.next_id("itm"), "defName": "Uranium", "count": 28, "rot_progress": 0.0})
				uranium_gain += 28
			elif dn == "MineableJade":
				map.add_item_at(bc, {"id": clock.next_id("itm"), "defName": "Jade", "count": 32, "rot_progress": 0.0})
				jade_gain += 32
			else:
				map.add_item_at(bc, {"id": clock.next_id("itm"), "defName": "Plasteel", "count": 35, "rot_progress": 0.0})
		elif dn == "ShipChunk":
			to_erase.append(int(bi))
			chunks_salvaged += 1
			map.add_item_at(bc, {"id": clock.next_id("itm"), "defName": "Steel", "count": 25, "rot_progress": 0.0})
			map.add_item_at(bc, {"id": clock.next_id("itm"), "defName": "ComponentIndustrial", "count": 8, "rot_progress": 0.0})
			steel_gain += 25
			comp_gain += 8
			push_effect("hit", float(bc.x) + 0.5, float(bc.y) - 0.2, "#a8eeff", "잔해 해체! +25 강철 · +8 부품", 1.25)
	for e_bi in to_erase:
		map.buildings.erase(e_bi)
	if not colonists.is_empty() and (mined_tiles > 0 or chunks_salvaged > 0):
		mind.learn_skill(colonists[0], "Mining", 280.0)
	push_audio("mine")
	return {
		"ok": (mined_tiles + chunks_salvaged) > 0,
		"minedTiles": mined_tiles,
		"chunksSalvaged": chunks_salvaged,
		"silver": silver_gain,
		"uranium": uranium_gain,
		"jade": jade_gain,
		"steel": steel_gain,
		"components": comp_gain,
		"message": "운석 %d칸 채광 및 우주선 잔해 %d기 해체 완료! (은 +%d · 우라늄 +%d · 비취 +%d · 강철 +%d · 부품 +%d)" % [mined_tiles, chunks_salvaged, silver_gain, uranium_gain, jade_gain, steel_gain, comp_gain],
	}


func setup_nutrient_paste_dispenser(cell: Vector2i = Vector2i(10, 17)) -> Dictionary:
	var np_c := Vector2i(clampi(cell.x, 3, map.width - 4), clampi(cell.y, 3, map.height - 4))
	var hop1 := Vector2i(clampi(np_c.x - 1, 2, map.width - 3), np_c.y)
	var hop2 := Vector2i(np_c.x, clampi(np_c.y - 1, 2, map.height - 3))
	for c16 in [np_c, hop1, hop2]:
		var ci16 := map.idx(c16)
		map.plants.erase(ci16)
		map.buildings.erase(ci16)
	var npd := _spawn_building(np_c, "NutrientPasteDispenser", "Steel")
	npd["powered"] = true
	var hb1 := _spawn_building(hop1, "Hopper", "Steel")
	hb1["raw_count"] = 36
	var hb2 := _spawn_building(hop2, "Hopper", "Steel")
	hb2["raw_count"] = 24
	map.add_item_at(hop1, {"id": clock.next_id("itm"), "defName": "RawRice", "count": 36, "rot_progress": 0.0})
	map.add_item_at(hop2, {"id": clock.next_id("itm"), "defName": "Meat_Big", "count": 24, "rot_progress": 0.0})
	var out_nozzle := Vector2i(np_c.x, clampi(np_c.y + 1, 2, map.height - 2))
	map.add_item_at(out_nozzle, {"id": clock.next_id("itm"), "defName": "MealNutrientPaste", "count": 6, "rot_progress": 0.0})
	for cx in range(mini(np_c.x, 17), maxi(np_c.x, 17) + 1):
		var cc := Vector2i(cx, np_c.y)
		if map.in_bounds(cc) and not map.buildings.has(map.idx(cc)):
			_spawn_building(cc, "PowerConduit", "Steel")
	for cy in range(mini(np_c.y, 13), maxi(np_c.y, 13) + 1):
		var cc2 := Vector2i(17, cy)
		if map.in_bounds(cc2) and not map.buildings.has(map.idx(cc2)):
			_spawn_building(cc2, "PowerConduit", "Steel")
	env.rebuild_rooms(map)
	env.step_power_and_fuel(map, clock, 0)
	push_effect("hit", float(np_c.x) + 0.5, float(np_c.y) - 0.25, "#a6f7ba", "🥣 영양 죽 배급기(300W) & 투입기 2기 가동!", 1.35)
	push_letter("positive", "영양 죽 배급기!", "자동 영양 죽 배급기(Nutrient Paste Dispenser · 300W) 완공!", "조리 인력 없이 생식재료 6개로 식중독 위험 0%%의 무균 영양 죽(MealNutrientPaste)을 즉시 추출하는 배급기와 투입기(Hopper) 2기가 전력망에 연결되었습니다!")
	push_audio("build")
	push_audio("dispense_paste")
	return {"ok": true, "cell": [np_c.x, np_c.y], "hoppers": 2, "pasteCount": map.count_item_everywhere("MealNutrientPaste"), "message": "영양 죽 배급기(300W)와 투입기(Hopper) 2기를 완공해 영양 죽 6인분을 추출했습니다!"}


func dispense_and_eat_nutrient_paste(pawn_id: String = "") -> Dictionary:
	var eater := _find_standing_or_downed_colonist(pawn_id, false)
	if eater.is_empty():
		return {"ok": false, "message": "영양 죽을 섭취할 정착민이 없습니다."}
	var npd_cell := Vector2i(-1, -1)
	var npd_powered := false
	for bi in map.buildings.keys():
		var b: Dictionary = map.buildings[bi]
		if str(b.get("defName", "")) == "NutrientPasteDispenser":
			npd_cell = map.cell_from_idx(int(bi))
			npd_powered = bool(b.get("powered", false)) and env.game_condition != "SolarFlare"
			break
	if npd_cell.x < 0 or not npd_powered:
		return {"ok": false, "message": "전력이 공급된 영양 죽 배급기(NutrientPasteDispenser)가 필요합니다."}
	var consumed := false
	for raw_dn in ["RawRice", "Meat_Big", "RawBerries"]:
		if map.count_item_everywhere(raw_dn) >= 6:
			map.consume_items(raw_dn, 6)
			consumed = true
			break
	if not consumed and map.count_item_everywhere("MealNutrientPaste") > 0:
		map.consume_items("MealNutrientPaste", 1)
		consumed = true
	var out_c := Vector2i(npd_cell.x, clampi(npd_cell.y + 1, 1, map.height - 2))
	map.add_item_at(out_c, {"id": clock.next_id("itm"), "defName": "MealNutrientPaste", "count": 2, "rot_progress": 0.0})
	eater["needs"]["food"] = 1.0
	var is_ascetic := false
	for tr in eater.get("traits", []):
		if tr is Dictionary and str(tr.get("defName", "")) in ["Ascetic", "Transhumanist"]:
			is_ascetic = true
			break
	var th_arr: Array = eater.get("thoughts", [])
	for ti in range(th_arr.size() - 1, -1, -1):
		if str(th_arr[ti].get("defName", "")) == "AteAwfulMeal":
			th_arr.remove_at(ti)
	var mood_delta := 0.0 if is_ascetic else -4.0
	if not is_ascetic:
		th_arr.append({"defName": "AteAwfulMeal", "label": "맛없는 영양 죽 섭취 (-4 · 식중독 0%)", "stage": 0, "moodOffset": -4.0, "expiresTick": clock.ticks_game + RWorldClock.TICKS_PER_DAY})
	push_effect("hit", float(eater["x"]), float(eater["y"]) - 0.25, "#9cf5b0", "🥣 무균 영양 죽 급식! (포만 100% · 식중독 0%)", 1.25)
	push_audio("dispense_paste")
	return {"ok": true, "pawn": str(eater["name"]), "food": 1.0, "foodPoisonRisk": 0.0, "moodOffset": mood_delta, "message": "%s 영양 죽 배급 섭취 완료! (포만 100%% · 식중독 확률 0%% · 기분 %+.0f)" % [str(eater["name"]), mood_delta]}


func equip_minigun_and_sniper_squad() -> Dictionary:
	if not colonists.is_empty() and not bool(colonists[0].get("dead", false)):
		colonists[0]["equipment"]["primary"] = {"defName": "Gun_Minigun", "stuff": "", "quality": "Masterwork", "hp": 180.0}
	if colonists.size() > 1 and not bool(colonists[1].get("dead", false)):
		colonists[1]["equipment"]["primary"] = {"defName": "Gun_SniperRifle", "stuff": "", "quality": "Masterwork", "hp": 160.0}
	if colonists.size() > 2 and not bool(colonists[2].get("dead", false)):
		colonists[2]["equipment"]["primary"] = {"defName": "Gun_Minigun", "stuff": "", "quality": "Excellent", "hp": 170.0}
	map.add_item_at(Vector2i(14, 14), {"id": clock.next_id("itm"), "defName": "Gun_Minigun", "count": 1, "rot_progress": 0.0})
	map.add_item_at(Vector2i(15, 14), {"id": clock.next_id("itm"), "defName": "Gun_SniperRifle", "count": 1, "rot_progress": 0.0})
	push_effect("hit", 15.0, 13.8, "#ffe275", "🔥 6총신 미니건(Minigun) 화망 & 대구경 저격소총 무장!", 1.35)
	push_letter("positive", "미니건·저격소총!", "다총신 미니건(Minigun) 탄막 & 초장거리 저격소총(Sniper Rifle) 무장!", "정착민 분대가 6연발 광역 제압 탄막을 퍼붓는 명품 미니건(Gun_Minigun) 2정과 사거리 31.5칸 장갑관통 저격소총(Gun_SniperRifle)으로 무장했습니다!")
	push_audio("click")
	return {"ok": true, "miniguns": 2, "sniperRifles": 1, "message": "명품 6총신 미니건(Gun_Minigun) 2정 및 초장거리 저격소총(Gun_SniperRifle) 무장을 완료했습니다!"}


func spawn_defoliator_ship_part(origin: Vector2i = Vector2i(27, 11)) -> Dictionary:
	var ox := clampi(origin.x, 20, map.width - 4)
	var oy := clampi(origin.y, 4, map.height - 5)
	for dy in range(-1, 2):
		for dx in range(-2, 2):
			var cc := Vector2i(ox + dx, oy + dy)
			if map.in_bounds(cc):
				var ci := map.idx(cc)
				map.plants.erase(ci)
				map.buildings.erase(ci)
				map.add_filth(cc, "rubble")
	var def_b := _spawn_building(Vector2i(ox, oy), "DefoliatorShipPart", "Plasteel")
	def_b["hostile_mech"] = true
	def_b["hp"] = 450.0
	def_b["maxHp"] = 450.0
	defoliator_ship_cell = [ox, oy]
	defoliator_radius = 4.5
	var killed_plants := _apply_defoliator_ring(Vector2i(ox, oy), defoliator_radius)
	var tur_c := Vector2i(clampi(ox - 2, 16, map.width - 3), oy)
	var big_t := _spawn_building(tur_c, "Turret_AutoChargeBlaster", "Plasteel")
	big_t["hostile_mech"] = true
	big_t["powered"] = true
	big_t["aim_angle"] = PI
	big_t["burst_cooldown"] = 14
	big_t["hp"] = 340.0
	big_t["maxHp"] = 340.0
	var guards: Array[String] = ["Mech_Pikeman", "Mech_Scyther"]
	for i in range(guards.size()):
		var mdef: String = guards[i]
		var spec: Dictionary = MECH_SPECS[mdef]
		var m := {
			"id": clock.next_id("mech"),
			"name": "독성함선 " + str(spec["name"]),
			"race": "Human",
			"hostile": true,
			"is_mechanoid": true,
			"mech_def": mdef,
			"mech_sprite": str(spec["sprite"]),
			"mech_armor": float(spec["armor"]),
			"mech_speed": float(spec["speed"]),
			"x": float(ox - 1 + i * 2) + 0.5,
			"y": float(oy + 2) + 0.5,
			"facing": "west",
			"traits": [],
			"equipment": {"primary": {"defName": str(spec["weapon"]), "stuff": "", "quality": "Excellent", "hp": 200.0}, "apparel": []},
			"appearance": {"role": "고엽 독성 함선 수호기"},
			"work_priorities": {},
			"drafted": false,
			"sleeping": false,
			"job": null,
			"carry": null,
			"combat_cooldown": 10 + i * 8,
			"attack_target_id": "",
		}
		mind.init_pawn_mind(m)
		health.init_pawn_health(m)
		m["skills"]["Shooting"]["level"] = 10
		m["skills"]["Melee"]["level"] = 11
		raiders.append(m)
	env.rebuild_rooms(map)
	push_effect("explosion", float(ox) + 0.5, float(oy) + 0.5, "#96e84e", "☣ 고엽·독성 함선 추락! (식생 고사 확산)", 1.45, 0.0, 0.0, 3.0)
	push_letter("threat", "고엽 독성 함선!", "추락한 고엽·독성 함선 부위(Defoliator Ship Part) & 중형 전자기 포탑!", "유독성 고엽 입자를 방출해 반경 %.1f칸의 작물과 숲을 말라 죽이는 독성 함선이 (%d, %d)에 추락했습니다! 중형 전자기 블래스터 포탑을 제압하고 함선을 파괴해 AI 코어를 회수하세요!" % [defoliator_radius, ox, oy])
	push_audio("mech_turret_big")
	push_audio("raid_big")
	return {"ok": true, "cell": [ox, oy], "radius": defoliator_radius, "killedPlants": killed_plants, "message": "(%d, %d)에 고엽·독성 함선 부위와 중형 메카 블래스터 포탑이 추락했습니다! (식생 %d칸 고사)" % [ox, oy, killed_plants]}


func _apply_defoliator_ring(center_cell: Vector2i, radius: float) -> int:
	var killed := 0
	var cpos := Vector2(center_cell) + Vector2(0.5, 0.5)
	var r_int := int(ceil(radius)) + 1
	for dy in range(-r_int, r_int + 1):
		for dx in range(-r_int, r_int + 1):
			var tc := Vector2i(center_cell.x + dx, center_cell.y + dy)
			if not map.in_bounds(tc):
				continue
			if (Vector2(tc) + Vector2(0.5, 0.5)).distance_to(cpos) <= radius:
				var tci := map.idx(tc)
				if map.plants.has(tci):
					map.plants.erase(tci)
					killed += 1
				if map.terrain_grid[tci] in ["Soil", "SoilRich"] and not map.is_roofed(tc):
					map.terrain_grid[tci] = "Gravel"
	return killed


func _step_defoliator_rare() -> void:
	if defoliator_ship_cell.size() < 2:
		return
	var sc := Vector2i(int(defoliator_ship_cell[0]), int(defoliator_ship_cell[1]))
	if not map.buildings.has(map.idx(sc)) or str(map.buildings[map.idx(sc)].get("defName", "")) != "DefoliatorShipPart":
		defoliator_ship_cell = []
		defoliator_radius = 0.0
		return
	defoliator_radius = minf(14.0, defoliator_radius + 0.35)
	_apply_defoliator_ring(sc, defoliator_radius)


func destroy_defoliator_ship_part() -> Dictionary:
	if defoliator_ship_cell.size() < 2:
		return {"ok": false, "message": "활성 고엽·독성 함선 부위가 없습니다."}
	var sc := Vector2i(int(defoliator_ship_cell[0]), int(defoliator_ship_cell[1]))
	map.buildings.erase(map.idx(sc))
	var to_clear_t: Array[int] = []
	for bi in map.buildings.keys():
		var b: Dictionary = map.buildings[bi]
		if str(b.get("defName", "")) == "Turret_AutoChargeBlaster":
			var bc := map.cell_from_idx(int(bi))
			if bc.distance_to(sc) <= 5.0:
				to_clear_t.append(int(bi))
	for tbi in to_clear_t:
		map.buildings.erase(tbi)
	defoliator_ship_cell = []
	defoliator_radius = 0.0
	map.add_item_at(sc, {"id": clock.next_id("itm"), "defName": "AIPersonaCore", "count": 1, "rot_progress": 0.0})
	map.add_item_at(sc, {"id": clock.next_id("itm"), "defName": "Plasteel", "count": 55, "rot_progress": 0.0})
	map.add_item_at(sc, {"id": clock.next_id("itm"), "defName": "ComponentSpacer", "count": 4, "rot_progress": 0.0})
	env.rebuild_rooms(map)
	push_effect("explosion", float(sc.x) + 0.5, float(sc.y) + 0.5, "#9cf772", "독성 함선 격파! +AI코어 · +55 플라스틸", 1.4, 0.0, 0.0, 2.8)
	push_letter("positive", "독성 함선 격파!", "고엽·독성 함선 완파 & 생태계 오염 중단!", "고엽·독성 함선과 중형 블래스터 포탑을 격파하여 토양 오염 확산을 저지하고 AI 페르소나 코어·플라스틸 55개·고급 부품 4개를 회수했습니다!")
	push_audio("explosion")
	return {"ok": true, "plasteel": 55, "spacerComp": 4, "message": "고엽·독성 함선을 격파해 오염 확산을 저지하고 AI 코어·플라스틸 55개를 회수했습니다!"}


func setup_sterile_hospital_wing() -> Dictionary:
	# Builds a dedicated enclosed 6x5 Sterile Hospital Wing at (10..15, 5..9) with SterileTile, 2 HospitalBeds, 80W VitalsMonitor & Glitterworld Medicine!
	for hy in range(5, 10):
		for hx in range(10, 16):
			var hc := Vector2i(hx, hy)
			if not map.in_bounds(hc):
				continue
			var hci := map.idx(hc)
			map.plants.erase(hci)
			map.buildings.erase(hci)
			map.filth_grid.erase(hci)
			var on_edge := (hx == 10 or hx == 15 or hy == 5 or hy == 9)
			if on_edge:
				if hx == 13 and hy == 9:
					_spawn_building(hc, "Autodoor", "Steel")
				else:
					_spawn_building(hc, "Wall", "Steel")
			else:
				map.terrain_grid[hci] = "SterileTile"
	var hb1 := _spawn_building(Vector2i(11, 7), "HospitalBed", "Steel")
	hb1["medical"] = true
	hb1["quality"] = "Masterwork"
	var hb2 := _spawn_building(Vector2i(14, 7), "HospitalBed", "Steel")
	hb2["medical"] = true
	hb2["quality"] = "Excellent"
	var vm := _spawn_building(Vector2i(12, 7), "VitalsMonitor", "Steel")
	vm["powered"] = true
	for cx in range(13, 18):
		var pc := Vector2i(cx, 9)
		if map.in_bounds(pc) and not map.buildings.has(map.idx(pc)):
			_spawn_building(pc, "PowerConduit", "Steel")
	for cy in range(7, 12):
		var pc2 := Vector2i(17, cy)
		if map.in_bounds(pc2) and not map.buildings.has(map.idx(pc2)):
			_spawn_building(pc2, "PowerConduit", "Steel")
	for cx2 in range(13, 18):
		var pc3 := Vector2i(cx2, 7)
		if map.in_bounds(pc3) and not map.buildings.has(map.idx(pc3)):
			_spawn_building(pc3, "PowerConduit", "Steel")
	map.add_item_at(Vector2i(13, 8), {"id": clock.next_id("itm"), "defName": "MedicineUltratech", "count": 8, "rot_progress": 0.0})
	env.rebuild_rooms(map)
	env.step_power_and_fuel(map, clock, 0)
	var hosp_rid: int = map.room_id_grid[map.idx(Vector2i(12, 8))]
	var hosp_room: Dictionary = env.rooms.get(hosp_rid, {})
	var clean_v := float(hosp_room.get("cleanliness", 1.6))
	push_effect("mech_serum", 12.5, 7.5, "#8ef7ff", "🏥 무균 타일 병원·생체신호 모니터(80W) 완공!", 1.4, 0.0, 0.0, 2.0)
	push_letter("positive", "무균 병원 완공!", "무균 타일 병원(Sterile Hospital) & 생체신호 모니터(Vitals Monitor) 가동!", "무균 타일(청결도 %.2f), 의료용 침대 2기, 전력 연결 생체신호 모니터(80W)와 번역계 첨단 의약품(MedicineUltratech 8개)이 완비되어 치료 품질과 면역 속도가 극대화됩니다!" % clean_v)
	push_audio("build")
	return {"ok": true, "role": str(hosp_room.get("role", "Hospital")), "cleanliness": clean_v, "ultratechMed": map.count_item_everywhere("MedicineUltratech"), "message": "무균 타일 병원·생체신호 모니터(80W)·첨단 의약품 8개 완비! (청결도 %.2f)" % clean_v}


func treat_patient_in_sterile_hospital(patient_id: String = "") -> Dictionary:
	var pat := _find_standing_or_downed_colonist(patient_id, false)
	if pat.is_empty():
		return {"ok": false, "message": "치료할 환자가 없습니다."}
	var bed_c := Vector2i(-1, -1)
	var has_vitals := false
	for bi in map.buildings.keys():
		var b: Dictionary = map.buildings[bi]
		if str(b.get("defName", "")) == "HospitalBed":
			bed_c = map.cell_from_idx(int(bi))
			break
	if bed_c.x < 0:
		setup_sterile_hospital_wing()
		bed_c = Vector2i(11, 7)
	for bi2 in map.buildings.keys():
		var b2: Dictionary = map.buildings[bi2]
		if str(b2.get("defName", "")) == "VitalsMonitor" and bool(b2.get("powered", false)):
			if map.cell_from_idx(int(bi2)).distance_to(bed_c) <= 2.5:
				has_vitals = true
				break
	pat["x"] = float(bed_c.x) + 0.5
	pat["y"] = float(bed_c.y) + 0.5
	pat["facing"] = "south"
	pat["drafted"] = false
	var doc: Dictionary = colonists[2] if (colonists.size() > 2 and str(colonists[2]["id"]) != str(pat["id"])) else (colonists[0] if not colonists.is_empty() else {})
	var med_def := "MedicineUltratech" if map.count_item_everywhere("MedicineUltratech") > 0 else ("MedicineIndustrial" if map.count_item_everywhere("MedicineIndustrial") > 0 else "")
	if not med_def.is_empty():
		map.consume_items(med_def, 1)
	var bed_off := 0.10 + (0.05 if has_vitals else 0.0) + (0.05 if map.terrain_grid[map.idx(bed_c)] == "SterileTile" else 0.0)
	var q_val := health.tend_pawn(doc, pat, med_def, bed_off)
	for h in pat.get("hediffs", []):
		if not bool(h.get("bionic", false)) and not bool(h.get("injury", false)):
			h["immunity"] = minf(1.0, float(h.get("immunity", 0.0)) + (0.38 if med_def == "MedicineUltratech" else 0.18))
			h["tended"] = true
			h["tendQuality"] = maxf(float(h.get("tendQuality", 0.0)), q_val)
	if not doc.is_empty():
		mind.learn_skill(doc, "Medicine", 260.0)
	var q_pct := int(round(q_val * 100.0))
	push_effect("mech_serum", float(bed_c.x) + 0.5, float(bed_c.y) + 0.3, "#7cf7e4", "✚ 첨단 무균 치료 완료! (품질 %d%%)" % q_pct, 1.35, 0.0, 0.0, 1.6)
	push_audio("surgery")
	return {"ok": true, "patient": str(pat["name"]), "tendQuality": q_val, "vitalsLinked": has_vitals, "medicine": med_def, "message": "%s 무균 병원 집중 치료 완료! (품질 %d%% · 생체모니터 %s · %s)" % [str(pat["name"]), q_pct, "연동" if has_vitals else "미연동", med_def]}


func setup_stonecutter_and_granite_fortress() -> Dictionary:
	# Builds Stonecutter's Table, cuts Granite & Marble chunks into stone blocks, and fortifies the eastern perimeter with fireproof 510 HP Granite Brick Walls & Marble Walkway!
	var sc_c := Vector2i(10, 16)
	if map.in_bounds(sc_c):
		var sci := map.idx(sc_c)
		map.plants.erase(sci)
		map.buildings.erase(sci)
		_spawn_building(sc_c, "TableStonecutter", "BlocksGranite")
	map.add_item_at(Vector2i(9, 16), {"id": clock.next_id("itm"), "defName": "ChunkGranite", "count": 3, "rot_progress": 0.0})
	map.add_item_at(Vector2i(9, 17), {"id": clock.next_id("itm"), "defName": "ChunkMarble", "count": 2, "rot_progress": 0.0})
	map.add_item_at(Vector2i(11, 16), {"id": clock.next_id("itm"), "defName": "BlocksGranite", "count": 60, "rot_progress": 0.0})
	map.add_item_at(Vector2i(12, 16), {"id": clock.next_id("itm"), "defName": "BlocksMarble", "count": 40, "rot_progress": 0.0})
	# Lay Marble Tile walkway & fortify outer eastern defense bastions with 510 HP fireproof Granite Brick Walls!
	for my in range(11, 16):
		var mc := Vector2i(18, my)
		if map.in_bounds(mc) and not map.buildings.has(map.idx(mc)):
			map.terrain_grid[map.idx(mc)] = "TileMarble"
	var built_granite := 0
	var fort_cells: Array[Vector2i] = [
		Vector2i(21, 10), Vector2i(21, 11), Vector2i(21, 13), Vector2i(21, 15), Vector2i(21, 16),
		Vector2i(20, 10), Vector2i(20, 16),
	]
	for fc in fort_cells:
		if not map.in_bounds(fc):
			continue
		var fci := map.idx(fc)
		map.plants.erase(fci)
		map.buildings.erase(fci)
		var gw := _spawn_building(fc, "Wall", "BlocksGranite")
		gw["hp"] = 510.0
		gw["maxHp"] = 510.0
		built_granite += 1
	for sb_c in [Vector2i(21, 12), Vector2i(21, 14)]:
		if map.in_bounds(sb_c):
			map.plants.erase(map.idx(sb_c))
			map.buildings.erase(map.idx(sb_c))
			_spawn_building(sb_c, "Sandbags", "Leather_Plain")
	if not colonists.is_empty():
		mind.learn_skill(colonists[0], "Crafting", 220.0)
	env.rebuild_rooms(map)
	push_effect("hit", 21.5, 13.0, "#dcd6cc", "🧱 화강암 석조 방벽(510 HP · 불연) 요새화 완료!", 1.4)
	push_letter("positive", "석재 가공·화강암 방벽!", "석재 가공대(TableStonecutter) & 화강암 불연 방벽(510 HP) 완공!", "화강암·대리석 덩어리를 절단해 석재 벽돌(화강암 60·대리석 40)을 생산하고, 동쪽 방어선에 화재에 면역인 510 HP 화강암 벽돌 방벽 %d칸과 대리석 통로를 구축했습니다!" % built_granite)
	push_audio("stone_cut")
	return {"ok": true, "graniteWalls": built_granite, "graniteBlocks": map.count_item_everywhere("BlocksGranite"), "marbleBlocks": map.count_item_everywhere("BlocksMarble"), "message": "석재 가공대 완공 및 화강암 불연 방벽(%d칸 · 510 HP)·대리석 석재 타일 시공 완료!" % built_granite}


func equip_cqb_molotov_shotgun_squad() -> Dictionary:
	if not colonists.is_empty() and not bool(colonists[0].get("dead", false)):
		colonists[0]["equipment"]["primary"] = {"defName": "Gun_ChainShotgun", "stuff": "", "quality": "Masterwork", "hp": 170.0}
	if colonists.size() > 1 and not bool(colonists[1].get("dead", false)):
		colonists[1]["equipment"]["primary"] = {"defName": "Weapon_GrenadeMolotov", "stuff": "", "quality": "Excellent", "hp": 120.0}
	if colonists.size() > 2 and not bool(colonists[2].get("dead", false)):
		colonists[2]["equipment"]["primary"] = {"defName": "Gun_HeavySMG", "stuff": "", "quality": "Masterwork", "hp": 165.0}
	map.add_item_at(Vector2i(14, 14), {"id": clock.next_id("itm"), "defName": "Gun_ChainShotgun", "count": 1, "rot_progress": 0.0})
	map.add_item_at(Vector2i(15, 14), {"id": clock.next_id("itm"), "defName": "Weapon_GrenadeMolotov", "count": 1, "rot_progress": 0.0})
	map.add_item_at(Vector2i(16, 14), {"id": clock.next_id("itm"), "defName": "Gun_HeavySMG", "count": 1, "rot_progress": 0.0})
	push_effect("hit", 15.0, 13.8, "#ffaa52", "🔥 연쇄 산탄총·화염병·중형 기관단총 근접화력 분대 무장!", 1.35)
	push_letter("positive", "근접 화력 분대!", "연쇄 산탄총(Chain Shotgun)·화염병(Molotov)·중형 기관단총(Heavy SMG) 무장!", "킬박스 근접 방어에 특화된 3연사 산탄총(Chain Shotgun), 화염 지대를 형성하는 화염병(Molotov), 높은 저지력의 중형 기관단총(Heavy SMG)으로 분대를 무장했습니다!")
	push_audio("click")
	return {"ok": true, "message": "연쇄 산탄총·화염병·중형 기관단총 근접 화력(CQB) 분대 무장을 완료했습니다!"}


func throw_molotov_cocktail(target_cell: Vector2i = Vector2i(24, 13)) -> Dictionary:
	var thrower: Dictionary = colonists[1] if colonists.size() > 1 else (colonists[0] if not colonists.is_empty() else {})
	var sx := float(thrower.get("x", 19.5))
	var sy := float(thrower.get("y", 13.5))
	var tx := clampf(float(target_cell.x) + 0.5, 1.5, float(map.width - 1.5))
	var ty := clampf(float(target_cell.y) + 0.5, 1.5, float(map.height - 1.5))
	if not thrower.is_empty():
		thrower["facing"] = _facing_from_vec(Vector2(tx - sx, ty - sy))
	projectiles.append({
		"id": clock.next_id("mol"),
		"kind": "Molotov_Cocktail",
		"is_molotov": true,
		"start_x": sx,
		"start_y": sy,
		"tx": tx,
		"ty": ty,
		"x": sx,
		"y": sy,
		"z": 0.4,
		"progress": 0.0,
		"duration": 0.58,
		"radius": 2.4,
		"damage": 16.0,
	})
	push_effect("hit", sx, sy - 0.2, "#ff8236", "🔥 화염병 투척!", 0.95)
	push_audio("molotov_throw")
	return {"ok": true, "target": [target_cell.x, target_cell.y], "message": "(%d, %d) 지점으로 화염병(Molotov Cocktail)을 투척했습니다!" % [target_cell.x, target_cell.y]}


func spawn_tribal_raid(count: int = 7, origin: Vector2i = Vector2i(26, 13)) -> Dictionary:
	var n := clampi(count, 4, 10)
	var ox := clampi(origin.x, 22, map.width - 4)
	var oy := clampi(origin.y, 4, map.height - 5)
	var archetypes: Array = [
		{"name": "부족 족장 토마호크", "weapon": "MeleeWeapon_Spear", "helm": "tribalheaddress", "body": "hulk", "color": "#b86b3a", "gender": "male"},
		{"name": "부족 대궁수 카이아", "weapon": "Bow_Great", "helm": "warmask", "body": "female", "color": "#945e36", "gender": "female"},
		{"name": "부족 용사 우루크", "weapon": "MeleeWeapon_Ikwa", "helm": "warmask", "body": "male", "color": "#8c4a2e", "gender": "male"},
		{"name": "부족 명사수 나리", "weapon": "Bow_Recurve", "helm": "tribalheaddress", "body": "thin", "color": "#a86e42", "gender": "female"},
		{"name": "부족 창병 바르가", "weapon": "MeleeWeapon_Spear", "helm": "warmask", "body": "hulk", "color": "#7d462b", "gender": "male"},
		{"name": "부족 궁수 타로", "weapon": "Bow_Great", "helm": "", "body": "male", "color": "#9c6438", "gender": "male"},
		{"name": "부족 돌격병 루나", "weapon": "MeleeWeapon_Ikwa", "helm": "warmask", "body": "female", "color": "#b05c34", "gender": "female"},
	]
	var spawned: Array = []
	for i in range(n):
		var spec: Dictionary = archetypes[i % archetypes.size()]
		var gender_s := str(spec["gender"])
		var helm_s := str(spec["helm"])
		var rx := clampf(float(ox + (i % 3)) + 0.5, 2.0, float(map.width - 2.0))
		var ry := clampf(float(oy - 2 + (i % 5)) + 0.5, 2.0, float(map.height - 2.0))
		var ap_list: Array = [{"defName": "Apparel_TribalA", "stuff": "Leather_Plain", "quality": "Normal", "hp": 100.0}]
		if helm_s == "warmask":
			ap_list.append({"defName": "Apparel_WarMask", "stuff": "WoodLog", "quality": "Normal", "hp": 90.0})
		elif helm_s == "tribalheaddress":
			ap_list.append({"defName": "Apparel_TribalHeaddress", "stuff": "Leather_Plain", "quality": "Good", "hp": 95.0})
		var tr := {
			"id": clock.next_id("trb"),
			"name": str(spec["name"]) + ("" if i < archetypes.size() else " #%d" % (i + 1)),
			"race": "Human",
			"hostile": true,
			"is_tribal": true,
			"x": rx,
			"y": ry,
			"facing": "west",
			"traits": [],
			"equipment": {
				"primary": {"defName": str(spec["weapon"]), "stuff": "Steel" if "Melee" in str(spec["weapon"]) else "WoodLog", "quality": "Good", "hp": 110.0},
				"apparel": ap_list,
			},
			"appearance": {
				"gender": gender_s,
				"body_type": str(spec["body"]),
				"head_type": "female_average_normal" if gender_s == "female" else "male_heavyjaw_normal",
				"hair_style": "flowy" if gender_s == "female" else "bravo",
				"hair_color": "#261a14",
				"skin_color": "#d6a47e",
				"apparel_color": str(spec["color"]),
				"apparel_type": "tribala",
				"helmet_type": helm_s,
				"role": "거친 부족민 전사 (TribeRough)",
			},
			"work_priorities": {},
			"drafted": false,
			"sleeping": false,
			"job": null,
			"carry": null,
			"combat_cooldown": 10 + i * 5,
			"attack_target_id": "",
		}
		mind.init_pawn_mind(tr)
		health.init_pawn_health(tr)
		tr["skills"]["Shooting"]["level"] = 8
		tr["skills"]["Melee"]["level"] = 10
		raiders.append(tr)
		spawned.append(tr)
	push_effect("hit", float(ox) + 0.5, float(oy) + 0.5, "#ff9252", "🏹 부족민 대규모 인해전술 습격 (%d명)!" % spawned.size(), 1.45)
	push_letter("threat", "부족민 대습격!", "거친 부족민 대규모 인해전술 습격 (%d명)!" % spawned.size(), "전쟁 가면과 부족 머리장식을 쓴 족장·대궁수·창병·이콰 돌격병 등 %d명의 부족민 전사가 (%d, %d)에서 화강암 방벽을 향해 돌격합니다! 화염병과 연쇄 산탄총으로 저지하세요!" % [spawned.size(), ox, oy])
	push_audio("raid_big")
	return {"ok": true, "count": spawned.size(), "raiders": spawned, "message": "부족민 대규모 인해전술 부대(%d명)가 동쪽에서 돌격합니다!" % spawned.size()}


func step_ticks(count: int) -> void:
	for _i in range(count):
		clock.step_one_tick()
		var prev_hour := clock.hour_of_day()

		for p in colonists:
			ai.step_pawn_job(p, self, 1)
		_step_animals_tick()
		_step_shields_tick()
		_step_defenses_tick()
		_step_projectiles_tick()
		_step_drop_pods_tick()
		_step_combat_tick()
		_step_flecks_tick()

		if clock.is_need_tick():
			for p in colonists:
				var prev_ms: Variant = p.get("mental_state")
				var caps := health.step_health_interval(p, clock, RWorldClock.NEED_INTERVAL)
				mind.step_needs_interval(p, clock, caps, bool(p.get("sleeping", false)), 1.0)
				if prev_ms == null and p.get("mental_state") != null:
					push_letter("warning", "정신 붕괴!", "%s 정신 붕괴" % str(p["name"]), "기분 저하로 %s이(가) %s 상태에 빠졌습니다." % [str(p["name"]), str(p["mental_state"])])
			for r in raiders:
				if not bool(r.get("dead", false)):
					health.step_health_interval(r, clock, RWorldClock.NEED_INTERVAL)
			for pr in prisoners:
				if not bool(pr.get("dead", false)):
					health.step_health_interval(pr, clock, RWorldClock.NEED_INTERVAL)
			for rf in refugees:
				if not bool(rf.get("dead", false)):
					health.step_health_interval(rf, clock, RWorldClock.NEED_INTERVAL)
			ecology.step_fire_interval(map, env, clock, RWorldClock.NEED_INTERVAL)

		if clock.is_skill_decay_tick():
			for p in colonists:
				mind.step_skill_decay(p)

		if clock.is_rare_tick():
			var eff_glow := 0.38 if env.game_condition == "Aurora" else (0.06 if env.game_condition == "Eclipse" else (clock.cur_sky_glow() * 0.48 if env.game_condition == "VolcanicWinter" else (clock.cur_sky_glow() * 0.62 if env.game_condition == "ToxicFallout" else clock.cur_sky_glow())))
			map.update_glow_grid(eff_glow)
			env.step_power_and_fuel(map, clock, RWorldClock.TICK_RARE_INTERVAL)
			env.step_temperature_rare(map, clock)
			ecology.step_rotting_rare(map)
			ecology.step_weather_rare(map, clock)
			_step_social_interactions_rare()
			_apply_psychic_emanator_aura()
			if env.game_condition in ["Aurora", "PsychicDroneHigh"]:
				_apply_aurora_or_drone_thoughts()
			_step_toxic_fallout_rare()
			_step_defoliator_rare()
			_step_extreme_temp_rare()
			for ba in animals:
				if not bool(ba.get("dead", false)) and str(ba.get("species", "")) == "Boomalope":
					ba["chemfuel_fullness"] = minf(1.0, float(ba.get("chemfuel_fullness", 0.4)) + 0.08)
			if auto_cook_enabled:
				_sync_auto_cook_bill()
			if ship_reactor_state == "charging":
				ship_charge_progress = minf(1.0, ship_charge_progress + 0.14)
				if ship_charge_progress >= 1.0:
					ship_reactor_state = "ready"
					push_letter("positive", "발사 준비!", "우주선 반응로 충전 완료!", "우주선 반응로가 100% 가동되었습니다. 목표 탭에서 탈출 우주선을 발사하세요!")
					push_audio("trader")
			for cv in story.caravans:
				if not bool(cv.get("arrived", false)):
					var step_p := 0.24 if bool(cv.get("isTransportPod", false)) else 0.08
					cv["progress"] = minf(1.0, float(cv.get("progress", 0.0)) + step_p)
					if float(cv["progress"]) >= 1.0:
						cv["arrived"] = true
						push_letter("positive", "도착 완료", "월드 이동 도착 완료", "%s에 파견한 %s이(가) 무사히 도착했습니다." % [str(cv.get("destName", "정착지")), "수송 포드" if bool(cv.get("isTransportPod", false)) else "상단"])
			for b_val in map.buildings.values():
				if str(b_val.get("defName", "")) == "FermentingBarrel":
					b_val["ferment_progress"] = minf(1.0, float(b_val.get("ferment_progress", 0.5)) + 0.04)

		if clock.is_long_tick():
			ecology.step_plants_long(map, clock)
			var ev := story.step_storyteller_long(map, colonists, clock)
			if str(ev.get("incident", "")) == "RaidEnemy":
				if float(ev.get("threatPoints", 60.0)) >= 180.0 and clock.randf() < 0.35:
					spawn_mechanoid_raid(float(ev.get("threatPoints", 200.0)))
				else:
					spawn_raid(float(ev.get("threatPoints", 60.0)))
			elif str(ev.get("incident", "")) == "TraderCaravanArrival":
				push_letter("positive", "교역 상단", "외지인 상단 도착", "외지인 원자재 상단과 짐꾼 머팔로가 정착지에 도착했습니다.")
				push_audio("trader")

		if clock.hour_of_day() == 0 and prev_hour != 0:
			for p in colonists:
				mind.reset_daily_skill_saturation(p)


func _step_projectiles_tick() -> void:
	if projectiles.is_empty():
		return
	var dt := 1.0 / float(RWorldClock.TICKS_PER_REAL_SECOND)
	for i in range(projectiles.size() - 1, -1, -1):
		var pr: Dictionary = projectiles[i]
		var dur := maxf(float(pr.get("duration", 1.15)), 0.1)
		var prog := float(pr.get("progress", 0.0)) + dt / dur
		pr["progress"] = prog
		pr["x"] = lerpf(float(pr["start_x"]), float(pr["tx"]), clampf(prog, 0.0, 1.0))
		pr["y"] = lerpf(float(pr["start_y"]), float(pr["ty"]), clampf(prog, 0.0, 1.0))
		var is_rkt := bool(pr.get("is_rocket", false))
		var is_orb_sh := bool(pr.get("is_orbital_shell", false))
		if is_rkt:
			pr["z"] = 0.35 + sin(clampf(prog, 0.0, 1.0) * PI) * 0.55
		elif is_orb_sh:
			pr["z"] = lerpf(6.5, 0.0, clampf(prog, 0.0, 1.0))
		else:
			pr["z"] = 4.0 * clampf(prog, 0.0, 1.0) * (1.0 - clampf(prog, 0.0, 1.0)) * 4.5
		if prog >= 1.0:
			var impact := Vector2(float(pr["tx"]), float(pr["ty"]))
			var p_kind := str(pr.get("kind", "Shell_HighExplosive"))
			if p_kind == "Shell_EMP":
				detonate_emp_blast(impact, float(pr.get("radius", 4.5)))
				projectiles.remove_at(i)
				continue
			var blocked_by_dome := false
			if not is_rkt:
				for bi_s in map.buildings.keys():
					var bs: Dictionary = map.buildings[bi_s]
					if str(bs.get("defName", "")) == "ShieldGeneratorMortar" and int(bs.get("emp_disabled_ticks", 0)) <= 0:
						var d_center := Vector2(map.cell_from_idx(int(bi_s))) + Vector2(0.5, 0.5)
						if impact.distance_to(d_center) <= float(bs.get("shield_radius", 4.6)):
							blocked_by_dome = true
							push_effect("explosion", impact.x, impact.y, "#7ce8ff", "방어막 요격!", 0.95, 0.0, 0.0, 1.6)
							push_audio("shield_absorb")
							break
			if not blocked_by_dome:
				if p_kind == "Shell_AntigrainWarhead":
					detonate_antigrain_warhead(impact, float(pr.get("radius", 6.2)))
				elif p_kind == "Shell_Incendiary" or p_kind == "Molotov_Cocktail":
					detonate_incendiary_blast(impact, float(pr.get("radius", 2.6 if p_kind == "Molotov_Cocktail" else 3.4)))
				else:
					detonate_explosion(impact, float(pr.get("radius", 3.4)), float(pr.get("damage", 56.0)))
				if is_rkt:
					push_audio("rocket_explode")
				if psychic_ship_cell.size() >= 2 and impact.distance_to(Vector2(float(psychic_ship_cell[0]) + 0.5, float(psychic_ship_cell[1]) + 0.5)) <= 3.6:
					destroy_crashed_ship_part()
				if defoliator_ship_cell.size() >= 2 and impact.distance_to(Vector2(float(defoliator_ship_cell[0]) + 0.5, float(defoliator_ship_cell[1]) + 0.5)) <= 3.8:
					destroy_defoliator_ship_part()
			projectiles.remove_at(i)


func _step_drop_pods_tick() -> void:
	if drop_pods.is_empty():
		return
	var dt := 1.0 / float(RWorldClock.TICKS_PER_REAL_SECOND)
	for i in range(drop_pods.size() - 1, -1, -1):
		var pod: Dictionary = drop_pods[i]
		if bool(pod.get("ascending", false)):
			pod["z"] = float(pod.get("z", 0.0)) + dt * 11.5
			if float(pod["z"]) >= 11.0:
				drop_pods.remove_at(i)
		else:
			pod["z"] = float(pod.get("z", 6.0)) - dt * 9.5
			if float(pod["z"]) <= 0.0:
				var cell := Vector2i(int(floor(float(pod["x"]))), int(floor(float(pod["y"]))))
				if bool(pod.get("is_raid_pod", false)):
					map.add_filth(cell, "rubble")
					_spawn_raider_from_pod(float(pod["x"]), float(pod["y"]), pod.get("raid_spec", {}))
					push_effect("explosion", float(pod["x"]), float(pod["y"]), "#ff7252", "강하 습격병 투입!", 0.95, 0.0, 0.0, 1.4)
					push_audio("pod_open")
					drop_pods.remove_at(i)
					continue
				if bool(pod.get("is_ally_pod", false)):
					map.add_filth(cell, "rubble")
					_spawn_ally_from_pod(float(pod["x"]), float(pod["y"]), pod.get("ally_spec", {}))
					push_effect("mech_serum", float(pod["x"]), float(pod["y"]), "#68f2c8", "★ 동맹 특공대 강하!", 1.15, 0.0, 0.0, 1.5)
					push_audio("pod_open")
					drop_pods.remove_at(i)
					continue
				if bool(pod.get("is_meteorite", false)):
					_impact_meteorite_crater(cell, str(pod.get("ore_def", "MineableSilver")))
					drop_pods.remove_at(i)
					continue
				if bool(pod.get("is_ship_chunk", false)):
					_impact_ship_chunks(cell)
					drop_pods.remove_at(i)
					continue
				for cg in pod.get("cargo", []):
					if cg is Dictionary:
						map.add_item_at(cell, {"id": clock.next_id("itm"), "defName": str(cg.get("defName", "Steel")), "count": int(cg.get("count", 1)), "rot_progress": 0.0})
				push_effect("hit", float(pod["x"]), float(pod["y"]), "#9be8ff", "보급 투하!", 0.9)
				push_audio("pod_open")
				drop_pods.remove_at(i)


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


func _step_social_interactions_rare() -> void:
	if colonists.size() < 2:
		return
	for i in range(colonists.size()):
		var a: Dictionary = colonists[i]
		if bool(a.get("dead", false)) or bool(a.get("sleeping", false)):
			continue
		for j in range(i + 1, colonists.size()):
			var b: Dictionary = colonists[j]
			if bool(b.get("dead", false)) or bool(b.get("sleeping", false)):
				continue
			var d := Vector2(float(a["x"]), float(a["y"])).distance_to(Vector2(float(b["x"]), float(b["y"])))
			if d <= 4.5 and clock.randf() < 0.35:
				var rel := get_social_relation(str(a["id"]), str(b["id"]))
				var cur_op := int(rel.get("opinion", 20))
				var cur_lbl := str(rel.get("relation", "동료"))
				var is_love := ("연인" in cur_lbl or "배우자" in cur_lbl)
				var next_op := clampi(cur_op + (4 if is_love else 3), -100, 100)
				if next_op >= 60 and cur_lbl == "동료":
					cur_lbl = "단짝 친구"
				set_social_relation(str(a["id"]), str(b["id"]), next_op, cur_lbl)
				var mote_icon := "heart" if is_love else ("deeptalk" if clock.randf() < 0.5 else "chitchat")
				a["social_mote"] = {"icon": mote_icon, "expires": clock.ticks_game + 320}
				mind.learn_skill(a, "Social", 35.0)
				mind.learn_skill(b, "Social", 35.0)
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
					a["combat_cooldown"] = 80
					var sp_info: Dictionary = ANIMAL_SPECIES.get(str(a.get("species", "Deer")), {})
					var bite_dmg := float(sp_info.get("damage", 9.0))
					var bite_ap := 0.24 if bite_dmg >= 14.0 else 0.10
					var dmg_res := health.apply_damage_to_pawn(tgt, bite_dmg, "Bite" if bite_dmg >= 14.0 else "Scratch", bite_ap, clock)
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
		elif bool(a.get("tamed", false)) and bool(a.get("trained_guard", false)) and not raiders.is_empty():
			var apos_g := Vector2(float(a["x"]), float(a["y"]))
			var foe := _nearest_standing(apos_g, raiders)
			if not foe.is_empty():
				var fpos := Vector2(float(foe["x"]), float(foe["y"]))
				var df := apos_g.distance_to(fpos)
				if df <= 18.0:
					a["facing"] = _facing_from_vec(fpos - apos_g)
					if df <= 1.65 and int(a["combat_cooldown"]) <= 0:
						a["combat_cooldown"] = 56
						var sp_g := str(a.get("species", "Warg"))
						var g_dmg := 24.0 if sp_g == "Bear_Grizzly" else 18.0
						var g_res := _apply_damage_with_mech_armor(foe, g_dmg, "Bite", 0.36)
						var g_app := float(g_res.get("applied", 0.0))
						if g_app > 0.0:
							map.add_filth(Vector2i(int(floor(fpos.x)), int(floor(fpos.y))), "rubble" if bool(foe.get("is_mechanoid", false)) else "blood")
							push_effect("hit", fpos.x, fpos.y, "#8cf5b0", "%s -%d!" % ["전투곰" if sp_g == "Bear_Grizzly" else "전투워그", int(round(g_app))], 0.85)
							push_audio("bear_roar" if sp_g == "Bear_Grizzly" else "warg_roar")
					elif df > 1.65:
						var dir_g := (fpos - apos_g) / df
						var step_g := float(a.get("speed", 4.8)) * 0.85 / float(RWorldClock.TICKS_PER_REAL_SECOND)
						var nxg := apos_g.x + dir_g.x * step_g
						var nyg := apos_g.y + dir_g.y * step_g
						if map.is_passable(Vector2i(int(floor(nxg)), int(floor(nyg))), false):
							a["x"] = nxg
							a["y"] = nyg
					continue

		var path: Array = a.get("path", [])
		if bool(a.get("voracious_trees", false)) and not bool(a.get("tamed", false)):
			var acell := Vector2i(int(floor(float(a["x"]))), int(floor(float(a["y"]))))
			var ate_tree := false
			for d8 in [Vector2i.ZERO, Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]:
				var tc_b: Vector2i = acell + d8
				if map.in_bounds(tc_b):
					var tci_b := map.idx(tc_b)
					if map.plants.has(tci_b) and "Tree" in str(map.plants[tci_b].get("defName", "")):
						if int(a["combat_cooldown"]) <= 0:
							a["combat_cooldown"] = 60
							map.plants.erase(tci_b)
							map.add_item_at(tc_b, {"id": clock.next_id("itm"), "defName": "WoodLog", "count": 4, "rot_progress": 0.0})
							push_effect("hit", float(tc_b.x) + 0.5, float(tc_b.y) + 0.3, "#deb478", "참나무 갉아먹음!", 0.85)
						ate_tree = true
						break
			if ate_tree:
				continue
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
					dest.x = clampi(dest.x, 8, 19)
					dest.y = clampi(dest.y, 14, 19)
				if map.is_passable(dest, false):
					a["path"] = map.find_path(start, dest, false, false, true)


func _step_shields_tick() -> void:
	for i_sm in range(smoke_clouds.size() - 1, -1, -1):
		var sc_d: Dictionary = smoke_clouds[i_sm]
		sc_d["ticks_left"] = int(sc_d.get("ticks_left", 0)) - 1
		if int(sc_d["ticks_left"]) <= 0:
			smoke_clouds.remove_at(i_sm)
	if not map.fire_grid.is_empty():
		for p_ff in colonists:
			if not bool(p_ff.get("dead", false)) and bool(p_ff.get("firefoam_pack_ready", false)):
				var ppos_f := Vector2(float(p_ff["x"]), float(p_ff["y"]))
				for fci_p in map.fire_grid.keys():
					if (Vector2(map.cell_from_idx(int(fci_p))) + Vector2(0.5, 0.5)).distance_to(ppos_f) <= 2.7:
						pop_firefoam_pack(str(p_ff["id"]))
						break
	for grp in [colonists, raiders]:
		for p in grp:
			if bool(p.get("dead", false)):
				continue
			if not bool(p.get("smokepop_ready", false)) and int(p.get("smokepop_recharge_ticks", 0)) > 0:
				p["smokepop_recharge_ticks"] = int(p["smokepop_recharge_ticks"]) - 1
				if int(p["smokepop_recharge_ticks"]) <= 0:
					p["smokepop_ready"] = true
			var smax := float(p.get("shield_max", 0.0))
			if smax <= 0.0:
				continue
			var scur := float(p.get("shield_energy", 0.0))
			if scur > 0.0:
				p["shield_energy"] = minf(smax, scur + 0.0015)
			else:
				var rt := int(p.get("shield_recharge_ticks", 0)) - 1
				p["shield_recharge_ticks"] = maxi(0, rt)
				if rt <= 0:
					p["shield_energy"] = smax * 0.5
					push_audio("shield_reset")


func _step_toxic_fallout_rare() -> void:
	if env.game_condition != "ToxicFallout":
		for p in colonists:
			if not bool(p.get("dead", false)) and health._get_hediff_severity(p, "ToxicBuildup") > 0.0:
				health._adjust_hediff(p, "ToxicBuildup", -0.02)
		return
	for grp in [colonists, raiders]:
		for p in grp:
			if bool(p.get("dead", false)):
				continue
			var pc := Vector2i(int(floor(float(p["x"]))), int(floor(float(p["y"]))))
			if map.in_bounds(pc) and map.is_roofed(pc):
				if health._get_hediff_severity(p, "ToxicBuildup") > 0.0:
					health._adjust_hediff(p, "ToxicBuildup", -0.015)
			else:
				health._adjust_hediff(p, "ToxicBuildup", 0.04)
	for a in animals:
		if bool(a.get("dead", false)) or str(a.get("species", "")) == "Thrumbo":
			continue
		var ac := Vector2i(int(floor(float(a["x"]))), int(floor(float(a["y"]))))
		if map.in_bounds(ac) and not map.is_roofed(ac):
			a["hp"] = maxf(1.0, float(a.get("hp", 30.0)) - 2.0)


func _step_extreme_temp_rare() -> void:
	for p in colonists:
		if bool(p.get("dead", false)):
			continue
		var pc := Vector2i(int(floor(float(p["x"]))), int(floor(float(p["y"]))))
		var cell_t := map.temp_grid[map.idx(pc)] if map.in_bounds(pc) else env.outdoor_temp
		if cell_t > 34.0:
			health._adjust_hediff(p, "Heatstroke", 0.045)
		elif health._get_hediff_severity(p, "Heatstroke") > 0.0:
			health._adjust_hediff(p, "Heatstroke", -0.035)
		if cell_t < -8.0:
			health._adjust_hediff(p, "Hypothermia", 0.04)
		elif health._get_hediff_severity(p, "Hypothermia") > 0.0:
			health._adjust_hediff(p, "Hypothermia", -0.035)
	if env.game_condition == "ColdSnap":
		var frost_kill: Array[int] = []
		for pi in map.plants.keys():
			var pcell := map.cell_from_idx(int(pi))
			if not map.is_roofed(pcell) and map.temp_grid[int(pi)] < -2.0 and not ("Tree" in str(map.plants[pi].get("defName", ""))):
				frost_kill.append(int(pi))
		for fk in frost_kill:
			map.plants.erase(fk)


func _step_defenses_tick() -> void:
	var sprung_traps: Array[int] = []
	var sprung_ieds: Array = []
	var popped_foam_cells: Array[Vector2i] = []
	for bi in map.buildings.keys():
		var b: Dictionary = map.buildings[bi]
		var dn := str(b.get("defName", ""))
		if dn.begins_with("TrapIED_") and bool(b.get("armed", true)):
			var ic := map.cell_from_idx(int(bi))
			var ipos := Vector2(ic) + Vector2(0.5, 0.5)
			for r_ied in raiders:
				if bool(r_ied.get("dead", false)) or bool(r_ied.get("downed", false)):
					continue
				if Vector2(float(r_ied["x"]), float(r_ied["y"])).distance_to(ipos) <= 1.25:
					sprung_ieds.append({"bi": int(bi), "cell": ic, "pos": ipos, "def": dn})
					break
		elif dn == "FirefoamPopper" and bool(b.get("armed", true)):
			var fpc := map.cell_from_idx(int(bi))
			var fp_pos := Vector2(fpc) + Vector2(0.5, 0.5)
			for fci in map.fire_grid.keys():
				if (Vector2(map.cell_from_idx(int(fci))) + Vector2(0.5, 0.5)).distance_to(fp_pos) <= 3.4:
					popped_foam_cells.append(fpc)
					break
		elif dn == "TrapSpike" and bool(b.get("armed", true)):
			var tc := map.cell_from_idx(int(bi))
			var tpos := Vector2(tc) + Vector2(0.5, 0.5)
			for r in raiders:
				if bool(r.get("dead", false)) or bool(r.get("downed", false)):
					continue
				if Vector2(float(r["x"]), float(r["y"])).distance_to(tpos) <= 0.68:
					var res := _apply_damage_with_mech_armor(r, 42.0, "Stab", 0.25)
					var dmg := float(res.get("applied", 0.0))
					map.add_filth(tc, "rubble" if bool(r.get("is_mechanoid", false)) else "blood")
					push_effect("hit", float(r["x"]), float(r["y"]), "#ff7b5c", "함정! -%d" % int(round(dmg)), 1.0)
					push_audio("trap")
					sprung_traps.append(int(bi))
					break
		elif dn in ["Turret_MiniTurret", "Turret_Autocannon", "Turret_Sniper"] and bool(b.get("powered", false)):
			b["burst_cooldown"] = maxi(0, int(b.get("burst_cooldown", 0)) - 1)
			var is_auto := (dn == "Turret_Autocannon")
			var is_sniper := (dn == "Turret_Sniper")
			var max_rng := 30.0 if is_sniper else (23.0 if is_auto else 15.5)
			var tc := map.cell_from_idx(int(bi))
			var tpos := Vector2(tc) + Vector2(0.5, 0.5)
			var tgt := _nearest_standing(tpos, raiders)
			if tgt.is_empty():
				for a in animals:
					if not bool(a.get("dead", false)) and bool(a.get("manhunter", false)):
						if tpos.distance_to(Vector2(float(a["x"]), float(a["y"]))) <= max_rng:
							tgt = a
							break
			if not tgt.is_empty():
				var gpos := Vector2(float(tgt["x"]), float(tgt["y"]))
				var dist := tpos.distance_to(gpos)
				if dist <= max_rng and not is_line_obscured_by_smoke(tpos, gpos):
					b["aim_angle"] = (gpos - tpos).angle()
					if int(b["burst_cooldown"]) <= 0:
						b["burst_cooldown"] = 68 if is_sniper else (26 if is_auto else 48)
						var tr_col := "#ffcf5c" if is_sniper else ("#ff9c54" if is_auto else "#ffe47a")
						push_effect("shot", tpos.x, tpos.y - 0.1, tr_col, "", 0.34, gpos.x, gpos.y - 0.1)
						push_audio("autocannon" if (is_auto or is_sniper) else "turret_shot")
						var cover := health.compute_cover_block_chance(tc, Vector2i(int(floor(gpos.x)), int(floor(gpos.y))), map)
						var base_acc := 0.88 if is_sniper else (0.76 - dist * 0.015)
						var hit_p := clampf(base_acc * (1.0 - cover * (0.4 if is_sniper else 1.0)), 0.18, 0.94)
						var raw_dmg := 48.0 if is_sniper else (26.0 if is_auto else 11.0)
						var pen := 0.75 if is_sniper else (0.34 if is_auto else 0.16)
						if clock.randf() <= hit_p:
							if tgt.has("species"):
								damage_animal(tgt, raw_dmg)
							else:
								var dres := _apply_damage_with_mech_armor(tgt, raw_dmg, "Bullet", pen)
								var app := float(dres.get("applied", 0.0))
								if app > 0.0:
									map.add_filth(Vector2i(int(floor(gpos.x)), int(floor(gpos.y))), "rubble" if bool(tgt.get("is_mechanoid", false)) else "blood")
									var tag_s := "슬러그" if is_sniper else ("오토캐논" if is_auto else "포탑")
									push_effect("hit", gpos.x, gpos.y, "#ff844c", "%s -%d" % [tag_s, int(round(app))], 0.85)
									if bool(dres.get("killed", false)) and bool(tgt.get("is_mechanoid", false)):
										_drop_mech_salvage(tgt)
								else:
									push_effect("hit", gpos.x, gpos.y, "#9cc9e8", "방어!", 0.65)
						else:
							push_effect("hit", gpos.x + (clock.randf() - 0.5) * 0.4, gpos.y, "#b8c0b4", "빗나감", 0.45)
		elif dn in ["ShieldGeneratorMortar", "ShieldGeneratorBullets"]:
			if int(b.get("emp_disabled_ticks", 0)) > 0:
				b["emp_disabled_ticks"] = int(b["emp_disabled_ticks"]) - 1
		elif dn == "Turret_RocketswarmLauncher" and bool(b.get("powered", false)) and bool(b.get("loaded", false)) and env.game_condition != "SolarFlare":
			var rtc := map.cell_from_idx(int(bi))
			var rtpos := Vector2(rtc) + Vector2(0.5, 0.5)
			var in_rng_targets: Array = []
			for r_sw in raiders:
				if not bool(r_sw.get("dead", false)) and not bool(r_sw.get("downed", false)):
					var d_sw := rtpos.distance_to(Vector2(float(r_sw["x"]), float(r_sw["y"])))
					if d_sw >= 3.5 and d_sw <= 24.0:
						in_rng_targets.append(r_sw)
			if not in_rng_targets.is_empty():
				var lead_p: Dictionary = in_rng_targets[0]
				var lpos := Vector2(float(lead_p["x"]), float(lead_p["y"]))
				b["aim_angle"] = (lpos - rtpos).angle()
				if in_rng_targets.size() >= 2:
					b["loaded"] = false
					var sw_offs: Array[Vector2] = [Vector2.ZERO, Vector2(-1.2, -0.9), Vector2(1.2, 0.8), Vector2(-0.9, 1.1), Vector2(1.1, -1.0)]
					for sw_i in range(sw_offs.size()):
						var swo: Vector2 = sw_offs[sw_i]
						projectiles.append({
							"id": clock.next_id("swm"),
							"kind": "Rocket_Swarm",
							"is_rocket": true,
							"start_x": rtpos.x,
							"start_y": rtpos.y,
							"tx": clampf(lpos.x + swo.x, 1.5, float(map.width - 1.5)),
							"ty": clampf(lpos.y + swo.y, 1.5, float(map.height - 1.5)),
							"x": rtpos.x,
							"y": rtpos.y,
							"z": 0.35,
							"progress": 0.0,
							"duration": 0.48 + float(sw_i) * 0.06,
							"radius": 2.6,
							"damage": 50.0,
						})
					push_effect("hit", rtpos.x, rtpos.y - 0.2, "#ff8c42", "🚀 스웜 포탑 자동 포화!", 1.0)
					push_audio("rocket_launch")
		elif dn in ["Turret_AutoMiniTurret", "Turret_AutoChargeBlaster"] and bool(b.get("hostile_mech", false)) and env.game_condition != "SolarFlare":
			if int(b.get("emp_stun_ticks", 0)) > 0:
				b["emp_stun_ticks"] = int(b["emp_stun_ticks"]) - 1
				continue
			b["burst_cooldown"] = maxi(0, int(b.get("burst_cooldown", 0)) - 1)
			var is_big_mech_t := (dn == "Turret_AutoChargeBlaster")
			var mtc := map.cell_from_idx(int(bi))
			var mtpos := Vector2(mtc) + Vector2(0.5, 0.5)
			var mtgt := _nearest_standing(mtpos, colonists)
			if not mtgt.is_empty():
				var cpos_m := Vector2(float(mtgt["x"]), float(mtgt["y"]))
				var mdist := mtpos.distance_to(cpos_m)
				var mrng := 22.5 if is_big_mech_t else 16.5
				if mdist <= mrng and not is_line_obscured_by_smoke(mtpos, cpos_m):
					b["aim_angle"] = (cpos_m - mtpos).angle()
					if int(b["burst_cooldown"]) <= 0:
						b["burst_cooldown"] = 38 if is_big_mech_t else 46
						push_effect("shot", mtpos.x, mtpos.y - 0.1, "#5ce8ff" if is_big_mech_t else "#ff6858", "", 0.36, cpos_m.x, cpos_m.y - 0.1)
						push_audio("charge_shot")
						var m_raw := 18.0 if is_big_mech_t else 12.0
						var m_ap := 0.32 if is_big_mech_t else 0.22
						if clock.randf() <= (0.68 if is_big_mech_t else 0.62):
							if not _try_absorb_ranged_with_shield(mtgt, m_raw):
								var mdres := _apply_damage_with_mech_armor(mtgt, m_raw, "Bullet", m_ap)
								if float(mdres.get("applied", 0.0)) > 0.0:
									push_effect("hit", cpos_m.x, cpos_m.y, "#ff6b58", "-%d" % int(round(float(mdres["applied"]))), 0.75)
		elif dn == "Turret_Mortar":
			b["reload_cooldown"] = maxi(0, int(b.get("reload_cooldown", 0)) - 1)
			if bool(b.get("hostile_siege", false)) and int(b.get("siege_shells", 0)) > 0 and int(b["reload_cooldown"]) <= 0:
				var sm_c := map.cell_from_idx(int(bi))
				var sm_pos := Vector2(sm_c) + Vector2(0.5, 0.5)
				var manned := false
				for r_crew in raiders:
					if not bool(r_crew.get("dead", false)) and not bool(r_crew.get("downed", false)):
						if sm_pos.distance_to(Vector2(float(r_crew["x"]), float(r_crew["y"]))) <= 5.5:
							manned = true
							break
				if manned:
					b["siege_shells"] = int(b["siege_shells"]) - 1
					b["reload_cooldown"] = 210
					var aim_tx := clampf(19.5 + (clock.randf() - 0.5) * 2.4, 2.0, float(map.width - 3))
					var aim_ty := clampf(13.5 + (clock.randf() - 0.5) * 2.4, 2.0, float(map.height - 3))
					b["aim_angle"] = (Vector2(aim_tx, aim_ty) - sm_pos).angle()
					projectiles.append({
						"id": clock.next_id("shl"),
						"kind": "Shell_HighExplosive",
						"hostile_shell": true,
						"start_x": sm_pos.x,
						"start_y": sm_pos.y,
						"tx": aim_tx,
						"ty": aim_ty,
						"x": sm_pos.x,
						"y": sm_pos.y,
						"z": 0.2,
						"progress": 0.0,
						"duration": 1.20,
						"radius": 2.8,
						"damage": 34.0,
					})
					push_effect("hit", sm_pos.x, sm_pos.y, "#ff8852", "적 공성 박격포 발사!", 0.85)
					push_audio("mortar")

	for bi in sprung_traps:
		var tc := map.cell_from_idx(bi)
		map.buildings.erase(bi)
		production.place_blueprint(map, tc, "TrapSpike", "Steel")
	for ied_info in sprung_ieds:
		var ied_d: Dictionary = ied_info
		var ibi := int(ied_d["bi"])
		var icell: Vector2i = ied_d["cell"]
		var ipos_v: Vector2 = ied_d["pos"]
		var idn := str(ied_d["def"])
		map.buildings.erase(ibi)
		if idn == "TrapIED_AntigrainWarhead":
			detonate_antigrain_warhead(ipos_v, 6.2)
		elif idn == "TrapIED_EMP":
			detonate_emp_blast(ipos_v, 4.8)
		elif idn == "TrapIED_Incendiary":
			detonate_incendiary_blast(ipos_v, 3.5)
		else:
			detonate_explosion(ipos_v, 3.6, 78.0)
		production.place_blueprint(map, icell, idn, "Steel")
	for fpc in popped_foam_cells:
		trigger_firefoam_popper(fpc)


func _step_combat_tick() -> void:
	var dt := 1.0 / float(RWorldClock.TICKS_PER_REAL_SECOND)
	for i in range(effects.size() - 1, -1, -1):
		var ef: Dictionary = effects[i]
		ef["age"] = float(ef.get("age", 0.0)) + dt
		if float(ef["age"]) >= float(ef.get("life", 0.75)):
			effects.remove_at(i)

	if raiders.is_empty():
		return

	for r in raiders:
		if bool(r.get("dead", false)) or bool(r.get("downed", false)):
			continue
		if int(r.get("emp_stun_ticks", 0)) > 0:
			r["emp_stun_ticks"] = int(r["emp_stun_ticks"]) - 1
			r["job"] = null
			continue
		r["combat_cooldown"] = maxi(0, int(r.get("combat_cooldown", 0)) - 1)
		var rpos := Vector2(float(r["x"]), float(r["y"]))
		if bool(r.get("is_breacher", false)) and not bool(r.get("berserk_hostile", false)):
			var breach_w := _find_breach_wall_target(rpos)
			if breach_w.x >= 0:
				var wd := rpos.distance_to(Vector2(breach_w) + Vector2(0.5, 0.5))
				if wd <= 11.5:
					r["job"] = null
					if int(r["combat_cooldown"]) <= 0:
						_perform_breach_attack(r, breach_w)
					continue
		var target: Dictionary = {}
		if bool(r.get("berserk_hostile", false)):
			for other_r in raiders:
				if str(other_r.get("id", "")) != str(r.get("id", "")) and not bool(other_r.get("dead", false)) and not bool(other_r.get("downed", false)):
					target = other_r
					break
		if target.is_empty():
			target = _nearest_standing(rpos, colonists)
			if not allies.is_empty():
				var near_ally := _nearest_standing(rpos, allies)
				if not near_ally.is_empty():
					if target.is_empty() or rpos.distance_to(Vector2(float(near_ally["x"]), float(near_ally["y"]))) < rpos.distance_to(Vector2(float(target["x"]), float(target["y"]))):
						target = near_ally
		if target.is_empty():
			continue
		var wdef := _primary_weapon_def(r)
		var ws: Dictionary = WEAPON_STATS.get(wdef, WEAPON_STATS["Gun_Autopistol"])
		var tpos := Vector2(float(target["x"]), float(target["y"]))
		var dist := rpos.distance_to(tpos)
		if dist <= float(ws["range"]):
			r["job"] = null
			r["facing"] = _facing_from_vec(tpos - rpos)
			if int(r["combat_cooldown"]) <= 0:
				_perform_attack(r, target, wdef, ws)
		elif not (bool(r.get("siege_guard", false)) and _has_active_siege_mortar()):
			_move_raider_toward(r, Vector2i(int(floor(tpos.x)), int(floor(tpos.y))))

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
		elif bool(ws.get("melee", false)) and bool(c.get("melee_charge", false)) and dist <= 12.0:
			c["facing"] = _facing_from_vec(tpos - cpos)
			var dir_mc := (tpos - cpos) / maxf(dist, 0.01)
			var step_mc := 5.2 / float(RWorldClock.TICKS_PER_REAL_SECOND)
			var nx_m := cpos.x + dir_mc.x * step_mc
			var ny_m := cpos.y + dir_mc.y * step_mc
			if map.is_passable(Vector2i(int(floor(nx_m)), int(floor(ny_m))), true):
				c["x"] = nx_m
				c["y"] = ny_m

	if not allies.is_empty():
		for al in allies:
			if bool(al.get("dead", false)) or bool(al.get("downed", false)):
				continue
			al["combat_cooldown"] = maxi(0, int(al.get("combat_cooldown", 0)) - 1)
			var apos_a := Vector2(float(al["x"]), float(al["y"]))
			var atgt := _nearest_standing(apos_a, raiders)
			if atgt.is_empty():
				continue
			var awdef := _primary_weapon_def(al)
			var aws: Dictionary = WEAPON_STATS.get(awdef, WEAPON_STATS["Gun_ChargeRifle"])
			var atpos := Vector2(float(atgt["x"]), float(atgt["y"]))
			var adist := apos_a.distance_to(atpos)
			if adist <= float(aws["range"]):
				al["facing"] = _facing_from_vec(atpos - apos_a)
				if int(al["combat_cooldown"]) <= 0:
					_perform_attack(al, atgt, awdef, aws)
			else:
				var adir := (atpos - apos_a) / maxf(adist, 0.01)
				var astep := 4.4 / float(RWorldClock.TICKS_PER_REAL_SECOND)
				var anx := apos_a.x + adir.x * astep
				var any_y := apos_a.y + adir.y * astep
				if map.is_passable(Vector2i(int(floor(anx)), int(floor(any_y))), true):
					al["x"] = anx
					al["y"] = any_y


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
	var base_spd := float(raider.get("mech_speed", stats.get_pawn_stat(raider, "MoveSpeed", caps))) if bool(raider.get("is_mechanoid", false)) else stats.get_pawn_stat(raider, "MoveSpeed", caps)
	var move_speed := maxf(base_spd * 0.78, 0.5)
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
	var base_cd := int(ws.get("cooldown", 75))
	if str(attacker.get("inspiration", "")) == "Frenzy_Shoot":
		base_cd = maxi(15, int(base_cd / 2))
	attacker["combat_cooldown"] = base_cd
	var ax := float(attacker["x"])
	var ay := float(attacker["y"])
	var tx := float(target["x"])
	var ty := float(target["y"])
	var is_melee := bool(ws.get("melee", false))
	var hit_chance := 0.75
	if not is_melee:
		if weapon_def == "Gun_SmokeLauncher":
			push_effect("shot", ax, ay - 0.1, "#dce4ea", "", 0.35, tx, ty - 0.1)
			pop_smoke_cloud(Vector2(tx, ty), 3.6, 720)
			return
		if bool(ws.get("incendiary_burst", false)):
			push_effect("shot", ax, ay - 0.1, "#ff7830", "", 0.42, tx, ty - 0.1)
			detonate_incendiary_blast(Vector2(tx, ty), 2.5)
			if bool(target.get("firefoam_pack_ready", false)):
				pop_firefoam_pack(str(target.get("id", "")))
			return
		if bool(ws.get("molotov_throw", false)):
			throw_molotov_cocktail(Vector2i(int(floor(tx)), int(floor(ty))))
			return
		var t_cell := Vector2i(int(floor(tx)), int(floor(ty)))
		var report := health.compute_shot_report(attacker, t_cell, weapon_def, map, ecology.weather_accuracy_multiplier(), 1.0, bool(target.get("downed", false)))
		hit_chance = float(report["totalHitChance"])
		if bool(ws.get("sniper_shot", false)):
			hit_chance = clampf(hit_chance + 0.22, 0.28, 0.96)
		if is_line_obscured_by_smoke(Vector2(ax, ay), Vector2(tx, ty)):
			hit_chance *= 0.30
		var tracer_col := str(ws.get("tracer", "#ff9472" if bool(attacker.get("hostile", false)) else "#f8e29b"))
		if bool(ws.get("minigun_volley", false)):
			for mv_i in range(6):
				var spread_y := (float(mv_i) - 2.5) * 0.24
				var spread_x := ((mv_i % 2) - 0.5) * 0.22
				push_effect("shot", ax, ay - 0.1, "#ffd966" if (mv_i % 2 == 0) else "#ffb84d", "", 0.42, tx + spread_x, ty + spread_y)
			push_audio("shot_minigun")
			var opp_grp: Array = colonists if bool(attacker.get("hostile", false)) else raiders
			for opp_p in opp_grp:
				if opp_p == target or bool(opp_p.get("dead", false)):
					continue
				var opos := Vector2(float(opp_p["x"]), float(opp_p["y"]))
				if opos.distance_to(Vector2(tx, ty)) <= 1.95 and clock.randf() <= 0.65:
					var cdmg := _apply_damage_with_mech_armor(opp_p, float(ws["damage"]) * 1.4, "Bullet", float(ws["ap"]))
					if float(cdmg.get("applied", 0.0)) > 0.0:
						push_effect("hit", opos.x, opos.y, "#ffd066", "탄막 -%d" % int(round(float(cdmg["applied"]))), 0.78)
		elif bool(ws.get("shotgun_burst", false)):
			for sg_i in range(3):
				var sg_y := (float(sg_i) - 1.0) * 0.26
				push_effect("shot", ax, ay - 0.1, "#ffd468", "", 0.36, tx, ty + sg_y)
			push_audio("shot_shotgun")
			hit_chance = clampf(hit_chance + 0.14, 0.30, 0.95)
		else:
			push_effect("shot", ax, ay - 0.1, tracer_col, "", 0.35, tx, ty - 0.1)
			var aud_ev := "shot_bow" if bool(ws.get("bow_shot", false)) else ("shot_smg" if bool(ws.get("smg_burst", false)) else ("shot_sniper" if bool(ws.get("sniper_shot", false)) else ("charge_shot" if (bool(attacker.get("is_mechanoid", false)) or "Charge" in weapon_def) else "shot")))
			push_audio(aud_ev)
		mind.learn_skill(attacker, "Shooting", 45.0)
		if bool(target.get("smokepop_ready", false)):
			target["smokepop_ready"] = false
			target["smokepop_recharge_ticks"] = 600
			pop_smoke_cloud(Vector2(tx, ty), 3.6, 720)
			hit_chance *= 0.30
	else:
		var m_skill := int(attacker.get("skills", {}).get("Melee", {}).get("level", 5))
		hit_chance = clampf(0.55 + float(m_skill) * 0.025, 0.35, 0.92)
		mind.learn_skill(attacker, "Melee", 45.0)

	if clock.randf() <= hit_chance:
		if not is_melee and _try_absorb_ranged_with_shield(target, float(ws["damage"])):
			return
		var dmg_res := _apply_damage_with_mech_armor(target, float(ws["damage"]), str(ws["damageDef"]), float(ws["ap"]))
		var applied := float(dmg_res.get("applied", 0.0))
		if applied <= 0.0:
			push_effect("hit", tx, ty, "#9cc9e8", "방어!", 0.7)
		else:
			if applied >= 3.0:
				map.add_filth(Vector2i(int(floor(tx)), int(floor(ty))), "rubble" if bool(target.get("is_mechanoid", false)) else "blood")
			if is_melee and weapon_def in ["MeleeWeapon_LongSword", "MeleeWeapon_Mace"]:
				var m_tag := "플라스틸 참격!" if weapon_def == "MeleeWeapon_LongSword" else "우라늄 강타!"
				push_effect("melee_slash", tx, ty, "#9ee8ff" if weapon_def == "MeleeWeapon_LongSword" else "#ffe082", "%s -%d" % [m_tag, int(round(applied))], 0.95, ax, ay, 1.1)
				push_audio("sword_slash")
			else:
				push_effect("hit", tx, ty, "#f2785c", "-%d" % int(round(applied)), 0.8)
				push_audio("hit")
			if bool(dmg_res.get("killed", false)):
				if bool(target.get("is_mechanoid", false)):
					_drop_mech_salvage(target)
				elif bool(target.get("is_insectoid", false)):
					var ic := Vector2i(int(floor(tx)), int(floor(ty)))
					map.add_item_at(ic, {"id": clock.next_id("itm"), "defName": "InsectJelly", "count": 12, "rot_progress": 0.0})
					push_effect("hit", tx, ty - 0.2, "#a8f272", "곤충 처치! +젤리", 1.1)
				else:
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
		"prisoners_count": prisoners.size(),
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
	var serialized_allies: Array = []
	for al_s in allies:
		serialized_allies.append(_serialize_pawn(al_s))
	var serialized_prisoners: Array = []
	for pr in prisoners:
		serialized_prisoners.append(_serialize_pawn(pr))
	var serialized_refugees: Array = []
	for rf in refugees:
		serialized_refugees.append(_serialize_pawn(rf))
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
		"schema_version": 4,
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
		"allies": serialized_allies,
		"prisoners": serialized_prisoners,
		"refugees": serialized_refugees,
		"animals": serialized_animals,
		"projectiles": projectiles.duplicate(true),
		"letters": letters.duplicate(true),
		"world_nodes": world_nodes.duplicate(true),
		"ship_reactor_state": ship_reactor_state,
		"ship_charge_progress": ship_charge_progress,
		"ancient_danger_state": ancient_danger_state,
		"ancient_danger_rect": ancient_danger_rect.duplicate(true),
		"social_relations": social_relations.duplicate(true),
		"orbital_ship": orbital_ship.duplicate(true),
		"drop_pods": drop_pods.duplicate(true),
		"psychic_ship_cell": psychic_ship_cell.duplicate(true),
		"defoliator_ship_cell": defoliator_ship_cell.duplicate(true),
		"defoliator_radius": defoliator_radius,
		"deep_ore_grid": deep_ore_grid.duplicate(true),
		"smoke_clouds": smoke_clouds.duplicate(true),
		"game_condition": env.game_condition,
		"wind_intensity": env.wind_intensity,
		"victory": victory,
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
	allies.clear()
	for al_d in d.get("allies", []):
		allies.append(_deserialize_pawn(al_d))
	prisoners.clear()
	for pr in d.get("prisoners", []):
		prisoners.append(_deserialize_pawn(pr))
	refugees.clear()
	for rf in d.get("refugees", []):
		refugees.append(_deserialize_pawn(rf))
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
	projectiles = d.get("projectiles", []).duplicate(true)
	letters = d.get("letters", []).duplicate(true)
	world_nodes = d.get("world_nodes", []).duplicate(true)
	if world_nodes.is_empty():
		_init_world_nodes()
	ship_reactor_state = str(d.get("ship_reactor_state", "none"))
	ship_charge_progress = float(d.get("ship_charge_progress", 0.0))
	ancient_danger_state = str(d.get("ancient_danger_state", "none"))
	ancient_danger_rect = d.get("ancient_danger_rect", []).duplicate(true)
	social_relations = d.get("social_relations", {}).duplicate(true)
	if social_relations.is_empty():
		_init_social_relations()
	orbital_ship = d.get("orbital_ship", {}).duplicate(true)
	drop_pods = d.get("drop_pods", []).duplicate(true)
	psychic_ship_cell = d.get("psychic_ship_cell", []).duplicate(true)
	defoliator_ship_cell = d.get("defoliator_ship_cell", []).duplicate(true)
	defoliator_radius = float(d.get("defoliator_radius", 0.0))
	var raw_ore: Dictionary = d.get("deep_ore_grid", {})
	deep_ore_grid.clear()
	for ok in raw_ore.keys():
		deep_ore_grid[int(ok)] = raw_ore[ok].duplicate(true)
	smoke_clouds = d.get("smoke_clouds", []).duplicate(true)
	env.game_condition = str(d.get("game_condition", ""))
	env.wind_intensity = float(d.get("wind_intensity", 0.85))
	victory = bool(d.get("victory", false))
	var bspec: Dictionary = BIOME_SPECS.get(map.biome_def_name, BIOME_SPECS["TemperateForest"])
	env.base_tile_temp = float(bspec["base_temp"])
	env.seasonal_amplitude = float(bspec["season_amp"])
	effects.clear()
	audio_events.clear()
	env.compute_outdoor_temp(clock)
	env.rebuild_rooms(map)
	env.step_power_and_fuel(map, clock, 0)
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
			"Firefighter": 1, "Doctor": 1, "Warden": 2, "Construction": 2, "Growing": 2,
			"Mining": 2, "PlantCutting": 2, "Hunting": 2, "Handling": 2,
			"Cooking": 2, "Crafting": 3, "Hauling": 3, "Cleaning": 3, "Research": 2,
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
