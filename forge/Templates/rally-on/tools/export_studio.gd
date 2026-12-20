extends SceneTree

# Convert Contact66 component-space rotations to Godot-MotionStudio SK_PC_ODA v1.
# The extra root lets the preview distinguish pelvis motion from world placement.
const Actor = preload("res://addons/motion_studio/contact_actor.gd")
const JOINTS = ["LowerTorso","UpperTorso02","Head",
	"LeftUpperArm","LeftLowerArm","LeftHand","RightUpperArm","RightLowerArm","RightHand",
	"LeftUpperLeg","LeftLowerLeg","LeftFoot","RightUpperLeg","RightLowerLeg","RightFoot"]
const PARENTS = [0,1,2,2,4,5,2,7,8,1,10,11,1,13,14]

func _initialize():
	var target := ProjectSettings.globalize_path("res://.local-assets/Contact66")
	var graphs: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://Maps/Contact66.json")).characters
	for character in graphs:
		var motion: Dictionary = Actor._read("rotation")[character]
		var tracks: Dictionary = Actor._read("tracks")[character]
		var bones := [{"name":"Root","parent":-1}]
		var rest := {"Root":[0,0,0]}
		for i in JOINTS.size():
			var v: Array = motion.bind[i]
			bones.append({"name":JOINTS[i],"parent":PARENTS[i]})
			rest[JOINTS[i]] = [-v[0],v[1],v[2]]
		var origin := Actor._point(motion.bind[0])
		var clips := {}
		for id in graphs[character].states:
			var frames := []
			var bytes := Marshalls.base64_to_raw(motion.frames[id])
			var xyz: Array = tracks[id].xyz
			for f in xyz.size():
				var lt := (Actor._point(xyz[f][0]) - origin) / origin.y
				var rotations := [[0,0,0,1]]
				for j in JOINTS.size():
					var q := Actor._rotation(bytes,f,j)
					rotations.append([snappedf(q.x,.00001),snappedf(q.y,.00001),snappedf(q.z,.00001),snappedf(q.w,.00001)])
				frames.append({"lt":[lt.x,lt.y,lt.z],"q":rotations})
			clips[id] = {"label":character + " / " + id,"duration":xyz.size()/Actor.FPS,"frames":frames}
		var data := {"schemaVersion":1,"skeleton":"SK_PC_ODA","bones":bones,"refPoseCm":rest,
			"refLowerTorsoZCm":origin.y*100,"refFootZCm":rest.LeftFoot[2],"clipOrder":clips.keys(),"clips":clips}
		var file := FileAccess.open(target.path_join(character + ".json"),FileAccess.WRITE)
		if not file:
			quit(1)
			return
		file.store_string(JSON.stringify(data))
		file.close()
		print("STUDIO_EXPORT ",character," ",clips.size())
	quit()
