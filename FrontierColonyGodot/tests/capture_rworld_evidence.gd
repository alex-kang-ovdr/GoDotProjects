extends SceneTree

## Real GPU-rendered evidence screenshot capture script for R_world Phase 14 native mode.
## Captures 4 NEW HD (1440x900) opengl3 screenshots (keeping 01..40 PNGs intact):
##   41_smokepop_belt_cloud_and_plasteel_longsword_melee.png  — Smokepop Belt Smoke Cloud Blocking Turret LOS + Shield-Belted Plasteel Longsword & Uranium Mace Melee Duel!
##   42_ied_minefield_and_antigrain_warhead_annihilation.png  — 4-Type IED Minefield (HE/EMP/Incendiary/Antigrain) & Antigrain Warhead Mushroom Annihilation Blast!
##   43_trained_war_grizzly_warg_and_muffalo_caravan.png      — Trained War Grizzly & War Warg Guard Beasts + Visiting Outlander Caravan with Twin Pack Muffalos & Escorts!
##   44_aurora_night_sky_and_psychic_foil_helmets.png         — Shimmering Night Aurora Borealis (+14 Mood) + Psychic Foil Helmets (-90% Drone Shielding) & Colony Lights!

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
	# Shot 41: Smokepop Belt Cloud Blocking Mech Turrets + Plasteel Longsword & Uranium Mace Melee Duel!
	# ------------------------------------------------------------------
	var p0_id := str(sim.colonists[0]["id"])
	game._command("mechCluster", {"x": 27, "y": 13})
	await _wait("command")
	game._command("meleeSmokepop", {})
	await _wait("command")
	game._command("popSmoke", {"x": 23.6, "y": 13.4, "radius": 3.5})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 24.4
	sim.colonists[0]["y"] = 14.3
	sim.colonists[0]["facing"] = "east"
	sim.colonists[0]["combat_cooldown"] = 0
	sim.colonists[2]["drafted"] = true
	sim.colonists[2]["x"] = 24.4
	sim.colonists[2]["y"] = 12.3
	sim.colonists[2]["facing"] = "east"
	sim.colonists[2]["combat_cooldown"] = 0
	if sim.raiders.size() >= 2:
		sim.raiders[0]["x"] = 25.7
		sim.raiders[0]["y"] = 14.3
		sim.raiders[1]["x"] = 25.7
		sim.raiders[1]["y"] = 12.3
	sim.push_effect("melee_slash", 25.6, 14.3, "#9ee8ff", "플라스틸 참격! -38", 1.15, 24.4, 14.3, 1.1)
	sim.push_effect("melee_slash", 25.6, 12.3, "#ffe082", "우라늄 강타! -31", 1.15, 24.4, 12.3, 1.1)
	game.board._clock = 2.15
	game.runtime.request("tick", {"seconds": 0.14})
	await _wait("tick")
	game._select_resident(p0_id, false)
	game.tabs.current_tab = 1 # 주민 · 플라스틸 장검 & 연막 벨트 상태 확인 탭
	game.board._center = Vector2(23.6, 13.4)
	game.board._zoom = 1.05
	game._refresh_panel(true)
	await _capture("41_smokepop_belt_cloud_and_plasteel_longsword_melee.png")

	# Clear smoke & previous cluster before IED Minefield + Antigrain Warhead showcase
	sim = game.runtime.sim
	for bi_m in sim.map.buildings.keys():
		if bool(sim.map.buildings[bi_m].get("hostile_mech", false)):
			sim.map.buildings.erase(bi_m)
	sim.raiders.clear()
	sim.smoke_clouds.clear()
	sim.effects.clear()
	sim.colonists[0]["x"] = 18.2
	sim.colonists[0]["y"] = 12.8
	sim.colonists[2]["x"] = 18.2
	sim.colonists[2]["y"] = 14.6

	# ------------------------------------------------------------------
	# Shot 42: 4-Type IED Minefield (HE/EMP/Incendiary/Antigrain) & Antigrain Warhead Mushroom Annihilation!
	# ------------------------------------------------------------------
	game._command("heavyTurrets", {})
	await _wait("command")
	game._command("iedMinefield", {"x": 22, "y": 13})
	await _wait("command")
	game._command("mechRaid", {"points": 320.0})
	await _wait("command")
	sim = game.runtime.sim
	for i_r in range(sim.raiders.size()):
		sim.raiders[i_r]["x"] = 28.2 + float(i_r % 2) * 1.3
		sim.raiders[i_r]["y"] = 12.5 + float(i_r) * 1.0
	# Detonate Antigrain Warhead on the advancing Mechanoid column AND fire a second Antigrain shell in parabolic flight while the visible IED minefield guards x=22..24!
	game._command("antigrainBlast", {"x": 28.5, "y": 13.5, "radius": 5.2})
	await _wait("command")
	game._command("fireMortar", {"x": 29, "y": 13, "shellType": "Shell_AntigrainWarhead"})
	await _wait("command")
	game.board._clock = 3.45
	game.runtime.request("tick", {"seconds": 0.36})
	await _wait("tick")
	game.tabs.current_tab = 4 # 설비 · 급조 폭발물 지뢰밭 4종 & 반물질 탄두 탭
	game.board._center = Vector2(23.8, 13.2)
	game.board._zoom = 1.02
	game._refresh_panel(true)
	await _capture("42_ied_minefield_and_antigrain_warhead_annihilation.png")

	# Clear battle remnants before War Beasts + Muffalo Trader Caravan showcase
	sim = game.runtime.sim
	sim.raiders.clear()
	sim.projectiles.clear()
	sim.effects.clear()
	for c in sim.colonists:
		c["drafted"] = false

	# ------------------------------------------------------------------
	# Shot 43: Trained War Grizzly & War Warg Guard Beasts + Visiting Outlander Muffalo Trader Caravan!
	# ------------------------------------------------------------------
	game._command("watermillBridge", {})
	await _wait("command")
	game._command("luxuryRoom", {})
	await _wait("command")
	game._command("warBeasts", {})
	await _wait("command")
	game._command("muffaloCaravan", {})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["x"] = 15.2
	sim.colonists[0]["y"] = 16.8
	sim.colonists[0]["facing"] = "south"
	sim.colonists[1]["x"] = 16.8
	sim.colonists[1]["y"] = 15.8
	sim.colonists[1]["facing"] = "east"
	game.board._clock = 4.75
	game.runtime.request("tick", {"seconds": 0.14})
	await _wait("tick")
	game.tabs.current_tab = 8 # 교역 · 외지인 머팔로 유랑 상단 & 호위 맹수 탭
	game.board._center = Vector2(14.8, 15.6)
	game.board._zoom = 1.08
	game._refresh_panel(true)
	await _capture("43_trained_war_grizzly_warg_and_muffalo_caravan.png")

	# ------------------------------------------------------------------
	# Shot 44: Shimmering Night Aurora Borealis (+14 Mood) + Psychic Foil Helmets (-90% Shielding)!
	# ------------------------------------------------------------------
	game._command("archotechRelics", {})
	await _wait("command")
	game._command("foilHelmets", {})
	await _wait("command")
	game._command("spaceCondition", {"condition": "Aurora"})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["x"] = 14.5
	sim.colonists[0]["y"] = 15.6
	sim.colonists[0]["facing"] = "south"
	sim.colonists[1]["x"] = 16.2
	sim.colonists[1]["y"] = 15.6
	sim.colonists[1]["facing"] = "south"
	sim.colonists[2]["x"] = 17.8
	sim.colonists[2]["y"] = 15.6
	sim.colonists[2]["facing"] = "south"
	game.board._clock = 6.2
	game.runtime.request("tick", {"seconds": 0.12})
	await _wait("tick")
	game._select_resident(p0_id, false)
	game.tabs.current_tab = 1 # 주민 · 밤하늘 극광(+14 기분) & 정신 은박 투구 착용 상태 확인 탭
	game.board._center = Vector2(15.2, 13.8)
	game.board._zoom = 1.06
	game._refresh_panel(true)
	await _capture("44_aurora_night_sky_and_psychic_foil_helmets.png")

	print("Captured 4 Phase 14 R_world GPU evidence screenshots to: %s" % out_dir)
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
