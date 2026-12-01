extends SceneTree

const BalanceData = preload("res://scripts/balance.gd")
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
	print("=== Colony Mode V54 (3-Floor 48x30 + Shared Parts + ONI Fog + Perf + 7 Hazards) Test ===")
	_test_planet_triplex_and_shared_parts()
	_test_population_cap_and_presets()
	_test_oni_fog_and_build_ux()
	_test_all_seven_hazards()
	_test_scene_perf_and_layers()

	if _fails.is_empty():
		print("PASS: All Colony Mode V54 tests & performance assertions succeeded!")
		quit(0)
	else:
		print("FAILURES (%d):" % _fails.size())
		for f in _fails:
			print("  - " + f)
		quit(1)

func _test_planet_triplex_and_shared_parts() -> void:
	var sim: ColonySimScript = ColonySimScript.new()
	_check(ColonySimScript.GRID_W == 48 and ColonySimScript.GRID_H == 30, "Compact 3-floor map must be 48x30")
	_check(ColonySimScript.SURFACE_Y == 8, "3F surface Y must be 8")
	_check(ColonySimScript.FLOOR_BANDS.size() == 3, "Must define 3 floor bands (3F surface / 2F mid / 1F core)")
	_check(ColonySimScript.floor_number_for_y(8) == 3, "y=8 must map to 3F (surface)")
	_check(ColonySimScript.floor_number_for_y(15) == 2, "y=15 must map to 2F (mid)")
	_check(ColonySimScript.floor_number_for_y(24) == 1, "y=24 must map to 1F (core)")
	_check(ColonySimScript.MAX_POPULATION == 50, "Population cap must be 50")
	_check(ColonySimScript.BUILDINGS.size() == 28, "Expected 28 colony buildings")
	_check(sim.terrain.size() == 48 * 30, "Planet terrain should populate all 48x30 cells")
	_check(sim.minerals.size() >= 40, "Planet should contain abundant mineral veins (%d)" % sim.minerals.size())

	# 표준 Balance.MODULES 파트 데이터 공유 (SSOT) 검증
	var rad_sp := ColonySimScript.building_spec("colony_radiator")
	_check(str(rad_sp.get("std_kind", "")) == "oni_cooler", "colony_radiator must link to shared Balance.MODULES['oni_cooler']")
	var std_oni := BalanceData.module_spec("oni_cooler")
	_check(absf(float(rad_sp.get("mass", 0.0)) - float(std_oni.get("mass", 1.5))) < 0.01, "Shared mass must match Balance.module_spec('oni_cooler')")

	# 표준 파트 직접 배치 지원 검증 (oni_cooler, cosmo_pd)
	sim.load_preset("outpost_alpha")
	var direct_anchor := Vector2i(24 - 7, ColonySimScript.SURFACE_Y + 1)
	_check(sim.can_place("oni_cooler", direct_anchor, 0, false), "Direct placement of shared Balance part 'oni_cooler' must work")
	var placed_std := sim.place_building("oni_cooler", direct_anchor, 0, false, false)
	_check(placed_std != null and str(placed_std.spec().get("std_kind", "")) == "oni_cooler", "Placed standard part must retain shared SSOT spec")

func _test_population_cap_and_presets() -> void:
	var sim: ColonySimScript = ColonySimScript.new()
	sim.load_preset("outpost_alpha")
	_check(sim.colonists.size() == 10, "outpost_alpha must start with 10 colonists")
	sim.load_preset("subterranean_megacity")
	_check(sim.colonists.size() == 32, "subterranean_megacity must start with 32 colonists")
	# 복층 1층/2층/3층 모두 건물 배치 확인
	var floors_used := {1: 0, 2: 0, 3: 0}
	for b in sim.buildings:
		var fn := ColonySimScript.floor_number_for_y(b.cell.y)
		floors_used[fn] = int(floors_used[fn]) + 1
	_check(int(floors_used[3]) > 5 and int(floors_used[2]) > 5 and int(floors_used[1]) > 5, "Megacity must span 3F(%d), 2F(%d), and 1F(%d)" % [floors_used[3], floors_used[2], floors_used[1]])

	sim.load_preset("biosphere_50")
	_check(sim.colonists.size() == 50, "biosphere_50 must start with 50 colonists")
	_check(sim.housing_capacity == 50, "housing_capacity must cap at 50")
	var extra := sim.recruit_colonist(25, true)
	_check(extra == 0 and sim.colonists.size() == 50, "Population must NEVER exceed 50")

func _test_oni_fog_and_build_ux() -> void:
	var sim: ColonySimScript = ColonySimScript.new()
	sim.load_preset("outpost_alpha")
	_check(sim.fog_enabled, "ONI fog_enabled must default to true")
	_check(sim.is_explored(Vector2i(24, 8)), "3F surface hub area must be revealed")
	_check(not sim.is_explored(Vector2i(2, 28)), "Deep unexplored 1F corner must be shrouded in ONI Fog of War")
	var exp_before := sim.get_explored_ratio()
	var fog_rev_before := sim.fog_revision
	sim.reveal_circle(Vector2i(4, 26), 4)
	_check(sim.is_explored(Vector2i(2, 28)) and sim.get_explored_ratio() > exp_before and sim.fog_revision > fog_rev_before, "reveal_circle must expand ONI fog visibility")

	# GPU 48x30 data & fog image bake test
	var data_img := Image.create(ColonySimScript.GRID_W, ColonySimScript.GRID_H, false, Image.FORMAT_RGBA8)
	var fog_img := Image.create(ColonySimScript.GRID_W, ColonySimScript.GRID_H, false, Image.FORMAT_R8)
	sim.fill_gpu_data_images(data_img, fog_img)
	_check(data_img.get_pixel(24, 2).r8 == 0, "Sky pixel must encode tid=0")
	_check(fog_img.get_pixel(24, 8).r8 == 255, "Revealed pixel must encode fog=255")

	# Walkability, doors, doorless bulkheads, place/remove, snapshot
	var start_count := sim.buildings.size()
	var walk := sim.compute_walkability()
	_check(int(walk.walkable_count) > 12, "Preset colony should have walkable network")
	var anchor := Vector2i(24 - 7, ColonySimScript.SURFACE_Y + 1)
	var b := sim.place_building("colony_corridor", anchor, 0, false, false)
	_check(b != null and sim.buildings.size() == start_count + 1, "Building placement failed")
	_check(sim.remove_building(b.uid, true) and sim.buildings.size() == start_count, "Building removal failed")

