extends RefCounted

enum LockStage {
	NONE = -1,
	TARGET_SET = 0,
	ACQUIRING = 1,
	LOCKED = 2,
}

const BASELINE_COLOR := Color(0.95, 0.75, 0.35, 0.9)
const DESTINATION_COLOR := Color(0.3, 0.95, 0.85, 1.0)
const SECTOR_COLOR := Color(0.3, 0.85, 0.9, 0.14)
const LINE_WIDTH := 2.0
const FONT_SIZE := 14
const SECTOR_SEGMENTS := 40

# 시안 B 통일 형태(조준 중 오비탈 레이더 링 기반) 단계별 색상 팔레트
const LOCK_COLOR_SET := Color("56e4f2")       # 1단계: 타겟 지정 (시안)
const LOCK_COLOR_ACQUIRING := Color("ffb84d") # 2단계: 조준 중 (앰버)
const LOCK_COLOR_LOCKED := Color("ff5247")    # 3단계: 락온 성공 (네온 레드)

static func _draw_dashed_arc(canvas: CanvasItem, center: Vector2, radius: float, segs: int, dash_ratio: float, col: Color, width: float, rot_off: float = 0.0) -> void:
	var step := TAU / float(segs)
	for i in segs:
		var a0 := rot_off + float(i) * step
		var a1 := a0 + step * dash_ratio
		canvas.draw_arc(center, radius, a0, a1, 5, col, width, true)

static func _draw_callout_pill(canvas: CanvasItem, font: Font, anchor_left: Vector2, text: String, bg: Color, border: Color, text_col: Color, fsz: int = 13) -> void:
	if font == null:
		return
	var ts := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, fsz)
	var pad_x := 9.0
	var pad_y := 4.0
	var pw := ts.x + pad_x * 2.0
	var ph := maxf(22.0, ts.y + pad_y * 2.0)
	var rx := anchor_left.x
	var ry := anchor_left.y - ph * 0.5
	var rect := Rect2(rx, ry, pw, ph)
	canvas.draw_rect(rect, bg, true)
	canvas.draw_rect(rect, border, false, 1.5)
	var baseline := Vector2(rx + pad_x, ry + (ph + font.get_ascent(fsz) - font.get_descent(fsz)) * 0.5)
	canvas.draw_string(font, baseline, text, HORIZONTAL_ALIGNMENT_LEFT, -1, fsz, text_col)

