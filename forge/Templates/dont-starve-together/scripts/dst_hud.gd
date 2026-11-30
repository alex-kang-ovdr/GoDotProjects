class_name DSTHud
extends CanvasLayer

## Don't Starve Together 원작 스타일 HUD (M4/M5 고도화):
## - 전체 화면 가장자리 상태 비네트 (어둠/광기/계몽/동상/과열)
## - 상단 중앙: 거대 보스 전용 대형 체력바 (외눈사슴 / 결정화 외눈사슴)
## - 우측 상단: 16세그먼트 원형 시계 + 원작 캐릭터 초상화 + 3대 원형 배지(체력/허기/정신력) + 실시간 2D 미니맵
## - 좌측: 원작 PNG 아이콘 제작 사이드바 (도구/광원/과학기계/무기/방어구/요리/농사/항해/평면장비)
## - 하단: 원작 PNG 아이콘 클릭형 인벤토리 바 + 장비/보트/스킬 상태 바
## - 팝업: 인사이트 스킬트리 패널 (K키 토글)

var sim: DSTWorldSim
var cam: DSTCamera
var action_callback: Callable

var postprocess_rect: ColorRect
var postprocess_mat: ShaderMaterial
var _pp_time: float = 0.0
var _zoomblur_amt: float = 0.0
var vignette_ctrl: Control
var boss_panel: PanelContainer
var boss_label: Label
var boss_bar: ProgressBar

var clock_panel: Control
var badge_panel: Control
var minimap_panel: Control
var portrait_rect: TextureRect
var stats_label: Label

var equip_label: Label
var inv_slot_box: HBoxContainer
var inv_buttons: Array = []
var log_label: Label
var recipe_box: VBoxContainer
var recipe_buttons: Dictionary = {}

var skill_panel: PanelContainer
var skill_points_label: Label
var skill_buttons: Dictionary = {}

var cook_panel: PanelContainer
var cook_slots: Array = [] # Array of up to 4 item_ids
var cook_slot_buttons: Array = []
var cook_picker_box: HFlowContainer
var cook_preview_label: Label
var cook_preview_icon: TextureRect
var cook_go_btn: Button


class StatusVignette extends Control:
	var sim: DSTWorldSim

	func _draw() -> void:
		if sim == null:
			return
		var col: Color = Color(0, 0, 0, 0)
		if sim.phase == "night" and sim.moon_phase != "full" and sim.character_id != "willow":
			col = Color(0.02, 0.02, 0.05, 0.34 if sim.dark_exposure_timer > 0.5 else 0.16)
		elif sim.is_insane():
			col = Color(0.32, 0.05, 0.22, 0.24)
		elif sim.is_enlightened():
			col = Color(0.28, 0.78, 0.92, 0.20)
		elif sim.freeze_timer > 0.0 or sim.temperature < 5.0:
			col = Color(0.45, 0.85, 1.0, 0.34 if sim.freeze_timer > 0.0 else 0.24)
		elif sim.temperature > 65.0:
			col = Color(1.0, 0.42, 0.12, 0.24)
		if col.a <= 0.001:
			return
		var edge: float = 34.0
		draw_rect(Rect2(0, 0, size.x, edge), col)
		draw_rect(Rect2(0, size.y - edge, size.x, edge), col)
		draw_rect(Rect2(0, edge, edge, size.y - edge * 2.0), col)
		draw_rect(Rect2(size.x - edge, edge, edge, size.y - edge * 2.0), col)


class ClockWidget extends Control:
	var sim: DSTWorldSim

	func _draw() -> void:
		if sim == null:
			return
		var center: Vector2 = size * 0.5
		var radius: float = min(size.x, size.y) * 0.44
		draw_circle(center, radius + 5.0, Color(0.11, 0.09, 0.08, 0.92))
		var segs: Dictionary = sim.get_season_segs()
		var d_n: int = int(segs["day"])
		var u_n: int = int(segs["dusk"])
		var total_segs: int = 16
		for i in range(total_segs):
			var a0: float = -PI * 0.5 + (float(i) / float(total_segs)) * TAU
			var a1: float = -PI * 0.5 + (float(i + 1) / float(total_segs)) * TAU
			var col: Color = Color(0.87, 0.68, 0.24) if i < d_n else (Color(0.68, 0.30, 0.18) if i < d_n + u_n else Color(0.14, 0.20, 0.34))
			var pts: PackedVector2Array = PackedVector2Array([center])
			for k in range(5):
				var ang: float = lerp(a0, a1, float(k) / 4.0)
				pts.append(center + Vector2(cos(ang), sin(ang)) * radius)
			draw_colored_polygon(pts, col)
			draw_line(center, center + Vector2(cos(a0), sin(a0)) * radius, Color(0.08, 0.07, 0.06), 1.4)

		var prog: float = sim.time_in_day / float(sim.db.data["clock"]["total_day_time"])
		var hand_ang: float = -PI * 0.5 + prog * TAU
		draw_line(center, center + Vector2(cos(hand_ang), sin(hand_ang)) * (radius * 0.92), Color(1.0, 0.95, 0.8), 3.0)
		draw_circle(center, radius * 0.40, Color(0.14, 0.12, 0.10, 0.95))
		draw_arc(center, radius, 0.0, TAU, 48, Color(0.76, 0.62, 0.38), 2.5)


