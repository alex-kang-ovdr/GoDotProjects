extends SceneTree

func _initialize():
	run.call_deferred()

func run():
	var game = load("res://scenes/main.tscn").instantiate()
	root.add_child(game)
	game.set_physics_process(false)
	game.cpu.seed = 18047
	if game.athletes[0].character != "TEN_02" or game.athletes[1].character != "TEN_03":
		game.athletes[0].select_character("TEN_02")
		game.athletes[1].select_character("TEN_03")
		game.update_serve()
	var peak := {}
	var states := {}
	var longest := 0
	var render := DisplayServer.get_name() != "headless"
	for p in game.athletes:
		if not p.contact or not p.contact.ten or not p.contact.ten.model.using_proxy:
			push_error("Expected TEN real-time proxy rig")
			quit(1)
			return
		print(p.character," parts=",p.contact.ten.model.parts.size())
	var started := Time.get_ticks_msec()
	for i in (204 if render else 600):
		if i == 15: game.auto_hit = true
		game.advance_tick()
		longest = maxi(longest,game.rally)
		for p in game.athletes:
			states[p.body.state] = true
			for part in p.contact.ten.model.parts:
				if part.kind == "body": continue
				if part.has("motion") or not part.has("proxy"):
					quit(1)
					return
				var d := 0.0
				for k in part.points.size():
					var distance: float = part.points[k].distance_to(part.targets[k])
					if not is_finite(distance):
						quit(1)
						return
					d = maxf(d,distance)
				peak[part.name] = maxf(peak.get(part.name,0.0),d)
		if render and i in [5,78,170]:
			await RenderingServer.frame_post_draw
			root.get_texture().get_image().save_png(OS.get_environment("TEN_OUT")+"/ten%d.png"%i)
			if i == 5:
				var camera := root.get_camera_3d()
				var original := camera.global_transform
				var pos: Vector3 = game.athletes[0].body.position
				camera.position = pos+Vector3(1,1.5,-3)
				camera.look_at(pos+Vector3.UP*.95)
				await RenderingServer.frame_post_draw
				root.get_texture().get_image().save_png(OS.get_environment("TEN_OUT")+"/ten_detail.png")
				pos = game.athletes[1].body.position
				camera.position = pos+Vector3(-1,1.25,3.6)
				camera.look_at(pos+Vector3.UP*.9)
				await RenderingServer.frame_post_draw
				root.get_texture().get_image().save_png(OS.get_environment("TEN_OUT")+"/ten03_detail.png")
				camera.global_transform = original
	print("TEN elapsed_ms=",Time.get_ticks_msec()-started," peak_m=",peak," longest=",longest," states=",states.keys())
	var ok := peak.size()==4 and longest >= 1 and peak.values().all(func(v): return v > .0001 and v < 1.0)
	var clips := 0
	for p in game.athletes:
		for id in p.motion.states:
			p.play(id)
			p.contact.sample(id, p.contact.duration(id)*.5)
			if not p.racket_center().is_finite() or p.body.state != id: ok = false
			for part in p.contact.ten.fabrics:
				if part.points.is_empty() or not part.points[0].is_finite(): ok = false
			clips += 1
	game.restart()
	for key in [KEY_1, KEY_5, KEY_4]:
		var event := InputEventKey.new()
		event.pressed = true
		event.keycode = key
		game._input(event)
		if game.athletes[0].character != {KEY_1:"GrayChan",KEY_5:"TEN_03",KEY_4:"TEN_02"}[key]: ok = false
	print("TEN clips=",clips," selection_and_physics=",ok)
	ok = ok and clips == 132
	game.free()
	quit(0 if ok else 1)
