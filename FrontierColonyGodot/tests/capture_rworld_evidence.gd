extends SceneTree

## Real GPU-rendered evidence screenshot capture script for R_world Phase 12 native mode.
## Captures 4 NEW HD (1440x900) opengl3 screenshots (keeping 01..32 PNGs intact):
##   33_termite_and_sapper_wall_breach_raid.png         — Mech_Termite Thump Cannon & Pirate Sappers Blasting Through Granite Perimeter Walls!
##   34_doomsday_triple_rockets_and_orbital_bombardment.png — Doomsday & Triple Rocket Salvo + 5-Shell Orbital Bombardment Obliterating Enemy Squad!
##   35_vanometric_power_cell_and_psychic_emanator.png  — Archotech Vanometric Power Cell (+1,000W Eternal Power) & Psychic Emanator (+6 Mood Aura)!
##   36_flashstorm_forked_lightning_and_firefoam.png    — Dry Thunderstorm & Multi-Bolt Forked Flashstorm Lightning Igniting Brushfires!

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
	# Shot 33: Mech_Termite Thump Cannon & Pirate Sappers Breaching Granite Bastion Walls!
	# ------------------------------------------------------------------
	var p0_id := str(sim.colonists[0]["id"])
	var p2_id := str(sim.colonists[2]["id"])
	game._command("equipSpacer", {"id": p0_id, "quality": "Legendary"})
	await _wait("command")
	game._command("equipShield", {"id": p0_id, "quality": "Legendary"})
	await _wait("command")
	game._command("equipSpacer", {"id": p2_id, "quality": "Masterwork"})
	await _wait("command")
	game._command("heavyTurrets", {})
	await _wait("command")
	game._command("breacherRaid", {"x": 27, "y": 11})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 19.5
	sim.colonists[0]["y"] = 11.5
	sim.colonists[0]["facing"] = "east"
	sim.colonists[2]["drafted"] = true
	sim.colonists[2]["x"] = 19.5
	sim.colonists[2]["y"] = 13.5
	sim.colonists[2]["facing"] = "east"
	# Step 0.35s right as Termite fires its Thump Cannon and blasts open the Granite Bastion Wall!
	game.board._clock = 1.9
	game.runtime.request("tick", {"seconds": 0.35})
	await _wait("tick")
	game.board._center = Vector2(23.8, 11.6)
	game.board._zoom = 1.05
	game.tabs.current_tab = 4 # 설비 · 터마이트 공병 돌파 습격 탭
	game._refresh_panel(true)
	await _capture("33_termite_and_sapper_wall_breach_raid.png")

	# ------------------------------------------------------------------
	# Shot 34: Doomsday Rocket + Triple Rocket Salvo + 5-Shell Orbital Bombardment in Flight & Detonation!
	# ------------------------------------------------------------------
	game._command("equipRockets", {})
	await _wait("command")
	game._command("mechRaid", {"points": 240.0})
	await _wait("command")
	sim = game.runtime.sim
	for i in range(sim.raiders.size()):
		sim.raiders[i]["x"] = 26.2 + float(i % 3) * 1.4
		sim.raiders[i]["y"] = 10.2 + float(int(i / 2)) * 1.2
		sim.raiders[i]["facing"] = "west"
	game._command("heavyRocket", {"mode": "doomsday", "x": 27, "y": 11})
	await _wait("command")
	game._command("heavyRocket", {"mode": "triple", "x": 28, "y": 12})
	await _wait("command")
	game._command("orbitalBombardment", {"x": 27, "y": 11})
	await _wait("command")
	# Step 0.56s so first orbital shell & triple rocket detonate in giant fireballs while Doomsday warhead & remaining orbital shells streak in!
	game.board._clock = 2.95
	game.runtime.request("tick", {"seconds": 0.56})
	await _wait("tick")
	game.board._center = Vector2(24.0, 11.6)
	game.board._zoom = 1.02
	game.tabs.current_tab = 4
	game._refresh_panel(true)
	await _capture("34_doomsday_triple_rockets_and_orbital_bombardment.png")

	# Clear combat debris before Archotech Relic showcase
	sim = game.runtime.sim
	sim.raiders.clear()
	sim.projectiles.clear()
	sim.map.fire_grid.clear()
	sim.effects.clear()
	for c in sim.colonists:
		c["drafted"] = false

	# ------------------------------------------------------------------
	# Shot 35: Archotech Relics — Vanometric Power Cell (+1,000W Eternal Power) & Psychic Emanator (+6 Mood Aura)!
	# ------------------------------------------------------------------
	game._command("watermillBridge", {})
	await _wait("command")
	game._command("luxuryRoom", {})
	await _wait("command")
	game._command("archotechRelics", {})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["x"] = 12.6
	sim.colonists[0]["y"] = 12.4
	sim.colonists[0]["facing"] = "east"
	sim.colonists[1]["x"] = 15.2
	sim.colonists[1]["y"] = 12.5
	sim.colonists[1]["facing"] = "west"
	sim.colonists[2]["x"] = 17.5
	sim.colonists[2]["y"] = 10.8
	sim.colonists[2]["facing"] = "north"
	game.board.overlay = "power"
	game.board._clock = 4.25
	game.runtime.request("tick", {"seconds": 0.12})
	await _wait("tick")
	game._select_resident(str(sim.colonists[0]["id"]), false)
	game.tabs.current_tab = 1 # 주민 · 정신 파동기 +6 기분 요인 & 유물 점검 탭
	game.board._center = Vector2(14.6, 11.8)
	game.board._zoom = 1.18
	game._refresh_panel(true)
	await _capture("35_vanometric_power_cell_and_psychic_emanator.png")

	# ------------------------------------------------------------------
	# Shot 36: Dry Thunderstorm & Multi-Bolt Forked Flashstorm Lightning Igniting Brushfires!
	# ------------------------------------------------------------------
	game.board.overlay = ""
	game._command("boomalopeSetup", {})
	await _wait("command")
	game._command("flashstorm", {"x": 24, "y": 15, "strikes": 5})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["x"] = 18.4
	sim.colonists[0]["y"] = 14.5
	sim.colonists[0]["facing"] = "east"
	sim.colonists[1]["x"] = 17.6
	sim.colonists[1]["y"] = 15.6
	sim.colonists[1]["facing"] = "east"
	game.board._clock = 5.4
	game.runtime.request("tick", {"seconds": 0.14})
	await _wait("tick")
	game.board._center = Vector2(21.6, 14.4)
	game.board._zoom = 1.06
	game.tabs.current_tab = 4 # 설비 · 건조 뇌우 & 화염 폭풍 탭
	game._refresh_panel(true)
	await _capture("36_flashstorm_forked_lightning_and_firefoam.png")

	print("Captured 4 Phase 12 R_world GPU evidence screenshots to: %s" % out_dir)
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
