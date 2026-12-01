class_name BuildMode
extends Node2D

const BalanceData = preload("res://scripts/balance.gd")
const BackgroundScript = preload("res://scripts/background.gd")
const ShipBodyScript = preload("res://scripts/ship_body.gd")
const ModeSwitcherScript = preload("res://scripts/mode_switcher.gd")
const CosmoteerAssetsScript = preload("res://scripts/cosmoteer_assets.gd")
const PartCatalogScript = preload("res://scripts/part_catalog.gd")
const BlueprintLibraryScript = preload("res://scripts/blueprint_library.gd")
const FlickScrollScript = preload("res://scripts/flick_scroll_container.gd")
const UiTheme = preload("res://scripts/ui_scale_theme.gd")
const TouchPinchScript = preload("res://scripts/touch_pinch_helper.gd")

const MAX_UNDO_HISTORY := 60

const VIEW_MODES := [
	{"id": "interior", "label": "내부", "short": "내부", "title": "기본 빌드", "color": Color("6ef2ff")},
	{"id": "exterior", "label": "외장", "short": "외장", "title": "외장 지붕", "color": Color("c8d8ec")},
	{"id": "crew_walk", "label": "크루이동", "short": "크루", "title": "크루 이동 영역", "color": Color("48f5a8")},
	{"id": "power", "label": "전력망", "short": "전력", "title": "전력망 (승조원 숨김)", "color": Color("ffd466")},
	{"id": "cooling", "label": "온도제어", "short": "온도", "title": "온도제어", "color": Color("ff7848")},
]

const MOCKUP_CATEGORIES := [
	{"id": "defense", "label": "구조", "icon": "cat_structure"},
	{"id": "weapon", "label": "무기", "icon": "cat_weapon"},
	{"id": "power", "label": "동력", "icon": "cat_power"},
	{"id": "flight", "label": "추진", "icon": "cat_flight"},
	{"id": "utility", "label": "설비", "icon": "cat_utility"},
]

const DEFENSE_PRIORITY_ORDER := [
	"cosmo_armor",
	"armor",
	"cosmo_armor_wedge",
	"cosmo_structure",
	"cosmo_shield_small",
	"block",
	"cosmo_armor_2x1",
	"wedge",
	"beam2",
	"shield_generator",
	"cosmo_shield_large",
	"beam3",
	"plate4",
]

const TACTICAL_PART_TITLES := {
	"cosmo_armor": "T05 장갑 격벽",
	"armor": "T03 표준 장갑판",
	"cosmo_armor_wedge": "T04 경사 쐐기 장갑",
	"wedge": "T02 경량 쐐기 장갑",
	"cosmo_structure": "T02 통풍 격벽 구조체",
	"cosmo_shield_small": "T06 팔각 방어막 코어",
	"shield_generator": "T05 방어막 생성기",
	"block": "T01 슬롯 그릴 격벽",
	"cosmo_armor_2x1": "T05 중장갑 격벽 (2x1)",
}

# ==============================================================================
# 커스텀 벡터 아이콘 & 메탈릭 슬롯 렌더러
# ==============================================================================

class VectorIcon extends Control:
	var icon_kind := "cube"
	var tint := Color("dceaf8")

	func setup(p_kind: String, p_tint: Color, min_sz: Vector2 = Vector2(20, 20)) -> VectorIcon:
		icon_kind = p_kind
		tint = p_tint
		custom_minimum_size = min_sz
		mouse_filter = Control.MOUSE_FILTER_IGNORE
		size_flags_vertical = Control.SIZE_SHRINK_CENTER
		size_flags_horizontal = Control.SIZE_SHRINK_CENTER
		return self

	func set_tint(p_tint: Color) -> void:
		if tint != p_tint:
			tint = p_tint
			queue_redraw()

	func _draw() -> void:
		var c := size * 0.5
		var r := minf(size.x, size.y) * 0.44
		match icon_kind:
			"back":
				var pts := PackedVector2Array([
					c + Vector2(r * 0.36, -r * 0.78),
					c + Vector2(-r * 0.42, 0.0),
					c + Vector2(r * 0.36, r * 0.78),
				])
				draw_polyline(pts, tint, 2.6, true)
			"gear", "cat_utility":
				var teeth := 8
				for i in teeth:
					var a := float(i) * TAU / float(teeth)
					var p0 := c + Vector2.from_angle(a) * (r * 0.58)
					var p1 := c + Vector2.from_angle(a) * (r * 0.94)
					draw_line(p0, p1, tint, 2.8, true)
				draw_arc(c, r * 0.64, 0.0, TAU, 24, tint, 2.4, true)
				draw_circle(c, r * 0.24, Color(0.05, 0.10, 0.17, 0.95))
				draw_arc(c, r * 0.26, 0.0, TAU, 16, tint, 1.8, true)
			"plus":
				draw_line(c + Vector2(-r * 0.68, 0), c + Vector2(r * 0.68, 0), tint, 2.6, true)
				draw_line(c + Vector2(0, -r * 0.68), c + Vector2(0, r * 0.68), tint, 2.6, true)
			"minus":
				draw_line(c + Vector2(-r * 0.68, 0), c + Vector2(r * 0.68, 0), tint, 2.6, true)
			"eye":
				var top_pts := PackedVector2Array()
				var bot_pts := PackedVector2Array()
				for i in 13:
					var t := float(i) / 12.0
					var x := lerpf(-r * 0.92, r * 0.92, t)
					var y := sin(t * PI) * (r * 0.56)
					top_pts.append(c + Vector2(x, -y))
					bot_pts.append(c + Vector2(x, y))
				draw_polyline(top_pts, tint, 2.0, true)
				draw_polyline(bot_pts, tint, 2.0, true)
				draw_circle(c, r * 0.28, tint)
			"stat_cube", "cat_structure":
				var dx := r * 0.78
				var dy := r * 0.45
				var top_face := PackedVector2Array([c + Vector2(0, -r * 0.90), c + Vector2(dx, -dy), c, c + Vector2(-dx, -dy)])
				var left_face := PackedVector2Array([c + Vector2(-dx, -dy), c, c + Vector2(0, r * 0.90), c + Vector2(-dx, dy)])
				var right_face := PackedVector2Array([c, c + Vector2(dx, -dy), c + Vector2(dx, dy), c + Vector2(0, r * 0.90)])
				draw_colored_polygon(top_face, tint.lightened(0.16))
				draw_colored_polygon(left_face, tint.darkened(0.10))
				draw_colored_polygon(right_face, tint.darkened(0.28))
				var seam := Color(0.05, 0.10, 0.18, 0.85)
				draw_line(c + Vector2(-dx, -dy), c, seam, 1.5, true)
				draw_line(c + Vector2(dx, -dy), c, seam, 1.5, true)
				draw_line(c, c + Vector2(0, r * 0.90), seam, 1.5, true)
			"stat_weight":
				draw_arc(c + Vector2(0, -r * 0.48), r * 0.28, PI, TAU, 14, tint, 2.0, true)
				var body := PackedVector2Array([
					c + Vector2(-r * 0.52, -r * 0.36),
					c + Vector2(r * 0.52, -r * 0.36),
					c + Vector2(r * 0.78, r * 0.78),
					c + Vector2(-r * 0.78, r * 0.78),
				])
				draw_colored_polygon(body, tint)
			"stat_coin":
				draw_circle(c, r * 0.84, tint.darkened(0.32))
				draw_arc(c, r * 0.84, 0.0, TAU, 20, tint, 2.0, true)
				var cdia := PackedVector2Array([
					c + Vector2(0, -r * 0.46),
					c + Vector2(r * 0.36, 0),
					c + Vector2(0, r * 0.46),
					c + Vector2(-r * 0.36, 0),
				])
				draw_colored_polygon(cdia, tint.lightened(0.20))
			"stat_bolt", "cat_power":
				var bolt := PackedVector2Array([
					c + Vector2(r * 0.16, -r * 0.95),
					c + Vector2(-r * 0.58, r * 0.06),
					c + Vector2(-r * 0.04, r * 0.06),
					c + Vector2(-r * 0.22, r * 0.95),
					c + Vector2(r * 0.60, -r * 0.10),
					c + Vector2(r * 0.06, -r * 0.10),
				])
				draw_colored_polygon(bolt, tint)
			"cat_weapon":
				draw_set_transform(c, -PI * 0.25)
				var shell := PackedVector2Array([
					Vector2(-r * 0.65, -r * 0.32),
					Vector2(r * 0.18, -r * 0.32),
					Vector2(r * 0.88, 0.0),
					Vector2(r * 0.18, r * 0.32),
					Vector2(-r * 0.65, r * 0.32),
				])
				draw_colored_polygon(shell, tint)
				draw_line(Vector2(-r * 0.36, -r * 0.34), Vector2(-r * 0.36, r * 0.34), Color(0.05, 0.10, 0.18, 0.9), 2.0)
				draw_set_transform(Vector2.ZERO, 0.0)
			"cat_flight":
				draw_set_transform(c, -PI * 0.25)
				var fuselage := PackedVector2Array([
					Vector2(-r * 0.55, -r * 0.30),
					Vector2(r * 0.25, -r * 0.30),
					Vector2(r * 0.92, 0.0),
					Vector2(r * 0.25, r * 0.30),
					Vector2(-r * 0.55, r * 0.30),
				])
				draw_colored_polygon(fuselage, tint)
				var fin_top := PackedVector2Array([Vector2(-r * 0.20, -r * 0.30), Vector2(-r * 0.68, -r * 0.72), Vector2(-r * 0.55, -r * 0.30)])
				var fin_bot := PackedVector2Array([Vector2(-r * 0.20, r * 0.30), Vector2(-r * 0.68, r * 0.72), Vector2(-r * 0.55, r * 0.30)])
				draw_colored_polygon(fin_top, tint.darkened(0.15))
				draw_colored_polygon(fin_bot, tint.darkened(0.15))
				draw_circle(Vector2(r * 0.08, 0.0), r * 0.14, Color(0.06, 0.12, 0.20, 0.92))
				draw_set_transform(Vector2.ZERO, 0.0)
			"act_undo":
				draw_arc(c + Vector2(0, r * 0.18), r * 0.56, -PI * 0.85, PI * 0.35, 16, tint, 2.2, true)
				var tip := c + Vector2(-r * 0.52, -r * 0.10)
				draw_line(tip, tip + Vector2(r * 0.42, -r * 0.30), tint, 2.2, true)
				draw_line(tip, tip + Vector2(r * 0.36, r * 0.34), tint, 2.2, true)
			"act_redo":
				draw_arc(c + Vector2(0, r * 0.18), r * 0.56, PI * 0.65, TAU + PI * 0.15, 16, tint, 2.2, true)
				var tip := c + Vector2(r * 0.52, -r * 0.10)
				draw_line(tip, tip + Vector2(-r * 0.42, -r * 0.30), tint, 2.2, true)
				draw_line(tip, tip + Vector2(-r * 0.36, r * 0.34), tint, 2.2, true)
			"act_sym":
				for sy in [-r * 0.75, -r * 0.22, r * 0.30]:
					draw_line(c + Vector2(0, sy), c + Vector2(0, sy + r * 0.32), tint, 1.8, true)
				var l_tri := PackedVector2Array([c + Vector2(-r * 0.86, 0), c + Vector2(-r * 0.30, -r * 0.48), c + Vector2(-r * 0.30, r * 0.48)])
				var r_tri := PackedVector2Array([c + Vector2(r * 0.86, 0), c + Vector2(r * 0.30, -r * 0.48), c + Vector2(r * 0.30, r * 0.48)])
				draw_colored_polygon(l_tri, tint)
				draw_colored_polygon(r_tri, tint)
			"act_rotate":
				draw_arc(c, r * 0.68, -PI * 0.78, PI * 0.08, 14, tint, 2.3, true)
				draw_arc(c, r * 0.68, PI * 0.22, PI * 1.08, 14, tint, 2.3, true)
				var a1 := c + Vector2.from_angle(PI * 0.08) * (r * 0.68)
				draw_line(a1, a1 + Vector2(-r * 0.32, -r * 0.24), tint, 2.2, true)
				draw_line(a1, a1 + Vector2(r * 0.18, -r * 0.34), tint, 2.2, true)
				var a2 := c + Vector2.from_angle(PI * 1.08) * (r * 0.68)
				draw_line(a2, a2 + Vector2(r * 0.32, r * 0.24), tint, 2.2, true)
				draw_line(a2, a2 + Vector2(-r * 0.18, r * 0.34), tint, 2.2, true)
			"act_overwrite":
				var back_r := Rect2(c + Vector2(-r * 0.72, -r * 0.72), Vector2(r * 0.96, r * 0.96))
				draw_rect(back_r, tint.darkened(0.28), false, 1.8)
				var front_r := Rect2(c + Vector2(-r * 0.16, -r * 0.16), Vector2(r * 0.96, r * 0.96))
				draw_rect(front_r, tint.darkened(0.55), true)
				draw_rect(front_r, tint, false, 2.1)
				draw_line(front_r.get_center() + Vector2(-r * 0.22, 0.0), front_r.get_center() + Vector2(r * 0.22, 0.0), tint, 1.9, true)
				draw_line(front_r.get_center() + Vector2(0.0, -r * 0.22), front_r.get_center() + Vector2(0.0, r * 0.22), tint, 1.9, true)
			"act_trash":
				draw_line(c + Vector2(-r * 0.72, -r * 0.48), c + Vector2(r * 0.72, -r * 0.48), tint, 2.3, true)
				draw_rect(Rect2(c + Vector2(-r * 0.28, -r * 0.76), Vector2(r * 0.56, r * 0.28)), tint, false, 2.0)
				var box := Rect2(c + Vector2(-r * 0.54, -r * 0.42), Vector2(r * 1.08, r * 1.18))
				draw_rect(box, tint, false, 2.1)
				for rx in [-r * 0.20, r * 0.20]:
					draw_line(c + Vector2(rx, -r * 0.16), c + Vector2(rx, r * 0.48), tint, 1.8, true)


class PartPreviewCanvas extends Control:
	var kind := "cosmo_armor"
	var quarter_turn := 0
	var diagonal_45 := false
	var preview_font: Font

	func set_part(next_kind: String, next_turn: int, next_diag: bool = false) -> void:
		kind = next_kind
		quarter_turn = posmod(next_turn, 4)
		diagonal_45 = next_diag
		queue_redraw()

	func _draw() -> void:
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.04, 0.08, 0.14, 0.96), true)
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.26, 0.52, 0.72, 0.78), false, 1.5)
		var spec := BalanceData.module_spec(kind)
		var center := size * 0.5
		var cosmo_tex := CosmoteerAssetsScript.get_part_texture(kind, "cutaway")
		if cosmo_tex != null:
			var dsz := Vector2.ONE * minf(size.x - 24.0, size.y - 28.0)
			var rot := float(quarter_turn) * PI * 0.5 + (PI * 0.25 if diagonal_45 else 0.0)
			draw_set_transform(center, rot)
			draw_texture_rect(cosmo_tex, Rect2(-dsz * 0.5, dsz), false)
			var ttex := CosmoteerAssetsScript.get_turret_texture(kind)
			if ttex != null:
				draw_texture_rect(ttex, Rect2(-dsz * 0.5, dsz), false)
			draw_set_transform(Vector2.ZERO, 0.0)
		else:
			var r := Rect2(center - Vector2(22, 22), Vector2(44, 44))
			draw_rect(r, Color(str(spec.get("fill", "334661"))), true)
			draw_rect(r, Color(str(spec.get("stroke", "a9bed9"))), false, 2.0)


class PartThumbCanvas extends Control:
	var kind := "cosmo_armor"

	func _draw() -> void:
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.05, 0.10, 0.17, 0.96), true)
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.24, 0.44, 0.62, 0.75), false, 1.2)
		PartSlotCard.draw_part_emblem(self, kind, Rect2(Vector2(5, 5), size - Vector2(10, 10)))


class PartSlotCard extends Control:
	signal slot_pressed(part_kind: String)

	var kind := "cosmo_armor"
	var selected := false
	var quarter_turn := 0
	var diagonal_45 := false
	var unit_px := 30.0
	var base_cols := 1
	var base_rows := 1
	var grid_cols := 1
	var grid_rows := 1
	var _press_pos := Vector2.ZERO
	var _pressed_inside := false

	static func compute_screen_span(p_kind: String, p_turn: int) -> Vector2i:
		var probe := PartData.new(0, p_kind, Vector2i.ZERO, posmod(p_turn, 4))
		var cells := probe.cells()
		if cells.is_empty():
			return Vector2i.ONE
		var min_sx := 999999
		var max_sx := -999999
		var min_sy := 999999
		var max_sy := -999999
		for c in cells:
			# BuildMode 함체 기본 회전(-90°): 로컬 +X -> 화면 위(-Y), 로컬 +Y -> 화면 오른쪽(+X)
			var sx := c.y
			var sy := -c.x
			min_sx = mini(min_sx, sx)
			max_sx = maxi(max_sx, sx)
			min_sy = mini(min_sy, sy)
			max_sy = maxi(max_sy, sy)
		return Vector2i(maxi(1, max_sx - min_sx + 1), maxi(1, max_sy - min_sy + 1))

	func setup(p_kind: String, p_selected: bool, p_turn: int = 0, p_diag: bool = false, p_unit_px: float = 30.0) -> PartSlotCard:
		kind = p_kind
		selected = p_selected
		size_flags_vertical = Control.SIZE_SHRINK_CENTER
		mouse_filter = Control.MOUSE_FILTER_PASS
		update_transform(p_turn, p_diag, p_unit_px)
		return self

	func update_transform(p_turn: int, p_diag: bool, p_unit_px: float) -> void:
		quarter_turn = posmod(p_turn, 4)
		diagonal_45 = p_diag
		unit_px = p_unit_px
		var b_span := compute_screen_span(kind, 0)
		base_cols = b_span.x
		base_rows = b_span.y
		var r_span := compute_screen_span(kind, quarter_turn)
		grid_cols = r_span.x
		grid_rows = r_span.y
		if diagonal_45:
			var max_body_h := unit_px * 3.0
			var raw_diag := float(grid_cols + grid_rows) * 0.70710678 * unit_px
			var clamped_diag := minf(raw_diag, max_body_h)
			custom_minimum_size = Vector2(roundf(clamped_diag + 12.0), roundf(clamped_diag + 12.0))
		else:
			custom_minimum_size = Vector2(roundf(float(grid_cols) * unit_px + 12.0), roundf(float(grid_rows) * unit_px + 12.0))
		queue_redraw()

	func set_selected(p_sel: bool) -> void:
		if selected != p_sel:
			selected = p_sel
			queue_redraw()

	func _gui_input(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
			var mb := event as InputEventMouseButton
			if mb.device == -1:
				return
			if mb.pressed:
				_pressed_inside = true
				_press_pos = mb.global_position
			elif _pressed_inside:
				_pressed_inside = false
				if mb.global_position.distance_to(_press_pos) < 11.0:
					slot_pressed.emit(kind)
					accept_event()
		elif event is InputEventScreenTouch:
			var st := event as InputEventScreenTouch
			if st.pressed:
				_pressed_inside = true
				_press_pos = st.position
			elif _pressed_inside:
				_pressed_inside = false
				if st.position.distance_to(_press_pos) < 12.0:
					slot_pressed.emit(kind)
					accept_event()

	static func draw_part_emblem(canvas: CanvasItem, p_kind: String, rect: Rect2) -> void:
		var c := rect.get_center()
		var s := minf(rect.size.x, rect.size.y)
		match p_kind:
			"cosmo_armor", "cosmo_armor_2x1":
				var outer := rect.grow(-2.0)
				var inner := outer.grow(-maxf(3.0, s * 0.10))
				canvas.draw_rect(outer, Color("6c7684"), true)
				canvas.draw_rect(outer, Color("9aa6b5"), false, 1.8)
				canvas.draw_rect(inner, Color("56606d"), true)
				canvas.draw_rect(inner, Color("2a313b"), false, 1.4)
				canvas.draw_line(inner.position + Vector2(2, 2), inner.end - Vector2(2, 2), Color("2b323c"), 2.4, true)
				canvas.draw_line(Vector2(inner.end.x - 2, inner.position.y + 2), Vector2(inner.position.x + 2, inner.end.y - 2), Color("2b323c"), 2.4, true)
				canvas.draw_line(inner.position + Vector2(3, 1), inner.end - Vector2(1, 3), Color("8b96a6", 0.55), 1.1, true)
				for rx in [outer.position.x + 4.5, outer.end.x - 4.5]:
					for ry in [outer.position.y + 4.5, outer.end.y - 4.5]:
						canvas.draw_circle(Vector2(rx, ry), 1.8, Color("b8c3d1"))
			"armor", "plate4":
				var outer := rect.grow(-2.0)
				canvas.draw_rect(outer, Color("687382"), true)
				canvas.draw_rect(outer, Color("9ba8b8"), false, 1.8)
				canvas.draw_rect(outer.grow(-3.5), Color("46505d"), false, 1.2)
				canvas.draw_line(outer.position + Vector2(4, 4), outer.position + Vector2(outer.size.x - 4, 4), Color(1, 1, 1, 0.24), 1.4)
				for rx in [outer.position.x + 4.5, outer.end.x - 4.5]:
					for ry in [outer.position.y + 4.5, outer.end.y - 4.5]:
						canvas.draw_circle(Vector2(rx, ry), 1.7, Color("adb9c9"))
			"cosmo_armor_wedge", "wedge":
				var hw := rect.size.x * 0.45
				var hh := rect.size.y * 0.45
				var tri := PackedVector2Array([
					c + Vector2(hw, -hh),
					c + Vector2(hw, hh),
					c + Vector2(-hw, hh),
				])
				canvas.draw_colored_polygon(tri, Color("3c444f"))
				var inner_tri := PackedVector2Array([
					c + Vector2(hw * 0.80, -hh * 0.52),
					c + Vector2(hw * 0.80, hh * 0.80),
					c + Vector2(-hw * 0.52, hh * 0.80),
				])
				canvas.draw_colored_polygon(inner_tri, Color("2b323b"))
				canvas.draw_line(c + Vector2(-hw, hh), c + Vector2(hw, -hh), Color("86ff3b"), 2.8, true)
				canvas.draw_line(c + Vector2(hw, -hh), c + Vector2(hw, hh), Color("7d8896"), 1.6)
				canvas.draw_line(c + Vector2(-hw, hh), c + Vector2(hw, hh), Color("7d8896"), 1.6)
			"cosmo_structure", "beam2", "beam3":
				var outer := rect.grow(-2.0)
				var well := outer.grow(-3.5)
				canvas.draw_rect(outer, Color("727d8b"), true)
				canvas.draw_rect(outer, Color("a5b2c2"), false, 1.8)
				canvas.draw_rect(well, Color("1f2630"), true)
				var slats := maxi(3, int(round(well.size.y / 8.0)))
				for i in slats:
					var y := lerpf(well.position.y + 4.0, well.end.y - 4.0, float(i) / float(maxi(1, slats - 1)))
					canvas.draw_line(Vector2(well.position.x + 2.5, y), Vector2(well.end.x - 2.5, y), Color("8592a2"), 2.2)
			"cosmo_shield_small", "shield_generator":
				var rad := s * 0.45
				var oct_out := PackedVector2Array()
				var oct_in := PackedVector2Array()
				for i in 8:
					var a := float(i) * TAU / 8.0 + PI / 8.0
					oct_out.append(c + Vector2.from_angle(a) * rad)
					oct_in.append(c + Vector2.from_angle(a) * (rad * 0.68))
				canvas.draw_colored_polygon(oct_out, Color("76818f"))
				var closed_out := oct_out.duplicate()
				closed_out.append(oct_out[0])
				canvas.draw_polyline(closed_out, Color("aebac9"), 1.8, true)
				canvas.draw_colored_polygon(oct_in, Color("373e48"))
			"block":
				var outer := rect.grow(-2.0)
				var well := outer.grow(-3.5)
				canvas.draw_rect(outer, Color("6d7886"), true)
				canvas.draw_rect(outer, Color("9eabba"), false, 1.8)
				canvas.draw_rect(well, Color("202731"), true)
				for i in 4:
					var x := lerpf(well.position.x + 4.0, well.end.x - 4.0, float(i) / 3.0)
					canvas.draw_line(Vector2(x, well.position.y + 2.5), Vector2(x, well.end.y - 2.5), Color("8895a5"), 2.3)
			_:
				var plate := rect.grow(-1.5)
				canvas.draw_rect(plate, Color(0.08, 0.13, 0.21, 0.95), true)
				canvas.draw_rect(plate, Color(0.24, 0.39, 0.54, 0.85), false, 1.2)
				var tex := CosmoteerAssetsScript.get_part_texture(p_kind, "cutaway")
				if tex != null:
					var d := plate.grow(-2.0)
					canvas.draw_texture_rect(tex, d, false)
					var ttex := CosmoteerAssetsScript.get_turret_texture(p_kind)
					if ttex != null:
						canvas.draw_texture_rect(ttex, d, false)
				else:
					var spec := BalanceData.module_spec(p_kind)
					var inner := plate.grow(-4.5)
					canvas.draw_rect(inner, Color(str(spec.get("fill", "334661"))), true)
					canvas.draw_rect(inner, Color(str(spec.get("stroke", "a9bed9"))), false, 1.8)

	func _draw() -> void:
		var outer := Rect2(Vector2(2, 2), size - Vector2(4, 4))
		var sb := StyleBoxFlat.new()
		sb.bg_color = Color(0.11, 0.15, 0.22, 0.98) if selected else Color(0.06, 0.10, 0.17, 0.96)
		sb.border_color = Color("f6b846") if selected else Color(0.19, 0.30, 0.43, 0.92)
		var bw := 3 if selected else 2
		sb.border_width_left = bw
		sb.border_width_right = bw
		sb.border_width_top = bw
		sb.border_width_bottom = bw
		sb.set_corner_radius_all(9)
		if selected:
			var glow := StyleBoxFlat.new()
			glow.bg_color = Color(0.98, 0.72, 0.24, 0.14)
			glow.border_color = Color(0.98, 0.74, 0.28, 0.42)
			glow.border_width_left = 2
			glow.border_width_right = 2
			glow.border_width_top = 2
			glow.border_width_bottom = 2
			glow.set_corner_radius_all(11)
			draw_style_box(glow, Rect2(Vector2.ZERO, size))
		draw_style_box(sb, outer)

		var eff_unit := unit_px
		if diagonal_45:
			var raw_diag := maxf(1.0, float(grid_cols + grid_rows) * 0.70710678 * unit_px)
			eff_unit = unit_px * minf(1.0, (size.y - 12.0) / raw_diag)
		var unrot_sz := Vector2(float(base_cols) * eff_unit, float(base_rows) * eff_unit)
		var rot_angle := float(quarter_turn) * PI * 0.5 + (PI * 0.25 if diagonal_45 else 0.0)

		draw_set_transform(size * 0.5, rot_angle)
		draw_part_emblem(self, kind, Rect2(-unrot_sz * 0.5, unrot_sz))
		# 멀티셀 파츠의 경우 실제 격자 칸 경계를 은은하게 표시하여 설치 크기(2x1, 2x2, 3x2) 직관화
		if base_cols > 1 or base_rows > 1:
			var half_u := unrot_sz * 0.5
			var gcol := Color(0.75, 0.92, 1.0, 0.24)
			for cx in range(1, base_cols):
				var lx := -half_u.x + float(cx) * eff_unit
				draw_line(Vector2(lx, -half_u.y + 2.0), Vector2(lx, half_u.y - 2.0), gcol, 1.0)
			for cy in range(1, base_rows):
				var ly := -half_u.y + float(cy) * eff_unit
				draw_line(Vector2(-half_u.x + 2.0, ly), Vector2(half_u.x - 2.0, ly), gcol, 1.0)
		draw_set_transform(Vector2.ZERO, 0.0)

# ==============================================================================
# 상태 및 노드 참조
# ==============================================================================

var world_layer: Node2D
var _weapon_arc_overlay: Node2D = null
var _warning_overlay: Node2D = null
var _callout_overlay: Node2D = null
var _callout_queue: Array[Dictionary] = []
var player: ShipBody
var camera: Camera2D
var mode_switcher: ModeSwitcher

var selected_kind := "cosmo_armor"
var quarter_turn := 0
var symmetry_enabled := true
var symmetry_axis_step: int = 0 # 대칭 중심축 이동 스텝 (0° 모드: 0.5칸 단위, 45° 모드: 대각 1단위)
var overwrite_mode := false
var remove_mode := false
var test_flight_active := false
var view_mode := "interior" # "interior" | "exterior" | "crew_walk" | "power" | "cooling"
var _hover_cell := Vector2i(999, 999)
var _mouse_hover_active := false
var owned_credits: int = 10000
var refund_credits_total: int = 0
var last_refund_credits: int = 0
var _palette_empty_press := false
var _palette_empty_press_pos := Vector2.ZERO
var _status_msg := "구조·무기·동력·추진·설비 탭에서 파츠를 선택해 원하는 위치에 설치하세요"

# 드래그 연속 제거 상태 & 대칭축 화살표/선 터치·드래그 상태
var _remove_sweep_active := false
var _remove_sweep_pointer := -2
var _remove_sweep_last_world := Vector2.ZERO
var _remove_sweep_pre_snap: Dictionary = {}
var _remove_sweep_erased_count := 0

# 기존 설치물 선택/하이라이트 -> 재터치(천천히/빠르게 동일 로직) 장착 해제 · 재설치 우선 파트
var selected_installed_uid: int = -1
var reinstall_kind: String = ""
var reinstall_turn: int = 0
var _last_picked_kind: String = ""
var _last_picked_turn: int = 0
var _last_picked_anchor := Vector2i(9999, 9999)
var _last_picked_cells: Array[Vector2i] = []

var _sym_press_active := false
var _sym_press_arrow := false
var _sym_press_screen := Vector2.ZERO
var _sym_drag_moved := false
var _dragging_sym_axis := false

# 설치 불가 영역 터치/클릭 -> 드래그 시 카메라 패닝, 단순 탭 시 파츠 선택 취소
var _non_inst_press_active := false
var _non_inst_pointer := -99 # -1: 좌클릭 마우스, >=0: 터치 손가락 인덱스
var _non_inst_press_screen := Vector2.ZERO
var _non_inst_prev_screen := Vector2.ZERO
var _non_inst_panning := false

var _undo_stack: Array[Dictionary] = []
var _redo_stack: Array[Dictionary] = []
var _catalog_filter := "all"
var _palette_filter := "defense"
var open_drawer := "" # "", "parts", "tools", "manage", "view"

var _ui_layer: CanvasLayer
var _header_panel: PanelContainer
var _header_back_btn: Button
var _header_gear_btn: Button
var _header_title_label: Label
var _header_subtitle_label: Label

var _top_info_panel: PanelContainer
var _top_info_hbox: HBoxContainer
var _top_info_icons: Array[Control] = []
var _stat_parts_val: Label
var _stat_mass_val: Label
var _stat_power_lbl: Label
var _stat_power_val: Label
var _stat_core_val: Label
var _crew_legend_panel: PanelContainer
var _view_mode_legend_box: HBoxContainer
var _thermal_legend_box: HBoxContainer
var _thermal_range_label: Label

var part_preview: PartPreviewCanvas
var _stats_label: Label
var _status_label: Label
var _selected_title_label: Label

# 우측 플로팅 줌 (+ / -) 및 뷰모드 퀵 버튼
var _zoom_panel: PanelContainer
var _zoom_in_btn: Button
var _zoom_out_btn: Button
var _view_quick_btn: Button
var _view_quick_icon: VectorIcon
var _zoom_slider: HSlider
var _zoom_fit_btn: Button

var _view_mode_panel: PanelContainer
var _view_mode_buttons: Dictionary = {}
var _tools_view_buttons: Dictionary = {}

# 좌상단 자동 격벽 · 방화문 개수 비례 일괄 구입/업그레이드 패널
var _bulkhead_upgrade_panel: PanelContainer
var _bulkhead_upg_btn: Button
var _fire_door_upg_btn: Button

# 하단 3단 고정 도크 (5분류 탭 + 가로 메탈릭 슬롯 스트립 + 5버튼 액션바)
var _bottom_dock_panel: Control
var _category_tabs_row: HBoxContainer
var _palette_filter_buttons: Dictionary = {}
var _palette_filter_icons: Dictionary = {}

var _strip_panel: PanelContainer
var _part_title_label: Label
var _part_stat_hint_label: Label
var palette_scroll: FlickScrollContainer
var _palette_strip_row: HBoxContainer
var _part_buttons: Dictionary = {}

var _bottom_action_panel: Control
var _bottom_undo_btn: Button
var _bottom_redo_btn: Button
var _bottom_sym_btn: Button
var _bottom_sym_icon: VectorIcon
var _bottom_sym_label: Label
var floating_rotate_btn: Button
var big_rotate_btn: Button
var _rotate_btn_label: Label
var _overwrite_btn: Button
var _overwrite_btn_icon: VectorIcon
var _overwrite_btn_label: Label
var _remove_btn: Button
var _remove_btn_label: Label

# 왼쪽 하단 '구조' 탭 위 공용 '선택된 파트 창' (파트 선택 · 장착해제/재설치 공용 + L회전/R회전 버튼 내장)
var _reinstall_panel: PanelContainer
var _reinstall_card: PartSlotCard
var _reinstall_title_label: Label
var _reinstall_rot_label: Label
var _selected_part_rot_l_btn: Button
var _selected_part_rot_r_btn: Button

# 우상단 ⚙ 통합 설정·도구·도안 드로어 (기존 set_open_drawer("tools"/"manage") 완벽 호환)
var _settings_panel: PanelContainer
var _symmetry_btn: Button
var _diagonal_btn: Button
var _flight_btn: Button
var _catalog_btn: Button
var _orient_toggle_btn: Button

var _pinch: TouchPinchHelper = TouchPinchScript.new()
var _touch_points: Dictionary = _pinch.touches
var _last_touch_place_msec: int = -100000
var _last_touch_place_index: int = -1
var _last_touch_place_undo_size: int = -1
var _pan_dragging := false
var _ui_font: Font
var _ui_theme: Theme

# 모달 오버레이 (도안 프리셋 · 파트 목록표)
var _blueprint_backdrop: ColorRect
var _blueprint_modal: PanelContainer
var _blueprint_scroll: FlickScrollContainer
var _blueprint_content: VBoxContainer
var _blueprint_name_input: LineEdit

var _catalog_backdrop: ColorRect
var _catalog_modal: PanelContainer
var _catalog_filter_grid: GridContainer
var _catalog_col_hdr: PanelContainer
var _catalog_scroll: FlickScrollContainer
var _catalog_rows: VBoxContainer
var _catalog_summary_label: Label
var _catalog_title_label: Label
var _catalog_filter_buttons: Dictionary = {}

# 초대형 함선 조립 소켓 O(1) 캐시
var _cached_cand_rev: int = -1
var _cached_cand_kind: String = ""
var _cached_cand_turn: int = -1
var _cached_candidates: Array[Vector2i] = []
var _cached_candidate_set: Dictionary = {}

func _ready() -> void:
	CosmoteerAssetsScript.ensure_loaded()
	PartCatalogScript.ensure_loaded()
	_install_ui_font()

	world_layer = Node2D.new()
	world_layer.name = "World"
	add_child(world_layer)

	var bg := BackgroundScript.new()
	world_layer.add_child(bg)

	player = ShipBodyScript.new()
	player.name = "BuilderShip"
	player.position = Vector2.ZERO
	world_layer.add_child(player)
	player.initialize_player()
	player.hide_crew_in_power_overlay = true
	player.hide_crew_visuals = true
	player.build_clean_view = true
	player.freeze = true
	_apply_ship_build_rotation()
	ShipModel.save_player_blueprint(player.model)

	camera = Camera2D.new()
	camera.ignore_rotation = true
	camera.zoom = Vector2(1.06, 1.06)
	camera.offset = Vector2(0.0, 14.0)
	world_layer.add_child(camera)

	# 무기 사격각 부채꼴 인디케이터 및 선택된 설치 파츠 하이라이트 오버레이 (함선 선체 위 z=3, 경고 z=4 아래)
	_weapon_arc_overlay = Node2D.new()
	_weapon_arc_overlay.name = "WeaponArcAndSelectionOverlay"
	_weapon_arc_overlay.z_index = 3
	_weapon_arc_overlay.draw.connect(_draw_weapon_arc_and_selection_overlay)
	world_layer.add_child(_weapon_arc_overlay)

	# 미연결 파츠 적색 경고 오버레이 (정적 선체 z=-1 및 동적 포탑 z=0 위에 렌더, 콜아웃 z=10 아래)
	_warning_overlay = Node2D.new()
	_warning_overlay.name = "DisconnectedWarningOverlay"
	_warning_overlay.z_index = 4
	_warning_overlay.draw.connect(_draw_disconnected_warning_overlay)
	world_layer.add_child(_warning_overlay)

	# 월드 콜아웃 최상위 오버레이 (모든 파츠·경고 오버레이 위에 선명하게 표시)
	_callout_overlay = Node2D.new()
	_callout_overlay.name = "WorldCalloutOverlay"
	_callout_overlay.z_index = 10
	_callout_overlay.draw.connect(_draw_world_callout_overlay)
	world_layer.add_child(_callout_overlay)

	_ui_layer = CanvasLayer.new()
	_ui_layer.layer = 50
	add_child(_ui_layer)

	_build_header_app_bar()
	_build_top_telemetry_pill()
	_build_right_floating_rail()
	_build_bulkhead_upgrade_panel()
	_build_bottom_mockup_dock()
	_build_reinstall_floating_panel()
	_build_settings_drawer()
	_build_blueprint_modal()
	_build_catalog_modal()

	mode_switcher = ModeSwitcherScript.new()
	mode_switcher.setup("build")
	mode_switcher.orientation_changed.connect(func(_p: bool) -> void: _sync_responsive_layout())
	add_child(mode_switcher)
	if get_viewport() != null:
		get_viewport().size_changed.connect(_sync_responsive_layout)

	_rebuild_palette_buttons()
	set_view_mode("interior", false)
	_sync_toggle_buttons()
	_sync_history_buttons()
	_sync_drawer_visibility()
	_sync_responsive_layout()
	fit_camera_to_ship()
	_update_preview_and_stats()

func _install_ui_font() -> void:
	_ui_font = UiTheme.load_ui_font()
	_ui_theme = UiTheme.build_theme(true)

func _make_panel_style(bg: Color, border: Color, radius: int = 10, margin_h: int = 9, margin_v: int = -1, bw: int = 2) -> StyleBoxFlat:
	var mv := margin_h if margin_v < 0 else margin_v
	return UiTheme.make_box(bg, border, radius, margin_h, mv, bw)

func _make_ctrl_btn(w: float, h: float, cb: Callable, font_sz: int = 19) -> Button:
	var b := Button.new()
	b.custom_minimum_size = Vector2(w, h)
	b.focus_mode = Control.FOCUS_NONE
	b.clip_text = true
	b.add_theme_font_size_override("font_size", font_sz)
	b.pressed.connect(cb)
	return b

func _apply_button_box(btn: Button, bg: Color, border: Color, radius: int = 10, pad_h: int = 8, pad_v: int = 6, bw: int = 2) -> void:
	var normal := _make_panel_style(bg, border, radius, pad_h, pad_v, bw)
	var hover := _make_panel_style(bg.lightened(0.08), border.lightened(0.12), radius, pad_h, pad_v, bw)
	var pressed := _make_panel_style(bg.darkened(0.10), border.lightened(0.18), radius, pad_h, pad_v, bw)
	var disabled := _make_panel_style(Color(bg.r * 0.65, bg.g * 0.65, bg.b * 0.65, 0.72), Color(border.r, border.g, border.b, 0.32), radius, pad_h, pad_v, 1)
	btn.add_theme_stylebox_override("normal", normal)
	btn.add_theme_stylebox_override("hover", hover)
	btn.add_theme_stylebox_override("pressed", pressed)
	btn.add_theme_stylebox_override("disabled", disabled)

# ==============================================================================
# 1. 상단 앱바 (< | SCRAP TO STARSHIP / 빌드 모드 | ⚙)
# ==============================================================================

func _build_header_app_bar() -> void:
	_header_panel = PanelContainer.new()
	if _ui_theme != null:
		_header_panel.theme = _ui_theme
	var st := StyleBoxFlat.new()
	st.bg_color = Color(0.024, 0.051, 0.094, 0.96)
	st.border_color = Color(0.12, 0.21, 0.31, 0.92)
	st.border_width_bottom = 1
	st.content_margin_left = 10
	st.content_margin_right = 10
	st.content_margin_top = 4
	st.content_margin_bottom = 4
	_header_panel.add_theme_stylebox_override("panel", st)
	_ui_layer.add_child(_header_panel)

	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 8)
	_header_panel.add_child(row)

	_header_back_btn = Button.new()
	_header_back_btn.custom_minimum_size = Vector2(44, 44)
	_header_back_btn.focus_mode = Control.FOCUS_NONE
	_header_back_btn.flat = true
	_header_back_btn.pressed.connect(func() -> void:
		set_open_drawer("")
		if mode_switcher != null:
			mode_switcher.external_trigger_rect = _header_back_btn.get_global_rect()
			mode_switcher.toggle_expanded())
	var back_center := CenterContainer.new()
	back_center.set_anchors_preset(Control.PRESET_FULL_RECT)
	back_center.mouse_filter = Control.MOUSE_FILTER_IGNORE
	back_center.add_child(VectorIcon.new().setup("back", Color("eef6ff"), Vector2(22, 22)))
	_header_back_btn.add_child(back_center)
	row.add_child(_header_back_btn)

	var title_col := VBoxContainer.new()
	title_col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	title_col.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	title_col.add_theme_constant_override("separation", 0)
	title_col.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_child(title_col)

	_header_title_label = Label.new()
	_header_title_label.text = "SCRAP TO STARSHIP"
	_header_title_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_header_title_label.clip_text = true
	_header_title_label.add_theme_font_size_override("font_size", 21)
	_header_title_label.add_theme_color_override("font_color", Color("eef6ff"))
	_header_title_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	title_col.add_child(_header_title_label)
	_selected_title_label = _header_title_label

	_header_subtitle_label = Label.new()
	_header_subtitle_label.text = "빌드 모드"
	_header_subtitle_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_header_subtitle_label.clip_text = true
	_header_subtitle_label.add_theme_font_size_override("font_size", 15)
	_header_subtitle_label.add_theme_color_override("font_color", Color("54d8ec"))
	_header_subtitle_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	title_col.add_child(_header_subtitle_label)

	_header_gear_btn = Button.new()
	_header_gear_btn.custom_minimum_size = Vector2(44, 44)
	_header_gear_btn.focus_mode = Control.FOCUS_NONE
	_header_gear_btn.flat = true
	_header_gear_btn.pressed.connect(func() -> void: toggle_drawer("tools"))
	var gear_center := CenterContainer.new()
	gear_center.set_anchors_preset(Control.PRESET_FULL_RECT)
	gear_center.mouse_filter = Control.MOUSE_FILTER_IGNORE
	gear_center.add_child(VectorIcon.new().setup("gear", Color("dceaf8"), Vector2(24, 24)))
	_header_gear_btn.add_child(gear_center)
	row.add_child(_header_gear_btn)

