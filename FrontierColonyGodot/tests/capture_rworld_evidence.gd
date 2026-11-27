extends SceneTree

## Real GPU-rendered evidence screenshot capture script for R_world Phase 3 native mode.
## Captures 4 HD (1440x900) opengl3 screenshots:
##   01_prison_mortar_and_letters.png     — Colony with Prison Cell + Captured Pirate, Mortar, Mini-Turret, Wildlife, Letter Stack
##   02_mechanoid_raid_and_mortar_arc.png — Mechanoid Raid (Scyther/Lancer/Centipede) + Charge Lance beams + Arcing Mortar Shell mid-air!
##   03_mortar_explosion_shockwave.png    — Direct Mortar Explosion shockwave hitting Mechanoids + Rubble craters + Mortar UI
##   04_prisoner_recruited_4th_pawn.png   — Recruited Pirate now 4th playable Colonist + Positive Letter + Cleaning + Care/Prison UI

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
	_arrange_wildlife(sim)

	# Shot 1: Prison Cell with Captured Pirate, Mortar, Mini-Turret, Wildlife & RimWorld Letter Stack
	game._command("raid", {"points": 90.0})
	await _wait("command")
	game._command("capture", {})
	await _wait("command")
	sim.raiders.clear()
	sim.colonists[0]["x"] = 17.5
	sim.colonists[0]["y"] = 15.0
	sim.colonists[0]["facing"] = "east"
	sim.colonists[1]["x"] = 13.5
	sim.colonists[1]["y"] = 8.4
	sim.colonists[1]["facing"] = "north"
	sim.colonists[2]["x"] = 11.6
	sim.colonists[2]["y"] = 12.6
	sim.colonists[2]["facing"] = "south"
	game.runtime.request("tick", {"seconds": 0.1})
	await _wait("tick")
	game.board._center = Vector2(16.0, 11.8)
	game.board._zoom = 0.94
	game.tabs.current_tab = 5 # 의료 · 포로 수용소 탭
	game._refresh_panel(true)
	await _capture("01_prison_mortar_and_letters.png")

	# Shot 2: Mechanoid Cluster Raid (Scyther, Lancer, Centipede) + Cyan Charge Beams + Mortar Shell Arcing Mid-Air!
	game._command("mechRaid", {"points": 240.0})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 18.2
	sim.colonists[0]["y"] = 14.8
	sim.colonists[0]["facing"] = "east"
	sim.colonists[0]["combat_cooldown"] = 2
	sim.colonists[2]["drafted"] = true
	sim.colonists[2]["x"] = 18.2
	sim.colonists[2]["y"] = 12.6
	sim.colonists[2]["facing"] = "east"
	sim.colonists[2]["combat_cooldown"] = 3
	# Position Scyther, Lancer, and Centipede in clear view east of sandbags
	for i in range(sim.raiders.size()):
		sim.raiders[i]["x"] = 23.8 + float(i % 2) * 1.8
		sim.raiders[i]["y"] = 11.2 + float(i) * 2.1
		sim.raiders[i]["facing"] = "west"
		sim.raiders[i]["combat_cooldown"] = 2 + i * 2
	# Fire Mortar toward the Centipede/Lancer cluster and tick 0.55s so shell is visibly soaring mid-arc!
	game._command("fireMortar", {"x": 24, "y": 13})
	await _wait("command")
	game.runtime.request("tick", {"seconds": 0.52})
	await _wait("tick")
	game.board._center = Vector2(18.0, 12.4)
	game.board._zoom = 0.96
	game.tabs.current_tab = 4 # 설비 + 박격포 탭
	game._refresh_panel(true)
	await _capture("02_mechanoid_raid_and_mortar_arc.png")

	# Shot 3: Direct Mortar Explosion Shockwave Impact on Mechanoids!
	game.runtime.request("tick", {"seconds": 0.72})
	await _wait("tick")
	game.board._center = Vector2(18.2, 12.6)
	game.board._zoom = 0.98
	game.tabs.current_tab = 9 # 기록 탭
	game._refresh_panel(true)
	await _capture("03_mortar_explosion_shockwave.png")

	# Shot 4: Prisoner Recruited -> 4th Playable Colonist + Positive Letter + Battle Aftermath Cleaning!
	sim.raiders.clear()
	sim.map.fire_grid.clear()
	sim.projectiles.clear()
	sim.effects.clear()
	for c in sim.colonists:
		c["drafted"] = false
		c["hediffs"] = []
		c["job"] = null
	if not sim.prisoners.is_empty():
		var pr_id := str(sim.prisoners[0]["id"])
		game._command("recruit", {"prisonerId": pr_id})
		await _wait("command")
	# Place all 4 colonists neatly around the yard & prison entrance
	sim.colonists[0]["x"] = 12.4
	sim.colonists[0]["y"] = 15.2
	sim.colonists[0]["facing"] = "south"
	sim.colonists[1]["x"] = 15.2
	sim.colonists[1]["y"] = 9.4
	sim.colonists[1]["facing"] = "west"
	sim.colonists[2]["x"] = 18.2
	sim.colonists[2]["y"] = 15.2
	sim.colonists[2]["facing"] = "east"
	if sim.colonists.size() >= 4:
		sim.colonists[3]["x"] = 13.5
		sim.colonists[3]["y"] = 9.2
		sim.colonists[3]["facing"] = "south"
		game._select_resident(str(sim.colonists[3]["id"]), false)
	game.board._center = Vector2(16.0, 12.0)
	game.board._zoom = 0.94
	game.runtime.request("tick", {"seconds": 0.1})
	await _wait("tick")
	game.tabs.current_tab = 1 # 새로 합류한 4번째 정착민 상세 인스펙터!
	game._refresh_panel(true)
	await _capture("04_prisoner_recruited_4th_pawn.png")

	print("Captured 4 Phase 3 R_world GPU evidence screenshots to: %s" % out_dir)
	quit(0)


func _arrange_wildlife(sim: RWorldSimulation) -> void:
	var slots: Dictionary = {
		"LabradorRetriever": [Vector2(11.3, 15.3), "east"],
		"Muffalo": [Vector2(21.6, 8.2), "west"],
		"Deer": [Vector2(22.6, 17.5), "west"],
		"Hare": [Vector2(7.6, 14.4), "east"],
		"Turkey": [Vector2(15.6, 17.6), "west"],
		"Boomalope": [Vector2(25.2, 16.4), "west"],
		"Wolf_Timber": [Vector2(25.0, 7.6), "south"],
	}
	var seen: Dictionary = {}
	for a in sim.animals:
		var sp := str(a.get("species", ""))
		if slots.has(sp):
			var idx := int(seen.get(sp, 0))
			seen[sp] = idx + 1
			var base_p: Vector2 = slots[sp][0]
			a["x"] = base_p.x + float(idx) * 1.5
			a["y"] = base_p.y + float(idx) * 0.9
			a["facing"] = str(slots[sp][1])
			a["path"] = []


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
