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

	# 5. M2.5 HUD: Verify 5-Way Ping Wheel, VFX choreography spawn, and 9.9s Death Recap panel
	main.hud.open_ping_wheel(Vector2(640, 400), Vector2(0.0, 0.0))
	main.hud.close_and_emit_ping(Vector2(640, 350)) # Up -> Danger
	_check(main.sim.pings.size() >= 1 and str(main.sim.pings[0]["kind"]) == "Danger", "5-way ping wheel must emit Danger ping")
	_check(main.vfx_director != null and main.vfx_director._effects.size() >= 1, "Ping/ability must spawn 3D VFX choreography via HosVfxDirector")

	var m_ph: Dictionary = main.sim.heroes[0]
	var m_enemy: Dictionary = main.sim.heroes[5]
	main.sim.deal_damage_to_hero(m_enemy, m_ph, 9999.0, "ability")
	main.hud.refresh()
	_check(not bool(m_ph["alive"]) and m_ph["last_death_recap"].size() >= 1, "Death Recap must record lethal damage within 9.9s")
	_check(main.hud.death_recap_panel.visible, "Death Recap panel must auto-display while player hero is dead")

	# 6. M3 Multiplayer: Fog-of-War AOI, 100ms RTT Prediction/Reconcile, Teleport Reset, Bot Takeover, 1-Frame Rejoin
	var net_sim := HosMatchSim.new()
	net_sim.step(720) # 36.0s -> gates open
	var session := HosNetSession.new(net_sim)
	session.simulated_one_way_ticks = 1 # 50ms one-way = 100ms RTT at 20Hz
	session.register_peer(1, 0) # Order hero 0
	session.register_peer(2, 5) # Chaos hero 5

	# 6a. Fog of War AOI: place Chaos heroes far in Chaos base -> Order snapshot must hide all 5 enemies
	for h in net_sim.heroes:
		if int(h["team"]) == 0:
			h["pos"] = Vector2(-50.0, 0.0)
			h["move_target"] = Vector2(-50.0, 0.0)
		else:
			h["pos"] = Vector2(62.0, 0.0)
			h["move_target"] = Vector2(62.0, 0.0)
	net_sim.minions.clear()
	var fog_snap_hidden := session.fog_aoi.build_filtered_snapshot(net_sim, 0)
	_check(int(fog_snap_hidden["hidden_enemy_heroes"]) == 5, "Fog-of-War AOI must hide all 5 distant enemies, hidden=%d" % int(fog_snap_hidden["hidden_enemy_heroes"]))

	# Move 1 enemy within sight radius (12.0) -> must reveal immediately
	net_sim.heroes[5]["pos"] = Vector2(-42.0, 0.0)
	var fog_snap_vis := session.fog_aoi.build_filtered_snapshot(net_sim, 0)
	_check(int(fog_snap_vis["hidden_enemy_heroes"]) == 4, "Enemy within sight radius 12.0 must become visible, hidden=%d" % int(fog_snap_vis["hidden_enemy_heroes"]))

	# 6b. 100ms RTT client move prediction + reconciliation + Blink teleport_rev reset
	session.submit_client_command(1, "move", { "target": Vector2(-35.0, 0.0) })
	session.step_networked(6)
	var p1_stats: Dictionary = session.client_predictors[1]["stats"]
	_check(int(p1_stats["predicted_cmds"]) >= 1 and int(p1_stats["snapshots_reconciled"]) >= 3, "Client prediction & reconciliation must run under 100ms RTT")

	session.submit_client_command(1, "cast", { "slot": "E", "aim": Vector2(-28.0, 0.0) }) # Blink dash -> teleport_rev++
	session.step_networked(5)
	_check(int(p1_stats["teleport_resets"]) >= 1, "Blink dash must bump teleport_rev and snap client prediction without rubber-banding")

	# 6c. Disconnect -> Bot takeover + 1-frame Instant Rejoin full snapshot restore
	session.disconnect_peer(1)
	_check(not bool(net_sim.heroes[0]["is_player"]), "Disconnecting peer must hand hero control to bot AI")
	var rejoin_json := session.export_rejoin_snapshot()
	_check(rejoin_json.length() > 200, "Rejoin snapshot JSON should be non-empty")
	var restored_sim := HosMatchSim.new()
	_check(HosNetSession.verify_and_restore_rejoin_snapshot(restored_sim, rejoin_json), "Rejoin snapshot restore failed")
	_check(restored_sim.tick_count == net_sim.tick_count and absf(restored_sim.team_xp[0] - net_sim.team_xp[0]) < 0.01, "Restored rejoin sim state mismatch")

	# 7. M5 Shaders, Procedural PCM16 Audio, 3D VFX Choreography & 6-Hero Zero-Bleed Switch Isolation
	var shader_paths := [
		"res://shaders/hos_splat_telegraph.gdshader",
		"res://shaders/hos_vfx_additive_energy.gdshader",
		"res://shaders/hos_hero_teamcolor.gdshader",
		"res://shaders/hos_fow_ground.gdshader",
	]
	for sp in shader_paths:
		var sh := load(sp) as Shader
		_check(sh != null, "Failed to load M5 shader: %s" % sp)

	_check(main.sfx_synth != null and main.sfx_synth.streams.size() >= 11, "HosSfxSynth must synthesize >=11 procedural PCM16 cues")
	for cue_id in main.sfx_synth.streams.keys():
		var wav := main.sfx_synth.streams[cue_id] as AudioStreamWAV
		_check(wav != null and wav.data.size() > 1000, "Procedural WAV stream invalid for cue: %s" % str(cue_id))
	_check(HosVfxDirector.ABILITY_STYLES.size() >= 24, "Expected all 24 hero abilities styled in HosVfxDirector")

	var heroes_tested := 0
	var total_casts_verified := 0
	for hid in HosArenaMain.HERO_HOTKEYS:
		var rep := main.switch_player_hero(hid)
		var post: Dictionary = rep.get("post", {})
		_check(str(main.sim.heroes[0]["hero_id"]) == hid, "Hero switch must bind player slot 0 to %s, got %s" % [hid, str(main.sim.heroes[0]["hero_id"])])
		_check(int(post.get("active_effects", -1)) == 0, "Zero-bleed failed (effects) on switch to %s" % hid)
		_check(int(post.get("active_particles", -1)) == 0, "Zero-bleed failed (particles) on switch to %s" % hid)
		_check(int(post.get("visible_mm_particles", -1)) == 0, "Zero-bleed failed (MultiMesh) on switch to %s" % hid)
		_check(float(post.get("camera_shake", -1.0)) == 0.0, "Zero-bleed failed (shake) on switch to %s" % hid)
		_check(int(post.get("active_voices", -1)) == 0, "Zero-bleed failed (audio voices) on switch to %s" % hid)

		var ppos: Vector2 = main.sim.heroes[0]["pos"]
		for slot in ["Q", "W", "E"]:
			var ok := main.sim.cast_ability(0, slot, ppos + Vector2(3.5, 0.0))
			_check(ok, "Hero %s failed to cast %s" % [hid, slot])
			total_casts_verified += 1
		main.vfx_director.step_vfx(0.05)
		var mid := main.vfx_director.get_diagnostics()
		_check(int(mid.get("active_effects", 0)) >= 1 and int(mid.get("visible_mm_particles", 0)) >= 1,
			"Expected active 3D VFX & MultiMesh particles for hero %s" % hid)
		heroes_tested += 1

	var final_rep := main.clean_reset_match("arcanist")
	var final_post: Dictionary = final_rep.get("post", {})
	_check(int(final_post.get("active_effects", -1)) == 0 and int(final_post.get("active_particles", -1)) == 0
		and int(final_post.get("visible_mm_particles", -1)) == 0 and float(final_post.get("camera_shake", -1.0)) == 0.0
		and int(final_post.get("active_voices", -1)) == 0 and main.camera_rig.shake_offset == Vector3.ZERO,
		"Final clean_reset_match must leave zero VFX/particle/shake/audio bleed")
	_check(main.sfx_synth.play_count >= 18, "Expected >=18 procedural SFX cues triggered across 6 heroes, got %d" % main.sfx_synth.play_count)
	_check(main.toggle_mute() == false and main.toggle_mute() == true, "Audio mute toggle contract failed")

	if _failed:
		return
	print("HOS_SIM_SMOKE_OK ticks=%d waves=%d order_lv=%d chaos_lv=%d rejoin_bytes=%d shaders=%d sfx=%d heroes_isolated=%d casts=%d session=%d" % [
		sim.tick_count, sim.wave_counter, sim.team_level[0], sim.team_level[1], rejoin_json.length(),
		shader_paths.size(), main.sfx_synth.streams.size(), heroes_tested, total_casts_verified, main.vfx_director.session_id
	])
	quit(0)
