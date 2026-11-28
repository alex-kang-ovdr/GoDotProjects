extends SceneTree

## Real GPU-rendered evidence screenshot capture script for R_world Phase 9 native mode.
## Captures 4 NEW HD (1440x900) opengl3 screenshots (keeping 01..20 PNGs intact):
##   21_boomalope_chemfuel_and_firefoam_burst.png     — Tamed Boomalope Chemfuel Milking + FirefoamPopper Spraying White-Pink Firefoam Retardant!
##   22_shield_belt_bubbles_vs_raiders.png            — Glowing Cyan Energy Shield Bubbles (Apparel_ShieldBelt) Absorbing Ranged Crossfire!
##   23_hitech_lab_multianalyzer_and_fabrication.png  — Hi-Tech Research Bench + MultiAnalyzer (165%) + FabricationBench Crafting Spacer Gear!
##   24_toxic_fallout_and_refugee_pod_rescue.png      — Toxic Fallout Ash Storm + Smoking Refugee Escape Pod Crash & Medical Rescue!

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
	# Shot 21: Tamed Boomalope Chemfuel Milking + Automatic FirefoamPopper Burst!
	# ------------------------------------------------------------------
	game._command("harnessGeothermal", {})
	await _wait("command")
	game._command("boomalopeSetup", {})
	await _wait("command")
	# Place an extra armed FirefoamPopper at (14, 15) so one intact popper + one active foam burst both show clearly!
	sim = game.runtime.sim
	var fp_extra := sim._spawn_building(Vector2i(14, 15), "FirefoamPopper", "Steel")
	fp_extra["armed"] = true
	# Ignite brush fire at (18, 15) right beside the (17, 15) FirefoamPopper & leaves a peripheral flame at (21, 15)
	sim.ecology.ignite_cell(sim.map, Vector2i(18, 15), 0.85)
	sim.ecology.ignite_cell(sim.map, Vector2i(21, 15), 0.75)
	sim.colonists[0]["x"] = 15.6
	sim.colonists[0]["y"] = 15.6
	sim.colonists[0]["facing"] = "east"
	sim.colonists[1]["x"] = 14.5
	sim.colonists[1]["y"] = 16.4
	sim.colonists[1]["facing"] = "north"
	game.runtime.request("tick", {"seconds": 0.22})
	await _wait("tick")
	game.board._center = Vector2(16.8, 14.5)
	game.board._zoom = 1.08
	game.tabs.current_tab = 4 # 설비 · 폭탄사슴 착유 & 소방 거품기 탭
	game._refresh_panel(true)
	await _capture("21_boomalope_chemfuel_and_firefoam_burst.png")

	# Extinguish remaining peripheral flame
	sim.map.fire_grid.clear()
	sim.effects.clear()

	# ------------------------------------------------------------------
	# Shot 22: Energy Shield Belt Bubbles (Apparel_ShieldBelt) Absorbing Ranged Crossfire!
	# ------------------------------------------------------------------
	var p0_id := str(sim.colonists[0]["id"])
	var p1_id := str(sim.colonists[1]["id"])
	var p2_id := str(sim.colonists[2]["id"])
	game._command("equipSpacer", {"id": p0_id, "quality": "Legendary"})
	await _wait("command")
	game._command("equipShield", {"id": p0_id, "quality": "Legendary"})
	await _wait("command")
	game._command("equipShield", {"id": p1_id, "quality": "Masterwork"})
	await _wait("command")
	game._command("equipShield", {"id": p2_id, "quality": "Normal"})
	await _wait("command")
	game._command("mechRaid", {"points": 260.0})
	await _wait("command")
	sim = game.runtime.sim
	# Show 2 glowing active cyan shield spheres + 1 freshly shattered cracking shield in live combat!
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 19.6
	sim.colonists[0]["y"] = 12.6
	sim.colonists[0]["facing"] = "east"
	sim.colonists[0]["combat_cooldown"] = 1
	sim.colonists[1]["drafted"] = true
	sim.colonists[1]["x"] = 20.2
	sim.colonists[1]["y"] = 14.2
	sim.colonists[1]["facing"] = "east"
	sim.colonists[1]["combat_cooldown"] = 2
	sim.colonists[2]["drafted"] = true
	sim.colonists[2]["x"] = 19.4
	sim.colonists[2]["y"] = 15.8
	sim.colonists[2]["facing"] = "east"
	sim.colonists[2]["shield_energy"] = 0.0
	sim.colonists[2]["shield_recharge_ticks"] = 240
	for i in range(sim.raiders.size()):
		sim.raiders[i]["x"] = 25.2 + float(i % 2) * 1.6
		sim.raiders[i]["y"] = 12.4 + float(i) * 1.5
		sim.raiders[i]["facing"] = "west"
		sim.raiders[i]["combat_cooldown"] = 1 + i
	game.board._clock = 2.1
	game.runtime.request("tick", {"seconds": 0.14})
	await _wait("tick")
	game._select_resident(p0_id, false)
	game.board._center = Vector2(21.8, 13.8)
	game.board._zoom = 1.08
	game.tabs.current_tab = 1 # 주민 · 에너지 방어막 벨트 상태 인스펙터
	game._refresh_panel(true)
	await _capture("22_shield_belt_bubbles_vs_raiders.png")

	sim.raiders.clear()
	sim.effects.clear()
	for c in sim.colonists:
		c["drafted"] = false
		if float(c.get("shield_max", 0.0)) > 0.0:
			c["shield_energy"] = float(c["shield_max"])

	# ------------------------------------------------------------------
	# Shot 23: Hi-Tech Research Bench + MultiAnalyzer (165%) + Spacer FabricationBench!
	# ------------------------------------------------------------------
	game._command("hitechLab", {})
	await _wait("command")
	game._command("fabricateSpacer", {"itemDef": "ComponentSpacer"})
	await _wait("command")
	game._command("fabricateSpacer", {"itemDef": "BionicArm"})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["x"] = 11.5
	sim.colonists[0]["y"] = 21.4
	sim.colonists[0]["facing"] = "north"
	sim.colonists[1]["x"] = 13.5
	sim.colonists[1]["y"] = 21.4
	sim.colonists[1]["facing"] = "north"
	game.board._clock = 3.4
	game.runtime.request("tick", {"seconds": 0.10})
	await _wait("tick")
	game.board._center = Vector2(13.2, 18.8)
	game.board._zoom = 1.12
	game.tabs.current_tab = 7 # 제작 · 첨단 조립실 & 고급 부품/바이오닉 제작 탭
	game._refresh_panel(true)
	await _capture("23_hitech_lab_multianalyzer_and_fabrication.png")

	# ------------------------------------------------------------------
	# Shot 24: Toxic Fallout Ash Storm + Refugee Escape Pod Crash & Rescue!
	# ------------------------------------------------------------------
	game._command("spaceCondition", {"condition": "ToxicFallout"})
	await _wait("command")
	game._command("podCrashRefugee", {"x": 21, "y": 14})
	await _wait("command")
	sim = game.runtime.sim
	# Keep colonists safely under cabin roof & doorway rushing to rescue downed survivor 지수!
	sim.colonists[0]["x"] = 16.5
	sim.colonists[0]["y"] = 13.5
	sim.colonists[0]["facing"] = "east"
	sim.colonists[1]["x"] = 13.5
	sim.colonists[1]["y"] = 12.5
	sim.colonists[1]["facing"] = "south"
	sim.colonists[2]["x"] = 18.6
	sim.colonists[2]["y"] = 14.4
	sim.colonists[2]["facing"] = "east"
	game.board._clock = 4.6
	game.runtime.request("tick", {"seconds": 0.22})
	await _wait("tick")
	game.board._center = Vector2(17.8, 13.8)
	game.board._zoom = 1.04
	game.tabs.current_tab = 5 # 의료 · 구원 포드 추락 난민 긴급 구조 탭
	game._refresh_panel(true)
	await _capture("24_toxic_fallout_and_refugee_pod_rescue.png")

	print("Captured 4 Phase 9 R_world GPU evidence screenshots to: %s" % out_dir)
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
