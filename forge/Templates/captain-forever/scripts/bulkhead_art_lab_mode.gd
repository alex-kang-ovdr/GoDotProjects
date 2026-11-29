class_name BulkheadArtLabMode
extends Node2D

## 격벽 10종(B01~B10) · 도어 10종(D01~D10) 인게임 아트 시안 선택 & 범프맵·화재 라이팅·붉은 경고등 셰이더 미리보기 실험실
## - 빌드 모드 타일 규격(Balance.CELL = 42.0px) 100% 정합 (1:1 실규격 및 1.6x/2.2x/3.0x 확대 검수 지원)
## - 모든 시안에 탄젠트 스페이스 범프(노멀)맵 + 실시간 화재 깜빡임 라이팅 + 회전 붉은 경고등 셰이더 적용
## - 선택한 시안과 셰이더 파라미터를 BulkheadArtAssets 전역에 즉시 반영(승조원 전투실/함내 관제 연동)

const BalanceData = preload("res://scripts/balance.gd")
const ModeSwitcherScript = preload("res://scripts/mode_switcher.gd")
const FlickScrollScript = preload("res://scripts/flick_scroll_container.gd")
const CosmoteerAssets = preload("res://scripts/cosmoteer_assets.gd")
const FtlCrew = preload("res://scripts/ftl_crew_assets.gd")
const UiTheme = preload("res://scripts/ui_scale_theme.gd")
const BulkheadArt = preload("res://scripts/bulkhead_art_assets.gd")
const FireShader = preload("res://assets/shaders/fire_effect.gdshader")

const SURFACE := Color(0.05, 0.11, 0.18, 0.96)
const EDGE := Color(0.24, 0.62, 0.84, 0.88)
const WHITE := Color("#e4f4ff")
const SOFT := Color("#9ec4da")
const GREEN := Color("#74f2ce")
const GOLD := Color("#ffd175")
const RED := Color("#ff6e66")
const CYAN := Color("#6ef2ff")

const DECK_COLS := 9
const DECK_ROWS := 5
const ZOOM_PRESETS := [1.0, 1.6, 2.2, 3.0]

const SLIDER_SPECS := [
	["crew_light_intensity", "크루 광원", 0.0, 1.8, 0.05, "%.2f"],
	["crew_light_radius", "크루 반경", 32.0, 180.0, 4.0, "%.0fpx"],
	["crew_light_warmth", "크루 색온도", 0.0, 1.0, 0.05, "%.2f"],
	["room_light_intensity", "시설 광원", 0.0, 1.6, 0.05, "%.2f"],
	["room_light_radius", "시설 반경", 36.0, 180.0, 4.0, "%.0fpx"],
	["ambient_light", "기본 환경광", 0.0, 0.90, 0.02, "%.2f"],
	["key_light_intensity", "상단 키광", 0.0, 1.0, 0.05, "%.2f"],
	["probe_strength", "프로브 강도", 0.0, 1.5, 0.05, "%.2f"],
	["bump_strength", "범프 강도", 0.0, 2.2, 0.05, "%.2f"],
	["spec_intensity", "금속 광택", 0.0, 1.2, 0.05, "%.2f"],
	["fire_intensity", "화재 포인트", 0.0, 1.8, 0.05, "%.2f"],
	["fire_radius", "화재 반경", 42.0, 190.0, 6.0, "%.0fpx"],
	["fire_flicker_speed", "화재 깜빡임", 1.0, 14.0, 0.5, "%.1f"],
	["alarm_intensity", "경고등 포인트", 0.0, 1.8, 0.05, "%.2f"],
	["alarm_radius", "경고등 반경", 42.0, 190.0, 6.0, "%.0fpx"],
	["alarm_pulse_hz", "경고등 점멸", 0.3, 3.5, 0.05, "%.2fHz"],
]

const LIGHTING_PRESETS := [
	{
		"id": "standard", "label": "표준 함내",
		"crew_on": true, "room_on": true, "fire_on": true, "alarm_on": true,
		"params": {"ambient_light": 0.38, "key_light_intensity": 0.42, "probe_strength": 0.72, "crew_light_intensity": 0.72, "crew_light_radius": 88.0, "crew_light_warmth": 0.30, "room_light_intensity": 0.55, "fire_intensity": 0.72, "alarm_intensity": 0.78},
	},
	{
		"id": "blackout_crew", "label": "정전+크루광",
		"crew_on": true, "room_on": false, "fire_on": true, "alarm_on": true,
		"params": {"ambient_light": 0.06, "key_light_intensity": 0.08, "probe_strength": 0.85, "crew_light_intensity": 1.15, "crew_light_radius": 108.0, "crew_light_warmth": 0.42, "room_light_intensity": 0.0, "fire_intensity": 0.85, "alarm_intensity": 0.92},
	},
	{
		"id": "red_alert", "label": "비상 경보",
		"crew_on": true, "room_on": false, "fire_on": false, "alarm_on": true,
		"params": {"ambient_light": 0.14, "key_light_intensity": 0.16, "probe_strength": 0.80, "crew_light_intensity": 0.80, "crew_light_radius": 92.0, "crew_light_warmth": 0.18, "room_light_intensity": 0.0, "fire_intensity": 0.0, "alarm_intensity": 1.10},
	},
	{
		"id": "crew_only", "label": "크루 단독광",
		"crew_on": true, "room_on": false, "fire_on": false, "alarm_on": false,
		"params": {"ambient_light": 0.05, "key_light_intensity": 0.06, "probe_strength": 0.90, "crew_light_intensity": 1.25, "crew_light_radius": 116.0, "crew_light_warmth": 0.50, "room_light_intensity": 0.0, "fire_intensity": 0.0, "alarm_intensity": 0.0},
	},
]

