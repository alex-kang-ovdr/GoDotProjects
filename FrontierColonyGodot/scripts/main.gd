extends Control

const AUTO_SAVE := "user://frontier_colony_save.json"
const RWORLD_AUTO_SAVE := "user://rworld_colony_save.json"
const PAPER := Color("#e9e0ce")
const MUTED := Color("#a9b5a7")
const ACCENT := Color("#e5b773")
const GREEN := Color("#a4c4a8")
const ALERT := Color("#f19480")
const PANELS := ["목표", "주민", "작업", "연구", "설비", "의료", "일정", "제작", "교역", "기록"]
const RESOURCES := ["wood", "steel", "rawfood", "meals", "medicine", "silver"]
const TERRAIN_NAMES := {"grass": "초지", "soil": "흙", "stone": "암반", "water": "물"}
const FEATURE_NAMES := {"tree": "나무", "berry": "열매", "ore": "광맥"}

var runtime: Node
var engine_mode := "web_v4"
var board: ColonyBoard
var state: Dictionary = {}
var summary: Dictionary = {}
var catalog: Dictionary = {}
var objectives: Array = []
var mood_factors: Dictionary = {}
var selected: Array = []
var selected_cell := Vector2i(-1, -1)
var selected_animal_id := ""
var build_rotation := 0
var tool := "select"
var speed := 0
var previous_speed := 1
var auto_pause := true
var tick_pending := false
var tick_budget := 0.0
var save_clock := 0.0
var auto_save_enabled := false
var interface_key := ""
var board_hint: Label
var clock_label: Label
var status_label: Label
var event_label: Label
var resources: Dictionary = {}
var resident_buttons: Dictionary = {}
var resident_bar: HBoxContainer
var tabs: TabBar
var scroll: ScrollContainer
var panel_body: VBoxContainer
var tool_picker: OptionButton
var tool_ids: Array = []
var speed_buttons: Dictionary = {}
var live_labels: Array = []
var signal_meter: ProgressBar
var file_dialog: FileDialog
var settlement_menu: MenuButton
var engine_button: Button
var rotate_button: Button
var world_button: Button
var active_letter_dialog: AcceptDialog
var rworld_audio: RWorldAudio


func _ready() -> void:
	rworld_audio = RWorldAudio.new()
	add_child(rworld_audio)
	_create_interface()
	var use_rworld := "--rworld" in OS.get_cmdline_user_args()
	_attach_runtime("rworld" if use_rworld else "web_v4", false)
	var save_file := _active_save_path()
	if FileAccess.file_exists(save_file) and not "--fresh" in OS.get_cmdline_user_args():
		runtime.request("load", {"path": save_file})
	else:
		_start("standard")


func _active_save_path() -> String:
	return RWORLD_AUTO_SAVE if engine_mode == "rworld" else AUTO_SAVE


func _attach_runtime(mode: String, start_fresh: bool = true) -> void:
	_set_speed(0)
	tick_pending = false
	if runtime != null:
		runtime.queue_free()
		remove_child(runtime)
		runtime = null
	engine_mode = mode
	state.clear()
	summary.clear()
	catalog.clear()
	selected.clear()
	selected_cell = Vector2i(-1, -1)
	selected_animal_id = ""
	interface_key = ""
	if board != null:
		board.world_map_open = false
	if world_button != null:
		world_button.set_pressed_no_signal(false)
		world_button.text = "월드맵"
	runtime = RWorldRuntime.new() if mode == "rworld" else ColonyRuntime.new()
	runtime.snapshot_received.connect(_on_snapshot)
	runtime.command_finished.connect(_on_result)
	runtime.failed.connect(_on_failure)
	add_child(runtime)
	var popup := settlement_menu.get_popup()
	if popup.get_item_count() > 7:
		popup.set_item_text(7, "엔진 전환: 웹 v4 호환" if mode == "rworld" else "엔진 전환: R_world 네이티브")
	if engine_button != null:
		engine_button.text = "R_world" if mode == "rworld" else "웹 v4"
		engine_button.set_pressed_no_signal(mode == "rworld")
	if start_fresh:
		_start("standard")


func _process(delta: float) -> void:
	if state.is_empty() or speed == 0 or state.get("gameOver", false):
		return
	tick_budget = minf(tick_budget + delta, 0.5)
	if not tick_pending and tick_budget >= 0.1:
		tick_pending = true
		runtime.request("tick", {"seconds": tick_budget * speed})
		tick_budget = 0
	if auto_save_enabled:
		save_clock += delta
		if save_clock >= 20.0:
			save_clock = 0
			runtime.request("save", {"path": _active_save_path(), "quiet": true})


func _create_interface() -> void:
	theme = _make_theme()
	var background := ColorRect.new()
	background.color = Color("#151e1b")
	background.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(background)
	var margin := MarginContainer.new()
	margin.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	for side in ["left", "right", "top", "bottom"]:
		margin.add_theme_constant_override("margin_" + side, 20)
	add_child(margin)
	var layout := VBoxContainer.new()
	layout.add_theme_constant_override("separation", 12)
	margin.add_child(layout)

	var header := _row(layout, 20)
	var identity := VBoxContainer.new()
	identity.custom_minimum_size.x = 202
	header.add_child(identity)
	_text(identity, "변방의 기록", 32, PAPER)
	clock_label = _text(identity, "정착지를 불러오는 중", 13, MUTED)
	var stock := _row(header, 12)
	stock.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	stock.alignment = BoxContainer.ALIGNMENT_CENTER
	for id in RESOURCES:
		var box := VBoxContainer.new()
		box.custom_minimum_size.x = 58
		stock.add_child(box)
		var name_label := _text(box, "", 13, MUTED)
		var value_label := _text(box, "—", 23, PAPER)
		name_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		value_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		resources[id] = [name_label, value_label]
	var time_controls := _row(header, 6)
	time_controls.alignment = BoxContainer.ALIGNMENT_END
	for value in [0, 1, 3, 6]:
		var btn := _button(time_controls, "정지" if value == 0 else "%d×" % value, _set_speed.bind(value))
		btn.toggle_mode = true
		speed_buttons[value] = btn
	engine_button = _button(time_controls, "웹 v4", func() -> void: _attach_runtime("web_v4" if engine_mode == "rworld" else "rworld", true))
	engine_button.toggle_mode = true
	engine_button.tooltip_text = "R_world 네이티브 엔진과 웹 v4 호환 엔진을 전환합니다."
	settlement_menu = MenuButton.new()
	settlement_menu.text = "정착지"
	time_controls.add_child(settlement_menu)
	var menu_popup := settlement_menu.get_popup()
	for item in ["저장", "마지막 저장 불러오기", "JSON 가져오기", "JSON 내보내기", "새 정착지", "조작 안내"]:
		menu_popup.add_item(item)
	menu_popup.add_check_item("위기 시 자동 정지", 6)
	menu_popup.set_item_checked(6, auto_pause)
	menu_popup.add_item("엔진 전환: R_world 네이티브", 7)
	menu_popup.add_item("습격 테스트 (R_world)", 8)
	menu_popup.add_item("상단 호출 (R_world)", 9)
	menu_popup.add_item("화재 테스트 (R_world)", 10)
	menu_popup.add_item("사운드 켜기/끄기", 11)
	menu_popup.add_item("날씨 전환: 비/맑음 (R_world)", 12)
	menu_popup.add_item("독감(Flu) 테스트 (R_world)", 13)
	menu_popup.add_item("메카노이드 습격 (R_world)", 14)
	menu_popup.add_item("박격포 포격 (R_world)", 15)
	menu_popup.add_item("포로 생포 (R_world)", 16)
	menu_popup.add_item("바이옴: 사막(Desert) 생성", 17)
	menu_popup.add_item("바이옴: 빙상(IceSheet) 생성", 18)
	menu_popup.add_item("바이옴: 온대림(Temperate) 생성", 19)
	menu_popup.add_item("야간/주간 조명 전환 (22시/12시)", 20)
	menu_popup.add_item("탈출 우주선 조립 (R_world)", 21)
	menu_popup.add_item("호화 실내 단장 · 미관 버프 (R_world)", 22)
	menu_popup.add_item("고대 위험 유적 개봉! (R_world)", 23)
	menu_popup.add_item("해병대 강화복·전자기소총 무장 (R_world)", 24)
	menu_popup.add_item("지열 발전기 가동 +3600W (R_world)", 25)
	menu_popup.add_item("수경재배·태양등 온실 완공 (R_world)", 26)
	menu_popup.add_item("지하 곤충 군락 침입! (R_world)", 27)
	menu_popup.add_item("정착민 결혼식 개최 ♥ (R_world)", 28)
	menu_popup.add_item("궤도 무역선 호출 & 드랍포드 보급 (R_world)", 29)
	menu_popup.add_item("화학연료 수송 포드 발사! (R_world)", 30)
	menu_popup.add_item("추락한 정신파 함선 이벤트! (R_world)", 31)
	menu_popup.add_item("맥주 양조장·기념비 & 건배 연회 (R_world)", 32)
	menu_popup.add_item("심층 스캐너·시추기 & 광맥 오버레이 (R_world)", 33)
	menu_popup.add_item("풍력 발전기 & 개기 일식 전환 (R_world)", 34)
	menu_popup.add_item("오토캐논·우라늄 슬러그 중포탑 방어선 (R_world)", 35)
	menu_popup.add_item("희귀 영물 트럼보 출현! ★ (R_world)", 36)
	menu_popup.add_item("폭탄사슴 화학연료 착유 & 소방 거품기 (R_world)", 37)
	menu_popup.add_item("독성 낙진(Toxic Fallout) 전환 (R_world)", 38)
	menu_popup.add_item("에너지 방어막 벨트 & 첨단 조립실 (R_world)", 39)
	menu_popup.add_item("구원 포드 난민 추락 & 긴급 구조 (R_world)", 40)
	menu_popup.add_item("메카노이드 전초기지 강하! (R_world)", 41)
	menu_popup.add_item("궤도 파워빔 초토화 타격! ★ (R_world)", 42)
	menu_popup.add_item("바이오연료 정제 & 화학연료 발전소 (R_world)", 43)
	menu_popup.add_item("극심 폭염(HeatWave) & 수동 냉각기 (R_world)", 44)
	menu_popup.add_item("강물 수차 발전기 & 목재 교량 +2200W (R_world)", 45)
	menu_popup.add_item("해적 박격포 공성진 & 대포병 포격! (R_world)", 46)
	menu_popup.add_item("부활·치유 메카 혈청 & 루시페륨 보급 (R_world)", 47)
	menu_popup.add_item("식인 워그·회색불곰 무리 습격! (R_world)", 48)
	menu_popup.add_item("터마이트 파쇄기 & 폭파공병 돌파 습격! (R_world)", 49)
	menu_popup.add_item("둠스데이·3연장 로켓 & 궤도 집중폭격! (R_world)", 50)
	menu_popup.add_item("배니오메트릭 영구발전 & 정신 파동기 (R_world)", 51)
	menu_popup.add_item("건조 뇌우 & 화염 폭풍 연속 낙뢰! ⚡ (R_world)", 52)
	menu_popup.add_item("중앙 드랍포드 강하 급습 & 스웜 로켓 포탑! (R_world)", 53)
	menu_popup.add_item("EMP·소이 박격포탄 & 메카노이드 기절! (R_world)", 54)
	menu_popup.add_item("고대 신경 훈련기 & 전설 창작 영감 ★ (R_world)", 55)
	menu_popup.add_item("화산 겨울(Volcanic Winter) & 알파 비버 무리 (R_world)", 56)
	menu_popup.add_item("연막 벨트(Smokepop) & 전설 장검·철퇴 돌격대! (R_world)", 57)
	menu_popup.add_item("IED 지뢰밭 4종 & 반물질 탄두(Antigrain) 대폭발! (R_world)", 58)
	menu_popup.add_item("전투 불곰·워그 조련 & 머팔로 유랑 상단 방문! (R_world)", 59)
	menu_popup.add_item("밤하늘 극광(Aurora) & 정신 드론·은박 투구! (R_world)", 60)
	menu_popup.add_item("장거리 광물 스캐너(700W) & 월드 황금광맥 원정! (R_world)", 61)
	menu_popup.add_item("화학 약물 연구실 & 고주스·웨이크업·페녹시실린! (R_world)", 62)
	menu_popup.add_item("소방 거품 배낭 vs 인페르노 화염 센티피드 습격! (R_world)", 63)
	menu_popup.add_item("외지인 동맹 군사 지원 강하 특공대(4명) 호출! (R_world)", 64)
	menu_popup.add_item("거대 순은·우라늄 운석 & 우주선 잔해 낙하·채굴! (R_world)", 65)
	menu_popup.add_item("영양 죽 배급기(300W) & 무균 영양 죽 자동 급식! (R_world)", 66)
	menu_popup.add_item("6총신 미니건 탄막 & 초장거리 저격소총 무장! (R_world)", 67)
	menu_popup.add_item("고엽·독성 함선(Defoliator) 추락 & 중형 블래스터 포탑! (R_world)", 68)
	menu_popup.add_item("무균 타일 병원·생체신호 모니터(80W) & 첨단 의약품! (R_world)", 69)
	menu_popup.add_item("석재 가공대 & 510 HP 화강암 불연 방벽 요새화! (R_world)", 70)
	menu_popup.add_item("연쇄 산탄총·화염병·중형 기관단총 CQB 근접화력 분대! (R_world)", 71)
	menu_popup.add_item("거친 부족민 대규모 인해전술 습격(7명)! (R_world)", 72)
	menu_popup.add_separator()
	menu_popup.add_item("REA GPU 셰이더: 오로라 SkyColorSet + 수면 리플 시연", 73)
	menu_popup.add_item("REA GPU 셰이더: 헥스 에너지 쉴드 + 궤도 파워빔 시연", 74)
	menu_popup.add_item("REA GPU 셰이더: 가산 화염 굴절 + 열파 아지랑이 + Fleck 시연", 75)
	menu_popup.add_item("REA GPU 셰이더: 태양풍 EMP 간섭 + 역공학 인스펙터", 76)
	menu_popup.add_item("REA GPU 셰이더: 폭풍우·안개·회전가스 셰이더 시연", 77)
	menu_popup.add_item("REA GPU 셰이더: 정신파·원자로 공명파 + 황혼 태양광", 78)
	menu_popup.add_item("REA 역공학 최종 완료: 8종 GPU 셰이더 & CIL 패리티 감사", 79)
	menu_popup.add_separator()
	menu_popup.add_item("원작 MapGenerator: 온대림 산악·강·동굴 배경 생성", 80)
	menu_popup.add_item("원작 MapGenerator: 사막 협곡·선인장·유적 배경 생성", 81)
	menu_popup.add_item("원작 MapGenerator: 아한대림 침엽수·늪지 배경 생성", 82)
	menu_popup.add_item("원작 MapGenerator: 열대우림 산악 + 고도·비옥도 노이즈 오버레이", 83)
	menu_popup.id_pressed.connect(_menu_action)
	_set_speed(0)

	var content := _row(layout, 12)
	content.size_flags_vertical = Control.SIZE_EXPAND_FILL
	var map_column := VBoxContainer.new()
	map_column.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	map_column.add_theme_constant_override("separation", 8)
	content.add_child(map_column)
	var toolbar := _row(map_column, 6)
	tool_picker = OptionButton.new()
	tool_picker.custom_minimum_size.x = 178
	toolbar.add_child(tool_picker)
	tool_picker.item_selected.connect(func(index: int) -> void: _set_tool(tool_ids[index]))
	_button(toolbar, "중심", func() -> void: board.center_colony())
	_button(toolbar, "−", func() -> void: board.zoom_by(0.85))
	_button(toolbar, "+", func() -> void: board.zoom_by(1.18))
	_button(toolbar, "격자", _toggle_grid)
	_button(toolbar, "온도", _overlay.bind("temperature"))
	_button(toolbar, "전력", _overlay.bind("power"))
	_button(toolbar, "미관", _overlay.bind("beauty"))
	_button(toolbar, "광맥", _overlay.bind("deep_ore"))
	rotate_button = _button(toolbar, "회전 0°", _cycle_rotation)
	rotate_button.tooltip_text = "R_world 건물 배치 방향을 90° 회전합니다."
	world_button = _button(toolbar, "월드맵", _toggle_world_map)
	world_button.toggle_mode = true
	world_button.tooltip_text = "행성 월드맵과 다중 바이옴·상단 경로를 확인합니다."
	var space := Control.new()
	space.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	toolbar.add_child(space)
	_button(toolbar, "전원 선택", _select_all)
	_button(toolbar, "징집 전환", _draft)
	_button(toolbar, "사수", _hold)
	board = ColonyBoard.new()
	board.clip_contents = true
	board.size_flags_vertical = Control.SIZE_EXPAND_FILL
	board.tile_clicked.connect(_map_click)
	board.zone_dragged.connect(_zone)
	board.letter_clicked.connect(_on_letter_clicked)
	board.world_node_clicked.connect(_on_world_node_clicked)
	map_column.add_child(board)
	var caption := _row(map_column)
	board_hint = _text(caption, "선택 · 휠 확대 · 가운데 버튼 지도 이동", 14, MUTED)
	board_hint.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	event_label = _text(caption, "", 14, ACCENT)
	resident_bar = _row(map_column, 8)

	var frame := PanelContainer.new()
	frame.custom_minimum_size.x = 364
	content.add_child(frame)
	var sidebar := VBoxContainer.new()
	sidebar.add_theme_constant_override("separation", 8)
	frame.add_child(sidebar)
	tabs = TabBar.new()
	tabs.clip_tabs = true
	tabs.drag_to_rearrange_enabled = false
	tabs.add_theme_font_size_override("font_size", 13)
	for panel in PANELS:
		tabs.add_tab(panel)
	sidebar.add_child(tabs)
	tabs.tab_changed.connect(func(_index: int) -> void: _refresh_panel(true))
	scroll = ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	sidebar.add_child(scroll)
	panel_body = VBoxContainer.new()
	panel_body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	panel_body.add_theme_constant_override("separation", 9)
	scroll.add_child(panel_body)
	status_label = _text(layout, "시뮬레이션을 시작하는 중…", 14, MUTED)
	file_dialog = FileDialog.new()
	file_dialog.access = FileDialog.ACCESS_FILESYSTEM
	file_dialog.filters = PackedStringArray(["*.json ; 정착지 저장"])
	file_dialog.file_selected.connect(_file_chosen)
	add_child(file_dialog)
	_rebuild_tools()
	_refresh_panel(true)


