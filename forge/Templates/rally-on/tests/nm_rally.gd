extends SceneTree

func _initialize():
	run.call_deferred()

func run():
	var game = load("res://scenes/main.tscn").instantiate()
	root.add_child(game)
	game.set_physics_process(false)
	game.cpu.seed = 18047

	var failures: Array[String] = []
	var render := DisplayServer.get_name() != "headless"
	var out_dir := OS.get_environment("NM_OUT")

	for i in 2:
		var p = game.athletes[i]
		if not p.contact or not p.contact.nm:
			failures.append("Expected NM rig on athlete %d, got %s" % [i, str(p.character)])

	var stats := []
	if failures.is_empty():
		var eve_nm = game.athletes[0].contact.nm
		var tachy_nm = game.athletes[1].contact.nm
		stats.append(eve_nm.hair_stats())
		stats.append(tachy_nm.hair_stats())
		if eve_nm.rig.get_bone_count() != 288:
			failures.append("Expected Eve 288 bones, got %d" % eve_nm.rig.get_bone_count())
		if tachy_nm.rig.get_bone_count() != 213:
			failures.append("Expected Tachy 213 bones, got %d" % tachy_nm.rig.get_bone_count())
		if eve_nm.hair == null or eve_nm.hair.ponytail_chain_count() != 10:
			failures.append("Expected Eve 10 ponytail chains")
		if eve_nm.hair.particle_count() != 232 or eve_nm.hair.link_count() != 846 or eve_nm.hair.bone_count() != 95:
			failures.append("Eve EzCloth topology mismatch: p=%d l=%d b=%d" % [
				eve_nm.hair.particle_count(), eve_nm.hair.link_count(), eve_nm.hair.bone_count()
			])

	var longest := 0
	var peak_hair := {"Eve": 0.0, "Tachy": 0.0}
	var min_toe := 99.0
	var max_toe := -99.0
	var audit_errs := 0

	var started := Time.get_ticks_msec()
	if failures.is_empty():
		for i in (180 if render else 300):
			if i == 15:
				game.auto_hit = true
			game.advance_tick()
			longest = maxi(longest, game.rally)
			for p in game.athletes:
				var nm = p.contact.nm
				if nm and nm.hair:
					peak_hair[p.character] = maxf(float(peak_hair.get(p.character, 0.0)), nm.hair.peak_motion())
					audit_errs += nm.hair.audit_errors()
					var ty: float = nm.min_toe_world_y()
					if not is_finite(ty) or not p.racket_center().is_finite() or not p.hand_position().is_finite():
						failures.append("Non-finite transform on %s at tick %d" % [p.character, i])
						break
					min_toe = minf(min_toe, ty)
					max_toe = maxf(max_toe, ty)
			if render and out_dir != "" and i in [5, 110]:
				await RenderingServer.frame_post_draw
				root.get_texture().get_image().save_png(out_dir + "/nm_court_%d.png" % i)
				if i == 5:
					var camera := root.get_camera_3d()
					var original := camera.global_transform
					var pos: Vector3 = game.athletes[0].body.position
					camera.position = pos + Vector3(1.1, 1.5, -2.9)
					camera.look_at(pos + Vector3.UP * 1.0)
					await RenderingServer.frame_post_draw
					root.get_texture().get_image().save_png(out_dir + "/nm_eve_detail.png")
					var eve_fist_w: Vector3 = game.athletes[0].contact.to_global(game.athletes[0].contact.nm.right_fist_actor_pos())
					camera.position = eve_fist_w + Vector3(0.45, 0.20, -0.78)
					camera.look_at(eve_fist_w + Vector3(-0.04, 0.02, -0.05))
					await RenderingServer.frame_post_draw
					root.get_texture().get_image().save_png(out_dir + "/nm_eve_grip.png")
					pos = game.athletes[1].body.position
					camera.position = pos + Vector3(-1.1, 1.5, 2.9)
					camera.look_at(pos + Vector3.UP * 1.0)
					await RenderingServer.frame_post_draw
					root.get_texture().get_image().save_png(out_dir + "/nm_tachy_detail.png")
					var tachy_fist_w: Vector3 = game.athletes[1].contact.to_global(game.athletes[1].contact.nm.right_fist_actor_pos())
					camera.position = tachy_fist_w + Vector3(-0.45, 0.20, 0.78)
					camera.look_at(tachy_fist_w + Vector3(0.04, 0.02, 0.05))
					await RenderingServer.frame_post_draw
					root.get_texture().get_image().save_png(out_dir + "/nm_tachy_grip.png")
					camera.global_transform = original
	var elapsed_ms := Time.get_ticks_msec() - started

	if longest < 1:
		failures.append("Expected rally >= 1, got %d" % longest)
	if float(peak_hair.get("Eve", 0.0)) <= 0.0005 or float(peak_hair.get("Tachy", 0.0)) <= 0.0005:
		failures.append("Insufficient hair motion: " + JSON.stringify(peak_hair))
	if min_toe < -0.08 or max_toe > 1.2:
		failures.append("Boot toe height out of bounds: min=%f max=%f" % [min_toe, max_toe])

	# Test all 66 Contact66 states x 2 (Eve + Tachy = 132 clips)
	var clips_c66 := 0
	var max_grip_err := 0.0
	if failures.is_empty():
		for p in game.athletes:
			for id in p.motion.states:
				p.play(id)
				p.contact.sample(id, p.contact.duration(id) * 0.5)
				if not p.racket_center().is_finite() or not p.hand_position().is_finite() or p.body.state != id:
					failures.append("Contact66 clip invalid: %s/%s" % [p.character, id])
					break
				var vis_grip: Vector3 = p.contact._rig.get_bone_pose_position(8) + p.contact._hand.basis.orthonormalized() * p.contact.nm.RACKET_GRIP_OFFSET_J8
				var fist_pos: Vector3 = p.contact.nm.right_fist_actor_pos()
				max_grip_err = maxf(max_grip_err, vis_grip.distance_to(fist_pos))
				if p.contact.nm.hair:
					audit_errs += p.contact.nm.hair.audit_errors()
				clips_c66 += 1
	if clips_c66 != 132:
		failures.append("Expected 132 Contact66 clips, got %d" % clips_c66)
	if max_grip_err > 0.002:
		failures.append("Grip alignment error too large: %.4f m" % max_grip_err)

	# Test all 41 NM MotionStudio clips (21 Eve + 20 Tachy)
	var clips_nm := 0
	if failures.is_empty():
		var lib = game.athletes[0].contact.NmPlayer.get_motions()
		for ckey in lib.clip_order:
			var is_eve := str(ckey).begins_with("eve/")
			var p = game.athletes[0] if is_eve else game.athletes[1]
			p.contact.nm_clip = str(ckey)
			p.contact.nm_clip_time = lib.duration(str(ckey)) * 0.5
			p.contact.nm_preview_yaw = PI
			p.contact.sample(p.body.state, p.elapsed, false)
			if not p.contact.nm.rig.global_transform.origin.is_finite():
				failures.append("NM clip invalid: " + str(ckey))
				break
			if p.contact.nm.hair:
				audit_errs += p.contact.nm.hair.audit_errors()
			p.contact.nm_clip = ""
			p.contact.nm_clip_time = 0.0
			clips_nm += 1
	if clips_nm != 41:
		failures.append("Expected 41 NM clips, got %d" % clips_nm)

	# Test character switching KEY_1..KEY_7
	game.restart()
	var switch_ok := true
	var expected := {
		KEY_1: "GrayChan",
		KEY_2: "Kano",
		KEY_3: "ODA",
		KEY_4: "TEN_02",
		KEY_5: "TEN_03",
		KEY_6: "Eve",
		KEY_7: "Tachy",
	}
	for key in [KEY_1, KEY_2, KEY_3, KEY_4, KEY_5, KEY_6, KEY_7]:
		var ev := InputEventKey.new()
		ev.pressed = true
		ev.keycode = key
		game._input(ev)
		if game.athletes[0].character != expected[key]:
			switch_ok = false
			failures.append("Switch key %d expected %s, got %s" % [key, expected[key], game.athletes[0].character])

	if audit_errs != 0:
		failures.append("EzCloth audit_errors=%d" % audit_errs)

	var result := {
		"ok": failures.is_empty(),
		"elapsed_ms": elapsed_ms,
		"longest": longest,
		"clips_c66": clips_c66,
		"clips_nm": clips_nm,
		"peak_hair": peak_hair,
		"min_toe_y": snappedf(min_toe, 0.0001),
		"max_toe_y": snappedf(max_toe, 0.0001),
		"max_grip_err_mm": snappedf(max_grip_err * 1000.0, 0.001),
		"audit_errors": audit_errs,
		"switch_ok": switch_ok,
		"stats": stats,
		"failures": failures,
	}
	print("NM_RALLY_RESULT " + JSON.stringify(result))
	game.free()
	quit(0 if failures.is_empty() else 1)