# ==============================================================================
# 2. 상단 텔레메트리 알약 바 (파츠 | 질량 | 전력) + 크루 이동 영역 범례 알약
# ==============================================================================

func _build_top_telemetry_pill() -> void:
	_top_info_panel = PanelContainer.new()
	_top_info_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if _ui_theme != null:
		_top_info_panel.theme = _ui_theme
	_top_info_panel.add_theme_stylebox_override("panel", _make_panel_style(
		Color(0.043, 0.086, 0.141, 0.92),
		Color(0.165, 0.278, 0.388, 0.92),
		22, 16, 6, 1
	))
	_ui_layer.add_child(_top_info_panel)

	var hbox := HBoxContainer.new()
	hbox.alignment = BoxContainer.ALIGNMENT_CENTER
	hbox.add_theme_constant_override("separation", 10)
	hbox.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_top_info_hbox = hbox
	_top_info_panel.add_child(hbox)

	_top_info_icons.clear()

	# 사용된 비용 / 소유 자금
	var p_grp := HBoxContainer.new()
	p_grp.alignment = BoxContainer.ALIGNMENT_CENTER
	p_grp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	p_grp.add_theme_constant_override("separation", 5)
	p_grp.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var p_ic := VectorIcon.new().setup("stat_coin", Color("ffd875"), Vector2(18, 18))
	_top_info_icons.append(p_ic)
	p_grp.add_child(p_ic)
	_stat_parts_val = Label.new()
	_stat_parts_val.text = "0 / 10,000"
	_stat_parts_val.clip_text = false
	_stat_parts_val.add_theme_font_size_override("font_size", 17)
	_stat_parts_val.add_theme_color_override("font_color", Color("ffd875"))
	p_grp.add_child(_stat_parts_val)
	hbox.add_child(p_grp)

	var sep1 := Label.new()
	sep1.text = "|"
	sep1.add_theme_font_size_override("font_size", 16)
	sep1.add_theme_color_override("font_color", Color("2d4966"))
	hbox.add_child(sep1)

	# 질량
	var m_grp := HBoxContainer.new()
	m_grp.alignment = BoxContainer.ALIGNMENT_CENTER
	m_grp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	m_grp.add_theme_constant_override("separation", 5)
	m_grp.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var m_ic := VectorIcon.new().setup("stat_weight", Color("89a8c6"), Vector2(18, 18))
	_top_info_icons.append(m_ic)
	m_grp.add_child(m_ic)
	_stat_mass_val = Label.new()
	_stat_mass_val.text = "질량 18.0"
	_stat_mass_val.clip_text = false
	_stat_mass_val.add_theme_font_size_override("font_size", 17)
	_stat_mass_val.add_theme_color_override("font_color", Color("eaf4ff"))
	m_grp.add_child(_stat_mass_val)
	hbox.add_child(m_grp)

	var sep2 := Label.new()
	sep2.text = "|"
	sep2.add_theme_font_size_override("font_size", 16)
	sep2.add_theme_color_override("font_color", Color("2d4966"))
	hbox.add_child(sep2)

	# 전력
	var e_grp := HBoxContainer.new()
	e_grp.alignment = BoxContainer.ALIGNMENT_CENTER
	e_grp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	e_grp.add_theme_constant_override("separation", 4)
	e_grp.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var e_ic := VectorIcon.new().setup("stat_bolt", Color("f5c85b"), Vector2(18, 18))
	_top_info_icons.append(e_ic)
	e_grp.add_child(e_ic)
	_stat_power_lbl = Label.new()
	_stat_power_lbl.text = "전력"
	_stat_power_lbl.add_theme_font_size_override("font_size", 17)
	_stat_power_lbl.add_theme_color_override("font_color", Color("c8deef"))
	e_grp.add_child(_stat_power_lbl)
	_stat_power_val = Label.new()
	_stat_power_val.text = "0 / 6"
	_stat_power_val.clip_text = false
	_stat_power_val.add_theme_font_size_override("font_size", 17)
	_stat_power_val.add_theme_color_override("font_color", Color("56e4f2"))
	e_grp.add_child(_stat_power_val)
	hbox.add_child(e_grp)

	var sep3 := Label.new()
	sep3.text = "|"
	sep3.add_theme_font_size_override("font_size", 16)
	sep3.add_theme_color_override("font_color", Color("2d4966"))
	hbox.add_child(sep3)

	# 코어 용량 (조종실 = 코어 · 초과 시 경고 뱃지)
	var c_grp := HBoxContainer.new()
	c_grp.alignment = BoxContainer.ALIGNMENT_CENTER
	c_grp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	c_grp.add_theme_constant_override("separation", 4)
	c_grp.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_stat_core_val = Label.new()
	_stat_core_val.text = "코어 14/20"
	_stat_core_val.clip_text = false
	_stat_core_val.add_theme_font_size_override("font_size", 16)
	_stat_core_val.add_theme_color_override("font_color", Color("66ecff"))
	c_grp.add_child(_stat_core_val)
	hbox.add_child(c_grp)

	# 크루 이동 영역 활성 시 표시되는 상단 슬림 범례 알약
	_crew_legend_panel = PanelContainer.new()
	_crew_legend_panel.visible = false
	_crew_legend_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if _ui_theme != null:
		_crew_legend_panel.theme = _ui_theme
	_crew_legend_panel.add_theme_stylebox_override("panel", _make_panel_style(
		Color(0.035, 0.085, 0.145, 0.93),
		Color(0.24, 0.78, 0.62, 0.80),
		16, 12, 5, 1
	))
	_ui_layer.add_child(_crew_legend_panel)

	var leg_stack := VBoxContainer.new()
	leg_stack.add_theme_constant_override("separation", 0)
	leg_stack.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_crew_legend_panel.add_child(leg_stack)

	_view_mode_legend_box = HBoxContainer.new()
	_view_mode_legend_box.visible = false
	_view_mode_legend_box.alignment = BoxContainer.ALIGNMENT_CENTER
	_view_mode_legend_box.add_theme_constant_override("separation", 8)
	_view_mode_legend_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	leg_stack.add_child(_view_mode_legend_box)

	for item in [
		[Color("2ee89a"), "이동 통로"],
		[Color("38b6ff"), "접근 구획"],
		[Color("ffd24a"), "도어"],
		[Color("ff4757"), "격벽(차단)"],
	]:
		var chip := HBoxContainer.new()
		chip.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		chip.alignment = BoxContainer.ALIGNMENT_CENTER
		chip.add_theme_constant_override("separation", 4)
		var sw := ColorRect.new()
		sw.color = item[0]
		sw.custom_minimum_size = Vector2(10, 10)
		sw.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		chip.add_child(sw)
		var cl := Label.new()
		cl.text = str(item[1])
		cl.clip_text = false
		cl.add_theme_font_size_override("font_size", 14)
		cl.add_theme_color_override("font_color", Color("dceeff"))
		chip.add_child(cl)
		_view_mode_legend_box.add_child(chip)

	# 온도제어 16단계 청→적 열화상 그라데이션 범례
	_thermal_legend_box = HBoxContainer.new()
	_thermal_legend_box.visible = false
	_thermal_legend_box.alignment = BoxContainer.ALIGNMENT_CENTER
	_thermal_legend_box.add_theme_constant_override("separation", 6)
	_thermal_legend_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	leg_stack.add_child(_thermal_legend_box)

	var cold_lbl := Label.new()
	cold_lbl.text = "저온"
	cold_lbl.clip_text = false
	cold_lbl.add_theme_font_size_override("font_size", 13)
	cold_lbl.add_theme_color_override("font_color", Color("66b8ff"))
	_thermal_legend_box.add_child(cold_lbl)

	var grad_strip := HBoxContainer.new()
	grad_strip.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	grad_strip.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	grad_strip.add_theme_constant_override("separation", 1)
	grad_strip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_thermal_legend_box.add_child(grad_strip)
	for gcol in ShipInteriorSim.THERMAL_GRADIENT_16:
		var gsw := ColorRect.new()
		gsw.color = gcol
		gsw.custom_minimum_size = Vector2(6, 12)
		gsw.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		gsw.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		gsw.mouse_filter = Control.MOUSE_FILTER_IGNORE
		grad_strip.add_child(gsw)

	var hot_lbl := Label.new()
	hot_lbl.text = "고온"
	hot_lbl.clip_text = false
	hot_lbl.add_theme_font_size_override("font_size", 13)
	hot_lbl.add_theme_color_override("font_color", Color("ff6e54"))
	_thermal_legend_box.add_child(hot_lbl)

	_thermal_range_label = Label.new()
	_thermal_range_label.text = "16단계"
	_thermal_range_label.clip_text = false
	_thermal_range_label.add_theme_font_size_override("font_size", 12)
	_thermal_range_label.add_theme_color_override("font_color", Color("d2e8ff"))
	_thermal_legend_box.add_child(_thermal_range_label)

# ==============================================================================
# 3. 우측 플로팅 스퀘어 버튼 (+ / - / 뷰모드 팝오버)
# ==============================================================================

func _build_right_floating_rail() -> void:
	_zoom_panel = PanelContainer.new()
	if _ui_theme != null:
		_zoom_panel.theme = _ui_theme
	var empty_st := StyleBoxEmpty.new()
	_zoom_panel.add_theme_stylebox_override("panel", empty_st)
	_ui_layer.add_child(_zoom_panel)

	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 8)
	_zoom_panel.add_child(col)

	_zoom_in_btn = Button.new()
	_zoom_in_btn.custom_minimum_size = Vector2(46, 46)
	_zoom_in_btn.focus_mode = Control.FOCUS_NONE
	_apply_button_box(_zoom_in_btn, Color(0.051, 0.094, 0.153, 0.92), Color(0.176, 0.286, 0.400, 0.95), 10, 4, 4, 1)
	_zoom_in_btn.pressed.connect(func() -> void: set_camera_zoom(camera.zoom.x * 1.18))
	var zin_c := CenterContainer.new()
	zin_c.set_anchors_preset(Control.PRESET_FULL_RECT)
	zin_c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	zin_c.add_child(VectorIcon.new().setup("plus", Color("eef6ff"), Vector2(20, 20)))
	_zoom_in_btn.add_child(zin_c)
	col.add_child(_zoom_in_btn)

	_zoom_out_btn = Button.new()
	_zoom_out_btn.custom_minimum_size = Vector2(46, 46)
	_zoom_out_btn.focus_mode = Control.FOCUS_NONE
	_apply_button_box(_zoom_out_btn, Color(0.051, 0.094, 0.153, 0.92), Color(0.176, 0.286, 0.400, 0.95), 10, 4, 4, 1)
	_zoom_out_btn.pressed.connect(func() -> void: set_camera_zoom(camera.zoom.x / 1.18))
	var zout_c := CenterContainer.new()
	zout_c.set_anchors_preset(Control.PRESET_FULL_RECT)
	zout_c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	zout_c.add_child(VectorIcon.new().setup("minus", Color("eef6ff"), Vector2(20, 20)))
	_zoom_out_btn.add_child(zout_c)
	col.add_child(_zoom_out_btn)

	_view_quick_btn = Button.new()
	_view_quick_btn.custom_minimum_size = Vector2(46, 46)
	_view_quick_btn.focus_mode = Control.FOCUS_NONE
	_apply_button_box(_view_quick_btn, Color(0.051, 0.094, 0.153, 0.92), Color(0.176, 0.286, 0.400, 0.95), 10, 4, 4, 1)
	_view_quick_btn.pressed.connect(func() -> void: toggle_drawer("view"))
	var vq_c := CenterContainer.new()
	vq_c.set_anchors_preset(Control.PRESET_FULL_RECT)
	vq_c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_view_quick_icon = VectorIcon.new().setup("eye", Color("b8d8f0"), Vector2(22, 22))
	vq_c.add_child(_view_quick_icon)
	_view_quick_btn.add_child(vq_c)
	col.add_child(_view_quick_btn)

	# 뷰 모드 팝오버 바 (우측 뷰 버튼 왼쪽에 펼쳐짐)
	_view_mode_panel = PanelContainer.new()
	_view_mode_panel.visible = false
	if _ui_theme != null:
		_view_mode_panel.theme = _ui_theme
	_view_mode_panel.add_theme_stylebox_override("panel", _make_panel_style(
		Color(0.04, 0.08, 0.15, 0.96),
		Color(0.28, 0.76, 0.88, 0.92),
		10, 6, 6, 2
	))
	_ui_layer.add_child(_view_mode_panel)

	var vm_row := HBoxContainer.new()
	vm_row.add_theme_constant_override("separation", 5)
	_view_mode_panel.add_child(vm_row)
	for spec in VIEW_MODES:
		var vid := str(spec.id)
		var vb := _make_ctrl_btn(0, 40, func() -> void:
			set_view_mode(vid)
			if open_drawer == "view":
				set_open_drawer(""), 16)
		vb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		vb.text = str(spec.label)
		vm_row.add_child(vb)
		_view_mode_buttons[vid] = vb

# ==============================================================================
# 3b. 좌상단 자동 격벽 · 방화문 개수 비례 일괄 구입/업그레이드 패널
# ==============================================================================

func _build_bulkhead_upgrade_panel() -> void:
	_bulkhead_upgrade_panel = PanelContainer.new()
	if _ui_theme != null:
		_bulkhead_upgrade_panel.theme = _ui_theme
	_bulkhead_upgrade_panel.add_theme_stylebox_override("panel", _make_panel_style(
		Color(0.036, 0.074, 0.128, 0.92),
		Color(0.20, 0.36, 0.52, 0.90),
		10, 6, 5, 1
	))
	_ui_layer.add_child(_bulkhead_upgrade_panel)

	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 4)
	_bulkhead_upgrade_panel.add_child(col)

	_bulkhead_upg_btn = _make_ctrl_btn(0, 34, func() -> void: upgrade_all_bulkheads(), 13)
	_bulkhead_upg_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_bulkhead_upg_btn.text = "격벽 Lv.1→2"
	col.add_child(_bulkhead_upg_btn)

	_fire_door_upg_btn = _make_ctrl_btn(0, 34, func() -> void: upgrade_all_fire_doors(), 13)
	_fire_door_upg_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_fire_door_upg_btn.text = "방화문 Lv.1→2"
	col.add_child(_fire_door_upg_btn)

func upgrade_all_bulkheads() -> bool:
	if player == null or player.model == null or player.interior == null:
		return false
	player.interior.auto_sync_bulkheads_and_doors(true)
	var cur_lv := clampi(player.model.bulkhead_level, 1, ShipModel.BULKHEAD_MAX_LEVEL)
	var counts := player.model.bulkhead_counts()
	var wall_cnt := int(counts.walls)
	if cur_lv >= ShipModel.BULKHEAD_MAX_LEVEL:
		_status_msg = "격벽이 이미 최고 등급(Lv.%d)입니다" % cur_lv
		_update_preview_and_stats()
		return false
	if wall_cnt <= 0:
		_status_msg = "업그레이드할 자동 설치 격벽이 없습니다"
		_update_preview_and_stats()
		return false
	var cost := player.model.next_bulkhead_upgrade_cost()
	var remain := owned_credits - player.model.total_credit_cost()
	if remain < cost:
		_status_msg = "자금 부족: 격벽 %d개 Lv.%d 업그레이드 (%s CR 필요)" % [wall_cnt, cur_lv + 1, _format_credits(cost)]
		_update_preview_and_stats()
		return false
	_push_undo_snapshot(_capture_snapshot())
	player.model.bulkhead_level = cur_lv + 1
	player.interior.apply_bulkhead_levels(true)
	ShipModel.save_player_blueprint(player.model)
	player.queue_redraw()
	queue_redraw()
	_status_msg = "격벽 일괄 업그레이드 완료: Lv.%d (%d개 · %s CR)" % [player.model.bulkhead_level, wall_cnt, _format_credits(cost)]
	_update_preview_and_stats()
	return true

func upgrade_all_fire_doors() -> bool:
	if player == null or player.model == null or player.interior == null:
		return false
	player.interior.auto_sync_bulkheads_and_doors(true)
	var cur_lv := clampi(player.model.fire_door_level, 1, ShipModel.BULKHEAD_MAX_LEVEL)
	var counts := player.model.bulkhead_counts()
	var door_cnt := int(counts.doors)
	if cur_lv >= ShipModel.BULKHEAD_MAX_LEVEL:
		_status_msg = "방화문이 이미 최고 등급(Lv.%d)입니다" % cur_lv
		_update_preview_and_stats()
		return false
	if door_cnt <= 0:
		_status_msg = "업그레이드할 자동 설치 방화문이 없습니다"
		_update_preview_and_stats()
		return false
	var cost := player.model.next_fire_door_upgrade_cost()
	var remain := owned_credits - player.model.total_credit_cost()
	if remain < cost:
		_status_msg = "자금 부족: 방화문 %d개 Lv.%d 업그레이드 (%s CR 필요)" % [door_cnt, cur_lv + 1, _format_credits(cost)]
		_update_preview_and_stats()
		return false
	_push_undo_snapshot(_capture_snapshot())
	player.model.fire_door_level = cur_lv + 1
	player.interior.apply_bulkhead_levels(true)
	ShipModel.save_player_blueprint(player.model)
	player.queue_redraw()
	queue_redraw()
	_status_msg = "방화문 일괄 업그레이드 완료: Lv.%d (%d개 · %s CR)" % [player.model.fire_door_level, door_cnt, _format_credits(cost)]
	_update_preview_and_stats()
	return true

func _sync_bulkhead_upgrade_panel() -> void:
	if _bulkhead_upgrade_panel == null or player == null or player.model == null:
		return
	var counts := player.model.bulkhead_counts()
	var w_cnt := int(counts.walls)
	var d_cnt := int(counts.doors)
	var w_lv := clampi(player.model.bulkhead_level, 1, ShipModel.BULKHEAD_MAX_LEVEL)
	var d_lv := clampi(player.model.fire_door_level, 1, ShipModel.BULKHEAD_MAX_LEVEL)
	var remain := owned_credits - player.model.total_credit_cost()

	if _bulkhead_upg_btn != null:
		if w_lv >= ShipModel.BULKHEAD_MAX_LEVEL:
			_bulkhead_upg_btn.text = "격벽 Lv.%d MAX (%d개)" % [w_lv, w_cnt]
			_bulkhead_upg_btn.disabled = true
			_apply_button_box(_bulkhead_upg_btn, Color(0.16, 0.14, 0.06, 0.94), Color("e8b954"), 8, 7, 4, 1)
			_bulkhead_upg_btn.add_theme_color_override("font_color", Color("ffe699"))
		elif w_cnt <= 0:
			_bulkhead_upg_btn.text = "격벽 Lv.%d (0개)" % w_lv
			_bulkhead_upg_btn.disabled = true
			_apply_button_box(_bulkhead_upg_btn, Color(0.06, 0.09, 0.14, 0.85), Color(0.24, 0.34, 0.45, 0.65), 8, 7, 4, 1)
			_bulkhead_upg_btn.add_theme_color_override("font_color", Color("8da2b8"))
		else:
			var w_cost := player.model.next_bulkhead_upgrade_cost()
			var can_afford_w := remain >= w_cost
			_bulkhead_upg_btn.text = "격벽 Lv.%d→%d (%d개 · %s CR)" % [w_lv, w_lv + 1, w_cnt, _format_credits(w_cost)]
			_bulkhead_upg_btn.disabled = false
			var w_border := Color("7aa0c4") if w_lv == 1 else Color("e8b954")
			if not can_afford_w:
				w_border = Color("e0525a")
			_apply_button_box(_bulkhead_upg_btn, Color(0.07, 0.14, 0.22, 0.96) if can_afford_w else Color(0.18, 0.07, 0.09, 0.94), w_border, 8, 7, 4, 1)
			_bulkhead_upg_btn.add_theme_color_override("font_color", Color("e4f2ff") if can_afford_w else Color("ff9ca6"))

	if _fire_door_upg_btn != null:
		if d_lv >= ShipModel.BULKHEAD_MAX_LEVEL:
			_fire_door_upg_btn.text = "방화문 Lv.%d MAX (%d개)" % [d_lv, d_cnt]
			_fire_door_upg_btn.disabled = true
			_apply_button_box(_fire_door_upg_btn, Color(0.18, 0.14, 0.05, 0.94), Color("ffd84d"), 8, 7, 4, 1)
			_fire_door_upg_btn.add_theme_color_override("font_color", Color("ffea99"))
		elif d_cnt <= 0:
			_fire_door_upg_btn.text = "방화문 Lv.%d (0개)" % d_lv
			_fire_door_upg_btn.disabled = true
			_apply_button_box(_fire_door_upg_btn, Color(0.06, 0.09, 0.14, 0.85), Color(0.24, 0.34, 0.45, 0.65), 8, 7, 4, 1)
			_fire_door_upg_btn.add_theme_color_override("font_color", Color("8da2b8"))
		else:
			var d_cost := player.model.next_fire_door_upgrade_cost()
			var can_afford_d := remain >= d_cost
			_fire_door_upg_btn.text = "방화문 Lv.%d→%d (%d개 · %s CR)" % [d_lv, d_lv + 1, d_cnt, _format_credits(d_cost)]
			_fire_door_upg_btn.disabled = false
			var d_border := Color("ff9638") if d_lv == 1 else Color("ffd84d")
			if not can_afford_d:
				d_border = Color("e0525a")
			_apply_button_box(_fire_door_upg_btn, Color(0.14, 0.11, 0.06, 0.96) if can_afford_d else Color(0.18, 0.07, 0.09, 0.94), d_border, 8, 7, 4, 1)
			_fire_door_upg_btn.add_theme_color_override("font_color", Color("fff0d4") if can_afford_d else Color("ff9ca6"))

