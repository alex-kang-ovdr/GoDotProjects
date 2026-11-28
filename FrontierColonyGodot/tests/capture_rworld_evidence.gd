extends SceneTree

## Real GPU-rendered evidence screenshot capture script for R_world Phase 13 native mode.
## Captures 4 NEW HD (1440x900) opengl3 screenshots (keeping 01..36 PNGs intact):
##   37_center_droppod_raid_vs_rocketswarm_turrets.png  — Center DropPod Raid Landing in Courtyard vs Twin Rocketswarm Turrets Unleashing 12-Rocket Salvo!
##   38_emp_and_incendiary_mortar_shells_vs_mech_cluster.png — EMP Mortar Shell Overloading Mech Shield Dome & Stunning Mechanoids + Incendiary Fire Zone!
##   39_neurotrainer_skill_mastery_and_legendary_inspiration.png — MechSerumNeurotrainer Lv.15★★ Mastery + Golden Inspiration Star & Legendary Fabrication!
##   40_volcanic_winter_ash_and_alphabeaver_pack.png    — Volcanic Winter (-11°C Ash Haze) + Hungry Alphabeaver Pack Gnawing Oak Forest!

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
	# Shot 37: Center DropPod Raid vs Twin Multi-Tube Rocketswarm Turrets!
	# ------------------------------------------------------------------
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
	game._command("rocketswarmBattery", {})
	await _wait("command")
	game._command("centerDropRaid", {"x": 24, "y": 13})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 18.6
	sim.colonists[0]["y"] = 12.6
	sim.colonists[0]["facing"] = "east"
	sim.colonists[2]["drafted"] = true
	sim.colonists[2]["x"] = 18.6
	sim.colonists[2]["y"] = 14.8
	sim.colonists[2]["facing"] = "east"
	# Step 0.55s so first 2 raid pods touch down & unpack armored commandos while 2 pods are still descending AND Rocketswarm Turret fires a blazing salvo!
	game.runtime.request("tick", {"seconds": 0.55})
	await _wait("tick")
	game._command("fireRocketswarm", {"x": 25, "y": 13})
	await _wait("command")
	game.board._clock = 1.95
	game.runtime.request("tick", {"seconds": 0.22})
	await _wait("tick")
	game.board._center = Vector2(22.4, 13.4)
	game.board._zoom = 1.02
	game.tabs.current_tab = 4 # 설비 · 중앙 강하 급습 & 스웜 로켓 포탑 탭
	game._refresh_panel(true)
	await _capture("37_center_droppod_raid_vs_rocketswarm_turrets.png")

	# Clear courtyard battle before EMP & Incendiary tactical mortar showcase
	sim = game.runtime.sim
	sim.raiders.clear()
	sim.projectiles.clear()
	sim.drop_pods.clear()
	sim.effects.clear()

	# ------------------------------------------------------------------
	# Shot 38: EMP Mortar Shell Overloading Mech Shield Dome & Stunning Mechanoids + Incendiary Shell!
	# ------------------------------------------------------------------
	game._command("supplyTactical", {})
	await _wait("command")
	game._command("mechCluster", {"x": 27, "y": 13})
	await _wait("command")
	# Detonate EMP blast directly on the Mech Cluster to overload its Mortar Shield Dome & stun Centipede/Lancer + launch follow-up EMP & Incendiary shells in flight!
	sim = game.runtime.sim
	sim.detonate_emp_blast(Vector2(27.5, 13.5), 4.8)
	sim.detonate_incendiary_blast(Vector2(28.5, 14.5), 2.8)
	game._command("fireMortar", {"x": 27, "y": 13, "shellType": "Shell_EMP"})
	await _wait("command")
	game._command("fireMortar", {"x": 28, "y": 14, "shellType": "Shell_Incendiary"})
	await _wait("command")
	game.board._clock = 3.1
	game.runtime.request("tick", {"seconds": 0.42})
	await _wait("tick")
	game.board._center = Vector2(24.0, 12.8)
	game.board._zoom = 1.02
	game.tabs.current_tab = 4 # 설비 · EMP·소이 박격포탄 전술 타격 탭
	game._refresh_panel(true)
	await _capture("38_emp_and_incendiary_mortar_shells_vs_mech_cluster.png")

	# Clear cluster & fires before Neurotrainer & Inspiration lab showcase
	sim = game.runtime.sim
	for bi_m in sim.map.buildings.keys():
		if bool(sim.map.buildings[bi_m].get("hostile_mech", false)):
			sim.map.buildings.erase(bi_m)
	sim.raiders.clear()
	sim.projectiles.clear()
	sim.map.fire_grid.clear()
	sim.effects.clear()
	for c in sim.colonists:
		c["drafted"] = false

	# ------------------------------------------------------------------
	# Shot 39: Archotech Neurotrainer Lv.15★★ Mastery + Golden Inspiration Badge & Hi-Tech Lab!
	# ------------------------------------------------------------------
	game._command("hitechLab", {})
	await _wait("command")
	game._command("luxuryRoom", {})
	await _wait("command")
	game._command("neurotrainer", {"targetId": p0_id, "skill": "Crafting"})
	await _wait("command")
	game._command("neurotrainer", {"targetId": p2_id, "skill": "Shooting"})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["x"] = 13.5
	sim.colonists[0]["y"] = 20.6
	sim.colonists[0]["facing"] = "north"
	sim.colonists[1]["x"] = 12.5
	sim.colonists[1]["y"] = 12.5
	sim.colonists[1]["facing"] = "south"
	sim.colonists[2]["x"] = 11.5
	sim.colonists[2]["y"] = 20.6
	sim.colonists[2]["facing"] = "north"
	game.board._clock = 4.35
	game.runtime.request("tick", {"seconds": 0.12})
	await _wait("tick")
	game._select_resident(p0_id, false)
	game.tabs.current_tab = 1 # 주민 · 신경 훈련 Lv.15★★ & 창작 영감 ★ 확인 탭
	game.board._center = Vector2(13.8, 17.6)
	game.board._zoom = 1.15
	game._refresh_panel(true)
	await _capture("39_neurotrainer_skill_mastery_and_legendary_inspiration.png")

	# ------------------------------------------------------------------
	# Shot 40: Volcanic Winter (-11°C Ash Haze) + Hungry Alphabeaver Pack Gnawing Oak Forest!
	# ------------------------------------------------------------------
	game._command("watermillBridge", {})
	await _wait("command")
	game._command("spaceCondition", {"condition": "VolcanicWinter"})
	await _wait("command")
	game._command("alphabeavers", {"count": 5})
	await _wait("command")
	sim = game.runtime.sim
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 21.5
	sim.colonists[0]["y"] = 16.5
	sim.colonists[0]["facing"] = "east"
	game.board._clock = 5.6
	game.runtime.request("tick", {"seconds": 0.16})
	await _wait("tick")
	for ani_b in game.state.get("animals", []):
		if str(ani_b.get("species", "")) == "Alphabeaver":
			game._select_animal(str(ani_b.get("id", "")))
			break
	game.tabs.current_tab = 4 # 설비 · 화산 겨울 & 알파 비버 탭
	game.board._center = Vector2(22.2, 16.2)
	game.board._zoom = 1.05
	game._refresh_panel(true)
	await _capture("40_volcanic_winter_ash_and_alphabeaver_pack.png")

	print("Captured 4 Phase 13 R_world GPU evidence screenshots to: %s" % out_dir)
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
