class_name RWorldProduction
extends RefCounted

## Reproduces RimWorld.Bill_Production (DoXTimes / DoUntilYouHaveX / Forever),
## Verse.GenRecipe (RecipeDef + ThingDef.recipeMaker + Quality), RimWorld.Frame construction,
## and RimWorld.ResearchManager (0.00825 * speedFactor / techLevelCostFactor).

const RESEARCH_WORK_FACTOR := 0.00825
const TECH_LEVEL_ORDER := {
	"Animal": 1, "Neolithic": 2, "Medieval": 3, "Industrial": 4,
	"Spacer": 5, "Ultra": 6, "Archotech": 7,
}

var db: DefsDatabase
var stats: RWorldStats
var faction_tech_level: String = "Industrial"
var current_research: String = "Electricity"
var research_progress: Dictionary = {}   # defName -> float
var unlocked_research: Dictionary = {}   # defName -> true
var bills_by_bench: Dictionary = {}      # building_id -> Array[Dictionary]


func _init(p_db: DefsDatabase, p_stats: RWorldStats) -> void:
	db = p_db
	stats = p_stats


func tech_level_cost_factor(project_def_name: String) -> float:
	var proj := db.get_def("ResearchProjectDef", project_def_name)
	var proj_tl := int(TECH_LEVEL_ORDER.get(str(proj.get("techLevel", "Industrial")), 4))
	var fac_tl := int(TECH_LEVEL_ORDER.get(faction_tech_level, 4))
	var diff := proj_tl - fac_tl
	if diff <= 0:
		return 1.0
	return 1.0 + float(diff) * 0.5


func can_research(project_def_name: String) -> bool:
	if unlocked_research.has(project_def_name):
		return false
	var proj := db.get_def("ResearchProjectDef", project_def_name)
	if proj.is_empty():
		return false
	var prereqs: Variant = proj.get("prerequisites")
	if prereqs is Array:
		for p in prereqs:
			if not unlocked_research.has(str(p)):
				return false
	return true


func perform_research(amount: float, difficulty_research_factor: float = 1.0) -> Dictionary:
	# Exact RimWorld.ResearchManager.ResearchPerformed formula
	if current_research.is_empty() or unlocked_research.has(current_research):
		return {"completed": false, "project": current_research, "progress": 0.0}
	var proj := db.get_def("ResearchProjectDef", current_research)
	if proj.is_empty():
		return {"completed": false, "project": current_research, "progress": 0.0}
	var base_cost := maxf(float(proj.get("baseCost", 500.0)), 1.0)
	var delta := (amount * RESEARCH_WORK_FACTOR * difficulty_research_factor) / tech_level_cost_factor(current_research)
	var cur := float(research_progress.get(current_research, 0.0)) + delta
	research_progress[current_research] = cur
	var completed := cur >= base_cost
	if completed:
		unlocked_research[current_research] = true
		research_progress[current_research] = base_cost
	return {"completed": completed, "project": current_research, "progress": cur, "baseCost": base_cost}


func place_blueprint(map: RWorldMap, cell: Vector2i, building_def_name: String, stuff_def_name: String = "", rotation: int = 0) -> Dictionary:
	if not map.in_bounds(cell):
		return {"ok": false, "message": "Out of bounds"}
	var ci := map.idx(cell)
	if map.buildings.has(ci) or map.blueprints.has(ci):
		return {"ok": false, "message": "Cell occupied"}
	var bdef := db.get_def("ThingDef", building_def_name)
	if bdef.is_empty():
		return {"ok": false, "message": "Unknown ThingDef: %s" % building_def_name}
	var prereqs: Variant = bdef.get("researchPrerequisites")
	if prereqs is Array:
		for req in prereqs:
			if not unlocked_research.has(str(req)):
				return {"ok": false, "message": "Missing research: %s" % str(req)}

	var cost: Dictionary = {}
	if bdef.get("costList") is Dictionary:
		for k in bdef["costList"].keys():
			cost[str(k)] = int(bdef["costList"][k])
	var stuff_count := int(bdef.get("costStuffCount", 0))
	var resolved_stuff := stuff_def_name
	if stuff_count > 0:
		if resolved_stuff.is_empty():
			resolved_stuff = _default_stuff_for(bdef)
		cost[resolved_stuff] = int(cost.get(resolved_stuff, 0)) + stuff_count

	var work_total := maxf(stats.get_thing_stat(building_def_name, "WorkToBuild", resolved_stuff), 10.0)
	var bp := {
		"defName": building_def_name,
		"stuff": resolved_stuff,
		"rotation": rotation,
		"cost": cost,
		"delivered": {},
		"workDone": 0.0,
		"workTotal": work_total,
	}
	map.blueprints[ci] = bp
	return {"ok": true, "blueprint": bp}


