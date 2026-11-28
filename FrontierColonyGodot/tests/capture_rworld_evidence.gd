extends SceneTree

## Real GPU-rendered evidence screenshot capture script for R_world Phase 10 native mode.
## Captures 4 NEW HD (1440x900) opengl3 screenshots (keeping 01..24 PNGs intact):
##   25_mech_cluster_shield_domes_and_turrets.png   — Fortified Mechanoid Cluster (Mortar & Bullet Shield Domes + Auto-Turrets) Intercepting Mortar Shell!
##   26_orbital_power_beam_and_psychic_lances.png   — Sky-Piercing Orbital Power Beam Obliterating Mech Cluster + Psychic Shock/Insanity Lances!
##   27_biofuel_refinery_and_chemfuel_generators.png— Biofuel Refinery + Chemfuel & Wood-Fired Generators (+2,000W) + Power Grid!
##   28_heat_wave_temperature_overlay_and_passive_coolers.png — Extreme Heat Wave (46°C) Thermal Overlay vs Cool Indoor Cabin with PassiveCooler!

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
	# Shot 25: Fortified Mechanoid Cluster (Dual Shield Domes + Hostile Auto-Turrets) Intercepting Mortar Shell!
	# ------------------------------------------------------------------
	var p0_id := str(sim.colonists[0]["id"])
	var p2_id := str(sim.colonists[2]["id"])
	game._command("equipSpacer", {"id": p0_id, "quality": "Legendary"})
	await _wait("command")
	game._command("equipShield", {"id": p0_id, "quality": "Legendary"})
	await _wait("command")
	game._command("equipSpacer", {"id": p2_id, "quality": "Masterwork"})
	await _wait("command")
	game._command("mechCluster", {"x": 27, "y": 13})
	await _wait("command")
	game._command("fireMortar", {"x": 27, "y": 13})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 20.6
	sim.colonists[0]["y"] = 12.6
	sim.colonists[0]["facing"] = "east"
	sim.colonists[2]["drafted"] = true
	sim.colonists[2]["x"] = 20.6
	sim.colonists[2]["y"] = 14.4
	sim.colonists[2]["facing"] = "east"
	# Tick 1.16s right as the Mortar shell hits the Mortar Shield Dome -> "방어막 요격!" + live crossfire!
	game.board._clock = 1.8
	game.runtime.request("tick", {"seconds": 1.18})
	await _wait("tick")
	game.board._center = Vector2(24.2, 13.0)
	game.board._zoom = 1.00
	game.tabs.current_tab = 4 # 설비 · 메카노이드 전초기지 & 초병기 탭
	game._refresh_panel(true)
	await _capture("25_mech_cluster_shield_domes_and_turrets.png")

	# ------------------------------------------------------------------
	# Shot 26: Sky-Piercing Orbital Power Beam Obliterating Mech Cluster + Psychic Shock/Insanity Lances!
	# ------------------------------------------------------------------
	game._command("mechRaid", {"points": 240.0})
	await _wait("command")
	sim = game.runtime.sim
	for i in range(sim.raiders.size()):
		sim.raiders[i]["x"] = 25.5 + float(i % 2) * 2.2
		sim.raiders[i]["y"] = 11.4 + float(i) * 1.1
		sim.raiders[i]["facing"] = "west"
	game._command("psychicLance", {"mode": "insanity"})
	await _wait("command")
	game._command("psychicLance", {"mode": "shock"})
	await _wait("command")
	game._command("orbitalBeam", {"x": 27, "y": 13})
	await _wait("command")
	game.board._clock = 2.65
	game.runtime.request("tick", {"seconds": 0.16})
	await _wait("tick")
	game.board._center = Vector2(24.2, 12.6)
	game.board._zoom = 1.00
	game.tabs.current_tab = 4
	game._refresh_panel(true)
	await _capture("26_orbital_power_beam_and_psychic_lances.png")

	# Clear combat & scorch fires before industrial showcase
	sim.raiders.clear()
	sim.map.fire_grid.clear()
	sim.effects.clear()
	for c in sim.colonists:
		c["drafted"] = false

	# ------------------------------------------------------------------
	# Shot 27: Biofuel Refinery + Chemfuel & Wood-Fired Generators (+2,000W) + Power Grid!
	# ------------------------------------------------------------------
	game._command("harnessGeothermal", {})
	await _wait("command")
	game._command("biofuelPlant", {})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["x"] = 16.5
	sim.colonists[0]["y"] = 10.4
	sim.colonists[0]["facing"] = "north"
	sim.colonists[1]["x"] = 18.5
	sim.colonists[1]["y"] = 11.5
	sim.colonists[1]["facing"] = "north"
	game.board.overlay = "power"
	game.board._clock = 3.5
	game.runtime.request("tick", {"seconds": 0.10})
	await _wait("tick")
	game.board._center = Vector2(16.8, 10.6)
	game.board._zoom = 1.10
	game.tabs.current_tab = 4 # 설비 · 바이오연료 발전소 & 전력망 탭
	game._refresh_panel(true)
	await _capture("27_biofuel_refinery_and_chemfuel_generators.png")

	# ------------------------------------------------------------------
	# Shot 28: Extreme Heat Wave (46°C) Thermal Overlay vs Cool Indoor Cabin with PassiveCooler!
	# ------------------------------------------------------------------
	game._command("luxuryRoom", {})
	await _wait("command")
	game._command("passiveCoolers", {})
	await _wait("command")
	game._command("spaceCondition", {"condition": "HeatWave"})
	await _wait("command")
	sim = game.runtime.sim
	# Run several rare temperature steps so indoor Cooler + PassiveCooler chill cabin (~18°C) while outdoor blazes (~46°C)!
	for _k in range(6):
		sim.env.step_temperature_rare(sim.map, sim.clock)
	sim.colonists[0]["x"] = 12.5
	sim.colonists[0]["y"] = 12.5
	sim.colonists[0]["facing"] = "south"
	sim.colonists[1]["x"] = 14.5
	sim.colonists[1]["y"] = 12.5
	sim.colonists[1]["facing"] = "west"
	sim.colonists[2]["x"] = 11.5
	sim.colonists[2]["y"] = 11.8
	sim.colonists[2]["facing"] = "south"
	game.board.overlay = "temperature"
	game.board._hover = Vector2i(12, 12)
	game.board._clock = 4.4
	game.runtime.request("tick", {"seconds": 0.08})
	await _wait("tick")
	game.board._center = Vector2(15.2, 12.2)
	game.board._zoom = 1.06
	game.tabs.current_tab = 4 # 설비 · 폭염 & 수동 냉각기 온도 오버레이 탭
	game._refresh_panel(true)
	await _capture("28_heat_wave_temperature_overlay_and_passive_coolers.png")

	print("Captured 4 Phase 10 R_world GPU evidence screenshots to: %s" % out_dir)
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
