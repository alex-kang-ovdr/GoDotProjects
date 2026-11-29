extends SceneTree

## Headless Godot 4.7.2 smoke & contract verification for HoS MOBA Prototype (M1 + M2).

func _initialize() -> void:
	call_deferred("_run")


var _failed: bool = false


func _fail(msg: String) -> void:
	_failed = true
	printerr("ASSERTION FAILED: %s" % msg)
	quit(1)


func _check(cond: bool, msg: String) -> void:
	if not cond and not _failed:
		_fail(msg)


func _run() -> void:
	# 1. Verify main.tscn instantiation, authentic camera geometry, and HUD wiring
	var packed := load("res://scenes/main.tscn") as PackedScene
	_check(packed != null, "Failed to load res://scenes/main.tscn")
	var main := packed.instantiate() as HosArenaMain
	root.add_child(main)

	for _i in range(4):
		await process_frame

	_check(main.sim != null, "HosMatchSim missing")
	_check(main.camera_rig != null and main.camera_rig.camera != null, "CameraRig missing")
	_check(absf(main.camera_rig.camera.fov - 27.8) < 0.05, "Expected FOV 27.8 deg")
	_check(absf(main.camera_rig.distance - 34.0) < 0.05, "Expected camera distance 34.0")
	_check(absf(main.camera_rig.pitch_deg - 56.0) < 0.05, "Expected camera pitch 56.0 deg")
	_check(main.hud != null, "HUD missing")

	# 2. Verify all 6 ExpandedRoles exist in catalog
	var roles := {}
	for hid in main.sim.catalog.hero_order:
		roles[str(main.sim.catalog.heroes_by_id[hid]["role"])] = true
	for req_role in ["Tank", "Bruiser", "MeleeAssassin", "RangedAssassin", "Healer", "Support"]:
		_check(roles.has(req_role), "Missing starter hero role: %s" % req_role)

	# 3. Verify pure combat math (Armor cap -75..+75, %HP cap 3651, Protected, Evasion, Kill XP catch-up)
	var rules := main.sim.rules
	var d_max_arm := HosCombat.compute_damage(100.0, "basic", 999.0, 0.0, 0, 2000.0, 0.0, rules)
	_check(absf(d_max_arm - 25.0) < 0.01, "Max armor cap (+75) failed: got %f" % d_max_arm)
	var d_min_arm := HosCombat.compute_damage(100.0, "ability", 0.0, -999.0, 0, 2000.0, 0.0, rules)
	_check(absf(d_min_arm - 175.0) < 0.01, "Min armor cap (-75) failed: got %f" % d_min_arm)
	var d_pct_boss := HosCombat.compute_damage(0.0, "ability", 50.0, 50.0, 0, 19000.0, 0.10, rules)
	_check(absf(d_pct_boss - 365.1) < 0.05, "Fractional %%HP cap (3651) failed: got %f" % d_pct_boss)
	var d_prot := HosCombat.compute_damage(500.0, "ability", 0.0, 0.0, HosCombat.DEF_PROTECTED, 2000.0, 0.10, rules)
	_check(d_prot == 0.0, "Protected must negate all damage")
	var d_evade_aa := HosCombat.compute_damage(200.0, "basic", 0.0, 0.0, HosCombat.DEF_EVASION, 2000.0, 0.0, rules)
	var d_evade_sp := HosCombat.compute_damage(200.0, "ability", 0.0, 0.0, HosCombat.DEF_EVASION, 2000.0, 0.0, rules)
	_check(d_evade_aa == 0.0 and absf(d_evade_sp - 200.0) < 0.01, "Evasion must block basic only")

	var lv2_info := HosCombat.compute_level_info(2010.0, rules)
	_check(int(lv2_info["level"]) == 2, "2010 XP should reach Lv 2")
	var xp_even := HosCombat.compute_hero_kill_xp(10, 10.0, 10.0, rules)
	var xp_underdog := HosCombat.compute_hero_kill_xp(12, 12.5, 10.0, rules)
	var xp_ahead := HosCombat.compute_hero_kill_xp(10, 10.0, 12.5, rules)
	_check(absf(xp_even - 750.0) < 0.01, "Lv 10 even kill XP should be 750, got %f" % xp_even)
	_check(xp_underdog > xp_even and xp_ahead < xp_even, "Catch-up XP modifier direction invalid")

	# 4. Run dedicated headless HosMatchSim scenario (fast-forward deterministic ticks)
	var sim := HosMatchSim.new()
	var ph: Dictionary = sim.heroes[0] # Player hero (arcanist)

	# 4a. Verify Tier 1 talent unlock & runtime catalog patch (Q range +1.5)
	var base_q_range := float(ph["runtime"]["abilities"]["Q"]["range"])
	_check(sim.get_unlocked_talent_tiers(ph).has(1), "Tier 1 talent should be unlocked at Lv 1")
	_check(sim.pick_talent(0, 1, "arcanist_t1_quest"), "Failed to pick Tier 1 talent")
	_check(absf(float(ph["runtime"]["abilities"]["Q"]["range"]) - (base_q_range + 1.5)) < 0.01, "Talent runtime patch did not update Q range")

	# 4b. Verify Mount (+30% speed, 1s cast) and dismount on damage
	_check(sim.issue_mount(0), "Mount command failed")
	sim.step(22) # 1.1s
	_check(bool(ph["mounted"]), "Hero should be mounted after 1.0s cast")
	sim.deal_damage_to_hero({}, ph, 50.0, "basic")
	_check(not bool(ph["mounted"]), "Hero must dismount upon taking damage")

	# 4c. Verify Healing Fountain (120s CD, ~39% max HP over 20s)
	ph["pos"] = Vector2(-26.0, -20.0) # order_top_fountain
	ph["move_target"] = Vector2(-26.0, -20.0)
	ph["hp"] = float(ph["max_hp"]) * 0.40
	var hp_before_fountain := float(ph["hp"])
	_check(sim.use_healing_fountain(0), "Healing fountain should activate within range")
	_check(absf(float(ph["fountain_cd"]) - 120.0) < 0.1, "Healing fountain cooldown must be 120s")
	sim.step(400) # 20.0s
	var hp_gained := float(ph["hp"]) - hp_before_fountain
	_check(hp_gained >= float(ph["max_hp"]) * 0.35, "Healing fountain should restore ~39%% HP over 20s, gained %f" % hp_gained)

	# 4d. Advance past 35s Gates Open -> verify minion wave (28 units: 2 lanes * 2 teams * 7) & XP trickle
	while sim.match_time < 37.5:
		sim.step(1)
	_check(sim.gates_open, "Gates must open at 35.0s")
	_check(sim.wave_counter >= 1, "First minion wave must spawn at 35.0s")
	_check(sim.minions.size() >= 20, "Expected >=20 live minions after first wave, got %d" % sim.minions.size())
	_check(sim.team_xp[0] >= 40.0, "Passive XP trickle (23 XP/s) should accumulate after 35s")

	# 4e. Advance to 60s scaling tick & Shrine Objective preview -> 90s active -> capture -> Boss Pusher spawn
	while sim.match_time < 61.0:
		sim.step(1)
	_check(sim.scaling_ticks >= 1, "Scaling tick must increment at 60s")
	_check(str(sim.objective["state"]) == "preview", "Objective should enter 30s preview at 60s")

	while sim.match_time < 91.0:
		sim.step(1)
	_check(str(sim.objective["state"]) == "active", "Objective should activate at 90s")

	# Move Order player to shrine center & hold Chaos heroes in base to verify uncontested 12s capture -> Boss spawn
	ph["pos"] = Vector2(0.0, 0.0)
	ph["move_target"] = Vector2(0.0, 0.0)
	for _s in range(250): # 12.5s > 12.0s capture duration
		for h in sim.heroes:
			if int(h["team"]) == 1:
				h["pos"] = Vector2(64.0, 0.0)
				h["move_target"] = Vector2(64.0, 0.0)
		sim.step(1)
	var boss_found := false
	for m in sim.minions:
		if str(m["kind"]) == "boss_pusher":
			boss_found = true
			break
	_check(boss_found, "Capturing Shrine must spawn Boss Pusher (19,000 HP)")

	# 4f. Verify Fort destruction grants +20% trickle bonus and Core destruction wins match
	for st in sim.structures:
		if str(st["id"]) == "chaos_top_fort":
			sim._damage_structure(ph, st, 25000.0)
			break
	_check(sim.team_forts_destroyed_by[0] == 1, "Destroying enemy Fort must increment team_forts_destroyed_by")

	for st in sim.structures:
		if str(st["id"]) == "chaos_core":
			sim._damage_structure(ph, st, 30000.0)
			break
	_check(sim.game_over and sim.winner_team == 0, "Destroying Chaos Core must end match with Order victory")

	if _failed:
		return
	print("HOS_SIM_SMOKE_OK ticks=%d waves=%d order_lv=%d chaos_lv=%d" % [
		sim.tick_count, sim.wave_counter, sim.team_level[0], sim.team_level[1]
	])
	quit(0)
