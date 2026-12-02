extends SceneTree

const BalanceData = preload("res://scripts/balance.gd")
const ColonySimScript = preload("res://scripts/colony_sim.gd")
const ColonyModeScript = preload("res://scripts/colony_mode.gd")
const ColonyModeScene = preload("res://scenes/colony_mode.tscn")
const ModeSwitcherScript = preload("res://scripts/mode_switcher.gd")
const CosmoteerAssetsScript = preload("res://scripts/cosmoteer_assets.gd")
const TrackingVisual = preload("res://scripts/target_tracking_visual.gd")
const CombatRuntimeScript = preload("res://scripts/combat_runtime.gd")

var _fails: Array[String] = []

func _check(cond: bool, msg: String) -> void:
	if not cond:
		_fails.append(msg)
		push_error("FAIL: " + msg)

func _initialize() -> void:
	print("=== Colony Mode V55 (3-Floor Layers + 3D Geology/Lighting + No-Stretch/Dummy + BuildMode UI + Main-Mode Combat Reuse) Test ===")
	_test_3floor_layers_geology_and_lighting()
	_test_shared_parts_no_stretch_and_dummy()
	_test_population_cap_and_presets()
	_test_all_seven_hazards_surface_only()
	await _test_scene_build_ui_real_combat_and_perf()

	if _fails.is_empty():
		print("PASS: All Colony Mode V55 tests, combat reuse, and performance assertions succeeded!")
		quit(0)
	else:
		print("FAILURES (%d):" % _fails.size())
		for f in _fails:
			print("  - " + f)
		quit(1)

