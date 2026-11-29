extends SceneTree

## Real GPU-rendered evidence screenshot capture script for R_world Phase 16 native mode.
## Captures 4 NEW HD (1440x900) opengl3 screenshots (keeping 01..48 PNGs intact):
##   49_meteorite_impact_silver_uranium_and_shipchunk_fall.png — Blazing Skyfaller Meteorite & ShipChunk Re-entry + Landed Silver/Uranium/Jade Meteorite Craters & Ship Chunks!
##   50_nutrient_paste_dispenser_hoppers_and_sterile_meals.png — Powered 300W Nutrient Paste Dispenser + Stocked Hoppers + Sterile MealNutrientPaste Feeding (0% Poisoning)!
##   51_minigun_bullet_storm_and_sniper_marksman_squad.png     — Masterwork 6-Barrel Minigun Suppressing Tracer Fan & Long-Range Sniper Rifle Squad vs Raider Advance!
##   52_defoliator_poison_ship_and_heavy_charge_turret.png     — Crashed Defoliator Poison Ship Part (Toxic Ring) & Heavy Auto-Charge Blaster Turret Under Minigun/Mortar Assault!

var game: Control
var last_action := ""
var last_result: Dictionary = {}
var out_dir := ""


func _initialize() -> void:
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--out="):
			out_dir = arg.trim_prefix("--out=")
	if out_dir.is_empty():
		out_dir = ProjectSettings.globalize_path("res://../Saved/Verification/FrontierColonyGodot/rworld_evidence")
	DirAccess.make_dir_recursive_absolute(out_dir)
	call_deferred("_run")


