extends SceneTree

var checks := 0
var failed := 0


func _initialize() -> void:
	test.call_deferred()


func _check(ok: bool, label: String) -> void:
	checks += 1
	if not ok:
		failed += 1
		printerr("FAIL ", label)


func test() -> void:
	# 1. ProjectSettings enforces sensor-landscape + expand aspect (full horizontal fill, zero side bars)
	var orient: int = int(ProjectSettings.get_setting("display/window/handheld/orientation", -1))
	var aspect: String = str(ProjectSettings.get_setting("display/window/stretch/aspect", ""))
	var vw: int = int(ProjectSettings.get_setting("display/window/size/viewport_width", 0))
	var vh: int = int(ProjectSettings.get_setting("display/window/size/viewport_height", 0))
	_check(orient == DisplayServer.SCREEN_SENSOR_LANDSCAPE, "project.godot sets handheld/orientation=SCREEN_SENSOR_LANDSCAPE (4), got %d" % orient)
	_check(aspect == "expand", "project.godot sets stretch/aspect=expand for full horizontal fill, got %s" % aspect)
	_check(vw == 1240 and vh == 800 and vw > vh, "base viewport is landscape 1240x800")

	var scene = load("res://scenes/main.tscn").instantiate()
	root.add_child(scene)
	var lab: Control = scene.get_node("UI/Laboratory")
	await process_frame
	await process_frame

	_check(lab.landscape_lock != null, "Laboratory attaches LandscapeLock controller")
	_check(not lab.landscape_lock.is_portrait_rotated and is_equal_approx(lab.rotation, 0.0), "landscape 1240x800 has zero rotation")
	_check(root.content_scale_aspect == Window.CONTENT_SCALE_ASPECT_EXPAND, "content_scale_aspect is EXPAND")
	_check(root.content_scale_size == Vector2i(1240, 800), "content_scale_size stays 1240x800")

	# 2. Mobile widescreen landscape (844x390, 2.16:1) expands horizontally to fill 100% width with zero rotation
	root.size = Vector2i(844, 390)
	lab.landscape_lock.apply_viewport_size(Vector2i(844, 390), true)
	await process_frame
	await process_frame
	var wide_rect: Rect2 = root.get_visible_rect()
	_check(is_equal_approx(lab.rotation, 0.0) and not lab.landscape_lock.is_portrait_rotated, "mobile widescreen 844x390 stays unrotated")
	_check(wide_rect.size.x > 1650.0 and is_equal_approx(lab.size.x, wide_rect.size.x), "mobile widescreen 844x390 expands horizontally to fill full width (%.1f vs %.1f)" % [lab.size.x, wide_rect.size.x])
	_check(not lab.fullscreen_landscape_btn.visible, "fullscreen landscape button hidden when already landscape")

	# 3. 16:9 desktop (1920x1080) expands horizontally to fill 100% width with zero side bars
	root.size = Vector2i(1920, 1080)
	lab.landscape_lock.apply_viewport_size(Vector2i(1920, 1080), true)
	await process_frame
	await process_frame
	var hd_rect: Rect2 = root.get_visible_rect()
	_check(is_equal_approx(lab.rotation, 0.0) and hd_rect.size.x > 1400.0 and is_equal_approx(lab.size.x, hd_rect.size.x), "1920x1080 fills full width (%.1f)" % lab.size.x)

	# 4. Mobile portrait (390x844) keeps ZERO rotation and still fills 100% horizontal width
	root.size = Vector2i(390, 844)
	lab.landscape_lock.apply_viewport_size(Vector2i(390, 844), true)
	await process_frame
	await process_frame
	var port_rect: Rect2 = root.get_visible_rect()
	_check(is_equal_approx(lab.rotation, 0.0) and not lab.landscape_lock.is_portrait_rotated, "portrait 390x844 does NOT rotate UI")
	_check(is_equal_approx(lab.size.x, port_rect.size.x) and port_rect.size.x >= 1239.0, "portrait 390x844 fills 100%% horizontal width without cropping (%.1f)" % lab.size.x)
	_check(lab.fullscreen_landscape_btn.visible, "portrait viewport exposes one-tap fullscreen landscape button")

	# Direct non-rotated click on weapons_tab works cleanly
	var wtab: Button = lab.weapons_tab
	var win_pt: Vector2 = (root.get_screen_transform() * wtab.get_global_transform_with_canvas()) * (wtab.size * 0.5)
	var ev_down := InputEventMouseButton.new()
	ev_down.button_index = MOUSE_BUTTON_LEFT
	ev_down.pressed = true
	ev_down.position = win_pt
	ev_down.global_position = win_pt
	root.push_input(ev_down)
	var ev_up := InputEventMouseButton.new()
	ev_up.button_index = MOUSE_BUTTON_LEFT
	ev_up.pressed = false
	ev_up.position = win_pt
	ev_up.global_position = win_pt
	root.push_input(ev_up)
	await process_frame
	_check(lab.weapons.visible, "unrotated click on weapons_tab in 390x844 opens Weapon Showcase")

	print("Landscape full-width checks: %d; failures: %d" % [checks, failed])
	quit(1 if failed else 0)
