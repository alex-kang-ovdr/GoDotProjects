class_name RWorldRuntime
extends Node

## Native Godot 4 GDScript runtime adapter wrapping RWorldSimulation with the exact
## ColonyRuntime signal/request contract so main.tscn & ColonyBoard work without Node.js.

signal snapshot_received(snapshot: Dictionary)
signal failed(message: String)
signal command_finished(action: String, result: Dictionary)

const DEFAULT_SAVE_PATH := "user://rworld_colony_save.json"
const ACTIONS := ["start", "tick", "command", "save", "load"]

const BUILDING_KEY_TO_DEF := {
	"wall": "Wall",
	"door": "Door",
	"bed": "Bed",
	"stove": "ElectricStove",
	"sandbag": "Sandbags",
	"turret": "Turret_MiniTurret",
	"mortar": "Turret_Mortar",
	"trap": "TrapSpike",
	"torch": "TorchLamp",
	"campfire": "Campfire",
	"researchbench": "SimpleResearchBench",
	"horseshoes": "HorseshoesPin",
	"workbench": "TableButcher",
	"solar": "SolarGenerator",
	"battery": "Battery",
	"conduit": "PowerConduit",
	"cooler": "Cooler",
	"heater": "Heater",
	"beacon": "OrbitalTradeBeacon",
	"ship_reactor": "Ship_Reactor",
	"ship_engine": "Ship_Engine",
	"ship_core": "Ship_ComputerCore",
	"ship_casket": "Ship_CryptosleepCasket",
	"ship_beam": "Ship_Beam",
	"sculpture_small": "SculptureSmall",
	"sculpture_grand": "SculptureGrand",
	"dining_table": "Table2x2c",
	"dining_chair": "DiningChair",
	"plant_pot": "PlantPot",
	"hydroponics": "HydroponicsBasin",
	"sunlamp": "SunLamp",
	"geothermal": "GeothermalGenerator",
	"marriage_spot": "MarriageSpot",
	"comms_console": "CommsConsole",
	"pod_launcher": "PodLauncher",
	"brewery": "Brewery",
	"fermenting_barrel": "FermentingBarrel",
	"sarcophagus": "Sarcophagus",
	"stele_grand": "SteleGrand",
	"wind_turbine": "WindTurbine",
	"deep_drill": "DeepDrill",
	"ground_scanner": "GroundPenetratingScanner",
	"autocannon": "Turret_Autocannon",
	"uranium_turret": "Turret_Sniper",
	"firefoam_popper": "FirefoamPopper",
	"hitech_bench": "HiTechResearchBench",
	"multi_analyzer": "MultiAnalyzer",
	"fabrication_bench": "FabricationBench",
	"passive_cooler": "PassiveCooler",
	"biofuel_refinery": "BiofuelRefinery",
	"chemfuel_generator": "ChemfuelPoweredGenerator",
	"wood_generator": "WoodFiredGenerator",
	"watermill": "WatermillGenerator",
	"vanometric_cell": "VanometricPowerCell",
	"psychic_emanator": "PsychicEmanator",
	"rocketswarm_turret": "Turret_RocketswarmLauncher",
	"ied_he": "TrapIED_HighExplosive",
	"ied_emp": "TrapIED_EMP",
	"ied_incendiary": "TrapIED_Incendiary",
	"ied_antigrain": "TrapIED_AntigrainWarhead",
	"long_range_scanner": "LongRangeMineralScanner",
	"drug_lab": "DrugLab",
	"paste_dispenser": "NutrientPasteDispenser",
	"hopper": "Hopper",
	"hospital_bed": "HospitalBed",
	"vitals_monitor": "VitalsMonitor",
	"stonecutter": "TableStonecutter",
}
const DEF_TO_BUILDING_KEY := {
	"Wall": "wall",
	"Door": "door",
	"Autodoor": "door",
	"Bed": "bed",
	"ElectricStove": "stove",
	"FueledStove": "stove",
	"Sandbags": "sandbag",
	"Turret_MiniTurret": "turret",
	"Turret_Mortar": "mortar",
	"Turret_RocketswarmLauncher": "rocketswarm_turret",
	"TrapSpike": "trap",
	"TrapIED_HighExplosive": "ied_he",
	"TrapIED_EMP": "ied_emp",
	"TrapIED_Incendiary": "ied_incendiary",
	"TrapIED_AntigrainWarhead": "ied_antigrain",
	"LongRangeMineralScanner": "long_range_scanner",
	"DrugLab": "drug_lab",
	"NutrientPasteDispenser": "paste_dispenser",
	"Hopper": "hopper",
	"ShipChunk": "ship_chunk",
	"DefoliatorShipPart": "defoliator_ship",
	"Turret_AutoChargeBlaster": "mech_turret_big",
	"HospitalBed": "hospital_bed",
	"VitalsMonitor": "vitals_monitor",
	"TableStonecutter": "stonecutter",
	"TorchLamp": "torch",
	"Campfire": "campfire",
	"SimpleResearchBench": "researchbench",
	"HiTechResearchBench": "hitech_bench",
	"MultiAnalyzer": "multi_analyzer",
	"FabricationBench": "fabrication_bench",
	"FirefoamPopper": "firefoam_popper",
	"PassiveCooler": "passive_cooler",
	"BiofuelRefinery": "biofuel_refinery",
	"ChemfuelPoweredGenerator": "chemfuel_generator",
	"WoodFiredGenerator": "wood_generator",
	"WatermillGenerator": "watermill",
	"VanometricPowerCell": "vanometric_cell",
	"PsychicEmanator": "psychic_emanator",
	"ShieldGeneratorMortar": "mech_shield_mortar",
	"ShieldGeneratorBullets": "mech_shield_bullet",
	"Turret_AutoMiniTurret": "mech_turret",
	"Gloomlight": "gloomlight",
	"HorseshoesPin": "horseshoes",
	"TableButcher": "workbench",
	"TableMachining": "workbench",
	"SolarGenerator": "solar",
	"Battery": "battery",
	"PowerConduit": "conduit",
	"Cooler": "cooler",
	"Heater": "heater",
	"OrbitalTradeBeacon": "beacon",
	"Ship_Reactor": "ship_reactor",
	"Ship_Engine": "ship_engine",
	"Ship_ComputerCore": "ship_core",
	"Ship_CryptosleepCasket": "ship_casket",
	"Ship_Beam": "ship_beam",
	"SculptureSmall": "sculpture_small",
	"SculptureGrand": "sculpture_grand",
	"Table2x2c": "dining_table",
	"DiningChair": "dining_chair",
	"PlantPot": "plant_pot",
	"HydroponicsBasin": "hydroponics",
	"SunLamp": "sunlamp",
	"GeothermalGenerator": "geothermal",
	"SteamGeyser": "geyser",
	"Hive": "hive",
	"GlowPod": "glowpod",
	"MarriageSpot": "marriage_spot",
	"CommsConsole": "comms_console",
	"PodLauncher": "pod_launcher",
	"Brewery": "brewery",
	"FermentingBarrel": "fermenting_barrel",
	"Sarcophagus": "sarcophagus",
	"SteleGrand": "stele_grand",
	"WindTurbine": "wind_turbine",
	"DeepDrill": "deep_drill",
	"GroundPenetratingScanner": "ground_scanner",
	"Turret_Autocannon": "autocannon",
	"Turret_Sniper": "uranium_turret",
	"CrashedPsychicShipPart": "psychic_ship",
	"AncientCryptosleepCasket": "ancient_casket",
	"Granite": "rock",
	"MineableSteel": "ore",
	"MineableComponentsIndustrial": "ore",
}
const RESOURCE_KEY_TO_DEF := {
	"wood": "WoodLog",
	"steel": "Steel",
	"rawfood": "RawRice",
	"meals": "MealSurvivalPack",
	"medicine": "MedicineIndustrial",
	"silver": "Silver",
	"rifle": "Gun_AssaultRifle",
	"armor": "Apparel_FlakVest",
	"tool": "ComponentIndustrial",
}
const JOB_KEY_TO_WORKTYPE := {
	"doctor": "Doctor",
	"warden": "Warden",
	"rescue": "BasicWorker",
	"firefight": "Firefighter",
	"build": "Construction",
	"grow": "Growing",
	"cook": "Cooking",
	"haul": "Hauling",
	"clean": "Cleaning",
	"harvest": "PlantCutting",
	"mine": "Mining",
	"hunt": "Hunting",
	"handle": "Handling",
	"research": "Research",
	"craft": "Crafting",
}
const JOB_TYPE_KO := {
	"FightFire": "화재 진압",
	"Doctor": "치료",
	"Warden": "포로 포섭",
	"Clean": "청소",
	"RestMedical": "병상 요양",
	"Construct": "건설",
	"Mine": "채광",
	"CutPlant": "벌목·채집",
	"Hunt": "사냥",
	"Tame": "동물 조련",
	"Haul": "운반",
	"DoBill": "조리·제작",
	"Research": "연구",
	"Sow": "파종",
	"Harvest": "수확",
	"Eat": "식사",
	"Sleep": "수면",
	"Joy": "여가",
	"Goto": "이동",
	"Wander": "산책",
	"Wait": "대기",
	"Assault": "습격 중",
}
const SKILL_KO := {
	"Shooting": "사격",
	"Melee": "격투",
	"Construction": "건설",
	"Mining": "채광",
	"Cooking": "요리",
	"Plants": "원예",
	"Animals": "조련",
	"Crafting": "제작",
	"Artistic": "예술",
	"Medicine": "의학",
	"Social": "사교",
	"Intellectual": "지식",
}
const TRAIT_KO := {
	"Industriousness": "근면함",
	"GreatMemory": "기억력 우수",
	"Sanguine": "낙천적",
	"Bloodlust": "피의 갈망",
	"Optimist": "긍정적",
	"Pessimist": "비관적",
	"FastLearner": "빠른 학습",
	"Tough": "강인함",
}
const FACTION_KO := {
	"OutlanderCivil": "외지인 시민 연합",
	"OutlanderRough": "거친 외지인 조합",
	"Pirate": "약탈자 해적단",
	"TribeCivil": "평화로운 부족",
	"TribeRough": "호전적 부족",
	"Mechanoid": "메카노이드 군집",
}
const RECIPE_KEY_TO_DEF := {
	"tool": "Make_ComponentIndustrial",
	"armor": "Make_Apparel_FlakVest",
	"rifle": "Make_Gun_AssaultRifle",
}
const RESEARCH_IDS := ["Electricity", "SolarPanels", "Batteries", "AirConditioning", "GunTurrets", "Machining", "MicroelectronicsBasics"]

var sim: RWorldSimulation
var _logs: Array = []
var _auto_cook: bool = true
var _meal_target: int = 16
var _auto_repair: bool = true
var _catalog_cache: Dictionary = {}
var _queue: Array[Dictionary] = []


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS


func request(action: String, payload: Dictionary = {}) -> void:
	if action not in ACTIONS:
		call_deferred("_emit_result", action, {"ok": false, "message": "지원하지 않는 동작입니다."}, {})
		return
	_queue.push_back({"action": action, "payload": payload.duplicate(true)})


func _process(_delta: float) -> void:
	if _queue.is_empty():
		return
	var req: Dictionary = _queue.pop_front()
	_process_request(str(req["action"]), req["payload"])


func _process_request(action: String, payload: Dictionary) -> void:
	match action:
		"start":
			var seed_val := int(payload.get("seed", 314159))
			var biome_name := str(payload.get("biome", "TemperateForest"))
			sim = RWorldSimulation.new(seed_val, 44, 30, biome_name)
			sim.auto_cook_enabled = _auto_cook
			sim.meal_target_count = _meal_target
			sim.setup_crashlanded_colony()
			if str(payload.get("difficulty", "standard")) == "relaxed":
				sim.story.threat_scale = 0.6
			_logs.clear()
			var b_ko := str(RWorldSimulation.BIOME_SPECS.get(biome_name, {}).get("label", biome_name))
			_add_log("info", "R_world 정착지 시작 (%s)" % b_ko, "다중 바이옴·바이오닉 수술·우주선 탈출·월드맵이 통합된 R_world 정착지를 시작했습니다.")
			_catalog_cache = _build_catalog()
			_emit_result("start", {"ok": true, "message": "R_world %s 정착지가 준비됐습니다." % b_ko}, _build_snapshot())
		"tick":
			if sim == null:
				_emit_result("tick", {"ok": false, "message": "먼저 정착지를 시작하세요."}, {})
				return
			var seconds := maxf(float(payload.get("seconds", 0.1)), 0.0)
			var ticks := clampi(int(round(seconds * float(RWorldClock.TICKS_PER_REAL_SECOND))), 1, 6000)
			sim.step_ticks(ticks)
			_emit_result("tick", {"ok": true}, _build_snapshot())
		"command":
			if sim == null:
				_emit_result("command", {"ok": false, "message": "먼저 정착지를 시작하세요."}, {})
				return
			var res := _apply_command(payload)
			_emit_result("command", res, _build_snapshot())
		"save":
			if sim == null:
				_emit_result("save", {"ok": false, "message": "저장할 정착지가 없습니다."}, {})
				return
			var path := _resolve_save_path(str(payload.get("path", DEFAULT_SAVE_PATH)))
			var err := _save_json(path)
			if err != OK:
				_emit_result("save", {"ok": false, "message": "저장에 실패했습니다."}, {})
			else:
				_emit_result("save", {"ok": true, "path": path, "quiet": bool(payload.get("quiet", false))}, {})
		"load":
			var path := _resolve_save_path(str(payload.get("path", DEFAULT_SAVE_PATH)))
			var err := _load_json(path)
			if err != OK:
				_emit_result("load", {"ok": false, "message": "R_world 저장 파일을 불러올 수 없습니다."}, {})
			else:
				_catalog_cache = _build_catalog()
				_emit_result("load", {"ok": true, "path": path, "message": "R_world 정착지를 불러왔습니다."}, _build_snapshot())


