extends SceneTree

const OUT_DIR := "C:/Users/taru0/.gemini/antigravity/brain/d187cf6f-bba1-45b3-b813-69c7ddbdde4b/scratch/rai-art-bulkhead-test"

func _initialize() -> void:
	call_deferred("_run")

func _save(name: String) -> void:
	RenderingServer.force_draw(false)
	var img := root.get_texture().get_image()
	img.save_png(OUT_DIR + "/" + name)
	print("SHOT_OK " + name + " " + str(img.get_size()))

func _run() -> void:
	DirAccess.make_dir_recursive_absolute(OUT_DIR)
	root.size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND

	var cc := (load("res://scenes/crew_combat_lab_mode.tscn") as PackedScene).instantiate() as CrewCombatLabMode
	root.add_child(cc)
	for _i in 3: await process_frame
	cc.battle_running = false

	# 1) 격벽 설치 (Lv.1 리벳 강판, Lv.2 블루 주름철판, Lv.3 중장갑 텅스텐 격실벽 + L/T/+ 오토타일 접합)
	cc.barriers.clear()
	cc._custom_barriers_dirty = true
	cc.door_locked = true
	cc.bio_gas_active = false
	cc.fire_active = false
	cc.medbay_powered = true
	cc.defend_in_medbay = false
	cc.params["atk_count"] = 2.0
	cc.params["def_count"] = 2.0
	cc.install_barrier(Vector2i(2, 0), Vector2i(3, 0), "wall", 1, true)
	cc.install_barrier(Vector2i(3, 0), Vector2i(3, 1), "wall", 1, true)
	cc.install_barrier(Vector2i(4, 0), Vector2i(5, 0), "wall", 2, true)
	cc.install_barrier(Vector2i(4, 1), Vector2i(5, 1), "wall", 2, true)
	cc.install_barrier(Vector2i(4, 1), Vector2i(4, 2), "wall", 2, true)
	cc.install_barrier(Vector2i(5, 0), Vector2i(6, 0), "wall", 3, true)
	cc.install_barrier(Vector2i(5, 1), Vector2i(6, 1), "wall", 3, true)
	cc.install_barrier(Vector2i(5, 2), Vector2i(6, 2), "wall", 3, true)
	cc.set_active_tool("wall")
	cc.set_matchup("mantis", "rock")
	cc._sync_sliders()
	cc._sync_switch_labels()
	cc._update_telemetry_labels()
	cc.arena.queue_redraw()
	for _f1 in 4: await process_frame
	_save("01_bulkhead_install_lv1_lv2_lv3.png")

	# 2) 도어 설치 (Lv.1 / Lv.2 / Lv.3 방화문 설치 + 잠금 상태 & 아군 자동 개방 시연)
	cc.barriers.clear()
	cc.door_locked = true
	cc.install_barrier(Vector2i(2, 0), Vector2i(3, 0), "wall", 2, true)
	cc.install_barrier(Vector2i(2, 1), Vector2i(3, 1), "fire_door", 1, true)
	cc.install_barrier(Vector2i(2, 2), Vector2i(3, 2), "wall", 2, true)
	cc.install_barrier(Vector2i(4, 1), Vector2i(5, 1), "fire_door", 2, true)
	cc.install_barrier(Vector2i(5, 0), Vector2i(6, 0), "wall", 3, true)
	cc.install_barrier(Vector2i(5, 1), Vector2i(6, 1), "fire_door", 3, true)
	cc.install_barrier(Vector2i(5, 2), Vector2i(6, 2), "wall", 3, true)
	cc.set_active_tool("fire_door")
	cc.set_matchup("mantis", "human")
	# 방어조(101)가 중앙 Lv.2 방화문을 자동 개방 통과하는 순간 캡처!
	cc.command_unit_to_tile(101, Vector2i(5, 1))
	for _s2 in 6:
		cc.step_combat(0.05)
	cc._sync_switch_labels()
	cc._update_telemetry_labels()
	cc.arena.queue_redraw()
	for _f2 in 4: await process_frame
	_save("02_door_install_lock_and_auto_open.png")

	# 3) 가스 차단 (밀폐 포켓 내부 고농도 독가스 봉쇄, 외부 0% 누출)
	cc.barriers.clear()
	cc.door_locked = true
	cc.bio_gas_active = true
	cc.bio_gas_level = 96.0
	cc.defend_in_medbay = true
	cc.install_barrier(Vector2i(3, 1), Vector2i(4, 1), "fire_door", 2, true)
	cc.install_barrier(Vector2i(4, 1), Vector2i(5, 1), "wall", 3, true)
	cc.install_barrier(Vector2i(4, 0), Vector2i(4, 1), "wall", 2, true)
	cc.install_barrier(Vector2i(4, 1), Vector2i(4, 2), "wall", 2, true)
	cc.set_active_tool("wall")
	cc.set_matchup("mantis", "rock")
	cc.cell_gas.clear()
	for _g1 in 18:
		cc._step_gas_diffusion(0.1)
	cc._sync_switch_labels()
	cc._update_telemetry_labels()
	cc.arena.queue_redraw()
	for _f3 in 4: await process_frame
	_save("03_gas_containment_sealed.png")

	# 4) 가스 확산 대비 (방화문 잠금 해제 & 우측 격실벽 제거 후 인접 구획 독가스 유입)
	cc.door_locked = false
	cc._apply_door_lock_state()
	cc.remove_barrier(Vector2i(4, 1), Vector2i(5, 1))
	for _g2 in 18:
		cc._step_gas_diffusion(0.1)
	cc._sync_switch_labels()
	cc._update_telemetry_labels()
	cc.arena.queue_redraw()
	for _f4 in 4: await process_frame
	_save("04_gas_flood_after_door_open.png")

	# 5) 크루 전투 테스트 (잠긴 방화문 타격 돌파 후 맨티스 vs 락맨 근접 교전 + 데미지/섬광)
	cc.barriers.clear()
	cc.door_locked = true
	cc.bio_gas_active = true
	cc.medbay_powered = true
	cc.defend_in_medbay = false
	cc.params["atk_count"] = 3.0
	cc.params["def_count"] = 3.0
	cc.params["def_armor_pct"] = 35.0
	cc.install_barrier(Vector2i(3, 0), Vector2i(4, 0), "wall", 3, true)
	cc.install_barrier(Vector2i(3, 1), Vector2i(4, 1), "fire_door", 1, true)
	cc.install_barrier(Vector2i(3, 2), Vector2i(4, 2), "wall", 3, true)
	cc.install_barrier(Vector2i(5, 0), Vector2i(6, 0), "wall", 2, true)
	cc.install_barrier(Vector2i(5, 1), Vector2i(6, 1), "fire_door", 3, true)
	cc.install_barrier(Vector2i(5, 2), Vector2i(6, 2), "wall", 2, true)
	cc.set_active_tool("move")
	cc.set_matchup("mantis", "rock")
	# 방화문 돌파 직후 근접 교전 구간까지 시뮬레이션 진행
	for _cb in 48:
		cc.step_combat(0.1)
	cc._sync_sliders()
	cc._sync_switch_labels()
	cc._update_telemetry_labels()
	cc.arena.queue_redraw()
	for _f5 in 4: await process_frame
	_save("05_crew_combat_breach_and_melee.png")

	cc.queue_free()
	await process_frame

	# 6) 함내 통합 관제 (드레드노트 실전 격벽·방화벽 + 생화학 가스 차단 + 침투조 전투)
	var ic := (load("res://scenes/interior_command_mode.tscn") as PackedScene).instantiate() as InteriorCommandMode
	root.add_child(ic)
	for _ic1 in 3: await process_frame
	ic.load_ship_preset("colossal_dreadnought")
	for _ic2 in 2: await process_frame
	ic.sim.set_all_doors_locked(true)
	ic.sim.interact_bulkhead_edge(Vector2i(1, 0), Vector2i(2, 0), "firewall")
	ic.sim.inject_biochemical_gas(Vector2i(0, -3), 98.0)
	ic.sim.spawn_enemy_boarder("mantis", Vector2i(0, -3))
	ic.sim.spawn_enemy_boarder("mantis", Vector2i(0, 0))
	for _ic3 in 16:
		ic.sim.step(0.1)
	ic.canvas_view.queue_redraw()
	for _ic4 in 4: await process_frame
	_save("06_interior_command_bulkhead_gas_combat.png")

	ic.queue_free()
	await process_frame
	print("ALL_EVIDENCE_SHOTS_DONE")
	quit(0)
