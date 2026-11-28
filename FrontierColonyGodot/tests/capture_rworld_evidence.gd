extends SceneTree

## Real GPU-rendered evidence screenshot capture script for R_world Phase 7 native mode.
## Captures 4 NEW HD (1440x900) opengl3 screenshots (keeping 01..12 PNGs intact):
##   13_orbital_comms_and_skyfaller_droppods.png — Comms Console + Orbital Beacon + 3 Descending Skyfaller DropPods + Ascending Transport Pod!
##   14_crashed_psychic_ship_and_mortar_strike.png— Crashed Psychic Ship Part (-15 Psychic Drone waves) + Mechanoid Guards + Charge Rifle & Mortar Strike!
##   15_brewery_ambrosia_toast_and_memorial_stele.png — Brewery + Fermenting Barrels + Wild Ambrosia + Sarcophagus/Grand Stele + Beer Party (+18)!
##   16_world_map_transport_pods_and_caravans.png — Planet World Map with Cyan Flying Transport Pods + Overland Caravan + Allied Diplomacy!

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
	# Shot 13: Comms Console + Orbital Beacon + 3 Skyfaller DropPods Descending + Transport Pod Ascending!
	# ------------------------------------------------------------------
	game._command("setupOrbitalHub", {})
	await _wait("command")
	game._command("hailOrbital", {})
	await _wait("command")
	game._command("launchPod", {"destNodeId": "ice_beacon", "destName": "극지 빙상 구조선 신호지"})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["x"] = 16.5
	sim.colonists[0]["y"] = 15.8
	sim.colonists[0]["facing"] = "north"
	sim.colonists[1]["x"] = 18.2
	sim.colonists[1]["y"] = 8.5
	sim.colonists[1]["facing"] = "east"
	# Tick 0.36s so 3 orbital drop pods are mid-descent (z ~ 4..6) AND transport pod is soaring skyward (z ~ 4.5)!
	game.runtime.request("tick", {"seconds": 0.36})
	await _wait("tick")
	game.board._center = Vector2(16.8, 12.2)
	game.board._zoom = 0.96
	game.tabs.current_tab = 8 # 교역 · 궤도 무역선 · 수송 포드 탭
	game._refresh_panel(true)
	await _capture("13_orbital_comms_and_skyfaller_droppods.png")

	# Let remaining drop pods touch down cleanly
	game.runtime.request("tick", {"seconds": 0.85})
	await _wait("tick")

	# ------------------------------------------------------------------
	# Shot 14: Crashed Psychic Ship Part (-15 Drone Waves) + Mechanoid Guards + Charge Rifle & Mortar Strike!
	# ------------------------------------------------------------------
	var p0_id := str(sim.colonists[0]["id"])
	var p2_id := str(sim.colonists[2]["id"])
	game._command("equipSpacer", {"id": p0_id, "quality": "Legendary"})
	await _wait("command")
	game._command("equipSpacer", {"id": p2_id, "quality": "Masterwork"})
	await _wait("command")
	game._command("psychicShip", {"x": 27, "y": 11})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 22.6
	sim.colonists[0]["y"] = 10.6
	sim.colonists[0]["facing"] = "east"
	sim.colonists[0]["combat_cooldown"] = 1
	sim.colonists[2]["drafted"] = true
	sim.colonists[2]["x"] = 22.8
	sim.colonists[2]["y"] = 12.8
	sim.colonists[2]["facing"] = "east"
	sim.colonists[2]["combat_cooldown"] = 2
	for i in range(sim.raiders.size()):
		sim.raiders[i]["x"] = 25.6 + float(i) * 2.2
		sim.raiders[i]["y"] = 12.4
		sim.raiders[i]["facing"] = "west"
		sim.raiders[i]["combat_cooldown"] = 4
	game._command("fireMortar", {"x": 27, "y": 11})
	await _wait("command")
	game.runtime.request("tick", {"seconds": 0.48})
	await _wait("tick")
	game.board._center = Vector2(23.2, 11.4)
	game.board._zoom = 1.02
	game.tabs.current_tab = 4 # 설비 · 정신파 함선 제어 탭
	game._refresh_panel(true)
	await _capture("14_crashed_psychic_ship_and_mortar_strike.png")

	# Destroy ship & clear battle before brewery party
	game._command("destroyPsychicShip", {})
	await _wait("command")
	sim.raiders.clear()
	sim.projectiles.clear()
	sim.effects.clear()
	for c in sim.colonists:
		c["drafted"] = false

	# ------------------------------------------------------------------
	# Shot 15: Craft Brewery + Fermenting Barrels + Wild Ambrosia + Sarcophagus/Grand Stele + Beer Toast (+18)!
	# ------------------------------------------------------------------
	game._command("luxuryRoom", {})
	await _wait("command")
	game._command("setupBreweryTomb", {})
	await _wait("command")
	game._command("beerToast", {})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["x"] = 10.2
	sim.colonists[0]["y"] = 14.2
	sim.colonists[0]["facing"] = "west"
	sim.colonists[1]["x"] = 9.4
	sim.colonists[1]["y"] = 15.6
	sim.colonists[1]["facing"] = "north"
	sim.colonists[2]["x"] = 8.5
	sim.colonists[2]["y"] = 9.4
	sim.colonists[2]["facing"] = "north"
	game.runtime.request("tick", {"seconds": 0.1})
	await _wait("tick")
	game.board._center = Vector2(10.8, 11.8)
	game.board._zoom = 1.08
	game.tabs.current_tab = 7 # 제작 · 양조장 · 건배 탭
	game._refresh_panel(true)
	await _capture("15_brewery_ambrosia_toast_and_memorial_stele.png")

	# ------------------------------------------------------------------
	# Shot 16: Planet World Map with Flying Transport Pods + Overland Caravan + Allied Faction!
	# ------------------------------------------------------------------
	sim.story.caravans.clear()
	game._command("launchPod", {"destNodeId": "ice_beacon", "destName": "극지 빙상 구조선 신호지"})
	await _wait("command")
	if not sim.story.caravans.is_empty():
		sim.story.caravans[-1]["progress"] = 0.44
	game._command("caravan", {"destName": "사막 오아시스 기지", "destNodeId": "desert_outpost", "distance": 3.2, "initialProgress": 0.54})
	await _wait("command")
	game._command("giftFaction", {"faction": "OutlanderCivil", "silver": 100})
	await _wait("command")
	game._toggle_world_map()
	game.tabs.current_tab = 8 # 교역 · 외교 동맹 · 수송 포드 탭
	game._refresh_panel(true)
	await _capture("16_world_map_transport_pods_and_caravans.png")
	game._toggle_world_map()

	print("Captured 4 Phase 7 R_world GPU evidence screenshots to: %s" % out_dir)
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
