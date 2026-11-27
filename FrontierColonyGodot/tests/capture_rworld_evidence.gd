extends SceneTree

## Real GPU-rendered evidence screenshot capture script for R_world native mode.
## Run with non-headless Godot binary:
##   Godot_v4.7.2-stable_win64.exe --path .\FrontierColonyGodot --script tests/capture_rworld_evidence.gd -- --out=<dir>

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

	# Advance clock offset to sunny midday (12:00) and recompute spring temperatures & solar power
	var sim: RWorldSimulation = game.runtime.sim
	sim.clock.ticks_abs_offset = 12 * RWorldClock.TICKS_PER_HOUR
	sim.env.compute_outdoor_temp(sim.clock)
	sim.env.step_temperature_rare(sim.map, sim.clock)
	sim.map.update_glow_grid(sim.clock.cur_sky_glow())
	sim.env.step_power_and_fuel(sim.map, sim.clock, 250)

	# Place a blueprint and designate a couple of resources so RimWorld UI overlays shine
	game._set_tool("build:wall")
	game.board.tile_clicked.emit(Vector2i(18, 16), MOUSE_BUTTON_LEFT, false)
	await _wait("command")
	game._set_tool("select")

	# Designate one nearby oak tree and one steel vein
	for pi in sim.map.plants.keys():
		if str(sim.map.plants[pi].get("defName", "")) == "Plant_TreeOak":
			var pc := sim.map.cell_from_idx(int(pi))
			if pc.x >= 7 and pc.x <= 22 and pc.y >= 5 and pc.y <= 21:
				sim.map.designations[int(pi)] = "CutPlant"
				break
	for bi in sim.map.buildings.keys():
		if str(sim.map.buildings[bi].get("defName", "")) == "MineableSteel":
			sim.map.designations[int(bi)] = "Mine"
			break

	# Step 1.5s so pawns walk & begin work
	game.runtime.request("tick", {"seconds": 1.5})
	await _wait("tick")
	game.board.center_colony()
	game.tabs.current_tab = 0
	game._refresh_panel(true)
	await _capture("01_colony_overview.png")

	# Shot 2: Colonist RimWorld Inspector (Skills, Traits, Capacities, Hediffs) + Power Overlay
	var p_mina: String = game.state["colonists"][2]["id"]
	game._select_resident(p_mina, false)
	game.board.overlay = "power"
	game.board.queue_redraw()
	game.runtime.request("tick", {"seconds": 1.0})
	await _wait("tick")
	await _capture("02_inspector_and_power.png")

	# Shot 3: Active Raid Combat (Raiders, Gunfire Tracers, Cover) + Fire & Firefighting
	game.board.overlay = ""
	game._command("raid", {"points": 140.0})
	await _wait("command")
	game._command("ignite", {"x": 10, "y": 10, "size": 1.15})
	await _wait("command")
	game._command("ignite", {"x": 10, "y": 11, "size": 0.90})
	await _wait("command")

	# Position drafted defenders behind sandbags (well spaced so name pills never overlap) and raiders approaching
	sim = game.runtime.sim
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 18.4
	sim.colonists[0]["y"] = 14.8
	sim.colonists[0]["combat_cooldown"] = 2
	sim.colonists[2]["drafted"] = true
	sim.colonists[2]["x"] = 19.8
	sim.colonists[2]["y"] = 13.0
	sim.colonists[2]["combat_cooldown"] = 4
	# Keep 도현 undrafted near the fire fighting it
	sim.colonists[1]["drafted"] = false
	sim.colonists[1]["x"] = 9.4
	sim.colonists[1]["y"] = 10.6
	for i in range(sim.raiders.size()):
		sim.raiders[i]["x"] = 24.0 + float(i % 2) * 1.8
		sim.raiders[i]["y"] = 11.4 + float(i) * 2.1
		sim.raiders[i]["combat_cooldown"] = 3 + i * 3

	game.board._center = Vector2(17.2, 13.0)
	game.board._zoom = 1.0
	game.board.queue_redraw()
	# Tick short bursts so bullet tracers and damage popups are visible in the screenshot!
	game.runtime.request("tick", {"seconds": 0.25})
	await _wait("tick")
	game._select_resident(game.state["colonists"][0]["id"], false)
	game.tabs.current_tab = 5 # 의료 / 위기 탭
	game._refresh_panel(true)
	await _capture("03_combat_raid_and_fire.png")

	# Shot 4: Visiting Caravan Trader + Temperature Overlay (warm indoor cabin vs cool evening air) + Trade Tab
	sim.raiders.clear()
	sim.map.fire_grid.clear()
	sim.effects.clear()
	for c in sim.colonists:
		c["drafted"] = false
		c["hediffs"] = []
		c["job"] = null
	sim.colonists[0]["x"] = 12.2
	sim.colonists[0]["y"] = 13.2
	sim.colonists[1]["x"] = 10.5
	sim.colonists[1]["y"] = 16.5
	sim.colonists[2]["x"] = 15.2
	sim.colonists[2]["y"] = 13.2
	# Cool evening outdoor temp vs cozy heated indoor cabin so temperature overlay pops clearly!
	sim.env.outdoor_temp = 9.0
	for rid in sim.env.rooms.keys():
		var r: Dictionary = sim.env.rooms[rid]
		r["temp"] = 9.0 if bool(r["outdoor"]) else 23.5
		for ci in r["cells"]:
			sim.map.temp_grid[ci] = float(r["temp"])
	game._command("spawnTrader", {})
	await _wait("command")
	sim.story.active_trader["x"] = 15.2
	sim.story.active_trader["y"] = 17.6
	game._command("trade", {"side": "buy", "type": "tool", "count": 2})
	await _wait("command")
	game.board._center = Vector2(15.2, 13.8)
	game.board._zoom = 0.98
	game.board.overlay = "temperature"
	game.tabs.current_tab = 8 # 교역 탭
	game._refresh_panel(true)
	await _capture("04_trader_and_temperature.png")

	print("Captured 4 R_world GPU evidence screenshots to: %s" % out_dir)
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