func _test_3floor_layers_geology_and_lighting() -> void:
	var sim: ColonySimScript = ColonySimScript.new()
	_check(ColonySimScript.GRID_W == 64 and ColonySimScript.GRID_H == 40, "Large 11-floor map must be 64x40")
	_check(ColonySimScript.FLOOR_LEVELS == [0, -1, -2, -3, -4, -5, -6, -7, -8, -9, -10], "FLOOR_LEVELS must span 0m down to -100m (11 levels)")
	_check(ColonySimScript.FLOOR_BANDS.size() == 11, "Must define 11 depth layers (0m .. -100m)")
	_check(ColonySimScript.DEPTH_METERS_PER_FLOOR == 10 and ColonySimScript.floor_depth_meters(-1) == -10 and ColonySimScript.floor_depth_meters(-10) == -100, "Depth scale must be 10m per floor (-1=-10m, -10=-100m)")
	_check(ColonySimScript.floor_depth_short(0) == "0m" and ColonySimScript.floor_depth_short(-10) == "-100m", "Depth short labels must use meters (0m .. -100m)")
	_check(ColonySimScript.MAX_POPULATION == 50, "Population cap must be 50")
	_check(sim.vertical_shafts.size() == 3, "Must have 3 aligned 3D vertical shafts")

	# 지표면(0F): 순수 지표 타일, 지하(B1F / B2F): 암석 가득(지표면/하늘 없음) + 3D 수직 갱도 정렬
	for z in ColonySimScript.FLOOR_LEVELS:
		var t_map: Dictionary = sim.floor_terrains[z]
		_check(t_map.size() == 64 * 40, "Floor %d must populate all 64x40 cells" % z)
		for sc in sim.vertical_shafts:
			_check(str(t_map.get(sc, "")) == "shaft", "Vertical shaft %s must align on floor %d" % [str(sc), z])
		if z < 0:
			var solid_rock := 0
			var sky_cnt := 0
			for v in t_map.values():
				var tk := str(v)
				if tk == "sky":
					sky_cnt += 1
				elif tk != "excavated" and tk != "shaft":
					solid_rock += 1
			_check(sky_cnt == 0, "Underground floor %d must have ZERO sky/surface cells" % z)
			var rock_ratio := float(solid_rock) / float(64 * 40)
			_check(rock_ratio >= 0.65, "Underground floor %d must be packed with solid rock (>=65%%, got %.1f%%)" % [z, rock_ratio * 100.0])
			var rooms: Array = sim.floor_rooms[z]
			_check(rooms.size() >= 3, "Underground floor %d must have Minecraft-Dungeon rooms (%d)" % [z, rooms.size()])

	# 동적 2D 라이트맵 + ONI Fog 검증
	sim.load_preset("subterranean_megacity")
	sim.set_active_floor(-1)
	_check(sim.active_floor == -1, "set_active_floor(-1) must switch to B1F")
	_check(not sim.is_explored(Vector2i(1, 1), -1), "Unexplored B1F corner must be shrouded in ONI Fog")
	var data_img := Image.create(ColonySimScript.GRID_W, ColonySimScript.GRID_H, false, Image.FORMAT_RGBA8)
	var fog_img := Image.create(ColonySimScript.GRID_W, ColonySimScript.GRID_H, false, Image.FORMAT_R8)
	var light_img := Image.create(ColonySimScript.GRID_W, ColonySimScript.GRID_H, false, Image.FORMAT_RGB8)
	var sheen_img := Image.create(ColonySimScript.GRID_W, ColonySimScript.GRID_H, false, Image.FORMAT_RGBA8)
	var t_gpu0 := Time.get_ticks_usec()
	sim.fill_gpu_floor_images(-1, data_img, fog_img, light_img, sheen_img)
	var gpu_fill_ms := float(Time.get_ticks_usec() - t_gpu0) / 1000.0
	print("COLONY_GPU_FILL_BENCH B1F (64x40): %.3f ms" % gpu_fill_ms)
	var center_light := light_img.get_pixel(ColonySimScript.CENTER_X, ColonySimScript.CENTER_Y)
	_check(center_light.r + center_light.g + center_light.b > 0.5, "B1F central hub/shaft must emit dynamic 2D light")

	# 탐색 안된 위치 설치 불가 + 설치 가능 타일(굴착/갱도)에만 설치 가능 규칙 검증!
	_check(not sim.can_place("colony_corridor", Vector2i(1, 1), 0, false, -1), "Unexplored B1F corner must FORBID placement")
	_check(sim.get_placement_block_reason("colony_corridor", Vector2i(1, 1), 0, false, -1) == "unexplored", "Unexplored placement block reason must be 'unexplored'")
	var found_rock := Vector2i(-1, -1)
	var t_b1: Dictionary = sim.floor_terrains[-1]
	for y in range(ColonySimScript.GRID_H):
		for x in range(ColonySimScript.GRID_W):
			var c := Vector2i(x, y)
			if sim.can_excavate_cell(c, -1):
				found_rock = c
				break
		if found_rock.x >= 0:
			break
	_check(found_rock.x >= 0, "B1F must have explored adjacent solid rock cell available for excavation")
	if found_rock.x >= 0:
		_check(not sim.can_place("colony_corridor", found_rock, 0, false, -1), "Solid unexcavated rock tile must FORBID direct building placement")
		_check(sim.get_placement_block_reason("colony_corridor", found_rock, 0, false, -1) == "not_buildable_tile", "Rock tile block reason must be 'not_buildable_tile'")
		var dig_res := sim.excavate_cell(found_rock, -1)
		_check(bool(dig_res.get("ok", false)) and str(t_b1.get(found_rock, "")) == "excavated", "excavate_cell must convert adjacent explored rock into buildable 'excavated' tile")
		_check(sim.can_place("colony_corridor", found_rock, 0, false, -1), "After excavating rock tile, corridor must be placeable on that buildable tile")
	var b1_slots := sim.get_installable_slots(-1)
	_check(not b1_slots.is_empty(), "B1F must expose explored buildable installable slots")
	var all_slots_valid := true
	for sl in b1_slots:
		if not sim.is_explored(sl, -1) or not sim.is_cell_buildable(sl, -1):
			all_slots_valid = false
			break
	_check(all_slots_valid, "Every B1F installable slot must be BOTH explored AND buildable (no rock/unexplored leaks)")

	# 지하층(B1F)에서는 지표 전용 무기/태양광 배치 불가 검증
	_check(not sim.can_place("colony_flak_turret", Vector2i(12, 12), 0, false, -1), "Weapon turret must be surface-only (blocked on B1F)")
	_check(not sim.can_place("laser", Vector2i(12, 12), 0, false, -1), "Shared standard weapon 'laser' must be surface-only (blocked on B1F)")
	_check(sim.can_place("laser", Vector2i(12, 6), 0, false, 0), "Shared standard weapon 'laser' must be placeable on 0F surface")

