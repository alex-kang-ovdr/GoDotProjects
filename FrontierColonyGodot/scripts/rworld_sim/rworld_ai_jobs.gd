class_name RWorldAI
extends RefCounted

## Reproduces Verse.AI ThinkTree priority hierarchy, RimWorld.JobGiver_Work (WorkType 1..4 scanner),
## Verse.AI.ReservationManager, and JobDriver/Toil multi-stage execution state machine
## including Firefighting, Doctor, Medical Rest, Construction, Growing, Mining, PlantCutting,
## Hunting, Taming/Handling, Cooking/Crafting, Hauling, Research, and 4-way Pawn Facing.

const WORK_ORDER := [
	"Firefighter", "Doctor", "Warden", "BasicWorker", "Construction", "Growing",
	"Mining", "PlantCutting", "Hunting", "Handling", "Cooking", "Crafting", "Hauling", "Cleaning", "Research",
]

var reservations: Dictionary = {}   # target_key -> {owner, expiry}


func reserve(key: String, pawn_id: String, clock: RWorldClock, duration_ticks: int = 3000) -> bool:
	if reservations.has(key):
		var cur: Dictionary = reservations[key]
		if str(cur["owner"]) != pawn_id and int(cur["expiry"]) > clock.ticks_game:
			return false
	reservations[key] = {"owner": pawn_id, "expiry": clock.ticks_game + duration_ticks}
	return true


func release_all_for(pawn_id: String) -> void:
	for k in reservations.keys():
		if str(reservations[k]["owner"]) == pawn_id:
			reservations.erase(k)


func is_reserved_by_other(key: String, pawn_id: String, clock: RWorldClock) -> bool:
	if not reservations.has(key):
		return false
	var cur: Dictionary = reservations[key]
	return str(cur["owner"]) != pawn_id and int(cur["expiry"]) > clock.ticks_game


static func _sorted_keys(d: Dictionary) -> Array:
	var ks := d.keys()
	ks.sort()
	return ks


func assign_next_job(pawn: Dictionary, sim: Object) -> Dictionary:
	if bool(pawn.get("dead", false)) or bool(pawn.get("downed", false)):
		return {}
	if pawn.get("mental_state") != null:
		return _make_wander_job(pawn, sim)
	if bool(pawn.get("drafted", false)):
		return {}

	var needs: Dictionary = pawn.get("needs", {})
	var clock: RWorldClock = sim.clock
	var map: RWorldMap = sim.map
	var hour := clock.hour_of_day()
	var schedule_mode := str(pawn.get("timetable", [])[hour]) if pawn.get("timetable", []).size() == 24 else "Anything"

	# 1. Medical Bed Rest when bleeding or sick (Flu/Infection)
	if _needs_medical_rest(pawn):
		var med_job := _find_sleep_job(pawn, map, clock, true)
		if not med_job.is_empty():
			med_job["type"] = "RestMedical"
			return med_job

	# 2. Survival emergency: starving or exhausted
	if float(needs.get("food", 1.0)) < 0.25:
		var eat_job := _find_eat_job(pawn, map, clock)
		if not eat_job.is_empty():
			return eat_job
	if float(needs.get("rest", 1.0)) < 0.14 or (schedule_mode == "Sleep" and float(needs.get("rest", 1.0)) < 0.75):
		var sleep_job := _find_sleep_job(pawn, map, clock, false)
		if not sleep_job.is_empty():
			return sleep_job
	if schedule_mode == "Joy" and float(needs.get("joy", 1.0)) < 0.9:
		return _make_joy_job(pawn, map, clock)

	# 3. WorkGiver priority scan (1 -> 4)
	var priorities: Dictionary = pawn.get("work_priorities", {})
	for prio in range(1, 5):
		for wtype in WORK_ORDER:
			if int(priorities.get(wtype, 0)) != prio:
				continue
			var j := _scan_work_type(wtype, pawn, sim)
			if not j.is_empty():
				return j

	# 4. Recreation fallback when joy is low
	if float(needs.get("joy", 1.0)) < 0.65:
		return _make_joy_job(pawn, map, clock)

	return _make_wander_job(pawn, sim)


func _needs_medical_rest(pawn: Dictionary) -> bool:
	for h in pawn.get("hediffs", []):
		if not (h is Dictionary):
			continue
		if float(h.get("bleedRate", 0.0)) > 0.05:
			return true
		if not bool(h.get("injury", false)) and float(h.get("severity", 0.0)) > 0.08 and not bool(h.get("tended", false)):
			return true
	return false