func _emit_result(action: String, result: Dictionary, snapshot: Dictionary) -> void:
	if not snapshot.is_empty():
		snapshot_received.emit(snapshot)
	command_finished.emit(action, result)


func _apply_command(payload: Dictionary) -> Dictionary:
	if payload.get("batch") is Array:
		var count := 0
		var last_msg := "적용할 명령이 없습니다."
		var batch: Array = payload["batch"]
		for cmd in batch:
			if cmd is Dictionary:
				var r := _exec_single(str(cmd.get("type", "")), cmd.get("payload", {}))
				if bool(r.get("ok", false)):
					count += 1
				last_msg = str(r.get("message", last_msg))
		return {"ok": count > 0, "count": count, "total": batch.size(), "message": "%d/%d칸에 명령을 적용했습니다." % [count, batch.size()] if count > 0 else last_msg}
	return _exec_single(str(payload.get("type", "")), payload.get("payload", {}))


func _exec_single(cmd_type: String, p: Dictionary) -> Dictionary:
	match cmd_type:
		"build":
			var cell := Vector2i(int(p.get("x", -1)), int(p.get("y", -1)))
			var kind := str(p.get("kind", "wall"))
			if kind == "bridge":
				var br_res := sim.build_wooden_bridge(cell)
				if bool(br_res.get("ok", false)):
					_add_log("info", "목재 교량 건설", str(br_res.get("message", "")))
				return br_res
			var rot := int(p.get("rotation", 0)) % 4
			var def_name := str(BUILDING_KEY_TO_DEF.get(kind, kind))
			var res := sim.production.place_blueprint(sim.map, cell, def_name, "", rot)
			if bool(res.get("ok", false)):
				var lbl := sim.db.get_def_label("ThingDef", def_name, "ko")
				_add_log("info", "건설 계획", "(%d, %d)에 %s 청사진을 배치했습니다." % [cell.x, cell.y, lbl])
				sim.push_audio("click")
				return {"ok": true, "message": "%s 건설 계획을 배치했습니다." % lbl}
			return {"ok": false, "message": str(res.get("message", "건설할 수 없는 위치입니다."))}
		"zone":
			var cell := Vector2i(int(p.get("x", -1)), int(p.get("y", -1)))
			if not sim.map.in_bounds(cell):
				return {"ok": false, "message": "지도 밖 좌표입니다."}
			var kind := str(p.get("kind", ""))
			sim.map.zone_grid[sim.map.idx(cell)] = "growing" if kind == "farm" else ("stockpile" if kind == "stockpile" else "")
			return {"ok": true, "message": "구역을 지정했습니다."}
		"cancel":
			var cell := Vector2i(int(p.get("x", -1)), int(p.get("y", -1)))
			if not sim.map.in_bounds(cell):
				return {"ok": false, "message": "지도 밖 좌표입니다."}
			var ci := sim.map.idx(cell)
			sim.map.blueprints.erase(ci)
			sim.map.designations.erase(ci)
			sim.map.zone_grid[ci] = ""
			return {"ok": true, "message": "지정을 취소했습니다."}
		"demolish":
			var cell := Vector2i(int(p.get("x", -1)), int(p.get("y", -1)))
			if not sim.map.in_bounds(cell):
				return {"ok": false, "message": "지도 밖 좌표입니다."}
			var ci := sim.map.idx(cell)
			if sim.map.buildings.has(ci):
				sim.map.buildings.erase(ci)
				sim.env.rebuild_rooms(sim.map)
				return {"ok": true, "message": "건물을 철거했습니다."}
			return {"ok": false, "message": "철거할 건물이 없습니다."}
		"designate":
			var cell := Vector2i(int(p.get("x", -1)), int(p.get("y", -1)))
			if not sim.map.in_bounds(cell):
				return {"ok": false, "message": "지도 밖 좌표입니다."}
			# Check if an animal stands on this cell -> designate hunt!
			for a in sim.animals:
				if not bool(a.get("dead", false)) and not bool(a.get("tamed", false)):
					if int(floor(float(a["x"]))) == cell.x and int(floor(float(a["y"]))) == cell.y:
						a["designated_hunt"] = true
						sim.push_audio("click")
						return {"ok": true, "message": "%s 사냥을 지정했습니다." % str(a["name"])}
			var ci := sim.map.idx(cell)
			if sim.map.buildings.has(ci):
				var dn := str(sim.map.buildings[ci].get("defName", ""))
				if dn == "Granite" or dn.begins_with("Mineable"):
					sim.map.designations[ci] = "Mine"
					sim.push_audio("click")
					return {"ok": true, "message": "채광을 지정했습니다."}
			if sim.map.plants.has(ci):
				var pdn := str(sim.map.plants[ci].get("defName", ""))
				sim.map.designations[ci] = "CutPlant" if "Tree" in pdn else "HarvestPlant"
				sim.push_audio("click")
				return {"ok": true, "message": "벌목·채집을 지정했습니다."}
			sim.map.designations[ci] = "HarvestPlant"
			return {"ok": true, "message": "채집을 지정했습니다."}
		"hunt":
			var a := _find_animal(str(p.get("animalId", "")))
			if a.is_empty() or bool(a.get("dead", false)):
				return {"ok": false, "message": "대상 동물을 찾을 수 없습니다."}
			a["designated_hunt"] = bool(p.get("value", not bool(a.get("designated_hunt", false))))
			if bool(a["designated_hunt"]):
				a["designated_tame"] = false
			sim.push_audio("click")
			return {"ok": true, "message": "%s 사냥 %s" % [str(a["name"]), "지정" if bool(a["designated_hunt"]) else "취소"]}
		"tame":
			var a := _find_animal(str(p.get("animalId", "")))
			if a.is_empty() or bool(a.get("dead", false)) or bool(a.get("tamed", false)):
				return {"ok": false, "message": "조련 가능한 야생 동물이 아닙니다."}
			a["designated_tame"] = bool(p.get("value", not bool(a.get("designated_tame", false))))
			if bool(a["designated_tame"]):
				a["designated_hunt"] = false
			sim.push_audio("click")
			return {"ok": true, "message": "%s 조련 %s" % [str(a["name"]), "지정" if bool(a["designated_tame"]) else "취소"]}
		"weather":
			var w_kind := str(p.get("kind", "Rain"))
			sim.ecology.cur_weather = w_kind
			sim.ecology.weather_age_ticks = 0
			var w_ko := "눈보라" if "Snow" in w_kind else ("비" if "Rain" in w_kind else "맑음")
			_add_log("info", "날씨 변화", "현재 날씨가 %s 상태로 전환됐습니다." % w_ko)
			return {"ok": true, "message": "날씨를 %s(으)로 전환했습니다." % w_ko}
		"breachAncient":
			var bres := sim.breach_ancient_danger()
			if bool(bres.get("ok", false)):
				_add_log("alert", "고대 위험 개봉!", str(bres.get("message", "")))
			return bres
		"luxuryRoom":
			var lres := sim.furnish_luxury_room()
			if bool(lres.get("ok", false)):
				_add_log("info", "호화 실내 완성", str(lres.get("message", "")))
			return lres
		"equipSpacer":
			var sp_pawn := _find_pawn(str(p.get("id", "")))
			if sp_pawn.is_empty() and not sim.colonists.is_empty():
				sp_pawn = sim.colonists[0]
			var q_str := str(p.get("quality", "Legendary"))
			var eres := sim.equip_spacer_gear(sp_pawn, q_str)
			if bool(eres.get("ok", false)):
				_add_log("info", "해병대 강화복 무장", str(eres.get("message", "")))
			return eres
		"buildGreenhouse":
			var gres := sim.build_hydroponics_greenhouse(Vector2i(int(p.get("x", 21)), int(p.get("y", 17))))
			if bool(gres.get("ok", false)):
				_add_log("info", "수경재배 온실 완공", str(gres.get("message", "")))
			return gres
		"harnessGeothermal":
			var geores := sim.harness_geothermal(Vector2i(int(p.get("x", -1)), int(p.get("y", -1))))
			if bool(geores.get("ok", false)):
				_add_log("info", "지열 발전기 가동", str(geores.get("message", "")))
			return geores
		"infestation":
			var ires := sim.spawn_infestation(Vector2i(int(p.get("x", 26)), int(p.get("y", 8))))
			if bool(ires.get("ok", false)):
				_add_log("alert", "곤충 군락 침입!", str(ires.get("message", "")))
			return ires
		"marriage":
			var mres := sim.hold_marriage_ceremony()
			if bool(mres.get("ok", false)):
				_add_log("info", "결혼식 성사!", str(mres.get("message", "")))
			return mres
		"setupOrbitalHub":
			var hres := sim.setup_orbital_and_pod_hub()
			if bool(hres.get("ok", false)):
				_add_log("info", "통신·수송포드 기지", str(hres.get("message", "")))
			return hres
		"hailOrbital":
			var ores := sim.hail_orbital_trader()
			if bool(ores.get("ok", false)):
				_add_log("info", "궤도 무역선 보급", str(ores.get("message", "")))
			return ores
		"launchPod":
			var pres := sim.launch_transport_pod(str(p.get("destNodeId", "outlander")), str(p.get("destName", "외지인 시민 정착지")))
			if bool(pres.get("ok", false)):
				_add_log("info", "수송 포드 발사!", str(pres.get("message", "")))
			return pres
		"psychicShip":
			var sres := sim.spawn_crashed_ship_part(Vector2i(int(p.get("x", 26)), int(p.get("y", 9))))
			if bool(sres.get("ok", false)):
				_add_log("alert", "정신파 함선 추락!", str(sres.get("message", "")))
			return sres
		"destroyPsychicShip":
			var dres := sim.destroy_crashed_ship_part()
			if bool(dres.get("ok", false)):
				_add_log("info", "정신파 함선 격파!", str(dres.get("message", "")))
			return dres
		"setupBreweryTomb":
			var bres2 := sim.setup_brewery_and_memorial()
			if bool(bres2.get("ok", false)):
				_add_log("info", "양조장·기념비 완공", str(bres2.get("message", "")))
			return bres2
		"beerToast":
			var tres := sim.hold_beer_social_toast()
			if bool(tres.get("ok", false)):
				_add_log("info", "수제 맥주 연회!", str(tres.get("message", "")))
			return tres
		"deepMining":
			var dmres := sim.setup_deep_mining_rig()
			if bool(dmres.get("ok", false)):
				_add_log("info", "심층 광맥 탐지", str(dmres.get("message", "")))
			return dmres
		"drillOre":
			var exres := sim.extract_deep_drill_once()
			if bool(exres.get("ok", false)):
				_add_log("info", "심층 시추 완료", str(exres.get("message", "")))
			return exres
		"windTurbine":
			var wres := sim.setup_wind_turbine(Vector2i(int(p.get("x", 18)), int(p.get("y", 8))))
			if bool(wres.get("ok", false)):
				_add_log("info", "풍력 발전기 완공", str(wres.get("message", "")))
			return wres
		"spaceCondition":
			var scres := sim.set_space_condition(str(p.get("condition", "Eclipse")))
			_add_log("alert" if not str(p.get("condition", "")).is_empty() else "info", "우주 기상 변화", str(scres.get("message", "")))
			return scres
		"thrumbo":
			var thres := sim.spawn_rare_thrumbo()
			if bool(thres.get("ok", false)):
				_add_log("info", "희귀 트럼보 출현!", str(thres.get("message", "")))
			return thres
		"heavyTurrets":
			var htres := sim.setup_heavy_turret_battery()
			if bool(htres.get("ok", false)):
				_add_log("info", "중포탑 방어선 구축", str(htres.get("message", "")))
			return htres
		"boomalopeSetup":
			var bmres := sim.setup_boomalope_and_firefoam()
			if bool(bmres.get("ok", false)):
				_add_log("info", "폭탄사슴·소방 거품기", str(bmres.get("message", "")))
			return bmres
		"milkBoomalope":
			var mkres := sim.milk_boomalopes()
			if bool(mkres.get("ok", false)):
				_add_log("info", "화학연료 착유", str(mkres.get("message", "")))
			return mkres
		"popFirefoam":
			var pfres := sim.trigger_firefoam_popper(Vector2i(int(p.get("x", -1)), int(p.get("y", -1))))
			if bool(pfres.get("ok", false)):
				_add_log("info", "소방 거품기 작동!", str(pfres.get("message", "")))
			return pfres
		"equipShield":
			var sh_pawn := _find_pawn(str(p.get("id", "")))
			if sh_pawn.is_empty() and not sim.colonists.is_empty():
				sh_pawn = sim.colonists[0]
			var sq := str(p.get("quality", "Masterwork"))
			var shres := sim.equip_shield_belt(sh_pawn, sq)
			if bool(shres.get("ok", false)):
				_add_log("info", "방어막 벨트 장착", str(shres.get("message", "")))
			return shres
		"hitechLab":
			var hlres := sim.setup_hitech_fabrication_lab()
			if bool(hlres.get("ok", false)):
				_add_log("info", "첨단 연구·조립 공방", str(hlres.get("message", "")))
			return hlres
		"fabricateSpacer":
			var fbres := sim.fabricate_spacer_item(str(p.get("itemDef", "ComponentSpacer")))
			if bool(fbres.get("ok", false)):
				_add_log("info", "정밀 조립 완성", str(fbres.get("message", "")))
			return fbres
		"podCrashRefugee":
			var rfres := sim.spawn_refugee_pod_crash(Vector2i(int(p.get("x", 24)), int(p.get("y", 15))))
			if bool(rfres.get("ok", false)):
				_add_log("alert", "구원 포드 추락!", str(rfres.get("message", "")))
			return rfres
		"rescueRefugee":
			var rscres := sim.rescue_crashed_refugee()
			if bool(rscres.get("ok", false)):
				_add_log("info", "추락 난민 합류!", str(rscres.get("message", "")))
			return rscres
		"biofuelPlant":
			var bpres := sim.setup_biofuel_power_plant()
			if bool(bpres.get("ok", false)):
				_add_log("info", "바이오연료·발전소", str(bpres.get("message", "")))
			return bpres
		"refineBiofuel":
			var rbres := sim.refine_biofuel()
			if bool(rbres.get("ok", false)):
				_add_log("info", "바이오연료 정제", str(rbres.get("message", "")))
			return rbres
		"passiveCoolers":
			var pcres := sim.deploy_passive_coolers()
			if bool(pcres.get("ok", false)):
				_add_log("info", "수동 냉각기 설치", str(pcres.get("message", "")))
			return pcres
		"mechCluster":
			var mcres := sim.spawn_mech_cluster(Vector2i(int(p.get("x", 26)), int(p.get("y", 12))))
			if bool(mcres.get("ok", false)):
				_add_log("alert", "메카노이드 전초기지!", str(mcres.get("message", "")))
			return mcres
		"orbitalBeam":
			var obres := sim.fire_orbital_power_beam(Vector2i(int(p.get("x", 26)), int(p.get("y", 12))))
			if bool(obres.get("ok", false)):
				_add_log("info", "궤도 파워빔 타격!", str(obres.get("message", "")))
			return obres
		"psychicLance":
			var plres := sim.use_psychic_lance(str(p.get("mode", "shock")), str(p.get("targetId", "")))
			if bool(plres.get("ok", false)):
				_add_log("info", "고대 정신창 발동!", str(plres.get("message", "")))
			return plres
		"watermillBridge":
			var wmres := sim.setup_watermill_and_bridge()
			if bool(wmres.get("ok", false)):
				_add_log("info", "수차 발전·목재 교량", str(wmres.get("message", "")))
			return wmres
		"pirateSiege":
			var psres := sim.spawn_pirate_siege(Vector2i(int(p.get("x", 28)), int(p.get("y", 9))))
			if bool(psres.get("ok", false)):
				_add_log("alert", "해적 박격포 공성전!", str(psres.get("message", "")))
			return psres
		"supplySerums":
			var s_sup := sim.supply_archotech_serums()
			if bool(s_sup.get("ok", false)):
				_add_log("info", "고대 메카 혈청 확보", str(s_sup.get("message", "")))
			return s_sup
		"mechSerum":
			var msres := sim.use_mech_serum(str(p.get("kind", "healer")), str(p.get("targetId", "")))
			if bool(msres.get("ok", false)):
				_add_log("info", "메카 혈청·루시페륨 투여!", str(msres.get("message", "")))
			return msres
		"manhunterPack":
			var mhres := sim.spawn_manhunter_pack(str(p.get("species", "Warg")), int(p.get("count", 4)))
			if bool(mhres.get("ok", false)):
				_add_log("alert", "식인 맹수 무리 습격!", str(mhres.get("message", "")))
			return mhres
		"breacherRaid":
			var brkres := sim.spawn_breacher_raid(Vector2i(int(p.get("x", 26)), int(p.get("y", 9))))
			if bool(brkres.get("ok", false)):
				_add_log("alert", "터마이트·공병 성벽 돌파!", str(brkres.get("message", "")))
			return brkres
		"equipRockets":
			var eqrk := sim.equip_heavy_rockets()
			if bool(eqrk.get("ok", false)):
				_add_log("info", "로켓 발사기·궤도폭격기 무장", str(eqrk.get("message", "")))
			return eqrk
		"heavyRocket":
			var rktres := sim.fire_heavy_rocket(str(p.get("mode", "doomsday")), Vector2i(int(p.get("x", 26)), int(p.get("y", 10))))
			if bool(rktres.get("ok", false)):
				_add_log("info", "대구경 로켓 발사!", str(rktres.get("message", "")))
			return rktres
		"orbitalBombardment":
			var obmres := sim.fire_orbital_bombardment(Vector2i(int(p.get("x", 26)), int(p.get("y", 10))))
			if bool(obmres.get("ok", false)):
				_add_log("info", "궤도 폭격 5연발 타격!", str(obmres.get("message", "")))
			return obmres
		"archotechRelics":
			var ar_res := sim.setup_archotech_relics()
			if bool(ar_res.get("ok", false)):
				_add_log("info", "배니오메트릭·정신 파동기", str(ar_res.get("message", "")))
			return ar_res
		"flashstorm":
			var fs_res := sim.trigger_flashstorm(Vector2i(int(p.get("x", 23)), int(p.get("y", 15))), int(p.get("strikes", 4)))
			if bool(fs_res.get("ok", false)):
				_add_log("alert", "화염 폭풍 연속 낙뢰!", str(fs_res.get("message", "")))
			return fs_res
		"rocketswarmBattery":
			var rsb := sim.setup_rocketswarm_battery()
			if bool(rsb.get("ok", false)):
				_add_log("info", "스웜 로켓 포탑 배치", str(rsb.get("message", "")))
			return rsb
		"fireRocketswarm":
			var frsw := sim.fire_rocketswarm_turrets(Vector2i(int(p.get("x", 23)), int(p.get("y", 13))), true)
			if bool(frsw.get("ok", false)):
				_add_log("info", "스웜 로켓 일제 사격!", str(frsw.get("message", "")))
			return frsw
		"centerDropRaid":
			var cd_res := sim.spawn_center_drop_raid(Vector2i(int(p.get("x", 23)), int(p.get("y", 13))))
			if bool(cd_res.get("ok", false)):
				_add_log("alert", "중앙 강하 급습!", str(cd_res.get("message", "")))
			return cd_res
		"supplyTactical":
			var st_res := sim.supply_tactical_shells()
			if bool(st_res.get("ok", false)):
				_add_log("info", "EMP·소이탄·신경훈련기", str(st_res.get("message", "")))
			return st_res
		"neurotrainer":
			var nt_res := sim.use_neurotrainer(str(p.get("targetId", "")), str(p.get("skill", "Crafting")))
			if bool(nt_res.get("ok", false)):
				_add_log("info", "신경 훈련 & 영감 각성!", str(nt_res.get("message", "")))
			return nt_res
		"alphabeavers":
			var ab_res := sim.spawn_alphabeavers(int(p.get("count", 5)))
			if bool(ab_res.get("ok", false)):
				_add_log("alert", "알파 비버 무리 출현!", str(ab_res.get("message", "")))
			return ab_res
		"meleeSmokepop":
			var ms_res := sim.equip_melee_smokepop_squad()
			if bool(ms_res.get("ok", false)):
				_add_log("info", "장검·철퇴·연막 돌격대", str(ms_res.get("message", "")))
			return ms_res
		"popSmoke":
			var sm_res := sim.pop_smoke_cloud(Vector2(float(p.get("x", 21.5)), float(p.get("y", 13.5))), float(p.get("radius", 3.6)))
			if bool(sm_res.get("ok", false)):
				_add_log("info", "고밀도 연막탄 분사!", str(sm_res.get("message", "")))
			return sm_res
		"iedMinefield":
			var ied_res := sim.deploy_ied_minefield(Vector2i(int(p.get("x", 23)), int(p.get("y", 12))))
			if bool(ied_res.get("ok", false)):
				_add_log("info", "급조 폭발물 지뢰밭·반물질탄", str(ied_res.get("message", "")))
			return ied_res
		"antigrainBlast":
			var ag_res := sim.detonate_antigrain_warhead(Vector2(float(p.get("x", 27.5)), float(p.get("y", 13.5))), float(p.get("radius", 6.2)))
			_add_log("info", "반물질 탄두 대폭발!", "반물질 탄두 기폭으로 적 병력·설비 %d기를 증발시켰습니다!" % int(ag_res.get("hits", 0)))
			return ag_res
		"warBeasts":
			var wb_res := sim.tame_and_train_war_beasts()
			if bool(wb_res.get("ok", false)):
				_add_log("info", "전투 불곰·워그 조련 완료", str(wb_res.get("message", "")))
			return wb_res
		"muffaloCaravan":
			var mc_res := sim.spawn_muffalo_trader_caravan()
			if bool(mc_res.get("ok", false)):
				_add_log("info", "머팔로 유랑 상단 방문", str(mc_res.get("message", "")))
			return mc_res
		"foilHelmets":
			var fh_res := sim.equip_psychic_foil_helmets()
			if bool(fh_res.get("ok", false)):
				_add_log("info", "정신 은박 투구 착용", str(fh_res.get("message", "")))
			return fh_res
		"longRangeScanner":
			var lrs_res := sim.setup_long_range_mineral_scanner(str(p.get("mineral", "Gold")))
			if bool(lrs_res.get("ok", false)):
				_add_log("info", "장거리 광물 스캐너 포착", str(lrs_res.get("message", "")))
			return lrs_res
		"mineralExpedition":
			var mex_res := sim.dispatch_mineral_expedition(str(p.get("mineral", "Gold")))
			if bool(mex_res.get("ok", false)):
				_add_log("info", "원거리 광맥 원정 채굴", str(mex_res.get("message", "")))
			return mex_res
		"drugLab":
			var dl_res := sim.setup_drug_lab_and_synthesize()
			if bool(dl_res.get("ok", false)):
				_add_log("info", "약물 합성 연구실 완공", str(dl_res.get("message", "")))
			return dl_res
		"takeDrug":
			var td_res := sim.administer_combat_drug(str(p.get("drug", "GoJuice")), str(p.get("targetId", "")))
			if bool(td_res.get("ok", false)):
				_add_log("info", "전투·의약 각성제 복용", str(td_res.get("message", "")))
			return td_res
		"firefoamPacks":
			var ffp_res := sim.equip_firefoam_pop_packs()
			if bool(ffp_res.get("ok", false)):
				_add_log("info", "소방 거품 배낭 장착", str(ffp_res.get("message", "")))
			return ffp_res
		"popFirefoamPack":
			var pfp_res := sim.pop_firefoam_pack(str(p.get("pawnId", "")))
			if bool(pfp_res.get("ok", false)):
				_add_log("info", "소방 거품 배낭 분사!", str(pfp_res.get("message", "")))
			return pfp_res
		"infernoRaid":
			var inf_res := sim.spawn_inferno_centipede_raid(Vector2i(int(p.get("x", 26)), int(p.get("y", 13))))
			if bool(inf_res.get("ok", false)):
				_add_log("alert", "인페르노 센티피드 습격!", str(inf_res.get("message", "")))
			return inf_res
		"militaryAid":
			var ma_res := sim.request_allied_military_aid(Vector2i(int(p.get("x", 22)), int(p.get("y", 13))))
			if bool(ma_res.get("ok", false)):
				_add_log("info", "동맹군 긴급 강하 지원!", str(ma_res.get("message", "")))
			return ma_res
		"meteoriteFall":
			var met_res := sim.trigger_meteorite_and_shipchunk_fall(Vector2i(int(p.get("x", 24)), int(p.get("y", 15))), str(p.get("oreDef", "MineableSilver")))
			if bool(met_res.get("ok", false)):
				_add_log("info", "운석·우주선 잔해 낙하!", str(met_res.get("message", "")))
			return met_res
		"mineMeteorite":
			var mm_res := sim.mine_meteorite_and_deconstruct_chunks()
			if bool(mm_res.get("ok", false)):
				_add_log("info", "운석 채광 & 잔해 해체", str(mm_res.get("message", "")))
			return mm_res
		"pasteDispenser":
			var pd_res := sim.setup_nutrient_paste_dispenser(Vector2i(int(p.get("x", 10)), int(p.get("y", 17))))
			if bool(pd_res.get("ok", false)):
				_add_log("info", "영양 죽 배급기 완공", str(pd_res.get("message", "")))
			return pd_res
		"eatPaste":
			var ep_res := sim.dispense_and_eat_nutrient_paste(str(p.get("targetId", "")))
			if bool(ep_res.get("ok", false)):
				_add_log("info", "무균 영양 죽 배급 섭취", str(ep_res.get("message", "")))
			return ep_res
		"minigunSquad":
			var mg_res := sim.equip_minigun_and_sniper_squad()
			if bool(mg_res.get("ok", false)):
				_add_log("info", "미니건·저격소총 무장", str(mg_res.get("message", "")))
			return mg_res
		"defoliatorShip":
			var df_res := sim.spawn_defoliator_ship_part(Vector2i(int(p.get("x", 27)), int(p.get("y", 11))))
			if bool(df_res.get("ok", false)):
				_add_log("alert", "고엽·독성 함선 추락!", str(df_res.get("message", "")))
			return df_res
		"destroyDefoliator":
			var dd_res := sim.destroy_defoliator_ship_part()
			if bool(dd_res.get("ok", false)):
				_add_log("info", "고엽·독성 함선 격파!", str(dd_res.get("message", "")))
			return dd_res
		"sterileHospital":
			var sh_res := sim.setup_sterile_hospital_wing()
			if bool(sh_res.get("ok", false)):
				_add_log("info", "무균 타일 병원 완공", str(sh_res.get("message", "")))
			return sh_res
		"sterileTreat":
			var st_res := sim.treat_patient_in_sterile_hospital(str(p.get("targetId", "")))
			if bool(st_res.get("ok", false)):
				_add_log("info", "무균 병원 첨단 치료", str(st_res.get("message", "")))
			return st_res
		"stonecutterFort":
			var sf_res := sim.setup_stonecutter_and_granite_fortress()
			if bool(sf_res.get("ok", false)):
				_add_log("info", "석재 가공·화강암 방벽", str(sf_res.get("message", "")))
			return sf_res
		"cqbSquad":
			var cq_res := sim.equip_cqb_molotov_shotgun_squad()
			if bool(cq_res.get("ok", false)):
				_add_log("info", "산탄총·화염병 CQB 무장", str(cq_res.get("message", "")))
			return cq_res
		"throwMolotov":
			var ml_res := sim.throw_molotov_cocktail(Vector2i(int(p.get("x", 24)), int(p.get("y", 13))))
			if bool(ml_res.get("ok", false)):
				_add_log("info", "화염병 투척!", str(ml_res.get("message", "")))
			return ml_res
		"tribalRaid":
			var tr_res := sim.spawn_tribal_raid(int(p.get("count", 7)), Vector2i(int(p.get("x", 26)), int(p.get("y", 13))))
			if bool(tr_res.get("ok", false)):
				_add_log("alert", "부족민 대규모 습격!", str(tr_res.get("message", "")))
			return tr_res
		"reaShowcase":
			var preset := str(p.get("preset", "aurora_water"))
			var rs_res := sim.trigger_rea_shader_showcase(preset)
			if bool(rs_res.get("ok", false)):
				_add_log("info", "REA 셰이더·연출 시연", str(rs_res.get("message", "")))
			return rs_res
		"toggleReaShaders":
			sim.rea_shader_enabled = not sim.rea_shader_enabled
			var st_txt := "활성화" if sim.rea_shader_enabled else "비활성화"
			_add_log("info", "REA GPU 셰이더 전환", "REA GPU 셰이더 파이프라인을 %s했습니다." % st_txt)
			return {"ok": true, "enabled": sim.rea_shader_enabled, "message": "REA GPU 셰이더: %s" % st_txt}
		"regenMap":
			var b_nm := str(p.get("biome", sim.map.biome_def_name))
			var h_nm := str(p.get("hilliness", "Mountainous"))
			var m_sd := int(p.get("seed", 424242))
			var has_r := bool(p.get("river", true))
			var has_c := bool(p.get("caves", true))
			var mg_res := sim.generate_authentic_background(b_nm, h_nm, m_sd, has_r, has_c)
			if bool(mg_res.get("ok", false)):
				_add_log("info", "원작 MapGenerator 생성", str(mg_res.get("message", "")))
			return mg_res
		"disease":
			var pid := str(p.get("id", ""))
			if pid.is_empty() and not sim.colonists.is_empty():
				pid = str(sim.colonists[0]["id"])
			var d_def := str(p.get("defName", "Flu"))
			if sim.trigger_disease(pid, d_def):
				_add_log("alert", "질병 발병!", "주민에게 독감(Flu)이 발병했습니다. 의료 침상 휴양과 의사의 처치가 필요합니다.")
				sim.push_audio("raid")
				return {"ok": true, "message": "독감(Flu)이 발병했습니다. 의료 침상에서 치료하세요."}
			return {"ok": false, "message": "이미 해당 질병을 앓고 있습니다."}
		"caravan":
			var dest_name := str(p.get("destName", "외지인 시민 정착지"))
			var dest_node := str(p.get("destNodeId", "outlander"))
			var dist := float(p.get("distance", 2.5))
			var pids: Array = p.get("pawns", [str(sim.colonists[1]["id"])] if sim.colonists.size() > 1 else [])
			var cv := sim.story.form_caravan(100, 104, dist, pids, {"Silver": 120, "MealSurvivalPack": 4}, sim.clock)
			cv["destName"] = dest_name
			cv["destNodeId"] = dest_node
			cv["progress"] = float(p.get("initialProgress", 0.22))
			_add_log("info", "월드 상단 파견", "%s 방면(%.1f 타일)으로 교역 상단을 파견했습니다." % [dest_name, dist])
			sim.push_audio("trader")
			return {"ok": true, "message": "%s 방면으로 월드 상단을 파견했습니다." % dest_name}
		"surgery":
			var pat := _find_pawn(str(p.get("patientId", "")))
			if pat.is_empty() and not sim.colonists.is_empty():
				pat = sim.colonists[0]
			var doc := _find_pawn(str(p.get("doctorId", "")))
			if doc.is_empty():
				doc = sim.colonists[2] if sim.colonists.size() > 2 else (sim.colonists[0] if not sim.colonists.is_empty() else {})
			var bdef := str(p.get("bionic", "BionicArm"))
			var sres := sim.perform_bionic_surgery(doc, pat, bdef)
			if bool(sres.get("ok", false)):
				_add_log("info", "바이오닉 수술 완료", str(sres.get("message", "")))
			return sres
		"switchBiome":
			var next_biome := str(p.get("biome", "Desert"))
			var seed_val := int(p.get("seed", 314159))
			sim = RWorldSimulation.new(seed_val, 44, 30, next_biome)
			sim.auto_cook_enabled = _auto_cook
			sim.meal_target_count = _meal_target
			sim.setup_crashlanded_colony()
			_logs.clear()
			var bko := str(RWorldSimulation.BIOME_SPECS.get(next_biome, {}).get("label", next_biome))
			_add_log("info", "바이옴 정착지 생성", "%s(%s) 바이옴에 새 정착지를 설립했습니다." % [bko, next_biome])
			_catalog_cache = _build_catalog()
			return {"ok": true, "biome": next_biome, "message": "%s 바이옴 지도를 생성했습니다." % bko}
		"assembleShip":
			var ax := int(p.get("x", 24))
			var ay := int(p.get("y", 10))
			var ares := sim.assemble_starship(Vector2i(ax, ay))
			if bool(ares.get("ok", false)):
				_add_log("info", "우주선 조립", str(ares.get("message", "")))
			return ares
		"startReactor":
			var rres := sim.start_ship_reactor()
			if bool(rres.get("ok", false)):
				_add_log("alert", "우주선 반응로 가동", str(rres.get("message", "")))
			return rres
		"launchShip":
			var lres := sim.launch_starship(bool(p.get("force", false)))
			if bool(lres.get("ok", false)):
				_add_log("info", "우주선 탈출 성공!", str(lres.get("message", "")))
			return lres
		"setHour":
			var hr := clampi(int(p.get("hour", 22)), 0, 23)
			sim.clock.ticks_abs_offset = hr * RWorldClock.TICKS_PER_HOUR - (sim.clock.ticks_game % RWorldClock.TICKS_PER_DAY)
			sim.env.compute_outdoor_temp(sim.clock)
			sim.map.update_glow_grid(sim.clock.cur_sky_glow())
			return {"ok": true, "hour": hr, "message": "시각을 %02d:00로 설정했습니다." % hr}
		"giftFaction":
			var f_id := str(p.get("faction", "OutlanderCivil"))
			var cost_s := int(p.get("silver", 100))
			if sim.map.count_item_everywhere("Silver") < cost_s:
				return {"ok": false, "message": "은화가 부족합니다 (%d 필요)." % cost_s}
			sim.map.consume_items("Silver", cost_s)
			var f_after := sim.story.adjust_goodwill(f_id, 20)
			var f_lbl := str(FACTION_KO.get(f_id, f_id))
			_add_log("info", "외교 선물 전달", "%s에 은화 %d을 보내 우호도가 %+d(%s)가 됐습니다." % [f_lbl, cost_s, int(f_after.get("goodwill", 0)), str(f_after.get("relation", "Neutral"))])
			sim.push_audio("buy")
			return {"ok": true, "message": "%s 우호도 +20 (현재 %+d)" % [f_lbl, int(f_after.get("goodwill", 0))]}
		"priority":
			var pawn := _find_pawn(str(p.get("id", "")))
			if pawn.is_empty():
				return {"ok": false, "message": "주민을 찾을 수 없습니다."}
			var work_key := str(p.get("work", ""))
			var wtype := str(JOB_KEY_TO_WORKTYPE.get(work_key, work_key))
			pawn["work_priorities"][wtype] = clampi(int(p.get("value", 0)), 0, 4)
			return {"ok": true, "message": "작업 우선순위를 변경했습니다."}
		"research":
			var rid := str(p.get("id", ""))
			if sim.production.unlocked_research.has(rid):
				return {"ok": false, "message": "이미 완료된 연구입니다."}
			if not sim.production.can_research(rid):
				return {"ok": false, "message": "선행 연구가 필요합니다."}
			sim.production.current_research = rid
			var lbl := sim.db.get_def_label("ResearchProjectDef", rid, "ko")
			_add_log("info", "연구 변경", "%s 연구를 시작합니다." % lbl)
			sim.push_audio("click")
			return {"ok": true, "message": "%s 연구를 선택했습니다." % lbl}
		"draft":
			var pawn := _find_pawn(str(p.get("id", "")))
			if pawn.is_empty():
				return {"ok": false, "message": "주민을 찾을 수 없습니다."}
			pawn["drafted"] = bool(p.get("value", not bool(pawn.get("drafted", false))))
			sim.ai.release_all_for(str(pawn["id"]))
			pawn["job"] = null
			pawn["attack_target_id"] = ""
			sim.push_audio("draft")
			return {"ok": true, "message": "%s 징집 상태 전환" % str(pawn["name"])}
		"attack":
			var pawn := _find_pawn(str(p.get("id", "")))
			if pawn.is_empty():
				return {"ok": false, "message": "주민을 찾을 수 없습니다."}
			pawn["attack_target_id"] = str(p.get("targetId", ""))
			return {"ok": true, "message": "%s 사격 목표를 지정했습니다." % str(pawn["name"])}
		"moveGroup", "move":
			var ids: Array = p.get("ids", [str(p.get("id", ""))])
			var target := Vector2i(int(p.get("x", 0)), int(p.get("y", 0)))
			var moved := 0
			for idx_i in range(ids.size()):
				var pawn := _find_pawn(str(ids[idx_i]))
				if pawn.is_empty():
					continue
				var dest := target + Vector2i(idx_i % 2, int(idx_i / 2))
				if not sim.map.is_passable(dest):
					dest = target
				var start := Vector2i(int(floor(float(pawn["x"]))), int(floor(float(pawn["y"]))))
				var path := sim.map.find_path(start, dest, false)
				pawn["job"] = {"type": "Goto", "stage": "goto", "target_cell": dest, "path": path, "progress": 0.0, "total": 1.0}
				moved += 1
			return {"ok": moved > 0, "count": moved, "message": "%d명 이동 명령을 내렸습니다." % moved}
		"hold":
			var pawn := _find_pawn(str(p.get("id", "")))
			if not pawn.is_empty():
				pawn["job"] = null
				return {"ok": true, "message": "현재 위치를 사수합니다."}
			return {"ok": false, "message": "주민을 찾을 수 없습니다."}
		"raid":
			var spawned := sim.spawn_raid(float(p.get("points", 120.0)))
			_add_log("alert", "해적 습격 발생!", "동쪽 경계에서 해적 습격자 %d명이 침입했습니다. 포탑·함정 방어선 뒤로 주민을 배치하세요." % spawned.size())
			return {"ok": true, "count": spawned.size(), "message": "해적 습격자 %d명이 접근 중입니다!" % spawned.size()}
		"mechRaid":
			var spawned := sim.spawn_mechanoid_raid(float(p.get("points", 240.0)))
			_add_log("alert", "메카노이드 군집 습격!", "사이더·랜서·센티피드 %d기가 침입했습니다! 박격포 포격을 지시하세요." % spawned.size())
			return {"ok": true, "count": spawned.size(), "message": "메카노이드 %d기가 접근 중입니다!" % spawned.size()}
		"fireMortar":
			var tx := int(p.get("x", 24))
			var ty := int(p.get("y", 13))
			var sh_type := str(p.get("shellType", "Shell_HighExplosive"))
			var mres := sim.fire_mortar(Vector2i(tx, ty), sh_type)
			if bool(mres.get("ok", false)):
				_add_log("info", "박격포 포격", str(mres.get("message", "")))
			return mres
		"capture":
			var cres := sim.capture_raider(str(p.get("raiderId", "")))
			if bool(cres.get("ok", false)):
				_add_log("info", "포로 생포", str(cres.get("message", "")))
			return cres
		"recruit":
			var rres := sim.recruit_prisoner(str(p.get("prisonerId", "")))
			if bool(rres.get("ok", false)):
				_add_log("info", "포로 포섭 완료", str(rres.get("message", "")))
			return rres
		"wardenChat":
			var pr_id := str(p.get("prisonerId", ""))
			var warden: Dictionary = sim.colonists[1] if sim.colonists.size() > 1 else (sim.colonists[0] if not sim.colonists.is_empty() else {})
			for pr in sim.prisoners:
				if str(pr.get("id", "")) == pr_id:
					return sim.warden_chat(warden, pr)
			return {"ok": false, "message": "포로를 찾을 수 없습니다."}
		"prisonerBed":
			var cell := Vector2i(int(p.get("x", -1)), int(p.get("y", -1)))
			var ci := sim.map.idx(cell)
			if sim.map.buildings.has(ci):
				var val := bool(p.get("value", true))
				sim.map.buildings[ci]["prisoner"] = val
				if val:
					sim.map.buildings[ci]["medical"] = false
				return {"ok": true, "message": "포로 침대로 지정했습니다." if val else "일반 침대로 변경했습니다."}
			return {"ok": false, "message": "침대가 없습니다."}
		"dismissLetter":
			sim.dismiss_letter(str(p.get("id", "")))
			return {"ok": true, "message": "알림 편지를 닫았습니다."}
		"ignite":
			var cell := Vector2i(int(p.get("x", 10)), int(p.get("y", 10)))
			var ok := sim.ecology.ignite_cell(sim.map, cell, float(p.get("size", 0.75)))
			if ok:
				_add_log("alert", "화재 발생!", "(%d, %d) 지점에 화재가 발생했습니다. 소방 우선순위 주민이 진화에 나섭니다." % [cell.x, cell.y])
				sim.push_audio("raid")
				return {"ok": true, "message": "(%d, %d)에 화재가 발생했습니다." % [cell.x, cell.y]}
			return {"ok": false, "message": "가연성 물체가 없는 칸입니다."}
		"spawnTrader":
			var tr := sim.story.spawn_trader("Caravan_Outlander_BulkGoods", sim.clock)
			tr["x"] = 14.8
			tr["y"] = 18.2
			_add_log("info", "교역 상단 도착", "외지인 원자재 상단과 짐꾼 머팔로가 도착했습니다. 교역 탭에서 은화로 거래하세요.")
			sim.push_audio("trader")
			return {"ok": true, "message": "교역 상단이 도착했습니다."}
		"equip":
			var pawn := _find_pawn(str(p.get("id", "")))
			var item_k := str(p.get("item", ""))
			if pawn.is_empty():
				return {"ok": false, "message": "주민을 찾을 수 없습니다."}
			var def_n := str(RESOURCE_KEY_TO_DEF.get(item_k, item_k))
			if item_k == "rifle":
				pawn["equipment"]["primary"] = {"defName": def_n, "stuff": "", "quality": "Normal", "hp": 100.0}
				return {"ok": true, "message": "%s 무기를 장착했습니다." % sim.db.get_def_label("ThingDef", def_n, "ko")}
			elif item_k == "armor":
				pawn["equipment"]["apparel"] = [{"defName": def_n, "stuff": "", "quality": "Normal", "hp": 200.0}]
				return {"ok": true, "message": "%s 방어구를 착용했습니다." % sim.db.get_def_label("ThingDef", def_n, "ko")}
			return {"ok": true, "message": "장비를 확인했습니다."}
		"unequip":
			var pawn := _find_pawn(str(p.get("id", "")))
			var slot := str(p.get("slot", ""))
			if pawn.is_empty():
				return {"ok": false, "message": "주민을 찾을 수 없습니다."}
			if slot == "weapon":
				pawn["equipment"]["primary"] = null
			elif slot == "armor":
				pawn["equipment"]["apparel"] = []
			return {"ok": true, "message": "장비를 해제했습니다."}
		"medicalBed":
			var cell := Vector2i(int(p.get("x", -1)), int(p.get("y", -1)))
			var ci := sim.map.idx(cell)
			if sim.map.buildings.has(ci):
				sim.map.buildings[ci]["medical"] = bool(p.get("value", true))
				sim.env.rebuild_rooms(sim.map)
				return {"ok": true, "message": "의료 침상 설정을 변경했습니다."}
			return {"ok": false, "message": "침대가 없습니다."}
		"tend", "rescue":
			var doc := _find_pawn(str(p.get("id", "")))
			var pat := _find_pawn(str(p.get("targetId", "")))
			if doc.is_empty() or pat.is_empty():
				return {"ok": false, "message": "대상 주민을 찾을 수 없습니다."}
			var med := "MedicineIndustrial" if sim.map.count_item_everywhere("MedicineIndustrial") > 0 else ""
			if not med.is_empty():
				sim.map.consume_items(med, 1)
			var q := sim.health.tend_pawn(doc, pat, med)
			return {"ok": true, "message": "%s 치료 완료 (품질 %d%%)" % [str(pat["name"]), int(q * 100.0)]}
		"schedule":
			var pawn := _find_pawn(str(p.get("id", "")))
			var hr := clampi(int(p.get("hour", 0)), 0, 23)
			var mode_map := {"anything": "Anything", "work": "Work", "sleep": "Sleep", "recreation": "Joy"}
			if not pawn.is_empty():
				pawn["timetable"][hr] = str(mode_map.get(str(p.get("mode", "anything")), "Anything"))
				return {"ok": true, "message": "일정을 변경했습니다."}
			return {"ok": false, "message": "주민을 찾을 수 없습니다."}
		"schedulePreset":
			var pawn := _find_pawn(str(p.get("id", "")))
			var preset := str(p.get("preset", "balanced"))
			if not pawn.is_empty():
				for h in range(24):
					if preset == "free":
						pawn["timetable"][h] = "Anything"
					elif preset == "night":
						pawn["timetable"][h] = "Sleep" if (h >= 10 and h < 18) else ("Joy" if (h >= 6 and h < 8) else "Work")
					else:
						pawn["timetable"][h] = "Sleep" if (h >= 22 or h < 6) else ("Joy" if (h >= 18 and h < 20) else "Anything")
				return {"ok": true, "message": "일정 프리셋을 적용했습니다."}
			return {"ok": false, "message": "주민을 찾을 수 없습니다."}
		"autoCook":
			_auto_cook = bool(p.get("value", _auto_cook))
			if p.has("target"):
				_meal_target = clampi(int(p["target"]), 1, 100)
			sim.auto_cook_enabled = _auto_cook
			sim.meal_target_count = _meal_target
			return {"ok": true, "message": "자동 조리 설정을 반영했습니다."}
		"autoRepair":
			_auto_repair = bool(p.get("value", _auto_repair))
			return {"ok": true, "message": "자동 수리 설정을 반영했습니다."}
		"bill":
			var bench_id := _first_bench_id()
			if bench_id.is_empty():
				return {"ok": false, "message": "제작 작업대를 먼저 건설하세요."}
			var rec_id := str(RECIPE_KEY_TO_DEF.get(str(p.get("recipeId", "")), str(p.get("recipeId", ""))))
			var mode := "DoXTimes" if str(p.get("mode", "count")) == "count" else "DoUntilYouHaveX"
			var target := int(p.get("target", 1))
			var paused := bool(p.get("paused", false))
			var bills: Array = sim.production.bills_by_bench.get(bench_id, [])
			for b in bills:
				if str(b.get("recipeId", "")) == rec_id:
					b["repeatMode"] = mode
					b["targetCount"] = target
					b["paused"] = paused
					return {"ok": true, "message": "제작 주문을 갱신했습니다."}
			sim.production.add_bill(bench_id, rec_id, mode, target)
			return {"ok": true, "message": "제작 주문을 등록했습니다."}
		"trade":
			var side := str(p.get("side", "buy"))
			var rkey := str(p.get("type", "steel"))
			var def_name := str(RESOURCE_KEY_TO_DEF.get(rkey, rkey))
			var cnt := int(p.get("count", 1))
			var neg: Dictionary = sim.colonists[0] if not sim.colonists.is_empty() else {}
			if sim.story.active_trader.is_empty():
				var tr := sim.story.spawn_trader("Caravan_Outlander_BulkGoods", sim.clock)
				tr["x"] = 14.8
				tr["y"] = 18.2
			var tr_res := sim.story.execute_trade(side, def_name, cnt, neg, sim.map, Vector2i(13, 15), sim.clock)
			if bool(tr_res.get("ok", false)):
				sim.push_audio("buy")
				var lbl := sim.db.get_def_label("ThingDef", def_name, "ko")
				_add_log("info", "교역 완료", "%s %d개 %s (은화 %+d)" % [lbl, cnt, "구매" if side == "buy" else "판매", int(tr_res.get("silverDelta", 0))])
			return tr_res
		"prioritize":
			var pawn := _find_pawn(str(p.get("id", "")))
			var cell := Vector2i(int(p.get("x", -1)), int(p.get("y", -1)))
			if pawn.is_empty() or not sim.map.in_bounds(cell):
				return {"ok": false, "message": "주민 또는 위치가 올바르지 않습니다."}
			var ci := sim.map.idx(cell)
			var start := Vector2i(int(floor(float(pawn["x"]))), int(floor(float(pawn["y"]))))
			sim.ai.release_all_for(str(pawn["id"]))
			if sim.map.fire_grid.has(ci):
				pawn["job"] = {"type": "FightFire", "stage": "goto", "target_cell": cell, "path": sim.map.find_path(start, cell, true, true, false), "progress": 0.0, "total": 100.0}
				return {"ok": true, "message": "%s에게 화재 진압을 우선 지시했습니다." % str(pawn["name"])}
			if sim.map.blueprints.has(ci):
				pawn["job"] = {"type": "Construct", "stage": "goto", "target_cell": cell, "path": sim.map.find_path(start, cell, true), "progress": 0.0, "total": 100.0}
				return {"ok": true, "message": "%s에게 건설을 우선 지시했습니다." % str(pawn["name"])}
			if sim.map.buildings.has(ci) and (str(sim.map.buildings[ci].get("defName", "")) == "Granite" or str(sim.map.buildings[ci].get("defName", "")).begins_with("Mineable")):
				sim.map.designations[ci] = "Mine"
				pawn["job"] = {"type": "Mine", "stage": "goto", "target_cell": cell, "path": sim.map.find_path(start, cell, true), "progress": 0.0, "total": 180.0}
				return {"ok": true, "message": "%s에게 채광을 우선 지시했습니다." % str(pawn["name"])}
			if sim.map.plants.has(ci):
				sim.map.designations[ci] = "CutPlant"
				pawn["job"] = {"type": "CutPlant", "stage": "goto", "target_cell": cell, "path": sim.map.find_path(start, cell, false), "progress": 0.0, "total": 140.0}
				return {"ok": true, "message": "%s에게 벌목·채집을 우선 지시했습니다." % str(pawn["name"])}
			return {"ok": true, "message": "우선 작업을 요청했습니다."}
		_:
			return {"ok": true, "message": "명령을 처리했습니다."}


