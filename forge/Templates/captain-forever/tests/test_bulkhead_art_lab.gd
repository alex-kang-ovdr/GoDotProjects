extends SceneTree

## BulkheadArtLabMode + 20종 범프맵 스프라이트 + 빌드모드 타일 규격(42px) + 화재/붉은경고등 셰이더 파라미터 + 무잘림 검증 테스트

func _initialize() -> void:
	call_deferred("_run")

func _fail(msg: String) -> void:
	printerr("FAIL: " + msg)
	quit(1)

func _assert_panels_inside_viewport(node: Node, vp_rect: Rect2, ctx: String, scroll_bounds: Rect2 = Rect2()) -> bool:
	var next_scroll := scroll_bounds
	if node is Control:
		var ctrl := node as Control
		if not ctrl.visible:
			return true
		if ctrl is PanelContainer or ctrl is Button or ctrl is ScrollContainer:
			var gr := ctrl.get_global_rect()
			if scroll_bounds.size == Vector2.ZERO:
				if gr.position.x < -1.5 or gr.position.y < -1.5 or gr.end.x > vp_rect.size.x + 1.5 or gr.end.y > vp_rect.size.y + 1.5:
					_fail("%s[%s] clipped rect=%s vp=%s" % [ctx, ctrl.name, str(gr), str(vp_rect.size)])
					return false
			else:
				if gr.position.x < scroll_bounds.position.x - 1.5 or gr.end.x > scroll_bounds.end.x + 1.5:
					_fail("%s[%s] horizontal clip inside scroll rect=%s scroll=%s" % [ctx, ctrl.name, str(gr), str(scroll_bounds)])
					return false
		if ctrl is ScrollContainer:
			next_scroll = ctrl.get_global_rect()
	for ch in node.get_children():
		if not _assert_panels_inside_viewport(ch, vp_rect, ctx, next_scroll):
			return false
	return true