func step_pawn_job(pawn: Dictionary, sim: Object, ticks: int = 1) -> void:
	if bool(pawn.get("dead", false)) or bool(pawn.get("downed", false)):
		if pawn.get("job") != null:
			_drop_carried_if_any(pawn, sim.map)
			release_all_for(str(pawn["id"]))
			pawn["job"] = null
		return
	var job: Variant = pawn.get("job")
	if job == null or not (job is Dictionary) or job.is_empty():
		var next_j := assign_next_job(pawn, sim)
		if not next_j.is_empty():
			pawn["job"] = next_j
		return

	var map: RWorldMap = sim.map
	var clock: RWorldClock = sim.clock
	var stage := str(job.get("stage", "goto"))
	var path: Array = job.get("path", [])

	if stage == "goto" or stage == "haul_carry":
		if path.is_empty():
			job["stage"] = "drop" if stage == "haul_carry" else "work"
			return
		var caps: Dictionary = sim.health.evaluate_capacities(pawn)
		var move_speed := maxf(sim.stats.get_pawn_stat(pawn, "MoveSpeed", caps), 0.5)
		var travel := move_speed * (float(ticks) / float(RWorldClock.TICKS_PER_REAL_SECOND))
		while travel > 0.0 and not path.is_empty():
			var next_c: Vector2i = path[0]
			var target_v := Vector2(next_c) + Vector2(0.5, 0.5)
			var cur_v := Vector2(float(pawn["x"]), float(pawn["y"]))
			var d := cur_v.distance_to(target_v)
			if d > 1e-4:
				pawn["facing"] = RWorldSimulation._facing_from_vec(target_v - cur_v)
			if d <= travel + 1e-5:
				pawn["x"] = target_v.x
				pawn["y"] = target_v.y
				travel -= d
				path.remove_at(0)
			else:
				var dir := (target_v - cur_v) / d
				pawn["x"] = cur_v.x + dir.x * travel
				pawn["y"] = cur_v.y + dir.y * travel
				travel = 0.0
		if path.is_empty():
			job["stage"] = "drop" if stage == "haul_carry" else "work"
		return

	# Execute Toil work stage
	var jtype := str(job.get("type", ""))
	var target_cell: Vector2i = job.get("target_cell", Vector2i.ZERO)
	match jtype:
		"FightFire":
			var ci := map.idx(target_cell)
			if not map.fire_grid.has(ci):
				_finish_job(pawn)
				return
			map.fire_grid[ci]["size"] = float(map.fire_grid[ci]["size"]) - 0.025 * float(ticks)
			if float(map.fire_grid[ci]["size"]) <= RWorldEcology.FIRE_MIN_SIZE:
				map.fire_grid.erase(ci)
				sim.push_effect("hit", float(target_cell.x) + 0.5, float(target_cell.y) + 0.5, "#8ec5c8", "진화!", 0.75)
				sim.push_audio("fire_beat")
				_finish_job(pawn)
		"Doctor":
			var patient := _find_pawn(sim.colonists, str(job.get("target_pawn_id", "")))
			if patient.is_empty() or bool(patient.get("dead", false)):
				_finish_job(pawn)
				return
			job["progress"] = float(job.get("progress", 0.0)) + float(ticks)
			if float(job["progress"]) >= 180.0:
				var med := "MedicineIndustrial" if map.count_item_everywhere("MedicineIndustrial") > 0 else ("MedicineHerbal" if map.count_item_everywhere("MedicineHerbal") > 0 else "")
				if not med.is_empty():
					map.consume_items(med, 1)
				var q: float = sim.health.tend_pawn(pawn, patient, med)
				sim.mind.learn_skill(pawn, "Medicine", 120.0)
				sim.push_effect("hit", float(patient["x"]), float(patient["y"]), "#8dd4b2", "치료 %d%%" % int(q * 100.0), 0.9)
				_finish_job(pawn)
		"RestMedical":
			pawn["sleeping"] = true
			if not _needs_medical_rest(pawn):
				pawn["sleeping"] = false
				_finish_job(pawn)
		"Warden":
			var pr := _find_pawn(sim.prisoners, str(job.get("target_prisoner_id", "")))
			if pr.is_empty() or bool(pr.get("dead", false)):
				_finish_job(pawn)
				return
			job["progress"] = float(job.get("progress", 0.0)) + float(ticks)
			if float(job["progress"]) >= 150.0:
				sim.warden_chat(pawn, pr)
				_finish_job(pawn)
		"Clean":
			var ci := map.idx(target_cell)
			if not map.filth_grid.has(ci):
				_finish_job(pawn)
				return
			job["progress"] = float(job.get("progress", 0.0)) + float(ticks)
			if float(job["progress"]) >= 90.0:
				map.filth_grid.erase(ci)
				sim.push_effect("hit", float(target_cell.x) + 0.5, float(target_cell.y) + 0.5, "#a8dcd2", "청소 완료", 0.65)
				_finish_job(pawn)
		"Hunt":
			var animal := _find_pawn(sim.animals, str(job.get("target_animal_id", "")))
			if animal.is_empty() or bool(animal.get("dead", false)) or not bool(animal.get("designated_hunt", false)):
				_finish_job(pawn)
				return
			var ppos := Vector2(float(pawn["x"]), float(pawn["y"]))
			var apos := Vector2(float(animal["x"]), float(animal["y"]))
			var dist := ppos.distance_to(apos)
			pawn["facing"] = RWorldSimulation._facing_from_vec(apos - ppos)
			if dist > 10.0:
				var start := Vector2i(int(floor(ppos.x)), int(floor(ppos.y)))
				var dest := Vector2i(int(floor(apos.x)), int(floor(apos.y)))
				job["path"] = map.find_path(start, dest, true, true, true)
				job["stage"] = "goto"
				return
			job["progress"] = float(job.get("progress", 0.0)) + float(ticks)
			if float(job["progress"]) >= 75.0:
				job["progress"] = 0.0
				sim.push_effect("shot", ppos.x, ppos.y - 0.1, "#f8e29b", "", 0.32, apos.x, apos.y - 0.1)
				sim.push_audio("shot")
				sim.mind.learn_skill(pawn, "Shooting", 55.0)
				var shoot_lvl := int(pawn.get("skills", {}).get("Shooting", {}).get("level", 5))
				var hit_p := clampf(0.45 + float(shoot_lvl) * 0.04, 0.35, 0.92)
				if clock.randf() <= hit_p:
					var hres: Dictionary = sim.damage_animal(animal, 18.0, pawn)
					if bool(hres.get("killed", false)):
						_finish_job(pawn)
				else:
					sim.push_effect("hit", apos.x, apos.y, "#b8c0b4", "빗나감", 0.5)
		"Tame":
			var animal := _find_pawn(sim.animals, str(job.get("target_animal_id", "")))
			if animal.is_empty() or bool(animal.get("dead", false)) or bool(animal.get("tamed", false)):
				_finish_job(pawn)
				return
			var ppos := Vector2(float(pawn["x"]), float(pawn["y"]))
			var apos := Vector2(float(animal["x"]), float(animal["y"]))
			pawn["facing"] = RWorldSimulation._facing_from_vec(apos - ppos)
			if ppos.distance_to(apos) > 2.2:
				var start := Vector2i(int(floor(ppos.x)), int(floor(ppos.y)))
				var dest := Vector2i(int(floor(apos.x)), int(floor(apos.y)))
				job["path"] = map.find_path(start, dest, true, true, true)
				job["stage"] = "goto"
				return
			job["progress"] = float(job.get("progress", 0.0)) + float(ticks)
			if float(job["progress"]) >= 160.0:
				var ani_lvl := int(pawn.get("skills", {}).get("Animals", {}).get("level", 5))
				var chance := clampf(0.32 + float(ani_lvl) * 0.055, 0.25, 0.95)
				sim.mind.learn_skill(pawn, "Animals", 140.0)
				if clock.randf() <= chance:
					animal["tamed"] = true
					animal["designated_tame"] = false
					sim.push_effect("hit", apos.x, apos.y - 0.2, "#7ee0a8", "조련 성공!", 1.1)
					sim.push_audio("tame")
				else:
					sim.push_effect("hit", apos.x, apos.y - 0.2, "#e8c488", "조련 실패", 0.85)
				_finish_job(pawn)
		"Construct":
			var ci := map.idx(target_cell)
			if not map.blueprints.has(ci):
				_finish_job(pawn)
				return
			var bp: Dictionary = map.blueprints[ci]
			var missing: Dictionary = sim.production.blueprint_missing_materials(bp)
			for mat in missing.keys():
				var taken: int = map.consume_items(str(mat), int(missing[mat]))
				sim.production.deliver_blueprint_material(bp, str(mat), taken)
			var c_skill := int(pawn.get("skills", {}).get("Construction", {}).get("level", 5))
			var work_speed := maxf(sim.stats.get_pawn_stat(pawn, "ConstructionSpeed", sim.health.evaluate_capacities(pawn)), 0.25)
			var res: Dictionary = sim.production.work_blueprint(map, target_cell, work_speed * float(ticks) * 1.5, c_skill, clock, sim.env)
			job["progress"] = float(bp.get("workDone", 0.0))
			job["total"] = maxf(float(bp.get("workTotal", 100.0)), 1.0)
			sim.mind.learn_skill(pawn, "Construction", 0.25 * float(ticks))
			if bool(res.get("completed", false)):
				var completed_b: Dictionary = res.get("building", {})
				if str(completed_b.get("defName", "")) == "TrapSpike":
					completed_b["armed"] = true
				elif str(completed_b.get("defName", "")) == "Turret_MiniTurret":
					completed_b["aim_angle"] = 0.0
					completed_b["burst_cooldown"] = 0
				sim.push_effect("hit", float(target_cell.x) + 0.5, float(target_cell.y) + 0.5, "#e8d294", "완공!", 0.85)
				sim.push_audio("build")
				_finish_job(pawn)
			elif res.get("reason") == "missing_materials":
				_finish_job(pawn)
		"Mine":
			var ci := map.idx(target_cell)
			if not map.buildings.has(ci):
				map.designations.erase(ci)
				_finish_job(pawn)
				return
			var m_skill := int(pawn.get("skills", {}).get("Mining", {}).get("level", 5))
			var m_speed := 0.65 + float(m_skill) * 0.08
			job["progress"] = float(job.get("progress", 0.0)) + float(ticks) * m_speed
			sim.mind.learn_skill(pawn, "Mining", 0.3 * float(ticks))
			if float(job["progress"]) >= float(job.get("total", 180.0)):
				var b: Dictionary = map.buildings[ci]
				var bdef := map.db.get_def("ThingDef", str(b.get("defName", "")))
				var bprops: Dictionary = bdef.get("building", {}) if bdef.get("building") is Dictionary else {}
				var drop_def := str(bprops.get("mineableThing", "ChunkGranite"))
				var drop_cnt := maxi(1, int(bprops.get("mineableYield", 1)))
				map.buildings.erase(ci)
				map.designations.erase(ci)
				map.add_item_at(target_cell, {"id": clock.next_id("itm"), "defName": drop_def, "count": drop_cnt, "rot_progress": 0.0})
				sim.env.rebuild_rooms(map)
				var lbl := map.db.get_def_label("ThingDef", drop_def, "ko")
				sim.push_effect("hit", float(target_cell.x) + 0.5, float(target_cell.y) + 0.5, "#d8c89e", "+%d %s" % [drop_cnt, lbl], 0.9)
				sim.push_audio("mine")
				_finish_job(pawn)
		"CutPlant":
			var ci := map.idx(target_cell)
			if not map.plants.has(ci):
				map.designations.erase(ci)
				_finish_job(pawn)
				return
			var p_skill := int(pawn.get("skills", {}).get("Plants", {}).get("level", 5))
			var p_speed := 0.7 + float(p_skill) * 0.06
			job["progress"] = float(job.get("progress", 0.0)) + float(ticks) * p_speed
			sim.mind.learn_skill(pawn, "Plants", 0.25 * float(ticks))
			if float(job["progress"]) >= float(job.get("total", 140.0)):
				var p_dn := str(map.plants[ci]["defName"])
				var ptd := map.db.get_def("ThingDef", p_dn)
				var p_props: Dictionary = ptd.get("plant", {}) if ptd.get("plant") is Dictionary else {}
				var yield_def := str(p_props.get("harvestedThingDef", "WoodLog"))
				var base_yield := float(p_props.get("harvestYield", 25.0))
				var yield_cnt := maxi(1, int(round(base_yield * maxf(float(map.plants[ci].get("growth", 0.5)), 0.35))))
				map.add_item_at(target_cell, {"id": clock.next_id("itm"), "defName": yield_def, "count": yield_cnt, "rot_progress": 0.0})
				map.plants.erase(ci)
				map.designations.erase(ci)
				var lbl := map.db.get_def_label("ThingDef", yield_def, "ko")
				sim.push_effect("hit", float(target_cell.x) + 0.5, float(target_cell.y) + 0.5, "#b2d084", "+%d %s" % [yield_cnt, lbl], 0.85)
				sim.push_audio("chop")
				_finish_job(pawn)
		"Haul":
			if stage == "work":
				var src_ci := map.idx(target_cell)
				var arr: Array = map.items_by_cell.get(src_ci, [])
				if arr.is_empty():
					_finish_job(pawn)
					return
				var taken: Dictionary = arr.pop_back()
				if arr.is_empty():
					map.items_by_cell.erase(src_ci)
				pawn["carry"] = taken
				var dest_cell: Vector2i = job.get("dest_cell", Vector2i(12, 12))
				var start := Vector2i(int(floor(float(pawn["x"]))), int(floor(float(pawn["y"]))))
				job["path"] = map.find_path(start, dest_cell, false)
				job["stage"] = "haul_carry"
			elif stage == "drop":
				var carried: Variant = pawn.get("carry")
				if carried is Dictionary:
					var dest_cell: Vector2i = job.get("dest_cell", Vector2i(int(floor(float(pawn["x"]))), int(floor(float(pawn["y"])))))
					map.add_item_at(dest_cell, carried)
					pawn["carry"] = null
				_finish_job(pawn)
		"DoBill":
			var bench_id := str(job.get("bench_id", ""))
			var bills: Array = sim.production.bills_by_bench.get(bench_id, [])
			var b_idx := int(job.get("bill_index", 0))
			if b_idx >= bills.size():
				_finish_job(pawn)
				return
			var bill: Dictionary = bills[b_idx]
			var is_cook := "Cook" in str(bill.get("recipeId", ""))
			var sk_name := "Cooking" if is_cook else "Crafting"
			if is_cook and _raw_food_count(map) < 10:
				_finish_job(pawn)
				return
			var c_skill := int(pawn.get("skills", {}).get(sk_name, {}).get("level", 5))
			var res: Dictionary = sim.production.execute_bill_work(bill, target_cell, float(ticks) * 1.6, c_skill, map, clock)
			job["progress"] = float(bill.get("workDone", 0.0))
			job["total"] = 450.0
			sim.mind.learn_skill(pawn, sk_name, 0.22 * float(ticks))
			if bool(res.get("completed", false)):
				if is_cook:
					var rem := 10
					for rf in ["Meat_Big", "RawRice", "RawBerries"]:
						if rem <= 0:
							break
						rem -= map.consume_items(rf, rem)
				sim.push_effect("hit", float(target_cell.x) + 0.5, float(target_cell.y) + 0.5, "#ecd28f", "조리 완료" if is_cook else "제작 완료", 0.85)
				_finish_job(pawn)
			elif res.get("reason") == "missing_ingredients":
				_finish_job(pawn)
		"Research":
			var r_speed := maxf(sim.stats.get_pawn_stat(pawn, "ResearchSpeed", sim.health.evaluate_capacities(pawn)), 0.25)
			var res: Dictionary = sim.production.perform_research(r_speed * float(ticks), 1.0)
			sim.mind.learn_skill(pawn, "Intellectual", 0.15 * float(ticks))
			job["progress"] = float(job.get("progress", 0.0)) + float(ticks)
			if bool(res.get("completed", false)) or float(job["progress"]) >= 1200.0:
				if bool(res.get("completed", false)):
					sim.push_effect("hit", float(target_cell.x) + 0.5, float(target_cell.y) + 0.5, "#8ed8d2", "연구 완료!", 1.2)
					sim.push_audio("build")
				_finish_job(pawn)
		"Sow":
			job["progress"] = float(job.get("progress", 0.0)) + float(ticks)
			if float(job["progress"]) >= 120.0:
				var ci := map.idx(target_cell)
				if not map.plants.has(ci):
					map.plants[ci] = {"defName": str(job.get("plant_def", "Plant_Rice")), "growth": 0.05}
				sim.mind.learn_skill(pawn, "Plants", 60.0)
				_finish_job(pawn)
		"Harvest":
			job["progress"] = float(job.get("progress", 0.0)) + float(ticks)
			if float(job["progress"]) >= 150.0:
				var ci := map.idx(target_cell)
				if map.plants.has(ci):
					var p_dn := str(map.plants[ci]["defName"])
					var ptd := map.db.get_def("ThingDef", p_dn)
					var p_props: Dictionary = ptd.get("plant", {}) if ptd.get("plant") is Dictionary else {}
					var yield_def := str(p_props.get("harvestedThingDef", "RawRice"))
					var yield_cnt := int(round(float(p_props.get("harvestYield", 6.0)) * float(map.plants[ci]["growth"])))
					if yield_cnt > 0:
						map.add_item_at(target_cell, {"id": clock.next_id("itm"), "defName": yield_def, "count": yield_cnt, "rot_progress": 0.0})
					map.plants.erase(ci)
					sim.mind.learn_skill(pawn, "Plants", 90.0)
				_finish_job(pawn)
		"Eat":
			job["progress"] = float(job.get("progress", 0.0)) + float(ticks)
			if float(job["progress"]) >= 90.0:
				var food_def := str(job.get("food_def", "MealSimple"))
				if map.consume_items(food_def, 1) > 0:
					var ftd := map.db.get_def("ThingDef", food_def)
					var nut := float(ftd.get("statBases", {}).get("Nutrition", 0.9))
					pawn["needs"]["food"] = clampf(float(pawn["needs"]["food"]) + nut, 0.0, 1.0)
				_finish_job(pawn)
		"Sleep":
			pawn["sleeping"] = true
			if float(pawn["needs"]["rest"]) >= 0.98:
				pawn["sleeping"] = false
				_finish_job(pawn)
		"Joy":
			sim.mind.gain_joy(pawn, 0.0004 * float(ticks), str(job.get("joy_kind", "Meditative")))
			job["progress"] = float(job.get("progress", 0.0)) + float(ticks)
			if float(pawn["needs"]["joy"]) >= 0.95 or float(job["progress"]) >= 600.0:
				_finish_job(pawn)
		_:
			job["progress"] = float(job.get("progress", 0.0)) + float(ticks)
			if float(job["progress"]) >= 120.0:
				_finish_job(pawn)