func _test_shared_parts_no_stretch_and_dummy() -> void:
	# 표준 파트 풋프린트 SSOT 일치 검증
	for ck in ColonySimScript.STANDARD_PART_LINK.keys():
		var std_k: String = ColonySimScript.STANDARD_PART_LINK[ck]
		var csp := ColonySimScript.building_spec(ck)
		var ssp := BalanceData.module_spec(std_k)
		_check(str(csp.get("std_kind", "")) == std_k, "%s must link std_kind=%s" % [ck, std_k])
		_check(csp.get("footprint", [Vector2i.ZERO]) == ssp.get("footprint", [Vector2i.ZERO]), "%s footprint must match Balance.module_spec('%s')" % [ck, std_k])

	# 콜로니 전용 건물 더미 텍스처 플래그 검증
	for dummy_k in ["colony_ladder", "colony_arcology", "colony_o2_gen", "colony_hydroponics", "colony_medbay", "colony_smelter", "colony_factory", "colony_solar"]:
		var dsp := ColonySimScript.building_spec(dummy_k)
		_check(bool(dsp.get("use_dummy_texture", false)) and str(dsp.get("cosmo_id", "")).is_empty(), "%s must render as clean schematic dummy texture without stretched image" % dummy_k)

	# 이미지 늘리기 원천 금지(aspect ratio lock) 수학 검증
	var tall_img := Image.create(44, 88, false, Image.FORMAT_RGBA8)
	var tall_tex := ImageTexture.create_from_image(tall_img)
	var horiz_rect := Rect2(0.0, 0.0, 84.0, 42.0) # 2x1 horizontal footprint
	var xf := ColonyModeScript.compute_no_stretch_draw_transform(tall_tex, horiz_rect, 0)
	var dsz: Vector2 = xf.size
	var tex_aspect := 44.0 / 88.0
	var drawn_aspect := dsz.x / maxf(0.01, dsz.y)
	_check(absf(drawn_aspect - tex_aspect) < 0.01, "compute_no_stretch_draw_transform must preserve exact aspect ratio (expected %.3f, got %.3f)" % [tex_aspect, drawn_aspect])
	_check(absf(float(xf.rot) - PI * 0.5) < 0.01, "Portrait texture on 2x1 horizontal box must auto-rotate +PI/2 like ShipBody")

	# 표준 무기 카테고리 공유 검증
	var def_entries := ColonySimScript.entries_for_category("defense")
	var has_laser := false
	var has_railgun := false
	for e in def_entries:
		if str(e.kind) == "laser":
			has_laser = true
		elif str(e.kind) == "railgun":
			has_railgun = true
	_check(has_laser and has_railgun, "Defense/weapon category must expose shared Balance.WEAPONS parts (laser, railgun)")

func _test_population_cap_and_presets() -> void:
	var presets := ColonySimScript.get_presets()
	_check(presets.size() >= 4, "Must define at least 4 presets including B10F deep citadel (%d)" % presets.size())
	var sim: ColonySimScript = ColonySimScript.new()
	sim.load_preset("outpost_alpha")
	_check(sim.colonists.size() == 10, "outpost_alpha must start with 10 colonists")
	_check(sim.buildings_on_floor(-10).size() >= 5, "outpost_alpha must reach B10F shaft/outpost (%d)" % sim.buildings_on_floor(-10).size())

	sim.load_preset("subterranean_megacity")
	_check(sim.colonists.size() == 32, "subterranean_megacity must start with 32 colonists")
	for z in ColonySimScript.FLOOR_LEVELS:
		var cnt := sim.buildings_on_floor(z).size()
		_check(cnt >= 10, "Megacity must populate floor %d down to B10F (got %d buildings)" % [z, cnt])

	sim.load_preset("biosphere_50")
	_check(sim.colonists.size() == 50 and sim.housing_capacity == 50, "biosphere_50 must cap at 50")
	_check(sim.recruit_colonist(25, true) == 0 and sim.colonists.size() == 50, "Population must NEVER exceed 50")

	sim.load_preset("deep_citadel_b10f")
	_check(sim.colonists.size() == 50 and sim.housing_capacity == 50, "deep_citadel_b10f must cap at 50")
	for z in ColonySimScript.FLOOR_LEVELS:
		var cnt_b10 := sim.buildings_on_floor(z).size()
		_check(cnt_b10 >= 20, "deep_citadel_b10f must build full-scale base on EVERY floor %d (got %d)" % [z, cnt_b10])

