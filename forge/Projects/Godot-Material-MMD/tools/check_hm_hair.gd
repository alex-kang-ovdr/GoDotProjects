extends SceneTree
## Run with --script res://tools/check_hm_hair.gd -- <output folder>.
func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var out := args[0] if args.size() else ProjectSettings.globalize_path("user://hm_review")
	DirAccess.make_dir_recursive_absolute(out)
	var viewer = load("res://scenes/mmd_studio_viewer.tscn").instantiate()
	root.add_child(viewer)
	await process_frame
	var idx := -1
	for i in viewer._characters.size():
		if viewer._characters[i].slug == "kiana_hof":
			idx = i
	if idx < 0:
		push_error("Kiana HoF missing")
		quit(1)
		return
	viewer._load_character(idx)
	await process_frame
	var count := 0
	var center := Vector3.ZERO
	for slot in viewer._binder._slots:
		if slot.get("hair_hm_map") != null:
			count += 1
			center = slot.instance.global_transform * slot.instance.mesh.get_aabb().get_center()
			print("CENTER ",center," ",viewer._pelvis_pivot_godot)
			print("HM_SLOT ", slot.instance.name, " ", slot.index)
	if count != 1 or not viewer._binder.has_hair_hm():
		push_error("Expected exactly one mapped hair surface")
		quit(1)
		return
	viewer._sub_vp.size = Vector2i(1024,1024)
	viewer._camera.fov = 22.0
	var focus := Vector3(center.x,1.512798,center.z)
	var lit: Image
	for i in 13:
		var angle := deg_to_rad(float(i-6)*4.0)
		viewer._camera.global_transform = Transform3D(Basis(Vector3.UP, angle), focus+Vector3(sin(angle),0,cos(angle))*1.75)
		if is_instance_valid(viewer._toon_pipeline):
			viewer._toon_pipeline.sync_camera(viewer._camera, viewer._sub_vp.size)
		for mode in ([0,1,2,3,4] if i == 6 else [0,4]):
			if mode == 4:
				viewer._binder.apply_cartoon_guide_params({"hair_gloss_enabled":true,"hair_gloss_mode":2,"hair_gloss_strength":0.0})
			else:
				viewer._hair_mode.select(mode)
				viewer._hair_mode.item_selected.emit(mode)
				viewer._binder.apply_cartoon_guide_params({"hair_gloss_strength":0.65})
			for tick in 3:
				await process_frame
			await RenderingServer.frame_post_draw
			var frame: Image = viewer._sub_vp.get_texture().get_image()
			if mode == 0:
				lit = frame
			elif mode == 4:
				var changed := 0
				for y in range(200, 660, 2):
					for x in range(255, 769, 2):
						var delta := lit.get_pixel(x,y) - frame.get_pixel(x,y)
						if maxf(delta.r, maxf(delta.g,delta.b)) > 5.0 / 255.0:
							changed += 1
				if changed < 20:
					push_error("Missing hair band at orbit index %d" % i)
					quit(1)
					return
				print("HM_ORBIT ", i, " sampled pixels ", changed)
			if frame.save_png(out.path_join("orbit_%02d_%s.png" % [i,["on","original","ellipsoid","uv","off"][mode]])) != OK:
				quit(1)
				return
	viewer._hair_mode.select(0)
	viewer._load_character(0 if idx != 0 else 1)
	if viewer._binder.has_hair_hm() or viewer._binder.hair_gloss_enabled:
		push_error("HM leaked across model switch")
		quit(1)
		return
	viewer._load_character(idx)
	if not viewer._binder.has_hair_hm() or not viewer._binder.hair_gloss_enabled:
		quit(1)
		return
	print("HM_MMD_OK ",out)
	quit()