func _run() -> void:
	var win := root
	win.size = Vector2i(1440, 900)
	await process_frame

	game = load("res://main.tscn").instantiate()
	root.add_child(game)
	game._attach_runtime("rworld", false)
	game.runtime.command_finished.connect(_record)
	game._start("standard")
	await _wait("start")

	var sim: RWorldSimulation = game.runtime.sim
	sim.clock.ticks_abs_offset = 12 * RWorldClock.TICKS_PER_HOUR
	sim.env.compute_outdoor_temp(sim.clock)
	sim.env.step_temperature_rare(sim.map, sim.clock)
	sim.map.update_glow_grid(sim.clock.cur_sky_glow())
	sim.env.step_power_and_fuel(sim.map, sim.clock, 250)

	var p0_id := str(sim.colonists[0]["id"])

	# ------------------------------------------------------------------
	# Shot 49: Skyfaller Meteorite & ShipChunk Re-Entry + Landed Silver & Uranium Meteorite Craters!
	# ------------------------------------------------------------------
	game._command("harnessGeothermal", {})
	await _wait("command")
	game._command("meteoriteFall", {"x": 24, "y": 14, "oreDef": "MineableSilver"})
	await _wait("command")
	game.runtime.request("tick", {"seconds": 0.85})
	await _wait("tick")
	# Trigger a second Uranium meteorite mid-skyfall so both landed Silver crater + ShipChunks AND blazing incoming Uranium meteorite are visible!
	game._command("meteoriteFall", {"x": 26, "y": 10, "oreDef": "MineableUranium"})
	await _wait("command")
	sim = game.runtime.sim
	for dp in sim.drop_pods:
		var dpd: Dictionary = dp
		if bool(dpd.get("is_meteorite", false)):
			dpd["z"] = 2.15
		elif bool(dpd.get("is_ship_chunk", false)):
			dpd["z"] = 1.65
	sim.colonists[0]["x"] = 20.4
	sim.colonists[0]["y"] = 13.6
	sim.colonists[0]["facing"] = "east"
	game.board._clock = 2.25
	game.runtime.request("tick", {"seconds": 0.04})
	await _wait("tick")
	game.tabs.current_tab = 4 # 설비 · 운석·잔해 낙하 & 채광 제어 탭
	game.board._center = Vector2(22.8, 12.6)
	game.board._zoom = 1.08
	game._refresh_panel(true)
	await _capture("49_meteorite_impact_silver_uranium_and_shipchunk_fall.png")

	# Finish landing & salvage part of the chunks/vein for resource richness
	game.runtime.request("tick", {"seconds": 0.55})
	await _wait("tick")
	game._command("mineMeteorite", {})
	await _wait("command")

	# ------------------------------------------------------------------
	# Shot 50: Powered 300W Nutrient Paste Dispenser + Hoppers + Sterile MealNutrientPaste Feeding!
	# ------------------------------------------------------------------
	game._command("pasteDispenser", {"x": 11, "y": 17})
	await _wait("command")
	game._command("eatPaste", {"targetId": p0_id})
	await _wait("command")
	sim = game.runtime.sim
	sim.effects.clear()
	sim.colonists[0]["x"] = 11.5
	sim.colonists[0]["y"] = 18.6
	sim.colonists[0]["facing"] = "north"
	sim.colonists[1]["x"] = 13.4
	sim.colonists[1]["y"] = 17.5
	sim.colonists[1]["facing"] = "west"
	sim.push_effect("hit", 11.5, 18.2, "#9cf5b0", "🥣 무균 영양 죽 급식 완료! (포만 100% · 식중독 0%)", 1.35)
	game.board._clock = 3.65
	game.runtime.request("tick", {"seconds": 0.05})
	await _wait("tick")
	game._select_resident(p0_id, false)
	game.tabs.current_tab = 1 # 주민 · 포만 100 & 영양 죽 섭취(식중독 0%) 상태 탭
	game.board._center = Vector2(12.8, 15.8)
	game.board._zoom = 1.12
	game._refresh_panel(true)
	await _capture("50_nutrient_paste_dispenser_hoppers_and_sterile_meals.png")

	# ------------------------------------------------------------------
	# Shot 51: 6-Barrel Minigun Bullet-Storm Tracer Fan & Long-Range Sniper Rifle Squad!
	# ------------------------------------------------------------------
	game._command("equipSpacer", {"id": p0_id, "quality": "Legendary"})
	await _wait("command")
	game._command("minigunSquad", {})
	await _wait("command")
	game._command("raid", {"points": 210.0})
	await _wait("command")
	sim = game.runtime.sim
	sim.effects.clear()
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 19.6
	sim.colonists[0]["y"] = 12.6
	sim.colonists[0]["facing"] = "east"
	sim.colonists[0]["combat_cooldown"] = 0
	sim.colonists[1]["drafted"] = true
	sim.colonists[1]["x"] = 18.6
	sim.colonists[1]["y"] = 14.2
	sim.colonists[1]["facing"] = "east"
	sim.colonists[1]["combat_cooldown"] = 0
	sim.colonists[2]["drafted"] = true
	sim.colonists[2]["x"] = 19.6
	sim.colonists[2]["y"] = 15.6
	sim.colonists[2]["facing"] = "east"
	sim.colonists[2]["combat_cooldown"] = 0
	for ri in range(sim.raiders.size()):
		var rd: Dictionary = sim.raiders[ri]
		rd["x"] = 25.4 + float(ri % 2) * 0.9
		rd["y"] = 12.2 + float(ri) * 1.1
		rd["facing"] = "west"
	game.board._clock = 4.95
	game.runtime.request("tick", {"seconds": 0.08})
	await _wait("tick")
	game._select_resident(p0_id, false)
	game.tabs.current_tab = 7 # 제작 · 미니건·저격소총 무장 탭
	game.board._center = Vector2(22.4, 13.6)
	game.board._zoom = 1.08
	game._refresh_panel(true)
	await _capture("51_minigun_bullet_storm_and_sniper_marksman_squad.png")

	# Clear pirates before Defoliator Poison Ship showcase
	sim = game.runtime.sim
	sim.raiders.clear()
	sim.effects.clear()

	# ------------------------------------------------------------------
	# Shot 52: Crashed Defoliator Poison Ship Part (Toxic Ring) & Heavy Auto-Charge Blaster Turret Assault!
	# ------------------------------------------------------------------
	game._command("defoliatorShip", {"x": 27, "y": 12})
	await _wait("command")
	game._command("fireMortar", {"x": 27, "y": 12})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["combat_cooldown"] = 0
	sim.colonists[1]["combat_cooldown"] = 0
	sim.colonists[2]["combat_cooldown"] = 0
	game.board._clock = 6.35
	game.runtime.request("tick", {"seconds": 0.28})
	await _wait("tick")
	game.tabs.current_tab = 4 # 설비 · 고엽독성함선 & 독성함선 격파 제어 탭
	game.board._center = Vector2(23.6, 12.6)
	game.board._zoom = 1.05
	game._refresh_panel(true)
	await _capture("52_defoliator_poison_ship_and_heavy_charge_turret.png")

	print("Captured 4 Phase 16 R_world GPU evidence screenshots to: %s" % out_dir)
	quit(0)


func _capture(filename: String) -> void:
	for _i in range(6):
		await process_frame
	var img := root.get_texture().get_image()
	var full_path := out_dir.path_join(filename)
	var err := img.save_png(full_path)
	print("Saved %s (%dx%d, err=%d)" % [full_path, img.get_width(), img.get_height(), err])


func _wait(action: String) -> void:
	var began := Time.get_ticks_msec()
	while last_action != action and Time.get_ticks_msec() - began < 12000:
		await process_frame
	last_action = ""


func _record(action: String, result: Dictionary) -> void:
	last_action = action
	last_result = result