# ==============================================================================
# 4. 하단 3단 시안 고정 도크 (5분류 탭 + 가로 메탈릭 슬롯 + 5버튼 액션바)
# ==============================================================================

func _build_bottom_mockup_dock() -> void:
	_bottom_dock_panel = Control.new()
	_bottom_dock_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if _ui_theme != null:
		_bottom_dock_panel.theme = _ui_theme
	_ui_layer.add_child(_bottom_dock_panel)

	var root_col := VBoxContainer.new()
	root_col.set_anchors_preset(Control.PRESET_FULL_RECT)
	root_col.add_theme_constant_override("separation", 7)
	root_col.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_bottom_dock_panel.add_child(root_col)

	# Tier 1: 5대 카테고리 탭 (구조 | 무기 | 동력 | 추진 | 설비)
	_category_tabs_row = HBoxContainer.new()
	_category_tabs_row.add_theme_constant_override("separation", 5)
	root_col.add_child(_category_tabs_row)

	for cat in MOCKUP_CATEGORIES:
		var cid := str(cat.id)
		var tb := Button.new()
		tb.custom_minimum_size = Vector2(0, 42)
		tb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		tb.focus_mode = Control.FOCUS_NONE
		tb.pressed.connect(func() -> void:
			_palette_filter = cid
			if palette_scroll != null:
				palette_scroll._set_scroll_x_clamped(0.0)
			_rebuild_palette_buttons())

		var inner := HBoxContainer.new()
		inner.set_anchors_preset(Control.PRESET_FULL_RECT)
		inner.alignment = BoxContainer.ALIGNMENT_CENTER
		inner.add_theme_constant_override("separation", 5)
		inner.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var ic := VectorIcon.new().setup(str(cat.icon), Color("c4d8ec"), Vector2(17, 17))
		inner.add_child(ic)
		var lbl := Label.new()
		lbl.text = str(cat.label)
		lbl.clip_text = false
		lbl.add_theme_font_size_override("font_size", 16)
		lbl.add_theme_color_override("font_color", Color("d8e8f8"))
		inner.add_child(lbl)
		tb.add_child(inner)

		_category_tabs_row.add_child(tb)
		_palette_filter_buttons[cid] = tb
		_palette_filter_icons[cid] = {"icon": ic, "label": lbl}

	# Tier 2: 선택 파트 헤더 + 가로 메탈릭 썸네일 스트립 (빈 공간 터치 시 선택 해제)
	_strip_panel = PanelContainer.new()
	_strip_panel.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_strip_panel.mouse_filter = Control.MOUSE_FILTER_STOP
	_strip_panel.gui_input.connect(_on_palette_area_gui_input)
	_strip_panel.add_theme_stylebox_override("panel", _make_panel_style(
		Color(0.039, 0.078, 0.133, 0.95),
		Color(0.145, 0.243, 0.349, 0.94),
		12, 10, 8, 1
	))
	root_col.add_child(_strip_panel)

	var strip_col := VBoxContainer.new()
	strip_col.add_theme_constant_override("separation", 6)
	strip_col.mouse_filter = Control.MOUSE_FILTER_PASS
	_strip_panel.add_child(strip_col)

	var title_row := HBoxContainer.new()
	title_row.add_theme_constant_override("separation", 8)
	strip_col.add_child(title_row)

	var gold_bar := ColorRect.new()
	gold_bar.color = Color("f5b342")
	gold_bar.custom_minimum_size = Vector2(4, 18)
	gold_bar.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	title_row.add_child(gold_bar)

	_part_title_label = Label.new()
	_part_title_label.text = "T05 장갑 격벽"
	_part_title_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_part_title_label.clip_text = true
	_part_title_label.add_theme_font_size_override("font_size", 18)
	_part_title_label.add_theme_color_override("font_color", Color("eef6ff"))
	title_row.add_child(_part_title_label)

	_part_stat_hint_label = Label.new()
	_part_stat_hint_label.text = ""
	_part_stat_hint_label.clip_text = true
	_part_stat_hint_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_part_stat_hint_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_part_stat_hint_label.size_flags_stretch_ratio = 0.75
	_part_stat_hint_label.add_theme_font_size_override("font_size", 14)
	_part_stat_hint_label.add_theme_color_override("font_color", Color("89adc9"))
	title_row.add_child(_part_stat_hint_label)

	palette_scroll = FlickScrollScript.new()
	palette_scroll.set_horizontal_mode(true)
	palette_scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	palette_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	palette_scroll.custom_minimum_size = Vector2(0, 76)
	palette_scroll.gui_input.connect(_on_palette_area_gui_input)
	strip_col.add_child(palette_scroll)

	_palette_strip_row = HBoxContainer.new()
	_palette_strip_row.add_theme_constant_override("separation", 8)
	_palette_strip_row.mouse_filter = Control.MOUSE_FILTER_PASS
	_palette_strip_row.gui_input.connect(_on_palette_area_gui_input)
	palette_scroll.add_child(_palette_strip_row)

	# Tier 3: 하단 6버튼 액션바 (UNDO | REDO | 대칭 ON | 회전 0° | 덮어쓰기 OFF | 제거)
	var act_row := HBoxContainer.new()
	act_row.add_theme_constant_override("separation", 5)
	_bottom_action_panel = act_row
	root_col.add_child(act_row)

	# 1) UNDO
	_bottom_undo_btn = Button.new()
	_bottom_undo_btn.custom_minimum_size = Vector2(0, 56)
	_bottom_undo_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_bottom_undo_btn.size_flags_stretch_ratio = 0.68
	_bottom_undo_btn.focus_mode = Control.FOCUS_NONE
	_bottom_undo_btn.pressed.connect(func() -> void: undo())
	_apply_button_box(_bottom_undo_btn, Color(0.051, 0.094, 0.153, 0.95), Color(0.169, 0.278, 0.392, 0.94), 10, 4, 4, 1)
	var u_col := VBoxContainer.new()
	u_col.set_anchors_preset(Control.PRESET_FULL_RECT)
	u_col.alignment = BoxContainer.ALIGNMENT_CENTER
	u_col.add_theme_constant_override("separation", 1)
	u_col.mouse_filter = Control.MOUSE_FILTER_IGNORE
	u_col.add_child(VectorIcon.new().setup("act_undo", Color("cde0f2"), Vector2(18, 18)))
	var u_lbl := Label.new()
	u_lbl.text = "UNDO"
	u_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	u_lbl.add_theme_font_size_override("font_size", 12)
	u_lbl.add_theme_color_override("font_color", Color("d4e6f6"))
	u_col.add_child(u_lbl)
	_bottom_undo_btn.add_child(u_col)
	act_row.add_child(_bottom_undo_btn)

	# 2) REDO
	_bottom_redo_btn = Button.new()
	_bottom_redo_btn.custom_minimum_size = Vector2(0, 56)
	_bottom_redo_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_bottom_redo_btn.size_flags_stretch_ratio = 0.68
	_bottom_redo_btn.focus_mode = Control.FOCUS_NONE
	_bottom_redo_btn.pressed.connect(func() -> void: redo())
	_apply_button_box(_bottom_redo_btn, Color(0.051, 0.094, 0.153, 0.95), Color(0.169, 0.278, 0.392, 0.94), 10, 4, 4, 1)
	var r_col := VBoxContainer.new()
	r_col.set_anchors_preset(Control.PRESET_FULL_RECT)
	r_col.alignment = BoxContainer.ALIGNMENT_CENTER
	r_col.add_theme_constant_override("separation", 1)
	r_col.mouse_filter = Control.MOUSE_FILTER_IGNORE
	r_col.add_child(VectorIcon.new().setup("act_redo", Color("cde0f2"), Vector2(18, 18)))
	var r_lbl := Label.new()
	r_lbl.text = "REDO"
	r_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	r_lbl.add_theme_font_size_override("font_size", 12)
	r_lbl.add_theme_color_override("font_color", Color("d4e6f6"))
	r_col.add_child(r_lbl)
	_bottom_redo_btn.add_child(r_col)
	act_row.add_child(_bottom_redo_btn)

	# 3) 대칭 ON
	_bottom_sym_btn = Button.new()
	_bottom_sym_btn.custom_minimum_size = Vector2(0, 56)
	_bottom_sym_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_bottom_sym_btn.size_flags_stretch_ratio = 1.15
	_bottom_sym_btn.focus_mode = Control.FOCUS_NONE
	_bottom_sym_btn.pressed.connect(toggle_symmetry)
	var s_row := HBoxContainer.new()
	s_row.set_anchors_preset(Control.PRESET_FULL_RECT)
	s_row.alignment = BoxContainer.ALIGNMENT_CENTER
	s_row.add_theme_constant_override("separation", 4)
	s_row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_bottom_sym_icon = VectorIcon.new().setup("act_sym", Color("66ecff"), Vector2(18, 18))
	s_row.add_child(_bottom_sym_icon)
	_bottom_sym_label = Label.new()
	_bottom_sym_label.text = "대칭 ON"
	_bottom_sym_label.clip_text = false
	_bottom_sym_label.add_theme_font_size_override("font_size", 15)
	_bottom_sym_label.add_theme_color_override("font_color", Color("7ef2ff"))
	s_row.add_child(_bottom_sym_label)
	_bottom_sym_btn.add_child(s_row)
	act_row.add_child(_bottom_sym_btn)

	# (하단 큰 회전 버튼 제거: 회전은 공용 선택된 파트 창 내 L회전/R회전으로 통합)
	floating_rotate_btn = null
	big_rotate_btn = null

	# 4) 덮어쓰기 ON/OFF (제거 버튼 바로 왼쪽)
	_overwrite_btn = Button.new()
	_overwrite_btn.custom_minimum_size = Vector2(0, 56)
	_overwrite_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_overwrite_btn.size_flags_stretch_ratio = 1.18
	_overwrite_btn.focus_mode = Control.FOCUS_NONE
	_overwrite_btn.pressed.connect(toggle_overwrite_mode)
	var ov_row := HBoxContainer.new()
	ov_row.set_anchors_preset(Control.PRESET_FULL_RECT)
	ov_row.alignment = BoxContainer.ALIGNMENT_CENTER
	ov_row.add_theme_constant_override("separation", 4)
	ov_row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_overwrite_btn_icon = VectorIcon.new().setup("act_overwrite", Color("9cb4ca"), Vector2(18, 18))
	ov_row.add_child(_overwrite_btn_icon)
	_overwrite_btn_label = Label.new()
	_overwrite_btn_label.text = "덮어쓰기 OFF"
	_overwrite_btn_label.clip_text = false
	_overwrite_btn_label.add_theme_font_size_override("font_size", 14)
	_overwrite_btn_label.add_theme_color_override("font_color", Color("a8c0d6"))
	ov_row.add_child(_overwrite_btn_label)
	_overwrite_btn.add_child(ov_row)
	act_row.add_child(_overwrite_btn)

	# 6) 제거
	_remove_btn = Button.new()
	_remove_btn.custom_minimum_size = Vector2(0, 56)
	_remove_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_remove_btn.size_flags_stretch_ratio = 0.92
	_remove_btn.focus_mode = Control.FOCUS_NONE
	_remove_btn.pressed.connect(toggle_remove_mode)
	var rem_row := HBoxContainer.new()
	rem_row.set_anchors_preset(Control.PRESET_FULL_RECT)
	rem_row.alignment = BoxContainer.ALIGNMENT_CENTER
	rem_row.add_theme_constant_override("separation", 4)
	rem_row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	rem_row.add_child(VectorIcon.new().setup("act_trash", Color.WHITE, Vector2(18, 18)))
	_remove_btn_label = Label.new()
	_remove_btn_label.text = "제거"
	_remove_btn_label.clip_text = false
	_remove_btn_label.add_theme_font_size_override("font_size", 15)
	_remove_btn_label.add_theme_color_override("font_color", Color.WHITE)
	rem_row.add_child(_remove_btn_label)
	_remove_btn.add_child(rem_row)
	act_row.add_child(_remove_btn)

func _build_reinstall_floating_panel() -> void:
	# 왼쪽 하단 '구조' 탭 위 공용 '선택된 파트 창' (선택 파트 & 재설치 공용 · 회전/취소 버튼 내장)
	_reinstall_panel = PanelContainer.new()
	_reinstall_panel.visible = false
	_reinstall_panel.mouse_filter = Control.MOUSE_FILTER_STOP
	if _ui_theme != null:
		_reinstall_panel.theme = _ui_theme
	_reinstall_panel.add_theme_stylebox_override("panel", _make_panel_style(
		Color(0.055, 0.118, 0.184, 0.96),
		Color("52e8ff"),
		11, 8, 6, 2
	))
	_ui_layer.add_child(_reinstall_panel)

	var hbox := HBoxContainer.new()
	hbox.add_theme_constant_override("separation", 7)
	hbox.alignment = BoxContainer.ALIGNMENT_CENTER
	_reinstall_panel.add_child(hbox)

	_reinstall_card = PartSlotCard.new().setup("cosmo_armor", true, 0, false, 20.0)
	_reinstall_card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hbox.add_child(_reinstall_card)

	var info_col := VBoxContainer.new()
	info_col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	info_col.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	info_col.add_theme_constant_override("separation", 2)
	hbox.add_child(info_col)

	_reinstall_title_label = Label.new()
	_reinstall_title_label.text = ""
	_reinstall_title_label.clip_text = true
	_reinstall_title_label.add_theme_font_size_override("font_size", 15)
	_reinstall_title_label.add_theme_color_override("font_color", Color("eef8ff"))
	info_col.add_child(_reinstall_title_label)

	# 파트이름 옆 각도 텍스트는 표시하지 않음 (회전 상태는 아이콘 자체 회전으로 직관화)
	_reinstall_rot_label = Label.new()
	_reinstall_rot_label.text = "회전 0°"
	_reinstall_rot_label.visible = false
	info_col.add_child(_reinstall_rot_label)
	_rotate_btn_label = _reinstall_rot_label

	var btn_box := HBoxContainer.new()
	btn_box.add_theme_constant_override("separation", 5)
	btn_box.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	hbox.add_child(btn_box)

	_selected_part_rot_l_btn = Button.new()
	_selected_part_rot_l_btn.text = "L회전"
	_selected_part_rot_l_btn.custom_minimum_size = Vector2(54, 36)
	_selected_part_rot_l_btn.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_selected_part_rot_l_btn.focus_mode = Control.FOCUS_NONE
	_selected_part_rot_l_btn.add_theme_font_size_override("font_size", 13)
	_selected_part_rot_l_btn.add_theme_color_override("font_color", Color("e6f7ff"))
	_apply_button_box(_selected_part_rot_l_btn, Color(0.065, 0.155, 0.235, 0.96), Color("46d8ea"), 8, 6, 4, 1)
	_selected_part_rot_l_btn.pressed.connect(func() -> void: rotate_part(-1))
	btn_box.add_child(_selected_part_rot_l_btn)

	_selected_part_rot_r_btn = Button.new()
	_selected_part_rot_r_btn.text = "R회전"
	_selected_part_rot_r_btn.custom_minimum_size = Vector2(54, 36)
	_selected_part_rot_r_btn.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_selected_part_rot_r_btn.focus_mode = Control.FOCUS_NONE
	_selected_part_rot_r_btn.add_theme_font_size_override("font_size", 13)
	_selected_part_rot_r_btn.add_theme_color_override("font_color", Color("e6f7ff"))
	_apply_button_box(_selected_part_rot_r_btn, Color(0.065, 0.155, 0.235, 0.96), Color("46d8ea"), 8, 6, 4, 1)
	_selected_part_rot_r_btn.pressed.connect(func() -> void: rotate_part(1))
	btn_box.add_child(_selected_part_rot_r_btn)

# ==============================================================================
# 5. 우상단 ⚙ 설정 · 뷰 모드 · 도안 · 조립 도구 팝오버
# ==============================================================================

func _build_settings_drawer() -> void:
	_settings_panel = PanelContainer.new()
	_settings_panel.visible = false
	if _ui_theme != null:
		_settings_panel.theme = _ui_theme
	_settings_panel.add_theme_stylebox_override("panel", _make_panel_style(
		Color(0.035, 0.075, 0.135, 0.98),
		Color(0.28, 0.56, 0.78, 0.94),
		12, 10, 10, 2
	))
	_ui_layer.add_child(_settings_panel)

	var scroll := FlickScrollScript.new()
	scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_settings_panel.add_child(scroll)

	var vbox := VBoxContainer.new()
	vbox.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	vbox.add_theme_constant_override("separation", 8)
	scroll.add_child(vbox)

	var hdr := HBoxContainer.new()
	vbox.add_child(hdr)
	var htitle := Label.new()
	htitle.text = "빌드 설정 · 뷰 모드 · 도안"
	htitle.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	htitle.clip_text = true
	htitle.add_theme_font_size_override("font_size", 19)
	htitle.add_theme_color_override("font_color", Color("8ef8ff"))
	hdr.add_child(htitle)
	var close_b := _make_ctrl_btn(68, 38, func() -> void: set_open_drawer(""), 16)
	close_b.text = "닫기"
	hdr.add_child(close_b)

	# 미니 프리뷰 + 상태 줄
	var pbox := HBoxContainer.new()
	pbox.add_theme_constant_override("separation", 8)
	vbox.add_child(pbox)
	part_preview = PartPreviewCanvas.new()
	part_preview.preview_font = _ui_font
	part_preview.custom_minimum_size = Vector2(72, 64)
	pbox.add_child(part_preview)

	var st_col := VBoxContainer.new()
	st_col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	st_col.add_theme_constant_override("separation", 3)
	pbox.add_child(st_col)
	_stats_label = Label.new()
	_stats_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_stats_label.add_theme_font_size_override("font_size", 15)
	_stats_label.add_theme_color_override("font_color", Color("d8ecff"))
	st_col.add_child(_stats_label)
	_status_label = Label.new()
	_status_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_status_label.add_theme_font_size_override("font_size", 14)
	_status_label.add_theme_color_override("font_color", Color("ffd36e"))
	st_col.add_child(_status_label)

	var vhdr := Label.new()
	vhdr.text = "■ 뷰 모드 선택 (단축키 V / 1~4)"
	vhdr.add_theme_font_size_override("font_size", 16)
	vhdr.add_theme_color_override("font_color", Color("74f2ce"))
	vbox.add_child(vhdr)

	var vgrid := GridContainer.new()
	vgrid.columns = 2
	vgrid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	vgrid.add_theme_constant_override("h_separation", 6)
	vgrid.add_theme_constant_override("v_separation", 6)
	vbox.add_child(vgrid)
	for spec in VIEW_MODES:
		var vid := str(spec.id)
		var tvb := _make_ctrl_btn(0, 42, func() -> void:
			set_view_mode(vid)
			set_open_drawer(""), 16)
		tvb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		tvb.text = str(spec.title)
		vgrid.add_child(tvb)
		_tools_view_buttons[vid] = tvb

	var zbox := HBoxContainer.new()
	zbox.add_theme_constant_override("separation", 6)
	vbox.add_child(zbox)
	_zoom_slider = HSlider.new()
	_zoom_slider.min_value = 0.14
	_zoom_slider.max_value = 2.40
	_zoom_slider.step = 0.02
	_zoom_slider.value = 1.06
	_zoom_slider.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_zoom_slider.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_zoom_slider.value_changed.connect(func(v: float) -> void: set_camera_zoom(v, false))
	zbox.add_child(_zoom_slider)
	_zoom_fit_btn = _make_ctrl_btn(108, 40, fit_camera_to_ship, 16)
	_zoom_fit_btn.text = "맞춤 106%"
	zbox.add_child(_zoom_fit_btn)

	var bp_btn := _make_ctrl_btn(0, 46, func() -> void:
		set_open_drawer("")
		open_blueprint_modal(), 18)
	bp_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bp_btn.text = "도안 저장/로드 · 프리셋 (13종)"
	_apply_button_box(bp_btn, Color(0.10, 0.26, 0.42, 0.96), Color(0.42, 0.86, 1.0, 0.92), 9, 6, 5, 2)
	bp_btn.add_theme_color_override("font_color", Color("d8f8ff"))
	vbox.add_child(bp_btn)

	_catalog_btn = _make_ctrl_btn(0, 46, func() -> void:
		set_open_drawer("")
		open_catalog_modal(), 18)
	_catalog_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_apply_button_box(_catalog_btn, Color(0.24, 0.19, 0.08, 0.96), Color(0.96, 0.74, 0.30, 0.92), 9, 6, 5, 2)
	_catalog_btn.add_theme_color_override("font_color", Color("ffe49c"))
	vbox.add_child(_catalog_btn)

	var opt_grid := GridContainer.new()
	opt_grid.columns = 2
	opt_grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	opt_grid.add_theme_constant_override("h_separation", 6)
	opt_grid.add_theme_constant_override("v_separation", 6)
	vbox.add_child(opt_grid)

	_symmetry_btn = _make_ctrl_btn(0, 42, toggle_symmetry, 16)
	_symmetry_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	opt_grid.add_child(_symmetry_btn)

	_diagonal_btn = _make_ctrl_btn(0, 42, toggle_diagonal_45, 16)
	_diagonal_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	opt_grid.add_child(_diagonal_btn)

	_flight_btn = _make_ctrl_btn(0, 42, func() -> void:
		toggle_test_flight()
		set_open_drawer(""), 16)
	_flight_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	opt_grid.add_child(_flight_btn)

	var awire_btn := _make_ctrl_btn(0, 42, func() -> void:
		if player.interior != null:
			var st := player.interior.optimize_wire_gauges()
			ShipModel.save_player_blueprint(player.model)
			set_view_mode("power", false)
			_status_msg = "전력망 효율화 완료: 재료 %.0fkg (-%.0f%%)" % [
				float(st.get("total_metal_kg", 0.0)), float(st.get("metal_saved_pct", 0.0))
			]
			_update_preview_and_stats()
			set_open_drawer(""), 16)
	awire_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	awire_btn.text = "전력망 효율화"
	opt_grid.add_child(awire_btn)

	_orient_toggle_btn = _make_ctrl_btn(0, 42, func() -> void:
		if mode_switcher != null:
			mode_switcher.toggle_orientation()
		_sync_responsive_layout(), 16)
	_orient_toggle_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	opt_grid.add_child(_orient_toggle_btn)

	var reset_btn := _make_ctrl_btn(0, 42, func() -> void:
		reset_ship()
		set_open_drawer(""), 16)
	reset_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	reset_btn.text = "초기함선 복원"
	opt_grid.add_child(reset_btn)

# ==============================================================================
# 반응형 레이아웃 동기화 (가로 1280x720 · 세로 720x1280 / 540x1170 / 390x844 무잘림)
# ==============================================================================

func _sync_responsive_layout() -> void:
	var vp := get_viewport_rect().size
	var narrow := vp.x < 960.0 or ModeSwitcherScript.is_portrait_mode
	var ultra_narrow := vp.x < 500.0
	var header_h := 54.0 if not narrow else 56.0

	# 1) 상단 앱바
	if _header_panel != null:
		_header_panel.anchor_left = 0.0
		_header_panel.anchor_right = 1.0
		_header_panel.anchor_top = 0.0
		_header_panel.anchor_bottom = 0.0
		_header_panel.offset_left = 0.0
		_header_panel.offset_right = 0.0
		_header_panel.offset_top = 0.0
		_header_panel.offset_bottom = header_h
		if _header_title_label != null:
			_header_title_label.add_theme_font_size_override("font_size", 18 if ultra_narrow else 21)
		if _header_subtitle_label != null:
			_header_subtitle_label.add_theme_font_size_override("font_size", 13 if ultra_narrow else 15)

	# 2) 상단 텔레메트리 알약 바
	var pill_top := header_h + 8.0
	var pill_h := 42.0
	if _top_info_panel != null:
		if narrow:
			_top_info_panel.anchor_left = 0.0
			_top_info_panel.anchor_right = 1.0
			_top_info_panel.anchor_top = 0.0
			_top_info_panel.anchor_bottom = 0.0
			_top_info_panel.offset_left = 10.0
			_top_info_panel.offset_right = -10.0
		else:
			var pw := minf(760.0, vp.x - 160.0)
			_top_info_panel.anchor_left = 0.5
			_top_info_panel.anchor_right = 0.5
			_top_info_panel.anchor_top = 0.0
			_top_info_panel.anchor_bottom = 0.0
			_top_info_panel.offset_left = -pw * 0.5
			_top_info_panel.offset_right = pw * 0.5
		_top_info_panel.offset_top = pill_top
		_top_info_panel.offset_bottom = pill_top + pill_h
		if _top_info_hbox != null:
			_top_info_hbox.add_theme_constant_override("separation", 3 if ultra_narrow else (5 if vp.x < 620.0 else 10))
		var show_stat_icons := vp.x >= 480.0
		for sic in _top_info_icons:
			if sic != null:
				sic.visible = show_stat_icons
		var sfsz := 11 if ultra_narrow else (13 if vp.x < 620.0 else (15 if narrow else 17))
		for sl in [_stat_parts_val, _stat_mass_val, _stat_power_lbl, _stat_power_val, _stat_core_val]:
			if sl != null:
				sl.add_theme_font_size_override("font_size", sfsz)
		var core_over_lay := player != null and player.model != null and player.model.is_core_capacity_exceeded()
		_top_info_panel.add_theme_stylebox_override("panel", _make_panel_style(
			Color(0.16, 0.04, 0.07, 0.95) if core_over_lay else Color(0.043, 0.086, 0.141, 0.92),
			Color("ff5c77") if core_over_lay else Color(0.165, 0.278, 0.388, 0.92),
			22, 8 if ultra_narrow else (12 if narrow else 16), 6, 2 if core_over_lay else 1
		))

	# 2b) 크루 이동 영역 / 온도제어 16단계 범례 알약
	if _crew_legend_panel != null:
		var show_crew_leg := (view_mode == "crew_walk") and not is_modal_open()
		var show_thermal_leg := (view_mode == "cooling") and not is_modal_open()
		var show_leg := show_crew_leg or show_thermal_leg
		_crew_legend_panel.visible = show_leg
		if _view_mode_legend_box != null:
			_view_mode_legend_box.visible = show_crew_leg
		if _thermal_legend_box != null:
			_thermal_legend_box.visible = show_thermal_leg
		_crew_legend_panel.add_theme_stylebox_override("panel", _make_panel_style(
			Color(0.055, 0.065, 0.115, 0.94) if show_thermal_leg else Color(0.035, 0.085, 0.145, 0.93),
			Color(0.96, 0.44, 0.28, 0.84) if show_thermal_leg else Color(0.24, 0.78, 0.62, 0.80),
			16, 12, 5, 1
		))
		var leg_top := pill_top + pill_h + 6.0
		if narrow:
			_crew_legend_panel.anchor_left = 0.0
			_crew_legend_panel.anchor_right = 1.0
			_crew_legend_panel.offset_left = 10.0
			_crew_legend_panel.offset_right = -10.0
		else:
			var lw := minf(540.0, vp.x - 160.0)
			_crew_legend_panel.anchor_left = 0.5
			_crew_legend_panel.anchor_right = 0.5
			_crew_legend_panel.offset_left = -lw * 0.5
			_crew_legend_panel.offset_right = lw * 0.5
		_crew_legend_panel.anchor_top = 0.0
		_crew_legend_panel.anchor_bottom = 0.0
		_crew_legend_panel.offset_top = leg_top
		_crew_legend_panel.offset_bottom = leg_top + 32.0

	# 3) 우측 플로팅 + / - / 뷰 버튼 및 뷰모드 팝오버
	var has_top_legend := (view_mode == "crew_walk" or view_mode == "cooling")
	var rail_top := (pill_top + pill_h + (44.0 if has_top_legend else 10.0)) if narrow else (header_h + 10.0)
	if _zoom_panel != null:
		_zoom_panel.visible = not is_modal_open() and open_drawer not in ["tools", "manage"]
		_zoom_panel.anchor_left = 1.0
		_zoom_panel.anchor_right = 1.0
		_zoom_panel.anchor_top = 0.0
		_zoom_panel.anchor_bottom = 0.0
		_zoom_panel.offset_left = -58.0
		_zoom_panel.offset_right = -12.0
		_zoom_panel.offset_top = rail_top
		_zoom_panel.offset_bottom = rail_top + 154.0

	if _bulkhead_upgrade_panel != null:
		_bulkhead_upgrade_panel.visible = not is_modal_open() and not test_flight_active and open_drawer not in ["tools", "manage"]
		var bh_w := 234.0 if ultra_narrow else (250.0 if narrow else 264.0)
		var bh_btn_h := 32.0 if ultra_narrow else 35.0
		var bh_h := bh_btn_h * 2.0 + 18.0
		var bh_top := pill_top + pill_h + (44.0 if has_top_legend else 10.0)
		_bulkhead_upgrade_panel.anchor_left = 0.0
		_bulkhead_upgrade_panel.anchor_right = 0.0
		_bulkhead_upgrade_panel.anchor_top = 0.0
		_bulkhead_upgrade_panel.anchor_bottom = 0.0
		_bulkhead_upgrade_panel.offset_left = 10.0
		_bulkhead_upgrade_panel.offset_right = 10.0 + bh_w
		_bulkhead_upgrade_panel.offset_top = bh_top
		_bulkhead_upgrade_panel.offset_bottom = bh_top + bh_h
		for b_btn in [_bulkhead_upg_btn, _fire_door_upg_btn]:
			if b_btn != null:
				b_btn.custom_minimum_size = Vector2(0, bh_btn_h)
				b_btn.add_theme_font_size_override("font_size", 11 if ultra_narrow else 13)
		_sync_bulkhead_upgrade_panel()

	if _view_mode_panel != null:
		var vmp_w := minf(420.0, vp.x - 74.0)
		_view_mode_panel.anchor_left = 1.0
		_view_mode_panel.anchor_right = 1.0
		_view_mode_panel.anchor_top = 0.0
		_view_mode_panel.anchor_bottom = 0.0
		_view_mode_panel.offset_right = -64.0
		_view_mode_panel.offset_left = -64.0 - vmp_w
		_view_mode_panel.offset_top = rail_top + 104.0
		_view_mode_panel.offset_bottom = rail_top + 156.0
		for spec in VIEW_MODES:
			var vb: Button = _view_mode_buttons.get(str(spec.id), null)
			if vb != null:
				vb.text = str(spec.short) if vmp_w < 390.0 else str(spec.label)
				vb.add_theme_font_size_override("font_size", 13 if ultra_narrow else 15)

	# 4) 하단 3단 시안 고정 도크 (멀티셀 부품 실제 비율·회전 크기 반영)
	var unit_px := _palette_unit_cell_px()
	var strip_scroll_h := roundf(unit_px * 3.0 + 14.0)
	var dock_h := 268.0 if narrow else 246.0
	if ultra_narrow:
		dock_h = 242.0
	if _bottom_dock_panel != null:
		_bottom_dock_panel.visible = not is_modal_open() and not test_flight_active
		if narrow:
			_bottom_dock_panel.anchor_left = 0.0
			_bottom_dock_panel.anchor_right = 1.0
			_bottom_dock_panel.offset_left = 10.0
			_bottom_dock_panel.offset_right = -10.0
		else:
			var dw := minf(840.0, vp.x - 24.0)
			_bottom_dock_panel.anchor_left = 0.5
			_bottom_dock_panel.anchor_right = 0.5
			_bottom_dock_panel.offset_left = -dw * 0.5
			_bottom_dock_panel.offset_right = dw * 0.5
		_bottom_dock_panel.anchor_top = 1.0
		_bottom_dock_panel.anchor_bottom = 1.0
		_bottom_dock_panel.offset_top = -10.0 - dock_h
		_bottom_dock_panel.offset_bottom = -10.0

		var tab_h := 38.0 if (not narrow or ultra_narrow) else 42.0
		for cid in _palette_filter_buttons:
			var tb: Button = _palette_filter_buttons[cid]
			tb.custom_minimum_size = Vector2(0, tab_h)
			var meta: Dictionary = _palette_filter_icons[cid]
			var lbl: Label = meta.label
			var ic: VectorIcon = meta.icon
			lbl.add_theme_font_size_override("font_size", 13 if ultra_narrow else 16)
			ic.visible = vp.x >= 380.0

		if palette_scroll != null:
			palette_scroll.custom_minimum_size = Vector2(0, strip_scroll_h)
		_refresh_palette_transforms()

		var act_h := 50.0 if (not narrow or ultra_narrow) else 56.0
		for ab in [_bottom_undo_btn, _bottom_redo_btn, _bottom_sym_btn, _overwrite_btn, _remove_btn]:
			if ab != null:
				ab.custom_minimum_size = Vector2(0, act_h)
		if _bottom_sym_label != null:
			_bottom_sym_label.add_theme_font_size_override("font_size", 12 if ultra_narrow else 15)
		if _overwrite_btn_label != null:
			_overwrite_btn_label.add_theme_font_size_override("font_size", 11 if ultra_narrow else 14)
		if _overwrite_btn_icon != null:
			_overwrite_btn_icon.visible = vp.x >= 460.0
		if _remove_btn_label != null:
			_remove_btn_label.add_theme_font_size_override("font_size", 13 if ultra_narrow else 15)

	# 4b) 왼쪽 하단 '구조' 카테고리 탭 바로 위 공용 '선택된 파트 창' 배치 (아이콘 축소 없음 · L회전/R회전 내장)
	if _reinstall_panel != null and _bottom_dock_panel != null:
		var show_sel := (not get_active_place_kind().is_empty()) and not remove_mode and not is_modal_open() and not test_flight_active
		_reinstall_panel.visible = show_sel
		var card_sz := _reinstall_card.custom_minimum_size if _reinstall_card != null else Vector2(44.0, 44.0)
		var rp_w := minf(maxf(332.0 if not ultra_narrow else 274.0, card_sz.x + (280.0 if not ultra_narrow else 218.0)), vp.x - 24.0)
		var rp_h := maxf(68.0, card_sz.y + 18.0)
		_reinstall_panel.anchor_left = _bottom_dock_panel.anchor_left
		_reinstall_panel.anchor_right = _bottom_dock_panel.anchor_left
		_reinstall_panel.offset_left = _bottom_dock_panel.offset_left
		_reinstall_panel.offset_right = _bottom_dock_panel.offset_left + rp_w
		_reinstall_panel.anchor_top = 1.0
		_reinstall_panel.anchor_bottom = 1.0
		_reinstall_panel.offset_bottom = _bottom_dock_panel.offset_top - 8.0
		_reinstall_panel.offset_top = _reinstall_panel.offset_bottom - rp_h
		var btn_w := 46.0 if ultra_narrow else 54.0
		var btn_h := 32.0 if ultra_narrow else 36.0
		var btn_fsz := 12 if ultra_narrow else 13
		for sb in [_selected_part_rot_l_btn, _selected_part_rot_r_btn]:
			if sb != null:
				sb.custom_minimum_size = Vector2(btn_w, btn_h)
				sb.add_theme_font_size_override("font_size", btn_fsz)

	# 5) 우상단 ⚙ 설정 팝오버
	if _settings_panel != null:
		var sw := minf(400.0, vp.x - 20.0)
		var sh := minf(470.0, maxf(200.0, vp.y - header_h - 24.0))
		_settings_panel.anchor_left = 1.0
		_settings_panel.anchor_right = 1.0
		_settings_panel.anchor_top = 0.0
		_settings_panel.anchor_bottom = 0.0
		_settings_panel.offset_left = -10.0 - sw
		_settings_panel.offset_right = -10.0
		_settings_panel.offset_top = header_h + 8.0
		_settings_panel.offset_bottom = header_h + 8.0 + sh

	if _orient_toggle_btn != null:
		_orient_toggle_btn.text = "화면: 세로 -> 가로" if ModeSwitcherScript.is_portrait_mode else "화면: 가로 -> 세로"

	# 6) 모달 반응형 배치
	if _blueprint_modal != null:
		if narrow:
			_blueprint_modal.anchor_left = 0.0
			_blueprint_modal.anchor_right = 1.0
			_blueprint_modal.anchor_top = 0.0
			_blueprint_modal.anchor_bottom = 1.0
			_blueprint_modal.offset_left = 10.0
			_blueprint_modal.offset_right = -10.0
			_blueprint_modal.offset_top = header_h + 8.0
			_blueprint_modal.offset_bottom = -14.0
		else:
			var bw := minf(960.0, vp.x - 24.0)
			var bh := minf(620.0, vp.y - header_h - 20.0)
			_blueprint_modal.anchor_left = 0.5
			_blueprint_modal.anchor_right = 0.5
			_blueprint_modal.anchor_top = 0.5
			_blueprint_modal.anchor_bottom = 0.5
			_blueprint_modal.offset_left = -bw * 0.5
			_blueprint_modal.offset_right = bw * 0.5
			_blueprint_modal.offset_top = -bh * 0.5 + header_h * 0.3
			_blueprint_modal.offset_bottom = bh * 0.5 + header_h * 0.3

	if _catalog_modal != null:
		var cw := (vp.x - 20.0) if narrow else minf(1060.0, vp.x - 24.0)
		if narrow:
			_catalog_modal.anchor_left = 0.0
			_catalog_modal.anchor_right = 1.0
			_catalog_modal.anchor_top = 0.0
			_catalog_modal.anchor_bottom = 1.0
			_catalog_modal.offset_left = 10.0
			_catalog_modal.offset_right = -10.0
			_catalog_modal.offset_top = header_h + 8.0
			_catalog_modal.offset_bottom = -14.0
		else:
			var ch := minf(630.0, vp.y - header_h - 20.0)
			_catalog_modal.anchor_left = 0.5
			_catalog_modal.anchor_right = 0.5
			_catalog_modal.anchor_top = 0.5
			_catalog_modal.anchor_bottom = 0.5
			_catalog_modal.offset_left = -cw * 0.5
			_catalog_modal.offset_right = cw * 0.5
			_catalog_modal.offset_top = -ch * 0.5 + header_h * 0.3
			_catalog_modal.offset_bottom = ch * 0.5 + header_h * 0.3
		if _catalog_filter_grid != null:
			_catalog_filter_grid.columns = 3 if (narrow or cw < 860.0) else 6
		if _catalog_title_label != null:
			var cnt_str := "%d/%d" % [PartCatalogScript.enabled_count(), PartCatalogScript.ENTRIES.size()]
			_catalog_title_label.text = ("파트 목록 편집 (%s)" % cnt_str) if (narrow or cw < 820.0) else ("코스모티어 조립 파트 목록표 · 사용 편집 (%s)" % cnt_str)
		if _catalog_col_hdr != null:
			_catalog_col_hdr.visible = (not narrow and cw >= 880.0)
		if _catalog_backdrop != null and _catalog_backdrop.visible:
			_rebuild_catalog_table()

	if mode_switcher != null and _header_back_btn != null:
		mode_switcher.external_trigger_rect = _header_back_btn.get_global_rect()

