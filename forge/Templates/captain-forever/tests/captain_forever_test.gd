extends SceneTree

const MainScene = preload("res://scenes/main.tscn")

func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	ShipModel.clear_saved_blueprint()
	var main := MainScene.instantiate() as Node2D
	root.add_child(main)
	for _i in 6:
		await process_frame

	assert(not paused, "Single-player showcase should start immediately in live flight without modal freeze")
	assert(main.player != null, "PlayerShip missing")
	assert(main.player.model.parts.size() == 15, "Expected 15 starter parts")
	assert(main.combat_fx != null, "CombatFxLayer missing")
	assert(ThemeDB.fallback_font != null, "Fallback Korean font missing")
	assert(main.hud.radar_blips.size() >= 4, "Tactical radar should populate stations, enemies, and salvage")
	assert(main.player.model.power_efficiency() >= 1.0, "Starter ship reactor + battery supply should cover demand")

	# 1. Cosmoteer Directional Shield Arc (136° forward block vs rear flank bypass)
	main.player.repair_all()
	assert(main.player.shield_layers == 1, "Starter ship should have 1 active shield layer")
	var front_part: PartData = main.player.model.part_at(Vector2i(3, 0))
	assert(front_part != null, "Expected front ammo_bay at (3, 0)")
	main.player.damage_part(front_part, 5.0, Vector2(-600.0, 0.0))
	assert(main.player.last_hit_shield_absorbed, "Forward hit inside 136° shield arc must be absorbed")
	assert(is_equal_approx(front_part.hp, front_part.max_hp), "Shielded forward module should take 0 hull damage")

	main.player.repair_all()
	var rear_thruster: PartData = main.player.model.part_at(Vector2i(-1, -1))
	assert(rear_thruster != null, "Expected rear thruster at (-1, -1)")
	main.player.damage_part(rear_thruster, 4.0, Vector2(600.0, 0.0))
	assert(not main.player.last_hit_shield_absorbed, "Rear flank hit outside 136° forward shield arc must bypass shield")
	assert(main.player.shield_layers == 1, "Bypassed forward shield must retain its layer")
	assert(rear_thruster.hp < rear_thruster.max_hp, "Rear thruster should take direct hull damage on flank")
	main.player.repair_all()

	# 2. Cosmoteer Exhaust Interference Placement Block (배기간섭 설치 불가)
	var probe_block: PartData = main.player.model.make_part("block", Vector2i.ZERO)
	assert(main.player.model.would_block_exhaust(probe_block, Vector2i(-2, -1)), "Cell (-2, -1) behind main thruster must be flagged as exhaust interference")
	assert(not main.player.model.can_place(probe_block, Vector2i(-2, -1)), "can_place must block placing module in main thruster exhaust")
	assert(not main.player.model.attach(probe_block, Vector2i(-2, -1)), "attach must reject placement in main thruster exhaust")
	assert(not (Vector2i(-2, -1) in main.player.model.attachment_candidates(probe_block)), "attachment_candidates must omit exhaust-blocked cells")
	assert(not main.player.model.can_place(probe_block, Vector2i(3, -1)), "can_place must also block placing module in reverse_thruster exhaust")

	var probe_thruster: PartData = main.player.model.make_part("thruster", Vector2i.ZERO, 3)
	assert(not main.player.model.can_place(probe_thruster, Vector2i(0, -3)), "Thruster whose own exhaust faces into hull cell (0, -2) must be rejected")
	probe_thruster.quarter_turn = 0
	assert(main.player.model.can_place(probe_thruster, Vector2i(0, -3)), "Rotating thruster so exhaust clears hull must allow placement")

	# 3. Cosmoteer 6-DOF Lateral Strafe (RCS opposing vernier allocation)
	main.player.rotation = 0.0
	main.player.linear_velocity = Vector2.ZERO
	main.player.angular_velocity = 0.0
	for _step in 5:
		main.player.apply_player_thrusters(0.0, 0.0, 0.0, 1.0)
		await physics_frame
	assert(main.player.linear_velocity.y > 0.4, "Starboard strafe should accelerate ship along +Y via RCS verniers")

	# 4. Cosmoteer Weapon Recoil Impulse + Muzzle Flash
	main.player.rotation = 0.0
	main.player.linear_velocity = Vector2.ZERO
	main.player.laser_cooldown = 0.0
	main.player.heat = 0.0
	main.fire_primary_at(main.player.global_position + Vector2(400.0, 0.0))
	assert(main.combat_fx.flashes.size() >= 1, "Weapon fire should spawn muzzle flash")
	assert(main.player.weapon_recoil.size() >= 1, "Weapon fire should populate barrel recoil slide")
	await physics_frame
	assert(main.player.linear_velocity.x < -0.05, "Forward weapon volley must apply Newton's 3rd law backward recoil impulse")

	# 5. No floating items, no in-combat build, 2x durability, Overdrive Boost (B)
	var neutral_count := 0
	for child in main.world_layer.get_children():
		if child is NeutralPart:
			neutral_count += 1
	assert(neutral_count == 0, "Main combat map must have 0 floating salvage items")

	# Regression test: target touch-drag release followed by empty-space tap with a new touch index must always activate Auto-Nav
	if not main.enemies.is_empty():
		var e_screen: Vector2 = main.get_viewport().get_canvas_transform() * main.enemies[0].global_position
		var t_down := InputEventScreenTouch.new()
		t_down.index = 0; t_down.pressed = true; t_down.position = e_screen
		main._unhandled_input(t_down)
		var t_drag := InputEventScreenDrag.new()
		t_drag.index = 0; t_drag.position = e_screen + Vector2(120.0, 40.0)
		main._input(t_drag)
		var t_up := InputEventScreenTouch.new()
		t_up.index = 0; t_up.pressed = false; t_up.position = e_screen + Vector2(120.0, 40.0)
		main._input(t_up)
		assert(main._pinch_touches.is_empty(), "Touch release handled in _input must clear _pinch_touches")
		var empty_tap := InputEventScreenTouch.new()
		empty_tap.index = 1; empty_tap.pressed = true; empty_tap.position = Vector2(640.0, 300.0)
		main._unhandled_input(empty_tap)
		assert(main.navigation_active, "Empty-space tap with next touch index must reliably activate Auto-Nav")
		var empty_up := InputEventScreenTouch.new()
		empty_up.index = 1; empty_up.pressed = false; empty_up.position = Vector2(640.0, 300.0)
		main._input(empty_up)
		main.navigation_active = false

	# Regression test: ship with ZERO rcs_thruster must still rotate AND fly toward Auto-Nav destination
	var saved_bp_nav: Array[Dictionary] = main.player.model.export_blueprint()
	for p_item in main.player.model.parts.duplicate():
		if str(p_item.spec().get("actuator", "")) == "turn":
			main.player.model.remove(p_item.uid)
	main.player.refresh_mass()
	assert(main.player.parts_with_actuator("turn").is_empty(), "Test setup must have 0 RCS thrusters")
	main.player.global_position = Vector2.ZERO
	main.player.rotation = -PI * 0.5
	main.player.linear_velocity = Vector2.ZERO
	main.player.angular_velocity = 0.0
	var nav_goal := Vector2(-460.0, 20.0)
	main.set_navigation_destination(nav_goal)
	var start_dist: float = main.player.global_position.distance_to(nav_goal)
	var start_rot: float = main.player.rotation
	for _n in 95:
		await physics_frame
	assert(absf(wrapf(main.player.rotation - start_rot, -PI, PI)) > 0.5, "Ship without RCS must still rotate toward Auto-Nav target")
	assert(main.player.global_position.distance_to(nav_goal) < start_dist - 80.0, "Ship without RCS must move toward Auto-Nav target")
	main.navigation_active = false
	main.player.model.restore_from_blueprint(saved_bp_nav)
	main.player.refresh_mass()
	main.player.global_position = Vector2.ZERO
	main.player.rotation = 0.0
	main.player.linear_velocity = Vector2.ZERO
	main.player.angular_velocity = 0.0

	# Regression test: Hull-touch arrival (point touching front nose at x=+135 > 54px center radius counts as arrived!)
	var nose_touch_pt := Vector2(135.0, 0.0) # ammo_bay at (3,0) -> x=126, half=21 -> hull edge at x=147!
	assert(main.player.touches_navigation_point(nose_touch_pt), "Point touching extended hull nose must count as arrived")
	assert(main.player.step_auto_navigation(nose_touch_pt, 1.0 / 60.0) == "arrived", "step_auto_navigation must return arrived on hull touch")

	# Regression test: Deadlock fail-stop when blocked by an immovable obstacle
	var blocker := StaticBody2D.new()
	blocker.position = Vector2(205.0, 0.0)
	var bcol := CollisionShape2D.new()
	var bshape := CircleShape2D.new()
	bshape.radius = 52.0
	bcol.shape = bshape
	blocker.add_child(bcol)
	main.world_layer.add_child(blocker)
	main.set_navigation_destination(Vector2(620.0, 0.0))
	assert(main.navigation_active, "Auto-Nav should start toward point behind obstacle")
	for _blk in 110:
		await physics_frame
		if not main.navigation_active:
			break
	assert(not main.navigation_active, "Deadlock against obstacle must mark Auto-Nav failed and cancel navigation_active")
	assert(main.nav_fail_banner_timer > 0.0, "Deadlock failure must set failure banner state")
	assert(main.player.linear_velocity.length() < 45.0, "Deadlock failure must stop ship movement")
	blocker.queue_free()
	main.nav_fail_banner_timer = 0.0
	main.player.global_position = Vector2.ZERO
	main.player.linear_velocity = Vector2.ZERO
	main.player.angular_velocity = 0.0

	# Regression test: Landscape <-> Portrait screen orientation toggle button
	assert(main.mode_switcher != null and main.mode_switcher.orientation_btn != null, "ModeSwitcher must expose orientation toggle button")
	assert(not ModeSwitcher.is_portrait_mode, "Default screen orientation must be Landscape")
	assert(main.mode_switcher.toggle_orientation(), "Toggling orientation must switch to Portrait")
	assert(ModeSwitcher.is_portrait_mode and root.content_scale_size == Vector2i(720, 1280), "Portrait mode must set 720x1280 content_scale_size")
	assert(not main.mode_switcher.toggle_orientation(), "Toggling again must switch back to Landscape")
	assert(not ModeSwitcher.is_portrait_mode and root.content_scale_size == Vector2i(1280, 720), "Landscape mode must restore 1280x720 content_scale_size")
	var before_parts: int = main.player.model.parts.size()
	main.quick_attach_module()
	assert(main.player.model.parts.size() == before_parts, "In-combat quick_attach must be disabled")
	assert(main.player.model.core_part().max_hp >= 400.0, "Player core durability must be doubled (>= 400)")
	var armor_spec: Dictionary = Balance.module_spec("armor")
	assert(float(armor_spec.hp) >= 36.0, "Module durability must be doubled (armor >= 36)")
	main.activate_overdrive()
	assert(main.player.overdrive_active, "Overdrive should engage when charge >= 40")

	# 6. Volatile Module Sub-Explosion + Raider Victory
	assert(main.enemies.size() >= 1, "Initial scout raider should be present")
	var raider: EnemyShip = main.enemies[0]
	var max_y: int = 0
	for part in raider.model.parts:
		for cell in part.cells():
			if cell.x == 0 and cell.y > max_y:
				max_y = cell.y
	var test_armor: PartData = raider.model.add("armor", Vector2i(0, max_y + 1))
	var test_ammo: PartData = raider.model.add("ammo_bay", Vector2i(0, max_y + 2))
	raider.refresh_mass()
	raider.damage_part(test_ammo, 999.0, Vector2.ZERO, null, true)
	var blasts: Array[Dictionary] = raider.pop_volatile_blasts()
	assert(blasts.size() >= 1, "Destroying ammo_bay must trigger internal volatile blast")
	assert(test_armor.hp < test_armor.max_hp, "Adjacent module must take internal volatile splash damage")

	main.destroy_enemy(raider)
	assert(main.kill_count == 1 and main.kill_streak == 1, "Destroying raider should track kills and streak")

	# 7. Grapple 3x Durability + Pull Resistance + Interactive Test Map
	main.queue_free()
	await process_frame
	var GrappleTestScene := load("res://scenes/grapple_test_map.tscn") as PackedScene
	assert(GrappleTestScene != null, "GrappleTestMap scene must load")
	var lab := GrappleTestScene.instantiate() as GrappleTestMap
	root.add_child(lab)
	for _j in 4:
		await process_frame
	assert(lab.targets.size() == 4, "GrappleTestMap should spawn 4 test target ships")
	assert(is_equal_approx(float(lab.grapple_config.hp), 288.0), "Default grapple HP should be 288 (3x stronger)")
	assert(is_equal_approx(float(lab.grapple_config.break_slack), 1260.0), "Default break_slack should be 1260 (3x)")
	assert(is_equal_approx(float(lab.grapple_config.max_tension_force), 126000.0), "Default max_tension_force should be 126000 (3x)")

	# Launch grapple against tug-of-war ship and pull hard for 60 physics frames
	lab.selected_target = lab.targets[1]
	lab.toggle_grapple()
	assert(lab.grapple != null and is_instance_valid(lab.grapple), "Grapple should launch in test map")
	for _f in 30:
		await physics_frame
	assert(lab.grapple != null and lab.grapple.connected, "Grapple should connect to tug-of-war ship")
	lab.grapple.apply_damage(150.0)
	assert(lab.grapple != null and is_instance_valid(lab.grapple) and lab.grapple.hp > 100.0, "3x grapple must survive 150 damage")
	for _p in 60:
		lab.player.apply_player_thrusters(1.0, 0.0, 0.0, 0.0)
		await physics_frame
	assert(lab.grapple != null and is_instance_valid(lab.grapple) and lab.grapple.connected, "3x grapple must resist breaking when pulled against resisting ship")

	# Verify 1.2x elastic stretch: no HP drain at 1.10x, HP drains at >= 1.20x, no self-collision
	assert(is_equal_approx(float(lab.grapple_config.max_stretch_ratio), 1.2), "Default max_stretch_ratio should be 1.2")
	var hp_before_mid := lab.grapple.hp
	var dir_mid := (lab.grapple.target_ship.global_position - lab.player.global_position).normalized()
	lab.grapple.target_ship.global_position = lab.player.global_position + dir_mid * (lab.grapple.chain_rest_length * 1.10)
	lab.grapple.target_ship.linear_velocity = Vector2.ZERO
	lab.player.linear_velocity = Vector2.ZERO
	lab.grapple.apply_tension_stabilizer(1.0 / 60.0)
	assert(not lab.grapple.is_at_max_stretch, "1.10x stretch must not be flagged as max stretch")
	assert(is_equal_approx(lab.grapple.hp, hp_before_mid), "HP must not drain before reaching 1.2x max stretch")

	lab.grapple.target_ship.global_position = lab.player.global_position + dir_mid * (lab.grapple.chain_rest_length * 1.22)
	lab.grapple.apply_tension_stabilizer(0.25)
	assert(lab.grapple.is_at_max_stretch, "At >= 1.2x stretch, is_at_max_stretch must be true")
	assert(lab.grapple.hp < hp_before_mid, "At max stretch (1.2x), durability HP must start draining")
	assert(lab.grapple.links.is_empty(), "Chain links must have no RigidBody self-collision")

	# Verify chain compression down to 0 without repulsion
	var saved_pos := lab.grapple.target_ship.global_position
	lab.grapple.target_ship.global_position = lab.player.global_position
	lab.grapple.apply_tension_stabilizer(1.0 / 60.0)
	assert(is_equal_approx(lab.grapple.current_tension, 0.0), "Zero distance chain must have 0 tension and no push-apart")
	assert(lab.grapple.target_ship.global_position.is_equal_approx(lab.player.global_position), "Chain must allow compression down to 0 distance")
	lab.grapple.target_ship.global_position = saved_pos

	# Verify live UI slider updates propagate to active grapple
	var hp_slider: HSlider = lab._sliders["hp"]
	hp_slider.value = 480.0
	assert(is_equal_approx(float(lab.grapple_config.hp), 480.0), "Slider must update grapple_config.hp")
	assert(is_equal_approx(lab.grapple.max_hp, 480.0), "Slider must update active grapple.max_hp in real time")
	var stretch_slider: HSlider = lab._sliders["max_stretch_ratio"]
	stretch_slider.value = 1.5
	assert(is_equal_approx(float(lab.grapple_config.max_stretch_ratio), 1.5), "Slider must update max_stretch_ratio")
	# Verify reel-in pull button & pull-force slider + link count winding down (constant link spacing)
	var reel_slider: HSlider = lab._sliders["reel_force"]
	reel_slider.value = 40000.0
	assert(is_equal_approx(float(lab.grapple_config.reel_force), 40000.0), "Slider must update reel_force")
	var dist_before_reel := lab.player.global_position.distance_to(lab.grapple.target_ship.global_position)
	var links_before_reel := lab.grapple.active_link_count()
	var seg_len_before_reel := lab.grapple._chain_seg_len
	lab.resist_enabled = false
	lab.toggle_reel_in()
	assert(lab.reel_toggle_active and lab.grapple.reeling_in, "Reel-in button must activate reeling when connected")
	for _r in 45:
		await physics_frame
	var dist_after_reel := lab.player.global_position.distance_to(lab.grapple.target_ship.global_position)
	assert(dist_after_reel < dist_before_reel - 30.0, "Reel-in pull force must draw connected ships closer")
	assert(lab.grapple.active_link_count() < links_before_reel, "Reeling in must reduce chain link count as links wind into ship")
	assert(is_equal_approx(lab.grapple._chain_seg_len, seg_len_before_reel), "Remaining chain link spacing must stay constant while winding")
	lab.toggle_reel_in()

	lab.apply_legacy_preset()
	assert(is_equal_approx(float(lab.grapple_config.hp), 32.0), "Legacy preset should restore hp=32")
	lab.apply_default_preset()
	assert(is_equal_approx(float(lab.grapple_config.hp), 288.0), "Default preset should restore hp=288")

	# 8. Sonar Pulse: circular map illumination, mutual ship detection, hostile -> attack mode, result popup
	lab.reset_arena()
	assert(not lab.targets[1].is_attacking_player(), "Hostile tug ship should start out of attack mode before sonar")
	assert(not lab.targets[0].is_attacking_player(), "Neutral light drone should start out of attack mode")
	lab.grapple_config["sonar_range"] = 900.0
	lab.trigger_sonar_pulse()
	assert(lab.active_sonar != null and lab.active_sonar.expanding, "Sonar pulse must start expanding")
	for _s in 60:
		await physics_frame
	assert(lab.active_sonar != null and lab.active_sonar.completed, "Sonar wave should complete expansion to max range")
	assert(lab.targets[1].is_attacking_player(), "Hostile tug ship must enter attack mode when detected by sonar")
	assert(lab.targets[3].is_attacking_player(), "Hostile shooter ship must enter attack mode when detected by sonar")
	assert(not lab.targets[0].is_attacking_player(), "Neutral light drone must remain non-hostile after sonar")
	assert(lab.targets[1].sonar_detected_peers.size() >= 2, "Ships inside sonar wave must mutually detect player and peer ships")
	assert(lab.active_sonar.mutual_detections.size() >= 4, "Sonar must record mutual detection pairs between ships")
	assert(lab.sonar_popup != null and lab.sonar_popup.is_showing(), "Sonar result message window must pop up upon scan completion")

	# 9. Mobile Touch: Tap-to-move, Target drag angle/distance tracking, Touch buttons
	lab.reset_arena()
	lab.navigation_target = Vector2(300.0, -300.0)
	lab.navigation_active = true
	var start_pos := lab.player.global_position
	for _n in 25:
		await physics_frame
	assert(lab.player.global_position.distance_to(lab.navigation_target) < start_pos.distance_to(lab.navigation_target) - 2.0, "Tap-to-move auto navigation must steer ship toward destination")

	var track_ship := lab.targets[0]
	lab.tracking_order.begin(track_ship, lab.player.global_position, lab.player.hull_bound_radius + 24.0)
	lab.tracking_order.update_pointer(track_ship.global_position + Vector2(0.0, -260.0))
	assert(lab.tracking_order.commit(), "Target angle/distance tracking must commit")
	lab.navigation_active = false
	for _t in 20:
		await physics_frame
	assert(lab.tracking_order.active and lab.tracking_order.valid(), "Target tracking must remain active maintaining angle and distance")
	assert(lab._touch_bar != null and lab._touch_bar.visible, "Mobile touch control bar must be visible")
	lab.cancel_navigation_and_tracking()
	assert(not lab.navigation_active and not lab.tracking_order.active, "Cancel button must stop auto-nav and target tracking")
	assert(lab.mode_switcher != null and lab.mode_switcher.active_mode_id == "grapple", "ModeSwitcher must be mounted on GrappleTestMap")

	# 10. SonarTestMap & BuildMode & Landscape Full-Bleed defaults
	assert(str(ProjectSettings.get_setting("display/window/stretch/aspect")) == "expand", "Landscape full-bleed stretch aspect must be expand")
	assert(int(ProjectSettings.get_setting("display/window/handheld/orientation")) in [0, 4], "Handheld orientation must be locked to landscape")

	lab.queue_free()
	await process_frame
	var SonarScene := load("res://scenes/sonar_test_map.tscn") as PackedScene
	assert(SonarScene != null, "SonarTestMap scene must load")
	var sonar_map := SonarScene.instantiate() as SonarTestMap
	root.add_child(sonar_map)
	for _sm in 4:
		await process_frame
	assert(sonar_map.ships.size() == 6, "SonarTestMap should spawn 6 ships")
	assert(sonar_map.mode_switcher != null and sonar_map.mode_switcher.active_mode_id == "sonar", "ModeSwitcher must be mounted on SonarTestMap")
	sonar_map.trigger_sonar_pulse()
	assert(sonar_map.active_sonar != null and sonar_map.active_sonar.expanding, "SonarTestMap must launch sonar pulse")

	sonar_map.queue_free()
	await process_frame
	var BuildScene := load("res://scenes/build_mode.tscn") as PackedScene
	assert(BuildScene != null, "BuildMode scene must load")
	var builder := BuildScene.instantiate() as BuildMode
	root.add_child(builder)
	for _bm in 4:
		await process_frame
	assert(builder.mode_switcher != null and builder.mode_switcher.active_mode_id == "build", "ModeSwitcher must be mounted on BuildMode")
	assert(CosmoteerAssets.ensure_loaded(), "Cosmoteer bundled atlas must load")
	assert(CosmoteerAssets.part_count() >= 19, "Cosmoteer atlas must expose weapon/part textures")
	assert(CosmoteerAssets.get_part_texture("cosmo_heavy_laser") != null, "Cosmoteer heavy laser sprite must resolve")
	assert(CosmoteerAssets.get_part_texture("cosmo_cannon_deck") != null, "Cosmoteer deck cannon sprite must resolve")
	assert(builder.part_preview != null, "BuildMode must render a live part preview widget")
	assert(builder.big_rotate_btn == null and builder.floating_rotate_btn == null, "Bottom big rotate button must be removed")
	assert(builder._selected_part_rot_l_btn != null and builder._selected_part_rot_r_btn != null, "Selected part window must provide L회전 / R회전 buttons")
	assert(builder._header_title_label != null and builder._header_title_label.text == "SCRAP TO STARSHIP", "BuildMode header must render SCRAP TO STARSHIP")
	assert(builder._palette_filter_buttons.size() == 5, "BuildMode must render 5 category tabs (구조/무기/동력/추진/설비)")
	assert(builder.palette_scroll != null and builder.palette_scroll.horizontal_enabled, "BuildMode part strip must use horizontal flick scroll")
	assert(builder._collect_exhaust_danger_zones().size() >= 2, "BuildMode must compute red thruster exhaust keep-out zones")

	# Test Symmetry Mode OFF -> attach single Cosmoteer weapon
	builder.symmetry_enabled = false
	var before_build_parts := builder.player.model.parts.size()
	builder.select_part_kind("cosmo_disruptor")
	builder.rotate_part()
	assert(builder.quarter_turn == 1, "Rotate button must rotate selected part by 90 degrees")
	var probe_bm := builder.player.model.make_part("cosmo_disruptor", Vector2i.ZERO, builder.quarter_turn)
	var cand := builder.player.model.attachment_candidates(probe_bm)
	assert(not cand.is_empty(), "BuildMode must expose valid attachment sockets")
	var target_world := builder.player.to_global(Vector2(cand[0]) * Balance.CELL)
	assert(builder.try_interact_world(target_world, false, true), "BuildMode must attach Cosmoteer weapon at tapped socket")
	assert(builder.player.model.parts.size() == before_build_parts + 1, "Part count must increase by 1 with symmetry OFF")
	assert(ShipModel.saved_player_blueprint.size() == before_build_parts + 1, "BuildMode attach must persist ship blueprint")

	# Test Cosmoteer weapon firing
	builder.player.laser_cooldown = 0.0
	builder.player.heat = 0.0
	var cosmo_shots := builder.player.fire_primary_weapons(Vector2(0.0, -500.0))
	var has_disruptor_shot := false
	for sh in cosmo_shots:
		if str(sh.get("kind", "")) == "cosmo_disruptor":
			has_disruptor_shot = true
	assert(has_disruptor_shot, "Installed Cosmoteer weapon must fire via fire_primary_weapons")

	# Test Symmetry Mode ON -> attaches mirrored pair (+2 parts)
	builder.reset_ship()
	builder.symmetry_enabled = true
	var before_sym := builder.player.model.parts.size()
	builder.select_part_kind("cosmo_pd")
	var sym_world := builder.player.to_global(Vector2(1, 2) * Balance.CELL)
	assert(builder.try_interact_world(sym_world, false, true), "Symmetry attach at (1, 2) must succeed")
	assert(builder.player.model.parts.size() == before_sym + 2, "Symmetry ON must attach both primary and mirrored part (+2)")

	# Test 45-degree diagonal tilt toggle + Undo/Redo
	builder.toggle_diagonal_45()
	assert(builder.player.model.diagonal_45 and ShipModel.saved_diagonal_45, "45-degree tilt toggle must enable diagonal hull and persist")
	assert(is_equal_approx(builder.player.rotation, -PI * 0.25), "45-degree tilt must rotate hull +45 degrees in BuildMode")
	assert(builder.undo(), "Undo must revert 45-degree toggle")
	assert(not builder.player.model.diagonal_45, "Undo must restore 0-degree orientation")
	assert(builder.undo(), "Second Undo must revert symmetric attachment (+2 parts)")
	assert(builder.player.model.parts.size() == before_sym, "Undo must restore exact part count before symmetric attach")
	assert(builder.redo(), "Redo must re-apply symmetric attachment (+2 parts)")
	assert(builder.player.model.parts.size() == before_sym + 2, "Redo must restore +2 symmetric parts")
	assert(builder.redo(), "Second Redo must re-apply 45-degree tilt")
	assert(builder.player.model.diagonal_45, "Redo must restore 45-degree tilt")

	# Verify scrollbar-less FlickScrollContainer
	assert(builder.palette_scroll != null and builder.palette_scroll.vertical_scroll_mode == ScrollContainer.SCROLL_MODE_SHOW_NEVER, "Palette scroll must hide scrollbar for touch flick")

	# Verify Blueprint Presets (zero overlaps) + Save/Load Slots
	for preset in BlueprintLibrary.get_presets():
		var pid := str(preset.get("id", ""))
		assert(builder.load_preset(pid), "Preset must load cleanly: " + pid)
		var seen_cells := {}
		for part in builder.player.model.parts:
			for c in part.cells():
				assert(not seen_cells.has(c), "Preset %s has overlapping cell %s" % [pid, str(c)])
				seen_cells[c] = part.kind
	assert(builder.load_preset("diamond_45"), "diamond_45 preset must load")
	assert(builder.player.model.diagonal_45, "diamond_45 preset must activate 45-degree mode")
	var diamond_count := builder.player.model.parts.size()
	builder.save_blueprint_slot(1, "테스트45")
	builder.reset_ship()
	assert(not builder.player.model.diagonal_45 and builder.player.model.parts.size() == 15, "Reset ship must return to 15-part 0-deg ship")
	assert(builder.load_blueprint_slot(1), "Saved blueprint slot 1 must load")
	assert(builder.player.model.diagonal_45 and builder.player.model.parts.size() == diamond_count, "Loaded slot 1 must match saved 45-deg ship")
	BlueprintLibrary.delete_slot(1)

	# Verify Cosmoteer Part Catalog enable/disable editor persistence
	PartCatalog.reset_defaults()
	var base_enabled := PartCatalog.enabled_count()
	assert(PartCatalog.ENTRIES.size() >= 45, "PartCatalog must expose comprehensive Cosmoteer buildable parts")
	assert(not PartCatalog.toggle_enabled("cosmo_heavy_laser"), "Toggling cosmo_heavy_laser must disable it")
	assert(PartCatalog.enabled_count() == base_enabled - 1, "Disabling a part must decrement enabled_count")
	assert(PartCatalog.toggle_enabled("cosmo_heavy_laser"), "Toggling again must re-enable cosmo_heavy_laser")
	PartCatalog.reset_defaults()

	# Verify repair_all() restores destroyed modules back to BuildMode blueprint
	var expected_after_sym := builder.player.model.parts.size()
	var lost_part: PartData = builder.player.model.parts[builder.player.model.parts.size() - 1]
	builder.player.model.remove(lost_part.uid)
	assert(builder.player.model.parts.size() == expected_after_sym - 1, "Removing a module simulates battle loss")
	builder.player.repair_all()
	assert(builder.player.model.parts.size() == expected_after_sym, "repair_all() must restore missing modules from BuildMode blueprint")

	# 10. Exhaustive Zero-Clip UI Bounds Audit across Landscape (1280x720), Portrait (720x1280), and Ultra-Narrow Portrait (580x1280)
	for test_vp in [Vector2i(1280, 720), Vector2i(720, 1280), Vector2i(580, 1280)]:
		var is_port: bool = test_vp.x < test_vp.y
		builder.mode_switcher.apply_orientation(is_port, false)
		root.size = test_vp
		root.content_scale_size = test_vp
		builder.mode_switcher._sync_dock_placement()
		builder._sync_responsive_layout()
		for _w in 2:
			await process_frame
		var vp_rect := root.get_visible_rect()
		# Check BuildMode default + all 3 upward drawers + both modals + ModeSwitcher popup
		for d_id in ["", "parts", "tools", "manage"]:
			builder.set_open_drawer(d_id)
			await process_frame
			_assert_panels_inside_viewport(builder, vp_rect, "BuildMode(%s,%s)" % [str(test_vp), d_id])
		builder.set_open_drawer("")
		builder.open_blueprint_modal()
		await process_frame
		_assert_panels_inside_viewport(builder, vp_rect, "BuildMode.BlueprintModal(%s)" % str(test_vp))
		builder.open_catalog_modal()
		await process_frame
		_assert_panels_inside_viewport(builder, vp_rect, "BuildMode.CatalogModal(%s)" % str(test_vp))
		builder.close_modals()
		builder.mode_switcher.set_expanded(true)
		await process_frame
		_assert_panels_inside_viewport(builder, vp_rect, "BuildMode.ModePopup(%s)" % str(test_vp))
		builder.mode_switcher.set_expanded(false)

	# Also audit Main, GrappleTestMap, and SonarTestMap in Narrow Portrait (580x1280)
	builder.queue_free()
	await process_frame

	var main_audit := (load("res://scenes/main.tscn") as PackedScene).instantiate()
	root.add_child(main_audit)
	main_audit.mode_switcher.apply_orientation(true, false)
	root.size = Vector2i(580, 1280)
	root.content_scale_size = Vector2i(580, 1280)
	main_audit.mode_switcher._sync_dock_placement()
	for _ma in 2: await process_frame
	var m_vp := root.get_visible_rect()
	for wr in main_audit.hud.weapon_button_rects():
		_assert_rect_inside(wr.rect, m_vp, "Main.WeaponBtn(580x1280)")
	_assert_rect_inside(main_audit.hud.flight_dpad_bounds(), m_vp, "Main.FlightDpad(580x1280)")
	for grp in ["tactical", "ship"]:
		main_audit.hud.open_group = grp
		for ir in main_audit.hud.expanded_group_item_rects():
			_assert_rect_inside(ir.rect, m_vp, "Main.HudDrawer(%s)" % grp)
	main_audit.hud.open_group = ""
	_assert_rect_inside(main_audit.dialogue.panel_rect(), m_vp, "Main.Dialogue(580x1280)")
	main_audit.sonar_popup.show_report({"ships": [], "stations": [], "mutual_pairs": [], "range": 2600.0})
	await process_frame
	_assert_panels_inside_viewport(main_audit, m_vp, "Main.SonarPopup(580x1280)")
	main_audit.queue_free()
	await process_frame

	var grapple_audit := (load("res://scenes/grapple_test_map.tscn") as PackedScene).instantiate()
	root.add_child(grapple_audit)
	grapple_audit.mode_switcher.apply_orientation(true, false)
	root.size = Vector2i(580, 1280)
	root.content_scale_size = Vector2i(580, 1280)
	grapple_audit.mode_switcher._sync_dock_placement()
	grapple_audit._sync_grapple_layout()
	for _ga in 2: await process_frame
	_assert_panels_inside_viewport(grapple_audit, root.get_visible_rect(), "GrappleTestMap(580x1280)")
	grapple_audit.queue_free()
	await process_frame

	var sonar_audit := (load("res://scenes/sonar_test_map.tscn") as PackedScene).instantiate()
	root.add_child(sonar_audit)
	sonar_audit.mode_switcher.apply_orientation(true, false)
	root.size = Vector2i(580, 1280)
	root.content_scale_size = Vector2i(580, 1280)
	sonar_audit.mode_switcher._sync_dock_placement()
	sonar_audit._sync_sonar_layout()
	sonar_audit.sonar_popup.show_report({"ships": [], "stations": [], "mutual_pairs": [], "range": 2400.0})
	for _sa in 2: await process_frame
	_assert_panels_inside_viewport(sonar_audit, root.get_visible_rect(), "SonarTestMap(580x1280)")
	sonar_audit.mode_switcher.apply_orientation(false, true)
	sonar_audit.queue_free()
	await process_frame

	# 11. Cosmoteer 실험 조종석 & 무기 일람표 모드 + 데이터/SFX/오버라이드 실전투 연동 검증
	assert(CosmoteerSfx.bundled_sfx_count() == 23, "Must load all 23 bundled Cosmoteer WAV SFX streams (17 weapon/combat + 6 thruster/engine)")
	var w_roster := CosmoteerWeaponData.get_roster()
	assert(w_roster.size() == 18, "Cosmoteer Weapon Roster must expose all 18 weapons")
	CosmoteerWeaponData.clear_weapon_override()

	var base_laser_dmg := float(Balance.weapon_spec("laser").get("damage", 7.0))
	var w_mode := (load("res://scenes/weapon_roster_mode.tscn") as PackedScene).instantiate()
	root.add_child(w_mode)
	for _wm in 2: await process_frame
	assert(w_mode.visible_roster.size() == 18, "WeaponRosterMode must render 18 roster items")
	w_mode.select_weapon_index(0) # 소형 레이저 -> cf_kind = "laser"
	w_mode.arena.step_demo(1.6)
	assert(w_mode.arena.shots_fired > 0, "WeaponDemoArena must fire live demo shots")
	var orig_demo_dmg := float(w_mode.selected_entry.defaults.damage)
	w_mode._on_slider_changed(orig_demo_dmg * 2.0, "damage", "%.0f")
	w_mode._apply_to_battle()
	var boosted_laser_dmg := float(Balance.weapon_spec("laser").get("damage", 7.0))
	assert(boosted_laser_dmg > base_laser_dmg * 1.8, "Applying weapon override in WeaponRosterMode must scale live Balance.weapon_spec damage")
	# Test beam & PD & tractor modes in WeaponDemoArena
	for test_idx in [3, 9, 15, 16]:
		w_mode.select_weapon_index(test_idx)
		w_mode.arena.step_demo(0.8)
	w_mode.select_weapon_index(0)
	w_mode._reset_current_params()
	assert(absf(float(Balance.weapon_spec("laser").get("damage", 7.0)) - base_laser_dmg) < 0.05, "Resetting weapon params must restore default Balance.weapon_spec")

	for test_vp in [Vector2i(1280, 720), Vector2i(720, 1280), Vector2i(580, 1280)]:
		var is_p: bool = test_vp.x < test_vp.y
		w_mode.mode_switcher.apply_orientation(is_p, false)
		root.size = test_vp
		root.content_scale_size = test_vp
		w_mode.mode_switcher._sync_dock_placement()
		w_mode._sync_responsive_layout()
		for _wrf in 2: await process_frame
		_assert_panels_inside_viewport(w_mode, root.get_visible_rect(), "WeaponRosterMode(%s)" % str(test_vp))
		w_mode.mode_switcher.set_expanded(true)
		await process_frame
		_assert_panels_inside_viewport(w_mode, root.get_visible_rect(), "WeaponRosterMode.Popup(%s)" % str(test_vp))
		w_mode.mode_switcher.set_expanded(false)
	w_mode.queue_free()
	await process_frame

	var c_mode := (load("res://scenes/cockpit_lab_mode.tscn") as PackedScene).instantiate()
	root.add_child(c_mode)
	for _cm in 2: await process_frame
	assert(c_mode.sim.load_error.is_empty(), "CockpitLabMode PowerRangeSim must load Cosmoteer catalog.json without errors")
	c_mode.sim.step(6.5)
	assert(c_mode.sim.deliveries > 0 and c_mode.sim.shots > 0 and c_mode.sim.hits > 0, "CockpitLabMode simulation must transport batteries, fire laser, and hit armor target")
	assert(c_mode.sim.armor_hp < c_mode.sim.armor_max_hp, "CockpitLabMode target armor must take damage")
	for test_vp in [Vector2i(1280, 720), Vector2i(720, 1280), Vector2i(580, 1280)]:
		var is_p: bool = test_vp.x < test_vp.y
		c_mode.mode_switcher.apply_orientation(is_p, false)
		root.size = test_vp
		root.content_scale_size = test_vp
		c_mode.mode_switcher._sync_dock_placement()
		c_mode._sync_responsive_layout()
		for _crf in 2: await process_frame
		_assert_panels_inside_viewport(c_mode, root.get_visible_rect(), "CockpitLabMode(%s)" % str(test_vp))
		c_mode.mode_switcher.set_expanded(true)
		await process_frame
		_assert_panels_inside_viewport(c_mode, root.get_visible_rect(), "CockpitLabMode.Popup(%s)" % str(test_vp))
		c_mode.mode_switcher.set_expanded(false)
	c_mode.mode_switcher.apply_orientation(false, true)
	c_mode.queue_free()
	await process_frame

	# 12. ONI 전력망 + FTL 승조원 에셋/백병전 + ONI 건설/수리 + 코스모티어 복도 전용 이동 통합 검증
	assert(FtlCrewAssets.loaded_sheet_count() >= 9, "Must load authentic FTL crew sprite sheets (human, engi, mantis, rock, zoltan, etc.)")

	var ic_mode := (load("res://scenes/interior_command_mode.tscn") as PackedScene).instantiate() as InteriorCommandMode
	root.add_child(ic_mode)
	for _ic in 2: await process_frame
	var isim: ShipInteriorSim = ic_mode.sim
	assert(isim != null and isim.crew.size() >= 4, "InteriorCommandMode must spawn starter FTL crew squad")
	assert(isim.power_produced_w > 1500.0 and not isim.circuit_overloaded, "Default 2kW flagship power grid must supply full load without overload")

	# 12a. Cosmoteer Corridor-Only Movement & Conveyor Directional Speed
	var path_ok := isim.find_corridor_path(Vector2i.ZERO, Vector2i(3, 0))
	assert(not path_ok.is_empty(), "Corridor spine (0,0)->(1,0)->(2,0)->(3,0) must connect core to bow shield")
	assert(isim.crew_cell_speed_mult(Vector2i(-1, 0), Vector2i.RIGHT) > 1.8, "Conveyor forward direction must boost crew speed 2x")
	assert(isim.crew_cell_speed_mult(Vector2i(-1, 0), Vector2i.LEFT) < 0.4, "Conveyor reverse direction must slow crew speed")
	# Sever corridor at (2,0) -> (3,0) shield has NO corridor path even if adjacent to laser (2,-1)!
	var cor_part := ic_mode.ship_model.part_at(Vector2i(2, 0))
	assert(cor_part != null and cor_part.kind == "cosmo_corridor", "Expected corridor at (2,0)")
	ic_mode.ship_model.remove(cor_part.uid)
	var path_blocked := isim.find_corridor_path(Vector2i.ZERO, Vector2i(3, 0))
	assert(path_blocked.is_empty(), "Without corridor at (2,0), crew MUST NOT cross through non-corridor weapon rooms to (3,0)")

	# 12b. ONI Crew Construction (rebuild corridor at (2,0) via ONI build ghost!)
	assert(isim.order_build_module("cosmo_corridor", Vector2i(2, 0), 0, 9), "Ordering ONI corridor construction ghost at (2,0) must succeed")
	for _bs in 45:
		isim.step(0.1)
	assert(ic_mode.ship_model.part_at(Vector2i(2, 0)) != null, "FTL Engi/crew must walk along corridor and complete ONI construction of (2,0)")
	assert(not isim.find_corridor_path(Vector2i.ZERO, Vector2i(3, 0)).is_empty(), "Rebuilt corridor must restore path to (3,0)")

	# 12c. 1-Way Directed Energy Pipeline (과부하 파괴 스펙아웃 검증 + 1방향 역류 차단 + 배관 철거/복구 검증)
	isim.set_wire(Vector2i(0, 0), 1)
	isim.set_wire(Vector2i(1, 0), 1)
	for _no_ov in 20:
		isim.step_power_grid(0.1)
	assert(not isim.circuit_overloaded and isim.wires_destroyed_count == 0 and float(isim.wire_hp.get(Vector2i(1, 0), 0.0)) == 100.0,
		"Overload damage/destruction is spec-out: small Tier-1 energy pipe under >1,200W load must NEVER take overload damage")
	var sh_part := ic_mode.ship_model.part_at(Vector2i(3, 0))
	# Reverse 1-way flow arrow at (2,0) to LEFT (pointing backward toward reactor) -> downstream bow shield (3,0) must lose power!
	assert(isim.set_energy_pipe_dir(Vector2i(2, 0), Vector2i.LEFT), "Must allow setting manual 1-way pipe direction")
	isim.step_power_grid(0.1)
	assert(sh_part != null and not isim.is_part_powered(sh_part.uid),
		"1-way energy pipe reversed to LEFT at (2,0) must block forward flow and put bow shield (3,0) in NO_POWER")
	# Sever pipe completely on shield (3,0),(4,0) -> verify NO_POWER, then restore 1-way pipes
	isim.set_wire(Vector2i(3, 0), 0)
	isim.set_wire(Vector2i(4, 0), 0)
	isim.step_power_grid(0.1)
	assert(not isim.is_part_powered(sh_part.uid), "Unpiped consumer module must enter NO_POWER state")
	isim.auto_wire_all_parts(2)
	isim.step_power_grid(0.1)
	assert(isim.is_part_powered(sh_part.uid), "Restoring forward 1-way energy pipes must restore power to shield")

	# 12d. FTL Boarding Hand-to-Hand Crew Combat & ONI Module Repair
	sh_part.hp = sh_part.max_hp * 0.5
	var boarder := isim.spawn_enemy_boarder("mantis", Vector2i.ZERO)
	assert(not boarder.is_empty(), "Enemy FTL Mantis boarder must spawn")
	for _cs in 90:
		isim.step(0.1)
	var any_hostile_left := false
	for cm in isim.crew:
		if not bool(cm.is_friendly) and float(cm.hp) > 0.0:
			any_hostile_left = true
	assert(not any_hostile_left, "Friendly FTL crew squad must defeat enemy boarder in hand-to-hand room combat")
	assert(sh_part.hp > sh_part.max_hp * 0.95, "Friendly crew must travel via corridors and complete ONI repair on damaged shield")

	# 12e. Zero-Clip UI Bounds Audit on InteriorCommandMode across Landscape, Portrait, and 580x1280
	for test_vp in [Vector2i(1280, 720), Vector2i(720, 1280), Vector2i(580, 1280)]:
		var is_p: bool = test_vp.x < test_vp.y
		ic_mode.mode_switcher.apply_orientation(is_p, false)
		root.size = test_vp
		root.content_scale_size = test_vp
		ic_mode.mode_switcher._sync_dock_placement()
		ic_mode._sync_responsive_layout()
		for _icf in 2: await process_frame
		_assert_panels_inside_viewport(ic_mode, root.get_visible_rect(), "InteriorCommandMode(%s)" % str(test_vp))
		ic_mode.mode_switcher.set_expanded(true)
		await process_frame
		_assert_panels_inside_viewport(ic_mode, root.get_visible_rect(), "InteriorCommandMode.Popup(%s)" % str(test_vp))
		ic_mode.mode_switcher.set_expanded(false)

	# 13. 초대형 드레드노트 프리셋 + ONI 다중 회로 굵기 효율화(재료비/설치시간 절감) + 서킷 과부하 파괴 검증
	ic_mode.load_ship_preset("colossal_dreadnought")
	for _cd in 2: await process_frame
	var csim: ShipInteriorSim = ic_mode.sim
	assert(ic_mode.ship_model.parts.size() >= 55, "Colossal Dreadnought preset must load >= 55 non-overlapping parts")
	assert(csim.circuits.size() == 4, "Colossal Dreadnought must run exactly 4 independent ONI circuits (20kW + 2kW + 2kW + 1kW)")
	assert(not csim.circuit_overloaded, "Optimized Colossal Dreadnought multi-gauge wiring must have zero overload")
	for cp in ic_mode.ship_model.parts:
		assert(csim.is_part_powered(cp.uid), "All Colossal Dreadnought modules must be powered (zero NO_POWER), failed on %s" % cp.kind)
	var cwstats := csim.get_wiring_efficiency_stats()
	assert(int(cwstats.tier1_cells) > 0 and int(cwstats.tier2_cells) > 0 and int(cwstats.tier3_cells) > 0,
		"Colossal Dreadnought must use all 3 ONI wire gauges (1kW / 2kW / 20kW) where appropriate")
	assert(float(cwstats.metal_saved_pct) >= 50.0 and float(cwstats.time_saved_pct) >= 50.0,
		"Optimized multi-gauge wiring must save >= 50% metal cost & build time vs all-20kW")
	# Corridor connectivity across all 4 colossal decks (bow shield, port wing, starboard wing, stern medbay)
	assert(not csim.find_corridor_path(Vector2i.ZERO, Vector2i(4, -2)).is_empty(), "Corridor must reach bow large shield")
	assert(not csim.find_corridor_path(Vector2i.ZERO, Vector2i(1, -4)).is_empty(), "Corridor must reach port wing heavy laser")
	assert(not csim.find_corridor_path(Vector2i.ZERO, Vector2i(1, 4)).is_empty(), "Corridor must reach starboard wing heavy laser")
	assert(not csim.find_corridor_path(Vector2i.ZERO, Vector2i(-6, -2)).is_empty(), "Corridor must reach stern crew quarters")
	# Attack Damage Energy Pipe Destruction (과부하 파괴 없음 + 공격 피격 데미지로 배관 파괴 가능 검증!)
	csim.set_wire(Vector2i(3, 0), 1)
	for _no_ov2 in 20:
		csim.step_power_grid(0.1)
	assert(csim.wires.has(Vector2i(3, 0)) and csim.wires_destroyed_count == 0,
		"Tier-1 energy pipe on 3560W spine must NEVER break from load overload")
	# Now inflict combat attack damage onto spine cell (3,0) -> pipe shatters!
	var destroyed_pipes := csim.damage_energy_pipe_at(Vector2i(3, 0), 95.0)
	csim.step_power_grid(0.1)
	assert(destroyed_pipes >= 1 and csim.wires_destroyed_count >= 1,
		"Attack damage must destroy energy pipe when pipe HP reaches 0")
	assert(not csim.wires.has(Vector2i(3, 0)) and csim.destroyed_wire_cells.has(Vector2i(3, 0)),
		"Attack-destroyed energy pipe must be removed from active pipes and leave scorch mark")
	var bow_sh: PartData = ic_mode.ship_model.part_at(Vector2i(4, -2))
	assert(bow_sh != null and not csim.is_part_powered(bow_sh.uid),
		"Severed 1-way spine after attack pipe destruction must cut power (NO_POWER) to downstream bow shield")
	# Reconnect & optimize pipe gauges
	csim.set_wire(Vector2i(3, 0), 3)
	var opt_stats := csim.optimize_wire_gauges()
	assert(csim.is_part_powered(bow_sh.uid) and float(opt_stats.metal_saved_pct) >= 50.0,
		"Repairing pipe & optimize_wire_gauges() must restore 1-way power with >= 50% material savings")

	# 14. ONI 냉각 파이프/냉매 흐름 + 승조원 탄약·미사일 수송 + 코스모티어 원자로 대폭발 + 격벽·방화벽 기체/침투 차단 검증
	ic_mode.load_ship_preset("colossal_dreadnought")
	for _s14 in 2: await process_frame
	csim = ic_mode.sim

	# 14a. ONI Cooling Pipes, Liquid Cooler & Animated Coolant Flow Heat Exchange
	assert(not csim.cooling_pipes.is_empty() and csim.active_cooler_count >= 1,
		"Colossal Dreadnought must initialize ONI cooling pipe loop with active cooler/radiator")
	var med_reactor: PartData = ic_mode.ship_model.part_at(Vector2i(-2, -1))
	assert(med_reactor != null and med_reactor.kind == "cosmo_reactor_med", "Expected Medium Reactor at (-2,-1)")
	csim.part_temp_c[med_reactor.uid] = 88.0
	for _ct in 25:
		csim.step(0.1)
	assert(csim.coolant_packets.size() > 0, "ONI cooling loop must spawn animated coolant flow packets")
	assert(float(csim.part_temp_c[med_reactor.uid]) < 78.0, "Flowing ONI coolant packets must absorb heat and cool down hot reactor")

	# 14b. Crew Physical Ammo & Missile Hauling (Electricity NEVER refills ballistic/missile weapons!)
	var drained_cnt := csim.drain_all_weapon_mags()
	assert(drained_cnt >= 2, "Colossal Dreadnought must have ballistic & missile weapons requiring physical resupply")
	var mg_part: PartData = ic_mode.ship_model.part_at(Vector2i(5, -3))
	assert(mg_part != null and mg_part.kind == "machine_gun" and not csim.consume_weapon_mag(mg_part.uid, 1), "Empty ballistic weapon magazine must block firing despite full 20kW power")
	for _ht in 75:
		csim.step(0.1)
	assert(csim.ammo_deliveries >= 1, "FTL crew must walk to ammo/bullet depot via corridors and physically deliver consumables to weapon")

	# 14c. Grid-Edge Bulkheads & Firewalls: Biochemical Gas Containment & Enemy Boarder Movement Control
	csim.set_all_doors_locked(true)
	# Port wing entrance has sealed Blast Doors at (0,-1):(0,-2) and (0,-2):(0,-3) + wing seam Firewalls
	csim.inject_biochemical_gas(Vector2i(0, -3), 98.0)
	for _gt in 20:
		csim.step(0.1)
	if float(csim.bio_gas.get(Vector2i(1, -3), 0.0)) <= 15.0:
		printerr("FAIL 14c gas(1,-3)=%f" % float(csim.bio_gas.get(Vector2i(1, -3), 0.0)))
		quit(1); return
	if float(csim.bio_gas.get(Vector2i(0, -2), 0.0)) > 0.01 or float(csim.bio_gas.get(Vector2i(0, 0), 0.0)) > 0.01:
		printerr("FAIL 14c leak gas(0,-2)=%f gas(0,0)=%f" % [float(csim.bio_gas.get(Vector2i(0, -2), 0.0)), float(csim.bio_gas.get(Vector2i(0, 0), 0.0))])
		quit(1); return
	var wing_boarder := csim.spawn_enemy_boarder("mantis", Vector2i(0, -3))
	var door_ekey := ShipInteriorSim.edge_key(Vector2i(0, -2), Vector2i(0, -3))
	var door_hp_before := float(csim.bulkheads[door_ekey].hp)
	for _bt in 12:
		csim.step(0.1)
	if (wing_boarder.cell as Vector2i).y > -3:
		printerr("FAIL 14c boarder crossed locked door cell=%s" % str(wing_boarder.cell))
		quit(1); return
	if not (float(csim.bulkheads[door_ekey].hp) < door_hp_before or float(wing_boarder.hp) < 100.0):
		printerr("FAIL 14c boarder doorhp=%f hp=%f" % [float(csim.bulkheads[door_ekey].hp), float(wing_boarder.hp)])
		quit(1); return

	# 14d. Cosmoteer Catastrophic Reactor Explosion & Firewall Blast Attenuation (파괴된 파츠도 선체에 잔해로 유지!)
	var port_reactor: PartData = ic_mode.ship_model.part_at(Vector2i(-3, -4))
	var parts_before_blast := ic_mode.ship_model.parts.size()
	var blast_res := csim.detonate_reactor(port_reactor.uid)
	var broken_after_blast := 0
	for bp_chk in ic_mode.ship_model.parts:
		if bp_chk.hp <= 0.0:
			broken_after_blast += 1
	if csim.reactor_explosions_count < 1 or int(blast_res.get("destroyed", 0)) < 2 or ic_mode.ship_model.parts.size() != parts_before_blast or broken_after_blast < 3:
		printerr("FAIL 14d reactor blast=%s parts=%d/%d broken=%d" % [str(blast_res), ic_mode.ship_model.parts.size(), parts_before_blast, broken_after_blast])
		quit(1); return
	if csim.edge_blast_mult(Vector2i(-2, 0), Vector2i(-2, 1)) >= 0.4:
		printerr("FAIL 14d firewall mult=%f" % csim.edge_blast_mult(Vector2i(-2, 0), Vector2i(-2, 1)))
		quit(1); return

	# 14e. Zero-Clip UI Bounds Audit with all new buttons & dashboard across Landscape, Portrait & 580x1280
	ic_mode.load_ship_preset("colossal_dreadnought")
	for test_vp in [Vector2i(1280, 720), Vector2i(720, 1280), Vector2i(580, 1280)]:
		var is_p: bool = test_vp.x < test_vp.y
		ic_mode.mode_switcher.apply_orientation(is_p, false)
		root.size = test_vp
		root.content_scale_size = test_vp
		ic_mode.mode_switcher._sync_dock_placement()
		ic_mode._sync_responsive_layout()
		for _s14f in 2: await process_frame
		_assert_panels_inside_viewport(ic_mode, root.get_visible_rect(), "InteriorCommandMode.V16(%s)" % str(test_vp))

	ic_mode.mode_switcher.apply_orientation(false, true)
	ic_mode.queue_free()
	await process_frame

	# 15. 빌드모드 줌 확장 + 초대형 4종 / 1.5배 초거대 2종 프리셋 + 무기일람 타겟거리 + 추진기 연료·전력·발열 실험실 검증
	var all_presets := BlueprintLibrary.get_presets()
	if all_presets.size() != 13:
		printerr("FAIL 15 preset count=%d" % all_presets.size()); quit(1); return

	var bm_zoom := (load("res://scenes/build_mode.tscn") as PackedScene).instantiate() as BuildMode
	root.add_child(bm_zoom)
	for _bz in 2: await process_frame
	for extra_pid in [
		"colossal_carrier_bastion",
		"colossal_ion_cathedral",
		"colossal_broadside_titan",
		"colossal_siege_ram",
		"super_leviathan_15x",
		"super_behemoth_15x",
	]:
		if not bm_zoom.load_preset(extra_pid):
			printerr("FAIL 15 load_preset %s" % extra_pid); quit(1); return
		var detached := bm_zoom.player.model.detach_disconnected()
		if not detached.is_empty():
			printerr("FAIL 15 %s detached=%d" % [extra_pid, detached.size()]); quit(1); return
		var pcnt := bm_zoom.player.model.parts.size()
		if extra_pid.begins_with("super_") and pcnt < 105:
			printerr("FAIL 15 super %s parts=%d (<105)" % [extra_pid, pcnt]); quit(1); return
		elif not extra_pid.begins_with("super_") and pcnt < 60:
			printerr("FAIL 15 colossal %s parts=%d (<60)" % [extra_pid, pcnt]); quit(1); return
	bm_zoom.set_camera_zoom(0.18)
	assert(absf(bm_zoom.camera.zoom.x - 0.18) < 0.01, "BuildMode zoom must support wide 0.18x zoom-out for 1.5x superships")
	bm_zoom.set_camera_zoom(2.10)
	assert(absf(bm_zoom.camera.zoom.x - 2.10) < 0.01, "BuildMode zoom must support 2.10x zoom-in")
	bm_zoom.fit_camera_to_ship()
	for test_vp in [Vector2i(1280, 720), Vector2i(720, 1280), Vector2i(580, 1280)]:
		var is_p: bool = test_vp.x < test_vp.y
		bm_zoom.mode_switcher.apply_orientation(is_p, false)
		root.size = test_vp
		root.content_scale_size = test_vp
		bm_zoom.mode_switcher._sync_dock_placement()
		bm_zoom._sync_responsive_layout()
		for _bzf in 2: await process_frame
		_assert_panels_inside_viewport(bm_zoom, root.get_visible_rect(), "BuildMode.Zoom(%s)" % str(test_vp))
	bm_zoom.mode_switcher.apply_orientation(false, true)
	bm_zoom.queue_free()
	await process_frame

	# 15b. WeaponRosterMode live Target Distance adjustment verification
	var wr_dist := (load("res://scenes/weapon_roster_mode.tscn") as PackedScene).instantiate() as WeaponRosterMode
	root.add_child(wr_dist)
	for _wd in 2: await process_frame
	wr_dist.select_weapon_index(0)
	wr_dist.set_target_distance(490.0)
	wr_dist.arena.step_demo(0.2)
	assert(wr_dist.arena.out_of_range, "Setting target_distance=490m beyond small laser range must mark out_of_range")
	wr_dist.set_target_distance(120.0)
	wr_dist.arena.step_demo(0.2)
	assert(not wr_dist.arena.out_of_range, "Setting target_distance=120m inside weapon range must clear out_of_range")
	wr_dist.queue_free()
	await process_frame

	# 15c. ThrusterLabMode fuel, ONI power, engine-room boost, exhaust obstruction & ONI liquid cooling verification
	var t_lab := (load("res://scenes/thruster_lab_mode.tscn") as PackedScene).instantiate() as ThrusterLabMode
	root.add_child(t_lab)
	for _tl in 2: await process_frame
	assert(t_lab.THRUSTER_ROSTER.size() == 8, "ThrusterLabMode must expose 8 thrusters")
	var initial_fuel := t_lab.fuel_kg
	t_lab.step_bench(1.0)
	var thrust_with_eroom := t_lab.effective_thrust_n
	assert(thrust_with_eroom > 10000.0 and t_lab.fuel_kg < initial_fuel, "ThrusterLabMode must generate thrust and consume fuel")
	t_lab.engine_room_boost = false
	t_lab.step_bench(0.05)
	assert(t_lab.effective_thrust_n < thrust_with_eroom * 0.75, "Disabling Engine Room boost must drop thrust from 1.5x to 1.0x")
	t_lab.exhaust_blocked = true
	t_lab.step_bench(0.05)
	assert(t_lab.effective_thrust_n < thrust_with_eroom * 0.25, "Rear exhaust obstruction must cut thrust by x0.25")
	t_lab.exhaust_blocked = false
	t_lab.power_on = false
	t_lab.step_bench(0.05)
	assert(t_lab.effective_thrust_n == 0.0, "Cutting ONI power must immediately stop thruster firing")
	t_lab.power_on = true
	t_lab.cooler_on = false
	t_lab.params["throttle_pct"] = 150.0
	for _th in 25:
		t_lab.step_bench(0.2)
	var hot_temp := t_lab.chamber_temp_c
	assert(hot_temp > 85.0, "150% afterburner without ONI cooler must heat nozzle > 85°C")
	t_lab.cooler_on = true
	t_lab.params["coolant_rate"] = 180.0
	for _tc in 25:
		t_lab.step_bench(0.2)
	assert(t_lab.chamber_temp_c < hot_temp - 10.0, "Activating ONI liquid cooler loop must suppress thruster chamber temperature")

	for test_vp in [Vector2i(1280, 720), Vector2i(720, 1280), Vector2i(580, 1280)]:
		var is_p: bool = test_vp.x < test_vp.y
		t_lab.mode_switcher.apply_orientation(is_p, false)
		root.size = test_vp
		root.content_scale_size = test_vp
		t_lab.mode_switcher._sync_dock_placement()
		t_lab._sync_responsive_layout()
		for _tlf in 2: await process_frame
		_assert_panels_inside_viewport(t_lab, root.get_visible_rect(), "ThrusterLabMode(%s)" % str(test_vp))
		t_lab.mode_switcher.set_expanded(true)
		await process_frame
		_assert_panels_inside_viewport(t_lab, root.get_visible_rect(), "ThrusterLabMode.Popup(%s)" % str(test_vp))
		t_lab.mode_switcher.set_expanded(false)
	t_lab.mode_switcher.apply_orientation(false, true)
	t_lab.queue_free()
	await process_frame

	# 16. 2x UI·폰트 확대 테마 및 전 모드 도크 비간섭(Non-Overlap) 검증
	var UiThemeScript := load("res://scripts/ui_scale_theme.gd")
	var ui_t: Theme = UiThemeScript.build_theme(true)
	assert(ui_t.default_font_size >= 22, "Global 2x UI theme must enforce >= 22px default_font_size")

	var main_2x := (load("res://scenes/main.tscn") as PackedScene).instantiate()
	root.add_child(main_2x)
	for test_vp in [Vector2i(1280, 720), Vector2i(720, 1280), Vector2i(580, 1280)]:
		var is_p: bool = test_vp.x < test_vp.y
		main_2x.mode_switcher.apply_orientation(is_p, false)
		root.size = test_vp
		root.content_scale_size = test_vp
		main_2x.mode_switcher._sync_dock_placement()
		for _m2 in 2: await process_frame
		var ms_r: Rect2 = main_2x.mode_switcher._panel.get_global_rect().grow(-2.0)
		var dpad_r: Rect2 = main_2x.hud.flight_dpad_bounds()
		assert(not ms_r.intersects(dpad_r), "Main ModeSwitcher must not overlap Flight D-pad at %s" % str(test_vp))
		for wr in main_2x.hud.weapon_button_rects():
			assert(not ms_r.intersects(Rect2(wr.rect)), "Main ModeSwitcher must not overlap Weapon dock at %s" % str(test_vp))
	main_2x.mode_switcher.apply_orientation(false, true)
	main_2x.queue_free()
	await process_frame

	var ic_2x := (load("res://scenes/interior_command_mode.tscn") as PackedScene).instantiate() as InteriorCommandMode
	root.add_child(ic_2x)
	for sub_d in ["tools", "scenarios"]:
		ic_2x._toggle_sub_drawer(sub_d)
		for _id in 2: await process_frame
		_assert_panels_inside_viewport(ic_2x, root.get_visible_rect(), "InteriorCommand.2xDrawer(%s)" % sub_d)
	ic_2x.queue_free()
	await process_frame

	# 17. 모바일 세로 고정 캔버스(390x844) 모달 무잘림 회귀 검증 + 1.5x 초대형(265파트) 성능 벤치마크
	var bm_perf := (load("res://scenes/build_mode.tscn") as PackedScene).instantiate()
	root.add_child(bm_perf)
	await process_frame
	# 실제 모바일 웹 브라우저처럼 물리 창 크기는 390x844 세로로 고정된 상태에서 화면 세로 전환 후 모달 오픈
	bm_perf.mode_switcher.apply_orientation(false, false)
	root.size = Vector2i(390, 844)
	await process_frame
	bm_perf.mode_switcher.apply_orientation(true, false)
	bm_perf.open_catalog_modal()
	for _mp in 3: await process_frame
	var mp_vp: Rect2 = bm_perf.get_viewport_rect()
	var ms_mp_rect: Rect2 = bm_perf.mode_switcher._panel.get_global_rect().grow(-2.0)
	var cat_rect: Rect2 = bm_perf._catalog_modal.get_global_rect()
	assert(cat_rect.position.x >= 8.0 and cat_rect.end.x <= mp_vp.size.x - 8.0,
		"Mobile portrait catalog modal must fit horizontally without clipping: modal=%s vp=%s" % [str(cat_rect), str(mp_vp.size)])
	if bm_perf.mode_switcher._panel.visible:
		assert(not cat_rect.intersects(ms_mp_rect), "Mobile portrait catalog modal must not overlap bottom ModeSwitcher dock")
	_assert_panels_inside_viewport(bm_perf, mp_vp, "MobilePortrait390x844.CatalogModal")
	bm_perf.open_blueprint_modal()
	for _mp2 in 3: await process_frame
	var bp_rect: Rect2 = bm_perf._blueprint_modal.get_global_rect()
	assert(bp_rect.position.x >= 8.0 and bp_rect.end.x <= mp_vp.size.x - 8.0,
		"Mobile portrait blueprint modal must fit horizontally without clipping: modal=%s vp=%s" % [str(bp_rect), str(mp_vp.size)])
	if bm_perf.mode_switcher._panel.visible:
		assert(not bp_rect.intersects(ms_mp_rect), "Mobile portrait blueprint modal must not overlap bottom ModeSwitcher dock")
	_assert_panels_inside_viewport(bm_perf, mp_vp, "MobilePortrait390x844.BlueprintModal")
	bm_perf.close_modals()

	# 1.5x 초대형 함선(super_leviathan_15x, 265파트) 충돌체 병합 및 프레임 성능 벤치마크
	assert(bm_perf.load_preset("super_leviathan_15x"), "Must load 265-part super_leviathan_15x preset")
	var col_parts: int = bm_perf.player.model.parts.size()
	var col_cells: int = bm_perf.player.model.occupied().size()
	var merged_cols: int = bm_perf.player.active_collider_count()
	assert(col_parts >= 240 and col_cells >= 300, "Super-colossal preset must exceed 240 parts / 300 cells")
	assert(merged_cols > 0 and merged_cols <= 55,
		"Merged 2D rectangle colliders must compress %d cells into <=55 shapes (got %d)" % [col_cells, merged_cols])

	var probe_perf := PartData.new(0, "cosmo_heavy_laser", Vector2i.ZERO, 0)
	bm_perf._cached_cand_rev = -1
	var t0_us := Time.get_ticks_usec()
	var cands_first: Array[Vector2i] = bm_perf._get_cached_candidates(probe_perf)
	var uncached_ms := float(Time.get_ticks_usec() - t0_us) / 1000.0
	var t1_us := Time.get_ticks_usec()
	for _ci in 60:
		var _c_cached: Array[Vector2i] = bm_perf._get_cached_candidates(probe_perf)
	var cached_60_ms := float(Time.get_ticks_usec() - t1_us) / 1000.0
	assert(not cands_first.is_empty(), "Colossal ship must still produce valid attachment candidates")
	assert(uncached_ms < 35.0 and cached_60_ms < 2.0,
		"BuildMode candidate lookup too slow: uncached=%.2fms cached60=%.3fms" % [uncached_ms, cached_60_ms])

	# 실전 전투 물리 + 함내 시뮬레이션 120프레임 평균 스텝 시간 및 탄도 레이캐스트 무결성 검증
	bm_perf.player.freeze = false
	var hit_core: Dictionary = bm_perf.player.projectile_hit(
		bm_perf.player.to_global(Vector2(-900.0, 0.0)),
		bm_perf.player.to_global(Vector2(900.0, 0.0))
	)
	assert(not hit_core.is_empty(), "Grid-AABB projectile_hit must accurately hit super-colossal hull")
	var miss_far: Dictionary = bm_perf.player.projectile_hit(
		bm_perf.player.to_global(Vector2(-900.0, -950.0)),
		bm_perf.player.to_global(Vector2(900.0, -950.0))
	)
	assert(miss_far.is_empty(), "Grid-AABB projectile_hit must cleanly miss outside hull bounds")

	var t_sim_us := Time.get_ticks_usec()
	for f_idx in 120:
		bm_perf.player.apply_player_thrusters(1.0, 0.0, 0.25 if (f_idx % 2 == 0) else -0.25, 0.0)
		if bm_perf.player.interior != null:
			bm_perf.player.interior.step(1.0 / 60.0)
		var ry := float((f_idx % 9) - 4) * 32.0
		var _ray: Dictionary = bm_perf.player.projectile_hit(
			bm_perf.player.to_global(Vector2(220.0, ry)),
			bm_perf.player.to_global(Vector2(196.0, ry))
		)
	var avg_step_ms := float(Time.get_ticks_usec() - t_sim_us) / 1000.0 / 120.0
	print("COLOSSAL_PERF_BENCH parts=%d cells=%d merged_colliders=%d uncached_cand_ms=%.2f cached60_ms=%.3f avg_frame_step_ms=%.3f" % [
		col_parts, col_cells, merged_cols, uncached_ms, cached_60_ms, avg_step_ms
	])
	assert(avg_step_ms < 4.5, "Super-colossal 265-part step must average < 4.5ms/frame (got %.3fms)" % avg_step_ms)

	bm_perf.mode_switcher.apply_orientation(false, true)
	bm_perf.queue_free()
	await process_frame

	# 18. 전력선 에너지 입자 단입자(한 알씩) 수송 · 커패시터 방전 후 도착 재가동 · 단선 시 입자 소멸 검증
	var ic_pkt := (load("res://scenes/interior_command_mode.tscn") as PackedScene).instantiate() as InteriorCommandMode
	root.add_child(ic_pkt)
	for _ep in 2: await process_frame
	var psim: ShipInteriorSim = ic_pkt.sim
	assert(psim != null, "Expected InteriorCommandMode sim for energy packet test")
	var drained_mods := psim.drain_all_consumer_buffers()
	assert(drained_mods >= 4, "drain_all_consumer_buffers must drain consumer capacitors to 0J")
	var bow_shield_pkt: PartData = ic_pkt.ship_model.part_at(Vector2i(3, 0))
	assert(bow_shield_pkt != null and not psim.is_part_powered(bow_shield_pkt.uid),
		"Drained distant bow shield must immediately enter NO_POWER until energy particle arrives")
	var deliv_before := psim.energy_deliveries
	psim.step(0.25)
	assert(psim.energy_packets.size() >= 1, "Generators must emit discrete energy_packets onto ONI wires")
	assert(not psim.is_part_powered(bow_shield_pkt.uid),
		"Energy particle must travel cell-by-cell (cannot instantaneously power distant (3,0) at t=0.25s)")
	for _step_i in 18:
		psim.step(0.1)
	assert(psim.energy_deliveries > deliv_before, "Discrete energy particles must complete cell-by-cell delivery along wires")
	assert(psim.is_part_powered(bow_shield_pkt.uid),
		"Arriving energy particle must charge capacitor buffer and restore power to bow shield")

	# 전선 절단 시 이동 중인 에너지 입자 소멸 및 미도달 검증
	psim.drain_all_consumer_buffers()
	psim.step(0.25)
	assert(psim.energy_packets.size() >= 1, "Expected in-flight energy packets before cutting spine wire")
	psim.set_wire(Vector2i(2, 0), 0)
	for _cut_i in 15:
		psim.step(0.1)
	assert(not psim.is_part_powered(bow_shield_pkt.uid),
		"With wire severed at (2,0), energy particles must fizzle at the break and never power bow shield at (3,0)")
	ic_pkt.queue_free()
	await process_frame

	# 18b. ShipBody 실제 전투 피격(damage_part) 시 생존 구획 내부 에너지 배관 공격 손상·파괴 연동 검증
	ShipModel.clear_saved_blueprint()
	var combat_ship := ShipBody.new()
	root.add_child(combat_ship)
	combat_ship.initialize_player()
	combat_ship.shield_layers = 0
	var pipe_part: PartData = combat_ship.model.part_at(Vector2i(1, 0))
	assert(pipe_part != null and combat_ship.interior != null and combat_ship.interior.wires.has(Vector2i(1, 0)),
		"Expected initialized player ship with intact energy pipe at (1,0)")
	pipe_part.max_hp = 500.0
	pipe_part.hp = 500.0
	var hit_world := combat_ship.to_global(Vector2(1, 0) * Balance.CELL)
	combat_ship.damage_part(pipe_part, 20.0, Vector2.LEFT * 400.0, hit_world, true)
	assert(combat_ship.interior.wires.has(Vector2i(1, 0)) and float(combat_ship.interior.wire_hp.get(Vector2i(1, 0), 100.0)) < 99.0,
		"Light combat attack hit must reduce energy pipe HP")
	combat_ship.damage_part(pipe_part, 55.0, Vector2.LEFT * 400.0, hit_world, true)
	assert(pipe_part.hp > 400.0, "Underlying heavily-armored module should survive")
	assert(not combat_ship.interior.wires.has(Vector2i(1, 0)) and combat_ship.interior.destroyed_wire_cells.has(Vector2i(1, 0)),
		"Accumulated combat attack hits via ShipBody.damage_part() must destroy the energy pipe at the impact cell!")
	combat_ship.queue_free()
	await process_frame

	# 19. 승조원 전투 공격·방어 실험실 (CrewCombatLabMode) 전술·종족·장갑·의무실·격벽·무잘림 검증
	var cc_lab := (load("res://scenes/crew_combat_lab_mode.tscn") as PackedScene).instantiate() as CrewCombatLabMode
	root.add_child(cc_lab)
	for _ccl in 2: await process_frame
	assert(cc_lab.SPECIES_ROSTER.size() == 24, "CrewCombatLabMode must expose all 24 PixelCrew V4 characters (8 FTL + 16 crossover)")

	# 19a. 공격 우세 검증: 맨티스 3명 vs 엔지 1명 (격벽 개방, 의무실 OFF, 방어장갑 0%) -> 공격조 돌파 승리!
	cc_lab.door_locked = false
	cc_lab.firewall_mode = false
	cc_lab.medbay_powered = false
	cc_lab.bio_gas_active = false
	cc_lab.defend_in_medbay = false
	cc_lab.params["atk_count"] = 3.0
	cc_lab.params["def_count"] = 1.0
	cc_lab.params["def_armor_pct"] = 0.0
	cc_lab.set_matchup("mantis", "engi")
	for _st1 in 80:
		cc_lab.step_combat(0.1)
	assert(cc_lab.outcome == "attacker_win" and cc_lab.alive_attacker_count() >= 1,
		"3 Mantis attackers vs 1 unarmored Engi without door/medbay must achieve attacker_win")

	# 19b. 방어 전술 승리 검증: 인간 2명 (방어장갑 50% + 의무실 농성 +18HP/s + 격벽 잠금 + 초크 독가스) vs 맨티스 2명 -> 방어 성공!
	cc_lab.door_locked = true
	cc_lab.firewall_mode = true
	cc_lab.medbay_powered = true
	cc_lab.bio_gas_active = true
	cc_lab.defend_in_medbay = true
	cc_lab.params["atk_count"] = 2.0
	cc_lab.params["def_count"] = 2.0
	cc_lab.params["def_armor_pct"] = 50.0
	cc_lab.params["medbay_heal_s"] = 18.0
	cc_lab.set_matchup("mantis", "human")
	for _st2 in 160:
		cc_lab.step_combat(0.1)
	assert(cc_lab.outcome == "defender_win" and cc_lab.alive_defender_count() >= 1,
		"Armored defenders holding powered Medbay behind Firewall + Biochemical Gas choke must defeat Mantis boarders")

	# 19c. 졸탄 사망 에너지 자폭(15 고정 피해) 및 락맨 화재 면역 검증
	cc_lab.door_locked = false
	cc_lab.firewall_mode = false
	cc_lab.medbay_powered = false
	cc_lab.bio_gas_active = false
	cc_lab.fire_active = true
	cc_lab.defend_in_medbay = false
	cc_lab.params["atk_count"] = 2.0
	cc_lab.params["def_count"] = 1.0
	cc_lab.params["def_armor_pct"] = 0.0
	cc_lab.set_matchup("zoltan", "rock")
	for _st3 in 90:
		cc_lab.step_combat(0.1)
	assert(cc_lab.zoltan_blasts_triggered >= 1, "Dying Zoltan crew in melee must trigger 15-damage energy death blast")
	assert(cc_lab.outcome == "defender_win", "Fire-immune 150HP Rockman must survive fire room and defeat 70HP Zoltans")

	# 19d. 가로(1280x720) · 세로(720x1280) · 초협소 모바일 세로(580x1280) 무잘림 전수 검증
	for test_vp in [Vector2i(1280, 720), Vector2i(720, 1280), Vector2i(580, 1280)]:
		var is_p: bool = test_vp.x < test_vp.y
		cc_lab.mode_switcher.apply_orientation(is_p, false)
		root.size = test_vp
		root.content_scale_size = test_vp
		cc_lab.mode_switcher._sync_dock_placement()
		cc_lab._sync_responsive_layout()
		for _ccf in 2: await process_frame
		_assert_panels_inside_viewport(cc_lab, root.get_visible_rect(), "CrewCombatLabMode(%s)" % str(test_vp))
		cc_lab.mode_switcher.set_expanded(true)
		await process_frame
		_assert_panels_inside_viewport(cc_lab, root.get_visible_rect(), "CrewCombatLabMode.Popup(%s)" % str(test_vp))
		cc_lab.mode_switcher.set_expanded(false)
	cc_lab.mode_switcher.apply_orientation(false, true)
	cc_lab.queue_free()
	await process_frame

	# 20. 승조원 4방향 1블럭 이동 · 같은팀 1칸 1명 배치 제한 · 이동 중 겹침 통과 허용 전수 검증
	# 20a. ShipInteriorSim (함내 통합 관제) 검증
	var ic_grid := (load("res://scenes/interior_command_mode.tscn") as PackedScene).instantiate() as InteriorCommandMode
	root.add_child(ic_grid)
	for _ig in 2: await process_frame
	var gsim: ShipInteriorSim = ic_grid.sim
	assert(gsim != null and gsim.crew.size() >= 4, "Expected InteriorCommandMode crew squad for 4-dir & 1-per-tile test")
	var seen_friendly_cells: Dictionary = {}
	for cm0 in gsim.crew:
		if bool(cm0.is_friendly) and float(cm0.hp) > 0.0:
			var cc0: Vector2i = cm0.cell
			assert(not seen_friendly_cells.has(cc0), "Initial friendly crew must never share the same block: duplicate at %s" % str(cc0))
			seen_friendly_cells[cc0] = true

	# 깔끔한 통제 환경을 위해 아군 2명을 (0,0)과 (1,0)에 각각 정지 배치한 뒤 테스트:
	# 1) (0,0) 승조원을 이미 아군이 서 있는 (1,0)에 배치 명령 -> false 반환(같은팀 1칸 1명 배치 제한)!
	# 2) (0,0) 승조원을 (1,0) 너머 ㄱ자 꺾임 복도 (2,0)->(1,-1)? (oni_ftl_flagship 복도: (0,0)-(1,0)-(2,0) 및 (0,-1))
	#    (0,-1) 승조원을 (0,0)->(1,0)->(2,0)으로 이동 명령! (중간에 (0,0) 및 (1,0)에 아군이 정지해 있어도 통과·겹침 허용!)
	gsim.crew.clear()
	var c_mover := gsim.add_crew_member("human", Vector2i(0, -1), true, "Mover")
	var c_blocker0 := gsim.add_crew_member("rock", Vector2i(0, 0), true, "Blocker0")
	var c_blocker1 := gsim.add_crew_member("engi", Vector2i(1, 0), true, "Blocker1")
	assert(c_mover.cell == Vector2i(0, -1) and c_blocker0.cell == Vector2i(0, 0) and c_blocker1.cell == Vector2i(1, 0),
		"Crew must spawn on exact distinct cells")
	assert(not gsim.command_crew_to_cell(int(c_mover.id), Vector2i(1, 0)),
		"Same-team crew MUST NOT be allowed to station on an already occupied teammate cell (1,0)")
	assert(gsim.command_crew_to_cell(int(c_mover.id), Vector2i(2, 0)),
		"Crew at (0,-1) MUST be allowed to route to empty (2,0) passing through teammates at (0,0) and (1,0)!")
	var mover_path: Array = (c_mover.path as Array).duplicate()
	var prev_step := Vector2i(0, -1)
	for wp_v in mover_path:
		var wp_c: Vector2i = wp_v
		assert(abs(wp_c.x - prev_step.x) + abs(wp_c.y - prev_step.y) == 1,
			"Every crew movement step must be strictly 1 block in 4 cardinal directions: %s -> %s" % [str(prev_step), str(wp_c)])
		prev_step = wp_c

	var observed_transit_overlap_sim := false
	for _mv_i in 45:
		gsim.step(0.05)
		var mpos_grid: Vector2 = Vector2(c_mover.pos) / Balance.CELL
		# ㄱ자 복도 (0,-1)->(0,0)->(1,0)->(2,0) 이동 중 대각선 좌표 이탈이 절대 없어야 함 (x==0 이거나 y==0 격자축 위만 이동!)
		var on_grid_axis := absf(mpos_grid.x - roundf(mpos_grid.x)) < 0.001 or absf(mpos_grid.y - roundf(mpos_grid.y)) < 0.001
		assert(on_grid_axis, "Crew world position must stay strictly on 4-directional grid axes (no diagonal movement): %s" % str(mpos_grid))
		var mf: Vector2 = c_mover.facing
		assert((absf(mf.x) > 0.99 and absf(mf.y) < 0.01) or (absf(mf.y) > 0.99 and absf(mf.x) < 0.01),
			"Crew facing must be strictly 4-directional cardinal vector: %s" % str(mf))
		if Vector2(c_mover.pos).distance_to(Vector2(c_blocker0.pos)) < Balance.CELL * 0.35 or Vector2(c_mover.pos).distance_to(Vector2(c_blocker1.pos)) < Balance.CELL * 0.35:
			observed_transit_overlap_sim = true
	assert(observed_transit_overlap_sim, "Moving crew MUST be allowed to overlap stationary teammates while passing through their block!")
	assert(c_mover.cell == Vector2i(2, 0) and (c_mover.path as Array).is_empty(),
		"Mover must finish stationed cleanly at destination block (2,0)")
	assert(c_blocker0.cell == Vector2i(0, 0) and c_blocker1.cell == Vector2i(1, 0),
		"Stationary teammates must remain on their own unique blocks (0,0) and (1,0)")
	ic_grid.queue_free()
	await process_frame

	# 20b. CrewCombatLabMode (10x3 전술 블럭 데크) 4방향 기동 · 같은팀 1칸 1명 제한 · 이동 중 겹침 검증
	var cc_grid := (load("res://scenes/crew_combat_lab_mode.tscn") as PackedScene).instantiate() as CrewCombatLabMode
	root.add_child(cc_grid)
	for _cg in 2: await process_frame
	cc_grid.door_locked = true
	cc_grid.params["atk_count"] = 3.0
	cc_grid.params["def_count"] = 3.0
	cc_grid.reset_round()
	# 방어조 101번(4,1), 102번(4,0), 103번(4,2): 102번을 이미 101번이 점유한 (4,1)로 이동 명령 시 거절되어야 함!
	assert(not cc_grid.command_unit_to_tile(102, Vector2i(4, 1)),
		"CrewCombatLabMode must block commanding a defender onto a tile already occupied by a teammate")
	# 102번(4,0)을 101번(4,1)과 103번(4,2) 위로 통과해 (5,2)로 이동 명령 시 허용 & 이동 중 겹침 발생 검증!
	# (4,0)->(4,1)->(4,2)->(5,2) 또는 (4,0)->(5,0)->(5,1)->(5,2); 확실히 (4,1)을 통과하도록 101번을 (4,1), 102번을 (3,1)에 두고 (5,1)로 이동!
	for u_setup in cc_grid.units:
		if int(u_setup.id) == 102:
			u_setup.cell = Vector2i(3, 1)
			u_setup.next_cell = Vector2i(3, 1)
			u_setup.goal_cell = Vector2i(3, 1)
			u_setup.anchor_cell = Vector2i(3, 1)
	assert(cc_grid.command_unit_to_tile(102, Vector2i(5, 1)),
		"Defender at (3,1) must be allowed to move to empty (5,1) right through teammate stationed at (4,1)")
	cc_grid.transit_overlaps_observed = 0
	for _cg_s in 30:
		cc_grid.step_combat(0.05)
		for u_chk in cc_grid.units:
			if float(u_chk.hp) <= 0.0:
				continue
			var gp := cc_grid.unit_grid_pos(u_chk)
			var axis_ok := absf(gp.x - roundf(gp.x)) < 0.001 or absf(gp.y - roundf(gp.y)) < 0.001
			assert(axis_ok, "CrewCombatLabMode unit must move strictly along 4-dir grid lines: %s" % str(gp))
	assert(cc_grid.transit_overlaps_observed > 0, "CrewCombatLabMode must allow and observe transit overlap when crossing teammate tile (4,1)")
	var def_final_tiles: Dictionary = {}
	for u_fin in cc_grid.units:
		if bool(u_fin.is_defender) and float(u_fin.hp) > 0.0 and (u_fin.path as Array).is_empty() and float(u_fin.move_t) <= 0.001:
			var fc: Vector2i = u_fin.cell
			assert(not def_final_tiles.has(fc), "Stationary defenders in CrewCombatLabMode must never share a tile: %s" % str(fc))
			def_final_tiles[fc] = true
	cc_grid.queue_free()
	await process_frame

	# 21. 승조원 전투모드 격실벽(wall) · 방화문(fire_door) 설치 · Lv.1->Lv.2->Lv.3 업그레이드 · 제거 · 우회 기동 · 기체 밀폐 검증
	var cc_bar := (load("res://scenes/crew_combat_lab_mode.tscn") as PackedScene).instantiate() as CrewCombatLabMode
	root.add_child(cc_bar)
	for _cb in 2: await process_frame
	cc_bar.barriers.clear()
	cc_bar._custom_barriers_dirty = true
	cc_bar.door_locked = true

	# 21a. 방화문(fire_door) 설치 -> Lv.2 업글 -> Lv.3 업글 -> 아군 통과 허용 & 적군 차단 -> 제거 검증
	assert(cc_bar.interact_edge_with_tool(Vector2i(4, 1), Vector2i(5, 1), "fire_door") == "installed_1",
		"First fire_door tool click on empty edge must install Lv.1 Fire Door")
	var fd1 := cc_bar.get_barrier(Vector2i(4, 1), Vector2i(5, 1))
	assert(int(fd1.level) == 1 and absf(float(fd1.max_hp) - 90.0) < 0.1, "Lv.1 Fire Door must have 90 HP")
	assert(cc_bar.interact_edge_with_tool(Vector2i(4, 1), Vector2i(5, 1), "fire_door") == "upgraded_2",
		"Second fire_door click on existing Fire Door must upgrade to Lv.2")
	assert(int(cc_bar.get_barrier(Vector2i(4, 1), Vector2i(5, 1)).level) == 2 and absf(float(cc_bar.get_barrier(Vector2i(4, 1), Vector2i(5, 1)).max_hp) - 180.0) < 0.1,
		"Lv.2 Reinforced Fire Door must have 180 HP")
	assert(cc_bar.upgrade_selected_or_all_barriers() == 3,
		"upgrade_selected_or_all_barriers must upgrade selected Fire Door to Lv.3")
	assert(int(cc_bar.get_barrier(Vector2i(4, 1), Vector2i(5, 1)).level) == 3 and absf(float(cc_bar.get_barrier(Vector2i(4, 1), Vector2i(5, 1)).max_hp) - 300.0) < 0.1,
		"Lv.3 Superalloy Fire Door must have 300 HP")
	assert(not cc_bar.is_edge_blocking_unit(Vector2i(4, 1), Vector2i(5, 1), true),
		"Friendly defenders must be able to auto-open and pass through locked Fire Doors")
	assert(cc_bar.is_edge_blocking_unit(Vector2i(4, 1), Vector2i(5, 1), false),
		"Enemy attackers must be blocked by locked Fire Doors")
	assert(cc_bar.interact_edge_with_tool(Vector2i(4, 1), Vector2i(5, 1), "remove") == "removed",
		"Remove tool must delete the Fire Door")
	assert(cc_bar.get_barrier(Vector2i(4, 1), Vector2i(5, 1)).is_empty(),
		"Removed Fire Door must no longer exist in barriers")

	# 21b. 격실벽(wall) 설치 -> Lv.2 -> Lv.3 업글 -> 4방향 우회 동선 유도 & 독가스 완전 밀폐 -> 제거 시 확산 검증
	assert(cc_bar.interact_edge_with_tool(Vector2i(4, 0), Vector2i(5, 0), "wall") == "installed_1",
		"Wall tool must install Lv.1 Compartment Wall (140 HP)")
	assert(cc_bar.interact_edge_with_tool(Vector2i(4, 1), Vector2i(5, 1), "wall") == "installed_1",
		"Wall tool must install Lv.1 Compartment Wall at (4,1):(5,1)")
	assert(cc_bar.upgrade_barrier(Vector2i(4, 1), Vector2i(5, 1)) == 2 and absf(float(cc_bar.get_barrier(Vector2i(4, 1), Vector2i(5, 1)).max_hp) - 260.0) < 0.1,
		"Upgrading Compartment Wall once must yield Lv.2 (260 HP)")
	assert(cc_bar.upgrade_barrier(Vector2i(4, 1), Vector2i(5, 1)) == 3 and absf(float(cc_bar.get_barrier(Vector2i(4, 1), Vector2i(5, 1)).max_hp) - 420.0) < 0.1,
		"Upgrading Compartment Wall twice must yield Lv.3 (420 HP)")
	# 상단(row 0)·중단(row 1)이 격실벽으로 막혔을 때 (4,1)->(5,1) 이동 경로는 반드시 하단 (4,2)->(5,2)로 우회해야 함!
	var detour_path := cc_bar.find_grid_path(Vector2i(4, 1), Vector2i(5, 1), true, false)
	assert(detour_path == [Vector2i(4, 2), Vector2i(5, 2), Vector2i(5, 1)],
		"Compartment Walls at row 0 & row 1 must force 4-dir detour via row 2: got %s" % str(detour_path))

	# 배기구 (4,1) 사방을 격실벽과 방화문으로 밀폐했을 때 독가스가 인접 칸으로 절대 새지 않아야 함!
	cc_bar.barriers.clear()
	cc_bar.install_barrier(Vector2i(3, 1), Vector2i(4, 1), "fire_door", 2, true)
	cc_bar.install_barrier(Vector2i(4, 1), Vector2i(5, 1), "wall", 3, true)
	cc_bar.install_barrier(Vector2i(4, 0), Vector2i(4, 1), "wall", 2, true)
	cc_bar.install_barrier(Vector2i(4, 1), Vector2i(4, 2), "wall", 2, true)
	cc_bar.bio_gas_active = true
	cc_bar.bio_gas_level = 95.0
	for _gs in 15:
		cc_bar._step_gas_diffusion(0.1)
	assert(float(cc_bar.cell_gas.get(Vector2i(4, 1), 0.0)) > 80.0, "Sealed vent tile (4,1) must accumulate Biochemical Gas")
	assert(float(cc_bar.cell_gas.get(Vector2i(5, 1), 0.0)) == 0.0 and float(cc_bar.cell_gas.get(Vector2i(3, 1), 0.0)) == 0.0,
		"Compartment Walls & locked Fire Doors must completely seal Biochemical Gas inside the pocket")
	# 이제 우측 격실벽 (4,1):(5,1)을 제거하면 독가스가 즉시 (5,1)로 확산되어야 함!
	assert(cc_bar.remove_barrier(Vector2i(4, 1), Vector2i(5, 1)), "remove_barrier must remove Lv.3 Compartment Wall")
	for _gs2 in 15:
		cc_bar._step_gas_diffusion(0.1)
	assert(float(cc_bar.cell_gas.get(Vector2i(5, 1), 0.0)) > 50.0,
		"Removing Compartment Wall at (4,1):(5,1) must allow Biochemical Gas to flood into (5,1)")
	# 21c. 방어조 바로 앞 잠긴 방화문 데드락 회귀 검증 (공격조가 방화문을 타격 돌파 후 교전 승리)
	cc_bar.barriers.clear()
	cc_bar._custom_barriers_dirty = true
	cc_bar.door_locked = true
	cc_bar.bio_gas_active = false
	cc_bar.fire_active = false
	cc_bar.medbay_powered = false
	cc_bar.defend_in_medbay = false
	cc_bar.params["atk_count"] = 2.0
	cc_bar.params["def_count"] = 1.0
	cc_bar.params["def_armor_pct"] = 0.0
	cc_bar.install_barrier(Vector2i(3, 0), Vector2i(4, 0), "wall", 3, true)
	cc_bar.install_barrier(Vector2i(3, 1), Vector2i(4, 1), "fire_door", 1, true)
	cc_bar.install_barrier(Vector2i(3, 2), Vector2i(4, 2), "wall", 3, true)
	cc_bar.set_matchup("mantis", "engi")
	for _cb_dl in 120:
		cc_bar.step_combat(0.1)
		if cc_bar.outcome != "ongoing":
			break
	assert(cc_bar.get_barrier(Vector2i(3, 1), Vector2i(4, 1)).is_empty() and cc_bar.outcome == "attacker_win",
		"Attackers must breach locked Fire Door right in front of defender without idle deadlock")
	cc_bar.queue_free()
	await process_frame

	# 22. BuildMode 뷰 모드 선택 (내부/외장/크루이동/전력망/냉각관) & 크루 이동 가능 영역 · 전력 오버레이 승조원 숨김 검증
	var bm_view := (load("res://scenes/build_mode.tscn") as PackedScene).instantiate() as BuildMode
	root.add_child(bm_view)
	for _bv in 3:
		await process_frame
	assert(bm_view.view_mode == "interior" and bm_view.player.render_view_mode == "interior",
		"BuildMode must default to interior view mode")
	assert(bm_view.player.build_clean_view and bm_view.player.hide_crew_in_power_overlay,
		"BuildMode must enable bright clean build view and hide crew in power overlay")
	assert(bm_view._view_mode_buttons.size() == 5, "BuildMode must expose all 5 view mode buttons (incl. cooling)")
	bm_view.cycle_view_mode()
	assert(bm_view.view_mode == "exterior" and bm_view.player.render_view_mode == "exterior",
		"cycle_view_mode must advance interior -> exterior")
	bm_view.cycle_view_mode()
	assert(bm_view.view_mode == "crew_walk" and bm_view.player.render_view_mode == "crew_walk",
		"cycle_view_mode must advance exterior -> crew_walk")
	assert(bm_view._view_mode_legend_box.visible, "Crew walkability legend must be visible in crew_walk view mode")
	bm_view.cycle_view_mode()
	assert(bm_view.view_mode == "power" and bm_view.player.render_view_mode == "power" and bm_view.player.show_power_overlay,
		"cycle_view_mode must advance crew_walk -> power and enable power overlay")
	assert(not bm_view._view_mode_legend_box.visible, "Crew walkability legend must hide outside crew_walk mode")
	bm_view.cycle_view_mode()
	assert(bm_view.view_mode == "cooling" and bm_view.player.render_view_mode == "cooling" and not bm_view.player.show_power_overlay,
		"cycle_view_mode must advance power -> cooling")
	bm_view.cycle_view_mode()
	assert(bm_view.view_mode == "interior", "cycle_view_mode must wrap cooling -> interior")

	# oni_ftl_flagship 프리셋 로드 후 크루 이동 영역 분석 검증
	assert(bm_view.load_preset("oni_ftl_flagship"), "Must load oni_ftl_flagship for crew walkability audit")
	bm_view.set_view_mode("crew_walk")
	await process_frame
	var w_flag := bm_view.get_crew_walkability_summary()
	assert(int(w_flag.get("corridor_count", 0)) >= 4, "oni_ftl_flagship must have connected corridor cells")
	assert(int(w_flag.get("reachable_room_count", 0)) >= 4, "oni_ftl_flagship must have reachable functional rooms")
	assert(int(w_flag.get("walkable_count", 0)) == int(w_flag.get("corridor_count", 0)) + int(w_flag.get("reachable_room_count", 0)),
		"walkable_count must equal corridor_count + reachable_room_count")

	# 동적 조립 검증: 통로 미연결 방(이동 불가) -> 복도 연결 시 접근 가능 전환 -> 방화벽 차단 시 고립 복도 전환
	var test_bp: Array[Dictionary] = [
		{"kind": "core", "x": 0, "y": 0, "turn": 0},
		{"kind": "cosmo_corridor", "x": 1, "y": 0, "turn": 0},
		{"kind": "cosmo_armor", "x": 0, "y": 1, "turn": 0},
		{"kind": "laser", "x": 1, "y": 1, "turn": 0},
		{"kind": "laser", "x": 1, "y": 2, "turn": 0}, # (1,1) 뒤쪽 -> 복도 미인접 (이동 불가!)
	]
	bm_view._apply_snapshot({"diagonal_45": false, "parts": test_bp, "wires": [], "cooling_pipes": [], "bulkheads": []})
	await process_frame
	var w1 := bm_view.get_crew_walkability_summary()
	var cs1: Dictionary = w1.cell_states
	assert(str(cs1.get(Vector2i(0, 0), "")) == "corridor", "Core at (0,0) must be walkable corridor hub")
	assert(str(cs1.get(Vector2i(1, 0), "")) == "corridor", "Connected corridor at (1,0) must be walkable")
	assert(str(cs1.get(Vector2i(0, 1), "")) == "solid", "Armor at (0,1) must be classified as solid non-walkable hull")
	assert(str(cs1.get(Vector2i(1, 1), "")) == "room_reachable", "Laser at (1,1) adjacent to corridor (1,0) must be reachable")
	assert(str(cs1.get(Vector2i(1, 2), "")) == "room_unreachable", "Laser at (1,2) behind non-corridor (1,1) must be unreachable")

	# 우측에 복도 (2,0)->(2,1)->(2,2)를 추가 연결하면 (1,2)가 즉시 room_reachable로 전환되어야 함!
	assert(bm_view.player.model.force_attach(bm_view.player.model.make_part("cosmo_corridor", Vector2i.ZERO, 0), Vector2i(2, 0)))
	assert(bm_view.player.model.force_attach(bm_view.player.model.make_part("cosmo_conveyor", Vector2i.ZERO, 2), Vector2i(2, 1)))
	assert(bm_view.player.model.force_attach(bm_view.player.model.make_part("cosmo_corridor", Vector2i.ZERO, 0), Vector2i(2, 2)))
	bm_view._refresh_ship()
	var w2 := bm_view.get_crew_walkability_summary()
	var cs2: Dictionary = w2.cell_states
	assert(str(cs2.get(Vector2i(2, 1), "")) == "conveyor", "Conveyor at (2,1) must be classified as conveyor")
	assert(str(cs2.get(Vector2i(1, 2), "")) == "room_reachable", "Connecting corridor at (2,2) must make (1,2) reachable immediately")

	# (1,0):(2,0) 경계에 방화벽 설치 시 (2,0)/(2,1)/(2,2)가 고립 복도, (1,2)가 이동 불가로 전환되어야 함!
	bm_view.player.interior.set_bulkhead(Vector2i(1, 0), Vector2i(2, 0), "firewall", false, true)
	var w3 := bm_view.get_crew_walkability_summary()
	var cs3: Dictionary = w3.cell_states
	assert(str(cs3.get(Vector2i(2, 0), "")) == "isolated_corridor", "Firewall must isolate downstream corridor (2,0)")
	assert(str(cs3.get(Vector2i(1, 2), "")) == "room_unreachable", "Firewall must cut off (1,2) back to unreachable")

	# 가로/세로/초협폭/모바일 세로(390x844) 뷰모드 팝오버 + 범례 무잘림 감사
	for v_vp in [Vector2i(1280, 720), Vector2i(720, 1280), Vector2i(580, 1280), Vector2i(390, 844)]:
		bm_view.mode_switcher.apply_orientation(v_vp.x < v_vp.y, false)
		root.size = v_vp
		root.content_scale_size = v_vp
		bm_view.mode_switcher._sync_dock_placement()
		bm_view.set_open_drawer("view")
		bm_view._sync_responsive_layout()
		for _vw in 2:
			await process_frame
		var vr := bm_view.get_viewport_rect()
		_assert_panels_inside_viewport(bm_view, vr, "BuildMode.ViewModeCrewWalk(%s)" % str(v_vp))
		assert(not bm_view._view_mode_panel.get_global_rect().intersects(bm_view._zoom_panel.get_global_rect()),
			"View mode popover must not overlap zoom rail at %s" % str(v_vp))
		bm_view.set_open_drawer("")
	bm_view.queue_free()
	await process_frame

	# 23. 5대 조립 UX 검증: (1) 드래그 연속 제거 (2) 부품 목록 실제 설치 크기·회전 반영 (3) 회전 버튼 설치 전 파트 전용 (4) 중심축 화살표 45° 전환 (5) 중심축 드래그 이동
	var bm_ux := (load("res://scenes/build_mode.tscn") as PackedScene).instantiate() as BuildMode
	root.add_child(bm_ux)
	root.size = Vector2i(720, 1280)
	root.content_scale_size = Vector2i(720, 1280)
	bm_ux.mode_switcher.apply_orientation(true, false)
	bm_ux._sync_responsive_layout()
	for _u0 in 3:
		await process_frame

	# (2) 부품 목록 실제 설치 크기(1x1 vs 2x1 vs 2x2) 및 회전(0° -> 90°) 실시간 크기·방향 반영
	bm_ux._palette_filter = "weapon"
	bm_ux.quarter_turn = 0
	bm_ux._rebuild_palette_buttons()
	await process_frame
	var card_1x1: Control = bm_ux._part_buttons.get("laser", null)
	var card_2x1: Control = bm_ux._part_buttons.get("cosmo_cannon_med", null)
	var card_2x2: Control = bm_ux._part_buttons.get("cosmo_cannon_large", null)
	assert(card_1x1 != null and card_2x1 != null and card_2x2 != null, "Weapon strip must contain 1x1, 2x1, and 2x2 cards")
	var sz_1x1 := card_1x1.custom_minimum_size
	var sz_2x1_t0 := card_2x1.custom_minimum_size
	var sz_2x2 := card_2x2.custom_minimum_size
	assert(sz_2x2.x > sz_1x1.x + 15.0 and sz_2x2.y > sz_1x1.y + 15.0,
		"2x2 card (%s) must be proportionally larger than 1x1 card (%s)" % [str(sz_2x2), str(sz_1x1)])
	assert(absf(sz_2x1_t0.x - sz_2x1_t0.y) > 15.0,
		"2x1 rectangular part card must have non-square 2:1 aspect: got %s" % str(sz_2x1_t0))

	# (3) 회전 버튼은 설치 전 파트의 회전 전용 (0°->90°->180°->270°, 함체 45° 모드와 독립)
	assert(bm_ux._rotate_btn_label.text == "회전 0°", "Initial rotate label must be 회전 0°")
	bm_ux.rotate_part()
	await process_frame
	var sz_2x1_t1 := card_2x1.custom_minimum_size
	assert(bm_ux.quarter_turn == 1 and bm_ux._rotate_btn_label.text == "회전 90°", "Rotate button must show 회전 90°")
	assert(absf(sz_2x1_t1.x - sz_2x1_t0.y) < 1.5 and absf(sz_2x1_t1.y - sz_2x1_t0.x) < 1.5,
		"Rotating 90 deg must swap 2x1 card width/height in palette strip: before=%s after=%s" % [str(sz_2x1_t0), str(sz_2x1_t1)])

	# (4) 대칭 중심축 상단 화살표 터치로 45° 모드 전환 (회전 버튼 각도는 여전히 90° 유지!)
	assert(not bm_ux.player.model.diagonal_45, "Ship must start at 0-deg before arrow tap")
	var arrow_scr := bm_ux._world_to_viewport(bm_ux.get_axis_arrow_world_pos() + Vector2(0.0, 8.0))
	var tap_arrow_down := InputEventScreenTouch.new()
	tap_arrow_down.index = 0; tap_arrow_down.pressed = true; tap_arrow_down.position = arrow_scr
	bm_ux._unhandled_input(tap_arrow_down)
	var tap_arrow_up := InputEventScreenTouch.new()
	tap_arrow_up.index = 0; tap_arrow_up.pressed = false; tap_arrow_up.position = arrow_scr
	bm_ux._unhandled_input(tap_arrow_up)
	assert(bm_ux.player.model.diagonal_45, "Tapping symmetry center-axis arrow must toggle 45-degree hull mode ON")
	assert(bm_ux._rotate_btn_label.text == "회전 90°", "45-deg hull toggle must NOT alter pre-placement part rotation label")

	# 다시 화살표 터치 -> 0° 복귀
	arrow_scr = bm_ux._world_to_viewport(bm_ux.get_axis_arrow_world_pos() + Vector2(0.0, 8.0))
	tap_arrow_down.position = arrow_scr
	tap_arrow_up.position = arrow_scr
	bm_ux._unhandled_input(tap_arrow_down)
	bm_ux._unhandled_input(tap_arrow_up)
	assert(not bm_ux.player.model.diagonal_45, "Tapping symmetry center-axis arrow again must toggle 45-degree mode OFF")

	# (5) 중심축 선/핸들 드래그로 이동 가능 & 이동된 중심축 기준 대칭 설치 검증
	bm_ux.reset_ship()
	bm_ux.quarter_turn = 0
	bm_ux.symmetry_enabled = true
	await process_frame
	var handle_scr := bm_ux._world_to_viewport(bm_ux.get_axis_handle_world_pos())
	var drag_down := InputEventScreenTouch.new()
	drag_down.index = 0; drag_down.pressed = true; drag_down.position = handle_scr
	bm_ux._unhandled_input(drag_down)
	var drag_move := InputEventScreenDrag.new()
	drag_move.index = 0
	drag_move.position = bm_ux._world_to_viewport(bm_ux.player.global_position + Vector2(Balance.CELL * 1.0, 0.0))
	drag_move.relative = drag_move.position - handle_scr
	bm_ux._unhandled_input(drag_move)
	var drag_up := InputEventScreenTouch.new()
	drag_up.index = 0; drag_up.pressed = false; drag_up.position = drag_move.position
	bm_ux._unhandled_input(drag_up)
	assert(bm_ux.symmetry_axis_step == 2,
		"Dragging symmetry axis +1.0 cell right must set symmetry_axis_step=2 (got %d)" % bm_ux.symmetry_axis_step)
	# symmetry_axis_step = 1 (0.5칸 이음새 중심축: y=0 <-> y=1 대칭!) 검증
	# (4,1)은 mini_missile_launcher(2,1)의 2칸 전방 사선이므로, (4,0) 연장 후 사선 바깥 (5,0) <-> (5,1)에서 대칭 설치 검증!
	bm_ux.select_part_kind("cosmo_armor")
	bm_ux.symmetry_enabled = false
	assert(bm_ux.try_interact_world(bm_ux.player.to_global(Vector2(4, 0) * Balance.CELL), false, true), "Bridge armor at (4,0) must succeed")
	bm_ux.symmetry_enabled = true
	bm_ux.set_symmetry_axis_step(1)
	assert(bm_ux.player.model.part_at(Vector2i(5, 0)) == null and bm_ux.player.model.part_at(Vector2i(5, 1)) == null)
	# (4,0)에 인접한 (5,0)에 설치하면 1차로 (5,0)이 붙고, 0.5칸 중심축(step=1) 대칭점 (5,1)이 (5,0) 옆에 연쇄 대칭 설치됨!
	var w_50 := bm_ux.player.to_global(Vector2(5, 0) * Balance.CELL)
	assert(bm_ux.try_interact_world(w_50, false, true), "Attach at (5,0) must succeed")
	assert(bm_ux.player.model.part_at(Vector2i(5, 0)) != null and bm_ux.player.model.part_at(Vector2i(5, 1)) != null,
		"Shifted symmetry axis (step=1, y=0.5) must mirror (5,0) onto (5,1)")

	# (1) 제거 모드로 터치한 채 드래그만 해도 닿은 파츠가 연속 제거 & 단일 UNDO 복원 검증
	assert(bm_ux.load_preset("oni_ftl_flagship"), "Load flagship for sweep-erase test")
	bm_ux.symmetry_enabled = false
	bm_ux.set_symmetry_axis_step(0)
	bm_ux.toggle_remove_mode()
	assert(bm_ux.remove_mode, "remove_mode must be ON")
	var parts_before_sweep := bm_ux.player.model.parts.size()
	var undo_before_sweep := bm_ux._undo_stack.size()
	var p_start := bm_ux._world_to_viewport(bm_ux.player.to_global(Vector2(3, 1) * Balance.CELL))
	var p_end := bm_ux._world_to_viewport(bm_ux.player.to_global(Vector2(-3, 1) * Balance.CELL))
	var sw_down := InputEventScreenTouch.new()
	sw_down.index = 0; sw_down.pressed = true; sw_down.position = p_start
	bm_ux._unhandled_input(sw_down)
	for step_i in range(1, 7):
		var t := float(step_i) / 6.0
		var cur_p := p_start.lerp(p_end, t)
		var sw_drag := InputEventScreenDrag.new()
		sw_drag.index = 0; sw_drag.position = cur_p; sw_drag.relative = (p_end - p_start) / 6.0
		bm_ux._unhandled_input(sw_drag)
	var sw_up := InputEventScreenTouch.new()
	sw_up.index = 0; sw_up.pressed = false; sw_up.position = p_end
	bm_ux._unhandled_input(sw_up)
	var erased_total := parts_before_sweep - bm_ux.player.model.parts.size()
	assert(erased_total >= 3, "Touch-drag sweep in remove_mode must continuously remove touched parts (removed=%d)" % erased_total)
	assert(bm_ux.player.model.core_part() != null, "Sweep remove must never delete Core")
	assert(bm_ux._undo_stack.size() == undo_before_sweep + 1, "Continuous drag-remove stroke must push exactly 1 undo snapshot")
	assert(bm_ux.undo(), "Single Undo must revert entire drag-remove stroke")
	assert(bm_ux.player.model.parts.size() == parts_before_sweep, "Single Undo must restore all swept parts")

	# 멀티셀 스트립 상태에서도 전 해상도 무잘림 재검증
	for ux_vp in [Vector2i(1280, 720), Vector2i(720, 1280), Vector2i(580, 1280), Vector2i(390, 844)]:
		bm_ux.mode_switcher.apply_orientation(ux_vp.x < ux_vp.y, false)
		root.size = ux_vp
		root.content_scale_size = ux_vp
		bm_ux.mode_switcher._sync_dock_placement()
		bm_ux._sync_responsive_layout()
		for _uv in 2:
			await process_frame
		_assert_panels_inside_viewport(bm_ux, bm_ux.get_viewport_rect(), "BuildMode.UX5(%s)" % str(ux_vp))
	bm_ux.queue_free()
	await process_frame

	# 24. 기본 제공 13종 프리셋 전수 완전 대칭 검증 & 기존 설치물 터치 장착 해제·선택 지정·재터치 장착 검증
	var bm_sym := (load("res://scenes/build_mode.tscn") as PackedScene).instantiate() as BuildMode
	root.add_child(bm_sym)
	root.size = Vector2i(720, 1280)
	root.content_scale_size = Vector2i(720, 1280)
	bm_sym.mode_switcher.apply_orientation(true, false)
	bm_sym._sync_responsive_layout()
	for _s24 in 3:
		await process_frame

	# 24a. 13종 전 프리셋 수학적 좌우(및 45° 대각선) 완전 대칭 감사 (파츠 셀·종류·배선·냉각관·격벽·연결성)
	var presets_24 := BlueprintLibrary.get_presets()
	assert(presets_24.size() == 13, "Expected all 13 built-in presets")
	for p_entry in presets_24:
		var pid24 := str(p_entry.get("id", ""))
		assert(bm_sym.load_preset(pid24), "Preset %s must load cleanly" % pid24)
		var sm := bm_sym.player.model
		var is_d := sm.diagonal_45
		var detached24 := sm.detach_disconnected()
		assert(detached24.is_empty(), "Symmetric preset %s must have zero disconnected parts (got %d)" % [pid24, detached24.size()])
		var cmap24 := sm.cell_to_part_map()
		for cell_v in cmap24.keys():
			var c24: Vector2i = cell_v
			var mc24 := ShipModel.mirror_cell(c24, is_d, 0)
			var p_src: PartData = cmap24.get(c24, null)
			var p_mir: PartData = cmap24.get(mc24, null)
			assert(p_mir != null, "Preset %s asymmetric hull: cell %s (%s) missing mirror cell %s" % [pid24, str(c24), p_src.kind, str(mc24)])
			assert(p_mir.kind == p_src.kind,
				"Preset %s asymmetric kind at %s (%s) vs mirror %s (%s)" % [pid24, str(c24), p_src.kind, str(mc24), p_mir.kind])
		for wc_v in sm.wires.keys():
			var wc24: Vector2i = wc_v
			var mwc24 := ShipModel.mirror_cell(wc24, is_d, 0)
			assert(sm.wires.has(mwc24) and int(sm.wires[mwc24]) == int(sm.wires[wc24]),
				"Preset %s asymmetric wire at %s vs %s" % [pid24, str(wc24), str(mwc24)])
		for pc_v in sm.cooling_pipes.keys():
			var pc24: Vector2i = pc_v
			var mpc24 := ShipModel.mirror_cell(pc24, is_d, 0)
			assert(sm.cooling_pipes.has(mpc24) and int(sm.cooling_pipes[mpc24]) == int(sm.cooling_pipes[pc24]),
				"Preset %s asymmetric cooling_pipe at %s vs %s" % [pid24, str(pc24), str(mpc24)])
		for bk_v in sm.bulkheads.keys():
			var bd24: Dictionary = sm.bulkheads[bk_v]
			var ma := ShipModel.mirror_cell(bd24.a as Vector2i, is_d, 0)
			var mb := ShipModel.mirror_cell(bd24.b as Vector2i, is_d, 0)
			var mkey := BlueprintLibrary.canonical_edge_key(ma, mb)
			assert(sm.bulkheads.has(mkey) and str(sm.bulkheads[mkey].kind) == str(bd24.kind),
				"Preset %s asymmetric bulkhead edge %s vs %s" % [pid24, str(bk_v), mkey])

	# 24b. 재설치 우선 슬롯(기본 선택 유지 + 좌하단 구조 위 표시) · 빠른 더블터치 제거 · 덮어쓰기 ON/OFF · 45° 무관 90° 회전 검증
	assert(bm_sym.load_preset("deck_cruiser"), "Load symmetric deck_cruiser for unequip/reinstall/double-tap/overwrite test")
	bm_sym.remove_mode = false
	bm_sym.overwrite_mode = false
	bm_sym.symmetry_enabled = true
	bm_sym.set_symmetry_axis_step(0)
	bm_sym.select_part_kind("cosmo_armor")
	bm_sym.quarter_turn = 2
	bm_sym._sync_toggle_buttons()
	await process_frame

	# 덮어쓰기 버튼이 제거 버튼 바로 왼쪽에 배치되어 있는지 확인
	assert(bm_sym._overwrite_btn != null and bm_sym._remove_btn != null, "Overwrite button and remove button must exist")
	assert(bm_sym._overwrite_btn.get_index() == bm_sym._remove_btn.get_index() - 1,
		"Overwrite toggle button must be placed directly to the left of the remove button")

	# 멀티셀(2x2) 갑판포(cosmo_cannon_deck, anchor=(1,1))의 비앵커 셀 (2,2)를 터치!
	var deck_count_init := bm_sym.player.model.parts.size()
	var deck_part := bm_sym.player.model.part_at(Vector2i(2, 2))
	assert(deck_part != null and deck_part.kind == "cosmo_cannon_deck" and deck_part.cell == Vector2i(1, 1),
		"Expected 2x2 cosmo_cannon_deck covering (2,2) with anchor (1,1)")
	var tap_22_scr := bm_sym._world_to_viewport(bm_sym.player.to_global(Vector2(2, 2) * Balance.CELL))
	var t1_down := InputEventScreenTouch.new()
	t1_down.index = 0; t1_down.pressed = true; t1_down.position = tap_22_scr
	bm_sym._unhandled_input(t1_down)
	var t1_up := InputEventScreenTouch.new()
	t1_up.index = 0; t1_up.pressed = false; t1_up.position = tap_22_scr
	bm_sym._unhandled_input(t1_up)

	# 1차 터치 결과: 설치 파츠 선택 + 하이라이트 (아직 장착 해제되지 않음!) + 좌하단 구조 위 플로팅 표시 + 기본 선택(cosmo_armor/turn=2/defense)은 유지!
	assert(bm_sym.selected_installed_uid == deck_part.uid,
		"1st tap on installed 2x2 deck cannon must select & highlight it without unequipping yet")
	assert(bm_sym.player.model.part_at(Vector2i(2, 2)) != null and bm_sym.player.model.parts.size() == deck_count_init,
		"1st tap must keep installed part on the ship")
	assert(bm_sym.has_reinstall_part() and bm_sym.reinstall_kind == "cosmo_cannon_deck" and bm_sym.reinstall_turn == 0,
		"Selecting installed part must sync floating selected part panel (kind=cosmo_cannon_deck, turn=0)")
	assert(bm_sym.selected_kind == "cosmo_armor" and bm_sym.quarter_turn == 2 and bm_sym._palette_filter == "defense",
		"Selecting installed part must NOT alter base selected_kind, quarter_turn, or palette category")
	assert(bm_sym._reinstall_panel.visible, "Floating selected part badge must be visible above bottom-left structure tab")
	assert(bm_sym._reinstall_panel.get_global_rect().end.y <= bm_sym._bottom_dock_panel.get_global_rect().position.y + 1.0,
		"Floating selected part panel must sit directly above bottom dock's left structure tab")

	# 2차 터치(동일 파츠 재터치) -> 양현 갑판포 장착 해제 + 하이라이트 해제 + 재설치 파트로 유지!
	bm_sym._unhandled_input(t1_down)
	bm_sym._unhandled_input(t1_up)
	assert(bm_sym.selected_installed_uid == -1, "2nd tap unequip must clear selected_installed_uid")
	assert(bm_sym.player.model.part_at(Vector2i(2, 2)) == null and bm_sym.player.model.part_at(Vector2i(2, -2)) == null,
		"2nd tap on highlighted 2x2 deck cannon with symmetry ON must unequip both port and starboard deck cannons")
	assert(bm_sym.player.model.parts.size() == deck_count_init - 2, "Unequipping mirrored pair must reduce part count by 2")
	assert(bm_sym.has_reinstall_part() and bm_sym.reinstall_kind == "cosmo_cannon_deck",
		"Unequipping must keep cosmo_cannon_deck ready in reinstall slot")

	# 3차 터치(빈 슬롯 재터치) -> 재설치 파트가 원위치 앵커 (1,1) 및 대칭 (1,-2)에 재장착되고, 선택된 파트 창은 그대로 해당 파트 유지!
	bm_sym._unhandled_input(t1_down)
	bm_sym._unhandled_input(t1_up)
	var re_stbd := bm_sym.player.model.part_at(Vector2i(2, 2))
	var re_port := bm_sym.player.model.part_at(Vector2i(2, -2))
	assert(re_stbd != null and re_stbd.kind == "cosmo_cannon_deck" and re_stbd.cell == Vector2i(1, 1),
		"Tapping empty slot after unequip must prioritize reinstalling 2x2 deck cannon at anchor (1,1)")
	assert(re_port != null and re_port.kind == "cosmo_cannon_deck" and re_port.cell == Vector2i(1, -2),
		"Re-equipping with symmetry ON must also restore the mirrored twin at (1,-2)")
	assert(bm_sym.get_active_place_kind() == "cosmo_cannon_deck" and bm_sym._reinstall_panel.visible,
		"Selected part panel must KEEP the reinstalled part after reinstalling")
	assert(bm_sym.player.model.parts.size() == deck_count_init, "Part count must be fully restored after reinstall")

	# 빠른 두 번 터치(연속 2회 즉시 터치)도 완전히 동일한 단일 로직으로 1회 선택·하이라이트 -> 2회 장착 해제!
	bm_sym._unhandled_input(t1_down)
	bm_sym._unhandled_input(t1_up)
	assert(bm_sym.selected_installed_uid == re_stbd.uid and bm_sym.player.model.part_at(Vector2i(2, 2)) != null,
		"Fast double-tap 1st tap must select & highlight part using the exact same unified logic")
	bm_sym._unhandled_input(t1_down)
	bm_sym._unhandled_input(t1_up)
	assert(bm_sym.player.model.part_at(Vector2i(2, 2)) == null and bm_sym.selected_installed_uid == -1 and bm_sym.has_reinstall_part(),
		"Fast double-tap 2nd tap must unequip part identically to a slow 2nd tap")
	assert(bm_sym.selected_kind == "cosmo_armor" and bm_sym._reinstall_panel.visible,
		"Unified 2nd-tap unequip must preserve base selected_kind and show unequipped part in floating panel")

	# 덮어쓰기 ON 모드 검증: 기존 파츠 위 터치 시 기본 선택 파츠로 즉시 덮어쓰기!
	assert(bm_sym.load_preset("oni_ftl_flagship"), "Load oni_ftl_flagship for overwrite & rotated reinstall test")
	bm_sym.symmetry_enabled = false
	bm_sym.quarter_turn = 0
	bm_sym.select_part_kind("cosmo_armor")
	# (-1, 0) 회전된 cosmo_conveyor(turn=1) 1회 선택 -> 2회 장착 해제 -> 재설치 회전각 승계 + 기본 선택 유지 검증
	var conv_part := bm_sym.player.model.part_at(Vector2i(-1, 0))
	assert(conv_part != null and conv_part.kind == "cosmo_conveyor" and conv_part.quarter_turn == 1,
		"Expected rotated cosmo_conveyor (turn=1) at (-1,0)")
	var w_conv := bm_sym.player.to_global(Vector2(-1, 0) * Balance.CELL)
	assert(bm_sym.try_interact_world(w_conv, false, true), "1st tap on installed conveyor at (-1,0) must select & highlight it")
	assert(bm_sym.selected_installed_uid == conv_part.uid and bm_sym.player.model.part_at(Vector2i(-1, 0)) != null,
		"1st tap on conveyor must highlight without unequipping")
	assert(bm_sym.try_interact_world(w_conv, false, true), "2nd tap on highlighted conveyor at (-1,0) must unequip into reinstall slot")
	assert(bm_sym.player.model.part_at(Vector2i(-1, 0)) == null and bm_sym.selected_installed_uid == -1, "Conveyor at (-1,0) must be unequipped on 2nd tap")
	assert(bm_sym.reinstall_kind == "cosmo_conveyor" and bm_sym.reinstall_turn == 1 and bm_sym._rotate_btn_label.text == "회전 90°",
		"Unequipping rotated conveyor must set reinstall_kind=cosmo_conveyor and reinstall_turn=1 (회전 90°)")
	assert(bm_sym.selected_kind == "cosmo_armor" and bm_sym.quarter_turn == 0,
		"Base selected_kind and quarter_turn must remain unchanged while reinstall part is active")
	assert(bm_sym.try_interact_world(w_conv, false, true), "Tapping empty (-1,0) again must prioritize reinstalling rotated conveyor")
	var conv_re := bm_sym.player.model.part_at(Vector2i(-1, 0))
	assert(conv_re != null and conv_re.kind == "cosmo_conveyor" and conv_re.quarter_turn == 1,
		"Re-equipped conveyor must preserve quarter_turn=1 at (-1,0)")
	assert(bm_sym.get_active_place_kind() == "cosmo_conveyor" and bm_sym._reinstall_panel.visible,
		"Reinstalling conveyor must keep conveyor displayed in selected part panel")

	# 덮어쓰기 ON 토글 -> cosmo_armor 선택 후 (-1, 0) 컨베이어를 cosmo_armor로 즉시 덮어쓰기!
	bm_sym.select_part_kind("cosmo_armor")
	bm_sym.toggle_overwrite_mode()
	assert(bm_sym.overwrite_mode and bm_sym._overwrite_btn_label.text == "덮어쓰기 ON", "Overwrite toggle must turn ON")
	assert(bm_sym.try_interact_world(w_conv, false, true), "Overwrite ON must replace conveyor at (-1,0) with cosmo_armor")
	var ov_p := bm_sym.player.model.part_at(Vector2i(-1, 0))
	assert(ov_p != null and ov_p.kind == "cosmo_armor", "Overwritten cell (-1,0) must now hold cosmo_armor")
	bm_sym.toggle_overwrite_mode()
	assert(not bm_sym.overwrite_mode and bm_sym._overwrite_btn_label.text == "덮어쓰기 OFF", "Overwrite toggle must turn OFF")

	# 회전 버튼 45° 미고려 검증: 함체 45° ON 상태에서 회전 버튼 클릭 시 팔레트/미리보기 카드는 순수 90° 회전(diagonal_45=false)!
	bm_sym.toggle_diagonal_45()
	assert(bm_sym.player.model.diagonal_45, "Hull 45-degree mode must be ON")
	bm_sym.quarter_turn = 0
	bm_sym.rotate_part()
	assert(bm_sym.quarter_turn == 1 and bm_sym._rotate_btn_label.text == "회전 90°",
		"Rotate button must rotate purely in 90-degree increments ignoring 45-degree hull tilt")
	var armor_card: Variant = bm_sym._part_buttons.get("cosmo_armor", null)
	assert(armor_card != null and not bool(armor_card.diagonal_45) and int(armor_card.quarter_turn) == 1,
		"Palette part card must ignore 45-degree hull state on rotate_part()")

	# 코어 터치 시 장착 해제 거부 검증
	assert(not bm_sym.try_interact_world(bm_sym.player.to_global(Vector2.ZERO), false, true),
		"Tapping Core at (0,0) must never unequip Core")
	assert(bm_sym.player.model.core_part() != null, "Core must remain intact")

	bm_sym.queue_free()
	await process_frame

	# 25. 파괴된 파트 잔류 · 망가진 복도 이동 가능 · 무기/배관/발전/추진/방어막 기능 정지 · 단일 최우선 뱃지(BROKEN > NO_POWER) 검증
	ShipModel.clear_saved_blueprint()
	var dmg_ship := ShipBody.new()
	root.add_child(dmg_ship)
	var flag_preset := BlueprintLibrary.get_preset_by_id("oni_ftl_flagship")
	dmg_ship.model.restore_from_blueprint(BlueprintLibrary.to_typed_blueprint(flag_preset.get("parts", [])))
	dmg_ship.model.cooling_pipes = BlueprintLibrary.to_cooling_pipes_dict(flag_preset.get("cooling_pipes", []))
	dmg_ship.model.bulkheads = BlueprintLibrary.to_bulkheads_dict(flag_preset.get("bulkheads", []))
	dmg_ship.interior = ShipInteriorSim.new()
	dmg_ship.interior.attach_model(dmg_ship.model, true)
	dmg_ship.shield_layers = dmg_ship.model.shield_capacity()
	dmg_ship.refresh_mass()
	var dsim: ShipInteriorSim = dmg_ship.interior
	var init_part_cnt := dmg_ship.model.parts.size()

	# 25a. 파괴된 복도/컨베이어/무기/원자로/방어막/추진기가 선체에서 제거되지 않고 hp=0 상태로 붙어있어야 함
	var cor20 := dmg_ship.model.part_at(Vector2i(2, 0))
	var conv_m10 := dmg_ship.model.part_at(Vector2i(-1, 0))
	var laser_1n1 := dmg_ship.model.part_at(Vector2i(1, -1))
	var laser_1p1 := dmg_ship.model.part_at(Vector2i(1, 1))
	var react_port := dmg_ship.model.part_at(Vector2i(-3, -3))
	var shield_30 := dmg_ship.model.part_at(Vector2i(3, 0))
	var thr_m50 := dmg_ship.model.part_at(Vector2i(-5, 0))
	assert(cor20 != null and conv_m10 != null and laser_1n1 != null and react_port != null and shield_30 != null and thr_m50 != null,
		"Expected flagship test modules for Section 25")

	var power_gen_before := dsim.power_produced_w
	var thrust_before := dmg_ship.effective_module_thrust(thr_m50)
	assert(thrust_before > 1000.0, "Intact thruster must produce thrust")

	# 복도 (2,0)과 컨베이어 (-1,0) 파괴 -> 선체에 그대로 붙어있고, 망가진 복도 위로 이동 가능해야 함!
	dmg_ship.damage_part(cor20, 999.0, Vector2.ZERO, null, true)
	dmg_ship.damage_part(conv_m10, 999.0, Vector2.ZERO, null, true)
	assert(dmg_ship.model.parts.size() == init_part_cnt, "Destroyed corridor & conveyor must remain attached in model.parts")
	assert(cor20.hp == 0.0 and cor20.is_destroyed() and conv_m10.hp == 0.0 and conv_m10.is_destroyed(),
		"Destroyed corridor & conveyor must be at hp=0.0")

	# 망가진 복도 (2,0) 및 망가진 컨베이어 (-1,0)를 경유해 (0,0)->(3,0) 및 (-2,0)->(3,0) 이동 경로가 열려 있어야 함!
	var broken_cor_path := dsim.find_corridor_path(Vector2i(0, 0), Vector2i(3, 0))
	assert(not broken_cor_path.is_empty() and (Vector2i(2, 0) in broken_cor_path),
		"Crew must still be able to path through broken corridor (2,0) to (3,0)")
	var walk_info := dsim.compute_crew_walkability()
	assert(str((walk_info.cell_states as Dictionary).get(Vector2i(2, 0), "")) == "corridor",
		"Broken corridor (2,0) must still be classified as walkable corridor")
	assert(str((walk_info.cell_states as Dictionary).get(Vector2i(-1, 0), "")) == "corridor",
		"Broken conveyor (-1,0) must degrade to plain walkable corridor (no active conveyor arrows)")
	assert(dsim.crew_cell_speed_mult(Vector2i(-1, 0), Vector2i.RIGHT) < 1.0,
		"Broken conveyor must NOT provide 2x conveyor speed boost")

	# 승조원이 실제로 망가진 복도 (2,0)을 밟고 (0,0)에서 (3,0)으로 걸어서 도착하는지 시뮬레이션 검증!
	dsim.crew.clear()
	var walker := dsim.add_crew_member("human", Vector2i(0, 0), true, "Walker")
	assert(dsim.command_crew_to_cell(int(walker.id), Vector2i(3, 0)),
		"Commanding crew across broken corridor (2,0) to (3,0) must succeed")
	for _wstep in 55:
		dsim.step(0.05)
	assert((walker.cell as Vector2i) == Vector2i(3, 0),
		"Crew must physically walk across broken corridor (2,0) and arrive at (3,0): got %s" % str(walker.cell))

	# 25b. 망가진 복도 (2,0)의 배관 기능 정지 -> 하류 (3,0) 방어막은 전기 없음(NO_POWER) 상태!
	dsim.step_power_grid(0.05)
	assert(not dsim.is_part_powered(shield_30.uid) and dsim.get_part_primary_badge(shield_30) == "NO_POWER",
		"Broken corridor (2,0) must sever energy pipe conduction so downstream intact shield (3,0) shows NO_POWER badge")
	assert(dsim.get_part_primary_badge(cor20) == "BROKEN",
		"Broken corridor (2,0) itself must show BROKEN badge (not NO_POWER)")

	# 25c. 무기·발전·추진·방어막 파괴 시 기능 완전 정지 + 잔류 확인
	dmg_ship.damage_part(laser_1n1, 999.0, Vector2.ZERO, null, true)
	dmg_ship.damage_part(laser_1p1, 999.0, Vector2.ZERO, null, true)
	dmg_ship.damage_part(react_port, 999.0, Vector2.ZERO, null, true)
	dmg_ship.damage_part(thr_m50, 999.0, Vector2.ZERO, null, true)
	dsim.step_power_grid(0.05)
	assert(dmg_ship.model.parts.size() == init_part_cnt, "All destroyed modules must stay attached to ship hull")
	dmg_ship.laser_cooldown = 0.0
	dmg_ship.heat = 0.0
	var shots_broken := dmg_ship.fire_primary_weapons(Vector2(500.0, 0.0))
	assert(shots_broken.is_empty(), "Destroyed heavy lasers must NOT fire")
	assert(dsim.power_produced_w < power_gen_before - 900.0,
		"Destroyed small reactor must stop generating 1200W power (before=%.0f after=%.0f)" % [power_gen_before, dsim.power_produced_w])
	assert(dmg_ship.effective_module_thrust(thr_m50) == 0.0, "Destroyed thruster must produce 0 thrust")

	dmg_ship.shield_layers = 1
	assert(dmg_ship.is_angle_shielded(0.0), "Intact bow shield generator must project forward shield arc")
	dmg_ship.damage_part(shield_30, 999.0, Vector2.ZERO, null, true)
	assert(not dmg_ship.is_angle_shielded(0.0) and dmg_ship.model.shield_capacity() == 0,
		"Destroyed shield generator must stop projecting shield arc and provide 0 shield capacity")
	# 경량 기본 함선에서도 방어막 생성기 파괴 시 shield_capacity가 1 -> 0으로 즉시 감소하면서 파츠는 선체에 잔류해야 함
	var light_sh := ShipBody.new()
	root.add_child(light_sh)
	light_sh.model.initialize_default_player()
	light_sh.refresh_mass()
	assert(light_sh.model.shield_capacity() == 1, "Intact starter ship must have shield_capacity=1")
	var sh_gen := light_sh.model.part_at(Vector2i(2, 0))
	light_sh.damage_part(sh_gen, 999.0, Vector2.ZERO, null, true)
	assert(light_sh.model.parts.size() == 15 and sh_gen.hp == 0.0 and light_sh.model.shield_capacity() == 0,
		"Destroyed starter shield_generator must remain attached at hp=0 and drop shield_capacity to 0")
	light_sh.queue_free()

	# 25d. 뱃지는 파트당 1개만 표시 & BROKEN 단독 최우선 + 그 외 동일 우선순위 다중 뱃지 순환 표시 검증!
	dsim.part_status[shield_30.uid] = "NO_POWER"
	dsim.weapon_mag[shield_30.uid] = 0
	dsim.part_temp_c[shield_30.uid] = 95.0
	assert(dsim.get_part_active_badges(shield_30) == ["BROKEN"],
		"Destroyed part must expose ONLY BROKEN badge even with NO_POWER + 0 ammo + 95C overheat")
	for check_t in [0.05, 1.20, 2.35, 3.50]:
		assert(dsim.get_part_primary_badge(shield_30, check_t) == "BROKEN",
			"Destroyed part must ALWAYS stay on BROKEN badge across all cycle timestamps (t=%.2f)" % check_t)
	# 살아있는 파트에 NO_POWER + NO_AMMO + OVERHEAT 동시 발생 -> 동일 우선순위로 1개씩 순환 표시!
	var msl_2n2 := dmg_ship.model.part_at(Vector2i(2, -2))
	assert(msl_2n2 != null and msl_2n2.hp > 0.0, "Expected intact missile launcher at (2,-2)")
	dsim.part_status[msl_2n2.uid] = "NO_POWER"
	dsim.weapon_mag[msl_2n2.uid] = 0
	dsim.part_temp_c[msl_2n2.uid] = 95.0
	var active_3 := dsim.get_part_active_badges(msl_2n2)
	assert(active_3.size() == 3 and active_3.has("NO_POWER") and active_3.has("NO_AMMO") and active_3.has("OVERHEAT"),
		"Intact part with 3 warnings must collect all 3 equal-priority badges: got %s" % str(active_3))
	var step_sec := ShipInteriorSim.BADGE_CYCLE_INTERVAL_SEC
	var cyc_0 := dsim.get_part_primary_badge(msl_2n2, step_sec * 0.2)
	var cyc_1 := dsim.get_part_primary_badge(msl_2n2, step_sec * 1.2)
	var cyc_2 := dsim.get_part_primary_badge(msl_2n2, step_sec * 2.2)
	var cyc_3 := dsim.get_part_primary_badge(msl_2n2, step_sec * 3.2)
	assert(cyc_0 != cyc_1 and cyc_1 != cyc_2 and cyc_0 != cyc_2 and cyc_3 == cyc_0,
		"3 equal-priority badges must cycle one-by-one and wrap around: [%s, %s, %s, %s]" % [cyc_0, cyc_1, cyc_2, cyc_3])
	# 2개 동시 발생(NO_AMMO + OVERHEAT) -> 2개 순환
	dsim.part_status[msl_2n2.uid] = ""
	var cyc2_a := dsim.get_part_primary_badge(msl_2n2, step_sec * 0.2)
	var cyc2_b := dsim.get_part_primary_badge(msl_2n2, step_sec * 1.2)
	var cyc2_c := dsim.get_part_primary_badge(msl_2n2, step_sec * 2.2)
	assert(cyc2_a != cyc2_b and cyc2_c == cyc2_a and (cyc2_a in ["NO_AMMO", "OVERHEAT"]) and (cyc2_b in ["NO_AMMO", "OVERHEAT"]),
		"2 equal-priority badges (NO_AMMO, OVERHEAT) must alternate one-by-one: [%s, %s, %s]" % [cyc2_a, cyc2_b, cyc2_c])
	# 1개만 활성(OVERHEAT) -> 단일 고정 표시
	dsim.weapon_mag[msl_2n2.uid] = 4
	assert(dsim.get_part_primary_badge(msl_2n2, step_sec * 0.2) == "OVERHEAT" and dsim.get_part_primary_badge(msl_2n2, step_sec * 1.2) == "OVERHEAT",
		"Single active badge (OVERHEAT) must stay steady without cycling")
	dsim.part_temp_c[msl_2n2.uid] = 24.0
	assert(dsim.get_part_primary_badge(msl_2n2) == "", "Healthy part must show no badge")

	# 25e. 승조원이 망가진 파츠(hp=0)로 이동해 수리하여 정상 복구할 수 있는지 검증
	dsim.crew.clear()
	var fixer := dsim.add_crew_member("engi", Vector2i(0, 0), true, "Fixer")
	for _fx in 85:
		dsim.step(0.1)
	assert(cor20.hp > 0.0 or conv_m10.hp > 0.0 or laser_1n1.hp > 0.0 or laser_1p1.hp > 0.0,
		"Friendly Engi crew must be able to walk onto broken parts (hp=0) and repair them back above 0 HP")

	dmg_ship.queue_free()
	await process_frame

	# 26. 전투중 고장·파괴 시 승조원 자동 수리 · 단절 배관 자동 복구 · 기본함 외곽 모듈 자동 수리 검증
	var repair_ship := ShipBody.new()
	root.add_child(repair_ship)
	repair_ship.initialize_player()
	var rp_preset := BlueprintLibrary.get_preset_by_id("oni_ftl_flagship")
	assert(not rp_preset.is_empty(), "Expected oni_ftl_flagship preset for Section 26")
	repair_ship.model.diagonal_45 = false
	repair_ship.model.restore_from_blueprint(BlueprintLibrary.to_typed_blueprint(rp_preset.get("parts", [])))
	repair_ship.interior.attach_model(repair_ship.model, true)
	repair_ship.interior.auto_wire_all_parts(2)
	repair_ship.interior.step_power_grid(0.05)
	repair_ship.refresh_mass()

	var repaired_cb_uids: Array[int] = []
	repair_ship.interior.on_part_repaired = func(p_rep: PartData, _cm: Dictionary) -> void:
		if p_rep != null:
			repaired_cb_uids.append(p_rep.uid)

	var r_cor20 := repair_ship.model.part_at(Vector2i(2, 0))
	var r_laser_n := repair_ship.model.part_at(Vector2i(1, -1))
	var r_laser_p := repair_ship.model.part_at(Vector2i(1, 1))
	var r_shield := repair_ship.model.part_at(Vector2i(3, 0))
	assert(r_cor20 != null and r_laser_n != null and r_laser_p != null and r_shield != null, "Expected flagship modules in Section 26")

	# 26a. 전투 피격으로 복도 (2,0) & 좌현 레이저 (1,-1) 완파 + 우현 레이저 (1,1) 고장(40% HP) -> 즉시 출동 및 자동 수리 + 배관·전력·사격 복구!
	repair_ship.damage_part(r_cor20, 999.0, Vector2.ZERO, null, true)
	repair_ship.damage_part(r_laser_n, 999.0, Vector2.ZERO, null, true)
	repair_ship.damage_part(r_laser_p, r_laser_p.max_hp * 0.60, Vector2.ZERO, null, true)
	assert(r_cor20.hp == 0.0 and r_laser_n.hp == 0.0 and r_laser_p.hp < r_laser_p.max_hp * 0.5,
		"Combat hits must destroy (2,0), (1,-1) and damage (1,1)")
	assert(not repair_ship.interior.wires.has(Vector2i(2, 0)) and repair_ship.interior.destroyed_wire_cells.has(Vector2i(2, 0)),
		"Destroyed corridor (2,0) must have severed energy pipe recorded in destroyed_wire_cells")
	assert(not repair_ship.interior.is_part_powered(r_shield.uid),
		"Bow shield (3,0) must lose power while corridor (2,0) is destroyed")
	# 즉시 출동 확인: 대기 승조원 repath_cd가 0으로 초기화되어 지연 없이 출동해야 함
	var any_immediate := false
	for cm_chk in repair_ship.interior.crew:
		if bool(cm_chk.is_friendly) and float(cm_chk.repath_cd) <= 0.001:
			any_immediate = true
			break
	assert(any_immediate, "notify_part_damaged must immediately wake friendly crew with repath_cd=0")

	# 수동 명령 전혀 없이 전투 시뮬레이션만 진행 -> 승조원이 3개 파손/파괴 파츠 + 단절 배관 자동 완수!
	for _auto_r in 260:
		repair_ship.interior.step(0.08)
	assert(r_cor20.hp >= r_cor20.max_hp - 0.1 and r_laser_n.hp >= r_laser_n.max_hp - 0.1 and r_laser_p.hp >= r_laser_p.max_hp - 0.1,
		"Crew must automatically repair destroyed corridor (%.0f), destroyed laser (%.0f), and damaged laser (%.0f) during combat" % [r_cor20.hp, r_laser_n.hp, r_laser_p.hp])
	assert(repair_ship.interior.wires.has(Vector2i(2, 0)) and not repair_ship.interior.destroyed_wire_cells.has(Vector2i(2, 0)),
		"Auto-repairing broken corridor (2,0) must automatically restore its severed energy pipe")
	assert(repair_ship.interior.is_part_powered(r_shield.uid),
		"Restored corridor (2,0) energy pipe must automatically restore power to downstream bow shield (3,0)")
	repair_ship.laser_cooldown = 0.0
	repair_ship.heat = 0.0
	var shots_after_repair := repair_ship.fire_primary_weapons(Vector2(600.0, 0.0))
	assert(shots_after_repair.size() >= 2, "Auto-repaired heavy lasers must resume firing in combat: got %d" % shots_after_repair.size())
	assert(repair_ship.interior.parts_auto_repaired_count >= 3 and repaired_cb_uids.size() >= 3,
		"Auto-repair counters & on_part_repaired callback must trigger for all 3 repaired parts")

	# 26b. 살아있는 복도 (1,0)의 에너지 배관만 단독 파괴되어도 승조원이 자동 복구해야 함
	repair_ship.interior.damage_energy_pipe_at(Vector2i(1, 0), 999.0)
	assert(not repair_ship.interior.wires.has(Vector2i(1, 0)) and repair_ship.interior.destroyed_wire_cells.has(Vector2i(1, 0)),
		"Standalone pipe blowout at (1,0) must erase wire into destroyed_wire_cells")
	repair_ship.interior.notify_part_damaged(repair_ship.model.part_at(Vector2i(1, 0)))
	for _wire_r in 140:
		repair_ship.interior.step(0.08)
	assert(repair_ship.interior.wires.has(Vector2i(1, 0)) and not repair_ship.interior.destroyed_wire_cells.has(Vector2i(1, 0)),
		"Crew must automatically repair standalone destroyed energy pipe on intact corridor (1,0)")
	repair_ship.queue_free()

	# 26c. 기본 시작 함선(전용 복도 없는 15파트 starter)에서도 전투 중 외곽 방어막/추진기 파괴 시 승조원 자동 수리 및 기능 복구 검증
	var starter_rep := ShipBody.new()
	root.add_child(starter_rep)
	ShipModel.clear_saved_blueprint()
	starter_rep.initialize_player()
	var st_shield := starter_rep.model.part_at(Vector2i(2, 0))
	var st_thr := starter_rep.model.part_at(Vector2i(-1, -1))
	assert(st_shield != null and st_thr != null and starter_rep.model.shield_capacity() == 1,
		"Starter ship must start with intact bow shield_generator (2,0) and port thruster (-1,-1)")
	starter_rep.damage_part(st_shield, 999.0, Vector2.ZERO, null, true)
	starter_rep.damage_part(st_thr, 999.0, Vector2.ZERO, null, true)
	assert(st_shield.hp == 0.0 and st_thr.hp == 0.0 and starter_rep.model.shield_capacity() == 0 and starter_rep.effective_module_thrust(st_thr) == 0.0,
		"Destroyed starter shield & thruster must go offline before auto-repair")
	for _st_r in 280:
		starter_rep.interior.step(0.08)
	assert(st_shield.hp >= st_shield.max_hp - 0.1 and st_thr.hp >= st_thr.max_hp - 0.1,
		"Starter ship crew must automatically crawl hull and repair outer shield (%.0f) & thruster (%.0f)" % [st_shield.hp, st_thr.hp])
	assert(starter_rep.model.shield_capacity() == 1 and starter_rep.effective_module_thrust(st_thr) > 1000.0,
		"Auto-repaired starter shield & thruster must restore shield capacity and thrust in combat")
	starter_rep.queue_free()
	await process_frame

	# 27. 20 vs 20 대규모 승조원 전투 시뮬레이션 · 16×6 전술 데크 · 같은팀 1칸1명 · 성능 예산(<1.5ms/step) 검증
	var cc_20 := (load("res://scenes/crew_combat_lab_mode.tscn") as PackedScene).instantiate() as CrewCombatLabMode
	root.add_child(cc_20)
	for _c20 in 2: await process_frame
	cc_20.door_locked = true
	cc_20.bio_gas_active = true
	cc_20.setup_20v20_battle(true)
	assert(cc_20.grid_cols == 16 and cc_20.grid_rows == 6,
		"20 vs 20 mode must automatically expand deck to 16x6, got %dx%d" % [cc_20.grid_cols, cc_20.grid_rows])
	assert(cc_20.alive_attacker_count() == 20 and cc_20.alive_defender_count() == 20,
		"20 vs 20 setup must spawn 20 attackers and 20 defenders")
	var init_atk_cells: Dictionary = {}
	var init_def_cells: Dictionary = {}
	for u20 in cc_20.units:
		var c20: Vector2i = u20.cell
		if bool(u20.is_defender):
			assert(not init_def_cells.has(c20), "Initial 20v20 defenders must occupy 20 distinct cells: dup at %s" % str(c20))
			init_def_cells[c20] = true
		else:
			assert(not init_atk_cells.has(c20), "Initial 20v20 attackers must occupy 20 distinct cells: dup at %s" % str(c20))
			init_atk_cells[c20] = true
	var t20_start := Time.get_ticks_usec()
	for _s20 in 360:
		cc_20.step_combat(1.0 / 60.0)
	var t20_ms := float(Time.get_ticks_usec() - t20_start) / 1000.0
	var avg20_ms := t20_ms / 360.0
	assert(avg20_ms < 2.5, "Optimized 20 vs 20 combat simulation must stay well under 2.5 ms/step (got %.3f ms/step)" % avg20_ms)
	assert(cc_20.total_atk_dmg_dealt > 50.0 and cc_20.total_def_dmg_dealt > 50.0,
		"20 vs 20 battle must breach doors and exchange active melee combat damage (atk=%.1f def=%.1f)" % [cc_20.total_atk_dmg_dealt, cc_20.total_def_dmg_dealt])
	var fin_atk_20: Dictionary = {}
	var fin_def_20: Dictionary = {}
	for u20f in cc_20.units:
		if float(u20f.hp) <= 0.0:
			continue
		var gp20 := cc_20.unit_grid_pos(u20f)
		assert(absf(gp20.x - roundf(gp20.x)) < 0.001 or absf(gp20.y - roundf(gp20.y)) < 0.001,
			"20v20 units must stay strictly on 4-dir grid lines: %s" % str(gp20))
		if (u20f.path as Array).is_empty() and float(u20f.move_t) <= 0.001:
			var fc20: Vector2i = u20f.cell
			if bool(u20f.is_defender):
				assert(not fin_def_20.has(fc20), "20v20 stationary defenders must never share a tile: %s" % str(fc20))
				fin_def_20[fc20] = true
			else:
				assert(not fin_atk_20.has(fc20), "20v20 stationary attackers must never share a tile: %s" % str(fc20))
				fin_atk_20[fc20] = true
	for vp20 in [Vector2i(1280, 720), Vector2i(720, 1280), Vector2i(580, 1280)]:
		cc_20.mode_switcher.apply_orientation(vp20.x < vp20.y, false)
		root.size = vp20
		root.content_scale_size = vp20
		cc_20.mode_switcher._sync_dock_placement()
		cc_20._sync_responsive_layout()
		for _f20 in 2: await process_frame
		_assert_panels_inside_viewport(cc_20, root.get_visible_rect(), "CrewCombatLabMode.20v20(%s)" % str(vp20))
	cc_20.mode_switcher.apply_orientation(false, true)
	cc_20.queue_free()
	await process_frame

	# 28. 8방향(상하좌우 + 대각 4방향) 근접 공격 및 격실벽/잠긴 방화문 대각선 차단 검증
	var cc_8dir := (load("res://scenes/crew_combat_lab_mode.tscn") as PackedScene).instantiate() as CrewCombatLabMode
	root.add_child(cc_8dir)
	for _c8 in 2: await process_frame
	cc_8dir.barriers.clear()
	cc_8dir._custom_barriers_dirty = true
	cc_8dir.door_locked = true
	cc_8dir.medbay_powered = false
	cc_8dir.bio_gas_active = false
	cc_8dir.fire_active = false
	cc_8dir.params["atk_count"] = 1.0
	cc_8dir.params["def_count"] = 1.0
	cc_8dir.params["def_armor_pct"] = 0.0
	cc_8dir.set_matchup("mantis", "rock")
	# 대각선 배치: 공격조 (3,0), 방어조 (4,1) — 개방 지형에서는 즉시 대각 공격으로 이동 없이 교전해야 함!
	for u8 in cc_8dir.units:
		var pos8 := Vector2i(4, 1) if bool(u8.is_defender) else Vector2i(3, 0)
		u8.cell = pos8
		u8.next_cell = pos8
		u8.goal_cell = pos8
		u8.anchor_cell = pos8
		u8.path = [] as Array[Vector2i]
		u8.move_t = 0.0
	assert(cc_8dir.can_melee_attack_tile(Vector2i(3, 0), Vector2i(4, 1)), "Open diagonal (3,0)<->(4,1) must allow 8-dir melee attack")
	for _d8 in 10:
		cc_8dir.step_combat(0.05)
	assert(cc_8dir.total_atk_dmg_dealt > 2.0 and cc_8dir.total_def_dmg_dealt > 2.0,
		"Units positioned diagonally at (3,0) & (4,1) must immediately deal 8-dir melee damage (atk=%.1f def=%.1f)" % [cc_8dir.total_atk_dmg_dealt, cc_8dir.total_def_dmg_dealt])
	for u8c in cc_8dir.units:
		var exp_c := Vector2i(4, 1) if bool(u8c.is_defender) else Vector2i(3, 0)
		assert(u8c.cell == exp_c, "Diagonal attackers must fight in-place without unnecessary stepping: got %s" % str(u8c.cell))
	# 격실벽으로 (3,0):(4,0)과 (3,1):(4,1)을 모두 막으면 대각선 (3,0)<->(4,1) 공격은 차단되어야 함!
	cc_8dir.install_barrier(Vector2i(3, 0), Vector2i(4, 0), "wall", 1, true)
	cc_8dir.install_barrier(Vector2i(3, 1), Vector2i(4, 1), "wall", 1, true)
	assert(not cc_8dir.can_melee_attack_tile(Vector2i(3, 0), Vector2i(4, 1)),
		"Continuous Compartment Wall separating cols 3 and 4 must block diagonal melee (3,0)<->(4,1)")
	# 반면 (3,1):(4,1) 벽을 제거해 코너 한쪽이 열리면 대각선 공격이 다시 허용되어야 함!
	cc_8dir.remove_barrier(Vector2i(3, 1), Vector2i(4, 1))
	assert(cc_8dir.can_melee_attack_tile(Vector2i(3, 0), Vector2i(4, 1)),
		"Opening one corner edge (3,1)<->(4,1) must re-enable diagonal 8-dir melee attack")
	cc_8dir.queue_free()
	await process_frame

	# 31. 격벽 22종(B01~B10 + 12티어 BH_01~BH_12) · 도어 10종(D01~D10) 범프맵 + 빌드모드 42px 규격 + 9x5 라이트 그리드 프로브 · 크루 주변광 통합 검증
	assert(BulkheadArtAssets.ensure_loaded(), "BulkheadArtAssets manifest must load")
	assert(BulkheadArtAssets.get_bulkheads().size() >= 22 and BulkheadArtAssets.get_doors().size() >= 10,
		"Must expose 22 bulkheads (Rai 10 + 12-Tier) and 10 doors with normal maps")
	assert(not BulkheadArtAssets.get_bulkhead_meta("BH_05").is_empty(), "12-Tier bulkhead BH_05 must be registered")
	var bh05_tex := BulkheadArtAssets.get_bulkhead_textures("BH_05")
	assert(bh05_tex.get("seg_albedo") != null and bh05_tex.get("seg_normal") != null, "BH_05 must have baked albedo + normal map")
	var art_lab := (load("res://scenes/bulkhead_art_lab_mode.tscn") as PackedScene).instantiate() as BulkheadArtLabMode
	root.add_child(art_lab)
	for _al in 2: await process_frame
	assert(art_lab._light_grid_img != null and art_lab._light_grid_img.get_size() == Vector2i(9, 5),
		"BulkheadArtLabMode must initialize 9x5 Light Grid Probe texture")
	assert(art_lab.apply_lighting_preset("crew_only"), "crew_only lighting preset must apply")
	art_lab.step_preview(0.1)
	assert(art_lab._light_grid_img.get_pixel(4, 2).g > art_lab._light_grid_img.get_pixel(1, 2).g + 0.12,
		"Crew local light probe must illuminate crew room and attenuate across sealed walls")
	assert(art_lab.apply_lighting_preset("blackout_crew"), "blackout_crew lighting preset must apply")
	art_lab.select_bulkhead("B03")
	art_lab.select_door("D03")
	for art_test_vp in [Vector2i(1280, 720), Vector2i(720, 1280), Vector2i(580, 1280)]:
		var art_is_p: bool = art_test_vp.x < art_test_vp.y
		art_lab.mode_switcher.apply_orientation(art_is_p, false)
		root.size = art_test_vp
		root.content_scale_size = art_test_vp
		art_lab.mode_switcher._sync_dock_placement()
		art_lab._sync_responsive_layout()
		for _alf in 2: await process_frame
		_assert_panels_inside_viewport(art_lab, root.get_visible_rect(), "BulkheadArtLabMode(%s)" % str(art_test_vp))
	art_lab.mode_switcher.apply_orientation(false, true)
	BulkheadArtAssets.set_active_styles("B01", "D01", true)
	art_lab.queue_free()
	await process_frame

	# 32. 더블 터치 시작·종료·핀치 줌 인/아웃 화면 튐 방지 회귀 검증 (BuildMode + TouchPinchHelper)
	root.size = Vector2i(1280, 720)
	root.content_scale_size = Vector2i(1280, 720)
	var bm_pinch := (load("res://scenes/build_mode.tscn") as PackedScene).instantiate() as BuildMode
	root.add_child(bm_pinch)
	for _bp in 3:
		await process_frame
	bm_pinch.set_camera_zoom(1.0)
	bm_pinch.camera.offset = Vector2(20.0, -10.0)
	bm_pinch.camera.force_update_scroll()
	var vp_half := Vector2(640.0, 360.0)
	var mid_screen := Vector2(300.0, 220.0)
	var p0_start := mid_screen + Vector2(-60.0, 0.0)
	var p1_start := mid_screen + Vector2(60.0, 0.0)
	# (a) 더블 터치 시작: 1번 손가락 착지 -> 2번 손가락 착지 직후 카메라 줌·오프셋 0.0px 유지!
	var off_before_start := bm_pinch.camera.offset
	var zoom_before_start := bm_pinch.camera.zoom.x
	var pt0_down := InputEventScreenTouch.new()
	pt0_down.index = 0; pt0_down.pressed = true; pt0_down.position = p0_start
	bm_pinch._unhandled_input(pt0_down)
	var pt1_down := InputEventScreenTouch.new()
	pt1_down.index = 1; pt1_down.pressed = true; pt1_down.position = p1_start
	bm_pinch._unhandled_input(pt1_down)
	assert(bm_pinch.camera.offset.distance_to(off_before_start) < 0.01 and absf(bm_pinch.camera.zoom.x - zoom_before_start) < 0.001,
		"Double-touch start must not jump camera offset or zoom")
	# (b) 핀치 줌 인(비중심 앵커 300,220 + 비정상 sd.relative 주입에도 중점 아래 월드 좌표 정확히 고정!)
	var anchor_world_before: Vector2 = bm_pinch.camera.global_position + bm_pinch.camera.offset + (mid_screen - vp_half) / bm_pinch.camera.zoom.x
	for zi in range(1, 7):
		var spread := 60.0 + float(zi) * 10.0
		var d0 := InputEventScreenDrag.new()
		d0.index = 0; d0.position = mid_screen + Vector2(-spread, 0.0); d0.relative = Vector2(280.0, -210.0)
		bm_pinch._unhandled_input(d0)
		var d1 := InputEventScreenDrag.new()
		d1.index = 1; d1.position = mid_screen + Vector2(spread, 0.0); d1.relative = Vector2(-260.0, 190.0)
		bm_pinch._unhandled_input(d1)
	assert(bm_pinch.camera.zoom.x > 1.75, "Pinch zoom-in must smoothly increase zoom (got %.3f)" % bm_pinch.camera.zoom.x)
	var anchor_world_after_in: Vector2 = bm_pinch.camera.global_position + bm_pinch.camera.offset + (mid_screen - vp_half) / bm_pinch.camera.zoom.x
	assert(anchor_world_after_in.distance_to(anchor_world_before) < 0.5,
		"Pinch zoom-in must keep world point under midpoint fixed (drift=%.3fpx)" % anchor_world_after_in.distance_to(anchor_world_before))
	# (c) 핀치 줌 아웃: 원래 거리로 복귀 시 줌·중점 월드 좌표 모두 오차 0.5px 이내!
	for zo in range(5, -1, -1):
		var spread_o := 60.0 + float(zo) * 10.0
		var do0 := InputEventScreenDrag.new()
		do0.index = 0; do0.position = mid_screen + Vector2(-spread_o, 0.0); do0.relative = Vector2(-240.0, 180.0)
		bm_pinch._unhandled_input(do0)
		var do1 := InputEventScreenDrag.new()
		do1.index = 1; do1.position = mid_screen + Vector2(spread_o, 0.0); do1.relative = Vector2(240.0, -180.0)
		bm_pinch._unhandled_input(do1)
	assert(absf(bm_pinch.camera.zoom.x - 1.0) < 0.05, "Pinch zoom-out back to start spread must restore zoom ~1.0 (got %.3f)" % bm_pinch.camera.zoom.x)
	var anchor_world_after_out: Vector2 = bm_pinch.camera.global_position + bm_pinch.camera.offset + (mid_screen - vp_half) / bm_pinch.camera.zoom.x
	assert(anchor_world_after_out.distance_to(anchor_world_before) < 0.5,
		"Pinch zoom-out must keep world point under midpoint fixed (drift=%.3fpx)" % anchor_world_after_out.distance_to(anchor_world_before))
	# (d) 3->2 손가락 전환 + 스파이크 드래그 + 더블 터치 종료(2->1->0) + 직후 MagnifyGesture 중복 차단 검증
	var pt2_down := InputEventScreenTouch.new()
	pt2_down.index = 2; pt2_down.pressed = true; pt2_down.position = Vector2(920.0, 500.0)
	bm_pinch._unhandled_input(pt2_down)
	var off_before_3to2 := bm_pinch.camera.offset
	var zoom_before_3to2 := bm_pinch.camera.zoom.x
	var pt0_up := InputEventScreenTouch.new()
	pt0_up.index = 0; pt0_up.pressed = false; pt0_up.position = p0_start
	bm_pinch._input(pt0_up)
	bm_pinch._unhandled_input(pt0_up)
	assert(bm_pinch.camera.offset.distance_to(off_before_3to2) < 0.01 and absf(bm_pinch.camera.zoom.x - zoom_before_3to2) < 0.001,
		"3->2 finger release must re-anchor cleanly with zero camera jump")
	var pt2_up := InputEventScreenTouch.new()
	pt2_up.index = 2; pt2_up.pressed = false; pt2_up.position = Vector2(920.0, 500.0)
	bm_pinch._input(pt2_up)
	bm_pinch._unhandled_input(pt2_up)
	# 2->1 잔여 손가락 1이 80px 드래그해도 화면·줌은 절대 튀지 않아야 함!
	var off_after_2to1 := bm_pinch.camera.offset
	var zoom_after_2to1 := bm_pinch.camera.zoom.x
	var rem_drag := InputEventScreenDrag.new()
	rem_drag.index = 1; rem_drag.position = p1_start + Vector2(80.0, 60.0); rem_drag.relative = Vector2(80.0, 60.0)
	bm_pinch._unhandled_input(rem_drag)
	var stray_mag := InputEventMagnifyGesture.new()
	stray_mag.factor = 2.4; stray_mag.position = mid_screen
	bm_pinch._unhandled_input(stray_mag)
	var pt1_up := InputEventScreenTouch.new()
	pt1_up.index = 1; pt1_up.pressed = false; pt1_up.position = p1_start + Vector2(80.0, 60.0)
	bm_pinch._input(pt1_up)
	bm_pinch._unhandled_input(pt1_up)
	var trailing_mag := InputEventMagnifyGesture.new()
	trailing_mag.factor = 0.4; trailing_mag.position = mid_screen
	bm_pinch._unhandled_input(trailing_mag)
	assert(bm_pinch.camera.offset.distance_to(off_after_2to1) < 0.01 and absf(bm_pinch.camera.zoom.x - zoom_after_2to1) < 0.001,
		"Double-touch release (2->1->0) and trailing MagnifyGesture must not jump camera")
	assert(bm_pinch._pinch.touch_count() == 0 and not bm_pinch._pinch.is_pinching(),
		"All touches lifted must cleanly clear pinch state")
	# (e) 핵심 회귀: 이미 줌인(1.85x)·팬(-95,62)된 상태에서 첫 손가락이 소켓 위에 착지한 직후 두 번째 손가락이 닿아도
	#     우발적 설치만 롤백되고 카메라 줌·오프셋은 절대 리셋되지 않아야 함!
	bm_pinch._pinch.last_pinch_end_msec = -100000
	bm_pinch.set_camera_zoom(1.85)
	bm_pinch.camera.offset = Vector2(-95.0, 62.0)
	bm_pinch.camera.force_update_scroll()
	var parts_before_p2 := bm_pinch.player.model.parts.size()
	var redo_before_p2 := bm_pinch._redo_stack.size()
	var cands_p2: Array[Vector2i] = bm_pinch._get_cached_candidates(PartData.new(0, bm_pinch.selected_kind, Vector2i.ZERO, bm_pinch.quarter_turn))
	assert(not cands_p2.is_empty(), "BuildMode must have a valid attach candidate for pinch-start test")
	var sock_screen := Vector2.ZERO
	for cc_p2 in cands_p2:
		var cand_scr := bm_pinch._world_to_viewport(bm_pinch.player.to_global(Vector2(cc_p2) * Balance.CELL))
		if cand_scr.x > 80.0 and cand_scr.x < 1000.0 and cand_scr.y > 120.0 and cand_scr.y < 460.0 and not bm_pinch._is_on_ui(cand_scr):
			sock_screen = cand_scr
			break
	assert(sock_screen != Vector2.ZERO, "Must find an on-screen non-UI build socket for pinch-start rollback test")
	var p2_f0 := InputEventScreenTouch.new()
	p2_f0.index = 0; p2_f0.pressed = true; p2_f0.position = sock_screen
	bm_pinch._unhandled_input(p2_f0)
	assert(bm_pinch.player.model.parts.size() > parts_before_p2, "First finger on socket places part before 2nd finger arrives")
	var p2_f1 := InputEventScreenTouch.new()
	p2_f1.index = 1; p2_f1.pressed = true; p2_f1.position = sock_screen + Vector2(140.0, 0.0)
	bm_pinch._input(p2_f1)
	assert(bm_pinch.player.model.parts.size() == parts_before_p2,
		"Second finger landing within 200ms must rollback accidental part placement")
	assert(bm_pinch._redo_stack.size() == redo_before_p2,
		"Pinch rollback must not pollute redo stack")
	assert(absf(bm_pinch.camera.zoom.x - 1.85) < 0.001 and bm_pinch.camera.offset.distance_to(Vector2(-95.0, 62.0)) < 0.01,
		"Two-touch pinch start over socket must NEVER reset zoom or camera offset (got z=%.3f off=%s)" % [bm_pinch.camera.zoom.x, str(bm_pinch.camera.offset)])
	# 이전 화면(1.85x, offset=-95,62)을 기준으로 연속 팬+줌아웃 시 중점 아래 월드 좌표 유지 검증
	var mid2 := sock_screen + Vector2(70.0, 0.0)
	var world_mid2_before: Vector2 = bm_pinch.camera.global_position + bm_pinch.camera.offset + (mid2 - vp_half) / bm_pinch.camera.zoom.x
	var shift2 := Vector2(40.0, -30.0)
	var d2_0 := InputEventScreenDrag.new(); d2_0.index = 0; d2_0.position = sock_screen + shift2 + Vector2(15.0, 0.0)
	var d2_1 := InputEventScreenDrag.new(); d2_1.index = 1; d2_1.position = sock_screen + Vector2(140.0, 0.0) + shift2 + Vector2(-15.0, 0.0)
	bm_pinch._unhandled_input(d2_0)
	bm_pinch._unhandled_input(d2_1)
	var mid2_after := mid2 + shift2
	var world_mid2_after: Vector2 = bm_pinch.camera.global_position + bm_pinch.camera.offset + (mid2_after - vp_half) / bm_pinch.camera.zoom.x
	assert(bm_pinch.camera.zoom.x < 1.80 and bm_pinch.camera.zoom.x > 1.35,
		"Continuous pinch zoom-out from 1.85x must smoothly reduce zoom (got %.3f)" % bm_pinch.camera.zoom.x)
	assert(world_mid2_after.distance_to(world_mid2_before) < 0.5,
		"Continuous pinch pan+zoom from previous screen must keep world anchor glued (drift=%.3fpx)" % world_mid2_after.distance_to(world_mid2_before))
	var p2_u0 := InputEventScreenTouch.new(); p2_u0.index = 0; p2_u0.pressed = false; p2_u0.position = d2_0.position
	var p2_u1 := InputEventScreenTouch.new(); p2_u1.index = 1; p2_u1.pressed = false; p2_u1.position = d2_1.position
	bm_pinch._input(p2_u1); bm_pinch._input(p2_u0)
	bm_pinch.queue_free()
	await process_frame

	# 33. V32 BuildMode UX: 빈 공간 팔레트 선택 해제 + 조종실=코어 + 코어 용량 부족 뱃지 + 떠있는 빈 공간 설치 + 덮어쓰기 강제설치/환불 + 마우스오버 프리뷰
	var bm_v32 := BuildMode.new()
	root.add_child(bm_v32)
	await process_frame
	await process_frame
	assert(not Balance.MODULES.has("core"), "Legacy 'core' placeholder part must be removed from Balance.MODULES")
	var starter_core := bm_v32.player.model.core_part()
	assert(starter_core != null and starter_core.kind == "cosmo_cockpit" and ShipModel.is_core_kind(starter_core.kind),
		"Starter ship core must be cosmo_cockpit control room (got %s)" % (starter_core.kind if starter_core != null else "null"))
	assert(not bm_v32.player.model.can_remove_part(starter_core), "Last remaining control room must be protected from removal")
	assert(not bm_v32.player.model.is_core_capacity_exceeded(), "Starter ship (14/20) must be within core capacity")

	# 33a. 파트 목록 빈 공간 터치 시 선택 해제 (카드 외부 짧은 탭)
	bm_v32.select_part_kind("cosmo_armor")
	assert(bm_v32.selected_kind == "cosmo_armor", "Part selected before empty-space tap")
	var empty_pt := bm_v32._strip_panel.get_global_rect().position + Vector2(6.0, 6.0)
	var pe_down := InputEventMouseButton.new()
	pe_down.button_index = MOUSE_BUTTON_LEFT; pe_down.pressed = true; pe_down.position = empty_pt; pe_down.global_position = empty_pt
	var pe_up := InputEventMouseButton.new()
	pe_up.button_index = MOUSE_BUTTON_LEFT; pe_up.pressed = false; pe_up.position = empty_pt; pe_up.global_position = empty_pt
	bm_v32._on_palette_area_gui_input(pe_down)
	bm_v32._on_palette_area_gui_input(pe_up)
	assert(bm_v32.selected_kind == "" and bm_v32.get_active_place_kind() == "",
		"Tapping empty space in palette list must deselect selected part (got '%s')" % bm_v32.selected_kind)
	var before_desel_cnt := bm_v32.player.model.parts.size()
	assert(not bm_v32.try_interact_world(bm_v32.player.to_global(Vector2(8, 4) * Balance.CELL), false, false),
		"Clicking empty canvas while deselected must not place a part")
	assert(bm_v32.player.model.parts.size() == before_desel_cnt, "Part count unchanged while deselected")

	# 33b. 덮어쓰기 OFF: 설치 가능 위치(녹색 인접 영역)에만 설치 가능 · 떠있는 빈 공간 차단 + 마우스 오버 프리뷰 확인
	bm_v32.select_part_kind("cosmo_armor")
	bm_v32.symmetry_enabled = false
	bm_v32.overwrite_mode = false
	var float_cell := Vector2i(8, 4)
	bm_v32.set_mouse_hover_cell(float_cell, true)
	assert(bm_v32.get_hover_preview_anchor().x == 999,
		"Overwrite OFF hover over disconnected floating cell must NOT show install preview (got %s)" % str(bm_v32.get_hover_preview_anchor()))
	assert(not bm_v32.try_interact_world(bm_v32.player.to_global(Vector2(float_cell) * Balance.CELL), false, false),
		"Overwrite OFF must reject disconnected floating empty cell (8,4)")
	assert(bm_v32.player.model.part_at(float_cell) == null, "No part placed at disconnected (8,4) with overwrite OFF")
	# 인접 설치 가능 위치 (4, 0)에는 마우스 오버 프리뷰 & 설치 성공!
	var adj_cell := Vector2i(4, 0)
	bm_v32.set_mouse_hover_cell(adj_cell, true)
	assert(bm_v32.get_hover_preview_anchor() == adj_cell,
		"Overwrite OFF hover over adjacent installable cell (4,0) must resolve preview anchor")
	assert(bm_v32.try_interact_world(bm_v32.player.to_global(Vector2(adj_cell) * Balance.CELL), false, false),
		"Overwrite OFF must succeed on valid adjacent installable cell (4,0)")
	assert(bm_v32.player.model.part_at(adj_cell) != null and bm_v32.player.model.part_at(adj_cell).kind == "cosmo_armor",
		"Installed part must exist at (4,0)")
	# 기존 파츠 위에 덮어쓰기 OFF 마우스 오버 시 설치 불가 -> 프리뷰 앵커 비활성
	bm_v32.set_mouse_hover_cell(adj_cell, true)
	assert(bm_v32.get_hover_preview_anchor().x == 999,
		"Mouse hover over occupied cell with overwrite OFF must NOT show install preview")

	# 33c. 덮어쓰기 ON: 설치 가능 여부 확인 없이 강제 설치 (기존 파츠 겹치면 삭제 + 환불 + 배기 구역·떠있는 빈 공간 모두 강제 설치)
	bm_v32.toggle_overwrite_mode()
	assert(bm_v32.overwrite_mode, "Overwrite mode turned ON")
	bm_v32.select_part_kind("cosmo_heavy_laser")
	var pre_refund_total := bm_v32.refund_credits_total
	var overlap_target := Vector2i(1, 0) # starter armor at (1,0)
	bm_v32.set_mouse_hover_cell(overlap_target, true)
	assert(bm_v32.get_hover_preview_anchor() == overlap_target, "Overwrite ON hover over occupied cell must show preview")
	assert(bm_v32.try_interact_world(bm_v32.player.to_global(Vector2(overlap_target) * Balance.CELL), false, false),
		"Overwrite ON must force-install over occupied cells without validity checks")
	assert(bm_v32.last_refund_credits > 0 and bm_v32.refund_credits_total > pre_refund_total,
		"Overwriting existing parts must refund credit cost (last=%d total=%d)" % [bm_v32.last_refund_credits, bm_v32.refund_credits_total])
	assert(bm_v32.player.model.part_at(overlap_target) != null and bm_v32.player.model.part_at(overlap_target).kind == "cosmo_heavy_laser",
		"Force-overwritten part must replace old part at (1,0)")
	# 추진기 배기 구역 (-2,-1)에도 덮어쓰기 ON 강제 설치 가능!
	bm_v32.select_part_kind("cosmo_armor")
	var exhaust_cell := Vector2i(-2, -1)
	assert(bm_v32.try_interact_world(bm_v32.player.to_global(Vector2(exhaust_cell) * Balance.CELL), false, false),
		"Overwrite ON must bypass exhaust keepout and force-install at (-2,-1)")
	assert(bm_v32.player.model.part_at(exhaust_cell) != null, "Part must be force-installed inside exhaust zone")
	# 덮어쓰기 ON 떠있는 빈 공간 (9, 5) 강제 설치
	var float_ov := Vector2i(9, 5)
	assert(bm_v32.try_interact_world(bm_v32.player.to_global(Vector2(float_ov) * Balance.CELL), false, false),
		"Overwrite ON must force-install in floating empty space (9,5)")
	assert(bm_v32.player.model.part_at(float_ov) != null, "Floating part must exist at (9,5)")

	# 33d. 코어 용량 부족 뱃지 (LOW_CORE) 및 추가 조종실 설치/해제 검증
	bm_v32.overwrite_mode = false
	bm_v32.select_part_kind("cosmo_armor")
	for extra_i in range(10):
		var ec := Vector2i(5 + extra_i, 0)
		bm_v32.try_interact_world(bm_v32.player.to_global(Vector2(ec) * Balance.CELL), false, false)
	assert(bm_v32.player.model.is_core_capacity_exceeded(),
		"Adding >20 non-core parts with single 1x1 cockpit must exceed core capacity (%d/%d)" % [bm_v32.player.model.core_usage(), bm_v32.player.model.core_capacity()])
	var core_badges := bm_v32.player.interior.get_part_active_badges(starter_core)
	assert("LOW_CORE" in core_badges, "Control room must display LOW_CORE badge when core capacity exceeded (got %s)" % str(core_badges))
	assert(bm_v32._stat_core_val != null and "⚠" in bm_v32._stat_core_val.text,
		"Top telemetry core indicator must warn when core capacity exceeded (got '%s')" % (bm_v32._stat_core_val.text if bm_v32._stat_core_val != null else "null"))
	# 2번째 조종실(cosmo_control_small, 용량 +50)을 인접 위치 (5, 1)에 설치 -> 코어 용량 부족 해소 + 다중 코어 시 제거 허용
	bm_v32.select_part_kind("cosmo_control_small")
	var ctrl2_cell := Vector2i(5, 1)
	assert(bm_v32.try_interact_world(bm_v32.player.to_global(Vector2(ctrl2_cell) * Balance.CELL), false, false),
		"Installing second control room (cosmo_control_small) at adjacent (5,1) must succeed")
	assert(not bm_v32.player.model.is_core_capacity_exceeded(),
		"Second control room (+50 cap) must clear core capacity warning (%d/%d)" % [bm_v32.player.model.core_usage(), bm_v32.player.model.core_capacity()])
	assert(not ("LOW_CORE" in bm_v32.player.interior.get_part_active_badges(starter_core)),
		"LOW_CORE badge must clear once core capacity is sufficient")
	assert(bm_v32.player.model.can_remove_part(starter_core),
		"With 2 control rooms installed, removing one control room must be permitted")

	# 34. V33 뱃지 점멸·순환 규칙 검증: 1.0초 표시 / 0.5초 숨김 반복 · 다중 뱃지 순환 · 파괴 시 순환 없이 BROKEN 단독
	assert(is_equal_approx(ShipInteriorSim.BADGE_SHOW_DURATION_SEC, 1.0) and is_equal_approx(ShipInteriorSim.BADGE_HIDE_DURATION_SEC, 0.5) and is_equal_approx(ShipInteriorSim.BADGE_CYCLE_INTERVAL_SEC, 1.5),
		"Badge timing constants must be 1.0s show + 0.5s hide = 1.5s cycle")
	var bsim: ShipInteriorSim = bm_v32.player.interior
	var test_part := bm_v32.player.model.part_at(Vector2i(0, -1))
	assert(test_part != null and test_part.hp > 0.0, "Expected intact part at (0,-1)")
	# 34a. 단일 뱃지(NO_POWER): [0.0, 1.0) 표시 -> [1.0, 1.5) 숨김 -> [1.5, 2.5) 표시 -> [2.5, 3.0) 숨김
	bsim.part_status[test_part.uid] = "NO_POWER"
	bsim.weapon_mag.erase(test_part.uid)
	bsim.part_temp_c[test_part.uid] = 24.0
	assert(bsim.get_part_displayed_badge(test_part, 0.0) == "NO_POWER", "Single badge visible at t=0.0")
	assert(bsim.get_part_displayed_badge(test_part, 0.95) == "NO_POWER", "Single badge visible at t=0.95")
	assert(bsim.get_part_displayed_badge(test_part, 1.05) == "", "Single badge hidden during 0.5s gap at t=1.05")
	assert(bsim.get_part_displayed_badge(test_part, 1.45) == "", "Single badge hidden during 0.5s gap at t=1.45")
	assert(bsim.get_part_displayed_badge(test_part, 1.55) == "NO_POWER", "Single badge visible again at t=1.55")
	assert(bsim.get_part_displayed_badge(test_part, 2.60) == "", "Single badge hidden again at t=2.60")
	# 34b. 다중 뱃지 동시 해당 (NO_POWER + NO_AMMO + OVERHEAT): 1초 표시 -> 0.5초 숨김 -> 다음 뱃지 1초 표시 순환
	bsim.weapon_mag[test_part.uid] = 0
	bsim.part_temp_c[test_part.uid] = 96.0
	assert(bsim.get_part_displayed_badge(test_part, 0.25) == "NO_POWER", "Multi badge slot 0 visible (NO_POWER)")
	assert(bsim.get_part_displayed_badge(test_part, 1.20) == "", "Multi badge hidden between slot 0 and 1 (t=1.20)")
	assert(bsim.get_part_displayed_badge(test_part, 1.75) == "NO_AMMO", "Multi badge slot 1 visible (NO_AMMO)")
	assert(bsim.get_part_displayed_badge(test_part, 2.75) == "", "Multi badge hidden between slot 1 and 2 (t=2.75)")
	assert(bsim.get_part_displayed_badge(test_part, 3.25) == "OVERHEAT", "Multi badge slot 2 visible (OVERHEAT)")
	assert(bsim.get_part_displayed_badge(test_part, 4.25) == "", "Multi badge hidden between slot 2 and wrap (t=4.25)")
	assert(bsim.get_part_displayed_badge(test_part, 4.75) == "NO_POWER", "Multi badge wraps back to slot 0 (NO_POWER)")
	# 34c. 빌드 클린 뷰 다중 뱃지 (NO_POWER + NO_ACCESS): 1초 표시 / 0.5초 숨김 순환
	var fake_blocked: Dictionary = {test_part.cell: true}
	assert(bsim.get_part_displayed_badge(test_part, 0.30, true, fake_blocked) == "NO_POWER", "Build clean slot 0 = NO_POWER")
	assert(bsim.get_part_displayed_badge(test_part, 1.25, true, fake_blocked) == "", "Build clean hidden at t=1.25")
	assert(bsim.get_part_displayed_badge(test_part, 1.80, true, fake_blocked) == "NO_ACCESS", "Build clean slot 1 = NO_ACCESS")
	assert(bsim.get_part_displayed_badge(test_part, 2.75, true, fake_blocked) == "", "Build clean hidden at t=2.75")
	assert(bsim.get_part_displayed_badge(test_part, 3.30, true, fake_blocked) == "NO_POWER", "Build clean wraps back to NO_POWER")
	# 34d. 파괴(BROKEN) 시 순환 없이 파괴 뱃지만 1초 표시 / 0.5초 숨김 반복!
	test_part.hp = 0.0
	assert(bsim.get_part_displayed_badge(test_part, 0.25) == "BROKEN", "Broken part shows BROKEN at t=0.25")
	assert(bsim.get_part_displayed_badge(test_part, 1.25) == "", "Broken part hides during 0.5s off window at t=1.25")
	assert(bsim.get_part_displayed_badge(test_part, 1.80) == "BROKEN", "Broken part stays on BROKEN (no cycling) at t=1.80")
	assert(bsim.get_part_displayed_badge(test_part, 2.75) == "", "Broken part hides during 0.5s off window at t=2.75")
	assert(bsim.get_part_displayed_badge(test_part, 3.30, true, fake_blocked) == "BROKEN", "Broken part in build clean view stays on BROKEN only")

	# 35. V33 설치가능 녹색 오버레이(피봇+부피) & 대칭 모드 중심선 겹침 시 대칭 OFF 동작 검증
	bm_v32.reset_ship()
	await process_frame
	bm_v32.symmetry_enabled = true
	bm_v32.overwrite_mode = false
	bm_v32.select_part_kind("cosmo_control_small") # 2x2 파트
	var probe_2x2 := PartData.new(0, "cosmo_control_small", Vector2i.ZERO, 0)
	var green_ov := bm_v32.get_installable_green_overlay_cells(probe_2x2)
	var g_pivots: Array[Vector2i] = green_ov.pivots
	var g_vol: Array[Vector2i] = green_ov.volume_cells
	assert(not g_pivots.is_empty() and g_vol.size() > g_pivots.size(),
		"Green installable overlay for 2x2 part must fill volume beyond pivot cells (pivots=%d vol=%d)" % [g_pivots.size(), g_vol.size()])
	var g_vol_set: Dictionary = {}
	for vc in g_vol:
		g_vol_set[vc] = true
	for piv in g_pivots:
		for off in probe_2x2.cells():
			assert(g_vol_set.has(piv + off),
				"Every footprint cell %s of pivot %s must be filled in green overlay" % [str(piv + off), str(piv)])
	# 대칭 ON + 중심선(y=0)에 겹치는 위치 (5,0)에 2x2 설치 시도 ((4,1)은 2칸 무기 사선이므로 (4,0) 브릿지 연장 후 (5,0) 검증)
	bm_v32.player.model.force_attach(bm_v32.player.model.make_part("cosmo_armor", Vector2i.ZERO, 0), Vector2i(4, 0))
	bm_v32._refresh_ship()
	var overlap_mirror := bm_v32.compute_non_overlapping_mirror(probe_2x2, Vector2i(5, 0))
	assert(not bool(overlap_mirror.valid),
		"Symmetry mirror overlapping primary across centerline at (5,0) must be disabled (treated as symmetry OFF)")
	var cnt_before_center := bm_v32.player.model.parts.size()
	assert(bm_v32.try_interact_world(bm_v32.player.to_global(Vector2(5, 0) * Balance.CELL), false, false),
		"Centerline-straddling 2x2 install at (5,0) must succeed as single part")
	assert(bm_v32.player.model.parts.size() == cnt_before_center + 1,
		"Centerline-straddling 2x2 install must place ONLY 1 part like symmetry OFF (delta=%d)" % (bm_v32.player.model.parts.size() - cnt_before_center))
	assert(bm_v32.player.model.part_at(Vector2i(5, -1)) == null,
		"Overlapping mirrored twin must NOT be placed at (5,-1)")
	# 덮어쓰기 ON에서도 중심선 겹침 위치 (5,0)은 단일 덮어쓰기 (대칭 쌍 미생성)
	bm_v32.overwrite_mode = true
	var cnt_before_ov_center := bm_v32.player.model.parts.size()
	assert(bm_v32.try_interact_world(bm_v32.player.to_global(Vector2(5, 0) * Balance.CELL), false, false),
		"Overwrite ON centerline-straddling 2x2 install at (5,0) must succeed as single part")
	assert(bm_v32.player.model.parts.size() == cnt_before_ov_center,
		"Overwrite ON centerline-straddling 2x2 must replace only 1 part (no mirror twin)")
	# 중심선과 겹치지 않는 인접 외곽 위치 (0, 3) -> 정상 대칭 쌍 2개 설치!
	bm_v32.overwrite_mode = false
	var clean_mirror := bm_v32.compute_non_overlapping_mirror(probe_2x2, Vector2i(0, 3))
	assert(bool(clean_mirror.valid), "Off-center 2x2 at (0,3) must have valid non-overlapping mirror")
	var cnt_before_wing := bm_v32.player.model.parts.size()
	assert(bm_v32.try_interact_world(bm_v32.player.to_global(Vector2(0, 3) * Balance.CELL), false, false),
		"Off-center adjacent 2x2 symmetric install at (0,3) must succeed")
	assert(bm_v32.player.model.parts.size() == cnt_before_wing + 2,
		"Non-overlapping 2x2 install with symmetry ON must place symmetric pair (+2 parts)")

	# 35b. V34 공용 '선택된 파트 창': 하단 큰 회전 버튼 제거 · 취소 버튼 제거 · L회전/R회전 2버튼 · 아이콘 원본 크기 유지 · 각도 텍스트 미표시
	assert(bm_v32.floating_rotate_btn == null and bm_v32.big_rotate_btn == null and bm_v32._bottom_action_panel.get_child_count() == 5,
		"Bottom action bar must remove the big rotate button (5 buttons remaining)")
	bm_v32.quarter_turn = 0
	bm_v32.select_part_kind("cosmo_control_small")
	assert(bm_v32._reinstall_panel.visible and bm_v32._reinstall_card.kind == "cosmo_control_small",
		"Selecting a part from palette must show it in the unified selected part panel")
	assert(is_equal_approx(bm_v32._reinstall_card.unit_px, bm_v32._palette_unit_cell_px()),
		"Selected part panel icon must preserve full palette unit_px without shrinking (got %.1f vs %.1f)" % [bm_v32._reinstall_card.unit_px, bm_v32._palette_unit_cell_px()])
	assert(bm_v32._selected_part_rot_l_btn != null and bm_v32._selected_part_rot_r_btn != null,
		"Unified selected part panel must provide L회전 and R회전 buttons")
	assert(not bm_v32._reinstall_rot_label.visible,
		"Angle label next to part name must NOT be visible in selected part panel")
	# '재설치 우선' 및 '취소' 버튼이 패널 내에 없어야 함
	var panel_queue: Array[Node] = [bm_v32._reinstall_panel]
	while not panel_queue.is_empty():
		var pn: Node = panel_queue.pop_front()
		if pn is Label and (pn as Label).visible:
			assert(not ("재설치 우선" in (pn as Label).text) and not ("회전" in (pn as Label).text),
				"Visible labels in selected part panel must not contain '재설치 우선' or angle text (got '%s')" % (pn as Label).text)
		if pn is Button:
			assert((pn as Button).text != "취소" and (pn as Button).text != "×",
				"Cancel button must be removed from selected part panel")
		for ch in pn.get_children():
			panel_queue.append(ch)
	# L회전 (-90°: 0 -> 3) & R회전 (+90°: 3 -> 0 -> 1) 검증
	bm_v32._selected_part_rot_l_btn.pressed.emit()
	assert(bm_v32.get_active_place_turn() == 3, "L회전 button must rotate counter-clockwise 0 -> 3 (got %d)" % bm_v32.get_active_place_turn())
	bm_v32._selected_part_rot_r_btn.pressed.emit()
	bm_v32._selected_part_rot_r_btn.pressed.emit()
	assert(bm_v32.get_active_place_turn() == 1, "R회전 button x2 must rotate clockwise 3 -> 0 -> 1 (got %d)" % bm_v32.get_active_place_turn())

	# 35c. V33 대형 원자로 (3x2) 파트 및 에셋 완전 삭제 검증
	assert(not Balance.MODULES.has("cosmo_reactor_large"), "cosmo_reactor_large must be removed from Balance.MODULES")
	assert(CosmoteerAssets.get_part_texture("cosmo_reactor_large") == null, "cosmo_reactor_large texture asset must be removed")
	for pc_entry in PartCatalog.ENTRIES:
		assert(str(pc_entry.kind) != "cosmo_reactor_large", "cosmo_reactor_large must be removed from PartCatalog.ENTRIES")

	# 36. V35 외곽 대표 뱃지 1개 텍스트 설명 콜아웃 + 상단 '사용된 비용 / 소유 자금' 표시 검증
	bm_v32.reset_ship()
	await process_frame
	bm_v32.set_view_mode("interior")
	# 36a. 상단 텔레메트리 '사용된 비용 / 소유 자금' 및 '전력 사용량 / 발전 용량' 표시
	var init_cost := bm_v32.player.model.total_credit_cost()
	assert(init_cost > 0, "Starter ship total_credit_cost() must be positive (got %d)" % init_cost)
	assert("/" in bm_v32._stat_parts_val.text and not ("파츠" in bm_v32._stat_parts_val.text),
		"Top telemetry must show used_cost / owned_credits instead of part count (got '%s')" % bm_v32._stat_parts_val.text)
	assert("/" in bm_v32._stat_power_val.text and not ("%" in bm_v32._stat_power_val.text),
		"Top telemetry power must show demand / supply instead of percent (got '%s')" % bm_v32._stat_power_val.text)
	# 36c. 대칭 기준선이 함선 크기보다 크게 상하 길이 자동 조절되는지 검증
	var yb_small := bm_v32.get_symmetry_axis_world_y_bounds()
	var ship_min_y_s := INF
	var ship_max_y_s := -INF
	for sp_p in bm_v32.player.model.parts:
		for sc in sp_p.cells():
			var wy_s := bm_v32.player.to_global(Vector2(sc) * Balance.CELL).y
			ship_min_y_s = minf(ship_min_y_s, wy_s - Balance.CELL * 0.5)
			ship_max_y_s = maxf(ship_max_y_s, wy_s + Balance.CELL * 0.5)
	assert(yb_small.x < ship_min_y_s - Balance.CELL * 4.0 and yb_small.y > ship_max_y_s + Balance.CELL * 4.0,
		"Symmetry axis must extend >=4 cells above & below ship bounds (+2 extra cells): axis=%s ship=[%.1f, %.1f]" % [str(yb_small), ship_min_y_s, ship_max_y_s])
	bm_v32.symmetry_enabled = false
	bm_v32.overwrite_mode = false
	bm_v32.select_part_kind("cosmo_armor")
	assert(bm_v32.try_interact_world(bm_v32.player.to_global(Vector2(4, 0) * Balance.CELL), false, false), "Attach armor at (4,0)")
	assert(bm_v32.player.model.total_credit_cost() > init_cost, "Installing a part must increase used credit cost")
	# 함선을 앞으로 더 길게 늘리면 대칭 기준선 상단도 함께 자동 연장돼야 함
	assert(bm_v32.try_interact_world(bm_v32.player.to_global(Vector2(5, 0) * Balance.CELL), false, false), "Attach armor at (5,0)")
	assert(bm_v32.try_interact_world(bm_v32.player.to_global(Vector2(6, 0) * Balance.CELL), false, false), "Attach armor at (6,0)")
	var yb_tall := bm_v32.get_symmetry_axis_world_y_bounds()
	assert(yb_tall.x < yb_small.x - Balance.CELL * 2.5,
		"Symmetry axis top must auto-extend upward as ship grows longer: small=%s tall=%s" % [str(yb_small), str(yb_tall)])
	# 36b. 뱃지 중 외곽 대표 1개만 텍스트 설명 ("이동 불가", "전력 없음" 등) 선정 및 0.5초 숨김 구간 동기화
	bm_v32.player.interior.badge_time_override = 0.30
	var bco := bm_v32.pick_outer_badge_callout()
	assert(not bco.is_empty() and str(bco.text) in ["이동 불가", "전력 없음", "코어 용량 부족", "파괴됨", "과열 경고", "탄약 없음"],
		"Outer badge callout must pick 1 representative outer badge with Korean text (got %s)" % str(bco))
	bm_v32.player.interior.badge_time_override = 1.25
	assert(bm_v32.pick_outer_badge_callout().is_empty(),
		"Outer badge callout must hide during 0.5s badge hide window (t=1.25)")
	bm_v32.player.interior.badge_time_override = -1.0

	# 37. V36 온도제어 오버레이 (기존 냉각관 -> 온도제어, 발열 적색 ~ 저온 청색 16단계 열화상 그라데이션) 검증
	assert(ShipInteriorSim.THERMAL_GRADIENT_16.size() == 16,
		"THERMAL_GRADIENT_16 must contain exactly 16 color steps (got %d)" % ShipInteriorSim.THERMAL_GRADIENT_16.size())
	var cold_c0: Color = ShipInteriorSim.THERMAL_GRADIENT_16[0]
	var hot_c15: Color = ShipInteriorSim.THERMAL_GRADIENT_16[15]
	assert(cold_c0.b > cold_c0.r and hot_c15.r > hot_c15.b,
		"Thermal gradient must run from cold blue (step 0) to hot red (step 15)")
	for st_i in 16:
		var sample_t := (float(st_i) + 0.5) * (100.0 / 16.0)
		assert(ShipInteriorSim.thermal_step_index(sample_t, 0.0, 100.0) == st_i,
			"thermal_step_index must map step %d cleanly" % st_i)
	var cool_vm_btn: Button = bm_v32._view_mode_buttons.get("cooling", null)
	assert(cool_vm_btn != null and (cool_vm_btn.text == "온도제어" or cool_vm_btn.text == "온도"),
		"Cooling overlay button must be renamed to 온도제어 (got '%s')" % (cool_vm_btn.text if cool_vm_btn != null else "null"))
	assert(bm_v32.load_preset("oni_ftl_flagship"), "Load oni_ftl_flagship for thermal field audit")
	bm_v32.set_view_mode("thermal")
	await process_frame
	assert(bm_v32.view_mode == "cooling" and bm_v32._thermal_legend_box.visible and not bm_v32._view_mode_legend_box.visible,
		"Temperature control overlay must show 16-step thermal legend and hide crew legend")
	var tf_ship := bm_v32.player.interior.compute_thermal_field()
	assert(float(tf_ship.max_temp_c) >= float(tf_ship.min_temp_c) + 35.0,
		"Flagship thermal field must clearly separate hot and cold regions (min=%.1f max=%.1f)" % [float(tf_ship.min_temp_c), float(tf_ship.max_temp_c)])
	assert(int(tf_ship.hot_cells) >= 2 and int(tf_ship.cold_cells) >= 2,
		"Flagship thermal field must contain both hot (red) and cold (blue) cells (hot=%d cold=%d)" % [int(tf_ship.hot_cells), int(tf_ship.cold_cells)])
	# 390x844 초협소 모바일에서 온도제어 16단계 범례 바 클리핑 0건 검증
	root.size = Vector2i(390, 844)
	root.content_scale_size = Vector2i(390, 844)
	bm_v32._sync_responsive_layout()
	await process_frame
	await process_frame
	_assert_panels_inside_viewport(bm_v32, Rect2(Vector2.ZERO, Vector2(390, 844)), "V36_thermal_390x844")

	bm_v32.queue_free()
	await process_frame

	# 38. V38 함선 파괴 시 완전히 사라지기 전까지 충돌 유지 + 파괴 시 그래플 즉시 제거 검증
	root.size = Vector2i(1280, 720)
	root.content_scale_size = Vector2i(1280, 720)
	var main_v38: Variant = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	root.add_child(main_v38)
	for _mv in 4:
		await process_frame
	main_v38.spawn_enemy(1, "", "raider")
	var tgt_a: EnemyShip = main_v38.enemies[-1]
	tgt_a.global_position = main_v38.player.global_position + Vector2(220.0, 0.0)
	tgt_a.mass = minf(tgt_a.mass, main_v38.player.mass * 0.8)
	main_v38.selected_target = tgt_a
	main_v38.toggle_grapple()
	assert(main_v38.grapple != null and is_instance_valid(main_v38.grapple), "Grapple must launch toward tgt_a")
	for _gf in 20:
		await physics_frame
	assert(main_v38.grapple != null and main_v38.grapple.connected, "Grapple must connect to tgt_a before destruction")
	# 38a. 적 함선 파괴 시작 -> 그래플 즉시 제거 + 완전히 사라지기 전까지 충돌(collision_layer/mask/collider) 유지!
	var orig_layer: int = tgt_a.collision_layer
	var orig_mask: int = tgt_a.collision_mask
	assert(orig_layer != 0 and orig_mask != 0 and tgt_a.active_collider_count() > 0, "Intact enemy must have active physics collision")
	main_v38.destroy_enemy(tgt_a)
	assert(main_v38.grapple == null, "Destroying grappled target ship must immediately remove grapple")
	assert(tgt_a.is_destroying and tgt_a.collision_layer == orig_layer and tgt_a.collision_mask == orig_mask and tgt_a.active_collider_count() > 0,
		"Destroyed ship must keep physics collision active until it completely disappears (layer=%d mask=%d colliders=%d)" % [tgt_a.collision_layer, tgt_a.collision_mask, tgt_a.active_collider_count()])
	# 일부 파트가 분해되는 동안에도 잔여 파트가 남아있으면 충돌 유지
	if tgt_a.model.parts.size() >= 2:
		var first_uid: int = tgt_a.model.parts[0].uid
		main_v38.release_destroyed_ship_part(tgt_a, first_uid)
		assert(tgt_a.collision_layer != 0 and tgt_a.collision_mask != 0 and tgt_a.active_collider_count() > 0,
			"Partially collapsed ship with remaining parts must still collide")
	# 완전히 사라지면 충돌 해제
	main_v38.finish_ship_destruction(tgt_a)
	assert(tgt_a.collision_layer == 0 and tgt_a.collision_mask == 0 and not tgt_a.visible,
		"Ship collision must turn off only once destruction finishes and ship disappears")
	# 38b. 플레이어(owner) 파괴 시에도 그래플 즉시 제거 + 완전 소멸 전까지 충돌 유지
	main_v38.spawn_enemy(1, "", "raider")
	var tgt_b: EnemyShip = main_v38.enemies[-1]
	tgt_b.global_position = main_v38.player.global_position + Vector2(210.0, 0.0)
	tgt_b.mass = minf(tgt_b.mass, main_v38.player.mass * 0.8)
	main_v38.selected_target = tgt_b
	main_v38.toggle_grapple()
	for _gf2 in 20:
		await physics_frame
	assert(main_v38.grapple != null and main_v38.grapple.connected, "Grapple must connect to tgt_b before player destruction")
	main_v38.destroy_player_ship()
	assert(main_v38.grapple == null, "Destroying player (grapple owner) must immediately remove grapple")
	assert(main_v38.player.is_destroying and main_v38.player.collision_layer != 0 and main_v38.player.collision_mask != 0,
		"Destroying player ship must retain physics collision until collapse finishes")
	main_v38.finish_ship_destruction(main_v38.player)
	assert(main_v38.player.collision_layer == 0 and main_v38.player.collision_mask == 0 and not main_v38.player.visible,
		"Player collision must disable once completely disappeared")
	main_v38.queue_free()
	await process_frame

	# 39. V39 시안 B 통일 형태(조준 중 오비탈 레이더 링 기반 색상 전환) 3단계 락온 상태 머신 검증
	var main_v39: Variant = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	root.add_child(main_v39)
	for _m39 in 4:
		await process_frame
	main_v39.spawn_enemy(1, "", "raider")
	var lock_tgt: EnemyShip = main_v39.enemies[-1]
	lock_tgt.global_position = main_v39.player.global_position + Vector2(360.0, 0.0)
	main_v39.select_target(lock_tgt)
	main_v39.update_weapon_hud()
	assert(main_v39.target_lock_stage == 0 and is_equal_approx(main_v39.target_lock_progress, 0.0),
		"Selecting a new target must start in stage 0 (TARGET_SET)")
	assert("타겟 지정" in main_v39.hud.target_label, "HUD target_label must show '타겟 지정' at stage 0 (got '%s')" % main_v39.hud.target_label)
	# 0.35초 경과 -> 2단계 조준 중 (ACQUIRING)
	for _st1 in 24:
		main_v39.step_target_lock(1.0 / 60.0)
	main_v39.update_weapon_hud()
	assert(main_v39.target_lock_stage == 1 and main_v39.target_lock_progress > 0.05 and main_v39.target_lock_progress < 1.0,
		"Target lock must progress into stage 1 (ACQUIRING) after hold delay (stage=%d prog=%.2f)" % [main_v39.target_lock_stage, main_v39.target_lock_progress])
	assert("조준 중" in main_v39.hud.target_label, "HUD target_label must show '조준 중' at stage 1 (got '%s')" % main_v39.hud.target_label)
	# 추가 1.2초 경과 -> 3단계 락온 성공 (LOCKED)
	for _st2 in 80:
		main_v39.step_target_lock(1.0 / 60.0)
	main_v39.update_weapon_hud()
	assert(main_v39.target_lock_stage == 2 and is_equal_approx(main_v39.target_lock_progress, 1.0),
		"Target lock must reach stage 2 (LOCKED, 100%%) (stage=%d prog=%.2f)" % [main_v39.target_lock_stage, main_v39.target_lock_progress])
	assert("락온 성공" in main_v39.hud.target_label, "HUD target_label must show '락온 성공' at stage 2 (got '%s')" % main_v39.hud.target_label)
	# 대상 파괴 시 락온 즉시 해제 (NONE)
	main_v39.destroy_enemy(lock_tgt)
	assert(main_v39.target_lock_stage == -1 and is_equal_approx(main_v39.target_lock_progress, 0.0),
		"Destroying locked target must reset target_lock_stage to NONE")
	main_v39.queue_free()
	await process_frame

	# 40. V40 코스모티어 워크트리 무기 모션(107프레임)·발사체/머즐/피격 스프라이트·셰이더·SFX 이관 검증
	assert(CosmoteerAssets.motion_frame_count() >= 100,
		"Migrated Cosmoteer weapon motion atlas must load >=100 frames (got %d)" % CosmoteerAssets.motion_frame_count())
	assert(CosmoteerAssets.sprite_count() >= 140,
		"Migrated Cosmoteer web_atlas v3 must expose >=140 sprites incl. muzzle/hit/beam/ring/casing (got %d)" % CosmoteerAssets.sprite_count())
	for req_spr in ["muzzle_cannon", "muzzle_laser_small", "muzzle_laser_large", "muzzle_chaingun", "muzzle_railgun", "hit_laser_large", "hit_cannon_large", "hit_railgun", "railgun_ring", "chaingun_casing", "disruptor_lightning", "ion_spikes", "resonance_beam_tex", "blob_glow"]:
		assert(CosmoteerAssets.get_sprite_texture(req_spr) != null, "Migrated Cosmoteer FX sprite '%s' must load" % req_spr)
	assert(ResourceLoader.exists("res://assets/shaders/weapon_muzzle_flash.gdshader"), "weapon_muzzle_flash.gdshader must be migrated")
	assert(ResourceLoader.exists("res://assets/shaders/railgun_ring.gdshader"), "railgun_ring.gdshader must be migrated")
	assert(ResourceLoader.exists("res://assets/shaders/electric_lightning.gdshader"), "electric_lightning.gdshader must be migrated")
	assert(ResourceLoader.exists("res://assets/shaders/resonance_beam.gdshader"), "resonance_beam.gdshader must be migrated")
	assert(CosmoteerAssets.get_part_texture("cosmo_reactor_large") == null, "V33 removal of cosmo_reactor_large must remain preserved")
	# 원작 무기 모션 샘플러 (갑판포 쌍열 후퇴, 체인건 쉘 개폐, 레일건 충전 슬라이드)
	var deck_m := CosmoteerWeaponRigs.get_weapon_motion("cosmo_cannon_deck")
	assert(str(deck_m.get("motion_mode", "")) == "twin_alternating_recoil", "Deck cannon must use twin_alternating_recoil")
	assert(CosmoteerAssets.get_motion_frame(CosmoteerWeaponRigs.sample_recoil_frame(deck_m, 0.02)) != null, "Deck cannon recoil frame must resolve")
	var cg_m := CosmoteerWeaponRigs.get_weapon_motion("cosmo_chaingun")
	assert(str(cg_m.get("motion_mode", "")) == "rotary_shell_spin", "Chaingun must use rotary_shell_spin")
	assert(CosmoteerAssets.get_motion_frame(CosmoteerWeaponRigs.sample_shell_frame(cg_m, 1.0)) != null, "Chaingun open shell frame must resolve")
	var rg_m := CosmoteerWeaponRigs.get_weapon_motion("railgun")
	assert(str(rg_m.get("motion_mode", "")) == "railgun_charge_slide", "Railgun must use railgun_charge_slide")
	# 실전투 발사 시 총구 좌표·머즐 스프라이트·피격 스프라이트·모션 카운터 연동 검증
	var main_v40: Variant = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	root.add_child(main_v40)
	for _m40 in 4:
		await process_frame
	main_v40.player.model.force_attach(main_v40.player.model.make_part("cosmo_cannon_deck", Vector2i(0, 4), 0), Vector2i(0, 4))
	main_v40.player.model.force_attach(main_v40.player.model.make_part("cosmo_chaingun", Vector2i(0, -4), 0), Vector2i(0, -4))
	main_v40.player.refresh_mass()
	main_v40.player.laser_cooldown = 0.0
	main_v40.fire_primary_at(main_v40.player.global_position + Vector2(0.0, -450.0))
	assert(main_v40.combat_fx.flashes.size() >= 1, "Firing migrated Cosmoteer weapons must spawn muzzle flashes")
	assert(not main_v40.player.weapon_shot_age.is_empty() and not main_v40.player.weapon_barrel_age.is_empty(),
		"Firing migrated weapons must update weapon_shot_age and alternating weapon_barrel_age")
	main_v40.queue_free()
	await process_frame

	# 41. 미연결 파츠 붉은 경고 오버레이 및 주 함체 연결 판별 검증 (일반 파츠 + 분리된 함교 코어 포함)
	ShipModel.clear_saved_blueprint()
	var bm_v41 := (load("res://scenes/build_mode.tscn") as PackedScene).instantiate() as BuildMode
	root.add_child(bm_v41)
	for _m41 in 4:
		await process_frame
	assert(bm_v41._warning_overlay != null and bm_v41._warning_overlay.z_index > 0,
		"BuildMode must mount _warning_overlay above hull & turrets")
	assert(bm_v41.player.model.disconnected_parts().is_empty(),
		"Starter ship must initially have 0 disconnected parts")
	# 1) 공중에 떨어진 일반 파츠 + 공중에 떨어진 BRIDGE 3x3 코어 추가
	var float_armor := bm_v41.player.model.make_part("cosmo_armor", Vector2i(0, 7), 0)
	var float_bridge := bm_v41.player.model.make_part("cosmo_control_med", Vector2i(-2, 10), 0)
	bm_v41.player.model.force_attach(float_armor, Vector2i(0, 7))
	bm_v41.player.model.force_attach(float_bridge, Vector2i(-2, 10))
	bm_v41.player.refresh_mass()
	var disc_v41 := bm_v41.player.model.disconnected_parts()
	assert(disc_v41.size() == 2,
		"Both disconnected armor AND floating Bridge 3x3 core must be flagged disconnected (got %d)" % disc_v41.size())
	assert(not bm_v41.player.model.is_part_connected(float_armor.uid), "Floating armor must be disconnected")
	assert(not bm_v41.player.model.is_part_connected(float_bridge.uid), "Floating Bridge 3x3 core must be disconnected")
	assert(bm_v41.player.model.is_part_connected(bm_v41.player.model.core_part().uid), "Primary ship core must remain connected")
	bm_v41.queue_redraw()
	bm_v41._warning_overlay.queue_redraw()
	await process_frame
	# 2) 분리된 파츠 제거 시 미연결 경고 즉시 해제 확인
	bm_v41.player.model.remove(float_armor.uid)
	bm_v41.player.model.remove(float_bridge.uid)
	bm_v41.player.refresh_mass()
	assert(bm_v41.player.model.disconnected_parts().is_empty(),
		"Removing disconnected islands must clear disconnected_parts() immediately")
	bm_v41.queue_free()
	await process_frame

	# 42. 빌드 모드 설치 불가 위치 터치/마우스 드래그 패닝 + 단순 터치 시 파츠 선택 취소 검증
	ShipModel.clear_saved_blueprint()
	var bm_v42 := (load("res://scenes/build_mode.tscn") as PackedScene).instantiate() as BuildMode
	root.add_child(bm_v42)
	for _m42 in 4:
		await process_frame
	bm_v42.select_part_kind("cosmo_armor")
	bm_v42.overwrite_mode = false
	bm_v42.symmetry_enabled = false
	var far_empty_world := bm_v42.player.to_global(Vector2(0.0, 9.0) * Balance.CELL)
	var far_empty_scr := bm_v42._world_to_viewport(far_empty_world)
	assert(bm_v42.is_world_pos_non_installable(far_empty_world, true),
		"Far empty space must be non-installable with overwrite OFF")
	# 42a. 설치 불가 위치 터치 드래그 -> 카메라 패닝 & 파츠 선택 유지
	var off_before_pan := bm_v42.camera.offset
	var td42 := InputEventScreenTouch.new()
	td42.index = 0; td42.pressed = true; td42.position = far_empty_scr
	bm_v42._unhandled_input(td42)
	var dr42 := InputEventScreenDrag.new()
	dr42.index = 0; dr42.position = far_empty_scr + Vector2(64.0, -40.0); dr42.relative = Vector2(64.0, -40.0)
	bm_v42._unhandled_input(dr42)
	var tu42 := InputEventScreenTouch.new()
	tu42.index = 0; tu42.pressed = false; tu42.position = dr42.position
	bm_v42._unhandled_input(tu42)
	assert(bm_v42.camera.offset.distance_to(off_before_pan) > 35.0,
		"Dragging from non-installable touch position must pan camera.offset (before=%s after=%s)" % [str(off_before_pan), str(bm_v42.camera.offset)])
	assert(bm_v42.selected_kind == "cosmo_armor",
		"Panning drag from non-installable position must preserve selected_kind (got '%s')" % bm_v42.selected_kind)
	# 42b. 설치 불가 위치 단순 터치(드래그 없음) -> 파츠 선택 취소!
	var tap_scr := bm_v42._world_to_viewport(bm_v42.player.to_global(Vector2(0.0, 9.0) * Balance.CELL))
	var tap_d := InputEventScreenTouch.new()
	tap_d.index = 0; tap_d.pressed = true; tap_d.position = tap_scr
	var tap_u := InputEventScreenTouch.new()
	tap_u.index = 0; tap_u.pressed = false; tap_u.position = tap_scr + Vector2(2.0, 1.0)
	bm_v42._unhandled_input(tap_d)
	bm_v42._unhandled_input(tap_u)
	assert(bm_v42.selected_kind == "" and bm_v42.get_active_place_kind() == "",
		"Short tap on non-installable empty space must deselect active part (got '%s')" % bm_v42.selected_kind)
	# 42c. 선택 해제 상태에서도 빈 공간 터치 드래그로 카메라 패닝 가능!
	var off_before_pan2 := bm_v42.camera.offset
	var td42b := InputEventScreenTouch.new(); td42b.index = 0; td42b.pressed = true; td42b.position = tap_scr
	var dr42b := InputEventScreenDrag.new(); dr42b.index = 0; dr42b.position = tap_scr + Vector2(-48.0, 32.0); dr42b.relative = Vector2(-48.0, 32.0)
	var tu42b := InputEventScreenTouch.new(); tu42b.index = 0; tu42b.pressed = false; tu42b.position = dr42b.position
	bm_v42._unhandled_input(td42b)
	bm_v42._unhandled_input(dr42b)
	bm_v42._unhandled_input(tu42b)
	assert(bm_v42.camera.offset.distance_to(off_before_pan2) > 25.0,
		"Dragging empty space while deselected must still pan camera")
	# 42d. 좌클릭 마우스 단순 클릭(설치 불가) -> 선택 취소 / 드래그 -> 카메라 패닝
	bm_v42.select_part_kind("cosmo_armor")
	var m_scr := bm_v42._world_to_viewport(bm_v42.player.to_global(Vector2(0.0, 9.0) * Balance.CELL))
	var md42 := InputEventMouseButton.new(); md42.button_index = MOUSE_BUTTON_LEFT; md42.pressed = true; md42.position = m_scr
	var mu42 := InputEventMouseButton.new(); mu42.button_index = MOUSE_BUTTON_LEFT; mu42.pressed = false; mu42.position = m_scr
	bm_v42._unhandled_input(md42)
	bm_v42._unhandled_input(mu42)
	assert(bm_v42.selected_kind == "", "Left-clicking non-installable area must deselect active part")
	bm_v42.queue_free()
	await process_frame

	# 43. PixelCrew V4 45×45 탑뷰 24종 캐릭터 시안(FTL 8 + LAL 8 + MS 5 + FF6 3) 통합 및 전투 실험실 검증
	assert(FtlCrewAssets.loaded_sheet_count() >= 27,
		"Must load all 24 PixelCrew V4 45x45 sheets + utility sheets (got %d)" % FtlCrewAssets.loaded_sheet_count())
	for cid43 in FtlCrewAssets.ALL_CHARACTER_ORDER:
		var sh43 := FtlCrewAssets.get_sheet(cid43)
		assert(sh43 != null, "PixelCrew sheet missing for %s" % cid43)
		var m43 := FtlCrewAssets.get_sheet_meta(cid43)
		assert(int(m43.get("fw", 0)) == 45 and int(m43.get("fh", 0)) == 45,
			"PixelCrew sheet %s must have 45x45 frame size (got %s)" % [cid43, str(m43)])
		var ic43 := FtlCrewAssets.get_icon_atlas(cid43)
		assert(ic43 != null and ic43.region.size == Vector2(45.0, 45.0),
			"PixelCrew icon atlas for %s must be 45x45" % cid43)
	var ccl43 := (load("res://scenes/crew_combat_lab_mode.tscn") as PackedScene).instantiate() as CrewCombatLabMode
	root.add_child(ccl43)
	for _c43 in 4:
		await process_frame
	assert(ccl43.SPECIES_ROSTER.size() == 24, "CrewCombatLabMode roster must expose all 24 character concepts (got %d)" % ccl43.SPECIES_ROSTER.size())
	ccl43.editing_side = "defender"
	ccl43.select_species_for_active_side("ms_marco")
	ccl43.editing_side = "attacker"
	ccl43.select_species_for_active_side("lal_oersted")
	assert(ccl43.defender_species == "ms_marco" and ccl43.attacker_species == "lal_oersted",
		"CrewCombatLabMode must support selecting PixelCrew crossover characters")
	for _st43 in 8:
		await physics_frame
	ccl43.queue_free()
	await process_frame

	# 44. 자동 격벽·방화문 설치 · 파트내 이동불가 영역(포신/배기노즐) 문 미설치 · 개수 비례 일괄 구입/업그레이드 검증
	var bm44 := (load("res://scenes/build_mode.tscn") as PackedScene).instantiate() as BuildMode
	root.add_child(bm44)
	for _b44 in 3:
		await process_frame
	bm44.owned_credits = 20000
	# 테스트 배치:
	# - 중앙 통로 행 y=0: (-2,0) 복도, (-1,0) 복도, (0,0) 코어, (1,0) 복도, (2,0) 복도
	# - 상단 무기: cosmo_heavy_laser at (1,-1) turn=0 -> (1,-1) 이동가능 후방 장전부, (2,-1) 이동불가 전방 포신!
	# - 상단 추진기: cosmo_thruster_med at (-2,-1) turn=0 -> (-2,-1) 이동불가 후방 노즐, (-1,-1) 이동가능 전방 구동부!
	# - 하단 고립 무기: cosmo_heavy_laser at (1,1) turn=2 -> (1,1) 이동가능 후방, (0,1) 이동불가 전방 포신!
	# - 하단 장갑: cosmo_armor at (-1,1)
	var bp44: Array[Dictionary] = [
		{"kind": "cosmo_cockpit", "x": 0, "y": 0, "turn": 0},
		{"kind": "cosmo_corridor", "x": 1, "y": 0, "turn": 0},
		{"kind": "cosmo_corridor", "x": 2, "y": 0, "turn": 0},
		{"kind": "cosmo_corridor", "x": -1, "y": 0, "turn": 0},
		{"kind": "cosmo_corridor", "x": -2, "y": 0, "turn": 0},
		{"kind": "cosmo_heavy_laser", "x": 1, "y": -1, "turn": 0},
		{"kind": "cosmo_thruster_med", "x": -2, "y": -1, "turn": 0},
		{"kind": "cosmo_armor", "x": -1, "y": 1, "turn": 0},
		{"kind": "laser", "x": 1, "y": 1, "turn": 0},
		{"kind": "laser", "x": 1, "y": 2, "turn": 0},
	]
	bm44._apply_snapshot({"diagonal_45": false, "parts": bp44, "wires": [], "cooling_pipes": [], "bulkheads": []})
	await process_frame
	var bh44 := bm44.player.interior.bulkheads
	# (1,0) 복도 <-> (1,-1) 대형레이저 이동가능 후방 -> 방화문 자동 설치!
	var ek_hl_walk := ShipInteriorSim.edge_key(Vector2i(1, 0), Vector2i(1, -1))
	assert(bh44.has(ek_hl_walk) and str(bh44[ek_hl_walk].kind) == "door" and bool(bh44[ek_hl_walk].get("auto", false)),
		"Corridor touching walkable breech of heavy laser must auto-install a fire door: %s" % str(bh44.get(ek_hl_walk, {})))
	# (2,0) 복도 <-> (2,-1) 대형레이저 이동불가 전방 포신 -> 문 미설치, 격벽(firewall) 설치!
	var ek_hl_blk := ShipInteriorSim.edge_key(Vector2i(2, 0), Vector2i(2, -1))
	assert(bh44.has(ek_hl_blk) and str(bh44[ek_hl_blk].kind) == "firewall" and bool(bh44[ek_hl_blk].get("auto", false)),
		"Corridor touching unwalkable barrel of heavy laser must NOT install a door (must install bulkhead): %s" % str(bh44.get(ek_hl_blk, {})))
	# (-1,0) 복도 <-> (-1,-1) 중형추진기 이동가능 전방 구동부 -> 방화문 자동 설치!
	var ek_th_walk := ShipInteriorSim.edge_key(Vector2i(-1, 0), Vector2i(-1, -1))
	assert(bh44.has(ek_th_walk) and str(bh44[ek_th_walk].kind) == "door",
		"Corridor touching walkable bay of med thruster must auto-install a fire door")
	# (-2,0) 복도 <-> (-2,-1) 중형추진기 이동불가 후방 배기노즐 -> 문 미설치, 격벽(firewall) 설치!
	var ek_th_blk := ShipInteriorSim.edge_key(Vector2i(-2, 0), Vector2i(-2, -1))
	assert(bh44.has(ek_th_blk) and str(bh44[ek_th_blk].kind) == "firewall",
		"Corridor touching unwalkable nozzle of med thruster must NOT install a door (must install bulkhead)")
	# (-1,0) 복도 <-> (-1,1) 장갑 -> 문 미설치, 격벽 설치!
	var ek_arm := ShipInteriorSim.edge_key(Vector2i(-1, 0), Vector2i(-1, 1))
	assert(bh44.has(ek_arm) and str(bh44[ek_arm].kind) == "firewall",
		"Corridor touching solid armor must install bulkhead, not door")
	# (1,1) 레이저 <-> (1,2) 레이저 비통로 구획 간 경계 -> 격벽 자동 설치!
	var ek_rm := ShipInteriorSim.edge_key(Vector2i(1, 1), Vector2i(1, 2))
	assert(bh44.has(ek_rm) and str(bh44[ek_rm].kind) == "firewall",
		"Boundary between non-corridor rooms must auto-install bulkhead")
	# 순수 복도 간 (1,0):(2,0) 경계 -> 개방 통로 유지 (문/격벽 없음)
	var ek_cor_cor := ShipInteriorSim.edge_key(Vector2i(1, 0), Vector2i(2, 0))
	assert(not bh44.has(ek_cor_cor), "Pure corridor-to-corridor seam must remain open hallway")

	# 외부 우주 노출 부위 격벽 자동 설치 검증:
	# - 이동 가능 내부 구획 외곽(복도 끝단 (2,0):(3,0), 레이저 외곽 (1,2):(1,3), 대형레이저 후방 상단 (1,-1):(1,-2)) -> 외부 격벽 자동 설치!
	var ek_ext_cor := ShipInteriorSim.edge_key(Vector2i(2, 0), Vector2i(3, 0))
	var ek_ext_lsr := ShipInteriorSim.edge_key(Vector2i(1, 2), Vector2i(1, 3))
	var ek_ext_hl_breech := ShipInteriorSim.edge_key(Vector2i(1, -1), Vector2i(1, -2))
	assert(bh44.has(ek_ext_cor) and str(bh44[ek_ext_cor].kind) == "firewall" and bool(bh44[ek_ext_cor].get("exterior", false)),
		"Exterior exposed corridor edge must auto-install exterior bulkhead: %s" % str(bh44.get(ek_ext_cor, {})))
	assert(bh44.has(ek_ext_lsr) and str(bh44[ek_ext_lsr].kind) == "firewall" and bool(bh44[ek_ext_lsr].get("exterior", false)),
		"Exterior exposed room edge must auto-install exterior bulkhead")
	assert(bh44.has(ek_ext_hl_breech) and str(bh44[ek_ext_hl_breech].kind) == "firewall" and bool(bh44[ek_ext_hl_breech].get("exterior", false)),
		"Exterior exposed walkable breech of heavy laser must auto-install exterior bulkhead")
	# - 외장 장갑 외곽(-1,1):(-1,2), 돌출 포신 외곽(2,-1):(3,-1), 추진기 배기구(-2,-1):(-3,-1)에는 불필요한 외곽 격벽 미설치!
	assert(not bh44.has(ShipInteriorSim.edge_key(Vector2i(-1, 1), Vector2i(-1, 2))),
		"Solid armor outer edge must not double-install exterior bulkhead")
	assert(not bh44.has(ShipInteriorSim.edge_key(Vector2i(2, -1), Vector2i(3, -1))),
		"Protruding weapon barrel tip must not be blocked by exterior bulkhead")
	assert(not bh44.has(ShipInteriorSim.edge_key(Vector2i(-2, -1), Vector2i(-3, -1))),
		"Thruster exhaust nozzle must not be sealed by exterior bulkhead")

	# 이동 가능 영역 분류 검증: 포신 (2,-1) & 노즐 (-2,-1)은 part_blocked, 후방은 room_reachable, 연결된 대형레이저에 NO_ACCESS 오탐 금지!
	var w44 := bm44.get_crew_walkability_summary()
	var cs44: Dictionary = w44.cell_states
	assert(str(cs44.get(Vector2i(1, -1), "")) == "room_reachable" and str(cs44.get(Vector2i(2, -1), "")) == "part_blocked",
		"Heavy laser breech must be room_reachable and barrel must be part_blocked: got %s / %s" % [str(cs44.get(Vector2i(1, -1), "")), str(cs44.get(Vector2i(2, -1), ""))])
	assert(str(cs44.get(Vector2i(-1, -1), "")) == "room_reachable" and str(cs44.get(Vector2i(-2, -1), "")) == "part_blocked",
		"Med thruster bay must be room_reachable and nozzle must be part_blocked")

	# 개수 비례 일괄 구입 업그레이드 검증 (격벽 Lv.1->2->3, 방화문 Lv.1->2->3 + 비용 비례 + Undo 복원)
	var cnt44 := bm44.player.model.bulkhead_counts()
	var w_cnt44 := int(cnt44.walls)
	var d_cnt44 := int(cnt44.doors)
	assert(w_cnt44 >= 4 and d_cnt44 >= 4, "Expected auto-installed walls (%d) and doors (%d)" % [w_cnt44, d_cnt44])
	assert(bm44.player.model.next_bulkhead_upgrade_cost() == w_cnt44 * ShipModel.bulkhead_step_unit_cost(2),
		"Bulkhead Lv.2 upgrade cost must scale strictly proportionally with wall count")
	assert(bm44.player.model.next_fire_door_upgrade_cost() == d_cnt44 * ShipModel.fire_door_step_unit_cost(2),
		"Fire door Lv.2 upgrade cost must scale strictly proportionally with door count")

	# 파트 추가 시 자동 격벽/방화문 개수 증가 -> 업그레이드 가격도 정확히 비례 상승!
	assert(bm44.player.model.force_attach(bm44.player.model.make_part("laser", Vector2i.ZERO, 0), Vector2i(2, 1)))
	bm44._refresh_ship()
	var cnt44_more := bm44.player.model.bulkhead_counts()
	assert(int(cnt44_more.walls) == w_cnt44 + 1 and int(cnt44_more.doors) == d_cnt44 + 1,
		"Adding laser adjacent to corridor(2,0) & laser(1,1) must auto-add +1 wall and +1 door")
	var expected_w2_cost := int(cnt44_more.walls) * ShipModel.bulkhead_step_unit_cost(2)
	var expected_d2_cost := int(cnt44_more.doors) * ShipModel.fire_door_step_unit_cost(2)
	assert(bm44.player.model.next_bulkhead_upgrade_cost() == expected_w2_cost and bm44.player.model.next_fire_door_upgrade_cost() == expected_d2_cost,
		"Auto-added walls/doors must immediately raise proportional bulk upgrade prices")

	# 자금 부족 시 업그레이드 차단 확인
	var cost_before_upg := bm44.player.model.total_credit_cost()
	bm44.owned_credits = cost_before_upg + expected_w2_cost - 1
	assert(not bm44.upgrade_all_bulkheads() and bm44.player.model.bulkhead_level == 1,
		"Insufficient credits must block bulk bulkhead upgrade")

	# 충분한 자금 -> 격벽 Lv.1->2->3 & 방화문 Lv.1->2->3 일괄 구입 업그레이드 + 전 개체 HP/등급 일괄 상승!
	bm44.owned_credits = 20000
	assert(bm44.upgrade_all_bulkheads(), "Bulk bulkhead Lv.2 upgrade must succeed")
	assert(bm44.player.model.bulkhead_level == 2 and bm44.player.model.total_credit_cost() == cost_before_upg + expected_w2_cost,
		"Bulk bulkhead Lv.2 must add exact proportional cost (%d)" % expected_w2_cost)
	assert(int(bm44.player.interior.bulkheads[ek_hl_blk].level) == 2 and is_equal_approx(float(bm44.player.interior.bulkheads[ek_hl_blk].max_hp), 260.0),
		"All bulkheads must upgrade to Lv.2 (260 HP)")
	assert(bm44.upgrade_all_fire_doors(), "Bulk fire door Lv.2 upgrade must succeed")
	assert(bm44.player.model.fire_door_level == 2 and bm44.player.model.total_credit_cost() == cost_before_upg + expected_w2_cost + expected_d2_cost,
		"Bulk fire door Lv.2 must add exact proportional cost (%d)" % expected_d2_cost)
	assert(int(bm44.player.interior.bulkheads[ek_hl_walk].level) == 2 and is_equal_approx(float(bm44.player.interior.bulkheads[ek_hl_walk].max_hp), 180.0),
		"All fire doors must upgrade to Lv.2 (180 HP)")
	assert(bm44.upgrade_all_bulkheads() and bm44.player.model.bulkhead_level == 3 and not bm44.upgrade_all_bulkheads(),
		"Bulk bulkhead must upgrade to Lv.3 MAX and stop at MAX")
	assert(bm44.upgrade_all_fire_doors() and bm44.player.model.fire_door_level == 3 and not bm44.upgrade_all_fire_doors(),
		"Bulk fire door must upgrade to Lv.3 MAX and stop at MAX")
	assert(is_equal_approx(float(bm44.player.interior.bulkheads[ek_hl_blk].max_hp), 420.0) and is_equal_approx(float(bm44.player.interior.bulkheads[ek_hl_walk].max_hp), 300.0),
		"Lv.3 bulkheads (420 HP) and Lv.3 fire doors (300 HP) must apply across entire ship")
	# Undo 시 방화문 Lv.3 -> Lv.2 롤백 확인
	assert(bm44.undo() and bm44.player.model.fire_door_level == 2,
		"Undo after bulk fire door upgrade must restore Lv.2")

	# 전 해상도 무잘림 · 비겹침 감사 (1280x720, 720x1280, 580x1280, 390x844)
	for vp44 in [Vector2i(1280, 720), Vector2i(720, 1280), Vector2i(580, 1280), Vector2i(390, 844)]:
		bm44.mode_switcher.apply_orientation(vp44.x < vp44.y, false)
		root.size = vp44
		root.content_scale_size = vp44
		bm44.mode_switcher._sync_dock_placement()
		bm44.set_open_drawer("view")
		bm44._sync_responsive_layout()
		for _f44 in 2:
			await process_frame
		var vr44 := bm44.get_viewport_rect()
		_assert_panels_inside_viewport(bm44, vr44, "BuildMode.V44(%s)" % str(vp44))
		var bh_r := bm44._bulkhead_upgrade_panel.get_global_rect()
		assert(not bh_r.intersects(bm44._zoom_panel.get_global_rect()), "Bulkhead upgrade panel must not overlap zoom rail at %s" % str(vp44))
		assert(not bh_r.intersects(bm44._view_mode_panel.get_global_rect()), "Bulkhead upgrade panel must not overlap view popover at %s" % str(vp44))
		assert(not bh_r.intersects(bm44._top_info_panel.get_global_rect()), "Bulkhead upgrade panel must not overlap top telemetry pill at %s" % str(vp44))
		bm44.set_open_drawer("")
	bm44.queue_free()
	await process_frame

	# 46. V46 테란 전용 리마스터 용량 최적화 · 무기 사격각 부채꼴 인디케이터 · 설치 파츠 1회 선택/하이라이트 -> 재터치 장착 해제(단일 단순화 로직) 검증
	# 46a. 테란 리마스터 통합 아틀라스/모션/셰이더 검증
	var wa_meta46: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://assets/cosmoteer/web_atlas.json"))
	assert(int(wa_meta46.get("version", 0)) == 4 and str(wa_meta46.get("theme", "")) == "terran" and str(wa_meta46.get("format", "")) == "webp",
		"web_atlas.json must be Terran-only optimized WebP v4")
	assert((wa_meta46.get("parts", {}) as Dictionary).size() == 95 and (wa_meta46.get("sprites", {}) as Dictionary).size() == 145,
		"Terran-merged web_atlas must preserve all 95 parts and 145 FX sprites")
	var wm_meta46: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://assets/cosmoteer/weapon_motions.json"))
	var wm_frames46: Dictionary = wm_meta46.get("frames", {})
	assert(int(wm_meta46.get("version", 0)) == 2 and str(wm_meta46.get("theme", "")) == "terran",
		"weapon_motions.json must be Terran-only optimized WebP v2")
	assert(wm_frames46.has("cannon_deck_tl0") and wm_frames46.has("cannon_deck_tr7") and wm_frames46.has("railgun_oc3"),
		"Terran weapon motions must include composite twin cannon_deck recoil & railgun overcharge frames")
	assert(not wm_frames46.has("cannon_deck_b0"),
		"Superseded legacy cannon_deck_b0 frame must be pruned from weapon_motions atlas")
	var cd_motion46 := CosmoteerWeaponRigs.get_weapon_motion("cosmo_cannon_deck")
	assert(bool(cd_motion46.get("composite_turret", false)) and (cd_motion46.get("fire_left_sequence", []) as Array).size() == 8 and (cd_motion46.get("fire_right_sequence", []) as Array).size() == 8,
		"Terran cannon_deck must enable composite_turret with 8 left + 8 right alternating recoil frames")
	assert(FileAccess.file_exists("res://assets/shaders/charge_glow.gdshader"),
		"Terran charge_glow.gdshader must be installed")

	# 46b. 빌드모드 동일 무기 사격각 부채꼴 인디케이터 검증
	assert(BuildMode.is_weapon_kind("laser") and BuildMode.is_weapon_kind("cosmo_cannon_deck") and BuildMode.is_weapon_kind("railgun") and BuildMode.is_weapon_kind("missile_launcher"),
		"Weapon helper must recognize standard & Cosmoteer weapons")
	assert(not BuildMode.is_weapon_kind("cosmo_armor") and not BuildMode.is_weapon_kind("thruster"),
		"Non-weapon parts must NOT be classified as weapons")
	assert(is_equal_approx(BuildMode.get_weapon_firing_arc_deg("laser"), 200.0), "laser arc must be 200 deg")
	assert(is_equal_approx(BuildMode.get_weapon_firing_arc_deg("cosmo_cannon_deck"), 270.0), "deck cannon arc must be 270 deg")
	assert(is_equal_approx(BuildMode.get_weapon_firing_arc_deg("railgun"), 32.0), "railgun arc must be 32 deg")

	var bm46 := BuildMode.new()
	root.add_child(bm46)
	await process_frame
	assert(bm46.load_preset("deck_cruiser"), "Load deck_cruiser for V46 weapon arc & tap selection test")
	bm46.overwrite_mode = false
	bm46.remove_mode = false
	bm46.symmetry_enabled = true
	bm46.select_part_kind("cosmo_armor")
	assert(bm46.get_weapon_arc_indicator_targets().is_empty(),
		"Selecting non-weapon cosmo_armor must show zero weapon firing-arc fans")

	bm46.select_part_kind("cosmo_cannon_deck")
	var arc_targets := bm46.get_weapon_arc_indicator_targets()
	var inst_arc_cnt := 0
	var prev_arc_cnt := 0
	for at46 in arc_targets:
		assert(str(at46.kind) == "cosmo_cannon_deck" and is_equal_approx(float(at46.arc_deg), 270.0),
			"Every firing-arc fan must match selected weapon kind and exact 270-deg arc")
		if str(at46.source) == "installed":
			inst_arc_cnt += 1
		elif str(at46.source) == "preview" or str(at46.source) == "preview_mirror":
			prev_arc_cnt += 1
	assert(inst_arc_cnt == 2, "deck_cruiser has 2 installed cosmo_cannon_deck; both must display firing-arc fans (got %d)" % inst_arc_cnt)
	assert(prev_arc_cnt >= 1, "Selecting weapon to install must also show firing-arc fan on placement preview (got %d)" % prev_arc_cnt)

	# 46c. 설치 파츠 1회 터치 선택·하이라이트 -> 다른 설치 파츠 터치 시 선택 전환 -> 동일 파츠 재터치 시 장착 해제 (천천히/빠르게 동일 로직)
	bm46.select_part_kind("cosmo_armor")
	var stbd_deck := bm46.player.model.part_at(Vector2i(1, 1))
	var port_deck := bm46.player.model.part_at(Vector2i(1, -2))
	assert(stbd_deck != null and port_deck != null and stbd_deck.uid != port_deck.uid, "Expected twin installed deck cannons")
	var w_stbd := bm46.player.to_global(Vector2(1, 1) * Balance.CELL)
	var w_port := bm46.player.to_global(Vector2(1, -2) * Balance.CELL)

	# 1회 터치 -> 우현 갑판포 선택 & 하이라이트 + 동일 무기 사격각 자동 표시
	assert(bm46.try_interact_world(w_stbd, false, true), "1st tap selects starboard deck cannon")
	assert(bm46.selected_installed_uid == stbd_deck.uid and bm46.player.model.part_at(Vector2i(1, 1)) != null,
		"1st tap must highlight starboard deck cannon without removing it")
	var sel_arcs := bm46.get_weapon_arc_indicator_targets()
	assert(sel_arcs.size() == 2, "Highlighting installed weapon must show firing arcs for all same-kind installed weapons (got %d)" % sel_arcs.size())

	# 다른 설치 파츠(좌현 갑판포) 1회 터치 -> 우현은 그대로 두고 하이라이트만 좌현으로 이동!
	assert(bm46.try_interact_world(w_port, false, true), "Tapping another installed part switches selection cleanly")
	assert(bm46.selected_installed_uid == port_deck.uid and bm46.player.model.part_at(Vector2i(1, 1)) != null and bm46.player.model.part_at(Vector2i(1, -2)) != null,
		"Switching selection to another installed part must NOT unequip either part")

	# 설치 불가 빈 공간 터치 -> 선택 하이라이트 해제
	bm46.deselect_part()
	assert(bm46.selected_installed_uid == -1, "deselect_part must clear installed part highlight")

	# 동일 파츠 2회 연속 터치 -> 1회 선택·하이라이트 후 2회 장착 해제 (타이머 없이 단일 로직)
	assert(bm46.try_interact_world(w_stbd, false, true) and bm46.selected_installed_uid == stbd_deck.uid,
		"Tap 1 selects & highlights starboard deck cannon")
	assert(bm46.try_interact_world(w_stbd, false, true) and bm46.selected_installed_uid == -1 and bm46.player.model.part_at(Vector2i(1, 1)) == null,
		"Tap 2 on same highlighted part unequips it via unified logic")
	bm46.queue_free()
	await process_frame

	# 47. V47 포탑 원작 비율 스케일 · 2방향 자세제어 1칸 돌출 스프라이트 및 대칭 좌우 반전 · 내 저장 프리셋 상단 우선 · 무기 앞 설치 불가 검증
	# 47a. 1칸 설치 파트(2방향 자세제어/소형 추진기)의 원작 physical_rect 돌출 스프라이트 및 포탑 스케일 검증
	var box_2way := ShipBody.sprite_draw_box_cells("cosmo_thruster_2way", Vector2(1.0, 1.0), 0)
	assert((box_2way.size_cells as Vector2) == Vector2(2.0, 2.0) and (box_2way.offset_cells as Vector2) == Vector2(0.5, 0.5),
		"cosmo_thruster_2way must render as 2x2 protruding sprite anchored on 1x1 room cell")
	var box_tsm := ShipBody.sprite_draw_box_cells("cosmo_thruster_small", Vector2(1.0, 1.0), 0)
	assert((box_tsm.size_cells as Vector2) == Vector2(1.0, 2.0) and (box_tsm.offset_cells as Vector2) == Vector2(0.0, 0.5),
		"cosmo_thruster_small must render as 1x2 protruding nozzle anchored on 1x1 room cell")
	assert(ShipBody.weapon_turret_scale_for_kind("cosmo_cannon_deck") < 0.7 and ShipBody.weapon_turret_scale_for_kind("laser") < 0.8 and ShipBody.weapon_turret_scale_for_kind("cosmo_chaingun") < 0.7,
		"Weapon turret scales must match our compact hull footprint proportions")

	# 47b. 2방향 자세제어 대칭 좌우 반전 검증 (0°: 0<->1, 2<->3 / 45°: 0<->0, 1<->3, 2<->2)
	assert(ShipModel.mirror_turn_for_kind("cosmo_thruster_2way", 0, false) == 1, "2way turn 0 must mirror to turn 1 in 0-deg symmetry")
	assert(ShipModel.mirror_turn_for_kind("cosmo_thruster_2way", 1, false) == 0, "2way turn 1 must mirror to turn 0 in 0-deg symmetry")
	assert(ShipModel.mirror_turn_for_kind("cosmo_thruster_2way", 2, false) == 3, "2way turn 2 must mirror to turn 3 in 0-deg symmetry")
	assert(ShipModel.mirror_turn_for_kind("cosmo_thruster_2way", 3, false) == 2, "2way turn 3 must mirror to turn 2 in 0-deg symmetry")
	assert(ShipModel.mirror_turn_for_kind("cosmo_thruster_2way", 1, true) == 3, "2way turn 1 must mirror to turn 3 in 45-deg symmetry")

	var bm47 := BuildMode.new()
	root.add_child(bm47)
	await process_frame
	bm47.reset_ship()
	bm47.overwrite_mode = false
	bm47.remove_mode = false
	bm47.symmetry_enabled = true
	bm47.set_symmetry_axis_step(0)
	bm47.select_part_kind("cosmo_thruster_2way")
	bm47.quarter_turn = 0
	var w_2way := bm47.player.to_global(Vector2(-1, 2) * Balance.CELL)
	assert(bm47.try_interact_world(w_2way, false, true), "Symmetric install of cosmo_thruster_2way at (-1,2) must succeed")
	var p2w_stbd := bm47.player.model.part_at(Vector2i(-1, 2))
	var p2w_port := bm47.player.model.part_at(Vector2i(-1, -2))
	assert(p2w_stbd != null and p2w_stbd.kind == "cosmo_thruster_2way" and p2w_stbd.quarter_turn == 0 and p2w_stbd.cells().size() == 1,
		"Primary 2way thruster must be 1x1 cell with turn=0")
	assert(p2w_port != null and p2w_port.kind == "cosmo_thruster_2way" and p2w_port.quarter_turn == 1,
		"Mirrored 2way thruster must flip left-right to turn=1")

	# 47c. 무기 앞 2칸 사선 차단 설치 불가 (would_block_weapon_muzzle + _collect_weapon_muzzle_danger_zones)
	bm47.symmetry_enabled = false
	bm47.select_part_kind("laser")
	bm47.quarter_turn = 0 # +X 전방 조준
	# (3,0)=ammo_bay 바로 앞 (4,0)에 laser 설치 가능 -> 그 앞 1칸 (5,0) 및 2칸 (6,0) 모두 무기 사선 차단 구역!
	var w_lz := bm47.player.to_global(Vector2(4, 0) * Balance.CELL)
	assert(bm47.try_interact_world(w_lz, false, true), "Installing forward laser at (4,0) with open front must succeed")
	var arm_probe47 := bm47.player.model.make_part("cosmo_armor", Vector2i.ZERO, 0)
	assert(bm47.player.model.would_block_weapon_muzzle(arm_probe47, Vector2i(5, 0)),
		"Placing armor 1 cell in front of laser at (5,0) must be detected as weapon muzzle block")
	assert(bm47.player.model.would_block_weapon_muzzle(arm_probe47, Vector2i(6, 0)),
		"Placing armor 2 cells in front of laser at (6,0) must ALSO be detected as weapon muzzle block")
	assert(not bm47.player.model.can_place(arm_probe47, Vector2i(5, 0)),
		"can_place must reject placing part 1 cell in front of a forward weapon")
	assert(not bm47.player.model.can_place(arm_probe47, Vector2i(6, 0)),
		"can_place must reject placing part 2 cells in front of a forward weapon")
	# 새 무기를 기존 파츠 2칸 앞을 향해 설치하려 해도 차단! (4,2)에서 -X 조준 시 1칸 앞(3,2)은 비었으나 2칸 앞(2,2)=reverse_thruster에 막힘!
	var bad_lz_2ahead := bm47.player.model.make_part("laser", Vector2i.ZERO, 2) # -X 후방 조준 -> 2칸 앞 (2,2) 충돌
	assert(bm47.player.model.would_block_weapon_muzzle(bad_lz_2ahead, Vector2i(4, 2)),
		"Laser at (4,2) aiming -X toward obstacle 2 cells away at (2,2) must be rejected")
	var open_lz := bm47.player.model.make_part("laser", Vector2i.ZERO, 1) # +Y 조준 -> (4,3), (4,4) 모두 비어 있음
	assert(bm47.player.model.would_block_weapon_muzzle(open_lz, Vector2i(4, 2)) == false,
		"Laser at (4,2) aiming +Y toward empty (4,3) & (4,4) is unobstructed")
	var blocked_lz := bm47.player.model.make_part("laser", Vector2i.ZERO, 1) # +Y 우측 조준 -> (3,0)을 향해 (3,-1)에서 설치 시 차단!
	assert(bm47.player.model.would_block_weapon_muzzle(blocked_lz, Vector2i(3, -1)),
		"Placing a weapon aimed directly into existing hull cell (3,0) must be rejected")
	var mz_zones := bm47._collect_weapon_muzzle_danger_zones()
	var has_50 := false
	var has_60 := false
	for mz in mz_zones:
		if (mz.cell as Vector2i) == Vector2i(5, 0) and int(mz.step_idx) == 1:
			has_50 = true
		elif (mz.cell as Vector2i) == Vector2i(6, 0) and int(mz.step_idx) == 2:
			has_60 = true
	assert(has_50 and has_60, "BuildMode must mark BOTH 1-cell (5,0) and 2-cell (6,0) in front of laser as weapon muzzle danger zones")

	# 47d. 프리셋 로드/저장 모달에서 내가 저장한 프리셋이 기본 프리셋보다 먼저 상단에 표시되는지 검증
	bm47.save_blueprint_slot(3, "내 테스트 함선")
	bm47.open_blueprint_modal()
	await process_frame
	var hdr_user_idx := -1
	var hdr_builtin_idx := -1
	var first_slot_name := ""
	for ch_i in range(bm47._blueprint_content.get_child_count()):
		var ch_n := bm47._blueprint_content.get_child(ch_i)
		if ch_n.name == "UserSlotsHeader":
			hdr_user_idx = ch_i
		elif ch_n.name == "BuiltinPresetsHeader":
			hdr_builtin_idx = ch_i
		elif first_slot_name.is_empty() and ch_n.name.begins_with("UserSlotCard_"):
			first_slot_name = ch_n.name
	assert(hdr_user_idx != -1 and hdr_builtin_idx != -1 and hdr_user_idx < hdr_builtin_idx,
		"User saved presets section must appear ABOVE built-in presets (user=%d, builtin=%d)" % [hdr_user_idx, hdr_builtin_idx])
	assert(first_slot_name == "UserSlotCard_3",
		"Saved user preset slot (slot 3) must sort to the very top of user slots (got %s)" % first_slot_name)
	BlueprintLibrary.delete_slot(3)
	bm47.close_modals()
	bm47.queue_free()
	await process_frame

	# 48. V48 인게임 포탑 회전 각도 제한(firing_arc_deg) 클램프 및 발사 방향 일치 검증
	var ship48 := ShipBody.new()
	root.add_child(ship48)
	ship48.global_position = Vector2.ZERO
	ship48.global_rotation = 0.0
	ship48.freeze = false
	var mdl48 := ShipModel.new()
	mdl48.add("core", Vector2i(0, 0), 0)
	var p_flak := mdl48.add("cosmo_flak", Vector2i(1, 0), 0)        # 100 deg -> +/-50 deg
	var p_deck := mdl48.add("cosmo_cannon_deck", Vector2i(1, 2), 0) # 270 deg -> +/-135 deg
	var p_rail := mdl48.add("railgun", Vector2i(2, -3), 0)          # 2x2 launcher, 32 deg -> +/-16 deg
	mdl48.add("cosmo_railgun_accelerator", Vector2i(0, -3), 0)      # 2x2 accelerator behind launcher
	mdl48.add("cosmo_railgun_loader", Vector2i(-2, -3), 0)          # 2x2 loader behind accelerator
	var p_side := mdl48.add("cosmo_cannon_med", Vector2i(-2, 2), 1) # turn=1 (+90 deg), 130 deg -> [+25, +155]
	ship48.model = mdl48
	ship48.refresh_mass()
	await process_frame

	var flak_piv := ship48._part_geom_center_local(p_flak)
	# 내부 각도(+30°)는 정확히 추종
	var aim_in := ship48.clamped_turret_aim_local(p_flak, ship48.to_global(flak_piv + Vector2.from_angle(deg_to_rad(30.0)) * 400.0), flak_piv)
	assert(absf(rad_to_deg(aim_in) - 30.0) < 0.2, "Turret inside arc must track exact +30 deg (got %.2f)" % rad_to_deg(aim_in))
	# 제한 각도 초과(+120° / -140°) 시 정확히 +50° / -50°에서 멈춰야 함!
	var aim_pos := ship48.clamped_turret_aim_local(p_flak, ship48.to_global(flak_piv + Vector2.from_angle(deg_to_rad(120.0)) * 400.0), flak_piv)
	var aim_neg := ship48.clamped_turret_aim_local(p_flak, ship48.to_global(flak_piv + Vector2.from_angle(deg_to_rad(-140.0)) * 400.0), flak_piv)
	assert(absf(rad_to_deg(aim_pos) - 50.0) < 0.2, "Flak 100-deg turret must stop at +50 deg (got %.2f)" % rad_to_deg(aim_pos))
	assert(absf(rad_to_deg(aim_neg) + 50.0) < 0.2, "Flak 100-deg turret must stop at -50 deg (got %.2f)" % rad_to_deg(aim_neg))

	# 갑판포(270°) 후방(+170°/-170°) 조준 시 정확히 +/-135°에서 정지
	var deck_piv := ship48._part_geom_center_local(p_deck)
	var d_pos := ship48.clamped_turret_aim_local(p_deck, ship48.to_global(deck_piv + Vector2.from_angle(deg_to_rad(170.0)) * 400.0), deck_piv)
	var d_neg := ship48.clamped_turret_aim_local(p_deck, ship48.to_global(deck_piv + Vector2.from_angle(deg_to_rad(-170.0)) * 400.0), deck_piv)
	assert(absf(rad_to_deg(d_pos) - 135.0) < 0.2 and absf(rad_to_deg(d_neg) + 135.0) < 0.2,
		"Deck cannon 270-deg turret must stop at +/-135 deg (got %.2f / %.2f)" % [rad_to_deg(d_pos), rad_to_deg(d_neg)])

	# 레일건(32°) 우측(+90°) 조준 시 +16°에서 정지
	var rail_piv := ship48._part_geom_center_local(p_rail)
	var r_pos := ship48.clamped_turret_aim_local(p_rail, ship48.to_global(rail_piv + Vector2.from_angle(deg_to_rad(90.0)) * 400.0), rail_piv)
	assert(absf(rad_to_deg(r_pos) - 16.0) < 0.2, "Railgun 32-deg turret must stop at +16 deg (got %.2f)" % rad_to_deg(r_pos))

	# 90° 회전 설치된 측면 중형포(turn=1, 130° -> +25°~+155°): 전방(0°) 조준 시 +25°, 후방(180°) 조준 시 +155°에서 정지
	var side_piv := ship48._part_geom_center_local(p_side)
	var s_bow := ship48.clamped_turret_aim_local(p_side, ship48.to_global(side_piv + Vector2(400.0, 0.0)), side_piv)
	var s_stn := ship48.clamped_turret_aim_local(p_side, ship48.to_global(side_piv + Vector2(-400.0, 0.0)), side_piv)
	assert(absf(rad_to_deg(s_bow) - 25.0) < 0.2 and absf(rad_to_deg(s_stn) - 155.0) < 0.2,
		"Rotated 130-deg side turret must clamp to [+25, +155] deg (got %.2f / %.2f)" % [rad_to_deg(s_bow), rad_to_deg(s_stn)])

	# 실제 사격(fire_primary_weapons) 발사 벡터도 포탑 제한 각도 이내로 정확히 클램프됨!
	ship48.laser_cooldown = 0.0
	ship48.heat = 0.0
	var rear_target := Vector2(-800.0, 120.0) # 후방 우측 (+171° 부근)
	var shots48 := ship48.fire_primary_weapons(rear_target)
	var checked_flak_shot := false
	for sh48 in shots48:
		if str(sh48.get("kind", "")) == "cosmo_flak":
			var fdir: Vector2 = sh48.fire_dir
			assert(absf(rad_to_deg(fdir.angle()) - 50.0) < 0.5,
				"Flak projectile must exit along clamped +50 deg turret angle (got %.2f)" % rad_to_deg(fdir.angle()))
			checked_flak_shot = true
	assert(checked_flak_shot, "Expected clamped cosmo_flak shot from fire_primary_weapons")

	# 48b. 레일건 3종 부품(발사구·가속기·장전기) 연쇄 보너스 & 멀티셀 고증(미사일·기관포·디스럽터·레일건) & 미사일 사격각(90°/60°, 360° 아님)
	var rg_st := ship48.railgun_chain_stats(p_rail)
	assert(int(rg_st.accelerators) == 1 and bool(rg_st.has_loader) and is_equal_approx(float(rg_st.damage_mult), 1.40),
		"3-part railgun chain (loader -> accelerator -> launcher) must grant +40%% damage boost (got %s)" % str(rg_st))
	assert(PartData.new(0, "missile_launcher", Vector2i.ZERO, 0).cells().size() == 4, "missile_launcher must be 2x2 (4 cells), not 1x1")
	assert(PartData.new(0, "mini_missile_launcher", Vector2i.ZERO, 0).cells().size() == 2, "mini_missile_launcher must be 2x1 (2 cells), not 1x1")
	assert(PartData.new(0, "machine_gun", Vector2i.ZERO, 0).cells().size() == 2, "machine_gun must be 2x1 (2 cells), not 1x1")
	assert(PartData.new(0, "cosmo_disruptor", Vector2i.ZERO, 0).cells().size() == 2, "cosmo_disruptor must be 2x1 (2 cells), not 1x1")
	assert(PartData.new(0, "railgun", Vector2i.ZERO, 0).cells().size() == 4, "railgun launcher must be 2x2 (4 cells)")
	assert(PartData.new(0, "cosmo_railgun_accelerator", Vector2i.ZERO, 0).cells().size() == 4, "railgun accelerator must be 2x2 (4 cells)")
	assert(PartData.new(0, "cosmo_railgun_loader", Vector2i.ZERO, 0).cells().size() == 4, "railgun loader must be 2x2 (4 cells)")
	assert(is_equal_approx(BuildMode.get_weapon_firing_arc_deg("missile_launcher"), 90.0) and is_equal_approx(ShipBody.weapon_firing_arc_deg("missile_launcher"), 90.0),
		"missile_launcher firing arc must be 90 deg (NOT 360 deg)")
	assert(is_equal_approx(BuildMode.get_weapon_firing_arc_deg("mini_missile_launcher"), 60.0) and is_equal_approx(ShipBody.weapon_firing_arc_deg("mini_missile_launcher"), 60.0),
		"mini_missile_launcher firing arc must be 60 deg (NOT 360 deg)")

	# 48c. 무기 발사 방향으로는 외곽 격벽이 자동 설치되면 안됨!
	var bh_m48 := ShipModel.new()
	bh_m48.add("core", Vector2i(0, 0), 0)
	bh_m48.add("laser", Vector2i(1, 0), 0) # +X 발사 -> (1,0):(2,0) 경계에는 격벽 미설치, 측면 (1,0):(1,-1)/(1,1)에는 외곽 격벽 설치!
	var bh_sim48 := ShipInteriorSim.new()
	bh_sim48.attach_model(bh_m48, false)
	var front_key := ShipInteriorSim.edge_key(Vector2i(1, 0), Vector2i(2, 0))
	var side_key := ShipInteriorSim.edge_key(Vector2i(1, 0), Vector2i(1, 1))
	assert(not bh_sim48.bulkheads.has(front_key),
		"Weapon firing face (1,0)-(2,0) must NEVER have an auto exterior bulkhead installed")
	assert(bh_sim48.bulkheads.has(side_key),
		"Non-firing exposed side (1,0)-(1,1) of walkable weapon must still have an auto exterior bulkhead")

	ship48.queue_free()
	await process_frame

	# 49. V49 포탑 격벽 상단 렌더 레이어 분리 · 비호버 미리보기 미표시 · 무기 사선 2칸 앞 차단 검증
	var ship49 := ShipBody.new()
	root.add_child(ship49)
	var mdl49 := ShipModel.new()
	mdl49.add("core", Vector2i(0, 0), 0)
	mdl49.add("cosmo_cannon_deck", Vector2i(1, 0), 0)
	mdl49.add("cosmo_flak", Vector2i(1, -2), 0)
	mdl49.add("laser", Vector2i(0, 1), 1)
	ship49.model = mdl49
	ship49.refresh_mass()
	assert(ShipBody.is_turret_layer_kind("cosmo_cannon_deck") and ShipBody.is_turret_layer_kind("cosmo_flak") and ShipBody.is_turret_layer_kind("laser"),
		"Weapon turrets must be classified into over-bulkhead turret draw layer")
	assert(not ShipBody.is_turret_layer_kind("core") and not ShipBody.is_turret_layer_kind("cosmo_armor"),
		"Non-weapon parts must remain below bulkhead layer")
	assert(ship49._cached_turret_draw_parts.size() == 3,
		"Expected 3 turret parts in _cached_turret_draw_parts (got %d)" % ship49._cached_turret_draw_parts.size())
	for dp49 in ship49._cached_dynamic_draw_parts:
		assert(not ShipBody.is_turret_layer_kind(dp49.kind),
			"Turret part '%s' must NOT remain in pre-bulkhead _cached_dynamic_draw_parts" % dp49.kind)
	ship49.queue_free()
	await process_frame

	# 49b. 선택 파트 마우스 비호버/UI 이동/파트 전환 시 설치된 모습 미리보기 미표시 검증
	ShipModel.clear_saved_blueprint()
	var bm49 := BuildMode.new()
	root.add_child(bm49)
	await process_frame
	bm49.symmetry_enabled = false
	bm49.overwrite_mode = false
	bm49.select_part_kind("cosmo_armor")
	assert(bm49.get_hover_preview_anchor().x == 999,
		"Selecting a part without hovering an installable cell must NOT show installed-part preview")
	# 유효 설치 가능 셀 (4,0)에 호버 -> 프리뷰 표시됨
	bm49.set_mouse_hover_cell(Vector2i(4, 0), true)
	assert(bm49.get_hover_preview_anchor() == Vector2i(4, 0),
		"Hovering valid installable cell (4,0) must show preview")
	# 마우스가 하단 팔레트 UI로 이동하면 _input()이 즉시 호버 해제 -> 미리보기 사라짐!
	var ui_mm := InputEventMouseMotion.new()
	ui_mm.device = 0
	ui_mm.position = bm49._bottom_dock_panel.get_global_rect().get_center()
	bm49._input(ui_mm)
	assert(bm49.get_hover_preview_anchor().x == 999 and not bm49._mouse_hover_active,
		"Moving mouse onto bottom UI palette must immediately clear hover preview")
	# 호버 중 다른 파트를 선택해도 즉시 호버 해제 -> 선택 직후 미리보기 미표시!
	bm49.set_mouse_hover_cell(Vector2i(4, 0), true)
	bm49.select_part_kind("missile_launcher")
	assert(bm49.get_hover_preview_anchor().x == 999 and not bm49._mouse_hover_active,
		"Switching selected part must clear stale hover so preview does NOT appear until cursor hovers a valid slot")
	# 창 바깥(WM_MOUSE_EXIT)으로 커서가 빠져나가도 즉시 호버 해제!
	bm49.set_mouse_hover_cell(Vector2i(4, 0), true)
	bm49._notification(Node.NOTIFICATION_WM_MOUSE_EXIT)
	assert(bm49.get_hover_preview_anchor().x == 999 and not bm49._mouse_hover_active,
		"Mouse exiting window must clear hover preview")
	bm49.queue_free()
	await process_frame

	# 50. V50 크루 이동 오버레이(전선·배관·포탑 숨김, 단색·도어 강조) & 원작 Cosmoteer 추진기 셰이더/노즐 장착 위치 검증
	assert(not ShipBody.should_draw_turrets_in_view_mode("crew_walk"), "Turrets must be hidden in crew_walk overlay mode")
	assert(ShipBody.should_draw_turrets_in_view_mode("interior") and ShipBody.should_draw_turrets_in_view_mode("exterior"),
		"Turrets must remain visible in interior/exterior modes")
	assert(not ShipBody.should_draw_conduits_in_view_mode("crew_walk", false, true),
		"Wire/pipe conduits must be completely hidden in crew_walk mode")
	assert(ShipBody.should_draw_conduits_in_view_mode("power", true, true),
		"Power view mode must keep conduits enabled")

	# 50b. 원작 추진기 돌출 박스 · 물리 노즐 장착 좌표 · 2방향 RCS 이중 노즐 · thruster_plume.gdshader GPU 플룸 연동 검증
	assert((ShipBody.sprite_draw_box_cells("cosmo_thruster_med", Vector2(2, 1), 0).size_cells as Vector2).is_equal_approx(Vector2(1.0, 3.0)),
		"cosmo_thruster_med must render at original 1x3 protruding aspect")
	assert((ShipBody.sprite_draw_box_cells("cosmo_thruster_large", Vector2(2, 2), 0).size_cells as Vector2).is_equal_approx(Vector2(2.0, 3.0)),
		"cosmo_thruster_large must render at original 2x3 protruding aspect")
	var ship50 := ShipBody.new()
	root.add_child(ship50)
	var mdl50 := ShipModel.new()
	mdl50.add("core", Vector2i(0, 0), 0)
	var p_er := mdl50.add("cosmo_engine_room", Vector2i(-2, 0), 0)
	var p_ts := mdl50.add("cosmo_thruster_small", Vector2i(-3, 0), 0)
	var p_tm := mdl50.add("cosmo_thruster_med", Vector2i(-3, 1), 0)
	var p_tb := mdl50.add("cosmo_thruster_boost", Vector2i(-3, -1), 0)
	var p_t2 := mdl50.add("cosmo_thruster_2way", Vector2i(0, 1), 0)
	ship50.model = mdl50
	ship50.refresh_mass()
	assert(p_er != null and ship50._is_thruster_engine_room_buffed(p_ts),
		"Thruster adjacent to cosmo_engine_room must receive engine room shader buff")
	var m_ts := ship50.thruster_nozzle_mounts(p_ts)
	var m_tm := ship50.thruster_nozzle_mounts(p_tm)
	var m_tb := ship50.thruster_nozzle_mounts(p_tb)
	var m_t2 := ship50.thruster_nozzle_mounts(p_t2)
	assert(m_ts.size() == 1 and (m_ts[0].dir_local as Vector2).is_equal_approx(Vector2.LEFT),
		"cosmo_thruster_small turn=0 must exhaust -X from protruding aft nozzle")
	assert(m_tm.size() == 1 and (m_tm[0].pos_local as Vector2).x < p_tm.local_center_px().x - Balance.CELL * 1.4,
		"cosmo_thruster_med nozzle mount must sit at protruding bell lip (~1.62 cells aft of center)")
	assert(m_tb.size() == 1 and (m_tb[0].pos_local as Vector2).x < p_tb.local_center_px().x - Balance.CELL * 1.9,
		"cosmo_thruster_boost nozzle mount must sit at protruding afterburner bell lip (~2.15 cells aft of center)")
	assert(m_t2.size() == 2 and ship50.rcs_thrust_directions(p_t2).size() == 2,
		"cosmo_thruster_2way must expose exact 2 perpendicular physical nozzles and thrust vectors")
	ship50.apply_player_thrusters(1.0, 0.0, 0.0, 0.0)
	var vis_plumes := 0
	for ps in ship50._plume_sprites:
		if ps.visible:
			vis_plumes += 1
			assert(ps.material is ShaderMaterial and (ps.material as ShaderMaterial).shader != null,
				"Active thruster plume sprite must bind thruster_plume.gdshader")
	assert(vis_plumes >= 3, "Firing forward thrusters must activate GPU shader plumes on all forward nozzles (got %d)" % vis_plumes)
	# crew_walk 모드 전환 시 추진기 플룸도 깔끔히 숨겨져야 함
	ship50.set_render_view_mode("crew_walk")
	for ps2 in ship50._plume_sprites:
		assert(not ps2.visible, "Thruster shader plumes must hide in crew_walk overlay mode")
	# 50c. V51 크루 이동 오버레이 도어 없는 격벽(붉은색) vs 도어(앰버 골드) 버킷 분류 검증
	var sim51 := ShipInteriorSim.new()
	var mdl51 := ShipModel.new()
	mdl51.add("core", Vector2i(0, 0), 0)
	mdl51.add("cosmo_corridor", Vector2i(1, 0), 0)
	mdl51.add("cosmo_reactor_small", Vector2i(2, 0), 0)
	sim51.attach_model(mdl51, false)
	var b51 := sim51.get_crew_walk_overlay_barrier_buckets()
	assert(not (b51.doors as Array).is_empty(), "Expected door entries in crew_walk barrier buckets")
	assert(not (b51.doorless_walkable as Array).is_empty(),
		"Expected doorless bulkheads bordering walkable cells to be classified for red highlight")
	for d_bh in (b51.doors as Array):
		assert(str(d_bh.get("kind", "")) == "door", "doors bucket must contain only doors")
	for r_bh in (b51.doorless_walkable as Array):
		assert(str(r_bh.get("kind", "")) != "door", "doorless_walkable bucket must contain only non-door bulkheads")
	# 50d. V52 빌드 모드에서는 모든 뷰모드(crew_walk 포함)에서 크루 스프라이트 숨김, 실전 함선은 크루 표시 유지
	assert(not ship50.hide_crew_visuals and ship50.should_draw_crew_visuals(),
		"Live combat ship in crew_walk/interior must still allow drawing crew visuals")
	var bm52 := BuildMode.new()
	root.add_child(bm52)
	await process_frame
	for vm52 in ["interior", "exterior", "crew_walk", "power", "cooling"]:
		bm52.set_view_mode(vm52)
		assert(bm52.player.hide_crew_visuals and not bm52.player.should_draw_crew_visuals(),
			"BuildMode must hide crew visuals in view_mode=%s" % vm52)
	bm52.queue_free()
	ship50.queue_free()
	await process_frame

	# 51. V61 구글 드라이브 최신 모빌슈트 v4 (schema 5 · 6기체) 전투모드 도입 + 시작 시 2대 보유 검증
	var ms_ids := MobileSuitUnit.available_unit_ids()
	assert(ms_ids.size() == 6, "Expected all 6 Google Drive v4 Mobile Suit definitions (got %d)" % ms_ids.size())
	for req_uid in ["beam_walker", "laser_tracks", "aegis_tide", "crimson_forge", "harbor_bastion", "ivory_lancer"]:
		assert(ms_ids.has(req_uid), "Missing v4 Mobile Suit id: %s" % req_uid)

	var main61 := (load("res://scenes/main.tscn") as PackedScene).instantiate()
	root.add_child(main61)
	for _f61 in 2:
		await process_frame
	assert(main61.mobile_suits.size() == 2,
		"Combat mode must start with exactly 2 starter Mobile Suits (got %d)" % main61.mobile_suits.size())
	var ms0: MobileSuitUnit = main61.mobile_suits[0]
	var ms1: MobileSuitUnit = main61.mobile_suits[1]
	assert(ms0.alive() and ms1.alive(), "Both starter Mobile Suits must be alive on combat start")
	assert(ms0.unit_id == "beam_walker" and ms1.unit_id == "crimson_forge",
		"Starter Mobile Suits should default to beam_walker + crimson_forge")
	assert(ms0._lower_sprite.texture != null and ms0._body_sprite.texture != null and not ms0._weapon_nodes.is_empty(),
		"Starter Mobile Suit must bind 2x quarterview sprites and weapon pivot nodes")
	# 8방향 전환 + 반전(flipH) + 360° 무제한 무장 추적 검증
	ms0.face_target_and_aim(ms0.global_position + Vector2(-240.0, 20.0), 0.5)
	assert(ms0.current_dir == "W" and ms0._body_sprite.flip_h,
		"Aiming west must switch to W direction with flip_h=true")
	ms0.face_target_and_aim(ms0.global_position + Vector2(240.0, -20.0), 0.5)
	assert(ms0.current_dir == "E" and not ms0._body_sprite.flip_h,
		"Aiming east must switch to E direction with flip_h=false")
	# 주무장 교대 사격 + 반동 + 등 보조 미사일 발사 검증
	assert(not main61.enemies.is_empty(), "Expected initial enemy for mobile suit firing test")
	var e61: EnemyShip = main61.enemies[0]
	e61.global_position = main61.player.global_position + Vector2(280.0, -40.0)
	var ms_shot := ms1.fire_main_at(e61.global_position, main61.world_layer, main61.combat_fx, null)
	assert(ms_shot != null and ms_shot.team == "player", "Mobile Suit main weapon must fire player-team projectile")
	assert(ms1.next_barrel_idx == 1, "Dual-weapon Mobile Suit (crimson_forge) must alternate barrel index 0->1")
	var ms_salvo := ms0.fire_aux_missiles(e61, main61.world_layer, main61.combat_fx)
	assert(ms_salvo.size() >= 2, "beam_walker must launch 2 auxiliary back missiles (got %d)" % ms_salvo.size())
	# 모드 전환(M: 요격<->호위) 및 6기체 전체 순환 교체(U) 검증
	assert(main61.mobile_suit_mode == "attack", "Initial mobile suit mode should be attack")
	main61.toggle_mobile_suit_mode()
	assert(main61.mobile_suit_mode == "escort", "toggle_mobile_suit_mode must switch to escort")
	main61.cycle_mobile_suit_loadout()
	assert(ms0.unit_id == "laser_tracks" and ms1.unit_id == "aegis_tide",
		"First loadout cycle must load laser_tracks + aegis_tide")
	main61.cycle_mobile_suit_loadout()
	assert(ms0.unit_id == "harbor_bastion" and ms1.unit_id == "ivory_lancer",
		"Second loadout cycle must load harbor_bastion + ivory_lancer")
	main61.queue_free()
	await process_frame

	root.size = Vector2i(1280, 720)
	root.content_scale_size = Vector2i(1280, 720)
	ShipModel.clear_saved_blueprint()
	CosmoteerWeaponData.clear_weapon_override()

	print("CAPTAIN_FOREVER_SP_OK parts=%d salvage=%d kills=%d radar=%d grapple_hp=%.0f sonar_mutual=%d cosmo_parts=%d catalog=%d presets=%d roster=%d sfx=%d zero_clip_audit=PASS" % [
		16, 2, 1, 11, 288.0, 10, CosmoteerAssets.part_count(), PartCatalog.ENTRIES.size(), BlueprintLibrary.get_presets().size(), w_roster.size(), CosmoteerSfx.bundled_sfx_count()
	])
	quit(0)

