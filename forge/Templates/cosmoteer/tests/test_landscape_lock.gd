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
	# 1. ProjectSettings enforces sensor-landscape orientation and landscape base viewport
	var orient: int = int(ProjectSettings.get_setting("display/window/handheld/orientation", -1))
	var vw: int = int(ProjectSettings.get_setting("display/window/size/viewport_width", 0))
	var vh: int = int(ProjectSettings.get_setting("display/window/size/viewport_height", 0))
	_check(orient == DisplayServer.SCREEN_SENSOR_LANDSCAPE, "project.godot sets handheld/orientation=SCREEN_SENSOR_LANDSCAPE (4), got %d" % orient)
	_check(vw == 1240 and vh == 800 and vw > vh, "base viewport is landscape 1240x800")

	var scene = load("res://scenes/main.tscn").instantiate()
	root.add_child(scene)
	var lab: Control = scene.get_node("UI/Laboratory")
	await process_frame
	await process_frame

	_check(lab.landscape_lock != null, "Laboratory attaches LandscapeLock controller")
	_check(not lab.landscape_lock.is_portrait_rotated, "landscape 1240x800 starts unrotated")
	_check(is_equal_approx(lab.rotation, 0.0), "landscape rotation is 0 rad")
	_check(root.content_scale_size == Vector2i(1240, 800), "landscape content_scale_size is 1240x800")
	_check(not lab.landscape_badge.visible and not lab.fullscreen_landscape_btn.visible, "portrait lock indicators hidden in desktop landscape")

	# 2. Switch to mobile portrait viewport (390x844) -> locks to rotated 1240x800 landscape
	root.size = Vector2i(390, 844)
	var rotated: bool = lab.landscape_lock.apply_viewport_size(Vector2i(390, 844), true)
	await process_frame
	await process_frame
	_check(rotated and lab.landscape_lock.is_portrait_rotated, "portrait 390x844 activates rotated landscape lock")
	_check(root.content_scale_size == Vector2i(800, 1240), "portrait mode switches logical canvas to 800x1240")
	_check(is_equal_approx(lab.rotation, PI * 0.5), "Laboratory rotates +90 degrees clockwise in portrait viewport")
	_check(lab.position.is_equal_approx(Vector2(800.0, 0.0)) and lab.size.is_equal_approx(Vector2(1240.0, 800.0)), "Laboratory rect maps cleanly to 1240x800 inside 800x1240")
	_check(lab.landscape_badge.visible and lab.fullscreen_landscape_btn.visible, "portrait lock shows landscape-lock badge and fullscreen button")

	# 3. Verify live pointer click works accurately through rotated transform
	var wtab: Button = lab.weapons_tab
	var xform: Transform2D = root.get_screen_transform() * wtab.get_global_transform_with_canvas()
	var win_pt: Vector2 = xform * (wtab.size * 0.5)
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
	_check(lab.weapons.visible, "clicking rotated weapons_tab in 390x844 portrait opens Weapon Showcase")

	# 4. Rotate device back to physical landscape (844x390) -> snaps cleanly back to unrotated landscape
	root.size = Vector2i(844, 390)
	var still_rot: bool = lab.landscape_lock.apply_viewport_size(Vector2i(844, 390), true)
	await process_frame
	await process_frame
	_check(not still_rot and not lab.landscape_lock.is_portrait_rotated, "physical landscape 844x390 restores unrotated landscape")
	_check(is_equal_approx(lab.rotation, 0.0) and root.content_scale_size == Vector2i(1240, 800), "unrotated landscape restores 0 rad and 1240x800 scale")
	_check(not lab.landscape_badge.visible and not lab.fullscreen_landscape_btn.visible, "portrait indicators hide once device is physically landscape")

	print("Landscape lock checks: %d; failures: %d" % [checks, failed])
	quit(1 if failed else 0)