func _test_all_seven_hazards_surface_only() -> void:
	# 1) 운석 낙하 (0F 지표 전용 · 랜덤 자원 + 돌)
	var sim_m: ColonySimScript = ColonySimScript.new()
	sim_m.auto_hazards_enabled = false
	sim_m.load_preset("outpost_alpha")
	var stone_before := sim_m.stone_stock
	var ore_before := sim_m.ore_stock
	var water_before := sim_m.water_stock
	sim_m.trigger_hazard("meteor")
	_check(sim_m.active_meteors.size() == 2, "Meteor hazard should spawn 2 meteors")
	for _i in 220:
		sim_m.step(0.05)
	_check(sim_m.meteors_landed >= 1 or sim_m.meteors_intercepted >= 1, "Meteors must either impact or be intercepted by 0F colossal turrets")
	_check(sim_m.stone_stock > stone_before, "Meteor impact must drop stone_stock")
	_check(sim_m.ore_stock > ore_before or sim_m.water_stock > water_before, "Meteor impact must drop random mineral resource")

	# 2) 야생 외계 생명체는 B1F에 있어도 오직 0F 지표면에만 스폰되어야 함!
	var sim: ColonySimScript = ColonySimScript.new()
	sim.auto_hazards_enabled = false
	sim.load_preset("subterranean_megacity")
	sim.set_active_floor(-1)
	sim.trigger_hazard("wild_alien")
	_check(sim.wild_aliens.size() == 2, "Wild alien hazard must spawn 2 creatures")
	for wa in sim.wild_aliens:
		_check(int(wa.get("floor_z", -99)) == 0, "Wild aliens must ONLY spawn on 0F surface (no underground combat!)")
	sim.trigger_hazard("alien_fleet")
	sim.trigger_hazard("disease")
	_check(sim.alien_fleet.size() == 2 and sim.infected_count >= 1, "Alien fleet & disease hazards must activate")
	for _i in 260:
		sim.step(0.05)
	_check(sim.alien_ships_defeated >= 1 or sim.wild_aliens_defeated >= 1, "0F defense turrets must defeat threats")
	_check(sim.diseases_cured >= 1, "Medbay must cure infected colonists")

	sim.trigger_hazard("resource_shortage")
	_check(bool(sim.shortage_flags.get("ore", false)) or bool(sim.shortage_flags.get("alloy", false)) or bool(sim.shortage_flags.get("water", false)), "Resource shortage flags must activate")
	sim.trigger_hazard("heatwave")
	_check(sim.thermal_state == "overheat", "Heatwave must trigger overheat")
	sim.trigger_hazard("coldsnap")
	_check(sim.thermal_state == "freezing", "Coldsnap must trigger freezing")
	sim.trigger_hazard("food_shortage")
	_check(sim.starvation_active, "Food depletion must trigger starvation_active")

