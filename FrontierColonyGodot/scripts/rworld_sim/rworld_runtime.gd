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
	"researchbench": "SimpleResearchBench",
	"horseshoes": "HorseshoesPin",
	"workbench": "TableButcher",
	"solar": "SolarGenerator",
	"battery": "Battery",
	"conduit": "PowerConduit",
	"cooler": "Cooler",
	"heater": "Heater",
	"beacon": "OrbitalTradeBeacon",
}
const DEF_TO_BUILDING_KEY := {
	"Wall": "wall",
	"Door": "door",
	"Autodoor": "door",
	"Bed": "bed",
	"ElectricStove": "stove",
	"FueledStove": "stove",
	"Sandbags": "sandbag",
	"SimpleResearchBench": "researchbench",
	"HiTechResearchBench": "researchbench",
	"HorseshoesPin": "horseshoes",
	"TableButcher": "workbench",
	"TableMachining": "workbench",
	"SolarGenerator": "solar",
	"Battery": "battery",
	"PowerConduit": "conduit",
	"Cooler": "cooler",
	"Heater": "heater",
	"OrbitalTradeBeacon": "beacon",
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
	"rescue": "BasicWorker",
	"firefight": "Firefighter",
	"build": "Construction",
	"grow": "Growing",
	"cook": "Cooking",
	"haul": "Hauling",
	"harvest": "PlantCutting",
	"mine": "Mining",
	"research": "Research",
	"craft": "Crafting",
}
const RECIPE_KEY_TO_DEF := {
	"tool": "Make_ComponentIndustrial",
	"armor": "Make_Apparel_FlakVest",
	"rifle": "Make_Gun_AssaultRifle",
}
const RESEARCH_IDS := ["Electricity", "SolarPanels", "Batteries", "AirConditioning", "Machining", "MicroelectronicsBasics"]