func blueprint_missing_materials(bp: Dictionary) -> Dictionary:
	var missing: Dictionary = {}
	var cost: Dictionary = bp.get("cost", {})
	var deliv: Dictionary = bp.get("delivered", {})
	for k in cost.keys():
		var need := int(cost[k]) - int(deliv.get(k, 0))
		if need > 0:
			missing[k] = need
	return missing


func deliver_blueprint_material(bp: Dictionary, item_def: String, amount: int) -> int:
	var cost: Dictionary = bp.get("cost", {})
	var deliv: Dictionary = bp.get("delivered", {})
	var need := int(cost.get(item_def, 0)) - int(deliv.get(item_def, 0))
	var take := mini(maxi(need, 0), amount)
	if take > 0:
		deliv[item_def] = int(deliv.get(item_def, 0)) + take
	return take


func work_blueprint(map: RWorldMap, cell: Vector2i, work_amount: float, builder_skill: int, clock: RWorldClock, env: RWorldEnvPower) -> Dictionary:
	var ci := map.idx(cell)
	if not map.blueprints.has(ci):
		return {"completed": false}
	var bp: Dictionary = map.blueprints[ci]
	if not blueprint_missing_materials(bp).is_empty():
		return {"completed": false, "reason": "missing_materials"}
	bp["workDone"] = float(bp.get("workDone", 0.0)) + work_amount
	if float(bp["workDone"]) < float(bp["workTotal"]):
		return {"completed": false, "progress": float(bp["workDone"]) / float(bp["workTotal"])}

	var dn := str(bp["defName"])
	var stuff := str(bp.get("stuff", ""))
	var bdef := db.get_def("ThingDef", dn)
	var quality := "Normal"
	if _has_comp(bdef, "CompProperties_Quality"):
		quality = stats.generate_quality_by_pawn(builder_skill, false, clock)
	var max_hp := stats.get_thing_stat(dn, "MaxHitPoints", stuff, quality)
	var building := {
		"id": clock.next_id("bld"),
		"defName": dn,
		"stuff": stuff,
		"quality": quality,
		"rotation": int(bp.get("rotation", 0)),
		"hp": max_hp,
		"maxHp": max_hp,
		"powered": false,
		"high_power": true,
		"target_temp": 21.0,
		"stored_energy": 0.0,
		"fuel": _initial_fuel(bdef),
	}
	map.blueprints.erase(ci)
	map.buildings[ci] = building
	env.rebuild_rooms(map)
	return {"completed": true, "building": building}


func add_bill(bench_id: String, recipe_id: String, repeat_mode: String = "DoXTimes", target_count: int = 1, stuff_def: String = "") -> Dictionary:
	var recipe := db.get_catalog_item("recipes", recipe_id)
	if recipe.is_empty():
		return {"ok": false, "message": "Unknown recipe: %s" % recipe_id}
	if not bills_by_bench.has(bench_id):
		bills_by_bench[bench_id] = []
	var bill := {
		"recipeId": recipe_id,
		"repeatMode": repeat_mode, # "DoXTimes", "DoUntilYouHaveX", "Forever"
		"targetCount": target_count,
		"doneCount": 0,
		"paused": false,
		"stuff": stuff_def,
		"workDone": 0.0,
	}
	bills_by_bench[bench_id].append(bill)
	return {"ok": true, "bill": bill}