func _test_all_seven_hazards() -> void:
	# 1) 운석 낙하 (랜덤 자원 + 돌)
	var sim_m: ColonySimScript = ColonySimScript.new()
	sim_m.auto_hazards_enabled = false
	sim_m.load_preset("outpost_alpha")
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

	var sim: ColonySimScript = ColonySimScript.new()
	sim.auto_hazards_enabled = false
	sim.load_preset("subterranean_megacity")
	sim.trigger_hazard("wild_alien")
	sim.trigger_hazard("alien_fleet")
	sim.trigger_hazard("disease")
	_check(sim.wild_aliens.size() == 2 and sim.alien_fleet.size() == 2 and sim.infected_count >= 1, "Alien/disease hazards must activate")
	for _i in 260:
		sim.step(0.05)
	_check(sim.alien_ships_defeated >= 1 or sim.wild_aliens_defeated >= 1, "Defense turrets must defeat alien threats")
	_check(sim.diseases_cured >= 1, "Medbay must cure infected colonists")

	sim.trigger_hazard("resource_shortage")
	_check(bool(sim.shortage_flags.get("ore", false)) or bool(sim.shortage_flags.get("alloy", false)) or bool(sim.shortage_flags.get("water", false)), "Resource shortage flags must activate")
	sim.trigger_hazard("heatwave")
	_check(sim.thermal_state == "overheat", "Heatwave must trigger overheat")
	sim.trigger_hazard("coldsnap")
	_check(sim.thermal_state == "freezing", "Coldsnap must trigger freezing")
	sim.thermal_event = "none"
	sim.thermal_event_timer = 0.0
	for _i in 120:
		sim.step(0.05)
	_check(sim.thermal_state == "normal", "Thermal control must stabilize back to normal")
	sim.trigger_hazard("food_shortage")
	_check(sim.starvation_active, "Food depletion must trigger starvation_active")

func _test_scene_perf_and_layers() -> void:
	var has_colony_mode := false
	for m in ModeSwitcherScript.MODES:
		if str(m.id) == "colony":
			has_colony_mode = true
			break
	_check(has_colony_mode, "ModeSwitcher.MODES must register 'colony' mode")

	var inst: ColonyModeScript = ColonyModeScene.instantiate()
	root.add_child(inst)
	inst._ready()
	_check(inst.terrain_layer != null and inst.buildings_layer != null and inst.dynamic_layer != null, "3-layer retained rendering nodes must initialize")
	inst.sim.load_preset("biosphere_50")
	inst.sim.auto_hazards_enabled = false
	inst._sync_retained_layers(true)
	inst._refresh_telemetry_hud()

	# Steady-state performance: 120 steps + retained layer sync -> 0 GPU uploads, 0 alert rebuilds, fast step time!
	var uploads_before: int = inst.terrain_layer.upload_count
	var alert_rebuilds_before: int = inst.alert_rebuild_count
	var t0 := Time.get_ticks_usec()
	for _i in 120:
		inst._process(0.016)
	var elapsed_ms := float(Time.get_ticks_usec() - t0) / 1000.0
	var avg_ms := elapsed_ms / 120.0
	print("COLONY_PERF_BENCH biosphere_50(48x30): 120 frames in %.2f ms (avg %.4f ms/frame, gpu_uploads_delta=%d, alert_rebuilds_delta=%d)" % [
		elapsed_ms, avg_ms, inst.terrain_layer.upload_count - uploads_before, inst.alert_rebuild_count - alert_rebuilds_before
	])
	_check(avg_ms < 1.0, "Average frame CPU time must be < 1.0 ms (got %.4f ms)" % avg_ms)
	_check(inst.terrain_layer.upload_count == uploads_before, "Steady-state frames must trigger 0 redundant GPU terrain texture uploads")
	_check(inst.alert_rebuild_count == alert_rebuilds_before, "Steady-state frames must trigger 0 redundant HUD alert rebuilds")

	# Hover clear + floor focus + fog toggle + view modes
	inst.hover_cell = Vector2i(24, 10)
	inst.has_hover_cell = true
	inst.select_building_kind("colony_hydroponics", false)
	_check(not inst.has_hover_cell, "select_building_kind must clear stale hover preview")
	inst.focus_floor(1)
	inst.focus_floor(2)
	inst.focus_floor(3)
	inst.toggle_fog_of_war()
	_check(not inst.sim.fog_enabled, "toggle_fog_of_war must disable fog")
	inst.toggle_fog_of_war()
	_check(inst.sim.fog_enabled, "toggle_fog_of_war must re-enable fog")
	inst.set_view_mode("crew_walk")
	_check(inst._crew_legend_panel.visible, "crew_walk must show 4-chip legend pill")
	inst.free()