## Build-Mode 42px 규격 데크 위의 배경 격자, 타일 치수 눈금, 화재/경고등 볼류메트릭 오버레이 및 승조원 스케일 레퍼런스
class DeckOverlay2D extends Node2D:
	var host: BulkheadArtLabMode = null
	var is_foreground := false

	func _draw() -> void:
		if host == null:
			return
		var cs := BalanceData.CELL
		var total_w := float(DECK_COLS) * cs
		var total_h := float(DECK_ROWS) * cs
		var orig := Vector2(-total_w * 0.5, -total_h * 0.5)

		if not is_foreground:
			# 배경: 어두운 우주/함내 데크 베이스(1:1 축소 시 회색 여백 완전 제거) + 빌드모드 42px 타일 격자선
			draw_rect(Rect2(Vector2(-2400.0, -2400.0), Vector2(4800.0, 4800.0)), Color("#040911"), true)
			draw_rect(Rect2(orig, Vector2(total_w, total_h)), Color("#0c1826"), true)
			for c in range(DECK_COLS + 1):
				var x := orig.x + float(c) * cs
				draw_line(Vector2(x, orig.y), Vector2(x, orig.y + total_h), Color(0.24, 0.54, 0.74, 0.42), 1.0)
			for r in range(DECK_ROWS + 1):
				var y := orig.y + float(r) * cs
				draw_line(Vector2(orig.x, y), Vector2(orig.x + total_w, y), Color(0.24, 0.54, 0.74, 0.42), 1.0)
		else:
			# 전경: FTL 승조원(42px 타일 스케일 대조 + 크루 주변광 위치 연동) + 1칸=42px 빌드모드 치수자
			var crew_a := orig + Vector2(1.5 * cs, 2.5 * cs)
			var crew_b := host.crew_world_pos
			var crew_c := orig + Vector2(7.5 * cs, 2.5 * cs)
			if host.crew_light_enabled and not host.show_normal_debug:
				var cw := float(BulkheadArt.shader_params.crew_light_warmth)
				var ci := float(BulkheadArt.shader_params.crew_light_intensity)
				var c_col := Color(0.56, 0.92, 1.0).lerp(Color(1.0, 0.86, 0.56), cw)
				draw_circle(crew_b, 20.0 * clampf(ci * 0.65, 0.45, 1.25), Color(c_col.r, c_col.g, c_col.b, 0.14))
				draw_arc(crew_b, 17.0, 0.0, TAU, 20, Color(c_col.r, c_col.g, c_col.b, 0.42), 1.2)
			FtlCrew.draw_crew_sprite(self, crew_a, "mantis", "walk", Vector2.RIGHT, host.sim_time, false, 0.88, false, 30.0)
			FtlCrew.draw_crew_sprite(self, crew_b, "rock", "fight", Vector2.LEFT, host.sim_time, true, 0.94, true, 30.0)
			FtlCrew.draw_crew_sprite(self, crew_c, "human", "man", Vector2.LEFT, host.sim_time, true, 1.0, false, 30.0)

			# Build Mode 1 CELL = 42px 치수자 (좌상단 타일 (0,0) 위)
			var ry := orig.y - 11.0
			draw_line(Vector2(orig.x, ry), Vector2(orig.x + cs, ry), CYAN, 1.8)
			draw_line(Vector2(orig.x, ry - 4.0), Vector2(orig.x, ry + 4.0), CYAN, 1.8)
			draw_line(Vector2(orig.x + cs, ry - 4.0), Vector2(orig.x + cs, ry + 4.0), CYAN, 1.8)
			var font: Font = host._ui_font if host._ui_font != null else ThemeDB.fallback_font
			if font != null:
				draw_string(font, Vector2(orig.x, ry - 5.0), "1 CELL = 42px (BuildMode)", HORIZONTAL_ALIGNMENT_LEFT, 210.0, 10, CYAN)
				draw_string(font, Vector2(orig.x + cs * 3.1, orig.y + total_h + 14.0), "[L] [T] [+] 오토타일 · [밀폐문/개방문] 클릭 토글", HORIZONTAL_ALIGNMENT_LEFT, 260.0, 10, SOFT)

			# 근거리 화재 포인트 라이트 (절제된 불티 & 은은한 중심 글로우)
			if host.fire_enabled and not host.show_normal_debug:
				var fpos := host.fire_world_pos
				var fi := float(BulkheadArt.shader_params.fire_intensity)
				var fspd := float(BulkheadArt.shader_params.fire_flicker_speed)
				var pulse_f := 0.88 + 0.14 * sin(host.sim_time * fspd)
				draw_circle(fpos, 15.0 * clampf(fi * 0.7, 0.35, 1.25) * pulse_f, Color(1.0, 0.45, 0.12, 0.16))
				draw_circle(fpos, 7.5 * pulse_f, Color(1.0, 0.78, 0.30, 0.26))
				for ei in 4:
					var ang := host.sim_time * (2.2 + float(ei) * 0.45) + float(ei) * 1.5
					var dist := 4.0 + fmod(host.sim_time * 16.0 + float(ei) * 4.5, 14.0)
					var ep := fpos + Vector2(cos(ang), sin(ang) * 0.7) * dist + Vector2(0.0, -dist * 0.2)
					draw_circle(ep, 1.3, Color(1.0, 0.80, 0.34, clampf(1.0 - dist / 16.0, 0.1, 0.75)))

			# 근거리 붉은 경고등 포인트 램프 (과한 서치라이트 콘 제거 -> 담백한 소형 비콘 캡 + 은은한 근거리 펄스)
			if host.alarm_enabled and not host.show_normal_debug:
				var apos := host.alarm_world_pos
				var ai := float(BulkheadArt.shader_params.alarm_intensity)
				var ahz := float(BulkheadArt.shader_params.alarm_pulse_hz)
				var pulse_a := 0.35 + 0.65 * (0.5 + 0.5 * sin(host.sim_time * ahz * TAU))
				draw_circle(apos, 16.0 * clampf(ai * 0.75, 0.4, 1.3), Color(1.0, 0.14, 0.16, 0.15 * pulse_a))
				draw_circle(apos, 6.2, Color("#1b1114"))
				draw_arc(apos, 6.2, 0.0, TAU, 16, Color("#e84854"), 1.3)
				draw_circle(apos, 3.6, Color(1.0, 0.18, 0.20, 0.45 + 0.55 * pulse_a))
				draw_circle(apos, 1.5, Color(1.0, 0.80, 0.80, 0.55 + 0.45 * pulse_a))

			# 라이트 그리드 프로브 디버그 오버레이 (각 42px 타일 프로브 노드 & 근거리 포인트 반경 점선)
			if host.show_probe_debug and host._light_grid_img != null:
				for pr in DECK_ROWS:
					for pc in DECK_COLS:
						var pcol := host._light_grid_img.get_pixel(pc, pr)
						var cell_tl := orig + Vector2(float(pc) * cs, float(pr) * cs)
						var cell_c := cell_tl + Vector2(cs * 0.5, cs * 0.5)
						draw_rect(Rect2(cell_tl + Vector2(2, 2), Vector2(cs - 4, cs - 4)), Color(pcol.r, pcol.g, pcol.b, 0.34), true)
						draw_circle(cell_c, 4.2, Color(0.05, 0.09, 0.14, 0.92))
						draw_circle(cell_c, 2.8, Color(clampf(pcol.r * 2.2, 0.15, 1.0), clampf(pcol.g * 2.2, 0.15, 1.0), clampf(pcol.b * 2.2, 0.15, 1.0), 0.95))
				if host.crew_light_enabled:
					draw_arc(host.crew_world_pos, float(BulkheadArt.shader_params.crew_light_radius), 0.0, TAU, 36, Color(0.48, 0.94, 1.0, 0.62), 1.3)
				if host.room_light_enabled:
					draw_arc(host.room_world_pos, float(BulkheadArt.shader_params.room_light_radius), 0.0, TAU, 36, Color(0.45, 0.96, 0.78, 0.50), 1.2)
				if host.fire_enabled:
					draw_arc(host.fire_world_pos, float(BulkheadArt.shader_params.fire_radius), 0.0, TAU, 36, Color(1.0, 0.62, 0.22, 0.55), 1.2)
				if host.alarm_enabled:
					draw_arc(host.alarm_world_pos, float(BulkheadArt.shader_params.alarm_radius), 0.0, TAU, 36, Color(1.0, 0.26, 0.28, 0.55), 1.2)

var mode_switcher: ModeSwitcher
var _ui_layer: CanvasLayer
var _ui_font: Font
var _ui_theme: Theme

var _main_panel: PanelContainer
var _header_box: BoxContainer
var _body_split: BoxContainer
var _left_panel: PanelContainer
var _right_panel: PanelContainer
var _gallery_scroll: ScrollContainer
var _gallery_grid: GridContainer
var _controls_grid: GridContainer
var _sliders_scroll: ScrollContainer
var _sliders_grid: GridContainer
var _quick_dock: PanelContainer
var _q_combat_btn: Button

var _header_title: Label
var _telemetry_label: Label
var _summary_label: Label
var _selected_info_label: Label
var _tab_bulkhead_btn: Button
var _tab_door_btn: Button
var _style_buttons: Dictionary = {}
var sliders: Dictionary = {}
var slider_labels: Dictionary = {}
var _syncing_sliders := false

var _door_toggle_btn: Button
var _crew_light_btn: Button
var _room_light_btn: Button
var _fire_toggle_btn: Button
var _alarm_toggle_btn: Button
var _preset_btn: Button
var _normal_debug_btn: Button
var _zoom_btn: Button
var _place_mode_btn: Button
var _apply_btn: Button

# SubViewport 2D World (Exact Build Mode Balance.CELL = 42.0 coordinates!)
var _vp_frame: PanelContainer
var _vp_container: SubViewportContainer
var _sub_vp: SubViewport
var _world_root: Node2D
var _camera: Camera2D
var _bg_overlay: DeckOverlay2D
var _fg_overlay: DeckOverlay2D
var _floor_layer: Node2D
var _wall_layer: Node2D
var _door_layer: Node2D
var _fx_layer: Node2D
var _fire_fx_rect: ColorRect
var _fire_fx_mat: ShaderMaterial

var _floor_materials: Array[ShaderMaterial] = []
var _wall_seg_mat: ShaderMaterial
var _wall_hub_mat: ShaderMaterial
var _door_closed_mat: ShaderMaterial
var _door_open_mat: ShaderMaterial
var _floor_normal_tex: Texture2D
var _light_grid_img: Image
var _light_grid_tex: ImageTexture
var _wall_block_edges: Dictionary = {} # "ax,ay:bx,by" -> true (벽체 프로브 차폐용)

var _door_sprites: Array[Dictionary] = [] # [{sprite:Sprite2D, open:bool, edge_mid:Vector2, edge_key:String}]

var browsing_tab := "bulkhead" # "bulkhead" | "door"
var selected_bulkhead_id := "B01"
var selected_door_id := "D01"
var doors_open := false
var crew_light_enabled := true
var room_light_enabled := true
var fire_enabled := true
var alarm_enabled := true
var show_probe_debug := false
var show_normal_debug := false
var place_light_mode := "crew" # "crew" | "fire" | "alarm" | "room"
var lighting_preset_idx := 0
var zoom_preset_idx := 2 # 2.2x default (clean close-up of 42px Build Mode tiles)
var sim_time := 0.0