func _build_catalog() -> Dictionary:
	var bld_cat: Dictionary = {}
	for k in BUILDING_KEY_TO_DEF.keys():
		var dn := str(BUILDING_KEY_TO_DEF[k])
		var td := sim.db.get_def("ThingDef", dn)
		var cost: Dictionary = {}
		if td.get("costList") is Dictionary:
			for ck in td["costList"].keys():
				cost[_rev_res(str(ck))] = int(td["costList"][ck])
		var sc := int(td.get("costStuffCount", 0))
		if sc > 0:
			var stuff_key := "steel" if dn in ["Turret_MiniTurret", "TrapSpike"] else "wood"
			cost[stuff_key] = int(cost.get(stuff_key, 0)) + sc
		bld_cat[k] = {
			"label": sim.db.get_def_label("ThingDef", dn, "ko"),
			"defName": dn,
			"cost": cost,
			"work": int(sim.stats.get_thing_stat(dn, "WorkToBuild", "WoodLog")),
			"hp": int(sim.stats.get_thing_stat(dn, "MaxHitPoints", "WoodLog")),
		}

	var res_cat: Dictionary = {}
	for k in RESOURCE_KEY_TO_DEF.keys():
		res_cat[k] = sim.db.get_def_label("ThingDef", str(RESOURCE_KEY_TO_DEF[k]), "ko")

	var research_cat: Dictionary = {}
	for rid in RESEARCH_IDS:
		var rd := sim.db.get_def("ResearchProjectDef", rid)
		var loc := sim.db.get_def_i18n("ResearchProjectDef", rid, "ko")
		research_cat[rid] = {
			"label": str(loc.get("label", rd.get("label", rid))),
			"points": int(rd.get("baseCost", 500)),
			"requires": rd.get("prerequisites", []),
			"description": str(loc.get("description", rd.get("description", ""))),
		}

	var recipes_cat: Dictionary = {}
	for rk in RECIPE_KEY_TO_DEF.keys():
		var rdn := str(RECIPE_KEY_TO_DEF[rk])
		var rec := sim.db.get_catalog_item("recipes", rdn)
		var cost: Dictionary = {}
		if rec.get("costList") is Dictionary:
			for ck in rec["costList"].keys():
				cost[_rev_res(str(ck))] = int(rec["costList"][ck])
		var target_dn := str(RESOURCE_KEY_TO_DEF[rk])
		recipes_cat[rk] = {
			"label": sim.db.get_def_label("ThingDef", target_dn, "ko"),
			"output": rk,
			"count": 1,
			"cost": cost,
			"work": int(rec.get("workAmount", 450)),
			"description": "Defs 레시피: %s" % rdn,
		}

	var trade_prices: Dictionary = {}
	for rk in ["wood", "steel", "rawfood", "meals", "medicine", "tool", "armor", "rifle"]:
		var dn := str(RESOURCE_KEY_TO_DEF[rk])
		trade_prices[rk] = {
			"buy": maxi(1, int(round(sim.story.compute_trade_price(dn, "buy")))),
			"sell": maxi(1, int(round(sim.story.compute_trade_price(dn, "sell")))),
		}

	return {
		"buildings": bld_cat,
		"research": research_cat,
		"resources": res_cat,
		"jobs": {
			"doctor": "치료", "warden": "간수", "rescue": "기본", "firefight": "소방", "build": "건설",
			"grow": "농사", "cook": "조리", "haul": "운반", "clean": "청소", "harvest": "벌목·채집",
			"mine": "채광", "hunt": "사냥", "handle": "조련", "research": "연구", "craft": "제작",
		},
		"recipes": recipes_cat,
		"equipment": {
			"rifle": {"slot": "weapon", "label": res_cat["rifle"]},
			"armor": {"slot": "armor", "label": res_cat["armor"]},
			"tool": {"slot": "tool", "label": res_cat["tool"]},
		},
		"trade_prices": trade_prices,
		"schedule_modes": {"anything": "자율", "work": "작업", "sleep": "수면", "recreation": "여가"},
		"schedule_presets": {},
	}