class BadgesWidget extends Control:
	var sim: DSTWorldSim

	func _draw() -> void:
		if sim == null:
			return
		var specs: Array = [
			{"ratio": sim.health / max(1.0, sim.max_health), "pen": sim.health_penalty, "col": Color(0.84, 0.20, 0.20), "lbl": "HP %.0f" % sim.health},
			{"ratio": sim.hunger / max(1.0, sim.max_hunger), "pen": 0.0, "col": Color(0.90, 0.64, 0.18), "lbl": "HU %.0f" % sim.hunger},
			{"ratio": sim.sanity / max(1.0, sim.max_sanity), "pen": 0.0, "col": Color(0.32, 0.78, 0.94) if sim.sanity_mode == 1 else Color(0.88, 0.42, 0.26), "lbl": ("LU %.0f" if sim.sanity_mode == 1 else "SA %.0f") % sim.sanity},
		]
		var r: float = 24.0
		var y: float = size.y * 0.5
		var spacing: float = size.x / 3.0
		var font: Font = DSTMedia.get_ui_font()
		for i in range(3):
			var sp: Dictionary = specs[i]
			var cx: float = spacing * (float(i) + 0.5)
			var c: Vector2 = Vector2(cx, y)
			draw_circle(c, r + 3.0, Color(0.12, 0.10, 0.09, 0.95))
			draw_circle(c, r, Color(0.22, 0.19, 0.17, 0.95))
			var fill_r: float = clamp(float(sp["ratio"]), 0.0, 1.0)
			if fill_r > 0.01:
				var end_ang: float = -PI * 0.5 + fill_r * TAU
				var pts: PackedVector2Array = PackedVector2Array([c])
				for s in range(19):
					var a: float = lerp(-PI * 0.5, end_ang, float(s) / 18.0)
					pts.append(c + Vector2(cos(a), sin(a)) * (r - 2.0))
				draw_colored_polygon(pts, sp["col"])
			draw_arc(c, r, 0.0, TAU, 32, Color(0.76, 0.62, 0.38), 2.0)
			draw_string(font, Vector2(cx - 21.0, y + 4.0), str(sp["lbl"]), HORIZONTAL_ALIGNMENT_CENTER, 42.0, 11, Color(1.0, 0.98, 0.92))


class MinimapWidget extends Control:
	var sim: DSTWorldSim

	func _draw() -> void:
		if sim == null:
			return
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.08, 0.17, 0.26, 0.94))
		var c: Vector2 = size * 0.5
		var scale_f: float = (min(size.x, size.y) * 0.45) / 68.0
		if sim.shard == "caves":
			draw_rect(Rect2(Vector2.ZERO, size), Color(0.11, 0.10, 0.14, 0.96))
			draw_circle(c, 50.0 * scale_f, Color(0.22, 0.23, 0.27, 0.95))
			draw_rect(Rect2(c.x + 6.0 * scale_f, c.y - 36.0 * scale_f, 38.0 * scale_f, 72.0 * scale_f), Color(0.42, 0.34, 0.24, 0.9))
		else:
			# 본토 섬 윤곽 & 바이옴 구역
			draw_circle(c, 54.0 * scale_f, Color(0.29, 0.42, 0.21, 0.95))
			draw_circle(c + Vector2(-24.0, 22.0) * scale_f, 18.0 * scale_f, Color(0.16, 0.26, 0.15, 0.9))
			draw_circle(c + Vector2(24.0, 20.0) * scale_f, 17.0 * scale_f, Color(0.58, 0.48, 0.24, 0.9))
			draw_circle(c + Vector2(-24.0, -20.0) * scale_f, 16.0 * scale_f, Color(0.42, 0.40, 0.37, 0.9))
			draw_circle(c + Vector2(36.0, -28.0) * scale_f, 14.0 * scale_f, Color(0.66, 0.78, 0.84, 0.95))

		# 구조물 (모닥불 주황 / 돼지왕 황금 왕관 / 일반 노랑)
		for st in sim.structures:
			var p: Vector2 = c + st["pos"] * scale_f
			var skind: String = str(st["kind"])
			if skind == "pigking":
				draw_circle(p, 4.6, Color(1.0, 0.84, 0.16))
			elif skind == "resurrectionstone":
				draw_circle(p, 4.0, Color(0.45, 0.98, 0.85) if not bool(st.get("used", false)) else Color(0.42, 0.45, 0.48))
			else:
				var scol: Color = Color(1.0, 0.58, 0.15) if skind == "campfire" else Color(0.95, 0.88, 0.42)
				draw_circle(p, 3.2, scol)
		# 농경지 (초록 사각)
		for fp in sim.farm_plots:
			var p: Vector2 = c + fp["pos"] * scale_f
			draw_rect(Rect2(p - Vector2(2.5, 2.5), Vector2(5.0, 5.0)), Color(0.45, 0.90, 0.35))
		# 보트 (하늘색 사각)
		if sim.boat_active:
			var bp: Vector2 = c + sim.boat_pos * scale_f
			draw_rect(Rect2(bp - Vector2(3.0, 3.0), Vector2(6.0, 6.0)), Color(0.50, 0.92, 1.0))
		# 생물 & 보스 (보스 진홍 / 비팔로 갈색 / 돼지 분홍 / 적대 주황빨강)
		for cr in sim.creatures:
			var cp: Vector2 = c + cr["pos"] * scale_f
			var is_b: bool = bool(cr.get("boss", false))
			var ckind: String = str(cr.get("kind", ""))
			var ccol_m: Color = Color(1.0, 0.22, 0.22) if is_b else Color(0.95, 0.45, 0.35)
			if ckind == "beefalo":
				ccol_m = Color(0.76, 0.54, 0.30)
			elif ckind == "pigman":
				ccol_m = Color(0.98, 0.72, 0.74)
			draw_circle(cp, 4.5 if is_b else 2.4, ccol_m)
		# 협동 동료 (연두색)
		if sim.coop_ally_active:
			var ap: Vector2 = c + sim.coop_ally_pos * scale_f
			draw_circle(ap, 3.2, Color(0.45, 0.98, 0.55))
		# 플레이어 (흰색 + 검정 테두리)
		var pp: Vector2 = c + sim.player_pos * scale_f
		draw_circle(pp, 4.0, Color(0.05, 0.05, 0.05))
		draw_circle(pp, 2.8, Color(1.0, 1.0, 1.0))
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.76, 0.62, 0.38), false, 2.0)