var crew_world_pos := Vector2(0.0, 0.0)
var room_world_pos := Vector2(-126.0, -42.0)
var fire_world_pos := Vector2(-105.0, -21.0)
var alarm_world_pos := Vector2(105.0, -21.0)

func _ready() -> void:
	CosmoteerAssets.ensure_loaded()
	FtlCrew.ensure_loaded()
	BulkheadArt.ensure_loaded()
	selected_bulkhead_id = BulkheadArt.active_bulkhead_id
	selected_door_id = BulkheadArt.active_door_id
	_load_font()
	_floor_normal_tex = _build_deck_floor_normal_tex()

	mode_switcher = ModeSwitcherScript.new()
	add_child(mode_switcher)
	mode_switcher.setup("bulkhead_art_lab")
	mode_switcher.orientation_changed.connect(func(_p: bool) -> void: _sync_responsive_layout())
	if get_viewport() != null:
		get_viewport().size_changed.connect(_sync_responsive_layout)

	_build_ui()
	_build_2d_preview_world()
	_apply_selected_art_textures()
	_sync_sliders()
	_sync_shader_uniforms()
	_update_info_labels()
	_refresh_gallery()
	_sync_button_labels()
	_sync_responsive_layout()

func _load_font() -> void:
	_ui_font = UiTheme.load_ui_font()
	_ui_theme = UiTheme.build_theme(true)

func _make_style(bg: Color, border: Color, radius: int = 10, pad: int = 8) -> StyleBoxFlat:
	return UiTheme.make_box(bg, border, radius, pad, pad - 2, 2)

func _make_btn(txt: String, cb: Callable, accent: bool = false, min_h: float = 40.0) -> Button:
	var b := Button.new()
	b.text = txt
	b.focus_mode = Control.FOCUS_NONE
	b.clip_text = true
	b.custom_minimum_size = Vector2(0, min_h)
	b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	b.add_theme_font_size_override("font_size", 17)
	b.add_theme_stylebox_override("normal", _make_style(
		Color(0.09, 0.28, 0.26, 0.95) if accent else Color(0.07, 0.13, 0.22, 0.94),
		GREEN if accent else EDGE, 8, 5))
	b.add_theme_color_override("font_color", WHITE)
	b.pressed.connect(cb)
	return b

## 빌드모드 42px 바닥 타일용 미묘한 금속 그레이팅/베벨 탄젠트 노멀맵 생성
func _build_deck_floor_normal_tex() -> Texture2D:
	var sz := 64
	var img := Image.create(sz, sz, false, Image.FORMAT_RGB8)
	for y in sz:
		for x in sz:
			var nx := 0.0
			var ny := 0.0
			if x < 4: nx = -0.55
			elif x >= sz - 4: nx = 0.55
			if y < 4: ny = -0.55
			elif y >= sz - 4: ny = 0.55
			if (x % 16 == 0) and x > 4 and x < sz - 4:
				nx += 0.22
			if (y % 16 == 0) and y > 4 and y < sz - 4:
				ny += 0.22
			var v := Vector3(nx, ny, 1.0).normalized()
			img.set_pixel(x, y, Color(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, v.z * 0.5 + 0.5))
	return ImageTexture.create_from_image(img)