func _apply_ship_build_rotation() -> void:
	if player == null or player.model == null:
		return
	player.rotation = -PI * 0.5 + (PI * 0.25 if player.model.diagonal_45 else 0.0)

func set_camera_zoom(z_val: float, sync_slider: bool = true) -> void:
	if camera == null:
		return
	var clamped := clampf(z_val, 0.14, 2.40)
	camera.zoom = Vector2(clamped, clamped)
	if sync_slider and _zoom_slider != null:
		_zoom_slider.set_value_no_signal(clamped)
	if _zoom_fit_btn != null:
		_zoom_fit_btn.text = "맞춤 %d%%" % roundi(clamped * 100.0)
	queue_redraw()

func fit_camera_to_ship() -> void:
	if camera == null or player == null:
		return
	var vp := get_viewport_rect().size
	var narrow := vp.x < 960.0 or ModeSwitcherScript.is_portrait_mode
	var top_reserved := (118.0 if narrow else 108.0) + (38.0 if (view_mode == "crew_walk" or view_mode == "cooling") else 0.0)
	var bot_reserved := 274.0 if narrow else 256.0
	var usable_w := maxf(240.0, vp.x - 96.0)
	var usable_h := maxf(200.0, vp.y - top_reserved - bot_reserved)
	var ship_diam := maxf(230.0, (player.hull_bound_radius + 76.0) * 2.0)
	var yb := get_symmetry_axis_world_y_bounds()
	var axis_h := maxf(ship_diam, (yb.y - (yb.x - 20.0)) + 44.0)
	var target_z := clampf(minf(usable_w / ship_diam, usable_h / axis_h), 0.14, 1.24)
	var ship_mid_y_off := (yb.x + yb.y) * 0.5 - player.global_position.y
	var vertical_bias := (bot_reserved - top_reserved) * 0.5 / maxf(target_z, 0.14)
	camera.offset = Vector2(0.0, ship_mid_y_off + vertical_bias)
	set_camera_zoom(target_z)

# ==============================================================================
# 뷰 모드 제어 & 팔레트 슬롯 구성
# ==============================================================================

func _view_mode_title(mode_id: String) -> String:
	for spec in VIEW_MODES:
		if str(spec.id) == mode_id:
			return str(spec.title)
	return "내부 단면"

func set_view_mode(mode_id: String, announce: bool = true) -> void:
	if mode_id == "thermal":
		mode_id = "cooling"
	var valid := false
	for spec in VIEW_MODES:
		if str(spec.id) == mode_id:
			valid = true
			break
	if not valid:
		mode_id = "interior"
	view_mode = mode_id
	if player != null:
		player.set_render_view_mode(view_mode)
	_sync_view_mode_buttons()
	_sync_responsive_layout()
	if announce:
		match view_mode:
			"interior":
				_status_msg = "뷰 모드: 내부 단면 (V 전환)"
			"exterior":
				_status_msg = "뷰 모드: 외장 지붕 (V 전환)"
			"crew_walk":
				_status_msg = "뷰 모드: 크루 이동 영역 · 이동 가능 구역을 확인하세요"
			"power":
				_status_msg = "뷰 모드: 전력망 표시 (V 전환)"
			"cooling":
				_status_msg = "뷰 모드: 온도제어 · 16단계 청→적 열화상 오버레이 (V 전환)"
	_update_preview_and_stats()
	queue_redraw()

func cycle_view_mode() -> void:
	var idx := 0
	for i in VIEW_MODES.size():
		if str(VIEW_MODES[i].id) == view_mode:
			idx = i
			break
	set_view_mode(str(VIEW_MODES[(idx + 1) % VIEW_MODES.size()].id), true)

func get_crew_walkability_summary() -> Dictionary:
	if player == null or player.interior == null:
		return {}
	return player.interior.compute_crew_walkability()

func _sync_view_mode_buttons() -> void:
	for spec in VIEW_MODES:
		var vid := str(spec.id)
		var active := (vid == view_mode)
		var accent: Color = spec.color
		for dict in [_view_mode_buttons, _tools_view_buttons]:
			var b: Button = dict.get(vid, null)
			if b != null:
				_apply_button_box(
					b,
					Color(accent.r * 0.26, accent.g * 0.28, accent.b * 0.32, 0.96) if active else Color(0.06, 0.11, 0.19, 0.92),
					accent if active else Color(0.24, 0.39, 0.54, 0.72),
					8, 6, 4, 2 if active else 1
				)
				b.add_theme_color_override("font_color", Color.WHITE if active else Color("b8d2e8"))
	if _view_quick_icon != null:
		_view_quick_icon.set_tint(Color("48f5a8") if view_mode == "crew_walk" else (Color("ffd466") if view_mode != "interior" else Color("cfe4f7")))

func toggle_drawer(name_id: String) -> void:
	set_open_drawer("" if open_drawer == name_id else name_id)

func set_open_drawer(name_id: String) -> void:
	open_drawer = name_id
	clear_mouse_hover()
	_sync_drawer_visibility()
	_sync_responsive_layout()

func _sync_drawer_visibility() -> void:
	var settings_open := (open_drawer == "tools" or open_drawer == "manage")
	if _settings_panel != null:
		_settings_panel.visible = settings_open and not is_modal_open()
	if _view_mode_panel != null:
		_view_mode_panel.visible = (open_drawer == "view") and not is_modal_open()
	if _zoom_panel != null:
		_zoom_panel.visible = not settings_open and not is_modal_open()
	if _bulkhead_upgrade_panel != null:
		_bulkhead_upgrade_panel.visible = not settings_open and not is_modal_open() and not test_flight_active

func _part_display_title(kind: String) -> String:
	if TACTICAL_PART_TITLES.has(kind):
		return str(TACTICAL_PART_TITLES[kind])
	for entry in PartCatalogScript.ENTRIES:
		if str(entry.kind) == kind:
			return str(entry.label)
	var spec := BalanceData.module_spec(kind)
	return str(spec.get("label", kind))

func _ordered_entries_for_category(cat_id: String) -> Array[Dictionary]:
	var enabled := PartCatalogScript.enabled_entries()
	var filtered: Array[Dictionary] = []
	for item in enabled:
		if cat_id == "all" or str(item.category) == cat_id:
			filtered.append(item)
	if cat_id != "defense":
		return filtered
	var by_kind: Dictionary = {}
	for item in filtered:
		by_kind[str(item.kind)] = item
	var ordered: Array[Dictionary] = []
	var used: Dictionary = {}
	for k in DEFENSE_PRIORITY_ORDER:
		if by_kind.has(k):
			ordered.append(by_kind[k])
			used[k] = true
	for item in filtered:
		var ik := str(item.kind)
		if not used.has(ik):
			ordered.append(item)
	return ordered

func _palette_unit_cell_px() -> float:
	var vp := get_viewport_rect().size
	var narrow := vp.x < 960.0 or ModeSwitcherScript.is_portrait_mode
	var ultra_narrow := vp.x < 500.0
	return 25.0 if ultra_narrow else (26.0 if not narrow else 30.0)

func _refresh_palette_transforms() -> void:
	# 회전 버튼 회전 시 45° 함체 회전 상태는 고려하지 않고 순수 0°/90°/180°/270° 표시
	var unit_px := _palette_unit_cell_px()
	for k in _part_buttons:
		var card := _part_buttons[k] as PartSlotCard
		if card != null:
			card.update_transform(quarter_turn, false, unit_px)
	_sync_reinstall_badge()

func _rebuild_palette_buttons() -> void:
	if _palette_strip_row == null:
		return
	for child in _palette_strip_row.get_children():
		child.queue_free()
	_part_buttons.clear()

	# 카테고리 탭 골드 하이라이트 동기화
	for cid in _palette_filter_buttons:
		var tb: Button = _palette_filter_buttons[cid]
		var active: bool = (cid == _palette_filter)
		_apply_button_box(
			tb,
			Color(0.21, 0.15, 0.07, 0.96) if active else Color(0.047, 0.086, 0.145, 0.94),
			Color("f0ad3e") if active else Color(0.16, 0.26, 0.37, 0.90),
			9, 6, 4, 2 if active else 1
		)
		var meta: Dictionary = _palette_filter_icons[cid]
		(meta.icon as VectorIcon).set_tint(Color("f5b544") if active else Color("b4cbe0"))
		(meta.label as Label).add_theme_color_override("font_color", Color("ffd984") if active else Color("d0e2f2"))

	var all_enabled := PartCatalogScript.enabled_entries()
	if not selected_kind.is_empty():
		var selected_still_valid := false
		for item in all_enabled:
			if str(item.kind) == selected_kind:
				selected_still_valid = true
				break
		if not selected_still_valid and not all_enabled.is_empty():
			selected_kind = str(all_enabled[0].kind)

	var unit_px := _palette_unit_cell_px()

	var visible_items := _ordered_entries_for_category(_palette_filter)
	for item in visible_items:
		var kind := str(item.kind)
		var card := PartSlotCard.new().setup(kind, not remove_mode and kind == selected_kind, quarter_turn, false, unit_px)
		card.slot_pressed.connect(func(picked: String) -> void: select_part_kind(picked))
		_palette_strip_row.add_child(card)
		_part_buttons[kind] = card

	if _catalog_btn != null:
		_catalog_btn.text = "파트 목록 편집 (%d/%d)" % [PartCatalogScript.enabled_count(), PartCatalogScript.ENTRIES.size()]
	_refresh_palette_highlights()
	_update_preview_and_stats()

# ==============================================================================
# 모달 1: 도안 저장 / 로드 · 프리셋 함선
# ==============================================================================

func _build_blueprint_modal() -> void:
	_blueprint_backdrop = ColorRect.new()
	_blueprint_backdrop.set_anchors_preset(Control.PRESET_FULL_RECT)
	_blueprint_backdrop.color = Color(0.01, 0.03, 0.07, 0.80)
	_blueprint_backdrop.visible = false
	_ui_layer.add_child(_blueprint_backdrop)

	_blueprint_modal = PanelContainer.new()
	if _ui_theme != null:
		_blueprint_modal.theme = _ui_theme
	_blueprint_modal.add_theme_stylebox_override("panel", _make_panel_style(Color(0.04, 0.08, 0.15, 0.98), Color(0.34, 0.78, 0.96, 0.94), 14, 14, 14, 2))
	_blueprint_backdrop.add_child(_blueprint_modal)

	var root := VBoxContainer.new()
	root.add_theme_constant_override("separation", 10)
	_blueprint_modal.add_child(root)

	var header := HBoxContainer.new()
	header.add_theme_constant_override("separation", 8)
	root.add_child(header)
	var title := Label.new()
	title.text = "도안 저장/로드 · 프리셋"
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	title.clip_text = true
	title.add_theme_font_size_override("font_size", 23)
	title.add_theme_color_override("font_color", Color("8ef8ff"))
	header.add_child(title)

	var reset_btn := _make_ctrl_btn(98, 42, func() -> void:
		reset_ship()
		close_modals(), 18)
	reset_btn.text = "초기함선"
	header.add_child(reset_btn)

	var close_btn := _make_ctrl_btn(74, 42, close_modals, 18)
	close_btn.text = "닫기"
	header.add_child(close_btn)

	var name_row := HBoxContainer.new()
	name_row.add_theme_constant_override("separation", 8)
	root.add_child(name_row)
	var name_lbl := Label.new()
	name_lbl.text = "이름:"
	name_lbl.add_theme_font_size_override("font_size", 19)
	name_lbl.add_theme_color_override("font_color", Color("c8e8ff"))
	name_row.add_child(name_lbl)

	_blueprint_name_input = LineEdit.new()
	_blueprint_name_input.placeholder_text = "저장할 도안 이름 (선택)"
	_blueprint_name_input.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_blueprint_name_input.custom_minimum_size = Vector2(0, 44)
	_blueprint_name_input.add_theme_font_size_override("font_size", 18)
	name_row.add_child(_blueprint_name_input)

	_blueprint_scroll = FlickScrollScript.new()
	_blueprint_scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_blueprint_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	root.add_child(_blueprint_scroll)

	_blueprint_content = VBoxContainer.new()
	_blueprint_content.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_blueprint_content.add_theme_constant_override("separation", 8)
	_blueprint_scroll.add_child(_blueprint_content)

func open_blueprint_modal() -> void:
	set_open_drawer("")
	if _catalog_backdrop != null:
		_catalog_backdrop.visible = false
	_rebuild_blueprint_modal_list()
	if _blueprint_backdrop != null:
		_blueprint_backdrop.visible = true
	_sync_drawer_visibility()
	_sync_responsive_layout()
	call_deferred("_sync_responsive_layout")

func _rebuild_blueprint_modal_list() -> void:
	if _blueprint_content == null:
		return
	for c in _blueprint_content.get_children():
		c.queue_free()

	# 1) 내가 저장한 프리셋(사용자 도안 슬롯)을 맨 위에 우선 표시 (저장된 슬롯 -> 빈 슬롯 순)
	var slots := BlueprintLibraryScript.list_slots()
	var filled_slots: Array[Dictionary] = []
	var empty_slots: Array[Dictionary] = []
	for s in slots:
		if bool(s.get("filled", false)):
			filled_slots.append(s)
		else:
			empty_slots.append(s)
	var ordered_slots: Array[Dictionary] = []
	ordered_slots.append_array(filled_slots)
	ordered_slots.append_array(empty_slots)

	var sec_slots := Label.new()
	sec_slots.name = "UserSlotsHeader"
	sec_slots.text = "■ 내 저장 프리셋 (%d / %d칸)" % [filled_slots.size(), slots.size()]
	sec_slots.add_theme_font_size_override("font_size", 21)
	sec_slots.add_theme_color_override("font_color", Color("8ef8ff"))
	_blueprint_content.add_child(sec_slots)

	for slot in ordered_slots:
		var idx := int(slot.get("index", 1))
		var filled := bool(slot.get("filled", false))
		var sname := str(slot.get("name", "슬롯 %d" % idx))
		var scount := int(slot.get("part_count", 0))
		var sdiag := bool(slot.get("diagonal_45", false))

		var card := PanelContainer.new()
		card.name = "UserSlotCard_%d" % idx
		card.mouse_filter = Control.MOUSE_FILTER_PASS
		card.add_theme_stylebox_override("panel", _make_panel_style(
			Color(0.07, 0.16, 0.26, 0.96) if filled else Color(0.05, 0.10, 0.17, 0.94),
			Color(0.42, 0.88, 1.0, 0.85) if filled else Color(0.32, 0.58, 0.78, 0.62),
			9, 8
		))
		_blueprint_content.add_child(card)

		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 6)
		card.add_child(row)

		var lbl := Label.new()
		lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		if filled:
			lbl.text = "[슬롯 %d] %s · %d파트%s" % [idx, sname, scount, " · 45°" if sdiag else ""]
			lbl.add_theme_color_override("font_color", Color("eaf8ff"))
		else:
			lbl.text = "[슬롯 %d] 비어 있음" % idx
			lbl.add_theme_color_override("font_color", Color("7a9ab2"))
		lbl.add_theme_font_size_override("font_size", 18)
		row.add_child(lbl)

		var save_b := _make_ctrl_btn(66, 44, func() -> void:
			var custom := _blueprint_name_input.text if _blueprint_name_input != null else ""
			save_blueprint_slot(idx, custom)
			_rebuild_blueprint_modal_list(), 17)
		save_b.text = "저장"
		save_b.mouse_filter = Control.MOUSE_FILTER_PASS
		row.add_child(save_b)

		var load_b := _make_ctrl_btn(66, 44, func() -> void:
			if load_blueprint_slot(idx):
				close_modals(), 17)
		load_b.text = "로드"
		load_b.disabled = not filled
		load_b.mouse_filter = Control.MOUSE_FILTER_PASS
		row.add_child(load_b)

		var del_b := _make_ctrl_btn(64, 44, func() -> void:
			BlueprintLibraryScript.delete_slot(idx)
			_status_msg = "도안 슬롯 %d 삭제 완료" % idx
			_update_preview_and_stats()
			_rebuild_blueprint_modal_list(), 17)
		del_b.text = "삭제"
		del_b.disabled = not filled
		del_b.mouse_filter = Control.MOUSE_FILTER_PASS
		row.add_child(del_b)

	# 2) 기본 제공 프리셋 함선 (13종)
	var sec_presets := Label.new()
	sec_presets.name = "BuiltinPresetsHeader"
	sec_presets.text = "■ 기본 프리셋 함선 (13종)"
	sec_presets.add_theme_font_size_override("font_size", 21)
	sec_presets.add_theme_color_override("font_color", Color("ffd36e"))
	_blueprint_content.add_child(sec_presets)

	for preset in BlueprintLibraryScript.get_presets():
		var pid := str(preset.get("id", ""))
		var pname := str(preset.get("name", pid))
		var pdesc := str(preset.get("desc", ""))
		var pdiag := bool(preset.get("diagonal_45", false))
		var pcount := (preset.get("parts", []) as Array).size()

		var card := PanelContainer.new()
		card.mouse_filter = Control.MOUSE_FILTER_PASS
		card.add_theme_stylebox_override("panel", _make_panel_style(Color(0.06, 0.12, 0.21, 0.94), Color(0.28, 0.65, 0.88, 0.72), 9, 9))
		_blueprint_content.add_child(card)

		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 8)
		card.add_child(row)

		var info := VBoxContainer.new()
		info.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(info)

		var l1 := Label.new()
		l1.text = "%s · %d파트%s" % [pname, pcount, " · 45°" if pdiag else ""]
		l1.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		l1.add_theme_font_size_override("font_size", 19)
		l1.add_theme_color_override("font_color", Color("9ef8ff") if pdiag else Color.WHITE)
		info.add_child(l1)

		var l2 := Label.new()
		l2.text = pdesc
		l2.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		l2.add_theme_font_size_override("font_size", 16)
		l2.add_theme_color_override("font_color", Color("a8cce2"))
		info.add_child(l2)

		var load_btn := _make_ctrl_btn(108, 48, func() -> void:
			load_preset(pid)
			close_modals(), 18)
		load_btn.text = "불러오기"
		load_btn.mouse_filter = Control.MOUSE_FILTER_PASS
		_apply_button_box(load_btn, Color(0.10, 0.34, 0.50, 0.96), Color(0.45, 0.94, 1.0, 0.96), 8, 6, 5, 2)
		load_btn.add_theme_color_override("font_color", Color.WHITE)
		row.add_child(load_btn)

# ==============================================================================
# 모달 2: 파트 목록표 · 사용 유무 편집모드
# ==============================================================================

func _build_catalog_modal() -> void:
	_catalog_backdrop = ColorRect.new()
	_catalog_backdrop.set_anchors_preset(Control.PRESET_FULL_RECT)
	_catalog_backdrop.color = Color(0.01, 0.03, 0.07, 0.82)
	_catalog_backdrop.visible = false
	_ui_layer.add_child(_catalog_backdrop)

	_catalog_modal = PanelContainer.new()
	if _ui_theme != null:
		_catalog_modal.theme = _ui_theme
	_catalog_modal.add_theme_stylebox_override("panel", _make_panel_style(Color(0.04, 0.08, 0.14, 0.98), Color(0.96, 0.74, 0.30, 0.94), 14, 14, 14, 2))
	_catalog_backdrop.add_child(_catalog_modal)

	var root := VBoxContainer.new()
	root.add_theme_constant_override("separation", 8)
	_catalog_modal.add_child(root)

	var header := HBoxContainer.new()
	header.add_theme_constant_override("separation", 6)
	root.add_child(header)

	_catalog_title_label = Label.new()
	_catalog_title_label.text = "파트 목록 편집"
	_catalog_title_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_catalog_title_label.clip_text = true
	_catalog_title_label.add_theme_font_size_override("font_size", 22)
	_catalog_title_label.add_theme_color_override("font_color", Color("ffe08c"))
	header.add_child(_catalog_title_label)

	_catalog_summary_label = Label.new()
	_catalog_summary_label.visible = false
	header.add_child(_catalog_summary_label)

	var all_on_btn := _make_ctrl_btn(84, 42, func() -> void:
		PartCatalogScript.set_all_enabled(true)
		_rebuild_palette_buttons()
		_rebuild_catalog_table(), 17)
	all_on_btn.text = "전체사용"
	header.add_child(all_on_btn)

	var def_btn := _make_ctrl_btn(74, 42, func() -> void:
		PartCatalogScript.reset_defaults()
		_rebuild_palette_buttons()
		_rebuild_catalog_table(), 17)
	def_btn.text = "기본값"
	header.add_child(def_btn)

	var close_btn := _make_ctrl_btn(68, 42, close_modals, 17)
	close_btn.text = "닫기"
	header.add_child(close_btn)

	_catalog_filter_grid = GridContainer.new()
	_catalog_filter_grid.columns = 6
	_catalog_filter_grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_catalog_filter_grid.add_theme_constant_override("h_separation", 6)
	_catalog_filter_grid.add_theme_constant_override("v_separation", 6)
	root.add_child(_catalog_filter_grid)
	for cat in PartCatalogScript.CATEGORIES:
		var cid := str(cat.id)
		var fb := _make_ctrl_btn(0, 42, func() -> void:
			_catalog_filter = cid
			_rebuild_catalog_table(), 17)
		fb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		fb.text = str(cat.label)
		_catalog_filter_grid.add_child(fb)
		_catalog_filter_buttons[cid] = fb

	_catalog_col_hdr = PanelContainer.new()
	_catalog_col_hdr.add_theme_stylebox_override("panel", _make_panel_style(Color(0.08, 0.14, 0.24, 0.95), Color(0.32, 0.66, 0.88, 0.50), 6, 7))
	root.add_child(_catalog_col_hdr)
	var hrow := HBoxContainer.new()
	hrow.add_theme_constant_override("separation", 10)
	_catalog_col_hdr.add_child(hrow)

	var h_icon := Label.new(); h_icon.text = "외형"; h_icon.custom_minimum_size = Vector2(54, 0); h_icon.add_theme_font_size_override("font_size", 17); h_icon.add_theme_color_override("font_color", Color("8ef8ff")); hrow.add_child(h_icon)
	var h_name := Label.new(); h_name.text = "파트 이름 / 출처"; h_name.size_flags_horizontal = Control.SIZE_EXPAND_FILL; h_name.size_flags_stretch_ratio = 1.4; h_name.add_theme_font_size_override("font_size", 17); h_name.add_theme_color_override("font_color", Color("8ef8ff")); hrow.add_child(h_name)
	var h_cat := Label.new(); h_cat.text = "분류·크기"; h_cat.custom_minimum_size = Vector2(130, 0); h_cat.add_theme_font_size_override("font_size", 17); h_cat.add_theme_color_override("font_color", Color("8ef8ff")); hrow.add_child(h_cat)
	var h_stat := Label.new(); h_stat.text = "주요 성능"; h_stat.size_flags_horizontal = Control.SIZE_EXPAND_FILL; h_stat.size_flags_stretch_ratio = 1.3; h_stat.add_theme_font_size_override("font_size", 17); h_stat.add_theme_color_override("font_color", Color("8ef8ff")); hrow.add_child(h_stat)
	var h_use := Label.new(); h_use.text = "사용 유무"; h_use.custom_minimum_size = Vector2(124, 0); h_use.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER; h_use.add_theme_font_size_override("font_size", 17); h_use.add_theme_color_override("font_color", Color("8ef8ff")); hrow.add_child(h_use)

	_catalog_scroll = FlickScrollScript.new()
	_catalog_scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_catalog_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	root.add_child(_catalog_scroll)

	_catalog_rows = VBoxContainer.new()
	_catalog_rows.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_catalog_rows.add_theme_constant_override("separation", 6)
	_catalog_scroll.add_child(_catalog_rows)

func open_catalog_modal() -> void:
	set_open_drawer("")
	if _blueprint_backdrop != null:
		_blueprint_backdrop.visible = false
	_rebuild_catalog_table()
	if _catalog_backdrop != null:
		_catalog_backdrop.visible = true
	_sync_drawer_visibility()
	_sync_responsive_layout()
	call_deferred("_sync_responsive_layout")

func close_modals() -> void:
	if _blueprint_backdrop != null:
		_blueprint_backdrop.visible = false
	if _catalog_backdrop != null:
		_catalog_backdrop.visible = false
	_sync_drawer_visibility()
	_sync_responsive_layout()

