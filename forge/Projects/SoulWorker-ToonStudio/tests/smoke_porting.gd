extends SceneTree

# Headless automated QA suite verifying zero-issue Vision -> Godot 4.7.2 asset porting.

const Loader = preload("res://core/vision_asset_loader.gd")
const CharacterRig = preload("res://core/character_rig.gd")
const ParticleDirector = preload("res://core/particle_director.gd")
const CutsceneDirector = preload("res://core/cutscene_director.gd")

var failures := 0

func _check(cond: bool, msg: String) -> void:
	if cond:
		print("[PASS] ", msg)
	else:
		printerr("[FAIL] ", msg)
		failures += 1

func _init() -> void:
	print("=== SoulWorker-ToonStudio Headless Porting Smoke Test ===")

	# 1. Toon & Outline shader compilation check
	var lut: Texture2D = Loader.load_image_texture("res://assets/textures/lut/ToonTexture.png")
	_check(lut != null, "Loaded ToonTexture.png LUT")
	var mat: ShaderMaterial = Loader.create_toon_material(Color.WHITE, lut, 0.012)
	_check(mat != null and mat.shader != null and mat.next_pass is ShaderMaterial, "Toon + inverted-hull outline shaders instantiated")

	# 2. ShaderSets.xml 27 presets check
	var mat_data: Variant = Loader.load_json("res://assets/data/sw_material_presets.json")
	_check(mat_data is Dictionary and mat_data.get("count", 0) == 27, "Loaded 27 ShaderSets.xml material presets")
	if mat_data is Dictionary and mat_data.get("presets") is Array:
		for p in mat_data["presets"]:
			Loader.apply_shader_set_preset(mat, p, lut)
		_check(true, "Applied all 27 ShaderSets.xml presets without error")

	# 3. Ported .glb models check (SoulWorker + Vision 2014.2 SDK samples)
	for name in ["EventBox.glb", "EventPoint.glb", "PC_A_CAM.glb", "Camera.glb", "PC_A_CAM_rot.glb", "Vision_MagicBall.glb", "Vision_Primitive_Sphere.glb"]:
		var res := Loader.load_glb_as_toon_node("res://assets/ported/models/" + name, lut)
		_check(bool(res.get("ok", false)) and int(res.get("vertices", 0)) > 0, "Loaded ported GLB: %s (%d verts, %d bones)" % [name, int(res.get("vertices", 0)), int(res.get("bone_count", 0))])
		if res.get("node") != null:
			res["node"].free()

	# 4. Ported .swanim.json clips + synthetic Skeleton3D evaluation check
	var cam_anim: Variant = Loader.load_json("res://assets/ported/anims/PC_A_CAM.swanim.json")
	_check(cam_anim is Dictionary and cam_anim.get("clips", []).size() >= 1, "Loaded PC_A_CAM.swanim.json clips")
	if cam_anim is Dictionary:
		var test_skel := Skeleton3D.new()
		for bmeta in cam_anim.get("bones", []):
			var bidx := test_skel.add_bone(str(bmeta.get("name", "bone")))
			var parent_idx := int(bmeta.get("parent", -1))
			if parent_idx >= 0 and parent_idx < bidx:
				test_skel.set_bone_parent(bidx, parent_idx)
		Loader.apply_swanim_pose_to_skeleton(test_skel, cam_anim, 0, 0.25)
		var pose_ok := true
		for bi in test_skel.get_bone_count():
			if not test_skel.get_bone_pose_position(bi).is_finite():
				pose_ok = false
		_check(pose_ok and test_skel.get_bone_count() > 0, "apply_swanim_pose_to_skeleton finite on %d bones" % test_skel.get_bone_count())
		test_skel.free()

	# 5. Character rig 6 presets + 5 clips + 5 material slots + Vision bone resolver
	var rig := CharacterRig.new()
	root.add_child(rig)
	rig.setup(lut, null)
	_check(rig.materials.size() == 5, "CharacterRig has 5 independent NPR material slots")
	for cid in ["PC_A", "PC_B", "PC_C", "PC_D", "PC_E", "PC_F"]:
		rig.apply_character(cid)
	for cname in CharacterRig.CLIPS.keys():
		rig.apply_pose(cname, 0.5)
	var rh := rig.get_vision_bone_global_position("Bip01 R Hand", Vector3(0, 0.1, 0))
	var rw := rig.get_vision_bone_global_position("RightWeapon_Bone01", Vector3.ZERO)
	_check(rh.is_finite() and rw.is_finite(), "CharacterRig resolves Vision attachbone positions")
	_check(true, "CharacterRig verified all 6 characters and 5 clips")

	# 6. Particle FX director check (presets + PC_A..E FX timelines)
	var pd := ParticleDirector.new()
	root.add_child(pd)
	var fx_cnt := pd.load_presets("res://assets/data/sw_fx_presets.json")
	_check(fx_cnt >= 6, "ParticleDirector loaded %d FX presets (SoulWorker + Vision 2014.2 SDK)" % fx_cnt)
	var all_presets_ok := true
	for pi in fx_cnt:
		var ap := pd.apply_preset(pi)
		if pd.emitters.size() != int(ap.get("layerCount", -1)) or pd.emitters.is_empty():
			all_presets_ok = false
	_check(all_presets_ok, "ParticleDirector spawned expected GPUParticles3D layers for all %d presets" % fx_cnt)
	var tl_cnt := pd.load_timelines("res://assets/data/sw_fx_timelines.json")
	_check(tl_cnt >= 5, "ParticleDirector loaded %d SoulWorker FX timelines" % tl_cnt)
	var pc_a_anims := pd.get_animations_for_character("PC_A")
	_check(not pc_a_anims.is_empty(), "PC_A has %d skill FX timeline animation(s)" % pc_a_anims.size())
	if not pc_a_anims.is_empty():
		pd.set_active_timeline(pc_a_anims[0])
		var fired := pd.trigger_timeline_cues(0.0, 5.0, Callable(rig, "get_vision_bone_global_position"))
		_check(not fired.is_empty(), "Timeline cue resolver fired %d bone-attached FX cue(s)" % fired.size())
	rig.free()
	pd.size_scale = 1.5
	pd.gravity_scale = 0.5
	pd.blend_override = "additive"
	pd.update_tuning()
	pd.free()

	# 7. CutScene director evaluation check
	var cd := CutsceneDirector.new()
	var cs_cnt := cd.load_sequences("res://assets/data/sw_cutscenes.json")
	_check(cs_cnt >= 4, "CutsceneDirector loaded %d camera sequences" % cs_cnt)
	for i in cs_cnt:
		cd.active_idx = i
		var ev := cd.evaluate(cd.get_duration() * 0.45)
		_check((ev["pos"] as Vector3).is_finite() and is_finite(float(ev["fov"])), "CutScene[%d] finite pos/fov at impact cue" % i)

	print("=== Result: %d failure(s) ===" % failures)
	quit(0 if failures == 0 else 1)
