extends SceneTree

var game: Control
var last_action := ""
var last_result: Dictionary = {}
var checks := 0
var failures := 0


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	var save_path := "user://rworld-ui-smoke-%d.json" % OS.get_process_id()
	game = load("res://main.tscn").instantiate()
	root.add_child(game)
	game._attach_runtime("rworld", false)
	game.runtime.command_finished.connect(_record)
	game.runtime.failed.connect(func(msg: String) -> void: _check(false, msg))
	game._start("standard")
	await _wait("start")
	_check(game.engine_mode == "rworld" and game.state.get("engineMode") == "rworld", "main.tscn R_world 네이티브 엔진 시작")
	_check(game.state.get("colonists", []).size() == 3 and game.catalog.get("buildings", {}).has("solar"), "R_world Defs 한국어 카탈로그 및 주민 3명 로드")

	# Verify extracted PNG sprite resolution on ColonyBoard
	var solar_tex: Texture2D = game.board._sprite_for_def("SolarGenerator")
	_check(solar_tex != null and solar_tex.get_width() > 0, "ColonyBoard 추출 PNG 스프라이트(SolarGenerator) 로드 확인")

	# Place blueprint via map click & drag growing zone
	game._set_tool("build:workbench")
	game.board.tile_clicked.emit(Vector2i(12, 15), MOUSE_BUTTON_LEFT, false)
	await _wait("command")
	_check(last_result.get("ok", false), "지도 클릭으로 R_world 제작 작업대(TableButcher) 청사진 배치")

	game._set_tool("farm")
	game.board.zone_dragged.emit(Vector2i(15, 16), Vector2i(16, 17))
	await _wait("command")
	_check(last_result.get("ok", false), "경작 구역 드래그 지정")

	# Step simulation via runtime tick
	game.runtime.request("tick", {"seconds": 10.0})
	await _wait("tick")
	_check(float(game.state.get("time", 0.0)) >= 9.9, "R_world 네이티브 시간 진행 (%.1fs)" % float(game.state.get("time", 0.0)))

	# Render all 10 management tabs cleanly
	for index in range(game.tabs.tab_count):
		game.tabs.current_tab = index
		await process_frame
		_check(game.panel_body.get_child_count() >= 2, "R_world 관리 탭 렌더링 %s" % game.tabs.get_tab_title(index))

	# Draft and group move via 8-way A*
	game._select_all()
	game._draft()
	for _i in range(3):
		await _wait("command")
	_check(game._drafted_ids().size() == 3, "R_world 전원 선택 후 징집")
	game.board.tile_clicked.emit(Vector2i(13, 13), MOUSE_BUTTON_RIGHT, false)
	await _wait("command")
	_check(last_result.get("ok", false) and int(last_result.get("count", 0)) == 3, "우클릭 8방향 A* 대형 이동")

	# Save and reload JSON
	var saved_time := float(game.state.get("time", 0.0))
	game.runtime.request("save", {"path": save_path})
	await _wait("save")
	_check(last_result.get("ok", false), "R_world UI JSON 저장")
	game.runtime.request("tick", {"seconds": 5.0})
	await _wait("tick")
	game.runtime.request("load", {"path": save_path})
	await _wait("load")
	_check(last_result.get("ok", false) and is_equal_approx(float(game.state.get("time", 0.0)), saved_time), "R_world UI JSON 불러오기 및 시간 복원")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(save_path))

	print("R_world UI smoke: %d checks, %d failures" % [checks, failures])
	quit(0 if failures == 0 else 1)


func _wait(action: String) -> void:
	var began := Time.get_ticks_msec()
	while last_action != action and Time.get_ticks_msec() - began < 10000:
		await process_frame
	if last_action != action:
		_check(false, "%s 응답 시간 초과" % action)
		quit(1)
	last_action = ""


func _record(action: String, result: Dictionary) -> void:
	last_action = action
	last_result = result


func _check(condition: bool, label: String) -> void:
	checks += 1
	if not condition:
		failures += 1
		printerr("[FAIL] %s" % label)
	else:
		print("[PASS] %s" % label)
