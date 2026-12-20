extends SceneTree

# Identical clip/time input on each platform, independent of frame pacing and RNG.
func _initialize():
	run.call_deferred()

func run():
	var actor = load("res://addons/motion_studio/contact_actor.gd").new()
	root.add_child(actor)
	for id in ["TEN_02","TEN_03"]:
		actor.setup(id)
		if not actor.ten:
			quit(1)
			return
		for clip in ["Serve","DiveRight","Forehand"]:
			for frame in 60:
				actor.sample(clip,frame/60.0,frame>0)
				for part in actor.ten.fabrics:
					if part.cloth.solver.get_class() != "EzClothTen":
						quit(1)
						return
					var data := Marshalls.raw_to_base64(part.cloth.points.to_byte_array())
					print("POSE ",part.name," ",clip," ",frame," ",data)
	actor.free()
	print("TEN_PARITY_END")
	quit()