func _build_snapshot() -> Dictionary:
	var tiles: Array = []
	var indoor_beds := 0
	var cold_storage := false
	var cell_to_net: Dictionary = {}
	for net in sim.env.power_nets:
		for mi in net.get("members", []):
			cell_to_net[int(mi)] = int(net["id"])

	for y in range(sim.map.height):
		for x in range(sim.map.width):
			var c := Vector2i(x, y)
			var ci := sim.map.idx(c)
			var b_out: Variant = null
			var feat_out: Variant = null
			var amt_out := 0
			if sim.map.buildings.has(ci):
				var b: Dictionary = sim.map.buildings[ci]
				var bdn := str(b["defName"])
				var btype := str(DEF_TO_BUILDING_KEY.get(bdn, "wall"))
				if btype == "bed" and sim.map.is_roofed(c):
					indoor_beds += 1
				if bdn.begins_with("Mineable"):
					feat_out = "ore"
					amt_out = 40 if bdn == "MineableSteel" else 2
				b_out = {
					"id": str(b["id"]),
					"type": btype,
					"defName": bdn,
					"stuff": str(b.get("stuff", "")),
					"quality": str(b.get("quality", "Normal")),
					"opened": bool(b.get("opened", false)),
					"full": bool(b.get("full", false)),
					"hasPod": bool(b.get("has_pod", false)),
					"fermentProgress": float(b.get("ferment_progress", 0.0)),
					"drillProgress": float(b.get("drill_progress", 0.0)),
					"rotation": int(b.get("rotation", 0)),
					"variant": int(b.get("variant", 0)),
					"aimAngle": float(b.get("aim_angle", 0.0)),
					"armed": bool(b.get("armed", true)),
					"loaded": bool(b.get("loaded", true)),
					"hostileMech": bool(b.get("hostile_mech", false)),
					"hostileSiege": bool(b.get("hostile_siege", false)),
					"siegeShells": int(b.get("siege_shells", 0)),
					"empDisabledTicks": int(b.get("emp_disabled_ticks", 0)),
					"empStunTicks": int(b.get("emp_stun_ticks", 0)),
					"shieldRadius": float(b.get("shield_radius", 0.0)),
					"hp": float(b.get("hp", 100.0)),
					"maxHp": float(b.get("maxHp", 100.0)),
					"complete": true,
					"progress": 1.0,
					"powered": bool(b.get("powered", false)),
					"fuel": float(b.get("fuel", 0.0)),
					"networkId": cell_to_net.get(ci, null),
					"charge": float(b.get("stored_energy", 0.0)) * 30.0,
					"medical": bool(b.get("medical", false)),
					"prisoner": bool(b.get("prisoner", false)),
				}
			elif sim.map.blueprints.has(ci):
				var bp: Dictionary = sim.map.blueprints[ci]
				var bdn := str(bp["defName"])
				b_out = {
					"id": "bp_%d" % ci,
					"type": str(DEF_TO_BUILDING_KEY.get(bdn, "wall")),
					"defName": bdn,
					"stuff": str(bp.get("stuff", "")),
					"hp": 10.0,
					"maxHp": 100.0,
					"complete": false,
					"progress": clampf(float(bp.get("workDone", 0.0)) / maxf(float(bp.get("workTotal", 100.0)), 1.0), 0.0, 1.0),
				}
			var zone_s := sim.map.zone_grid[ci]
			var zone_out: Variant = "farm" if zone_s == "growing" else ("stockpile" if zone_s == "stockpile" else null)
			if zone_out == "stockpile" and sim.map.temp_grid[ci] < 10.0:
				cold_storage = true

			var plant_def := ""
			var plant_growth := 0.0
			var crop_out: Variant = null
			if sim.map.plants.has(ci):
				plant_def = str(sim.map.plants[ci].get("defName", ""))
				plant_growth = float(sim.map.plants[ci].get("growth", 0.0))
				if plant_def == "Plant_TreeOak":
					feat_out = "tree"
					amt_out = 25
				elif plant_def == "Plant_Berry":
					feat_out = "berry"
					amt_out = 8
				else:
					crop_out = {"growth": plant_growth, "defName": plant_def}

			var t_def := sim.map.terrain_grid[ci]
			var t_simple := "soil"
			if t_def == "WaterShallow":
				t_simple = "water"
			elif t_def == "Bridge":
				t_simple = "soil"
			elif t_def == "Gravel":
				t_simple = "stone"
			elif t_def == "Soil" or t_def == "MossyTerrain":
				t_simple = "grass"

			var des_out: Variant = null
			if sim.map.designations.has(ci):
				var dv := str(sim.map.designations[ci])
				des_out = "mine" if dv == "Mine" else ("chop" if dv == "CutPlant" else "harvest")

			var rid := sim.map.room_id_grid[ci]
			var rinfo: Dictionary = sim.env.rooms.get(rid, {})
			var r_imp := float(rinfo.get("impressiveness", 0.0))
			var r_role := str(rinfo.get("role", "None"))
			var r_lbl := str(rinfo.get("impressiveness_label", ""))
			var fire_val := float(sim.map.fire_grid[ci]["size"]) / RWorldEcology.FIRE_MAX_SIZE if sim.map.fire_grid.has(ci) else 0.0
			var mg_elev := 0.35
			var mg_fert := 0.55
			var mg_cave := 0.0
			if not sim.mapgen_info.is_empty():
				var eg: PackedFloat32Array = sim.mapgen_info.get("elevationGrid", PackedFloat32Array())
				var fg: PackedFloat32Array = sim.mapgen_info.get("fertilityGrid", PackedFloat32Array())
				var cg: PackedFloat32Array = sim.mapgen_info.get("caveGrid", PackedFloat32Array())
				if ci < eg.size():
					mg_elev = eg[ci]
				if ci < fg.size():
					mg_fert = fg[ci]
				if ci < cg.size():
					mg_cave = cg[ci]
			tiles.append({
				"x": x,
				"y": y,
				"terrain": t_simple,
				"terrainDef": t_def,
				"feature": feat_out,
				"amount": amt_out,
				"zone": zone_out,
				"crop": crop_out,
				"plantDef": plant_def,
				"plantGrowth": plant_growth,
				"building": b_out,
				"designation": des_out,
				"roofed": sim.map.is_roofed(c),
				"roofType": str(sim.map.roof_grid[ci]) if ci < sim.map.roof_grid.size() else "",
				"elevation": mg_elev,
				"fertility": mg_fert,
				"cave": mg_cave,
				"roomId": rid,
				"roomRole": r_role,
				"roomImpressiveness": r_imp,
				"roomLabel": r_lbl,
				"temperature": sim.map.temp_grid[ci],
				"fire": fire_val,
				"burned": false,
			})

	var items_out: Array = []
	for ci in sim.map.items_by_cell.keys():
		var cc := sim.map.cell_from_idx(int(ci))
		for it in sim.map.items_by_cell[ci]:
			var dn := str(it.get("defName", ""))
			items_out.append({
				"id": str(it.get("id", "")),
				"x": cc.x,
				"y": cc.y,
				"type": _rev_res(dn),
				"defName": dn,
				"count": int(it.get("count", 1)),
			})

	var filth_out: Array = []
	for ci in sim.map.filth_grid.keys():
		var cc := sim.map.cell_from_idx(int(ci))
		var fl: Dictionary = sim.map.filth_grid[ci]
		filth_out.append({"x": cc.x, "y": cc.y, "kind": str(fl.get("kind", "blood")), "count": int(fl.get("count", 1)), "variant": int(fl.get("variant", 0))})

	var res_counts: Dictionary = {}
	for rk in RESOURCE_KEY_TO_DEF.keys():
		res_counts[rk] = sim.map.count_item_everywhere(str(RESOURCE_KEY_TO_DEF[rk]))
	res_counts["meals"] = int(res_counts["meals"]) + sim.map.count_item_everywhere("MealSimple") + sim.map.count_item_everywhere("MealFine") + sim.map.count_item_everywhere("MealNutrientPaste")
	res_counts["rawfood"] = int(res_counts["rawfood"]) + sim.map.count_item_everywhere("RawBerries") + sim.map.count_item_everywhere("Meat_Big")

	var col_out: Array = []
	var mood_factors_out: Dictionary = {}
	var downed_cnt := 0
	var palette := ["#edb86c", "#7dc1b3", "#a9ace7"]
	for i in range(sim.colonists.size()):
		var p: Dictionary = sim.colonists[i]
		var caps := sim.health.evaluate_capacities(p)
		if bool(p.get("downed", false)):
			downed_cnt += 1
		col_out.append(_format_pawn_snapshot(p, caps, palette[i % palette.size()], false))
		var m_list: Array = [
			{"id": "base", "label": "기본 기분", "value": 50.0},
			{"id": "pain", "label": "통증", "value": -float(caps["_pain"]) * 25.0},
		]
		for th_item in p.get("thoughts", []):
			if th_item is Dictionary and th_item.has("label"):
				m_list.append({"id": str(th_item.get("defName", "thought")), "label": str(th_item["label"]), "value": float(th_item.get("moodOffset", 0.0))})
		m_list.append({"id": "thoughts", "label": "기억(%d건)" % p.get("thoughts", []).size(), "value": (sim.mind.compute_target_mood(p, caps) - 0.5) * 100.0})
		mood_factors_out[str(p["id"])] = m_list

	var raiders_out: Array = []
	var active_raiders := 0
	for r in sim.raiders:
		var rcaps := sim.health.evaluate_capacities(r)
		if not bool(r.get("dead", false)) and not bool(r.get("downed", false)):
			active_raiders += 1
		raiders_out.append(_format_pawn_snapshot(r, rcaps, "#c85b4b", true))

	var allies_out: Array = []
	for al in sim.allies:
		if bool(al.get("dead", false)):
			continue
		var acaps := sim.health.evaluate_capacities(al)
		allies_out.append(_format_pawn_snapshot(al, acaps, "#52a8d8", false))

	var animals_out: Array = []
	for a in sim.animals:
		if bool(a.get("dead", false)):
			continue
		var sp := str(a.get("species", "Deer"))
		var info: Dictionary = RWorldSimulation.ANIMAL_SPECIES.get(sp, RWorldSimulation.ANIMAL_SPECIES["Deer"])
		animals_out.append({
			"id": str(a["id"]),
			"species": sp,
			"sprite": str(info["sprite"]),
			"name": str(a["name"]),
			"x": float(a["x"]),
			"y": float(a["y"]),
			"facing": str(a.get("facing", "south")),
			"hp": float(a.get("hp", 50.0)),
			"maxHp": float(a.get("maxHp", 50.0)),
			"tamed": bool(a.get("tamed", false)),
			"trainedGuard": bool(a.get("trained_guard", false)),
			"manhunter": bool(a.get("manhunter", false)),
			"designatedHunt": bool(a.get("designated_hunt", false)),
			"designatedTame": bool(a.get("designated_tame", false)),
			"chemfuelFullness": float(a.get("chemfuel_fullness", 0.0)),
		})

	var prisoners_out: Array = []
	for pr in sim.prisoners:
		var pcaps := sim.health.evaluate_capacities(pr)
		var pout := _format_pawn_snapshot(pr, pcaps, "#d4843b", false)
		pout["prisoner"] = true
		pout["resistance"] = float(pr.get("resistance", 6.0))
		prisoners_out.append(pout)

	var refugees_out: Array = []
	for rf in sim.refugees:
		if bool(rf.get("dead", false)):
			continue
		var rfcaps := sim.health.evaluate_capacities(rf)
		var rfout := _format_pawn_snapshot(rf, rfcaps, "#5d88b8", false)
		rfout["refugee"] = true
		refugees_out.append(rfout)

	var projectiles_out: Array = sim.projectiles.duplicate(true)
	var letters_out: Array = sim.letters.duplicate(true)

	var gen_w := 0.0
	var dem_w := 0.0
	var sto_wd := 0.0
	var max_wd := 0.0
	for net in sim.env.power_nets:
		gen_w += float(net["generation_w"])
		dem_w += float(net["demand_w"])
		sto_wd += float(net["stored_wd"])
		max_wd += float(net["max_wd"])

	var bills_state: Dictionary = {}
	var crafted_state: Dictionary = {}
	var bench_id := _first_bench_id()
	for rk in RECIPE_KEY_TO_DEF.keys():
		bills_state[rk] = {"mode": "count", "target": 0, "paused": false}
		crafted_state[rk] = 0
		if not bench_id.is_empty():
			for b in sim.production.bills_by_bench.get(bench_id, []):
				if str(b.get("recipeId", "")) == str(RECIPE_KEY_TO_DEF[rk]):
					bills_state[rk] = {"mode": "count" if b["repeatMode"] == "DoXTimes" else "maintain", "target": int(b["targetCount"]), "paused": bool(b["paused"])}
					crafted_state[rk] = int(b["doneCount"])

	var visitor_out: Variant = null
	if not sim.story.active_trader.is_empty():
		var t: Dictionary = sim.story.active_trader
		var t_stock: Dictionary = {}
		for rk in RESOURCE_KEY_TO_DEF.keys():
			t_stock[rk] = int(t.get("stock", {}).get(str(RESOURCE_KEY_TO_DEF[rk]), 0))
		var tx := float(t.get("x", 14.8))
		var ty := float(t.get("y", 18.2))
		var pm_list: Array = [{"x": tx + 1.85, "y": ty + 0.10}]
		if int(t.get("pack_muffalo_count", 1)) >= 2:
			pm_list.append({"x": tx + 3.15, "y": ty + 0.35})
		visitor_out = {
			"id": str(t["id"]),
			"name": sim.db.get_def_label("TraderKindDef", str(t.get("defName", "Caravan_Outlander_BulkGoods")), "ko"),
			"phase": "trading",
			"silver": int(t["silver"]),
			"stock": t_stock,
			"x": tx,
			"y": ty,
			"packMuffalo": {"x": tx + 1.85, "y": ty + 0.10},
			"packMuffalos": pm_list,
			"guards": t.get("guards", []),
		}

	var factions_out: Array = []
	for fk in ["OutlanderCivil", "TribeCivil", "OutlanderRough", "Pirate", "Mechanoid"]:
		if sim.story.factions.has(fk):
			var fd: Dictionary = sim.story.factions[fk]
			factions_out.append({
				"id": fk,
				"label": str(FACTION_KO.get(fk, fd.get("label", fk))),
				"goodwill": int(fd.get("goodwill", 0)),
				"relation": str(fd.get("relation", "Neutral")),
				"permanentEnemy": bool(fd.get("permanentEnemy", false)),
			})

	var caravans_out: Array = []
	for cv in sim.story.caravans:
		caravans_out.append({
			"id": str(cv.get("id", "")),
			"destName": str(cv.get("destName", "인접 정착지")),
			"destNodeId": str(cv.get("destNodeId", "outlander")),
			"progress": float(cv.get("progress", 0.0)),
			"arrived": bool(cv.get("arrived", false)),
			"isTransportPod": bool(cv.get("isTransportPod", false)),
			"pawns": cv.get("pawns", []).size(),
		})

	var bionics_out := {
		"BionicArm": sim.map.count_item_everywhere("BionicArm"),
		"BionicLeg": sim.map.count_item_everywhere("BionicLeg"),
		"BionicEye": sim.map.count_item_everywhere("BionicEye"),
	}
	var ship_parts := sim.count_ship_parts()
	var ship_out := {
		"state": sim.ship_reactor_state,
		"progress": sim.ship_charge_progress,
		"parts": ship_parts,
	}
	var biome_ko := str(RWorldSimulation.BIOME_SPECS.get(sim.map.biome_def_name, {}).get("label", sim.map.biome_def_name))
	var wealth := sim.story.compute_colony_wealth(sim.map, sim.colonists)
	var threat_pts := sim.story.default_threat_points(sim.map, sim.colonists)
	var weather_key := "storm" if "Thunder" in sim.ecology.cur_weather else ("snow" if "Snow" in sim.ecology.cur_weather else ("rain" if "Rain" in sim.ecology.cur_weather else ("heat" if "Heat" in sim.ecology.cur_weather else "clear")))
	var ship_progress_bar := sim.ship_charge_progress if sim.ship_reactor_state != "none" else (float(sim.production.unlocked_research.size()) / float(RESEARCH_IDS.size()))
	var rooms_out: Array = []
	var best_room_imp := 0.0
	for r_id in sim.env.rooms.keys():
		var rd: Dictionary = sim.env.rooms[r_id]
		if bool(rd.get("outdoor", true)):
			continue
		var cells_arr: Array = rd.get("cells", [])
		if cells_arr.is_empty():
			continue
		var sum_v := Vector2.ZERO
		for ci_v in cells_arr:
			sum_v += Vector2(sim.map.cell_from_idx(int(ci_v))) + Vector2(0.5, 0.5)
		var center_v := sum_v / float(cells_arr.size())
		var imp_v := float(rd.get("impressiveness", 0.0))
		best_room_imp = maxf(best_room_imp, imp_v)
		rooms_out.append({
			"id": int(r_id),
			"role": str(rd.get("role", "Room")),
			"impressiveness": imp_v,
			"label": str(rd.get("impressiveness_label", "")),
			"beauty": float(rd.get("beauty", 0.0)),
			"wealth": float(rd.get("wealth", 0.0)),
			"cx": center_v.x,
			"cy": center_v.y,
			"size": cells_arr.size(),
		})

	var deep_ores_out: Array = []
	for dci in sim.deep_ore_grid.keys():
		var dcc := sim.map.cell_from_idx(int(dci))
		var od: Dictionary = sim.deep_ore_grid[dci]
		deep_ores_out.append({"x": dcc.x, "y": dcc.y, "defName": str(od.get("defName", "Plasteel")), "count": int(od.get("count", 0))})
	var eff_sky_glow := 0.38 if sim.env.game_condition == "Aurora" else (0.06 if sim.env.game_condition == "Eclipse" else (sim.clock.cur_sky_glow() * 0.48 if sim.env.game_condition == "VolcanicWinter" else (sim.clock.cur_sky_glow() * 0.62 if sim.env.game_condition == "ToxicFallout" else sim.clock.cur_sky_glow())))

	var state := {
		"version": 5,
		"engineMode": "rworld",
		"biome": sim.map.biome_def_name,
		"biomeLabel": biome_ko,
		"gameCondition": sim.env.game_condition,
		"windIntensity": sim.env.wind_intensity,
		"deepOres": deep_ores_out,
		"smokeClouds": sim.smoke_clouds.duplicate(true),
		"uraniumCount": sim.map.count_item_everywhere("Uranium"),
		"jadeCount": sim.map.count_item_everywhere("Jade"),
		"thrumboHornCount": sim.map.count_item_everywhere("ThrumboHorn"),
		"spacerCompCount": sim.map.count_item_everywhere("ComponentSpacer"),
		"shieldBeltCount": sim.map.count_item_everywhere("Apparel_ShieldBelt"),
		"orbitalBeamCount": sim.map.count_item_everywhere("OrbitalTargeterPowerBeam"),
		"shockLanceCount": sim.map.count_item_everywhere("PsychicShockLance"),
		"resurrectorCount": sim.map.count_item_everywhere("MechSerumResurrector"),
		"healerSerumCount": sim.map.count_item_everywhere("MechSerumHealer"),
		"luciferiumCount": sim.map.count_item_everywhere("Luciferium"),
		"bombardmentCount": sim.map.count_item_everywhere("OrbitalTargeterBombardment"),
		"doomsdayCount": sim.map.count_item_everywhere("Gun_DoomsdayRocket"),
		"empShellCount": sim.map.count_item_everywhere("Shell_EMP"),
		"incendiaryShellCount": sim.map.count_item_everywhere("Shell_Incendiary"),
		"antigrainCount": sim.map.count_item_everywhere("Shell_AntigrainWarhead"),
		"foilHelmetCount": sim.map.count_item_everywhere("Apparel_PsychicFoilHelmet"),
		"smokepopBeltCount": sim.map.count_item_everywhere("Apparel_SmokepopBelt"),
		"firefoamPackCount": sim.map.count_item_everywhere("Apparel_FirefoamPopPack"),
		"goJuiceCount": sim.map.count_item_everywhere("GoJuice"),
		"wakeUpCount": sim.map.count_item_everywhere("WakeUp"),
		"penoxycylineCount": sim.map.count_item_everywhere("Penoxycyline"),
		"neutroamineCount": sim.map.count_item_everywhere("Neutroamine"),
		"goldCount": sim.map.count_item_everywhere("Gold"),
		"plasteelCount": sim.map.count_item_everywhere("Plasteel"),
		"pasteCount": sim.map.count_item_everywhere("MealNutrientPaste"),
		"minigunCount": sim.map.count_item_everywhere("Gun_Minigun"),
		"sniperRifleCount": sim.map.count_item_everywhere("Gun_SniperRifle"),
		"ultratechMedCount": sim.map.count_item_everywhere("MedicineUltratech"),
		"graniteBlockCount": sim.map.count_item_everywhere("BlocksGranite"),
		"marbleBlockCount": sim.map.count_item_everywhere("BlocksMarble"),
		"defoliatorShip": {"cell": sim.defoliator_ship_cell.duplicate(true), "radius": sim.defoliator_radius},
		"neurotrainerCount": sim.map.count_item_everywhere("MechSerumNeurotrainer"),
		"researchSpeedFactor": sim.get_research_speed_factor(),
		"seed": sim.clock.rng_state,
		"width": sim.map.width,
		"height": sim.map.height,
		"time": float(sim.clock.ticks_game) / float(RWorldClock.TICKS_PER_REAL_SECOND),
		"skyGlow": eff_sky_glow,
		"weather": weather_key,
		"outsideTemperature": sim.env.outdoor_temp,
		"tiles": tiles,
		"rooms": rooms_out,
		"bestRoomImpressiveness": best_room_imp,
		"ancientDanger": {"state": sim.ancient_danger_state, "rect": sim.ancient_danger_rect.duplicate(true)},
		"colonists": col_out,
		"raiders": raiders_out,
		"allies": allies_out,
		"prisoners": prisoners_out,
		"refugees": refugees_out,
		"animals": animals_out,
		"filth": filth_out,
		"items": items_out,
		"projectiles": projectiles_out,
		"dropPods": sim.drop_pods.duplicate(true),
		"orbitalShip": sim.orbital_ship.duplicate(true),
		"psychicShipCell": sim.psychic_ship_cell.duplicate(true),
		"beerCount": sim.map.count_item_everywhere("Beer"),
		"ambrosiaCount": sim.map.count_item_everywhere("Ambrosia"),
		"chemfuelCount": sim.map.count_item_everywhere("Chemfuel"),
		"letters": letters_out,
		"shellCount": sim.map.count_item_everywhere("Shell_HighExplosive"),
		"bionics": bionics_out,
		"ship": ship_out,
		"worldNodes": sim.world_nodes.duplicate(true),
		"resources": res_counts,
		"effects": sim.effects.duplicate(true),
		"flecks": sim.flecks.duplicate(true),
		"rea": sim.get_rea_telemetry(),
		"mapgen": {
			"active": not sim.mapgen_info.is_empty(),
			"biome": str(sim.mapgen_info.get("biome", sim.map.biome_def_name)),
			"biomeLabel": str(sim.mapgen_info.get("biomeLabel", biome_ko)),
			"hilliness": str(sim.mapgen_info.get("hilliness", "SmallHills")),
			"hillinessLabel": str(sim.mapgen_info.get("hillinessLabel", "낮은 언덕")),
			"seed": int(sim.mapgen_info.get("seed", 0)),
			"hasRiver": bool(sim.mapgen_info.get("hasRiver", true)),
			"hasCaves": bool(sim.mapgen_info.get("hasCaves", false)),
			"strata": sim.mapgen_info.get("strata", ["Granite", "Marble"]),
			"stats": sim.mapgen_info.get("stats", {}),
		},
		"audioEvents": sim.drain_audio_events(),
		"logs": _logs,
		"factions": factions_out,
		"caravans": caravans_out,
		"beaconProgress": ship_progress_bar,
		"victory": sim.victory,
		"gameOver": false,
		"activeRaid": active_raiders > 0,
		"autoCook": _auto_cook,
		"mealTarget": _meal_target,
		"autoRepair": _auto_repair,
		"research": {
			"active": sim.production.current_research,
			"progress": sim.production.research_progress.duplicate(true),
			"unlocked": sim.production.unlocked_research.keys(),
		},
		"industry": {"bills": bills_state, "crafted": crafted_state},
		"trade": {"nextVisitAt": float(sim.story.next_incident_tick) / 60.0, "visitor": visitor_out},
	}

	var threat_label := "우주선 탈출 성공! (승리)" if sim.victory else ("습격 경보! 적 %d명 교전 중" % active_raiders if active_raiders > 0 else "R_world %s · 자산 %d · 동물 %d · 위협 %.0f" % [biome_ko, int(wealth["total"]), animals_out.size(), threat_pts])
	var summary := {
		"day": sim.clock.day_of_quadrum(),
		"hour": sim.clock.day_percent() * 24.0,
		"temperature": int(round(sim.env.outdoor_temp)),
		"threat": threat_label,
		"foodDays": float(res_counts["meals"] + res_counts["rawfood"]) / maxf(float(sim.colonists.size()) * 2.0, 1.0),
		"powerGeneration": int(round(gen_w)),
		"powerDemand": int(round(dem_w)),
		"powerStored": sto_wd,
		"powerCapacity": max_wd,
		"indoorBeds": indoor_beds,
		"coldStorage": cold_storage,
		"spoiled": 0,
		"fireCount": sim.map.fire_grid.size(),
		"downed": downed_cnt,
	}

	var objectives := [
		{"done": indoor_beds >= 3, "label": "실내 침대 3개 확보 (의료 침상 포함)", "detail": "현재 실내 침대 %d개 · Defs 방 판정 연동" % indoor_beds},
		{"done": gen_w > 0.0, "label": "태양광 발전·포탑·축전지 가동", "detail": "발전 %.0fW · 수요 %.0fW · 저장 %.1f/%.0f Wd" % [gen_w, dem_w, sto_wd, max_wd]},
		{"done": int(ship_parts["reactor"]) >= 1 and int(ship_parts["engine"]) >= 1, "label": "탈출 우주선 조립 (반응로·엔진·코어·동면관)", "detail": "반응로 %d · 엔진 %d · AI코어 %d · 동면관 %d" % [int(ship_parts["reactor"]), int(ship_parts["engine"]), int(ship_parts["core"]), int(ship_parts["casket"])]},
		{"done": sim.victory, "label": "우주선 반응로 가동 및 행성 탈출 발사", "detail": "상태: %s · 충전 %d%%" % [sim.ship_reactor_state, int(round(sim.ship_charge_progress * 100.0))]},
	]

	return {
		"state": state,
		"summary": summary,
		"objectives": objectives,
		"catalog": _catalog_cache,
		"mood_factors": mood_factors_out,
	}