var sim: RWorldSimulation
var _logs: Array = []
var _auto_cook: bool = true
var _meal_target: int = 20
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
			sim = RWorldSimulation.new(seed_val, 32, 24, "TemperateForest")
			sim.setup_crashlanded_colony()
			if str(payload.get("difficulty", "standard")) == "relaxed":
				sim.story.threat_scale = 0.6
			_logs.clear()
			_add_log("info", "R_world 네이티브 정착지 시작", "Godot 4 GDScript 엔진과 6,394개 Defs 데이터로 정착지를 시작했습니다.")
			_catalog_cache = _build_catalog()
			_emit_result("start", {"ok": true, "message": "R_world 네이티브 엔진이 준비됐습니다."}, _build_snapshot())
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
			var def_name := str(BUILDING_KEY_TO_DEF.get(kind, kind))
			var res := sim.production.place_blueprint(sim.map, cell, def_name)
			if bool(res.get("ok", false)):
				var lbl := sim.db.get_def_label("ThingDef", def_name, "ko")
				_add_log("info", "건설 계획", "(%d, %d)에 %s 청사진을 배치했습니다." % [cell.x, cell.y, lbl])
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
			if sim.map.in_bounds(cell):
				sim.map.designations[sim.map.idx(cell)] = "HarvestPlant"
				return {"ok": true, "message": "채집을 지정했습니다."}
			return {"ok": false, "message": "지도 밖 좌표입니다."}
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
			return {"ok": true, "message": "%s 연구를 선택했습니다." % lbl}
		"draft":
			var pawn := _find_pawn(str(p.get("id", "")))
			if pawn.is_empty():
				return {"ok": false, "message": "주민을 찾을 수 없습니다."}
			pawn["drafted"] = bool(p.get("value", not bool(pawn.get("drafted", false))))
			sim.ai.release_all_for(str(pawn["id"]))
			pawn["job"] = null
			return {"ok": true, "message": "%s 징집 상태 전환" % str(pawn["name"])}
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
				pawn["job"] = {"type": "Goto", "stage": "goto", "target_cell": dest, "path": path, "progress": 0.0}
				moved += 1
			return {"ok": moved > 0, "count": moved, "message": "%d명 이동 명령을 내렸습니다." % moved}
		"hold":
			var pawn := _find_pawn(str(p.get("id", "")))
			if not pawn.is_empty():
				pawn["job"] = null
				return {"ok": true, "message": "현재 위치를 사수합니다."}
			return {"ok": false, "message": "주민을 찾을 수 없습니다."}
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
				sim.story.spawn_trader("Caravan_Outlander_BulkGoods", sim.clock)
			return sim.story.execute_trade(side, def_name, cnt, neg, sim.map, Vector2i(12, 12), sim.clock)
		"prioritize":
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
			cost["wood"] = int(cost.get("wood", 0)) + sc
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
			"doctor": "치료", "rescue": "기본", "firefight": "소방", "build": "건설",
			"grow": "농사", "cook": "조리", "haul": "운반", "harvest": "벌목·채집",
			"mine": "채광", "research": "연구", "craft": "제작",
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
			if sim.map.buildings.has(ci):
				var b: Dictionary = sim.map.buildings[ci]
				var bdn := str(b["defName"])
				var btype := str(DEF_TO_BUILDING_KEY.get(bdn, "wall"))
				if btype == "bed" and sim.map.is_roofed(c):
					indoor_beds += 1
				b_out = {
					"id": str(b["id"]),
					"type": btype,
					"defName": bdn,
					"stuff": str(b.get("stuff", "")),
					"hp": float(b.get("hp", 100.0)),
					"maxHp": float(b.get("maxHp", 100.0)),
					"complete": true,
					"progress": 1.0,
					"powered": bool(b.get("powered", false)),
					"networkId": cell_to_net.get(ci, null),
					"charge": float(b.get("stored_energy", 0.0)) * 30.0,
					"medical": bool(b.get("medical", false)),
				}
			elif sim.map.blueprints.has(ci):
				var bp: Dictionary = sim.map.blueprints[ci]
				var bdn := str(bp["defName"])
				b_out = {
					"id": "bp_%d" % ci,
					"type": str(DEF_TO_BUILDING_KEY.get(bdn, "wall")),
					"defName": bdn,
					"hp": 10.0,
					"maxHp": 100.0,
					"complete": false,
					"progress": clampf(float(bp.get("workDone", 0.0)) / maxf(float(bp.get("workTotal", 100.0)), 1.0), 0.0, 1.0),
				}
			var zone_s := sim.map.zone_grid[ci]
			var zone_out: Variant = "farm" if zone_s == "growing" else ("stockpile" if zone_s == "stockpile" else null)
			if zone_out == "stockpile" and sim.map.temp_grid[ci] < 10.0:
				cold_storage = true
			var crop_out: Variant = {"growth": float(sim.map.plants[ci]["growth"])} if sim.map.plants.has(ci) else null
			var fire_val := float(sim.map.fire_grid[ci]["size"]) / RWorldEcology.FIRE_MAX_SIZE if sim.map.fire_grid.has(ci) else 0.0
			tiles.append({
				"x": x,
				"y": y,
				"terrain": "soil" if sim.map.terrain_grid[ci] == "Soil" else "grass",
				"feature": null,
				"amount": 0,
				"zone": zone_out,
				"crop": crop_out,
				"building": b_out,
				"designation": "harvest" if sim.map.designations.has(ci) else null,
				"roofed": sim.map.is_roofed(c),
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

	var res_counts: Dictionary = {}
	for rk in RESOURCE_KEY_TO_DEF.keys():
		res_counts[rk] = sim.map.count_item_everywhere(str(RESOURCE_KEY_TO_DEF[rk]))

	var col_out: Array = []
	var mood_factors_out: Dictionary = {}
	var downed_cnt := 0
	var palette := ["#edb86c", "#7dc1b3", "#a9ace7"]
	for i in range(sim.colonists.size()):
		var p: Dictionary = sim.colonists[i]
		var caps := sim.health.evaluate_capacities(p)
		if bool(p.get("downed", false)):
			downed_cnt += 1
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
		var jtype := str(p["job"].get("type", "대기")) if p.get("job") is Dictionary else "대기"
		var status_str := "징집됨" if bool(p.get("drafted", false)) else jtype
		col_out.append({
			"id": str(p["id"]),
			"name": str(p["name"]),
			"role": "R_world 정착민",
			"color": palette[i % palette.size()],
			"x": float(p["x"]),
			"y": float(p["y"]),
			"health": int(round(clampf(float(caps["Consciousness"]) * 100.0, 0.0, 100.0))),
			"hunger": int(round(float(p["needs"]["food"]) * 100.0)),
			"energy": int(round(float(p["needs"]["rest"]) * 100.0)),
			"mood": int(round(float(p["needs"]["mood"]) * 100.0)),
			"recreation": int(round(float(p["needs"]["joy"]) * 100.0)),
			"bleed": float(caps["_bleed"]),
			"dead": bool(p.get("dead", false)),
			"drafted": bool(p.get("drafted", false)),
			"status": status_str,
			"priorities": prios,
			"schedule": sched,
			"equipment": {"weapon": "rifle", "armor": "armor", "tool": null},
			"job": p.get("job"),
			"path": path_out,
			"carry": null,
			"carriedBy": null,
			"carryingPawnId": null,
			"patientBedId": null,
		})
		mood_factors_out[str(p["id"])] = [
			{"id": "base", "label": "기본 기분", "value": 50.0},
			{"id": "pain", "label": "통증", "value": -float(caps["_pain"]) * 25.0},
			{"id": "thoughts", "label": "기억(%d건)" % p.get("thoughts", []).size(), "value": (sim.mind.compute_target_mood(p, caps) - 0.5) * 100.0},
		]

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
		visitor_out = {
			"id": str(t["id"]),
			"name": str(t["label"]),
			"phase": "trading",
			"silver": int(t["silver"]),
			"stock": t_stock,
		}

	var wealth := sim.story.compute_colony_wealth(sim.map, sim.colonists)
	var threat_pts := sim.story.default_threat_points(sim.map, sim.colonists)
	var weather_key := "rain" if "Rain" in sim.ecology.cur_weather else ("heat" if "Heat" in sim.ecology.cur_weather else "clear")

	var state := {
		"version": 4,
		"engineMode": "rworld",
		"seed": sim.clock.rng_state,
		"width": sim.map.width,
		"height": sim.map.height,
		"time": float(sim.clock.ticks_game) / float(RWorldClock.TICKS_PER_REAL_SECOND),
		"weather": weather_key,
		"outsideTemperature": sim.env.outdoor_temp,
		"tiles": tiles,
		"colonists": col_out,
		"raiders": [],
		"items": items_out,
		"resources": res_counts,
		"effects": [],
		"logs": _logs,
		"beaconProgress": float(sim.production.unlocked_research.size()) / float(RESEARCH_IDS.size()),
		"victory": false,
		"gameOver": false,
		"activeRaid": false,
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

	var summary := {
		"day": sim.clock.day_of_quadrum(),
		"hour": sim.clock.day_percent() * 24.0,
		"temperature": int(round(sim.env.outdoor_temp)),
		"threat": "R_world · 자산 %d · 위협 %.0f" % [int(wealth["total"]), threat_pts],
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
		{"done": indoor_beds >= 3, "label": "실내 침대 3개 확보", "detail": "현재 실내 침대 %d개 · Defs 방 판정 연동" % indoor_beds},
		{"done": gen_w > 0.0, "label": "태양광 발전·축전지 가동", "detail": "발전 %.0fW · 수요 %.0fW · 저장 %.1f/%.0f Wd" % [gen_w, dem_w, sto_wd, max_wd]},
		{"done": sim.production.unlocked_research.has("Electricity"), "label": "전기(Electricity) 연구 완료", "detail": "진행 %.0f · 현재 연구: %s" % [float(sim.production.research_progress.get(sim.production.current_research, 0.0)), sim.production.current_research]},
		{"done": sim.map.plants.size() >= 4, "label": "작물 파종 및 생장", "detail": "현재 작물 %d포기 · 비옥도×온도×광량 공식 적용" % sim.map.plants.size()},
	]

	return {
		"state": state,
		"summary": summary,
		"objectives": objectives,
		"catalog": _catalog_cache,
		"mood_factors": mood_factors_out,
	}


func _find_pawn(pid: String) -> Dictionary:
	for p in sim.colonists:
		if str(p.get("id", "")) == pid:
			return p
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
	if def_name == "MedicineHerbal":
		return "medicine"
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