## 시안 B · 조준 중 통일 형태 기반 (형태 유지 + 단계별 색상 전환: 시안 → 앰버 → 레드)
## ① 타겟 지정(시안) -> ② 조준 중 1~99%(앰버) -> ③ 락온 성공 100%(레드)
static func draw_orbital_lock_reticle(
	canvas: CanvasItem,
	center: Vector2,
	base_radius: float,
	stage: int,
	progress: float,
	anim_time: float,
	font: Font,
	flash_t: float = 0.0
) -> void:
	if canvas == null or stage < LockStage.TARGET_SET:
		return
	var prog := 0.0 if stage == LockStage.TARGET_SET else (1.0 if stage == LockStage.LOCKED else clampf(progress, 0.0, 1.0))
	var pulse := 0.5 + 0.5 * sin(anim_time * (6.5 if stage == LockStage.LOCKED else 3.8))

	# 단계별 색상만 전환 (형태·반경·구성 요소는 시안 B 조준 중 형태 그대로 유지)
	var main_col: Color
	var arc_col: Color
	var ring_col: Color
	var pill_bg: Color
	var pill_txt: Color
	var label: String
	if stage == LockStage.TARGET_SET:
		main_col = LOCK_COLOR_SET
		arc_col = Color("7cf2ff")
		ring_col = Color(LOCK_COLOR_SET.r, LOCK_COLOR_SET.g, LOCK_COLOR_SET.b, 0.68)
		pill_bg = Color(0.04, 0.11, 0.18, 0.94)
		pill_txt = Color("b4f6ff")
		label = "타겟 지정"
	elif stage == LockStage.ACQUIRING:
		main_col = LOCK_COLOR_ACQUIRING
		arc_col = Color("ffcb57")
		ring_col = Color(LOCK_COLOR_ACQUIRING.r, LOCK_COLOR_ACQUIRING.g, LOCK_COLOR_ACQUIRING.b, 0.72)
		pill_bg = Color(0.14, 0.10, 0.04, 0.95)
		pill_txt = Color("ffe29c")
		label = "조준 중 %d%%" % clampi(int(round(prog * 100.0)), 1, 99)
	else:
		main_col = LOCK_COLOR_LOCKED
		arc_col = Color("ff6256")
		ring_col = Color(LOCK_COLOR_LOCKED.r, LOCK_COLOR_LOCKED.g, LOCK_COLOR_LOCKED.b, 0.86 + 0.12 * pulse)
		pill_bg = Color(0.24, 0.04, 0.06, 0.96)
		pill_txt = Color("ffe0dc")
		label = "락온 성공"

	var r_out := base_radius + 24.0
	var r_in := base_radius + 14.0
	var outer_rot := anim_time * (-1.15 if stage == LockStage.ACQUIRING else (-0.35 if stage == LockStage.TARGET_SET else 0.0))

	# 1) 외곽 점선 눈금 링 + 12방위 눈금 틱 (전 단계 동일 형태)
	_draw_dashed_arc(canvas, center, r_out, 36, 0.42, ring_col, 1.7, outer_rot)
	for ti in 12:
		var ang := outer_rot + float(ti) * (TAU / 12.0)
		var d := Vector2.from_angle(ang)
		canvas.draw_line(center + d * (r_out - 4.0), center + d * (r_out + 4.0), Color(main_col.r, main_col.g, main_col.b, 0.78), 1.5, true)

	# 2) 내부 원형 게이지 트랙 + 진행 아크 (0% -> 1~99% -> 100% 만충)
	canvas.draw_arc(center, r_in, 0.0, TAU, 48, Color(main_col.r, main_col.g, main_col.b, 0.22), 4.0, true)
	if stage == LockStage.LOCKED:
		if flash_t > 0.0:
			var fn := clampf(flash_t / 0.36, 0.0, 1.0)
			canvas.draw_arc(center, r_out + (1.0 - fn) * 26.0, 0.0, TAU, 48, Color(main_col.r, main_col.g, main_col.b, fn * 0.82), 2.8 * fn + 1.0, true)
		canvas.draw_arc(center, r_in, 0.0, TAU, 56, arc_col, 4.2, true)
	elif prog > 0.005:
		var end_ang := -PI * 0.5 + TAU * prog
		canvas.draw_arc(center, r_in, -PI * 0.5, end_ang, maxi(8, int(ceil(44.0 * prog))), arc_col, 4.2, true)
		canvas.draw_circle(center + Vector2.from_angle(end_ang) * r_in, 4.0, Color.WHITE)

	# 3) 4방향 내향 삼각 포인터 (전 단계 동일 삼각 형태, 색상만 전환)
	for a in [0.0, PI * 0.5, PI, PI * 1.5]:
		var d := Vector2.from_angle(a)
		var perp := Vector2(-d.y, d.x)
		var tip := center + d * (r_in + 3.0)
		var base := center + d * (r_out + 6.0)
		canvas.draw_colored_polygon(PackedVector2Array([tip, base - perp * 5.2, base + perp * 5.2]), main_col)

	# 4) 우상단 대각 리더선 + 상태 콜아웃 알약 (전 단계 동일 형태)
	var anchor := center + Vector2.from_angle(-PI * 0.25) * r_out
	var knee := anchor + Vector2(14.0, -14.0)
	var pill_pt := knee + Vector2(7.0, 0.0)
	canvas.draw_circle(anchor, 3.0, main_col)
	canvas.draw_line(anchor, knee, main_col, 1.8, true)
	canvas.draw_line(knee, pill_pt, main_col, 1.8, true)
	var use_font := font if font != null else ThemeDB.fallback_font
	_draw_callout_pill(canvas, use_font, pill_pt, label, pill_bg, main_col, pill_txt, 13)