func _format_pawn_snapshot(p: Dictionary, caps: Dictionary, fallback_color: String, hostile: bool) -> Dictionary:
	var prios: Dictionary = {}
	for jk in JOB_KEY_TO_WORKTYPE.keys():
		prios[jk] = int(p.get("work_priorities", {}).get(str(JOB_KEY_TO_WORKTYPE[jk]), 0))
	var sched: Array = []
	for mode_s in p.get("timetable", []):
		var low := str(mode_s).to_lower()
		sched.append("recreation" if low == "joy" else low)
	var path_out: Array = []
	if p.get("job") is Dictionary and p["job"].get("path") is Array:
		for pt in p["job"]["path"]:
			if pt is Vector2i:
				path_out.append({"x": pt.x, "y": pt.y})
	var jtype := str(p["job"].get("type", "Wait")) if p.get("job") is Dictionary else "Wait"
	var status_ko := str(JOB_TYPE_KO.get(jtype, jtype))
	var status_str := "사망" if bool(p.get("dead", false)) else ("쓰러짐" if bool(p.get("downed", false)) else ("징집됨" if bool(p.get("drafted", false)) else status_ko))

	var skills_list: Array = []
	var raw_skills: Dictionary = p.get("skills", {})
	for sk in ["Shooting", "Melee", "Construction", "Mining", "Cooking", "Plants", "Animals", "Crafting", "Medicine", "Social", "Intellectual"]:
		if raw_skills.has(sk):
			var sd: Dictionary = raw_skills[sk]
			skills_list.append({
				"id": sk,
				"label": str(SKILL_KO.get(sk, sk)),
				"level": int(sd.get("level", 0)),
				"passion": str(sd.get("passion", "None")),
			})

	var traits_list: Array = []
	for tr in p.get("traits", []):
		if tr is Dictionary:
			var tdn := str(tr.get("defName", ""))
			var t_ko := str(TRAIT_KO.get(tdn, ""))
			if t_ko.is_empty():
				t_ko = sim.db.get_def_label("TraitDef", tdn, "ko")
			traits_list.append(t_ko)

	var hediffs_list: Array = []
	for h in p.get("hediffs", []):
		if h is Dictionary:
			var hdn := str(h.get("defName", ""))
			var part_n := str(h.get("part", "WholeBody"))
			var h_lbl := "고주스 전투 각성 (+50% 이동·무통)" if hdn == "GoJuiceHigh" else ("웨이크업 초집중 각성 (+50% 작업)" if hdn == "WakeUpHigh" else ("페녹시실린 질병 예방 면역" if hdn == "PenoxycylineHigh" else ("루시페륨 초인 나노봇 (+15%)" if hdn == "LuciferiumHigh" else (str(RWorldHealthCombat.BIONIC_SPECS[hdn]["label"]) if RWorldHealthCombat.BIONIC_SPECS.has(hdn) else (sim.db.get_def_label("DamageDef", hdn, "ko") if bool(h.get("injury", false)) else sim.db.get_def_label("HediffDef", hdn, "ko"))))))
			hediffs_list.append({
				"defName": hdn,
				"label": h_lbl,
				"part": sim.db.get_def_label("BodyPartDef", part_n, "ko") if part_n != "WholeBody" else "전신",
				"severity": float(h.get("severity", 0.0)),
				"immunity": float(h.get("immunity", 0.0)),
				"bleed": float(h.get("bleedRate", 0.0)),
				"tended": bool(h.get("tended", false)),
				"bionic": bool(h.get("bionic", false)) or RWorldHealthCombat.BIONIC_SPECS.has(hdn) or hdn in ["LuciferiumHigh", "GoJuiceHigh", "WakeUpHigh", "PenoxycylineHigh"],
			})

	var pri_w: Variant = p.get("equipment", {}).get("primary")
	var weapon_def := str(pri_w.get("defName", "")) if pri_w is Dictionary else ""
	var weapon_q := str(pri_w.get("quality", "Normal")) if pri_w is Dictionary else "Normal"
	var apparel_defs: Array = []
	var apparel_q := "Normal"
	for ap in p.get("equipment", {}).get("apparel", []):
		if ap is Dictionary:
			apparel_defs.append(str(ap.get("defName", "")))
			if str(ap.get("defName", "")) == "Apparel_PowerArmor":
				apparel_q = str(ap.get("quality", "Normal"))
			elif apparel_q == "Normal":
				apparel_q = str(ap.get("quality", "Normal"))

	var carry_out: Variant = null
	if p.get("carry") is Dictionary:
		var cr: Dictionary = p["carry"]
		carry_out = {"type": _rev_res(str(cr.get("defName", ""))), "defName": str(cr.get("defName", "")), "count": int(cr.get("count", 1))}

	var app: Dictionary = p.get("appearance", {})
	return {
		"id": str(p["id"]),
		"name": str(p["name"]),
		"role": str(app.get("role", "해적 습격자" if hostile else "R_world 정착민")),
		"color": str(app.get("apparel_color", fallback_color)),
		"appearance": app,
		"isMechanoid": bool(p.get("is_mechanoid", false)),
		"isBreacher": bool(p.get("is_breacher", false)),
		"mechSprite": str(p.get("mech_sprite", "")),
		"mechDef": str(p.get("mech_def", "")),
		"isInsectoid": bool(p.get("is_insectoid", false)),
		"insectSprite": str(p.get("insect_sprite", "")),
		"insectDef": str(p.get("insect_def", "")),
		"socialMote": _active_social_mote(p),
		"relations": _format_relations(p) if not hostile else [],
		"facing": str(p.get("facing", "south")),
		"mentalState": p.get("mental_state"),
		"x": float(p["x"]),
		"y": float(p["y"]),
		"health": int(round(clampf(float(caps["Consciousness"]) * 100.0, 0.0, 100.0))),
		"maxHp": 100.0,
		"hunger": int(round(float(p.get("needs", {}).get("food", 1.0)) * 100.0)),
		"energy": int(round(float(p.get("needs", {}).get("rest", 1.0)) * 100.0)),
		"mood": int(round(float(p.get("needs", {}).get("mood", 0.7)) * 100.0)),
		"recreation": int(round(float(p.get("needs", {}).get("joy", 0.7)) * 100.0)),
		"bleed": float(caps["_bleed"]),
		"pain": float(caps["_pain"]),
		"dead": bool(p.get("dead", false)),
		"downed": bool(p.get("downed", false)),
		"drafted": bool(p.get("drafted", false)),
		"status": status_str,
		"priorities": prios,
		"schedule": sched,
		"equipment": {
			"weapon": "rifle" if not weapon_def.is_empty() else null,
			"armor": "armor" if not apparel_defs.is_empty() else null,
			"tool": null,
		},
		"weaponDef": weapon_def,
		"weaponQuality": weapon_q,
		"weaponLabel": ("%s (%s)" % [sim.db.get_def_label("ThingDef", weapon_def, "ko"), weapon_q]) if not weapon_def.is_empty() else "맨손",
		"apparelDefs": apparel_defs,
		"apparelQuality": apparel_q,
		"shieldEnergy": float(p.get("shield_energy", 0.0)),
		"shieldMax": float(p.get("shield_max", 0.0)),
		"smokepopReady": bool(p.get("smokepop_ready", false)),
		"empStunTicks": int(p.get("emp_stun_ticks", 0)),
		"inspiration": str(p.get("inspiration", "")),
		"inspirationLabel": str(p.get("inspiration_label", "")),
		"berserkHostile": bool(p.get("berserk_hostile", false)),
		"skills": skills_list,
		"traits": traits_list,
		"hediffs": hediffs_list,
		"capacities": {
			"Consciousness": int(round(float(caps["Consciousness"]) * 100.0)),
			"Moving": int(round(float(caps["Moving"]) * 100.0)),
			"Manipulation": int(round(float(caps["Manipulation"]) * 100.0)),
			"Sight": int(round(float(caps["Sight"]) * 100.0)),
		},
		"job": p.get("job"),
		"path": path_out,
		"carry": carry_out,
		"carriedBy": null,
		"carryingPawnId": null,
		"patientBedId": null,
	}