func _make_theme() -> Theme:
	var look := Theme.new()
	var font := SystemFont.new()
	font.font_names = PackedStringArray(["Malgun Gothic", "Noto Sans CJK KR", "Apple SD Gothic Neo"])
	look.default_font = font
	look.default_font_size = 15
	for kind in ["Button", "OptionButton", "MenuButton", "TabBar", "PopupMenu", "Label", "LineEdit", "SpinBox"]:
		look.set_color("font_color", kind, PAPER)
		look.set_color("font_hover_color", kind, PAPER)
		look.set_color("font_pressed_color", kind, Color("#171c16"))
		look.set_color("font_disabled_color", kind, Color("#738278"))
		look.set_color("font_selected_color", kind, ACCENT)
	look.set_stylebox("panel", "PanelContainer", _box("#222d27", "#3a4a3e", 12))
	look.set_stylebox("panel", "PopupMenu", _box("#222d27", "#546354", 8))
	for kind in ["Button", "OptionButton", "MenuButton"]:
		look.set_stylebox("normal", kind, _box("#28362e", "#48594b", 7))
		look.set_stylebox("hover", kind, _box("#364a3d", "#849582", 7))
		look.set_stylebox("pressed", kind, _box("#e5b773", "#e5b773", 7))
		look.set_stylebox("disabled", kind, _box("#212d26", "#39463d", 7))
	look.set_stylebox("tab_selected", "TabBar", _box("#364639", "#657259", 4))
	look.set_stylebox("tab_unselected", "TabBar", _box("#222d27", "#222d27", 4))
	look.set_stylebox("tab_hovered", "TabBar", _box("#334139", "#546354", 4))
	look.set_stylebox("background", "ProgressBar", _box("#18221d", "#18221d", 0))
	look.set_stylebox("fill", "ProgressBar", _box("#8baa85", "#8baa85", 0))
	look.set_stylebox("normal", "LineEdit", _box("#18221d", "#48594b", 5))
	return look


func _box(fill: String, border: String, padding: int) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = Color(fill)
	style.border_color = Color(border)
	style.set_border_width_all(1)
	style.set_corner_radius_all(5)
	style.content_margin_left = padding
	style.content_margin_right = padding
	style.content_margin_top = padding
	style.content_margin_bottom = padding
	return style


func _row(parent: Node, separation := 8) -> HBoxContainer:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", separation)
	parent.add_child(row)
	return row


func _text(parent: Node, value: String, font_size := 15, color := PAPER, wrap := false) -> Label:
	var label := Label.new()
	label.text = value
	label.add_theme_font_size_override("font_size", font_size)
	label.add_theme_color_override("font_color", color)
	if wrap:
		label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	parent.add_child(label)
	return label


func _button(parent: Node, value: String, callback: Callable) -> Button:
	var button := Button.new()
	button.text = value
	button.pressed.connect(callback)
	parent.add_child(button)
	return button


func _line() -> void:
	panel_body.add_child(HSeparator.new())


func _live(parent: Node, callback: Callable, color := MUTED, font_size := 14) -> Label:
	var label := _text(parent, "", font_size, color, true)
	live_labels.append([label, callback])
	label.text = str(callback.call())
	return label


func _start(difficulty: String) -> void:
	_set_speed(0)
	runtime.request("start", {"seed": 314159, "difficulty": difficulty})


func _set_speed(value: int) -> void:
	if value > 0:
		previous_speed = value
	speed = value
	tick_budget = 0
	for key in speed_buttons:
		speed_buttons[key].set_pressed_no_signal(key == value)


func _on_failure(message: String) -> void:
	tick_pending = false
	_set_speed(0)
	_notice(message, ALERT)


func _on_result(action: String, result: Dictionary) -> void:
	if action == "tick":
		tick_pending = false
		if result.get("ok", false):
			return
	if result.get("ok", false) and action in ["start", "load"]:
		auto_save_enabled = true
		save_clock = 0
		selected.clear()
		selected_cell = Vector2i(-1, -1)
		board.set_selected(selected)
		board.center_colony()
		_repaint_residents()
		_refresh_panel(true)
	if result.get("quiet", false) and result.get("ok", false):
		return
	var message := str(result.get("message", ""))
	if message.is_empty() and result.get("ok", false):
		message = {"start": "정착지가 준비됐습니다. 1× 또는 Space로 진행하세요.", "load": "정착지를 불러왔습니다.", "save": "정착지를 저장했습니다."}.get(action, "")
	if not message.is_empty():
		_notice(message, GREEN if result.get("ok", false) else ALERT)


func _on_snapshot(snapshot: Dictionary) -> void:
	var old_time := float(state.get("time", -1))
	var old_raid := bool(state.get("activeRaid", false))
	var old_fire := int(summary.get("fireCount", 0))
	var old_downed := int(summary.get("downed", 0))
	var old_victory := bool(state.get("victory", false))
	state = snapshot.get("state", {})
	summary = snapshot.get("summary", {})
	objectives = snapshot.get("objectives", [])
	mood_factors = snapshot.get("mood_factors", {})
	selected = selected.filter(func(id: String) -> bool: return not _pawn(id).get("dead", true))
	if catalog.is_empty() and not snapshot.get("catalog", {}).is_empty():
		catalog = snapshot.catalog
		_rebuild_tools()
	board.set_state(state)
	board.set_selected(selected)
	if engine_mode == "rworld" and rworld_audio != null:
		for ev in state.get("audioEvents", []):
			rworld_audio.play_sfx(str(ev))
	if old_time < 0 or float(state.get("time", 0)) < old_time:
		selected.clear()
		selected_cell = Vector2i(-1, -1)
		board.center_colony()
		board.set_selected(selected)
		interface_key = ""
	_repaint_header()
	_repaint_residents()
	_refresh_panel()
	var crisis := ""
	if state.get("gameOver", false):
		crisis = "정착지가 무너졌습니다. 정착지 메뉴에서 다시 시작할 수 있습니다."
	elif state.get("victory", false) and not old_victory:
		crisis = "구조선이 응답했습니다. 정착지를 계속 운영할 수 있습니다."
	elif state.get("activeRaid", false) and not old_raid:
		crisis = "습격이 시작됐습니다. 주민을 징집하고 방어하세요."
	elif int(summary.get("fireCount", 0)) > old_fire:
		crisis = "새 화재가 발생했습니다. 의료 탭에서 진화 상황을 확인하세요."
	elif int(summary.get("downed", 0)) > old_downed:
		crisis = "주민이 쓰러졌습니다. 의료 탭에서 구조를 지시하세요."
	if not crisis.is_empty():
		if auto_pause or state.get("gameOver", false):
			_set_speed(0)
		_notice(crisis, GREEN if state.get("victory", false) else ALERT)


func _repaint_header() -> void:
	var hour := float(summary.get("hour", 8))
	var weather: String = {"clear": "맑음", "rain": "비", "snow": "눈보라", "heat": "더위", "storm": "⚡건조 뇌우"}.get(state.get("weather", "clear"), "")
	var b_tag := (" · " + str(state.get("biomeLabel", ""))) if engine_mode == "rworld" and not str(state.get("biomeLabel", "")).is_empty() else ""
	var gc := str(state.get("gameCondition", ""))
	var gc_map := {"Eclipse": " · ◐개기 일식", "SolarFlare": " · ⚡흑점 폭발 EMP", "ToxicFallout": " · ☣독성 낙진", "ColdSnap": " · ❄기습 한파", "HeatWave": " · ☀극심 폭염", "VolcanicWinter": " · 🌋화산 겨울", "Aurora": " · 🌌밤하늘 극광", "PsychicDroneHigh": " · 🧠고강도 정신 드론"}
	var gc_tag := str(gc_map.get(gc, ""))
	clock_label.text = "%d일차  %02d:%02d%s  ·  %s  %d°C%s" % [summary.get("day", 1), floori(hour), floori(fmod(hour, 1.0) * 60), b_tag, weather, summary.get("temperature", 0), gc_tag]
	for id in RESOURCES:
		resources[id][0].text = _resource_name(id)
		resources[id][1].text = str(int(state.get("resources", {}).get(id, 0)))
	event_label.text = "우주선 탈출 성공!" if state.get("victory", false) else str(summary.get("threat", ""))
	event_label.add_theme_color_override("font_color", GREEN if state.get("victory", false) else (ALERT if state.get("activeRaid", false) else ACCENT))


func _repaint_residents() -> void:
	for pawn in state.get("colonists", []):
		var id: String = pawn.id
		if not resident_buttons.has(id):
			var button := _button(resident_bar, "", _select_resident_button.bind(id))
			button.toggle_mode = true
			button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			resident_buttons[id] = button
		var button: Button = resident_buttons[id]
		button.disabled = pawn.dead
		button.text = "%s  ·  %s" % [pawn.name, pawn.status]
		button.set_pressed_no_signal(id in selected)
		button.tooltip_text = "%s · 건강 %d · 기분 %d" % [pawn.role, pawn.health, pawn.mood]
	for id in resident_buttons.keys():
		if _pawn(id).is_empty():
			resident_buttons[id].queue_free()
			resident_buttons.erase(id)