func setup(world_sim: DSTWorldSim, on_action: Callable) -> void:
	sim = world_sim
	action_callback = on_action
	_build_ui()
	var kr_theme: Theme = DSTMedia.get_ui_theme()
	if kr_theme != null:
		for ch in get_children():
			if ch is Control:
				ch.theme = kr_theme
	refresh()


func toggle_skill_panel() -> void:
	if skill_panel != null:
		skill_panel.visible = not skill_panel.visible
		if skill_panel.visible and cook_panel != null:
			cook_panel.visible = false
		refresh()


func toggle_cook_panel() -> void:
	if cook_panel != null:
		cook_panel.visible = not cook_panel.visible
		if cook_panel.visible and skill_panel != null:
			skill_panel.visible = false
		refresh()


func toggle_minimap() -> void:
	if minimap_panel != null:
		minimap_panel.visible = not minimap_panel.visible


func _build_ui() -> void:
	# 0. 원작 70종 셰이더 포스트프로세스 레이어 (3D 월드 위, HUD UI 아래에서 마우스 통과)
	postprocess_rect = ColorRect.new()
	postprocess_rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	postprocess_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	postprocess_rect.color = Color(1.0, 1.0, 1.0, 1.0)
	postprocess_mat = DSTShaders.make_postprocess_material()
	postprocess_rect.material = postprocess_mat
	add_child(postprocess_rect)

	# 0a. 보조 비네트 컨트롤 (postprocess_mat 폴백용)
	var vig: StatusVignette = StatusVignette.new()
	vig.sim = sim
	vig.set_anchors_preset(Control.PRESET_FULL_RECT)
	vig.mouse_filter = Control.MOUSE_FILTER_IGNORE
	vig.visible = false
	add_child(vig)
	vignette_ctrl = vig

	# 0b. 상단 중앙 보스 대형 체력바
	boss_panel = PanelContainer.new()
	boss_panel.anchor_left = 0.5
	boss_panel.anchor_right = 0.5
	boss_panel.offset_left = -220
	boss_panel.offset_right = 220
	boss_panel.offset_top = 12
	boss_panel.offset_bottom = 66
	boss_panel.visible = false
	add_child(boss_panel)
	var bbox: VBoxContainer = VBoxContainer.new()
	boss_panel.add_child(bbox)
	boss_label = Label.new()
	boss_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	bbox.add_child(boss_label)
	boss_bar = ProgressBar.new()
	boss_bar.show_percentage = false
	boss_bar.custom_minimum_size = Vector2(420, 18)
	var bb_bg: StyleBoxFlat = StyleBoxFlat.new()
	bb_bg.bg_color = Color(0.14, 0.11, 0.10, 0.95)
	bb_bg.corner_radius_top_left = 4
	bb_bg.corner_radius_top_right = 4
	bb_bg.corner_radius_bottom_left = 4
	bb_bg.corner_radius_bottom_right = 4
	var bb_fill: StyleBoxFlat = StyleBoxFlat.new()
	bb_fill.bg_color = Color(0.84, 0.18, 0.20, 1.0)
	bb_fill.corner_radius_top_left = 4
	bb_fill.corner_radius_top_right = 4
	bb_fill.corner_radius_bottom_left = 4
	bb_fill.corner_radius_bottom_right = 4
	boss_bar.add_theme_stylebox_override("background", bb_bg)
	boss_bar.add_theme_stylebox_override("fill", bb_fill)
	bbox.add_child(boss_bar)

	# 1. 좌측 제작 사이드바 (상단 PlayHub 오버레이 영역 회피 y=52)
	var left_panel: PanelContainer = PanelContainer.new()
	left_panel.position = Vector2(12, 52)
	left_panel.custom_minimum_size = Vector2(236, 524)
	add_child(left_panel)

	var left_scroll: ScrollContainer = ScrollContainer.new()
	left_panel.add_child(left_scroll)
	recipe_box = VBoxContainer.new()
	recipe_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	left_scroll.add_child(recipe_box)

	var craft_title: Label = Label.new()
	craft_title.text = "제작 메뉴 (Crafting)"
	recipe_box.add_child(craft_title)

	for r in sim.db.data.get("recipes", []):
		var rid: String = str(r["id"])
		var btn: Button = Button.new()
		btn.alignment = HORIZONTAL_ALIGNMENT_LEFT
		btn.text = str(r["name"])
		var ic: Texture2D = DSTMedia.get_icon_texture(rid)
		if ic != null:
			btn.icon = ic
			btn.expand_icon = true
		btn.custom_minimum_size = Vector2(214, 28)
		btn.pressed.connect(func() -> void: action_callback.call("craft", rid))
		recipe_box.add_child(btn)
		recipe_buttons[rid] = btn

	# 2. 우측 상단 시계 + 원작 캐릭터 초상화 + 3대 원형 배지 + 미니맵
	var right_panel: PanelContainer = PanelContainer.new()
	right_panel.anchor_left = 1.0
	right_panel.anchor_right = 1.0
	right_panel.offset_left = -316
	right_panel.offset_right = -12
	right_panel.offset_top = 12
	right_panel.offset_bottom = 398
	add_child(right_panel)

	var rbox: VBoxContainer = VBoxContainer.new()
	right_panel.add_child(rbox)

	var top_row: HBoxContainer = HBoxContainer.new()
	rbox.add_child(top_row)

	var cw: ClockWidget = ClockWidget.new()
	cw.sim = sim
	cw.custom_minimum_size = Vector2(104, 104)
	top_row.add_child(cw)
	clock_panel = cw

	portrait_rect = TextureRect.new()
	portrait_rect.custom_minimum_size = Vector2(78, 78)
	portrait_rect.expand_mode = TextureRect.EXPAND_FIT_WIDTH_PROPORTIONAL
	portrait_rect.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	top_row.add_child(portrait_rect)

	var mm: MinimapWidget = MinimapWidget.new()
	mm.sim = sim
	mm.custom_minimum_size = Vector2(104, 104)
	top_row.add_child(mm)
	minimap_panel = mm

	var bw: BadgesWidget = BadgesWidget.new()
	bw.sim = sim
	bw.custom_minimum_size = Vector2(288, 60)
	rbox.add_child(bw)
	badge_panel = bw

	stats_label = Label.new()
	stats_label.autowrap_mode = TextServer.AUTOWRAP_WORD
	stats_label.add_theme_font_size_override("font_size", 12)
	rbox.add_child(stats_label)

	# 3. 우측 하단 빠른 액션 / 시나리오 & 로그
	var tool_panel: PanelContainer = PanelContainer.new()
	tool_panel.anchor_left = 1.0
	tool_panel.anchor_right = 1.0
	tool_panel.anchor_top = 1.0
	tool_panel.anchor_bottom = 1.0
	tool_panel.offset_left = -316
	tool_panel.offset_right = -12
	tool_panel.offset_top = -310
	tool_panel.offset_bottom = -12
	add_child(tool_panel)

	var tbox: VBoxContainer = VBoxContainer.new()
	tool_panel.add_child(tbox)

	var row1: HBoxContainer = HBoxContainer.new()
	tbox.add_child(row1)
	_add_small_btn(row1, "4슬롯 요리(V)", "toggle_cook")
	_add_small_btn(row1, "동굴/유적(C)", "toggle_shard")
	_add_small_btn(row1, "스킬트리(K)", "toggle_skills")

	var row2: HBoxContainer = HBoxContainer.new()
	tbox.add_child(row2)
	_add_small_btn(row2, "캐릭터(12인)", "cycle_char")
	_add_small_btn(row2, "보트(B)", "toggle_boat")
	_add_small_btn(row2, "배속(T)", "toggle_speed")

	var row3: HBoxContainer = HBoxContainer.new()
	tbox.add_child(row3)
	_add_small_btn(row3, "4계절 보스", "spawn_seasonal_boss")
	_add_small_btn(row3, "레이드보스", "spawn_endgame_boss")
	_add_small_btn(row3, "고유스킬(R)", "char_skill")

	var row4: HBoxContainer = HBoxContainer.new()
	tbox.add_child(row4)
	_add_small_btn(row4, "협동동료(P)", "toggle_ally")
	_add_small_btn(row4, "시점(Tab)", "cycle_view")
	_add_small_btn(row4, "줌+", "zoom_in")
	_add_small_btn(row4, "줌-", "zoom_out")

	var row5: HBoxContainer = HBoxContainer.new()
	tbox.add_child(row5)
	_add_small_btn(row5, "저장(F5)", "save_world")
	_add_small_btn(row5, "로드(F9)", "load_world")
	_add_small_btn(row5, "연금술(G)", "transmute")

	log_label = Label.new()
	log_label.autowrap_mode = TextServer.AUTOWRAP_WORD
	log_label.add_theme_font_size_override("font_size", 11)
	tbox.add_child(log_label)

	# 4. 하단 원작 PNG 아이콘 클릭형 인벤토리 & 장비 바
	var bottom_panel: PanelContainer = PanelContainer.new()
	bottom_panel.anchor_left = 0.0
	bottom_panel.anchor_right = 1.0
	bottom_panel.anchor_top = 1.0
	bottom_panel.anchor_bottom = 1.0
	bottom_panel.offset_left = 258
	bottom_panel.offset_right = -326
	bottom_panel.offset_top = -120
	bottom_panel.offset_bottom = -12
	add_child(bottom_panel)

	var bot_v: VBoxContainer = VBoxContainer.new()
	bottom_panel.add_child(bot_v)

	equip_label = Label.new()
	equip_label.add_theme_font_size_override("font_size", 12)
	bot_v.add_child(equip_label)

	var inv_scroll: ScrollContainer = ScrollContainer.new()
	inv_scroll.custom_minimum_size = Vector2(400, 56)
	bot_v.add_child(inv_scroll)
	inv_slot_box = HBoxContainer.new()
	inv_scroll.add_child(inv_slot_box)

	var hint_lbl: Label = Label.new()
	hint_lbl.add_theme_font_size_override("font_size", 11)
	hint_lbl.text = "우드래그/Q·E 오빗 · Z/X·Tab 쿼터↔탑뷰 · 휠/± 줌 · WASD · Space 채집 · F 공격 · R 고유스킬"
	bot_v.add_child(hint_lbl)

	# 5. 중앙 인사이트 스킬트리 팝업 패널 (K키 토글)
	skill_panel = PanelContainer.new()
	skill_panel.anchor_left = 0.5
	skill_panel.anchor_right = 0.5
	skill_panel.anchor_top = 0.5
	skill_panel.anchor_bottom = 0.5
	skill_panel.offset_left = -210
	skill_panel.offset_right = 210
	skill_panel.offset_top = -170
	skill_panel.offset_bottom = 170
	skill_panel.visible = false
	add_child(skill_panel)

	var sk_box: VBoxContainer = VBoxContainer.new()
	skill_panel.add_child(sk_box)
	skill_points_label = Label.new()
	skill_points_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	sk_box.add_child(skill_points_label)

	for sk in sim.db.data.get("skills", []):
		var sid: String = str(sk["id"])
		var sb: Button = Button.new()
		sb.alignment = HORIZONTAL_ALIGNMENT_LEFT
		sb.text = "[%s] %s — %s" % [str(sk["branch"]), str(sk["name"]), str(sk["desc"])]
		sb.pressed.connect(func() -> void: action_callback.call("unlock_skill", sid))
		sk_box.add_child(sb)
		skill_buttons[sid] = sb

	var close_btn: Button = Button.new()
	close_btn.text = "닫기 (K)"
	close_btn.pressed.connect(func() -> void: toggle_skill_panel())
	sk_box.add_child(close_btn)

	# 6. 중앙 4슬롯 인터랙티브 요리 냄비 팝업 패널 (V키 토글)
	cook_panel = PanelContainer.new()
	cook_panel.anchor_left = 0.5
	cook_panel.anchor_right = 0.5
	cook_panel.anchor_top = 0.5
	cook_panel.anchor_bottom = 0.5
	cook_panel.offset_left = -225
	cook_panel.offset_right = 225
	cook_panel.offset_top = -185
	cook_panel.offset_bottom = 185
	cook_panel.visible = false
	add_child(cook_panel)

	var cbox: VBoxContainer = VBoxContainer.new()
	cook_panel.add_child(cbox)
	var ctitle: Label = Label.new()
	ctitle.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	ctitle.text = "요리 냄비 4슬롯 조합 (Crock Pot · 우선순위/가중치)"
	cbox.add_child(ctitle)

	var slot_row: HBoxContainer = HBoxContainer.new()
	slot_row.alignment = BoxContainer.ALIGNMENT_CENTER
	cbox.add_child(slot_row)
	cook_slot_buttons.clear()
	for si in range(4):
		var sbtn: Button = Button.new()
		sbtn.custom_minimum_size = Vector2(92, 48)
		sbtn.text = "슬롯 %d" % (si + 1)
		var slot_idx: int = si
		sbtn.pressed.connect(func() -> void:
			if slot_idx < cook_slots.size():
				cook_slots.remove_at(slot_idx)
				refresh()
		)
		slot_row.add_child(sbtn)
		cook_slot_buttons.append(sbtn)

	var prev_row: HBoxContainer = HBoxContainer.new()
	prev_row.alignment = BoxContainer.ALIGNMENT_CENTER
	cbox.add_child(prev_row)
	cook_preview_icon = TextureRect.new()
	cook_preview_icon.custom_minimum_size = Vector2(44, 44)
	cook_preview_icon.expand_mode = TextureRect.EXPAND_FIT_WIDTH_PROPORTIONAL
	cook_preview_icon.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	prev_row.add_child(cook_preview_icon)
	cook_preview_label = Label.new()
	cook_preview_label.add_theme_font_size_override("font_size", 12)
	prev_row.add_child(cook_preview_label)

	cook_picker_box = HFlowContainer.new()
	cook_picker_box.custom_minimum_size = Vector2(420, 110)
	cbox.add_child(cook_picker_box)

	var c_act: HBoxContainer = HBoxContainer.new()
	cbox.add_child(c_act)
	cook_go_btn = Button.new()
	cook_go_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	cook_go_btn.text = "요리 시작! (4재료 필요)"
	cook_go_btn.pressed.connect(func() -> void:
		if cook_slots.size() == 4:
			var dish: Dictionary = sim.cook_in_pot(cook_slots.duplicate())
			if not dish.is_empty():
				cook_slots.clear()
				action_callback.call("play_sfx", "eat")
			refresh()
	)
	c_act.add_child(cook_go_btn)
	var c_clear: Button = Button.new()
	c_clear.text = "비우기"
	c_clear.pressed.connect(func() -> void:
		cook_slots.clear()
		refresh()
	)
	c_act.add_child(c_clear)
	var c_close: Button = Button.new()
	c_close.text = "닫기 (V)"
	c_close.pressed.connect(func() -> void: toggle_cook_panel())
	c_act.add_child(c_close)