func _find_pawn(pid: String) -> Dictionary:
	for p in sim.colonists:
		if str(p.get("id", "")) == pid:
			return p
	return {}


func _active_social_mote(p: Dictionary) -> String:
	var sm: Variant = p.get("social_mote")
	if sm is Dictionary and int(sm.get("expires", 0)) > sim.clock.ticks_game:
		return str(sm.get("icon", ""))
	return ""


func _format_relations(p: Dictionary) -> Array:
	var pid := str(p.get("id", ""))
	var out: Array = []
	for other in sim.colonists:
		var oid := str(other.get("id", ""))
		if oid == pid or bool(other.get("dead", false)):
			continue
		var rel := sim.get_social_relation(pid, oid)
		out.append({
			"name": str(other.get("name", "")),
			"relation": str(rel.get("relation", "동료")),
			"opinion": int(rel.get("opinion", 15)),
		})
	return out


func _find_animal(aid: String) -> Dictionary:
	for a in sim.animals:
		if str(a.get("id", "")) == aid:
			return a
	return {}


func _first_bench_id() -> String:
	for b in sim.map.buildings.values():
		var dn := str(b.get("defName", ""))
		if dn in ["TableButcher", "TableMachining", "ElectricStove", "FueledStove"]:
			return str(b["id"])
	return ""