func _rebuild_tools() -> void:
	tool_picker.clear()
	tool_ids.clear()
	for pair in [["select", "선택 / 지휘"], ["gather", "채집·사냥 지정"], ["farm", "경작 구역"], ["stockpile", "창고 구역"], ["prioritize", "우선 작업"], ["mortar", "박격포 조준 포격"], ["emp_mortar", "EMP 박격포 조준 포격"], ["incendiary_mortar", "소이 박격포 조준 포격"], ["antigrain_mortar", "반물질 탄두 조준 포격"], ["orbital_beam", "궤도 파워빔 조준 타격"], ["doomsday_rocket", "둠스데이 로켓 조준 발사"], ["orbital_bombardment", "궤도 집중폭격 조준 타격"], ["build:bridge", "목재 교량 (수면 위 건설)"], ["cancel", "지정 취소"], ["demolish", "철거"]]:
		_add_tool(pair[0], pair[1])
	if not catalog.get("buildings", {}).is_empty():
		tool_picker.add_separator("건설")
		tool_ids.append("")
		for id in catalog.buildings:
			var def: Dictionary = catalog.buildings[id]
			_add_tool("build:" + id, "%s · %s" % [def.label, _cost(def.cost)])
	_set_tool(tool if tool in tool_ids else "select")


func _add_tool(id: String, title: String) -> void:
	tool_picker.add_item(title)
	tool_ids.append(id)


func _set_tool(new_tool: String) -> void:
	if not new_tool in tool_ids:
		return
	tool = new_tool
	board.set_tool(tool)
	tool_picker.select(tool_ids.find(tool))
	board_hint.text = "%s  ·  휠 확대 / 가운데 버튼 이동" % tool_picker.get_item_text(tool_picker.selected)


func _overlay(value: String) -> void:
	board.overlay = "" if board.overlay == value else value
	board.queue_redraw()


func _toggle_grid() -> void:
	board.grid_visible = not board.grid_visible
	board.queue_redraw()


func _cycle_rotation() -> void:
	build_rotation = (build_rotation + 1) % 4
	if rotate_button != null:
		rotate_button.text = "회전 %d°" % (build_rotation * 90)
	_notice("건물 배치 방향: %d°" % (build_rotation * 90), MUTED)


func _toggle_world_map() -> void:
	if engine_mode != "rworld":
		_notice("월드맵은 R_world 네이티브 모드에서 사용할 수 있습니다.", ACCENT)
		if world_button != null:
			world_button.set_pressed_no_signal(false)
		return
	board.world_map_open = not board.world_map_open
	if world_button != null:
		world_button.set_pressed_no_signal(board.world_map_open)
		world_button.text = "정착지" if board.world_map_open else "월드맵"
	_notice("행성 월드맵을 열었습니다. 정착지 클릭 시 상단 파견 또는 바이옴 정착이 가능합니다." if board.world_map_open else "정착지 지도로 돌아왔습니다.", GREEN)


func _on_letter_clicked(letter: Dictionary, right_click: bool) -> void:
	var lid := str(letter.get("id", ""))
	if right_click:
		_command("dismissLetter", {"id": lid})
		return
	open_letter_popup(letter)


func open_letter_popup(letter: Dictionary) -> void:
	if active_letter_dialog != null and is_instance_valid(active_letter_dialog):
		active_letter_dialog.queue_free()
	var dlg := AcceptDialog.new()
	var lid := str(letter.get("id", ""))
	dlg.title = "변방 알림 · %s" % str(letter.get("title", letter.get("label", "알림")))
	dlg.dialog_text = "%s\n\n(우클릭하면 즉시 알림을 닫을 수 있습니다.)" % str(letter.get("text", ""))
	dlg.ok_button_text = "확인"
	dlg.add_button("알림 삭제", true, "dismiss")
	dlg.confirmed.connect(func() -> void: dlg.queue_free())
	dlg.canceled.connect(func() -> void: dlg.queue_free())
	dlg.custom_action.connect(func(act: String) -> void:
		if act == "dismiss":
			_command("dismissLetter", {"id": lid})
		dlg.queue_free())
	add_child(dlg)
	active_letter_dialog = dlg
	dlg.popup_centered(Vector2i(460, 200))


func _on_world_node_clicked(node: Dictionary) -> void:
	var nid := str(node.get("id", ""))
	var nname := str(node.get("name", ""))
	var nbiome := str(node.get("biome", "TemperateForest"))
	if nid == "colony":
		_toggle_world_map()
		return
	if str(node.get("faction", "")) == "MineralSite":
		var min_def := str(node.get("mineralDef", "Gold"))
		var mdlg := ConfirmationDialog.new()
		mdlg.title = "%s (%s)" % [nname, nbiome]
		mdlg.dialog_text = "장거리 광물 스캐너가 포착한 노천 희귀 광맥입니다.\n원정 채굴단을 파견하여 채굴 광물과 플라스틸·고급 부품을 수송 포드로 정착지에 송환합니다."
		mdlg.ok_button_text = "원정 채굴단 파견!"
		mdlg.cancel_button_text = "닫기"
		mdlg.confirmed.connect(func() -> void:
			_command("mineralExpedition", {"mineral": min_def})
			mdlg.queue_free())
		mdlg.canceled.connect(mdlg.queue_free)
		add_child(mdlg)
		mdlg.popup_centered()
		return
	var dlg := ConfirmationDialog.new()
	dlg.title = "%s (%s)" % [nname, nbiome]
	dlg.dialog_text = "세력: %s · 바이옴: %s\n이 거점으로 교역 상단을 파견하거나, 이 바이옴 지대에 새 정착지를 설립할 수 있습니다." % [str(node.get("faction", "")), nbiome]
	dlg.ok_button_text = "상단 파견"
	dlg.cancel_button_text = "닫기"
	dlg.add_button("이 바이옴에 정착 (%s)" % nbiome, true, "settle")
	dlg.confirmed.connect(func() -> void:
		_command("caravan", {"destName": nname, "destNodeId": nid, "distance": 2.5})
		dlg.queue_free())
	dlg.custom_action.connect(func(act: String) -> void:
		if act == "settle":
			board.world_map_open = false
			if world_button != null:
				world_button.set_pressed_no_signal(false)
				world_button.text = "월드맵"
			_command("switchBiome", {"biome": nbiome})
		dlg.queue_free())
	dlg.canceled.connect(dlg.queue_free)
	add_child(dlg)
	dlg.popup_centered()


func _animal(aid: String) -> Dictionary:
	for a in state.get("animals", []):
		if str(a.get("id", "")) == aid:
			return a
	return {}


func _select_animal(aid: String) -> void:
	selected.clear()
	selected_cell = Vector2i(-1, -1)
	selected_animal_id = aid
	board.set_selected(selected)
	board.set_selected_animal(aid)
	_repaint_residents()
	tabs.current_tab = 1
	_refresh_panel(true)


func _notice(message: String, color := MUTED) -> void:
	status_label.text = message
	status_label.add_theme_color_override("font_color", color)


func _resource_name(id: String) -> String:
	return str(catalog.get("resources", {}).get(id, id))


func _cost(cost: Dictionary) -> String:
	var parts := PackedStringArray()
	for id in cost:
		parts.append("%s %d" % [_resource_name(id), cost[id]])
	return " · ".join(parts)


func _pawn(id: String) -> Dictionary:
	for pawn in state.get("colonists", []):
		if pawn.id == id:
			return pawn
	return {}


func _active_pawn() -> Dictionary:
	return {} if selected.is_empty() else _pawn(selected[0])


func _tile(cell: Vector2i) -> Dictionary:
	if cell.x < 0 or cell.y < 0 or cell.x >= int(state.get("width", 0)) or cell.y >= int(state.get("height", 0)):
		return {}
	return state.tiles[cell.y * int(state.width) + cell.x]


func _at_cell(actor: Dictionary, cell: Vector2i) -> bool:
	return floori(actor.x) == cell.x and floori(actor.y) == cell.y


func _select_resident_button(id: String) -> void:
	_set_tool("select")
	_select_resident(id, Input.is_key_pressed(KEY_SHIFT))


func _select_resident(id: String, additive: bool) -> void:
	selected_cell = Vector2i(-1, -1)
	selected_animal_id = ""
	board.set_selected_animal("")
	if not additive:
		selected.assign([id])
	elif id in selected:
		selected.erase(id)
	else:
		selected.append(id)
	board.set_selected(selected)
	_repaint_residents()
	tabs.current_tab = 1
	_refresh_panel(true)


func _select_all() -> void:
	_set_tool("select")
	selected.clear()
	selected_cell = Vector2i(-1, -1)
	for pawn in state.get("colonists", []):
		if not pawn.dead:
			selected.append(pawn.id)
	board.set_selected(selected)
	_repaint_residents()
	tabs.current_tab = 1
	_refresh_panel(true)


func _command(type: String, payload: Dictionary) -> void:
	if not state.is_empty():
		runtime.request("command", {"type": type, "payload": payload})


func _with_cell(cell: Vector2i, options: Dictionary = {}) -> Dictionary:
	var result := {"x": cell.x, "y": cell.y}
	result.merge(options)
	return result


func _map_click(cell: Vector2i, button: int, additive: bool) -> void:
	if _tile(cell).is_empty():
		return
	if button == MOUSE_BUTTON_RIGHT:
		_issue_order(cell)
		return
	if button != MOUSE_BUTTON_LEFT:
		return
	match tool:
		"select":
			for pawn in state.colonists:
				if not pawn.dead and _at_cell(pawn, cell):
					_select_resident(pawn.id, additive)
					return
			if engine_mode == "rworld":
				for ani in state.get("animals", []):
					if _at_cell(ani, cell):
						_select_animal(str(ani.get("id", "")))
						return
			if not _drafted_ids().is_empty():
				_issue_order(cell)
				return
			selected.clear()
			selected_animal_id = ""
			selected_cell = cell
			board.set_selected(selected)
			board.set_selected_animal("")
			_repaint_residents()
			tabs.current_tab = 1
			_refresh_panel(true)
		"gather":
			_command("designate", _with_cell(cell, {"kind": "gather"}))
		"farm", "stockpile":
			_zone(cell, cell)
		"cancel", "demolish":
			_command(tool, _with_cell(cell))
		"prioritize":
			_priority_order(cell)
		"mortar":
			_command("fireMortar", _with_cell(cell))
		"emp_mortar":
			_command("fireMortar", _with_cell(cell, {"shellType": "Shell_EMP"}))
		"incendiary_mortar":
			_command("fireMortar", _with_cell(cell, {"shellType": "Shell_Incendiary"}))
		"antigrain_mortar":
			_command("fireMortar", _with_cell(cell, {"shellType": "Shell_AntigrainWarhead"}))
		"orbital_beam":
			_command("orbitalBeam", _with_cell(cell))
		"doomsday_rocket":
			_command("heavyRocket", _with_cell(cell, {"mode": "doomsday"}))
		"orbital_bombardment":
			_command("orbitalBombardment", _with_cell(cell))
		_:
			if tool.begins_with("build:"):
				_command("build", _with_cell(cell, {"kind": tool.trim_prefix("build:"), "rotation": build_rotation}))


func _zone(from_cell: Vector2i, to_cell: Vector2i) -> void:
	if tool not in ["farm", "stockpile"] or state.is_empty():
		return
	var cells: Array = []
	for y in range(maxi(0, mini(from_cell.y, to_cell.y)), mini(int(state.height), maxi(from_cell.y, to_cell.y) + 1)):
		for x in range(maxi(0, mini(from_cell.x, to_cell.x)), mini(int(state.width), maxi(from_cell.x, to_cell.x) + 1)):
			cells.append({"x": x, "y": y, "kind": tool})
	if not cells.is_empty():
		runtime.request("command", {"type": "zone", "payload": cells[0], "batch": cells.map(func(cell: Dictionary) -> Dictionary: return {"type": "zone", "payload": cell})})


func _drafted_ids() -> Array:
	return selected.filter(func(id: String) -> bool: return bool(_pawn(id).get("drafted", false)))


func _issue_order(cell: Vector2i) -> void:
	var soldiers := _drafted_ids()
	if soldiers.is_empty():
		_priority_order(cell)
		return
	for raider in state.raiders:
		if not raider.dead and _at_cell(raider, cell):
			for id in soldiers:
				_command("attack", {"id": id, "targetId": raider.id})
			return
	_command("moveGroup", _with_cell(cell, {"ids": soldiers}))


func _priority_order(cell: Vector2i) -> void:
	var pawn := _active_pawn()
	if pawn.is_empty():
		_notice("우선 작업을 맡길 주민을 선택하세요.", ACCENT)
	else:
		_command("prioritize", _with_cell(cell, {"id": pawn.id}))


func _draft() -> void:
	if selected.is_empty():
		_select_all()
	var standing := selected.map(_pawn).filter(func(pawn: Dictionary) -> bool: return not pawn.get("dead", true) and float(pawn.health) >= 15 and not pawn.carriedBy)
	var value := standing.any(func(pawn: Dictionary) -> bool: return not pawn.drafted)
	for pawn in standing:
		if pawn.drafted != value:
			_command("draft", {"id": pawn.id, "value": value})


func _hold() -> void:
	for id in _drafted_ids():
		_command("hold", {"id": id})