func _raw_food_count(map: RWorldMap) -> int:
	return map.count_item_everywhere("RawRice") + map.count_item_everywhere("RawBerries") + map.count_item_everywhere("Meat_Big")


func _scan_work_type(wtype: String, pawn: Dictionary, sim: Object) -> Dictionary:
	var map: RWorldMap = sim.map
	var clock: RWorldClock = sim.clock
	var start := Vector2i(int(floor(float(pawn["x"]))), int(floor(float(pawn["y"]))))

	match wtype:
		"Firefighter":
			for ci in map.fire_grid.keys():
				var key := "fire:%d" % int(ci)
				if is_reserved_by_other(key, str(pawn["id"]), clock):
					continue
				var c := map.cell_from_idx(int(ci))
				var p := map.find_path(start, c, true, true, false)
				if not p.is_empty() or start.distance_to(c) <= 1.5:
					reserve(key, str(pawn["id"]), clock)
					return {"type": "FightFire", "stage": "goto", "target_cell": c, "path": p, "progress": 0.0, "total": 100.0}
		"Doctor":
			for other in sim.colonists:
				if bool(other.get("dead", false)):
					continue
				var needs_tend := false
				for h in other.get("hediffs", []):
					if float(h.get("bleedRate", 0.0)) > 0.0 or not bool(h.get("tended", false)):
						needs_tend = true
						break
				if not needs_tend:
					continue
				var key := "tend:%s" % str(other["id"])
				if is_reserved_by_other(key, str(pawn["id"]), clock):
					continue
				var c := Vector2i(int(floor(float(other["x"]))), int(floor(float(other["y"]))))
				var p := map.find_path(start, c, other["id"] != pawn["id"])
				if not p.is_empty() or start.distance_to(c) <= 1.5:
					reserve(key, str(pawn["id"]), clock)
					return {"type": "Doctor", "stage": "goto", "target_cell": c, "target_pawn_id": str(other["id"]), "path": p, "progress": 0.0, "total": 180.0}
		"Warden":
			for pr in sim.prisoners:
				if bool(pr.get("dead", false)):
					continue
				var key := "warden:%s" % str(pr["id"])
				if is_reserved_by_other(key, str(pawn["id"]), clock):
					continue
				var c := Vector2i(int(floor(float(pr["x"]))), int(floor(float(pr["y"]))))
				var p := map.find_path(start, c, true)
				if not p.is_empty() or start.distance_to(c) <= 1.5:
					reserve(key, str(pawn["id"]), clock)
					return {"type": "Warden", "stage": "goto", "target_cell": c, "target_prisoner_id": str(pr["id"]), "path": p, "progress": 0.0, "total": 150.0}
		"Construction":
			for ci in _sorted_keys(map.blueprints):
				var key := "bp:%d" % int(ci)
				if is_reserved_by_other(key, str(pawn["id"]), clock):
					continue
				var bp: Dictionary = map.blueprints[ci]
				var missing: Dictionary = sim.production.blueprint_missing_materials(bp)
				var has_mats := true
				for mat in missing.keys():
					if map.count_item_everywhere(str(mat)) < int(missing[mat]):
						has_mats = false
						break
				if not has_mats:
					continue
				var c := map.cell_from_idx(int(ci))
				var p := map.find_path(start, c, true)
				if not p.is_empty() or start.distance_to(c) <= 1.5:
					reserve(key, str(pawn["id"]), clock)
					return {"type": "Construct", "stage": "goto", "target_cell": c, "path": p, "progress": 0.0, "total": maxf(float(bp.get("workTotal", 100.0)), 1.0)}
		"Growing":
			for i in range(map.zone_grid.size()):
				if map.zone_grid[i] != "growing":
					continue
				var key := "grow:%d" % i
				if is_reserved_by_other(key, str(pawn["id"]), clock):
					continue
				var c := map.cell_from_idx(i)
				if map.plants.has(i):
					if float(map.plants[i].get("growth", 0.0)) >= 0.99:
						var p := map.find_path(start, c, false)
						if not p.is_empty() or start == c:
							reserve(key, str(pawn["id"]), clock)
							return {"type": "Harvest", "stage": "goto", "target_cell": c, "path": p, "progress": 0.0, "total": 150.0}
				elif not map.buildings.has(i):
					var p := map.find_path(start, c, false)
					if not p.is_empty() or start == c:
						reserve(key, str(pawn["id"]), clock)
						return {"type": "Sow", "stage": "goto", "target_cell": c, "plant_def": "Plant_Rice", "path": p, "progress": 0.0, "total": 120.0}
		"Mining":
			for ci in _sorted_keys(map.designations):
				var des := str(map.designations[ci])
				if des != "Mine" and not (des == "HarvestPlant" and map.buildings.has(ci)):
					continue
				if not map.buildings.has(ci):
					continue
				var dn := str(map.buildings[ci].get("defName", ""))
				if not (dn == "Granite" or dn.begins_with("Mineable")):
					continue
				var key := "mine:%d" % int(ci)
				if is_reserved_by_other(key, str(pawn["id"]), clock):
					continue
				var c := map.cell_from_idx(int(ci))
				var p := map.find_path(start, c, true)
				if not p.is_empty() or start.distance_to(c) <= 1.5:
					reserve(key, str(pawn["id"]), clock)
					return {"type": "Mine", "stage": "goto", "target_cell": c, "path": p, "progress": 0.0, "total": 180.0}
		"PlantCutting":
			for ci in _sorted_keys(map.designations):
				var des := str(map.designations[ci])
				if des != "CutPlant" and des != "HarvestPlant":
					continue
				if not map.plants.has(ci):
					continue
				var key := "cut:%d" % int(ci)
				if is_reserved_by_other(key, str(pawn["id"]), clock):
					continue
				var c := map.cell_from_idx(int(ci))
				var p := map.find_path(start, c, false)
				if not p.is_empty() or start == c:
					reserve(key, str(pawn["id"]), clock)
					return {"type": "CutPlant", "stage": "goto", "target_cell": c, "path": p, "progress": 0.0, "total": 140.0}
		"Hunting":
			for a in sim.animals:
				if bool(a.get("dead", false)) or not bool(a.get("designated_hunt", false)):
					continue
				var key := "hunt:%s" % str(a["id"])
				if is_reserved_by_other(key, str(pawn["id"]), clock):
					continue
				var c := Vector2i(int(floor(float(a["x"]))), int(floor(float(a["y"]))))
				var p := map.find_path(start, c, true)
				if not p.is_empty() or start.distance_to(c) <= 9.5:
					reserve(key, str(pawn["id"]), clock)
					return {"type": "Hunt", "stage": "goto" if start.distance_to(c) > 9.0 else "work", "target_cell": c, "target_animal_id": str(a["id"]), "path": p if start.distance_to(c) > 9.0 else [], "progress": 0.0, "total": 75.0}
		"Handling":
			for a in sim.animals:
				if bool(a.get("dead", false)) or bool(a.get("tamed", false)) or not bool(a.get("designated_tame", false)):
					continue
				var key := "tame:%s" % str(a["id"])
				if is_reserved_by_other(key, str(pawn["id"]), clock):
					continue
				var c := Vector2i(int(floor(float(a["x"]))), int(floor(float(a["y"]))))
				var p := map.find_path(start, c, true)
				if not p.is_empty() or start.distance_to(c) <= 2.0:
					reserve(key, str(pawn["id"]), clock)
					return {"type": "Tame", "stage": "goto", "target_cell": c, "target_animal_id": str(a["id"]), "path": p, "progress": 0.0, "total": 160.0}
		"Cooking", "Crafting":
			for bi in _sorted_keys(map.buildings):
				var b: Dictionary = map.buildings[bi]
				var bdn := str(b.get("defName", ""))
				var is_stove := ("Stove" in bdn)
				if (wtype == "Cooking") != is_stove:
					continue
				var bid := str(b.get("id", ""))
				var bills: Array = sim.production.bills_by_bench.get(bid, [])
				for b_idx in range(bills.size()):
					var bill: Dictionary = bills[b_idx]
					if not sim.production.should_do_bill(bill, map):
						continue
					if is_stove and _raw_food_count(map) < 10:
						continue
					var key := "bench:%s" % bid
					if is_reserved_by_other(key, str(pawn["id"]), clock):
						continue
					var c := map.cell_from_idx(int(bi))
					var p := map.find_path(start, c, true)
					if not p.is_empty() or start.distance_to(c) <= 1.5:
						reserve(key, str(pawn["id"]), clock)
						return {"type": "DoBill", "stage": "goto", "target_cell": c, "bench_id": bid, "bill_index": b_idx, "path": p, "progress": 0.0, "total": 450.0}
		"Hauling":
			var stock_cell := _find_stockpile_dest(map)
			if stock_cell.x >= 0:
				for ci in _sorted_keys(map.items_by_cell):
					var idx_i := int(ci)
					if map.zone_grid[idx_i] == "stockpile":
						continue
					var arr: Array = map.items_by_cell[ci]
					if arr.is_empty():
						continue
					var key := "haul:%d" % idx_i
					if is_reserved_by_other(key, str(pawn["id"]), clock):
						continue
					var c := map.cell_from_idx(idx_i)
					var p := map.find_path(start, c, false)
					if not p.is_empty() or start == c:
						reserve(key, str(pawn["id"]), clock)
						return {"type": "Haul", "stage": "goto", "target_cell": c, "dest_cell": stock_cell, "path": p, "progress": 0.0, "total": 1.0}
		"Cleaning":
			for ci in _sorted_keys(map.filth_grid):
				var idx_i := int(ci)
				var key := "clean:%d" % idx_i
				if is_reserved_by_other(key, str(pawn["id"]), clock):
					continue
				var c := map.cell_from_idx(idx_i)
				var p := map.find_path(start, c, false)
				if not p.is_empty() or start == c:
					reserve(key, str(pawn["id"]), clock)
					return {"type": "Clean", "stage": "goto", "target_cell": c, "path": p, "progress": 0.0, "total": 90.0}
		"Research":
			if not sim.production.current_research.is_empty() and not sim.production.unlocked_research.has(sim.production.current_research):
				for bi in _sorted_keys(map.buildings):
					if "ResearchBench" in str(map.buildings[bi].get("defName", "")):
						var key := "res:%d" % int(bi)
						if is_reserved_by_other(key, str(pawn["id"]), clock):
							continue
						var c := map.cell_from_idx(int(bi))
						var p := map.find_path(start, c, true)
						if not p.is_empty() or start.distance_to(c) <= 1.5:
							reserve(key, str(pawn["id"]), clock)
							return {"type": "Research", "stage": "goto", "target_cell": c, "path": p, "progress": 0.0, "total": 1200.0}
	return {}