func _rebuild_catalog_table() -> void:
	if _catalog_rows == null:
		return
	for c in _catalog_rows.get_children():
		c.queue_free()

	for cid in _catalog_filter_buttons:
		var fb: Button = _catalog_filter_buttons[cid]
		var active: bool = (cid == _catalog_filter)
		_apply_button_box(
			fb,
			Color(0.12, 0.36, 0.54, 0.96) if active else Color(0.07, 0.11, 0.18, 0.90),
			Color(0.50, 0.96, 1.0, 1.0) if active else Color(0.30, 0.45, 0.62, 0.55),
			7, 5, 4, 2 if active else 1
		)
		fb.add_theme_color_override("font_color", Color.WHITE if active else Color("b4cee0"))

	var vp := get_viewport_rect().size
	var narrow_tbl := vp.x < 960.0 or ModeSwitcherScript.is_portrait_mode
	var eff_w := (vp.x - 20.0) if narrow_tbl else minf(1060.0, vp.x - 24.0)
	var is_wide_table := (not narrow_tbl and eff_w >= 880.0)
	if _catalog_title_label != null:
		var cnt_str := "%d/%d" % [PartCatalogScript.enabled_count(), PartCatalogScript.ENTRIES.size()]
		_catalog_title_label.text = ("파트 목록 편집 (%s)" % cnt_str) if (narrow_tbl or eff_w < 820.0) else ("코스모티어 조립 파트 목록표 · 사용 편집 (%s)" % cnt_str)

	for entry in PartCatalogScript.filtered_entries(_catalog_filter):
		var kind := str(entry.kind)
		var is_on := PartCatalogScript.is_enabled(kind)

		var row_panel := PanelContainer.new()
		row_panel.mouse_filter = Control.MOUSE_FILTER_PASS
		row_panel.add_theme_stylebox_override("panel", _make_panel_style(
			Color(0.06, 0.12, 0.20, 0.95) if is_on else Color(0.05, 0.07, 0.11, 0.80),
			Color(0.30, 0.74, 0.90, 0.62) if is_on else Color(0.28, 0.34, 0.42, 0.44), 8, 7))
		_catalog_rows.add_child(row_panel)

		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 8)
		row_panel.add_child(row)

		var thumb := PartThumbCanvas.new()
		thumb.kind = kind
		thumb.custom_minimum_size = Vector2(48, 48)
		thumb.mouse_filter = Control.MOUSE_FILTER_PASS
		row.add_child(thumb)

		var cat_txt := PartCatalogScript.category_label(str(entry.category))
		var sz_txt := PartCatalogScript.footprint_label(kind)
		var stat_txt := PartCatalogScript.stat_summary(kind)

		if is_wide_table:
			var name_box := VBoxContainer.new()
			name_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			name_box.size_flags_stretch_ratio = 1.4
			row.add_child(name_box)
			var l_name := Label.new()
			l_name.text = str(entry.label)
			l_name.clip_text = true
			l_name.add_theme_font_size_override("font_size", 19)
			l_name.add_theme_color_override("font_color", Color.WHITE if is_on else Color("7d8d9e"))
			name_box.add_child(l_name)
			var l_src := Label.new()
			l_src.text = "%s · %s" % [str(entry.source), kind]
			l_src.clip_text = true
			l_src.add_theme_font_size_override("font_size", 15)
			l_src.add_theme_color_override("font_color", Color("7fc8e8") if str(entry.source) == "Cosmoteer" else Color("8fa2b8"))
			name_box.add_child(l_src)

			var l_cat := Label.new()
			l_cat.text = "%s · %s" % [cat_txt, sz_txt]
			l_cat.custom_minimum_size = Vector2(130, 0)
			l_cat.add_theme_font_size_override("font_size", 17)
			l_cat.add_theme_color_override("font_color", Color("ffd36e"))
			row.add_child(l_cat)

			var l_stat := Label.new()
			l_stat.text = stat_txt
			l_stat.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			l_stat.size_flags_stretch_ratio = 1.3
			l_stat.clip_text = true
			l_stat.add_theme_font_size_override("font_size", 17)
			l_stat.add_theme_color_override("font_color", Color("d8ecff") if is_on else Color("7d8d9e"))
			row.add_child(l_stat)
		else:
			var compact_box := VBoxContainer.new()
			compact_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			compact_box.add_theme_constant_override("separation", 2)
			row.add_child(compact_box)

			var l_top := Label.new()
			l_top.text = "%s [%s·%s]" % [str(entry.label), cat_txt, sz_txt]
			l_top.clip_text = true
			l_top.add_theme_font_size_override("font_size", 18)
			l_top.add_theme_color_override("font_color", Color.WHITE if is_on else Color("8a9aab"))
			compact_box.add_child(l_top)

			var l_bot := Label.new()
			l_bot.text = "%s · %s" % [stat_txt, str(entry.source)]
			l_bot.clip_text = true
			l_bot.add_theme_font_size_override("font_size", 15)
			l_bot.add_theme_color_override("font_color", Color("9ad8f5") if is_on else Color("728294"))
			compact_box.add_child(l_bot)

		var toggle_b := _make_ctrl_btn(120 if is_wide_table else 98, 44, func() -> void:
			var next_state := PartCatalogScript.toggle_enabled(kind)
			_status_msg = "%s: %s" % [str(entry.label), "조립 목록에 표시" if next_state else "조립 목록에서 숨김"]
			_rebuild_palette_buttons()
			_rebuild_catalog_table(), 17)
		toggle_b.text = ("사용 (ON)" if is_wide_table else "사용 ON") if is_on else "미사용"
		toggle_b.mouse_filter = Control.MOUSE_FILTER_PASS
		_apply_button_box(
			toggle_b,
			Color(0.09, 0.38, 0.30, 0.96) if is_on else Color(0.16, 0.18, 0.22, 0.85),
			Color(0.42, 1.0, 0.78, 0.95) if is_on else Color(0.45, 0.50, 0.58, 0.65),
			8, 5, 4, 2 if is_on else 1
		)
		toggle_b.add_theme_color_override("font_color", Color("b8ffe8") if is_on else Color("98a4b2"))
		row.add_child(toggle_b)

# ==============================================================================
# Undo / Redo · 도안 로드/저장 · 프리셋
# ==============================================================================

func _capture_snapshot() -> Dictionary:
	return {
		"diagonal_45": player.model.diagonal_45,
		"bulkhead_level": clampi(player.model.bulkhead_level, 1, ShipModel.BULKHEAD_MAX_LEVEL),
		"fire_door_level": clampi(player.model.fire_door_level, 1, ShipModel.BULKHEAD_MAX_LEVEL),
		"parts": player.model.export_blueprint(),
		"wires": player.model.wires.duplicate(true),
		"cooling_pipes": player.model.cooling_pipes.duplicate(true),
		"bulkheads": player.model.bulkheads.duplicate(true),
	}

func _push_undo_snapshot(snap: Dictionary) -> void:
	_undo_stack.append(snap)
	if _undo_stack.size() > MAX_UNDO_HISTORY:
		_undo_stack.pop_front()
	_redo_stack.clear()
	_sync_history_buttons()

func _apply_snapshot(snap: Dictionary, refit_camera: bool = false) -> void:
	var raw_parts: Array = snap.get("parts", [])
	var typed := BlueprintLibraryScript.to_typed_blueprint(raw_parts)
	if typed.is_empty():
		return
	player.model.diagonal_45 = bool(snap.get("diagonal_45", false))
	player.model.bulkhead_level = clampi(int(snap.get("bulkhead_level", 1)), 1, ShipModel.BULKHEAD_MAX_LEVEL)
	player.model.fire_door_level = clampi(int(snap.get("fire_door_level", 1)), 1, ShipModel.BULKHEAD_MAX_LEVEL)
	player.model.restore_from_blueprint(typed)
	var snap_wires := BlueprintLibraryScript.to_wires_dict(snap.get("wires", []))
	if not snap_wires.is_empty():
		player.model.wires = snap_wires
	else:
		player.model.wires.clear()
	player.model.cooling_pipes = BlueprintLibraryScript.to_cooling_pipes_dict(snap.get("cooling_pipes", []))
	player.model.bulkheads = BlueprintLibraryScript.to_bulkheads_dict(snap.get("bulkheads", []))
	_apply_ship_build_rotation()
	if player.interior != null:
		player.interior.attach_model(player.model, true)
		player.set_render_view_mode(view_mode)
	_refresh_ship()
	if refit_camera and camera != null:
		fit_camera_to_ship()
	ShipModel.save_player_blueprint(player.model)
	_sync_toggle_buttons()
	_refresh_palette_transforms()
	_sync_history_buttons()
	_update_preview_and_stats()

func _rollback_accidental_touch_action() -> void:
	if _undo_stack.is_empty():
		return
	var prev: Dictionary = _undo_stack.pop_back()
	clear_reinstall_part()
	_apply_snapshot(prev, false)

func undo() -> bool:
	if _undo_stack.is_empty():
		_status_msg = "되돌릴 기록이 없습니다"
		_update_preview_and_stats()
		return false
	_redo_stack.append(_capture_snapshot())
	var prev: Dictionary = _undo_stack.pop_back()
	_apply_snapshot(prev, false)
	_status_msg = "되돌리기 완료"
	_update_preview_and_stats()
	return true

func redo() -> bool:
	if _redo_stack.is_empty():
		_status_msg = "다시실행할 기록이 없습니다"
		_update_preview_and_stats()
		return false
	_undo_stack.append(_capture_snapshot())
	var nxt: Dictionary = _redo_stack.pop_back()
	_apply_snapshot(nxt, false)
	_status_msg = "다시실행 완료"
	_update_preview_and_stats()
	return true

func save_blueprint_slot(slot_index: int, display_name: String = "") -> Dictionary:
	var saved := BlueprintLibraryScript.save_slot(slot_index, display_name, player.model)
	ShipModel.save_player_blueprint(player.model)
	_status_msg = "도안 저장 완료: [슬롯 %d] %s" % [slot_index, str(saved.get("name", ""))]
	_update_preview_and_stats()
	return saved

func load_blueprint_slot(slot_index: int) -> bool:
	var data := BlueprintLibraryScript.load_slot(slot_index)
	if data.is_empty():
		return false
	clear_reinstall_part()
	clear_mouse_hover()
	_push_undo_snapshot(_capture_snapshot())
	_apply_snapshot(data, true)
	_status_msg = "도안 로드 완료: [슬롯 %d] %s" % [slot_index, str(data.get("name", ""))]
	_update_preview_and_stats()
	return true

func load_preset(preset_id: String) -> bool:
	var preset := BlueprintLibraryScript.get_preset_by_id(preset_id)
	if preset.is_empty():
		return false
	clear_reinstall_part()
	clear_mouse_hover()
	_push_undo_snapshot(_capture_snapshot())
	_apply_snapshot(preset, true)
	_status_msg = "프리셋 로드 완료: %s" % str(preset.get("name", preset_id))
	_update_preview_and_stats()
	return true

func _sync_history_buttons() -> void:
	if _bottom_undo_btn != null:
		_bottom_undo_btn.disabled = _undo_stack.is_empty()
		_bottom_undo_btn.modulate = Color(1, 1, 1, 1.0 if not _undo_stack.is_empty() else 0.52)
	if _bottom_redo_btn != null:
		_bottom_redo_btn.disabled = _redo_stack.is_empty()
		_bottom_redo_btn.modulate = Color(1, 1, 1, 1.0 if not _redo_stack.is_empty() else 0.52)

# ==============================================================================
# 조립 제어 동작
# ==============================================================================

func has_reinstall_part() -> bool:
	return not reinstall_kind.is_empty()

func get_active_place_kind() -> String:
	return reinstall_kind if has_reinstall_part() else selected_kind

func get_active_place_turn() -> int:
	return posmod(reinstall_turn, 4) if has_reinstall_part() else posmod(quarter_turn, 4)

func _sync_reinstall_badge() -> void:
	if _reinstall_panel == null:
		return
	var active_kind := get_active_place_kind()
	var active_turn := get_active_place_turn()
	var active := (not active_kind.is_empty()) and not remove_mode and not is_modal_open() and not test_flight_active
	_reinstall_panel.visible = active
	if active_kind.is_empty():
		return
	var is_re := has_reinstall_part()
	_reinstall_panel.add_theme_stylebox_override("panel", _make_panel_style(
		Color(0.055, 0.133, 0.196, 0.96) if is_re else Color(0.055, 0.105, 0.168, 0.96),
		Color("52e8ff") if is_re else Color("f0ad3e"),
		11, 8, 6, 2
	))
	if _reinstall_card != null:
		_reinstall_card.kind = active_kind
		_reinstall_card.selected = true
		# 선택 파트 창 아이콘은 팔레트 원본 크기 그대로 유지 (축소 금지)
		var full_unit := _palette_unit_cell_px()
		_reinstall_card.update_transform(active_turn, false, full_unit)
		if _bottom_dock_panel != null:
			var vp := get_viewport_rect().size
			var ultra_narrow := vp.x < 500.0
			var card_sz := _reinstall_card.custom_minimum_size
			var rp_w := minf(maxf(332.0 if not ultra_narrow else 274.0, card_sz.x + (280.0 if not ultra_narrow else 218.0)), vp.x - 24.0)
			var rp_h := maxf(68.0, card_sz.y + 18.0)
			_reinstall_panel.offset_right = _bottom_dock_panel.offset_left + rp_w
			_reinstall_panel.offset_bottom = _bottom_dock_panel.offset_top - 8.0
			_reinstall_panel.offset_top = _reinstall_panel.offset_bottom - rp_h
	if _reinstall_title_label != null:
		_reinstall_title_label.text = _part_display_title(active_kind)
	if _reinstall_rot_label != null:
		_reinstall_rot_label.text = "회전 %d°" % (active_turn * 90)
		_reinstall_rot_label.visible = false

func cancel_selected_part() -> void:
	deselect_part()

func get_selected_installed_part() -> PartData:
	if selected_installed_uid < 0 or player == null or player.model == null:
		return null
	for p in player.model.parts:
		if p.uid == selected_installed_uid:
			return p
	selected_installed_uid = -1
	return null

func clear_selected_installed_part() -> void:
	if selected_installed_uid != -1:
		selected_installed_uid = -1
		if _weapon_arc_overlay != null:
			_weapon_arc_overlay.queue_redraw()
		queue_redraw()

func clear_reinstall_part() -> void:
	var had := has_reinstall_part() or selected_installed_uid != -1
	selected_installed_uid = -1
	reinstall_kind = ""
	reinstall_turn = 0
	_last_picked_kind = ""
	_last_picked_turn = 0
	_last_picked_anchor = Vector2i(9999, 9999)
	_last_picked_cells.clear()
	_sync_reinstall_badge()
	if had:
		_sync_toggle_buttons()
		_update_preview_and_stats()
		queue_redraw()

# 회전 버튼은 설치 전 파트의 순수 90° 회전(0°/90°/180°/270°) 전용 (함체 45° 회전 상태는 고려하지 않음)
func _current_rotation_display_deg() -> int:
	return get_active_place_turn() * 90

func _sync_toggle_buttons() -> void:
	var is_diag := player != null and player.model != null and player.model.diagonal_45
	if _bottom_sym_btn != null:
		_apply_button_box(
			_bottom_sym_btn,
			Color(0.047, 0.176, 0.231, 0.96) if symmetry_enabled else Color(0.055, 0.098, 0.157, 0.94),
			Color("38bed4") if symmetry_enabled else Color(0.18, 0.29, 0.41, 0.92),
			10, 6, 4, 2 if symmetry_enabled else 1
		)
	if _bottom_sym_label != null:
		_bottom_sym_label.text = "대칭 ON" if symmetry_enabled else "대칭 OFF"
		_bottom_sym_label.add_theme_color_override("font_color", Color("7cf2ff") if symmetry_enabled else Color("9cb4ca"))
	if _bottom_sym_icon != null:
		_bottom_sym_icon.set_tint(Color("66ecff") if symmetry_enabled else Color("8ea6bc"))

	if _rotate_btn_label != null:
		_rotate_btn_label.text = "회전 %d°" % _current_rotation_display_deg()

	if _overwrite_btn != null:
		_apply_button_box(
			_overwrite_btn,
			Color(0.24, 0.17, 0.05, 0.97) if overwrite_mode else Color(0.055, 0.098, 0.157, 0.94),
			Color("f5b544") if overwrite_mode else Color(0.18, 0.29, 0.41, 0.92),
			10, 5, 4, 2 if overwrite_mode else 1
		)
	if _overwrite_btn_label != null:
		_overwrite_btn_label.text = "덮어쓰기 ON" if overwrite_mode else "덮어쓰기 OFF"
		_overwrite_btn_label.add_theme_color_override("font_color", Color("ffe08c") if overwrite_mode else Color("9cb4ca"))
	if _overwrite_btn_icon != null:
		_overwrite_btn_icon.set_tint(Color("ffd166") if overwrite_mode else Color("8ea6bc"))

	if _remove_btn != null:
		_apply_button_box(
			_remove_btn,
			Color(0.44, 0.11, 0.15, 0.98) if remove_mode else Color(0.286, 0.090, 0.122, 0.96),
			Color("ff7078") if remove_mode else Color("e0525a"),
			10, 6, 4, 2
		)
	if _remove_btn_label != null:
		_remove_btn_label.text = "제거 ON" if remove_mode else "제거"

	if _symmetry_btn != null:
		_symmetry_btn.text = "대칭: ON (M)" if symmetry_enabled else "대칭: OFF (M)"
	if _diagonal_btn != null:
		_diagonal_btn.text = "45° 함체: ON" if is_diag else "45° 함체: OFF"
	if _flight_btn != null:
		_flight_btn.text = "시험비행 종료" if test_flight_active else "시험비행 시작"

func select_part_kind(kind: String) -> void:
	selected_kind = kind
	remove_mode = false
	clear_reinstall_part()
	clear_mouse_hover()
	var rebuilt := false
	for entry in PartCatalogScript.ENTRIES:
		if str(entry.kind) == kind and str(entry.category) != _palette_filter:
			_palette_filter = str(entry.category)
			_rebuild_palette_buttons()
			rebuilt = true
			break
	if not rebuilt:
		_refresh_palette_transforms()
	_sync_toggle_buttons()
	_refresh_palette_highlights()
	_status_msg = "선택: %s" % _part_display_title(kind)
	_update_preview_and_stats()
	queue_redraw()

func deselect_part() -> void:
	selected_kind = ""
	remove_mode = false
	end_remove_sweep()
	clear_reinstall_part()
	clear_mouse_hover()
	_sync_toggle_buttons()
	_refresh_palette_highlights()
	_status_msg = "파트 선택 해제 (목록에서 파츠를 선택하세요)"
	_update_preview_and_stats()
	queue_redraw()

func _is_point_on_any_palette_card(global_pt: Vector2) -> bool:
	for k in _part_buttons:
		var card := _part_buttons[k] as PartSlotCard
		if card != null and card.visible and card.get_global_rect().has_point(global_pt):
			return true
	return false

func _on_palette_area_gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		var mb := event as InputEventMouseButton
		if mb.device == -1:
			return
		if mb.pressed:
			if not _is_point_on_any_palette_card(mb.global_position):
				_palette_empty_press = true
				_palette_empty_press_pos = mb.global_position
			else:
				_palette_empty_press = false
		elif _palette_empty_press:
			_palette_empty_press = false
			if mb.global_position.distance_to(_palette_empty_press_pos) < 11.0 and not _is_point_on_any_palette_card(mb.global_position):
				deselect_part()
	elif event is InputEventScreenTouch:
		var st := event as InputEventScreenTouch
		if st.pressed:
			if not _is_point_on_any_palette_card(st.position):
				_palette_empty_press = true
				_palette_empty_press_pos = st.position
			else:
				_palette_empty_press = false
		elif _palette_empty_press:
			_palette_empty_press = false
			if st.position.distance_to(_palette_empty_press_pos) < 12.0 and not _is_point_on_any_palette_card(st.position):
				deselect_part()

func clear_mouse_hover() -> void:
	var changed := _mouse_hover_active or _hover_cell.x != 999
	_mouse_hover_active = false
	_hover_cell = Vector2i(999, 999)
	if changed:
		queue_redraw()
		if _weapon_arc_overlay != null:
			_weapon_arc_overlay.queue_redraw()

func set_mouse_hover_cell(cell: Vector2i, active: bool = true) -> void:
	if not active:
		clear_mouse_hover()
		return
	_hover_cell = cell
	_mouse_hover_active = true
	queue_redraw()
	if _weapon_arc_overlay != null:
		_weapon_arc_overlay.queue_redraw()

func rotate_part(step: int = 1) -> void:
	# 회전 버튼(L회전=-1 / R회전=+1)은 45° 함체 회전 상태를 고려하지 않고 순수 90° 단위로만 회전
	if has_reinstall_part():
		reinstall_turn = posmod(reinstall_turn + step, 4)
		_last_picked_turn = reinstall_turn
		_sync_reinstall_badge()
	else:
		quarter_turn = posmod(quarter_turn + step, 4)
	_sync_toggle_buttons()
	_refresh_palette_transforms()
	var dir_lbl := "L회전" if step < 0 else "R회전"
	_status_msg = "%s: %d°" % [dir_lbl, _current_rotation_display_deg()]
	_update_preview_and_stats()
	queue_redraw()

func toggle_overwrite_mode() -> void:
	overwrite_mode = not overwrite_mode
	clear_selected_installed_part()
	if overwrite_mode and remove_mode:
		remove_mode = false
		end_remove_sweep()
	_sync_toggle_buttons()
	_refresh_palette_highlights()
	_status_msg = "덮어쓰기 ON · 기존 파츠 위를 터치하면 선택한 파츠로 즉시 교체됩니다" if overwrite_mode else "덮어쓰기 OFF · 설치 파츠 1회 터치 선택 · 재터치 장착 해제"
	_update_preview_and_stats()
	queue_redraw()

func toggle_symmetry() -> void:
	symmetry_enabled = not symmetry_enabled
	_sync_toggle_buttons()
	_status_msg = "대칭 모드 ON" if symmetry_enabled else "대칭 모드 OFF"
	_update_preview_and_stats()
	queue_redraw()

func toggle_diagonal_45() -> void:
	if player == null or player.model == null:
		return
	_push_undo_snapshot(_capture_snapshot())
	player.model.diagonal_45 = not player.model.diagonal_45
	_apply_ship_build_rotation()
	ShipModel.save_player_blueprint(player.model)
	_sync_toggle_buttons()
	_refresh_palette_transforms()
	_status_msg = "45° 대각선 함체 ON (중심축 화살표 재터치 시 복귀)" if player.model.diagonal_45 else "0° 정면 함체 복귀"
	_update_preview_and_stats()
	queue_redraw()

func toggle_remove_mode() -> void:
	remove_mode = not remove_mode
	if remove_mode:
		overwrite_mode = false
		clear_reinstall_part()
	end_remove_sweep()
	_sync_toggle_buttons()
	_refresh_palette_highlights()
	_status_msg = "제거 모드 ON · 터치한 채로 드래그하면 닿는 파츠가 연속 제거됩니다" if remove_mode else "조립 모드 복귀"
	_update_preview_and_stats()
	queue_redraw()

func toggle_test_flight() -> void:
	test_flight_active = not test_flight_active
	player.freeze = not test_flight_active
	player.build_clean_view = not test_flight_active
	if not test_flight_active:
		player.linear_velocity = Vector2.ZERO
		player.angular_velocity = 0.0
		player.position = Vector2.ZERO
		_apply_ship_build_rotation()
		fit_camera_to_ship()
	else:
		camera.offset = Vector2.ZERO
	_sync_toggle_buttons()
	_sync_responsive_layout()
	_status_msg = "시험비행 중 · WASD/QE 조종 (우상단 ⚙에서 종료)" if test_flight_active else "빌드 모드 복귀"
	_update_preview_and_stats()

func reset_ship() -> void:
	clear_reinstall_part()
	clear_mouse_hover()
	_push_undo_snapshot(_capture_snapshot())
	player.model.diagonal_45 = false
	player.model.initialize_default_player()
	_apply_ship_build_rotation()
	_refresh_ship()
	if player.interior != null:
		player.interior.attach_model(player.model, true)
		player.set_render_view_mode(view_mode)
	fit_camera_to_ship()
	ShipModel.save_player_blueprint(player.model)
	symmetry_axis_step = 0
	_sync_toggle_buttons()
	_refresh_palette_transforms()
	_status_msg = "초기 함선 복원 완료 (15파츠)"
	_update_preview_and_stats()

func _refresh_palette_highlights() -> void:
	for k in _part_buttons:
		var card := _part_buttons[k] as PartSlotCard
		if card != null:
			card.set_selected(not remove_mode and k == selected_kind)

static func _format_credits(val: int) -> String:
	var neg := val < 0
	var s := str(absi(val))
	var out := ""
	var n := s.length()
	for i in n:
		if i > 0 and (n - i) % 3 == 0:
			out += ","
		out += s[i]
	return ("-" + out) if neg else out

static func _format_power(val: float) -> String:
	var rounded := roundf(val)
	if absf(val - rounded) < 0.05:
		return str(int(rounded))
	return "%.1f" % val

func _update_preview_and_stats() -> void:
	var active_k := get_active_place_kind()
	if part_preview != null and not active_k.is_empty():
		part_preview.set_part(active_k, get_active_place_turn(), false)
	_sync_reinstall_badge()
	if player == null or player.model == null:
		return

	var used_cost := player.model.total_credit_cost()
	var over_budget := used_cost > owned_credits
	var mass_v := player.model.total_mass()
	var pwr_used := player.model.power_demand()
	var pwr_cap := player.model.power_supply()
	var pwr_over := pwr_used > pwr_cap + 0.01
	var core_used := player.model.core_usage()
	var core_cap := player.model.core_capacity()
	var core_over := player.model.is_core_capacity_exceeded()

	var vp_w_stat := get_viewport_rect().size.x
	var sep_str := "/" if vp_w_stat < 500.0 else " / "
	if _stat_parts_val != null:
		_stat_parts_val.text = "%s%s%s" % [_format_credits(used_cost), sep_str, _format_credits(owned_credits)]
		_stat_parts_val.add_theme_color_override("font_color", Color("ff6478") if over_budget else Color("ffd875"))
	if _stat_mass_val != null:
		_stat_mass_val.text = "질량 %.1f" % mass_v
	if _stat_power_val != null:
		_stat_power_val.text = "%s%s%s" % [_format_power(pwr_used), sep_str, _format_power(pwr_cap)]
		_stat_power_val.add_theme_color_override("font_color", Color("ff7866") if pwr_over else Color("56e4f2"))
	if _stat_core_val != null:
		_stat_core_val.text = ("⚠ 코어 %d/%d" % [core_used, core_cap]) if core_over else ("코어 %d/%d" % [core_used, core_cap])
		_stat_core_val.add_theme_color_override("font_color", Color("ff6478") if core_over else Color("66ecff"))
	if _top_info_panel != null:
		var vp_w := get_viewport_rect().size.x
		var pad_x := 8 if vp_w < 500.0 else (12 if vp_w < 960.0 else 16)
		_top_info_panel.add_theme_stylebox_override("panel", _make_panel_style(
			Color(0.16, 0.04, 0.07, 0.95) if core_over else Color(0.043, 0.086, 0.141, 0.92),
			Color("ff5c77") if core_over else Color(0.165, 0.278, 0.388, 0.92),
			22, pad_x, 6, 2 if core_over else 1
		))

	if _header_subtitle_label != null:
		if test_flight_active:
			_header_subtitle_label.text = "시험비행 모드"
		elif view_mode == "interior":
			_header_subtitle_label.text = "빌드 모드"
		else:
			_header_subtitle_label.text = "빌드 모드 · %s" % _view_mode_title(view_mode)

	if _part_title_label != null:
		if remove_mode:
			_part_title_label.text = "파츠 제거 모드"
		elif selected_kind.is_empty():
			_part_title_label.text = "선택된 파트 없음"
		else:
			_part_title_label.text = _part_display_title(selected_kind)
	if _part_stat_hint_label != null:
		if view_mode == "crew_walk" and player.interior != null:
			var wi := player.interior.compute_crew_walkability()
			_part_stat_hint_label.text = "이동 %d칸 · 불가 %d" % [int(wi.get("walkable_count", 0)), int(wi.get("unreachable_count", 0))]
		elif view_mode == "cooling" and player.interior != null:
			var tf_h := player.interior.compute_thermal_field()
			_part_stat_hint_label.text = "온도 %.0f~%.0f°C · 고발열 %d칸" % [
				float(tf_h.get("min_temp_c", 24.0)), float(tf_h.get("max_temp_c", 24.0)), int(tf_h.get("hot_cells", 0))
			]
		elif selected_kind.is_empty():
			_part_stat_hint_label.text = "목록에서 파츠를 선택하세요"
		else:
			_part_stat_hint_label.text = PartCatalogScript.stat_summary(selected_kind)
	if _thermal_range_label != null and view_mode == "cooling" and player.interior != null:
		var tf_l := player.interior.compute_thermal_field()
		_thermal_range_label.text = "%.0f°~%.0f°C" % [float(tf_l.get("min_temp_c", 24.0)), float(tf_l.get("max_temp_c", 24.0))]

	if _stats_label != null:
		_stats_label.text = "비용 %s/%s | 질량 %.1f | 전력 %s/%s | 코어 %d/%d | 방어막 %d층" % [
			_format_credits(used_cost), _format_credits(owned_credits), mass_v,
			_format_power(pwr_used), _format_power(pwr_cap), core_used, core_cap, player.model.shield_capacity()
		]
	if _status_label != null:
		_status_label.text = _status_msg
	_sync_bulkhead_upgrade_panel()

# ==============================================================================
# 월드 조립 상호작용
# ==============================================================================

func _get_cached_candidates(probe: PartData) -> Array[Vector2i]:
	if player == null or player.model == null:
		return []
	player.model._ensure_index()
	if _cached_cand_rev == player.model.revision and _cached_cand_kind == probe.kind and _cached_cand_turn == probe.quarter_turn:
		return _cached_candidates
	_cached_cand_rev = player.model.revision
	_cached_cand_kind = probe.kind
	_cached_cand_turn = probe.quarter_turn
	_cached_candidates = player.model.attachment_candidates(probe)
	_cached_candidate_set.clear()
	for cc in _cached_candidates:
		_cached_candidate_set[cc] = true
	return _cached_candidates

func _nearest_valid_socket(world_pos: Vector2, probe: PartData, snap_radius_px: float) -> Vector2i:
	var direct := player.local_cell_at(world_pos)
	if not _last_picked_cells.is_empty() and probe.kind == _last_picked_kind and probe.quarter_turn == _last_picked_turn:
		if (direct in _last_picked_cells) and player.model.can_place(probe, _last_picked_anchor):
			return _last_picked_anchor
	if player.model.can_place(probe, direct):
		return direct
	var cands := _get_cached_candidates(probe)
	if probe.cells().size() > 1:
		var best_cover := Vector2i(9999, 9999)
		var best_cover_sq := INF
		var test_p := probe.duplicate_part()
		for cand in cands:
			test_p.cell = cand
			if direct in test_p.cells():
				var c_world := player.to_global(test_p.local_center_px())
				var d2 := c_world.distance_squared_to(world_pos)
				if d2 < best_cover_sq:
					best_cover_sq = d2
					best_cover = cand
		if best_cover.x != 9999:
			return best_cover
	var best_cell := direct
	var best_sq := snap_radius_px * snap_radius_px
	for cand in cands:
		var cand_world := player.to_global(Vector2(cand) * BalanceData.CELL)
		var d_sq := cand_world.distance_squared_to(world_pos)
		if d_sq <= best_sq:
			best_sq = d_sq
			best_cell = cand
	return best_cell

func _symmetry_step_world_px() -> float:
	if player != null and player.model != null and player.model.diagonal_45:
		return BalanceData.CELL * sqrt(0.5)
	return BalanceData.CELL * 0.5

func get_symmetry_axis_world_x() -> float:
	if player == null:
		return 0.0
	return player.global_position.x + float(symmetry_axis_step) * _symmetry_step_world_px()

func set_symmetry_axis_step(next_step: int) -> void:
	var clamped := clampi(next_step, -32, 32)
	if clamped == symmetry_axis_step:
		return
	symmetry_axis_step = clamped
	var is_diag := player != null and player.model != null and player.model.diagonal_45
	var cells_off := float(symmetry_axis_step) * (1.0 if is_diag else 0.5)
	_status_msg = "대칭 중심축 위치: %+.1f칸" % cells_off
	_update_preview_and_stats()
	queue_redraw()

func set_symmetry_axis_from_world_x(world_x: float) -> void:
	if player == null:
		return
	var step_px := maxf(1.0, _symmetry_step_world_px())
	set_symmetry_axis_step(roundi((world_x - player.global_position.x) / step_px))