func _refresh_panel(force := false) -> void:
	var pawn := _active_pawn()
	var tab := tabs.current_tab
	var tile := _tile(selected_cell)
	var bed: Variant = tile.get("building")
	var resident_ids: Array = state.get("colonists", []).map(func(person: Dictionary) -> String: return person.id)
	var pawn_hediffs: int = (pawn.get("hediffs", []) as Array).size() if not pawn.is_empty() else 0
	var key := "%d/%s/%s/%s/%s/%s/%d/%d/%d/%d" % [tab, selected, selected_cell, selected_animal_id, bed.get("type") if bed is Dictionary else "", resident_ids, state.get("prisoners", []).size(), state.get("refugees", []).size(), state.get("raiders", []).size(), pawn_hediffs]
	if force or key != interface_key:
		interface_key = key
		for child in panel_body.get_children():
			panel_body.remove_child(child)
			child.queue_free()
		live_labels.clear()
		signal_meter = null
		_text(panel_body, PANELS[tab], 24, PAPER)
		if state.is_empty():
			_text(panel_body, "정착지 상태를 기다리는 중입니다.", 14, MUTED, true)
		else:
			match tab:
				0: _goals()
				1: _inspect(pawn, tile)
				2: _work()
				3: _research()
				4: _systems()
				5: _care()
				6: _schedule(pawn)
				7: _industry(pawn)
				8: _trade()
				9: _journal()
	for binding in live_labels:
		binding[0].text = str(binding[1].call())
	if signal_meter != null:
		signal_meter.value = float(state.beaconProgress)


func _goals() -> void:
	_text(panel_body, "거처를 닫고 구조 신호를 보내세요.", 16, ACCENT, true)
	_live(panel_body, func() -> String: return "구조 신호  %d%%  ·  식량 약 %.1f일분" % [float(state.beaconProgress) * 100, summary.foodDays], GREEN, 17)
	signal_meter = ProgressBar.new()
	signal_meter.show_percentage = false
	signal_meter.custom_minimum_size.y = 5
	signal_meter.max_value = 1
	panel_body.add_child(signal_meter)
	for index in range(objectives.size()):
		_line()
		_live(panel_body, func() -> String:
			var objective: Dictionary = objectives[index]
			return "%s  %s" % ["✓" if objective.done else "○", objective.label], PAPER, 15)
		_live(panel_body, func() -> String: return objectives[index].detail)
	if engine_mode == "rworld":
		_line()
		_text(panel_body, "탈출 우주선 시퀀스 (Starship)", 17, ACCENT)
		_live(panel_body, func() -> String:
			var sh: Dictionary = state.get("ship", {})
			var st := str(sh.get("state", "none"))
			var st_ko: String = {"none": "미조립", "idle": "조립 완료 · 대기", "charging": "반응로 예열 중", "ready": "발사 준비 완료!", "launched": "행성 탈출 성공!"}.get(st, st)
			var pts: Dictionary = sh.get("parts", {})
			return "상태: %s (%d%%)\n반응로 %d · 엔진 %d · AI코어 %d · 동면관 %d" % [st_ko, int(round(float(sh.get("progress", 0.0)) * 100.0)), int(pts.get("reactor", 0)), int(pts.get("engine", 0)), int(pts.get("core", 0)), int(pts.get("casket", 0))], GREEN, 13)
		var srow1 := _row(panel_body)
		_button(srow1, "우주선 조립", _command.bind("assembleShip", {"x": 24, "y": 10}))
		_button(srow1, "반응로 가동", _command.bind("startReactor", {}))
		_button(panel_body, "우주선 발사! (행성 탈출)", _command.bind("launchShip", {"force": false}))


func _inspect(pawn: Dictionary, tile: Dictionary) -> void:
	if not pawn.is_empty():
		var id: String = pawn.id
		_text(panel_body, "%s · %s" % [pawn.name, pawn.role], 20, ACCENT)
		_live(panel_body, func() -> String:
			var p := _pawn(id)
			return "%s\n건강 %d · 포만 %d · 휴식 %d\n기분 %d · 여가 %d · 출혈 %.2f" % [p.status, p.health, p.hunger, p.energy, p.mood, p.get("recreation", 0), p.bleed], PAPER)
		var commands := _row(panel_body)
		_button(commands, "징집 전환", _draft)
		_button(commands, "위치 사수", _hold)
		_button(commands, "우선 작업", _set_tool.bind("prioritize"))
		_line()
		_text(panel_body, "기분 요인", 16, PAPER)
		_live(panel_body, func() -> String:
			var parts := PackedStringArray()
			for factor in mood_factors.get(id, []):
				if absf(float(factor.value)) > 0.01:
					parts.append("%s %+.1f" % [factor.label, factor.value])
			return " · ".join(parts))
		if engine_mode == "rworld":
			_line()
			_text(panel_body, "신체 능력 · 장비 · 특성", 16, PAPER)
			_live(panel_body, func() -> String:
				var p := _pawn(id)
				var caps: Dictionary = p.get("capacities", {})
				var trs: Array = p.get("traits", [])
				var tr_str := "없음" if trs.is_empty() else ", ".join(PackedStringArray(trs))
				var w_lbl := str(p.get("weaponLabel", "맨손"))
				var ap_defs: Array = p.get("apparelDefs", [])
				var ap_str := ("해병대 강화복 (%s)" % str(p.get("apparelQuality", "Legendary"))) if ("Apparel_PowerArmor" in ap_defs) else ("정찰 갑옷" if ("Apparel_ReconArmor" in ap_defs) else "방탄 조끼")
				if "Apparel_PsychicFoilHelmet" in ap_defs:
					ap_str += " · 정신 은박 투구(-90%)"
				if "Apparel_FirefoamPopPack" in ap_defs:
					ap_str += " · 소방거품배낭"
				if "Apparel_SmokepopBelt" in ap_defs:
					ap_str += " · 연막벨트"
				var sh_m := float(p.get("shieldMax", 0.0))
				var sh_tag := (" · 방어막 %d%%" % int(round((float(p.get("shieldEnergy", 0.0)) / sh_m) * 100.0))) if sh_m > 0.0 else ""
				var insp_s := ("\n영감: %s" % str(p.get("inspirationLabel", ""))) if not str(p.get("inspirationLabel", "")).is_empty() else ""
				return "의식 %d%% · 이동 %d%% · 조작 %d%% · 시야 %d%%\n무기: %s · 방어구: %s%s\n특성: %s%s" % [int(caps.get("Consciousness", 100)), int(caps.get("Moving", 100)), int(caps.get("Manipulation", 100)), int(caps.get("Sight", 100)), w_lbl, ap_str, sh_tag, tr_str, insp_s], PAPER, 13)
			_line()
			_text(panel_body, "사회 관계 (Social Opinion)", 16, PAPER)
			_live(panel_body, func() -> String:
				var p := _pawn(id)
				var rels: Array = p.get("relations", [])
				if rels.is_empty():
					return "관계 기록 없음"
				var r_lines := PackedStringArray()
				for r in rels:
					var op_v := int(r.get("opinion", 0))
					var mark := "♥" if "배우자" in str(r.get("relation", "")) or "연인" in str(r.get("relation", "")) else "•"
					r_lines.append("%s %s · %s (호감 %+d)" % [mark, str(r.get("name", "")), str(r.get("relation", "")), op_v])
				return "\n".join(r_lines), ACCENT, 13)
			_button(panel_body, "결혼식 개최 ♥ (기분 +40)", _command.bind("marriage", {}))
			_line()
			_text(panel_body, "기술 (0–20 · ★ 열정)", 16, PAPER)
			_live(panel_body, func() -> String:
				var p := _pawn(id)
				var lines := PackedStringArray()
				var sks: Array = p.get("skills", [])
				var i := 0
				while i < sks.size():
					var row_parts := PackedStringArray()
					for k in range(2):
						if i + k < sks.size():
							var s: Dictionary = sks[i + k]
							var star := "★★" if s.passion == "Major" else ("★" if s.passion == "Minor" else "")
							row_parts.append("%s %2d%s" % [s.label, int(s.level), star])
					lines.append("   │   ".join(row_parts))
					i += 2
				return "\n".join(lines), GREEN, 13)
			_line()
			_text(panel_body, "건강 · 바이오닉 (Hediffs)", 16, PAPER)
			var has_bad := false
			for h0 in pawn.get("hediffs", []):
				if not bool(h0.get("bionic", false)):
					has_bad = true
			_live(panel_body, func() -> String:
				var p := _pawn(id)
				var hs: Array = p.get("hediffs", [])
				if hs.is_empty():
					return "건강함 (부상·질병 없음)"
				var lines := PackedStringArray()
				for h in hs:
					if bool(h.get("bionic", false)):
						var hdn := str(h.get("defName", ""))
						if hdn in ["LuciferiumHigh", "GoJuiceHigh", "WakeUpHigh", "PenoxycylineHigh"]:
							lines.append("★ %s (%s)" % [str(h.get("label", "")), str(h.get("part", ""))])
						else:
							lines.append("★ %s (%s) · 바이오닉 이식 (+25%%)" % [str(h.get("label", "")), str(h.get("part", ""))])
					else:
						var status_tag := "처치됨" if bool(h.get("tended", false)) else ("출혈 %.2f" % float(h.get("bleed", 0.0)) if float(h.get("bleed", 0.0)) > 0.0 else "미처치")
						var imm_tag := " · 면역 %d%%" % int(round(float(h.get("immunity", 0.0)) * 100.0)) if float(h.get("immunity", 0.0)) > 0.0 else ""
						lines.append("• %s (%s) 강도 %.1f · %s%s" % [str(h.get("label", "")), str(h.get("part", "")), float(h.get("severity", 0.0)), status_tag, imm_tag])
				return "\n".join(lines), ALERT if has_bad else (GREEN if not pawn.get("hediffs", []).is_empty() else MUTED), 13)
		_button(panel_body, "장비 관리", func() -> void: tabs.current_tab = 7)
	elif not selected_animal_id.is_empty() and not _animal(selected_animal_id).is_empty():
		var aid := selected_animal_id
		var a := _animal(aid)
		_text(panel_body, "%s (%s)" % [str(a.get("name", "")), str(a.get("species", ""))], 20, ACCENT)
		_live(panel_body, func() -> String:
			var cur := _animal(aid)
			if cur.is_empty():
				return "동물이 지도에서 사라졌습니다."
			var tag := "정착지 가축" if bool(cur.get("tamed", false)) else ("광포화(반격)" if bool(cur.get("manhunter", false)) else "야생 동물")
			var order_tag := " · 사냥 지정됨" if bool(cur.get("designatedHunt", false)) else (" · 조련 지정됨" if bool(cur.get("designatedTame", false)) else "")
			return "%s%s\n체력 %.0f / %.0f · 방향 %s" % [tag, order_tag, float(cur.get("hp", 0.0)), float(cur.get("maxHp", 1.0)), str(cur.get("facing", "south"))], PAPER, 14)
		if not bool(a.get("tamed", false)):
			var a_btns := _row(panel_body)
			_button(a_btns, "사냥 지정/취소", _command.bind("hunt", {"animalId": aid}))
			_button(a_btns, "조련 지정/취소", _command.bind("tame", {"animalId": aid}))
		elif str(a.get("species", "")) == "Boomalope":
			_button(panel_body, "화학연료 착유 (+22 Chemfuel)", _command.bind("milkBoomalope", {}))
		_text(panel_body, "사냥 완료 시 생고기(조리 재료)와 가죽을 획득합니다. 조련 시 정착지 가축으로 합류합니다.", 13, MUTED, true)
	elif not tile.is_empty():
		var cell := selected_cell
		_text(panel_body, "%s  (%d, %d)" % [TERRAIN_NAMES.get(tile.terrain, tile.terrain), cell.x, cell.y], 20, ACCENT)
		_live(panel_body, _tile_details.bind(cell))
		var buttons := _row(panel_body)
		_button(buttons, "채집", _command.bind("designate", _with_cell(cell, {"kind": "gather"})))
		_button(buttons, "취소", _command.bind("cancel", _with_cell(cell)))
		_button(buttons, "철거", _command.bind("demolish", _with_cell(cell)))
		if tile.building is Dictionary and tile.building.type == "bed":
			var bed_row := _row(panel_body)
			_button(bed_row, "의료 침상 전환", _toggle_medical_bed.bind(cell))
			if engine_mode == "rworld":
				_button(bed_row, "포로 침대 전환", _command.bind("prisonerBed", _with_cell(cell, {"value": not bool(tile.building.get("prisoner", false))})))
	else:
		_text(panel_body, "지도에서 주민이나 칸을 선택하세요. Shift로 주민을 추가 선택합니다.", 14, MUTED, true)


func _tile_details(cell: Vector2i) -> String:
	var tile := _tile(cell)
	var lines := PackedStringArray(["%s · %.1f°C" % ["실내" if tile.get("roofed", false) else "실외", tile.get("temperature", 0)]])
	if engine_mode == "rworld" and not str(tile.get("terrainDef", "")).is_empty():
		lines.append("지형 Def: %s" % str(tile.get("terrainDef", "")))
		if tile.get("roofed", false) and float(tile.get("roomImpressiveness", 0.0)) > 0.0:
			lines.append("방 역할: %s · 인상도 %.0f (%s)" % [str(tile.get("roomRole", "Room")), float(tile.get("roomImpressiveness", 0.0)), str(tile.get("roomLabel", ""))])
	if tile.building is Dictionary:
		var b: Dictionary = tile.building
		var b_lbl := str(catalog.buildings.get(b.type, {}).get("label", b.get("defName", b.type)))
		var stuff_tag := " (%s)" % str(b.get("stuff", "")) if not str(b.get("stuff", "")).is_empty() else ""
		lines.append("%s%s · %s · 내구도 %d/%d" % [b_lbl, stuff_tag, "완공" if b.complete else "건설 중", int(b.hp), int(b.get("maxHp", b.hp))])
		if b.get("medical", false):
			lines.append("의료 침상")
		if engine_mode == "rworld" and b.get("networkId") != null:
			lines.append("전력망 #%d · %s" % [int(b.networkId), "전력 공급 중" if bool(b.get("powered", false)) else "대기"])
	if engine_mode == "rworld" and not str(tile.get("plantDef", "")).is_empty():
		lines.append("식생: %s (생장 %d%%)" % [str(tile.get("plantDef", "")), int(round(float(tile.get("plantGrowth", 0.0)) * 100.0))])
	elif tile.feature != null:
		lines.append("%s %d" % [FEATURE_NAMES.get(tile.feature, tile.feature), tile.amount])
	if tile.zone != null:
		lines.append("경작 구역" if tile.zone == "farm" else "창고 구역")
	if tile.get("fire", 0) > 0:
		lines.append("화재 발생")
	return "\n".join(lines)