func should_do_bill(bill: Dictionary, map: RWorldMap) -> bool:
	if bool(bill.get("paused", false)):
		return false
	var mode := str(bill.get("repeatMode", "DoXTimes"))
	if mode == "Forever":
		return true
	if mode == "DoXTimes":
		return int(bill.get("doneCount", 0)) < int(bill.get("targetCount", 0))
	if mode == "DoUntilYouHaveX":
		var recipe := db.get_catalog_item("recipes", str(bill.get("recipeId", "")))
		var products: Dictionary = recipe.get("products", {})
		for prod_def in products.keys():
			if map.count_item_everywhere(str(prod_def)) < int(bill.get("targetCount", 0)):
				return true
		return false
	return false


func execute_bill_work(bill: Dictionary, bench_cell: Vector2i, work_amount: float, worker_skill: int, map: RWorldMap, clock: RWorldClock) -> Dictionary:
	var recipe := db.get_catalog_item("recipes", str(bill.get("recipeId", "")))
	if recipe.is_empty() or not should_do_bill(bill, map):
		return {"completed": false}
	var work_total := maxf(float(recipe.get("workAmount", 450.0)), 10.0)
	bill["workDone"] = float(bill.get("workDone", 0.0)) + work_amount
	if float(bill["workDone"]) < work_total:
		return {"completed": false, "progress": float(bill["workDone"]) / work_total}

	# Consume required costList ingredients if defined
	var cost_list: Variant = recipe.get("costList")
	if cost_list is Dictionary:
		for ing in cost_list.keys():
			if map.count_item_everywhere(str(ing)) < int(cost_list[ing]):
				return {"completed": false, "reason": "missing_ingredients"}
		for ing in cost_list.keys():
			map.consume_items(str(ing), int(cost_list[ing]))

	bill["workDone"] = 0.0
	bill["doneCount"] = int(bill.get("doneCount", 0)) + 1
	var produced: Array = []
	var products: Dictionary = recipe.get("products", {})
	for prod_def in products.keys():
		var cnt := int(products[prod_def])
		var ptd := db.get_def("ThingDef", str(prod_def))
		var q := stats.generate_quality_by_pawn(worker_skill, false, clock) if _has_comp(ptd, "CompProperties_Quality") else "Normal"
		var item := {
			"id": clock.next_id("itm"),
			"defName": str(prod_def),
			"stuff": str(bill.get("stuff", "")),
			"quality": q,
			"count": cnt,
			"hp": stats.get_thing_stat(str(prod_def), "MaxHitPoints", str(bill.get("stuff", "")), q),
			"rot_progress": 0.0,
		}
		map.add_item_at(bench_cell, item)
		produced.append(item)
	return {"completed": true, "produced": produced}


func _default_stuff_for(bdef: Dictionary) -> String:
	var cats: Variant = bdef.get("stuffCategories")
	if cats is Array:
		if "Woody" in cats:
			return "WoodLog"
		if "Metallic" in cats:
			return "Steel"
		if "Stony" in cats:
			return "BlocksGranite"
		if "Fabric" in cats:
			return "Cloth"
	return "Steel"


func _has_comp(td: Dictionary, cls_sub: String) -> bool:
	var comps: Variant = td.get("comps")
	if comps is Array:
		for c in comps:
			if c is Dictionary and cls_sub in str(c.get("_class", "")):
				return true
	return false


func _initial_fuel(td: Dictionary) -> float:
	var comps: Variant = td.get("comps")
	if comps is Array:
		for c in comps:
			if c is Dictionary and "CompProperties_Refuelable" in str(c.get("_class", "")):
				return float(c.get("fuelCapacity", 50.0)) * float(c.get("initialFuelPercent", 0.5))
	return 0.0


func to_dict() -> Dictionary:
	return {
		"faction_tech_level": faction_tech_level,
		"current_research": current_research,
		"research_progress": research_progress.duplicate(true),
		"unlocked_research": unlocked_research.duplicate(true),
		"bills_by_bench": bills_by_bench.duplicate(true),
	}


func from_dict(d: Dictionary) -> void:
	faction_tech_level = str(d.get("faction_tech_level", "Industrial"))
	current_research = str(d.get("current_research", "Electricity"))
	research_progress = d.get("research_progress", {}).duplicate(true)
	unlocked_research = d.get("unlocked_research", {}).duplicate(true)
	bills_by_bench = d.get("bills_by_bench", {}).duplicate(true)
