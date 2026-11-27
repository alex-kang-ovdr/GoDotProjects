extends Node

## Touch-Drag & Kinetic Flick Scrolling Controller ("스크롤바 대신 터치 드래그·플릭 스크롤").
## Hides native scrollbars and drives ItemList, RichTextLabel, ScrollContainer, and Tree
## via natural touch/pointer drag + inertial flick momentum with tap-vs-drag disambiguation.

const DRAG_THRESHOLD := 8.0
const CATCH_SPEED := 180.0
const FLICK_MIN_SPEED := 45.0
const FLICK_MAX_SPEED := 3600.0
const FLICK_BOOST := 1.08
const DECEL_RATE := 4.6
const STOP_SPEED := 14.0
const SAMPLE_WINDOW := 0.10

var target: Control = null
var velocity_y := 0.0

var _pressed := false
var _dragging := false
var _was_flicking := false
var _press_pos := Vector2.ZERO
var _last_pos := Vector2.ZERO
var _press_item_idx := -1
var _active_touch_idx := -1
var _touch_guard := 0.0
var _clock := 0.0
var _samples: Array[Dictionary] = []


static func attach(control: Control) -> Node:
	if control == null:
		return null
	for child in control.get_children():
		if child.has_meta("_kinetic_scroll"):
			return child
	var script_res := preload("res://ui/kinetic_scroll.gd")
	var sc: Node = script_res.new()
	sc.set_meta("_kinetic_scroll", true)
	sc.target = control
	control.add_child(sc)
	sc.setup_target()
	return sc


func setup_target() -> void:
	if target == null:
		return
	_hide_scrollbars()
	if target is RichTextLabel:
		var rtl: RichTextLabel = target as RichTextLabel
		rtl.selection_enabled = false
		rtl.scroll_active = true
	if target is ScrollContainer:
		var scr: ScrollContainer = target as ScrollContainer
		scr.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_SHOW_NEVER
		scr.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_SHOW_NEVER


func _hide_scrollbars() -> void:
	var empty := StyleBoxEmpty.new()
	var bars: Array[ScrollBar] = []
	var vb := _get_vbar()
	if vb != null:
		bars.append(vb)
	var hb := _get_hbar()
	if hb != null:
		bars.append(hb)
	for bar in bars:
		for st_name in ["scroll", "scroll_focus", "grabber", "grabber_highlight", "grabber_pressed"]:
			bar.add_theme_stylebox_override(st_name, empty)
		bar.custom_minimum_size = Vector2.ZERO
		bar.modulate = Color(1.0, 1.0, 1.0, 0.0)
		bar.mouse_filter = Control.MOUSE_FILTER_IGNORE


func _get_vbar() -> VScrollBar:
	if target == null:
		return null
	if target.has_method("get_v_scroll_bar"):
		return target.call("get_v_scroll_bar") as VScrollBar
	return null


func _get_hbar() -> HScrollBar:
	if target == null:
		return null
	if target.has_method("get_h_scroll_bar"):
		return target.call("get_h_scroll_bar") as HScrollBar
	return null


func _to_local(viewport_pos: Vector2) -> Vector2:
	return target.get_global_transform_with_canvas().affine_inverse() * viewport_pos


func _contains_local(local_pos: Vector2) -> bool:
	return Rect2(Vector2.ZERO, target.size).has_point(local_pos)


func _scroll_by(delta_px: float) -> bool:
	var vb := _get_vbar()
	if vb == null:
		return false
	var max_scroll: float = maxf(vb.min_value, vb.max_value - vb.page)
	if max_scroll <= vb.min_value + 0.01:
		return false
	var before: float = vb.value
	var next_val: float = clampf(before + delta_px, vb.min_value, max_scroll)
	vb.value = next_val
	return absf(next_val - before) > 0.01


func _begin_press(local_pos: Vector2) -> void:
	_pressed = true
	_dragging = false
	_was_flicking = absf(velocity_y) > CATCH_SPEED
	velocity_y = 0.0
	_press_pos = local_pos
	_last_pos = local_pos
	_samples.clear()
	_press_item_idx = -1
	if target is ItemList:
		var il: ItemList = target as ItemList
		_press_item_idx = il.get_item_at_position(local_pos, true)