func _toggle_medical_bed(cell: Vector2i) -> void:
	var building: Variant = _tile(cell).get("building")
	if building is Dictionary:
		_command("medicalBed", _with_cell(cell, {"value": not building.get("medical", false)}))


func _work() -> void:
	_text(panel_body, "1부터 높은 순서로 배정합니다. 0은 비활성입니다.", 14, MUTED, true)
	for pawn in state.colonists:
		var id: String = pawn.id
		_line()
		_text(panel_body, pawn.name, 17, PAPER)
		for work in catalog.get("jobs", {}):
			var row := _row(panel_body)
			var label := _text(row, catalog.jobs[work], 14)
			label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			_button(row, "−", _edit_priority.bind(id, work, -1))
			_live(row, func() -> String: return str(int(_pawn(id).priorities.get(work, 0))), GREEN)
			_button(row, "+", _edit_priority.bind(id, work, 1))


func _edit_priority(id: String, work: String, offset: int) -> void:
	var value := int(_pawn(id).priorities.get(work, 0))
	_command("priority", {"id": id, "work": work, "value": clampi(value + offset, 0, 4)})


func _research() -> void:
	_button(panel_body, "연구대 건설", _set_tool.bind("build:researchbench"))
	if engine_mode == "rworld":
		_live(panel_body, func() -> String:
			return "현재 연구 가속 배율: %d%% (고급 연구대+멀티 분석기 165%%)" % int(round(float(state.get("researchSpeedFactor", 1.0)) * 100.0)), ACCENT, 13)
		_button(panel_body, "고급 연구대·멀티 분석기·조립실 완공", _command.bind("hitechLab", {}))
	for id in catalog.get("research", {}):
		var def: Dictionary = catalog.research[id]
		_line()
		_text(panel_body, def.label, 17, PAPER)
		_text(panel_body, def.description, 14, MUTED, true)
		_live(panel_body, func() -> String:
			return "%d / %d  ·  %s" % [state.research.progress.get(id, 0), def.points, "완료" if id in state.research.unlocked else ("연구 중" if state.research.active == id else "대기")], GREEN)
		_button(panel_body, "연구 선택", _command.bind("research", {"id": id}))


func _systems() -> void:
	_live(panel_body, func() -> String: return "발전 %d W · 수요 %d W\n축전 %.0f / %.0f · 실내 침대 %d\n냉장 창고 %s · 부패 식량 %d" % [summary.powerGeneration, summary.powerDemand, summary.powerStored, summary.powerCapacity, summary.indoorBeds, "가동" if summary.coldStorage else "없음", summary.spoiled], PAPER)
	var controls := _row(panel_body)
	_button(controls, "전력망", _overlay.bind("power"))
	_button(controls, "온도", _overlay.bind("temperature"))
	if engine_mode == "rworld":
		_button(controls, "방 미관", _overlay.bind("beauty"))
		_button(controls, "지하 광맥", _overlay.bind("deep_ore"))
		_button(controls, "고도·비옥", _overlay.bind("mapgen"))
		_live(panel_body, func() -> String:
			var mg: Dictionary = state.get("mapgen", {}) if state.get("mapgen") is Dictionary else {}
			var mst: Dictionary = mg.get("stats", {}) if mg.get("stats") is Dictionary else {}
			var st_arr: Array = mg.get("strata", ["Granite", "Marble"])
			var st_txt := "%s/%s" % [str(st_arr[0]), str(st_arr[1])] if st_arr.size() >= 2 else "Granite"
			return "◆ 원작 MapGenerator (10-GenStep) ◆\n바이옴: %s · 지형: %s · 시드 %d\n지층: %s · 고도 %.2f~%.2f · 평균비옥 %.2f\n암반 %d · 동굴 %d · 강 %d · 광맥 %d · 식생 %d · 간헐천 %d" % [
				str(mg.get("biomeLabel", "온대림")),
				str(mg.get("hillinessLabel", "낮은 언덕")),
				int(mg.get("seed", 0)),
				st_txt,
				float(mst.get("elevMin", 0.0)),
				float(mst.get("elevMax", 0.0)),
				float(mst.get("avgFertility", 0.55)),
				int(mst.get("rockCells", 0)),
				int(mst.get("caveCells", 0)),
				int(mst.get("riverCells", 0)),
				int(mst.get("oreVeins", 0)),
				int(mst.get("plantCount", 0)),
				int(mst.get("geyserCount", 0)),
			], GREEN, 12)
		var r19_a := _row(panel_body, 5)
		_button(r19_a, "온대 산악·동굴", _command.bind("regenMap", {"biome": "TemperateForest", "hilliness": "Mountainous", "seed": 424242, "river": true, "caves": true}))
		_button(r19_a, "사막 협곡", _command.bind("regenMap", {"biome": "Desert", "hilliness": "LargeHills", "seed": 771234, "river": true, "caves": true}))
		_button(r19_a, "아한대 늪지", _command.bind("regenMap", {"biome": "BorealForest", "hilliness": "SmallHills", "seed": 995511, "river": true, "caves": false}))
		var r19_b := _row(panel_body, 5)
		_button(r19_b, "열대우림 산악", _command.bind("regenMap", {"biome": "TropicalRainforest", "hilliness": "Mountainous", "seed": 318822, "river": true, "caves": true}))
		_button(r19_b, "고도·비옥맵", _overlay.bind("mapgen"))
		_button(r19_b, "시드 재생성", _command.bind("regenMap", {"biome": str((state.get("mapgen", {}) as Dictionary).get("biome", "TemperateForest")), "hilliness": "Mountainous", "seed": int(Time.get_ticks_msec() % 900000) + 100000, "river": true, "caves": true}))
		_live(panel_body, func() -> String:
			var ad_st := str(state.get("ancientDanger", {}).get("state", "none"))
			var ad_ko := "봉인됨" if ad_st == "sealed" else ("개봉됨!" if ad_st == "opened" else "없음")
			var gc_s := str(state.get("gameCondition", ""))
			var gc_ko_map := {"Eclipse": "개기 일식", "SolarFlare": "태양 흑점 폭발 EMP", "ToxicFallout": "독성 낙진", "ColdSnap": "기습 한파 (-28°C)", "HeatWave": "극심 폭염 (+20°C)", "VolcanicWinter": "화산 겨울 (-11°C)", "Aurora": "밤하늘 극광 (+14 기분)", "PsychicDroneHigh": "고강도 정신 드론 (-22)"}
			var gc_ko := str(gc_ko_map.get(gc_s, "정상"))
			var ores_arr: Array = state.get("deepOres", [])
			return "우주·기상: %s · 풍속 %d%% · 심층 광맥 %d칸\n황금 %d · 플라스틸 %d · 반물질탄 %d · 동맹지원 %d명\n최고 실내 인상도: %.0f점 · 고대 유적: %s" % [gc_ko, int(round(float(state.get("windIntensity", 0.85)) * 100.0)), ores_arr.size(), int(state.get("goldCount", 0)), int(state.get("plasteelCount", 0)), int(state.get("antigrainCount", 0)), (state.get("allies", []) as Array).size(), float(state.get("bestRoomImpressiveness", 0.0)), ad_ko], GREEN, 13)
		# REA Reverse-Engineering Telemetry & Live GPU Shader Inspector Card
		_live(panel_body, func() -> String:
			var rea: Dictionary = state.get("rea", {}) if state.get("rea") is Dictionary else {}
			var pv: Dictionary = rea.get("provenance", {}) if rea.get("provenance") is Dictionary else {}
			var vc: Dictionary = rea.get("verifiedConstants", {}) if rea.get("verifiedConstants") is Dictionary else {}
			var sk: Dictionary = rea.get("skySample", {}) if rea.get("skySample") is Dictionary else {}
			var pa: Dictionary = rea.get("parityAudit", {}) if rea.get("parityAudit") is Dictionary else {}
			var sh_on := "GPU ON" if bool(rea.get("shaderEnabled", true)) else "GPU OFF"
			return "◆ morluto/rea v%s 역공학 완료 [%s] ◆\nDLL: %s v%s (증거 %d건)\n타입 %d · 필드 %d · 메서드 %d · 엣지 %d\nCIL 상수 %d · 유니폼 %d · GPU셰이더 %d/8\nCIL 패리티 감사: %d/%d (%d%% 완전 일치)\nFleck: %d개 · 화염: %d칸 · Glow %.2f · Sat %.2f\nNight=%.2f · Dusk=%.2f · Aurora=%.2f · BeamR=%.0f\nShield=%.0ft · FireMax=%.2f · Exp=%.2f · Armor=%.1f" % [
				str(pv.get("tool_version", "7.0.0")),
				sh_on,
				str(pv.get("assembly_name", "Assembly-CSharp")),
				str(pv.get("assembly_version", "1.6.9676.17735")),
				int(pv.get("evidence_bundles", 9)),
				int(pv.get("inspected_types", 65)),
				int(pv.get("inspected_fields", 704)),
				int(pv.get("inspected_methods", 1105)),
				int(pv.get("inspected_call_edges", 9763)),
				int(pv.get("decoded_constants", 158)),
				int(pv.get("shader_uniform_ids", 70)),
				int(pa.get("shaders", 8)),
				int(pa.get("passed", 20)),
				int(pa.get("total", 20)),
				int(pa.get("percent", 100)),
				int(rea.get("activeFlecks", 0)),
				int(rea.get("activeFires", 0)),
				float(sk.get("sunGlow", 1.0)),
				float(sk.get("saturation", 1.0)),
				float(vc.get("NightMaxCelGlow", 0.1)),
				float(vc.get("DuskMaxCelGlow", 0.6)),
				float(vc.get("AuroraGlow", 0.25)),
				float(vc.get("PowerBeamRadius", 15.0)),
				float(vc.get("CompShieldJitterTicks", 8.0)),
				float(vc.get("FireMaxSize", 1.75)),
				float(vc.get("ExplosionDamageEdge", 0.2)),
				float(vc.get("ArmorMaxRating", 2.0)),
			], ACCENT, 12)
		var r18_a := _row(panel_body, 5)
		_button(r18_a, "오로라·수면", _command.bind("reaShowcase", {"preset": "aurora_water"}))
		_button(r18_a, "쉴드·파워빔", _command.bind("reaShowcase", {"preset": "shield_orbital_beam"}))
		_button(r18_a, "화염·열파", _command.bind("reaShowcase", {"preset": "fire_glow_heatwave"}))
		var r18_b := _row(panel_body, 5)
		_button(r18_b, "태양풍 EMP", _command.bind("reaShowcase", {"preset": "solarflare_emp_inspector"}))
		_button(r18_b, "폭풍·가스", _command.bind("reaShowcase", {"preset": "weather_fog_gas"}))
		_button(r18_b, "정신파·황혼", _command.bind("reaShowcase", {"preset": "psychic_sun_shadow"}))
		var r18_c := _row(panel_body, 5)
		_button(r18_c, "독성낙진", _command.bind("reaShowcase", {"preset": "volcanic_toxic"}))
		_button(r18_c, "패리티 감사", _command.bind("reaShowcase", {"preset": "parity_audit"}))
		_button(r18_c, "GPU 토글", _command.bind("toggleReaShaders", {}))
		var r17_hos := _row(panel_body, 5)
		_button(r17_hos, "무균 병원(80W)", _command.bind("sterileHospital", {}))
		_button(r17_hos, "석재가공·화강암벽", _command.bind("stonecutterFort", {}))
		_button(r17_hos, "부족민 대습격(7명)!", _command.bind("tribalRaid", {"count": 7, "x": 26, "y": 13}))
		var r17_cqb := _row(panel_body, 5)
		_button(r17_cqb, "산탄총·화염병 CQB", _command.bind("cqbSquad", {}))
		_button(r17_cqb, "화염병 투척! 🔥", _command.bind("throwMolotov", {"x": 24, "y": 13}))
		_button(r17_cqb, "첨단 무균 치료!", _command.bind("sterileTreat", {}))
		var r16_met := _row(panel_body, 5)
		_button(r16_met, "운석·잔해 낙하!", _command.bind("meteoriteFall", {"x": 24, "y": 15, "oreDef": "MineableSilver"}))
		_button(r16_met, "운석채광·잔해해체", _command.bind("mineMeteorite", {}))
		_button(r16_met, "영양죽 배급기(300W)", _command.bind("pasteDispenser", {"x": 10, "y": 17}))
		var r16_def := _row(panel_body, 5)
		_button(r16_def, "미니건·저격무장", _command.bind("minigunSquad", {}))
		_button(r16_def, "고엽독성함선!", _command.bind("defoliatorShip", {"x": 27, "y": 11}))
		_button(r16_def, "독성함선 격파!", _command.bind("destroyDefoliator", {}))
		var r15_scn := _row(panel_body, 5)
		_button(r15_scn, "장거리 광물스캐너", _command.bind("longRangeScanner", {"mineral": "Gold"}))
		_button(r15_scn, "광맥 원정채굴!", _command.bind("mineralExpedition", {"mineral": "Gold"}))
		_button(r15_scn, "동맹 강하지원!", _command.bind("militaryAid", {"x": 22, "y": 13}))
		var r15_brn := _row(panel_body, 5)
		_button(r15_brn, "소방거품배낭", _command.bind("firefoamPacks", {}))
		_button(r15_brn, "인페르노 센티피드!", _command.bind("infernoRaid", {"x": 25, "y": 13}))
		_button(r15_brn, "거품배낭 분사!", _command.bind("popFirefoamPack", {}))
		var r14_tac := _row(panel_body, 5)
		_button(r14_tac, "장검·연막돌격대", _command.bind("meleeSmokepop", {}))
		_button(r14_tac, "연막탄 전개!", _command.bind("popSmoke", {"x": 22.0, "y": 13.5}))
		_button(r14_tac, "IED 지뢰밭 4종", _command.bind("iedMinefield", {"x": 23, "y": 12}))
		var r14_war := _row(panel_body, 5)
		_button(r14_war, "반물질탄 발사! ☢", _command.bind("fireMortar", {"x": 27, "y": 13, "shellType": "Shell_AntigrainWarhead"}))
		_button(r14_war, "전투곰·워그 조련", _command.bind("warBeasts", {}))
		_button(r14_war, "은박 투구 착용", _command.bind("foilHelmets", {}))
		var r13_drp := _row(panel_body, 5)
		_button(r13_drp, "스웜 로켓포탑 2기", _command.bind("rocketswarmBattery", {}))
		_button(r13_drp, "중앙 강하 급습!", _command.bind("centerDropRaid", {"x": 23, "y": 13}))
		_button(r13_drp, "스웜 일제발사!", _command.bind("fireRocketswarm", {"x": 24, "y": 13}))
		var r13_shl := _row(panel_body, 5)
		_button(r13_shl, "EMP 박격포탄!", _command.bind("fireMortar", {"x": 26, "y": 12, "shellType": "Shell_EMP"}))
		_button(r13_shl, "소이 박격포탄!", _command.bind("fireMortar", {"x": 26, "y": 12, "shellType": "Shell_Incendiary"}))
		_button(r13_shl, "알파 비버 무리!", _command.bind("alphabeavers", {"count": 5}))
		var r12_top := _row(panel_body, 5)
		_button(r12_top, "배니오·정신파동기", _command.bind("archotechRelics", {}))
		_button(r12_top, "터마이트 공병습격!", _command.bind("breacherRaid", {"x": 27, "y": 10}))
		_button(r12_top, "화염폭풍 낙뢰!", _command.bind("flashstorm", {"x": 24, "y": 15, "strikes": 5}))
		var r12_rkt := _row(panel_body, 5)
		_button(r12_rkt, "둠스데이 로켓!", _command.bind("heavyRocket", {"mode": "doomsday", "x": 27, "y": 10}))
		_button(r12_rkt, "3연장 로켓!", _command.bind("heavyRocket", {"mode": "triple", "x": 27, "y": 10}))
		_button(r12_rkt, "궤도 집중폭격!", _command.bind("orbitalBombardment", {"x": 27, "y": 10}))
		var r11_riv := _row(panel_body, 5)
		_button(r11_riv, "수차·목재교량(+2200W)", _command.bind("watermillBridge", {}))
		_button(r11_riv, "해적 박격포 공성!", _command.bind("pirateSiege", {"x": 30, "y": 9}))
		_button(r11_riv, "식인 워그·불곰!", _command.bind("manhunterPack", {"species": "Warg", "count": 5}))
		var r8_pow := _row(panel_body)
		_button(r8_pow, "풍력 발전기 (+1955W)", _command.bind("windTurbine", {}))
		_button(r8_pow, "중포탑 방어선 배치", _command.bind("heavyTurrets", {}))
		var r10_bio := _row(panel_body)
		_button(r10_bio, "바이오연료 발전(+2000W)", _command.bind("biofuelPlant", {}))
		_button(r10_bio, "수동 냉각기 설치", _command.bind("passiveCoolers", {}))
		var r10_mech := _row(panel_body, 5)
		_button(r10_mech, "메카 전초기지!", _command.bind("mechCluster", {}))
		_button(r10_mech, "궤도 파워빔!", _command.bind("orbitalBeam", {"x": 26, "y": 12}))
		_button(r10_mech, "정신충격창", _command.bind("psychicLance", {"mode": "shock"}))
		var r9_fire := _row(panel_body)
		_button(r9_fire, "폭탄사슴 착유·거품기", _command.bind("boomalopeSetup", {}))
		_button(r9_fire, "소방 거품기 분사!", _command.bind("popFirefoam", {}))
		var r8_ore := _row(panel_body)
		_button(r8_ore, "심층 스캐너·시추기", func() -> void:
			board.overlay = "deep_ore"
			_command("deepMining", {}))
		_button(r8_ore, "심층 시추 실행", _command.bind("drillOre", {}))
		var r8_spc := _row(panel_body, 4)
		_button(r8_spc, "일식", _command.bind("spaceCondition", {"condition": "Eclipse"}))
		_button(r8_spc, "EMP", _command.bind("spaceCondition", {"condition": "SolarFlare"}))
		_button(r8_spc, "낙진", _command.bind("spaceCondition", {"condition": "ToxicFallout"}))
		_button(r8_spc, "폭염", _command.bind("spaceCondition", {"condition": "HeatWave"}))
		_button(r8_spc, "한파", _command.bind("spaceCondition", {"condition": "ColdSnap"}))
		_button(r8_spc, "화산겨울", _command.bind("spaceCondition", {"condition": "VolcanicWinter"}))
		_button(r8_spc, "극광", _command.bind("spaceCondition", {"condition": "Aurora"}))
		_button(r8_spc, "정신드론", _command.bind("spaceCondition", {"condition": "PsychicDroneHigh"}))
		_button(r8_spc, "정상", _command.bind("spaceCondition", {"condition": ""}))
		_button(panel_body, "희귀 영물 트럼보 출현! ★", _command.bind("thrumbo", {}))
		var r5_row := _row(panel_body)
		_button(r5_row, "호화 실내 단장", _command.bind("luxuryRoom", {}))
		_button(r5_row, "고대 유적 개봉!", _command.bind("breachAncient", {}))
		var r6_row := _row(panel_body)
		_button(r6_row, "지열 발전 (+3600W)", _command.bind("harnessGeothermal", {}))
		_button(r6_row, "수경재배 온실", _command.bind("buildGreenhouse", {}))
		_button(panel_body, "지하 곤충 군락 침입 테스트!", _command.bind("infestation", {}))
		var r7_row := _row(panel_body)
		_button(r7_row, "정신파 함선 추락!", _command.bind("psychicShip", {}))
		_button(r7_row, "함선 격파 (+AI코어)", _command.bind("destroyPsychicShip", {}))
	for id in ["solar", "battery", "conduit", "heater", "cooler", "turret", "mortar", "trap", "beacon"]:
		var def: Dictionary = catalog.get("buildings", {}).get(id, {})
		if not def.is_empty():
			_button(panel_body, "%s 건설" % def.label, _set_tool.bind("build:" + id))
	if engine_mode == "rworld":
		_line()
		_live(panel_body, func() -> String: return "박격포 고폭 포탄: %d발 보유" % int(state.get("shellCount", 0)), ACCENT, 14)
		_button(panel_body, "박격포 조준 포격 도구", _set_tool.bind("mortar"))
	_line()
	_live(panel_body, func() -> String: return "자동 조리 %s · 목표 %d / 자동 수리 %s" % ["켜짐" if state.autoCook else "꺼짐", state.mealTarget, "켜짐" if state.autoRepair else "꺼짐"])
	var cook_row := _row(panel_body)
	var meal_target := _number(cook_row, 1, 100, int(state.mealTarget))
	_button(cook_row, "조리 목표 적용", func() -> void: _command("autoCook", {"value": true, "target": int(meal_target.value)}))
	_button(panel_body, "자동 조리 전환", func() -> void: _command("autoCook", {"value": not state.autoCook}))
	_button(panel_body, "자동 수리 전환", func() -> void: _command("autoRepair", {"value": not state.autoRepair}))


