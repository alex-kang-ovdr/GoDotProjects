extends SceneTree

const Checks = preload("res://examples/tennis/checks.gd")
const Singles = preload("res://examples/tennis/singles.gd")

func _init() -> void:
	call_deferred("_run")

func _run() -> void:
	var scene := load("res://scenes/main.tscn") as PackedScene
	if scene == null:
		push_error("Failed to load res://scenes/main.tscn")
		quit(1)
		return
	var game = scene.instantiate()
	root.add_child(game)
	await process_frame
	await physics_frame
	await process_frame

	var passed := 0
	var failed := 0
	var failures: Array = []

	if game.phase == "READY":
		passed += 1
	else:
		failed += 1
		failures.append("initial phase expected READY, got " + str(game.phase))

	if ClassDB.class_exists(&"BallSimulatorComponent3D") and game.native_ready and game.sim_ball.get_backend_name() == "BallSimulatorComponent3D":
		passed += 1
	else:
		failed += 1
		failures.append("expected native BallSimulatorComponent3D backend, got " + str(game.sim_ball.get_backend_name() if game.sim_ball != null else "null"))

	var checks: Array = Checks.run(game.athletes)
	for entry in checks:
		if entry[1]:
			passed += 1
		else:
			failed += 1
			failures.append("check failed: " + str(entry[0]))

	# Verify A/B solver comparison mode (ApplyFrictionSolver vs ApplyParticleFrictionSolver) on identical launch.
	game.rules.compare = true
	var ab_shot: Dictionary = game.rules.shoot(Vector3(0.0, 1.15, 10.5), Vector3(1.5, Singles.R, -9.0), 74, 820.0, false)
	game.rules.compare = false
	if ab_shot.has("alternate") and ab_shot.path.size() > 20 and ab_shot.alternate.size() > 20 and ab_shot.land > 0:
		passed += 1
	else:
		failed += 1
		failures.append("A/B solver comparison failed: result=%s land=%d path=%d" % [str(ab_shot.get("result", "")), int(ab_shot.get("land", -1)), ab_shot.path.size()])

	# Verify Net-Cord Trickle-Over (rally WINNER after TennisNetTape kiss) and Serve LET on native BallSimulatorComponent3D.
	var trickle_shot: Dictionary = game.rules.shoot(Vector3(0.0, 0.85, 5.5), Vector3(0.0, Singles.R, -4.5), 39, 240.0, false)
	var trickle_bounces: Array = game.sim_ball.get_all_bounces()
	var trickle_hit_tape := false
	for b in trickle_bounces:
		var cnode: Node = game.sim_ball.get_collider_node(int(b.collider_id))
		if cnode != null and String(cnode.name) == "TennisNetTape":
			trickle_hit_tape = true
			break
	game.rules.box = 1
	var serve_let: Dictionary = game.rules.shoot(Vector3(1.5, 2.60, 11.9), Vector3(-1.8, Singles.R, -2.55), 46, 180.0, true)
	if trickle_shot.result == "WINNER" and trickle_hit_tape and trickle_shot.land > 0 and serve_let.result == "LET" and serve_let.land > 0:
		passed += 1
	else:
		failed += 1
		failures.append("net-cord trickle/LET failed: trickle=%s tape=%s land=%d let=%s let_land=%d" % [
			str(trickle_shot.get("result", "")), str(trickle_hit_tape), int(trickle_shot.get("land", -1)),
			str(serve_let.get("result", "")), int(serve_let.get("land", -1))
		])

	# Verify Desktop Godot PhysicsDirectSpaceState3D observer-only sweep against real court/net StaticBody3D colliders.
	game.sim_ball.use_physics_world = true
	var phys_net: Dictionary = game.rules.shoot(Vector3(0.0, 0.43, 11.0), Vector3(0.0, Singles.R, -11.0), 30, 200.0, false)
	var phys_drive: Dictionary = game.rules.shoot(Vector3(0.0, 1.15, 10.5), Vector3(-1.2, Singles.R, -8.8), 72, 820.0, false)
	var phys_trickle: Dictionary = game.rules.shoot(Vector3(0.0, 0.85, 5.5), Vector3(0.0, Singles.R, -4.5), 39, 240.0, false)
	game.sim_ball.use_physics_world = false
	if phys_net.result == "NET" and phys_drive.land > 0 and phys_drive.result == "WINNER" and phys_trickle.land > 0 and phys_trickle.result == "WINNER":
		passed += 1
	else:
		failed += 1
		failures.append("PhysicsDirectSpaceState3D sweep check failed: net=%s drive=%s trickle=%s land=%d" % [str(phys_net.result), str(phys_drive.result), str(phys_trickle.result), int(phys_drive.land)])

	# Simulate serve toss and flight progression across ticks.
	game.press(true)
	for _i in 24:
		game.advance_tick()
	game.press(false)
	var saw_toss := false
	var saw_flight := false
	for _i in 180:
		game.advance_tick()
		if game.phase == "TOSS":
			saw_toss = true
		elif game.phase == "FLIGHT":
			saw_flight = true
	if saw_toss and saw_flight and game.rally >= 1:
		passed += 1
	else:
		failed += 1
		failures.append("serve progression failed: toss=%s flight=%s rally=%d phase=%s" % [str(saw_toss), str(saw_flight), game.rally, str(game.phase)])

	# Verify all 4 skill drills + highlight replay buffers work without script errors.
	var drill_ok := true
	for drill_id in ["power", "slice", "lob", "smash"]:
		game.command([drill_id])
		for _i in 140:
			game.advance_tick()
		if game.shot.is_empty() or game.shot.path.size() < 10:
			drill_ok = false
			failures.append("drill %s produced invalid shot path" % drill_id)
	if drill_ok and game.highlight.frames.size() > 0:
		passed += 1
	else:
		failed += 1
		failures.append("drills or highlight frames failed: frames=%d" % game.highlight.frames.size())

	var summary := {
		"passed": passed,
		"failed": failed,
		"checks": checks.size(),
		"backend": game.sim_ball.get_backend_name(),
		"ab_max_cm": snappedf(float(ab_shot.get("max_cm", -1.0)), 0.001),
		"ab_land_cm": snappedf(float(ab_shot.get("land_cm", -1.0)), 0.001),
		"phase": game.phase,
		"rally": game.rally,
		"speed": game.speed,
		"highlight_frames": game.highlight.frames.size(),
		"failures": failures,
	}
	print("RALLY_ON_TEST_RESULT " + JSON.stringify(summary))
	game.queue_free()
	await process_frame
	quit(0 if failed == 0 else 1)