func _build_ui() -> void:
	_ui_layer = CanvasLayer.new()
	_ui_layer.layer = 20
	add_child(_ui_layer)

	var bg := ColorRect.new()
	bg.color = Color("#040912")
	bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_ui_layer.add_child(bg)

	_main_panel = PanelContainer.new()
	if _ui_theme != null:
		_main_panel.theme = _ui_theme
	_main_panel.add_theme_stylebox_override("panel", _make_style(Color(0.03, 0.07, 0.13, 0.96), EDGE, 12, 10))
	_ui_layer.add_child(_main_panel)

	var root_vbox := VBoxContainer.new()
	root_vbox.add_theme_constant_override("separation", 6)
	_main_panel.add_child(root_vbox)

	_header_box = BoxContainer.new()
	_header_box.add_theme_constant_override("separation", 8)
	root_vbox.add_child(_header_box)

	_header_title = Label.new()
	_header_title.text = "격벽·도어 20종 아트 & 범프맵·화재·경고등 셰이더 스튜디오"
	_header_title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_header_title.clip_text = true
	_header_title.add_theme_font_size_override("font_size", 22)
	_header_title.add_theme_color_override("font_color", GOLD)
	_header_box.add_child(_header_title)

	_telemetry_label = Label.new()
	_telemetry_label.clip_text = true
	_telemetry_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_telemetry_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_telemetry_label.add_theme_font_size_override("font_size", 18)
	_telemetry_label.add_theme_color_override("font_color", GREEN)
	_header_box.add_child(_telemetry_label)

	_body_split = BoxContainer.new()
	_body_split.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_body_split.add_theme_constant_override("separation", 8)
	root_vbox.add_child(_body_split)

	# 좌측 패널: 격벽 10종 / 도어 10종 시안 선택 브라우저
	_left_panel = PanelContainer.new()
	_left_panel.add_theme_stylebox_override("panel", _make_style(SURFACE, EDGE, 10, 8))
	_body_split.add_child(_left_panel)

	var left_vbox := VBoxContainer.new()
	left_vbox.add_theme_constant_override("separation", 6)
	left_vbox.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	left_vbox.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_left_panel.add_child(left_vbox)

	var tab_grid := GridContainer.new()
	tab_grid.columns = 2
	tab_grid.add_theme_constant_override("h_separation", 6)
	left_vbox.add_child(tab_grid)

	_tab_bulkhead_btn = _make_btn("격벽 %d종 (B01)" % BulkheadArt.get_bulkheads().size(), func() -> void:
		browsing_tab = "bulkhead"
		_refresh_gallery(), true, 42.0)
	tab_grid.add_child(_tab_bulkhead_btn)

	_tab_door_btn = _make_btn("도어 %d종 (D01)" % BulkheadArt.get_doors().size(), func() -> void:
		browsing_tab = "door"
		_refresh_gallery(), false, 42.0)
	tab_grid.add_child(_tab_door_btn)

	_gallery_scroll = FlickScrollScript.new()
	_gallery_scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_gallery_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	left_vbox.add_child(_gallery_scroll)

	_gallery_grid = GridContainer.new()
	_gallery_grid.columns = 1
	_gallery_grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_gallery_grid.add_theme_constant_override("h_separation", 6)
	_gallery_grid.add_theme_constant_override("v_separation", 5)
	_gallery_scroll.add_child(_gallery_grid)

	_selected_info_label = Label.new()
	_selected_info_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_selected_info_label.add_theme_font_size_override("font_size", 16)
	_selected_info_label.add_theme_color_override("font_color", SOFT)
	left_vbox.add_child(_selected_info_label)

	# 우측 패널: 실시간 빌드모드 규격 범프맵 프리뷰 + 라이팅 토글 + 셰이더 파라미터 슬라이더
	_right_panel = PanelContainer.new()
	_right_panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_right_panel.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_right_panel.add_theme_stylebox_override("panel", _make_style(SURFACE, EDGE, 10, 8))
	_body_split.add_child(_right_panel)

	var right_col := VBoxContainer.new()
	right_col.add_theme_constant_override("separation", 6)
	right_col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	right_col.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_right_panel.add_child(right_col)

	_summary_label = Label.new()
	_summary_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_summary_label.add_theme_font_size_override("font_size", 16)
	_summary_label.add_theme_color_override("font_color", CYAN)
	right_col.add_child(_summary_label)

	_vp_frame = PanelContainer.new()
	_vp_frame.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_vp_frame.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_vp_frame.custom_minimum_size = Vector2(0, 175)
	_vp_frame.add_theme_stylebox_override("panel", _make_style(Color("#03070e"), Color(0.28, 0.72, 0.94, 0.90), 8, 2))
	right_col.add_child(_vp_frame)

	_vp_container = SubViewportContainer.new()
	_vp_container.stretch = true
	_vp_container.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_vp_container.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_vp_container.mouse_filter = Control.MOUSE_FILTER_STOP
	_vp_container.gui_input.connect(_on_viewport_gui_input)
	_vp_frame.add_child(_vp_container)

	_sub_vp = SubViewport.new()
	_sub_vp.transparent_bg = false
	_sub_vp.handle_input_locally = false
	_sub_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_sub_vp.size = Vector2i(800, 320)
	_vp_container.add_child(_sub_vp)

	_controls_grid = GridContainer.new()
	_controls_grid.columns = 4
	_controls_grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_controls_grid.add_theme_constant_override("h_separation", 6)
	_controls_grid.add_theme_constant_override("v_separation", 5)
	right_col.add_child(_controls_grid)

	_crew_light_btn = _make_btn("크루 광원: ON", func() -> void:
		crew_light_enabled = not crew_light_enabled
		_sync_button_labels()
		_sync_shader_uniforms(), true, 34.0)
	_controls_grid.add_child(_crew_light_btn)

	_room_light_btn = _make_btn("시설 광원: ON", func() -> void:
		room_light_enabled = not room_light_enabled
		_sync_button_labels()
		_sync_shader_uniforms(), true, 34.0)
	_controls_grid.add_child(_room_light_btn)

	_fire_toggle_btn = _make_btn("화재 조명: ON", func() -> void:
		fire_enabled = not fire_enabled
		_sync_button_labels()
		_sync_shader_uniforms(), true, 34.0)
	_controls_grid.add_child(_fire_toggle_btn)

	_alarm_toggle_btn = _make_btn("붉은 경고등: ON", func() -> void:
		alarm_enabled = not alarm_enabled
		_sync_button_labels()
		_sync_shader_uniforms(), true, 34.0)
	_controls_grid.add_child(_alarm_toggle_btn)

	_preset_btn = _make_btn("프리셋: 표준 함내", func() -> void:
		cycle_lighting_preset(), true, 34.0)
	_controls_grid.add_child(_preset_btn)

	_normal_debug_btn = _make_btn("뷰: 일반 라이트", func() -> void:
		cycle_debug_view(), false, 34.0)
	_controls_grid.add_child(_normal_debug_btn)

	_place_mode_btn = _make_btn("클릭 이동: 크루", func() -> void:
		cycle_place_light_mode(), false, 34.0)
	_controls_grid.add_child(_place_mode_btn)

	_door_toggle_btn = _make_btn("도어: 혼합/밀폐", func() -> void:
		set_doors_open(not doors_open), false, 34.0)
	_controls_grid.add_child(_door_toggle_btn)

	_zoom_btn = _make_btn("배율: 2.2x", func() -> void:
		cycle_zoom_preset(), false, 34.0)
	_controls_grid.add_child(_zoom_btn)

	_controls_grid.add_child(_make_btn("셰이더 초기화", func() -> void:
		reset_default_shader_params(), false, 34.0))

	_controls_grid.add_child(_make_btn("정전+크루 테스트", func() -> void:
		apply_lighting_preset("blackout_crew"), false, 34.0))

	_apply_btn = _make_btn("인게임 전역 적용 ★", func() -> void:
		apply_selection_globally(), true, 34.0)
	_controls_grid.add_child(_apply_btn)

	_sliders_scroll = FlickScrollScript.new()
	_sliders_scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	right_col.add_child(_sliders_scroll)

	_sliders_grid = GridContainer.new()
	_sliders_grid.columns = 2
	_sliders_grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_sliders_grid.add_theme_constant_override("h_separation", 12)
	_sliders_grid.add_theme_constant_override("v_separation", 4)
	_sliders_scroll.add_child(_sliders_grid)

	for sp: Array in SLIDER_SPECS:
		var key := str(sp[0])
		var row := HBoxContainer.new()
		row.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_theme_constant_override("separation", 6)
		var nm := Label.new()
		nm.text = str(sp[1])
		nm.custom_minimum_size = Vector2(92, 0)
		nm.clip_text = true
		nm.add_theme_font_size_override("font_size", 16)
		nm.add_theme_color_override("font_color", WHITE)
		row.add_child(nm)
		var sl := HSlider.new()
		sl.min_value = float(sp[2])
		sl.max_value = float(sp[3])
		sl.step = float(sp[4])
		sl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		sl.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		sl.value_changed.connect(_on_slider_changed.bind(key, str(sp[5])))
		row.add_child(sl)
		var vl := Label.new()
		vl.custom_minimum_size = Vector2(68, 0)
		vl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		vl.clip_text = true
		vl.add_theme_font_size_override("font_size", 16)
		vl.add_theme_color_override("font_color", GREEN)
		row.add_child(vl)
		_sliders_grid.add_child(row)
		sliders[key] = sl
		slider_labels[key] = vl

	# 하단 좌측 바로가기 독 (ModeSwitcher와 비간섭 정렬)
	_quick_dock = PanelContainer.new()
	if _ui_theme != null:
		_quick_dock.theme = _ui_theme
	_quick_dock.add_theme_stylebox_override("panel", _make_style(Color(0.03, 0.08, 0.16, 0.96), Color(0.36, 0.84, 1.0, 0.88), 12, 6))
	_ui_layer.add_child(_quick_dock)

	var qrow := HBoxContainer.new()
	qrow.add_theme_constant_override("separation", 6)
	_quick_dock.add_child(qrow)
	qrow.add_child(_make_btn("◀ 빌드 모드", func() -> void: get_tree().change_scene_to_file("res://scenes/build_mode.tscn"), true, 68.0))
	_q_combat_btn = _make_btn("승조원 전투실", func() -> void: get_tree().change_scene_to_file("res://scenes/crew_combat_lab_mode.tscn"), false, 68.0)
	qrow.add_child(_q_combat_btn)
	qrow.add_child(_make_btn("함내 관제", func() -> void: get_tree().change_scene_to_file("res://scenes/interior_command_mode.tscn"), false, 68.0))