func _find_stockpile_dest(map: RWorldMap) -> Vector2i:
	var fallback := Vector2i(-1, -1)
	for i in range(map.zone_grid.size()):
		if map.zone_grid[i] != "stockpile":
			continue
		var c := map.cell_from_idx(i)
		if not map.is_passable(c):
			continue
		if fallback.x < 0:
			fallback = c
		var arr: Array = map.items_by_cell.get(i, [])
		if arr.size() < 2:
			return c
	return fallback


func _drop_carried_if_any(pawn: Dictionary, map: RWorldMap) -> void:
	var carried: Variant = pawn.get("carry")
	if carried is Dictionary:
		var c := Vector2i(int(floor(float(pawn["x"]))), int(floor(float(pawn["y"]))))
		map.add_item_at(c, carried)
		pawn["carry"] = null


func _find_eat_job(pawn: Dictionary, map: RWorldMap, _clock: RWorldClock) -> Dictionary:
	var start := Vector2i(int(floor(float(pawn["x"]))), int(floor(float(pawn["y"]))))
	for food_def in ["MealFine", "MealSimple", "MealSurvivalPack", "Pemmican", "RawBerries", "RawRice"]:
		for ci in _sorted_keys(map.items_by_cell):
			for it in map.items_by_cell[ci]:
				if it.get("defName") == food_def and int(it.get("count", 0)) > 0:
					var c := map.cell_from_idx(int(ci))
					var p := map.find_path(start, c, false)
					if not p.is_empty() or start == c:
						return {"type": "Eat", "stage": "goto", "target_cell": c, "food_def": food_def, "path": p, "progress": 0.0, "total": 90.0}
	return {}


