extends SceneTree

## Real GPU-rendered evidence screenshot capture script for R_world Phase 5 native mode.
## Captures 4 NEW HD (1440x900) opengl3 screenshots (while keeping 01..04 Phase 4 PNGs intact):
##   05_luxury_room_beauty_and_minimap.png        — Luxury Room (CarpetRed + Legendary Gold Sculpture) + Beauty Overlay + Sealed Ancient Danger + Tactical Minimap!
##   06_ancient_danger_breach_and_power_armor.png — Breached Ancient Danger Shrine + Opened Cryptosleep Pods + Gold/Plasteel + Power-Armored Colonists vs Guardian Mechs!
##   07_power_armor_inspector_and_mood_buffs.png  — Selected Colonist in Legendary Marine Power Armor + Masterwork Charge Rifle + Bionic 125% + Room Mood Buff (+8)!
##   08_ice_sheet_snowstorm_and_colony.png        — IceSheet Polar Biome (-16°C) + Live Snowstorm Particles + Frozen River/Glacier + Warm Lit Cabin + Polar Minimap!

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
	# Shot 5: Luxury Room + Beauty Impressiveness Overlay + Sealed Ancient Danger + Tactical Minimap!
	# ------------------------------------------------------------------
	game._command("luxuryRoom", {})
	await _wait("command")
	sim.colonists[0]["x"] = 14.5
	sim.colonists[0]["y"] = 12.6
	sim.colonists[0]["facing"] = "west"
	sim.colonists[1]["x"] = 17.5
	sim.colonists[1]["y"] = 15.2
	sim.colonists[1]["facing"] = "east"
	sim.colonists[2]["x"] = 12.4
	sim.colonists[2]["y"] = 15.0
	sim.colonists[2]["facing"] = "south"
	game.runtime.request("tick", {"seconds": 0.1})
	await _wait("tick")
	game.board.overlay = "beauty"
	game.board._center = Vector2(22.2, 15.0)
	game.board._zoom = 0.80
	game.tabs.current_tab = 4 # 설비 · 방 미관 · 고대 유적 탭
	game._refresh_panel(true)
	await _capture("05_luxury_room_beauty_and_minimap.png")

	# ------------------------------------------------------------------
	# Shot 6: Ancient Danger Shrine Breached + Power-Armored Squad vs Guardian Mechs!
	# ------------------------------------------------------------------
	game.board.overlay = ""
	var p0_id := str(sim.colonists[0]["id"])
	var p2_id := str(sim.colonists[2]["id"])
	game._command("equipSpacer", {"id": p0_id, "quality": "Legendary"})
	await _wait("command")
	game._command("equipSpacer", {"id": p2_id, "quality": "Masterwork"})
	await _wait("command")
	game._command("breachAncient", {})
	await _wait("command")
	sim = game.runtime.sim
	# Position Power-Armored squad just west of the breached Ancient Danger entrance at (32, 20..21)
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 29.4
	sim.colonists[0]["y"] = 20.2
	sim.colonists[0]["facing"] = "east"
	sim.colonists[0]["combat_cooldown"] = 1
	sim.colonists[2]["drafted"] = true
	sim.colonists[2]["x"] = 29.6
	sim.colonists[2]["y"] = 22.0
	sim.colonists[2]["facing"] = "east"
	sim.colonists[2]["combat_cooldown"] = 2
	for i in range(sim.raiders.size()):
		sim.raiders[i]["x"] = 33.4 + float(i) * 1.4
		sim.raiders[i]["y"] = 20.6 + float(i) * 1.1
		sim.raiders[i]["facing"] = "west"
		sim.raiders[i]["combat_cooldown"] = 2 + i * 2
	# Step a short burst so cyan Charge Rifle & Charge Lance tracers fire live!
	game.runtime.request("tick", {"seconds": 0.12})
	await _wait("tick")
	game.board._center = Vector2(32.5, 20.4)
	game.board._zoom = 1.08
	game.tabs.current_tab = 7 # 제작 · 해병대 강화복 무장 탭
	game._refresh_panel(true)
	await _capture("06_ancient_danger_breach_and_power_armor.png")

	# ------------------------------------------------------------------
	# Shot 7: Legendary Marine Power Armor + Bionic 125% + Room Mood Buff (+8) Inspector!
	# ------------------------------------------------------------------
	sim.raiders.clear()
	sim.effects.clear()
	sim.colonists[0]["hediffs"] = []
	sim.colonists[0]["x"] = 16.5
	sim.colonists[0]["y"] = 13.5
	sim.colonists[0]["facing"] = "south"
	game._command("surgery", {"patientId": p0_id, "bionic": "BionicArm"})
	await _wait("command")
	game._command("surgery", {"patientId": p0_id, "bionic": "BionicEye"})
	await _wait("command")
	game._select_resident(p0_id, false)
	game.runtime.request("tick", {"seconds": 0.1})
	await _wait("tick")
	game.board._center = Vector2(16.0, 12.6)
	game.board._zoom = 1.02
	game.tabs.current_tab = 1 # 주민 상세 인스펙터
	game._refresh_panel(true)
	await _capture("07_power_armor_inspector_and_mood_buffs.png")

	# ------------------------------------------------------------------
	# Shot 8: IceSheet Polar Biome (-16°C) + Active Snowstorm + Warm Lit Cabin!
	# ------------------------------------------------------------------
	game._command("switchBiome", {"biome": "IceSheet", "seed": 814159})
	await _wait("command")
	game._command("luxuryRoom", {})
	await _wait("command")
	game._command("weather", {"kind": "SnowHard"})
	await _wait("command")
	sim = game.runtime.sim
	sim.clock.ticks_abs_offset = 15 * RWorldClock.TICKS_PER_HOUR
	sim.env.compute_outdoor_temp(sim.clock)
	sim.env.step_temperature_rare(sim.map, sim.clock)
	sim.map.update_glow_grid(sim.clock.cur_sky_glow())
	sim.env.step_power_and_fuel(sim.map, sim.clock, 250)
	var ice_p0 := str(sim.colonists[0]["id"])
	game._command("equipSpacer", {"id": ice_p0, "quality": "Legendary"})
	await _wait("command")
	sim.colonists[0]["x"] = 16.8
	sim.colonists[0]["y"] = 14.8
	sim.colonists[0]["facing"] = "east"
	sim.colonists[1]["x"] = 12.4
	sim.colonists[1]["y"] = 12.5
	sim.colonists[1]["facing"] = "south"
	sim.colonists[2]["x"] = 14.6
	sim.colonists[2]["y"] = 12.5
	sim.colonists[2]["facing"] = "west"
	game.runtime.request("tick", {"seconds": 0.15})
	await _wait("tick")
	game.board._center = Vector2(15.5, 12.6)
	game.board._zoom = 0.92
	game.tabs.current_tab = 4 # 설비 탭
	game._refresh_panel(true)
	await _capture("08_ice_sheet_snowstorm_and_colony.png")

	print("Captured 4 Phase 5 R_world GPU evidence screenshots to: %s" % out_dir)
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