func _add_small_btn(parent: HBoxContainer, label: String, action: String) -> void:
	var b: Button = Button.new()
	b.text = label
	b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	b.add_theme_font_size_override("font_size", 11)
	b.pressed.connect(func() -> void: action_callback.call(action, ""))
	parent.add_child(b)


func trigger_zoomblur(strength: float = 0.55) -> void:
	_zoomblur_amt = max(_zoomblur_amt, clamp(strength, 0.0, 1.0))


func update_postprocess(dt: float, impact_pulse: float = 0.0) -> void:
	if sim == null or postprocess_mat == null:
		return
	_pp_time += dt
	if impact_pulse > 0.0:
		_zoomblur_amt = max(_zoomblur_amt, clamp(impact_pulse, 0.0, 1.0))
	_zoomblur_amt = max(0.0, _zoomblur_amt - dt * 2.2)

	var san_pct: float = sim.sanity / max(1.0, sim.max_sanity)
	var insanity_amt: float = 0.0
	var lunacy_amt: float = 0.0
	if sim.sanity_mode == 0:
		if sim.is_insane():
			insanity_amt = 1.0
		elif san_pct < 0.40:
			insanity_amt = clamp((0.40 - san_pct) / 0.25, 0.0, 0.78)
	else:
		lunacy_amt = 1.0 if sim.is_enlightened() else clamp((san_pct - 0.35) / 0.50, 0.25, 0.85)

	var moonstorm_amt: float = 0.0
	var on_moon: bool = sim.get_biome_at(sim.player_pos) == "moon_island"
	var boss: Dictionary = sim.get_active_boss()
	if on_moon and (sim.is_raining or str(boss.get("kind", "")) == "celestial_champion"):
		moonstorm_amt = 0.72
	elif str(boss.get("kind", "")) == "celestial_champion":
		moonstorm_amt = 0.42

	var overheat_amt: float = clamp((sim.temperature - 58.0) / 14.0, 0.0, 1.0)
	var freeze_amt: float = 1.0 if sim.freeze_timer > 0.0 else clamp((10.0 - sim.temperature) / 12.0, 0.0, 0.90)
	var darkness_amt: float = 0.0
	var has_miner: bool = str(sim.equip_head.get("id", "")) == "minerhat"
	if sim.shard == "caves":
		darkness_amt = 0.22 if has_miner else 0.42
	elif sim.phase == "night" and sim.moon_phase != "full" and sim.character_id != "willow":
		darkness_amt = 0.24 if has_miner else (0.85 if sim.dark_exposure_timer > 0.4 else 0.52)
	elif sim.phase == "dusk":
		darkness_amt = 0.16

	var nightmare_amt: float = 0.0
	if sim.shard == "caves":
		if sim.nightmare_phase == "wild":
			nightmare_amt = 0.85
		elif sim.nightmare_phase == "warn":
			nightmare_amt = 0.35

	# 원작 postprocess_colourcube 계절·시간대·동굴 컬러 그레이딩
	var g_tint: Vector3 = Vector3(1.0, 0.99, 0.96)
	var g_str: float = 0.18
	if sim.shard == "caves":
		g_tint = Vector3(0.76, 0.80, 0.95)
		g_str = 0.32
	elif sim.phase == "dusk":
		g_tint = Vector3(1.08, 0.78, 0.62)
		g_str = 0.30
	elif sim.phase == "night":
		g_tint = Vector3(0.62, 0.74, 0.98) if sim.moon_phase == "full" else Vector3(0.42, 0.50, 0.74)
		g_str = 0.36
	else:
		var sname: String = sim.get_season_name()
		if sname == "winter":
			g_tint = Vector3(0.84, 0.94, 1.08)
			g_str = 0.28
		elif sname == "summer":
			g_tint = Vector3(1.10, 0.92, 0.74)
			g_str = 0.26

	postprocess_mat.set_shader_parameter("fx_time", _pp_time)
	postprocess_mat.set_shader_parameter("insanity_amt", insanity_amt)
	postprocess_mat.set_shader_parameter("lunacy_amt", lunacy_amt)
	postprocess_mat.set_shader_parameter("moonstorm_amt", moonstorm_amt)
	postprocess_mat.set_shader_parameter("overheat_amt", overheat_amt)
	postprocess_mat.set_shader_parameter("freeze_amt", freeze_amt)
	postprocess_mat.set_shader_parameter("darkness_amt", darkness_amt)
	postprocess_mat.set_shader_parameter("nightmare_amt", nightmare_amt)
	postprocess_mat.set_shader_parameter("zoomblur_amt", _zoomblur_amt)
	postprocess_mat.set_shader_parameter("grade_tint", g_tint)
	postprocess_mat.set_shader_parameter("grade_strength", g_str)

	# REA 추출 Klei 원작 32x32x32 ColourCube 3D LUT 바인딩
	var cc_spec: Dictionary = sim.get_active_colourcube_spec()
	var cc_pri: Texture2D = DSTMedia.get_colourcube_texture(str(cc_spec.get("primary_lut", "day05_cc")))
	var cc_sec: Texture2D = DSTMedia.get_colourcube_texture(str(cc_spec.get("secondary_lut", "day05_cc")))
	if cc_pri != null:
		postprocess_mat.set_shader_parameter("cc_primary_tex", cc_pri)
		postprocess_mat.set_shader_parameter("cc_secondary_tex", cc_sec if cc_sec != null else cc_pri)
		postprocess_mat.set_shader_parameter("cc_secondary_lerp", float(cc_spec.get("secondary_lerp", 0.0)))
		postprocess_mat.set_shader_parameter("cc_use_lut", 1.0)
		postprocess_mat.set_shader_parameter("cc_lut_strength", 0.82)
	else:
		postprocess_mat.set_shader_parameter("cc_use_lut", 0.0)


