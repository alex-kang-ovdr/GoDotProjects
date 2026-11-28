extends SceneTree

## Real GPU-rendered evidence screenshot capture script for R_world Phase 8 native mode.
## Captures 4 NEW HD (1440x900) opengl3 screenshots (keeping 01..16 PNGs intact):
##   17_deep_drill_scanner_and_ore_overlay.png — Ground-Penetrating Scanner + 2x DeepDrills + Glowing Underground Plasteel/Uranium/Jade Ore Veins!
##   18_wind_turbine_and_solar_eclipse.png     — Dual Spinning 3-Blade Wind Turbines + Power Grid Overlay during a Solar Eclipse (개기 일식)!
##   19_heavy_autocannon_sniper_turrets_vs_mechs.png — Heavy Autocannon + Uranium Slug Sniper Turret Battery & Power Armor Squad vs Mechanoids!
##   20_rare_thrumbo_and_solar_flare_emp.png   — Majestic Giant Rare Thrumbo (400 HP Inspector) + Solar Flare EMP Sparks!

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

	# ------------------------------------------------------------------
	# Shot 17: Ground-Penetrating Scanner + 2x DeepDrills + Underground Plasteel/Uranium/Jade Ore Overlay!
	# ------------------------------------------------------------------
	game._command("harnessGeothermal", {})
	await _wait("command")
	game._command("deepMining", {})
	await _wait("command")
	sim = game.runtime.sim
	sim.effects.clear()
	game._command("drillOre", {})
	await _wait("command")
	sim.colonists[0]["x"] = 14.8
	sim.colonists[0]["y"] = 17.5
	sim.colonists[0]["facing"] = "east"
	sim.colonists[1]["x"] = 17.4
	sim.colonists[1]["y"] = 17.6
	sim.colonists[1]["facing"] = "east"
	sim.colonists[2]["x"] = 23.3
	sim.colonists[2]["y"] = 17.6
	sim.colonists[2]["facing"] = "west"
	game.board.overlay = "deep_ore"
	game.board._clock = 1.35
	game.runtime.request("tick", {"seconds": 0.12})
	await _wait("tick")
	game.board._center = Vector2(18.2, 16.2)
	game.board._zoom = 1.06
	game.tabs.current_tab = 4 # 설비 · 심층 스캐너·시추기 탭
	game._refresh_panel(true)
	await _capture("17_deep_drill_scanner_and_ore_overlay.png")

	# ------------------------------------------------------------------
	# Shot 18: Dual Spinning 3-Blade Wind Turbines + Power Grid during Solar Eclipse (개기 일식)!
	# ------------------------------------------------------------------
	game._command("windTurbine", {"x": 16, "y": 7})
	await _wait("command")
	game._command("windTurbine", {"x": 23, "y": 7})
	await _wait("command")
	game._command("spaceCondition", {"condition": "Eclipse"})
	await _wait("command")
	sim = game.runtime.sim
	# Connect second wind turbine at (23, 7) to main conduit at (18, 11)
	for cx in range(18, 24):
		var pc := Vector2i(cx, 8)
		if sim.map.in_bounds(pc) and not sim.map.buildings.has(sim.map.idx(pc)):
			sim._spawn_building(pc, "PowerConduit", "Steel")
	sim.env.step_power_and_fuel(sim.map, sim.clock, 0)
	game.board.overlay = "power"
	game.board._clock = 2.45
	game.runtime.request("tick", {"seconds": 0.12})
	await _wait("tick")
	game.board._center = Vector2(18.5, 10.2)
	game.board._zoom = 0.98
	game.tabs.current_tab = 4 # 설비 · 풍력 발전 · 개기 일식 탭
	game._refresh_panel(true)
	await _capture("18_wind_turbine_and_solar_eclipse.png")

	# Clear Eclipse & power overlay before heavy turret battle
	game._command("spaceCondition", {"condition": ""})
	await _wait("command")
	game.board.overlay = ""

	# ------------------------------------------------------------------
	# Shot 19: Heavy Autocannon + Uranium Slug Sniper Turret Battery vs Mechanoid Centipede Assault!
	# ------------------------------------------------------------------
	var p0_id := str(sim.colonists[0]["id"])
	var p2_id := str(sim.colonists[2]["id"])
	game._command("equipSpacer", {"id": p0_id, "quality": "Legendary"})
	await _wait("command")
	game._command("equipSpacer", {"id": p2_id, "quality": "Masterwork"})
	await _wait("command")
	game._command("heavyTurrets", {})
	await _wait("command")
	game._command("mechRaid", {"points": 320.0})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 19.2
	sim.colonists[0]["y"] = 13.6
	sim.colonists[0]["facing"] = "east"
	sim.colonists[0]["combat_cooldown"] = 1
	sim.colonists[2]["drafted"] = true
	sim.colonists[2]["x"] = 19.2
	sim.colonists[2]["y"] = 15.2
	sim.colonists[2]["facing"] = "east"
	sim.colonists[2]["combat_cooldown"] = 2
	for i in range(sim.raiders.size()):
		sim.raiders[i]["x"] = 25.8 + float(i % 2) * 1.8
		sim.raiders[i]["y"] = 12.2 + float(i) * 1.45
		sim.raiders[i]["facing"] = "west"
		sim.raiders[i]["combat_cooldown"] = 3
	# Reset turret burst cooldowns right before ticking so tracers & hits are live in frame!
	for hc in [Vector2i(20, 12), Vector2i(20, 16)]:
		var hci := sim.map.idx(hc)
		if sim.map.buildings.has(hci):
			sim.map.buildings[hci]["burst_cooldown"] = 1
	game.runtime.request("tick", {"seconds": 0.12})
	await _wait("tick")
	game.board._center = Vector2(22.4, 13.8)
	game.board._zoom = 1.04
	game.tabs.current_tab = 4
	game._refresh_panel(true)
	await _capture("19_heavy_autocannon_sniper_turrets_vs_mechs.png")

	# Clear combat state before Shot 20
	sim.raiders.clear()
	sim.projectiles.clear()
	sim.effects.clear()
	for c in sim.colonists:
		c["drafted"] = false

	# ------------------------------------------------------------------
	# Shot 20: Majestic Giant Rare Thrumbo (HP 400 Inspector) + Solar Flare EMP Sparks!
	# ------------------------------------------------------------------
	game._command("luxuryRoom", {})
	await _wait("command")
	game._command("thrumbo", {})
	await _wait("command")
	game._command("spaceCondition", {"condition": "SolarFlare"})
	await _wait("command")
	sim = game.runtime.sim
	var thrumbo_id := ""
	for a in sim.animals:
		if str(a.get("species", "")) == "Thrumbo":
			a["x"] = 22.4
			a["y"] = 11.4
			a["facing"] = "west"
			thrumbo_id = str(a["id"])
			break
	sim.colonists[0]["x"] = 18.6
	sim.colonists[0]["y"] = 11.6
	sim.colonists[0]["facing"] = "east"
	sim.colonists[1]["x"] = 17.8
	sim.colonists[1]["y"] = 13.2
	sim.colonists[1]["facing"] = "east"
	game.board._clock = 3.2
	game.runtime.request("tick", {"seconds": 0.08})
	await _wait("tick")
	if not thrumbo_id.is_empty():
		game._select_animal(thrumbo_id)
	game.board._center = Vector2(19.6, 11.6)
	game.board._zoom = 1.05
	game._refresh_panel(true)
	await _capture("20_rare_thrumbo_and_solar_flare_emp.png")

	print("Captured 4 Phase 8 R_world GPU evidence screenshots to: %s" % out_dir)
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