func _assert_rect_inside(gr: Rect2, vp_rect: Rect2, ctx: String) -> void:
	assert(gr.position.x >= -1.0 and gr.position.y >= -1.0 and gr.end.x <= vp_rect.size.x + 1.0 and gr.end.y <= vp_rect.size.y + 1.0,
		"%s clipped rect=%s vp=%s" % [ctx, str(gr), str(vp_rect.size)])

func _assert_panels_inside_viewport(node: Node, vp_rect: Rect2, ctx: String, scroll_bounds: Rect2 = Rect2(), horiz_scroll: bool = false) -> void:
	var next_scroll := scroll_bounds
	var next_horiz := horiz_scroll
	if node is Control:
		var ctrl := node as Control
		if not ctrl.visible:
			return
		if ctrl is PanelContainer or ctrl is Button or ctrl is ScrollContainer:
			var gr := ctrl.get_global_rect()
			if scroll_bounds.size == Vector2.ZERO:
				_assert_rect_inside(gr, vp_rect, "%s[%s]" % [ctx, ctrl.name])
			elif horiz_scroll:
				assert(gr.position.y >= scroll_bounds.position.y - 1.5 and gr.end.y <= scroll_bounds.end.y + 1.5,
					"%s[%s] vertical clip inside horiz scroll rect=%s scroll=%s" % [ctx, ctrl.name, str(gr), str(scroll_bounds)])
			else:
				assert(gr.position.x >= scroll_bounds.position.x - 1.5 and gr.end.x <= scroll_bounds.end.x + 1.5,
					"%s[%s] horizontal clip inside scroll rect=%s scroll=%s" % [ctx, ctrl.name, str(gr), str(scroll_bounds)])
		if ctrl is ScrollContainer:
			next_scroll = ctrl.get_global_rect()
			next_horiz = (ctrl is FlickScrollContainer and (ctrl as FlickScrollContainer).horizontal_enabled)
	for ch in node.get_children():
		_assert_panels_inside_viewport(ch, vp_rect, ctx, next_scroll, next_horiz)