func get_symmetry_axis_world_y_bounds() -> Vector2:
	# 함선의 실제 상·하단 월드 Y 범위를 계산해 함선 크기보다 크게(기본 여백 + 상하 2칸 추가) 상하 길이를 자동 조절한다.
	var cs := BalanceData.CELL
	if player == null or player.model == null or player.model.parts.is_empty():
		var oy := player.global_position.y if player != null else 0.0
		var fb := 190.0 + cs * 2.0
		return Vector2(oy - fb, oy + fb)
	var cell_half_y := cs * (0.7071 if player.model.diagonal_45 else 0.5)
	var min_y := INF
	var max_y := -INF
	for p in player.model.parts:
		for c in p.cells():
			var wy := player.to_global(Vector2(c) * cs).y
			min_y = minf(min_y, wy - cell_half_y)
			max_y = maxf(max_y, wy + cell_half_y)
	if min_y > max_y:
		var oy2 := player.global_position.y
		var fb2 := 190.0 + cs * 2.0
		return Vector2(oy2 - fb2, oy2 + fb2)
	var ship_h := maxf(max_y - min_y, cs * 2.0)
	var pad_y := maxf(cs * 2.2, ship_h * 0.22) + cs * 2.0
	return Vector2(min_y - pad_y, max_y + pad_y)

func get_axis_arrow_world_pos() -> Vector2:
	var yb := get_symmetry_axis_world_y_bounds()
	return Vector2(get_symmetry_axis_world_x(), yb.x - 20.0)

func get_axis_handle_world_pos() -> Vector2:
	var yb := get_symmetry_axis_world_y_bounds()
	return Vector2(get_symmetry_axis_world_x(), yb.y)

func _world_to_viewport(world_pos: Vector2) -> Vector2:
	return get_viewport().get_canvas_transform() * world_pos

func is_screen_on_axis_arrow(screen_pos: Vector2) -> bool:
	if player == null or test_flight_active:
		return false
	var arrow_scr := _world_to_viewport(get_axis_arrow_world_pos() + Vector2(0.0, 8.0))
	return screen_pos.distance_to(arrow_scr) <= 34.0

func is_screen_on_axis_line(screen_pos: Vector2) -> bool:
	if player == null or test_flight_active:
		return false
	var top_scr := _world_to_viewport(get_axis_arrow_world_pos() + Vector2(0.0, 20.0))
	var bot_scr := _world_to_viewport(get_axis_handle_world_pos() + Vector2(0.0, 14.0))
	if absf(screen_pos.x - top_scr.x) > 20.0:
		return false
	return screen_pos.y >= minf(top_scr.y, bot_scr.y) - 8.0 and screen_pos.y <= maxf(top_scr.y, bot_scr.y) + 8.0

func is_screen_on_axis_handle_or_exposed(screen_pos: Vector2) -> bool:
	if not is_screen_on_axis_line(screen_pos):
		return false
	var handle_scr := _world_to_viewport(get_axis_handle_world_pos())
	if screen_pos.distance_to(handle_scr) <= 32.0:
		return true
	var c := player.local_cell_at(_viewport_to_world(screen_pos))
	return player.model.part_at(c) == null

func _erase_at_world_point(world_pos: Vector2) -> int:
	if player == null or player.model == null or test_flight_active or is_modal_open():
		return 0
	var is_diag := player.model.diagonal_45
	var cell := player.local_cell_at(world_pos)
	var existing := player.model.part_at(cell)
	if existing == null or not player.model.can_remove_part(existing):
		return 0
	if _remove_sweep_erased_count == 0 and not _remove_sweep_pre_snap.is_empty():
		_push_undo_snapshot(_remove_sweep_pre_snap)
		_remove_sweep_pre_snap = {}
	var before_cnt := player.model.parts.size()
	var mirror_c := ShipModel.mirror_cell(cell, is_diag, symmetry_axis_step)
	player.model.remove(existing.uid)
	if symmetry_enabled and mirror_c != cell:
		var twin := player.model.part_at(mirror_c)
		if twin != null and player.model.can_remove_part(twin):
			player.model.remove(twin.uid)
	var removed_now := maxi(1, before_cnt - player.model.parts.size())
	_remove_sweep_erased_count += removed_now
	_refresh_ship()
	ShipModel.save_player_blueprint(player.model)
	_status_msg = "제거 완료 (%d개 파츠 제거됨)" % _remove_sweep_erased_count
	_update_preview_and_stats()
	return removed_now

func begin_remove_sweep(world_pos: Vector2, pointer_id: int = -1) -> int:
	_remove_sweep_active = true
	_remove_sweep_pointer = pointer_id
	_remove_sweep_last_world = world_pos
	_remove_sweep_pre_snap = _capture_snapshot()
	_remove_sweep_erased_count = 0
	return _erase_at_world_point(world_pos)

func continue_remove_sweep(world_pos: Vector2) -> int:
	if not _remove_sweep_active:
		return 0
	var total_removed := 0
	var dist := _remove_sweep_last_world.distance_to(world_pos)
	var step_len := maxf(8.0, BalanceData.CELL * 0.35)
	var steps := maxi(1, int(ceil(dist / step_len)))
	for i in range(1, steps + 1):
		var t := float(i) / float(steps)
		var sample := _remove_sweep_last_world.lerp(world_pos, t)
		total_removed += _erase_at_world_point(sample)
	_remove_sweep_last_world = world_pos
	return total_removed

func end_remove_sweep() -> int:
	var cnt := _remove_sweep_erased_count
	_remove_sweep_active = false
	_remove_sweep_pointer = -2
	_remove_sweep_pre_snap = {}
	return cnt

func _sole_core_protected_cells(place_kind: String) -> Dictionary:
	var protected: Dictionary = {}
	if player == null or player.model == null or ShipModel.is_core_kind(place_kind):
		return protected
	var cores := player.model.core_parts()
	if cores.size() == 1:
		for cc in cores[0].cells():
			protected[cc] = true
	return protected

func _resolve_overwrite_anchor(cell: Vector2i, probe: PartData) -> Vector2i:
	var protected := _sole_core_protected_cells(probe.kind)
	if protected.is_empty():
		return cell
	var probe_offsets := probe.cells()
	for off in probe_offsets:
		var cand_anchor := cell - off
		var hits_protected := false
		for po in probe_offsets:
			if protected.has(cand_anchor + po):
				hits_protected = true
				break
		if not hits_protected:
			return cand_anchor
	return Vector2i(9999, 9999)

func compute_non_overlapping_mirror(probe: PartData, anchor: Vector2i) -> Dictionary:
	if not symmetry_enabled or player == null or player.model == null or probe == null:
		return {"valid": false}
	var is_diag := player.model.diagonal_45
	var m_info := ShipModel.mirrored_placement(probe, anchor, is_diag, symmetry_axis_step)
	var m_cell: Vector2i = m_info.cell
	var m_turn: int = int(m_info.turn)
	if m_cell == anchor:
		return {"valid": false}
	var primary_copy := probe.duplicate_part()
	primary_copy.cell = anchor
	var primary_set: Dictionary = {}
	for pc in primary_copy.cells():
		primary_set[pc] = true
	var m_probe := PartData.new(0, probe.kind, m_cell, m_turn)
	for mc in m_probe.cells():
		if primary_set.has(mc):
			return {"valid": false}
	return {"valid": true, "cell": m_cell, "turn": m_turn, "probe": m_probe}

func get_installable_green_overlay_cells(probe: PartData) -> Dictionary:
	var pivots: Array[Vector2i] = []
	var volume_cells: Array[Vector2i] = []
	if player == null or player.model == null or probe == null:
		return {"pivots": pivots, "volume_cells": volume_cells}
	var candidates := _get_cached_candidates(probe)
	var offsets: Array[Vector2i] = []
	for bc in probe.cells():
		offsets.append(bc - probe.cell)
	var seen_vol: Dictionary = {}
	for cand in candidates:
		pivots.append(cand)
		for off in offsets:
			var vc: Vector2i = cand + off
			if not seen_vol.has(vc):
				seen_vol[vc] = true
				volume_cells.append(vc)
	return {"pivots": pivots, "volume_cells": volume_cells}

func _try_overwrite_place(cell: Vector2i, place_kind: String, place_turn: int, _is_diag: bool) -> bool:
	if place_kind.is_empty():
		_status_msg = "먼저 하단 목록에서 설치할 파츠를 선택하세요"
		_update_preview_and_stats()
		return false

	# 덮어쓰기 ON: 설치 가능 여부(인접/발화구역/중복) 확인 없이 강제 설치!
	# 단, 마지막 1개 남은 조종실(코어) 위에 비-조종실 파츠를 덮어쓰는 것만 방지.
	var probe := player.model.make_part(place_kind, Vector2i.ZERO, place_turn)
	var protected_core_cells := _sole_core_protected_cells(place_kind)
	var anchor := _resolve_overwrite_anchor(cell, probe)
	if anchor.x == 9999:
		_status_msg = "마지막 조종실(코어)은 덮어쓸 수 없습니다"
		_update_preview_and_stats()
		return false

	var before_overwrite := _capture_snapshot()
	var probe_offsets := probe.cells()
	var remove_parts: Dictionary = {} # uid -> PartData
	for po in probe_offsets:
		var pc := anchor + po
		var occ_p := player.model.part_at(pc)
		if occ_p != null:
			remove_parts[occ_p.uid] = occ_p

	# 대칭 모드에서 주 파트와 대칭 파트가 1칸이라도 겹치면(중심선 넘침) 대칭 OFF처럼 단일 설치!
	var do_mirror := false
	var m_anchor := anchor
	var m_turn := place_turn
	var mirror := compute_non_overlapping_mirror(probe, anchor)
	if bool(mirror.get("valid", false)):
		m_anchor = mirror.cell
		m_turn = int(mirror.turn)
		var m_probe_chk: PartData = mirror.probe
		var m_hits_core := false
		for mc in m_probe_chk.cells():
			if protected_core_cells.has(mc):
				m_hits_core = true
				break
		if not m_hits_core:
			do_mirror = true
			for mc in m_probe_chk.cells():
				var mocc := player.model.part_at(mc)
				if mocc != null:
					remove_parts[mocc.uid] = mocc

	# 겹치는 기존 파츠 일괄 삭제 + 크레딧 환불 계산
	var refunded := 0
	var deleted_cnt := 0
	for uid_v in remove_parts.keys():
		var rp: PartData = remove_parts[uid_v]
		if rp != null:
			refunded += BalanceData.part_credit_cost(rp.kind)
			deleted_cnt += 1
		player.model.remove(int(uid_v))

	var primary_part := player.model.make_part(place_kind, anchor, place_turn)
	player.model.force_attach(primary_part, anchor)

	var mirrored_ok := false
	if do_mirror:
		var m_part := player.model.make_part(place_kind, m_anchor, m_turn)
		mirrored_ok = player.model.force_attach(m_part, m_anchor)

	last_refund_credits = refunded
	refund_credits_total += refunded

	# 재설치 후에도 선택된 파트 창에 해당 파트를 그대로 유지
	selected_installed_uid = -1
	_last_picked_cells.clear()
	_last_picked_anchor = Vector2i(9999, 9999)
	_push_undo_snapshot(before_overwrite)
	_refresh_ship()
	ShipModel.save_player_blueprint(player.model)
	if deleted_cnt > 0:
		_status_msg = "%s (%s · 기존 %d개 삭제 · +%d CR 환불)" % [
			"대칭 강제 덮어쓰기" if mirrored_ok else "강제 덮어쓰기",
			_part_display_title(place_kind), deleted_cnt, refunded
		]
	else:
		_status_msg = "대칭 강제 설치 완료 (%s)" % _part_display_title(place_kind) if mirrored_ok else "강제 설치 완료 (%s)" % _part_display_title(place_kind)
	_update_preview_and_stats()
	queue_redraw()
	return true

func try_interact_world(world_pos: Vector2, is_right_click: bool = false, is_touch: bool = false) -> bool:
	if test_flight_active or is_modal_open():
		return false
	var is_diag := player.model.diagonal_45
	var cell := player.local_cell_at(world_pos)
	if remove_mode or is_right_click:
		var existing := player.model.part_at(cell)
		if existing != null and player.model.can_remove_part(existing):
			var before_snap := _capture_snapshot()
			var mirror_c := ShipModel.mirror_cell(cell, is_diag, symmetry_axis_step)
			player.model.remove(existing.uid)
			if symmetry_enabled and mirror_c != cell:
				var twin := player.model.part_at(mirror_c)
				if twin != null and player.model.can_remove_part(twin):
					player.model.remove(twin.uid)
			_push_undo_snapshot(before_snap)
			_refresh_ship()
			ShipModel.save_player_blueprint(player.model)
			_status_msg = "파츠 제거 완료 (%s)" % _part_display_title(existing.kind)
			_update_preview_and_stats()
			return true
		_status_msg = "마지막 조종실(코어)은 제거할 수 없거나 빈 칸입니다"
		_update_preview_and_stats()
		return false

	var place_kind := get_active_place_kind()
	var place_turn := get_active_place_turn()
	var existing_installed := player.model.part_at(cell)

	# 덮어쓰기 ON -> 설치 가능 여부 확인 없이 빈 공간/기존 파츠/발화 구역 모두 강제 설치 (겹치면 삭제 + 환불)
	if overwrite_mode:
		selected_installed_uid = -1
		return _try_overwrite_place(cell, place_kind, place_turn, is_diag)

	# 덮어쓰기 OFF + 기존 설치물 터치:
	# 1회 터치 -> 해당 설치 파츠 선택 + 하이라이트 (기본 selected_kind 유지, 재설치 슬롯에 연동)
	# 동일 파츠 재터치 (천천히 터치든 빠른 두 번 터치든 동일한 단일 로직) -> 장착 해제!
	if existing_installed != null:
		if not player.model.can_remove_part(existing_installed):
			clear_selected_installed_part()
			_status_msg = "마지막 조종실(코어)은 장착 해제할 수 없습니다"
			_update_preview_and_stats()
			return false
		var picked_kind := existing_installed.kind
		var picked_turn := posmod(existing_installed.quarter_turn, 4)
		var picked_anchor := existing_installed.cell
		var picked_cells: Array[Vector2i] = existing_installed.cells().duplicate()
		if existing_installed.uid != selected_installed_uid:
			selected_installed_uid = existing_installed.uid
			reinstall_kind = picked_kind
			reinstall_turn = picked_turn
			_last_picked_kind = picked_kind
			_last_picked_turn = picked_turn
			_last_picked_anchor = picked_anchor
			_last_picked_cells = picked_cells
			_hover_cell = picked_anchor
			_sync_reinstall_badge()
			_sync_toggle_buttons()
			_sync_responsive_layout()
			_status_msg = "설치 파츠 선택: %s (한 번 더 터치 시 장착 해제)" % _part_display_title(picked_kind)
			_update_preview_and_stats()
			queue_redraw()
			return true
		var before_unequip := _capture_snapshot()
		var mirror_c := ShipModel.mirror_cell(cell, is_diag, symmetry_axis_step)
		player.model.remove(existing_installed.uid)
		if symmetry_enabled and mirror_c != cell:
			var twin_installed := player.model.part_at(mirror_c)
			if twin_installed != null and player.model.can_remove_part(twin_installed):
				player.model.remove(twin_installed.uid)
		selected_installed_uid = -1
		_push_undo_snapshot(before_unequip)
		_refresh_ship()
		ShipModel.save_player_blueprint(player.model)
		# 기본 selected_kind / quarter_turn / _palette_filter는 유지하고 재설치 파트로 연동
		reinstall_kind = picked_kind
		reinstall_turn = picked_turn
		_last_picked_kind = picked_kind
		_last_picked_turn = picked_turn
		_last_picked_anchor = picked_anchor
		_last_picked_cells = picked_cells
		_hover_cell = picked_anchor
		_sync_reinstall_badge()
		_sync_toggle_buttons()
		_sync_responsive_layout()
		_status_msg = "장착 해제: %s (빈 슬롯 터치 시 재설치)" % _part_display_title(picked_kind)
		_update_preview_and_stats()
		queue_redraw()
		return true

	selected_installed_uid = -1

	# 빈 공간 터치 (덮어쓰기 OFF): 선택된 파츠가 없으면 설치하지 않음
	if place_kind.is_empty():
		_status_msg = "먼저 하단 목록에서 설치할 파츠를 선택하세요"
		_update_preview_and_stats()
		return false

	# 덮어쓰기 OFF: 설치 가능 위치(녹색 영역 · 함체 인접 + 비중복 + 비발화)에만 설치 가능!
	var using_reinstall := has_reinstall_part()
	var probe := player.model.make_part(place_kind, Vector2i.ZERO, place_turn)
	var snap_cell := _nearest_valid_socket(world_pos, probe, BalanceData.CELL * (0.95 if is_touch else 0.55))
	var before_attach := _capture_snapshot()
	# 대칭 모드에서 주 파트와 대칭 파트가 겹치면(중심선 넘침) 대칭 OFF처럼 단일 설치!
	var mirror := compute_non_overlapping_mirror(probe, snap_cell)
	if player.model.attach(probe, snap_cell):
		var mirrored_ok := false
		if bool(mirror.get("valid", false)):
			var m_cell: Vector2i = mirror.cell
			var m_turn: int = int(mirror.turn)
			var m_probe := player.model.make_part(place_kind, Vector2i.ZERO, m_turn)
			if player.model.can_place(m_probe, m_cell):
				mirrored_ok = player.model.attach(m_probe, m_cell)
		# 파트 설치 해제 후 재설치해도 선택된 파트 창은 그대로 해당 파트로 유지!
		_last_picked_cells.clear()
		_last_picked_anchor = Vector2i(9999, 9999)
		_push_undo_snapshot(before_attach)
		_refresh_ship()
		ShipModel.save_player_blueprint(player.model)
		if using_reinstall:
			_status_msg = "대칭 재설치 완료" if mirrored_ok else "재설치 완료 (%d, %d)" % [snap_cell.x, snap_cell.y]
		else:
			_status_msg = "대칭 설치 완료" if mirrored_ok else "설치 완료 (%d, %d)" % [snap_cell.x, snap_cell.y]
		_update_preview_and_stats()
		return true
	if player.model.would_block_exhaust(probe, snap_cell):
		_status_msg = "발화 구역 · 추진기 배기 간섭으로 설치할 수 없습니다 (덮어쓰기 ON 시 강제 설치)"
	elif player.model.would_block_weapon_muzzle(probe, snap_cell):
		_status_msg = "무기 사선 · 무기 앞을 막아 설치할 수 없습니다 (덮어쓰기 ON 시 강제 설치)"
	else:
		_status_msg = "설치 가능 위치(녹색 영역)에만 설치할 수 있습니다"
	_update_preview_and_stats()
	return false

func _resolve_free_place_anchor(world_pos: Vector2, direct_cell: Vector2i, probe: PartData, is_touch: bool) -> Vector2i:
	if not _last_picked_cells.is_empty() and probe.kind == _last_picked_kind and probe.quarter_turn == _last_picked_turn:
		if (direct_cell in _last_picked_cells) and player.model.can_place_free(probe, _last_picked_anchor):
			return _last_picked_anchor
	if player.model.can_place_free(probe, direct_cell):
		return direct_cell
	# 멀티셀 파츠가 direct_cell을 포함하면서 빈 공간에 들어맞는 앵커 탐색
	var probe_offsets := probe.cells()
	if probe_offsets.size() > 1:
		var best_cand := Vector2i(9999, 9999)
		var best_d2 := INF
		var test_p := probe.duplicate_part()
		for off in probe_offsets:
			var cand := direct_cell - off
			if player.model.can_place_free(probe, cand):
				test_p.cell = cand
				var d2 := player.to_global(test_p.local_center_px()).distance_squared_to(world_pos)
				if d2 < best_d2:
					best_d2 = d2
					best_cand = cand
		if best_cand.x != 9999:
			return best_cand
	if is_touch:
		return _nearest_valid_socket(world_pos, probe, BalanceData.CELL * 0.95)
	return direct_cell

func _refresh_ship() -> void:
	player.refresh_mass()
	player.shield_layers = player.model.shield_capacity()
	if player.interior != null:
		player.interior.auto_sync_bulkheads_and_doors(true)
	player.rebuild_exhaust_particles()
	player.rebuild_voxel_renderer()
	player.queue_redraw()
	queue_redraw()

func is_modal_open() -> bool:
	return (_blueprint_backdrop != null and _blueprint_backdrop.visible) or (_catalog_backdrop != null and _catalog_backdrop.visible)

func _is_on_ui(screen_pos: Vector2) -> bool:
	if is_modal_open():
		return true
	for ctrl in [_header_panel, _top_info_panel, _crew_legend_panel, _zoom_panel, _bulkhead_upgrade_panel, _view_mode_panel, _bottom_dock_panel, _reinstall_panel, _settings_panel]:
		if ctrl != null and ctrl.visible and ctrl.get_global_rect().has_point(screen_pos):
			return true
	if mode_switcher != null and mode_switcher.is_point_inside(screen_pos):
		return true
	return false

func _viewport_to_world(screen_pos: Vector2) -> Vector2:
	return get_viewport().get_canvas_transform().affine_inverse() * screen_pos

func _reset_non_inst_gesture() -> void:
	_non_inst_press_active = false
	_non_inst_pointer = -99
	_non_inst_panning = false

func is_world_pos_non_installable(world_pos: Vector2, is_touch: bool = false) -> bool:
	if player == null or player.model == null or test_flight_active or is_modal_open() or remove_mode:
		return false
	var cell := player.local_cell_at(world_pos)
	var existing_installed := player.model.part_at(cell)
	var place_kind := get_active_place_kind()
	var place_turn := get_active_place_turn()

	# 덮어쓰기 ON: 파츠 미선택 빈 공간 또는 단독 코어 보호 셀(비코어 배치)만 설치 불가
	if overwrite_mode:
		if place_kind.is_empty():
			return existing_installed == null
		var prot := _sole_core_protected_cells(place_kind)
		return prot.has(cell)

	# 덮어쓰기 OFF:
	# 1) 기존 설치 파츠 위: 장착 해제 가능한 파츠는 1회 터치 선택·하이라이트 / 재터치 장착 해제, 단독 코어는 설치 불가 취급
	if existing_installed != null:
		return not player.model.can_remove_part(existing_installed)

	# 2) 빈 공간 + 선택 파츠 없음 -> 설치 불가 (드래그 패닝 가능)
	if place_kind.is_empty():
		return true

	# 3) 빈 공간 + 선택 파츠 있음 -> 유효 녹색 설치 슬롯(함체 인접 + 비중복 + 비발화)에 스냅 가능 여부 확인
	var probe := player.model.make_part(place_kind, Vector2i.ZERO, place_turn)
	var snap_cell := _nearest_valid_socket(world_pos, probe, BalanceData.CELL * (0.95 if is_touch else 0.55))
	return not player.model.can_place(probe, snap_cell)

func _notification(what: int) -> void:
	if what == NOTIFICATION_WM_MOUSE_EXIT:
		clear_mouse_hover()
	elif what == NOTIFICATION_APPLICATION_FOCUS_OUT or what == NOTIFICATION_WM_WINDOW_FOCUS_OUT:
		clear_mouse_hover()
		_pinch.reset()
		_pan_dragging = false
		_sym_press_active = false
		_dragging_sym_axis = false
		_sym_drag_moved = false
		_reset_non_inst_gesture()
		_last_touch_place_index = -1
		if _remove_sweep_active:
			end_remove_sweep()

func _apply_pinch_zoom_pan(step: Dictionary) -> void:
	if camera == null or not bool(step.get("apply", false)):
		return
	var old_z := maxf(0.14, camera.zoom.x)
	var new_z := clampf(old_z * float(step.get("zoom_ratio", 1.0)), 0.14, 2.40)
	var prev_mid: Vector2 = step.get("prev_mid", Vector2.ZERO)
	var curr_mid: Vector2 = step.get("curr_mid", Vector2.ZERO)
	camera.offset = TouchPinchScript.compute_anchored_offset(
		camera.global_position, camera.offset, get_viewport_rect().size, old_z, new_z, prev_mid, curr_mid
	)
	set_camera_zoom(new_z)
	camera.force_update_scroll()

func _zoom_camera_at_screen(target_z: float, screen_pos: Vector2) -> void:
	if camera == null:
		return
	var old_z := maxf(0.14, camera.zoom.x)
	var new_z := clampf(target_z, 0.14, 2.40)
	if is_equal_approx(old_z, new_z):
		return
	camera.offset = TouchPinchScript.compute_anchored_offset(
		camera.global_position, camera.offset, get_viewport_rect().size, old_z, new_z, screen_pos, screen_pos
	)
	set_camera_zoom(new_z)
	camera.force_update_scroll()

func _on_pinch_started_cleanup(second_finger_idx: int) -> void:
	_sym_press_active = false
	_dragging_sym_axis = false
	_sym_drag_moved = false
	_reset_non_inst_gesture()
	if _remove_sweep_active:
		end_remove_sweep()
	# 2손가락 핀치 시작 직전 200ms 이내 첫 손가락의 의도치 않은 파츠 설치/제거를 카메라 유지한 채 롤백
	if _last_touch_place_index != -1 and _last_touch_place_index != second_finger_idx and (Time.get_ticks_msec() - _last_touch_place_msec) <= 200 and _undo_stack.size() == _last_touch_place_undo_size:
		_last_touch_place_index = -1
		_rollback_accidental_touch_action()

func _input(event: InputEvent) -> void:
	# 터치 릴리스/취소는 UI 위에서 일어나도 항상 정리하여 잔류 유령 터치로 인한 화면 튐을 원천 차단
	if event is InputEventScreenTouch:
		var st := event as InputEventScreenTouch
		if not st.pressed or st.canceled:
			var was_pinch := _pinch.is_pinching()
			_pinch.on_touch_release(st.index)
			if _remove_sweep_active and _remove_sweep_pointer == st.index:
				end_remove_sweep()
			if was_pinch:
				_sym_press_active = false
				_dragging_sym_axis = false
				_sym_drag_moved = false
				_reset_non_inst_gesture()
			elif _non_inst_press_active and _non_inst_pointer == st.index and (st.canceled or _non_inst_panning or _is_on_ui(st.position)):
				_reset_non_inst_gesture()
		elif not is_modal_open() and _pinch.touch_count() >= 1 and not _pinch.has_touch(st.index):
			# 이미 1번 손가락이 캔버스에 닿아 있으면 2번 손가락 착지 시 즉시 핀치 쌍 고정 (UI 가장자리 착지에도 끊김·튐 없음)
			if _pinch.on_touch_press(st.index, st.position):
				_on_pinch_started_cleanup(st.index)
				get_viewport().set_input_as_handled()
				return
	elif event is InputEventScreenDrag and not is_modal_open():
		var sd := event as InputEventScreenDrag
		if _pinch.is_two_finger_active() and _pinch.has_touch(sd.index):
			var step := _pinch.on_touch_drag(sd.index, sd.position)
			_apply_pinch_zoom_pan(step)
			get_viewport().set_input_as_handled()
			return
		if _pinch.has_touch(sd.index):
			_pinch.sync_drag_position(sd.index, sd.position)
			if _pinch.is_pinching():
				get_viewport().set_input_as_handled()
				return
	elif event is InputEventMouseMotion:
		var mm_in := event as InputEventMouseMotion
		if mm_in.device != -1:
			var on_ui := test_flight_active or is_modal_open() or _is_on_ui(mm_in.position)
			if on_ui:
				clear_mouse_hover()
	elif event is InputEventMouseButton:
		var mb_in := event as InputEventMouseButton
		if mb_in.device != -1 and not mb_in.pressed and mb_in.button_index == MOUSE_BUTTON_LEFT:
			if _non_inst_press_active and _non_inst_pointer == -1 and (_non_inst_panning or _is_on_ui(mb_in.position)):
				_reset_non_inst_gesture()

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouse and event.device == -1:
		return
	if event is InputEventKey and event.pressed and not event.echo:
		var ke := event as InputEventKey
		if ke.keycode == KEY_ESCAPE:
			if is_modal_open():
				close_modals()
				return
			if not open_drawer.is_empty():
				set_open_drawer("")
				return
		if is_modal_open():
			return
		if ke.keycode == KEY_Z and (ke.ctrl_pressed or not ke.shift_pressed):
			if ke.ctrl_pressed and ke.shift_pressed:
				redo()
			else:
				undo()
			return
		if ke.keycode == KEY_Y:
			redo()
			return
		if ke.keycode == KEY_Q:
			rotate_part(-1)
		elif ke.keycode == KEY_R:
			rotate_part(1)
		elif ke.keycode == KEY_M:
			toggle_symmetry()
		elif ke.keycode == KEY_X:
			toggle_remove_mode()
		elif ke.keycode == KEY_V:
			cycle_view_mode()
		elif ke.keycode == KEY_1:
			set_view_mode("interior")
		elif ke.keycode == KEY_2:
			set_view_mode("exterior")
		elif ke.keycode == KEY_3:
			set_view_mode("crew_walk")
		elif ke.keycode == KEY_4:
			set_view_mode("power")
		elif ke.keycode == KEY_5:
			set_view_mode("cooling")
		elif ke.keycode == KEY_F:
			fit_camera_to_ship()
		elif ke.is_action_pressed("zoom_in") or ke.keycode == KEY_EQUAL:
			set_camera_zoom(camera.zoom.x * 1.15)
		elif ke.is_action_pressed("zoom_out") or ke.keycode == KEY_MINUS:
			set_camera_zoom(camera.zoom.x / 1.15)
	elif event is InputEventMagnifyGesture and not is_modal_open():
		if _pinch.should_ignore_magnify():
			return
		var mg := event as InputEventMagnifyGesture
		var safe_factor := clampf(float(mg.factor), 0.80, 1.25)
		_zoom_camera_at_screen(camera.zoom.x * safe_factor, mg.position)
	elif event is InputEventMouseMotion and not test_flight_active and not is_modal_open():
		var mm := event as InputEventMouseMotion
		var need_redraw := false
		var over_canvas := not _is_on_ui(mm.position)
		if not over_canvas:
			clear_mouse_hover()
		elif not _mouse_hover_active:
			_mouse_hover_active = true
			need_redraw = true
		if _sym_press_active:
			if not _sym_drag_moved and mm.position.distance_to(_sym_press_screen) >= 7.0:
				_sym_drag_moved = true
				_dragging_sym_axis = true
			if _dragging_sym_axis:
				set_symmetry_axis_from_world_x(_viewport_to_world(mm.position).x)
				return
		if _remove_sweep_active and _remove_sweep_pointer == -1:
			continue_remove_sweep(_viewport_to_world(mm.position))
			_hover_cell = player.local_cell_at(_viewport_to_world(mm.position))
			queue_redraw()
			return
		if _non_inst_press_active and _non_inst_pointer == -1:
			if not _non_inst_panning and mm.position.distance_to(_non_inst_press_screen) >= 6.0:
				_non_inst_panning = true
			if _non_inst_panning:
				var delta_scr := mm.position - _non_inst_prev_screen
				_non_inst_prev_screen = mm.position
				camera.offset -= delta_scr / maxf(0.14, camera.zoom.x)
				camera.force_update_scroll()
				queue_redraw()
				return
			_non_inst_prev_screen = mm.position
		if _pan_dragging:
			camera.offset -= mm.relative / maxf(0.14, camera.zoom.x)
			need_redraw = true
		if over_canvas:
			var next_hover := player.local_cell_at(_viewport_to_world(mm.position))
			if next_hover != _hover_cell:
				_hover_cell = next_hover
				need_redraw = true
		if need_redraw:
			queue_redraw()
			if _weapon_arc_overlay != null:
				_weapon_arc_overlay.queue_redraw()
	elif event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_MIDDLE:
			_pan_dragging = mb.pressed
			return
		if not mb.pressed:
			if _remove_sweep_active and _remove_sweep_pointer == -1:
				end_remove_sweep()
				return
			if _sym_press_active:
				var was_arrow := _sym_press_arrow
				var was_moved := _sym_drag_moved
				_sym_press_active = false
				_dragging_sym_axis = false
				_sym_drag_moved = false
				if was_arrow and not was_moved:
					toggle_diagonal_45()
				elif not was_moved:
					var mwp := _viewport_to_world(mb.position)
					_hover_cell = player.local_cell_at(mwp)
					try_interact_world(mwp, false, false)
				return
			if _non_inst_press_active and _non_inst_pointer == -1 and mb.button_index == MOUSE_BUTTON_LEFT:
				var was_panning := _non_inst_panning
				_reset_non_inst_gesture()
				if not was_panning and (not get_active_place_kind().is_empty() or selected_installed_uid != -1):
					deselect_part()
					_status_msg = "설치 불가 영역 클릭 · 파츠 선택 해제"
					_update_preview_and_stats()
				return
			return
		if _is_on_ui(mb.position):
			return
		if not open_drawer.is_empty():
			set_open_drawer("")
			return
		if mb.button_index == MOUSE_BUTTON_WHEEL_UP:
			_zoom_camera_at_screen(camera.zoom.x * 1.14, mb.position)
			return
		if mb.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			_zoom_camera_at_screen(camera.zoom.x / 1.14, mb.position)
			return
		if mb.button_index == MOUSE_BUTTON_LEFT:
			if is_screen_on_axis_arrow(mb.position):
				_sym_press_active = true
				_sym_press_arrow = true
				_sym_press_screen = mb.position
				_sym_drag_moved = false
				return
			if (not remove_mode and is_screen_on_axis_line(mb.position)) or (remove_mode and is_screen_on_axis_handle_or_exposed(mb.position)):
				_sym_press_active = true
				_sym_press_arrow = false
				_sym_press_screen = mb.position
				_sym_drag_moved = false
				return
			if remove_mode:
				begin_remove_sweep(_viewport_to_world(mb.position), -1)
				return
			var m_world := _viewport_to_world(mb.position)
			if is_world_pos_non_installable(m_world, false):
				_non_inst_press_active = true
				_non_inst_pointer = -1
				_non_inst_press_screen = mb.position
				_non_inst_prev_screen = mb.position
				_non_inst_panning = false
				return
			try_interact_world(m_world, false, false)
		elif mb.button_index == MOUSE_BUTTON_RIGHT:
			begin_remove_sweep(_viewport_to_world(mb.position), -1)
	elif event is InputEventScreenTouch:
		var st := event as InputEventScreenTouch
		if st.pressed and not st.canceled:
			if _is_on_ui(st.position):
				return
			var became_pinch := _pinch.on_touch_press(st.index, st.position)
			if became_pinch:
				_on_pinch_started_cleanup(st.index)
				return
			if _pinch.is_in_grace():
				return
			if not open_drawer.is_empty():
				set_open_drawer("")
				return
			if is_screen_on_axis_arrow(st.position):
				_sym_press_active = true
				_sym_press_arrow = true
				_sym_press_screen = st.position
				_sym_drag_moved = false
				return
			if (not remove_mode and is_screen_on_axis_line(st.position)) or (remove_mode and is_screen_on_axis_handle_or_exposed(st.position)):
				_sym_press_active = true
				_sym_press_arrow = false
				_sym_press_screen = st.position
				_sym_drag_moved = false
				return
			var world_pos := _viewport_to_world(st.position)
			_hover_cell = player.local_cell_at(world_pos)
			if remove_mode:
				var erased := begin_remove_sweep(world_pos, st.index)
				if erased > 0:
					_last_touch_place_msec = Time.get_ticks_msec()
					_last_touch_place_index = st.index
					_last_touch_place_undo_size = _undo_stack.size()
			else:
				if is_world_pos_non_installable(world_pos, true):
					_non_inst_press_active = true
					_non_inst_pointer = st.index
					_non_inst_press_screen = st.position
					_non_inst_prev_screen = st.position
					_non_inst_panning = false
					return
				var placed := try_interact_world(world_pos, false, true)
				if placed:
					_last_touch_place_msec = Time.get_ticks_msec()
					_last_touch_place_index = st.index
					_last_touch_place_undo_size = _undo_stack.size()
		else:
			var was_pinch := _pinch.is_pinching()
			_pinch.on_touch_release(st.index)
			if _remove_sweep_active and _remove_sweep_pointer == st.index:
				end_remove_sweep()
				return
			if was_pinch:
				_sym_press_active = false
				_dragging_sym_axis = false
				_sym_drag_moved = false
				_reset_non_inst_gesture()
				return
			if _non_inst_press_active and _non_inst_pointer == st.index:
				var was_panning := _non_inst_panning
				_reset_non_inst_gesture()
				if not st.canceled and not was_panning and (not get_active_place_kind().is_empty() or selected_installed_uid != -1):
					deselect_part()
					_status_msg = "설치 불가 영역 터치 · 파츠 선택 해제"
					_update_preview_and_stats()
				return
			if _sym_press_active and _pinch.touch_count() == 0:
				var was_arrow := _sym_press_arrow
				var was_moved := _sym_drag_moved
				_sym_press_active = false
				_dragging_sym_axis = false
				_sym_drag_moved = false
				if was_arrow and not was_moved:
					toggle_diagonal_45()
				elif not was_moved:
					var wp := _viewport_to_world(st.position)
					_hover_cell = player.local_cell_at(wp)
					try_interact_world(wp, false, true)
	elif event is InputEventScreenDrag and not is_modal_open():
		var sd := event as InputEventScreenDrag
		if _pinch.is_two_finger_active() and _pinch.has_touch(sd.index):
			var step := _pinch.on_touch_drag(sd.index, sd.position)
			_apply_pinch_zoom_pan(step)
			return
		if _pinch.is_pinching():
			_pinch.sync_drag_position(sd.index, sd.position)
			return
		_pinch.sync_drag_position(sd.index, sd.position)
		if not test_flight_active:
			if _sym_press_active:
				if not _sym_drag_moved and sd.position.distance_to(_sym_press_screen) >= 8.0:
					_sym_drag_moved = true
					_dragging_sym_axis = true
				if _dragging_sym_axis:
					set_symmetry_axis_from_world_x(_viewport_to_world(sd.position).x)
				return
			if _non_inst_press_active and _non_inst_pointer == sd.index:
				if not _non_inst_panning and sd.position.distance_to(_non_inst_press_screen) >= 8.0:
					_non_inst_panning = true
				if _non_inst_panning:
					var delta_scr := sd.position - _non_inst_prev_screen
					_non_inst_prev_screen = sd.position
					camera.offset -= delta_scr / maxf(0.14, camera.zoom.x)
					camera.force_update_scroll()
					queue_redraw()
					return
				_non_inst_prev_screen = sd.position
				return
			if remove_mode and not _is_on_ui(sd.position):
				var wpos := _viewport_to_world(sd.position)
				if not _remove_sweep_active:
					begin_remove_sweep(wpos, sd.index)
				else:
					continue_remove_sweep(wpos)
				_hover_cell = player.local_cell_at(wpos)
				queue_redraw()

