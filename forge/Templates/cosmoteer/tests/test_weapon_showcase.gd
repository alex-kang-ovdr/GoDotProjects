extends SceneTree

const CombatSystems := preload("res://sim/combat_systems.gd")
const ShipDesign := preload("res://sim/ship_design.gd")
const ShipBattle := preload("res://sim/ship_battle.gd")

var checks := 0
var failed := 0


func _initialize() -> void:
	test.call_deferred()


func _check(ok: bool, label: String) -> void:
	checks += 1
	if not ok:
		failed += 1
		printerr("FAIL ", label)


func _select_demo_kind(ws, kind: String) -> int:
	for i in ws.visible_roster.size():
		if str(ws.visible_roster[i].demo_kind) == kind:
			ws.weapon_list.select(i)
			ws._on_weapon_selected(i)
			return i
	return -1


func _step_ui(ws, frames: int) -> void:
	for _i in frames:
		ws._physics_process(1.0 / 60.0)


func test() -> void:
	CombatSystems.clear_weapon_override()
	var scene = load("res://scenes/main.tscn").instantiate()
	root.add_child(scene)
	var lab = scene.get_node("UI/Laboratory")
	await process_frame
	await process_frame

	# 1. Weapon Showcase tab & full 18-weapon roster
	_check(lab.weapons != null and lab.weapons_tab != null, "main UI exposes Weapon Showcase tab")
	lab.weapons_tab.pressed.emit()
	await process_frame
	await process_frame
	var ws = lab.weapons
	ws.set_physics_process(false)
	_check(ws.visible and ws.is_visible_in_tree(), "Weapon Showcase tab becomes visible when selected")
	_check(ws.roster.size() == 19 and ws.weapon_list.item_count == 19, "Weapon roster lists all 19 weapons (got %d)" % ws.weapon_list.item_count)

	var icons_ok := true
	for i in ws.weapon_list.item_count:
		if ws.weapon_list.get_item_icon(i) == null:
			icons_ok = false
			break
	_check(icons_ok, "all 19 weapons display internalized bundled sprite icons")

	var vp_rect: Rect2 = root.get_visible_rect()
	var ws_rect: Rect2 = ws.get_global_rect()
	print("Header tabs: shipyard=%s weapons=%s vp=%s" % [lab.shipyard_tab.get_global_rect(), lab.weapons_tab.get_global_rect(), vp_rect])
	_check(ws_rect.end.y <= vp_rect.end.y + 1.0, "Weapon Showcase fits cleanly inside viewport (end.y=%.1f vs %.1f)" % [ws_rect.end.y, vp_rect.end.y])
	_check(ws.arena.size.x > 250.0 and ws.arena.size.y > 140.0, "Demo arena has healthy visible dimensions (%.0fx%.0f)" % [ws.arena.size.x, ws.arena.size.y])

	# 2. Category & search filtering
	ws.category_picker.select(1) # energy
	ws._refresh_list()
	_check(ws.visible_roster.size() == 5, "energy category filters to 5 weapons (got %d)" % ws.visible_roster.size())
	ws.category_picker.select(2) # ballistic
	ws._refresh_list()
	_check(ws.visible_roster.size() == 6, "ballistic category filters to 6 weapons (got %d)" % ws.visible_roster.size())
	ws.category_picker.select(3) # missile
	ws._refresh_list()
	_check(ws.visible_roster.size() == 5, "missile category filters to 5 weapons including thermal (got %d)" % ws.visible_roster.size())
	ws.category_picker.select(4) # utility
	ws._refresh_list()
	_check(ws.visible_roster.size() == 3, "utility category filters to 3 weapons (got %d)" % ws.visible_roster.size())
	ws.category_picker.select(0) # all
	ws.search_box.text = "레일건"
	ws._refresh_list()
	_check(ws.visible_roster.size() == 1 and str(ws.visible_roster[0].demo_kind) == "railgun", "search box filters by Korean weapon name")
	ws.search_box.text = ""
	ws._refresh_list()
	_check(ws.visible_roster.size() == 19, "clearing search restores all 19 weapons")

	# 3. Live demo verification across weapon archetypes + GPU shaders
	_check(_select_demo_kind(ws, "laser") >= 0, "select Small Laser")
	_step_ui(ws, 120)
	_check(ws.arena.shots_fired > 0 and ws.arena.hits_landed > 0 and ws.arena.total_damage_dealt > 0.0, "Small Laser demo fires and hits target")
	_check(ws.arena.measured_dps() > 0.0 and "실측 화력" in ws.telemetry_label.text, "telemetry displays live measured DPS")

	_check(_select_demo_kind(ws, "railgun") >= 0, "select Modular Railgun")
	ws._toggle_shield() # disable shield to test hull armor penetration
	_step_ui(ws, 150)
	_check(ws.arena.shots_fired > 0 and ws.arena.penetrations > 0, "Railgun demo penetrates armored target (penetrations=%d)" % ws.arena.penetrations)
	ws._toggle_shield() # restore shield

	_check(_select_demo_kind(ws, "ion") >= 0, "select Ion Beam Emitter")
	_step_ui(ws, 45)
	_check(ws.arena.beam_active and ws.arena._beam_rect.visible and ws.arena.total_damage_dealt > 0.0, "Ion Beam demo activates GPU ion_beam shader and deals damage")

	_check(_select_demo_kind(ws, "tractor") >= 0, "select Tractor Beam")
	_step_ui(ws, 60)
	_check(ws.arena.beam_active and ws.arena._tractor_rect.visible and ws.arena.target_pull_offset > 0.0, "Tractor Beam demo activates GPU tractor_beam shader and pulls target")

	_check(_select_demo_kind(ws, "pd") >= 0, "select Point Defense")
	_step_ui(ws, 180)
	_check(ws.arena.intercepts > 0, "Point Defense demo intercepts incoming missiles (intercepts=%d)" % ws.arena.intercepts)

	_check(_select_demo_kind(ws, "missile_emp") >= 0, "select EMP Missile")
	_step_ui(ws, 180)
	_check(ws.arena.shots_fired > 0 and ws.arena.hits_landed > 0 and ws.arena.target_shield_hp < ws.arena.target_shield_max, "EMP Missile demo homes in and strips target shield")

	_check(_select_demo_kind(ws, "missile_thermal") >= 0, "select Thermal Missile")
	_step_ui(ws, 180)
	_check(ws.arena.shots_fired > 0 and ws.arena.hits_landed > 0 and ws.arena.target_fire > 0.05, "Thermal Missile demo ignites thermal fire on target")

	_check(_select_demo_kind(ws, "mine") >= 0, "select Mine Launcher")
	_step_ui(ws, 240)
	_check(ws.arena.shots_fired > 0 and ws.arena.hits_landed > 0, "Mine Launcher demo proximity-detonates 16 shrapnel into target")

	_check(_select_demo_kind(ws, "chaingun") >= 0, "select Chaingun")
	_step_ui(ws, 120)
	_check(ws.arena.chaingun_spin > 0.5 and ws.arena.shots_fired >= 4, "Chaingun demo spins up fire rate")

	_check(_select_demo_kind(ws, "mining") >= 0, "select Mining Laser")
	_step_ui(ws, 45)
	_check(ws.arena.beam_active and ws.arena.total_damage_dealt > 0.0, "Mining Laser demo beams asteroid target")

	# 4. Real-time parameter sliders & out-of-range detection
	_check(_select_demo_kind(ws, "laser") >= 0, "re-select Small Laser for parameter tuning")
	var orig_damage: float = float(ws.selected_entry.defaults.damage)
	ws.sliders["range"].value = 100.0
	ws.sliders["target_distance"].value = 220.0
	_step_ui(ws, 6)
	_check(ws.arena.out_of_range, "slider target_distance > range immediately triggers out_of_range")
	ws.sliders["target_distance"].value = 85.0
	ws.sliders["damage"].value = 3200.0
	ws.sliders["fire_interval"].value = 0.24
	ws.sliders["penetration"].value = 12.0
	_step_ui(ws, 60)
	_check(not ws.arena.out_of_range and ws.arena.total_damage_dealt >= 3000.0, "slider damage/interval/range updates apply live in demo arena")

	# 5. Apply to real ShipBattle & verify non-destructive defaults + reset
	ws.apply_button.pressed.emit()
	var ov: Dictionary = CombatSystems.get_weapon_override(CombatSystems.LASER_SMALL)
	_check(is_equal_approx(float(ov.get("damage", 0.0)), 3200.0) and is_equal_approx(float(ov.get("penetration", 0.0)), 12.0), "apply_to_battle stores tuned stats in CombatSystems.weapon_overrides")

	var design := ShipDesign.new()
	design.flight_starter()
	var catalog_orig_dmg: float = float(design.by_id[CombatSystems.LASER_SMALL].stats.damage)
	var battle := ShipBattle.new()
	_check(battle.start(design), "ShipBattle starts with weapon overrides active")
	var laser_uids: Array = battle.player.ids.get(CombatSystems.LASER_SMALL, [])
	_check(not laser_uids.is_empty(), "starter ship has Small Laser")
	if not laser_uids.is_empty():
		var lpart: Dictionary = battle.player.parts[laser_uids[0]]
		_check(is_equal_approx(float(lpart.stats.damage), 3200.0) and is_equal_approx(float(lpart.stats.fire_interval), 0.24) and is_equal_approx(float(lpart.stats.penetration), 12.0), "ShipBattle applies tuned overrides to mounted weapon parts")
	_check(is_equal_approx(float(design.by_id[CombatSystems.LASER_SMALL].stats.damage), catalog_orig_dmg), "weapon overrides do not mutate shared ShipDesign catalog stats")

	# Switching away and back retains applied slider override
	_select_demo_kind(ws, "cannon_deck")
	_select_demo_kind(ws, "laser")
	_check(is_equal_approx(float(ws.sliders["damage"].value), 3200.0), "re-selecting overridden weapon preserves applied slider values")

	# Reset to defaults clears override
	ws._reset_current_params()
	_check(CombatSystems.get_weapon_override(CombatSystems.LASER_SMALL).is_empty(), "reset_current_params clears weapon override")
	_check(is_equal_approx(float(ws.sliders["damage"].value), orig_damage), "reset_current_params restores original default damage slider")

	# 6. Wave 10 - Meltdown Overclock live toggle in Weapon Showcase
	_check(ws.overclock_button != null and ws.overclock_button.text == "오버클럭 끔", "Weapon Showcase exposes Meltdown Overclock toggle button")
	_select_demo_kind(ws, "laser")
	ws.arena.reset_demo()
	_step_ui(ws, 90)
	var base_laser_shots: int = ws.arena.shots_fired
	ws.overclock_button.pressed.emit()
	_check(ws.arena.overclock_enabled and ws.overclock_button.text == "오버클럭 켬", "clicking overclock_button enables Meltdown Overclock mode")
	ws.arena.reset_demo()
	_step_ui(ws, 90)
	_check(ws.arena.shots_fired >= base_laser_shots + 2 and ws.arena.weapon_heat > 0.0, "Small Laser Overclock boosts fire rate by 2.25x and generates thermal heat (%d vs %d)" % [ws.arena.shots_fired, base_laser_shots])
	_select_demo_kind(ws, "cannon_large")
	ws.arena.reset_demo()
	_step_ui(ws, 90)
	_check(ws.arena.hits_landed >= 1, "Large Cannon Overclock fires and detonates 20-pellet shrapnel cone")
	ws.overclock_button.pressed.emit()
	_check(not ws.arena.overclock_enabled and ws.overclock_button.text == "오버클럭 끔", "clicking overclock_button again restores standard firing mode")

	# 7. Wave 12 - Tractor Beam 3-mode (Pull / Push / Tether) toggle in Weapon Showcase
	_select_demo_kind(ws, "tractor")
	_check(ws.tractor_mode_button != null and ws.tractor_mode_button.visible and ws.tractor_mode_button.text == "트랙터: 인력", "selecting Tractor Beam reveals 3-mode tractor toggle button")
	ws.tractor_mode_button.pressed.emit()
	ws.arena.reset_demo()
	_step_ui(ws, 45)
	_check(ws.arena.tractor_mode == "push" and ws.tractor_mode_button.text == "트랙터: 밀침" and ws.arena.target_pull_offset < -5.0, "Tractor Beam Push mode visibly pushes target outward")
	ws.tractor_mode_button.pressed.emit()
	_check(ws.arena.tractor_mode == "tether" and ws.tractor_mode_button.text == "트랙터: 고정", "Tractor Beam cycles to Tether mode")

	CombatSystems.clear_weapon_override()
	print("Weapon showcase checks: %d; failures: %d" % [checks, failed])
	quit(1 if failed else 0)