func refresh() -> void:
	if sim == null:
		return
	if vignette_ctrl != null:
		vignette_ctrl.queue_redraw()
	if clock_panel != null:
		clock_panel.queue_redraw()
	if badge_panel != null:
		badge_panel.queue_redraw()
	if minimap_panel != null and minimap_panel.visible:
		minimap_panel.queue_redraw()
	if portrait_rect != null:
		var ptex: Texture2D = DSTMedia.get_portrait_texture(sim.character_id)
		if ptex != null and portrait_rect.texture != ptex:
			portrait_rect.texture = ptex

	# 보스 대형 체력바 업데이트
	var boss: Dictionary = sim.get_active_boss()
	if not boss.is_empty():
		boss_panel.visible = true
		var ptag: String = " [PLANAR]" if bool(boss.get("planar_entity", false)) else ""
		var utag: String = " [⛓️2페이즈!]" if bool(boss.get("unchained", false)) else ""
		var stag: String = " [🛡방패!]" if float(boss.get("shield_timer", 0.0)) > 0.0 else ""
		boss_label.text = "%s%s%s%s — %.0f / %.0f HP" % [str(boss["name"]), ptag, utag, stag, max(0.0, float(boss["hp"])), float(boss["max_hp"])]
		boss_bar.max_value = float(boss["max_hp"])
		boss_bar.value = max(0.0, float(boss["hp"]))
	else:
		boss_panel.visible = false

	var cdef: Dictionary = sim.db.data["characters"][sim.character_id]
	var wform: String = (" [%s]" % sim.get_wolfgang_form()) if sim.character_id == "wolfgang" else ((" [🦫비버인간]" if str(sim.woodie_were.get("weremode", "none")) != "none" else "") if sim.character_id == "woodie" else "")
	var sstate_txt: String = "계몽!" if sim.is_enlightened() else ("광기!" if sim.is_insane() else "정상")
	var ghost_txt: String = (" [유령! 리셋 %.0fs · Space 부활]" % sim.world_reset_countdown) if sim.is_ghost else ""
	var boat_txt: String = (" · 항해중(돛%d)" % sim.boat_masts) if sim.on_boat else (" · 🦬비팔로기승" if sim.riding_beefalo else "")
	var hr_txt: String = (" · 보온석%.0f°C" % sim.heatrock_temp) if int(sim.inventory.get("heatrock", 0)) > 0 else ""
	var shard_txt: String = (" [동굴·악몽:%s]" % sim.nightmare_phase.to_upper()) if sim.shard == "caves" else ""
	var cam_txt: String = (" · 시점:%s %.0f° 줌%.0fm" % [cam.get_view_mode_name(), cam.pitch_deg, cam.distance]) if cam != null else ""
	var cc_spec_ui: Dictionary = sim.get_active_colourcube_spec()
	var lut_txt: String = " · LUT:%s" % str(cc_spec_ui.get("primary_lut", "day05_cc"))
	var creep_txt: String = " [🕸거미줄둔화]" if sim.on_ground_creep else ""
	stats_label.text = (
		"Day %d (%s %d일) · %s · 달:%s · %.0f×%s\n" % [sim.day, sim.get_season_name().to_upper(), sim.day_in_season, sim.phase.to_upper(), sim.moon_phase, sim.time_scale, shard_txt]
		+ "%s%s (%s)%s%s%s\n" % [str(cdef["name"]), wform, sim.get_biome_at(sim.player_pos), boat_txt, ghost_txt, creep_txt]
		+ "특성: %s%s%s\n" % [str(cdef.get("trait", "")), cam_txt, lut_txt]
		+ "체온 %.1f°C(세계 %.1f°C)%s · 습기 %.0f%s · %s · 인사이트 %dpt" % [sim.temperature, sim.world_temperature, hr_txt, sim.moisture, " [젖음]" if sim.is_wet else "", sstate_txt, sim.insight_points]
	)

	var head_str: String = "%s(%.0f)" % [str(sim.equip_head["id"]), float(sim.equip_head["durability"])] if not sim.equip_head.is_empty() else "없음"
	var body_str: String = "%s(%.0f)" % [str(sim.equip_body["id"]), float(sim.equip_body["durability"])] if not sim.equip_body.is_empty() else "없음"
	var hands_str: String = "맨손"
	if sim.equip_hands != "":
		hands_str = "%s(%d)" % [sim.equip_hands, int(sim.tool_durability[sim.equip_hands])] if sim.tool_durability.has(sim.equip_hands) else sim.equip_hands
	var ch_tag: String = " | 🐾체스터" if int(sim.inventory.get("chester_eyebone", 0)) > 0 else ""
	var gl_tag: String = " | 🌸글로머" if int(sim.inventory.get("glommerflower", 0)) > 0 else ""
	var ng_tag: String = (" | 악행:%d" % int(sim.krampus_state.get("actions", 0))) if int(sim.krampus_state.get("actions", 0)) > 0 else ""
	equip_label.text = "[장비] 손:%s | 머리:%s | 몸통:%s | 테크Lv:%d | 스킬:%d개 | 공격:%.2f×%s%s%s" % [
		hands_str,
		head_str, body_str, sim.get_nearby_tech_level(),
		sim.unlocked_skills.size(), sim.get_effective_damage_mult(),
		ch_tag, gl_tag, ng_tag,
	]

	# 하단 원작 아이콘 클릭형 인벤토리 슬롯 갱신
	for ch in inv_slot_box.get_children():
		ch.queue_free()
	for k in sim.inventory.keys():
		var item_id: String = str(k)
		var cnt: int = int(sim.inventory[k])
		var slot_btn: Button = Button.new()
		slot_btn.custom_minimum_size = Vector2(76, 46)
		slot_btn.add_theme_font_size_override("font_size", 11)
		var ic: Texture2D = DSTMedia.get_icon_texture(item_id)
		if ic != null:
			slot_btn.icon = ic
			slot_btn.expand_icon = true
			slot_btn.text = "×%d" % cnt
		else:
			slot_btn.text = "%s×%d" % [item_id.substr(0, 6), cnt]
		slot_btn.tooltip_text = "%s ×%d (클릭: 식사/장착)" % [item_id, cnt]
		slot_btn.pressed.connect(func() -> void: action_callback.call("use_item", item_id))
		inv_slot_box.add_child(slot_btn)

	for rid in recipe_buttons.keys():
		var btn: Button = recipe_buttons[rid]
		btn.disabled = not sim.can_craft(rid)

	# 스킬트리 팝업 갱신
	if skill_panel != null and skill_panel.visible:
		skill_points_label.text = "인사이트 스킬트리 (보유 포인트: %d / 해금: %d)" % [sim.insight_points, sim.unlocked_skills.size()]
		for sid in skill_buttons.keys():
			var sb: Button = skill_buttons[sid]
			var unlocked: bool = sim.unlocked_skills.has(sid)
			sb.disabled = unlocked or sim.insight_points < 1
			if unlocked and not sb.text.begins_with("[해금]"):
				sb.text = "[해금] " + sb.text

	# 4슬롯 요리 냄비 팝업 갱신
	if cook_panel != null and cook_panel.visible:
		for si in range(4):
			var sb: Button = cook_slot_buttons[si]
			if si < cook_slots.size():
				var iid: String = str(cook_slots[si])
				sb.text = iid
				sb.icon = DSTMedia.get_icon_texture(iid)
				sb.expand_icon = true
			else:
				sb.text = "슬롯 %d" % (si + 1)
				sb.icon = null
		for ch in cook_picker_box.get_children():
			ch.queue_free()
		var cookables: Array = ["meat", "meat_dried", "monstermeat", "monstermeat_dried", "froglegs", "royal_jelly", "egg", "tallbirdegg", "carrot", "berries", "honey", "dragonfruit", "fish", "ice", "twigs"]
		for cid in cookables:
			var have: int = int(sim.inventory.get(cid, 0))
			var used: int = cook_slots.count(cid)
			if have - used <= 0:
				continue
			var pb: Button = Button.new()
			pb.custom_minimum_size = Vector2(78, 36)
			pb.add_theme_font_size_override("font_size", 11)
			pb.icon = DSTMedia.get_icon_texture(cid)
			pb.expand_icon = true
			pb.text = "×%d" % (have - used)
			var pick_id: String = cid
			pb.pressed.connect(func() -> void:
				if cook_slots.size() < 4:
					cook_slots.append(pick_id)
					refresh()
			)
			cook_picker_box.add_child(pb)
		if cook_slots.size() == 4:
			var pred: Dictionary = sim.db.calculate_crockpot_recipe(cook_slots, 0.0)
			var pid: String = str(pred.get("id", "wetgoop"))
			cook_preview_icon.texture = DSTMedia.get_icon_texture(pid)
			cook_preview_label.text = "예상 요리: %s (HP%+.0f HU%+.0f SA%+.0f)" % [str(pred.get("name", pid)), float(pred.get("health", 0)), float(pred.get("hunger", 0)), float(pred.get("sanity", 0))]
			cook_go_btn.disabled = false
			cook_go_btn.text = "요리 시작! → %s" % str(pred.get("name", pid))
		else:
			cook_preview_icon.texture = null
			cook_preview_label.text = "재료 %d/4 선택됨 (아래 재료를 클릭해 4칸을 채우세요)" % cook_slots.size()
			cook_go_btn.disabled = true
			cook_go_btn.text = "요리 시작! (4재료 필요)"

	var recent: Array = sim.event_log.slice(max(0, sim.event_log.size() - 5), sim.event_log.size())
	log_label.text = "\n".join(recent)