func _move_drag(local_pos: Vector2) -> void:
	if not _pressed:
		return
	if not _dragging and local_pos.distance_to(_press_pos) >= DRAG_THRESHOLD:
		_dragging = true
	if _dragging:
		var dy: float = local_pos.y - _last_pos.y
		if absf(dy) > 0.001:
			_scroll_by(-dy)
			_samples.append({"t": _clock, "dy": dy})
			_prune_samples()
	_last_pos = local_pos


func _end_press() -> void:
	if not _pressed:
		return
	_pressed = false
	if _dragging:
		_dragging = false
		_prune_samples()
		if not _samples.is_empty():
			var total_dy := 0.0
			var oldest_t: float = float(_samples[0].t)
			for s in _samples:
				total_dy += float(s.dy)
			var span: float = maxf(0.016, _clock - oldest_t)
			var v: float = -total_dy / span
			if absf(v) >= FLICK_MIN_SPEED:
				velocity_y = clampf(v * FLICK_BOOST, -FLICK_MAX_SPEED, FLICK_MAX_SPEED)
		_samples.clear()
	else:
		if not _was_flicking and target is ItemList and _press_item_idx >= 0:
			var il: ItemList = target as ItemList
			if _press_item_idx < il.item_count:
				il.select(_press_item_idx)
				il.item_selected.emit(_press_item_idx)
	_was_flicking = false
	_press_item_idx = -1


func _prune_samples() -> void:
	var cutoff: float = _clock - SAMPLE_WINDOW
	while not _samples.is_empty() and float(_samples[0].t) < cutoff:
		_samples.pop_front()


func _input(event: InputEvent) -> void:
	if target == null or not target.is_visible_in_tree():
		if _pressed:
			_pressed = false
			_dragging = false
			_active_touch_idx = -1
		return

	# 1. Native Touch (Mobile / Touchscreens)
	if event is InputEventScreenTouch:
		var te: InputEventScreenTouch = event as InputEventScreenTouch
		var lp := _to_local(te.position)
		if te.pressed:
			if _active_touch_idx < 0 and _contains_local(lp):
				_active_touch_idx = te.index
				_touch_guard = 0.25
				_begin_press(lp)
				get_viewport().set_input_as_handled()
		elif te.index == _active_touch_idx:
			_active_touch_idx = -1
			_touch_guard = 0.25
			_end_press()
			get_viewport().set_input_as_handled()
		return

	if event is InputEventScreenDrag:
		var de: InputEventScreenDrag = event as InputEventScreenDrag
		if de.index == _active_touch_idx and _pressed:
			_touch_guard = 0.25
			_move_drag(_to_local(de.position))
			if _dragging:
				get_viewport().set_input_as_handled()
		return

	# Ignore touch-emulated mouse events so mobile gestures never double-scroll.
	if _active_touch_idx >= 0 or _touch_guard > 0.0 or event.device == InputEvent.DEVICE_ID_EMULATION:
		return

	# 2. Mouse Drag & Flick (Desktop / Trackpad / Web)
	if event is InputEventMouseButton:
		var mb: InputEventMouseButton = event as InputEventMouseButton
		if mb.button_index != MOUSE_BUTTON_LEFT:
			return
		var lp := _to_local(mb.position)
		if mb.pressed:
			if _contains_local(lp):
				_begin_press(lp)
				get_viewport().set_input_as_handled()
		elif _pressed:
			_end_press()
			get_viewport().set_input_as_handled()
		return

	if event is InputEventMouseMotion:
		if _pressed:
			var mm: InputEventMouseMotion = event as InputEventMouseMotion
			_move_drag(_to_local(mm.position))
			if _dragging:
				get_viewport().set_input_as_handled()


func _process(delta: float) -> void:
	_clock += delta
	if _touch_guard > 0.0:
		_touch_guard = maxf(0.0, _touch_guard - delta)
	if target == null or not target.is_visible_in_tree():
		velocity_y = 0.0
		return
	if not _pressed and absf(velocity_y) > 0.0:
		var moved := _scroll_by(velocity_y * delta)
		velocity_y *= exp(-DECEL_RATE * delta)
		if not moved or absf(velocity_y) < STOP_SPEED:
			velocity_y = 0.0