func _build_2d_preview_world() -> void:
	_world_root = Node2D.new()
	_sub_vp.add_child(_world_root)

	_camera = Camera2D.new()
	_camera.position = Vector2.ZERO
	_camera.zoom = Vector2.ONE * float(ZOOM_PRESETS[zoom_preset_idx])
	_camera.enabled = true
	_world_root.add_child(_camera)

	_bg_overlay = DeckOverlay2D.new()
	_bg_overlay.host = self
	_bg_overlay.is_foreground = false
	_bg_overlay.z_index = 0
	_world_root.add_child(_bg_overlay)

	_floor_layer = Node2D.new()
	_floor_layer.z_index = 1
	_world_root.add_child(_floor_layer)

	_wall_layer = Node2D.new()
	_wall_layer.z_index = 3
	_world_root.add_child(_wall_layer)

	_door_layer = Node2D.new()
	_door_layer.z_index = 4
	_world_root.add_child(_door_layer)

	_fx_layer = Node2D.new()
	_fx_layer.z_index = 5
	_world_root.add_child(_fx_layer)

	_fg_overlay = DeckOverlay2D.new()
	_fg_overlay.host = self
	_fg_overlay.is_foreground = true
	_fg_overlay.z_index = 6
	_world_root.add_child(_fg_overlay)

	# 셰이더 머티리얼 생성 (격벽 세그먼트 / 격벽 코너허브 / 도어 밀폐 / 도어 개방)
	var sh := BulkheadArt.get_bump_shader()
	_wall_seg_mat = ShaderMaterial.new(); _wall_seg_mat.shader = sh
	_wall_hub_mat = ShaderMaterial.new(); _wall_hub_mat.shader = sh
	_door_closed_mat = ShaderMaterial.new(); _door_closed_mat.shader = sh
	_door_open_mat = ShaderMaterial.new(); _door_open_mat.shader = sh

	# 1) Build Mode 42px 실규격 Cosmoteer 함내 바닥 타일 배치 (9x5 = 45칸)
	var cs := BalanceData.CELL
	var orig := Vector2(-float(DECK_COLS) * cs * 0.5, -float(DECK_ROWS) * cs * 0.5)
	var floor_mat := ShaderMaterial.new()
	floor_mat.shader = sh
	_floor_materials.append(floor_mat)

	var tile_kinds := [
		["cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor"],
		["cosmo_corridor", "cosmo_reactor_small", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_crew_quarters", "cosmo_corridor"],
		["cosmo_airlock", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_shield_small"],
		["cosmo_corridor", "cosmo_heavy_laser", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_crew_quarters", "cosmo_corridor"],
		["cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor", "cosmo_corridor"],
	]
	for r in DECK_ROWS:
		for c in DECK_COLS:
			var kind := str(tile_kinds[r][c])
			var ctex := CosmoteerAssets.get_part_texture(kind, "cutaway")
			var sp := Sprite2D.new()
			sp.position = orig + Vector2((float(c) + 0.5) * cs, (float(r) + 0.5) * cs)
			if ctex != null:
				sp.texture = ctex
				var tsz := ctex.get_size()
				sp.scale = Vector2((cs - 1.5) / maxf(1.0, tsz.x), (cs - 1.5) / maxf(1.0, tsz.y))
				sp.modulate = Color(0.84, 0.90, 0.96, 1.0)
			else:
				var fallback_img := Image.create(32, 32, false, Image.FORMAT_RGBA8)
				fallback_img.fill(Color("#1a2c3d"))
				sp.texture = ImageTexture.create_from_image(fallback_img)
				sp.scale = Vector2((cs - 1.5) / 32.0, (cs - 1.5) / 32.0)
			sp.material = floor_mat
			_floor_layer.add_child(sp)

	# 2) Build Mode 타일 경계선(42px 스팬)에 정확히 맞물리는 격벽(직선 / L / T / +) 및 도어 배치!
	# 외곽 상·하·좌·우 + 내부 2개 격실 칸막이(col 3, col 6) + 중앙 가로 칸막이(row 1/3) -> L / T / + 교차점 전부 시연!
	var wall_edges: Array[Array] = []
	var door_edges: Array[Array] = []

	# 외곽 프레임 (상단 y=0, 하단 y=5, 좌측 x=0, 우측 x=9)
	for c in DECK_COLS:
		wall_edges.append([Vector2i(c, 0), Vector2i(c + 1, 0)])
		wall_edges.append([Vector2i(c, DECK_ROWS), Vector2i(c + 1, DECK_ROWS)])
	for r in DECK_ROWS:
		wall_edges.append([Vector2i(0, r), Vector2i(0, r + 1)])
		wall_edges.append([Vector2i(DECK_COLS, r), Vector2i(DECK_COLS, r + 1)])

	# 좌측 격실 경계 (x = 3): 상·하단 격벽 + 중앙(r=2) 도어 1 (밀폐/개방)
	wall_edges.append([Vector2i(3, 0), Vector2i(3, 1)])
	wall_edges.append([Vector2i(3, 1), Vector2i(3, 2)])
	door_edges.append([Vector2i(3, 2), Vector2i(3, 3), false])
	wall_edges.append([Vector2i(3, 3), Vector2i(3, 4)])
	wall_edges.append([Vector2i(3, 4), Vector2i(3, 5)])

	# 우측 격실 경계 (x = 6): 상·하단 격벽 + 중앙(r=2) 도어 2 (대조용: 기본 개방 또는 동기화)
	wall_edges.append([Vector2i(6, 0), Vector2i(6, 1)])
	wall_edges.append([Vector2i(6, 1), Vector2i(6, 2)])
	door_edges.append([Vector2i(6, 2), Vector2i(6, 3), true])
	wall_edges.append([Vector2i(6, 3), Vector2i(6, 4)])
	wall_edges.append([Vector2i(6, 4), Vector2i(6, 5)])

	# 중앙 가로 T/+ 분기 및 가로 도어 (y = 1, y = 4) -> 가로 방향 도어 + L/T/+ 허브 시연!
	wall_edges.append([Vector2i(3, 1), Vector2i(4, 1)])
	door_edges.append([Vector2i(4, 1), Vector2i(5, 1), false])
	wall_edges.append([Vector2i(5, 1), Vector2i(6, 1)])

	wall_edges.append([Vector2i(3, 4), Vector2i(4, 4)])
	door_edges.append([Vector2i(4, 4), Vector2i(5, 4), true])
	wall_edges.append([Vector2i(5, 4), Vector2i(6, 4)])

	# + 교차점 하나 (좌측 구획 내부)
	wall_edges.append([Vector2i(1, 1), Vector2i(2, 1)])
	wall_edges.append([Vector2i(2, 1), Vector2i(3, 1)])
	wall_edges.append([Vector2i(2, 0), Vector2i(2, 1)])

	var vertex_deg: Dictionary = {}
	_wall_block_edges.clear()
	var wall_idx := 0
	for we in wall_edges:
		var va: Vector2i = we[0]
		var vb: Vector2i = we[1]
		vertex_deg[va] = int(vertex_deg.get(va, 0)) + 1
		vertex_deg[vb] = int(vertex_deg.get(vb, 0)) + 1
		var cpair := _cells_separated_by_vertex_edge(va, vb)
		if cpair.size() == 2:
			_wall_block_edges[_probe_edge_key(cpair[0], cpair[1])] = true
		var pa := orig + Vector2(va) * cs
		var pb := orig + Vector2(vb) * cs
		var sp_w := Sprite2D.new()
		sp_w.name = "WallSeg_%d" % wall_idx
		wall_idx += 1
		sp_w.position = (pa + pb) * 0.5
		sp_w.rotation = (pb - pa).angle()
		sp_w.material = _wall_seg_mat
		sp_w.set_meta("piece_role", "wall_seg")
		sp_w.set_meta("span_px", cs)
		sp_w.set_meta("thick_px", cs * 0.31)
		_wall_layer.add_child(sp_w)

	var door_idx := 0
	for de in door_edges:
		var da: Vector2i = de[0]
		var db: Vector2i = de[1]
		var init_open := bool(de[2])
		vertex_deg[da] = int(vertex_deg.get(da, 0)) + 1
		vertex_deg[db] = int(vertex_deg.get(db, 0)) + 1
		var dpair := _cells_separated_by_vertex_edge(da, db)
		var dkey := _probe_edge_key(dpair[0], dpair[1]) if dpair.size() == 2 else ""
		var pa := orig + Vector2(da) * cs
		var pb := orig + Vector2(db) * cs
		var sp_d := Sprite2D.new()
		sp_d.name = "DoorSeg_%d" % door_idx
		door_idx += 1
		sp_d.position = (pa + pb) * 0.5
		sp_d.rotation = (pb - pa).angle()
		sp_d.set_meta("piece_role", "door_seg")
		sp_d.set_meta("span_px", cs * 1.02)
		sp_d.set_meta("thick_px", cs * 0.40)
		_door_layer.add_child(sp_d)
		_door_sprites.append({"sprite": sp_d, "open": init_open, "edge_mid": (pa + pb) * 0.5, "edge_key": dkey})

	# L / T / + 코너 접합 허브 배치 (격벽 끝단/교차 꼭짓점)
	var hub_idx := 0
	for vg_v in vertex_deg.keys():
		var vg: Vector2i = vg_v
		if int(vertex_deg[vg]) < 2:
			continue
		var sp_h := Sprite2D.new()
		sp_h.name = "WallHub_%d" % hub_idx
		hub_idx += 1
		sp_h.position = orig + Vector2(vg) * cs
		sp_h.material = _wall_hub_mat
		sp_h.z_index = 1
		sp_h.set_meta("piece_role", "wall_hub")
		sp_h.set_meta("hub_px", cs * 0.34)
		_wall_layer.add_child(sp_h)

	# 3) 절제된 근거리 Cosmoteer 화재 셰이더 FX (42px 타일 비례 30x30px)
	_fire_fx_mat = ShaderMaterial.new()
	_fire_fx_mat.shader = FireShader
	_fire_fx_mat.set_shader_parameter("fire_size", 0.58)
	_fire_fx_rect = ColorRect.new()
	_fire_fx_rect.size = Vector2(30.0, 30.0)
	_fire_fx_rect.position = fire_world_pos - _fire_fx_rect.size * 0.5
	_fire_fx_rect.material = _fire_fx_mat
	_fire_fx_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_fx_layer.add_child(_fire_fx_rect)

	# 4) 경량 2D 라이트 그리드 프로브 텍스처 (9x5 타일당 1텍셀, 빌리니어 보간)
	_light_grid_img = Image.create(DECK_COLS, DECK_ROWS, false, Image.FORMAT_RGB8)
	_light_grid_img.fill(Color(0.06, 0.10, 0.15))
	_light_grid_tex = ImageTexture.create_from_image(_light_grid_img)
	_update_light_grid_probes()

func _apply_selected_art_textures() -> void:
	var btex := BulkheadArt.get_bulkhead_textures(selected_bulkhead_id)
	var dtex := BulkheadArt.get_door_textures(selected_door_id)
	var seg_a: Texture2D = btex.get("seg_albedo")
	var hub_a: Texture2D = btex.get("hub_albedo")
	var d_closed_a: Texture2D = dtex.get("closed_albedo")
	var d_open_a: Texture2D = dtex.get("open_albedo")

	for ch in _wall_layer.get_children():
		if not (ch is Sprite2D):
			continue
		var sp := ch as Sprite2D
		if str(sp.get_meta("piece_role", "")) == "wall_hub":
			if hub_a != null:
				sp.texture = hub_a
				var hpx := float(sp.get_meta("hub_px", 14.0))
				var tsz := hub_a.get_size()
				sp.scale = Vector2(hpx / maxf(1.0, tsz.x), hpx / maxf(1.0, tsz.y))
		else:
			if seg_a != null:
				sp.texture = seg_a
				var span := float(sp.get_meta("span_px", 42.0))
				var thick := float(sp.get_meta("thick_px", 13.0))
				var tsz2 := seg_a.get_size()
				sp.scale = Vector2(span / maxf(1.0, tsz2.x), thick / maxf(1.0, tsz2.y))

	for ds in _door_sprites:
		var sp_d: Sprite2D = ds.sprite
		var is_o := bool(ds.open)
		var tex_d: Texture2D = d_open_a if is_o else d_closed_a
		if tex_d != null:
			sp_d.texture = tex_d
			var span_d := float(sp_d.get_meta("span_px", 42.8))
			var thick_d := float(sp_d.get_meta("thick_px", 16.8))
			var tsz_d := tex_d.get_size()
			sp_d.scale = Vector2(span_d / maxf(1.0, tsz_d.x), thick_d / maxf(1.0, tsz_d.y))
		sp_d.material = _door_open_mat if is_o else _door_closed_mat

	_sync_shader_uniforms()
	_update_info_labels()
	_update_info_labels()

static func _probe_edge_key(a: Vector2i, b: Vector2i) -> String:
	if a.x < b.x or (a.x == b.x and a.y <= b.y):
		return "%d,%d:%d,%d" % [a.x, a.y, b.x, b.y]
	return "%d,%d:%d,%d" % [b.x, b.y, a.x, a.y]

static func _cells_separated_by_vertex_edge(va: Vector2i, vb: Vector2i) -> Array[Vector2i]:
	if va.x == vb.x:
		var y0 := mini(va.y, vb.y)
		var c_l := Vector2i(va.x - 1, y0)
		var c_r := Vector2i(va.x, y0)
		if c_l.x >= 0 and c_r.x < DECK_COLS and y0 >= 0 and y0 < DECK_ROWS:
			return [c_l, c_r]
	elif va.y == vb.y:
		var x0 := mini(va.x, vb.x)
		var c_u := Vector2i(x0, va.y - 1)
		var c_d := Vector2i(x0, va.y)
		if c_u.y >= 0 and c_d.y < DECK_ROWS and x0 >= 0 and x0 < DECK_COLS:
			return [c_u, c_d]
	return []

func _probe_edge_transmittance(a: Vector2i, b: Vector2i) -> float:
	var k := _probe_edge_key(a, b)
	if _wall_block_edges.has(k):
		return 0.08 # 격벽은 인접 구획으로 빛 전파를 강하게 차폐
	for ds in _door_sprites:
		if str(ds.get("edge_key", "")) == k:
			return 0.62 if bool(ds.open) else 0.10 # 개방 도어는 부드럽게 통과, 밀폐 도어는 차폐
	return 0.56

func _world_to_deck_cell(wpos: Vector2) -> Vector2i:
	var cs := BalanceData.CELL
	var orig := Vector2(-float(DECK_COLS) * cs * 0.5, -float(DECK_ROWS) * cs * 0.5)
	var col := clampi(floori((wpos.x - orig.x) / cs), 0, DECK_COLS - 1)
	var row := clampi(floori((wpos.y - orig.y) / cs), 0, DECK_ROWS - 1)
	return Vector2i(col, row)

## 경량 2D 라이트 그리드 프로브(9x5 타일 BFS) 갱신: 격벽·밀폐 도어 차폐 반영 + 근거리 바운스 필 라이트
func _update_light_grid_probes() -> void:
	if _light_grid_img == null or _light_grid_tex == null:
		return
	var accum: Array[Color] = []
	accum.resize(DECK_COLS * DECK_ROWS)
	var base_amb := clampf(float(BulkheadArt.shader_params.ambient_light) * 0.14, 0.01, 0.10)
	for i in accum.size():
		accum[i] = Color(base_amb * 0.72, base_amb * 0.96, base_amb * 1.28)

	var sources: Array[Dictionary] = []
	if crew_light_enabled:
		var ci := float(BulkheadArt.shader_params.crew_light_intensity)
		var cw := float(BulkheadArt.shader_params.crew_light_warmth)
		var c_rgb := Color(0.32, 0.48, 0.54).lerp(Color(0.54, 0.44, 0.24), cw)
		sources.append({
			"cell": _world_to_deck_cell(crew_world_pos),
			"col": c_rgb * ci,
			"max_hops": 3,
		})
	if room_light_enabled:
		var ri := float(BulkheadArt.shader_params.room_light_intensity)
		sources.append({
			"cell": _world_to_deck_cell(room_world_pos),
			"col": Color(0.24, 0.46, 0.42) * ri,
			"max_hops": 2,
		})
	if fire_enabled:
		var fi := float(BulkheadArt.shader_params.fire_intensity)
		var fspd := float(BulkheadArt.shader_params.fire_flicker_speed)
		var flk := 1.0 + 0.14 * sin(sim_time * fspd)
		sources.append({
			"cell": _world_to_deck_cell(fire_world_pos),
			"col": Color(0.54, 0.24, 0.07) * fi * flk,
			"max_hops": 3,
		})
	if alarm_enabled:
		var ai := float(BulkheadArt.shader_params.alarm_intensity)
		var ahz := float(BulkheadArt.shader_params.alarm_pulse_hz)
		var pls := 0.35 + 0.65 * (0.5 + 0.5 * sin(sim_time * ahz * TAU))
		sources.append({
			"cell": _world_to_deck_cell(alarm_world_pos),
			"col": Color(0.52, 0.08, 0.10) * ai * pls,
			"max_hops": 3,
		})

	var dirs := [Vector2i.RIGHT, Vector2i.LEFT, Vector2i.DOWN, Vector2i.UP]
	for src in sources:
		var scell: Vector2i = src.cell
		var scol: Color = src.col
		var mh := int(src.max_hops)
		var best: Dictionary = {scell: 1.0}
		var q: Array[Array] = [[scell, 1.0, 0]]
		var head := 0
		while head < q.size():
			var cur_c: Vector2i = q[head][0]
			var cur_w: float = float(q[head][1])
			var cur_h: int = int(q[head][2])
			head += 1
			if cur_h >= mh or cur_w < 0.05:
				continue
			for d in dirs:
				var nb: Vector2i = cur_c + (d as Vector2i)
				if nb.x < 0 or nb.x >= DECK_COLS or nb.y < 0 or nb.y >= DECK_ROWS:
					continue
				var nw := cur_w * _probe_edge_transmittance(cur_c, nb)
				if nw > float(best.get(nb, 0.0)) + 0.01:
					best[nb] = nw
					q.append([nb, nw, cur_h + 1])
		for cv in best.keys():
			var cpos: Vector2i = cv
			var wgt := float(best[cv])
			var idx := cpos.y * DECK_COLS + cpos.x
			accum[idx] += scol * wgt

	for r in DECK_ROWS:
		for c in DECK_COLS:
			var col := accum[r * DECK_COLS + c]
			_light_grid_img.set_pixel(c, r, Color(clampf(col.r, 0.0, 1.0), clampf(col.g, 0.0, 1.0), clampf(col.b, 0.0, 1.0)))
	_light_grid_tex.update(_light_grid_img)

func _sync_shader_uniforms() -> void:
	_update_light_grid_probes()
	var cs := BalanceData.CELL
	var d_size := Vector2(float(DECK_COLS) * cs, float(DECK_ROWS) * cs)
	var d_orig := -d_size * 0.5
	var btex := BulkheadArt.get_bulkhead_textures(selected_bulkhead_id)
	var dtex := BulkheadArt.get_door_textures(selected_door_id)
	BulkheadArt.apply_params_to_material(_wall_seg_mat, btex.get("seg_normal"), fire_enabled, fire_world_pos, alarm_enabled, alarm_world_pos, sim_time, show_normal_debug, _light_grid_tex, d_orig, d_size, crew_light_enabled, crew_world_pos, room_light_enabled, room_world_pos)
	BulkheadArt.apply_params_to_material(_wall_hub_mat, btex.get("hub_normal"), fire_enabled, fire_world_pos, alarm_enabled, alarm_world_pos, sim_time, show_normal_debug, _light_grid_tex, d_orig, d_size, crew_light_enabled, crew_world_pos, room_light_enabled, room_world_pos)
	BulkheadArt.apply_params_to_material(_door_closed_mat, dtex.get("closed_normal"), fire_enabled, fire_world_pos, alarm_enabled, alarm_world_pos, sim_time, show_normal_debug, _light_grid_tex, d_orig, d_size, crew_light_enabled, crew_world_pos, room_light_enabled, room_world_pos)
	BulkheadArt.apply_params_to_material(_door_open_mat, dtex.get("open_normal"), fire_enabled, fire_world_pos, alarm_enabled, alarm_world_pos, sim_time, show_normal_debug, _light_grid_tex, d_orig, d_size, crew_light_enabled, crew_world_pos, room_light_enabled, room_world_pos)
	for fm in _floor_materials:
		BulkheadArt.apply_params_to_material(fm, _floor_normal_tex, fire_enabled, fire_world_pos, alarm_enabled, alarm_world_pos, sim_time, show_normal_debug, _light_grid_tex, d_orig, d_size, crew_light_enabled, crew_world_pos, room_light_enabled, room_world_pos)
		fm.set_shader_parameter("bump_strength", float(BulkheadArt.shader_params.bump_strength) * 0.42)
	if _fire_fx_rect != null:
		_fire_fx_rect.visible = fire_enabled and not show_normal_debug
		_fire_fx_rect.position = fire_world_pos - _fire_fx_rect.size * 0.5
		_fire_fx_mat.set_shader_parameter("fire_size", clampf(float(BulkheadArt.shader_params.fire_intensity) * 0.55, 0.22, 0.78))

func select_bulkhead(bid: String) -> void:
	if BulkheadArt.get_bulkhead_meta(bid).is_empty():
		return
	selected_bulkhead_id = bid
	BulkheadArt.set_active_styles(selected_bulkhead_id, selected_door_id, false)
	_apply_selected_art_textures()
	_refresh_gallery()

func select_door(did: String) -> void:
	if BulkheadArt.get_door_meta(did).is_empty():
		return
	selected_door_id = did
	BulkheadArt.set_active_styles(selected_bulkhead_id, selected_door_id, false)
	_apply_selected_art_textures()
	_refresh_gallery()

func set_doors_open(is_open: bool) -> void:
	doors_open = is_open
	for ds in _door_sprites:
		ds.open = is_open
	_apply_selected_art_textures()
	_sync_button_labels()

func set_shader_param(key: String, val: float) -> void:
	if not BulkheadArt.shader_params.has(key):
		return
	BulkheadArt.shader_params[key] = val
	_sync_sliders()
	_sync_shader_uniforms()
	_update_info_labels()
	_update_info_labels()

func cycle_debug_view() -> void:
	if not show_probe_debug and not show_normal_debug:
		show_probe_debug = true
		show_normal_debug = false
	elif show_probe_debug:
		show_probe_debug = false
		show_normal_debug = true
	else:
		show_probe_debug = false
		show_normal_debug = false
	_sync_button_labels()
	_sync_shader_uniforms()
	_update_info_labels()

func cycle_place_light_mode() -> void:
	var order := ["crew", "fire", "alarm", "room"]
	var idx := order.find(place_light_mode)
	place_light_mode = order[(idx + 1) % order.size()]
	_sync_button_labels()

func cycle_lighting_preset() -> void:
	lighting_preset_idx = (lighting_preset_idx + 1) % LIGHTING_PRESETS.size()
	apply_lighting_preset(str(LIGHTING_PRESETS[lighting_preset_idx].id))

func apply_lighting_preset(preset_id: String) -> bool:
	for idx in LIGHTING_PRESETS.size():
		var pr: Dictionary = LIGHTING_PRESETS[idx]
		if str(pr.id) == preset_id:
			lighting_preset_idx = idx
			crew_light_enabled = bool(pr.crew_on)
			room_light_enabled = bool(pr.room_on)
			fire_enabled = bool(pr.fire_on)
			alarm_enabled = bool(pr.alarm_on)
			var pdict: Dictionary = pr.params
			for k in pdict.keys():
				if BulkheadArt.shader_params.has(k):
					BulkheadArt.shader_params[k] = float(pdict[k])
			_sync_sliders()
			_sync_button_labels()
			_sync_shader_uniforms()
			_update_info_labels()
			return true
	return false

func reset_default_shader_params() -> void:
	BulkheadArt.shader_params = {
		"bump_strength": 1.10,
		"probe_strength": 0.72,
		"ambient_light": 0.38,
		"key_light_intensity": 0.42,
		"spec_intensity": 0.48,
		"crew_light_intensity": 0.72,
		"crew_light_radius": 88.0,
		"crew_light_warmth": 0.30,
		"room_light_intensity": 0.55,
		"room_light_radius": 88.0,
		"fire_intensity": 0.72,
		"fire_radius": 96.0,
		"fire_flicker_speed": 6.5,
		"alarm_intensity": 0.78,
		"alarm_radius": 105.0,
		"alarm_pulse_hz": 1.10,
	}
	lighting_preset_idx = 0
	crew_light_enabled = true
	room_light_enabled = true
	fire_enabled = true
	alarm_enabled = true
	show_probe_debug = false
	show_normal_debug = false
	crew_world_pos = Vector2(0.0, 0.0)
	room_world_pos = Vector2(-126.0, -42.0)
	fire_world_pos = Vector2(-105.0, -21.0)
	alarm_world_pos = Vector2(105.0, -21.0)
	_sync_sliders()
	_sync_button_labels()
	_sync_shader_uniforms()
	_update_info_labels()

func apply_selection_globally() -> void:
	BulkheadArt.set_active_styles(selected_bulkhead_id, selected_door_id, true)
	if _apply_btn != null:
		_apply_btn.text = "전역 적용 완료 (%s/%s)" % [selected_bulkhead_id, selected_door_id]
	_update_info_labels()

func cycle_zoom_preset() -> void:
	zoom_preset_idx = (zoom_preset_idx + 1) % ZOOM_PRESETS.size()
	set_preview_zoom(float(ZOOM_PRESETS[zoom_preset_idx]))

func set_preview_zoom(z: float) -> void:
	if _camera != null:
		_camera.zoom = Vector2.ONE * clampf(z, 0.6, 4.0)
	_sync_button_labels()
	_update_info_labels()

func _refresh_gallery() -> void:
	if _gallery_grid == null:
		return
	for ch in _gallery_grid.get_children():
		ch.queue_free()
	_style_buttons.clear()

	if _tab_bulkhead_btn != null:
		var is_b := (browsing_tab == "bulkhead")
		_tab_bulkhead_btn.text = "격벽 %d종 (%s)" % [BulkheadArt.get_bulkheads().size(), selected_bulkhead_id]
		_tab_bulkhead_btn.add_theme_stylebox_override("normal", _make_style(
			Color(0.10, 0.32, 0.30, 0.96) if is_b else Color(0.06, 0.11, 0.19, 0.92),
			GOLD if is_b else EDGE, 8, 5))
	if _tab_door_btn != null:
		var is_d := (browsing_tab == "door")
		_tab_door_btn.text = "도어 %d종 (%s)" % [BulkheadArt.get_doors().size(), selected_door_id]
		_tab_door_btn.add_theme_stylebox_override("normal", _make_style(
			Color(0.10, 0.32, 0.30, 0.96) if is_d else Color(0.06, 0.11, 0.19, 0.92),
			CYAN if is_d else EDGE, 8, 5))

	var items: Array[Dictionary] = BulkheadArt.get_bulkheads() if browsing_tab == "bulkhead" else BulkheadArt.get_doors()
	var active_id := selected_bulkhead_id if browsing_tab == "bulkhead" else selected_door_id
	for it in items:
		var sid := str(it.get("id", ""))
		var sname := str(it.get("name", sid))
		var stier := str(it.get("tier", ""))
		var is_sel := (sid == active_id)
		var btn := _make_btn("%s · %s [%s]" % [sid, sname, stier], func() -> void:
			if browsing_tab == "bulkhead":
				select_bulkhead(sid)
			else:
				select_door(sid), is_sel, 44.0)
		btn.alignment = HORIZONTAL_ALIGNMENT_LEFT
		var thumb: Texture2D = null
		if browsing_tab == "bulkhead":
			thumb = BulkheadArt.get_bulkhead_textures(sid).get("seg_albedo")
		else:
			thumb = BulkheadArt.get_door_textures(sid).get("closed_albedo")
		if thumb != null:
			btn.icon = thumb
			btn.expand_icon = true
		btn.add_theme_stylebox_override("normal", _make_style(
			Color(0.11, 0.30, 0.38, 0.96) if is_sel else Color(0.06, 0.11, 0.18, 0.92),
			(GOLD if browsing_tab == "bulkhead" else CYAN) if is_sel else EDGE, 8, 5))
		btn.add_theme_color_override("font_color", WHITE if is_sel else SOFT)
		_gallery_grid.add_child(btn)
		_style_buttons[sid] = btn
	_update_info_labels()

func _sync_sliders() -> void:
	_syncing_sliders = true
	for sp: Array in SLIDER_SPECS:
		var key := str(sp[0])
		var v := float(BulkheadArt.shader_params.get(key, 1.0))
		if sliders.has(key):
			(sliders[key] as HSlider).value = v
		if slider_labels.has(key):
			(slider_labels[key] as Label).text = str(sp[5]) % v
	_syncing_sliders = false

func _on_slider_changed(val: float, key: String, fmt: String) -> void:
	if _syncing_sliders:
		return
	BulkheadArt.shader_params[key] = val
	if slider_labels.has(key):
		(slider_labels[key] as Label).text = fmt % val
	_sync_shader_uniforms()
	_update_info_labels()

func _sync_button_labels() -> void:
	if _crew_light_btn != null:
		_crew_light_btn.text = "크루 광원: ON" if crew_light_enabled else "크루 광원: OFF"
	if _room_light_btn != null:
		_room_light_btn.text = "시설 광원: ON" if room_light_enabled else "시설 광원: OFF"
	if _door_toggle_btn != null:
		_door_toggle_btn.text = "도어: 전체개방" if doors_open else "도어: 혼합/밀폐"
	if _fire_toggle_btn != null:
		_fire_toggle_btn.text = "화재 조명: ON" if fire_enabled else "화재 조명: OFF"
	if _alarm_toggle_btn != null:
		_alarm_toggle_btn.text = "붉은 경고등: ON" if alarm_enabled else "붉은 경고등: OFF"
	if _preset_btn != null:
		var plbl := str(LIGHTING_PRESETS[clampi(lighting_preset_idx, 0, LIGHTING_PRESETS.size() - 1)].label)
		_preset_btn.text = "프리셋: %s" % plbl
	if _normal_debug_btn != null:
		_normal_debug_btn.text = "뷰: 범프맵" if show_normal_debug else ("뷰: 프로브 그리드" if show_probe_debug else "뷰: 일반 라이트")
	if _zoom_btn != null and _camera != null:
		var zv := _camera.zoom.x
		_zoom_btn.text = ("배율: 1:1 (42px)" if is_equal_approx(zv, 1.0) else "배율: %.1fx" % zv)
	if _place_mode_btn != null:
		var pko := {"crew": "크루", "fire": "화재", "alarm": "경고등", "room": "시설광"}
		_place_mode_btn.text = "클릭 이동: %s" % str(pko.get(place_light_mode, "크루"))

func _update_info_labels() -> void:
	var bm := BulkheadArt.get_bulkhead_meta(selected_bulkhead_id)
	var dm := BulkheadArt.get_door_meta(selected_door_id)
	var zv := _camera.zoom.x if _camera != null else 2.2
	if _telemetry_label != null:
		_telemetry_label.text = "격벽 %s · 도어 %s | 1칸=42px (%.1fx) | 범프 %.2f" % [
			selected_bulkhead_id, selected_door_id, zv, float(BulkheadArt.shader_params.bump_strength)
		]
	if _summary_label != null:
		_summary_label.text = "라이트 그리드 프로브(9×5 격벽 차폐) + 절제된 근거리 포인트 라이트 · 빌드모드 42px 규격"
	if _selected_info_label != null:
		_selected_info_label.text = "[격벽 %s] %s — %s\n[도어 %s] %s — %s" % [
			selected_bulkhead_id, str(bm.get("name", "")), str(bm.get("desc", "")),
			selected_door_id, str(dm.get("name", "")), str(dm.get("desc", "")),
		]

func _on_viewport_gui_input(event: InputEvent) -> void:
	if _camera == null or _vp_container == null:
		return
	var clicked := false
	var is_right := false
	var local_p := Vector2.ZERO
	if event is InputEventMouseButton and event.pressed:
		if event.device == -1:
			return
		if event.button_index == MOUSE_BUTTON_LEFT:
			clicked = true
			local_p = event.position
		elif event.button_index == MOUSE_BUTTON_RIGHT:
			clicked = true
			is_right = true
			local_p = event.position
	elif event is InputEventScreenTouch and event.pressed:
		clicked = true
		local_p = event.position
	if not clicked:
		return
	var vpsz := _vp_container.size
	var world_p := (local_p - vpsz * 0.5) / maxf(0.1, _camera.zoom.x) + _camera.position
	# 먼저 클릭 지점이 도어 근처(18px 이내)면 해당 도어 개별 개폐 토글!
	if not is_right:
		for ds in _door_sprites:
			if (ds.edge_mid as Vector2).distance_to(world_p) <= 18.0:
				ds.open = not bool(ds.open)
				_apply_selected_art_textures()
				return
	if is_right or place_light_mode == "alarm":
		alarm_world_pos = world_p
	elif place_light_mode == "crew":
		crew_world_pos = world_p
	elif place_light_mode == "room":
		room_world_pos = world_p
	else:
		fire_world_pos = world_p
	_sync_shader_uniforms()
	_update_info_labels()

func _sync_responsive_layout() -> void:
	if _main_panel == null or get_viewport() == null:
		return
	var vp := get_viewport().get_visible_rect().size
	var narrow := vp.x < 960.0 or ModeSwitcherScript.is_portrait_mode
	var ultra_narrow := vp.x < 640.0
	_main_panel.anchor_left = 0.0
	_main_panel.anchor_right = 1.0
	_main_panel.anchor_top = 0.0
	_main_panel.anchor_bottom = 1.0
	_main_panel.offset_left = 10.0
	_main_panel.offset_right = -10.0
	_main_panel.offset_top = 10.0
	_main_panel.offset_bottom = -102.0

	if _q_combat_btn != null:
		_q_combat_btn.visible = not narrow

	if narrow:
		_header_box.vertical = true
		_telemetry_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_LEFT
		_body_split.vertical = true
		_left_panel.custom_minimum_size = Vector2.ZERO
		_left_panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		_left_panel.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		_gallery_scroll.custom_minimum_size = Vector2(0, clampf(vp.y * 0.14, 126.0, 176.0))
		_gallery_grid.columns = 2
		_controls_grid.columns = 2 if ultra_narrow else 4
		_sliders_grid.columns = 1 if vp.x < 700.0 else 2
		_sliders_scroll.custom_minimum_size = Vector2(0, clampf(vp.y * 0.14, 118.0, 168.0))
		_vp_frame.custom_minimum_size = Vector2(0, clampf(vp.y * 0.22, 168.0, 260.0))
	else:
		_header_box.vertical = false
		_telemetry_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		_body_split.vertical = false
		_left_panel.custom_minimum_size = Vector2(clampf(vp.x * 0.28, 326.0, 380.0), 0)
		_left_panel.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
		_left_panel.size_flags_vertical = Control.SIZE_EXPAND_FILL
		_gallery_scroll.custom_minimum_size = Vector2.ZERO
		_gallery_grid.columns = 1
		_controls_grid.columns = 4
		_sliders_grid.columns = 2
		_sliders_scroll.custom_minimum_size = Vector2(0, 124.0)
		_vp_frame.custom_minimum_size = Vector2(0, 210.0)

	if _quick_dock != null:
		var ms_reserved := 266.0 if ultra_narrow else 318.0
		var dock_w := minf(480.0, maxf(236.0, vp.x - ms_reserved - 18.0))
		_quick_dock.anchor_left = 0.0
		_quick_dock.anchor_right = 0.0
		_quick_dock.anchor_top = 1.0
		_quick_dock.anchor_bottom = 1.0
		_quick_dock.offset_left = 10.0
		_quick_dock.offset_right = 10.0 + dock_w
		_quick_dock.offset_top = -94.0
		_quick_dock.offset_bottom = -10.0

func step_preview(dt: float) -> void:
	sim_time += dt
	_sync_shader_uniforms()
	_sync_button_labels()
	_update_info_labels()
	if _fg_overlay != null:
		_fg_overlay.queue_redraw()
	if _bg_overlay != null:
		_bg_overlay.queue_redraw()

func _process(delta: float) -> void:
	step_preview(delta)
