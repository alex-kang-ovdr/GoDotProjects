extends SceneTree

## Real GPU-rendered evidence screenshot capture script for R_world Phase 6 native mode.
## Captures 4 NEW HD (1440x900) opengl3 screenshots (keeping 01..08 PNGs intact):
##   09_geothermal_and_hydroponics_greenhouse.png — Geothermal 3,600W Plant + PowerNet Overlay + SunLamp & Hydroponics 280% Greenhouse!
##   10_insectoid_hive_infestation_battle.png     — Bioluminescent Insectoid Hives + GlowPods + Jelly + Power-Armored Squad vs Megaspider/Spelopede/Megascarab!
##   11_marriage_ceremony_and_social_relations.png— Colony Wedding on MarriageSpot + Heart/Proposal Speech Bubbles + Spouse +96 & +40 Mood Inspector!
##   12_polar_winter_night_greenhouse_oasis.png   — Midnight (-23°C) IceSheet Snowstorm powered by Geothermal + Glowing Indoor Greenhouse Oasis!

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
	# Shot 9: Geothermal Generator (3,600W) + PowerNet Overlay + SunLamp Hydroponics Greenhouse!
	# ------------------------------------------------------------------
	game._command("harnessGeothermal", {})
	await _wait("command")
	game._command("buildGreenhouse", {"x": 21, "y": 17})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["x"] = 20.5
	sim.colonists[0]["y"] = 9.2
	sim.colonists[0]["facing"] = "north"
	sim.colonists[1]["x"] = 23.5
	sim.colonists[1]["y"] = 19.5
	sim.colonists[1]["facing"] = "east"
	sim.colonists[2]["x"] = 15.2
	sim.colonists[2]["y"] = 13.5
	sim.colonists[2]["facing"] = "east"
	game.runtime.request("tick", {"seconds": 0.1})
	await _wait("tick")
	game.board.overlay = "power"
	game.board._center = Vector2(20.6, 14.2)
	game.board._zoom = 0.90
	game.tabs.current_tab = 4 # 설비 (발전 5300W = 지열 3600W + 태양광 1700W!)
	game._refresh_panel(true)
	await _capture("09_geothermal_and_hydroponics_greenhouse.png")

	# ------------------------------------------------------------------
	# Shot 10: Subterranean Insectoid Hive Infestation + Power-Armored Squad vs Megaspider/Spelopede/Megascarab!
	# ------------------------------------------------------------------
	game.board.overlay = ""
	var p0_id := str(sim.colonists[0]["id"])
	var p2_id := str(sim.colonists[2]["id"])
	game._command("equipSpacer", {"id": p0_id, "quality": "Legendary"})
	await _wait("command")
	game._command("equipSpacer", {"id": p2_id, "quality": "Masterwork"})
	await _wait("command")
	game._command("infestation", {"x": 26, "y": 10})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 22.4
	sim.colonists[0]["y"] = 10.6
	sim.colonists[0]["facing"] = "east"
	sim.colonists[0]["combat_cooldown"] = 1
	sim.colonists[2]["drafted"] = true
	sim.colonists[2]["x"] = 22.6
	sim.colonists[2]["y"] = 12.6
	sim.colonists[2]["facing"] = "east"
	sim.colonists[2]["combat_cooldown"] = 2
	for i in range(sim.raiders.size()):
		sim.raiders[i]["x"] = 25.4 + float(i % 2) * 1.6
		sim.raiders[i]["y"] = 10.4 + float(i) * 1.15
		sim.raiders[i]["facing"] = "west"
		sim.raiders[i]["combat_cooldown"] = 8
	game.runtime.request("tick", {"seconds": 0.12})
	await _wait("tick")
	game.board._center = Vector2(24.5, 11.8)
	game.board._zoom = 1.04
	game.tabs.current_tab = 9 # 기록 탭 (곤충 군락 출현 로그)
	game._refresh_panel(true)
	await _capture("10_insectoid_hive_infestation_battle.png")

	# ------------------------------------------------------------------
	# Shot 11: Colony Marriage Ceremony + Heart/Proposal Speech Bubbles + Social Relations Inspector!
	# ------------------------------------------------------------------
	sim.raiders.clear()
	sim.effects.clear()
	for c in sim.colonists:
		c["drafted"] = false
	game._command("luxuryRoom", {})
	await _wait("command")
	game._command("marriage", {})
	await _wait("command")
	game._select_resident(p0_id, false)
	game.runtime.request("tick", {"seconds": 0.1})
	await _wait("tick")
	game.board._center = Vector2(14.5, 12.5)
	game.board._zoom = 1.15
	game.tabs.current_tab = 1 # 주민 인스펙터 (결혼함 +40 & 사회 관계 배우자 +96!)
	game._refresh_panel(true)
	await _capture("11_marriage_ceremony_and_social_relations.png")

	# ------------------------------------------------------------------
	# Shot 12: Polar IceSheet Midnight (-23°C) Snowstorm + Geothermal & SunLamp Hydroponics Oasis!
	# ------------------------------------------------------------------
	game._command("switchBiome", {"biome": "IceSheet", "seed": 914159})
	await _wait("command")
	game._command("luxuryRoom", {})
	await _wait("command")
	game._command("harnessGeothermal", {})
	await _wait("command")
	game._command("buildGreenhouse", {"x": 21, "y": 15})
	await _wait("command")
	game._command("weather", {"kind": "SnowHard"})
	await _wait("command")
	game._command("setHour", {"hour": 23})
	await _wait("command")
	sim = game.runtime.sim
	sim.env.step_power_and_fuel(sim.map, sim.clock, 250)
	sim.env.step_temperature_rare(sim.map, sim.clock)
	sim.map.update_glow_grid(sim.clock.cur_sky_glow())
	sim.colonists[0]["x"] = 23.5
	sim.colonists[0]["y"] = 17.5
	sim.colonists[0]["facing"] = "east"
	sim.colonists[0]["social_mote"] = {"icon": "heart", "expires": sim.clock.ticks_game + 600}
	sim.colonists[1]["x"] = 13.5
	sim.colonists[1]["y"] = 12.5
	sim.colonists[1]["facing"] = "east"
	sim.colonists[2]["x"] = 19.6
	sim.colonists[2]["y"] = 9.0
	sim.colonists[2]["facing"] = "north"
	game.runtime.request("tick", {"seconds": 0.12})
	await _wait("tick")
	game.board._center = Vector2(18.8, 13.6)
	game.board._zoom = 0.88
	game.tabs.current_tab = 4 # 설비 탭 (심야 지열 3600W 상시 발전!)
	game._refresh_panel(true)
	await _capture("12_polar_winter_night_greenhouse_oasis.png")

	print("Captured 4 Phase 6 R_world GPU evidence screenshots to: %s" % out_dir)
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
