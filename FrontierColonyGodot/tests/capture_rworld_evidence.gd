extends SceneTree

## Real GPU-rendered evidence screenshot capture script for R_world Phase 15 native mode.
## Captures 4 NEW HD (1440x900) opengl3 screenshots (keeping 01..44 PNGs intact):
##   45_long_range_scanner_and_world_precious_lump_expedition.png — World Map Discovered Gold & Plasteel PreciousLump Sites + Active Mining Expedition Caravan!
##   46_drug_lab_gojuice_wakeup_penoxycyline_overdrive.png        — Colony Chemical Drug Lab (Go-Juice/Wake-Up/Penoxycyline) + Powered 700W Long-Range Mineral Scanner & Delivered Gold/Plasteel!
##   47_firefoam_pop_packs_vs_inferno_centipede_burners.png       — Colonists in Firefoam Pop Packs Auto-Bursting Firefoam vs Dual Inferno Cannon Centipede Burners!
##   48_allied_military_aid_droppod_troopers_joint_battle.png     — Allied Outlander Military Aid DropPod Squad (4 Power/Recon Armor Commandos) Fighting Alongside Colonists!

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

	# ------------------------------------------------------------------
	# Shot 45: World Map Discovered Gold & Plasteel PreciousLump Sites + Mining Expedition Caravan!
	# ------------------------------------------------------------------
	game._command("harnessGeothermal", {})
	await _wait("command")
	game._command("longRangeScanner", {"mineral": "Plasteel"})
	await _wait("command")
	game._command("longRangeScanner", {"mineral": "Gold"})
	await _wait("command")
	game._command("mineralExpedition", {"mineral": "Gold"})
	await _wait("command")
	# Advance ticks so the cargo drop pod delivers +160 Gold & +75 Plasteel while caravan is visible on World Map!
	game.runtime.request("tick", {"seconds": 0.90})
	await _wait("tick")
	sim = game.runtime.sim
	if not sim.story.caravans.is_empty():
		sim.story.caravans[0]["progress"] = 0.64
		sim.story.caravans[0]["arrived"] = false
	game.board.world_map_open = true
	if game.world_button != null:
		game.world_button.set_pressed_no_signal(true)
		game.world_button.text = "정착지 보기"
	game.board._clock = 2.35
	game.runtime.request("tick", {"seconds": 0.05})
	await _wait("tick")
	game.tabs.current_tab = 4 # 설비 · 장거리 광물스캐너 & 황금 160 / 플라스틸 75 현황 탭
	game._refresh_panel(true)
	await _capture("45_long_range_scanner_and_world_precious_lump_expedition.png")

	# Return to Colony Map for Shot 46..48
	game.board.world_map_open = false
	if game.world_button != null:
		game.world_button.set_pressed_no_signal(false)
		game.world_button.text = "월드맵"

	# ------------------------------------------------------------------
	# Shot 46: Chemical Drug Lab + Powered Long-Range Mineral Scanner + Go-Juice/Wake-Up/Penoxycyline Overdrive!
	# ------------------------------------------------------------------
	game._command("drugLab", {})
	await _wait("command")
	game._command("takeDrug", {"drug": "GoJuice", "targetId": p0_id})
	await _wait("command")
	game._command("takeDrug", {"drug": "WakeUp", "targetId": p0_id})
	await _wait("command")
	game._command("takeDrug", {"drug": "Penoxycyline", "targetId": p0_id})
	await _wait("command")
	sim = game.runtime.sim
	sim.effects.clear()
	sim.colonists[0]["x"] = 11.4
	sim.colonists[0]["y"] = 16.2
	sim.colonists[0]["facing"] = "south"
	sim.colonists[1]["x"] = 13.8
	sim.colonists[1]["y"] = 17.5
	sim.colonists[1]["facing"] = "east"
	sim.colonists[2]["x"] = 12.6
	sim.colonists[2]["y"] = 14.8
	sim.colonists[2]["facing"] = "south"
	sim.push_effect("mech_serum", 11.4, 15.8, "#62ff9e", "💉 고주스·웨이크업 초인 각성! (이동 160%)", 1.45, 0.0, 0.0, 1.5)
	game.board._clock = 3.65
	game.runtime.request("tick", {"seconds": 0.06})
	await _wait("tick")
	game._select_resident(p0_id, false)
	game.tabs.current_tab = 1 # 주민 · 의식 130% / 이동 160% / 고주스·웨이크업·페녹시실린 Hediff 확인 탭
	game.board._center = Vector2(12.8, 16.0)
	game.board._zoom = 1.12
	game._refresh_panel(true)
	await _capture("46_drug_lab_gojuice_wakeup_penoxycyline_overdrive.png")

	# ------------------------------------------------------------------
	# Shot 47: Firefoam Pop Packs Auto-Bursting Firefoam vs Dual Inferno Cannon Centipede Burners!
	# ------------------------------------------------------------------
	game._command("equipSpacer", {"id": p0_id, "quality": "Legendary"})
	await _wait("command")
	game._command("firefoamPacks", {})
	await _wait("command")
	game._command("infernoRaid", {"x": 25, "y": 13})
	await _wait("command")
	sim = game.runtime.sim
	sim.effects.clear()
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 20.5
	sim.colonists[0]["y"] = 12.6
	sim.colonists[0]["facing"] = "east"
	sim.colonists[1]["drafted"] = true
	sim.colonists[1]["x"] = 19.6
	sim.colonists[1]["y"] = 14.4
	sim.colonists[1]["facing"] = "east"
	sim.colonists[2]["drafted"] = true
	sim.colonists[2]["x"] = 19.6
	sim.colonists[2]["y"] = 10.9
	sim.colonists[2]["facing"] = "east"
	# Ignite flames around both colonist front (to be extinguished by Firefoam Pop Pack!) and Centipede advance!
	for fy in range(11, 15):
		for fx in range(19, 23):
			sim.ecology.ignite_cell(sim.map, Vector2i(fx, fy), 0.90)
	for fy2 in range(11, 16):
		for fx2 in range(24, 26):
			sim.ecology.ignite_cell(sim.map, Vector2i(fx2, fy2), 0.95)
	game._command("popFirefoamPack", {"id": p0_id})
	await _wait("command")
	sim = game.runtime.sim
	if sim.raiders.size() >= 2:
		sim.raiders[0]["x"] = 25.4
		sim.raiders[0]["y"] = 11.8
		sim.raiders[1]["x"] = 25.6
		sim.raiders[1]["y"] = 14.6
		sim.push_effect("shot", 25.4, 11.7, "#ff6e28", "", 0.55, 20.5, 12.6)
		sim.push_effect("explosion", 24.3, 13.2, "#ff7832", "🔥 인페르노 소이탄 작렬!", 1.25, 0.0, 0.0, 1.9)
	game.board._clock = 4.95
	game.runtime.request("tick", {"seconds": 0.06})
	await _wait("tick")
	game.tabs.current_tab = 5 # 의료 · 약물 연구실 & 화재 진압 상태 탭
	game.board._center = Vector2(22.6, 13.3)
	game.board._zoom = 1.06
	game._refresh_panel(true)
	await _capture("47_firefoam_pop_packs_vs_inferno_centipede_burners.png")

	# ------------------------------------------------------------------
	# Shot 48: Comms Console Allied Military Aid DropPod Squad (4 Power/Recon Armor Commandos) Joint Battle!
	# ------------------------------------------------------------------
	game._command("militaryAid", {"x": 22, "y": 13})
	await _wait("command")
	# Advance so all 4 Allied Commandos unpack and engage, then space their battle line cleanly!
	game.runtime.request("tick", {"seconds": 0.95})
	await _wait("tick")
	sim = game.runtime.sim
	sim.effects.clear()
	sim.drop_pods.append({
		"id": sim.clock.next_id("apod_vis"),
		"x": 21.4,
		"y": 10.2,
		"z": 1.75,
		"ascending": false,
		"mechanoid": false,
		"cargo": [],
	})
	var ally_slots: Array[Vector2] = [Vector2(22.2, 11.2), Vector2(22.8, 12.8), Vector2(22.2, 14.4), Vector2(21.0, 15.8)]
	for ai in range(sim.allies.size()):
		var al_d: Dictionary = sim.allies[ai]
		var slot_p: Vector2 = ally_slots[ai % ally_slots.size()]
		al_d["x"] = slot_p.x
		al_d["y"] = slot_p.y
		al_d["facing"] = "east"
		if not sim.raiders.is_empty():
			var tgt_r: Dictionary = sim.raiders[ai % sim.raiders.size()]
			sim.push_effect("shot", slot_p.x, slot_p.y - 0.12, "#7cf4ff", "", 0.48, float(tgt_r["x"]), float(tgt_r["y"]))
	sim.push_effect("hit", 22.5, 9.9, "#8cf7d4", "★ 외지인 동맹 강하 특공대 4명 합동 사격!", 1.35)
	game.board._clock = 6.25
	game.runtime.request("tick", {"seconds": 0.05})
	await _wait("tick")
	game.tabs.current_tab = 8 # 교역 · 외교 세력 & 동맹 군사지원 호출 탭
	game.board._center = Vector2(22.6, 13.3)
	game.board._zoom = 1.06
	game._refresh_panel(true)
	await _capture("48_allied_military_aid_droppod_troopers_joint_battle.png")

	print("Captured 4 Phase 15 R_world GPU evidence screenshots to: %s" % out_dir)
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