func _rev_res(def_name: String) -> String:
	for k in RESOURCE_KEY_TO_DEF.keys():
		if str(RESOURCE_KEY_TO_DEF[k]) == def_name:
			return k
	if def_name == "MealSimple" or def_name == "MealFine":
		return "meals"
	if def_name == "RawBerries" or def_name == "Meat_Big":
		return "rawfood"
	if def_name == "MedicineHerbal":
		return "medicine"
	if def_name == "ChunkGranite":
		return "steel"
	return "wood"


func _add_log(kind: String, title: String, text: String) -> void:
	var t_sec := float(sim.clock.ticks_game) / 60.0 if sim != null else 0.0
	_logs.push_front({"id": "log_%d" % _logs.size(), "time": t_sec, "kind": kind, "title": title, "text": text})
	if _logs.size() > 80:
		_logs.resize(80)


func _resolve_save_path(path: String) -> String:
	var p := path if path.is_absolute_path() else "user://".path_join(path)
	return ProjectSettings.globalize_path(p)


func _save_json(abs_path: String) -> int:
	var f := FileAccess.open(abs_path, FileAccess.WRITE)
	if f == null:
		return ERR_CANT_OPEN
	f.store_string(JSON.stringify(sim.to_dict()))
	f.close()
	return OK


func _load_json(abs_path: String) -> int:
	if not FileAccess.file_exists(abs_path):
		return ERR_FILE_NOT_FOUND
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(abs_path))
	if not (parsed is Dictionary) or parsed.get("format") != "rworld-sim-save":
		return ERR_PARSE_ERROR
	sim = RWorldSimulation.new()
	sim.from_dict(parsed)
	return OK
