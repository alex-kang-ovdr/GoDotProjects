extends SceneTree

const ColonySimScript = preload("res://scripts/colony_sim.gd")
const ColonyModeScript = preload("res://scripts/colony_mode.gd")
const ColonyModeScene = preload("res://scenes/colony_mode.tscn")
const ModeSwitcherScript = preload("res://scripts/mode_switcher.gd")

var _fails: Array[String] = []

func _check(cond: bool, msg: String) -> void:
	if not cond:
		_fails.append(msg)
		push_error("FAIL: " + msg)

func _initialize() -> void:
	print("=== Colony Mode & 7 Planetary Hazards Test ===")
	_test_planet_and_catalog()
	_test_population_cap_and_presets()
	_test_build_ux_and_walkability()
	_test_all_seven_hazards()
	_test_scene_ui_and_modeswitcher()

	if _fails.is_empty():
		print("PASS: All Colony Mode & 7 Planetary Hazards tests succeeded!")
		quit(0)
	else:
		print("FAILURES (%d):" % _fails.size())
		for f in _fails:
			print("  - " + f)
		quit(1)

func _test_planet_and_catalog() -> void:
	var sim: ColonySimScript = ColonySimScript.new()
	_check(ColonySimScript.GRID_W == 80 and ColonySimScript.GRID_H == 56, "Mega-planet grid must be 80x56")
	_check(ColonySimScript.MAX_POPULATION == 50, "Population cap must be 50")
	_check(ColonySimScript.BUILDINGS.size() == 28, "Expected 28 colony buildings, got %d" % ColonySimScript.BUILDINGS.size())
	_check(ColonySimScript.CATEGORIES.size() == 5, "Expected 5 categories matching Build Mode")
	_check(sim.terrain.size() == 80 * 56, "Planet terrain should populate all 80x56 cells")
	_check(sim.minerals.size() >= 80, "Planet should contain abundant mineral veins (%d)" % sim.minerals.size())
	var has_strata := {"sky": false, "regolith": false, "basalt": false, "ice_aquifer": false, "crystal_deep": false, "magma_core": false}
	for v in sim.terrain.values():
		var k := str(v)
		if has_strata.has(k):
			has_strata[k] = true
	for k in has_strata:
		_check(bool(has_strata[k]), "Missing planet stratum: " + k)

func _test_population_cap_and_presets() -> void:
	var sim: ColonySimScript = ColonySimScript.new()
	sim.load_preset("outpost_alpha")
	_check(sim.colonists.size() == 10, "outpost_alpha must start with 10 colonists")
	sim.load_preset("subterranean_megacity")
	_check(sim.colonists.size() == 32, "subterranean_megacity must start with 32 colonists")
	sim.load_preset("biosphere_50")
	_check(sim.colonists.size() == 50, "biosphere_50 must start with 50 colonists")
	_check(sim.housing_capacity == 50, "housing_capacity must cap at 50")
	var extra := sim.recruit_colonist(25, true)
	_check(extra == 0 and sim.colonists.size() == 50, "Population must NEVER exceed 50 even when recruiting 25 more")

func _test_build_ux_and_walkability() -> void:
	var sim: ColonySimScript = ColonySimScript.new()
	sim.load_preset("outpost_alpha")
	var start_count := sim.buildings.size()
	var walk := sim.compute_walkability()
	_check(int(walk.walkable_count) > 15, "Preset colony should have walkable network")
	_check(not sim.bulkheads.is_empty(), "Colony must auto-generate bulkheads and doors")
	var door_count := 0
	var wall_count := 0
	for bh_v in sim.bulkheads.values():
		var bh: Dictionary = bh_v
		if str(bh.kind) == "door":
			door_count += 1
		else:
			wall_count += 1
	_check(door_count > 0 and wall_count > 0, "Colony must have both doors (%d) and doorless bulkheads (%d)" % [door_count, wall_count])

	# Place adjacent corridor & remove
	var anchor := Vector2i(39 - 7, ColonySimScript.SURFACE_Y + 1)
	_check(sim.can_place("colony_corridor", anchor, 0, false), "Should allow placing corridor adjacent to colony")
	var b := sim.place_building("colony_corridor", anchor, 0, false, false)
	_check(b != null and sim.buildings.size() == start_count + 1, "Building placement failed")
	_check(sim.remove_building(b.uid, true) and sim.buildings.size() == start_count, "Building removal failed")

	# Snapshot export/restore
	var snap := sim.export_snapshot()
	sim.restore_snapshot(snap, true)
	_check(sim.buildings.size() == start_count, "Snapshot restore must preserve building count")

