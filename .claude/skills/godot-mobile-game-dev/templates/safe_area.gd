class_name MobileSafeArea
extends RefCounted
## Godot 4 모바일 가로/세로 HUD 안전 여백 계산기 (이중 차감 방지, 순수 함수).
## full_rect / device_safe_rect / stage_rect 는 동일한 화면 좌표계(px)로 전달한다.

static func compute_fit_scale(stage_size: Vector2, design_size := Vector2(1280.0, 720.0)) -> float:
	if stage_size.x <= 0.0 or stage_size.y <= 0.0:
		return 0.0
	if design_size.x <= 0.0 or design_size.y <= 0.0:
		return 0.0
	return minf(stage_size.x / design_size.x, stage_size.y / design_size.y)


static func compute_margins(
	full_rect: Rect2,
	device_safe_rect: Rect2,
	stage_rect: Rect2,
	ui_scale: float,
	base_margins: Dictionary,
	gaps: Dictionary
) -> Dictionary:
	if ui_scale <= 0.0 or full_rect.size.x <= 0.0 or full_rect.size.y <= 0.0:
		return {}
	if stage_rect.size.x <= 0.0 or stage_rect.size.y <= 0.0:
		return {}
	var safe := device_safe_rect if (device_safe_rect.size.x > 0.0 and device_safe_rect.size.y > 0.0) else stage_rect
	var s_insets := _rect_insets(full_rect, stage_rect)
	var d_insets := _rect_insets(full_rect, safe)
	var out := {}
	for side in ["left", "right", "top", "bottom"]:
		var base: float = float(base_margins.get(side, 0.0))
		if not gaps.has(side) or gaps[side] == null:
			out[side] = base
			continue
		var edge := maxf(d_insets[side], s_insets[side])
		if edge <= 0.0:
			out[side] = base
			continue
		var required := ceilf((edge - s_insets[side]) / ui_scale + float(gaps[side]) - 1e-6)
		out[side] = maxf(base, required)
	return out


static func from_display_server(
	stage_rect: Rect2,
	ui_scale: float,
	base_margins: Dictionary,
	gaps: Dictionary
) -> Dictionary:
	var win_size := Vector2(DisplayServer.window_get_size())
	var full_rect := Rect2(Vector2.ZERO, win_size)
	var safe_i := DisplayServer.get_display_safe_area()
	var device_rect := Rect2(Vector2(safe_i.position), Vector2(safe_i.size))
	return compute_margins(full_rect, device_rect, stage_rect, ui_scale, base_margins, gaps)


static func _rect_insets(outer: Rect2, inner: Rect2) -> Dictionary:
	return {
		"left": maxf(0.0, inner.position.x - outer.position.x),
		"right": maxf(0.0, (outer.position.x + outer.size.x) - (inner.position.x + inner.size.x)),
		"top": maxf(0.0, inner.position.y - outer.position.y),
		"bottom": maxf(0.0, (outer.position.y + outer.size.y) - (inner.position.y + inner.size.y)),
	}