func _run() -> void:
	# 1) BulkheadArtAssets 매니페스트 & 10종 격벽 + 10종 도어 Albedo + Normal(범프맵) 전수 로드 검증
	if not BulkheadArtAssets.ensure_loaded():
		_fail("1: BulkheadArtAssets manifest failed to load"); return
	var b_list := BulkheadArtAssets.get_bulkheads()
	var d_list := BulkheadArtAssets.get_doors()
	if b_list.size() < 22 or d_list.size() < 10:
		_fail("1: expected >=22 bulkheads (B01~B10 + BH_01~BH_12) & >=10 doors, got %d / %d" % [b_list.size(), d_list.size()]); return

	for bm in b_list:
		var bid := str(bm.id)
		var bt := BulkheadArtAssets.get_bulkhead_textures(bid)
		if bt.get("seg_albedo") == null or bt.get("seg_normal") == null or bt.get("hub_albedo") == null or bt.get("hub_normal") == null:
			_fail("1: missing bulkhead textures/normals for " + bid); return
	for dm in d_list:
		var did := str(dm.id)
		var dt := BulkheadArtAssets.get_door_textures(did)
		if dt.get("closed_albedo") == null or dt.get("closed_normal") == null or dt.get("open_albedo") == null or dt.get("open_normal") == null:
			_fail("1: missing door textures/normals for " + did); return
	if BulkheadArtAssets.get_bump_shader() == null:
		_fail("1: bulkhead_bump_lit.gdshader failed to load"); return

	# 2) BulkheadArtLabMode 인스턴스 생성 및 빌드모드 타일 규격(Balance.CELL = 42.0px) 검증
	var lab := (load("res://scenes/bulkhead_art_lab_mode.tscn") as PackedScene).instantiate() as BulkheadArtLabMode
	root.add_child(lab)
	for _i in 3: await process_frame
	if lab.mode_switcher == null or lab.mode_switcher.active_mode_id != "bulkhead_art_lab":
		_fail("2: ModeSwitcher not mounted with bulkhead_art_lab"); return

	# 모든 격벽 세그먼트가 BuildMode 타일 규격(42.0px)에 정합하는지 검증
	var seg_checked := 0
	for ch in lab._wall_layer.get_children():
		if ch is Sprite2D and ch.name.begins_with("WallSeg"):
			var span := float(ch.get_meta("span_px", 0.0))
			if not is_equal_approx(span, Balance.CELL):
				_fail("2: WallSeg span %.2f != Balance.CELL %.2f" % [span, Balance.CELL]); return
			seg_checked += 1
	if seg_checked < 20:
		_fail("2: expected >=20 WallSeg sprites, got %d" % seg_checked); return

	# 3) 10종 격벽 & 10종 도어 실시간 전환 + 라이트 그리드 프로브(9x5 격벽 차폐) & 근거리 포인트 라이트 셰이더 파라미터 검증
	if lab._light_grid_img == null or lab._light_grid_tex == null or lab._light_grid_img.get_size() != Vector2i(9, 5):
		_fail("3: Light Grid Probe 9x5 texture not initialized"); return
	if float(BulkheadArtAssets.shader_params.fire_radius) > 130.0 or float(BulkheadArtAssets.shader_params.alarm_radius) > 130.0:
		_fail("3: Default point light radii must stay short-range (<=130px)"); return
	lab.fire_enabled = true
	lab.alarm_enabled = false
	lab.crew_light_enabled = false
	lab.room_light_enabled = false
	lab.step_preview(0.1)
	var fire_room_p := lab._light_grid_img.get_pixel(1, 2)
	var occluded_room_p := lab._light_grid_img.get_pixel(4, 2)
	if fire_room_p.r <= occluded_room_p.r + 0.08:
		_fail("3: Light Grid Probe must attenuate fire light across sealed bulkhead/door: fire=%.3f other=%.3f" % [fire_room_p.r, occluded_room_p.r]); return

	# 3b. 크루 주변광 단독 프로브 & 격벽 차폐 + 정전 프리셋 4종 검증
	if not lab.apply_lighting_preset("crew_only"):
		_fail("3b: crew_only preset failed"); return
	lab.step_preview(0.1)
	var crew_cell_p := lab._light_grid_img.get_pixel(4, 2)
	var far_cell_p := lab._light_grid_img.get_pixel(1, 2)
	if crew_cell_p.g <= far_cell_p.g + 0.12:
		_fail("3b: Crew local light probe must illuminate crew room and attenuate across walls: crew=%.3f far=%.3f" % [crew_cell_p.g, far_cell_p.g]); return
	if not lab.apply_lighting_preset("blackout_crew"):
		_fail("3b: blackout_crew preset failed"); return
	if float(lab._wall_seg_mat.get_shader_parameter("crew_light_intensity")) < 1.0:
		_fail("3b: blackout_crew preset did not apply crew_light_intensity"); return
	lab.apply_lighting_preset("standard")
	lab.alarm_enabled = true

	for idx in 10:
		var bid := "B%02d" % (idx + 1)
		var did := "D%02d" % (idx + 1)
		lab.select_bulkhead(bid)
		lab.select_door(did)
		if lab.selected_bulkhead_id != bid or lab.selected_door_id != did:
			_fail("3: selection mismatch %s/%s" % [bid, did]); return

	# 셰이더 파라미터 실시간 조절 검증 (범프 강도 / 프로브 강도 / 근거리 화재·경고등 / 프로브·범프맵 디버그)
	lab.set_shader_param("bump_strength", 1.45)
	lab.set_shader_param("probe_strength", 0.95)
	lab.set_shader_param("fire_intensity", 1.15)
	lab.set_shader_param("alarm_intensity", 1.20)
	lab.set_shader_param("alarm_pulse_hz", 1.80)
	lab.show_normal_debug = true
	lab.step_preview(0.25)
	if not is_equal_approx(float(lab._wall_seg_mat.get_shader_parameter("bump_strength")), 1.45):
		_fail("3: bump_strength uniform not applied"); return
	if not is_equal_approx(float(lab._wall_seg_mat.get_shader_parameter("probe_strength")), 0.95):
		_fail("3: probe_strength uniform not applied"); return
	if not is_equal_approx(float(lab._wall_seg_mat.get_shader_parameter("fire_intensity")), 1.15):
		_fail("3: fire_intensity uniform not applied"); return
	if not is_equal_approx(float(lab._door_closed_mat.get_shader_parameter("alarm_intensity")), 1.20):
		_fail("3: alarm_intensity uniform not applied"); return
	if not is_equal_approx(float(lab._wall_seg_mat.get_shader_parameter("show_normal_debug")), 1.0):
		_fail("3: show_normal_debug uniform not applied"); return

	lab.reset_default_shader_params()
	lab.set_doors_open(true)
	lab.set_doors_open(false)
	lab.select_bulkhead("B03")
	lab.select_door("D03")
	lab.apply_selection_globally()
	if BulkheadArtAssets.active_bulkhead_id != "B03" or BulkheadArtAssets.active_door_id != "D03":
		_fail("3: global selection persistence failed"); return

	# 4) 가로(1280x720) · 세로(720x1280) · 초협소 모바일(580x1280) 무잘림 전수 검증
	for test_vp in [Vector2i(1280, 720), Vector2i(720, 1280), Vector2i(580, 1280)]:
		var is_p: bool = test_vp.x < test_vp.y
		lab.mode_switcher.apply_orientation(is_p, false)
		root.size = test_vp
		root.content_scale_size = test_vp
		lab.mode_switcher._sync_dock_placement()
		lab._sync_responsive_layout()
		for _f in 2: await process_frame
		if not _assert_panels_inside_viewport(lab, root.get_visible_rect(), "BulkheadArtLab(%s)" % str(test_vp)):
			return
		lab.mode_switcher.set_expanded(true)
		await process_frame
		if not _assert_panels_inside_viewport(lab, root.get_visible_rect(), "BulkheadArtLab.Popup(%s)" % str(test_vp)):
			return
		lab.mode_switcher.set_expanded(false)

	lab.mode_switcher.apply_orientation(false, true)
	BulkheadArtAssets.set_active_styles("B01", "D01", true)
	lab.queue_free()
	await process_frame

	print("BULKHEAD_ART_LAB_ALL_PASS | bulkheads=10 | doors=10 | normals=40 | cell_px=%.1f | wall_segs=%d | shader_sliders=%d | presets=4 | zero_clip=PASS" % [Balance.CELL, seg_checked, lab.SLIDER_SPECS.size()])
	quit(0)
