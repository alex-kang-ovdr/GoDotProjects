extends SceneTree

const KineticScroll := preload("res://ui/kinetic_scroll.gd")

var checks := 0
var failed := 0


func _initialize() -> void:
	test.call_deferred()


func _check(ok: bool, label: String) -> void:
	checks += 1
	if not ok:
		failed += 1
		printerr("FAIL ", label)


func _find_scroller(ctrl: Control) -> Node:
	for child in ctrl.get_children():
		if child.has_meta("_kinetic_scroll"):
			return child
	return null


func _win_pt(ctrl: Control, local_pos: Vector2) -> Vector2:
	return (root.get_screen_transform() * ctrl.get_global_transform_with_canvas()) * local_pos


func test() -> void:
	root.size = Vector2i(1240, 800)
	var scene = load("res://scenes/main.tscn").instantiate()
	root.add_child(scene)
	var lab: Control = scene.get_node("UI/Laboratory")
	await process_frame
	await process_frame

	# 1. Verify KineticScroll attached & native scrollbars hidden on all scrollable controls
	var pl: ItemList = lab.shipyard.parts_list
	var wl: ItemList = lab.weapons.weapon_list
	var cl: ItemList = lab.library.listing
	var cd: RichTextLabel = lab.library.detail
	var pl_sc := _find_scroller(pl)
	var wl_sc := _find_scroller(wl)
	var cl_sc := _find_scroller(cl)
	var cd_sc := _find_scroller(cd)
	_check(pl_sc != null and wl_sc != null and cl_sc != null and cd_sc != null, "KineticScroll attached to parts_list, weapon_list, catalog listing, and catalog detail")

	for ctrl in [pl, wl, cl, cd]:
		var vb: VScrollBar = ctrl.get_v_scroll_bar()
		_check(is_equal_approx(vb.modulate.a, 0.0) and vb.mouse_filter == Control.MOUSE_FILTER_IGNORE, "scrollbar hidden & non-blocking on %s" % ctrl.get_class())

	# 2. Switch Shipyard palette to full 90+ parts list so plenty of scroll range exists
	lab.shipyard.selection.select(1)
	lab.shipyard._populate()
	await process_frame
	var pl_vb: VScrollBar = pl.get_v_scroll_bar()
	pl_vb.value = 0.0
	var initial_part_id: String = lab.shipyard.selected_id
	_check(pl_vb.max_value > pl_vb.page + 200.0, "parts_list has deep vertical scroll range (max=%.0f page=%.0f)" % [pl_vb.max_value, pl_vb.page])

	# 3. Touch drag + flick upward on parts_list scrolls smoothly WITHOUT accidentally selecting item
	var start_local := Vector2(pl.size.x * 0.5, pl.size.y * 0.78)
	var te_down := InputEventScreenTouch.new()
	te_down.index = 0
	te_down.pressed = true
	te_down.position = _win_pt(pl, start_local)
	root.push_input(te_down)
	for step_i in range(1, 7):
		pl_sc._process(0.016)
		var te_drag := InputEventScreenDrag.new()
		te_drag.index = 0
		te_drag.position = _win_pt(pl, start_local - Vector2(0.0, 26.0 * step_i))
		root.push_input(te_drag)
	var after_drag_val: float = pl_vb.value
	_check(after_drag_val > 90.0, "touch drag upward scrolls parts_list down (value=%.1f)" % after_drag_val)
	_check(lab.shipyard.selected_id == initial_part_id, "touch drag does not accidentally change selected part")

	# Release -> triggers inertial flick momentum
	var te_up := InputEventScreenTouch.new()
	te_up.index = 0
	te_up.pressed = false
	te_up.position = _win_pt(pl, start_local - Vector2(0.0, 156.0))
	root.push_input(te_up)
	_check(float(pl_sc.velocity_y) > 300.0, "fast touch flick imparts positive inertial scroll velocity (vel=%.1f)" % float(pl_sc.velocity_y))
	for _f in 20:
		pl_sc._process(1.0 / 60.0)
	var after_flick_val: float = pl_vb.value
	_check(after_flick_val > after_drag_val + 80.0, "flick momentum continues coasting smoothly (%.1f -> %.1f)" % [after_drag_val, after_flick_val])

	# 4. Tap-to-catch stops fast flick WITHOUT changing selected item
	pl_sc.velocity_y = 900.0
	var catch_pos := _win_pt(pl, Vector2(pl.size.x * 0.5, 44.0))
	var catch_down := InputEventScreenTouch.new()
	catch_down.index = 0
	catch_down.pressed = true
	catch_down.position = catch_pos
	root.push_input(catch_down)
	var catch_up := InputEventScreenTouch.new()
	catch_up.index = 0
	catch_up.pressed = false
	catch_up.position = catch_pos
	root.push_input(catch_up)
	_check(is_equal_approx(float(pl_sc.velocity_y), 0.0) and lab.shipyard.selected_id == initial_part_id, "tapping during fast flick halts scroll without accidental selection")

	# 5. Clean tap on stationary list accurately selects the tapped item
	pl_vb.value = 0.0
	for _w in 20:
		pl_sc._process(0.02) # clear touch guard
	var tap_local := Vector2(pl.size.x * 0.5, 90.0)
	var expected_idx: int = pl.get_item_at_position(tap_local, true)
	var mb_down := InputEventMouseButton.new()
	mb_down.button_index = MOUSE_BUTTON_LEFT
	mb_down.pressed = true
	mb_down.position = _win_pt(pl, tap_local)
	root.push_input(mb_down)
	var mb_up := InputEventMouseButton.new()
	mb_up.button_index = MOUSE_BUTTON_LEFT
	mb_up.pressed = false
	mb_up.position = _win_pt(pl, tap_local)
	root.push_input(mb_up)
	await process_frame
	var sel_items: PackedInt32Array = pl.get_selected_items()
	_check(expected_idx >= 0 and not sel_items.is_empty() and int(sel_items[0]) == expected_idx, "clean click/tap selects tapped item index %d" % expected_idx)

	# 6. Mouse drag & flick works on Catalog RichTextLabel detail pane (select an overflowing entry)
	lab.catalog_tab.pressed.emit()
	await process_frame
	await process_frame
	var cd_vb: VScrollBar = cd.get_v_scroll_bar()
	var picked_long := false
	for idx_c in mini(lab.library.visible_rows.size(), 40):
		lab.library.listing.select(idx_c)
		lab.library._select(idx_c)
		await process_frame
		if cd_vb.max_value > cd_vb.page + 120.0:
			picked_long = true
			break
	if not picked_long:
		lab.library.kind.select(3) # DLL methods (long IL call lists)
		lab.library._change_kind(3)
		await process_frame
		for idx_m in mini(lab.library.visible_rows.size(), 40):
			lab.library.listing.select(idx_m)
			lab.library._select(idx_m)
			await process_frame
			if cd_vb.max_value > cd_vb.page + 120.0:
				picked_long = true
				break
	_check(picked_long, "found overflowing Catalog detail entry for drag-scroll test (max=%.0f page=%.0f)" % [cd_vb.max_value, cd_vb.page])
	cd_vb.value = 0.0
	var cd_start := Vector2(cd.size.x * 0.5, cd.size.y * 0.75)
	var m_down := InputEventMouseButton.new()
	m_down.button_index = MOUSE_BUTTON_LEFT
	m_down.pressed = true
	m_down.position = _win_pt(cd, cd_start)
	root.push_input(m_down)
	for step_j in range(1, 6):
		cd_sc._process(0.016)
		var m_move := InputEventMouseMotion.new()
		m_move.position = _win_pt(cd, cd_start - Vector2(0.0, 24.0 * step_j))
		root.push_input(m_move)
	var m_up := InputEventMouseButton.new()
	m_up.button_index = MOUSE_BUTTON_LEFT
	m_up.pressed = false
	m_up.position = _win_pt(cd, cd_start - Vector2(0.0, 120.0))
	root.push_input(m_up)
	for _k in 18:
		cd_sc._process(1.0 / 60.0)
	_check(cd_vb.value > 80.0, "mouse drag & flick scrolls Catalog detail RichTextLabel (value=%.1f)" % cd_vb.value)

	# 7. Flick smoothly decelerates all the way to rest
	for _r in 120:
		cd_sc._process(1.0 / 60.0)
	_check(is_equal_approx(float(cd_sc.velocity_y), 0.0), "flick momentum smoothly decelerates to rest (vel=%.2f)" % float(cd_sc.velocity_y))

	# 8. Weapon Showcase weapon_list supports touch/mouse drag & flick with zero scrollbar
	lab.weapons_tab.pressed.emit()
	await process_frame
	await process_frame
	var wl_vb: VScrollBar = wl.get_v_scroll_bar()
	wl_vb.value = 0.0
	var wl_start := Vector2(wl.size.x * 0.5, wl.size.y * 0.78)
	var wm_down := InputEventMouseButton.new()
	wm_down.button_index = MOUSE_BUTTON_LEFT
	wm_down.pressed = true
	wm_down.position = _win_pt(wl, wl_start)
	root.push_input(wm_down)
	for step_w in range(1, 6):
		wl_sc._process(0.016)
		var wm_move := InputEventMouseMotion.new()
		wm_move.position = _win_pt(wl, wl_start - Vector2(0.0, 22.0 * step_w))
		root.push_input(wm_move)
	var wm_up := InputEventMouseButton.new()
	wm_up.button_index = MOUSE_BUTTON_LEFT
	wm_up.pressed = false
	wm_up.position = _win_pt(wl, wl_start - Vector2(0.0, 110.0))
	root.push_input(wm_up)
	for _wf in 16:
		wl_sc._process(1.0 / 60.0)
	var wl_max_scroll: float = maxf(0.0, wl_vb.max_value - wl_vb.page)
	_check(wl_max_scroll > 0.0 and wl_vb.value >= minf(40.0, wl_max_scroll - 0.5), "drag & flick scrolls Weapon Showcase list (value=%.1f max=%.0f page=%.0f)" % [wl_vb.value, wl_vb.max_value, wl_vb.page])

	print("Kinetic scroll checks: %d; failures: %d" % [checks, failed])
	quit(1 if failed else 0)