func _care() -> void:
	_live(panel_body, func() -> String: return "화재 %d칸 · 쓰러진 주민 %d명" % [summary.fireCount, summary.downed], ALERT, 17)
	_text(panel_body, "의료 침상은 완성된 침대를 선택해 지정합니다. 불을 선택하면 소방 작업을 우선 지시할 수 있습니다.", 14, MUTED, true)
	_button(panel_body, "우선 작업 도구", _set_tool.bind("prioritize"))
	for patient in state.colonists:
		var id: String = patient.id
		_line()
		_live(panel_body, func() -> String:
			var person := _pawn(id)
			var st_tag := " [사망 — 부활 혈청 소생 가능]" if bool(person.get("dead", false)) else ""
			return "%s · 건강 %d · 출혈 %.2f%s" % [person.name, person.health, person.bleed, st_tag], ALERT if bool(patient.get("dead", false)) else PAPER)
		var row := _row(panel_body)
		_button(row, "구조 지시", _care_order.bind("rescue", id))
		_button(row, "치료 지시", _care_order.bind("tend", id))
	if engine_mode == "rworld":
		_line()
		_text(panel_body, "무균 타일 병원 · 생체신호 모니터 (Sterile Hospital)", 17, ACCENT)
		_live(panel_body, func() -> String:
			return "첨단 의약품(Ultratech) %d개 · 화강암 벽돌 %d · 대리석 벽돌 %d" % [int(state.get("ultratechMedCount", 0)), int(state.get("graniteBlockCount", 0)), int(state.get("marbleBlockCount", 0))], GREEN, 13)
		var hos_row := _row(panel_body, 5)
		_button(hos_row, "무균 병원·모니터 완공", _command.bind("sterileHospital", {}))
		_button(hos_row, "첨단 의약품 집중 치료!", func() -> void:
			var pid_h17 := str(selected[0]) if not selected.is_empty() else ""
			_command("sterileTreat", {"targetId": pid_h17}))
		_line()
		_text(panel_body, "화학 약물 연구실 · 전투 각성제 (Drug Lab)", 17, ACCENT)
		_live(panel_body, func() -> String:
			return "고주스 %d · 웨이크업 %d · 페녹시실린 %d · 뉴트로아민 %d" % [int(state.get("goJuiceCount", 0)), int(state.get("wakeUpCount", 0)), int(state.get("penoxycylineCount", 0)), int(state.get("neutroamineCount", 0))], GREEN, 13)
		var dr_row1 := _row(panel_body, 5)
		_button(dr_row1, "약물 연구실·합성", _command.bind("drugLab", {}))
		_button(dr_row1, "고주스 투여! (+50%)", func() -> void:
			var pid_d := str(selected[0]) if not selected.is_empty() else ""
			_command("takeDrug", {"drug": "GoJuice", "targetId": pid_d}))
		var dr_row2 := _row(panel_body, 5)
		_button(dr_row2, "웨이크업! (수면100%)", func() -> void:
			var pid_w := str(selected[0]) if not selected.is_empty() else ""
			_command("takeDrug", {"drug": "WakeUp", "targetId": pid_w}))
		_button(dr_row2, "페녹시실린! (면역)", func() -> void:
			var pid_p := str(selected[0]) if not selected.is_empty() else ""
			_command("takeDrug", {"drug": "Penoxycyline", "targetId": pid_p}))
		_line()
		_text(panel_body, "초월공학 메카 혈청 · 루시페륨 (Archotech)", 17, ACCENT)
		_live(panel_body, func() -> String:
			return "부활 혈청 %d개 · 치유 혈청 %d개 · 루시페륨 %d정" % [int(state.get("resurrectorCount", 0)), int(state.get("healerSerumCount", 0)), int(state.get("luciferiumCount", 0))], GREEN, 13)
		var sr_row1 := _row(panel_body, 5)
		_button(sr_row1, "혈청 보급", _command.bind("supplySerums", {}))
		_button(sr_row1, "부활 혈청(소생)", _command.bind("mechSerum", {"kind": "resurrector"}))
		var sr_row2 := _row(panel_body, 5)
		_button(sr_row2, "치유 혈청(완치)", func() -> void:
			var pid_h := str(selected[0]) if not selected.is_empty() else ""
			_command("mechSerum", {"kind": "healer", "targetId": pid_h}))
		_button(sr_row2, "루시페륨(+15%)", func() -> void:
			var pid_l := str(selected[0]) if not selected.is_empty() else ""
			_command("mechSerum", {"kind": "luciferium", "targetId": pid_l}))
		_line()
		_text(panel_body, "바이오닉 수술 (Bionic Surgery)", 17, ACCENT)
		_live(panel_body, func() -> String:
			var bs: Dictionary = state.get("bionics", {})
			var target_p := _active_pawn()
			if target_p.is_empty() and not state.get("colonists", []).is_empty():
				target_p = state.colonists[0]
			var tname := str(target_p.get("name", "주민"))
			return "대상: %s · 보유 팔 %d / 다리 %d / 눈 %d" % [tname, int(bs.get("BionicArm", 0)), int(bs.get("BionicLeg", 0)), int(bs.get("BionicEye", 0))], GREEN, 13)
		var bio_row := _row(panel_body, 5)
		_button(bio_row, "팔 이식", func() -> void: _bionic_surgery("BionicArm"))
		_button(bio_row, "다리 이식", func() -> void: _bionic_surgery("BionicLeg"))
		_button(bio_row, "눈 이식", func() -> void: _bionic_surgery("BionicEye"))
		_line()
		_text(panel_body, "구원 포드 추락 난민 구조 (Refugee Pod)", 17, ACCENT)
		var rfs: Array = state.get("refugees", [])
		if rfs.is_empty():
			_text(panel_body, "현재 추락한 구명 포드 난민이 없습니다.", 13, MUTED, true)
		for rf in rfs:
			_text(panel_body, "• %s · 출혈 %.2f (긴급 치료 시 합류!)" % [str(rf.get("name", "난민")), float(rf.get("bleed", 0.14))], 14, ALERT)
		var rf_row := _row(panel_body)
		_button(rf_row, "구원 포드 추락!", _command.bind("podCrashRefugee", {}))
		_button(rf_row, "난민 긴급 구조·합류!", _command.bind("rescueRefugee", {}))
		_line()
		_text(panel_body, "포로 수용소 · 포섭 (Prisoners)", 17, ACCENT)
		var prs: Array = state.get("prisoners", [])
		if prs.is_empty():
			_text(panel_body, "현재 수용 중인 포로가 없습니다. 인간 습격자를 생포해 정착민으로 포섭할 수 있습니다.", 13, MUTED, true)
		for pr in prs:
			var pr_id: String = str(pr.get("id", ""))
			_live(panel_body, func() -> String:
				for cur_p in state.get("prisoners", []):
					if str(cur_p.get("id", "")) == pr_id:
						return "%s · 잔여 저항 %.1f" % [str(cur_p.get("name", "")), float(cur_p.get("resistance", 0.0))]
				return "포섭 완료", PAPER, 14)
			var prow := _row(panel_body)
			_button(prow, "간수 설득", _command.bind("wardenChat", {"prisonerId": pr_id}))
			_button(prow, "정착민 포섭", _command.bind("recruit", {"prisonerId": pr_id}))
		if not state.get("raiders", []).is_empty():
			_button(panel_body, "습격자 생포 -> 감방 이송", _command.bind("capture", {}))