func _physics_process(_delta: float) -> void:
	if test_flight_active:
		var fwd := Input.get_axis("thrust_reverse", "thrust_forward")
		var turn := Input.get_axis("turn_left", "turn_right")
		var strafe := Input.get_axis("strafe_left", "strafe_right")
		player.apply_player_thrusters(maxf(fwd, 0.0), maxf(-fwd, 0.0), turn, strafe)
		camera.global_position = player.global_position
		queue_redraw()
		if _weapon_arc_overlay != null:
			_weapon_arc_overlay.queue_redraw()
		if _warning_overlay != null:
			_warning_overlay.queue_redraw()
		if _callout_overlay != null:
			_callout_overlay.queue_redraw()
	else:
		if camera.global_position != player.global_position:
			camera.global_position = player.global_position
			queue_redraw()
		if _weapon_arc_overlay != null and selected_installed_uid != -1:
			_weapon_arc_overlay.queue_redraw()
		if _warning_overlay != null and player != null and player.model != null and not player.model.disconnected_parts().is_empty():
			_warning_overlay.queue_redraw()

# ==============================================================================
# 6. 시안 전술 캔버스 오버레이 (블루프린트 그리드 · 골드 전방선 · 시안 설치 슬롯 · 적색 발화 구역 콜아웃)
# ==============================================================================

func _collect_exhaust_danger_zones() -> Array[Dictionary]:
	var zones: Array[Dictionary] = []
	if player == null or player.model == null:
		return zones
	var occ := player.model.occupied()
	var seen: Dictionary = {}
	for part in player.model.parts:
		var act := str(part.spec().get("actuator", ""))
		if act != "forward" and act != "reverse":
			continue
		var thrust_dir := Vector2.RIGHT.rotated(float(part.quarter_turn) * PI * 0.5)
		if act == "reverse":
			thrust_dir = -thrust_dir
		var ex_step := Vector2i(roundi(-thrust_dir.x), roundi(-thrust_dir.y))
		if ex_step == Vector2i.ZERO:
			continue
		for base_c in part.cells():
			for dist_i in [1, 2]:
				var ec: Vector2i = base_c + ex_step * dist_i
				if occ.has(ec):
					break
				if not seen.has(ec):
					seen[ec] = true
					zones.append({"cell": ec, "dir": Vector2(ex_step), "step_idx": dist_i})
	return zones

func _collect_weapon_muzzle_danger_zones() -> Array[Dictionary]:
	var zones: Array[Dictionary] = []
	if player == null or player.model == null:
		return zones
	var occ := player.model.occupied()
	var seen: Dictionary = {}
	for part in player.model.parts:
		if not ShipModel.is_forward_blocked_weapon_kind(part.kind):
			continue
		var fire_dir := Vector2.RIGHT.rotated(float(part.quarter_turn) * PI * 0.5)
		var fire_step := Vector2i(roundi(fire_dir.x), roundi(fire_dir.y))
		if fire_step == Vector2i.ZERO:
			continue
		var own := part.cells()
		for base_c in own:
			if (base_c + fire_step) in own:
				continue
			for dist_i in range(1, ShipModel.WEAPON_MUZZLE_KEEPOUT_DEPTH + 1):
				var mc: Vector2i = base_c + fire_step * dist_i
				if occ.has(mc):
					break
				if not seen.has(mc):
					seen[mc] = true
					zones.append({"cell": mc, "dir": Vector2(fire_step), "step_idx": dist_i})
	return zones

func _pick_display_socket(candidates: Array[Vector2i]) -> Vector2i:
	if not _last_picked_cells.is_empty() and selected_kind == _last_picked_kind and quarter_turn == _last_picked_turn:
		if (_hover_cell in _last_picked_cells) and _cached_candidate_set.has(_last_picked_anchor):
			return _last_picked_anchor
	if _cached_candidate_set.has(_hover_cell):
		return _hover_cell
	if candidates.is_empty():
		return Vector2i(999, 999)
	# 기본 하이라이트: 주 함체(연결 파츠) 인접 우측 측면 슬롯을 최우선 선택 (미연결 파츠 주변으로 콜아웃이 튀지 않도록)
	var conn_uids := player.model.primary_connected_uids()
	var best := candidates[0]
	var best_score := -999999.0
	for c in candidates:
		var world_p := player.to_global(Vector2(c) * BalanceData.CELL)
		var rel := world_p - player.global_position
		var score := rel.x * 1.6 - absf(rel.y) * 0.65
		var adj_main := false
		for ax in ShipModel.CARDINAL_AXES:
			var nbp := player.model.part_at(c + ax)
			if nbp != null and conn_uids.has(nbp.uid):
				adj_main = true
				break
		if adj_main:
			score += 2000.0
		if score > best_score:
			best_score = score
			best = c
	return best

func get_hover_preview_anchor() -> Vector2i:
	if player == null or player.model == null or remove_mode or not _mouse_hover_active or _hover_cell.x == 999:
		return Vector2i(999, 999)
	var active_kind := get_active_place_kind()
	if active_kind.is_empty():
		return Vector2i(999, 999)
	var active_turn := get_active_place_turn()
	var probe := PartData.new(0, active_kind, Vector2i.ZERO, active_turn)
	if overwrite_mode:
		var ov_anchor := _resolve_overwrite_anchor(_hover_cell, probe)
		return ov_anchor if ov_anchor.x != 9999 else Vector2i(999, 999)
	if player.model.can_place(probe, _hover_cell):
		return _hover_cell
	var probe_offsets := probe.cells()
	if probe_offsets.size() > 1:
		for off in probe_offsets:
			var cand := _hover_cell - off
			if player.model.can_place(probe, cand):
				return cand
	return Vector2i(999, 999)

func _draw_part_hover_preview(probe: PartData, anchor_cell: Vector2i, primary: bool, is_overwrite: bool) -> void:
	var cs := BalanceData.CELL
	var half := cs * 0.5
	var ghost := probe.duplicate_part()
	ghost.cell = anchor_cell
	var cells := ghost.cells()
	if cells.is_empty():
		return
	var min_v := Vector2(INF, INF)
	var max_v := Vector2(-INF, -INF)
	for c in cells:
		min_v.x = minf(min_v.x, float(c.x))
		min_v.y = minf(min_v.y, float(c.y))
		max_v.x = maxf(max_v.x, float(c.x))
		max_v.y = maxf(max_v.y, float(c.y))
	var center_local := ((min_v + max_v) * 0.5) * cs
	var span_cells := Vector2(max_v.x - min_v.x + 1.0, max_v.y - min_v.y + 1.0)
	var sprite_rot := float(ghost.quarter_turn) * PI * 0.5 + PI * 0.5
	var box_info := ShipBodyScript.sprite_draw_box_cells(ghost.kind, span_cells, ghost.quarter_turn)
	var draw_size: Vector2 = (box_info.size_cells as Vector2) * cs * 0.96
	var draw_offset: Vector2 = (box_info.offset_cells as Vector2) * cs * 0.96

	var alpha_mul := 1.0 if primary else 0.72
	# 설치 가능 위치 마우스 오버: 실제 설치된 파츠 스프라이트를 약간 어둡게(0.64~0.76) 표시
	var dark_tint := Color(0.64, 0.70, 0.78, 0.88 * alpha_mul)
	var tex_variant := "roof" if view_mode == "exterior" else "cutaway"
	var tex := CosmoteerAssetsScript.get_part_texture(ghost.kind, tex_variant)

	# 1) 어두운 베이스 데크 백플레이트 (빈 공간/기존 파츠 위에서도 실제 설치 실루엣이 선명하게 보이도록)
	draw_set_transform(player.global_position, player.global_rotation)
	for pc in cells:
		var cpos := Vector2(pc) * cs
		var rect := Rect2(cpos - Vector2.ONE * (half * 0.96), Vector2.ONE * (cs * 0.96))
		draw_rect(rect, Color(0.05, 0.08, 0.13, 0.58 * alpha_mul), true)

	# 2) 실제 설치된 모습 스프라이트 (약간 어둡게 변조 · 돌출 노즐 및 포탑 원작 비율 반영)
	var world_center := player.to_global(center_local)
	var world_rot := player.global_rotation + sprite_rot
	draw_set_transform(world_center, world_rot)
	if tex != null:
		draw_texture_rect(tex, Rect2(-draw_size * 0.5 + draw_offset, draw_size), false, dark_tint)
		var turret_tex := CosmoteerAssetsScript.get_turret_texture(ghost.kind) if view_mode != "crew_walk" else null
		if turret_tex != null:
			var t_sc := ShipBodyScript.weapon_turret_scale_for_kind(ghost.kind)
			var t_sz := turret_tex.get_size() * (cs * 0.96 * t_sc / 44.0)
			draw_texture_rect(turret_tex, Rect2(-t_sz * 0.5, t_sz), false, dark_tint)
	else:
		PartSlotCard.draw_part_emblem(self, ghost.kind, Rect2(-draw_size * 0.5, draw_size))
		draw_rect(Rect2(-draw_size * 0.5, draw_size), Color(0.03, 0.06, 0.10, 0.42), true)

	# 3) 외곽 정렬 테두리 + 코너 브래킷 (일반=시안, 덮어쓰기=앰버 골드)
	draw_set_transform(player.global_position, player.global_rotation)
	var border_col := (Color(1.0, 0.80, 0.34, 0.92 * alpha_mul) if is_overwrite else Color(0.42, 0.94, 1.0, 0.86 * alpha_mul))
	for pc in cells:
		var cpos := Vector2(pc) * cs
		var rect := Rect2(cpos - Vector2.ONE * (half * 0.96), Vector2.ONE * (cs * 0.96))
		draw_rect(rect, border_col, false, 1.8 if primary else 1.3)
		if primary:
			var b_len := cs * 0.22
			var br := rect.grow(2.0)
			var bc := Color(1.0, 0.90, 0.56, 0.96) if is_overwrite else Color(0.84, 0.99, 1.0, 0.96)
			draw_line(br.position, br.position + Vector2(b_len, 0), bc, 2.2)
			draw_line(br.position, br.position + Vector2(0, b_len), bc, 2.2)
			draw_line(Vector2(br.end.x, br.position.y), Vector2(br.end.x - b_len, br.position.y), bc, 2.2)
			draw_line(Vector2(br.end.x, br.position.y), Vector2(br.end.x, br.position.y + b_len), bc, 2.2)
			draw_line(Vector2(br.position.x, br.end.y), Vector2(br.position.x + b_len, br.end.y), bc, 2.2)
			draw_line(Vector2(br.position.x, br.end.y), Vector2(br.position.x, br.end.y - b_len), bc, 2.2)
			draw_line(br.end, br.end - Vector2(b_len, 0), bc, 2.2)
			draw_line(br.end, br.end - Vector2(0, b_len), bc, 2.2)

func _draw_cyan_socket_ghost(probe: PartData, at_cell: Vector2i, primary: bool) -> void:
	var cs := BalanceData.CELL
	var half := cs * 0.5
	var ghost := probe.duplicate_part()
	ghost.cell = at_cell
	var alpha_mul := 1.0 if primary else 0.72
	for pc in ghost.cells():
		var center := Vector2(pc) * cs
		var rect := Rect2(center - Vector2.ONE * (half * 0.94), Vector2.ONE * (cs * 0.94))
		draw_rect(rect, Color(0.14, 0.72, 0.84, 0.28 * alpha_mul), true)
		draw_rect(rect, Color(0.36, 0.92, 1.0, 0.88 * alpha_mul), false, 2.0 if primary else 1.5)
		draw_line(rect.position + Vector2(4, 4), rect.end - Vector2(4, 4), Color(0.46, 0.94, 1.0, 0.42 * alpha_mul), 1.4)
		draw_line(Vector2(rect.end.x - 4, rect.position.y + 4), Vector2(rect.position.x + 4, rect.end.y - 4), Color(0.46, 0.94, 1.0, 0.42 * alpha_mul), 1.4)
		if primary:
			var b_len := cs * 0.23
			var br := rect.grow(2.2)
			var bc := Color(0.86, 0.99, 1.0, 0.98)
			# 4개 코너 브래킷 (⌜ ⌝ ⌞ ⌟)
			draw_line(br.position, br.position + Vector2(b_len, 0), bc, 2.5)
			draw_line(br.position, br.position + Vector2(0, b_len), bc, 2.5)
			draw_line(Vector2(br.end.x, br.position.y), Vector2(br.end.x - b_len, br.position.y), bc, 2.5)
			draw_line(Vector2(br.end.x, br.position.y), Vector2(br.end.x, br.position.y + b_len), bc, 2.5)
			draw_line(Vector2(br.position.x, br.end.y), Vector2(br.position.x + b_len, br.end.y), bc, 2.5)
			draw_line(Vector2(br.position.x, br.end.y), Vector2(br.position.x, br.end.y - b_len), bc, 2.5)
			draw_line(br.end, br.end - Vector2(b_len, 0), bc, 2.5)
			draw_line(br.end, br.end - Vector2(0, b_len), bc, 2.5)

static func badge_callout_style(badge_kind: String) -> Dictionary:
	match badge_kind:
		"BROKEN":
			return {"text": "파괴됨", "bg": Color(0.165, 0.035, 0.055, 0.95), "border": Color("ff4757"), "fg": Color("ffe0e2")}
		"LOW_CORE":
			return {"text": "코어 용량 부족", "bg": Color(0.180, 0.035, 0.082, 0.95), "border": Color("ff477e"), "fg": Color("ffe2ec")}
		"NO_POWER":
			return {"text": "전력 없음", "bg": Color(0.160, 0.095, 0.025, 0.95), "border": Color("ffae42"), "fg": Color("fff0c4")}
		"NO_ACCESS":
			return {"text": "이동 불가", "bg": Color(0.155, 0.042, 0.065, 0.95), "border": Color("ff5c66"), "fg": Color("ffe0e4")}
		"NO_AMMO":
			return {"text": "탄약 없음", "bg": Color(0.160, 0.095, 0.025, 0.95), "border": Color("ffae42"), "fg": Color("fff0c4")}
		"OVERHEAT":
			return {"text": "과열 경고", "bg": Color(0.180, 0.055, 0.025, 0.95), "border": Color("ff6e38"), "fg": Color("ffe6d2")}
	return {}

## 현재 화면에 표시 중인 상태 뱃지 중 함선 외곽에 위치한 대표 1개만 텍스트 콜아웃 대상으로 선정
func pick_outer_badge_callout(avoid_world_pts: Array[Vector2] = []) -> Dictionary:
	if player == null or player.model == null or player.interior == null:
		return {}
	if view_mode == "exterior" or view_mode == "crew_walk":
		return {}
	var sim: ShipInteriorSim = player.interior
	var badge_t := sim._resolve_badge_time(-1.0)
	if not ShipInteriorSim.is_badge_visible_at(badge_t):
		return {}
	var is_clean := (view_mode == "interior")
	var is_cooling := (view_mode == "cooling")
	var blocked_cells: Dictionary = {}
	if is_clean:
		var wi := sim.compute_crew_walkability()
		for uc in (wi.unreachable_room_cells as Array):
			blocked_cells[uc as Vector2i] = true
		for ic in (wi.isolated_corridor_cells as Array):
			blocked_cells[ic as Vector2i] = true

	var origin := player.global_position
	var best: Dictionary = {}
	var best_score := -999999.0
	for p in player.model.parts:
		if not player.model.is_part_connected(p.uid):
			continue
		var bkind := ""
		if is_cooling:
			if p.hp <= 0.0 or str(sim.part_status.get(p.uid, "")) == "BROKEN":
				bkind = "BROKEN"
			elif float(sim.part_temp_c.get(p.uid, 24.0)) >= 75.0:
				bkind = "OVERHEAT"
		else:
			bkind = sim.get_part_displayed_badge(p, badge_t, is_clean, blocked_cells)
		if bkind.is_empty():
			continue
		var st := badge_callout_style(bkind)
		if st.is_empty():
			continue
		var wpos := player.to_global(p.local_center_px())
		var rel := wpos - origin
		# 함선 외곽(중심에서 멀수록 + 좌측/상좌측 외곽 우선)을 선택하여 우하단 "발화 구역"·우측 "설치 가능"과 겹치지 않게 배치
		var score := rel.length() * 1.15 + maxf(0.0, -rel.x) * 0.55 - absf(rel.y) * 0.10
		for av in avoid_world_pts:
			if wpos.distance_to(av) < BalanceData.CELL * 2.2:
				score -= 140.0
		if score > best_score:
			best_score = score
			best = {
				"part": p,
				"badge": bkind,
				"text": str(st.text),
				"bg": st.bg,
				"border": st.border,
				"fg": st.fg,
				"world_pos": wpos,
			}
	return best

func _draw_world_callout(anchor_world: Vector2, offset_px: Vector2, text: String, bg: Color, border: Color, text_col: Color, align_right: bool = false) -> void:
	if _callout_overlay != null:
		_callout_queue.append({
			"anchor": anchor_world,
			"offset": offset_px,
			"text": text,
			"bg": bg,
			"border": border,
			"text_col": text_col,
			"align_right": align_right,
		})
	else:
		_draw_world_callout_on(self, anchor_world, offset_px, text, bg, border, text_col, align_right)

func _draw_world_callout_overlay() -> void:
	if _callout_overlay == null or player == null or test_flight_active:
		return
	for item in _callout_queue:
		_draw_world_callout_on(
			_callout_overlay,
			item.anchor as Vector2,
			item.offset as Vector2,
			str(item.text),
			item.bg as Color,
			item.border as Color,
			item.text_col as Color,
			bool(item.align_right)
		)

func _draw_world_callout_on(canvas: CanvasItem, anchor_world: Vector2, offset_px: Vector2, text: String, bg: Color, border: Color, text_col: Color, align_right: bool = false) -> void:
	var font := _ui_font if _ui_font != null else ThemeDB.fallback_font
	if font == null or camera == null or canvas == null:
		return
	var inv_z := 1.0 / maxf(camera.zoom.x, 0.20)
	var fsz := maxi(12, roundi(14.0 * clampf(inv_z, 0.75, 1.85)))
	var text_sz := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, fsz)
	var pad := Vector2(12.0, 7.0) * clampf(inv_z, 0.75, 1.85)
	var box_sz := text_sz + pad * 2.0
	var box_pos := anchor_world + offset_px * clampf(inv_z, 0.75, 1.85)
	if align_right:
		box_pos.x -= box_sz.x

	# 화면 좌우 클리핑 방지 클램프
	var vp := get_viewport_rect().size
	var cam_center := camera.global_position + camera.offset
	var half_world := (vp * 0.5) * inv_z
	var min_wx := cam_center.x - half_world.x + 10.0 * inv_z
	var max_wx := cam_center.x + half_world.x - box_sz.x - 10.0 * inv_z
	if min_wx < max_wx:
		box_pos.x = clampf(box_pos.x, min_wx, max_wx)

	var box_rect := Rect2(box_pos, box_sz)
	var target_edge := Vector2(
		clampf(anchor_world.x, box_rect.position.x + 8.0 * inv_z, box_rect.end.x - 8.0 * inv_z),
		box_rect.end.y if anchor_world.y > box_rect.get_center().y else box_rect.position.y
	)
	if absf(anchor_world.x - box_rect.get_center().x) > box_sz.x * 0.55 and anchor_world.y >= box_rect.position.y - 16.0 * inv_z and anchor_world.y <= box_rect.end.y + 16.0 * inv_z:
		target_edge = Vector2(box_rect.position.x if anchor_world.x < box_rect.position.x else box_rect.end.x, box_rect.get_center().y)

	canvas.draw_line(anchor_world, target_edge, border, 1.9 * clampf(inv_z, 0.8, 1.6), true)
	canvas.draw_circle(anchor_world, 2.6 * clampf(inv_z, 0.8, 1.6), border.lightened(0.2))

	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	var b_px := maxi(1, roundi(1.6 * clampf(inv_z, 0.8, 1.5)))
	sb.border_width_left = b_px
	sb.border_width_right = b_px
	sb.border_width_top = b_px
	sb.border_width_bottom = b_px
	sb.set_corner_radius_all(maxi(5, roundi(7.0 * clampf(inv_z, 0.8, 1.5))))
	canvas.draw_style_box(sb, box_rect)

	var baseline := box_rect.position + Vector2(pad.x, pad.y + font.get_ascent(fsz) - 1.0)
	canvas.draw_string(font, baseline, text, HORIZONTAL_ALIGNMENT_LEFT, -1, fsz, text_col)

static func is_weapon_kind(kind: String) -> bool:
	if kind.is_empty():
		return false
	var wkey := "missile" if kind == "missile_launcher" else ("mini_missile" if kind == "mini_missile_launcher" else kind)
	return BalanceData.WEAPONS.has(wkey) or CosmoteerWeaponRigs.has_weapon_rig(kind)

static func get_weapon_firing_arc_deg(kind: String) -> float:
	if not is_weapon_kind(kind):
		return 0.0
	var spec := BalanceData.weapon_spec(kind)
	if spec.has("firing_arc_deg"):
		return clampf(float(spec.get("firing_arc_deg", 120.0)), 12.0, 360.0)
	var motion := CosmoteerWeaponRigs.get_weapon_motion(kind)
	if motion.has("firing_arc_deg") and float(motion.get("firing_arc_deg", 0.0)) > 0.0:
		return clampf(float(motion.get("firing_arc_deg", 120.0)), 12.0, 360.0)
	if kind == "missile_launcher":
		return 90.0
	if kind == "mini_missile_launcher":
		return 60.0
	return 120.0

static func get_weapon_arc_color(kind: String) -> Color:
	var spec := BalanceData.weapon_spec(kind)
	if spec.has("color"):
		return Color(str(spec.get("color", "6ef2ff")))
	var mod: Dictionary = BalanceData.MODULES.get(kind, {})
	if mod.has("stroke"):
		return Color(str(mod.get("stroke", "6ef2ff")))
	return Color("6ef2ff")

func _weapon_arc_descriptor(part: PartData, source: String) -> Dictionary:
	var cs := BalanceData.CELL
	var arc_deg := get_weapon_firing_arc_deg(part.kind)
	var aim_local := float(part.quarter_turn) * PI * 0.5
	var hull_rot := aim_local + PI * 0.5
	var rig := CosmoteerWeaponRigs.get_rig(part.kind)
	var piv_off: Vector2 = (rig.get("pivot", Vector2.ZERO) as Vector2) if not rig.is_empty() else Vector2.ZERO
	var pivot_local := part.local_center_px() + (piv_off * cs * 0.96).rotated(hull_rot)
	var cells := part.cells()
	var min_x := 999
	var max_x := -999
	var min_y := 999
	var max_y := -999
	for c in cells:
		min_x = mini(min_x, c.x)
		max_x = maxi(max_x, c.x)
		min_y = mini(min_y, c.y)
		max_y = maxi(max_y, c.y)
	var span_cells := maxi(max_x - min_x + 1, max_y - min_y + 1)
	var radius := maxf(cs * 2.15, (float(span_cells) * 0.5 + 1.45) * cs)
	return {
		"source": source,
		"uid": part.uid,
		"kind": part.kind,
		"cell": part.cell,
		"quarter_turn": posmod(part.quarter_turn, 4),
		"arc_deg": arc_deg,
		"pivot_local": pivot_local,
		"aim_angle_local": aim_local,
		"radius": radius,
		"color": get_weapon_arc_color(part.kind),
	}

func get_weapon_arc_indicator_targets() -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	if player == null or player.model == null or test_flight_active or remove_mode:
		return out
	var active_kind := get_active_place_kind()
	var sel_part := get_selected_installed_part()
	if active_kind.is_empty() and sel_part != null:
		active_kind = sel_part.kind
	if not is_weapon_kind(active_kind):
		return out

	# 1) 현재 함선에 이미 설치된 동일 무기 파츠 전부 표시
	for p in player.model.parts:
		if p.kind == active_kind:
			var src := "selected_installed" if p.uid == selected_installed_uid else "installed"
			out.append(_weapon_arc_descriptor(p, src))

	# 2) 새로 배치할 위치(호버 또는 활성 슬롯 + 대칭 미러) 프리뷰 사격각 부채꼴 표시
	var place_kind := get_active_place_kind()
	if not place_kind.is_empty() and place_kind == active_kind and selected_installed_uid == -1:
		var place_turn := get_active_place_turn()
		var probe := PartData.new(0, place_kind, Vector2i.ZERO, place_turn)
		var hover_anchor := get_hover_preview_anchor()
		var anchor := hover_anchor
		if anchor.x == 999:
			var candidates := _get_cached_candidates(probe)
			anchor = _pick_display_socket(candidates)
		if anchor.x != 999:
			var p_prev := PartData.new(-100, place_kind, anchor, place_turn)
			out.append(_weapon_arc_descriptor(p_prev, "preview"))
			var mirror := compute_non_overlapping_mirror(probe, anchor)
			if bool(mirror.get("valid", false)):
				var m_probe: PartData = mirror.probe
				var m_cell: Vector2i = mirror.cell
				var m_ok: bool = overwrite_mode or player.model.can_place(m_probe, m_cell)
				if m_ok and overwrite_mode:
					var prot_cells := _sole_core_protected_cells(place_kind)
					for mc_chk in m_probe.cells():
						if prot_cells.has(mc_chk):
							m_ok = false
							break
				if m_ok:
					var m_prev := PartData.new(-101, place_kind, m_cell, int(mirror.turn))
					out.append(_weapon_arc_descriptor(m_prev, "preview_mirror"))
	return out

