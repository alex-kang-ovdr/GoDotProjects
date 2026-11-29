extends SceneTree

## Real GPU-rendered evidence screenshot capture script for R_world Phase 17 native mode.
## Captures 4 NEW HD (1440x900) opengl3 screenshots (keeping 01..52 PNGs intact):
##   53_sterile_hospital_vitals_monitor_and_ultratech_med.png  — Gleaming SterileTile Hospital Wing + 2 HospitalBeds + Powered 80W VitalsMonitor + Glitterworld Medicine Treatment!
##   54_stonecutter_table_granite_brick_fortress_and_marble.png — TableStonecutter + Granite/Marble Chunks & Blocks + 510 HP Fireproof Granite Brick Wall Fortress & Marble Walkway!
##   55_massive_tribal_raid_warmasks_and_greatbows.png         — 7-Strong Rough Tribal Raid in Tribalwear, War Masks & Headdresses Wielding Greatbows, Spears & Ikwas Charging the Granite Wall!
##   56_molotov_cocktail_inferno_and_chain_shotgun_cqb.png     — Blazing Molotov Cocktail Mid-Flight & Inferno Zone + Masterwork Chain Shotgun 3-Pellet & Heavy SMG CQB Defense vs Tribal Wave!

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

	var p0_id := str(sim.colonists[0]["id"])
	var p1_id := str(sim.colonists[1]["id"])

	# ------------------------------------------------------------------
	# Shot 53: Sterile Tile Hospital Wing + HospitalBeds + Powered 80W VitalsMonitor + Glitterworld Medicine!
	# ------------------------------------------------------------------
	game._command("harnessGeothermal", {})
	await _wait("command")
	game._command("sterileHospital", {})
	await _wait("command")
	sim = game.runtime.sim
	sim.health.apply_damage_to_pawn(sim.colonists[1], 14.0, "Cut", 0.1, sim.clock)
	game._command("sterileTreat", {"targetId": p1_id})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[2]["x"] = 12.6
	sim.colonists[2]["y"] = 8.4
	sim.colonists[2]["facing"] = "north"
	game.board._clock = 2.15
	game.runtime.request("tick", {"seconds": 0.05})
	await _wait("tick")
	game._select_resident(p1_id, false)
	game.tabs.current_tab = 5 # 의료 · 무균 타일 병원 & 첨단 의약품 집중 치료 탭
	game.board._center = Vector2(13.6, 9.6)
	game.board._zoom = 1.18
	game._refresh_panel(true)
	await _capture("53_sterile_hospital_vitals_monitor_and_ultratech_med.png")

	# ------------------------------------------------------------------
	# Shot 54: Stonecutter's Table + Granite/Marble Blocks + Fireproof 510 HP Granite Brick Fortress!
	# ------------------------------------------------------------------
	game._command("stonecutterFort", {})
	await _wait("command")
	sim = game.runtime.sim
	sim.effects.clear()
	sim.colonists[0]["x"] = 10.6
	sim.colonists[0]["y"] = 17.2
	sim.colonists[0]["facing"] = "north"
	sim.colonists[1]["x"] = 19.6
	sim.colonists[1]["y"] = 13.4
	sim.colonists[1]["facing"] = "east"
	sim.push_effect("hit", 21.5, 13.0, "#ebe4d8", "🧱 화강암 벽돌 불연 방벽(510 HP) 요새화 완료!", 1.4)
	game.board._clock = 3.55
	game.runtime.request("tick", {"seconds": 0.05})
	await _wait("tick")
	game.tabs.current_tab = 4 # 설비 · 석재가공·화강암벽 & 무균병원 제어 탭
	game.board._center = Vector2(15.8, 13.8)
	game.board._zoom = 1.06
	game._refresh_panel(true)
	await _capture("54_stonecutter_table_granite_brick_fortress_and_marble.png")

	# ------------------------------------------------------------------
	# Shot 55: Massive 7-Strong Rough Tribal Raid (War Masks, Headdresses, Greatbows, Spears & Ikwas)!
	# ------------------------------------------------------------------
	game._command("cqbSquad", {})
	await _wait("command")
	game._command("tribalRaid", {"count": 7, "x": 25, "y": 13})
	await _wait("command")
	sim = game.runtime.sim
	sim.effects.clear()
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 20.4
	sim.colonists[0]["y"] = 12.2
	sim.colonists[0]["facing"] = "east"
	sim.colonists[1]["drafted"] = true
	sim.colonists[1]["x"] = 20.4
	sim.colonists[1]["y"] = 13.5
	sim.colonists[1]["facing"] = "east"
	sim.colonists[2]["drafted"] = true
	sim.colonists[2]["x"] = 20.4
	sim.colonists[2]["y"] = 14.8
	sim.colonists[2]["facing"] = "east"
	var tr_slots: Array[Vector2] = [
		Vector2(24.6, 11.2), Vector2(26.4, 11.8), Vector2(24.4, 12.8),
		Vector2(26.6, 13.4), Vector2(24.6, 14.3), Vector2(26.4, 15.0), Vector2(25.2, 16.0),
	]
	for ti in range(sim.raiders.size()):
		var trd: Dictionary = sim.raiders[ti]
		var sp: Vector2 = tr_slots[ti % tr_slots.size()]
		trd["x"] = sp.x
		trd["y"] = sp.y
		trd["facing"] = "west"
	sim.push_effect("hit", 25.6, 10.6, "#ff9852", "🏹 부족민 대규모 인해전술 습격 (7명 돌격!)", 1.45)
	game.board._clock = 4.85
	game.runtime.request("tick", {"seconds": 0.04})
	await _wait("tick")
	game._select_resident(p0_id, false)
	game.tabs.current_tab = 1 # 주민 · 연쇄 산탄총 무장 & 화강암 방벽 방어선 탭
	game.board._center = Vector2(22.8, 13.4)
	game.board._zoom = 1.08
	game._refresh_panel(true)
	await _capture("55_massive_tribal_raid_warmasks_and_greatbows.png")

	# ------------------------------------------------------------------
	# Shot 56: Molotov Cocktail Inferno & Chain Shotgun 3-Pellet + Heavy SMG CQB Defense vs Tribal Wave!
	# ------------------------------------------------------------------
	game._command("throwMolotov", {"x": 25, "y": 13})
	await _wait("command")
	# Advance so first Molotov ignites a blazing inferno zone, then throw a second Molotov mid-flight + fire Chain Shotgun & Heavy SMG volleys!
	game.runtime.request("tick", {"seconds": 0.65})
	await _wait("tick")
	game._command("throwMolotov", {"x": 25, "y": 15})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["combat_cooldown"] = 0
	sim.colonists[2]["combat_cooldown"] = 0
	for sg_k in range(3):
		sim.push_effect("shot", 20.4, 12.1, "#ffd468", "", 0.45, 24.6, 12.2 + (float(sg_k) - 1.0) * 0.35)
	sim.push_effect("shot", 20.4, 14.7, "#ffe088", "", 0.45, 25.0, 14.6)
	sim.push_effect("explosion", 25.2, 13.2, "#ff7228", "🔥 화염병 소이 화망 & 연쇄 산탄총 격멸!", 1.35, 0.0, 0.0, 2.2)
	game.board._clock = 6.25
	game.runtime.request("tick", {"seconds": 0.22})
	await _wait("tick")
	game.tabs.current_tab = 4 # 설비 · 화염병 투척 & 산탄총 CQB 제어 탭
	game.board._center = Vector2(22.8, 13.4)
	game.board._zoom = 1.08
	game._refresh_panel(true)
	await _capture("56_molotov_cocktail_inferno_and_chain_shotgun_cqb.png")

	print("Captured 4 Phase 17 R_world GPU evidence screenshots to: %s" % out_dir)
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