func _care_order(action: String, target: String) -> void:
	var active := _active_pawn()
	if not active.is_empty() and active.id != target and not active.drafted and float(active.health) >= 15:
		_command(action, {"id": active.id, "targetId": target})
		return
	for pawn in state.colonists:
		if pawn.id != target and not pawn.dead and not pawn.drafted and float(pawn.health) >= 15:
			_command(action, {"id": pawn.id, "targetId": target})
			return
	_notice("구조·치료를 맡을 건강한 주민이 없습니다.", ALERT)


func _bionic_surgery(bionic_def: String) -> void:
	var target := _active_pawn()
	if target.is_empty() and not state.get("colonists", []).is_empty():
		target = state.colonists[0]
	if target.is_empty():
		_notice("수술 대상 주민을 선택하세요.", ALERT)
		return
	_command("surgery", {"patientId": str(target["id"]), "bionic": bionic_def})


func _schedule(pawn: Dictionary) -> void:
	var id: String = pawn.get("id", state.colonists[0].id)
	_text(panel_body, _pawn(id).name, 17, ACCENT)
	_text(panel_body, "주민 카드를 선택한 뒤 일정 탭에서 편집하세요.", 14, MUTED, true)
	var presets := _row(panel_body)
	for pair in [["balanced", "균형"], ["night", "야간"], ["free", "자율"]]:
		_button(presets, pair[1], _command.bind("schedulePreset", {"id": id, "preset": pair[0]}))
	var modes: Dictionary = catalog.get("schedule_modes", {})
	for hour in range(24):
		var row := _row(panel_body)
		var label := _text(row, "%02d시" % hour, 14)
		label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		_live(row, func() -> String: return modes.get(_pawn(id).schedule[hour], ""), GREEN)
		_button(row, "변경", _cycle_schedule.bind(id, hour))


func _cycle_schedule(id: String, hour: int) -> void:
	var modes: Array = catalog.get("schedule_modes", {}).keys()
	if not modes.is_empty():
		var next := (modes.find(_pawn(id).schedule[hour]) + 1) % modes.size()
		_command("schedule", {"id": id, "hour": hour, "mode": modes[next]})


func _number(parent: Node, minimum: int, maximum: int, current: int) -> SpinBox:
	var spin := SpinBox.new()
	spin.min_value = minimum
	spin.max_value = maximum
	spin.value = current
	parent.add_child(spin)
	return spin


func _industry(pawn: Dictionary) -> void:
	_button(panel_body, "제작대 건설", _set_tool.bind("build:workbench"))
	if engine_mode == "rworld":
		var sp_id := str(pawn.get("id", "")) if not pawn.is_empty() else ""
		var eq_row := _row(panel_body)
		_button(eq_row, "전설 강화복·소총", _command.bind("equipSpacer", {"id": sp_id, "quality": "Legendary"}))
		_button(eq_row, "에너지 방어막 벨트", _command.bind("equipShield", {"id": sp_id, "quality": "Masterwork"}))
		var mg_row := _row(panel_body)
		_button(mg_row, "미니건·저격소총 분대", _command.bind("minigunSquad", {}))
		_button(mg_row, "영양 죽 배급·급식!", _command.bind("eatPaste", {"targetId": sp_id}))
		_live(panel_body, func() -> String:
			return "고급 부품 %d개 · 방어막 벨트 %d개 · 연구 배율 %d%%\n수제 맥주 %d병 · 암브로시아 %d개 · 화학연료 %d" % [int(state.get("spacerCompCount", 0)), int(state.get("shieldBeltCount", 0)), int(round(float(state.get("researchSpeedFactor", 1.0)) * 100.0)), int(state.get("beerCount", 0)), int(state.get("ambrosiaCount", 0)), int(state.get("chemfuelCount", 0))], ACCENT, 13)
		var fab_row := _row(panel_body, 5)
		_button(fab_row, "첨단 조립실", _command.bind("hitechLab", {}))
		_button(fab_row, "+고급부품", _command.bind("fabricateSpacer", {"itemDef": "ComponentSpacer"}))
		_button(fab_row, "+바이오닉팔", _command.bind("fabricateSpacer", {"itemDef": "BionicArm"}))
		var nt_row := _row(panel_body, 5)
		_button(nt_row, "신경훈련(제작+6·전설★)", _command.bind("neurotrainer", {"targetId": sp_id, "skill": "Crafting"}))
		_button(nt_row, "신경훈련(사격+6·광란★)", _command.bind("neurotrainer", {"targetId": sp_id, "skill": "Shooting"}))
		var brew_row := _row(panel_body)
		_button(brew_row, "양조장·기념비 완공", _command.bind("setupBreweryTomb", {}))
		_button(brew_row, "맥주·암브로시아 건배!", _command.bind("beerToast", {}))
	for id in catalog.get("recipes", {}):
		var recipe: Dictionary = catalog.recipes[id]
		var bill: Dictionary = state.industry.bills[id]
		_line()
		_text(panel_body, "%s · %s" % [recipe.label, _cost(recipe.cost)], 15, PAPER, true)
		_text(panel_body, recipe.description, 14, MUTED, true)
		_live(panel_body, func() -> String:
			var current: Dictionary = state.industry.bills[id]
			return "%s %d · 창고 %d%s" % ["남은 주문" if current.mode == "count" else "유지 목표", current.target, state.resources[id], " · 일시 정지" if current.paused else ""], GREEN)
		var row := _row(panel_body, 4)
		var mode := OptionButton.new()
		mode.add_item("횟수")
		mode.add_item("유지")
		mode.select(0 if bill.mode == "count" else 1)
		row.add_child(mode)
		var count := _number(row, 0, 99, int(bill.target))
		_button(row, "적용", func() -> void:
			_command("bill", {"recipeId": id, "mode": "count" if mode.selected == 0 else "maintain", "target": int(count.value), "paused": false}))
		_button(row, "정지/재개", _toggle_bill.bind(id))
		if not pawn.is_empty():
			var character: String = pawn.id
			var slot: String = catalog.equipment[id].slot
			var gear := _row(panel_body)
			_button(gear, pawn.name + " 장착", _command.bind("equip", {"id": character, "item": id}))
			_button(gear, "해제", _command.bind("unequip", {"id": character, "slot": slot}))
			_live(panel_body, func() -> String:
				var worn: Variant = _pawn(character).equipment.get(slot)
				return "장착: %s" % (_resource_name(worn) if worn is String else "없음"))


func _toggle_bill(id: String) -> void:
	var bill: Dictionary = state.industry.bills[id]
	_command("bill", {"recipeId": id, "mode": bill.mode, "target": bill.target, "paused": not bill.paused})


func _trade() -> void:
	_live(panel_body, _trade_status, ACCENT, 17)
	_text(panel_body, "구매품과 판매 대금은 상인 발밑에 놓입니다. 창고로 운반한 뒤 사용할 수 있습니다.", 14, MUTED, true)
	var item := OptionButton.new()
	var prices: Dictionary = catalog.get("trade_prices", {})
	var ids := prices.keys()
	for id in ids:
		item.add_item(_resource_name(id))
	if ids.is_empty():
		return
	panel_body.add_child(item)
	var row := _row(panel_body)
	var count := _number(row, 1, 100, 1)
	for pair in [["buy", "구매"], ["sell", "판매"]]:
		var side: String = pair[0]
		_button(row, pair[1], func() -> void: _trade_order(side, ids[item.selected], int(count.value)))
	_live(panel_body, func() -> String:
		var id: String = ids[item.selected]
		var trader: Variant = state.trade.visitor
		var trader_stock: int = int(trader.stock.get(id, 0)) if trader is Dictionary else 0
		var sell_price: Variant = prices[id].sell
		var sale := "판매 불가" if sell_price == null else "판매 %d" % sell_price
		return "구매 %d · %s\n상인 재고 %d · 창고 재고 %d" % [prices[id].buy, sale, trader_stock, state.resources[id]])
	if engine_mode == "rworld":
		_line()
		_text(panel_body, "외교 세력 (Factions)", 17, ACCENT)
		for f in state.get("factions", []):
			var fid: String = str(f.get("id", ""))
			var frow := _row(panel_body, 6)
			var flbl := _live(frow, func() -> String:
				for cur_f in state.get("factions", []):
					if str(cur_f.get("id", "")) == fid:
						var rel_ko: String = {"Ally": "동맹", "Neutral": "중립", "Hostile": "적대"}.get(str(cur_f.get("relation", "Neutral")), "중립")
						return "%s  %+d (%s)" % [str(cur_f.get("label", fid)), int(cur_f.get("goodwill", 0)), rel_ko]
				return fid, PAPER, 13)
			flbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			flbl.autowrap_mode = TextServer.AUTOWRAP_OFF
			flbl.clip_text = true
			if not bool(f.get("permanentEnemy", false)):
				var gbtn := _button(frow, "선물", _command.bind("giftFaction", {"faction": fid, "silver": 100}))
				gbtn.tooltip_text = "은화 100으로 우호도 +20"
		_line()
		_text(panel_body, "궤도 무역선 · 수송 포드 (Orbital & Pods)", 17, ACCENT)
		_live(panel_body, func() -> String:
			var orb: Dictionary = state.get("orbitalShip", {})
			var orb_str := str(orb.get("name", "교신 대기 중")) if not orb.is_empty() else "궤도 통신 대기 중"
			return "%s\n보유 화학연료: %d (발사당 50 소모)" % [orb_str, int(state.get("chemfuelCount", 0))], GREEN, 13)
		var orb_row := _row(panel_body)
		_button(orb_row, "궤도 무역선 호출", _command.bind("hailOrbital", {}))
		_button(orb_row, "머팔로 유랑상단 방문!", _command.bind("muffaloCaravan", {}))
		_button(panel_body, "동맹 군사지원 긴급 호출! (강하 특공대 4명 · 우호도 -25)", _command.bind("militaryAid", {"x": 22, "y": 13}))
		_button(panel_body, "수송 포드 발사! (외지인 시민 정착지)", _command.bind("launchPod", {"destNodeId": "outlander", "destName": "외지인 시민 정착지"}))
		_line()
		_text(panel_body, "월드 상단 파견 (Caravan)", 17, ACCENT)
		_button(panel_body, "외지인 정착지로 상단 파견", _command.bind("caravan", {"destName": "외지인 시민 정착지", "distance": 2.5}))
		_live(panel_body, func() -> String:
			var cvs: Array = state.get("caravans", [])
			if cvs.is_empty():
				return "현재 파견된 월드 상단이 없습니다."
			var lines := PackedStringArray()
			for cv in cvs:
				var st := "도착 완료" if bool(cv.get("arrived", false)) else "이동 중 %d%%" % int(round(float(cv.get("progress", 0.0)) * 100.0))
				lines.append("• %s (%d명) · %s" % [str(cv.get("destName", "")), int(cv.get("pawns", 1)), st])
			return "\n".join(lines), GREEN, 13)


func _trade_status() -> String:
	var trader: Variant = state.trade.visitor
	if not trader is Dictionary:
		return "다음 방문까지 %.0f초" % maxf(0, state.trade.nextVisitAt - state.time)
	var phase: String = {"arriving": "이동 중", "trading": "교역 중", "leaving": "떠나는 중"}.get(trader.phase, "")
	return "%s · %s · 은화 %d" % [trader.name, phase, trader.silver]


func _trade_order(side: String, id: String, count: int) -> void:
	var trader: Variant = state.trade.visitor
	if trader is Dictionary:
		_command("trade", {"traderId": trader.id, "side": side, "type": id, "count": count})
	else:
		_notice("방문 상인이 도착하면 교역할 수 있습니다.", ACCENT)


func _journal() -> void:
	_live(panel_body, func() -> String:
		var lines := PackedStringArray()
		for entry in state.logs.slice(0, 20):
			lines.append("%05.1f  %s\n%s" % [entry.time, entry.title, entry.text])
		return "\n\n".join(lines))