func _draw_part_perimeter_highlight(canvas: Node2D, part: PartData, fill_col: Color, glow_col: Color, border_col: Color, draw_brackets: bool) -> void:
	if part == null:
		return
	var cs := BalanceData.CELL
	var half := cs * 0.5
	var cell_set: Dictionary = {}
	var min_p := Vector2(INF, INF)
	var max_p := Vector2(-INF, -INF)
	for c in part.cells():
		cell_set[c] = true
		var center := Vector2(c) * cs
		var rect := Rect2(center - Vector2.ONE * half, Vector2.ONE * cs)
		canvas.draw_rect(rect, fill_col, true)
		min_p = Vector2(minf(min_p.x, rect.position.x), minf(min_p.y, rect.position.y))
		max_p = Vector2(maxf(max_p.x, rect.end.x), maxf(max_p.y, rect.end.y))
	for c in part.cells():
		var center := Vector2(c) * cs
		var edges := [
			[Vector2i(0, -1), center + Vector2(-half, -half), center + Vector2(half, -half)],
			[Vector2i(0, 1), center + Vector2(-half, half), center + Vector2(half, half)],
			[Vector2i(-1, 0), center + Vector2(-half, -half), center + Vector2(-half, half)],
			[Vector2i(1, 0), center + Vector2(half, -half), center + Vector2(half, half)],
		]
		for ed in edges:
			var nb: Vector2i = c + (ed[0] as Vector2i)
			if not cell_set.has(nb):
				var p1: Vector2 = ed[1]
				var p2: Vector2 = ed[2]
				canvas.draw_line(p1, p2, glow_col, 7.6, true)
				canvas.draw_line(p1, p2, border_col, 2.8, true)
	if draw_brackets and min_p.x < INF:
		var bl := minf(11.0, cs * 0.28)
		var bcol := Color(1.0, 0.96, 0.72, 0.98)
		var corners := [
			[Vector2(min_p.x, min_p.y + bl), Vector2(min_p.x, min_p.y), Vector2(min_p.x + bl, min_p.y)],
			[Vector2(max_p.x - bl, min_p.y), Vector2(max_p.x, min_p.y), Vector2(max_p.x, min_p.y + bl)],
			[Vector2(max_p.x, max_p.y - bl), Vector2(max_p.x, max_p.y), Vector2(max_p.x - bl, max_p.y)],
			[Vector2(min_p.x + bl, max_p.y), Vector2(min_p.x, max_p.y), Vector2(min_p.x, max_p.y - bl)],
		]
		for cr in corners:
			canvas.draw_polyline(PackedVector2Array([cr[0], cr[1], cr[2]]), bcol, 3.0, true)

func _draw_weapon_arc_and_selection_overlay() -> void:
	if _weapon_arc_overlay == null or player == null or player.model == null or test_flight_active:
		return
	var targets := get_weapon_arc_indicator_targets()
	var label_draws: Array[Dictionary] = []

	# 1) 선택한 무기와 동일한 모든 설치 무기 + 배치 프리뷰의 사격각 부채꼴 표시
	if not targets.is_empty():
		_weapon_arc_overlay.draw_set_transform(player.global_position, player.global_rotation)
		for t in targets:
			var src := str(t.source)
			var is_preview := (src == "preview" or src == "preview_mirror")
			var is_sel_inst := (src == "selected_installed")
			var pivot: Vector2 = t.pivot_local
			var aim_local: float = float(t.aim_angle_local)
			var arc_deg: float = float(t.arc_deg)
			var radius: float = float(t.radius)
			var base_col: Color = t.color
			var col := base_col.lerp(Color("6ef2ff"), 0.35) if is_preview else (base_col.lerp(Color("ffe88a"), 0.25) if is_sel_inst else base_col)
			var fill_alpha := 0.22 if (is_preview or is_sel_inst) else 0.14
			var rim_alpha := 0.94 if (is_preview or is_sel_inst) else 0.78
			var rim_w := 2.6 if (is_preview or is_sel_inst) else 2.0
			var fill_col := Color(col.r, col.g, col.b, fill_alpha)
			var rim_col := Color(col.r, col.g, col.b, rim_alpha)
			var edge_col := Color(col.r, col.g, col.b, rim_alpha * 0.85)
			var inner_col := Color(col.r, col.g, col.b, rim_alpha * 0.34)

			if arc_deg >= 359.5:
				_weapon_arc_overlay.draw_circle(pivot, radius, fill_col)
				_weapon_arc_overlay.draw_arc(pivot, radius * 0.55, 0.0, TAU, 36, inner_col, 1.2, true)
				_weapon_arc_overlay.draw_arc(pivot, radius, 0.0, TAU, 48, rim_col, rim_w, true)
			else:
				var half_rad := deg_to_rad(arc_deg * 0.5)
				var start_a := aim_local - half_rad
				var end_a := aim_local + half_rad
				var segs := clampi(int(ceil(arc_deg / 6.0)), 10, 48)
				var poly := PackedVector2Array()
				poly.append(pivot)
				for si in range(segs + 1):
					var ang := lerpf(start_a, end_a, float(si) / float(segs))
					poly.append(pivot + Vector2.from_angle(ang) * radius)
				_weapon_arc_overlay.draw_colored_polygon(poly, fill_col)
				_weapon_arc_overlay.draw_arc(pivot, radius * 0.55, start_a, end_a, maxi(8, segs / 2), inner_col, 1.2, true)
				_weapon_arc_overlay.draw_arc(pivot, radius, start_a, end_a, segs, rim_col, rim_w, true)
				_weapon_arc_overlay.draw_line(pivot, pivot + Vector2.from_angle(start_a) * radius, edge_col, 1.7, true)
				_weapon_arc_overlay.draw_line(pivot, pivot + Vector2.from_angle(end_a) * radius, edge_col, 1.7, true)

			# 중심 조준선(보어사이트) 및 포탑 피봇 도트
			var tip := pivot + Vector2.from_angle(aim_local) * radius
			_weapon_arc_overlay.draw_dashed_line(pivot, tip, Color(col.r, col.g, col.b, 0.62), 1.4, 6.0)
			_weapon_arc_overlay.draw_circle(pivot, 4.2, Color(0.05, 0.10, 0.16, 0.92))
			_weapon_arc_overlay.draw_arc(pivot, 4.2, 0.0, TAU, 16, rim_col, 1.8, true)

			var lbl_pos := player.to_global(pivot + Vector2.from_angle(aim_local) * (radius * 0.62))
			label_draws.append({
				"pos": lbl_pos,
				"text": "%d°" % int(round(arc_deg)),
				"col": rim_col,
			})
		_weapon_arc_overlay.draw_set_transform(Vector2.ZERO, 0.0)

		var font_arc := _ui_font if _ui_font != null else ThemeDB.fallback_font
		if font_arc != null:
			for ld in label_draws:
				var p_w: Vector2 = ld.pos
				var txt: String = ld.text
				var c_r: Color = ld.col
				var sz := font_arc.get_string_size(txt, HORIZONTAL_ALIGNMENT_CENTER, -1, 11)
				var pill := Rect2(p_w - Vector2(sz.x * 0.5 + 6.0, 9.0), Vector2(sz.x + 12.0, 18.0))
				_weapon_arc_overlay.draw_rect(pill, Color(0.03, 0.08, 0.14, 0.88), true)
				_weapon_arc_overlay.draw_rect(pill, Color(c_r.r, c_r.g, c_r.b, 0.85), false, 1.3)
				_weapon_arc_overlay.draw_string(font_arc, Vector2(pill.position.x + 6.0, pill.position.y + 13.0), txt, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color("f0fbff"))

	# 2) 1회 터치로 선택된 설치 파츠 하이라이트 (대칭 ON 시 대칭 짝 파츠도 보조 윤곽 표시)
	var sel_part := get_selected_installed_part()
	if sel_part != null and not remove_mode and not overwrite_mode:
		var pulse := 0.5 + 0.5 * sin(float(Time.get_ticks_msec()) * 0.007)
		_weapon_arc_overlay.draw_set_transform(player.global_position, player.global_rotation)
		_draw_part_perimeter_highlight(
			_weapon_arc_overlay,
			sel_part,
			Color(0.32, 0.92, 1.0, 0.16 + 0.08 * pulse),
			Color(0.28, 0.90, 1.0, 0.44 + 0.22 * pulse),
			Color(1.0, 0.90, 0.46, 0.98),
			true
		)
		if symmetry_enabled:
			var is_diag := player.model.diagonal_45
			var mirror_c := ShipModel.mirror_cell(sel_part.cell, is_diag, symmetry_axis_step)
			if mirror_c != sel_part.cell:
				var twin := player.model.part_at(mirror_c)
				if twin != null and twin.uid != sel_part.uid and player.model.can_remove_part(twin):
					_draw_part_perimeter_highlight(
						_weapon_arc_overlay,
						twin,
						Color(0.32, 0.92, 1.0, 0.08 + 0.05 * pulse),
						Color(0.28, 0.90, 1.0, 0.24 + 0.12 * pulse),
						Color(0.46, 0.94, 1.0, 0.82),
						false
					)
		_weapon_arc_overlay.draw_set_transform(Vector2.ZERO, 0.0)

func _draw_disconnected_warning_overlay() -> void:
	if _warning_overlay == null or player == null or player.model == null or test_flight_active:
		return
	var disc_parts: Array[PartData] = player.model.disconnected_parts()
	if disc_parts.is_empty():
		return

	var cs := BalanceData.CELL
	var half := cs * 0.5
	var pulse := 0.5 + 0.5 * sin(float(Time.get_ticks_msec()) * 0.0065)
	var disc_cells: Dictionary = {}
	for dp in disc_parts:
		for dc in dp.cells():
			disc_cells[dc] = true

	# 1) 선체 로컬 좌표계: 미연결 셀 전체에 붉은 경고 틴트 + 대각 경고 빗금 + 네온 적색 외곽선
	_warning_overlay.draw_set_transform(player.global_position, player.global_rotation)
	var fill_col := Color(0.94, 0.08, 0.14, 0.34 + 0.12 * pulse)
	var hatch_col := Color(1.0, 0.30, 0.36, 0.44 + 0.10 * pulse)
	var inner_line_col := Color(1.0, 0.28, 0.34, 0.46)
	var outer_glow_col := Color(1.0, 0.18, 0.24, 0.32 + 0.20 * pulse)
	var outer_border_col := Color(1.0, 0.22, 0.28, 0.96)

	for dc_v in disc_cells.keys():
		var dc: Vector2i = dc_v
		var cpos := Vector2(dc) * cs
		var rect := Rect2(cpos - Vector2.ONE * half, Vector2.ONE * cs)
		_warning_overlay.draw_rect(rect, fill_col, true)
		for s_i in [-12.0, -4.0, 4.0, 12.0]:
			var sf := float(s_i)
			var a := Vector2(clampf(rect.position.x + sf, rect.position.x + 2.0, rect.end.x - 2.0), rect.end.y - clampf(-sf, 2.0, cs - 2.0))
			var b := Vector2(rect.end.x - clampf(-sf, 2.0, cs - 2.0), clampf(rect.position.y + sf, rect.position.y + 2.0, rect.end.y - 2.0))
			_warning_overlay.draw_line(a, b, hatch_col, 1.5)
		_warning_overlay.draw_rect(rect, inner_line_col, false, 1.1)

	# 미연결 섬(연결 블록 그룹) 외곽 둘레에 굵은 붉은 발광 테두리 강조
	var edge_specs := [
		[Vector2i(0, -1), Vector2(-half, -half), Vector2(half, -half)],
		[Vector2i(0, 1), Vector2(-half, half), Vector2(half, half)],
		[Vector2i(-1, 0), Vector2(-half, -half), Vector2(-half, half)],
		[Vector2i(1, 0), Vector2(half, -half), Vector2(half, half)],
	]
	for dc_v in disc_cells.keys():
		var dc: Vector2i = dc_v
		var cpos := Vector2(dc) * cs
		for es in edge_specs:
			var nb: Vector2i = dc + (es[0] as Vector2i)
			if not disc_cells.has(nb):
				var p1: Vector2 = cpos + (es[1] as Vector2)
				var p2: Vector2 = cpos + (es[2] as Vector2)
				_warning_overlay.draw_line(p1, p2, outer_glow_col, 6.4, true)
				_warning_overlay.draw_line(p1, p2, outer_border_col, 2.8, true)

	# 2) 월드 직립 좌표계: 각 미연결 파츠 중앙에 붉은 경고 삼각(!) 마크 표시
	_warning_overlay.draw_set_transform(Vector2.ZERO, 0.0)
	for dp in disc_parts:
		var wpos := player.to_global(dp.local_center_px())
		var pcells := dp.cells()
		var tri_r := clampf(10.5 + sqrt(float(pcells.size())) * 2.2, 11.5, 18.0)
		var tri := PackedVector2Array([
			wpos + Vector2(0.0, -tri_r),
			wpos + Vector2(tri_r * 0.96, tri_r * 0.78),
			wpos + Vector2(-tri_r * 0.96, tri_r * 0.78),
		])
		var tri_closed := PackedVector2Array([tri[0], tri[1], tri[2], tri[0]])
		_warning_overlay.draw_colored_polygon(tri, Color(0.24, 0.02, 0.05, 0.92))
		_warning_overlay.draw_polyline(tri_closed, Color(1.0, 0.28, 0.34, 0.98), 2.2, true)
		# 중앙 느낌표(!) 벡터 렌더링 (줌/회전 무관하게 선명 유지)
		_warning_overlay.draw_line(wpos + Vector2(0.0, -tri_r * 0.42), wpos + Vector2(0.0, tri_r * 0.14), Color("fff0f2"), maxf(2.2, tri_r * 0.17), true)
		_warning_overlay.draw_circle(wpos + Vector2(0.0, tri_r * 0.44), maxf(1.6, tri_r * 0.11), Color("fff0f2"))

func _draw() -> void:
	if player == null or test_flight_active:
		return
	var cs := BalanceData.CELL
	var half := cs * 0.5
	var origin := player.global_position
	var axis_yb := get_symmetry_axis_world_y_bounds()
	var span_r := maxf(
		maxf(player.hull_bound_radius + 48.0, 168.0),
		maxf(absf(axis_yb.x - origin.y), absf(axis_yb.y - origin.y)) + 48.0
	)

	# 0) 은은한 설계도 격자 (함선 로컬 셀 정렬)
	draw_set_transform(player.global_position, player.global_rotation)
	var grid_cells := maxi(10, int(ceil((span_r + 120.0) / cs)))
	var grid_col := Color(0.11, 0.22, 0.35, 0.28)
	var ext := (float(grid_cells) + 0.5) * cs
	for gi in range(-grid_cells, grid_cells + 2):
		var off := (float(gi) - 0.5) * cs
		draw_line(Vector2(off, -ext), Vector2(off, ext), grid_col, 1.0)
		draw_line(Vector2(-ext, off), Vector2(ext, off), grid_col, 1.0)
	draw_set_transform(Vector2.ZERO, 0.0)

	# 1) 전방 골드 대칭 점선 (드래그 이동 가능) & 이중 골드 셰브론 화살표 (터치 시 45° 모드 전환)
	var axis_x := get_symmetry_axis_world_x()
	var nose_tip := get_axis_arrow_world_pos()
	var stern_tip := get_axis_handle_world_pos()
	var is_diag_hull := player.model.diagonal_45
	var axis_col := Color("62ecff") if _dragging_sym_axis else Color(0.92, 0.72, 0.33, 0.84 if symmetry_enabled else 0.40)
	draw_dashed_line(nose_tip + Vector2(0.0, 20.0), stern_tip, axis_col, 2.2 if _dragging_sym_axis else 1.8, 7.0)

	# 상단 중심축 화살표 (터치 -> 45° 전환)
	draw_circle(nose_tip + Vector2(0.0, 8.0), 20.0, Color(0.06, 0.14, 0.24, 0.78) if is_diag_hull else Color(0.08, 0.09, 0.14, 0.52))
	draw_arc(nose_tip + Vector2(0.0, 8.0), 20.0, 0.0, TAU, 24, Color("56e4f5", 0.82) if is_diag_hull else Color("f4c462", 0.45), 1.6, true)
	for offset_y: float in [0.0, 11.0]:
		var tip: Vector2 = nose_tip + Vector2(0.0, offset_y)
		var chev := PackedVector2Array([
			tip + Vector2(-15.0, 11.0),
			tip,
			tip + Vector2(15.0, 11.0),
		])
		var chev_col := (Color("6cf2ff") if offset_y == 0.0 else Color("ffd36e")) if is_diag_hull else (Color("f4c462") if offset_y == 0.0 else Color("e5a944", 0.88))
		draw_polyline(chev, chev_col, 3.0, true)
	var font_ax := _ui_font if _ui_font != null else ThemeDB.fallback_font
	if font_ax != null:
		var deg_badge := "45°" if is_diag_hull else "0°"
		draw_string(font_ax, nose_tip + Vector2(24.0, 13.0), deg_badge, HORIZONTAL_ALIGNMENT_LEFT, -1, 14, Color("6cf2ff") if is_diag_hull else Color("f4c462", 0.90))

	# 하단 대칭축 좌우 드래그 그립 핸들 (◀ ┆ ▶)
	var h_rect := Rect2(stern_tip - Vector2(22.0, 11.0), Vector2(44.0, 22.0))
	draw_rect(h_rect, Color(0.06, 0.11, 0.19, 0.94), true)
	draw_rect(h_rect, Color("62ecff") if _dragging_sym_axis else Color("e5b34e", 0.88), false, 1.8)
	draw_colored_polygon(PackedVector2Array([stern_tip + Vector2(-15, 0), stern_tip + Vector2(-8, -5), stern_tip + Vector2(-8, 5)]), axis_col)
	draw_colored_polygon(PackedVector2Array([stern_tip + Vector2(15, 0), stern_tip + Vector2(8, -5), stern_tip + Vector2(8, 5)]), axis_col)
	draw_line(stern_tip + Vector2(0, -6), stern_tip + Vector2(0, 6), axis_col, 1.8)
	if symmetry_axis_step != 0 and font_ax != null:
		var off_cells := float(symmetry_axis_step) * (1.0 if is_diag_hull else 0.5)
		draw_string(font_ax, stern_tip + Vector2(28.0, 5.0), "%+.1f칸" % off_cells, HORIZONTAL_ALIGNMENT_LEFT, -1, 13, Color("ffe08c"))

	# 2) 추진기 배기 발화 금지 구역 (적색 빗금 + 이중 하향 화살표) & 설치 가능 슬롯
	var exhaust_zones := _collect_exhaust_danger_zones()
	var exhaust_callout_cell := Vector2i(9999, 9999)
	var best_ex_score := -999999.0

	draw_set_transform(player.global_position, player.global_rotation)
	for ez in exhaust_zones:
		var ecell: Vector2i = ez.cell
		var edir: Vector2 = ez.dir
		var eperp := Vector2(-edir.y, edir.x)
		var ec_pos := Vector2(ecell) * cs
		var erect := Rect2(ec_pos - Vector2.ONE * half, Vector2.ONE * cs)
		draw_rect(erect, Color(0.76, 0.12, 0.16, 0.30), true)
		# 대각 적색 빗금
		for s_i in [-12.0, -4.0, 4.0, 12.0]:
			var sf := float(s_i)
			var a := Vector2(clampf(erect.position.x + sf, erect.position.x + 2.0, erect.end.x - 2.0), erect.end.y - clampf(-sf, 2.0, cs - 2.0))
			var b := Vector2(erect.end.x - clampf(-sf, 2.0, cs - 2.0), clampf(erect.position.y + sf, erect.position.y + 2.0, erect.end.y - 2.0))
			draw_line(a, b, Color(0.96, 0.28, 0.32, 0.38), 1.4)
		draw_rect(erect, Color(0.94, 0.28, 0.32, 0.78), false, 1.6)
		# 추진 배기 방향 셰브론 (⌄)
		var ctip := ec_pos + edir * 6.0
		var ctail := ec_pos - edir * 2.0
		draw_polyline(PackedVector2Array([ctail - eperp * 7.5, ctip, ctail + eperp * 7.5]), Color(1.0, 0.62, 0.64, 0.90), 2.1, true)

		var w_ex := player.to_global(ec_pos)
		var ex_score := (w_ex.x - origin.x) + (w_ex.y - origin.y) * 1.4
		if ex_score > best_ex_score:
			best_ex_score = ex_score
			exhaust_callout_cell = ecell

	# 2b) 무기 전방 사선 차단 금지 구역 (앰버-적색 빗금 + 전방 화살표 · 무기 앞 설치 불가)
	var exhaust_cell_set: Dictionary = {}
	for ez2 in exhaust_zones:
		exhaust_cell_set[ez2.cell] = true
	var muzzle_zones := _collect_weapon_muzzle_danger_zones()
	var muzzle_callout_cell := Vector2i(9999, 9999)
	var best_mz_score := -999999.0
	for mz in muzzle_zones:
		var mcell: Vector2i = mz.cell
		if exhaust_cell_set.has(mcell):
			continue
		var mdir: Vector2 = mz.dir
		var mperp := Vector2(-mdir.y, mdir.x)
		var mc_pos := Vector2(mcell) * cs
		var mrect := Rect2(mc_pos - Vector2.ONE * half, Vector2.ONE * cs)
		draw_rect(mrect, Color(0.84, 0.28, 0.10, 0.28), true)
		for s_i in [-12.0, -4.0, 4.0, 12.0]:
			var sf := float(s_i)
			var a := Vector2(clampf(mrect.position.x + sf, mrect.position.x + 2.0, mrect.end.x - 2.0), mrect.end.y - clampf(-sf, 2.0, cs - 2.0))
			var b := Vector2(mrect.end.x - clampf(-sf, 2.0, cs - 2.0), clampf(mrect.position.y + sf, mrect.position.y + 2.0, mrect.end.y - 2.0))
			draw_line(a, b, Color(1.0, 0.56, 0.24, 0.42), 1.4)
		draw_rect(mrect, Color(1.0, 0.54, 0.24, 0.82), false, 1.6)
		var mtip := mc_pos + mdir * 6.5
		var mtail := mc_pos - mdir * 2.0
		draw_polyline(PackedVector2Array([mtail - mperp * 7.5, mtip, mtail + mperp * 7.5]), Color(1.0, 0.84, 0.54, 0.92), 2.1, true)
		var w_mz := player.to_global(mc_pos)
		var mz_score := -(w_mz.y - origin.y) * 1.4 + absf(w_mz.x - origin.x) * 0.45
		if mz_score > best_mz_score:
			best_mz_score = mz_score
			muzzle_callout_cell = mcell

	var active_socket := Vector2i(999, 999)
	var hover_preview_anchor := Vector2i(999, 999)
	if not remove_mode:
		var active_kind := get_active_place_kind()
		var active_turn := get_active_place_turn()
		if not active_kind.is_empty():
			var probe := PartData.new(0, active_kind, Vector2i.ZERO, active_turn)
			var candidates := _get_cached_candidates(probe)
			hover_preview_anchor = get_hover_preview_anchor()
			active_socket = hover_preview_anchor if hover_preview_anchor.x != 999 else _pick_display_socket(candidates)

			# 설치 가능 녹색 오버레이: 설치 피봇 위치 + 설치 파트 부피만큼 채워서 표시
			var green_info := get_installable_green_overlay_cells(probe)
			var green_vol: Array[Vector2i] = green_info.volume_cells
			var green_pivots: Array[Vector2i] = green_info.pivots
			var active_skip: Dictionary = {}
			if active_socket.x != 999:
				var act_copy := probe.duplicate_part()
				act_copy.cell = active_socket
				for ac in act_copy.cells():
					active_skip[ac] = true
			for vc in green_vol:
				if active_skip.has(vc):
					continue
				var vrect := Rect2(Vector2(vc) * cs - Vector2.ONE * half, Vector2.ONE * cs)
				draw_rect(vrect, Color(0.18, 0.86, 0.46, 0.14), true)
				draw_rect(vrect, Color(0.32, 0.95, 0.56, 0.46), false, 1.2)
			for piv in green_pivots:
				if active_skip.has(piv):
					continue
				var pcenter := Vector2(piv) * cs
				var prect := Rect2(pcenter - Vector2.ONE * half, Vector2.ONE * cs)
				draw_rect(prect, Color(0.22, 0.94, 0.54, 0.16), true)
				draw_rect(prect, Color(0.48, 1.0, 0.70, 0.78), false, 1.6)
				# 피봇 마커 (다이아몬드 도트)
				var pd := PackedVector2Array([
					pcenter + Vector2(0.0, -3.8),
					pcenter + Vector2(3.8, 0.0),
					pcenter + Vector2(0.0, 3.8),
					pcenter + Vector2(-3.8, 0.0),
				])
				draw_colored_polygon(pd, Color(0.72, 1.0, 0.84, 0.92))

			if overwrite_mode and _mouse_hover_active and _hover_cell.x != 999:
				var hov_p := player.model.part_at(_hover_cell)
				if hov_p != null and (player.model.can_remove_part(hov_p) or ShipModel.is_core_kind(active_kind)):
					for hc in hov_p.cells():
						var hrect := Rect2(Vector2(hc) * cs - Vector2.ONE * half, Vector2.ONE * cs)
						draw_rect(hrect, Color(0.98, 0.72, 0.20, 0.24), true)
						draw_rect(hrect, Color(1.0, 0.84, 0.36, 0.90), false, 2.0)

			if hover_preview_anchor.x != 999:
				_draw_part_hover_preview(probe, hover_preview_anchor, true, overwrite_mode)
				# 대칭 모드에서 주 파트와 대칭 파트가 겹치면(중심선 넘침) 대칭 OFF처럼 단일 표시!
				var mirror_hov := compute_non_overlapping_mirror(probe, hover_preview_anchor)
				if bool(mirror_hov.get("valid", false)):
					var m_probe: PartData = mirror_hov.probe
					var m_cell: Vector2i = mirror_hov.cell
					var m_ok: bool = overwrite_mode or player.model.can_place(m_probe, m_cell)
					if m_ok and overwrite_mode:
						var prot_cells := _sole_core_protected_cells(active_kind)
						for mc_chk in m_probe.cells():
							if prot_cells.has(mc_chk):
								m_ok = false
								break
					if m_ok:
						_draw_part_hover_preview(m_probe, m_cell, false, overwrite_mode)
			elif active_socket.x != 999:
				_draw_cyan_socket_ghost(probe, active_socket, true)
				var mirror_sock := compute_non_overlapping_mirror(probe, active_socket)
				if bool(mirror_sock.get("valid", false)):
					var m_probe2: PartData = mirror_sock.probe
					var m_cell2: Vector2i = mirror_sock.cell
					if player.model.can_place(m_probe2, m_cell2):
						_draw_cyan_socket_ghost(m_probe2, m_cell2, false)
	else:
		for p in player.model.parts:
			if not player.model.can_remove_part(p):
				continue
			for cell in p.cells():
				var rect := Rect2(Vector2(cell) * cs - Vector2.ONE * half, Vector2.ONE * cs)
				var is_h := (cell == _hover_cell)
				draw_rect(rect, Color(1.0, 0.28, 0.32, 0.34 if is_h else 0.18), true)
				draw_rect(rect, Color(1.0, 0.48, 0.52, 0.95 if is_h else 0.72), false, 2.2 if is_h else 1.4)
	draw_set_transform(Vector2.ZERO, 0.0)

	# 3) 화면 정렬 시안·적색 콜아웃 배지 ("설치 가능" / "재설치 가능" / "강제 덮어쓰기" / "발화 구역 · 설치 불가" / "연결 안 됨")
	_callout_queue.clear()
	var avoid_callout_pts: Array[Vector2] = []
	var sel_inst_callout := get_selected_installed_part()
	if not remove_mode and not overwrite_mode and sel_inst_callout != null:
		var sel_world := player.to_global(sel_inst_callout.local_center_px())
		avoid_callout_pts.append(sel_world)
		var go_left_sel := (sel_world.x < origin.x - 1.0)
		_draw_world_callout(
			sel_world + Vector2(-half * 0.8 if go_left_sel else half * 0.8, -half * 0.45),
			Vector2(-26.0, -34.0) if go_left_sel else Vector2(26.0, -34.0),
			"선택됨 · 재터치 해제",
			Color(0.18, 0.14, 0.03, 0.95),
			Color("ffd866"),
			Color("fff2be"),
			go_left_sel
		)
	elif not remove_mode and active_socket.x != 999 and not get_active_place_kind().is_empty():
		var sock_world := player.to_global(Vector2(active_socket) * cs)
		avoid_callout_pts.append(sock_world)
		var callout_txt := "강제 덮어쓰기" if (overwrite_mode and hover_preview_anchor.x != 999) else ("재설치 가능" if has_reinstall_part() else "설치 가능")
		var c_bg := Color(0.20, 0.13, 0.03, 0.94) if (overwrite_mode and hover_preview_anchor.x != 999) else Color(0.035, 0.133, 0.188, 0.94)
		var c_bd := Color("f5b544") if (overwrite_mode and hover_preview_anchor.x != 999) else Color("46d8ea")
		var c_tx := Color("ffe6a0") if (overwrite_mode and hover_preview_anchor.x != 999) else Color("ccfaff")
		_draw_world_callout(
			sock_world + Vector2(0.0, -half * 0.65),
			Vector2(-18.0, -58.0),
			callout_txt,
			c_bg,
			c_bd,
			c_tx
		)

	if exhaust_callout_cell.x != 9999:
		var ex_world := player.to_global(Vector2(exhaust_callout_cell) * cs)
		avoid_callout_pts.append(ex_world)
		_draw_world_callout(
			ex_world + Vector2(half * 0.75, 0.0),
			Vector2(34.0, -6.0),
			"발화 구역 · 설치 불가",
			Color(0.145, 0.047, 0.078, 0.95),
			Color("e24c56"),
			Color("ffe0e2")
		)

	if muzzle_callout_cell.x != 9999:
		var mz_world := player.to_global(Vector2(muzzle_callout_cell) * cs)
		avoid_callout_pts.append(mz_world)
		var mz_left := (mz_world.x < origin.x - 1.0)
		_draw_world_callout(
			mz_world + Vector2(-half * 0.75 if mz_left else half * 0.75, 0.0),
			Vector2(-32.0, 8.0) if mz_left else Vector2(32.0, 8.0),
			"무기 사선 · 설치 불가",
			Color(0.20, 0.09, 0.03, 0.95),
			Color("ff8c38"),
			Color("ffe8cc"),
			mz_left
		)

	# 3b) 미연결 파츠 붉은 경고 대표 콜아웃 ("연결 안 됨 · N개 파츠")
	var disc_parts := player.model.disconnected_parts()
	if not disc_parts.is_empty():
		var best_dp: PartData = disc_parts[0]
		var best_dp_score := -999999.0
		for dp in disc_parts:
			var dw := player.to_global(dp.local_center_px())
			var drel := dw - origin
			var dsc := float(dp.cells().size()) * 14.0 - drel.y * 0.35 + absf(drel.x) * 0.15
			for av in avoid_callout_pts:
				if dw.distance_to(av) < cs * 3.0:
					dsc -= 180.0
			if dsc > best_dp_score:
				best_dp_score = dsc
				best_dp = dp
		var dp_world := player.to_global(best_dp.local_center_px())
		avoid_callout_pts.append(dp_world)
		var dp_left := (dp_world.x < origin.x - cs * 0.5)
		var dp_text := ("연결 안 됨 · %d개 파츠" % disc_parts.size()) if disc_parts.size() > 1 else "연결 안 됨 · 함체 연결 필요"
		_draw_world_callout(
			dp_world + Vector2(0.0, -half * 0.95),
			Vector2(-14.0, -48.0) if dp_left else Vector2(14.0, -48.0),
			dp_text,
			Color(0.22, 0.03, 0.06, 0.96),
			Color("ff384c"),
			Color("ffe6ea"),
			dp_left
		)

	# 3c) 상태 뱃지 중 함선 외곽 대표 1개만 텍스트 설명 콜아웃 표시 ("이동 불가", "전력 없음", "코어 용량 부족", "파괴됨" 등)
	var badge_callout := pick_outer_badge_callout(avoid_callout_pts)
	if not badge_callout.is_empty():
		var b_world: Vector2 = badge_callout.world_pos
		avoid_callout_pts.append(b_world)
		var go_left := (b_world.x <= origin.x + 1.0)
		var anchor_pt := b_world + Vector2(-half * 0.65 if go_left else half * 0.65, 0.0)
		var off_px := Vector2(-34.0, -14.0) if go_left else Vector2(34.0, -14.0)
		_draw_world_callout(
			anchor_pt,
			off_px,
			str(badge_callout.text),
			badge_callout.bg as Color,
			badge_callout.border as Color,
			badge_callout.fg as Color,
			go_left
		)
	if _weapon_arc_overlay != null:
		_weapon_arc_overlay.queue_redraw()
	if _warning_overlay != null:
		_warning_overlay.queue_redraw()
	if _callout_overlay != null:
		_callout_overlay.queue_redraw()
