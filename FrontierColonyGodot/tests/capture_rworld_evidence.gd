extends SceneTree

## Real GPU-rendered evidence screenshot capture script for R_world Phase 4 native mode.
## Captures 4 HD (1440x900) opengl3 screenshots:
##   01_night_lighting_and_starship.png    — Dusk/Night ambient lighting + TorchLamp warm glow pools + Assembled Starship charging cyan!
##   02_bionic_surgery_and_letter_popup.png— Bionic Arm + Bionic Eye surgery (Manipulation 125%, Sight 125%) + Open Clickable Letter Popup!
##   03_world_planet_map_and_caravans.png  — Interactive Multi-Biome RimWorld Planet World Map + Settlements + 2 Live Traveling Caravans!
##   04_desert_biome_and_ship_launch.png   — Desert Biome (Sand/SoftSand dunes + Oasis + Boomalope) + Starship Escape Launch Victory!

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

	# ------------------------------------------------------------------
	# Shot 1: Night Lighting (22:00) + Warm Torch Glow Pools + Assembled Starship Charging!
	# ------------------------------------------------------------------
	game._command("assembleShip", {"x": 24, "y": 10})
	await _wait("command")
	game._command("startReactor", {})
	await _wait("command")
	game._command("setHour", {"hour": 22})
	await _wait("command")
	var sim: RWorldSimulation = game.runtime.sim
	sim.ship_charge_progress = 0.54
	sim.env.step_power_and_fuel(sim.map, sim.clock, 250)
	# Place colonists around cabin yard & ship launchpad
	sim.colonists[0]["x"] = 20.5
	sim.colonists[0]["y"] = 11.4
	sim.colonists[0]["facing"] = "east"
	sim.colonists[1]["x"] = 14.5
	sim.colonists[1]["y"] = 14.6
	sim.colonists[1]["facing"] = "south"
	sim.colonists[2]["x"] = 12.2
	sim.colonists[2]["y"] = 12.5
	sim.colonists[2]["facing"] = "east"
	game.runtime.request("tick", {"seconds": 0.1})
	await _wait("tick")
	game.board._center = Vector2(19.0, 11.4)
	game.board._zoom = 0.90
	game.tabs.current_tab = 0 # 목표 & 우주선 시퀀스 탭
	game._refresh_panel(true)
	await _capture("01_night_lighting_and_starship.png")

	# ------------------------------------------------------------------
	# Shot 2: Daytime Bionic Surgery (125% Manipulation & Sight) + Clickable Letter Popup!
	# ------------------------------------------------------------------
	game._command("setHour", {"hour": 12})
	await _wait("command")
	var p0_id := str(game.runtime.sim.colonists[0]["id"])
	game._command("surgery", {"patientId": p0_id, "bionic": "BionicArm"})
	await _wait("command")
	game._command("surgery", {"patientId": p0_id, "bionic": "BionicEye"})
	await _wait("command")
	game._select_resident(p0_id, false)
	game.runtime.request("tick", {"seconds": 0.1})
	await _wait("tick")
	game.board._center = Vector2(18.6, 11.4)
	game.board._zoom = 0.94
	game.tabs.current_tab = 1 # 주민 인스펙터 (조작 125% / 시야 125% / 바이오닉 헤디프)
	game._refresh_panel(true)
	# Open RimWorld clickable letter popup for the newest Bionic Surgery letter!
	var ltrs: Array = game.state.get("letters", [])
	if not ltrs.is_empty():
		game.open_letter_popup(ltrs[0])
		if game.active_letter_dialog != null:
			game.active_letter_dialog.position = Vector2i(240, 260)
	await _capture("02_bionic_surgery_and_letter_popup.png")
	if game.active_letter_dialog != null and is_instance_valid(game.active_letter_dialog):
		game.active_letter_dialog.queue_free()
		game.active_letter_dialog = null
	await process_frame

	# ------------------------------------------------------------------
	# Shot 3: Interactive Planet / Multi-Biome World Map + 2 Live Traveling Caravans!
	# ------------------------------------------------------------------
	game._command("caravan", {"destName": "외지인 시민 정착지", "destNodeId": "outlander", "distance": 2.5, "initialProgress": 0.52})
	await _wait("command")
	game._command("caravan", {"destName": "사막 오아시스 기지", "destNodeId": "desert_outpost", "distance": 3.2, "initialProgress": 0.64})
	await _wait("command")
	game._toggle_world_map()
	game.tabs.current_tab = 8 # 교역 · 외교 · 상단 탭
	game._refresh_panel(true)
	await _capture("03_world_planet_map_and_caravans.png")
	game._toggle_world_map()

	# ------------------------------------------------------------------
	# Shot 4: Desert Biome (Sand/SoftSand + Oasis + Boomalope) + Starship Escape Launch Victory!
	# ------------------------------------------------------------------
	game._command("switchBiome", {"biome": "Desert", "seed": 514159})
	await _wait("command")
	sim = game.runtime.sim
	sim.clock.ticks_abs_offset = 13 * RWorldClock.TICKS_PER_HOUR
	sim.env.compute_outdoor_temp(sim.clock)
	sim.env.step_temperature_rare(sim.map, sim.clock)
	sim.map.update_glow_grid(sim.clock.cur_sky_glow())
	sim.env.step_power_and_fuel(sim.map, sim.clock, 250)
	game._command("assembleShip", {"x": 23, "y": 11})
	await _wait("command")
	game._command("startReactor", {})
	await _wait("command")
	game._command("launchShip", {"force": true})
	await _wait("command")
	sim.colonists[0]["x"] = 19.6
	sim.colonists[0]["y"] = 12.2
	sim.colonists[0]["facing"] = "east"
	sim.colonists[1]["x"] = 13.8
	sim.colonists[1]["y"] = 15.2
	sim.colonists[1]["facing"] = "east"
	sim.colonists[2]["x"] = 12.0
	sim.colonists[2]["y"] = 12.2
	sim.colonists[2]["facing"] = "south"
	# Keep launch shockwave vivid at early progress (tick only 0.18s)
	game.runtime.request("tick", {"seconds": 0.18})
	await _wait("tick")
	game.board._center = Vector2(15.2, 12.2)
	game.board._zoom = 0.84
	game.tabs.current_tab = 0 # 목표 탭 (우주선 탈출 승리 달성!)
	game._refresh_panel(true)
	await _capture("04_desert_biome_and_ship_launch.png")

	print("Captured 4 Phase 4 R_world GPU evidence screenshots to: %s" % out_dir)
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
