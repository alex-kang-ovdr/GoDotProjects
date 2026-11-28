extends SceneTree

## Real GPU-rendered evidence screenshot capture script for R_world Phase 11 native mode.
## Captures 4 NEW HD (1440x900) opengl3 screenshots (keeping 01..28 PNGs intact):
##   29_watermill_generators_and_river_bridge.png      — Twin River Watermill Generators (+2,200W 24/7 Hydropower) + Wooden Plank River Bridge!
##   30_pirate_mortar_siege_counterbattery_duel.png    — Pirate Artillery Siege Camp vs Colony Counter-Battery Mortar Duel!
##   31_resurrector_healer_mech_serum_and_luciferium.png— Resurrector Mech Serum Miracle Revival + Healer Mech Serum + Luciferium (+115% Superhuman)!
##   32_manhunter_warg_grizzly_pack_vs_killbox.png     — Rabid Manhunter Warg & Grizzly Bear Pack Charging Into Heavy Turret Killbox!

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
	# Shot 29: Twin River Watermill Generators (+2,200W) + Wooden Plank Bridge Across River!
	# ------------------------------------------------------------------
	game._command("watermillBridge", {})
	await _wait("command")
	game._command("windTurbine", {})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["x"] = 3.6
	sim.colonists[0]["y"] = 11.5
	sim.colonists[0]["facing"] = "east"
	sim.colonists[1]["x"] = 6.5
	sim.colonists[1]["y"] = 10.5
	sim.colonists[1]["facing"] = "west"
	game.board.overlay = "power"
	game.board._clock = 2.15
	game.runtime.request("tick", {"seconds": 0.12})
	await _wait("tick")
	game.board._center = Vector2(9.2, 11.8)
	game.board._zoom = 1.08
	game.tabs.current_tab = 4 # 설비 · 수차 발전기 & 전력망 탭
	game._refresh_panel(true)
	await _capture("29_watermill_generators_and_river_bridge.png")

	# ------------------------------------------------------------------
	# Shot 30: Pirate Artillery Siege Camp vs Colony Counter-Battery Mortar Duel!
	# ------------------------------------------------------------------
	game.board.overlay = ""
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
	game._command("pirateSiege", {"x": 30, "y": 11})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 20.5
	sim.colonists[0]["y"] = 13.5
	sim.colonists[0]["facing"] = "east"
	sim.colonists[2]["drafted"] = true
	sim.colonists[2]["x"] = 20.5
	sim.colonists[2]["y"] = 15.2
	sim.colonists[2]["facing"] = "east"
	# Step 0.45s so enemy siege mortar fires an arcing shell toward colony, then fire colony counter-battery shell back!
	game.runtime.request("tick", {"seconds": 0.45})
	await _wait("tick")
	game._command("fireMortar", {"x": 30, "y": 11})
	await _wait("command")
	game.board._clock = 3.2
	game.runtime.request("tick", {"seconds": 0.45})
	await _wait("tick")
	game.board._center = Vector2(24.6, 11.6)
	game.board._zoom = 0.96
	game.tabs.current_tab = 4 # 설비 · 해적 박격포 공성진 대포병전 탭
	game._refresh_panel(true)
	await _capture("30_pirate_mortar_siege_counterbattery_duel.png")

	# Clear siege battle before hospital serum showcase
	sim = game.runtime.sim
	for bi_clr in sim.map.buildings.keys():
		if bool(sim.map.buildings[bi_clr].get("hostile_siege", false)):
			sim.map.buildings.erase(bi_clr)
	sim.raiders.clear()
	sim.projectiles.clear()
	sim.drop_pods.clear()
	sim.map.fire_grid.clear()
	sim.effects.clear()
	for c in sim.colonists:
		c["drafted"] = false

	# ------------------------------------------------------------------
	# Shot 31: Resurrector Mech Serum Miracle Revival + Healer Serum + Luciferium (+115% Superhuman)!
	# ------------------------------------------------------------------
	game._command("luxuryRoom", {})
	await _wait("command")
	game._command("supplySerums", {})
	await _wait("command")
	sim = game.runtime.sim
	# Position colonists in the luxury hospital cabin, trigger death on colonist 1 -> revive with Resurrector Serum + Luciferium on colonist 0!
	sim.colonists[0]["x"] = 12.5
	sim.colonists[0]["y"] = 12.4
	sim.colonists[0]["facing"] = "south"
	sim.colonists[1]["x"] = 15.5
	sim.colonists[1]["y"] = 11.6
	sim.colonists[1]["facing"] = "south"
	sim.colonists[1]["dead"] = true
	sim.colonists[1]["downed"] = true
	sim.colonists[2]["x"] = 14.3
	sim.colonists[2]["y"] = 12.3
	sim.colonists[2]["facing"] = "east"
	game._command("mechSerum", {"kind": "resurrector", "targetId": str(sim.colonists[1]["id"])})
	await _wait("command")
	game._command("mechSerum", {"kind": "luciferium", "targetId": str(sim.colonists[0]["id"])})
	await _wait("command")
	game.board._clock = 4.1
	game.runtime.request("tick", {"seconds": 0.14})
	await _wait("tick")
	game._select_resident(str(sim.colonists[0]["id"]), false)
	game.tabs.current_tab = 5 # 의료 · 초월공학 메카 혈청 & 루시페륨 탭
	game.board._center = Vector2(14.0, 12.2)
	game.board._zoom = 1.22
	game._refresh_panel(true)
	await _capture("31_resurrector_healer_mech_serum_and_luciferium.png")

	# ------------------------------------------------------------------
	# Shot 32: Rabid Manhunter Warg & Grizzly Bear Pack Charging Into Heavy Turret Killbox!
	# ------------------------------------------------------------------
	sim = game.runtime.sim
	sim.effects.clear()
	game._command("manhunterPack", {"species": "Warg", "count": 5})
	await _wait("command")
	sim = game.runtime.sim
	# Arrange rabid Wargs and Grizzly Bear charging straight into the Autocannon + Uranium Sniper Turret + Marine Riflemen killbox!
	var mh_idx := 0
	for ani in sim.animals:
		if bool(ani.get("manhunter", false)):
			ani["x"] = 23.6 + float(mh_idx % 2) * 1.9
			ani["y"] = 12.2 + float(mh_idx) * 1.05
			ani["facing"] = "west"
			mh_idx += 1
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 18.6
	sim.colonists[0]["y"] = 13.5
	sim.colonists[0]["facing"] = "east"
	sim.colonists[0]["combat_cooldown"] = 1
	sim.colonists[2]["drafted"] = true
	sim.colonists[2]["x"] = 18.6
	sim.colonists[2]["y"] = 15.2
	sim.colonists[2]["facing"] = "east"
	sim.colonists[2]["combat_cooldown"] = 1
	game.board._clock = 5.2
	game.runtime.request("tick", {"seconds": 0.35})
	await _wait("tick")
	game.board._center = Vector2(21.8, 13.8)
	game.board._zoom = 1.08
	game.tabs.current_tab = 1 # 주민/동물 점검 탭
	for ani2 in game.state.get("animals", []):
		if bool(ani2.get("manhunter", false)) and str(ani2.get("species", "")) == "Bear_Grizzly":
			game._select_animal(str(ani2.get("id", "")))
			break
	game._refresh_panel(true)
	await _capture("32_manhunter_warg_grizzly_pack_vs_killbox.png")

	print("Captured 4 Phase 11 R_world GPU evidence screenshots to: %s" % out_dir)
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