func _test_scene_build_ui_real_combat_and_perf() -> void:
	var has_colony_mode := false
	for m in ModeSwitcherScript.MODES:
		if str(m.id) == "colony":
			has_colony_mode = true
			break
	_check(has_colony_mode, "ModeSwitcher.MODES must register 'colony' mode")

	var inst: ColonyModeScript = ColonyModeScene.instantiate()
	root.add_child(inst)
	await process_frame
	_check(inst.terrain_layer != null and inst.buildings_layer != null and inst.combat_layer != null and inst.dynamic_layer != null, "Retained + combat layers must initialize")
	_check(inst.surface_colony_ship != null and inst.surface_colony_ship.model.parts.size() >= 40, "0F surface colony must be a real colossal ShipBody (%d parts)" % (inst.surface_colony_ship.model.parts.size() if inst.surface_colony_ship != null else 0))
	# 초거대 함선 프리셋에서 엔진·추진기가 100% 제거되었는지 검증!
	var thruster_cnt := 0
	for p in inst.surface_colony_ship.model.parts:
		if CombatRuntimeScript.is_engine_or_thruster_kind(p.kind):
			thruster_cnt += 1
	_check(thruster_cnt == 0, "Surface colossal colony ShipBody must have ZERO engines/thrusters (found %d)" % thruster_cnt)
	_check(not inst.sim.can_place("thruster", Vector2i(32, 10), 0, false, 0), "Colony mode must forbid placing thruster parts")
	_check(inst.surface_colony_ship.collision_layer == 1 and inst.surface_colony_ship.collision_mask == 1 and inst.surface_colony_ship.active_collider_count() > 0, "Colossal surface ShipBody must have active physics colliders for ship collision")
	_check(inst._reinstall_panel != null and inst._reinstall_card != null, "BuildMode floating selected part panel must be reused")
	_check(inst._palette_cards.size() >= 4, "BuildMode metallic slot cards must populate bottom dock")

	# 단일 레이어 전환 검증: 0F에서만 combat_layer 표시, B1F ~ B10F에서는 숨김!
	_check(inst._floor_buttons.size() == 11, "Floor switcher UI must expose all 11 floor buttons (0F..B10F)")
	for z in [-1, -3, -7, -10]:
		inst.switch_floor(z)
		_check(inst.sim.active_floor == z and not inst.combat_layer.visible, "Floor %d must hide 0F combat_layer (single-layer visibility)" % z)
	inst.switch_floor(0)
	_check(inst.sim.active_floor == 0 and inst.combat_layer.visible, "0F surface must show combat_layer")

	# 일반 전투모드 로직 100% 재사용 (SSOT CombatRuntime) 검증:
	# 프리셋 EnemyShip 침공 + 함선 충돌체 + TargetTrackingVisual 락온 + 초거대 요새 실전 Projectile 교전!
	inst.sim.auto_hazards_enabled = false
	var enemy := inst.spawn_preset_enemy_ship("laser_destroyer")
	var enemy2 := inst.spawn_preset_enemy_ship("deck_cruiser")
	_check(enemy != null and enemy.model.parts.size() >= 10, "Spawned colony raider must be a real BlueprintLibrary preset EnemyShip (%d parts)" % (enemy.model.parts.size() if enemy != null else 0))
	_check(enemy.collision_layer == 1 and enemy.collision_mask == 1 and enemy.active_collider_count() > 0 and enemy2.collision_layer == 1 and enemy2.collision_mask == 1 and enemy.gravity_scale == 0.0, "Spaceships must keep full ship-to-ship collision with zero gravity")
	# 지표면(0F) 전체 64×40 맵 4모서리 전부 가시 영역 안에 들어오는지 검증!
	inst.fit_camera_to_colony()
	var vis_w := inst._get_camera_world_rect()
	var map_min := Vector2(-ColonySimScript.CELL * 0.5, -ColonySimScript.CELL * 0.5)
	var map_max := Vector2((float(ColonySimScript.GRID_W) - 0.5) * ColonySimScript.CELL, (float(ColonySimScript.GRID_H) - 0.5) * ColonySimScript.CELL)
	_check(vis_w.has_point(map_min) and vis_w.has_point(map_max), "0F full 64x40 surface map must be 100% visible inside camera rect")
	inst.select_enemy_target(enemy)
	inst._sync_surface_combat_ui_mode(false)
	_check(inst.selected_target_enemy == enemy and inst.target_lock_stage == TrackingVisual.LockStage.TARGET_SET, "Clicking enemy ship must activate TargetTrackingVisual TARGET_SET")
	# 지표면 함선 교전 중 -> 빌드 UI 숨김 & 전투 모드 UI(HudOverlay) 자동 전환 검증!
	_check(inst.is_surface_combat_active() and inst.combat_hud.visible and not inst._bottom_dock_panel.visible and not inst._reinstall_panel.visible, "Surface ship combat must switch Build UI to Combat Mode UI (HudOverlay)")
	# 지하층(B1F) 전환 시 -> 전투 UI 숨김 & 빌드 UI 복귀 검증!
	inst.switch_floor(-1)
	_check(not inst.is_surface_combat_active() and not inst.combat_hud.visible and inst._bottom_dock_panel.visible, "Switching to B1F during 0F combat must show Build UI and hide Combat UI")
	inst.switch_floor(0)
	_check(inst.is_surface_combat_active() and inst.combat_hud.visible and not inst._bottom_dock_panel.visible, "Returning to 0F while enemies alive must immediately restore Combat Mode UI")

	# 타격 시 데미지 입은 해당 파트만 국소 진동, 함선 전체 진동(break_shake)은 함선 완전 파괴 시에만 발동 검증!
	var non_core_part: PartData = null
	var e_core_ref := enemy.model.core_part()
	for p in enemy.model.parts:
		if p != e_core_ref:
			non_core_part = p
			break
	_check(non_core_part != null, "Enemy ship must have non-core part for shake verification")
	if non_core_part != null:
		enemy.break_shake_time = 0.0
		enemy.damage_part(non_core_part, 12.0, Vector2.RIGHT * 100.0, enemy.global_position, true, 0.0)
		_check(enemy.part_hit_shake.has(non_core_part.uid) and enemy.break_shake_time <= 0.001, "Non-fatal part hit must shake ONLY the damaged part (break_shake_time == 0)")
		enemy.damage_part(non_core_part, 9999.0, Vector2.RIGHT * 100.0, enemy.global_position, true, 0.0)
		_check(enemy.part_hit_shake.has(non_core_part.uid) and enemy.break_shake_time <= 0.001, "Non-core part destruction must shake ONLY that part (no whole-ship break_shake)")
		var test_ship := EnemyShip.new()
		inst.combat_layer.add_child(test_ship)
		test_ship.setup(1)
		test_ship.break_shake_time = 0.0
		test_ship.begin_destruction()
		_check(test_ship.break_shake_time > 0.0 and test_ship.break_shake > 0.0, "Whole-ship break_shake must trigger ONLY on total ship destruction")
		test_ship.queue_free()

	# 콜로니 포탑 회전 검증 (freeze=true 고정 요새에서도 allow_turret_aim_while_frozen=true로 포탑 실시간 회전!)
	_check(inst.surface_colony_ship.allow_turret_aim_while_frozen, "Surface colony ShipBody must allow turret rotation while frozen")
	var sample_turret: PartData = null
	for p in inst.surface_colony_ship.model.parts:
		if inst.surface_colony_ship.weapon_firing_arc_deg(p.kind) >= 60.0 and (CosmoteerAssetsScript.get_turret_texture(p.kind) != null or p.kind in ["laser", "machine_gun", "railgun"]):
			sample_turret = p
			break
	_check(sample_turret != null, "Surface colony fortress must have at least one rotatable turret weapon")
	if sample_turret != null:
		var ship_c := inst.surface_colony_ship.global_position
		inst.surface_colony_ship.turret_target = ship_c + Vector2(600.0, -450.0)
		var ang_ne := inst.surface_colony_ship.get_part_drawn_turret_angle_local(sample_turret)
		inst.surface_colony_ship.turret_target = ship_c + Vector2(-600.0, 450.0)
		var ang_sw := inst.surface_colony_ship.get_part_drawn_turret_angle_local(sample_turret)
		_check(absf(angle_difference(ang_ne, ang_sw)) > 0.35, "Colony turret must rotate toward target angles (diff=%.3f rad)" % absf(angle_difference(ang_ne, ang_sw)))

	# 콜로니 소나 발신 검증 (SSOT CombatRuntime.launch_sonar_pulse + SonarResultPopup!)
	inst.sonar_cooldown = 0.0
	var pulse := inst.trigger_sonar_pulse()
	_check(pulse != null and is_instance_valid(pulse) and inst.active_sonar == pulse, "Colony trigger_sonar_pulse must spawn active SonarPulse on 0F")
	if pulse != null:
		for _sf in 90:
			if not is_instance_valid(pulse) or pulse.completed:
				break
			pulse._physics_process(0.05)
		_check(is_instance_valid(pulse) and pulse.completed and pulse.detected_ships.size() >= 1, "Colony SonarPulse must sweep and detect invading EnemyShips (%d)" % (pulse.detected_ships.size() if is_instance_valid(pulse) else -1))
		_check(inst.sonar_popup != null and inst.sonar_popup.is_showing(), "Colony Sonar completion must display SonarResultPopup")
		inst.sonar_popup.hide_popup()

	# ONI 지하 자원 타일 아틀라스 + 셰이더 포팅 검증
	_check(ColonyModeScript.OniUndergroundAtlasTex != null and ColonyModeScript.OniNormalNoiseTex != null, "Ported ONI underground atlas & normal_noise textures must load")
	_check(inst.terrain_layer._sheen_sprite != null and inst.terrain_layer._sheen_mat != null, "Ported ONI tile_surface sheen shader layer must initialize")
	_check(ColonyModeScript.MsCatapultAtlasTex != null and inst._ms_modal != null, "MS & Catapult sprite motion atlas and 3x4 hangar modal must initialize")

	# -100m 3x4 모빌 슈트/소형 전투기 빌드 규칙 + 수직 카타펄트(-100m -> 0m) 사출 + 0m 도어 자동 개방 검증!
	var infra := inst.sim.has_catapult_infrastructure()
	_check(bool(infra.ready) and bool(infra.has_door) and bool(infra.has_bay) and int(infra.rail_count) >= 9 and int(infra.passage_count) >= 10, "Vertical catapult complex must have 0m door, 9 underground rails, passages, and -100m 3x4 MS bay")
	_check(not inst.sim.set_ms_part(Vector2i(3, 0), "ms_arm_beam") and not inst.sim.set_ms_part(Vector2i(0, 4), "ms_arm_beam"), "3x4 MS builder must reject coordinates outside 3x4 grid")
	_check(inst.sim.load_ms_preset("sf_viper_wing") and bool(inst.sim.get_ms_blueprint_stats().valid), "Small fighter 3x4 preset (sf_viper_wing) must be valid")
	_check(inst.sim.load_ms_preset("rx_vanguard") and bool(inst.sim.get_ms_blueprint_stats().valid), "Mobile Suit 3x4 preset (rx_vanguard) must be valid")
	var l_res := inst.trigger_ms_catapult_launch("rx_vanguard")
	_check(bool(l_res.get("ok", false)) and inst.sim.active_launches.size() == 1, "trigger_ms_catapult_launch must initiate -100m vertical catapult launch")
	var peak_door_open := 0.0
	for _lf in 90:
		inst._process(0.05)
		peak_door_open = maxf(peak_door_open, inst.sim.launch_door_open)
	_check(peak_door_open >= 0.85, "0m launch door must animate wide open during vertical MS catapult ejection (peak=%.2f)" % peak_door_open)
	_check(inst.sim.active_sorties.size() >= 1, "Launched 3x4 Mobile Suit must complete vertical ejection and join 0m combat sorties")

	var saw_projectile := false
	for _f in 90:
		inst._process(0.025)
		for ch in inst.combat_layer.get_children():
			if ch is Projectile:
				saw_projectile = true
	_check(saw_projectile, "Colony shared weapon buildings must fire real Projectile instances at preset EnemyShip")
	_check(inst.target_lock_stage == TrackingVisual.LockStage.LOCKED or not is_instance_valid(enemy), "TargetTrackingVisual must progress to LOCKED (or enemy defeated)")

	# 전투 종료(적 함대 전멸/초기화) 시 지표면 빌드 모드 UI 자동 복귀 검증!
	inst.clear_combat_entities()
	inst._sync_surface_combat_ui_mode(false)
	_check(not inst.is_surface_combat_active() and not inst.combat_hud.visible and inst._bottom_dock_panel.visible, "Ending 0F ship combat must automatically restore Build Mode UI")
	inst.sim.load_preset("biosphere_50")
	inst.sim.auto_hazards_enabled = false
	inst.switch_floor(0)
	inst._sync_retained_layers(true)
	inst._refresh_telemetry_hud()

	var uploads_before: int = inst.terrain_layer.upload_count
	var alert_rebuilds_before: int = inst.alert_rebuild_count
	var t0 := Time.get_ticks_usec()
	for _i in 120:
		inst._process(0.016)
	var elapsed_ms := float(Time.get_ticks_usec() - t0) / 1000.0
	var avg_ms := elapsed_ms / 120.0
	print("COLONY_PERF_BENCH V55 biosphere_50(36x24x3F): 120 frames in %.2f ms (avg %.4f ms/frame, gpu_uploads_delta=%d, alert_rebuilds_delta=%d)" % [
		elapsed_ms, avg_ms, inst.terrain_layer.upload_count - uploads_before, inst.alert_rebuild_count - alert_rebuilds_before
	])
	_check(avg_ms < 1.0, "Average frame CPU time must be < 1.0 ms (got %.4f ms)" % avg_ms)
	_check(inst.terrain_layer.upload_count == uploads_before, "Steady-state frames must trigger 0 redundant GPU uploads")
	_check(inst.alert_rebuild_count == alert_rebuilds_before, "Steady-state frames must trigger 0 redundant HUD alert rebuilds")

	# BuildMode UI/UX 동작 검증 (호버 클리어, 빈공간 해제, 회전, crew_walk)
	inst.hover_cell = Vector2i(18, 10)
	inst.has_hover_cell = true
	inst.select_building_kind("colony_hydroponics", false)
	_check(not inst.has_hover_cell and inst._reinstall_panel.visible, "select_building_kind must clear stale hover & show floating panel")
	inst.deselect_building_kind()
	_check(inst.selected_kind.is_empty() and not inst._reinstall_panel.visible, "deselect_building_kind must hide floating selected part panel")
	inst.set_view_mode("crew_walk")
	_check(inst._crew_legend_panel.visible, "crew_walk must show 4-chip legend pill")

	# V63: 콜로니 모드 2손가락 핀치 줌인/줌아웃 + 동시 이동(팬) + 1손가락 터치 팬 + 트랙패드 제스처 검증
	inst.deselect_building_kind()
	inst.fit_camera_to_colony()
	var z0 := inst.camera.zoom.x
	var p0 := inst.camera.position
	# 1) 2손가락 착지 (1번 손가락 unhandled -> 2번 손가락 _input) 후 벌리기(줌인) + 중점 이동(팬)
	var t_a := InputEventScreenTouch.new()
	t_a.index = 0; t_a.pressed = true; t_a.position = Vector2(540, 360)
	inst._unhandled_input(t_a)
	var t_b := InputEventScreenTouch.new()
	t_b.index = 1; t_b.pressed = true; t_b.position = Vector2(640, 360)
	inst._input(t_b)
	_check(inst._pinch.is_two_finger_active(), "Colony 2-finger touch must activate TouchPinchHelper pair")
	var d_in := InputEventScreenDrag.new()
	d_in.index = 1; d_in.position = Vector2(740, 360) # 거리 100 -> 200 (줌인!)
	inst._input(d_in)
	var z_in := inst.camera.zoom.x
	_check(z_in > z0 * 1.35, "Colony pinch spread must zoom IN (z0=%.3f -> z_in=%.3f)" % [z0, z_in])
	var d_out := InputEventScreenDrag.new()
	d_out.index = 1; d_out.position = Vector2(600, 360) # 거리 200 -> 60 (줌아웃!)
	inst._input(d_out)
	var z_out := inst.camera.zoom.x
	_check(z_out < z_in * 0.7, "Colony pinch squeeze must zoom OUT (z_in=%.3f -> z_out=%.3f)" % [z_in, z_out])
	# 2) 두 손가락 평행 이동(팬)
	var pos_before_pan := inst.camera.position
	var d_pan_a := InputEventScreenDrag.new()
	d_pan_a.index = 0; d_pan_a.position = Vector2(620, 410)
	inst._input(d_pan_a)
	var d_pan_b := InputEventScreenDrag.new()
	d_pan_b.index = 1; d_pan_b.position = Vector2(680, 410)
	inst._input(d_pan_b)
	_check(inst.camera.position.distance_to(pos_before_pan) > 30.0, "Colony 2-finger pinch drag must pan camera position")
	# 3) 두 손가락 릴리스 정리
	var r_a := InputEventScreenTouch.new(); r_a.index = 0; r_a.pressed = false; r_a.position = Vector2(620, 410)
	var r_b := InputEventScreenTouch.new(); r_b.index = 1; r_b.pressed = false; r_b.position = Vector2(680, 410)
	inst._input(r_a); inst._input(r_b)
	_check(not inst._pinch.is_pinching() and inst._pinch.touch_count() == 0, "Releasing both fingers must cleanly reset pinch state")
	# 4) 1손가락 터치 드래그 팬 (미선택 상태)
	inst._pinch.last_pinch_end_msec = -100000
	var pos_1f_before := inst.camera.position
	var s1_dn := InputEventScreenTouch.new(); s1_dn.index = 2; s1_dn.pressed = true; s1_dn.position = Vector2(600, 350)
	inst._unhandled_input(s1_dn)
	var s1_dr := InputEventScreenDrag.new(); s1_dr.index = 2; s1_dr.position = Vector2(520, 310)
	inst._unhandled_input(s1_dr)
	var s1_up := InputEventScreenTouch.new(); s1_up.index = 2; s1_up.pressed = false; s1_up.position = Vector2(520, 310)
	inst._unhandled_input(s1_up)
	_check(inst.camera.position.x > pos_1f_before.x + 20.0 and inst.camera.position.y > pos_1f_before.y + 10.0, "Colony 1-finger drag on canvas must pan camera smoothly")
	# 5) 트랙패드 MagnifyGesture + PanGesture 검증
	var z_mg_before := inst.camera.zoom.x
	var mg := InputEventMagnifyGesture.new(); mg.factor = 1.2; mg.position = Vector2(640, 360)
	inst._unhandled_input(mg)
	_check(inst.camera.zoom.x > z_mg_before * 1.15, "Colony InputEventMagnifyGesture must zoom in at cursor")
	var pos_pg_before := inst.camera.position
	var pg := InputEventPanGesture.new(); pg.delta = Vector2(3.0, -2.0)
	inst._unhandled_input(pg)
	_check(inst.camera.position.distance_to(pos_pg_before) > 10.0, "Colony InputEventPanGesture must pan camera")
	inst.free()