func _menu_action(id: int) -> void:
	match id:
		0: runtime.request("save", {"path": _active_save_path()})
		1:
			_set_speed(0)
			runtime.request("load", {"path": _active_save_path()})
		2, 3:
			_set_speed(0)
			file_dialog.file_mode = FileDialog.FILE_MODE_OPEN_FILE if id == 2 else FileDialog.FILE_MODE_SAVE_FILE
			file_dialog.current_file = "" if id == 2 else "frontier-colony.json"
			file_dialog.popup_centered_ratio(0.65)
		4: _new_dialog()
		5: _help_dialog()
		6:
			auto_pause = not auto_pause
			settlement_menu.get_popup().set_item_checked(6, auto_pause)
		7:
			_attach_runtime("web_v4" if engine_mode == "rworld" else "rworld", true)
		8:
			if engine_mode == "rworld":
				_command("raid", {"points": 130.0})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		9:
			if engine_mode == "rworld":
				_command("spawnTrader", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		10:
			if engine_mode == "rworld":
				_command("ignite", {"x": 10, "y": 10, "size": 0.85})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		11:
			if rworld_audio != null:
				var is_muted := rworld_audio.toggle_mute()
				_notice("사운드를 음소거했습니다." if is_muted else "사운드를 켰습니다.", GREEN)
		12:
			if engine_mode == "rworld":
				var cur_w := str(state.get("weather", "clear"))
				var next_w := "Rain" if cur_w == "clear" else ("SnowHard" if cur_w == "rain" else "Clear")
				_command("weather", {"kind": next_w})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		13:
			if engine_mode == "rworld":
				var pid := str(selected[0]) if not selected.is_empty() else ""
				_command("disease", {"id": pid, "defName": "Flu"})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		14:
			if engine_mode == "rworld":
				_command("mechRaid", {"points": 240.0})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		15:
			if engine_mode == "rworld":
				var tx := 24
				var ty := 13
				var rs: Array = state.get("raiders", [])
				if not rs.is_empty():
					tx = int(floor(float(rs[0].get("x", 24))))
					ty = int(floor(float(rs[0].get("y", 13))))
				_command("fireMortar", {"x": tx, "y": ty})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		16:
			if engine_mode == "rworld":
				_command("capture", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		17, 18, 19:
			if engine_mode == "rworld":
				var bmap := {17: "Desert", 18: "IceSheet", 19: "TemperateForest"}
				board.world_map_open = false
				if world_button != null:
					world_button.set_pressed_no_signal(false)
					world_button.text = "월드맵"
				_command("switchBiome", {"biome": bmap[id]})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		20:
			if engine_mode == "rworld":
				var next_hr := 12 if float(state.get("skyGlow", 0.85)) < 0.5 else 22
				_command("setHour", {"hour": next_hr})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		21:
			if engine_mode == "rworld":
				_command("assembleShip", {"x": 24, "y": 10})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		22:
			if engine_mode == "rworld":
				board.overlay = "beauty"
				_command("luxuryRoom", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		23:
			if engine_mode == "rworld":
				_command("breachAncient", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		24:
			if engine_mode == "rworld":
				var pid := str(selected[0]) if not selected.is_empty() else ""
				_command("equipSpacer", {"id": pid, "quality": "Legendary"})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		25:
			if engine_mode == "rworld":
				_command("harnessGeothermal", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		26:
			if engine_mode == "rworld":
				_command("buildGreenhouse", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		27:
			if engine_mode == "rworld":
				_command("infestation", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		28:
			if engine_mode == "rworld":
				_command("marriage", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		29:
			if engine_mode == "rworld":
				_command("hailOrbital", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		30:
			if engine_mode == "rworld":
				_command("launchPod", {"destNodeId": "outlander", "destName": "외지인 시민 정착지"})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		31:
			if engine_mode == "rworld":
				_command("psychicShip", {"x": 26, "y": 9})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		32:
			if engine_mode == "rworld":
				_command("setupBreweryTomb", {})
				_command("beerToast", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		33:
			if engine_mode == "rworld":
				board.overlay = "deep_ore"
				_command("deepMining", {})
				_command("drillOre", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		34:
			if engine_mode == "rworld":
				_command("windTurbine", {})
				var next_c := "" if str(state.get("gameCondition", "")) == "Eclipse" else "Eclipse"
				_command("spaceCondition", {"condition": next_c})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		35:
			if engine_mode == "rworld":
				_command("heavyTurrets", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		36:
			if engine_mode == "rworld":
				_command("thrumbo", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		37:
			if engine_mode == "rworld":
				_command("boomalopeSetup", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		38:
			if engine_mode == "rworld":
				var next_tf := "" if str(state.get("gameCondition", "")) == "ToxicFallout" else "ToxicFallout"
				_command("spaceCondition", {"condition": next_tf})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		39:
			if engine_mode == "rworld":
				var pid9 := str(selected[0]) if not selected.is_empty() else ""
				_command("hitechLab", {})
				_command("equipShield", {"id": pid9, "quality": "Masterwork"})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		40:
			if engine_mode == "rworld":
				_command("podCrashRefugee", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		41:
			if engine_mode == "rworld":
				_command("mechCluster", {"x": 26, "y": 12})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		42:
			if engine_mode == "rworld":
				_command("orbitalBeam", {"x": 26, "y": 12})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		43:
			if engine_mode == "rworld":
				_command("biofuelPlant", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		44:
			if engine_mode == "rworld":
				board.overlay = "temperature"
				_command("passiveCoolers", {})
				_command("spaceCondition", {"condition": "HeatWave"})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		45:
			if engine_mode == "rworld":
				board.overlay = "power"
				_command("watermillBridge", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		46:
			if engine_mode == "rworld":
				_command("pirateSiege", {"x": 30, "y": 9})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		47:
			if engine_mode == "rworld":
				tabs.current_tab = 5
				_command("supplySerums", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		48:
			if engine_mode == "rworld":
				_command("manhunterPack", {"species": "Warg", "count": 5})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		49:
			if engine_mode == "rworld":
				_command("breacherRaid", {"x": 27, "y": 10})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		50:
			if engine_mode == "rworld":
				_command("equipRockets", {})
				_command("heavyRocket", {"mode": "doomsday", "x": 27, "y": 10})
				_command("orbitalBombardment", {"x": 27, "y": 12})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		51:
			if engine_mode == "rworld":
				_command("archotechRelics", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		52:
			if engine_mode == "rworld":
				_command("flashstorm", {"x": 24, "y": 15, "strikes": 5})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		53:
			if engine_mode == "rworld":
				_command("rocketswarmBattery", {})
				_command("centerDropRaid", {"x": 23, "y": 13})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		54:
			if engine_mode == "rworld":
				_command("supplyTactical", {})
				_command("fireMortar", {"x": 26, "y": 12, "shellType": "Shell_EMP"})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		55:
			if engine_mode == "rworld":
				var pid13 := str(selected[0]) if not selected.is_empty() else ""
				_command("supplyTactical", {})
				_command("neurotrainer", {"targetId": pid13, "skill": "Crafting"})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		56:
			if engine_mode == "rworld":
				_command("spaceCondition", {"condition": "VolcanicWinter"})
				_command("alphabeavers", {"count": 5})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		57:
			if engine_mode == "rworld":
				_command("meleeSmokepop", {})
				_command("popSmoke", {"x": 22.0, "y": 13.5})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		58:
			if engine_mode == "rworld":
				_command("iedMinefield", {"x": 23, "y": 12})
				_command("fireMortar", {"x": 27, "y": 13, "shellType": "Shell_AntigrainWarhead"})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		59:
			if engine_mode == "rworld":
				_command("warBeasts", {})
				_command("muffaloCaravan", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		60:
			if engine_mode == "rworld":
				_command("foilHelmets", {})
				_command("spaceCondition", {"condition": "Aurora"})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		61:
			if engine_mode == "rworld":
				_command("longRangeScanner", {"mineral": "Gold"})
				_command("mineralExpedition", {"mineral": "Gold"})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		62:
			if engine_mode == "rworld":
				tabs.current_tab = 5
				var pid15 := str(selected[0]) if not selected.is_empty() else ""
				_command("drugLab", {})
				_command("takeDrug", {"drug": "GoJuice", "targetId": pid15})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		63:
			if engine_mode == "rworld":
				_command("firefoamPacks", {})
				_command("infernoRaid", {"x": 25, "y": 13})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		64:
			if engine_mode == "rworld":
				_command("militaryAid", {"x": 22, "y": 13})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		65:
			if engine_mode == "rworld":
				_command("meteoriteFall", {"x": 24, "y": 15, "oreDef": "MineableSilver"})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		66:
			if engine_mode == "rworld":
				var pid16 := str(selected[0]) if not selected.is_empty() else ""
				_command("pasteDispenser", {"x": 10, "y": 17})
				_command("eatPaste", {"targetId": pid16})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		67:
			if engine_mode == "rworld":
				_command("minigunSquad", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		68:
			if engine_mode == "rworld":
				_command("defoliatorShip", {"x": 27, "y": 11})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		69:
			if engine_mode == "rworld":
				tabs.current_tab = 5
				_command("sterileHospital", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		70:
			if engine_mode == "rworld":
				_command("stonecutterFort", {})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		71:
			if engine_mode == "rworld":
				_command("cqbSquad", {})
				_command("throwMolotov", {"x": 24, "y": 13})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		72:
			if engine_mode == "rworld":
				_command("tribalRaid", {"count": 7, "x": 26, "y": 13})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		73:
			if engine_mode == "rworld":
				tabs.current_tab = 4
				_command("reaShowcase", {"preset": "aurora_water"})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		74:
			if engine_mode == "rworld":
				tabs.current_tab = 4
				_command("reaShowcase", {"preset": "shield_orbital_beam"})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		75:
			if engine_mode == "rworld":
				tabs.current_tab = 4
				_command("reaShowcase", {"preset": "fire_glow_heatwave"})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		76:
			if engine_mode == "rworld":
				tabs.current_tab = 4
				_command("reaShowcase", {"preset": "solarflare_emp_inspector"})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		77:
			if engine_mode == "rworld":
				tabs.current_tab = 4
				_command("reaShowcase", {"preset": "weather_fog_gas"})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		78:
			if engine_mode == "rworld":
				tabs.current_tab = 4
				_command("reaShowcase", {"preset": "psychic_sun_shadow"})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		79:
			if engine_mode == "rworld":
				tabs.current_tab = 4
				_command("reaShowcase", {"preset": "parity_audit"})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		80:
			if engine_mode == "rworld":
				tabs.current_tab = 4
				_command("regenMap", {"biome": "TemperateForest", "hilliness": "Mountainous", "seed": 424242, "river": true, "caves": true})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		81:
			if engine_mode == "rworld":
				tabs.current_tab = 4
				_command("regenMap", {"biome": "Desert", "hilliness": "LargeHills", "seed": 771234, "river": true, "caves": true})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		82:
			if engine_mode == "rworld":
				tabs.current_tab = 4
				_command("regenMap", {"biome": "BorealForest", "hilliness": "SmallHills", "seed": 995511, "river": true, "caves": false})
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)
		83:
			if engine_mode == "rworld":
				tabs.current_tab = 4
				_command("regenMap", {"biome": "TropicalRainforest", "hilliness": "Mountainous", "seed": 318822, "river": true, "caves": true})
				_overlay("mapgen")
			else:
				_notice("R_world 네이티브 모드에서만 사용할 수 있습니다.", ACCENT)


func _file_chosen(path: String) -> void:
	runtime.request("load" if file_dialog.file_mode == FileDialog.FILE_MODE_OPEN_FILE else "save", {"path": path})


func _new_dialog() -> void:
	_set_speed(0)
	var dialog := ConfirmationDialog.new()
	dialog.title = "새 정착지"
	dialog.dialog_text = "새 게임을 시작하면 현재 진행이 바뀝니다. 자동 저장은 새 게임을 진행한 뒤 갱신됩니다."
	dialog.ok_button_text = "표준"
	dialog.cancel_button_text = "취소"
	dialog.add_button("여유", true, "relaxed")
	dialog.confirmed.connect(func() -> void: _start("standard"); dialog.queue_free())
	dialog.custom_action.connect(func(_action: String) -> void: _start("relaxed"); dialog.queue_free())
	dialog.canceled.connect(dialog.queue_free)
	add_child(dialog)
	dialog.popup_centered()


func _help_dialog() -> void:
	var dialog := AcceptDialog.new()
	dialog.title = "조작 안내"
	dialog.dialog_text = "Space │ 정지 / 재개     1–3 │ 1× / 3× / 6×\n가운데 버튼 드래그 │ 이동     휠 │ 확대·축소\nShift+클릭 │ 여러 주민 선택     R │ 징집 전환\n징집 후 지도 클릭 │ 이동 / 공격     X │ 사수\n비징집 주민 선택 후 우클릭 │ 우선 작업\nCtrl+S │ 저장     Esc │ 선택 모드\n\n동쪽 (27,16)과 남쪽 (23,19) 틈을 닫고 세 번째 침대를 지으세요."
	dialog.confirmed.connect(dialog.queue_free)
	dialog.canceled.connect(dialog.queue_free)
	add_child(dialog)
	dialog.popup_centered()


func _unhandled_key_input(event: InputEvent) -> void:
	if not event is InputEventKey or not event.pressed or event.echo:
		return
	match event.keycode:
		KEY_SPACE: _set_speed(previous_speed if speed == 0 else 0)
		KEY_1: _set_speed(1)
		KEY_2: _set_speed(3)
		KEY_3: _set_speed(6)
		KEY_ESCAPE, KEY_Q: _set_tool("select")
		KEY_R: _draft()
		KEY_X: _hold()
		KEY_F: board.center_colony()
		KEY_G: _toggle_grid()
		KEY_T: _overlay("temperature")
		KEY_P: _overlay("power")
		KEY_H: _help_dialog()
		KEY_J: tabs.current_tab = 3
		KEY_C: tabs.current_tab = 5
		KEY_L: tabs.current_tab = 6
		KEY_I: tabs.current_tab = 7
		KEY_O: tabs.current_tab = 8
		KEY_A:
			if event.ctrl_pressed:
				_select_all()
		KEY_S:
			if event.ctrl_pressed:
				runtime.request("save", {"path": _active_save_path()})