func _find_sleep_job(pawn: Dictionary, map: RWorldMap, clock: RWorldClock, prefer_medical: bool = false) -> Dictionary:
	var start := Vector2i(int(floor(float(pawn["x"]))), int(floor(float(pawn["y"]))))
	var passes := [true, false] if prefer_medical else [false]
	for only_med in passes:
		for bi in _sorted_keys(map.buildings):
			var b: Dictionary = map.buildings[bi]
			if not ("Bed" in str(b.get("defName", ""))):
				continue
			if only_med and not bool(b.get("medical", false)):
				continue
			var key := "bed:%d" % int(bi)
			if is_reserved_by_other(key, str(pawn["id"]), clock):
				continue
			var c := map.cell_from_idx(int(bi))
			var p := map.find_path(start, c, false)
			if not p.is_empty() or start == c:
				reserve(key, str(pawn["id"]), clock)
				return {"type": "Sleep", "stage": "goto", "target_cell": c, "path": p, "progress": 0.0, "total": 100.0}
	return {"type": "Sleep", "stage": "work", "target_cell": start, "path": [], "progress": 0.0, "total": 100.0}


func _make_joy_job(pawn: Dictionary, map: RWorldMap, _clock: RWorldClock) -> Dictionary:
	var start := Vector2i(int(floor(float(pawn["x"]))), int(floor(float(pawn["y"]))))
	for bi in map.buildings.keys():
		if str(map.buildings[bi].get("defName", "")) == "HorseshoesPin":
			var c := map.cell_from_idx(int(bi))
			var p := map.find_path(start, c, true)
			if not p.is_empty() or start.distance_to(c) <= 2.0:
				return {"type": "Joy", "stage": "goto", "target_cell": c, "joy_kind": "Gaming_Dexterity", "path": p, "progress": 0.0, "total": 600.0}
	return {"type": "Joy", "stage": "work", "target_cell": start, "joy_kind": "Meditative", "path": [], "progress": 0.0, "total": 600.0}


func _make_wander_job(pawn: Dictionary, sim: Object) -> Dictionary:
	var map: RWorldMap = sim.map
	var clock: RWorldClock = sim.clock
	var start := Vector2i(int(floor(float(pawn["x"]))), int(floor(float(pawn["y"]))))
	for _attempt in range(6):
		var c := start + Vector2i(clock.randi_range(-3, 3), clock.randi_range(-3, 3))
		if map.is_passable(c):
			var p := map.find_path(start, c, false)
			if not p.is_empty():
				return {"type": "Wander", "stage": "goto", "target_cell": c, "path": p, "progress": 0.0, "total": 120.0}
	return {"type": "Wait", "stage": "work", "target_cell": start, "path": [], "progress": 0.0, "total": 120.0}


func _finish_job(pawn: Dictionary) -> void:
	pawn["sleeping"] = false
	release_all_for(str(pawn["id"]))
	pawn["job"] = null


func _find_pawn(list: Array, pid: String) -> Dictionary:
	for p in list:
		if str(p.get("id", "")) == pid:
			return p
	return {}
