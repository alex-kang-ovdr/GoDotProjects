extends SceneTree

func _initialize():
	run.call_deferred()

func run():
	var game = load("res://scenes/main.tscn").instantiate()
	root.add_child(game)
	game.cpu.seed = 18047
	var p = game.athletes[0]
	var count := 0
	if game.phase != "READY" or not p.contact:
		push_error("Import Contact66 before running the motion test")
		quit(1)
		return
	for key in [KEY_2, KEY_3, KEY_1]:
		var event := InputEventKey.new()
		event.keycode = key
		event.pressed = true
		game._input(event)
		for id in p.motion.states:
			p.play(id)
			var clip: Dictionary = p.motion.states[id]
			if p.body.state != id or not is_equal_approx(p.contact.duration(id),clip.duration):
				push_error("Clip mismatch: " + id)
				quit(1)
				return
			p.contact.sample(id,clip.duration * .5)
			if not p.racket_center().is_finite() or not p.hand_position().is_finite():
				quit(1)
				return
			count += 1
	game.restart()
	var longest := 0
	var swings := {}
	for i in 1400:
		if game.can_strike() and not game.queued and not game.held:
			game.press(true)
			game.charge = 36
			game.press(false)
		game.advance_tick()
		longest = maxi(longest,game.rally)
		if game.phase == "FLIGHT": swings[game.swing] = true
	game.highlight.start(game)
	var replay: bool = game.highlight.index == 0
	game.highlight.stop(game)
	print("CONTACT66 clips=",count," rally=",longest," swings=",swings.keys()," replay=",replay)
	game.free()
	quit(0 if count == 198 and longest >= 3 and replay else 1)
