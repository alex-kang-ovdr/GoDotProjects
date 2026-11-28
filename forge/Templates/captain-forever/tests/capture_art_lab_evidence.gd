extends SceneTree

const OUT_DIR := "C:/Users/taru0/.gemini/antigravity/brain/d187cf6f-bba1-45b3-b813-69c7ddbdde4b/scratch/rai-art-bulkhead-test"

func _initialize() -> void:
	call_deferred("_run")

func _save(name: String) -> void:
	RenderingServer.force_draw(false)
	var img := root.get_texture().get_image()
	img.save_png(OUT_DIR + "/" + name)
	print("ART_SHOT_OK " + name + " " + str(img.get_size()))

func _run() -> void:
	DirAccess.make_dir_recursive_absolute(OUT_DIR)
	root.size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND

	var lab := (load("res://scenes/bulkhead_art_lab_mode.tscn") as PackedScene).instantiate() as BulkheadArtLabMode
	root.add_child(lab)
	for _i in 4: await process_frame

	# 1) B01 리벳 강판 + D01 표준 방화문 | 2.2x 확대 | 경량 라이트 그리드 프로브 + 절제된 근거리 화재·경고등 포인트 라이트
	lab.reset_default_shader_params()
	lab.browsing_tab = "bulkhead"
	lab.select_bulkhead("B01")
	lab.select_door("D01")
	lab.set_preview_zoom(2.2)
	lab.fire_enabled = true
	lab.alarm_enabled = true
	lab.show_probe_debug = false
	lab.show_normal_debug = false
	lab.sim_time = 0.22 # 경고등 펄스 피크 부근
	lab.step_preview(0.02)
	for _f1 in 4: await process_frame
	_save("art_01_b01_d01_fire_alarm_2x.png")

	# 2) B03 텅스텐 골드 + D03 초합금 금고 도어 | 라이트 그리드 프로브(9x5) 디버그 오버레이 + 근거리 반경 링 확인!
	lab.select_bulkhead("B03")
	lab.select_door("D03")
	lab.set_shader_param("bump_strength", 1.35)
	lab.set_shader_param("probe_strength", 0.85)
	lab.set_shader_param("fire_intensity", 0.92)
	lab.set_shader_param("alarm_intensity", 0.98)
	lab.show_probe_debug = true
	lab.show_normal_debug = false
	lab.sim_time = 0.24
	lab.step_preview(0.02)
	for _f2 in 4: await process_frame
	_save("art_02_b03_d03_tungsten_shader_boost.png")

	# 3) 도어 10종 탭 활성 + B06 방독 기밀 + D05 바이오 격리문 (절제된 근거리 포인트 라이팅)
	lab.reset_default_shader_params()
	lab.browsing_tab = "door"
	lab.select_bulkhead("B06")
	lab.select_door("D05")
	lab.sim_time = 0.24
	lab.step_preview(0.02)
	for _f3 in 4: await process_frame
	_save("art_03_b06_d05_door_tab_bio_seal.png")

	# 4) 빌드모드 정확 1:1 타일 규격 (1 CELL = 42px, 1.0x) — B10 크리스탈 방벽 + D06 플라즈마 역장 게이트
	lab.browsing_tab = "bulkhead"
	lab.select_bulkhead("B10")
	lab.select_door("D06")
	lab.set_preview_zoom(1.0)
	lab.sim_time = 0.22
	lab.step_preview(0.02)
	for _f4 in 4: await process_frame
	_save("art_04_b10_d06_buildmode_1to1_42px.png")

	# 5) 범프맵(Normal Map) 디버그 뷰 ON (2.2x) — 회전 변환된 월드 탄젠트 노멀맵 직접 확인!
	lab.select_bulkhead("B02")
	lab.select_door("D10")
	lab.set_preview_zoom(2.2)
	lab.set_shader_param("bump_strength", 1.45)
	lab.show_probe_debug = false
	lab.show_normal_debug = true
	lab.step_preview(0.02)
	for _f5 in 4: await process_frame
	_save("art_05_b02_d10_normal_bump_debug.png")

	# 7) 정전 + 크루 주변광 실험 프리셋 (어두운 함내에서 크루 주변광 + 근거리 화재/경고등만 켜진 상태)
	lab.show_normal_debug = false
	lab.show_probe_debug = false
	lab.select_bulkhead("B01")
	lab.select_door("D02")
	lab.apply_lighting_preset("blackout_crew")
	lab.set_preview_zoom(2.2)
	lab.sim_time = 0.24
	lab.step_preview(0.02)
	for _f7 in 4: await process_frame
	_save("art_07_blackout_crew_light.png")

	# 6) 선택한 시안(B03 + D03)을 전역 적용한 인게임 승조원 전투실(CrewCombatLabMode) 실렌더링 연동 검증
	lab.show_normal_debug = false
	lab.select_bulkhead("B03")
	lab.select_door("D03")
	lab.apply_selection_globally()
	lab.queue_free()
	await process_frame

	var cc := (load("res://scenes/crew_combat_lab_mode.tscn") as PackedScene).instantiate() as CrewCombatLabMode
	root.add_child(cc)
	for _c1 in 3: await process_frame
	cc.door_locked = true
	cc.bio_gas_active = true
	cc.fire_active = true
	cc.barriers.clear()
	cc._custom_barriers_dirty = true
	cc.install_barrier(Vector2i(2, 0), Vector2i(3, 0), "wall", 3, true)
	cc.install_barrier(Vector2i(2, 1), Vector2i(3, 1), "fire_door", 3, true)
	cc.install_barrier(Vector2i(2, 2), Vector2i(3, 2), "wall", 3, true)
	cc.install_barrier(Vector2i(5, 0), Vector2i(6, 0), "wall", 3, true)
	cc.install_barrier(Vector2i(5, 1), Vector2i(6, 1), "fire_door", 3, true)
	cc.install_barrier(Vector2i(5, 2), Vector2i(6, 2), "wall", 3, true)
	cc.set_matchup("mantis", "rock")
	for _cs in 14:
		cc.step_combat(0.1)
	cc.arena.queue_redraw()
	for _c2 in 4: await process_frame
	_save("art_06_ingame_combat_applied_b03_d03.png")

	BulkheadArtAssets.set_active_styles("B01", "D01", true)
	cc.queue_free()
	await process_frame
	print("ALL_ART_LAB_SHOTS_DONE")
	quit(0)