func _test_all_seven_hazards() -> void:
	# 1) 운석 낙하 (랜덤 자원 + 돌) - 비요격 착탄 시 운석암(meteor_rock) + 광맥 + 돌 증가 검증
	var sim_m: ColonySimScript = ColonySimScript.new()
	sim_m.auto_hazards_enabled = false
	sim_m.load_preset("outpost_alpha") # 방공포탑 없음 -> 착탄 확정!
	var stone_before := sim_m.stone_stock
	var ore_before := sim_m.ore_stock
	var water_before := sim_m.water_stock
	sim_m.trigger_hazard("meteor")
	_check(sim_m.active_meteors.size() == 2, "Meteor hazard should spawn 2 falling meteors")
	for _i in 180:
		sim_m.step(0.05)
	_check(sim_m.meteors_landed >= 1, "Unintercepted meteors must impact planet surface")
	_check(sim_m.stone_stock > stone_before, "Meteor impact must drop stone_stock")
	_check(sim_m.ore_stock > ore_before or sim_m.water_stock > water_before, "Meteor impact must drop random mineral resource")
	var meteor_rock_found := false
	for c in sim_m.terrain:
		if str(sim_m.terrain[c]) == "meteor_rock" and sim_m.minerals.has(c):
			meteor_rock_found = true
			break
	_check(meteor_rock_found, "Meteor impact must deposit meteor_rock terrain + mineral vein")

	# 방공포탑 있는 메가시티에서 운석 요격 + 외계함대 + 야생외계생물 + 질병 치료 검증
	var sim: ColonySimScript = ColonySimScript.new()
	sim.auto_hazards_enabled = false
	sim.load_preset("subterranean_megacity")

	# 2) 야생 외계 생명체
	sim.trigger_hazard("wild_alien")
	_check(sim.wild_aliens.size() == 2, "Wild alien hazard must spawn 2 creatures")

	# 3) 지성 외계 함대
	sim.trigger_hazard("alien_fleet")
	_check(sim.alien_fleet.size() == 2, "Alien fleet hazard must spawn 2 orbital raiders")

	# 4) 질병 + 의무동 치료
	sim.trigger_hazard("disease")
	_check(sim.infected_count >= 1, "Disease outbreak must infect colonists")

	# 알림 배너에 활성 위험 3종 이상 표시 확인
	var alerts := sim.get_active_hazard_alerts()
	var alert_kinds: Dictionary = {}
	for al in alerts:
		alert_kinds[str(al.kind)] = true
	_check(alert_kinds.has("wild_alien"), "Alerts must include wild_alien")
	_check(alert_kinds.has("alien_fleet"), "Alerts must include alien_fleet")
	_check(alert_kinds.has("disease"), "Alerts must include disease")

	# 시뮬레이션 진행 -> 방공포탑 요격 + 의무동 완치 확인
	for _i in 260:
		sim.step(0.05)
	_check(sim.alien_ships_defeated >= 1 or sim.wild_aliens_defeated >= 1, "Defense turrets must defeat alien threats")
	_check(sim.diseases_cured >= 1, "Medbay must cure infected colonists")

	# 5) 자원 부족
	sim.trigger_hazard("resource_shortage")
	_check(bool(sim.shortage_flags.get("ore", false)) or bool(sim.shortage_flags.get("alloy", false)) or bool(sim.shortage_flags.get("water", false)), "Resource shortage flags must activate")

	# 6) 온도 관리 (폭염 과열 + 한파 혹한 + 방열탑 복원)
	sim.trigger_hazard("heatwave")
	_check(sim.thermal_state == "overheat", "Heatwave must trigger overheat state")
	sim.trigger_hazard("coldsnap")
	_check(sim.thermal_state == "freezing", "Coldsnap must trigger freezing state")
	sim.thermal_event = "none"
	sim.thermal_event_timer = 0.0
	for _i in 120:
		sim.step(0.05)
	_check(sim.thermal_state == "normal", "Radiators/thermal control must stabilize temperature back to normal (%.1f°C)" % sim.avg_temp_c)

	# 7) 식량 부족
	sim.trigger_hazard("food_shortage")
	_check(sim.starvation_active, "Food depletion must trigger starvation_active")
	var food_alerts := sim.get_active_hazard_alerts()
	var has_food_alert := false
	for al in food_alerts:
		if str(al.kind) == "food":
			has_food_alert = true
			break
	_check(has_food_alert, "Food shortage must appear in active hazard alerts")

func _test_scene_ui_and_modeswitcher() -> void:
	var has_colony_mode := false
	for m in ModeSwitcherScript.MODES:
		if str(m.id) == "colony":
			has_colony_mode = true
			break
	_check(has_colony_mode, "ModeSwitcher.MODES must register 'colony' mode")

	var inst: ColonyModeScript = ColonyModeScene.instantiate()
	root.add_child(inst)
	inst._ready()
	_check(inst.sim != null and inst.world_canvas != null, "ColonyMode scene must initialize sim & world_canvas")
	_check(inst.mode_switcher != null and inst.mode_switcher.active_mode_id == "colony", "ModeSwitcher must be initialized to 'colony'")

	# 호버 미리보기 클리어 규칙 검증 (select_building_kind 시 즉시 해제)
	inst.hover_cell = Vector2i(39, 14)
	inst.has_hover_cell = true
	inst.select_building_kind("colony_hydroponics", false)
	_check(not inst.has_hover_cell, "select_building_kind must clear stale hover preview")

	# Undo / Redo + Symmetry + View modes
	inst.toggle_symmetry()
	_check(inst.symmetry_enabled, "toggle_symmetry must work")
	inst.set_view_mode("crew_walk")
	_check(inst.view_mode == "crew_walk" and inst._crew_legend_panel.visible, "crew_walk must show 4-chip legend pill")
	inst.set_view_mode("mineral")
	_check(inst.view_mode == "mineral" and not inst._crew_legend_panel.visible, "mineral view mode must hide crew legend")

	inst.free()
