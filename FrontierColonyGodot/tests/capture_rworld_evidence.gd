extends SceneTree

## Real GPU-rendered evidence screenshot capture script for R_world Phase 2 native mode.
## Captures 4 HD (1440x900) opengl3 screenshots:
##   01_colony_wildlife_and_defenses.png  — Full colony, wildlife herd, pet dog, mini-turret, spike traps, torch lamps
##   02_hunting_taming_and_power.png      — Hunting & taming designations, Animal Inspector, PowerNet to Mini-Turret
##   03_turret_trap_raid_and_rain.png     — Rainstorm Pirate Raid with Mini-Turret fire, Spike Trap hit, blood filth
##   04_caravan_diplomacy_and_medical.png — Trader + Pack Muffalo, Factions/Caravan UI, Medical Bed rest, Temp overlay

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

	# Midday spring sun + full solar power
	var sim: RWorldSimulation = game.runtime.sim
	sim.clock.ticks_abs_offset = 12 * RWorldClock.TICKS_PER_HOUR
	sim.env.compute_outdoor_temp(sim.clock)
	sim.env.step_temperature_rare(sim.map, sim.clock)
	sim.map.update_glow_grid(sim.clock.cur_sky_glow())
	sim.env.step_power_and_fuel(sim.map, sim.clock, 250)

	# Position wildlife photogenically inside the main colony vista so Muffalo, Deer, Boomalope, Hare, Pet Dog all shine
	_arrange_wildlife(sim)

	# Shot 1: Colony Overview with Wildlife, Colony Pet, Mini-Turret, Spike Traps & TorchLamps
	game.runtime.request("tick", {"seconds": 0.6})
	await _wait("tick")
	sim.colonists[0]["x"] = 17.5
	sim.colonists[0]["y"] = 15.2
	sim.colonists[0]["facing"] = "east"
	sim.colonists[1]["x"] = 12.6
	sim.colonists[1]["y"] = 16.5
	sim.colonists[1]["facing"] = "south"
	sim.colonists[2]["x"] = 11.6
	sim.colonists[2]["y"] = 12.8
	sim.colonists[2]["facing"] = "north"
	game.runtime.request("tick", {"seconds": 0.1})
	await _wait("tick")
	game.board._center = Vector2(16.0, 12.6)
	game.board._zoom = 0.94
	game.tabs.current_tab = 0
	game._refresh_panel(true)
	await _capture("01_colony_wildlife_and_defenses.png")

	# Shot 2: Wildlife Hunting & Taming + Animal Inspector + PowerNet Overlay (powering Mini-Turret!)
	var muffalo_id := ""
	var deer_id := ""
	for a in sim.animals:
		if str(a.get("species", "")) == "Muffalo" and muffalo_id.is_empty():
			muffalo_id = str(a["id"])
		elif str(a.get("species", "")) == "Deer" and deer_id.is_empty():
			deer_id = str(a["id"])
	if not muffalo_id.is_empty():
		game._command("tame", {"animalId": muffalo_id, "value": true})
		await _wait("command")
	if not deer_id.is_empty():
		game._command("hunt", {"animalId": deer_id, "value": true})
		await _wait("command")
	game.board.overlay = "power"
	if not muffalo_id.is_empty():
		game._select_animal(muffalo_id)
	game.runtime.request("tick", {"seconds": 0.9})
	await _wait("tick")
	await _capture("02_hunting_taming_and_power.png")

	# Shot 3: Rainy Pirate Raid Defense — Mini-Turret rotating/firing, Spike Trap sprung, Blood splatters, Rain!
	game.board.overlay = ""
	game._select_animal("")
	game._command("weather", {"kind": "Rain"})
	await _wait("command")
	game._command("raid", {"points": 150.0})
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
	sim.colonists[2]["combat_cooldown"] = 4
	sim.colonists[1]["drafted"] = false
	sim.colonists[1]["x"] = 12.2
	sim.colonists[1]["y"] = 12.4
	sim.colonists[1]["facing"] = "east"
	# Place 1 raider directly onto the steel spike trap at (20, 15) and 2 others approaching under turret fire!
	for i in range(sim.raiders.size()):
		if i == 0:
			sim.raiders[i]["x"] = 20.5
			sim.raiders[i]["y"] = 15.4
		else:
			sim.raiders[i]["x"] = 23.2 + float(i) * 1.1
			sim.raiders[i]["y"] = 11.4 + float(i) * 1.9
		sim.raiders[i]["facing"] = "west"
		sim.raiders[i]["combat_cooldown"] = 3 + i * 3
	# Ensure turret fires immediately
	var t_ci := sim.map.idx(Vector2i(19, 13))
	if sim.map.buildings.has(t_ci):
		sim.map.buildings[t_ci]["powered"] = true
		sim.map.buildings[t_ci]["burst_cooldown"] = 1

	game.board._center = Vector2(17.5, 13.4)
	game.board._zoom = 1.0
	game.runtime.request("tick", {"seconds": 0.22})
	await _wait("tick")
	game._select_resident(game.state["colonists"][0]["id"], false)
	game.tabs.current_tab = 5 # 의료 / 위기 탭
	game._refresh_panel(true)
	await _capture("03_turret_trap_raid_and_rain.png")

	# Shot 4: Caravan Trader + Pack Muffalo, Faction Diplomacy, World Caravan, Flu Medical Rest & Temp Overlay
	sim.raiders.clear()
	sim.map.fire_grid.clear()
	sim.effects.clear()
	game._command("weather", {"kind": "Clear"})
	await _wait("command")
	for c in sim.colonists:
		c["drafted"] = false
		c["hediffs"] = []
		c["job"] = null
	# Place 도현 resting on Medical Bed (15, 11) with Flu, 미나 tending, 서윤 greeting trader
	sim.colonists[1]["x"] = 15.5
	sim.colonists[1]["y"] = 11.5
	sim.colonists[1]["facing"] = "south"
	sim.trigger_disease(str(sim.colonists[1]["id"]), "Flu")
	sim.colonists[2]["x"] = 14.5
	sim.colonists[2]["y"] = 12.2
	sim.colonists[2]["facing"] = "north"
	sim.colonists[0]["x"] = 13.5
	sim.colonists[0]["y"] = 15.4
	sim.colonists[0]["facing"] = "south"
	sim.env.outdoor_temp = 10.0
	for rid in sim.env.rooms.keys():
		var r: Dictionary = sim.env.rooms[rid]
		r["temp"] = 10.0 if bool(r["outdoor"]) else 23.0
		for ci in r["cells"]:
			sim.map.temp_grid[ci] = float(r["temp"])

	game._command("spawnTrader", {})
	await _wait("command")
	game._command("giftFaction", {"faction": "OutlanderCivil", "silver": 100})
	await _wait("command")
	game._command("caravan", {"destName": "외지인 시민 정착지", "distance": 2.5})
	await _wait("command")
	if not sim.story.caravans.is_empty():
		sim.story.caravans[0]["progress"] = 0.42
	game.board._center = Vector2(15.2, 13.8)
	game.board._zoom = 0.96
	game.board.overlay = "temperature"
	game.tabs.current_tab = 8 # 교역 · 외교 · 상단 탭
	game._refresh_panel(true)
	await _capture("04_caravan_diplomacy_and_medical.png")

	print("Captured 4 Phase 2 R_world GPU evidence screenshots to: %s" % out_dir)
	quit(0)


func _arrange_wildlife(sim: RWorldSimulation) -> void:
	var slots: Dictionary = {
		"LabradorRetriever": [Vector2(11.3, 15.3), "east"],
		"Muffalo": [Vector2(21.4, 9.6), "west"],
		"Deer": [Vector2(22.6, 17.5), "west"],
		"Hare": [Vector2(7.6, 14.4), "east"],
		"Turkey": [Vector2(15.6, 17.6), "west"],
		"Boomalope": [Vector2(24.8, 12.4), "west"],
		"Wolf_Timber": [Vector2(24.6, 8.2), "south"],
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
